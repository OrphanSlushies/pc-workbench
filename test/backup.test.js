const test = require('node:test'), A = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const b = require('../app/backup'), bench = require('../app/bench');
const P = 'C:\\Users\\Ann', tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bk-')), put = (r, f, t = 'x') => { fs.mkdirSync(path.dirname(path.join(r, f)), { recursive: true }); fs.writeFileSync(path.join(r, f), t); };
const io = (tree, gone = []) => ({ isDir: async (p) => !gone.includes(p), hasFiles: async (p) => !/empty/i.test(p), dirsIn: async (d) => tree[d] || [] });
const L = (places, tree, o = {}) => b.look({ profile: P, raw: { found: true, places, drives: o.drives || [] }, kit: 'E:\\PC Workbench', io: io(tree, o.gone) });
test('whose files: Windows accounts are left out, people never are', () => {
  const U = 'C:\\Users', S = 'S-1-5-21-1-2-3-', all = ['Administrator', 'ann', 'Default', 'defaultuser0', 'DefaultAppPool', 'Guest', 'Old Bob', 'Public', 'toddk', 'WDAGUtilityAccount', 'WsiAccount', 'WsiAccount.MYPC', 'WsiAccounting'];
  const raw = { me: S + 1001, list: [{ path: U + '\\toddk', sid: S + 1001 }, { path: 'c:\\users\\ANN\\', sid: S + 1503 }, { path: U + '\\DefaultAppPool', sid: 'S-1-5-82-3006700770-1' }, { path: U + '\\Administrator', sid: S + 500 }, { path: U + '\\WsiAccount', sid: S + 1002 }] };
  const real = ['toddk', 'Administrator', 'ann', 'Guest', 'Old Bob', 'WsiAccounting']; A.deepEqual(b.people(all, U, raw, U + '\\Administrator'), real, 'the desktop counts, not the administrator the app runs as');
  A.equal(b.people(all, U, { ...raw, me: '' }, U + '\\ann')[0], 'ann'); A.deepEqual(b.people(['x', 'renamed'], U, { list: { path: U + '\\renamed', sid: S + 504 } }), ['x']);
  A.deepEqual(b.people(all, U, null, U + '\\toddk'), ['toddk', 'Administrator', 'ann', 'DefaultAppPool', 'Guest', 'Old Bob', 'WsiAccounting'], 'names still count when Windows gives no answer');
  A.deepEqual(b.people(['ann', 'defaultuser0'], U, null, U + '\\defaultuser0'), ['defaultuser0', 'ann'], 'someone signed in is never left out'); A.deepEqual(b.people(['Public', 'WsiAccount'], U, null), ['WsiAccount']);
});
test('where folders really are', () => {
  const p = b.places({ Personal: 'D:\\Docs\\', 'My Pictures': '%USERPROFILE%\\OneDrive\\Pictures', 'My Music': '%NOPE%\\x', 'My Video': 'D:\\', Desktop: '\\\\nas\\ann\\Desktop' }, P);
  A.deepEqual([p.Documents, p.Pictures, p.Music, p.Videos, p.Desktop, p.Downloads], ['D:\\Docs', P + '\\OneDrive\\Pictures', P + '\\Music', 'D:\\', '\\\\nas\\ann\\Desktop', P + '\\Downloads']);
});
test('moved, missing, left behind and extra folders', async () => {
  const r = await L({ Personal: 'D:\\Docs', 'My Video': 'F:\\Video', 'My Pictures': P + '\\OneDrive\\Pictures', 'My Music': P }, { [P]: ['Desktop', 'Documents', 'Pictures', 'Music', 'OneDrive', 'Projects', 'AppData', '.vscode', 'Empty'], 'C:\\': ['Windows', 'Users', 'Program Files (x86)', 'QuickBooks', '$Recycle.Bin'] }, { gone: ['F:\\Video'], drives: [{ id: 'C:', used: 9e10 }, { id: 'D:', label: 'Data', used: 5e10 }, { id: 'E:', used: 5e10 }] });
  A.deepEqual(r.folders.map((f) => [f.name, f.to, f.path]), [['Desktop', 'Desktop', P + '\\Desktop'], ['Documents', 'Documents', 'D:\\Docs'], ['Documents (usual place)', 'Documents', P + '\\Documents'], ['Pictures (usual place)', 'Pictures', P + '\\Pictures'], ['Music (usual place)', 'Music', P + '\\Music'], ['OneDrive', 'OneDrive', P + '\\OneDrive']]);
  A.deepEqual(r.away.map((x) => x.name), ['Videos']); A.deepEqual(r.extras.map((x) => x.path), [P + '\\Projects', 'C:\\QuickBooks']);
  A.ok(r.notes.some((n) => /^Music is set to/.test(n)) && r.notes.some((n) => /^D: \(Data\)/.test(n)) && !r.notes.some((n) => /^[CE]:/.test(n)));
  const i = b.items(r, ['C:\\QuickBooks', 'C:\\Windows'], 'D:\\'); A.deepEqual(i.same.map((x) => x.path), ['D:\\Docs']); A.equal(i.copy.at(-1).name, 'QuickBooks'); A.ok(!i.copy.some((x) => /Windows/.test(x.path)));
  const u = await b.look({ profile: P, raw: null, io: io({ [P]: ['Desktop'] }) }); A.equal(u.folders.length, 1); A.ok(/Couldn't check/.test(u.notes[0]));
  A.ok(b.copyArgs('D:\\', 'E:\\x').includes('/A-:SH') && !b.copyArgs('D:\\Docs', 'E:\\x').includes('/A-:SH'));
});
test('reading backups, old and new', async () => {
  const r = tmp(); put(r, 'PC-Backup-OLD-Ann-20261201-101500/Documents/a.txt'); put(r, 'PC-Backup-OLD-Ann-20261201-101500/Odd/a.txt');
  put(r, 'sub/PC-Backup-NEW-Ann-20261202-101500/Documents (usual place)/a.txt'); put(r, 'sub/PC-Backup-NEW-Ann-20261202-101500/Proj/a.txt'); put(r, 'sub/PC-Backup-NEW-Ann-20261202-101500/Sneaky/a.txt');
  put(r, `sub/PC-Backup-NEW-Ann-20261202-101500/${b.INFO}`, JSON.stringify({ user: 'Ann', pc: 'NEW', at: 5, items: [{ name: 'Documents (usual place)', to: 'Documents' }, { name: 'Proj', to: '..\\..\\Windows' }, { name: '..', to: 'Documents' }, { name: 'Gone', to: 'Music' }] })); put(r, 'other/x.txt');
  const L1 = await b.findIn(r, true); A.equal(L1.length, 2); A.equal((await b.findIn(r, false)).length, 1);
  const o = L1.find((x) => !x.user), n = L1.find((x) => x.user); A.deepEqual(o.items, [{ name: 'Documents', to: 'Documents' }]); A.equal(new Date(o.at).getFullYear(), 2026);
  A.deepEqual(n.items, [{ name: 'Documents (usual place)', to: 'Documents' }, { name: 'Proj', to: '' }]); A.equal((await b.findIn(n.dir)).length, 1);
  const at = b.places({ Personal: 'D:\\Docs' }, P); A.equal(b.goesTo(n.items[0], at, P), 'D:\\Docs'); A.equal(b.goesTo(n.items[1], at, P), P + '\\Proj'); A.equal(b.goesTo({ name: 'OneDrive', to: 'OneDrive' }, at, P), P + '\\Files from OneDrive');
});
test('comparing never hides a different file', async () => {
  const f = tmp(), t = tmp(), old = new Date(1e12); for (const n of ['new.txt', 'same.txt', 'hour.txt', 'diff.txt']) put(f, 'd/' + n, 'abc');
  put(t, 'd/same.txt', 'abc'); put(t, 'd/hour.txt', 'abc'); put(t, 'd/diff.txt', 'xyz'); fs.utimesSync(path.join(f, 'd/hour.txt'), old, old); fs.utimesSync(path.join(t, 'd/hour.txt'), new Date(1e12 + 36e5), new Date(1e12 + 36e5)); fs.utimesSync(path.join(t, 'd/diff.txt'), old, old);
  const r = await b.compare(f, t); A.deepEqual([r.fresh, r.size, r.same, r.other, r.names], [1, 3, 2, 1, ['diff.txt']]);
});
test('scripts for the syntax check', () => { fs.mkdirSync('/tmp/psb', { recursive: true }); fs.writeFileSync('/tmp/psb/PROFILES.ps1', b.PROFILES); fs.writeFileSync('/tmp/psb/PLACES.ps1', b.placesScript("C:\\Users\\O'Neil")); A.ok(b.placesScript("C:\\Users\\O'Neil").includes("O''Neil")); A.equal(typeof bench.goodTarget, 'function'); });
