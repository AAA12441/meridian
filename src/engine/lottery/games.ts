// 宝くじの種類・賞金表・抽選スケジュール（すべて架空の仕様）
import { TICKS_PER_DAY } from '../data';

export type LotteryId = 'mini' | 'normal' | 'jumbo' | 'super' | 'millionaire' | 'mega' | 'scratch' | 'n3' | 'n4' | 'loto6' | 'loto7';
export type LotteryKind = 'draw' | 'scratch' | 'loto' | 'numbers';

/** 組＋6桁番号くじの等級の当選条件 */
export type TierKind =
  | 'exact'      // 組と番号が一致（drawsの数だけ当選番号がある）
  | 'adj'        // 1等の前後の番号（同じ組）
  | 'diffgroup'  // 1等と同じ番号で組が違う
  | 'groupDigit' // 組の下1桁と番号が一致
  | 'number'     // 番号（6桁）が一致・各組共通
  | 'suffix';    // 番号の下N桁が一致

export interface DrawTier { name: string; prize: number; kind: TierKind; draws: number; digits?: number }

export interface Schedule {
  /** 周期（日） */
  period: number;
  /** 周期内の抽選日 */
  offsets: number[];
  /** 抽選日の何日前から販売するか（前回の抽選後から販売する場合は大きな値） */
  saleDays: number;
}

export interface LotteryDef {
  id: LotteryId;
  kind: LotteryKind;
  name: string;
  /** 種類の説明（通常宝くじ・ジャンボ宝くじ等） */
  type: string;
  price: number;
  tagline: string;
  /** 券の配色 */
  color: string;
  accent: string;
  sched?: Schedule;
  /** 組＋番号くじ：組数（1ユニット＝組数×10万枚） */
  groups?: number;
  tiers?: DrawTier[];
  /** 1回の抽選で発売されるユニット数（NPCを含む全国の販売） */
  units?: number;
  /** ロト：数字の範囲・選ぶ個数・ボーナス数字の個数 */
  loto?: LotoDef;
  /** ナンバーズ：桁数 */
  digits?: 3 | 4;
}

export interface LotoDef {
  max: number;
  pick: number;
  bonus: number;
  /** 等級（上から） */
  tiers: { name: string; main: number; bonusMin?: number; bonusMax?: number; fixed?: number }[];
  /** 固定賞金以外の等級への配分（払戻総額から固定賞金を除いた額に対する比率） */
  alloc: number[];
  /** 1等の上限（キャリーオーバーなし／あり） */
  cap: number;
  capCarry: number;
  /** NPCの販売口数（平均） */
  npcLines: number;
}

/** 抽選ティック（1日8ティックのうち） */
export const CLOSE_TICK = 5;   // この時刻になると締め切り
export const DRAW_TICK = 6;    // この時刻に抽選
export const TICK_CLOCK = ['9:00', '10:30', '12:00', '13:30', '15:00', '16:30', '18:00', '19:30'];
/** 払戻率（ロト・ナンバーズ：売上に対する払戻総額の割合） */
export const PARI_RATE = 0.45;
/** 1回の購入上限・1回号あたりの上限 */
export const MAX_PER_PURCHASE = 10000;
export const MAX_PER_DRAW = 100000;
export const MAX_BARA_PER_DRAW = 30000;
export const MAX_LINES_PER_PURCHASE = 200;

const MAN = 10_000, OKU = 100_000_000;

