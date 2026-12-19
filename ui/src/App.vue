<script setup>
import { ref, reactive, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import {
  Brush, Connection, Microphone, ChatLineRound, Filter, Setting, Monitor,
  Refresh, VideoPlay, VideoPause, CopyDocument, CircleCheckFilled, Download,
  Delete, Document, Warning, InfoFilled, SwitchButton,
} from '@element-plus/icons-vue';
import Field from './components/Field.vue';
import { api, clone, clientLog } from './api.js';
import { THEME_BUNDLES } from '../../web/shared/themes.js';

/* ------------------------------------------------------------------ */
/* 常量                                                                 */
/* ------------------------------------------------------------------ */

const tabs = [
  { key: 'style', label: '样式', icon: Brush },
  { key: 'source', label: '采集', icon: Connection },
  { key: 'voice', label: '语音播报', icon: Microphone },
  { key: 'message', label: '消息', icon: ChatLineRound },
  { key: 'filter', label: '过滤', icon: Filter },
  { key: 'advanced', label: '高级', icon: Setting },
  { key: 'debug', label: '调试与日志', icon: Monitor },
];

const themes = [
  { key: 'bubble', name: '气泡卡片' },
  { key: 'minimal', name: '极简描边' },
  { key: 'capsule', name: '胶囊' },
  { key: 'neon', name: '霓虹' },
  { key: 'glass', name: '毛玻璃' },
];

const presets = [
  { key: 'classic', name: '弹幕姬经典' },
  { key: 'clean', name: '极简白字' },
  { key: 'sales', name: '带货醒目' },
  { key: 'esports', name: '电竞霓虹' },
];

const FONT_DEFAULT = '"PingFang SC","Microsoft YaHei","Noto Sans SC",system-ui,sans-serif';

const PRESET_DATA = {
  classic: {
    theme: 'bubble',
    fontFamily: FONT_DEFAULT,
    fontSize: 22,
    fontWeight: 600,
    lineHeight: 1.45,
    color: '#ffffff',
    nicknameColor: '#ffd166',
    nicknameColorize: true,
    textStroke: true,
    textStrokeWidth: 1.5,
    textStrokeColor: 'rgba(0,0,0,0.85)',
    shadow: true,
    gap: 8,
    maxItems: 8,
    ttlMs: 18000,
    maxWidthPct: 100,
    paddingTop: 24,
    paddingBottom: 24,
    paddingSide: 20,
    wrap: true,
    maxLines: 3,
    card: { enabled: true, bg: 'rgba(18,18,20,0.55)', radius: 10, paddingX: 11, paddingY: 6, blur: 8, border: '1px solid rgba(255,255,255,0.10)' },
    avatar: { show: true, size: 26 },
  },
  clean: {
    theme: 'minimal',
    fontFamily: FONT_DEFAULT,
    fontSize: 23,
    fontWeight: 600,
    lineHeight: 1.45,
    color: '#ffffff',
    nicknameColor: '#7ee0a1',
    nicknameColorize: true,
    textStroke: true,
    textStrokeWidth: 1.5,
    textStrokeColor: 'rgba(0,0,0,0.85)',
    shadow: true,
    gap: 10,
    maxItems: 8,
    ttlMs: 18000,
    maxWidthPct: 100,
    paddingTop: 24,
    paddingBottom: 24,
    paddingSide: 20,
    wrap: true,
    maxLines: 3,
    card: { enabled: false, bg: 'transparent', radius: 0, paddingX: 0, paddingY: 3, blur: 0, border: 'none' },
    avatar: { show: false, size: 24 },
  },
  sales: {
    theme: 'capsule',
    fontFamily: FONT_DEFAULT,
    fontSize: 24,
    fontWeight: 700,
    lineHeight: 1.4,
    color: '#ffffff',
    nicknameColor: '#ffe066',
    nicknameColorize: false,
    textStroke: true,
    textStrokeWidth: 1.5,
    textStrokeColor: 'rgba(0,0,0,0.9)',
    shadow: true,
    gap: 9,
    maxItems: 8,
    ttlMs: 26000,
    maxWidthPct: 100,
    paddingTop: 24,
    paddingBottom: 24,
    paddingSide: 20,
    wrap: true,
    maxLines: 3,
    card: { enabled: true, bg: 'linear-gradient(135deg, rgba(255,46,77,0.88), rgba(255,110,60,0.88))', radius: 999, paddingX: 16, paddingY: 8, blur: 0, border: '1px solid rgba(255,255,255,0.22)' },
    avatar: { show: true, size: 26 },
  },
  esports: {
    theme: 'neon',
    fontFamily: FONT_DEFAULT,
    fontSize: 22,
    fontWeight: 700,
    lineHeight: 1.45,
    color: '#eafcff',
    nicknameColor: '#59f0ff',
    nicknameColorize: true,
    textStroke: false,
    textStrokeWidth: 1.5,
    textStrokeColor: 'rgba(0,0,0,0.85)',
    shadow: true,
    gap: 8,
    maxItems: 8,
    ttlMs: 18000,
    maxWidthPct: 100,
    paddingTop: 24,
    paddingBottom: 24,
    paddingSide: 20,
    wrap: true,
    maxLines: 3,
    card: { enabled: true, bg: 'rgba(6,8,16,0.68)', radius: 7, paddingX: 11, paddingY: 6, blur: 6, border: '1px solid rgba(89,240,255,0.55)' },
    avatar: { show: true, size: 24 },
  },
};

const VOICE_OPTIONS = [
  { value: 'zh-CN-XiaoxiaoNeural', label: '晓晓 · 女 · 温柔（推荐）' },
  { value: 'zh-CN-XiaoyiNeural', label: '晓伊 · 女 · 甜一点' },
  { value: 'zh-CN-YunxiNeural', label: '云希 · 男 · 活泼' },
  { value: 'zh-CN-YunjianNeural', label: '云健 · 男 · 浑厚' },
  { value: 'zh-CN-YunxiaNeural', label: '云夏 · 男 · 少年' },
  { value: 'zh-CN-YunyangNeural', label: '云扬 · 男 · 播音腔' },
  { value: 'zh-CN-liaoning-XiaobeiNeural', label: '晓北 · 女 · 东北话' },
  { value: 'zh-CN-shaanxi-XiaoniNeural', label: '晓妮 · 女 · 陕西话' },
  { value: 'zh-HK-HiuMaanNeural', label: '曉曼 · 女 · 粤语' },
];

const FONT_OPTIONS = [
  { value: FONT_DEFAULT, label: '系统默认（推荐）' },
  { value: '"Microsoft YaHei","PingFang SC",sans-serif', label: '微软雅黑' },
  { value: '"HarmonyOS Sans SC","PingFang SC","Microsoft YaHei",sans-serif', label: '鸿蒙黑体' },
  { value: '"Source Han Sans SC","Noto Sans SC",sans-serif', label: '思源黑体' },
  { value: 'ui-monospace,"Cascadia Code",Consolas,monospace', label: '等宽字体' },
];

const WEIGHT_OPTIONS = [
  { value: 400, label: '常规' },
  { value: 500, label: '中等' },
  { value: 600, label: '半粗' },
  { value: 700, label: '加粗' },
  { value: 800, label: '特粗' },
];

const CONSOLE_PRESETS = {
  ark: 'https://ark.xiaohongshu.com/live_center_control',
  pgy: 'https://pgy.xiaohongshu.com/commerce/redlive/live_center_control',
};

const YES_NO = (a = '开启', b = '关闭') => [
  { value: true, label: a },
  { value: false, label: b },
];

/* ------------------------------------------------------------------ */
/* 状态                                                                 */
/* ------------------------------------------------------------------ */

const state = reactive({
  config: null,
  status: null,
  version: '',
  tab: localStorage.getItem('xhs-admin-tab') || 'style',
  ready: false,
  savedText: '改动自动保存',
  rawOn: false,
  rawItems: [],
  logs: [],
  logTail: [],
  logDir: '',
  logTotal: 0,
  wsOnline: false,
  online: true,
});

const previewBg = ref('dark');
const previewBox = ref(null);
const previewScale = ref(0.5);
const ttsTestText = ref('');
const ttsTesting = ref(false);
const fileInput = ref(null);
const rawList = ref(null);
let ro = null;
let rawTimer = null;
let logTimer = null;
let statusTimer = null;
let pollTimer = null;
let ws = null;
let wsReconnect = null;

/* ------------------------------------------------------------------ */
/* 工具                                                                 */
/* ------------------------------------------------------------------ */

function toast(message, type = 'success') {
  ElMessage({ message, type, grouping: true, duration: 2200, plain: false });
}

async function quitApp() {
  try {
    await ElMessageBox.confirm('会停止弹幕采集并关闭本地服务，确定退出吗？', '退出程序', {
      confirmButtonText: '退出',
      cancelButtonText: '取消',
      type: 'warning',
    });
  } catch {
    return;
  }
  try {
    await fetch('/api/app/quit', { method: 'POST' });
  } catch {
    /* ignore */
  }
  ElMessage({ message: '已停止本地服务，可以关闭此窗口', type: 'success', duration: 4000 });
  setTimeout(() => {
    try {
      window.close();
    } catch {
      /* ignore */
    }
  }, 400);
}

function mergeInto(target, patch) {
  for (const k of Object.keys(patch)) {
    const v = patch[k];
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      if (!target[k] || typeof target[k] !== 'object') target[k] = {};
      mergeInto(target[k], v);
    } else {
      target[k] = clone(v);
    }
  }
}

