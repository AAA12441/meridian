// v20：標準銘柄とETFの長期検証（1・5・10・30・50年）。LCO_LONG=1 のときだけ実行（約6分）→ docs/sim/lco_long.json
import { expect, test } from 'vitest';
import { writeFileSync, mkdirSync } from 'node:fs';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { TICKS_PER_DAY } from '../src/engine/data';
import { lcoFin } from '../src/engine/lco/sim';
import { ETF_DEFS, etfNav } from '../src/engine/lco/etf';
import { compress, serialize } from '../src/engine/save';
import { marketIndex } from '../src/engine/market';

const LONG = !!(globalThis as any).process?.env?.LCO_LONG;
const med = (a: number[]) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : NaN; };

test.skipIf(!LONG)('標準銘柄・ETFの長期（50年）', () => {
  const g = new Game(newState('normal', 1), new SeededRng(1));
  g.guardMs = 0; g.decisionsOn = false;
  const marks = [1, 5, 10, 30, 50];
  const out: any[] = [];
  let t0 = performance.now(), d0 = 0;
  const idx0 = marketIndex(g.s), gac0 = g.funds.navNow('gac') || 10_000;
  for (let y = 1; y <= 50; y++) {
    for (let k = 0; k < 240 * TICKS_PER_DAY; k++) g.step();
    if (!marks.includes(y)) continue;
    const B = g.s.lco!;
    const fs = B.c.map((x) => lcoFin(x));
    const navs = ETF_DEFS.map((d) => etfNav(g.s, g.s.etf!.f[d.id]));
    const raw = serialize(g.s);
    const r = {
      year: y, listed: B.c.length, promoted: B.promoted.length, delisted: B.log.length, nextIdx: B.next,
      perMed: +med(fs.filter((f) => f.per !== null).map((f) => f.per!)).toFixed(1),
      lossShare: +(fs.filter((f) => f.ni <= 0).length / fs.length).toFixed(3),
      yldMed: +med(fs.filter((f) => f.yld > 0).map((f) => f.yld * 100)).toFixed(2),
      payShare: +(fs.filter((f) => f.yld > 0).length / fs.length).toFixed(3),
      distressed: B.c.filter((x) => x.st).length,
      capTop: +(Math.max(...fs.map((f) => f.cap)) / 1e12).toFixed(1),
      idxMult: +(marketIndex(g.s) / idx0).toFixed(2), gacMult: +(g.funds.navNow('gac') / gac0).toFixed(2),
      etfNavMed: Math.round(med(navs)), etfNavMin: Math.round(Math.min(...navs)), etfNavMax: Math.round(Math.max(...navs)),
      etfTop: ETF_DEFS[navs.indexOf(Math.max(...navs))].id,
      etfEmpty: ETF_DEFS.filter((d) => g.s.etf!.f[d.id].q.length === 0).length,
      msPerDay: +((performance.now() - t0) / ((g.day - d0) || 1)).toFixed(1),
      saveK: Math.round(compress(raw).length / 1000),
    };
    t0 = performance.now(); d0 = g.day;
    out.push(r);
    console.log(JSON.stringify(r));
    expect(r.listed).toBeGreaterThan(300);
    expect(navs.every((v) => Number.isFinite(v) && v > 0)).toBe(true);
    // 計算の誤りで1本だけ桁違いに増えるETFがないこと（中央値の200倍まで。誤りがあった版では800〜2,000倍に開いた。実際の差は docs/MARKET_MODEL.md に記録）
    expect(r.etfNavMax / r.etfNavMed).toBeLessThan(200);
    // 中央値のETFは、既存の全世界株式ファンド（配当込み）を年4%以上は上回り続けない（10年以上で判定）
    if (y >= 10) expect(Math.log(r.etfNavMed / 10_000) / y - Math.log(r.gacMult) / y).toBeLessThan(0.04);
  }
  mkdirSync('docs/sim', { recursive: true });
  writeFileSync('docs/sim/lco_long.json', JSON.stringify(out, null, 1));
}, 3_600_000);
