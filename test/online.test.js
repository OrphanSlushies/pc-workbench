const test = require('node:test'), A = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const o = require('../app/online');
const body = Buffer.from('new app'), sum = crypto.createHash('sha256').update(body).digest('hex');
const info = (v, e = '45', s = sum) => ({ version: v, electron: e, sha256: { [o.small(v)]: s, [o.full(v)]: s } });
const res = (x, status = 200) => ({ ok: status < 400, status, json: async () => x, headers: new Map([['content-length', '7']]), body: (async function* () { yield x; })() });
const web = (j, file = body) => { const seen = []; const f = async (u) => { seen.push(u); return u === o.LATEST ? (j ? res(j) : res({}, 404)) : res(file); }; f.seen = seen; return f; };
const L = (fetcher, current = '1.2.0') => o.latest({ fetcher, current, electron: '45' });
test('finding a version', async () => {
  for (const v of ['1.2.0', '1.1.9', 'nightly', '']) A.equal((await L(web(info(v)))).newer, false, v);
  A.equal((await L(web(null))).newer, false); A.equal((await L(web(info('1.10.0')))).newer, true);
  const f = web(info('1.3.0')), r = await L(f); A.equal(r.name, 'pc-workbench-update-v1.3.0.zip'); A.ok(r.url.startsWith('https://github.com/OrphanSlushies/pc-workbench/releases/download/v1.3.0/'));
  A.deepEqual(f.seen, [o.LATEST], 'one small request, so it can look often');
  A.equal((await L(web(info('1.3.0', '46')))).name, 'PC-Workbench-v1.3.0.zip'); await A.rejects(L(web(info('1.3.0', '45', 'junk'))), /checksum/);
});
test('betas', async () => {
  const from = (regular, beta) => async (u) => { const v = u === o.BETA ? beta : regular; if (v instanceof Error) throw v; return v ? res(info(v)) : res({}, 404); };
  const at = async (regular, beta, on = true) => { const r = await o.latest({ fetcher: from(regular, beta), current: '1.2.0', electron: '45', beta: on }); return r.newer ? r.version : ''; };
  A.equal(await at('1.2.0', '1.3.0', false), '', 'a regular copy is never offered a beta'); A.equal(await at('1.3.0', '1.4.0', false), '1.3.0');
  A.equal(await at('1.2.0', '1.3.0'), '1.3.0'); A.equal(await at('1.4.0', '1.3.0'), '1.4.0', 'the regular release has overtaken it');
  A.equal(await at('1.3.0', null), '1.3.0'); A.equal(await at('1.3.0', new Error('offline')), '1.3.0'); A.equal(await at(null, '1.3.0'), '1.3.0');
  const f = web(info('1.2.0')); await L(f); A.deepEqual(f.seen, [o.LATEST], 'not even looked for');
});
test('downloading', async () => {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'on-')), 'Updates'), f = web(info('1.3.0')), rel = await L(f);
  const file = await o.download(rel, { fetcher: f, dir }); A.equal(fs.readFileSync(file, 'utf8'), 'new app');
  const n = f.seen.length; await o.download(rel, { fetcher: f, dir }); A.equal(f.seen.length, n, 'not downloaded twice');
  fs.writeFileSync(file, 'damaged'); await o.download(rel, { fetcher: f, dir }); A.equal(fs.readFileSync(file, 'utf8'), 'new app');
  fs.unlinkSync(file); await A.rejects(o.download(rel, { fetcher: web(null, Buffer.from('evil')), dir }), /checksum/); A.deepEqual(fs.readdirSync(dir), []);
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
