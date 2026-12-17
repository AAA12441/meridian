// 国家運営モード：国際緊張度（二国間・地域・世界の3つの範囲。0〜100）
// 出来事は固有のIDで一度だけ反映する。本来の変化と、範囲に収めた実際の変化を分けて記録する。
// 戦争の状態は別に管理する（緊張度100でも自動では開戦しない・緊張度が下がっても戦争は終わらない）
import { NDEF } from './data';
import { TENSION_EV, TUNE } from './content';
import { N, activeWars, addOp, alive, canReach, clamp, hist, news, pk, q2, rnd, power, sanctioned, sideOf, treaty, worldGdp } from './core';
import { NATIONS, NIDX, dist, provName, provsOf, worldMap } from './data';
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

// ───── 毎月の処理を194か国でも速く回すための表（国の番号 i*国数+j で引く。保存しない）
const NN = () => NATIONS.length;
let NEAR: Float32Array | null = null, REACH_IJ: Int32Array | null = null, CANR: Uint8Array | null = null;
function statics() {
  if (NEAR) return;
  const n = NN(), m = worldMap();
  NEAR = new Float32Array(n * n); CANR = new Uint8Array(n * n);
  const rs: number[] = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j) NEAR[i * n + j] = clamp(1 - dist(NATIONS[i].id, NATIONS[j].id) / 30, 0, 1);
  for (const a in m.reach) for (const b of m.reach[a]) { const i = NIDX[a], j = NIDX[b]; CANR[i * n + j] = CANR[j * n + i] = 1; if (i < j) rs.push(i * n + j); }
  REACH_IJ = Int32Array.from(rs.sort((p, q) => p - q));
}
/** 月ごとの条約・係争・制裁の表 */
interface MCtx { tr: Uint8Array; ally: Uint8Array; trade: Uint8Array; claim: Uint8Array; sanc: Uint8Array; floor: Float32Array }
function monthCtx(s: NationState): MCtx {
  statics();
  const n = NN(), tr = new Uint8Array(n * n), ally = new Uint8Array(n * n), trade = new Uint8Array(n * n), claim = new Uint8Array(n * n), sanc = new Uint8Array(n * n), floor = new Float32Array(n * n);
  const TRV: Partial<Record<string, number>> = { alliance: 42, defense: 32, fta: 20, trade: 14 };
  for (const t of s.treaties) {
    const i = NIDX[t.a], j = NIDX[t.b], v = TRV[t.kind] ?? 0;
    for (const k of [i * n + j, j * n + i]) {
      if (v > tr[k]) tr[k] = v;
      const al = t.kind === 'alliance' || t.kind === 'defense' ? 30 : t.kind === 'nap' ? 10 : 0;
      if (al > ally[k]) ally[k] = al;
      if (t.kind === 'trade') trade[k] = 1;
    }
  }
  // claim[by*n+owner]：by が owner の地域を自国領と主張している
  for (const d of s.disputes) { const i = NIDX[d.by], j = NIDX[s.owner[d.prov]]; if (i !== j) claim[i * n + j] = 1; }
  for (const x of s.sanctions) { const i = NIDX[x.from], j = NIDX[x.to]; sanc[i * n + j] = 1; const f = TUNE.floorSanction; if (f > floor[i * n + j]) floor[i * n + j] = floor[j * n + i] = f; }
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (claim[i * n + j]) { const f = TUNE.floorDispute; if (f > floor[i * n + j]) floor[i * n + j] = floor[j * n + i] = f; }
  for (const w of activeWars(s)) for (const x of w.sides) for (const y of w.sides) if (x.side !== y.side) {
    const k = NIDX[x.id] * n + NIDX[y.id], f = w.truce !== null ? TUNE.floorTruce : TUNE.floorWar;
    if (f > floor[k]) floor[k] = f;
  }
  return { tr, ally, trade, claim, sanc, floor };
}
function structuralIJ(s: NationState, c: MCtx, i: number, j: number): number {
  const n = NN(), ij = i * n + j, ji = j * n + i;
  if (!CANR![ij]) return 0;
  const disp = c.claim[ij] || c.claim[ji] ? 26 : 0;
  const oi = s.op[i], oj = s.op[j];
  return clamp(disp + Math.max(0, -(oi[j] + oj[i]) / 2) * 0.4 + Math.max(s.threat[i][j], s.threat[j][i]) * 0.22 - c.ally[ij] - (c.trade[ij] ? 4 : 0), 0, 72);
}

