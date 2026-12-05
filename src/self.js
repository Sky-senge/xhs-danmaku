import { makeEvent } from './bus.js';

/**
 * 主播自己发的弹幕，走的是 HTTP 接口，不经过弹幕长连接。
 *
 * 小红书直播间里，观众发言是服务端通过 RWP 长连接推下来的，所以旁听 WS 就能拿到。
 * 但主播自己发言时，客户端调 /api/sns/redobs/live/interaction/send_comment 发出去，
 * 界面上那句是客户端自己画的（本地回显），服务端不会再把这条推回给你自己的连接
 * （推了就成了自己收到自己）。结果就是：旁听 WS 拿得到全世界的弹幕，唯独拿不到主播自己那句。
 *
 * 这里在客户端「发出去的那一刻」把它截下来，补成一个正常的弹幕事件。
 */

const SEND_URL_RE = /\/api\/sns\/redobs\/live\/interaction\/send_comment/i;

/** 这条请求是不是「发弹幕」 */
export function isSendCommentUrl(url) {
  return SEND_URL_RE.test(String(url || ''));
}

const TEXT_KEYS = ['content', 'text', 'desc', 'comment', 'message', 'msg', 'body', 'rich_text', 'richText'];

/** 从各种奇形怪状的值里挖出一段纯文本 */
function digText(value, depth = 0) {
  if (depth > 4 || value == null) return '';
  if (typeof value === 'string') return value.trim();
  if (Array.isArray(value)) {
    return value.map((v) => digText(v, depth + 1)).filter(Boolean).join('');
  }
  if (typeof value === 'object') {
    for (const key of TEXT_KEYS) {
      const found = digText(value[key], depth + 1);
      if (found) return found;
    }
    // 富文本里常见 [{type:'text', text:'你好'}, {type:'at', name:'xx'}]
    if (value.name && value.type === 'at') return '';
  }
  return '';
}

/**
 * 解析 send_comment 的请求体，拿到主播发的那句话。
 * 请求体可能是 JSON，也可能是表单编码，甚至整个就是个裸字符串，都兜一下。
 * @returns {{text: string, atUsers: string[]}}
 */
export function parseSendCommentBody(body) {
  const out = { text: '', atUsers: [] };
  if (!body) return out;
  const raw = typeof body === 'string' ? body : String(body);
  if (!raw) return out;

  let parsed = null;
  const trimmed = raw.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      parsed = null;
    }
  }

  if (parsed == null) {
    // 表单编码 / 查询串
    try {
      const params = new URLSearchParams(trimmed);
      const obj = {};
      for (const [k, v] of params) obj[k] = v;
      parsed = obj;
    } catch {
      parsed = { content: trimmed };
    }
  }

  out.text = digText(parsed).slice(0, 200);
  // 既不是 JSON 也不是表单的裸句子，直接当正文
  if (!out.text && !/[={&]/.test(raw)) out.text = trimmed.slice(0, 200);
  const at = parsed && (parsed.at_users || parsed.atUsers);
  if (Array.isArray(at)) {
    out.atUsers = at
      .map((u) => (typeof u === 'string' ? u : u?.nickname || u?.nick_name || u?.name || ''))
      .filter(Boolean)
      .slice(0, 10);
  }
  return out;
}

/**
 * 主播自己发言的收纳盒：负责补事件、以及把随后可能到的「服务端回声」丢掉。
 */
export class SelfComments {
  constructor({ bus, name = '主播' } = {}) {
    this.bus = bus;
    this.name = name;
    /** @type {{text: string, at: number}[]} 最近自己发过的话，用来识别回声 */
    this.recent = [];
  }

  /**
   * 截到一次发送请求
   * @returns {object|null} 补出来的事件（没内容时返回 null）
   */
  capture(body) {
    const { text } = parseSendCommentBody(body);
    if (!text) return null;

    // 同一句话连发两次也该显示两次，但如果 1 秒内完全一样，多半是同一次请求被截了两遍
    const now = Date.now();
    this.recent = this.recent.filter((r) => now - r.at < 15000);
    if (this.recent.some((r) => r.text === text && now - r.at < 1000)) return null;
    this.recent.push({ text, at: now });
    if (this.recent.length > 20) this.recent.shift();

    const event = makeEvent({
      kind: 'comment',
      ts: now,
      user: { id: 'self', name: this.name, avatar: '', role: 1 },
      text,
      raw: { self: true },
    });
    this.bus.push(event);
    return event;
  }

  /**
   * 这条弹幕是不是「我刚发出去的那句」又通过长连接回来了？
   * 是的话就跳过，避免画两遍。
   */
  isEcho(event) {
    if (!event || event.kind !== 'comment') return false;
    const text = String(event.text || '').trim();
    if (!text) return false;
    const now = Date.now();
    const hit = this.recent.some((r) => r.text === text && now - r.at < 10000);
    if (!hit) return false;
    this.recent = this.recent.filter((r) => r.text !== text);
    return true;
  }
}
