// Mac Workbench — the health check. It only reads. Each part can fail by itself without losing the rest.
const fs = require('fs'), fsp = fs.promises, os = require('os'), path = require('path'), dns = require('dns').promises, net = require('net');
const { run, text, profiler, plistFile } = require('./sh');
const { arr, parsePlist, major, oldestPatched, suddenShutdowns, cmpVer } = require('./lib');

const GB = 1073741824, DAY = 864e5;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const once = (f) => { let p = null, t = 0; return () => (p && Date.now() - t < 20000 ? p : ((t = Date.now()), (p = f()))); };
const hardware = once(async () => (await profiler('SPHardwareDataType'))[0] || {});
const power = once(() => profiler('SPPowerDataType'));

async function isArm() { return (await text('/usr/sbin/sysctl', ['-n', 'hw.optional.arm64'])) === '1'; }

/* crash reports: kernel panics, and apps that keep crashing */
const REPORTS = ['/Library/Logs/DiagnosticReports', path.join(os.homedir(), 'Library/Logs/DiagnosticReports')];
const isPanic = (n) => /\.panic$|^panic-(full|base)|^Kernel[-_]/i.test(n);
async function reports(since) {
  const out = []; let read = 0;
  for (const d of REPORTS) for (const sub of [d, path.join(d, 'Retired')]) {
    let names; try { names = await fsp.readdir(sub); if (sub === d) read++; } catch { continue; }
    for (const n of names) { try { const s = await fsp.stat(path.join(sub, n)); if (s.isFile() && s.mtimeMs > since) out.push({ name: n, file: path.join(sub, n), at: s.mtimeMs }); } catch { /* gone */ } }
  }
  if (!read) throw new Error('Unreadable');
  return out;
}
async function crashes(list) {
  const by = {};
  for (const r of list.filter((x) => /\.ips$/.test(x.name) && !isPanic(x.name)).slice(0, 400)) {
    try {
      const fh = await fsp.open(r.file), b = Buffer.alloc(2048); await fh.read(b, 0, 2048, 0); await fh.close();
      const j = JSON.parse(b.toString('utf8').split('\n')[0]); if (String(j.bug_type) !== '309') continue; // 309 = an app crashed
      const n = j.app_name || j.name || r.name; if (!j.is_first_party) by[n] = (by[n] || 0) + 1; // Apple's own background programs can't be reinstalled
    } catch { /* another kind of report */ }
  }
  return Object.entries(by).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
}

function parseBattery(sp, reg) {
  const b = arr(sp).find((x) => x.sppower_battery_health_info || x.sppower_battery_charge_info), r = arr(reg)[0];
  if (!b && !r) return null;
  const hi = (b && b.sppower_battery_health_info) || {}, ch = (b && b.sppower_battery_charge_info) || {};
  const pct = parseInt(hi.sppower_battery_health_maximum_capacity, 10) || 0, design = (r && r.DesignCapacity) || 0;
  const full = r ? r.NominalChargeCapacity || r.AppleRawMaxCapacity || (r.MaxCapacity > 100 ? r.MaxCapacity : 0) || 0 : 0;
  return { design, full, pct: pct || (design && full ? Math.min(100, Math.round((100 * full) / design)) : null), cycles: Number(hi.sppower_battery_cycle_count) || (r && r.CycleCount) || 0,
    condition: hi.sppower_battery_health || '', charge: ch.sppower_battery_state_of_charge != null ? Number(ch.sppower_battery_state_of_charge) : r && r.MaxCapacity ? Math.round((100 * r.CurrentCapacity) / r.MaxCapacity) : null, plugged: r ? !!r.ExternalConnected : null };
}
async function battery() {
  const [sp, io] = await Promise.all([power().catch(() => []), run('/usr/sbin/ioreg', ['-a', '-r', '-c', 'AppleSmartBattery'])]);
  return parseBattery(sp, io.out.includes('<plist') ? parsePlist(io.out) : null);
}

