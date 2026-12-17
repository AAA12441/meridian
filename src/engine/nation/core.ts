// 国家運営モード：状態を読む・書く共通の小さな関数（国・組・条約・戦争・戦力・記録）
import { SeededRng } from '../rng';
import { NIDX, worldMap, provsOf, dist } from './data';
import { POL, RES, BLD, type Mods } from './content';
import type { Nation, NationState, Treaty, TreatyKind, War, WarSide, NewsItem, Pending } from './types';

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : Number.isFinite(v) ? v : lo);
export const N = (s: NationState, id: string): Nation => s.nations[NIDX[id]];
export const alive = (s: NationState) => s.nations.filter((n) => n.alive);
export const pk = (a: string, b: string) => (NIDX[a] < NIDX[b] ? `${a}-${b}` : `${b}-${a}`);
export const ym = (m: number) => ({ y: Math.floor(m / 12) + 1, mo: (m % 12) + 1 });
export const ymLabel = (m: number) => { const d = ym(m); return `${d.y}年目${d.mo}月`; };

/** 乱数：状態に保存した sfc32 を1回進める（同じシードと同じ操作で同じ結果になる） */
export function rnd(s: NationState): number {
  const r = new SeededRng(s.rs);
  const v = r.next();
  s.rs = r.s;
  return v;
}
export const rndInt = (s: NationState, n: number) => Math.floor(rnd(s) * n);
export const pickR = <T>(s: NationState, a: readonly T[]): T => a[rndInt(s, a.length)];

// ───── 評価（国ごとに相手への評価を持つ）
export const op = (s: NationState, a: string, b: string) => s.op[NIDX[a]][NIDX[b]];
export const trust = (s: NationState, a: string, b: string) => s.trust[NIDX[a]][NIDX[b]];
export const threat = (s: NationState, a: string, b: string) => s.threat[NIDX[a]][NIDX[b]];
/** 評価の値は 0.01 刻みにそろえる（セーブで整数の表に詰めても値が変わらないように） */
export const q2 = (v: number) => Math.round(v * 100) / 100 || 0;
export function addOp(s: NationState, a: string, b: string, d: number) { const r = s.op[NIDX[a]]; r[NIDX[b]] = q2(clamp(r[NIDX[b]] + d, -100, 100)); }
export function addTrust(s: NationState, a: string, b: string, d: number) { const r = s.trust[NIDX[a]]; r[NIDX[b]] = q2(clamp(r[NIDX[b]] + d, 0, 100)); }
export function addThreat(s: NationState, a: string, b: string, d: number) { const r = s.threat[NIDX[a]]; r[NIDX[b]] = q2(clamp(r[NIDX[b]] + d, 0, 100)); }

// ───── 条約・制裁
export const treatiesOf = (s: NationState, a: string, b?: string) => s.treaties.filter((t) => (t.a === a || t.b === a) && (!b || t.a === b || t.b === b));
// 条約の索引（194か国で条約が千件を超えるので、組と種類から引けるようにする。配列が変わったら作り直す。保存しない）
const TIX = new WeakMap<NationState, { arr: Treaty[]; len: number; ver: number; map: Map<string, Treaty> }>();
let treatyVer = 0;
/** 条約の中身（a・b・種類）を直接書き換えたときに呼ぶ */
export const touchTreaties = () => { treatyVer++; };
function tix(s: NationState) {
  let x = TIX.get(s);
  if (!x || x.arr !== s.treaties || x.len !== s.treaties.length || x.ver !== treatyVer) {
    const map = new Map<string, Treaty>();
    for (const t of s.treaties) { const k = `${pk(t.a, t.b)}:${t.kind}`; if (!map.has(k)) map.set(k, t); }
    x = { arr: s.treaties, len: s.treaties.length, ver: treatyVer, map };
    TIX.set(s, x);
  }
  return x.map;
}
export const treaty = (s: NationState, a: string, b: string, kind: TreatyKind): Treaty | undefined => tix(s).get(`${pk(a, b)}:${kind}`);
export const partners = (s: NationState, a: string, kinds: TreatyKind[]) => s.treaties.filter((t) => kinds.includes(t.kind) && (t.a === a || t.b === a)).map((t) => (t.a === a ? t.b : t.a)).filter((id) => N(s, id).alive);
export function addTreaty(s: NationState, kind: TreatyKind, a: string, b: string, months = 0): Treaty {
  const old = treaty(s, a, b, kind);
  if (old) { old.end = months ? s.m + months : 0; return old; }
  const t: Treaty = { id: ++s.ids, kind, a, b, start: s.m, end: months ? s.m + months : 0 };
  s.treaties.push(t);
  return t;
}
export function dropTreaty(s: NationState, a: string, b: string, kind: TreatyKind) { s.treaties = s.treaties.filter((t) => !(t.kind === kind && ((t.a === a && t.b === b) || (t.a === b && t.b === a)))); }
export const sanctioned = (s: NationState, from: string, to: string) => s.sanctions.some((x) => x.from === from && x.to === to);
export const TREATY_NAME: Record<TreatyKind, string> = { alliance: '同盟', defense: '防衛条約', nap: '不可侵条約', trade: '貿易協定', fta: '自由貿易協定', truce: '休戦条約', research: '共同研究' };

