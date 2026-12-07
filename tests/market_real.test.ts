// 株価の統計をゲーム内で測り、現実の統計（src/engine/market_stats.ts）と比べる。
// 実行：MKT_PROBE=1 Y=10 SEEDS=1,2 OUT=/tmp/mkt.json npx vitest run tests/market_real.test.ts -t 測定
// 長期の検証：MKT_LONG=1 npx vitest run tests/market_real.test.ts -t 長期 → docs/sim/market_real.json
import { describe, expect, test } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { isHome, marketCap } from '../src/engine/market';
import type { Company } from '../src/engine/types';

const ENV: Record<string, string | undefined> = (globalThis as any).process?.env ?? {};
const DAY = 8, YEAR = 240;

/** 1取引日の変動の区分（境界は重ならない：下限を含み上限を含まない。0%は「変動なし」） */
export const BUCKETS: [string, number, number][] = [
  ['+10%以上', 0.10, Infinity], ['+5〜10%', 0.05, 0.10], ['+3〜5%', 0.03, 0.05], ['+1〜3%', 0.01, 0.03], ['0〜+1%', 1e-9, 0.01],
  ['0%', -1e-9, 1e-9],
  ['-1〜0%', -0.01, -1e-9], ['-3〜-1%', -0.03, -0.01], ['-5〜-3%', -0.05, -0.03], ['-10〜-5%', -0.10, -0.05], ['-10%以下', -Infinity, -0.10],
];
const bucketOf = (r: number) => BUCKETS.findIndex(([, lo, hi]) => r >= lo && r < hi);

