# Natural Earth（world-atlas の TopoJSON）→ 国ごとの SVG パス（正距円筒図法・経度-180〜180、緯度84〜-58）
import json, sys, math
src, out = sys.argv[1], sys.argv[2]
t = json.load(open(src))
sx, sy = t['transform']['scale']; tx, ty = t['transform']['translate']
K = 1000 / 360; LAT0 = 84
def proj(lon, lat): return ((lon + 180) * K, (LAT0 - lat) * K)
arcs = []
for a in t['arcs']:
    x = y = 0; pts = []
    for dx, dy in a:
        x += dx; y += dy
        pts.append(proj(x * sx + tx, y * sy + ty))
    arcs.append(pts)
def ring(idx):
    pts = []
    for i in idx:
        a = arcs[i] if i >= 0 else arcs[~i][::-1]
        pts.extend(a if not pts else a[1:])
    return pts
def dp(pts, eps):
    if len(pts) < 4: return pts
    keep = [False] * len(pts); keep[0] = keep[-1] = True
    st = [(0, len(pts) - 1)]
    while st:
        i, j = st.pop()
        (x1, y1), (x2, y2) = pts[i], pts[j]
        dx, dy = x2 - x1, y2 - y1; L = math.hypot(dx, dy) or 1e-9
        best, bi = -1, -1
        for k in range(i + 1, j):
            x, y = pts[k]
            d = abs(dy * x - dx * y + x2 * y1 - y2 * x1) / L if (dx or dy) else math.hypot(x - x1, y - y1)
            if d > best: best, bi = d, k
        if best > eps: keep[bi] = True; st += [(i, bi), (bi, j)]
    return [p for p, k in zip(pts, keep) if k]
def area(p): return abs(sum(p[i][0] * p[i - 1][1] - p[i - 1][0] * p[i][1] for i in range(len(p)))) / 2
NUM = {'716':'ZW','894':'ZM','887':'YE','704':'VN','862':'VE','336':'VA','548':'VU','860':'UZ','858':'UY','583':'FM','584':'MH','840':'US','826':'GB','784':'AE','804':'UA','800':'UG','795':'TM','792':'TR','788':'TN','780':'TT','776':'TO','768':'TG','626':'TL','764':'TH','834':'TZ','762':'TJ','158':'TW','760':'SY','756':'CH','752':'SE','748':'SZ','740':'SR','728':'SS','729':'SD','144':'LK','724':'ES','410':'KR','710':'ZA','706':'SO','090':'SB','703':'SK','705':'SI','702':'SG','694':'SL','690':'SC','688':'RS','686':'SN','682':'SA','678':'ST','674':'SM','882':'WS','670':'VC','662':'LC','659':'KN','646':'RW','643':'RU','642':'RO','634':'QA','620':'PT','616':'PL','608':'PH','604':'PE','600':'PY','598':'PG','591':'PA','585':'PW','586':'PK','512':'OM','578':'NO','408':'KP','566':'NG','562':'NE','558':'NI','554':'NZ','528':'NL','524':'NP','520':'NR','516':'NA','508':'MZ','504':'MA','499':'ME','496':'MN','498':'MD','492':'MC','484':'MX','480':'MU','478':'MR','470':'MT','466':'ML','462':'MV','458':'MY','454':'MW','450':'MG','807':'MK','442':'LU','440':'LT','438':'LI','434':'LY','430':'LR','426':'LS','422':'LB','428':'LV','418':'LA','417':'KG','414':'KW','296':'KI','404':'KE','398':'KZ','400':'JO','392':'JP','388':'JM','380':'IT','376':'IL','275':'PS','372':'IE','368':'IQ','364':'IR','360':'ID','356':'IN','352':'IS','348':'HU','340':'HN','332':'HT','328':'GY','624':'GW','324':'GN','320':'GT','308':'GD','300':'GR','288':'GH','276':'DE','268':'GE','270':'GM','266':'GA','250':'FR','248':'FI','246':'FI','242':'FJ','231':'ET','233':'EE','232':'ER','226':'GQ','222':'SV','818':'EG','218':'EC','214':'DO','212':'DM','262':'DJ','208':'DK','203':'CZ','196':'CY','192':'CU','191':'HR','384':'CI','188':'CR','180':'CD','178':'CG','174':'KM','170':'CO','156':'CN','446':'MO','344':'HK','152':'CL','148':'TD','140':'CF','132':'CV','124':'CA','120':'CM','116':'KH','104':'MM','108':'BI','854':'BF','100':'BG','096':'BN','076':'BR','072':'BW','070':'BA','068':'BO','064':'BT','204':'BJ','084':'BZ','056':'BE','112':'BY','052':'BB','050':'BD','048':'BH','044':'BS','031':'AZ','040':'AT','036':'AU','051':'AM','032':'AR','028':'AG','024':'AO','020':'AD','012':'DZ','008':'AL','004':'AF'}
BYNAME = {'Kosovo': 'XK', 'N. Cyprus': 'CY', 'Somaliland': 'SO'}  # 国連加盟国の色で塗る（ゲームは中立：国連の扱いに合わせる）
EPS = float(sys.argv[3]) if len(sys.argv) > 3 else 0.3
shapes = {}
other = []
for g in t['objects']['countries']['geometries']:
    name = (g.get('properties') or {}).get('name')
    if name == 'Antarctica': continue
    iso = BYNAME.get(name) or NUM.get(g.get('id'))
    polys = g['arcs'] if g['type'] == 'MultiPolygon' else [g['arcs']] if g['type'] == 'Polygon' else []
    rings = []
    for poly in polys:
        for k, r in enumerate(poly):
            p = ring(r)
            if max(y for _, y in p) < 0 or min(y for _, y in p) > (LAT0 + 58) * K: continue  # 表示範囲外（南極付近・北極圏の端）
            # 日付変更線（経度180度）をまたぐ輪は、つなげてから左右の端に分けて描く
            q = [p[0]]; off = 0
            for (x0, _), (x1, y1) in zip(p, p[1:]):
                if x1 - x0 > 500: off -= 1000
                elif x0 - x1 > 500: off += 1000
                q.append((x1 + off, y1))
            rings.append(q)
            if max(x for x, _ in q) > 1000: rings.append([(x - 1000, y) for x, y in q])
            if min(x for x, _ in q) < 0: rings.append([(x + 1000, y) for x, y in q])
    if not rings: continue
    tot = sum(area(p) for p in rings)
    out_r = []
    for p in sorted(rings, key=area, reverse=True):
        a = area(p)
        if out_r and a < 0.15 and a < tot * 0.02: continue  # ごく小さな島は省く（国の最大の島は必ず残す）
        s = dp(p, EPS if tot > 3 else EPS / 4)
        if len(s) >= 3: out_r.append(s)
    (shapes.setdefault(iso, []) if iso else other).extend(out_r)
