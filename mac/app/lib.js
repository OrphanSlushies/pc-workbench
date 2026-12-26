// Mac Workbench — pure helpers (no Electron, no commands), so they can be tested anywhere.
const path = require('path').posix;

const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const cleanLine = (s) => String(s).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').trim();
const shStr = (s) => "'" + String(s).replace(/'/g, "'\\''") + "'";
const asStr = (s) => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';

/* XML property lists, as printed by "plutil -convert xml1", diskutil and ioreg */
const unxml = (s) => s.replace(/&(lt|gt|quot|apos|amp|#\d+|#x[0-9a-f]+);/gi, (m, e) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' }[e.toLowerCase()] || String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10))));
function parsePlist(xml) {
  const rx = /<!--[\s\S]*?-->|<(\/?)(plist|dict|array|key|string|integer|real|true|false|date|data)\b[^>]*?(\/?)>/g;
  const s = String(xml); let m, root, key = null; const stack = [];
  const put = (v) => { const t = stack[stack.length - 1]; if (!t) root = v; else if (Array.isArray(t)) t.push(v); else if (key && key.length) t[key.pop()] = v; };
  key = [];
  while ((m = rx.exec(s))) {
    if (!m[2] || m[2] === 'plist') continue;
    const [, close, tag, self] = m;
    if (tag === 'dict' || tag === 'array') {
      if (close) { stack.pop(); if (!stack.length) return root; } else { const v = tag === 'dict' ? Object.create(null) : []; put(v); if (!self) stack.push(v); else if (!stack.length) return root; }
    } else if (tag === 'true' || tag === 'false') { if (!close) put(tag === 'true'); }
    else if (!close) {
      let t = '';
      if (!self) { const e = s.indexOf(`</${tag}>`, rx.lastIndex); if (e < 0) return root; t = s.slice(rx.lastIndex, e); rx.lastIndex = e + tag.length + 3; }
      if (tag === 'key') key.push(unxml(t)); else put(tag === 'integer' || tag === 'real' ? Number(t) : tag === 'data' ? t.replace(/\s+/g, '') : unxml(t));
      if (!stack.length && root !== undefined) return root;
    }
  }
  return root;
}

function cmpVer(a, b) {
  const num = (x) => parseInt(x, 10) || 0;
  const pa = String(a || '0').split('.').map(num), pb = String(b || '0').split('.').map(num);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return d; }
  return 0;
}

/* which processors a program was built for, from the first bytes of its file */
const CPU = { 0x01000007: 'intel', 0x0100000c: 'arm', 7: 'intel32' };
function machoArchs(b) {
  if (!b || b.length < 8) return [];
  const be = b.readUInt32BE(0), le = b.readUInt32LE(0), out = new Set();
  if (be === 0xcafebabe || be === 0xcafebabf) {
    const n = b.readUInt32BE(4), step = be === 0xcafebabf ? 32 : 20;
    if (n > 0 && n < 12) for (let i = 0; i < n && 8 + i * step + 4 <= b.length; i++) out.add(CPU[b.readUInt32BE(8 + i * step)]);
  } else if (le === 0xfeedfacf || le === 0xfeedface) out.add(CPU[b.readUInt32LE(4)]);
  out.delete(undefined);
  return [...out];
}
const archText = (a) => (!a.length ? '' : a.includes('arm') && a.includes('intel') ? 'Universal' : a.includes('arm') ? 'Apple silicon' : a.includes('intel') ? 'Intel' : '32-bit');

/* macOS releases */
const NAMES = { 13: 'ventura', 14: 'sonoma', 15: 'sequoia', 26: 'tahoe', 27: 'golden_gate' };
const major = (v) => parseInt(v, 10) || 0;
// Homebrew names a build by processor and macOS name, such as arm64_sequoia
const caskTag = (osVersion, arch) => { const n = NAMES[major(osVersion)]; return n ? (arch === 'arm64' ? `arm64_${n}` : n) : ''; };
// Apple patches the newest three. A new one arrives each September, and 26 followed 15.
function oldestPatched(now = new Date()) {
  const newest = now.getFullYear() - 2000 + (now.getMonth() >= 8 ? 1 : 0), o = newest - 2;
  return o >= 26 ? o : o - 10;
}

/* "softwareupdate -l" */
function parseUpdates(text) {
  const out = [];
  let cur = null;
  for (const raw of String(text).split(/\r?\n/)) {
    const l = raw.match(/^\s*\*\s*Label:\s*(.+?)\s*$/);
    if (l) { cur = { id: l[1], title: l[1], version: '', size: 0, restart: false, recommended: false }; out.push(cur); continue; }
    if (!cur || !/Title:/.test(raw)) continue;
    const g = (k) => ((raw.match(new RegExp(`${k}:\\s*([^,]*)`)) || [])[1] || '').trim();
    cur.title = g('Title') || cur.id; cur.version = g('Version'); cur.size = (parseInt(g('Size'), 10) || 0) * 1024;
    cur.recommended = /YES/i.test(g('Recommended')); cur.restart = /restart/i.test(g('Action'));
    cur.major = /^macOS/i.test(cur.title);
  }
  return out;
}
function parseInstallers(text) {
  return [...String(text).matchAll(/^\*\s*Title:\s*(.+?),\s*Version:\s*([\d.]+),\s*Size:\s*(\d+)K[^\n]*/gm)].map((m) => ({ title: m[1], version: m[2], size: Number(m[3]) * 1024, build: (m[0].match(/Build:\s*(\w+)/) || [])[1] || '' }));
}

/* "last reboot shutdown": a start with no shutdown before it means the Mac lost power or froze */
function suddenShutdowns(text, now = new Date(), days = 30) {
  const L = [], M = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
  for (const line of String(text).split(/\r?\n/)) {
    const m = line.match(/^(reboot|shutdown)\b.*?\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s+([A-Z][a-z]{2})\s+(\d+)\s+(\d+):(\d+)/);
    if (!m) continue;
    let d = new Date(now.getFullYear(), M.indexOf(m[2]), +m[3], +m[4], +m[5]);
    if (d - now > 2 * 864e5) d = new Date(now.getFullYear() - 1, M.indexOf(m[2]), +m[3], +m[4], +m[5]);
    L.push({ kind: m[1], at: +d });
  }
  let n = 0; // newest first
  for (let i = 0; i + 1 < L.length; i++) if (L[i].kind === 'reboot' && L[i + 1].kind === 'reboot' && now - L[i].at < days * 864e5) n++;
  return L.length ? n : null;
}

/* launchctl print-disabled */
function parseDisabled(text) {
  const o = Object.create(null);
  for (const m of String(text).matchAll(/"([^"]+)"\s*=>\s*(disabled|enabled|true|false)/g)) o[m[1]] = m[2] === 'disabled' || m[2] === 'true';
  return o;
}

/* what may be moved to the Trash with an app: only things inside these folders, and never the folders themselves */
const APP_ROOTS = (home) => ['/Applications', '/Applications/Utilities', path.join(home, 'Applications')];
const LEFT_ROOTS = (home) => ['Application Support', 'Caches', 'Preferences', 'Containers', 'Saved Application State', 'HTTPStorages', 'WebKit', 'Logs', 'LaunchAgents', 'Application Scripts', 'Cookies'].map((x) => path.join(home, 'Library', x));
const GENERIC = new Set(['apple', 'google', 'microsoft', 'adobe', 'mozilla', 'com.apple', 'crashreporter', 'dock', 'addressbook', 'icloud', 'mobilesync', 'byhost', 'metadata', 'cloudkit', 'homebrew', 'steam', 'knowledge', 'accounts']);
function safeToTrash(p, home) {
  const s = String(p || ''), n = path.normalize(s);
  if (!n.startsWith('/') || n !== s || /\/$/.test(n)) return false;
  const dir = path.dirname(n), base = path.basename(n);
  if (!base || base.startsWith('.')) return false;
  if (/\.app$/i.test(base) && (APP_ROOTS(home).includes(dir) || APP_ROOTS(home).some((r) => path.dirname(dir) === r && !/\.app$/i.test(dir)))) return true;
  if (!LEFT_ROOTS(home).includes(dir)) return false;
  return !/^(com\.apple\.|group\.com\.apple)/i.test(base) && !GENERIC.has(base.toLowerCase());
}
// names of leftovers that belong to one app, judged by its bundle id or its exact name
function ownsLeftover(app, name) {
  const id = String(app.id || '').toLowerCase(), n = String(name).toLowerCase().replace(/\.(plist|savedstate|binarycookies)$/g, '');
  if (id && id.split('.').length > 2 && (n === id || n.startsWith(id + '.'))) return true;
  return n === String(app.name || '').toLowerCase() && n.length > 3 && !GENERIC.has(n);
}

// Disk space: why something can't go to the Trash from there. '' means it can. Only places that hold the owner's own files are allowed.
const PACKAGE = /\.(app|photoslibrary|aplibrary|photoboothlibrary|musiclibrary|tvlibrary|imovielibrary|fcpbundle|theater|logicx|band|bundle|framework|sparsebundle|vmwarevm|pvm|utm)$/i;
const LIB_OK = new Set(['Caches', 'Logs', 'Developer', 'Application Support']), DOT_OK = new Set(['.cache', '.npm', '.gradle', '.m2', '.ollama', '.lmstudio']);
const KEEP_SUPPORT = /^(com\.apple\..*|AddressBook|CallHistory.*|CloudDocs|MobileSync|FileProvider|SyncServices|Knowledge|iCloud|Dock|Mac Workbench)$/i;
function trashBlock(p, home) {
  const s = String(p || ''), P = s.split('/').slice(1), SYS = 'macOS or an app needs this, so it stays.';
  if (!s.startsWith('/') || path.normalize(s) !== s || !P[P.length - 1]) return SYS;
  const pack = P.slice(0, -1).find((x) => PACKAGE.test(x)); if (pack) return `It's part of ${pack}. Deleting pieces of it would break it.`;
  if (P.some((x) => /^(Mac Workbench\.app|Mac Workbench Data)$/i.test(x))) return 'Mac Workbench is using this.';
  if (P.some((x) => /\.(backupdb|backupbundle|previous|inprogress)$/i.test(x))) return 'This is a Time Machine backup. Manage it in System Settings.';
  if (/\.(photoslibrary|aplibrary)$/i.test(s)) return 'This is a photo library. To remove it, use Finder.';
  if (P[0] === 'Volumes') return P.length < 3 || P[2].startsWith('.') ? 'This is part of the drive itself.' : '';
  if (P[0] === 'Applications') return 'Use Installed apps to remove an app.';
  if (P[0] === 'Users' && P[1] === 'Shared') return P.length < 3 ? SYS : '';
  if (!s.startsWith(home + '/')) return P[0] === 'Users' ? 'This belongs to another account.' : SYS;
  const h = s.slice(home.length + 1).split('/');
  if (h[0] === '.Trash') return "It's already in the Trash. Empty it under Clean up.";
  if (h[0] === 'Library') {
    if (/^(Mobile Documents|CloudStorage)$/.test(h[1])) return 'This is cloud storage, so deleting it here would delete it everywhere. Use Finder.';
    if (h[1] === 'Application Support' && h[2] === 'MobileSync') return 'These are iPhone and iPad backups. Manage them in Finder.';
    return h.length < 3 || !LIB_OK.has(h[1]) || KEEP_SUPPORT.test(h[2]) ? SYS : '';
  }
  if (h[0].startsWith('.')) return DOT_OK.has(h[0]) ? '' : SYS;
  if (h[0] === 'Applications' && /\.app$/i.test(s)) return 'Use Installed apps to remove an app.';
  return h.length === 1 && /^(Desktop|Documents|Downloads|Movies|Music|Pictures|Public|Applications)$/.test(h[0]) ? 'This folder belongs to the account. Open it to delete things inside.' : '';
}

module.exports = { trashBlock, arr, cleanLine, shStr, asStr, parsePlist, cmpVer, machoArchs, archText, NAMES, major, caskTag, oldestPatched, parseUpdates, parseInstallers, suddenShutdowns, parseDisabled, safeToTrash, ownsLeftover, LEFT_ROOTS, APP_ROOTS };
