// Mac Workbench — installed apps: listing, sizes, and moving an app and its leftovers to the Trash.
const fs = require('./diskfs'), fsp = fs.promises, os = require('os'), path = require('path');
const { run, osa, finder, plistFile, asStr } = require('./sh');
const { machoArchs, archText, safeToTrash, ownsLeftover, LEFT_ROOTS, APP_ROOTS } = require('./lib');

const HOME = os.homedir();
const exists = async (p) => { try { await fsp.lstat(p); return true; } catch { return false; } };
async function pool(list, n, fn) { let i = 0; const out = []; await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length) { const k = i++; out[k] = await fn(list[k], k); } })); return out; }

async function bundles() {
  const out = [];
  for (const root of APP_ROOTS(HOME)) {
    let ents; try { ents = await fsp.readdir(root, { withFileTypes: true }); } catch { continue; }
    for (const e of ents) {
      const p = path.join(root, e.name);
      if (/\.app$/i.test(e.name) && !e.isSymbolicLink()) out.push(p);
      else if (e.isDirectory() && !(root === '/Applications' && e.name === 'Utilities')) { try { for (const x of await fsp.readdir(p, { withFileTypes: true })) if (/\.app$/i.test(x.name) && x.isDirectory()) out.push(path.join(p, x.name)); } catch { /* unreadable */ } }
    }
  }
  return [...new Set(out)];
}
async function describe(p) {
  try {
    const i = await plistFile(path.join(p, 'Contents/Info.plist')), st = await fsp.stat(p);
    let archs = []; try { const fh = await fsp.open(path.join(p, 'Contents/MacOS', path.basename(String(i.CFBundleExecutable)))), b = Buffer.alloc(512); await fh.read(b, 0, 512, 0); await fh.close(); archs = machoArchs(b); } catch { /* a script, or unreadable */ }
    const id = String(i.CFBundleIdentifier || ''), store = await exists(path.join(p, 'Contents/_MASReceipt/receipt'));
    return { key: p, path: p, id, name: path.basename(p).replace(/\.app$/i, ''), version: String(i.CFBundleShortVersionString || i.CFBundleVersion || ''), arch: archText(archs), store, apple: /^com\.apple\./i.test(id), date: new Date(st.birthtimeMs || st.mtimeMs).toISOString().slice(0, 10), publisher: store ? 'App Store' : (id.split('.')[1] || '').replace(/^./, (c) => c.toUpperCase()), user: p.startsWith(HOME) };
  } catch { return null; }
}
async function list() { return (await pool(await bundles(), 8, describe)).filter((a) => a && a.id !== 'com.orphanslushies.mac-workbench').sort((a, b) => a.name.localeCompare(b.name)); }

async function dirSize(p) { const r = await run('/usr/bin/du', ['-skx', p], { timeout: 120000 }); return (parseInt(r.out.trim().split('\n').pop(), 10) || 0) * 1024; }

async function leftovers(app) {
  const out = [];
  for (const root of LEFT_ROOTS(HOME)) {
    let names; try { names = await fsp.readdir(root); } catch { continue; }
    for (const n of names) { const p = path.join(root, n); if (ownsLeftover(app, n) && safeToTrash(p, HOME)) out.push({ path: p, kind: path.basename(root) === 'Caches' ? 'Cache' : path.basename(root) === 'LaunchAgents' ? 'Startup item' : 'Settings & data' }); }
  }
  return out;
}
async function plan(app) {
  const L = [{ path: app.path, kind: 'App', checked: true }, ...(await leftovers(app)).map((x) => ({ ...x, checked: false }))].filter((x) => safeToTrash(x.path, HOME));
  await pool(L, 4, async (x) => { x.size = await dirSize(x.path); });
  return { key: app.key, name: app.name, publisher: app.publisher, method: app.store ? 'From the App Store' : 'Moves to the Trash', folders: L };
}

