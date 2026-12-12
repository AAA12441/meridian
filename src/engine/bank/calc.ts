// 銀行の計算（乱数なし・状態を変えない）：金利・返済額・返済予定・預金の利息
import { annuity } from '../estate/calc';
import type { CountryId } from '../wx/types';
import { BANK_DEF, LEND_FLOOR_GAP, LOAN_PROD, TIME_TERMS, type LoanKind } from './data';
import type { NpcBank, PLoan } from './types';

export { annuity };
export const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const r3 = (x: number) => Math.round(x * 1000) / 1000;

/** 金利の計算に使う外の値（世界経済から読む。読み取りだけ） */
export interface RateCtx {
  /** 国内の政策金利（%） */
  home: number;
  /** 国の政策金利（%） */
  rate(c: CountryId): number;
  /** 国の利回り曲線（3か月・1・2・5・10・20・30年。なければ null） */
  yc(c: CountryId): number[] | null;
  /** 1外貨＝何円か */
  fx(c: CountryId): number;
}

const TENOR_Y = [0.25, 1, 2, 5, 10, 20, 30];
/** 利回り曲線から y 年の利回りを補間 */
export function ycAt(yc: number[] | null, y: number, fallback: number): number {
  if (!yc || yc.length < 7) return fallback;
  if (y <= TENOR_Y[0]) return yc[0];
  for (let i = 1; i < TENOR_Y.length; i++) if (y <= TENOR_Y[i]) { const t = (y - TENOR_Y[i - 1]) / (TENOR_Y[i] - TENOR_Y[i - 1]); return yc[i - 1] + (yc[i] - yc[i - 1]) * t; }
  return yc[6];
}

/** 経営状態による預金金利の上乗せ（経営が不安な銀行ほど高い金利で預金を集める） */
const healthAdd = (b?: NpcBank) => (!b ? 0 : b.status === 'watch' ? 0.08 : b.status === 'stress' || b.status === 'run' ? 0.25 : 0);

/** 円の普通預金の金利（%） */
export function ordinaryRate(ctx: RateCtx, bank: string, b?: NpcBank): number {
  const d = BANK_DEF[bank];
  return r3(Math.max(0.001, ctx.home * 0.35 + (d?.depAdd ?? 0) + healthAdd(b) * 0.5));
}
/** 円の定期預金の金利（%）。期間が長いほど利回り曲線に沿って高くなる */
export function timeRate(ctx: RateCtx, bank: string, months: number, b?: NpcBank): number {
  const d = BANK_DEF[bank];
  const y = months / 12;
  const curve = ycAt(ctx.yc('mizuho'), y, ctx.home + 0.2 * Math.min(y, 5));
  const r = ctx.home * 0.5 + Math.max(0, curve - ctx.home) * 0.55 + 0.02 * Math.min(y, 1) + (d?.depAdd ?? 0) * 1.4 + healthAdd(b);
  return r3(Math.max(ordinaryRate(ctx, bank, b) + 0.001, r));
}
/** 外貨預金の金利（%）。その国の金利から銀行の取り分を引く */
export function fxRate(ctx: RateCtx, bank: string, ccy: CountryId, months: number, b?: NpcBank): number {
  const d = BANK_DEF[bank];
  const base = months > 0 ? ycAt(ctx.yc(ccy), months / 12, ctx.rate(ccy)) : ctx.rate(ccy);
  const cut = months > 0 ? 0.55 : 1.0;
  return r3(Math.max(0.01, base - cut + (d?.depAdd ?? 0) * 2 + healthAdd(b)));
}
/** 外貨の両替の手数料（片道・割合） */
export function fxSpread(bank: string): number {
  const k = BANK_DEF[bank]?.kind;
  return k === 'net' ? 0.0015 : k === 'foreign' ? 0.004 : k === 'invest' ? 0.005 : 0.0067;
}

/** いま扱っている預金の最高金利（%）。貸出金利はこれより必ず高い */
export function maxDepositRate(ctx: RateCtx, banks: NpcBank[]): number {
  let m = 0;
  for (const b of banks) {
    if (b.status === 'failed' || b.status === 'merged') continue;
    for (const t of TIME_TERMS) m = Math.max(m, timeRate(ctx, b.id, t, b));
  }
  return m;
}

/** 信用スコアによる金利の調整（%ポイント。無担保はこの2倍） */
export function scoreRateAdj(score: number): number {
  return score >= 780 ? -0.4 : score >= 720 ? -0.15 : score >= 660 ? 0 : score >= 600 ? 0.9 : score >= 540 ? 2.2 : 4;
}
/** 銀行が個人に貸すときの最低の信用スコア */
export function minScoreOf(bank: string): number {
  const d = BANK_DEF[bank];
  return Math.round(560 + (d?.strict ?? 0.5) * 120);
}

