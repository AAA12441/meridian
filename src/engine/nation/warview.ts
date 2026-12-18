// 国家運営モード：戦争の画面用の読み取り（v37）。状態を変えない・乱数を使わない。
// 戦況 War.score は攻撃側基準（−100〜100）。画面では必ず自国の側に直してから使う（保存値と講和の判定は元のまま）
import { provName, worldMap } from './data';
import { N, activeWars, clamp, deployable, leaderOf, powerEst, scoreFor, sideOf, warsOf } from './core';
import { avgDmg, reconRate, warCostMonth } from './economy';
import { frontPlan, provOrder, type FrontPlan } from './war';
import { ROLES, isCombat } from './arms/catalog';
import { armOf, availOf, coastal, equipFor, fuelLoad, liftF, theaterW } from './arms/force';
import { budgetOf } from './arms/prod';
import type { NationState, War, WarStance } from './types';

/** 優劣の7段階（拮抗を中心に両側3段階）。境界はここだけで決める */
export const STAND_AT = [10, 30, 60];
export const STAND_NAME = ['大幅に劣勢', '劣勢', 'やや劣勢', '拮抗', 'やや優勢', '優勢', '大幅に優勢'];
export const STAND_MARK = ['▼▼▼', '▼▼', '▼', '＝', '▲', '▲▲', '▲▲▲'];
/** lv：−3〜3 */
export function standing(sc: number): { lv: number; name: string; mark: string } {
  const a = Math.abs(sc), k = a >= STAND_AT[2] ? 3 : a >= STAND_AT[1] ? 2 : a >= STAND_AT[0] ? 1 : 0, lv = k === 0 ? 0 : sc < 0 ? -k : k;
  return { lv, name: STAND_NAME[lv + 3], mark: STAND_MARK[lv + 3] };
}
/** 自国から見た値に直す（防衛側は符号を反転）。当事国でなければ攻撃側基準のまま */
export const viewSign = (w: War, me: string) => (sideOf(w, me)?.side === 'def' ? -1 : 1);

