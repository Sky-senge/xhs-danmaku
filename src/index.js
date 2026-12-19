import { spawn } from 'node:child_process';
import { boot } from './boot.js';
import { log } from './logger.js';

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(`--${name}`);
const value = (name) => {
  const hit = argv.find((a) => a.startsWith(`--${name}=`));
  if (hit) return hit.slice(name.length + 3);
  const i = argv.indexOf(`--${name}`);
  if (i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--')) return argv[i + 1];
  return undefined;
};

// 命令行参数只影响本次运行，不写回 config.json
const overrides = {};
if (flag('mock')) overrides.source = { ...(overrides.source || {}), mode: 'mock' };
if (flag('headless')) overrides.source = { ...(overrides.source || {}), headless: true };

const port = Number(value('port') || process.env.PORT || 0);
if (port) overrides.server = { ...(overrides.server || {}), port };

let app;
try {
  app = await boot({ overrides, autoStart: flag('mock') || flag('auto-start') });
} catch (err) {
  console.error(err?.code === 'EADDRINUSE' ? `端口被占用：${err.message}` : err?.message || err);
  process.exit(1);
}

const { server, url, manager, shutdown } = app;

function openBrowser(target) {
  try {
    if (process.platform === 'win32') {
      spawn(`start "" "${target}"`, { shell: true, detached: true, stdio: 'ignore' }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [target], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [target], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch {
    /* 打不开也不要紧，命令行里已经打印了地址 */
  }
}

if (!flag('no-open')) {
  setTimeout(() => openBrowser(`${url}/admin`), 300);
}

let shuttingDown = false;
async function stop(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n收到 ${signal}，正在退出…`);
  try {
    await shutdown(signal);
  } catch {
    /* ignore */
  }
  process.exit(0);
}
process.on('SIGINT', () => stop('SIGINT'));
process.on('SIGTERM', () => stop('SIGTERM'));
process.on('unhandledRejection', (err) => {
  log('error', 'unhandledRejection', err?.stack || err?.message || String(err));
  console.error('[unhandledRejection]', err?.message || err);
});
process.on('uncaughtException', (err) => {
  log('error', 'uncaughtException', err?.stack || err?.message || String(err));
  console.error('[uncaughtException]', err?.stack || err?.message || err);
});

// 让 server 引用保留，避免被静态检查认为未使用
void server;
void manager;
