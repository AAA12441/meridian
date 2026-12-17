// 世界情勢（v32）の経済・市場への効果。毎日、発生中の出来事から「その日の効果」を作り直して受け皿に足す（状態に直接積み上げない）。
// ・詳細22か国：EvAcc（景気・物価・ストレス・心理・住宅・観光・株価・為替）
// ・追加の国：年率の値（lite.ts の effects が読む）
// ・資源：当事国が生産する資源の供給の減少（生産との関連が薄い国の出来事では動かない）
// ・産業：世界の産業の需要（当事国の経済規模で薄める）
// ・企業：国×産業の利益率（WorldEconomy.fundamentals が読む。企業ごとに感応度を変える）
// 一時的なショック（発生・悪化・終結）は sim.ts が1回だけ渡し、ここでは日々減衰させる。
import type { CommodityId, CountryId, IndustryId } from '../types';
import type { EvAcc } from '../events';
import { detailOf } from '../world/registry';
import {
  DOM_CUT, DOM_DUR, DOM_GAP, DOM_STK, IND_CONFLICT, IND_RECOVERY, IND_SANCTION, IND_SENS, IND_UNREST, INTL_CUT, INTL_DUR, INTL_GAP, INTL_STK, INTL_TEN, SANC_K, YEAR,
} from './data';
import { hash01 } from './society';
import type { DomLv, GeoSettings, GeoState, GeoView, IntlLv } from './types';

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const r2 = (x: number) => Math.round(x * 100) / 100;
const meanDur = (d: [number, number]) => Math.sqrt(Math.max(1, d[0]) * d[1]);
const COMMS = new Set<string>(['gold', 'silver', 'copper', 'crude', 'natgas', 'uranium', 'lithium', 'ironore', 'wheat', 'coffee', 'rice', 'coal', 'rareearth']);
const EXTRA = new Set<string>(['nickel', 'cobalt', 'soy', 'corn']);

export interface LiteGeoFx { g: number; inf: number; fx: number; stk: number; tour: number; exp: number; fdi: number }
export interface GeoDayFx {
  /** 追加の国への効果（年率） */ lite: Record<string, LiteGeoFx>;
  /** 国ごとの企業の利益率の変化（年率の目安。産業の感応度を掛けて使う） */ m: Record<string, number>;
}

/** 資源の生産国の重み（その資源を持つ国の経済規模の割合） */
let PROD: Map<string, Map<string, number>> | null = null;
function prodShare(views: GeoView[]): Map<string, Map<string, number>> {
  if (PROD) return PROD;
  const m = new Map<string, Map<string, number>>();
  const tot = new Map<string, number>();
  for (const v of views) for (const r of v.res) tot.set(r, (tot.get(r) ?? 0) + Math.sqrt(v.gdpUsd) * (v.res.length > 4 ? 0.8 : 1));
  for (const v of views) for (const r of v.res) { const t = tot.get(r) || 1; let x = m.get(v.iso); if (!x) m.set(v.iso, (x = new Map())); x.set(r, Math.sqrt(v.gdpUsd) * (v.res.length > 4 ? 0.8 : 1) / t); }
  PROD = m;
  return m;
}

/** 経路全体の調整値（長期の比較で決めた。docs/GEOPOLITICS_SYSTEM.md） */
export const MACRO_CAL = 0.45;
export const CUT_CAL = 0.5;

