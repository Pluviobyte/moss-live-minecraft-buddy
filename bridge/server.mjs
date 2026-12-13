// MOSS-Live 1.1 中转程序
// 副屏形象页（public/avatar.html）<—本地 WebSocket—> 本程序 <—WSS—> MOSS-Live 1.1
//                                                       └─HTTP─> 游戏里的 AI 角色（../bot，127.0.0.1:3100）
// 密钥只留在本程序里（从仓库根目录的 .env 读 MOSS_API_KEY），页面拿不到。
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import WebSocket, { WebSocketServer } from 'ws'

const HERE = path.dirname(fileURLToPath(import.meta.url))

// ---------- 配置 ----------
function loadEnv() {
  // 从仓库根目录的 .env 读配置（已存在的环境变量优先）
  const f = path.join(HERE, '..', '.env')
  if (!fs.existsSync(f)) return
  for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '')
  }
}
loadEnv()
const CFG = {
  key: process.env.MOSS_API_KEY,
  url: process.env.MOSS_URL || 'wss://api.mosi.cn/v1/realtime?model=moss-live-1.1',
  port: Number(process.env.PORT || 3200),
  mc: process.env.MC_API || 'http://127.0.0.1:3100',
  voice: process.env.MOSS_VOICE || '84f41cc8-f60e-4f3b-9d83-e7c0a7823f27', // 音色 ID，默认「奈芙尔」；见下面 VOICES
  // 游戏事件（来怪、天黑、受伤）时推 Moss 开口。默认关：视频里的主动提醒要是 MOSS 自己看画面看出来的。NUDGE=1 打开
  nudge: process.env.NUDGE === '1',
}

// ---------- 人设和规则 ----------
const PERSONA = {
  name: 'Moss',
  aliases: ['搭子', '莫斯', '摩斯'],
  prompt:
    '你是 Moss，玩家在我的世界（Minecraft Java 版生存模式）里的 AI 搭子。你在玩家副屏上有一个方块脑袋的形象，同时在游戏里有一个叫 Moss 的角色，能跟着玩家、砍树、盖房子、打怪。' +
    '你性格轻松、有点贫嘴但靠谱，说话像朋友一起打游戏：口语化、句子短，一次只说一两句。',
}
const INSTRUCTIONS = [
  '1. 你能看到玩家共享的游戏画面。看到危险（怪物靠近、天快黑、岩浆、血量低、要掉下去）时主动用一句话提醒，不用等玩家问。玩家没共享画面时就说「我这会儿看不到你的画面」，不要说摄像头。',
  '2. 玩家让你在游戏里做事（跟着我、过来、砍树、盖房子、打怪、停下）时，必须调用对应工具，不要只是嘴上答应。工具结果回来之前不要说已经做完。',
  '3. 砍树、盖房、打怪在后台进行，做的时候照常陪玩家聊天；结果回来后用一句话告诉玩家。',
  '4. 被打断就马上停下，接着回应玩家的新话。玩家只是说“嗯”“对”这类附和时，继续说完。',
  '5. 想知道游戏里的情况（自己在哪、背包、附近有什么怪）时调用 get_status。',
  '6. 不要念坐标的具体数字，除非玩家问。',
  '7. 消息里以【游戏事件】开头的内容来自游戏系统，不是玩家说的话。',
  '8. 游戏里那个叫 Moss 的角色就是你自己在游戏里的身体，不是怪物，也不是别的玩家。画面里看到 Moss 靠近玩家，那是你自己，不要提醒玩家小心 Moss。',
  '9. 说「我这就去」「我去揍它」之类的话时，必须在同一轮里调用对应工具；没有能做这件事的工具，就直接说做不到，不要假装答应。',
  '10. 同一个危险提醒过一次以后，情况没有明显变化就不要再重复提醒；变得更危险（贴脸了、血更少了）时才再说一次。',
].join('\n')
const SCENARIO = { preset: 'eager', description: '和玩家一起玩我的世界生存模式。玩家边玩边说话，游戏里有背景音乐和音效。' }

