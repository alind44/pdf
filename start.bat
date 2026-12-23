@echo off
cd /d "%~dp0"
title MatnNegar PDF Launcher

echo ========================================
echo   Starting MatnNegar PDF...
echo ========================================
echo.

where node >nul 2>nul
if errorlevel 1 goto :no_node

echo Node.js version:
node -v
echo.

if exist "node_modules\vite" goto :run_app

echo Installing packages (first time only)...
call npm install
if errorlevel 1 goto :retry_install
echo.
goto :run_app

:retry_install
echo.
echo Retrying install with --legacy-peer-deps...
call npm install --legacy-peer-deps
if errorlevel 1 goto :install_failed
echo.
goto :run_app

:run_app
echo Starting app at http://localhost:3000 ...
echo Keep this window open while using the app. Close it to stop.
echo.
call npx vite --port=3000 --open
if errorlevel 1 goto :run_failed
exit /b 0

:no_node
echo [ERROR] Node.js is not installed on this computer.
echo Please install Node.js LTS version 22 or newer from:
echo https://nodejs.org
echo.
pause
exit /b 1

:install_failed
echo.
echo [ERROR] Failed to install packages.
echo Please check your internet connection and Node.js version 22+.
echo.
pause
exit /b 1

:run_failed
echo.
echo [ERROR] Failed to start the app.
echo.
pause
exit /b 1
