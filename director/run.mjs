// 导演脚本：按剧本把「我」的台词注入给 MOSS，同时控制游戏（时间、刷怪、传送），可选同时全屏录制。
// 用法：node run.mjs scenes/01-语义打断和断点续说.json [--rec] [--dry]
//   --rec  开录全屏（含系统声音），剧本跑完自动停，文件在 director/recordings/
//   --dry  只合成台词、检查剧本，不注入
// 台词用 MiniMax 合成（MINIMAX_VOICE_ID，可以是你自己的克隆音色），朋友的台词用另一个系统音色。合成结果缓存在 ../bridge/lines/
//
// 剧本是一个步骤数组，每步一种：
//   {"mark": "说明"}                         记一个时间点，剪辑时用
//   {"say": "台词", "who": "我|朋友"}         注入一句台词，默认等它念完再往下走；加 "nowait": true 不等
//   {"wait": 秒}                             干等
//   {"until": "正则", "timeout": 秒}           等中转日志里出现匹配的一行（从上一步开始算；"from":"now" 从这步开始算，"from":"say" 从上一句台词开始算，"from":"scene" 从本场开头算）
//   {"mc": "time set night"}                 发服务器控制台命令；{P} 换成玩家名（环境变量 PLAYER，默认 Steve）
//   {"session": {...}}                       改 MOSS 会话设置，例如 {"scenario":{"preset":"cautious"}}
// 镜头（见 镜头.mjs，要游戏在最前面）：
//   {"face": "zombie", "ms": 700}            平滑转头看向最近的僵尸 / "Moss" / [x,y,z]
//   {"track": "Moss", "secs": 10, "bg": true} 跟拍；bg 表示放后台继续往下走，{"track": "stop"} 停
//   {"walk": "w", "secs": 2, "sprint": false} 走；{"approach": "Moss", "stop": 3} 边看边走到它旁边
//   {"look": [dx, dy, ms]}                   直接转视角（鼠标单位，0.15 度/单位）
//   {"key": "tap f5"}                        按键；{"view": "first|back|front"} 切视角
//   {"shot": "说明"}                          截一张图到 记录/截图/，事后复查画面
// 可以一次跑多个剧本：node run.mjs scenes/a.json scenes/b.json --rec   中间不停录，整个过程一条录屏
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { execFileSync, spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ENG = path.dirname(HERE)
const LINES = path.join(ENG, 'bridge', 'lines')
const BRIDGE = 'http://127.0.0.1:3200'
const env = (file, key) => process.env[key] || (!fs.existsSync(file) ? '' : fs.readFileSync(file, 'utf8').split('\n').find((l) => l.startsWith(key + '=')) || '').split('=').slice(1).join('=').trim().replace(/^['"]|['"]$/g, '')
const VOICE_ME = env(path.join(ENG, '.env'), 'MINIMAX_VOICE_ID') // 「我」的音色
const VOICE_FRIEND = 'female-shaonv' // 旁边朋友：MiniMax 系统音色
const SPEED = 1.1
const PLAYER = process.env.PLAYER || 'Steve' // 剧本里的 {P} 换成玩家的游戏名

const args = process.argv.slice(2)
const scriptFiles = args.filter((a) => !a.startsWith('--'))
const REC = args.includes('--rec'), DRY = args.includes('--dry'), NOIDLE = args.includes('--now')
if (!scriptFiles.length) { console.log('用法：node run.mjs scenes/xx.json [更多剧本…] [--rec] [--dry] [--now]'); process.exit(1) }
const steps = scriptFiles.flatMap((f) => JSON.parse(fs.readFileSync(path.resolve(f), 'utf8')))
const name = scriptFiles.length > 1 ? `全程-${scriptFiles.length}场` : path.basename(scriptFiles[0], '.json')
const cam = await import('./镜头.mjs')
const SHOTS = path.join(HERE, '记录', '截图', `${name}-${new Date().toTimeString().slice(0, 8).replace(/:/g, '')}`)
let shotN = 0
const t0 = Date.now()
const ts = () => ((Date.now() - t0) / 1000).toFixed(1).padStart(6)
const out = []
const note = (...a) => { const l = `${ts()}s  ${a.join(' ')}`; console.log(l); out.push(l) }

// ---------- 合成台词 ----------
async function synth(text, who) {
  const voice = who === '朋友' ? VOICE_FRIEND : VOICE_ME
  const id = crypto.createHash('md5').update(`${text}|${voice}|${SPEED}`).digest('hex').slice(0, 12)
  const base = path.join(LINES, id)
  if (fs.existsSync(base + '.pcm')) return id
  const key = env(path.join(ENG, '.env'), 'MINIMAX_API_KEY')
  const r = await (await fetch('https://api.minimax.io/v1/t2a_v2', {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: JSON.stringify({ model: 'speech-2.8-hd', text, stream: false, language_boost: 'Chinese',
      voice_setting: { voice_id: voice, speed: SPEED, vol: 1, pitch: 0 },
      audio_setting: { sample_rate: 44100, bitrate: 128000, format: 'mp3', channel: 1 } }),
  })).json()
  if (r.base_resp?.status_code !== 0) throw new Error(`合成失败：${text} ${JSON.stringify(r.base_resp)}`)
  fs.writeFileSync(base + '.mp3', Buffer.from(r.data.audio, 'hex'))
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', base + '.mp3', '-ac', '1', '-ar', '16000', '-f', 's16le', base + '.pcm'])
  fs.writeFileSync(base + '.json', JSON.stringify({ text, who: who || '我' }))
  return id
}

// 发给中转的请求：每次新连接 + 失败重试（fetch 复用连接时偶尔会被对方关掉，整场就断了）
async function bridge(pathname, body) {
  const http = await import('node:http')
  for (let i = 0; ; i++) {
    try {
      return await new Promise((ok, fail) => {
        const req = http.request(`${BRIDGE}${pathname}`, { method: body === undefined ? 'GET' : 'POST', agent: false }, (res) => {
          let d = ''; res.on('data', (c) => (d += c)); res.on('end', () => { try { ok(JSON.parse(d)) } catch { ok(d) } })
        })
        req.on('error', fail); req.setTimeout(10000, () => req.destroy(new Error('超时')))
        req.end(body === undefined ? undefined : JSON.stringify(body))
      })
    } catch (e) { if (i >= 4) throw e; await new Promise((r) => setTimeout(r, 500)) }
  }
}

// ---------- 订阅中转日志 ----------
const events = [] // {t, line}
let waiters = []
// 用 node:http 读事件流（fetch 有 5 分钟没数据就断的限制，长场次会崩）
async function subscribe() {
  const http = await import('node:http')
  await new Promise((ok, fail) => {
    const req = http.get(`${BRIDGE}/events`, (res) => {
      ok()
      let buf = ''
      res.on('data', (c) => {
        buf += c.toString()
        let i
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const b = buf.slice(0, i); buf = buf.slice(i + 2)
          const l = b.split('\n').find((x) => x.startsWith('data: '))
          if (!l) continue
          const e = JSON.parse(l.slice(6)); events.push(e)
          out.push(`${ts()}s  │ ${e.line}`)
          waiters = waiters.filter((w) => !(w.re.test(e.line) && e.t >= w.since && (w.resolve(e), true)))
        }
      })
      res.on('end', () => { note('⚠ 中转事件流断了，重连'); setTimeout(() => subscribe().catch(() => {}), 1000) })
    })
    req.on('error', fail)
  })
}
function until(re, since, timeoutS) {
  const hit = events.find((e) => e.t >= since && re.test(e.line))
  if (hit) return Promise.resolve(hit)
  return new Promise((resolve, reject) => {
    const w = { re, since, resolve }
    waiters.push(w)
    setTimeout(() => { waiters = waiters.filter((x) => x !== w); reject(new Error(`等了 ${timeoutS} 秒没等到：${re}`)) }, timeoutS * 1000)
  })
}

// ---------- 录屏 ----------
let rec = null
function startRec() {
  const dir = path.join(HERE, 'recordings'); fs.mkdirSync(dir, { recursive: true })
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 13).replace('T', '-')
  const file = path.join(dir, `${name}-${stamp}.mov`)
  // 录之前把游戏窗口切到最前面
  try { cam.front() } catch {}
  rec = spawn(path.join(HERE, 'mossrec'), [file], { stdio: ['ignore', 'pipe', 'inherit'] })
  rec.stdout.on('data', (d) => note('录屏', d.toString().trim()))
  rec.file = file
  return new Promise((r) => setTimeout(r, 1500))
}
function stopRec() {
  if (!rec) return Promise.resolve()
  return new Promise((r) => { rec.on('exit', r); rec.kill('SIGINT'); setTimeout(() => { rec.kill('SIGKILL'); r() }, 15000) })
}

// ---------- 主流程 ----------
for (const s of steps) if (s.say) s.id = await synth(s.say, s.who)
console.log(`剧本「${name}」：${steps.length} 步，台词已合成`)
if (DRY) process.exit(0)
const st = await bridge('/status')
if (!st.ready || !st.pageConnected) { console.log('中转没就绪：', JSON.stringify(st)); process.exit(1) }
// 同一个 MOSS 会话会记住上一遍的事（比如“小屋早就盖好了”），每遍都要新会话：先 bridge/stop.sh + start.sh；--reuse 才允许接着用
{
  const LOGS = path.join(HERE, '..', 'bridge', 'logs')
  const latest = fs.readdirSync(LOGS).filter((f) => f.endsWith('.jsonl')).sort().pop()
  const used = latest && /"action":"input\.transcript\.done"/.test(fs.readFileSync(path.join(LOGS, latest), 'utf8'))
  if (used && !process.argv.includes('--reuse')) { console.log('当前 MOSS 会话已经用过（会串上一遍的记忆）。先重启中转：bridge/stop.sh && bridge/start.sh；确实要接着用加 --reuse'); process.exit(1) }
}
await subscribe()
// 等用户不在用电脑（30 秒没碰鼠标键盘）再接管前台；--now 跳过
if (!NOIDLE) {
  let told = false
  while (cam.idleSecs() < 30) { if (!told) { console.log('等你不用电脑（30 秒没碰鼠标键盘）再开始……'); told = true } await new Promise((r) => setTimeout(r, 2000)) }
}
const imeBefore = cam.keys('ime') // 切英文输入法，防止按键被拼音输入法吃掉，跑完切回
cam.front(); await new Promise((r) => setTimeout(r, 800))
cam.keys('tap', 'e'); await new Promise((r) => setTimeout(r, 600)); cam.keys('tap', 'esc'); await new Promise((r) => setTimeout(r, 400))
fs.mkdirSync(SHOTS, { recursive: true })
if (REC) await startRec()
const bg = []
let lastSayAt = Date.now()
let since = Date.now()
let sceneAt = Date.now()
try {
  for (const s of steps) {
    const stepStart = Date.now()
    if (s.mark) { sceneAt = stepStart; note('▶', s.mark) }
    else if (s.say) {
      lastSayAt = Date.now()
      const r = await bridge('/line', { id: s.id })
      note(`🗣 ${s.who || '我'}：${s.say}`)
      if (!s.nowait) await new Promise((res) => setTimeout(res, r.ms + 300))
    } else if (s.wait != null) await new Promise((res) => setTimeout(res, s.wait * 1000))
    else if (s.until) {
      // 等不到不停整场（整个过程一条录屏），记下来继续；"hard": true 才中止
      const from = s.from === 'now' ? stepStart : s.from === 'say' ? lastSayAt : s.from === 'scene' ? sceneAt : since
      try { const e = await until(new RegExp(s.until), from, s.timeout || 30); note('✓ 等到', e.line) }
      catch (err) { if (s.hard) throw err; note('… 没等到（继续）', s.until) }
    } else if (s.mc) {
      const cmd = s.mc.replaceAll('{P}', PLAYER)
      execFileSync(path.join(ENG, 'server', 'cmd.sh'), [cmd]); note('⛏', cmd)
    } else if (s.session) {
      await bridge('/session', s.session); note('⚙ 会话设置', JSON.stringify(s.session))
    } else if (s.face) { note('🎥 看向', JSON.stringify(s.face)); await cam.face(s.face, s.ms || 700, s) }
    else if (s.track) {
      if (s.track === 'stop') { cam.stopTrack(); note('🎥 停止跟拍') }
      else { note('🎥 跟拍', s.track, s.secs + 's'); const p = cam.track(s.track, s.secs || 10, s); if (s.bg) bg.push(p); else await p }
    } else if (s.walk) { note('🚶 走', s.walk, s.secs + 's'); await cam.walk(s.walk, s.secs || 1, s) }
    else if (s.approach) { note('🚶 走向', s.approach); await cam.approach(s.approach, s.stop || 3, s.max || 8) }
    else if (s.look) { cam.keys('look', ...s.look) }
    else if (s.key) { cam.keys(...s.key.split(' ')) }
    else if (s.view) { await cam.setView(s.view); note('🎥 视角', s.view) }
    else if (s.shot) {
      const f = path.join(SHOTS, `${String(++shotN).padStart(2, '0')}-${s.shot}.jpg`); cam.shot(f); note('📷', path.basename(f))
    }
    if (!cam.inFront() && REC) { note('⚠ 游戏不在最前面，切回来'); try { cam.front() } catch {} }
    since = stepStart
  }
  note('剧本跑完')
} catch (e) {
  note('✗', e.message)
} finally {
  cam.stopTrack(); await cam.setView('first').catch(() => {})
  await new Promise((r) => setTimeout(r, 1500))
  await stopRec()
  try { cam.keys('ime', imeBefore) } catch {}
  const logDir = path.join(HERE, '记录'); fs.mkdirSync(logDir, { recursive: true })
  const f = path.join(logDir, `${name}-${new Date().toTimeString().slice(0, 8).replace(/:/g, '')}.log`)
  fs.writeFileSync(f, (rec ? `录屏：${rec.file}\n` : '') + out.join('\n') + '\n')
  console.log('记录：', f)
  process.exit(0)
}
