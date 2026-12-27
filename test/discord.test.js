const A = require('assert'), test = require('node:test'), W = require('path').win32;
const D = require('../app/discord'), U = require('../app/appupdate');
const L = 'C:\\L';
// a pretend disk: a list of file paths
function disk(files) {
  const F = new Map(Object.entries(files)), no = () => { throw Object.assign(new Error('no'), { code: 'ENOENT' }); };
  const kids = (d) => [...new Set([...F.keys()].filter((f) => f.startsWith(d + '\\')).map((f) => f.slice(d.length + 1).split('\\')[0]))];
  return { F, promises: { readdir: async (d) => { const k = kids(d); return k.length ? k : no(); }, access: async (f) => (F.has(f) ? undefined : no()), readFile: async (f) => (F.has(f) ? Buffer.from(F.get(f)) : no()), stat: async (f) => (F.has(f) ? { size: F.get(f).length, isDirectory: () => false } : kids(f).length ? { size: 0, isDirectory: () => true } : no()) } };
}
const app = (v, parts = {}, kind = 'Discord') => ({ [`${L}\\${kind}\\app-${v}\\${kind}.exe`]: 'x', ...Object.fromEntries(Object.entries(parts).map(([n, p]) => [`${L}\\${kind}\\app-${v}\\modules\\${n}-${p}\\i.js`, 'x'])) });
const answer = (v, parts = {}, more = {}) => Response.json({ ...more, full: { host_version: v.split('.').map(Number) }, modules: Object.fromEntries(Object.entries(parts).map(([n, p]) => [n, { full: { module_version: p } }])) });
const at = (v, kind = 'Discord') => `${L}\\${kind}\\app-${v}\\${kind}.exe`;
function setup({ files, latest, open = [], onStart = () => {}, closed = true, up = true }) {
  const fs = disk(files), s = { fs, open, asked: [], ran: [] };
  const runPs = async (x) => {
    if (x === D.RUNNING) return s.open;
    s.ran.push(x);
    if (/Stop-Process/.test(x)) { if (closed) s.open = []; return { closed }; }
    if (up) onStart(s); return { up };
  };
  s.d = D.make({ runPs, fs, env: { LOCALAPPDATA: L }, fetcher: async (u) => { s.asked.push(u); if (!latest) throw new Error('offline'); return latest(/\/phoenix\//.test(u)); }, sleep: async () => {}, every: 0, settle: 5, quiet: 30, limit: 200 });
  return s;
}
const row = async (s) => (await s.d.check())[0].row;

test('no Discord, nothing asked', async () => { const s = setup({ files: { [`${L}\\x`]: '' } }); A.deepEqual(await s.d.check(), []); A.equal(s.asked.length, 0); });
test('a newer version, skipping the empty folder an old one leaves', async () => {
  const s = setup({ files: { ...app('1.0.9272'), [`${L}\\Discord\\app-1.0.9999\\left.log`]: '', [`${L}\\Discord\\installer.db`]: 'x host/app/stable/win/arm64 y' }, latest: () => answer('1.0.9275') });
  const r = await row(s); A.equal(r.version, '1.0.9272'); A.equal(r.available, '1.0.9275'); A.match(r.note, /^Opens Discord/); A.match(s.asked[0], /channel=stable&platform=win&arch=arm64$/);
});
test('versions compare as numbers', async () => { A.equal((await row(setup({ files: { ...app('1.0.999'), ...app('1.0.10000') }, latest: () => answer('1.0.10000') }))), null); });
test('up to date, with an old part and with none', async () => {
  const at1 = { files: app('1.0.9275', { discord_voice: 1, discord_rpc: 1 }) };
  A.equal(await row(setup({ ...at1, latest: () => answer('1.0.9275', { discord_voice: 1, discord_ndi: 4 }) })), null);
  A.equal((await row(setup({ ...at1, latest: () => answer('1.0.9275', { discord_voice: 2 }) }))).available, 'newer parts');
});
test('downloaded, but the old version is still open', async () => {
  const r = await row(setup({ files: { ...app('1.0.9272'), ...app('1.0.9275') }, latest: () => answer('1.0.9275'), open: [at('1.0.9272')] }));
  A.equal(r.version, '1.0.9272'); A.match(r.note, /Already downloaded/);
});
test('an answer that makes no sense is no answer', async () => { const [r] = await setup({ files: app('1.0.1'), latest: () => Response.json({ full: { host_version: 'x' } }) }).d.check(); A.equal(r.sure, false); A.equal(r.row, null); });
test('PTB is its own app', async () => { const [r] = await setup({ files: app('1.0.1', {}, 'DiscordPTB'), latest: () => answer('1.0.2') }).d.check(); A.equal(r.row.id, 'Discord.Discord.PTB'); });
test('update: closes, opens, waits for the new version to run', async () => {
  const s = setup({ files: { ...app('1.0.9272'), [`${L}\\Discord\\Discord.exe`]: 'x' }, latest: () => answer('1.0.9275'), open: [at('1.0.9272')], onStart: (x) => { x.fs.F.set(at('1.0.9275'), 'x'); x.open = [at('1.0.9275')]; } });
  A.equal((await s.d.update('Discord.Discord')).ok, true); A.match(s.ran[1], /L\\Discord\\Discord\.exe/); A.doesNotMatch(s.ran[1], /start-inactive/);
});
test('update: a closed Discord opens next to the clock, and an older one starts through Update.exe', async () => {
  const s = setup({ files: app('1.0.9272'), latest: () => answer('1.0.9275'), onStart: (x) => { x.fs.F.set(at('1.0.9275'), 'x'); x.open = [at('1.0.9275')]; } });
  A.equal((await s.d.update('Discord.Discord')).ok, true); A.match(s.ran[1], /Update\.exe/); A.match(s.ran[1], /start-inactive/);
});
test("update: says so when Discord stays old, can't be closed or doesn't open", async () => {
  const base = { files: app('1.0.9272'), latest: () => answer('1.0.9275') };
  const r = await setup({ ...base, onStart: (x) => { x.open = [at('1.0.9272')]; } }).d.update('Discord.Discord'); A.equal(r.ok, false); A.match(r.message, /1\.0\.9272/);
  A.match((await setup({ ...base, closed: false }).d.update('Discord.Discord')).message, /couldn't be closed/);
  A.match((await setup({ ...base, up: false }).d.update('Discord.Discord')).message, /didn't open again/);
});
test("the app list: Discord's word replaces winget's, and winget isn't used to update it", async () => {
  const table = 'Name     Id               Version   Available  Source\n----------------------------------------------------\nDiscord  Discord.Discord  1.0.9272  1.0.9274   winget\nOther    O.Other          1         2          winget\n';
  const run = async (sure, row) => { const ran = []; const u = U.make({ runProc: async (f, a) => { ran.push(a); return { code: 0, output: table }; }, runPs: async () => [], fs: require('fs'), tmp: () => '', checkFor: 0, discord: { check: async () => [{ id: 'Discord.Discord', sure, row }], handles: (id) => id === 'Discord.Discord', installed: async () => true, update: async (id, l, v) => ({ ok: true, version: v }) } }); return { u, ran, apps: (await u.list()).apps }; };
  const mine = { id: 'Discord.Discord', name: 'Discord', version: '1.0.9272', available: '1.0.9275' };
  let x = await run(true, mine); A.deepEqual(x.apps.filter((a) => a.id === 'Discord.Discord'), [mine]); A.equal(x.apps.length, 2);
  const [r] = await x.u.upgrade(['Discord.Discord'], () => {}); A.equal(r.ok, true); A.equal(r.name, 'Discord'); A.equal(r.version, '1.0.9275'); A.equal(x.ran.length, 1);
  A.equal((await run(true, null)).apps.length, 1); A.equal((await run(false, null)).apps.length, 2);
});
// the newer edition, next to the usual one
const ph = (v) => ({ [`${L}\\Discord\\phoenix-${v}\\Discord.exe`]: 'x' }), phAt = (v) => `${L}\\Discord\\phoenix-${v}\\Discord.exe`;
const both = { ...app('1.0.9275'), ...ph('2.0.101989'), [`${L}\\Discord\\Discord.exe`]: 'x', [`${L}\\Discord\\Update.exe`]: 'x', [`${L}\\Discord\\launcher_settings.toml`]: 'distribution = "phoenix"\n' };
const two = (p, more) => (isP) => (isP ? answer(p, {}, more) : answer('1.0.9275'));
test('newer edition: found, and an optional one that Discord skips is not offered', async () => {
  const r = await row(setup({ files: both, latest: two('2.0.102170'), open: [phAt('2.0.101989')] })); A.equal(r.version, '2.0.101989'); A.equal(r.available, '2.0.102170');
  A.equal(await row(setup({ files: both, latest: two('2.0.102170', { required_update: false }) })), null);
  A.equal(await row(setup({ files: both, latest: two('2.0.101989') , open: [phAt('2.0.101989')] })), null);
  A.match((await row(setup({ files: { ...both, ...ph('2.0.102170') }, latest: two('2.0.102170'), open: [phAt('2.0.101989')] }))).note, /Already downloaded/);
});
test('newer edition: opened again a second time once its update is in place', async () => {
  let n = 0; const s = setup({ files: both, latest: two('2.0.102170'), open: [phAt('2.0.101989')], onStart: (x) => { if (n++) x.open = [phAt('2.0.102170')]; else { x.fs.F.set(phAt('2.0.102170'), 'x'); x.open = [phAt('2.0.101989')]; } } });
  const r = await s.d.update('Discord.Discord'); A.equal(r.ok, true); A.equal(r.version, '2.0.102170'); A.equal(n, 2); A.doesNotMatch(s.ran.join(), /Update\.exe/);
});
test('the usual edition opens again as itself when the newer one is the chosen one', async () => {
  const s = setup({ files: both, latest: two('2.0.102170'), open: [at('1.0.9275')], onStart: (x) => { x.fs.F.set(phAt('2.0.102170'), 'x'); x.open = [at('1.0.9275')]; } });
  A.equal((await s.d.update('Discord.Discord')).ok, true); A.match(s.ran[1], /Update\.exe/);
});
test('scripts quote folder names', () => { A.match(D.closeScript("C:\\A'b"), /'C:\\A''b\\'/); A.equal(W.basename(at('1')), 'Discord.exe'); });