export interface Cause { t: string; tone: 'pos' | 'neg' | 'neu' }
export interface Warn { id: string; t: string; act: string; go: string; lv: 2 | 3 }
export interface WarReport {
  mine: boolean; score: number; prev: number | null; delta: number | null; stand: ReturnType<typeof standing>;
  causes: Cause[]; warns: Warn[]; months: number; truceLeft: number | null; series: number[];
}
/** 戦況の要約：自国から見た優劣・前月差・変化の主因（最大3件。記録した計算値の差だけから作る）・警告 */
export function warReport(s: NationState, w: War, me: string): WarReport {
  const sg = viewSign(w, me), mine = !!sideOf(w, me), n = N(s, me);
  const ms = w.months, cur = ms[ms.length - 1], prv = ms[ms.length - 2];
  const score = sg * w.score;
  // 前月の記録がなければ「比較なし」（開戦の月は 0 からの変化）
  const prev = cur ? (prv ? sg * prv.score : cur.d !== undefined ? sg * (cur.score - cur.d) : null) : null;
  const delta = cur && prev !== null ? sg * cur.score - prev : null;
  const causes: Cause[] = [];
  const add = (t: string, tone: Cause['tone']) => { if (causes.length < 3 && !causes.some((c) => c.t === t)) causes.push({ t, tone }); };
  if (mine && cur?.k) {
    const k = cur.k, p = prv?.k;
    if (p) {
      const oc = k.oc - p.oc;
      if (oc < 0) add(`地域を${-oc}つ失った（占領された、または占領地を奪い返された）`, 'neg'); else if (oc > 0) add(`地域を${oc}つ押さえた`, 'pos');
      if (k.av < p.av - 0.03) add(`装備の稼働率が${(p.av * 100).toFixed(0)}%から${(k.av * 100).toFixed(0)}%に低下${k.fu < 1.2 ? `（燃料の備蓄 ${k.fu.toFixed(1)}か月分）` : n.arm && n.arm.rdy < 0.8 ? '（整備費の不足）' : ''}`, 'neg');
      else if (k.av > p.av + 0.03) add(`装備の稼働率が${(p.av * 100).toFixed(0)}%から${(k.av * 100).toFixed(0)}%に回復`, 'pos');
      if (k.am < 3 && k.am < p.am - 0.05) add(`弾薬の備蓄が${k.am.toFixed(1)}か月分に減り、戦力が下がった`, 'neg');
      if (k.f < p.f * 0.95) add(`相手との戦力比が${p.f.toFixed(2)}から${k.f.toFixed(2)}に低下`, 'neg'); else if (k.f > p.f * 1.05) add(`相手との戦力比が${p.f.toFixed(2)}から${k.f.toFixed(2)}に上昇`, 'pos');
      if (k.eq > p.eq + 1.5) add(`装備の指数が${p.eq.toFixed(0)}から${k.eq.toFixed(0)}に上がった（配備・補充）`, 'pos'); else if (k.eq < p.eq - 1.5) add(`装備の指数が${p.eq.toFixed(0)}から${k.eq.toFixed(0)}に下がった（損耗・稼働）`, 'neg');
      if (k.mo < p.mo - 3) add(`士気が${p.mo.toFixed(0)}から${k.mo.toFixed(0)}に低下`, 'neg');
    }
    if (k.ls > 0) add(`今月、装備を${k.ls}失った`, 'neg');
    if (k.f >= 1.15) add(`戦力は相手の${k.f.toFixed(2)}倍`, 'pos'); else if (k.f <= 0.87) add(`戦力は相手の${k.f.toFixed(2)}倍にとどまる`, 'neg');
  }
  // 記録した理由（戦闘の計算が残した事実）で足りない分を補う
  for (const t of cur?.why ?? []) add(t, 'neu');
  const warns: Warn[] = [];
  if (mine && w.end === null) {
    const cost = warCostMonth(s, n).total;
    if (n.stock.fuel < 1.5) warns.push({ id: 'fuel', lv: 3, t: `燃料の備蓄 ${n.stock.fuel.toFixed(1)}か月分（航空・車両・艦艇の稼働が下がります）`, act: '備蓄を確認', go: 'arms/stock' });
    if (n.stock.arms < 2) warns.push({ id: 'arms', lv: 3, t: `弾薬の備蓄 ${n.stock.arms.toFixed(1)}か月分（戦力が下がります）`, act: '備蓄を確認', go: 'arms/stock' });
    const lostProv = s.ctrl.filter((c, p) => s.owner[p] === me && c !== me).length;
    if (lostProv) warns.push({ id: 'occ', lv: 3, t: `自国の地域が${lostProv}つ占領されています`, act: '戦線を見る', go: 'front' });
    if (n.arm && n.arm.rdy < 0.75) warns.push({ id: 'rdy', lv: 2, t: `整備費が足りず、整備の水準が${(n.arm.rdy * 100).toFixed(0)}%です`, act: '軍備の負担を見る', go: 'arms' });
    if (cost > 0 && n.treasury < cost * 3 && n.debt / n.gdp > 1.2) warns.push({ id: 'money', lv: 2, t: `国庫が戦費の${(n.treasury / cost).toFixed(1)}か月分しかありません（債務はGDPの${((n.debt / n.gdp) * 100).toFixed(0)}%）`, act: '推奨対策を見る', go: 'supply' });
    if (n.exh > 60) warns.push({ id: 'exh', lv: 2, t: `戦争疲弊 ${n.exh.toFixed(0)}（支持率と士気が下がっています）`, act: '停戦・講和へ', go: 'peace' });
  }
  warns.sort((a, b) => b.lv - a.lv);
  return { mine, score, prev, delta, stand: standing(score), causes, warns, months: (w.end ?? s.m) - w.start, truceLeft: w.truce !== null && w.end === null ? Math.max(0, w.truce - s.m) : null, series: ms.map((m) => sg * m.score) };
}

export interface FrontUnit { id: string; name: string; role: string; unit: string; dep: number; oper: number; rate: number; why: string[]; lost: number; rep: number; reserve: number }
export interface FrontView extends FrontPlan { prov: number; provName: string; units: FrontUnit[]; eq: number; men: number; foeLo: number; foeHi: number; mineP: number }
/** 戦線の位置：相手の領土のうち、次に争う地域（自国が攻めている）か、自国の領土のうち争われている地域（攻められている）。地域の中心を使う */
export function frontProv(s: NationState, me: string, e: string): number {
  const mineHeld = provOrder(s, me, e, null).filter((p) => s.ctrl[p] === e);
  if (mineHeld.length) { const next = provOrder(s, me, e, null).find((p) => s.ctrl[p] === me); return next ?? mineHeld[mineHeld.length - 1]; }
  const ord = provOrder(s, e, me, null);
  if (ord.length) return ord.find((p) => s.ctrl[p] !== me) ?? ord[ord.length - 1];
  const own = provOrder(s, me, e, null);
  return own[0] ?? 0;
}
/** 戦線ごとの担当部隊（配分×配備数）・稼働・損失・相手の戦力の推定幅（情報の精度に応じた幅。実数は出さない） */
export function frontViews(s: NationState, w: War, me: string): FrontView[] {
  const st = sideOf(w, me);
  if (!st) return [];
  const n = N(s, me), nw = Math.max(1, warsOf(s, me).filter((x) => x.truce === null).length);
  return frontPlan(s, w, st).map((p) => {
    const tw = theaterW(p.th, coastal(me)), units: FrontUnit[] = [];
    for (const id in n.arm?.inv ?? {}) {
      const h = n.arm!.inv[id], m = armOf(s, id);
      if (!m || !isCombat(m) || tw[m.dom] <= 0 || h.n <= 0) continue;
      const av = availOf(n, m, h.ref ?? 0), dep = (h.dep * p.sh) / nw;
      units.push({ id, name: m.name, role: ROLES[m.role].name, unit: ROLES[m.role].unit, dep, oper: dep * av.rate, rate: av.rate, why: av.why, lost: st.eq?.[id] ?? 0, rep: h.rep, reserve: Math.max(0, h.n - h.dep - h.rep) });
    }
    units.sort((a, b) => b.oper - a.oper);
    const est = powerEst(s, me, p.e), prov = frontProv(s, me, p.e);
    return { ...p, prov, provName: provName(prov), units, eq: equipFor(s, n, p.th), men: (deployable(n) / nw) * p.sh, foeLo: est[0], foeHi: est[1], mineP: 0 };
  });
}

