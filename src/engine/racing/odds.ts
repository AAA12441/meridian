// 競馬：NPCの投票シェア（ハービル方式）と参考オッズ
import { SALES_SHARE, TAKEOUT, type BetType } from './data';
import { keyOf, parseKey, placeCount, type FieldInfo } from './bets';

/** q：馬番 → NPCの単勝シェア（合計1）。配列のindexが馬番 */
export type Q = number[];

const p12 = (q: Q, i: number, j: number) => (q[i] * q[j]) / Math.max(1e-12, 1 - q[i]);
const p123 = (q: Q, i: number, j: number, k: number) => p12(q, i, j) * (q[k] / Math.max(1e-12, 1 - q[i] - q[j]));

/** 馬番 i が上位 m 着以内に入る確率（ハービル） */
export function pTop(q: Q, nums: number[], i: number, m: number): number {
  let p = q[i];
  if (m >= 2) for (const a of nums) if (a !== i) p += p12(q, a, i);
  if (m >= 3) for (const a of nums) for (const b of nums) if (a !== i && b !== i && a !== b) p += p123(q, a, b, i);
  return p;
}

/** 組番のNPCシェア（券種内の全組番の合計が1） */
export function shareOf(t: BetType, key: string, q: Q, f: FieldInfo): number {
  const c = parseKey(key);
  const nums = f.nums;
  switch (t) {
    case 'win': return q[c[0]] ?? 0;
    case 'plc': { const pc = placeCount(nums.length - f.out.length) || 3; return pTop(q, nums, c[0], pc) / pc; }
    case 'exa': return p12(q, c[0], c[1]);
    case 'qui': return p12(q, c[0], c[1]) + p12(q, c[1], c[0]);
    case 'tri': return p123(q, c[0], c[1], c[2]);
    case 'trio': { const [a, b, d] = c; return p123(q, a, b, d) + p123(q, a, d, b) + p123(q, b, a, d) + p123(q, b, d, a) + p123(q, d, a, b) + p123(q, d, b, a); }
    case 'wid': {
      const [a, b] = c;
      let s = 0;
      for (const k of nums) if (k !== a && k !== b) s += p123(q, a, b, k) + p123(q, b, a, k) + p123(q, a, k, b) + p123(q, b, k, a) + p123(q, k, a, b) + p123(q, k, b, a);
      return s / 3;
    }
    case 'wak': {
      let s = 0;
      for (const a of nums) for (const b of nums) {
        if (a >= b) continue;
        const fk = keyOf('wak', [f.frame[a], f.frame[b]]);
        if (fk === key) s += p12(q, a, b) + p12(q, b, a);
      }
      return s;
    }
    default: return 0;
  }
}

/** 券種の全組番とNPCシェア（取消・除外を含む組番も含む） */
export function allShares(t: BetType, q: Q, f: FieldInfo): Map<string, number> {
  const m = new Map<string, number>();
  const nums = f.nums;
  const add = (k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);
  if (t === 'win') for (const i of nums) add(String(i), q[i]);
  else if (t === 'plc') { const pc = placeCount(nums.length - f.out.length) || 3; for (const i of nums) add(String(i), pTop(q, nums, i, pc) / pc); }
  else if (t === 'exa' || t === 'qui' || t === 'wak') {
    for (const a of nums) for (const b of nums) {
      if (a === b) continue;
      const v = p12(q, a, b);
      if (t === 'exa') add(`${a}-${b}`, v);
      else if (t === 'qui') add(keyOf('qui', [a, b]), v);
      else add(keyOf('wak', [f.frame[a], f.frame[b]]), v);
    }
  } else {
    for (const a of nums) for (const b of nums) {
      if (a === b) continue;
      const ab = p12(q, a, b);
      const rest = Math.max(1e-12, 1 - q[a] - q[b]);
      for (const c of nums) {
        if (c === a || c === b) continue;
        const v = (ab * q[c]) / rest;
        if (t === 'tri') add(`${a}-${b}-${c}`, v);
        else if (t === 'trio') add(keyOf('trio', [a, b, c]), v);
        else if (t === 'wid') { add(keyOf('wid', [a, b]), v / 3); add(keyOf('wid', [a, c]), v / 3); add(keyOf('wid', [b, c]), v / 3); }
      }
    }
  }
  return m;
}

/** NPCの券種別の総票数（単勝票の合計から換算） */
export const npcTotal = (t: BetType, winTotal: number) => (t === 'w5' ? 0 : (winTotal * SALES_SHARE[t]) / SALES_SHARE.win);

/** 参考オッズ（倍）：払戻見込み／100円。0.1倍単位で切り捨て、最低1.0倍 */
export function oddsFrom(pool: number, votes: number, t: BetType): number {
  if (!(votes > 0)) return 0;
  const o = (pool * (1 - TAKEOUT[t])) / votes;
  return Math.max(1, Math.floor(o * 10 + 1e-7) / 10);
}

/** NPCシェアが th を超える（取消馬を含まない）組番の数。人気順の計算用（文字列や Map を作らずに数える） */
export function countAbove(t: BetType, q: Q, f: FieldInfo, th: number): number {
  const nums = f.nums.filter((n) => !f.out.includes(n));
  let c = 0;
  const eps = 1e-12;
  if (t === 'win') { for (const a of nums) if (q[a] > th + eps) c++; return c; }
  if (t === 'plc') { const pc = placeCount(nums.length) || 3; for (const a of nums) if (pTop(q, f.nums, a, pc) / pc > th + eps) c++; return c; }
  if (t === 'wak') { for (const [k, v] of allShares('wak', q, f)) { const [x, y] = parseKey(k); const ok = x === y ? nums.filter((n) => f.frame[n] === x).length >= 2 : nums.some((n) => f.frame[n] === x) && nums.some((n) => f.frame[n] === y); if (ok && v > th + eps) c++; } return c; }
  for (let i = 0; i < nums.length; i++) for (let j = 0; j < nums.length; j++) {
    if (i === j) continue;
    const a = nums[i], b = nums[j];
    if (t === 'exa') { if (p12(q, a, b) > th + eps) c++; continue; }
    if (t === 'qui') { if (i < j && p12(q, a, b) + p12(q, b, a) > th + eps) c++; continue; }
    if (t === 'wid') {
      if (i > j) continue;
      let s = 0;
      for (const k of f.nums) if (k !== a && k !== b) s += p123(q, a, b, k) + p123(q, b, a, k) + p123(q, a, k, b) + p123(q, b, k, a) + p123(q, k, a, b) + p123(q, k, b, a);
      if (s / 3 > th + eps) c++;
      continue;
    }
    for (let k2 = 0; k2 < nums.length; k2++) {
      if (k2 === i || k2 === j) continue;
      const d = nums[k2];
      if (t === 'tri') { if (p123(q, a, b, d) > th + eps) c++; }
      else if (t === 'trio' && i < j && j < k2) { if (p123(q, a, b, d) + p123(q, a, d, b) + p123(q, b, a, d) + p123(q, b, d, a) + p123(q, d, a, b) + p123(q, d, b, a) > th + eps) c++; }
    }
  }
  return c;
}
