// Tries the real thing on a real Mac. It installs and removes apps and empties the Trash, so only run it on a throwaway Mac.
//   MW_THROWAWAY=1 MW_SUDO=1 node mac/dev/live.js [basics|downloads]. MW_ONLY='put files|GrandPerspective' runs just the steps with a matching name.
const fs = require('fs'), fsp = fs.promises, os = require('os'), path = require('path');
if (!process.env.MW_THROWAWAY) { console.error('Only for a throwaway Mac. Set MW_THROWAWAY=1 to go ahead.'); process.exit(2); }
const A = require('assert/strict'), sh = require('../app/sh'), health = require('../app/health'), casks = require('../app/casks'), apps = require('../app/apps'), clean = require('../app/clean'), startup = require('../app/startup'), fixes = require('../app/fixes'), bench = require('../app/bench'), lib = require('../app/lib'), update = require('../app/update'), cache = require('../app/cache'), disk = require('../app/disk');
// Intel: the same system call Electron makes. Apple silicon: refuses, so the Finder way is tried too.
async function trashItem(p) {
  const r = process.arch === 'x64' ? await sh.run('/usr/bin/osascript', ['-l', 'JavaScript', '-e', `ObjC.import('Foundation'); $.NSFileManager.defaultManager.trashItemAtURLResultingItemURLError($.NSURL.fileURLWithPath(${JSON.stringify(p)}), null, null)`], { timeout: 60000 }) : { out: '' };
  if (r.out.trim() !== 'true') throw new Error(r.err || 'not here');
}
const HOME = os.homedir(), kit = fs.mkdtempSync(path.join(os.tmpdir(), 'mw-kit-')), H = {}, shell = { trashItem, openPath: async () => '' };
const only = process.env.MW_ONLY && new RegExp(process.env.MW_ONLY, 'i');
let failed = 0; const step = async (name, fn) => { if (only && !only.test(name)) return; const t = Date.now(); try { const r = await fn(); console.log(`PASS ${name} (${((Date.now() - t) / 1000).toFixed(1)}s) ${r === undefined ? '' : typeof r === 'string' ? r : JSON.stringify(r)}`); } catch (e) { failed++; console.log(`FAIL ${name}: ${e.stack.split('\n').slice(0, e.message.split('\n').length + 2).join(' | ').slice(0, 12000)} ${e.cause || ''}`); } };
const H1 = (h) => h['Free space'].find((v) => v.main); let target = ''; bench.register({ handle: (c, f) => (H[c] = f), send() {}, kit, version: '1.0.0', fetcher: fetch, shell, dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [target] }) }, getWin: () => null });

