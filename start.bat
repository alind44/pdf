@echo off
chcp 65001 >nul
title متن‌نگار پی‌دی‌اف

echo ========================================
echo   در حال راه‌اندازی متن‌نگار پی‌دی‌اف...
echo ========================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [خطا] Node.js روی سیستم شما نصب نیست.
  echo لطفاً ابتدا نسخه LTS (نسخه 22 یا بالاتر) را از https://nodejs.org دانلود و نصب کنید.
  echo.
  pause
  exit /b 1
)

echo نسخه Node.js:
node -v
echo.

if not exist "node_modules" (
  echo در حال نصب پکیج‌ها (این مرحله فقط بار اول انجام می‌شود)...
  call npm install
  if %errorlevel% neq 0 (
    echo.
    echo [خطا] نصب پکیج‌ها ناموفق بود. با --legacy-peer-deps دوباره تلاش می‌شود...
    call npm install --legacy-peer-deps
    if %errorlevel% neq 0 (
      echo.
      echo [خطا] نصب ناموفق بود. اتصال اینترنت و نسخه Node.js را بررسی کنید.
      pause
      exit /b 1
    )
  )
  echo.
)

echo در حال اجرای برنامه روی http://localhost:3000 ...
echo برای توقف برنامه، این پنجره را ببندید.
echo.

call npx vite --port=3000 --open

if %errorlevel% neq 0 (
  echo.
  echo [خطا] اجرای برنامه با مشکل مواجه شد.
  pause
)
