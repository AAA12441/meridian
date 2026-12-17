// 競馬システム：競走馬・競馬場・年間開催・レースシミュレーション・馬券（パリミュチュエル方式）
import { gambleBlock } from '../lifetime/age';
import { weekdayOf, type CalEvent } from '../calendar';
import type { ExtHost, Extension } from '../ext';
import { SeededRng, gauss, pick, randInt, type Rng } from '../rng';
import {
  BET_NAME, BIG_RACES, CLASS_INFO, COURSES, FRAME_BG, GOING_NAME, PRIZE_RATIO, STABLE_NAMES, STYLE_NAME, SURF_NAME, TAKEOUT, W5_CAP, W5_SALES,
  frameOf, isBig, postClock, type AgeCond, type BetType, type Cls, type Going, type Surf, type Weather,
} from './data';
import { betLabel, expand, expandW5, floor10, isRefund, isSold, keyOf, parseKey, payouts, placeCount, topSequences, winningKeys, type FieldInfo } from './bets';
import { classLevel, distApt, makeForeign, makeHorse, makeJockeys, overall, statsOf } from './horses';
import { allShares, countAbove, npcTotal, oddsFrom, pTop, shareOf, type Q } from './odds';
import { expectScore, simHorse } from './perf';
import { encodeReplay } from './replay';
import { simulate, vRef } from './sim';
import type { BetSpec, Entry, Horse, Jockey, Pay, Race, RaceResult, RacingStats, Run, Ticket, Win5 } from './types';

export * from './types';
export { BET_NAME, TAKEOUT } from './data';

const TPD = 8;
/** 出馬表を確定する日（レースの何日前か） */
export const CARD_LEAD = 3;
/** 何日先まで番組を作っておくか */
const GEN_AHEAD = 14;
const TARGET_HORSES = 198;
const MAX_TICKETS = 400;
const KEEP_REPLAYS = 30;
const KEEP_DAYS = 21;
/** NPCの予想の温度（大きいほど人気が割れる） */
export const NPC_TEMP = 0.8;

export interface RacingState {
  v: 2;
  /** 競馬専用の乱数の状態 */
  rs?: [number, number, number, number];
  init: number;
  lastDay: number;
  genTo: number;
  nextId: number;
  horses: Horse[];
  jockeys: Jockey[];
  races: Race[];
  w5: Win5[];
  tickets: Ticket[];
  stats: RacingStats;
  /** 重賞の勝ち馬の記録 */
  hist: { d: number; nm: string; cls: Cls; h: number; hn: string; j: number }[];
  retired: { id: number; name: string; age: number; n: number[]; earn: number; g1: number }[];
}

export const newRacingState = (): RacingState => ({
  v: 2, init: 0, lastDay: -1, genTo: -1, nextId: 1, horses: [], jockeys: [], races: [], w5: [], tickets: [],
  stats: { bought: 0, paid: 0, refund: 0, tickets: 0, hitTickets: 0, settled: 0, best: 0 }, hist: [], retired: [],
});

export interface BuyItem { raceId: number; w5?: boolean; spec: BetSpec; unit: number }
export interface Quote { keys: string[]; invalid: number; dup: number; n: number; total: number; error?: string }

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const absTick = (r: { day: number; post: number }) => r.day * TPD + r.post;

/** 年度内の目安日から、その近くの日曜（開催日）を求める */
export function bigDayOf(year: number, off: number): number {
  const base = year * 240 + off;
  for (let k = 0; k < 7; k++) { if (weekdayOf(base + k) === 6) return base + k; if (weekdayOf(base - k) === 6 && base - k >= year * 240) return base - k; }
  return base;
}
export const isRaceDay = (day: number) => { const w = weekdayOf(day); return w === 5 || w === 6; };
/** その日に行われる大レース（G1・国際招待・グランプリ） */
export function bigRaceOn(day: number) {
  const y = Math.floor(day / 240);
  return BIG_RACES.find((b) => bigDayOf(y, b.off) === day);
}
/** 開催競馬場（4週ごとに持ち回り。大レースの日はその競馬場） */
export function venueOf(day: number): number {
  const b = bigRaceOn(day);
  if (b) return b.track;
  return Math.floor(Math.max(0, day + 1000 * 7) / 28) % COURSES.length;
}

const G_WORDS = ['春雷', '青葉', '若竹', '紫陽花', '七夕', '白露', '紅葉', '初霜', '寒椿', '梅花', '霜月', '海風', '夕凪', '銀嶺', '月光', '星雲', '飛燕', '鳳凰', '麒麟', '白鷺', '大鷹', '雲雀', '翡翠', '琥珀', '瑠璃', '蒼穹', '白銀', '黄金', '早苗', '若鮎', '薫風', '残雪'];
const G_SUFFIX = ['ステークス', 'カップ', '賞', '記念', 'トロフィー'];
const SP_SUFFIX = ['特別', 'ステークス', 'ハンデキャップ', 'カップ'];

export class RacingSim implements Extension {
  constructor(private h: ExtHost) {
    const cur = (h.s as any).racing;
    if (!cur || !Array.isArray(cur.horses)) (h.s as any).racing = newRacingState();
    const st = this.st;
    st.stats ??= newRacingState().stats;
    st.hist ??= []; st.retired ??= []; st.w5 ??= []; st.tickets ??= [];
    if (!st.init) this.initWorld();
  }
  get st(): RacingState { return (this.h.s as any).racing; }
  /** 競馬の世界（馬の生成・番組・NPC投票）用のシード付き乱数。ゲームのシードから派生させた専用の系列で、状態は保存される
   *（競馬の処理量で株価・世界情勢の乱数列が変わらないように分けている） */
  private _rng: SeededRng | null = null;
  private get rng(): Rng {
    const st = this.st;
    if (!st.rs) st.rs = new SeededRng(((this.h.s.seed ?? 1) ^ 0x5bd1e995) >>> 0).s;
    if (!this._rng || this._rng.s !== st.rs) { this._rng = new SeededRng(st.rs); st.rs = this._rng.s; }
    return { next: () => { const v = this._rng!.next(); st.rs = this._rng!.s; return v; } };
  }

  // ======== 参照 ========
  private hIdx: { arr: Horse[]; len: number; m: Map<number, Horse> } | null = null;
  horse(id: number): Horse | undefined {
    const arr = this.st.horses;
    if (!this.hIdx || this.hIdx.arr !== arr || this.hIdx.len !== arr.length) this.hIdx = { arr, len: arr.length, m: new Map(arr.map((x) => [x.id, x])) };
    const h = this.hIdx.m.get(id);
    return h && h.id === id ? h : arr.find((x) => x.id === id);
  }
  jockey(id: number): Jockey | undefined { return this.st.jockeys[id]; }
  race(id: number): Race | undefined { return this.st.races.find((r) => r.id === id); }
  win5(id: number): Win5 | undefined { return this.st.w5.find((w) => w.id === id); }
  stableName(i: number) { return i < 0 ? '海外' : `${STABLE_NAMES[i % STABLE_NAMES.length]}厩舎`; }
  racesOn(day: number): Race[] { return this.st.races.filter((r) => r.day === day).sort((a, b) => a.post - b.post); }
  /** 締め切り（発走ティック）を過ぎたか */
  closed(r: Race): boolean { return this.h.tick >= absTick(r) || r.st !== 1; }
  ticksToPost(r: { day: number; post: number }): number { return absTick(r) - this.h.tick; }
  /** 次に発走するレース */
  nextRace(): Race | undefined {
    return this.st.races.filter((r) => r.st === 1 && absTick(r) > this.h.tick).sort((a, b) => absTick(a) - absTick(b))[0];
  }
  isBigRaceDay(day: number): boolean { return !!bigRaceOn(day); }
  fieldOf(r: Race): FieldInfo {
    const e = r.e ?? [];
    return { nums: e.map((x) => x.no), frame: Object.fromEntries(e.map((x) => [x.no, x.f])), out: e.filter((x) => x.sc).map((x) => x.no) };
  }
  starters(r: Race): number { return (r.e ?? []).filter((x) => !x.sc).length; }

