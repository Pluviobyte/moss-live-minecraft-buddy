// 我的世界 AI 搭子：游戏里的 AI 角色 + 给 MOSS-Live 调用的本地接口
// 启动：./start.sh（后台，无窗口）  接口：http://127.0.0.1:3100
import http from 'node:http'
import fs from 'node:fs'
import mineflayer from 'mineflayer'
import pf from 'mineflayer-pathfinder'
import collectBlock from 'mineflayer-collectblock'
import { Vec3 } from 'vec3'

const { pathfinder, Movements, goals } = pf

const CFG = {
  host: process.env.MC_HOST || '127.0.0.1',
  port: Number(process.env.MC_PORT || 25565),
  username: process.env.BOT_NAME || 'Moss',
  version: process.env.MC_VERSION || '1.21.11',
  apiPort: Number(process.env.API_PORT || 3100),
  chat: process.env.CHAT !== '0', // 游戏里用聊天回一句，方便没接 MOSS 时测试
}

const HUT = { size: 5, wallHeight: 3 } // 外框 5×5，墙高 3，门朝北
const HUT_PLANKS = (() => {
  const per = (HUT.size - 1) * 4
  return per * HUT.wallHeight - 2 + HUT.size * HUT.size
})()

let bot = null
let mcData = null
let current = null // 当前任务
let taskSeq = 0

// ---------- 事件 ----------
const events = []
let eventSeq = 0
const sseClients = new Set()
function emit(type, data = {}) {
  const e = { id: ++eventSeq, time: new Date().toISOString(), type, ...data }
  events.push(e)
  if (events.length > 500) events.shift()
  for (const res of sseClients) res.write(`id: ${e.id}\ndata: ${JSON.stringify(e)}\n\n`)
  console.log(`[event] ${type}`, JSON.stringify(data))
}
function say(text) {
  if (CFG.chat && bot?.entity) bot.chat(text)
}

// ---------- 工具函数 ----------
class Cancelled extends Error {}
const check = (ctl) => { if (ctl.cancelled) throw new Cancelled() }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const isPlanks = (name) => name?.endsWith('_planks')
const isLog = (name) => /_log$/.test(name || '')
const isSolid = (b) => b && b.boundingBox === 'block'
const isFree = (b) => b && b.boundingBox === 'empty' && !['water', 'lava'].includes(b.name)

function countItems(pred) {
  return bot.inventory.items().filter((i) => pred(i.name)).reduce((s, i) => s + i.count, 0)
}
function inventorySummary() {
  const m = {}
  for (const i of bot.inventory.items()) m[i.name] = (m[i.name] || 0) + i.count
  return m
}
function findPlayer(name) {
  const others = Object.values(bot.players).filter((p) => p.username !== bot.username)
  let p = name ? others.find((o) => o.username.toLowerCase() === String(name).toLowerCase()) : null
  if (!p) {
    // 没指定或没找到，就找离得最近、看得见的玩家
    p = others
      .filter((o) => o.entity)
      .sort((a, b) => a.entity.position.distanceTo(bot.entity.position) - b.entity.position.distanceTo(bot.entity.position))[0]
  }
  return p || null
}
function nearbyEntities(pred, range) {
  return Object.values(bot.entities)
    .filter((e) => e !== bot.entity && e.position && pred(e))
    .map((e) => ({ e, d: e.position.distanceTo(bot.entity.position) }))
    .filter((x) => x.d <= range)
    .sort((a, b) => a.d - b.d)
}
const isHostile = (e) => e.type === 'hostile'
const MOB_ZH = { zombie: '僵尸', husk: '尸壳', drowned: '溺尸', zombie_villager: '僵尸村民', skeleton: '骷髅', stray: '流浪者', bogged: '沼骸', creeper: '苦力怕', spider: '蜘蛛', cave_spider: '洞穴蜘蛛', enderman: '末影人', witch: '女巫', slime: '史莱姆', phantom: '幻翼', pillager: '掠夺者', silverfish: '蠹虫', blaze: '烈焰人', ghast: '恶魂', magma_cube: '岩浆怪', breeze: '旋风人' }
const mobName = (e) => MOB_ZH[e.name] || e.displayName || e.name
const FOOD_ANIMALS = { cow: '牛', pig: '猪', chicken: '鸡', sheep: '羊', rabbit: '兔子', mooshroom: '哞菇' }
const FOOD_ZH = { beef: '生牛肉', porkchop: '生猪排', chicken: '生鸡肉', mutton: '生羊肉', rabbit: '生兔肉', cooked_beef: '牛排', cooked_porkchop: '熟猪排', cooked_chicken: '熟鸡肉', cooked_mutton: '熟羊肉', cooked_rabbit: '熟兔肉', bread: '面包', apple: '苹果', carrot: '胡萝卜', baked_potato: '烤土豆' }
const isFood = (name) => !!FOOD_ZH[name]
const foodDesc = () => Object.entries(inventorySummary()).filter(([n]) => isFood(n)).map(([n, c]) => `${c} 块${FOOD_ZH[n]}`).join('、')
const posOf = (v) => ({ x: Math.floor(v.x), y: Math.floor(v.y), z: Math.floor(v.z) })

