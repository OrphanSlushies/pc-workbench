// Mac Workbench — Cache viewer (CacheMonkey-style): find images, GIFs, videos and audio that apps keep
// in their caches, preview them, save them, delete them or clear a whole cache.
const fs = require('./diskfs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');

/* ── file type sniffing (magic bytes) ── */
const SIMPLE_MAGIC = Buffer.from([0x30, 0x5c, 0x72, 0xa7, 0x1b, 0x6d, 0xfb, 0xfc]); // Chromium "simple cache" entry
function sniff(b) {
  const s = (i, str) => b.length >= i + str.length && b.toString('latin1', i, i + str.length) === str;
  if (b[0] === 0x89 && s(1, 'PNG')) return { ext: 'png', kind: 'image', mime: 'image/png' };
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: 'jpg', kind: 'image', mime: 'image/jpeg' };
  if (s(0, 'GIF8')) return { ext: 'gif', kind: 'gif', mime: 'image/gif' };
  if (s(0, 'RIFF') && s(8, 'WEBP')) return { ext: 'webp', kind: 'image', mime: 'image/webp' };
  if (s(0, 'RIFF') && s(8, 'WAVE')) return { ext: 'wav', kind: 'audio', mime: 'audio/wav' };
  if (s(0, 'BM') && b.length > 14 && b.readUInt32LE(2) > 54) return { ext: 'bmp', kind: 'image', mime: 'image/bmp' };
  if (s(4, 'ftyp')) {
    const brand = b.toString('latin1', 8, 12);
    if (/^(avif|avis)/.test(brand)) return { ext: 'avif', kind: 'image', mime: 'image/avif' };
    if (/^(heic|heix|mif1)/.test(brand)) return { ext: 'heic', kind: 'image', mime: 'image/heic' };
    if (/^M4A/.test(brand)) return { ext: 'm4a', kind: 'audio', mime: 'audio/mp4' };
    if (/^qt/.test(brand)) return { ext: 'mov', kind: 'video', mime: 'video/quicktime' };
    return { ext: 'mp4', kind: 'video', mime: 'video/mp4' };
  }
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return { ext: 'webm', kind: 'video', mime: 'video/webm' };
  if (s(0, 'ID3') || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0 && (b[1] & 0x06) !== 0)) return { ext: 'mp3', kind: 'audio', mime: 'audio/mpeg' };
  if (s(0, 'OggS')) return { ext: 'ogg', kind: 'audio', mime: 'audio/ogg' };
  if (s(0, 'fLaC')) return { ext: 'flac', kind: 'audio', mime: 'audio/flac' };
  if (s(0, '%PDF')) return { ext: 'pdf', kind: 'other', mime: 'application/pdf' };
  if (b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0) return { ext: 'ico', kind: 'image', mime: 'image/x-icon' };
  if (/^\s*<svg[\s>]/i.test(b.toString('latin1', 0, 64)) || (/^\s*<\?xml/i.test(b.toString('latin1', 0, 64)) && /<svg/i.test(b.toString('latin1')))) return { ext: 'svg', kind: 'image', mime: 'image/svg+xml' };
  return null;
}

// Look inside one cache file: returns { type, offset, length, url } or null when it isn't media.
async function inspect(file, size) {
  let fh;
  try {
    fh = await fsp.open(file, 'r');
    const head = Buffer.alloc(Math.min(size, 4096));
    await fh.read(head, 0, head.length, 0);
    if (head.length >= 24 && head.subarray(0, 8).equals(SIMPLE_MAGIC)) {
      const keyLen = head.readUInt32LE(12);
      const off = 24 + keyLen;
      if (keyLen > 8192 || off >= size) return null;
      const key = keyLen <= head.length - 24 ? head.toString('utf8', 24, 24 + keyLen) : '';
      const body = Buffer.alloc(Math.min(64, size - off));
      await fh.read(body, 0, body.length, off);
      const type = sniff(body);
      if (!type) return null;
      // layout: header | key | body (stream 1) | EOF | HTTP headers (stream 0) | [key SHA-256] | EOF
      let length = size - off;
      try {
        const eof = Buffer.alloc(24);
        await fh.read(eof, 0, 24, size - 24);
        const flags = eof.readUInt32LE(8), s0 = eof.readUInt32LE(16);
        const end = size - 24 - s0 - (flags & 2 ? 32 : 0) - 24;
        if (end > off && end <= size) length = end - off;
      } catch { /* keep the whole tail */ }
      const url = (key.match(/https?:\/\/\S+$/) || [''])[0];
      return { type, offset: off, length, url };
    }
    const type = sniff(head);
    return type ? { type, offset: 0, length: size, url: '' } : null;
  } catch { return null; } finally { try { await fh?.close(); } catch { /* ignore */ } }
}