/** 個人ローンの金利（%）。固定は期間に応じて利回り曲線の分だけ高い。最低でも預金の最高金利＋1% */
export function loanRateOf(ctx: RateCtx, bank: string, kind: LoanKind, rtype: 'fixed' | 'variable', months: number, score: number, floor: number): { rate: number; spr: number } {
  const d = BANK_DEF[bank], p = LOAN_PROD[kind];
  const y = months / 12;
  const adj = scoreRateAdj(score) * (p.unsecured ? 2 : 1);
  const term = rtype === 'fixed' ? Math.max(0, ycAt(ctx.yc('mizuho'), Math.max(1, y), ctx.home) - ctx.home) * 0.8 + 0.25 : 0;
  // カードローンは限度額が小さいほど高い（表示は年率）
  let r = ctx.home + p.base + (d?.lendAdd ?? 0) + adj + term;
  if (kind === 'card') r = clamp(r, 3, 18);
  r = Math.max(r, floor + LEND_FLOOR_GAP, 0.5);
  r = Math.min(r, 18);
  return { rate: r3(r), spr: r3(r - ctx.home) };
}

/** 返済の見込み（総返済額・利息総額・毎月の返済の初回と最終回） */
export interface Plan { first: number; last: number; total: number; interest: number; months: number }
export function planOf(amount: number, rate: number, months: number, method: 'annuity' | 'principal' | 'revolving'): Plan {
  if (!(amount > 0) || !(months > 0)) return { first: 0, last: 0, total: 0, interest: 0, months: 0 };
  const r = rate / 1200;
  if (method === 'annuity') {
    const pay = annuity(amount, rate, months);
    // 最終回は端数の調整で少なくなる
    let bal = amount, total = 0, last = pay;
    for (let i = 0; i < months; i++) { const it = Math.round(bal * r); const p = i === months - 1 ? bal + it : Math.min(pay, bal + it); total += p; bal -= p - it; last = p; if (bal <= 0) break; }
    return { first: pay, last, total: Math.round(total), interest: Math.round(total - amount), months };
  }
  if (method === 'principal') {
    const pr = amount / months;
    const interest = Math.round(amount * r * (months + 1) / 2);
    return { first: Math.round(pr + amount * r), last: Math.round(pr + pr * r), total: amount + interest, interest, months };
  }
  // 残高スライド（毎月 残高の3%と1万円の大きいほう＋利息）。全額を借りて最低額だけ返した場合
  let bal = amount, total = 0, n = 0, first = 0, last = 0;
  while (bal > 0.5 && n < 600) { const it = bal * r; const pp = Math.min(bal, Math.max(10_000, bal * 0.03)); const p = Math.round(pp + it); if (!n) first = p; last = p; total += p; bal -= pp; n++; }
  return { first, last, total: Math.round(total), interest: Math.round(total - amount), months: n };
}

/** 毎月の返済額が pay のとき、借りられる元本（元利均等） */
export function pvOf(pay: number, rate: number, months: number): number {
  if (!(pay > 0) || !(months > 0)) return 0;
  const r = rate / 1200;
  if (r <= 0) return pay * months;
  return pay * (1 - Math.pow(1 + r, -months)) / r;
}
/** 元利均等で、残高 bal を毎月 pay で返すのにかかる回数 */
export function nperOf(bal: number, rate: number, pay: number): number {
  const r = rate / 1200;
  if (bal <= 0) return 0;
  if (r <= 0) return Math.ceil(bal / pay);
  if (pay <= bal * r) return Infinity;
  return Math.ceil(-Math.log(1 - bal * r / pay) / Math.log(1 + r));
}

/** ローンの今月の約定返済（利息・元金）。延滞分は含めない */
export function dueOf(l: PLoan): { interest: number; principal: number } {
  const interest = Math.round(l.bal * l.rate / 1200);
  if (l.bal <= 0) return { interest: 0, principal: 0 };
  const left = Math.max(1, l.months - l.paid);
  let principal: number;
  if (l.defaulted !== undefined) principal = l.bal;
  else if (l.method === 'revolving') principal = Math.min(l.bal, Math.max(10_000, Math.round(l.bal * 0.03)));
  else if (l.method === 'principal') principal = left <= 1 ? l.bal : Math.min(l.bal, Math.round(l.pay));
  else principal = left <= 1 ? l.bal : Math.max(0, Math.min(l.bal, l.pay - interest));
  return { interest, principal };
}

/** 年間の返済額の見込み（約定どおりの12か月分） */
export function yearlyPay(l: PLoan): number {
  if (l.bal <= 0) return 0;
  if (l.method === 'revolving') return Math.round((Math.max(10_000, l.bal * 0.03) + l.bal * l.rate / 1200) * 12);
  if (l.method === 'principal') return Math.round((l.pay + l.bal * l.rate / 1200) * 12);
  return l.pay * 12;
}

