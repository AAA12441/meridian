// 世界経済エンジンだけを高速に回す検証用ハーネス（画面・株価・店舗の処理をしない）
import { newState, Game } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { stepEconomy, stepScheduled } from '../src/engine/news';
import { nominalGdp } from '../src/engine/wx/model';
import type { CountryId, Phase } from '../src/engine/wx/types';

export interface RunStats {
  years: number; seed: number; ms: number;
  countries: Record<string, { g: number; gSd: number; inf: number; infMin: number; infMax: number; rate: number; rateMin: number; rateMax: number; fxCagr: number; stkCagr: number; hpiCagr: number; unemp: number; phases: Partial<Record<Phase, number>>; debt: number; gdpShare: number }>;
  world: { g: number; inf: number; stkCagr: number; crises: number; recessions: number; synch: number };
  comms: Record<string, { realChange: number; min: number; max: number }>;
  inds: Record<string, { stages: Record<string, number>; gEnd: number; mEnd: number; sizeShare: number }>;
  events: Record<string, number>;
  home: { gdp: number; infl: number; oil: number; state: Record<string, number> };
  series: { y: number; wg: number; wi: number; wr: number; ws: number; c: Record<string, { g: number; i: number; r: number; gdp: number; stk: number }>; comm: Record<string, number> }[];
  bankrupt?: number; companies?: number;
}

export function runEngine(seed: number, years: number, opts: { full?: boolean; scenario?: string } = {}): { g: Game; stats: RunStats } {
  const s = newState('normal', seed, opts.scenario ?? 'standard');
  const g = new Game(s, new SeededRng(seed + 1));
  g.guardMs = 0;
  const days = years * 240;
  const ph: Record<string, Partial<Record<Phase, number>>> = {};
  const gs: Record<string, number[]> = {};
  const inf: Record<string, number[]> = {};
  const rates: Record<string, number[]> = {};
  const un: Record<string, number[]> = {};
  const homeState: Record<string, number> = {};
  const indStages: Record<string, Record<string, number>> = {};
  const cmin: Record<string, number> = {}, cmax: Record<string, number> = {};
  const start = Object.fromEntries(s.wx!.countries.map((c) => [c.id, { fx: c.fx, stk: c.stk, hpi: c.hpi }]));
  const comm0 = Object.fromEntries(s.wx!.comms.map((c) => [c.id, c.price]));
  const w0 = s.wx!.world.stk;
  let synchSum = 0, synchN = 0;
  const series: RunStats['series'] = [];
  const t0 = performance.now();
  for (let d = 1; d <= days; d++) {
    if (opts.full) { for (let k = 0; k < 8; k++) g.step(); }
    else {
      s.tick += 8;
      stepEconomy(s, g.rng);
      stepScheduled(s, g.rng, d);
      g.wx.day(d);
      for (let k = 0; k < 8; k++) g.wx.tick();
    }
    const w = s.wx!;
    if (d % 20 === 0) {
      let neg = 0;
      for (const c of w.countries) {
        (ph[c.id] ??= {})[c.phase] = ((ph[c.id] ??= {})[c.phase] ?? 0) + 20;
        (gs[c.id] ??= []).push(c.growth); (inf[c.id] ??= []).push(c.infl); (rates[c.id] ??= []).push(c.rate); (un[c.id] ??= []).push(c.unemp);
        if (['recession', 'depression', 'crisis'].includes(c.phase)) neg++;
      }
      synchSum += neg / w.countries.length; synchN++;
      for (const i of w.inds) (indStages[i.id] ??= {})[i.stage] = (indStages[i.id][i.stage] ?? 0) + 20;
      for (const c of w.comms) { const x = c.price / c.cost; cmin[c.id] = Math.min(cmin[c.id] ?? Infinity, x); cmax[c.id] = Math.max(cmax[c.id] ?? 0, x); }
      homeState[s.economy.state] = (homeState[s.economy.state] ?? 0) + 20;
    }
    if (d % 240 === 0) {
      const ws = g.wx.worldStats();
      series.push({ y: d / 240, wg: ws.growth, wi: ws.infl, wr: ws.rate, ws: ws.stk, c: Object.fromEntries(w.countries.map((c) => [c.id, { g: c.growth, i: c.infl, r: c.rate, gdp: nominalGdp(c), stk: c.stk }])), comm: Object.fromEntries(w.comms.map((c) => [c.id, c.price / c.cost])) });
    }
  }
  const ms = performance.now() - t0;
  const w = s.wx!;
  const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
  const sd = (a: number[]) => { const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))); };
  const totGdp = w.countries.reduce((a, c) => a + nominalGdp(c), 0);
  const worldInf = mean(w.countries.map((c) => mean(inf[c.id])));
  const countries: RunStats['countries'] = {};
  for (const c of w.countries) {
    countries[c.id] = {
      g: mean(gs[c.id]), gSd: sd(gs[c.id]), inf: mean(inf[c.id]), infMin: Math.min(...inf[c.id]), infMax: Math.max(...inf[c.id]),
      rate: mean(rates[c.id]), rateMin: Math.min(...rates[c.id]), rateMax: Math.max(...rates[c.id]),
      fxCagr: (Math.pow(c.fx / start[c.id].fx, 1 / years) - 1) * 100, stkCagr: (Math.pow(c.stk / start[c.id].stk, 1 / years) - 1) * 100,
      hpiCagr: (Math.pow(c.hpi / start[c.id].hpi, 1 / years) - 1) * 100, unemp: mean(un[c.id]), phases: ph[c.id], debt: c.debt, gdpShare: nominalGdp(c) / totGdp * 100,
    };
  }
  const evCount: Record<string, number> = {};
  for (const e of w.eventLog) evCount[e.def] = (evCount[e.def] ?? 0) + 1;
  const comms: RunStats['comms'] = {};
  const cpiW = Math.pow(1 + worldInf / 100, years);
  for (const c of w.comms) comms[c.id] = { realChange: (c.price / comm0[c.id] / cpiW - 1) * 100, min: cmin[c.id], max: cmax[c.id] };
  const totInd = w.inds.reduce((a, x) => a + x.size, 0);
  const inds: RunStats['inds'] = {};
  for (const i of w.inds) inds[i.id] = { stages: indStages[i.id], gEnd: i.g, mEnd: i.margin, sizeShare: i.size / totInd * 100 };
  const crises = w.eventLog.filter((e) => ['global_crisis', 'bank_failure', 'bubble_burst', 'currency_crisis'].includes(e.def)).length;
  const recessions = w.history.filter((h) => h.kind === 'cycle' && /後退|不況/.test(h.text)).length;
  return {
    g, stats: {
      years, seed, ms, countries,
      world: { g: mean(w.countries.map((c) => mean(gs[c.id]))), inf: worldInf, stkCagr: (Math.pow(w.world.stk / w0, 1 / years) - 1) * 100, crises, recessions, synch: synchSum / synchN },
      comms, inds, events: evCount,
      home: { gdp: s.economy.gdp, infl: s.economy.inflation, oil: s.economy.oil, state: homeState },
      series, bankrupt: s.stats.bankruptcies, companies: s.companies.filter((c) => c.status !== 'delisted').length,
    },
  };
}
