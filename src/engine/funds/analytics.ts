// ファンドの成績・構成・重複の分析と、将来資産の試算（すべて表示用の純粋な計算）
import { COUNTRY_MAP } from '../wx/countries';
import { INDUSTRY_MAP } from '../wx/industries';
import type { CountryId } from '../wx/types';
import { FUND_MAP, type FundId } from './defs';
import type { FundSim } from './sim';
import type { FundState } from './types';

const YEAR = 240;

/** 期間リターン。記録が足りなければ null（未算出） */
export function periodReturn(f: FundState, days: number, navNow = f.nav): number | null {
  const h = f.hist;
  if (!h.length) return null;
  const last = h[h.length - 1][0];
  const target = last - days;
  if (h[0][0] > target) return null;
  let base = h[0][1];
  for (let i = h.length - 1; i >= 0; i--) if (h[i][0] <= target) { base = h[i][1]; break; }
  return navNow / base - 1;
}
/** 設定来（分配金は再投資したとみなす：分配型は分配金を足し戻した値） */
export function sinceInception(f: FundState, navNow = f.nav): number {
  return navNow / (f.hist[0]?.[1] ?? navNow) - 1 + distSum(f, f.start) / (f.hist[0]?.[1] ?? 1);
}
export function distSum(f: FundState, fromDay: number) { return f.dists.filter((x) => x.d >= fromDay).reduce((a, x) => a + x.per, 0); }

/** 分配金を足し戻した「分配金再投資基準価額」の系列（成績比較用） */
export function totalReturnSeries(f: FundState): [number, number][] {
  const ds = [...f.dists].sort((a, b) => a.d - b.d);
  let k = 1, j = 0;
  const out: [number, number][] = [];
  let prev = f.hist[0]?.[1] ?? 1;
  for (const [d, nav] of f.hist) {
    while (j < ds.length && ds[j].d <= d) { k *= 1 + ds[j].per / Math.max(1, nav); j++; }
    out.push([d, nav * k]);
    prev = nav;
  }
  void prev;
  return out;
}

export interface FundStats {
  ret1d: number | null; ret1m: number | null; ret3m: number | null; ret1y: number | null; ret3y: number | null; since: number;
  /** 年率リターン（1年以上の記録があるときのみ） */
  annual: number | null;
  vol: number | null;
  maxDd: number | null;
  sharpe: number | null;
  /** 直近1年の分配金利回り */
  distYield: number;
  days: number;
}

export function fundStats(sim: FundSim, id: string): FundStats {
  const f = sim.fund(id)!;
  const nav = sim.navNow(id);
  const tr = totalReturnSeries(f);
  const days = (f.hist[f.hist.length - 1]?.[0] ?? f.start) - f.start;
  // 日次換算の対数リターン（間引かれた区間の n 日分のリターンは √n で割って1日分のばらつきに換算）
  const rets: number[] = [];
  for (let i = 1; i < tr.length; i++) {
    const dd = tr[i][0] - tr[i - 1][0];
    if (dd <= 0) continue;
    rets.push(Math.log(tr[i][1] / tr[i - 1][1]) / Math.sqrt(dd));
  }
  let vol: number | null = null;
  if (rets.length >= 60) {
    // 平均は日次換算の値の平均で近似（長期の平均リターンが分散を押し上げないよう、平均を引く）
    const m = rets.reduce((a, x) => a + x, 0) / rets.length;
    vol = Math.sqrt(rets.reduce((a, x) => a + (x - m) ** 2, 0) / (rets.length - 1) * YEAR);
  }
  let peak = -Infinity, mdd = 0;
  for (const [, v] of tr) { peak = Math.max(peak, v); mdd = Math.min(mdd, v / peak - 1); }
  const annual = days >= YEAR && tr.length ? Math.pow(tr[tr.length - 1][1] / tr[0][1], YEAR / days) - 1 : null;
  const rf = (sim.h.s.economy?.rate ?? 0) / 100;
  const last = f.hist[f.hist.length - 1]?.[0] ?? 0;
  // 分配金を再投資したとみなした系列で期間リターンを計算（今の基準価額も同じ倍率で換算）
  const k = tr.length ? tr[tr.length - 1][1] / Math.max(1e-9, f.hist[f.hist.length - 1][1]) : 1;
  const trState = { ...f, hist: tr } as FundState;
  const pr = (dd: number) => periodReturn(trState, dd, nav * k);
  return {
    ret1d: pr(1), ret1m: pr(20), ret3m: pr(60), ret1y: pr(YEAR), ret3y: pr(YEAR * 3),
    since: tr.length ? (nav * k) / tr[0][1] - 1 : 0, annual, vol, maxDd: tr.length >= 20 ? mdd : null,
    sharpe: annual !== null && vol && vol > 0 ? (annual - rf) / vol : null,
    distYield: distSum(f, last - YEAR) / Math.max(1, nav),
    days,
  };
}

