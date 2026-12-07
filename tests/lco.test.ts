// v20：標準銘柄（約570社）の定義・日々の動き・格上げ・セーブの移行
import { describe, expect, test } from 'vitest';
import { SeededRng } from '../src/engine/rng';
import { Game, newState, SAVE_VERSION } from '../src/engine/game';
import { checksum, deserialize, serialize } from '../src/engine/save';
import { ARCH_NAME, INITIAL_COUNT, lcoDef, SUBINDS } from '../src/engine/lco/catalog';
import { lcoFin } from '../src/engine/lco/sim';
import { WORLD } from '../src/engine/wx/world/registry';
import { TICKS_PER_DAY } from '../src/engine/data';
import { marketIndex } from '../src/engine/market';

const run = (g: Game, days: number) => { for (let i = 0; i < days * TICKS_PER_DAY; i++) g.step(); };

describe('定義', () => {
  test('業種70以上・性格18種・銘柄約570社。ID・ティッカーは一意で既存と重ならない', () => {
    expect(SUBINDS.length).toBeGreaterThanOrEqual(70);
    expect(Object.keys(ARCH_NAME).length).toBe(18);
    expect(INITIAL_COUNT).toBeGreaterThanOrEqual(560);
    const g = new Game(newState('normal', 3));
    const ids = new Set(g.s.companies.map((c) => c.id)), tks = new Set(g.s.companies.map((c) => c.ticker));
    const defs = Array.from({ length: INITIAL_COUNT + 50 }, (_, i) => lcoDef(i));
    expect(new Set(defs.map((d) => d.id)).size).toBe(defs.length);
    expect(new Set(defs.map((d) => d.ticker)).size).toBe(defs.length);
    for (const d of defs) { expect(ids.has(d.id)).toBe(false); expect(tks.has(d.ticker)).toBe(false); }
    // 国は実在の国・地域（ISO）
    const isos = new Set(WORLD.map((c) => c.iso));
    for (const d of defs) expect(isos.has(d.iso)).toBe(true);
    // 同じ番号は必ず同じ会社
    expect(JSON.stringify(lcoDef(17))).toBe(JSON.stringify(lcoDef(17)));
    // 性格はすべて現れる
    expect(new Set(defs.map((d) => d.arch)).size).toBe(18);
  });
});

describe('日々の動き', () => {
  test('毎日すべての標準銘柄が動き、現金・保有は変わらない。同じシードなら同じ結果', () => {
    // カジノ・競馬・宝くじの乱数（既定は暗号論的乱数で毎回変わる）も固定して、同じシードで同じ結果になることを確かめる
    const a = new Game(newState('normal', 5), new SeededRng(5)), b = new Game(newState('normal', 5), new SeededRng(5));
    const cash = a.s.cash;
    run(a, 3);
    const p1 = new Map(a.s.lco!.c.map((x) => [x.i, x.p]));
    run(a, 1); run(b, 4);
    expect(a.s.lco!.c.length).toBeGreaterThanOrEqual(INITIAL_COUNT - 3);
    const moved = a.s.lco!.c.filter((x) => p1.has(x.i) && x.p !== p1.get(x.i)).length;
    expect(moved / a.s.lco!.c.length).toBeGreaterThan(0.95);
    expect(a.s.cash).toBe(cash);
    expect(JSON.stringify(a.s.lco)).toBe(JSON.stringify(b.s.lco));
  });

  test('財務：赤字ならPERは無効（null）。PER・PBR・利回りは有限', () => {
    const g = new Game(newState('normal', 8));
    run(g, 2);
    let loss = 0;
    for (const x of g.s.lco!.c) {
      const f = lcoFin(x);
      if (f.ni <= 0) { expect(f.per).toBeNull(); loss++; } else expect(Number.isFinite(f.per!)).toBe(true);
      expect(Number.isFinite(f.yld)).toBe(true);
      expect(f.cap).toBeGreaterThan(0);
    }
    expect(loss).toBeGreaterThan(5);
  });
});

