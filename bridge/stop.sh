#!/bin/zsh
# 关闭中转程序（会先通知 MOSS 结束会话）
pid=$(lsof -nP -tiTCP:3200 -sTCP:LISTEN); [ -n "$pid" ] && kill $pid && echo "已关闭" || echo "没有在运行"