  // ======== 初期化 ========
  private initWorld() {
    const st = this.st, rng = this.rng, day = this.h.day;
    st.jockeys = makeJockeys(rng, 30);
    const used = new Set<string>();
    const ages: [number, number][] = [[2, 34], [3, 48], [4, 44], [5, 32], [6, 24], [7, 16]];
    for (const [age, cnt] of ages) for (let i = 0; i < cnt; i++) st.horses.push(makeHorse(rng, st.nextId++, age, used, STABLE_NAMES.length, st.jockeys));
    // 年齢ごとに能力順で過去の勝利数（クラス）を与える
    for (const [age] of ages) {
      if (age === 2) continue;
      const list = st.horses.filter((x) => x.age === age).sort((a, b) => overall(statsOf(b, day)) - overall(statsOf(a, day)));
      const dist = age === 3 ? [0.04, 0.1, 0.18, 0.36, 1] : age === 4 ? [0.12, 0.26, 0.45, 0.72, 1] : [0.2, 0.4, 0.62, 0.84, 1];
      list.forEach((x, i) => {
        const p = (i + rng.next() * 3) / list.length;
        const lv = 4 - dist.findIndex((d) => p <= d);
        const wins = lv >= 4 ? 4 + randInt(rng, age) : lv;
        x.wins = wins;
        const starts = wins * 3 + 2 + randInt(rng, 4 + (age - 3) * 3);
        const sec = Math.min(starts - wins, Math.round(wins * 0.8 + rng.next() * 2));
        const thi = Math.min(starts - wins - sec, Math.round(wins * 0.7 + rng.next() * 2));
        x.n = [starts, wins, sec, thi];
        if (lv >= 4) { x.gw = randInt(rng, Math.min(4, age)); x.g1 = x.gw && rng.next() < 0.3 ? 1 : 0; }
        x.earn = wins * [5.5, 10, 15, 19, 25][Math.min(4, Math.max(0, wins - 1))] * 1_000_000 + (sec + thi) * 2_000_000 + x.gw * 30_000_000 + x.g1 * 120_000_000;
      });
    }
    // 過去3週間の開催を試走させて成績を作る（競馬専用のシード付き乱数で決まる。馬券は発売しない）
    const kids = st.horses.filter((x) => x.age === 2);
    for (const x of kids) x.next = -2;
    for (let d = day - 21; d < day; d++) {
      if (!isRaceDay(d)) continue;
      const races = this.genDay(d, true);
      for (const r of races) {
        if (r.age === '2') r.age = '3+';
        if (r.cls === 'debut') { r.cls = 'maiden'; r.nm = '3歳以上未勝利'; }
        if (!this.buildCard(r, d - CARD_LEAD, true)) continue;
        this.runRace(r, rng, true);
      }
    }
    for (const x of st.horses) { x.next = undefined; x.fat = clamp(x.fat - Math.max(0, day - x.last) * 9, 0, 100); }
    st.lastDay = day;
    st.genTo = day - 1;
    this.ensureSchedule(day);
    st.init = 1;
  }

  // ======== 番組 ========
  private ensureSchedule(day: number) {
    const st = this.st;
    for (let d = Math.max(st.genTo + 1, day); d <= day + GEN_AHEAD; d++) {
      if (isRaceDay(d)) st.races.push(...this.genDay(d, false));
      st.genTo = d;
    }
    // 出馬表（締め切り前のレース）
    const failed: number[] = [];
    // 大レースは早めに（5日前）、同じ日なら格の高いレースから出走馬を決める
    const todo = st.races.filter((r) => r.st === 0 && r.day <= day + (isBig(r.cls) ? CARD_LEAD + 2 : CARD_LEAD) && absTick(r) > this.h.tick)
      .sort((a, b) => a.day - b.day || CLASS_INFO[b.cls].level - CLASS_INFO[a.cls].level);
    for (const r of todo) if (!this.buildCard(r, day, false)) failed.push(r.id);
    // 出走馬が集まらなかったレースは不成立（番組から外す）
    if (failed.length) st.races = st.races.filter((r) => !failed.includes(r.id));
    // WIN5
    for (let d = day; d <= day + CARD_LEAD; d++) {
      if (weekdayOf(d) !== 6 || st.w5.some((w) => w.day === d)) continue;
      const rs = this.racesOn(d);
      if (rs.length < 5 || rs.some((r) => r.st !== 1)) continue;
      const pick5 = rs.slice(-5);
      if (absTick(pick5[0]) <= this.h.tick) continue;
      const w: Win5 = { id: st.nextId++, day: d, rs: pick5.map((r) => r.id), st: 1, np: 0, pv: {} };
      for (const r of pick5) r.w5 = w.id;
      st.w5.push(w);
    }
  }

  /** 1日の番組を作る（6〜8レース。メインは重賞） */
  private genDay(d: number, temp: boolean): Race[] {
    const rng = this.rng;
    const yd = ((d % 240) + 240) % 240;
    const big = bigRaceOn(d);
    const R = big ? 8 : 6 + randInt(rng, 2);
    const c = venueOf(d);
    const mainIdx = R >= 7 ? R - 2 : R - 1;
    const sunday = weekdayOf(d) === 6;
    // 天候（季節で雪も）と馬場
    const winter = yd >= 180;
    const wx = this.rollWeather(winter);
    const out: Race[] = [];
    const pool = { debut: 0, maiden: 0, c1: 0, c2: 0, c3: 0, open: 0 };
    for (const x of this.st.horses) {
      if (x.foreign) continue;
      if (x.age === 2 && x.n[0] === 0) { pool.debut++; continue; }
      if (x.age === 2 && yd < 60) continue;
      const lv = classLevel(x);
      pool[(['maiden', 'c1', 'c2', 'c3', 'open'] as const)[lv]]++;
    }
    // 1日2開催ぶん（土日）で割り振る
    const active = Object.values(pool).reduce((a, b) => a + b, 0) - (yd >= 40 ? 0 : pool.debut);
    const perRace = (active / 13) * 0.76;
    for (const k of Object.keys(pool) as (keyof typeof pool)[]) pool[k] = pool[k] / 2;
    for (let i = 0; i < R; i++) {
      let cls: Cls;
      let age: AgeCond = '3+';
      let fem: 1 | undefined;
      let nm = '';
      let s: Surf = 'T', ds = 1600;
      if (i === mainIdx && big) {
        cls = big.cls; age = big.age; fem = big.fem ? 1 : undefined; nm = big.name; s = big.surf; ds = big.dist;
      } else {
        if (i === mainIdx) { cls = sunday ? (rng.next() < 0.55 ? 'g2' : 'g3') : rng.next() < 0.25 ? 'g2' : 'g3'; pool.open -= 10; }
        else {
          // 現役馬のクラス構成に合わせて番組を組む（頭数がそろうように）
          const ks = (['debut', 'maiden', 'c1', 'c2', 'c3', 'open'] as const).filter((k) => k !== 'debut' || yd >= 40);
          cls = this.wpick(ks as unknown as Cls[], ks.map((k) => Math.max(0.5, pool[k])));
          pool[cls as keyof typeof pool] -= 12;
        }
        const graded = cls === 'g2' || cls === 'g3';
        if (cls === 'debut') age = '2';
        else if (cls === 'maiden') age = yd < 160 ? (yd >= 60 && rng.next() < 0.35 ? '2' : '3') : yd >= 60 && rng.next() < 0.65 ? '2' : '3+';
        else if (graded) { const x = rng.next(); age = x < 0.6 ? '3+' : x < 0.8 && yd < 150 ? '3' : x < 0.9 && yd >= 120 ? '2' : '4+'; if (rng.next() < 0.15 && age !== '2') fem = 1; }
        else { age = yd < 120 && rng.next() < 0.3 ? '3' : '3+'; if (rng.next() < 0.12) fem = 1; }
        s = rng.next() < (graded ? 0.8 : 0.55) ? 'T' : 'D';
        const short = cls === 'debut' || cls === 'maiden' || age === '2';
        if (s === 'T') {
          const ds_ = short ? [1200, 1400, 1600, 1800, 2000] : [1200, 1400, 1600, 1800, 2000, 2200, 2400, 2500, 3000, 3200];
          const w = short ? [20, 16, 26, 22, 16] : [14, 10, 18, 16, 16, 6, 9, 3, 3, 1];
          ds = this.wpick(ds_, w);
        } else {
          ds = this.wpick([1000, 1200, 1400, 1600, 1800, 1900, 2100], [4, 20, 14, 10, 24, 4, 3]);
        }
        nm = this.raceName(cls, age, fem, c, s);
      }
      const info = CLASS_INFO[cls];
      const wr: 0 | 1 | 2 | 3 = info.level <= 3 ? 0 : cls === 'g1' || cls === 'intl' || cls === 'gp' ? 1 : rng.next() < 0.3 ? 3 : 2;
      const [lo, hi] = info.field;
      out.push({
        id: temp ? -1 : this.st.nextId++, day: d, post: 8 - R + i, no: i + 1 + (12 - R), c, s, ds, cls, nm, age, fem, wr,
        max: isBig(cls) ? lo + randInt(rng, hi - lo + 1) : clamp(Math.round(perRace - 1.5 + rng.next() * 3), Math.max(8, lo - 2), hi), prize: info.prize * (big && i === mainIdx ? 1 : 1), wx, go: this.goingFor(wx, s), st: 0,
      });
    }
    return out;
  }
  private wpick<T>(v: T[], w: number[]): T {
    const tot = w.reduce((a, b) => a + b, 0);
    let x = this.rng.next() * tot;
    for (let i = 0; i < v.length; i++) { x -= w[i]; if (x < 0) return v[i]; }
    return v[v.length - 1];
  }
  private rollWeather(winter: boolean): Weather {
    return this.wpick([0, 1, 2, 3, 4] as Weather[], [46, 30, 12, 9, winter ? 4 : 0]);
  }
  private goingFor(wx: Weather, s: Surf): Going {
    const r = this.rng.next();
    if (wx === 0) return (r < 0.9 ? 0 : 1) as Going;
    if (wx === 1) return (r < 0.65 ? 0 : r < 0.95 ? 1 : 2) as Going;
    if (wx === 2) return (r < 0.2 ? 0 : r < 0.75 ? 1 : 2) as Going;
    if (wx === 3) return (r < 0.35 ? 2 : r < 0.75 ? (s === 'D' ? 3 : 2) : 3) as Going;
    return (r < 0.5 ? 1 : 2) as Going;
  }
  private raceName(cls: Cls, age: AgeCond, fem: 1 | undefined, c: number, s: Surf): string {
    const rng = this.rng;
    const ageL = age === '2' ? '2歳' : age === '3' ? '3歳' : age === '3+' ? '3歳以上' : '4歳以上';
    const femL = fem ? '牝馬' : '';
    if (cls === 'debut') return `2歳新馬`;
    if (cls === 'maiden') return `${ageL}未勝利`;
    if (cls === 'g2' || cls === 'g3') {
      const w = pick(rng, G_WORDS);
      return rng.next() < 0.15 ? `${COURSES[c].short}${s === 'D' ? 'ダート' : ''}記念` : `${femL ? '牝馬' : ''}${w}${pick(rng, G_SUFFIX)}`;
    }
    if (cls === 'open' || (cls === 'c3' && rng.next() < 0.6) || (cls === 'c2' && rng.next() < 0.4)) return `${pick(rng, G_WORDS)}${pick(rng, SP_SUFFIX)}`;
    return `${ageL}${femL}${CLASS_INFO[cls].name}`;
  }

