// PC Workbench — drive encryption (BitLocker and Device encryption): what's on, and turning it off when the owner wants that.
const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);

const READ = `
$vol = @(Get-BitLockerVolume | ForEach-Object { @{ drive = [string]$_.MountPoint; type = "$($_.VolumeType)"; status = "$($_.VolumeStatus)"; protection = "$($_.ProtectionStatus)"; lock = "$($_.LockStatus)"; pct = [int]$_.EncryptionPercentage; auto = [bool]$_.AutoUnlockEnabled } })
$stop = $false; try { $stop = (Get-ItemProperty -LiteralPath 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\BitLocker' -Name PreventDeviceEncryption).PreventDeviceEncryption -eq 1 } catch { $stop = $false }
$org = $null; try { $cs = Get-CimInstance Win32_ComputerSystem; $org = [bool]$cs.PartOfDomain; if (-not $org) { $org = [bool]((& "$env:SystemRoot\\System32\\dsregcmd.exe" /status) -match 'AzureAdJoined\\s*:\\s*YES') } } catch { $org = $null }
$ac = $null; try { $b = @(Get-CimInstance Win32_Battery); if ($b.Count) { $ac = ($b[0].BatteryStatus -ne 1) } } catch { $ac = $null }
'@@R ' + (ConvertTo-Json -Compress -Depth 4 -InputObject @{ drives = $vol; stop = $stop; org = $org; ac = $ac })
`;
// Turning it off removes the keys and starts decrypting. Windows carries on with that by itself, even after a restart.
const offScript = (drive, clearAuto, prevent) => `
${clearAuto ? 'Clear-BitLockerAutoUnlock | Out-Null' : ''}
Disable-BitLocker -MountPoint '${drive}' | Out-Null
$kept = $true
${prevent ? preventLines(true) : ''}
Start-Sleep -Seconds 2
'@@R ' + (ConvertTo-Json -Compress -InputObject @{ status = "$((Get-BitLockerVolume -MountPoint '${drive}').VolumeStatus)"; stopped = $kept })
`;
function preventLines(on) {
  const k = "'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\BitLocker'";
  return on ? `try { if (-not (Test-Path ${k})) { New-Item -Path ${k} | Out-Null }; New-ItemProperty -Path ${k} -Name PreventDeviceEncryption -Value 1 -PropertyType DWord -Force | Out-Null } catch { $kept = $false }` : `if (Test-Path ${k}) { Remove-ItemProperty -Path ${k} -Name PreventDeviceEncryption -ErrorAction SilentlyContinue }`;
}
const allowScript = `${preventLines(false)}\n'@@R ' + (ConvertTo-Json -Compress -InputObject @{ ok = $true })\n`;

function view(r) {
  return { stop: !!r.stop, org: r.org == null ? null : !!r.org, ac: r.ac == null ? null : !!r.ac, drives: arr(r.drives).filter((d) => d && d.drive).map((d) => {
    const x = { drive: d.drive, system: d.type === 'OperatingSystem', auto: !!d.auto, pct: Number(d.pct) || 0 };
    if (d.lock === 'Locked') return { ...x, state: 'locked', text: 'Locked. Unlock it in File Explorer with its password or key first.' };
    if (/^Decryption/.test(d.status)) return { ...x, state: 'working', text: /Suspended|Paused/.test(d.status) ? `Decrypting is paused, ${x.pct}% left` : `Turning off, ${x.pct}% left to decrypt` };
    if (d.status === 'FullyDecrypted') return { ...x, state: 'off', text: 'Not encrypted' };
    if (/^Encryption/.test(d.status)) return { ...x, state: 'on', text: `Encrypting now, ${x.pct}% done` };
    return { ...x, state: 'on', text: d.protection === 'On' ? 'Encrypted. Needs the recovery key if Windows can\'t unlock it.' : 'Encrypted, but not locked yet. Windows usually finishes this after a Microsoft account sign-in.' };
  }) };
}
// Why a drive can't be turned off right now, or ''
function blocked(v, drive) {
  const d = v.drives.find((x) => x.drive === drive);
  if (!d) return "That drive wasn't found. Check again.";
  if (v.org !== false) return v.org ? 'This PC is managed by a work or school, so its encryption is their decision. Ask their IT team.' : "Couldn't tell whether a work or school manages this PC, so encryption was left alone. Check again, or use Windows Settings.";
  if (d.state === 'locked') return d.text;
  if (d.state === 'working') return "It's already turning off.";
  if (d.state === 'off') return "It isn't encrypted.";
  const others = v.drives.filter((x) => !x.system && x.auto && x.state !== 'off').map((x) => x.drive);
  if (d.system && others.length) return `Turn off ${others.join(', ')} first and let it finish. ${d.drive} holds the key that unlocks it.`;
  return '';
}
module.exports = { READ, offScript, allowScript, view, blocked };
