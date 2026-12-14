@echo off
setlocal
cd /d "%~dp0"
if not exist ".mcp-env\Scripts\python.exe" (
  py -3.12 -m venv .mcp-env
  if errorlevel 1 python -m venv .mcp-env
  if errorlevel 1 goto fail
)
".mcp-env\Scripts\python.exe" -m pip install -r requirements-app.txt
if errorlevel 1 goto fail
".mcp-env\Scripts\python.exe" -B -X utf8 livecanvas_mcp.py --configure
if errorlevel 1 goto fail
echo Import .mcp.json into AStudio and enable livecanvas.
pause
exit /b 0
:fail
echo Setup failed. Check Python 3.12 and network access.
pause
exit /b 1
