// Every tool on real Windows: saved with internet, then opened from the drive, installed and removed with the internet blocked.
// Arguments: electron.exe, and which part of the list to do, such as 1/3.
const { spawn, spawnSync } = require('child_process'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), kit = path.join(root, 'kit'), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const [part, parts] = (process.argv[3] || '1/1').split('/').map(Number), TOOLS = require('../app/data/tools.json').filter((_, i) => i % parts === part - 1);
let bad = 0; const ok = (name, pass, info = '') => { if (!pass) bad++; console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${String(typeof info === 'string' ? info : JSON.stringify(info)).slice(0, 500)}`); };
const ps = (s) => spawnSync('powershell.exe', ['-NoProfile', '-Command', s], { encoding: 'utf8' }).stdout.trim();
const online = () => spawnSync('curl.exe', ['-sSo', 'NUL', '--max-time', '8', 'https://www.microsoft.com']).status === 0;
const running = () => ps("Get-Process | ForEach-Object { $_.Path } | Where-Object { $_ } | Sort-Object -Unique").split(/\r?\n/).map((x) => x.toLowerCase());
const stopUnder = (d) => ps(`Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith('${d.replace(/'/g, "''")}', 'OrdinalIgnoreCase') } | Stop-Process -Force`);
(async () => {
  const app = spawn(process.argv[2], [path.join(root, 'app'), '--remote-debugging-port=9444', '--no-sandbox'], { stdio: 'ignore' });
  let page; for (let i = 0; i < 60 && !page; i++) { await sleep(1000); try { page = (await (await fetch('http://127.0.0.1:9444/json')).json()).find((t) => t.type === 'page'); } catch { /* starting */ } }
  if (!page) throw new Error('the app did not open');
  const ws = new WebSocket(page.webSocketDebuggerUrl), wait = new Map(); let n = 0; await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) wait.get(d.id)(d); };
  const run = async (js) => { const id = ++n, r = await new Promise((res) => { wait.set(id, res); ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: `(async()=>{try{return {v:await (${js})}}catch(e){return {e:e.message}}})()`, awaitPromise: true, returnByValue: true } })); }); return r.result.result.value; };
  await sleep(3000); const J = JSON.stringify, list = async () => Object.fromEntries((await run('hk.bench.tools()')).v.map((t) => [t.name, t]));

  let got = (await run(`hk.bench.toolsGet(${J(TOOLS.map((t) => t.name))})`)).v || [];
  const again = got.filter((x) => !x.ok || x.part).map((x) => x.name); // someone else's server may be busy
  if (again.length) { console.log('trying again:', J(got.filter((x) => !x.ok || x.part))); await sleep(15000); const more = (await run(`hk.bench.toolsGet(${J(again)})`)).v || []; got = got.map((x) => more.find((y) => y.name === x.name) || x); }
  const st = await list();
  for (const t of TOOLS) { const s = st[t.name], g = got.find((x) => x.name === t.name); ok(`saved: ${t.name}`, g && g.ok && !g.part && s.files.length && !s.half && s.install === !t.only, { g, files: s.files, install: s.install }); }

  ps("New-NetFirewallRule -DisplayName wb-offline -Direction Outbound -Protocol TCP -RemotePort 80,443 -Action Block | Out-Null; New-NetFirewallRule -DisplayName wb-offline -Direction Outbound -Protocol UDP -RemotePort 443 -Action Block | Out-Null");
  try {
    ok('the internet is blocked', !online());
    for (const t of TOOLS) {
      const d = path.join(kit, 'Tools', t.name.replace(/[^\w\- ]/g, '')), s = st[t.name]; if (!s.files.length) continue;
      const o = await run(`hk.bench.toolOpen(${J(t.name)},${J(s.files[0])})`); let up = []; for (let i = 0; i < 20 && !up.length; i++) { await sleep(1000); up = running().filter((p) => p.startsWith(d.toLowerCase() + '\\')); }
      ok(`opens from the drive: ${t.name}`, !o.e && up.length, o.e || up); stopUnder(d + '\\'); await sleep(500);
      if (t.only) { const r = await run(`hk.bench.toolInstall(${J(t.name)})`); ok(`isn't offered to install: ${t.name}`, r.e === t.only, r); continue; }
      const t0 = Date.now(), r = await run(`hk.bench.toolInstall(${J(t.name)})`), apps = (await run('hk.apps.list()')).v || [], word = t.name.split(' ')[0].toLowerCase().replace('crystaldisk', 'crystaldisk'), a = apps.find((x) => x.name.toLowerCase().includes(word) && (t.name.startsWith('Crystal') ? x.name.toLowerCase().includes(t.name.toLowerCase()) : true));
      ok(`installs with no internet: ${t.name} (${((Date.now() - t0) / 1000).toFixed(0)}s)`, r.v && r.v.ok && a, r.e ? r : { how: r.v.how, a: a && [a.name, a.version, a.publisher, a.location] });
      if (r.v && r.v.how === 'copy' && a) {
        const lnk = path.join(process.env.ProgramData, 'Microsoft\\Windows\\Start Menu\\Programs\\PC Workbench Tools'), L = fs.existsSync(lnk) ? fs.readdirSync(lnk) : []; spawnSync('cmd', ['/c', 'start', '', path.join(lnk, L[0] || 'none')]);
        let on = []; for (let i = 0; i < 20 && !on.length; i++) { await sleep(1000); on = running().filter((p) => p.startsWith(a.location.toLowerCase() + '\\')); } ok(`opens from the Start menu: ${t.name}`, on.length, { L, on });
        const u = await run(`hk.apps.uninstall([{key:${J(a.key)},folders:[]}])`); ok(`is removed completely, even while open: ${t.name}`, u.v && u.v[0].ok && !fs.existsSync(a.location) && !fs.existsSync(path.dirname(a.location)) && !fs.existsSync(lnk), { u, left: fs.existsSync(lnk) ? fs.readdirSync(lnk) : 0 });
      }
    }
  } finally { ps('Remove-NetFirewallRule -DisplayName wb-offline'); }

  if (TOOLS.some((t) => t.name === 'Snappy Driver Installer Origin')) {
    const d = path.join(kit, 'Tools', 'Snappy Driver Installer Origin'); fs.mkdirSync(path.join(d, 'drivers'), { recursive: true }); fs.writeFileSync(path.join(d, 'drivers', 'DP_Test.7z'), 'pack');
    const r = await run("hk.bench.toolsGet(['Snappy Driver Installer Origin'])"); ok('driver packs stay after an update', r.v[0].ok && fs.existsSync(path.join(d, 'drivers', 'DP_Test.7z')), r);
  }
  const left = fs.readdirSync(path.join(kit, 'Tools')).filter((x) => /\.(new|old)$/.test(x)); ok('nothing half done is left', !left.length, left);
  app.kill(); console.log(bad ? `${bad} FAILED` : 'ALL PASSED'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('FAIL', e.stack); spawnSync('powershell.exe', ['-NoProfile', '-Command', 'Remove-NetFirewallRule -DisplayName wb-offline']); process.exit(1); });
