"""MOSS-Live 我的世界搭子 · 成片 v1
用法（在 工程/剪辑/ 下）：
  python3 build.py assets          # 出贴图（背景、标签）
  python3 build.py seg [n ...]     # 渲染分段（不写 n 就全部；一次只跑一个 ffmpeg）
  python3 build.py final           # 字幕 + 拼接 → 成片/
  python3 build.py sheet           # 每段抽一帧拼总览
"""
import json, re, subprocess, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import vo

P = Path(__file__).resolve().parent
ROOT = P.parents[1]
REC = ROOT / "素材/实测录屏/全程-8场-20261212-1746.mov"
PG = ROOT / "素材/Playground录屏"
DEMO = ROOT / "素材/演示动画"
MID = P / "中间"; MID.mkdir(exist_ok=True)
SEG = MID / "段"; SEG.mkdir(exist_ok=True)
ART = MID / "贴图"; ART.mkdir(exist_ok=True)
OUT = ROOT / "成片"; OUT.mkdir(exist_ok=True)
NAME = "MOSS-Live我的世界AI搭子-v6"
SPEED = 1.15                     # 整片倍速（音高不变）
GAP = 0.4
# 游戏画面：裁掉底部 HUD（血条、饱食度、物品栏）和右下小窗，再把小窗完整贴回右下角
CROP = "crop=2506:1410:0:159,scale=1920:1080:flags=lanczos"
def game(i, o):
    return (f"[{i}]split[{o}m][{o}w];[{o}m]{CROP}[{o}g];"
            f"[{o}w]crop=474:624:2512:1201,scale=332:437:flags=lanczos[{o}a];[{o}g][{o}a]overlay=1560:623[{o}]")

PF = "/System/Library/AssetsV2/com_apple_MobileAsset_Font8/86ba2c91f017a3749571a82f2c6d890ac7ffb2fb.asset/AssetData/PingFang.ttc"
def font(size, w=11): return ImageFont.truetype(PF, size, index=w)
BG = (23, 23, 26); INK = (243, 238, 230); ACC = (236, 133, 88); DARKFG = (27, 20, 16)

# ---------------- 时间线 ----------------
# 口播段：units 连在一起念，末尾留 GAP；vis 决定画面
# 实录段：pieces 是录屏原片的 [起, 止]，保留原声
T = [
    dict(units=[0], vis=("grid", [46.5, 194.0, 289.0, 370.0])),
    dict(raw=[(28.5, 33.1), (34.75, 50.6)]),          # 剪掉 Moss 开口那句读错的「铁镐？」
    dict(raw=[(64.8, 82.4)]),
    dict(units=[1], vis=("rec", [(44.0, None)])),
    dict(units=[2], vis=("clip", MID / "vo2-品牌卡.mp4")),
    dict(units=[3, 4, 5], join=0.0, vis=("clip", MID / "vo3-全双工卡.mp4")),
    dict(raw=[(110.0, 157.6)]),
    dict(units=[6], vis=("clip", DEMO / "04-终端-附和与换题.mp4")),
    dict(units=[7], vis=("clip", MID / "vo7-架构图.mp4")),
    dict(units=[8], vis=("avatar", 36.5)),
    dict(units=[9], vis=("clip", MID / "vo9-代码.mp4")),
    dict(units=[10], vis=("rec", [(207.0, None)])),
    dict(raw=[(214.0, 224.0), (233.8, 240.0), (193.6, 198.3)]),
    dict(units=[11], vis=("rec", [(192.0, 196.3), (235.6, None)]), tags=[("big", "1.1 升级 · 看懂画面、主动开口", ("u", 11, "这是"), None)]),
    dict(units=[12], vis=("rec", [(267.0, None)])),
    dict(raw=[(270.2, 279.0), (282.6, 298.4), (303.3, 337.2)]),
    dict(units=[13], vis=("clip", DEMO / "05-终端-边干活边聊.mp4")),
    dict(units=[14], vis=("rec", [(343.6, None)])),
    dict(raw=[(346.6, 357.2), (366.5, 378.0)]),
    dict(units=[15], vis=("clip", DEMO / "06-终端-多人在场.mp4")),
    dict(units=[16], vis=("rec", [(382.7, None)])),
    dict(raw=[(386.2, 399.0), (459.5, 464.65), (474.9, 487.2)],
         tags=[("big", "10 秒后 · 自动待机", ("src", 396.5), ("src", 399.0)), ("big", "1 分钟后", ("src", 459.5), ("src", 462.3))]),
    dict(units=[17], vis=("clip", DEMO / "07-终端-待机唤醒.mp4")),
    dict(units=[18], vis=("rec", [(47.5, 50.85), (194.5, 197.85), (290.0, 293.35), (330.0, None)])),
    dict(units=[19], vis=("pg", PG / "01-Playground选MOSS-Live-1.1.mp4", [(2.55, 5.30), (9.5, 10.62), (12.4, 14.08), (16.9, 18.37), (24.0, None)]),
         tags=[("url", "platform.moss.cn", 0, None), ("big", "MOSS-Live 1.1 限时免费", ("u", 19, "1.1 现在"), None)]),
    dict(units=[20], tail=1.2, vis=("pgfast", PG / "02-API文档-实时音视频对话.mp4"), tags=[("url", "platform.moss.cn", 0, None)]),
]

