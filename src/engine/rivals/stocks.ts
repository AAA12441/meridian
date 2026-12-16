// ライバルの株式投資：売買・配当・上場廃止の処理。
// ・価格は市場の今の株価（仲値）に売買の差（0.1%）と手数料（プレイヤーと同じ計算）をのせる。利益には税（20%）
// ・1日に売買できるのは、その銘柄の1日の売買代金の一部だけ（ライバル全員で上限）。超えた分は翌日以降に分けて執行する
// ・1人が持てるのは発行済株式の5%まで、ライバル全員で10%まで（存在しない株を無制限に作らない）
// ・市場への影響（s.rv.mkt=1）のときだけ、需給（c.flow）に小さな力を加える（1日・1銘柄あたり上限0.5%）。それ以外は価格を参照するだけ
import { TAX_RATE } from '../data';
import type { Company } from '../types';
import type { RCore } from './core';
import { clamp, man } from './core';
import { rPay, rEarn } from './accounting';
import type { Rival } from './types';

/** 1人・全員の保有の上限（発行済株式に対する割合） */
export const OWN_ONE = 0.05;
export const OWN_ALL = 0.1;
/** 1日に売買できる割合（その銘柄の1日の売買代金に対して）。1人・全員 */
export const DAY_ONE = 0.03;
export const DAY_ALL = 0.08;
const SLIP = 0.001;

/** 今日の売買代金（全員の合計。保存しない） */
let dayKey = -1;
let used = new Map<string, number>();
function usedToday(day: number) { if (dayKey !== day) { dayKey = day; used = new Map(); } return used; }

export function heldByRivals(core: RCore, cid: string): number {
  let q = 0;
  for (const r of core.st.list) for (const p of r.pos) if (p.cid === cid) q += p.q;
  return q;
}

function liq(c: Company) { const k = 0.0035 + 0.0012 * c.risk; return Math.max(2e8, c.price * c.shares * k); }

function impact(core: RCore, c: Company, side: 1 | -1, gross: number) {
  if (core.st.mkt !== 1) return;
  const x = clamp(0.05 * Math.sqrt(gross / liq(c)), 0, 0.005);
  c.flow += side * x;
}

/** 買う（予算内・上限内）。実際に買った株数を返す。執行しきれない分は注文として残す */
export function buy(core: RCore, r: Rival, cid: string, budget: number, why: string, queue = true): number {
  const c = core.g.company(cid);
  if (!c || c.status !== 'listed' || c.action || !(c.price > 0)) return 0;
  const day = core.day;
  const u = usedToday(day);
  const L = liq(c);
  const roomDay = Math.min(L * DAY_ONE, L * DAY_ALL - (u.get(cid) ?? 0));
  const held = r.pos.find((p) => p.cid === cid)?.q ?? 0;
  const roomOwn = Math.min(c.shares * OWN_ONE - held, c.shares * OWN_ALL - heldByRivals(core, cid));
  const px = c.price * (1 + SLIP);
  const fee = (g: number) => core.g.feeFor(g);
  let want = Math.floor(budget / px);
  want = Math.min(want, Math.floor(roomOwn));
  if (want <= 0) return 0;
  let q = Math.min(want, Math.floor(Math.max(0, roomDay) / px));
  // 現金の範囲（手数料込み）
  while (q > 0 && q * px + fee(q * px) > r.cash) q = Math.floor((r.cash - fee(q * px)) / px);
  if (q > 0) {
    const gross = q * px, f = fee(gross);
    if (!rPay(r, gross + f)) return 0;
    r.fee += f;
    const p = r.pos.find((x) => x.cid === cid);
    if (p) { p.cost += gross + f; p.q += q; p.hi = Math.max(p.hi, c.price); }
    else r.pos.push({ cid, q, cost: gross + f, d: day, hi: c.price });
    u.set(cid, (u.get(cid) ?? 0) + gross);
    impact(core, c, 1, gross);
  }
  const rest = want - q;
  if (queue && rest > 0 && rest * px > 50_000 && !r.ord.some((o) => o.cid === cid)) r.ord.push({ cid, side: 'b', q: rest, why, d: day });
  return q;
}

