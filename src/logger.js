import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './config.js';

/**
 * 文件日志：按天写入 data/logs/xhs-danmaku-YYYYMMDD.log（JSON Lines，一行一条）。
 * 单文件超过 4MB 自动切新文件，只保留最近 20 个文件，直播几天也不会把磁盘撑爆。
 * 控制台的 console.* 也会同时落盘，排查问题时用户只需导出日志包。
 */
export const LOG_DIR = path.join(DATA_DIR, 'logs');
const MAX_FILE_BYTES = 4 * 1024 * 1024;
const MAX_FILES = 20;
const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };

let minLevel = LEVELS[process.env.XHS_LOG_LEVEL] ? process.env.XHS_LOG_LEVEL : 'info';
let installed = false;
let capturing = false;
let origConsole = null;

export function setLogLevel(level) {
  if (LEVELS[level]) minLevel = level;
}
export function getLogLevel() {
  return minLevel;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}
function dayStamp(d = new Date()) {
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;
}
function logFilePath() {
  return path.join(LOG_DIR, `xhs-danmaku-${dayStamp()}.log`);
}

export function safeExtra(value) {
  if (value === undefined) return undefined;
  try {
    const seen = new WeakSet();
    const s = JSON.stringify(value, (_k, v) => {
      if (typeof v === 'string' && v.length > 4000) return v.slice(0, 4000) + '…';
      if (v && typeof v === 'object') {
        if (seen.has(v)) return '[circular]';
        seen.add(v);
      }
      return v;
    });
    if (s !== undefined) return JSON.parse(s);
  } catch {
    /* fallthrough */
  }
  return String(value);
}

function appendLine(line) {
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    const file = logFilePath();
    try {
      const st = fs.statSync(file);
      if (st.size > MAX_FILE_BYTES) {
        fs.renameSync(file, file.replace(/\.log$/, `.${Date.now()}.log`));
      }
    } catch {
      /* 文件还不存在 */
    }
    fs.appendFileSync(file, line, 'utf8');
    pruneOldFiles();
  } catch {
    /* 写日志失败绝不能影响主流程 */
  }
}

let lastPrune = 0;
function pruneOldFiles() {
  const now = Date.now();
  if (now - lastPrune < 60_000) return;
  lastPrune = now;
  try {
    const files = fs
      .readdirSync(LOG_DIR)
      .filter((f) => f.endsWith('.log'))
      .map((name) => ({ name, mtime: fs.statSync(path.join(LOG_DIR, name)).mtimeMs }))
      .sort((a, b) => b.mtime - a.mtime);
    for (const f of files.slice(MAX_FILES)) {
      try {
        fs.unlinkSync(path.join(LOG_DIR, f.name));
      } catch {
        /* ignore */
      }
    }
  } catch {
    /* ignore */
  }
}

export function log(level, scope, message, extra) {
  const lv = LEVELS[level] ? level : 'info';
  if (LEVELS[lv] < LEVELS[minLevel]) return;
  const entry = { ts: new Date().toISOString(), level: lv, scope: String(scope || 'app'), message: String(message ?? '') };
  if (extra !== undefined) entry.extra = safeExtra(extra);
  appendLine(JSON.stringify(entry) + '\n');
}

function fmt(v) {
  if (typeof v === 'string') return v;
  if (v instanceof Error) return v.stack || v.message;
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

/** 把 console.log/warn/error 同时写入日志文件（同时保留终端输出） */
export function installConsoleCapture() {
  if (installed) return;
  installed = true;
  origConsole = {
    log: console.log.bind(console),
    info: console.info.bind(console),
    warn: console.warn.bind(console),
    error: console.error.bind(console),
    debug: console.debug.bind(console),
  };
  for (const method of ['log', 'info', 'warn', 'error', 'debug']) {
    console[method] = (...args) => {
      if (!capturing) {
        capturing = true;
        try {
          const level = method === 'error' || method === 'warn' ? method : method === 'debug' ? 'debug' : 'info';
          const msg = args.map(fmt).join(' ').slice(0, 8000);
          log(level, 'console', msg);
        } catch {
          /* ignore */
        }
        capturing = false;
      }
      origConsole[method](...args);
    };
  }
}

export function listLogs() {
  try {
    return fs
      .readdirSync(LOG_DIR)
      .filter((f) => f.endsWith('.log'))
      .map((name) => {
        const st = fs.statSync(path.join(LOG_DIR, name));
        return { name, size: st.size, mtime: st.mtimeMs };
      })
      .sort((a, b) => b.mtime - a.mtime);
  } catch {
    return [];
  }
}

export function readLogsForZip() {
  return listLogs().map((f) => ({
    name: `logs/${f.name}`,
    data: fs.readFileSync(path.join(LOG_DIR, f.name)),
    mtime: new Date(f.mtime),
  }));
}

/** 读最近若干行日志（供调试页展示） */
export function tailLogs(lines = 80) {
  const files = listLogs();
  if (!files.length) return [];
  const latest = files[0];
  try {
    const buf = fs.readFileSync(path.join(LOG_DIR, latest.name), 'utf8');
    const arr = buf.split(/\r?\n/).filter(Boolean);
    return arr.slice(-Math.min(Math.max(Number(lines) || 80, 1), 500));
  } catch {
    return [];
  }
}

export function clearLogs() {
  for (const f of listLogs()) {
    try {
      fs.unlinkSync(path.join(LOG_DIR, f.name));
    } catch {
      /* ignore */
    }
  }
}

export { LOG_DIR as logDir };