/** 開始時点を100として正規化した系列（分配金再投資ベース） */
export function normalized(f: FundState, fromDay: number): [number, number][] {
  const tr = totalReturnSeries(f).filter((x) => x[0] >= fromDay);
  if (!tr.length) return [];
  const b = tr[0][1];
  return tr.map(([d, v]) => [d, (v / b) * 100]);
}

// ===================== 構成（ルックスルー） =====================
export interface Exposure {
  /** 企業id → 円 */
  companies: Map<string, number>;
  country: Map<string, number>;
  sector: Map<string, number>;
  ccy: Map<string, number>;
  /** 株式以外（債券・金・現金） */
  other: Map<string, number>;
  total: number;
}
const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);
function emptyExp(): Exposure { return { companies: new Map(), country: new Map(), sector: new Map(), ccy: new Map(), other: new Map(), total: 0 }; }

/** ファンドを scale 倍した保有の中身（円）を ex に足す */
export function lookThrough(sim: FundSim, id: string, scale: number, ex = emptyExp()): Exposure {
  const f = sim.fund(id)!;
  for (const p of f.pos) {
    const c = sim.h.company(p.id);
    if (!c || c.status === 'delisted') continue;
    const v = p.sh * c.price * scale;
    addCompany(ex, c.id, (c.cty ?? 'mizuho') as CountryId, c.ind ?? '', v);
  }
  for (const b of f.bonds ?? []) {
    const v = b.v * scale;
    add(ex.other, b.corp ? '社債' : '国債', v); add(ex.country, b.c, v); add(ex.sector, b.corp ? '社債' : '国債', v); add(ex.ccy, COUNTRY_MAP[b.c].ccy.code, v); ex.total += v;
  }
  if (f.gold) { const v = f.gold * sim.h.goldPrice() * scale; add(ex.other, '金', v); add(ex.sector, '金', v); add(ex.ccy, 'MZY', v); add(ex.country, 'mizuho', v); ex.total += v; }
  if (f.cash) { const v = f.cash * scale; add(ex.other, '現金等', v); add(ex.sector, '現金等', v); add(ex.ccy, 'MZY', v); add(ex.country, 'mizuho', v); ex.total += v; }
  for (const x of f.sub ?? []) { const sf = sim.fund(x.f)!; lookThrough(sim, x.f, scale * x.u / Math.max(1e-9, sf.units), ex); }
  return ex;
}
function addCompany(ex: Exposure, id: string, cty: CountryId, ind: string, v: number) {
  add(ex.companies, id, v);
  add(ex.country, cty, v);
  add(ex.sector, ind ? INDUSTRY_MAP[ind as keyof typeof INDUSTRY_MAP]?.name ?? ind : 'その他', v);
  add(ex.ccy, COUNTRY_MAP[cty]?.ccy.code ?? 'MZY', v);
  ex.total += v;
}

/** 1口あたりの構成比（組入比率の表示用） */
export function fundExposure(sim: FundSim, id: string): Exposure {
  const f = sim.fund(id)!;
  return lookThrough(sim, id, 1 / Math.max(1e-9, f.units));
}

/** プレイヤーの実質的な投資先（保有ファンドの中身＋直接保有する個別株） */
export function portfolioExposure(sim: FundSim): Exposure & { direct: number; viaFunds: number } {
  const ex = emptyExp();
  for (const [id, h] of Object.entries(sim.st.hold)) {
    const f = sim.fund(id);
    if (f && h.u > 0) lookThrough(sim, id, h.u / f.units, ex);
  }
  const viaFunds = ex.total;
  let direct = 0;
  for (const [id, h] of Object.entries(sim.h.s.holdings)) {
    const c = sim.h.company(id);
    if (!c || h.shares <= 0) continue;
    const v = h.shares * c.price;
    addCompany(ex, id, (c.cty ?? 'mizuho') as CountryId, c.ind ?? '', v);
    direct += v;
  }
  return { ...ex, direct, viaFunds };
}

/** 2つのファンドの重複率：同じ企業への比率の小さい方の合計（0〜1） */
export function overlap(sim: FundSim, a: string, b: string): number {
  const ea = fundExposure(sim, a), eb = fundExposure(sim, b);
  if (ea.total <= 0 || eb.total <= 0) return 0;
  let o = 0;
  for (const [id, v] of ea.companies) { const w = eb.companies.get(id); if (w) o += Math.min(v / ea.total, w / eb.total); }
  return o;
}

/** 上位n件の集中度 */
export function topShare(m: Map<string, number>, total: number, n = 10) {
  return [...m.values()].sort((x, y) => y - x).slice(0, n).reduce((a, x) => a + x, 0) / Math.max(1, total);
}
export const sortedShares = (m: Map<string, number>, total: number) => [...m.entries()].map(([k, v]) => ({ k, v, w: v / Math.max(1, total) })).sort((x, y) => y.v - x.v);

