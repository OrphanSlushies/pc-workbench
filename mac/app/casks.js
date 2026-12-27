// Mac Workbench — finds, downloads and installs Mac apps using Homebrew's public list of official download addresses.
// Homebrew itself isn't needed or installed. Every app must be signed and accepted by macOS before it is used.
const fs = require('./diskfs'), fsp = fs.promises, path = require('path'), crypto = require('crypto'), os = require('os');
const { run, plistFile, must, shStr } = require('./sh');
const { arr, cmpVer } = require('./lib');

const LIST = 'https://formulae.brew.sh/api/cask.json';
const MAX_AGE = 12 * 3600e3;

function slim(c) {
  const pick = (kind) => arr(c.artifacts).filter((a) => a[kind]).map((a) => ({ from: a[kind][0], to: path.basename(String(a.target || a[kind][0])) })).filter((a) => typeof a.from === 'string');
  return { token: c.token, name: arr(c.name)[0] || c.token, desc: c.desc || '', homepage: c.homepage || '', version: c.version, url: c.url, sha256: c.sha256, specs: c.url_specs || {}, nested: (c.container && c.container.nested) || '', apps: pick('app'), pkgs: pick('pkg'), on: c.supported_platforms || null, off: !!(c.disabled || c.deprecated), alt: c.variations || {} };
}
// the version of a listing that fits one kind of Mac, or null when it doesn't run there
function resolve(c, tag) {
  if (!c || (c.on && tag && !c.on.includes(tag))) return null;
  const v = (tag && c.alt[tag]) || {}, x = v.artifacts ? slim({ ...c, ...v, name: [c.name] }) : null;
  return { ...c, url: v.url || c.url, sha256: v.sha256 || c.sha256, version: v.version || c.version, specs: v.url_specs || c.specs, ...(x ? { apps: x.apps, pkgs: x.pkgs } : {}), alt: {} };
}

