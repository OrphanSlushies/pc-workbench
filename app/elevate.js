// PC Workbench — asks Windows for administrator permission when the app starts.
// The exe itself isn't marked "always run as administrator": Chromium's sandboxed helper processes use the same exe,
// and on some PCs (such as with the built-in Administrator account) Windows then refuses to start them.
const { spawnSync, spawn } = require('child_process');
const path = require('path');
const sys = (f) => path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', f);
// High or system level in the process's own token. Works in any language and with any services turned off.
const highLevel = (groups) => /S-1-16-(12288|16384)\b/.test(String(groups || ''));
const isElevated = () => highLevel(spawnSync(sys('whoami.exe'), ['/groups', '/fo', 'csv', '/nh'], { windowsHide: true, encoding: 'latin1' }).stdout);
const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";
const script = (exe) => `$ErrorActionPreference='Stop'; try { Start-Process -FilePath ${q(exe)} -WorkingDirectory ${q(path.win32.dirname(exe))} -ArgumentList '--elevated' -Verb RunAs; exit 0 } catch { exit 5 }`;
const relaunch = (exe) => new Promise((res) => {
  const p = spawn(sys('WindowsPowerShell\\v1.0\\powershell.exe'), ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(script(exe), 'utf16le').toString('base64')], { windowsHide: true, stdio: 'ignore' });
  p.on('error', () => res(false)); p.on('close', (c) => res(c === 0));
});
// Shows a small window while Windows asks, so the question opens in front
async function ask({ app, BrowserWindow, dialog }) {
  await app.whenReady();
  const w = new BrowserWindow({ width: 380, height: 120, frame: false, resizable: false, backgroundColor: '#0b1020', title: 'PC Workbench', webPreferences: { sandbox: true, contextIsolation: true } });
  w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent('<body style="margin:0;height:100vh;display:grid;place-items:center;font:15px Segoe UI,sans-serif;color:#dfe6f5;background:#0b1020">Choose Yes when Windows asks for permission.</body>')).catch(() => {});
  for (;;) {
    if (await relaunch(process.execPath)) break;
    const r = dialog.showMessageBoxSync(w, { type: 'info', title: 'PC Workbench', message: 'PC Workbench needs administrator permission', detail: 'It uses this to check, update and repair Windows. If this account isn\'t an administrator, Windows asks for the password of one that is.', buttons: ['Try again', 'Close'], defaultId: 0, cancelId: 1, noLink: true });
    if (r !== 0) break;
  }
  app.exit(0);
}
module.exports = { highLevel, isElevated, script, ask };