export const LOTTERIES: LotteryDef[] = [
  {
    id: 'mini', kind: 'draw', name: 'デイリー・ミニ', type: 'ミニ宝くじ', price: 100, tagline: '毎日抽選・1等と前後賞あわせて100万円',
    color: '#ffe9a8', accent: '#e0731f', groups: 10, units: 6,
    sched: { period: 1, offsets: [0], saleDays: 1 },
    tiers: [
      { name: '1等', prize: 80 * MAN, kind: 'exact', draws: 1 },
      { name: '1等前後賞', prize: 10 * MAN, kind: 'adj', draws: 1 },
      { name: '1等組違い賞', prize: 1 * MAN, kind: 'diffgroup', draws: 1 },
      { name: '2等', prize: 10 * MAN, kind: 'number', draws: 1 },
      { name: '3等', prize: 2 * MAN, kind: 'suffix', digits: 4, draws: 1 },
      { name: '4等', prize: 5000, kind: 'suffix', digits: 3, draws: 1 },
      { name: '5等', prize: 1000, kind: 'suffix', digits: 2, draws: 2 },
      { name: '6等', prize: 300, kind: 'suffix', digits: 2, draws: 3 },
      { name: '7等', prize: 100, kind: 'suffix', digits: 1, draws: 1 },
    ],
  },
  {
    id: 'normal', kind: 'draw', name: 'メリディアン・マンスリー', type: '通常宝くじ', price: 300, tagline: '毎月末抽選・1等と前後賞あわせて1億円',
    color: '#d9f2ff', accent: '#1f6fc2', groups: 20, units: 12,
    sched: { period: 20, offsets: [19], saleDays: 20 },
    tiers: [
      { name: '1等', prize: 7000 * MAN, kind: 'exact', draws: 1 },
      { name: '1等前後賞', prize: 1500 * MAN, kind: 'adj', draws: 1 },
      { name: '1等組違い賞', prize: 10 * MAN, kind: 'diffgroup', draws: 1 },
      { name: '2等', prize: 500 * MAN, kind: 'exact', draws: 2 },
      { name: '3等', prize: 100 * MAN, kind: 'number', draws: 1 },
      { name: '4等', prize: 10 * MAN, kind: 'suffix', digits: 4, draws: 1 },
      { name: '5等', prize: 1 * MAN, kind: 'suffix', digits: 3, draws: 1 },
      { name: '6等', prize: 3000, kind: 'suffix', digits: 2, draws: 1 },
      { name: '7等', prize: 300, kind: 'suffix', digits: 1, draws: 1 },
    ],
  },
  {
    id: 'jumbo', kind: 'draw', name: 'メリディアン・ジャンボ', type: 'ジャンボ宝くじ', price: 300, tagline: '季節ごとに抽選・1等と前後賞あわせて7億円',
    color: '#ffd6dc', accent: '#d2283c', groups: 100, units: 18,
    sched: { period: 60, offsets: [59], saleDays: 30 },
    tiers: [
      { name: '1等', prize: 5 * OKU, kind: 'exact', draws: 1 },
      { name: '1等前後賞', prize: 1 * OKU, kind: 'adj', draws: 1 },
      { name: '1等組違い賞', prize: 10 * MAN, kind: 'diffgroup', draws: 1 },
      { name: '2等', prize: 1000 * MAN, kind: 'exact', draws: 1 },
      { name: '3等', prize: 100 * MAN, kind: 'groupDigit', draws: 3 },
      { name: '4等', prize: 3 * MAN, kind: 'suffix', digits: 4, draws: 1 },
      { name: '5等', prize: 1 * MAN, kind: 'suffix', digits: 3, draws: 1 },
      { name: '6等', prize: 3000, kind: 'suffix', digits: 2, draws: 1 },
      { name: '7等', prize: 300, kind: 'suffix', digits: 1, draws: 1 },
    ],
  },
  {
    id: 'super', kind: 'draw', name: 'スーパー・メリディアン', type: 'スーパー宝くじ', price: 500, tagline: '年4回（季節の中日）抽選・1等と前後賞あわせて10億円',
    color: '#e6dcff', accent: '#6a3fd0', groups: 100, units: 8,
    sched: { period: 60, offsets: [29], saleDays: 25 },
    tiers: [
      { name: '1等', prize: 7 * OKU, kind: 'exact', draws: 1 },
      { name: '1等前後賞', prize: 1.5 * OKU, kind: 'adj', draws: 1 },
      { name: '1等組違い賞', prize: 20 * MAN, kind: 'diffgroup', draws: 1 },
      { name: '2等', prize: 3000 * MAN, kind: 'exact', draws: 1 },
      { name: '3等', prize: 300 * MAN, kind: 'groupDigit', draws: 1 },
      { name: '4等', prize: 10 * MAN, kind: 'suffix', digits: 4, draws: 1 },
      { name: '5等', prize: 1 * MAN, kind: 'suffix', digits: 3, draws: 2 },
      { name: '6等', prize: 5000, kind: 'suffix', digits: 2, draws: 1 },
      { name: '7等', prize: 500, kind: 'suffix', digits: 1, draws: 1 },
    ],
  },
  {
    id: 'millionaire', kind: 'draw', name: 'ミリオネア・ドリーム', type: 'ミリオネアくじ', price: 1000, tagline: '年2回抽選・1等と前後賞あわせて30億円',
    color: '#fff1c7', accent: '#a87a12', groups: 100, units: 4,
    sched: { period: 120, offsets: [99], saleDays: 40 },
    tiers: [
      { name: '1等', prize: 20 * OKU, kind: 'exact', draws: 1 },
      { name: '1等前後賞', prize: 5 * OKU, kind: 'adj', draws: 1 },
      { name: '1等組違い賞', prize: 100 * MAN, kind: 'diffgroup', draws: 1 },
      { name: '2等', prize: 1 * OKU, kind: 'exact', draws: 1 },
      { name: '3等', prize: 1000 * MAN, kind: 'groupDigit', draws: 1 },
      { name: '4等', prize: 10 * MAN, kind: 'suffix', digits: 4, draws: 1 },
      { name: '5等', prize: 3 * MAN, kind: 'suffix', digits: 3, draws: 1 },
      { name: '6等', prize: 2000, kind: 'suffix', digits: 2, draws: 1 },
      { name: '7等', prize: 1000, kind: 'suffix', digits: 1, draws: 1 },
    ],
  },
  {
    id: 'mega', kind: 'draw', name: 'メガジャックポット', type: 'メガジャックポット', price: 1000, tagline: '年3回抽選・1等と前後賞あわせて100億円',
    color: '#c9f5e3', accent: '#0d8a62', groups: 1000, units: 1,
    sched: { period: 80, offsets: [49], saleDays: 30 },
    tiers: [
      { name: '1等', prize: 80 * OKU, kind: 'exact', draws: 1 },
      { name: '1等前後賞', prize: 10 * OKU, kind: 'adj', draws: 1 },
      { name: '1等組違い賞', prize: 100 * MAN, kind: 'diffgroup', draws: 1 },
      { name: '2等', prize: 1 * OKU, kind: 'exact', draws: 5 },
      { name: '3等', prize: 1000 * MAN, kind: 'groupDigit', draws: 1 },
      { name: '4等', prize: 50 * MAN, kind: 'suffix', digits: 4, draws: 1 },
      { name: '5等', prize: 5 * MAN, kind: 'suffix', digits: 3, draws: 1 },
      { name: '6等', prize: 1.5 * MAN, kind: 'suffix', digits: 2, draws: 1 },
      { name: '7等', prize: 1000, kind: 'suffix', digits: 1, draws: 1 },
    ],
  },
  {
    id: 'scratch', kind: 'scratch', name: 'ラッキー・スクラッチ', type: 'スクラッチくじ', price: 200, tagline: 'その場で削って当たりがわかる・1等500万円',
    color: '#fff4b8', accent: '#c58a00',
  },
  {
    id: 'n3', kind: 'numbers', name: 'デジット3', type: 'ナンバーズ3型', price: 200, tagline: '毎日抽選・3桁の数字を選ぶ', digits: 3,
    color: '#d7f7ff', accent: '#0f8fb3', sched: { period: 1, offsets: [0], saleDays: 1 },
  },
  {
    id: 'n4', kind: 'numbers', name: 'デジット4', type: 'ナンバーズ4型', price: 200, tagline: '毎日抽選・4桁の数字を選ぶ', digits: 4,
    color: '#dff0ff', accent: '#2d62c9', sched: { period: 1, offsets: [0], saleDays: 1 },
  },
  {
    id: 'loto6', kind: 'loto', name: 'メリロト6', type: 'ロト6型', price: 200, tagline: '毎週月・木曜抽選・1〜43から6個', color: '#ffe2c4', accent: '#e0601b',
    sched: { period: 7, offsets: [0, 3], saleDays: 7 },
    loto: {
      max: 43, pick: 6, bonus: 1,
      tiers: [
        { name: '1等', main: 6 },
        { name: '2等', main: 5, bonusMin: 1 },
        { name: '3等', main: 5, bonusMax: 0 },
        { name: '4等', main: 4 },
        { name: '5等', main: 3, fixed: 1000 },
      ],
      alloc: [0.48, 0.12, 0.15, 0.25],
      cap: 2 * OKU, capCarry: 6 * OKU, npcLines: 1_800_000,
    },
  },
  {
    id: 'loto7', kind: 'loto', name: 'メリロト7', type: 'ロト7型', price: 300, tagline: '毎週金曜抽選・1〜37から7個', color: '#ffd9ea', accent: '#c21f6a',
    sched: { period: 7, offsets: [4], saleDays: 7 },
    loto: {
      max: 37, pick: 7, bonus: 2,
      tiers: [
        { name: '1等', main: 7 },
        { name: '2等', main: 6, bonusMin: 1 },
        { name: '3等', main: 6, bonusMax: 0 },
        { name: '4等', main: 5 },
        { name: '5等', main: 4 },
        { name: '6等', main: 3, bonusMin: 1, fixed: 1000 },
      ],
      alloc: [0.50, 0.08, 0.10, 0.14, 0.18],
      cap: 6 * OKU, capCarry: 10 * OKU, npcLines: 1_400_000,
    },
  },
];

