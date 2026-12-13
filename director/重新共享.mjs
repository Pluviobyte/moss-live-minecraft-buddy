// 游戏重开后，让已经开着的 Moss 小窗重新共享新的游戏窗口（不刷新页面、小窗不关）。用法：node 重新共享.mjs
import { createRequire } from 'node:module'
const require = createRequire(new URL('../bridge/package.json', import.meta.url))
const { chromium } = require('playwright-core')
const b = await chromium.connectOverCDP('http://127.0.0.1:9333')
const page = b.contexts()[0].pages().find((p) => p.url().includes('avatar.html'))
await page.evaluate(() => { document.getElementById('s1').disabled = false })
await page.click('#s1')
await new Promise((r) => setTimeout(r, 3000))
console.log(await page.evaluate(() => ({ s1: document.getElementById('s1').textContent, video: videoOn })))
await b.close()
