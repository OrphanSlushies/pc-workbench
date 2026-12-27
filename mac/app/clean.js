// Mac Workbench — junk files and the Trash. Nothing outside these lists is ever deleted here.
const fs = require('./diskfs'), fsp = fs.promises, os = require('os'), path = require('path');
const { run, osa, finder, denied } = require('./sh');

const HOME = os.homedir(), LIB = path.join(HOME, 'Library'), CACHES = path.join(LIB, 'Caches');
const DAY = 864e5;
const dirs = (p) => { try { return fs.readdirSync(p, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name); } catch { return []; } };

function targets() {
  const chromium = (rel) => { const c = path.join(CACHES, rel), s = path.join(LIB, 'Application Support', rel); return [...dirs(c).filter((n) => /^(Default|Profile \d+|Guest Profile)$/.test(n)).flatMap((p) => [path.join(c, p, 'Cache'), path.join(c, p, 'Code Cache')]), ...dirs(s).filter((n) => /^(Default|Profile \d+|Guest Profile)$/.test(n)).map((p) => path.join(s, p, 'GPUCache')), ...['GrShaderCache', 'ShaderCache', 'GraphiteDawnCache'].map((x) => path.join(s, x))]; };
  const BROWSERS = [['Google Chrome', 'Google/Chrome', 'Google Chrome'], ['Microsoft Edge', 'Microsoft Edge', 'Microsoft Edge'], ['Brave', 'BraveSoftware/Brave-Browser', 'Brave Browser']];
  const own = new Set(['Google', 'Microsoft Edge', 'BraveSoftware', 'Firefox', 'Homebrew', 'CloudKit', 'GeoServices', 'FamilyCircle', 'mac-workbench', 'Mac Workbench']);
  const ff = path.join(CACHES, 'Firefox/Profiles');
  return [
    ...BROWSERS.map(([name, rel, app]) => ({ id: 'br-' + app, name: `${name} cache`, desc: 'Cached web pages and images. History, passwords and sign-ins are kept.', on: true, app, dirs: chromium(rel) })),
    { id: 'br-Firefox', name: 'Firefox cache', desc: 'Cached web pages and images. History, passwords and sign-ins are kept.', on: true, app: 'Firefox', dirs: dirs(ff).flatMap((p) => [path.join(ff, p, 'cache2'), path.join(ff, p, 'startupCache')]) },
    { id: 'caches', name: 'App caches', desc: 'Files apps can download or make again. Only ones not used for a day. Apple\'s own are left alone.', on: true, old: DAY, dirs: dirs(CACHES).filter((n) => !own.has(n) && !/^(com\.apple\.|group\.)/i.test(n)).map((n) => path.join(CACHES, n)) },
    { id: 'temp', name: 'Temporary files', desc: 'Your temporary folder. Only files older than 3 days.', on: true, old: 3 * DAY, dirs: [os.tmpdir()] },
    { id: 'logs', name: 'App log files', desc: 'Only logs older than a week.', on: true, old: 7 * DAY, dirs: dirs(path.join(LIB, 'Logs')).filter((n) => n !== 'DiagnosticReports').map((n) => path.join(LIB, 'Logs', n)) },
    { id: 'brew', name: 'Homebrew downloads', desc: 'Installers Homebrew has already used.', on: true, dirs: [path.join(CACHES, 'Homebrew/downloads')] },
    { id: 'ipsw', name: 'iPhone and iPad update files', desc: 'Old software downloads. Backups are not touched.', on: true, dirs: ['iPhone', 'iPad', 'iPod'].map((x) => path.join(LIB, 'iTunes', `${x} Software Updates`)) },
    { id: 'xcode', name: 'Xcode build files', desc: 'Xcode makes them again, so the next build is slower.', on: false, app: 'Xcode', dirs: [path.join(LIB, 'Developer/Xcode/DerivedData')] },
    { id: 'crash', name: 'Crash reports', desc: 'Off by default: look into crashes first, because these files show the cause.', on: false, dirs: [path.join(LIB, 'Logs/DiagnosticReports')] },
  ];
}
const procs = async () => (await run('/bin/ps', ['-axco', 'command'])).out.split('\n').map((s) => s.trim());

