// Mac Workbench — ties the parts together: health, repairs, backup, tools, new Mac setup and what's saved on the drive.
const fs = require('./diskfs'), fsp = fs.promises, os = require('os'), path = require('path');
const { run, text } = require('./sh');
const { arr, cleanLine, caskTag, parseInstallers, cmpVer } = require('./lib');
const health = require('./health'), casks = require('./casks'), apps = require('./apps'), fixes = require('./fixes'), hw = require('./hwtest'), job = require('./job');

const HOME = os.homedir();
const pb = require('./putback'), PERSONAL = pb.FOLDERS;
const safeName = (n) => String(n).replace(/[^\w\- ]/g, '').trim();
const pad = (n) => String(n).padStart(2, '0');
const stamp = (d = new Date()) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;

async function measure(dir) {
  let size = 0, files = 0, cloud = 0; const stack = [dir];
  while (stack.length) {
    const d = stack.pop(); let ents; try { ents = await fsp.readdir(d, { withFileTypes: true }); } catch (e) { if (d === dir) throw e; continue; }
    for (const e of ents) { const p = path.join(d, e.name); if (e.isDirectory()) stack.push(p); else if (e.isFile() && !e.name.startsWith('._') && e.name !== '.DS_Store') { files++; try { const s = await fsp.lstat(p); size += s.size; if (s.size > 4096 && s.blocks === 0) cloud++; } catch { /* unreadable */ } } }
  }
  return { size, files, cloud };
}

