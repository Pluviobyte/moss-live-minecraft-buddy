// 镜头：看着游戏里的实体（Moss、僵尸、苦力怕……）转视角、跟拍、走动、切第三人称、截图。
// 视角用真鼠标移动（keys look），走路用真按键，所以画面和人玩的一样平滑。
// 实体位置从服务器控制台查（data get entity），所以转向是"看着它"转，不是瞎转。
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync, execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const SERVER = path.join(HERE, '..', 'server')
const CONSOLE = path.join(SERVER, 'console.out')
const KEYS = path.join(HERE, 'keys')
const PLAYER = process.env.PLAYER || 'Steve'
const MC_DIR = process.env.MC_DIR || path.join(process.env.HOME, 'Library/Application Support/minecraft') // 游戏目录（options.txt 所在）
const DEG_PER_UNIT = (() => { // 鼠标灵敏度换算：每单位鼠标移动转多少度
  const m = fs.readFileSync(path.join(MC_DIR, 'options.txt'), 'utf8').match(/^mouseSensitivity:([\d.]+)/m)
  const f = Number(m?.[1] ?? 0.5) * 0.6 + 0.2
  return f * f * f * 8 * 0.15
})()
const EYE = { player: 1.62, Moss: 1.62, zombie: 1.74, husk: 1.74, skeleton: 1.74, creeper: 1.3, spider: 0.65, pig: 0.6, cow: 1.3, sheep: 1.2, chicken: 0.6 }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export const gamePid = () => { try { return execFileSync('pgrep', ['-f', 'net.minecraft.client.main.Main']).toString().trim().split('\n')[0] } catch { return '' } }
const keyEnv = () => ({ ...process.env, GAME_PID: gamePid() })
export function keys(...a) { try { return execFileSync(KEYS, a.map(String), { env: keyEnv() }).toString().trim() } catch (e) { return String(e.stdout || '') } }
const keysAsync = (...a) => new Promise((r) => execFile(KEYS, a.map(String), { env: keyEnv() }, () => r()))
export function front() {
  const pid = gamePid(); if (!pid) return
  execFileSync('osascript', ['-e', `tell application "System Events" to set frontmost of (first process whose unix id is ${pid}) to true`])
}
export function inFront() {
  try { return execFileSync('osascript', ['-e', 'tell application "System Events" to get unix id of first process whose frontmost is true']).toString().trim() === gamePid() } catch { return false }
}
// 用户多久没碰鼠标键盘了（秒）
export function idleSecs() {
  const m = execFileSync('ioreg', ['-c', 'IOHIDSystem', '-d', '4']).toString().match(/"HIDIdleTime" = (\d+)/)
  return m ? Number(m[1]) / 1e9 : 999
}

