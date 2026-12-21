#!/usr/bin/env python3
"""娯楽の画像素材（Codex で生成したシート）を切り分けて、ゲームで使う WebP にする。

使い方: python3 scripts/casino_assets.py <元のシートのフォルダ> [出力先=src/assets/casino]
元のシートはリポジトリに入れない（大きいので /mnt/project-files/casino/src/ に置く）。
白い背景・焼き込まれた市松模様は、マスの外周につながる明るい無彩色の部分として透明にする。
"""
import sys, os
import numpy as np
from PIL import Image
from scipy import ndimage

SRC = sys.argv[1]
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), '..', 'src', 'assets', 'casino')
os.makedirs(OUT, exist_ok=True)


def load(name):
    return np.array(Image.open(os.path.join(SRC, name + '.png')).convert('RGBA')).astype(np.int32)


def remove_bg(a, tol=26, big=0, light=True, only_light=False):
    """外周につながる背景色の部分を透明にする。big>0 なら、それ以上の面積の明るい無彩色の塊（窓・穴）も抜く"""
    h, w, _ = a.shape
    rgb = a[..., :3]
    ring = np.concatenate([rgb[:3].reshape(-1, 3), rgb[-3:].reshape(-1, 3), rgb[:, :3].reshape(-1, 3), rgb[:, -3:].reshape(-1, 3)])
    bg = np.median(ring, axis=0)
    dist = np.sqrt(((rgb - bg) ** 2).sum(-1))
    mx, mn = rgb.max(-1), rgb.min(-1)
    near = (dist < tol) & (not only_light)
    if light:  # 市松模様・灰色の区切り線も背景とみなす（明るい無彩色）
        near |= (mx - mn < 14) & (mn > 200)
    near &= a[..., 3] > 0
    lab, n = ndimage.label(near)
    edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    mask = np.isin(lab, list(edge))
    if big:
        sizes = ndimage.sum(np.ones_like(lab), lab, range(n + 1))
        mask |= np.isin(lab, [i for i in range(1, n + 1) if sizes[i] >= big])
    alpha = a[..., 3].astype(np.float64)
    alpha[mask] = 0
    # 縁をなめらかに：背景に接する画素は背景との近さで薄くする
    grown = ndimage.binary_dilation(mask, iterations=2) & ~mask
    soft = np.clip((dist - tol * 0.5) / (tol * 1.6), 0, 1)
    alpha[grown] = alpha[grown] * np.maximum(soft[grown], 0.25)
    out = a.copy()
    out[..., 3] = alpha.astype(np.int32)
    return out


def halo(a, lo=110, hi=235):
    """生成時についた半透明の色のにじみを消す"""
    out = a.copy()
    al = a[..., 3].astype(np.float64)
    out[..., 3] = (np.clip((al - lo) / (hi - lo), 0, 1) * 255).astype(np.int32)
    return out


def trim(a, pad=4, th=10):
    ys, xs = np.where(a[..., 3] > th)
    if len(ys) == 0:
        return a
    y0, y1, x0, x1 = max(ys.min() - pad, 0), min(ys.max() + pad + 1, a.shape[0]), max(xs.min() - pad, 0), min(xs.max() + pad + 1, a.shape[1])
    return a[y0:y1, x0:x1]


def drop_specks(a, frac=0.004, th=10):
    """切り抜きで残った小さな点・線（本体から離れたごく小さい塊）を消す"""
    lab, n = ndimage.label(a[..., 3] > th)
    if n <= 1:
        return a
    sizes = ndimage.sum(np.ones_like(lab), lab, range(n + 1))
    small = [i for i in range(1, n + 1) if sizes[i] < sizes[1:].sum() * frac]
    out = a.copy()
    out[..., 3][np.isin(lab, small)] = 0
    return out


