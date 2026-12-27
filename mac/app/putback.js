// Mac Workbench — puts a backup back into the signed-in person's folders. Nothing already on the Mac is ever replaced.
const fs = require('./diskfs'), fsp = fs.promises, path = require('path'), { pipeline } = require('stream/promises');
const { run } = require('./sh');

const FOLDERS = ['Desktop', 'Documents', 'Pictures', 'Movies', 'Music', 'Downloads'];
const INFO = 'Mac Workbench backup.json', PART = '.mw-part-';
const NAME = /^Mac-Backup-(.+)-(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)$/;
// Folders that are really one document. They are copied whole or not at all, because mixing two of them breaks both.
const WHOLE = /\.(app|photoslibrary|photolibrary|migratedphotolibrary|aplibrary|musiclibrary|tvlibrary|imovielibrary|imovieproject|theater|fcpbundle|logicx|band|pages|numbers|key|rtfd|pkg|bundle|plugin|sparsebundle|lrlibrary|lrdata|cocatalog|dtbase2|scriv|xcodeproj|playground|download)$/i;
const noise = (n) => n === '.DS_Store' || n === '.localized' || n.startsWith('._') || n.startsWith(PART);
const there = (p) => fsp.lstat(p).catch((e) => { if (e.code === 'ENOENT') return null; throw e; });
// USB drives round times to 2 seconds, and older formats shift them by whole hours when the clocks change
const sameTime = (a, b) => { const d = Math.abs(a - b), h = d % 36e5; return d < 864e5 && (h < 3000 || h > 36e5 - 3000); };

/* finding backups */
async function read(dir) {
  const m = path.basename(dir).match(NAME); if (!m) return null;
  let ents; try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch { return null; }
  const items = FOLDERS.filter((n) => ents.some((e) => e.name === n && e.isDirectory())); if (!items.length) return null;
  let j = null; try { j = JSON.parse(await fsp.readFile(path.join(dir, INFO), 'utf8')); } catch { /* made before 1.2.0 */ }
  return { dir, at: +new Date(+m[2], m[3] - 1, +m[4], +m[5], +m[6], +m[7]), label: j && j.user ? `${j.user} on ${j.pc}` : m[1], user: j ? String(j.user || '') : '', items };
}
const dirsIn = async (d) => { try { return (await fsp.readdir(d, { withFileTypes: true })).filter((e) => e.isDirectory() && !e.name.startsWith('.')).map((e) => path.join(d, e.name)); } catch { return []; } };
// Looks in a folder and one level below it, or takes the backup itself
async function findIn(root) {
  const self = await read(root); if (self) return [self];
  const out = [];
  for (const p of await dirsIn(root)) { const b = await read(p); if (b) out.push(b); else if (!NAME.test(path.basename(p))) for (const q of await dirsIn(p)) { const c = await read(q); if (c) out.push(c); } }
  return out;
}
async function findAll(volumes = '/Volumes') { return (await Promise.all((await dirsIn(volumes)).map(findIn))).flat().sort((a, b) => b.at - a.at); }

/* comparing */
async function count(dir) {
  const r = { files: 0, size: 0, unread: 0 }, stack = [dir];
  while (stack.length) {
    const d = stack.pop(); let ents; try { ents = await fsp.readdir(d, { withFileTypes: true }); } catch { r.unread++; continue; }
    for (const e of ents) { if (noise(e.name)) continue; const p = path.join(d, e.name); if (e.isDirectory()) stack.push(p); else if (e.isFile()) try { r.size += (await fsp.lstat(p)).size; r.files++; } catch { r.unread++; } }
  }
  return r;
}
const alike = (a, b) => !a.unread && !b.unread && a.files === b.files && a.size === b.size;
// What is missing on the Mac, without changing anything. todo: the pieces to copy. other: a different file with that name is there.
async function compare(from, to) {
  const r = { todo: [], fresh: 0, size: 0, same: 0, other: 0, names: [], beside: [], unread: 0 }, stack = [''];
  const add = (x) => { r.todo.push(x); r.fresh += x.files; r.size += x.size; }, differs = (n, files) => { r.other += files; if (r.names.length < 5) r.names.push(n); };
  while (stack.length) {
    const rel = stack.pop(); let ents; try { ents = await fsp.readdir(path.join(from, rel), { withFileTypes: true }); } catch { r.unread++; continue; }
    for (const e of ents) {
      if (noise(e.name)) continue; const a = path.join(from, rel, e.name), b = path.join(to, rel, e.name); let s, d;
      try { [s, d] = [await fsp.lstat(a), await there(b)]; } catch { r.unread++; continue; }
      if (e.isDirectory()) {
        const whole = WHOLE.test(e.name);
        if (d && d.isDirectory() && !whole) { stack.push(path.join(rel, e.name)); continue; }
        const n = await count(a); r.unread += n.unread;
        if (!d) { add({ from: a, to: b, kind: whole ? 'whole' : 'folder', files: n.files, size: n.size }); continue; }
        if (d.isDirectory() && alike(n, await count(b))) { r.same += n.files; continue; }
        // a new Mac makes its own empty photo library, so the old one goes next to it instead of being left out
        if (/\.photoslibrary$/i.test(e.name)) {
          const x = path.extname(e.name), beside = path.join(to, rel, `${e.name.slice(0, -x.length)} (from backup)${x}`), have = await there(beside).catch(() => null);
          if (!have) { add({ from: a, to: beside, kind: 'whole', files: n.files, size: n.size }); r.beside.push(path.basename(beside)); } else r.same += n.files; // changes as soon as Photos opens it
          continue;
        }
        differs(e.name, Math.max(1, n.files));
      } else if (e.isSymbolicLink()) { if (!d) add({ from: a, to: b, kind: 'link', files: 0, size: 0 }); }
      else if (e.isFile()) { if (!d) add({ from: a, to: b, kind: 'file', files: 1, size: s.size }); else if (d.isFile() && d.size === s.size && sameTime(d.mtimeMs, s.mtimeMs)) r.same++; else differs(e.name, 1); }
    }
  }
  return r;
}

