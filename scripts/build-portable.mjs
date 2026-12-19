// 打包便携版 Windows 软件：便携启动器(exe) + 内置 node 运行时 + 服务器代码 + 生产依赖
// 用法: node scripts/build-portable.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const distDir = path.join(root, 'dist');
const outRoot = path.join(distDir, 'portable');
const appDir = path.join(outRoot, '小红书弹幕姬');
const appSub = path.join(appDir, 'app');

function rmrf(p) {
  fs.rmSync(p, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

console.log('== 清空 dist/portable ==');
rmrf(outRoot);
fs.mkdirSync(appSub, { recursive: true });

console.log('== 拷贝程序源码 ==');
copyDir(path.join(root, 'src'), path.join(appSub, 'src'));
copyDir(path.join(root, 'web'), path.join(appSub, 'web'));
for (const f of ['package.json', 'LICENSE']) {
  if (fs.existsSync(path.join(root, f))) fs.copyFileSync(path.join(root, f), path.join(appSub, f));
}
rmrf(path.join(appSub, 'web', 'admin', 'assets.map'));

console.log('== 拷贝生产依赖 ==');
let lines;
try {
  lines = execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['ls', '--omit=dev', '--all', '--parseable'], {
    cwd: root,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    stdio: ['ignore', 'pipe', 'ignore'],
  }).trim().split(/\r?\n/);
} catch (e) {
  // npm ls 有时退出码非 0（peer 警告），用已捕获的 stdout
  lines = String(e.stdout || '').trim().split(/\r?\n/).filter(Boolean);
}
const seen = new Set();
let copied = 0;
for (const line of lines) {
  const p = line.trim();
  if (!p || p === root) continue;
  const rel = path.relative(root, p);
  if (!rel.startsWith('node_modules')) continue;
  if (seen.has(rel)) continue;
  seen.add(rel);
  const dest = path.join(appSub, rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(p, dest, { recursive: true, dereference: true });
  copied++;
}
console.log('依赖包数量:', copied);

console.log('== 拷贝 node 运行时 ==');
fs.mkdirSync(path.join(appDir, 'runtime'), { recursive: true });
fs.copyFileSync(process.execPath, path.join(appDir, 'runtime', 'node.exe'));
console.log('runtime <-', process.execPath);

console.log('== 编译启动器 ==');
const csc = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe';
if (!fs.existsSync(csc)) throw new Error('找不到 csc.exe: ' + csc);
const exePath = path.join(appDir, '小红书弹幕姬.exe');
const icon = path.join(root, 'build', 'icon.ico');
// 版本号跟 package.json 走：1.1.0 -> 1.1.0.0
const asmVersion = (pkg.version.match(/^\d+\.\d+\.\d+/) ? pkg.version.match(/^\d+\.\d+\.\d+/)[0] : '1.0.0') + '.0';
const asmInfoPath = path.join(root, 'build', 'AssemblyInfo.generated.cs');
fs.mkdirSync(path.dirname(asmInfoPath), { recursive: true });
fs.writeFileSync(
  asmInfoPath,
  'using System.Reflection;\n[assembly: AssemblyVersion("' + asmVersion + '")]\n[assembly: AssemblyFileVersion("' + asmVersion + '")]\n',
  'utf8',
);
const args = ['/nologo', '/target:winexe', '/optimize+', '/codepage:65001', '/out:' + exePath, '/r:System.Windows.Forms.dll', '/r:System.dll', '/r:System.Core.dll'];
if (fs.existsSync(icon)) args.push('/win32icon:' + icon);
args.push(path.join(root, 'scripts', 'launcher', 'Program.cs'), asmInfoPath);
const r = execFileSync(csc, args, { encoding: 'utf8' });
if (r.trim()) console.log(r.trim());
console.log('launcher:', exePath, fs.statSync(exePath).size, 'bytes');

console.log('== 写使用说明 ==');
fs.writeFileSync(
  path.join(appDir, '使用说明.txt'),
  [
    '小红书弹幕姬 ' + pkg.version + ' 便携版',
    '',
    '【怎么启动】',
    '  解压整个文件夹后双击 "小红书弹幕姬.exe"（不要只把 exe 单独拖出来）。',
    '  等几秒会自动弹出一个独立窗口，那就是控制台；关掉窗口程序仍在后台运行。',
    '  想彻底退出：控制台左下角点「退出程序」。',
    '',
    '【OBS 用法】',
    '  在 OBS 里添加「浏览器」源，URL 填控制台右侧「OBS 浏览器源」里显示的弹幕层地址，宽 800、高 1000。',
    '  （默认是 http://127.0.0.1:8787/overlay，端口被占用时可能变成 8788 等，以窗口里显示的为准）',
    '',
    '【数据与日志】',
    '  配置、日志保存在：%APPDATA%\\xhs-danmaku\\data',
    '  控制台「调试与日志」页可以一键下载日志包（zip），发给开发者即可排查问题。',
    '',
    '【检查更新】',
    '  控制台启动时会自动检查新版本：GitHub Releases 为主，连不上 GitHub 时自动改用 Gitee 备用源（gitee.com/fuSenQaQ/xhs-danmaku）。',
    '  也可以到「高级 → 关于与更新」手动检查、下载安装包或打开发布页（下载也会在两边之间自动换源重试）。',
    '  安装新版本时会自动覆盖旧文件，配置和日志都会保留。',
    '',
    '【关于签名】',
    '  这个版本使用自签名证书签名（发布者：Sky-senge）。',
    '  本机已信任该证书；换到别的电脑上，Windows 可能仍会提示"未知发布者"，',
    '  这是自签名证书的正常现象，不是木马。',
    '',
  ].join('\r\n'),
  'utf8',
);

console.log('== 代码签名（自签名证书，仅本机信任） ==');
const sign = `
$ErrorActionPreference = 'Stop'
$exe = ${JSON.stringify(exePath)}
$cert = Get-ChildItem Cert:\\CurrentUser\\My | Where-Object { $_.Subject -like '*Sky-senge*' -and $_.HasPrivateKey } | Select-Object -First 1
if (-not $cert) { Write-Output 'NO_CERT'; exit 0 }
$sig = Set-AuthenticodeSignature -FilePath $exe -Certificate $cert -HashAlgorithm 'SHA256'
Write-Output ('SIGN_' + $sig.Status)
`;
const signOut = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', sign], { encoding: 'utf8' });
console.log(signOut.trim());

console.log('== 打 zip 分发包 ==');
const zipPath = path.join(distDir, `xhs-danmaku-${pkg.version}-windows-x64.zip`);
rmrf(zipPath);
const zipCmd = `Compress-Archive -Path ${JSON.stringify(appDir)} -DestinationPath ${JSON.stringify(zipPath)} -Force`;
execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', zipCmd], { encoding: 'utf8' });
console.log('zip:', zipPath, fs.statSync(zipPath).size, 'bytes');
console.log('== 完成 ==', appDir);
