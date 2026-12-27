// PC Workbench — Discord updates. Discord updates itself, but only while it starts, and winget doesn't see most of it: its list can be behind,
// it doesn't know Discord's separately updated parts (voice, overlay), and it can't tell that an old copy is still running.
// So this asks Discord's own update service, and updates by closing Discord and starting it again as the same person.
const crypto = require('crypto');
const path = require('path').win32;
const { cmpVer } = require('./lib');

const KINDS = [
  { id: 'Discord.Discord', name: 'Discord', dir: 'Discord', channel: 'stable' },
  { id: 'Discord.Discord.PTB', name: 'Discord PTB', dir: 'DiscordPTB', channel: 'ptb' },
  { id: 'Discord.Discord.Canary', name: 'Discord Canary', dir: 'DiscordCanary', channel: 'canary' },
];
const exeOf = (k) => `${k.dir}.exe`;
const psStr = (s) => "'" + String(s).replace(/'/g, "''") + "'";
const service = (channel, arch) => `https://updates.discord.com/distributions/app/manifests/latest?channel=${channel}&platform=win&arch=${arch}`;

// Every Discord process with its folder, so that only the copy being updated is touched
const RUNNING = `'@@R ' + (ConvertTo-Json -Compress -InputObject @(Get-Process -Name Discord, DiscordPTB, DiscordCanary -ErrorAction SilentlyContinue | ForEach-Object { [string]$_.Path } | Where-Object { $_ } | Sort-Object -Unique))`;
const closeScript = (dir) => `
$dir = ${psStr(dir + '\\')}
for ($i = 0; $i -lt 20; $i++) {
  $p = @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($dir, [StringComparison]::OrdinalIgnoreCase) })
  if (-not $p.Count) { break }
  $p | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Milliseconds 500
}
'@@R ' + (ConvertTo-Json -Compress -InputObject @{ closed = (-not $p.Count) })
`;
// Workbench runs as administrator and Discord shouldn't, so a task starts it with the person's normal rights. A task's programs
// run at a low priority unless told otherwise, which would hurt calls. Removing the task leaves Discord open.
const startScript = (file, args, proc, name) => `
$name = ${psStr(name)}; $up = $false
$act = New-ScheduledTaskAction -Execute ${psStr(`"${file}"`)} -Argument ${psStr(args)} -WorkingDirectory ${psStr(path.dirname(file))}
$who = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
$set = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -Priority 4 -ExecutionTimeLimit ([TimeSpan]::Zero)
[void](Register-ScheduledTask -TaskName $name -Action $act -Principal $who -Settings $set -Force)
try {
  Start-ScheduledTask -TaskName $name
  for ($i = 0; $i -lt 60 -and -not $up; $i++) { Start-Sleep -Milliseconds 500; $up = [bool]@(Get-Process -Name ${psStr(proc)} -ErrorAction SilentlyContinue).Count }
} finally { Unregister-ScheduledTask -TaskName $name -Confirm:$false }
'@@R ' + (ConvertTo-Json -Compress -InputObject @{ up = $up })
`;

function make({ runPs, fetcher, fs, env = process.env, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), every = 2000, quiet = 180000, limit = 1200000 }) {
  const fsp = fs.promises, kindOf = (id) => KINDS.find((k) => k.id === id);
  const names = async (d) => { try { return await fsp.readdir(d); } catch { return []; } };
  const has = (f) => fsp.access(f).then(() => true, () => false);
  const dirOf = (k) => path.join(env.LOCALAPPDATA || '', k.dir);

  // The newest complete version on the disk. Discord leaves empty folders of old versions behind.
  async function installed(k) {
    if (!env.LOCALAPPDATA) return null;
    const dir = dirOf(k), all = (await names(dir)).filter((n) => /^app-\d+(\.\d+)+$/.test(n)).map((n) => n.slice(4)).sort((a, b) => cmpVer(b, a));
    for (const version of all) {
      if (!(await has(path.join(dir, `app-${version}`, exeOf(k))))) continue;
      const parts = {};
      for (const n of await names(path.join(dir, `app-${version}`, 'modules'))) { const m = n.match(/^(\w+)-(\d+)$/); if (m) parts[m[1]] = Math.max(parts[m[1]] || 0, +m[2]); }
      return { dir, version, parts };
    }
    return null;
  }
  async function running() { return [].concat((await runPs(RUNNING)) || []).map(String); }
  // The lowest version that is open, or '' when this Discord is closed
  function openVersion(paths, dir) {
    const at = dir.toLowerCase() + '\\app-';
    return paths.map((p) => p.toLowerCase()).filter((p) => p.startsWith(at)).map((p) => p.slice(at.length).split('\\')[0]).sort(cmpVer)[0] || '';
  }
  // Discord's own record names the build it follows, such as "host/app/stable/win/x64"
  async function archOf(k, dir) {
    try { const m = (await fsp.readFile(path.join(dir, 'installer.db'))).toString('latin1').match(new RegExp(`host/app/${k.channel}/win/(x64|x86|arm64)`)); if (m) return m[1]; } catch { /* the usual one */ }
    return 'x64';
  }
  async function newest(k, dir) {
    try {
      const r = await fetcher(service(k.channel, await archOf(k, dir)), { cache: 'no-store', signal: AbortSignal.timeout(20000) });
      if (!r.ok) return null;
      const j = await r.json(), v = j.full.host_version;
      if (!Array.isArray(v) || !v.length || !v.every(Number.isInteger)) return null;
      const parts = {};
      for (const [n, m] of Object.entries(j.modules || {})) if (m && m.full && Number.isInteger(m.full.module_version)) parts[n] = m.full.module_version;
      return { version: v.join('.'), parts };
    } catch { return null; }
  }
  const oldParts = (have, want) => Object.keys(have.parts).filter((n) => want.parts[n] > have.parts[n]);
  const same = (a, b) => cmpVer(a, b) === 0;

  // What is waiting for one Discord. null when there's nothing.
  function waiting(k, have, want, open) {
    const row = (version, available, note) => ({ id: k.id, name: k.name, version, available, source: 'Discord', explicit: false, note });
    const how = open ? 'Closes Discord and opens it again, which ends a call' : 'Opens Discord, which updates as it starts';
    if (want && cmpVer(want.version, have.version) > 0) return row(open || have.version, want.version, how);
    if (open && cmpVer(have.version, open) > 0) return row(open, have.version, `Already downloaded. ${how}`);
    if (want && same(want.version, have.version) && oldParts(have, want).length) return row(have.version, 'newer parts', `Discord's voice and other parts update separately. ${how}`);
    return null;
  }

  // One entry for each Discord on this PC. `sure` is false when Discord's service didn't answer, so winget's word still counts.
  async function check() {
    const found = (await Promise.all(KINDS.map(async (k) => ({ k, have: await installed(k) })))).filter((x) => x.have);
    if (!found.length) return [];
    const open = await running().catch(() => []);
    return Promise.all(found.map(async ({ k, have }) => { const want = await newest(k, have.dir); return { id: k.id, sure: !!want, row: waiting(k, have, want, openVersion(open, have.dir)) }; }));
  }

  // Grows while Discord is downloading or unpacking, so that a slow connection isn't mistaken for a stuck update
  async function sizeOf(p, depth = 0) {
    let s; try { s = await fsp.stat(p); } catch { return 0; }
    if (!s.isDirectory()) return s.size;
    let sum = 1; if (depth < 6) for (const n of await names(p)) sum += await sizeOf(path.join(p, n), depth + 1);
    return sum;
  }
  async function activity(dir) { let sum = 0; for (const n of await names(dir)) if (/^(\.app-|download|packages|installer\.db|app-)/.test(n)) sum += /^app-/.test(n) ? 1 + (await names(path.join(dir, n, 'modules'))).length : await sizeOf(path.join(dir, n)); return sum; }

  // `available` is winget's version, for when Discord's service doesn't answer
  async function update(id, onLine = () => {}, available = '') {
    const k = kindOf(id), have = k && (await installed(k));
    if (!have) return { ok: false, message: "Discord isn't installed for this Windows user." };
    const want = (await newest(k, have.dir)) || { version: /^[\d.]+$/.test(available) && cmpVer(available, have.version) > 0 ? available : have.version, parts: {} };
    const wasOpen = !!openVersion(await running().catch(() => []), have.dir);
    onLine(`Closing ${k.name}…`);
    if (!(await runPs(closeScript(have.dir))).closed) return { ok: false, message: `${k.name} couldn't be closed. Close it, also next to the clock, then update again.` };
    // the same command Discord puts in the startup list. Older copies only have Update.exe.
    const own = path.join(have.dir, exeOf(k)), file = (await has(own)) ? own : path.join(have.dir, 'Update.exe');
    onLine(`Opening ${k.name}, which updates as it starts…`);
    const args = `--processStart ${exeOf(k)}${wasOpen ? '' : ' --process-start-args "--start-inactive"'}`;
    let up = false, why = '';
    try { up = (await runPs(startScript(file, args, k.dir, `PC Workbench discord-${crypto.randomBytes(6).toString('hex')}`))).up; } catch (e) { why = ` ${e.message}`; }
    if (!up) return { ok: false, message: `${k.name} was closed but didn't open again. Open it from the Start menu, and it updates as it starts.${why}` };

    const start = Date.now(); let moved = start, last = -1, now = have;
    for (;;) {
      now = (await installed(k)) || now;
      const open = openVersion(await running().catch(() => []), have.dir);
      if (open && same(open, now.version) && cmpVer(now.version, want.version) >= 0 && !(same(now.version, want.version) && oldParts(now, want).length)) return { ok: true, version: now.version };
      const size = await activity(have.dir); if (size !== last) { last = size; moved = Date.now(); }
      if (Date.now() - moved >= quiet || Date.now() - start >= limit) break;
      onLine(cmpVer(want.version, now.version) > 0 ? `${k.name} is downloading version ${want.version}…` : `${k.name} is finishing the update…`);
      await sleep(every);
    }
    return { ok: false, unchanged: true, message: `${k.name} was opened again but hasn't finished updating from version ${have.version}. It may still be working on it, so check again in a few minutes.` };
  }
  return { check, update, handles: (id) => !!kindOf(id), installed: async (id) => !!(kindOf(id) && (await installed(kindOf(id)))) };
}
module.exports = { make, RUNNING, closeScript, startScript };
