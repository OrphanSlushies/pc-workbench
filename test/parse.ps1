# Checks every PowerShell script the app uses for syntax errors
$bad = 0
foreach ($f in @(Get-ChildItem /tmp/psb/*.ps1, /tmp/ps/*.ps1, "$PSScriptRoot/../build/Scripts/*.ps1", "$PSScriptRoot/../app/*.ps1")) {
  $t = $null; $e = $null
  [void][Management.Automation.Language.Parser]::ParseFile($f.FullName, [ref]$t, [ref]$e)
  if ($e) { $bad++; Write-Host "$($f.Name): $($e[0].Message)" }
}
Write-Host "Scripts with errors: $bad"
exit $bad