export function geoEffects(g: GeoState, day: number, acc: EvAcc, set: GeoSettings, views: GeoView[], extra: (k: string, v: number) => void): GeoDayFx {
  const V = new Map(views.map((v) => [v.iso, v]));
  const worldGdp = views.reduce((a, v) => a + v.gdpUsd, 0) || 1;
  const share = (iso: string) => Math.min(1, (V.get(iso)?.gdpUsd ?? 0) / worldGdp * 4);
  const K = set.mkt;
  const sum: Record<string, { g: number; inf: number; stk: number; fx: number; senti: number; stress: number; hpi: number; tour: number; exp: number; fdi: number; m: number }> = {};
  const S = (iso: string) => (sum[iso] ??= { g: 0, inf: 0, stk: 0, fx: 0, senti: 0, stress: 0, hpi: 0, tour: 0, exp: 0, fdi: 0, m: 0 });
  const ind: Record<string, number> = {};
  const addInd = (tbl: Record<string, number>, k: number) => { for (const [i, v] of Object.entries(tbl)) ind[i] = (ind[i] ?? 0) + v * k; };
  const cut: Record<string, number> = {};
  const P = prodShare(views);
  const addCut = (iso: string, f: number) => { const pr = P.get(iso); if (!pr || f <= 0) return; for (const [res, s] of pr) cut[res] = (cut[res] ?? 0) + f * s * 100; };
  let ten = 0, gold = 0, wSenti = 0;

  for (const e of g.ev) {
    if (e.d1 !== null && e.ph !== 'easing') continue;
    if (e.t === 'd') {
      const lv = e.lv as DomLv;
      const k = (e.ph === 'shrink' ? 0.6 : e.ph === 'frozen' ? 0.3 : e.ph === 'ceasefire' ? 0.35 : 1) * K;
      const s = S(e.iso);
      s.g -= DOM_GAP[lv] * k; s.senti -= 0.03 * lv * k; s.stress += (lv >= 4 ? 0.0004 * lv : 0) * k; s.tour -= lv * 1.5 * k; s.hpi -= (lv >= 4 ? 0.0002 * lv : 0) * k;
      s.fdi -= lv >= 4 ? lv * 2 * k : 0; s.m -= 0.0012 * lv * k;
      if (lv >= 5) s.inf += 0.0005 * lv * k;
      // 継続中の業績悪化（イベント全体の予算の半分を期間に分けて。予算を使い切ったら止める＝毎日同じ下落を続けない）
      const budget = DOM_STK[e.mx as DomLv] * 0.5 * K;
      if (e.paid < budget) { const d = Math.min(budget - e.paid, budget / meanDur(DOM_DUR[e.mx as DomLv])); s.stk -= d; e.paid = Math.round((e.paid + d) * 1e5) / 1e5; }
      addCut(e.iso, DOM_CUT[lv] * k);
      addInd(IND_UNREST, share(e.iso) * lv / 3 * k);
      continue;
    }
    const lv = e.lv as IntlLv;
    const easing = e.ph === 'easing';
    const k = (e.ph === 'ceasefire' ? 0.35 : e.ph === 'frozen' ? 0.3 : e.ph === 'shrink' ? 0.7 : 1) * K;
    const parties = [...e.a, ...e.b];
    const shTot = parties.reduce((a, i) => a + share(i), 0);
    if (!easing) {
      ten += INTL_TEN[lv] * (e.ph === 'ceasefire' ? 0.3 : 1) * Math.min(1, 0.3 + shTot);
      const budget = INTL_STK[e.mx as IntlLv] * 0.5 * K;
      const d = e.paid < budget ? Math.min(budget - e.paid, budget / meanDur(INTL_DUR[e.mx as IntlLv])) : 0;
      e.paid = Math.round((e.paid + d) * 1e5) / 1e5;
      for (const [iso, x] of Object.entries(e.ex)) {
        const s = S(iso);
        const party = x >= 1;
        if (lv >= 3 || party) s.g -= INTL_GAP[lv] * k * (party ? 1 : x * 0.5);
        s.stk -= d * x;
        s.senti -= 0.025 * lv * k * x;
        if (party && lv >= 3) { s.stress += 0.0004 * lv * k; s.inf += 0.0006 * (lv - 2) * k; s.hpi -= 0.0002 * lv * k; s.tour -= lv * 3 * k; s.fdi -= lv * 4 * k; s.fx -= 0.0002 * lv * k; s.m -= 0.0015 * lv * k; }
        else if (!party) s.m -= 0.0004 * lv * k * x;
      }
      if (lv >= 3) {
        for (const iso of parties) addCut(iso, INTL_CUT[lv] * k);
        addInd(IND_CONFLICT, clamp(shTot, 0.05, 1) * (lv - 2) / 2 * k);
        gold += 0.00004 * (lv - 2) * Math.min(1, 0.3 + shTot) * k;
        wSenti -= 0.02 * (lv - 2) * Math.min(1, shTot + 0.1) * k;
      }
    }
    // 経済制裁（終結後の緩和中も、段階が残っている間は効く）
    if (e.sc > 0) {
      const sk = SANC_K[e.sc] * K;
      const tgt = e.sT === 'a' ? e.a : e.b, imp = e.sT === 'a' ? e.b : e.a;
      for (const iso of tgt) { const s = S(iso); s.g -= 0.004 * sk; s.exp -= 14 * sk; s.fdi -= 25 * sk; s.fx -= 0.00025 * sk; s.inf += 0.0008 * sk; s.m -= 0.002 * sk; s.stress += 0.0003 * sk; addCut(iso, INTL_CUT[2] * sk); }
      for (const iso of imp) { const s = S(iso); s.g -= 0.0005 * sk; s.m -= 0.0003 * sk; }
      // 第三国への代替需要（同じ地域の制裁に加わっていない国）
      const reg = V.get(tgt[0])?.region;
      let n = 0;
      for (const v of views) if (n < 5 && v.region === reg && !tgt.includes(v.iso) && !imp.includes(v.iso)) { S(v.iso).exp += 2 * sk; S(v.iso).g += 0.0004 * sk; n++; }
      addInd(IND_SANCTION, clamp(tgt.reduce((a, i) => a + share(i), 0), 0.03, 1) * sk);
      if (e.sc >= 3) ten += 0.000008 * e.sc;
    }
  }
  // 復興：経済活動の再開〜復興投資〜正常化で需要が出る（人件費・資材価格の上昇もある）
  for (const rc of g.rec) {
    if (!set.recovery && rc.ph < 3) continue;
    const s = S(rc.iso);
    const w = rc.ph === 3 ? 0.5 : rc.ph === 4 ? 1 : rc.ph === 5 ? 0.6 : rc.ph === 6 ? (rc.res === 'grow' ? 0.25 : 0) : 0;
    if (!w) continue;
    const L = Math.min(1, rc.lv / 5);
    s.g += 0.006 * w * L * K; s.inf += 0.0004 * w * L * K; s.senti += 0.03 * w * K; s.fdi += 10 * w * L * K; s.m += 0.0006 * w * K;
    addInd(IND_RECOVERY, share(rc.iso) * w * L * K);
  }
  // 受け皿へ（1日の上限つき。ほかの要因と重ならないよう小さく）
  const lite: Record<string, LiteGeoFx> = {};
  const m: Record<string, number> = {};
  for (const [iso, s0] of Object.entries(sum)) {
    // 景気・物価・心理・利益率の経路は MACRO_CAL で全体を縮める（30年の比較で世界の株価・原油が世界情勢なしと大きくずれないように）
    const C = MACRO_CAL;
    const s = { g: clamp(s0.g * C, -0.03, 0.012), inf: clamp(s0.inf * C, -0.002, 0.004), stk: clamp(s0.stk, -0.004, 0.004), fx: clamp(s0.fx, -0.002, 0.002), senti: clamp(s0.senti * C, -0.3, 0.15), stress: clamp(s0.stress * C, 0, 0.004), hpi: clamp(s0.hpi * C, -0.002, 0.001) };
    if (s0.m) m[iso] = Math.round(clamp(s0.m * C, -0.02, 0.006) * 1e5) / 1e5;
    const det = detailOf(iso);
    if (det) {
      const add = (o: Partial<Record<CountryId, number>>, v: number) => { if (v) o[det] = (o[det] ?? 0) + v; };
      add(acc.gapV, s.g); add(acc.infl, s.inf); add(acc.senti, s.senti); add(acc.stress, s.stress); add(acc.hpi, s.hpi);
      if (iso !== 'JP') { add(acc.stk, s.stk); add(acc.fx, s.fx); }
      add(acc.tourism, clamp(s0.tour * 0.0025, -0.1, 0.05));
    } else {
      lite[iso] = { g: r2(s.g * YEAR), inf: r2(s.inf * 400), fx: r2(-s.fx * YEAR * 100), stk: r2(s.stk * YEAR * 100), tour: r2(clamp(s0.tour, -40, 10)), exp: r2(clamp(s0.exp, -30, 8)), fdi: r2(clamp(s0.fdi, -40, 20)) };
    }
  }
  // 一時的なショック（詳細の国）：日々減衰させながら受け皿へ
  for (const [iso, p] of Object.entries(g.pulse)) {
    const det = detailOf(iso);
    if (det && iso !== 'JP') { acc.stk[det] = (acc.stk[det] ?? 0) + p[0] * 0.35; acc.fx[det] = (acc.fx[det] ?? 0) + p[1] * 0.35; }
    p[0] *= 0.65; p[1] *= 0.65;
    p[0] = Math.round(p[0] * 1e5) / 1e5; p[1] = Math.round(p[1] * 1e5) / 1e5;
    if (Math.abs(p[0]) < 2e-5 && Math.abs(p[1]) < 2e-5) delete g.pulse[iso];
  }
  for (const [k, v] of Object.entries(ind)) acc.ind[k as IndustryId] = (acc.ind[k as IndustryId] ?? 0) + clamp(v, -10, 10);
  for (const [k, v] of Object.entries(cut)) {
    const x = clamp(v * CUT_CAL, 0, 20);
    if (COMMS.has(k)) acc.comSupply[k as CommodityId] = clamp((acc.comSupply[k as CommodityId] ?? 0) + x, -12, 25);
    else if (EXTRA.has(k)) extra(k, x * 0.02);
  }
  acc.tension += clamp(ten, 0, 0.0006);
  acc.gold += clamp(gold, 0, 0.0004);
  acc.worldSenti += clamp(wSenti, -0.25, 0);
  void day;
  return { lite, m };
}

/** 企業の利益率への効果（年率）。国の効果×産業の感応度×企業ごとの違い（同じ業界でも同じ値動きにしない） */
export function marginFor(fx: GeoDayFx | undefined, iso: string, ind: string | undefined, cid: string): number {
  const m = fx?.m[iso];
  if (!m) return 0;
  const sens = ind ? IND_SENS[ind] ?? 1 : 1;
  return m * sens * (0.6 + 0.8 * hash01(cid, 11));
}