/* ------------------------------------------------------------------ */
/* 配置读写                                                             */
/* ------------------------------------------------------------------ */

let saveTimer = null;
let saving = false;
let saveQueued = false;

function scheduleSave() {
  if (!state.ready) return;
  state.savedText = '保存中…';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => saveNow(), 300);
}

async function saveNow() {
  if (!state.config) return;
  clearTimeout(saveTimer);
  if (saving) {
    saveQueued = true;
    return;
  }
  saving = true;
  try {
    await api('/api/config', {
      method: 'PUT',
      body: { overlay: state.config.overlay, source: state.config.source, tts: state.config.tts },
    });
    state.savedText = `已保存 ${new Date().toTimeString().slice(0, 8)}`;
  } catch (err) {
    state.savedText = '保存失败';
    toast(err.message, 'error');
  } finally {
    saving = false;
    if (saveQueued) {
      saveQueued = false;
      scheduleSave();
    }
  }
}

watch(
  () => state.config,
  () => {
    if (state.ready) scheduleSave();
  },
  { deep: true },
);

async function reloadConfig() {
  const r = await api('/api/config');
  state.ready = false;
  state.config = r.config;
  await nextTick();
  state.ready = true;
}

/* ------------------------------------------------------------------ */
/* 主题 / 预设                                                          */
/* ------------------------------------------------------------------ */

function applyTheme(theme) {
  if (!state.config) return;
  state.ready = true;
  state.config.overlay.theme = theme;
  mergeInto(state.config.overlay, clone(THEME_BUNDLES[theme] || {}));
  toast(`已切换主题「${themes.find((t) => t.key === theme)?.name || theme}」`);
}

function applyPreset(key) {
  if (!state.config) return;
  const data = PRESET_DATA[key];
  if (!data) return;
  mergeInto(state.config.overlay, clone(data));
  toast(`已套用「${presets.find((p) => p.key === key)?.name || key}」`);
}

/* ------------------------------------------------------------------ */
/* 状态                                                                 */
/* ------------------------------------------------------------------ */

const source = computed(() => state.status?.source || { state: 'idle', message: '未启动', frames: 0, events: 0 });
const mode = computed(() => state.status?.source?.mode || state.config?.source?.mode || 'app');

const STATE_TEXT = { idle: '未启动', launching: '启动中', 'login-required': '等待登录', capturing: '接收中', error: '出错' };

const stateLabel = computed(() => {
  const s = source.value.state || 'idle';
  const base = STATE_TEXT[s] || s;
  return mode.value === 'mock' && s === 'capturing' ? `模拟 · ${base}` : base;
});

const stateKind = computed(() => {
  const s = source.value.state || 'idle';
  if (s === 'capturing') return 'ok';
  if (s === 'error') return 'err';
  if (s === 'launching' || s === 'login-required') return 'warn';
  return 'idle';
});

const isRunning = computed(() => ['capturing', 'launching', 'login-required'].includes(source.value.state));

const kv = computed(() => {
  const s = source.value;
  return {
    state: stateLabel.value,
    frames: s.frames ?? 0,
    events: s.events ?? 0,
    sockets: s.sockets ?? s.ws ?? 0,
    clients: s.clients ?? 0,
  };
});

const sourceNotice = computed(() => {
  const s = source.value;
  const m = mode.value;
  const st = s.state || 'idle';
  if (st === 'error') return { kind: 'danger', text: s.message || '出错了，请查看日志或重新启动采集。' };
  if (st === 'login-required') return { kind: 'warn', text: '需要登录：请在弹出的窗口里登录小红书，并进入能看见弹幕的页面。' };
  if (st === 'capturing') {
    let extra = '';
    const unknown = s.unknownTypes ? Object.keys(s.unknownTypes).length : 0;
    if (unknown) extra = `；发现 ${unknown} 种未知消息类型，可在调试页查看原始帧。`;
    return { kind: 'ok', text: `已连上弹幕通道，观众发的弹幕会自动出现在右侧预览里。${extra}` };
  }
  if (st === 'launching') return { kind: 'info', text: s.message || '正在启动…' };
  if (m === 'mock') return { kind: 'info', text: '当前是模拟数据源，不会联网，也不会抓真实弹幕。想正式使用请把「数据源」切成小红书直播助手或网页中控台。' };
  if (m === 'app') return { kind: 'info', text: '点右上角「启动采集」开始。首次使用会拉起「小红书直播助手」并自动接上弹幕（请先把正在运行的直播助手完全退出）。' };
  return { kind: 'info', text: '点右上角「启动采集」开始。首次使用会打开浏览器让你登录小红书。' };
});

const ttsLine = computed(() => {
  const t = state.status?.tts;
  if (!t) return '未开启';
  if (!t.enabled) return '未开启';
  const parts = [`已播 ${t.played || 0} 条`];
  if (t.queue > 0) parts.push(`队列 ${t.queue}`);
  if (t.overlayStale) return `已播 ${t.played || 0} 条 · 弹幕层页面版本过旧${t.overlayBuild ? `（${t.overlayBuild}）` : ''}，请在 OBS 里右键浏览器源 → 刷新页面`;
  if (t.overlayClients > 0) {
    parts.push(`弹幕层在线 ${t.overlayClients}`);
    if (t.lastPlay && t.lastPlay.ok) parts.push(`上次播放成功`);
    if (t.lastError) parts.push(`最近错误：${t.lastError}`);
    return parts.join(' · ');
  }
  if (t.unknownClients > 0) return `${parts.join(' · ')} · 检测到旧版弹幕层页面，请刷新 OBS 浏览器源`;
  if (t.spoken || t.played || t.failed) {
    return `${parts.join(' · ')} · 没有可用的弹幕层连接（OBS 里那个浏览器源没开，或者页面还是旧版）`;
  }
  return `${parts.join(' · ')} · 没有弹幕层页面连接（OBS 里那个浏览器源没开？）`;
});

async function pollStatus() {
  try {
    const r = await api('/api/status');
    state.status = r;
    state.online = true;
  } catch {
    state.online = false;
  }
}

/* ------------------------------------------------------------------ */
/* 采集操作                                                             */
/* ------------------------------------------------------------------ */