/** 毎月の継続変化：戦争が続く組は上がり（上限つき）、平穏な組は下限まで少しずつ下がる。動かす組は届く組（隣国・近い国）と、すでに緊張度が付いている組 */
export function tensionMonthly(s: NationState) {
  const ns = alive(s);
  const fighting = activeWars(s).filter((w) => w.truce === null);
  const c = monthCtx(s), n = NN();
  const hot = new Uint8Array(n * n);
  for (const w of fighting) for (const x of w.sides) for (const y of w.sides) if (x.side !== y.side) hot[NIDX[x.id] * n + NIDX[y.id]] = 1;
  const mark = new Uint8Array(n * n), list: number[] = [];
  for (const ij of REACH_IJ!) { mark[ij] = 1; list.push(ij); }
  for (const k in s.bi) { const p = k.indexOf('-'), i = NIDX[k.slice(0, p)], j = NIDX[k.slice(p + 1)]; const ij = i < j ? i * n + j : j * n + i; if (!mark[ij]) { mark[ij] = 1; list.push(ij); } }
  const alv = s.nations.map((x) => x.alive);
  for (const ij of list) {
    const i = Math.floor(ij / n), j = ij % n;
    if (!alv[i] || !alv[j]) continue;
    const a = NATIONS[i].id, b = NATIONS[j].id, key = `${a}-${b}`;
    const v = s.bi[key] ?? 0;
    if (hot[ij]) { s.bi[key] = clamp(v + TUNE.warMonthly[0], 0, 100); continue; }
    const f = Math.max(c.floor[ij], structuralIJ(s, c, i, j));
    let nv = v;
    if (v > f) nv = Math.max(f, v - TUNE.decay[0]);
    else if (v < f) nv = Math.min(f, v + 0.4);
    if (nv < 0.05 && !CANR![ij]) delete s.bi[key]; else if (nv !== v || key in s.bi) s.bi[key] = nv;
  }
  const perRg = s.rg.map(() => 0);
  for (const w of fighting) for (const r of new Set(w.sides.map((x) => rgOf(x.id)))) perRg[r]++;
  // 地域ごとの二国間緊張度の上位（その地域の国が関わる組）
  const tops: number[][] = s.rg.map(() => []);
  for (const k in s.bi) {
    const v = s.bi[k]; if (v < 1) continue;
    const i = k.indexOf('-'), a = k.slice(0, i), b = k.slice(i + 1);
    const ra = rgOf(a), rb = rgOf(b);
    tops[ra].push(v); if (rb !== ra) tops[rb].push(v);
  }
  for (let r = 0; r < s.rg.length; r++) {
    // 地域の下限：その地域の国が抱える二国間緊張度の高いもの（上位6つの平均の半分）と、続いている戦争
    const top = tops[r].sort((p, q) => q - p).slice(0, 6);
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

/** 評価・信頼・脅威の認識のゆっくりした変化（条約・緊張・戦力の差・距離から決まる水準へ、毎月1%ずつ）。
 * 動かす組：届く組・条約のある組・緊張度の付いた組・プレイヤーの国・大国（GDPの上位12か国）。ほかの組は開始時の値のまま */
export function relationsMonthly(s: NationState) {
  const ns = alive(s), n = NN(), c = monthCtx(s);
  const pw = new Float64Array(n);
  for (const x of ns) pw[NIDX[x.id]] = power(s, x);
  const mark = new Uint8Array(n * n);
  const both = (i: number, j: number) => { if (i !== j) { mark[i * n + j] = 1; mark[j * n + i] = 1; } };
  for (const ij of REACH_IJ!) both(Math.floor(ij / n), ij % n);
  for (const t of s.treaties) both(NIDX[t.a], NIDX[t.b]);
  for (const k in s.bi) { const p = k.indexOf('-'); both(NIDX[k.slice(0, p)], NIDX[k.slice(p + 1)]); }
  const me = NIDX[s.player], big = ns.slice().sort((p, q) => q.gdp - p.gdp).slice(0, 12).map((x) => NIDX[x.id]);
  for (const x of ns) { const j = NIDX[x.id]; both(me, j); for (const g of big) both(g, j); }
  const alv = s.nations.map((x) => x.alive);
  for (let i = 0; i < n; i++) {
    if (!alv[i]) continue;
    const A = s.nations[i], opI = s.op[i], thI = s.threat[i], trI = s.trust[i];
    for (let j = 0; j < n; j++) {
      const ij = i * n + j;
      if (!mark[ij] || !alv[j]) continue;
      const B = s.nations[j];
      const t = s.bi[i < j ? `${A.id}-${B.id}` : `${B.id}-${A.id}`] ?? 0;
      const tr = c.tr[ij];
      const disp = c.claim[j * n + i] ? 18 : 0;
      const opT = clamp(tr - t * 0.6 - disp - (c.sanc[j * n + i] ? 15 : 0) + A.coop * 8, -90, 80);
      opI[j] = q2(opI[j] + (opT - opI[j]) * 0.012);
      const thT = tr >= 32 ? 0 : clamp(NEAR![ij] * 26 * (0.4 + B.aggr) * clamp(pw[j] / Math.max(1, pw[i]), 0.3, 2.2) + disp + t * 0.25, 0, 90);
      thI[j] = q2(thI[j] + (thT - thI[j]) * 0.012);
      trI[j] = q2(trI[j] + (clamp(45 + opI[j] * 0.3 + (tr ? 8 : 0), 5, 95) - trI[j]) * 0.006);
    }
  }
}

// ───── 国どうしの摩擦（ゲーム内の架空の出来事）。実在の国の世界は開始時に対立を固定値で入れないので、
// 隣国・近い国のあいだで小さな摩擦が起き、緊張度が高い組では領有権の主張（係争地）が生まれる。乱数は国家運営の乱数だけ
export const FRICTION = [
  '国境地帯での小競り合い', '漁業・資源の権益をめぐる対立', '外交官の追放', '貿易摩擦の激化', 'サイバー攻撃の疑い', '国境付近での大規模な軍事演習', '少数民族の扱いをめぐる非難の応酬', '水資源の利用をめぐる対立',
];
export function frictionMonthly(s: NationState) {
  statics();
  const n = NN(), list = REACH_IJ!;
  if (!list.length) return;
  // 調べる組：届く組から毎月いくつか＋すでに緊張している組（摩擦は続きやすい）
  const picks: number[] = [];
  for (let k = 0; k < TUNE.frictionTries; k++) picks.push(list[Math.floor(rnd(s) * list.length)]);
  for (const key in s.bi) if (s.bi[key] >= 15) { const q = key.indexOf('-'), i = NIDX[key.slice(0, q)], j = NIDX[key.slice(q + 1)]; if (CANR![i * n + j]) picks.push(i < j ? i * n + j : j * n + i); }
  for (const ij of picks) {
    const i = Math.floor(ij / n), j = ij % n;
    const A = s.nations[i], B = s.nations[j];
    const r = rnd(s);
    if (!A.alive || !B.alive) continue;
    if (treaty(s, A.id, B.id, 'alliance') || treaty(s, A.id, B.id, 'defense')) continue;
    const p = TUNE.frictionP * (A.aggr + B.aggr) * (1 - (A.coop + B.coop) * 0.25) * (1 + (s.bi[`${A.id}-${B.id}`] ?? 0) / 25);
    if (r >= p) continue;
    const what = FRICTION[Math.floor(rnd(s) * FRICTION.length)];
    const big = rnd(s) < 0.25;
    const log = applyTension(s, { id: `fr:${A.id}:${B.id}:${s.m}`, kind: 'friction', a: A.id, b: B.id, note: `${A.name}と${B.name}の${what}`, d: big ? [12, 0.8, 0.15] : [6, 0.25, 0.04] });
    if (!log) continue;
    addOp(s, A.id, B.id, big ? -8 : -4); addOp(s, B.id, A.id, big ? -8 : -4);
    if (A.id === s.player || B.id === s.player || big) news(s, `${A.name}と${B.name}の${what}。二国間緊張度は${log.bi[2].toFixed(0)}に`, 'dip', big ? 2 : 1, A.id === s.player || B.id === s.player ? s.player : undefined);
  }
  // 緊張度が高い陸の隣国どうしで、好戦的な側が相手の国境の地域の領有を主張する（まれ）
  const m = worldMap();
  for (const key in s.bi) {
    if (s.bi[key] < TUNE.claimAt) continue;
    const p = key.indexOf('-'), a = key.slice(0, p), b = key.slice(p + 1);
    const A = N(s, a), B = N(s, b);
    if (!A.alive || !B.alive || !m.nadj[a].includes(b)) continue;
    const [by, of] = A.aggr >= B.aggr ? [A, B] : [B, A];
    if (by.aggr < 0.4 || s.disputes.some((d) => d.by === by.id && s.owner[d.prov] === of.id)) continue;
    if (rnd(s) >= TUNE.claimP) continue;
    const own = new Set(provsOf(by.id).filter((q) => s.owner[q] === by.id));
    const cand = provsOf(of.id).filter((q) => s.owner[q] === of.id && q % 3 !== 0 && m.padj[q].some((x) => own.has(x)));
    const prov = cand[0] ?? provsOf(of.id).find((q) => s.owner[q] === of.id && q % 3 !== 0);
    if (prov === undefined) continue;
    s.disputes.push({ prov, by: by.id });
    applyTension(s, { id: `claim:${by.id}:${prov}`, kind: 'friction', a: by.id, b: of.id, note: `${by.name}が${provName(prov)}の領有を主張`, d: [10, 3, 0.8] });
    news(s, `【ゲーム内の架空の出来事】${by.name}が${provName(prov)}の領有を主張。${of.name}は反発`, 'dip', 2, by.id === s.player || of.id === s.player ? s.player : undefined);
    hist(s, `${by.name}が${provName(prov)}の領有を主張（係争地になった）`, 'dip');
  }
}
