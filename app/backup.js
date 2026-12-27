// PC Workbench — whose files are where, and putting a backup back.
// Windows lets people move Documents, Pictures and so on to another drive, so the real places come from the registry.
const path = require('path');
const fs = require('./diskfs');
const fsp = fs.promises;
const W = path.win32;
const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const FOLDERS = { Desktop: 'Desktop', Documents: 'Personal', Pictures: 'My Pictures', Videos: 'My Video', Music: 'My Music', Downloads: '{374DE290-123F-4565-9164-39C4925E467B}', Favorites: 'Favorites' };
const NAMES = Object.keys(FOLDERS);
const INFO = 'PC Workbench backup.json';
const low = (p) => String(p).replace(/[\\/]+$/, '').toLowerCase();
const within = (p, dir) => low(p) === low(dir) || low(p).startsWith(low(dir) + '\\');
const drive = (p) => (String(p).match(/^([a-z]):/i) || ['', String(p).startsWith('\\\\') ? '\\\\' : ''])[1].toUpperCase();

/* ── whose files ── */
// Every account's folder, and who is signed in. That's the desktop's owner: the app itself may run as an administrator who only typed a password.
const PROFILES = `
$list = @(Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\ProfileList\\*' | Where-Object { $_.ProfileImagePath } | ForEach-Object { @{ path = [string]$_.ProfileImagePath; sid = [string]$_.PSChildName } }); $me = ''
try { $d = Get-CimInstance Win32_Process -Filter "Name='explorer.exe' AND SessionId=$((Get-Process -Id $PID).SessionId)" | Select-Object -First 1; if ($d) { $me = [string](Invoke-CimMethod -InputObject $d -MethodName GetOwnerSid).Sid } } catch { }
'@@R ' + (ConvertTo-Json -Compress -Depth 4 -InputObject @{ list = $list; me = $me })
`;
// Accounts Windows makes for itself: web sign-in, Application Guard, setup. A folder can have the PC's name added, as in WsiAccount.MYPC.
const OWN_NAME = /^(WsiAccount|WDAGUtilityAccount|DefaultAccount|defaultuser\d+)(\..+)?$/i;
// Services, web server pools, virtual machines and window drawing, then the built-in DefaultAccount and WDAGUtilityAccount
const OWN_SID = /^S-1-5-((80|82|83|90|96)-|21-.*-(503|504)$)/;
// The people to choose from, with whoever is signed in first. Only accounts known to be Windows' own are left out: a folder Windows has no record of can be someone's old files.
function people(names, dir, raw, own = '') {
  const list = arr(raw && raw.list), at = (n) => low(W.join(dir, n)), sid = (n) => String((list.find((p) => low(p.path) === at(n)) || {}).sid || '');
  const desk = list.find((p) => raw.me && p.sid === raw.me), isMe = (n) => at(n) === low(desk ? desk.path : own);
  const all = names.filter((n) => !/^(Public|Default|Default User|All Users)$/i.test(n));
  // setup sometimes leaves a person working in one of these, so whoever is signed in always stays
  const real = all.filter((n) => isMe(n) || !(OWN_NAME.test(n) || OWN_SID.test(sid(n)))), show = real.length ? real : all;
  return [...show.filter(isMe), ...show.filter((n) => !isMe(n))];
}

/* Reads where one person's folders are. Someone who isn't signed in has their settings file opened for a moment, then closed. */
const placesScript = (profile) => `
$dir = '${String(profile).replace(/'/g, "''")}'; $out = @{ found = $false; places = @{}; drives = @() }
$out.drives = @(Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | Where-Object { $_.Size } | ForEach-Object { @{ id = [string]$_.DeviceID; label = [string]$_.VolumeName; used = [double]$_.Size - [double]$_.FreeSpace } })
$p = Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\ProfileList\\*' | Where-Object { $_.ProfileImagePath -and $_.ProfileImagePath.TrimEnd('\\') -eq $dir } | Select-Object -First 1
if ($p) {
  $hive = $p.PSChildName; $sub = '\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders'; $mine = $false
  $k = [Microsoft.Win32.Registry]::Users.OpenSubKey($hive + $sub)
  if (-not $k) {
    $hive = 'PCWorkbenchRead'; $ErrorActionPreference = 'Continue'
    & reg.exe load "HKU\\$hive" "$dir\\NTUSER.DAT" 2>&1 | Out-Null; $mine = ($LASTEXITCODE -eq 0)
    if ($mine) { $k = [Microsoft.Win32.Registry]::Users.OpenSubKey($hive + $sub) }
  }
  if ($k) {
    $out.found = $true
    foreach ($n in $k.GetValueNames()) { $out.places[$n] = [string]$k.GetValue($n, '', 'DoNotExpandEnvironmentNames') }
    $k.Close()
  }
  if ($mine) { $k = $null; [GC]::Collect(); [GC]::WaitForPendingFinalizers(); & reg.exe unload "HKU\\$hive" 2>&1 | Out-Null }
}
'@@R ' + (ConvertTo-Json -Compress -Depth 4 -InputObject $out)
`;

