<div align="center">

<img src="assets/icon.png" width="112" alt="moss-live-minecraft-buddy">

# moss-live-minecraft-buddy

### A Minecraft AI buddy you can talk to while it works.

**Say "chop some wood" or "build a hut here" and Moss does it in the game. While it works, you can cut in, interrupt or change the subject at any time.**<br>
The voice runs on MOSS-Live 1.1, a full-duplex model from MOSS (模思智能). It listens while it talks, watches the game and calls tools.<br>
This repo wires it to an in-game bot. Run it locally and play.

[![Stars](https://img.shields.io/github/stars/Pluviobyte/moss-live-minecraft-buddy?style=flat&color=111111&cacheSeconds=3600)](https://github.com/Pluviobyte/moss-live-minecraft-buddy/stargazers) [![License](https://img.shields.io/badge/license-MIT-111111)](LICENSE) [![Node](https://img.shields.io/badge/node-20+-111111?logo=nodedotjs&logoColor=white)](bridge/package.json)<br>
![Minecraft](https://img.shields.io/badge/Minecraft_Java-1.21.11-3C8527) ![Mineflayer](https://img.shields.io/badge/Mineflayer-333333) ![macOS](https://img.shields.io/badge/macOS-000000?logo=apple&logoColor=white)

<br>

<a href="https://platform.moss.cn/docs/models/moss-live-1.1?utm_source=github&utm_medium=influencer&utm_campaign=moss-live-1.1&utm_term=pluvio9yte&utm_content=moss-live-1.1">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/moss-badge-dark.png">
    <img alt="Powered by MOSS-Live 1.1 — Full-Duplex Voice & Vision API" src="assets/moss-badge-light.png" width="410">
  </picture>
</a>

<br><br>

**[Quick start](#quick-start)** &nbsp;·&nbsp; **[What it does](#what-it-does)** &nbsp;·&nbsp; **[Try it without a key](#try-it-without-a-key)** &nbsp;·&nbsp; **[MOSS Playground](https://platform.moss.cn/app/playground)** &nbsp;·&nbsp; **English** · [简体中文](README.zh-CN.md)

<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/flow-dark.svg">
  <img alt="Data flow: you talk and play. The avatar page in the browser captures the mic and shares the game window. A local bridge holds the key and streams audio and video frames to MOSS-Live 1.1 over WSS. MOSS sends back voice, captions and tool calls. The bridge tells Moss in the game to chop wood, build or fight. Events such as task done, mob nearby or nightfall go back to MOSS so it speaks up on its own. An optional director script injects scripted lines, moves the camera and records the screen." src="assets/flow-light.svg" width="900">
</picture>

</div>

<br>

This is the full project behind a video: a Minecraft AI buddy built to test MOSS-Live 1.1's full-duplex voice. The game bot, bridge, avatar page, tests, recording and editing code are all here. Keys, voice recordings and footage are not.

<p align="center"><img src="assets/demo.jpg" width="820" alt="Moss in the game holding planks; the floating window in the corner shows its pixel avatar and captions"></p>

**The whole thing rests on three ideas:**

1. **The model handles listening and talking.** When to stop, when you're only saying "uh-huh", and which line to answer are left to MOSS-Live's full-duplex turn-taking. The bridge does no voice activity detection of its own.
2. **Game actions are fixed tools.** Chopping, building, fighting and following are hard-coded Mineflayer actions, and MOSS only picks which one to call. Tasks run in the background, so it keeps chatting while it works.
3. **The game speaks up.** Task done, mob nearby, nightfall, getting hurt: these events are pushed back to MOSS, and it reminds you or reports back without being asked.

## What it does

| Capability | What you'll see |
|---|---|
| Semantic barge-in | Moss is mid-sentence, you say "wait, skip that", and it stops right away. Say "yeah" or "right" and it keeps going |
| Talk while working | "Build me a house" → it says "on it" and starts building. Ask it something else meanwhile and it still answers, then reports when the house is done |
| Watches the screen | With the game window shared, it warns you about nightfall, mobs or low health (the same kind of warning at most once every 15 s) |
| Others in the room | A friend talking nearby: it can tell which lines are meant for it |
| Standby and wake | Say "let's stop for now" and it goes quiet; call its name to bring it back |
| Avatar page | A pixel avatar lip-syncs to the audio actually playing. Open it as an always-on-top mini window in a corner of the game, or with a green background for OBS keying |

Moss's actions in the game:

| Tool | What it does |
|---|---|
| `follow_player` / `come_here` | Follow you / walk over to you |
| `collect_wood` | Chop nearby trees, 16 logs by default |
| `build_hut` | Build a 5×5 plank hut on nearby flat ground, chopping more wood first if needed |
| `fight_monster` | Fight hostile mobs within 16 blocks |
| `stop_task` / `get_status` | Stop now / report position, health, inventory and nearby mobs |

## Quick start

You need macOS (Windows and Linux are untested), Node.js 20+, Java 21, Chrome, Minecraft Java Edition 1.21.11 and an API key from the [MOSS platform](https://platform.moss.cn/app/playground).

```bash
git clone https://github.com/Pluviobyte/moss-live-minecraft-buddy.git && cd moss-live-minecraft-buddy
cp .env.example .env              # fill in MOSS_API_KEY
(cd bridge && npm install) && (cd bot && npm install)
```

1. **Server**: download the Java Edition server `server.jar` (1.21.11) from minecraft.net into `server/`. Run `server/start.sh` once, set `eula=true` in the generated `eula.txt`, then run it again. The bundled `server.properties` is in offline mode so the bot can join.
2. **Bot**: `bot/start.sh`. Join `localhost` in the game and type `搭子 过来` ("buddy, come here") in chat. Moss should walk over to you.
3. **Bridge**: `bridge/start.sh`, then open http://127.0.0.1:3200/avatar.html in Chrome and allow the microphone.
4. Click "① 选游戏窗口，开始" (pick the game window and start) and choose the Minecraft window. Click "② 打开悬浮小窗" (open the floating window) and drag it to a corner of the game.
5. Start talking. Headphones help.

Details and options: [bridge and avatar page](bridge/README.md) · [in-game bot](bot/README.md). (The sub-READMEs and the in-game prompts are in Chinese.)

> One MOSS key can hold only one session at a time, so keep a single avatar tab open. Each connection lasts up to 60 minutes and then reconnects automatically.

## Try it without a key

```bash
cd bridge
node test/e2e-mock-test.mjs     # mock server written from the 1.1 API docs: speech → tool call → chop wood in game → result → continued reply
node test/lipsync-test.mjs      # lip sync: full playback plus a mid-sentence interrupt, measures how fast the mouth closes
```

`e2e-mock-test` needs the server and the bot running, because it really sends Moss off to chop trees. Without MOSS you can also command the bot from game chat: `搭子 跟着我` (follow me), `搭子 砍树 10` (chop 10 logs), `搭子 盖房` (build a hut), `搭子 打怪` (fight), `搭子 状态` (status).

## Optional: the video recording kit

Every scene in the video was run and recorded automatically from a script. That part is open too, but it's macOS only:

- [director/](director/README.md): the director. It injects scripted lines (synthesized with MiniMax, optionally in your own cloned voice), controls game time and mob spawns, moves the camera smoothly and records the full screen.
- [demo-cards/](demo-cards/README.md): brand cards, the architecture diagram, integration code and terminal demos, written in HTML and rendered frame by frame to video.
- [edit/](edit/README.md): Python + ffmpeg editing scripts, for reference only, since the footage is not included.
- [skin/](skin/): Moss's skin, drawn pixel by pixel by a script.

## Repo layout

```
moss-live-minecraft-buddy/
├── bridge/          bridge server.mjs + avatar page public/avatar.html + tests test/
├── bot/             in-game bot (Mineflayer), local API on 127.0.0.1:3100, tool definitions in tools.json
├── server/          start scripts and config for the local server (no server.jar)
├── skin/            Moss's skin and the scripts that draw it
├── director/        optional: director, scene scripts scenes/, camera control, screen recording (macOS)
├── demo-cards/      optional: demo animations from the video
├── edit/            reference: editing scripts
└── assets/          README images; src/ generates the flow diagram
```

## Boundaries

- **Not included**:
  - API keys, `.env` and the cloned voice ID: private credentials
  - synthesized voice lines, test recordings and the final video: large files that also contain the author's voice
  - the Minecraft `server.jar`, world saves and launcher login arguments: copyright and account safety
  - the video script and partnership documents: not code
- The terminal demo animations show sample text in the real API format, not live output. The test recordings show the real behavior.
- The server runs locally in offline mode for you and the bot only. Don't expose it to the internet.
- Tested on macOS only. The director needs macOS Accessibility and Screen Recording permissions.

## License

[MIT](LICENSE). Third-party services, trademarks and credits are in [NOTICE.md](NOTICE.md).
