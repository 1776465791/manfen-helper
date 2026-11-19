@echo off
cd /d "%~dp0"
title Manfen Helper - Launcher

echo ============================================================
echo  Manfen Helper 2.2.4  ^|  Chaoxing auto-study + AI answering
echo ============================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo [x] Node.js not found.
    echo     Install LTS from https://nodejs.org/en/download  then run this file again.
    pause
    exit /b 1
)

if not exist "vendor\bootstrap.js" (
    echo [1/2] Building inject bundle...
    python build_bootstrap.py
    if errorlevel 1 (
        echo [x] Build failed: Python 3 required.
        pause
        exit /b 1
    )
)

if not exist "node_modules\playwright-core" (
    echo [1/2] Installing playwright-core...
    call npm i playwright-core --no-audit --no-fund
    if errorlevel 1 goto :err
)

if exist "create-shortcut.vbs" (
    cscript //nologo "create-shortcut.vbs" >nul 2>nul
)

echo [2/2] Launching Chrome with the userscript...
echo.
node launcher.mjs %*
echo.
echo Browser closed. Bye.
exit /b 0

:err
echo [x] Install failed. Check your network and retry.
pause
exit /b 1