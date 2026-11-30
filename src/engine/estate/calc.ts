// 不動産投資：状態を変更しない計算（評価額・家賃・需要・利回り・ローン）
import type { CycleState, Economy, GameState } from '../types';
import { DAYS_PER_MONTH, DAYS_PER_YEAR_CAL } from '../calendar';
import { BANK_MAP, REGION_MAP, RENO_MAP, TYPE_MAP, type BankId, type DemandSrc, type RenoDef, type RenoId, type RegionId, type TypeId } from './data';
import type { EstateState, Loan, Prop, RegionState } from './types';

export const YEAR = DAYS_PER_YEAR_CAL;        // 240日
export const MONTH = DAYS_PER_MONTH;          // 20日
export const PROPERTY_TAX = 0.014;            // 固定資産税（評価額の1.4%/年）
export const SHORT_TERM_DAYS = 1200;          // 保有5年（1200日）未満は短期譲渡
export const TAX_SHORT = 0.39;
export const TAX_LONG = 0.20;
export const MAX_OWNED = 60;

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const yenRound = (v: number) => Math.round(v);

/** 景気局面ごとの還元利回り（cap rate）の補正。マイナス＝価格上昇 */
export const CYCLE_CAP: Record<CycleState, number> = {
  expansion: 0, boom: -0.002, bubble: -0.008, bust: 0.006, slowdown: 0.001, recession: 0.003, crisis: 0.009, recovery: 0,
};
/** 景気局面ごとの地価の年率トレンド */
export const CYCLE_LAND: Record<CycleState, number> = {
  expansion: 0.012, boom: 0.03, bubble: 0.12, bust: -0.14, slowdown: -0.008, recession: -0.03, crisis: -0.10, recovery: 0.004,
};
export const CYCLE_NAME: Record<CycleState, string> = {
  expansion: '景気拡大', boom: '好景気', bubble: '不動産バブル', bust: 'バブル崩壊', slowdown: '景気後退', recession: '不況', crisis: '金融危機', recovery: '景気回復',
};

/** 市場全体の還元利回り補正の目標値（政策金利と景気） */
export function capTarget(e: Economy) { return 0.0035 * (e.rate - 2) + CYCLE_CAP[e.state]; }

export const ageYears = (p: Prop, day: number) => Math.max(0, (day - p.built) / YEAR);

export function renoDone(p: Prop, day: number) { return p.renos.filter((r) => r.until <= day).map((r) => RENO_MAP[r.id]); }
export function renoSum(p: Prop, day: number, key: keyof Pick<RenoDef, 'rent' | 'fill' | 'out' | 'opex' | 'repair' | 'value'>) {
  let s = 0;
  for (const r of p.renos) if (r.until <= day) s += RENO_MAP[r.id][key];
  return s;
}
export const working = (p: Prop, day: number) => p.renos.find((r) => r.until > day);
export const hasReno = (p: Prop, id: RenoId) => p.renos.some((r) => r.id === id);

/** 状態による家賃の補正 */
export const condRent = (cond: number) => 0.85 + 0.15 * (cond / 100);

/** データセンター・IT需要の倍率（世界のデータセンター産業の需要に連動。世界経済エンジンから設定） */
let itDemand: (s: GameState) => number = () => 1;
export function setEstateItDemand(fn: (s: GameState) => number) { itDemand = fn; }

/** 地域の需要指数（1=標準） */
export function regionDemand(st: EstateState, s: GameState, rid: RegionId, src: DemandSrc, day: number): number {
  const def = REGION_MAP[rid];
  const rs = st.regions.find((r) => r.id === rid)!;
  const e = s.economy;
  let d = def.demand[src] * rs.dm[src];
  for (const b of rs.tmp) if (b.src === src && b.until >= day) d *= b.mult;
  const popF = Math.pow(rs.pop / rs.pop0, src === 'res' ? 1.2 : 0.6);
  d *= popF;
  d *= 1 + (rs.redev - def.redev) / 100 * 0.2;
  d *= 1 + (rs.transit - def.transit) / 100 * 0.35;
  if (src === 'res') d *= 1 + (rs.safety - def.safety) / 100 * 0.4;
  d *= st.boost[src] ?? 1;
  switch (src) {
    case 'office': d *= 1 + e.sentiment * 0.08 + (e.gdp - 2) * 0.02; break;
    case 'retail': d *= 1 + e.sentiment * 0.1 + (e.gdp - 2) * 0.025; break;
    case 'tourism': {
      d *= 1 + e.sentiment * 0.12;
      if (rid === 'tourist' && (s.conv?.tourismBoomUntil ?? -1) >= day) d *= 1.3;
      break;
    }
    case 'logi': d *= 1 + (e.gdp - 2) * 0.02; break;
    case 'it': d *= (1 + (e.gdp - 2) * 0.01) * itDemand(s); break;
    case 'res': d *= 1 - (e.rate - 2) * 0.015; break;
  }
  return clamp(d, 0.2, 3);
}

