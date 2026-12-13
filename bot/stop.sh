#!/bin/zsh
# 关掉 AI 角色
pid=$(lsof -nP -tiTCP:3100 -sTCP:LISTEN); [ -n "$pid" ] && kill $pid && echo "已关闭" || echo "没有在运行"
