const L = require('../app/lib');
const assert = require('assert');
const out = "   - \r   \\ \r\r\nName                               Id                           Version        Available      Source\n------------------------------------------------------------------------------------------------------\nDiscord                            Discord.Discord              1.0.9170       1.0.9175       winget\nMicrosoft Visual C++ 2015-2022 Re… Microsoft.VCRedist.2015+.x64 14.38.33135.0  14.42.34433.0  winget\n7-Zip 23.01 (x64)                  7zip.7zip                    23.01          24.09          winget\n3 upgrades available.\n\nThe following packages have an upgrade available, but require explicit targeting for upgrade:\nName      Id            Version Available Source\n-------------------------------------------------\nSpotify   Spotify.Spotify 1.2.3   1.2.50  winget\n";
const r = L.parseWinget(out);
console.log(r);
assert.equal(r.length, 4); assert.equal(r[1].id, 'Microsoft.VCRedist.2015+.x64'); assert.equal(r[2].available, '24.09'); assert.equal(r[3].explicit, true);
assert.equal(L.nvVersion('32.0.15.6094'), '560.94');
assert.equal(L.cleanGpuName('NVIDIA GeForce RTX 4070 Super'), 'GeForce RTX 4070 SUPER');
const data = require('../app/data/gpu-data.json');
assert.ok(L.findPfid(data, 'GeForce RTX 5080', false));
assert.ok(L.findPfid(data, L.cleanGpuName('NVIDIA GeForce RTX 4060 Laptop GPU'), true));
assert.ok(L.cmpVer('566.36', '560.94') > 0);
assert.deepEqual(L.splitCmd('C:\\Program Files\\Foo Bar\\uninstall.exe /x y'), { exe: 'C:\\Program Files\\Foo Bar\\uninstall.exe', args: '/x y' });
assert.deepEqual(L.splitCmd('"C:\\P F\\unins000.exe" /SILENT'), { exe: 'C:\\P F\\unins000.exe', args: '/SILENT' });
assert.equal(L.uninstallMethod({ uninstall: 'MsiExec.exe /I{12345678-1234-1234-1234-123456789012}' }).msi, '{12345678-1234-1234-1234-123456789012}');
assert.equal(L.cleanName('7-Zip 23.01 (x64)'), '7-Zip');
const env = { SystemRoot: 'C:\\Windows', SystemDrive: 'C:', USERPROFILE: 'C:\\Users\\User', LOCALAPPDATA: 'C:\\Users\\User\\AppData\\Local', APPDATA: 'C:\\Users\\User\\AppData\\Roaming', ProgramFiles: 'C:\\Program Files', 'ProgramFiles(x86)': 'C:\\Program Files (x86)', ProgramData: 'C:\\ProgramData', TEMP: 'C:\\Users\\User\\AppData\\Local\\Temp' };
const ok = (p, o) => L.safeToDelete(p, env, o);
assert.equal(ok('C:\\Program Files\\7-Zip'), true);
assert.equal(ok('C:\\Program Files'), false);
assert.equal(ok('C:\\'), false);
assert.equal(ok('C:\\Windows\\System32\\x'), false);
assert.equal(ok('C:\\Users\\User'), false);
assert.equal(ok('C:\\Users\\User\\Documents\\x'), false);
assert.equal(ok('C:\\Users\\User\\AppData\\Roaming\\discord'), true);
assert.equal(ok('C:\\Users\\User\\AppData\\Local\\Temp\\x'), false);
assert.equal(ok('C:\\Program Files\\Common Files'), false);
assert.equal(ok('C:\\Program Files\\Foo', ['C:\\Program Files\\Foo\\Bar']), false);
assert.equal(ok('D:\\Games'), false);
assert.equal(ok('D:\\Games\\Celeste'), true);
assert.equal(ok('C:\\Users\\User\\AppData\\Local\\Programs'), false);
console.log('all lib tests passed');
require('node:test')('powershell errors are readable', () => {
  const { psError } = require('../app/lib'), A = require('node:assert/strict');
  A.equal(psError(`#< CLIXML\r\n<Objs Version="1.1.0.1"><S S="Error">Enable-ComputerRestore : This isn&apos;t supported &amp; won't_x000D__x000A_</S><S S="Error">work._x000D__x000A_</S><S S="Error">At line:2 char:1_x000D__x000A_</S><S S="Error">+ x</S></Objs>`), "This isn't supported & won't work.");
  A.equal(psError('plain\n'), 'plain'); A.equal(psError(''), ''); A.ok(psError('#< CLIXML <Objs></Objs>'));
});
assert.equal(L.startupLabel({ name: 'Mozilla-Firefox-CA9422711AE1A81C', product: 'Firefox Developer Edition' }), 'Firefox Developer Edition');
assert.equal(L.startupLabel({ name: 'Mozilla-Firefox-308046B0AF4A39CB' }), 'Mozilla Firefox');
assert.equal(L.startupLabel({ name: 'electron.app.CurseForge', product: 'x' }), 'CurseForge');
assert.equal(L.startupLabel({ name: 'Steam', product: 'Steam Client' }), 'Steam');
// a program's output comes in pieces that can end anywhere
{ const read = (buf, size) => { const got = [], r = L.lineReader((l) => got.push(l)); let out = ''; for (let i = 0; i < buf.length; i += size) out += r.push(buf.subarray(i, i + size)); out += r.end(); return { got, out }; };
  const sfc = '\r\nBeginning system scan.  This process will take some time.\r\n\r\nVerification 1% complete.\rVerification 2% complete.\r\nWindows Resource Protection did not find any integrity violations.\r\n';
  const want = ['Beginning system scan.  This process will take some time.', 'Verification 1% complete.', 'Verification 2% complete.', 'Windows Resource Protection did not find any integrity violations.'];
  for (const enc of ['utf16le', 'utf8']) for (const size of [1, 2, 3, 7, 53, 4096]) { const r = read(Buffer.from(sfc, enc), size); assert.deepEqual(r.got, want, `${enc} ${size}`); assert.equal(r.out, sfc); }
  assert.deepEqual(read(Buffer.from('Größe geändert\nEnde ohne Umbruch'), 1).got, ['Größe geändert', 'Ende ohne Umbruch']); assert.deepEqual(read(Buffer.from(''), 1), { got: [], out: '' });
  const half = [], r = L.lineReader((l) => half.push(l)); r.push(Buffer.from('Verification 40% complete.\rVerifi', 'utf16le')); assert.deepEqual(half, ['Verification 40% complete.']); }
