// PC Workbench — pure helpers (no Electron), so they can be tested anywhere.
const path = require('path').win32, { StringDecoder } = require('string_decoder');

const cleanLine = (s) => String(s).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/[█▒▓░]+/g, '').replace(/^\s*[-\\|/]\s*$/, '').trim();

/* A program's output arrives in pieces that can end anywhere, even inside a word or a letter. This hands on whole lines only.
 * A progress line ends with \r. SFC writes UTF-16, everything else is read as UTF-8. */
function lineReader(onLine) {
  let dec = null, first = Buffer.alloc(0), rest = '';
  const take = (s) => { const parts = (rest + s).split(/[\r\n]+/); rest = parts.pop(); if (onLine) for (const l of parts) { const c = cleanLine(l); if (c) onLine(c); } return s; };
  return {
    // returns the text that was added
    push(d) {
      if (!dec) { first = Buffer.concat([first, d]); if (first.length < 2) return ''; d = first; dec = new StringDecoder(d[1] === 0 ? 'utf16le' : 'utf8'); }
      return take(dec.write(d));
    },
    end() { const s = dec ? dec.end() : first.toString(); take(s + '\n'); return s; },
  };
}

/* winget table parsing (columns are laid out by display width) */
const isWide = (cp) => (cp >= 0x1100 && cp <= 0x115f) || (cp >= 0x2e80 && cp <= 0xa4cf) || (cp >= 0xac00 && cp <= 0xd7a3) ||
  (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0xfe30 && cp <= 0xfe4f) || (cp >= 0xff00 && cp <= 0xff60) || (cp >= 0xffe0 && cp <= 0xffe6) ||
  (cp >= 0x1f300 && cp <= 0x1faff) || (cp >= 0x20000 && cp <= 0x3fffd);
const dispWidth = (s) => [...s].reduce((n, ch) => n + (isWide(ch.codePointAt(0)) ? 2 : 1), 0);
function sliceCols(line, start, end) {
  let col = 0, out = '';
  for (const ch of line) {
    if (col >= start && (end == null || col < end)) out += ch;
    col += isWide(ch.codePointAt(0)) ? 2 : 1;
  }
  return out.trim();
}

function parseWinget(text) {
  const lines = String(text).split('\n').map((l) => cleanLine(l.split('\r').filter((x) => x.trim()).pop() || ''));
  const rows = [];
  let table = 0;
  for (let i = 1; i < lines.length; i++) {
    if (!/^-{8,}$/.test(lines[i])) continue;
    const header = lines[i - 1];
    const cols = [...header.matchAll(/\S+/g)].map((m) => dispWidth(header.slice(0, m.index)));
    if (cols.length < 4) continue;
    for (let j = i + 1; j < lines.length; j++) {
      const l = lines[j];
      if (!l || /^-{8,}$/.test(l) || dispWidth(l) <= cols[2]) break;
      const cell = (k) => sliceCols(l, cols[k], cols[k + 1]);
      const r = { name: cell(0), id: cell(1), version: cell(2), available: cell(3), source: cols[4] != null ? cell(4) : '', explicit: table > 0 };
      if (r.id && !/\s/.test(r.id) && r.available) rows.push(r);
    }
    table++;
  }
  return rows;
}