// ===================== 一括投資と積立投資の比較（ゲーム内の過去の基準価額を使う） =====================
export interface DcaResult { method: 'lump' | 'daily' | 'weekly' | 'monthly'; final: number; ret: number; invested: number }
/** 同じ元本・同じ期間で比べる。積立は期間全体に均等に分けて買い、まだ買っていない現金は利息なし（0%）とする。手数料はかからない（基準価額は信託報酬控除後） */
export function lumpVsDca(f: FundState, startDay: number, days: number, principal: number): DcaResult[] | null {
  const tr = totalReturnSeries(f);
  const navAt = (d: number) => { let v: number | null = null; for (const [x, n] of tr) { if (x > d) break; v = n; } return v; };
  const end = startDay + days;
  if (!tr.length || tr[0][0] > startDay || tr[tr.length - 1][0] < end) return null;
  const endNav = navAt(end)!;
  const run = (step: number): number => {
    const dates: number[] = [];
    for (let d = startDay; d < end; d += step) dates.push(d);
    const per = principal / dates.length;
    let units = 0;
    for (const d of dates) units += per / navAt(d)!;
    return units * endNav;
  };
  const lump = (principal / navAt(startDay)!) * endNav;
  const mk = (method: DcaResult['method'], final: number): DcaResult => ({ method, final, ret: final / principal - 1, invested: principal });
  return [mk('lump', lump), mk('daily', run(1)), mk('weekly', run(7)), mk('monthly', run(20))];
}
/** 過去のあらゆる開始日で比べたときに一括投資が毎月積立に勝った割合 */
export function lumpWinRate(f: FundState, days: number): { n: number; lumpWins: number; avgLump: number; avgMonthly: number } | null {
  const first = f.hist[0]?.[0], last = f.hist[f.hist.length - 1]?.[0];
  if (first === undefined || last === undefined || last - first < days + 20) return null;
  let n = 0, wins = 0, sl = 0, sm = 0;
  for (let s = first; s + days <= last; s += 10) {
    const r = lumpVsDca(f, s, days, 1_000_000);
    if (!r) continue;
    n++; sl += r[0].ret; sm += r[3].ret;
    if (r[0].final > r[3].final) wins++;
  }
  return n ? { n, lumpWins: wins / n, avgLump: sl / n, avgMonthly: sm / n } : null;
}

// ===================== 将来資産の試算（想定値による計算。実際の運用成果とは別） =====================
export interface ProjectionInput { initial: number; monthly: number; years: number; annual: number; fee: number; distYield: number; reinvest: boolean; inflation: number }
export interface ProjectionRow { year: number; principal: number; value: number; real: number; cashDist: number }
export function project(p: ProjectionInput): ProjectionRow[] {
  const rows: ProjectionRow[] = [{ year: 0, principal: p.initial, value: p.initial, real: p.initial, cashDist: 0 }];
  // 想定リターンは分配込みのトータルリターン。分配を受け取る場合は、その分は複利に回らない
  const gross = p.annual - p.fee;
  const growth = p.reinvest ? gross : gross - p.distYield;
  const mr = Math.pow(1 + growth / 100, 1 / 12) - 1;
  let v = p.initial, principal = p.initial, cashDist = 0;
  for (let m = 1; m <= p.years * 12; m++) {
    if (!p.reinvest) cashDist += v * p.distYield / 100 / 12;
    v = v * (1 + mr) + p.monthly;
    principal += p.monthly;
    if (m % 12 === 0) rows.push({ year: m / 12, principal, value: v, real: v / Math.pow(1 + p.inflation / 100, m / 12), cashDist });
  }
  return rows;
}