function register(ctx) {
  const { handle, send, shell, dialog, fetcher, kit, version, getWin, prefs = { get: () => ({}), set: () => {} } } = ctx;
  const TOOLS = require('./data/tools.json'), APPS = require('./data/apps.json');
  const dir = (n) => path.join(kit, n), ensure = async (n) => { await fsp.mkdir(dir(n), { recursive: true }); return dir(n); };
  const jobs = {}; // one job at a time per lane: 'pc' changes this Mac, 'drive' downloads into the app's folder
  const once = (name, fn, lane = 'pc', also) => async (...a) => { const busy = jobs[lane] || (also && jobs[also]); if (busy) throw new Error(`Wait for "${busy}" to finish first.`); jobs[lane] = name; try { return await fn(...a); } finally { jobs[lane] = null; } };
  const say = (ch) => (l) => { const x = cleanLine(l); if (x) send(ch, x); };
  const os_ = (() => { let p; return () => (p = p || (async () => { const [v, arm] = await Promise.all([text('/usr/bin/sw_vers', ['-productVersion']), health.isArm()]); return { version: v, arm, tag: caskTag(v, arm ? 'arm64' : 'x64') }; })()); })();
  const catalog = (force) => casks.catalog({ fetcher, dir: dir('Data'), force });
  const listing = async (token) => { const [L, o] = await Promise.all([catalog(), os_()]); const c = L.find((x) => x.token === token); if (!c || c.off) throw new Error('It is no longer offered for download.'); const r = casks.resolve(c, o.tag); if (!r) throw new Error('It doesn\'t support this version of macOS.'); return r; };

  /* before and after, kept per Mac in the Data folder */
  let last = null, memo = null;
  const pcName = () => safeName(os.hostname().replace(/\.local$/, '')) || 'Mac', jobFile = () => path.join(kit, 'Data', 'Macs', `${pcName()}.json`);
  const loadJob = async () => { if (!memo) { try { memo = JSON.parse(await fsp.readFile(jobFile(), 'utf8')); } catch { memo = null; } } if (!memo || !Array.isArray(memo.log) || Date.now() - memo.at > 30 * 864e5) memo = { at: Date.now(), before: null, log: [] }; return memo; };
  const saveJob = async () => { try { await fsp.mkdir(path.dirname(jobFile()), { recursive: true }); await fsp.writeFile(jobFile(), JSON.stringify(memo)); } catch { /* read-only */ } };
  const jobView = async () => { const j = await loadJob(); return { at: j.at, log: j.log, tests: j.tests || {}, rows: j.before && last ? job.compare(j.before, job.snapshot(last)) : [] }; };
  const note = async (ch, args, res) => { let t = ''; try { t = job.actionText(ch, args, res); } catch { /* not worth failing over */ } if (ch === 'bench:repair' && res && res.ok && !res.steps) t = `Ran "${(fixes.REPAIRS.find((r) => r.id === args[0]) || { name: args[0] }).name}"`; if (!t) return; const j = await loadJob(); j.log.push({ at: Date.now(), text: t }); if (j.log.length > 300) j.log.shift(); await saveJob(); };
  const view = async (h) => ({ findings: health.findings(h), tables: health.healthTables(h), unread: h.unread, pc: h.pc, raw: h, job: await jobView() });
  handle('bench:pc', () => pcName());
  handle('bench:job', jobView);
  handle('bench:hwGet', async () => (await loadJob()).tests || {});
  handle('bench:hwSet', async (id, ok, t) => { const r = hw.result(id, ok, t), j = await loadJob(); j.tests = { ...j.tests, [id]: r }; await saveJob(); return j.tests; });
  handle('bench:battery', async () => hw.battery(await health.battery()));
  handle('bench:jobNew', async () => { memo = { at: Date.now(), before: last ? job.snapshot(last) : null, log: [] }; await saveJob(); return jobView(); });
  handle('bench:health', async () => { last = await health.check(null, say('bench:progress')); const j = await loadJob(); if (!j.before) { j.before = job.snapshot(last); await saveJob(); } return view(last); });
  handle('bench:recheck', async (parts) => {
    if (!last) throw new Error('Run the health check first.');
    const want = arr(parts).filter((p) => Object.hasOwn(health.PARTS, p)), h = await health.check(want.length ? want : ['Internet', 'DNS']), keep = { ...last }; for (const p of want) delete keep[p];
    last = { ...keep, ...h, unread: [...last.unread.filter((x) => !want.includes(x)), ...h.unread] }; return view(last);
  });
  handle('bench:report', async () => {
    if (!last) throw new Error('Run the health check first.');
    const file = path.join(await ensure('Reports'), `${pcName()}-${stamp()}.html`); await fsp.writeFile(file, health.reportHtml(last, version, await jobView(), hw.TESTS));
    const e = await shell.openPath(file); if (e) throw new Error(e); return file;
  });

  /* repairs */
  handle('bench:repairs', async () => { const { arm } = await os_(); return fixes.REPAIRS.filter((r) => !r.arm || arm); });
  handle('bench:repair', once('Repair', async (id) => fixes.repair(id, (await os_()).arm, say('bench:progress'))));

  /* backup: the signed-in person's own folders. macOS keeps everyone else's private. */
  const user = os.userInfo().username; let target = null;
  const folders = async () => { const out = []; for (const n of PERSONAL) if (await apps.exists(path.join(HOME, n))) out.push(path.join(HOME, n)); return out; };
  handle('bench:user', async () => ({ name: user, others: (await fsp.readdir('/Users')).filter((n) => !/^(\.|Shared$|Guest$)/.test(n) && n !== path.basename(HOME)) }));
  handle('bench:target', async () => {
    const r = await dialog.showOpenDialog(getWin(), { title: 'Where should the copy go? Pick another drive.', defaultPath: '/Volumes', properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    if ((await fsp.stat(r.filePaths[0])).dev === (await fsp.stat(HOME)).dev) throw new Error('Pick a different drive. A copy on the Mac\'s own drive is lost if it is erased.');
    target = r.filePaths[0]; let free = null; try { const s = await fsp.statfs(target); free = Number(s.bavail) * Number(s.bsize); } catch { /* unknown */ } return { dir: target, free };
  });
  const measureAll = async () => { const t = { size: 0, files: 0, cloud: 0, blocked: [] }; for (const f of await folders()) { try { const m = await measure(f); t.size += m.size; t.files += m.files; t.cloud += m.cloud; } catch { t.blocked.push(path.basename(f)); } } return t; };
  handle('bench:measure', measureAll);
  handle('bench:backup', once('Backup', async () => {
    if (!target) throw new Error('Pick where the copy goes first.');
    const need = await measureAll(); if (need.blocked.length) throw new Error(`macOS blocked ${need.blocked.join(', ')}. Allow Mac Workbench under Privacy & Security > Files and Folders, then try again.`);
    const s = await fsp.statfs(target); if (need.size >= Number(s.bavail) * Number(s.bsize)) throw new Error('Not enough room on that drive.');
    const list = await folders(), dest = path.join(target, `Mac-Backup-${pcName()}-${safeName(user)}-${stamp()}`), bad = [], why = []; await fsp.mkdir(dest); await fsp.writeFile(path.join(dest, pb.INFO), JSON.stringify({ v: 1, user, pc: pcName(), at: Date.now() }));
    for (let k = 0; k < list.length; k++) {
      const name = path.basename(list[k]); send('bench:copy', { index: k, total: list.length, name });
      const r = await run('/usr/bin/ditto', [list[k], path.join(dest, name)], { timeout: 0 }); const errs = r.err.split('\n').filter((l) => /^ditto:/.test(l) && !/\.DS_Store|\.localized/.test(l));
      if (r.code !== 0 || errs.length) { await pb.fill(list[k], path.join(dest, name)); const a = await measure(list[k]).catch(() => null), b = await measure(path.join(dest, name)).catch(() => null); if (!a || !b || b.files < a.files || b.size < a.size) { bad.push(name); why.push(...errs.slice(0, 3)); } }
    }
    const got = await measure(dest).catch(() => ({ size: 0, files: 0 })); return { user, dest, bad, why: why.slice(0, 6), files: got.files, size: got.size };
  }));
  /* putting a backup back, into the signed-in person's own folders */
  let packs = [];
  handle('bench:backups', async (pick) => {
    if (!pick) return (packs = await pb.findAll());
    const r = await dialog.showOpenDialog(getWin(), { title: 'Pick the backup folder. Its name starts with Mac-Backup.', defaultPath: '/Volumes', properties: ['openDirectory'] });
    if (r.canceled || !r.filePaths[0]) return packs;
    const L = await pb.findIn(r.filePaths[0]); if (!L.length) throw new Error("That isn't a backup made with Mac Workbench.");
    return (packs = [...L, ...packs.filter((x) => !L.some((y) => y.dir === x.dir))]);
  });
  const putPlan = async (from, names) => {
    const b = packs.find((x) => x.dir === from); if (!b) throw new Error('Pick the backup again.'); const out = [];
    for (const name of b.items.filter((x) => !names || names.includes(x))) { try { await fsp.readdir(path.join(HOME, name)); } catch (e) { if (e.code !== 'ENOENT') throw new Error(`macOS blocked ${name}. Allow Mac Workbench under Privacy & Security > Files and Folders, then try again.`, { cause: e }); } out.push({ name, from: path.join(from, name), to: path.join(HOME, name), ...(await pb.compare(path.join(from, name), path.join(HOME, name))) }); }
    return out;
  };
  handle('bench:putLook', async (from) => (await putPlan(from)).map(({ todo, ...x }) => ({ ...x, pieces: todo.length })));
  handle('bench:putBack', once('Putting files back', async (from, names) => {
    const plan = await putPlan(from, arr(names)), bad = [], why = [], other = [], beside = []; let files = 0, size = 0, same = 0, differ = 0; if (!plan.length) throw new Error('Tick at least one folder.');
    const need = plan.reduce((n, x) => n + x.size, 0), s = await fsp.statfs(HOME); if (need + 1e9 > Number(s.bavail) * Number(s.bsize)) throw new Error(`Not enough room on this Mac. It needs ${(need / 1e9).toFixed(1)} GB, plus 1 GB to spare.`);
    for (let k = 0; k < plan.length; k++) {
      const x = plan[k], tell = (d) => send('bench:copy', { index: k, total: plan.length, name: x.name, part: x.size ? d / x.size : 0 }); tell(0);
      why.push(...(await pb.copy(x.todo, { step: tell }))); const now = await pb.compare(x.from, x.to);
      files += x.fresh - now.fresh; size += x.size - now.size; same += x.same; differ += x.other; other.push(...x.names); beside.push(...x.beside); if (now.todo.length || now.unread) bad.push(x.name);
    }
    return { user, files, size, bad, why: why.slice(0, 6), same, other: differ, names: other.slice(0, 5), beside };
  }));
  handle('bench:reveal', (p) => { if (target && path.dirname(String(p)) === target) shell.openPath(p); return true; });

  /* tools, kept in the app's own folder and opened from there */
  const toolDir = (t) => path.join(dir('Tools'), safeName(t.name));
  const toolState = async (t) => { try { const j = JSON.parse(await fsp.readFile(path.join(toolDir(t), '.workbench.json'), 'utf8')), f = path.join(toolDir(t), path.basename(j.file)); return (await apps.exists(f)) ? { ...j, path: f } : null; } catch { return null; } };
  handle('bench:tools', async () => Promise.all(TOOLS.map(async (t) => { const s = await toolState(t); return { name: t.name, group: t.group, use: t.use, kind: t.kind || 'portable', files: s ? [path.basename(s.path)] : [] }; })));
  handle('bench:toolOpen', async (name) => { const t = TOOLS.find((x) => x.name === name), s = t && (await toolState(t)); if (!s) throw new Error('Download it first.'); const e = await shell.openPath(s.path); if (e) throw new Error(e); return true; });
  async function getTool(t, line = (l) => send('bench:progress', `${t.name}: ${l}`)) {
    const final = toolDir(t), tmp = final + '.new', old = final + '.old';
    try {
      await ensure('Tools'); for (const x of [tmp, old]) await fsp.rm(x, { recursive: true, force: true }); await fsp.mkdir(tmp, { recursive: true });
      const c = await listing(t.token), dl = path.join(tmp, 'download'); await casks.download(c, dl, { fetcher, say: line }); line('Checking its signature…');
      const file = await casks.withFile(c, dl, async (x) => { const from = x.app || x.pkg, name = x.app ? x.name : `${safeName(t.name)}.pkg`; const r = await run('/usr/bin/ditto', [from, path.join(tmp, name)], { timeout: 600000 }); if (r.code !== 0) throw new Error("It couldn't be copied. Check there's enough room."); return name; });
      await fsp.rm(dl, { force: true }); await fsp.writeFile(path.join(tmp, '.workbench.json'), JSON.stringify({ version: c.version, at: Date.now(), file }));
      if (await apps.running(path.join(final, file))) throw new Error('Close the tool first, then try again.');
      let had = false; try { await fsp.rename(final, old); had = true; } catch (e) { if (e.code !== 'ENOENT') throw e; }
      try { await fsp.rename(tmp, final); } catch (e) { if (had) await fsp.rename(old, final); throw e; }
      await fsp.rm(old, { recursive: true, force: true }).catch(() => {}); return { name: t.name, ok: true };
    } catch (e) { await fsp.rm(tmp, { recursive: true, force: true }).catch(() => {}); return { name: t.name, ok: false, error: e.message, page: e.page }; }
  }
  handle('bench:toolsGet', once('Tool download', async (names) => { const out = []; for (const t of TOOLS.filter((x) => names.includes(x.name))) out.push(await getTool(t)); return out; }, 'drive'));
  const mine = async () => { try { return (await fsp.readdir(dir('My Apps'))).filter((f) => /\.(app|dmg|pkg|command)$/i.test(f)); } catch { return []; } };
  handle('bench:mine', mine);
  handle('bench:mineOpen', async (n) => { if (!(await mine()).includes(n)) throw new Error('That file is gone.'); const e = await shell.openPath(path.join(dir('My Apps'), n)); if (e) throw new Error(e); return true; });
  handle('bench:folder', async (n) => { if (!['My Apps', 'Reports', 'Tools', 'Installers'].includes(n)) throw new Error('Unknown folder'); await shell.openPath(await ensure(n)); return true; });

  /* macOS installers, straight from Apple */
  const haveInstallers = async () => { const out = []; for (const n of (await fsp.readdir('/Applications')).filter((x) => /^Install macOS .+\.app$/.test(x))) out.push({ name: n.replace(/\.app$/, ''), path: path.join('/Applications', n) }); return out; };
  handle('bench:macosList', async () => {
    const r = await run('/usr/sbin/softwareupdate', ['--list-full-installers'], { timeout: 120000 }), best = new Map();
    for (const x of parseInstallers(r.out)) { const o = best.get(x.title); if (!o || cmpVer(x.version, o.version) > 0) best.set(x.title, x); }
    return { list: [...best.values()], have: await haveInstallers() };
  });
  handle('bench:macosGet', once('macOS download', async (v) => {
    if (!/^\d+(\.\d+)*$/.test(v)) throw new Error('Unknown version');
    const s = await fsp.statfs('/'); if (Number(s.bavail) * Number(s.bsize) < 40e9) throw new Error('Needs about 40 GB free on this Mac.');
    const r = await run('/usr/sbin/softwareupdate', ['--fetch-full-installer', '--full-installer-version', v], { timeout: 0, onLine: say('bench:macos') });
    if (r.code !== 0) throw new Error("Apple's download didn't finish. Try again, or get it from the App Store."); return haveInstallers();
  }));

  /* new Mac setup: downloads from each maker, or uses copies saved in the Installers folder */
  const appDir = (a) => path.join(dir('Installers'), safeName(a.id));
  const saved = async (a) => { try { return JSON.parse(await fsp.readFile(path.join(appDir(a), 'saved.json'), 'utf8')); } catch { return null; } };
  const savedFor = (s, arm) => s && s.files.find((f) => f.cpu === 'both' || f.cpu === (arm ? 'arm' : 'intel'));
  handle('bench:apps', async () => Promise.all(APPS.map(async (a) => { const s = await saved(a); return { ...a, saved: s ? { version: s.version, size: s.files.reduce((n, f) => n + f.size, 0) } : null }; })));
  async function saveApp(a, line) { // one copy for both processors when the maker offers one, otherwise one of each
    const final = appDir(a), tmp = final + '.new', old = final + '.old';
    try {
      for (const x of [tmp, old]) await fsp.rm(x, { recursive: true, force: true }); await fsp.mkdir(tmp, { recursive: true });
      const [L, o] = await Promise.all([catalog(), os_()]), c = L.find((x) => x.token === a.id); if (!c) throw new Error('It is no longer offered for download.');
      const base = o.tag.replace(/^arm64_/, ''), arm = casks.resolve(c, `arm64_${base}`), intel = casks.resolve(c, base), same = arm && intel && arm.url === intel.url, files = [];
      if (!arm && !intel) throw new Error('It doesn\'t support this version of macOS.');
      for (const [cpu, x] of same ? [['both', arm]] : [['arm', arm], ['intel', intel]]) { if (!x) continue; const f = path.join(tmp, cpu), sha256 = await casks.download(x, f, { fetcher, say: line }); files.push({ cpu, sha256, size: (await fsp.stat(f)).size, cask: { ...x, sha256 } }); }
      await fsp.writeFile(path.join(tmp, 'saved.json'), JSON.stringify({ version: c.version, at: Date.now(), files }));
      let had = false; try { await fsp.rename(final, old); had = true; } catch (e) { if (e.code !== 'ENOENT') throw e; }
      try { await fsp.rename(tmp, final); } catch (e) { if (had) await fsp.rename(old, final); throw e; }
      await fsp.rm(old, { recursive: true, force: true }).catch(() => {}); return { id: a.id, name: a.name, ok: true };
    } catch (e) { await fsp.rm(tmp, { recursive: true, force: true }).catch(() => {}); return { id: a.id, name: a.name, ok: false, error: e.message }; }
  }
  const work = async (fn) => { const d = await fsp.mkdtemp(path.join(os.tmpdir(), 'mac-workbench-dl-')); try { return await fn(path.join(d, 'download')); } finally { await fsp.rm(d, { recursive: true, force: true }).catch(() => {}); } };
  async function installApp(a, line) {
    let err;
    try { const c = await listing(a.id); return await work(async (f) => { await casks.download(c, f, { fetcher, say: line }); line('Checking and installing…'); return casks.installFile(c, f); }); } catch (e) { err = e; }
    if (/Cancelled/.test(err.message)) throw err;
    const s = savedFor(await saved(a), (await os_()).arm); if (!s) throw err;
    line('Installing the saved copy…'); const f = path.join(appDir(a), s.cpu);
    if ((await casks.hashFile(f)) !== s.sha256) throw new Error('The saved copy is damaged. Save it again while online.');
    return { ...(await casks.installFile(s.cask, f)), offline: true };
  }
  const each = (ch, fn) => async (ids) => { const L = APPS.filter((a) => ids.includes(a.id)), out = []; for (let k = 0; k < L.length; k++) { const a = L[k], line = (l) => send(ch, { index: k, total: L.length, name: a.name, line: l }); line('Starting…'); try { out.push({ id: a.id, name: a.name, ...(await fn(a, line)) }); } catch (e) { out.push({ id: a.id, name: a.name, ok: false, error: e.message }); } } return out; };
  handle('bench:install', once('App install', each('bench:install', installApp), 'pc', 'drive'));
  handle('bench:appsSave', once('Saving installers', each('bench:install', saveApp), 'drive'));

  /* updates for apps already installed */
  handle('au:list', async () => { const [L, o, mineApps] = await Promise.all([catalog(true), os_(), apps.list()]); return { apps: casks.updatesFor(L, mineApps, o.tag), store: mineApps.filter((a) => a.store).length }; });
  handle('au:upgrade', once('App updates', async (paths) => {
    const [L, o, all] = await Promise.all([catalog(), os_(), apps.list()]), U = casks.updatesFor(L, all, o.tag).filter((u) => paths.includes(u.path)), out = [];
    for (let k = 0; k < U.length; k++) {
      const u = U[k], line = (l) => send('au:progress', { path: u.path, index: k, total: U.length, line: l }); line('Starting…');
      try {
        const c = await listing(u.id), app = all.find((a) => a.path === u.path);
        await work(async (f) => { await casks.download(c, f, { fetcher, say: line }); line('Closing the app…'); if (!(await apps.quit(app))) throw new Error('Still open. Close it and try again.'); line('Checking and installing…'); await casks.updateFile(c, f, u.path); });
        out.push({ path: u.path, name: u.name, ok: true });
      } catch (e) { out.push({ path: u.path, name: u.name, ok: false, message: e.message }); }
    }
    return out;
  }));

  /* keep everything already saved up to date */
  let stop = false;
  const onDrive = async () => { const L = []; for (const t of TOOLS) { const s = await toolState(t); if (s) L.push({ token: t.token, name: t.name, have: s.version, get: (l) => getTool(t, l) }); } for (const a of APPS) { const s = await saved(a); if (s) L.push({ token: a.id, name: a.name, have: s.version, get: (l) => saveApp(a, l) }); } return L; };
  const updateDrive = once('Updating saved tools and installers', async () => {
    stop = false; const tell = (x) => send('bench:drive', x), L = await onDrive(), list = await catalog(true), o = await os_(), out = { checked: L.length, updated: [], failed: [], unknown: 0, stopped: false };
    const old = L.filter((x) => { const c = casks.resolve(list.find((y) => y.token === x.token), o.tag); if (!c) out.unknown++; return c && c.version !== x.have; });
    for (let k = 0; k < old.length && !stop; k++) { const x = old[k], line = (l) => tell({ phase: 'get', index: k, total: old.length, name: x.name, line: l }); line('Downloading…'); const r = await x.get(line); (r.ok ? out.updated : out.failed).push(r.ok ? x.name : `${x.name} (${r.error})`); }
    out.stopped = stop; if (!stop) prefs.set({ driveAt: Date.now() }); tell({ phase: 'done', ...out }); return out;
  }, 'drive');
  const driveState = async () => { const p = prefs.get(); return { count: (await onDrive()).length, at: p.driveAt || 0, mine: arr(p.myPCs).includes(pcName()), asked: arr(p.askedPCs).includes(pcName()), busy: jobs.drive || '' }; };
  handle('bench:driveState', driveState); handle('bench:driveUpdate', updateDrive); handle('bench:driveStop', () => { stop = true; return true; });
  handle('bench:driveMine', (on) => { const h = pcName(), p = prefs.get(), rest = arr(p.myPCs).filter((x) => x !== h), asked = arr(p.askedPCs).filter((x) => x !== h); prefs.set({ myPCs: on ? [...rest, h] : rest, askedPCs: [...asked, h] }); return !!on; });
  handle('bench:appList', async (lines) => { const L = arr(lines).map((x) => String(x).replace(/[\r\n]+/g, ' ')).filter(Boolean); if (!L.length) throw new Error('No apps were found.'); const file = path.join(await ensure('Reports'), `${pcName()}-apps.txt`); await fsp.writeFile(file, `Apps on ${pcName()}, ${new Date().toLocaleDateString('en-US', { dateStyle: 'long' })}\n\n${L.join('\n')}\n`); return { file, count: L.length }; });
  const autoDrive = async () => { const s = await driveState(); if (s.mine && !s.busy && s.count && Date.now() - s.at > 20 * 3600e3) await updateDrive(); };
  return { note, autoDrive, os: os_, busy: () => Object.values(jobs).find(Boolean) || '' };
}
module.exports = { register, measure };
