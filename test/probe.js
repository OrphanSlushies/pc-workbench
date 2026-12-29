const { spawn } = require('child_process');
const go = (f, a) => new Promise((r) => { const t = Date.now(), s = () => ((Date.now() - t) / 1000).toFixed(1); let n = 0; const p = spawn(f, a, { windowsHide: true });
  console.log(`== ${f} ${a.join(' ')}`);
  for (const k of ['stdout', 'stderr']) p[k].on('data', (d) => { n++; if (n < 60 || n % 50 === 0) console.log(s(), k, d.length, JSON.stringify(d.toString('latin1').slice(0, 70)), '...', JSON.stringify(d.toString('latin1').slice(-50))); });
  p.on('exit', (c) => console.log(s(), 'exit', c)); p.on('close', (c) => { console.log(s(), 'close', c, 'chunks', n); r(); }); });
(async () => { await go('sfc.exe', ['/scannow']); await go('chkdsk.exe', ['C:']); await go('DISM.exe', ['/Online', '/Cleanup-Image', '/RestoreHealth']); })();
