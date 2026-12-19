// 检测更新：从 GitHub Releases 读取最新版本，与当前 package.json 的 version 比较
// 可用环境变量 XHS_UPDATE_FEED 指向一个返回 GitHub Release JSON 的地址（调试 / 自建镜像用）
import { appVersion } from './config.js';
import { log } from './logger.js';

export const REPO = 'Sky-senge/xhs-danmaku';
export const RELEASES_PAGE = `https://github.com/${REPO}/releases/latest`;
const FEED_URL = process.env.XHS_UPDATE_FEED || `https://api.github.com/repos/${REPO}/releases/latest`;
const CACHE_TTL_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 8000;

let cache = null; // { result, at }
let inflight = null;

/** 比较两个版本号（支持 v 前缀 / 后缀）：a>b 返回 1，相等 0，a<b 返回 -1 */
export function compareVersions(a, b) {
  const parse = (v) =>
    String(v || '')
      .trim()
      .replace(/^v/i, '')
      .split(/[+\-]/)[0]
      .split('.')
      .map((n) => parseInt(n, 10) || 0);
  const x = parse(a);
  const y = parse(b);
  const len = Math.max(x.length, y.length);
  for (let i = 0; i < len; i++) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d !== 0) return d > 0 ? 1 : -1;
  }
  return 0;
}

function normalizeRelease(rel) {
  const tag = String(rel.tag_name || rel.version || '').trim();
  const latest = tag.replace(/^v/i, '');
  const assets = (Array.isArray(rel.assets) ? rel.assets : [])
    .map((a) => ({
      name: String(a.name || ''),
      size: Number(a.size) || 0,
      url: String(a.browser_download_url || a.url || ''),
    }))
    .filter((a) => a.name && /^https?:\/\//i.test(a.url));
  const installer = assets.find((a) => /setup.*\.exe$/i.test(a.name)) || null;
  const portable = assets.find((a) => /\.zip$/i.test(a.name)) || null;
  return {
    latest,
    name: String(rel.name || (latest ? `v${latest}` : '')),
    notes: String(rel.body || '').slice(0, 8000),
    htmlUrl: String(rel.html_url || RELEASES_PAGE),
    publishedAt: String(rel.published_at || ''),
    assets,
    installer,
    portable,
  };
}

/**
 * 检查更新。结果带缓存（10 分钟），force=true 跳过缓存。
 * 网络失败不抛异常，返回 { ok:true, status:'error', error }，由界面提示。
 */
export async function checkForUpdate({ force = false } = {}) {
  if (!force && cache && Date.now() - cache.at < CACHE_TTL_MS) {
    return { ...cache.result, cached: true };
  }
  if (inflight) return inflight;

  inflight = (async () => {
    const current = appVersion();
    const checkedAt = new Date().toISOString();
    let result;
    try {
      const res = await fetch(FEED_URL, {
        headers: { 'user-agent': `xhs-danmaku/${current} (update-check)`, accept: 'application/vnd.github+json' },
        redirect: 'follow',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (res.status === 404) {
        result = {
          ok: true, status: 'no-release', current, latest: '', hasUpdate: false,
          name: '', notes: '', htmlUrl: RELEASES_PAGE, publishedAt: '',
          assets: [], installer: null, portable: null, checkedAt, error: '',
        };
      } else if (!res.ok) {
        throw new Error(`更新服务返回 ${res.status}`);
      } else {
        const rel = await res.json();
        const info = normalizeRelease(rel || {});
        const cmp = info.latest ? compareVersions(info.latest, current) : 0;
        result = {
          ok: true,
          status: cmp > 0 ? 'available' : 'latest',
          current,
          hasUpdate: cmp > 0,
          ...info,
          checkedAt,
          error: '',
        };
      }
    } catch (err) {
      const reason = err?.name === 'TimeoutError' || err?.name === 'AbortError' ? '请求超时' : err?.message || String(err);
      result = {
        ok: true, status: 'error', current, latest: '', hasUpdate: false,
        name: '', notes: '', htmlUrl: RELEASES_PAGE, publishedAt: '',
        assets: [], installer: null, portable: null, checkedAt,
        error: `检查更新失败：${reason}`,
      };
    }
    cache = { result, at: Date.now() };
    if (result.status === 'available') {
      log('info', 'update', `发现新版本 v${result.latest}（当前 v${current}）`, { latest: result.latest, htmlUrl: result.htmlUrl });
    } else if (result.status === 'error' || result.status === 'latest') {
      log('info', 'update', result.status === 'error' ? result.error : `检查更新：已是最新版本 v${current}`);
    }
    return { ...result, cached: false };
  })();

  try {
    return await inflight;
  } finally {
    inflight = null;
  }
}

/** 最近一次成功的结果（可能为空），用于下载资源地址校验 */
export function lastUpdateResult() {
  return cache?.result || null;
}

/** 只允许打开本次检查结果里出现过的地址 */
export function isKnownUpdateUrl(url) {
  const r = cache?.result;
  if (!r || typeof url !== 'string') return false;
  if (url === r.htmlUrl) return true;
  return (r.assets || []).some((a) => a.url === url);
}
