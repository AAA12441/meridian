// ライバルの会計：資産の評価・現金の出し入れ・借入・純資産。
// ・プレイヤーの Game の決済（payCash など）は使わない。ライバルの現金は r.cash だけで、出し入れはここの関数を通す
// ・純資産＝現金＋預金＋株式＋投資信託＋債券＋不動産＋事業の持分＋ベンチャーの持分＋プレイヤーの会社の持分−借入−未払金
// ・事業の評価は会社の現金・借入を含めた株主の価値に持分を掛ける（会社の中の現金を個人の現金と二重に数えない）
// ・持っていない資産は数えない（上場廃止・破綻した銘柄は0、TOBは買付価格で現金にする）
import { SECTOR_MAP } from '../data';
import type { Game } from '../game';
import type { RCore } from './core';
import { clamp } from './core';
import type { MktView } from './market';
import type { RBiz, Rival, RivalState } from './types';

/** 株の評価額 */
export function stockVal(g: Game, r: Rival): number {
  let v = 0;
  for (const p of r.pos) { const c = g.company(p.cid); if (c && c.status !== 'delisted') v += p.q * c.price; }
  return v;
}
/** 投資信託（指数連動）の基準価額：国内株指数・世界株指数 */
export function fundNav(v: MktView, k: 'jp' | 'wd') { return k === 'jp' ? v.idxJp : v.idxWd; }
export function fundVal(v: MktView, r: Rival): number { return r.fund.reduce((a, f) => a + f.u * fundNav(v, f.k), 0); }
/** 国債：今の利回りとの差で価格を動かす（満期に近いほど額面へ） */
export function bondPrice(v: MktView, b: { cpn: number; mat: number }, day: number): number {
  const yrs = Math.max(0, (b.mat - day) / 240);
  return clamp(1 + (b.cpn - v.y10) / 100 * Math.min(yrs, 10), 0.6, 1.4);
}
export function bondVal(v: MktView, r: Rival, day: number): number { return r.bond.reduce((a, b) => a + b.face * bondPrice(v, b, day), 0); }
/** 不動産：地域の地価の変化（物件の種類の感応度）と経年の減価 */
export function propValue(v: MktView, p: { price: number; land0: number; reg: string; d: number; sens: number }, day: number): number {
  const L = v.land[p.reg]?.land ?? p.land0;
  const k = Math.pow(Math.max(0.2, L / Math.max(1, p.land0)), clamp(p.sens, 0.3, 1.6));
  const age = Math.max(0, day - p.d) / 240;
  return Math.max(0, p.price * k * Math.max(0.55, 1 - age * 0.008));
}
export function propVal(v: MktView, r: Rival, day: number): number { return r.prop.reduce((a, p) => a + propValue(v, p, day), 0); }

/** 事業の株主価値（会社の現金・借入を含む）。利益×業種の株価収益率（市場の状況で上下）を基本に、赤字は売上倍率で */
export function bizEquity(v: MktView, b: RBiz): number {
  if (b.st === 'closed') return 0;
  const sd = SECTOR_MAP[b.sec];
  const mood = clamp(1 + (v.sec60[b.sec] ?? 0) * 0.8 + v.cyc * 0.08, 0.55, 1.6);
  const pe = (sd?.basePE ?? 15) * (b.kind === 'solo' ? 0.35 : b.kind === 'jv' ? 0.8 : 1) * mood;
  const np = b.rev * b.mg * 0.7;
  const ev = np > 0 ? np * pe : b.rev * Math.max(0.05, 0.3 + b.g) * 0.4 * mood;
  return Math.max(0, ev + b.cash - b.debt);
}
export function bizVal(v: MktView, r: Rival): number { return r.biz.reduce((a, b) => a + bizEquity(v, b) * b.own, 0); }
/** ほかのライバルの会社に出資している分 */
export function xoVal(core: RCore, v: MktView, r: Rival): number {
  let x = 0;
  for (const o of core.st.list) for (const b of o.biz) for (const e of b.xo) if (e.rid === r.id) x += bizEquity(v, b) * e.sh;
  return x;
}
/** ベンチャー（s.vc の会社の公表の推定評価額から1株の価格） */
export function vcVal(g: Game, r: Rival): number {
  let x = 0;
  for (const p of r.vc) {
    const v = g.vc?.co(p.vid);
    if (!v || v.status !== 'active') continue;
    x += p.sh * (v.mark / Math.max(1, v.shares));
  }
  return x;
}
/** プレイヤーの会社の株主名簿にある持分 */
export function pfVal(g: Game, r: Rival): number {
  let x = 0;
  for (const p of r.pf) {
    const f = g.firm?.firm(p.fid);
    if (!f || f.state !== 'active') continue;
    const h = f.holders.find((y) => y.name === p.holder);
    if (!h) continue;
    p.val = Math.max(0, f.value) * h.shares / Math.max(1, f.shares);
    x += p.val;
  }
  return x;
}
export const debtOf = (r: Rival) => r.loans.reduce((a, l) => a + l.bal, 0) + r.ap;