async function basics() {
  const arm = await health.isArm();
  await step('health check', async () => { const v = await H['bench:health'](); console.log(JSON.stringify(v.raw, null, 1)); return { unread: v.unread, findings: v.findings.map((f) => f.text) }; });
  await step('crash files', () => { const L = fs.readdirSync('/Library/Logs/DiagnosticReports'); return { panics: L.filter(health.isPanic).slice(0, 6), all: L.length }; });
  await step('app icon', async () => { const L = await apps.list(), r = await Promise.all(L.map((a) => apps.icon(a.path))); A.ok(r.some(Boolean)); return `${r.filter(Boolean).length} of ${L.length}`; });
  await step('recheck and report', async () => { await H['bench:recheck'](['Internet', 'DNS', 'macOS']); const f = await H['bench:report'](); return `${(await fsp.stat(f)).size} bytes`; });
  await step('macOS installers', async () => { const r = await H['bench:macosList'](); A.ok(r.list.length, (await sh.run('/usr/sbin/softwareupdate', ['--list-full-installers'], { timeout: 120000 })).err || 'empty list'); return r.list.map((x) => `${x.title} ${x.version}`); });
  await step('macOS updates', async () => lib.parseUpdates((await sh.run('/usr/sbin/softwareupdate', ['-l'], { timeout: 240000 })).out).map((u) => u.title));
  for (const id of ['dns', 'audio', 'printer', 'time', 'bluetooth', 'desktop', 'spotlight', 'firstaid', ...(arm ? ['rosetta'] : [])]) await step('repair ' + id, async () => { const r = await fixes.repair(id, arm); A.ok(r.ok || /time server didn't answer/.test(r.msg), JSON.stringify(r)); return r.msg; });
  await step('installed apps', async () => { const L = await apps.list(); A.ok(L.length); return L.slice(0, 40).map((a) => `${a.name} ${a.version} ${a.arch}`); });
  await step('app updates', async () => { const r = await H['au:list'](); return r.apps.map((a) => `${a.name} ${a.version} > ${a.available}`); });
  await step('install, update and remove an app', async () => {
    const [r] = await H['bench:install'](['keka']); A.ok(r.ok && !r.already, JSON.stringify(r)); const [again] = await H['bench:install'](['keka']); A.ok(again.already, JSON.stringify(again));
    const L = await casks.catalog({ fetcher: fetch, dir: kit }), o = lib.caskTag(await sh.text('/usr/bin/sw_vers', ['-productVersion']), arm ? 'arm64' : 'x64'), c = casks.resolve(L.find((x) => x.token === 'keka'), o), f = path.join(kit, 'k');
    await casks.download(c, f, { fetcher: fetch }); const u = await casks.updateFile(c, f, '/Applications/Keka.app');
    const a = (await apps.list()).find((x) => x.name === 'Keka'); fs.mkdirSync(`${HOME}/Library/Caches/${a.id}`, { recursive: true }); fs.writeFileSync(`${HOME}/Library/Caches/${a.id}/x`, 'x'.repeat(9999));
    await sh.run('/usr/bin/open', ['-g', a.path]); await new Promise((r2) => setTimeout(r2, 20000)); const open = await apps.running(a.path);
    const p = await apps.plan(a); A.ok(p.folders.length >= 2, JSON.stringify(p)); let x = await apps.uninstall(a, p.folders.map((y) => y.path), { shell }); const forced = !!x.open; if (forced) x = await apps.uninstall(a, p.folders.map((y) => y.path), { shell, force: true }); A.ok(x.ok, JSON.stringify(x)); A.ok(!fs.existsSync(a.path)); return { ver: u.version, wasOpen: open, forced, folders: x.folders };
  });
  await step('empty the Trash', async () => { const q = await clean.trashQuery(), r = await clean.trashEmpty(); return { q, r }; });
  await step('clean up', async () => { const s = await clean.scan(); fs.mkdirSync(`${HOME}/Library/Logs/mw-test`, { recursive: true }); const f = `${HOME}/Library/Logs/mw-test/old.log`; fs.writeFileSync(f, 'x'); fs.writeFileSync(f + '2', 'x'); fs.utimesSync(f, new Date('2025-01-01'), new Date('2025-01-01')); await clean.clean(['logs']); A.ok(!fs.existsSync(f)); A.ok(fs.existsSync(f + '2')); return s.map((x) => `${x.name}: ${x.files}`); });
  await step('startup items', async () => {
    const f = `${HOME}/Library/LaunchAgents/test.mw.agent.plist`; fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, '<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>Label</key><string>test.mw.agent</string><key>ProgramArguments</key><array><string>/bin/sleep</string><string>999</string></array><key>RunAtLoad</key><true/></dict></plist>');
    await sh.run('/bin/launchctl', ['bootstrap', `gui/${process.getuid()}`, f]); const get = async () => (await startup.list(false)).items.find((x) => x.label === 'test.mw.agent'), loaded = async () => (await sh.run('/bin/launchctl', ['print', `gui/${process.getuid()}/test.mw.agent`])).code === 0;
    let it = await get(); A.ok(it.enabled); await startup.set(it, false, [it]); it = await get(); A.equal(it.enabled, false); const off = await loaded(); A.equal(off, false); await startup.set(it, true, [it]); A.ok((await get()).enabled); A.ok(await loaded()); await sh.run('/bin/launchctl', ['bootout', `gui/${process.getuid()}/test.mw.agent`]); fs.unlinkSync(f);
    const L = await startup.list(true); return { login: L.login, items: L.items.map((x) => `${x.name} (${x.where})`) };
  });
  await step('backup to another drive', async () => {
    const img = path.join(kit, 'b.dmg'); await sh.run('/usr/bin/hdiutil', ['create', '-size', '3g', '-fs', 'APFS', '-volname', 'MWTEST', '-type', 'SPARSE', path.join(kit, 'b')]); const m = await sh.run('/usr/bin/hdiutil', ['attach', path.join(kit, 'b.sparseimage')]); A.equal(m.code, 0, m.err);
    fs.mkdirSync(`${HOME}/Documents/mw test/ü`, { recursive: true }); fs.writeFileSync(`${HOME}/Documents/mw test/ü/a.txt`, 'hello'); target = HOME; await A.rejects(H['bench:target'](), /different drive/);
    target = '/Volumes/MWTEST'; await H['bench:target'](); const size = await H['bench:measure'](), r = await H['bench:backup'](); A.deepEqual(r.bad, []); A.equal(fs.readFileSync(path.join(r.dest, 'Documents/mw test/ü/a.txt'), 'utf8'), 'hello'); await sh.run('/usr/bin/hdiutil', ['detach', '-force', target]); return { size, files: r.files, img: !!img };
  });
  for (const fmt of ['APFS', 'ExFAT']) await step(`put files back from ${fmt}`, async () => {
    const vol = `MWPUT${fmt.toUpperCase()}`, img = path.join(kit, vol); let m = await sh.run('/usr/bin/hdiutil', ['create', '-size', '3g', '-fs', fmt, '-volname', vol, '-type', 'SPARSE', img]); A.equal(m.code, 0, m.err); m = await sh.run('/usr/bin/hdiutil', ['attach', img + '.sparseimage']); A.equal(m.code, 0, m.err);
    const d = `${HOME}/Documents/mw put`, lib2 = `${HOME}/Pictures/MW Test.photoslibrary`, w = (p, t) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t); };
    try {
      w(`${d}/gone/ü/a.txt`, 'hello'); w(`${d}/changed.txt`, 'old'); w(`${d}/kept.txt`, 'kept'); w(`${d}/one.txt`, 'one'); w(`${d}/locked.txt`, 'locked'); w(`${lib2}/db`, 'old photos'); w(`${d}/tag.txt`, 'tag'); await sh.run('/usr/bin/xattr', ['-w', 'mw.test', 'yes', `${d}/tag.txt`]); await sh.run('/usr/bin/chflags', ['uchg', `${d}/locked.txt`]);
      target = `/Volumes/${vol}`; await H['bench:target'](); const b = await H['bench:backup'](); A.deepEqual(b.bad, [], JSON.stringify(b));
      await sh.run('/usr/bin/chflags', ['nouchg', `${d}/locked.txt`]); for (const x of ['gone', 'one.txt', 'locked.txt', 'tag.txt']) fs.rmSync(`${d}/${x}`, { recursive: true }); w(`${d}/changed.txt`, 'changed since'); w(`${lib2}/db`, 'new library');
      const L = await H['bench:backups'](); A.ok(L.some((x) => x.dir === b.dest), JSON.stringify(L)); const look = await H['bench:putLook'](b.dest), doc = look.find((x) => x.name === 'Documents'); A.deepEqual([doc.fresh, doc.other], [4, 1], JSON.stringify(look)); A.deepEqual(look.find((x) => x.name === 'Pictures').beside, ['MW Test (from backup).photoslibrary']);
      const r = await H['bench:putBack'](b.dest, look.filter((x) => x.pieces).map((x) => x.name)); A.deepEqual(r.bad, [], JSON.stringify(r)); const t = (p) => fs.readFileSync(p, 'utf8');
      A.deepEqual([t(`${d}/gone/ü/a.txt`), t(`${d}/one.txt`), t(`${d}/locked.txt`), t(`${d}/changed.txt`), t(`${lib2}/db`), t(`${HOME}/Pictures/MW Test (from backup).photoslibrary/db`)], ['hello', 'one', 'locked', 'changed since', 'new library', 'old photos']); A.equal(await sh.text('/usr/bin/xattr', ['-p', 'mw.test', `${d}/tag.txt`]), 'yes');
      A.ok((await H['bench:putLook'](b.dest)).every((x) => !x.pieces)); A.deepEqual(fs.readdirSync(d).filter((n) => n.startsWith('.mw-part')), []); return r;
    } catch (e) { throw new Error(`${e.message}\n${await sh.text('/bin/ls', ['-lARO@', `${HOME}/Pictures`, `${target}/`, d])}`); } finally { await sh.run('/usr/bin/chflags', ['-R', 'nouchg', d]); for (const p of [d, lib2, `${HOME}/Pictures/MW Test (from backup).photoslibrary`]) fs.rmSync(p, { recursive: true, force: true }); await sh.run('/usr/bin/hdiutil', ['detach', '-force', `/Volumes/${vol}`]); }
  });
  await step('disk space, whole Mac', async () => {
    const r = await disk.scan('/'), d = H1(await health.check(['Free space'])), top = disk.view('/', 2, (p) => lib.trashBlock(p, HOME)); A.ok(r.size > 5e9, JSON.stringify(r)); A.ok(r.size < (d.size - d.free) * 1.1, `counted ${r.size}, macOS says ${d.size - d.free}`); A.ok(!top.children.some((c) => /^(Volumes|dev|\.nofollow|\.resolve)$/.test(c.name)));
    A.ok(top.children.find((c) => c.name === 'Users')); A.ok(top.children.every((c) => c.small || c.lock)); return { ...r, used: d.size - d.free, top: top.children.slice(0, 8).map((c) => `${c.name} ${(c.size / 1e9).toFixed(1)}`) };
  });
  await step('disk space matches du', async () => { const p = '/Applications', r = await disk.scan(p), du = parseInt((await sh.run('/usr/bin/du', ['-skx', p], { timeout: 300000 })).out, 10) * 1024; A.ok(Math.abs(r.size - du) < du * 0.02, `${r.size} against ${du}`); return { size: r.size, du }; });
  await step('cache viewer', async () => { const r = await cache.scan([], () => {}); return { sources: r.sources.map((s) => s.name), items: r.items.length }; });
  if (process.env.MW_DMG) await step('self-update', async () => {
    const at = path.join(kit, 'Mac Workbench.app'); fs.mkdirSync(at); const b = fs.readFileSync(process.env.MW_DMG), sha256 = require('crypto').createHash('sha256').update(b).digest('hex'), f = async () => new Response(b);
    await A.rejects(update.install({ url: 'https://x/', sha256: 'a'.repeat(64) }, at, { fetcher: f }), /checksum/); await update.install({ url: 'https://x/', sha256 }, at, { fetcher: f }); A.ok(fs.existsSync(path.join(at, 'Contents/MacOS/Mac Workbench'))); return 'swapped in';
  });
}
async function downloads() {
  const TOOLS = require('../app/data/tools.json'), APPS = require('../app/data/apps.json');
  await apps.pool([...TOOLS.map((t) => ['tool', t.name, t.name]), ...APPS.map((a) => ['app', a.name, a.id])], 4, ([kind, name, id]) => step(`${kind} ${name}`, async () => {
    if (kind === 'tool') { const [r] = await require0(id); if (r.page) return `${r.error}: ${r.page}`; A.ok(r.ok, r.error); const t = (await H['bench:tools']()).find((x) => x.name === id); A.ok(t.files.length); return t.files[0]; }
    const L = await casks.catalog({ fetcher: fetch, dir: path.join(kit, 'Data') }), arm = await health.isArm(), c = casks.resolve(L.find((x) => x.token === id), lib.caskTag(await sh.text('/usr/bin/sw_vers', ['-productVersion']), arm ? 'arm64' : 'x64')); A.ok(c, 'not offered for this Mac');
    const f = path.join(kit, 'dl-' + id); await casks.download(c, f, { fetcher: fetch }); let r; try { r = await casks.withFile(c, f, async (x) => (x.app ? `${x.name} by ${x.team}` : 'installer package')); } catch (e) { const b = Buffer.alloc(16), h = await fsp.open(f); await h.read(b, 0, 16, 0); await h.close(); e.cause = `${e.cause || ''} [${(await fsp.stat(f)).size} bytes, ${await casks.kindOf(f)}, ${b.toString('hex')}]`; throw e; } fs.unlinkSync(f); return `${c.version} ${r}`;
  }));
  await step('saved copies', async () => { const [r] = await H['bench:appsSave'](['keka']); A.ok(r.ok, r.error); const s = await H['bench:driveState'](); return s; });
}
let lane = Promise.resolve(); const require0 = (id) => { const p = lane.then(() => H['bench:toolsGet']([id])); lane = p.catch(() => {}); return p; }; // the app allows one download job at a time
(only ? basics().then(downloads) : process.argv[2] === 'downloads' ? downloads() : basics()).then(() => { console.log(failed ? `${failed} FAILED` : 'ALL PASSED'); process.exit(failed ? 1 : 0); });
