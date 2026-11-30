// 長期シミュレーション：画面を描かずに世界経済エンジンだけを高速実行し、安定性を検証する。
// 結果は docs/sim/wx_long.json に保存（docs/ECONOMY_SIM_REPORT.md の材料）
import { describe, expect, test } from 'vitest';
import { writeFileSync, mkdirSync } from 'node:fs';
import { runEngine, type RunStats } from './wx_harness';

const plan: { years: number; seeds: number[]; full?: boolean }[] = [
  { years: 1 / 12, seeds: [1, 2, 3] },
  { years: 1, seeds: [1, 2, 3] },
  { years: 5, seeds: [1, 2, 3] },
  { years: 10, seeds: [4, 5, 6] },
  { years: 25, seeds: [7, 8, 9] },
  { years: 50, seeds: [10, 11] },
  { years: 100, seeds: [12, 13] },
  { years: 5, seeds: [21, 22], full: true },
];
const all: RunStats[] = [];

describe('長期シミュレーション', () => {
  for (const p of plan) for (const seed of p.seeds) {
    test(`${p.years < 1 ? '1か月' : p.years + '年'}・シード${seed}${p.full ? '（株価・店舗も含む）' : ''}`, () => {
      const { stats: st } = runEngine(seed, p.years, { full: p.full });
      (st as any).full = !!p.full;
      all.push(st);
      const cs = Object.values(st.countries);
      for (const c of cs) {
        for (const v of [c.g, c.inf, c.rate, c.fxCagr, c.stkCagr, c.hpiCagr, c.unemp, c.debt]) expect(Number.isFinite(v)).toBe(true);
        expect(c.inf).toBeGreaterThan(-3); expect(c.inf).toBeLessThan(15);
        expect(c.infMax).toBeLessThan(45);
        expect(c.rateMax).toBeLessThan(40);
        expect(c.debt).toBeLessThan(400);
      }
      if (p.years >= 1) {
        expect(st.world.g).toBeGreaterThan(0.3); expect(st.world.g).toBeLessThan(5.5);
        expect(st.world.inf).toBeLessThan(10);
      }
      if (p.years >= 10) {
        for (const c of cs) {
          expect(Math.abs(c.fxCagr)).toBeLessThan(8);           // 為替が一方向に無限に動かない
          expect(c.stkCagr).toBeGreaterThan(-8); expect(c.stkCagr).toBeLessThan(20); // 株価が永久に上がり続けない
          expect(c.hpiCagr).toBeLessThan(15);
        }
        const gs = cs.map((c) => c.g);
        const m = gs.reduce((a, b) => a + b, 0) / gs.length;
        expect(Math.sqrt(gs.reduce((a, b) => a + (b - m) ** 2, 0) / gs.length)).toBeGreaterThan(0.5); // 国ごとに成長率が違う
        expect(st.world.synch).toBeLessThan(0.55);              // 世界が同時に不況にならない
        for (const v of Object.values(st.inds)) expect(v.sizeShare).toBeLessThan(40); // 特定産業の独占なし
        for (const [k, v] of Object.entries(st.comms)) { if (k === 'gold' && !p.full) continue; /* 金は既存の金市場が動かす（高速版では止まっている） */ expect(v.max).toBeLessThan(5.01); expect(v.min).toBeGreaterThan(0.25); } // 生産コストに対する実質価格
      }
      if (p.years >= 25) {
        // どの産業も「急成長期」に居続けない
        for (const v of Object.values(st.inds)) expect((v.stages.surge ?? 0) / (p.years * 240)).toBeLessThan(0.4);
        expect((st.events.global_crisis ?? 0) / p.years * 100).toBeLessThan(10);
      }
    }, 300000);
  }
  test('結果の保存', () => {
    mkdirSync('docs/sim', { recursive: true });
    writeFileSync('docs/sim/wx_long.json', JSON.stringify(all.map((s) => ({ ...s, series: s.years >= 25 ? s.series : [] }))));
    expect(all.length).toBeGreaterThan(10);
  });
});
