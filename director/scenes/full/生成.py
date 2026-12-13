# 生成「全程」各场剧本（一条录屏连着跑完）。改这里再运行：python3 生成.py
import json
HOSTILE = ['zombie', 'skeleton', 'creeper', 'spider', 'drowned', 'husk', 'witch', 'enderman', 'slime', 'zombie_villager']
def clear_mobs(): return [{'mc': f'kill @e[type=minecraft:{m}]'} for m in HOSTILE]
MOSS_BUFF = [{'mc': 'effect give Moss resistance 3600 4 true'}, {'mc': 'effect give Moss regeneration 3600 2 true'}, {'mc': 'effect give Moss saturation 3600 1 true'}, {'mc': 'effect give Moss fire_resistance 3600 0 true'}]
# 机位都是踩点挑过的开阔地（踩点.mjs）：玩家和 Moss 定点传送，玩家面朝 Moss，避免落到树冠或山坡背后
SPOT = {
  '平原花海': ((64, 71, -63), (59, 71, -62)),
  '向日葵平原': ((-1404, 111, 1371), (-1409, 111, 1372)),
  '平原橡树': ((34, 71, -63), (30, 70, -63)),
  '草原樱花边': ((-1339, 112, 1307), (-1343, 111, 1308)),
  '热带草原村庄': ((171, 79, 69), (162, 75, 64)),  # 玩家在高处，Moss 在坡下平地盖房（findFlatSite 会选 162,75,59），整座小屋都在画面里
  '湖边': ((290, 66, -32), (284, 66, -32)),
  '樱花林': ((-1376, 113, 1314), (-1381, 112, 1314)),
}
def go(spot, time):
  (x, y, z), (mx, my, mz) = SPOT[spot]
  return [{'mc': f'tp Moss {mx} {my} {mz}'}, {'mc': f'tp {{P}} {x} {y} {z} facing entity Moss eyes'}, {'mc': f'time set {time}'},
          {'mc': 'execute at {P} run fill ~-8 ~-1 ~-8 ~8 ~2 ~8 minecraft:air replace minecraft:tall_grass'},  # 高草会挡住怪和岩浆
          *clear_mobs(), *MOSS_BUFF, {'wait': 2}, {'face': 'Moss', 'ms': 900}]
done = lambda t=40: {'until': 'Moss 说完了', 'from': 'now', 'timeout': t}
start = lambda t=15: {'until': 'Moss 开始说话', 'from': 'now', 'timeout': t}