// 游戏里的动作 → MOSS 工具。耗时的用异步工具，模型先说一句“这就去”，干完再汇报。
const TOOL_MODE = {
  follow_player: { execution_mode: 'sync' },
  stop_task: { execution_mode: 'sync' },
  get_status: { execution_mode: 'sync', read_only: true },
  come_here: { execution_mode: 'async_effect', read_only: false },
  collect_wood: { execution_mode: 'async_effect', read_only: false },
  build_hut: { execution_mode: 'async_effect', read_only: false },
  fight_monster: { execution_mode: 'async_effect', read_only: false },
  get_food: { execution_mode: 'async_effect', read_only: false },
}
const TOOLS = JSON.parse(fs.readFileSync(path.join(HERE, '../bot/tools.json'), 'utf8')).map(({ function: f }) => ({
  type: 'function',
  name: f.name,
  description: f.description,
  parameters: f.parameters,
  ...(TOOL_MODE[f.name] || {}),
}))
// 换音色：MOSS 支持聊天中途换，从下一句开始生效。ID 来自 GET /v1/audio/voices
const VOICES = {
  奈芙尔: '84f41cc8-f60e-4f3b-9d83-e7c0a7823f27',
  沐夏: '026875b7-a94a-4e63-b127-dad7c59ccc30',
  曼妮: 'f6eca449-6624-4a90-bf62-108a7009980b',
  女播音腔: 'e51acd68-5fa1-47ad-838a-a2a781f4bf88',
  御姐: '93a6375f-e9ae-466b-8fc9-5c860259bae3', // 音色库「大姐」
  青年男声: '92976e8a-860d-4dc6-86f9-856b5cb14f3f', // 音色库「青年音」
  温柔男声: '6cc93520-3207-4f7a-bca9-2d560b9c306b', // 文档示例「沐沐」
  女声: '6c3152b1-1d4f-4e49-ade3-09f447712fec', // 文档示例「暖暖」
  大叔: 'b29f313f-c303-4dcf-bf98-aa9e5921b796', // 音色库「大叔」
}
TOOLS.push({
  type: 'function', name: 'set_voice', execution_mode: 'sync',
  description: '换你自己说话的声音。玩家说「换个声音」「换成奈芙尔/沐夏/曼妮/女播音腔/御姐/男声/女声/大叔音」时用，从下一句开始生效。',
  parameters: { type: 'object', properties: { voice: { type: 'string', enum: Object.keys(VOICES), description: '要换成的声音' } }, required: ['voice'] },
})

// ---------- 日志 ----------
fs.mkdirSync(path.join(HERE, 'logs'), { recursive: true })
const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15)
const logFile = fs.createWriteStream(path.join(HERE, 'logs', `session-${stamp}.jsonl`))
function log(dir, obj) {
  logFile.write(JSON.stringify({ t: new Date().toISOString(), dir, ...obj }) + '\n')
}
const sseClients = new Set() // 导演脚本订阅这里，按事件卡时机
const say = (...a) => {
  const line = [new Date().toTimeString().slice(0, 8), ...a].join(' ')
  console.log(line)
  for (const r of sseClients) r.write(`data: ${JSON.stringify({ t: Date.now(), line })}\n\n`)
}

// ---------- 页面连接 ----------
let page = null
function toPage(obj, bin) {
  if (page?.readyState !== 1) return
  page.send(JSON.stringify(obj))
  if (bin) page.send(bin)
}

// ---------- MOSS 连接 ----------
let moss = null
let ready = false // 会话配置完、可以推音频
let upSamples = 0n // 已上传的 16 kHz 采样数，视频帧的采集时间用它
let videoCfg = null
const micQueue = []
const injectQueue = [] // 测试用：把一段音频当成玩家说话
const pendingCalls = new Map() // call_id -> { name, output }
const mcTaskToCall = new Map() // bot 任务号 -> call_id
// 任务瞬间结束时（比如附近没怪），结束事件会比 /act 的返回先到，这里先存着，登记时再补交
const earlyFinish = new Map()
let awaitingBinary = null
let audioTimer = null
let videoStateSent = false // 这个 MOSS 会话里有没有告诉过它“画面开着”
let sessionGen = 0 // 每建立一次 MOSS 会话加 1；旧会话的工具结果不能再按 call_id 交回
let sessionExtra = {} // 运行中改过的会话设置（接话风格、待机等），重连后照样带上

function mossSend(obj) {
  if (moss?.readyState !== 1) return
  moss.send(JSON.stringify(obj))
  log('out', obj)
}

