// PC Workbench — updates apps with winget, gets past the failures that have a safe way around, and checks that each update really happened.
const crypto = require('crypto');
const path = require('path').win32;
const { cleanLine, parseWinget, appName } = require('./lib');

const AGREE = ['--accept-package-agreements', '--accept-source-agreements', '--disable-interactivity'];
const NEEDS = 0x8a150110 | 0; // another app this one asks for didn't install
const NOT_AS_ADMIN = [0x8a15007d | 0, 0x8a150056 | 0]; // installed for one user, or an installer that refuses administrators
const DONE = [0, 0x8a150109 | 0, 0x8a15010b | 0]; // the last two finish after a restart
const httpError = (code) => ((code >>> 16) === 0x8019 ? code & 0xffff : 0);
const noAnswer = (code) => (code >>> 16) === 0x8007 && (code & 0xffff) >= 12001 && (code & 0xffff) <= 12175; // Windows' own internet errors
const downloadFailed = (code) => !!httpError(code) || noAnswer(code) || code === (0x8a150008 | 0);
// Blender's own list of copies of its download site, for when the main one says no. The checksum is the same.
const BLENDER = 'https://download.blender.org/release/';
const BLENDER_COPIES = ['https://mirrors.ocf.berkeley.edu/blender/release/', 'https://mirror.clarkson.edu/blender/release/', 'https://ftp.nluug.nl/pub/graphics/blender/release/'];
const addresses = (url) => [url, ...(url.startsWith(BLENDER) ? BLENDER_COPIES.map((m) => m + url.slice(BLENDER.length)) : [])];

const REASONS = {
  0x8a150011: "The download doesn't match what winget expects, so it wasn't installed. This usually clears up in a day or two.",
  0x8a15002b: 'winget found no update that fits this PC.',
  0x8a150056: "Its installer doesn't run as administrator. Update it from inside the app.",
  0x8a15007d: "It's installed for one user only, and Windows didn't let Workbench update it as that user. Update it from inside the app.",
  0x8a150068: 'It is pinned in winget, which stops updates.',
  0x8a150101: 'It is open. Close it, then update again.',
  0x8a150102: 'Another installation is running. Try again when it has finished.',
  0x8a150103: 'Some of its files are in use. Close it, then update again.',
  0x8a150105: 'There is not enough free space.',
  0x8a150107: 'It needs the internet to install.',
  0x8a15010a: 'Restart the PC, then update again.',
  0x8a15010c: 'The installation was cancelled.',
  0x8a15010f: "This PC's policies don't allow it.",
  0x8a150110: "Another app it needs couldn't be installed.",
  0x8a150111: 'It is being used by another app. Close that app, then update again.',
};
const lastLine = (r) => String(r.output || '').split(/\r?\n/).map((l) => cleanLine(l.split('\r').filter((x) => x.trim()).pop() || '')).filter(Boolean).pop() || '';
function reason(r) {
  if (r.why) return r.why;
  const code = r.code | 0;
  if (r.error && r.error.code === 'ENOENT') return 'winget is missing. Update "App Installer" in the Microsoft Store.';
  if (REASONS[code >>> 0]) return REASONS[code >>> 0];
  if (httpError(code)) return `Its download site refused the download (HTTP ${httpError(code)}).`;
  if (noAnswer(code)) return "Its download site didn't answer. Check the internet connection, then try again.";
  return lastLine(r) || `winget stopped with code ${code}.`;
}

