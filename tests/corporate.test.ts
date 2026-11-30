import { expect, test } from 'vitest';
import { Game, SAVE_VERSION, newState } from '../src/engine/game';
import { announceIpo } from '../src/engine/corporate';
import { marketIndex } from '../src/engine/market';
import { migrate, serialize } from '../src/engine/save';
import { TICKS_PER_DAY } from '../src/engine/data';

const toDay = (g: Game, day: number) => { while (g.day < day) g.step(); };
const nextDay = (g: Game) => { const d = g.day; while (g.day === d) g.step(); };

test('IPO：申込で資金を拘束し、上場日に抽選・返金される', () => {
  const g = new Game(newState('normal', 11));
  g.s.cash = 1e8;
  const before = g.totalAssets();
  const ipo = announceIpo(g.s, g.rng, g.day);
  ipo.hype = 0.1; // 当選しやすく
  expect(g.applyIpo(ipo.id, 150).ok).toBe(false); // 100株単位
  const r = g.applyIpo(ipo.id, 1000);
  expect(r.ok).toBe(true);
  expect(g.s.reservedCash).toBe(1000 * ipo.offer);
  expect(g.totalAssets()).toBeCloseTo(before, 0);
  // 申込の変更・取消
  expect(g.cancelIpo(ipo.id).ok).toBe(true);
  expect(g.s.reservedCash).toBe(0);
  g.applyIpo(ipo.id, 1000);
  const cash0 = g.s.cash + g.s.reservedCash;
  toDay(g, ipo.listDay);
  expect(ipo.status).toBe('listed');
  const allotted = ipo.result!.allotted;
  expect(allotted % 100).toBe(0);
  expect(g.s.reservedCash).toBe(0);
  const c = g.company(ipo.company.id)!;
  expect(c).toBeTruthy();
  expect(c.offerPrice).toBe(ipo.offer);
  const h = g.s.holdings[c.id];
  if (allotted) {
    expect(h.shares).toBe(allotted);
    expect(h.cost).toBe(allotted * ipo.offer);
    expect(g.s.cash).toBeCloseTo(cash0 - allotted * ipo.offer, 0);
  } else expect(g.s.cash).toBeCloseTo(cash0, 0);
});

test('TOB：上場廃止日に買付価格で現金化され、指数は連続する', () => {
  const g = new Game(newState('normal', 12));
  g.setTax(false);
  const c = g.s.companies.find((x) => x.status === 'listed' && x.sector === 'food')!;
  g.marketOrder(c.id, 'buy', 100);
  const h = g.s.holdings[c.id];
  const price = Math.round(c.price * 1.4);
  c.action = { kind: 'tob', announceDay: g.day, endDay: g.day + 2, price, acquirer: 'テスト・ファンド' };
  nextDay(g);
  // 株価は買付価格に寄っていく
  expect(Math.abs(c.price / (price * 0.99) - 1)).toBeLessThan(0.2); // 値幅制限があるので数日かけて寄る
  const cash = g.s.cash;
  const shares = h.shares;
  toDay(g, c.action.endDay);
  const idxAfter = marketIndex(g.s);
  expect(g.company(c.id)).toBeUndefined();
  expect(g.s.holdings[c.id]).toBeUndefined();
  expect(g.s.cash).toBeGreaterThanOrEqual(cash + shares * price - 1);
  expect(g.s.delistedLog[0]).toMatchObject({ id: c.id, reason: 'tob' });
  expect(g.s.achievements['__tob-gain']).toBeTruthy();
  g.step();
  expect(Math.abs(marketIndex(g.s) / idxAfter - 1)).toBeLessThan(0.05);
  expect(g.delistedInfo(c.id)?.ticker).toBe(c.ticker);
});

test('経営統合：保有株が交換比率で統合先の株式に変わる', () => {
  const g = new Game(newState('normal', 13));
  const peers = g.s.companies.filter((x) => x.sector === 'semi' && x.status === 'listed');
  const [target, into] = [peers[0], peers[1]];
  g.s.cash = 1e8;
  g.marketOrder(target.id, 'buy', 300);
  const ratio = 0.437;
  target.action = { kind: 'merger', announceDay: g.day, endDay: g.day + 1, intoId: into.id, acquirer: into.name, ratio };
  const cost = g.s.holdings[target.id].cost;
  toDay(g, target.action.endDay);
  expect(g.company(target.id)).toBeUndefined();
  const hi = g.s.holdings[into.id];
  expect(hi.shares).toBe(Math.floor(300 * ratio));
  expect(hi.cost).toBeGreaterThan(0);
  expect(hi.cost).toBeLessThanOrEqual(cost);
  expect(g.s.trades.some((t) => t.orderType === 'delist' && t.companyId === target.id)).toBe(true);
});