  // ======== 出馬表 ========
  private eligible(h: Horse, r: Race, relax: number): boolean {
    if (h.foreign || h.next !== undefined) return false;
    if (r.age === '2' && h.age !== 2) return false;
    if (r.age === '3' && h.age !== 3) return false;
    if (r.age === '3+' && h.age < 3) return false;
    if (r.age === '4+' && h.age < 4) return false;
    if (r.fem && h.sex !== 1) return false;
    const rest = r.day - h.last;
    if (rest < (relax >= 2 ? 5 : 6) || h.fat > (relax >= 2 ? 90 : 72)) return false;
    const cl = classLevel(h);
    switch (r.cls) {
      case 'debut': return h.n[0] === 0;
      case 'maiden': return h.wins === 0 && (relax >= 1 || h.n[0] > 0 || h.age >= 3);
      case 'c1': return cl === 1 || (relax >= 1 && cl === 0 && h.n[0] > 0);
      case 'c2': return cl === 2 || (relax >= 1 && cl === 1);
      case 'c3': return cl === 3 || (relax >= 1 && cl === 2);
      case 'open': return cl >= 4 || (relax >= 1 && cl === 3);
      case 'g3': case 'g2': return cl >= 3 || (relax >= 1 && cl >= 1);
      default: return cl >= 2 || relax >= 1;
    }
  }

  private buildCard(r: Race, today: number, temp: boolean): boolean {
    const st = this.st, rng = this.rng;
    const big = isBig(r.cls);
    let cand: Horse[] = [];
    for (let relax = 0; relax < 3 && cand.length < Math.max(8, r.max); relax++) cand = st.horses.filter((x) => this.eligible(x, r, relax));
    if (cand.length < 8 && CLASS_INFO[r.cls].graded && !isBig(r.cls)) {
      r.fem = undefined; if (r.age !== '2') r.age = '3+';
      cand = st.horses.filter((x) => this.eligible(x, r, 2));
    }
    // 頭数がそろわない条件戦は、出走できる馬の多いクラス・年齢条件に番組を変更する
    if (cand.length < 8 && !CLASS_INFO[r.cls].graded) {
      let best: { cls: Cls; age: AgeCond; n: number } | null = null;
      for (const cls of ['maiden', 'c1', 'c2', 'c3', 'open'] as Cls[]) for (const age of ['3+'] as AgeCond[]) {
        const n = st.horses.filter((x) => this.eligible(x, { ...r, cls, age, fem: undefined }, 1)).length;
        if (!best || n > best.n) best = { cls, age, n };
      }
      if (best && best.n > cand.length) {
        r.cls = best.cls; r.age = best.age; r.fem = undefined; r.prize = CLASS_INFO[best.cls].prize;
        r.nm = this.raceName(best.cls, best.age, undefined, r.c, r.s);
        cand = st.horses.filter((x) => this.eligible(x, r, 1));
      }
    }
    const day = r.day;
    const suit = (x: Horse) => {
      const sa = r.s === 'T' ? x.turf : x.dirt;
      return sa * 0.9 + distApt(x, r.ds) * 0.8 + Math.min(30, day - x.last) * 0.6 - x.fat * 0.3 + rng.next() * 35;
    };
    let chosen: Horse[];
    if (big || r.cls === 'g2' || r.cls === 'g3') {
      // 重賞は賞金と実力の上位から、条件に向く馬が出走
      const scm = new Map(cand.map((x) => [x.id, Math.log10(1e6 + x.earn) * 30 + overall(statsOf(x, day)) * 1.2 + suit(x) * 0.35]));
      const byScore = (a: Horse, b: Horse) => scm.get(b.id)! - scm.get(a.id)!;
      chosen = cand.filter((x) => (r.s === 'T' ? x.turf : x.dirt) >= 45 && distApt(x, r.ds) >= 20).sort(byScore);
      if (chosen.length < 8) chosen = [...cand].sort(byScore);
    } else {
      chosen = cand.filter((x) => (r.s === 'T' ? x.turf : x.dirt) >= 40 && distApt(x, r.ds) >= 10).map((x) => ({ x, v: suit(x) })).sort((a, b) => b.v - a.v).map((o) => o.x);
      if (chosen.length < 8) { const sm = new Map(cand.map((x) => [x.id, suit(x)])); chosen = [...cand].sort((a, b) => sm.get(b.id)! - sm.get(a.id)!); }
    }
    let field = chosen.slice(0, r.max);
    // 国際招待：海外馬が参戦
    if (r.cls === 'intl' && !temp) {
      const used = new Set(st.horses.map((x) => x.name));
      const nF = 3 + randInt(rng, 3);
      field = field.slice(0, Math.max(8, r.max - nF));
      for (let i = 0; i < nF; i++) { const fh = makeForeign(rng, st.nextId++, used, st.jockeys); st.horses.push(fh); field.push(fh); }
    }
    // それでも足りなければ年齢条件だけ満たす馬で補充
    if (field.length < 8) {
      const extra = st.horses.filter((x) => !field.includes(x) && !x.foreign && x.next === undefined && day - x.last >= 2 && (r.age === '2' ? x.age === 2 : x.age >= 3) && (!r.fem || x.sex === 1));
      field.push(...extra.sort((a, b) => a.fat - b.fat).slice(0, 8 - field.length));
    }
    if (field.length < 5) return false;
    // 8頭に満たない条件戦は、その日が7レース以上なら不成立（番組から外す）
    if (!temp && field.length < 8 && !CLASS_INFO[r.cls].graded && this.racesOn(r.day).length > 6) return false;
    // 枠順（抽選）
    for (let i = field.length - 1; i > 0; i--) { const j = randInt(rng, i + 1); [field[i], field[j]] = [field[j], field[i]]; }
    const frames = frameOf(field.length);
    const yd = ((day % 240) + 240) % 240;
    const ratings = field.map((x) => overall(statsOf(x, day)) + Math.log10(1e6 + x.earn) * 3);
    const med = [...ratings].sort((a, b) => a - b)[Math.floor(ratings.length / 2)];
    const usedJ = new Set<number>();
    const e: Entry[] = field.map((x, i) => {
      let w: number;
      const baseAge = x.age === 2 ? 55 : x.age === 3 ? (r.age === '3' ? 57 : yd < 150 ? 54 : 56) : 58;
      if (r.wr === 3) w = clamp(Math.round(56 + (ratings[i] - med) / 3), 50, 59);
      else w = baseAge - (x.sex === 1 ? 2 : 0) + (r.wr === 2 ? Math.min(3, x.gw) - 1 : 0);
      let j = x.jk;
      if (j < 0 || usedJ.has(j)) {
        const free = st.jockeys.filter((k) => !usedJ.has(k.id) && k.id !== x.jk);
        const good = overall(statsOf(x, day)) > 62;
        j = (good ? free.sort((a, b) => b.skill - a.skill).slice(0, 8) : free)[randInt(rng, Math.min(free.length, good ? 8 : free.length))]?.id ?? 0;
      }
      usedJ.add(j);
      const lastBw = x.rec[0]?.bw ?? x.bw;
      const bw = Math.round((x.bw + gauss(rng) * 4 + (x.age === 2 ? -6 : 0)) / 2) * 2;
      x.next = temp ? undefined : r.id;
      if (temp) x.next = -1;
      return { h: x.id, n: x.name, a: x.age, sx: x.sex, j, w, bw, bd: x.rec.length ? bw - lastBw : 0, f: frames[i], no: i + 1, sy: x.style };
    });
    r.e = e;
    r.st = 1;
    r.ct = today * TPD;
    r.np = 0;
    if (!temp) {
      r.drift = e.map(() => Math.round(gauss(rng) * 0.08 * 1000) / 1000);
      r.npc = e.map(() => 0);
      r.q0 = this.publicQRaw(r).map((v) => Math.round(v * 1e5) / 1e5);
      this.reporters(r);
      // 大レースのニュースは当日に1本だけ（経済ニュース欄を圧迫しないように）
    }
    return true;
  }

