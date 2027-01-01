// PC Workbench — health check, repairs, backup, tools, new PC setup and AMD / Intel graphics checks.
const path = require('path');
const fs = require('./diskfs');
const fsp = fs.promises;
const os = require('os');
const { cmpVer, cleanLine } = require('./lib');
const { hashFile } = require('./online');
const iso = require('./iso');
const job = require('./job');
const activity = require('./activity');
const bk = require('./backup');
const drivers = require('./drivers');
const inteldrv = require('./inteldrv');
const hw = require('./hwtest');
const crashes = require('./crashes');
const enc = require('./encrypt');
const winkey = require('./winkey');
const names = require('./names');
const localacct = require('./localacct');
const win11 = require('./win11');
const startup = require('./startup');

const psStr = (s) => "'" + String(s).replace(/'/g, "''") + "'";
const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const gb = (n, d = 0) => (Number(n) / 1073741824).toFixed(d);

/* ───────────────────────── health check (read only) ───────────────────────── */
// An empty part has to be saved as an empty list: Windows PowerShell writes "nothing" as {}, which reads as one nameless item.
const HEALTH = `
$h = @{}; $un = New-Object System.Collections.ArrayList
function Read-Part($n, [scriptblock]$b) { if ($only -and $only -notcontains $n) { return }; try { $v = & $b; if ($null -eq $v) { $v = @() }; $h[$n] = $v } catch { [void]$un.Add($n) } }
function Format-Day($x) { if ($x) { ([datetime]$x).ToString('yyyy-MM-ddTHH:mm:ss') } else { '' } }
function Measure-Event($f) { try { @(Get-WinEvent -FilterHashtable $f -ErrorAction Stop).Count } catch { if ($_.FullyQualifiedErrorId -like 'NoMatchingEventsFound*') { 0 } else { throw } } }
$since = (Get-Date).AddDays(-30)
'@@P Reading hardware…'
Read-Part 'Windows' { $o = Get-CimInstance Win32_OperatingSystem; @{ caption = $o.Caption; build = [int]$o.BuildNumber; boot = (Format-Day $o.LastBootUpTime) } }
Read-Part 'Installed' { Format-Day (Get-CimInstance Win32_OperatingSystem).InstallDate }
Read-Part 'Computer' { $c = Get-CimInstance Win32_ComputerSystem; @{ maker = $c.Manufacturer; model = $c.Model; mem = [double]$c.TotalPhysicalMemory } }
Read-Part 'BIOS' { $b = Get-CimInstance Win32_BIOS; @{ version = $b.SMBIOSBIOSVersion; date = (Format-Day $b.ReleaseDate) } }
Read-Part 'Processor' { [string](Get-CimInstance Win32_Processor | Select-Object -First 1).Name }
Read-Part 'Graphics' { @(Get-CimInstance Win32_VideoController | ForEach-Object { [string]$_.Name }) }
Read-Part 'Memory' { @(Get-CimInstance Win32_PhysicalMemory | ForEach-Object { @{ slot = $_.DeviceLocator; size = [double]$_.Capacity; speed = [int]$_.Speed; form = [int]$_.FormFactor } }) }
Read-Part 'Memory slots' { [int](Get-CimInstance Win32_PhysicalMemoryArray | Measure-Object MemoryDevices -Sum).Sum }
'@@P Checking drives…'
Read-Part 'Drives' { @(Get-PhysicalDisk | ForEach-Object { @{ name = $_.FriendlyName; health = "$($_.HealthStatus)"; size = [double]$_.Size; media = "$($_.MediaType)" } }) }
Read-Part 'Drive wear' { @(Get-PhysicalDisk | ForEach-Object { $d = $_; $r = $d | Get-StorageReliabilityCounter -ErrorAction SilentlyContinue; if ($r) { @{ name = [string]$d.FriendlyName; media = "$($d.MediaType)"; wear = $r.Wear; temp = $r.Temperature; hours = $r.PowerOnHours; bad = $r.ReadErrorsUncorrected } } }) }
Read-Part 'Free space' { @(Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | ForEach-Object { @{ id = $_.DeviceID; size = [double]$_.Size; free = [double]$_.FreeSpace } }) }
Read-Part 'Drive errors' { Measure-Event @{ LogName = 'System'; ProviderName = 'disk'; Level = 1, 2, 3; StartTime = $since } }
'@@P Looking for crashes…'
Read-Part 'Blue screens' { Measure-Event @{ LogName = 'System'; ProviderName = 'Microsoft-Windows-WER-SystemErrorReporting'; Id = 1001; StartTime = $since } }
Read-Part 'Crash codes' { @(Get-WinEvent -FilterHashtable @{ LogName = 'System'; ProviderName = 'Microsoft-Windows-WER-SystemErrorReporting'; Id = 1001; StartTime = $since } -MaxEvents 10 -ErrorAction SilentlyContinue | ForEach-Object { @{ at = (Format-Day $_.TimeCreated); text = [string]$_.Properties[0].Value } }) }
Read-Part 'Sudden shutdowns' { Measure-Event @{ LogName = 'System'; ProviderName = 'Microsoft-Windows-Kernel-Power'; Id = 41; StartTime = $since } }
Read-Part 'Devices' { @(Get-CimInstance Win32_PnPEntity -Filter 'ConfigManagerErrorCode <> 0' | ForEach-Object { @{ name = [string]$_.Name; code = [int]$_.ConfigManagerErrorCode } }) }
'@@P Checking security…'
Read-Part 'Antivirus' { @(Get-CimInstance -Namespace root/SecurityCenter2 -ClassName AntiVirusProduct | ForEach-Object { [string]$_.displayName }) }
Read-Part 'Microsoft Defender' { [bool](Get-MpComputerStatus).RealTimeProtectionEnabled }
Read-Part 'BitLocker' { @(Get-BitLockerVolume | ForEach-Object { @{ drive = $_.MountPoint; on = ("$($_.ProtectionStatus)" -eq 'On') } }) }
Read-Part 'Activation' { $a = Get-CimInstance SoftwareLicensingProduct -Filter "ApplicationID='55c92734-d682-4d71-983e-d6ec3f16059f' AND PartialProductKey IS NOT NULL"; [bool](@($a) | Where-Object { $_.LicenseStatus -eq 1 }) }
Read-Part 'Restore' { $r = Get-ComputerRestorePoint | Sort-Object SequenceNumber | Select-Object -Last 1; if ($r) { Format-Day ([Management.ManagementDateTimeConverter]::ToDateTime($r.CreationTime)) } else { '' } }
${win11.READ.trim()}
'@@P Testing the internet…'
Read-Part 'Internet' { [bool](Test-Connection -ComputerName 1.1.1.1 -Count 2 -Quiet) }
$h['DNS'] = $(try { [bool][System.Net.Dns]::GetHostAddresses('www.microsoft.com') } catch { $false })
$h['Reboot'] = (Test-Path 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Component Based Servicing\\RebootPending') -or (Test-Path 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\WindowsUpdate\\Auto Update\\RebootRequired')
$h['pc'] = $env:COMPUTERNAME; $h['unread'] = @($un)
'@@R ' + (ConvertTo-Json -Compress -Depth 5 -InputObject $h)
`;

function findings(h, now = Date.now()) {
  const f = [];
  // act: a short title for Home's suggested actions. Without one, it's only listed on the Health page.
  const add = (level, text, go, act) => f.push({ level, text, go: go || '', ...(act ? { act } : {}) });
  for (const d of arr(h.Drives)) if (d.health && d.health !== 'Healthy') add('fix', `Drive "${d.name}" reports ${d.health}. Back up now, before any repair.`, 'backup', 'Back up this PC now');
  for (const d of arr(h['Drive wear'])) {
    if (d.wear >= 80 && d.wear <= 255) add(d.wear >= 100 ? 'fix' : 'check', `Drive "${d.name}" has used ${d.wear}% of its rated life.${d.wear >= 100 ? ' Back up now and plan to replace it.' : ' Keep a backup and plan ahead.'}`, 'backup', d.wear >= 100 ? 'Back up this PC now' : 'Keep a backup of this PC');
    if (d.bad > 0) add('fix', `Drive "${d.name}" couldn't read some data (${Number(d.bad).toLocaleString('en-US')} errors). Back up now, before any repair.`, 'backup', 'Back up this PC now');
    if (d.temp >= (d.media === 'HDD' ? 55 : 70) && d.temp < 120) add('check', `Drive "${d.name}" is hot: ${d.temp} °C. Check the fans and vents.`, '', 'Cool the drive down');
  }
  if (h['Drive errors'] > 0) add('check', `${h['Drive errors']} drive warnings in the last 30 days. Check it with CrystalDiskInfo and back up.`, 'tools', 'Check the drive');
  for (const v of arr(h['Free space'])) {
    if (!(v.size > 0)) continue;
    const p = Math.round((100 * v.free) / v.size);
    if (p < 10) add('fix', `${v.id} has only ${p}% free.`, 'clean', `Free up space on ${v.id}`); else if (p < 20) add('check', `${v.id} has ${p}% free.`, 'clean', `Free up space on ${v.id}`);
  }
  const mem = h.Computer && h.Computer.mem;
  if (mem && mem / 1073741824 < 6) add('check', `Only ${gb(mem)} GB of memory. This is a likely cause of slowness. See Memory below for whether it can be upgraded.`);
  if (h['Blue screens'] > 0) { const s = crashes.summary(crashes.list(h['Crash codes'])); add('fix', `${h['Blue screens']} blue screen${h['Blue screens'] === 1 ? '' : 's'} in the last 30 days. ${s ? s.text : 'Open BlueScreenView before cleaning up.'}`, s ? s.go : 'tools', 'Look into the blue screens'); }
  if (h['Sudden shutdowns'] > 0) add('check', `${h['Sudden shutdowns']} sudden shutdowns in the last 30 days. Check power, heat and battery.`, 'hw', 'Look into the sudden shutdowns');
  for (const d of arr(h.Devices)) add('check', d.code === 22 ? `Device turned off: ${d.name || 'Unknown device'}` : `Device problem: ${d.name || 'Unknown device'} (code ${d.code}). Usually a driver.`, d.code === 22 ? '' : 'drv', d.code === 22 ? '' : 'Fix device problems');
  if (h['Microsoft Defender'] === false) {
    const other = arr(h.Antivirus).filter((n) => n && !/defender/i.test(n));
    if (other.length) add('check', `Defender is off because another antivirus is registered: ${other.join(', ')}. Make sure it is active and not expired.`, '', 'Check the antivirus');
    else add('fix', 'Virus protection is off.', '', 'Turn on virus protection');
  }
  for (const b of arr(h.BitLocker)) if (b.on) add('check', `${b.drive} is encrypted. Make sure the owner has the recovery key before BIOS or hardware changes.`, 'keys');
  if (h.Activation === false) add('check', "Windows isn't activated.", 'keys', 'Activate Windows');
  if (h.Reboot) add('check', 'Windows is waiting for a restart. Restart before troubleshooting.', '', 'Restart this PC');
  if (h.Windows && h.Windows.boot) { const days = Math.floor((now - new Date(h.Windows.boot)) / 864e5); if (days >= 14) add('check', `Not restarted for ${days} days.`, '', 'Restart this PC'); }
  const up = win11.upgradeText(h, +now), boot = win11.secureText(h);
  if (up) add('check', up, 'wu', 'Plan for the end of Windows 10');
  if (boot) add('check', boot, 'wu', 'Update the Secure Boot certificates');
  if (h.DNS === false) add('fix', h.Internet ? "Connected, but website names don't resolve (DNS). Try Reset network." : 'No internet connection.', 'repair', 'Fix the internet connection');
  return f.sort((a, b) => (a.level === 'fix' ? 0 : 1) - (b.level === 'fix' ? 0 : 1));
}

// what the drive itself reports, when it does. Two drives with the same name can't be told apart, so they're left out.
function wearText(h, d) {
  const L = arr(h['Drive wear']).filter((x) => x.name === d.name), x = L[0]; if (L.length !== 1) return '';
  return `${x.wear > 0 && x.wear <= 255 && d.media !== 'HDD' ? `, ${x.wear}% of its life used` : ''}${x.temp > 0 && x.temp < 120 ? `, ${x.temp} °C` : ''}${x.hours > 0 ? `, ${Number(x.hours).toLocaleString('en-US')} hours on` : ''}`;
}
function healthTables(h) {
  const form = { 8: 'DIMM (desktop, replaceable)', 12: 'SODIMM (laptop, usually replaceable)' };
  const w = h.Windows || {}, c = h.Computer || {}, b = h.BIOS || {}, blue = crashes.list(h['Crash codes']);
  return [
    { title: 'Computer', rows: [['Name', h.pc], ['Model', c.model && c.maker && !String(c.model).toLowerCase().startsWith(String(c.maker).toLowerCase()) ? `${c.maker} ${c.model}` : c.model], ['Processor', h.Processor], ['Graphics', arr(h.Graphics).join(', ')], ['Windows', w.caption ? `${w.caption} (build ${w.build})` : ''], ['BIOS', b.version ? `${b.version}${b.date ? `, ${b.date.slice(0, 10)}` : ''}` : ''], ...win11.rows(h), ['Last start', (w.boot || '').replace('T', ' ')]] },
    { title: 'Memory', rows: [['Slots', `${arr(h.Memory).length} used of ${h['Memory slots'] ?? '?'} reported`], ...arr(h.Memory).map((m) => [m.slot, `${gb(m.size)} GB, ${m.speed} MT/s, ${form[m.form] || 'may be built in, so check the model before buying'}`])] },
    { title: 'Drives', rows: [...arr(h.Drives).map((d) => [d.name, `${gb(d.size)} GB ${d.media}, health: ${d.health}${wearText(h, d)}`]), ...arr(h['Free space']).filter((v) => v.size > 0).map((v) => [v.id, `${gb(v.free)} GB free of ${gb(v.size)} GB`])] },
    ...(blue.length ? [{ title: 'Blue screens', rows: blue.map((x) => [x.at.replace('T', ' ').slice(0, 16), `${x.name} (${x.code}): ${x.why}.`]) }] : []),
    { title: 'Startup programs', rows: startup.rows(h[STARTUP]) },
  ];
}

// $only limits the check to the parts a guide step needs, so a recheck takes seconds
const healthPart = (parts) => `$only = @(${parts.map(psStr).join(',')})\n` + HEALTH;
// The startup apps are read by a script of their own: the health check would get too long for one command line.
const STARTUP = 'Startup programs';
// Home's quick check when the app opens: the parts that answer within seconds
const QUICK = ['Windows', 'Computer', 'Drives', 'Drive wear', 'Free space', 'Drive errors', 'Blue screens', 'Crash codes', 'Sudden shutdowns', 'Devices', 'Antivirus', 'Microsoft Defender', 'Internet'];
const PARTS = [...[...HEALTH.matchAll(/^Read-Part '([^']+)'/gm)].map((m) => m[1]), STARTUP];
async function addStartup(h, runPs) {
  try { h[STARTUP] = startup.brief(await startup.list(runPs)); } catch { h.unread = [...arr(h.unread), STARTUP]; }
  return h;
}

function changesHtml(j) {
  if (!j || !(j.rows || []).length) return '';
  const day = (t) => esc(new Date(t).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }));
  return `<h2>Before and after</h2><table><tr><td></td><td><b>${day(j.at)}</b></td><td><b>Now</b></td></tr>${j.rows.map((r) => `<tr><td>${esc(r.what)}</td><td>${esc(r.before)}</td><td${r.good === true ? ' class="up"' : r.good === false ? ' class="down"' : ''}>${esc(r.after)}</td></tr>`).join('')}</table>${
    j.log.length ? `<h2>What was done</h2><ul>${j.log.map((x) => `<li>${day(x.at)}: ${esc(x.text)}</li>`).join('')}</ul>` : ''}`;
}
function testsHtml(j) {
  const L = Object.entries((j && j.tests) || {}).filter(([k]) => hw.TESTS[k]);
  return L.length ? `<h2>Hardware tests</h2><table>${L.map(([k, r]) => `<tr><td>${esc(hw.TESTS[k])}</td><td><span class="${r.ok ? 'up' : 'down'}">${r.ok ? 'Works' : 'Problem'}</span>${r.note ? `. ${esc(r.note)}` : ''}</td></tr>`).join('')}</table>` : '';
}
// Dark or light: follows the PC the report is opened on until someone uses the button. Printing is always light.
const REPORT_CSS = `:root{color-scheme:light;--bg:#fff;--text:#1b2430;--dim:#55616f;--line:#dde3ea;--fix:#fde4e1;--check:#fff1cf;--good:#def3e4;--up:#157347;--down:#b3261e}
@media screen{:root[data-mode=dark]{color-scheme:dark;--bg:#14181f;--text:#e6eaf0;--dim:#a3aebc;--line:#2d3540;--fix:#4d2320;--check:#443710;--good:#1b3f2a;--up:#6fd69a;--down:#ff9a90}}
body{font:15px/1.5 "Segoe UI",Arial,sans-serif;max-width:900px;margin:32px auto;padding:0 16px;color:var(--text);background:var(--bg)}h1{margin-bottom:0}h2{margin:28px 0 8px;font-size:18px}
table{border-collapse:collapse;width:100%}td{border-top:1px solid var(--line);padding:6px 8px 6px 0;vertical-align:top;word-break:break-word}td:first-child{width:34%;color:var(--dim)}
.f{padding:8px 12px;margin:6px 0;border-radius:6px}.fix{background:var(--fix)}.check{background:var(--check)}.good{background:var(--good)}.up{color:var(--up);font-weight:600}.down{color:var(--down);font-weight:600}
#mode{float:right;margin:8px 0 8px 16px;padding:6px 12px;font:inherit;font-size:14px;color:inherit;background:none;border:1px solid var(--dim);border-radius:6px;cursor:pointer}
@media print{body{margin:0}#mode{display:none}}`;
const REPORT_JS = `(() => {
  const root = document.documentElement, system = matchMedia('(prefers-color-scheme: dark)');
  let pick = null; try { pick = localStorage.getItem('wb-report-mode'); } catch { /* the browser keeps nothing for files */ }
  const paint = () => { root.dataset.mode = pick || (system.matches ? 'dark' : 'light'); const b = document.getElementById('mode'); if (b) { b.hidden = false; b.textContent = root.dataset.mode === 'dark' ? 'Light mode' : 'Dark mode'; } };
  paint(); system.addEventListener('change', paint);
  document.addEventListener('DOMContentLoaded', () => { paint(); document.getElementById('mode').addEventListener('click', () => { pick = root.dataset.mode === 'dark' ? 'light' : 'dark'; try { localStorage.setItem('wb-report-mode', pick); } catch { /* still changes this page */ } paint(); }); });
})();`;
function reportHtml(h, version, when = new Date(), j = null, label = '') {
  const f = findings(h), un = arr(h.unread);
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>PC health report</title><style>${REPORT_CSS}</style><script>${REPORT_JS}</script></head><body><button id="mode" type="button" hidden></button><h1>PC health report${label ? `: ${esc(label)}` : ''}</h1><p>${esc(h.pc)}, ${esc(when.toLocaleString('en-US', { dateStyle: 'long', timeStyle: 'short' }))}</p>${changesHtml(j)}${testsHtml(j)}<h2>${j && j.log.length ? 'What still needs attention' : 'What needs attention'}</h2>${
    f.length ? f.map((x) => `<div class="f ${x.level}"><b>${x.level === 'fix' ? 'Fix' : 'Check'}</b>: ${esc(x.text)}</div>`).join('') : '<div class="f good">No problems found in the items checked.</div>'}${
    un.length ? `<p>Could not read: ${esc(un.join(', '))}.</p>` : ''}${
    healthTables(h).map((t) => `<h2>${esc(t.title)}</h2><table>${t.rows.map((r) => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td></tr>`).join('')}</table>`).join('')}<p>PC Workbench ${esc(version)}. This check changed no settings on the PC.</p></body></html>`;
}

