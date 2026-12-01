@echo off
rem Launcher for the resident Literature Lab service.
rem Called by scheduled task "LiteratureLab" once per logon.
rem Hands over to supervise.mjs (which spawns a windowless daemon) and exits in
rem under a second. It must not stay alive, otherwise Task Scheduler keeps a
rem console window on the desktop.
rem NOTE: no output redirection here -- supervise.mjs owns the log file itself.
setlocal
cd /d "%~dp0"
if not exist ".data" mkdir ".data"

set "NODE_EXE=C:\Users\admin\.workbuddy\binaries\node\versions\22.22.2-6\node.exe"
if not exist "%NODE_EXE%" for /f "delims=" %%i in ('where node 2^>nul') do set "NODE_EXE=%%i"
if not exist "%NODE_EXE%" exit /b 127

rem Direct call (not `start /b`): the launcher must not be torn down when this
rem console closes a few hundred ms later. supervise.mjs exits by itself.
"%NODE_EXE%" "%~dp0supervise.mjs"
exit /b 0