  /** 公開情報からのNPC・記者の予想（各馬の勝率の見立て）。レース結果は参照しない */
  publicScore(r: Race, noise?: Rng, sd = 0): number[] {
    const e = r.e ?? [];
    const ref = vRef(r.ds, r.s, r.go);
    return e.map((x) => {
      if (x.sc) return -Infinity;
      const h = this.horse(x.h);
      if (!h) return -5;
      // 当日までに回復する疲労を見込む
      const fatOnDay = Math.max(0, h.fat - 9 * Math.max(0, r.day - this.h.day));
      const sh = simHorse(fatOnDay === h.fat ? h : { ...h, fat: fatOnDay }, x, r, this.jockey(x.j), r.day);
      let s = expectScore(sh, r.ds, ref);
      // 近走の着順・騎手の人気（人は実績と人気騎手を好む）
      const rec = h.rec.slice(0, 3).filter((q) => q.o > 0);
      if (rec.length) s += 0.1 * (0.5 - rec.reduce((a, q) => a + q.o / q.f, 0) / rec.length);
      const j = this.jockey(x.j);
      if (j) s += (j.pop - 60) * 0.002;
      if (h.foreign) s += 0.12;
      if (noise && sd) s += gauss(noise) * sd * 0.5;
      return s;
    });
  }
  private qCache = new Map<string, number[]>();
  publicQ(r: Race): number[] {
    // 出馬表確定時のNPCの見立て（以後は人気の揺らぎ drift で動く）。取消・除外の馬は除いて正規化
    if (r.q0) {
      const e = r.e ?? [];
      const a = r.q0.map((v, i) => (e[i]?.sc ? 0 : v));
      const tot = a.reduce((x, y) => x + y, 0) || 1;
      return a.map((v) => v / tot);
    }
    const ck = `${r.id}:${this.h.day}:${(r.e ?? []).map((x) => x.sc ?? 0).join('')}`;
    const hit = this.qCache.get(ck);
    if (hit) return hit;
    if (this.qCache.size > 300) this.qCache.clear();
    const v = this.publicQRaw(r);
    this.qCache.set(ck, v);
    return v;
  }
  private publicQRaw(r: Race): number[] {
    const sc = this.publicScore(r);
    const mx = Math.max(...sc.filter(Number.isFinite));
    const ex = sc.map((s) => (Number.isFinite(s) ? Math.exp((s - mx) / NPC_TEMP) : 0));
    const tot = ex.reduce((a, b) => a + b, 0) || 1;
    return ex.map((v) => v / tot);
  }

  /** 記者3人の印と展望（不確実な分析） */
  private reporters(r: Race) {
    const e = r.e!;
    const rng = this.rng;
    const base = this.publicScore(r);
    r.mk = [0, 1, 2].map(() => {
      const sc = base.map((v) => v + gauss(rng) * 0.275);
      const ord = sc.map((v, i) => ({ v, i })).sort((a, b) => b.v - a.v).map((o) => o.i);
      const m = e.map(() => 0);
      [1, 2, 3, 4, 4].forEach((mark, k) => { if (ord[k] !== undefined) m[ord[k]] = mark; });
      const ana = ord.slice(5, 10);
      if (ana.length) m[ana[randInt(rng, ana.length)]] = 5;
      return m;
    });
    const honmei = r.mk[0].indexOf(1), ana = r.mk[0].indexOf(5);
    const nN = e.filter((x) => x.sy === 0).length, nS = e.filter((x) => x.sy === 1).length;
    const memo: string[] = [];
    memo.push(nN >= 3 ? `逃げ馬が${nN}頭そろい、先手争いは激しくなりそう。前半が流れれば差し・追込馬の出番か。` : nN === 0 ? `はっきりした逃げ馬が不在。スローペースから${nS >= 4 ? '先行勢' : '瞬発力勝負'}になる可能性が高い。` : nN === 1 ? `逃げ馬は${e.find((x) => x.sy === 0)!.no}番の1頭だけ。単騎で楽に運べればしぶとい。` : `逃げ馬は2頭。平均ペース前後で流れそうで、展開の紛れは少なそう。`);
    const comment = (i: number, lead: string) => {
      const x = e[i];
      const h = this.horse(x.h);
      if (!h) return `${lead}${x.no}番${x.n}。`;
      const lr = h.rec[0];
      const dA = distApt(h, r.ds);
      const sA = r.s === 'T' ? h.turf : h.dirt;
      const parts: string[] = [];
      if (lr && lr.o > 0) parts.push(lr.o === 1 ? `前走を快勝` : lr.o <= 3 ? `前走${lr.o}着と好調` : `前走${lr.o}着から巻き返し狙い`);
      else if (!lr) parts.push(h.foreign ? `海外G1を${h.g1}勝の実績馬` : `デビュー戦`);
      parts.push(dA >= 80 ? `${r.ds}mは得意距離` : dA >= 50 ? `${r.ds}mは守備範囲` : `距離は課題`);
      if (sA >= 80) parts.push(`${SURF_NAME[r.s]}巧者`);
      if (r.go >= 2 && h.heavy >= 65) parts.push('道悪も苦にしない');
      const j = this.jockey(x.j);
      if (j && j.skill >= 85) parts.push(`名手${j.name.split(' ')[0]}騎手の手綱も心強い`);
      if (h.cond >= 1) parts.push('追い切りの動きが目立った');
      return `${lead}${x.no}番${x.n}（${STYLE_NAME[x.sy]}）。${parts.join('、')}。`;
    };
    if (honmei >= 0) memo.push(comment(honmei, '本命は'));
    if (ana >= 0) memo.push(comment(ana, '穴なら'));
    memo.push(`馬場は${r.wx === 0 ? '晴れ' : '天候に注意'}・${GOING_NAME[r.go]}の見込み。`);
    r.memo = memo;
  }

  // ======== 時間の進行 ========
  stepDay(day: number) {
    const st = this.st;
    if (!st.init) return;
    for (let d = st.lastDay + 1; d <= day; d++) this.dayProc(d);
    st.lastDay = Math.max(st.lastDay, day);
  }

  private dayProc(d: number) {
    const st = this.st, rng = this.rng;
    if (d > 0 && d % 240 === 0) this.yearRollover(d);
    for (const x of st.horses) {
      x.fat = Math.max(0, Math.round(x.fat - 9));
      // 調子は3日に1回動く（約0.78σの一様乱数で近似。計算を軽く）
      if ((x.id + d) % 3 === 0) x.cond = Math.round(clamp(x.cond + (rng.next() - 0.5) * 2.7 - x.cond * 0.35, -2, 2) * 10) / 10;
    }
    // 当日の天候が予報から変わることがある
    const today = this.racesOn(d);
    if (today.length && rng.next() < 0.25) {
      const wx = this.rollWeather(((d % 240) + 240) % 240 >= 180);
      for (const r of today) if (r.st === 1) { r.wx = wx; r.go = this.goingFor(wx, r.s); }
    }
    this.ensureSchedule(d);
    const big = today.find((r) => isBig(r.cls));
    if (big) {
      this.h.news({
        title: `きょう${big.nm}　${COURSES[big.c].name}に大観衆`,
        body: `年間屈指の大レース「${big.nm}」（${CLASS_INFO[big.cls].name}・${SURF_NAME[big.s]}${big.ds}m）が行われる。来場者の増加で競馬場周辺の商業施設やコンビニの客足が伸びる見込み。`,
        importance: 2, tone: 'pos', sectors: [], companies: [], kind: 'macro',
      });
    }
    this.prune(d);
  }