def path(rs):
    o = []
    for r in rs:
        px, py = round(r[0][0] * 10), round(r[0][1] * 10)
        seg = [f'M{px/10:g} {py/10:g}']
        d = []
        for x, y in r[1:]:
            qx, qy = round(x * 10), round(y * 10)
            if qx == px and qy == py: continue
            d.append(f'{(qx-px)/10:g} {(qy-py)/10:g}'); px, py = qx, qy
        o.append(seg[0] + 'l' + ' '.join(d).replace(' -', '-') + 'z')
    return ''.join(o)
res = {k: path(v) for k, v in sorted(shapes.items())}
small = sorted(k for k, v in shapes.items() if sum(area(r) for r in v) < 6)
oth = path(other)
H = round((LAT0 + 58) * K, 1)
with open(out, 'w', encoding='utf-8') as f:
    f.write('// 世界地図の国の形（v18.1）。Natural Earth（パブリックドメイン）を world-atlas（ISC）の TopoJSON 形式で受け取り、\n')
    f.write('// scripts/geo_build.py で簡略化した SVG パス（python3 -I scripts/geo_build.py countries-50m.json src/engine/wx/world/geo.ts 0.3）。正距円筒図法：x=(経度+180)×1000/360、y=(84−緯度)×1000/360。\n')
    f.write('// 国名・国境は表示用の目安で、領土に関する立場を示すものではない。北キプロス・ソマリランドは国連加盟国の色で塗る。\n')
    f.write(f'export const GEO_W = 1000;\nexport const GEO_H = {H};\nexport const GEO_LAT0 = {LAT0};\n')
    f.write('/** ISO → SVG パス */\nexport const GEO: Record<string, string> = ')
    f.write(json.dumps(res, ensure_ascii=False, separators=(',', ':')))
    f.write(';\n/** ゲームで扱わない地域（属領・係争地など）の形：灰色で描く */\nexport const GEO_OTHER = ')
    f.write(json.dumps(oth))
    f.write(';\n/** 形が小さく押しにくい国（地図では円も重ねる） */\nexport const GEO_SMALL: string[] = ' + json.dumps(small) + ';\n')
print('countries', len(res), 'bytes', sum(len(v) for v in res.values()) + len(oth))
