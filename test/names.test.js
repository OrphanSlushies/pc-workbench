const test = require('node:test'), A = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const Module = require('module'), orig = Module._load;
Module._load = function (r, ...a) { return r === 'electron' ? { app: {}, BrowserWindow: class {}, ipcMain: { handle() {} }, shell: {} } : orig.call(this, r, ...a); };
process.env.HK_TEST = '1';
const n = require('../app/names'), b = require('../app/bench');
const U1 = { uuid: '4C4C4544-0042-3510-8052-B4C04F4A5931', serial: 'A1', model: 'HP Laptop' }, U2 = { uuid: '8D3E1F70-92AB-11EC-8C4D-7F2A6B9E0C15', serial: 'B2', model: 'Dell' };
test('safe folder names', () => {
  A.equal(n.clean('  Mom\u2019s   laptop. '), "Mom's laptop"); A.equal(n.clean('a/b\\..:c'), 'a b .. c'); for (const x of ['', '...', '***', 'CON', 'com1.txt', null]) A.throws(() => n.clean(x)); A.equal(n.clean('José PC'), 'José PC'); A.ok(n.clean('x'.repeat(99)).length <= 60);
  A.equal(n.hardwareId({ uuid: 'FFFFFFFF-FFFF-FFFF-FFFF-FFFFFFFFFFFF' }), ''); A.equal(n.hardwareId({ uuid: '03000200-0400-0500-0006-000700080009' }), ''); A.equal(n.hardwareId(null), ''); A.equal(n.hardwareId(U1).length, 24);
});
test('typos and repeats', () => {
  const L = ["Mom's laptop", 'Kitchen PC', 'PC 1']; A.equal(n.similar('Moms lapotp', L), "Mom's laptop"); A.equal(n.similar('Mom laptop', L), "Mom's laptop"); A.equal(n.similar('Kichen PC', L), 'Kitchen PC'); A.equal(n.similar('PC 2', L), ''); A.equal(n.similar('Dad laptop', L), ''); A.equal(n.same('moms LAPTOP', L), "Mom's laptop");
});
const kit = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'nm-')); fs.mkdirSync(path.join(d, 'R')); return d; };
const at = (d, host, id) => n.store({ reports: path.join(d, 'R'), file: path.join(d, 'names.json'), host, read: async () => { if (!id) throw new Error('x'); return id; } });
test('one folder per PC', async () => {
  const d = kit(), R = path.join(d, 'R'); for (const f of ['KITCHEN-2026-12-26-143005.html', 'KITCHEN-apps.txt', 'KITCHEN-2-apps.txt', 'notes.txt']) fs.writeFileSync(path.join(R, f), 'x');
  let s = at(d, 'KITCHEN', U1); A.equal(await s.current(), ''); let r = await s.set("Mom's laptop"); A.equal(r.moved, 2); A.deepEqual(fs.readdirSync(R).sort(), ['KITCHEN-2-apps.txt', "Mom's laptop", 'notes.txt']);
  s = at(d, 'DESKTOP-NEW', U1); A.equal(await s.current(), "Mom's laptop", 'same PC after a wipe'); s = at(d, 'DESKTOP-NEW', null); A.equal(await s.current(), "Mom's laptop", 'by its new name too');
  s = at(d, 'JOE', U2); A.equal(await s.current(), ''); A.deepEqual(await s.set('Moms laptp'), { ask: 'similar', name: "Mom's laptop", typed: 'Moms laptp' }); r = await s.set('moms laptop'); A.equal(r.ask, 'other'); A.equal(r.model, 'HP Laptop'); r = await s.set('Uncle Joe'); A.ok(r.ok);
  A.deepEqual((await s.names()).map((x) => x.name).sort(), ["Mom's laptop", 'Uncle Joe']); await A.rejects(s.set("Mom's laptop", { rename: true }), /already used/);
  fs.writeFileSync(path.join(R, 'Uncle Joe', 'a.html'), 'x'); await s.set('uncle joe PC', { rename: true }); A.ok(fs.existsSync(path.join(R, 'uncle joe PC', 'a.html'))); await s.set('Uncle Joe PC', { rename: true, sure: true }); A.ok(fs.readdirSync(R).includes('Uncle Joe PC'), 'only the capitals changed'); A.equal(await at(d, 'JOE', U2).current(), 'Uncle Joe PC');
  fs.mkdirSync(path.join(R, 'By hand')); A.ok((await s.names()).some((x) => x.name === 'By hand')); fs.writeFileSync(path.join(d, 'names.json'), '{bad'); A.equal(await at(d, 'JOE', U2).current(), '', 'a damaged list is not fatal'); A.equal((await at(d, 'JOE', U2).names()).length, 3, 'folders still fill the list');
});
test('reports go in the folder', async () => {
  const d = kit(), H = {}; b.register({ handle: (c, f) => (H[c] = f), send() {}, kit: d, version: '1', dialog: {}, shell: { openPath: async () => '' }, runPs: async (s) => (s === n.PC_ID ? U1 : { pc: 'X', DNS: true, part: '3V66T', active: true }) });
  await H['bench:health'](); await H['bench:report'](); A.equal(fs.readdirSync(path.join(d, 'Reports')).length, 1); const r = await H['bench:nameSet']('Kitchen <PC>', null); A.deepEqual([r.name, r.moved], ['Kitchen PC', 1]);
  await H['bench:report'](); await H['bench:winKeySave'](); await H['bench:appList'](['a']); const L = fs.readdirSync(path.join(d, 'Reports', 'Kitchen PC')); A.equal(L.length, 4); A.equal(L.filter((f) => /^\d{4}-\d\d-\d\d \d{6} (Health report\.html|Windows key\.txt|Installed apps\.txt)$/.test(f)).length, 3); A.ok(fs.readFileSync(path.join(d, 'Reports', 'Kitchen PC', L.find((f) => /Health/.test(f))), 'utf8').includes('PC health report: Kitchen PC')); A.deepEqual(fs.readdirSync(path.join(d, 'Reports')), ['Kitchen PC']);
});
test('the local shortcut', async () => {
  const l = require('../app/localacct'), d = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-')), root = (x) => path.join(d, x[0]); for (const x of 'DEF') fs.mkdirSync(path.join(d, x)); fs.mkdirSync(path.join(d, 'D', 'sources')); fs.writeFileSync(path.join(d, 'D', 'sources', 'boot.wim'), '');
  let L = await l.look([{ drive: 'E:' }, { drive: 'F:' }, { drive: 'D:' }], 'e:', root); A.deepEqual(L.map((x) => [x.drive, x.windows, x.kit, x.done]), [['D:', true, false, false], ['E:', false, true, false]], 'other drives are never offered');
  await l.add(root('D:'), true); await l.add(root('E:'), false); A.ok(fs.existsSync(path.join(d, 'D/sources/$OEM$/$$/System32/local.cmd'))); A.deepEqual(fs.readdirSync(path.join(d, 'E')), ['local.cmd']); A.equal((await l.look([{ drive: 'D:' }], 'e:', root))[0].done, true);
  const t = l.text(); A.ok(!/[^\r]\n/.test(t) && /^[\x00-\x7f]*$/.test(t), 'plain Windows text'); A.ok(t.indexOf('exit /b 1') < t.indexOf('reg add'), 'checks before changing anything');
});
