const fs = require('fs'), os = require('os'), path = require('path');
const sh = require('../mac/app/sh'), casks = require('../mac/app/casks'), apps = require('../mac/app/apps'), lib = require('../mac/app/lib'), health = require('../mac/app/health');
const T0 = Date.now(), log = (...a) => console.log(`[${((Date.now() - T0) / 1000).toFixed(1)}]`, ...a), wait = (n) => new Promise((r) => setTimeout(r, n));
fs.mkdirSync('probe', { recursive: true });
const shot = (n) => sh.run('/usr/sbin/screencapture', ['-x', `probe/${n}.png`], { timeout: 20000 });
const up = async () => (await sh.run('/usr/bin/pgrep', ['-f', '^/Applications/Keka.app/Contents/'])).out.trim().split('\n').join(',');
const term = (id) => sh.run('/usr/bin/osascript', ['-l', 'JavaScript', '-e', `ObjC.import('AppKit'); const L = $.NSRunningApplication.runningApplicationsWithBundleIdentifier('${id}'), o = []; for (let i = 0; i < L.count; i++) { const a = L.objectAtIndex(i); o.push([a.processIdentifier, a.isFinishedLaunching, a.isActive, a.terminate].join()); } JSON.stringify(o)`], { timeout: 20000 }).then((r) => (r.out + r.err).trim());
(async () => {
  const kit = fs.mkdtempSync(path.join(os.tmpdir(), 'p-')), arm = await health.isArm(), L = await casks.catalog({ fetcher: fetch, dir: kit }), c = casks.resolve(L.find((x) => x.token === 'keka'), lib.caskTag(await sh.text('/usr/bin/sw_vers', ['-productVersion']), arm ? 'arm64' : 'x64')), f = path.join(kit, 'k');
  await casks.download(c, f, { fetcher: fetch }); log('installed', JSON.stringify(await casks.installFile(c, f, {})));
  const a = (await apps.list()).find((x) => x.name === 'Keka');
  for (const [name, before, again] of [['A 8s once', 8000, 0], ['B 8s, again every 5s', 8000, 5000], ['C 20s once', 20000, 0], ['D 8s once', 8000, 0]]) {
    log('---', name); await sh.run('/usr/bin/open', ['-g', a.path]); await wait(before); log('up', await up(), 'term', await term(a.id));
    const t = Date.now(); let last = t, sampled = false;
    while (await up() && Date.now() - t < 75000) {
      await wait(500);
      if (again && Date.now() - last > again) { last = Date.now(); log('term again', await term(a.id)); }
      if (!sampled && Date.now() - t > 6000) { sampled = true; await shot(name[0]); if (name[0] === 'A') { await sh.run('/usr/bin/sips', ['-Z', '1000', '-s', 'format', 'jpeg', '-s', 'formatOptions', '40', 'probe/A.png', '--out', 'probe/A.jpg']); console.log('JPG ' + fs.readFileSync('probe/A.jpg').toString('base64')); } const r = await sh.run('/usr/bin/sample', [(await up()).split(',')[0], '1', '-mayDie'], { timeout: 40000 }); fs.writeFileSync(`probe/${name[0]}.txt`, r.out + r.err); log(r.out.split('\n').filter((l) => /^ {4}/.test(l)).slice(0, 45).join('\n').slice(0, 5000)); }
    }
    log('RESULT', name, (await up()) ? 'STILL OPEN' : 'closed', Date.now() - t); if (await up()) { await sh.run('/usr/bin/pkill', ['-9', '-f', '^/Applications/Keka.app/Contents/']); await wait(2000); }
  }
  log(sh.run && (await sh.run('/usr/bin/log', ['show', '--last', '6m', '--style', 'compact', '--predicate', 'process == "Keka"'], { timeout: 60000 })).out.split('\n').filter((l) => /terminat|quit|should|reply/i.test(l)).slice(0, 60).join('\n').slice(0, 9000));
  process.exit(0);
})().catch((e) => { log('ERR', e.stack); process.exit(1); });
