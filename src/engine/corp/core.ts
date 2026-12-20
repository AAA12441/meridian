// 法人台帳・株主の台帳・支配の判定・財務の読み書き（v40）。
// ・支配：行使できる議決権の過半数（50%ちょうどは支配にしない）。すでに支配している法人が持つ議決権も合わせて数える（重複なし）。
// ・循環（子が親の株を持つ・自分の株を持つ）は台帳に書く前に断る。1つの法人の親は1つだけなので、二重の連結は起きない。
// ・プレイヤー個人の持株は s.holdings が正本（台帳には書かない）。流通株＝発行済−法人の保有−プレイヤーの保有。
import type { Game } from '../game';
import type { Company } from '../types';
import type { CorpState, Ent, Hold, PrivFin, Style } from './types';

export const YEAR = 240, MONTH = 20, QUARTER = 60;

export const newCorp = (seed: number, day: number): CorpState => ({
  v: 1, rs: ((seed * 2654435761) ^ 0x51ed27) >>> 0 || 7, ds: ((seed * 1597334677) ^ 0x2c1b3c6d) >>> 0 || 11,
  ne: 1, nk: 1, nc: 1, np: 1, ents: [], byCid: {}, own: {}, deals: [], past: [], con: [], prods: [], tech: {}, era: [], nat: {}, unions: [],
  stat: { tob: 0, tobOk: 0, tobFail: 0, blocked: 0, cond: 0, buy: 0, sell: 0, found: 0, grand: 0, hold: 0, bank: 0, integFail: 0, minor: 0, withdrawn: 0, counter: 0 },
  last: day - 1, start: day, q: [],
});

/** 独立した乱数（xorshift）。rs＝経営判断、ds＝決済（応募の集計・統合の成否） */
export function rnd(st: CorpState, k: 'rs' | 'ds' = 'rs'): number {
  let x = st[k] | 0; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; st[k] = x >>> 0 || 1;
  return (st[k] % 1_000_003) / 1_000_003;
}
/** 文字列からの決まった値（0〜1）：会社ごとに点検日をずらす・応募の割合など。乱数列を使わない */
export function hash01(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 100_003) / 100_003;
}

const STYLES: Style[] = ['vert', 'horiz', 'divers', 'tech', 'global', 'rebuild', 'indep'];

/** 既存データから経営方針を決める（業種・財務・規模。乱数なし＝同じ会社はいつも同じ方針） */
export function styleFor(c: Company): { style: Style; risk: number } {
  const h = hash01(`style:${c.ticker}`);
  let style: Style;
  if ((c.health ?? 3) <= 2) style = 'rebuild';
  else if (['ai', 'semi', 'biotech', 'cyber', 'robotics', 'space'].includes(c.sector) && h < 0.5) style = 'tech';
  else if (['auto', 'industrial', 'materials', 'food', 'energy'].includes(c.sector) && h < 0.45) style = 'vert';
  else if (c.cty && c.cty !== 'mizuho' && h > 0.75) style = 'global';
  else style = STYLES[Math.floor(hash01(`st2:${c.ticker}`) * STYLES.length)];
  const risk = Math.max(0.1, Math.min(0.95, 0.25 + (c.risk ?? 3) * 0.1 + (hash01(`risk:${c.ticker}`) - 0.5) * 0.3));
  return { style, risk };
}

import { metrics } from '../firm/model';
// ===================== 法人台帳 =====================

// 法人ID → 法人の索引（状態には保存しない。法人は追加だけで、ID は変わらないので件数が変わったら作り直す）
const IDX = new WeakMap<CorpState, { n: number; arr: Ent[]; m: Map<string, Ent> }>();
export function entOf(st: CorpState, id: string | undefined): Ent | undefined {
  if (!id) return undefined;
  let x = IDX.get(st);
  if (!x || x.n !== st.ents.length || x.arr !== st.ents) { x = { n: st.ents.length, arr: st.ents, m: new Map(st.ents.map((e) => [e.id, e])) }; IDX.set(st, x); }
  return x.m.get(id);
}
/** 銘柄から法人を探す（無ければ作る） */
export function entForCompany(g: Game, c: Company): Ent {
  const st = g.s.corp!;
  const id = st.byCid[c.id];
  const have = id ? entOf(st, id) : undefined;
  if (have) return have;
  const { style, risk } = styleFor(c);
  const d = g.day;
  const off = Math.floor(hash01(`m:${c.id}`) * MONTH);
  const e: Ent = {
    id: `E${st.ne++}`, nm: c.name, cid: c.id, ind: (c.ind ?? 'software'), sec: c.sector, cty: (c.cty ?? 'mizuho'),
    born: d, st: 'active', style, risk, nm1: d + 1 + off, nq: d + 1 + off + Math.floor(hash01(`q:${c.id}`) * 3) * MONTH, hist: [],
  };
  st.ents.push(e);
  st.byCid[c.id] = e.id;
  return e;
}
/** 未上場の新しい法人（子会社の設立など） */
export function newPrivate(st: CorpState, day: number, a: Pick<Ent, 'nm' | 'ind' | 'sec' | 'cty' | 'style' | 'risk'>, p: PrivFin): Ent {
  const id = `E${st.ne++}`;
  const off = Math.floor(hash01(`m:${id}`) * MONTH);
  const e: Ent = { id, ...a, born: day, st: 'active', p, nm1: day + 1 + off, nq: day + 1 + off + MONTH * 2, hist: [] };
  st.ents.push(e);
  return e;
}
export const hist = (e: Ent, d: number, t: string, k?: string) => { e.hist.unshift({ d, t, ...(k ? { k } : {}) }); if (e.hist.length > 30) e.hist.length = 30; };

