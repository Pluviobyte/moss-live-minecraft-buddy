"""生成 README 用的动态数据流图：assets/flow-{light,dark}.svg（英文）和 .zh-CN.svg（中文）

用法：
    pip install fonttools uharfbuzz
    FONTS_DIR=<放 Inter.ttf / NotoSansSC.ttf / JetBrainsMono.ttf 的目录> python3 assets/src/make_flow_svg.py assets

文字全部转成路径（GitHub 的 raw 图片不让加载字体），动画用 SMIL，<img> 里也能播。
"""
from __future__ import annotations

import math
import sys
from pathlib import Path

from textpath import Typesetter

W, H = 1440, 760
V = 640.0       # 光流速度 px/s
STREAK = 110.0  # 光尾长度

THEMES = {
    'light': dict(bg='#FAFAF9', ink='#0A0A0A', muted='#55555B', faint='#9C9CA3', hair='#E2E2E6', dot='#E7E7EA',
                  acc='#6D4AFF', c=['#0E9F6E', '#0284C7', '#D97706'], agent_fill='#0A0A0A', agent_text='#FAFAF9',
                  glow=0.10),
    'dark': dict(bg='#0B0B0D', ink='#F4F4F5', muted='#A1A1AA', faint='#6E6E78', hair='#27272C', dot='#1A1A1F',
                 acc='#9B8CFF', c=['#34D399', '#38BDF8', '#FBBF24'], agent_fill='#F4F4F5', agent_text='#0B0B0D',
                 glow=0.16),
}

CY = 430
YX, YR = 160, 46                 # 你
AV0, AV1 = 330, 560              # 形象页
BR0, BR1 = 720, 950              # 中转程序
BXC = (BR0 + BR1) / 2
MX, MR = 1245, 66                # MOSS-Live
BH = 40                          # 方块半高
BOT_Y0, BOT_Y1 = 600, 680        # 第二行
SV0, SV1 = 1100, 1390            # 服务器
DR0, DR1 = 96, 560               # 导演脚本
LANE = 12                        # 双向线的间距


def cubic(p0, p1, p2, p3):
    def pt(t):
        u = 1 - t
        return (u**3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t**3 * p3[0],
                u**3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t**3 * p3[1])
    pts = [pt(i / 200) for i in range(201)]
    length = sum(math.dist(pts[i], pts[i + 1]) for i in range(200))
    d = f'M{p0[0]},{p0[1]} C{p1[0]},{p1[1]} {p2[0]},{p2[1]} {p3[0]},{p3[1]}'
    return d, length


def line(p0, p1):
    return f'M{p0[0]},{p0[1]} L{p1[0]},{p1[1]}', math.dist(p0, p1)


