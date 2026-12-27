const test = require('node:test'), A = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const Module = require('module'), orig = Module._load;
Module._load = function (r, ...a) { return r === 'electron' ? { app: {}, BrowserWindow: class {}, ipcMain: { handle() {} }, shell: {} } : orig.call(this, r, ...a); };
process.env.HK_TEST = '1';
const d = require('../app/drivers'), j = require('../app/job'), g = require('../app/ui/guide-steps'), b = require('../app/bench');
const INF = (date, id) => `[Version]\r\nDriverVer = ${date},1.2.3.4\r\n[Rtk.NTamd64]\r\n%Rtk% = Install, ${id} ; comment PCI\\VEN_DEAD\r\n%X% = Install,USB\\VID_0BDA&PID_B00A,USB\\VID_0BDA&PID_B00B\r\n[Copy]\r\nx.sys,,,2\r\n`;
const ID = 'PCI\\VEN_10EC&DEV_C822&SUBSYS_85F7103C';
test('driver library', async () => {
  const r = fs.mkdtempSync(path.join(os.tmpdir(), 'drv-')), put = (f, t) => { fs.mkdirSync(path.dirname(path.join(r, f)), { recursive: true }); fs.writeFileSync(path.join(r, f), t); };
  put('A/wifi/net.inf', Buffer.from('\ufeff' + INF('01/02/2025', ID), 'utf16le')); put('B/wifi/net.inf', INF('03/04/2026', ID)); put('C.part/net.inf', INF('05/05/2026', ID)); put('B/other.inf', INF('01/01/2026', 'PCI\\VEN_1&DEV_2'));
  const lib = await d.library(r); A.equal(lib.length, 3); A.ok(!lib.some((l) => l.ids.has('PCI\\VEN_DEAD'))); A.ok(lib[0].ids.has('USB\\VID_0BDA&PID_B00B'));
  const m = d.match([{ name: 'Network Controller', ids: [ID.toLowerCase(), 'PCI\\VEN_10EC&DEV_C822'] }, { name: 'Odd', ids: ['PCI\\VEN_9&DEV_9'] }, { name: '', ids: null }], lib);
  A.deepEqual(m.fits, ['Network Controller']); A.deepEqual(m.none, ['Odd', 'Unknown device']); A.equal(m.files.length, 1); A.ok(m.files[0].includes(path.join('B', 'wifi')), 'newest copy wins');
  A.ok(d.sameModel({ maker: 'HP', model: 'HP Laptop 15' }, { maker: 'hp ', model: 'HP Laptop 15' })); A.ok(!d.sameModel({ maker: 'HP', model: '' }, { maker: 'HP', model: '' })); A.ok(!d.sameModel({ maker: 'ASUS', model: 'System Product Name' }, { maker: 'ASUS', model: 'System Product Name' }));
  A.equal(d.parseWifi('<a data-href="https://downloadmirror.intel.com/932855/WiFi-24.90.0-Driver64-Win10-Win11.exe">').version, '24.90.0'); A.equal(d.parseWifi('https://evil.com/WiFi-24.90.0-Driver64-Win10-Win11.exe'), null);
});
const I = require('../app/inteldrv'), zlib = require('zlib');
// a zip like Intel's, with a file in front of the one that's read
function zip(files) {
  const body = [], dir = []; let at = 0;
  for (const [name, text] of files) {
    const n = Buffer.from(name), raw = Buffer.from(text), z = zlib.deflateRawSync(raw), h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(8, 8); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(z.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    body.push(h, n, z); dir.push(c, n); at += 30 + n.length + z.length;
  }
  const d = Buffer.concat(dir), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...body, d, e]);
}
const W11 = 'windows-11-26h2-64', wifiPack = { Id: 932855, Version: '24.90.0', DisplayReleaseDate: '2026-12-08T07:00:00Z', Name: 'Intel® Wireless Wi-Fi Drivers for Windows® 10 and Windows 11*', Url: 'https://www.intel.com/x.html', Files: [{ Url: 'https://downloadmirror.intel.com/932855/WiFi-24.90.0-Driver64-Win10-Win11.exe', Size: 66323056, OperatingSystems: [W11] }], Components: [{ Category: 'Wireless', Version: '24.90.0.3', DetectionType: 'Default', DetectionValues: ['VEN_8086&DEV_7A70&SUBSYS_*8086'], OperatingSystemOverrides: [W11] }] };
const lan = (vers, os = W11) => ({ Id: 1, Version: '31.3', Name: 'Net', DisplayReleaseDate: '2026-10-16', Files: [{ Url: 'https://downloadmirror.intel.com/1/Wired.zip', OperatingSystems: [os] }], Components: vers.map((v) => ({ Category: 'LAN', Version: v, DetectionType: 'Default', DetectionValues: ['VEN_8086&DEV_125C'], OperatingSystemOverrides: [] })) });
const pc = (id, version, more) => ({ build: 26300, client: true, arch: 'AMD64', ver: '26H2', devices: { name: 'Card', version, ids: [id, ''] }, ...more });
const WIFI = 'PCI\\VEN_8086&DEV_7A70&SUBSYS_00948086&REV_11\\3&11583659&0&A3', NET = 'PCI\\VEN_8086&DEV_125C&SUBSYS_00008086&REV_04\\1';
test('Intel drivers: finds a newer one, and only when it fits', () => {
  const list = I.parse(zip([['a.dll', 'x'], ['software-configurations.json', '\ufeff' + JSON.stringify([wifiPack])]]));
  const r = I.compare(list, pc(WIFI, '23.60.1.2')); A.equal(r.updates.length, 1); const u = r.updates[0];
  A.deepEqual([u.kind, u.version, u.title, u.parts[0].latest, u.url.endsWith('.exe')], ['Wi-Fi', '24.90.0', 'Intel Wireless Wi-Fi Drivers for Windows 10 and Windows 11', '24.90.0.3', true]);
  const none = (i, l = list) => A.equal(I.compare(l, i).updates.length, 0);
  none(pc(WIFI, '24.90.0.3')); none(pc(WIFI, '24.100.0.1')); none(pc(WIFI.replace('00948086', '00941A56'), '23.60.1.2')); none(pc(WIFI.replace('7A70', '7A71'), '23.60.1.2'));
  A.equal(I.compare(list, pc(WIFI, '24.90.0.3')).known, 1); A.equal(I.compare(list, pc(WIFI, '1.0', { ver: '27H2' })).covered, false); A.equal(I.compare(list, pc(WIFI, '1.0', { arch: 'ARM64' })).covered, false); A.equal(I.compare(list, pc(WIFI, '1.0', { client: false })).covered, false);
  none(pc(WIFI, '23.60.1.2'), [{ ...wifiPack, Components: [{ ...wifiPack.Components[0], Category: 'Graphics' }] }]);
  A.equal(I.compare([{ ...wifiPack, Files: [{ ...wifiPack.Files[0], Url: 'https://evil.com/a.exe' }] }], pc(WIFI, '1.0')).updates[0].url, '', 'only Intel\'s own download site');
  A.throws(() => I.parse(Buffer.alloc(200)), /couldn't be read/); A.throws(() => I.parse(zip([['b', '1']])), /has changed/);
});
test('Intel drivers: cards with several driver lines never ask for an update that would not go away', () => {
  const two = [lan(['1.1.4.46', '2.1.5.12'])], n = (v, l = two) => I.compare(l, pc(NET, v)).updates.length;
  A.equal(n('1.1.4.45'), 1); A.equal(n('1.1.4.46'), 0); A.equal(n('2.1.5.7'), 1); A.equal(n('2.1.5.12'), 0); A.equal(n('10.0.26100.1'), 0);
  A.equal(n('1.26.80.0', [lan(['1.26.80.0', '1.26.86.0'])]), 0); A.equal(I.compare(two, pc(NET, '1.1.4.45')).updates[0].url, '', 'a zip has no installer to open');
});
test('Intel drivers: Windows versions', () => {
  const o = (x) => I.osId({ client: true, arch: 'AMD64', build: 26300, ...x });
  A.equal(o({ ver: '26H2' }), W11); A.equal(o({ build: 19045, ver: '22H2' }), 'windows-10-22h2-64'); A.equal(o({ build: 17763, old: '1809' }), 'windows-10-rs5-64'); A.equal(o({}), ''); A.equal(I.osId(null), '');
});
// the real handlers, with a stand-in for Windows
test('driver handlers and report', async () => {
  const kit = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-')), H = {}, ran = []; let missing = [{ name: 'Wi-Fi', code: 28, ids: [ID] }], exportOk = true, full = { pc: 'T', Computer: { maker: 'HP', model: 'M', mem: 8e9 }, 'Free space': { id: 'C:', size: 100e9, free: 5e9 }, Restore: '', DNS: true, Reboot: false, unread: ['BIOS'] }, part = {};
  const api = b.register({ handle: (c, f) => (H[c] = f), send() {}, kit, version: '1', fetcher: async () => { throw new Error('offline'); }, dialog: {}, shell: { openPath: async () => '' },
    runPs: async (s) => (s === d.DRIVER_INFO ? { pc: 'T', maker: 'HP', model: 'M 1', missing } : s === require('../app/startup').LIST ? { apps: [{ name: 'Steam', value: 'Steam', enabled: true, exe: 'steam.exe', command: 'steam.exe' }], running: [{ name: 'steam.exe', path: '' }] } : s.startsWith('$only') ? part : { ...full }),
    runProc: async (f, a) => { ran.push(a); if (a[0] === '/export-driver') { fs.mkdirSync(path.join(a[2], 'n')); fs.writeFileSync(path.join(a[2], 'n', 'net.inf'), INF('01/01/2026', ID)); return { code: exportOk ? 0 : 5, output: '' }; } missing = []; return { code: 3010, output: '' }; } });
  A.equal((await H['bench:drvState']()).fits.length, 0); await A.rejects(H['bench:drvFix'](), /No saved driver/);
  exportOk = false; await A.rejects(H['bench:drvSave']()); A.deepEqual(fs.readdirSync(path.join(kit, 'Drivers')), [], 'a failed copy leaves nothing');
  exportOk = true; const s = await H['bench:drvSave'](); A.equal(s.count, 1); A.deepEqual(fs.readdirSync(path.join(kit, 'Drivers')), [s.folder]);
  exportOk = false; await A.rejects(H['bench:drvSave']()); A.deepEqual(fs.readdirSync(path.join(kit, 'Drivers')), [s.folder], 'the earlier copy is kept');
  let st = await H['bench:drvState'](); A.deepEqual(st.fits, ['Wi-Fi']); A.ok(st.mine && st.saved);
  const f = await H['bench:drvFix'](); A.deepEqual([f.ok, f.fixed, f.left, f.restart], [true, 1, 0, true]); A.equal(ran.at(-1)[2], '/install'); A.ok((await H['bench:drvBack']()).ok);
  await A.rejects(H['bench:recheck'](['Restore']), /health check first/);
  let v = await H['bench:health'](); A.equal(v.job.log.length, 0); A.deepEqual(v.raw['Startup programs'], [{ name: 'Steam', on: true, running: true, missing: false }]);
  await api.note('junk:clean', [['x']], [{ id: 'x', freed: 5.5e9 }]); await api.note('bench:repair', ['restore'], { ok: true }); await api.note('bench:repair', ['network'], { ok: false }); await api.note('bench:bitlocker', [], []);
  part = { pc: 'T', DNS: true, Reboot: true, Restore: '2026-12-26T10:00:00', 'Free space': { id: 'C:', size: 100e9, free: 11e9 } };
  v = await H['bench:recheck'](['Restore', 'Free space', 'x; evil']); A.equal(v.raw.Restore.slice(0, 4), '2026'); A.equal(v.raw.Computer.model, 'M', 'the rest is kept'); A.deepEqual(v.unread, ['BIOS']);
  A.equal(v.job.log.length, 2); A.ok(v.job.rows.find((r) => /C:/.test(r.what)).good); A.equal(v.job.rows.find((r) => r.what === 'Restart waiting').good, false);
  await H['bench:report'](); const html = fs.readFileSync(path.join(kit, 'Reports', fs.readdirSync(path.join(kit, 'Reports'))[0]), 'utf8'); A.ok(html.includes('Before and after') && html.includes('Cleaned up 5.1 GB') && html.includes('What still needs attention'));
  A.equal((await H['bench:appList'](['a\nb', 'c'])).count, 2); A.equal((await H['bench:jobNew']()).log.length, 0);
});
test('log lines', () => {
  const t = j.actionText; A.equal(t('wu:install', [], { results: [{ ok: true }, { ok: false }] }), 'Installed 1 Windows update'); A.equal(t('wu:install', [], { results: [] }), '');
  A.equal(t('wu:install', [], { results: [{ ok: true, title: 'Security Intelligence Update for Microsoft Defender Antivirus - KB2267602 (Version 1.467.199.0) - Current Channel (Broad)' }, { ok: true, reboot: true, title: '2026-12 Update (KB5143899) (26300.10253)' }] }), 'Installed 2 Windows updates: Security Intelligence Update for Microsoft Defender Antivirus - KB2267602, 2026-12 Update (KB5143899) (needs a restart to finish)');
  A.equal(t('startup:set', [{ name: 'Spotify' }, false]), 'Turned off Spotify at startup'); A.equal(t('bench:install', [], [{ ok: true, name: 'VLC' }, { ok: true, already: true, name: 'X' }]), 'Installed VLC'); A.equal(t('temp:clear', [], { freed: 52428800 }), 'Cleaned up 50 MB of junk files');
  A.match(t('bench:backup', ['Ann'], { files: 3, size: 1e9, bad: ['Videos'] }), /didn't copy/); A.equal(t('cache:save', [], {}), '');
});
test('guide marks', () => {
  const now = Date.now(), c = { now, h: { pc: 'T', Restore: '' }, job: { log: [{ text: "Copied Ann's files to another drive: 3 files, 1.0 GB" }] } };
  A.equal(g.settled('restore', c, 'done').s, 'todo', 'a tick can\'t hide what the check finds'); A.equal(g.settled('restore', c, 'skip').s, 'skip'); A.equal(g.settled('ebrowser', c, 'done').s, 'done'); A.equal(g.settled('backup', c).s, 'ok');
  A.equal(g.settled('backup', { ...c, job: { log: [{ text: "Copied Ann's files to another drive: 3 files. Some didn't copy from Videos" }] } }).s, 'ask');
  A.equal(g.settled('erase', { ...c, left: ['X'] }).s, 'fix'); A.equal(g.plan('erase').at(-1), 'erase'); A.equal(g.plan('fresh')[0], 'drvlib');
  for (const v of Object.values(g.S)) for (const p of v.parts || []) A.ok(b.PARTS.includes(p), p);
  for (const v of Object.values(g.S)) if (v.verify) A.ok(v.needs, v.title);
  A.ok(Buffer.from(b.healthPart(b.PARTS), 'utf16le').toString('base64').length < 30000);
});