describe('格上げとセーブ', () => {
  test('格上げした銘柄を買え、保存・読み込みで id・保有・チャートが残る', () => {
    const g = new Game(newState('normal', 9));
    g.s.cash = 1e8;
    run(g, 2);
    const x = g.s.lco!.c.find((y) => lcoDef(y.i).iso === 'JP')!;
    const idx0 = marketIndex(g.s);
    const c = g.promoteLco(x.i)!;
    expect(marketIndex(g.s)).toBeCloseTo(idx0, 6); // 格上げで指数は変わらない
    expect(c.id).toBe(`L${x.i}`);
    expect(c.candles.length).toBeGreaterThan(1);
    expect(g.s.lco!.c.some((y) => y.i === x.i)).toBe(false);
    const q = Math.max(100, g.maxBuyQty(c.id, 3e6));
    g.marketOrder(c.id, 'buy', q);
    expect(g.s.holdings[c.id]?.shares).toBeGreaterThan(0);
    run(g, 2);
    const g2 = new Game(deserialize(serialize(g.s)));
    expect(g2.s.version).toBe(SAVE_VERSION);
    expect(g2.s.holdings[c.id].shares).toBe(g.s.holdings[c.id].shares);
    const c2 = g2.s.companies.find((y) => y.id === c.id)!;
    expect(c2.lidx).toBe(x.i);
    expect(g2.s.lco!.promoted).toContain(x.i);
    // 同じ番号を2回格上げしない
    expect(g2.promoteLco(x.i)).toBe(c2);
    run(g2, 2);
    expect(Number.isFinite(c2.price) && c2.price > 0).toBe(true);
  });

  test('保有していない海外銘柄の当日のティックは保存しない（日足は残す）', () => {
    const g = new Game(newState('normal', 12));
    run(g, 1); for (let i = 0; i < 4; i++) g.step();
    const fr = g.s.companies.find((c) => c.cty && c.cty !== 'mizuho' && c.ticks.length > 2)!;
    const home = g.s.companies.find((c) => (!c.cty || c.cty === 'mizuho') && c.ticks.length > 2)!;
    const st = deserialize(serialize(g.s));
    const f2 = st.companies.find((c) => c.id === fr.id)!, h2 = st.companies.find((c) => c.id === home.id)!;
    expect(f2.ticks.length).toBe(0);
    expect(f2.candles.length).toBe(fr.candles.length);
    expect(h2.ticks.length).toBe(home.ticks.length);
  });

  test('v24 のセーブ（標準銘柄なし）は既存の値を変えずに読め、次の日から標準銘柄が加わる', () => {
    const g = new Game(newState('normal', 21));
    g.s.cash = 5e6;
    const home = g.s.companies.find((c) => !c.cty || c.cty === 'mizuho')!;
    g.marketOrder(home.id, 'buy', 100);
    run(g, 3);
    const d = deserialize(serialize(g.s)) as any;
    delete d.lco; d.version = 24;
    const raw = JSON.stringify(d);
    const text = JSON.stringify({ app: 'kabu-casino', version: 24, savedAt: Date.now(), checksum: checksum(raw), data: '@@' }).replace('"@@"', raw);
    const before = { ids: d.companies.map((c: any) => c.id), cash: d.cash, hold: JSON.stringify(d.holdings) };
    const g2 = new Game(deserialize(text));
    expect(g2.s.version).toBe(SAVE_VERSION);
    expect(g2.s.companies.slice(0, before.ids.length).map((c) => c.id)).toEqual(before.ids);
    expect(g2.s.cash).toBe(before.cash);
    expect(JSON.stringify(g2.s.holdings)).toBe(before.hold);
    run(g2, 2);
    expect(g2.s.lco!.c.length).toBeGreaterThanOrEqual(INITIAL_COUNT - 3);
  });
});

