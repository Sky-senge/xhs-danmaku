import { EventEmitter } from 'node:events';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { DATA_DIR } from './config.js';

/**
 * 弹幕语音播报
 *
 * 合成走 Edge 的「大声朗读」接口（免费、音色好、要联网），
 * 播放默认交给 OBS 浏览器源（弹幕层页面里用 <audio> 播），
 * 也可以切到本机播放（ffplay → 默认输出设备，供 OBS「应用音频采集」抓取）。
 *
 * 队列是故意做「丢」而不是做「排队到底」的：直播高峰一秒好几条，
 * 一首 TTS 要三四秒，如果全部排队，播出来的会是几分钟前的弹幕。
 */

export const VOICES = [
  { id: 'zh-CN-XiaoxiaoNeural', name: '晓晓 · 女 · 温柔（推荐）' },
  { id: 'zh-CN-XiaoyiNeural', name: '晓伊 · 女 · 甜一点' },
  { id: 'zh-CN-YunxiNeural', name: '云希 · 男 · 活泼' },
  { id: 'zh-CN-YunjianNeural', name: '云健 · 男 · 浑厚' },
  { id: 'zh-CN-YunxiaNeural', name: '云夏 · 男 · 少年' },
  { id: 'zh-CN-YunyangNeural', name: '云扬 · 男 · 播音腔' },
  { id: 'zh-CN-liaoning-XiaobeiNeural', name: '晓北 · 女 · 东北话' },
  { id: 'zh-CN-shaanxi-XiaoniNeural', name: '晓妮 · 女 · 陕西话' },
  { id: 'zh-HK-HiuMaanNeural', name: '曉曼 · 女 · 粤语' },
];

const DEFAULTS = {
  enabled: false,
  voice: 'zh-CN-XiaoxiaoNeural',
  rate: '+0%',
  volume: '+0%',
  readNickname: false,
  maxChars: 60,
  minIntervalMs: 800,
  maxQueue: 5,
  play: 'browser',
  skipNotice: true,
};

const AUDIO_TTL_MS = 120 * 1000;
const CACHE_LIMIT = 40;
/** 24kHz / 48kbit 单声道 mp3 ≈ 6000 字节/秒 */
const BYTES_PER_SECOND = 6000;
/**
 * Edge 的朗读接口偶尔会在合成中途把连接掐掉（约 2.5~3 秒、没有 turn.end）。
 * 这是服务端偶发故障，重开连接重试通常就能成功；以前失败一次就直接丢掉这条弹幕。
 */
const SYNTH_ATTEMPTS = 3;
const SYNTH_RETRY_DELAY_MS = [300, 900];

const URL_RE = /(https?:\/\/|www\.)\S+/gi;
const AT_RE = /@[^\s,，。！!？?]{1,20}/g;
/** 覆盖常见表情与符号，合成器读不出来会念成「笑脸」之类的噪声 */
const EMOJI_RE =
  /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}\u{1F1E6}-\u{1F1FF}]/gu;