/** 売る（保有の範囲・上限内）。受け取った額を返す。売りきれない分は注文として残す */
export function sell(core: RCore, r: Rival, cid: string, qty: number, why: string, queue = true): number {
  const p = r.pos.find((x) => x.cid === cid);
  if (!p || p.q <= 0) return 0;
  const c = core.g.company(cid);
  if (!c || c.status === 'delisted') return 0;
  if (c.status !== 'listed' && !c.action) return 0;
  const day = core.day;
  const u = usedToday(day);
  const L = liq(c);
  const px = c.price * (1 - SLIP);
  const roomDay = Math.min(L * DAY_ONE, L * DAY_ALL - (u.get(cid) ?? 0));
  const want = Math.min(Math.floor(qty), p.q);
  const q = Math.min(want, Math.floor(Math.max(0, roomDay) / px));
  let got = 0;
  if (q > 0) {
    const gross = q * px, f = core.g.feeFor(gross);
    const cost = p.cost * (q / p.q);
    const pl = gross - f - cost;
    const tax = pl > 0 ? Math.round(pl * TAX_RATE) : 0;
    got = gross - f - tax;
    p.cost -= cost; p.q -= q;
    rEarn(r, got);
    r.fee += f; r.tax += tax; r.real += pl;
    u.set(cid, (u.get(cid) ?? 0) + gross);
    impact(core, c, -1, gross);
    if (Math.abs(pl) >= Math.max(1_000_000, r.nw * 0.05)) core.logTrade(r, `${c.name}を売却（${why}）${pl >= 0 ? '利益' : '損失'} ${man(Math.abs(pl))}`, pl);
  }
  r.pos = r.pos.filter((x) => x.q > 0);
  const rest = want - q;
  if (queue && rest > 0 && !r.ord.some((o) => o.cid === cid && o.side === 's')) r.ord.push({ cid, side: 's', q: rest, why, d: day });
  return got;
}

/** 分割して残った注文を進める（毎日） */
export function workOrders(core: RCore, r: Rival) {
  if (!r.ord.length) return;
  const keep = [];
  for (const o of r.ord) {
    if (core.day - o.d > 30) continue; // 1か月で執行しきれなければ取り消す
    const c = core.g.company(o.cid);
    if (!c || c.status === 'delisted') continue;
    if (o.side === 'b') {
      const n = buy(core, r, o.cid, Math.min(r.cash * 0.98, o.q * c.price), o.why, false);
      o.q -= n;
      if (o.q > 0 && n > 0) keep.push(o);
    } else {
      const p = r.pos.find((x) => x.cid === o.cid);
      if (!p) continue;
      const before = p.q;
      sell(core, r, o.cid, Math.min(o.q, p.q), o.why, false);
      const after = r.pos.find((x) => x.cid === o.cid)?.q ?? 0;
      o.q -= before - after;
      if (o.q > 0 && after > 0) keep.push(o);
    }
  }
  r.ord = keep;
}

/** 上場廃止・TOB の後始末（毎日）。会社がもう無い・取引できない保有を整理する */
export function settleDelisted(core: RCore, r: Rival) {
  const g = core.g;
  for (const p of [...r.pos]) {
    const c = g.company(p.cid);
    if (c && c.status !== 'delisted') { if (c.price > p.hi) p.hi = c.price; continue; }
    const rec = g.delistedInfo(p.cid);
    const px = rec && rec.reason !== 'bankrupt' ? rec.price : 0;
    const gross = p.q * px;
    const pl = gross - p.cost;
    const tax = pl > 0 ? Math.round(pl * TAX_RATE) : 0;
    if (gross > 0) rEarn(r, gross - tax);
    r.tax += tax; r.real += pl;
    r.pos = r.pos.filter((x) => x !== p);
    const nm = rec?.name ?? '保有銘柄';
    core.logTrade(r, px > 0 ? `${nm}が上場廃止（${rec?.reason === 'tob' || rec?.reason === 'mbo' ? '買付に応募' : '精算'}）${pl >= 0 ? '利益' : '損失'} ${man(Math.abs(pl))}` : `${nm}が破綻し、保有株が無価値に（損失 ${man(p.cost)}）`, pl);
    if (px === 0 && p.cost >= Math.max(1e6, r.nw * 0.1)) core.remember(r, 'loss', `${nm}の破綻で${man(p.cost)}を失った`, -2);
  }
}

/** 配当（月1回。会社の年間配当÷12を、その月の分としてまとめて受け取る。二重に受け取らないよう月の番号で管理） */
export function payDividends(core: RCore, r: Rival) {
  const g = core.g;
  let sum = 0;
  for (const p of r.pos) {
    const c = g.company(p.cid);
    if (!c || c.status !== 'listed' || !c.dv) continue;
    const dps = c.dv.dps * g.fxOf(c);
    if (!(dps > 0)) continue;
    sum += p.q * dps / 12;
  }
  if (sum <= 0) return 0;
  const tax = Math.round(sum * TAX_RATE);
  rEarn(r, sum - tax);
  r.div += sum - tax; r.tax += tax;
  return sum - tax;
}
