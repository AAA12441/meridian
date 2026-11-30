// ビデオポーカー（ジャックス・オア・ベター 9/6）と ハイ＆ロー
import { randInt, type Rng } from '../engine/rng';
import type { Card } from './cards';

export type HandRank = 'royal' | 'sflush' | 'four' | 'full' | 'flush' | 'straight' | 'three' | 'twopair' | 'jacks' | 'none';

/** 配当表（賭け金に対する払い戻し倍率。9/6 フルペイ） */
export const VP_PAY: { id: HandRank; name: string; pay: number }[] = [
  { id: 'royal', name: 'ロイヤルストレートフラッシュ', pay: 800 },
  { id: 'sflush', name: 'ストレートフラッシュ', pay: 50 },
  { id: 'four', name: 'フォーカード', pay: 25 },
  { id: 'full', name: 'フルハウス', pay: 9 },
  { id: 'flush', name: 'フラッシュ', pay: 6 },
  { id: 'straight', name: 'ストレート', pay: 4 },
  { id: 'three', name: 'スリーカード', pay: 3 },
  { id: 'twopair', name: 'ツーペア', pay: 2 },
  { id: 'jacks', name: 'ジャックス・オア・ベター', pay: 1 },
];
export const VP_RTP = 0.9954;
export const payOf = (r: HandRank) => VP_PAY.find((p) => p.id === r)?.pay ?? 0;
export const nameOf = (r: HandRank) => VP_PAY.find((p) => p.id === r)?.name ?? '役なし';

export function freshDeck(rng: Rng): Card[] {
  const d: Card[] = [];
  for (let s = 0; s < 4; s++) for (let r = 1; r <= 13; r++) d.push({ r, s });
  for (let i = d.length - 1; i > 0; i--) { const j = randInt(rng, i + 1); [d[i], d[j]] = [d[j], d[i]]; }
  return d;
}

export function evaluate(hand: Card[]): HandRank {
  const ranks = hand.map((c) => c.r).sort((a, b) => a - b);
  const flush = hand.every((c) => c.s === hand[0].s);
  const counts = new Map<number, number>();
  for (const r of ranks) counts.set(r, (counts.get(r) ?? 0) + 1);
  const groups = [...counts.values()].sort((a, b) => b - a);
  const uniq = counts.size === 5;
  const wheel = uniq && ranks.join() === '1,2,3,4,5';
  const broadway = uniq && ranks.join() === '1,10,11,12,13';
  const straight = uniq && (ranks[4] - ranks[0] === 4 || broadway || wheel);
  if (flush && broadway) return 'royal';
  if (flush && straight) return 'sflush';
  if (groups[0] === 4) return 'four';
  if (groups[0] === 3 && groups[1] === 2) return 'full';
  if (flush) return 'flush';
  if (straight) return 'straight';
  if (groups[0] === 3) return 'three';
  if (groups[0] === 2 && groups[1] === 2) return 'twopair';
  if (groups[0] === 2) {
    const pair = [...counts.entries()].find(([, n]) => n === 2)![0];
    if (pair === 1 || pair >= 11) return 'jacks';
  }
  return 'none';
}

/** 簡易戦略ヒント：残すべきカード（完全な最適戦略ではなく、主要な定石） */
export function hint(hand: Card[]): boolean[] {
  const rank = evaluate(hand);
  if (['royal', 'sflush', 'four', 'full', 'flush', 'straight'].includes(rank)) return hand.map(() => true);
  const counts = new Map<number, number>();
  for (const c of hand) counts.set(c.r, (counts.get(c.r) ?? 0) + 1);
  const high = (r: number) => r === 1 || r >= 11;
  // 4枚ロイヤル
  for (let s = 0; s < 4; s++) {
    const royal = hand.map((c) => c.s === s && (c.r === 1 || c.r >= 10));
    if (royal.filter(Boolean).length >= 4) return royal;
  }
  if (rank === 'three' || rank === 'twopair' || rank === 'jacks') return hand.map((c) => (counts.get(c.r) ?? 0) >= 2);
  // 4枚フラッシュ
  for (let s = 0; s < 4; s++) { const f = hand.map((c) => c.s === s); if (f.filter(Boolean).length === 4) return f; }
  // 3枚ロイヤル
  for (let s = 0; s < 4; s++) {
    const royal = hand.map((c) => c.s === s && (c.r === 1 || c.r >= 10));
    if (royal.filter(Boolean).length === 3) return royal;
  }
  // 低いペア
  if ([...counts.values()].includes(2)) return hand.map((c) => counts.get(c.r) === 2);
  // 4枚ストレート（両端）
  const vals = [...new Set(hand.map((c) => c.r))].sort((a, b) => a - b);
  for (let lo = 1; lo <= 10; lo++) {
    const want = [lo, lo + 1, lo + 2, lo + 3].map((x) => (x === 14 ? 1 : x));
    if (want.every((w) => vals.includes(w))) { const used = new Set<number>(); return hand.map((c) => (want.includes(c.r) && !used.has(c.r) ? (used.add(c.r), true) : false)); }
  }
  // 絵札（最大2枚）
  const hs = hand.map((c, i) => ({ c, i })).filter(({ c }) => high(c.r)).slice(0, 2).map(({ i }) => i);
  return hand.map((_, i) => hs.includes(i));
}

// ===== ハイ＆ロー =====
export const HILO_EDGE = 0.03;
/** 次のカード（無限デッキ・A=1〜K=13）が今のカード以上／以下になる確率 */
export function hiloChance(r: number, hi: boolean): number {
  return hi ? (14 - r) / 13 : r / 13;
}
export const hiloMult = (p: number) => Math.floor(((1 - HILO_EDGE) / p) * 100) / 100;
export const drawCard = (rng: Rng): Card => ({ r: 1 + randInt(rng, 13), s: randInt(rng, 4) });
