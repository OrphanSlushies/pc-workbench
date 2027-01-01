const test = require('node:test'), A = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const { KINDS, entry, tidy, store } = require('../app/activity');
const text = (...a) => { const e = entry(...a); return e && (e.ok === false ? '! ' : '') + e.text; };
test('one plain line for each thing done', () => {
  A.equal(text('apps:uninstall', [], [{ name: 'A', ok: true }, { name: 'B', ok: false, message: "The uninstaller didn't finish" }, { name: 'C', ok: false, message: 'Skipped' }]), "! Removed A. Didn't remove B");
  A.equal(text('apps:uninstall', [], [{ name: 'C', ok: false, message: 'Skipped' }]), null);
  A.equal(text('wg:upgrade', [], [{ id: 'x.y', name: 'Y', ok: true }]), 'Updated 1 app: Y'); A.equal(text('wg:upgrade', [], [{ id: 'x.y', ok: false }]), "! Didn't update x.y");
  A.equal(text('bench:repair', ['printer'], { ok: true }, null, 'Clear stuck print jobs'), 'Ran "Clear stuck print jobs"');
  A.match(text('bench:repair', ['files'], { ok: false, msg: 'Finished with problems (DISM 0, SFC 1).' }, null, 'Repair Windows files'), /^! Ran "Repair Windows files", but .*SFC 1/);
  A.equal(text('bench:repair', ['store'], null, 'Nope\nmore', 'Reset the Store'), '! Couldn\'t run "Reset the Store". Nope'); A.equal(text('bench:repair', ['store'], null, 'Wait for "Backup" to finish first.', 'x'), null);
  A.equal(text('bench:hwSet', ['mic', true, ''], { mic: { ok: true, note: '' } }), 'Microphone test: passed'); A.equal(text('bench:hwSet', ['screen', false, 'x'], { screen: { ok: false, note: 'Dead pixel' } }), '! Screen test: problem found. Dead pixel');
  A.equal(text('bench:health', [], { findings: [1] }), "Checked the PC's health: 1 thing to look at"); A.equal(text('bench:health', [], null, 'boom'), null);
  A.equal(text('bench:mineOpen', ['sub\\My Tool.exe'], true), 'Opened My Tool.exe'); A.equal(text('cache:clear', ['s1'], { freed: 4e8 }), 'Deleted 0.4 GB of cached files'); A.equal(text('junk:clean', [[]], [{ freed: 0 }]), null);
  A.equal(text('disk:trash', ['C:\\a\\big.bin'], null, 'Nothing was deleted.'), "! Couldn't delete big.bin. Nothing was deleted."); A.equal(text('bench:bitlocker', [], []), null, 'looking at a recovery key is not listed');
  A.match(text('bench:backup', ['Sam'], { files: 3, size: 1e9, bad: ['Pictures'], left: [] }), /^! Copied Sam's files.*Pictures/);
});
test('everything listed is something the app reports', () => {
  const main = fs.readFileSync(path.join(__dirname, '../app/main.js'), 'utf8'), rx = ['CHANGES_PC', 'LISTED'].map((n) => new RegExp(main.match(new RegExp(`const ${n} = /(.+)/;`))[1])), all = main + fs.readFileSync(path.join(__dirname, '../app/bench.js'), 'utf8');
  for (const ch of Object.keys(KINDS)) { A.ok(rx.some((r) => r.test(ch)), ch); A.ok(all.includes(`handle('${ch}'`), ch); }
});
const kit = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ac-')), 'Activity');
const at = (dir, id, pcs = [], o = {}) => store({ dir, id: async () => id, named: async () => pcs, earlier: () => [], ...o });
test('kept for each PC, also after Windows is reinstalled', async () => {
  const dir = kit(); let s = at(dir, { hw: 'aaa', host: 'OLD' }, [], { earlier: () => [{ at: 5, text: 'Before' }], now: () => 10 }); await Promise.all([s.add({ kind: 'repair', text: 'one' }), s.add({ kind: 'repair', text: 'two' })]);
  s = at(dir, { hw: 'aaa', host: 'NEW' }, [{ name: "Mom's laptop", hw: 'aaa', host: 'NEW' }], { now: () => 20, earlier: () => [{ at: 6, text: 'Not again' }] }); await s.add({ kind: 'repair', text: 'three' });
  let v = await s.list(); A.deepEqual(v.rows.map((x) => x.text), ['three', 'one', 'two', 'Before']); A.equal(v.pcs[0].name, "Mom's laptop"); A.equal(v.pcs[0].here, true);
  s = at(dir, { hw: '', host: 'NEW' }, [{ name: "Mom's laptop", hw: 'aaa', host: 'NEW' }]); A.equal((await s.list()).rows.length, 4, 'when Windows cannot give the ID');
  s = at(dir, { hw: '', host: 'JOE' }); await s.add({ kind: 'repair', text: "Joe's" }); v = await s.list(); A.deepEqual(v.rows.map((x) => x.text), ["Joe's"]); A.deepEqual(v.pcs.map((p) => [p.name, p.here]), [['JOE', true], ['OLD', false]]);
  A.equal((await s.list('aaa')).rows.length, 4); A.equal((await s.list('../../names')).key, v.key, 'only lists that exist');
});
test('a cut-short line and a drive that cannot be written to', async () => {
  const dir = kit(); let s = at(dir, { hw: 'bbb', host: 'X' }); await s.add({ kind: 'repair', text: 'one' }); fs.appendFileSync(path.join(dir, 'bbb.jsonl'), '{"at":9,"te'); await s.add({ kind: 'repair', text: 'two' });
  A.deepEqual((await s.list()).rows.map((x) => x.text).sort(), ['one', 'two']);
  const blocked = path.join(dir, 'bbb.jsonl', 'no'); s = at(blocked, { hw: 'ccc', host: 'X' }); await A.rejects(s.add({ text: 'x' })); A.deepEqual(await s.list(), { pcs: [], key: '', rows: [] });
});
test('the health check shows once a day', () => {
  const d = +new Date(2026, 11, 20, 9), x = (at, text) => ({ at, text, daily: 'health' });
  A.deepEqual(tidy([x(d, 'a'), x(d + 36e5, 'b'), x(d + 864e5, 'c'), { at: d + 1, text: 'r' }]).map((e) => e.text), ['c', 'b', 'r']);
});