export function demandOf(st: EstateState, s: GameState, p: Prop, day: number) {
  return regionDemand(st, s, p.region, TYPE_MAP[p.type].src, day);
}
export function regionState(st: EstateState, rid: RegionId): RegionState { return st.regions.find((r) => r.id === rid)!; }

/** 家賃相場（1ユニット・月額・標準状態） */
export function marketRent(st: EstateState, s: GameState, p: Prop, day: number): number {
  const t = TYPE_MAP[p.type];
  const d = demandOf(st, s, p, day);
  const age = ageYears(p, day) - p.age0;
  const ageF = t.src === 'res' ? clamp(1 - 0.006 * age, 0.6, 1) : clamp(1 - 0.004 * age, 0.6, 1);
  return p.rentBase * Math.pow(d / p.dem0, 0.6) * (st.cpi / p.cpi0) * ageF;
}
/** 現在の1ユニットあたりの募集家賃相場（状態・リフォーム反映） */
export function unitMarketRent(st: EstateState, s: GameState, p: Prop, day: number) {
  return marketRent(st, s, p, day) * condRent(p.cond) * (1 + renoSum(p, day, 'rent'));
}
/** 実際に設定している1ユニットの家賃 */
export function unitRent(st: EstateState, s: GameState, p: Prop, day: number) {
  return Math.round(unitMarketRent(st, s, p, day) * p.rentLevel / 100) * 100;
}
/** 商業系の売上歩合（景気で変動） */
export function overageMult(e: Economy, p: Prop) {
  const t = TYPE_MAP[p.type];
  if (!t.overage) return 1;
  const sales = clamp(1 + e.sentiment * 0.3 + (e.gdp - 2) * 0.05, 0.6, 1.4);
  return 1 + t.overage * (sales - 1);
}
/** ホテルの季節 */
const HOTEL_SEASON = [1.0, 1.15, 1.05, 0.85];
export function hotelOcc(st: EstateState, s: GameState, p: Prop, day: number, level = p.rentLevel) {
  const d = demandOf(st, s, p, day);
  const sea = HOTEL_SEASON[Math.floor((day % YEAR) / 60)];
  return clamp(0.72 * Math.pow(d, 1.1) * sea * Math.exp(-2.2 * (level - 1)) * (1 + renoSum(p, day, 'fill') * 0.3), 0.12, 0.97);
}

/** 1日あたりの入居確率・退去確率（1ユニットあたり） */
export function flowRates(st: EstateState, s: GameState, p: Prop, day: number, level = p.rentLevel, adMult = 1) {
  const t = TYPE_MAP[p.type];
  const rs = regionState(st, p.region);
  const d = demandOf(st, s, p, day);
  const e = s.economy;
  const k = t.src === 'res' ? 8 : 6;
  const fill = (1 / t.fillDays) * Math.pow(d / rs.supply, t.src === 'res' ? 3 : 2) * Math.exp(-k * (level - 1)) * (0.6 + 0.4 * p.cond / 100) * (1 + renoSum(p, day, 'fill')) * adMult;
  let out = (t.turnover / YEAR) * Math.exp(3 * (level - 1)) * (1.3 - 0.3 * p.cond / 100) * (1 + renoSum(p, day, 'out')) / Math.sqrt(clamp(d, 0.3, 3));
  if (t.src === 'office' || t.src === 'retail') out *= 1 + t.sens * Math.max(0, -e.sentiment) * 0.8;
  return { fill: clamp(fill, 0, 0.5), out: clamp(out, 0, 0.2) };
}
/** 定常状態の入居率（その家賃水準を続けた場合の目安） */
export function stableOcc(st: EstateState, s: GameState, p: Prop, day: number, level = p.rentLevel) {
  if (p.type === 'hotel') return hotelOcc(st, s, p, day, level);
  const f = flowRates(st, s, p, day, level);
  return f.fill + f.out > 0 ? f.fill / (f.fill + f.out) : 0;
}

