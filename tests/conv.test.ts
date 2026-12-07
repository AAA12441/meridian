import { describe, expect, test } from 'vitest';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { serialize, deserialize, checksum } from '../src/engine/save';
import { netProfit } from '../src/engine/conv/sim';
import { PRODUCTS } from '../src/engine/conv/data';
import { testFlags } from '../src/engine/features';
// v20.2：コンビニ経営は画面から外したが、残っている処理（店舗の計算・法人化・旧セーブの読み込み）を確かめるため、この試験だけエンジンを有効にして動かす
testFlags.conv = true;

const mk = (seed = 5, cash = 30_000_000) => { const g = new Game(newState('normal', seed), new SeededRng(1)); g.guardMs = 0; g.s.cash = cash; return g; };

describe('コンビニ経営：共通ウォレット', () => {
  test('出店費用が現金から引かれ、店舗評価額として総資産に計上される（二重計上なし）', () => {
    const g = mk();
    const t0 = g.totalAssets();
    const r = g.conv.openStore('small', 'residential');
    expect(r.ok).toBe(true);
    expect(g.s.cash).toBe(30_000_000 - r.store!.invest);
    // 開店直後は簿価=投資額なので総資産は変わらない
    expect(g.totalAssets()).toBeCloseTo(t0, 0);
  });

  test('仕入れは発注時に1回だけ現金から引かれ、到着後は在庫（原価）として資産に残る', () => {
    const g = mk(5, 50_000_000);
    const st = g.conv.openStore('standard', 'residential').store!;
    const i = PRODUCTS.findIndex((p) => p.id === 'sna-chips');
    const c0 = g.s.cash, a0 = g.totalAssets();
    const res = g.conv.order(st, [[i, 20]], 'express');
    expect(res.ok).toBe(true);
    expect(c0 - g.s.cash).toBe(res.total);
    // 配送料だけ資産が減る（商品代は輸送中在庫として計上）
    expect(a0 - g.totalAssets()).toBeCloseTo(g.conv.logisticsFee(st), 0);
    // 店を閉じて販売を止めたまま到着させる
    st.open = false;
    const cashBefore = g.s.cash;
    g.step(); g.step();
    expect(g.conv.stockOf(st.prods[i])).toBe(20);
    expect(g.s.cash).toBeLessThanOrEqual(cashBefore); // 到着時に再び代金は引かれない（休業中の家賃のみ）
  });

  test('販売で売上が現金に入り、原価は現金から二重に引かれない', () => {
    const g = mk(9, 50_000_000);
    const st = g.conv.openStore('standard', 'residential', { initialStock: true, hireStaff: true }).store!;
    for (let i = 0; i < 6; i++) g.step(); // 在庫到着＋数時間の営業（日をまたがない）
    const day = st.today;
    expect(day.rev).toBeGreaterThan(0);
    // 当日分：現金の増加 = 売上（経費は日次締めで計上）
    const c0 = g.s.cash, rev0 = st.today.rev;
    g.step();
    expect(g.s.cash - c0).toBeCloseTo(st.today.rev - rev0, 0);
  });

  test('日次の経費（家賃・人件費・光熱費・維持費）は締めで1回だけ支払われる', () => {
    const g = mk(3);
    const st = g.conv.openStore('small', 'residential', { hireStaff: true }).store!;
    st.prods.forEach((p) => (p.carry = false)); // 売上を出さない
    st.openedDay = -100; // 開業支援の期間外
    while (g.s.tick % 8 !== 7) g.step();
    const c0 = g.s.cash;
    g.step(); // 日付が変わる
    const rec = st.history[st.history.length - 1];
    // v19：本部チャージ・広告宣伝費・決済手数料・その他運営経費も締めで支払う（減価償却費は現金を払わない）
    const paid = rec.rent + rec.util + rec.maint + rec.wages + (rec.roy ?? 0) + (rec.ads ?? 0) + (rec.fee ?? 0) + (rec.misc ?? 0);
    expect(rec.dep ?? 0).toBeGreaterThan(0);
    expect(c0 - g.s.cash).toBeCloseTo(paid + g.conv.hqOverhead(), 0);
    expect(netProfit(rec)).toBeLessThan(0);
  });

  test('現金が足りない経費は未払金になり、残高はマイナスにならない', () => {
    const g = mk(4);
    g.conv.openStore('small', 'residential', { hireStaff: true }).store!.openedDay = -100;
    g.s.cash = 100;
    for (let i = 0; i < 24; i++) g.step();
    expect(g.s.cash).toBeGreaterThanOrEqual(0);
    expect(g.s.conv.arrears).toBeGreaterThan(0);
    const before = g.totalAssets();
    g.bizIncome(g.s.conv.arrears + 500);
    expect(g.s.conv.arrears).toBe(0);
    expect(g.s.cash).toBeGreaterThanOrEqual(500);
    expect(g.totalAssets()).toBeGreaterThan(before);
  });

  test('店舗を売却すると、内訳どおりの売却額が現金になる', () => {
    const g = mk(6, 50_000_000);
    const st = g.conv.openStore('standard', 'suburb', { initialStock: true }).store!;
    for (let i = 0; i < 40; i++) g.step();
    const a0 = g.totalAssets();
    const q = g.conv.saleQuote(st);
    const book = g.conv.storeValue(st) + g.conv.transitValue();
    const cash0 = g.s.cash;
    const v = g.conv.sellStore(st.id);
    expect(v).toBe(q.total);
    expect(q.total).toBe(q.building + q.stock + q.transit + q.goodwill);
    expect(q.goodwill).toBe(0); // 開業支援期間中はのれんなし
    expect(q.total).toBeLessThan(q.invested); // 開店直後に売ると損をする
    expect(g.s.cash).toBeCloseTo(cash0 + v, 0);
    expect(g.totalAssets()).toBeCloseTo(a0 - book + v, -1);
    expect(g.s.conv.stores.length).toBe(0);
  });

  test('黒字が続いた店舗には、のれんが上乗せされる', () => {
    const g = mk(7, 1e9);
    (g.conv as any).hqLevel = () => 5;
    const st = g.conv.openStore('large', 'residential', { initialStock: true, hireStaff: true, manager: true }).store!;
    for (let i = 0; i < 50 * 8; i++) g.step();
    const q = g.conv.saleQuote(st);
    expect(q.avgProfit).toBeGreaterThan(0);
    expect(q.goodwill).toBeCloseTo(q.avgProfit * 60, -2);
  });

  test('資金不足では出店・発注・設備購入ができない', () => {
    const g = mk();
    g.s.cash = 1000;
    expect(g.conv.openStore('small', 'residential').ok).toBe(false);
    g.s.cash = 3_000_000;
    const st = g.conv.openStore('small', 'residential', { contract: 'C' }).store!;
    g.s.cash = 10;
    expect(g.conv.order(st, [[0, 10]], 'standard').ok).toBe(false);
    expect(g.conv.upgrade(st, 'camera').ok).toBe(false);
    expect(g.s.cash).toBe(10);
  });
});

