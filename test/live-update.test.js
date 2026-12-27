// While the app is open: a new version is downloaded and offered once, and never installed over something that's running.
const test = require('node:test'), A = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'live-')), dir = path.join(data, 'Updates'), H = {}, asked = [];
const zip = Buffer.from('new app'), sum = crypto.createHash('sha256').update(zip).digest('hex'), name = 'pc-workbench-update-v3.0.0.zip';
const res = (x) => ({ ok: true, status: 200, json: async () => x, headers: new Map(), body: (async function* () { yield x; })() });
const net = { fetch: async (u) => { asked.push(u); return res(u.includes('api.github.com') ? { tag_name: 'v3.0.0' } : u.endsWith('update.json') ? { version: '3.0.0', electron: process.versions.electron, sha256: { [name]: sum } } : zip); } };
Object.defineProperty(process.versions, 'electron', { value: '45.0.0' }); process.resourcesPath = data;
const Module = require('module'), orig = Module._load; process.env.HK_TEST = '1';
Module._load = function (r, ...a) { return r === 'electron' ? { app: { getVersion: () => '2.0.0', getPath: () => data }, net, BrowserWindow: class {}, ipcMain: { handle: (c, f) => (H[c] = f) }, shell: {} } : orig.call(this, r, ...a); };
const cp = require('child_process'), Emitter = require('events'); let finish;
cp.spawn = () => { const p = new Emitter(); p.stdout = new Emitter(); p.stdout.setEncoding = () => {}; p.stderr = new Emitter(); finish = () => p.emit('close', 0); setTimeout(finish, 3000); return p; };
const set = (o) => fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ updateDir: dir, ...o }));
test('looking for a new version while open', async () => {
  const m = require('../app/main.js');
  set({ autoUpdate: false }); await m.liveCheck(); A.equal(asked.length, 0, 'not when updating by itself is off');
  set({ skipVersion: '3.0.0' }); await m.liveCheck(); A.ok(!fs.existsSync(path.join(dir, name)), 'not a version someone went back from');
  set({}); await m.liveCheck(); A.deepEqual(fs.readdirSync(dir), [name]);
  const n = asked.length; await m.liveCheck(); A.ok(asked.length - n <= 2 && !asked.slice(n).some((u) => u.endsWith('.zip')), 'offered once, not downloaded again');
  // a clean-up that hasn't finished holds the update back
  const job = H['rb:empty'](null); await new Promise((r) => setTimeout(r, 20));
  await A.rejects(m.installUpdate(path.join(dir, name)), /still running/); finish(); await job;
  await A.rejects(m.installUpdate(path.join(dir, 'gone.zip')), /gone/, 'free again afterwards');
});
