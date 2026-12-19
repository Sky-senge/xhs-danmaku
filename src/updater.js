// 检测更新：优先 GitHub Releases，访问不到 GitHub 时自动改用 Gitee 备用更新源
// 可用环境变量 XHS_UPDATE_FEED 指向一个返回 GitHub Release JSON 的地址（调试 / 自建镜像用）
// 可用环境变量 XHS_GITEE_FEED 覆盖 Gitee 的 releases/latest 地址
import { appVersion } from './config.js';
import { log } from './logger.js';

export const REPO = 'Sky-senge/xhs-danmaku';
export const GITEE_REPO = 'fuSenQaQ/xhs-danmaku';
export const RELEASES_PAGE = `https://github.com/${REPO}/releases/latest`;
export const GITEE_RELEASES_PAGE = `https://gitee.com/${GITEE_REPO}/releases/latest`;

const GITHUB_FEED = process.env.XHS_UPDATE_FEED || `https://api.github.com/repos/${REPO}/releases/latest`;
const GITEE_API = 'https://gitee.com/api/v5';
const GITEE_FEED = process.env.XHS_GITEE_FEED || `${GITEE_API}/repos/${GITEE_REPO}/releases/latest`;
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

function absUrl(u) {
  const s = String(u || '');
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  if (s.startsWith('//')) return 'https:' + s;
  if (s.startsWith('/')) return 'https://gitee.com' + s;
  return '';
}

