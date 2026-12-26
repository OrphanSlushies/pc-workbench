# Win11Debloat launcher v1.1.0 (Windows PowerShell 5.1)
# Runs the current Win11Debloat when online, or the saved copy when offline.
# Win11Debloat is made by Raphire (MIT licence): https://github.com/Raphire/Win11Debloat
param([switch]$UpdateCopy, [switch]$LoadOnly)
$ProgressPreference = 'SilentlyContinue'
$CopyDir = Join-Path $PSScriptRoot 'Win11Debloat-offline'
$Address = 'https://debloat.raphi.re/'
$Api = 'https://api.github.com/repos/Raphire/Win11Debloat/releases/latest'
try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12 } catch { }

# If an earlier update was cut off halfway, put the previous copy back
if (-not (Test-Path -LiteralPath $CopyDir) -and (Test-Path -LiteralPath ($CopyDir + '.old'))) { Rename-Item -LiteralPath ($CopyDir + '.old') -NewName 'Win11Debloat-offline' -ErrorAction SilentlyContinue }

function Get-SavedVersion { $f = Join-Path $CopyDir 'VERSION.txt'; if (Test-Path -LiteralPath $f) { return ([string](Get-Content -LiteralPath $f -TotalCount 1)).Trim() }; return '' }

# The zip must match the checksum published with that release, which also catches a damaged USB drive.
function Test-SavedCopy([string]$dir) {
  $zip = Join-Path $dir 'Win11Debloat.zip'; $sums = Join-Path $dir 'SHA256SUMS'
  if (-not (Test-Path -LiteralPath $zip) -or -not (Test-Path -LiteralPath $sums)) { return $false }
  foreach ($line in (Get-Content -LiteralPath $sums)) {
    if ($line -match '^([0-9a-fA-F]{64})\s+\*?Win11Debloat\.zip\s*$') { return ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -eq $Matches[1]) }
  }
  return $false
}

# Both sites are needed online. Returns the script text, or $null. A Wi-Fi sign-in page doesn't count as online.
function Get-OnlineScript {
  try {
    $text = [string](Invoke-RestMethod -Uri $Address -TimeoutSec 12 -ErrorAction Stop)
    if ($text -notmatch 'Raphire/Win11Debloat') { return $null }
    $rel = Invoke-RestMethod -Uri $Api -TimeoutSec 12 -ErrorAction Stop
    if (-not $rel.tag_name) { return $null }
    return $text
  } catch { return $null }
}

function Start-Child([string]$file) {
  $ps = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
  # Waits for this process only. Win11Debloat restarts Explorer, and waiting for that too would never end.
  $p = Start-Process -FilePath $ps -ArgumentList ('-NoProfile -ExecutionPolicy Bypass -File "{0}"' -f $file) -NoNewWindow -PassThru -ErrorAction Stop
  $null = $p.Handle
  $p.WaitForExit()
  return $p.ExitCode
}
function New-WorkDir { $d = Join-Path ([IO.Path]::GetTempPath()) ('Win11Debloat-' + [guid]::NewGuid().ToString('N').Substring(0, 8)); New-Item -ItemType Directory -Path $d -Force | Out-Null; return $d }
function Remove-WorkDir($d) { if ($d -and (Split-Path $d -Leaf) -match '^Win11Debloat-[0-9a-f]{8}$') { Remove-Item -LiteralPath $d -Recurse -Force -ErrorAction SilentlyContinue } }

function Invoke-Online([string]$text) {
  $d = New-WorkDir
  try { $f = Join-Path $d 'Get.ps1'; Set-Content -LiteralPath $f -Value $text -Encoding UTF8; return (Start-Child $f) } finally { Remove-WorkDir $d }
}
function Invoke-Offline {
  if (-not (Test-SavedCopy $CopyDir)) { Write-Host 'The offline copy is missing or damaged, so it was not run. Nothing was changed.' -ForegroundColor Red; return 1 }
  $d = New-WorkDir
  try {
    Expand-Archive -LiteralPath (Join-Path $CopyDir 'Win11Debloat.zip') -DestinationPath $d -Force -ErrorAction Stop
    $main = @(Get-ChildItem -LiteralPath $d -Recurse -File -Filter 'Win11Debloat.ps1')
    if ($main.Count -ne 1) { Write-Host 'The offline copy is incomplete, so it was not run.' -ForegroundColor Red; return 1 }
    return (Start-Child $main[0].FullName)
  } catch { Write-Host "Could not start the offline copy: $($_.Exception.Message)" -ForegroundColor Red; return 1 } finally { Remove-WorkDir $d }
}

