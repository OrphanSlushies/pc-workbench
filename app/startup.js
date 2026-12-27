// PC Workbench — the apps that start with Windows: which are turned on, which are running now, and which are no longer there.
const path = require('path').win32;
const fsp = require('./diskfs').promises;
const { startupLabel } = require('./lib');

// These run other people's scripts, so seeing one of them running says nothing about the startup entry by itself.
const HOSTS = '^(cmd|powershell|pwsh|wscript|cscript|mshta|rundll32|regsvr32|explorer|conhost|wt|msiexec|javaw?|pythonw?|node|autohotkey\\w*)\\.exe$';
const LIST = `
$ErrorActionPreference = 'SilentlyContinue'
$ap = 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved'
function Enabled($hive, $sub, $name) {
  $v = (Get-ItemProperty -Path "$($hive):\\$ap\\$sub" -Name $name).$name
  if ($v -is [byte[]] -and $v.Length -gt 0) { return (($v[0] -band 1) -eq 0) }
  return $true
}
function ExeOf($cmd) {
  $c = [Environment]::ExpandEnvironmentVariables([string]$cmd).Trim()
  if ($c -match '^"([^"]+)"') { return $Matches[1] }
  if ($c -match '^(.+?\\.exe)') { return $Matches[1] }
  return ($c -split ' ')[0]
}
function Prod($exe) { try { return [Diagnostics.FileVersionInfo]::GetVersionInfo($exe).ProductName } catch { return '' } }
function Pub($exe) { try { return [Diagnostics.FileVersionInfo]::GetVersionInfo($exe).CompanyName } catch { return '' } }
$out = @()
$keys = @(
  @{ hive = 'HKCU'; path = 'Software\\Microsoft\\Windows\\CurrentVersion\\Run'; sub = 'Run'; where = 'Registry (you)' },
  @{ hive = 'HKLM'; path = 'Software\\Microsoft\\Windows\\CurrentVersion\\Run'; sub = 'Run'; where = 'Registry (all users)' },
  @{ hive = 'HKLM'; path = 'Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run'; sub = 'Run32'; where = 'Registry (all users, 32-bit)' }
)
foreach ($k in $keys) {
  $item = Get-Item -Path "$($k.hive):\\$($k.path)"
  if (-not $item) { continue }
  foreach ($n in $item.GetValueNames()) {
    if (-not $n) { continue }
    $cmd = [string]$item.GetValue($n); $exe = ExeOf $cmd
    $out += [pscustomobject]@{ name = $n; command = $cmd; where = $k.where; hive = $k.hive; sub = $k.sub; value = $n; enabled = (Enabled $k.hive $k.sub $n); publisher = (Pub $exe); product = (Prod $exe); exe = $exe }
  }
}
$folders = @(
  @{ dir = [Environment]::GetFolderPath('Startup'); hive = 'HKCU'; where = 'Startup folder (you)' },
  @{ dir = [Environment]::GetFolderPath('CommonStartup'); hive = 'HKLM'; where = 'Startup folder (all users)' }
)
$sh = New-Object -ComObject WScript.Shell
foreach ($f in $folders) {
  foreach ($file in Get-ChildItem -Path $f.dir -File | Where-Object { $_.Name -ne 'desktop.ini' }) {
    $target = $file.FullName; $arg = ''
    if ($file.Extension -eq '.lnk') { $l = $sh.CreateShortcut($file.FullName); if ($l.TargetPath) { $target = $l.TargetPath; $arg = [string]$l.Arguments } }
    $out += [pscustomobject]@{ name = $file.BaseName; command = ("$target $arg").Trim(); where = $f.where; hive = $f.hive; sub = 'StartupFolder'; value = $file.Name; enabled = (Enabled $f.hive 'StartupFolder' $file.Name); publisher = (Pub $target); product = (Prod $target); exe = $target }
  }
}
# programs in this person's own session. A service with the same file runs in another one and isn't the startup app.
$me = [Diagnostics.Process]::GetCurrentProcess().SessionId
$run = @(Get-CimInstance Win32_Process -Filter "SessionId = $me" | ForEach-Object {
  [pscustomobject]@{ name = [string]$_.Name; path = [string]$_.ExecutablePath; cmd = $(if ($_.Name -match '${HOSTS}') { [string]$_.CommandLine } else { '' }) }
})
'@@R ' + (ConvertTo-Json -Compress -Depth 3 -InputObject @{ apps = @($out); running = $run })
`;

