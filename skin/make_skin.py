# 生成 Moss 的游戏皮肤（64×64，细手臂），和小窗里的像素女生同一套配色
# 用法：python3 make_skin.py  → 输出 moss.png 和预览图 preview.png
from PIL import Image
import os
D = os.path.dirname(os.path.abspath(__file__))
P = {'H': '#7a4a32', 'h': '#5a3322', 'L': '#9a6244', 'S': '#f3c7a5', 's': '#dfa985', 'W': '#ffffff', 'E': '#5b63d9',
     'B': '#f29a9a', 'M': '#b0485f', 'P': '#f48fb1', 'p': '#d96f95', 'C': '#fff7f2', 'K': '#c2557a', 'k': '#a8466a',
     'O': '#ffffff', 'o': '#e8e2ee', 'F': '#6b4a3a', 'G': '#6cc24a', 'g': '#4f9a35', 'D': '#9b6b43', '.': None}
img = Image.new('RGBA', (64, 64), (0, 0, 0, 0))
def put(x, y, rows):
    for r, row in enumerate(rows):
        for c, k in enumerate(row):
            if P.get(k): img.putpixel((x + c, y + r), Image.new('RGB', (1, 1), P[k]).getpixel((0, 0)) + (255,))
def fill(x, y, w, h, k): put(x, y, [k * w] * h)

# ---- 头（8×8×8）----
fill(8, 0, 8, 8, 'H')                       # 头顶
put(8, 0, ['HHHHHHHH', 'HLLHHHHH', 'HHLLHHHH', 'HHHHHHHH', 'HHHHHHHH', 'HHHHHHHH', 'HHHHHHHH', 'hhhhhhhh'])
fill(16, 0, 8, 8, 'h')                      # 头底
put(8, 8, ['HHHHHHHH',                      # 脸
           'HHHHHHHH',
           'HSHHSHSH',
           'HSSSSSSH',
           'HWESSEWH',
           'HBSSSSBH',
           'HSSMMSSH',
           'hSSSSSSh'])
put(0, 8, ['HHHHHHHH', 'HHHHHHHH', 'HHHHHHHH', 'HHHHHHSS', 'HHHHHHSS', 'HHHHHSSS', 'hHHHHHSs', 'hhHHHHHs'])  # 右侧
put(16, 8, ['HHHHHHHH', 'HHHHHHHH', 'HHHHHHHH', 'SSHHHHHH', 'SSHHHHHH', 'SSSHHHHH', 'sSHHHHHh', 'sHHHHHhh'])  # 左侧
put(24, 8, ['HHHHHHHH', 'HHHLHHHH', 'HHHHLHHH', 'HHHHHHHH', 'HHHHHHHH', 'HHHHHHHH', 'HhHHHHhH', 'hhhhhhhh'])  # 后脑
# 帽子层：草方块发夹
put(40, 8, ['........', '.....GG.', '.....DD.', '........', '........', '........', '........', '........'])
put(32, 8, ['........', '.GG.....', '.DD.....', '........', '........', '........', '........', '........'])

# ---- 身体（8×12×4）----
fill(20, 16, 8, 4, 'P'); fill(28, 16, 8, 4, 'K')
put(20, 20, ['PPPCCPPP', 'pPPPCPPp', 'pPPPPPPp', 'pPPPPPPp', 'pPPPPPPp', 'pPPPPPPp', 'pPPPPPPp', 'FFFFFFFF',
             'KkKkKkKk', 'KkKkKkKk', 'KkKkKkKk', 'kKkKkKkK'])
side = ['PPPP', 'PPPP', 'PPPP', 'PPPP', 'PPPP', 'pPPp', 'pPPp', 'FFFF', 'KkKk', 'KkKk', 'KkKk', 'kKkK']
put(16, 20, side); put(28, 20, side)
put(32, 20, ['HHHHHHHH', 'HHHHHHHH', 'HHHHHHHH', 'hHHHHHHh', 'hHHhHHHh', '.hHHhHh.'.replace('.', 'P'), 'pPPPPPPp', 'FFFFFFFF',
             'KkKkKkKk', 'KkKkKkKk', 'KkKkKkKk', 'kKkKkKkK'])

