import { expect, test } from 'vitest';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { BOND_MAP } from '../src/engine/bonds';
import { goldAsk, goldBid } from '../src/engine/gold';
import { DAYS_PER_YEAR, TRADE_UNIT } from '../src/engine/data';
import { limitBand } from '../src/engine/market';

const mk = (seed = 3, cash = 1e8) => { const g = new Game(newState('normal', seed), new SeededRng(1)); g.guardMs = 0; g.s.cash = cash; return g; };
const days = (g: Game, n: number) => { for (let i = 0; i < n * 8; i++) g.step(); };

test('株式：1株単位・1日の買付上限・保有上限', () => {
  const g = mk();
  const c = g.s.companies.filter((x) => x.status === 'listed' && (!x.cty || x.cty === 'mizuho')).sort((a, b) => a.shares * a.price - b.shares * b.price)[0]; // 国内で最も小さい銘柄
  c.health = 5; // テスト中に破綻・上場廃止されないように
  expect(g.marketOrder(c.id, 'buy', 1.5).ok).toBe(false); // 端数は不可
  const L = g.limits(c.id);
  expect(L.dayBuy % TRADE_UNIT).toBe(0);
  expect(L.own).toBeLessThanOrEqual(c.shares * 0.05);
  expect(g.marketOrder(c.id, 'buy', L.dayBuy + TRADE_UNIT).ok).toBe(false);
  expect(g.maxBuyQty(c.id, 1e12)).toBeLessThanOrEqual(L.dayBuy);
  const max = g.maxBuyQty(c.id, 1e12);
  expect(g.marketOrder(c.id, 'buy', max).ok).toBe(true);
  expect(g.limits(c.id).buyable).toBeLessThan(TRADE_UNIT * 2);
  // 翌日になると上限が戻る
  days(g, 1);
  expect(g.limits(c.id).buyable).toBeGreaterThan(0);
  // 何日買い続けても発行済の5%を超えない
  for (let d = 0; d < 80; d++) { g.marketOrder(c.id, 'buy', g.maxBuyQty(c.id, 1e12)); days(g, 1); }
  expect(g.s.holdings[c.id].shares).toBeLessThanOrEqual(c.shares * 0.05);
});

test('株式：値幅制限（ストップ高・ストップ安）を超えない', () => {
  const g = mk(4);
  for (let d = 0; d < 60; d++) {
    for (let k = 0; k < 8; k++) {
      g.step();
      for (const c of g.s.companies) {
        if (c.listedDay !== undefined && c.listedDay === g.day) continue;
        if (c.cty && c.cty !== 'mizuho') continue; // 海外市場には値幅制限がない
        const [lo, hi] = limitBand(c);
        expect(c.price).toBeGreaterThanOrEqual(lo - 1e-6);
        expect(c.price).toBeLessThanOrEqual(hi + 1e-6);
      }
    }
  }
  // 破綻ショックは数日かけて織り込まれる
  const c = g.s.companies.find((x) => x.status === 'listed')!;
  const p0 = c.price;
  c.pendingShock -= 1.6;
  days(g, 1);
  expect(c.price).toBeGreaterThan(p0 * 0.6);
});

test('国債：購入・利払い・償還、金利上昇で利付国債の価格が下がる', () => {
  const g = mk(5, 10_000_000);
  expect(g.buyBond('jgb10', 30_000).ok).toBe(false); // 5万円単位
  const before = g.totalAssets();
  expect(g.buyBond('jgb10', 1_000_000).ok).toBe(true);
  expect(g.buyBond('jgb2', 1_000_000).ok).toBe(true);
  expect(g.buyBond('kojin10', 100_000).ok).toBe(true);
  expect(g.totalAssets()).toBeGreaterThan(before - 5000); // スプレッド分だけ減る
  const [l10, l2] = g.s.bonds!.lots;
  const v10 = g.lotPrice(l10), v2 = g.lotPrice(l2);
  g.s.economy.rate += 1; // 1%の利上げ
  expect(g.lotPrice(l10)).toBeLessThan(v10 * 0.95);
  expect(g.lotPrice(l2)).toBeGreaterThan(v2 * 0.97); // 短期債は影響が小さい
  g.s.economy.rate -= 1;
  // 個人向け国債は1年たつまで換金できない
  const k = g.s.bonds!.lots[2];
  expect(g.sellBond(k.id).ok).toBe(false);
  const cash0 = g.s.cash;
  days(g, 121);
  expect(g.s.bonds!.interest).toBeGreaterThan(0);
  expect(g.s.cash).toBeGreaterThan(cash0);
  // 2年債は満期で償還
  days(g, 2 * DAYS_PER_YEAR);
  expect(g.s.bonds!.lots.find((l) => l.bond === 'jgb2')).toBeUndefined();
  expect(g.sellBond(k.id).ok).toBe(true);
  expect(BOND_MAP.kojin10.floating).toBe(true);
});