const low = (s) => String(s || '').toLowerCase();
const HOST = new RegExp(HOSTS, 'i');
const started = (command) => (String(command || '').match(/--processStart(?:=|\s+)"?([^"\\/]+?\.exe)/i) || [])[1];

// true: running. false: not running. null: can't tell, so nothing is claimed.
function isRunning(a, running) {
  const exe = low(a.exe), file = path.basename(exe), full = path.isAbsolute(exe); if (!/\.exe$/.test(file)) return null;
  if (HOST.test(file)) {
    const cmd = low(a.command), at = cmd.indexOf(file), args = at < 0 ? '' : cmd.slice(at + file.length).replace(/^"/, '').trim();
    return args && running.some((p) => low(p.name) === file && low(p.cmd).includes(args)) ? true : null;
  }
  // "Update.exe --processStart Discord.exe" runs app-1.2.3\Discord.exe, so the same file name deeper in the folder counts too
  const name = low(started(a.command)) || file, dir = path.dirname(exe).replace(/\\$/, '') + '\\';
  const inside = (p) => !full || !p.path || low(p.path).startsWith(dir); // Windows hides where some programs are
  if (running.some((p) => low(p.name) === name && inside(p))) return true;
  // ProtonVPN.Launcher.exe opens v4.1\ProtonVPN.Client.exe and closes: anything running from the launcher's own folder counts
  const own = full && dir.split('\\').length > 3 && !/^[a-z]:\\windows\\/.test(dir);
  return own && /(launcher|updater?|starter|stub)\.exe$/.test(name) && running.some((p) => p.path && low(p.path).startsWith(dir));
}
const isMissing = (exe) => (exe && path.isAbsolute(exe) ? fsp.access(exe).then(() => false, (e) => e.code === 'ENOENT') : Promise.resolve(false));

async function list(runPs) {
  const r = await runPs(LIST); if (!r || !r.apps) throw new Error("Couldn't read the startup apps.");
  const running = [].concat(r.running || []);
  return Promise.all([].concat(r.apps).filter((x) => x && x.value).map(async (x) => {
    const missing = await isMissing(x.exe);
    // an empty list means Windows didn't answer, since this app itself is always running
    return { ...x, name: startupLabel(x), missing, running: running.length ? isRunning(x, running) : null };
  }));
}

// What the health check keeps
const brief = (L) => L.map((x) => ({ name: x.name, on: !!x.enabled, running: x.running, missing: x.missing }));
const names = (L) => {
  const m = new Map(); for (const x of L) m.set(x.name, (m.get(x.name) || 0) + 1);
  return [...m].sort((a, b) => a[0].localeCompare(b[0])).map(([n, c]) => (c > 1 ? `${n} (${c} entries)` : n)).join(', ');
};
function rows(L) {
  if (!L) return [['Count', "Couldn't be read"]];
  const run = L.filter((x) => x.running), rest = L.filter((x) => !x.running), here = rest.filter((x) => !x.missing), on = here.filter((x) => x.on);
  return [
    ['Count', L.length ? `${L.length} in total, ${L.filter((x) => x.on).length} turned on, ${run.length} running now` : '0'],
    ['Running now', names(run.map((x) => (x.on ? x : { name: `${x.name} (turned off at startup)` })))],
    ['Turned on, not running', names(on.filter((x) => x.running === false))],
    ["Turned on, can't tell if running", names(on.filter((x) => x.running !== false))],
    ['Turned off', names(here.filter((x) => !x.on))],
    ['Program not found', names(rest.filter((x) => x.missing))],
  ].filter((r) => r[1]);
}

module.exports = { LIST, list, isRunning, isMissing, started, brief, rows };
