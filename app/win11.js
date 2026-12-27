// PC Workbench — can this PC move to Windows 11, and does it have the Secure Boot certificates that replace the ones that ran out in 2026?
// The processor rules are the ones in Microsoft's own readiness script (aka.ms/HWReadinessScript).
const FREE_UNTIL = Date.UTC(2027, 9, 13); // Windows 10's extra security updates for home PCs run through October 12, 2027

/* Two parts of the health check. They only read. */
const READ = `
Read-Part 'Processor type' { $p = Get-CimInstance Win32_Processor | Select-Object -First 1; @{ maker = [string]$p.Manufacturer; id = [string]$p.Caption; cores = [int]$p.NumberOfCores; bits = [int]$p.DataWidth; arch = [int]$p.Architecture; platform = (Get-ItemProperty 'HKLM:\\HARDWARE\\DESCRIPTION\\System\\CentralProcessor\\0').'Platform Specific Field 1' } }
Read-Part 'Security chip' { [string](Get-CimInstance -Namespace root/cimv2/Security/MicrosoftTpm -ClassName Win32_Tpm | Select-Object -First 1).SpecVersion }
Read-Part 'Secure Boot' {
  $c = 'HKLM:\\SYSTEM\\CurrentControlSet\\Control'; $f = (Get-ItemProperty $c).PEFirmwareType; $o = @{ uefi = $null; on = $false }
  # some PCs don't have that value; a GPT system partition means the same as UEFI startup
  if ($f) { $o.uefi = $f -eq 2 } else { $d = @(Get-CimInstance Win32_DiskPartition | Where-Object { $_.BootPartition -or $_.Type -eq 'GPT: System' }); if ($d.Count) { $o.uefi = [bool]($d | Where-Object { $_.Type -like 'GPT*' }) } }
  $s = Get-ItemProperty ($c + '\\SecureBoot\\State') -ErrorAction SilentlyContinue; if ($s) { $o.on = ($s.UEFISecureBootEnabled -eq 1) }
  $v = Get-ItemProperty ($c + '\\SecureBoot\\Servicing') -ErrorAction SilentlyContinue; if ($v) { $o.status = [string]$v.UEFICA2023Status; $o.error = ($v.UEFICA2023Error -and $v.UEFICA2023Error -ne 0) }
  if ($o.on) { try { $o.cert = [Text.Encoding]::ASCII.GetString((Get-SecureBootUEFI -Name db).bytes) -match 'Windows UEFI CA 2023' } catch { } }
  $o
}`;

// true: on Microsoft's side of the line. false: too old. null: can't tell, so nothing is claimed.
function cpuOk(p) {
  const m = String((p && p.id) || '').match(/Family (\d+) Model (\d+) Stepping (\d+)/i); if (!m || p.arch !== 9) return null;
  const [fam, model, step] = m.slice(1).map(Number);
  if (p.cores && p.cores < 2) return false;
  if (/AMD/i.test(p.maker)) return !(fam < 23 || (fam === 23 && (model === 1 || model === 17)));
  if (!/Intel/i.test(p.maker)) return null;
  if (fam < 6 || (model <= 95 && !(fam === 6 && model === 85))) return false;
  // the same model number covers 7th Gen chips, which aren't supported, and a few that are
  if (fam === 6 && (model === 142 || model === 158) && step === 9) return p.platform == null ? null : Number(p.platform) === (model === 142 ? 16 : 8);
  return true;
}

