// v21：スロットのプログレッシブジャックポット（MINI・MAJOR・GRAND）
//
// ・ゲーム世界のカジノ利用者（NPC）の賭け金の合計を、ティックごとに統計的に1回だけ計算する（1人ずつは動かさない）
// ・賭け金の一定割合が3つの賞金にそれぞれ積み立てられる。時間が止まっている間は増えない（Game.step から呼ぶ）
// ・当選は「賭け金1円あたりの当選確率」がプレイヤーもNPCも同じ（賞金ごとの定数 K で、1回の当選確率＝賭け金÷K）
//   プレイヤーの資産・直近の損益・景気で確率は変わらない。景気で変わるのはNPCの利用者の数（＝積み立ての速さ）だけ
// ・乱数：NPC は独自の乱数（s.jp.rs）。プレイヤーの抽選はカジノの乱数（casinoRng）。メイン・世界経済の乱数は使わない
import type { GameState } from './types';
import type { Rng } from './rng';

export type JpTier = 'mini' | 'major' | 'grand';
export interface JpTierDef {
  id: JpTier; name: string;
  /** 当選後に戻る初期金額 */
  seed: number;
  /** 賭け金のうち積み立てる割合 */
  rate: number;
  /** 当選確率の定数：1回の当選確率 ＝ 賭け金 ÷ K（賭け金1円あたり 1/K） */
  k: number;
}
export const JP_TIERS: JpTierDef[] = [
  { id: 'mini', name: 'MINI', seed: 100_000, rate: 0.005, k: 6e7 },
  { id: 'major', name: 'MAJOR', seed: 1_000_000, rate: 0.003, k: 8e8 },
  { id: 'grand', name: 'GRAND', seed: 10_000_000, rate: 0.002, k: 9.6e9 },
];
export const JP_MAP: Record<JpTier, JpTierDef> = Object.fromEntries(JP_TIERS.map((t) => [t.id, t])) as Record<JpTier, JpTierDef>;
/** 積み立ての割合の合計（理論RTPの表示用） */
export const JP_RATE_TOTAL = JP_TIERS.reduce((a, t) => a + t.rate, 0);
/** NPCの利用者の賭け金の合計（1ティック＝3時間・平常時） */
export const NPC_BASE_TURNOVER = 5_000_000;
/** ボーナスホイールの「JACKPOT」は MINI の一部（総ベット÷この額、上限は全額）を受け取る */
export const WHEEL_JP_FULL_BET = 100_000;

export interface JpWin { tier: JpTier; who: 'player' | 'npc'; name: string; amount: number; tick: number; day: number }
export interface JpBook {
  v: 1;
  pool: Record<JpTier, number>;
  /** NPC の乱数の状態 */
  rs: number;
  /** 最後に処理したティック */
  last: number;
  /** 1日ごとの賞金の記録（最大240日） */
  hist: { d: number; mini: number; major: number; grand: number }[];
  /** 当選の記録（新しい順・最大200件） */
  wins: JpWin[];
  /** NPC の利用の累計（統計の表示用） */
  npc: { bet: number; days: number };
  /** 直近のティックのNPCの賭け金（画面の「いまの混み具合」用） */
  turnover: number;
}

export function newJpBook(seed: number, oldPool?: number): JpBook {
  const pool = { mini: JP_MAP.mini.seed, major: JP_MAP.major.seed, grand: JP_MAP.grand.seed };
  // 旧セーブの単一ジャックポット（初期値100万円）は、同じ規模の MAJOR に引き継ぐ
  if (oldPool && oldPool > pool.major) pool.major = Math.round(oldPool);
  return { v: 1, pool, rs: (seed * 2654435761 + 97) >>> 0 || 13, last: -1, hist: [], wins: [], npc: { bet: 0, days: 0 }, turnover: 0 };
}
export function ensureJp(s: GameState): JpBook {
  return (s.jp ??= newJpBook(s.seed ?? 1, (s as { jackpotPool?: number }).jackpotPool));
}

