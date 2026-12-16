// 投資戦略：評価項目の重み・採点・資産配分の目安・売買の癖。
// 同じ情報を見ても人によって行動が違うように、重み（スタイルと能力）と分析の誤差（情報収集能力と難易度）を人ごとに変える
import { STYLE_MIX, STYLE_W } from './data';
import type { RCore } from './core';
import { clamp, hash01 } from './core';
import type { Cand, MktView } from './market';
import type { Abil, Factor, Params, Rival, Style } from './types';

/** 能力とスタイルから売買の癖を決める（乱数を使わず、人物の id から決まる少しのばらつきを加える） */
export function makeParams(id: string, style: Style, ab: Abil): Params {
  const j = (k: number) => hash01(id, k) - 0.5;
  const fast = style === 'momentum' ? 3 : style === 'index' || style === 'income' ? 15 : style === 'estate' || style === 'business' ? 12 : 7;
  return {
    every: Math.max(3, Math.round(fast + (ab.pat - 50) / 20 + j(1) * 3)),
    stop: -clamp(0.08 + ab.risk / 400 + ab.pat / 500 + j(2) * 0.05 + (style === 'contra' || style === 'income' || style === 'index' ? 0.25 : 0), 0.06, 0.6),
    take: clamp(0.25 + ab.pat / 120 + j(3) * 0.2 + (style === 'momentum' ? -0.1 : style === 'growth' ? 0.6 : 0), 0.12, 2.5),
    hold: Math.round(clamp(5 + ab.pat / 3 + (style === 'index' || style === 'income' ? 60 : 0), 3, 120)),
    maxPos: clamp(0.08 + ab.risk / 400 + (style === 'growth' || style === 'momentum' ? 0.1 : 0) + j(4) * 0.05, 0.05, 0.45),
    cashR: clamp(0.25 - ab.risk / 500 + j(5) * 0.05 + (style === 'contra' ? 0.1 : 0), 0.02, 0.4),
    lev: clamp((ab.risk - 40) / 150 + (style === 'estate' ? 0.35 : style === 'business' ? 0.2 : 0) + j(6) * 0.05, 0, 0.75),
    err: clamp(0.32 - ab.info / 400 - ab.inv / 600 + j(7) * 0.05, 0.05, 0.4),
    nPos: Math.round(clamp(4 + (100 - ab.risk) / 10 + (style === 'index' ? 0 : 0) + j(8) * 3, 3, 16)),
  };
}

/** 評価項目の重み（スタイルの重みに、能力の癖を少し混ぜる） */
export function makeWeights(id: string, style: Style, ab: Abil): Partial<Record<Factor, number>> {
  const w: Partial<Record<Factor, number>> = { ...STYLE_W[style] };
  // リスク許容度が低い人は安全性を、野心の強い人は成長性を少し重くする
  w.safe = (w.safe ?? 0) + Math.max(0, (50 - ab.risk) / 500);
  w.gro = (w.gro ?? 0) + Math.max(0, (ab.amb - 60) / 600);
  w.trend = (w.trend ?? 0) + (hash01(id, 11) - 0.5) * 0.06;
  let sum = 0;
  for (const k of Object.keys(w) as Factor[]) { w[k] = Math.max(0, w[k]!); sum += w[k]!; }
  for (const k of Object.keys(w) as Factor[]) w[k] = w[k]! / Math.max(1e-9, sum);
  return w;
}

/** 1銘柄の採点（誤差なし）。好きな業種には加点 */
export function rawScore(r: Rival, c: Cand): number {
  let s = 0;
  for (const k in r.w) s += (r.w[k as Factor] ?? 0) * c.f[k as Factor];
  if (r.fav.includes(c.sec)) s += 0.08;
  // 海外投資家は海外株を、国内の個人は国内株を少し好む
  if (r.tier === 'foreign' ? !c.home : c.home) s += 0.03;
  // v32：世界情勢の重大な出来事が起きている国の会社は、慎重な人ほど避け、逆張りの人は少し好む（公開の情報だけ）
  if (c.geo) s -= c.geo * (r.style === 'contra' && r.ab.risk > 60 ? -0.03 : r.ab.risk < 50 ? 0.07 : 0.03);
  return s;
}

/** 誤差つきの採点の上位（候補が多すぎないよう、事前に生の点数の上位から選ぶ） */
export function pickStocks(core: RCore, r: Rival, n: number, exclude: Set<string>): { c: Cand; s: number }[] {
  const v = core.view();
  const err = r.pr.err * core.diffK().err;
  const pre = v.cands.filter((c) => !exclude.has(c.cid)).map((c) => ({ c, s: rawScore(r, c) })).sort((a, b) => b.s - a.s).slice(0, Math.max(12, n * 4));
  for (const x of pre) x.s += core.gauss() * err * 0.25;
  return pre.sort((a, b) => b.s - a.s).slice(0, n);
}

/** 資産配分の目安。景気の局面・性格で少し動かす（危機に現金を厚くする人、暴落で買い増す人） */
export function targetMix(r: Rival, v: MktView) {
  const m = { ...STYLE_MIX[r.style] };
  const bad = v.cyc < -0.5;
  if (bad) {
    if (r.style === 'contra' || r.ab.risk > 75) { m.st += 0.1; m.cs -= 0.1; }
    else if (r.ab.risk < 45) { m.st *= 0.7; m.cs += 0.15; m.bd += 0.05; }
  }
  if (v.state === 'bubble' && r.ab.judge > 70) { m.st *= 0.85; m.cs += 0.1; }
  // v32：世界緊張度が高いときは慎重な人ほど現金を厚くする（逆張りの人は少し買い増す）
  if ((v.tn ?? 0) >= 60) {
    if (r.style === 'contra' && r.ab.risk > 60) { m.st += 0.04; m.cs -= 0.04; }
    else if (r.ab.risk < 50) { m.st *= 0.88; m.cs += 0.08; }
  }
  m.cs = Math.max(r.pr.cashR, m.cs);
  return m;
}
