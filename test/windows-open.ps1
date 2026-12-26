# Opens the packaged app the way a person would: once with full rights, once without, so it has to ask.
param([string]$Dir)
$exe = Join-Path $Dir 'PC Workbench.exe'; $bad = 0
function Report($name, $ok, $info) { Write-Host "$(if ($ok) { 'PASS' } else { 'FAIL' })  $name  $info"; if (-not $ok) { $script:bad++ } }
function Procs { @(Get-CimInstance Win32_Process -Filter "Name='PC Workbench.exe'") }
function Stop-App { Get-Process 'PC Workbench' -ErrorAction SilentlyContinue | Stop-Process -Force; Start-Sleep 2 }
function Page { try { (Invoke-RestMethod http://127.0.0.1:9333/json -TimeoutSec 5) | Where-Object type -eq page | Select-Object -First 1 } catch { $null } }
Start-Process $exe -ArgumentList '--remote-debugging-port=9333'; Start-Sleep 12
$p = Page; Report 'opens with full rights, sandbox on' ($p -and $p.url -like '*index.html') "$($p.title), $((Procs).Count) processes, sandboxed: $(@(Procs | Where-Object { $_.CommandLine -like '*--type=renderer*' -and $_.CommandLine -notlike '*no-sandbox*' }).Count)"
Stop-App
Write-Host "UAC setting for administrators: $((Get-ItemProperty HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System).ConsentPromptBehaviorAdmin)"
# a second account in the Administrators group: like most home PCs, it starts apps without full rights
$pw = 'Wb-' + [guid]::NewGuid().ToString('N').Substring(0, 16) + '!'; $sec = ConvertTo-SecureString $pw -AsPlainText -Force
New-LocalUser bob -Password $sec | Out-Null; Add-LocalGroupMember Administrators bob
$cred = [pscredential]::new("$env:COMPUTERNAME\bob", $sec)
Start-Process cmd.exe -Credential $cred -WorkingDirectory C:\ -ArgumentList '/c whoami /groups > C:\wb\bob.txt'; Start-Sleep 4; Write-Host "window: bob starts at: $((Select-String 'S-1-16-\d+' C:\wb\bob.txt).Matches.Value)"
Start-Process $exe -Credential $cred -WorkingDirectory $Dir; Start-Sleep 25
$main = Procs | Where-Object { $_.CommandLine -notlike '*--type=*' }
Report 'without rights, it asks Windows and reopens with them' (@($main | Where-Object { $_.CommandLine -like '*--elevated*' }).Count -eq 1 -and @($main).Count -eq 1) "$(($main | ForEach-Object CommandLine) -join ' ; ') ($((Procs).Count) processes)"
Get-Process | Where-Object MainWindowTitle | ForEach-Object { Write-Host "window: $($_.ProcessName): $($_.MainWindowTitle)" }
Stop-App; exit $bad