/* ───────────────────────── AMD and Intel graphics ───────────────────────── */
const GPU_INFO = `
$soft = @{}
Get-ChildItem 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}' -ErrorAction SilentlyContinue | ForEach-Object {
  $p = Get-ItemProperty -LiteralPath $_.PSPath -ErrorAction SilentlyContinue
  if ($p.MatchingDeviceId -match 'ven_1002' -and $p.RadeonSoftwareVersion) { $soft[[string]$p.DriverDesc] = [string]$p.RadeonSoftwareVersion }
}
$g = @(Get-CimInstance Win32_VideoController | ForEach-Object { @{ name = [string]$_.Name; driver = [string]$_.DriverVersion; pnp = [string]$_.PNPDeviceID; radeon = $soft[[string]$_.Name] } })
$nb = [bool](@((Get-CimInstance Win32_SystemEnclosure).ChassisTypes) | Where-Object { $_ -in 8,9,10,11,12,14,18,21,30,31,32 })
'@@R ' + (ConvertTo-Json -Compress -Depth 4 -InputObject @{ gpus = $g; notebook = $nb; cpu = [string](Get-CimInstance Win32_Processor | Select-Object -First 1).Name })
`;
const AMD_PAGE = 'https://www.amd.com/en/support/download/drivers.html';
const AMD_LIST = 'https://raw.githubusercontent.com/GPUOpen-Drivers/amd-vulkan-versions/master/amdversions.xml';
const INTEL = {
  arc: { page: 'https://www.intel.com/content/www/us/en/download/785597/intel-arc-graphics-windows.html', name: 'Arc and Core Ultra' },
  gen11: { page: 'https://www.intel.com/content/www/us/en/download/864990/intel-11th-14th-gen-processor-graphics-windows.html', name: '11th to 14th Gen' },
  gen7: { page: 'https://www.intel.com/content/www/us/en/download/776137/intel-7th-10th-gen-processor-graphics-windows.html', name: '7th to 10th Gen' },
};
const INTEL_HELP = 'https://www.intel.com/content/www/us/en/support/detect.html';

