# 导演脚本（可选，仅 macOS）

录视频时用的。按剧本把「我」的台词合成好、注入给 MOSS，同时控制游戏（时间、刷怪、传送）、转镜头、全屏录制，一场一条录屏。**只想自己玩，不需要这部分。**

## 准备

1. 先按根目录 README 把服务器、AI 角色、中转程序都跑起来，形象页已经连上 MOSS。
2. `.env` 里填 `MINIMAX_API_KEY` 和 `MINIMAX_VOICE_ID`（台词用它合成，可以是你自己的克隆音色），`PLAYER` 填你在游戏里的名字。
3. 编译两个小工具（要 Xcode 命令行工具）：

   ```bash
   swiftc -O keys.swift -o keys            # 给游戏发按键、转视角
   swiftc -O screenrec.swift -o mossrec    # 全屏录制，连同系统声音
   ```

   第一次运行时，系统会要求给终端「辅助功能」和「屏幕录制」权限。

## 用法

```bash
node run.mjs scenes/01-语义打断和断点续说.json --dry   # 只合成台词、检查剧本
node run.mjs scenes/01-语义打断和断点续说.json --rec   # 正式跑，录屏在 recordings/
node run.mjs scenes/full/*.json --rec                  # 连跑整套，中间不停录
```

剧本格式写在 `run.mjs` 开头的注释里。`scenes/` 是单场，`scenes/full/` 是视频里连续录的整套（由 `scenes/full/生成.py` 生成）。

| 文件 | 做什么 |
|---|---|
| `run.mjs` | 导演主程序 |
| `镜头.mjs` | 平滑转头、跟拍、走位 |
| `开游戏.py` | 不经过启动器直接拉起游戏并进本地服务器（参数从启动器日志里抓成 `mc-argv.json`，**里面有登录令牌，不要提交**） |
| `开小窗.mjs` / `重新共享.mjs` | 单独开一个 Chrome（独立资料）打开形象页、自动共享游戏窗口；游戏重开后重新共享 |
| `踩点.mjs` | 把玩家和 Moss 放到候选坐标拍一张，挑开阔的场地 |
| `开录前重置.sh` | 每遍开录前重启 AI 角色和中转程序（新会话，不串上一遍的记忆） |
