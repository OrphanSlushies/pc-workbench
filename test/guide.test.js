const test = require('node:test'), A = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const g = require('../app/ui/guide-steps'), iso = require('../app/iso'), TOOLS = require('../app/data/tools.json');
const now = +new Date('2026-12-26T12:00:00');
const h = (o = {}) => ({ pc: 'T', DNS: true, Installed: '2026-12-26T09:00:00', Restore: '2026-12-26T10:00:00', Windows: { boot: '2026-12-26T10:00:00' }, Computer: { mem: 17e9 }, Drives: { health: 'Healthy' }, BitLocker: { on: false }, Activation: true, 'Microsoft Defender': true, 'Free space': { id: 'C:', size: 100, free: 60 }, ...o });
const c = (o, x) => ({ h: h(o), wu: { checked: true, n: 0 }, gpu: { newer: [] }, apps: ['Microsoft Edge'], now, ...x }), s = (id, o, x) => g.S[id].status(c(o, x)).s;
test('detecting fresh or used', () => {
  A.equal(g.detect(c()).mode, 'fresh'); A.equal(g.detect(c({ Installed: '2025-01-01T00:00:00' })).mode, 'existing');
  A.equal(g.detect(c({}, { apps: Array.from({ length: 30 }, (_, i) => 'App ' + i) })).mode, 'existing', 'a big update resets the date'); A.equal(g.detect(c({ Installed: null })).mode, 'existing'); A.equal(g.detect({ now }), null);
});
test('statuses', () => {
  A.equal(s('internet', { DNS: false }), 'fix'); A.equal(s('wu', {}, { wu: { checked: true, n: 3 } }), 'todo'); A.equal(s('wu', {}, { wu: { checked: false } }), 'wait');
  { const o = g.S.wu.status(c({}, { wu: { checked: true, n: 0, opt: 1 } })); A.equal(o.s, 'ok'); A.match(o.text, /1 optional update/); }
  A.equal(s('restore'), 'ok'); A.equal(s('restore', { Restore: '' }), 'todo'); A.equal(s('restore', { Restore: '2026-12-01T00:00:00' }), 'todo');
  A.equal(s('key'), 'ok'); A.equal(s('key', { BitLocker: [{ drive: 'C:', on: true }] }), 'todo'); A.equal(s('key', { BitLocker: null }), 'ask', 'never says fine when unreadable');
  A.equal(s('backup', { Drives: { health: 'Warning' } }), 'fix'); A.equal(s('blue', { 'Blue screens': 1 }), 'fix'); A.equal(s('devices', { Devices: { name: 'x', code: 22 } }), 'ok'); A.equal(s('devices', { Devices: { name: 'x', code: 28 } }), 'fix');
  A.equal(s('memory', { Computer: { mem: 4e9 } }), 'todo'); A.equal(s('apps'), 'todo'); A.equal(s('apps', {}, { apps: ['Mozilla Firefox', 'LibreOffice 26', 'SumatraPDF', 'VLC media player'] }), 'ok'); A.equal(s('virus', { 'Microsoft Defender': null }), 'ask');
  for (const [k, v] of Object.entries(g.S)) { A.equal(v.status({ now }).text.length > 0, true, k); A.ok(v.how.length && v.why && v.title, k); for (const x of [c(), c({}, { apps: null }), { h: { pc: 'x' }, wu: {}, now }]) A.ok(['ok', 'todo', 'fix', 'ask', 'wait'].includes(v.status(x).s), k); }
});
test('plans', () => {
  for (const L of [...Object.values(g.PLAN), ...Object.values(g.PROBLEMS).map((x) => x.steps)]) L.forEach((x) => A.ok(g.S[x], x));
  const p = g.plan('existing', ['crash', 'slow']); A.deepEqual(p.slice(0, 4), ['backup', 'key', 'drive', 'blue']); A.equal(new Set(p).size, p.length); A.equal(p.at(-1), 'report'); A.equal(g.plan('existing', ['lost'])[0], 'lost'); A.ok(!g.plan('existing', []).includes('lost'));
  const html = fs.readFileSync(path.join(__dirname, '../app/ui/index.html'), 'utf8'), { REPAIRS } = require('../app/bench');
  for (const v of Object.values(g.S)) if (v.act) { if (v.act.go) A.ok(html.includes(`id="v-${v.act.go}"`), v.act.go); if (v.act.go === 'tools' && v.act.find) A.ok(TOOLS.some((t) => t.name === v.act.find), v.act.find); if (v.act.go === 'repair' && v.act.find) A.ok(REPAIRS.some((r) => r.id === v.act.find), v.act.find); }
  TOOLS.forEach((t) => A.ok(g.HOW[t.name], 'how-to for ' + t.name));
});
test('windows iso', async () => {
  const sha = (x) => crypto.createHash('sha256').update(x).digest('hex'), H = sha('new iso').toUpperCase(), I = sha('uk').toUpperCase();
  const page = iso.parsePage(`<p>(Current release: Windows 11 2026 Update l Version 26H2)</p><table><tr><td>English 64-bit</td><td>${H}</td></tr><tr><td>English International&nbsp;64-bit</td><td>${I}</td></tr></table>`);
  A.equal(page.version, '26H2'); A.equal(Object.keys(page.hashes).length, 2); A.equal(iso.parsePage('<p>Sign in</p>'), null);
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'iso-')); A.equal(iso.compare(page, await iso.savedIsos(d, true)).state, 'none');
  fs.writeFileSync(path.join(d, 'a.iso'), 'old iso'); A.equal(iso.compare(page, await iso.savedIsos(d, false)).state, 'unhashed'); A.equal(iso.compare(page, await iso.savedIsos(d, true)).state, 'old');
  fs.writeFileSync(path.join(d, 'b.iso'), 'new iso'); const r = iso.compare(page, await iso.savedIsos(d, true)); A.equal(r.state, 'current'); A.equal(r.file, 'b.iso'); A.deepEqual(r.old.map((x) => x.name), ['a.iso']);
  let n = 0; await iso.savedIsos(d, true, () => n++); A.equal(n, 0, 'remembered'); A.equal(iso.compare(page, await iso.savedIsos(d, false)).state, 'current'); A.equal(iso.compare(null, []).state, 'unknown');
  fs.writeFileSync(path.join(d, 'c.iso'), 'uk'); await iso.remember(d, 'c.iso', sha('uk')); A.ok((await iso.savedIsos(d, false)).every((i) => i.sha), 'a new download needs no second read');
  fs.writeFileSync(path.join(d, 'x.iso.part'), 'x'); await iso.roomFor(d); A.ok(!fs.existsSync(path.join(d, 'x.iso.part')) && !fs.existsSync(path.join(d, '.size-test')));
  A.ok(iso.trusted('https://software.download.prss.microsoft.com/x.iso')); A.ok(!iso.trusted('https://microsoft.com.evil.com/x.iso')); A.ok(!iso.trusted('http://www.microsoft.com/x'));
});
