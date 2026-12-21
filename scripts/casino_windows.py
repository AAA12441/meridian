#!/usr/bin/env python3
"""v43.1：スロットの筐体の絵（src/assets/casino/cab_*.webp）から、透明に抜いた窓の位置を測って
src/ui/casinoCabinets.ts に書き出す。ロビーで窓の後ろに絵柄・機種名を置き、窓が空白に見えないようにする。

使い方: python3 scripts/casino_windows.py   （casino_assets.py で筐体の絵を作り直したら実行する）
窓＝絵の外周につながらない透明な部分。上の横長で低いものは看板（機種名）、ほかはリールの窓。
"""
import glob, os
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.join(os.path.dirname(__file__), '..')
rows = []
for f in sorted(glob.glob(os.path.join(ROOT, 'src', 'assets', 'casino', 'cab_*.webp'))):
    a = np.array(Image.open(f).convert('RGBA'))[..., 3]
    h, w = a.shape
    lab, n = ndimage.label(a < 40)
    edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])).tolist())
    boxes = []
    for i in range(1, n + 1):
        if i in edge:
            continue
        ys, xs = np.where(lab == i)
        if len(ys) < 800:
            continue
        boxes.append((xs.min() / w * 100, ys.min() / h * 100, (xs.max() - xs.min() + 1) / w * 100, (ys.max() - ys.min() + 1) / h * 100))
    # 別の窓の中に入っている小さな窓（縁の内側の段差）は外側の窓にまとめる
    inside = lambda b, o: b is not o and b[0] >= o[0] and b[1] >= o[1] and b[0] + b[2] <= o[0] + o[2] + 0.5 and b[1] + b[3] <= o[1] + o[3] + 0.5
    boxes = [b for b in boxes if not any(inside(b, o) for o in boxes)]
    marq = [b for b in boxes if b[2] > 60 and b[3] < 15]
    reels = sorted([b for b in boxes if b not in marq], key=lambda b: b[0])
    if not reels:
        raise SystemExit(f'{f}: リールの窓が見つからない')
    fmt = lambda b: '[' + ', '.join(f'{v:.1f}' for v in b) + ']'
    name = os.path.basename(f)[4:-5]
    rows.append(f"  {name}: {{ w: {w}, h: {h}, reels: [{', '.join(fmt(b) for b in reels)}]{', marquee: ' + fmt(marq[0]) if marq else ''} }},")

out = os.path.join(ROOT, 'src', 'ui', 'casinoCabinets.ts')
with open(out, 'w') as fp:
    fp.write('// v43.1：scripts/casino_windows.py が筐体の絵から書き出した窓の位置（絵の幅・高さに対する %：左・上・幅・高さ）。手で直さない\n')
    fp.write('export type Box = [number, number, number, number];\n')
    fp.write('export interface CabWin { w: number; h: number; reels: Box[]; marquee?: Box }\n')
    fp.write('export const CAB_WINDOWS: Record<string, CabWin> = {\n' + '\n'.join(rows) + '\n};\n')
print(open(out).read())