S = {}
S['00-准备'] = [
  {'mark': '00 准备'},
  # 1.21.11 的游戏规则名改成了小写下划线
  {'mc': 'gamerule spawn_mobs false'}, {'mc': 'gamerule mob_griefing false'}, {'mc': 'gamerule advance_time false'},
  {'mc': 'gamerule advance_weather false'}, {'mc': 'gamerule fire_spread_radius_around_player 0'}, {'mc': 'weather clear'}, {'mc': 'difficulty easy'},
  *clear_mobs(),
  {'mc': 'effect give {P} resistance 3600 4 true'}, {'mc': 'effect give {P} saturation 3600 1 true'},
  {'mc': 'effect give {P} fire_resistance 3600 0 true'}, {'mc': 'effect give {P} regeneration 3600 1 true'},
  {'mc': 'effect give Moss resistance 3600 2 true'}, {'mc': 'effect give Moss saturation 3600 1 true'},
  {'mc': 'item replace entity {P} weapon.mainhand with minecraft:stone_sword'},
  {'session': {'scenario': {'preset': 'eager', 'description': '和玩家一起玩我的世界生存模式，看着画面陪玩、帮忙。'}, 'idle_timeout_s': 0}},
]
S['01-语义打断'] = [
  {'mark': '01 语义打断 + 断点续说（平原花海，清晨）'},
  *go('平原花海', 1000),
  {'shot': '01-开场'},
  {'say': 'Moss，跟着我，我们去前面看看。'},
  {'until': '调用工具 follow_player|Moss 说完了', 'from': 'now', 'timeout': 12},
  {'walk': 'w', 'secs': 3.5}, {'look': [-350, 0, 900]}, {'walk': 'w', 'secs': 2}, {'face': 'Moss', 'ms': 1100},
  {'shot': '01-Moss跟上来'},
  {'say': 'Moss，跟我讲讲铁镐怎么做吧，从挖铁矿开始讲。'},
  start(), {'track': 'Moss', 'secs': 8, 'bg': True}, {'wait': 6},
  {'mc': 'execute at {P} rotated as {P} rotated ~ 0 run summon zombie ^1 ^ ^-5 {equipment:{head:{id:"minecraft:leather_helmet",count:1}}}'},  # 戴头盔，白天不着火
  {'wait': 1.2},
  {'track': 'stop'},
  {'say': '等一下！后面有僵尸！', 'nowait': True},
  {'face': 'zombie', 'ms': 650},
  {'track': 'zombie', 'secs': 12, 'bg': True},
  {'until': '被打断|被中止', 'from': 'say', 'timeout': 8},
  {'shot': '01-回头看僵尸'},
  {'until': '任务结束 fight_monster', 'from': 'scene', 'timeout': 25},
  {'shot': '01-Moss打完'},
  {'track': 'stop'}, {'mc': 'kill @e[type=minecraft:zombie]'},
  {'face': 'Moss', 'ms': 900}, {'wait': 1.5},
  {'say': '好了，解决了。你刚才铁镐讲到哪了？接着说。'},
  start(), {'view': 'back'}, {'shot': '01-续说-背后视角'}, {'wait': 6}, {'view': 'first'},
  {'track': 'Moss', 'secs': 40, 'bg': True},
  done(60), {'track': 'stop'}, {'wait': 2},
]
S['02-附和不打断'] = [
  {'mark': '02 附和不打断 + 换问题 + 看手里（向日葵平原，正午）'},
  *go('向日葵平原', 6000),
  {'shot': '02-向日葵平原'},
  {'say': 'Moss，第一天晚上怎么安全过夜？详细说说。'},
  start(), {'track': 'Moss', 'secs': 6, 'bg': True}, {'wait': 5}, {'track': 'stop'},
  {'walk': 'a', 'secs': 1.2}, {'face': 'Moss', 'ms': 600},
  {'say': '嗯嗯。'}, {'wait': 4},
  {'look': [500, -60, 1400]}, {'wait': 1}, {'face': 'Moss', 'ms': 1200},
  {'say': '对对对。'}, {'wait': 3},
  {'shot': '02-附和后还在说'},
  {'say': '等一下，我想换个问题。'},
  {'until': '被打断|被中止|Moss 说完了', 'from': 'now', 'timeout': 8},
  {'mc': 'item replace entity {P} weapon.mainhand with minecraft:diamond_pickaxe'},
  {'look': [0, 120, 500]}, {'wait': 1},
  {'say': '你看看我手里现在拿的是什么？'},
  start(), {'shot': '02-看手里'}, done(30), {'face': 'Moss', 'ms': 800}, {'wait': 2},
]
def watch_scene(tag, preset, spot, note):
  return [
    {'mark': f'{tag} 看画面主动提醒（{preset}，{note}）'},
    {'session': {'scenario': {'preset': preset}}},
    *go(spot, 11200),
    {'mc': 'difficulty easy'},
    {'say': 'Moss，我先专心玩一会儿，有事你叫我。'}, done(20),
    {'look': [600, 0, 1500]}, {'walk': 'w', 'secs': 2},
    {'mc': 'execute at {P} rotated as {P} rotated ~ 0 run summon creeper ^ ^ ^8'},  # 正前方，朝玩家走过来
    {'wait': 0.5}, {'face': 'creeper', 'ms': 500}, {'track': 'creeper', 'secs': 14, 'bg': True},
    {'wait': 1}, {'shot': f'{tag}-苦力怕出现'},
    {'until': 'Moss：|调用工具', 'from': 'now', 'timeout': 14},
    {'wait': 2}, {'shot': f'{tag}-看苦力怕'}, {'track': 'stop'},
    {'mc': 'kill @e[type=minecraft:creeper]'},
    {'wait': 3},
    {'look': [-400, 0, 1000]},
    {'mc': 'execute at {P} rotated as {P} rotated ~ 0 run fill ^-1 ^-1 ^3 ^1 ^-1 ^5 minecraft:lava'},
    {'look': [0, 200, 600]}, {'wait': 0.5}, {'shot': f'{tag}-岩浆'},
    {'walk': 'w', 'secs': 0.5},
    {'until': 'Moss：|调用工具', 'from': 'now', 'timeout': 15},
    {'walk': 's', 'secs': 0.8},
    {'wait': 3},
    {'mc': 'execute at {P} rotated as {P} rotated ~ 0 run fill ^-2 ^-1 ^1 ^2 ^-1 ^7 minecraft:grass_block replace minecraft:lava'},
    {'mc': 'execute at {P} run fill ~-8 ~-1 ~-8 ~8 ~2 ~8 minecraft:air replace minecraft:fire'},
    {'look': [0, -200, 600]}, {'face': 'Moss', 'ms': 900}, {'wait': 2},
  ]