  stepTick() {
    const st = this.st;
    if (!st.init) return;
    const T = this.h.tick;
    let changed = false;
    let anyDue = false;
    for (const r of st.races) if (r.st === 1 && absTick(r) <= T) { anyDue = true; break; }
    if (anyDue) {
      const due = st.races.filter((r) => r.st === 1 && absTick(r) <= T).sort((a, b) => absTick(a) - absTick(b));
      for (const r of due) { this.resolve(r); changed = true; }
      for (const w of st.w5) if (w.st === 1 && w.rs.every((id) => this.race(id)?.st === 3)) { this.settleW5(w); changed = true; }
    }
    // NPCの投票は数ティックに1回（締め切り直前は毎ティック）。負荷を抑えるため
    for (const r of st.races) if (r.st === 1 && ((T + r.id) % 6 === 0 || absTick(r) - T <= 1)) this.npcStep(r, T);
    for (const w of st.w5) if (w.st === 1) { const r0 = this.race(w.rs[0]); if (r0) w.np = r0.np ?? 0; }
    if (changed) this.h.changed();
  }

  /** NPCの投票（発走が近づくほど票が集まり、人気は少しずつ動く） */
  private npcStep(r: Race, T: number) {
    const rng = this.rng;
    const e = r.e!;
    const end = absTick(r);
    const start = r.ct ?? end - 24;
    const tau = clamp((T - start) / Math.max(1, end - start), 0, 1);
    const np = 0.04 + 0.96 * tau * tau;
    // 低確率で出走取消（締め切り前）
    if (this.starters(r) > 8 && rng.next() < 0.0022) {
      const live = e.map((x, i) => (x.sc ? -1 : i)).filter((i) => i >= 0);
      const i = live[randInt(rng, live.length)];
      e[i].sc = 1;
      r.npc![i] = 0;
      const h = this.horse(e[i].h);
      if (h) h.next = undefined;
      const mine = this.st.tickets.some((t) => t.st === 0 && ((!t.w5 && t.r === r.id) || (t.w5 && this.win5(t.r)?.rs.includes(r.id))));
      if (mine) this.h.notify(`${COURSES[r.c].short}${r.no}R ${e[i].no}番${e[i].n}が出走取消。該当する馬券は返還されます`, 'neu');
    }
    if (np <= (r.np ?? 0)) return;
    const base = this.publicQ(r);
    for (let i = 0; i < e.length; i++) r.drift![i] = Math.round((r.drift![i] + (rng.next() - 0.5) * 0.08 - r.drift![i] * 0.06) * 1000) / 1000;
    const w = base.map((q, i) => (e[i].sc ? 0 : q * Math.exp(r.drift![i])));
    const wt = w.reduce((a, b) => a + b, 0) || 1;
    const total = this.salesWin(r);
    const add = total * (np - (r.np ?? 0));
    for (let i = 0; i < e.length; i++) r.npc![i] = Math.round(r.npc![i] + (add * w[i]) / wt);
    r.np = np;
  }
  /** NPCの単勝売上の最終見込み（クラス・頭数で変わる） */
  salesWin(r: Race): number {
    const n = (r.e ?? []).length || 12;
    return CLASS_INFO[r.cls].sales * 0.08 * (0.6 + n / 30) * (weekdayOf(r.day) === 6 ? 1.1 : 1);
  }

  // ======== オッズ ========
  private qOf(r: Race): Q {
    const q: Q = [];
    const e = r.e ?? [];
    const tot = (r.npc ?? []).reduce((a, b, i) => a + (e[i]?.sc ? 0 : b), 0);
    e.forEach((x, i) => (q[x.no] = x.sc || !tot ? (tot ? 0 : 1 / e.length) : (r.npc![i] ?? 0) / tot));
    return q;
  }
  private npcWinTotal(r: Race): number { const e = r.e ?? []; return (r.npc ?? []).reduce((a, b, i) => a + (e[i]?.sc ? 0 : b), 0); }
  private pvSum(r: Race, t: BetType, f: FieldInfo): number {
    let s = 0;
    for (const [k, v] of Object.entries(r.pv ?? {})) { const [tt, kk] = k.split(':'); if (tt === t && !isRefund(t, kk, f)) s += v; }
    return s;
  }
  /** 券種の売上（返還分を除く） */
  private poolCache = new Map<string, number>();
  pool(r: Race, t: BetType): number {
    const ck = `${r.id}:${t}:${this.npcWinTotal(r)}:${Object.keys(r.pv ?? {}).length}:${Object.values(r.pv ?? {}).reduce((a, b) => a + b, 0)}:${(r.e ?? []).map((x) => x.sc ?? 0).join('')}`;
    const hit = this.poolCache.get(ck);
    if (hit !== undefined) return hit;
    if (this.poolCache.size > 200) this.poolCache.clear();
    const v = this.poolRaw(r, t);
    this.poolCache.set(ck, v);
    return v;
  }
  private poolRaw(r: Race, t: BetType): number {
    const f = this.fieldOf(r);
    // 取消・除外の馬のNPC票は返還済み（q=0）なので、NPCの売上は単勝票から換算した額そのもの
    return npcTotal(t, this.npcWinTotal(r)) + this.pvSum(r, t, f);
  }
  votes(r: Race, t: BetType, key: string): number {
    const f = this.fieldOf(r);
    if (isRefund(t, key, f)) return 0;
    return npcTotal(t, this.npcWinTotal(r)) * shareOf(t, key, this.qOf(r), f) + (r.pv?.[`${t}:${key}`] ?? 0);
  }
  /** 参考オッズ（確定後は確定オッズ） */
  odds(r: Race, t: BetType, key: string): number {
    if (t === 'win' && r.fo) { const i = (r.e ?? []).findIndex((x) => String(x.no) === key); return r.fo[i] ?? 0; }
    return oddsFrom(this.pool(r, t), this.votes(r, t, key), t);
  }
  winOdds(r: Race): number[] {
    if (r.fo) return r.fo;
    const pool = this.pool(r, 'win');
    const q = this.qOf(r), nt = npcTotal('win', this.npcWinTotal(r));
    return (r.e ?? []).map((x) => (x.sc ? 0 : oddsFrom(pool, nt * (q[x.no] ?? 0) + (r.pv?.[`win:${x.no}`] ?? 0), 'win')));
  }
  popularity(r: Race): number[] {
    if (r.fp) return r.fp;
    const o = this.winOdds(r);
    return o.map((v) => (v ? 1 + o.filter((w) => w && w < v).length : 0));
  }
  /** 複勝オッズの幅（他の2頭が人気馬なら下限、人気薄なら上限） */
  placeRange(r: Race): [number, number][] {
    if (r.fpl) return r.fpl;
    const e = r.e ?? [];
    const pc = placeCount(this.starters(r));
    if (!pc) return e.map(() => [0, 0]);
    const pool = this.pool(r, 'plc');
    const net = pool * (1 - TAKEOUT.plc);
    const q = this.qOf(r), f = this.fieldOf(r), nt = npcTotal('plc', this.npcWinTotal(r));
    const nums = f.nums;
    const v = e.map((x) => (x.sc ? 0 : (nt * pTop(q, nums, x.no, pc)) / pc + (r.pv?.[`plc:${x.no}`] ?? 0)));
    const live = v.map((x, i) => i).filter((i) => !e[i].sc);
    const calc = (i: number, others: number[]) => {
      const W = v[i] + others.reduce((a, j) => a + v[j], 0);
      return Math.max(1, Math.floor(((v[i] + (net - W) / pc) / v[i]) * 10) / 10);
    };
    return e.map((x, i) => {
      if (x.sc || !v[i]) return [0, 0];
      const others = live.filter((j) => j !== i).sort((a, b) => v[b] - v[a]);
      return [calc(i, others.slice(0, pc - 1)), calc(i, others.slice(-(pc - 1)))];
    });
  }
  /** 券種の人気順の組番（オッズ表示用） */
  topCombos(r: Race, t: BetType, n = 30): { k: string; o: number }[] {
    const f = this.fieldOf(r);
    const q = this.qOf(r);
    const nt = npcTotal(t, this.npcWinTotal(r));
    const pool = this.pool(r, t);
    const arr: { k: string; v: number }[] = [];
    for (const [k, s] of allShares(t, q, f)) if (!isRefund(t, k, f)) arr.push({ k, v: nt * s + (r.pv?.[`${t}:${k}`] ?? 0) });
    arr.sort((a, b) => b.v - a.v);
    return arr.slice(0, n).map((a) => ({ k: a.k, o: oddsFrom(pool, a.v, t) }));
  }

