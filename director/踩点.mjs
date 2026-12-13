// 踩点：把玩家和 Moss 放到候选坐标，拍一张，看地形开不开阔。用法：node 踩点.mjs 输出目录 x,z,时间 ...
import fs from 'node:fs'
const cam = await import(new URL('./镜头.mjs', import.meta.url))
const P = process.env.PLAYER || 'Steve' // 玩家的游戏名
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const [out, ...cands] = process.argv.slice(2)
cam.keys('ime'); cam.front(); await sleep(600)
for (const c of cands) {
  const [x, z, t = 6000] = c.split(',')
  cam.mc(`spreadplayers ${x} ${z} 0 1 false ${P}`); cam.mc(`time set ${t}`); await sleep(1800)
  cam.mc(`execute at ${P} rotated as ${P} rotated ~ 0 positioned ^ ^ ^5 run spreadplayers ~ ~ 0 1 false Moss`); await sleep(1500)
  await cam.face('Moss', 500); await sleep(1200)
  const me = await cam.where(P), mo = await cam.where('Moss')
  cam.shot(`${out}/${x}_${z}.jpg`)
  console.log(c, P, me?.map(Math.round).join(' '), 'Moss', mo?.map(Math.round).join(' '))
}
