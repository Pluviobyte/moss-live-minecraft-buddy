#!/bin/zsh
# 后台启动 AI 角色（不开窗口）。日志在 bot.log，接口 http://127.0.0.1:3100
cd "$(dirname "$0")"
if lsof -nP -iTCP:3100 -sTCP:LISTEN >/dev/null 2>&1; then echo "AI 角色已在运行"; exit 0; fi
nohup node bot.mjs > bot.log 2>&1 &
echo "AI 角色已在后台启动"
