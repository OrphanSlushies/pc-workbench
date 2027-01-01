// PC Workbench — a name for each PC, so its reports stay in one folder, even after Windows is reinstalled.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const fsp = fs.promises;

const PC_ID = `
$p = Get-CimInstance Win32_ComputerSystemProduct; $c = Get-CimInstance Win32_ComputerSystem
'@@R ' + (ConvertTo-Json -Compress -InputObject @{ uuid = [string]$p.UUID; serial = [string]$p.IdentifyingNumber; model = "$($c.Manufacturer) $($c.Model)".Trim() })
`;
// The PC's built-in ID survives a wipe. Some makers leave a dummy one, which can't be used.
function hardwareId(r) {
  const u = String((r && r.uuid) || '').toUpperCase().replace(/[^0-9A-F]/g, '');
  if (u.length !== 32 || new Set(u).size < 6 || /^0300020004000500/.test(u)) return '';
  return crypto.createHash('sha256').update(`${u}|${String(r.serial || '').trim()}`).digest('hex').slice(0, 24);
}
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i;
function clean(name) {
  const n = String(name || '').normalize('NFC').replace(/[\u2018\u2019]/g, "'").replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).replace(/[. ]+$/, '');
  if (!n || !/[\p{L}\p{N}]/u.test(n)) throw new Error('Type a name with at least one letter or number.');
  if (RESERVED.test(n)) throw new Error("Windows doesn't allow that name. Try another.");
  return n;
}
const key = (n) => String(n).normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
  return row[b.length];
}
const same = (name, names) => names.find((n) => n.toLowerCase() === name.toLowerCase()) || names.find((n) => key(n) === key(name)) || '';
// A likely typo of a name already used. "PC 1" and "PC 2" are different on purpose.
function similar(name, names) {
  const k = key(name), digits = (s) => s.replace(/\D/g, ''); let best = '', d = 3;
  for (const n of names) { const o = key(n); if (o === k || digits(o) !== digits(k)) continue; const x = distance(k, o); if (x < d && x <= (Math.min(k.length, o.length) >= 7 ? 2 : Math.min(k.length, o.length) >= 4 ? 1 : 0)) { d = x; best = n; } }
  return best;
}
const isDir = async (p) => { try { return (await fsp.stat(p)).isDirectory(); } catch { return false; } };

function store({ reports, file, host, read }) {
  let list = null, id = null;
  const load = async () => { if (!list) { try { list = JSON.parse(await fsp.readFile(file, 'utf8')).pcs; } catch { list = []; } if (!Array.isArray(list)) list = []; } return list; };
  const save = async () => { await fsp.mkdir(path.dirname(file), { recursive: true }); await fsp.writeFile(file + '.new', JSON.stringify({ pcs: list }, null, 1)); await fsp.rename(file + '.new', file); };
  const me = async () => { if (!id) { let r = null; try { r = await read(); } catch { r = null; } id = { hw: hardwareId(r), host, model: (r && r.model) || '' }; if (!r) { const x = id; id = null; return x; } } return id; };
  const find = (L, m) => (m.hw && L.find((x) => x.hw === m.hw)) || L.find((x) => x.host === m.host && (!x.hw || !m.hw)) || null;
  async function names() {
    const L = await load(), out = new Map(); let ents = [];
    try { ents = await fsp.readdir(reports, { withFileTypes: true }); } catch { /* none yet */ }
    for (const e of ents) if (e.isDirectory()) { let n = 0, last = 0; try { for (const f of await fsp.readdir(path.join(reports, e.name))) { const s = await fsp.stat(path.join(reports, e.name, f)); if (s.isFile()) { n++; last = Math.max(last, s.mtimeMs); } } } catch { /* unreadable */ } out.set(e.name.toLowerCase(), { name: e.name, files: n, last }); }
    for (const x of L) { const k = x.name.toLowerCase(), o = out.get(k); if (o) o.last = Math.max(o.last, x.at || 0); else out.set(k, { name: x.name, files: 0, last: x.at || 0 }); }
    return [...out.values()].sort((a, b) => b.last - a.last || a.name.localeCompare(b.name));
  }
  async function current() { const L = await load(), m = await me(), x = find(L, m); if (x && (x.host !== m.host || (!x.hw && m.hw))) { x.host = m.host; if (m.hw) x.hw = m.hw; await save().catch(() => {}); } return x ? x.name : ''; }
  // Reports saved before the PC had a name
  async function adopt(name) {
    const mine = new RegExp(`^${host.replace(/[^\w\- ]/g, '').replace(/[-]/g, '\\-')}-(\\d{4}-\\d\\d-\\d\\d-\\d{6}\\.html|apps\\.txt|battery\\.html|windows-key\\.txt)$`), dir = path.join(reports, name); let n = 0;
    await fsp.mkdir(dir, { recursive: true });
    for (const f of await fsp.readdir(reports)) if (mine.test(f) && !fs.existsSync(path.join(dir, f))) { try { await fsp.rename(path.join(reports, f), path.join(dir, f)); n++; } catch { /* open in another program: it stays where it is */ } }
    return n;
  }
  async function set(input, { sure = false, rename = false } = {}) {
    let name = clean(input); const L = await load(), m = await me(), known = (await names()).map((x) => x.name), old = await current(), hit = same(name, known);
    if (rename) {
      if (!old) throw new Error("This PC doesn't have a name yet.");
      if (hit && hit !== old) throw new Error(`"${hit}" is already used. Pick it from the list instead.`);
      if (!sure) { const s = similar(name, known.filter((x) => x !== old)); if (s) return { ask: 'similar', name: s, typed: name }; }
      if (name !== old) {
        const a = path.join(reports, old), b = path.join(reports, name), mid = `${b}.renaming`;
        if (await isDir(a)) { try { await fsp.rename(a, mid); await fsp.rename(mid, b); } catch (e) { if (await isDir(mid)) await fsp.rename(mid, a).catch(() => {}); throw new Error('Close any open reports from this folder and try again.'); } }
        for (const x of L) if (x.name === old) x.name = name; await save();
      }
      return { ok: true, name, moved: 0 };
    }
    if (hit) name = hit;
    if (!sure) {
      if (!hit) { const s = similar(name, known); if (s) return { ask: 'similar', name: s, typed: name }; }
      const other = L.find((x) => x.name === name && x !== find(L, m) && x.hw && m.hw && x.hw !== m.hw); if (other) return { ask: 'other', name, model: other.model || '' };
    }
    const mine = find(L, m); if (mine) Object.assign(mine, { name, at: Date.now(), model: m.model || mine.model, hw: m.hw || mine.hw, host: m.host }); else L.push({ name, hw: m.hw, host: m.host, model: m.model, at: Date.now() });
    const moved = await adopt(name); await save(); return { ok: true, name, moved };
  }
  return { names, current, set, id: me, pcs: load };
}
module.exports = { PC_ID, hardwareId, clean, similar, same, store };
