// 配当金管理の集計（画面用。状態は変えない）。
// 予想（今の年間DPS・保有数から見込む額）と実績（実際に受け取った額＝divLog/divBook）を混ぜない。
import type { Game } from './game';
import type { Company, SectorId } from './types';
import type { CountryId } from './wx/types';
import { DAYS_MONTH, DAYS_YEAR, divMetrics, payMonths, upcoming, type DivFreq } from './dividends';
import { FUND_MAP, type FundId } from './funds/defs';
import { netProfit } from './conv/sim';

export interface DivHold {
  kind: 'stock' | 'fund';
  id: string;
  tk: string;
  name: string;
  cty: CountryId | 'mix';
  sec: SectorId | 'fund';
  /** 株数・口数 */
  qty: number;
  value: number;
  cost: number;
  /** 年間の受取予想（円・税引前） */
  annual: number;
  yld: number;
  yoc: number;
  freq: DivFreq | 0;
  months: number[];
  safety?: number;
  streak?: number;
  /** 分配型でない（ファンド内で再投資）ファンド */
  internal?: boolean;
}

export interface DivPlanned {
  /** 支払日 */
  pay: number;
  ex: number;
  kind: 'stock' | 'fund';
  id: string;
  tk: string;
  name: string;
  qty: number;
  /** 1株・1口あたり（円） */
  per: number;
  amt: number;
  /** 確定（権利落ち日を過ぎて受取が確定）・発表済み・予想 */
  status: 'paid' | 'confirmed' | 'declared' | 'forecast';
}

const FUND_PAY_DOM = 15;
/** ゲーム内の月番号（0=4月始まり）を「4月」などに */
export const monthName = (mi: number) => `${(((mi % 12) + 12) % 12 + 3) % 12 + 1}月`;

