// 国ごとの社会・政治の指標と国民不満度（v32）。経済指標・政治（支持率・不確実性）から目標値を作り、少しずつ近づける。
import type { PCountry } from '../../politics/types';
import { DIS_W } from './data';
import type { GeoC, GeoState, GeoView } from './types';

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const r1 = (x: number) => Math.round(x * 10) / 10;
export const hash01 = (s: string, k = 0) => { let h = 2166136261 ^ k; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) % 10007) / 10007; };

/** 指標の計算に使う世界全体の値 */
export interface SocCtx { energyYoY: number; foodYoY: number; tension: number }
/** その国が関わっている出来事の状態（sim が集計して渡す） */
export interface Involve { dom: number; intl: number; sanc: number; war: number; rec: boolean; /** v35：直近の人的被害・避難・和平の停滞（0〜3） */ hum?: number }

/** 目標値（構造的な値も含む）。状態は変えない */
export function targets(v: GeoView, pc: PCountry | undefined, g: GeoC | undefined, inv: Involve, ctx: SocCtx): Omit<GeoC, 'ld' | 'cd' | 'ac' | 'ft' | 'pw' | 'rc' | 'gx' | 'gm'> {
  const tgtInfl = v.gdpPc > 25000 ? 2 : v.gdpPc > 8000 ? 3 : 5;
  const energyImp = !v.res.includes('crude') && !v.res.includes('natgas');
  const appr = pc?.appr ?? 45;
  const unc = pc?.unc ?? 0.2;
  const h = hash01(v.iso, 7);
  // 構造的な値
  const td = clamp(v.expPct * 0.9, 3, 100);
  const im = clamp(v.expPct * 0.8 + (energyImp ? 12 : 0) + (v.gdpPc < 5000 ? 8 : 0), 3, 100);
  const rd = clamp(v.res.length * 9 + (v.inds.includes('oil') || v.inds.includes('mining') ? 22 : 0), 0, 100);
  const en = clamp((energyImp ? 38 : 12) + ctx.energyYoY * (energyImp ? 0.35 : 0.05) + inv.war * 6 + inv.sanc * 3, 0, 100);
  const fs = clamp(100 - v.debt * 0.45 - Math.max(0, -v.deficit) * 5 + (v.gdpPc > 25000 ? 10 : 0) + (v.res.includes('crude') ? 5 : 0), 0, 100);
  const co = g ? g.co : clamp(78 - v.stab * 0.6 + (h - 0.5) * 18, 5, 95);
  // 不満の内訳（0〜100）
  const lc = clamp(28 + (v.infl - tgtInfl) * 5 + Math.max(0, ctx.foodYoY) * 0.25 + Math.max(0, ctx.energyYoY) * (energyImp ? 0.2 : 0.05) + (v.gdpPc < 5000 ? 8 : 0), 0, 100);
  const jb = clamp(28 + (v.unemp - v.unemp0) * 7 + Math.max(0, v.unemp - 6) * 1.6 + (v.phase === 'recession' ? 10 : v.phase === 'crisis' || v.phase === 'depression' ? 20 : 0), 0, 100);
  const real = clamp(32 + (v.infl - v.growth - tgtInfl + 2) * 4 + inv.sanc * 3, 0, 100);
  const distrust = clamp(100 - (appr * 0.55 + (100 - co) * 0.3 + 12), 0, 100);
  const ec = clamp(36 - (v.growth - v.pot) * 6 + (v.phase === 'recession' ? 15 : v.phase === 'crisis' || v.phase === 'depression' ? 28 : v.phase === 'boom' ? -12 : 0), 0, 100);
  const pol = clamp(26 + unc * 45 + (pc?.gov.kind === 'minority' ? 6 : 0) + (pc?.talks ? 8 : 0), 0, 100);
  const iq = clamp(32 + (v.gdpPc < 8000 ? 12 : v.gdpPc > 40000 ? -8 : 0) + Math.max(0, v.infl - 5) * 1.2 + (h - 0.5) * 16, 0, 100);
  const ext = clamp(18 + inv.intl * 7 + inv.war * 10 + inv.sanc * 8 + (g?.ft ?? 0) * 0.35 + (g?.ac ?? 0) * 0.2 + ctx.tension * 12, 0, 100);
  const pt = [lc, jb, real, distrust, ec, pol, iq, ext];
  let dis = 0;
  for (let i = 0; i < 8; i++) dis += pt[i] * DIS_W[i];
  dis = clamp(dis + inv.dom * 1.5 + (co - 50) * 0.05, 0, 100);
  const dv = clamp(22 + dis * 0.25 + unc * 15 + (h - 0.5) * 14, 0, 100);
  const is = clamp(inv.sanc * 13 + inv.war * 5 + (g ? Math.max(0, g.is - 0) * 0 : 0), 0, 100);
  const cr = clamp(v.rating * 4.2 + 10 - is * 0.35 - Math.max(0, v.debt - 120) * 0.1, 0, 100);
  const st = clamp(100 - dis * 0.55 - dv * 0.15 - inv.dom * 5 - inv.war * 6 - (g?.ft ?? 0) * 0.1 + (v.stab - 50) * 0.25, 0, 100);
  const tr = clamp(100 - distrust, 0, 100);
  return { st, dis, pt, tr, dv, co, is, cr, fs, td, im, rd, en, lc, jb, ec: (ec + real) / 2, iq };
}