export interface Sheet { cash: number; dep: number; st: number; fd: number; bd: number; es: number; bz: number; vc: number; pf: number; ot: number; debt: number; gross: number; nw: number }
/** 貸したお金（プレイヤー・ほかのライバルへの貸付の残高） */
export function receivable(core: RCore, r: Rival): number {
  let x = 0;
  for (const d of core.st.pdebt) if (d.rid === r.id) x += d.bal;
  for (const o of core.st.list) for (const l of o.loans) if (l.kind === 'rival' && l.src === r.id) x += l.bal;
  return x;
}
/** 資産の内訳と純資産 */
export function sheet(core: RCore, r: Rival): Sheet {
  const g = core.g, v = core.view(), day = core.day;
  const st = stockVal(g, r), fd = fundVal(v, r), bd = bondVal(v, r, day), es = propVal(v, r, day);
  const bz = bizVal(v, r) + xoVal(core, v, r), vc = vcVal(g, r), pf = pfVal(g, r), ot = receivable(core, r);
  const gross = r.cash + r.dep + st + fd + bd + es + bz + vc + pf + ot;
  const debt = debtOf(r);
  const nw = gross - debt;
  return { cash: r.cash, dep: r.dep, st, fd, bd, es, bz, vc, pf, ot, debt, gross, nw: Number.isFinite(nw) ? nw : 0 };
}

// ======================= 現金の出し入れ =======================
/** 支払う（現金が足りなければ何もせず false）。現金不足のまま買わないための唯一の入口 */
export function rPay(r: Rival, amt: number): boolean {
  const a = Math.round(amt);
  if (!(a >= 0) || !Number.isFinite(a) || a > r.cash) return false;
  r.cash -= a;
  return true;
}
export function rEarn(r: Rival, amt: number) {
  const a = Math.round(amt);
  if (!(a > 0) || !Number.isFinite(a)) return;
  // 未払金があれば先に払う
  const p = Math.min(r.ap, a);
  r.ap -= p;
  r.cash += a - p;
}
/** 避けられない支払い（利息・生活費など）。現金が足りない分は未払金にして、危機の判定で資産の売却に回す */
export function rOwe(r: Rival, amt: number) {
  const a = Math.round(amt);
  if (!(a > 0) || !Number.isFinite(a)) return;
  if (r.cash >= a) { r.cash -= a; return; }
  r.ap += a - r.cash;
  r.cash = 0;
}
/** 預金と現金の移し替え */
export function toDeposit(r: Rival, amt: number) { const a = Math.min(Math.max(0, Math.round(amt)), r.cash); r.cash -= a; r.dep += a; }
export function fromDeposit(r: Rival, amt: number) { const a = Math.min(Math.max(0, Math.round(amt)), r.dep); r.dep -= a; r.cash += a; }