// ───── 戦争
export const activeWars = (s: NationState) => s.wars.filter((w) => w.end === null);
export const sideOf = (w: War, id: string): WarSide | undefined => w.sides.find((x) => x.id === id);
export const warsOf = (s: NationState, id: string) => activeWars(s).filter((w) => sideOf(w, id));
export const atWar = (s: NationState, a: string, b: string): War | undefined => activeWars(s).find((w) => { const x = sideOf(w, a), y = sideOf(w, b); return !!x && !!y && x.side !== y.side; });
export const leaderOf = (w: War, side: 'atk' | 'def') => w.sides.find((x) => x.side === side)!.id;
export const enemiesIn = (w: War, id: string) => { const me = sideOf(w, id); return me ? w.sides.filter((x) => x.side !== me.side).map((x) => x.id) : []; };
/** その国から見た戦況（＋は優勢） */
export const scoreFor = (w: War, id: string) => (sideOf(w, id)?.side === 'atk' ? w.score : -w.score);

// ───── 政策・研究・建設の効果の合計（効果の遅れを過ぎたものだけ）
export function mods(s: NationState, n: Nation): Required<Mods> {
  const z: Required<Mods> = { growth: 0, happy: 0, appr: 0, stab: 0, infl: 0, unemp: 0, edu: 0, health: 0, infra: 0, tech: 0, pop: 0, def: 0, exh: 0, rev: 0, dip: 0, recon: 0, res: 0 };
  const add = (fx: Mods, k = 1) => { for (const key in fx) z[key as keyof Mods] += (fx[key as keyof Mods] ?? 0) * k; };
  for (const id in n.pol) { const p = POL[id]; if (p && s.m - n.pol[id] >= p.lag) add(p.fx); }
  for (const id in n.res) if (n.res[id] >= 1 && RES[id]) add(RES[id].fx);
  for (const id in n.built) if (BLD[id]) add(BLD[id].fx, n.built[id]);
  return z;
}
/** 政策・建設の維持費（年額のGDP比） */
export function upkeep(n: Nation): number {
  let c = 0;
  for (const id in n.pol) c += POL[id]?.cost ?? 0;
  for (const id in n.built) c += (BLD[id]?.upkeep ?? 0) * n.built[id];
  return c;
}

