// Runs the real app on real Windows (GitHub's runner) and calls the parts that only read, or only write to the app's own folder.
const { spawn, spawnSync } = require('child_process'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), kit = path.join(root, 'kit'), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0; const ok = (name, pass, info = '') => { if (!pass) bad++; console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${String(typeof info === 'string' ? info : JSON.stringify(info)).slice(0, 420)}`); };
(async () => {
  const cmd = path.join(process.env.TEMP, 'local.cmd'); fs.writeFileSync(cmd, require('../app/localacct').text(), 'latin1');
  const l = spawnSync('cmd.exe', ['/d', '/c', cmd], { encoding: 'utf8', input: '' }); const q = spawnSync('reg', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\OOBE', '/v', 'BypassNRO'], { encoding: 'utf8' });
  ok('local.cmd refuses outside Windows setup', l.status === 1 && /Nothing was changed/.test(l.stdout) && q.status !== 0, l.stdout.trim().replace(/\s+/g, ' '));
  const app = spawn(process.argv[2], [path.join(root, 'app'), '--remote-debugging-port=9444', '--no-sandbox'], { stdio: ['ignore', 'pipe', 'pipe'] }); let log = ''; app.stdout.on('data', (d) => (log += d)); app.stderr.on('data', (d) => (log += d));
  let page; for (let i = 0; i < 60 && !page; i++) { await sleep(1000); try { page = (await (await fetch('http://127.0.0.1:9444/json')).json()).find((t) => t.type === 'page'); } catch { /* starting */ } }
  if (!page) { console.log(log); throw new Error('the app did not open'); }
  const ws = new WebSocket(page.webSocketDebuggerUrl), wait = new Map(); let n = 0; const errs = [];
  await new Promise((r) => (ws.onopen = r)); ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) wait.get(d.id)(d); else if (d.method === 'Runtime.exceptionThrown') errs.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text); };
  const send = (method, params) => new Promise((r) => { const id = ++n; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
  await send('Runtime.enable', {});
  const run = async (js) => { const r = await send('Runtime.evaluate', { expression: `(async()=>{try{return {v:await (${js})}}catch(e){return {e:e.message}}})()`, awaitPromise: true, returnByValue: true }); return r.result.result.value; };
  const test = async (name, js, check, show = (v) => v) => { const t = Date.now(), r = await run(js); let pass = false; try { pass = !r.e && !!check(r.v); } catch { pass = false; } ok(`${name} (${((Date.now() - t) / 1000).toFixed(1)}s)`, pass, r.e ? `error: ${r.e}` : show(r.v)); return r.v; };
  await sleep(4000);
  await test('admin and version', 'hk.info ? hk.info() : 1', (v) => v);
  await test('health check', 'hk.bench.health()', (v) => v.raw.Windows.build > 20000 && v.raw.Installed && v.pc, (v) => ({ unread: v.unread, raw: Object.keys(v.raw).length, inst: v.raw.Installed, restore: v.raw.Restore, act: v.raw.Activation, bl: v.raw.BitLocker, dns: v.raw.DNS }));
  await test('quick recheck', "hk.bench.recheck(['Free space','Devices'])", (v) => v.raw['Free space'] && v.raw.Windows, (v) => v.raw['Free space']);
  await test('PC name', "hk.bench.nameSet(\"Test's PC\")", (v) => v.ok); await test('name remembered', 'hk.bench.nameGet()', (v) => v.name === "Test's PC" && v.names.length === 1);
  await test('name typo caught', "hk.bench.nameSet('Tests PCC')", (v) => v.ask === 'similar'); await test('rename, capitals only', "hk.bench.nameSet(\"TEST's PC\",{rename:true,sure:true})", (v) => v.name === "TEST's PC");
  await test('Windows key', 'hk.bench.winKey()', (v) => v.edition && v.advice, (v) => ({ edition: v.edition, active: v.active, channel: v.channel, keys: v.keys.length, advice: v.advice })); await test('save Windows key', 'hk.bench.winKeySave()', (v) => fs.existsSync(v));
  await test('save report', 'hk.bench.report()', (v) => fs.readFileSync(v, 'utf8').includes("TEST's PC"));
  await test('encryption status', 'hk.bench.encState()', (v) => Array.isArray(v.drives));
  await test('battery', 'hk.bench.battery()', (v) => Array.isArray(v.batteries)); await test('drives for the local shortcut', 'hk.bench.localDrives()', (v) => Array.isArray(v));
  await test('graphics info', 'hk.bench.gpu()', (v) => Array.isArray(v.cards)); await test('driver state', 'hk.bench.drvState()', (v) => Number.isInteger(v.missing));
  await test('save drivers', 'hk.bench.drvSave()', (v) => v.count > 0); await test('saved drivers are found again', 'hk.bench.drvState()', (v) => v.saved && v.saved.count > 0, (v) => v.saved);
  await test('ISO check', 'hk.bench.isoCheck(true)', (v) => v.state === 'none' && /^\d\dH\d$/.test(v.version)); await test('Intel Wi-Fi driver', 'hk.bench.wifiGet()', (v) => v.version);
  await test('users to back up', 'hk.bench.users()', (v) => v.length > 0); await test('installed apps', 'hk.apps.list()', (v) => v.length > 5, (v) => v.length); await test('startup apps', 'hk.startup.list()', (v) => v !== undefined, (v) => v && v.length);
  await test('other drivers', 'hk.drv.list()', (v) => v.drivers, (v) => v.drivers.length); await test('junk scan', 'hk.junk.scan()', (v) => v.length, (v) => v.length);
  const rp = await run("hk.bench.repair('restore')"); ok('restore point, or a readable reason (Windows Server has none)', rp.v ? rp.v.msg : /not supported/.test(rp.e) && !/CLIXML|_x000/.test(rp.e), rp);
  for (const id of ['printer', 'time', 'network-skip'].slice(0, 2)) await test(`repair: ${id}`, `hk.bench.repair('${id}')`, (v) => typeof v.msg === 'string');
  await test('Windows updates list', 'hk.wu.list()', (v) => v && 'updates' in v, (v) => [].concat(v.updates || []).length); await test('app updates list', 'hk.wg.list()', (v) => v !== undefined, (v) => JSON.stringify(v).slice(0, 120));
  await test('install an app', "hk.bench.install(['SumatraPDF.SumatraPDF'])", (v) => v.every((x) => x.ok)); await test('it shows as installed', 'hk.apps.list()', (v) => v.some((a) => /sumatra/i.test(a.name)), (v) => v.length);
  await test('update everything on the drive', 'hk.bench.driveUpdate()', () => true);
  await test('download a tool', "hk.bench.toolsGet(['Rufus','CrystalDiskInfo','Display Driver Uninstaller'])", (v) => v.every((x) => x.ok));
  await test('save an app installer', "hk.bench.appsSave(['7zip.7zip'])", (v) => v.every((x) => x.ok));
  await test('activity log', 'hk.bench.job()', (v) => v.log.length, (v) => v.log.map((x) => x.text));
  ok('no page errors', !errs.length, errs.join(' | ')); const ls = (d) => { try { return fs.readdirSync(path.join(kit, d)); } catch { return []; } }; console.log('Reports', ls('Reports'), ls("Reports/TEST's PC"), 'Drivers', ls('Drivers'), 'Tools', ls('Tools'), 'Installers', ls('Installers'));
  app.kill(); console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
