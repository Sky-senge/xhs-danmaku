import { loadConfig, setRuntime, appVersion } from './config.js';
import { bus, KIND_LABEL } from './bus.js';
import { SourceManager } from './sources/index.js';
import { startServer } from './server.js';
import { installConsoleCapture, log } from './logger.js';
import { checkForUpdate } from './updater.js';

/**
 * 启动本地服务（命令行版与 Electron 桌面版共用）。
 * @param {{overrides?: object, autoStart?: boolean}} options
 */
export async function boot({ overrides = {}, autoStart = false } = {}) {
  installConsoleCapture();
  if (Object.keys(overrides).length) setRuntime(overrides);
  const cfg = loadConfig();

  log('info', 'app', `启动 小红书弹幕姬 v${appVersion()}`, {
    node: process.version,
    electron: process.versions.electron || null,
    platform: process.platform,
    arch: process.arch,
    pid: process.pid,
    dataDir: process.env.XHS_DANMAKU_DATA_DIR || undefined,
  });

  bus.setFilters(() => {
    const c = loadConfig();
    return {
      ...c.overlay.filter,
      show: c.overlay.show,
      likeStep: c.overlay.likeStep,
      likeFlushMs: c.overlay.likeFlushMs,
    };
  });

  const manager = new SourceManager(bus);

  let lastStatusLine = '';
  manager.onStatus((s) => {
    const line = `${s.mode || ''}|${s.state || ''}|${s.message || ''}`;
    if (line === lastStatusLine) return;
    lastStatusLine = line;
    log('info', 'source', `state=${s.state || ''} ${s.message || ''}`.trim(), {
      mode: s.mode || '',
      frames: s.frames ?? 0,
      events: s.events ?? 0,
    });
  });

  bus.on('event', (e) => {
    const text = String(e.text || '').replace(/\s+/g, ' ').slice(0, 200);
    log('info', 'event', `${KIND_LABEL[e.kind] || e.kind} | ${e.user?.name || ''} | ${text}`, {
      kind: e.kind,
      user: e.user?.name || '',
      text,
      ...(e.count != null ? { count: e.count } : {}),
    });
  });
  bus.on('raw', (entry) => {
    log('info', 'raw', `${entry.dir || 'raw'} ${entry.dir === 'unknown' ? entry.type || '' : entry.note || entry.text || ''}`.slice(0, 300), entry);
  });

  const { server, wss, broadcast } = startServer(manager, {
    onError: () => {},
    onQuit: () => {
      log('info', 'app', '收到退出请求，关闭服务');
      shutdown('api-quit')
        .catch(() => {})
        .finally(() => process.exit(0));
    },
  });

  await new Promise((resolve, reject) => {
    const onListening = () => {
      server.off('error', onError);
      resolve();
    };
    const onError = (err) => {
      server.off('listening', onListening);
      reject(err);
    };
    server.once('listening', onListening);
    server.once('error', onError);
  });

  const port = server.address()?.port || cfg.server.port;
  const host = cfg.server.host === '0.0.0.0' ? '127.0.0.1' : cfg.server.host;
  const url = `http://${host}:${port}`;
  log('info', 'app', `本地服务已启动 ${url}`);

  // 启动后自动检查一次更新（结果缓存 10 分钟，失败只写日志不影响启动）
  checkForUpdate().catch(() => {});

  if (autoStart || cfg.source.autoStart) {
    manager.start(loadConfig()).catch((err) => {
      log('error', 'source', `自动启动采集失败: ${err?.message || err}`);
      console.error('[source]', err.message);
    });
  }

  async function shutdown(reason = 'shutdown') {
    log('info', 'app', `正在退出（${reason}）`);
    try {
      await Promise.race([manager.stop(), new Promise((r) => setTimeout(r, 4000))]);
    } catch {
      /* ignore */
    }
    try {
      for (const client of wss.clients) {
        try { client.terminate(); } catch { /* ignore */ }
      }
      wss.close();
    } catch {
      /* ignore */
    }
    // 页面（Edge 窗口 / OBS 浏览器源）可能还保持着 keep-alive 连接，
    // 不强制断开的话 server.close() 永远等不到回调，进程退不掉。
    try { server.closeAllConnections?.(); } catch { /* ignore */ }
    await new Promise((resolve) => {
      const t = setTimeout(resolve, 1500);
      t.unref?.();
      server.close(() => { clearTimeout(t); resolve(); });
    });
  }

  return { server, wss, broadcast, manager, port, host, url, cfg, shutdown };
}
