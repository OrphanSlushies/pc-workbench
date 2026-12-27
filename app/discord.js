// PC Workbench — Discord updates. Discord updates itself, and winget misses most of it. One Discord can hold two editions side by side: the usual
// one (1.0.x, folders app-…) and a newer one (2.0.x, folders phoenix-…), and winget only knows the first. winget also doesn't know Discord's
// separately updated parts (voice, overlay), and can't tell that an old copy is still running.
// Whichever edition is open keeps both up to date. The usual one does it while it starts and then opens the new version. The newer one does it in the
// background, half a minute after it starts, and needs another start to change over.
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
const EDITIONS = ['app', 'phoenix'];
const service = (edition, channel, arch) => `https://updates.discord.com/distributions/${edition}/manifests/latest?channel=${channel}&platform=win&arch=${arch}`;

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

function make({ runPs, fetcher, fs, env = process.env, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), every = 2000, settle = 15000, quiet = 180000, limit = 1200000 }) {
  const fsp = fs.promises, kindOf = (id) => KINDS.find((k) => k.id === id);
  const names = async (d) => { try { return await fsp.readdir(d); } catch { return []; } };
  const has = (f) => fsp.access(f).then(() => true, () => false);
  const dirOf = (k) => path.join(env.LOCALAPPDATA || '', k.dir);

  // The newest complete version of each edition on the disk. Discord leaves empty folders of old versions behind.
  async function installed(k) {
    if (!env.LOCALAPPDATA) return null;
    const dir = dirOf(k), all = await names(dir), editions = {};
    for (const e of EDITIONS) {
      const versions = all.map((n) => (n.match(new RegExp(`^${e}-(\\d+(?:\\.\\d+)+)$`)) || [])[1]).filter(Boolean).sort((a, b) => cmpVer(b, a));
      for (const version of versions) {
        if (!(await has(path.join(dir, `${e}-${version}`, exeOf(k))))) continue;
        const parts = {};
        // the newer edition carries its parts with it
        if (e === 'app') for (const n of await names(path.join(dir, `app-${version}`, 'modules'))) { const m = n.match(/^(\w+)-(\d+)$/); if (m) parts[m[1]] = Math.max(parts[m[1]] || 0, +m[2]); }
        editions[e] = { version, parts }; break;
      }
    }
    return Object.keys(editions).length ? { dir, editions } : null;
  }
  async function running() { return [].concat((await runPs(RUNNING)) || []).map(String); }
  // What is open: the edition, and its lowest version if two are open for a moment. null when this Discord is closed.
  function openOne(paths, dir) {
    const at = dir.toLowerCase() + '\\', open = paths.map((p) => p.toLowerCase()).filter((p) => p.startsWith(at)).map((p) => p.slice(at.length).match(/^(app|phoenix)-([\d.]+)\\/)).filter(Boolean);
    return open.map((m) => ({ edition: m[1], version: m[2] })).sort((a, b) => cmpVer(a.version, b.version))[0] || null;
  }
  // The edition Discord's own launcher opens
  async function chosen(dir, have) {
    try { const m = (await fsp.readFile(path.join(dir, 'launcher_settings.toml'))).toString('utf8').match(/^\s*distribution\s*=\s*"(\w+)"/m); if (m && have.editions[m[1]]) return m[1]; } catch { /* the usual one */ }
    return have.editions.app ? 'app' : 'phoenix';
  }
  // Discord's own record names the build it follows, such as "host/app/stable/win/x64"
  async function archOf(k, dir, edition) {
    try { const m = (await fsp.readFile(path.join(dir, 'installer.db'))).toString('latin1').match(new RegExp(`host/${edition}/${k.channel}/win/(x64|x86|arm64)`)); if (m) return m[1]; } catch { /* the usual one */ }
    return 'x64';
  }
  async function newest(k, dir, edition) {
    try {
      const r = await fetcher(service(edition, k.channel, await archOf(k, dir, edition)), { cache: 'no-store', signal: AbortSignal.timeout(20000) });
      if (!r.ok) return null;
      const j = await r.json(), v = j.full.host_version;
      if (!Array.isArray(v) || !v.length || !v.every(Number.isInteger)) return null;
      const parts = {};
      for (const [n, m] of Object.entries(j.modules || {})) if (m && m.full && Number.isInteger(m.full.module_version)) parts[n] = m.full.module_version;
      return { version: v.join('.'), parts, optional: j.required_update === false }; // Discord skips optional ones by itself
    } catch { return null; }
  }
  const newestAll = async (k, have) => Object.fromEntries(await Promise.all(Object.keys(have.editions).map(async (e) => [e, await newest(k, have.dir, e)])));
  const same = (a, b) => cmpVer(a, b) === 0;
  const behind = (h, w) => !!w && !w.optional && cmpVer(w.version, h.version) > 0;
  const oldParts = (h, w) => !!w && same(w.version, h.version) && Object.keys(h.parts).some((n) => w.parts[n] > h.parts[n]);

  // What is waiting for one Discord. null when there's nothing. `first` is the edition in use, which is named if both are behind.
  function waiting(k, have, want, open, first) {
    const row = (version, available, note) => ({ id: k.id, name: k.name, version, available, source: 'Discord', explicit: false, note });
    const how = open ? 'Closes Discord and opens it again, which ends a call' : 'Opens Discord, which then updates itself';
    const order = Object.keys(have.editions).sort((a, b) => (b === first) - (a === first)), E = have.editions;
    for (const e of order) if (behind(E[e], want[e])) return row(open && open.edition === e ? open.version : E[e].version, want[e].version, how);
    if (open && E[open.edition] && cmpVer(E[open.edition].version, open.version) > 0) return row(open.version, E[open.edition].version, `Already downloaded. ${how}`);
    for (const e of order) if (oldParts(E[e], want[e])) return row(E[e].version, 'newer parts', `Discord's voice and other parts update separately. ${how}`);
    return null;
  }

  // One entry for each Discord on this PC. `sure` is false when Discord's service didn't answer, so winget's word still counts.
  async function check() {
    const found = (await Promise.all(KINDS.map(async (k) => ({ k, have: await installed(k) })))).filter((x) => x.have);
    if (!found.length) return [];
    const paths = await running().catch(() => []);
    return Promise.all(found.map(async ({ k, have }) => {
      const want = await newestAll(k, have), open = openOne(paths, have.dir), first = open ? open.edition : await chosen(have.dir, have);
      return { id: k.id, sure: Object.values(want).every(Boolean), row: waiting(k, have, want, open, first) };
    }));
  }

  // Grows while Discord is downloading or unpacking, so that a slow connection isn't mistaken for a stuck update
  async function sizeOf(p, depth = 0) {
    let s; try { s = await fsp.stat(p); } catch { return 0; }
    if (!s.isDirectory()) return s.size;
    let sum = 1; if (depth < 6) for (const n of await names(p)) sum += await sizeOf(path.join(p, n), depth + 1);
    return sum;
  }
  async function activity(dir) { let sum = 0; for (const n of await names(dir)) if (/^(\.(app|phoenix)-|download|packages|installer\.db|app-|phoenix-)/.test(n)) sum += /^(app|phoenix)-/.test(n) ? 1 + (await names(path.join(dir, n, 'modules'))).length : await sizeOf(path.join(dir, n)); return sum; }

  // `available` is winget's version, for when Discord's service doesn't answer
  async function update(id, onLine = () => {}, available = '') {
    const k = kindOf(id), have = k && (await installed(k));
    if (!have) return { ok: false, message: "Discord isn't installed for this Windows user." };
    const want = await newestAll(k, have), before = openOne(await running().catch(() => []), have.dir), first = before ? before.edition : await chosen(have.dir, have);
    // winget's version is for the usual edition
    if (!want.app && have.editions.app && /^[\d.]+$/.test(available) && cmpVer(available, have.editions.app.version) > 0 && available.split('.')[0] === have.editions.app.version.split('.')[0]) want.app = { version: available, parts: {} };
    const lead = Object.keys(have.editions).find((e) => behind(have.editions[e], want[e])) || first, old = before && before.edition === lead ? before.version : have.editions[lead].version;

    const restart = async () => {
      if (!(await runPs(closeScript(have.dir))).closed) return `${k.name} couldn't be closed. Close it, also next to the clock, then update again.`;
      // The same commands Discord uses itself. Update.exe always opens the usual edition, the other one opens the chosen edition.
      const own = path.join(have.dir, exeOf(k)), direct = (await has(own)) && !(first === 'app' && (await chosen(have.dir, have)) !== 'app');
      const args = `--processStart ${exeOf(k)}${before ? '' : ' --process-start-args "--start-inactive"'}`;
      let up = false, why = '';
      try { up = (await runPs(startScript(direct ? own : path.join(have.dir, 'Update.exe'), args, k.dir, `PC Workbench discord-${crypto.randomBytes(6).toString('hex')}`))).up; } catch (e) { why = ` ${e.message}`; }
      return up ? '' : `${k.name} was closed but didn't open again. Open it from the Start menu, and it finishes the update by itself.${why}`;
    };
    onLine(before ? `Closing ${k.name} and opening it again…` : `Opening ${k.name}…`);
    const failed = await restart(); if (failed) return { ok: false, message: failed };

    const start = Date.now(); let moved = start, last = -1, ready = 0, again = false;
    for (;;) {
      const now = (await installed(k)) || have, open = openOne(await running().catch(() => []), have.dir), E = now.editions;
      const done = Object.keys(E).every((e) => !behind(E[e], want[e]) && !oldParts(E[e], want[e]));
      const current = open && E[open.edition] && same(open.version, E[open.edition].version);
      if (done && current) return { ok: true, version: E[lead] ? E[lead].version : open.version };
      // Everything is in place, but the old version is still open: the newer edition waits for a restart, the usual one restarts by itself
      if (done && open && !current && !again) {
        ready = ready || Date.now();
        if (Date.now() - ready >= settle) { again = true; onLine(`Opening the new version of ${k.name}…`); const f = await restart(); if (f) return { ok: false, message: f }; moved = Date.now(); }
      } else ready = 0;
      const size = await activity(have.dir); if (size !== last) { last = size; moved = Date.now(); }
      if (Date.now() - moved >= quiet || Date.now() - start >= limit) break;
      onLine(done ? `${k.name} is finishing the update…` : `${k.name} is getting the update…`);
      await sleep(every);
    }
    return { ok: false, unchanged: true, message: `${k.name} was opened again but hasn't finished updating from version ${old}. It may still be working on it, so check again in a few minutes.` };
  }
  return { check, update, handles: (id) => !!kindOf(id), installed: async (id) => !!(kindOf(id) && (await installed(kindOf(id)))) };
}
module.exports = { make, RUNNING, closeScript, startScript };
