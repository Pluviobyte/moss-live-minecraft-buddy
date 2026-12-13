#!/bin/zsh
# 每遍开录前跑一次：重启游戏里的 AI 角色（合成状态跑久了会卡住）和 MOSS 中转（新会话，不串上一遍的记忆）
cd "$(dirname "$0")/.."
bot/stop.sh >/dev/null; sleep 2; bot/start.sh >/dev/null
for i in {1..30}; do tail -3 bot/bot.log | grep -q '\[event\] connected' && break; sleep 1; done
echo "AI 角色：$(tail -1 bot/bot.log)"
bridge/stop.sh >/dev/null; sleep 2; bridge/start.sh >/dev/null
for i in {1..60}; do tail -3 bridge/app.log | grep -q '收到游戏画面' && { echo "MOSS：新会话就绪，画面已接上"; exit 0; }; sleep 2; done
echo "MOSS 没就绪，看 bridge/app.log"; tail -5 bridge/app.log; exit 1