function status() {
  if (!bot?.entity) return { online: false }
  const t = bot.time.timeOfDay
  return {
    online: true,
    name: bot.username,
    position: posOf(bot.entity.position),
    health: Math.round(bot.health),
    food: bot.food,
    timeOfDay: t,
    isNight: t >= 13000 && t < 23000,
    currentTask: current ? { id: current.id, name: current.name, args: current.args, progress: current.progress || null } : null,
    inventory: inventorySummary(),
    nearbyPlayers: nearbyEntities((e) => e.type === 'player', 64).map((x) => ({ name: x.e.username, distance: Math.round(x.d) })),
    nearbyHostiles: nearbyEntities(isHostile, 24).map((x) => ({ name: mobName(x.e), distance: Math.round(x.d) })),
  }
}

// ---------- 任务管理：同一时间只做一件事，新任务会顶掉旧任务 ----------
function stopCurrent(reason) {
  if (current) {
    current.cancelled = true
    emit('task_cancelled', { task: current.name, taskId: current.id, reason })
    current = null
  }
  if (!bot) return
  try { bot.pathfinder.setGoal(null) } catch {}
  try { bot.collectBlock.cancelTask().catch(() => {}) } catch {}
  try { bot.stopDigging() } catch {}
  bot.clearControlStates()
}

function startTask(name, args, fn) {
  stopCurrent('被新任务替换')
  const ctl = { id: ++taskSeq, name, args, cancelled: false, progress: null }
  current = ctl
  emit('task_started', { task: name, taskId: ctl.id, args })
  ;(async () => {
    try {
      const result = await fn(ctl)
      if (!ctl.cancelled) {
        emit('task_done', { task: name, taskId: ctl.id, result })
        say(result)
      }
    } catch (e) {
      if (!(e instanceof Cancelled) && !ctl.cancelled) {
        emit('task_failed', { task: name, taskId: ctl.id, error: e.message })
        say(`没做成：${e.message}`)
      }
    } finally {
      if (current === ctl) current = null
    }
  })()
  return ctl
}

function setProgress(ctl, text, extra = {}) {
  ctl.progress = text
  emit('task_progress', { task: ctl.name, taskId: ctl.id, progress: text, ...extra })
}

async function gotoGoal(goal, ctl) {
  check(ctl)
  await bot.pathfinder.goto(goal)
  check(ctl)
}

