@echo off
cd /d "%~dp0"
title Manfen Helper - Start

echo ============================================================
echo  Manfen Helper 2.2.4  ^|  Chaoxing auto-study + AI answering
echo ============================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo [x] Node.js not found. Install LTS from https://nodejs.org/en/download
    pause
    exit /b 1
)

if not exist "vendor\bootstrap.js" (
    python build_bootstrap.py || goto :err
)

if not exist "node_modules\playwright-core" (
    call npm i playwright-core --no-audit --no-fund || goto :err
)

echo Launching Chrome with the userscript...
node launcher.mjs %*
exit /b 0

:err
echo [x] Failed. Check the messages above.
pause
exit /b 1