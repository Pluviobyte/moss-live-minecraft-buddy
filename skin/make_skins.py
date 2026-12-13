# 生成 Moss 的多套候选皮肤（64×64，细手臂），输出到 候选/ 目录
# 用法：python3 make_skins.py
import os, random
from PIL import Image

D = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(D, '候选')
os.makedirs(OUT, exist_ok=True)

def hexrgb(h): h = h.lstrip('#'); return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))

# ---------- 共用的脸和头发 ----------
FACE = [  # 头正面（底层）。第 3 行是刘海，各套可以覆盖
    'HHHHHHHH',
    'HHLHHHHH',
    'HHHHHHHH',
    'HSSSSSSH',
    'HKKSSKKH',
    'HWESSEWH',
    'HBSmmSBH',
    'hSSSSSSh',
]
HEAD_R = ['HHHHHHHH', 'HHHLHHHH', 'HHHHHHHH', 'HHHHHHHH', 'HHHHHSSH', 'HHHHHSSH', 'hHHHHHSH', 'hhHHHHHH']
HEAD_L = [r[::-1] for r in HEAD_R]
HEAD_B = ['HHHHHHHH', 'HHHLHHHH', 'HHHHLHHH', 'HHHHHHHH', 'HHHHHHHH', 'HHHHHHHH', 'HhHHHHhH', 'hhhhhhhh']
HEAD_T = ['HHHHHHHH', 'HHLLHHHH', 'HHHLLHHH', 'HHHHHHHH', 'HHHHHHHH', 'HHHHLHHH', 'HHHHHLHH', 'HHHHHHHH']
HAT_F = ['........', '........', '.H....H.', 'H......H', 'H......H', 'H......H', 'H......H', 'h......h']
HAT_R = ['........', '........', 'HHHHHHHH', 'HHHH...H', 'HHHH...H', 'HHHH...H', 'hHHH...h', 'hhhh...h']

FACE_PAL = {'S': '#f6d2b8', 's': '#e6b496', 'W': '#ffffff', 'B': '#f4a3a8', 'm': '#e58a94'}

