// Installs old versions of real apps on real Windows and updates them through the app: one per problem Workbench works around.
const { spawn, spawnSync } = require('child_process'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), local = process.env.LOCALAPPDATA;
let bad = 0; const ok = (name, pass, info = '') => { if (!pass) bad++; console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(info).slice(0, 700)}`); };
const wg = (...a) => { const r = spawnSync('winget.exe', [...a, '--accept-source-agreements', '--disable-interactivity'], { encoding: 'utf8' }); const out = (r.stdout || '').split(/\r?\n/).map((l) => l.split('\r').pop().trim()).filter((l) => l && !/[█▒]/.test(l)); console.log(`      winget ${a.join(' ')} -> ${(r.status >>> 0).toString(16)}  ${out.slice(-3).join(' / ')}`); return r.status | 0; };
const old = (id, v, ...a) => wg('install', '--id', id, '--exact', '--version', v, '--silent', '--source', 'winget', '--accept-package-agreements', ...a);
(async () => {
  spawnSync('whoami', ['/groups'], { stdio: 'inherit' });
  old('Gyan.FFmpeg.Essentials', '9.0.1', '--scope', 'user'); old('Proton.ProtonMail', '1.10.1'); old('RileyTestut.AltServer', '1.8.00', '--skip-dependencies');
  const blender = old('BlenderFoundation.Blender', '5.1.2');
  await sleep(30000); spawnSync('taskkill', ['/f', '/im', 'Proton Mail.exe', '/t']); await sleep(3000);
  const app = spawn(process.argv[2], [path.join(root, 'app'), '--remote-debugging-port=9445', '--no-sandbox'], { stdio: 'ignore' });
  let page; for (let i = 0; i < 60 && !page; i++) { await sleep(1000); try { page = (await (await fetch('http://127.0.0.1:9445/json')).json()).find((t) => t.type === 'page'); } catch { /* starting */ } }
  const ws = new WebSocket(page.webSocketDebuggerUrl), wait = new Map(); let n = 0; await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) wait.get(d.id)(d); };
  const run = (js) => new Promise((r) => { const id = ++n; wait.set(id, (d) => r(d.result.result.value)); ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: `(async()=>{try{return await (${js})}catch(e){return {e:e.message}}})()`, awaitPromise: true, returnByValue: true } })); });
  await sleep(4000); await run("(window.__l=[],hk.wg.onProgress((p)=>__l.push(p.id+': '+p.line)),1)");
  const list = await run('hk.wg.list()'); console.log('      waiting:', JSON.stringify(list.apps.map((a) => [a.id, a.version, a.available])));
  const update = async (id) => { const r = await run(`hk.wg.upgrade(['${id}'])`); console.log('      ' + (await run('__l.splice(0).filter((x,i,a)=>x!==a[i-1]).slice(0,40)')).join('\n      ')); return Array.isArray(r) ? r[0] : r; };

  const mail = path.join(local, 'proton_mail'), count = () => fs.readdirSync(mail, { recursive: true }).length, before = count();
  const asar = path.join(mail, 'app-1.10.1', 'resources', 'app.asar'), hold = spawn('powershell.exe', ['-NoProfile', '-Command', `$h=[IO.File]::Open('${asar}','Open','Read','Read'); 'held'; Start-Sleep 600`]);
  await new Promise((r) => hold.stdout.once('data', r));
  let r = await update('Proton.ProtonMail'); ok('Proton Mail in use: left alone', !r.ok && /in use/.test(r.message) && count() === before, { r, before, after: count() });
  hold.kill(); await sleep(2000);
  r = await update('Proton.ProtonMail'); ok('Proton Mail updates', r.ok && fs.existsSync(path.join(mail, 'app-1.17.0')), { r, has: fs.readdirSync(mail) });
  r = await update('Gyan.FFmpeg.Essentials'); ok('FFmpeg, installed for one user, updates', r.ok, r);
  r = await update('RileyTestut.AltServer'); ok('AltServer updates', r.ok, r);
  if (blender === 0) { r = await update('BlenderFoundation.Blender'); ok('Blender updates', r.ok, r); } else console.log('      Blender: the old version could not be installed here');
  for (const ua of ['winget-cli WindowsPackageManager/1.30.320', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36']) console.log('      blender.org', ua.slice(0, 20), spawnSync('curl.exe', ['-sIL', '-A', ua, '-w', '%{http_code}', '-o', 'NUL', 'https://download.blender.org/release/Blender5.3/blender-5.3.1-windows-x64.msi'], { encoding: 'utf8' }).stdout);
  app.kill(); console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