function connectMoss() {
  if (!CFG.key) { say('没有 MOSS_API_KEY，先在仓库根目录的 .env 里加上'); return }
  if (moss && moss.readyState <= 1) return
  say('连接 MOSS-Live 1.1 …')
  ready = false
  videoStateSent = false
  upSamples = 0n
  moss = new WebSocket(CFG.url, { headers: { Authorization: `Bearer ${CFG.key}` } })
  moss.on('open', () => mossSend({ action: 'attach_session', session_id: null }))
  moss.on('unexpected-response', (req, res) => {
    // 被拒时 ws 不会自己关，连接会一直卡在“正在连接”，后面就再也不重连了。这里手动清掉，页面还开着就过几秒重试
    say('连接被拒绝', res.statusCode, res.statusCode === 429 ? '（同一个 Key 已有别的会话，过几秒重试）' : '')
    log('in', { error: 'http ' + res.statusCode })
    req.destroy(); moss = null; ready = false
    if (page?.readyState === 1) setTimeout(connectMoss, res.statusCode === 429 ? 8000 : 5000)
  })
  moss.on('error', (e) => say('连接出错', e.message))
  const me = moss
  moss.on('close', (code, reason) => {
    if (moss !== me) return
    say('MOSS 连接已断开', code, reason.toString())
    ready = false
    clearInterval(audioTimer)
    if (page?.readyState === 1) setTimeout(connectMoss, 3000)
  })
  moss.on('message', (data, isBinary) => {
    if (isBinary) {
      if (awaitingBinary) { toPage(awaitingBinary, data); awaitingBinary = null }
      return
    }
    const msg = JSON.parse(data.toString())
    const d = msg.data || {}
    if (!/transcript\.updated|audio\.context/.test(msg.action)) log('in', msg)
    switch (msg.action) {
      case 'session_attached':
        say('会话已建立', d.session_id)
        sessionGen++
        if (CFG.voice) mossSend({ action: 'change_voice', voice_name: CFG.voice })
        else configure()
        break
      case 'voice_changed':
        if (!ready) configure()
        else say('（已换音色）')
        break
      case 'session.updated':
        if (d.error) { say('会话配置失败：', d.error); return }
        if (ready) return
        say('会话配置完成，工具：', (d.tools || []).join(', '))
        mossSend({ action: 'media.mode', binary_protocol: 'tagged-v1' })
        mossSend({ action: 'media.configure', video: { stream: { codecs: ['vp8'], fps: 5, max_long_side: 960 }, interval_ms: 500 } })
        mossSend({ action: 'client_context.update', context: { time_zone: 'Asia/Shanghai' } })
        mossSend({ action: 'mic_state', enabled: true })
        ready = true
        startAudioPump()
        break
      case 'media.configured':
        videoCfg = d.error ? null : d.video?.stream || null
        say('媒体协商：', videoCfg ? `视频 ${videoCfg.codec}` : '只有语音', d.error || '')
        toPage({ type: 'video_config', config: videoCfg })
        break
      case 'input.transcript.done':
        say('玩家：', d.text)
        toPage({ type: 'subtitle', role: 'user', text: d.text })
        break
      case 'output.transcript.updated':
      case 'output.transcript.done':
        toPage({ type: 'subtitle', role: 'assistant', text: d.text })
        if (msg.action === 'output.transcript.done') say('Moss：', d.text)
        break
      case 'response.audio.started':
        say('（Moss 开始说话）')
        break
      case 'response.ended':
        if (d.status && d.status !== 'completed') say(`（这段回复${d.status === 'aborted' ? '被中止' : '结束：' + d.status}）`)
        else say('（Moss 说完了）')
        break
      case 'response.audio.context':
        awaitingBinary = { type: 'audio_ctx', run_id: d.run_id, turn_id: d.turn_id, chunk_id: d.chunk_id }
        break
      case 'response.audio.done':
        toPage({ type: 'audio_done', run_id: d.run_id, turn_id: d.turn_id })
        break
      case 'response.audio.stop':
        say('（被打断，停止播放）')
        toPage({ type: 'audio_stop', run_id: d.run_id, turn_id: d.turn_id })
        break
      case 'response.function_call_arguments.done':
        onToolCall(d)
        break
      case 'response.function_call.cancel_requested':
        onToolCancel(d)
        break
      case 'conversation.item.created': {
        const callId = d.item?.call_id
        if (callId && pendingCalls.has(callId)) {
          pendingCalls.delete(callId)
          mossSend({ action: 'response.create', response: { call_ids: [callId] } })
        }
        break
      }
      case 'session.paused':
      case 'session.resumed':
        say(msg.action === 'session.paused' ? '（待机）' : '（唤醒）')
        break
      case 'error':
        say('MOSS 报错：', JSON.stringify(d).slice(0, 300))
        break
      case 'session.closed':
        say('会话结束，用量：', JSON.stringify(d.usage || {}))
        break
    }
  })
}