// ===================== 財務の読み書き =====================

export interface Fin { rev: number; m: number; g: number; cash: number; debt: number; eq: number; sh: number; px: number; cap: number; listed: boolean; emp: number }

export function companyOf(g: Game, e: Ent): Company | undefined {
  if (!e.cid) return undefined;
  const c = g.company(e.cid);
  return c && c.status !== 'delisted' ? c : undefined;
}
/** 未上場の企業価値の目安（純資産と、税引後利益の10倍の大きいほう） */
export const privValue = (p: PrivFin) => Math.max(p.eq, Math.max(0, p.rev * p.m * 0.7) * 10, 1);

export function fin(g: Game, e: Ent): Fin {
  const c = companyOf(g, e);
  if (c) {
    const rev = c.revenue;
    return {
      rev, m: c.margin, g: c.growth, cash: c.cash ?? rev * 0.15, debt: c.debt ?? rev * 0.3, eq: c.equity ?? rev * 0.4,
      sh: c.shares, px: c.price, cap: c.price * c.shares, listed: true, emp: Math.round(rev / 3e7),
    };
  }
  if (e.p) {
    const v = privValue(e.p);
    return { rev: e.p.rev, m: e.p.m, g: e.p.g, cash: e.p.cash, debt: e.p.debt, eq: e.p.eq, sh: e.p.sh, px: v / Math.max(1, e.p.sh), cap: v, listed: false, emp: e.p.emp };
  }
  // プレイヤーの会社（審査のシェアの計算用。売上は直近12か月）
  if (e.fid) {
    const f = g.s.firm?.firms.find((x) => x.id === e.fid);
    if (f && f.state === 'active') { const m = metrics(f); return { rev: m.rev, m: m.rev > 0 ? m.op / m.rev : 0, g: 0, cash: f.cash, debt: 0, eq: 0, sh: 1, px: 0, cap: 0, listed: false, emp: f.emp }; }
  }
  return { rev: 0, m: 0, g: 0, cash: 0, debt: 0, eq: 0, sh: 1, px: 0, cap: 0, listed: false, emp: 0 };
}
/** 法人の現金を動かす（正本へ書く）。負債は借入（debt）として増やす */
export function addCash(g: Game, e: Ent, amt: number) {
  const c = companyOf(g, e);
  if (c) { c.cash = (c.cash ?? c.revenue * 0.15) + amt; return; }
  if (e.p) e.p.cash += amt;
}
export function addDebt(g: Game, e: Ent, amt: number) {
  const c = companyOf(g, e);
  if (c) { c.debt = Math.max(0, (c.debt ?? c.revenue * 0.3) + amt); return; }
  if (e.p) e.p.debt = Math.max(0, e.p.debt + amt);
}
export function addEq(g: Game, e: Ent, amt: number) {
  const c = companyOf(g, e);
  if (c) { c.equity = (c.equity ?? c.revenue * 0.4) + amt; return; }
  if (e.p) e.p.eq += amt;
}

// ===================== 株主の台帳 =====================

export const holdersOf = (st: CorpState, t: string): Record<string, Hold> => st.own[t] ?? {};
export function sharesOut(g: Game, e: Ent): number { return fin(g, e).sh; }
export function playerSh(g: Game, e: Ent): number { const c = companyOf(g, e); return c ? g.s.holdings[c.id]?.shares ?? 0 : 0; }
export function entSh(st: CorpState, t: string): number { let n = 0; for (const h of Object.values(holdersOf(st, t))) n += h.sh; return n; }
/** 流通株（法人とプレイヤーの保有を除いた分。0未満にしない） */
export function floatSh(g: Game, e: Ent): number { return Math.max(0, sharesOut(g, e) - entSh(g.s.corp!, e.id) - playerSh(g, e)); }

/** 直接の持株比率 */
export function directPct(g: Game, o: string, t: Ent): number {
  const h = holdersOf(g.s.corp!, t.id)[o];
  return h ? h.sh / Math.max(1, sharesOut(g, t)) : 0;
}

// ===================== 支配の判定 =====================

export interface Ctrl { parent: Map<string, string>; kids: Map<string, string[]> }

