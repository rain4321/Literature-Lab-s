@echo off
rem Register the logon auto-start task (no admin required).
setlocal
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-autostart.ps1"
pause
