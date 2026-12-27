// PC Workbench — newer Intel drivers. Reads the same public list Intel's own Driver & Support Assistant uses, and compares it with this PC.
const zlib = require('zlib');
const { cmpVer } = require('./lib');
const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);

const LIST = 'https://dsadata.intel.com/data/en';
const FILE = /^https:\/\/downloadmirror\.intel\.com\/[\w./-]+\/([\w.-]+\.exe)$/i;
const PAGE = /^https:\/\/www\.intel\.com\//i;
const KIND = { Wireless: 'Wi-Fi', Bluetooth: 'Bluetooth', LAN: 'Wired network', OtherDrivers: 'Device' }; // graphics has its own page

// Only parts Intel lists by a PCI or USB number. Includes ones running a driver that came with Windows.
const INFO = `
$o = Get-CimInstance Win32_OperatingSystem
$v = Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion'
$d = @(Get-CimInstance Win32_PnPSignedDriver | Where-Object { $_.DriverVersion -and $_.DeviceID -match '^(PCI|USB)\\\\V(EN|ID)_' } | ForEach-Object { @{ name = [string]$_.DeviceName; version = [string]$_.DriverVersion; ids = @([string]$_.DeviceID, [string]$_.HardWareID) } })
'@@R ' + (ConvertTo-Json -Compress -Depth 4 -InputObject @{ build = [int]$o.BuildNumber; client = ($o.ProductType -eq 1); arch = [string]$env:PROCESSOR_ARCHITECTURE; ver = [string]$v.DisplayVersion; old = [string]$v.ReleaseId; devices = $d })
`;

// Intel's name for this version of Windows, such as windows-11-26h2-64. Empty when Intel's list can't cover it.
function osId(i) {
  if (!i || !i.client || !/^AMD64$/i.test(i.arch || '')) return '';
  const ver = String(i.ver || { 1809: 'rs5', 1903: '19h1', 1909: '19h2', 2004: '20h1' }[i.old] || '').toLowerCase();
  return ver ? `windows-${i.build >= 22000 ? 11 : 10}-${ver}-64` : '';
}

// One file out of a zip, without unpacking the rest
function unzip(buf, name) {
  let e = buf.length - 22; while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error("Intel's driver list couldn't be read.");
  let p = buf.readUInt32LE(e + 16);
  for (let n = buf.readUInt16LE(e + 10); n > 0 && buf.readUInt32LE(p) === 0x02014b50; n--) {
    const size = buf.readUInt32LE(p + 20), len = buf.readUInt16LE(p + 28), at = buf.readUInt32LE(p + 42);
    if (buf.toString('utf8', p + 46, p + 46 + len) === name) {
      const from = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28), data = buf.subarray(from, from + size);
      return buf.readUInt16LE(p + 10) === 0 ? data : zlib.inflateRawSync(data, { maxOutputLength: 5e7 });
    }
    p += 46 + len + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  throw new Error("Intel's driver list has changed, so it couldn't be read.");
}
const parse = (buf) => { const L = JSON.parse(unzip(buf, 'software-configurations.json').toString('utf8').replace(/^\ufeff/, '')); if (!Array.isArray(L) || !L.length) throw new Error("Intel's driver list is empty."); return L; };

// "VEN_8086&DEV_7A70&SUBSYS_*8086" fits a device when every part of it does. The star stands for the card's own number.
function fits(want, ids) {
  if (!/^(VEN_[\dA-F]{4}&DEV|VID_[\dA-F]{4}&PID)_[\dA-F]{4}(&|$)/i.test(want)) return false;
  const parts = want.toUpperCase().split('&');
  return arr(ids).some((id) => {
    const has = (String(id).toUpperCase().split('\\')[1] || '').split('&');
    return parts.every((p) => has.some((h) => (p.includes('*') ? h.startsWith(p.split('*')[0]) && h.endsWith(p.split('*')[1]) : h === p)));
  });
}
const branch = (v) => v.split('.').slice(0, 2).join('.');
const clean = (s) => String(s || '').replace(/[®™*]/g, '').replace(/\s+/g, ' ').trim();

// Newer drivers for this PC's parts, one entry for each download. Leaves out anything Intel doesn't list for this Windows version.
function compare(list, info) {
  const os = osId(info), out = new Map(), known = new Set();
  const covered = !!os && list.some((x) => arr(x.Files).some((f) => arr(f.OperatingSystems).includes(os)));
  if (covered) for (const d of arr(info.devices)) {
    let best = null;
    for (const x of list) {
      const file = arr(x.Files).find((f) => arr(f.OperatingSystems).includes(os)); if (!file || x.IsBeta) continue;
      const vers = arr(x.Components).filter((c) => KIND[c.Category] && c.DetectionType === 'Default' && (!arr(c.OperatingSystemOverrides).length || c.OperatingSystemOverrides.includes(os)) && arr(c.DetectionValues).some((v) => fits(v, d.ids)))
        .map((c) => ({ v: String(c.Version || x.Version || ''), kind: KIND[c.Category] })).filter((c) => /^\d+(\.\d+){3}$/.test(c.v));
      if (!vers.length) continue;
      known.add(d.name);
      // Some network cards have several driver lines in one download. Compare within the installed line, and only count it when every match is newer.
      const same = vers.filter((c) => branch(c.v) === branch(d.version)), low = (same.length ? same : vers).sort((a, b) => cmpVer(a.v, b.v))[0];
      if (cmpVer(low.v, d.version) > 0 && (!best || String(x.DisplayReleaseDate) > String(best.x.DisplayReleaseDate))) best = { x, file, low };
    }
    if (!best) continue;
    const { x, file, low } = best, o = out.get(x.Id) || { id: x.Id, kind: low.kind, title: clean(x.Name), version: clean(x.Version), date: String(x.DisplayReleaseDate || '').slice(0, 10), size: Number(file.Size) || 0, page: PAGE.test(x.Url || '') ? x.Url : '', url: FILE.test(file.Url || '') ? file.Url : '', parts: [] };
    if (!o.parts.some((p) => p.name === d.name)) o.parts.push({ name: d.name, installed: d.version, latest: low.v });
    out.set(x.Id, o);
  }
  return { covered, known: known.size, updates: [...out.values()].sort((a, b) => b.date.localeCompare(a.date)) };
}
module.exports = { LIST, FILE, INFO, osId, unzip, parse, fits, compare };
