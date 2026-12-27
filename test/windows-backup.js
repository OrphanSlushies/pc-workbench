// A real backup, a pretend wipe and putting the files back, on real Windows, for someone who isn't signed in. windows-backup.ps1 runs first.
const { spawn, spawnSync, execFileSync } = require('child_process'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), js = JSON.stringify, H = 'C:\\Users\\ann', DOC = 'C:\\ann docs', OUT = 'D:\\wb-backups';
let bad = 0; const ok = (name, pass, info = '') => { if (!pass) bad++; console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${String(typeof info === 'string' ? info : js(info)).slice(0, 700)}`); };
const connect = async (port, pick) => {
  let t; for (let i = 0; i < 60 && !t; i++) { await sleep(1000); try { t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(pick); } catch { /* starting */ } }
  if (!t) throw new Error(`nothing on port ${port}`);
  const ws = new WebSocket(t.webSocketDebuggerUrl), wait = new Map(); let n = 0; await new Promise((r) => (ws.onopen = r)); ws.onmessage = (m) => { const d = JSON.parse(m.data); if (wait.has(d.id)) wait.get(d.id)(d); };
  return async (expression, extra = {}) => { const r = await new Promise((res) => { const id = ++n; wait.set(id, res); ws.send(js({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true, ...extra } })); }); const x = r.result || {}; if (x.exceptionDetails) throw new Error(x.exceptionDetails.exception?.description || x.exceptionDetails.text); return x.result && x.result.value; };
};
const rd = (p) => { try { return fs.readFileSync(p, 'utf8').trim(); } catch (e) { return e.code; } };
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const app = spawn(process.argv[2], [path.join(root, 'app'), '--inspect=9446', '--remote-debugging-port=9447', '--no-sandbox'], { stdio: 'ignore' });
  const page = await connect(9447, (x) => x.type === 'page'), main = await connect(9446, () => true); await sleep(4000);
  // the folder picker can't be clicked from here, so it answers by itself
  await main(`require('electron').dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [${js(OUT)}] }); 1`, { includeCommandLineAPI: true });
  const who = await page('hk.bench.users()'), me = path.basename(process.env.USERPROFILE); ok("lists people, not Windows' own accounts", ['ann', 'Old Bob', me].every((n) => who.includes(n)) && !who.some((n) => /^(WsiAccount|Public|Default)$/i.test(n)), who); ok('whoever is signed in comes first', who[0] === me, who);
  // a desktop that belongs to ann, while the app runs as someone else
  const desk = spawnSync('tasklist', ['/fi', 'imagename eq explorer.exe', '/nh'], { encoding: 'utf8' }).stdout; console.log('desktop here:', desk.trim()); if (/explorer\.exe/i.test(desk)) spawnSync('taskkill', ['/f', '/im', 'explorer.exe']);
  fs.copyFileSync('C:\\Windows\\System32\\PING.EXE', 'C:\\wbt\\explorer.exe');
  execFileSync('pwsh', ['-NoProfile', '-Command', "$s = Get-Content C:\\wbt\\pw.txt | ConvertTo-SecureString; Start-Process C:\\wbt\\explorer.exe -Credential ([pscredential]::new(\"$env:COMPUTERNAME\\ann\", $s)) -WorkingDirectory C:\\wbt -ArgumentList '-n 900 127.0.0.1'"]);
  const hers = await page('hk.bench.users()'); ok("the desktop's owner comes first", hers[0] === 'ann' && hers.length === who.length, hers);
  const see = await page("hk.bench.look('ann')"); ok('finds the moved Documents', see.folders.some((f) => f.name === 'Documents' && f.moved && f.path === DOC), see);
  ok('finds folders outside the usual ones', [H + '\\Projects', 'C:\\Books'].every((p) => see.extras.some((x) => x.path === p)), see.extras.map((x) => x.path)); ok('no "couldn\'t check" note', !see.notes.some((n) => /Couldn't check/.test(n)), see.notes);
  ok('her settings file is closed again', spawnSync('reg', ['query', 'HKU\\PCWorkbenchRead']).status !== 0);
  await page('hk.bench.target()'); const x = js([H + '\\Projects', 'C:\\Books']);
  const b = await page(`hk.bench.backup('ann', ${x})`); ok('backs up', !b.bad.length && b.files >= 7 && !b.left.length, b);
  ok('the copy has everything', rd(path.join(b.dest, 'Documents', 'résumé.txt')) === 'name with accents' && rd(path.join(b.dest, 'Documents', 'Taxes', '2025.txt')) === 'tax' && rd(path.join(b.dest, 'Projects', 'x.txt')) === 'code' && rd(path.join(b.dest, 'Books', 'book.txt')) === 'numbers', fs.readdirSync(b.dest));
  // the pretend wipe: files gone, one photo replaced by a different one
  for (const f of [DOC + '\\résumé.txt', DOC + '\\Taxes', H + '\\Desktop\\a.txt', H + '\\Pictures\\Trip\\p1.jpg', H + '\\Projects']) fs.rmSync(f, { recursive: true });
  fs.writeFileSync(H + '\\Pictures\\Trip\\p2.jpg', 'a newer picture');
  const packs = await page('hk.bench.backups()'); ok('finds the backup by itself', packs.length === 1 && packs[0].user === 'ann' && packs[0].dir === b.dest, packs);
  const dir = js(packs[0].dir), plan = await page(`hk.bench.putLook(${dir}, 'ann')`); ok('plans it', plan.find((p) => p.name === 'Documents').to === DOC && plan.find((p) => p.name === 'Pictures').fresh === 1 && plan.find((p) => p.name === 'Pictures').other === 1, plan);
  const r = await page(`hk.bench.putBack(${dir}, 'ann', ${js(plan.map((p) => p.name))})`); ok('puts them back', !r.bad.length && r.other === 1, r);
  ok('files are where they were', rd(DOC + '\\résumé.txt') === 'name with accents' && rd(DOC + '\\Taxes\\2025.txt') === 'tax' && rd(H + '\\Desktop\\a.txt') === 'desk' && rd(H + '\\Pictures\\Trip\\p1.jpg') === 'photo' && rd(H + '\\Projects\\x.txt') === 'code' && rd(H + '\\Books\\book.txt') === 'numbers');
  ok('a different file is never replaced', rd(H + '\\Pictures\\Trip\\p2.jpg') === 'a newer picture');
  ok('the backup is untouched', rd(path.join(b.dest, 'Pictures', 'Trip', 'p2.jpg')) === 'photo2'); const again = await page(`hk.bench.putLook(${dir}, 'ann')`); ok('nothing left to put back', again.every((p) => p.fresh === 0), again.map((p) => [p.name, p.fresh]));
  // she can open and change what was put back
  fs.writeFileSync('C:\\wbt\\edit.cmd', `echo more>> "${H}\\Desktop\\a.txt"\r\necho more>> "${DOC}\\Taxes\\2025.txt"\r\necho more>> "${H}\\Projects\\x.txt"\r\n`);
  execFileSync('pwsh', ['-NoProfile', '-Command', "$s = Get-Content C:\\wbt\\pw.txt | ConvertTo-SecureString; Start-Process cmd.exe -Credential ([pscredential]::new(\"$env:COMPUTERNAME\\ann\", $s)) -WorkingDirectory C:\\wbt -ArgumentList '/c C:\\wbt\\edit.cmd' -Wait"]);
  ok('she can change her files', [H + '\\Desktop\\a.txt', DOC + '\\Taxes\\2025.txt', H + '\\Projects\\x.txt'].every((p) => /more/.test(rd(p))));
  const log = await page('hk.bench.job()'); ok('both are in the activity log', /Copied ann's files/.test(js(log.log)) && /Put back ann's files/.test(js(log.log)), log.log.map((l) => l.text));
  // and the page itself
  const ui = await page(`(async()=>{const w=(n)=>new Promise((r)=>setTimeout(r,n)),q=(s)=>document.querySelector(s);WB.show('backup');for(let i=0;i<60&&!q('#bkUser').value;i++)await w(500);window.first=q('#bkUser').value;q('#bkUser').value='ann';q('#bkUser').dispatchEvent(new Event('change'));for(let i=0;i<40&&!/moved to/.test(q('#bkLook').textContent);i++)await w(500);q('#pbFind').click();for(let i=0;i<60&&!q('#pbGo');i++)await w(500);return [q('#bkLook').textContent.slice(0,200),q('#pbUser').value,q('#pbPlan').textContent.slice(0,200),window.first,[...q('#pbUser').options].map((o)=>o.value)]})()`);
  ok('the page shows both', /moved to C:\\ann docs/.test(ui[0]) && ui[1] === 'ann' && /already here/.test(ui[2]), ui);
  ok('the page starts on her, and offers the same people for putting back', ui[3] === 'ann' && js(ui[4]) === js(hers), ui.slice(3));
  app.kill(); console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
