// 競馬：競走馬・騎手の生成と能力計算
import { gauss, pick, randInt, type Rng } from '../rng';
import { COATS, COURSES, FOREIGN_A, FOREIGN_B, FOREIGN_FROM, GIVEN, NAME_A, NAME_B, SURNAMES, type Growth, type Style } from './data';
import type { Horse, Jockey } from './types';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const r1 = (v: number) => Math.round(v * 10) / 10;

/** 年齢による能力の伸び（素質に対する倍率） */
export function ageFactor(ageF: number, gr: Growth): number {
  // 成長型ごとの [成長完了の年齢, 全盛期の終わり, 衰えの速さ/年]
  const [peakA, endA, decl] = gr === 0 ? [3.0, 4.6, 0.045] : gr === 1 ? [3.8, 5.6, 0.04] : [4.8, 6.6, 0.035];
  const startF = gr === 0 ? 0.9 : gr === 1 ? 0.86 : 0.82;
  if (ageF <= 2) return startF;
  if (ageF < peakA) return startF + (1 - startF) * Math.pow((ageF - 2) / (peakA - 2), 0.8);
  if (ageF <= endA) return 1;
  return Math.max(0.7, 1 - decl * (ageF - endA) - 0.01 * Math.pow(ageF - endA, 2));
}

/** 現在の能力（0〜100） */
export function statsOf(h: Horse, day: number): number[] {
  const ageF = h.age + (((day % 240) + 240) % 240) / 240;
  const f = ageFactor(ageF, h.gr);
  // 精神力・安定性は年齢で伸びる（衰えにくい）
  return h.pot.map((p, i) => clamp(Math.round(i >= 5 ? p * (0.92 + 0.08 * Math.min(1, f + 0.05)) : p * f), 1, 100));
}

/** 総合力（表示・番付用） */
export function overall(st: number[]): number {
  return Math.round(st[0] * 0.34 + st[1] * 0.14 + st[2] * 0.12 + st[3] * 0.14 + st[4] * 0.1 + st[5] * 0.08 + st[6] * 0.08);
}

export const grade = (v: number) => (v >= 90 ? 'S' : v >= 80 ? 'A' : v >= 70 ? 'B' : v >= 60 ? 'C' : v >= 50 ? 'D' : v >= 40 ? 'E' : 'F');

/** 距離適性の目安（0〜100） */
export function distApt(h: Horse, dist: number): number {
  const d = (dist - h.dBest) / h.dW;
  return Math.round(100 * Math.exp(-0.5 * d * d));
}
export const surfApt = (h: Horse, s: 'T' | 'D') => (s === 'T' ? h.turf : h.dirt);

/** クラス（勝利数ベース）：0=未勝利 1〜3=条件 4=オープン */
export const classLevel = (h: Horse) => Math.min(4, h.wins);

// ===== 名前 =====
export function makeName(rng: Rng, used: Set<string>, foreign = false): string {
  for (let i = 0; i < 200; i++) {
    const a = foreign ? pick(rng, FOREIGN_A) : pick(rng, NAME_A);
    const b = foreign ? pick(rng, FOREIGN_B) : pick(rng, NAME_B);
    const n = a + b;
    if (n.length < 3 || n.length > 9 || used.has(n)) continue;
    used.add(n);
    return n;
  }
  const n = pick(rng, NAME_A) + pick(rng, NAME_B).slice(0, 2) + (used.size % 97);
  used.add(n);
  return n;
}

export function makeJockeys(rng: Rng, n = 30): Jockey[] {
  const sur = [...SURNAMES];
  const out: Jockey[] = [];
  for (let i = 0; i < n; i++) {
    const si = randInt(rng, sur.length);
    const s = sur.splice(si, 1)[0];
    // 上位数名は名手。能力と人気は相関するが一致しない
    const skill = clamp(Math.round(i < 4 ? 86 + rng.next() * 10 : i < 12 ? 72 + rng.next() * 14 : 50 + rng.next() * 26), 40, 97);
    const pop = clamp(Math.round(skill + gauss(rng) * 8 + (i < 4 ? 6 : 0)), 20, 100);
    out.push({ id: i, name: `${s} ${pick(rng, GIVEN)}`, skill, pop, rides: 0, wins: 0, top3: 0, yWins: 0 });
  }
  return out;
}

function pickCoat(rng: Rng): number {
  const tot = COATS.reduce((a, c) => a + c.w, 0);
  let x = rng.next() * tot;
  for (let i = 0; i < COATS.length; i++) { x -= COATS[i].w; if (x < 0) return i; }
  return 0;
}

