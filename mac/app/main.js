// Mac Workbench — main process: the window, settings and the bridge to everything that touches the Mac.
const { app, BrowserWindow, ipcMain, shell, protocol, dialog, net, Menu, systemPreferences } = require('electron');
const path = require('path'), fs = require('./diskfs'), fsp = fs.promises, os = require('os');
const cache = require('./cache'), disk = require('./disk'), health = require('./health'), bench = require('./bench'), apps = require('./apps'), clean = require('./clean'), startup = require('./startup'), update = require('./update'), casks = require('./casks'), lib = require('./lib');
const { run, must, shStr } = require('./sh');

const NAME = 'Mac Workbench';
const BUNDLE = path.resolve(process.execPath, '../../..');
// On a USB drive everything stays on that drive. Otherwise it goes in the usual Library folder.
function kitDir() {
  if (process.env.MW_KIT) return process.env.MW_KIT;
  if (!app.isPackaged) return path.join(__dirname, '..', 'kit');
  if (BUNDLE.startsWith('/Volumes/')) { const d = path.join(path.dirname(BUNDLE), `${NAME} Data`); try { fs.mkdirSync(path.join(d, 'Data'), { recursive: true }); const t = path.join(d, '.write-test'); fs.writeFileSync(t, ''); fs.unlinkSync(t); return d; } catch { /* the disk image, or a locked drive */ } }
  return path.join(app.getPath('appData'), NAME);
}
const KIT = kitDir();
fs.mkdirSync(path.join(KIT, 'Data'), { recursive: true });
app.setPath('userData', path.join(KIT, 'Data'));

let win = null, changing = 0, api = null;
const send = (ch, p) => { if (win && !win.isDestroyed()) win.webContents.send(ch, p); };
const settingsFile = path.join(KIT, 'Data', 'settings.json');
const load = () => { try { return JSON.parse(fs.readFileSync(settingsFile, 'utf8')); } catch { return {}; } };
const patch = (o) => { try { fs.writeFileSync(settingsFile, JSON.stringify({ ...load(), ...o }, null, 2)); } catch { /* read-only drive */ } };
const fetcher = (u, o) => net.fetch(u, o);

// while one of these is running, the app won't restart for an update
const CHANGES = /^(su:install|au:upgrade|apps:uninstall|junk:clean|startup:set|trash:empty|cache:(delete|clear|save)|disk:trash|bench:(repair|backup|putBack|target|toolsGet|install|appsSave|driveUpdate|macosGet|toolOpen|mineOpen))$/;
const handle = (ch, fn) => ipcMain.handle(ch, async (e, ...args) => {
  if (!win || e.sender !== win.webContents) return { ok: false, error: 'Not allowed' };
  const work = CHANGES.test(ch); if (work) changing++;
  try { const data = await fn(...args); if (api && work) api.note(ch, args, data).catch(() => {}); return { ok: true, data }; } catch (x) { return { ok: false, error: String((x && x.message) || x) }; } finally { if (work) changing--; }
});

async function fullAccess() { try { const f = await fsp.open(path.join(os.homedir(), 'Library/Application Support/com.apple.TCC/TCC.db'), 'r'); await f.close(); return true; } catch { return false; } }
handle('sys:info', async () => ({ version: app.getVersion(), full: await fullAccess(), user: (await run('/usr/bin/id', ['-F'])).out.trim().split(' ')[0], kit: KIT, arm: (await api.os()).arm }));
handle('open:external', (url) => { if (/^(https:\/\/|x-apple\.systempreferences:)/i.test(url)) shell.openExternal(url); return true; });

/* macOS updates. Ones that restart the Mac need the owner's own password, so Apple's window does those. */
handle('su:list', async () => { const r = await run('/usr/sbin/softwareupdate', ['-l'], { timeout: 240000 }), t = r.out + r.err; if (r.code !== 0 || !/software/i.test(t)) throw new Error("Couldn't reach Apple's update service. Check the internet connection."); const mine = lib.major((await api.os()).version); return { updates: lib.parseUpdates(t).map((u) => ({ ...u, upgrade: !!u.major && lib.major(u.version) > mine })) }; });
handle('su:install', async (ids) => { if (!ids.length || ids.some((x) => typeof x !== 'string' || x.startsWith('-'))) throw new Error('Nothing picked'); send('su:progress', 'Downloading and installing. This can take a while.'); const out = await must(`/usr/sbin/softwareupdate --install --agree-to-license ${ids.map(shStr).join(' ')} 2>&1`, 'install updates', { timeout: 3600000 }); if (/No such update|No updates are available/i.test(out)) throw new Error('Apple no longer offers that update. Check again.'); return { ok: true }; });

