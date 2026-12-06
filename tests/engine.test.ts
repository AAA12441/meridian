import { describe, expect, test } from 'vitest';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { bidAsk } from '../src/engine/market';
import { serialize, deserialize } from '../src/engine/save';

function mk(seed = 42) {
  const g = new Game(newState('normal', seed), new SeededRng(7));
  g.guardMs = 0;
  return g;
}
const listed = (g: Game) => g.s.companies.filter((c) => c.status === 'listed');

describe('共通ウォレットと株式取引', () => {
  test('購入で現金が正しく減り、売却で正しく増える', () => {
    const g = mk();
    const c = listed(g)[0];
    const q = g.quote(c.id, 'buy', 100)!;
    const before = g.s.cash;
    expect(g.marketOrder(c.id, 'buy', 100).ok).toBe(true);
    expect(g.s.cash).toBeCloseTo(before - q.total, 6);
    expect(g.s.holdings[c.id].shares).toBe(100);
    expect(g.s.holdings[c.id].cost).toBeCloseTo(q.total, 6);
    const sq = g.quote(c.id, 'sell', 100)!;
    const mid = g.s.cash;
    expect(g.marketOrder(c.id, 'sell', 100).ok).toBe(true);
    expect(g.s.cash).toBeCloseTo(mid + sq.total, 6);
    expect(g.s.holdings[c.id]).toBeUndefined();
  });

  test('買ってすぐ売ると必ず損をする（全銘柄・複数数量）', () => {
    const g = mk(3);
    for (const c of listed(g)) {
      for (const qty of [100, 200, 500]) {
        const b = g.quote(c.id, 'buy', qty);
        if (!b || b.total > g.s.cash) continue;
        const start = g.s.cash;
        g.marketOrder(c.id, 'buy', qty);
        g.marketOrder(c.id, 'sell', qty);
        expect(g.s.cash).toBeLessThan(start);
      }
    }
  });

  test('残高不足・不正な数量は拒否され、残高はマイナスにならない', () => {
    const g = mk();
    const c = listed(g)[0];
    expect(g.marketOrder(c.id, 'buy', 10_000_000).ok).toBe(false);
    expect(g.marketOrder(c.id, 'buy', -5).ok).toBe(false);
    expect(g.marketOrder(c.id, 'buy', 1.5).ok).toBe(false);
    expect(g.marketOrder(c.id, 'sell', 1).ok).toBe(false);
    expect(g.marketOrder(c.id, 'buy', 0).ok).toBe(false); // 0株は不可
    const max = g.maxBuyQty(c.id, g.s.cash);
    expect(g.marketOrder(c.id, 'buy', max).ok).toBe(true);
    expect(g.s.cash).toBeGreaterThanOrEqual(0);
    expect(g.casinoDebit(g.s.cash + 1)).toBe(false);
  });

  test('連打ガード：短時間の同一注文は1回だけ処理される', () => {
    const g = mk();
    g.guardMs = 250;
    const c = listed(g)[0];
    const r1 = g.marketOrder(c.id, 'buy', 100);
    const r2 = g.marketOrder(c.id, 'buy', 100);
    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(false);
    expect(g.s.holdings[c.id].shares).toBe(100);
  });

  test('指値買いは条件到達で約定し、拘束資金は差額が返る', () => {
    const g = mk(11);
    g.s.cash = 1e7;
    const c = listed(g).find((x) => x.risk >= 4)!;
    const { ask } = bidAsk(c, g.s.economy);
    const limit = ask * 0.97;
    const res = g.placeOrder(c.id, 'buy', 'limit', 100, limit);
    expect(res.ok).toBe(true);
    const total0 = g.s.cash + g.s.reservedCash;
    expect(g.s.reservedCash).toBeGreaterThan(0);
    let filled = false;
    for (let i = 0; i < 4000 && !filled; i++) { g.step(); filled = g.s.orders.length === 0; }
    expect(filled).toBe(true);
    const t = g.s.trades.find((x) => x.orderType === 'limit')!;
    expect(t.price).toBeLessThanOrEqual(limit + 1e-9);
    expect(g.s.reservedCash).toBeCloseTo(0, 6);
    expect(g.s.holdings[c.id].shares).toBe(100);
    expect(g.s.cash).toBeLessThan(total0);
  });

  test('逆指値売りは下落で発動、注文取消で拘束が解除される', () => {
    const g = mk(5);
    g.s.cash = 1e7;
    const c = listed(g).find((x) => x.risk >= 4)!;
    g.marketOrder(c.id, 'buy', 100);
    const { bid } = bidAsk(c, g.s.economy);
    expect(g.placeOrder(c.id, 'sell', 'stop', 100, bid * 0.97).ok).toBe(true);
    expect(g.availableShares(c.id)).toBe(0);
    expect(g.marketOrder(c.id, 'sell', 100).ok).toBe(false); // 予約中は売れない
    const o = g.s.orders[0];
    g.cancelOrder(o.id);
    expect(g.availableShares(c.id)).toBe(100);
    g.placeOrder(c.id, 'sell', 'stop', 100, bid * 0.97);
    let fired = false;
    for (let i = 0; i < 6000 && !fired; i++) { g.step(); fired = g.s.orders.length === 0; }
    expect(fired).toBe(true);
    expect(g.s.trades[0].orderType).toBe('stop');
  });

  test('配当金は権利落ち日の保有株数×発表済みの1株配当で、支払日に現金に加算される（v12.4）', () => {
    const g = mk(8);
    g.setTax(false);
    const c = listed(g).find((x) => (x.dv?.dps ?? 0) > 0 && !x.cty)!;
    g.marketOrder(c.id, 'buy', 200);
    let paid = 0;
    g.on((e) => { if (e.type === 'dividend') paid += e.amount; });
    const cash0 = g.s.cash;
    let ent: { amt: number; sh: number; per: number } | undefined;
    for (let i = 0; i < 8 * 240 && paid === 0; i++) { g.step(); ent ??= g.s.divEnt!.find((e) => e.cid === c.id); }
    expect(ent).toBeTruthy();
    expect(ent!.sh).toBe(200);
    expect(ent!.amt).toBe(Math.floor(200 * ent!.per));
    expect(paid).toBe(ent!.amt);
    expect(g.s.cash).toBeCloseTo(cash0 + paid, 6);
    expect(g.s.stats.dividends).toBe(paid);
  });

  test('総資産 = 現金 + 拘束資金 + 株式評価額（取引・カジノ混在でも保存）', () => {
    const g = mk(21);
    g.s.cash = 1e7;
    const cs = listed(g).slice(0, 6);
    for (const c of cs) g.marketOrder(c.id, 'buy', 100);
    expect(g.casinoDebit(5000)).toBe(true);
    g.casinoSettle('test', 5000, 10000, '');
    const val = cs.reduce((a, c) => a + g.s.holdings[c.id].shares * c.price, 0);
    expect(g.totalAssets()).toBeCloseTo(g.s.cash + g.s.reservedCash + val, 4);
    expect(g.s.stats.casinoNet).toBe(5000);
  });

  test('カジノ保留中にリロードすると払い戻しが確定する', () => {
    const g = mk();
    g.casinoDebit(1000);
    g.casinoPending('slot', 1000, 3000, '');
    const g2 = new Game(deserialize(serialize(g.s)));
    expect(g2.s.cash).toBeCloseTo(g.s.cash + 3000, 6);
    expect(g2.s.pendingCasino.length).toBe(0);
  });
});