// Registry values as real paths. Anything odd counts as not moved.
function places(raw, profile, env = {}) {
  const out = {};
  for (const [name, key] of Object.entries(FOLDERS)) {
    const v = String((raw && raw[key]) || '').replace(/%([^%]+)%/g, (m, k) => (/^userprofile$/i.test(k) ? profile : /^homedrive$/i.test(k) ? profile.slice(0, 2) : /^onedrive$/i.test(k) ? W.join(profile, 'OneDrive') : env[k.toUpperCase()] || m));
    out[name] = /^([a-z]:\\|\\\\)/i.test(v) && !v.includes('%') ? (/^[a-z]:\\$/i.test(v) ? v : v.replace(/\\+$/, '')) : W.join(profile, name);
  }
  return out;
}

const PROFILE_SKIP = /^(appdata|application data|local settings|contacts|links|searches|3d objects|intelgraphicsprofiles|microsoftedgebackups|\..*)$/i;
const ROOT_SKIP = /^(\$.*|windows(\..*)?|program files.*|programdata|perflogs|users|recovery|system volume information|documents and settings|config\.msi|msocache|onedrivetemp|intel|amd|nvidia|drivers|swsetup|system\.sav|hp|dell|esd|inetpub|boot|efi)$/i;
const isDir = async (p) => { try { return (await fsp.stat(p)).isDirectory(); } catch { return false; } };
// Is there at least one real file somewhere inside? Looks at 3,000 entries at most.
async function hasFiles(dir) {
  const stack = [dir]; let left = 3000;
  while (stack.length && left > 0) {
    let ents; try { ents = await fsp.readdir(stack.pop(), { withFileTypes: true }); } catch { continue; }
    for (const e of ents) { left--; if (e.isSymbolicLink() || /^(desktop\.ini|thumbs\.db)$/i.test(e.name)) continue; if (e.isDirectory()) stack.push(path.join(e.parentPath || e.path, e.name)); else return true; }
  }
  return left <= 0;
}
const dirsIn = async (d) => { try { return (await fsp.readdir(d, { withFileTypes: true })).filter((e) => e.isDirectory() && !e.isSymbolicLink()).map((e) => e.name); } catch { return []; } };

/* What a backup of this person covers.
 * folders: copied. extras: found elsewhere, copied when ticked. notes: things only the person can judge. */
async function look({ profile, raw, kit = '', io = { isDir, hasFiles, dirsIn } }) {
  const known = !!(raw && raw.found), at = places(known ? raw.places : {}, profile, process.env), folders = [], extras = [], notes = [], away = [];
  const inside = await io.dirsIn(profile);
  const one = inside.filter((n) => /^OneDrive/i.test(n)).map((n) => ({ name: n, to: 'OneDrive', path: W.join(profile, n) }));
  const covered = (p) => [...one, ...folders].some((f) => within(p, f.path));
  for (const n of NAMES) {
    const home = W.join(profile, n), moved = low(at[n]) !== low(home);
    if (moved && within(profile, at[n])) { notes.push(`${n} is set to ${at[n]}, which holds more than ${n}. Check it yourself.`); }
    else if (moved && !covered(at[n])) { if (await io.isDir(at[n])) folders.push({ name: n, to: n, path: at[n], moved: true }); else away.push({ name: n, path: at[n] }); }
    // files can be left behind in the usual place after a move
    if (inside.some((x) => x.toLowerCase() === n.toLowerCase()) && !covered(home) && (!moved || (await io.hasFiles(home)))) folders.push({ name: moved ? `${n} (usual place)` : n, to: n, path: home });
  }
  folders.push(...one);
  for (const [dir, skip] of [[profile, PROFILE_SKIP], [W.parse(profile).root, ROOT_SKIP]]) {
    for (const n of await io.dirsIn(dir)) { const p = W.join(dir, n); if (!skip.test(n) && !covered(p) && !folders.some((f) => within(f.path, p)) && !(kit && (within(kit, p) || within(p, kit))) && (await io.hasFiles(p))) extras.push({ name: n, path: p }); }
  }
  for (const d of arr(raw && raw.drives)) if (d.used > 1e9 && drive(d.id) !== drive(profile) && drive(d.id) !== drive(kit)) notes.push(`${d.id}${d.label ? ` (${d.label})` : ''} has files on it too. Look through it yourself.`);
  if (!known) notes.push("Couldn't check whether this person moved any folders to another drive. Look before you wipe the PC.");
  return { folders, extras, away, notes };
}