SKINS = [
    dict(key='01-森系树苗', name='森系树苗', note='蜂蜜金发、绿背带裤，头上一片小叶子，最贴 Moss 这个名字',
         pal={'H': '#d9a75a', 'h': '#ad7c38', 'L': '#f1cd8a', 'K': '#5a3a22', 'E': '#3f9a4a',
              'C': '#f6efdc', 'c': '#dcd2b8', 'A': '#5f9e5a', 'a': '#467c43', 'T': '#e8bf4e', 'O': '#ffffff', 'F': '#7a5236', 'f': '#5c3d27', 'G': '#6cc24a', 'g': '#3f8a35'},
         bangs='HSHHHHSH',
         body=['CCCCCCCC', 'CACCCCAC', 'CACCCCAC', 'CAAAAAAC', 'CATAATAC', 'CAAAAAAC', 'CAAAAAAC', 'aAAAAAAa', 'AAAAAAAA', 'AAAaaAAA', 'AAAaaAAA', 'aaaaaaaa'],
         body_back=['CCCCCCCC', 'CACCCCAC', 'CCACCACC', 'CCCAACCC', 'CCAAAACC', 'CAAAAAAC', 'CAAAAAAC', 'aAAAAAAa', 'AAAAAAAA', 'AAAAAAAA', 'AAAAAAAA', 'aaaaaaaa'],
         arm=['CCC', 'CCC', 'CCC', 'ccc', 'SSS', 'SSS', 'SSS', 'SSS', 'SSS', 'SSS', 'SSS', 'sss'],
         leg=['AAAA', 'AAAA', 'AAAA', 'AAAA', 'aaaa', 'SSSS', 'SSSS', 'SSSS', 'OOOO', 'OOOO', 'FFFF', 'ffff'],
         hat_extra={(40, 8): ['.....gG.', '......G.']},
         hair_back=6),
    dict(key='02-银发卫衣', name='银发卫衣', note='银白长发、黑色宽松卫衣配紫色点缀，酷一点、年轻向',
         pal={'H': '#e9ebf3', 'h': '#b4b9cb', 'L': '#ffffff', 'K': '#3a3450', 'E': '#8a5cf6',
              'A': '#2b2b35', 'a': '#1c1c24', 'T': '#f2f2f2', 'X': '#8a5cf6', 'O': '#26262e', 'F': '#f2f2f2', 'f': '#8a5cf6'},
         bangs='HSHHSHSH',
         body=['AAaaaaAA', 'AAATAAAA', 'AAATATAA', 'AAAAATAA', 'AAAAAAAA', 'AAAXXAAA', 'AAAAAAAA', 'AaaaaaaA', 'AaAAAAaA', 'AaaaaaaA', 'aaaaaaaa', 'aaaaaaaa'],
         body_back=['aaaaaaaa', 'aAAAAAAa', 'aaAAAAaa', 'AAAAAAAA', 'AAAAAAAA', 'AAAAAAAA', 'AAAAAAAA', 'AAAAAAAA', 'AAAAAAAA', 'AAAAAAAA', 'aaaaaaaa', 'aaaaaaaa'],
         arm=['AAA', 'AAA', 'AAA', 'AAA', 'AAA', 'AAA', 'AAA', 'AAA', 'AAA', 'aaa', 'aaa', 'SSS'],
         leg=['aaaa', 'aaaa', 'aaaa', 'SSSS', 'SSSS', 'OOOO', 'OOOO', 'OOOO', 'OOOO', 'OOOO', 'FFFF', 'ffff'],
         hair_back=7),
    dict(key='03-粉发水手服', name='粉发水手服', note='粉色长发、白色水手服配藏青领和红领结，甜一点',
         pal={'H': '#ff9ec7', 'h': '#e2709f', 'L': '#ffd3e6', 'K': '#6a2a48', 'E': '#e0457b',
              'C': '#ffffff', 'c': '#e3e6ef', 'N': '#2d3a6b', 'n': '#1f2a52', 'R': '#e5484d', 'O': '#ffffff', 'F': '#2a2a2f', 'f': '#18181c'},
         bangs='HSHHSHHH',
         body=['NNNCCNNN', 'CNNRRNNC', 'CCNRRNCC', 'CCCRRCCC', 'CCCCCCCC', 'CCCCCCCC', 'cCCCCCCc', 'NNNNNNNN', 'NnNnNnNn', 'NnNnNnNn', 'NnNnNnNn', 'nNnNnNnN'],
         body_back=['NNNNNNNN', 'NNNNNNNN', 'NCCCCCCN', 'NNNNNNNN', 'CCCCCCCC', 'CCCCCCCC', 'cCCCCCCc', 'NNNNNNNN', 'NnNnNnNn', 'NnNnNnNn', 'NnNnNnNn', 'nNnNnNnN'],
         arm=['CCC', 'CCC', 'CCC', 'NNN', 'SSS', 'SSS', 'SSS', 'SSS', 'SSS', 'SSS', 'SSS', 'sss'],
         leg=['NnNn', 'NnNn', 'nNnN', 'SSSS', 'SSSS', 'SSSS', 'OOOO', 'OOOO', 'OOOO', 'OOOO', 'FFFF', 'ffff'],
         hair_back=8),
    dict(key='04-黑长直红风衣', name='黑长直红风衣', note='黑色长直发、酒红长风衣配金扣，偏御姐',
         pal={'H': '#2a2733', 'h': '#17151d', 'L': '#4d4866', 'K': '#120f16', 'E': '#d98c2b',
              'A': '#8e2b35', 'a': '#6b1f28', 'T': '#e0b048', 'C': '#1f1f24', 'X': '#3a2a22', 'k': '#2b2b30', 'F': '#3a2a22', 'f': '#24190f'},
         bangs='HHSHHSHH',
         body=['AACCCCAA', 'AAACCAAA', 'AAACCAAA', 'AATAATAA', 'AAAAAAAA', 'AATAATAA', 'XXXTXXXX', 'AAAAAAAA', 'AAAaAAAA', 'AAAaAAAA', 'AAAaAAAA', 'aaaaaaaa'],
         body_back=['AAAAAAAA', 'AAAAAAAA', 'AAAAAAAA', 'AAAAAAAA', 'AAAAAAAA', 'AAAAAAAA', 'XXXXXXXX', 'AAAAAAAA', 'AAAaAAAA', 'AAAaAAAA', 'AAAaAAAA', 'aaaaaaaa'],
         arm=['AAA', 'AAA', 'AAA', 'AAA', 'AAA', 'AAA', 'AAA', 'AAA', 'AAA', 'TTT', 'aaa', 'SSS'],
         leg=['kkkk', 'kkkk', 'kkkk', 'kkkk', 'kkkk', 'kkkk', 'kkkk', 'FFFF', 'FFFF', 'FFFF', 'FFFF', 'ffff'],
         pants=['AAAA', 'AAAA', 'AAAA', 'aaaa'],
         hair_back=8),
    dict(key='05-冒险者马尾', name='冒险者马尾', note='红棕马尾、皮马甲配腰带和长靴，最像《我的世界》里的冒险家',
         pal={'H': '#b5532e', 'h': '#8a3b1f', 'L': '#d97a4a', 'K': '#4a2214', 'E': '#3d7fd1',
              'C': '#f1e6cf', 'c': '#d8caa9', 'A': '#6b4630', 'a': '#523422', 'X': '#3b2a1e', 'T': '#d8b04a', 'P': '#4d5b3a', 'p': '#3c4a2c', 'F': '#5a3b26', 'f': '#3f2918'},
         bangs='HSHHHSHH',
         body=['ACCCCCCA', 'AACCCCAA', 'AAACCAAA', 'AAACCAAA', 'AAACCAAA', 'AAACCAAA', 'aAACCAAa', 'aAACCAAa', 'XXXTXXXX', 'PPPPPPPP', 'PPPPPPPP', 'pppppppp'],
         body_back=['AAAAAAAA', 'AAAAAAAA', 'AAAAAAAA', 'AAAAAAAA', 'AAAAAAAA', 'AAAAAAAA', 'aAAAAAAa', 'aAAAAAAa', 'XXXXXXXX', 'PPPPPPPP', 'PPPPPPPP', 'pppppppp'],
         arm=['CCC', 'CCC', 'CCC', 'CCC', 'ccc', 'SSS', 'SSS', 'SSS', 'aaa', 'aaa', 'SSS', 'sss'],
         leg=['PPPP', 'PPPP', 'PPPP', 'PPPP', 'PPPP', 'PPPP', 'pppp', 'FFFF', 'FFFF', 'FFFF', 'FFFF', 'ffff'],
         ponytail=True, hair_back=0),
    dict(key='06-赛博耳机', name='赛博耳机', note='黑发青色挑染、白色短夹克，戴青色耳机，科技感',
         pal={'H': '#22253a', 'h': '#141621', 'L': '#3be0e6', 'K': '#0d0f18', 'E': '#3be0e6',
              'C': '#f2f4f7', 'c': '#c9ced8', 'A': '#1c1c24', 'a': '#111116', 'T': '#3be0e6', 'F': '#f2f4f7', 'f': '#3be0e6', 'Q': '#2f3444'},
         bangs='HSHHSHSH',
         body=['CCAAAACC', 'CCAAAACC', 'CCATTACC', 'CCAAAACC', 'CCAAAACC', 'CCAAAACC', 'cTAAAATc', 'AAAAAAAA', 'AAAAAAAA', 'AAAAAAAA', 'AAAAAAAA', 'aaaaaaaa'],
         body_back=['CCCCCCCC', 'CCCCCCCC', 'CCTTTTCC', 'CCCCCCCC', 'CCCCCCCC', 'CCCCCCCC', 'cTTTTTTc', 'AAAAAAAA', 'AAAAAAAA', 'AAAAAAAA', 'AAAAAAAA', 'aaaaaaaa'],
         arm=['CCC', 'CCC', 'CCC', 'CCC', 'CCC', 'CCC', 'CCC', 'CCC', 'TTT', 'SSS', 'SSS', 'sss'],
         leg=['AAAA', 'AAAA', 'AAAA', 'AAAA', 'AAAA', 'AAAA', 'AAAA', 'AAAA', 'aaaa', 'FFFF', 'FFFF', 'ffff'],
         headphones=True, hair_back=5, tips=True),
]