describe('コンビニ経営：シミュレーション', () => {
  test('価格を上げると販売数が減り、1個あたりの利益は増える', () => {
    const run = (mult: number) => {
      const g = mk(11);
      g.s.cash = 1e9;
      const st = g.conv.openStore('standard', 'residential', { initialStock: true, hireStaff: true }).store!;
      st.prods.forEach((p, i) => g.conv.setPrice(st, i, g.conv.refPrice(i) * mult));
      for (let d = 0; d < 20; d++) { for (let i = 0; i < 8; i++) { g.step(); if (g.s.tick % 8 === 1 || g.s.tick % 8 === 4) { g.conv.forecastTargets(st, false); g.conv.orderToTargets(st, false, 'standard', Infinity, true, g.s.tick % 8 === 4); } } }
      const units = st.prods.reduce((a, p) => a + p.sold, 0);
      const profit = st.prods.reduce((a, p) => a + p.profit, 0);
      return { units, perUnit: profit / units };
    };
    const lo = run(1), hi = run(1.4);
    expect(hi.units).toBeLessThan(lo.units * 0.85);
    expect(hi.perUnit).toBeGreaterThan(lo.perUnit);
  }, 60000);

  test('賞味期限切れは廃棄損失になる', () => {
    const g = mk(12);
    g.s.cash = 1e8;
    const st = g.conv.openStore('standard', 'residential').store!;
    st.open = false;
    const i = PRODUCTS.findIndex((p) => p.id === 'oni-sake');
    g.conv.order(st, [[i, 30]], 'express');
    for (let k = 0; k < 24; k++) g.step();
    expect(st.prods[i].wasted).toBe(30);
    expect(st.history.some((r) => r.waste > 0)).toBe(true);
  });

  test('100店舗を経営しても1ティックの処理が十分速い', () => {
    const g = mk(13);
    g.s.cash = 1e12;
    (g.conv as any).hqLevel = () => 5;
    const areas = ['residential', 'office', 'station', 'suburb', 'industrial'] as const;
    for (let i = 0; i < 100; i++) g.conv.openStore(i % 10 === 0 ? 'urban' : 'standard', areas[i % 5], { initialStock: true, hireStaff: true });
    for (const st of g.s.conv.stores) { st.autoOrder = true; st.equip.autoOrder = 1; }
    const t0 = performance.now();
    const N = 8 * 15;
    for (let i = 0; i < N; i++) g.step();
    const per = (performance.now() - t0) / N;
    console.log('100店舗 1ティックあたり', per.toFixed(2), 'ms', 'セーブサイズ', (serialize(g.s).length / 1e6).toFixed(2), 'MB');
    expect(per).toBeLessThan(40);
    expect(serialize(g.s).length).toBeLessThan(25e6);
  }, 60000);
});

