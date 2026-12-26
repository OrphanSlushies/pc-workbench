const test = require('node:test'), A = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const Module = require('module'), orig = Module._load;
Module._load = function (r, ...a) { return r === 'electron' ? { app: {}, BrowserWindow: class {}, ipcMain: { handle() {} }, shell: {} } : orig.call(this, r, ...a); };
process.env.HK_TEST = '1';
const hw = require('../app/hwtest'), b = require('../app/bench'), g = require('../app/ui/guide-steps');
const XML = '<?xml version="1.0"?><BatteryReport><Batteries><Battery><Id>HT03</Id><Manufacturer>HP</Manufacturer><Chemistry>LION</Chemistry><DesignCapacity>41000</DesignCapacity><FullChargeCapacity>27900</FullChargeCapacity><CycleCount>412</CycleCount></Battery></Batteries><RecentUsage><UsageEntry FullChargeCapacity="1"/></RecentUsage></BatteryReport>';
test('battery', () => {
  let r = hw.battery(XML, { charge: { pct: 83, status: 1 } }); A.deepEqual([r.batteries[0].health, r.batteries[0].level, r.batteries[0].cycles, r.batteries[0].name, r.charge, r.plugged], [68, 'warn', 412, 'HP HT03', 83, false]);
  A.deepEqual(hw.battery('', { charge: [], wmi: [] }).batteries, []); A.equal(hw.battery('<Batteries></Batteries>', null).batteries.length, 0);
  r = hw.battery('', { charge: { pct: 50, status: 2 }, wmi: { full: 20000, design: 50000, cycles: 0 } }); A.equal(r.batteries[0].level, 'bad'); A.equal(r.plugged, true);
  A.equal(hw.battery('', { charge: { pct: 50, status: 2 } }).batteries[0].health, null); A.equal(hw.battery(XML.replace('27900', '42000'), null).batteries[0].health, 100, 'new batteries can read over design');
});
test('results are kept and reported', async () => {
  const kit = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-')), H = {}, h = { pc: 'T', DNS: true };
  const reg = () => b.register({ handle: (c, f) => (H[c] = f), send() {}, kit, version: '1', fetcher: null, dialog: {}, shell: { openPath: async () => '' }, runPs: async (s) => (s === hw.BATTERY_PS ? { charge: { pct: 9, status: 1 } } : h), runProc: async (f, a) => { if (f === 'powercfg.exe') fs.writeFileSync(a.at(-1), XML); return { code: 0, output: '' }; } });
  reg(); await H['bench:hwSet']('keyboard', false, 'No response: <F5>'); await H['bench:hwSet']('sound', true, ''); await A.rejects(H['bench:hwSet']('__proto__', true)); await A.rejects(H['bench:hwSet']('toString', true));
  A.equal((await H['bench:battery']()).batteries[0].health, 68);
  reg(); A.equal(Object.keys(await H['bench:hwGet']()).length, 2, 'survives a restart'); await H['bench:health'](); await H['bench:report']();
  const f = fs.readdirSync(path.join(kit, 'Reports'))[0], t = fs.readFileSync(path.join(kit, 'Reports', f), 'utf8'); A.ok(t.includes('Hardware tests') && t.includes('No response: &lt;F5&gt;')); await H['bench:jobNew'](); A.deepEqual(await H['bench:hwGet'](), {});
});
test('guide step', () => {
  const s = (tests) => g.S.hardware.status({ job: { tests } }).s, w = { ok: true }; A.equal(g.S.hardware.status({}).s, 'ask'); A.equal(s({ keyboard: w }), 'ask'); A.equal(s({ keyboard: w, sound: { ok: false } }), 'fix'); A.equal(s({ keyboard: w, sound: w, mouse: w, screen: w, mic: w }), 'ok');
});
