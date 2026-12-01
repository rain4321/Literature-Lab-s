@echo off
rem Start Literature Lab from the current user session (no admin needed).
rem supervise.mjs is idempotent: when the service already answers /api/health it
rem simply exits, so double-clicking this twice is harmless.
setlocal
cd /d "%~dp0"
title Literature Lab - start

set "NODE_EXE=C:\Users\admin\.workbuddy\binaries\node\versions\22.22.2-6\node.exe"
if not exist "%NODE_EXE%" for /f "delims=" %%i in ('where node 2^>nul') do set "NODE_EXE=%%i"
if not exist "%NODE_EXE%" (
  echo.
  echo   [ERROR] node.exe not found. Install Node.js 18+ first.
  pause
  exit /b 1
)

echo.
echo   Starting Literature Lab ...
"%NODE_EXE%" "%~dp0supervise.mjs"
call :wait
if errorlevel 1 (
  echo.
  echo   [ERROR] Service did not respond within 30 seconds.
  echo           See .data\server.log for details.
  pause
  exit /b 1
)

echo.
echo   Ready:  http://127.0.0.1:8787
echo   Log:    .data\server.log
echo   Stop:   double-click stop.cmd
echo.
rem `start.cmd nobrowser` = 只起服务不开浏览器（自动化/排查时用）
if /i "%~1"=="nobrowser" exit /b 0
start "" "http://127.0.0.1:8787/"
exit /b 0

:wait
for /l %%i in (1,1,15) do (
  curl -s -f -m 2 -o nul "http://127.0.0.1:8787/api/health" >nul 2>&1
  if not errorlevel 1 exit /b 0
  ping -n 2 127.0.0.1 >nul
)
exit /b 1
