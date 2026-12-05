@echo off
chcp 936 >nul
title PokeCatch 助手守护
cd /d "%~dp0"
set "NODE=C:\Users\Echo\.workbuddy\binaries\node\versions\22.23.4-6\node.exe"
echo ========================================
echo  PokeCatch 助手守护
echo  每 20 秒检查一次：助手在不在、推图卡不卡
echo  日志：.cache\watch.log
echo ========================================
echo.
if not exist "%NODE%" (
  echo [错误] 找不到 node.exe：
  echo   %NODE%
  echo 请修改本文件里的 NODE 变量。
  echo.
  pause
  exit /b 1
)
if not exist "dist\pokecatch-assistant.user.js" (
  echo [错误] 找不到 dist\pokecatch-assistant.user.js
  echo 先在项目目录里构建一次再启动守护。
  echo.
  pause
  exit /b 1
)
echo 正在启动（关闭本窗口 = 停止守护）...
echo.
"%NODE%" ".cache\watch.mjs"
echo.
echo 守护已退出，退出码 %errorlevel%
pause
