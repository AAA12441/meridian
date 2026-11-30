import { expect, test } from 'vitest';
import { evaluate, freshDeck, hint, hiloChance, hiloMult, payOf } from '../src/casino/poker';
import { SeededRng } from '../src/engine/rng';
import type { Card } from '../src/casino/cards';

const h = (s: string): Card[] => s.split(' ').map((x) => {
  const r = ({ A: 1, T: 10, J: 11, Q: 12, K: 13 } as Record<string, number>)[x[0]] ?? Number(x[0]);
  return { r, s: 'shdc'.indexOf(x[1]) };
});

test('ビデオポーカー：役判定', () => {
  expect(evaluate(h('As Ks Qs Js Ts'))).toBe('royal');
  expect(evaluate(h('9h 8h 7h 6h 5h'))).toBe('sflush');
  expect(evaluate(h('9h 9s 9d 9c 5h'))).toBe('four');
  expect(evaluate(h('9h 9s 9d 5c 5h'))).toBe('full');
  expect(evaluate(h('2h 8h 7h 6h Jh'))).toBe('flush');
  expect(evaluate(h('Ah 2s 3d 4c 5h'))).toBe('straight');
  expect(evaluate(h('Ah Ks Qd Jc Th'))).toBe('straight');
  expect(evaluate(h('Qh Ks Ad 2c 3h'))).toBe('none'); // 回り込みはストレートではない
  expect(evaluate(h('9h 9s 9d 2c 5h'))).toBe('three');
  expect(evaluate(h('9h 9s 2d 2c 5h'))).toBe('twopair');
  expect(evaluate(h('Jh Js 2d 3c 5h'))).toBe('jacks');
  expect(evaluate(h('Th Ts 2d 3c 5h'))).toBe('none');
  expect(payOf('royal')).toBe(800);
});

test('ビデオポーカー：ヒント戦略での還元率がおおむね97〜100%', () => {
  const rng = new SeededRng(7);
  let paid = 0; const N = 60000;
  for (let i = 0; i < N; i++) {
    const deck = freshDeck(rng);
    let hand = deck.splice(0, 5);
    const keep = hint(hand);
    hand = hand.map((c, k) => (keep[k] ? c : deck.shift()!));
    paid += payOf(evaluate(hand));
  }
  const rtp = paid / N;
  console.log('VP RTP (hint)', rtp.toFixed(4));
  expect(rtp).toBeGreaterThan(0.95);
  expect(rtp).toBeLessThan(1.01);
});

test('ハイ＆ロー：1回ごとの期待値は97%以下', () => {
  for (let r = 1; r <= 13; r++) for (const hi of [true, false]) {
    const p = hiloChance(r, hi);
    if (p >= 1) continue;
    expect(p * hiloMult(p)).toBeLessThanOrEqual(0.97 + 1e-9);
    expect(p * hiloMult(p)).toBeGreaterThan(0.9);
  }
});
