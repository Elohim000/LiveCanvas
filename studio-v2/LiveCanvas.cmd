@echo off
setlocal
cd /d "%~dp0"
if exist ".mcp-env\Scripts\python.exe" (
  ".mcp-env\Scripts\python.exe" -B -X utf8 desktop.py %*
) else (
  python -B -X utf8 desktop.py %*
)
if errorlevel 1 pause
