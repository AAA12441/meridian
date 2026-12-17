// 国家運営モード：国際緊張度（二国間・地域・世界の3つの範囲。0〜100）
// 出来事は固有のIDで一度だけ反映する。本来の変化と、範囲に収めた実際の変化を分けて記録する。
// 戦争の状態は別に管理する（緊張度100でも自動では開戦しない・緊張度が下がっても戦争は終わらない）
import { NDEF } from './data';
import { TENSION_EV, TUNE } from './content';
import { N, activeWars, alive, canReach, clamp, pk, power, sanctioned, sideOf, treaty, worldGdp } from './core';
import { NIDX, dist } from './data';
import type { NationState, TensionLog } from './types';

export const bi = (s: NationState, a: string, b: string) => s.bi[pk(a, b)] ?? 0;
export const rgOf = (id: string) => NDEF[id].region;

/** 波及の倍率：大国が関わると世界・地域への波及が増え、小さな国どうしの限定的な紛争では抑える。標準は1 */
export function spread(s: NationState, a: string, b: string): number {
  const wg = worldGdp(s) || 1;
  const share = (N(s, a).gdp + N(s, b).gdp) / wg;
  const big = Math.max(N(s, a).gdp, N(s, b).gdp) / wg;
  if (share < 0.03) return 0.5;
  if (big > 0.15 && share > 0.2) return 1.5;
  return 1;
}

export interface TensionEv { id: string; kind: string; a: string; b: string; note: string; mult?: number; d?: [number, number, number] }
/**
 * 出来事による変化を反映する。同じIDは二度反映しない（false を返す）。
 * 二国間は a–b の組だけ。地域は a と b の地域（同じなら1回）。世界は1回。
 */
export function applyTension(s: NationState, e: TensionEv): TensionLog | null {
  if (e.id in s.done) return null;
  s.done[e.id] = s.m;
  const d = e.d ?? TENSION_EV[e.kind] ?? [0, 0, 0];
  const m = e.mult ?? spread(s, e.a, e.b);
  const key = pk(e.a, e.b);
  const b0 = e.a === e.b ? 0 : s.bi[key] ?? 0;
  const b1 = clamp(b0 + d[0], 0, 100);
  if (e.a !== e.b) s.bi[key] = b1;
  const regs = [...new Set([rgOf(e.a), rgOf(e.b)])];
  const rgRaw = d[1] * m;
  const r0 = s.rg[regs[0]];
  for (const r of regs) s.rg[r] = clamp(s.rg[r] + rgRaw, 0, 100);
  const wdRaw = d[2] * m;
  const w0 = s.wd;
  s.wd = clamp(s.wd + wdRaw, 0, 100);
  const log: TensionLog = { id: e.id, m: s.m, kind: e.kind, a: e.a, b: e.b, note: e.note, bi: [d[0], b0, b1], rg: [rgRaw, r0, s.rg[regs[0]], regs[0]], wd: [wdRaw, w0, s.wd] };
  s.tlog.push(log);
  if (s.tlog.length > 400) s.tlog.splice(0, s.tlog.length - 400);
  return log;
}
/** 確定前の予測（状態は変えない） */
export function previewTension(s: NationState, kind: string, a: string, b: string, mult?: number) {
  const d = TENSION_EV[kind], m = mult ?? spread(s, a, b);
  const b0 = bi(s, a, b), r = rgOf(a), r2 = rgOf(b);
  return { mult: m, bi: [b0, clamp(b0 + d[0], 0, 100)], rg: [s.rg[r], clamp(s.rg[r] + d[1] * m, 0, 100)], rg2: r2 !== r ? [s.rg[r2], clamp(s.rg[r2] + d[1] * m, 0, 100)] : null, wd: [s.wd, clamp(s.wd + d[2] * m, 0, 100)] };
}

/** 継続中の危機による二国間の下限 */
export function biFloor(s: NationState, a: string, b: string): number {
  let f = 0;
  for (const w of activeWars(s)) {
    const x = sideOf(w, a), y = sideOf(w, b);
    if (x && y && x.side !== y.side) f = Math.max(f, w.truce !== null ? TUNE.floorTruce : TUNE.floorWar);
  }
  if (sanctioned(s, a, b) || sanctioned(s, b, a)) f = Math.max(f, TUNE.floorSanction);
  if (s.disputes.some((d) => (d.by === a && s.owner[d.prov] === b) || (d.by === b && s.owner[d.prov] === a))) f = Math.max(f, TUNE.floorDispute);
  return f;
}

