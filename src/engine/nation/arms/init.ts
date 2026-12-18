// 国家運営モード：開始時の保有装備を作る（v37）。乱数は使わない（同じ国・同じ兵力なら同じ編成）
// 元にするもの：①国別の収録候補（付録A）②本編の軍事統計の参照表 MIL_REF_ROWS の集計値（読むだけ。書き換えない）③兵力・これまでの装備の指数
// ・集計値がある分類（戦車・戦闘機・艦艇）は、配分したあとの総数を集計値に合わせる（src＝'r'）。型式に配分できない分は「型式未詳」
// ・「?」は不明＝ゲーム推定で作る（src＝'e'。画面に「ゲーム推定」）。「-」と 0 は作らない
// ・戦車総数と主力戦車（内数）は足さない。戦闘機の集計から輸送機・ヘリを作らない（別にゲーム推定）
// ・警備中心の国には常備軍の装備を作らない（警備・救難の装備だけを別に数える）
import { MIL_REF_ROWS } from '../../wx/geopolitics/military/ref';
import { NATION_ARMS, ROLES, isCombat, unitUpkeep, type ArmModel, type Dom, type RoleId } from './catalog';
import { NEED, UNKNOWN, armOf, syncEquip, touchArms } from './force';
import type { ArmHold, Nation, NationArm, NationState } from '../types';

export const ARMS_VER = 1;
type Cell = number | '?' | '-';
const cell = (t: string): Cell => (t === '?' ? '?' : t === '-' || t === '' ? '-' : Number(t));
/** 参照表の集計値（戦車＝総数G、無ければ主力戦車。戦闘機。艦艇） */
export const MIL_AGG: Record<string, { tank: Cell; ftr: Cell; nav: Cell }> = (() => {
  const o: Record<string, { tank: Cell; ftr: Cell; nav: Cell }> = {};
  for (const l of MIL_REF_ROWS.trim().split('\n')) {
    const f = l.split('|');
    const g = cell(f[5]), mbt = cell(f[6]);
    o[f[0]] = { tank: typeof g === 'number' ? g : mbt, ftr: cell(f[7]), nav: cell(f[8]) };
  }
  return o;
})();

/** 艦艇の集計値を役割へ配る上限（残りは型式未詳。ゲームの設定） */
const NAV_CAP: Partial<Record<RoleId, number>> = { cv: 0.025, aaw: 0.14, sub: 0.14, esc: 0.25, lift: 0.04, pat: 0.3 };
/** ゲーム推定の基本の比（領域ごとの役割の割合） */
const EST: Record<Dom, Partial<Record<RoleId, number>>> = {
  inf: { inf: 1, grd: 0.05 },
  land: { tank: 1, mob: 1.2, ifv: 0.5, art: 0.35, util: 1 },
  air: { ftr: 1, cas: 0.12, hel: 0.3, tpt: 0.08, rec: 0.04 },
  sea: { esc: 1, aaw: 0.25, sub: 0.35, cv: 0.03, lift: 0.08, pat: 0.8 },
};
const EST_BASE: Record<Dom, number> = { inf: 1, land: 1, air: 0.35, sea: 0.12 };

/** 役割の合計を、候補のモデルへ配る（高い機種ほど少ない。合計は必ず total に一致） */
function split(total: number, models: ArmModel[]): number[] {
  const t = Math.round(total);
  if (!models.length || t <= 0) return models.map(() => 0);
  const w = models.map((m) => Math.pow(1 / Math.max(4, m.buy), 1.5)), sw = w.reduce((a, b) => a + b, 0);
  const raw = w.map((x) => (x / sw) * t), out = raw.map(Math.floor);
  let left = t - out.reduce((a, b) => a + b, 0);
  const ord = raw.map((x, i) => [x - Math.floor(x), i] as [number, number]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; left > 0; k++, left--) out[ord[k % ord.length][1]]++;
  return out;
}
const domIdx = (pts: number, active: number, d: Dom) => 100 * (1 - Math.exp(-1.6 * (pts / (Math.max(1, active / 1000) * NEED[d]))));
const ptsOf = (m: ArmModel, n: number) => n * (m.avail / 100) * (m.mis / 100) * ROLES[m.role].pw;

export interface InitNote { dom: Dom; role: RoleId; total: number; src: 'r' | 'e' }
/**
 * 保有装備を作る。e0＝合わせたい装備の指数（新規：国の豊かさと兵力からの初期値。旧セーブ：いまの値）。
 * match＝true（旧セーブの移行）は集計値の分も含めて全体を e0 に合わせる（進行中の戦況を変えないため）
 */
