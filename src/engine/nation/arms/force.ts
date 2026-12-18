// 国家運営モード：機種別の保有から「稼働数」と「装備の指数」を出す（v37）。
// mil.equip と機種別の性能の関係はここだけで決める：
//   稼働数＝配備数×稼働率（モデルの稼働点×整備の水準×燃料×改修中）
//   領域の戦力点＝Σ 稼働数×任務点×役割の重み → 兵力に対する充足 → 領域の指数（0〜100）
//   装備の指数（n.mil.equip）＝領域の指数を戦域の重みで合わせた値。戦闘の品質（core.quality）はこの値を1回だけ使う
// 研究を終えただけ・発注しただけ・予備に置いたままの兵器は戦力に入らない（配備した稼働数だけ）
import { ARM, ARM_MODELS, ROLES, isCombat, unitUpkeep, type ArmModel, type Dom, type RoleId } from './catalog';
import { clamp } from '../core';
import type { Nation, NationState } from '../types';

/** 型式未詳（資料の集計値のうち、型式に配分できない分）。役割ごとの中くらいの値（ゲームの設定） */
export const UNKNOWN: Record<string, ArmModel> = Object.fromEntries((['tank', 'ftr', 'esc', 'pat', 'mob', 'inf'] as RoleId[]).map((r) => {
  const same = ARM_MODELS.filter((m) => m.role === r);
  const med = (k: 'mis' | 'prot' | 'mob' | 'avail' | 'buy' | 'upk' | 'fuel') => { const a = same.map((m) => m[k]).sort((x, y) => x - y); return a[Math.floor(a.length * 0.3)] ?? 50; };
  const id = `u_${r}`;
  return [id, { id, name: `型式未詳（${ROLES[r].name}）`, role: r, dom: ROLES[r].dom, mis: med('mis'), prot: med('prot'), mob: med('mob'), avail: med('avail'), buy: med('buy'), upk: med('upk'), fuel: med('fuel'), gen: 2, generic: true } as ArmModel];
}));
/** モデルを引く（カタログ → 型式未詳 → 独自設計） */
export function armOf(s: NationState | null, id: string): ArmModel | undefined {
  const m = ARM[id] ?? UNKNOWN[id];
  if (m) return m;
  const d = s?.des?.[id];
  if (!d) return undefined;
  return designModel(d);
}
const DCACHE = new Map<string, ArmModel>();
/** 独自設計（ゲーム独自改良型）：基本型に選んだ方針の差を足す。別の id で保存し、元のモデルは変えない */
export const DESIGN_MODS: Record<string, { name: string; note: string; d: Partial<Record<'mis' | 'prot' | 'mob' | 'avail' | 'buy' | 'upk' | 'fuel', number>> }> = {
  power: { name: '火力・任務の強化', note: '任務 +5・調達 +12・維持 +8', d: { mis: 5, buy: 12, upk: 8 } },
  armor: { name: '防護の強化', note: '防護 +8・機動 −4・調達 +8・燃料 +6', d: { prot: 8, mob: -4, buy: 8, fuel: 6 } },
  light: { name: '軽量化', note: '機動 +6・燃料 −10・防護 −5', d: { mob: 6, fuel: -10, prot: -5 } },
  simple: { name: '整備の簡素化', note: '稼働 +6・維持 −10・任務 −3', d: { avail: 6, upk: -10, mis: -3 } },
  cheap: { name: '量産向けの簡略化', note: '調達 −15・任務 −4・防護 −3', d: { buy: -15, mis: -4, prot: -3 } },
};
export function designModel(d: NonNullable<NationState['des']>[string]): ArmModel {
  const key = `${d.id}:${d.base}:${d.mods.join(',')}:${d.name}`;
  let m = DCACHE.get(key);
  if (m) return m;
  const b = ARM[d.base];
  m = { ...b, id: d.id, name: d.name, base: d.base, by: d.by, generic: false };
  for (const k of d.mods) { const x = DESIGN_MODS[k]; if (x) for (const f in x.d) (m as unknown as Record<string, number>)[f] = clamp((m as unknown as Record<string, number>)[f] + (x.d as Record<string, number>)[f], 4, f === 'buy' || f === 'upk' || f === 'fuel' ? 260 : 100); }
  if (b.fuel === 0) m.fuel = 0;
  DCACHE.set(key, m);
  return m;
}

/** 海に面していない国（ゲームの単純化。艦艇の戦力を数えない。カスピ海に面する国は海上ありとする） */
const LANDLOCKED = new Set('AF,AD,AM,AT,BY,BT,BO,BW,BF,BI,CF,TD,CZ,ET,HU,KG,LA,LS,LI,LU,MW,ML,MD,MN,NP,NE,MK,PY,RW,SM,RS,SK,SS,SZ,CH,TJ,UG,UZ,VA,ZM,ZW'.split(','));
export const coastal = (id: string) => !LANDLOCKED.has(id);

