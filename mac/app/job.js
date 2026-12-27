// Mac Workbench — one Mac's before and after: a snapshot from the first health check, what the app did since, and how it looks now.
const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const { cmpVer } = require('./lib');
const gb = (n) => (n / 1e9).toFixed(1) + ' GB';
const n = (c, w) => `${c} ${w}${c === 1 ? '' : 's'}`;
const names = (L) => (L.length > 8 ? `${L.slice(0, 8).join(', ')} and ${L.length - 8} more` : L.join(', '));

function snapshot(h) {
  const o = {}, free = arr(h['Free space']).filter((v) => v.size > 0);
  if (free.length) o.free = Object.fromEntries(free.map((v) => [v.id, v.free]));
  if (h['Startup programs'] != null) o.startup = arr(h['Startup programs']).length;
  for (const [k, p] of [['filevault', 'FileVault'], ['gatekeeper', 'Gatekeeper'], ['sip', 'System Integrity Protection'], ['firewall', 'Firewall'], ['online', 'DNS']]) if (h[p] != null) o[k] = !!h[p];
  if (h['Time Machine']) o.tm = !!h['Time Machine'].set;
  if (h['Memory pressure']) o.pressure = h['Memory pressure'].level;
  if (h.macOS && h.macOS.version) o.version = h.macOS.version;
  return o;
}
// good: true better, false worse, null just different or the same
function compare(a, b) {
  const rows = [], add = (what, x, y, good) => rows.push({ what, before: String(x), after: String(y), good: x === y ? null : good });
  const both = (k) => a[k] !== undefined && b[k] !== undefined, on = (v) => (v ? 'On' : 'Off'), P = { 1: 'Enough free', 2: 'Running low', 4: 'Out of memory' };
  if (a.free && b.free) for (const id of Object.keys(b.free)) if (a.free[id] !== undefined) { const d = b.free[id] - a.free[id]; add(`Free space on ${id}`, gb(a.free[id]), gb(b.free[id]), Math.abs(d) < 1e8 ? null : d > 0); }
  if (both('version')) add('macOS', a.version, b.version, cmpVer(b.version, a.version) > 0);
  if (both('startup')) add('Startup items', a.startup, b.startup, b.startup < a.startup);
  for (const [k, w] of [['filevault', 'FileVault'], ['gatekeeper', 'Gatekeeper'], ['sip', 'System Integrity Protection'], ['firewall', 'Firewall']]) if (both(k)) add(w, on(a[k]), on(b[k]), b[k]);
  if (both('tm')) add('Time Machine', a.tm ? 'Set up' : 'Not set up', b.tm ? 'Set up' : 'Not set up', b.tm);
  if (both('pressure')) add('Memory', P[a.pressure] || '?', P[b.pressure] || '?', b.pressure < a.pressure);
  if (both('online')) add('Internet', a.online ? 'Working' : 'Not working', b.online ? 'Working' : 'Not working', b.online);
  return rows;
}
// One plain line for each thing the app did. Returns '' when nothing changed.
function actionText(ch, args, r) {
  const L = arr(r && r.results ? r.results : r), good = L.filter((x) => x && x.ok);
  switch (ch) {
    case 'su:install': return r && r.ok ? `Installed ${n(arr(args[0]).length, 'macOS update')}` : '';
    case 'au:upgrade': return good.length ? `Updated ${n(good.length, 'app')}: ${names(good.map((x) => x.name))}` : '';
    case 'apps:uninstall': return good.length ? `Removed ${names(good.map((x) => x.name))}` : '';
    case 'disk:trash': return r && r.size > 1e6 ? `Moved ${gb(r.size)} to the Trash from Disk space`.replace('0.0 GB', `${Math.round(r.size / 1e6)} MB`) : '';
    case 'junk:clean': { const f = L.reduce((s, x) => s + ((x && x.freed) || 0), 0); return f > 1e6 ? `Cleaned up ${gb(f)} of junk files`.replace('0.0 GB', `${Math.round(f / 1e6)} MB`) : ''; }
    case 'trash:empty': return r && r.items ? 'Emptied the Trash' : '';
    case 'startup:set': return `Turned ${args[1] ? 'on' : 'off'} ${(args[0] && args[0].name) || 'an app'} at startup`;
    case 'bench:install': { const x = good.filter((y) => !y.already); return x.length ? `Installed ${names(x.map((y) => y.name))}` : ''; }
    case 'bench:backup': return r && r.files ? `Copied ${r.user}'s files to another drive: ${r.files} files, ${gb(r.size)}${arr(r.bad).length ? `. Some didn't copy from ${r.bad.join(', ')}` : ''}` : '';
    case 'bench:putBack': return r && r.files ? `Put back ${r.user}'s files: ${r.files} files, ${gb(r.size)}${arr(r.bad).length ? `. Some didn't copy to ${r.bad.join(', ')}` : ''}` : '';
    default: return '';
  }
}
module.exports = { snapshot, compare, actionText };
