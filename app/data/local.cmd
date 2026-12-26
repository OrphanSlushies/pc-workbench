@echo off
setlocal
title Local account setup
rem PC Workbench: lets Windows 11 setup finish with a local account instead of a Microsoft account.
rem In setup press Shift+F10, then type: local     (or D:\local, where D: is the USB stick)
set "OOBE="
reg query "HKLM\SYSTEM\Setup" /v OOBEInProgress 2>nul | find "0x1" >nul && set "OOBE=1"
reg query "HKLM\SYSTEM\Setup" /v SystemSetupInProgress 2>nul | find "0x1" >nul && set "OOBE=1"
if /i "%USERNAME%"=="defaultuser0" set "OOBE=1"
if /i "%SystemDrive%"=="X:" set "OOBE="
if not defined OOBE (
  echo.
  echo  This only works on the Windows setup screens, after the first restart,
  echo  when Windows asks for your country, Wi-Fi or Microsoft account.
  echo  Nothing was changed.
  echo.
  exit /b 1
)
reg add "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\OOBE" /v BypassNRO /t REG_DWORD /d 1 /f >nul
if errorlevel 1 (
  echo.
  echo  Windows wouldn't allow the change. Nothing was changed.
  echo.
  exit /b 1
)
rem A saved Wi-Fi network would reconnect and bring the Microsoft account screen back
netsh wlan delete profile name=* i=* >nul 2>&1
echo.
echo  Ready. UNPLUG THE NETWORK CABLE if there is one.
echo.
echo  After the restart:
echo    1. Pick the country and keyboard again.
echo    2. Don't connect to Wi-Fi. Choose "I don't have internet".
echo    3. Choose "Continue with limited setup" if it asks.
echo    4. Type a name for the local account.
echo.
echo  Press a key to restart, or close this window to stop.
pause >nul
shutdown /r /t 0
