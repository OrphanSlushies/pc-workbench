// Mac Workbench — updates itself from its own GitHub releases (tags "mac-v1.2.3"), checked against the release's checksum.
const fsp = require('./diskfs').promises, os = require('os'), path = require('path');
const { cmpVer } = require('./lib');
const casks = require('./casks');
const { run } = require('./sh');
const { spawn } = require('child_process');

const REPO = 'OrphanSlushies/pc-workbench';
const API = `https://api.github.com/repos/${REPO}/releases?per_page=100`;
const dmg = (v) => `Mac-Workbench-v${v}.dmg`;
// The Windows app has its own releases in the same place, so only "mac-v" tags count here
// Betas are pre-releases, and only for copies that asked for them.
function pick(releases, current, beta = false) {
  return releases.filter((r) => !r.draft && (beta || !r.prerelease)).map((r) => ({ v: (String(r.tag_name).match(/^mac-v(\d+\.\d+\.\d+)$/) || [])[1], notes: String(r.body || '') })).filter((x) => x.v && cmpVer(x.v, current) > 0).sort((a, b) => cmpVer(b.v, a.v))[0] || null;
}
async function latest(fetcher, current, beta) {
  const r = await fetcher(API, { headers: { accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(12000) }); if (!r.ok) throw new Error(`GitHub answered HTTP ${r.status}.`);
  const n = pick(await r.json(), current, beta); if (!n) return null;
  const base = `https://github.com/${REPO}/releases/download/mac-v${n.v}/`, j = await fetcher(base + 'mac-update.json', { signal: AbortSignal.timeout(12000) }); if (!j.ok) throw new Error('The new version is still being published. Try again in a few minutes.');
  const m = await j.json(); if (m.version !== n.v || !/^[0-9a-f]{64}$/.test(m.sha256 || '')) throw new Error("The new version's checksum is missing, so it wasn't downloaded.");
  return { version: n.v, notes: n.notes.split('**New here?**')[0].trim(), url: base + dmg(n.v), sha256: m.sha256 };
}
/* The version an update replaces is kept in the app's own folder, so there's a way back. Not named .app, so macOS never lists or opens it. */
const spot = (kept) => ({ app: path.join(kept, 'app'), version: path.join(kept, 'version.txt') });
async function previous(kept, current) {
  const s = spot(kept), v = (await fsp.readFile(s.version, 'utf8').catch(() => '')).trim();
  return /^\d+\.\d+\.\d+$/.test(v) && cmpVer(v, current) < 0 && (await fsp.stat(path.join(s.app, 'Contents/MacOS')).catch(() => null)) ? v : '';
}
async function goBack(kept, current, appPath) {
  const v = await previous(kept, current), s = spot(kept); if (!v) throw new Error('There is no earlier version to go back to.');
  if ((await run('/usr/bin/codesign', ['--verify', '--deep', '--strict', s.app], { timeout: 180000 })).code !== 0) throw new Error("The earlier version is damaged, so nothing was changed.");
  await casks.putApp(s.app, appPath); return v;
}
// Runs on its own after an update. If the new version closes without ever opening its window, the kept one is put back.
const WATCH = `i=0; gone=0
while [ $i -lt 900 ]; do
  /bin/sleep 1; i=$((i+1)); [ -d "$MW_APP" ] || exit 0
  [ "$(/bin/cat "$MW_MARK" 2>/dev/null)" = "$MW_NEW" ] && exit 0
  if /bin/ps -axo command= | /usr/bin/awk 'index($0, ENVIRON["MW_APP"] "/Contents/MacOS/") == 1 { f = 1 } END { exit !f }'; then gone=0; else gone=$((gone+1)); fi
  [ $gone -ge $MW_WAIT ] && break
done
[ $gone -ge $MW_WAIT ] || exit 0
next="$MW_APP.mw-new"; bad="$MW_APP.mw-old"; /bin/rm -rf "$next" "$bad"
/usr/bin/ditto "$MW_KEPT" "$next" || { /bin/rm -rf "$next"; exit 1; }
/bin/mv "$MW_APP" "$bad" || { /bin/rm -rf "$next"; exit 1; }
/bin/mv "$next" "$MW_APP" || { /bin/mv "$bad" "$MW_APP"; exit 1; }
/bin/rm -rf "$bad"; printf %s "$MW_NEW" > "$MW_FAILED"; /usr/bin/open "$MW_APP"
`;
const marks = (data) => ({ opened: path.join(data, 'opened.txt'), failed: path.join(data, 'update-failed.txt') });
async function watch(data, kept, appPath, version, wait = 30) {
  const m = marks(data); for (const f of [m.opened, m.failed]) await fsp.rm(f, { force: true });
  const p = spawn('/bin/sh', ['-c', WATCH], { detached: true, stdio: 'ignore', cwd: '/', env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: os.homedir(), MW_APP: appPath, MW_KEPT: spot(kept).app, MW_NEW: version, MW_MARK: m.opened, MW_FAILED: m.failed, MW_WAIT: String(wait) } });
  p.on('error', () => {}); p.unref(); return p;
}
async function install(rel, appPath, { fetcher, say = () => {}, kept, from: current }) {
  const work = await fsp.mkdtemp(path.join(os.tmpdir(), 'mac-workbench-up-')), file = path.join(work, 'update.dmg'), at = path.join(work, 'open');
  try {
    await casks.download({ url: rel.url, sha256: rel.sha256, specs: {} }, file, { fetcher, say });
    await fsp.mkdir(at); if ((await run('/usr/bin/hdiutil', ['attach', '-nobrowse', '-readonly', '-noautoopen', '-mountpoint', at, file], { timeout: 180000 })).code !== 0) throw new Error("The update wouldn't open.");
    try { const from = path.join(at, 'Mac Workbench.app'); if ((await run('/usr/bin/codesign', ['--verify', '--deep', '--strict', from], { timeout: 180000 })).code !== 0) throw new Error('The update is damaged, so it wasn\'t installed.'); await casks.putApp(from, appPath, kept && spot(kept).app); if (kept) await fsp.writeFile(spot(kept).version, current).catch(() => {}); } finally { await run('/usr/bin/hdiutil', ['detach', '-force', at]); }
  } finally { await fsp.rm(work, { recursive: true, force: true }).catch(() => {}); }
}
module.exports = { pick, latest, install, previous, goBack, watch, marks, WATCH, dmg, API };
