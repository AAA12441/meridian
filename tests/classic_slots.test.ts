// v22：クラシックスロット（3リール×3段・5ライン・3機種）
import { expect, test } from 'vitest';
import { CLASSICS, CLASSIC_MAP, CLINES, computeClassic, cstrips, cwindow, evalCLine, simulateClassic, spinClassic } from '../src/casino/classic';
import { SeededRng } from '../src/engine/rng';

test('厳密なRTPは94〜97.5%（プログレッシブなし）、機種ごとにボラティリティが違う', () => {
  const st = Object.fromEntries(CLASSICS.map((m) => [m.id, computeClassic(m)]));
  for (const m of CLASSICS) {
    console.log(m.id, (st[m.id].rtp * 100).toFixed(3), 'hit', (st[m.id].hit * 100).toFixed(1), 'sd', st[m.id].sd.toFixed(2));
    expect(st[m.id].rtp).toBeGreaterThan(0.94);
    expect(st[m.id].rtp).toBeLessThan(0.975);
  }
  // フルーツ＝低（よく当たる・ばらつき小）、ゴールド＝高（当たりにくい・ばらつき大）
  expect(st.fruit.hit).toBeGreaterThan(st.classic7.hit);
  expect(st.classic7.hit).toBeGreaterThan(st.goldrush.hit);
  expect(st.goldrush.sd).toBeGreaterThan(st.classic7.sd * 2);
  expect(st.classic7.sd).toBeGreaterThan(st.fruit.sd);
});

test('シミュレーションの還元率が厳密値と一致する（標準誤差の4倍以内）', () => {
  for (const m of CLASSICS) {
    const s = computeClassic(m);
    const n = m.id === 'goldrush' ? 1_200_000 : 400_000;
    const sim = simulateClassic(m, n, 77);
    const se = s.sd / Math.sqrt(n);
    console.log(m.id, 'sim', (sim * 100).toFixed(3), 'exact', (s.rtp * 100).toFixed(3), 'se', (se * 100).toFixed(3));
    expect(Math.abs(sim - s.rtp)).toBeLessThan(4 * se);
  }
}, 60_000);

test('結果の表示はリールの停止位置から作る。配当はライン賭け金に比例する', () => {
  const m = CLASSIC_MAP.classic7;
  const r1 = spinClassic(m, 10, new SeededRng(5)), r2 = spinClassic(m, 100, new SeededRng(5));
  expect(r1.stops).toEqual(r2.stops);
  expect(r2.payout).toBe(r1.payout * 10);
  expect(r1.totalBet).toBe(10 * CLINES.length);
  r1.grid.forEach((col, i) => expect(col).toEqual(cwindow(cstrips(m)[i], r1.stops[i])));
  // 当選ラインの合計＝払い戻し
  expect(r1.wins.reduce((a, w) => a + w.amount, 0)).toBe(r1.payout);
});

test('役の判定：チェリーは左から、BARの組み合わせ、ワイルドは代わりになった枚数だけ2倍、ワイルド3つは専用の役', () => {
  const c = CLASSIC_MAP.classic7, g = CLASSIC_MAP.goldrush;
  expect(evalCLine(c, ['CH', 'X', 'X']).mult).toBe(4);
  expect(evalCLine(c, ['X', 'CH', 'CH']).mult).toBe(0);
  expect(evalCLine(c, ['B1', 'B3', 'B2']).mult).toBe(15);
  expect(evalCLine(c, ['S7', 'S7', 'S7']).mult).toBe(500);
  expect(evalCLine(g, ['DI', 'W', 'DI']).mult).toBe(750 * 2);
  expect(evalCLine(g, ['DI', 'W', 'W']).mult).toBe(750 * 4);
  expect(evalCLine(g, ['W', 'W', 'W']).mult).toBe(3000);
  expect(evalCLine(g, ['X', 'W', 'W']).mult).toBe(0);
});
