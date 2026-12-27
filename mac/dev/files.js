// Runs inside Electron, whose own file access treats .asar files as folders. live.js runs in plain Node, so it can't see that.
//   MW_DMG=file.dmg electron mac/dev/files.js
const cp = require('child_process'), fs = require('original-fs'), os = require('os'), path = require('path'), A = require('assert/strict');
const casks = require('../app/casks'), disk = require('../app/disk'), update = require('../app/update');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mw-files-')), apps = path.join(dir, 'Applications'), at = path.join(apps, 'Mac Workbench.app');
let failed = 0; const step = async (name, fn) => { try { console.log('PASS', name, JSON.stringify(await fn()) || ''); } catch (e) { failed++; console.log('FAIL', name, e.stack); } };
(async () => {
  const b = fs.readFileSync(process.env.MW_DMG), sha256 = require('crypto').createHash('sha256').update(b).digest('hex'), fetcher = async () => new Response(b);
  fs.mkdirSync(at, { recursive: true });
  for (const n of [1, 2, 3]) await step(`update ${n} of 3 installs and leaves nothing behind`, async () => { await update.install({ url: 'https://x/', sha256 }, at, { fetcher }); A.deepEqual(fs.readdirSync(apps), ['Mac Workbench.app']); });
  await step('old copies left by 1.1.2 are cleaned up', async () => {
    cp.execFileSync('/usr/bin/ditto', [at, at + '.mw-old']); cp.execFileSync('/usr/bin/ditto', [at, path.join(apps, 'Lost.app.mw-old')]);
    A.equal(await casks.sweep([apps]), 1); A.deepEqual(fs.readdirSync(apps).sort(), ['Lost.app.mw-old', 'Mac Workbench.app']); // Lost.app isn't there, so its old copy is kept
  });
  await step('.asar files are measured and not kept open', async () => {
    const res = path.join(at, 'Contents/Resources'), names = fs.readdirSync(res).filter((n) => n.endsWith('.asar')); A.ok(names.length);
    const d = path.join(dir, 'res'); fs.mkdirSync(d); for (const n of names) fs.copyFileSync(path.join(res, n), path.join(d, n)); const want = names.reduce((n, x) => n + fs.lstatSync(path.join(d, x)).blocks * 512, 0), r = await disk.scan(d);
    A.equal(r.size, want); const open = cp.spawnSync('/usr/sbin/lsof', ['-p', String(process.pid)], { encoding: 'utf8' }).stdout.split('\n').filter((l) => l.includes(d) && l.includes('.asar')); A.deepEqual(open, []); return { size: want };
  });
  fs.rmSync(dir, { recursive: true, force: true }); console.log(failed ? `${failed} FAILED` : 'ALL PASSED'); process.exit(failed ? 1 : 0);
})();
