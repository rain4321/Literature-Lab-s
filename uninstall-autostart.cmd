@echo off
rem Remove the logon auto-start task and stop the service.
setlocal
cd /d "%~dp0"
title Literature Lab - remove autostart
echo.
echo   This removes the logon autostart task "LiteratureLab" and stops the service.
echo   Your analysis records in the browser are NOT affected.
echo.
pause
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0uninstall-autostart.ps1"
echo.
ping -n 4 127.0.0.1 >nul
exit /b 0
