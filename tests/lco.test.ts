// v20：標準銘柄（約570社）の定義・日々の動き・格上げ・セーブの移行
import { describe, expect, test } from 'vitest';
import { Game, newState, SAVE_VERSION } from '../src/engine/game';
import { checksum, deserialize, serialize } from '../src/engine/save';
import { ARCH_NAME, INITIAL_COUNT, lcoDef, SUBINDS } from '../src/engine/lco/catalog';
import { lcoFin } from '../src/engine/lco/sim';
import { WORLD } from '../src/engine/wx/world/registry';
import { TICKS_PER_DAY } from '../src/engine/data';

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
    const a = new Game(newState('normal', 5)), b = new Game(newState('normal', 5));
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
    const c = g.promoteLco(x.i)!;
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
