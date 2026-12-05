import { spawn } from 'node:child_process';
import fs from 'node:fs';

// Windows DPAPI, scoped to the current Windows account. Secrets enter through
// stdin, never command-line arguments, URLs, browser storage, or console logs.
function dpapi(input, decrypt = false) {
  if (process.platform !== 'win32') throw new Error('此版本的密钥保存需要 Windows；其他平台请使用 MOSS_API_KEY 环境变量');
  const code = decrypt
    ? "$s=ConvertTo-SecureString ([Console]::In.ReadToEnd()); $p=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($s); try {[Console]::Out.Write([Runtime.InteropServices.Marshal]::PtrToStringBSTR($p))} finally {[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p)}"
    : "$s=ConvertTo-SecureString ([Console]::In.ReadToEnd()) -AsPlainText -Force; [Console]::Out.Write(($s | ConvertFrom-SecureString))";
  return new Promise((resolve, reject) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "$ErrorActionPreference='Stop'; " + code], { windowsHide: true, env: { ...process.env, PSModulePath: `${process.env.SystemRoot || 'C:\\Windows'}\\System32\\WindowsPowerShell\\v1.0\\Modules` }, stdio: ['pipe','pipe','pipe'] });
    let output = ''; child.stdout.on('data', b => output += b);
    child.stderr.resume(); child.on('error', reject);
    child.on('close', exit => exit === 0 ? resolve(output.trim()) : reject(new Error('Windows 密钥加密/解密失败')));
    child.stdin.end(input);
  });
}
export async function readKey(file) {
  if (process.env.MOSS_API_KEY) return process.env.MOSS_API_KEY;
  if (!fs.existsSync(file)) return '';
  return dpapi(fs.readFileSync(file, 'utf8'), true);
}
export async function writeKey(file, value) {
  if (!value) { fs.rmSync(file, { force: true }); return; }
  fs.writeFileSync(file, await dpapi(value), { mode: 0o600 });
}