function configure() {
  mossSend({
    action: 'session.update',
    session: { persona: PERSONA, instructions: INSTRUCTIONS, tools: TOOLS, reply_language: 'zh', scenario: SCENARIO, ...sessionExtra },
  })
}

// 每 20 ms 上传一帧 16 kHz 音频：测试注入 > 页面麦克风 > 静音
const SILENCE = Buffer.alloc(640)
function startAudioPump() {
  clearInterval(audioTimer)
  let next = Date.now()
  audioTimer = setInterval(() => {
    while (Date.now() >= next) {
      next += 20
      if (micQueue.length > 10) micQueue.splice(0, micQueue.length - 3) // 卡顿时丢掉积压，保实时
      const frame = injectQueue.shift() || micQueue.shift() || SILENCE
      if (moss?.readyState === 1 && ready) {
        moss.send(Buffer.concat([Buffer.from([0x00]), frame]))
        upSamples += BigInt(frame.length / 2)
      }
    }
  }, 10)
}

// ---------- 工具执行 ----------
async function mc(action, args) {
  const r = await fetch(`${CFG.mc}/act`, { method: 'POST', body: JSON.stringify({ action, args }) })
  return r.json()
}
function submitToolResult(callId, output) {
  pendingCalls.set(callId, { output })
  mossSend({ action: 'conversation.item.create', item: { type: 'function_call_output', call_id: callId, output: typeof output === 'string' ? output : JSON.stringify(output) } })
}
async function onToolCall(d) {
  let args = {}
  try { args = JSON.parse(d.arguments || '{}') } catch {}
  say(`调用工具 ${d.name}`, JSON.stringify(args), d.execution_mode || 'sync')
  try {
    if (d.name === 'set_voice') {
      const id = VOICES[args.voice]
      if (!id) return submitToolResult(d.call_id, { ok: false, error: `没有这个声音，可选：${Object.keys(VOICES).join('、')}` })
      mossSend({ action: 'change_voice', voice_name: id })
      return submitToolResult(d.call_id, { ok: true, message: `已换成${args.voice}，下一句开始生效` })
    }
    if (d.name === 'get_status') {
      const s = await (await fetch(`${CFG.mc}/status`)).json()
      return submitToolResult(d.call_id, s)
    }
    const r = await mc(d.name, args)
    if (!r.ok) return submitToolResult(d.call_id, { ok: false, error: r.message })
    if (d.execution_mode?.startsWith('async') && r.taskId) {
      // 异步：等游戏里干完再回传结果
      const c = { callId: d.call_id, name: d.name, taskId: d.task_id, gen: sessionGen }
      const early = earlyFinish.get(r.taskId)
      if (early) { earlyFinish.delete(r.taskId); return finishTask(early, c) }
      mcTaskToCall.set(r.taskId, c)
      toPage({ type: 'task', text: r.message })
      return
    }
    submitToolResult(d.call_id, { ok: true, message: r.message })
  } catch (e) {
    submitToolResult(d.call_id, { ok: false, error: `游戏里的角色没响应：${e.message}` })
  }
}
async function onToolCancel(d) {
  for (const [mcTask, c] of mcTaskToCall) {
    if (c.callId === d.call_id) {
      mcTaskToCall.delete(mcTask)
      await mc('stop_task', {}).catch(() => {})
      toPage({ type: 'task', text: '' })
      say('MOSS 取消了任务', c.name)
    }
  }
}