// ---------- 动作 ----------
const ACTIONS = {
  // 跟着玩家走，直到被叫停
  async follow_player(ctl, { player } = {}) {
    let p = findPlayer(player)
    if (!p?.entity) throw new Error(player ? `看不到玩家 ${player}` : '附近没看到玩家')
    const name = p.username
    setProgress(ctl, `正在跟着 ${name}`)
    let lostNotified = false
    let target = null
    while (!ctl.cancelled) {
      const ent = bot.players[name]?.entity
      if (ent && ent !== target) {
        target = ent
        bot.pathfinder.setGoal(new goals.GoalFollow(ent, 4), true)
        lostNotified = false
      } else if (!ent && !lostNotified) {
        emit('player_lost', { player: name })
        lostNotified = true
        target = null
      }
      await sleep(1000)
    }
    throw new Cancelled()
  },

  // 走到玩家身边
  async come_here(ctl, { player } = {}) {
    const p = findPlayer(player)
    if (!p?.entity) throw new Error(player ? `看不到玩家 ${player}` : '附近没看到玩家')
    setProgress(ctl, `正在走向 ${p.username}`)
    await gotoGoal(new goals.GoalNear(p.entity.position.x, p.entity.position.y, p.entity.position.z, 2), ctl)
    return `到 ${p.username} 身边了`
  },

  // 砍树：收集指定数量的原木
  async collect_wood(ctl, { count = 16 } = {}) {
    count = Math.max(1, Math.min(64, Number(count) || 16))
    const logIds = Object.values(mcData.blocksByName).filter((b) => isLog(b.name)).map((b) => b.id)
    const start = countItems(isLog)
    const target = start + count
    const skip = new Set()
    let fails = 0
    while (countItems(isLog) < target) {
      check(ctl)
      const found = bot
        .findBlocks({ matching: logIds, maxDistance: 48, count: 64 })
        .filter((p) => !skip.has(p.toString()))
      if (!found.length) {
        if (countItems(isLog) > start) break
        throw new Error('附近 48 格内没找到树')
      }
      const block = bot.blockAt(found[0])
      try {
        await bot.collectBlock.collect(block, { ignoreNoPath: false })
        fails = 0
      } catch (e) {
        if (ctl.cancelled) throw new Cancelled()
        skip.add(found[0].toString())
        if (++fails >= 8) throw new Error(`连续 ${fails} 根木头够不着，先停下了`)
      }
      const got = countItems(isLog) - start
      setProgress(ctl, `已经砍了 ${got}/${count} 根原木`, { have: got, target: count })
    }
    const got = countItems(isLog) - start
    return `砍完了，拿到 ${got} 根原木，背包里一共 ${countItems(isLog)} 根`
  },

  // 盖小屋：木头不够会先去砍树
  async build_hut(ctl) {
    // 1. 备料（先把附近地上的木头、木板捡起来）
    await pickUpNearby((n) => isPlanks(n) || isLog(n), ctl)
    const needLogs = () => Math.max(0, Math.ceil((HUT_PLANKS - countItems(isPlanks)) / 4) - countItems(isLog))
    if (needLogs() > 0) {
      const n = needLogs()
      setProgress(ctl, `木头不够，先去砍 ${n} 根`)
      await ACTIONS.collect_wood(ctl, { count: n })
    }
    check(ctl)
    setProgress(ctl, '在把原木做成木板')
    await craftPlanks(HUT_PLANKS, ctl)
    if (countItems(isPlanks) < HUT_PLANKS) throw new Error(`木板不够，还差 ${HUT_PLANKS - countItems(isPlanks)} 块`)

    // 2. 找平地
    setProgress(ctl, '在找一块平地')
    const origin = findFlatSite()
    if (!origin) throw new Error('附近找不到 5×5 的平地')
    const { size, wallHeight } = HUT
    const c = origin.offset(Math.floor(size / 2), 0, Math.floor(size / 2))
    await gotoGoal(new goals.GoalBlock(c.x, c.y, c.z), ctl)
    bot.pathfinder.setGoal(null)

    // 3. 清掉脚下的草和花
    for (let dx = 0; dx < size; dx++)
      for (let dz = 0; dz < size; dz++)
        for (let dy = 0; dy <= wallHeight; dy++) {
          check(ctl)
          const b = bot.blockAt(origin.offset(dx, dy, dz))
          if (b && !['air', 'cave_air'].includes(b.name) && b.boundingBox === 'empty' && b.diggable) {
            try { await bot.dig(b, true) } catch {}
          }
        }

    // 4. 列出要放的位置：墙一层层往上，最后封顶
    const door = (dx, dz, dy) => dx === Math.floor(size / 2) && dz === 0 && dy < 2
    const targets = []
    for (let dy = 0; dy < wallHeight; dy++)
      for (let dx = 0; dx < size; dx++)
        for (let dz = 0; dz < size; dz++) {
          const edge = dx === 0 || dz === 0 || dx === size - 1 || dz === size - 1
          if (edge && !door(dx, dz, dy)) targets.push(origin.offset(dx, dy, dz))
        }
    const roof = []
    for (let dx = 0; dx < size; dx++) for (let dz = 0; dz < size; dz++) roof.push(origin.offset(dx, wallHeight, dz))
    // 屋顶从外圈往里铺
    const mid = (size - 1) / 2
    roof.sort((a, b) => {
      const ra = Math.max(Math.abs(a.x - origin.x - mid), Math.abs(a.z - origin.z - mid))
      const rb = Math.max(Math.abs(b.x - origin.x - mid), Math.abs(b.z - origin.z - mid))
      return rb - ra
    })
    targets.push(...roof)

    let placed = 0
    let skipped = 0
    for (const pos of targets) {
      check(ctl)
      const r = await placePlank(pos, ctl)
      if (r === 'skipped') skipped++
      else placed++
      if ((placed + skipped) % 8 === 0) setProgress(ctl, `盖了 ${placed + skipped}/${targets.length} 块`, { done: placed + skipped, total: targets.length })
    }

    // 5. 从门走出来
    await gotoGoal(new goals.GoalBlock(origin.x + Math.floor(size / 2), origin.y, origin.z - 1), ctl).catch(() => {})
    const where = `(${origin.x}, ${origin.y}, ${origin.z})`
    return skipped
      ? `小屋盖好了，在 ${where}，门朝北。有 ${skipped} 块没放上去`
      : `小屋盖好了，在 ${where}，门朝北`
  },

  // 打附近的怪
  async fight_monster(ctl) {
    const sword = bot.inventory.items().find((i) => i.name.endsWith('_sword')) || bot.inventory.items().find((i) => i.name.endsWith('_axe'))
    if (sword) await bot.equip(sword, 'hand')
    let killed = 0
    const deadline = Date.now() + 60_000
    while (Date.now() < deadline) {
      check(ctl)
      const t = nearbyEntities(isHostile, 32)[0]
      if (!t) break
      const e = t.e
      setProgress(ctl, `在打${mobName(e)}`)
      bot.pathfinder.setGoal(new goals.GoalFollow(e, 1), true)
      while (e.isValid && Date.now() < deadline) {
        check(ctl)
        if (e.position.distanceTo(bot.entity.position) < 3.2) {
          await bot.lookAt(e.position.offset(0, e.height * 0.8, 0), true)
          bot.attack(e)
        }
        await bot.waitForTicks(10)
      }
      if (!e.isValid) killed++
    }
    bot.pathfinder.setGoal(null)
    return killed ? `打完了，解决了 ${killed} 只怪` : '32 格内没找到怪，这次一只都没打到。别说已经打完了，可以让玩家指一下怪在哪，或者叫 Moss 过去再打'
  },

  // 找吃的：打附近的猪牛羊鸡，捡肉，再走回玩家身边扔给他
  async get_food(ctl, { player, count = 3 } = {}) {
    count = Math.max(1, Math.min(8, Number(count) || 3))
    const sword = bot.inventory.items().find((i) => i.name.endsWith('_sword')) || bot.inventory.items().find((i) => i.name.endsWith('_axe'))
    if (sword) await bot.equip(sword, 'hand')
    const skip = new Set()
    let hunted = 0
    const deadline = Date.now() + 90_000
    while (countItems(isFood) < count && Date.now() < deadline) {
      check(ctl)
      const t = nearbyEntities((e) => FOOD_ANIMALS[e.name] && !skip.has(e.id), 48)[0]
      if (!t) break
      const e = t.e
      setProgress(ctl, `在打${FOOD_ANIMALS[e.name]}（肉 ${countItems(isFood)}/${count}）`)
      bot.pathfinder.setGoal(new goals.GoalFollow(e, 1), true)
      const until = Date.now() + 25_000
      while (e.isValid && Date.now() < until) {
        check(ctl)
        if (e.position.distanceTo(bot.entity.position) < 3.2) {
          await bot.lookAt(e.position.offset(0, e.height * 0.6, 0), true)
          bot.attack(e)
        }
        await bot.waitForTicks(8)
      }
      bot.pathfinder.setGoal(null)
      if (e.isValid) { skip.add(e.id); continue } // 追不上就换一只
      hunted++
      await bot.waitForTicks(10)
      await pickUpNearby(isFood, ctl, 8)
    }
    if (!countItems(isFood)) return hunted ? `打了 ${hunted} 只动物，但没捡到肉。这次没弄到吃的` : '附近 48 格没找到猪牛羊鸡，这次没弄到吃的'
    const desc = foodDesc()
    const p = findPlayer(player)
    if (!p?.entity) return `弄到 ${desc}，先放我背包里。没看到玩家，等你过来再给`
    setProgress(ctl, `把吃的送过去（${desc}）`)
    await gotoGoal(new goals.GoalNear(p.entity.position.x, p.entity.position.y, p.entity.position.z, 2), ctl)
    await bot.lookAt(p.entity.position.offset(0, 1.6, 0), true)
    for (const it of bot.inventory.items().filter((i) => isFood(i.name))) await bot.toss(it.type, null, it.count)
    return `扔给 ${p.username} ${desc}，在他脚边，走过去就能捡。生肉能直接吃，烤熟更顶饿`
  },

  async stop_task() {
    return '已经停下了'
  },
}

