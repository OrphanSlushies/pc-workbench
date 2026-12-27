# Makes a second person on a throwaway PC, with Documents moved out of the usual place. Only for GitHub's runner.
if (-not $env:GITHUB_ACTIONS) { throw 'This adds a user account, so it only runs on GitHub.' }
$pw = 'Wb-' + [guid]::NewGuid().ToString('N').Substring(0, 16) + '!'; $sec = ConvertTo-SecureString $pw -AsPlainText -Force
New-LocalUser ann -Password $sec | Out-Null; Add-LocalGroupMember Users ann
New-Item -ItemType Directory -Force C:\wbt, 'C:\ann docs', C:\Books | Out-Null; & icacls.exe 'C:\ann docs' /grant 'ann:(OI)(CI)F' | Out-Null; & icacls.exe C:\wbt /grant 'ann:(OI)(CI)F' | Out-Null
Set-Content C:\Books\book.txt 'numbers'
$sec | ConvertFrom-SecureString | Set-Content C:\wbt\pw.txt
Set-Content C:\wbt\setup.cmd @'
set USERPROFILE=C:\Users\ann
reg add "HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders" /v Personal /t REG_EXPAND_SZ /d "C:\ann docs" /f
mkdir "%USERPROFILE%\Desktop" "%USERPROFILE%\Pictures\Trip" "%USERPROFILE%\Projects" "C:\ann docs\Taxes"
echo desk> "%USERPROFILE%\Desktop\a.txt"
echo photo> "%USERPROFILE%\Pictures\Trip\p1.jpg"
echo photo2> "%USERPROFILE%\Pictures\Trip\p2.jpg"
echo code> "%USERPROFILE%\Projects\x.txt"
echo tax> "C:\ann docs\Taxes\2025.txt"
echo done> C:\wbt\ready.txt
'@
$cred = [pscredential]::new("$env:COMPUTERNAME\ann", $sec)
Start-Process cmd.exe -Credential $cred -LoadUserProfile -WorkingDirectory C:\wbt -ArgumentList '/c C:\wbt\setup.cmd > C:\wbt\setup.log 2>&1' -Wait
# Windows' own web sign-in account, for real, and a folder left from an account that's gone
New-LocalUser WsiAccount -Password $sec | Out-Null
Start-Process cmd.exe -Credential ([pscredential]::new("$env:COMPUTERNAME\WsiAccount", $sec)) -LoadUserProfile -WorkingDirectory C:\ -ArgumentList '/c exit' -Wait
if (-not (Test-Path C:\Users\WsiAccount)) { throw 'WsiAccount was not set up' }
New-Item -ItemType Directory -Force 'C:\Users\Old Bob\Documents' | Out-Null
Get-Content C:\wbt\setup.log; Start-Sleep 5
Set-Content -LiteralPath "C:\ann docs\r$([char]0xE9)sum$([char]0xE9).txt" 'name with accents'
if (-not (Test-Path C:\wbt\ready.txt)) { throw 'the second person was not set up' }
