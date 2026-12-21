// 戦争ごとの実効戦力（v42）。一覧の「国全体の通常戦力」（military/mil.ts の indexOf）とは別。
// 実効量＝利用可能数 × 当該戦争への配分率 × 到着済みの割合 × 稼働率 × 継続可能率。
// ・利用可能数：年次の台帳の現在値から、当年の未決算の損耗（yl）を差し引いた数（年末の決算で一度だけ確定する）
// ・兵員は現役と動員済みの予備役（国内防衛の主当事国だけ）を区別する。予備役の全数を戦力に足さない
// ・戦車は主力戦車（比較できる国だけ）、航空は戦闘機。艦艇の広義総数・核弾頭は使わない（哨戒艇と大型艦を同じにしない。核は抑止の別指標）
// ・陣営ごとに投入量を合計してから対数で正規化する（指数の和にしない）。項目ごとに、両陣営に値のある国がいるときだけ使い、
//   欠けた国はその項目に0を入れず「対象外」として信頼度を下げる。比較できなければ既存の抽象判定（経済規模）と明示する
// ・軍事費は継戦の余力（継続可能率）にだけ使い、項目として重ねて加点しない
import { MI, MOBIL, type MetricId } from '../military/data';
import { refMap, type MilState } from '../military/mil';
import type { GeoC, GeoView } from '../types';
import type { PartRow, WarInfo, WarState } from './types';

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const r3 = (x: number) => Math.round(x * 1000) / 1000;
/** 稼働率（ゲームの仮定。国ごとの実データはない） */
export const READY = 0.75;
/** 国内に残す割合（全戦争への配分の合計は 1−この値 まで） */
export const HOME_RESERVE = 0.2;
const KEYS: MetricId[] = ['act', 'mbt', 'ftr'];
const KEY_W: Record<string, number> = { act: 40, mbt: 25, ftr: 35 };
/** 正規化の基準（初期データの最大値に近い値。固定） */
const BASE: Record<string, number> = { act: 2.0e6, mbt: 5000, ftr: 1800 };

/** 到着済みの割合（参加からの日数と到着までの日数） */
export const arrived = (p: PartRow, day: number): number => (p.arr <= 0 ? 1 : clamp((day - (p.dj ?? p.d0)) / p.arr, 0, 1));
/** 国の全戦争への配分の合計で按分した、この戦争への実際の配分率 */
export function allocOf(ws: WarState, iso: string, id: number): number {
  const p = ws.w[id]?.p[iso];
  if (!p || p.d1 !== null || !(p.r.includes('lim') || p.r.includes('full'))) return 0;
  let tot = 0;
  for (const w of Object.values(ws.w)) { const q = w.p[iso]; if (q && q.d1 === null && (q.r.includes('lim') || q.r.includes('full'))) tot += q.al; }
  const cap = 1 - HOME_RESERVE + (p.m && p.arr === 0 ? HOME_RESERVE : 0); // 国内防衛は留保分も使える
  return tot > cap ? p.al * cap / tot : p.al;
}
/** 継続可能率：財政余力・軍事費の余力・戦争疲弊 */
export function sustain(c: GeoC | undefined, mil: MilState | undefined, iso: string): number {
  const fs = c?.fs ?? 50, ft = c?.ft ?? 0;
  const sp = mil?.c[iso]?.sp;
  const spend = sp && sp.s !== 'u' && sp.s !== 'n' ? clamp(0.85 + (sp.r + sp.w * 0.5) / 20, 0.85, 1.15) : 1;
  return clamp((0.55 + fs / 110) * (1 - ft / 200) * spend, 0.25, 1.15);
}

export interface Force {
  /** a 側の割合（0〜1）・各陣営の値・使った項目・信頼度（0〜1。欠けた項目・国の割合）・抽象判定なら1 */
  share: number; a: number; b: number; keys: string[]; conf: number; abs: 0 | 1;
  /** 国ごとの寄与（画面用） [ISO, 陣営, 寄与の割合, 到着済みの割合, 配分率] */ rows: [string, 'a' | 'b', number, number, number][];
}

