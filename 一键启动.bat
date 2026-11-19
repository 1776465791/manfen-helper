@echo off
cd /d "%~dp0"
title 满分助手 - 一键启动

echo ============================================================
echo  满分助手 2.2.4  ^|  超星学习通 + AI 自动答题
echo ============================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo [x] 没找到 Node.js。
    echo     请先安装 Node.js LTS： https://nodejs.org/zh-cn
    echo     装完重新双击本文件即可。
    pause
    exit /b 1
)

if not exist "vendor\bootstrap.js" (
    echo [1/2] 首次运行，构建注入包...
    python build_bootstrap.py
    if errorlevel 1 (
        echo [x] 构建失败：需要 Python 3。
        pause
        exit /b 1
    )
)

if not exist "node_modules\playwright-core" (
    echo [1/2] 安装启动依赖...
    call npm i playwright-core --no-audit --no-fund
    if errorlevel 1 goto :err
)

if exist "创建桌面快捷方式.vbs" (
    if not exist "%USERPROFILE%\Desktop\满分助手刷课.lnk" (
        cscript //nologo "创建桌面快捷方式.vbs" >nul 2>nul
        echo [提示] 已在桌面创建「满分助手刷课」快捷方式，以后可直接双击它。
        echo.
    )
)

echo [2/2] 启动 Chrome 并注入脚本...
echo.
node launcher.mjs %*
echo.
echo 浏览器已关闭，程序退出。
exit /b 0

:err
echo [x] 依赖安装失败，检查网络后重试，或找我拿离线包。
pause
exit /b 1