/** 平均・ばらつき・相関から作る簡単なモンテカルロ（多数の資産推移の分布）。乱数は表示専用で、ゲームの乱数は使わない */
export interface McInput { initial: number; monthly: number; years: number; assets: { w: number; mu: number; sigma: number }[]; corr: number[][]; fee: number; goal: number; paths: number; seed?: number }
export interface McResult { p10: number[]; p50: number[]; p90: number[]; principal: number[]; finalP10: number; finalP50: number; finalP90: number; lossProb: number; goalProb: number; mu: number; sigma: number }
export function monteCarlo(inp: McInput): McResult {
  const n = inp.assets.length;
  // コレスキー分解
  const L: number[][] = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    let s = inp.corr[i][j];
    for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
    L[i][j] = i === j ? Math.sqrt(Math.max(1e-9, s)) : s / L[j][j];
  }
  let seed = inp.seed ?? 12345;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return (seed + 0.5) / 4294967296; };
  const gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
  const months = inp.years * 12;
  const vals: number[][] = Array.from({ length: inp.years + 1 }, () => []);
  let loss = 0, goal = 0;
  const principalAt = (y: number) => inp.initial + inp.monthly * y * 12;
  // ポートフォリオ全体の平均とばらつき（表示用）
  let mu = 0, var_ = 0;
  for (let i = 0; i < n; i++) { mu += inp.assets[i].w * inp.assets[i].mu; for (let j = 0; j < n; j++) var_ += inp.assets[i].w * inp.assets[j].w * inp.assets[i].sigma * inp.assets[j].sigma * inp.corr[i][j]; }
  for (let p = 0; p < inp.paths; p++) {
    let v = inp.initial;
    vals[0].push(v);
    for (let m = 1; m <= months; m++) {
      const z = Array.from({ length: n }, gauss);
      let r = 0;
      for (let i = 0; i < n; i++) {
        let e = 0;
        for (let k = 0; k <= i; k++) e += L[i][k] * z[k];
        const a = inp.assets[i];
        const sm = a.sigma / Math.sqrt(12);
        r += a.w * (Math.exp((a.mu - inp.fee) / 12 - sm * sm / 2 + sm * e) - 1);
      }
      v = Math.max(0, v * (1 + r) + inp.monthly);
      if (m % 12 === 0) vals[m / 12].push(v);
    }
    if (v < principalAt(inp.years)) loss++;
    if (inp.goal > 0 && v >= inp.goal) goal++;
  }
  const pct = (a: number[], q: number) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
  const p10 = vals.map((a) => pct(a, 0.1)), p50 = vals.map((a) => pct(a, 0.5)), p90 = vals.map((a) => pct(a, 0.9));
  return {
    p10, p50, p90, principal: vals.map((_, y) => principalAt(y)),
    finalP10: p10[p10.length - 1], finalP50: p50[p50.length - 1], finalP90: p90[p90.length - 1],
    lossProb: loss / inp.paths, goalProb: inp.goal > 0 ? goal / inp.paths : 0, mu, sigma: Math.sqrt(var_),
  };
}

/** ファンドの期待リターンとばらつきの目安：記録が1年以上あれば実績、なければ分類ごとの既定値 */
export function assumptions(sim: FundSim, id: string): { mu: number; sigma: number; source: 'history' | 'default' } {
  const st = fundStats(sim, id);
  const d = FUND_MAP[id as FundId];
  const def: Record<string, [number, number]> = { global: [0.06, 0.17], country: [0.065, 0.19], tech: [0.08, 0.27], dividend: [0.055, 0.15], theme: [0.07, 0.28], reit: [0.05, 0.22], bond: [0.025, 0.07], gold: [0.03, 0.16], balanced: [0.045, 0.11], active: [0.06, 0.22] };
  if (st.annual !== null && st.vol !== null && st.days >= 480) {
    // 実績の平均は短期だと偏るので、既定値と半々に混ぜる
    return { mu: (st.annual + def[d.cat][0]) / 2, sigma: Math.max(0.02, (st.vol + def[d.cat][1]) / 2), source: 'history' };
  }
  return { mu: def[d.cat][0], sigma: def[d.cat][1], source: 'default' };
}
/** 2つのファンドの相関（日次の共通期間、記録が足りなければ分類から推定） */
export function correlation(sim: FundSim, a: string, b: string): number {
  if (a === b) return 1;
  const fa = sim.fund(a)!, fb = sim.fund(b)!;
  const ma = new Map(fa.hist), xs: number[] = [], ys: number[] = [];
  let pa: number | undefined, pb: number | undefined;
  for (const [d, v] of fb.hist) {
    const u = ma.get(d);
    if (u === undefined) continue;
    if (pa !== undefined && pb !== undefined) { xs.push(Math.log(u / pa)); ys.push(Math.log(v / pb)); }
    pa = u; pb = v;
  }
  if (xs.length >= 120) {
    const mx = xs.reduce((s, x) => s + x, 0) / xs.length, my = ys.reduce((s, x) => s + x, 0) / ys.length;
    let c = 0, vx = 0, vy = 0;
    for (let i = 0; i < xs.length; i++) { c += (xs[i] - mx) * (ys[i] - my); vx += (xs[i] - mx) ** 2; vy += (ys[i] - my) ** 2; }
    if (vx > 0 && vy > 0) return Math.max(-0.95, Math.min(0.99, c / Math.sqrt(vx * vy)));
  }
  const ca = FUND_MAP[a as FundId].cat, cb = FUND_MAP[b as FundId].cat;
  const eq = (c: string) => !['bond', 'gold'].includes(c);
  if (eq(ca) && eq(cb)) return 0.8;
  if (ca === 'bond' && cb === 'bond') return 1;
  if (ca === 'gold' || cb === 'gold') return 0.1;
  return 0.1;
}