// ditto gives up on a file when the drive can't hold one of its attributes: macOS 15 does that with parts of a photo library on ExFAT.
// This copies the contents of whatever is missing or short. Anything it can't read stays missing, so check the result afterwards.
async function fill(from, to) {
  const stack = [''];
  while (stack.length) {
    const rel = stack.pop(); let ents; try { ents = await fsp.readdir(path.join(from, rel), { withFileTypes: true }); } catch { continue; }
    for (const e of ents) {
      if (noise(e.name)) continue; const at = path.join(rel, e.name), a = path.join(from, at), b = path.join(to, at);
      if (e.isDirectory()) { stack.push(at); continue; } if (!e.isFile()) continue;
      try {
        const s = await fsp.lstat(a), d = await there(b); if (d && (!d.isFile() || d.size >= s.size)) continue;
        await fsp.mkdir(path.dirname(b), { recursive: true }); await pipeline(fs.createReadStream(a), fs.createWriteStream(b)); await fsp.utimes(b, s.atime, s.mtime);
      } catch { /* still missing or short */ }
    }
  }
}

/* copying. Everything lands under a temporary name first, so a copy that is cut short never looks finished. */
let parts = 0;
async function place(part, to) {
  if (await there(to)) return false; // it turned up in the meantime, so it stays as it is
  try { await fsp.rename(part, to); } catch (e) { if (e.code !== 'EPERM' && e.code !== 'EACCES') throw e; await run('/usr/bin/chflags', ['-h', 'nouchg', part]); await fsp.rename(part, to); } // a locked file can't be moved
  return true;
}
const drop = async (p) => { try { await fsp.rm(p, { recursive: true, force: true }); } catch { await run('/usr/bin/chflags', ['-R', 'nouchg', p]); await fsp.rm(p, { recursive: true, force: true }).catch(() => {}); } };
const errors = (r) => r.err.split('\n').filter((l) => /^ditto:/.test(l) && !/\.DS_Store|\.localized/.test(l));
async function copy(todo, { step = () => {} } = {}) {
  const why = [], groups = new Map(); let done = 0;
  const failed = (e) => { if (why.length < 6) why.push(typeof e === 'string' ? e : e.message); };
  for (const d of new Set(todo.map((x) => path.dirname(x.to)))) {
    await fsp.mkdir(d, { recursive: true });
    for (const n of await fsp.readdir(d)) if (n.startsWith(PART)) await drop(path.join(d, n)); // left by a copy that was cut short
  }
  const fresh = (d) => path.join(d, `${PART}${process.pid}-${++parts}`);
  for (const x of todo.filter((y) => y.kind !== 'file')) {
    const part = fresh(path.dirname(x.to));
    try {
      if (x.kind === 'link') { await fsp.symlink(await fsp.readlink(x.from), x.to); continue; }
      const r = await run('/usr/bin/ditto', [x.from, part], { timeout: 0 }), bad = errors(r), full = (n) => n.files >= x.files && n.size >= x.size; let got = await count(part);
      if (!full(got)) { await fill(x.from, part); got = await count(part); } const ok = full(got);
      if (!ok || got.unread) { failed(bad[0] || `${path.basename(x.from)} didn't copy completely.`); if (x.kind === 'whole') { await drop(part); continue; } }
      if (await there(part)) await place(part, x.to);
    } catch (e) { failed(e); } finally { if (await there(part).catch(() => null)) await drop(part); step((done += x.size)); }
  }
  for (const x of todo.filter((y) => y.kind === 'file')) { const d = path.dirname(x.to); (groups.get(d) || groups.set(d, []).get(d)).push(x); }
  for (const [d, L] of groups) for (let k = 0; k < L.length; k += 200) {
    const part = fresh(d), set = L.slice(k, k + 200);
    try {
      await fsp.mkdir(part); const r = await run('/usr/bin/ditto', [...set.map((x) => x.from), part], { timeout: 0 }); for (const l of errors(r)) failed(l);
      for (const x of set) { const p = path.join(part, path.basename(x.from)), s = await there(p); if (s && s.size === x.size) await place(p, x.to); else failed(`${path.basename(x.from)} didn't copy.`); }
    } catch (e) { failed(e); } finally { await drop(part); step((done += set.reduce((n, x) => n + x.size, 0))); }
  }
  return why;
}
module.exports = { FOLDERS, INFO, NAME, read, findIn, findAll, count, compare, fill, copy };
