// Real self-update on Windows: unzip an older release, open it, and wait for it to replace itself and reopen.
const { spawn, execSync } = require('child_process'), fs = require('fs'), path = require('path');
const kit = process.argv[2], want = process.argv[3], exe = path.join(kit, 'PC Workbench.exe'), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const version = () => { try { const b = fs.readFileSync(path.join(kit, 'resources', 'app.asar')).toString('latin1'); return (b.match(/"name":\s*"pc-workbench"[\s\S]{0,300}?"version":\s*"([\d.]+)"/) || [])[1] || '?'; } catch { return 'busy'; } };
(async () => {
  fs.mkdirSync(path.join(kit, 'Reports', "Mom's laptop"), { recursive: true }); fs.writeFileSync(path.join(kit, 'Reports', "Mom's laptop", 'keep.txt'), 'x');
  const env = { ...process.env }; for (const k of Object.keys(env)) if (/^psmodulepath$/i.test(k)) delete env[k];
  console.log('start', version()); const fd = fs.openSync(path.join(require('os').tmpdir(), 'app-out.txt'), 'w'); let gone = 'no'; const t0 = Date.now(), c = spawn(exe, ['--enable-logging'], { cwd: kit, env, stdio: ['ignore', fd, fd] }); c.on('exit', (a, b) => { gone = `${a} ${b} after ${(Date.now() - t0) / 1000}s`; });
  let v = ''; for (let i = 0; i < 90; i++) { await sleep(2000); v = version(); if (v === want) break; }
  await sleep(15000); const n = execSync('tasklist /FI "IMAGENAME eq PC Workbench.exe" /NH', { encoding: 'utf8' }).split('\n').filter((l) => /PC Workbench/.test(l)).length;
  const kept = fs.existsSync(path.join(kit, 'Reports', "Mom's laptop", 'keep.txt')); console.log('now', v, '| running again:', n > 0, '| reports kept:', kept, '| folder', fs.readdirSync(kit).filter((f) => !/\.(dll|pak|bin|dat|json)$/.test(f)).join(', '));
  const rd = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch (e) { return e.code; } }, tmp = require('os').tmpdir();
  console.log('log:', rd(path.join(tmp, 'pc-workbench-update.log')), '\nupdates:', fs.readdirSync(path.join(kit, 'Updates')).join(', '), '\nsettings:', rd(path.join(kit, 'Data', 'settings.json')), '\napp output:', rd(path.join(tmp, 'app-out.txt')).slice(-3000), '\nexited:', gone, '\n', execSync('tasklist /NH', { encoding: 'utf8' }).split('\n').filter((l) => /power|workbench/i.test(l)).join('\n'));
  const ok = v === want && n > 0 && kept; console.log(ok ? 'PASS self-update' : 'FAIL self-update'); process.exit(ok ? 0 : 1);
})();
