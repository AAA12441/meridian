// 組＋6桁番号くじ（通常・ジャンボ系）の抽選と照合
//
// 当選番号の表現（等級ごとの配列 w[t]）：
//   exact      … 組×100000＋番号インデックス（番号 = 100000＋インデックス）
//   adj / diffgroup … 空（1等から決まる）
//   groupDigit … 組の下1桁×100000＋番号インデックス
//   number     … 番号インデックス
//   suffix     … 下N桁の値
//
// 重複当選の扱い：
//   各等級の当選番号は、どの券も2つ以上の等級の条件を同時に満たさないように抽選する
//   （上位等級の番号・前後の番号は下位の下N桁と一致しない、下N桁どうしも包含しない）。
//   それでも条件が重なった場合は、賞金の最も高い1つの等級だけを支払う（tierOf は高い順に判定）。
//   この抽選方法は番号の平行移動・組の入れ替えに対して対称なので、どの券も各等級に「本数÷枚数」の確率で当たる。
import { randInt, type Rng } from '../rng';
import { unitSize, type LotteryDef } from './games';

export const NUMS = 100000;

/** 当選番号を抽選する */
export function drawWinning(d: LotteryDef, r: Rng): number[][] {
  const tiers = d.tiers!;
  const G = d.groups!;
  const w: number[][] = tiers.map(() => []);
  // 下N桁：桁数の少ない順に、互いに包含しないように
  const suffixes: { m: number; s: number }[] = [];
  const order = tiers.map((t, i) => ({ t, i })).filter((x) => x.t.kind === 'suffix').sort((a, b) => a.t.digits! - b.t.digits!);
  for (const { t, i } of order) {
    const m = 10 ** t.digits!;
    for (let k = 0; k < t.draws; k++) {
      for (let guard = 0; guard < 10000; guard++) {
        const s = randInt(r, m);
        if (suffixes.some((x) => (x.m <= m ? s % x.m === x.s : x.s % m === s))) continue;
        suffixes.push({ m, s });
        w[i].push(s);
        break;
      }
    }
  }
  const hitsSuffix = (i: number) => suffixes.some((x) => i % x.m === x.s);
  // 上位等級の番号：互いに異なり、前後賞の番号も含めて下N桁の等級と重ならない
  const usedNum = new Set<number>();
  const pickNum = (withAdj: boolean): number => {
    for (let guard = 0; guard < 100000; guard++) {
      const i = randInt(r, NUMS);
      const set = withAdj ? [i, (i + 1) % NUMS, (i + NUMS - 1) % NUMS] : [i];
      if (set.some((x) => usedNum.has(x) || hitsSuffix(x))) continue;
      for (const x of set) usedNum.add(x);
      return i;
    }
    throw new Error('lottery: cannot pick number');
  };
  tiers.forEach((t, ti) => {
    if (t.kind === 'suffix' || t.kind === 'adj' || t.kind === 'diffgroup') return;
    const first = ti === 0;
    for (let k = 0; k < t.draws; k++) {
      const i = pickNum(first);
      if (t.kind === 'exact') w[ti].push((1 + randInt(r, G)) * NUMS + i);
      else if (t.kind === 'groupDigit') w[ti].push(randInt(r, 10) * NUMS + i);
      else w[ti].push(i);
    }
  });
  return w;
}

/** 賞金の高い順の等級インデックス */
export function tierOrder(d: LotteryDef): number[] {
  return d.tiers!.map((_, i) => i).sort((a, b) => d.tiers![b].prize - d.tiers![a].prize || a - b);
}

/** 1枚の券（組 g・番号インデックス i）の等級。はずれは -1。条件が重なっても最も高い等級1つだけ */
export function tierOf(d: LotteryDef, w: number[][], g: number, i: number, order = tierOrder(d)): number {
  const tiers = d.tiers!;
  const first = w[0][0];
  const g1 = Math.floor(first / NUMS), i1 = first % NUMS;
  for (const ti of order) {
    const t = tiers[ti];
    switch (t.kind) {
      case 'exact': if (w[ti].includes(g * NUMS + i)) return ti; break;
      case 'adj': if (g === g1 && (i === (i1 + 1) % NUMS || i === (i1 + NUMS - 1) % NUMS)) return ti; break;
      case 'diffgroup': if (g !== g1 && i === i1) return ti; break;
      case 'groupDigit': if (w[ti].includes((g % 10) * NUMS + i)) return ti; break;
      case 'number': if (w[ti].includes(i)) return ti; break;
      case 'suffix': { const m = 10 ** t.digits!; if (w[ti].includes(i % m)) return ti; break; }
    }
  }
  return -1;
}

/** [0,n) のうち i % m === s となる個数 */
const countMod = (n: number, m: number, s: number) => (n <= s ? 0 : Math.floor((n - 1 - s) / m) + 1);
const countIn = (a: number, len: number, m: number, s: number) => countMod(a + len, m, s) - countMod(a, m, s);
const inRange = (x: number, a: number, len: number) => x >= a && x < a + len;