export interface SeriesStats {
  n: number; up: number; down: number; flat: number; meanUp: number; meanDown: number; mean: number; median: number; absMedian: number;
  vol: number; annVol: number; annRet: number; maxDD: number; buckets: number[]; big1: number; big2: number; crash5: number; surge5: number;
  streakUp5: number; streakDown5: number; volCluster: number; years: number[]; decadeVol: number[];
}
/** 日次リターン（単純リターン）の列から統計を作る */
export function seriesStats(r: number[]): SeriesStats {
  const n = r.length || 1;
  const up = r.filter((x) => x > 1e-9), dn = r.filter((x) => x < -1e-9);
  const mean = r.reduce((a, b) => a + b, 0) / n;
  const vol = Math.sqrt(r.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
  const srt = [...r].sort((a, b) => a - b), abs = r.map(Math.abs).sort((a, b) => a - b);
  let lvl = 1, peak = 1, dd = 0, su = 0, sd = 0, runU = 0, runD = 0;
  const years: number[] = []; let y0 = 1;
  r.forEach((x, i) => {
    lvl *= 1 + x; peak = Math.max(peak, lvl); dd = Math.min(dd, lvl / peak - 1);
    if (x > 0) { runU++; if (runD >= 5) sd++; runD = 0; } else if (x < 0) { runD++; if (runU >= 5) su++; runU = 0; }
    if ((i + 1) % YEAR === 0) { years.push(lvl / y0 - 1); y0 = lvl; }
  });
  const buckets = BUCKETS.map(() => 0);
  for (const x of r) buckets[bucketOf(x)]++;
  // 変動率の集中：|r| の1日ずれの自己相関
  const a = r.map(Math.abs), am = a.reduce((p, q) => p + q, 0) / n;
  let num = 0, den = 0;
  for (let i = 0; i < a.length; i++) { den += (a[i] - am) ** 2; if (i) num += (a[i] - am) * (a[i - 1] - am); }
  const yrs = r.length / YEAR;
  return {
    n: r.length, up: up.length / n, down: dn.length / n, flat: (n - up.length - dn.length) / n,
    meanUp: up.length ? up.reduce((p, q) => p + q, 0) / up.length : 0, meanDown: dn.length ? dn.reduce((p, q) => p + q, 0) / dn.length : 0,
    mean, median: srt[Math.floor(n / 2)] ?? 0, absMedian: abs[Math.floor(n / 2)] ?? 0,
    vol, annVol: vol * Math.sqrt(YEAR), annRet: yrs > 0 ? lvl ** (1 / yrs) - 1 : 0, maxDD: dd,
    buckets: buckets.map((b) => b / n), big1: r.filter((x) => Math.abs(x) >= 0.01).length / n, big2: r.filter((x) => Math.abs(x) >= 0.02).length / n,
    crash5: r.filter((x) => x <= -0.05).length / yrs, surge5: r.filter((x) => x >= 0.05).length / yrs,
    streakUp5: su / yrs, streakDown5: sd / yrs, volCluster: den ? num / den : 0, years,
    decadeVol: Array.from({ length: Math.floor(r.length / (YEAR * 10)) }, (_, k) => { const x = r.slice(k * YEAR * 10, (k + 1) * YEAR * 10); const m = x.reduce((a, b) => a + b, 0) / x.length; return Math.sqrt(x.reduce((a, b) => a + (b - m) ** 2, 0) / x.length * YEAR); }),
  };
}

const capOf = (cs: Company[]) => cs.reduce((a, c) => a + marketCap(c), 0);
export interface Probe {
  seed: number; years: number; msPerDay: number;
  home: SeriesStats; foreign: SeriesStats; countries: Record<string, SeriesStats>; sectors: Record<string, { annRet: number; annVol: number }>;
  stock: SeriesStats; stockBySize: Record<string, { annVol: number; n: number }>; corr: number;
  delistPerYear: number; delistBy: Record<string, number>; listedStart: number; listedEnd: number; ipos: number;
  bestStock: number; worstStock: number; medianStockAnn: number; fracBelowZero: number;
  playerLike: { start: number; endIndex: number };
  wxIndex: Record<string, SeriesStats>; wxFx: Record<string, number>;
  /** 期間ごとの国内指数・海外合計の統計（1・5・10・20・30・50年） */
  horizons: Record<string, { home: SeriesStats; foreign: SeriesStats }>;
}

/** 1つのシードでゲームを動かし、日次の値動きを集める */
export function probe(seed: number, years: number): Probe {
  const g = new Game(newState('normal', seed), new SeededRng(seed)); g.guardMs = 0;
  const live = () => g.s.companies.filter((c) => c.status !== 'delisted');
  let prev = new Map(live().map((c) => [c.id, { cap: marketCap(c), p: c.price, sh: c.shares }]));
  const home: number[] = [], foreign: number[] = [], cty: Record<string, number[]> = {}, sec: Record<string, number[]> = {};
  const stockR: Record<string, number[]> = {};
  const start = live().length; let delisted = 0, ipos = 0; const delistBy: Record<string, number> = {};
  const startCap = new Map(live().map((c) => [c.id, c.price]));
  const startShares0 = new Map(live().map((c) => [c.id, c.shares]));
  const idxR: Record<string, number[]> = {}, fxR: Record<string, number[]> = {};
  let idxPrev = new Map(g.wx.w.countries.map((k) => [k.id, [k.stk, k.fx]]));
  const t0 = performance.now();
  for (let d = 0; d < years * YEAR; d++) {
    for (let t = 0; t < DAY; t++) g.step();
    const cur = live();
    const agg: Record<string, [number, number]> = {};
    const add = (k: string, a: number, b: number) => { const x = (agg[k] ??= [0, 0]); x[0] += a; x[1] += b; };
    for (const c of cur) {
      const p = prev.get(c.id);
      if (!p) { ipos++; continue; }
      const q = marketCap(c);
      add(isHome(c) ? 'home' : 'foreign', p.cap, q);
      add('c:' + (c.cty ?? 'mizuho'), p.cap, q);
      add('s:' + c.sector, p.cap, q);
      // 個別株：株式数が変わった日（分割・増資）は除く
      if (c.shares === p.sh) (stockR[c.id] ??= []).push(c.price / p.p - 1);
    }
    const curIds = new Set(cur.map((c) => c.id));
    for (const [id, p] of prev) if (!curIds.has(id)) {
      // 上場廃止（倒産は0円、買収などは最後の価格）。個別株の最後のリターンとして記録する（生き残りだけを測らない）
      delisted++; const log = g.s.delistedLog.find((x) => x.id === id);
      if (log) { (stockR[id] ??= []).push(log.price / p.p - 1); (delistBy[log.reason] = (delistBy[log.reason] ?? 0) + 1); }
    }
    const ret = (k: string) => (agg[k] && agg[k][0] > 0 ? agg[k][1] / agg[k][0] - 1 : 0);
    home.push(ret('home')); foreign.push(ret('foreign'));
    for (const k of Object.keys(agg)) { if (k.startsWith('c:')) (cty[k.slice(2)] ??= []).push(ret(k)); if (k.startsWith('s:')) (sec[k.slice(2)] ??= []).push(ret(k)); }
    prev = new Map(cur.map((c) => [c.id, { cap: marketCap(c), p: c.price, sh: c.shares }]));
    for (const k of g.wx.w.countries) { const q = idxPrev.get(k.id)!; (idxR[k.id] ??= []).push(k.stk / q[0] - 1); (fxR[k.id] ??= []).push(k.fx / q[1] - 1); }
    idxPrev = new Map(g.wx.w.countries.map((k) => [k.id, [k.stk, k.fx]]));
  }
  const ms = performance.now() - t0;
  // 個別株（上場を続けた銘柄だけでなく、途中で消えた銘柄も含めて日次をつなぐ）
  const all: number[] = []; for (const r of Object.values(stockR)) all.push(...r);
  // 規模別の変動率（最初の時価総額で5分位）
  const startShares = startShares0;
  const caps = [...startCap.keys()].map((id) => ({ id, cap: startCap.get(id)! * (startShares.get(id) ?? 0) })).sort((a, b) => b.cap - a.cap);
  const bySize: Record<string, { annVol: number; n: number }> = {};
  const q = Math.ceil(caps.length / 5);
  ['超大型', '大型', '中型', '小型', '超小型'].forEach((nm, i) => {
    const ids = caps.slice(i * q, (i + 1) * q).map((x) => x.id);
    const vs = ids.map((id) => stockR[id]).filter((r) => r && r.length > 60).map((r) => seriesStats(r).annVol).sort((a, b) => a - b);
    bySize[nm] = { annVol: vs[Math.floor(vs.length / 2)] ?? 0, n: vs.length };
  });
  // 銘柄間の相関（国内の上位30銘柄の平均）
  const homeIds = new Set(g.s.companies.filter((c) => isHome(c)).map((c) => c.id));
  const full = Object.keys(stockR).filter((id) => stockR[id].length === years * YEAR && homeIds.has(id)); // 国内株どうし（国が違うと相関は低いのが普通）
  const ids = full.filter((_, i) => i % Math.max(1, Math.floor(full.length / 30)) === 0).slice(0, 30); // 業界が偏らないよう全体から等間隔に選ぶ
  let cs = 0, cn = 0;
  const corr = (a: number[], b: number[]) => { const n = Math.min(a.length, b.length); const ma = a.slice(0, n).reduce((x, y) => x + y, 0) / n, mb = b.slice(0, n).reduce((x, y) => x + y, 0) / n; let s1 = 0, s2 = 0, s3 = 0; for (let i = 0; i < n; i++) { s1 += (a[i] - ma) * (b[i] - mb); s2 += (a[i] - ma) ** 2; s3 += (b[i] - mb) ** 2; } return s2 && s3 ? s1 / Math.sqrt(s2 * s3) : 0; };
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) { cs += corr(stockR[ids[i]], stockR[ids[j]]); cn++; }
  // 銘柄ごとの年率（最初からの株価の変化。上場廃止は最後の価格まで）
  const anns = [...startCap.keys()].map((id) => { const r = stockR[id] ?? []; let l = 1; for (const x of r) l *= 1 + x; const y = Math.max(r.length, 1) / YEAR; return Math.max(0, l) ** (1 / Math.max(y, 0.5)) - 1; }).sort((a, b) => a - b);
  const ctyStats: Record<string, SeriesStats> = {}; for (const [k, r] of Object.entries(cty)) ctyStats[k] = seriesStats(r);
  const secStats: Record<string, { annRet: number; annVol: number }> = {}; for (const [k, r] of Object.entries(sec)) { const s = seriesStats(r); secStats[k] = { annRet: s.annRet, annVol: s.annVol }; }
  return {
    seed, years, msPerDay: ms / (years * YEAR),
    home: seriesStats(home), foreign: seriesStats(foreign), countries: ctyStats, sectors: secStats,
    stock: seriesStats(all), stockBySize: bySize, corr: cn ? cs / cn : 0,
    delistPerYear: delisted / years / Math.max(1, start), delistBy, listedStart: start, listedEnd: live().length, ipos,
    bestStock: anns[anns.length - 1] ?? 0, worstStock: anns[0] ?? 0, medianStockAnn: anns[Math.floor(anns.length / 2)] ?? 0,
    fracBelowZero: anns.filter((x) => x < 0).length / Math.max(1, anns.length),
    horizons: Object.fromEntries([1, 5, 10, 20, 30, 50].filter((y) => y <= years).map((y) => [String(y), { home: seriesStats(home.slice(0, y * YEAR)), foreign: seriesStats(foreign.slice(0, y * YEAR)) }])),
    wxIndex: Object.fromEntries(Object.entries(idxR).map(([k, r]) => [k, seriesStats(r)])), wxFx: Object.fromEntries(Object.entries(fxR).map(([k, r]) => [k, seriesStats(r).annVol])),
    playerLike: { start: 1000, endIndex: g.s.indexHistory[g.s.indexHistory.length - 1]?.v ?? 0 },
  };
}