export interface NextMonth { cost: number; fuelUse: number; fuelIn: number; fuelAfter: number; armsAfter: number; fuelShort: boolean; armsShort: boolean; treAfter: number; notes: string[] }
/** 月を進める前の見通し：今の指示での戦費・燃料と弾薬の増減・不足の見込み（戦闘の計算と同じ係数） */
export function nextMonth(s: NationState, me: string): NextMonth {
  const n = N(s, me), ws = warsOf(s, me).filter((w) => w.truce === null), nw = Math.max(1, ws.length);
  const useF = (x: WarStance) => (x === 'push' ? 0.4 : x === 'defend' ? 0.2 : 0.28);
  let use = 0;
  for (const w of ws) { const st = sideOf(w, me)!, pl = frontPlan(s, w, st); const sum = pl.reduce((a, x) => a + x.sh, 0); use += (pl.reduce((a, x) => a + x.sh * useF(x.st), 0) + Math.max(0, 1 - sum) * 0.1) / nw; }
  const imp = (s.sanctions.some((x) => x.to === me) ? 0.04 : 0.13) * liftF(s, n) * ws.length;
  const fuelUse = use * fuelLoad(s, n), fuelAfter = clamp(n.stock.fuel - fuelUse + imp, 0, 12), armsAfter = clamp(n.stock.arms - use + imp * (0.4 + n.tech / 150), 0, 12);
  const cost = warCostMonth(s, n).total, notes: string[] = [];
  if (fuelAfter < 1.2) notes.push(`燃料が${fuelAfter.toFixed(1)}か月分になり、航空・車両・艦艇の稼働が下がる見込み`);
  if (armsAfter < 3) notes.push(`弾薬が${armsAfter.toFixed(1)}か月分になり、戦力が下がる見込み`);
  const b = budgetOf(s, n);
  if (b.r < 0.9) notes.push(`装備の維持費が枠の${(100 / Math.max(0.01, b.r)).toFixed(0)}%（整備の水準が下がります）`);
  return { cost, fuelUse, fuelIn: imp, fuelAfter, armsAfter, fuelShort: fuelAfter < 1.2, armsShort: armsAfter < 3, treAfter: n.treasury + (n.fin.rev - n.fin.exp), notes };
}

/** 終戦後のまとめ：得た・失った地域、総戦費、機種別の損耗、復興の見込み */
export function endSummary(s: NationState, w: War, me: string) {
  const st = sideOf(w, me), n = N(s, me);
  const cede = Object.entries(w.terms?.cede ?? {}).map(([p, to]) => ({ p: Number(p), to }));
  const dmg = avgDmg(s, me), rate = reconRate(s, n);
  return {
    gained: cede.filter((c) => c.to === me).map((c) => provName(c.p)), lost: cede.filter((c) => c.to !== me && sideOf(w, c.to) && st && sideOf(w, c.to)!.side !== st.side).map((c) => provName(c.p)),
    cost: st?.cost ?? 0, dead: st?.dead ?? 0, civ: st?.civ ?? 0, wounded: st?.wounded ?? 0,
    eq: Object.entries(st?.eq ?? {}).map(([id, k]) => ({ id, name: armOf(s, id)?.name ?? id, unit: armOf(s, id) ? ROLES[armOf(s, id)!.role].unit : '', k })).sort((a, b) => b.k - a.k),
    dmg, rate, months: (w.end ?? s.m) - w.start, score: scoreFor(w, me), atk: leaderOf(w, 'atk'), def: leaderOf(w, 'def'),
    // 被害が月に約 0.35〜1 ずつ直る（economy.reconMonth と同じ式の目安）
    reconMonths: dmg > 0.5 ? Math.ceil(dmg / Math.max(0.2, 0.35 + (n.bud.infra / 0.02) * 0.35 + (n.built.house ?? 0) * 0.1)) : 0,
  };
}
/** 選択中の戦争：前回の選択を優先し、終わっていたら残る戦争へ */
export function currentWar(s: NationState): War | null {
  const mine = activeWars(s).filter((w) => sideOf(w, s.player));
  if (!mine.length) return null;
  return mine.find((w) => w.id === s.ui?.war) ?? mine[0];
}
void worldMap;
