// 世界情勢（v32）のセーブを小さくする：国の指標を数値の並びにする（0.1刻みの値を10倍の整数で）。読み込み時に元に戻す
import type { GeoC, GeoState } from './types';

const K = ['st', 'dis', 'tr', 'dv', 'co', 'is', 'cr', 'fs', 'td', 'im', 'rd', 'en', 'lc', 'jb', 'ec', 'iq', 'ac', 'ft', 'pw', 'rc', 'gx', 'gm'] as const;

export function packGeo(g: GeoState): unknown {
  const c: Record<string, number[]> = {};
  for (const [iso, x] of Object.entries(g.c)) c[iso] = [...K.map((k) => Math.round(x[k] * 10)), x.ld, x.cd, ...x.pt.map((v) => Math.round(v * 10))];
  return { ...g, pk: 1, c };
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
}