describe('株価変動エンジン', () => {
  test('5年分（1200日）回しても株価は正で、極端な発散がない', () => {
    const g = mk(99);
    const states = new Set<string>();
    let newsCount = 0;
    for (let i = 0; i < 1200 * 8; i++) { g.step(); states.add(g.s.economy.state); }
    newsCount = g.s.news.length;
    for (const c of g.s.companies) {
      expect(c.price).toBeGreaterThan(0);
      expect(Number.isFinite(c.price)).toBe(true);
      if (c.status !== 'listed') continue;
      const first = c.candles[0].c;
      expect(c.price / first).toBeLessThan(60);
      expect(c.price / first).toBeGreaterThan(1 / 60);
    }
    expect(states.size).toBeGreaterThanOrEqual(4);
    expect(newsCount).toBeGreaterThan(50);
    const idx = g.s.indexHistory[g.s.indexHistory.length - 1].v;
    console.log('index after 5y', idx.toFixed(0), 'states', [...states].join(','), 'rate', g.s.economy.rate, 'infl', g.s.economy.inflation.toFixed(2));
    expect(idx).toBeGreaterThan(300);
    expect(idx).toBeLessThan(6000);
  }, 60000);

  test('低リスク株は高リスク株より値動きが小さい', () => {
    const g = mk(17);
    for (let i = 0; i < 300 * 8; i++) g.step();
    const vol = (cid: string) => {
      const c = g.s.companies.find((x) => x.id === cid)!;
      const cl = c.candles.slice(-250).map((x) => x.c);
      const r = cl.slice(1).map((v, i) => Math.log(v / cl[i]));
      const m = r.reduce((a, b) => a + b, 0) / r.length;
      return Math.sqrt(r.reduce((a, b) => a + (b - m) ** 2, 0) / r.length);
    };
    const low = g.s.companies.filter((c) => c.risk <= 1 && c.status === 'listed' && c.candles.length > 30).map((c) => vol(c.id)); // 新規上場したばかりの銘柄は除く
    const high = g.s.companies.filter((c) => c.risk >= 5 && c.status === 'listed' && c.candles.length > 30).map((c) => vol(c.id));
    const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
    console.log('daily vol low', avg(low).toFixed(4), 'high', avg(high).toFixed(4));
    expect(avg(high)).toBeGreaterThan(avg(low) * 2);
  });

  test('企業ごとに値動きが異なる（相関が1にならない）', () => {
    const g = mk(4);
    for (let i = 0; i < 100 * 8; i++) g.step();
    const a = g.s.companies[0].ticks.map((t) => t.p), b = g.s.companies[1].ticks.map((t) => t.p);
    const ra = a.slice(1).map((v, i) => Math.log(v / a[i])), rb = b.slice(1).map((v, i) => Math.log(v / b[i]));
    const m = (x: number[]) => x.reduce((p, q) => p + q, 0) / x.length;
    const ma = m(ra), mb = m(rb);
    let cov = 0, va = 0, vb = 0;
    for (let i = 0; i < ra.length; i++) { cov += (ra[i] - ma) * (rb[i] - mb); va += (ra[i] - ma) ** 2; vb += (rb[i] - mb) ** 2; }
    expect(Math.abs(cov / Math.sqrt(va * vb))).toBeLessThan(0.9);
  });

  test('大口注文ほど価格インパクトが大きい', () => {
    const g = mk();
    const c = listed(g)[10];
    const small = g.quote(c.id, 'buy', 1)!.impact;
    const big = g.quote(c.id, 'buy', 5000)!.impact;
    expect(big).toBeGreaterThan(small * 20);
  });

  test('同じシードなら同じ値動き（再現性）', () => {
    const a = mk(1234), b = mk(1234);
    for (let i = 0; i < 400; i++) { a.step(); b.step(); }
    expect(a.s.companies.map((c) => c.price)).toEqual(b.s.companies.map((c) => c.price));
  });

  test('ニュースが株価に反映される（pendingShockが価格に織り込まれる）', () => {
    const g = mk(77);
    const c = listed(g)[0];
    const p0 = c.price;
    c.pendingShock = 0.2;
    for (let i = 0; i < 10; i++) g.step();
    expect(c.price / p0).toBeGreaterThan(1.1);
  });
});

describe('セーブデータ', () => {
  test('シリアライズ→復元で状態が一致し、改ざんは検出される', () => {
    const g = mk(9);
    for (let i = 0; i < 100; i++) g.step();
    g.marketOrder(listed(g)[2].id, 'buy', 100);
    const text = serialize(g.s);
    const st = deserialize(text);
    expect(st.cash).toBeCloseTo(g.s.cash, 3);
    expect(st.tick).toBe(g.s.tick);
    expect(st.companies[2].price).toBeCloseTo(g.s.companies[2].price, 3);
    const tampered = text.replace(/"cash":([0-9.]+)/, '"cash":999999999');
    expect(() => deserialize(tampered)).toThrow();
    expect(() => deserialize('{broken')).toThrow();
  });
});