/** 競走馬を1頭生成する。q は素質の水準（平均60） */
export function makeHorse(rng: Rng, id: number, age: number, used: Set<string>, nStables: number, jockeys: Jockey[], q = 0, foreign?: string): Horse {
  const base = 58 + q + gauss(rng) * 7;
  const sex = (rng.next() < 0.47 ? 1 : rng.next() < 0.12 ? 2 : 0) as 0 | 1 | 2;
  // スタミナ型か・スピード型か
  const staBias = gauss(rng);
  const stat = (bias: number, sd = 9) => clamp(Math.round(base + bias + gauss(rng) * sd), 25, 99);
  const pot = [
    stat(1 - staBias * 1.5),        // スピード
    stat(staBias * 7, 10),          // スタミナ
    stat(-staBias * 3),             // 加速力
    stat(0, 11),                    // 瞬発力
    stat(sex === 1 ? -3 : 1),       // パワー
    stat(0, 10),                    // 精神力
    stat(0, 10),                    // 安定性
  ];
  // 得意距離はスタミナと相関（1000〜3400m）
  const dBest = clamp(Math.round((1800 + staBias * 420 + gauss(rng) * 200) / 100) * 100, 1000, 3400);
  const dW = Math.round(350 + rng.next() * 450 + (dBest > 2200 ? 150 : 0));
  // 芝・ダート適性：片方が得意な馬が多い
  const turfy = rng.next() < 0.62;
  const good = Math.round(68 + rng.next() * 30), bad = Math.round(25 + rng.next() * 55);
  const turf = turfy ? good : bad, dirt = turfy ? bad : good;
  // 脚質：スピード・加速が高いほど前へ、瞬発力が高いほど後ろへ
  const sc = (pot[0] - pot[3]) * 0.04 + (pot[2] - 60) * 0.03 + gauss(rng) * 1.0;
  const style = (sc > 1.1 ? 0 : sc > 0.0 ? 1 : sc > -1.0 ? 2 : 3) as Style;
  const gr = (rng.next() < 0.25 ? 0 : rng.next() < 0.7 ? 1 : 2) as Growth;
  const top = jockeys.length ? jockeys.slice().sort((a, b) => b.skill - a.skill) : [];
  // 素質の高い馬ほど上位騎手が主戦になりやすい
  const ji = top.length ? top[clamp(Math.floor((1 - (base - 40) / 40) * top.length * 0.8 + rng.next() * top.length * 0.45), 0, top.length - 1)].id : 0;
  const bw = Math.round(clamp(470 + gauss(rng) * 22 + (sex === 1 ? -14 : 4) + (pot[4] - 60) * 0.6, 400, 560) / 2) * 2;
  return {
    id, name: makeName(rng, used, !!foreign), age, sex, coat: pickCoat(rng), bw, pot, gr, turf, dirt, dBest, dW,
    heavy: Math.round(clamp(50 + gauss(rng) * 20 + (pot[4] - 60) * 0.5, 5, 99)), style,
    trk: COURSES.map(() => clamp(Math.round(gauss(rng) * 0.8), -2, 2)),
    fat: Math.round(rng.next() * 20), cond: r1(gauss(rng) * 0.8), st: randInt(rng, nStables), jk: ji,
    silk: [randInt(rng, 360), randInt(rng, 5), randInt(rng, 360)],
    earn: 0, rec: [], n: [0, 0, 0, 0], wins: 0, g1: 0, gw: 0, last: -999, foreign, ownerId: 0,
  };
}

/** 海外招待馬 */
export function makeForeign(rng: Rng, id: number, used: Set<string>, jockeys: Jockey[]): Horse {
  const h = makeHorse(rng, id, 4 + randInt(rng, 3), used, 1, jockeys, 14, pick(rng, FOREIGN_FROM));
  h.turf = Math.max(h.turf, 82); h.dirt = Math.min(h.dirt, 60);
  h.dBest = 2200 + randInt(rng, 5) * 100; h.dW = 600;
  h.wins = 4 + randInt(rng, 5); h.n = [h.wins + 6 + randInt(rng, 8), h.wins, 2 + randInt(rng, 3), 1 + randInt(rng, 3)];
  h.gw = 2 + randInt(rng, 4); h.g1 = 1 + randInt(rng, 2);
  h.earn = 300_000_000 + randInt(rng, 600) * 1_000_000;
  h.st = -1; h.jk = -1;
  return h;
}
