// v22：ゲーム世界のカジノの利用者（NPC）・売上・営業利益・高額当選
//
// ・NPC を1人ずつは動かさない。ジャックポットと同じ「NPCのスロットの賭け金の合計」（s.jp.turnover。景気・失業率・
//   賃金・観光客・時間帯で決まる）から、ゲームごとの賭け金・回数・利用者数を割合で求め、払い戻しは
//   「賭け金×理論還元率＋ばらつき（中心極限定理による正規分布）」で1ティックに1回まとめて計算する
// ・高額当選（100万円以上）だけ、ポアソン分布で件数を決めて1件ずつ作る。名前・国籍・資産規模・来店頻度はすべて架空
// ・プレイヤーのお金は一切動かさない。確率・配当にも関係しない（景気で変わるのは利用者の数だけ）
// ・乱数は独自（s.cw.rs）。メイン・世界経済・カジノの乱数は使わない
import type { GameState } from './types';
import { ensureJp, JP_MAP, type JpEcon } from './jackpot';

export type CwGame = 'slot' | 'classic' | 'roulette' | 'blackjack' | 'baccarat' | 'dice' | 'poker' | 'hilo';
export interface CwGameDef {
  id: CwGame; name: string;
  /** NPC の賭け金全体に占める割合（スロット＝ジャックポットの積み立て対象の分を基準にする） */
  share: number;
  /** 1回の平均の賭け金（一般の利用者） */
  avgBet: number;
  /** 1人が3時間に遊ぶ回数の目安（利用者数の換算用） */
  rounds: number;
  /** 理論還元率と、1回の払い戻し倍率の標準偏差 */
  rtp: number; sd: number;
  /** 大きな当たり（倍率 tail 以上）の1回あたりの確率と、その倍率の範囲 */
  q: number; tail: [number, number];
}
export const CW_GAMES: CwGameDef[] = [
  { id: 'slot', name: 'ビデオスロット', share: 0.36, avgBet: 1_000, rounds: 220, rtp: 0.962, sd: 7, q: 0.0015, tail: [100, 1500] },
  { id: 'classic', name: 'クラシックスロット', share: 0.08, avgBet: 300, rounds: 250, rtp: 0.965, sd: 5, q: 0.002, tail: [80, 1000] },
  { id: 'roulette', name: 'ルーレット', share: 0.16, avgBet: 6_000, rounds: 25, rtp: 36 / 37, sd: 1.6, q: 0.006, tail: [35, 35] },
  { id: 'blackjack', name: 'ブラックジャック', share: 0.15, avgBet: 5_000, rounds: 45, rtp: 0.995, sd: 1.15, q: 0.012, tail: [2, 4] },
  { id: 'baccarat', name: 'バカラ', share: 0.17, avgBet: 12_000, rounds: 40, rtp: 0.9894, sd: 0.95, q: 0.0095, tail: [8, 8] },
  { id: 'dice', name: 'ダイス', share: 0.03, avgBet: 1_500, rounds: 300, rtp: 0.99, sd: 2.5, q: 0.01, tail: [10, 49] },
  { id: 'poker', name: 'ビデオポーカー', share: 0.03, avgBet: 500, rounds: 250, rtp: 0.9954, sd: 4.4, q: 0.0003, tail: [50, 800] },
  { id: 'hilo', name: 'ハイ＆ロー', share: 0.02, avgBet: 1_500, rounds: 200, rtp: 0.98, sd: 2, q: 0.01, tail: [8, 40] },
];
export const CW_MAP = Object.fromEntries(CW_GAMES.map((g) => [g.id, g])) as Record<CwGame, CwGameDef>;
const SLOT_SHARE = CW_MAP.slot.share;
/** これ以上の当選だけ記録する */
export const CW_BIG = 1_000_000;

export type Wealth = '一般' | '富裕層' | '超富裕層';
export interface CwNpc { name: string; nat: string; flag: string; wealth: Wealth; freq: string }
export interface CwWin { day: number; tick: number; game: CwGame | 'jackpot'; label: string; amount: number; mult: number; npc: CwNpc }
export interface CwDay { d: number; visitors: number; sales: number; payout: number }
export interface CwBook {
  v: 1; rs: number; last: number;
  /** いまのゲームごとの利用者数（直近のティック） */
  now: Record<CwGame, number>;
  /** 今日の集計（日付が変わったら days に入れる） */
  today: CwDay & { byGame: Record<CwGame, { sales: number; payout: number }> };
  days: CwDay[];
  months: { m: number; visitors: number; sales: number; payout: number }[];
  total: { visitors: number; sales: number; payout: number; big: number };
  /** 高額当選（新しい順・最大60件）と歴代の上位（金額順・最大30件） */
  recent: CwWin[];
  top: CwWin[];
  /** ジャックポットの過去最高額（種類ごと。当選時の金額） */
  peak: Record<'mini' | 'major' | 'grand', number>;
  /** ニュースの番号（s.nextId を使わない） */
  nid?: number;
}

