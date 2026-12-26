// PC Workbench — the Windows product key and how this copy of Windows is licensed, for putting Windows back after a wipe.
const READ = `
$o = @{ firmware = ''; firmwareFor = ''; backup = ''; part = ''; channel = ''; active = $null; edition = ''; pc = $env:COMPUTERNAME; model = '' }
try { $s = Get-CimInstance SoftwareLicensingService; $o.firmware = [string]$s.OA3xOriginalProductKey; $o.firmwareFor = [string]$s.OA3xOriginalProductKeyDescription } catch { $o.firmware = '' }
try { $o.backup = [string](Get-ItemProperty -LiteralPath 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\SoftwareProtectionPlatform' -Name BackupProductKeyDefault).BackupProductKeyDefault } catch { $o.backup = '' }
try { $p = @(Get-CimInstance SoftwareLicensingProduct -Filter "ApplicationID='55c92734-d682-4d71-983e-d6ec3f16059f' AND PartialProductKey IS NOT NULL" | Sort-Object LicenseStatus -Descending | Where-Object { $_.Name -like 'Windows*' })[0]; if ($p) { $o.part = [string]$p.PartialProductKey; $o.channel = [string]$p.ProductKeyChannel; $o.active = ($p.LicenseStatus -eq 1) } } catch { $o.part = '' }
try { $o.edition = [string](Get-CimInstance Win32_OperatingSystem).Caption } catch { $o.edition = '' }
try { $c = Get-CimInstance Win32_ComputerSystem; $o.model = "$($c.Manufacturer) $($c.Model)" } catch { $o.model = '' }
'@@R ' + (ConvertTo-Json -Compress -InputObject $o)
`;
const KEY = /^[A-Z0-9]{5}(-[A-Z0-9]{5}){4}$/;
// Microsoft's shared placeholder keys end in these. They install Windows but can't activate it.
const SHARED = new Set(['3V66T', '8HVX7', 'WXCHW', '6F4BT', '7CFBY', '2YV77', '8HV2C', 'T83GX', 'YTDFH']);
const clean = (k) => { const x = String(k || '').trim().toUpperCase(); return KEY.test(x) ? x : ''; };

function view(r) {
  const firmware = clean(r.firmware), backup = clean(r.backup), part = String(r.part || '').toUpperCase(), channel = String(r.channel || '');
  const edition = String(r.edition || 'Windows').replace(/^Microsoft /, ''), active = r.active == null ? null : !!r.active, keys = [];
  const shared = SHARED.has(part), volume = /volume/i.test(channel);
  if (firmware) keys.push({ key: firmware, name: 'Built into this PC', note: `${String(r.firmwareFor || '').replace(/^\[[^\]]*\]\s*/, '') || 'From the PC maker'}. Windows setup finds it by itself.` });
  if (backup && backup !== firmware && !SHARED.has(backup.slice(-5))) keys.push({ key: backup, name: backup.slice(-5) === part ? 'Used by this Windows' : 'Found in Windows', note: backup.slice(-5) === part ? 'Write this one down.' : 'May be from an earlier version or edition. Keep it as a spare.' });
  let advice;
  if (volume) advice = 'This copy was licensed through a work, school or other organization. After a wipe you may need a key of your own.';
  else if (active === false) advice = `Windows isn't activated now, so wiping the PC won't fix that by itself.${keys.length ? ' Try the key below in Activation settings first.' : ''}`;
  else if (firmware && (shared || firmware.slice(-5) === part || !part)) advice = `Reinstall the same edition, ${edition}, then go online. It should activate by itself.`;
  else if (shared) advice = `This PC uses a digital license, which has no key to write down. Reinstall the same edition, ${edition}, and go online. It should activate by itself. Signing in with the owner's Microsoft account before the wipe helps if it doesn't.`;
  else if (keys.some((k) => k.name === 'Used by this Windows')) advice = `Save this key. Reinstall the same edition, ${edition}, and enter it if Windows doesn't activate by itself.`;
  else advice = `The full key isn't stored where it can be read${part ? `. It ends in ${part}` : ''}. Look for it on a sticker, card or email receipt. A PC activated online normally activates again after reinstalling ${edition}.`;
  return { edition, active, channel, part, keys, advice, pc: r.pc || '', model: String(r.model || '').trim() };
}
const text = (v, when) => ['Windows activation key', '', `PC: ${v.pc}`, `Model: ${v.model}`, `Edition: ${v.edition}`, `Activated: ${v.active == null ? 'Unknown' : v.active ? 'Yes' : 'No'}`, `Saved: ${when}`, '', ...(v.keys.length ? v.keys.flatMap((k) => [`${k.name}: ${k.key}`, k.note, '']) : ['No key was found on this PC.', '']), v.advice, '', 'Keep this private. Anyone with the key can use it.', ''].join('\r\n');
module.exports = { READ, view, text };