/* ── where apps keep their caches ── */
function exists(p) { try { return fs.statSync(p).isDirectory(); } catch { return false; } }
function listDirs(p) { try { return fs.readdirSync(p, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name); } catch { return []; } }

const A = path.join(os.homedir(), 'Library/Application Support'), L = path.join(os.homedir(), 'Library/Caches');
const KNOWN = [ // [name, its process, folders to try]
  ['Discord', 'Discord', [`${A}/discord/Cache/Cache_Data`]],
  ['Slack', 'Slack', [`${A}/Slack/Cache/Cache_Data`]],
  ['Visual Studio Code', 'Electron', [`${A}/Code/Cache/Cache_Data`]],
  ['Notion', 'Notion', [`${A}/Notion/Partitions/notion/Cache/Cache_Data`, `${A}/Notion/Cache/Cache_Data`]],
  ['Figma', 'Figma', [`${A}/Figma/DesktopProfile/v2/Cache/Cache_Data`]],
  ['Spotify', 'Spotify', [`${L}/com.spotify.client/Browser/Cache/Cache_Data`, `${L}/com.spotify.client/Browser/Default/Cache/Cache_Data`]],
  ['Steam', 'steam_osx', [`${A}/Steam/config/htmlcache/Default/Cache/Cache_Data`, `${A}/Steam/config/htmlcache/Cache/Cache_Data`]],
];
const BROWSERS = [['Google Chrome', 'Google Chrome', `${L}/Google/Chrome`], ['Microsoft Edge', 'Microsoft Edge', `${L}/Microsoft Edge`], ['Brave', 'Brave Browser', `${L}/BraveSoftware/Brave-Browser`], ['Vivaldi', 'Vivaldi', `${L}/Vivaldi`], ['Arc', 'Arc', `${L}/Arc/User Data`]];

function findSources(extra = []) {
  const out = [], seen = new Set();
  const add = (s) => { const k = s.dir.toLowerCase(); if (seen.has(k) || !exists(s.dir)) return; seen.add(k); out.push(s); };
  for (const [name, proc, L2] of KNOWN) { const d = L2.find(exists); if (d) add({ name, proc, dir: d }); }
  for (const [name, proc, base] of BROWSERS) for (const p of listDirs(base).filter((n) => /^(Default|Profile \d+)$/.test(n))) add({ name: p === 'Default' ? name : `${name} (${p})`, proc, dir: path.join(base, p, 'Cache', 'Cache_Data') });
  for (const p of listDirs(path.join(L, 'Firefox/Profiles'))) add({ name: 'Firefox', proc: 'firefox', dir: path.join(L, 'Firefox/Profiles', p, 'cache2/entries') });
  for (const d of ['com.operasoftware.Opera', 'com.operasoftware.OperaGX']) for (const x of ['Cache/Cache_Data', 'Default/Cache/Cache_Data']) add({ name: d.endsWith('GX') ? 'Opera GX' : 'Opera', proc: 'Opera', dir: path.join(L, d, x) });
  // any other Electron or Chromium app
  for (const app of listDirs(A)) if (!/^(com\.apple\.|mac-workbench$|Mac Workbench$)/i.test(app)) add({ name: app, proc: app, dir: path.join(A, app, 'Cache', 'Cache_Data') });
  for (const d of extra) add({ name: path.basename(d) || d, proc: '', dir: d, custom: true, recursive: true });
  return out.map((s, i) => ({ ...s, id: 's' + i }));
}

/* ── scanning ── */
const SKIP = /^(index|data_\d+|the-real-index|LOCK|LOG|LOG\.old|\.DS_Store|desktop\.ini)$/i;
let sources = [];
let items = new Map(); // id -> { path, offset, length, mime, ... }
let nextId = 1;

async function listFiles(dir, recursive, limit, out = []) {
  let ents;
  try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of ents) {
    if (out.length >= limit) break;
    const p = path.join(dir, e.name);
    if (e.isFile() && !SKIP.test(e.name)) out.push(p);
    else if (recursive && e.isDirectory() && !e.isSymbolicLink()) await listFiles(p, true, limit, out);
  }
  return out;
}

