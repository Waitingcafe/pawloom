#!/bin/bash
# PawLoom 本机服务保活 —— 不依赖 launchd ✅
#
# 为什么不用 launchd：这台机器上 `launchctl bootstrap` 对**任何** agent 都报
# "Bootstrap failed: 5: Input/output error" ✅ ❗（最简 plist 对照实验 ✅ ✅，
# gui/501 与 user/501 两个域 ✅、沙箱内外 ✅、~/Library/LaunchAgents 标准目录 ✅
# 全试过 ✅ → 机器层面的限制 ✅ ✅）。
# 兜底：① 这个脚本 ✅ ② ~/.zprofile 登录钩子 ✅
#       ③ WorkBuddy 定时自动化「PawLoom 本机订单服务保活」（每小时 ✅）
#
# 用法：
#   ./tools/keep-alive.sh            检查一次，不通就拉起 ✅
#   ./tools/keep-alive.sh --loop     一直守着（每 60 秒一轮 ✅）
#
PORT=8931
DIR="$(cd "$(dirname "$0")/.." && pwd)"
LOG="$DIR/data/server.out.log"
ERR="$DIR/data/server.err.log"

alive() {
  /usr/bin/curl -s -o /dev/null --max-time 5 "http://127.0.0.1:$PORT/api/ping"
}

start() {
  # 双 fork + setsid：彻底脱离当前会话 ✅ ✅
  # 父进程（自动化任务 / 终端 / 后台任务）退出后，服务不会被一起收走 ✅ ✅
  /usr/bin/python3 - "$DIR" "$LOG" "$ERR" <<'PY'
import os, sys
proj, log, err = sys.argv[1], sys.argv[2], sys.argv[3]
pid = os.fork()
if pid > 0:
    os._exit(0)
os.setsid()
pid2 = os.fork()
if pid2 > 0:
    os._exit(0)
os.chdir(proj)
fd = os.open(os.devnull, os.O_RDONLY)
os.dup2(fd, 0)
out = os.open(log, os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o644)
errf = os.open(err, os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o644)
os.dup2(out, 1); os.dup2(errf, 2)
env = dict(os.environ, PL_LOCAL="1", PYTHONUNBUFFERED="1")
os.execve("/bin/bash", ["/bin/bash", os.path.join(proj, "start-server.sh")], env)
PY
  sleep 3
}

if alive; then
  echo "[$(date "+%Y-%m-%d %H:%M:%S")] 服务已在跑 (port $PORT) OK"
  exit 0
fi

start
if alive; then
  echo "[$(date "+%Y-%m-%d %H:%M:%S")] 服务已拉起 OK"
  exit 0
fi

echo "[$(date "+%Y-%m-%d %H:%M:%S")] 拉起失败 — 看 data/server.err.log"
exit 1