class Anim:
    """所有动画共用一个周期，先排时间线，最后统一换算 keyTimes。"""

    def __init__(self):
        self.items = []

    def streak(self, d, length, color, ts, s=STREAK, width=2.4):
        travel = length + s + 8
        self.items.append(('streak', d, length, color, ts, ts + travel / V, s, width))
        return ts + (length + 4) / V  # 光头到达终点的时刻

    def pulse(self, cx, cy, r, color, ts, grow=24, dur=1.0, width=1.5):
        self.items.append(('pulse', cx, cy, r, color, ts, dur, grow, width))

    def box_pulse(self, x0, y0, x1, y1, color, ts, grow=12, dur=0.8, width=1.4):
        self.items.append(('box', x0, y0, x1, y1, color, ts, dur, grow, width))

    def render(self, T):
        def kt(*ts):
            return ';'.join(f'{min(max(t / T, 0), 1):.4f}' for t in ts)
        out = []
        for it in self.items:
            kind = it[0]
            if kind == 'streak':
                _, d, L, color, t0, t1, s, w = it
                for frac, op, ww in ((1.0, 0.16, w), (0.5, 0.42, w), (0.16, 1.0, w + 0.8)):
                    sk = s * frac
                    o0, o1 = sk + 4, sk - (L + s + 4)
                    out.append(
                        f'<path d="{d}" fill="none" stroke="{color}" stroke-width="{ww}" stroke-linecap="round" '
                        f'stroke-opacity="{op}" stroke-dasharray="{sk:.1f} {L + s + 40:.1f}" stroke-dashoffset="{o0:.1f}">'
                        f'<animate attributeName="stroke-dashoffset" dur="{T:.2f}s" repeatCount="indefinite" '
                        f'keyTimes="{kt(0, t0, t1, T)}" values="{o0:.1f};{o0:.1f};{o1:.1f};{o1:.1f}"/></path>')
            elif kind == 'pulse':
                _, cx, cy, r, color, t0, dur, grow, w = it
                t1 = t0 + dur
                out.append(
                    f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="none" stroke="{color}" stroke-width="{w}" opacity="0">'
                    f'<animate attributeName="r" dur="{T:.2f}s" repeatCount="indefinite" keyTimes="{kt(0, t0, t1, T)}" '
                    f'values="{r};{r};{r + grow};{r + grow}" calcMode="spline" keySplines="0 0 1 1;.2 .7 .3 1;0 0 1 1"/>'
                    f'<animate attributeName="opacity" dur="{T:.2f}s" repeatCount="indefinite" '
                    f'keyTimes="{kt(0, t0, t0 + 0.05, t1, T)}" values="0;0;.7;0;0"/></circle>')
            elif kind == 'box':
                _, x0, y0, x1, y1, color, t0, dur, g, w = it
                t1 = t0 + dur
                out.append(
                    f'<rect x="{x0}" y="{y0}" width="{x1 - x0}" height="{y1 - y0}" rx="14" fill="none" stroke="{color}" '
                    f'stroke-width="{w}" opacity="0">'
                    f'<animate attributeName="x" dur="{T:.2f}s" repeatCount="indefinite" keyTimes="{kt(0, t0, t1, T)}" values="{x0};{x0};{x0 - g};{x0 - g}"/>'
                    f'<animate attributeName="y" dur="{T:.2f}s" repeatCount="indefinite" keyTimes="{kt(0, t0, t1, T)}" values="{y0};{y0};{y0 - g};{y0 - g}"/>'
                    f'<animate attributeName="width" dur="{T:.2f}s" repeatCount="indefinite" keyTimes="{kt(0, t0, t1, T)}" values="{x1 - x0};{x1 - x0};{x1 - x0 + 2 * g};{x1 - x0 + 2 * g}"/>'
                    f'<animate attributeName="height" dur="{T:.2f}s" repeatCount="indefinite" keyTimes="{kt(0, t0, t1, T)}" values="{y1 - y0};{y1 - y0};{y1 - y0 + 2 * g};{y1 - y0 + 2 * g}"/>'
                    f'<animate attributeName="opacity" dur="{T:.2f}s" repeatCount="indefinite" '
                    f'keyTimes="{kt(0, t0, t0 + 0.05, t1, T)}" values="0;0;.7;0;0"/></rect>')
        return ''.join(out)


EN = {'说一句话，游戏里的 Moss 就去做': 'Say it out loud. Moss does it in the game.',
      'MOSS-Live 1.1 全双工语音：边听边说、能看游戏画面、会调工具。中转程序把它接到游戏里的 AI 角色上。':
          'MOSS-Live 1.1 is full-duplex: it listens while talking, watches the game and calls tools. A small bridge wires it to an in-game bot.',
      '01  你': '01  YOU',
      '02  形象页 · 浏览器': '02  AVATAR · BROWSER',
      '03  中转程序': '03  BRIDGE',
      '04  模型': '04  MODEL',
      '你': 'You',
      '说话 · 打断 · 玩游戏': 'Talk · interrupt · play',
      '声音 · 游戏画面': 'voice · screen',
      '形象页': 'Avatar page',
      '采音 · 共享画面': 'Mic · screen share',
      '播放声音 · 对口型': 'Playback · lip sync',
      '本地 WebSocket': 'local WebSocket',
      '中转程序': 'Bridge',
      '持有 Key · 转发音视频': 'Holds the key · relays A/V',
      '执行工具 · 主动提醒': 'Runs tools · proactive nudges',
      '音频 · 画面帧': 'audio · video frames',
      '声音 · 字幕 · 工具调用': 'voice · captions · tool calls',
      '全双工 · 听 · 看 · 说': 'Full-duplex · listen · see · talk',
      '语义打断 · 附和不停': 'Semantic barge-in · backchannel',
      '工具调用': 'tool call',
      '事件': 'events',
      '游戏里的 Moss': 'Moss in the game',
      '砍树 · 盖房 · 打怪 · 跟随 · 叫停': 'wood · hut · fight · follow · stop',
      '我的世界服务器': 'Minecraft server',
      '本机 Java 版': 'local, Java Edition',
      '导演脚本（可选，macOS）': 'Director (optional, macOS)',
      '按剧本注入台词 · 控镜头 · 录屏': 'Scripted lines · camera · screen recording',
      '干完了 · 来怪了 · 天黑了': 'done · mob nearby · nightfall',
      }