/** 兵力1000人あたり、これだけの戦力点があれば充足1とみなす（ゲームの設定。初期の保有数の分布から決めた） */
export const NEED: Record<Dom, number> = { inf: 0.62, land: 3.4, air: 0.85, sea: 0.13 };
export type Theater = 'gen' | 'land' | 'sea';
export const THEATER_NAME: Record<Theater, string> = { gen: '総合', land: '陸続きの戦線', sea: '海をはさむ戦線' };
/** 戦域ごとの領域の重み。海のない戦線・海のない国では艦艇の直接の効果は0 */
export function theaterW(th: Theater, hasSea: boolean): Record<Dom, number> {
  if (th === 'land') return { inf: 0.27, land: 0.43, air: 0.3, sea: 0 };
  if (th === 'sea') return hasSea ? { inf: 0.12, land: 0.18, air: 0.35, sea: 0.35 } : { inf: 0.2, land: 0.3, air: 0.5, sea: 0 };
  return hasSea ? { inf: 0.2, land: 0.35, air: 0.3, sea: 0.15 } : { inf: 0.25, land: 0.42, air: 0.33, sea: 0 };
}

export interface AvailWhy { rate: number; base: number; why: string[] }
/** 稼働率（0〜1）と、標準より下がっている理由。稼働点は標準の条件での基準で、整備・燃料・改修を掛ける */
export function availOf(n: Nation, m: ArmModel, up = 0): AvailWhy {
  const a = n.arm!, why: string[] = [];
  let r = m.avail / 100;
  if (a.rdy < 0.97) { r *= a.rdy; why.push(`整備費の不足（整備の水準 ${(a.rdy * 100).toFixed(0)}%）`); }
  if (m.fuel > 0) { const f = clamp(0.4 + n.stock.fuel / 2, 0.4, 1); if (f < 0.999) { r *= f; why.push(`燃料の備蓄が少ない（${n.stock.fuel.toFixed(1)}か月分）`); } }
  if (up > 0) { r *= 0.8; why.push('改修中（一部が工場にある）'); }
  return { rate: r, base: m.avail / 100, why };
}
/** 改修の段階を入れた任務点 */
export const misOf = (m: ArmModel, up = 0) => Math.min(100, m.mis + 3 * up);

