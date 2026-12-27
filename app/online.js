// PC Workbench — looks for a newer version on GitHub and downloads it, checked against the release's checksum.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { cmpVer } = require('./lib');

const REPO = 'OrphanSlushies/pc-workbench';
// the newest release's own file. Unlike GitHub's API, it has no hourly limit, so the app can look often.
const LATEST = `https://github.com/${REPO}/releases/latest/download/update.json`;
// Betas are pre-releases, which GitHub never counts as the latest. The release "beta" always holds the newest one's file.
const BETA = `https://github.com/${REPO}/releases/download/beta/update.json`;
const ASSETS = `https://github.com/${REPO}/releases/download/`;

const small = (v) => `pc-workbench-update-v${v}.zip`;
const full = (v) => `PC-Workbench-v${v}.zip`;

// The exe has a build number of its own (resources/shell.txt), so a release can replace the exe even on the same Electron.
function shellId(electron, resources) { let n = ''; try { n = fs.readFileSync(path.join(resources, 'shell.txt'), 'utf8').trim(); } catch { /* 1.9.0 and older */ } return /^\d+$/.test(n) ? `${electron}+${n}` : electron; }

// Which file this copy needs: the small one, unless the release was built on a different Electron.
function pickFile(info, version, electron) {
  if (!info || info.version !== version || !info.sha256) return null;
  const name = info.electron === electron ? small(version) : full(version);
  const sum = info.sha256[name];
  return /^[0-9a-f]{64}$/i.test(sum || '') ? { name, sum: sum.toLowerCase() } : null;
}

async function read(url, fetcher) {
  const r = await fetcher(url, { cache: 'no-store', signal: AbortSignal.timeout(12000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`GitHub answered HTTP ${r.status}.`);
  const info = await r.json();
  return /^\d+\.\d+\.\d+$/.test(String((info && info.version) || '')) ? info : null;
}

// The regular release, or the newest beta if this copy asked for betas and that one is newer
async function latest({ fetcher, current, electron, beta = false }) {
  const [regular, test] = await Promise.all([read(LATEST, fetcher), beta ? read(BETA, fetcher).catch(() => null) : null]);
  const info = test && (!regular || cmpVer(test.version, regular.version) > 0) ? test : regular;
  if (!info || cmpVer(info.version, current) <= 0) return { newer: false };
  const v = info.version;
  const f = pickFile(info, v, electron);
  if (!f) throw new Error("The new version's checksum is missing, so it wasn't downloaded.");
  return { newer: true, version: v, name: f.name, sum: f.sum, url: `${ASSETS}v${v}/${f.name}` };
}

const hashFile = (file) => new Promise((res, rej) => { const h = crypto.createHash('sha256'); fs.createReadStream(file).on('data', (d) => h.update(d)).on('error', rej).on('end', () => res(h.digest('hex'))); });

// Saves the update into dir. It only gets its real name once the checksum matches.
async function download(rel, { fetcher, dir, onProgress = () => {} }) {
  const file = path.join(dir, rel.name), part = file + '.part';
  await fs.promises.mkdir(dir, { recursive: true });
  if (fs.existsSync(file)) { if ((await hashFile(file)) === rel.sum) return file; await fs.promises.rm(file, { force: true }); }
  try {
    const r = await fetcher(rel.url, {});
    if (!r.ok || !r.body) throw new Error(`Download failed (HTTP ${r.status}).`);
    const total = Number(r.headers.get('content-length')) || 0;
    const fd = await fs.promises.open(part, 'w'), h = crypto.createHash('sha256');
    let got = 0;
    try { for await (const chunk of r.body) { const b = Buffer.from(chunk); await fd.write(b); h.update(b); got += b.length; onProgress(got, total); } } finally { await fd.close(); }
    if (h.digest('hex') !== rel.sum) throw new Error("The download didn't match its checksum, so it was deleted.");
    await fs.promises.rename(part, file);
    return file;
  } catch (e) { await fs.promises.rm(part, { force: true }).catch(() => {}); throw e; }
}

module.exports = { shellId, hashFile, REPO, LATEST, BETA, pickFile, latest, download, small, full };
