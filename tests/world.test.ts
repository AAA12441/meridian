import { expect, test } from 'vitest';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { FX_SENS, stepWorld, worldState } from '../src/engine/world';

const mk = (seed = 3) => { const g = new Game(newState('normal', seed), new SeededRng(1)); g.guardMs = 0; return g; };

test('国際ニュース：定期的に発生し、FOMC・雇用統計・為替が動く', () => {
  const g = mk();
  const fx0 = worldState(g.s).fx;
  for (let i = 0; i < 8 * 120; i++) g.step();
  const all = g.s.news.filter((n) => n.kind === 'world');
  console.log('world news', all.length, all.slice(0, 5).map((n) => n.title));
  expect(all.length).toBeGreaterThan(20);
  expect(all.some((n) => n.title.startsWith('FOMC'))).toBe(true);
  expect(all.some((n) => n.title.startsWith('米国雇用統計'))).toBe(true);
  const w = worldState(g.s);
  expect(w.fx).not.toBe(fx0);
  expect(w.fx).toBeGreaterThan(100);
  expect(w.fx).toBeLessThan(200);
  for (const c of g.s.companies) expect(Number.isFinite(c.price)).toBe(true);
});

test('円安は輸出株にプラス、輸入・内需株にマイナスの影響', () => {
  const g = mk(5);
  const w = worldState(g.s);
  for (const c of g.s.companies) c.pendingShock = 0;
  // 為替だけを大きく動かす
  const hooks = { onFx: () => {}, onGold: () => {}, onYield: () => {} };
  const before = new Map(g.s.companies.map((c) => [c.id, c.pendingShock]));
  w.fx = 150; w.usRate = 30; // 金利差で強い円安ドリフト
  stepWorld(g.s, { next: () => 0.99 } as any, 1, hooks);
  const semi = g.s.companies.filter((c) => c.sector === 'semi');
  const energy = g.s.companies.filter((c) => c.sector === 'energy');
  expect(w.fx).toBeGreaterThan(150);
  expect(semi.every((c) => c.pendingShock > (before.get(c.id) ?? 0))).toBe(true);
  expect(energy.every((c) => c.pendingShock < (before.get(c.id) ?? 0))).toBe(true);
  expect(FX_SENS.semi).toBeGreaterThan(0);
});
