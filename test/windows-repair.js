// Presses Run on "Repair Windows files" in the real app on real Windows, and reads the status line until the repair ends (about 10 minutes).
const { spawn } = require('child_process'), path = require('path');
const root = path.join(__dirname, '..'), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0; const ok = (name, pass, info = '') => { if (!pass) bad++; console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(info)}`); };
(async () => {
  const app = spawn(process.argv[2], [path.join(root, 'app'), '--remote-debugging-port=9444', '--no-sandbox'], { stdio: 'ignore' });
  let page; for (let i = 0; i < 60 && !page; i++) { await sleep(1000); try { page = (await (await fetch('http://127.0.0.1:9444/json')).json()).find((t) => t.type === 'page'); } catch { /* starting */ } }
  if (!page) throw new Error('the app did not open');
  const ws = new WebSocket(page.webSocketDebuggerUrl), wait = new Map(); let n = 0; await new Promise((r) => (ws.onopen = r)); ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) wait.get(d.id)(d); };
  const run = (expression) => new Promise((r) => { const id = ++n; wait.set(id, (d) => r(d.result.result.value)); ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } })); });
  await sleep(4000);
  await run("(async()=>{const i=document.querySelector('#gsQ');i.value='sfc';i.dispatchEvent(new Event('input'));i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'}))})()"); await sleep(3000);
  const from = Date.now(), seen = []; let end = null;
  await run(`(()=>{const e=document.querySelector('#rpList [data-id="files"]'),r=e.querySelector('.res');window.seen=[];new MutationObserver(()=>window.seen.push(r.textContent)).observe(r,{childList:true,characterData:true,subtree:true});e.querySelector('button').click()})()`);
  while (Date.now() - from < 40 * 60000 && !end) { await sleep(2000); const r = await run(`(()=>{const e=document.querySelector('#rpList [data-id="files"]');return {seen:window.seen.splice(0),end:e.querySelector('button').disabled?null:e.querySelector('.res').innerText}})()`); for (const l of r.seen) if (l !== seen.at(-1)) { seen.push(l); console.log(((Date.now() - from) / 1000).toFixed(0), l.slice(0, 160)); } end = r.end; }
  const status = seen.filter((l) => l !== 'Working…' && !/^Finished/.test(l));
  ok('every status is a whole sentence', status.length > 5 && status.every((l) => /^Step [12] of 2 \((DISM|SFC)\): (working|\d+% done), (less than a minute|\d+ min) so far\. The number can stand still for several minutes\.$/.test(l)), status.length);
  ok('both steps showed how far they were', ['DISM', 'SFC'].every((s) => status.some((l) => l.includes(`(${s}): `) && /[1-9]\d*% done/.test(l))));
  ok('the repair ends', !!end && /^Finished/.test(end), end); ok("the result has Windows' own words, readable", /Windows Resource Protection/.test(end || '') && !/\0|�/.test(end), end);
  app.kill(); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log(e); process.exit(1); });