// Only for a PC still on Windows 10 or older. state: ready, setup (something to switch on), no, unknown
function upgrade(h) {
  const w = h.Windows; if (!w || !w.build || w.build >= 22000) return null;
  const cpu = cpuOk(h['Processor type']), tpm = h['Security chip'], sb = h['Secure Boot'], mem = h.Computer && h.Computer.mem, C = [].concat(h['Free space'] || []).find((v) => v.id === 'C:');
  // i7-7820HQ is supported in two PCs only
  const special = /i7-7820HQ/i.test(h.Processor || '') && /surface studio 2|precision 5520/i.test((h.Computer && h.Computer.model) || '');
  const no = [], fix = [];
  if (cpu === false && !special) no.push('the processor is too old');
  if (C && C.size > 0 && C.size < 60e9) no.push('the drive is smaller than 64 GB');
  if (mem && mem < 3.5 * 1073741824) fix.push('at least 4 GB of memory');
  if (typeof tpm === 'string' && !/^2\./.test(tpm)) fix.push(/^1\./.test(tpm) ? 'TPM 2.0 (this PC reports version 1.2, which some BIOS updates change)' : 'TPM 2.0, which is often just turned off in BIOS (Intel PTT or AMD fTPM)');
  if (sb && sb.uefi === false) fix.push('UEFI startup instead of the older BIOS mode');
  if (no.length) return { state: 'no', why: no, fix };
  if (fix.length) return { state: 'setup', why: [], fix };
  return { state: (cpu || special) && typeof tpm === 'string' && sb ? 'ready' : 'unknown', why: [], fix };
}
function upgradeText(h, now = Date.now()) {
  const u = upgrade(h); if (!u) return '';
  const extra = now >= FREE_UNTIL ? 'It no longer gets security updates.' : h.Windows.build >= 19045 ? "Until then, make sure it's enrolled for the extra security updates, which run through October 12, 2027 (Settings > Windows Update)." : 'It needs Windows 10 version 22H2 before it can get the extra security updates, which run through October 12, 2027.';
  if (h.Windows.build < 10240) return 'This version of Windows is too old to get security updates. Back up the files and plan a new Windows install or a new PC.';
  if (u.state === 'ready') return `This PC is on Windows 10 and can move to Windows 11. Back up, then look for the upgrade in Windows Update. ${extra}`;
  if (u.state === 'setup') return `This PC is on Windows 10. Windows 11 also needs ${u.fix.join(', and ')}. ${extra}`;
  if (u.state === 'no') return `This PC is on Windows 10 and can't move to Windows 11, because ${u.why.join(' and ')}. ${now >= FREE_UNTIL ? extra : `${extra.replace(/^Until then, m/, 'M')} After that, plan a new PC.`}`;
  return `This PC is on Windows 10. I couldn't check everything Windows 11 needs, so use Microsoft's PC Health Check app. ${extra}`;
}

// state: off, new, waiting, stuck, old. null when Secure Boot couldn't be read, or when it's on but nothing says which certificates it has.
function secureBoot(h) {
  const s = h['Secure Boot']; if (!s || typeof s.on !== 'boolean') return null;
  if (!s.on) return { state: 'off', uefi: s.uefi };
  if (s.cert === true || /^updated$/i.test(s.status || '')) return { state: 'new' };
  if (s.error) return { state: 'stuck' };
  if (/^inprogress$/i.test(s.status || '')) return { state: 'waiting' };
  return s.cert === false || /^notstarted$/i.test(s.status || '') ? { state: 'old' } : null;
}
const WHY = "The old ones ran out in 2026. The PC still starts, but can't get new startup security fixes.";
function secureText(h) {
  const s = secureBoot(h); if (!s) return '';
  if (s.state === 'old') return `Secure Boot doesn't have its new certificates yet. ${WHY} Install Windows updates and restart, then look for a BIOS update from the PC's maker.`;
  if (s.state === 'waiting') return 'Windows is partway through replacing the Secure Boot certificates. Restart, then check again tomorrow.';
  if (s.state === 'stuck') return `Windows couldn't replace the Secure Boot certificates. ${WHY} Save the BitLocker key, then install the newest BIOS from the PC's maker.`;
  return '';
}
const rows = (h) => {
  const u = upgrade(h), s = secureBoot(h);
  return [['Secure Boot', s ? { off: s.uefi === false ? 'Not available. Windows starts in the older BIOS mode' : 'Off', new: 'On, with the new certificates', waiting: 'On. New certificates are being installed', stuck: "On. The new certificates didn't install", old: 'On, with the certificates that ran out in 2026' }[s.state] : h['Secure Boot'] && h['Secure Boot'].on ? 'On' : ''],
    ...(u ? [['Windows 11', { ready: 'This PC can run it', setup: `Needs ${u.fix.join(', and ')}`, no: `Not supported: ${u.why.join(' and ')}`, unknown: "Couldn't check everything" }[u.state]]] : [])];
};
module.exports = { READ, cpuOk, upgrade, upgradeText, secureBoot, secureText, rows };