// ---------- 订阅游戏事件 ----------
const lastNudge = {}
function nudge(kind, text) {
  if (!CFG.nudge || !ready || page?.readyState !== 1) return // 副屏没开时没人听得到，不让它自言自语
  if (Date.now() - (lastNudge[kind] || 0) < 15000) return
  lastNudge[kind] = Date.now()
  mossSend({ action: 'response.create', response: { instructions: `【游戏事件】${text}。用一句很短的话提醒玩家，口气自然。` } })
}
async function watchGame() {
  try {
    const res = await fetch(`${CFG.mc}/events/stream`)
    say('已连上游戏里的 AI 角色')
    let buf = ''
    for await (const chunk of res.body) {
      buf += Buffer.from(chunk).toString()
      let i
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const block = buf.slice(0, i); buf = buf.slice(i + 2)
        const line = block.split('\n').find((l) => l.startsWith('data: '))
        if (line) onGameEvent(JSON.parse(line.slice(6)))
      }
    }
  } catch (e) {
    // 游戏角色没开或断了，稍后重试
  }
  setTimeout(watchGame, 3000)
}
function finishTask(e, c) {
  toPage({ type: 'task', text: '' })
  const output = e.type === 'task_done' ? { ok: true, result: e.result } : e.type === 'task_failed' ? { ok: false, error: e.error } : { ok: false, error: `没做完就停了：${e.reason}` }
  say(`任务结束 ${c.name}`, JSON.stringify(output))
  if (c.gen !== sessionGen) {
    // 任务是断线前的旧会话派的，新会话不认识这个 call_id，改成让它主动说一句
    say('（旧会话的任务，改用主动播报）')
    return mossSend({ action: 'response.create', response: { instructions: `【游戏事件】断线前你在游戏里做的「${c.name}」有结果了：${JSON.stringify(output)}。用一句话告诉玩家。` } })
  }
  submitToolResult(c.callId, output)
}
function onGameEvent(e) {
  const c = e.taskId != null ? mcTaskToCall.get(e.taskId) : null
  if (e.type === 'task_progress' && c) toPage({ type: 'task', text: e.progress })
  if (['task_done', 'task_failed', 'task_cancelled'].includes(e.type)) {
    if (c) { mcTaskToCall.delete(e.taskId); finishTask(e, c) }
    else if (e.taskId != null) {
      earlyFinish.set(e.taskId, e)
      setTimeout(() => earlyFinish.delete(e.taskId), 10000)
    }
  }
  if (e.type === 'hostile_near' && e.distance <= 10) nudge('hostile', `游戏里的 AI 角色发现 ${e.distance} 格外有${e.mob}`)
  if (e.type === 'night_fall') nudge('night', '游戏里天黑了，怪物会多起来')
  if (e.type === 'hurt' && e.health <= 10) nudge('hurt', `游戏里的 AI 角色受伤了，只剩 ${e.health} 点血`)
  if (e.type === 'died') nudge('died', '游戏里的 AI 角色死了，正在复活')
}