/** 毎月の継続変化：戦争が続く組は上がり（上限つき）、平穏な組は下限まで少しずつ下がる */
export function tensionMonthly(s: NationState) {
  const ns = alive(s);
  const fighting = activeWars(s).filter((w) => w.truce === null);
  for (let i = 0; i < ns.length; i++) for (let j = i + 1; j < ns.length; j++) {
    const a = ns[i].id, b = ns[j].id, key = pk(a, b);
    const v = s.bi[key] ?? 0;
    const hot = fighting.some((w) => { const x = sideOf(w, a), y = sideOf(w, b); return !!x && !!y && x.side !== y.side; });
    if (hot) { s.bi[key] = clamp(v + TUNE.warMonthly[0], 0, 100); continue; }
    const f = Math.max(biFloor(s, a, b), structural(s, a, b));
    if (v > f) s.bi[key] = Math.max(f, v - TUNE.decay[0]);
    else if (v < f) s.bi[key] = Math.min(f, v + 0.4);
  }
  const perRg = s.rg.map(() => 0);
  for (const w of fighting) for (const r of new Set(w.sides.map((x) => rgOf(x.id)))) perRg[r]++;
  for (let r = 0; r < s.rg.length; r++) {
    // 地域の下限：その地域の国が抱える二国間緊張度の高いもの（上位3つの平均の4割）と、続いている戦争
    const top = ns.filter((n) => rgOf(n.id) === r).flatMap((n) => ns.filter((o) => o.id !== n.id).map((o) => s.bi[pk(n.id, o.id)] ?? 0)).sort((p, q) => q - p).slice(0, 6);
    const floor = Math.min(55, perRg[r] * 14 + (top.length ? (top.reduce((p, q) => p + q, 0) / top.length) * 0.5 : 0));
    if (perRg[r] > 0 && s.rg[r] < TUNE.warCapRg) s.rg[r] = Math.min(TUNE.warCapRg, s.rg[r] + TUNE.warMonthly[1] * perRg[r]);
    else if (s.rg[r] > floor) s.rg[r] = Math.max(floor, s.rg[r] - TUNE.decay[1]);
    else if (s.rg[r] < floor) s.rg[r] = Math.min(floor, s.rg[r] + 0.3);
    s.rg[r] = clamp(s.rg[r], 0, 100);
  }
  const wg = worldGdp(s) || 1;
  const bigWar = fighting.some((w) => w.sides.some((x) => N(s, x.id).gdp / wg > 0.12));
  const wFloor = Math.min(50, fighting.length * 4 + (bigWar ? 12 : 0) + (s.rg.reduce((p, q) => p + q, 0) / s.rg.length) * 0.5 + Math.max(...s.rg) * 0.25);
  if (fighting.length && s.wd < TUNE.warCapWd) s.wd = Math.min(TUNE.warCapWd, s.wd + TUNE.warMonthly[2] * fighting.length);
  else if (s.wd > wFloor) s.wd = Math.max(wFloor, s.wd - TUNE.decay[2]);
  else if (s.wd < wFloor) s.wd = Math.min(wFloor, s.wd + 0.2);
  s.wd = clamp(s.wd, 0, 100);
}

/** 構造的な緊張：領土問題・互いの評価の低さ・脅威の認識から決まる水準。会談や時間だけでは、原因を解かないかぎりここまでしか下がらない */
export function structural(s: NationState, a: string, b: string): number {
  if (!canReach(a, b)) return 0;
  const i = NIDX[a], j = NIDX[b];
  const disp = s.disputes.some((d) => (d.by === a && s.owner[d.prov] === b) || (d.by === b && s.owner[d.prov] === a)) ? 26 : 0;
  const ally = treaty(s, a, b, 'alliance') || treaty(s, a, b, 'defense') ? 30 : treaty(s, a, b, 'nap') ? 10 : 0;
  return clamp(disp + Math.max(0, -(s.op[i][j] + s.op[j][i]) / 2) * 0.4 + Math.max(s.threat[i][j], s.threat[j][i]) * 0.22 - ally - (treaty(s, a, b, 'trade') ? 4 : 0), 0, 72);
}

/** 評価・信頼・脅威の認識のゆっくりした変化（条約・緊張・戦力の差・距離から決まる水準へ、毎月1%ずつ） */
export function relationsMonthly(s: NationState) {
  const ns = alive(s);
  const pw: Record<string, number> = {};
  for (const n of ns) pw[n.id] = power(s, n);
  for (const a of ns) for (const b of ns) {
    if (a.id === b.id) continue;
    const i = NIDX[a.id], j = NIDX[b.id];
    const t = s.bi[pk(a.id, b.id)] ?? 0;
    const tr = treaty(s, a.id, b.id, 'alliance') ? 42 : treaty(s, a.id, b.id, 'defense') ? 32 : treaty(s, a.id, b.id, 'fta') ? 20 : treaty(s, a.id, b.id, 'trade') ? 14 : 0;
    const disp = s.disputes.some((d) => d.by === b.id && s.owner[d.prov] === a.id) ? 18 : 0;
    const opT = clamp(tr - t * 0.6 - disp - (sanctioned(s, b.id, a.id) ? 15 : 0) + a.coop * 8, -90, 80);
    s.op[i][j] += (opT - s.op[i][j]) * 0.012;
    const near = clamp(1 - dist(a.id, b.id) / 30, 0, 1);
    const thT = tr >= 32 ? 0 : clamp(near * 26 * (0.4 + b.aggr) * clamp(pw[b.id] / Math.max(1, pw[a.id]), 0.3, 2.2) + disp + t * 0.25, 0, 90);
    s.threat[i][j] += (thT - s.threat[i][j]) * 0.012;
    s.trust[i][j] += (clamp(45 + s.op[i][j] * 0.3 + (tr ? 8 : 0), 5, 95) - s.trust[i][j]) * 0.006;
  }
}