// Which of Intel's three driver lines fits. Returns null when unsure, so the app never guesses.
function intelLine(gpuName, cpuName) {
  const g = String(gpuName || ''), c = String(cpuName || '').replace(/\((R|TM)\)/gi, '').replace(/\s+/g, ' ');
  if (/\bArc\b.*\bPro\b/i.test(g)) return null; // Arc Pro has its own workstation driver
  if (/\bArc\b/i.test(g) || /Core Ultra/i.test(c)) return 'arc';
  let m = c.match(/\bi[3579]-(\d{4,5})/i);
  if (m) {
    const gen = m[1].length === 5 || /^1[0-4]/.test(m[1]) ? Number(m[1].slice(0, 2)) : Number(m[1][0]);
    return gen >= 11 && gen <= 14 ? 'gen11' : gen >= 7 && gen <= 10 ? 'gen7' : null;
  }
  if (/\bi3-N30[05]\b|\bN(95|97|100|150|200|250|50)\b|\bCore 3 N35[05]\b/i.test(c)) return 'gen11'; // Alder Lake-N, Twin Lake
  return null;
}
function parseIntel(html) {
  const s = String(html);
  const top = s.match(/installs\s+Intel(?:&#174;|&reg;|®)?\s+Graphics Driver\s+(\d+\.\d+\.\d+\.\d{4})/i) || s.match(/Version\s*:?\s*(?:<[^>]*>\s*)*(\d+\.\d+\.\d+\.\d{4})/i);
  if (!top) return null;
  const tail = top[1].split('.').pop();
  const link = [...s.matchAll(/https:\/\/downloadmirror\.intel\.com\/\d+\/gfx_win_101\.(\d{4})\.exe/gi)].find((m) => m[1] === tail);
  return { version: top[1], url: link ? link[0] : null };
}
function parseAmdPage(html) {
  const all = [...String(html).matchAll(/adrenalin-edition-(\d+\.\d+\.\d+)-/gi)].map((m) => m[1]);
  return all.sort((a, b) => cmpVer(b, a))[0] || null;
}
function parseAmdList(xml) {
  const all = [...String(xml).matchAll(/<driver version="(\d+\.\d+\.\d+)" operating-system="Windows">/g)].map((m) => m[1]);
  return all.sort((a, b) => cmpVer(b, a))[0] || null;
}
const amdOld = (name) => /\b(HD|R5|R7|R9)\b/i.test(name) || /FirePro/i.test(name);
const amdPro = (name) => /Radeon.*\bPro\b|\bWX\b/i.test(name);

async function getText(fetcher, url) {
  const r = await fetcher(url, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}
async function amdCheck(g, fetcher) {
  const out = { vendor: 'AMD', gpu: g.name, installed: g.radeon || null, wddm: g.driver, page: AMD_PAGE };
  if (amdOld(g.name) || amdPro(g.name)) return { ...out, note: amdPro(g.name) ? 'This is a Radeon Pro card, which has its own drivers. Pick the exact model on AMD\'s page.' : 'AMD no longer releases regular drivers for this card. Its last driver is on AMD\'s page.' };
  try { out.latest = parseAmdPage(await getText(fetcher, AMD_PAGE)); out.source = "AMD's driver page"; } catch { /* try the list below */ }
  if (!out.latest) { try { out.latest = parseAmdList(await getText(fetcher, AMD_LIST)); out.source = "AMD's public version list, which can be a few weeks behind"; } catch { /* reported below */ } }
  if (!out.latest) return { ...out, error: "Couldn't reach AMD's driver page. Check the internet connection, or open the page." };
  if (!out.installed) return { ...out, note: "This PC has a basic driver that doesn't report an AMD Software version, so it can't be compared." };
  out.newer = cmpVer(out.latest, out.installed) > 0;
  return out;
}
async function intelCheck(g, cpu, fetcher) {
  const out = { vendor: 'Intel', gpu: g.name, installed: g.driver, page: INTEL_HELP };
  const line = intelLine(g.name, cpu);
  if (!line) return { ...out, note: "I can't tell which Intel driver fits this chip. Intel's own scan can." };
  out.page = INTEL[line].page; out.line = INTEL[line].name;
  let r = null;
  try { r = parseIntel(await getText(fetcher, out.page)); } catch { /* reported below */ }
  if (!r) return { ...out, error: "Couldn't read the latest version from Intel's page. Open the page to check it." };
  out.latest = r.version; out.url = r.url; out.newer = cmpVer(r.version, g.driver) > 0;
  return out;
}

/* ───────────────────────── repairs ───────────────────────── */
const REPAIRS = [
  { id: 'restore', name: 'Create a restore point', desc: 'Lets you undo system changes later. Do this first.', icon: 'save' },
  { id: 'files', name: 'Repair Windows files', desc: 'Runs DISM and SFC. Takes 15 to 45 minutes. Keep the PC plugged in.', icon: 'win' },
  { id: 'update', name: 'Reset Windows Update', desc: 'Fixes updates that get stuck. The old download folder is kept, renamed.', icon: 'refresh', ask: 'Reset the Windows Update download folder?' },
  { id: 'network', name: 'Reset network', desc: 'Fixes many "connected, no internet" problems. Needs a restart.', icon: 'net', ask: 'Reset network settings? This removes any fixed IP address, and VPN apps may need reinstalling.' },
  { id: 'printer', name: 'Clear stuck print jobs', desc: 'Empties the print queue and restarts printing.', icon: 'print', ask: 'Delete every waiting print job?' },
  { id: 'audio', name: 'Restart sound', desc: 'Restarts the Windows audio services.', icon: 'music' },
  { id: 'time', name: 'Fix the clock', desc: 'Syncs with internet time. A wrong clock breaks websites and sign-ins.', icon: 'clock' },
  { id: 'store', name: 'Reset Microsoft Store', desc: 'Clears the Store cache when apps won\'t download.', icon: 'apps' },
  { id: 'chkdsk', name: 'Check the Windows drive', desc: 'Looks for file system errors. Doesn\'t change anything.', icon: 'temp' },
  { id: 'battery', name: 'Battery report', desc: 'Shows how much capacity a laptop battery has left.', icon: 'power' },
  { id: 'memtest', name: 'Test memory', desc: 'Opens the Windows memory test, which restarts the PC.', icon: 'chip' },
  { id: 'bios', name: 'Restart into BIOS', desc: 'For boot order and hardware settings.', icon: 'gear', ask: 'Restart into BIOS now? Save your work first. If the drive is encrypted, make sure the recovery key is saved.' },
  { id: 'recovery', name: 'Restart into recovery', desc: 'For Safe Mode, startup repair and System Restore.', icon: 'shield', ask: 'Restart into the recovery menu now? Save your work first. If the drive is encrypted, make sure the recovery key is saved.' },
];
const DONE = (msg) => `'@@R ' + (ConvertTo-Json -Compress -InputObject @{ ok = $true; msg = ${psStr(msg)} })`;
const REPAIR_PS = {
  restore: `Enable-ComputerRestore -Drive ($env:SystemDrive + '\\')
$w = $null; Checkpoint-Computer -Description 'PC Workbench' -RestorePointType MODIFY_SETTINGS -WarningVariable w -WarningAction SilentlyContinue
if ($w) { '@@R ' + (ConvertTo-Json -Compress -InputObject @{ ok = $false; msg = 'Windows already made one in the last 24 hours, so no new one was created.' }) } else { ${DONE('Restore point created.')} }`,
  update: `try {
  Stop-Service wuauserv, bits -Force
  Rename-Item -LiteralPath ($env:SystemRoot + '\\SoftwareDistribution') -NewName ('SoftwareDistribution.old-' + (Get-Date -Format 'yyyyMMddHHmmss'))
} finally { Start-Service bits, wuauserv -ErrorAction SilentlyContinue }
${DONE('Done. Check for updates again.')}`,
  network: `& ipconfig.exe /flushdns | Out-Null
& netsh.exe winsock reset | Out-Null; $a = $LASTEXITCODE
& netsh.exe int ip reset | Out-Null
if ($a -ne 0) { throw 'Windows refused the reset. Make sure the app is running as administrator.' }
${DONE('Done. Restart the PC to finish.')}`,
  printer: `try {
  Stop-Service Spooler -Force
  Get-ChildItem -LiteralPath ($env:SystemRoot + '\\System32\\spool\\PRINTERS') -File | Remove-Item -Force
} finally { Start-Service Spooler -ErrorAction SilentlyContinue }
${DONE('Print queue cleared.')}`,
  audio: `Restart-Service AudioEndpointBuilder -Force; Start-Service Audiosrv\n${DONE('Sound restarted.')}`,
  time: `Set-Service w32time -StartupType Manual; Start-Service w32time; & w32tm.exe /resync /force | Out-Null
if ($LASTEXITCODE -ne 0) { throw "The clock didn't sync. Check the internet connection and the time zone." }
${DONE('Clock synced. Check that the time zone is right too.')}`,
};

/* ───────────────────────── backup + BitLocker ───────────────────────── */
const driveOf = (p) => { const m = String(p).match(/^([A-Za-z]):/); return m ? m[1].toUpperCase() : String(p).startsWith('\\\\') ? '\\\\' : ''; };
const goodTarget = (src, dst) => !!driveOf(dst) && driveOf(src) !== driveOf(dst);
const BITLOCKER = `
$v = @(Get-BitLockerVolume | ForEach-Object { @{ drive = $_.MountPoint; on = ("$($_.ProtectionStatus)" -eq 'On'); keys = @($_.KeyProtector | Where-Object { "$($_.KeyProtectorType)" -eq 'RecoveryPassword' } | ForEach-Object { @{ id = $_.KeyProtectorId; key = $_.RecoveryPassword } }) } })
'@@R ' + (ConvertTo-Json -Compress -Depth 5 -InputObject $v)
`;
async function measure(dir) {
  let size = 0, files = 0; const stack = [dir];
  while (stack.length) {
    const d = stack.pop(); let ents;
    try { ents = await fsp.readdir(d, { withFileTypes: true }); } catch { continue; }
    for (const e of ents) {
      if (e.isSymbolicLink()) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) stack.push(p); else { files++; try { size += (await fsp.lstat(p)).size; } catch { /* unreadable */ } }
    }
  }
  return { size, files };
}

/* ───────────────────────── tools ───────────────────────── */
const safeName = (n) => String(n).replace(/[^\w\- ]/g, '');
const glob = (pat) => new RegExp('^' + pat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$', 'i');
async function walk(dir, depth = 5, out = []) {
  let ents; try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of ents) { const p = path.join(dir, e.name); if (e.isDirectory() && depth > 0) await walk(p, depth - 1, out); else if (e.isFile()) out.push(p); }
  return out;
}
function pickExes(tool, files) {
  const out = [];
  for (const pat of tool.exe || (tool.run && tool.run.exe) || []) for (const f of files) if (glob(pat).test(pat.includes('/') ? f.split(/[\\/]/).slice(-pat.split('/').length).join('/') : path.basename(f)) && !out.includes(f)) out.push(f);
  return out;
}
function wingetDownloadArgs(t, dest, useType) {
  const a = ['download', '--id', t.id, '--exact', '--source', 'winget', '--architecture', t.arch, '--download-directory', dest, '--skip-dependencies', '--accept-package-agreements', '--accept-source-agreements', '--disable-interactivity'];
  if (useType && t.type) a.push('--installer-type', t.type);
  return a;
}

// Download addresses hold the version in different ways: {v} 9.9.6, {_} 9_9_6, {3} and {2} the first three or two numbers
const fillUrl = (url, v) => url.replace('{v}', v).replace('{_}', v.replace(/\./g, '_')).replace(/\{([23])\}/g, (_, n) => v.split('.').slice(0, +n).join('.'));

/* A portable tool put on this PC: its own folder in Program Files, Start menu shortcuts, and an entry in the list of installed apps.
 * The remover sits in that folder and asks for permission by itself, so it still works after the drive is gone. */
const COPIED = 'PC Workbench Tools';
function copiedScript(t, dest, version, exes, size) {
  const key = `PCWorkbenchTool-${safeName(t.name).replace(/ /g, '-')}`, names = exes.map((f) => (exes.length > 1 ? path.win32.basename(f).replace(/64?\.exe$|\.exe$/i, '') : t.name));
  const remover = `if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(544)) { Start-Process powershell.exe -Verb RunAs -Wait -ArgumentList ('-NoProfile -ExecutionPolicy Bypass -File "' + $PSCommandPath + '"'); exit }
$d = ${psStr(dest)}; Set-Location $env:SystemRoot
Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith($d + '\\', 'OrdinalIgnoreCase') } | Stop-Process -Force; Start-Sleep -Milliseconds 500
Remove-Item -LiteralPath $d -Recurse -Force
if (Test-Path -LiteralPath $d) { exit 1 }
$m = Join-Path $env:ProgramData 'Microsoft\\Windows\\Start Menu\\Programs\\${COPIED}'
foreach ($n in ${names.map(psStr).join(', ')}) { Remove-Item -LiteralPath (Join-Path $m "$n.lnk") -Force -ErrorAction SilentlyContinue }
foreach ($p in $m, (Split-Path $d)) { if ((Test-Path -LiteralPath $p) -and -not (Get-ChildItem -LiteralPath $p -Force)) { Remove-Item -LiteralPath $p -Force } }
Remove-Item -LiteralPath 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${key}' -Recurse -Force
`;
  return `$d = ${psStr(dest)}
$m = Join-Path $env:ProgramData 'Microsoft\\Windows\\Start Menu\\Programs\\${COPIED}'; New-Item -ItemType Directory -Force $m | Out-Null
$w = New-Object -ComObject WScript.Shell
${exes.map((f, i) => `$l = $w.CreateShortcut((Join-Path $m ${psStr(names[i] + '.lnk')})); $l.TargetPath = ${psStr(f)}; $l.WorkingDirectory = ${psStr(path.win32.dirname(f))}; $l.Save()`).join('\n')}
$r = Join-Path $d 'Remove from this PC.ps1'; Set-Content -LiteralPath $r -Encoding UTF8 -Value ${psStr(remover)}
$k = 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${key}'; New-Item -Force $k | Out-Null
$v = @{ DisplayName = ${psStr(t.name)}; DisplayVersion = ${psStr(version)}; Publisher = 'Added by PC Workbench'; InstallLocation = $d; DisplayIcon = ${psStr(exes[0])}; UninstallString = 'powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + $r + '"' }
foreach ($n in $v.Keys) { Set-ItemProperty -LiteralPath $k -Name $n -Value ([string]$v[$n]) }
foreach ($n in 'NoModify', 'NoRepair') { Set-ItemProperty -LiteralPath $k -Name $n -Value 1 -Type DWord }
Set-ItemProperty -LiteralPath $k -Name EstimatedSize -Value ${Math.round(size / 1024)} -Type DWord
'@@R true'`;
}

function appDownloadArgs(a, dest) {
  const x = ['download', '--id', a.id, '--exact', '--source', 'winget', '--architecture', a.id === 'Valve.Steam' ? 'x86' : 'x64', '--download-directory', dest, '--skip-dependencies', '--accept-package-agreements', '--accept-source-agreements', '--disable-interactivity'];
  if (a.scope) x.push('--scope', a.scope);
  if (a.type) x.push('--installer-type', a.type);
  return x;
}
const yamlVersion = (t) => { const m = t.match(/^PackageVersion:\s*["']?([^"'\r\n]+)/m); return m ? m[1].trim() : ''; };
// "winget show --versions" lists the newest version first, under a line of dashes
function firstVersion(text) {
  const L = String(text).split(/\r?\n/).map(cleanLine), i = L.findIndex((l) => /^-{3,}$/.test(l.trim()));
  return i < 0 ? '' : (L.slice(i + 1).find((l) => l.trim()) || '').trim();
}
// Picked apps plus anything they need to run, with the runtimes first
function withNeeds(apps, ids) {
  const want = new Set(ids);
  for (const a of apps) if (want.has(a.id)) (a.needs || []).forEach((n) => want.add(n));
  const list = apps.filter((a) => want.has(a.id));
  return [...list.filter((a) => a.group === 'Runtimes'), ...list.filter((a) => a.group !== 'Runtimes')];
}

// SFC only passes its progress on every minute or two, so the time so far shows that it's still working
const stepText = (name, pct, ms) => { const m = Math.floor(ms / 60000); return `${name}: ${pct == null ? 'working' : `${pct}% done`}, ${m ? `${m} min` : 'less than a minute'} so far. The number can stand still for several minutes.`; };
async function repairStep(name, say, work, every = 15000) {
  const from = Date.now(); let pct = null; const tell = () => say(stepText(name, pct, Date.now() - from)), t = setInterval(tell, every); tell();
  try { return await work((l) => { const m = String(l).match(/(\d+)(?:[.,]\d+)?\s?%/); if (m) { pct = +m[1]; tell(); } }); } finally { clearInterval(t); }
}

function register(ctx) {
  const { handle, send, runPs, runProc, shell, dialog, fetcher, kit, version, getWin, download, isoWindow, prefs = { get: () => ({}), set: () => {} } } = ctx;
  const TOOLS = require('./data/tools.json'), APPS = require('./data/apps.json');
  const dir = (n) => path.join(kit, n);
  const ensure = async (n) => { await fsp.mkdir(dir(n), { recursive: true }); return dir(n); };
  let lastHealth = null;
  const jobs = {}; // one job at a time per lane: 'pc' changes this PC, 'drive' downloads to the USB drive
  // only one long job at a time, so two repairs can't fight each other
  const once = (name, fn, lane = 'pc', also) => async (...a) => {
    const busy = jobs[lane] || (also && jobs[also]);
    if (busy) throw new Error(`Wait for "${busy}" to finish first.`);
    jobs[lane] = name; try { return await fn(...a); } finally { jobs[lane] = null; }
  };
  const stream = (ch) => (line) => { const l = cleanLine(String(line).replace(/\0/g, '')); if (l) send(ch, l); };

  /* before and after, kept per PC in the Data folder */
  const pcName = () => safeName(os.hostname()) || 'PC';
  const jobFile = () => path.join(kit, 'Data', 'PCs', `${pcName()}.json`);
  /* each PC gets a name, and its reports go in a folder with that name */
  const who = names.store({ reports: dir('Reports'), file: path.join(kit, 'Data', 'names.json'), host: os.hostname(), read: () => runPs(names.PC_ID) });
  const reportDir = async () => { const n = await who.current(); return ensure(n ? path.join('Reports', n) : 'Reports'); };
  // Named: "2026-12-26 143005 Windows key.txt". Not named yet: the PC's own name goes first instead.
  const reportFile = async (what, ext, plain) => {
    const d = new Date(), p = (n) => String(n).padStart(2, '0'), day = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, time = `${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
    const folder = await reportDir(); return path.join(folder, await who.current() ? `${day} ${time} ${what}.${ext}` : `${pcName()}-${plain || `${day}-${time}`}.${ext}`);
  };
  handle('bench:nameGet', async () => ({ name: await who.current(), names: await who.names() }));
  handle('bench:nameSet', async (n, o) => who.set(n, { sure: !!(o && o.sure), rename: !!(o && o.rename) }));
  handle('bench:reports', async () => { const e = await shell.openPath(await reportDir()); if (e) throw new Error(e); return true; });
  const JOB_DAYS = 30;
  let jobMemo = null;
  const loadJob = async () => { if (!jobMemo) { try { jobMemo = JSON.parse(await fsp.readFile(jobFile(), 'utf8')); } catch { jobMemo = null; } } if (!jobMemo || !Array.isArray(jobMemo.log) || Date.now() - jobMemo.at > JOB_DAYS * 864e5) jobMemo = { at: Date.now(), before: null, log: [] }; return jobMemo; };
  const saveJob = async () => { try { await fsp.mkdir(path.dirname(jobFile()), { recursive: true }); await fsp.writeFile(jobFile(), JSON.stringify(jobMemo)); } catch { /* read-only drive */ } };
  const jobView = async () => { const j = await loadJob(); return { at: j.at, log: j.log, tests: j.tests || {}, rows: j.before && lastHealth ? job.compare(j.before, job.snapshot(lastHealth)) : [] }; };
  // everything done on this PC, kept for good. The one above starts over with each comparison.
  const log = activity.store({ dir: path.join(kit, 'Data', 'Activity'), id: who.id, named: who.pcs, earlier: async () => (await loadJob()).log });
  const note = async (ch, args, res, error) => {
    const title = ch === 'bench:repair' ? (REPAIRS.find((r) => r.id === args[0]) || { name: args[0] }).name : ''; let e = null, t = '';
    try { e = activity.entry(ch, args, res, error, title); if (!error) t = job.actionText(ch, args, res); } catch { /* not worth failing over */ }
    if (e) { await log.add(e).catch(() => { /* read-only drive */ }); send('bench:activity', true); } // first, because a new list starts with a copy of the one below
    if (ch === 'bench:repair' && res && res.ok !== false) t = `Ran "${title}"`;
    if (!t) return; const j = await loadJob(); j.log.push({ at: Date.now(), text: t }); if (j.log.length > 300) j.log.shift(); await saveJob();
  };
  handle('bench:activity', (key) => log.list(key));
  const healthView = async (h) => ({ findings: findings(h), tables: healthTables(h), unread: arr(h.unread), pc: h.pc, raw: h, job: await jobView() });
  handle('bench:pc', () => os.hostname());
  handle('bench:job', jobView);
  handle('bench:hwGet', async () => (await loadJob()).tests || {});
  handle('bench:hwSet', async (id, ok, text) => { const r = hw.result(id, ok, text), j = await loadJob(); j.tests = { ...j.tests, [id]: r }; await saveJob(); return j.tests; });
  handle('bench:battery', async () => {
    const f = path.join(os.tmpdir(), `pc-workbench-battery-${process.pid}.xml`); let xml = '';
    const [ps] = await Promise.all([runPs(hw.BATTERY_PS).catch(() => null), runProc('powercfg.exe', ['/batteryreport', '/xml', '/output', f])]);
    try { xml = await fsp.readFile(f, 'utf8'); } catch { /* no battery, or Windows wouldn't write it */ }
    await fsp.rm(f, { force: true }).catch(() => {});
    if (!ps && !xml) throw new Error("Couldn't read the battery. Try Check again.");
    return hw.battery(xml, ps);
  });
  handle('bench:jobNew', async () => { jobMemo = { at: Date.now(), before: lastHealth ? job.snapshot(lastHealth) : null, log: [] }; await saveJob(); return jobView(); });
  // newly read parts replace the same parts of the last full check
  const freshen = (h, want) => {
    const old = { ...lastHealth }; for (const p of want) delete old[p];
    lastHealth = { ...old, ...h, unread: [...arr(old.unread).filter((x) => !want.includes(x)), ...arr(h.unread)] };
  };
  handle('bench:health', async () => {
    const h = await addStartup(await runPs(HEALTH, (l) => send('bench:checking', l)), runPs);
    lastHealth = h;
    const j = await loadJob(); if (!j.before) { j.before = job.snapshot(h); await saveJob(); }
    return healthView(h);
  });
  handle('bench:recheck', async (parts) => {
    const want = arr(parts).filter((p) => PARTS.includes(p));
    if (!lastHealth) throw new Error('Run the health check first.');
    const h = await runPs(healthPart(want.length ? want : ['Internet']));
    if (want.includes(STARTUP)) await addStartup(h, runPs);
    freshen(h, want);
    return healthView(lastHealth);
  });
  // Read only, and not listed in Activity. After a full check it updates that one, so the two never disagree.
  handle('bench:quick', async () => {
    const [h, apps] = await Promise.all([runPs(healthPart(QUICK)), startup.list(runPs).catch(() => null)]);
    if (apps) h[STARTUP] = startup.brief(apps); else h.unread = [...arr(h.unread), STARTUP];
    const startupOn = apps ? apps.filter((x) => x.enabled).map((x) => x.name) : null;
    if (lastHealth) { freshen(h, [...QUICK, STARTUP]); return { view: await healthView(lastHealth), startupOn, unread: arr(h.unread) }; }
    const j = await loadJob(); if (!j.before) { j.before = job.snapshot(h); await saveJob(); }
    // the Windows 11 answer needs parts that aren't read here, so it's left to the full check
    return { findings: findings({ ...h, Windows: { ...h.Windows, build: 0 } }), startupOn, unread: arr(h.unread) };
  });
  handle('bench:report', async () => {
    if (!lastHealth) throw new Error('Run the health check first.');
    const file = await reportFile('Health report', 'html');
    await fsp.writeFile(file, reportHtml(lastHealth, version, new Date(), await jobView(), await who.current()));
    const e = await shell.openPath(file); if (e) throw new Error(e);
    return file;
  });

  handle('bench:gpu', async () => {
    const i = await runPs(GPU_INFO);
    const cards = [];
    for (const g of arr(i.gpus)) {
      if (/VEN_1002/i.test(g.pnp || '')) cards.push(await amdCheck(g, fetcher));
      else if (/VEN_8086/i.test(g.pnp || '')) cards.push(await intelCheck(g, i.cpu, fetcher));
    }
    return { cards, notebook: i.notebook };
  });
  handle('bench:intelGet', once('Intel driver download', async (url, ver) => {
    if (!/^https:\/\/downloadmirror\.intel\.com\/\d+\/gfx_win_101\.\d{4}\.exe$/i.test(url)) throw new Error('Unexpected download address.');
    return download(url, `intel-graphics-${String(ver).replace(/[^\d.]/g, '')}.exe`, /O="?Intel Corporation/i);
  }));

  let intelFound = [];
  handle('bench:intelDrv', async () => {
    const [i, list] = await Promise.all([runPs(inteldrv.INFO), (async () => {
      const r = await fetcher(inteldrv.LIST, { signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(`Intel's site answered with an error (HTTP ${r.status}).`);
      return inteldrv.parse(Buffer.from(await r.arrayBuffer()));
    })()]);
    const r = inteldrv.compare(list, i); intelFound = r.updates;
    return r;
  });
  handle('bench:intelDrvGet', once('Intel driver download', async (id) => {
    const u = intelFound.find((x) => x.id === id); if (!u || !u.url) throw new Error('Press Check and try again.');
    await download(u.url, u.url.match(inteldrv.FILE)[1], /O="?Intel Corporation/i);
    return { kind: u.kind, version: u.version };
  }));

  handle('bench:repairs', () => REPAIRS);
  handle('bench:repair', once('Repair', async (id) => {
    const line = stream('bench:repairing');
    if (REPAIR_PS[id]) return runPs(REPAIR_PS[id]);
    if (id === 'files') {
      const a = await repairStep('Step 1 of 2 (DISM)', line, (say) => runProc('DISM.exe', ['/Online', '/Cleanup-Image', '/RestoreHealth'], {}, say));
      const b = await repairStep('Step 2 of 2 (SFC)', line, (say) => runProc('sfc.exe', ['/scannow'], {}, say));
      const ok = (a.code === 0 || a.code === 3010) && b.code === 0;
      return { ok, msg: ok ? 'Finished. Restart the PC.' : `Finished with problems (DISM ${a.code}, SFC ${b.code}).`, output: (a.output + '\n' + b.output).replace(/\0/g, '').split(/\r?\n/).map(cleanLine).filter((l) => l && !/%/.test(l)).slice(-14).join('\n') };
    }
    if (id === 'store') { const r = await runProc('wsreset.exe', []); return { ok: r.code === 0, msg: r.code === 0 ? 'Store cache cleared.' : 'The Store reset didn\'t finish.' }; }
    if (id === 'chkdsk') {
      const r = await runProc('chkdsk.exe', [process.env.SystemDrive || 'C:'], {}, line);
      return { ok: r.code === 0, msg: r.code === 0 ? 'No problems found.' : 'It found possible problems. On a drive in use these can be false alarms, so back up and check it with CrystalDiskInfo.', output: r.output.split(/\r?\n/).map(cleanLine).filter((l) => l && !/%/.test(l)).slice(-14).join('\n') };
    }
    if (id === 'battery') {
      const f = await reportFile('Battery report', 'html', 'battery');
      const r = await runProc('powercfg.exe', ['/batteryreport', '/output', f]);
      if (r.code !== 0) throw new Error('No report was made. This PC may not have a battery.');
      await shell.openPath(f); return { ok: true, msg: 'Battery report opened. Compare Full Charge Capacity with Design Capacity.' };
    }
    if (id === 'memtest') { const e = await shell.openPath(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'mdsched.exe')); if (e) throw new Error(e); return { ok: true, msg: 'Pick when to restart in the window that opened.' }; }
    if (id === 'bios' || id === 'recovery') {
      const r = await runProc('shutdown.exe', ['/r', id === 'bios' ? '/fw' : '/o', '/t', '5']);
      if (r.code !== 0) throw new Error(cleanLine(r.output.trim().split(/\r?\n/)[0] || '') || "This PC can't do that.");
      return { ok: true, msg: 'Restarting in 5 seconds.' };
    }
    throw new Error('Unknown repair');
  }));

  /* backup */
  const usersDir = () => path.join((process.env.SystemDrive || 'C:') + '\\', 'Users');
  const profileOf = (user) => { if (typeof user !== 'string' || path.basename(user) !== user || /[\\/:]/.test(user) || !user || user === '..' || user === '.') throw new Error('Unknown user'); return path.join(usersDir(), user); };
  // where this person's folders really are, and what else is on the PC
  const lookAt = async (user) => { const profile = profileOf(user), raw = await runPs(bk.placesScript(profile)).catch(() => null); return { user, ...(await bk.look({ profile, raw, kit })) }; };
  let seen = null;
  const seenFor = async (user) => (seen && seen.user === user ? seen : (seen = await lookAt(user)));
  handle('bench:look', async (user) => (seen = await lookAt(user)));
  handle('bench:users', async () => {
    const [ents, raw] = await Promise.all([fsp.readdir(usersDir(), { withFileTypes: true }), runPs(bk.PROFILES).catch(() => null)]);
    return bk.people(ents.filter((e) => e.isDirectory() && !e.isSymbolicLink()).map((e) => e.name), usersDir(), raw, process.env.USERPROFILE);
  });
  let target = null;
  handle('bench:target', async () => {
    const r = await dialog.showOpenDialog(getWin(), { title: 'Where should the copy go? Pick another drive.', properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    if (!goodTarget(usersDir(), r.filePaths[0])) throw new Error('Pick a different drive. A copy on the Windows drive is lost if the PC is wiped.');
    target = r.filePaths[0];
    let free = null; try { const s = await fsp.statfs(target); free = Number(s.bavail) * Number(s.bsize); } catch { /* unknown */ }
    return { dir: target, free };
  });
  handle('bench:measure', async (user, extras) => { let size = 0, files = 0; for (const f of bk.items(await seenFor(user), extras, target).copy) { const m = await measure(f.path); size += m.size; files += m.files; } return { size, files }; });
  handle('bench:backup', once('Backup', async (user, extras) => {
    if (!target) throw new Error('Pick where the copy goes first.');
    const s = await seenFor(user), { copy, same } = bk.items(s, extras, target);
    if (!copy.length) throw new Error('There is nothing to copy to that drive.');
    let need = 0; for (const f of copy) { f.had = await measure(f.path); need += f.had.size; }
    try { const v = await fsp.statfs(target); if (need >= Number(v.bavail) * Number(v.bsize)) throw new Error('NOROOM'); } catch (e) { if (e.message === 'NOROOM') throw new Error('Not enough room on that drive.'); }
    const d = new Date(), p = (n) => String(n).padStart(2, '0');
    const dest = path.join(target, `PC-Backup-${safeName(os.hostname())}-${safeName(user)}-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`);
    const bad = []; let files = 0, size = 0;
    await fsp.mkdir(dest, { recursive: true });
    // written first, so even a copy that gets cut short can be put back
    await fsp.writeFile(path.join(dest, bk.INFO), JSON.stringify({ v: 1, user, pc: os.hostname(), at: +d, items: copy.map((f) => ({ name: f.name, to: f.to, from: f.path })) }, null, 2));
    for (let k = 0; k < copy.length; k++) {
      const f = copy[k], to = path.join(dest, f.name);
      send('bench:copy', { index: k, total: copy.length, name: f.name });
      const r = await runProc('robocopy.exe', bk.copyArgs(f.path, to)), got = await measure(to).catch(() => ({ size: 0, files: 0 }));
      files += got.files; size += got.size;
      if (r.code < 0 || r.code >= 8 || got.files < f.had.files) bad.push(f.name);
    }
    return { dest, bad, files, size, left: [...same.map((f) => ({ name: f.name, path: f.path, why: 'same' })), ...s.away.map((f) => ({ ...f, why: 'away' }))] };
  }));

  /* putting a backup back */
  let found = [];
  handle('bench:backups', async (pick) => {
    if (pick) {
      const r = await dialog.showOpenDialog(getWin(), { title: 'Pick the backup folder. Its name starts with PC-Backup.', properties: ['openDirectory'] });
      if (r.canceled || !r.filePaths[0]) return found;
      const L = await bk.findIn(r.filePaths[0], true); if (!L.length) throw new Error("That isn't a backup made with PC Workbench.");
      found = [...L, ...found.filter((x) => !L.some((y) => y.dir === x.dir))]; return found;
    }
    const sys = bk.drive(usersDir()), lists = await Promise.all([...'CDEFGHIJKLMNOPQRSTUVWXYZ'].map((c) => bk.findIn(`${c}:\\`, c !== sys).catch(() => [])));
    found = lists.flat().sort((a, b) => b.at - a.at); return found;
  });
  const putPlan = async (dir, user, names) => {
    const b = found.find((x) => x.dir === dir); if (!b) throw new Error('Pick the backup again.');
    const profile = profileOf(user), raw = await runPs(bk.placesScript(profile)).catch(() => null), at = bk.places(raw && raw.found ? raw.places : {}, profile, process.env), out = [];
    for (const x of b.items.filter((y) => !names || names.includes(y.name))) { const from = path.join(dir, x.name), to = bk.goesTo(x, at, profile); out.push({ ...x, from, to, cloud: x.to === 'OneDrive', ...(await bk.compare(from, to)) }); }
    return out;
  };
  handle('bench:putLook', (dir, user) => putPlan(dir, user));
  handle('bench:putBack', once('Putting files back', async (dir, user, names) => {
    const plan = await putPlan(dir, user, arr(names)), need = {}, bad = [], other = []; let files = 0, size = 0, same = 0, differ = 0;
    if (!plan.length) throw new Error('Tick at least one folder.');
    for (const x of plan) need[bk.drive(x.to)] = { dir: x.to, size: ((need[bk.drive(x.to)] || {}).size || 0) + x.size };
    for (const n of Object.values(need)) { let free = Infinity; try { const v = await fsp.statfs(path.parse(n.dir).root); free = Number(v.bavail) * Number(v.bsize); } catch { /* unknown */ } if (n.size + 1e9 > free) throw new Error(`Not enough room on ${n.dir.slice(0, 2)}. It needs ${gb(n.size, 1)} GB, plus 1 GB to spare.`); }
    for (let k = 0; k < plan.length; k++) {
      const x = plan[k]; send('bench:copy', { index: k, total: plan.length, name: x.name });
      // compared again here, because two folders can go back to the same place
      const was = await bk.compare(x.from, x.to);
      // only files that aren't there yet: nothing on this PC is replaced
      const r = await runProc('robocopy.exe', bk.copyArgs(x.from, x.to, ['/XC', '/XN', '/XO'])), now = await bk.compare(x.from, x.to);
      files += was.fresh - now.fresh; size += was.size - now.size; same += was.same; differ += now.other; other.push(...now.names);
      if (r.code < 0 || r.code >= 8 || now.fresh || now.unread) bad.push(x.name);
    }
    return { user, files, size, bad, same, other: differ, names: other.slice(0, 5), places: plan.map((x) => x.to) };
  }));
  handle('bench:reveal', (p) => { if (target && String(p).startsWith(target)) shell.openPath(p); return true; });
  let keyMemo = null;
  handle('bench:winKey', async () => (keyMemo = winkey.view(await runPs(winkey.READ))));
  handle('bench:winKeySave', async () => {
    const v = keyMemo || winkey.view(await runPs(winkey.READ)), file = await reportFile('Windows key', 'txt', 'windows-key');
    await fsp.writeFile(file, winkey.text(v, new Date().toLocaleDateString('en-US', { dateStyle: 'long' })));
    return file;
  });
  const encRead = async () => enc.view(await runPs(enc.READ));
  handle('bench:encState', encRead);
  handle('bench:encOff', once('Turning off encryption', async (drive, prevent) => {
    if (!/^[A-Z]:$/i.test(String(drive))) throw new Error('Unknown drive');
    const v = await encRead(), why = enc.blocked(v, drive); if (why) throw new Error(why);
    const d = v.drives.find((x) => x.drive === drive);
    const r = await runPs(enc.offScript(drive, d.system && !v.drives.some((x) => !x.system && x.state !== 'off'), !!prevent));
    if (!/^(Decryption|FullyDecrypted)/.test(r.status || '')) throw new Error(`Windows didn't start decrypting ${drive}. Try Windows Settings instead.`);
    return { ok: true, drive, stopped: !prevent || r.stopped };
  }));
  handle('bench:encAllow', async () => { await runPs(enc.allowScript); return true; });
  handle('bench:bitlocker', async () => arr(await runPs(BITLOCKER)).map((v) => ({ ...v, keys: arr(v.keys) })));

  /* tools: each one is kept in Tools\<name>. A tool with an installer has that file there, and a copy that runs without installing in Run. */
  const toolDir = (t) => path.join(dir('Tools'), safeName(t.name));
  const toolRec = async (t) => { try { return JSON.parse(await fsp.readFile(path.join(toolDir(t), '.workbench.json'), 'utf8')); } catch { return {}; } };
  async function toolState(t) {
    const d = toolDir(t), rec = await toolRec(t);
    if (t.kind !== 'installer') { const run = pickExes(t, await walk(d)); return { rec, run, setup: '', from: d, install: run.length && !t.only ? 'copy' : '' }; }
    const top = await walk(d, 0), old = !rec.setup && t.was === 'portable'; // Everything was kept without an installer before 2.13
    const setup = old ? '' : top.find((f) => (rec.setup ? path.basename(f) === rec.setup : /\.(exe|msi)$/i.test(f))) || '';
    const from = old ? d : path.join(d, 'Run'), run = pickExes(t, await walk(from));
    return { rec, run, setup, from, install: t.copy === 'run' && run.length ? 'copy' : setup ? 'setup' : run.length ? 'copy' : '' };
  }
  const saved1 = (s) => !!(s.run.length || s.setup);
  const half = (t, s) => t.kind === 'installer' && saved1(s) && !(s.run.length && s.setup); // saved by an older version, or one part didn't download
  const findTool = (name) => { const t = TOOLS.find((x) => x.name === name); if (!t) throw new Error('Unknown tool'); return t; };
  handle('bench:tools', async () => Promise.all(TOOLS.map(async (t) => { const s = await toolState(t); return { name: t.name, group: t.group, use: t.use, only: t.only || '', files: s.run.map((f) => path.basename(f)), install: !!s.install, half: half(t, s) }; })));
  handle('bench:toolOpen', async (name, file) => {
    const f = (await toolState(findTool(name))).run.find((x) => path.basename(x) === file); if (!f) throw new Error('Download it first.');
    const e = await shell.openPath(f); if (e) throw new Error(e); return true;
  });
  const signedBy = async (file, who) => { const s = await runPs(`$s = Get-AuthenticodeSignature -LiteralPath ${psStr(file)}\n'@@R ' + (ConvertTo-Json -Compress -InputObject @{ ok = ("$($s.Status)" -eq 'Valid'); who = [string]$s.SignerCertificate.Subject })`); return !!s.ok && new RegExp(who).test(s.who || ''); };
  const unzip = async (file, to) => { await runPs(`Expand-Archive -LiteralPath ${psStr(file)} -DestinationPath ${psStr(to)} -Force\n'@@R true'`); await fsp.rm(file, { force: true }); };
  // 7-Zip opens .7z files and some installers. It's one of the tools, so it's fetched first if it isn't here yet.
  async function un7z(file, to) {
    const z = TOOLS.find((t) => t.id === '7zip.7zip'), exe = async () => (await walk(path.join(toolDir(z), 'Run'))).find((f) => /^7z\.exe$/i.test(path.basename(f)));
    let x = await exe(); if (!x) { await getTool(z); x = await exe(); }
    if (!x) throw new Error('It needs 7-Zip, which didn\'t download.');
    const r = await runProc(x, ['x', file, `-o${to}`, '-y', '-x!$PLUGINSDIR']); if (r.code !== 0) throw new Error("The download couldn't be opened.");
  }
  async function fromUrl(url, to, signer, exes) {
    const file = path.join(to, /\.7z$/.test(url) ? 'get.7z' : 'get.zip');
    const r = await runProc('curl.exe', ['-fsSL', '--proto', '=https', '--proto-redir', '=https', '--retry', '2', '--connect-timeout', '20', '-o', file, url]);
    if (r.code !== 0) throw new Error("The version that runs without installing didn't download.");
    if (/\.7z$/.test(file)) { await un7z(file, to); await fsp.rm(file, { force: true }); } else await unzip(file, to);
    if (signer) for (const f of pickExes({ exe: exes }, await walk(to))) if (!(await signedBy(f, signer))) throw new Error("The download isn't signed by its maker, so it was deleted.");
  }
  async function fromWinget(t, to, type, line) {
    let r = await runProc('winget.exe', wingetDownloadArgs({ ...t, type }, to, true), {}, line);
    if (r.code !== 0 && type && t.kind !== 'installer') r = await runProc('winget.exe', wingetDownloadArgs(t, to, false), {}, line);
    if (r.error && r.error.code === 'ENOENT') throw new Error('winget is missing. Update "App Installer" in the Microsoft Store.');
    if (r.code !== 0) throw new Error(lastLine(r) || 'The download failed.');
    let version = '';
    for (const f of await fsp.readdir(to)) {
      const p = path.join(to, f);
      if (/\.yaml$/i.test(f)) { version = yamlVersion(await fsp.readFile(p, 'utf8')) || version; await fsp.rm(p, { force: true }); }
      else if (/\.zip$/i.test(f)) await unzip(p, to);
    }
    return version;
  }
  // the copy that runs without installing
  async function getRun(t, setup, version, to, line) {
    const how = t.run; await fsp.mkdir(to, { recursive: true });
    if (how.from === 'msi') { // only unpacks the installer's files, and changes nothing on this PC
      const r = await runProc('msiexec.exe', ['/a', `"${setup}"`, '/qn', `TARGETDIR="${to}"`], { windowsVerbatimArguments: true }); if (r.code !== 0) throw new Error(`Windows couldn't unpack the installer (code ${r.code}).`);
      for (const f of await walk(to, 0)) if (/\.msi$/i.test(f)) await fsp.rm(f, { force: true });
    } else if (how.from === 'setup') await un7z(setup, to);
    else if (how.from === 'winget') await fromWinget(t, to, how.type, line);
    else { if (!version) throw new Error("The version couldn't be read."); await fromUrl(fillUrl(how.url, version), to, how.signer, how.exe); }
    if (!pickExes(t, await walk(to)).length) throw new Error('The download had no program in it.');
  }
  async function getTool(t) {
    await ensure('Tools');
    const final = toolDir(t), tmp = final + '.new', old = final + '.old';
    // things the tool saved for itself, such as gigabytes of driver packs, move to the new copy. Moved back if that fails.
    const keep = async (from, to) => { for (const k of t.keep || []) if (fs.existsSync(path.join(from, k)) && !fs.existsSync(path.join(to, k))) await fsp.rename(path.join(from, k), path.join(to, k)); };
    const rescue = async () => { if (!fs.existsSync(final) && fs.existsSync(old)) await fsp.rename(old, final); if (!t.keep || !fs.existsSync(final)) return; for (const x of [tmp, old]) if (fs.existsSync(x)) await keep(x, final); };
    try {
      await rescue(); for (const x of [tmp, old]) await fsp.rm(x, { recursive: true, force: true });
      await fsp.mkdir(tmp, { recursive: true });
      const line = (l) => send('bench:progress', `${t.name}: ${l}`), rec = { at: Date.now() };
      let part = '';
      try { rec.version = await fromWinget(t, tmp, t.type, line); }
      catch (e) { // winget turns a download away until its list catches up with a new version
        if (!t.other || /winget is missing/.test(e.message)) throw e;
        await fsp.rm(tmp, { recursive: true, force: true }); await fsp.mkdir(tmp); line('Downloading from its maker…'); await fromUrl(t.other.url, tmp, t.other.signer, t.exe); rec.version = await latestVersion(t.id);
      }
      if (t.kind === 'installer') {
        const setup = (await walk(tmp, 0)).find((f) => /\.(exe|msi)$/i.test(f)); if (!setup) throw new Error('The download had no program in it.');
        rec.setup = path.basename(setup); rec.sha256 = await hashFile(setup);
        line('Getting the version that runs without installing…');
        try { await getRun(t, setup, rec.version, path.join(tmp, 'Run'), line); }
        catch (e) { await fsp.rm(path.join(tmp, 'Run'), { recursive: true, force: true }); part = e.message; if ((await toolState(t)).run.length) throw e; }
      } else if (!pickExes(t, await walk(tmp)).length) throw new Error('The download had no program in it.');
      await fsp.writeFile(path.join(tmp, '.workbench.json'), JSON.stringify(rec));
      try { if (fs.existsSync(final)) await keep(final, tmp); } catch { throw new Error('Close the tool first, then try again.'); }
      let had = false; try { await fsp.rename(final, old); had = true; } catch (e) { if (e.code !== 'ENOENT') throw new Error('Close the tool first, then try again.'); }
      try { await fsp.rename(tmp, final); } catch (e) { if (had) await fsp.rename(old, final); throw e; }
      await fsp.rm(old, { recursive: true, force: true }).catch(() => {});
      return { name: t.name, ok: true, part };
    } catch (e) {
      let safe = true; try { await rescue(); } catch { safe = false; }
      if (safe) await fsp.rm(tmp, { recursive: true, force: true }).catch(() => {});
      return { name: t.name, ok: false, error: e.message };
    }
  }
  handle('bench:toolsGet', once('Tool download', async (names) => { const out = []; for (const t of TOOLS.filter((x) => names.includes(x.name))) out.push(await getTool(t)); return out; }, 'drive'));

  // puts a saved tool on this PC, with nothing from the internet
  handle('bench:toolInstall', once('Tool install', async (name) => {
    const t = findTool(name), s = await toolState(t); if (!s.install) throw new Error(t.only || 'Download it first.');
    if (s.install === 'setup') {
      if (s.rec.sha256 && (await hashFile(s.setup)) !== s.rec.sha256) throw new Error('The saved copy is damaged. Download it again while online.');
      const r = /\.msi$/i.test(s.setup) ? await runProc('msiexec.exe', ['/i', s.setup, '/qn', '/norestart']) : await runProc(s.setup, (t.args || '').split(' ').filter(Boolean)), code = r.code | 0;
      if (![0, 3010, 1641].includes(code)) throw new Error(`The installer stopped with code ${code}.`);
      return { ok: true, name: t.name, how: 'setup', restart: code !== 0 };
    }
    const root = path.join(process.env.ProgramFiles || 'C:\\Program Files', COPIED), dest = path.join(root, safeName(t.name)), tmp = dest + '.new', old = dest + '.old';
    try {
      for (const x of [tmp, old]) await fsp.rm(x, { recursive: true, force: true });
      await fsp.mkdir(tmp, { recursive: true });
      if (t.copy === 'exe') for (const f of s.run) await fsp.copyFile(f, path.join(tmp, path.basename(f)));
      else await fsp.cp(s.from, tmp, { recursive: true, filter: (f) => path.basename(f) !== '.workbench.json' });
      let had = false; try { await fsp.rename(dest, old); had = true; } catch (e) { if (e.code !== 'ENOENT') throw new Error(`Close ${t.name} on this PC first, then try again.`); }
      try { await fsp.rename(tmp, dest); } catch (e) { if (had) await fsp.rename(old, dest); throw e; }
      await fsp.rm(old, { recursive: true, force: true }).catch(() => {});
      const exes = s.run.map((f) => path.join(dest, t.copy === 'exe' ? path.basename(f) : path.relative(s.from, f)));
      await runPs(copiedScript(t, dest, s.rec.version || '', exes, (await measure(dest)).size));
    } catch (e) { await fsp.rm(tmp, { recursive: true, force: true }).catch(() => {}); throw e.code === 'ENOSPC' ? new Error("There isn't enough space on this PC.") : e; }
    return { ok: true, name: t.name, how: 'copy' };
  }, 'pc', 'drive'));
  const mine = async () => (await walk(dir('My Apps'), 2)).filter((f) => /\.(exe|msi|bat|cmd|lnk)$/i.test(f)).map((f) => path.relative(dir('My Apps'), f));
  handle('bench:mine', mine);
  handle('bench:mineOpen', async (rel) => { if (!(await mine()).includes(rel)) throw new Error('That file is gone.'); const e = await shell.openPath(path.join(dir('My Apps'), rel)); if (e) throw new Error(e); return true; });
  handle('bench:folder', async (n) => { if (!['My Apps', 'Reports', 'Tools', 'Windows ISO', 'Installers', 'Drivers'].includes(n)) throw new Error('Unknown folder'); await shell.openPath(await ensure(n)); return true; });

  /* drivers kept on this drive */
  const DRV = 'Drivers';
  const wifiFile = async () => { try { return (await fsp.readdir(dir(DRV))).filter((x) => drivers.WIFI_FILE.test(x)).sort((a, b) => cmpVer(b.match(drivers.WIFI_FILE)[1], a.match(drivers.WIFI_FILE)[1]))[0] || ''; } catch { return ''; } };
  const drvInfo = async () => { const i = await runPs(drivers.DRIVER_INFO), list = await drivers.sets(dir(DRV)); return { i, list }; };
  handle('bench:drvState', async () => {
    const { i, list } = await drvInfo(), missing = arr(i.missing);
    const m = missing.length ? drivers.match(missing, await drivers.library(dir(DRV))) : { fits: [], none: [], files: [] };
    const intel = missing.some((d) => /network|wireless|wi-?fi|wlan/i.test(d.name || '') && arr(d.ids).some((x) => /VEN_8086/i.test(x)));
    return { missing: missing.length, fits: m.fits, none: m.none, sets: list, mine: list.find((s) => drivers.sameModel(s, i)) || null, saved: list.find((s) => s.pc === i.pc && drivers.sameModel(s, i)) || null, wifi: await wifiFile(), intel };
  });
  handle('bench:drvSave', once('Driver backup', async () => {
    const { i } = await drvInfo(), root = await ensure(DRV);
    const name = safeName(`${i.model || i.maker || 'PC'} ${i.pc}`).trim().slice(0, 80), end = path.join(root, name), part = end + '.part';
    const s = await fsp.statfs(root); if (Number(s.bavail) * Number(s.bsize) < 3e9) throw new Error('Needs at least 3 GB free on this drive.');
    await fsp.rm(part, { recursive: true, force: true }); await fsp.mkdir(part);
    try {
      send('bench:progress', 'Copying drivers. This can take a few minutes.');
      const r = await runProc('pnputil.exe', ['/export-driver', '*', part], {}, stream('bench:progress'));
      const count = (await drivers.library(part)).length;
      if (r.code !== 0 || !count) throw new Error(count ? `Some drivers didn't copy (code ${r.code}). Check there's enough room and try again.` : "There were no added drivers to copy, or Windows wouldn't copy them.");
      const size = (await measure(part)).size;
      await fsp.writeFile(path.join(part, 'info.json'), JSON.stringify({ pc: i.pc, name: await who.current(), maker: i.maker, model: i.model, at: Date.now(), count, size }));
      await fsp.rm(end, { recursive: true, force: true }); await fsp.rename(part, end);
      return { folder: name, count, size };
    } catch (e) { await fsp.rm(part, { recursive: true, force: true }).catch(() => {}); throw e; }
  }));
  // 0 done, 3010 done and needs a restart, 259 nothing here is better than what's installed
  const added = (code) => code === 0 || code === 3010;
  handle('bench:drvFix', once('Driver install', async () => {
    const { i } = await drvInfo(), m = drivers.match(i.missing, await drivers.library(dir(DRV)));
    if (!m.files.length) throw new Error('No saved driver fits the devices that need one.');
    let restart = false; const bad = [];
    for (const f of m.files) { send('bench:progress', `Installing ${path.basename(f)}`); const r = await runProc('pnputil.exe', ['/add-driver', f, '/install']); if (r.code === 3010) restart = true; if (!added(r.code) && r.code !== 259) bad.push(path.basename(f)); }
    const left = arr((await drvInfo()).i.missing).length, before = arr(i.missing).length;
    return { ok: left < before || restart, fixed: Math.max(0, before - left), left, restart, bad };
  }));
  handle('bench:drvBack', once('Driver install', async () => {
    const { i, list } = await drvInfo(), s = list.find((x) => drivers.sameModel(x, i));
    if (!s) throw new Error('No saved drivers from this model of PC.');
    const r = await runProc('pnputil.exe', ['/add-driver', path.join(dir(DRV), s.folder, '*.inf'), '/subdirs', '/install'], {}, stream('bench:progress'));
    if (!added(r.code) && r.code !== 259) throw new Error(`Some drivers didn't install (code ${r.code}). Restart, then check again.`);
    const left = arr((await drvInfo()).i.missing).length;
    return { ok: true, left, fixed: Math.max(0, arr(i.missing).length - left), restart: r.code === 3010, bad: [] };
  }));
  handle('bench:wifiGet', once('Wi-Fi driver download', async () => {
    const w = drivers.parseWifi(await getText(fetcher, drivers.WIFI_PAGE)); if (!w) throw new Error("Couldn't find the driver on Intel's page.");
    const have = await wifiFile(); if (have && cmpVer(have.match(drivers.WIFI_FILE)[1], w.version) >= 0) return { version: w.version, already: true };
    const root = await ensure(DRV), file = path.basename(w.url);
    await download(w.url, file, /O="?Intel Corporation/i, { dir: root, open: false });
    if (have) await fsp.rm(path.join(root, have), { force: true });
    return { version: w.version };
  }, 'drive'));
  handle('bench:wifiRun', async () => { const f = await wifiFile(); if (!f) throw new Error("Intel's Wi-Fi driver isn't saved on this drive."); const e = await shell.openPath(path.join(dir(DRV), f)); if (e) throw new Error(e); return true; });

  /* a plain list of installed apps, to look at after an erase */
  handle('bench:appList', async (lines) => {
    const L = arr(lines).map((x) => String(x).replace(/[\r\n]+/g, ' ')).filter(Boolean); if (!L.length) throw new Error('No apps were found.');
    const file = await reportFile('Installed apps', 'txt', 'apps');
    await fsp.writeFile(file, `Apps on ${os.hostname()}, ${new Date().toLocaleDateString('en-US', { dateStyle: 'long' })}\r\n\r\n${L.join('\r\n')}\r\n`);
    return { file, count: L.length };
  });

  /* "local": a one-word shortcut for a local account during Windows setup */
  const localDrives = async () => localacct.look((await runPs(localacct.DRIVES)).drives, path.parse(kit).root.slice(0, 2));
  handle('bench:localDrives', localDrives);
  handle('bench:localAdd', async (drive) => {
    const d = (await localDrives()).find((x) => x.drive === drive); if (!d) throw new Error("That drive isn't there any more. Plug it in and try again.");
    try { await localacct.add(d.drive + '\\', d.windows); } catch (e) { throw new Error(e.code ? `Couldn't write to ${d.drive}. It may be full or write-protected.` : e.message); }
    return d;
  });

  /* Windows 11 ISO */
  const ISO = 'Windows ISO', isoSay = (x) => send('bench:iso', x);
  const isoPage = async () => { try { return iso.parsePage(await getText(fetcher, iso.PAGE)); } catch { return null; } };
  handle('bench:isoCheck', async (quick) => iso.compare(await isoPage(), await iso.savedIsos(await ensure(ISO), !quick, (name) => isoSay({ phase: 'hash', name }))));
  handle('bench:isoGet', async () => {
    const d = await ensure(ISO);
    await iso.roomFor(d);
    isoWindow(d, async (x) => {
      if (x.phase !== 'file') return isoSay(x);
      try {
        if (!x.ok) throw new Error(x.error);
        isoSay({ phase: 'verify' });
        const page = await isoPage(), sha = await hashFile(x.part);
        const known = page && Object.keys(page.hashes).length;
        if (known && !page.hashes[sha]) throw new Error("The ISO didn't match Microsoft's checksum, so it was deleted. Try again.");
        await fsp.rename(x.part, path.join(d, x.name)); await iso.remember(d, x.name, sha).catch(() => {}); isoSay({ phase: 'done', ok: true, note: known ? '' : "ISO saved, but Microsoft's checksums couldn't be read. Press Check later to verify it." });
      } catch (e) { await fsp.rm(x.part, { force: true }).catch(() => {}); isoSay({ phase: 'done', ok: false, error: e.message }); }
    });
    return true;
  });
  handle('bench:isoStop', () => { isoWindow.stop(); return true; });
  handle('bench:isoDelete', async (names) => { for (const n of names) { if (path.basename(n) !== n || !/\.iso$/i.test(n)) throw new Error('Unknown file'); await fsp.rm(path.join(dir(ISO), n), { force: true }); } return true; });

  /* new PC setup: installs with winget, or from copies saved in the Installers folder */
  const appDir = (a) => path.join(dir('Installers'), safeName(a.id.replace(/\./g, '-')));
  const saved = async (a) => {
    try {
      const j = JSON.parse(await fsp.readFile(path.join(appDir(a), 'saved.json'), 'utf8'));
      if (path.basename(j.file) !== j.file || !j.file.toLowerCase().endsWith('.' + a.ext)) return null;
      const file = path.join(appDir(a), j.file);
      return { ...j, path: file, size: (await fsp.stat(file)).size };
    } catch { return null; }
  };
  const lastLine = (r) => r.output.split(/\r?\n/).map(cleanLine).filter(Boolean).pop() || '';
  const noWinget = (r) => r.error && r.error.code === 'ENOENT';
  const isOnline = async () => { try { const r = await fetcher('https://cdn.winget.microsoft.com/cache/source2.msix', { method: 'HEAD', signal: AbortSignal.timeout(8000) }); return r.ok; } catch { return false; } };

  handle('bench:apps', async () => Promise.all(APPS.map(async (a) => { const s = await saved(a); return { id: a.id, name: a.name, group: a.group, desc: a.desc, saved: s ? { version: s.version, size: s.size } : null }; })));

  async function saveApp(a, line) {
    const final = appDir(a), tmp = final + '.new', old = final + '.old';
    try {
      for (const x of [tmp, old]) await fsp.rm(x, { recursive: true, force: true });
      await fsp.mkdir(tmp, { recursive: true });
      const r = await runProc('winget.exe', appDownloadArgs(a, tmp), {}, line);
      if (noWinget(r)) throw new Error('winget is missing. Update "App Installer" in the Microsoft Store.');
      if (r.code !== 0) throw new Error(lastLine(r) || 'The download failed.');
      let version = '', files = [];
      for (const f of await fsp.readdir(tmp)) {
        const p = path.join(tmp, f);
        if (/\.yaml$/i.test(f)) { version = yamlVersion(await fsp.readFile(p, 'utf8')) || version; await fsp.rm(p, { force: true }); }
        else if (f.toLowerCase().endsWith('.' + a.ext)) files.push(f);
      }
      if (files.length !== 1) throw new Error("The download wasn't the kind of installer expected.");
      await fsp.writeFile(path.join(tmp, 'saved.json'), JSON.stringify({ file: files[0], version, at: Date.now(), sha256: await hashFile(path.join(tmp, files[0])) }));
      let had = false; try { await fsp.rename(final, old); had = true; } catch (e) { if (e.code !== 'ENOENT') throw e; }
      try { await fsp.rename(tmp, final); } catch (e) { if (had) await fsp.rename(old, final); throw e; }
      await fsp.rm(old, { recursive: true, force: true }).catch(() => {});
      return { id: a.id, name: a.name, ok: true };
    } catch (e) { await fsp.rm(tmp, { recursive: true, force: true }).catch(() => {}); return { id: a.id, name: a.name, ok: false, error: e.message }; }
  }
  async function installSaved(a, s) {
    if ((await hashFile(s.path)) !== s.sha256) return { ok: false, error: 'The saved copy is damaged. Save it again while online.' };
    const r = a.ext === 'msi' ? await runProc('msiexec.exe', ['/i', s.path, '/qn', '/norestart']) : await runProc(s.path, a.args ? a.args.split(' ') : []);
    const code = r.code | 0;
    return { ok: [0, 3010, 1641].includes(code), offline: true, error: `The installer stopped with code ${code}.` };
  }
  handle('bench:appsSave', once('Saving installers', async (ids) => {
    const list = withNeeds(APPS, ids), out = [];
    for (let k = 0; k < list.length; k++) { const a = list[k], msg = (line) => send('bench:install', { index: k, total: list.length, name: a.name, line }); msg('Downloading…'); out.push(await saveApp(a, msg)); }
    return out;
  }, 'drive'));
  handle('bench:install', once('App install', async (ids) => {
    const online = await isOnline(), out = [];
    const list = online ? APPS.filter((a) => ids.includes(a.id)) : withNeeds(APPS, ids);
    for (let k = 0; k < list.length; k++) {
      const a = list[k], msg = (line) => send('bench:install', { index: k, total: list.length, name: a.name, line });
      msg('Starting…');
      let res = null;
      if (online) {
        const r = await runProc('winget.exe', ['install', '--id', a.id, '--exact', '--source', 'winget', '--silent', '--accept-package-agreements', '--accept-source-agreements', '--disable-interactivity'], {}, msg);
        const code = r.code | 0; // -1978335189 = already installed and up to date
        res = { ok: !r.error && (code === 0 || code === -1978335189), already: code === -1978335189, error: noWinget(r) ? 'winget is missing. Update "App Installer" in the Microsoft Store.' : lastLine(r) };
      }
      if (!res || !res.ok) {
        const s = await saved(a);
        if (s) { msg('Installing the saved copy…'); res = await installSaved(a, s); } else if (!res) res = { ok: false, error: 'No internet, and no saved copy on this drive.' };
      }
      out.push({ id: a.id, name: a.name, ...res });
    }
    return out;
  }, 'pc', 'drive'));

  /* keep everything already on the drive up to date */
  let stop = false;
  const onDrive = async () => {
    const list = [];
    for (const t of TOOLS) { const s = await toolState(t); if (saved1(s)) list.push({ id: t.id, name: t.name, days: t.days, have: s.rec.version || '', at: s.rec.at || 0, half: half(t, s), get: () => getTool(t) }); }
    for (const a of APPS) { const s = await saved(a); if (s) list.push({ id: a.id, name: a.name, have: s.version || '', at: s.at || 0, get: (line) => saveApp(a, line) }); }
    return list;
  };
  const latestVersion = async (id) => { const r = await runProc('winget.exe', ['show', '--id', id, '--exact', '--source', 'winget', '--versions', '--accept-source-agreements', '--disable-interactivity']); if (noWinget(r)) throw new Error('winget is missing. Update "App Installer" in the Microsoft Store.'); return r.code === 0 ? firstVersion(r.output) : ''; };
  const updateDrive = once('Updating saved tools and installers', async () => {
    stop = false;
    if (!(await isOnline())) throw new Error('No internet, so nothing was updated.');
    const list = await onDrive(), old = [], out = { checked: list.length, updated: [], failed: [], unknown: 0, stopped: false };
    const say = (x) => send('bench:drive', x);
    for (let k = 0; k < list.length && !stop; k++) {
      const x = list[k]; say({ phase: 'check', index: k, total: list.length, name: x.name });
      let v; try { v = await latestVersion(x.id); } catch (e) { say({ phase: 'done', ...out, stopped: true }); throw e; }
      if (!v) out.unknown++;
      else if (v !== x.have || x.half || (x.days && Date.now() - x.at > x.days * 864e5)) old.push(x);
    }
    for (let k = 0; k < old.length && !stop; k++) {
      const x = old[k], line = (l) => say({ phase: 'get', index: k, total: old.length, name: x.name, line: l }); line('Downloading…');
      const r = await x.get(line); (r.ok ? out.updated : out.failed).push(r.ok ? x.name : `${x.name} (${r.error})`);
    }
    out.stopped = stop;
    if (!stop) prefs.set({ driveAt: Date.now() });
    say({ phase: 'done', ...out });
    return out;
  }, 'drive');
  const driveState = async () => { const p = prefs.get(); return { count: (await onDrive()).length, at: p.driveAt || 0, mine: arr(p.myPCs).includes(os.hostname()), asked: arr(p.askedPCs).includes(os.hostname()), busy: jobs.drive || '' }; };
  handle('bench:driveState', driveState);
  handle('bench:driveUpdate', updateDrive);
  handle('bench:driveStop', () => { stop = true; return true; });
  handle('bench:driveMine', (on) => {
    const h = os.hostname(), p = prefs.get(), rest = arr(p.myPCs).filter((x) => x !== h), asked = arr(p.askedPCs).filter((x) => x !== h);
    prefs.set({ myPCs: on ? [...rest, h] : rest, askedPCs: [...asked, h] }); return !!on;
  });
  handle('bench:debloatCopy', async () => { try { return (await fsp.readFile(path.join(dir('Scripts'), 'Win11Debloat-offline', 'VERSION.txt'), 'utf8')).trim(); } catch { return ''; } });
  const updateDebloat = async () => {
    const r = await runProc('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(dir('Scripts'), 'Win11Debloat-Launcher.ps1'), '-UpdateCopy']);
    return { ok: r.code === 0, msg: r.output.split(/\r?\n/).map(cleanLine).filter(Boolean).pop() || "The offline copy couldn't be updated." };
  };
  handle('bench:debloatUpdate', once('Offline copy update', updateDebloat, 'drive'));
  handle('bench:debloat', async () => {
    const f = (await walk(dir('Scripts'), 0)).filter((x) => /^Run-Win11Debloat.*\.bat$/i.test(path.basename(x))).sort().pop();
    if (!f) throw new Error('Run-Win11Debloat is missing from the Scripts folder.');
    const e = await shell.openPath(f); if (e) throw new Error(e); return true;
  });
  // when the app opens: only on the owner's own PCs, at most once a day
  const autoDrive = async () => { const s = await driveState(); if (s.mine && !s.busy && s.count && Date.now() - s.at > 20 * 3600e3) await updateDrive(); };
  return { updateDebloat, autoDrive, note };
}

module.exports = { register, repairStep, stepText, healthPart, PARTS, QUICK, HEALTH, GPU_INFO, BITLOCKER, REPAIRS, REPAIR_PS, findings, healthTables, reportHtml, intelLine, parseIntel, parseAmdPage, parseAmdList, amdCheck, intelCheck, goodTarget, pickExes, wingetDownloadArgs, fillUrl, copiedScript, appDownloadArgs, withNeeds, firstVersion, measure };
