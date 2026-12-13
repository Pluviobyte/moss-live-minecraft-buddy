// 自动打开 Moss 形象页：单独开一个 Chrome（独立资料，不碰日常用的 Chrome 登录态），
// 自动选中游戏窗口共享画面、打开悬浮小窗。不开麦克风（台词全部走注入）。
// 用法：node 开小窗.mjs            前提：中转已启动（../bridge/start.sh），游戏窗口开着
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const require = createRequire(path.join(HERE, '..', 'bridge', 'package.json'))
const { chromium } = require('playwright-core')
const PORT = 9333
const PROFILE = path.join(HERE, '.chrome-moss')
const URL = 'http://127.0.0.1:3200/avatar.html?mic=0'
const GAME_WINDOW = process.env.GAME_WINDOW || 'Minecraft 1.21' // 按窗口标题自动选中游戏窗口

// 1. 日常 Chrome 里如果还开着旧的形象页，关掉（两个页面会抢同一个连接）
try {
  execFileSync('osascript', ['-e', `tell application "Google Chrome" to repeat with w in windows
  close (every tab of w whose URL contains "127.0.0.1:3200")
end repeat`], { stdio: 'ignore' })
} catch {}

// 2. 启动单独的 Chrome（已经开着就复用）
const up = async () => { try { await fetch(`http://127.0.0.1:${PORT}/json/version`); return true } catch { return false } }
if (!(await up())) {
  execFileSync('open', ['-na', 'Google Chrome', '--args', `--user-data-dir=${PROFILE}`, `--remote-debugging-port=${PORT}`,
    `--auto-select-desktop-capture-source=${GAME_WINDOW}`, '--autoplay-policy=no-user-gesture-required',
    '--no-first-run', '--no-default-browser-check', '--disable-features=Translate', URL])
  for (let i = 0; i < 40 && !(await up()); i++) await new Promise((r) => setTimeout(r, 500))
}
const browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`)
const ctx = browser.contexts()[0]
let page = ctx.pages().find((p) => p.url().includes('avatar.html'))
if (!page) { page = await ctx.newPage(); await page.goto(URL) }
else await page.reload()
await page.waitForSelector('#s1')

// 3. 点 ①（自动选中游戏窗口共享画面，同时连上中转），再点 ②（悬浮小窗）
await page.click('#s1')
await page.waitForFunction(() => window.videoOn === true || document.getElementById('s1').disabled, null, { timeout: 15000 }).catch(() => {})
await new Promise((r) => setTimeout(r, 1500))
await page.click('#s2')
await new Promise((r) => setTimeout(r, 1500))
for (let i = 0; i < 40; i++) {
  const st = await (await fetch('http://127.0.0.1:3200/status')).json()
  if (st.pageConnected && st.ready) break
  await new Promise((r) => setTimeout(r, 500))
}
const state = await page.evaluate(() => ({ s1: document.getElementById('s1').textContent, s2: document.getElementById('s2').textContent, msg: document.getElementById('state').textContent }))
console.log(JSON.stringify(state))
const st = await (await fetch('http://127.0.0.1:3200/status')).json()
console.log('中转：', JSON.stringify({ ready: st.ready, page: st.pageConnected, video: !!st.video }))
await browser.close() // 只断开调试连接，Chrome 和小窗继续开着
