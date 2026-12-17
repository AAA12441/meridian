// 武力紛争の進み方の分布（v35）：変更前（v32〜v34 の判定）と変更後を同じ条件で比べる。
// CONFLICT_PROBE=1 N=300 npx vitest run tests/conflict_probe.test.ts --silent=false → docs/sim/conflict_probe.json
import { it } from 'vitest';
import { runConflict, runConflictOld } from './conflict_harness';

const env = (globalThis as any).process?.env ?? {};
const q = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const pct = (xs: boolean[]) => Math.round(xs.filter(Boolean).length / Math.max(1, xs.length) * 1000) / 10;

it.skipIf(!env.CONFLICT_PROBE)('分布（変更前と変更後）', async () => {
  const N = Number(env.N ?? 300);
  const out: Record<string, unknown> = { n: N, note: '1件の国際の武力紛争をほかの出来事なしで最後まで進めた結果（tests/conflict_harness.ts）。日数は武力紛争の開始から終結まで。' };
  for (const lv of [3, 4, 5, 6] as const) {
    const R = [], O = [];
    for (let s = 1; s <= N; s++) { R.push(runConflict(s, lv)); O.push(runConflictOld(s, lv)); }
    const ceased = R.filter((x) => x.cease > 0);
    const outs: Record<string, number> = {};
    for (const x of R) outs[x.out] = (outs[x.out] ?? 0) + 1;
    out[`Lv${lv}`] = {
      after: {
        daysMedian: q(R.map((x) => x.days), 0.5), daysP90: q(R.map((x) => x.days), 0.9),
        protractPct: pct(R.map((x) => x.lg)), quagmirePct: pct(R.map((x) => x.mr)), ceasefirePct: pct(R.map((x) => x.cease > 0)),
        relapseAfterCeasefirePct: pct(ceased.map((x) => x.re > 0)), frozenPct: pct(R.map((x) => x.frozen)), unfinishedPct: pct(R.map((x) => x.out === 'open')),
        regimePct: pct(R.map((x) => x.regime)), deadMedian: Math.round(q(R.map((x) => x.dead), 0.5)), deadP90: Math.round(q(R.map((x) => x.dead), 0.9)),
        outputLossPctMedian: Math.round(q(R.map((x) => x.lossPct), 0.5) * 100) / 100, outcomes: outs,
      },
      before: {
        daysMedian: q(O.map((x) => x.days), 0.5), daysP90: q(O.map((x) => x.days), 0.9),
        protractPct: pct(O.map((x) => x.protract)), ceasefirePct: pct(O.map((x) => x.ceasefire)), unfinishedPct: pct(O.map((x) => x.open)),
      },
    };
    console.log(`Lv${lv}`, JSON.stringify(out[`Lv${lv}`]));
  }
  const fs = await import('node:fs');
  fs.writeFileSync(env.OUT ?? 'docs/sim/conflict_probe.json', JSON.stringify(out, null, 1) + '\n');
}, 1800000);
