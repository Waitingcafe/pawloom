#!/bin/bash
# 守护循环：每 60 秒检查一次服务，掉线就拉起 ✅
DIR="$(cd "$(dirname "$0")/.." && pwd)"
while true; do
  "$DIR/tools/keep-alive.sh" >> "$DIR/data/keep-alive.log" 2>&1
  sleep 60
done
