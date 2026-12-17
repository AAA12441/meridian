// 国家運営モード：長期の分布の測定（NATION_PROBE=1 Y=100 SEEDS=1,2,3 npx vitest run tests/nation_probe.test.ts --silent=false）
import { test } from 'vitest';
declare const process: { env: Record<string, string | undefined> };
import { NationSim } from '../src/engine/nation/sim';
import { warStats } from '../src/engine/nation/ai';
import { alive } from '../src/engine/nation/core';
import { packNation } from '../src/engine/nation/store';

const on = !!process.env.NATION_PROBE;
test.skipIf(!on)('国家運営：長期の分布', { timeout: 3_600_000 }, () => {
  const Y = Number(process.env.Y ?? 100), seeds = (process.env.SEEDS ?? '1,2,3').split(',').map(Number);
  for (const seed of seeds) {
    const sim = NationSim.create({ seed, player: process.env.P ?? 'JP', diff: 'normal' });
    const t0 = performance.now();
    let stops = 0; const kinds: Record<string, number> = {};
    for (let m = 0; m < Y * 12; m++) {
      while (sim.s.pending.length) { const p = sim.s.pending[0]; kinds[p.kind] = (kinds[p.kind] ?? 0) + 1; stops++; sim.resolve(p.id, p.opts[0].k); }
      if (!sim.step()) break;
      if ((m + 1) % (12 * Math.max(1, Math.floor(Y / 5))) === 0) {
        const n = sim.me, s = sim.s;
        console.log(`seed${seed} y${(m + 1) / 12} wd=${s.wd.toFixed(0)} rg=${s.rg.map((x) => x.toFixed(0)).join('/')} gdp=${(n.gdp / n.priceLv / 1e12).toFixed(0)}兆 g=${(n.growth * 100).toFixed(1)} infl=${(n.infl * 100).toFixed(1)} un=${(n.unemp * 100).toFixed(1)} debt=${(n.debt / n.gdp * 100).toFixed(0)}% appr=${n.approval.toFixed(0)} happy=${n.happy.toFixed(0)} alive=${alive(s).length} wars=${JSON.stringify(warStats(s))}`);
      }
    }
    const s = sim.s;
    console.log(`seed${seed} ${((performance.now() - t0)).toFixed(0)}ms size=${(packNation(s).length / 1024).toFixed(0)}KB stops=${stops} ${JSON.stringify(kinds)} over=${JSON.stringify(s.over)}`);
    console.log(s.wars.map((w) => `${w.name}[${w.sides.map((x) => x.id + (x.side === 'atk' ? '+' : '-')).join(' ')}]:${w.start}-${w.end}(${w.endKind}) sc=${w.score.toFixed(0)} n=${w.sides.length}`).join('\n'));
    const kc: Record<string, number> = {}; for (const h of s.hist) kc[h.kind] = (kc[h.kind] ?? 0) + 1; console.log(JSON.stringify(kc)); console.log(s.hist.filter((h) => /ai|dip|nation/.test(h.kind)).slice(-25).map((h) => `${h.m}:${h.t}`).join('\n'));
    console.log(Object.entries(s.bi).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k}=${v.toFixed(0)}`).join(' '));
    console.log('dead: ' + s.nations.filter((n) => !n.alive).map((n) => n.name).join(' '));
    console.log(alive(s).sort((p, q) => q.gdp - p.gdp).slice(0, 12).map((n) => `${n.id} g=${(n.growth * 100).toFixed(1)} d=${(n.debt / n.gdp * 100).toFixed(0)} a=${n.approval.toFixed(0)} pc=${(n.gdp / n.priceLv / n.pop / 1e4).toFixed(0)}`).join(' | '));
  }
});
