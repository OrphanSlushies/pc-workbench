// PC Workbench — one PC's before and after: a snapshot from the first health check, what the app did since, and how it looks now.
const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const gb = (n) => (n / 1073741824).toFixed(1) + ' GB';
const n = (c, w) => `${c} ${w}${c === 1 ? '' : 's'}`;
const names = (L) => (L.length > 8 ? `${L.slice(0, 8).join(', ')} and ${L.length - 8} more` : L.join(', '));

function snapshot(h) {
  const o = {}, free = arr(h['Free space']).filter((v) => v.size > 0);
  if (free.length) o.free = Object.fromEntries(free.map((v) => [v.id, v.free]));
  // called "startup" up to 2.10.0, which also counted the ones turned off, so those counts aren't compared
  if (h['Startup programs'] != null) o.startupOn = arr(h['Startup programs']).filter((x) => x.on).length;
  // called "devices" up to 2.2.1, which counted one too many on a PC with none, so those counts aren't compared
  if (h.Devices != null) o.badDevices = arr(h.Devices).filter((d) => d.code !== 22).length;
  if (h['Microsoft Defender'] != null) o.defender = !!h['Microsoft Defender'];
  if (h.Activation != null) o.activated = !!h.Activation;
  if (h.DNS != null) o.online = !!h.DNS;
  if (h.Reboot != null) o.restart = !!h.Reboot;
  if (h.Windows && h.Windows.build) o.build = h.Windows.build;
  if (h.Computer && h.Computer.mem) o.mem = Math.round(h.Computer.mem / 1073741824);
  return o;
}
// good: true better, false worse, null just different or the same
function compare(a, b) {
  const rows = [], add = (what, x, y, good) => rows.push({ what, before: String(x), after: String(y), good: x === y ? null : good });
  const both = (k) => a[k] !== undefined && b[k] !== undefined;
  if (a.free && b.free) for (const id of Object.keys(b.free)) if (a.free[id] !== undefined) { const d = b.free[id] - a.free[id]; add(`Free space on ${id}`, gb(a.free[id]), gb(b.free[id]), Math.abs(d) < 1e8 ? null : d > 0); }
  if (both('startupOn')) add('Startup apps turned on', a.startupOn, b.startupOn, b.startupOn < a.startupOn);
  if (both('badDevices')) add('Devices with problems', a.badDevices, b.badDevices, b.badDevices < a.badDevices);
  if (both('defender')) add('Microsoft Defender', a.defender ? 'On' : 'Off', b.defender ? 'On' : 'Off', a.defender === b.defender ? null : b.defender);
  if (both('activated')) add('Windows activated', a.activated ? 'Yes' : 'No', b.activated ? 'Yes' : 'No', b.activated);
  if (both('online')) add('Internet', a.online ? 'Working' : 'Not working', b.online ? 'Working' : 'Not working', b.online);
  if (both('restart')) add('Restart waiting', a.restart ? 'Yes' : 'No', b.restart ? 'Yes' : 'No', !b.restart);
  if (both('build')) add('Windows build', a.build, b.build, b.build > a.build);
  if (both('mem')) add('Memory', `${a.mem} GB`, `${b.mem} GB`, b.mem > a.mem);
  return rows;
}
const missed = (r) => [...arr(r.bad), ...arr(r.left).map((x) => x.name)];
// "Security Intelligence Update for Microsoft Defender Antivirus - KB2267602 (Version 1.4) - Current Channel (Broad)" without the last two parts
const updateName = (t) => String(t || '').replace(/ - Current Channel.*$/i, '').replace(/ \((Version )?[\d.]+\)/gi, '').replace(/ for x64-based Systems/i, '').trim();
// One plain line for each thing the app did. Returns '' when nothing changed.
function actionText(ch, args, r) {
  const L = arr(r && r.results ? r.results : r), good = L.filter((x) => x && x.ok);
  switch (ch) {
    case 'wu:install': { if (!good.length) return ''; const t = names(good.map((x) => updateName(x.title)).filter(Boolean)); return `Installed ${n(good.length, 'Windows update')}${t ? `: ${t}` : ''}${good.some((x) => x.reboot) ? ' (needs a restart to finish)' : ''}`; }
    case 'wg:upgrade': return good.length ? `Updated ${n(good.length, 'app')}: ${names(good.map((x) => x.name || x.id))}` : '';
    case 'nv:download': return `Opened the NVIDIA ${args[1] || ''} driver installer`.replace('  ', ' ');
    case 'bench:intelGet': return `Opened the Intel ${args[1] || ''} graphics driver installer`.replace('  ', ' ');
    case 'bench:intelDrvGet': return r ? `Opened the Intel ${r.kind} driver installer (${r.version})` : '';
    case 'drv:intel': return 'Installed Intel Driver & Support Assistant';
    case 'junk:clean': case 'temp:clear': { const f = L.reduce((s, x) => s + ((x && x.freed) || 0), 0); return f > 1e6 ? `Cleaned up ${gb(f)} of junk files`.replace('0.0 GB', `${Math.round(f / 1048576)} MB`) : ''; }
    case 'disk:trash': return r && r.name ? `Moved ${r.name} to the Recycle Bin (${r.size > 1e8 ? gb(r.size) : `${Math.max(1, Math.round(r.size / 1048576))} MB`})` : '';
    case 'cache:clear': case 'cache:delete': return r && r.freed > 0 ? `Deleted ${r.freed > 1e8 ? gb(r.freed) : `${Math.max(1, Math.round(r.freed / 1048576))} MB`} of cached files` : '';
    case 'apps:uninstall': return good.length ? `Removed ${names(good.map((x) => x.name))}` : '';
    case 'rb:empty': return 'Emptied the Recycle Bin';
    case 'startup:set': return `Turned ${args[1] ? 'on' : 'off'} ${(args[0] && args[0].name) || 'an app'} at startup`;
    case 'bench:toolInstall': return r && r.ok ? `Installed ${r.name}` : '';
    case 'bench:install': { const x = good.filter((y) => !y.already); return x.length ? `Installed ${names(x.map((y) => y.name))}` : ''; }
    case 'bench:backup': return r && r.files ? `Copied ${args[0]}'s files to another drive: ${r.files} files, ${gb(r.size)}${missed(r).length ? `. Some didn't copy from ${missed(r).join(', ')}` : ''}` : '';
    case 'bench:putBack': return r && r.files ? `Put back ${args[1]}'s files: ${r.files} files, ${gb(r.size)}${arr(r.bad).length ? `. Some didn't copy from ${r.bad.join(', ')}` : ''}` : '';
    case 'bench:encOff': return r && r.ok ? `Turned off encryption on ${r.drive}` : '';
    case 'bench:encAllow': return 'Let Windows encrypt this PC again';
    case 'bench:wifiRun': return "Opened Intel's Wi-Fi driver installer";
    case 'bench:debloat': return 'Opened Win11Debloat';
    case 'bench:drvSave': return r ? `Saved ${n(r.count, 'driver')} to the PC Workbench drive` : '';
    case 'bench:drvFix': case 'bench:drvBack': return r && r.ok ? `Installed drivers saved on the PC Workbench drive` : '';
    default: return '';
  }
}
module.exports = { snapshot, compare, actionText };
