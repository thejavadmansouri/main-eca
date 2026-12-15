@echo off
setlocal
set "PYTHONUTF8=1"
uv run "%~dp0transcribe.py" %*
set "result=%errorlevel%"
pause
exit /b %result%