async function catalog({ fetcher, dir, force }) {
  const f = path.join(dir, 'casks.json');
  let old = null; try { old = JSON.parse(await fsp.readFile(f, 'utf8')); } catch { /* first time */ }
  if (old && old.v === 1 && !force && Date.now() - old.at < MAX_AGE) return old.list;
  try {
    const r = await fetcher(LIST, { signal: AbortSignal.timeout(90000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const list = (await r.json()).filter((c) => arr(c.artifacts).some((a) => a.app || a.pkg)).map(slim);
    await fsp.mkdir(dir, { recursive: true }); await fsp.writeFile(f, JSON.stringify({ v: 1, at: Date.now(), list })).catch(() => {});
    return list;
  } catch (e) { if (old && old.v === 1) return old.list; throw new Error("Couldn't reach the app list. Check the internet connection and try again."); }
}

// Is b newer than a? "162.0" against "162.0.2" is left alone, because some apps only report part of their version.
function newer(have, want) {
  const a = String(have || '').trim(), b = String(want || '').split(',')[0].trim();
  if (!/^\d+(\.\d+)*$/.test(a) || !/^\d+(\.\d+)*$/.test(b)) return false;
  if (b.startsWith(a + '.')) return false;
  return cmpVer(b, a) > 0;
}
// The one listing for an installed app. Betas and look-alikes that share a file name are never guessed at.
function findFor(list, app) {
  const file = path.basename(app.path).toLowerCase();
  let L = list.filter((c) => !c.off && !c.token.includes('@') && c.apps.some((a) => a.to.toLowerCase() === file));
  if (L.length > 1) { const slug = file.replace(/\.app$/, '').replace(/[^a-z0-9]+/g, '-'); L = L.filter((c) => c.token === slug); }
  return L.length === 1 ? L[0] : null;
}
function updatesFor(list, apps, tag) {
  const out = [];
  for (const a of apps) {
    if (a.store || a.apple) continue;
    const c = resolve(findFor(list, a), tag);
    if (c && newer(a.version, c.version)) out.push({ id: c.token, key: a.key, name: a.name, path: a.path, version: a.version, available: c.version.split(',')[0] });
  }
  return out;
}

/* downloading */
const hashFile = (file) => new Promise((res, rej) => { const h = crypto.createHash('sha256'); fs.createReadStream(file).on('data', (d) => h.update(d)).on('error', rej).on('end', () => res(h.digest('hex'))); });
async function download(c, file, { fetcher, say = () => {} }) {
  if (!/^https:\/\//i.test(c.url)) throw new Error('Its download address isn\'t secure, so it was skipped.');
  const headers = { 'user-agent': 'MacWorkbench/1.0' }; if (c.specs.referer) headers.referer = c.specs.referer;
  if (c.specs.user_agent) headers['user-agent'] = /^:/.test(c.specs.user_agent) ? 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' : c.specs.user_agent;
  const r = await fetcher(c.url, { headers });
  // a few makers' sites only let web browsers in
  if (r.status === 403 && /text\/html/i.test(r.headers.get('content-type') || '')) throw Object.assign(new Error('Its website only allows downloads in a web browser'), { page: c.homepage || c.url });
  if (!r.ok || !r.body) throw new Error(`Download failed (HTTP ${r.status}).`);
  const total = Number(r.headers.get('content-length')) || 0, h = crypto.createHash('sha256'), fd = await fsp.open(file, 'w');
  let got = 0, last = 0;
  try { for await (const x of r.body) { const b = Buffer.from(x); await fd.write(b); h.update(b); got += b.length; if (Date.now() - last > 400) { last = Date.now(); say(`Downloading ${(got / 1e6).toFixed(0)}${total ? ` of ${(total / 1e6).toFixed(0)}` : ''} MB`); } } } finally { await fd.close(); }
  const sum = h.digest('hex');
  if (/^[0-9a-f]{64}$/i.test(c.sha256 || '') && sum !== c.sha256.toLowerCase()) { await fsp.rm(file, { force: true }); throw new Error("The download didn't match its checksum, so it was deleted."); }
  return sum;
}

/* opening what was downloaded: dmg, zip, tar or pkg, told apart by their first and last bytes */
async function kindOf(file) {
  const fh = await fsp.open(file); try {
    const { size } = await fh.stat(), a = Buffer.alloc(512), z = Buffer.alloc(512); await fh.read(a, 0, 512, 0); await fh.read(z, 0, 512, Math.max(0, size - 512));
    if (z.toString('latin1', 0, 4) === 'koly') return 'dmg';
    if (a.toString('latin1', 0, 4) === 'xar!') return 'pkg'; if (a.toString('latin1', 0, 2) === 'PK') return 'zip';
    if ((a[0] === 0x1f && a[1] === 0x8b) || a.toString('latin1', 0, 3) === 'BZh' || a.toString('latin1', 1, 5) === '7zXZ' || a.toString('latin1', 257, 262) === 'ustar') return 'tar';
    return z.includes('PK\x05\x06') ? 'zip+' : 'dmg'; // zip+ has something in front of the zip, as Steam's does
  } finally { await fh.close(); }
}
async function open(file, work, c, fn) {
  const kind = await kindOf(file);
  if (kind === 'pkg') return fn(null, file);
  const d = path.join(work, 'x' + Math.random().toString(36).slice(2, 8)); await fsp.mkdir(d);
  if (kind === 'dmg') {
    const r = await run('/usr/bin/hdiutil', ['attach', '-nobrowse', '-readonly', '-noautoopen', '-mountpoint', d, file], { timeout: 180000, input: 'Y\n' });
    if (r.code !== 0) throw new Error("The disk image wouldn't open.", { cause: r.err });
    try { return await fn(d); } finally { const e = await run('/usr/bin/hdiutil', ['detach', d]); if (e.code !== 0) await run('/usr/bin/hdiutil', ['detach', '-force', d]); }
  }
  const r = kind === 'zip+' ? await run('/usr/bin/unzip', ['-q', file, '-d', d], { timeout: 300000 }) : kind === 'zip' ? await run('/usr/bin/ditto', ['-x', '-k', file, d], { timeout: 300000 }) : await run('/usr/bin/tar', ['-xf', file, '-C', d], { timeout: 300000 });
  if (r.code !== 0 && !(kind === 'zip+' && r.code === 1)) throw new Error("The download wouldn't unpack.", { cause: r.err });
  if (c.nested) { const n = path.join(d, c.nested); if (fs.existsSync(n)) return open(n, work, { ...c, nested: '' }, fn); }
  return fn(d);
}

/* who made it, and whether macOS accepts it */
async function signer(p) { const r = await run('/usr/bin/codesign', ['-dv', '--verbose=2', p]); const m = (r.out + r.err).match(/^TeamIdentifier=(\S+)$/m); return m && m[1] !== 'not' ? m[1] : ''; }
async function checkApp(p) {
  // not --strict: Chrome and others carry harmless Finder marks that it rejects
  const v = await run('/usr/bin/codesign', ['--verify', '--deep', p], { timeout: 180000 }); if (v.code !== 0) throw new Error("Its signature is missing or damaged, so it wasn't installed.", { cause: v.err });
  const s = await run('/usr/sbin/spctl', ['--assess', '--type', 'execute', p], { timeout: 180000 }); if (s.code !== 0) throw new Error("macOS doesn't accept this app, so it wasn't installed.");
  const team = await signer(p); if (!team) throw new Error("It isn't signed by a known developer, so it wasn't installed.");
  return team;
}
async function checkPkg(p) { const r = await run('/usr/sbin/pkgutil', ['--check-signature', p]); if (r.code !== 0 || !/Developer ID Installer|signed by a certificate trusted|notarized/i.test(r.out)) throw new Error("The installer isn't signed by a known developer, so it wasn't run."); }

// Calls fn with a checked app, or a checked installer package. Everything temporary is removed afterward.
async function withFile(c, file, fn) {
  const work = await fsp.mkdtemp(path.join(os.tmpdir(), 'mac-workbench-'));
  try {
    return await open(file, work, c, async (dir, pkg) => {
      const inside = (n) => { const p = path.resolve(dir, n); if (!p.startsWith(path.resolve(dir) + path.sep)) throw new Error('Unexpected file name.'); return p; };
      if (c.apps.length && dir) { const p = inside(c.apps[0].from); if (!fs.existsSync(p)) throw new Error("The download didn't have the app in it."); return fn({ app: p, name: c.apps[0].to, team: await checkApp(p) }); }
      if (c.pkgs.length) { const p = pkg || inside(c.pkgs[0].from); if (!fs.existsSync(p)) throw new Error("The download didn't have the installer in it."); await checkPkg(p); return fn({ pkg: p }); }
      throw new Error('The download was a kind this app can\'t install.');
    });
  } finally { await fsp.rm(work, { recursive: true, force: true }).catch(() => {}); }
}
// Copies next to the old one first, then swaps, so a failed copy never leaves a broken app
// keep: a place for the version it replaces, so the app can go back to it
async function putApp(from, to, keep) {
  const next = `${to}.mw-new`, prev = `${to}.mw-old`;
  for (const x of [next, prev]) await fsp.rm(x, { recursive: true, force: true });
  await fsp.mkdir(path.dirname(to), { recursive: true });
  const r = await run('/usr/bin/ditto', [from, next], { timeout: 600000 });
  if (r.code !== 0) { await fsp.rm(next, { recursive: true, force: true }).catch(() => {}); throw new Error(/no space/i.test(r.err) ? 'Not enough room.' : "The app couldn't be copied. Check that this account is an administrator."); }
  let had = false;
  try { await fsp.rename(to, prev); had = true; } catch (e) { if (e.code !== 'ENOENT') { await fsp.rm(next, { recursive: true, force: true }).catch(() => {}); throw new Error('macOS blocked the change. Turn on Mac Workbench under Privacy & Security > App Management, then try again.'); } }
  try { await fsp.rename(next, to); } catch (e) { if (had) await fsp.rename(prev, to); throw e; }
  if (keep && had) {
    try { await fsp.rm(keep, { recursive: true, force: true }); await fsp.mkdir(path.dirname(keep), { recursive: true }); await fsp.rename(prev, keep); }
    catch { if ((await run('/usr/bin/ditto', [prev, keep], { timeout: 600000 })).code !== 0) await fsp.rm(keep, { recursive: true, force: true }).catch(() => {}); } // on another drive, so it's copied
  }
  await fsp.rm(prev, { recursive: true, force: true }).catch(() => {});
}
// 1.1.2 and older couldn't delete the old copy after an update, and the next update of that app then failed. Old copies are only
// deleted when the app itself is in place, so a swap that was cut short can still be put right by hand.
async function sweep(folders) {
  let gone = 0;
  for (const d of new Set(folders)) for (const n of await fsp.readdir(d).catch(() => [])) {
    if (!/\.app\.mw-old$/.test(n) || !(await fsp.access(path.join(d, n.slice(0, -7))).then(() => true, () => false))) continue;
    await fsp.rm(path.join(d, n), { recursive: true, force: true }).then(() => gone++, () => {});
  }
  return gone;
}
const appsDir = async () => { try { await fsp.access('/Applications', fs.constants.W_OK); return '/Applications'; } catch { return path.join(os.homedir(), 'Applications'); } };
async function installFile(c, file) {
  return withFile(c, file, async (x) => {
    if (x.pkg) { await must(`/usr/sbin/installer -pkg ${shStr(x.pkg)} -target /`, `install ${c.name}`); return { ok: true }; }
    const to = path.join(await appsDir(), x.name);
    if (fs.existsSync(to)) return { ok: true, already: true };
    await putApp(x.app, to); return { ok: true };
  });
}
// Replaces one installed app, only with a newer one from the same developer
async function updateFile(c, file, target) {
  return withFile(c, file, async (x) => {
    if (!x.app) throw new Error('This app updates through its own installer. Open it and check for updates there.');
    const was = await signer(target); if (was && was !== x.team) throw new Error("The new version is signed by a different developer, so it wasn't installed.");
    const [a, b] = await Promise.all([plistFile(path.join(target, 'Contents/Info.plist')), plistFile(path.join(x.app, 'Contents/Info.plist'))]);
    if (a.CFBundleIdentifier !== b.CFBundleIdentifier) throw new Error('The download is a different app, so it wasn\'t installed.');
    if (cmpVer(b.CFBundleShortVersionString, a.CFBundleShortVersionString) < 0) throw new Error('The download is older than what\'s installed.');
    await putApp(x.app, target); return { ok: true, version: b.CFBundleShortVersionString };
  });
}

module.exports = { LIST, slim, resolve, catalog, newer, findFor, updatesFor, hashFile, download, kindOf, signer, checkApp, withFile, putApp, sweep, installFile, updateFile };
