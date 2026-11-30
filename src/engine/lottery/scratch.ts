// スクラッチくじ：購入時に等級を確定し、その等級に合う絵柄の配置を作る（削り方で結果は変わらない）
import { randInt, type Rng } from '../rng';

export const SCRATCH_SET = 2_000_000; // 1セット（印刷ロット）の枚数
/** 等級・賞金・1セットあたりの本数・絵柄 */
export const SCRATCH_TIERS = [
  { name: '1等', prize: 5_000_000, count: 1, sym: 0 },
  { name: '2等', prize: 1_000_000, count: 2, sym: 1 },
  { name: '3等', prize: 100_000, count: 40, sym: 2 },
  { name: '4等', prize: 10_000, count: 800, sym: 3 },
  { name: '5等', prize: 2_000, count: 25_000, sym: 4 },
  { name: '6等', prize: 1_000, count: 80_000, sym: 5 },
  { name: '7等', prize: 200, count: 200_000, sym: 6 },
] as const;
/** 絵柄の名前（0〜6は等級、7はハズレ専用） */
export const SCRATCH_SYMBOLS = ['王冠', 'ダイヤ', '金の鐘', '四つ葉', '星', 'さくら', 'コイン', 'ハート'];
export const SCRATCH_CELLS = 9;

/** 等級の抽選（-1＝はずれ） */
export function drawScratchTier(r: Rng): number {
  let x = Math.floor(r.next() * SCRATCH_SET);
  for (let i = 0; i < SCRATCH_TIERS.length; i++) {
    x -= SCRATCH_TIERS[i].count;
    if (x < 0) return i;
  }
  return -1;
}

/** 等級から3×3の絵柄配置を作る。当たりはその絵柄が3つ、ほかの絵柄は2つまで。はずれはどの絵柄も2つまで */
export function scratchLayout(tier: number, r: Rng): number[] {
  const cells: number[] = [];
  const used = new Array(SCRATCH_SYMBOLS.length).fill(0);
  if (tier >= 0) {
    const s = SCRATCH_TIERS[tier].sym;
    for (let k = 0; k < 3; k++) cells.push(s);
    used[s] = 3;
  }
  while (cells.length < SCRATCH_CELLS) {
    const s = randInt(r, SCRATCH_SYMBOLS.length);
    if (used[s] >= 2) continue;
    used[s]++;
    cells.push(s);
  }
  // 並べ替え（Fisher–Yates）
  for (let i = cells.length - 1; i > 0; i--) {
    const j = randInt(r, i + 1);
    [cells[i], cells[j]] = [cells[j], cells[i]];
  }
  return cells;
}

/** 配置から等級を判定（3つそろった絵柄） */
export function judgeLayout(cells: number[]): number {
  const cnt = new Array(SCRATCH_SYMBOLS.length).fill(0);
  for (const c of cells) cnt[c]++;
  const s = cnt.findIndex((c) => c >= 3);
  if (s < 0) return -1;
  return SCRATCH_TIERS.findIndex((t) => t.sym === s);
}
