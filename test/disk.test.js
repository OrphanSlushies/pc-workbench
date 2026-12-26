const test = require('node:test'), A = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const d = require('../app/disk');
test('scan, browse and delete', async () => {
  const r = fs.mkdtempSync(path.join(os.tmpdir(), 'dk-')), put = (f, n) => { fs.mkdirSync(path.dirname(path.join(r, f)), { recursive: true }); fs.writeFileSync(path.join(r, f), Buffer.alloc(n, 1)); };
  put('a/big.iso', 3e6); put('a/x.txt', 5000); put('b/c/two.mp4', 2e6); fs.symlinkSync(r, path.join(r, 'loop')); fs.writeFileSync(path.join(r, 'online.bin'), ''); fs.truncateSync(path.join(r, 'online.bin'), 5e7);
  const s = await d.scan(r); A.equal(s.files, 4); A.equal(s.size, 5005000, 'an online-only file takes no room'); const v = d.view(r); A.deepEqual(v.children.map((c) => c.name).slice(0, 2), ['a', 'b']); A.equal(d.typeStats()[0].ext, 'iso');
  A.deepEqual(d.info(path.join(r, 'a', 'big.iso')), { size: 3e6, files: 1, dir: false }); A.equal(d.info(path.join(r, 'a')).files, 2); A.equal(d.info('/etc'), null); d.forget(path.join(r, 'a', 'big.iso'), 3e6, 1); A.equal(d.view(r).size, 2005000); A.equal(d.view(path.join(r, 'a')).size, 5000);
  const p = d.scan(r); d.cancel(); A.ok((await p).cancelled);
});
test('what can never be deleted', () => {
  const K = 'E:\\PC Workbench', no = ['C:\\', 'C:', 'D:\\', '', '\\\\nas\\x', 'C:\\Windows', 'c:\\windows\\System32\\x.dll', 'D:\\Windows\\a', 'C:\\Users', 'C:\\Users\\Mom', 'C:\\Users\\Mom\\', 'C:\\Users\\Mom\\Documents', 'C:\\Users\\Mom\\AppData\\Local', 'C:\\Users\\Mom\\OneDrive', 'C:\\Users\\Mom\\OneDrive\\Pictures', 'C:\\Users\\Mom\\NTUSER.DAT', 'C:\\Program Files', 'C:\\Program Files\\WindowsApps\\x', 'C:\\ProgramData\\Microsoft\\x', 'C:\\pagefile.sys', 'C:\\bootmgr', 'C:\\$Recycle.Bin\\x', 'C:\\x\\..\\Windows\\y', K, K + '\\Reports\\a', 'E:\\'];
  no.forEach((p) => A.equal(d.isProtected(p, K), true, p));
  ['C:\\Users\\Mom\\Downloads\\old.iso', 'C:\\Users\\Mom\\Videos\\trip', 'C:\\Program Files\\OldGame', 'C:\\Users\\Mom\\AppData\\Local\\OldApp', 'C:\\Windows.old', 'D:\\Games', 'E:\\Movies', 'E:\\PC Workbench old', 'C:\\Users\\Mom\\OneDrive\\Documents\\a.pdf'].forEach((p) => A.equal(d.isProtected(p, K), false, p));
  A.ok(d.inCloud('C:\\Users\\Mom\\OneDrive\\a.jpg') && d.inCloud('C:\\Users\\Mom\\OneDrive - School\\a') && !d.inCloud('C:\\Users\\Mom\\Pictures\\a'));
});
