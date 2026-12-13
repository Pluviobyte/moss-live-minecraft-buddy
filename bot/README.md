# 我的世界 AI 搭子（游戏里的 AI 角色）

游戏里名叫 `Moss` 的 AI 角色，给 MOSS-Live 调用。连接本机服务器 `../server/`（Java 版 1.21.11）。

## 启动和关闭

先启动服务器 `../server/start.sh`，再启动 AI 角色：

```bash
./start.sh   # 后台运行，不开窗口；日志在 bot.log；掉线 5 秒后自动重连
./stop.sh
```

## 它会做什么

| 动作 | 做什么 |
|---|---|
| `follow_player` | 一直跟着玩家走，直到叫停 |
| `come_here` | 走到玩家身边 |
| `collect_wood` | 去附近砍树，收集指定数量的原木（默认 16） |
| `build_hut` | 在附近平地盖一间 5×5 木板小屋，门朝北；木头不够会先去砍 |
| `fight_monster` | 打附近 16 格内的怪 |
| `stop_task` | 马上停下 |
| `get_status` | 位置、血量、背包、正在做什么、附近的玩家和怪、是不是晚上 |

同一时间只做一件事，新任务会顶掉旧任务。任务都在后台跑，接口马上返回，所以它干活的时候还能继续聊天。

## 给 MOSS-Live 接的接口（只在本机 127.0.0.1:3100）

| 地址 | 用途 |
|---|---|
| `GET /tools` | 工具定义（function calling 格式），同 `tools.json` |
| `POST /act` | 执行动作，`{"action":"build_hut","args":{}}` |
| `GET /status` | 当前状态 |
| `GET /events?since=<id>` | 取事件 |
| `GET /events/stream` | 事件实时推送（SSE） |

事件类型：`task_started`、`task_progress`、`task_done`、`task_failed`、`task_cancelled`、`hostile_near`（附近来了怪）、`hurt`（受伤）、`night_fall`、`day_break`、`died`、`player_lost`。`task_done` 用来让 AI 干完活主动开口，`hostile_near` 和 `night_fall` 用来主动提醒。

## 没接 MOSS 时，在游戏聊天框里测试

以 `!` 或「搭子」开头：

- `搭子 跟着我`、`搭子 过来`、`搭子 停`
- `搭子 砍树 10`、`搭子 盖房`、`搭子 打怪`、`搭子 状态`

AI 会在聊天框里回一句。正式录制时不想让它打字，用 `CHAT=0 ./start.sh` 启动。
