# PC Workbench updater. PC Workbench starts this when you click "Install update", then closes.
# It waits for the app to close, copies the new files in, and starts the app again.
param(
    [Parameter(Mandatory)] [string]$Zip,      # pc-workbench-update-vX.Y.Z.zip or PC-Workbench-vX.Y.Z.zip
    [Parameter(Mandatory)] [string]$AppDir,   # folder that holds "PC Workbench.exe"
    [int]$WaitPid = 0,
    [string]$Nonce = ''
)
$ErrorActionPreference = 'Stop'
$log = Join-Path $env:TEMP 'pc-workbench-update.log'
function Log($m) { Add-Content -Path $log -Value ("{0:u}  {1}" -f (Get-Date), $m) }
$exe = Join-Path $AppDir 'PC Workbench.exe'
Log "Started $Nonce"
try {
    Log "Update from $Zip into $AppDir"
    if ($WaitPid -gt 0) { try { Wait-Process -Id $WaitPid -Timeout 60 -ErrorAction SilentlyContinue } catch {} }
    Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe } | ForEach-Object { try { $_.Kill() } catch {} }
    Start-Sleep -Milliseconds 800

    $tmp = Join-Path $env:TEMP ('pcwb-update-' + [guid]::NewGuid().ToString('N'))
    Expand-Archive -Path $Zip -DestinationPath $tmp -Force

    # a saved Win11Debloat copy on this drive may be newer than the one in the update, so keep it
    $keep = ''
    if (Test-Path -LiteralPath (Join-Path $AppDir 'Scripts\Win11Debloat-offline\Win11Debloat.zip')) { $keep = ' /XD Win11Debloat-offline' }

    $full = Get-ChildItem -Path $tmp -Recurse -Filter 'PC Workbench.exe' -File | Select-Object -First 1
    if ($full) {
        # full package (new Electron too): copy the whole app folder over
        $src = $full.DirectoryName
        Log "Full package from $src"
        $r = Start-Process robocopy.exe -ArgumentList "`"$src`" `"$AppDir`" /E /R:3 /W:1 /NFL /NDL /NJH /NJS$keep" -Wait -PassThru -WindowStyle Hidden
        if ($r.ExitCode -ge 8) { throw "robocopy failed ($($r.ExitCode))" }
    } else {
        # app-only update: replace resources\app.asar
        $asar = Get-ChildItem -Path $tmp -Recurse -Filter 'app.asar' -File | Select-Object -First 1
        if (-not $asar) { throw 'The update zip has no app.asar in it.' }
        $dest = Join-Path $AppDir 'resources\app.asar'
        $ok = $false
        for ($i = 0; $i -lt 20 -and -not $ok; $i++) {
            try { Copy-Item -LiteralPath $asar.FullName -Destination $dest -Force; $ok = $true } catch { Start-Sleep -Milliseconds 500 }
        }
        if (-not $ok) { throw 'Could not replace app.asar (the app may still be open).' }
        Log 'Replaced app.asar'
        $scr = Join-Path (Split-Path $asar.DirectoryName -Parent) 'Scripts'
        if (Test-Path -LiteralPath $scr) {
            $r = Start-Process robocopy.exe -ArgumentList "`"$scr`" `"$(Join-Path $AppDir 'Scripts')`" /E /R:3 /W:1 /NFL /NDL /NJH /NJS$keep" -Wait -PassThru -WindowStyle Hidden
            if ($r.ExitCode -ge 8) { throw "Could not update the Scripts folder ($($r.ExitCode))" }
        }
    }
    Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
    Log 'Done, starting the app'
} catch {
    Log "FAILED: $($_.Exception.Message)"
    Add-Type -AssemblyName PresentationFramework
    [void][System.Windows.MessageBox]::Show("The update didn't install:`n$($_.Exception.Message)`n`nDetails: $log", 'PC Workbench update')
}
Start-Process -FilePath $exe
