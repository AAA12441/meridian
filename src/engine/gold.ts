// 金（ゴールド）。円建て・1グラムあたりの店頭価格（実在の国内小売価格の水準を基準にした架空の相場）
import { CYCLES, MAX_CANDLES, TICKS_PER_DAY } from './data';
import { dayTime } from './market';
import { gauss, type Rng } from './rng';
import type { Candle, Economy, GameState } from './types';

export const GOLD_START = 24_000;      // 1gあたりの基準価格（円）
export const GOLD_SPREAD = 0.008;      // 販売価格と買取価格の差（約0.8%）
export const GOLD_DAILY_VOL = 0.011;   // 日次ボラティリティ（年率約17%）

export interface GoldState {
  price: number;       // 仲値（円/g）
  prevClose: number;
  prevRate: number;    // 金利変化の検出用
  candles: Candle[];
  grams: number;
  cost: number;
  realized: number;
}

/** 過去の値動きを作って新しい金相場を用意する */
export function newGoldState(r: Rng, day: number): GoldState {
  const closes: number[] = [GOLD_START];
  let p = GOLD_START;
  for (let d = 1; d < 120; d++) { p = p / Math.exp(GOLD_DAILY_VOL * gauss(r) + 0.0004); closes.unshift(p); }
  const k = GOLD_START / closes[closes.length - 1];
  const candles = closes.map((c, i) => {
    const o = (i ? closes[i - 1] : c) * k, cl = c * k;
    return { t: dayTime(day - closes.length + 1 + i), o, h: Math.max(o, cl) * (1 + GOLD_DAILY_VOL * 0.3), l: Math.min(o, cl) * (1 - GOLD_DAILY_VOL * 0.3), c: cl, v: 0 };
  });
  return { price: GOLD_START, prevClose: candles[candles.length - 2]?.c ?? GOLD_START, prevRate: 2, candles, grams: 0, cost: 0, realized: 0 };
}

export function goldState(s: GameState, r: Rng, day: number): GoldState {
  if (!s.gold) { s.gold = newGoldState(r, day); s.gold.prevRate = s.economy.rate; }
  return s.gold;
}
export const goldAsk = (g: GoldState) => Math.round(g.price * (1 + GOLD_SPREAD / 2));
export const goldBid = (g: GoldState) => Math.round(g.price * (1 - GOLD_SPREAD / 2));

/** 景気・金利・インフレから見た金の日次ドリフト */
export function goldDrift(e: Economy, g: GoldState): number {
  let d = 0.00004;                                   // 長期的な緩やかな上昇（実質で年1%程度。物価の分は適正水準が上がる）
  d += ({ expansion: -0.0002, boom: -0.0006, bubble: -0.0008, bust: 0.0016, slowdown: 0.0004, recession: 0.0008, crisis: 0.002, recovery: 0 } as Record<string, number>)[e.state] ?? 0;
  d += (e.inflation - 2) * 0.00012;                  // インフレヘッジ（物価が目標より高いときに買われる）
  d -= e.sentiment * 0.0004;                         // リスクオフで買われる
  return d;
}

/** 1ティック分の値動き */
export function stepGold(g: GoldState, r: Rng, e: Economy, fair?: number) {
  const vm = CYCLES[e.state].volMult;
  const sq = Math.sqrt(TICKS_PER_DAY);
  let ret = goldDrift(e, g) / TICKS_PER_DAY + gauss(r) * GOLD_DAILY_VOL * (0.8 + 0.2 * vm) / sq;
  // 長期の適正水準（物価と為替で決まる）へゆっくり戻る（半減期 約2年）。危機やインフレで一時的に大きく外れても、
  // 何十年も上がり続けることはない
  if (fair && fair > 0) ret -= Math.log(g.price / fair) * 0.0015 / TICKS_PER_DAY;
  // 金利が上がると金利の付かない金は売られる
  if (e.rate !== g.prevRate) { ret -= (e.rate - g.prevRate) * 0.04; g.prevRate = e.rate; }
  g.price = Math.max(1000, g.price * Math.exp(ret));
  const last = g.candles[g.candles.length - 1];
  if (last) { last.c = g.price; last.h = Math.max(last.h, g.price); last.l = Math.min(last.l, g.price); }
}

export function rollGold(g: GoldState, day: number) {
  g.prevClose = g.price;
  g.candles.push({ t: dayTime(day), o: g.price, h: g.price, l: g.price, c: g.price, v: 0 });
  if (g.candles.length > MAX_CANDLES) g.candles.splice(0, g.candles.length - MAX_CANDLES);
}