/** コンビニが入居している区画数（家賃を生まない） */
export function convUsed(s: GameState, p: Prop) {
  return (s.conv?.stores ?? []).filter((x) => x.estateId === p.id).length;
}
export function convMax(p: Prop) {
  const t = TYPE_MAP[p.type];
  if (!t.tenant) return 0;
  return p.type === 'mall' || p.type === 'tower' ? 2 : 1;
}
/** 賃貸に出せるユニット数（工事中・自社コンビニの区画を除く） */
export function rentable(s: GameState, p: Prop, day: number) {
  const w = working(p, day);
  const blocked = w ? Math.ceil(p.units * RENO_MAP[w.id].share) : 0;
  return Math.max(0, p.units - convUsed(s, p) - blocked);
}

/** 年間の経費（満室想定家賃・評価額から） */
export function annualOpex(st: EstateState, s: GameState, p: Prop, day: number, occ: number, value = p.value) {
  const t = TYPE_MAP[p.type];
  const gp = p.units * unitMarketRent(st, s, p, day) * 12;
  const rentIn = gp * occ * overageMult(s.economy, p);
  const mgmt = Math.max(rentIn * t.mgmt, p.type === 'hotel' ? 0 : p.units * 2000 * 12);
  const ageF = 1 + Math.max(0, ageYears(p, day) - 15) / 30;
  const repair = value * t.repair * (1 + renoSum(p, day, 'repair')) * ageF;
  const tax = value * PROPERTY_TAX;
  const energy = p.type === 'dc' ? s.economy.oil / 100 : 1;
  const other = gp * t.other * (1 + renoSum(p, day, 'opex')) * energy;
  return { gp, rentIn, mgmt, repair, tax, other, total: mgmt + repair + tax + other };
}

/** 現在の市場で使う還元利回り */
export function capRate(st: EstateState, p: Prop, day: number) {
  const t = TYPE_MAP[p.type];
  return Math.max(0.006, p.capPrem + st.capAdj * (0.6 + 0.4 * t.sens) + 0.0002 * (ageYears(p, day) - p.age0));
}
/** 建物の減価（築年数） */
const dep = (p: Prop, age: number) => { const life = TYPE_MAP[p.type].life; return 0.45 + 0.55 * Math.max(0.1, 1 - age / life); };

/** 適正評価額（収益還元と積算のブレンド） */
export function fairValue(st: EstateState, s: GameState, p: Prop, day: number): number {
  const t = TYPE_MAP[p.type];
  const occ = stableOcc(st, s, p, day, 1);
  const gp = p.units * unitMarketRent(st, s, p, day) * 12;
  const opexFixed = (() => { const o = annualOpex(st, s, p, day, occ, 0); return o.mgmt + o.other; })();
  const noiPre = gp * occ * overageMult(s.economy, p) - opexFixed;
  const ageF = 1 + Math.max(0, ageYears(p, day) - 15) / 30;
  const denom = capRate(st, p, day) + t.repair * (1 + renoSum(p, day, 'repair')) * ageF + PROPERTY_TAX;
  const incomeV = Math.max(0, noiPre) / denom;
  const rs = regionState(st, p.region);
  const landV = p.value0 * (rs.land / p.land0) * dep(p, ageYears(p, day)) / dep(p, p.age0) * (0.8 + 0.2 * p.cond / 100) / (0.8 + 0.2 * p.cond0 / 100);
  const v = (t.incomeW * incomeV + (1 - t.incomeW) * landV) * (1 + renoSum(p, day, 'value'));
  return Math.max(p.value0 * 0.05, v);
}

/** 利回り・収支の指標（price を基準に計算） */
export function metrics(st: EstateState, s: GameState, p: Prop, day: number, price: number) {
  const t = TYPE_MAP[p.type];
  const ur = unitRent(st, s, p, day);
  const occNow = p.units ? p.occ / p.units : 0;
  const expOcc = stableOcc(st, s, p, day);
  const ovg = overageMult(s.economy, p);
  const fullAnnual = p.units * ur * 12 * ovg;
  const monthlyNow = Math.round(p.occ * ur * ovg);
  const expAnnual = fullAnnual * expOcc;
  const o = annualOpex(st, s, p, day, expOcc);
  // 管理費は実際の家賃に連動
  const mgmt = Math.max(expAnnual * t.mgmt, p.type === 'hotel' ? 0 : p.units * 2000 * 12);
  const opex = mgmt + o.repair + o.tax + o.other;
  const costs = purchaseCosts(price, 0).total;
  return {
    unitRent: ur, occNow, expOcc, monthlyNow, annualNow: monthlyNow * 12, fullAnnual, expAnnual,
    mgmt, repair: o.repair, tax: o.tax, other: o.other, opex, noi: expAnnual - opex,
    gross: price > 0 ? fullAnnual / price : 0,
    net: price > 0 ? (expAnnual - opex) / (price + costs) : 0,
    costs,
  };
}

