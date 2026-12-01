import { describe, expect, test } from 'vitest';
import { Game, newState, SAVE_VERSION } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { checksum, deserialize, serialize } from '../src/engine/save';

const mk = (seed: number) => new Game(newState(), new SeededRng(seed));
const days = (g: Game, n: number) => { for (let i = 0; i < n * 8; i++) g.step(); };

describe('資産の内訳（ダッシュボードの分類別グラフ）', () => {
  test('1日1点記録され、分類の合計−負債が純資産と一致する', () => {
    const g = mk(5);
    const n0 = g.s.assetMix!.length;
    days(g, 6);
    expect(g.s.assetMix!.length).toBe(n0 + 6);
    const p = g.s.assetMix![g.s.assetMix!.length - 1];
    const net = p.c + p.s + p.f + p.b + p.k + p.e + p.o - p.d;
    const hist = g.s.assetHistory[g.s.assetHistory.length - 1];
    expect(Math.abs(net - hist.v)).toBeLessThanOrEqual(Math.max(10, Math.abs(hist.v) * 0.001));
    const ts = g.s.assetMix!.map((x) => x.t);
    expect(new Set(ts).size).toBe(ts.length);
  });
  test(`v10（内訳追加前）のセーブには assetMix だけが追加される（SAVE_VERSION ${SAVE_VERSION}）`, () => {
    const g = mk(7);
    days(g, 3);
    const d = JSON.parse(serialize(g.s).match(/"data":(.*)}$/s)![1]);
    delete d.assetMix;
    d.version = 10;
    const before = { cash: d.cash, ids: d.companies.map((x: any) => x.id), hist: d.assetHistory.length };
    const raw = JSON.stringify(d);
    const text = JSON.stringify({ app: 'kabu-casino', version: 10, savedAt: Date.now(), checksum: checksum(raw), data: '@@' }).replace('"@@"', raw);
    const g2 = new Game(deserialize(text));
    expect(g2.s.version).toBe(SAVE_VERSION);
    expect(g2.s.cash).toBe(before.cash);
    expect(g2.s.companies.map((x) => x.id)).toEqual(before.ids);
    expect(g2.s.assetHistory.length).toBe(before.hist);
    expect(g2.s.assetMix).toEqual([]);
    days(g2, 2);
    expect(g2.s.assetMix!.length).toBe(2);
  });
});
