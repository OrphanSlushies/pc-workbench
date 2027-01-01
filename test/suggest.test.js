const test = require('node:test'), A = require('node:assert/strict');
const Module = require('module'), load = Module._load; Module._load = function (r, ...a) { return r === 'electron' ? { app: {}, ipcMain: { handle() {} }, shell: {} } : load.call(this, r, ...a); };
const { suggest, OPEN } = require('../app/ui/suggest'), P = require('../app/ui/pages'), b = require('../app/bench');
const ids = (s) => suggest(s).map((x) => x.id), ticked = (s) => suggest(s).filter((x) => x.fix && x.tick).map((x) => x.id);
const wu = [{ id: 'a', title: 'Cumulative' }, { id: 'd', title: 'Realtek', driver: true }, { id: 'o', title: 'Opt driver', driver: true, optional: true }, { id: 'p', title: 'Preview', optional: true }, { id: 'r', title: 'In already', restart: true }];
const gpu = { cards: [{ vendor: 'NVIDIA', latest: '2', newer: true, url: 'u' }, { vendor: 'AMD', latest: '3', newer: true }, { vendor: 'Intel', latest: '4', newer: false, url: 'u' }] };
const full = { wu, gpu, wg: [{ id: 'x', name: 'Discord', note: 'Closes Discord' }, { id: 'y', name: 'Pinned', explicit: true }], intel: [{ id: 7, kind: 'Wi-Fi', version: '24', url: 'u' }], junk: 5e9, rb: { size: 2e9, items: 3 }, findings: [] };
test('nothing known, nothing claimed', () => { A.deepEqual(suggest({}), []); A.deepEqual(suggest({ findings: [], wu: [], wg: null, junk: 1e6, rb: { items: 0, size: 0 }, startupOn: ['a'] }), []); });
test('what can be fixed, and what starts ticked', () => {
  A.deepEqual(ids(full), ['junk', 'rb', 'wu', 'drv', 'optdrv', 'wg', 'gpu-NVIDIA', 'intel-7', 'gpu-AMD']);
  A.deepEqual(ticked(full), ['junk', 'wu', 'drv', 'wg'], 'deleting for good, optional ones and installers are only done when ticked');
  const r = Object.fromEntries(suggest(full).map((x) => [x.id, x])); A.deepEqual(r.wu.ids, ['a']); A.deepEqual(r.drv.ids, ['d']); A.deepEqual(r.wg.ids, ['x'], 'pinned apps are left alone'); A.match(r.wg.why, /Closes Discord/); A.ok(!r['gpu-AMD'].fix);
});
test('a failing drive comes first, and nothing is ticked', () => {
  const findings = b.findings({ Drives: { name: 'X', health: 'Warning' } }), s = suggest({ ...full, findings });
  A.equal(s[0].title, 'Back up this PC now'); A.equal(s[0].level, 'fix'); A.ok(!s[0].fix); A.deepEqual(ticked({ ...full, findings }), []);
});
test('problems', () => {
  const day = 864e5, now = Date.now(), findings = b.findings({ 'Microsoft Defender': false, Reboot: true, Windows: { build: 0, boot: new Date(now - 30 * day).toISOString() }, BitLocker: { drive: 'C:', on: true }, Devices: [{ name: 'A', code: 28 }, { name: 'B', code: 28 }, { name: 'C', code: 22 }], 'Free space': [{ id: 'C:', size: 100, free: 5 }], DNS: true }, now);
  const s = suggest({ findings, junk: 2e8, restart: true }), by = (t) => s.filter((x) => x.title === t);
  A.equal(by('Restart this PC').length, 1); A.match(by('Restart this PC')[0].why, /30 days/); A.match(by('Fix device problems')[0].why, /A .*B /); A.ok(!/Device turned off/.test(JSON.stringify(s)));
  A.equal(by('Turn on virus protection')[0].url, 'windowsdefender:'); A.ok(s.some((x) => x.id === 'junk'), 'on a full drive, less junk is worth cleaning'); A.equal(by('Free up space on C:')[0].go, 'disk'); A.ok(!s.some((x) => /encrypted/.test(x.why)));
  A.equal(suggest({ restart: true })[0].title, 'Restart this PC'); A.equal(suggest({ startupOn: Array(12).fill('App') })[0].go, 'startup');
  A.ok(b.QUICK.every((p) => b.PARTS.includes(p))); for (const v of Object.keys(OPEN)) A.ok(P.pageOf(v), v);
  A.ok(s.every((x) => !x.go || x.open), 'every page has a button');
});