const inside = (p) => `^${(p + '/Contents/').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`;
const running = async (p) => (await run('/usr/bin/pgrep', ['-f', inside(p)])).code === 0;
async function quit(app, force) {
  if (!(await running(app.path))) return true;
  if (force) { await run('/usr/bin/pkill', ['-9', '-f', inside(app.path)]); await new Promise((r) => setTimeout(r, 1500)); return !(await running(app.path)); } // only after the user said yes to losing unsaved work
  // a normal Quit, so an app with unsaved work can still ask about it. This way needs no Automation permission.
  await run('/usr/bin/osascript', ['-l', 'JavaScript', '-e', `ObjC.import('AppKit'); const L = $.NSRunningApplication.runningApplicationsWithBundleIdentifier(${JSON.stringify(app.id)}); for (let i = 0; i < L.count; i++) L.objectAtIndex(i).terminate;`], { timeout: 12000 });
  // an app that is still opening only closes once it has finished, which can take a while on a slow Mac
  for (const end = Date.now() + 25000; Date.now() < end;) { if (!(await running(app.path))) return true; await new Promise((r) => setTimeout(r, 700)); }
  return false;
}
// Electron's own way first. Finder can also ask for a password, and has permission to remove other makers' apps.
async function trash(p, shell) {
  try { await shell.trashItem(p); } catch { /* Finder next */ }
  if (!(await exists(p))) return true;
  await finder();
  await osa([`tell application "Finder" to delete (POSIX file ${asStr(p)} as alias)`], { timeout: 120000 });
  return !(await exists(p));
}
async function uninstall(app, paths, { shell, force = false, step = () => {} }) {
  const mine = new Set([app.path, ...(await leftovers(app)).map((x) => x.path)]);
  const L = [...new Set(paths)].filter((p) => mine.has(p) && safeToTrash(p, HOME));
  if (!L.includes(app.path)) L.unshift(app.path);
  if (!safeToTrash(app.path, HOME) || app.apple) return { key: app.key, name: app.name, ok: false, message: 'Part of macOS, so it was left alone', folders: [] };
  step('uninstalling');
  if (!(await quit(app, force))) return { key: app.key, name: app.name, ok: false, open: true, message: 'Still open. Close it and try again.', folders: [] };
  const folders = []; let freed = 0;
  for (const p of L) { if (p !== app.path && !folders[0].ok) break; const size = await dirSize(p); if (p.includes('/LaunchAgents/')) await run('/bin/launchctl', ['bootout', `gui/${process.getuid()}`, p]); const ok = await trash(p, shell); folders.push({ path: p, ok, error: ok ? null : 'macOS blocked it' }); if (ok) freed += size; }
  const ok = !!(folders[0] && folders[0].ok);
  return { key: app.key, name: app.name, ok, freed, folders, message: ok ? 'Moved to the Trash' : 'macOS blocked it. Turn on Mac Workbench under Privacy & Security > App Management, then try again.' };
}

// the app's own icon, from the file its Info.plist names
async function icon(p) {
  const res = path.join(p, 'Contents/Resources'), i = await plistFile(path.join(p, 'Contents/Info.plist')); let n = String(i.CFBundleIconFile || i.CFBundleIconName || 'AppIcon'); if (!/\.icns$/i.test(n)) n += '.icns';
  const out = path.join(os.tmpdir(), `mac-workbench-icon-${process.pid}-${Math.random().toString(36).slice(2)}.png`);
  try { await run('/usr/bin/sips', ['-s', 'format', 'png', '-z', '64', '64', path.join(res, path.basename(n)), '--out', out], { timeout: 15000 }); return 'data:image/png;base64,' + (await fsp.readFile(out)).toString('base64'); } catch { return null; } finally { await fsp.rm(out, { force: true }).catch(() => {}); }
}

module.exports = { icon, list, describe, dirSize, plan, uninstall, running, quit, trash, exists, pool, leftovers };
