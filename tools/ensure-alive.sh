#!/bin/bash
# PawLoom 本机服务 + 守护循环 —— 一键确保在跑 ✅
#
# 这台机器的特殊之处 ✅ ✅：
#  ① `launchctl bootstrap` 装不了任何 agent（连最简 plist 都 I/O error ✅ ❗）
#  ② **不要用 python 做双 fork** ✅ ❗：沙箱的 `sitecustomize.py` 补丁会让 fork 出来的
#     子进程在父进程退出时报 "BrokerProtocolError: execution attempt 不存在或已关闭" ✅ ✅
#     → 一律用 bash + nohup ✅ ✅（实测能活过父进程退出 ✅ ✅）。
#
# 结构：**服务 + 守护循环**都常驻 ✅ → 任一被回收，另一个能把它拉回来 ✅ ✅
#
PORT=8931
DIR="$(cd "$(dirname "$0")/.." && pwd)"
LOG="$DIR/data/server.out.log"
ERR="$DIR/data/server.err.log"
KEEP_LOG="$DIR/data/keep-alive.log"

alive() { /usr/bin/curl -s -o /dev/null --max-time 5 "http://127.0.0.1:$PORT/api/ping"; }
loop_alive() { pgrep -f "keep-alive-loop.sh" >/dev/null 2>&1; }

# ① 服务
if ! alive; then
  ( cd "$DIR" && PL_LOCAL=1 PYTHONUNBUFFERED=1 nohup /bin/bash "$DIR/start-server.sh" \
      >> "$LOG" 2>> "$ERR" & ) 
  sleep 3
fi

# ② 守护循环（每 60 秒检查，掉线拉起）
if ! loop_alive; then
  ( nohup /bin/bash "$DIR/tools/keep-alive-loop.sh" >> "$KEEP_LOG" 2>> "$ERR" & )
  sleep 1
fi

if alive && loop_alive; then
  echo "[$(date "+%Y-%m-%d %H:%M:%S")] 服务与守护循环都在跑 ✅"
  exit 0
fi
if alive; then
  echo "[$(date "+%Y-%m-%d %H:%M:%S")] 服务在跑 ✅（守护循环待补）"
  exit 0
fi
echo "[$(date "+%Y-%m-%d %H:%M:%S")] 服务拉起失败 ❌ —— 看 data/server.err.log"
exit 1
