#!/bin/zsh
# 后台启动 MOSS 中转程序（不开窗口）。日志在 app.log，对话记录在 logs/
cd "$(dirname "$0")"
if lsof -nP -iTCP:3200 -sTCP:LISTEN >/dev/null 2>&1; then echo "中转程序已在运行"; exit 0; fi
nohup node server.mjs > app.log 2>&1 &
sleep 1; tail -2 app.log