export function cleanText(text, maxChars = 60) {
  let s = String(text || '');
  s = s.replace(URL_RE, ' ');
  s = s.replace(AT_RE, ' ');
  s = s.replace(EMOJI_RE, '');
  // 「666」「6666」这类刷屏，念成数字会变成「六百六十六」
  s = s.replace(/6{3,}/g, '六六六');
  s = s.replace(/[\u0000-\u001F\u007F]/g, ' ');
  s = s.replace(/\s+/g, ' ').trim();
  // 纯符号/纯表情的弹幕没必要念
  if (!/[\p{Script=Han}\p{L}\p{N}]/u.test(s)) return '';
  if (maxChars > 0 && s.length > maxChars) s = `${s.slice(0, maxChars)}…`;
  return s;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

class Tts extends EventEmitter {
  constructor() {
    super();
    this.cfg = { ...DEFAULTS };
    /** @type {{id:string,text:string,event:object}[]} */
    this.queue = [];
    this.cache = new Map();
    this.running = false;
    this.engine = null;
    this.engineKey = '';
    this.chain = Promise.resolve();
    this.stats = {
      spoken: 0,
      skipped: 0,
      failed: 0,
      retried: 0,
      played: 0,
      blocked: 0,
      lastError: '',
      lastAt: 0,
      /** @type {{id:string,ok:boolean,reason:string,at:number}|null} */
      lastPlay: null,
    };
  }

  configure(next) {
    const wasEnabled = this.cfg.enabled;
    this.cfg = { ...DEFAULTS, ...(next || {}) };
    if (this._key() !== this.engineKey) this._resetEngine();
    if (wasEnabled && !this.cfg.enabled) this.queue = [];
  }

  _resetEngine() {
    try {
      this.engine?.close();
    } catch {
      /* 忽略 */
    }
    this.engine = null;
    this.engineKey = '';
  }

  _log(level, message, extra) {
    this.emit('log', { level, message, extra });
  }

  _key() {
    return `${this.cfg.voice}|${this.cfg.rate}|${this.cfg.volume}`;
  }

  get enabled() {
    return Boolean(this.cfg.enabled);
  }

  status() {
    return {
      enabled: this.cfg.enabled,
      voice: this.cfg.voice,
      play: this.cfg.play,
      queue: this.queue.length,
      ...this.stats,
    };
  }

  /** 收到一条弹幕事件 */
  feed(event) {
    if (!this.cfg.enabled) return;
    if (!event || event.kind !== 'comment') return;
    const body = cleanText(event.text, this.cfg.maxChars);
    if (!body) return;

    // 队列满了：丢掉最旧的，留下最新的。
    // 合成速度大概 1 句 1~3 秒，直播高峰一秒好几条，攒着旧弹幕会越念越落后，
    // 表现出来就是「只念前面几条，后面全不念了」。宁可跳过，也别越滚越晚。
    const cap = Math.max(1, Number(this.cfg.maxQueue) || 5);
    while (this.queue.length >= cap) {
      const dropped = this.queue.shift();
      this.stats.skipped += 1;
      this._log('warn', '播报队列已满，丢弃较早的一条弹幕', { id: dropped?.id, text: dropped?.text });
      this.emit('skip', { event, queue: this.queue.length });
    }

    const name = this.cfg.readNickname ? String(event.user?.name || '').trim() : '';
    const text = name ? `${name}说，${body}` : body;
    this.queue.push({ id: crypto.randomUUID().slice(0, 8), text, event });
    this._kick();
  }

  /** 立即播一条（控制台「试听」用） */
  preview(text, name = '') {
    const body = cleanText(text, this.cfg.maxChars);
    if (!body) return null;
    const item = {
      id: crypto.randomUUID().slice(0, 8),
      text: name ? `${name}说，${body}` : body,
      event: null,
    };
    this.queue.push(item);
    this._kick();
    return item;
  }

  /**
   * 弹幕层页面回报「这条我播了 / 播不了」。
   * 有了这个才能区分「合成成功但 OBS 里没声音」和「根本没合成」。
   */
  noteAck(ack) {
    const id = String(ack?.id || '');
    if (!id) return;
    const ok = Boolean(ack?.ok);
    const reason = String(ack?.reason || '').slice(0, 160);
    this.stats.lastPlay = { id, ok, reason, at: Date.now() };
    if (ok) this.stats.played += 1;
    else {
      this.stats.blocked += 1;
      this.stats.lastError = reason || '弹幕层播放失败';
      this.emit('error', { message: `弹幕层播放失败：${reason || '原因未知'}` });
    }
  }

  audio(id) {
    const hit = this.cache.get(id);
    return hit ? hit.buf : null;
  }

  _kick() {
    if (this.running) return;
    this.running = true;
    queueMicrotask(() => this._drain());
  }

  async _drain() {
    try {
      while (this.queue.length) {
        const item = this.queue.shift();
        const started = Date.now();
        let buf = null;
        let attempts = 0;
        let lastErr = null;
        for (let attempt = 1; attempt <= SYNTH_ATTEMPTS; attempt++) {
          attempts = attempt;
          try {
            buf = await this._synth(item.text);
            lastErr = null;
            break;
          } catch (err) {
            lastErr = err;
            // 断流后旧连接可能已经半死，丢掉它，下一次重试时重新建连
            this._resetEngine();
            const msg = String(err?.message || err);
            if (attempt < SYNTH_ATTEMPTS) {
              this.stats.retried += 1;
              this._log('warn', `语音合成中断，准备重试（第 ${attempt} 次失败）`, {
                id: item.id,
                text: item.text,
                error: msg,
              });
              await sleep(SYNTH_RETRY_DELAY_MS[attempt - 1] ?? 1000);
            }
          }
        }
        if (buf == null) {
          const msg = String(lastErr?.message || lastErr || '合成失败');
          this.stats.failed += 1;
          this.stats.lastError = msg;
          this.stats.lastAt = Date.now();
          this._log('error', `语音合成失败，已跳过这条弹幕（共尝试 ${attempts} 次）`, {
            id: item.id,
            text: item.text,
            attempts,
            error: msg,
          });
          this.emit('error', { message: msg });
          continue;
        }
        if (attempts > 1) {
          this._log('info', `语音合成重试成功（第 ${attempts} 次尝试）`, {
            id: item.id,
            text: item.text,
            attempts,
            ms: Date.now() - started,
          });
        }
        this._remember(item.id, buf);
        this.stats.spoken += 1;
        this.stats.lastAt = Date.now();
        this._log('info', '语音合成成功', {
          id: item.id,
          text: item.text,
          attempts,
          bytes: buf.length,
          ms: Date.now() - started,
        });

        this.emit('speak', {
          id: item.id,
          url: `/api/tts/audio/${item.id}`,
          text: item.text,
          name: item.event?.user?.name || '',
          bytes: buf.length,
        });

        // 本机播放：等 ffplay 播完再继续，天然不会叠音
        if (this.cfg.play === 'local') {
          try {
            await playLocal(item.id, buf);
          } catch (err) {
            this.stats.failed += 1;
            this.stats.lastError = String(err?.message || err);
          }
          continue;
        }

        // 浏览器播放：没有前端回报播放结束，用码率估时长来卡节奏
        const durationMs = Math.max(600, (buf.length / BYTES_PER_SECOND) * 1000);
        const waitMs = Math.max(durationMs, Number(this.cfg.minIntervalMs) || 0);
        const spent = Date.now() - started;
        if (waitMs > spent) await sleep(waitMs - spent);
      }
    } finally {
      this.running = false;
      if (this.queue.length) this._kick();
    }
  }

  _remember(id, buf) {
    this.cache.set(id, { buf, at: Date.now() });
    const now = Date.now();
    for (const [k, v] of this.cache) {
      if (now - v.at > AUDIO_TTL_MS) this.cache.delete(k);
    }
    while (this.cache.size > CACHE_LIMIT) {
      const first = this.cache.keys().next().value;
      this.cache.delete(first);
    }
  }

  async _synth(text) {
    const key = `${this.cfg.voice}|${this.cfg.rate}|${this.cfg.volume}`;
    if (!this.engine || this.engineKey !== key) {
      this._resetEngine();
      const engine = new MsEdgeTTS({ connectionTimeoutMs: 10000, synthesisTimeoutMs: 15000 });
      try {
        await engine.setMetadata(this.cfg.voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
      } catch (err) {
        try {
          engine.close();
        } catch {
          /* 忽略 */
        }
        throw err;
      }
      engine.voiceName = this.cfg.voice;
      this.engine = engine;
      this.engineKey = key;
    }

    const opts = { rate: this.cfg.rate || '+0%', volume: this.cfg.volume || '+0%' };
    const buf = await new Promise((resolve, reject) => {
      const { audioStream } = this.engine.toStream(text, opts);
      const chunks = [];
      const timer = setTimeout(() => reject(new Error('合成超时')), 20000);
      audioStream.on('data', (d) => chunks.push(d));
      audioStream.on('close', () => {
        clearTimeout(timer);
        const out = Buffer.concat(chunks);
        if (!out.length) reject(new Error('合成结果为空'));
        else resolve(out);
      });
      audioStream.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });
    return buf;
  }

  close() {
    this._resetEngine();
  }
}

export const tts = new Tts();

/** 本机播放：把 mp3 落到 data/tts 再用 ffplay 播（OBS 可用「应用音频采集」抓 ffplay.exe） */
export async function playLocal(id, buf) {
  const dir = path.join(DATA_DIR, 'tts');
  await fs.promises.mkdir(dir, { recursive: true });
  const file = path.join(dir, `${id}.mp3`);
  await fs.promises.writeFile(file, buf);
  try {
    await new Promise((resolve, reject) => {
      let child;
      try {
        child = spawn('ffplay', ['-nodisp', '-autoexit', '-loglevel', 'quiet', file], {
          stdio: 'ignore',
          windowsHide: true,
        });
      } catch (err) {
        reject(err);
        return;
      }
      let settled = false;
      const finish = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (err) reject(err);
        else resolve();
      };
      // 找不到 ffplay / 播放卡死时都要有结论，否则队列会一直停在这
      const timer = setTimeout(() => {
        try {
          child.kill();
        } catch {
          /* 忽略 */
        }
        finish(new Error('本机播放超时（ffplay 没退出）'));
      }, 60000);
      child.on('error', (err) => {
        finish(
          err && err.code === 'ENOENT'
            ? new Error('没找到 ffplay。装个 ffmpeg，或把「播报到」改回「弹幕层页面」')
            : err,
        );
      });
      child.on('exit', () => finish());
    });
  } finally {
    fs.promises.unlink(file).catch(() => {});
  }
}
