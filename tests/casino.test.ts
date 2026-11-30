import { describe, expect, test } from 'vitest';
import { SeededRng } from '../src/engine/rng';
import { spin, WHEEL_ORDER, RED } from '../src/casino/roulette';
import { THEMES, computeRtp, spinSlot, evalLine, PAYLINES, strips, windowAt } from '../src/casino/slots';
import { Shoe, bjDeal, bjHit, bjStand, bjDouble, bjSplit, bjDealerPlay, basicStrategy, canSplit, canDouble, bacPlay, bacPayout, diceRoll, bjValue } from '../src/casino/cards';

describe('ルーレット', () => {
  test('ホイールは0〜36を1回ずつ含み、赤は18個', () => {
    expect([...WHEEL_ORDER].sort((a, b) => a - b)).toEqual(Array.from({ length: 37 }, (_, i) => i));
    expect(RED.size).toBe(18);
  });
  test('出目は一様', () => {
    const r = new SeededRng(1); const cnt = new Array(37).fill(0);
    const N = 370000;
    for (let i = 0; i < N; i++) cnt[spin(r)]++;
    for (const c of cnt) expect(Math.abs(c - N / 37)).toBeLessThan(5 * Math.sqrt(N / 37));
  });
});

describe('スロット', () => {
  test('ライン評価：ワイルド代用・スキャッター非代用', () => {
    const t = THEMES[0];
    expect(evalLine(t, ['A', 'A', 'A', 'K', 'Q']).mult).toBe(t.pays.A[0]);
    expect(evalLine(t, ['W', 'A', 'A', 'A', 'Q']).mult).toBe(t.pays.A[1]);
    expect(evalLine(t, ['W', 'W', 'W', 'W', 'W']).mult).toBe(t.pays.W[2]);
    expect(evalLine(t, ['W', 'W', 'W', 'T', 'Q']).mult).toBe(Math.max(t.pays.W[0], t.pays.T[1]));
    expect(evalLine(t, ['S', 'S', 'S', 'S', 'S']).mult).toBe(0);
    expect(evalLine(t, ['A', 'A', 'S', 'A', 'A']).mult).toBe(0);
  });
  test('抽選結果と配当が一致する（表示グリッドから再計算）', () => {
    const r = new SeededRng(3);
    for (const t of THEMES) for (let i = 0; i < 3000; i++) {
      const res = spinSlot(t, 10, r);
      const st = strips(t);
      res.stops.forEach((s, ri) => expect(res.grid[ri]).toEqual(windowAt(st[ri], s)));
      let sum = 0;
      PAYLINES.forEach((pl) => { sum += evalLine(t, pl.map((row, reel) => res.grid[reel][row])).mult * 10; });
      expect(res.lineWins.reduce((a, w) => a + w.amount, 0)).toBe(sum);
    }
  });
  test('表示RTP（厳密計算）とシミュレーションの期待値が整合する', () => {
    for (const t of THEMES) {
      const rtp = computeRtp(t);
      const r = new SeededRng(100 + t.id.length);
      const N = 400000;
      let bet = 0, ret = 0, free = 0, sq = 0;
      for (let i = 0; i < N; i++) {
        let spinRet = 0;
        const res = spinSlot(t, 1, r);
        bet += res.totalBet; spinRet += res.payout;
        free += res.freeSpinsAwarded;
        while (free > 0) { free--; const fr = spinSlot(t, 1, r, true); spinRet += fr.payout; free += fr.freeSpinsAwarded; }
        ret += spinRet; sq += (spinRet / res.totalBet) ** 2;
      }
      const sim = ret / bet;
      const sd = Math.sqrt(sq / N - sim * sim) / Math.sqrt(N);
      const expected = rtp.total - rtp.jackpot;
      console.log(t.id, 'exact', (expected * 100).toFixed(2), 'sim', (sim * 100).toFixed(2), '±', (sd * 100 * 3).toFixed(2));
      expect(Math.abs(sim - expected)).toBeLessThan(Math.max(4 * sd, 0.005));
      expect(rtp.total).toBeGreaterThan(0.93);
      expect(rtp.total).toBeLessThan(0.99);
    }
  }, 120000);
});

describe('ブラックジャック・バカラ・ダイス', () => {
  test('手札の点数計算', () => {
    expect(bjValue([{ r: 1, s: 0 }, { r: 13, s: 0 }]).total).toBe(21);
    expect(bjValue([{ r: 1, s: 0 }, { r: 1, s: 1 }, { r: 9, s: 0 }]).total).toBe(21);
    expect(bjValue([{ r: 1, s: 0 }, { r: 6, s: 0 }]).soft).toBe(true);
    expect(bjValue([{ r: 10, s: 0 }, { r: 6, s: 0 }, { r: 9, s: 0 }]).total).toBe(25);
  });
  test('基本戦略でのRTPは約99〜100%', () => {
    const r = new SeededRng(5); const shoe = new Shoe(6, r);
    let bet = 0, ret = 0;
    for (let i = 0; i < 200000; i++) {
      const rd = bjDeal(shoe, 1); bet += 1;
      while (rd.phase === 'player') {
        const a = basicStrategy(rd);
        if (a === 'split' && canSplit(rd)) { bet += 1; bjSplit(rd, shoe); }
        else if (a === 'double' && canDouble(rd)) { bet += 1; bjDouble(rd, shoe); }
        else if (a === 'hit') bjHit(rd, shoe); else bjStand(rd);
      }
      bjDealerPlay(rd, shoe);
      ret += rd.results.reduce((x, y) => x + y.payout, 0);
    }
    console.log('blackjack RTP', (ret / bet * 100).toFixed(2));
    expect(ret / bet).toBeGreaterThan(0.975);
    expect(ret / bet).toBeLessThan(1.01);
  });
  test('バカラの理論RTP（バンカー98.9%・プレイヤー98.8%）', () => {
    const r = new SeededRng(9); const shoe = new Shoe(8, r);
    let pb = 0, bb = 0, tb = 0; const N = 300000;
    for (let i = 0; i < N; i++) { const rd = bacPlay(shoe); pb += bacPayout('player', 1, rd); bb += bacPayout('banker', 1, rd); tb += bacPayout('tie', 1, rd); }
    console.log('baccarat', (pb / N * 100).toFixed(2), (bb / N * 100).toFixed(2), (tb / N * 100).toFixed(2));
    expect(Math.abs(pb / N - 0.9876)).toBeLessThan(0.01);
    expect(Math.abs(bb / N - 0.9894)).toBeLessThan(0.01);
  });
  test('ダイスのRTPは約99%', () => {
    const r = new SeededRng(2);
    for (const [t, o] of [[50, true], [10, false], [95, true]] as [number, boolean][]) {
      let ret = 0, sq = 0; const N = 1000000;
      for (let i = 0; i < N; i++) { const x = diceRoll(r, 1000, t, o).payout / 1000; ret += x; sq += x * x; }
      const m = ret / N, se = Math.sqrt(sq / N - m * m) / Math.sqrt(N);
      expect(Math.abs(m - 0.99)).toBeLessThan(4.5 * se + 0.001);
    }
  });
});