export interface MatchResult {
  /** 等級ごとの当選枚数 */
  counts: number[];
  /** 高額等級（下N桁以外）の当選券：組×100000＋番号インデックス */
  tickets: { code: number; tier: number }[];
}

/**
 * 購入券の照合。連番ブロック [組, 開始, 枚数] は範囲の計算で、バラは1枚ずつ等級判定（O(枚数×等級数)）。
 * 下N桁の等級は互いに・上位等級と重ならないように抽選されているので、ブロック内は等級ごとの個数を足し合わせればよい
 * （安全のため、上位等級に当たった番号が下N桁にも一致した場合はその分を差し引く）。
 */
export function matchTickets(d: LotteryDef, w: number[][], blocks: number[], bara: number[]): MatchResult {
  const tiers = d.tiers!;
  const counts = tiers.map(() => 0);
  const tickets: { code: number; tier: number }[] = [];
  const order = tierOrder(d);
  const first = w[0][0];
  const g1 = Math.floor(first / NUMS), i1 = first % NUMS;
  for (let b = 0; b + 2 < blocks.length; b += 3) {
    const g = blocks[b], a = blocks[b + 1], len = blocks[b + 2];
    // 上位等級に当たる候補の番号を集め、1枚ずつ判定
    const cand = new Set<number>();
    tiers.forEach((t, ti) => {
      if (t.kind === 'exact') for (const c of w[ti]) { if (Math.floor(c / NUMS) === g && inRange(c % NUMS, a, len)) cand.add(c % NUMS); }
      else if (t.kind === 'adj') { if (g === g1) for (const x of [(i1 + 1) % NUMS, (i1 + NUMS - 1) % NUMS]) if (inRange(x, a, len)) cand.add(x); }
      else if (t.kind === 'diffgroup') { if (g !== g1 && inRange(i1, a, len)) cand.add(i1); }
      else if (t.kind === 'groupDigit') for (const c of w[ti]) { if (Math.floor(c / NUMS) === g % 10 && inRange(c % NUMS, a, len)) cand.add(c % NUMS); }
      else if (t.kind === 'number') for (const x of w[ti]) { if (inRange(x, a, len)) cand.add(x); }
    });
    const high = new Set<number>();
    for (const i of cand) {
      const ti = tierOf(d, w, g, i, order);
      if (ti >= 0 && tiers[ti].kind !== 'suffix') { counts[ti]++; tickets.push({ code: g * NUMS + i, tier: ti }); high.add(i); }
    }
    tiers.forEach((t, ti) => {
      if (t.kind !== 'suffix') return;
      const m = 10 ** t.digits!;
      for (const s of w[ti]) {
        let c = countIn(a, len, m, s);
        for (const i of high) if (i % m === s) c--;
        counts[ti] += c;
      }
    });
  }
  for (const code of bara) {
    const g = Math.floor(code / NUMS), i = code % NUMS;
    const ti = tierOf(d, w, g, i, order);
    if (ti < 0) continue;
    counts[ti]++;
    if (tiers[ti].kind !== 'suffix') tickets.push({ code, tier: ti });
  }
  return { counts, tickets };
}

/** 券の生成（重複しないよう既存の券を避ける） */
export function makeBara(d: LotteryDef, r: Rng, count: number, setOf10: boolean, taken: (g: number, i: number) => boolean): number[] {
  const G = d.groups!;
  const out: number[] = [];
  const mine = new Set<number>();
  for (let k = 0; k < count; k++) {
    for (let guard = 0; guard < 1000; guard++) {
      const g = 1 + randInt(r, G);
      let i = randInt(r, NUMS);
      if (setOf10) i = i - (i % 10) + (k % 10); // 10枚1組で下1桁が0〜9になる
      const code = g * NUMS + i;
      if (mine.has(code) || taken(g, i)) continue;
      mine.add(code);
      out.push(code);
      break;
    }
  }
  return out;
}

/** 連番ブロック（同じ組の連続した番号・10の倍数から） */
export function makeBlock(d: LotteryDef, r: Rng, count: number, overlaps: (g: number, a: number, len: number) => boolean): [number, number, number] | null {
  const G = d.groups!;
  const len = count;
  for (let guard = 0; guard < 2000; guard++) {
    const g = 1 + randInt(r, G);
    const slots = Math.floor((NUMS - len) / 10) + 1;
    const a = randInt(r, slots) * 10;
    if (overlaps(g, a, len)) continue;
    return [g, a, len];
  }
  return null;
}

/** 券の枚数（ブロック＋バラ） */
export const ticketCount = (blocks: number[], bara: number[]) => {
  let n = bara.length;
  for (let b = 2; b < blocks.length; b += 3) n += blocks[b];
  return n;
};
export { unitSize };