def save(a, name, size, q=82, square=False):
    im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), 'RGBA')
    if square:  # 正方形の透明なキャンバスの中央に置く（リールの絵柄の大きさをそろえる）
        s = max(im.size)
        c = Image.new('RGBA', (s, s), (0, 0, 0, 0))
        c.paste(im, ((s - im.size[0]) // 2, (s - im.size[1]) // 2))
        im = c
    w, h = size
    im.thumbnail((w, h), Image.LANCZOS)
    opaque = im.getchannel('A').getextrema()[0] == 255
    path = os.path.join(OUT, name + '.webp')
    if opaque:
        im.convert('RGB').save(path, 'WEBP', quality=q, method=6)
    else:
        im.save(path, 'WEBP', quality=q, method=6, alpha_quality=90)
    return os.path.getsize(path)


def cells(a, cols, rows):
    h, w = a.shape[0] // rows, a.shape[1] // cols
    return [a[r * h:(r + 1) * h, c * w:(c + 1) * w] for r in range(rows) for c in range(cols)]


total = 0


def put(a, name, size, **kw):
    global total
    total += save(a, name, size, **kw)


# ===== スロット =====
SYMS = ['T', 'J', 'Q', 'K', 'A', 'H3', 'H2', 'H1', 'W', 'S', 'B']
for sheet, themes in [('slot_sheet01', ['golden', 'cyber']), ('slot_sheet02', ['galaxy', 'dragon']), ('slot_sheet03', ['wallst', None])]:
    cs = cells(load(sheet), 6, 4)
    for ti, t in enumerate(themes):
        if not t:
            continue
        for si, s in enumerate(SYMS):
            # v43.1：文字（10/J/Q/K/A）の穴に残った白い背景も抜き、離れた小さな点を消す
            letter = s in ('T', 'J', 'Q', 'K', 'A')
            a = remove_bg(cs[ti * 12 + si], big=300) if letter else remove_bg(cs[ti * 12 + si])
            put(trim(drop_specks(a) if letter else a), f'slot_{t}_{s}', (128, 128), square=True, q=78)
CLASSIC = ['CH', 'LE', 'OR', 'PL', 'GR', 'ML', 'BE', 'B1', 'B2', 'B3', 'S7', 'GB']
cs = cells(load('slot_sheet03'), 6, 4)
for i, s in enumerate(CLASSIC):
    put(trim(remove_bg(cs[12 + i])), f'cl_{s}', (128, 128), square=True, q=78)
cs = cells(load('slot_sheet04'), 6, 4)
for i, s in enumerate(['CR', 'DI', 'W']):
    put(trim(remove_bg(cs[i])), f'cl_{s}', (128, 128), square=True, q=78)
for sheet, names in [('slot_cabinet01', ['golden', 'cyber', 'galaxy', 'dragon']), ('slot_cabinet02', ['wallst', 'classic7', 'fruit', 'goldrush'])]:
    for i, c in enumerate(cells(load(sheet), 2, 2)):
        put(trim(remove_bg(c, big=6000)), f'cab_{names[i]}', (220, 330), q=76)

# ===== スロットの絵柄 v2（v43.1：ユーザー提供の透明背景のシート 6×9・1マス192px）=====
# 1〜5行目：ビデオスロット5機種の H3 H2 H1 W S B（10/J/Q/K/A は上の v26.6 の絵のまま）
# 6行目：ロビーのテーブルゲームの印、7〜9行目：クラシックの15種。9行目の4〜6マスは意図的な空白（絵がないのが正しい）
V2 = 'slot_symbols_v2'
if os.path.exists(os.path.join(SRC, V2 + '.png')):
    v2 = cells(load(V2), 6, 9)
    V2_NAMES = [f'slot_{t}_{s}' for t in ['golden', 'cyber', 'galaxy', 'dragon', 'wallst'] for s in ['H3', 'H2', 'H1', 'W', 'S', 'B']]
    V2_NAMES += [f'lb_ico_{g}' for g in ['roulette', 'blackjack', 'baccarat', 'dice', 'poker', 'hilo']]
    V2_NAMES += [f'cl_{s}' for s in ['CH', 'LE', 'OR', 'PL', 'GR', 'ML', 'BE', 'B1', 'B2', 'B3', 'S7', 'GB', 'CR', 'DI', 'W']]
    V2_NAMES += [None, None, None]  # 意図的な空白のマス
    for c, name in zip(v2, V2_NAMES):
        filled = int((c[..., 3] > 10).sum())
        if name is None:
            assert filled == 0, f'{V2}: 空白のはずのマスに絵がある'
            continue
        assert filled > 2000, f'{V2}: {name} のマスが空（読み込みか並びの誤り）'
        put(trim(drop_specks(c)), name, (128, 128), square=True, q=80)

# ===== ルーレット =====
put(trim(remove_bg(load('roulette_bowl'), big=20000), pad=0), 'rl_bowl', (560, 560), q=78)
put(trim(remove_bg(load('roulette_rotor'), big=20000), pad=0), 'rl_rotor', (560, 560), q=78)
cs = cells(load('roulette_sheet'), 6, 4)
put(trim(remove_bg(cs[0])), 'rl_ball', (48, 48))
CHIPS = ['100', '500', '1k', '5k', '10k', '50k', '100k', '500k', '1m', '10m']
for i, c in enumerate(CHIPS):
    put(trim(remove_bg(cs[4 + i], tol=18)), f'chip_{c}', (96, 96))

# ===== トランプ・テーブル =====
cs = cells(load('cards_sheet01'), 4, 4)
FACES = ['JS', 'QS', 'KS', 'JH', 'QH', 'KH', 'JD', 'QD', 'KD', 'JC', 'QC', 'KC']
for i, f in enumerate(FACES):
    put(trim(remove_bg(cs[i], only_light=True), pad=0), f'face_{f}', (150, 225), q=78)
for i, b in enumerate(['navy', 'red', 'green', 'black']):
    if b != 'red':
        continue
    put(trim(remove_bg(cs[12 + i], only_light=True), pad=0), f'back_{b}', (150, 225), q=72)
cs = cells(load('cards_sheet02'), 6, 4)
put(trim(remove_bg(cs[14])), 'die_tumble_a', (128, 128))
put(trim(remove_bg(cs[15])), 'die_tumble_b', (128, 128))

# ===== ロビー =====
for sheet, names in [('lobby_sheet01', [None, 'roulette', 'blackjack', 'poker']), ('lobby_sheet02', ['lottery', 'racing', None, 'hall'])]:
    for i, c in enumerate(cells(load(sheet), 2, 2)):
        if names[i]:
            put(c, f'lb_{names[i]}', (420, 280), q=68)

# ===== 宝くじ =====
cs = cells(load('lottery_sheet01'), 6, 4)
for i, s in enumerate(['crown', 'diamond', 'bell', 'clover', 'star', 'sakura', 'coin', 'heart']):
    put(trim(remove_bg(cs[i])), f'sc_{s}', (128, 128), square=True)
TK = ['mini', 'normal', 'jumbo', 'super', 'millionaire', 'mega', 'scratch', 'loto']
for i, c in enumerate(cells(load('lottery_tickets'), 2, 4)):
    put(trim(halo(c, 150, 250), pad=0, th=200), f'tk_{TK[i]}', (480, 160), q=70)

# ===== 競馬 =====
hs = load('racing_horses')
row = hs[1290:]
for i in range(6):
    put(trim(halo(row[:, i * 170 + 2:(i + 1) * 170 + 2])), f'portrait_{i}', (112, 112))
sc = load('racing_scenery')
put(sc[:543], 'rc_stand', (600, 450), q=66)

print(f'total {total / 1024:.0f} KB')
