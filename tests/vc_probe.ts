// ベンチャーの成長の大量シミュレーション（バランスの検証用）。ゲーム本体を使わず core だけで動かす
import { SeededRng } from '../src/engine/rng';
import { closeRound, exitPps, gauss, monthStep, newVenture, NEUTRAL, pickSector, TUNE, type Climate } from '../src/engine/vc/core';
import { MONTH, STAGES } from '../src/engine/vc/data';
import type { Venture } from '../src/engine/vc/types';

export interface ProbeOut {
  n: number; bucket: number[]; mean: number; median: number; years: number; irr: number;
  byStage: { st: number; n: number; mean: number; lose: number; zero: number; big10: number }[];
  ipo: number; acq: number; dead: number; liq: number; unicorn: number; alive: number; maxMult: number;
  mix: number[];
  /** すべての段階の投資（各段階で初めて入った場合）をまとめた分布 */
  all: number[]; allMean: number; allN: number;
}
export const BUCKETS = [0, 0.1, 1, 3, 10, 50, 200, 1000];
export const BUCKET_NAME = ['全損(0)', '元本割れ', '1〜3倍', '3〜10倍', '10〜50倍', '50〜200倍', '200倍超'];
export function bucketOf(m: number): number { if (m <= 0.0001) return 0; if (m < 1) return 1; if (m < 3) return 2; if (m < 10) return 3; if (m < 50) return 4; if (m < 200) return 5; return 6; }

/** months か月の間、毎月会社を生み、成長を計算する。景気の波（cycle=true）を入れる */
export function probe(seed: number, months: number, cycle = true): { cos: Venture[]; out: ProbeOut } {
  const r = new SeededRng(seed);
  const rnd = () => r.next();
  const cos: Venture[] = [];
  const used = new Set<string>();
  let wave = 0, id = 0;
  const mix = [0, 0, 0, 0, 0, 0];
  for (let m = 0; m < months + 120; m++) {
    const day = m * MONTH;
    if (cycle) wave = wave * 0.96 + gauss(rnd) * 0.08;
    const cl: Climate = { ...NEUTRAL, fund: 1 + wave * 0.5, val: Math.exp(wave * 0.4), heat: Math.max(-1, Math.min(1, wave)), ipo: Math.max(0.05, Math.min(1, 0.5 + wave)) };
    if (m < months) {
      const n = Math.round(TUNE.births * (0.8 + rnd() * 0.4));
      for (let k = 0; k < n; k++) {
        const sec = pickSector(rnd, ['semi', 'elec'], 70, () => 0);
        cos.push(newVenture(`v${id++}`, sec, { iso: 'JP', tech: 70, stab: 70, growth: 1, jp: true }, day, rnd, used, cl));
      }
    }
    const env = { rnd, day, clim: () => cl };
    if (m === Math.min(months - 1, 72)) for (const v of cos) if (v.status === 'active' && v.rounds.length) mix[v.st]++;
    for (const v of cos) {
      if (v.status !== 'active') continue;
      if (v.r && day >= v.r.close) closeRound(v, env);
      monthStep(v, env);
    }
  }
  // 最初のラウンドで投資した場合の倍率
  const bucket = new Array(7).fill(0);
  const mults: number[] = [];
  const yrs: number[] = [];
  const allB = new Array(7).fill(0); let allSum = 0, allN = 0;
  const byStage = STAGES.map((s) => ({ st: s.st, n: 0, sum: 0, lose: 0, zero: 0, big10: 0 }));
  let ipo = 0, acq = 0, dead = 0, liq = 0, unicorn = 0, alive = 0, maxMult = 0;
  for (const v of cos) {
    if (!v.rounds.length) continue;
    if (v.status === 'active') { alive++; continue; }
    const k = v.exit!.k;
    if (k === 'ipo') ipo++; else if (k === 'acq') acq++; else if (k === 'liq') liq++; else dead++;
    if (v.exit!.val >= 1500e8) unicorn++;
    const m = exitPps(v, 0) / v.rounds[0].pps;
    mults.push(m); bucket[bucketOf(m)]++; maxMult = Math.max(maxMult, m);
    yrs.push((v.exit!.d - v.rounds[0].d) / 240);
    // 各段階で初めて入った場合
    const seen = new Set<number>();
    for (let ri = 0; ri < v.rounds.length; ri++) {
      const rd = v.rounds[ri];
      if (rd.kind !== 'up' || seen.has(rd.st)) continue; seen.add(rd.st);
      const mm = exitPps(v, ri) / rd.pps; const b = byStage[rd.st];
      allB[bucketOf(mm)]++; allSum += mm; allN++;
      b.n++; b.sum += mm; if (mm < 1) b.lose++; if (mm <= 0.0001) b.zero++; if (mm >= 10) b.big10++;
    }
  }
  const n = mults.length;
  const mean = mults.reduce((a, b) => a + b, 0) / n;
  const sorted = [...mults].sort((a, b) => a - b);
  const years = yrs.reduce((a, b) => a + b, 0) / n;
  return { cos, out: {
    n, bucket: bucket.map((x) => Math.round(x / n * 10000) / 100), mean, median: sorted[Math.floor(n / 2)], years, irr: Math.pow(mean, 1 / Math.max(0.5, years)) - 1,
    byStage: byStage.map((b) => ({ st: b.st, n: b.n, mean: b.n ? b.sum / b.n : 0, lose: b.n ? b.lose / b.n : 0, zero: b.n ? b.zero / b.n : 0, big10: b.n ? b.big10 / b.n : 0 })),
    ipo, acq, dead, liq, unicorn, alive, maxMult, mix,
    all: allB.map((x) => Math.round(x / allN * 10000) / 100), allMean: allSum / allN, allN,
  } };
}
