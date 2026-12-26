// PC Workbench — is the saved Windows 11 ISO the current one? Uses the version and checksums on Microsoft's download page.
const fs = require('fs');
const path = require('path');
const { hashFile } = require('./online');

const PAGE = 'https://www.microsoft.com/en-us/software-download/windows11';
const plain = (html) => String(html).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ').replace(/\s+/g, ' ');

function parsePage(html) {
  const t = plain(html), v = t.match(/Current release:[^)]{0,80}?Version\s+(\d{2}H\d)/i), hashes = {};
  for (const m of t.matchAll(/64-bit\s+([0-9A-F]{64})\b/gi)) hashes[m[1].toLowerCase()] = true;
  if (!v && !Object.keys(hashes).length) return null;
  return { version: v ? v[1].toUpperCase() : '', hashes };
}
const trusted = (url) => { try { const u = new URL(url); return u.protocol === 'https:' && /(^|\.)microsoft\.com$/i.test(u.hostname); } catch { return false; } };

// Works out the checksum once per file. Reading 7 GB from a USB drive takes minutes, so the result is remembered.
async function savedIsos(dir, compute, onProgress = () => {}) {
  const memo = path.join(dir, '.workbench.json'); let m = {}; try { m = JSON.parse(await fs.promises.readFile(memo, 'utf8')); } catch { /* first time */ }
  let names = []; try { names = (await fs.promises.readdir(dir)).filter((n) => /\.iso$/i.test(n)); } catch { return []; }
  const out = [], keep = {};
  for (const n of names) {
    const file = path.join(dir, n), st = await fs.promises.stat(file), old = m[n];
    let sha = old && old.size === st.size && old.mtime === Math.round(st.mtimeMs) ? old.sha : '';
    if (!sha && compute) { onProgress(n); sha = await hashFile(file); }
    if (sha) keep[n] = { size: st.size, mtime: Math.round(st.mtimeMs), sha };
    out.push({ name: n, size: st.size, sha });
  }
  if (compute) await fs.promises.writeFile(memo, JSON.stringify(keep)).catch(() => {});
  return out;
}
function compare(page, isos) {
  if (!page || !Object.keys(page.hashes).length) return { state: 'unknown' };
  if (!isos.length) return { state: 'none', version: page.version };
  const hit = isos.find((i) => page.hashes[i.sha]);
  if (!hit && isos.some((i) => !i.sha)) return { state: 'unhashed', version: page.version };
  return hit ? { state: 'current', version: page.version, file: hit.name, old: isos.filter((i) => i !== hit).map((i) => ({ name: i.name, size: i.size })) } : { state: 'old', version: page.version, old: isos.map((i) => ({ name: i.name, size: i.size })) };
}
async function remember(dir, name, sha) {
  const memo = path.join(dir, '.workbench.json'); let m = {}; try { m = JSON.parse(await fs.promises.readFile(memo, 'utf8')); } catch { /* first time */ }
  const st = await fs.promises.stat(path.join(dir, name)); m[name] = { size: st.size, mtime: Math.round(st.mtimeMs), sha };
  await fs.promises.writeFile(memo, JSON.stringify(m));
}
// Before an 8 GB download: is there room, and can the drive hold a file that big? FAT32 stops at 4 GB.
async function roomFor(dir) {
  for (const n of await fs.promises.readdir(dir)) if (/\.iso\.part$/i.test(n)) await fs.promises.rm(path.join(dir, n), { force: true });
  const s = await fs.promises.statfs(dir), free = Number(s.bavail) * Number(s.bsize);
  if (free < 9e9) throw new Error(`The ISO needs about 9 GB free on this drive. It has ${(free / 1e9).toFixed(1)} GB.`);
  const t = path.join(dir, '.size-test'); let bad = false;
  try { const h = await fs.promises.open(t, 'w'); try { await h.truncate(4.5e9); } catch { bad = true; } await h.close(); } finally { await fs.promises.rm(t, { force: true }); }
  if (bad) throw new Error("This drive can't hold files over 4 GB, so it's probably FAT32. Move PC Workbench to a drive formatted as exFAT or NTFS.");
}
module.exports = { remember, roomFor, PAGE, parsePage, trusted, savedIsos, compare };
