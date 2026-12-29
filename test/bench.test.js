const test = require('node:test'), A = require('node:assert/strict');
const Module = require('module'), orig = Module._load;
Module._load = function (r, ...a) { return r === 'electron' ? { app: {}, BrowserWindow: class {}, ipcMain: { handle() {} }, shell: {} } : orig.call(this, r, ...a); };
process.env.HK_TEST = '1';
const b = require('../app/bench'), m = require('../app/main'), fs = require('fs'), path = require('path'), os = require('os');
const sick = { pc: 'T', Windows: { caption: 'Microsoft Windows 11 Home', build: 26300, boot: '2026-12-01T08:00:00' }, Computer: { maker: 'HP', model: 'HP Laptop 15-fd0xxx', mem: 3.8 * 2 ** 30 }, Memory: { slot: 'DIMM 0', size: 4 * 2 ** 30, speed: 3200, form: 12 }, 'Memory slots': 1, Drives: { name: 'Bad <Disk>', health: 'Warning', size: 128e9, media: 'SSD' }, 'Free space': { id: 'C:', size: 119e9, free: 5e9 }, 'Blue screens': 2, Devices: [{ name: 'Wi-Fi', code: 28 }], 'Microsoft Defender': false, Antivirus: 'Windows Defender', BitLocker: { drive: 'C:', on: true }, Activation: true, Reboot: true, DNS: true, Internet: true, unread: [] };
test('findings', () => {
  const f = b.findings(sick, new Date('2026-12-24T22:00:00'));
  A.equal(f.length, 9); A.equal(f.filter((x) => x.level === 'fix').length, 4); A.equal(f[0].level, 'fix');
  A.equal(b.findings({ Drives: [{ health: 'Healthy' }], DNS: true, 'Microsoft Defender': true, Activation: true }).length, 0);
  A.equal(b.findings({}).length, 0);
  A.match(b.findings({ 'Microsoft Defender': false, Antivirus: ['Norton'] })[0].text, /Norton/);
  const h = b.reportHtml(sick, '1.0.0'); A.ok(h.includes('Bad &lt;Disk&gt;') && !h.includes('<Disk>') && h.includes('SODIMM') && !h.includes('HP HP'));
});
test('intel line', () => {
  const t = (c, w, g = 'Intel(R) UHD Graphics') => A.equal(b.intelLine(g, c), w, c);
  t('Intel(R) N100', 'gen11'); t('13th Gen Intel(R) Core(TM) i7-13700K', 'gen11'); t('11th Gen Intel(R) Core(TM) i5-1135G7 @ 2.40GHz', 'gen11'); t('12th Gen Intel(R) Core(TM) i5-1235U', 'gen11'); t('Intel(R) Core(TM) i3-N305', 'gen11');
  t('Intel(R) Core(TM) i7-1065G7 CPU @ 1.30GHz', 'gen7'); t('Intel(R) Core(TM) i5-10400 CPU', 'gen7'); t('Intel(R) Core(TM) i7-8550U CPU', 'gen7'); t('Intel(R) Core(TM) i5-7200U CPU', 'gen7'); t('Intel(R) Core(TM) i7-9700K', 'gen7');
  t('Intel(R) Core(TM) i5-6500 CPU', null); t('Intel(R) Core(TM) i7-4790K', null); t('Intel(R) Celeron(R) N4020 CPU', null); t('Intel(R) Core(TM) i7-920', null);
  t('Intel(R) Core(TM) Ultra 7 155H', 'arc', 'Intel(R) Arc(TM) Graphics'); t('AMD Ryzen 7', 'arc', 'Intel(R) Arc(TM) B580 Graphics'); t('x', null, 'Intel(R) Arc(TM) Pro B50 Graphics');
});
const PAGE = '<span>Version 32.0.101.7095</span> This download installs Intel® Graphics Driver 32.0.101.7095 WHQL <a data-href="https://downloadmirror.intel.com/934571/gfx_win_101.7095.exe"> 32.0.101.7076 9/19/2025';
const AMDP = 'https://drivers.amd.com/drivers/installer/26.20/whql/amd-software-adrenalin-edition-26.12.1-minimalsetup-261214_web.exe';
const XML = '<driver version="26.10.2" operating-system="Windows"><driver version="26.10.2 for RDNA1 and RDNA2" operating-system="Windows"><driver version="27.1" operating-system="Linux">';
const F = (map) => async (u) => { const k = Object.keys(map).find((x) => u.includes(x)); if (!k) throw new Error('offline'); return { ok: true, text: async () => map[k] }; };
test('driver checks', async () => {
  let r = await b.intelCheck({ name: 'Intel(R) UHD Graphics', driver: '32.0.101.6881' }, 'Intel(R) N100', F({ 864990: PAGE }));
  A.equal(r.newer, true); A.equal(r.latest, '32.0.101.7095'); A.match(r.url, /934571/);
  r = await b.intelCheck({ name: 'Intel(R) UHD Graphics', driver: '32.0.101.7095' }, 'Intel(R) N100', F({ 864990: PAGE })); A.equal(r.newer, false);
  r = await b.intelCheck({ name: 'Intel(R) UHD Graphics', driver: '1' }, 'Intel(R) N100', F({})); A.ok(r.error && r.newer === undefined);
  r = await b.amdCheck({ name: 'AMD Radeon RX 7600', radeon: '26.10.1' }, F({ 'amd.com': AMDP })); A.equal(r.newer, true); A.equal(r.latest, '26.12.1');
  r = await b.amdCheck({ name: 'AMD Radeon RX 7600', radeon: '26.12.1' }, F({ amdversions: XML })); A.equal(r.latest, '26.10.2'); A.equal(r.newer, false); A.match(r.source, /behind/);
  r = await b.amdCheck({ name: 'AMD Radeon(TM) Graphics', radeon: null, driver: '31.0.1' }, F({ 'amd.com': AMDP })); A.ok(r.note && r.newer === undefined);
  A.ok((await b.amdCheck({ name: 'AMD Radeon R7 200 Series' }, F({}))).note); A.ok((await b.amdCheck({ name: 'AMD Radeon Pro W6600' }, F({}))).note);
});
test('backup target + tools', () => {
  A.equal(b.goodTarget('C:\\Users', 'E:\\'), true); A.equal(b.goodTarget('C:\\Users', 'c:\\x'), false); A.equal(b.goodTarget('C:\\Users', '\\\\nas\\x'), true); A.equal(b.goodTarget('C:\\Users', ''), false);
  A.deepEqual(b.pickExes({ kind: 'portable', exe: ['a64.exe', 'B*.exe'] }, ['/x/b2.exe', '/x/a64.exe', '/x/readme.txt']), ['/x/a64.exe', '/x/b2.exe']);
  A.equal(m.junkTargets().find((x) => x.id === 'dumps').on, false);
});
// real handlers with a fake winget, robocopy and disk
test('handlers', async () => {
  const T = fs.mkdtempSync(path.join(os.tmpdir(), 'wb-')), H = {}; let mode = 'v1', opened = [], net = true, ran = [];
  const users = path.join(T, 'C'), ctxP = async (file, args) => {
    ran.push([file, ...args].join(' '));
    if (file === 'winget.exe' && args[0] === 'download') { if (mode === 'fail') return { code: 1, output: 'No network' }; if (/^save/.test(mode)) { const d = args[args.indexOf('--download-directory') + 1]; const ext = args.includes('Google.Chrome') ? 'msi' : 'exe'; fs.writeFileSync(path.join(d, 'app.' + (mode === 'saveodd' ? 'zip' : ext)), mode); fs.writeFileSync(path.join(d, 'a.yaml'), 'PackageVersion: 9.9\n'); return { code: 0, output: '' }; } const d = args[args.indexOf('--download-directory') + 1]; fs.writeFileSync(path.join(d, 'rufus.exe'), mode); fs.writeFileSync(path.join(d, 'x.yaml'), ''); return { code: 0, output: '' }; }
    if (file === 'winget.exe' && args[0] === 'show') { const v = vers[args[2]]; return v ? { code: 0, output: `Found X\r\nVersion\r\n-------\r\n${v}\r\n0.1\r\n` } : { code: 1, output: '' }; }
    if (file === 'winget.exe') return { code: args.includes('7zip.7zip') ? 2316632107 : args.includes('VideoLAN.VLC') ? 5 : 0, output: 'last line' };
    return { code: 0, output: '' };
  };
  let pr = {}, vers = {}; const api = b.register({ handle: (n, f) => (H[n] = f), send() {}, runPs: async () => ({ ok: true }), runProc: ctxP, shell: { openPath: async (p) => (opened.push(p), '') }, dialog: {}, fetcher: async () => { if (!net) throw new Error('offline'); return { ok: true }; }, kit: T, version: '1', getWin: () => null, download: async () => 1, prefs: { get: () => pr, set: (o) => (pr = { ...pr, ...o }) } });
  A.equal((await H['bench:toolsGet'](['Rufus']))[0].ok, true);
  let t = (await H['bench:tools']()).find((x) => x.name === 'Rufus'); A.deepEqual(t.files, ['rufus.exe']);
  mode = 'v2'; await H['bench:toolsGet'](['Rufus']); const f = path.join(T, 'Tools', 'Rufus', 'rufus.exe'); A.equal(fs.readFileSync(f, 'utf8'), 'v2');
  mode = 'fail'; const r = (await H['bench:toolsGet'](['Rufus']))[0]; A.equal(r.ok, false); A.equal(fs.readFileSync(f, 'utf8'), 'v2'); A.deepEqual(fs.readdirSync(path.join(T, 'Tools')), ['Rufus']);
  await H['bench:toolOpen']('Rufus', 'rufus.exe'); A.equal(opened[0], f); await A.rejects(H['bench:toolOpen']('Rufus', '../../evil.exe'));
  const i = await H['bench:install'](['7zip.7zip', 'VideoLAN.VLC', 'evil.id']); A.equal(i.length, 2); A.equal(i.find((x) => x.id === '7zip.7zip').already, true); A.equal(i.find((x) => x.id === 'VideoLAN.VLC').ok, false);
  // saved installers
  mode = 'save1';
  let s = await H['bench:appsSave'](['HandBrake.HandBrake', 'Google.Chrome']); A.deepEqual(s.map((x) => x.id), ['Microsoft.DotNet.DesktopRuntime.10', 'Google.Chrome', 'HandBrake.HandBrake']); A.ok(s.every((x) => x.ok));
  let ap = await H['bench:apps'](); A.equal(ap.find((x) => x.id === 'Google.Chrome').saved.version, '9.9'); A.equal(ap.filter((x) => x.saved).length, 3); A.ok(ap.every((x) => x.desc));
  net = false; ran = []; s = await H['bench:install'](['HandBrake.HandBrake', 'Google.Chrome', 'Zoom.Zoom']);
  A.ok(!ran.some((x) => x.startsWith('winget'))); A.match(ran[0], /DesktopRuntime-10.app\.exe \/quiet \/norestart$/); A.ok(ran.some((x) => /^msiexec.exe \/i .*app\.msi \/qn/.test(x))); A.ok(ran.some((x) => /HandBrake.*app\.exe \/S$/.test(x)));
  A.match(s.find((x) => x.id === 'Zoom.Zoom').error, /no saved copy/); A.equal(s.filter((x) => x.ok && x.offline).length, 3);
  const gc = path.join(T, 'Installers', 'Google-Chrome', 'app.msi'); fs.appendFileSync(gc, 'x'); ran = [];
  s = await H['bench:install'](['Google.Chrome']); A.equal(s[0].ok, false); A.match(s[0].error, /damaged/); A.equal(ran.length, 0);
  mode = 'saveodd'; s = await H['bench:appsSave'](['Google.Chrome']); A.equal(s[0].ok, false); A.ok(fs.existsSync(gc), 'old copy kept');
  net = true; mode = 'save2'; await H['bench:appsSave'](['VideoLAN.VLC']); ran = []; s = await H['bench:install'](['VideoLAN.VLC']); A.equal(s[0].ok, true); A.equal(s[0].offline, true, 'falls back when winget fails');
  // updating everything on the drive
  const dl = () => ran.filter((x) => x.startsWith('winget.exe download')).map((x) => x.split(' ')[3]);
  let n = (await H['bench:driveState']()).count; A.equal(n, 5);
  for (const x of ['Rufus.Rufus', 'Google.Chrome', 'HandBrake.HandBrake', 'Microsoft.DotNet.DesktopRuntime.10', 'VideoLAN.VLC']) vers[x] = '9.9';
  mode = 'save3'; ran = []; let u = await H['bench:driveUpdate'](); A.deepEqual(dl(), ['Rufus.Rufus'], 'only the one with an unknown version'); A.equal(u.failed.length, 0);
  ran = []; u = await H['bench:driveUpdate'](); A.deepEqual(dl(), []); vers['VideoLAN.VLC'] = '10.0'; delete vers['Google.Chrome'];
  ran = []; mode = 'fail'; u = await H['bench:driveUpdate'](); A.deepEqual(dl(), ['VideoLAN.VLC']); A.equal(u.failed.length, 1); A.equal(u.unknown, 1); A.ok(fs.existsSync(path.join(T, 'Installers', 'VideoLAN-VLC', 'app.exe')), 'earlier copy kept');
  pr.driveAt = 0; ran = []; await api.autoDrive(); A.equal(ran.length, 0, "never by itself on someone else's PC");
  await H['bench:driveMine'](true); mode = 'save3'; await api.autoDrive(); A.ok(ran.length > 0); ran = []; await api.autoDrive(); A.equal(ran.length, 0, 'once a day');
  net = false; await A.rejects(H['bench:driveUpdate'](), /No internet/); net = true;
  A.equal(b.firstVersion('nothing here'), '');
  await A.rejects(H['bench:intelGet']('https://evil.com/gfx_win_101.7095.exe', '1')); await A.rejects(H['bench:mineOpen']('..\\x.exe')); await A.rejects(H['bench:measure']('../x'));
});
test('scripts', () => {
  fs.mkdirSync('/tmp/psb', { recursive: true });
  const S = { HEALTH: b.HEALTH, STARTUP: require('../app/startup').LIST, LOCALD: require('../app/localacct').DRIVES, PCID: require('../app/names').PC_ID, WINKEY: require('../app/winkey').READ, ENC: require('../app/encrypt').READ, ENCOFF: require('../app/encrypt').offScript('C:', true, true), ENCALLOW: require('../app/encrypt').allowScript, BATTERY: require('../app/hwtest').BATTERY_PS, PART: b.healthPart(['Restore', 'Free space']), DRIVERS: require('../app/drivers').DRIVER_INFO, GPU: b.GPU_INFO, BITLOCKER: b.BITLOCKER, ...b.REPAIR_PS };
  for (const [k, v] of Object.entries(S)) { fs.writeFileSync(`/tmp/psb/${k}.ps1`, v); A.ok(Buffer.from(v, 'utf16le').toString('base64').length < 30000, k + ' too long for a command line'); }
});
test('blue screens and drive wear', () => {
  const c = require('../app/crashes'), raw = (...L) => L.map((x) => ({ at: '2026-12-20T10:00:00', text: `0x${x} (0x0000000000041792, 0x0, 0x0, 0x0)` }));
  A.equal(c.explain('0x0000001a (0x41792)').name, 'MEMORY_MANAGEMENT'); A.equal(c.explain('0x00000124').kind, 'hardware'); A.equal(c.explain('0x000001ff').name, 'Stop code'); A.equal(c.explain(''), null); A.equal(c.explain(null), null);
  for (const [n, k] of Object.values(c.CODES)) A.ok(/^[A-Z_]+$/.test(n) && c.WHY[k], n);
  let f = b.findings({ 'Blue screens': 2, 'Crash codes': raw('0000001a', '0000001a') })[0]; A.match(f.text, /^2 blue screens .* Each time was MEMORY_MANAGEMENT \(0x1A\)/); A.equal(f.go, 'repair');
  f = b.findings({ 'Blue screens': 1, 'Crash codes': raw('00000116')[0] })[0]; A.match(f.text, /^1 blue screen in .* It was VIDEO_TDR_FAILURE/); A.equal(f.go, 'nv'); A.match(b.findings({ 'Blue screens': 3 })[0].text, /BlueScreenView/);
  A.match(b.findings({ 'Blue screens': 3, 'Crash codes': raw('0000001a', '0000003b', '00000050') })[0].text, /codes differ/);
  const wear = (o) => b.findings({ 'Drive wear': { name: 'X', media: 'SSD', ...o } }); A.equal(wear({ wear: 5, temp: 40 }).length, 0); A.equal(wear({ wear: 85 })[0].level, 'check'); A.equal(wear({ wear: 100 })[0].level, 'fix'); A.equal(wear({ bad: 3 })[0].level, 'fix'); A.match(wear({ temp: 75 })[0].text, /75/); A.equal(wear({ temp: 0, wear: null }).length, 0);
  const t = b.healthTables({ Drives: { name: 'X', size: 1e12, media: 'SSD', health: 'Healthy' }, 'Drive wear': { name: 'X', wear: 5, temp: 41, hours: 8123 }, 'Crash codes': raw('0000001a') }); A.match(t.find((x) => x.title === 'Drives').rows[0][1], /5% of its life used, 41 °C, 8,123 hours on/); A.equal(t.find((x) => x.title === 'Blue screens').rows.length, 1);
});