test('金：グラム単位で売買、スプレッドがあり、総資産に含まれる', () => {
  const g = mk(6, 5_000_000);
  const gold = g.gold;
  expect(goldAsk(gold)).toBeGreaterThan(goldBid(gold));
  expect(gold.price).toBeGreaterThan(15_000);
  expect(g.buyGold(0.5).ok).toBe(false);
  expect(g.buyGold(100).ok).toBe(true);
  expect(g.totalAssets()).toBeGreaterThan(5_000_000 * 0.98);
  expect(g.sellGold(101).ok).toBe(false);
  const c0 = g.s.cash;
  expect(g.sellGold(100).ok).toBe(true);
  expect(g.s.cash).toBeLessThan(5_000_000);
  expect(g.s.cash).toBeGreaterThan(c0);
  expect(gold.grams).toBe(0);
  // 金融危機では上がりやすい
  let up = 0;
  for (let t = 0; t < 30; t++) {
    const h = mk(100 + t);
    h.s.economy.state = 'crisis';
    const p0 = h.gold.price;
    days(h, 20);
    if (h.gold.price > p0) up++;
  }
  // 為替（アルム円）の変動も金の円建て価格に乗るため、以前より結果がばらつく。過半数で上がれば良い
  expect(up).toBeGreaterThanOrEqual(16); // 30回中16回以上（過半数）
});

test('税金：特定口座で譲渡益に20.315%、損失と通算して還付、年が変わるとリセット', () => {
  const g = mk(8, 1e8);
  const c = g.s.companies.find((x) => x.ticker === 'AQPW')!;
  g.marketOrder(c.id, 'buy', 1000);
  c.price *= 1.2; c.prevClose = c.price;
  const cash0 = g.s.cash;
  const q = g.quote(c.id, 'sell', 1000)!;
  const cost = g.s.holdings[c.id].cost;
  g.marketOrder(c.id, 'sell', 1000);
  const gain = q.total - cost;
  const tax = Math.floor(gain * 0.20315);
  expect(g.s.cash).toBeCloseTo(cash0 + q.total - tax, 0);
  expect(g.taxState().withheld).toBe(tax);
  // 損失が出ると、払いすぎた税金が戻る
  const d = g.s.companies.find((x) => x.ticker === 'SIRB')!;
  g.marketOrder(d.id, 'buy', 1000);
  d.price *= 0.85; d.prevClose = d.price;
  const before = g.s.cash;
  const q2 = g.quote(d.id, 'sell', 1000)!;
  g.marketOrder(d.id, 'sell', 1000);
  expect(g.s.cash).toBeGreaterThan(before + q2.total);
  expect(g.taxState().withheld).toBeLessThan(tax);
  // 翌年はリセット
  while (g.day < DAYS_PER_YEAR) g.step();
  expect(g.taxState().gain).toBe(0);
  expect(g.taxState().history.length).toBe(1);
});

test('株式：1株だけでも売買できる', () => {
  const g = mk();
  const c = g.s.companies.find((x) => x.status === 'listed')!;
  c.health = 5;
  expect(g.marketOrder(c.id, 'buy', 1).ok).toBe(true);
  expect(g.s.holdings[c.id].shares).toBe(1);
  expect(g.marketOrder(c.id, 'buy', 37).ok).toBe(true);
  expect(g.s.holdings[c.id].shares).toBe(38);
  expect(g.marketOrder(c.id, 'sell', 5).ok).toBe(true);
  expect(g.s.holdings[c.id].shares).toBe(33);
});
