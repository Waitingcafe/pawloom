#!/bin/bash
# 一键推送开源仓库到 GitHub
# 前置：gh 已登录（gh auth login）、仓库已在本机 /Users/apple/pawloom-open
set -euo pipefail

REPO_DIR="/Users/apple/pawloom-open"
REPO_NAME="pawloom"
GH="/Users/apple/bin/gh"

cd "$REPO_DIR"

echo "==> 检查登录状态"
"$GH" auth status

echo "==> 创建远程仓库（若已存在则跳过）"
if "$GH" repo view "Waitingcafe/$REPO_NAME" >/dev/null 2>&1; then
  echo "    仓库已存在，跳过创建"
else
  "$GH" repo create "$REPO_NAME" \
    --public \
    --description "Complete static storefront + Python order backend. No build step, no npm install. Made-to-order configurator, cart, checkout, admin console, Excel export." \
    --add-readme \
    --disable-issues=false
fi

echo "==> 设置远程并推送"
if git remote get-url origin >/dev/null 2>&1; then
  git remote set-url origin "https://github.com/Waitingcafe/$REPO_NAME.git"
else
  git remote add origin "https://github.com/Waitingcafe/$REPO_NAME.git"
fi

git push -u origin main

echo "==> 设置仓库主页与话题"
"$GH" repo edit "Waitingcafe/$REPO_NAME" \
  --homepage "https://github.com/Waitingcafe/$REPO_NAME" \
  --add-topic "ecommerce" \
  --add-topic "static-site" \
  --add-topic "vanilla-js" \
  --add-topic "python" \
  --add-topic "checkout" \
  --add-topic "open-source" \
  --add-topic "no-build-step" 2>/dev/null || true

echo ""
echo "✅ 推送完成 → https://github.com/Waitingcafe/$REPO_NAME"
