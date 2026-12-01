@echo off
rem Stop Literature Lab: stop the scheduled task, then kill the daemon + server.
rem Only node.exe processes running THIS project's two scripts are touched, so
rem editors / MCP servers / other node apps are unaffected.
setlocal
cd /d "%~dp0"
title Literature Lab - stop

echo.
echo   Stopping Literature Lab ...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "Stop-ScheduledTask -TaskName 'LiteratureLab' -ErrorAction SilentlyContinue;" ^
  "Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'node.exe' -and ($_.CommandLine -like '*literature-lab\supervise.mjs*' -or $_.CommandLine -like '*literature-lab\server.mjs*') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"

echo.
echo   Stopped. It starts again at next logon, or double-click start.cmd now.
ping -n 4 127.0.0.1 >nul
exit /b 0
