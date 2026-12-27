# PC Workbench updater. PC Workbench starts this when it installs an update or goes back a version, then closes.
# It waits for the app to close, keeps the files it's about to replace, copies the new ones in and starts the app.
# If the new version doesn't report that it opened, the kept files are put back.
param(
    [string]$Zip = '',                        # pc-workbench-update-vX.Y.Z.zip or PC-Workbench-vX.Y.Z.zip
    [Parameter(Mandatory)] [string]$AppDir,   # folder that holds "PC Workbench.exe"
    [int]$WaitPid = 0,
    [string]$Nonce = '',
    [string]$From = '',                       # the version that is running now
    [string]$Version = '',                    # the version in the zip
    [bool]$Back = $false                      # put the kept version back instead
)
$ErrorActionPreference = 'Stop'
$log = Join-Path $env:TEMP 'pc-workbench-update.log'
# The app reads this file while it waits. Add-Content can fail when something else has the file open, and that would stop the update.
function Log($m) {
    $line = [Text.Encoding]::UTF8.GetBytes(("{0:u}  {1}`r`n" -f (Get-Date), $m))
    for ($i = 0; $i -lt 20; $i++) {
        try { $s = [IO.File]::Open($log, 'Append', 'Write', 'ReadWrite'); try { $s.Write($line, 0, $line.Length) } finally { $s.Close() }; return } catch { Start-Sleep -Milliseconds 100 }
    }
}
$exe = Join-Path $AppDir 'PC Workbench.exe'
$data = Join-Path $AppDir 'Data'
$prev = Join-Path $data 'Previous'
$opening = Join-Path $data 'opening.txt'      # the app deletes this once its window works
$undo = Join-Path $AppDir 'Go back to the last version.cmd'
function Get-App { @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe }) }
function Stop-App { Get-App | ForEach-Object { try { $_.Kill() } catch {} }; Start-Sleep -Milliseconds 1500 }
function Copy-Tree($src, $more) {
    $r = Start-Process robocopy.exe -ArgumentList "`"$src\.`" `"$($AppDir.TrimEnd('\'))\.`" /E /R:10 /W:1 /NFL /NDL /NJH /NJS $more" -Wait -PassThru -WindowStyle Hidden
    if ($r.ExitCode -ge 8) { throw "Could not copy the files. The app may still be open, or the drive is full ($($r.ExitCode))." }
}
function Save-Previous($src) {
    $new = "$prev.new"
    if (Test-Path -LiteralPath $new) { Remove-Item -LiteralPath $new -Recurse -Force }
    foreach ($f in [IO.Directory]::GetFiles($src, '*', 'AllDirectories')) {
        $rel = $f.Substring($src.Length).TrimStart('\')
        $old = Join-Path $AppDir $rel
        if ($rel -like '*Win11Debloat-offline\*' -or -not [IO.File]::Exists($old)) { continue }
        $to = Join-Path $new $rel
        [void][IO.Directory]::CreateDirectory((Split-Path $to -Parent))
        [IO.File]::Copy($old, $to, $true)
    }
    [IO.File]::WriteAllText((Join-Path $new 'version.txt'), $From)
    if (Test-Path -LiteralPath $prev) { Remove-Item -LiteralPath $prev -Recurse -Force }
    [IO.Directory]::Move($new, $prev)
    # for a PC where the app won't open at all, so its own button can't be used
    [IO.File]::WriteAllText($undo, (@('@echo off', 'title PC Workbench', "echo This puts PC Workbench $From back in place of $Version.", 'echo Close PC Workbench first.', 'pause',
        'robocopy "%~dp0Data\Previous" "%~dp0." /E /IS /IT /XF version.txt /R:3 /W:1 /NFL /NDL /NJH /NJS >nul',
        'if errorlevel 8 goto bad', ">""%~dp0Data\went-back.txt"" echo $Version chosen", 'echo Done. Open PC Workbench again.', 'pause', 'exit /b 0',
        ':bad', 'echo That did not work. Close PC Workbench and try again.', 'pause', 'exit /b 1') -join "`r`n") + "`r`n")
    Log "Kept $From"
}
function Restore-Previous($why, $left) {
    if (-not (Test-Path -LiteralPath (Join-Path $prev 'version.txt'))) { throw 'There is no earlier version to go back to.' }
    Copy-Tree $prev '/IS /IT /XF version.txt'
    [IO.File]::WriteAllText((Join-Path $data 'went-back.txt'), "$left $why")
    Log "Put the earlier version back ($why)"
}
$tmp = Join-Path $env:TEMP ('pcwb-update-' + [guid]::NewGuid().ToString('N'))
$kept = $false; $watch = $false
Log "Started $Nonce"
try {
    if ($WaitPid -gt 0) { try { Wait-Process -Id $WaitPid -Timeout 60 -ErrorAction SilentlyContinue } catch {} }
    Stop-App
    if ($Back) {
        Restore-Previous 'chosen' $From
    } else {
        Log "Update from $Zip into $AppDir"
        Expand-Archive -LiteralPath $Zip -DestinationPath $tmp -Force
        # the full package has the exe in it. The small one has only resources\app.asar and Scripts.
        $main = [IO.Directory]::GetFiles($tmp, 'PC Workbench.exe', 'AllDirectories') | Select-Object -First 1
        if ($main) { $src = Split-Path $main -Parent } else { $src = $tmp }
        if (-not [IO.File]::Exists((Join-Path $src 'resources\app.asar'))) { throw 'The update zip has no app.asar in it.' }
        [void][IO.Directory]::CreateDirectory($data)
        Save-Previous $src
        $kept = $true
        # a saved Win11Debloat copy on this drive may be newer than the one in the update, so keep it
        $skip = '/XF CHANGES.txt'
        if (Test-Path -LiteralPath (Join-Path $AppDir 'Scripts\Win11Debloat-offline\Win11Debloat.zip')) { $skip += ' /XD Win11Debloat-offline' }
        Copy-Tree $src $skip
        [IO.File]::WriteAllText($opening, $Version)
        $watch = $true
    }
    Log 'Done, starting the app'
} catch {
    $err = $_.Exception.Message
    Log "FAILED: $err"
    if ($kept) { try { Restore-Previous 'failed' $Version } catch { Log "Could not put it back: $($_.Exception.Message)" } }
    Add-Type -AssemblyName PresentationFramework
    [void][System.Windows.MessageBox]::Show("The update didn't install:`n$err`n`nDetails: $log", 'PC Workbench update')
}
Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
Start-Process -FilePath $exe
if ($watch) {
    # up to 3 minutes for a slow PC, or 20 seconds with the app not running at all
    $all = [Diagnostics.Stopwatch]::StartNew(); $gone = [Diagnostics.Stopwatch]::StartNew()
    while ($all.Elapsed.TotalSeconds -lt 180 -and $gone.Elapsed.TotalSeconds -lt 20 -and (Test-Path -LiteralPath $opening)) {
        Start-Sleep -Seconds 1
        if (Get-App) { $gone.Restart() }
    }
    if (Test-Path -LiteralPath $opening) {
        Log "$Version did not open"
        try {
            Stop-App
            Restore-Previous 'failed' $Version
        } catch { Log "Could not put it back: $($_.Exception.Message)" }
        Remove-Item -LiteralPath $opening -Force -ErrorAction SilentlyContinue
        Start-Process -FilePath $exe
    } else { Log "$Version opened" }
}
