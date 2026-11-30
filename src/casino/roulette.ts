import { randInt, type Rng } from '../engine/rng';

/** ヨーロピアン・ホイールの並び（時計回り） */
export const WHEEL_ORDER = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
export const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
export const colorOf = (n: number): 'red' | 'black' | 'green' => (n === 0 ? 'green' : RED.has(n) ? 'red' : 'black');

export type InsideKind = 'straight' | 'split' | 'street' | 'trio' | 'corner' | 'firstfour' | 'sixline';
export type OutsideKind = 'dozen' | 'column' | 'red' | 'black' | 'odd' | 'even' | 'low' | 'high';
export type BetKind = InsideKind | OutsideKind;

/** ベット1件：種類・対象数字・金額 */
export interface RouletteBet { kind: BetKind; numbers: number[]; amount: number }

/** 純利益の倍率（当選時は賭け金も返却） */
export const BET_INFO: Record<BetKind, { name: string; odds: number; size: number; inside: boolean }> = {
  straight: { name: 'ストレート', odds: 35, size: 1, inside: true },
  split: { name: 'スプリット', odds: 17, size: 2, inside: true },
  street: { name: 'ストリート', odds: 11, size: 3, inside: true },
  trio: { name: 'トリオ', odds: 11, size: 3, inside: true },
  corner: { name: 'コーナー', odds: 8, size: 4, inside: true },
  firstfour: { name: 'ファーストフォー', odds: 8, size: 4, inside: true },
  sixline: { name: 'シックスライン', odds: 5, size: 6, inside: true },
  dozen: { name: 'ダズン', odds: 2, size: 12, inside: false },
  column: { name: 'コラム', odds: 2, size: 12, inside: false },
  red: { name: '赤', odds: 1, size: 18, inside: false },
  black: { name: '黒', odds: 1, size: 18, inside: false },
  odd: { name: '奇数', odds: 1, size: 18, inside: false },
  even: { name: '偶数', odds: 1, size: 18, inside: false },
  low: { name: 'ロー（1-18）', odds: 1, size: 18, inside: false },
  high: { name: 'ハイ（19-36）', odds: 1, size: 18, inside: false },
};

const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const N36 = range(1, 36);

/** 横向きテーブル上の位置：col 0..11、row 0=上段(3の列) 1=中段 2=下段(1の列) */
export const numAt = (col: number, row: number) => col * 3 + (3 - row);
export const colOf = (n: number) => Math.floor((n - 1) / 3);
export const rowOf = (n: number) => 3 - (((n - 1) % 3) + 1);

export function outsideNumbers(kind: OutsideKind, value = 0): number[] {
  switch (kind) {
    case 'dozen': return range((value - 1) * 12 + 1, value * 12);
    case 'column': return N36.filter((n) => ((n - 1) % 3) + 1 === value);
    case 'red': return N36.filter((n) => RED.has(n));
    case 'black': return N36.filter((n) => !RED.has(n));
    case 'odd': return N36.filter((n) => n % 2 === 1);
    case 'even': return N36.filter((n) => n % 2 === 0);
    case 'low': return range(1, 18);
    case 'high': return range(19, 36);
  }
}

const sortN = (a: number[]) => [...a].sort((x, y) => x - y);
export const betKey = (b: { kind: BetKind; numbers: number[] }) => `${b.kind}:${sortN(b.numbers).join('-')}`;

/** 有効なインサイドベットの組み合わせ（全種類を列挙） */
function buildInside(): { kind: InsideKind; numbers: number[] }[] {
  const out: { kind: InsideKind; numbers: number[] }[] = [];
  for (let n = 0; n <= 36; n++) out.push({ kind: 'straight', numbers: [n] });
  // スプリット：同じ段で隣り合う列、同じ列で隣り合う段、0と1/2/3
  for (let c = 0; c < 11; c++) for (let r = 0; r < 3; r++) out.push({ kind: 'split', numbers: sortN([numAt(c, r), numAt(c + 1, r)]) });
  for (let c = 0; c < 12; c++) for (let r = 0; r < 2; r++) out.push({ kind: 'split', numbers: sortN([numAt(c, r), numAt(c, r + 1)]) });
  for (const n of [1, 2, 3]) out.push({ kind: 'split', numbers: [0, n] });
  for (let c = 0; c < 12; c++) out.push({ kind: 'street', numbers: [c * 3 + 1, c * 3 + 2, c * 3 + 3] });
  out.push({ kind: 'trio', numbers: [0, 1, 2] }, { kind: 'trio', numbers: [0, 2, 3] });
  for (let c = 0; c < 11; c++) for (let r = 0; r < 2; r++) out.push({ kind: 'corner', numbers: sortN([numAt(c, r), numAt(c + 1, r), numAt(c, r + 1), numAt(c + 1, r + 1)]) });
  out.push({ kind: 'firstfour', numbers: [0, 1, 2, 3] });
  for (let c = 0; c < 11; c++) out.push({ kind: 'sixline', numbers: range(c * 3 + 1, c * 3 + 6) });
  return out;
}
export const INSIDE_BETS = buildInside();
const VALID = new Set(INSIDE_BETS.map(betKey));