async function scan(extraDirs, progress) {
  sources = findSources(extraDirs);
  items = new Map();
  const list = [];
  const srcOut = [];
  for (let si = 0; si < sources.length; si++) {
    const s = sources[si];
    progress && progress({ index: si, total: sources.length, name: s.name });
    const files = await listFiles(s.dir, !!s.recursive, 40000);
    let total = 0, count = 0, media = 0;
    for (let k = 0; k < files.length; k += 32) {
      const batch = files.slice(k, k + 32);
      const res = await Promise.all(batch.map(async (f) => {
        let st; try { st = await fsp.stat(f); } catch { return null; }
        total += st.size; count++;
        if (st.size < 64) return null;
        const r = await inspect(f, st.size);
        return r ? { f, st, r } : null;
      }));
      for (const x of res) {
        if (!x) continue;
        const id = String(nextId++);
        media++;
        items.set(id, { path: x.f, offset: x.r.offset, length: x.r.length, mime: x.r.type.mime, ext: x.r.type.ext, src: s.id });
        list.push({ id, src: s.id, kind: x.r.type.kind, ext: x.r.type.ext, size: x.r.length, mtime: x.st.mtimeMs, url: x.r.url, name: path.basename(x.f) });
      }
    }
    srcOut.push({ id: s.id, name: s.name, dir: s.dir, proc: s.proc, custom: !!s.custom, files: count, size: total, media });
  }
  return { sources: srcOut, items: list };
}

/* ── reading for the viewer (hkc://f/<id>) ── */
async function read(id) {
  const it = items.get(String(id));
  if (!it) return null;
  const fh = await fsp.open(it.path, 'r');
  try {
    const len = Math.min(it.length, 512 * 1024 * 1024);
    const buf = Buffer.alloc(len);
    await fh.read(buf, 0, len, it.offset);
    return { buf, mime: it.mime };
  } finally { await fh.close(); }
}

/* ── actions ── */
const stamp = (ms) => { const d = new Date(ms || Date.now()); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`; };
const safeName = (s) => String(s).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40) || 'cache';

async function save(ids, dir) {
  await fsp.mkdir(dir, { recursive: true });
  let saved = 0, failed = 0;
  for (const id of ids) {
    const it = items.get(String(id));
    if (!it) { failed++; continue; }
    try {
      const r = await read(id);
      const st = await fsp.stat(it.path);
      const src = sources.find((s) => s.id === it.src);
      let name = `${safeName(src ? src.name : 'cache')} ${stamp(st.mtimeMs)}`;
      let file = path.join(dir, `${name}.${it.ext}`);
      for (let n = 2; fs.existsSync(file); n++) file = path.join(dir, `${name} (${n}).${it.ext}`);
      await fsp.writeFile(file, r.buf);
      saved++;
    } catch { failed++; }
  }
  return { saved, failed, dir };
}

async function remove(ids, running) {
  let deleted = 0, freed = 0, skipped = 0;
  const done = [];
  for (const id of ids) {
    const it = items.get(String(id));
    if (!it) continue;
    const src = sources.find((s) => s.id === it.src);
    if (src && src.proc && running.has(src.proc)) { skipped++; continue; }
    try { const st = await fsp.stat(it.path); await fsp.unlink(it.path); freed += st.size; deleted++; items.delete(String(id)); done.push(String(id)); } catch { skipped++; }
  }
  return { deleted, freed, skipped, ids: done };
}

// a slice of one item, for the video player's seeking (Range requests)
async function readRange(id, start, end) {
  const it = items.get(String(id));
  if (!it) return null;
  const total = it.length;
  const a = Math.max(0, Math.min(start || 0, total - 1)), b = Math.min(end == null ? total - 1 : end, total - 1, a + 8 * 1024 * 1024 - 1);
  const fh = await fsp.open(it.path, 'r');
  try { const buf = Buffer.alloc(b - a + 1); await fh.read(buf, 0, buf.length, it.offset + a); return { buf, mime: it.mime, start: a, end: b, total }; }
  finally { await fh.close(); }
}

function source(id) { return sources.find((s) => s.id === id) || null; }
function itemPath(id) { const it = items.get(String(id)); return it ? it.path : null; }

module.exports = { sniff, inspect, findSources, scan, read, readRange, save, remove, source, itemPath, defaultSaveDir: () => path.join(os.homedir(), 'Pictures', 'Cache Finds') };