  /** 払戻の組番の人気順（確定時の票数から計算・キャッシュ） */
  payPop(r: Race, p: Pay): number {
    if (p.p) return p.p;
    const nt = npcTotal(p.t, this.npcWinTotal(r));
    const f = this.fieldOf(r);
    const v = p.v ?? this.votes(r, p.t, p.k);
    p.p = 1 + (nt > 0 ? countAbove(p.t, this.qOf(r), f, v / nt) : 0) + (p.pa ?? 0);
    return p.p;
  }

  // ======== 馬券の購入 ========
  quote(it: BuyItem): Quote {
    const empty = (error: string): Quote => ({ keys: [], invalid: 0, dup: 0, n: 0, total: 0, error });
    if (!Number.isInteger(it.unit) || it.unit < 100 || it.unit % 100 !== 0) return empty('1点あたりの金額は100円単位で指定してください');
    if (it.w5) {
      const w = this.win5(it.raceId);
      if (!w) return empty('WIN5が見つかりません');
      const r0 = this.race(w.rs[0]);
      if (w.st !== 1 || !r0 || this.h.tick >= absTick(r0)) return empty('WIN5は締め切りました');
      const ex = expandW5(it.spec.sel, w.rs.map((id) => this.fieldOf(this.race(id)!)));
      if (!ex.keys.length) return { ...ex, n: 0, total: 0, error: '5レースすべてで1頭以上選んでください' };
      return { ...ex, n: ex.keys.length, total: ex.keys.length * it.unit };
    }
    const r = this.race(it.raceId);
    if (!r || !r.e) return empty('出馬表が確定していません');
    if (r.st !== 1 || this.h.tick >= absTick(r)) return empty('このレースの発売は締め切りました');
    if (it.spec.t === 'w5') return empty('WIN5は専用の画面から購入してください');
    if (!isSold(it.spec.t, this.starters(r))) return empty(`出走頭数${this.starters(r)}頭のため${BET_NAME[it.spec.t]}は発売していません`);
    const ex = expand(it.spec, this.fieldOf(r));
    if (!ex.keys.length) return { ...ex, n: 0, total: 0, error: '有効な組み合わせがありません' };
    return { ...ex, n: ex.keys.length, total: ex.keys.length * it.unit };
  }

  buy(items: BuyItem[]): { ok: boolean; error?: string; tickets: Ticket[] } {
    { const ab = gambleBlock(this.h.s); if (ab) return { ok: false, error: ab, tickets: [] }; }
    const qs = items.map((it) => this.quote(it));
    const bad = qs.findIndex((q) => q.error);
    if (bad >= 0) return { ok: false, error: qs[bad].error, tickets: [] };
    const total = qs.reduce((a, q) => a + q.total, 0);
    if (total > this.h.s.cash) return { ok: false, error: `現金が足りません（合計${total.toLocaleString()}円）`, tickets: [] };
    const st = this.st;
    const out: Ticket[] = [];
    items.forEach((it, i) => {
      const q = qs[i];
      const lbl = this.ticketLabel(it, q.n);
      if (!this.h.pay(q.total, 'racing', `馬券購入 ${lbl}`)) return;
      const tk: Ticket = {
        id: st.nextId++, r: it.raceId, w5: it.w5 ? 1 : undefined, spec: JSON.parse(JSON.stringify(it.spec)), u: it.unit, n: q.n, tot: q.total,
        day: this.h.day, tick: this.h.tick, st: 0, ret: 0, rf: 0, hit: [], lbl,
      };
      // 購入時点で取消になっている馬（展開時に除外済み）を記録して、確定時に同じ組み合わせを再現する
      tk.xo = it.w5 ? this.win5(it.raceId)!.rs.map((id) => this.fieldOf(this.race(id)!).out) : this.fieldOf(this.race(it.raceId)!).out;
      if (it.w5) { const w = this.win5(it.raceId)!; for (const k of q.keys) w.pv[k] = (w.pv[k] ?? 0) + it.unit; }
      else { const r = this.race(it.raceId)!; r.pv ??= {}; for (const k of q.keys) r.pv[`${it.spec.t}:${k}`] = (r.pv[`${it.spec.t}:${k}`] ?? 0) + it.unit; }
      st.tickets.unshift(tk);
      st.stats.bought += q.total;
      st.stats.tickets++;
      out.push(tk);
    });
    if (st.tickets.length > MAX_TICKETS) this.trimTickets();
    this.h.changed();
    return { ok: out.length === items.length, tickets: out, error: out.length === items.length ? undefined : '一部の馬券を購入できませんでした' };
  }
  ticketLabel(it: BuyItem, n: number): string {
    if (it.w5) { const w = this.win5(it.raceId); return `WIN5（${w ? this.dayShort(w.day) : ''}・${n}点）`; }
    const r = this.race(it.raceId)!;
    return `${COURSES[r.c].short}${r.no}R ${betLabel(it.spec, n)}`;
  }
  private dayShort(d: number) { const m = Math.floor((d % 240) / 20); return `${((m + 3) % 12) + 1}/${(d % 20) + 1}`; }
  private trimTickets() {
    const st = this.st;
    while (st.tickets.length > MAX_TICKETS) {
      const i = st.tickets.map((t) => t.st).lastIndexOf(1);
      if (i < 0) break;
      st.tickets.splice(i, 1);
    }
  }

  // ======== レースの実行と確定 ========
  /** 発走：結果を一度だけ確定させて保存し、払戻を行う */
  private resolve(r: Race) {
    if (r.st !== 1 || !r.e) return;
    const rng = this.h.casinoRng;
    // 競走除外（ゲート内で暴れるなど。発走直前の低確率）
    if (this.starters(r) > 8 && rng.next() < 0.012) {
      const live = r.e.map((x, i) => (x.sc ? -1 : i)).filter((i) => i >= 0);
      const i = live[Math.floor(rng.next() * live.length)];
      r.e[i].sc = 2;
    }
    // 確定オッズ
    r.fo = this.winOdds(r);
    r.fp = this.popularity(r);
    r.fpl = this.placeRange(r);
    this.runRace(r, rng, false);
    this.settleRace(r);
  }