// Walks real folders only. Links are never followed, so nothing outside the folder can be reached.
async function walk(root, old, onFile) {
  const limit = old ? Date.now() - old : Infinity, stack = [root], seen = [];
  try { if (!(await fsp.lstat(root)).isDirectory()) return seen; } catch { return seen; }
  while (stack.length) {
    const d = stack.pop(); let ents; try { ents = await fsp.readdir(d, { withFileTypes: true }); } catch { continue; }
    if (d !== root) seen.push(d);
    for (const e of ents) { const p = path.join(d, e.name); if (e.isDirectory()) stack.push(p); else if (e.isFile()) { try { const s = await fsp.lstat(p); if (Math.max(s.mtimeMs, s.atimeMs || 0) < limit) await onFile(p, s.blocks * 512); } catch { /* gone */ } } }
  }
  return seen;
}
async function scan() {
  const open = await procs();
  return Promise.all(targets().map(async (t) => { let size = 0, files = 0; for (const d of t.dirs) await walk(d, t.old, (_p, s) => { size += s; files++; }); return { id: t.id, name: t.name, desc: t.desc, on: t.on, size, files, running: !!(t.app && open.includes(t.app)), present: files > 0 }; })).then((L) => L.filter((x) => x.present || x.id === 'caches' || x.id === 'temp'));
}
async function clean(ids, say = () => {}) {
  const open = await procs(), out = [];
  for (const t of targets().filter((x) => ids.includes(x.id))) {
    say({ name: t.name });
    if (t.app && open.includes(t.app)) { out.push({ id: t.id, freed: 0, skipped: 0, note: `Close ${t.app} first` }); continue; }
    let freed = 0, skipped = 0;
    for (const d of t.dirs) { const L = await walk(d, t.old, async (p, s) => { try { await fsp.unlink(p); freed += s; } catch { skipped++; } }); if (!t.old) for (const x of L.reverse()) await fsp.rmdir(x).catch(() => {}); }
    out.push({ id: t.id, freed, skipped });
  }
  return out;
}

/* Trash */
const TRASH = path.join(HOME, '.Trash');
async function trashQuery() {
  let names; try { names = (await fsp.readdir(TRASH)).filter((n) => n !== '.DS_Store'); } catch { return { hidden: true, items: null, size: null }; }
  const r = names.length ? await run('/usr/bin/du', ['-sk', TRASH], { timeout: 60000 }) : null;
  return { items: names.length, size: r ? (parseInt(r.out, 10) || 0) * 1024 : 0 };
}
async function trashEmpty() {
  const before = await trashQuery();
  await finder(15000);
  const r = await osa(['with timeout of 600 seconds', 'tell application "Finder"', 'set n to count items of trash', 'if n > 0 then', 'set w to warns before emptying of trash', 'set warns before emptying of trash to false', 'try', 'empty trash', 'end try', 'set warns before emptying of trash to w', 'end if', 'return n', 'end tell', 'end timeout'], { timeout: 610000 });
  // Finder won't start: delete what's in the Trash directly, when macOS lets this app see it
  if (r.code !== 0 && !denied(r.err) && before.items !== null) for (const n of await fsp.readdir(TRASH)) await fsp.rm(path.join(TRASH, n), { recursive: true, force: true }).catch(() => {});
  else if (r.code !== 0) throw new Error(denied(r.err) ? 'Allow Mac Workbench to control Finder under Privacy & Security > Automation, then try again.' : "Finder couldn't empty the Trash.", { cause: r.err });
  const after = await trashQuery();
  if (after.items) throw new Error(`${after.items} item${after.items === 1 ? " couldn't" : "s couldn't"} be deleted. Something in the Trash is still in use.`);
  return { items: Number(r.out.trim()) || before.items || 0, freed: before.size };
}
module.exports = { targets, scan, clean, trashQuery, trashEmpty, procs, walk };
