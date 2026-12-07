import { expect, test } from 'vitest';
import { Game, newState } from '../src/engine/game';
import { compress, decompress, deserialize, serialize } from '../src/engine/save';
import { testFlags } from '../src/engine/features';
// v20.2：このファイルにはコンビニ経営（画面からは外した）の店舗を使う試験があるため、エンジンを有効にして動かす
testFlags.conv = true;

test('圧縮セーブは元に戻り、サイズが大幅に小さい', () => {
  const g = new Game(newState('normal', 3));
  g.s.cash = 5e7;
  g.conv.openStore('standard', 'residential', { initialStock: true, hireStaff: true, manager: true });
  for (let i = 0; i < 200; i++) g.step();
  const text = serialize(g.s);
  const packed = compress(text);
  expect(decompress(packed)).toBe(text);
  expect(packed.length).toBeLessThan(text.length / 2);
  const st = deserialize(decompress(packed));
  expect(st.cash).toBeCloseTo(g.s.cash, 3);
  expect(st.conv.stores[0].staff.some((x) => x.role === 'manager')).toBe(true);
  console.log('save size', (text.length / 1e6).toFixed(2), 'MB → compressed', (packed.length / 1e3).toFixed(0), 'KB');
});

test('旧形式（非圧縮）のセーブもそのまま読める', () => {
  const g = new Game(newState('normal', 4));
  const text = serialize(g.s);
  expect(decompress(text)).toBe(text);
});

test('チャート（日足・ティック）は列形式で保存され、読み込むと元に戻る', () => {
  const g = new Game(newState('normal', 5));
  for (let i = 0; i < 8 * 30; i++) g.step();
  const text = serialize(g.s);
  expect(text.includes('"$col"')).toBe(true);
  const st = deserialize(text);
  for (const [i, c] of g.s.companies.entries()) {
    const d = st.companies[i];
    expect(d.candles.length).toBe(c.candles.length);
    // v25：保有していない海外銘柄の時間足は保存しない。国内の未保有銘柄は直近80ティック（10日分）だけ
    const keepT = c.cty && c.cty !== 'mizuho' ? [] : c.ticks.slice(-80);
    expect(d.ticks.length).toBe(keepT.length);
    expect(d.candles.map((x) => x.t)).toEqual(c.candles.map((x) => x.t));
    expect(d.ticks.map((x) => x.t)).toEqual(keepT.map((x) => x.t));
    const a = c.candles[c.candles.length - 1], b = d.candles[d.candles.length - 1];
    expect(b.c).toBeCloseTo(a.c, 3); expect(b.v).toBe(Math.round(a.v * 1e4) / 1e4);
    expect(Object.keys(b).sort()).toEqual(Object.keys(a).sort());
  }
  // 読み込んだデータで続きを遊べる
  const g2 = new Game(st);
  for (let i = 0; i < 16; i++) g2.step();
  expect(g2.s.companies.every((c) => Number.isFinite(c.price))).toBe(true);
});