# 实录字幕：(原片起, 原片止, 说话人, 文字)  说话人：我 / Moss / 朋友
RAWSUB = [
    (28.84, 31.5, "我", "Moss，跟我讲讲铁镐怎么做吧"), (31.5, 32.98, "我", "从挖铁矿开始讲"),
    (35.08, 37.44, "Moss", "行，先说挖矿这步"), (38.46, 39.86, "Moss", "你得先有把石镐"),
    (39.86, 41.9, "Moss", "往下挖到石头底下那种"), (41.9, 43.4, "Moss", "带橙色斑点的铁矿"),
    (43.4, 45.56, "我", "等一下，后面有僵尸"), (47.74, 49.9, "Moss", "看到了，我上去揍它"),
    (65.9, 67.16, "Moss", "搞定了"), (67.16, 69.38, "我", "好了，解决了"),
    (69.38, 71.9, "我", "你刚才铁镐讲到哪了？接着说"),
    (73.64, 75.72, "Moss", "讲到挖铁矿块那儿"), (76.84, 79.48, "Moss", "挖到矿石后别急着做镐"), (79.48, 81.92, "Moss", "得先烧成铁锭"),
    (110.52, 113.6, "我", "Moss，第一天晚上怎么安全过夜？详细说说"),
    (115.3, 118.6, "Moss", "好，第一天晚上安全过夜"), (118.6, 122.4, "Moss", "最稳的就是挖洞封门"),
    (122.5, 122.9, "我", "嗯"),
    (122.9, 125.2, "Moss", "天快黑时别在外面浪"), (125.2, 129.4, "Moss", "直接在附近山壁或地上，挖个两三格深的小洞"),
    (129.4, 133.5, "Moss", "钻进去后，用圆石或泥土把入口堵上"),
    (133.56, 134.88, "我", "对对对"), (135.0, 138.4, "Moss", "怪就进不来了"),
    (138.56, 140.86, "我", "等一下，我想换个问题"), (142.78, 145.36, "Moss", "行啊你说，想问啥"),
    (147.62, 149.88, "我", "你看看我手里现在拿的是什么"),
    (151.42, 154.48, "Moss", "钻石镐啊，蓝绿色那个"), (155.36, 156.86, "Moss", "你手里还切到它了"),
    (194.48, 197.54, "Moss", "岩浆就在你脚边，别踩上去"),
    (214.3, 217.44, "我", "Moss，我先专心玩一会儿，有事你叫我"), (219.96, 223.6, "Moss", "好，你专心玩，有情况我叫你"),
    (235.68, 239.3, "Moss", "快跑！一只苦力怕正朝你冲过来"),
    (270.56, 273.16, "我", "Moss，帮我在这盖个小屋吧"), (275.5, 278.22, "Moss", "行，就在这儿给你盖一间"),
    (283.12, 285.76, "我", "对了，你觉得我先挖矿还是先种地"),
    (287.88, 291.3, "Moss", "先种地，你饱食度看着快见底了"), (291.78, 293.82, "Moss", "肚子空着挖矿可撑不住"),
    (294.42, 297.76, "Moss", "先种小麦，挨着那只马旁边的地，稳一点"),
    (303.8, 305.38, "我", "那第一晚最要注意什么"),
    (307.46, 309.66, "Moss", "最要紧的就是别贪"), (310.78, 312.88, "Moss", "天刚擦黑就赶紧找地方躲"),
    (313.74, 315.68, "Moss", "别想着再挖最后一组矿"), (316.08, 317.86, "Moss", "怪刷出来比你想得快"),
    (319.64, 321.64, "Moss", "你现在小屋已经盖起来了"), (322.44, 324.2, "Moss", "进去把门一封就稳了"),
    (327.06, 330.68, "Moss", "小屋盖好了，就在你面前那座木板房"), (331.28, 334.1, "Moss", "门朝北，进去把门一关"),
    (335.52, 336.62, "Moss", "今晚就稳了"),
    (347.24, 348.72, "朋友", "你晚上想吃什么"), (349.46, 351.3, "我", "随便吧，你点就行"),
    (351.88, 354.38, "朋友", "那我点麻辣烫了，要不要加辣"), (354.88, 356.38, "我", "微辣吧，别太辣"),
    (367.0, 369.48, "我", "Moss，天是不是快黑了"),
    (371.96, 375.04, "Moss", "快黑了，天边就剩一点橙光了"), (375.04, 377.22, "Moss", "赶紧进小屋把门关上"),
    (386.62, 388.98, "我", "Moss，我去倒杯水，等我一下"),
    (461.12, 464.65, "我", "Moss，我回来了，我们刚才说到哪了"),
    (475.24, 479.42, "Moss", "说到第一晚怎么过夜呢，正讲到来不及挖洞的时候"),
    (479.84, 482.66, "Moss", "那就直接找山壁，挖个三格深的小坑"),
    (482.66, 486.76, "Moss", "转身用泥土把口一封，蹲里面等天亮就行"),
]

