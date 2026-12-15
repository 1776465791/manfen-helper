@echo off
cd /d "%~dp0"
title UnipusAI Helper - U Campus

echo ============================================================
echo  UnipusAI-Helper 0.2.0  ^|  U Campus (unipus.cn)
echo  auto study + AI answering
echo ============================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo [x] Node.js not found.
    echo     Install LTS from https://nodejs.org/en/download  then run this again.
    pause
    exit /b 1
)

if not exist "vendor-unipus\bootstrap-unipus.js" (
    echo [1/2] Building U Campus inject bundle...
    python build_unipus.py
    if errorlevel 1 (
        echo [x] Build failed. Need Python 3 and u-campus\unipus-ai-helper.user.js
        pause
        exit /b 1
    )
)

if not exist "node_modules\playwright-core" (
    echo [1/2] Installing playwright-core...
    call npm i playwright-core --no-audit --no-fund
    if errorlevel 1 goto :err
)

if exist "create-shortcut-unipus.vbs" (
    cscript //nologo "create-shortcut-unipus.vbs" >nul 2>nul
)

echo [2/2] Launching Chrome for U Campus...
echo.
node launcher.mjs --site unipus %*
echo.
echo Browser closed. Bye.
exit /b 0

:err
echo [x] Install failed. Check network and retry.
pause
exit /b 1