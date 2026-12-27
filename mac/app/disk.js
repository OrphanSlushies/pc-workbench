// Mac Workbench — Disk space: scans a drive or folder once, then lets the window browse folder sizes.
// It keeps every folder, plus files of 1 MB or more by name. Smaller files are counted per folder.
const fsp = require('./diskfs').promises, path = require('path');

const BIG = 1e6, KEEP = 200; // named files per folder, largest first
const DATA = '/System/Volumes/Data';
// The startup disk shows the same files twice (/Users is also /System/Volumes/Data/Users), and these names lead back to the top or to other disks.
const SKIP = new Set(['/System/Volumes', '/Volumes', '/dev', '/net', '/home', '/.vol', '/.nofollow', '/.resolve']);

let root = null, run = 0, types = new Map(), linked = new Set();
const mk = (n) => ({ n, s: 0, f: 0, d: [], files: [], small: 0, smallN: 0, err: 0 });
const dev = async (p) => { try { return (await fsp.lstat(p)).dev; } catch { return null; } };

async function scan(from, progress = () => {}) {
  const token = ++run; // the newest scan wins, whichever finds its folder first
  let at = await fsp.realpath(from).catch(() => { throw new Error("That folder isn't there any more."); });
  if (at.startsWith(DATA + '/')) at = at.slice(DATA.length); else if (at === DATA) at = '/';
  if (token !== run) return { cancelled: true };
  const top = mk(at), t0 = Date.now(), R = (root = { path: at, node: top, ended: false }), all = [top];
  types = new Map(); linked = new Set();
  // stay on the disk that was picked. macOS and the owner's files are two volumes of the startup disk.
  const here = new Set([await dev(at)]), mac = [await dev('/'), await dev(DATA)].filter((x) => x != null); if (mac.some((x) => here.has(x))) mac.forEach((x) => here.add(x));
  let files = 0, bytes = 0, dirs = 0, last = 0, active = 0;
  const queue = [{ node: top, dir: at, up: [] }];

  async function one({ node, dir, up }) {
    if (dir !== at && (SKIP.has(dir) || !here.has(await dev(dir)))) return;
    let ents; try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch { node.err++; return; }
    if (token !== run) return;
    const names = [], chain = [...up, node];
    for (const e of ents) { // links are never followed: what they point to is counted where it really is
      if (e.isDirectory()) { const c = mk(e.name); node.d.push(c); all.push(c); queue.push({ node: c, dir: path.join(dir, e.name), up: chain }); } else if (e.isFile()) names.push(e.name);
    }
    for (let k = 0; k < names.length; k += 128) {
      const batch = names.slice(k, k + 128), stats = await Promise.all(batch.map((n) => fsp.lstat(path.join(dir, n)).catch(() => null)));
      if (token !== run) return;
      stats.forEach((st, i) => {
        if (!st) return;
        if (st.nlink > 1) { const id = `${st.dev}:${st.ino}`; if (linked.has(id)) return; linked.add(id); }
        const n = batch[i], size = st.blocks * 512; // the space it really takes, so files that are only in iCloud count as nothing
        files++; bytes += size;
        if (size >= BIG) node.files.push({ n, s: size }); else { node.small += size; node.smallN++; }
        const ext = (/[^.]\.([a-z0-9_-]{1,11})$/i.exec(n) || ['', ''])[1].toLowerCase(), t = types.get(ext) || { size: 0, files: 0 }; t.size += size; t.files++; types.set(ext, t);
        for (const p of chain) { p.s += size; p.f++; }
      });
    }
    if (node.files.length > KEEP) { node.files.sort((a, b) => b.s - a.s); for (const x of node.files.splice(KEEP)) { node.small += x.s; node.smallN++; } }
    dirs++; if (Date.now() - last > 250) { last = Date.now(); progress({ files, bytes, current: dir }); }
  }
  await new Promise((done) => {
    const pump = () => {
      if (token !== run) return done();
      while (active < 12 && queue.length) { active++; one(queue.pop()).catch(() => {}).finally(() => { active--; pump(); }); }
      if (!active && !queue.length) done();
    };
    pump();
  });
  R.ended = true;
  if (token !== run) return { cancelled: true };
  let unread = 0; for (const x of all) unread += x.err;
  return { path: at, size: top.s, files, dirs, unread, seconds: Math.round((Date.now() - t0) / 1000) };
}
function cancel() { run++; if (root) root.ended = true; return true; }

const parts = (p) => { if (!root || typeof p !== 'string') return null; if (p === root.path) return []; const base = root.path === '/' ? '/' : root.path + '/'; return p.startsWith(base) ? p.slice(base.length).split('/') : null; };
function trail(p) { const L = parts(p); if (!L) return null; const out = [root.node]; for (const n of L) { const c = out[out.length - 1].d.find((x) => x.n === n); if (!c) return null; out.push(c); } return out; }
const find = (p) => { const t = trail(p); return t && t[t.length - 1]; };
// one scanned item: { dir, size, files }. Anything outside the last scan is null.
function item(p) {
  const d = find(p); if (d) return { dir: true, size: d.s, files: d.f };
  const up = parts(p) && find(path.dirname(p)), f = up && up.files.find((x) => x.n === path.basename(p)); return f ? { dir: false, size: f.s, files: 1 } : null;
}

// what the window shows: one folder, what's in it, and two more levels for the rings
function view(p, depth = 3, lock = () => '') {
  const node = find(p); if (!node) return null;
  const kids = (nd, at, lvl) => {
    const L = [...nd.d.filter((c) => c.s > 0).map((c) => ({ name: c.n, dir: true, size: c.s, files: c.f, c })), ...nd.files.map((f) => ({ name: f.n, dir: false, size: f.s, files: 1 }))].sort((a, b) => b.size - a.size);
    const rest = L.splice(lvl === depth ? 400 : 40); let size = nd.small, files = nd.smallN; for (const x of rest) { size += x.size; files += x.files; }
    const out = L.map(({ c, ...x }) => { const q = path.join(at, x.name); return { ...x, path: q, lock: lvl === depth ? lock(q) : undefined, children: c && lvl > 1 ? kids(c, q, lvl - 1) : undefined }; });
    if (files) out.push({ name: `${files.toLocaleString()} smaller file${files === 1 ? '' : 's'}`, path: at, dir: false, small: true, size, files });
    return out.sort((a, b) => b.size - a.size);
  };
  return { path: p, root: root.path, size: node.s, files: node.f, ended: root.ended, children: kids(node, p, depth) };
}
const kinds = (n = 14) => [...types].map(([ext, v]) => ({ ext, ...v })).sort((a, b) => b.size - a.size).slice(0, n);

// after something goes to the Trash, take it out of the tree and shrink every folder above it
function forget(p) {
  const it = item(p), up = it && trail(path.dirname(p)); if (!up) return;
  const nd = up[up.length - 1], n = path.basename(p);
  if (it.dir) nd.d = nd.d.filter((x) => x.n !== n); else nd.files = nd.files.filter((x) => x.n !== n);
  for (const x of up) { x.s -= it.size; x.f -= it.files; }
}
const state = () => root && { path: root.path, ended: root.ended };
module.exports = { scan, cancel, view, kinds, item, forget, state };
