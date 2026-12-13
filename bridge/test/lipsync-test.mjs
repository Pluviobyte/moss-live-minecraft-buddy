// 口型验证（不需要 MOSS Key，全程后台）：
// 模拟 MOSS 下发 48 kHz PCM 语音块，用无头浏览器打开副屏形象页，
// 第 1 轮完整播完，第 2 轮播到一半发「停止播放」，测嘴多久合上、回执对不对。
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { WebSocketServer } from 'ws'
import { chromium } from 'playwright-core'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..')
const OUT = path.join(HERE, 'output')
fs.mkdirSync(OUT, { recursive: true })
const PORT = 3299
const CHUNK_MS = 100
const LEAD_MS = 300
const STOP_AFTER_MS = 1800

// 1. 用系统语音生成两句测试语音，转成 48 kHz 单声道 PCM
function tts(text, name) {
  const aiff = path.join(OUT, name + '.aiff')
  const raw = path.join(OUT, name + '.pcm')
  execFileSync('say', ['-v', 'Flo (Chinese (China mainland))', '-o', aiff, text])
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', aiff, '-ac', '1', '-ar', '48000', '-f', 's16le', raw])
  fs.unlinkSync(aiff)
  return fs.readFileSync(raw)
}
const say1 = tts('天快黑了，我们先回去把小屋的门堵上，再出来挖矿。', 'say1')
const say2 = tts('合成工作台需要四块木板，放在工作台的格子里，然后再做一把木镐，就可以去挖石头了。', 'say2')

// 2. 本地服务：页面 + WebSocket
const server = http.createServer((req, res) => {
  const f = path.join(ROOT, 'public', new URL(req.url, 'http://x').pathname)
  if (fs.existsSync(f) && fs.statSync(f).isFile()) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(fs.readFileSync(f)) }
  else { res.writeHead(404); res.end() }
})
const wss = new WebSocketServer({ server, path: '/ws' })
const receipts = []
const sendLog = []
let t0 = 0
const ms = () => Date.now() - t0

async function streamRun(ws, pcm, run_id, stopAfterMs = null) {
  const bytesPerChunk = (48000 * 2 * CHUNK_MS) / 1000
  const chunks = []
  for (let i = 0; i < pcm.length; i += bytesPerChunk) chunks.push(pcm.subarray(i, i + bytesPerChunk))
  const start = Date.now()
  let sent = 0
  for (let i = 0; i < chunks.length; i++) {
    // 按实时速度发，最多提前 LEAD_MS
    const due = start + i * CHUNK_MS - LEAD_MS
    const wait = due - Date.now()
    if (wait > 0) await new Promise((r) => setTimeout(r, wait))
    if (stopAfterMs !== null && Date.now() - start >= stopAfterMs) break
    ws.send(JSON.stringify({ type: 'audio_ctx', run_id, turn_id: 't1', chunk_id: `${run_id}-c${i}` }))
    ws.send(chunks[i])
    sent++
  }
  if (stopAfterMs !== null) {
    const wait = start + stopAfterMs - Date.now()
    if (wait > 0) await new Promise((r) => setTimeout(r, wait))
    sendLog.push({ t: ms(), type: 'stop_sent', run_id })
    ws.send(JSON.stringify({ type: 'audio_stop', run_id, turn_id: 't1' }))
  } else {
    ws.send(JSON.stringify({ type: 'audio_done', run_id, turn_id: 't1' }))
  }
  return { total: chunks.length, sent }
}

