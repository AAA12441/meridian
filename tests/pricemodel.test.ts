// v19：株価モデルの部品が現実の統計に合っていることの検査
import { describe, expect, test } from 'vitest';
import { SeededRng, gauss } from '../src/engine/rng';
import { dayDraws, earningsReaction, earningsSpread, EARN, marketDraw, marketShock, nextVarianceRatio, sizeVol, sectorRel } from '../src/engine/pricemodel';
import { DAILY, EVENT_REACTION, SOURCES, INDEX_STATS, INDUSTRY_STATS } from '../src/engine/market_stats';
import type { Company } from '../src/engine/types';
import { Game, newState } from '../src/engine/game';
import { checksum, deserialize, serialize } from '../src/engine/save';

describe('市場の1日の衝撃', () => {
  test('平均0・分散1、上がる日が下がる日より少し多く、下げの日のほうが大きい（負のゆがみ）', () => {
    const r = new SeededRng(11); const N = 200000;
    let s = 0, s2 = 0, up = 0, su = 0, sd = 0, nd = 0;
    for (let i = 0; i < N; i++) { const z = marketShock(r); s += z; s2 += z * z; if (z > 0) { up++; su += z; } else { nd++; sd += z; } }
    const mean = s / N, v = s2 / N - mean * mean;
    expect(Math.abs(mean)).toBeLessThan(0.02);
    expect(v).toBeGreaterThan(0.95); expect(v).toBeLessThan(1.05);
    expect(up / N).toBeGreaterThan(0.51); expect(up / N).toBeLessThan(0.54);
    // 上昇日の平均の大きさ ÷ 下落日の平均の大きさ（S&P500：0.745/0.789＝0.94）
    const ratio = (su / up) / (-sd / nd);
    expect(ratio).toBeGreaterThan(0.85); expect(ratio).toBeLessThan(1.0);
  });
  test('同じ（シード, 日）なら同じ衝撃。あとから上場した企業を足しても既存の値は変わらない', () => {
    const cs = [{ id: 'a' }, { id: 'b' }] as Company[];
    const a = dayDraws(5, 100, cs, ['ai', 'food']);
    const m = a.mkt, ia = a.idio.get('a');
    const b = dayDraws(5, 100, [...cs, { id: 'c' } as Company], ['ai', 'food']);
    expect(b.mkt).toBe(m); expect(b.idio.get('a')).toBe(ia); expect(b.idio.has('c')).toBe(true);
    dayDraws(5, 101, cs, ['ai']);
    expect(dayDraws(5, 100, cs, ['ai', 'food']).idio.get('a')).toBe(ia);
    expect(marketDraw(5, 100)).toBe(m);
  });
  test('変動率の集中：長く続けると平均はほぼ1、荒れた日のあとは大きくなる', () => {
    const r = new SeededRng(3); let v = 1, s = 0; const N = 100000;
    for (let i = 0; i < N; i++) { v = nextVarianceRatio(v, marketShock(r)); s += v; }
    expect(s / N).toBeGreaterThan(0.85); expect(s / N).toBeLessThan(1.2);
    expect(nextVarianceRatio(1, -4)).toBeGreaterThan(nextVarianceRatio(1, 4)); // 下げのほうが効く
    expect(nextVarianceRatio(1, 0)).toBeLessThan(1);
  });
});

describe('規模・業界', () => {
  test('時価総額が小さいほど変動率が大きい（Damodaran の10分位：24%→57%）', () => {
    const caps = [1e14, 1e13, 3e12, 1e12, 3e11, 1e11, 3e10, 1e10, 1e9];
    const v = caps.map(sizeVol);
    for (let i = 1; i < v.length; i++) expect(v[i]).toBeGreaterThanOrEqual(v[i - 1]);
    expect(v[0]).toBeCloseTo(0.2412, 3); expect(v[v.length - 1]).toBeCloseTo(0.5737, 3);
  });
  test('業界の変動率の差：公共インフラ＜銀行＜半導体＜鉱業', () => {
    expect(sectorRel('infra')).toBeLessThan(sectorRel('finance'));
    expect(sectorRel('finance')).toBeLessThan(sectorRel('semi'));
    expect(sectorRel('semi')).toBeLessThan(sectorRel('materials'));
  });
});