const good = (s) => /^(verified|ok|passed)$/i.test(s || ''), noSmart = (s) => !s || /not supported|unknown/i.test(s);
function parseDrives(L) {
  return L.flatMap((c) => arr(c._items)).filter((d) => d.size_in_bytes || d.smart_status).map((d) => ({ name: String(d.device_model || d._name || 'Drive').trim(), size: Number(d.size_in_bytes) || 0, smart: d.smart_status || '', health: noSmart(d.smart_status) ? 'Not reported' : good(d.smart_status) ? 'Healthy' : d.smart_status, media: d.spsata_medium_type === 'Rotational' ? 'hard drive' : 'SSD' }));
}
function parseVolumes(L) {
  const root = L.find((v) => v.mount_point === '/');
  return L.filter((v) => v.size_in_bytes > 0 && v.writable !== 'no' && !/disk image/i.test((v.physical_drive && v.physical_drive.protocol) || '') && (v.mount_point === '/System/Volumes/Data' || /^\/Volumes\//.test(v.mount_point || '')))
    .map((v) => ({ id: v.mount_point === '/System/Volumes/Data' ? (root ? root._name : String(v._name).replace(/ - Data$/, '')) : v._name, main: v.mount_point === '/System/Volumes/Data', mount: v.mount_point, size: v.size_in_bytes, free: v.free_space_in_bytes }));
}
function parseMemory(L, mem) {
  const top = L[0] || {}, items = arr(top._items).filter((d) => d.dimm_size && !/empty/i.test(d.dimm_size));
  if (!items.length) return { slots: false, rows: [], type: top.dimm_type || '', mem };
  return { slots: true, upgradeable: /^yes$/i.test(top.is_memory_upgradeable || ''), mem, rows: items.map((d) => ({ slot: d._name, size: d.dimm_size, speed: d.dimm_speed, type: d.dimm_type, status: d.dimm_status })) };
}

const reach = (host, port = 443, ms = 6000) => new Promise((res) => { const s = net.connect({ host, port, timeout: ms }); const end = (v) => { s.destroy(); res(v); }; s.on('connect', () => end(true)); s.on('error', () => end(false)); s.on('timeout', () => end(false)); });

/* part name -> how to read it. The guide asks for single parts by name. */
const PARTS = {
  macOS: async () => { const [v, b, k] = await Promise.all([text('/usr/bin/sw_vers', ['-productVersion']), text('/usr/bin/sw_vers', ['-buildVersion']), text('/usr/sbin/sysctl', ['-n', 'kern.boottime'])]); const s = k.match(/sec = (\d+)/); if (!v) throw new Error('No version'); return { version: v, build: b, boot: s ? new Date(s[1] * 1000).toISOString() : '' }; },
  Installed: async () => { const s = await fsp.stat('/var/db/.AppleSetupDone'); return new Date(Math.min(s.birthtimeMs || s.mtimeMs, s.mtimeMs)).toISOString(); },
  Computer: async () => { const [h, arm] = await Promise.all([hardware(), isArm()]); return { name: h.machine_name || 'Mac', model: h.machine_model || '', serial: h.serial_number || '', chip: h.chip_type || (await text('/usr/sbin/sysctl', ['-n', 'machdep.cpu.brand_string'])), arm, mem: os.totalmem(), lock: h.activation_lock_status ? /enabled/.test(h.activation_lock_status) : null }; },
  Graphics: async () => (await profiler('SPDisplaysDataType')).map((g) => g.sppci_model || g._name).filter(Boolean),
  Memory: async () => parseMemory(await profiler('SPMemoryDataType'), os.totalmem()),
  'Memory pressure': async () => { const [l, s] = await Promise.all([text('/usr/sbin/sysctl', ['-n', 'kern.memorystatus_vm_pressure_level']), text('/usr/sbin/sysctl', ['-n', 'vm.swapusage'])]); const m = s.match(/used = ([\d.]+)M/); if (!l) throw new Error('No answer'); return { level: Number(l), swap: m ? Number(m[1]) * 1048576 : 0 }; },
  Drives: async () => { const L = await Promise.all(['SPNVMeDataType', 'SPSerialATADataType'].map((t) => profiler(t).catch(() => []))); const d = parseDrives(L.flat()); if (!d.length) throw new Error('No drives listed'); return d; },
  'Free space': async () => parseVolumes(await profiler('SPStorageDataType')),
  Panics: async () => (await reports(Date.now() - 30 * DAY)).filter((r) => isPanic(r.name)).length,
  'App crashes': async () => crashes(await reports(Date.now() - 30 * DAY)),
  'Sudden shutdowns': async () => { const n = suddenShutdowns(await text('/usr/bin/last', ['-100', 'reboot', 'shutdown'])); if (n == null) throw new Error('No history'); return n; },
  Battery: battery,
  FileVault: async () => { const t = await text('/usr/bin/fdesetup', ['status']); if (!/FileVault is/i.test(t)) throw new Error('No answer'); return /FileVault is On/i.test(t); },
  Gatekeeper: async () => { const r = await run('/usr/sbin/spctl', ['--status']); if (!/assessments/.test(r.out + r.err)) throw new Error('No answer'); return /enabled/.test(r.out + r.err); },
  'System Integrity Protection': async () => { const t = await text('/usr/bin/csrutil', ['status']); if (!/status/.test(t)) throw new Error('No answer'); return /status: enabled/.test(t); },
  Firewall: async () => { const t = await text('/usr/libexec/ApplicationFirewall/socketfilterfw', ['--getglobalstate']); if (!/State/.test(t)) throw new Error('No answer'); return !/State = 0/.test(t); },
  XProtect: async () => { for (const p of ['/private/var/protected/xprotect/XProtect.bundle', '/Library/Apple/System/Library/CoreServices/XProtect.bundle']) { try { return String((await plistFile(`${p}/Contents/Info.plist`)).CFBundleShortVersionString || ''); } catch { /* try the next place */ } } throw new Error('Not found'); },
  Management: async () => { const t = await text('/usr/bin/profiles', ['status', '-type', 'enrollment']); if (!/MDM enrollment/.test(t)) throw new Error('No answer'); return /MDM enrollment:\s*Yes/i.test(t); },
  'Time Machine': async () => { const r = await run('/usr/bin/tmutil', ['destinationinfo', '-X'], { timeout: 20000 }); const d = arr((parsePlist(r.out) || {}).Destinations); if (!d.length) return { set: false, last: '' }; const l = (await text('/usr/bin/tmutil', ['latestbackup'], { timeout: 20000 })).match(/(\d{4})-(\d\d)-(\d\d)-(\d\d)(\d\d)(\d\d)/); return { set: true, name: d[0].Name || '', last: l ? new Date(+l[1], l[2] - 1, +l[3], +l[4], +l[5], +l[6]).toISOString() : '' }; },
  'Startup programs': async () => { const out = []; for (const d of [path.join(os.homedir(), 'Library/LaunchAgents'), '/Library/LaunchAgents', '/Library/LaunchDaemons']) { try { out.push(...(await fsp.readdir(d)).filter((n) => n.endsWith('.plist') && !n.startsWith('com.apple.')).map((n) => n.slice(0, -6))); } catch { /* not there */ } } return out; },
  Internet: async () => (await reach('1.1.1.1')) || reach('17.253.144.10'), // Cloudflare, then Apple, by number so names don't matter
  DNS: async () => { try { await Promise.race([dns.lookup('www.apple.com'), new Promise((_, r) => setTimeout(() => r(new Error('slow')), 8000))]); return true; } catch { return false; } },
};
const GROUPS = [['Reading hardware…', ['macOS', 'Installed', 'Computer', 'Graphics', 'Memory', 'Memory pressure', 'Battery']], ['Checking drives…', ['Drives', 'Free space', 'Time Machine']], ['Looking for crashes…', ['Panics', 'App crashes', 'Sudden shutdowns']], ['Checking security…', ['FileVault', 'Gatekeeper', 'System Integrity Protection', 'Firewall', 'XProtect', 'Management', 'Startup programs']], ['Testing the internet…', ['Internet', 'DNS']]];

async function check(only, say = () => {}) {
  const h = { pc: os.hostname().replace(/\.local$/, ''), unread: [] };
  for (const [msg, parts] of GROUPS) {
    const want = parts.filter((p) => !only || only.includes(p)); if (!want.length) continue; say(msg);
    await Promise.all(want.map(async (p) => { try { h[p] = await PARTS[p](); } catch { h.unread.push(p); } }));
  }
  return h;
}

function findings(h, now = Date.now()) {
  const f = [], add = (level, t, go) => f.push({ level, text: t, go: go || '' });
  for (const d of arr(h.Drives)) if (!['Healthy', 'Not reported'].includes(d.health)) add('fix', `Drive "${d.name}" reports ${d.health}. Back up now, before any repair.`, 'backup');
  for (const v of arr(h['Free space'])) { const p = Math.round((100 * v.free) / v.size); if (p < 10) add(v.main ? 'fix' : 'check', `${v.id} has only ${p}% free.`, v.main ? 'clean' : ''); else if (p < 15 && v.main) add('check', `${v.id} has ${p}% free.`, 'clean'); }
  if (h.Panics > 0) add('fix', `${h.Panics} kernel panic${h.Panics === 1 ? '' : 's'} in the last 30 days. The whole Mac crashed and restarted. Unplug accessories, update macOS, then run Apple Diagnostics.`, 'repair');
  if (h['Sudden shutdowns'] > 0) add('check', `${h['Sudden shutdowns']} sudden shutdown${h['Sudden shutdowns'] === 1 ? '' : 's'} in the last 30 days. Check the battery, charger and heat.`, 'hw');
  for (const a of arr(h['App crashes']).filter((x) => x.count >= 3).slice(0, 3)) add('check', `${a.name} crashed ${a.count} times in the last 30 days. Update or reinstall it.`, 'au');
  const b = h.Battery;
  if (b && /service|replace|poor|check/i.test(b.condition)) add('fix', `macOS says the battery needs service (${b.condition}).`, 'hw'); else if (b && b.pct && b.pct < 80) add('check', `The battery holds ${b.pct}% of its original charge. Apple suggests a new one below 80%.`, 'hw');
  if (h['Memory pressure'] && h['Memory pressure'].level >= 4) add('fix', 'The Mac is out of memory right now. Close apps or browser tabs.'); else if (h['Memory pressure'] && h['Memory pressure'].level === 2) add('check', 'Memory is running low. Close apps or browser tabs you aren\'t using.');
  if (h.Computer && h.Computer.mem / GB < 7.5) add('check', `Only ${Math.round(h.Computer.mem / GB)} GB of memory. This is a likely cause of slowness.`);
  if (h['System Integrity Protection'] === false) add('fix', 'System Integrity Protection is off, so malware could change macOS itself. Turn it on from Recovery: Utilities > Terminal, then type csrutil enable.');
  if (h.Gatekeeper === false) add('fix', 'Gatekeeper is off, so apps open without being checked. Turn it on in Privacy & Security.');
  if (h.FileVault === false && b) add('check', 'FileVault is off, so anyone with this laptop could read its files.', 'backup');
  if (h.Management) add('check', 'This Mac is managed by a company or school. If it was bought used, ask the seller to remove it.');
  if (h['Time Machine'] && !h['Time Machine'].set) add('check', 'Time Machine isn\'t set up, so there is no automatic backup.', 'backup');
  else if (h['Time Machine'] && h['Time Machine'].last) { const d = Math.floor((now - new Date(h['Time Machine'].last)) / DAY); if (d > 14) add('check', `The last Time Machine backup is ${d} days old.`, 'backup'); }
  if (h.macOS) {
    if (h.macOS.boot) { const d = Math.floor((now - new Date(h.macOS.boot)) / DAY); if (d >= 14) add('check', `Not restarted for ${d} days.`); }
    if (major(h.macOS.version) < oldestPatched(new Date(now))) add('check', `macOS ${h.macOS.version} is too old to get Apple's security updates.`, 'su');
  }
  if (h.DNS === false) add('fix', h.Internet ? "Connected, but website names don't resolve (DNS). Try Clear the DNS cache." : 'No internet connection.', 'repair');
  return f.sort((x, y) => (x.level === 'fix' ? 0 : 1) - (y.level === 'fix' ? 0 : 1));
}

const yes = (v, a = 'On', b = 'Off') => (v == null ? '' : v ? a : b);
function healthTables(h) {
  const o = h.macOS || {}, c = h.Computer || {}, m = h.Memory || { rows: [] }, p = h['Memory pressure'], b = h.Battery, tm = h['Time Machine'], g = (n) => (n / GB).toFixed(0);
  const T = [
    { title: 'Computer', rows: [['Name', h.pc], ['Model', [c.name, c.model && `(${c.model})`].filter(Boolean).join(' ')], ['Processor', c.chip], ['Type', c.arm == null ? '' : c.arm ? 'Apple silicon' : 'Intel. macOS 26 Tahoe is the last version for Intel Macs.'], ['Graphics', arr(h.Graphics).join(', ')], ['macOS', o.version ? `${o.version} (${o.build})` : ''], ['Serial number', c.serial], ['Activation Lock', yes(c.lock)], ['Last start', o.boot ? new Date(o.boot).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }) : '']] },
    { title: 'Memory', rows: [['Size', c.mem ? `${Math.round(c.mem / GB)} GB` : ''], ...(m.slots ? m.rows.map((x) => [x.slot, `${x.size}, ${x.speed}`]) : []), ['Upgrade', !h.Memory ? '' : m.slots && m.upgradeable ? 'Can be upgraded' : 'Built in, so it can\'t be upgraded'], ['Right now', p ? `${{ 1: 'Enough free', 2: 'Running low', 4: 'Out of memory' }[p.level] || 'Unknown'}, ${(p.swap / GB).toFixed(1)} GB moved to the drive` : '']] },
    { title: 'Drives', rows: [...arr(h.Drives).map((d) => [d.name, `${(d.size / 1e9).toFixed(0)} GB ${d.media}, health: ${d.health}`]), ...arr(h['Free space']).map((v) => [v.id, `${(v.free / 1e9).toFixed(0)} GB free of ${(v.size / 1e9).toFixed(0)} GB`]), ['Time Machine', !tm ? '' : !tm.set ? 'Not set up' : tm.last ? `Last backup ${tm.last.slice(0, 10)}` : 'Set up. Last backup unknown.']] },
    { title: 'Security', rows: [['FileVault', yes(h.FileVault)], ['Gatekeeper', yes(h.Gatekeeper)], ['System Integrity Protection', yes(h['System Integrity Protection'])], ['Firewall', yes(h.Firewall)], ['XProtect', h.XProtect ? `Version ${h.XProtect}` : ''], ['Managed by an organization', yes(h.Management, 'Yes', 'No')]] },
    { title: 'Startup programs', rows: [['Count', h['Startup programs'] ? String(h['Startup programs'].length) : ''], ['Names', arr(h['Startup programs']).join(', ')]] },
  ];
  if (b) T.splice(3, 0, { title: 'Battery', rows: [['Holds', b.pct ? `${b.pct}% of its original charge` : ''], ['Charge cycles', b.cycles ? String(b.cycles) : ''], ['Condition', b.condition]] });
  return T;
}

