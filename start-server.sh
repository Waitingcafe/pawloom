#!/bin/bash
# 本机实例：归档镜像 + 邮件桥接都跑在这里 ✅
# PL_LOCAL=1 → 这台机器自己真发邮件 ✅；公网沙箱没有这个变量 → 只留档给桥接 ✅
export PL_LOCAL=1
export PYTHONUNBUFFERED=1
cd "$(dirname "$0")"
exec python3 server.py
