// 端到端联调（不需要 MOSS Key，全程后台）：
// 按 MOSS-Live 1.1 文档写一个模拟服务端，跑通 中转程序 + 形象页 + 游戏里的 AI 角色：
// 玩家说话 → 模型调用 collect_wood（异步工具）→ 游戏里真去砍树 → 结果回传 → 模型续答；同时检查视频包和播放回执。
import fs from 'node:fs'
import path from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { WebSocketServer } from 'ws'
import { chromium } from 'playwright-core'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..')
const OUT = path.join(HERE, 'output')
fs.mkdirSync(OUT, { recursive: true })
const MOCK_PORT = 3398, APP_PORT = 3201

function tts(text, rate) {
  const aiff = path.join(OUT, 'tmp.aiff')
  execFileSync('say', ['-v', 'Flo (Chinese (China mainland))', '-o', aiff, text])
  const pcm = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', aiff, '-ac', '1', '-ar', String(rate), '-f', 's16le', '-'], { maxBuffer: 1 << 26 })
  fs.unlinkSync(aiff)
  return pcm
}
const userSpeech = tts('搭子，帮我砍三根木头。', 16000)
const reply1 = tts('好嘞，我这就去砍。', 48000)
const reply2 = tts('砍完啦，三根木头都在我包里。', 48000)

// ---------- 模拟 MOSS-Live 1.1 ----------
const R = { tools: [], persona: null, toolOutput: null, continued: false, nudges: [], receipts: [], audioFrames: 0, voiced: 0, video: { frames: 0, key: 0, monotonic: true, last: -1n, firstKey: null }, videoState: [], configured: false }
let done
const finished = new Promise((r) => (done = r))
const wss = new WebSocketServer({ port: MOCK_PORT, host: '127.0.0.1' })
wss.on('connection', (ws, req) => {
  R.auth = req.headers.authorization
  const send = (action, data) => ws.send(JSON.stringify({ action, data }))
  let triggered = false
  async function speak(run_id, pcm) {
    send('response.created', { run_id, turn_id: 'u1', kind: 'speech' })
    send('response.audio.started', { run_id, turn_id: 'u1', kind: 'speech' })
    const per = 9600, start = Date.now()
    for (let i = 0, k = 0; i < pcm.length; i += per, k++) {
      const wait = start + k * 100 - 300 - Date.now()
      if (wait > 0) await new Promise((r) => setTimeout(r, wait))
      send('response.audio.context', { run_id, turn_id: 'u1', chunk_id: `${run_id}-${k}` })
      ws.send(pcm.subarray(i, i + per))
    }
    send('response.audio.done', { run_id, turn_id: 'u1' })
  }
  ws.on('message', async (data, isBinary) => {
    if (isBinary) {
      const b = Buffer.from(data)
      if (b[0] === 0x00) {
        R.audioFrames++
        let s = 0
        for (let i = 1; i + 1 < b.length; i += 2) s += Math.abs(b.readInt16LE(i))
        if (s / ((b.length - 1) / 2) > 300) R.voiced++
        if (R.voiced >= 30 && !triggered) {
          triggered = true
          send('input.transcript.done', { text: '搭子，帮我砍三根木头。', turn: '1' })
          send('input.completed', { turn: '1', outcome: 'response', run_id: 'run1' })
          send('response.function_call_arguments.done', { type: 'response.function_call_arguments.done', response_id: 'run1', item_id: 'fc1', call_id: 'call_1', name: 'collect_wood', arguments: '{"count":3}', execution_mode: 'async_effect', task_id: 'task_1', revision: 1 })
          send('output.transcript.done', { text: '好嘞，我这就去砍。', run_id: 'run1', turn_id: 'u1' })
          speak('run1', reply1)
        }
      } else if (b[0] === 0x06) {
        const ts = b.readBigUInt64LE(1)
        R.video.frames++
        if (b[9] & 1) { R.video.key++; if (R.video.firstKey === null) R.video.firstKey = R.video.frames === 1 }
        if (ts < R.video.last) R.video.monotonic = false
        R.video.last = ts
        R.video.lastSize = b.length
      }
      return
    }
    const m = JSON.parse(data.toString())
    switch (m.action) {
      case 'change_voice': send('voice_changed', { voice_name: m.voice_name }); break
      case 'attach_session': send('session_attached', { session_id: 'mock-session', memory_scope: 'session', delegation: 'none' }); break
      case 'session.update':
        R.tools = (m.session.tools || []).map((t) => `${t.name}:${t.execution_mode || 'sync'}`)
        R.persona = m.session.persona?.name
        send('session.updated', { error: '', reply_language: 'zh', tools: (m.session.tools || []).map((t) => t.name) })
        break
      case 'media.configure':
        R.configured = m
        send('media.configured', { error: '', video: { stream: { codec: 'vp8', fps: 5, bitrate_kbps: 1200, keyframe_interval_ms: 60000, max_long_side: 960 } } })
        break
      case 'video.state': R.videoState.push(m); break
      case 'conversation.item.create':
        R.toolOutput = m.item
        send('conversation.item.created', { type: 'conversation.item.created', item: { id: 'item_1', type: 'function_call_output', call_id: m.item.call_id } })
        break
      case 'response.create':
        if (m.response.call_ids) {
          R.continued = m.response.call_ids
          send('output.transcript.done', { text: '砍完啦，三根木头都在我包里。', run_id: 'run2', turn_id: 'u1' })
          speak('run2', reply2)
        } else R.nudges.push(m.response.instructions)
        break
      case 'playback.chunk.completed': case 'playback.completed': case 'playback.stopped':
        R.receipts.push(m)
        if (m.action === 'playback.completed' && m.run_id === 'run2') done()
        break
    }
  })
})

