// ロト・ナンバーズの抽選とパリミュチュエル方式の払戻
//   当選番号は賭けの結果なので casinoRng、全国（NPC）の販売口数・NPCの当選口数は世界のシミュレーションなので rng を使う。
import { gauss, randInt, type Rng } from '../rng';
import { PARI_RATE, type LotteryDef } from './games';
import { allSame, isPerm, lotoTier, lotoTierProbs, perms, type NumBet } from './math';

export function poisson(r: Rng, lam: number): number {
  if (lam <= 0) return 0;
  if (lam < 40) {
    const L = Math.exp(-lam);
    let k = 0, p = 1;
    do { k++; p *= r.next(); } while (p > L);
    return k - 1;
  }
  return Math.max(0, Math.round(lam + Math.sqrt(lam) * gauss(r)));
}

/** 1〜max から異なる k 個（昇順） */
export function pickDistinct(r: Rng, max: number, k: number, exclude: number[] = []): number[] {
  const out: number[] = [];
  while (out.length < k) {
    const x = 1 + randInt(r, max);
    if (!out.includes(x) && !exclude.includes(x)) out.push(x);
  }
  return out;
}

// ===== ロト =====
export interface LotoResult {
  main: number[];
  /** 抽選順（演出用） */
  order: number[];
  bonus: number[];
  npcLines: number;
  playerLines: number;
  sales: number;
  carryIn: number;
  carryOut: number;
  /** 等級ごとの当選口数（全国）と1口あたり賞金 */
  winners: number[];
  prize: number[];
}

export function drawLotoNumbers(d: LotteryDef, r: Rng): { main: number[]; order: number[]; bonus: number[] } {
  const L = d.loto!;
  const order = pickDistinct(r, L.max, L.pick);
  const bonus = pickDistinct(r, L.max, L.bonus, order);
  return { main: [...order].sort((a, b) => a - b), order, bonus };
}

/** 払戻金の計算。playerWins は自分の等級別当選口数 */
export function settleLoto(d: LotteryDef, nums: { main: number[]; order: number[]; bonus: number[] }, npcLines: number, playerLines: number, playerWins: number[], carryIn: number, world: Rng): LotoResult {
  const L = d.loto!;
  const probs = lotoTierProbs(L);
  const sales = (npcLines + playerLines) * d.price;
  const winners = L.tiers.map((_, i) => poisson(world, npcLines * probs[i]) + (playerWins[i] ?? 0));
  const fixedIdx = L.tiers.findIndex((t) => t.fixed);
  const payable = Math.floor(sales * PARI_RATE);
  const fixedTotal = fixedIdx >= 0 ? winners[fixedIdx] * L.tiers[fixedIdx].fixed! : 0;
  const R = Math.max(0, payable - fixedTotal);
  const prize = L.tiers.map(() => 0);
  let paid = 0;
  L.tiers.forEach((t, i) => {
    if (t.fixed) { prize[i] = winners[i] ? (fixedTotal <= payable ? t.fixed : Math.floor(payable / winners[i])) : 0; paid += prize[i] * winners[i]; return; }
    const pool = Math.floor(R * L.alloc[i]) + (i === 0 ? carryIn : 0);
    if (!winners[i]) return;
    const cap = i === 0 ? (carryIn > 0 ? L.capCarry : L.cap) : L.capCarry;
    prize[i] = Math.min(cap, Math.floor(pool / winners[i] / 100) * 100);
    paid += prize[i] * winners[i];
  });
  // 支払われなかった分（該当なし・上限超過・端数）は次回の1等へ繰り越し
  const carryOut = Math.max(0, payable + carryIn - paid);
  return { ...nums, npcLines, playerLines, sales, carryIn, carryOut, winners, prize };
}

export const lotoLineTier = (d: LotteryDef, line: number[], res: { main: number[]; bonus: number[] }) => lotoTier(d.loto!, line, res.main, res.bonus);

// ===== ナンバーズ =====
export interface NumPick { d: number[]; t: NumBet; q: number }
export const NUM_POOLS = ['S', 'B', 'M'] as const;
export type NumPool = typeof NUM_POOLS[number];
export interface NumbersResult {
  digits: number[];
  /** 全国の販売口数（ストレート・ボックス・セット・ミニ） */
  npc: Record<NumBet, number>;
  sales: number;
  carryIn: Record<NumPool, number>;
  carryOut: Record<NumPool, number>;
  /** 1口あたりの払戻金 */
  pay: { S: number; B: number; SETS: number; SETB: number; M: number };
  /** 当選口数（全国） */
  winners: { S: number; B: number; SETS: number; SETB: number; M: number };
}