function normalizeRelease(rel, source) {
  const tag = String(rel.tag_name || rel.version || '').trim();
  const latest = tag.replace(/^v/i, '');
  const assets = (Array.isArray(rel.assets) ? rel.assets : [])
    .filter((a) => a && typeof a === 'object')
    .map((a) => ({
      name: String(a.name || ''),
      size: Number(a.size) || 0,
      url: absUrl(a.browser_download_url || a.url || ''),
    }))
    .filter((a) => a.name && a.url && !/\/archive\//i.test(a.url) && !/^source code/i.test(a.name));
  const installer = assets.find((a) => /setup.*\.exe$/i.test(a.name)) || null;
  const portable = assets.find((a) => /\.zip$/i.test(a.name)) || null;
  const fallbackPage =
    source === 'gitee'
      ? `${GITEE_RELEASES_PAGE.replace(/\/latest$/, '')}/tag/${encodeURIComponent(tag || latest)}`
      : RELEASES_PAGE;
  return {
    latest,
    name: String(rel.name || (latest ? `v${latest}` : '')),
    notes: String(rel.body || '').slice(0, 8000),
    htmlUrl: absUrl(rel.html_url) || fallbackPage,
    publishedAt: String(rel.released_at || rel.published_at || rel.created_at || ''),
    assets,
    installer,
    portable,
  };
}

function noRelease(source) {
  return {
    ok: true, status: 'no-release', latest: '', hasUpdate: false,
    name: '', notes: '', publishedAt: '',
    htmlUrl: source === 'gitee' ? GITEE_RELEASES_PAGE : RELEASES_PAGE,
    assets: [], installer: null, portable: null, error: '',
  };
}

function withStatus(info, current) {
  const cmp = info.latest ? compareVersions(info.latest, current) : 0;
  return {
    ok: true,
    status: cmp > 0 ? 'available' : 'latest',
    hasUpdate: cmp > 0,
    ...info,
    error: '',
  };
}

async function fetchGitHub(current) {
  const res = await fetch(GITHUB_FEED, {
    headers: { 'user-agent': `xhs-danmaku/${current} (update-check)`, accept: 'application/vnd.github+json' },
    redirect: 'follow',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (res.status === 404) return noRelease('github');
  if (!res.ok) throw new Error(`更新服务返回 ${res.status}`);
  const rel = await res.json();
  return withStatus(normalizeRelease(rel || {}, 'github'), current);
}

async function fetchGitee(current) {
  const res = await fetch(GITEE_FEED, {
    headers: { 'user-agent': `xhs-danmaku/${current} (update-check)`, accept: 'application/json' },
    redirect: 'follow',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (res.status === 404) return noRelease('gitee');
  if (!res.ok) throw new Error(`Gitee 更新服务返回 ${res.status}`);
  const rel = (await res.json()) || {};
  // Gitee 把发行版附件放在单独的 attach_files 接口里，需要再请求一次
  // 新版 Gitee API 的 releases 响应里已带附件（assets，含源码包，归一化时会过滤掉），
  // 有就直接用；没有（旧接口）再单独查 attach_files
  let attachments = (Array.isArray(rel.assets) ? rel.assets : []).filter(
    (a) => a && typeof a === 'object' && (a.browser_download_url || a.url)
  );
  if (!attachments.length && rel.id) {
    try {
      const ares = await fetch(`${GITEE_API}/repos/${GITEE_REPO}/releases/${rel.id}/attach_files?per_page=100`, {
        headers: { 'user-agent': `xhs-danmaku/${current} (update-check)`, accept: 'application/json' },
        redirect: 'follow',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (ares.ok) {
        const data = await ares.json();
        if (Array.isArray(data)) attachments = data;
        else if (Array.isArray(data?.attach_files)) attachments = data.attach_files;
        else if (Array.isArray(data?.data)) attachments = data.data;
      }
    } catch {
      /* 附件列表拿不到不影响版本检查 */
    }
  }
  return withStatus(normalizeRelease({ ...rel, assets: attachments }, 'gitee'), current);
}

const SOURCES = [
  { id: 'github', label: 'GitHub', fn: fetchGitHub },
  { id: 'gitee', label: 'Gitee 备用源', fn: fetchGitee },
];

function reason(err) {
  return err?.name === 'TimeoutError' || err?.name === 'AbortError' ? '请求超时' : err?.message || String(err);
}

function hasRelease(r) {
  return r && r.ok && (r.status === 'available' || r.status === 'latest');
}

/**
 * 检查更新。结果带缓存（10 分钟），force=true 跳过缓存。
 * 同时请求 GitHub 与 Gitee：优先用版本较高的一个（相同版本优先 GitHub）；
 * 哪边连不上就用另一边的结果；全部失败返回 { ok:true, status:'error', error }，由界面提示。
 */
export async function checkForUpdate({ force = false } = {}) {
  if (!force && cache && Date.now() - cache.at < CACHE_TTL_MS) {
    return { ...cache.result, cached: true };
  }
  if (inflight) return inflight;

  inflight = (async () => {
    const current = appVersion();
    const checkedAt = new Date().toISOString();
    const settled = await Promise.all(
      SOURCES.map(async (s) => {
        try {
          return { id: s.id, label: s.label, ...(await s.fn(current)) };
        } catch (err) {
          return { id: s.id, label: s.label, ok: false, status: 'error', error: reason(err) };
        }
      })
    );
    const sources = settled.map((s) => ({
      id: s.id, label: s.label, ok: s.ok, status: s.status, latest: s.latest || '', error: s.error || '',
    }));
    const releases = settled.filter(hasRelease);
    let primary = null;
    for (const r of releases) {
      if (!primary) { primary = r; continue; }
      const cmp = compareVersions(r.latest, primary.latest);
      if (cmp > 0 || (cmp === 0 && primary.id !== 'github' && r.id === 'github')) primary = r;
    }
    let result;
    if (primary) {
      // 另一边的同版本资源作为下载备用地址
      const mirrorAssets = { installer: [], portable: [] };
      for (const other of settled) {
        if (other === primary || !hasRelease(other)) continue;
        if (compareVersions(other.latest, primary.latest) !== 0) continue;
        for (const kind of ['installer', 'portable']) {
          const a = other[kind];
          if (a && a.url) mirrorAssets[kind].push({ name: a.name, size: a.size, url: a.url, source: other.id, sourceLabel: other.label });
        }
      }
      result = {
        ...primary,
        current,
        checkedAt,
        source: primary.id,
        sourceLabel: primary.label,
        mirrorAssets,
        sources,
      };
    } else {
      const noReleaseResult = settled.find((r) => r.ok && r.status === 'no-release');
      if (noReleaseResult) {
        result = {
          ...noReleaseResult,
          current,
          checkedAt,
          source: noReleaseResult.id,
          sourceLabel: noReleaseResult.label,
          mirrorAssets: { installer: [], portable: [] },
          sources,
        };
      } else {
        const detail = settled.map((s) => `${s.label}：${s.error || '未知错误'}`).join('；');
        result = {
          ok: true, status: 'error', current, latest: '', hasUpdate: false,
          name: '', notes: '', htmlUrl: RELEASES_PAGE, publishedAt: '',
          assets: [], installer: null, portable: null, checkedAt,
          source: '', sourceLabel: '', mirrorAssets: { installer: [], portable: [] }, sources,
          error: `检查更新失败：${detail}`,
        };
      }
    }
    cache = { result, at: Date.now() };
    if (result.status === 'available') {
      log('info', 'update', `发现新版本 v${result.latest}（当前 v${current}，来源 ${result.sourceLabel}）`, { latest: result.latest, htmlUrl: result.htmlUrl, source: result.source });
    } else if (result.status === 'error' || result.status === 'latest') {
      log('info', 'update', result.status === 'error' ? result.error : `检查更新：已是最新版本 v${current}（来源 ${result.sourceLabel}）`);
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
  if (typeof url !== 'string') return false;
  if (url === RELEASES_PAGE || url === GITEE_RELEASES_PAGE) return true;
  const r = cache?.result;
  if (!r) return false;
  if (url === r.htmlUrl) return true;
  if ((r.assets || []).some((a) => a.url === url)) return true;
  for (const list of Object.values(r.mirrorAssets || {})) {
    if ((list || []).some((a) => a.url === url)) return true;
  }
  return false;
}
