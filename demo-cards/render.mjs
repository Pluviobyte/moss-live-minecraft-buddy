// 逐帧渲染 HTML 动画 → 1920×1080 30fps MP4
// 用法：node render.mjs 架构图.html [输出.mp4] [--frame 秒数 出单帧 png] [--opt '<json>' 覆盖时长和出场时间，页面里读 window.OPT]
// 每个 html 里要有 window.DUR（秒）和 window.render(t)
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import path from 'node:path'
import fs from 'node:fs'
import os from 'node:os'
const require = createRequire(import.meta.url)
const { chromium } = require('playwright-core')
const SHELL = fs.readdirSync(path.join(os.homedir(), 'Library/Caches/ms-playwright')).filter((d) => d.startsWith('chromium_headless_shell-')).sort().pop()
const exe = (() => { const base = path.join(os.homedir(), 'Library/Caches/ms-playwright', SHELL); const sub = fs.readdirSync(base).find((d) => d.startsWith('chrome-headless-shell')); return path.join(base, sub, 'chrome-headless-shell') })()

const args = process.argv.slice(2)
const html = path.resolve(args[0])
const oi = args.indexOf('--opt')
const OPT = oi >= 0 ? args.splice(oi, 2)[1] : null
const fi = args.indexOf('--frame')
const FPS = 30
const browser = await chromium.launch({ executablePath: exe, args: ['--allow-file-access-from-files', '--font-render-hinting=none'] })
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })
if (OPT) await page.addInitScript(`window.OPT = ${OPT}`)
await page.goto('file://' + html)
await page.evaluate(() => document.fonts.ready)
await page.waitForTimeout(300)
const DUR = await page.evaluate(() => window.DUR)
if (fi >= 0) {
  for (const t of args.slice(fi + 1)) {
    await page.evaluate((t) => window.render(t), +t)
    const out = html.replace(/\.html$/, `_${t}s.png`)
    await page.screenshot({ path: out }); console.log(out)
  }
} else {
  const out = args[1] || html.replace(/\.html$/, '.mp4')
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-', '-c:v', 'libx264', '-crf', '15', '-preset', 'slow', '-pix_fmt', 'yuv420p', out], { stdio: ['pipe', 'inherit', 'inherit'] })
  const N = Math.round(DUR * FPS)
  for (let i = 0; i < N; i++) {
    await page.evaluate((t) => window.render(t), i / FPS)
    const buf = await page.screenshot({ type: 'jpeg', quality: 95 })
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r))
  }
  ff.stdin.end(); await new Promise((r) => ff.on('close', r))
  console.log(out, N, 'frames')
}
await browser.close()
