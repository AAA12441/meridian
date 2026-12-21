// 地理（v42）：陸上の隣接・代表点の距離・開戦の地理の重み・国ごとの仮想地域。
// 代表点（world/data.ts の緯度・経度）は国境ではない。距離は概算の表示と重みにだけ使い、交戦の可否を決めない。
// 仮想地域は全ての国に安定した id（ISO-番号）で用意する。実在の行政区・人口統計ではない（画面に「仮想区画」と出す）。
import { WORLD, WORLD_MAP } from '../../world/registry';
import { hash01 } from '../society';
import { LAND_ADJ } from './adj';
import type { RegDef } from './types';

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);

let ADJ: Map<string, Set<string>> | null = null;
function adjMap(): Map<string, Set<string>> {
  if (ADJ) return ADJ;
  const m = new Map<string, Set<string>>();
  for (const p of LAND_ADJ.split('|')) {
    if (p.length !== 4) continue;
    const a = p.slice(0, 2), b = p.slice(2);
    if (!m.has(a)) m.set(a, new Set());
    if (!m.has(b)) m.set(b, new Set());
    m.get(a)!.add(b); m.get(b)!.add(a);
  }
  ADJ = m;
  return m;
}
/** 陸上で国境を接する国 */
export const landNeighbors = (iso: string): string[] => [...(adjMap().get(iso) ?? [])].sort();
export const isLand = (a: string, b: string): boolean => adjMap().get(a)?.has(b) ?? false;

/** 代表点どうしの大圏距離（km・概算） */
export function distKm(a: string, b: string): number {
  const A = WORLD_MAP[a], B = WORLD_MAP[b];
  if (!A || !B) return 10000;
  const R = 6371, rad = Math.PI / 180;
  const dLat = (B.lat - A.lat) * rad, dLon = (B.lon - A.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(A.lat * rad) * Math.cos(B.lat * rad) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.min(1, Math.sqrt(h))));
}
/** 方位（度。a から見た b） */
export function bearing(a: string, b: string): number {
  const A = WORLD_MAP[a], B = WORLD_MAP[b];
  if (!A || !B) return 0;
  const rad = Math.PI / 180;
  const y = Math.sin((B.lon - A.lon) * rad) * Math.cos(B.lat * rad);
  const x = Math.cos(A.lat * rad) * Math.sin(B.lat * rad) - Math.sin(A.lat * rad) * Math.cos(B.lat * rad) * Math.cos((B.lon - A.lon) * rad);
  return (Math.atan2(y, x) / rad + 360) % 360;
}
/** 近海：陸上で接していないが代表点が近い（海を隔てた隣国の目安） */
export const NEAR_KM = 1300;
export type GeoKind = 'land' | 'near' | 'far';
export const geoKind = (a: string, b: string): GeoKind => (isLand(a, b) ? 'land' : distKm(a, b) <= NEAR_KM ? 'near' : 'far');
/** 国際 Lv3〜7 の相手選びの地理の重み（既存の外交の重みに掛ける。同じ地域の3倍は使わない）。0にはしない */
export const GEO_W: Record<GeoKind, number> = { land: 1, near: 0.7, far: 0.15 };
export const geoW = (a: string, b: string): number => GEO_W[geoKind(a, b)];
export const GEO_KIND_NAME: Record<GeoKind, string> = { land: '陸上で隣接', near: '近海（海を隔てた近隣）', far: '遠隔地' };

