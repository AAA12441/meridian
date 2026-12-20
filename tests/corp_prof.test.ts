import { test } from 'vitest';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
// 処理時間の内訳（手動）：CORP_PROF=1 Y=8 npx vitest run tests/corp_prof.test.ts --silent=false
test.skipIf((globalThis as any).process?.env?.CORP_PROF !== '1')('prof', () => {
  const g = new Game(newState('normal', 7), new SeededRng(8)); g.guardMs = 0;
  const Y = Number((globalThis as any).process?.env?.Y ?? 8);
  for (let y = 0; y < Y; y++) {
    g.corp!.prof = {}; const P0 = { sns: 0 };
    const t0 = performance.now();
    const sns = g.sns!; const orig = sns.stepDay.bind(sns); sns.stepDay = (d: number) => { const a = performance.now(); orig(d); P0.sns += performance.now() - a; };
    for (let i = 0; i < 8 * 240; i++) g.step();
    const tot = performance.now() - t0;
    console.log('year', y + 1, 'total', (tot / 240).toFixed(1), 'ms/day', Object.entries({ ...g.corp!.prof, ...P0 }).map(([k, v]) => `${k}:${(v / 240).toFixed(2)}`).join(' '), 'ents', g.s.corp!.ents.filter((e) => e.st === 'active').length, 'con', g.s.corp!.con.length, 'prods', g.s.corp!.prods.length);
  }
}, 1200_000);
