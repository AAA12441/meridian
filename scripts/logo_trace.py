#!/usr/bin/env python3
"""企業ロゴのレイヤー部品（v26.5）：assets/logo_src/sheetNN.png（Codex で生成した透明背景の部品を、透明度だけのグレースケールにしたもの。 1536×1024・6×4 の部品シート）を
切り分けてベクター（SVG パス）にし、src/engine/logo/parts_gen.ts を書き出す。
座標は 256×256（中心 128,128）。土台は 200px、記号は 116px、外枠は 228px に正規化する。
使い方: pip install potracer pillow numpy scipy && python3 scripts/logo_trace.py
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageFilter
import potrace
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets', 'logo_src')
OUT = os.path.join(ROOT, 'src', 'engine', 'logo', 'parts_gen.ts')

SYM_IDS = [
  # sheet04
  'ai_dev','chip_design','foundry','semi_equip','semi_mat','memory','optical','network','datacenter','cloud','cyber','software',
  'saas','quantum','robot','physical_ai','elec_parts','oil','natgas','coal','nuclear','uranium','solar','wind',
  # sheet05
  'utility','grid','battery','hydrogen','gold_mine','copper_mine','lithium','rare_earth','auto','ev','auto_parts','machinery',
  'construction','steel','chemical','aerospace','defense','space','shipbuild','railway','airline','shipping','logistics','warehouse',
  # sheet06
  'telecom_infra','conv','supermarket','restaurant','food_mfg','beverage','apparel','luxury','ecommerce','hotel','travel','game',
  'movie','ad','streaming','education','agri','megabank','regional_bank','net_bank','securities','insurance','asset_mgmt','credit_card',
  # sheet07
  'fintech','re_dev','re_mgmt','reit','leasing','pharma','biotech','med_device','med_service','gene_therapy','drugstore','nursing',
] + [f'gen_{i:02d}' for i in range(1, 13)]

def alpha(n):
    im = Image.open(os.path.join(SRC, f'sheet{n:02d}.png'))
    # 保存してあるのは透明度だけのグレースケール（白＝部品）。元の RGBA のままでも読める
    return np.array(im)[:, :, 3] if im.mode == 'RGBA' else np.array(im.convert('L'))

def smooth_mask(a):
    """縁のぎざぎざを減らす：2倍に拡大して少しぼかし、しきい値で二値化"""
    im = Image.fromarray(a).resize((a.shape[1] * 2, a.shape[0] * 2), Image.BICUBIC).filter(ImageFilter.GaussianBlur(2.2))
    return np.array(im) > 127

def trace(mask, cx, cy, s, scale_in=2.0):
    """mask（2倍の解像度）をパスに。元の座標 (x/scale_in) を中心 (cx,cy) から s 倍して 128 に置く"""
    bm = potrace.Bitmap(~mask)
    pl = bm.trace(turdsize=30, alphamax=1.0, opticurve=True, opttolerance=0.8)
    def P(p):
        return (round((p.x / scale_in - cx) * s + 128), round((p.y / scale_in - cy) * s + 128))
    def num(*v):  # 区切りを短く（負の数の前は空白なし）
        o = ''
        for i, n in enumerate(v):
            o += (str(n) if (i == 0 or n < 0) else ' ' + str(n))
        return o
    out = []
    for c in pl:
        cur = P(c.start_point)
        d = 'M' + num(*cur)
        for seg in c.segments:
            if seg.is_corner:
                for q in (P(seg.c), P(seg.end_point)):
                    if q != cur:
                        d += 'l' + num(q[0] - cur[0], q[1] - cur[1]); cur = q
            else:
                a, b, e = P(seg.c1), P(seg.c2), P(seg.end_point)
                d += 'c' + num(a[0] - cur[0], a[1] - cur[1], b[0] - cur[0], b[1] - cur[1], e[0] - cur[0], e[1] - cur[1]); cur = e
        out.append(d + 'z')
    return ''.join(out)

def cells_fixed(a):
    for r in range(4):
        for c in range(6):
            yield a[r * 256:(r + 1) * 256, c * 256:(c + 1) * 256]

def bbox(m):
    ys, xs = np.nonzero(m)
    return xs.min(), ys.min(), xs.max() + 1, ys.max() + 1

def cells_blobs(a):
    """マスからはみ出した記号のシート：塊ごとに一番近いマスの中心へ割り当てる（中心は塊の位置で補正）"""
    m = a > 100
    lab, n = ndimage.label(ndimage.binary_dilation(m, iterations=6))
    objs = ndimage.find_objects(lab)
    blobs = []
    for i, sl in enumerate(objs):
        ys, xs = sl
        w = (lab[sl] == i + 1) & m[sl]
        blobs.append(((xs.start + xs.stop) / 2, (ys.start + ys.stop) / 2, w.sum(), i + 1))
    gx = [128 + 256 * k for k in range(6)]; gy = [128 + 256 * k for k in range(4)]
    for _ in range(6):  # 列・行の中心を塊の重心に寄せる
        ax = [[] for _ in gx]; ay = [[] for _ in gy]
        for bx, by, wt, _i in blobs:
            ax[min(range(6), key=lambda k: abs(gx[k] - bx))].append((bx, wt))
            ay[min(range(4), key=lambda k: abs(gy[k] - by))].append((by, wt))
        gx = [sum(v * w for v, w in L) / sum(w for _, w in L) if L else g for L, g in zip(ax, gx)]
        gy = [sum(v * w for v, w in L) / sum(w for _, w in L) if L else g for L, g in zip(ay, gy)]
    groups = [[] for _ in range(24)]
    for bx, by, wt, i in blobs:
        c = min(range(6), key=lambda k: abs(gx[k] - bx)); r = min(range(4), key=lambda k: abs(gy[k] - by))
        groups[r * 6 + c].append(i)
    for g in groups:
        sel = np.isin(lab, g) & m if g else np.zeros_like(m)
        yield np.where(sel, a, 0)

def part(cell, mode, rid=''):
    m = cell > 100
    if not m.any():
        raise SystemExit(f'空の部品: {rid}')
    x0, y0, x1, y1 = bbox(m)
    w, h = x1 - x0, y1 - y0
    if mode == 'keep':  # 位置をそのまま（マスの中心＝128）
        cx, cy, s = cell.shape[1] / 2, cell.shape[0] / 2, 1.0
    elif mode == 'ring':
        cx = (x0 + x1) / 2
        cy = (y1 - w / 2) if rid == 'ring_12' else (y0 + y1) / 2
        s = 228 / max(w, h if rid != 'ring_12' else w)
    else:
        size = {'base': 200, 'sym': 116}[mode]
        cx, cy, s = (x0 + x1) / 2, (y0 + y1) / 2, size / max(w, h)
    return trace(smooth_mask(cell), cx, cy, s)

def main():
    res = {'base': [], 'ovl': [], 'ring': [], 'sym': {}, 'acc': []}
    for i, cell in enumerate(cells_fixed(alpha(1))): res['base'].append(part(cell, 'base', f'base_{i+1:02d}'))
    for i, cell in enumerate(cells_fixed(alpha(2))): res['ovl'].append(part(cell, 'keep', f'ovl_{i+1:02d}'))
    for i, cell in enumerate(cells_fixed(alpha(3))): res['ring'].append(part(cell, 'ring', f'ring_{i+1:02d}'))
    k = 0
    for n in (4, 5, 6, 7):
        a = alpha(n)
        for cell in cells_blobs(a):
            full = cell  # 全体の大きさのまま（bbox で正規化）
            res['sym'][SYM_IDS[k]] = part(full, 'sym', SYM_IDS[k]); k += 1
    for i, cell in enumerate(cells_fixed(alpha(8))): res['acc'].append(part(cell, 'keep', f'acc_{i+1:02d}'))
    lines = ['// 自動生成（scripts/logo_trace.py）。手で直さない。元の画像は assets/logo_src/sheet01〜08.png（Codex で生成）',
             '// 企業ロゴのレイヤー部品（v26.5）。座標は 256×256、中心 (128,128)。fill-rule は evenodd',
             f'export const BASES: string[] = {json.dumps(res["base"])};',
             f'export const OVERLAYS: string[] = {json.dumps(res["ovl"])};',
             f'export const RINGS: string[] = {json.dumps(res["ring"])};',
             f'export const ACCENTS: string[] = {json.dumps(res["acc"])};',
             f'export const SYMBOLS: Record<string, string> = {json.dumps(res["sym"], ensure_ascii=False)};', '']
    open(OUT, 'w').write('\n'.join(lines))
    print('wrote', OUT, os.path.getsize(OUT), 'bytes', {k: len(v) for k, v in res.items()})

if __name__ == '__main__':
    main()