export function buildArms(n: Nation, e0: number, match = false): { arm: NationArm; notes: InitNote[] } {
  const def = NATION_ARMS[n.id], agg = MIL_AGG[n.id] ?? { tank: '?', ftr: '?', nav: '?' };
  const inv: Record<string, ArmHold> = {}, notes: InitNote[] = [];
  const arm: NationArm = { inv, orders: [], fund: 0, rdy: 1, auto: { buy: true, dep: true }, tre: false, lost: {}, v: ARMS_VER };
  if (!def) return { arm, notes };
  const cand = def.all.map((id) => armOf(null, id)!).filter(Boolean);
  const byRole = (r: RoleId) => cand.filter((m) => m.role === r);
  const put = (m: ArmModel, k: number, src: 'r' | 'e') => { if (k > 0) { const h = (inv[m.id] ??= { n: 0, dep: 0, rep: 0, src }); h.n += k; h.dep += k; } };
  const active = n.mil.active;
  if (def.guard || active <= 0) {
    // 警備中心：常備軍なし。警備・救難の装備だけ（戦力に数えない役割）
    const k = Math.max(1, Math.round(n.pop / 2e6));
    for (const m of cand) if (!isCombat(m)) put(m, m.role === 'grd' ? k : m.role === 'pat' ? Math.max(1, Math.round(k / 2)) : Math.max(1, k), 'e');
    return { arm, notes };
  }
  const base = active / 1000;
  for (const d of ['inf', 'land', 'air', 'sea'] as Dom[]) {
    // 集計値で決まる役割
    const fixed: [ArmModel, number][] = [], est: [RoleId, ArmModel[]][] = [];
    const fix = (r: RoleId, total: number) => {
      const ms = byRole(r);
      if (ms.length) split(total, ms).forEach((k, i) => fixed.push([ms[i], k])); else if (total > 0 && UNKNOWN[`u_${r}`]) fixed.push([UNKNOWN[`u_${r}`], Math.round(total)]);
      notes.push({ dom: d, role: r, total: Math.round(total), src: 'r' });
    };
    const fixedRoles = new Set<RoleId>();
    if (d === 'land' && typeof agg.tank === 'number') { fix('tank', agg.tank); fixedRoles.add('tank'); }
    if (d === 'air' && typeof agg.ftr === 'number') { fix('ftr', agg.ftr); fixedRoles.add('ftr'); }
    if (d === 'sea' && typeof agg.nav === 'number') {
      let left = agg.nav;
      for (const r of ['cv', 'aaw', 'sub', 'esc', 'lift', 'pat'] as RoleId[]) {
        fixedRoles.add(r);
        const ms = byRole(r);
        if (!ms.length) continue;
        const k = Math.min(left, r === 'cv' ? Math.max(agg.nav >= 30 ? 1 : 0, Math.round(agg.nav * NAV_CAP[r]!)) : Math.round(agg.nav * NAV_CAP[r]!));
        split(k, ms).forEach((q, i) => fixed.push([ms[i], q])); left -= k;
      }
      if (left > 0) fixed.push([UNKNOWN.u_pat, left]);
      notes.push({ dom: d, role: 'esc', total: agg.nav, src: 'r' });
    }
    // 集計値が「-」（対象外）・0 の分類は作らない。「?」はゲーム推定
    const skip = (r: RoleId) => (d === 'land' && r === 'tank' && agg.tank === '-') || (d === 'air' && r === 'ftr' && agg.ftr === '-') || (d === 'sea' && agg.nav === '-');
    for (const r in EST[d]) { const rr = r as RoleId; if (fixedRoles.has(rr) || skip(rr)) continue; const ms = byRole(rr); if (ms.length) est.push([rr, ms]); }
    const fixedPts = fixed.reduce((a, [m, k]) => a + ptsOf(m, k), 0);
    // 集計値のある分類（戦車・戦闘機）があれば、ほかの役割はその数に対する比で作る（指数に合わせて水増ししない）
    const main = d === 'land' && typeof agg.tank === 'number' ? agg.tank : d === 'air' && typeof agg.ftr === 'number' ? agg.ftr : 0;
    const tot = (r: RoleId, x: number) => (main > 0 ? main * EST[d][r]! * (match ? x : 1) : base * EST_BASE[d] * EST[d][r]! * x);
    const estAt = (x: number) => est.map(([r, ms]) => { const v = tot(r, x); return split(Math.max(v >= 0.5 ? 1 : 0, v), ms).map((k, i) => [ms[i], k] as [ArmModel, number]); }).flat();
    const idxAt = (x: number, fx: number) => domIdx(fixedPts * fx + estAt(x).reduce((a, [m, k]) => a + ptsOf(m, k), 0), active, d);
    // 推定分の倍率 x を、領域の指数が e0 に近づくように決める（二分法）。歩兵装備は兵力の数まで。集計値の分は新規では動かさない
    let x = 1;
    if (match || main <= 0) {
      let lo = 0.1, hi = d === 'inf' ? 1 : match ? 8 : 3;
      for (let i = 0; i < 18; i++) { const mid = (lo + hi) / 2; if (idxAt(mid, match ? mid : 1) < e0) lo = mid; else hi = mid; }
      x = (lo + hi) / 2;
    }
    for (const [m, k] of fixed) put(m, match ? Math.round(k * x) : k, match ? 'e' : 'r');
    for (const [m, k] of estAt(x)) put(m, k, 'e');
    for (const [r] of est) notes.push({ dom: d, role: r, total: 0, src: 'e' });
  }
  // 整備の水準：はじめから、予算で維持できる水準にしておく
  let up = 0;
  for (const id in inv) up += inv[id].n * unitUpkeep(armOf(null, id)!);
  const bud = n.bud.defense * n.gdp * UPKEEP_SHARE;
  arm.rdy = up > 0 ? 0.35 + 0.65 * Math.min(1, bud / up) : 1;
  return { arm, notes };
}
/** 防衛予算のうち、装備の維持と調達に回る割合（残りは人件費など。ゲームの設定） */
export const UPKEEP_SHARE = 0.5;

/** 国に保有装備を付ける（まだ無い国だけ。旧セーブの読み込みでも1回だけ） */
export function ensureArms(s: NationState, n: Nation, match: boolean) {
  if (n.arm) return;
  n.arm = buildArms(n, n.mil.equip, match).arm;
  touchArms(n);
  if (!match) syncEquip(s, n);
}