// 原木做成木板。砍树刚结束时掉落物还在往背包里进，边捡边合成会让背包对不上、木板被扔到地上，
// 所以先等掉落物捡完，再一小批一小批地做，每批做完都核对数量。
async function craftPlanks(target, ctl) {
  await bot.waitForTicks(40)
  let guard = 0
  while (countItems(isPlanks) < target && guard++ < 40) {
    check(ctl)
    const item = bot.inventory.items().find((i) => isLog(i.name))
    if (!item) break
    const plankName = item.name.replace(/^stripped_/, '').replace(/_log$/, '_planks')
    const plank = mcData.itemsByName[plankName]
    const recipe = plank && bot.recipesFor(plank.id, null, 1, null)[0]
    if (!recipe) break
    const before = countItems(isPlanks)
    const times = Math.min(item.count, 4, Math.ceil((target - before) / 4))
    try { await bot.craft(recipe, times, null) } catch (e) { console.log('[craft]', e.message) }
    await bot.waitForTicks(4)
    if (countItems(isPlanks) <= before) await pickUpNearby(isPlanks, ctl) // 万一掉到地上了，捡回来
  }
}

// 捡起附近地上的掉落物
async function pickUpNearby(pred, ctl, range = 12) {
  const drops = nearbyEntities((e) => e.name === 'item' && pred(e.getDroppedItem?.()?.name), range)
  for (const { e } of drops) {
    check(ctl)
    if (!e.isValid) continue
    try { await bot.pathfinder.goto(new goals.GoalNear(e.position.x, e.position.y, e.position.z, 0)) } catch {}
  }
  if (drops.length) await bot.waitForTicks(10)
  return drops.length
}