// "winget show" in any language: the installer's address is the last one before its 64-character checksum
function installerOf(text) {
  let url = '';
  for (const raw of String(text).split(/\r?\n/)) {
    const l = cleanLine(raw), u = l.match(/(https:\/\/\S+)$/i), h = l.match(/(?:^|\s)([0-9a-f]{64})$/i);
    if (u) url = u[1];
    if (h && url) return { url, sha: h[1].toLowerCase() };
  }
  return null;
}
const plain = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const psStr = (s) => "'" + String(s).replace(/'/g, "''") + "'";

// Apps such as Proton Mail and Discord use an installer that deletes the old version before it checks whether it can.
// If one file is in use, the app is left broken, so that is looked at first.
const SELF_DELETING = `
$list = @(Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*' -ErrorAction SilentlyContinue | Where-Object { $_.UninstallString -match '\\\\Update\\.exe"?\\s+--uninstall' } | ForEach-Object {
  [pscustomobject]@{ name = [string]$_.DisplayName; key = [string]$_.PSChildName; dir = [string](Split-Path -Parent (($_.UninstallString -replace '^"?(.*?\\\\Update\\.exe).*$', '$1'))) }
})
'@@R ' + (ConvertTo-Json -Compress -InputObject $list)
`;
const inUseScript = (dir) => `
$busy = ''
foreach ($f in @(Get-ChildItem -LiteralPath ${psStr(dir)} -Recurse -File -ErrorAction SilentlyContinue | Where-Object { $_.Extension -in '.exe', '.dll', '.asar' })) {
  try { $h = [IO.File]::Open($f.FullName, 'Open', 'ReadWrite', 'None'); $h.Close() }
  catch { $e = $_.Exception.GetBaseException(); if ($e -is [IO.IOException] -and ($e.HResult -band 0xffff) -in 32, 33) { $busy = $f.Name; break } }
}
'@@R ' + (ConvertTo-Json -Compress -InputObject @{ busy = $busy })
`;

// Runs a .cmd file as the same person, without administrator rights, through a task that is removed again.
const asUserScript = (cmd, codeFile, name) => `
$name = ${psStr(name)}; $code = ${psStr(codeFile)}
$act = New-ScheduledTaskAction -Execute "$env:SystemRoot\\System32\\conhost.exe" -Argument ('--headless cmd.exe /d /c "' + ${psStr(cmd)} + '"')
$who = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
$set = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 1)
[void](Register-ScheduledTask -TaskName $name -Action $act -Principal $who -Settings $set -Force)
try {
  Start-ScheduledTask -TaskName $name
  $end = (Get-Date).AddHours(1); $idle = 0
  while (-not (Test-Path -LiteralPath $code) -and (Get-Date) -lt $end -and $idle -lt 20) {
    Start-Sleep -Milliseconds 500
    if ("$((Get-ScheduledTask -TaskName $name).State)" -eq 'Running') { $idle = 0 } else { $idle++ }
  }
} finally { Unregister-ScheduledTask -TaskName $name -Confirm:$false }
'@@R ' + (ConvertTo-Json -Compress -InputObject @{ ran = (Test-Path -LiteralPath $code) })
`;

function make({ runProc, runPs, fetcher, fs, tmp, discord, env = process.env, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), checkFor = 60000 }) {
  const fsp = fs.promises, rows = new Map(); // winget id -> the entries last listed for it
  const names = { get: (id) => { const r = rows.get(id); return appName(r ? r[0].name : '', id); } };
  const versions = (L) => (L || []).map((r) => r.version).sort().join();

  async function read() {
    const res = await runProc('winget.exe', ['upgrade', '--accept-source-agreements', '--disable-interactivity']);
    return { missing: res.code === -1, code: res.code | 0, apps: parseWinget(res.output || '') };
  }
  async function list() {
    const [r, own] = await Promise.all([read(), discord ? discord.check().catch(() => []) : []]);
    if (r.missing) return { missing: true, apps: [] };
    // Discord's own answer replaces winget's
    r.apps = [...r.apps.filter((a) => !own.some((d) => d.id === a.id && (d.sure || d.row))), ...own.filter((d) => d.row).map((d) => d.row)];
    rows.clear();
    for (const a of r.apps) rows.set(a.id, [...(rows.get(a.id) || []), a]);
    return { apps: r.apps };
  }

  async function asUser(args, onLine) {
    if (args.some((a) => /[\s"%&|<>^()!]/.test(a))) return { code: -1, output: '', why: "Windows can't update this one from here. Update it from inside the app." };
    const dir = path.join(tmp(), 'PC Workbench', `app-update-${crypto.randomBytes(6).toString('hex')}`), out = path.join(dir, 'out.txt'), codeFile = path.join(dir, 'code.txt');
    await fsp.mkdir(dir, { recursive: true });
    const seen = async () => { try { return await fsp.readFile(out, 'utf8'); } catch { return ''; } };
    let last = '';
    const watch = setInterval(async () => { const l = lastLine({ output: await seen() }); if (l && l !== last) { last = l; onLine(l); } }, 700);
    try {
      // %~dp0 is this file's own folder, so a user name with accents never has to be written into it
      await fsp.writeFile(path.join(dir, 'run.cmd'), ['@echo off', `winget.exe ${args.join(' ')} > "%~dp0out.txt" 2>&1`, '> "%~dp0code.new" echo %errorlevel%', 'ren "%~dp0code.new" code.txt', ''].join('\r\n'), 'latin1');
      const r = await runPs(asUserScript(path.join(dir, 'run.cmd'), codeFile, `PC Workbench ${path.basename(dir)}`));
      if (!r || !r.ran) return { code: -1, output: '', why: REASONS[0x8a15007d] };
      return { code: parseInt(await fsp.readFile(codeFile, 'utf8'), 10) | 0, output: await seen() };
    } catch (e) { return { code: -1, output: '', why: `Windows didn't let Workbench update it without administrator rights: ${e.message}` }; }
    finally { clearInterval(watch); await fsp.rm(dir, { recursive: true, force: true }).catch(() => {}); }
  }

  // Some sites turn winget's downloader away. This gets the same file with the app's own downloader and leaves it where winget
  // looks for a finished download. winget still compares the checksum itself before running it.
  async function fetchFor(id, onLine) {
    const got = installerOf((await runProc('winget.exe', ['show', '--id', id, '--exact', '--source', 'winget', '--accept-source-agreements', '--disable-interactivity'])).output);
    const row = (rows.get(id) || [])[0];
    if (!got || !row || !/^[\w.+-]+$/.test(id) || !/^[\w.+-]+$/.test(row.available)) return false;
    const dir = path.join(tmp(), 'WinGet', `${id}.${row.available}`), file = path.join(dir, got.sha), part = file + '.part';
    await fsp.mkdir(dir, { recursive: true });
    for (const url of addresses(got.url)) if (await fetchOne(url, got.sha, part, onLine)) { await fsp.rm(file, { force: true }); await fsp.rename(part, file); return true; }
    return false;
  }
  async function fetchOne(url, sha, part, onLine) {
    let good = false;
    try {
      const r = await fetcher(url);
      if (!r.ok || !r.body) return false;
      const total = Number(r.headers.get('content-length')) || 0, hash = crypto.createHash('sha256'), h = await fsp.open(part, 'w');
      let n = 0, at = 0;
      try {
        for await (const c of r.body) {
          const b = Buffer.from(c); hash.update(b); await h.write(b); n += b.length;
          if (Date.now() - at > 400) { at = Date.now(); onLine(`Downloading${total ? ` ${Math.floor((n / total) * 100)}%` : '…'}`); }
        }
      } finally { await h.close(); }
      good = hash.digest('hex') === sha;
    } catch { /* the next address is tried */ } finally { if (!good) await fsp.rm(part, { force: true }).catch(() => {}); }
    return good;
  }

  async function one(id, selfDeleting, onLine) {
    const name = plain(names.get(id)), app = selfDeleting.find((a) => plain(a.name) === name || plain(a.key) === name);
    if (app && app.dir) {
      let busy = ''; try { busy = (await runPs(inUseScript(app.dir))).busy; } catch { /* winget is tried anyway */ }
      if (busy) return { code: -1, output: '', why: `${names.get(id)} is open or its files are in use, and updating now would break it. Close it, also next to the clock, then update again.` };
    }
    const args = ['upgrade', '--id', id, '--exact', '--silent', ...AGREE], tried = {};
    let r;
    for (;;) {
      r = tried.user ? await asUser(args, onLine) : await runProc('winget.exe', args, {}, onLine);
      const code = r.code | 0;
      if (r.why || r.error) break;
      // the app is installed and works, so what it needs is there in some form, such as iTunes from the Microsoft Store
      if (code === NEEDS && !tried.needs) { tried.needs = true; args.push('--skip-dependencies'); onLine('Updating without the extra apps it asks for…'); }
      else if (NOT_AS_ADMIN.includes(code) && !tried.user) { tried.user = true; onLine('Updating without administrator rights…'); }
      else if (downloadFailed(code) && !tried.fetch) { tried.fetch = true; onLine('Downloading another way…'); if (!(await fetchFor(id, onLine))) break; }
      else break;
    }
    return r;
  }

  async function upgrade(ids, progress) {
    if (ids.some((id) => !rows.has(id))) await list();
    const before = new Map(ids.map((id) => [id, versions(rows.get(id))])), results = [];
    let selfDeleting = []; try { selfDeleting = [].concat((await runPs(SELF_DELETING)) || []); } catch { /* none known */ }
    for (let k = 0; k < ids.length; k++) {
      const id = ids[k], line = (l) => progress({ id, index: k, total: ids.length, line: l });
      line('Starting…');
      if (discord && discord.handles(id) && (await discord.installed(id))) {
        const row = (rows.get(id) || [])[0];
        const d = await discord.update(id, line, row && row.available).catch((e) => ({ ok: false, message: e.message }));
        results.push({ id, name: names.get(id), code: 0, restart: false, message: '', ...d, checked: true });
        continue;
      }
      const r = await one(id, selfDeleting, line), code = r.code | 0, ok = !r.why && !r.error && DONE.includes(code);
      results.push({ id, name: names.get(id), ok, code, restart: ok && code !== 0, message: ok ? '' : reason(r) });
    }
    // An installer can say it worked and change nothing, or still be busy in the background. Windows' own list decides.
    let open = results.filter((r) => r.ok && !r.checked && !r.restart && before.get(r.id));
    for (const end = Date.now() + checkFor; open.length;) {
      progress({ id: open[0].id, index: ids.length - 1, total: ids.length, line: 'Checking the new version…', checking: true });
      const now = await read();
      if (!now.apps.length) { open = []; break; } // nothing left to update, or winget couldn't say
      open = open.filter((r) => versions(now.apps.filter((a) => a.id === r.id)) === before.get(r.id));
      if (!open.length || Date.now() >= end) break;
      await sleep(5000);
    }
    for (const r of open) { r.ok = false; r.unchanged = true; r.message = `Its installer finished, but version ${before.get(r.id)} is still there. Close the app, also next to the clock, then update again.`; }
    return results;
  }
  return { list, upgrade };
}
module.exports = { make, reason, installerOf, SELF_DELETING, inUseScript, asUserScript };