async function doStart() {
  try {
    await saveNow();
    await api('/api/start', { method: 'POST' });
    toast('已启动采集');
    await pollStatus();
  } catch (err) {
    toast(err.message, 'error');
  }
}
async function doStop() {
  try {
    await api('/api/stop', { method: 'POST' });
    toast('已停止采集');
    await pollStatus();
  } catch (err) {
    toast(err.message, 'error');
  }
}
async function doRestart() {
  try {
    await saveNow();
    await api('/api/restart', { method: 'POST' });
    toast('已重启采集');
    await pollStatus();
  } catch (err) {
    toast(err.message, 'error');
  }
}
async function doAction(url, okText) {
  try {
    await api(url, { method: 'POST' });
    toast(okText);
  } catch (err) {
    toast(err.message, 'error');
  }
}

function openPreview() {
  window.open('/overlay', 'xhs-overlay-preview', 'width=800,height=1000');
}

async function doTest(kind) {
  try {
    await api('/api/test', { method: 'POST', body: { kind } });
    toast('已发送测试弹幕');
  } catch (err) {
    toast(err.message, 'error');
  }
}

/* ------------------------------------------------------------------ */
/* 控制台地址预设                                                       */
/* ------------------------------------------------------------------ */

const consolePreset = computed({
  get() {
    const url = state.config?.source?.consoleUrl || '';
    if (url === CONSOLE_PRESETS.ark) return 'ark';
    if (url === CONSOLE_PRESETS.pgy) return 'pgy';
    return 'custom';
  },
  set(v) {
    if (!state.config || v === 'custom') return;
    if (CONSOLE_PRESETS[v]) state.config.source.consoleUrl = CONSOLE_PRESETS[v];
  },
});

/* ------------------------------------------------------------------ */
/* 语音试听                                                             */
/* ------------------------------------------------------------------ */

