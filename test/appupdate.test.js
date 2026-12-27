const A = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto'), test = require('node:test');
const U = require('../app/appupdate');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'au-'));
process.chdir(tmp); // outside Windows, the app's Windows paths are plain file names
const table = (rows) => rows.length ? `Name            Id                       Version   Available  Source\n-------------------------------------------------------------------\n${rows.map((r) => r[0].padEnd(16) + r[1].padEnd(25) + r[2].padEnd(10) + r[3].padEnd(11) + 'winget').join('\n')}\n${rows.length} upgrades available.\n` : 'No installed package found matching input criteria.\n';
// a pretend winget: `installed` is what the PC has, `act` decides what an upgrade does
function setup(installed, act, more = {}) {
  const ran = [], ps = [];
  const runProc = async (file, args) => {
    ran.push(args.join(' '));
    if (args[0] === 'show') return { code: 0, output: more.show || '' };
    if (!args.includes('--id')) return { code: 0, output: table(installed) };
    return act(args, installed);
  };
  const runPs = async (s) => { ps.push(s); if (s === U.SELF_DELETING) return more.selfDeleting || []; if (/busy/.test(s)) return { busy: more.busy || '' }; return more.task ? more.task(s) : { ran: false }; };
  return { ran, ps, u: U.make({ runProc, runPs, fs, tmp: () => tmp, fetcher: more.fetcher, sleep: async () => {}, checkFor: more.checkFor ?? 20 }) };
}
const drop = (L, id) => L.splice(L.findIndex((r) => r[1] === id), 1);

test('a plain update, checked against the list', async () => {
  const s = setup([['Blender', 'B.Blender', '5.1', '5.3'], ['Other', 'O.Other', '1', '2']], (a, L) => { drop(L, 'B.Blender'); return { code: 0, output: '' }; });
  await s.u.list(); const [r] = await s.u.upgrade(['B.Blender'], () => {});
  A.equal(r.ok, true); A.equal(r.name, 'Blender');
});
test('the last waiting update leaves an empty list and counts as updated', async () => {
  const s = setup([['Blender', 'B.Blender', '5.1', '5.3']], (a, L) => { L.length = 0; return { code: 0, output: '' }; });
  await s.u.list(); A.equal((await s.u.upgrade(['B.Blender'], () => {}))[0].ok, true);
});
test('an installer that says it worked but changed nothing is not called updated', async () => {
  const s = setup([['Proton Mail', 'P.Mail', '1.10.1', '1.17.0']], () => ({ code: 0, output: 'Successfully installed' }));
  await s.u.list(); const [r] = await s.u.upgrade(['P.Mail'], () => {});
  A.equal(r.ok, false); A.equal(r.unchanged, true); A.match(r.message, /1\.10\.1 is still there/);
});
test('a needed app that refuses to install is skipped', async () => {
  const s = setup([['AltServer', 'R.Alt', '1.8.00', '1.8.07']], (a, L) => { if (!a.includes('--skip-dependencies')) return { code: 0x8a150110, output: '' }; L.length = 0; return { code: 0, output: '' }; });
  await s.u.list(); A.equal((await s.u.upgrade(['R.Alt'], () => {}))[0].ok, true);
});
test('a refused download is fetched another way, only with the right checksum', async () => {
  const body = Buffer.from('installer'), sha = crypto.createHash('sha256').update(body).digest('hex');
  const show = (h) => `Found Blender [B.Blender]\nHomepage: https://www.blender.org\nInstaller:\n  Installer Url: https://x.org/b.msi\n  Installer SHA256: ${h}\n  Release Date: 2026-12-08\n`;
  A.deepEqual(U.installerOf(show(sha)), { url: 'https://x.org/b.msi', sha });
  const fetcher = async (url) => { A.equal(url, 'https://x.org/b.msi'); return new Response(body); };
  const run = async (h) => { let n = 0; const s = setup([['Blender', 'B.Blender', '5.1', '5.3']], (a, L) => { if (!n++) return { code: 0x80190193, output: '' }; L.length = 0; return { code: 0, output: '' }; }, { show: show(h), fetcher }); await s.u.list(); return [(await s.u.upgrade(['B.Blender'], () => {}))[0], n]; };
  let [r, n] = await run(sha); A.equal(r.ok, true); A.equal(n, 2);
  [r, n] = await run('0'.repeat(64)); A.equal(r.ok, false); A.equal(n, 1); A.match(r.message, /refused the download \(HTTP 403\)/);
});
test("an app whose installer deletes the old version isn't touched while its files are in use", async () => {
  let ran = 0; const more = { selfDeleting: [{ name: 'Proton Mail', key: 'proton_mail', dir: 'C:\\x\\proton_mail' }], busy: 'app.asar' };
  const s = setup([['Proton Mail', 'P.Mail', '1.10.1', '1.17.0']], () => { ran++; return { code: 0, output: '' }; }, more);
  await s.u.list(); const [r] = await s.u.upgrade(['P.Mail'], () => {});
  A.equal(ran, 0); A.equal(r.ok, false); A.match(r.message, /Proton Mail is open/);
});
test('Blender comes from one of its copies when its own site says no', async () => {
  const body = Buffer.from('blender'), sha = crypto.createHash('sha256').update(body).digest('hex'), asked = []; let n = 0;
  const fetcher = async (u) => { asked.push(u); if (asked.length === 1) return new Response('no', { status: 403 }); if (asked.length === 2) throw new Error('offline'); return new Response(body); };
  const s = setup([['Blender', 'B.Blender', '5.1', '5.3']], (a, L) => { if (!n++) return { code: 0x80190193, output: '' }; L.length = 0; return { code: 0, output: '' }; }, { fetcher, show: `Installer Url: https://download.blender.org/release/Blender5.3/b.msi\nInstaller SHA256: ${sha}\n` });
  await s.u.list(); A.equal((await s.u.upgrade(['B.Blender'], () => {}))[0].ok, true); A.equal(asked[2], 'https://mirror.clarkson.edu/blender/release/Blender5.3/b.msi');
});
test('reasons are readable', () => {
  A.match(U.reason({ code: 0x8a150101 | 0 }), /Close it/); A.equal(U.reason({ code: 5, output: 'a\r\nInstaller failed with exit code: 5\r\n' }), 'Installer failed with exit code: 5');
});
test('an app installed for one user is tried again without administrator rights', async () => {
  const s = setup([['FFmpeg', 'G.FFmpeg', '9.0.1', '9.1']], () => ({ code: 0x8a15007d | 0, output: '' }));
  await s.u.list(); const [r] = await s.u.upgrade(['G.FFmpeg'], () => {});
  A.ok(s.ps.some((x) => /RunLevel Limited/.test(x))); A.equal(r.ok, false); A.match(r.message, /one user only/);
});