# ---- 手臂（细，3×12×4）----
def arm(x, y):  # x,y = 该手臂贴图块左上角（右臂 40,16；左臂 32,48）
    fill(x + 4, y, 3, 4, 'P'); fill(x + 7, y, 3, 4, 's')                        # 顶 / 底
    col4 = ['PPPP'] * 3 + ['pppp'] + ['SSSS'] * 7 + ['ssss']
    col3 = ['PPP'] * 3 + ['ppp'] + ['SSS'] * 7 + ['sss']
    put(x, y + 4, col4); put(x + 4, y + 4, col3); put(x + 7, y + 4, col4); put(x + 11, y + 4, col3)
arm(40, 16); arm(32, 48)

# ---- 腿（4×12×4）：裙摆 + 腿 + 白袜 + 鞋 ----
def leg(x, y):
    fill(x + 4, y, 4, 4, 'K'); fill(x + 8, y, 4, 4, 'F')
    col = ['KkKk', 'KkKk', 'kKkK', 'SSSS', 'SSSS', 'SSSS', 'SSSS', 'sSSs', 'OOOO', 'oOOo', 'FFFF', 'FFFF']
    for i in range(4): put(x + 4 * i, y + 4, col)
leg(0, 16); leg(16, 48)

# 外套层：长发从两边垂到肩膀前面
put(20, 36, ['H......H', 'H......H', 'h......h', 'h......h'])
put(16, 36, ['H...', 'H...', 'h...']); put(28, 36, ['...H', '...H', '...h'])

img.save(os.path.join(D, 'moss.png'))

# ---- 预览：正面 + 背面，平铺放大 ----
def crop(x, y, w, h): return img.crop((x, y, x + w, y + h))
def view(front=True):
    v = Image.new('RGBA', (16, 32), (0, 0, 0, 0))
    if front:
        v.alpha_composite(crop(8, 8, 8, 8), (4, 0)); v.alpha_composite(crop(40, 8, 8, 8), (4, 0))
        v.alpha_composite(crop(20, 20, 8, 12), (4, 8)); v.alpha_composite(crop(20, 36, 8, 12), (4, 8))
        v.alpha_composite(crop(44, 20, 3, 12), (1, 8)); v.alpha_composite(crop(36, 52, 3, 12), (12, 8))
        v.alpha_composite(crop(4, 20, 4, 12), (4, 20)); v.alpha_composite(crop(20, 52, 4, 12), (8, 20))
    else:
        v.alpha_composite(crop(24, 8, 8, 8), (4, 0)); v.alpha_composite(crop(56, 8, 8, 8), (4, 0))
        v.alpha_composite(crop(32, 20, 8, 12), (4, 8))
        v.alpha_composite(crop(51, 20, 3, 12), (12, 8)); v.alpha_composite(crop(43, 52, 3, 12), (1, 8))
        v.alpha_composite(crop(12, 20, 4, 12), (8, 20)); v.alpha_composite(crop(28, 52, 4, 12), (4, 20))
    return v
k = 14
out = Image.new('RGBA', (16 * k * 2 + 60 + 64 * 5 + 30, 32 * k + 40), (40, 40, 44, 255))
out.alpha_composite(view(True).resize((16 * k, 32 * k), Image.NEAREST), (20, 20))
out.alpha_composite(view(False).resize((16 * k, 32 * k), Image.NEAREST), (16 * k + 50, 20))
out.alpha_composite(img.resize((64 * 5, 64 * 5), Image.NEAREST), (16 * k * 2 + 80, 20))
out.save(os.path.join(D, 'preview.png'))
print('ok')
