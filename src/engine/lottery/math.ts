// 宝くじの確率・期待値（理論還元率）の計算
import { LOTTERY_MAP, PARI_RATE, tierCount, unitSize, type DrawTier, type LotteryDef, type LotteryId, type LotoDef } from './games';
import { SCRATCH_TIERS, SCRATCH_SET } from './scratch';

/** 二項係数（このゲームの範囲では 2^53 未満で正確） */
export function comb(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  k = Math.min(k, n - k);
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return Math.round(r);
}

// ===== 組＋番号くじ =====
export interface DrawTierInfo { name: string; prize: number; perUnit: number; prob: number; ev: number; cond: string }
export function drawTierInfo(d: LotteryDef): DrawTierInfo[] {
  const U = unitSize(d);
  return d.tiers!.map((t) => {
    const perUnit = tierCount(d, t);
    return { name: t.name, prize: t.prize, perUnit, prob: perUnit / U, ev: (perUnit * t.prize) / U, cond: tierCondition(d, t) };
  });
}
export function tierCondition(_d: LotteryDef, t: DrawTier): string {
  switch (t.kind) {
    case 'exact': return t.draws > 1 ? `組・番号が一致（当選番号${t.draws}本）` : '組・番号が一致';
    case 'adj': return '1等の前後の番号（組も同じ）';
    case 'diffgroup': return '1等と番号が同じで組が違う';
    case 'groupDigit': return `組の下1桁と番号が一致${t.draws > 1 ? `（${t.draws}本）` : ''}`;
    case 'number': return `番号が一致（各組共通）${t.draws > 1 ? `（${t.draws}本）` : ''}`;
    case 'suffix': return `番号の下${t.digits}桁が一致${t.draws > 1 ? `（${t.draws}本）` : ''}`;
  }
}
/** 組＋番号くじの理論還元率（1枚あたり期待値÷価格） */
export function drawReturn(d: LotteryDef): number {
  return drawTierInfo(d).reduce((a, t) => a + t.ev, 0) / d.price;
}
/** 何らかの等級に当たる確率 */
export const drawHitRate = (d: LotteryDef) => drawTierInfo(d).reduce((a, t) => a + t.prob, 0);

// ===== ロト =====
/** 本数字k個・ボーナスb個に一致する確率 */
export function lotoMatchProb(L: LotoDef, k: number, b: number): number {
  const others = L.max - L.pick - L.bonus;
  return (comb(L.pick, k) * comb(L.bonus, b) * comb(others, L.pick - k - b)) / comb(L.max, L.pick);
}
/** 等級ごとの当選確率（厳密） */
export function lotoTierProbs(L: LotoDef): number[] {
  return L.tiers.map((t) => {
    let p = 0;
    for (let b = 0; b <= L.bonus; b++) {
      if (t.bonusMin !== undefined && b < t.bonusMin) continue;
      if (t.bonusMax !== undefined && b > t.bonusMax) continue;
      p += lotoMatchProb(L, t.main, b);
    }
    return p;
  });
}
/** 選んだ数字と当選番号から等級（0始まり、外れは -1） */
export function lotoTier(L: LotoDef, line: number[], main: number[], bonus: number[]): number {
  let k = 0, b = 0;
  for (const x of line) { if (main.includes(x)) k++; else if (bonus.includes(x)) b++; }
  for (let i = 0; i < L.tiers.length; i++) {
    const t = L.tiers[i];
    if (k !== t.main) continue;
    if (t.bonusMin !== undefined && b < t.bonusMin) continue;
    if (t.bonusMax !== undefined && b > t.bonusMax) continue;
    return i;
  }
  return -1;
}
/** 1口あたりの理論平均賞金（NPC口数・キャリーオーバー・自分の当選を含めた期待値。上限は考慮） */
export function lotoExpected(d: LotteryDef, npcLines = d.loto!.npcLines, carry = 0): { perTier: number[]; avgPrize: number[]; ret: number } {
  const L = d.loto!;
  const probs = lotoTierProbs(L);
  const sales = npcLines * d.price;
  const fixedIdx = L.tiers.findIndex((t) => t.fixed);
  const fixedTotal = fixedIdx >= 0 ? npcLines * probs[fixedIdx] * L.tiers[fixedIdx].fixed! : 0;
  const R = Math.max(0, sales * PARI_RATE - fixedTotal);
  const perTier: number[] = [], avgPrize: number[] = [];
  L.tiers.forEach((t, i) => {
    if (t.fixed) { perTier.push(probs[i] * t.fixed); avgPrize.push(t.fixed); return; }
    const pool = R * L.alloc[i] + (i === 0 ? carry : 0);
    const lam = npcLines * probs[i];
    // 自分が当たった時：賞金 = pool / (1 + NPC当選数)、NPC当選数 ~ Poisson(lam)
    const share = lam > 1e-9 ? (pool * (1 - Math.exp(-lam))) / lam : pool;
    const cap = i === 0 ? (carry > 0 ? L.capCarry : L.cap) : Infinity;
    const prize = Math.min(cap, share);
    perTier.push(probs[i] * prize);
    avgPrize.push(lam > 0 ? Math.min(cap, pool / Math.max(1, lam)) : pool);
  });
  return { perTier, avgPrize, ret: perTier.reduce((a, b) => a + b, 0) / d.price };
}

// ===== ナンバーズ =====
export type NumBet = 'S' | 'B' | 'SET' | 'M';
export const NUM_BET_NAME: Record<NumBet, string> = { S: 'ストレート', B: 'ボックス', SET: 'セット', M: 'ミニ' };
/** 数字の並べ替えの種類（ボックスの当選パターン数） */
export function perms(digits: number[]): number {
  const cnt = new Map<number, number>();
  for (const x of digits) cnt.set(x, (cnt.get(x) ?? 0) + 1);
  let r = fact(digits.length);
  for (const c of cnt.values()) r /= fact(c);
  return r;
}
const fact = (n: number): number => (n <= 1 ? 1 : n * fact(n - 1));
export const allSame = (digits: number[]) => digits.every((x) => x === digits[0]);
export const isPerm = (a: number[], b: number[]) => a.length === b.length && [...a].sort().join() === [...b].sort().join();
/** ナンバーズの当選確率（買い目の数字によって変わる） */
export function numbersProb(n: 3 | 4, bet: NumBet, digits: number[]): { straight: number; box: number } {
  const N = 10 ** n;
  if (bet === 'M') return { straight: 1 / 100, box: 0 };
  if (bet === 'S') return { straight: 1 / N, box: 0 };
  const p = perms(digits);
  if (bet === 'B') return { straight: 0, box: p / N };
  return { straight: 1 / N, box: (p - 1) / N };
}

// ===== スクラッチ =====
export function scratchReturn(): number {
  const total = SCRATCH_SET;
  return SCRATCH_TIERS.reduce((a, t) => a + (t.count * t.prize) / total, 0) / LOTTERY_MAP.scratch.price;
}

/** 各くじの理論還元率（ロト・ナンバーズはキャリーオーバーを除いた払戻率） */
export function theoreticalReturn(id: LotteryId): number {
  const d = LOTTERY_MAP[id];
  switch (d.kind) {
    case 'draw': return drawReturn(d);
    case 'scratch': return scratchReturn();
    case 'loto': case 'numbers': return PARI_RATE;
  }
}
