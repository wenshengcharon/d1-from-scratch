@echo off
chcp 65001 >nul
cd /d "%~dp0"

set PORT=8842

where python >nul 2>nul
if %errorlevel%==0 (
  set "PY=python"
) else (
  set "PY=py"
)

echo.
echo   从零实现，再让它活起来
echo   本地预览: http://127.0.0.1:%PORT%/
echo   按 Ctrl+C 结束
echo.

start "" "http://127.0.0.1:%PORT%/"
%PY% -m http.server %PORT% --bind 127.0.0.1