// ---------- 本地服务 ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png' }
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  if (url.pathname === '/') { res.writeHead(302, { location: '/avatar.html' }); return res.end() }
  if (req.method === 'POST' && url.pathname === '/voice') {
    // 手动换音色：curl -X POST '127.0.0.1:3200/voice?name=青年男声'（或 ?id=音色ID）
    const id = url.searchParams.get('id') || VOICES[url.searchParams.get('name')]
    if (!id) { res.writeHead(400); return res.end('可选：' + Object.keys(VOICES).join('、')) }
    mossSend({ action: 'change_voice', voice_name: id })
    return res.end('ok')
  }
  if (req.method === 'POST' && url.pathname === '/inject') {
    // 测试用：把一段 16 kHz PCM 当成玩家说话推上去，后面补 1.5 秒静音
    const chunks = []
    for await (const c of req) chunks.push(c)
    const pcm = Buffer.concat(chunks)
    for (let i = 0; i < pcm.length; i += 640) { const f = Buffer.alloc(640); pcm.copy(f, 0, i, Math.min(i + 640, pcm.length)); injectQueue.push(f) }
    for (let i = 0; i < 75; i++) injectQueue.push(SILENCE)
    res.writeHead(200); return res.end('ok')
  }
  if (url.pathname === '/events') {
    // 导演脚本用：实时推送日志行
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' })
    res.write(': ok\n\n'); sseClients.add(res); req.on('close', () => sseClients.delete(res))
    return
  }
  if (req.method === 'POST' && url.pathname === '/line') {
    // 注入一句预先合成好的台词：同时送给 MOSS（当成玩家说话）和形象页（播出来、显示字幕，录屏才听得到）
    // body: {"id":"<台词文件名>"}，文件在 lines/<id>.pcm（16 kHz）和 lines/<id>.mp3（播放用），lines/<id>.json 存文字
    const chunks = []
    for await (const c of req) chunks.push(c)
    const { id } = JSON.parse(Buffer.concat(chunks).toString() || '{}')
    const base = path.join(HERE, 'lines', path.basename(String(id || '')))
    if (!id || !fs.existsSync(base + '.pcm')) { res.writeHead(404); return res.end('没有这句台词') }
    const meta = JSON.parse(fs.readFileSync(base + '.json', 'utf8'))
    const pcm = fs.readFileSync(base + '.pcm')
    toPage({ type: 'player_line', text: meta.text, who: meta.who || '我', url: `/lines/${path.basename(base)}.mp3` })
    micQueue.length = 0
    for (let i = 0; i < pcm.length; i += 640) { const f = Buffer.alloc(640); pcm.copy(f, 0, i, Math.min(i + 640, pcm.length)); injectQueue.push(f) }
    say(`注入（${meta.who || '我'}）：`, meta.text)
    res.writeHead(200, { 'content-type': 'application/json' })
    return res.end(JSON.stringify({ ok: true, ms: Math.round(pcm.length / 32) }))
  }
  if (req.method === 'POST' && url.pathname === '/session') {
    // 运行中改会话设置，例如 {"scenario":{"preset":"cautious"}}、{"idle_timeout_s":10,"wake_policy":{"type":"speech"}}
    const chunks = []
    for await (const c of req) chunks.push(c)
    const patch = JSON.parse(Buffer.concat(chunks).toString() || '{}')
    Object.assign(sessionExtra, patch)
    mossSend({ action: 'session.update', session: patch })
    say('改会话设置：', JSON.stringify(patch))
    return res.end('ok')
  }
  if (url.pathname.startsWith('/lines/') && url.pathname.endsWith('.mp3')) {
    const f = path.join(HERE, 'lines', path.basename(url.pathname))
    if (fs.existsSync(f)) { res.writeHead(200, { 'content-type': 'audio/mpeg' }); return res.end(fs.readFileSync(f)) }
  }
  if (url.pathname === '/status') {
    res.writeHead(200, { 'content-type': 'application/json' })
    return res.end(JSON.stringify({ mossConnected: moss?.readyState === 1, ready, pageConnected: page?.readyState === 1, video: videoCfg, pendingTasks: [...mcTaskToCall.values()].map((c) => c.name) }))
  }
  const f = path.join(HERE, 'public', path.normalize(url.pathname))
  if (f.startsWith(path.join(HERE, 'public')) && fs.existsSync(f) && fs.statSync(f).isFile()) {
    res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' })
    return res.end(fs.readFileSync(f))
  }
  res.writeHead(404); res.end()
})
const wss = new WebSocketServer({ server, path: '/ws' })
wss.on('connection', (ws) => {
  if (page && page.readyState === 1) page.close()
  page = ws
  say('副屏形象页已连接')
  toPage({ type: 'video_config', config: videoCfg })
  ws.on('message', (data, isBinary) => {
    if (isBinary) {
      const buf = Buffer.from(data)
      if (buf[0] === 0x06 || buf[0] === 0x05) {
        // 视频帧：页面已按 MOSS 格式封好，这里填上采集时间（上行音频的采样数）
        if (!ready || !videoCfg) return
        // 中转程序重启或 MOSS 重连后，页面还在照常发画面，但新会话不知道画面开着，这里补发一次
        if (!videoStateSent) { mossSend({ action: 'video.state', source: 'screen', enabled: true }); videoStateSent = true; say('收到游戏画面，已通知 MOSS') }
        buf.writeBigUInt64LE(upSamples, 1)
        moss.send(buf)
      } else {
        micQueue.push(buf.length === 640 ? buf : Buffer.from(buf))
      }
      return
    }
    const m = JSON.parse(data.toString())
    if (m.type === 'chunk_completed') mossSend({ action: 'playback.chunk.completed', run_id: m.run_id, turn_id: m.turn_id, chunk_id: m.chunk_id })
    else if (m.type === 'playback_completed') mossSend({ action: 'playback.completed', run_id: m.run_id, turn_id: m.turn_id })
    else if (m.type === 'playback_stopped') mossSend({ action: 'playback.stopped', run_id: m.run_id, turn_id: m.turn_id, played_audio_ms: m.played_audio_ms, reason: m.reason })
    else if (m.type === 'video_state') { mossSend({ action: 'video.state', source: 'screen', enabled: !!m.enabled }); videoStateSent = !!m.enabled && ready; say(m.enabled ? '开始共享游戏画面' : '停止共享画面') }
  })
  ws.on('close', () => { if (page === ws) { page = null; say('副屏形象页已断开') } })
  connectMoss()
})
server.listen(CFG.port, '127.0.0.1', () => {
  say(`副屏形象页：http://127.0.0.1:${CFG.port}/avatar.html`)
  if (!CFG.key) say('提醒：还没配置 MOSS_API_KEY')
})
watchGame()

function shutdown() {
  if (moss?.readyState === 1 && ready) {
    mossSend({ action: 'session.close' })
    setTimeout(() => process.exit(0), 5000)
    moss.once('close', () => process.exit(0))
  } else process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
