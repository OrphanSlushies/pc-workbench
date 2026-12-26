// PC Workbench — battery health, and the results of the hands-on hardware tests.
const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const TESTS = { keyboard: 'Keyboard', mouse: 'Mouse and trackpad', screen: 'Screen', sound: 'Speakers', mic: 'Microphone', battery: 'Battery' };

const BATTERY_PS = `
$o = @{ charge = @(); wmi = @() }
try { $o.charge = @(Get-CimInstance Win32_Battery | ForEach-Object { @{ pct = [int]$_.EstimatedChargeRemaining; status = [int]$_.BatteryStatus } }) } catch { $o.charge = @() }
try {
  $full = @(Get-CimInstance -Namespace root/wmi -ClassName BatteryFullChargedCapacity)
  $made = @(Get-CimInstance -Namespace root/wmi -ClassName BatteryStaticData)
  $used = @(); try { $used = @(Get-CimInstance -Namespace root/wmi -ClassName BatteryCycleCount) } catch { $used = @() }
  $o.wmi = @(foreach ($f in $full) { $n = $f.InstanceName; @{ full = [double]$f.FullChargedCapacity; design = [double]($made | Where-Object { $_.InstanceName -eq $n } | Select-Object -First 1).DesignedCapacity; cycles = [int]($used | Where-Object { $_.InstanceName -eq $n } | Select-Object -First 1).CycleCount } })
} catch { $o.wmi = @() }
'@@R ' + (ConvertTo-Json -Compress -Depth 4 -InputObject $o)
`;
const tag = (s, t) => { const m = s.match(new RegExp(`<${t}>([^<]*)</${t}>`, 'i')); return m ? m[1].trim() : ''; };
// powercfg /batteryreport /xml
function parseReport(xml) {
  const box = String(xml).match(/<Batteries>([\s\S]*?)<\/Batteries>/i);
  return box ? [...box[1].matchAll(/<Battery>([\s\S]*?)<\/Battery>/gi)].map((m) => ({ name: [tag(m[1], 'Manufacturer'), tag(m[1], 'Id')].filter(Boolean).join(' '), chemistry: tag(m[1], 'Chemistry'), design: Number(tag(m[1], 'DesignCapacity')) || 0, full: Number(tag(m[1], 'FullChargeCapacity')) || 0, cycles: Number(tag(m[1], 'CycleCount')) || 0 })) : [];
}
function judge(b) {
  if (!(b.design > 0) || !(b.full > 0)) return { ...b, health: null, level: '', text: "This battery doesn't report its capacity." };
  const p = Math.min(100, Math.round((100 * b.full) / b.design));
  return { ...b, health: p, level: p >= 80 ? 'good' : p >= 60 ? 'warn' : 'bad', text: p >= 80 ? 'Good. It holds most of its original charge.' : p >= 60 ? 'Worn. Expect noticeably shorter time unplugged.' : 'Poor. Replace it if the laptop is used unplugged.' };
}
function battery(xml, ps) {
  let list = parseReport(xml); const w = arr(ps && ps.wmi);
  if (!list.length) list = w.map((x) => ({ name: '', chemistry: '', design: x.design || 0, full: x.full || 0, cycles: x.cycles || 0 }));
  const c = arr(ps && ps.charge)[0];
  if (!list.length && c) list = [{ name: '', chemistry: '', design: 0, full: 0, cycles: 0 }];
  return { batteries: list.map(judge), charge: c ? c.pct : null, plugged: c ? c.status !== 1 : null };
}
function result(id, ok, note) {
  if (!Object.hasOwn(TESTS, id)) throw new Error('Unknown test');
  return { ok: !!ok, note: String(note || '').replace(/\s+/g, ' ').trim().slice(0, 300), at: Date.now() };
}
module.exports = { TESTS, BATTERY_PS, parseReport, battery, result };
