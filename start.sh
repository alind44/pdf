#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

echo "در حال راه‌اندازی متن‌نگار پی‌دی‌اف..."

if ! command -v node >/dev/null 2>&1; then
  echo "[خطا] Node.js روی سیستم شما نصب نیست."
  echo "لطفاً نسخه 22 یا بالاتر را از https://nodejs.org نصب کنید."
  exit 1
fi

echo "نسخه Node.js: $(node -v)"

if [ ! -d "node_modules" ]; then
  echo "در حال نصب پکیج‌ها..."
  npm install || npm install --legacy-peer-deps
fi

echo "در حال اجرا روی http://localhost:3000 ..."
npx vite --port=3000 --open