export const LOTTERY_MAP = Object.fromEntries(LOTTERIES.map((d) => [d.id, d])) as Record<LotteryId, LotteryDef>;
export const DRAW_GAMES = LOTTERIES.filter((d) => d.kind === 'draw');
export const SCHEDULED = LOTTERIES.filter((d) => d.sched);

/** 1ユニットの枚数 */
export const unitSize = (d: LotteryDef) => (d.groups ?? 0) * 100000;
/** 等級の1ユニットあたりの本数 */
export function tierCount(d: LotteryDef, t: DrawTier): number {
  const G = d.groups ?? 0;
  switch (t.kind) {
    case 'exact': return t.draws;
    case 'adj': return 2;
    case 'diffgroup': return G - 1;
    case 'groupDigit': return t.draws * (G / 10);
    case 'number': return t.draws * G;
    case 'suffix': return t.draws * (unitSize(d) / 10 ** (t.digits ?? 1));
  }
}

// ===== 抽選スケジュール =====
export function drawDay(d: LotteryDef, n: number): number {
  const s = d.sched!;
  const L = s.offsets.length;
  return Math.floor(n / L) * s.period + s.offsets[n % L];
}
export const drawTick = (d: LotteryDef, n: number) => drawDay(d, n) * TICKS_PER_DAY + DRAW_TICK;
export const closeTick = (d: LotteryDef, n: number) => drawDay(d, n) * TICKS_PER_DAY + CLOSE_TICK;
export function openTick(d: LotteryDef, n: number): number {
  const prev = n > 0 ? drawTick(d, n - 1) + 1 : 0;
  return Math.max(prev, (drawDay(d, n) - d.sched!.saleDays) * TICKS_PER_DAY + DRAW_TICK + 1);
}
/** 抽選ティックが tick 以上となる最初の回（0始まり） */
export function firstDrawFrom(d: LotteryDef, tick: number): number {
  const s = d.sched!;
  const L = s.offsets.length;
  let n = Math.max(0, Math.floor(Math.floor(tick / TICKS_PER_DAY) / s.period) * L - L);
  while (drawTick(d, n) < tick) n++;
  return n;
}
/** 締め切りが tick より後の最初の回 */
export function firstOpenFrom(d: LotteryDef, tick: number): number {
  let n = firstDrawFrom(d, tick - (DRAW_TICK - CLOSE_TICK));
  while (closeTick(d, n) <= tick) n++;
  return n;
}
/** 現在販売中の回（なければ null と次の販売開始） */
export function saleAt(d: LotteryDef, tick: number): { n: number; onSale: boolean; open: number; close: number; draw: number } {
  const n = firstOpenFrom(d, tick);
  const open = openTick(d, n), close = closeTick(d, n);
  return { n, onSale: tick >= open && tick < close, open, close, draw: drawTick(d, n) };
}
/** from〜to日に抽選がある回 */
export function drawsBetween(d: LotteryDef, fromDay: number, toDay: number): number[] {
  const out: number[] = [];
  for (let n = firstDrawFrom(d, fromDay * TICKS_PER_DAY); drawDay(d, n) <= toDay; n++) out.push(n);
  return out;
}

/** 組・番号の表示 */
export const fmtGroup = (d: LotteryDef, g: number) => `${String(g).padStart((d.groups ?? 10) > 100 ? 3 : 2, '0')}組`;
export const fmtNumber = (i: number) => String(100000 + i);