def build(theme: str, lang: str = 'en') -> str:
    t = THEMES[theme]
    ts = Typesetter()
    an = Anim()
    base, top = [], []
    a, b = base.append, top.append
    green, blue, amber = t['c']

    def tx(x, y, s, size, wght=400, fill=None, anchor='start', mono=False, tracking=0.0, layer=None):
        if lang == 'en':
            s = EN.get(s, s)
        g, w = ts.text(x, y, s, size, wght, fill or t['ink'], anchor, mono, tracking)
        (layer or a)(g)
        return w

    def box(x0, y0, x1, y1, title, slug, accent=None):
        b(f'<rect x="{x0}" y="{y0}" width="{x1 - x0}" height="{y1 - y0}" rx="14" fill="{t["bg"]}" '
          f'stroke="{accent or t["hair"]}" stroke-width="1.5"/>')
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        tx(cx, cy - 2, title, 21, 600, anchor='middle', layer=b)
        tx(cx, cy + 22, slug, 14, 400, t['faint'], 'middle', mono=True, layer=b)

    # 标题区
    tx(96, 84, 'HOW IT WORKS', 15, 500, t['acc'], mono=True, tracking=3.2)
    tx(96, 136, '说一句话，游戏里的 Moss 就去做', 40, 700)
    tx(96, 176, 'MOSS-Live 1.1 全双工语音：边听边说、能看游戏画面、会调工具。中转程序把它接到游戏里的 AI 角色上。', 19, 400, t['muted'])

    for x, s, anc in ((YX, '01  你', 'middle'), ((AV0 + AV1) / 2, '02  形象页 · 浏览器', 'middle'),
                      (BXC, '03  中转程序', 'middle'), (MX, '04  模型', 'middle')):
        tx(x, 262, s, 14, 500, t['faint'], anc, mono=True, tracking=1.2)

    up, dn = CY - LANE, CY + LANE

    # 你 → 形象页
    d1, L1 = line((YX + YR + 2, CY), (AV0, CY))
    a(f'<path d="{d1}" fill="none" stroke="{t["hair"]}" stroke-width="1.2"/>')
    tx((YX + YR + AV0) / 2, CY - 16, '声音 · 游戏画面', 14, 450, t['faint'], 'middle')
    # 形象页 ↔ 中转
    d2u, L2 = line((AV1, up), (BR0, up))
    d2d, _ = line((BR0, dn), (AV1, dn))
    for d in (d2u, d2d):
        a(f'<path d="{d}" fill="none" stroke="{t["hair"]}" stroke-width="1.2"/>')
    tx((AV1 + BR0) / 2, up - 16, '本地 WebSocket', 14, 450, t['faint'], 'middle')
    # 中转 ↔ MOSS
    ex = MX - math.sqrt(MR * MR - LANE * LANE) - 2
    d3u, L3 = line((BR1, up), (ex, up))
    d3d, _ = line((ex, dn), (BR1, dn))
    for d in (d3u, d3d):
        a(f'<path d="{d}" fill="none" stroke="{t["hair"]}" stroke-width="1.2"/>')
    tx((BR1 + ex) / 2, up - 16, '音频 · 画面帧', 14, 450, t['faint'], 'middle')
    tx((BR1 + ex) / 2, dn + 30, '声音 · 字幕 · 工具调用', 14, 450, t['faint'], 'middle')
    tx((BR1 + ex) / 2, CY + 5, 'WSS', 12, 500, t['faint'], 'middle', mono=True, tracking=1.5)

    # 中转 ↓ Moss（工具） / ↑（事件）
    tool_x, ev_x = BXC - 28, BXC + 28
    d4, L4 = line((tool_x, CY + BH), (tool_x, BOT_Y0))
    d5, L5 = line((ev_x, BOT_Y0), (ev_x, CY + BH))
    for d in (d4, d5):
        a(f'<path d="{d}" fill="none" stroke="{t["hair"]}" stroke-width="1.2"/>')
    tx(tool_x - 14, (CY + BH + BOT_Y0) / 2 + 2, '工具调用', 14, 450, t['faint'], 'end')
    tx(tool_x - 14, (CY + BH + BOT_Y0) / 2 + 22, 'POST /act', 12, 400, t['faint'], 'end', mono=True)
    tx(ev_x + 14, (CY + BH + BOT_Y0) / 2 + 2, '事件', 14, 450, t['faint'])
    tx(ev_x + 14, (CY + BH + BOT_Y0) / 2 + 22, '干完了 · 来怪了 · 天黑了', 12, 400, t['faint'])
    # Moss → 服务器
    by = (BOT_Y0 + BOT_Y1) / 2
    d6, L6 = line((BR1, by), (SV0, by))
    a(f'<path d="{d6}" fill="none" stroke="{t["hair"]}" stroke-width="1.2"/>')
    tx((BR1 + SV0) / 2, by - 14, 'Mineflayer', 12, 400, t['faint'], 'middle', mono=True)
    # 导演脚本 → 中转（虚线）
    d7, L7 = cubic((DR1, by), (640, by), (640, CY + 26), (BR0, CY + 26))
    a(f'<path d="{d7}" fill="none" stroke="{t["faint"]}" stroke-width="1" stroke-dasharray="3 5"/>')

    # ---- 时间线 ----
    t0 = 0.15
    t1 = an.streak(d1, L1, t['acc'], t0)
    an.box_pulse(AV0, CY - BH, AV1, CY + BH, t['acc'], t1 - 0.05)
    t2 = an.streak(d2u, L2, t['acc'], t1 + 0.05)
    t3 = an.streak(d3u, L3, t['acc'], t2 + 0.05)
    an.pulse(MX, CY, MR, t['acc'], t3 - 0.05, grow=28, dur=0.9, width=1.6)
    # MOSS 先说一句「这就去」，同时发工具调用
    t4 = an.streak(d3d, L3, green, t3 + 0.45)
    an.streak(d3d, L3, blue, t3 + 0.62, s=70)
    t5 = an.streak(d4, L4, green, t4 + 0.05)
    an.box_pulse(BR0, BOT_Y0, BR1, BOT_Y1, green, t5 - 0.05)
    t6 = an.streak(d6, L6, green, t5 + 0.1)
    an.box_pulse(SV0, BOT_Y0, SV1, BOT_Y1, green, t6 - 0.05)
    # 声音回到你
    tv = an.streak(d2d, L2, blue, t3 + 0.62 + (L3 + 4) / V + 0.05)
    d1b = line((AV0, CY), (YX + YR + 2, CY))[0]
    an.streak(d1b, L1, blue, tv + 0.05)
    an.pulse(YX, CY, YR, blue, tv + 0.05 + L1 / V, grow=18, dur=0.8, width=1.3)
    # 干完了：事件回中转 → MOSS → 主动汇报
    t7 = an.streak(d5, L5, amber, t6 + 0.9)
    t8 = an.streak(d3u, L3, amber, t7 + 0.05)
    an.pulse(MX, CY, MR, amber, t8 - 0.05, grow=28, dur=0.9, width=1.6)
    t9 = an.streak(d3d, L3, blue, t8 + 0.4)
    t10 = an.streak(d2d, L2, blue, t9 + 0.05)
    t11 = an.streak(d1b, L1, blue, t10 + 0.05)
    an.pulse(YX, CY, YR, blue, t11 - 0.05, grow=18, dur=0.8, width=1.3)
    # 导演脚本偶尔注入一句
    an.streak(d7, L7, t['faint'], 0.6, s=40, width=1.8)

    # ---- 节点 ----
    b(f'<circle cx="{YX}" cy="{CY}" r="{YR}" fill="{t["bg"]}" stroke="{t["ink"]}" stroke-width="1.6"/>')
    tx(YX, CY + 10, '你', 28, 700, anchor='middle', layer=b)
    tx(YX, CY + YR + 34, '说话 · 打断 · 玩游戏', 16, 450, t['muted'], 'middle')

    box(AV0, CY - BH, AV1, CY + BH, '形象页', 'avatar.html')
    tx((AV0 + AV1) / 2, CY + BH + 34, '采音 · 共享画面', 16, 450, t['muted'], 'middle')
    tx((AV0 + AV1) / 2, CY + BH + 58, '播放声音 · 对口型', 16, 400, t['faint'], 'middle')

    box(BR0, CY - BH, BR1, CY + BH, '中转程序', 'bridge/server.mjs')
    tx(BXC, CY - BH - 42, '持有 Key · 转发音视频', 16, 450, t['muted'], 'middle')
    tx(BXC, CY - BH - 18, '执行工具 · 主动提醒', 16, 400, t['faint'], 'middle')

    a(f'<circle cx="{MX}" cy="{CY}" r="150" fill="url(#glow)"/>')
    b(f'<circle cx="{MX}" cy="{CY}" r="{MR}" fill="{t["agent_fill"]}"/>')
    tx(MX, CY - 2, 'MOSS-Live', 21, 650, t['agent_text'], 'middle', layer=b)
    tx(MX, CY + 22, '1.1', 15, 500, t['agent_text'], 'middle', mono=True, layer=b)
    tx(MX, CY + MR + 34, '全双工 · 听 · 看 · 说', 16, 450, t['muted'], 'middle')
    tx(MX, CY + MR + 58, '语义打断 · 附和不停', 16, 400, t['faint'], 'middle')

    box(BR0, BOT_Y0, BR1, BOT_Y1, '游戏里的 Moss', 'bot/bot.mjs · :3100')
    tx(BXC, BOT_Y1 + 32, '砍树 · 盖房 · 打怪 · 跟随 · 叫停', 15, 450, t['muted'], 'middle')
    box(SV0, BOT_Y0, SV1, BOT_Y1, '我的世界服务器', 'server/ · :25565')
    tx((SV0 + SV1) / 2, BOT_Y1 + 32, '本机 Java 版', 15, 450, t['muted'], 'middle')

    b(f'<rect x="{DR0}" y="{BOT_Y0}" width="{DR1 - DR0}" height="{BOT_Y1 - BOT_Y0}" rx="14" fill="{t["bg"]}" '
      f'stroke="{t["faint"]}" stroke-width="1" stroke-dasharray="4 5"/>')
    tx((DR0 + DR1) / 2, by - 2, '导演脚本（可选，macOS）', 19, 600, anchor='middle', layer=b)
    tx((DR0 + DR1) / 2, by + 22, '按剧本注入台词 · 控镜头 · 录屏', 14, 400, t['faint'], 'middle', layer=b)

    T = round(t11 + 1.2, 2)
    anim = an.render(T)

    dots = (f'<pattern id="dots" width="24" height="24" patternUnits="userSpaceOnUse">'
            f'<circle cx="1" cy="1" r="1" fill="{t["dot"]}"/></pattern>')
    glow = (f'<radialGradient id="glow"><stop offset="0" stop-color="{t["acc"]}" stop-opacity="{t["glow"]}"/>'
            f'<stop offset="1" stop-color="{t["acc"]}" stop-opacity="0"/></radialGradient>')
    blur = ('<filter id="bloom" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.4" result="b"/>'
            '<feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>')
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">'
            f'<defs>{ts.defs_svg()}{dots}{glow}{blur}</defs>'
            f'<rect width="{W}" height="{H}" fill="{t["bg"]}"/><rect width="{W}" height="{H}" fill="url(#dots)"/>'
            f'{"".join(base)}<g filter="url(#bloom)">{anim}</g>{"".join(top)}</svg>')


if __name__ == '__main__':
    out = Path(sys.argv[1]).resolve()
    for lang, suffix in (('en', ''), ('zh', '.zh-CN')):  # 英文是默认，中文版给 README.zh-CN.md 用
        for name in THEMES:
            p = out / f'flow-{name}{suffix}.svg'
            p.write_text(build(name, lang))
            print(p, f'{p.stat().st_size / 1024:.0f} KB')