const zeroGames = <T,>(f: () => T) => Object.fromEntries(CW_GAMES.map((g) => [g.id, f()])) as Record<CwGame, T>;
export function newCwBook(seed: number): CwBook {
  return {
    v: 1, rs: (seed * 1597334677 + 31) >>> 0 || 7, last: -1, now: zeroGames(() => 0),
    today: { d: -1, visitors: 0, sales: 0, payout: 0, byGame: zeroGames(() => ({ sales: 0, payout: 0 })) },
    days: [], months: [], total: { visitors: 0, sales: 0, payout: 0, big: 0 }, recent: [], top: [], peak: { mini: 0, major: 0, grand: 0 },
  };
}
export function ensureCw(s: GameState): CwBook {
  if (!s.cw) {
    s.cw = newCwBook(s.seed ?? 1);
    // 旧セーブ：これまでのジャックポットの当選から最高額を作る
    for (const w of ensureJp(s).wins) s.cw.peak[w.tier] = Math.max(s.cw.peak[w.tier], w.amount);
  }
  return s.cw;
}

function nextU(b: CwBook): number {
  let t = (b.rs = (b.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function normal(b: CwBook) {
  const u1 = Math.max(1e-12, nextU(b)), u2 = nextU(b);
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}
function poisson(b: CwBook, lambda: number) {
  if (lambda <= 0) return 0;
  if (lambda > 30) return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * normal(b)));
  const L = Math.exp(-lambda);
  let k = 0, p = nextU(b);
  while (p > L && k < 100) { k++; p *= nextU(b); }
  return k;
}

// ---- NPC の属性（すべて架空。国名は実在の国） ----
const NAT_HOME = { nat: '日本', flag: '🇯🇵' };
const NAT_ABROAD = [
  { nat: '中国', flag: '🇨🇳' }, { nat: '韓国', flag: '🇰🇷' }, { nat: '台湾', flag: '🇹🇼' }, { nat: '香港', flag: '🇭🇰' },
  { nat: 'アメリカ', flag: '🇺🇸' }, { nat: 'シンガポール', flag: '🇸🇬' }, { nat: 'オーストラリア', flag: '🇦🇺' }, { nat: 'タイ', flag: '🇹🇭' },
  { nat: 'イギリス', flag: '🇬🇧' }, { nat: 'フランス', flag: '🇫🇷' }, { nat: 'カナダ', flag: '🇨🇦' }, { nat: 'インドネシア', flag: '🇮🇩' },
];
const N_A = ['銀色の', '真夜中の', '幸運の', '静かな', '赤い', '金色の', '北風の', '青い', '旅の', '月夜の', '早起きの', '港の', '琥珀の', '翡翠の', '霧の', '雪原の'];
const N_B = ['フクロウ', 'キツネ', 'ハヤブサ', 'クジラ', 'オオカミ', 'ツバメ', 'カメ', 'タカ', 'ネコ', 'シカ', 'イルカ', 'クマ', 'ヒバリ', 'カワセミ', 'サギ', 'ヤマネコ'];
const FREQ = ['初めての来店', '年に数回', '月に数回', '毎週の常連'];
const pick = <T,>(a: T[], u: number) => a[Math.min(a.length - 1, Math.floor(u * a.length))];

/** 資産規模ごとの賭け金の倍率と割合（大きな賭けほど少ない） */
const WEALTH: { w: Wealth; p: number; bet: number }[] = [
  { w: '一般', p: 0.8, bet: 1 }, { w: '富裕層', p: 0.17, bet: 8 }, { w: '超富裕層', p: 0.03, bet: 60 },
];

function makeNpc(b: CwBook, wealth: Wealth, abroadShare: number): CwNpc {
  const abroad = nextU(b) < abroadShare;
  const n = abroad ? pick(NAT_ABROAD, nextU(b)) : (nextU(b), NAT_HOME);
  const name = `${pick(N_A, nextU(b))}${pick(N_B, nextU(b))}さん`;
  const freq = pick(FREQ, nextU(b));
  return { name, nat: n.nat, flag: n.flag, wealth, freq };
}

function recordWin(b: CwBook, w: CwWin) {
  b.total.big = (b.total.big ?? 0) + 1;
  b.recent.unshift(w);
  if (b.recent.length > 60) b.recent.length = 60;
  if (b.top.length < 30 || w.amount > b.top[b.top.length - 1].amount) {
    b.top.push(w);
    b.top.sort((x, y) => y.amount - x.amount);
    if (b.top.length > 30) b.top.length = 30;
  }
}

export interface CwHost { s: GameState; econ(): JpEcon; news(title: string, body: string, importance: 1 | 2 | 3): void }

/** 1ティック分（Game.step から stepJp の直後に1回）。同じティックを2回処理しない */
export function stepCasinoWorld(h: CwHost) {
  const s = h.s;
  const b = ensureCw(s);
  const jp = ensureJp(s);
  if (s.tick <= b.last) return;
  b.last = s.tick;
  const day = Math.floor(s.tick / 8);
  if (b.today.d !== day) closeDay(b, day);
  // ジャックポットの NPC の当選を、高額当選の記録に入れる（このティックの分）
  for (const w of jp.wins) {
    if (w.tick !== s.tick) break;
    if (w.who !== 'npc') continue;
    b.peak[w.tier] = Math.max(b.peak[w.tier], w.amount);
    if (w.amount >= CW_BIG) {
      const nm = w.name.replace(/（.*）$/, '');
      recordWin(b, { day, tick: s.tick, game: 'jackpot', label: `${JP_MAP[w.tier].name}ジャックポット`, amount: w.amount, mult: 0, npc: { name: nm, nat: NAT_HOME.nat, flag: NAT_HOME.flag, wealth: '一般', freq: w.name.match(/（(.*)）/)?.[1] ?? '' } });
    }
  }
  const slotT = jp.turnover;
  const all = slotT / SLOT_SHARE;
  const e = h.econ();
  // 海外からの利用者の割合（観光客が多いほど増える）
  const abroadShare = Math.max(0.05, Math.min(0.6, 0.18 * Math.max(0.3, Math.min(3, e.tourism))));
  let visitors = 0;
  for (const g of CW_GAMES) {
    const T = all * g.share;
    const n = T / g.avgBet;                 // 回数
    const players = n / g.rounds;           // 利用者数（3時間）
    b.now[g.id] = Math.round(players);
    visitors += b.now[g.id];
    // 払い戻し：期待値＋正規分布のばらつき（回数が多いので中心極限定理）
    const pay = Math.max(0, T * g.rtp + g.sd * g.avgBet * Math.sqrt(Math.max(1, n)) * normal(b) * 1.6);
    const tg = b.today.byGame[g.id];
    const Ti = Math.round(T), Pi = Math.round(pay);
    tg.sales += Ti; tg.payout += Pi;
    b.today.sales += Ti; b.today.payout += Pi;
    // 高額当選（100万円以上）：大きな当たりの回数のうち、賭け金が大きいものだけが残る
    const k = poisson(b, n * g.q * 0.2);
    for (let i = 0; i < k; i++) {
      const u = nextU(b);
      const wt = u < WEALTH[0].p ? WEALTH[0] : u < WEALTH[0].p + WEALTH[1].p ? WEALTH[1] : WEALTH[2];
      const bet = Math.min(10_000_000, Math.round(g.avgBet * wt.bet * Math.exp(0.7 * normal(b) - 0.25) / 100) * 100);
      const [lo, hi] = g.tail;
      const mult = Math.round(lo * Math.pow(hi / lo, Math.pow(nextU(b), 2.2)));
      const amount = bet * mult;
      if (amount < CW_BIG) continue;
      const npc = makeNpc(b, wt.w, abroadShare);
      recordWin(b, { day, tick: s.tick, game: g.id, label: g.name, amount, mult, npc });
      if (amount >= 30_000_000) h.news(`カジノの${g.name}で${Math.round(amount / 10_000).toLocaleString('ja-JP')}万円の当選`, `${npc.flag} ${npc.nat}の${npc.name}（${npc.wealth}・${npc.freq}）が${g.name}で${amount.toLocaleString('ja-JP')}円（賭け金の${mult}倍）を獲得しました。ゲーム内の架空の利用者です。`, 1);
    }
  }
  b.today.visitors += visitors;
}

function closeDay(b: CwBook, day: number) {
  const t = b.today;
  if (t.d >= 0) {
    const rec: CwDay = { d: t.d, visitors: Math.round(t.visitors), sales: Math.round(t.sales), payout: Math.round(t.payout) };
    b.days.push(rec);
    if (b.days.length > 240) b.days.splice(0, b.days.length - 240);
    const m = Math.floor(t.d / 20);
    let mo = b.months[b.months.length - 1];
    if (!mo || mo.m !== m) { mo = { m, visitors: 0, sales: 0, payout: 0 }; b.months.push(mo); if (b.months.length > 120) b.months.splice(0, b.months.length - 120); }
    mo.visitors += rec.visitors; mo.sales += rec.sales; mo.payout += rec.payout;
    b.total.visitors += rec.visitors; b.total.sales += rec.sales; b.total.payout += rec.payout;
  }
  b.today = { d: day, visitors: 0, sales: 0, payout: 0, byGame: zeroGames(() => ({ sales: 0, payout: 0 })) };
}

/** 画面用：いまの合計の利用者数 */
export const cwNowTotal = (b: CwBook) => CW_GAMES.reduce((a, g) => a + b.now[g.id], 0);
