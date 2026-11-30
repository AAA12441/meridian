// 競馬：馬・レース条件から実効パラメータを計算（シミュレーションとNPC予想で共通）
import { COURSES, type Going, type Surf } from './data';
import { statsOf } from './horses';
import { vRef, type SimHorse } from './sim';
import type { Entry, Horse, Jockey } from './types';

/** 能力差を速度差に換算する係数 */
export const SPREAD = 0.6;

export interface Cond { c: number; s: Surf; ds: number; go: Going }

export function simHorse(h: Horse, e: Pick<Entry, 'w' | 'sy'>, r: Cond, j: Jockey | undefined, day: number): SimHorse {
  const st = statsOf(h, day);
  const [spd, sta, acc, kick, pow, guts, cons] = st;
  const apt = r.s === 'T' ? h.turf : h.dirt;
  let f = 0.0011 * (spd - 62);
  f -= ((100 - apt) / 100) * 0.035;
  const shortLim = h.dBest - h.dW * 0.5;
  if (r.ds < shortLim) f -= ((shortLim - r.ds) / 100) * 0.0035;
  if (r.go > 0) f += ((h.heavy - 50) / 50) * 0.003 * r.go;
  f -= (e.w - 56) * 0.0012;
  f += h.cond * 0.0025;
  f -= h.fat * 0.00005;
  f += (h.trk[r.c] ?? 0) * 0.0015;
  const jsk = j?.skill ?? 60;
  f += (jsk - 70) * 0.00015;
  if (r.s === 'D') f += (pow - 60) * 0.0004;
  f += (pow - 60) * 0.00012 * COURSES[r.c].slope;
  // 能力差による速度差（全体を圧縮して、着差が現実的な範囲になるようにする）
  const vc = vRef(r.ds, r.s, r.go) * (1 + f * SPREAD);
  const cap = (h.dBest + h.dW * 0.6) * 1.14 * (0.94 + 0.12 * (sta / 100)) * (r.go >= 2 ? 0.97 : 1) * (1 - h.fat * 0.0006);
  return { vc, cap, acc, kick, pow, guts, cons, style: e.sy, jsk };
}

/** 公開情報からの期待パフォーマンス（％）。NPC・記者の予想に使う（結果は知らない） */
export function expectScore(sh: SimHorse, dist: number, ref: number): number {
  let s = (sh.vc / ref - 1) * 100;
  const need = dist * 0.92;
  if (sh.cap < need) s -= ((need - sh.cap) / dist) * 4;
  s += (((sh.kick - 60) / 40) * 0.6 + ((sh.acc - 60) / 40) * 0.2) * SPREAD;
  return s;
}
