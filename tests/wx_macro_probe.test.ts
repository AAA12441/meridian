// 世界経済の分布を測る調査用（MACRO_PROBE=1 のときだけ実行）。改善前後の比較に使う
import { test } from 'vitest';
import { newState, Game } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { stepEconomy, stepScheduled } from '../src/engine/news';
import { writeFileSync } from 'node:fs';
import { COUNTRY_MAP } from '../src/engine/wx/countries';

const ENV = (globalThis as any).process?.env ?? {};
const q = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);

export function probe(seed: number, years: number) {
  const s = newState('normal', seed, 'standard');
  const g = new Game(s, new SeededRng(seed + 1));
  const w = () => s.wx!;
  const G: number[] = [], I: number[] = [], R: number[] = [], U: number[] = [], GAP: number[] = [];
  const recStarts: Record<string, number[]> = {};
  const negPh = new Set(['recession', 'depression', 'crisis']);
  const prevNeg: Record<string, boolean> = {};
  let crises = 0, inverted = 0, invN = 0;
  const bias: Record<string, number[]> = {};
  const B = (k: string, v: number) => (bias[k] ??= []).push(v);
  const t0 = performance.now();
  for (let d = 1; d <= years * 240; d++) {
    s.tick += 8; stepEconomy(s, g.rng); stepScheduled(s, g.rng, d); g.wx.day(d); for (let k = 0; k < 8; k++) g.wx.tick();
    if (d % 20 === 0) for (const c of w().countries) {
      if (c.id === 'mizuho') continue;
      { const m = (c as any).mx; const tg = (c as any).__t ?? 0; void tg;
        const d = COUNTRY_MAP[c.id];
        B('gap', c.gap); B('inflMinusTarget', c.infl - d.target); B('expMinusTarget', c.inflExp - d.target); B('unempMinusNairu', c.unemp - c.nairu);
        if (m) { for (const k of Object.keys(m.ip)) B('ip.' + k, m.ip[k]); B('std', m.std); B('npl', m.npl); B('adj', m.adj); B('cred', m.cred); B('ePass', m.ePass); B('slope10y3m', m.yc[4] - m.yc[0]); } }
      G.push(c.growth); I.push(c.infl); R.push(c.rate); U.push(c.unemp); GAP.push(c.gap);
      const neg = negPh.has(c.phase);
      if (neg && !prevNeg[c.id]) (recStarts[c.id] ??= []).push(d);
      if (c.phase === 'crisis' && !prevNeg[c.id]) crises++;
      prevNeg[c.id] = neg;
      const yc = (c as any).mx?.yc as number[] | undefined;
      if (yc) { invN++; if (yc[4] < yc[0]) inverted++; }
    }
  }
  const ms = performance.now() - t0;
  const gaps: number[] = [];
  for (const v of Object.values(recStarts)) for (let i = 1; i < v.length; i++) gaps.push((v[i] - v[i - 1]) / 240);
  const nRec = Object.values(recStarts).reduce((a, v) => a + v.length, 0);
  return {
    seed, years, msPerYear: Math.round(ms / years),
    growth: { mean: +mean(G).toFixed(2), p5: +q(G, 0.05).toFixed(2), p50: +q(G, 0.5).toFixed(2), p95: +q(G, 0.95).toFixed(2) },
    infl: { mean: +mean(I).toFixed(2), p5: +q(I, 0.05).toFixed(2), p50: +q(I, 0.5).toFixed(2), p95: +q(I, 0.95).toFixed(2), max: +Math.max(...I).toFixed(1) },
    rate: { mean: +mean(R).toFixed(2), p5: +q(R, 0.05).toFixed(2), p95: +q(R, 0.95).toFixed(2) },
    unemp: { mean: +mean(U).toFixed(2), p95: +q(U, 0.95).toFixed(2) },
    gapSd: +Math.sqrt(mean(GAP.map((x) => x * x))).toFixed(2),
    recessionsPerCountryCentury: +(nRec / 21 / years * 100).toFixed(1),
    cycleYears: { p10: gaps.length ? +q(gaps, 0.1).toFixed(1) : null, p50: gaps.length ? +q(gaps, 0.5).toFixed(1) : null, p90: gaps.length ? +q(gaps, 0.9).toFixed(1) : null },
    crisesPerCountryCentury: +(crises / 21 / years * 100).toFixed(1),
    invertedShare: invN ? +(inverted / invN).toFixed(3) : null,
    debtEnd: Object.fromEntries(w().countries.map((c) => [c.id, [Math.round(c.debt), +c.deficit.toFixed(1), +(c.mx?.bud.interest ?? 0).toFixed(1), +(c.mx?.ir ?? 0).toFixed(1), +c.rate.toFixed(1), +c.growth.toFixed(1), +c.infl.toFixed(1)]]).sort((a: any, b: any) => b[1][0] - a[1][0]).slice(0, 6)),
    bias: Object.fromEntries(Object.entries(bias).map(([k, v]) => [k, +mean(v).toFixed(2)])),
  };
}

test.skipIf(!ENV.MACRO_PROBE)('世界経済の分布（調査）', () => {
  const years = Number(ENV.Y ?? 50);
  const seeds = (ENV.SEEDS ?? '1,2,3').split(',').map(Number);
  const out = seeds.map((sd: number) => probe(sd, years));
  console.log(JSON.stringify(out, null, 1));
  if (ENV.OUT) writeFileSync(ENV.OUT, JSON.stringify(out, null, 1));
}, 900_000);

test.skipIf(!ENV.MACRO_TRACE)('世界経済の内訳の推移（調査）', () => {
  const s = newState('normal', Number(ENV.SEED ?? 1), 'standard');
  const g = new Game(s, new SeededRng(2));
  const id = ENV.C ?? 'armelia';
  const rows: string[] = [];
  for (let d = 1; d <= Number(ENV.Y ?? 20) * 240; d++) {
    s.tick += 8; stepEconomy(s, g.rng); stepScheduled(s, g.rng, d); g.wx.day(d); for (let k = 0; k < 8; k++) g.wx.tick();
    if (d % Number(ENV.EVERY ?? 60) === 0) {
      const c = s.wx!.countries.find((x) => x.id === id)!; const m = c.mx!;
      rows.push([d / 240, c.gap, m.cD, m.iD, m.gD, m.xD, m.kO, m.util, m.std, m.npl, m.cap, c.stress, c.rate, c.infl, c.inflExp, c.unemp, c.stkVal, m.gS, c.deficit, c.debt].map((x) => (+x).toFixed(2)).join('\t') + '\t' + c.phase);
    }
  }
  writeFileSync(ENV.OUT ?? '/tmp/trace.tsv', 'yr\tgap\tcD\tiD\tgD\txD\tkO\tutil\tstd\tnpl\tcap\tstress\trate\tinfl\tiexp\tunemp\tstkVal\tgS\tdef\tdebt\tphase\n' + rows.join('\n'));
}, 600_000);
