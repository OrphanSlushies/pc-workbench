const fs = require('fs'), os = require('os'), path = require('path');
const sh = require('../app/sh'), casks = require('../app/casks'), apps = require('../app/apps'), fixes = require('../app/fixes'), lib = require('../app/lib'), health = require('../app/health');
const T0 = Date.now(), log = (...a) => console.log(`[${((Date.now() - T0) / 1000).toFixed(1)}]`, ...a), wait = (n) => new Promise((r) => setTimeout(r, n));
const sx = async (c, t = 30000) => { const r = await sh.run('/bin/zsh', ['-c', c], { timeout: t }); log('$', c.slice(0, 160), '->', r.code, (r.out + ' | ' + r.err).trim().slice(0, 900)); return r; };
fs.mkdirSync('probe', { recursive: true });
const shot = (n) => sh.run('/usr/sbin/screencapture', ['-x', `probe/${n}.png`], { timeout: 20000 });
const running = (id) => sh.run('/usr/bin/osascript', ['-l', 'JavaScript', '-e', `ObjC.import('AppKit'); const L = $.NSRunningApplication.runningApplicationsWithBundleIdentifier('${id}'), o = []; for (let i = 0; i < L.count; i++) { const a = L.objectAtIndex(i); o.push([a.processIdentifier, a.isFinishedLaunching, a.isActive, a.activationPolicy].join()); } JSON.stringify(o)`], { timeout: 20000 }).then((r) => (r.out + r.err).trim());
(async () => {
  await sx('sw_vers; id; launchctl managername; stat -f %Su /dev/console');
  // DriveDx
  const D = 'https://binaryfruit.com/download/drivedx/mac/1/bin/DriveDx.1.12.1.zip', chrome = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';
  for (const [n, h] of [['app', { 'user-agent': 'MacWorkbench/1.0' }], ['old', { 'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' }], ['chrome', { 'user-agent': chrome }], ['none', {}]]) {
    try { const r = await fetch(D, { headers: h }); const b = r.ok ? '' : (await r.text()).slice(0, 200).replace(/\s+/g, ' '); log('fetch', n, r.status, r.url, r.headers.get('server'), r.headers.get('content-length'), b); if (r.ok && r.body) await r.body.cancel(); } catch (e) { log('fetch', n, e.message); }
  }
  await sx(`curl -sIL '${D}' | head -20`); await sx(`curl -sIL -A '${chrome}' '${D}' | head -20`); await sx(`curl -sIL -A '${chrome}' https://binaryfruit.com/drivedx | head -12`);
  // Finder
  await sx('pgrep -lx Finder Dock'); await shot('1-start'); log('repair', JSON.stringify(await fixes.repair('desktop', await health.isArm())));
  for (let i = 0; i < 6; i++) { await sx('pgrep -lx Finder Dock'); await wait(2500); }
  await sx('open -g -a Finder'); await wait(3000); await sx('pgrep -lx Finder'); await sx(`osascript -e 'tell application "Finder" to count items of trash'`);
  await sx('launchctl print gui/$(id -u)/com.apple.Finder | head -30');
  await sx('launchctl kickstart gui/$(id -u)/com.apple.Finder'); await wait(4000); await sx('pgrep -lx Finder'); await sx(`osascript -e 'tell application "Finder" to count items of trash'`); await shot('2-finder');
  // Keka
  const kit = fs.mkdtempSync(path.join(os.tmpdir(), 'p-')), arm = await health.isArm(), L = await casks.catalog({ fetcher: fetch, dir: kit }), c = casks.resolve(L.find((x) => x.token === 'keka'), lib.caskTag(await sh.text('/usr/bin/sw_vers', ['-productVersion']), arm ? 'arm64' : 'x64')), f = path.join(kit, 'k');
  await casks.download(c, f, { fetcher: fetch }); log('installed', JSON.stringify(await casks.installFile(c, f)));
  const a = (await apps.list()).find((x) => x.name === 'Keka'); await sx(`open -g '${a.path}'`);
  for (let i = 0; i < 8; i++) { log('keka', await running(a.id)); await wait(1500); }
  await shot('3-keka'); await sx(`pgrep -lf '^${a.path}/Contents/'`);
  const t = Date.now(); log('quit', await apps.quit(a), Date.now() - t); await sx(`pgrep -lf '^${a.path}/Contents/'`); log('keka', await running(a.id)); await shot('4-after-quit');
  for (let i = 0; i < 10 && (await apps.running(a.path)); i++) await wait(3000);
  log('later', await apps.running(a.path)); if (await apps.running(a.path)) { log('quit again', await apps.quit(a)); await sx(`ps -axo pid,ppid,stat,etime,command | grep '${a.path}' | grep -v grep`); await sx(`pkill -TERM -f '^${a.path}/Contents/'`); await wait(4000); log('after TERM', await apps.running(a.path)); }
})().catch((e) => { log('ERR', e.stack); process.exit(1); });
