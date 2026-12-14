@echo off
setlocal
cd /d "%~dp0"
if exist ".mcp-env\Scripts\python.exe" (
  ".mcp-env\Scripts\python.exe" -B configure_maas.py
) else (
  python -B configure_maas.py
)
pause