const pct = (x: number, d = 1) => `${(x * 100).toFixed(d)}%`;
export function summary(p: Probe): string {
  const h = p.home, s = p.stock;
  return [
    `seed${p.seed} ${p.years}年 処理${p.msPerDay.toFixed(1)}ms/日`,
    `国内指数 上昇${pct(h.up)} 下落${pct(h.down)} 平均上昇${pct(h.meanUp, 2)} 平均下落${pct(h.meanDown, 2)} 年率${pct(h.annRet)} 年変動${pct(h.annVol)} 最大下落${pct(h.maxDD, 0)} ±1%以上${pct(h.big1)} -5%以下${h.crash5.toFixed(2)}回/年 集中${h.volCluster.toFixed(2)} 10年ごとの変動${h.decadeVol.map((v) => pct(v, 0)).join('/')}`,
    `海外合計 上昇${pct(p.foreign.up)} 年率${pct(p.foreign.annRet)} 年変動${pct(p.foreign.annVol)} 最大下落${pct(p.foreign.maxDD, 0)}`,
    `個別株 上昇${pct(s.up)} 年変動(全体)${pct(s.annVol)} 区分 ${BUCKETS.map(([n], i) => `${n}:${pct(s.buckets[i], 2)}`).join(' ')}`,
    `規模別の年変動 ${Object.entries(p.stockBySize).map(([k, v]) => `${k}${pct(v.annVol, 0)}`).join(' ')} 相関${p.corr.toFixed(2)}`,
    `上場廃止${pct(p.delistPerYear, 2)}/年(${Object.entries(p.delistBy).map(([k, v]) => k + v).join(' ')}) 新規上場${p.ipos} 銘柄の年率 中央値${pct(p.medianStockAnn)} 最良${pct(p.bestStock)} 最悪${pct(p.worstStock)} マイナスの割合${pct(p.fracBelowZero, 0)}`,
  ].join('\n');
}

