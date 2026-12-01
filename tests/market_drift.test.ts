import { test } from 'vitest';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { isHome, marketCap } from '../src/engine/market';
const ENV: Record<string, string | undefined> = (globalThis as any).process?.env ?? {};
// 株価の長期の伸び（株式分割の影響を除くため時価総額の変化で計測・配当は含まない）
// 実行：MARKET_LONG=1 Y=20 SEEDS=1,2,3,4 npx vitest run tests/market_drift.test.ts
test.skipIf(!ENV.MARKET_LONG)('国内株・海外株・巨大テックの長期リターン', () => {
  const Y = Number(ENV.Y ?? 20);
  for (const seed of (ENV.SEEDS ?? '1,2,3,4').split(',').map(Number)) {
    const g = new Game(newState('normal', seed), new SeededRng(seed)); g.guardMs = 0;
    let cH = 1, cF = 1, cA = 1; let prev = new Map<string, number>();
    const snap = () => { const m = new Map<string, number>(); for (const c of g.s.companies) if (c.status !== 'delisted') m.set(c.id, marketCap(c)); return m; };
    prev = snap(); const cpi0 = g.wx.country('mizuho').cpi; const out: string[] = []; let peak = 1, dd = 0;
    const big = new Set(['OMSF', 'QNVA', 'SVCM', 'SCLS', 'AURD', 'NRFG']);
    for (let d = 1; d <= 240 * Y; d++) {
      for (let t = 0; t < 8; t++) g.step();
      const cur = snap(); let a = 0, b = 0, fa = 0, fb = 0, ga = 0, gb = 0;
      for (const c of g.s.companies) {
        const p = prev.get(c.id), q = cur.get(c.id); if (!p || !q) continue;
        if (isHome(c)) { a += p; b += q; } else { fa += p; fb += q; if (big.has(c.ticker)) { ga += p; gb += q; } }
      }
      cH *= a ? b / a : 1; cF *= fa ? fb / fa : 1; cA *= ga ? gb / ga : 1; prev = cur;
      peak = Math.max(peak, cF); dd = Math.min(dd, cF / peak - 1);
      if (d % 240 === 0 && [5, 10, 20, 30].includes(d / 240)) {
        const y = d / 240, an = (x: number) => ((x ** (1 / y) - 1) * 100).toFixed(1) + '%';
        out.push(`${y}年 国内${an(cH)} 海外${an(cF)} 巨大テック6社${an(cA)} 物価${an(g.wx.country('mizuho').cpi / cpi0)}`);
      }
    }
    console.log(`seed${seed} 海外最大下落${(dd * 100).toFixed(0)}% | ` + out.join(' | '));
  }
}, 7200_000);
