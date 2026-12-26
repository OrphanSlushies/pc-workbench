const test = require('node:test'), A = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const o = require('../app/online');
const body = Buffer.from('new app'), sum = crypto.createHash('sha256').update(body).digest('hex');
const info = (v, e = '45', s = sum) => ({ version: v, electron: e, sha256: { [o.small(v)]: s, [o.full(v)]: s } });
const res = (x, status = 200) => ({ ok: status < 400, status, json: async () => x, headers: new Map([['content-length', '7']]), body: (async function* () { yield x; })() });
const web = (tag, j, extra = {}, file = body) => { const seen = []; const f = async (u) => { seen.push(u); if (u === o.API) return tag === 404 ? res({}, 404) : res({ tag_name: tag, ...extra }); if (u.endsWith('update.json')) return j ? res(j) : res({}, 404); return res(file); }; f.seen = seen; return f; };
const L = (fetcher, current = '1.2.0') => o.latest({ fetcher, current, electron: '45' });
test('finding a version', async () => {
  A.equal((await L(web('v1.2.0', info('1.2.0')))).newer, false); A.equal((await L(web('v1.1.9', info('1.1.9')))).newer, false); A.equal((await L(web(404))).newer, false);
  A.equal((await L(web('v1.10.0', info('1.10.0')))).newer, true); A.equal((await L(web('v2.0.0', info('2.0.0'), { prerelease: true }))).newer, false); A.equal((await L(web('nightly', null))).newer, false);
  const r = await L(web('v1.3.0', info('1.3.0'))); A.equal(r.name, 'pc-workbench-update-v1.3.0.zip'); A.ok(r.url.startsWith('https://github.com/OrphanSlushies/pc-workbench/releases/download/v1.3.0/'));
  A.equal((await L(web('v1.3.0', info('1.3.0', '46')))).name, 'PC-Workbench-v1.3.0.zip');
  await A.rejects(L(web('v1.3.0', null))); await A.rejects(L(web('v1.3.0', info('1.3.0', '45', 'junk')))); await A.rejects(L(web('v1.3.0', info('9.9.9'))));
});
test('downloading', async () => {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'on-')), 'Updates'), f = web('v1.3.0', info('1.3.0')), rel = await L(f);
  const file = await o.download(rel, { fetcher: f, dir }); A.equal(fs.readFileSync(file, 'utf8'), 'new app');
  const n = f.seen.length; await o.download(rel, { fetcher: f, dir }); A.equal(f.seen.length, n, 'not downloaded twice');
  fs.writeFileSync(file, 'damaged'); await o.download(rel, { fetcher: f, dir }); A.equal(fs.readFileSync(file, 'utf8'), 'new app');
  fs.unlinkSync(file); await A.rejects(o.download(rel, { fetcher: web('v1.3.0', null, {}, Buffer.from('evil')), dir }), /checksum/); A.deepEqual(fs.readdirSync(dir), []);
});
test('exe build number', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sh-')); A.equal(o.shellId('45.8.2', d), '45.8.2'); fs.writeFileSync(path.join(d, 'shell.txt'), '2'); A.equal(o.shellId('45.8.2', d), '45.8.2+2');
  A.equal(o.pickFile(info('1.9.1', '45.8.2+2'), '1.9.1', '45.8.2').name, 'PC-Workbench-v1.9.1.zip', 'older copies get the new exe'); A.equal(o.pickFile(info('1.9.1', '45.8.2+2'), '1.9.1', '45.8.2+2').name, 'pc-workbench-update-v1.9.1.zip');
  const e = require('../app/elevate'); A.ok(e.highLevel('"Mandatory Label\\High Mandatory Level","Label","S-1-16-12288",""')); A.ok(!e.highLevel('"x","Label","S-1-16-8192",""')); A.ok(e.script("E:\\Mom's\\PC Workbench.exe").includes("'E:\\Mom''s\\PC Workbench.exe'"));
});
test('updater script and going back', () => {
  const Module = require('module'), orig = Module._load; process.env.HK_TEST = '1';
  Module._load = function (r, ...a) { return r === 'electron' ? { app: {}, BrowserWindow: class {}, ipcMain: { handle() {} }, shell: {} } : orig.call(this, r, ...a); };
  const m = require('../app/main.js'); Module._load = orig;
  const s = m.updaterBody(fs.readFileSync(path.join(__dirname, '..', 'app', 'updater.ps1'), 'utf8'), { Zip: "E:\\Mom's $& kit\\a.zip", AppDir: 'E:\\x', WaitPid: 7, Back: false, From: '2.1.0' });
  A.ok(s.includes("$Zip = 'E:\\Mom''s $& kit\\a.zip'\n") && s.includes('$WaitPid = 7\n') && s.includes('$Back = $false\n') && !/^param|^#/m.test(s));
  A.ok(Buffer.from(s, 'utf16le').toString('base64').length < 28000, 'Windows allows 32,767 characters on a command line');
  fs.mkdirSync('/tmp/ps', { recursive: true }); fs.writeFileSync('/tmp/ps/UPDATER.ps1', s);
  A.deepEqual(m.wentBack('2.2.0 failed\r\n'), { version: '2.2.0', failed: true }); A.equal(m.wentBack('2.2.0 chosen').failed, false); A.equal(m.wentBack('junk'), null); A.equal(m.wentBack(''), null);
});