  /** シミュレーションを走らせ、着順・タイム・成績を記録する */
  runRace(r: Race, rng: Rng, warm: boolean): RaceResult {
    const st = this.st;
    const e = r.e!;
    // 参照できない馬（念のため）は競走除外として扱う
    e.forEach((x) => { if (!x.sc && !this.horse(x.h)) x.sc = 2; });
    const live = e.map((x, i) => (x.sc ? -1 : i)).filter((i) => i >= 0);
    const sims = live.map((i) => simHorse(this.horse(e[i].h)!, e[i], r, this.jockey(e[i].j), r.day));
    const out = simulate({ course: COURSES[r.c], surf: r.s, dist: r.ds, going: r.go }, sims, rng);
    const n = e.length;
    const tms = new Array<number>(n).fill(0);
    const raw = new Array<number>(n).fill(0);
    live.forEach((i, k) => { raw[i] = out.fin[k]; tms[i] = Math.round(out.fin[k] * 1000); });
    // 着順（写真判定でも差がつかない＝0.25ミリ秒未満なら同着。同着の馬は同じタイム）
    const ord = [...live].sort((a, b) => raw[a] - raw[b]);
    const rk = new Array<number>(n).fill(0);
    ord.forEach((i, k) => {
      const tie = k > 0 && raw[i] - raw[ord[k - 1]] < 0.00025;
      rk[i] = tie ? rk[ord[k - 1]] : k + 1;
      if (tie) tms[i] = tms[ord[k - 1]];
    });
    const mg = new Array<string>(n).fill('');
    // 着差は確定した着順から決める（同じ順位だけが「同着」。タイムが同じでも順位が違えばハナ差）
    ord.forEach((i, k) => {
      if (k === 0) return;
      const j = ord[k - 1];
      mg[i] = rk[i] === rk[j] ? '同着' : marginOf(Math.max(0.001, (raw[i] - raw[j]) * 1000));
    });
    const ps = new Array<string>(n).fill('');
    const l3 = new Array<number>(n).fill(0);
    const K = r.ds / 100;
    live.forEach((i, k) => {
      ps[i] = out.pass[k].join('-');
      l3[i] = Math.round((out.cp[k][K] - out.cp[k][K - 6]) * 1000);
    });
    const f3 = Math.round(Math.min(...out.cp.map((c) => c[6])) * 1000);
    const lead600 = Math.min(...out.cp.map((c) => c[K - 6]));
    const b3 = Math.round((Math.min(...out.fin) - lead600) * 1000);
    const pace: 'H' | 'M' | 'S' = out.pace > 0.0048 ? 'H' : out.pace < -0.001 ? 'S' : 'M';
    const res: RaceResult = { ord, rk, t: tms, mg, ps, l3, f3, b3, pace, pay: [], sales: {} };
    if (rk.filter((x) => x === 1).length > 1 || ord.some((i, k) => k > 0 && rk[i] === rk[ord[k - 1]])) res.dh = 1;
    if (ord.length > 1 && tms[ord[1]] - tms[ord[0]] < 50) res.photo = 1;
    r.res = res;
    if (!warm) {
      const cp: (number[] | null)[] = e.map(() => null), ln: (number[] | null)[] = e.map(() => null);
      live.forEach((i, k) => { cp[i] = out.cp[k]; ln[i] = out.ln[k]; });
      r.rp = encodeReplay(cp, ln);
    }
    // 成績・賞金・疲労
    const q = warm ? this.publicQ(r) : null;
    const pop = warm ? q!.map((v) => 1 + q!.filter((w) => w > v).length) : r.fp!;
    const fo = warm ? q!.map((v) => (v ? Math.max(1, Math.floor((0.8 / v) * 10) / 10) : 0)) : r.fo!;
    const prizeShare = (i: number) => {
      const rr = rk[i];
      if (!rr || rr > 5) return 0;
      const same = ord.filter((j) => rk[j] === rr).length;
      let sum = 0;
      for (let p = rr; p < rr + same && p <= 5; p++) sum += PRIZE_RATIO[p - 1];
      return (r.prize * sum) / same;
    };
    e.forEach((x, i) => {
      const h = this.horse(x.h);
      if (!h) return;
      if (h.next === r.id || warm) h.next = undefined;
      const run: Run = { d: r.day, r: warm ? -1 : r.id, c: r.c, s: r.s, ds: r.ds, g: r.go, nm: r.nm, cl: r.cls, f: live.length, no: x.no, p: pop[i] || 0, o: rk[i], t: tms[i], l3: l3[i], m: rk[i] === 1 ? (ord[1] !== undefined ? '-' + marginOf(tms[ord[1]] - tms[i]) : '') : mg[i], j: x.j, w: x.w, bw: x.bw, ps: ps[i], od: fo[i] || 0 };
      h.rec.unshift(run);
      if (h.rec.length > 10) h.rec.length = 10;
      if (x.sc) return;
      h.n[0]++;
      if (rk[i] >= 1 && rk[i] <= 3) h.n[rk[i]]++;
      if (rk[i] === 1) {
        h.wins++;
        if (CLASS_INFO[r.cls].graded) h.gw++;
        if (isBig(r.cls)) h.g1++;
      }
      h.earn += Math.round(prizeShare(i));
      h.last = r.day;
      h.fat = clamp(h.fat + 14 + r.ds / 160, 0, 100);
      h.bw = Math.round((h.bw * 3 + x.bw) / 4 / 2) * 2;
      const j = this.jockey(x.j);
      if (j) { j.rides++; if (rk[i] === 1) { j.wins++; j.yWins++; } if (rk[i] <= 3) j.top3++; }
    });
    if (!warm && CLASS_INFO[r.cls].graded) {
      const wi = ord[0];
      st.hist.unshift({ d: r.day, nm: r.nm, cls: r.cls, h: e[wi].h, hn: e[wi].n, j: e[wi].j });
      if (st.hist.length > 200) st.hist.length = 200;
    }
    if (warm) { r.st = 3; }
    return res;
  }

  /** 払戻金の計算と、プレイヤーの馬券の精算 */
  private settleRace(r: Race) {
    const res = r.res!;
    const e = r.e!;
    const f = this.fieldOf(r);
    const rank: Record<number, number> = {};
    e.forEach((x, i) => (rank[x.no] = res.rk[i]));
    const q = this.qOf(r);
    const winTot = this.npcWinTotal(r);
    const pays: Pay[] = [];
    const seqs = topSequences(rank, 3);
    const nStart = this.starters(r);
    for (const t of ['win', 'plc', 'wak', 'qui', 'exa', 'wid', 'trio', 'tri'] as BetType[]) {
      if (!isSold(t, nStart)) continue;
      const winners = winningKeys(t, rank, f.frame, seqs);
      const nt = npcTotal(t, winTot);
      const pvOf = (k: string) => r.pv?.[`${t}:${k}`] ?? 0;
      const vm = new Map<string, number>();
      const vote = (k: string) => { let v = vm.get(k); if (v === undefined) { v = isRefund(t, k, f) ? 0 : nt * shareOf(t, k, q, f) + pvOf(k); vm.set(k, v); } return v; };
      // 売上（返還分を除く）：取消・除外の馬のNPC票は返還済み（q=0）なので、NPCのシェアの合計は常に1
      const valid = 1;
      const pvT = Object.entries(r.pv ?? {}).filter(([k]) => k.startsWith(t + ':') && !isRefund(t, k.slice(t.length + 1), f));
      const pool = nt * valid + pvT.reduce((a, [, v]) => a + v, 0);
      res.sales[t] = Math.round(pool);
      for (const p of payouts(pool, TAKEOUT[t], winners, vote)) {
        const v = vote(p.k);
        // 人気：プレイヤーの票で順位が上がった組番の数だけここで数え、NPC分は表示時に計算する（確定処理を軽くするため）
        let above = 0;
        for (const [kk, pv] of pvT) { const k2 = kk.slice(t.length + 1); const base = nt * shareOf(t, k2, q, f); if (k2 !== p.k && base <= v + 1e-9 && base + pv > v + 1e-9) above++; }
        pays.push({ t, k: p.k, y: p.y, p: 0, pa: above, v: Math.round(v) });
      }
    }
    res.pay = pays;
    // プレイヤーの馬券
    const st = this.st;
    for (const tk of st.tickets) {
      if (tk.st !== 0 || tk.w5 || tk.r !== r.id) continue;
      const xo = (tk.xo ?? []) as number[];
      const keys = expand(tk.spec, { ...f, out: xo }).keys;
      let ret = 0, rf = 0;
      const hit: { k: string; y: number }[] = [];
      // 購入後の取消・除外で頭数が減り、その券種が不成立になった場合は全額返還（例：9頭→8頭の枠連）
      const voided = !isSold(tk.spec.t, nStart);
      for (const k of keys) {
        if (voided || isRefund(tk.spec.t, k, f)) { rf += tk.u; continue; }
        const p = pays.find((x) => x.t === tk.spec.t && x.k === k);
        if (p) { ret += (p.y * tk.u) / 100; hit.push({ k, y: p.y }); }
      }
      this.finishTicket(tk, Math.round(ret), rf, hit, `${COURSES[r.c].short}${r.no}R`);
    }
    delete r.pv;
    delete r.drift;
    delete r.q0;
    r.st = 3;
  }

  private finishTicket(tk: Ticket, ret: number, rf: number, hit: { k: string; y: number }[], where: string) {
    const st = this.st;
    tk.st = 1; tk.ret = ret + rf; tk.rf = rf; tk.hit = hit;
    delete tk.xo;
    st.stats.settled++;
    st.stats.refund += rf;
    st.stats.paid += ret + rf;
    if (hit.length) st.stats.hitTickets++;
    if (ret > st.stats.best) st.stats.best = ret;
    if (ret > 0) {
      this.h.earn(ret, 'racing', `競馬払戻 ${tk.lbl}`);
      this.h.notify(`${where} 的中！ 払戻 ${ret.toLocaleString()}円`, ret >= tk.tot * 10 ? 'gold' : 'pos');
    }
    if (rf > 0) {
      this.h.earn(rf, 'racing', `競馬返還 ${tk.lbl}`);
      if (!ret) this.h.notify(`${where} 出走取消・除外により ${rf.toLocaleString()}円を返還しました`, 'neu');
    }
  }