describe.runIf(ENV.MKT_PROBE === '1')('測定', () => {
  test('株価の統計を測る', () => {
    const Y = Number(ENV.Y ?? 10);
    const out = (ENV.SEEDS ?? '1').split(',').map(Number).map((sd) => { const p = probe(sd, Y); console.log(summary(p)); console.log('国別 ' + countryLine(p)); console.log('業界別 ' + sectorLine(p)); console.log('国の指数(現地通貨) ' + Object.entries(p.wxIndex).map(([k, v]) => `${k}:変動${(v.annVol * 100).toFixed(0)}%/年率${(v.annRet * 100).toFixed(1)}%/最大${(v.maxDD * 100).toFixed(0)}%/上昇${(v.up * 100).toFixed(0)}%/為替${(p.wxFx[k] * 100).toFixed(0)}%`).join(' ')); return p; });
    if (ENV.OUT) writeFileSync(ENV.OUT, JSON.stringify(out, null, 1));
  }, 7_200_000);
});

describe('測定の仕組み', () => {
  test('区分は重ならず、すべての値がどれか1つに入る', () => {
    for (const x of [0.2, 0.1, 0.0999, 0.05, 0.03, 0.01, 0.005, 0, -0.005, -0.01, -0.03, -0.05, -0.1, -0.3]) {
      expect(BUCKETS.filter(([, lo, hi]) => x >= lo && x < hi).length).toBe(1);
    }
  });
  test('統計の計算：上昇日・最大下落・年率', () => {
    const r = Array.from({ length: 480 }, (_, i) => (i % 2 ? 0.01 : -0.005));
    const s = seriesStats(r);
    expect(s.up).toBeCloseTo(0.5);
    expect(s.maxDD).toBeLessThan(0);
    expect(s.years.length).toBe(2);
  });
});

