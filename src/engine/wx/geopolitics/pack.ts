// 世界情勢（v32）のセーブを小さくする：国の指標を数値の並びにする（0.1刻みの値を10倍の整数で）。読み込み時に元に戻す
import type { GeoC, GeoState } from './types';
import { refMap } from './military/mil';
import { MIL_REF_VER } from './military/ref';

const K = ['st', 'dis', 'tr', 'dv', 'co', 'is', 'cr', 'fs', 'td', 'im', 'rd', 'en', 'lc', 'jb', 'ec', 'iq', 'ac', 'ft', 'pw', 'rc', 'gx', 'gm'] as const;

export function packGeo(g: GeoState): unknown {
  const c: Record<string, number[]> = {};
  for (const [iso, x] of Object.entries(g.c)) c[iso] = [...K.map((k) => Math.round(x[k] * 10)), x.ld, x.cd, ...x.pt.map((v) => Math.round(v * 10))];
  // v35：年次の軍事力。状態は文字列、推移は差分（同じ値が続けば1つの数）、全て0の並びは0、
  // 初期値（i0）は資料の版が同じなら省いて参照表から戻す、内訳の期末（＝現在値）は省く
  const one = (a: number[]) => (a.length > 0 && a.every((y) => y === a[0]) ? a[0] : a.map((y, i) => (i ? y - a[i - 1] : y)));
  const zero = (a: number[]) => (a.every((y) => y === 0) ? 0 : a);
  const same = g.mil?.ver === MIL_REF_VER;
  const mil = g.mil ? { ...g.mil, c: Object.fromEntries(Object.entries(g.mil.c).map(([iso, x]) => {
    const i0 = same && JSON.stringify(refMap().get(iso)?.v) === JSON.stringify(x.i0) ? 0 : x.i0;
    const yb = x.yb.map((f, i) => (f && f[6] === x.v[i] ? f.slice(0, 6) : f));
    return [iso, { ...x, st: x.st.join(''), h: x.h.map(one), sto: zero(x.sto), yl: zero(x.yl), fr: zero(x.fr), i0, yb }];
  })) } : undefined;
  return { ...g, pk: 1, c, ...(mil ? { mil } : {}) };
}

export function unpackGeo(d: any): void {
  if (!d || d.pk !== 1) return;
  delete d.pk;
  for (const [iso, a] of Object.entries<number[]>(d.c ?? {})) {
    if (!Array.isArray(a)) continue;
    const o: Record<string, unknown> = {};
    K.forEach((k, i) => { o[k] = a[i] / 10; });
    o.ld = a[K.length]; o.cd = a[K.length + 1];
    o.pt = a.slice(K.length + 2).map((v) => v / 10);
    d.c[iso] = o as unknown as GeoC;
  }
  if (d.mil?.c) for (const [iso, x] of Object.entries<any>(d.mil.c)) {
    if (typeof x.st === 'string') x.st = x.st.split('');
    const n = x.st.length, L = Array.isArray(x.hs) ? x.hs.length : 1; // 推移と名目の支出は同じ年数
    if (Array.isArray(x.h)) x.h = x.h.map((y: number | number[]) => (typeof y === 'number' ? Array(L).fill(y) : y.map(((s) => (q: number, i: number) => (s = i ? s + q : q))(0))));
    for (const k of ['sto', 'yl', 'fr']) if (x[k] === 0) x[k] = Array(n).fill(0);
    if (x.i0 === 0) x.i0 = [...(refMap().get(iso)?.v ?? Array(n).fill(null))];
    if (Array.isArray(x.yb)) x.yb = x.yb.map((f: number[] | null, i: number) => (f && f.length === 6 ? [...f, x.v[i]] : f));
  }
}
