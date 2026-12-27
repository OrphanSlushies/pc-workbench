// Run with: node --test mac/test
const test = require('node:test'), A = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const app = path.join(__dirname, '../app'), data = (f) => fs.readFileSync(path.join(__dirname, 'data', f), 'utf8');
const L = require('../app/lib'), H = require('../app/health'), C = require('../app/casks'), J = require('../app/job'), T = require('../app/hwtest'), U = require('../app/update'), F = require('../app/fixes'), G = require('../app/ui/guide-steps'), B = require('../app/bench');
const TOOLS = require('../app/data/tools.json'), APPS = require('../app/data/apps.json');
const now = +new Date('2026-12-26T12:00:00'), json = (f, k) => { const t = data(f).replace(/exit \d+\s*$/, ''); return JSON.parse(t.slice(t.indexOf('{')).replace(/,(\s*[}\]])/g, '$1'))[k]; };

test('what macOS prints (saved from a real Mac)', () => {
  const u = L.parseUpdates(data('su.txt')); A.equal(u.length, 3); A.deepEqual([u[0].title, u[0].restart, u[1].restart, u[2].version], ['Safari', false, true, '26.7.5']); A.equal(u[0].size, 242675 * 1024); A.equal(L.parseUpdates('No new software available.').length, 0);
  const i = L.parseInstallers(data('full.txt')); A.deepEqual([i[0].title, i[0].version, i[0].build], ['macOS Tahoe', '26.7.5', '25G450']); A.ok(i[0].size > 1e10);
  A.equal(L.suddenShutdowns(data('last.txt'), new Date(now)), 0); A.equal(L.suddenShutdowns('reboot time  Sat Dec 26 15:31\nreboot time  Tue Dec 15 06:25', new Date(now)), 1); A.equal(L.suddenShutdowns(''), null);
  A.equal(L.parseDisabled(data('disabled.txt'))['com.apple.Siri.agent'], true);
  const v = H.parseVolumes(json('storage.txt', 'SPStorageDataType')); A.equal(v.length, 1); A.deepEqual([v[0].id, v[0].main], ['Macintosh HD', true]);
  const d = H.parseDrives(json('sata.txt', 'SPSerialATADataType')); A.equal(d[0].health, 'Healthy'); A.equal(H.parseMemory(json('memory.txt', 'SPMemoryDataType'), 14e9).rows.length, 2);
});
test('plists, versions and processors', () => {
  const p = L.parsePlist('<?xml version="1.0"?><plist version="1.0"><dict><key>a</key><string>x &amp; y</string><key>e</key><array/><key>b</key><array><integer>4</integer><dict><key>t</key><true/></dict></array><key>z</key><string/></dict></plist>');
  A.equal(p.a, 'x & y'); A.deepEqual(p.e, []); A.equal(p.b[0], 4); A.equal(p.b[1].t, true); A.equal(p.z, '');
  A.ok(L.cmpVer('10.10', '10.9') > 0); A.equal(L.caskTag('26.2', 'arm64'), 'arm64_tahoe'); A.equal(L.caskTag('15.1', 'x64'), 'sequoia'); A.equal(L.oldestPatched(new Date(now)), 15); A.equal(L.oldestPatched(new Date('2029-01-01')), 27);
  const fat = Buffer.alloc(64); fat.writeUInt32BE(0xcafebabe, 0); fat.writeUInt32BE(2, 4); fat.writeUInt32BE(0x01000007, 8); fat.writeUInt32BE(0x0100000c, 28); A.equal(L.archText(L.machoArchs(fat)), 'Universal');
  const thin = Buffer.alloc(32); thin.writeUInt32LE(0xfeedfacf, 0); thin.writeUInt32LE(0x01000007, 4); A.equal(L.archText(L.machoArchs(thin)), 'Intel');
  A.equal(L.shStr("a'b"), "'a'\\''b'"); A.equal(L.asStr('a"b\\'), '"a\\"b\\\\"');
});
test('only an app and its own files can go to the Trash', () => {
  const h = '/Users/user', ok = (p) => L.safeToTrash(p, h);
  for (const p of ['/Applications/VLC.app', '/Applications/Utilities/X.app', h + '/Applications/A.app', '/Applications/Adobe/Reader.app', h + '/Library/Caches/org.videolan.vlc']) A.ok(ok(p), p);
  for (const p of ['/', '', '/Applications', h, h + '/Library', h + '/Library/Caches', h + '/Library/Caches/', h + '/Library/Caches/../../Documents', h + '/Documents', '/System/Applications/Mail.app', h + '/Library/Preferences/com.apple.finder.plist', h + '/Library/Application Support/Google', '/Applications/A.app/Contents/B.app', h + '/Library/Caches/.x', 'Applications/A.app']) A.ok(!ok(p), p);
  const v = { id: 'org.videolan.vlc', name: 'VLC' }; A.ok(L.ownsLeftover(v, 'org.videolan.vlc.plist')); A.ok(!L.ownsLeftover(v, 'org.videolan.vlc-beta')); A.ok(!L.ownsLeftover({ id: 'com.google', name: 'x' }, 'com.google.Chrome')); A.ok(!L.ownsLeftover(v, 'VLC'), 'short names are never guessed');
});
test('disk space: counts once, stays inside, and forgets what was deleted', async () => {
  const D = require('../app/disk'), d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mw-disk-'))), out = fs.mkdtempSync(path.join(os.tmpdir(), 'mw-out-')), w = (p, n) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, Buffer.alloc(n, 1)); };
  w(d + '/a/big.mov', 3e6); w(d + '/a/b/small.txt', 5000); w(d + '/a/b/ü x.zip', 2e6); w(out + '/secret.bin', 4e6); fs.linkSync(d + '/a/big.mov', d + '/a/again.mov'); fs.symlinkSync(out, d + '/link'); fs.symlinkSync(d, d + '/a/loop');
  const r = await D.scan(d); A.equal(r.files, 3); A.ok(r.size > 5e6 && r.size < 6e6, String(r.size)); A.equal(r.unread, 0);
  const v = D.view(d); A.deepEqual(v.children.map((c) => c.name), ['a']); const a = D.view(d + '/a'); A.equal(a.children.length, 2); A.equal(a.children[0].size + a.children[1].size, a.size); A.ok(D.view(d + '/a/b').children.some((c) => c.small && c.files === 1));
  A.equal(D.view(d + '/nope'), null); A.equal(D.item(out + '/secret.bin'), null); A.equal(D.item(d + '/../x'), null); A.equal(D.item(d + '/a/b').files, 2); A.equal(D.kinds()[0].ext, 'mov');
  const before = D.view(d).size, b = D.item(d + '/a/b').size; D.forget(d + '/a/b'); A.equal(D.view(d).size, before - b); A.equal(D.item(d + '/a/b'), null); A.equal(D.view(d + '/a').files, 1);
  const two = [D.scan(d), D.scan(d)]; A.ok((await two[0]).cancelled); A.equal((await two[1]).files, 3); fs.rmSync(d, { recursive: true }); fs.rmSync(out, { recursive: true });
});
test('disk space: only the owner\'s own files can go to the Trash', () => {
  const h = '/Users/user', no = (p) => L.trashBlock(p, h);
  for (const p of [h + '/Downloads/x.iso', h + '/Movies/Trip', h + '/Projects', h + '/Library/Caches/Google', h + '/Library/Developer/Xcode', h + '/Library/Application Support/Steam', h + '/.npm/_cacache', '/Users/Shared/x.dmg', '/Volumes/USB/old', h + '/Downloads/Old.app']) A.equal(no(p), '', p);
  for (const p of ['', '/', 'x', '/System', '/System/Library/x', '/Library/Caches/x', '/private/var/db', '/usr/local', '/Applications', '/Applications/VLC.app', '/Applications/VLC.app/Contents/x', '/Users', h, '/Users/other/Documents/x', '/Users/Shared', h + '/', h + '/Documents', h + '/Documents/../../other', h + '/.ssh', h + '/.zshrc', h + '/.Trash/x', h + '/Library', h + '/Library/Caches', h + '/Library/Keychains/x', h + '/Library/Mail/x', h + '/Library/Preferences/x.plist', h + '/Library/Application Support/AddressBook', h + '/Library/Application Support/MobileSync/Backup', h + '/Library/Mobile Documents/x/y', h + '/Library/CloudStorage/Dropbox/x', h + '/Pictures/Photos Library.photoslibrary', h + '/Pictures/Photos Library.photoslibrary/originals/0', '/Volumes/USB', '/Volumes/USB/.Trashes', '/Volumes/TM/Backups.backupdb/x', '/Volumes/TM/2026-01-01-101010.previous', '/Volumes/USB/Mac Workbench.app', '/Volumes/USB/Mac Workbench Data/Data']) A.ok(no(p), p);
});
const M = (o = {}) => ({ pc: 'T', unread: [], DNS: true, Internet: true, Installed: '2026-12-25T09:00:00', macOS: { version: '26.2', build: 'x', boot: '2026-12-26T10:00:00' }, Computer: { mem: 17e9, arm: true, chip: 'Apple M4' }, Drives: [{ name: 'SSD', health: 'Healthy', size: 5e11, media: 'SSD' }], 'Free space': [{ id: 'Macintosh HD', main: true, size: 100, free: 60 }], Panics: 0, 'Sudden shutdowns': 0, 'App crashes': [], FileVault: true, Gatekeeper: true, 'System Integrity Protection': true, Firewall: false, XProtect: '5300', Management: false, 'Time Machine': { set: true, last: '2026-12-25T10:00:00' }, 'Startup programs': ['a'], 'Memory pressure': { level: 1, swap: 0 }, Memory: { slots: false, rows: [] }, Battery: { pct: 91, cycles: 100, condition: 'Good', full: 4000, design: 4400, charge: 80, plugged: true }, ...o });
test('health findings', () => {
  const f = (o) => H.findings(M(o), now); A.deepEqual(f(), []);
  A.equal(f({ Panics: 2 })[0].level, 'fix'); A.match(f({ Gatekeeper: false })[0].text, /Gatekeeper/); A.equal(f({ Drives: [{ name: 'X', health: 'Failing' }] })[0].go, 'backup'); A.deepEqual(f({ Drives: [{ name: 'X', health: 'Not reported' }] }), []);
  A.match(f({ macOS: { version: '14.7' } })[0].text, /too old/); A.match(f({ Battery: { pct: 90, condition: 'Service Recommended' } })[0].text, /service/); A.equal(f({ 'Free space': [{ id: 'M', main: true, size: 100, free: 5 }] })[0].level, 'fix');
  A.deepEqual(H.findings({ unread: [] }, now), [], 'nothing read means nothing claimed');
  const PAGES = [...fs.readFileSync(path.join(app, 'ui/index.html'), 'utf8').matchAll(/id="v-(\w+)"/g)].map((m) => m[1]);
  for (const x of H.findings(M({ Panics: 1, DNS: false, 'Sudden shutdowns': 1, FileVault: false, 'Time Machine': { set: false }, 'App crashes': [{ name: '<b>', count: 4 }], macOS: { version: '13.0', boot: '2026-01-01' } }), now)) A.ok(!x.go || PAGES.includes(x.go), x.go);
  A.ok(H.healthTables(M()).length > 5); A.ok(H.healthTables({ unread: [] }).length);
  const html = H.reportHtml(M({ 'App crashes': [{ name: '<script>', count: 4 }] }), '1.0.0', { at: now, rows: [], log: [], tests: { mic: { ok: false, note: '<i>' } } }, T.TESTS); A.ok(!html.includes('<script>') && !html.includes('<i>') && html.includes('Hardware tests'));
  A.ok(H.isPanic('panic-full-2026-12-01.ips') && !H.isPanic('Safari-2026.ips') && !H.isPanic('Kernel_2026_Mac.gpuRestart'));
});
test('battery', () => {
  const b = H.parseBattery([{ sppower_battery_health_info: { sppower_battery_health_maximum_capacity: '87%', sppower_battery_cycle_count: 321, sppower_battery_health: 'Good' }, sppower_battery_charge_info: { sppower_battery_state_of_charge: 55 } }], [{ DesignCapacity: 4382, NominalChargeCapacity: 3850, MaxCapacity: 100, ExternalConnected: false }]);
  A.deepEqual([b.pct, b.cycles, b.full, b.charge, b.plugged], [87, 321, 3850, 55, false]); A.equal(H.parseBattery([], null), null); A.equal(T.battery(null).batteries.length, 0); A.equal(T.battery(b).batteries[0].level, 'good'); A.equal(T.battery({ ...b, condition: 'Service Recommended' }).batteries[0].level, 'bad'); A.throws(() => T.result('constructor', true));
});
test('app list', () => {
  const raw = { token: 'vlc', name: ['VLC'], version: '3.0.21', url: 'https://x/intel.dmg', sha256: 'a'.repeat(64), artifacts: [{ app: ['VLC.app'] }], variations: { arm64_tahoe: { url: 'https://x/arm.dmg', sha256: 'b'.repeat(64) } } };
  const c = C.slim(raw); A.equal(C.resolve(c, 'arm64_tahoe').url, 'https://x/arm.dmg'); A.equal(C.resolve(c, 'sequoia').url, 'https://x/intel.dmg'); A.equal(C.resolve(null, 'x'), null);
  A.ok(C.newer('3.0.20', '3.0.21')); A.ok(!C.newer('162.0', '162.0.2')); A.ok(!C.newer('3.1', '3.0.21')); A.ok(!C.newer('', '1.0')); A.ok(!C.newer('1.0', 'latest'));
  const a = { path: '/Applications/VLC.app', key: 'k', name: 'VLC', version: '3.0.20' }; A.equal(C.updatesFor([c], [a], 'sequoia').length, 1); A.equal(C.updatesFor([c], [{ ...a, store: true }], 'sequoia').length, 0); A.equal(C.findFor([c, { ...c, token: 'vlc-setup' }], a).token, 'vlc'); A.equal(C.findFor([{ ...c, token: 'a' }, { ...c, token: 'b' }], a), null);
});
test('downloads are checked', async () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mw-')), 'x'), fetcher = async () => new Response('hello'); const sum = require('crypto').createHash('sha256').update('hello').digest('hex');
  A.equal(await C.download({ url: 'https://x/', sha256: sum, specs: {} }, f, { fetcher }), sum); await A.rejects(C.download({ url: 'https://x/', sha256: 'a'.repeat(64), specs: {} }, f, { fetcher }), /checksum/); A.ok(!fs.existsSync(f)); await A.rejects(C.download({ url: 'http://x/', specs: {} }, f, { fetcher }), /secure/);
  const wall = async () => new Response('<html>', { status: 403, headers: { 'content-type': 'text/html; charset=UTF-8' } }); await A.rejects(C.download({ url: 'https://x/', homepage: 'https://home/', specs: {} }, f, { fetcher: wall }), (e) => /web browser/.test(e.message) && e.page === 'https://home/');
});
test('self-update ignores the Windows releases', () => {
  const R = [{ tag_name: 'v9.9.9' }, { tag_name: 'mac-v1.1.0', body: 'n' }, { tag_name: 'mac-v1.10.0' }, { tag_name: 'mac-v2.0.0', draft: true }, { tag_name: 'mac-ci' }]; A.equal(U.pick(R, '1.0.0').v, '1.10.0'); A.equal(U.pick(R, '1.10.0'), null);
  const B = [...R, { tag_name: 'mac-v1.11.0', prerelease: true }, { tag_name: 'v3.0.0', prerelease: true }]; A.equal(U.pick(B, '1.10.0'), null, 'betas are only for copies that asked'); A.equal(U.pick(B, '1.10.0', true).v, '1.11.0');
});
test('before and after', () => {
  const a = J.snapshot(M()), b = J.snapshot(M({ 'Startup programs': [], 'Free space': [{ id: 'Macintosh HD', main: true, size: 1e12, free: 5e11 }] })), r = J.compare(a, b); A.equal(r.find((x) => x.what === 'Startup items').good, true); A.equal(r.find((x) => x.what === 'FileVault').good, null);
  A.match(J.actionText('bench:backup', [], { user: 'user', files: 3, size: 5e9, bad: [] }), /^Copied user's files to another drive/); A.equal(J.actionText('au:upgrade', [], [{ ok: false }]), '');
});
test('guide', () => {
  const c = (o, x) => ({ h: M(o), su: { checked: true, n: 0 }, au: { checked: true, n: 0 }, apps: ['Firefox'], intel: [], now, ...x }), s = (id, o, x) => G.S[id].status(c(o, x)).s, html = fs.readFileSync(path.join(app, 'ui/index.html'), 'utf8');
  A.equal(G.detect(c()).mode, 'fresh'); A.equal(G.detect(c({ Installed: '2025-01-01' })).mode, 'existing'); A.equal(G.detect({ now }), null);
  A.equal(s('internet', { DNS: false }), 'fix'); A.equal(s('su', {}, { su: { checked: true, n: 2 } }), 'todo'); A.equal(s('backup', { Drives: [{ name: 'x', health: 'Failing' }] }), 'fix'); A.equal(s('drive', { Drives: [{ name: 'x', health: 'Not reported' }] }), 'ask'); A.equal(s('panics', { Panics: null, 'Sudden shutdowns': null }), 'ask'); A.equal(s('battery', { Battery: null }), 'ok'); A.equal(s('rosetta', {}, { intel: ['X'] }), 'ask'); A.equal(s('security', { Gatekeeper: false }), 'fix');
  A.equal(s('backup', {}, { job: { log: [{ text: J.actionText('bench:backup', [], { user: 'u', files: 3, size: 5e9, bad: [] }) }] } }), 'ok'); A.notEqual(s('backup', {}, { job: { log: [{ text: J.actionText('bench:backup', [], { user: 'u', files: 3, size: 5e9, bad: ['Music'] }) }] } }), 'ok');
  for (const x of [...Object.values(G.PLAN), ...Object.values(G.PROBLEMS).map((p) => p.steps)]) x.forEach((i) => A.ok(G.S[i], i));
  for (const [k, v] of Object.entries(G.S)) {
    A.ok(v.how.length && v.why && v.title, k); for (const x of [c(), c({}, { apps: null }), { h: { pc: 'x' }, now }, { now }]) A.ok(['ok', 'todo', 'fix', 'ask', 'wait'].includes(v.status(x).s) && v.status(x).text, k);
    for (const p of v.parts || []) A.ok(H.PARTS[p], p);
    if (v.act) { A.ok(v.act.go || v.act.open || v.act.run, k); if (v.act.go) A.ok(html.includes(`id="v-${v.act.go}"`), v.act.go); if (/^#/.test(v.act.find)) A.ok(html.includes(`id="${v.act.find.slice(1)}"`), v.act.find); else if (v.act.find) A.ok((v.act.go === 'tools' ? TOOLS.map((t) => t.name) : F.REPAIRS.map((r) => r.id)).includes(v.act.find), v.act.find); }
  }
  TOOLS.forEach((t) => A.ok(G.HOW[t.name], t.name)); A.equal(Object.keys(G.HOW).length, TOOLS.length);
  const p = G.plan('existing', ['crash', 'slow']); A.equal(new Set(p).size, p.length); A.equal(p.at(-1), 'report'); A.equal(G.plan('existing', ['lost'])[0], 'lost');
});
test('every repair can run or shows its steps', () => { for (const r of F.REPAIRS) A.ok(r.steps ? F.STEPS[r.id].arm.length && F.STEPS[r.id].intel.length : F.RUN[r.id], r.id); });
test('the page, the bridge and the main process agree', () => {
  const read = (f) => fs.readFileSync(path.join(app, f), 'utf8'), html = read('ui/index.html'), ids = [...html.matchAll(/\bid="([\w-]+)"/g)].map((m) => m[1]); A.equal(new Set(ids).size, ids.length, 'no id twice: ' + ids.filter((x, i) => ids.indexOf(x) !== i));
  const js = ['app', 'workbench', 'guide', 'hwtest'].map((f) => read(`ui/${f}.js`)).join('\n'); const made = new Set([...ids, ...[...js.matchAll(/\bid="([\w-]+)"/g)].map((m) => m[1])]);
  for (const m of js.matchAll(/\$\('#([\w-]+)'\)/g)) A.ok(made.has(m[1]), '#' + m[1]); for (const m of [...html.matchAll(/href="#(i-\w+)"/g)]) A.ok(ids.includes(m[1]), m[1]); for (const m of js.matchAll(/icon\('(\w+)'\)/g)) A.ok(ids.includes('i-' + m[1]), m[1]); F.REPAIRS.forEach((r) => A.ok(ids.includes('i-' + r.icon), r.icon));
  const main = read('main.js') + read('bench.js'), pre = read('preload.js'), names = pre.match(/const B = \[(.*?)\]/s)[1].match(/\w+/g);
  const calls = [...pre.matchAll(/\bc\('([\w:]+)'\)/g)].map((m) => m[1]).filter((x) => x !== 'bench:').concat(names.map((n) => 'bench:' + n)); for (const x of calls) A.ok(main.includes(`handle('${x}'`), x);
  for (const m of js.matchAll(/\bB\.(\w+)\(/g)) A.ok(names.includes(m[1]) || pre.includes(`${m[1]}: on(`), 'B.' + m[1]);
  for (const f of ['ui/index.html', 'ui/app.js', 'ui/workbench.js', 'ui/guide.js', 'ui/guide-steps.js', 'ui/hwtest.js']) for (const w of read(f).matchAll(/\b(Windows|BitLocker|winget|this PC|Recycle Bin|ms-settings)\b/g)) A.fail(`${f}: ${w[0]}`);
});
test('saved copies and backup folders', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mw-')); fs.mkdirSync(path.join(d, 'a')); fs.writeFileSync(path.join(d, 'a/x'), 'hello'); fs.writeFileSync(path.join(d, '.DS_Store'), 'x'); const m = await B.measure(d); A.deepEqual([m.size, m.files], [5, 1]); await A.rejects(B.measure(path.join(d, 'none')));
  A.equal(new Set(TOOLS.map((t) => t.token)).size, TOOLS.length); A.equal(new Set(APPS.map((a) => a.id)).size, APPS.length); A.equal(new Set(APPS.map((a) => a.id.replace(/[^\w\- ]/g, ''))).size, APPS.length);
});

test('putting a backup back never replaces anything', async () => {
  // cp stands in for Apple's ditto away from a Mac
  const sh = require('../app/sh'), run = sh.run, cp = require('child_process'), at = require.resolve('../app/putback'); let cut = '';
  sh.run = async (f, a) => { if (!/ditto$/.test(f)) return { code: 0, out: '', err: '' }; if (cut && a.some((x) => x.endsWith(cut))) { fs.mkdirSync(a.at(-1), { recursive: true }); return { code: 1, out: '', err: `ditto: ${cut}: Input/output error\n` }; } const r = cp.spawnSync('cp', ['-a', ...a], { encoding: 'utf8' }); return { code: r.status, out: '', err: r.stderr }; };
  delete require.cache[at]; const P = require('../app/putback'); sh.run = run;
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mw-put-')), home = path.join(d, 'home'), vol = path.join(d, 'Volumes/USB'), pack = path.join(vol, 'Old backups/Mac-Backup-Moms-Mac-ann-20261220-141500'), w = (p, t) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t); }, rd = (p) => fs.readFileSync(path.join(home, p), 'utf8');
  w(pack + '/Documents/new.txt', 'from backup'); w(pack + '/Documents/both.txt', 'old words'); w(pack + '/Documents/same.txt', 'same'); w(pack + '/Documents/._junk', 'x'); w(pack + '/Documents/Trip/ü/a b.txt', 'trip'); w(pack + '/Documents/Shared/in.txt', 'in'); w(pack + '/Documents/Book.pages/index', 'one'); fs.symlinkSync('new.txt', pack + '/Documents/link');
  w(pack + '/Pictures/Photos Library.photoslibrary/db', 'old photos'); w(pack + '/Pictures/cat.jpg', 'cat'); w(pack + '/Other/x', 'not a personal folder');
  w(home + '/Documents/both.txt', 'NEW WORDS HERE'); fs.copyFileSync(pack + '/Documents/same.txt', home + '/Documents/same.txt'); fs.utimesSync(home + '/Documents/same.txt', fs.statSync(pack + '/Documents/same.txt').atime, fs.statSync(pack + '/Documents/same.txt').mtime); w(home + '/Documents/Shared/mine.txt', 'mine'); w(home + '/Documents/Book.pages/index', 'two!'); w(home + '/Pictures/Photos Library.photoslibrary/db', ''); w(home + '/Documents/.mw-part-1-1/half', 'x');
  const L = await P.findAll(path.join(d, 'Volumes')); A.equal(L.length, 1); A.deepEqual([L[0].label, L[0].items], ['Moms-Mac-ann', ['Documents', 'Pictures']]); A.equal((await P.findIn(pack)).length, 1); A.equal((await P.findIn(home)).length, 0);
  const doc = [pack + '/Documents', home + '/Documents'], pic = [pack + '/Pictures', home + '/Pictures'];
  let r = await P.compare(...doc); A.deepEqual([r.fresh, r.same, r.other, r.unread], [3, 1, 2, 0]); A.deepEqual(r.names.sort(), ['Book.pages', 'both.txt']);
  A.deepEqual(await P.copy(r.todo), []); A.equal(rd('Documents/both.txt'), 'NEW WORDS HERE'); A.equal(rd('Documents/Book.pages/index'), 'two!'); A.equal(rd('Documents/Shared/mine.txt') + rd('Documents/Shared/in.txt'), 'minein'); A.equal(rd('Documents/Trip/ü/a b.txt'), 'trip'); A.equal(fs.readlinkSync(home + '/Documents/link'), 'new.txt');
  A.deepEqual(fs.readdirSync(home + '/Documents').filter((n) => n.startsWith('.mw-part')), []); r = await P.compare(...doc); A.deepEqual([r.todo.length, r.other], [0, 2], 'a second time finds nothing to do');
  r = await P.compare(...pic); A.deepEqual(r.beside, ['Photos Library (from backup).photoslibrary']); cut = '.photoslibrary'; const lib = pack + '/Pictures/Photos Library.photoslibrary', why = await P.copy(r.todo.map((x) => (x.from === lib ? { ...x, files: 2 } : x))); A.match(why[0], /Input\/output/); // one of its files can't be read A.equal(rd('Pictures/cat.jpg'), 'cat'); A.ok(!fs.existsSync(home + '/Pictures/Photos Library (from backup).photoslibrary'), 'half a library is not left behind');
  { const to = path.join(d, 'filled'); w(lib + '/a/deep.txt', 'whole file'); w(to + '/a/deep.txt', 'who'); w(to + '/kept', 'k'); await P.fill(lib, to); A.equal(fs.readFileSync(to + '/a/deep.txt', 'utf8') + fs.readFileSync(to + '/db', 'utf8'), 'whole fileold photos', 'what ditto left out or cut short is copied plainly'); A.equal(Math.round(fs.statSync(to + '/db').mtimeMs / 1000), Math.round(fs.statSync(lib + '/db').mtimeMs / 1000)); fs.rmSync(lib + '/a', { recursive: true }); }
  cut = ''; A.deepEqual(await P.copy((await P.compare(...pic)).todo), []); A.equal(rd('Pictures/Photos Library (from backup).photoslibrary/db'), 'old photos'); A.equal(rd('Pictures/Photos Library.photoslibrary/db'), ''); A.equal((await P.compare(...pic)).todo.length, 0);
  A.equal((await P.compare(pack + '/Documents', home + '/Movies')).todo.length > 0, true, 'a folder that is not there yet'); fs.rmSync(d, { recursive: true });
});
test('the kept version', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mw-kept-')); A.equal(await U.previous(d, '1.2.0'), ''); fs.mkdirSync(d + '/app/Contents/MacOS', { recursive: true }); fs.writeFileSync(d + '/version.txt', '1.1.3');
  A.equal(await U.previous(d, '1.2.0'), '1.1.3'); A.equal(await U.previous(d, '1.1.3'), '', 'only an older one'); await A.rejects(U.goBack(d, '1.1.0', '/x'), /no earlier/); A.equal(require('child_process').spawnSync('sh', ['-n', '-c', U.WATCH]).status, 0); fs.rmSync(d, { recursive: true });
  const main = fs.readFileSync(path.join(app, 'main.js'), 'utf8'), start = main.slice(main.indexOf('async function startUp'), main.indexOf('function createWindow')); A.ok(!/installUpdate|update\.install/.test(start), 'never installs by itself');
});
