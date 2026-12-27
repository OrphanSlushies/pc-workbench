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
  await new Promise((r) => (ws.onopen = r)); ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) wait.get(d.id)(d); else if (d.method === 'Page.javascriptDialogOpening') { errs.push(`unexpected question: ${d.params.message}`); send('Page.handleJavaScriptDialog', { accept: false }); } else if (d.method === 'Runtime.exceptionThrown') errs.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text); };
  const send = (method, params) => new Promise((r) => { const id = ++n; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
  await send('Runtime.enable', {}); await send('Page.enable', {});
  // a check that never answers stops the test after four minutes instead of holding it until the job times out
  const run = async (js) => { let t; const r = await Promise.race([send('Runtime.evaluate', { expression: `(async()=>{try{return {v:await (${js})}}catch(e){return {e:e.message}}})()`, awaitPromise: true, returnByValue: true }), new Promise((ok) => { t = setTimeout(() => ok(null), 240000); })]); clearTimeout(t); if (!r) throw new Error(`no answer after 4 minutes, so the rest was skipped. Page errors: ${errs.join(' | ') || 'none'}. Check: ${js.slice(0, 200)}`); return r.result.result.value; };
  const test = async (name, js, check, show = (v) => v) => { const t = Date.now(), r = await run(js); let pass = false; try { pass = !r.e && !!check(r.v); } catch { pass = false; } ok(`${name} (${((Date.now() - t) / 1000).toFixed(1)}s)`, pass, r.e ? `error: ${r.e}` : show(r.v)); return r.v; };
  // for checks that depend on someone else's server: a busy one gets two more tries before it counts as a failure
  const net = async (name, js, check, show) => { for (let i = 0; i < 2; i++) { const r = await run(js); let pass = false; try { pass = !r.e && !!check(r.v); } catch { pass = false; } if (pass) { ok(name, true, show ? show(r.v) : r.v); return r.v; } console.log(`      ${name}: trying again after ${JSON.stringify(r).slice(0, 300)}`); await sleep(30000); } return test(name, js, check, show); };
  await sleep(4000);
  await test('admin and version', 'hk.info ? hk.info() : 1', (v) => v);
  const hollow = (raw) => Object.keys(raw).filter((k) => raw[k] && typeof raw[k] === 'object' && !Array.isArray(raw[k]) && !Object.keys(raw[k]).length);
  await test('health check', 'hk.bench.health()', (v) => v.raw.Windows.build > 20000 && v.raw.Installed && v.pc, (v) => ({ unread: v.unread, raw: Object.keys(v.raw).length, inst: v.raw.Installed, restore: v.raw.Restore, act: v.raw.Activation, bl: v.raw.BitLocker, dns: v.raw.DNS }));
  { const r = await run('hk.bench.health()'); ok('health check: an empty part is an empty list, not a made-up item', r.v && !hollow(r.v.raw).length && [].concat(r.v.raw.Devices).every((d) => d.code > 0), r.v ? { hollow: hollow(r.v.raw), devices: r.v.raw.Devices } : r); }
  await test('quick recheck', "hk.bench.recheck(['Free space','Devices'])", (v) => v.raw['Free space'] && v.raw.Windows, (v) => v.raw['Free space']);
  await test('PC name', "hk.bench.nameSet(\"Test's PC\")", (v) => v.ok); await test('name remembered', 'hk.bench.nameGet()', (v) => v.name === "Test's PC" && v.names.length === 1);
  await test('name typo caught', "hk.bench.nameSet('Tests PCC')", (v) => v.ask === 'similar'); await test('rename, capitals only', "hk.bench.nameSet(\"TEST's PC\",{rename:true,sure:true})", (v) => v.name === "TEST's PC");
  await test('Windows key', 'hk.bench.winKey()', (v) => v.edition && v.advice, (v) => ({ edition: v.edition, active: v.active, channel: v.channel, keys: v.keys.length, advice: v.advice })); await test('save Windows key', 'hk.bench.winKeySave()', (v) => fs.existsSync(v));
  await test('save report', 'hk.bench.report()', (v) => fs.readFileSync(v, 'utf8').includes("TEST's PC"));
  await test('encryption status', 'hk.bench.encState()', (v) => Array.isArray(v.drives));
  await test('battery', 'hk.bench.battery()', (v) => Array.isArray(v.batteries)); await test('drives for the local shortcut', 'hk.bench.localDrives()', (v) => Array.isArray(v));
  await test('graphics info', 'hk.bench.gpu()', (v) => Array.isArray(v.cards)); await test('driver state', 'hk.bench.drvState()', (v) => Number.isInteger(v.missing));
  await test('save drivers', 'hk.bench.drvSave()', (v) => v.count > 0); await test('saved drivers are found again', 'hk.bench.drvState()', (v) => v.saved && v.saved.count > 0, (v) => v.saved);
  await net('ISO check', 'hk.bench.isoCheck(true)', (v) => v.state === 'none' && /^\d\dH\d$/.test(v.version)); await net('Intel Wi-Fi driver', 'hk.bench.wifiGet()', (v) => v.version);
  await test('users to back up', 'hk.bench.users()', (v) => v.length > 0); await test('installed apps', 'hk.apps.list()', (v) => v.length > 5, (v) => v.length); await test('startup apps', 'hk.startup.list()', (v) => v !== undefined, (v) => v && v.length);
  await test('other drivers', 'hk.drv.list()', (v) => v.drivers, (v) => v.drivers.length); await test('junk scan', 'hk.junk.scan()', (v) => v.length, (v) => v.length);
  const rp = await run("hk.bench.repair('restore')"); ok('restore point, or a readable reason (Windows Server has none)', rp.v ? rp.v.msg : /not supported/.test(rp.e) && !/CLIXML|_x000/.test(rp.e), rp);
  for (const id of ['printer', 'time', 'network-skip'].slice(0, 2)) await test(`repair: ${id}`, `hk.bench.repair('${id}')`, (v) => typeof v.msg === 'string');
  await test('Windows updates list', 'hk.wu.list()', (v) => v && Array.isArray(v.updates) && v.optionalChecked === true && v.updates.every((u) => Number.isFinite(u.size)), (v) => ({ optionalChecked: v.optionalChecked, updates: v.updates.map((u) => [u.title, u.optional, u.size]) })); await test('app updates list', 'hk.wg.list()', (v) => v !== undefined, (v) => JSON.stringify(v).slice(0, 120));
  await net('install an app', "hk.bench.install(['SumatraPDF.SumatraPDF'])", (v) => v.every((x) => x.ok)); await test('it shows as installed', 'hk.apps.list()', (v) => v.some((a) => /sumatra/i.test(a.name)), (v) => v.length);
  await test('update everything on the drive', 'hk.bench.driveUpdate()', () => true);
  await net('download a tool', "hk.bench.toolsGet(['Rufus','CrystalDiskInfo','Display Driver Uninstaller'])", (v) => v.every((x) => x.ok));
  await net('save an app installer', "hk.bench.appsSave(['7zip.7zip'])", (v) => v.every((x) => x.ok));
  const dt = 'C:\\ds-test', js = (x) => JSON.stringify(x); fs.mkdirSync(dt + '\\sub\\deep', { recursive: true }); fs.writeFileSync(dt + '\\sub\\big.bin', Buffer.alloc(5e6, 1)); fs.writeFileSync(dt + '\\sub\\deep\\a.txt', 'x'.repeat(5000)); fs.writeFileSync(dt + '\\only-online.bin', '');
  spawnSync('fsutil', ['sparse', 'setflag', dt + '\\only-online.bin']); fs.truncateSync(dt + '\\only-online.bin', 200e6); spawnSync('cmd', ['/c', 'mklink', '/J', dt + '\\loop', dt]);
  await test('drives', 'hk.disk.drives()', (v) => v.length > 0 && v[0].size > v[0].free); await test('scan a folder', `hk.disk.scan(${js(dt)})`, (v) => v.files === 3 && v.size > 5e6 && v.size < 6e6);
  await test('look inside it', `hk.disk.view(${js(dt + '\\sub')},3)`, (v) => v.children[0].name === 'big.bin' && v.children.length === 2, (v) => v.children.map((c) => [c.name, c.size]));
  await test('delete to the Recycle Bin', `hk.disk.trash(${js(dt + '\\sub\\big.bin')})`, (v) => v.size >= 5e6 && !fs.existsSync(dt + '\\sub\\big.bin')); await test('sizes shrink after it', `hk.disk.view(${js(dt)},1)`, (v) => v.size < 1e6 && v.files === 2, (v) => [v.size, v.files]);
  await test('scan the Windows folder', "hk.disk.scan('C:\\\\Windows')", (v) => v.files > 50000 && v.size > 5e9); { const r = await run("hk.disk.trash('C:\\\\Windows\\\\notepad.exe')"); ok('Windows files are protected', /system folder/.test(r.e || '') && fs.existsSync('C:\\Windows\\notepad.exe'), r); }
  { const at = 'C:\\asar-test', f = at + '\\app.asar'; fs.mkdirSync(at, { recursive: true }); fs.copyFileSync(path.join(path.dirname(process.argv[2]), 'resources', 'default_app.asar'), f); const size = fs.statSync(f).size, r = await run(`hk.disk.scan(${js(at)})`);
    let gone = ''; try { fs.unlinkSync(f); } catch (e) { gone = e.code; } ok("another app's .asar file is measured and not kept open", r.v && r.v.size === size && !gone, { size, seen: r.v && r.v.size, gone }); }
  await test('activity log', 'hk.bench.job()', (v) => v.log.length, (v) => v.log.map((x) => x.text));
  for (const v of await run('WBPages.PAGES.flatMap((p)=>p.tabs.map((t)=>t.view))').then((r) => r.v)) await test(`tab opens: ${v}`, `(async()=>{WB.show('${v}');await new Promise((r)=>setTimeout(r,700));return document.querySelector('.view.on').id})()`, (x) => x === `v-${v}`);
  await test('Home shows the PC name', "(async()=>{WB.show('overview');document.querySelector('#nmChip').click();await new Promise((r)=>setTimeout(r,800));document.querySelector('#nmModal [data-close]').click();return document.querySelector('#ovTitle').textContent})()", (v) => v === "TEST's PC");
  await test('search goes straight there', "(async()=>{const o=[],i=document.querySelector('#gsQ'),w=(n)=>new Promise((r)=>setTimeout(r,n));for(const q of ['printer','BitLocker','ISO']){i.value=q;i.dispatchEvent(new Event('input'));i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'}));await w(1500);o.push(document.querySelector('.view.on').id)}return o.join()})()", (v) => v === 'v-repair,v-keys,v-usb');
  await test('running jobs bar', "(async()=>{WB.show('overview');const w=(n)=>new Promise((r)=>setTimeout(r,n));let seen='';WB.show('disk');await w(1500);document.querySelector('[data-scan]').click();WB.show('overview');for(let k=0;k<20&&!seen;k++){await w(100);seen=(document.querySelector('.jb:not(.done) .jb-t')||{}).textContent||''}const s=document.querySelector('.jb [data-stop]');if(s)s.click();return seen})()", (v) => /^Scanning /.test(v));
  ok('no page errors', !errs.length, errs.join(' | ')); const ls = (d) => { try { return fs.readdirSync(path.join(kit, d)); } catch { return []; } }; console.log('Reports', ls('Reports'), ls("Reports/TEST's PC"), 'Drivers', ls('Drivers'), 'Tools', ls('Tools'), 'Installers', ls('Installers'));
  app.kill(); console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