function Update-SavedCopy {
  $new = $CopyDir + '.new'; $old = $CopyDir + '.old'
  try {
    $rel = Invoke-RestMethod -Uri $Api -TimeoutSec 20 -ErrorAction Stop
    if ((Test-SavedCopy $CopyDir) -and (Get-SavedVersion) -eq $rel.tag_name) { Write-Host "Already the newest version ($($rel.tag_name))."; return 0 }
    foreach ($x in $new, $old) { if (Test-Path -LiteralPath $x) { Remove-Item -LiteralPath $x -Recurse -Force -ErrorAction Stop } }
    New-Item -ItemType Directory -Path $new -Force | Out-Null
    foreach ($n in 'Win11Debloat.zip', 'SHA256SUMS') {
      $a = @($rel.assets | Where-Object { $_.name -ceq $n })[0]
      if (-not $a) { throw "The new release has no $n." }
      Invoke-WebRequest -Uri $a.browser_download_url -OutFile (Join-Path $new $n) -UseBasicParsing -TimeoutSec 120 -ErrorAction Stop
    }
    if (-not (Test-SavedCopy $new)) { throw 'The download did not match its checksum.' }
    Set-Content -LiteralPath (Join-Path $new 'VERSION.txt') -Value ([string]$rel.tag_name) -Encoding ASCII
    $lic = Join-Path $CopyDir 'LICENSE.txt'; if (Test-Path -LiteralPath $lic) { Copy-Item -LiteralPath $lic -Destination $new }
    if (Test-Path -LiteralPath $CopyDir) { Rename-Item -LiteralPath $CopyDir -NewName (Split-Path $old -Leaf) -ErrorAction Stop }
    try { Rename-Item -LiteralPath $new -NewName (Split-Path $CopyDir -Leaf) -ErrorAction Stop } catch { if (Test-Path -LiteralPath $old) { Rename-Item -LiteralPath $old -NewName (Split-Path $CopyDir -Leaf) }; throw }
    if (Test-Path -LiteralPath $old) { Remove-Item -LiteralPath $old -Recurse -Force -ErrorAction SilentlyContinue }
    Write-Host "Offline copy updated to $($rel.tag_name)."; return 0
  } catch {
    if (Test-Path -LiteralPath $new) { Remove-Item -LiteralPath $new -Recurse -Force -ErrorAction SilentlyContinue }
    Write-Host "Not updated, so the earlier copy was kept. $($_.Exception.Message)"; return 1
  }
}

function Confirm-It($q) { return ((Read-Host "$q (Y/N)").Trim() -match '^(y|yes)$') }
function New-RestorePointIt {
  Write-Host "`nCreating a restore point. This can take a few minutes..."
  try {
    Enable-ComputerRestore -Drive ($env:SystemDrive + '\') -ErrorAction Stop
    Checkpoint-Computer -Description 'Before Win11Debloat' -RestorePointType MODIFY_SETTINGS -ErrorAction Stop -WarningAction Stop
    Write-Host 'Restore point created.' -ForegroundColor Green; return $true
  } catch { Write-Host "No new restore point: $($_.Exception.Message)" -ForegroundColor Yellow; Write-Host 'Windows allows one every 24 hours, so this is fine if you already made one today.'; return $false }
}

function Start-Launcher {
  Write-Host "Win11Debloat launcher v1.1.0`n" -ForegroundColor Cyan
  Write-Host 'You choose what to remove in the Win11Debloat window.'
  if (-not (Confirm-It 'Continue')) { return }
  if (-not (New-RestorePointIt) -and -not (Confirm-It 'Continue without a new one')) { return }
  Write-Host "`nChecking for internet..."
  $text = Get-OnlineScript; $ver = Get-SavedVersion
  if ($text) {
    Write-Host 'Online. Opening the current version...'
    $code = Invoke-Online $text
    if ($code -eq 0) { Write-Host "`nFinished. Restart the PC." -ForegroundColor Green; return }
    Write-Host "`nThe online version closed early (code $code)." -ForegroundColor Yellow
    if (-not (Confirm-It "If it never opened, run the offline copy ($ver) instead")) { return }
  } else {
    Write-Host "Can't reach the Win11Debloat download." -ForegroundColor Yellow
    if (-not (Confirm-It "Run the offline copy instead (version $ver)")) { return }
  }
  $code = Invoke-Offline
  if ($code -eq 0) { Write-Host "`nFinished. Restart the PC." -ForegroundColor Green } else { Write-Host "`nIt closed early (code $code). Check the messages above." -ForegroundColor Yellow }
}

if ($LoadOnly) { return }
if ($UpdateCopy) { exit (Update-SavedCopy) }
Start-Launcher