/** 新しい国の初期値（現在の経済・政治から。急な危機にならないよう、蓄積は0から） */
export function initC(v: GeoView, pc: PCountry | undefined, ctx: SocCtx, day: number): GeoC {
  const t = targets(v, pc, undefined, { dom: 0, intl: 0, sanc: 0, war: 0, rec: false }, ctx);
  const c = { ...t, pt: t.pt.map(r1), ac: 0, ft: 0, pw: 40, rc: -1, gx: 0, gm: 0, ld: day, cd: 0 } as GeoC;
  roundC(c);
  return c;
}

/** 5日ごとに目標へ少しずつ近づける（通常時に急変させない） */
export function stepC(c: GeoC, v: GeoView, pc: PCountry | undefined, inv: Involve, ctx: SocCtx, day: number, polK: number): void {
  const t = targets(v, pc, c, inv, ctx);
  const k = 0.12;
  const mv = (a: number, b: number, kk = k) => a + (b - a) * kk;
  c.dis = mv(c.dis, t.dis); c.st = mv(c.st, t.st); c.tr = mv(c.tr, t.tr); c.dv = mv(c.dv, t.dv, 0.05);
  c.is = mv(c.is, t.is, 0.15); c.cr = mv(c.cr, t.cr, 0.08); c.fs = mv(c.fs, t.fs, 0.2);
  c.td = t.td; c.im = t.im; c.rd = t.rd; c.en = mv(c.en, t.en, 0.2);
  c.lc = mv(c.lc, t.lc); c.jb = mv(c.jb, t.jb); c.ec = mv(c.ec, t.ec); c.iq = mv(c.iq, t.iq, 0.05);
  c.pt = c.pt.map((x, i) => mv(x, t.pt[i]));
  // 汚職への不満はゆっくり平常へ戻る（第三者調査・不祥事で動く）
  c.co = mv(c.co, clamp(78 - v.stab * 0.6 + (hash01(v.iso, 7) - 0.5) * 18, 5, 95), 0.01);
  // 社会不安の蓄積：国内の出来事が続くと増え、平穏だと減る（永久に回復しない構造にしない）
  c.ac = clamp(c.ac + inv.dom * 1.2 - 1.5 - (c.dis < 40 ? 1 : 0), 0, 100);
  // 戦争への疲弊・和平希望
  // v35：疲弊の増え方の一部を、実際の人的被害・避難・停滞（hum）で置き換える（合計の目安は従来と同じ程度。二重に足さない）
  const hum = inv.hum ?? 0;
  c.ft = clamp(inv.war > 0 || hum > 0 ? c.ft + inv.war * (hum ? 0.22 : 0.35) + hum * 0.2 + inv.sanc * 0.1 : c.ft * 0.95, 0, 100);
  c.pw = clamp(inv.war > 0 ? c.ft * 0.8 + c.dis * 0.25 : mv(c.pw, 40, 0.1), 0, 100);
  // 政治へ渡す押し下げ：経済による不満は政治側の生活満足度で数えているので、ここでは経済以外（外交・社会不安・疲弊・汚職）だけ
  const gx = -(c.pt[7] - 30) * 0.12 - c.ft * 0.12 - inv.dom * 1.2 - Math.max(0, c.co - 55) * 0.06;
  c.gx = clamp(gx, -18, 3) * polK;
  c.gm = clamp(-(c.pt[7] - 30) * 0.08 - c.ft * 0.08, -10, 2) * polK;
  c.ld = day;
  roundC(c);
}

export function roundC(c: GeoC) {
  for (const k of ['st', 'dis', 'tr', 'dv', 'co', 'is', 'cr', 'fs', 'td', 'im', 'rd', 'en', 'lc', 'jb', 'ec', 'iq', 'ac', 'ft', 'pw', 'gx', 'gm'] as const) c[k] = r1(c[k]);
  c.pt = c.pt.map(r1);
}

/** 世界安定度（0〜100）：経済規模で重みをつけた社会安定度 */
export function worldStability(g: GeoState, gdp: (iso: string) => number): number {
  let s = 0, w = 0;
  for (const [iso, c] of Object.entries(g.c)) { const x = Math.sqrt(Math.max(0.1, gdp(iso))); s += c.st * x; w += x; }
  return w ? Math.round(s / w) : 50;
}
