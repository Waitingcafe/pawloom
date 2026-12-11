#!/bin/bash
# 等待 GitHub 设备码授权完成 → 拿到 token → 直接推送仓库
# 用法：./push_when_authorized.sh
set -uo pipefail

CLIENT_ID="Iv1.b507a08c87ecfe98"
REPO_DIR="/Users/apple/pawloom-open"
GH="/usr/local/bin/gh"
export PATH="/usr/local/bin:$HOME/bin:$PATH"

echo "==> 申请设备码"
RESP=$(curl -s -X POST -H "Accept: application/json" \
  -d "client_id=$CLIENT_ID&scope=repo%20workflow" \
  https://github.com/login/device/code)
DC=$(echo "$RESP" | python3 -c "import json,sys; print(json.load(sys.stdin)['device_code'])")
UC=$(echo "$RESP" | python3 -c "import json,sys; print(json.load(sys.stdin)['user_code'])")
VI=$(echo "$RESP" | python3 -c "import json,sys; print(json.load(sys.stdin)['verification_uri'])")

echo "$UC" | pbcopy
echo "设备码: $UC   （已复制到剪贴板）"
echo "授权页: ${VI}?user_code=${UC}"
open -a Safari "${VI}?user_code=${UC}&skip_account_picker=true"
echo ""

echo "==> 等待授权（最多 15 分钟，每 5 秒查一次）"
TOKEN=""
for i in $(seq 1 180); do
  R=$(curl -s -X POST -H "Accept: application/json" \
    -d "client_id=$CLIENT_ID&device_code=$DC&grant_type=urn:ietf:params:oauth:grant-type:device_code" \
    https://github.com/login/oauth/access_token)
  if echo "$R" | grep -q '"access_token"'; then
    TOKEN=$(echo "$R" | python3 -c "import json,sys; print(json.load(sys.stdin)['access_token'])")
    echo "✅ 授权成功！"
    break
  fi
  ERR=$(echo "$R" | python3 -c "import json,sys; print(json.load(sys.stdin).get('error',''))" 2>/dev/null)
  if [ "$ERR" = "expired_token" ] || [ "$ERR" = "access_denied" ]; then
    echo "❌ 授权失败：$ERR"
    exit 1
  fi
  [ $((i % 12)) -eq 0 ] && echo "    仍在等待...（$((i*5)) 秒）"
  sleep 5
done

if [ -z "$TOKEN" ]; then
  echo "❌ 超时未授权"
  exit 1
fi

echo "==> 写入 gh 凭据"
mkdir -p ~/.config/gh
python3 - "$TOKEN" <<'PY'
import json, os, sys, time
token = sys.argv[1]
d = os.path.expanduser("~/.config/gh")
hosts = os.path.join(d, "hosts.yml")
yaml = f"""github.com:
    oauth_token: {token}
    user: Waitingcafe
    git_protocol: https
"""
with open(hosts, "w") as f:
    f.write(yaml)
os.chmod(hosts, 0o600)
print("凭据已写入", hosts)
PY

echo "==> 验证登录"
"$GH" auth status 2>&1 | head -5

cd "$REPO_DIR"

echo "==> 创建仓库"
if "$GH" repo view "Waitingcafe/pawloom" >/dev/null 2>&1; then
  echo "    仓库已存在，跳过创建"
else
  "$GH" repo create "pawloom" --public \
    --description "Complete static storefront + Python order backend. No build step, no npm install. Made-to-order configurator, cart, checkout, admin console, Excel export." \
    --add-readme
fi

echo "==> 设置远程并推送"
git remote remove origin 2>/dev/null || true
git remote add origin "https://github.com/Waitingcafe/pawloom.git"
git push -u origin main

echo "==> 设置话题标签"
"$GH" repo edit "Waitingcafe/pawloom" \
  --add-topic ecommerce --add-topic static-site --add-topic vanilla-js \
  --add-topic python --add-topic checkout --add-topic open-source \
  --add-topic no-build-step 2>/dev/null || true

echo ""
echo "✅ 推送完成 → https://github.com/Waitingcafe/pawloom"