// "CrystalDiskMark 9.0.1" -> "CrystalDiskMark". winget cuts long names short with …, so those come from the id instead.
function appName(name, id) {
  const n = String(name || '').trim();
  return (n && !n.endsWith('…') && cleanName(n)) || String(id || '').split('.').slice(1).join(' ') || String(id || '');
}
// Browsers and some apps add an id to their startup entry: "Mozilla-Firefox-308046B0AF4A39CB" -> "Mozilla Firefox"
function startupName(name) {
  const n = String(name || '').replace(/^electron\.app\./, ''), cut = n.replace(/[-_][0-9A-F]{16,}$/i, '');
  return cut === n ? n : cut.replace(/AutoLaunch$/, '').replace(/[-_]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim();
}
// What to call it on the Startup page. Without its id, two copies of Firefox look the same, so the program's own name is used.
function startupLabel(x) {
  const n = String(x.name || ''), short = startupName(n), product = String(x.product || '').trim();
  return (/[-_][0-9A-F]{16,}$/i.test(n) && product) || short || n;
}

/* NVIDIA */
function nvVersion(wmi) { // 32.0.15.6094 -> 560.94
  const d = String(wmi || '').replace(/\./g, '');
  if (d.length < 5) return null;
  const last = d.slice(-5);
  return last.slice(0, 3) + '.' + last.slice(3);
}
function cleanGpuName(name) {
  let n = String(name || '').replace(/^NVIDIA\s+/i, '');
  n = n.replace(/\s+\([A-Z]+\)$/, '').replace(/\s+\d+\s?GB$/i, '').replace(/\s+COLLECTORS EDITION$/i, '').replace(/\s+with Max-Q Design$/i, '');
  return n.replace(/Super/g, 'SUPER').trim();
}
function findPfid(data, name, notebook) {
  const order = notebook ? ['notebook', 'desktop'] : ['desktop', 'notebook'];
  for (const t of order) if (data[t] && data[t][name]) return data[t][name];
  const low = name.toLowerCase();
  for (const t of order) for (const [k, v] of Object.entries(data[t] || {})) if (k.toLowerCase() === low) return v;
  return null;
}
function cmpVer(a, b) {
  const num = (x) => parseInt(x, 10) || 0;
  const pa = String(a || '0').split('.').map(num), pb = String(b || '0').split('.').map(num);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

/* uninstall commands */
function splitCmd(cmd) {
  const s = String(cmd || '').trim();
  let m = s.match(/^"([^"]+)"\s*(.*)$/);
  if (m) return { exe: m[1], args: m[2].trim() };
  m = s.match(/^(.+?\.exe)(?:\s+(.*))?$/i);
  if (m) return { exe: m[1], args: (m[2] || '').trim() };
  m = s.match(/^(\S+)\s*(.*)$/);
  return m ? { exe: m[1], args: m[2].trim() } : { exe: s, args: '' };
}

function uninstallMethod(a) {
  const un = a.uninstall || '';
  const guid = (un.match(/\{[0-9A-F-]{36}\}/i) || (a.msi && String(a.code || '').match(/^\{[0-9A-F-]{36}\}$/i)) || [])[0];
  if (guid && (/msiexec/i.test(un) || a.msi)) return { label: 'Silent (Windows Installer)', msi: guid };
  if (a.quiet) return { label: 'Silent', cmd: a.quiet };
  if (/unins\d{3}\.exe/i.test(un)) return { label: 'Silent (Inno Setup)', cmd: `${un} /VERYSILENT /SUPPRESSMSGBOXES /NORESTART` };
  if (/update\.exe"?\s+--uninstall/i.test(un)) return { label: 'Silent (Squirrel)', cmd: `${un} -s` };
  return { label: "App's own uninstaller (may need a click)", cmd: un };
}

function cleanName(name) {
  return String(name || '').replace(/\(.*?\)/g, '').replace(/\b(x64|x86|64-bit|32-bit|amd64)\b/gi, '')
    .replace(/\s+v?\d+(\.\d+)+.*$/i, '').replace(/[\\/:*?"<>|]/g, '').replace(/\s{2,}/g, ' ').trim();
}

/* folder safety: env = process.env-like object, others = other apps' install folders */
const norm = (p) => path.resolve(String(p || '').replace(/^"+|"+$/g, '').trim()).replace(/[\\/]+$/, '').toLowerCase();
const PROTECTED_NAMES = new Set(['common files', 'windowsapps', 'windows defender', 'windows nt', 'windows mail', 'windows media player', 'windows photo viewer',
  'windows portable devices', 'windows security', 'windows sidebar', 'internet explorer', 'microsoft', 'microsoft.net', 'packages', 'programs', 'temp',
  'modifiablewindowsapps', 'reference assemblies', 'msbuild', 'dotnet', 'windowspowershell', 'uninstall information', 'installshield installation information',
  'package cache', 'nvidia corporation', 'steam', 'steamapps', 'common', 'epic games', 'google', 'mozilla', 'adobe', 'intel', 'amd', 'realtek', 'logitech',
  'microsoft shared', 'system32', 'syswow64', 'desktop', 'documents', 'downloads', 'pictures', 'music', 'videos', 'onedrive']);

function roots(env) {
  const L = env.LOCALAPPDATA, A = env.APPDATA;
  const low = L && path.join(path.dirname(L), 'LocalLow');
  return {
    install: [env.ProgramFiles, env['ProgramFiles(x86)'], env.ProgramW6432, L && path.join(L, 'Programs'), env.ProgramData, L, A, low].filter(Boolean),
    data: [A, L, low, env.ProgramData].filter(Boolean),
  };
}

function safeToDelete(p, env, others = []) {
  if (!p) return false;
  const n = norm(p);
  const parts = n.split('\\').filter(Boolean);
  if (parts.length < 2) return false;
  const under = (base) => base && (n === base || n.startsWith(base + '\\'));
  const win = norm(env.SystemRoot || env.windir || 'C:\\Windows');
  if (under(win)) return false;
  if (env.TEMP && under(norm(env.TEMP))) return false;
  const users = norm((env.SystemDrive || 'C:') + '\\Users');
  const prof = env.USERPROFILE ? norm(env.USERPROFILE) : null;
  if (n === users || (n.startsWith(users + '\\') && parts.length <= 3)) return false; // C:\Users\x
  const rs = [...roots(env).install, ...roots(env).data].map(norm);
  if (rs.includes(n)) return false;
  const inRoot = rs.some((r) => n.startsWith(r + '\\'));
  if (prof && under(prof) && !inRoot) return false; // only AppData inside the profile
  if (n.startsWith(users + '\\') && !inRoot) return false;
  if (!inRoot && parts.length < 3) return false; // e.g. D:\Games is too broad, D:\Games\X is fine
  if (PROTECTED_NAMES.has(parts[parts.length - 1])) return false;
  for (const o of others) {
    if (!o) continue;
    const on = norm(o);
    if (on === n || on.startsWith(n + '\\')) return false;
  }
  return true;
}

// PowerShell hands errors back as XML when a script is passed in encoded form. This keeps just the message.
function psError(text) {
  const t = String(text || ''); if (!t.includes('CLIXML')) return t.trim();
  const un = (x) => x.replace(/_x([0-9A-F]{4})_/gi, (_m, h) => String.fromCharCode(parseInt(h, 16))).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  const all = [...t.matchAll(/<S S="Error">([\s\S]*?)<\/S>/g)].map((m) => un(m[1])).join('');
  const msg = all.split(/\r?\nAt (?:line:|[A-Z]:\\)/)[0].replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').replace(/^[A-Z][a-z]+-\w+ : /, '').trim();
  return msg || 'Windows PowerShell reported an error.';
}
module.exports = { psError, cleanLine, lineReader, parseWinget, nvVersion, cleanGpuName, findPfid, cmpVer, splitCmd, uninstallMethod, cleanName, appName, startupName, startupLabel, norm, roots, safeToDelete };
