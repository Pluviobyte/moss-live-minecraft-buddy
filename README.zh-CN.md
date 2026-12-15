<div align="center">

<img src="assets/icon.png" width="112" alt="moss-live-minecraft-buddy">

# moss-live-minecraft-buddy

### 一个能边聊边干活的我的世界 AI 搭子。

**你开口说「帮我砍点木头」「在这盖个房子」，游戏里的 Moss 就去做；它干活的时候你随时能插话、打断、换话题。**<br>
语音用的是模思智能 MOSS 的全双工模型 MOSS-Live 1.1：边听边说，能看游戏画面，会调工具。<br>
这个仓库把它接到了游戏里的一个 AI 角色上，本机跑起来就能玩。

[![Stars](https://img.shields.io/github/stars/Pluviobyte/moss-live-minecraft-buddy?style=flat&color=111111&cacheSeconds=3600)](https://github.com/Pluviobyte/moss-live-minecraft-buddy/stargazers) [![License](https://img.shields.io/badge/license-MIT-111111)](LICENSE) [![Node](https://img.shields.io/badge/node-20+-111111?logo=nodedotjs&logoColor=white)](bridge/package.json)<br>
![Minecraft](https://img.shields.io/badge/Minecraft_Java-1.21.11-3C8527) ![Mineflayer](https://img.shields.io/badge/Mineflayer-333333) ![macOS](https://img.shields.io/badge/macOS-000000?logo=apple&logoColor=white)

<br>

<a href="https://platform.moss.cn/docs/models/moss-live-1.1?utm_source=github&utm_medium=influencer&utm_campaign=moss-live-1.1&utm_term=pluvio9yte&utm_content=moss-live-1.1">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/moss-badge-dark.zh-CN.png">
    <img alt="Powered by MOSS-Live 1.1 — 全双工实时语音与视觉 API" src="assets/moss-badge-light.zh-CN.png" width="410">
  </picture>
</a>

<br><br>

**[三分钟上手](#三分钟上手)** &nbsp;·&nbsp; **[它能做什么](#它能做什么)** &nbsp;·&nbsp; **[不用 Key 先试](#不用-key-先试)** &nbsp;·&nbsp; **[MOSS Playground](https://platform.moss.cn/app/playground)** &nbsp;·&nbsp; [English](README.md) · **简体中文**

<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/flow-dark.zh-CN.svg">
  <img alt="数据流：你说话、玩游戏 → 浏览器里的形象页采集麦克风、共享游戏画面 → 本地中转程序持有 Key，通过 WSS 把音频和画面帧发给 MOSS-Live 1.1 → MOSS 回声音、字幕和工具调用 → 中转程序调游戏里的 Moss 去砍树、盖房、打怪 → 干完了、来怪了、天黑了这些事件再回到 MOSS，让它主动开口。可选的导演脚本按剧本注入台词、控镜头、录屏。" src="assets/flow-light.zh-CN.svg" width="900">
</picture>

</div>

<br>

这是一条视频的完整工程：做一个我的世界里的 AI 搭子，用来实测 MOSS-Live 1.1 的全双工语音。游戏、中转、形象页、测试、录制和剪辑的代码都在这里，密钥、录音和录屏素材不在。

<p align="center"><img src="assets/demo.jpg" width="820" alt="游戏里的 Moss 手里拿着木板，右下角悬浮小窗是它的像素形象和字幕"></p>

**这套东西只靠三点：**

1. **模型负责听和说**：什么时候该停、什么时候只是附和、该接哪句话，交给 MOSS-Live 的全双工能力判断，中转程序不做语音端点检测。
2. **游戏动作是确定的工具**：砍树、盖房、打怪、跟随都是写死的 Mineflayer 动作，MOSS 只决定调哪个。干活在后台跑，所以它边干边聊。
3. **游戏会主动说话**：干完了、来怪了、天黑了、受伤了，这些事件推回给 MOSS，它会自己开口提醒或汇报，不用你问。

## 它能做什么

| 能力 | 你会看到什么 |
|---|---|
| 语义打断 | Moss 讲到一半，你说「等一下，先别讲这个」，它立刻停；说「嗯」「对」它不停，接着讲 |
| 边干活边聊 | 「帮我盖个房子」→ 它先说一句「这就去」，游戏里开始盖；盖的时候你问别的，它照样回答，盖完自己汇报 |
| 看画面主动提醒 | 共享了游戏窗口，天黑、来怪、掉血时它会提醒你（同类提醒 15 秒内只说一次） |
| 多人在场 | 朋友在旁边说话，它能分清哪句是对它说的 |
| 待机和唤醒 | 你说「先不聊了」它就安静，叫它名字再回来 |
| 形象页 | 像素形象跟着实际播放的声音对口型，可以开成置顶小窗放在游戏角落，也能开绿幕背景给 OBS 抠像 |

游戏里 Moss 会的动作：

| 工具 | 做什么 |
|---|---|
| `follow_player` / `come_here` | 跟着你 / 走到你身边 |
| `collect_wood` | 去附近砍树，默认 16 根原木 |
| `build_hut` | 在附近平地盖一间 5×5 木板小屋，木头不够先去砍 |
| `fight_monster` | 打附近 16 格内的怪 |
| `stop_task` / `get_status` | 马上停下 / 查位置、血量、背包、附近的怪 |

## 三分钟上手

需要：macOS（Windows、Linux 没测过）、Node.js 20+、Java 21、Chrome、我的世界 Java 版 1.21.11，以及一个 [MOSS 平台](https://platform.moss.cn/app/playground) 的 API Key。

```bash
git clone https://github.com/Pluviobyte/moss-live-minecraft-buddy.git && cd moss-live-minecraft-buddy
cp .env.example .env              # 填 MOSS_API_KEY
(cd bridge && npm install) && (cd bot && npm install)
```

1. **服务器**：从 Minecraft 官网下载 Java 版服务端 `server.jar`（1.21.11）放进 `server/`，运行一次 `server/start.sh`，把生成的 `eula.txt` 改成 `eula=true` 再运行一次。仓库里的 `server.properties` 已经设成离线模式，AI 角色才能进服。
2. **AI 角色**：`bot/start.sh`。进游戏连 `localhost`，在聊天框输入 `搭子 过来`，Moss 应该会走到你身边。
3. **中转程序**：`bridge/start.sh`，然后用 Chrome 打开 http://127.0.0.1:3200/avatar.html ，允许麦克风。
4. 点「① 选游戏窗口，开始」，选我的世界窗口；点「② 打开悬浮小窗」，把小窗拖到游戏角落。
5. 开口说话。建议戴耳机。

各部分的细节和参数：[中转程序和形象页](bridge/README.md) · [游戏里的 AI 角色](bot/README.md)。

> 一个 MOSS Key 同一时间只能连一个会话，形象页只开一个标签页。单次连接最长 60 分钟，到时会自动重连。

## 不用 Key 先试

```bash
cd bridge
node test/e2e-mock-test.mjs     # 按 1.1 接口文档写的模拟服务端：说话 → 调工具 → 游戏里砍树 → 回传 → 续答
node test/lipsync-test.mjs      # 口型：完整播放 + 中途打断，测嘴多久合上
```

`e2e-mock-test` 要先把服务器和 AI 角色跑起来，它会让游戏里的 Moss 真的去砍树。没接 MOSS 时，也可以直接在游戏聊天框里指挥：`搭子 跟着我`、`搭子 砍树 10`、`搭子 盖房`、`搭子 打怪`、`搭子 状态`。

## 可选：录视频的那一套

视频里的每一场都是按剧本自动跑、自动录的，这部分也开源了，但只在 macOS 上能用：

- [director/](director/README.md)：导演脚本。按剧本注入台词（MiniMax 合成，可以用你自己的克隆音色）、控制游戏时间和刷怪、平滑转镜头、全屏录制。
- [demo-cards/](demo-cards/README.md)：品牌卡、架构图、接入代码和终端演示，HTML 写的，逐帧渲染成视频。
- [edit/](edit/README.md)：Python + ffmpeg 的剪辑脚本，仅供参考，素材没有开源。
- [skin/](skin/)：Moss 的皮肤，用脚本一格一格画出来的。

## 仓库结构

```
moss-live-minecraft-buddy/
├── bridge/          中转程序 server.mjs + 形象页 public/avatar.html + 测试 test/
├── bot/             游戏里的 AI 角色（Mineflayer），本机接口 127.0.0.1:3100，工具定义 tools.json
├── server/          本地服务器的启动脚本和配置（不含 server.jar）
├── skin/            Moss 皮肤和生成脚本
├── director/        可选：导演脚本、剧本 scenes/、镜头控制、录屏（macOS）
├── demo-cards/      可选：视频里的演示动画
├── edit/            参考：剪辑脚本
└── assets/          README 图片；src/ 是数据流图的生成脚本
```

## 边界

- **不包含**：
  - API Key 和 `.env`、克隆音色 ID：私人密钥
  - 合成好的台词音频、实测录屏、成片：素材体积大，也涉及本人声音
  - 我的世界服务端 `server.jar`、世界存档、启动器登录参数：版权和账号安全
  - 视频的口播稿、合作文档：不属于代码
- 终端演示动画里的内容是按真实接口格式写的演示文本，不是实时运行结果；真实效果以实测录屏为准。
- 服务器是本机离线模式，只给自己和 AI 角色用，不要开放到公网。
- 只在 macOS 上测过。导演脚本用到了 macOS 的辅助功能和屏幕录制权限。

## 许可证

[MIT](LICENSE)。第三方服务、商标和致谢见 [NOTICE.md](NOTICE.md)。