/* the saved report */
function changesHtml(j) {
  if (!j || !(j.rows || []).length) return '';
  const day = (t) => esc(new Date(t).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }));
  return `<h2>Before and after</h2><table><tr><td></td><td><b>${day(j.at)}</b></td><td><b>Now</b></td></tr>${j.rows.map((r) => `<tr><td>${esc(r.what)}</td><td>${esc(r.before)}</td><td${r.good === true ? ' class="up"' : r.good === false ? ' class="down"' : ''}>${esc(r.after)}</td></tr>`).join('')}</table>${j.log.length ? `<h2>What was done</h2><ul>${j.log.map((x) => `<li>${day(x.at)}: ${esc(x.text)}</li>`).join('')}</ul>` : ''}`;
}
function testsHtml(j, TESTS) {
  const L = Object.entries((j && j.tests) || {}).filter(([k]) => TESTS[k]);
  return L.length ? `<h2>Hardware tests</h2><table>${L.map(([k, r]) => `<tr><td>${esc(TESTS[k])}</td><td><span class="${r.ok ? 'up' : 'down'}">${r.ok ? 'Works' : 'Problem'}</span>${r.note ? `. ${esc(r.note)}` : ''}</td></tr>`).join('')}</table>` : '';
}
function reportHtml(h, version, j, TESTS, when = new Date()) {
  const css = 'body{font:15px/1.5 -apple-system,"Helvetica Neue",Arial,sans-serif;max-width:900px;margin:32px auto;padding:0 16px;color:#1b2430}h1{margin-bottom:0}h2{margin:28px 0 8px;font-size:18px}table{border-collapse:collapse;width:100%}td{border-top:1px solid #dde3ea;padding:6px 8px 6px 0;vertical-align:top;word-break:break-word}td:first-child{width:34%;color:#55616f}.f{padding:8px 12px;margin:6px 0;border-radius:6px}.fix{background:#fde4e1}.check{background:#fff1cf}.good{background:#def3e4}.up{color:#157347;font-weight:600}.down{color:#b3261e;font-weight:600}@media print{body{margin:0}}';
  const f = findings(h), un = arr(h.unread);
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Mac health report</title><style>${css}</style></head><body><h1>Mac health report</h1><p>${esc(h.pc)}, ${esc(when.toLocaleString('en-US', { dateStyle: 'long', timeStyle: 'short' }))}</p>${changesHtml(j)}${testsHtml(j, TESTS)}<h2>${j && j.log.length ? 'What still needs attention' : 'What needs attention'}</h2>${
    f.length ? f.map((x) => `<div class="f ${x.level}"><b>${x.level === 'fix' ? 'Fix' : 'Check'}</b>: ${esc(x.text)}</div>`).join('') : '<div class="f good">No problems found in the items checked.</div>'}${un.length ? `<p>Could not read: ${esc(un.join(', '))}.</p>` : ''}${
    healthTables(h).map((t) => `<h2>${esc(t.title)}</h2><table>${t.rows.map((r) => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td></tr>`).join('')}</table>`).join('')}<p>Mac Workbench ${esc(version)}. This check changed no settings on the Mac.</p></body></html>`;
}

module.exports = { PARTS, check, findings, healthTables, reportHtml, battery, parseBattery, parseDrives, parseVolumes, parseMemory, isPanic, isArm, cmpVer };