function findFlatSite() {
  const { size, wallHeight } = HUT
  const base = bot.entity.position.floored()
  const cands = []
  for (let dx = -10; dx <= 10; dx++) for (let dz = -10; dz <= 10; dz++) cands.push([dx, dz])
  cands.sort((a, b) => Math.hypot(...a) - Math.hypot(...b))
  for (const [dx, dz] of cands) {
    if (Math.hypot(dx, dz) < 3) continue // 别直接压在自己和玩家头上
    for (let dy = 3; dy >= -4; dy--) {
      const o = base.offset(dx, dy, dz)
      if (siteOk(o, size, wallHeight)) return o
    }
  }
  return null
}
function siteOk(o, size, h) {
  for (let x = 0; x < size; x++)
    for (let z = 0; z < size; z++) {
      const g = bot.blockAt(o.offset(x, -1, z))
      if (!isSolid(g) || /_leaves$|_log$/.test(g.name)) return false
      for (let y = 0; y <= h; y++) if (!isFree(bot.blockAt(o.offset(x, y, z)))) return false
    }
  // 门口外面也得能站人
  const out = o.offset(Math.floor(size / 2), 0, -1)
  return isFree(bot.blockAt(out)) && isFree(bot.blockAt(out.offset(0, 1, 0))) && isSolid(bot.blockAt(out.offset(0, -1, 0)))
}

