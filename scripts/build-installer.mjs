// 打包 Windows 安装程序（Inno Setup 6）：
//   1) 先构建便携版（build-portable.mjs）
//   2) 用 scripts/installer/xhs-danmaku.iss.tpl 生成 Inno 脚本并编译
//   3) 用本机自签名证书给安装程序签名
// 用法: node scripts/build-installer.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const distDir = path.join(root, 'dist');

function findIscc() {
  const candidates = [
    process.env.ISCC,
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Inno Setup 6', 'ISCC.exe'),
    'C:\\Program Files (x86)\\Inno Setup 6\\ISCC.exe',
    'C:\\Program Files\\Inno Setup 6\\ISCC.exe',
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

const iscc = findIscc();
if (!iscc) {
  console.error('找不到 Inno Setup 6 的 ISCC.exe。');
  console.error('请先安装 Inno Setup 6（https://jrsoftware.org/isdl.php），或设置环境变量 ISCC 指向 ISCC.exe。');
  process.exit(1);
}
console.log('ISCC:', iscc);

console.log('\n=== 1/3 构建便携版 ===');
execFileSync(process.execPath, [path.join(root, 'scripts', 'build-portable.mjs')], { stdio: 'inherit' });

console.log('\n=== 2/3 编译安装程序 ===');
const installerDir = path.join(root, 'scripts', 'installer');
const tpl = fs.readFileSync(path.join(installerDir, 'xhs-danmaku.iss.tpl'), 'utf8');
if (!tpl.includes('__VERSION__')) throw new Error('模板里找不到 __VERSION__ 占位符');
const issPath = path.join(installerDir, 'generated.iss');
// Inno Setup 6 用带 BOM 的 UTF-8 读取含中文的脚本
fs.writeFileSync(issPath, '\uFEFF' + tpl.replaceAll('__VERSION__', pkg.version), 'utf8');
execFileSync(iscc, [issPath], { stdio: 'inherit', cwd: root });

const setupPath = path.join(distDir, `xhs-danmaku-${pkg.version}-setup-x64.exe`);
if (!fs.existsSync(setupPath)) throw new Error('安装程序没有生成: ' + setupPath);
console.log('setup:', setupPath, fs.statSync(setupPath).size, 'bytes');

console.log('\n=== 3/3 代码签名（自签名证书，仅本机信任） ===');
const sign = `
$ErrorActionPreference = 'Stop'
$exe = ${JSON.stringify(setupPath)}
$sig = Get-AuthenticodeSignature -FilePath $exe
if ($sig.Status -eq 'Valid') { Write-Output ('ALREADY_' + $sig.Status); exit 0 }
$cert = Get-ChildItem Cert:\\CurrentUser\\My | Where-Object { $_.Subject -like '*Sky-senge*' -and $_.HasPrivateKey } | Select-Object -First 1
if (-not $cert) { Write-Output 'NO_CERT'; exit 0 }
$result = Set-AuthenticodeSignature -FilePath $exe -Certificate $cert -HashAlgorithm 'SHA256'
$after = Get-AuthenticodeSignature -FilePath $exe
Write-Output ('SIGN_' + $result.Status + ' / VERIFY_' + $after.Status + ' / ' + $after.SignerCertificate.Subject)
`;
const signOut = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', sign], { encoding: 'utf8' });
console.log(signOut.trim());

console.log('\n=== 完成 ===', setupPath);
