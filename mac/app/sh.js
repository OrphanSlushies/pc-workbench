// Mac Workbench — runs macOS commands. Everything that needs a password goes through admin().
const { spawn } = require('child_process');
const { cleanLine, shStr, asStr, parsePlist } = require('./lib');

const env = { ...process.env, PATH: '/usr/bin:/bin:/usr/sbin:/sbin', LANG: 'en_US.UTF-8', LC_ALL: 'en_US.UTF-8' };
delete env.ELECTRON_RUN_AS_NODE;

// Resolves with { code, out, err }. It never rejects: a missing command is code -1.
function run(file, args = [], { timeout = 60000, onLine, input } = {}) {
  return new Promise((resolve) => {
    let p, out = '', err = '', late = false;
    try { p = spawn(file, args, { env, stdio: ['pipe', 'pipe', 'pipe'] }); } catch (e) { return resolve({ code: -1, out, err: e.message }); }
    const t = timeout ? setTimeout(() => { late = true; p.kill('SIGKILL'); }, timeout) : 0;
    p.stdin.on('error', () => {}); p.stdin.end(input || '');
    const lines = (s) => { if (onLine) for (const l of s.split(/[\r\n]+/)) if (l.trim()) onLine(cleanLine(l)); };
    p.stdout.setEncoding('utf8'); p.stderr.setEncoding('utf8');
    p.stdout.on('data', (d) => { out += d; lines(d); }); p.stderr.on('data', (d) => { err += d; lines(d); });
    p.on('error', (e) => { clearTimeout(t); resolve({ code: -1, out, err: e.message }); });
    p.on('close', (code) => { clearTimeout(t); resolve({ code: late ? -2 : code ?? -3, out, err: late ? 'It took too long and was stopped.' : err }); });
  });
}
const text = async (file, args, opt) => (await run(file, args, opt)).out.trim();
async function json(file, args, opt) { const r = await run(file, args, opt), i = r.out.indexOf('{'); if (i < 0) throw new Error(r.err || 'No answer'); return JSON.parse(r.out.slice(i)); }
const profiler = async (type, timeout = 45000) => { const L = (await json('/usr/sbin/system_profiler', ['-json', type], { timeout }))[type]; return Array.isArray(L) ? L : []; };
const plistFile = async (f) => { const r = await run('/usr/bin/plutil', ['-convert', 'xml1', '-o', '-', f], { timeout: 10000 }); if (r.code !== 0) throw new Error('Unreadable plist'); return parsePlist(r.out); };

const osa = (lines, opt) => run('/usr/bin/osascript', lines.flatMap((l) => ['-e', l]), opt);
const denied = (e) => /-1743|not allowed|not authori[sz]ed/i.test(e);
// Finder can be gone for a while, such as just after it was restarted. Starts it and waits until it answers.
async function finder(wait = 30000) {
  for (const end = Date.now() + wait; ;) {
    const r = await osa(['tell application "Finder" to count windows'], { timeout: 15000 });
    if (r.code === 0 || denied(r.err) || Date.now() > end) return r.code === 0;
    await run('/usr/bin/open', ['-g', '-a', 'Finder']); await run('/bin/launchctl', ['kickstart', `gui/${process.getuid()}/com.apple.Finder`]);
    await new Promise((d) => setTimeout(d, 1000));
  }
}

// macOS shows its own password window. The password never passes through this app.
async function admin(script, why, { timeout = 600000 } = {}) {
  const r = process.env.MW_SUDO // cloud test Macs have nobody to type a password
    ? await run('/usr/bin/sudo', ['-n', '/bin/sh', '-c', script], { timeout })
    : await osa([`do shell script ${asStr(script)} with prompt ${asStr(`Mac Workbench needs an administrator's password to ${why}.`)} with administrator privileges`], { timeout });
  if (/-128/.test(r.err)) throw new Error('Cancelled. Nothing was changed.');
  return r;
}
async function must(script, why, opt) { const r = await admin(script, why, opt); if (r.code !== 0) throw new Error(cleanLine(r.err.split('\n').filter(Boolean).pop() || '').replace(/^\d+:\d+: execution error: /, '') || `It stopped with code ${r.code}.`); return r.out; }

module.exports = { run, text, json, profiler, plistFile, osa, finder, admin, must, denied, shStr, asStr };
