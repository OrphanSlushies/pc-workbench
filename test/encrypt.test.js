const test = require('node:test'), A = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const Module = require('module'), orig = Module._load;
Module._load = function (r, ...a) { return r === 'electron' ? { app: {}, BrowserWindow: class {}, ipcMain: { handle() {} }, shell: {} } : orig.call(this, r, ...a); };
process.env.HK_TEST = '1';
const e = require('../app/encrypt'), b = require('../app/bench');
const vol = (o) => ({ drive: 'C:', type: 'OperatingSystem', status: 'FullyEncrypted', protection: 'On', lock: 'Unlocked', pct: 100, auto: false, ...o }), D = (o) => vol({ drive: 'D:', type: 'Data', ...o });
const V = (drives, o) => e.view({ drives, stop: false, org: false, ac: true, ...o });
test('what each drive says', () => {
  const st = (o) => V(vol(o)).drives[0].state; A.equal(st(), 'on'); A.equal(st({ protection: 'Off' }), 'on'); A.equal(st({ status: 'FullyDecrypted', pct: 0 }), 'off'); A.equal(st({ status: 'DecryptionInProgress', pct: 40 }), 'working'); A.equal(st({ status: 'EncryptionInProgress' }), 'on'); A.equal(st({ status: '', lock: 'Locked' }), 'locked'); A.deepEqual(V(null).drives, []);
});
test('when it refuses', () => {
  A.equal(e.blocked(V([vol()]), 'C:'), ''); A.match(e.blocked(V([vol()], { org: true }), 'C:'), /work or school/); A.match(e.blocked(V([vol()], { org: null }), 'C:'), /Couldn't tell/); A.ok(e.blocked(V([vol()]), 'E:'));
  A.match(e.blocked(V([vol(), D({ auto: true })]), 'C:'), /Turn off D: first/); A.equal(e.blocked(V([vol(), D({ auto: true })]), 'D:'), ''); A.equal(e.blocked(V([vol(), D({ auto: true, status: 'FullyDecrypted' })]), 'C:'), ''); A.ok(e.blocked(V([vol({ status: 'DecryptionInProgress' })]), 'C:')); A.ok(e.blocked(V([vol({ lock: 'Locked' })]), 'C:'));
});
test('the handler', async () => {
  const H = {}, ran = []; let state = { drives: vol(), org: false, stop: false }, after = 'DecryptionInProgress';
  const api = b.register({ handle: (c, f) => (H[c] = f), send() {}, kit: fs.mkdtempSync(path.join(os.tmpdir(), 'kit-')), version: '1', dialog: {}, shell: {}, runPs: async (s) => { if (s === e.READ) return state; ran.push(s); return { status: after, stopped: true }; } });
  const r = await H['bench:encOff']('C:', true); A.ok(r.ok); A.match(ran[0], /Disable-BitLocker -MountPoint 'C:'/); A.match(ran[0], /PreventDeviceEncryption -Value 1/); A.match(ran[0], /Clear-BitLockerAutoUnlock/);
  await H['bench:encOff']('C:', false); A.doesNotMatch(ran[1], /PreventDevice/);
  for (const bad of ["C:'; evil", '', null, 'C:\\']) await A.rejects(H['bench:encOff'](bad)); A.equal(ran.length, 2);
  state = { drives: [vol(), D({ auto: true })], org: false }; await A.rejects(H['bench:encOff']('C:')); await H['bench:encOff']('D:', false); A.doesNotMatch(ran[2], /Clear-BitLockerAutoUnlock/);
  state = { drives: [vol(), D()], org: false }; await H['bench:encOff']('C:'); A.doesNotMatch(ran[3], /Clear-/, 'another encrypted drive keeps its unlock key');
  state = { drives: vol(), org: true }; await A.rejects(H['bench:encOff']('C:'), /work or school/); state.org = false; after = 'FullyEncrypted'; await A.rejects(H['bench:encOff']('C:'), /didn't start/); A.equal(ran.length, 5);
  await api.note('bench:encOff', ['C:'], { ok: true, drive: 'C:' }); A.equal((await H['bench:job']()).log[0].text, 'Turned off encryption on C:');
});
test('windows key', () => {
  const k = require('../app/winkey'), F = 'ABCDE-12345-ABCDE-12345-ZZZZ1', B2 = 'QQQQQ-12345-ABCDE-12345-YYYY2', r = (o) => k.view({ edition: 'Microsoft Windows 11 Home', active: true, pc: 'T', ...o });
  let v = r({ firmware: F, part: '8HVX7', backup: 'YTMG3-N6DKC-DKB77-7M9GH-8HVX7' }); A.equal(v.keys.length, 1, 'shared keys are not listed'); A.match(v.advice, /by itself/); A.equal(v.edition, 'Windows 11 Home');
  v = r({ part: '3V66T' }); A.equal(v.keys.length, 0); A.match(v.advice, /digital license/);
  v = r({ part: 'YYYY2', backup: B2, channel: 'Retail' }); A.equal(v.keys[0].name, 'Used by this Windows'); A.match(v.advice, /Save this key/);
  v = r({ part: 'XXXX3', backup: B2 }); A.equal(v.keys[0].name, 'Found in Windows'); A.match(v.advice, /ends in XXXX3/);
  A.match(r({ channel: 'Volume:GVLK', part: 'T83GX' }).advice, /organization/); A.match(r({ active: false, firmware: F }).advice, /isn't activated/); A.equal(r({ firmware: '<b>' }).keys.length, 0); A.ok(k.text(r({ firmware: F }), 'x').includes(F));
});
