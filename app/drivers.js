// PC Workbench — drivers kept on the USB drive: saved from PCs, or dropped in by hand. Finds ones that fit a device with no driver.
const fs = require('fs');
const path = require('path');
const fsp = fs.promises;
const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);

const DRIVER_INFO = `
$c = Get-CimInstance Win32_ComputerSystem
$m = @(Get-CimInstance Win32_PnPEntity -Filter 'ConfigManagerErrorCode = 1 OR ConfigManagerErrorCode = 18 OR ConfigManagerErrorCode = 28' | ForEach-Object { @{ name = [string]$_.Name; code = [int]$_.ConfigManagerErrorCode; ids = @($_.HardwareID | Where-Object { $_ } | ForEach-Object { [string]$_ }) } })
'@@R ' + (ConvertTo-Json -Compress -Depth 5 -InputObject @{ pc = $env:COMPUTERNAME; maker = [string]$c.Manufacturer; model = [string]$c.Model; missing = $m })
`;
function decode(buf) {
  if (buf[0] === 0xff && buf[1] === 0xfe) return buf.toString('utf16le', 2);
  if (buf.length > 3 && buf[1] === 0 && buf[3] === 0) return buf.toString('utf16le');
  return buf.toString('latin1');
}
// Device IDs an INF names, such as PCI\VEN_10EC&DEV_C822, plus its version line
function readInf(text) {
  const ids = new Set();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.split(';')[0]; if (!line.includes('\\') || !line.includes('=')) continue;
    for (const m of line.slice(line.indexOf('=') + 1).matchAll(/(?:^|[,\s"])([A-Za-z0-9_{}.-]+\\[^\s,"]+)/g)) ids.add(m[1].toUpperCase());
  }
  const v = text.match(/^\s*DriverVer\s*=\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s*,?\s*([\d.]*)/im);
  return { ids, date: v ? Number(v[3]) * 10000 + Number(v[1]) * 100 + Number(v[2]) : 0, version: v ? v[4] : '' };
}
async function infs(dir, depth = 0) {
  if (depth > 8) return []; let L = []; try { L = await fsp.readdir(dir, { withFileTypes: true }); } catch { return []; }
  const out = [];
  for (const e of L) { const f = path.join(dir, e.name); if (e.isDirectory()) { if (!e.name.endsWith('.part')) out.push(...await infs(f, depth + 1)); } else if (/\.inf$/i.test(e.name)) out.push(f); }
  return out;
}
async function library(dir) {
  const out = [];
  for (const f of await infs(dir)) { try { out.push({ file: f, name: path.basename(f).toLowerCase(), ...readInf(decode(await fsp.readFile(f))) }); } catch { /* unreadable file */ } }
  return out;
}
// Exact hardware ID matches only. Windows still has the last word on which driver fits.
function match(missing, lib) {
  const files = new Map(), fits = [], none = [];
  for (const d of arr(missing)) {
    const ids = arr(d.ids).map((x) => String(x).toUpperCase());
    const hit = lib.filter((l) => ids.some((i) => l.ids.has(i)));
    if (!hit.length) { none.push(d.name || 'Unknown device'); continue; }
    fits.push(d.name || 'Unknown device');
    for (const l of hit) { const o = files.get(l.name); if (!o || l.date > o.date) files.set(l.name, l); }
  }
  return { fits, none, files: [...files.values()].map((l) => l.file) };
}
const norm = (s) => String(s || '').trim().toLowerCase();
const sameModel = (a, b) => !!norm(a.model) && norm(a.maker) === norm(b.maker) && norm(a.model) === norm(b.model) && !/to be filled|system product name|default string/i.test(a.model);
async function sets(dir) {
  const out = []; let L = []; try { L = await fsp.readdir(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of L) if (e.isDirectory() && !e.name.endsWith('.part')) { try { const i = JSON.parse(await fsp.readFile(path.join(dir, e.name, 'info.json'), 'utf8')); out.push({ folder: e.name, pc: i.pc, name: i.name || '', maker: i.maker, model: i.model, at: i.at, count: i.count, size: i.size }); } catch { /* a folder the person added */ } }
  return out.sort((a, b) => b.at - a.at);
}
// Intel's Wi-Fi page: the current installer. It works without internet and covers most Intel Wi-Fi cards.
const WIFI_PAGE = 'https://www.intel.com/content/www/us/en/download/19351/intel-wireless-wi-fi-drivers-for-windows-10-and-windows-11.html';
const WIFI_URL = /https:\/\/downloadmirror\.intel\.com\/\d+\/WiFi-([\d.]+)-Driver64-Win10-Win11\.exe/i;
const parseWifi = (html) => { const m = String(html).match(WIFI_URL); return m ? { url: m[0], version: m[1] } : null; };
const WIFI_FILE = /^WiFi-([\d.]+)-Driver64-Win10-Win11\.exe$/i;
module.exports = { DRIVER_INFO, decode, readInf, library, match, sameModel, sets, parseWifi, WIFI_PAGE, WIFI_FILE };
