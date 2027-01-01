const test = require('node:test'), A = require('node:assert/strict'), fs = require('fs'), path = require('path');
const P = require('../app/ui/pages'), G = require('../app/ui/guide-steps'), { REPAIRS } = require('../app/bench');
const TOOLS = require('../app/data/tools.json'), APPS = require('../app/data/apps.json');
const html = fs.readFileSync(path.join(__dirname, '../app/ui/index.html'), 'utf8'), bench = fs.readFileSync(path.join(__dirname, '../app/bench.js'), 'utf8');
const views = P.PAGES.flatMap((p) => p.tabs.map((t) => t.view)), all = [...P.ENTRIES, ...P.repairs(REPAIRS), ...P.problems(G.PROBLEMS), ...P.tools(TOOLS), ...P.apps(APPS)];
const top = (q) => (P.search(all, q)[0] || {}).t;
test('nine sidebar entries, and every page has one tab', () => {
  A.equal(P.PAGES.length + 1, 9, 'Settings is the ninth'); A.equal(new Set(views).size, views.length);
  A.deepEqual([...html.matchAll(/<section class="view[^"]*" id="v-([^"]+)"/g)].map((m) => m[1]).sort(), [...views].sort());
  for (const p of P.PAGES) for (const t of p.tabs) { A.ok(html.includes(`id="i-${p.icon}"`), p.icon); if (t.icon) A.ok(html.includes(`id="i-${t.icon}"`), t.icon); }
  for (const s of Object.values(G.S)) if (s.act && s.act.go) A.ok(views.includes(s.act.go), s.title);
  for (const m of bench.slice(bench.indexOf('function findings'), bench.indexOf('function healthTables')).matchAll(/, '([a-z]+)'(?=[,)])/g)) A.ok(views.includes(m[1]), m[1]);
});
test('search goes to places that exist', () => {
  for (const e of all) {
    A.ok(e.go || views.includes(e.v), e.t); if (e.v) A.ok(P.where(e.v));
    if (/^#[A-Za-z]+$/.test(e.f || '')) A.ok(html.includes(`id="${e.f.slice(1)}"`) || e.f === '#tlMine', e.f);
  }
});
test('search finds what people type', () => {
  const want = { printer: 'Clear stuck print jobs', BitLocker: 'BitLocker recovery key', 'bit locker': 'BitLocker recovery key', bitl: 'BitLocker recovery key', ISO: 'Windows 11 ISO', uninstall: 'Installed apps', rufus: 'Rufus', junk: 'Clean up junk files', 'product key': 'Windows activation key',
    wipe: 'Before you erase', 'dead pixels': 'Screen test', sound: 'Restart sound', nvidia: 'Graphics drivers', bloatware: 'Remove Windows clutter', 'dark mode': 'Dark, light or glass style', 'safe mode': 'Restart into recovery', vlc: 'Install VLC', 'local account': 'Set up Windows without a Microsoft account', slow: 'Fix: Slow', startup: 'Startup apps', battery: 'Battery health' };
  for (const [q, t] of Object.entries(want)) A.equal(top(q), t, q);
  A.deepEqual(P.search(all, '  '), []); A.deepEqual(P.search(all, 'zzqx'), []); A.equal(P.search(all, 'windows').length, 8);
  A.ok(P.tools(TOOLS).filter((t) => t.v === 'usb').length === P.STICK.length);
});