export interface DomStat { units: number; dep: number; oper: number; pts: number; fill: number; idx: number; q: number; mob: number; prot: number }
/** crew＝車両・航空・艦艇を動かす人員。crewInf＝歩兵装備を持たせる人数（千人分×1000） */
export interface ForceView { dom: Record<Dom, DomStat>; lift: number; intel: number; upNeed: number; crew: number; crewInf: number }
/** 領域ごとの保有・配備・稼働・戦力点・充足・指数。状態は変えない */
export function forceView(s: NationState | null, n: Nation): ForceView {
  const z = (): DomStat => ({ units: 0, dep: 0, oper: 0, pts: 0, fill: 0, idx: 0, q: 0, mob: 0, prot: 0 });
  const dom: Record<Dom, DomStat> = { inf: z(), land: z(), air: z(), sea: z() };
  let lift = 0, intel = 0, upNeed = 0, crew = 0, crewInf = 0;
  const a = n.arm;
  if (a) for (const id in a.inv) {
    const h = a.inv[id], m = armOf(s, id);
    if (!m || h.n <= 0) continue;
    const role = ROLES[m.role], d = dom[m.dom];
    const av = availOf(n, m, h.ref ?? 0).rate, oper = h.dep * av;
    upNeed += (h.dep + (h.n - h.dep) * 0.35) * unitUpkeep(m);
    if (m.dom === 'inf') crewInf += h.dep * role.crew; else crew += h.dep * role.crew;
    d.units += h.n;
    if (role.sup === 'lift') lift += oper * (m.mis / 100) * (m.role === 'util' ? 0.02 : 1);
    if (role.sup === 'intel') intel += oper * (m.mis / 100);
    if (!isCombat(m)) continue;
    const p = oper * (misOf(m, h.up) / 100) * role.pw;
    d.dep += h.dep; d.oper += oper; d.pts += p; d.q += p * misOf(m, h.up); d.mob += p * m.mob; d.prot += p * m.prot;
  }
  const k = Math.max(1, n.mil.active / 1000);
  for (const dk of ['inf', 'land', 'air', 'sea'] as Dom[]) {
    const d = dom[dk];
    d.fill = d.pts / (k * NEED[dk]);
    d.idx = 100 * (1 - Math.exp(-1.6 * d.fill));
    if (d.pts > 0) { d.q /= d.pts; d.mob /= d.pts; d.prot /= d.pts; } else { d.q = 0; d.mob = 50; d.prot = 50; }
  }
  return { dom, lift: lift / k, intel: intel / k, upNeed, crew, crewInf };
}
/** 装備の指数（0〜100）。戦域の重みで領域の指数を合わせる */
export function equipFrom(fv: ForceView, id: string, th: Theater = 'gen'): number {
  const w = theaterW(th, coastal(id));
  let v = 0;
  for (const d of ['inf', 'land', 'air', 'sea'] as Dom[]) v += w[d] * fv.dom[d].idx;
  return clamp(v, 3, 98);
}
// 同じ月の中で何度も使うので、国ごとに覚えておく（保存しない。兵器の操作のたびに捨てる）
const FV = new WeakMap<Nation, { key: string; fv: ForceView }>();
const NREV = new WeakMap<Nation, number>();
const fvKey = (n: Nation) => `${n.arm!.rdy.toFixed(3)}|${n.stock.fuel.toFixed(2)}|${Math.round(n.mil.active)}|${ARMREV.v}|${NREV.get(n) ?? 0}`;
export const ARMREV = { v: 0 };
/** 保有・配備が変わったら呼ぶ（その国だけ。国を省くと全部の国の計算を捨てる） */
export const touchArms = (n?: Nation) => { if (n) NREV.set(n, (NREV.get(n) ?? 0) + 1); else ARMREV.v++; };
export function fvOf(s: NationState | null, n: Nation): ForceView {
  const key = fvKey(n), c = FV.get(n);
  if (c && c.key === key) return c.fv;
  const fv = forceView(s, n);
  FV.set(n, { key, fv });
  return fv;
}
export const equipFor = (s: NationState | null, n: Nation, th: Theater = 'gen') => (n.arm ? equipFrom(fvOf(s, n), n.id, th) : n.mil.equip);
/** 装備の指数を n.mil.equip に写す（月次と、兵器の操作の直後） */
export function syncEquip(s: NationState | null, n: Nation) { if (n.arm) n.mil.equip = equipFor(s, n, 'gen'); }
/** 攻める方針での機動の効き（0.9〜1.1）と、損耗に対する防護の効き（0.7〜1.3） */
export function mobProt(s: NationState | null, n: Nation, th: Theater): { mob: number; prot: number } {
  if (!n.arm) return { mob: 1, prot: 1 };
  const fv = fvOf(s, n), w = theaterW(th, coastal(n.id));
  let mb = 0, pr = 0, tw = 0;
  for (const d of ['inf', 'land', 'air', 'sea'] as Dom[]) if (fv.dom[d].pts > 0) { mb += w[d] * fv.dom[d].mob; pr += w[d] * fv.dom[d].prot; tw += w[d]; }
  if (!tw) return { mob: 1, prot: 1 };
  return { mob: 0.9 + 0.2 * clamp(mb / tw / 100, 0, 1), prot: 1.3 - 0.6 * clamp(pr / tw / 100, 0, 1) };
}
/** 輸送（補給が届く量を増やす 1〜1.5）・情報（戦力 +0〜4%） */
export const liftF = (s: NationState | null, n: Nation) => (n.arm ? 1 + 0.5 * clamp(fvOf(s, n).lift / 0.12, 0, 1) : 1);
export const intelF = (s: NationState | null, n: Nation) => (n.arm ? 1 + 0.04 * clamp(fvOf(s, n).intel / 0.03, 0, 1) : 1);
/** 燃料の減り方の係数（配備した機種の燃料の指数から。0.6〜1.5） */
export function fuelLoad(s: NationState | null, n: Nation): number {
  const a = n.arm;
  if (!a) return 1;
  let w = 0, f = 0;
  for (const id in a.inv) { const h = a.inv[id], m = armOf(s, id); if (!m || !h.dep || !isCombat(m)) continue; const p = h.dep * ROLES[m.role].pw * (ROLES[m.role].cost / 1e9); w += p; f += p * m.fuel; }
  return w ? clamp(0.3 + (f / w) / 100 * 0.85, 0.6, 1.5) : 0.6;
}
/** 配備の平均の稼働率（戦力点の重み。表示と月の記録に使う） */
export function avgAvail(s: NationState | null, n: Nation): number {
  const fv = fvOf(s, n);
  let dep = 0, oper = 0;
  for (const d of ['inf', 'land', 'air', 'sea'] as Dom[]) { dep += fv.dom[d].dep; oper += fv.dom[d].oper; }
  return dep ? oper / dep : 1;
}