const result = await new Promise((resolve) => {
  server.listen(PORT, '127.0.0.1', async () => {
    const exe = fs.readdirSync(path.join(process.env.HOME, 'Library/Caches/ms-playwright'))
      .filter((d) => d.startsWith('chromium_headless_shell-')).sort().pop()
    const browser = await chromium.launch({
      executablePath: path.join(process.env.HOME, 'Library/Caches/ms-playwright', exe, 'chrome-headless-shell-mac-arm64', 'chrome-headless-shell'),
      args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'],
    })
    const page = await browser.newPage({ viewport: { width: 720, height: 720 } })
    wss.on('connection', async (ws) => {
      ws.on('message', (d, bin) => { if (!bin) receipts.push({ t: ms(), ...JSON.parse(d.toString()) }) })
      t0 = Date.now()
      await new Promise((r) => setTimeout(r, 800))
      ws.send(JSON.stringify({ type: 'subtitle', role: 'assistant', text: '天快黑了，我们先回去把小屋的门堵上，再出来挖矿。' }))
      const a = await streamRun(ws, say1, 'runA')
      await new Promise((r) => setTimeout(r, (say1.length / 96) - a.total * CHUNK_MS + 1200))
      await page.screenshot({ path: path.join(OUT, 'idle.png') })
      ws.send(JSON.stringify({ type: 'subtitle', role: 'assistant', text: '合成工作台需要四块木板，放在工作台的格子里……' }))
      // 第 2 轮：播到一半时截一张张嘴的图，然后打断
      const shotTimer = setTimeout(() => page.screenshot({ path: path.join(OUT, 'speaking.png') }), 1300)
      const b = await streamRun(ws, say2, 'runB', STOP_AFTER_MS)
      clearTimeout(shotTimer)
      await new Promise((r) => setTimeout(r, 120))
      await page.screenshot({ path: path.join(OUT, 'after-stop.png') })
      await new Promise((r) => setTimeout(r, 1200))
      const data = await page.evaluate(() => ({ metrics: window.__metrics, marks: window.__marks }))
      await browser.close()
      server.close()
      resolve({ a, b, ...data })
    })
    await page.goto(`http://127.0.0.1:${PORT}/avatar.html?test=1&mic=0`)
  })
})

// 3. 分析
const { metrics, marks, a, b } = result
const stopMark = marks.find((m) => m.type === 'stop')
const afterStop = metrics.filter((m) => m.t >= stopMark.t)
const closed = afterStop.find((m) => m.mouth === 0)
const silent = afterStop.find((m) => m.level < 0.002)
// 第 1 轮：有声音时嘴是不是张着，没声音时是不是合着
const speechFrames = metrics.filter((m) => m.t < stopMark.t - 3000 && m.level > 0.02)
const quietFrames = metrics.filter((m) => m.t < stopMark.t - 3000 && m.level < 0.002)
const openWhenSpeech = speechFrames.filter((m) => m.mouth > 0.15).length / Math.max(1, speechFrames.length)
const closedWhenQuiet = quietFrames.filter((m) => m.mouth < 0.05).length / Math.max(1, quietFrames.length)
const rA = receipts.filter((r) => r.run_id === 'runA')
const rB = receipts.filter((r) => r.run_id === 'runB')
const report = {
  第1轮_完整播放: {
    语音块: a.total,
    收到播完回执: rA.filter((r) => r.type === 'chunk_completed').length,
    整轮播完回执: rA.some((r) => r.type === 'playback_completed'),
    有声音时嘴张开的比例: +(openWhenSpeech * 100).toFixed(1) + '%',
    没声音时嘴合上的比例: +(closedWhenQuiet * 100).toFixed(1) + '%',
  },
  第2轮_中途打断: {
    语音块总数: b.total,
    打断前已下发: b.sent,
    打断前播完回执: rB.filter((r) => r.type === 'chunk_completed').length,
    停止回执: rB.find((r) => r.type === 'playback_stopped') || null,
    收到停止后声音归零_ms: silent ? +(silent.t - stopMark.t).toFixed(1) : null,
    收到停止后嘴合上_ms: closed ? +(closed.t - stopMark.t).toFixed(1) : null,
    打断后又冒出来的声音帧: afterStop.filter((m) => m.t > stopMark.t + 100 && m.level > 0.002).length,
  },
}
fs.writeFileSync(path.join(OUT, 'metrics.json'), JSON.stringify({ metrics, marks, receipts }, null, 0))
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2))
console.log(JSON.stringify(report, null, 2))