describe('国・業種・スタイル別ETF', () => {
  test('70本以上。既存のファンドと合わせて100本以上。組入に標準銘柄を含み、基準価額は組入銘柄から計算される', async () => {
    const { ETF_DEFS, etfNav } = await import('../src/engine/lco/etf');
    const { FUND_DEFS } = await import('../src/engine/funds/defs');
    expect(ETF_DEFS.length).toBeGreaterThanOrEqual(70);
    expect(ETF_DEFS.length + FUND_DEFS.length).toBeGreaterThanOrEqual(100);
    expect(new Set(ETF_DEFS.map((d) => d.ticker)).size).toBe(ETF_DEFS.length);
    const g = new Game(newState('normal', 31));
    run(g, 3);
    const B = g.s.etf!;
    expect(Object.keys(B.f).length).toBe(ETF_DEFS.length);
    const withL = ETF_DEFS.filter((d) => B.f[d.id].q.some(([id]) => id.startsWith('L'))).length;
    expect(withL).toBeGreaterThan(ETF_DEFS.length * 0.6);
    for (const d of ETF_DEFS) { const f = B.f[d.id]; expect(f.q.length).toBeGreaterThan(0); expect(Number.isFinite(etfNav(g.s, f))).toBe(true); }
    // 組入銘柄の株価を2倍にすると、その比率の分だけ基準価額が上がる
    const f = B.f[ETF_DEFS[0].id];
    const nav0 = etfNav(g.s, f);
    const [cid, q] = f.q[0];
    const x = g.s.lco!.c.find((y) => `L${y.i}` === cid), c = g.s.companies.find((y) => y.id === cid);
    const p0 = x ? x.p : c!.price;
    if (x) x.p *= 2; else c!.price *= 2;
    g.s.tick++; // 価格の読み直し
    expect(etfNav(g.s, f)).toBeCloseTo(nav0 + q * p0, 4);
  });

  test('購入で基準価額は変わらず、売却で資金は増えない。現金の動きは取引履歴と一致する', async () => {
    const { etfNav } = await import('../src/engine/lco/etf');
    const g = new Game(newState('normal', 33));
    g.s.cash = 1e7;
    run(g, 2);
    const id = 'sval';
    const f = g.s.etf!.f[id];
    const led0 = (g.s.ledger ?? []).reduce((a, l: any) => a + l.amount, 0), cash0 = g.s.cash;
    const nav0 = etfNav(g.s, f);
    const r = g.etfBuy(id, 1_000_000);
    expect(r.ok).toBe(true);
    expect(etfNav(g.s, f)).toBe(nav0);
    expect(g.totalAssets()).toBeCloseTo(cash0 + g.stockValue() + 0, -5); // 購入直後の資産はほぼ同じ
    const s = g.etfSell(id, f.u);
    expect(s.ok && s.amount).toBeLessThanOrEqual(1_000_000);
    const led1 = (g.s.ledger ?? []).reduce((a, l: any) => a + l.amount, 0);
    expect(g.s.cash - cash0).toBe(led1 - led0);
    expect(f.u).toBe(0);
    // 買えない額
    expect(g.etfBuy(id, 10).ok).toBe(false);
    expect(g.etfBuy(id, 1e12).ok).toBe(false);
  });
});

describe('株式分割', () => {
  test('標準銘柄・詳しい銘柄の分割でETFの基準価額は変わらない', async () => {
    const { etfNav } = await import('../src/engine/lco/etf');
    const { splitLco } = await import('../src/engine/lco/sim');
    const g = new Game(newState('normal', 41));
    run(g, 2);
    const B = g.s.etf!;
    const f = Object.values(B.f).find((v) => v.q.some(([id]) => id.startsWith('L')))!;
    const lid = f.q.find(([id]) => id.startsWith('L'))![0];
    const x = g.s.lco!.c.find((y) => `L${y.i}` === lid)!;
    const nav0 = etfNav(g.s, f), cap0 = x.p * x.sh;
    splitLco(g.s, x, 5); g.s.tick++;
    expect(etfNav(g.s, f)).toBeCloseTo(nav0, 0);
    expect(x.p * x.sh).toBeCloseTo(cap0, -Math.floor(Math.log10(cap0)) + 3);
    const f2 = Object.values(B.f).find((v) => v.q.some(([id]) => !id.startsWith('L')))!;
    const cid = f2.q.find(([id]) => !id.startsWith('L'))![0];
    const nav1 = etfNav(g.s, f2);
    g.splitStock(g.s.companies.find((c) => c.id === cid)!, 2); g.s.tick++;
    expect(etfNav(g.s, f2)).toBeCloseTo(nav1, 4);
  });
});