/** ファンド1口あたりの年間分配見込み（組入株の年間配当＋債券の利子＋組入ファンド分）。信託報酬を差し引く */
export function fundAnnualPerUnit(g: Game, id: string, depth = 0): number {
  const f = g.funds.fund(id);
  if (!f || !(f.units > 0) || depth > 3) return 0;
  let inc = 0;
  for (const p of f.pos) {
    const c = g.company(p.id);
    if (!c?.dv || c.status === 'delisted') continue;
    inc += p.sh * c.dv.dps * g.fxOf(c);
  }
  for (const b of f.bonds ?? []) inc += b.v * Math.max(0, b.y) / 100;
  for (const x of f.sub ?? []) inc += x.u * fundAnnualPerUnit(g, x.f, depth + 1);
  const fee = g.funds.value(id) * FUND_MAP[id as FundId].fee / 100;
  return Math.max(0, inc - fee) / f.units;
}
/** 分配のある月（0〜11） */
export function fundPayMonths(id: string): number[] {
  const d = FUND_MAP[id as FundId];
  if (!d?.dist) return [];
  if (d.distMonthly) return [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  return [1, 4, 7, 10]; // 日 % 60 === 35 の月
}

/** 保有している配当・分配の出どころ（個別株・ファンド） */
export function divHoldings(g: Game): DivHold[] {
  const out: DivHold[] = [];
  for (const [id, h] of Object.entries(g.s.holdings)) {
    const c = g.company(id);
    if (!c || h.shares <= 0 || c.status === 'delisted') continue;
    const fx = g.fxOf(c);
    const m = divMetrics(c, fx);
    const annual = h.shares * m.dpsY;
    const value = h.shares * c.price;
    out.push({
      kind: 'stock', id, tk: c.ticker, name: c.name, cty: (c.cty ?? 'mizuho') as CountryId, sec: c.sector, qty: h.shares, value, cost: h.cost, annual,
      yld: value > 0 ? annual / value : 0, yoc: h.cost > 0 ? annual / h.cost : 0, freq: c.dv && c.dv.dps > 0 ? c.dv.freq : 0, months: c.dv && c.dv.dps > 0 ? payMonths(c.dv) : [],
      safety: m.safety, streak: c.dv?.streak,
    });
  }
  for (const [id, h] of Object.entries(g.funds.st.hold)) {
    const d = FUND_MAP[id as FundId];
    if (!d || !(h.u > 0)) continue;
    const nav = g.funds.navNow(id);
    const per = fundAnnualPerUnit(g, id);
    const value = h.u * nav;
    const annual = d.dist ? h.u * per : 0;
    out.push({
      kind: 'fund', id, tk: d.ticker, name: d.short, cty: 'mix', sec: 'fund', qty: h.u, value, cost: h.cost, annual,
      yld: value > 0 ? (h.u * per) / value : 0, yoc: h.cost > 0 ? annual / h.cost : 0, freq: d.dist ? (d.distMonthly ? 12 : 4) : 0, months: fundPayMonths(id), internal: !d.dist,
    });
  }
  return out.sort((a, b) => b.annual - a.annual);
}

/** 今日から days 日先までの受取予定（確定・発表済み・予想）。支払日の順 */
export function plannedPayments(g: Game, days = 240, only?: string): DivPlanned[] {
  const day = g.day;
  const out: DivPlanned[] = [];
  const confirmed = new Set<string>();
  for (const e of g.s.divEnt ?? []) {
    if (only && e.cid !== only) continue;
    confirmed.add(`${e.cid}@${e.ex}`);
    out.push({ pay: e.pay, ex: e.ex, kind: 'stock', id: e.cid, tk: e.tk, name: e.nm, qty: e.sh, per: e.per, amt: e.amt, status: 'confirmed' });
  }
  for (const [id, h] of Object.entries(g.s.holdings)) {
    if (only && id !== only) continue;
    const c = g.company(id);
    if (!c?.dv || h.shares <= 0 || c.status === 'delisted') continue;
    const fx = g.fxOf(c);
    for (const u of upcoming(c.dv, day, days)) {
      if (u.ex <= day || confirmed.has(`${id}@${u.ex}`)) continue; // 落ち日を過ぎた回は確定分（divEnt）だけ
      const per = u.perL * fx;
      out.push({ pay: u.pay, ex: u.ex, kind: 'stock', id, tk: c.ticker, name: c.name, qty: h.shares, per, amt: Math.floor(h.shares * per), status: u.declared ? 'declared' : 'forecast' });
    }
  }
  for (const [id, h] of Object.entries(g.funds.st.hold)) {
    if (only && id !== only) continue;
    const d = FUND_MAP[id as FundId];
    if (!d?.dist || !(h.u > 0)) continue;
    const months = fundPayMonths(id);
    const perYear = fundAnnualPerUnit(g, id);
    const per = perYear / months.length;
    for (let mm = Math.floor(day / DAYS_MONTH); mm * DAYS_MONTH <= day + days; mm++) {
      if (!months.includes(mm % 12)) continue;
      const pay = mm * DAYS_MONTH + FUND_PAY_DOM;
      if (pay <= day) continue;
      out.push({ pay, ex: pay, kind: 'fund', id, tk: d.ticker, name: d.short, qty: h.u, per, amt: Math.floor(h.u * per), status: 'forecast' });
    }
  }
  return out.sort((a, b) => a.pay - b.pay || b.amt - a.amt);
}

export interface DivSummary {
  annual: number;
  monthlyAvg: number;
  thisMonth: number;
  thisMonthPlanned: number;
  ytd: number;
  lastYear: number;
  lifetime: number;
  value: number;
  cost: number;
  portYield: number;
  yoc: number;
  yoy: number | null;
  next: DivPlanned | null;
}

export function divSummary(g: Game, hs = divHoldings(g)): DivSummary {
  const day = g.day;
  const book = g.s.divBook;
  const y = Math.floor(day / DAYS_YEAR), m = Math.floor(day / DAYS_MONTH);
  const annual = hs.reduce((a, h) => a + h.annual, 0);
  const value = hs.reduce((a, h) => a + h.value, 0);
  const cost = hs.reduce((a, h) => a + h.cost, 0);
  const ytd = book?.byYear[String(y)] ?? 0;
  const lastYear = book?.byYear[String(y - 1)] ?? 0;
  // 前年同期比：前年の同じ月までの実績と比べる
  let lastYtd = 0;
  for (let k = (y - 1) * 12; k <= (y - 1) * 12 + (m % 12); k++) lastYtd += book?.byMonth[String(k)] ?? 0;
  const planned = plannedPayments(g, 240);
  const monthEnd = (m + 1) * DAYS_MONTH;
  return {
    annual, monthlyAvg: annual / 12, thisMonth: book?.byMonth[String(m)] ?? 0,
    thisMonthPlanned: planned.filter((p) => p.pay < monthEnd).reduce((a, p) => a + p.amt, 0),
    ytd, lastYear, lifetime: book?.life ?? 0, value, cost,
    portYield: value > 0 ? annual / value : 0, yoc: cost > 0 ? annual / cost : 0,
    yoy: lastYtd > 0 ? ytd / lastYtd - 1 : null,
    next: planned[0] ?? null,
  };
}

/** 月別（今月から12か月）の受取予想と、過去12か月の実績 */
export function monthlyBars(g: Game): { m: number; label: string; forecast: number; actual: number; items: DivPlanned[] }[] {
  const day = g.day;
  const m0 = Math.floor(day / DAYS_MONTH);
  const planned = plannedPayments(g, 12 * DAYS_MONTH + DAYS_MONTH);
  const book = g.s.divBook;
  const out = [];
  for (let k = 0; k < 12; k++) {
    const mm = m0 + k;
    const items = planned.filter((p) => Math.floor(p.pay / DAYS_MONTH) === mm);
    out.push({ m: mm, label: monthName(mm), forecast: items.reduce((a, p) => a + p.amt, 0), actual: k === 0 ? book?.byMonth[String(mm)] ?? 0 : 0, items });
  }
  return out;
}
/** 過去の月別実績（直近 n か月） */
export function actualByMonth(g: Game, n = 12): { m: number; label: string; amt: number }[] {
  const m0 = Math.floor(g.day / DAYS_MONTH);
  const book = g.s.divBook;
  const out = [];
  for (let k = n - 1; k >= 0; k--) { const mm = m0 - k; if (mm < 0) continue; out.push({ m: mm, label: `${Math.floor(mm / 12) + 1}年目${monthName(mm)}`, amt: book?.byMonth[String(mm)] ?? 0 }); }
  return out;
}

/** 内訳（予想ベース） */
export function breakdown(hs: DivHold[], key: 'stock' | 'cty' | 'sec'): { k: string; amt: number; share: number }[] {
  const tot = hs.reduce((a, h) => a + h.annual, 0) || 1;
  const map = new Map<string, number>();
  for (const h of hs) {
    if (!(h.annual > 0)) continue;
    const k = key === 'stock' ? h.id : key === 'cty' ? h.cty : h.sec;
    map.set(k, (map.get(k) ?? 0) + h.annual);
  }
  return [...map.entries()].map(([k, amt]) => ({ k, amt, share: amt / tot })).sort((a, b) => b.amt - a.amt);
}

/** ほかの収入（直近1か月）。給与は今の月給、店舗は直近20日の利益、家賃は不動産の月間見込み */
export function otherIncome(g: Game): { salary: number; store: number; rent: number } {
  const salary = g.career.st.job ? g.career.monthlyPay() : 0;
  let store = 0;
  for (const st of g.s.conv?.stores ?? []) for (const r of st.history.slice(-DAYS_MONTH)) store += netProfit(r);
  const rent = g.estate.summary().rentMonthly;
  return { salary, store, rent };
}

/** スクリーナー用の行（既存の株式データから計算。高配当株用の別データは持たない） */
export interface ScreenRow {
  c: Company;
  yld: number;
  dpsY: number;
  payout: number | null;
  streak: number;
  cuts: number;
  freq: DivFreq | 0;
  safety: number;
  mcap: number;
  per: number | null;
  pbr: number | null;
  roe: number | null;
  de: number | null;
  fcfY: number;
  cty: CountryId;
}
export function screenRows(g: Game): ScreenRow[] {
  const out: ScreenRow[] = [];
  for (const c of g.s.companies) {
    if (c.status === 'delisted' || !c.dv) continue;
    const m = divMetrics(c, g.fxOf(c));
    out.push({
      c, yld: m.yld, dpsY: m.dpsY, payout: m.payout, streak: c.dv.streak, cuts: c.dv.cuts + c.dv.cuts0, freq: c.dv.dps > 0 ? c.dv.freq : 0,
      safety: m.safety, mcap: c.price * c.shares, per: m.per, pbr: m.pbr, roe: m.roe, de: m.de, fcfY: m.fcfY, cty: (c.cty ?? 'mizuho') as CountryId,
    });
  }
  return out;
}

/** その日のイベント（カレンダー用）：保有分の権利落ち・支払い、注目企業の権利落ち */
export function dayEvents(g: Game, from: number, to: number): Map<number, DivPlanned[]> {
  const map = new Map<number, DivPlanned[]>();
  const push = (d: number, p: DivPlanned) => { if (d < from || d > to) return; const L = map.get(d) ?? []; L.push(p); map.set(d, L); };
  for (const p of plannedPayments(g, Math.max(0, to - g.day + 1))) push(p.pay, p);
  // 実績（過去の支払）
  for (const r of g.s.divLog ?? []) {
    if (r.d < from || r.d > to) continue;
    push(r.d, { pay: r.d, ex: r.d, kind: r.src, id: r.cid, tk: r.tk, name: r.nm, qty: r.sh, per: r.per, amt: r.gross, status: 'paid' });
  }
  return map;
}