async function playPreviewLocally(id) {
  for (let i = 0; i < 25; i++) {
    try {
      const res = await fetch(`/api/tts/audio/${id}`);
      if (res.ok) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audio.onended = () => URL.revokeObjectURL(url);
        await audio.play();
        return;
      }
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  toast('试听音频获取失败', 'error');
}

async function testTts() {
  const text = ttsTestText.value.trim() || '这个颜色也太好看了吧';
  ttsTesting.value = true;
  try {
    await saveNow();
    const r = await api('/api/tts/preview', { method: 'POST', body: { text } });
    toast('已合成，正在试听');
    playPreviewLocally(r.item.id);
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    ttsTesting.value = false;
  }
}

/* ------------------------------------------------------------------ */
/* 配置备份                                                             */
/* ------------------------------------------------------------------ */

function exportConfig() {
  const blob = new Blob([JSON.stringify(state.config, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `xhs-danmaku-config-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast('已导出配置');
}

function pickImport() {
  fileInput.value?.click();
}

async function onImportFile(ev) {
  const file = ev.target.files?.[0];
  ev.target.value = '';
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    const patch = {};
    for (const k of ['overlay', 'source', 'tts']) if (parsed[k] && typeof parsed[k] === 'object') patch[k] = parsed[k];
    if (!Object.keys(patch).length) throw new Error('文件里没有可导入的配置（overlay / source / tts）');
    await api('/api/config', { method: 'PUT', body: patch });
    await reloadConfig();
    toast('已导入配置');
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function resetConfig() {
  try {
    await ElMessageBox.confirm('会把所有样式、采集、语音设置恢复为默认值，确定吗？', '恢复默认配置', {
      confirmButtonText: '恢复默认',
      cancelButtonText: '取消',
      type: 'warning',
    });
  } catch {
    return;
  }
  try {
    await api('/api/config/reset', { method: 'POST' });
    await reloadConfig();
    toast('已恢复默认配置');
  } catch (err) {
    toast(err.message, 'error');
  }
}

/* ------------------------------------------------------------------ */
/* 复制 OBS 地址                                                        */
/* ------------------------------------------------------------------ */

const obsUrl = computed(() => `${location.origin}/overlay`);

async function copyObs() {
  try {
    await navigator.clipboard.writeText(obsUrl.value);
    toast('已复制 OBS 地址');
  } catch {
    const ta = document.createElement('textarea');
    ta.value = obsUrl.value;
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      toast('已复制 OBS 地址');
    } catch {
      toast('复制失败，请手动选择地址复制', 'error');
    }
    ta.remove();
  }
}

/* ------------------------------------------------------------------ */
/* 原始帧                                                               */
/* ------------------------------------------------------------------ */

async function refreshRaw() {
  try {
    const r = await api('/api/raw?limit=80');
    state.rawItems = r.items || [];
  } catch {
    /* ignore */
  }
}

function toggleRaw() {
  state.rawOn = !state.rawOn;
  if (state.rawOn) {
    refreshRaw();
    rawTimer = setInterval(refreshRaw, 1500);
  } else {
    clearInterval(rawTimer);
    rawTimer = null;
  }
}

async function clearRaw() {
  try {
    await api('/api/raw/clear', { method: 'POST' });
    state.rawItems = [];
    toast('已清空原始帧');
  } catch (err) {
    toast(err.message, 'error');
  }
}

function fmtRaw(entry) {
  try {
    const cloneEntry = { ...entry };
    delete cloneEntry.ts;
    return JSON.stringify(cloneEntry);
  } catch {
    return String(entry);
  }
}

/* ------------------------------------------------------------------ */
/* 日志                                                                 */
/* ------------------------------------------------------------------ */

function fmtBytes(n) {
  if (!n) return '0 B';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

async function refreshLogs() {
  try {
    const [r, t] = await Promise.all([api('/api/logs'), api('/api/logs/tail?lines=80')]);
    state.logs = r.files || [];
    state.logDir = r.dir || '';
    state.logTotal = r.totalBytes || 0;
    state.logTail = t.lines || [];
  } catch {
    /* ignore */
  }
}

function downloadLogs() {
  const a = document.createElement('a');
  a.href = '/api/logs/download';
  a.download = '';
  document.body.appendChild(a);
  a.click();
  a.remove();
  toast('正在生成日志包，请稍候…');
  setTimeout(refreshLogs, 1500);
}

async function clearLogs() {
  try {
    await ElMessageBox.confirm('会删除本机已保存的所有日志文件，确定吗？', '清空日志', {
      confirmButtonText: '清空',
      cancelButtonText: '取消',
      type: 'warning',
    });
  } catch {
    return;
  }
  try {
    await api('/api/logs/clear', { method: 'POST' });
    await refreshLogs();
    toast('已清空日志');
  } catch (err) {
    toast(err.message, 'error');
  }
}

/* ------------------------------------------------------------------ */
/* 标签切换                                                             */
/* ------------------------------------------------------------------ */

function switchTab(key) {
  state.tab = key;
  localStorage.setItem('xhs-admin-tab', key);
  if (key === 'debug') {
    refreshRaw();
    refreshLogs();
    if (!logTimer) logTimer = setInterval(refreshLogs, 3000);
  } else if (logTimer) {
    clearInterval(logTimer);
    logTimer = null;
  }
}

/* ------------------------------------------------------------------ */
/* WebSocket                                                            */
/* ------------------------------------------------------------------ */

function connectWs() {
  try {
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  } catch {
    return;
  }
  ws.onopen = () => {
    state.wsOnline = true;
    ws.send(JSON.stringify({ type: 'hello', kind: 'admin', build: 'admin' }));
  };
  ws.onmessage = (ev) => {
    try {
      const msg = JSON.parse(ev.data);
      if (msg.type === 'source') {
        state.status = { ...(state.status || {}), source: msg.data };
      }
    } catch {
      /* ignore */
    }
  };
  ws.onerror = () => {};
  ws.onclose = () => {
    state.wsOnline = false;
    wsReconnect = setTimeout(connectWs, 2000);
  };
}

/* ------------------------------------------------------------------ */
/* 检测更新                                                             */
/* ------------------------------------------------------------------ */

const updateInfo = ref(null);
const updateChecking = ref(false);
const updateDownloading = ref('');

const updateStatusText = computed(() => {
  const u = updateInfo.value;
  if (updateChecking.value && !u) return '正在检查更新…';
  if (!u) return '点击「检查更新」看看有没有新版本';
  if (u.status === 'available') return `发现新版本 v${u.latest}（当前 v${u.current}）${u.sourceLabel ? ' · ' + u.sourceLabel : ''}`;
  if (u.status === 'latest') return `已是最新版本（v${u.current}）${u.sourceLabel ? ' · ' + u.sourceLabel : ''}`;
  if (u.status === 'no-release') return '还没有发布正式版本';
  if (u.status === 'error') return u.error || '检查更新失败';
  return '';
});

const fmtDate = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

async function checkUpdate(force = false) {
  if (updateChecking.value) return;
  updateChecking.value = true;
  try {
    const r = await api('/api/update/check' + (force ? '?force=1' : ''));
    updateInfo.value = r;
    if (force) {
      if (r.status === 'available') toast(`发现新版本 v${r.latest}`, 'success');
      else if (r.status === 'latest') toast('已是最新版本');
      else if (r.status === 'error') toast(r.error || '检查更新失败', 'warning');
      else toast('还没有发布正式版本');
    }
  } catch (err) {
    if (force) toast(`检查更新失败：${err.message}`, 'error');
  } finally {
    updateChecking.value = false;
  }
}

function downloadUpdate(kind = 'installer') {
  const u = updateInfo.value;
  const asset = kind === 'portable' ? u?.portable : u?.installer;
  if (!asset) return;
  const a = document.createElement('a');
  a.href = `/api/update/asset?kind=${kind}`;
  a.download = asset.name || '';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  toast(`开始下载 ${asset.name}，下载完成后运行安装即可`);
}

async function openReleasePage() {
  const target = updateInfo.value?.htmlUrl || 'https://github.com/Sky-senge/xhs-danmaku/releases/latest';
  try {
    await api('/api/update/open', { method: 'POST', body: { url: target } });
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function openGiteeReleasePage() {
  try {
    await api('/api/update/open', { method: 'POST', body: { url: 'https://gitee.com/fuSenQaQ/xhs-danmaku/releases/latest' } });
  } catch (err) {
    toast(err.message, 'error');
  }
}

/* ------------------------------------------------------------------ */
/* 生命周期                                                             */
/* ------------------------------------------------------------------ */

onMounted(async () => {
  if (!tabs.find((t) => t.key === state.tab)) state.tab = 'style';

  window.addEventListener('error', (e) => {
    clientLog('error', 'admin', e.message, { stack: e.error?.stack || '' });
  });
  window.addEventListener('unhandledrejection', (e) => {
    clientLog('error', 'admin', e.reason?.message || String(e.reason), { stack: e.reason?.stack || '' });
  });

  try {
    await reloadConfig();
    const h = await api('/api/health');
    state.version = h.version || '';
  } catch (err) {
    toast(`加载配置失败：${err.message}`, 'error');
  }

  await pollStatus();
  pollTimer = setInterval(pollStatus, 1000);
  connectWs();
  checkUpdate(false);

  if (previewBox.value) {
    ro = new ResizeObserver(() => {
      if (previewBox.value) previewScale.value = previewBox.value.clientWidth / 800;
    });
    ro.observe(previewBox.value);
    previewScale.value = previewBox.value.clientWidth / 800;
  }

  if (state.tab === 'debug') {
    refreshRaw();
    refreshLogs();
    logTimer = setInterval(refreshLogs, 3000);
  }
});

onBeforeUnmount(() => {
  clearTimeout(saveTimer);
  clearTimeout(wsReconnect);
  clearInterval(pollTimer);
  clearInterval(rawTimer);
  clearInterval(logTimer);
  try {
    ro?.disconnect();
  } catch {
    /* ignore */
  }
  try {
    ws?.close();
  } catch {
    /* ignore */
  }
});
</script>

<template>
  <div class="shell">
    <aside class="sidebar">
      <div class="brand">
        <div class="brand-logo">小</div>
        <div class="brand-text">
          <div class="brand-name">弹幕姬</div>
          <div class="brand-sub">小红书直播 · OBS</div>
        </div>
      </div>

      <nav class="nav" id="tabs">
        <button
          v-for="t in tabs"
          :key="t.key"
          class="nav-item"
          :class="{ active: state.tab === t.key }"
          :data-tab="t.key"
          type="button"
          @click="switchTab(t.key)"
        >
          <el-icon :size="18"><component :is="t.icon" /></el-icon>
          <span>{{ t.label }}</span>
          <span v-if="t.key === 'source' && state.status" class="nav-dot" :class="stateKind"></span>
        </button>
      </nav>

      <div class="sidebar-foot">
        <div class="foot-version">
          <span>v{{ state.version || '1.1.0' }}</span>
          <button class="foot-check" type="button" @click="switchTab('advanced'); checkUpdate(true)">检查更新</button>
        </div>
        <div class="foot-note">本地运行 · 数据不出本机</div>
        <div class="foot-ws" :class="{ on: state.wsOnline }">
          <span class="dot"></span>{{ state.wsOnline ? '实时连接正常' : '实时连接重连中…' }}
        </div>
        <button v-if="updateInfo?.hasUpdate" class="foot-update" type="button" @click="switchTab('advanced')">
          <span class="dot"></span>发现新版本 v{{ updateInfo.latest }}
        </button>
        <button class="foot-quit" type="button" @click="quitApp">
          <el-icon :size="13"><SwitchButton /></el-icon>退出程序
        </button>
      </div>
    </aside>

    <div class="main">
      <header class="topbar">
        <div class="topbar-title">
          <h1>{{ tabs.find((t) => t.key === state.tab)?.label || '控制台' }}</h1>
          <div class="state-pill" :class="stateKind" id="stateBadge" :data-state="stateKind">
            <span class="dot"></span>
            <span id="stateText">{{ stateLabel }}</span>
          </div>
        </div>
        <div class="topbar-actions">
          <span class="saved-hint" id="savedHint">{{ state.savedText }}</span>
          <el-button id="btnStart" type="primary" round :icon="VideoPlay" @click="doStart">启动采集</el-button>
          <el-button id="btnStop" round :icon="VideoPause" :disabled="!isRunning" @click="doStop">停止</el-button>
          <el-button id="btnRestart" round :icon="Refresh" @click="doRestart">重启</el-button>
        </div>
      </header>

      <div v-if="!state.config" class="loading-card">
        <el-icon class="is-loading" :size="22"><Refresh /></el-icon>
        <span>正在加载配置…</span>
      </div>

      <div v-else class="content">
        <div class="content-left">
          <!-- ======================= 样式 ======================= -->
          <section v-if="state.tab === 'style'" class="pane" data-pane="style">
            <div class="card">
              <div class="card-title-row">
                <h2>主题</h2>
                <el-tag size="small" round effect="dark" type="danger">实时同步到 OBS</el-tag>
              </div>
              <p class="hint">点一下就换，右侧预览和 OBS 里的画面会立刻同步。</p>
              <div class="theme-grid" id="themeCards">
                <button
                  v-for="t in themes"
                  :key="t.key"
                  class="theme-card"
                  :class="{ active: state.config.overlay.theme === t.key }"
                  :data-theme="t.key"
                  type="button"
                  @click="applyTheme(t.key)"
                >
                  <span class="theme-mini" :class="'mini-' + t.key"><i></i><i></i><i></i></span>
                  <em>{{ t.name }}</em>
                  <el-icon v-if="state.config.overlay.theme === t.key" class="theme-check"><CircleCheckFilled /></el-icon>
                </button>
              </div>

              <el-divider border-style="dashed" />

              <p class="hint" style="margin-bottom: 10px">一键风格（会覆盖字号 / 颜色 / 卡片等细节，之后还能继续微调）</p>
              <div class="preset-row">
                <button
                  v-for="p in presets"
                  :key="p.key"
                  class="preset-chip"
                  :data-preset="p.key"
                  type="button"
                  @click="applyPreset(p.key)"
                >
                  {{ p.name }}
                </button>
              </div>
            </div>

            <div class="card">
              <h2>排版</h2>
              <div class="field-grid cols-3">
                <Field v-model="state.config.overlay.newestAt" label="新消息位置" type="select" :options="[{ value: 'bottom', label: '底部（向上滚）' }, { value: 'top', label: '顶部（向下滚）' }]" path="overlay.newestAt" />
                <Field v-model="state.config.overlay.align" label="水平对齐" type="select" :options="[{ value: 'left', label: '左对齐' }, { value: 'center', label: '居中' }, { value: 'right', label: '右对齐' }]" path="overlay.align" />
                <Field v-model="state.config.overlay.maxItems" label="最多显示条数" type="number" :min="1" :max="40" :step="1" path="overlay.maxItems" />
                <Field v-model="state.config.overlay.ttlMs" label="停留时长（毫秒，0 = 不消失）" type="number" :min="0" :max="120000" :step="500" path="overlay.ttlMs" />
                <Field v-model="state.config.overlay.gap" label="行间距 px" type="number" :min="0" :max="40" :step="1" path="overlay.gap" />
                <Field v-model="state.config.overlay.wrap" label="长弹幕换行" type="select" :options="[{ value: true, label: '开启（推荐）' }, { value: false, label: '关闭（一行，超出省略）' }]" path="overlay.wrap" />
                <Field v-model="state.config.overlay.maxLines" label="最多显示行数（0 = 不限）" type="number" :min="0" :max="12" :step="1" path="overlay.maxLines" />
                <Field v-model="state.config.overlay.maxWidthPct" label="最大宽度（视口 %）" type="number" :min="20" :max="100" :step="1" path="overlay.maxWidthPct" />
                <Field v-model="state.config.overlay.paddingTop" label="上边距 px" type="number" :min="0" :max="600" :step="4" path="overlay.paddingTop" />
                <Field v-model="state.config.overlay.paddingBottom" label="下边距 px" type="number" :min="0" :max="600" :step="4" path="overlay.paddingBottom" />
                <Field v-model="state.config.overlay.paddingSide" label="左右边距 px" type="number" :min="0" :max="600" :step="4" path="overlay.paddingSide" />
              </div>
            </div>

            <div class="card">
              <h2>文字</h2>
              <div class="field-grid cols-3">
                <div class="field span-2">
                  <label class="field-label">字号 <b>{{ state.config.overlay.fontSize }}</b> px</label>
                  <el-slider v-model="state.config.overlay.fontSize" :min="12" :max="64" :step="1" show-input size="small" />
                </div>
                <Field v-model="state.config.overlay.fontFamily" label="字体" type="select" :options="FONT_OPTIONS" path="overlay.fontFamily" />
                <Field v-model="state.config.overlay.fontWeight" label="字重" type="select" :options="WEIGHT_OPTIONS" path="overlay.fontWeight" />
                <Field v-model="state.config.overlay.lineHeight" label="行高" type="number" :min="1" :max="2.4" :step="0.05" path="overlay.lineHeight" />
                <Field v-model="state.config.overlay.color" label="正文颜色" type="color" path="overlay.color" />
                <Field v-model="state.config.overlay.nicknameColor" label="昵称颜色（取色关闭时生效）" type="color" path="overlay.nicknameColor" />
                <Field v-model="state.config.overlay.nicknameColorize" label="昵称每人不同色" type="select" :options="YES_NO()" path="overlay.nicknameColorize" />
                <Field v-model="state.config.overlay.textStroke" label="文字描边" type="switch" path="overlay.textStroke" />
                <Field v-model="state.config.overlay.shadow" label="文字阴影" type="switch" path="overlay.shadow" />
                <Field v-model="state.config.overlay.textStrokeWidth" label="描边宽度 px" type="number" :min="0" :max="8" :step="0.5" path="overlay.textStrokeWidth" />
                <Field v-model="state.config.overlay.textStrokeColor" label="描边颜色（支持 rgba）" type="text" placeholder="rgba(0,0,0,0.85)" path="overlay.textStrokeColor" />
              </div>
            </div>

            <div class="card">
              <h2>卡片与头像</h2>
              <div class="switch-row">
                <Field v-model="state.config.overlay.card.enabled" label="显示卡片背景" type="switch" path="overlay.card.enabled" />
                <Field v-model="state.config.overlay.avatar.show" label="显示头像" type="switch" path="overlay.avatar.show" />
              </div>
              <div class="field-grid cols-3" style="margin-top: 16px">
                <Field v-model="state.config.overlay.card.bg" label="卡片背景（支持 rgba / 渐变）" type="text" placeholder="rgba(18,18,20,0.55)" class="span-2" path="overlay.card.bg" />
                <Field v-model="state.config.overlay.card.border" label="卡片边框（CSS 值，留空为无）" type="text" placeholder="1px solid rgba(255,255,255,0.10)" class="span-2" path="overlay.card.border" />
                <Field v-model="state.config.overlay.card.radius" label="圆角 px" type="number" :min="0" :max="60" :step="1" path="overlay.card.radius" />
                <Field v-model="state.config.overlay.card.paddingX" label="内边距 X" type="number" :min="0" :max="60" :step="1" path="overlay.card.paddingX" />
                <Field v-model="state.config.overlay.card.paddingY" label="内边距 Y" type="number" :min="0" :max="60" :step="1" path="overlay.card.paddingY" />
                <Field v-model="state.config.overlay.card.blur" label="背景模糊 px" type="number" :min="0" :max="40" :step="1" path="overlay.card.blur" />
                <Field v-model="state.config.overlay.avatar.size" label="头像尺寸 px" type="number" :min="16" :max="96" :step="2" path="overlay.avatar.size" />
              </div>
            </div>

            <div class="card">
              <h2>动画</h2>
              <div class="field-grid cols-3">
                <Field v-model="state.config.overlay.animation.in" label="入场动画" type="select" :options="[{ value: 'slide', label: '滑入' }, { value: 'fade', label: '淡入' }, { value: 'pop', label: '弹出' }, { value: 'up', label: '上浮' }, { value: 'none', label: '无' }]" path="overlay.animation.in" />
                <Field v-model="state.config.overlay.animation.inDuration" label="入场时长 ms" type="number" :min="0" :max="2000" :step="20" path="overlay.animation.inDuration" />
                <Field v-model="state.config.overlay.animation.outDuration" label="出场时长 ms" type="number" :min="0" :max="2000" :step="20" path="overlay.animation.outDuration" />
              </div>
            </div>

            <div class="card">
              <h2>关键词高亮</h2>
              <p class="hint">命中关键词的文字会被高亮，适合提醒「链接」「抽奖」这类消息。</p>
              <div class="field-grid cols-3">
                <Field v-model="state.config.overlay.highlight.keywords" label="关键词（每行一个，也可用逗号分隔）" type="array" :rows="3" placeholder="抽奖&#10;福利&#10;链接" class="span-2" path="overlay.highlight.keywords" />
                <Field v-model="state.config.overlay.highlight.color" label="高亮文字色" type="color" path="overlay.highlight.color" />
                <Field v-model="state.config.overlay.highlight.bg" label="高亮背景（支持 rgba）" type="text" placeholder="rgba(255,77,109,0.85)" class="span-2" path="overlay.highlight.bg" />
              </div>
            </div>
          </section>

          <!-- ======================= 采集 ======================= -->
          <section v-if="state.tab === 'source'" class="pane" data-pane="source">
            <div class="card">
              <h2>采集控制</h2>
              <p class="hint">
                插件不会破解小红书的签名，而是<b>旁听</b>真实客户端自己的弹幕长连接：要么接管「小红书直播助手」，要么开一个真实 Chrome 打开能看见弹幕的网页。两条路走的是同一个通道，解析代码完全一样。
              </p>
              <div class="field-grid cols-2">
                <Field v-model="state.config.source.mode" label="数据源" type="select" :options="[{ value: 'app', label: '小红书直播助手（普通用户推荐）' }, { value: 'xhs', label: '网页中控台（商家 / 达人后台）' }, { value: 'mock', label: '本地模拟数据（调试样式）' }]" path="source.mode" />
                <Field v-if="state.config.source.mode === 'xhs'" v-model="state.config.source.headless" label="浏览器窗口" type="select" :options="[{ value: false, label: '显示窗口（推荐，扫码要用）' }, { value: true, label: '隐藏窗口' }]" path="source.headless" />
                <Field v-if="state.config.source.mode === 'app'" v-model="state.config.source.debugPort" label="调试端口（被占用就换一个）" type="number" :min="1024" :max="65535" path="source.debugPort" />
              </div>

              <div v-if="state.config.source.mode === 'app'" class="notice info small-notice">
                <b>普通用户用这个就行。</b>插件会自己拉起「小红书直播助手」，从 App 自己的弹幕长连接里读消息——不需要中控台权限，也不用再扫一次码（用的是 App 里已登录的账号）。如果 App 现在正开着，请先<b>完全退出</b>（右键托盘图标 → 退出），再点右上角「启动采集」。万一拉不起来，可以右键本程序「以管理员身份运行」后重试。
              </div>

              <Field v-if="state.config.source.mode === 'app'" v-model="state.config.source.appPath" label="直播助手位置（留空自动探测）" type="text" placeholder="留空即可，例如 D:\Program Files\xhs-live-helper\4.11.0_xxx\xhs-live-helper.exe" path="source.appPath" class="mt-3" />

              <div v-if="state.config.source.mode === 'xhs'" class="mt-3">
                <label class="field-label">中控台地址（哪个网页能看到弹幕，就填哪个）</label>
                <div class="url-row">
                  <el-select v-model="consolePreset" style="width: 240px; flex: none">
                    <el-option value="ark" label="方舟 · 商家（店铺）直播中控台" />
                    <el-option value="pgy" label="蒲公英 · 达人直播中控台" />
                    <el-option value="custom" label="自定义" />
                  </el-select>
                  <el-input v-model="state.config.source.consoleUrl" />
                </div>
              </div>

              <div v-if="state.config.source.mode === 'xhs'" class="notice info small-notice">
                <b>方舟</b>是商家（店铺）后台，普通个人账号登进去可能只看到招商 / 入驻页面；达人直播在 <b>蒲公英</b>；如果你用「小红书直播助手」开播、App 里就能看弹幕，那就打开<b>自己的直播间页面</b>即可。拿不准也没关系：启动后在弹出的窗口里自己点进能看见弹幕的页面，插件会自动接上<b>任何标签页</b>里的弹幕通道。
              </div>

              <div class="sub-card">
                <h3>主播自己发的弹幕</h3>
                <p class="hint">
                  观众发言是服务端推给你自己的，能旁听到；<b>你自己发的那句不会推回来</b>（推了就成自己收自己），所以插件改成在「发出去的那一刻」截住它，补成一条正常弹幕。
                </p>
                <Field v-model="state.config.source.captureSelf" label="把自己发的弹幕也显示出来" type="switch" path="source.captureSelf" />
              </div>

              <div class="action-row">
                <template v-if="state.config.source.mode === 'xhs'">
                  <el-button id="btnLogin" size="small" @click="doAction('/api/login', '已打开登录页')">打开登录页</el-button>
                  <el-button id="btnReload" size="small" @click="doAction('/api/reload', '已刷新中控台')">刷新中控台</el-button>
                  <el-button id="btnFocus" size="small" @click="doAction('/api/focus', '已调到前台')">把浏览器调到前台</el-button>
                </template>
                <el-button v-if="state.config.source.mode === 'app'" id="btnFocusApp" size="small" @click="doAction('/api/focus', '已把直播助手调到前台')">把直播助手调到前台</el-button>
              </div>

              <div class="kv-grid">
                <div class="kv-item"><span>状态</span><b id="kvState">{{ kv.state }}</b></div>
                <div class="kv-item"><span>已收帧</span><b id="kvFrames">{{ kv.frames }}</b></div>
                <div class="kv-item"><span>已出弹幕</span><b id="kvEvents">{{ kv.events }}</b></div>
                <div class="kv-item"><span>WS 连接</span><b id="kvSockets">{{ kv.sockets }}</b></div>
                <div class="kv-item"><span>弹幕层在线</span><b id="kvClients">{{ kv.clients }}</b></div>
              </div>

              <div class="notice" :class="sourceNotice.kind" id="sourceNotice">
                <el-icon><InfoFilled /></el-icon>
                <span>{{ sourceNotice.text }}</span>
              </div>
            </div>

            <div class="card">
              <h2>怎么开播都能用</h2>
              <p class="hint">推流方式和弹幕采集无关：你用 OBS 直接推、用「小红书直播助手」推，都走同一条弹幕通道。下面按数据源分成两种，插件会自动按你选的走。</p>
              <div v-if="state.config.source.mode === 'app'" class="steps">
                <div><b>1</b><span>先把「小红书直播助手」完全退出（含托盘图标），插件要自己带调试端口把它拉起来</span></div>
                <div><b>2</b><span>点右上角「启动采集」，插件会自动打开直播助手，并接上它的弹幕长连接</span></div>
                <div><b>3</b><span>在 App 里登录、开播；状态变成「接收中」后右侧预览就会滚起来</span></div>
                <div><b>4</b><span>把 OBS 地址填进 OBS 的「浏览器」源，宽度 800、高度 1000</span></div>
              </div>
              <div v-else-if="state.config.source.mode === 'xhs'" class="steps">
                <div><b>1</b><span>点右上角「启动采集」，会弹出一个 Chrome 窗口</span></div>
                <div><b>2</b><span>在该窗口登录小红书（商家登方舟、达人登蒲公英），进入能看见弹幕的页面</span></div>
                <div><b>3</b><span>状态变成「接收中」后，右侧预览就会开始滚动弹幕</span></div>
                <div><b>4</b><span>把 OBS 地址填进 OBS 的「浏览器」源，宽度 800、高度 1000</span></div>
              </div>
              <div v-else class="steps">
                <div><b>1</b><span>点右上角「启动采集」，开始产生本地模拟弹幕</span></div>
                <div><b>2</b><span>在「样式」「消息」「过滤」里随意调整，右侧预览实时生效</span></div>
                <div><b>3</b><span>调好后把数据源切回「小红书直播助手」，重启采集即可正式使用</span></div>
                <div><b>4</b><span>把 OBS 地址填进 OBS 的「浏览器」源，宽度 800、高度 1000</span></div>
              </div>
            </div>
          </section>

          <!-- ======================= 语音播报 ======================= -->
          <section v-if="state.tab === 'voice'" class="pane" data-pane="voice">
            <div class="card">
              <h2>语音播报</h2>
              <p class="hint">
                把弹幕念出来。声音由弹幕层页面（OBS 浏览器源）发出，<b>记得在 OBS 里勾选「通过 OBS 控制音频」</b>，否则混音器里不会有这一路声音。
              </p>
              <Field v-model="state.config.tts.enabled" label="开启弹幕语音播报" type="switch" path="tts.enabled" />
              <div class="field-grid cols-2 mt-3">
                <Field v-model="state.config.tts.voice" label="音色（Edge 神经网络）" type="select" :options="VOICE_OPTIONS" path="tts.voice" />
                <Field v-model="state.config.tts.play" label="播到哪里" type="select" :options="[{ value: 'browser', label: '弹幕层页面（推荐，OBS 里勾选控制音频）' }, { value: 'local', label: '本机播放（ffplay，OBS 用「应用音频采集」抓）' }]" path="tts.play" />
              </div>
            </div>

            <div class="card">
              <h2>语速与节奏</h2>
              <p class="hint">直播高峰一秒好几条，念不完就丢掉后面的，保证念到的是「现在」的弹幕。</p>
              <div class="field-grid cols-2">
                <Field v-model="state.config.tts.rate" label="语速" type="percent" :min="-50" :max="80" :step="10" path="tts.rate" />
                <Field v-model="state.config.tts.volume" label="音量" type="percent" :min="-50" :max="50" :step="10" path="tts.volume" />
                <Field v-model="state.config.tts.minIntervalMs" label="两条之间最短间隔（毫秒）" type="number" :min="0" :max="5000" :step="100" path="tts.minIntervalMs" />
                <Field v-model="state.config.tts.maxQueue" label="最多排队几条（超出丢弃）" type="number" :min="1" :max="30" path="tts.maxQueue" />
                <Field v-model="state.config.tts.maxChars" label="单条最多念多少字" type="number" :min="10" :max="200" path="tts.maxChars" />
                <Field v-model="state.config.tts.readNickname" label="是否念昵称" type="select" :options="[{ value: false, label: '只念内容（推荐，不吵）' }, { value: true, label: '念「昵称说，内容」' }]" path="tts.readNickname" />
              </div>
            </div>

            <div class="card">
              <h2>试听</h2>
              <p class="hint">试听会走完整的合成流程，能听到就说明网络和音色都没问题。</p>
              <div class="url-row">
                <el-input id="ttsTestText" v-model="ttsTestText" placeholder="随便打一句，比如：这个颜色也太好看了吧" @keyup.enter="testTts" />
                <el-button id="btnTtsTest" :loading="ttsTesting" @click="testTts">试听</el-button>
              </div>
              <p class="hint small" id="ttsState" style="margin-top: 12px">{{ ttsLine }}</p>
            </div>
          </section>

          <!-- ======================= 消息 ======================= -->
          <section v-if="state.tab === 'message'" class="pane" data-pane="message">
            <div class="card">
              <h2>显示哪些消息</h2>
              <p class="hint">关闭的类型仍然会被接收和统计，只是不画到画面上。</p>
              <div class="switch-row">
                <Field v-model="state.config.overlay.show.comment" label="弹幕（文字）" type="switch" path="overlay.show.comment" />
                <Field v-model="state.config.overlay.show.enter" label="进场" type="switch" path="overlay.show.enter" />
                <Field v-model="state.config.overlay.show.follow" label="关注" type="switch" path="overlay.show.follow" />
                <Field v-model="state.config.overlay.show.like" label="点赞" type="switch" path="overlay.show.like" />
                <Field v-model="state.config.overlay.show.gift" label="礼物" type="switch" path="overlay.show.gift" />
              </div>
            </div>

            <div class="card">
              <h2>点赞合并</h2>
              <p class="hint">观众点赞是连击式的，一条一条画会瞬间刷满屏、把弹幕挤出去。攒够下面这个数量再画一条「某某 点了赞 ×20」。</p>
              <div class="field-grid cols-2">
                <Field v-model="state.config.overlay.likeStep" label="多少赞合并成一条（0 = 每条都显示）" type="number" :min="0" :max="500" path="overlay.likeStep" />
                <Field v-model="state.config.overlay.likeFlushMs" label="赞不够也最多等多久（毫秒）" type="number" :min="0" :max="60000" path="overlay.likeFlushMs" />
              </div>
            </div>

            <div class="card">
              <h2>事件文案</h2>
              <p class="hint">比如把「关注了主播」改成「新朋友关注」，会立刻反映到画面上。</p>
              <div class="field-grid cols-2">
                <Field v-model="state.config.overlay.text.enter" label="进场" type="text" path="overlay.text.enter" />
                <Field v-model="state.config.overlay.text.follow" label="关注" type="text" path="overlay.text.follow" />
                <Field v-model="state.config.overlay.text.like" label="点赞" type="text" path="overlay.text.like" />
                <Field v-model="state.config.overlay.text.gift" label="礼物" type="text" path="overlay.text.gift" />
              </div>
            </div>

            <div class="card">
              <h2>状态角标</h2>
              <p class="hint">画面右下角显示「已连接 / 断线」，正式推流前记得关掉。</p>
              <Field v-model="state.config.overlay.showStatus" label="显示连接状态角标" type="switch" path="overlay.showStatus" />
            </div>
          </section>

          <!-- ======================= 过滤 ======================= -->
          <section v-if="state.tab === 'filter'" class="pane" data-pane="filter">
            <div class="card">
              <h2>过滤与防刷屏</h2>
              <p class="hint">被过滤掉的消息不会出现在弹幕层，也不会进入统计。</p>
              <div class="field-grid cols-2">
                <Field v-model="state.config.overlay.filter.blockKeywords" label="屏蔽关键词（命中即丢弃，每行一个）" type="array" :rows="4" placeholder="加微信&#10;私聊" path="overlay.filter.blockKeywords" />
                <Field v-model="state.config.overlay.filter.blockUsers" label="屏蔽用户（昵称或用户 ID，每行一个）" type="array" :rows="4" path="overlay.filter.blockUsers" />
                <Field v-model="state.config.overlay.filter.minLength" label="最短字数" type="number" :min="0" :max="100" path="overlay.filter.minLength" />
                <Field v-model="state.config.overlay.filter.maxLength" label="最长字数" type="number" :min="0" :max="500" path="overlay.filter.maxLength" />
                <Field v-model="state.config.overlay.filter.userCooldownMs" label="同一用户冷却 ms" type="number" :min="0" :max="60000" :step="100" path="overlay.filter.userCooldownMs" />
                <Field v-model="state.config.overlay.filter.ratePerSecond" label="全局每秒上限（0 = 不限）" type="number" :min="0" :max="200" path="overlay.filter.ratePerSecond" />
              </div>
            </div>
          </section>

          <!-- ======================= 高级 ======================= -->
          <section v-if="state.tab === 'advanced'" class="pane" data-pane="advanced">
            <div class="card update-card">
              <div class="card-title-row">
                <h2>关于与更新</h2>
                <el-tag v-if="updateInfo?.hasUpdate" size="small" round effect="dark" type="danger">有新版本</el-tag>
                <el-tag v-else size="small" round effect="plain" type="info">v{{ state.version || '1.1.1' }}</el-tag>
              </div>
              <p class="hint">控制台启动时会自动检查一次新版本（GitHub 为主，连不上 GitHub 时自动改用 Gitee 备用更新源），也可以随时手动检查。</p>
              <div class="update-status" :class="'is-' + (updateInfo?.status || 'idle')">
                <el-icon v-if="updateChecking" class="is-loading"><Refresh /></el-icon>
                <el-icon v-else-if="updateInfo?.hasUpdate"><Download /></el-icon>
                <el-icon v-else><CircleCheckFilled /></el-icon>
                <span class="update-status-text">{{ updateStatusText }}</span>
                <span v-if="updateInfo?.checkedAt && !updateChecking" class="update-time">检查于 {{ fmtDate(updateInfo.checkedAt) }}</span>
              </div>
              <div class="action-row update-actions">
                <el-button id="btnCheckUpdate" size="small" :loading="updateChecking" :icon="Refresh" @click="checkUpdate(true)">检查更新</el-button>
                <el-button v-if="updateInfo?.hasUpdate && updateInfo.installer" id="btnDownloadUpdate" size="small" type="primary" :icon="Download" @click="downloadUpdate('installer')">下载安装包</el-button>
                <el-button v-if="updateInfo?.hasUpdate && updateInfo.portable" id="btnDownloadPortable" size="small" plain :icon="Download" @click="downloadUpdate('portable')">下载便携版</el-button>
                <el-button id="btnOpenRelease" size="small" plain @click="openReleasePage">打开发布页</el-button>
                <el-button id="btnOpenGitee" size="small" plain @click="openGiteeReleasePage">Gitee 备用发布页</el-button>
              </div>
              <div v-if="updateInfo?.hasUpdate && updateInfo?.notes" class="release-notes-wrap">
                <div class="release-notes-title">
                  <span>v{{ updateInfo.latest }} 更新内容</span>
                  <span v-if="updateInfo.publishedAt" class="hint small" style="margin: 0">{{ fmtDate(updateInfo.publishedAt) }}</span>
                </div>
                <pre class="release-notes">{{ updateInfo.notes }}</pre>
              </div>
              <p v-if="updateInfo?.hasUpdate" class="hint small">下载完成后运行安装程序，会自动覆盖安装到原目录并保留配置与日志。</p>
            </div>

            <div class="card">
              <h2>自定义 CSS</h2>
              <p class="hint">追加到弹幕层页面，可以覆盖任何样式。改错了点「恢复默认」即可。</p>
              <Field v-model="state.config.overlay.customCss" label="" type="textarea" :rows="8" placeholder=".card { border-radius: 4px; }&#10;.nick { font-weight: 800; }" path="overlay.customCss" />
            </div>

            <div class="card">
              <h2>配置备份</h2>
              <p class="hint">换电脑或者调好一套想留着，导出成 JSON；以后导入回来即可。</p>
              <div class="action-row">
                <el-button id="btnSave" size="small" @click="saveNow(); toast('已保存')">立即保存</el-button>
                <el-button id="btnExport" size="small" @click="exportConfig">导出配置</el-button>
                <el-button id="btnImport" size="small" @click="pickImport">导入配置</el-button>
                <el-button id="btnReset" size="small" type="danger" plain @click="resetConfig">恢复默认</el-button>
                <input ref="fileInput" type="file" accept="application/json,.json" style="display: none" @change="onImportFile" />
              </div>
            </div>
          </section>

          <!-- ======================= 调试与日志 ======================= -->
          <section v-if="state.tab === 'debug'" class="pane" data-pane="debug">
            <div class="card">
              <div class="card-title-row">
                <h2>日志与诊断</h2>
                <el-tag size="small" round effect="plain" type="info">JSON Lines</el-tag>
              </div>
              <p class="hint">
                程序会把运行过程中的关键事件、错误、语音播报情况和前端报错写进本地日志文件。遇到问题时点「下载日志包」，把得到的 zip 发给开发者即可排查（里面包含日志与当前配置 / 状态快照）。
              </p>
              <div class="log-actions">
                <el-button id="btnDownloadLogs" type="primary" round :icon="Download" @click="downloadLogs">下载日志包</el-button>
                <el-button id="btnRefreshLogs" round :icon="Refresh" @click="refreshLogs">刷新</el-button>
                <el-button id="btnClearLogs" round plain type="danger" :icon="Delete" @click="clearLogs">清空日志</el-button>
              </div>
              <div class="log-meta">
                <span>日志目录：<code>{{ state.logDir || '（未知）' }}</code></span>
                <span>共 {{ state.logs.length }} 个文件 · {{ fmtBytes(state.logTotal) }}</span>
              </div>
              <div v-if="state.logs.length" class="log-files">
                <div v-for="f in state.logs.slice(0, 6)" :key="f.name" class="log-file-row">
                  <el-icon><Document /></el-icon>
                  <span class="name">{{ f.name }}</span>
                  <span class="size">{{ fmtBytes(f.size) }}</span>
                </div>
                <div v-if="state.logs.length > 6" class="hint small">…以及更早的 {{ state.logs.length - 6 }} 个文件</div>
              </div>
              <div class="log-tail" id="logTail">
                <div v-if="!state.logTail.length" class="empty">还没有日志，先启动采集或操作一下页面</div>
                <pre v-for="(line, i) in state.logTail" :key="i" class="log-line">{{ line }}</pre>
              </div>
            </div>

            <div class="card">
              <div class="card-title-row">
                <h2>原始帧调试</h2>
                <el-tag size="small" round effect="plain" type="info">最近 200 条</el-tag>
              </div>
              <p class="hint">协议变了、或者事件没出来时看这里。若出现大量「未知 type」，把 type 名字记下来就能补上映射。</p>
              <div class="action-row">
                <el-button id="btnRawToggle" size="small" :type="state.rawOn ? 'danger' : 'default'" @click="toggleRaw">{{ state.rawOn ? '停止记录' : '开始记录' }}</el-button>
                <el-button id="btnRawClear" size="small" plain @click="clearRaw">清空</el-button>
                <span class="hint" style="margin: 0; align-self: center" id="rawCount">{{ state.rawItems.length }} 条</span>
              </div>
              <div ref="rawList" class="raw-log" id="rawLog">
                <div v-if="!state.rawItems.length" class="empty">还没有记录</div>
                <pre v-for="(item, i) in state.rawItems" :key="i" class="raw-line">{{ fmtRaw(item) }}</pre>
              </div>
            </div>
          </section>
        </div>

        <!-- ======================= 右栏 ======================= -->
        <aside class="content-right">
          <div class="card preview-card">
            <div class="card-title-row">
              <h2>实时预览</h2>
              <span class="hint" style="margin: 0">800×1000 等比缩放</span>
            </div>
            <div class="preview-head">
              <span class="hint small" style="margin: 0">预览背景</span>
              <div class="seg" id="previewBg">
                <button type="button" :class="{ on: previewBg === 'dark' }" data-bg="dark" @click="previewBg = 'dark'">深色</button>
                <button type="button" :class="{ on: previewBg === 'light' }" data-bg="light" @click="previewBg = 'light'">浅色</button>
                <button type="button" :class="{ on: previewBg === 'green' }" data-bg="green" @click="previewBg = 'green'">绿幕</button>
              </div>
            </div>
            <div ref="previewBox" class="preview-outer">
              <div class="preview-wrap" :class="'bg-' + previewBg" :style="{ height: 1000 * previewScale + 'px' }">
                <iframe
                  id="preview"
                  src="/overlay?preview=1"
                  title="预览"
                  allowtransparency="true"
                  :style="{ width: '800px', height: '1000px', transform: `scale(${previewScale})` }"
                ></iframe>
              </div>
            </div>
            <div class="test-row">
              <el-button size="small" round data-test="comment" @click="doTest('comment')">弹幕</el-button>
              <el-button size="small" round data-test="enter" @click="doTest('enter')">进场</el-button>
              <el-button size="small" round data-test="follow" @click="doTest('follow')">关注</el-button>
              <el-button size="small" round data-test="like" @click="doTest('like')">点赞</el-button>
              <el-button size="small" round data-test="gift" @click="doTest('gift')">礼物</el-button>
              <el-button size="small" round plain id="btnPreviewOpen" @click="openPreview">新窗口</el-button>
            </div>
          </div>

          <div class="card obs-card">
            <h2>OBS 浏览器源</h2>
            <p class="hint">在 OBS 里加「浏览器」源，URL 粘贴下面的地址，宽 800、高 1000，自定义帧率不用勾。</p>
            <div class="url-row">
              <el-input id="obsUrl" :model-value="obsUrl" readonly />
              <el-button id="btnCopyObs" :icon="CopyDocument" @click="copyObs">复制</el-button>
            </div>
            <div class="notice info small-notice" style="margin-top: 12px">
              弹幕层页面背景是透明的，直接叠在直播画面上即可，不需要做色键。
            </div>
          </div>
        </aside>
      </div>
    </div>
  </div>
</template>