  /** WIN5の確定 */
  private settleW5(w: Win5) {
    const races = w.rs.map((id) => this.race(id)!);
    // 取消・除外の馬を選んだ場合は、その競走の1番人気の馬を選んだものとして扱う（JRAのルール）
    const fav = races.map((r) => r.e![r.fp!.indexOf(1)]?.no ?? 0);
    const outs = races.map((r) => this.fieldOf(r).out);
    const mapKey = (k: string) => parseKey(k).map((n, i) => (outs[i].includes(n) ? fav[i] : n)).join('-');
    const win = races.map((r) => r.e!.filter((_, i) => r.res!.rk[i] === 1).map((x) => x.no));
    const qs = races.map((r) => this.qOf(r));
    // NPCの票（取消馬の票は1番人気へ）
    const qAdj = qs.map((q, i) => { const a = [...q]; for (const n of outs[i]) { a[fav[i]] = (a[fav[i]] ?? 0) + (a[n] ?? 0); a[n] = 0; } return a; });
    const npc = W5_SALES * w.np;
    const pvMap: Record<string, number> = {};
    let pvTot = 0;
    for (const [k, v] of Object.entries(w.pv)) { const mk = mapKey(k); pvMap[mk] = (pvMap[mk] ?? 0) + v; pvTot += v; }
    const winners: string[] = [];
    const rec = (i: number, acc: number[]) => { if (i === 5) { winners.push(acc.join('-')); return; } for (const n of win[i]) rec(i + 1, [...acc, n]); };
    rec(0, []);
    const vote = (k: string) => npc * parseKey(k).reduce((a, n, i) => a * (qAdj[i][n] ?? 0), 1) + (pvMap[k] ?? 0);
    const pool = npc + pvTot;
    const ps = payouts(pool, TAKEOUT.w5, winners, vote).map((p) => ({ ...p, y: Math.min(W5_CAP, p.y) }));
    const y = ps[0]?.y ?? 0;
    w.res = { win, y, k: winners, votes: Math.round(winners.reduce((a, k) => a + vote(k), 0)), sales: Math.round(pool) };
    for (const tk of this.st.tickets) {
      if (tk.st !== 0 || !tk.w5 || tk.r !== w.id) continue;
      const xo = (tk.xo ?? [[], [], [], [], []]) as number[][];
      const keys = expandW5(tk.spec.sel, races.map((r, i) => ({ ...this.fieldOf(r), out: xo[i] ?? [] }))).keys;
      let ret = 0;
      const hit: { k: string; y: number }[] = [];
      for (const k of keys) { const mk = mapKey(k); const p = ps.find((x) => x.k === mk); if (p) { ret += (p.y * tk.u) / 100; hit.push({ k, y: p.y }); } }
      this.finishTicket(tk, Math.round(ret), 0, hit, 'WIN5');
    }
    w.pv = {};
    w.st = 3;
  }

  // ======== 年度の切り替え・整理 ========
  private yearRollover(d: number) {
    const st = this.st, rng = this.rng;
    const keep: Horse[] = [];
    for (const x of st.horses) {
      if (x.foreign) { if (x.next !== undefined) keep.push(x); continue; }
      x.age++;
      const ov = overall(statsOf(x, d));
      let p = 0;
      if (x.age >= 9) p = 1;
      else if (x.age === 8) p = 0.75;
      else if (x.age === 7) p = 0.35;
      else if (x.age === 6) p = ov < 62 ? 0.4 : 0.12;
      else if (x.age >= 4 && x.wins === 0) p = 0.75;
      else if (x.age === 4 && x.wins <= 1 && ov < 55) p = 0.3;
      if (x.next === undefined && rng.next() < p) {
        st.retired.unshift({ id: x.id, name: x.name, age: x.age, n: [...x.n], earn: x.earn, g1: x.g1 });
        continue;
      }
      keep.push(x);
    }
    if (st.retired.length > 80) st.retired.length = 80;
    st.horses = keep;
    // 新馬（2歳）がデビュー
    const used = new Set(st.horses.map((x) => x.name));
    const nNew = Math.max(28, TARGET_HORSES - st.horses.filter((x) => !x.foreign).length);
    for (let i = 0; i < nNew; i++) st.horses.push(makeHorse(rng, st.nextId++, 2, used, STABLE_NAMES.length, st.jockeys));
    for (const j of st.jockeys) { j.yWins = 0; j.skill = clamp(Math.round(j.skill + gauss(rng) * 1.5), 40, 97); }
    this.h.news({ title: '競馬：新年度の開幕　2歳馬がデビューへ', body: `${nNew}頭の2歳馬が登録され、引退馬に代わって新たな世代が加わった。年間${BIG_RACES.length}の大レースが予定されている。`, importance: 1, tone: 'neu', sectors: [], companies: [], kind: 'macro' });
  }

  private prune(d: number) {
    const st = this.st;
    const minDay = d - KEEP_DAYS;
    const gone = new Set(st.races.filter((r) => (r.st === 3 && r.day < minDay) || (r.st === 0 && r.day < d)).map((r) => r.id));
    if (gone.size) st.races = st.races.filter((r) => !gone.has(r.id));
    st.w5 = st.w5.filter((w) => !(w.st === 3 && w.day < minDay));
    const done = st.races.filter((r) => r.rp).sort((a, b) => absTick(b) - absTick(a));
    for (const r of done.slice(KEEP_REPLAYS)) delete r.rp;
    st.horses = st.horses.filter((x) => !(x.foreign && x.next === undefined && x.last < minDay));
    if (st.tickets.length > MAX_TICKETS) this.trimTickets();
  }

  // ======== 本体との接続 ========
  assets() { return 0; }
  liabilities() { return 0; }

  calendar(from: number, to: number): CalEvent[] {
    const out: CalEvent[] = [];
    for (let d = Math.max(0, from); d <= to; d++) {
      if (!isRaceDay(d)) continue;
      const rs = this.racesOn(d);
      const c = rs[0]?.c ?? venueOf(d);
      out.push({ day: d, kind: 'race', label: `${COURSES[c].short}競馬 開催`, sub: rs.length ? `${rs.length}レース` : undefined, route: '/racing' });
      const big = rs.find((r) => isBig(r.cls));
      const b = bigRaceOn(d);
      if (big) out.push({ day: d, tick: big.post, kind: 'g1', label: big.nm, sub: `${CLASS_INFO[big.cls].short}・${SURF_NAME[big.s]}${big.ds}m`, route: `/racing/race/${big.id}`, important: true });
      else if (b) out.push({ day: d, kind: 'g1', label: b.name, sub: `${b.cls === 'gp' ? 'GP' : 'G1'}・${SURF_NAME[b.surf]}${b.dist}m`, route: '/racing', important: true });
      else {
        const g = rs.find((r) => r.cls === 'g2' || r.cls === 'g3');
        if (g) out.push({ day: d, tick: g.post, kind: 'race', label: g.nm, sub: CLASS_INFO[g.cls].short, route: `/racing/race/${g.id}` });
      }
    }
    return out;
  }

  /** ダッシュボード用の統計 */
  stats() {
    const s = this.st.stats;
    const open = this.st.tickets.filter((t) => t.st === 0).reduce((a, t) => a + t.tot, 0);
    return { bought: s.bought, paid: s.paid, refund: s.refund, net: s.paid - s.bought + open, open, tickets: s.tickets, settled: s.settled, hits: s.hitTickets, hitRate: s.settled ? s.hitTickets / s.settled : 0, best: s.best };
  }
}

const MARGIN_STEPS: [number, string][] = [[0.6, '1/2'], [0.85, '3/4'], [1.1, '1'], [1.35, '1 1/4'], [1.6, '1 1/2'], [1.85, '1 3/4'], [2.25, '2'], [2.75, '2 1/2'], [3.25, '3'], [3.75, '3 1/2'], [4.5, '4'], [5.5, '5'], [6.5, '6'], [7.5, '7'], [8.5, '8'], [9.5, '9'], [10, '10']];
/** 着差（ミリ秒差 → 表記） */
export function marginOf(ms: number): string {
  if (ms <= 0) return '同着';
  const L = ms / 1000 / 0.17;
  if (L < 0.08) return 'ハナ';
  if (L < 0.17) return 'アタマ';
  if (L < 0.35) return 'クビ';
  for (const [lim, s] of MARGIN_STEPS) if (L < lim) return s;
  return '大差';
}
/** 走破タイムの表記（1:59.8）。0.1秒未満は切り捨て */
export function timeLabel(ms: number): string {
  if (!ms) return '—';
  const t = Math.floor(ms / 100) / 10;
  const m = Math.floor(t / 60);
  const s = (t - m * 60).toFixed(1).padStart(4, '0');
  return m ? `${m}:${s}` : s;
}
export const l3Label = (ms: number) => (ms ? (Math.floor(ms / 100) / 10).toFixed(1) : '—');
export { postClock, FRAME_BG, floor10, keyOf };
