// 国家間の外交関係（v32）。基準の関係は地域・国際組織・政治制度・経済の補完から計算し（保存しない）、
// 出来事で変わった組だけ「基準からのずれ」を保存する（全組み合わせを毎日計算しない）。
// 現実の国家間の対立を固定値で入れない（ゲーム内の関係はすべて架空の展開）。
import { ORGS } from '../world/orgs';
import { WORLD, WORLD_MAP } from '../world/registry';
import { hash01 } from './society';
import type { GeoRel, GeoState } from './types';

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

const NEAR: Record<string, string[]> = {
  ea: ['sea', 'ca'], sea: ['ea', 'sa', 'oc'], sa: ['sea', 'ca', 'me'], ca: ['ea', 'sa', 'me', 'eu'], na: ['la'], la: ['na'],
  eu: ['me', 'ca', 'af'], me: ['eu', 'af', 'sa', 'ca'], af: ['me', 'eu'], oc: ['sea'],
};
const ORG_W: Record<string, number> = { eu: 22, asean: 12, g7: 18, usmca: 14, brics: 9, opec: 5, opecplus: 3, rcep: 6, cptpp: 7, g20: 2 };

let ORG_OF: Map<string, string[]> | null = null;
function orgsOf(iso: string, extra?: Record<string, string[]>): string[] {
  if (!ORG_OF) {
    ORG_OF = new Map();
    for (const o of ORGS) for (const m of o.members) { const a = ORG_OF.get(m) ?? []; a.push(o.id); ORG_OF.set(m, a); }
  }
  const base = ORG_OF.get(iso) ?? [];
  if (!extra) return base;
  const out = new Set(base);
  for (const [id, ms] of Object.entries(extra)) if (ms.includes(iso)) out.add(id);
  return [...out];
}

/** 政治制度の近さに使う競争度（0 競争的な選挙なし / 1 限定的 / 2 競争的）。政治の状態から渡す */
export type CompOf = (iso: string) => number;

const BASE = new Map<string, number>();
/** 基準の関係（-60〜85）。同じ組は同じ値 */
export function baseRel(a: string, b: string, comp: CompOf, orgs?: Record<string, string[]>): number {
  const k = pairKey(a, b);
  const hit = BASE.get(k);
  if (hit !== undefined) return hit;
  const A = WORLD_MAP[a], B = WORLD_MAP[b];
  if (!A || !B) return 0;
  let v = 12;
  if (A.region === B.region) v += 16; else if (NEAR[A.region]?.includes(B.region)) v += 4; else v -= 4;
  const oa = orgsOf(a, orgs), ob = orgsOf(b, orgs);
  for (const o of oa) if (ob.includes(o)) v += ORG_W[o] ?? 2;
  const ca = comp(a), cb = comp(b);
  v += ca === cb ? 6 : Math.abs(ca - cb) === 2 ? -14 : -4;
  // 資源の補完（産油国と輸入国）と経済規模
  const ra = A.res.includes('crude') || A.res.includes('natgas'), rb = B.res.includes('crude') || B.res.includes('natgas');
  if (ra !== rb) v += 3;
  v += (hash01(k, 3) - 0.5) * 34;
  v = Math.round(clamp(v, -60, 85));
  BASE.set(k, v);
  return v;
}

/** 現在の関係（-100〜100）と付随する値 */
export function relOf(g: GeoState, a: string, b: string, comp: CompOf): { v: number; tr: number; tn: number; r?: GeoRel } {
  const base = baseRel(a, b, comp);
  const r = g.rel[pairKey(a, b)];
  const v = clamp(base + (r?.d ?? 0), -100, 100);
  const tr = clamp(50 + base * 0.4 + (r?.tr ?? 0), 0, 100);
  const tn = clamp(Math.max(0, 25 - base * 0.3) + (r?.tn ?? 0), 0, 100);
  return { v: Math.round(v), tr: Math.round(tr), tn: Math.round(tn), r };
}

/** 関係を動かす（保存する組を作る） */
export function bumpRel(g: GeoState, a: string, b: string, dv: number, dtr: number, dtn: number, evId?: number): GeoRel {
  const k = pairKey(a, b);
  const r = (g.rel[k] ??= { d: 0, tr: 0, tn: 0, h: [], pc: 0, cool: 0, lv: 0 });
  r.d = Math.round(clamp(r.d + dv, -150, 120) * 10) / 10;
  r.tr = Math.round(clamp(r.tr + dtr, -70, 50) * 10) / 10;
  r.tn = Math.round(clamp(r.tn + dtn, -30, 90) * 10) / 10;
  if (evId !== undefined && !r.h.includes(evId)) { r.h.push(evId); if (r.h.length > 6) r.h.shift(); }
  return r;
}

/** 月1回：保存した組のずれを基準へ戻す（関係改善の進み）。戻りきった組は消す */
export function relaxRels(g: GeoState, day: number, activePairs: Set<string>) {
  for (const [k, r] of Object.entries(g.rel)) {
    if (activePairs.has(k)) continue;
    r.d *= 0.93; r.tr *= 0.95; r.tn *= 0.9;
    r.d = Math.round(r.d * 10) / 10; r.tr = Math.round(r.tr * 10) / 10; r.tn = Math.round(r.tn * 10) / 10;
    if (Math.abs(r.d) < 1 && Math.abs(r.tr) < 1 && Math.abs(r.tn) < 1 && r.cool < day && !r.pc) delete g.rel[k];
  }
}

/** ある国から見た関係の一覧（画面用。重い計算をしないよう主要国と近隣・保存した組だけ） */
export function relList(g: GeoState, iso: string, comp: CompOf, n = 12): { iso: string; v: number; tr: number; tn: number; sanc: number; hist: number }[] {
  const A = WORLD_MAP[iso];
  if (!A) return [];
  const cand = new Set<string>();
  for (const d of WORLD) if (d.iso !== iso && d.kind === 's' && (d.region === A.region || d.gdpUsd > 900)) cand.add(d.iso);
  for (const k of Object.keys(g.rel)) { const [x, y] = k.split('|'); if (x === iso) cand.add(y); else if (y === iso) cand.add(x); }
  const rows = [...cand].map((b) => { const r = relOf(g, iso, b, comp); return { iso: b, v: r.v, tr: r.tr, tn: r.tn, sanc: 0, hist: r.r?.h.length ?? 0 }; });
  rows.sort((x, y) => Math.abs(y.v) + (y.hist ? 40 : 0) - (Math.abs(x.v) + (x.hist ? 40 : 0)));
  return rows.slice(0, n);
}

/** 相手を選ぶ候補（近隣・主要国・関係が悪い組） */
export function partnerCands(iso: string): string[] {
  const A = WORLD_MAP[iso];
  if (!A) return [];
  return WORLD.filter((d) => d.iso !== iso && d.kind === 's' && (d.region === A.region || NEAR[A.region]?.includes(d.region) || d.gdpUsd > 1500)).map((d) => d.iso);
}