export function outsideBets(): { kind: OutsideKind; numbers: number[]; value: number }[] {
  return [
    ...[1, 2, 3].map((v) => ({ kind: 'dozen' as const, numbers: outsideNumbers('dozen', v), value: v })),
    ...[1, 2, 3].map((v) => ({ kind: 'column' as const, numbers: outsideNumbers('column', v), value: v })),
    ...(['red', 'black', 'odd', 'even', 'low', 'high'] as const).map((k) => ({ kind: k, numbers: outsideNumbers(k), value: 0 })),
  ];
}
const VALID_OUT = new Set(outsideBets().map(betKey));

export function isValidBet(b: { kind: BetKind; numbers: number[] }): boolean {
  if (!BET_INFO[b.kind]) return false;
  if (b.numbers.length !== BET_INFO[b.kind].size) return false;
  const k = betKey(b);
  return BET_INFO[b.kind].inside ? VALID.has(k) : VALID_OUT.has(k);
}

/** 指定した数字の集合に一致する有効ベットを探す（数字から選ぶ用） */
export function findBet(kind: InsideKind, numbers: number[]) {
  const b = { kind, numbers: sortN(numbers) };
  return isValidBet(b) ? b : null;
}

export function betLabel(b: { kind: BetKind; numbers: number[] }): string {
  const info = BET_INFO[b.kind];
  const ns = sortN(b.numbers);
  if (b.kind === 'dozen') return `ダズン ${['1st 1-12', '2nd 13-24', '3rd 25-36'][Math.floor((ns[0] - 1) / 12)]}`;
  if (b.kind === 'column') return `コラム ${((ns[0] - 1) % 3) + 1}列目`;
  if (!info.inside) return info.name;
  return `${info.name} ${ns.join('・')}`;
}

export const wins = (b: { numbers: number[] }, n: number) => b.numbers.includes(n);
export const payoutOf = (b: RouletteBet) => b.amount * (BET_INFO[b.kind].odds + 1);

/** 当選したベットの払い戻し（元本込み）の合計 */
export function payoutFor(bets: RouletteBet[], n: number): number {
  let p = 0;
  for (const b of bets) if (wins(b, n)) p += payoutOf(b);
  return p;
}

/** 全37通りの払い戻し */
export function payoutTable(bets: RouletteBet[]): number[] {
  return range(0, 36).map((n) => payoutFor(bets, n));
}

export function spin(r: Rng): number { return randInt(r, 37); }

/** 理論RTP（どのベットも 36/37） */
export const ROULETTE_RTP = 36 / 37;

// ===== レーストラック（ホイール上の並びに基づくコールベット） =====
export const wheelIndex = (n: number) => WHEEL_ORDER.indexOf(n);
/** ホイール上で n の左右 k 個ずつ（テーブル上の隣とは異なる） */
export function wheelNeighbors(n: number, k: number): number[] {
  const i = wheelIndex(n);
  const out: number[] = [];
  for (let d = -k; d <= k; d++) out.push(WHEEL_ORDER[(i + d + 37) % 37]);
  return out;
}

export type Announced = 'voisins' | 'tiers' | 'orphelins' | 'jeuzero';
export const ANNOUNCED: Record<Announced, { name: string; sub: string; parts: { kind: InsideKind; numbers: number[]; units: number }[] }> = {
  voisins: { name: 'Voisins du Zéro', sub: '0の近隣17数字・9枚', parts: [
    { kind: 'trio', numbers: [0, 2, 3], units: 2 },
    { kind: 'split', numbers: [4, 7], units: 1 }, { kind: 'split', numbers: [12, 15], units: 1 }, { kind: 'split', numbers: [18, 21], units: 1 },
    { kind: 'split', numbers: [19, 22], units: 1 }, { kind: 'split', numbers: [32, 35], units: 1 },
    { kind: 'corner', numbers: [25, 26, 28, 29], units: 2 },
  ] },
  tiers: { name: 'Tiers du Cylindre', sub: '0の反対側12数字・6枚', parts: [
    [5, 8], [10, 11], [13, 16], [23, 24], [27, 30], [33, 36],
  ].map((numbers) => ({ kind: 'split' as const, numbers, units: 1 })) },
  orphelins: { name: 'Orphelins', sub: '残りの8数字・5枚', parts: [
    { kind: 'straight', numbers: [1], units: 1 },
    { kind: 'split', numbers: [6, 9], units: 1 }, { kind: 'split', numbers: [14, 17], units: 1 },
    { kind: 'split', numbers: [17, 20], units: 1 }, { kind: 'split', numbers: [31, 34], units: 1 },
  ] },
  jeuzero: { name: 'Jeu Zéro', sub: '0周辺7数字・4枚', parts: [
    { kind: 'split', numbers: [0, 3], units: 1 }, { kind: 'split', numbers: [12, 15], units: 1 },
    { kind: 'straight', numbers: [26], units: 1 }, { kind: 'split', numbers: [32, 35], units: 1 },
  ] },
};

/** コールベットを通常ベットへ展開（unit=1枚あたりの金額） */
export function expandAnnounced(a: Announced, unit: number): RouletteBet[] {
  return ANNOUNCED[a].parts.map((p) => ({ kind: p.kind, numbers: sortN(p.numbers), amount: unit * p.units }));
}
export function expandNeighbors(n: number, k: number, unit: number): RouletteBet[] {
  return wheelNeighbors(n, k).map((x) => ({ kind: 'straight' as const, numbers: [x], amount: unit }));
}
/** ファイナル：末尾が d の数字すべてにストレート */
export function expandFinal(d: number, unit: number): RouletteBet[] {
  return range(0, 36).filter((n) => n % 10 === d).map((n) => ({ kind: 'straight' as const, numbers: [n], amount: unit }));
}
