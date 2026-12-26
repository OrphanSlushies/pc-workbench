@echo off
setlocal
title Win11Debloat launcher v1.1.0
set "SELF=%~f0"
set "PS=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
if not exist "%~dp0Win11Debloat-Launcher.ps1" (
  echo Extract the whole zip first. Win11Debloat-Launcher.ps1 must be in the same folder.
  pause
  exit /b 1
)
"%SystemRoot%\System32\fltmc.exe" >nul 2>&1
if not errorlevel 1 goto admin
echo Asking for administrator permission. Choose Yes.
"%PS%" -NoProfile -Command "Start-Process -FilePath $env:SELF -Verb RunAs"
if errorlevel 1 (
  echo Permission was not given. Nothing was changed.
  pause
)
exit /b
:admin
"%PS%" -NoProfile -ExecutionPolicy Bypass -File "%~dp0Win11Debloat-Launcher.ps1"
echo.
pause
