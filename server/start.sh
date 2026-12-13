#!/bin/zsh
# 后台启动本地我的世界服务器（Java 版 1.21.11，无窗口）。日志在 logs/latest.log
cd "$(dirname "$0")"
if lsof -nP -iTCP:25565 -sTCP:LISTEN >/dev/null 2>&1; then echo "服务器已在运行"; exit 0; fi
if [ ! -f server.jar ]; then
  echo "缺 server.jar：从 Minecraft 官网下载 Java 版服务端（1.21.11）放到 server/ 目录，第一次运行后把 eula.txt 改成 eula=true"
  exit 1
fi
# Java 21：优先用环境变量 JAVA，其次 Homebrew 的 openjdk@21，最后用 PATH 里的 java
if [ -z "$JAVA" ]; then
  if [ -x /opt/homebrew/opt/openjdk@21/bin/java ]; then JAVA=/opt/homebrew/opt/openjdk@21/bin/java; else JAVA=java; fi
fi
export JAVA
[ -p console.in ] || mkfifo -m 600 console.in
# 用读写方式打开命令管道，保证 cmd.sh 发完命令后管道不会关闭
nohup sh -c 'exec 3<>console.in; exec "$JAVA" -Xms2G -Xmx4G -Djava.awt.headless=true -jar server.jar nogui <&3' > console.out 2>&1 &
echo "已在后台启动，大约 20 秒后可以连接 localhost"