const FACES = [new Vec3(0, -1, 0), new Vec3(1, 0, 0), new Vec3(-1, 0, 0), new Vec3(0, 0, 1), new Vec3(0, 0, -1)]
async function placePlank(pos, ctl) {
  const cur = bot.blockAt(pos)
  if (cur && isPlanks(cur.name)) return 'exists'
  if (isSolid(cur)) return 'skipped'
  // 找一个已有的实心方块当依靠：优先下面，其次旁边
  let ref = null
  let face = null
  for (const f of FACES) {
    const b = bot.blockAt(pos.plus(f))
    if (isSolid(b)) { ref = b; face = f.scaled(-1); break }
  }
  if (!ref) return 'skipped'
  for (let t = 0; t < 3; t++) {
    check(ctl)
    const item = bot.inventory.items().find((i) => isPlanks(i.name))
    if (!item) throw new Error('木板用完了')
    if (bot.heldItem?.type !== item.type) await bot.equip(item, 'hand')
    try {
      await bot.placeBlock(ref, face)
      return 'placed'
    } catch {
      if (isPlanks(bot.blockAt(pos)?.name)) return 'placed'
      await bot.waitForTicks(4)
    }
  }
  return 'skipped'
}

// ---------- 游戏内聊天指令（没接 MOSS 时用来测试） ----------
const CHAT_CMDS = [
  [/^(跟着我|跟我来|跟随)/, (u) => ['follow_player', { player: u }]],
  [/^(过来|来这)/, (u) => ['come_here', { player: u }]],
  [/^(停|别动|停下)/, () => ['stop_task', {}]],
  [/^砍树\s*(\d+)?/, (u, m) => ['collect_wood', { count: m[1] ? Number(m[1]) : 16 }]],
  [/^(盖房|搭房子|建房|盖小屋)/, () => ['build_hut', {}]],
  [/^(打怪|保护我)/, () => ['fight_monster', {}]],
  [/^(找吃的|弄点吃的|我饿了)/, (u) => ['get_food', { player: u }]],
]
function onChat(username, message) {
  if (username === bot.username) return
  const m0 = message.match(/^(?:!|！|搭子[，, ]?)(.+)$/)
  if (!m0) return
  const text = m0[1].trim()
  if (/^状态/.test(text)) {
    const s = status()
    say(`血量 ${s.health}，饥饿 ${s.food}，在 ${s.position.x} ${s.position.y} ${s.position.z}，${s.currentTask ? '正在' + (s.currentTask.progress || s.currentTask.name) : '闲着'}`)
    return
  }
  for (const [re, fn] of CHAT_CMDS) {
    const m = text.match(re)
    if (m) {
      const [action, args] = fn(username, m)
      const r = runAction(action, args)
      say(r.message)
      return
    }
  }
}

// ---------- 对外入口 ----------
const ACK = {
  follow_player: '好，我跟着你',
  come_here: '马上过来',
  collect_wood: '好，我去砍树',
  build_hut: '好，我来盖小屋',
  fight_monster: '交给我',
  get_food: '我去弄点吃的',
  stop_task: '好，停下了',
}
function runAction(action, args = {}) {
  if (!bot?.entity) return { ok: false, message: 'AI 角色还没进游戏' }
  if (!ACTIONS[action]) return { ok: false, message: `没有这个动作：${action}` }
  if (action === 'stop_task') {
    stopCurrent('被叫停')
    return { ok: true, message: ACK.stop_task }
  }
  const ctl = startTask(action, args, (c) => ACTIONS[action](c, args))
  return { ok: true, taskId: ctl.id, message: ACK[action] || '收到' }
}