// ============================================================ 仮想地域 ============================================================
const DIRS = ['北部', '北東部', '東部', '南東部', '南部', '南西部', '西部', '北西部'];
/** 地域の数：人口が少ない国・地域は単一区画（割譲不可） */
export function regionCount(pop: number): number {
  if (pop < 0.5) return 1;
  return clamp(Math.round(2 + Math.log2(Math.max(1, pop / 2))), 2, 8);
}
const CACHE = new Map<string, RegDef[]>();
/** 国の仮想地域（世界マスターと ISO から決まる。乱数の状態を使わない） */
export function regionsOf(iso: string): RegDef[] {
  const hit = CACHE.get(iso);
  if (hit) return hit;
  const d = WORLD_MAP[iso];
  if (!d) return [];
  const n = regionCount(d.pop);
  const out: RegDef[] = [];
  const h = (k: number) => hash01(iso, 300 + k);
  // 首都の地域は人口・生産が多め。ほかは方角に均等に並べる（回転は国ごとに固定）
  const rot = Math.floor(h(0) * 8);
  const wPop: number[] = [], wProd: number[] = [], wArea: number[] = [];
  for (let i = 0; i < n; i++) {
    const cap = i === 0;
    wPop.push(cap ? (n === 1 ? 1 : 1.6 + h(10 + i)) : 0.5 + h(10 + i));
    wProd.push(wPop[i] * (cap ? 1.25 : 0.7 + 0.6 * h(30 + i)));
    wArea.push(cap ? 0.4 + 0.4 * h(50 + i) : 0.6 + 1.4 * h(50 + i));
  }
  const norm = (w: number[]) => { const t = w.reduce((a, b) => a + b, 0); const r = w.map((x) => Math.round(x / t * 1e4) / 1e4); r[0] = Math.round((1 - r.slice(1).reduce((a, b) => a + b, 0)) * 1e4) / 1e4; return r; };
  const P = norm(wPop), Q = norm(wProd), A = norm(wArea);
  // 資源・産業を地域へ（首都以外に寄せる。同じ国の一覧の中から割り当てるだけ）
  const resOf: string[][] = Array.from({ length: n }, () => []), indOf: string[][] = Array.from({ length: n }, () => []);
  d.res.forEach((r, k) => { const j = n === 1 ? 0 : 1 + Math.floor(hash01(`${iso}:${r}`, 7) * (n - 1)); resOf[j].push(r); });
  d.inds.forEach((x, k) => { const j = Math.floor(hash01(`${iso}:${x}`, 9) * n); indOf[j].push(x); void k; });
  for (let i = 0; i < n; i++) {
    const cap = i === 0;
    const dir = cap ? -1 : ((rot + Math.round((i - 1) * 8 / Math.max(1, n - 1))) % 8);
    const nm = n === 1 ? '全域（単一区画）' : cap ? '中央（首都を含む区画）' : `${DIRS[dir]}`;
    out.push({ id: `${iso}-${i + 1}`, iso, n: i + 1, nm, cap, ang: cap ? -1 : dir * 45, pop: P[i], prod: Q[i], area: A[i], inds: indOf[i], res: resOf[i], lock: cap || n === 1 });
  }
  // 同じ方角が重なった地域は番号で区別する
  const seen = new Map<string, number>();
  for (const r of out) { const k = r.nm; const c = (seen.get(k) ?? 0) + 1; seen.set(k, c); if (c > 1) r.nm = `${k}第${c}`; }
  CACHE.set(iso, out);
  return out;
}
export const regionById = (id: string): RegDef | undefined => regionsOf(id.split('-')[0]).find((r) => r.id === id);
/** 画面の地域名（仮想区画と明記する） */
export const regionLabel = (id: string): string => { const r = regionById(id); return r ? `${WORLD_MAP[r.iso]?.name ?? r.iso}・${r.nm}（仮想区画${r.n}）` : id; };
/** 相手国の方角に最も近い、割譲できる地域（境界の地域の目安） */
export function borderRegion(iso: string, toward: string, skip: string[] = []): RegDef | undefined {
  const rs = regionsOf(iso).filter((r) => !r.lock && !skip.includes(r.id));
  if (!rs.length) return undefined;
  const b = bearing(iso, toward);
  const diff = (x: number) => { const d = Math.abs(((x - b) % 360 + 540) % 360 - 180); return d; };
  return rs.slice().sort((x, y) => diff(x.ang) - diff(y.ang) || x.n - y.n)[0];
}
/** 全ての国の地域の数（検査用） */
export function allRegions(): RegDef[] { return WORLD.flatMap((d) => regionsOf(d.iso)); }