/** 借入の上限（総資産に対する割合 pr.lev と信用力。担保のない借入はさらに小さく） */
export function borrowRoom(core: RCore, r: Rival, kind: 'bank' | 'margin' = 'bank'): number {
  const sh = sheet(core, r);
  if (sh.nw <= 0) return 0;
  const cap = sh.gross * clamp(r.pr.lev, 0, 0.8) * (0.6 + r.ab.cred / 250) - sh.debt;
  const lim = kind === 'margin' ? sh.st * 0.5 : Infinity;
  return Math.max(0, Math.min(cap, lim));
}
/** 借りる（上限を超えない）。金利は政策金利＋信用力による上乗せ */
export function borrow(core: RCore, r: Rival, amt: number, kind: 'bank' | 'margin' | 'estate', prop?: string): number {
  const room = kind === 'estate' ? Infinity : borrowRoom(core, r, kind === 'margin' ? 'margin' : 'bank');
  const a = Math.floor(Math.min(amt, room));
  if (a < 10_000) return 0;
  const rate = Math.max(0.5, core.view().rate + (kind === 'margin' ? 2.5 : kind === 'estate' ? 0.8 : 1.5) + (70 - r.ab.cred) / 40);
  const months = kind === 'estate' ? 30 * 12 : kind === 'margin' ? 12 : 7 * 12;
  // 銀行・信用取引の借入は1本にまとめる（金利は残高で加重平均。記録が増え続けないように）
  const same = kind !== 'estate' ? r.loans.find((l) => l.kind === kind) : undefined;
  if (same) {
    same.rate = Math.round(((same.rate * same.bal + rate * a) / (same.bal + a)) * 100) / 100;
    same.bal += a; same.pay += Math.ceil(a / months);
  } else r.loans.push({ id: `${r.id}L${core.st.nid++}`, bal: a, rate: Math.round(rate * 100) / 100, pay: Math.ceil(a / months), kind, prop });
  r.cash += a;
  return a;
}
/** 繰り上げ返済（借入の金利の高い順） */
export function repay(r: Rival, amt: number): number {
  let left = Math.min(amt, r.cash);
  let done = 0;
  for (const l of [...r.loans].sort((a, b) => b.rate - a.rate)) {
    if (left <= 0) break;
    if (l.kind === 'player' || l.kind === 'rival') continue; // 個人間の借入は約束どおりに返す
    const x = Math.min(l.bal, left);
    l.bal -= x; r.cash -= x; left -= x; done += x;
  }
  r.loans = r.loans.filter((l) => l.bal > 1);
  return done;
}

/** 状態の後始末（数の誤差・NaN を除く） */
export function sanitize(r: Rival) {
  const fix = (x: number) => (Number.isFinite(x) ? x : 0);
  r.cash = Math.max(0, Math.round(fix(r.cash)));
  r.dep = Math.max(0, Math.round(fix(r.dep)));
  r.ap = Math.max(0, Math.round(fix(r.ap)));
  r.pos = r.pos.filter((p) => p.q > 0 && Number.isFinite(p.q));
  r.fund = r.fund.filter((f) => f.u > 1e-9 && Number.isFinite(f.u));
  r.bond = r.bond.filter((b) => b.face > 0);
  r.loans = r.loans.filter((l) => l.bal > 1 && Number.isFinite(l.bal));
  for (const b of r.biz) { b.rev = Math.max(0, fix(b.rev)); b.cash = fix(b.cash); b.debt = Math.max(0, fix(b.debt)); b.mg = clamp(fix(b.mg), -1, 0.6); }
}

/** 全員の純資産を記録（毎日）。過去最高と最大下落率も */
export function markAll(core: RCore, st: RivalState) {
  for (const r of st.list) {
    if (r.st === 'retired') continue;
    const sh = sheet(core, r);
    r.nw = Math.round(sh.nw);
    if (r.nw > r.peak) { r.peak = r.nw; r.peakD = core.day; }
    if (r.peak > 0) r.mdd = Math.max(r.mdd, clamp(1 - r.nw / r.peak, 0, 1));
  }
}