export function countryLine(p: Probe): string {
  return Object.entries(p.countries).map(([k, v]) => `${k}:変動${(v.annVol * 100).toFixed(0)}%/年率${(v.annRet * 100).toFixed(1)}%/最大${(v.maxDD * 100).toFixed(0)}%`).join(' ');
}
export function sectorLine(p: Probe): string {
  return Object.entries(p.sectors).map(([k, v]) => `${k}:${(v.annVol * 100).toFixed(0)}%/${(v.annRet * 100).toFixed(1)}%`).join(' ');
}

/** 長期の検証：MKT_LONG=1 npx vitest run tests/market_real.test.ts -t 長期 → docs/sim/market_real.json */
describe.runIf(ENV.MKT_LONG === '1')('長期', () => {
  test('1・5・10・20・30・50年、複数シード', () => {
    const Y = Number(ENV.Y ?? 50);
    const ps = (ENV.SEEDS ?? '1,2,3').split(',').map(Number).map((sd) => { const p = probe(sd, Y); console.log(summary(p)); return p; });
    const slim = ps.map((p) => ({ ...p, home: { ...p.home, years: p.home.years.map((x) => +x.toFixed(4)) }, foreign: { ...p.foreign, years: [] }, stock: { ...p.stock, years: [] },
      countries: Object.fromEntries(Object.entries(p.countries).map(([k, v]) => [k, { annVol: v.annVol, annRet: v.annRet, maxDD: v.maxDD, up: v.up }])),
      wxIndex: Object.fromEntries(Object.entries(p.wxIndex).map(([k, v]) => [k, { annVol: v.annVol, annRet: v.annRet, maxDD: v.maxDD, up: v.up }])),
      horizons: Object.fromEntries(Object.entries(p.horizons).map(([k, v]) => [k, { home: { ...v.home, years: [] }, foreign: { ...v.foreign, years: [] } }])) }));
    mkdirSync('docs/sim', { recursive: true });
    writeFileSync('docs/sim/market_real.json', JSON.stringify(slim, null, 1));
    // 暴走しないこと（現実の範囲から大きく外れない）
    for (const p of ps) {
      expect(p.home.up).toBeGreaterThan(0.5); expect(p.home.up).toBeLessThan(0.56);
      expect(p.home.annVol).toBeGreaterThan(0.12); expect(p.home.annVol).toBeLessThan(0.26);
      expect(p.home.annRet).toBeGreaterThan(-0.02); expect(p.home.annRet).toBeLessThan(0.15);
    }
  }, 7_200_000);
});