/** 成長性スコア（-2〜+2）とランク */
export function growthScore(st: EstateState, s: GameState, rid: RegionId) {
  const rs = regionState(st, rid);
  const def = REGION_MAP[rid];
  const v = (s.economy.gdp - 2 + def.growth + rs.growthAdj) * 0.35 + rs.popGrowth * 0.6 + (rs.redev - 30) / 40 + (rs.dm.res - 1) * 4 + (rs.dm.office - 1) * 2;
  return clamp(v, -2.5, 2.5);
}
export const growthRank = (v: number) => (v >= 1.2 ? 'A' : v >= 0.4 ? 'B' : v >= -0.3 ? 'C' : v >= -1 ? 'D' : 'E');

/** 地域の空室率（住宅の標準物件で計算） */
export function regionVacancy(st: EstateState, s: GameState, rid: RegionId, day: number) {
  const rs = regionState(st, rid);
  const d = regionDemand(st, s, rid, 'res', day);
  const fill = (1 / 45) * Math.pow(d / rs.supply, 3);
  const out = (0.25 / YEAR) / Math.sqrt(d);
  return clamp(1 - fill / (fill + out) + 0.03, 0, 0.6);
}

// ===== 購入・売却の費用 =====
export function purchaseCosts(price: number, loan: number) {
  const broker = Math.round((price * 0.03 + 60_000) * 1.1);
  const reg = Math.round(price * 0.01 + loan * 0.004);
  const acq = Math.round(price * 0.015);
  const judicial = 50_000 + Math.round(price * 0.0005);
  const loanFee = Math.round(loan * 0.022);
  return { broker, reg, acq, judicial, loanFee, total: broker + reg + acq + judicial + loanFee };
}
export const sellBroker = (price: number) => Math.round((price * 0.03 + 60_000) * 1.1);
export const instantRate = (e: Economy) => clamp(0.925 + 0.025 * e.sentiment, 0.9, 0.95);

// ===== ローン =====
/** 元利均等返済の月額（円未満切り上げ） */
export function annuity(principal: number, annualPct: number, months: number) {
  if (principal <= 0 || months <= 0) return 0;
  const r = annualPct / 100 / 12;
  if (r <= 0) return Math.ceil(principal / months);
  return Math.ceil(principal * r / (1 - Math.pow(1 + r, -months)));
}
export function scoreAdj(score: number) { return score >= 760 ? -0.15 : score >= 700 ? 0 : score >= 620 ? 0.2 : 0.5; }
export function loanRate(e: Economy, bank: BankId, kind: 'fixed' | 'variable', years: number, score: number) {
  const b = BANK_MAP[bank];
  const r = kind === 'variable' ? e.rate + b.varSpread : e.rate + b.fixedSpread + years * 0.02;
  return Math.round(Math.max(kind === 'variable' ? 0.3 : 0.6, r + scoreAdj(score)) * 1000) / 1000;
}
export function minDown(bank: BankId, score: number) {
  const b = BANK_MAP[bank];
  return clamp(b.minDown + (score >= 760 ? -0.05 : score < 620 ? 0.1 : score < 680 ? 0.05 : 0), 0.05, 0.5);
}
/** 物件の残り耐用年数で借入期間が制限される */
export function maxYears(p: Prop, bank: BankId, day: number) {
  const t = TYPE_MAP[p.type];
  return Math.floor(clamp(t.life - ageYears(p, day) + 5, 10, BANK_MAP[bank].maxYears));
}
export const loanDebt = (l: Loan) => l.balance + l.overdue - l.pendingPrin;

export function scoreLabel(score: number) {
  return score >= 780 ? '非常に良好' : score >= 720 ? '良好' : score >= 660 ? '標準' : score >= 580 ? 'やや注意' : '要注意';
}

export type { TypeId };
