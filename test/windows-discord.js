// Installs an old Discord on real Windows and updates it through the app, while it's open and while it's closed, then does the same with Discord's newer edition.
const { spawn, spawnSync } = require('child_process'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), dir = path.join(process.env.LOCALAPPDATA, 'Discord'), HOSTS = 'C:\\Windows\\System32\\drivers\\etc\\hosts';
let bad = 0; const ok = (name, pass, info = '') => { if (!pass) bad++; console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(info).slice(0, 900)}`); };
const ps = (s) => spawnSync('powershell.exe', ['-NoProfile', '-Command', s], { encoding: 'utf8' }).stdout.trim();
const procs = () => ps("Get-CimInstance Win32_Process -Filter \"Name='Discord.exe'\" | ? { $_.CommandLine -notmatch '--type=' } | % { \"$($_.Priority) $($_.ExecutablePath) | $($_.CommandLine)\" }");
const kill = () => { for (const p of ['Discord.exe', 'Update.exe']) spawnSync('taskkill', ['/f', '/im', p, '/t']); };
const clean = fs.readFileSync(HOSTS, 'utf8'), block = (on) => { fs.writeFileSync(HOSTS, on ? clean + '\r\n127.0.0.1 updates.discord.com\r\n127.0.0.1 discord.com\r\n' : clean); spawnSync('ipconfig', ['/flushdns']); };
const OLD = process.argv[3] || '1.0.9272';
async function installOld(open) {
  kill(); await sleep(2000); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 }); block(true); // so that it can't update itself before the app does
  const setup = path.join(process.env.RUNNER_TEMP, 'DiscordSetup.exe');
  if (!fs.existsSync(setup)) spawnSync('curl.exe', ['-fsSLo', setup, `https://stable.dl2.discordapp.net/distro/app/stable/win/x64/${OLD}/DiscordSetup.exe`]);
  spawnSync(setup, ['-s'], { timeout: 180000 }); await sleep(3000); kill(); await sleep(1500);
  if (open) { spawn(path.join(dir, `app-${OLD}`, 'Discord.exe'), [], { detached: true, stdio: 'ignore' }).unref(); await sleep(6000); }
  console.log('      installed:', fs.readdirSync(dir).filter((n) => /app-/.test(n)).join(', '), '\n      ' + procs());
}
(async () => {
  const app = spawn(process.argv[2], [path.join(root, 'app'), '--remote-debugging-port=9446', '--no-sandbox'], { stdio: 'ignore' });
  let page; for (let i = 0; i < 60 && !page; i++) { await sleep(1000); try { page = (await (await fetch('http://127.0.0.1:9446/json')).json()).find((t) => t.type === 'page'); } catch { /* starting */ } }
  const ws = new WebSocket(page.webSocketDebuggerUrl), wait = new Map(); let n = 0; await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) wait.get(d.id)(d); };
  const run = (js) => new Promise((r) => { const id = ++n; wait.set(id, (d) => r(d.result.result.value)); ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: `(async()=>{try{return await (${js})}catch(e){return {e:e.message}}})()`, awaitPromise: true, returnByValue: true } })); });
  await sleep(4000); await run("(window.__l=[],hk.wg.onProgress((p)=>__l.push(p.line)),1)");
  const row = async () => { const l = await run('hk.wg.list()'); if (!l.apps) console.log(l); return (l.apps || []).find((a) => a.id === 'Discord.Discord'); };
  for (const open of [true, false]) {
    const t = open ? 'open' : 'closed';
    await installOld(open); block(false);
    const r = await row(); ok(`${t}: the update is found`, r && r.version === OLD && r.source === 'Discord' && (open ? /ends a call/ : /^Opens Discord/).test(r.note), r);
    const [u] = [].concat(await run("hk.wg.upgrade(['Discord.Discord'])")); console.log('      ' + (await run('__l.splice(0).filter((x,i,a)=>x!==a[i-1])')).join('\n      '));
    ok(`${t}: updated`, u.ok && r && u.version === r.available, u);
    await sleep(15000); const p = procs(); ok(`${t}: the new version stays open, at normal priority`, r && p.includes(`app-${r.available}`) && !p.includes(`app-${OLD}`) && /^8 /m.test(p), p);
    ok(`${t}: nothing left to update`, !(await row()), await row());
    ok(`${t}: no task left behind`, !spawnSync('schtasks', ['/query', '/fo', 'csv'], { encoding: 'utf8' }).stdout.includes('PC Workbench'));
  }
  // The newer edition: its last version but one is put next to the usual one, the way Discord lays it out, and made the chosen one
  {
    kill(); await sleep(2000);
    const m = await (await fetch('https://updates.discord.com/distributions/phoenix/manifests/latest?channel=stable&platform=win&arch=x64')).json(), v = m.full.host_version.join('.'), prev = m.deltas[0].host_version.join('.');
    const tmp = path.join(process.env.RUNNER_TEMP, 'phoenix'), to = path.join(dir, `phoenix-${prev}`); fs.mkdirSync(tmp, { recursive: true });
    const d = await fetch(m.full.url.replace(v, prev)); console.log('      newer edition', prev, '->', v, d.status);
    fs.writeFileSync(path.join(tmp, 'a.tar'), require('zlib').brotliDecompressSync(Buffer.from(await d.arrayBuffer()), { maxOutputLength: 3e9 }));
    spawnSync('C:\\Windows\\System32\\tar.exe', ['-xf', 'a.tar'], { cwd: tmp }); console.log('      unpacked:', fs.readdirSync(tmp).join(', ')); fs.cpSync(path.join(tmp, 'files'), to, { recursive: true });
    fs.mkdirSync(path.join(dir, 'install-state'), { recursive: true }); fs.writeFileSync(path.join(dir, 'install-state', 'phoenix.toml'), `next = "${prev}"\n`); fs.writeFileSync(path.join(dir, 'launcher_settings.toml'), 'distribution = "phoenix"\n');
    spawn(path.join(dir, 'Discord.exe'), ['--processStart', 'Discord.exe'], { detached: true, stdio: 'ignore' }).unref(); await sleep(10000); console.log('      ' + procs());
    const r = await row(); ok('newer edition: the update is found', r && r.version === prev && r.available === v && /ends a call/.test(r.note), r);
    const [u] = [].concat(await run("hk.wg.upgrade(['Discord.Discord'])")); console.log('      ' + (await run('__l.splice(0).filter((x,i,a)=>x!==a[i-1])')).join('\n      '));
    ok('newer edition: updated', u.ok && u.version === v, u);
    await sleep(15000); const p = procs(); ok('newer edition: the new version stays open, at normal priority', p.includes(`phoenix-${v}`) && !p.includes(`phoenix-${prev}`) && /^8 /m.test(p), p);
    ok('newer edition: nothing left to update', !(await row()), await row());
    if (bad) { console.log(fs.readdirSync(dir).join(' ')); for (const f of ['updater_launcher.log', 'phoenix/logs/discord-desktop.log']) try { console.log(`=== ${f}\n` + fs.readFileSync(path.join(dir, f), 'utf8').split('\n').filter((l) => /updat|quit|panic|ERROR|selected/i.test(l) && !/updater_client::db/.test(l)).map((l) => l.slice(0, 330)).slice(-70).join('\n')); } catch (e) { console.log(e.message); } }
  }
  kill(); app.kill(); console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