/** NPC 用の小さな乱数（Mulberry32） */
function nextU(b: JpBook): number {
  let t = (b.rs = (b.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export interface JpEcon { gdp: number; unemp: number; conf: number; tourism: number; realWage: number }
/** 時間帯ごとの利用者の多さ（1日8ティック：0時・3時・6時・9時・12時・15時・18時・21時） */
const TOD = [1.25, 0.6, 0.35, 0.55, 0.85, 1.0, 1.45, 1.6];
/** NPC の利用者の賭け金（1ティック分）。景気・失業・所得・観光客・時間帯で変わる。当選確率には影響しない */
export function npcTurnover(e: JpEcon, slot: number, noise: number): number {
  const econ = Math.exp(0.05 * (e.gdp - 1.5)) * Math.exp(-0.04 * (e.unemp - 3)) * Math.exp(0.004 * (e.conf - 50));
  const income = Math.pow(Math.max(0.5, Math.min(2, e.realWage)), 0.8);
  const tourist = 1 + 0.35 * (Math.max(0.3, Math.min(3, e.tourism)) - 1);
  const m = econ * income * tourist * TOD[((slot % 8) + 8) % 8] * Math.exp(noise * 0.15 - 0.011);
  return NPC_BASE_TURNOVER * Math.max(0.2, Math.min(3, m));
}

const NPC_A = ['銀色の', '真夜中の', '幸運の', '静かな', '赤い', '金色の', '北風の', '青い', '旅の', '月夜の', '早起きの', '港の'];
const NPC_B = ['フクロウ', 'キツネ', 'ハヤブサ', 'クジラ', 'オオカミ', 'ツバメ', 'カメ', 'タカ', 'ネコ', 'シカ', 'イルカ', 'クマ'];
const NPC_WHO = ['会社員', '旅行者', '経営者', '学生', '年金生活者', '観光客（海外から）', '自営業', '看護師'];
export function npcName(u1: number, u2: number, u3: number) {
  return `${NPC_A[Math.floor(u1 * NPC_A.length)]}${NPC_B[Math.floor(u2 * NPC_B.length)]}さん（${NPC_WHO[Math.floor(u3 * NPC_WHO.length)]}）`;
}

export interface JpHost { s: GameState; econ(): JpEcon; news(title: string, body: string, importance: 1 | 2 | 3): void }

/** 1ティック分（Game.step から毎ティック1回）。同じティックを2回処理しない */
export function stepJp(h: JpHost) {
  const s = h.s;
  const b = ensureJp(s);
  if (s.tick <= b.last) return;
  b.last = s.tick;
  const day = Math.floor(s.tick / 8);
  // 正規分布のゆらぎ（Box–Muller）
  const u1 = Math.max(1e-12, nextU(b)), u2 = nextU(b);
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  const T = npcTurnover(h.econ(), s.tick % 8, z);
  b.turnover = Math.round(T);
  b.npc.bet = Math.round(b.npc.bet + T);
  for (const t of JP_TIERS) {
    b.pool[t.id] = Math.round(b.pool[t.id] + T * t.rate);
    // その間にNPCの誰かが当てる確率（賭け金の合計 T ÷ K の Poisson）
    const p = 1 - Math.exp(-T / t.k);
    if (nextU(b) < p) {
      const amount = Math.floor(b.pool[t.id]);
      const name = npcName(nextU(b), nextU(b), nextU(b));
      b.pool[t.id] = t.seed;
      record(b, { tier: t.id, who: 'npc', name, amount, tick: s.tick, day });
      if (t.id !== 'mini') h.news(`カジノで${t.name}ジャックポット ${Math.round(amount / 10_000).toLocaleString('ja-JP')}万円が出る`, `${name}がスロットで${t.name}ジャックポット（${amount.toLocaleString('ja-JP')}円）を獲得しました。賞金は${t.seed.toLocaleString('ja-JP')}円から積み立て直されます。`, t.id === 'grand' ? 2 : 1);
    } else nextU(b), nextU(b), nextU(b); // 当選の有無で乱数の消費を変えない（当選後の道筋を安定させる）
  }
  if (s.tick % 8 === 0) {
    b.npc.days++;
    b.hist.push({ d: day, mini: Math.round(b.pool.mini), major: Math.round(b.pool.major), grand: Math.round(b.pool.grand) });
    if (b.hist.length > 240) b.hist.splice(0, b.hist.length - 240);
  }
}

function record(b: JpBook, w: JpWin) {
  b.wins.unshift(w);
  if (b.wins.length > 200) b.wins.length = 200;
}

/** プレイヤーの1回の有料スピン：賭け金の積み立てと、3つの賞金の抽選（当たったうち最も大きい1つだけ）。賞金はここで初期値に戻す */
export function playerSpinJp(s: GameState, bet: number, rng: Rng): { tier: JpTier; amount: number } | null {
  const b = ensureJp(s);
  for (const t of JP_TIERS) b.pool[t.id] = Math.round(b.pool[t.id] + bet * t.rate);
  let hit: JpTierDef | null = null;
  // 3つとも毎回同じ回数だけ乱数を使う（当否で消費が変わらない）
  const us = JP_TIERS.map(() => rng.next());
  for (let i = JP_TIERS.length - 1; i >= 0; i--) if (us[i] < Math.min(1, bet / JP_TIERS[i].k)) { hit = JP_TIERS[i]; break; }
  if (!hit) return null;
  return { tier: hit.id, amount: award(s, hit.id, 1) };
}

/** ボーナスホイールの JACKPOT：MINI の 総ベット÷WHEEL_JP_FULL_BET（上限は全額）を受け取る */
export function wheelJp(s: GameState, bet: number): { tier: JpTier; amount: number } {
  return { tier: 'mini', amount: award(s, 'mini', Math.min(1, bet / WHEEL_JP_FULL_BET)) };
}

/** 賞金を渡す（全額なら初期値に戻す。一部なら残りを残す）。記録も残す */
function award(s: GameState, tier: JpTier, share: number): number {
  const b = ensureJp(s);
  const t = JP_MAP[tier];
  const amount = Math.floor(b.pool[tier] * share);
  b.pool[tier] = share >= 1 ? t.seed : Math.max(t.seed, b.pool[tier] - amount);
  record(b, { tier, who: 'player', name: 'あなた', amount, tick: s.tick, day: Math.floor(s.tick / 8) });
  return amount;
}

/** 開発用（デバッグパネル）：プレイヤーの当選を起こす（乱数を使わない）。賞金の受け取りは呼び出し側が casinoSettle で行う */
export function debugAward(s: GameState, tier: JpTier): number { return award(s, tier, 1); }

/** 賭け金1回あたりの当選確率（表示用） */
export const jpChance = (tier: JpTier, bet: number) => Math.min(1, bet / JP_MAP[tier].k);
/**
 * ジャックポットの長期平均の還元率（賭け金1円あたり）。
 * 当選までの間隔は指数分布なので、当選時の賞金の平均 ＝ 初期金額 ＋ 積立割合×K。1円あたり ＝ 初期金額÷K ＋ 積立割合
 */
export const jpRtp = () => JP_TIERS.reduce((a, t) => a + t.seed / t.k + t.rate, 0);
