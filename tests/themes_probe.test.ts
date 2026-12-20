// テーマの長期の分布（THEMES_PROBE=1 Y=5 SEEDS=1,2 npx vitest run tests/themes_probe.test.ts --silent=false）→ docs/sim/themes_probe.json
import { expect, test } from 'vitest';
import { writeFileSync } from 'node:fs';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { testFlags } from '../src/engine/features';
import { marketIndex } from '../src/engine/market';
import { THEME_MAP } from '../src/engine/themes/registry';

const on = !!(globalThis as any).process.env.THEMES_PROBE;
test.runIf(on)('長期の分布（テーマあり・なし）', () => {
  const Y = Number((globalThis as any).process.env.Y ?? 5), seeds = ((globalThis as any).process.env.SEEDS ?? '1,2').split(',').map(Number);
  const out: Record<string, unknown>[] = [];
  for (const seed of seeds) for (const off of [true, false]) {
    testFlags.themesOff = off;
    const g = new Game(newState('normal', seed), new SeededRng(seed + 1)); g.guardMs = 0;
    const t0 = Date.now();
    const yr: { g: number; i: number; idx: number }[] = [];
    for (let y = 0; y < Y; y++) {
      const i0 = marketIndex(g.s);
      for (let i = 0; i < 8 * 240; i++) g.step();
      const cs = g.wx.w.countries;
      yr.push({ g: cs.reduce((a, c) => a + c.growth, 0) / cs.length, i: cs.reduce((a, c) => a + c.infl, 0) / cs.length, idx: marketIndex(g.s) / i0 - 1 });
    }
    const st = g.s.th;
    const by: Record<string, number> = {};
    for (const [k, v] of Object.entries(st?.count ?? {})) by[THEME_MAP[k].ns] = (by[THEME_MAP[k].ns] ?? 0) + v;
    out.push({ seed, themes: !off, ms: Date.now() - t0, yr, stat: st?.stat, perNs: by, count: st?.count, distinct: Object.keys(st?.count ?? {}).length, listed: g.s.companies.filter((c) => c.status === 'listed').length });
  }
  testFlags.themesOff = false;
  writeFileSync('docs/sim/themes_probe.json', JSON.stringify(out, null, 1));
  console.log(JSON.stringify(out.map((o) => ({ seed: o.seed, th: o.themes, ms: o.ms, distinct: o.distinct, stat: o.stat, perNs: o.perNs, listed: o.listed })), null, 0));
  expect(out.length).toBe(seeds.length * 2);
}, 3_600_000);
