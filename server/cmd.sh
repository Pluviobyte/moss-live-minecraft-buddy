#!/bin/zsh
# 给服务器发控制台命令，例如 ./cmd.sh "op 你的游戏名"、./cmd.sh stop
cd "$(dirname "$0")"
echo "$*" > console.in