def sh(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode: print(r.stderr[-3000:]); raise SystemExit(f"失败：{cmd[:6]}")
    return r

def seg_dur(s):
    if "raw" in s: return sum(b - a for a, b in s["raw"])
    j = s.get("join", GAP)
    return sum(vo.dur(i) for i in s["units"]) + j * (len(s["units"]) - 1) + GAP + s.get("tail", 0)

def unit_offsets(s):
    j = s.get("join", GAP); o = 0; res = {}
    for i in s["units"]: res[i] = o; o += vo.dur(i) + j
    return res

# ---------------- 贴图 ----------------
def pill(txt, kind):
    if kind == "corner":
        f = font(30); tw = f.getlength(txt); h = 52; pad = 22; dot = 14
        im = Image.new("RGBA", (int(tw + pad * 2 + dot + 12), h), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
        d.rounded_rectangle([0, 0, im.width - 1, h - 1], 12, fill=(14, 14, 14, 215), outline=(255, 255, 255, 40))
        d.ellipse([pad, h / 2 - dot / 2, pad + dot, h / 2 + dot / 2], fill=(255, 99, 99))
        d.text((pad + dot + 12, (h - 30 * 1.32) / 2), txt, font=f, fill=(255, 255, 255))
    elif kind == "big":
        f = font(46); tw = f.getlength(txt); h = 84; pad = 32
        im = Image.new("RGBA", (int(tw + pad * 2), h), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
        d.rounded_rectangle([0, 0, im.width - 1, h - 1], 16, fill=ACC + (255,))
        d.text((pad, (h - 46 * 1.32) / 2), txt, font=f, fill=DARKFG)
    else:  # url
        f = ImageFont.truetype("/System/Library/Fonts/Menlo.ttc", 36, index=1); tw = f.getlength(txt); h = 72; pad = 28
        im = Image.new("RGBA", (int(tw + pad * 2), h), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
        d.rounded_rectangle([0, 0, im.width - 1, h - 1], 14, fill=(14, 14, 14, 235), outline=ACC + (255,), width=3)
        d.text((pad, (h - 36 * 1.2) / 2), txt, font=f, fill=INK)
    sh_ = Image.new("RGBA", (im.width + 40, im.height + 40), (0, 0, 0, 0))
    a = Image.new("RGBA", im.size, (0, 0, 0, 150)); a.putalpha(im.getchannel("A").point(lambda v: v * 0.6))
    sh_.alpha_composite(a, (20, 26)); sh_ = sh_.filter(ImageFilter.GaussianBlur(10)); sh_.alpha_composite(im, (20, 20))
    return sh_

def art_name(txt): return ART / (re.sub(r"[^\w\-.]", "_", txt) + ".png")

WIN = (160, 44, 1600, 900)
TW, TH_, TG = 800, 450, 24
TX0, TY0 = (1920 - 2 * TW - TG) // 2, 24
TILES = [(TX0 + c * (TW + TG), TY0 + r * (TH_ + TG)) for r in (0, 1) for c in (0, 1)]
def boxes_art(boxes, name_bg, name_mask, g):
    shadow = Image.new("L", (1920, 1080), 0); ds = ImageDraw.Draw(shadow)
    for x, y, w, h in boxes: ds.rounded_rectangle([x, y + 20, x + w, y + h + 20], 16, fill=150)
    shadow = shadow.filter(ImageFilter.GaussianBlur(30))
    gw = Image.composite(Image.new("RGB", g.size, (0, 0, 0)), g, shadow); gw.save(ART / name_bg)
    hole = Image.new("L", (1920, 1080), 255); dh = ImageDraw.Draw(hole)
    for x, y, w, h in boxes: dh.rounded_rectangle([x, y, x + w - 1, y + h - 1], 16, fill=0)
    m = gw.convert("RGBA"); m.putalpha(hole); dm = ImageDraw.Draw(m)
    for x, y, w, h in boxes: dm.rounded_rectangle([x, y, x + w - 1, y + h - 1], 16, outline=(70, 70, 76, 255), width=2)
    m.save(ART / name_mask)
def assets():
    g = Image.new("RGB", (1920, 1080), BG); d = ImageDraw.Draw(g, "RGBA")
    for x in range(0, 1920, 60): d.line([(x, 0), (x, 1080)], fill=(255, 255, 255, 9))
    for y in range(0, 1080, 60): d.line([(0, y), (1920, y)], fill=(255, 255, 255, 9))
    boxes_art([WIN], "bg_win.png", "win_mask.png", g)
    boxes_art([(x, y, TW, TH_) for x, y in TILES], "bg_grid4.png", "grid4_mask.png", g)
    pill("实录 · MOSS-Live 1.1", "corner").save(art_name("corner"))
    for s in T:
        for kind, txt, *_ in s.get("tags", []): pill(txt, kind).save(art_name(txt))
    print("贴图 ok")

# ---------------- 分段渲染 ----------------
ENC = ["-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-r", "30",
       "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2"]

def resolve_t(s, v, pieces=None):
    if v is None: return None
    if isinstance(v, (int, float)): return float(v)
    if v[0] == "u": return unit_offsets(s)[v[1]] + vo.at(v[1], v[2])
    if v[0] == "src":
        o = 0
        for a, b in pieces:
            if a <= v[1] <= b + 1e-6: return o + v[1] - a
            o += b - a
        raise ValueError(v)

def tag_overlays(s, cur, idx, D):
    """返回 (filter 片段, 额外输入)。cur 是当前视频标签名"""
    parts, inputs = [], []
    tags = [("corner", "corner", 0, None)] if "raw" in s else []
    tags += s.get("tags", [])
    for k, (kind, txt, a, b) in enumerate(tags):
        pieces = s.get("raw")
        ta = resolve_t(s, a, pieces) or 0.0; tb = resolve_t(s, b, pieces); tb = D if tb is None else tb
        im = Image.open(art_name(txt)); w_ = im.width
        if kind == "corner": x, y = 28, 22
        elif kind == "big": x, y = (1920 - w_) // 2, 60 if s.get("vis", ("",))[0] not in ("pg", "pgfast") else 860
        else: x, y = 1920 - 160 - w_ + 4, 64
        inputs += ["-loop", "1", "-i", str(art_name(txt))]
        nxt = f"t{k}"
        parts.append(f"[{idx + k}:v]format=rgba[i{k}];[{cur}][i{k}]overlay={x}:{y}:enable='between(t,{ta:.3f},{tb:.3f})'[{nxt}]")
        cur = nxt
    return parts, inputs, cur

def render(n):
    s = T[n]; D = seg_dur(s); out = SEG / f"{n:02d}.mp4"
    inputs, f = [], []
    if "raw" in s:
        for k, (a, b) in enumerate(s["raw"]):
            inputs += ["-ss", f"{a:.3f}", "-t", f"{b - a:.3f}", "-i", str(REC)]
            f.append(game(f"{k}:v", f"r{k}") + f";[r{k}]fps=30,setpts=PTS-STARTPTS[v{k}];[{k}:a]aresample=48000,aformat=channel_layouts=stereo,asetpts=PTS-STARTPTS,afade=t=in:d=0.04,areverse,afade=t=in:d=0.06,areverse[a{k}]")
        nP = len(s["raw"])
        f.append("".join(f"[v{k}][a{k}]" for k in range(nP)) + f"concat=n={nP}:v=1:a=1[vc][ac]")
        idx = nP; cur = "vc"; aout = "ac"
    else:
        vis = s["vis"]; kind = vis[0]
        if kind == "rec":
            pcs = vis[1]; fixed = sum(b - a for a, b in pcs if b is not None); last = D - fixed
            for k, (a, b) in enumerate(pcs):
                L = (b - a) if b is not None else last
                inputs += ["-ss", f"{a:.3f}", "-t", f"{L:.3f}", "-an", "-i", str(REC)]
                f.append(game(f"{k}:v", f"r{k}") + f";[r{k}]fps=30,setpts=PTS-STARTPTS[v{k}]")
            f.append("".join(f"[v{k}]" for k in range(len(pcs))) + f"concat=n={len(pcs)}:v=1:a=0[vc]")
            idx = len(pcs)
        elif kind == "clip":
            inputs += ["-an", "-i", str(vis[1])]
            f.append(f"[0:v]fps=30,tpad=stop_mode=clone:stop_duration={D:.3f},trim=0:{D:.3f},setpts=PTS-STARTPTS[vc]")
            idx = 1
        elif kind == "grid":
            inputs += ["-loop", "1", "-i", str(ART / "bg_grid4.png"), "-loop", "1", "-i", str(ART / "grid4_mask.png")]
            prev = "0:v"
            for k, a in enumerate(vis[1]):
                inputs += ["-ss", f"{a:.3f}", "-t", f"{D:.3f}", "-an", "-i", str(REC)]
                f.append(game(f"{k + 2}:v", f"r{k}") + f";[r{k}]scale={TW}:{TH_}:flags=lanczos,fps=30,setpts=PTS-STARTPTS[g{k}];[{prev}][g{k}]overlay={TILES[k][0]}:{TILES[k][1]}[o{k}]")
                prev = f"o{k}"
            f.append(f"[{prev}][1:v]overlay=0:0,trim=0:{D:.3f},setpts=PTS-STARTPTS[vc]")
            idx = 2 + len(vis[1])
        elif kind == "avatar":
            inputs += ["-ss", f"{vis[1]:.3f}", "-t", f"{D:.3f}", "-an", "-i", str(REC)]
            f.append(f"[0:v]fps=30,split[x][y];[x]{CROP},boxblur=24:3,eq=brightness=-0.18[bg];"
                     f"[y]crop=490:640:2500:1196,scale=-2:860:flags=lanczos[av];[bg][av]overlay=(W-w)/2:40,setpts=PTS-STARTPTS[vc]")
            idx = 1
        elif kind in ("pg", "pgfast"):
            inputs += ["-loop", "1", "-i", str(ART / "bg_win.png"), "-loop", "1", "-i", str(ART / "win_mask.png")]
            x, y, w, h = WIN
            if kind == "pg":
                pcs = vis[2]; fixed = sum(b - a for a, b in pcs if b is not None); last = D - fixed
                for k, (a, b) in enumerate(pcs):
                    L = (b - a) if b is not None else last
                    inputs += ["-ss", f"{a:.3f}", "-t", f"{L:.3f}", "-an", "-i", str(vis[1])]
                    f.append(f"[{k + 2}:v]fps=30,drawbox=x=8:y=970:w=270:h=90:color=0xFAFAFA:t=fill,setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration=2,trim=0:{L:.3f}[p{k}]")
                f.append("".join(f"[p{k}]" for k in range(len(pcs))) + f"concat=n={len(pcs)}:v=1:a=0[pc]")
                idx = 2 + len(pcs)
            else:
                src_d = 19.0; sp = src_d / (D - s.get("tail", 0) - GAP)
                inputs += ["-an", "-i", str(vis[1])]
                f.append(f"[2:v]drawbox=x=1838:y=50:w=60:h=60:color=0xFFFFFF:t=fill,setpts=PTS/{sp:.4f},fps=30,tpad=stop_mode=clone:stop_duration={D:.3f},trim=0:{D:.3f},setpts=PTS-STARTPTS[pc]")
                idx = 3
            f.append(f"[pc]scale={w}:{h}:flags=lanczos[ps];[0:v][ps]overlay={x}:{y}:shortest=0[w1];[w1][1:v]overlay=0:0,trim=0:{D:.3f},setpts=PTS-STARTPTS[vc]")
        cur = "vc"
        # 口播音轨
        offs = unit_offsets(s); ains = []
        for i in s["units"]:
            inputs += ["-i", str(vo.VO / f"{i:03d}.mp3")]
        for j, i in enumerate(s["units"]):
            ms = int(offs[i] * 1000)
            f.append(f"[{idx + j}:a]aresample=48000,aformat=channel_layouts=stereo,adelay={ms}|{ms}[n{j}]")
        nU = len(s["units"])
        f.append("".join(f"[n{j}]" for j in range(nU)) + (f"amix=inputs={nU}:normalize=0," if nU > 1 else "") + f"apad=whole_dur={D:.3f},atrim=0:{D:.3f}[ac]")
        idx += nU; aout = "ac"
    parts, tin, cur = tag_overlays(s, cur, idx, D)
    f += parts; inputs += tin
    f.append(f"[{cur}]trim=0:{D:.3f},setpts=PTS-STARTPTS,format=yuv420p[vo]")
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-threads", "4"] + inputs + ["-filter_complex", ";".join(f), "-map", "[vo]", "-map", f"[{aout}]", "-t", f"{D:.3f}"] + ENC + [str(out)]
    sh(cmd)
    # 响度：整段测一次，统一拉到 -16 LUFS（不做动态压缩）
    r = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(out), "-af", "ebur128", "-f", "null", "-"], capture_output=True, text=True)
    I = float(re.findall(r"I:\s+(-?[\d.]+) LUFS", r.stderr)[-1])
    g = -16.0 - I
    tmp = out.with_suffix(".tmp.mp4")
    sh(["ffmpeg", "-y", "-loglevel", "error", "-i", str(out), "-c:v", "copy", "-af", f"volume={g:.2f}dB,alimiter=limit=0.89:level=false", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", str(tmp)])
    tmp.replace(out)
    print(f"段 {n:02d}  {D:6.2f}s  响度 {I:.1f} → -16 LUFS")

# ---------------- 字幕 ----------------
SOFT = "，、：；,;:"; HARD = "。？！?!"
MAXC = 17
GOOD_AFTER = set("的了是在和把就都也还要会让给到从对跟")
KEEP = ["《我的世界》", "MOSS-Live 1.1", "MOSS-Live", "模思智能", "Playground", "WebSocket", "我的世界", "Mineflayer", "副屏", "苦力怕", "全双工", "半双工", "雪踏乌云", "MOSS API"]
def dwidth(s): return sum(0.55 if c.isascii() else 1.0 for c in s)
def best_break(s, target):
    best, bs = target, 1e9
    for k in range(max(2, target - 9), min(len(s) - 2, target + 9) + 1):
        sc = abs(k - target)
        if s[k - 1] in GOOD_AFTER: sc -= 2.5
        if s[k] in "《「": sc -= 4
        if s[k - 1].isascii() and s[k - 1].isalnum() and s[k].isascii() and s[k].isalnum(): sc += 20
        for w in KEEP:
            for m in re.finditer(re.escape(w), s):
                if m.start() < k < m.end(): sc += 10
        if sc < bs: best, bs = k, sc
    return best
def split_lines(i):
    chars = [(c, t) for c, t in vo.unit(i)["chars"]]
    pieces, cur = [], []
    for c, t in chars:
        cur.append((c, t))
        if c in SOFT + HARD: pieces.append(cur); cur = []
    if cur: pieces.append(cur)
    lines, buf = [], []
    for p in pieces:
        ptxt = "".join(c for c, _ in p)
        if dwidth(ptxt) > MAXC:
            if buf: lines.append(buf); buf = []
            n = -(-int(dwidth(ptxt)) // MAXC); step = len(p) / n; k0 = 0
            for j in range(1, n + 1):
                k1 = best_break(ptxt, round(step * j)) if j < n else len(p)
                if k1 > k0: lines.append(p[k0:k1]); k0 = k1
            continue
        btxt = "".join(c for c, _ in buf)
        if buf and (dwidth(btxt + ptxt) > MAXC or btxt[-1] in HARD): lines.append(buf); buf = []
        buf = buf + p
    if buf: lines.append(buf)
    return [(ln[0][1], "".join(c for c, _ in ln)) for ln in lines]
def display(s):
    s = s.replace("……", " ").replace("「", "").replace("」", "")
    s = s.rstrip("，。、：；？！,;:?! ")
    s = re.sub(r"[，。、；：？！]", "  ", s)
    return s.strip()

def chunks(txt, maxc):
    """实录长句按标点 / 宽度切成几行"""
    parts = [p for p in re.split(r"(?<=[，。？！])", txt) if p]
    out, buf = [], ""
    for p in parts:
        if buf and dwidth(buf + p) > maxc: out.append(buf); buf = p
        else: buf += p
    if buf: out.append(buf)
    return out

def real_dur(n, s):
    f = SEG / f"{n:02d}.mp4"
    if not f.exists(): return seg_dur(s)
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(f)], capture_output=True, text=True)
    return float(r.stdout)

def all_subs():
    res = []; t0 = 0.0
    for n, s in enumerate(T):
        D = seg_dur(s)
        if "raw" in s:
            o = 0
            for a, b in s["raw"]:
                for sa, sb, who, txt in RAWSUB:
                    if sb <= a or sa >= b: continue
                    x, y = max(sa, a) - a + o + t0, min(sb + 0.3, b) - a + o + t0
                    pre = "Moss：" if who == "Moss" else ("朋友：" if who == "朋友" else "")
                    cs = chunks(txt, MAXC - dwidth(pre)); tot = sum(dwidth(c) for c in cs); acc = 0
                    for c in cs:
                        ca = x + (y - x) * acc / tot; acc += dwidth(c); cb = x + (y - x) * acc / tot
                        res.append((ca, cb, who, pre, display(c)))
                o += b - a
        else:
            offs = unit_offsets(s)
            for i in s["units"]:
                ls = split_lines(i); st = t0 + offs[i]; end = st + vo.dur(i)
                for k, (t, txt) in enumerate(ls):
                    a = st + t; b = st + ls[k + 1][0] if k + 1 < len(ls) else min(t0 + D - 0.05, end + 0.25)
                    d = display(txt)
                    if d: res.append((a, b, "vo", "", d))
        t0 += real_dur(n, s)
    res.sort(key=lambda r: r[0])
    for k in range(len(res) - 1):
        if res[k][1] > res[k + 1][0]: res[k] = (res[k][0], res[k + 1][0]) + res[k][2:]
    return res

def ass_ts(x):
    cs = int(round(x * 100)); return f"{cs // 360000}:{cs // 6000 % 60:02d}:{cs // 100 % 60:02d}.{cs % 100:02d}"
def srt_ts(x):
    ms = int(round(x * 1000)); return f"{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}"

def write_subs():
    subs = all_subs()
    head = """[Script Info]
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: S,PingFang SC,58,&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,1,0,0,0,100,100,1,0,1,5,3,2,60,60,40,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    ev = []
    for a, b, who, pre, txt in subs:
        body = txt
        if who == "Moss": body = r"{\c&H5885EC&}" + pre + body
        elif who == "朋友": body = r"{\c&HC6D6D6&}" + pre + r"{\c&HFFFFFF&}" + body
        ev.append(f"Dialogue: 0,{ass_ts(a)},{ass_ts(b)},S,,0,0,0,,{body}")
    (MID / "字幕.ass").write_text(head + "\n".join(ev) + "\n")
    srt = [f"{k + 1}\n{srt_ts(a / SPEED)} --> {srt_ts(b / SPEED)}\n{pre}{txt}\n" for k, (a, b, who, pre, txt) in enumerate(subs)]
    (OUT / f"{NAME}.srt").write_text("\n".join(srt))
    long = [(pre + t) for _, _, _, pre, t in subs if dwidth(pre + t) > MAXC + 3]
    if long: print("偏长的字幕：", long)
    print(f"字幕 {len(subs)} 条")

BGM = ROOT.parents[3] / "02-数字资产/视频剪辑/音乐库/Summers_Here_夏日轻快.mp3"   # Mixkit 免费授权，可商用、无需署名
BGM_LOOP = (0.0, 91.5)        # 循环用的区间（93 秒后是收尾淡出）
BGM_LUFS = -12.9              # 原曲响度
BGM_VO, BGM_RAW = -34.0, -40.0  # 口播段 / 实录段下 BGM 的目标响度
def make_bgm(L, out):
    import numpy as np
    SR = 48000
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(BGM), "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True).stdout
    x = np.frombuffer(raw, np.float32).reshape(-1, 2)[int(BGM_LOOP[0] * SR):int(BGM_LOOP[1] * SR)]
    xf = int(2.0 * SR); ramp = np.linspace(0, 1, xf)[:, None]
    y = x.copy()
    while len(y) < L * SR + SR:
        y = np.concatenate([y[:-xf], y[-xf:] * (1 - ramp) + x[:xf] * ramp, x[xf:]])
    y = y[:int(L * SR)]
    # 音量包络：按段落切换，0.5 秒过渡；开头淡入 1 秒，结尾淡出 3 秒
    g = np.zeros(len(y), np.float32); t0 = 0.0
    for n, sg in enumerate(T):
        d = real_dur(n, sg) / SPEED; lvl = BGM_RAW if "raw" in sg else BGM_VO
        g[int(t0 * SR):int((t0 + d) * SR) + 1] = 10 ** ((lvl - BGM_LUFS) / 20); t0 += d
    g[int(t0 * SR):] = g[int(t0 * SR) - 1] if int(t0 * SR) < len(g) else 0
    k = int(0.5 * SR); g = np.convolve(g, np.ones(k) / k, mode="same").astype(np.float32)
    g[:SR] *= np.linspace(0, 1, SR); g[-3 * SR:] *= np.linspace(1, 0, 3 * SR)
    y = (y * g[:, None]).astype(np.float32)
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", str(out)], input=y.tobytes(), check=True)

def final():
    write_subs()
    lst = MID / "concat.txt"
    lst.write_text("".join(f"file '{SEG / f'{n:02d}.mp4'}'\n" for n in range(len(T))))
    ass = str(MID / "字幕.ass").replace(":", r"\:")
    dry = MID / "无BGM.mkv"
    sh(["ffmpeg", "-y", "-loglevel", "error", "-threads", "4", "-f", "concat", "-safe", "0", "-i", str(lst),
        "-vf", f"ass='{ass}',setpts=PTS/{SPEED},fps=30", "-af", f"rubberband=tempo={SPEED}:pitchq=quality,aresample=48000,volume=2.1dB",
        "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "pcm_s16le", str(dry)])
    L = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(dry)], capture_output=True, text=True).stdout)
    bg = MID / "bgm.wav"; make_bgm(L, bg)
    sh(["ffmpeg", "-y", "-loglevel", "error", "-i", str(dry), "-i", str(bg), "-filter_complex",
        "[0:a][1:a]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.89:level=false[a]",
        "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(OUT / f"{NAME}.mp4")])
    print("成片 ok", OUT / f"{NAME}.mp4")

def sheet():
    t0 = 0; marks = []
    for s in T: marks.append(t0 + min(2.0, seg_dur(s) / 2)); t0 += seg_dur(s)
    print(f"总长 {t0:.1f}s")
    return marks

if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "assets": assets()
    elif cmd == "seg":
        ns = [int(x) for x in sys.argv[2:]] or range(len(T))
        for n in ns: render(n)
    elif cmd == "final": final()
    elif cmd == "subs": write_subs()
    elif cmd == "sheet": print(sheet())
    else: print(__doc__)
