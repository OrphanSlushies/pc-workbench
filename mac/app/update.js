// Mac Workbench — updates itself from its own GitHub releases (tags "mac-v1.2.3"), checked against the release's checksum.
const fsp = require('./diskfs').promises, os = require('os'), path = require('path');
const { cmpVer } = require('./lib');
const casks = require('./casks');
const { run } = require('./sh');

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
async function install(rel, appPath, { fetcher, say = () => {} }) {
  const work = await fsp.mkdtemp(path.join(os.tmpdir(), 'mac-workbench-up-')), file = path.join(work, 'update.dmg'), at = path.join(work, 'open');
  try {
    await casks.download({ url: rel.url, sha256: rel.sha256, specs: {} }, file, { fetcher, say });
    await fsp.mkdir(at); if ((await run('/usr/bin/hdiutil', ['attach', '-nobrowse', '-readonly', '-noautoopen', '-mountpoint', at, file], { timeout: 180000 })).code !== 0) throw new Error("The update wouldn't open.");
    try { const from = path.join(at, 'Mac Workbench.app'); if ((await run('/usr/bin/codesign', ['--verify', '--deep', '--strict', from], { timeout: 180000 })).code !== 0) throw new Error('The update is damaged, so it wasn\'t installed.'); await casks.putApp(from, appPath); } finally { await run('/usr/bin/hdiutil', ['detach', '-force', at]); }
  } finally { await fsp.rm(work, { recursive: true, force: true }).catch(() => {}); }
}
module.exports = { pick, latest, install, dmg, API };
