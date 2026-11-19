@echo off
cd /d "%~dp0"
title 满分助手 - 网课自动刷课

echo ============================================================
echo  满分助手 2.2.4  ^|  超星学习通 + DeepSeek AI 答题
echo ============================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo [x] 没找到 Node.js，请先安装 Node 或把它加进 PATH。
    pause
    exit /b 1
)

if not exist "vendor\bootstrap.js" (
    echo [1/3] 构建注入包...
    python build_bootstrap.py || goto :err
)

if not exist "node_modules\playwright-core" (
    echo [1/3] 安装启动依赖...
    call npm i playwright-core --no-audit --no-fund || goto :err
)

echo [2/3] 启动 Chrome 并注入脚本...
echo [3/3] 登录后进入课程章节页，右下角悬浮按钮点开配置后开始刷课。
echo.
node launcher.mjs %*
echo.
echo 浏览器已关闭，启动器退出。
exit /b 0

:err
echo.
echo [x] 构建/安装失败，检查上面的报错。
pause
exit /b 1