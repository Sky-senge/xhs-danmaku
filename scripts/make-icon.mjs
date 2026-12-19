// 生成应用图标 build/icon.ico（多尺寸 PNG 条目）与 build/icon.png
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const outDir = path.join(root, 'build');
fs.mkdirSync(outDir, { recursive: true });

const CHROME = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find((p) => fs.existsSync(p));

const sizes = [16, 24, 32, 48, 64, 128, 256];
const entries = [];

const browser = await chromium.launch({ executablePath: CHROME, headless: true });

for (const s of sizes) {
  const page = await browser.newPage({ viewport: { width: s, height: s }, deviceScaleFactor: 1 });
  const pad = Math.max(1, s * 0.045);
  const html = [
    '<html><body style="margin:0;background:transparent">',
    `<div style="width:${s}px;height:${s}px;box-sizing:border-box;padding:${pad}px">`,
    `<div style="width:100%;height:100%;border-radius:${s * 0.24}px;background:linear-gradient(140deg,#ff2e55 0%,#ff6b4a 100%);`,
    'display:flex;align-items:center;justify-content:center;color:#fff;font-family:\'Microsoft YaHei\',sans-serif;',
    `font-weight:800;font-size:${s * 0.54}px;line-height:1;position:relative;overflow:hidden;`,
    `box-shadow:inset 0 ${Math.max(1, s * 0.02)}px 0 rgba(255,255,255,0.3)">小</div></div></body></html>`,
  ].join('');
  await page.setContent(html, { waitUntil: 'load' });
  await page.screenshot({ path: path.join(outDir, 'icon.png'), omitBackground: true, clip: { x: 0, y: 0, width: s, height: s } });
  const data = fs.readFileSync(path.join(outDir, 'icon.png'));
  entries.push({ s, data });
  await page.close();
}
await browser.close();

// icon.png 保留 256 尺寸
fs.writeFileSync(path.join(outDir, 'icon.png'), entries.find((e) => e.s === 256).data);

// 组装 ICO：ICONDIR + ICONDIRENTRY[] + PNG 数据
const header = Buffer.alloc(6 + 16 * entries.length);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(entries.length, 4);
let offset = header.length;
entries.forEach((e, i) => {
  const base = 6 + i * 16;
  header.writeUInt8(e.s >= 256 ? 0 : e.s, base);
  header.writeUInt8(e.s >= 256 ? 0 : e.s, base + 1);
  header.writeUInt8(0, base + 2);
  header.writeUInt8(0, base + 3);
  header.writeUInt16LE(1, base + 4);
  header.writeUInt16LE(32, base + 6);
  header.writeUInt32LE(e.data.length, base + 8);
  header.writeUInt32LE(offset, base + 12);
  offset += e.data.length;
});
fs.writeFileSync(path.join(outDir, 'icon.ico'), Buffer.concat([header, ...entries.map((e) => e.data)]));
console.log('icon.ico updated:', entries.map((e) => e.s).join(','), 'bytes =', fs.statSync(path.join(outDir, 'icon.ico')).size);
