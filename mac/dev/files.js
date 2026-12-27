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
  const kept = path.join(dir, 'Data/Previous'), data = path.join(dir, 'Data'), exe = path.join(at, 'Contents/MacOS/Mac Workbench'), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await step('an update keeps the version it replaces, and going back works', async () => {
    fs.writeFileSync(path.join(at, 'old.txt'), 'old'); await update.install({ url: 'https://x/', sha256 }, at, { fetcher, kept, from: '0.9.0' }); A.ok(!fs.existsSync(path.join(at, 'old.txt'))); A.equal(await update.previous(kept, '1.0.0'), '0.9.0'); A.ok(fs.existsSync(path.join(kept, 'app/old.txt')));
    await A.rejects(update.goBack(kept, '1.0.0', at), /damaged/); fs.rmSync(path.join(kept, 'app/old.txt')); fs.writeFileSync(path.join(at, 'new.txt'), 'new'); A.equal(await update.goBack(kept, '1.0.0', at), '0.9.0'); A.ok(!fs.existsSync(path.join(at, 'new.txt'))); cp.execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', at]); A.deepEqual(fs.readdirSync(apps), ['Mac Workbench.app']);
  });
  await step('a new version that never opens is replaced by the kept one', async () => {
    fs.renameSync(exe, exe + '.off'); fs.writeFileSync(exe, '#!/bin/sh\nexit 1\n', { mode: 0o755 }); const p = await update.watch(data, kept, at, '1.0.0', 5); for (let i = 0; i < 90 && !fs.existsSync(update.marks(data).failed); i++) await sleep(1000);
    A.equal(fs.readFileSync(update.marks(data).failed, 'utf8'), '1.0.0'); A.ok(!fs.existsSync(exe + '.off')); cp.execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', at]); await sleep(8000); const up = cp.spawnSync('/usr/bin/pgrep', ['-f', at]).status === 0; cp.spawnSync('/usr/bin/pkill', ['-f', at]); A.ok(up, 'the kept version was opened'); return p.pid > 0;
  });
  await step('a new version that opens is left alone', async () => {
    fs.writeFileSync(path.join(at, 'new.txt'), 'new'); const p = await update.watch(data, kept, at, '1.0.0', 60), end = new Promise((r) => p.on('exit', r)); await sleep(2500); fs.writeFileSync(update.marks(data).opened, '1.0.0'); A.equal(await Promise.race([end, sleep(15000)]), 0); A.ok(fs.existsSync(path.join(at, 'new.txt'))); A.ok(!fs.existsSync(update.marks(data).failed)); fs.rmSync(path.join(at, 'new.txt'));
  });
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
