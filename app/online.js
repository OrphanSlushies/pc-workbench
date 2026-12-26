// PC Workbench — looks for a newer version on GitHub and downloads it, checked against the release's checksum.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { cmpVer } = require('./lib');

const REPO = 'OrphanSlushies/pc-workbench';
const API = `https://api.github.com/repos/${REPO}/releases/latest`;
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

async function latest({ fetcher, current, electron }) {
  const r = await fetcher(API, { headers: { accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(12000) });
  if (r.status === 404) return { newer: false };
  if (!r.ok) throw new Error(`GitHub answered HTTP ${r.status}.`);
  const rel = await r.json();
  const m = String(rel.tag_name || '').match(/^v(\d+\.\d+\.\d+)$/);
  if (!m || rel.draft || rel.prerelease || cmpVer(m[1], current) <= 0) return { newer: false };
  const url = (n) => `${ASSETS}v${m[1]}/${n}`;
  const j = await fetcher(url('update.json'), { signal: AbortSignal.timeout(12000) });
  if (!j.ok) throw new Error('The new version is still being published. Try again in a few minutes.');
  const f = pickFile(await j.json(), m[1], electron);
  if (!f) throw new Error("The new version's checksum is missing, so it wasn't downloaded.");
  return { newer: true, version: m[1], name: f.name, sum: f.sum, url: url(f.name) };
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

module.exports = { shellId, hashFile, REPO, API, pickFile, latest, download, small, full };
