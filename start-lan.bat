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
echo   局域网预览（同一 Wi-Fi / 热点下的其他设备可以访问）
echo.
echo   本机 IPv4 地址：
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /c:"IPv4"') do echo      http://%%a:%PORT%/
echo.
echo   如果其他设备打不开，多半是 Windows 防火墙拦了：
echo   第一次运行时弹窗请勾选「专用网络」并允许；
echo   或者用管理员 PowerShell 执行：
echo     New-NetFirewallRule -DisplayName "Local preview %PORT%" -Direction Inbound -Protocol TCP -LocalPort %PORT% -Action Allow -Profile Private
echo.
echo   按 Ctrl+C 结束
echo.

%PY% -m http.server %PORT% --bind 0.0.0.0
