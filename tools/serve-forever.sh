#!/bin/bash
# PawLoom 本机服务 —— 前台跑 + 崩了自己重启 ✅
#
# 为什么要这么写 ✅ ✅：
#  ① 这台机器 `launchctl bootstrap` 装不了任何 agent（连最简 plist 都 I/O error ✅ ❗）
#  ② 沙箱只保活**任务托管**的进程 ✅ ❗：用 nohup 起的"野生"进程会在几十秒到几分钟内被回收 ✅ ✅
#     → 所以服务必须跑在本任务里 ✅ ✅
#  ③ **不要用 python 双 fork** ✅ ❗：沙箱的 sitecustomize.py 补丁会让子进程报
#     "BrokerProtocolError: execution attempt 不存在或已关闭" ✅ ✅
#
# 用法：./tools/serve-forever.sh   （配在后台任务里跑 ✅）
#
DIR="$(cd "$(dirname "$0")/.." && pwd)"
# 端口已经被 launchd 的 agent 占着（重启后 macOS 会自动加载 ✅）→ 就别再起第二个 ✅
if /usr/bin/curl -s -o /dev/null --max-time 5 "http://127.0.0.1:8931/api/ping"; then
  echo "[$(date "+%Y-%m-%d %H:%M:%S")] 端口 8931 已被占用（多半是 launchd 的 agent ✅）→ 本守护脚本退出 ✅"
  exit 0
fi

echo "[$(date "+%Y-%m-%d %H:%M:%S")] 服务守护启动 ✅"
while true; do
  ( cd "$DIR" && PL_LOCAL=1 PYTHONUNBUFFERED=1 /bin/bash "$DIR/start-server.sh" \
      >> "$DIR/data/server.out.log" 2>> "$DIR/data/server.err.log" )
  echo "[$(date "+%Y-%m-%d %H:%M:%S")] 服务退出，3 秒后重启 ✅"
  sleep 3
done