/** 戦争の実効戦力の比較 */
export function warForce(ws: WarState, w: WarInfo, A: string[], B: string[], day: number, mil: MilState | undefined, C: Record<string, GeoC>, V: Map<string, GeoView>): Force {
  const comb = (side: string[], s: 'a' | 'b') => side.map((iso) => {
    const p = w.p[iso];
    const al = p ? allocOf(ws, iso, w.id) : 0;
    const arr = p ? arrived(p, day) : 0;
    return { iso, s, k: al * arr * READY * sustain(C[iso], mil, iso), al, arr, p };
  });
  const xs = [...comb(A, 'a'), ...comb(B, 'b')];
  const qty = (iso: string, k: MetricId, x: { p?: PartRow }): number | null => {
    const c = mil?.c[iso];
    if (!c) return null;
    const v = c.v[MI[k]];
    if (v === null || (k === 'mbt' && !refMap().get(iso)?.mbtCmp)) return null;
    let n = Math.max(0, v - (c.yl[MI[k]] ?? 0)); // 未決算の損耗を除く
    if (k === 'act' && x.p?.m && x.p.arr === 0) { const R = c.v[MI.res]; if (R) n += R * Math.min(0.3, (MOBIL[c.wl] ?? 0) * 3); } // 動員済みの予備役（国内防衛のみ）
    return n;
  };
  const keys: string[] = [];
  let sa = 0, sb = 0, wsum = 0, miss = 0, cnt = 0;
  for (const k of KEYS) {
    let ta = 0, tb = 0, ha = false, hb = false;
    for (const x of xs) {
      if (x.k <= 0) continue;
      cnt++;
      const q = qty(x.iso, k, x);
      if (q === null) { miss++; continue; }
      if (x.s === 'a') { ta += q * x.k; ha = true; } else { tb += q * x.k; hb = true; }
    }
    if (!ha || !hb) continue; // 片方の陣営に値がなければ、この項目は使わない（双方同じ条件）
    keys.push(k);
    const f = (t: number) => Math.log1p(t) / Math.log1p(BASE[k]);
    sa += f(ta) * KEY_W[k]; sb += f(tb) * KEY_W[k]; wsum += KEY_W[k];
  }
  const rows: Force['rows'] = [];
  const totK = xs.reduce((a, x) => a + x.k, 0) || 1;
  for (const x of xs) rows.push([x.iso, x.s, r3(x.k / totK), r3(x.arr), r3(x.al)]);
  const anyA = xs.some((x) => x.s === 'a' && x.k > 0), anyB = xs.some((x) => x.s === 'b' && x.k > 0);
  if (!keys.includes('act') || wsum <= 0) {
    // 比較できない：既存の抽象判定（経済規模・安定度・疲弊。到着と配分は同じく反映）
    const ab = (s: 'a' | 'b') => xs.filter((x) => x.s === s).reduce((t, x) => t + Math.sqrt(V.get(x.iso)?.gdpUsd ?? 1) * ((C[x.iso]?.st ?? 50) / 100) * x.k, 0);
    const a = ab('a'), b = ab('b');
    const share = a + b > 0 ? a / (a + b) : !anyA && anyB ? 0 : anyA && !anyB ? 1 : 0.5;
    return { share: r3(share), a: r3(a), b: r3(b), keys: [], conf: 0.3, abs: 1, rows };
  }
  const a = sa / wsum, b = sb / wsum;
  // 正規化した値の差を、戦況の変化の確率に使う割合へ（対数の差を広げる。勝敗は固定しない）
  const ea = Math.exp(a * 6), eb = Math.exp(b * 6);
  const share = !anyA ? 0 : !anyB ? 1 : ea / (ea + eb);
  const conf = clamp(keys.length / KEYS.length - (cnt ? miss / cnt * 0.5 : 0), 0.2, 1);
  return { share: r3(share), a: r3(a), b: r3(b), keys, conf: r3(conf), abs: 0, rows };
}