describe('セーブデータの互換性', () => {
  test('旧バージョン（v3・コンビニなし）のセーブを読み込むと、既存データを保ったまま新機能が追加される', () => {
    const g = mk(21);
    for (let i = 0; i < 50; i++) g.step();
    const c = g.s.companies[0];
    g.marketOrder(c.id, 'buy', 100);
    const old: any = JSON.parse(JSON.stringify(g.s));
    delete old.conv; delete old.rouletteRounds;
    old.companies = old.companies.filter((x: any) => !['HAYA', 'AOBA', 'QPAY', 'RKTC'].includes(x.ticker));
    old.version = 3;
    const data = JSON.stringify(old);
    const text = JSON.stringify({ app: 'kabu-casino', version: 3, savedAt: 0, checksum: checksum(data), data: old });
    const st = deserialize(text);
    const g2 = new Game(st);
    expect(g2.s.cash).toBe(old.cash);
    expect(g2.s.holdings[c.id].shares).toBe(100);
    expect(g2.s.tick).toBe(old.tick);
    expect(g2.s.trades.length).toBe(old.trades.length);
    expect(g2.s.conv.stores.length).toBe(0);
    expect(g2.s.rouletteRounds).toEqual([]);
    // 既存銘柄の株価・履歴は変更されず、新銘柄だけ追加
    for (const oc of old.companies) {
      const nc = g2.s.companies.find((x) => x.id === oc.id)!;
      expect(nc.price).toBe(oc.price);
      expect(nc.candles.length).toBe(oc.candles.length);
    }
    expect(g2.s.companies.length).toBe(old.companies.length + 4);
  });
});

test('開業支援：開店から30日間はどの店舗も毎日黒字になる', () => {
  const g = mk(9);
  g.s.cash = 1e9;
  const st = g.conv.openStore('small', 'office', { hireStaff: true, initialStock: true, manager: true }).store!;
  for (let i = 0; i < 30 * 8; i++) g.step();
  const h = st.history.filter((r) => r.d - st.openedDay < 30);
  expect(h.length).toBeGreaterThan(25);
  for (const r of h) expect(netProfit(r)).toBeGreaterThan(0);
  const after = st.history.filter((r) => r.d - st.openedDay >= 30);
  for (const r of after) expect(r.sup ?? 0).toBe(0);
});