// ---------- 启动中转程序和形象页 ----------
const app = spawn('node', ['server.mjs'], { cwd: ROOT, env: { ...process.env, MOSS_URL: `ws://127.0.0.1:${MOCK_PORT}/v1/realtime?model=moss-live-1.1`, MOSS_API_KEY: 'mock-key', PORT: String(APP_PORT) } })
const appLog = []
app.stdout.on('data', (d) => appLog.push(d.toString().trim()))
app.stderr.on('data', (d) => appLog.push('ERR ' + d.toString().trim()))
await new Promise((r) => setTimeout(r, 1500))
const pw = path.join(process.env.HOME, 'Library/Caches/ms-playwright')
const shell = fs.readdirSync(pw).filter((d) => d.startsWith('chromium_headless_shell-')).sort().pop()
const browser = await chromium.launch({ executablePath: path.join(pw, shell, 'chrome-headless-shell-mac-arm64', 'chrome-headless-shell'), args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] })
const page = await browser.newPage({ viewport: { width: 720, height: 720 } })
page.on('console', (m) => appLog.push('PAGE ' + m.text()))
await page.goto(`http://127.0.0.1:${APP_PORT}/avatar.html?mic=0&screen=test`)
await new Promise((r) => setTimeout(r, 2500))
await fetch(`http://127.0.0.1:${APP_PORT}/inject`, { method: 'POST', body: userSpeech })

let taskShot = false
const timer = setInterval(async () => {
  if (!taskShot && R.toolOutput === null && R.receipts.some((r) => r.run_id === 'run1' && r.action === 'playback.completed')) {
    taskShot = true
    await page.screenshot({ path: path.join(OUT, 'task-badge.png') }).catch(() => {})
  }
}, 500)
const ok = await Promise.race([finished.then(() => true), new Promise((r) => setTimeout(() => r(false), 150000))])
clearInterval(timer)
const videoSent = await page.evaluate(() => window.__videoSent).catch(() => null)
await browser.close()
app.kill('SIGTERM')
wss.close()

const report = {
  跑通: ok,
  鉴权头: R.auth === 'Bearer mock-key',
  人设名: R.persona,
  注册的工具: R.tools,
  上行音频帧: R.audioFrames,
  模型收到的工具结果: R.toolOutput,
  按结果续答: R.continued,
  主动提醒请求: R.nudges,
  播放回执: { 片段: R.receipts.filter((r) => r.action === 'playback.chunk.completed').length, 整轮播完: R.receipts.filter((r) => r.action === 'playback.completed').map((r) => r.run_id) },
  视频: { 开启: R.videoState, 页面发出: videoSent, 服务端收到: R.video.frames, 关键帧: R.video.key, 第一帧是关键帧: R.video.firstKey, 采集时间递增: R.video.monotonic, 最后一帧字节: R.video.lastSize },
  中转程序日志: appLog,
}
fs.writeFileSync(path.join(OUT, 'e2e-report.json'), JSON.stringify(report, null, 2))
console.log(JSON.stringify(report, null, 2))
process.exit(0)
