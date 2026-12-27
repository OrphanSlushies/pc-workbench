const { spawnSync, spawn } = require('child_process'), fs = require('fs'), path = require('path');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), D = path.join(process.env.LOCALAPPDATA, 'Discord'), log = console.log;
const run = (f, ...a) => { const r = spawnSync(f, a, { encoding: 'utf8' }); return (r.stdout + r.stderr).split(/\r?\n/).map((l) => l.split('\r').pop()).filter((l) => l.trim() && !/[█▒]/.test(l)).join('\n') + '\n-> ' + (r.status >>> 0).toString(16); };
const ps = (s) => run('powershell.exe', '-NoProfile', '-Command', s);
const state = (t) => { log(`\n##### ${t}`);
  try { for (const e of fs.readdirSync(D)) { log(' ', e); if (/^app-/.test(e)) { log('    ', fs.readdirSync(path.join(D, e)).join(' ')); for (const m of ['modules', 'resources']) try { log('    ', m, fs.readdirSync(path.join(D, e, m)).join(' ')); } catch {} try { log(fs.readFileSync(path.join(D, e, 'resources', 'build_info.json'), 'utf8')); } catch {} } } } catch (e) { log(e.message); }
  log(ps("Get-ItemProperty HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Discord | select DisplayName,DisplayVersion,UninstallString,QuietUninstallString,InstallLocation | fl; Get-ItemProperty HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run | fl Discord; Get-CimInstance Win32_Process | ? { $_.Name -match 'discord|^update' } | % { \"$($_.ProcessId) $($_.ParentProcessId) $($_.CommandLine)\" }")); };
(async () => {
  for (const [ch, arch] of [['stable', 'x64'], ['ptb', 'x64'], ['canary', 'x64']]) { try { const r = await fetch(`https://updates.discord.com/distributions/app/manifests/latest?channel=${ch}&platform=win&arch=${arch}`); const t = await r.text(); log(ch, r.status, t.slice(0, ch === 'stable' ? 6000 : 400)); } catch (e) { log(e.message); } }
  for (const u of ['https://discord.com/api/updates/stable?platform=win', 'https://discord.com/api/download?platform=win&arch=x64']) { try { const r = await fetch(u, { redirect: 'manual' }); log(u, r.status, r.headers.get('location'), (await r.text()).slice(0, 300)); } catch (e) { log(e.message); } }
  log(run('winget.exe', 'show', '--id', 'Discord.Discord', '--exact', '--source', 'winget', '--accept-source-agreements'));
  const v = run('winget.exe', 'show', '--id', 'Discord.Discord', '--exact', '--versions', '--source', 'winget'); log(v.slice(0, 500));
  const vs = v.split('\n').map((x) => x.trim()).filter((x) => /^1\.0\.\d+$/.test(x));
  for (const x of [vs[3], vs[2], vs[1], vs[0]].filter(Boolean)) { const o = run('winget.exe', 'install', '--id', 'Discord.Discord', '--exact', '--version', x, '--silent', '--source', 'winget', '--accept-package-agreements', '--accept-source-agreements'); log(x, o); if (/-> 0$/.test(o)) break; }
  state('installed'); await sleep(5000); state('+5s'); await sleep(60000); state('+65s');
  log(run('winget.exe', 'upgrade', '--accept-source-agreements')); log(run('winget.exe', 'list', '--id', 'Discord.Discord', '--accept-source-agreements'));
  run('taskkill', '/f', '/im', 'Discord.exe', '/t'); run('taskkill', '/f', '/im', 'Update.exe', '/t'); state('killed');
  spawn(path.join(D, 'Update.exe'), ['--processStart', 'Discord.exe'], { detached: true, stdio: 'ignore' });
  await sleep(60000); state('relaunched');
  for (const f of ['installer.db']) try { const b = fs.readFileSync(path.join(D, f)); log(f, b.length, b.toString('latin1').replace(/[^\x20-\x7e]+/g, ' ').slice(0, 5000)); } catch (e) { log(e.message); }
  log(ps("Get-ChildItem $env:APPDATA\\discord | select Name,Length | ft -auto; Get-ChildItem $env:APPDATA\\discord\\logs,$env:LOCALAPPDATA\\Discord\\*.log -Recurse | % { \"=== $($_.FullName)\"; Get-Content $_.FullName -Tail 60 }"));
  log(run('winget.exe', 'list', '--id', 'Discord.Discord', '--accept-source-agreements'));
})();
