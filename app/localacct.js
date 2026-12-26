// PC Workbench — puts the "local" shortcut on a Windows USB stick, for setting up without a Microsoft account.
const fs = require('fs');
const path = require('path');
const fsp = fs.promises;
const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
// USB sticks and other drives, but not the Windows drive, discs or network drives
const DRIVES = `
$d = @(Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=2 OR DriveType=3' | Where-Object { $_.DeviceID -ne $env:SystemDrive -and $_.Size } | ForEach-Object { @{ drive = [string]$_.DeviceID; label = [string]$_.VolumeName; size = [double]$_.Size } })
'@@R ' + (ConvertTo-Json -Compress -InputObject @{ drives = $d })
`;
const text = () => fs.readFileSync(path.join(__dirname, 'data', 'local.cmd'), 'latin1').replace(/\r?\n/g, '\r\n');
const has = async (p) => { try { await fsp.access(p); return true; } catch { return false; } };
const places = (root, windows) => [path.join(root, 'local.cmd'), ...(windows ? [path.join(root, 'sources', '$OEM$', '$$', 'System32', 'local.cmd')] : [])];
async function look(list, kitDrive, root = (d) => d + '\\') {
  const out = [];
  for (const d of arr(list)) { const r = root(d.drive), windows = await has(path.join(r, 'sources', 'boot.wim')), kit = d.drive.toUpperCase() === kitDrive.toUpperCase(); if (windows || kit) out.push({ ...d, windows, kit, done: await has(path.join(r, 'local.cmd')) }); }
  return out.sort((a, b) => b.windows - a.windows);
}
async function add(root, windows) {
  const t = text(); for (const f of places(root, windows)) { await fsp.mkdir(path.dirname(f), { recursive: true }); await fsp.writeFile(f, t, 'latin1'); if ((await fsp.readFile(f, 'latin1')) !== t) throw new Error("It didn't save properly. Try again."); }
}
module.exports = { DRIVES, text, look, add };