test('上場基準割れ：上場廃止時の株価で現金化される。破綻は無価値', () => {
  const g = new Game(newState('normal', 14));
  const [a, b] = g.s.companies.filter((x) => x.status === 'listed').slice(0, 2);
  g.marketOrder(a.id, 'buy', 100);
  g.marketOrder(b.id, 'buy', 100);
  a.action = { kind: 'standards', announceDay: g.day, endDay: g.day + 1 };
  b.status = 'distressed'; b.delistDay = g.day + 1;
  b.action = { kind: 'bankrupt', announceDay: g.day, endDay: g.day + 1 };
  const cash = g.s.cash;
  toDay(g, g.day + 1);
  expect(g.company(a.id)).toBeUndefined();
  expect(g.company(b.id)).toBeUndefined();
  const rec = g.s.delistedLog.find((d) => d.id === a.id)!;
  expect(rec.reason).toBe('standards');
  expect(g.s.cash).toBeCloseTo(cash + Math.floor(100 * rec.price), -1);
  expect(g.s.delistedLog.find((d) => d.id === b.id)!.reason).toBe('bankrupt');
  expect(g.s.stats.bankruptcies).toBe(1);
});

test('長期シミュレーション：IPOと上場廃止が起き、銘柄数と資産が健全に保たれる', () => {
  const g = new Game(newState('normal', 21));
  g.s.cash = 50e6;
  let maxN = 0, minN = 999;
  for (let d = 0; d < 900; d++) {
    // 告知中のIPOには毎回申し込む
    for (const i of g.s.ipos) if (i.status === 'upcoming' && !i.app) g.applyIpo(i.id, 500);
    for (let k = 0; k < TICKS_PER_DAY; k++) g.step();
    const n = g.s.companies.filter((c) => !c.cty || c.cty === 'mizuho').length; // 国内市場の銘柄数
    maxN = Math.max(maxN, n); minN = Math.min(minN, n);
  }
  const reasons = new Set(g.s.delistedLog.map((d) => d.reason));
  const listedIpos = g.s.ipos.filter((i) => i.status === 'listed').length + g.s.companies.filter((c) => c.listedDay !== undefined).length;
  console.log('companies', minN, '-', maxN, 'delisted', g.s.delistedLog.length, [...reasons].join(','), 'ipos', listedIpos);
  expect(g.s.delistedLog.length).toBeGreaterThan(5);
  expect(listedIpos).toBeGreaterThan(5);
  expect(reasons.size).toBeGreaterThanOrEqual(2);
  expect(maxN).toBeLessThanOrEqual(64);
  expect(minN).toBeGreaterThanOrEqual(36);
  expect(Number.isFinite(g.totalAssets())).toBe(true);
  expect(Number.isFinite(marketIndex(g.s))).toBe(true);
  // 申込中の資金と予約資金が一致する
  const ipoRes = g.s.ipos.reduce((a, i) => a + (i.status === 'upcoming' ? i.app?.reserved ?? 0 : 0), 0);
  const orderRes = g.s.orders.reduce((a, o) => a + o.reservedCash, 0);
  expect(g.s.reservedCash).toBeCloseTo(ipoRes + orderRes, 0);
  for (const c of g.s.companies) expect(c.price).toBeGreaterThan(0);
}, 120000);

test('旧セーブ（v4）を読み込むとIPO・上場廃止の項目が補われる', () => {
  const g = new Game(newState('normal', 15));
  const raw = JSON.parse(serialize(g.s)).data;
  raw.version = 4;
  delete raw.ipos; delete raw.delistedLog; delete raw.achievements['__ipo-seeded'];
  const st = migrate(raw, 4);
  expect(st.ipos).toEqual([]);
  expect(st.delistedLog).toEqual([]);
  const g2 = new Game(st);
  expect(g2.s.ipos.length).toBe(1); // 最初のIPOが告知される
  for (let i = 0; i < 80; i++) g2.step();
  expect(g2.s.version).toBe(SAVE_VERSION);
  expect(g2.s.bonds).toBeTruthy();
  expect(g2.s.gold?.price).toBeGreaterThan(0);
});