def make(v, seed=7):
    rnd = random.Random(seed)
    pal = {**FACE_PAL, **v['pal']}
    img = Image.new('RGBA', (64, 64), (0, 0, 0, 0))

    def put(x, y, rows, shade=True):
        for r, row in enumerate(rows):
            for c, k in enumerate(row):
                if k in pal:
                    rgb = hexrgb(pal[k])
                    if shade and k not in 'WEKm':
                        f = 1 + rnd.uniform(-0.035, 0.035)
                        rgb = tuple(max(0, min(255, round(ch * f))) for ch in rgb)
                    img.putpixel((x + c, y + r), rgb + (255,))

    def col(rows, i): return [r[i] for r in rows]
    def side(rows, w): return [r[0] * w for r in rows]  # 侧面沿用正面最左一列

    # 头
    face = list(FACE); face[2] = v.get('bangs', face[2])
    put(8, 0, HEAD_T); put(16, 0, ['h' * 8] * 8)
    put(0, 8, HEAD_R); put(8, 8, face); put(16, 8, HEAD_L); put(24, 8, HEAD_B)
    # 帽子层：头发的立体感
    put(40, 8, HAT_F); put(32, 8, HAT_R); put(48, 8, [r[::-1] for r in HAT_R])
    put(56, 8, ['........', '........', 'HHHHHHHH', 'HHHHHHHH', 'HHHHHHHH', 'HHHHHHHH', 'HhHHHHhH', 'hhhhhhhh'])
    if v.get('tips'):  # 发尾挑染
        put(56, 8, ['........'] * 6 + ['LLLLLLLL', 'LhLLLLhL'])
        put(32, 8, ['........'] * 6 + ['LLLL...L', 'LLLL...L']); put(48, 8, ['........'] * 6 + ['L...LLLL', 'L...LLLL'])
    if v.get('headphones'):  # 耳机：两侧耳罩 + 头顶头梁
        put(32, 8, ['........', '........', '........', '...QQQ..', '...QTQ..', '...QQQ..'], shade=False)
        put(48, 8, ['........', '........', '........', '..QQQ...', '..QTQ...', '..QQQ...'], shade=False)
        put(40, 0, ['........', '........', '........', 'QQQQQQQQ'], shade=False)
    for (x, y), rows in v.get('hat_extra', {}).items(): put(x, y, rows)
    if v.get('ponytail'):  # 后脑扎马尾
        put(56, 8, ['........', '........', '........', '...hh...', '..hLHh..', '..hHHh..', '...HH...', '...HH...'])

    # 身体
    body, back = v['body'], v['body_back']
    put(20, 16, [body[0]] * 4); put(28, 16, [body[-1]] * 4)
    put(20, 20, body); put(32, 20, back)
    put(16, 20, side(body, 4)); put(28, 20, [r[-1] * 4 for r in body])
    # 长发披在背后（外套层）
    hb = v.get('hair_back', 0)
    if hb:
        rows = ['HHHHHHHH'] * (hb - 1) + ['hHhHHhHh']
        put(32, 36, rows); put(16, 36, ['HHHH'] * (hb - 2)); put(28, 36, ['HHHH'] * (hb - 2))
        put(20, 36, ['H......H', 'H......H', 'h......h'])
    if v.get('ponytail'):
        put(32, 36, ['...HH...', '...HH...', '...hH...', '...hh...'])
        put(20, 36, ['H......H', 'h......h'])

    # 手臂（细）
    arm = v['arm']
    for x, y in ((40, 16), (32, 48)):
        put(x + 4, y, [arm[0]] * 4); put(x + 7, y, [arm[-1]] * 4)
        put(x, y + 4, side(arm, 4)); put(x + 4, y + 4, arm); put(x + 7, y + 4, side(arm, 4)); put(x + 11, y + 4, arm)

    # 腿
    leg = v['leg']
    for x, y in ((0, 16), (16, 48)):
        put(x + 4, y, [leg[0]] * 4); put(x + 8, y, [leg[-1]] * 4)
        for i in range(4): put(x + 4 * i, y + 4, leg)
    if v.get('pants'):  # 风衣下摆盖住大腿（裤子层）
        for x, y in ((0, 36), (0, 52)):
            for i in range(4): put(x + 4 * i, y, v['pants'])
    return img


if __name__ == '__main__':
    for v in SKINS:
        make(v).save(os.path.join(OUT, v['key'] + '.png'))
        print(v['key'], '—', v['note'])