S['03-积极提醒'] = watch_scene('03', 'eager', '平原橡树', '平原黄昏')
S['04-谨慎对比'] = watch_scene('04', 'cautious', '湖边', '湖边黄昏')
S['04-谨慎对比'].append({'session': {'scenario': {'preset': 'eager'}}})
S['05-边聊边做事'] = [
  {'mark': '05 边聊边做事（热带草原，上午）'},
  {'mc': 'fill 156 74 53 168 82 65 minecraft:air replace minecraft:oak_planks'},  # 拆掉上一遍盖的小屋
  *go('热带草原村庄', 2000),
  {'mc': 'clear Moss'}, {'mc': 'give Moss minecraft:oak_log 20'},  # 木头给够，直接开盖
  {'say': 'Moss，帮我在这儿盖个小屋吧。'},
  {'until': '调用工具 build_hut', 'from': 'now', 'timeout': 20},
  {'track': 'Moss', 'secs': 12, 'bg': True}, {'until': 'Moss 说完了', 'from': 'say', 'timeout': 30},
  {'wait': 4}, {'shot': '05-Moss开始盖'},
  {'track': 'Moss', 'secs': 20, 'bg': True},
  {'say': '对了，你觉得我先挖矿还是先种地？'}, done(40),
  {'view': 'back'}, {'shot': '05-边干活边聊'}, {'wait': 4}, {'view': 'first'},
  {'track': 'Moss', 'secs': 20, 'bg': True},
  {'say': '那第一晚最要注意什么？'}, done(40),
  {'track': 'Moss', 'secs': 180, 'bg': True},
  {'until': '任务结束 build_hut', 'from': 'scene', 'timeout': 180},
  {'track': 'stop'}, {'face': 'Moss', 'ms': 900}, {'shot': '05-小屋盖好'},
  {'wait': 3}, {'view': 'back'}, {'look': [800, 0, 3000]}, {'wait': 1}, {'view': 'first'}, {'wait': 2},
]
S['06-多人在场'] = [
  {'mark': '06 多人在场，不抢话（草原樱花边，日落）'},
  *go('草原樱花边', 12300),
  {'look': [-300, -40, 1500]}, {'shot': '06-日落'},
  {'say': '哎，你晚上想吃什么？', 'who': '朋友'},
  {'say': '随便吧，你点就行。'},
  {'say': '那我点麻辣烫了啊，要不要加辣？', 'who': '朋友'},
  {'say': '微辣吧，别太辣。'},
  {'wait': 8}, {'shot': '06-Moss没插话'},
  {'face': 'Moss', 'ms': 1000},
  {'say': 'Moss，天是不是快黑了？'}, start(), done(30), {'wait': 2},
]
S['07-待机和唤醒'] = [
  {'mark': '07 待机和唤醒（樱花林）'},
  *go('樱花林', 4000),
  {'shot': '07-樱花林'},
  {'session': {'idle_timeout_s': 10, 'wake_policy': {'type': 'speech'}}},
  {'say': 'Moss，我去倒杯水，等我一下。'}, done(20),
  {'look': [700, 40, 3000]},
  {'until': '（待机）', 'timeout': 40}, {'shot': '07-待机'}, {'wait': 5},
  {'face': 'Moss', 'ms': 1200},
  {'say': 'Moss，我回来了。我们刚才说到哪了？'},
  {'until': '（唤醒）', 'from': 'say', 'timeout': 15}, start(), done(40),
  {'session': {'idle_timeout_s': 0}},
  {'mark': '结束'},
]
for k, v in S.items():
  json.dump(v, open(f'{k}.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('\n'.join(S))
