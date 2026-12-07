// v22：テーブルの種類と賭け金の上限・下限（現実のカジノと同じく、テーブルごとに決まっている）
// 確率・配当はどのテーブルでも同じ。違うのは賭けられる額と、VIP に入れる条件（純資産）だけ。
export type TableId = 'standard' | 'high' | 'vip';
export interface TableDef {
  id: TableId; name: string; sub: string;
  /** 1か所（1ハンド）あたりの最低・最高 */
  min: number; max: number;
  /** 1ラウンドの合計の最高（ルーレットのように複数箇所に賭けられるゲーム） */
  roundMax: number;
  /** 入るのに必要な純資産（0＝誰でも） */
  needNet: number;
}
export const TABLES: TableDef[] = [
  { id: 'standard', name: '一般テーブル', sub: '100円から', min: 100, max: 100_000, roundMax: 500_000, needNet: 0 },
  { id: 'high', name: 'ハイリミット', sub: '1,000円から・最高100万円', min: 1_000, max: 1_000_000, roundMax: 5_000_000, needNet: 0 },
  { id: 'vip', name: 'VIPルーム', sub: '1万円から・最高1,000万円・純資産1億円以上', min: 10_000, max: 10_000_000, roundMax: 50_000_000, needNet: 100_000_000 },
];
export const TABLE_MAP = Object.fromEntries(TABLES.map((t) => [t.id, t])) as Record<TableId, TableDef>;

/** ゲームごとの賭け金の範囲（テーブルを選べないゲーム） */
export const GAME_LIMITS: Record<string, { min: number; max: number; tables?: boolean; note?: string }> = {
  roulette: { min: 100, max: 10_000_000, tables: true },
  blackjack: { min: 100, max: 10_000_000, tables: true },
  baccarat: { min: 100, max: 10_000_000, tables: true },
  dice: { min: 100, max: 1_000_000 },
  poker: { min: 100, max: 100_000 },
  hilo: { min: 100, max: 1_000_000 },
  slot: { min: 100, max: 100_000, note: '総ベット' },
  classic: { min: 50, max: 50_000, note: '総ベット' },
};

/** テーブルに入れるか（入れないときは理由） */
export function tableDenied(t: TableDef, netWorth: number): string | null {
  if (netWorth < t.needNet) return `${t.name}は純資産${(t.needNet / 1e8).toLocaleString('ja-JP')}億円以上の方だけが利用できます`;
  return null;
}

/** ルーレットのように複数箇所に賭けるときの検査。問題なければ null */
export function checkSpots(t: TableDef, amounts: number[]): string | null {
  for (const a of amounts) {
    if (a < t.min) return `${t.name}の最低賭け金は1か所${t.min.toLocaleString('ja-JP')}円です`;
    if (a > t.max) return `${t.name}の最高賭け金は1か所${t.max.toLocaleString('ja-JP')}円です`;
  }
  const sum = amounts.reduce((x, y) => x + y, 0);
  if (sum > t.roundMax) return `${t.name}の1回の合計の上限は${t.roundMax.toLocaleString('ja-JP')}円です`;
  return null;
}

/** 1ハンドの賭け金の検査（ブラックジャック・バカラ） */
export function checkHand(t: TableDef, amount: number): string | null {
  if (amount < t.min) return `${t.name}の最低賭け金は${t.min.toLocaleString('ja-JP')}円です`;
  if (amount > t.max) return `${t.name}の最高賭け金は${t.max.toLocaleString('ja-JP')}円です`;
  return null;
}