// 发控制台命令，等输出里出现匹配的一行
export function mc(cmd) { fs.writeFileSync(path.join(SERVER, 'console.in'), cmd + '\n') }
async function mcq(cmd, re, timeout = 1500) {
  const start = fs.statSync(CONSOLE).size
  mc(cmd)
  const t = Date.now()
  while (Date.now() - t < timeout) {
    await sleep(40)
    const size = fs.statSync(CONSOLE).size
    if (size > start) {
      const fd = fs.openSync(CONSOLE, 'r'); const b = Buffer.alloc(size - start); fs.readSync(fd, b, 0, b.length, start); fs.closeSync(fd)
      const m = b.toString().match(re); if (m) return m
    }
  }
  return null
}
const nums = (s) => s.split(',').map((x) => parseFloat(x))
// 目标写法："Moss" / "player" / "zombie"（最近的一只）/ 坐标 [x,y,z]
function selector(target) {
  if (target === 'Moss' || target === PLAYER) return target
  return `@e[type=minecraft:${target},sort=nearest,limit=1]`
}
export async function where(target) {
  const m = await mcq(`execute at ${PLAYER} run data get entity ${selector(target)} Pos`, /has the following entity data: \[([^\]]+)\]/)
  return m ? nums(m[1].replace(/d/g, '')) : null
}
async function myView() {
  const p = await mcq(`data get entity ${PLAYER} Pos`, new RegExp(`${PLAYER} has the following entity data: \\[([^\\]]+)\\]`))
  const r = await mcq(`data get entity ${PLAYER} Rotation`, new RegExp(`${PLAYER} has the following entity data: \\[([^\\]]+)\\]`))
  if (!p || !r) return null
  const [x, y, z] = nums(p[1].replace(/d/g, '')); const [yaw, pitch] = nums(r[1].replace(/f/g, ''))
  return { x, y: y + 1.62, z, yaw, pitch }
}
// 算出看向目标要转多少（鼠标单位）
async function aim(target, { lead = 0, dyaw = 0, dpitch = 0 } = {}) {
  const me = await myView(); if (!me) return null
  const pos = Array.isArray(target) ? target : await where(target); if (!pos) return null
  const eye = Array.isArray(target) ? 0 : (EYE[target] ?? (target === 'Moss' ? 1.62 : 1.0))
  const dx = pos[0] - me.x, dy = pos[1] + eye * 0.85 - me.y, dz = pos[2] - me.z
  const yaw = (Math.atan2(-dx, dz) * 180) / Math.PI + dyaw
  const pitch = (-Math.atan2(dy, Math.hypot(dx, dz)) * 180) / Math.PI + dpitch
  let dYaw = ((yaw - me.yaw + 540) % 360) - 180
  const dPitch = Math.max(-80, Math.min(80, pitch)) - me.pitch
  return { ux: dYaw / DEG_PER_UNIT, uy: dPitch / DEG_PER_UNIT, deg: Math.hypot(dYaw, dPitch), dist: Math.hypot(dx, dz) }
}
// 平滑转头看向目标
export async function face(target, ms = 700, opt = {}) {
  const a = await aim(target, opt); if (!a) return false
  if (a.deg < 1.5) return true
  keys('look', Math.round(a.ux), Math.round(a.uy), Math.round(ms))
  return true
}
// 跟拍：每一小段时间把镜头往目标方向修一点（不一下子对正，看起来像人在跟）
let trackGen = 0
export async function track(target, secs, opt = {}) {
  const gen = ++trackGen
  const end = Date.now() + secs * 1000
  while (Date.now() < end && gen === trackGen) {
    const a = await aim(target, opt)
    if (a && a.deg > 4) await keysAsync('look', Math.round(a.ux * 0.6), Math.round(a.uy * 0.6), 260)
    else await sleep(200)
  }
}
export function stopTrack() { trackGen++ }
// 走：w/a/s/d 按住几秒；sprint 时先按住 ctrl
export async function walk(dir = 'w', secs = 1, { sprint = false, jump = false } = {}) {
  if (sprint) keys('down', 'ctrl')
  keys('down', dir)
  if (jump) { const n = Math.floor(secs / 0.8); for (let i = 0; i < n; i++) { await sleep(800); keys('tap', 'space') } await sleep((secs % 0.8) * 1000) }
  else await sleep(secs * 1000)
  keys('up', dir); if (sprint) keys('up', 'ctrl')
}
// 走到目标附近（边走边看着它）
export async function approach(target, stopAt = 3, maxSecs = 8) {
  const end = Date.now() + maxSecs * 1000
  keys('down', 'w')
  try {
    while (Date.now() < end) {
      const a = await aim(target); if (!a) break
      if (a.dist <= stopAt) break
      await keysAsync('look', Math.round(a.ux * 0.7), Math.round(a.uy * 0.5), 200)
    }
  } finally { keys('up', 'w') }
}
// 视角：first / back（第三人称背后）/ front（第三人称正面）
let view = 'first'
const ORDER = ['first', 'back', 'front']
export async function setView(v) {
  while (view !== v) { keys('tap', 'f5'); view = ORDER[(ORDER.indexOf(view) + 1) % 3]; await sleep(120) }
}
export function resetViewState() { view = 'first' }
// 截一张图给导演（我）复查画面
export function shot(file) { try { execFileSync('screencapture', ['-x', '-t', 'jpg', file]) } catch {} }