let list = [];
handle('apps:list', async () => (list = await apps.list()));
handle('apps:sizes', async () => { await apps.pool(list, 3, async (a) => { a.size = await apps.dirSize(a.path); send('apps:size', { key: a.key, size: a.size }); }); return true; });
handle('apps:icon', async (key) => { const a = list.find((x) => x.key === key); if (!a) return null; return apps.icon(a.path); });
handle('apps:plan', async (keys) => { const out = []; for (const a of list.filter((x) => keys.includes(x.key))) out.push(await apps.plan(a)); return out; });
handle('apps:uninstall', async (items) => { const out = []; for (let k = 0; k < items.length; k++) { const a = list.find((x) => x.key === items[k].key); if (!a) continue; const step = (stage, x) => send('apps:progress', { key: a.key, name: a.name, index: k, total: items.length, stage, ...x }); const r = await apps.uninstall(a, items[k].folders || [], { shell, force: items[k].force === true, step }); step('done', { ok: r.ok }); out.push(r); if (r.ok) list = list.filter((x) => x !== a); } return out; });

handle('junk:scan', () => clean.scan());
handle('junk:clean', (ids) => clean.clean(ids, (p) => send('junk:progress', p)));
handle('trash:query', () => clean.trashQuery());
handle('trash:empty', () => clean.trashEmpty());
let starts = [];
handle('startup:list', async (login) => { const r = await startup.list(!!login); starts = r.items; return r; });
handle('startup:set', (it, on) => startup.set(it, !!on, starts));
handle('mic:ask', async () => systemPreferences.askForMediaAccess('microphone'));