// Everything to copy, with a name of its own for each. "same" is already on the drive the copy goes to.
function items(seen, extras, target) {
  const all = [...seen.folders, ...seen.extras.filter((x) => arr(extras).includes(x.path)).map((x) => ({ ...x, to: '' }))], used = new Set(), copy = [], same = [];
  for (const f of all) {
    if (target && drive(f.path) === drive(target)) { same.push(f); continue; }
    let name = f.name; for (let k = 2; used.has(name.toLowerCase()); k++) name = `${f.name} ${k}`;
    used.add(name.toLowerCase()); copy.push({ ...f, name });
  }
  return { copy, same };
}
// robocopy options. A whole drive as the source would pass on its hidden mark and Windows' own folders.
const copyArgs = (from, to, more = []) => [from, to, '/E', '/XJ', '/R:1', '/W:1', '/COPY:DAT', '/DCOPY:T', '/MT:8', '/NP', '/NFL', '/NDL', ...(/^[a-z]:\\?$/i.test(from) ? ['/XD', '$RECYCLE.BIN', 'System Volume Information', '/A-:SH'] : []), ...more];

/* ── putting files back ── */
const OLD = /^PC-Backup-(.+)-(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)$/;
// Reads one backup folder. Ones made before 2.2.0 have no info file, so the folder names have to do.
async function read(dir) {
  const have = await dirsIn(dir), m = path.basename(dir).match(OLD);
  let j = null; try { j = JSON.parse(await fsp.readFile(path.join(dir, INFO), 'utf8')); } catch { /* an older backup */ }
  if (!j && !m) return null;
  const known = new Map(arr(j && j.items).map((x) => [String(x.name), x]));
  const list = have.filter((n) => (j ? known.has(n) : NAMES.includes(n) || /^OneDrive/i.test(n))).map((n) => { const x = known.get(n), to = x ? String(x.to || '') : /^OneDrive/i.test(n) ? 'OneDrive' : n; return { name: n, to: NAMES.includes(to) || to === 'OneDrive' ? to : '' }; });
  if (!list.length) return null;
  const at = j ? Number(j.at) : +new Date(+m[2], m[3] - 1, +m[4], +m[5], +m[6], +m[7]);
  return { dir, at, user: j ? String(j.user || '') : '', label: j ? `${j.user} on ${j.pc}` : m[1], items: list };
}
async function findIn(root, deep) {
  const out = []; const self = await read(root); if (self) return [self];
  for (const n of await dirsIn(root)) {
    const p = path.join(root, n);
    if (OLD.test(n)) { const b = await read(p); if (b) out.push(b); } else if (deep && !ROOT_SKIP.test(n)) for (const k of await dirsIn(p)) if (OLD.test(k)) { const b = await read(path.join(p, k)); if (b) out.push(b); }
  }
  return out;
}
// Where one folder goes back to: the person's real Documents and so on, wherever that is now
const goesTo = (item, at, profile) => (NAMES.includes(item.to) ? at[item.to] : W.join(profile, item.to === 'OneDrive' ? `Files from ${item.name}` : item.name));

// USB drives round times to 2 seconds, and older formats shift them by whole hours when the clocks change
const sameTime = (a, b) => { const d = Math.abs(a - b), h = d % 36e5; return d < 864e5 && (h < 3000 || h > 36e5 - 3000); };
// Compares without changing anything. fresh: not there yet. same: already there. other: a different file with that name is there.
async function compare(from, to) {
  const r = { fresh: 0, size: 0, same: 0, other: 0, names: [], unread: 0 }, stack = [''];
  while (stack.length) {
    const rel = stack.pop(); let ents; try { ents = await fsp.readdir(path.join(from, rel), { withFileTypes: true }); } catch { r.unread++; continue; }
    for (const e of ents) {
      if (e.isSymbolicLink()) continue; const p = path.join(rel, e.name);
      if (e.isDirectory()) { stack.push(p); continue; }
      const a = await fsp.lstat(path.join(from, p)).catch(() => null), b = await fsp.lstat(path.join(to, p)).catch(() => null);
      if (!a) r.unread++; else if (!b) { r.fresh++; r.size += a.size; } else if (a.size === b.size && sameTime(a.mtimeMs, b.mtimeMs)) r.same++;
      else if (/^(desktop\.ini|thumbs\.db)$/i.test(e.name)) r.same++; else { r.other++; if (r.names.length < 5) r.names.push(e.name); }
    }
  }
  return r;
}
module.exports = { NAMES, INFO, PROFILES, people, placesScript, places, look, items, copyArgs, read, findIn, goesTo, compare, drive, hasFiles };