// ───── 戦力
export const MOB_SHARE = [0, 0.4, 0.9];
/** 動員の準備が済んだ段階 */
export const mobNow = (n: Nation) => n.mob;
export const quality = (n: Nation, defMod = 0) => (0.4 + n.mil.train / 100) * (0.4 + clamp(n.mil.equip + defMod, 0, 100) / 100);
/** 動かせる人員（常備の7割＋動員した予備役） */
export const deployable = (n: Nation) => n.mil.active * 0.7 + n.mil.reserve * MOB_SHARE[n.mob];
/** 総合の戦力の指数（平時の比較用） */
export function power(s: NationState, n: Nation): number {
  if (!n.alive) return 0;
  return (n.mil.active + n.mil.reserve * 0.35) * quality(n, mods(s, n).def) * Math.pow(n.gdp / 1e14, 0.15);
}
/** 相手の戦力の推定（幅）。関係が近いほど幅が狭い。乱数は使わない（組ごとに決まったずれ） */
export function powerEst(s: NationState, me: string, other: string): [number, number] {
  const p = power(s, N(s, other));
  const close = treaty(s, me, other, 'alliance') || treaty(s, me, other, 'defense') ? 0.06 : 0.2;
  const h = ((NIDX[me] * 37 + NIDX[other] * 91) % 17) / 17 - 0.5;
  return [p * (1 - close + h * close * 0.6), p * (1 + close + h * close * 0.6)];
}
export const ownProvs = (s: NationState, id: string) => provsOf(id).filter((p) => s.owner[p] === id);
export const heldProvs = (s: NationState, id: string) => s.ctrl.map((c, p) => (c === id ? p : -1)).filter((p) => p >= 0);
export const worldGdp = (s: NationState) => alive(s).reduce((a, n) => a + n.gdp, 0);
// 月の処理の中で何度も使う世界のGDP（月の初めに sim が決める。保存しない）
const WG = new WeakMap<NationState, { m: number; v: number }>();
export const setWorldGdpCache = (s: NationState) => { WG.set(s, { m: s.m, v: worldGdp(s) }); };
const worldGdpC = (s: NationState) => { const c = WG.get(s); return c && c.m === s.m ? c.v : worldGdp(s); };
/** 貿易の依存度（a の経済が b との貿易にどれだけ頼るか 0〜1。距離・相手の経済規模・協定から決まる） */
export function tradeDep(s: NationState, a: string, b: string): number {
  const nb = N(s, b);
  if (!nb.alive || a === b) return 0;
  const d = dist(a, b);
  let v = (nb.gdp / worldGdpC(s)) * (22 / (8 + d)) * 0.9;
  if (treaty(s, a, b, 'fta')) v *= 1.6; else if (treaty(s, a, b, 'trade')) v *= 1.3;
  if (sanctioned(s, a, b) || sanctioned(s, b, a) || atWar(s, a, b)) v *= 0.1;
  return clamp(v, 0, 0.6);
}
let REACH: Set<string> | null = null, NEIGH: Set<string> | null = null;
function sets() { if (!REACH) { const m = worldMap(); REACH = new Set(); NEIGH = new Set(); for (const a in m.reach) for (const b of m.reach[a]) REACH.add(`${a}|${b}`); for (const a in m.nadj) for (const b of m.nadj[a]) NEIGH.add(`${a}|${b}`); } }
export const isNeighbor = (a: string, b: string) => { sets(); return NEIGH!.has(`${a}|${b}`); };
export const canReach = (a: string, b: string) => { sets(); return REACH!.has(`${a}|${b}`); };

// ───── 記録
export function news(s: NationState, t: string, cat: NewsItem['cat'], lv: 1 | 2 | 3 = 1, who?: string) {
  s.news.push({ m: s.m, t, cat, lv, who });
  if (s.news.length > 260) s.news.splice(0, s.news.length - 260);
}
export function hist(s: NationState, t: string, kind: string, ref?: string) {
  s.hist.push({ m: s.m, t, kind, ref });
  // 長期：古い分は重要な事件（戦争・講和・政権・国家）だけ残す
  if (s.hist.length > 900) s.hist = s.hist.filter((h, i) => i >= s.hist.length - 500 || /war|peace|leader|nation|treaty/.test(h.kind));
}
export const nm = (s: NationState, id: string) => N(s, id).name;

// ───── 国庫の一時的な出入り（月の途中の操作。次の決算で内訳に入り、国庫の照合に使う）
export function pay(n: Nation, amt: number, key: string) {
  if (!(amt > 0)) return;
  n.one['exp:' + key] = (n.one['exp:' + key] ?? 0) + amt;
  n.treasury -= amt;
  if (n.treasury < 0) { n.one.borrow = (n.one.borrow ?? 0) - n.treasury; n.debt -= n.treasury; n.treasury = 0; }
}
export function earn(n: Nation, amt: number, key: string) {
  if (!(amt > 0)) return;
  n.one['rev:' + key] = (n.one['rev:' + key] ?? 0) + amt;
  n.treasury += amt;
}
export function addPending(s: NationState, p: Omit<Pending, 'id' | 'm'>): Pending {
  const x: Pending = { ...p, id: ++s.ids, m: s.m };
  s.pending.push(x);
  return x;
}
export const cdLeft = (s: NationState, key: string) => Math.max(0, (s.cd[key] ?? 0) - s.m);
export const setCd = (s: NationState, key: string, months: number) => { s.cd[key] = s.m + months; };