describe('決算', () => {
  test('予想を上回る企業 約75%、上回り平均 約+1%、下回り平均 約-2.6%、上回っても下がる企業が3〜5割', () => {
    const r = new SeededRng(9); const N = 60000;
    let nb = 0, sb = 0, nm = 0, sm = 0, bd = 0;
    for (let i = 0; i < N; i++) {
      const risk = 1 + Math.floor(r.next() * 5); const se = earningsSpread(risk);
      const est = 1 - EARN.lowball * se + gauss(r) * 0.03;
      const actual = 1 + gauss(r) * se;
      const sur = Math.max(-1, Math.min(1, (actual - est) / Math.max(Math.abs(est), 0.5)));
      const react = earningsReaction(sur, risk, 0, gauss(r));
      if (sur > 0.02) { nb++; sb += react; if (react < 0) bd++; } else if (sur < -0.02) { nm++; sm += react; }
    }
    expect(nb / N).toBeGreaterThan(0.68); expect(nb / N).toBeLessThan(0.80);
    expect(sb / nb).toBeGreaterThan(0.006); expect(sb / nb).toBeLessThan(0.015);
    expect(sm / nm).toBeGreaterThan(-0.035); expect(sm / nm).toBeLessThan(-0.018);
    expect(bd / nb).toBeGreaterThan(0.28); expect(bd / nb).toBeLessThan(0.5);
    expect(EVENT_REACTION.earningsBeatShare).toBe(0.75);
  });
  test('直前に大きく上がっていた銘柄は、好決算でも反応が小さい（織り込み済み）', () => {
    expect(earningsReaction(0.2, 3, 0.2, 0)).toBeLessThan(earningsReaction(0.2, 3, 0, 0));
    expect(earningsReaction(-0.2, 3, 0.2, 0)).toBeLessThan(earningsReaction(-0.2, 3, 0, 0));
  });
});

describe('統計表', () => {
  test('どの値にも出典がある', () => {
    const ids = new Set(SOURCES.map((s) => s.id));
    for (const s of Object.values(INDEX_STATS)) for (const id of s.src) expect(ids.has(id)).toBe(true);
    for (const id of DAILY.src) expect(ids.has(id)).toBe(true);
    for (const id of EVENT_REACTION.src) expect(ids.has(id)).toBe(true);
    expect(Object.keys(INDUSTRY_STATS).length).toBeGreaterThanOrEqual(20);
    // 区分の推定値は合計が1になる
    expect(DAILY.bucketsIndexEst.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 1);
    expect(DAILY.bucketsStockEst.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 1);
  });
});

describe('セーブ・時間', () => {
  test('旧セーブ（v23・変動率の集中の記録なし）を読み込んでも、株価・保有は変わらず、動かすと記録が始まる', () => {
    const g0 = new Game(newState('normal', 31), new SeededRng(1));
    for (let i = 0; i < 8 * 5; i++) g0.step();
    const d = deserialize(serialize(g0.s)) as any;
    delete d.economy.vh; delete d.economy.vhDay; d.version = 23;
    const raw = JSON.stringify(d);
    const text = JSON.stringify({ app: 'kabu-casino', version: 23, savedAt: Date.now(), checksum: checksum(raw), data: '@@' }).replace('"@@"', raw);
    const st = deserialize(text);
    const prices = st.companies.map((c) => c.price);
    const g = new Game(st, new SeededRng(2));
    expect(g.s.companies.map((c) => c.price)).toEqual(prices);
    for (let i = 0; i < 8 * 2; i++) g.step();
    expect(g.s.economy.vh).toBeGreaterThan(0);
    expect(g.s.economy.vhDay).toBeGreaterThanOrEqual(Math.floor(g.s.tick / 8) - 1);
  });
  test('判断待ちで止まっている間は株価が動かない', () => {
    const g = new Game(newState('normal', 32), new SeededRng(3));
    for (let i = 0; i < 8 * 3; i++) g.step();
    const p = g.s.companies.map((c) => c.price);
    g.pausePolicy = () => true; (g as any).decisions = () => [{ key: 'x' }];
    for (let i = 0; i < 40; i++) g.step();
    expect(g.s.companies.map((c) => c.price)).toEqual(p);
  });
  test('1日の衝撃は1日1回だけ：同じ日のうちに何度読み直しても同じ値', () => {
    const cs = [{ id: 'q' }] as Company[];
    const a = dayDraws(9, 7, cs, ['ai']).idio.get('q');
    for (let i = 0; i < 5; i++) expect(dayDraws(9, 7, cs, ['ai']).idio.get('q')).toBe(a);
  });
});