test('health report: dark mode, and nothing made up on a healthy PC', () => {
  const well = { pc: 'T', Devices: [], Drives: [{ name: 'X', size: 1e12, media: 'SSD', health: 'Healthy' }], DNS: true, 'Microsoft Defender': true, Activation: true }, h = b.reportHtml(well, '1.0.0');
  A.match(h, /No problems found/); A.ok(!/undefined/.test(h)); A.match(h, /id="mode"/); A.match(h, /@media screen\{:root\[data-mode=dark\]/);
  const J = require('../app/job'), now = J.snapshot(well); A.equal(now.badDevices, 0);
  A.ok(!J.compare({ devices: 1 }, now).some((r) => /Devices/.test(r.what)), 'counts from 2.2.1 and earlier are left out');
  A.equal(J.compare({ badDevices: 1 }, now)[0].good, true);
});

test('health report: readable names', () => {
  const L = require('../app/lib');
  A.equal(L.appName('CrystalDiskMark 9.0.1', 'CrystalDewWorld.CrystalDiskMark'), 'CrystalDiskMark'); A.equal(L.appName('Microsoft Visual C++ 2015-2022 Redistri…', 'Microsoft.VCRedist.2015+.x64'), 'VCRedist 2015+ x64');
  A.equal(L.appName('', 'Proton.ProtonMail'), 'ProtonMail'); A.equal(L.appName('', 'XPFCG5NRKXQPKT'), 'XPFCG5NRKXQPKT');
});

test('startup apps: which are running', () => {
  const s = require('../app/startup'), P = 'C:\\Users\\T\\AppData\\Local\\', p = (path, cmd) => ({ name: path.split('\\').at(-1), path, cmd: cmd || '' });
  const live = [p(P + 'Discord\\app-1.0.9\\Discord.exe'), p('C:\\Program Files\\Proton\\VPN\\v4.1\\ProtonVPN.Client.exe'), p('C:\\Program Files (x86)\\Steam\\STEAM.exe'), p('D:\\Other\\Spotify.exe'), { name: 'Guard.exe', path: '' }, p('C:\\Windows\\System32\\cmd.exe', 'cmd.exe /c C:\\x\\run.bat')];
  const r = (exe, command) => s.isRunning({ exe, command: command || `"${exe}"` }, live);
  A.equal(r('c:\\program files (x86)\\steam\\steam.exe'), true, 'capitals'); A.equal(r('C:\\Program Files (x86)\\Epic\\Epic.exe'), false);
  A.equal(r(P + 'Discord\\Update.exe', `"${P}Discord\\Update.exe" --processStart Discord.exe`), true); A.equal(r(P + 'Medal\\Update.exe', `${P}Medal\\Update.exe --processStart Medal.exe`), false);
  A.equal(r('C:\\Program Files\\Proton\\VPN\\ProtonVPN.Launcher.exe'), true, 'a launcher that closes'); A.equal(r('C:\\Program Files\\Proton\\Drive\\ProtonDrive.exe'), false);
  A.equal(r(P + 'Spotify\\Spotify.exe'), false, 'the same name from another folder'); A.equal(r('steam.exe'), true, 'no folder given'); A.equal(r('C:\\G\\Guard.exe'), true, 'Windows hides its folder');
  A.equal(r('C:\\Windows\\System32\\cmd.exe', '"C:\\Windows\\System32\\cmd.exe" /c C:\\x\\run.bat'), true); A.equal(r('cmd.exe', 'cmd.exe /c C:\\y.bat'), null, 'another script'); A.equal(r('cmd.exe', 'cmd.exe'), null); A.equal(r('C:\\S\\notes.url'), null);
});
test('startup apps in the health report', async () => {
  const s = require('../app/startup'), x = (name, on, running, missing = false) => ({ name, on, running, missing });
  A.deepEqual(s.rows([x('Steam', true, true), x('Discord', true, true), x('Medal', false, true), x('Firefox', true, false), x('Firefox', true, false), x('Script', true, null), x('Spotify', false, false), x('CurseForge', false, false, true)]), [
    ['Count', '8 in total, 5 turned on, 3 running now'], ['Running now', 'Discord, Medal (turned off at startup), Steam'], ['Turned on, not running', 'Firefox (2 entries)'], ["Turned on, can't tell if running", 'Script'], ['Turned off', 'Spotify'], ['Program not found', 'CurseForge']]);
  A.deepEqual(s.rows([]), [['Count', '0']]); A.match(s.rows(undefined)[0][1], /Couldn't be read/);
  const app = { name: 'Mozilla-Firefox-308046B0AF4A39CB', value: 'f', enabled: true, exe: 'firefox.exe', command: 'firefox.exe' }, got = (running) => s.list(async () => ({ apps: app, running }));
  A.deepEqual(s.brief(await got({ name: 'firefox.exe', path: '' })), [x('Mozilla Firefox', true, true)]); A.equal((await got([]))[0].running, null, 'no list of programs, no claim'); await A.rejects(s.list(async () => null));
  const J = require('../app/job'); A.equal(J.compare({ startup: 29, startupOn: 9 }, J.snapshot({ 'Startup programs': [x('a', true), x('b', false)] }))[0].after, '1');
});

test('Windows 11 and Secure Boot checks', () => {
  const w = require('../app/win11'), cpu = (maker, f, m, s, more) => w.cpuOk({ maker, id: `X64 Family ${f} Model ${m} Stepping ${s}`, cores: 4, arch: 9, ...more });
  A.equal(cpu('GenuineIntel', 6, 94, 3), false, '6th Gen'); A.equal(cpu('GenuineIntel', 6, 158, 10), true, '8th Gen'); A.equal(cpu('GenuineIntel', 6, 85, 4), true, 'Skylake-X');
  A.equal(cpu('GenuineIntel', 6, 142, 9, { platform: 128 }), false, 'i5-7200U'); A.equal(cpu('GenuineIntel', 6, 142, 9, { platform: 16 }), true); A.equal(cpu('GenuineIntel', 6, 158, 9), null, 'not read');
  A.equal(cpu('AuthenticAMD', 23, 1, 1), false, 'first Ryzen'); A.equal(cpu('AuthenticAMD', 23, 8, 2), true); A.equal(cpu('AuthenticAMD', 25, 80, 0), true); A.equal(cpu('Other', 6, 200, 1), null); A.equal(w.cpuOk(null), null); A.equal(cpu('GenuineIntel', 6, 158, 10, { arch: 12 }), null);
  const now = Date.UTC(2026, 11, 27), ten = (o) => ({ Windows: { build: 19045 }, 'Processor type': { maker: 'GenuineIntel', id: 'Intel64 Family 6 Model 158 Stepping 10', cores: 6, arch: 9 }, 'Security chip': '2.0, 0, 1.38', 'Secure Boot': { uefi: true, on: false }, Computer: { mem: 8 * 2 ** 30 }, 'Free space': { id: 'C:', size: 250e9 }, ...o });
  A.equal(w.upgrade(ten({ Windows: { build: 26200 } })), null, 'only for Windows 10'); A.equal(w.upgradeText({}), '');
  A.equal(w.upgrade(ten()).state, 'ready'); A.match(w.upgradeText(ten(), now), /can move to Windows 11.*October 12, 2027/); A.ok(!/2027/.test(w.upgradeText(ten(), Date.UTC(2027, 9, 14))));
  A.match(w.upgradeText(ten({ 'Security chip': '' }), now), /TPM 2\.0, which is often just turned off/); A.match(w.upgradeText(ten({ 'Security chip': '1.2, 2, 3' }), now), /version 1\.2/); A.match(w.upgradeText(ten({ 'Secure Boot': { uefi: false, on: false } }), now), /UEFI/);
  const old = ten({ 'Processor type': { maker: 'GenuineIntel', id: 'Intel64 Family 6 Model 60 Stepping 3', cores: 4, arch: 9 } }); A.equal(w.upgrade(old).state, 'no'); A.match(w.upgradeText(old, now), /can't move to Windows 11, because the processor is too old\. Make sure/);
  A.equal(w.upgrade(ten({ 'Security chip': undefined })).state, 'unknown', 'not read is never called ready'); A.match(w.upgradeText(ten({ Windows: { build: 19041 } }), now), /22H2/); A.match(w.upgradeText(ten({ Windows: { build: 7601 } }), now), /too old/);
  const s = (o) => { const r = w.secureBoot({ 'Secure Boot': { uefi: true, on: true, ...o } }); return r && r.state; };
  A.equal(s({ on: false }), 'off'); A.equal(s({ cert: true, status: 'NotStarted' }), 'new'); A.equal(s({ status: 'Updated' }), 'new'); A.equal(s({ cert: false }), 'old'); A.equal(s({ status: 'InProgress', cert: false }), 'waiting'); A.equal(s({ status: 'InProgress', error: true, cert: false }), 'stuck'); A.equal(s({}), null, 'nothing known, nothing claimed'); A.equal(w.secureBoot({}), null);
  A.equal(b.findings({ 'Secure Boot': { uefi: true, on: false } }).length, 0); A.match(b.findings({ 'Secure Boot': { uefi: true, on: true, cert: false } })[0].text, /new certificates/);
  A.match(JSON.stringify(b.healthTables(ten())[0].rows), /This PC can run it/); A.ok(!/undefined/.test(JSON.stringify(b.healthTables({}))));
});

test('tools: opened from the drive or installed, with no internet', async () => {
  A.equal(b.fillUrl('a/{v}/b{_}.zip', '9.9.6'), 'a/9.9.6/b9_9_6.zip'); A.equal(b.fillUrl('v{2}/p_{3}.7z', '6.3.0.0'), 'v6.3/p_6.3.0.7z');
  const T = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-')), PF = path.join(T, 'PF'), H = {}, pf = process.env.ProgramFiles; let ran = [], ps = [], urls = true, signed = true, winget = true, opened = [], code = 0;
  process.env.ProgramFiles = PF;
  const put = (d, f, t = f) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), t); }, after = (a, k) => a[a.indexOf(k) + 1];
  const runProc = async (file, a) => {
    ran.push([file, ...a].join(' '));
    if (file === 'winget.exe') { if (!winget) return { code: 1, output: 'Installer hash does not match' }; const d = after(a, '--download-directory'), id = after(a, '--id'), type = after(a, '--installer-type');
      put(d, 'x.yaml', 'PackageVersion: 9.9.6\n'); if (a.includes('--installer-type') && type === 'zip') put(d, id.includes('Everything') ? 'Everything.exe' : 'BlueScreenView.exe'); else if (/Snappy/.test(id)) put(d, 'SDIO_x64_R9.exe'); else if (type === 'wix') put(d, 'setup.msi'); else put(d, 'setup.exe'); return { code: 0, output: '' }; }
    if (file === 'curl.exe') { if (!urls) return { code: 22, output: '' }; put(path.dirname(after(a, '-o')), path.basename(after(a, '-o'))); put(path.dirname(after(a, '-o')), 'DiskInfo64.exe'); put(path.dirname(after(a, '-o')), 'win-x64/BCUninstaller.exe'); put(path.dirname(after(a, '-o')), 'win-x86/BCUninstaller.exe'); put(path.dirname(after(a, '-o')), 'autoruns64.exe'); put(path.dirname(after(a, '-o')), 'big.exe'); return { code: 0, output: '' }; }
    if (file === 'msiexec.exe' && a[0] === '/a') { const d = a[3].match(/TARGETDIR="(.+)"/)[1]; put(d, 'setup.msi'); put(d, 'Files/7-Zip/7zFM.exe'); put(d, 'Files/7-Zip/7z.exe'); put(d, 'Everything.exe'); return { code: 0, output: '' }; }
    if (/7z\.exe$/.test(file)) { put(a[2].slice(2), 'ipscan.exe'); return { code: 0, output: '' }; }
    return { code, output: '' };
  };
  b.register({ handle: (n, f) => (H[n] = f), send() {}, runPs: async (s) => (ps.push(s), /AuthenticodeSignature/.test(s) ? { ok: signed, who: 'CN=CrystalMark Inc., Microsoft Corporation' } : true), runProc, shell: { openPath: async (p) => (opened.push(p), '') }, dialog: {}, fetcher: async () => ({ ok: true }), kit: T, version: '1' });
  const get = async (n) => (await H['bench:toolsGet']([n]))[0], one = async (n) => (await H['bench:tools']()).find((x) => x.name === n), at = (...p) => path.join(T, 'Tools', ...p);
  try {
    // an installer and a zip from the maker
    A.deepEqual(await get('CrystalDiskInfo'), { name: 'CrystalDiskInfo', ok: true, part: '' }); let t = await one('CrystalDiskInfo'); A.deepEqual([t.files, t.install, t.half], [['DiskInfo64.exe'], true, false]); A.ok(ran.some((x) => /crystaldiskinfo\/9\.9\.6\/CrystalDiskInfo9_9_6\.zip$/.test(x)));
    await H['bench:toolOpen']('CrystalDiskInfo', 'DiskInfo64.exe'); A.equal(opened[0], at('CrystalDiskInfo', 'Run', 'DiskInfo64.exe'), 'opens the copy that needs no installing, not the installer');
    ran = []; A.equal((await H['bench:toolInstall']('CrystalDiskInfo')).how, 'setup'); A.match(ran[0], /CrystalDiskInfo.setup\.exe \/SP- \/VERYSILENT/); A.equal(ran.length, 1);
    code = 5; await A.rejects(H['bench:toolInstall']('CrystalDiskInfo'), /code 5/); code = 0;
    fs.appendFileSync(at('CrystalDiskInfo', 'setup.exe'), 'x'); await A.rejects(H['bench:toolInstall']('CrystalDiskInfo'), /damaged/);
    // one part missing: kept when there was nothing, but never swapped in for a complete copy
    urls = false; A.equal((await get('CrystalDiskInfo')).ok, false); A.equal((await one('CrystalDiskInfo')).files.length, 1);
    fs.rmSync(at('CrystalDiskInfo'), { recursive: true }); A.match((await get('CrystalDiskInfo')).part, /didn't download/); t = await one('CrystalDiskInfo'); A.deepEqual([t.files, t.install, t.half], [[], true, true]);
    urls = true; signed = false; A.match((await get('CrystalDiskInfo')).part, /isn't signed/); signed = true;
    // saved by an older version
    put(at('CPU-Z'), 'old.exe'); t = await one('CPU-Z'); A.deepEqual([t.files, t.install, t.half], [[], true, true]);
    put(at('Everything'), 'Everything.exe'); t = await one('Everything'); A.deepEqual([t.files, t.install, t.half], [['Everything.exe'], true, true]); ran = []; A.equal((await H['bench:toolInstall']('Everything')).how, 'copy', 'the program itself is never run as an installer'); A.equal(ran.length, 0);
    A.equal((await get('Everything')).part, ''); t = await one('Everything'); A.equal(t.half, false); A.equal((await H['bench:toolInstall']('Everything')).how, 'setup'); A.match(ran.at(-1), /^msiexec\.exe \/i .*setup\.msi \/qn/);
    // unpacking an installer fetches 7-Zip first
    ran = []; A.equal((await get('Angry IP Scanner')).part, ''); A.ok(ran.some((x) => /7zip\.7zip/.test(x))); A.deepEqual((await one('Angry IP Scanner')).files, ['ipscan.exe']); A.deepEqual((await one('7-Zip')).files, ['7zFM.exe']); A.ok(!fs.existsSync(at('7-Zip', 'Run', 'setup.msi')));
    // copies: whole folder, or only the programs listed
    await get('Bulk Crap Uninstaller'); ps = []; A.equal((await H['bench:toolInstall']('Bulk Crap Uninstaller')).how, 'copy'); A.ok(fs.existsSync(path.join(PF, 'PC Workbench Tools', 'Bulk Crap Uninstaller', 'win-x64', 'BCUninstaller.exe'))); A.ok(ps[0].includes("DisplayName = 'Bulk Crap Uninstaller'") && ps[0].includes("DisplayVersion = '9.9.6'"));
    winget = false; A.equal((await get('Sysinternals Suite')).ok, true, 'from Microsoft when winget refuses'); await H['bench:toolInstall']('Sysinternals Suite'); A.deepEqual(fs.readdirSync(path.join(PF, 'PC Workbench Tools', 'Sysinternals Suite')), ['autoruns64.exe']); winget = true;
    // driver packs survive an update, and a failed one
    const S = 'Snappy Driver Installer Origin'; await get(S); put(at(S), 'drivers/DP.7z'); await get(S); A.ok(fs.existsSync(at(S, 'drivers', 'DP.7z'))); winget = false; A.equal((await get(S)).ok, false); A.ok(fs.existsSync(at(S, 'drivers', 'DP.7z')));
    fs.renameSync(at(S), at(S + '.old')); fs.mkdirSync(at(S + '.new')); fs.renameSync(at(S + '.old', 'drivers'), at(S + '.new', 'drivers')); await get(S); A.ok(fs.existsSync(at(S, 'drivers', 'DP.7z')), 'unplugged halfway'); A.ok((await one(S)).files.length);
    await A.rejects(H['bench:toolInstall'](S), /this drive only/); await A.rejects(H['bench:toolInstall']('nope'), /Unknown/);
    A.deepEqual(fs.readdirSync(path.join(T, 'Tools')).filter((x) => /\.(new|old)$/.test(x)), []);
  } finally { process.env.ProgramFiles = pf; if (pf === undefined) delete process.env.ProgramFiles; }
});
test('every tool can be opened from the drive, and installed unless it says why not', () => {
  const s = b.copiedScript({ name: 'Rufus' }, 'C:\\P\\Rufus', '4', ['C:\\P\\Rufus\\r.exe'], 1); A.ok(s.includes('Microsoft\\Windows\\Start Menu\\Programs\\PC Workbench Tools') && s.includes('HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\PCWorkbenchTool-Rufus') && s.includes("$d + ''\\''"));
  for (const t of require('../app/data/tools.json')) { if (t.kind === 'installer') A.ok(t.run && t.run.exe.length && (t.args || t.type === 'wix'), t.name); else A.ok(t.exe.length, t.name); if (t.only) A.match(t.only, /this drive only/); }
});
test('a repair step says how far it is and for how long, and keeps talking when Windows goes quiet', async () => {
  const said = [], r = await b.repairStep('Step 2 of 2 (SFC)', (l) => said.push(l), async (say) => { say('Beginning system scan.'); say('Verification 34% complete.'); await new Promise((d) => setTimeout(d, 60)); return { code: 0 }; }, 10);
  A.equal(r.code, 0); A.match(said[0], /^Step 2 of 2 \(SFC\): working, less than a minute so far\./); A.ok(said.filter((l) => l.includes(': 34% done,')).length > 2, said.join('\n'));
  const n = said.length; await new Promise((d) => setTimeout(d, 40)); A.equal(said.length, n);
  A.match(b.stepText('S', 0, 185000), /^S: 0% done, 3 min so far\./);
  let dism; await b.repairStep('S', (l) => (dism = l), async (say) => say('[=====                      9.4%                           ]')); A.match(dism, /^S: 9% done/);
});