/** すべての法人の親（支配している法人）を決める。毎日1回作り直す（台帳が変わったときも） */
export function computeCtrl(g: Game): Ctrl {
  const st = g.s.corp!;
  const parent = new Map<string, string>();
  const root = (id: string) => { let x = id; const seen = new Set<string>(); while (parent.has(x) && !seen.has(x)) { seen.add(x); x = parent.get(x)!; } return x; };
  const active = new Set(st.ents.filter((e) => e.st === 'active').map((e) => e.id));
  // 対象ごとの発行済株式数と、有効な株主の一覧は先に1回だけ作る（繰り返しの中で作り直さない）
  const tg: { t: string; out: number; hs: [string, number][]; pl: boolean }[] = [];
  for (const t of Object.keys(st.own)) {
    if (!active.has(t)) continue;
    const e = entOf(st, t)!;
    const out = Math.max(1, sharesOut(g, e));
    const hs: [string, number][] = [];
    for (const [o, h] of Object.entries(st.own[t])) if (o !== t && active.has(o) && h.sh > 0) hs.push([o, h.sh]);
    // プレイヤーが過半数を持つ会社は、どの法人にも支配されない
    tg.push({ t, out, hs, pl: playerSh(g, e) * 2 > out });
  }
  for (let it = 0; it < 8; it++) {
    let changed = false;
    for (const { t, out, hs, pl } of tg) {
      const sums = new Map<string, { sum: number; best: string; bestSh: number }>();
      for (const [o, sh] of hs) {
        const r = root(o);
        if (r === t) continue;
        const x = sums.get(r) ?? { sum: 0, best: o, bestSh: 0 };
        x.sum += sh;
        if (sh > x.bestSh) { x.best = o; x.bestSh = sh; }
        sums.set(r, x);
      }
      let np: string | undefined;
      for (const x of sums.values()) if (x.sum * 2 > out) np = x.best;
      if (np && pl) np = undefined;
      if (np !== parent.get(t)) { if (np) parent.set(t, np); else parent.delete(t); changed = true; }
    }
    if (!changed) break;
  }
  const kids = new Map<string, string[]>();
  for (const [k, p] of parent) { const a = kids.get(p) ?? []; a.push(k); kids.set(p, a); }
  return { parent, kids };
}
export function rootOf(c: Ctrl, id: string): string { let x = id; const seen = new Set<string>(); while (c.parent.has(x) && !seen.has(x)) { seen.add(x); x = c.parent.get(x)!; } return x; }
/** id の祖先（親・祖父…）に anc があるか */
export function isAncestor(c: Ctrl, anc: string, id: string): boolean { let x = c.parent.get(id); const seen = new Set<string>(); while (x && !seen.has(x)) { if (x === anc) return true; seen.add(x); x = c.parent.get(x); } return false; }
/** グループの全員（root を含む）と階層の深さ */
export function members(c: Ctrl, rootId: string): { id: string; depth: number }[] {
  const out: { id: string; depth: number }[] = [{ id: rootId, depth: 0 }];
  for (let i = 0; i < out.length && out.length < 400; i++) for (const k of c.kids.get(out[i].id) ?? []) out.push({ id: k, depth: out[i].depth + 1 });
  return out;
}
/** 経済的持分：a が t に持つ持分（直接＋支配している法人を通した分の積）。循環は深さで止める */
export function econ(g: Game, c: Ctrl, a: string, t: string, depth = 0): number {
  if (a === t) return 1;
  if (depth > 8) return 0;
  const st = g.s.corp!;
  const te = entOf(st, t);
  if (!te) return 0;
  const out = Math.max(1, sharesOut(g, te));
  let v = 0;
  for (const [o, h] of Object.entries(holdersOf(st, t))) {
    if (o === t) continue;
    if (o === a) v += h.sh / out;
    else if (rootOf(c, o) === rootOf(c, a) && (isAncestor(c, a, o))) v += (h.sh / out) * econ(g, c, a, o, depth + 1);
  }
  return Math.min(1, v);
}

/** 株を台帳に書く（増減）。循環・自己保有・発行済を超える保有は断る */
export function moveShares(g: Game, c: Ctrl, o: string, t: string, dsh: number, cost: number, day: number): string | null {
  const st = g.s.corp!;
  if (o === t) return '自社の株は取得できません';
  if (dsh > 0 && (isAncestor(c, t, o))) return '親会社の株を子会社が持つことはできません（循環支配）';
  const te = entOf(st, t);
  if (!te) return '対象がありません';
  const tab = (st.own[t] ??= {});
  const h = tab[o];
  const now = h?.sh ?? 0;
  const next = now + dsh;
  if (next < -0.5) return '保有株が足りません';
  if (dsh > 0 && entSh(st, t) + dsh > sharesOut(g, te) + 0.5) return '発行済株式数を超えます';
  if (next <= 0.5) { delete tab[o]; if (!Object.keys(tab).length) delete st.own[t]; return null; }
  if (h) { if (dsh > 0) h.cost += cost; else h.cost *= next / Math.max(1, now); h.sh = Math.round(next); }
  else tab[o] = { sh: Math.round(next), cost, d: day };
  return null;
}
/** 法人の株数が変わったとき（分割・併合）に台帳の株数をそろえる */
export function scaleHolders(st: CorpState, t: string, k: number) {
  const tab = st.own[t];
  if (!tab) return;
  for (const h of Object.values(tab)) h.sh = k >= 1 ? Math.round(h.sh * k) : Math.floor(h.sh * k);
}