/* cache viewer: hkc://f/<id> serves one item from the last scan, never a path */
protocol.registerSchemesAsPrivileged([{ scheme: 'hkc', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
function cacheProtocol() {
  protocol.handle('hkc', async (req) => {
    try {
      const id = new URL(req.url).pathname.replace(/^\/+/, ''), m = /bytes=(\d*)-(\d*)/.exec(req.headers.get('range') || '');
      const r = m ? await cache.readRange(id, m[1] ? +m[1] : 0, m[2] ? +m[2] : null) : await cache.read(id); if (!r) return new Response('Not found', { status: 404 });
      return new Response(r.buf, { status: m ? 206 : 200, headers: { 'Content-Type': r.mime, 'Accept-Ranges': 'bytes', 'Content-Length': String(r.buf.length), ...(m ? { 'Content-Range': `bytes ${r.start}-${r.end}/${r.total}` } : {}) } });
    } catch (e) { return new Response(String(e.message || e), { status: 500 }); }
  });
}
const procs = async () => new Set(await clean.procs().catch(() => []));
const cacheDirs = () => lib.arr(load().cacheDirs).filter((d) => typeof d === 'string');
handle('cache:scan', async () => { const r = await cache.scan(cacheDirs(), (p) => send('cache:progress', p)), P = await procs(); r.sources.forEach((s) => (s.running = !!(s.proc && P.has(s.proc)))); return r; });
handle('cache:save', async (ids, pickDir) => { let dir = load().cacheSaveDir || cache.defaultSaveDir(); if (pickDir) { const r = await dialog.showOpenDialog(win, { title: 'Save cache files to…', defaultPath: dir, properties: ['openDirectory', 'createDirectory'] }); if (r.canceled || !r.filePaths[0]) return null; dir = r.filePaths[0]; patch({ cacheSaveDir: dir }); } const res = await cache.save(ids, dir); if (res.saved) shell.openPath(dir); return res; });
handle('cache:delete', async (ids) => cache.remove(ids, await procs()));
handle('cache:clear', async (id) => { const s = cache.source(id); if (!s || s.custom) throw new Error('Unknown cache'); if (!/\/(Cache_Data|cache2\/entries)$/.test(s.dir)) throw new Error('Not a cache folder'); if (s.proc && (await procs()).has(s.proc)) throw new Error(`Close ${s.name} first, then try again.`); let freed = 0, skipped = 0; await clean.walk(s.dir, 0, async (p, n) => { try { await fsp.unlink(p); freed += n; } catch { skipped++; } }); return { freed, skipped }; });
handle('cache:reveal', (id) => { const p = cache.itemPath(id); if (p) shell.showItemInFolder(p); return !!p; });
handle('cache:openDir', (id) => { const s = cache.source(id); if (s) shell.openPath(s.dir); return !!s; });
handle('cache:addDir', async () => { const r = await dialog.showOpenDialog(win, { title: 'Add a folder to look through', properties: ['openDirectory'] }); if (r.canceled || !r.filePaths[0]) return null; patch({ cacheDirs: [...new Set([...cacheDirs(), r.filePaths[0]])] }); return r.filePaths[0]; });
handle('cache:removeDir', (d) => { patch({ cacheDirs: cacheDirs().filter((x) => x !== d) }); return true; });

/* disk space: only items from the last scan can be shown in Finder or moved to the Trash */
const blocked = (p) => lib.trashBlock(p, os.homedir());
handle('disk:drives', async () => { const L = (await health.check(['Free space']))['Free space']; if (!lib.arr(L).length) throw new Error("Couldn't read the drives. Use Scan a folder."); return L.map((v) => ({ name: v.id, path: v.main ? '/' : v.mount, size: v.size, free: v.free })); });
handle('disk:pick', async () => { const r = await dialog.showOpenDialog(win, { title: 'Scan a folder', properties: ['openDirectory'] }); return r.canceled ? null : r.filePaths[0] || null; });
handle('disk:scan', (p) => { if (typeof p !== 'string' || !p.startsWith('/')) throw new Error('Pick a drive or folder to scan.'); return disk.scan(p, (x) => send('disk:progress', x)); });
handle('disk:cancel', () => disk.cancel());
handle('disk:view', (p) => disk.view(p, 3, blocked));
handle('disk:kinds', () => disk.kinds());
handle('disk:state', () => disk.state());
handle('disk:reveal', (p) => { if (!disk.item(p)) return false; shell.showItemInFolder(p); return true; });
handle('disk:trash', async (p) => {
  const it = disk.item(p); if (!it) throw new Error('Scan again first. That item has changed.'); if (!disk.state().ended) throw new Error('Wait for the scan to finish, or stop it.');
  const why = blocked(p); if (why) throw new Error(why);
  if ((await fsp.realpath(path.dirname(p)).catch(() => '')) !== path.dirname(p)) throw new Error('Scan again first. That folder has moved.');
  try { await shell.trashItem(p); } catch { throw new Error("macOS didn't allow it. The item may be in use, or need an administrator."); }
  disk.forget(p); return { size: it.size };
});

/* self-update. It looks by itself, but only installs when someone presses Update now. */
const DATA = path.join(KIT, 'Data'), KEPT = path.join(DATA, 'Previous');
const autoOn = () => load().autoUpdate !== false, betaOn = () => load().beta === true;
let found = null, offered = '', updating = false;
// A version this copy went back from is only offered again when someone presses Check now
async function checkUpdate(asked) {
  const r = await update.latest(fetcher, app.getVersion(), betaOn()); if (updating) return { found: false };
  found = r; if (!r) return { found: false };
  if (asked || (r.version !== offered && r.version !== load().skipVersion)) { offered = r.version; send('update:available', r); }
  return { found: true, ...r };
}
function canSwap() {
  if (!app.isPackaged) throw new Error('Only the finished app can update itself.');
  if (updating) throw new Error('It is already updating.');
  if (changing || api.busy()) throw new Error('Something is still running. Update once it has finished, because the app has to restart.');
  if (BUNDLE.includes('/AppTranslocation/')) throw new Error('Move Mac Workbench to the Applications folder first, then try again.');
}
async function installUpdate() {
  if (!found) throw new Error('Check for updates first.'); canSwap(); updating = true;
  try {
    const rel = found; await update.install(rel, BUNDLE, { fetcher, say: (l) => send('update:progress', l), kept: KEPT, from: app.getVersion() });
    if (await update.previous(KEPT, rel.version)) await update.watch(DATA, KEPT, BUNDLE, rel.version).catch(() => {});
    app.relaunch(); app.exit(0);
  } finally { updating = false; }
}
async function goBack() {
  canSwap(); updating = true;
  // autoTried stops 1.1.3 and older, which update by themselves, from going straight back to this version
  try { await update.goBack(KEPT, app.getVersion(), BUNDLE); patch({ skipVersion: app.getVersion(), autoTried: app.getVersion() }); app.relaunch(); app.exit(0); } finally { updating = false; }
}
handle('update:check', () => checkUpdate(true)); handle('update:install', installUpdate);
handle('update:previous', () => update.previous(KEPT, app.getVersion())); handle('update:goBack', goBack);
// the page is up, so this version works
handle('update:opened', async () => {
  const m = update.marks(DATA); await fsp.writeFile(m.opened, app.getVersion()).catch(() => {});
  const bad = (await fsp.readFile(m.failed, 'utf8').catch(() => '')).trim(); await fsp.rm(m.failed, { force: true }).catch(() => {});
  if (/^\d+\.\d+\.\d+$/.test(bad) && bad !== app.getVersion()) { patch({ skipVersion: bad, autoTried: bad }); send('update:back', { version: bad, now: app.getVersion() }); }
  return true;
});
handle('update:auto', (on) => { if (typeof on === 'boolean') patch({ autoUpdate: on }); return autoOn(); });
handle('update:beta', (on) => { if (typeof on === 'boolean') { patch({ beta: on }); found = null; } return betaOn(); });
handle('kit:open', () => shell.openPath(KIT));
async function startUp() {
  if (app.isPackaged) await casks.sweep([path.dirname(BUNDLE), '/Applications', path.join(os.homedir(), 'Applications')]).catch(() => {});
  if (!(await update.previous(KEPT, app.getVersion()))) await fsp.rm(KEPT, { recursive: true, force: true }).catch(() => {}); // left over after going back
  const look = async () => { if (autoOn() && win) await checkUpdate(false).catch(() => { /* offline, or GitHub is busy: next time */ }); };
  setInterval(look, 10 * 60e3); await look(); // GitHub allows 60 of these an hour from one address
  await api.autoDrive().catch(() => {});
}

function createWindow() {
  win = new BrowserWindow({ width: 1280, height: 840, minWidth: 760, minHeight: 560, title: NAME, backgroundColor: '#0b1020', titleBarStyle: 'hidden', trafficLightPosition: { x: 16, y: 13 }, show: false, webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false } });
  // only what the app's own page uses: the microphone test, full screen and copying text. Never the camera.
  const ok = (p, d) => p === 'fullscreen' || p === 'clipboard-sanitized-write' || (p === 'media' && !(d && [].concat(d.mediaTypes || d.mediaType || []).includes('video')));
  win.webContents.session.setPermissionRequestHandler((_c, p, cb, d) => cb(ok(p, d))); win.webContents.session.setPermissionCheckHandler((_c, p, _o, d) => ok(p, d));
  win.once('ready-to-show', () => win.show()); win.on('closed', () => { win = null; });
  win.webContents.once('did-finish-load', () => { if (!process.env.MW_SHOT) setTimeout(() => startUp().catch(() => {}), 2000); });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
}
const menu = () => Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: NAME, submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }] }, { role: 'editMenu' }, { label: 'View', submenu: [{ role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }] }, { role: 'windowMenu' }]));

if (!app.requestSingleInstanceLock()) app.quit();
else {
  api = bench.register({ handle, send, shell, dialog, fetcher, kit: KIT, version: app.getVersion(), getWin: () => win, prefs: { get: load, set: patch } });
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(() => { menu(); cacheProtocol(); createWindow(); if (process.env.MW_SHOT && !app.isPackaged) require(process.env.MW_SHOT)({ app, win }); });
}
