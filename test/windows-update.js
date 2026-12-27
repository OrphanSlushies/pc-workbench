// Real self-update on Windows. The workflow opens an older release first; this presses its update button and waits for it to reopen.
// With a package folder as well, it then feeds the new version two broken updates and checks that it goes back, and presses Go back.
const { execSync, execFileSync } = require('child_process'), fs = require('fs'), path = require('path');
const [, , kit, want, tmp, pkg] = process.argv, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const inKit = (...p) => path.join(kit, ...p), rd = (p) => { try { return fs.readFileSync(p, 'utf8').trim(); } catch (e) { return e.code; } };
const version = () => { try { const b = fs.readFileSync(inKit('resources', 'app.asar')).toString('latin1'); return (b.match(/"name":\s*"pc-workbench"[\s\S]{0,300}?"version":\s*"([\d.]+)"/) || [])[1] || '?'; } catch { return 'busy'; } };
const running = () => /PC Workbench/.test(execSync('tasklist /FI "IMAGENAME eq PC Workbench.exe" /NH', { encoding: 'utf8' }));
const until = async (f, s) => { for (let i = 0; i < s; i++) { if (f()) return true; await sleep(1000); } return false; };
let bad = 0; const ok = (name, pass, info = '') => { if (!pass) bad++; console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${info}`); };
const stop = async () => { try { execSync('taskkill /F /IM "PC Workbench.exe"', { stdio: 'ignore' }); } catch { /* not running */ } await sleep(3000); };
// opened so that this test can read the page and press its buttons
const start = () => execFileSync('powershell.exe', ['-NoProfile', '-Command', `Start-Process '${inKit('PC Workbench.exe')}' -ArgumentList '--remote-debugging-port=9333'`], { stdio: 'ignore' });
let n = 0;
async function connect() {
  let page; for (let i = 0; i < 60 && !page; i++) { await sleep(1000); try { page = (await (await fetch('http://127.0.0.1:9333/json')).json()).find((t) => t.type === 'page'); } catch { /* starting */ } }
  if (!page) throw new Error(`no page to test, running: ${running()}`);
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r, no) => { ws.onopen = r; ws.onerror = () => no(new Error('the page closed')); });
  // answers are matched by number, because the browser also sends messages of its own
  return (expression) => new Promise((res) => {
    const id = ++n, t = setTimeout(() => res(null), 10000), on = (m) => { const d = JSON.parse(m.data); if (d.id !== id) return; clearTimeout(t); ws.removeEventListener('message', on); if (!d.result || d.result.exceptionDetails) console.log('answer:', m.data.slice(0, 400)); res(d.result && d.result.result ? d.result.result.value : null); };
    ws.addEventListener('message', on); try { ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { returnByValue: true, expression } })); } catch { clearTimeout(t); res(null); }
  });
}
const label = async (ask) => (await ask("document.querySelector('#updLive').textContent.trim()")) || '';
// the click waits, so the answer gets out before the app closes
const click = (ask, id) => ask(`setTimeout(()=>document.querySelector('${id}').click(),1000)&&1`);
// Waits until the app asks about version v, leaves the question open for "wait" ms, then says yes. Tells whether it really waited.
// Versions before 2.8.0 can update by themselves first, which is fine here.
async function press(v, wait = 0, button = '#updBtn') {
  try {
    const ask = await connect(), from = version(); let now = '';
    for (let i = 0; i < 90 && now !== `Update to ${v}` && version() !== v; i++) { await sleep(1000); now = await label(ask); }
    if (now !== `Update to ${v}`) return false;
    await sleep(wait); const waited = version() === from && (await label(ask)) === now;
    if (waited) await click(ask, button);
    // what the page says while it installs, for an update that doesn't start
    const at = Date.now(); let last = '';
    while (waited && version() === from && Date.now() - at < 60000) {
      await sleep(1000); if (!running()) break;
      const says = await ask("[document.querySelector('#updLive'),document.querySelector('#updBtn'),document.querySelector('#toast')].map((e)=>e?e.textContent.trim()+(e.disabled?' (off)':''):'').join(' | ')");
      if (says === null) break;
      if (says !== last) { last = says; console.log(`  ${v} after ${Math.round((Date.now() - at) / 1000)} s: ${says}`); }
    }
    return waited;
  } catch (e) { console.log('press:', e.message); return false; }
}
// the app that just reopened may still be reading the file, so a busy one is tried again for a while
const drop = (f) => fs.rmSync(inKit('Updates', f), { force: true, maxRetries: 20, retryDelay: 500 });
const settings = () => { try { return JSON.parse(rd(inKit('Data', 'settings.json'))); } catch { return {}; } };
(async () => {
  fs.mkdirSync(inKit('Reports', "Mom's laptop"), { recursive: true }); fs.writeFileSync(inKit('Reports', "Mom's laptop", 'keep.txt'), 'x');
  const old = version(); console.log('start', old);
  await press(want);
  await until(() => version() === want, 180); await sleep(20000);
  ok('updates itself', version() === want && running(), `${old} to ${version()}, running: ${running()}`);
  ok('reports are kept', fs.existsSync(inKit('Reports', "Mom's laptop", 'keep.txt')));
  // what's on screen and running, for a check that failed
  const look = () => { try { console.log(execFileSync('powershell.exe', ['-NoProfile', '-Command', "Get-CimInstance Win32_Process | Where-Object { $_.Name -match 'Workbench|WerFault|whoami' } | ForEach-Object { $_.Name + ' ' + $_.ProcessId + ' ' + $_.CommandLine }; Get-Process | Where-Object MainWindowTitle | ForEach-Object { 'window: ' + $_.ProcessName + ': ' + $_.MainWindowTitle }; Get-NetTCPConnection -LocalPort 9333 -ErrorAction SilentlyContinue | Out-String"], { encoding: 'utf8' })); } catch (e) { console.log(e.stdout || e.message); } };
  if (pkg) {
    const asar = path.join(__dirname, '..', 'build', 'tools', 'node_modules', '@electron', 'asar', 'bin', 'asar.mjs'), work = path.join(tmp, 'wb-broken');
    // an update zip made from the app under test, changed by "edit"
    const broken = (v, edit) => {
      fs.rmSync(work, { recursive: true, force: true }); execFileSync('node', [asar, 'extract', inKit('resources', 'app.asar'), path.join(work, 'app')]);
      const j = path.join(work, 'app', 'package.json'); fs.writeFileSync(j, fs.readFileSync(j, 'utf8').replace(/"version": "[^"]+"/, `"version": "${v}"`)); edit(path.join(work, 'app'));
      fs.mkdirSync(path.join(work, 'zip', 'resources'), { recursive: true }); execFileSync('node', [asar, 'pack', path.join(work, 'app'), path.join(work, 'zip', 'resources', 'app.asar')]);
      const z = path.join(work, 'u.zip'); execFileSync('powershell.exe', ['-NoProfile', '-Command', `Compress-Archive -Path '${path.join(work, 'zip')}\\*' -DestinationPath '${z}'`]);
      fs.copyFileSync(z, inKit('Updates', `pc-workbench-update-v${v}.zip`));
    };
    let asked = false; const tryUpdate = async (v, edit) => { await stop(); broken(v, edit); start(); asked = await press(v, 15000); return until(() => version() === v, 90); };
    // the updater's last line, once the new version has said it works
    const opened = (v) => until(() => rd(path.join(tmp, 'pc-workbench-update.log')).includes(`${v} opened`), 120);
    const back = (v) => until(() => version() === want && settings().skipVersion === v, 260);
    let went = await tryUpdate('97.0.0', (a) => fs.writeFileSync(path.join(a, 'main.js'), 'process.exit(1);\n'));
    ok('it asks, and installs nothing until the button is pressed', asked);
    ok('an update that closes at once is undone', went && await back('97.0.0') && running(), `installed: ${went}, now ${version()}, skips ${settings().skipVersion}`);
    drop('pc-workbench-update-v97.0.0.zip');
    went = await tryUpdate('98.0.0', (a) => fs.writeFileSync(path.join(a, 'ui', 'app.js'), 'throw new Error("broken page");\n'));
    ok('an update with a dead page is undone', went && await back('98.0.0') && running(), `installed: ${went}, now ${version()}, skips ${settings().skipVersion}`);
    await stop(); start(); const again = await connect(); await sleep(30000); const offer = await label(again); ok('and it is not offered again', offer === '' && version() === want && running(), `"${offer}", ${version()}`); drop('pc-workbench-update-v98.0.0.zip');
    went = await tryUpdate('99.0.0', () => {}); await opened('99.0.0'); await sleep(15000);
    ok('a good update stays', went && version() === '99.0.0' && running() && fs.existsSync(inKit('Data', 'Previous', 'version.txt')), `${version()}, kept ${rd(inKit('Data', 'Previous', 'version.txt'))}`);
    await stop(); drop('pc-workbench-update-v99.0.0.zip');
    const cmd = inKit('Go back to the last version.cmd'); execFileSync('cmd.exe', ['/d', '/c', cmd], { input: '\r\n\r\n\r\n', stdio: ['pipe', 'inherit', 'inherit'] });
    ok('the Go back file works', version() === want, version()); start(); ok('the app opens after it and skips that version', await until(() => settings().skipVersion === '99.0.0' && !fs.existsSync(cmd) && !fs.existsSync(inKit('Data', 'Previous')), 60));
    // the button in Settings
    await tryUpdate('99.1.0', () => {}); await opened('99.1.0'); await stop(); drop('pc-workbench-update-v99.1.0.zip'); start();
    try {
      const ask = await connect(); await sleep(5000);
      let seen = null; for (let i = 0; i < 5 && !seen; i++) { seen = await ask("(()=>{const r=document.querySelector('#updBackRow'),v=document.querySelector('#updBackVer').textContent;if(!v)return null;window.confirm=()=>true;return !r.classList.contains('hidden')+' '+v})()"); if (!seen) await sleep(3000); }
      await click(ask, '#updBack');
      ok('the Go back button works', seen === `true ${want}` && await until(() => version() === want, 60) && await until(() => settings().skipVersion === '99.1.0', 60) && running(), `button: ${seen}, now ${version()}`);
    } catch (e) { look(); ok('the Go back button works', false, e.stack); }
    // a new version turns up while the app is open: it asks the same way, and the button at the top works too
    try {
      await stop(); drop('pc-workbench-update-v99.1.0.zip'); start();
      const ask = await connect(); await sleep(20000); const before = await label(ask);
      broken('99.2.0', () => {}); const waited = await press('99.2.0', 10000, '#updLive');
      ok('a version found while open is offered, not forced', before === '' && waited, `"${before}" before`);
      ok('the update button installs it', await until(() => version() === '99.2.0', 90) && await opened('99.2.0') && running(), version());
    } catch (e) { ok('the update button works', false, e.stack); }
  }
  console.log('folder:', fs.readdirSync(kit).filter((f) => !/\.(dll|pak|bin|dat|json)$/.test(f)).join(', '), '\nlog:', rd(path.join(tmp, 'pc-workbench-update.log')), '\nupdates:', fs.readdirSync(inKit('Updates')).join(', '), '\nsettings:', JSON.stringify(settings()));
  console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