// ---------- 连接游戏，断了自动重连 ----------
function connect() {
  bot = mineflayer.createBot({ host: CFG.host, port: CFG.port, username: CFG.username, version: CFG.version, auth: 'offline' })
  bot.loadPlugin(pathfinder)
  bot.loadPlugin(collectBlock.plugin)
  let lastHealth = 20
  let lastHurtEmit = 0
  let wasNight = null
  const warned = new Set()

  bot.once('spawn', () => {
    mcData = bot.registry
    const mv = new Movements(bot)
    mv.allow1by1towers = true
    mv.canDig = true
    // 别把自己盖的木板屋拆了
    for (const b of Object.values(mcData.blocksByName)) if (isPlanks(b.name)) mv.blocksCantBreak.add(b.id)
    bot.pathfinder.setMovements(mv)
    if (bot.collectBlock) bot.collectBlock.movements = mv
    emit('connected', { position: posOf(bot.entity.position) })
    // 闲着或跟随时，自然地看着旁边的玩家；不然砍完树会一直仰着头
    const gaze = setInterval(() => {
      if (!bot.entity || bot.targetDigBlock) return
      if (current && current.name !== 'follow_player') return
      const p = bot.nearestEntity((e) => e.type === 'player' && e.username !== bot.username)
      if (bot.pathfinder.isMoving()) {
        if (Math.abs(bot.entity.pitch) > 0.35) bot.look(bot.entity.yaw, 0, false).catch(() => {}) // 走路时平视
        return
      }
      if (p && p.position.distanceTo(bot.entity.position) < 24) bot.lookAt(p.position.offset(0, 1.5, 0), false).catch(() => {})
      else if (Math.abs(bot.entity.pitch) > 0.2) bot.look(bot.entity.yaw, 0, false).catch(() => {})
    }, 250)
    bot.once('end', () => clearInterval(gaze))
  })
  bot.on('chat', onChat)
  bot.on('health', () => {
    if (bot.health < lastHealth && Date.now() - lastHurtEmit > 3000) {
      emit('hurt', { health: Math.round(bot.health) })
      lastHurtEmit = Date.now()
    }
    lastHealth = bot.health
  })
  bot.on('death', () => emit('died', {}))
  bot.on('time', () => {
    const t = bot.time.timeOfDay
    const night = t >= 13000 && t < 23000
    if (wasNight !== null && night !== wasNight) emit(night ? 'night_fall' : 'day_break', { timeOfDay: t })
    wasNight = night
  })
  const scan = setInterval(() => {
    if (!bot?.entity) return
    const near = nearbyEntities(isHostile, 12)
    for (const { e, d } of near) {
      if (!warned.has(e.id)) {
        warned.add(e.id)
        emit('hostile_near', { mob: mobName(e), distance: Math.round(d), position: posOf(e.position) })
      }
    }
    for (const id of warned) if (!bot.entities[id]) warned.delete(id)
  }, 1000)
  bot.on('kicked', (r) => emit('kicked', { reason: typeof r === 'string' ? r : JSON.stringify(r) }))
  bot.on('error', (e) => console.log('[error]', e.message))
  bot.on('end', (reason) => {
    clearInterval(scan)
    if (current) { current.cancelled = true; current = null }
    emit('disconnected', { reason: String(reason) })
    setTimeout(connect, 5000)
  })
}

// ---------- 本地接口 ----------
const TOOLS = JSON.parse(fs.readFileSync(new URL('./tools.json', import.meta.url), 'utf8'))
function json(res, code, data) {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(data))
}
http
  .createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x')
    try {
      if (req.method === 'GET' && url.pathname === '/status') return json(res, 200, status())
      if (req.method === 'GET' && url.pathname === '/tools') return json(res, 200, TOOLS)
      if (req.method === 'GET' && url.pathname === '/events') {
        const since = Number(url.searchParams.get('since') || 0)
        return json(res, 200, events.filter((e) => e.id > since))
      }
      if (req.method === 'GET' && url.pathname === '/events/stream') {
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' })
        res.write(': ok\n\n')
        sseClients.add(res)
        req.on('close', () => sseClients.delete(res))
        return
      }
      if (req.method === 'POST' && url.pathname === '/act') {
        let body = ''
        for await (const chunk of req) body += chunk
        const { action, args } = JSON.parse(body || '{}')
        if (action === 'get_status') return json(res, 200, { ok: true, status: status() })
        return json(res, 200, runAction(action, args || {}))
      }
      json(res, 404, { error: 'not found' })
    } catch (e) {
      json(res, 400, { error: e.message })
    }
  })
  .listen(CFG.apiPort, '127.0.0.1', () => console.log(`[api] http://127.0.0.1:${CFG.apiPort}`))

process.on('unhandledRejection', (e) => console.log('[unhandled]', e?.message || e))
connect()