export const NUM_NPC: Record<3 | 4, Record<NumBet, number>> = {
  3: { S: 260_000, B: 220_000, SET: 140_000, M: 90_000 },
  4: { S: 240_000, B: 200_000, SET: 150_000, M: 0 },
};

/** 買い目の判定：払戻の種類（S=ストレート, B=ボックス, SETS=セットのストレート, SETB=セットのボックス, M=ミニ）またはnull */
export function numWinKind(n: 3 | 4, p: NumPick, digits: number[]): 'S' | 'B' | 'SETS' | 'SETB' | 'M' | null {
  const exact = p.d.join('') === digits.join('');
  switch (p.t) {
    case 'S': return exact ? 'S' : null;
    case 'B': return isPerm(p.d, digits) ? 'B' : null;
    case 'SET': return exact ? 'SETS' : isPerm(p.d, digits) ? 'SETB' : null;
    case 'M': return n === 3 && p.d.slice(-2).join('') === digits.slice(-2).join('') ? 'M' : null;
  }
}

export function settleNumbers(n: 3 | 4, d: LotteryDef, digits: number[], npc: Record<NumBet, number>, player: NumPick[], carryIn: Record<NumPool, number>, world: Rng): NumbersResult {
  const N = 10 ** n;
  const nonTriple = N - 10; // ボックス・セットは全桁同じ数字を買えない
  const pm = perms(digits);
  const triple = allSame(digits);
  // NPCの当選口数
  const w = {
    S: poisson(world, npc.S / N),
    B: triple ? 0 : poisson(world, (npc.B * pm) / nonTriple),
    SETS: triple ? 0 : poisson(world, npc.SET / nonTriple),
    SETB: triple ? 0 : poisson(world, (npc.SET * (pm - 1)) / nonTriple),
    M: n === 3 ? poisson(world, npc.M / 100) : 0,
  };
  let salesBy: Record<NumBet, number> = { S: npc.S, B: npc.B, SET: npc.SET, M: npc.M };
  for (const p of player) {
    salesBy = { ...salesBy, [p.t]: salesBy[p.t] + p.q };
    const k = numWinKind(n, p, digits);
    if (k) w[k] += p.q;
  }
  const price = d.price;
  const poolS = Math.floor(PARI_RATE * price * (salesBy.S + salesBy.SET / 2)) + carryIn.S;
  const poolB = Math.floor(PARI_RATE * price * (salesBy.B + salesBy.SET / 2)) + carryIn.B;
  const poolM = Math.floor(PARI_RATE * price * salesBy.M) + carryIn.M;
  const wS = w.S + 0.5 * w.SETS;
  const wB = w.B + 0.5 * (w.SETS + w.SETB);
  const unitS = wS > 0 ? Math.floor(poolS / wS) : 0;
  const unitB = wB > 0 ? Math.floor(poolB / wB) : 0;
  const unitM = w.M > 0 ? Math.floor(poolM / w.M) : 0;
  const pay = { S: unitS, B: unitB, SETS: Math.floor(unitS / 2) + Math.floor(unitB / 2), SETB: Math.floor(unitB / 2), M: unitM };
  const paidS = w.S * unitS + w.SETS * Math.floor(unitS / 2);
  const paidB = w.B * unitB + (w.SETS + w.SETB) * Math.floor(unitB / 2);
  const carryOut = { S: Math.max(0, poolS - paidS), B: Math.max(0, poolB - paidB), M: Math.max(0, poolM - w.M * unitM) };
  // セットのストレートは S/2＋B/2 を支払う（上の paidS・paidB に分けて計上済み）。端数・該当なしは同じ種類の次回へ繰り越し
  const sales = (salesBy.S + salesBy.B + salesBy.SET + salesBy.M) * price;
  return { digits, npc, sales, carryIn, carryOut, pay, winners: w };
}

/** NPC販売口数の生成（景気・キャリーオーバーで少し変動） */
export function npcScale(world: Rng, sentiment = 0, carryBoost = 0): number {
  return Math.max(0.5, 1 + 0.08 * gauss(world) + 0.06 * sentiment + carryBoost);
}
