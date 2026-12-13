import { describe, it } from 'vitest';
import { probe, BUCKET_NAME } from './vc_probe';
describe.skipIf(!(globalThis as any).process.env.VC_PROBE)('ベンチャーの分布（測定）', () => {
  it('測定', () => {
    const M = Number((globalThis as any).process.env.M ?? 600);
    for (const seed of ((globalThis as any).process.env.SEEDS ?? '1').split(',').map(Number)) {
      const t0 = performance.now();
      const { out } = probe(seed, M);
      console.log(`seed ${seed} n=${out.n} ${Math.round(performance.now() - t0)}ms`);
      console.log(BUCKET_NAME.map((x, i) => `${x} ${out.bucket[i]}%`).join(' / '));
      console.log(`平均 ${out.mean.toFixed(2)}倍 中央 ${out.median.toFixed(2)} 期間 ${out.years.toFixed(1)}年 年率 ${(out.irr * 100).toFixed(1)}% 最大 ${out.maxMult.toFixed(0)}倍`);
      console.log(`上場 ${out.ipo} 買収 ${out.acq} 破綻 ${out.dead} 清算 ${out.liq} ユニコーン ${out.unicorn} 継続中 ${out.alive}`);
      console.log(out.byStage.map((b) => `段階${b.st}: n=${b.n} 平均${b.mean.toFixed(2)} 損${(b.lose * 100).toFixed(0)}% 全損${(b.zero * 100).toFixed(0)}% 10倍+${(b.big10 * 100).toFixed(1)}%`).join('\n'));
    }
  });
});
