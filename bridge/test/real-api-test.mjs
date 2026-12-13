// 真接口测试（需要仓库根目录 .env 里的 MOSS_API_KEY，全程后台）：
// 启动中转程序连 MOSS-Live 1.1，用无头浏览器开形象页（不开麦，静音播放），
// 依次把几句合成语音当成玩家说话推上去，记录 MOSS 的回应、工具调用和游戏里的执行结果。
// 用法：node test/real-api-test.mjs ["第一句" "第二句" ...]
import fs from 'node:fs'
import path from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..')
const OUT = path.join(HERE, 'output')
fs.mkdirSync(OUT, { recursive: true })
const PORT = 3202
const LINES = process.argv.slice(2).length ? process.argv.slice(2) : ['你好呀，你是谁？', '搭子，帮我砍三根木头。']

function tts16k(text) {
  const aiff = path.join(OUT, 'tmp.aiff')
  execFileSync('say', ['-v', 'Flo (Chinese (China mainland))', '-o', aiff, text])
  const pcm = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', aiff, '-ac', '1', '-ar', '16000', '-f', 's16le', '-'], { maxBuffer: 1 << 26 })
  fs.unlinkSync(aiff)
  return pcm
}

const app = spawn('node', ['server.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) } })
const log = []
const push = (s) => { for (const l of s.split('\n').filter(Boolean)) { log.push(l); console.log(l) } }
app.stdout.on('data', (d) => push(d.toString()))
app.stderr.on('data', (d) => push('ERR ' + d.toString()))
await new Promise((r) => setTimeout(r, 1500))

const pw = path.join(process.env.HOME, 'Library/Caches/ms-playwright')
const shell = fs.readdirSync(pw).filter((d) => d.startsWith('chromium_headless_shell-')).sort().pop()
const browser = await chromium.launch({ executablePath: path.join(pw, shell, 'chrome-headless-shell-mac-arm64', 'chrome-headless-shell'), args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] })
const page = await browser.newPage({ viewport: { width: 720, height: 720 } })
await page.goto(`http://127.0.0.1:${PORT}/avatar.html?mic=0&test=1${process.env.SCREEN ? '&screen=test' : ''}`)

const waitFor = async (pred, ms) => { const end = Date.now() + ms; while (Date.now() < end) { if (pred()) return true; await new Promise((r) => setTimeout(r, 300)) } return false }
const ready = await waitFor(() => log.some((l) => l.includes('会话配置完成')), 20000)
if (!ready) console.log('!! 会话没配置成功')
else {
  await new Promise((r) => setTimeout(r, 1500))
  for (let [i, line] of LINES.entries()) {
    const before = log.length
    // 下一句以 ! 开头 = 打断测试：这句推完 7 秒（Moss 正说着）就推下一句，不等它说完
    const interruptNext = LINES[i + 1]?.startsWith('!')
    if (line.startsWith('!')) line = line.slice(1)
    console.log(`\n>>> 推送第 ${i + 1} 句：${line}`)
    await fetch(`http://127.0.0.1:${PORT}/inject`, { method: 'POST', body: tts16k(line) })
    if (interruptNext) {
      // 等 Moss 真正开口说上 4 秒，再插话
      await waitFor(() => log.slice(before).some((l) => l.includes('开始说话')), 30000)
      await new Promise((r) => setTimeout(r, 4000))
      continue
    }
    // 等 Moss 说完；如果调了异步工具，再等游戏里干完并汇报
    await waitFor(() => log.slice(before).some((l) => l.includes('Moss：')), 25000)
    const usedAsync = () => log.slice(before).some((l) => /调用工具 \w+ .*async/.test(l))
    if (usedAsync()) {
      await waitFor(() => log.slice(before).some((l) => l.includes('任务结束')), 120000)
      const idx = log.length
      await waitFor(() => log.slice(idx).some((l) => l.includes('Moss：')), 20000)
    }
    await new Promise((r) => setTimeout(r, 4000))
    await page.screenshot({ path: path.join(OUT, `real-${i + 1}.png`) })
  }
  // 打断时口型：从收到停止信号起，嘴多久闭上、声音多久归零
  const lip = await page.evaluate(() => {
    const stops = window.__marks.filter((m) => m.type === 'stop')
    return stops.map((s) => {
      const before = window.__metrics.filter((m) => m.t < s.t && m.t > s.t - 1000)
      const after = window.__metrics.filter((m) => m.t >= s.t)
      const closed = after.find((m) => m.mouth < 0.05)
      const silent = after.find((m) => m.level < 0.005)
      const reopen = after.filter((m) => m.t > s.t + 100 && m.t < s.t + 1500 && m.mouth > 0.2).length
      return { 打断前一秒嘴张开比例: before.length ? +(before.filter((m) => m.mouth > 0.2).length / before.length).toFixed(2) : null, 嘴闭上用时ms: closed ? Math.round(closed.t - s.t) : null, 声音归零用时ms: silent ? Math.round(silent.t - s.t) : null, 之后一秒半内又张嘴的帧数: reopen }
    })
  })
  console.log('\n口型（打断）：', lip.length ? JSON.stringify(lip) : '没收到停止信号')
  log.push('口型（打断）：' + JSON.stringify(lip))
}
await browser.close()
app.kill('SIGTERM')
await new Promise((r) => app.on('exit', r))
fs.writeFileSync(path.join(OUT, 'real-api-log.txt'), log.join('\n'))
process.exit(0)
