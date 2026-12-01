import { describe, it, expect } from 'vitest';
import { planSpin, sampleSpin, STEP } from '../src/ui/components/roulette/physics';
import { WHEEL_ORDER } from '../src/casino/roulette';

const TAU = Math.PI * 2;
const wrap = (a: number) => ((a % TAU) + TAU) % TAU;

describe('ルーレットの演出（ボールの軌道）', () => {
  it('どの結果でも最後は抽選結果のポケットに止まる', () => {
    let deflectorHits = 0, fretHits = 0, total = 0;
    for (const fast of [false, true]) {
      for (let seed = 1; seed <= 6; seed++) {
        for (let n = 0; n <= 36; n++) {
          const rotor0 = seed * 0.77 + n * 0.13;
          const p = planSpin(n, rotor0, { seed: seed * 101 + n, fast });
          const s = sampleSpin(p, p.dur + 1);
          const idx = Math.floor(wrap(s.ball - s.rotor) / STEP + 0.5) % 37;
          expect(WHEEL_ORDER[idx]).toBe(n);
          expect(p.pocket).toBe(WHEEL_ORDER.indexOf(n));
          expect(p.rotor[0]).toBeCloseTo(rotor0, 6);
          for (let i = 0; i < p.n; i += 7) {
            expect(Number.isFinite(p.ball[i]) && Number.isFinite(p.rad[i]) && Number.isFinite(p.z[i])).toBe(true);
          }
          expect(p.dur).toBeGreaterThan(fast ? 1 : 3);
          expect(p.dur).toBeLessThan(fast ? 9 : 14);
          if (p.events.some((e) => e.kind === 'deflector')) deflectorHits++;
          fretHits += p.events.filter((e) => e.kind === 'fret').length;
          total++;
        }
      }
    }
    // 演出として：ディフレクターに当たる回もあり、仕切りで跳ねる
    expect(deflectorHits).toBeGreaterThan(0);
    expect(fretHits / total).toBeGreaterThan(1);
    // 記録（参考）
    (globalThis as any).__phys = { deflectorHits, fretPer: fretHits / total, total };
  });

  it('静止時のボールはポケットの中心付近', () => {
    for (let n = 0; n <= 36; n += 5) {
      const p = planSpin(n, 1.2, { seed: n + 3 });
      const s = sampleSpin(p, p.dur);
      const off = wrap(s.ball - s.rotor) / STEP;
      expect(Math.abs(off - Math.round(off))).toBeLessThan(0.2);
      expect(s.rad).toBeGreaterThan(0.98);
    }
  });
});

import { CryptoRng } from '../src/engine/rng';
import { spin, payoutFor, BET_INFO, type RouletteBet } from '../src/casino/roulette';
import { candidatesAt, hitTest } from '../src/ui/components/roulette/geometry';
import { chipBreakdown, RL_CHIPS } from '../src/ui/components/roulette/Chips';

describe('抽選の分布と実際の払い戻し（暗号論的乱数）', () => {
  it('0〜36がほぼ均等に出る（カイ二乗）・賭け方ごとの実測還元率が理論値付近', () => {
    const r = new CryptoRng();
    const N = 370_000;
    const cnt = new Array(37).fill(0);
    const bets: RouletteBet[] = [
      { kind: 'straight', numbers: [17], amount: 100 }, { kind: 'split', numbers: [0, 2], amount: 100 }, { kind: 'street', numbers: [4, 5, 6], amount: 100 },
      { kind: 'corner', numbers: [1, 2, 4, 5], amount: 100 }, { kind: 'sixline', numbers: [1, 2, 3, 4, 5, 6], amount: 100 }, { kind: 'red', numbers: [], amount: 100 },
    ];
    // outsideNumbers 由来の正しい数字で埋める
    bets[5].numbers = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];
    const pay = new Array(bets.length).fill(0);
    for (let i = 0; i < N; i++) {
      const n = spin(r);
      cnt[n]++;
      bets.forEach((b, j) => { pay[j] += payoutFor([b], n); });
    }
    const e = N / 37;
    const chi = cnt.reduce((a, c) => a + ((c - e) ** 2) / e, 0);
    expect(chi).toBeLessThan(80); // 自由度36、p≈1e-5 の水準
    bets.forEach((b, j) => {
      const rtp = pay[j] / (N * b.amount);
      const sd = Math.sqrt(BET_INFO[b.kind].odds + 1) / Math.sqrt(N); // おおよその標準誤差
      expect(Math.abs(rtp - 36 / 37)).toBeLessThan(6 * sd + 0.002);
    });
  });
});

describe('テーブルの候補とチップの表示', () => {
  it('タップ候補の先頭は実際にタップした対象', () => {
    for (let x = 60; x < 780; x += 17) for (let y = 3; y < 300; y += 13) {
      const s = hitTest(x, y);
      const c = candidatesAt(x, y);
      if (!s) continue;
      expect(c[0]).toEqual(s);
      expect(new Set(c.map((q) => q.kind + q.numbers.join())).size).toBe(c.length);
    }
  });
  it('チップの山は金額を超えない・大きい額から', () => {
    for (const a of [100, 600, 1500, 2300, 1e6 + 5100, 12_345_600]) {
      const parts = chipBreakdown(a, 99);
      expect(parts.reduce((x, y) => x + y, 0)).toBe(a);
      for (let i = 1; i < parts.length; i++) expect(parts[i]).toBeLessThanOrEqual(parts[i - 1]);
      for (const p of parts) expect(RL_CHIPS).toContain(p);
    }
  });
});
