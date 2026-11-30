import { describe, expect, test } from 'vitest';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { deserialize, serialize } from '../src/engine/save';
import {
  LOTTERIES, LOTTERY_MAP, SCHEDULED, closeTick, drawTick, drawDay, firstDrawFrom, saleAt, tierCount, unitSize,
} from '../src/engine/lottery/games';
import { NUMS, drawWinning, matchTickets, tierOf, tierOrder } from '../src/engine/lottery/draw';
import { comb, drawReturn, lotoTier, lotoTierProbs, numbersProb, perms, scratchReturn, theoreticalReturn, lotoExpected } from '../src/engine/lottery/math';
import { drawLotoNumbers, numWinKind, settleLoto, settleNumbers, NUM_NPC } from '../src/engine/lottery/pari';
import { SCRATCH_SET, SCRATCH_TIERS, drawScratchTier, judgeLayout, scratchLayout } from '../src/engine/lottery/scratch';

const mk = (seed = 3, cash = 1e9) => { const g = new Game(newState('normal', seed), new SeededRng(seed * 7 + 1)); g.guardMs = 0; g.s.cash = cash; return g; };
const stepDays = (g: Game, days: number) => { for (let i = 0; i < days * 8; i++) g.step(); };
/** 指定のくじが販売中になるまで進める */
function untilOnSale(g: Game, id: keyof typeof LOTTERY_MAP) {
  for (let i = 0; i < 240 * 8 && !g.lottery.sale(id).onSale; i++) g.step();
  expect(g.lottery.sale(id).onSale).toBe(true);
}

describe('理論還元率（期待値）', () => {
  test('組＋番号くじ・スクラッチは45〜50%、ロト・ナンバーズは払戻率45%', () => {
    for (const d of LOTTERIES) {
      const r = theoreticalReturn(d.id);
      console.log(`${d.name}（${d.type}）理論還元率 ${(r * 100).toFixed(2)}%`);
      if (d.kind === 'draw' || d.kind === 'scratch') { expect(r).toBeGreaterThanOrEqual(0.45); expect(r).toBeLessThanOrEqual(0.5); }
      else expect(r).toBeCloseTo(0.45, 10);
    }
  });
  test('最高賞金は仕様の参考値どおり', () => {
    const top = (id: keyof typeof LOTTERY_MAP) => { const t = LOTTERY_MAP[id].tiers!; return t[0].prize + 2 * t[1].prize; };
    expect(top('mini')).toBe(1e6); expect(top('normal')).toBe(1e8); expect(top('jumbo')).toBe(7e8);
    expect(top('super')).toBe(1e9); expect(top('millionaire')).toBe(3e9); expect(top('mega')).toBe(1e10);
    expect(SCRATCH_TIERS[0].prize).toBe(5e6);
    expect([LOTTERY_MAP.mini.price, LOTTERY_MAP.normal.price, LOTTERY_MAP.jumbo.price, LOTTERY_MAP.super.price, LOTTERY_MAP.millionaire.price, LOTTERY_MAP.mega.price, LOTTERY_MAP.scratch.price, LOTTERY_MAP.n3.price, LOTTERY_MAP.n4.price, LOTTERY_MAP.loto6.price, LOTTERY_MAP.loto7.price])
      .toEqual([100, 300, 300, 500, 1000, 1000, 200, 200, 200, 200, 300]);
  });
  test('ミニ：1ユニット100万枚を全数照合すると、各等級の本数が賞品表と一致し、払戻総額＝理論値', () => {
    const d = LOTTERY_MAP.mini;
    for (let k = 0; k < 5; k++) {
      const w = drawWinning(d, new SeededRng(100 + k));
      const blocks: number[] = [];
      for (let g = 1; g <= d.groups!; g++) blocks.push(g, 0, NUMS);
      const m = matchTickets(d, w, blocks, []);
      d.tiers!.forEach((t, i) => expect(m.counts[i]).toBe(tierCount(d, t)));
      const paid = m.counts.reduce((a, c, i) => a + c * d.tiers![i].prize, 0);
      expect(paid / (unitSize(d) * d.price)).toBeCloseTo(drawReturn(d), 12);
    }
  });
  test('ジャンボ（1000万枚）も範囲計算で全数照合でき、本数が一致する', () => {
    for (const id of ['normal', 'jumbo', 'super', 'millionaire', 'mega'] as const) {
      const d = LOTTERY_MAP[id];
      const w = drawWinning(d, new SeededRng(7));
      const blocks: number[] = [];
      for (let g = 1; g <= d.groups!; g++) blocks.push(g, 0, NUMS);
      const t0 = performance.now();
      const m = matchTickets(d, w, blocks, []);
      expect(performance.now() - t0).toBeLessThan(1000);
      d.tiers!.forEach((t, i) => expect(m.counts[i]).toBe(tierCount(d, t)));
    }
  });
  test('スクラッチ：大量シミュレーションの還元率が理論値に近い', () => {
    const r = new SeededRng(11);
    const N = 2_000_000;
    let pay = 0;
    const cnt = new Array(SCRATCH_TIERS.length).fill(0);
    for (let i = 0; i < N; i++) { const t = drawScratchTier(r); if (t >= 0) { pay += SCRATCH_TIERS[t].prize; cnt[t]++; } }
    // 高額等級の分散が大きいので、5等以下（低額）の頻度と、高額を除いた還元率で比較
    for (const t of [4, 5, 6]) { const p = SCRATCH_TIERS[t].count / SCRATCH_SET; expect(Math.abs(cnt[t] - N * p)).toBeLessThan(5 * Math.sqrt(N * p)); }
    const low = cnt.slice(3).reduce((a, c, i) => a + c * SCRATCH_TIERS[i + 3].prize, 0) / (N * 200);
    const lowTheory = SCRATCH_TIERS.slice(3).reduce((a, t) => a + t.count * t.prize, 0) / SCRATCH_SET / 200;
    expect(Math.abs(low - lowTheory)).toBeLessThan(0.01);
    expect(scratchReturn()).toBeCloseTo(0.4725, 6);
    expect(pay).toBeGreaterThan(0);
  });
});

describe('当選条件・重複当選', () => {
  test('どの券も2つ以上の等級の条件を同時に満たさない（上位等級の番号の前後も確認）', () => {
    for (const d of LOTTERIES.filter((x) => x.kind === 'draw')) {
      for (let k = 0; k < 30; k++) {
        const w = drawWinning(d, new SeededRng(1000 + k));
        const tiers = d.tiers!;
        const g1 = Math.floor(w[0][0] / NUMS), i1 = w[0][0] % NUMS;
        // 条件を満たす等級をすべて数える
        const conds = (g: number, i: number) => tiers.filter((t, ti) => {
          switch (t.kind) {
            case 'exact': return w[ti].includes(g * NUMS + i);
            case 'adj': return g === g1 && (i === (i1 + 1) % NUMS || i === (i1 + NUMS - 1) % NUMS);
            case 'diffgroup': return g !== g1 && i === i1;
            case 'groupDigit': return w[ti].includes((g % 10) * NUMS + i);
            case 'number': return w[ti].includes(i);
            case 'suffix': return w[ti].includes(i % 10 ** t.digits!);
          }
        }).length;
        const nums = new Set<number>([i1, (i1 + 1) % NUMS, (i1 + NUMS - 1) % NUMS]);
        tiers.forEach((t, ti) => { if (t.kind !== 'suffix' && t.kind !== 'adj' && t.kind !== 'diffgroup') for (const c of w[ti]) nums.add(c % NUMS); });
        for (const i of nums) for (const g of [g1, 1 + (g1 % d.groups!), 10, d.groups!]) expect(conds(g, i)).toBeLessThanOrEqual(1);
        for (let x = 0; x < 2000; x++) { const i = (x * 7919) % NUMS; expect(conds(1 + (x % d.groups!), i)).toBeLessThanOrEqual(1); }
      }
    }
  });
  test('条件が重なった場合は最も高い等級1つだけ（人工的に重ねた当選番号で確認）', () => {
    const d = LOTTERY_MAP.normal;
    // 1等 05組 123457番、7等 下1桁 7 を人工的に重ねる
    const w = d.tiers!.map(() => [] as number[]);
    w[0] = [5 * NUMS + 23457];
    w[3] = [6 * NUMS + 11111, 7 * NUMS + 22222];
    w[4] = [33333]; w[5] = [4444]; w[6] = [555]; w[7] = [66]; w[8] = [7];
    expect(tierOf(d, w, 5, 23457)).toBe(0);          // 1等（7等の条件も満たすが1等のみ）
    expect(tierOf(d, w, 6, 23457)).toBe(2);          // 組違い賞
    expect(tierOf(d, w, 5, 23458)).toBe(1);          // 前後賞
    expect(tierOf(d, w, 9, 10007)).toBe(8);          // 7等
    expect(tierOf(d, w, 9, 10008)).toBe(-1);
    // ブロック照合でも二重に数えない
    const m = matchTickets(d, w, [5, 23450, 10], []);
    expect(m.counts[0]).toBe(1); expect(m.counts[1]).toBe(2); expect(m.counts[8]).toBe(0); // 23457 は1等なので7等に数えない
    expect(m.counts.reduce((a, b) => a + b, 0)).toBe(3);
  });
  test('連番ブロックの範囲計算とバラの1枚ずつ判定が一致する', () => {
    for (const d of LOTTERIES.filter((x) => x.kind === 'draw')) {
      const r = new SeededRng(55);
      for (let k = 0; k < 10; k++) {
        const w = drawWinning(d, r);
        const g1 = Math.floor(w[0][0] / NUMS), i1 = w[0][0] % NUMS;
        const blocks = [g1, Math.max(0, i1 - 500), 1000, 1 + Math.floor(r.next() * d.groups!), Math.floor(r.next() * 90000), 3000];
        const bara: number[] = [];
        for (let b = 0; b < blocks.length; b += 3) for (let i = blocks[b + 1]; i < blocks[b + 1] + blocks[b + 2]; i++) bara.push(blocks[b] * NUMS + i);
        const a = matchTickets(d, w, blocks, []), c = matchTickets(d, w, [], bara);
        expect(a.counts).toEqual(c.counts);
        expect(a.counts[0]).toBe(1);
      }
    }
  });
  test('ロト6・ロト7の等級条件', () => {
    const L6 = LOTTERY_MAP.loto6.loto!, L7 = LOTTERY_MAP.loto7.loto!;
    const main6 = [1, 2, 3, 4, 5, 6], b6 = [7];
    expect(lotoTier(L6, [1, 2, 3, 4, 5, 6], main6, b6)).toBe(0);
    expect(lotoTier(L6, [1, 2, 3, 4, 5, 7], main6, b6)).toBe(1);
    expect(lotoTier(L6, [1, 2, 3, 4, 5, 8], main6, b6)).toBe(2);
    expect(lotoTier(L6, [1, 2, 3, 4, 7, 8], main6, b6)).toBe(3); // 4個一致（ボーナスは関係なし）
    expect(lotoTier(L6, [1, 2, 3, 7, 8, 9], main6, b6)).toBe(4);
    expect(lotoTier(L6, [1, 2, 7, 8, 9, 10], main6, b6)).toBe(-1);
    const main7 = [1, 2, 3, 4, 5, 6, 7], b7 = [8, 9];
    expect(lotoTier(L7, main7, main7, b7)).toBe(0);
    expect(lotoTier(L7, [1, 2, 3, 4, 5, 6, 9], main7, b7)).toBe(1);
    expect(lotoTier(L7, [1, 2, 3, 4, 5, 6, 10], main7, b7)).toBe(2);
    expect(lotoTier(L7, [1, 2, 3, 4, 5, 10, 11], main7, b7)).toBe(3);
    expect(lotoTier(L7, [1, 2, 3, 4, 10, 11, 12], main7, b7)).toBe(4);
    expect(lotoTier(L7, [1, 2, 3, 8, 10, 11, 12], main7, b7)).toBe(5); // 3個＋ボーナス1個
    expect(lotoTier(L7, [1, 2, 3, 10, 11, 12, 13], main7, b7)).toBe(-1); // 3個のみはずれ
  });
  test('ナンバーズの申込方法', () => {
    expect(numWinKind(3, { d: [1, 2, 3], t: 'S', q: 1 }, [1, 2, 3])).toBe('S');
    expect(numWinKind(3, { d: [3, 2, 1], t: 'S', q: 1 }, [1, 2, 3])).toBe(null);
    expect(numWinKind(3, { d: [3, 2, 1], t: 'B', q: 1 }, [1, 2, 3])).toBe('B');
    expect(numWinKind(3, { d: [1, 2, 3], t: 'SET', q: 1 }, [1, 2, 3])).toBe('SETS');
    expect(numWinKind(3, { d: [2, 1, 3], t: 'SET', q: 1 }, [1, 2, 3])).toBe('SETB');
    expect(numWinKind(3, { d: [9, 2, 3], t: 'M', q: 1 }, [1, 2, 3])).toBe('M');
    expect(numWinKind(4, { d: [4, 3, 2, 1], t: 'B', q: 1 }, [1, 2, 3, 4])).toBe('B');
    expect(perms([1, 2, 3])).toBe(6); expect(perms([1, 1, 3])).toBe(3); expect(perms([1, 2, 3, 4])).toBe(24); expect(perms([1, 1, 2, 2])).toBe(6); expect(perms([1, 1, 1, 2])).toBe(4);
  });
});

describe('確率（大量シミュレーションと理論値の比較）', () => {
  test('ロト6・ロト7の等級別当選確率（組合せで厳密に計算）と抽選の一致', () => {
    expect(comb(43, 6)).toBe(6096454); expect(comb(37, 7)).toBe(10295472);
    const p6 = lotoTierProbs(LOTTERY_MAP.loto6.loto!);
    expect(p6[0]).toBeCloseTo(1 / 6096454, 15); expect(p6[1]).toBeCloseTo(6 / 6096454, 15);
    expect(p6[2]).toBeCloseTo(216 / 6096454, 15); expect(p6[3]).toBeCloseTo(9990 / 6096454, 15); expect(p6[4]).toBeCloseTo(155400 / 6096454, 15);
    for (const id of ['loto6', 'loto7'] as const) {
      const d = LOTTERY_MAP[id], L = d.loto!;
      const probs = lotoTierProbs(L);
      const r = new SeededRng(id === 'loto6' ? 3 : 4);
      const line = Array.from({ length: L.pick }, (_, i) => i * 3 + 2);
      const N = 400_000;
      const cnt = new Array(L.tiers.length).fill(0);
      for (let k = 0; k < N; k++) { const x = drawLotoNumbers(d, r); const t = lotoTier(L, line, x.main, x.bonus); if (t >= 0) cnt[t]++; }
      L.tiers.forEach((_, i) => { if (N * probs[i] > 20) expect(Math.abs(cnt[i] - N * probs[i])).toBeLessThan(5 * Math.sqrt(N * probs[i])); });
    }
  });
  test('ナンバーズのストレート・ボックス・ミニの確率', () => {
    const r = new SeededRng(9);
    const N = 1_000_000;
    let s = 0, b = 0, m = 0, b4 = 0;
    for (let k = 0; k < N; k++) {
      const d3 = [0, 0, 0].map(() => Math.floor(r.next() * 10));
      if (numWinKind(3, { d: [1, 2, 3], t: 'S', q: 1 }, d3)) s++;
      if (numWinKind(3, { d: [1, 2, 3], t: 'B', q: 1 }, d3)) b++;
      if (numWinKind(3, { d: [1, 2, 3], t: 'M', q: 1 }, d3)) m++;
      const d4 = [0, 0, 0, 0].map(() => Math.floor(r.next() * 10));
      if (numWinKind(4, { d: [1, 1, 2, 3], t: 'B', q: 1 }, d4)) b4++;
    }
    const chk = (c: number, p: number) => expect(Math.abs(c - N * p)).toBeLessThan(5 * Math.sqrt(N * p));
    chk(s, numbersProb(3, 'S', [1, 2, 3]).straight);
    chk(b, numbersProb(3, 'B', [1, 2, 3]).box);
    chk(m, 0.01);
    chk(b4, numbersProb(4, 'B', [1, 1, 2, 3]).box);
    expect(numbersProb(4, 'B', [1, 1, 2, 3]).box).toBeCloseTo(12 / 10000, 12);
  });
  test('ナンバーズ：長期の払戻総額は売上の約45%（キャリーオーバーを含めて）', () => {
    const world = new SeededRng(21), luck = new SeededRng(22);
    for (const n of [3, 4] as const) {
      const d = LOTTERY_MAP[n === 3 ? 'n3' : 'n4'];
      let carry = { S: 0, B: 0, M: 0 };
      let sales = 0, paid = 0;
      for (let k = 0; k < 3000; k++) {
        const digits = Array.from({ length: n }, () => Math.floor(luck.next() * 10));
        const res = settleNumbers(n, d, digits, NUM_NPC[n], [], carry, world);
        sales += res.sales;
        paid += res.winners.S * res.pay.S + res.winners.B * res.pay.B + res.winners.SETS * res.pay.SETS + res.winners.SETB * res.pay.SETB + res.winners.M * res.pay.M;
        carry = res.carryOut;
      }
      const left = carry.S + carry.B + carry.M;
      expect((paid + left) / sales).toBeGreaterThan(0.449);
      expect((paid + left) / sales).toBeLessThan(0.451);
    }
  });
});

describe('キャリーオーバー', () => {
  test('1等該当なしなら1等の配分が次回へ繰り越され、次回の1等賞金に加算される（上限あり）', () => {
    const d = LOTTERY_MAP.loto6, L = d.loto!;
    const nums = { main: [1, 2, 3, 4, 5, 6], order: [1, 2, 3, 4, 5, 6], bonus: [7] };
    const zero = { next: () => 1e-6 }; // 1等（λ≈0.33）のNPC当選は0口になる乱数
    const r1 = settleLoto(d, nums, 2_000_000, 0, [0, 0, 0, 0, 0], 0, zero);
    expect(r1.winners[0]).toBe(0);
    expect(r1.prize[0]).toBe(0);
    const payable = Math.floor(2_000_000 * 200 * 0.45);
    const paid1 = r1.prize.reduce((a, p, i) => a + p * r1.winners[i], 0);
    expect(r1.carryOut).toBe(payable - paid1);
    expect(r1.carryOut).toBeGreaterThanOrEqual(Math.floor((payable - r1.winners[4] * 1000) * L.alloc[0]));
    // 次回：自分だけが1等
    const r2 = settleLoto(d, nums, 2_000_000, 1, [1, 0, 0, 0, 0], r1.carryOut, zero);
    expect(r2.carryIn).toBe(r1.carryOut);
    const pool = Math.floor((Math.floor(2_000_001 * 200 * 0.45) - r2.winners[4] * 1000) * L.alloc[0]) + r1.carryOut;
    expect(r2.prize[0]).toBe(Math.min(L.capCarry, Math.floor(pool / 100) * 100));
    expect(r2.prize[0]).toBeLessThanOrEqual(L.capCarry);
    // 支払い＋繰り越し＝払戻原資＋繰越金
    const paid = r2.prize.reduce((a, p, i) => a + p * r2.winners[i], 0);
    expect(paid + r2.carryOut).toBe(Math.floor(2_000_001 * 200 * 0.45) + r1.carryOut);
  });
  test('ゲーム内の抽選でキャリーオーバーが state に保存され、期待値計算に反映される', () => {
    const g = mk(5);
    stepDays(g, 30);
    const h = g.lottery.history('loto6');
    expect(h.length).toBeGreaterThan(5);
    for (let i = 0; i + 1 < h.length; i++) expect(h[i].loto!.carryIn).toBe(h[i + 1].loto!.carryOut);
    expect(g.s.lottery!.carry.loto6).toBe(h[0].loto!.carryOut);
    expect(lotoExpected(LOTTERY_MAP.loto6, undefined, 5e8).ret).toBeGreaterThan(lotoExpected(LOTTERY_MAP.loto6).ret);
  });
});

describe('購入処理', () => {
  test('残高不足・締め切り後・枚数の検証', () => {
    const g = mk(6, 1000);
    untilOnSale(g, 'jumbo');
    let r = g.lottery.buyDraw('jumbo', 'bara', 10);
    expect(r.ok).toBe(false);
    expect(g.s.cash).toBe(1000);
    g.s.cash = 1e7;
    expect(g.lottery.buyDraw('jumbo', 'bara', 15).ok).toBe(false); // 10枚単位
    r = g.lottery.buyDraw('jumbo', 'renban', 30);
    expect(r.ok).toBe(true);
    expect(g.s.cash).toBe(1e7 - 9000);
    expect(g.s.ledger!.some((e) => e.cat === 'lottery' && e.amount === -9000)).toBe(true);
    // 締め切り時刻まで進めると買えない
    const sale = g.lottery.sale('jumbo');
    while (g.s.tick < sale.close) g.step();
    expect(g.lottery.buyDraw('jumbo', 'free', 1).ok).toBe(false);
    // 抽選前は資産に含めない
    expect(g.lottery.assets()).toBe(0);
  });
  test('バラは下1桁0〜9、連番は連続番号、券番号は重複しない', () => {
    const g = mk(7);
    untilOnSale(g, 'normal');
    const a = g.lottery.buyDraw('normal', 'bara', 100); const b = g.lottery.buyDraw('normal', 'renban', 100); const c = g.lottery.buyDraw('normal', 'free', 37);
    expect(a.ok && b.ok && c.ok).toBe(true);
    if (!a.ok || !b.ok || !c.ok) return;
    for (let k = 0; k < 10; k++) expect(a.p.bara!.slice(k * 10, k * 10 + 10).map((x) => x % 10).sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(b.p.blocks![2]).toBe(100);
    expect(b.p.blocks![1] % 10).toBe(0);
    const all = new Set<number>([...a.p.bara!, ...c.p.bara!]);
    for (let i = 0; i < 100; i++) all.add(b.p.blocks![0] * NUMS + b.p.blocks![1] + i);
    expect(all.size).toBe(237);
  });
  test('ロト・ナンバーズの入力検証', () => {
    const g = mk(8);
    untilOnSale(g, 'loto6');
    expect(g.lottery.buyLoto('loto6', [[1, 2, 3, 4, 5, 5]]).ok).toBe(false);
    expect(g.lottery.buyLoto('loto6', [[1, 2, 3, 4, 5, 44]]).ok).toBe(false);
    expect(g.lottery.buyLoto('loto6', [[6, 5, 4, 3, 2, 1], ...g.lottery.quickLoto('loto6', 4)]).ok).toBe(true);
    untilOnSale(g, 'n3');
    expect(g.lottery.buyNumbers('n3', [{ d: [7, 7, 7], t: 'B', q: 1 }]).ok).toBe(false);
    expect(g.lottery.buyNumbers('n4', [{ d: [1, 2, 3, 4], t: 'M', q: 1 }]).ok).toBe(false);
    expect(g.lottery.buyNumbers('n3', [{ d: [1, 2, 3], t: 'SET', q: 2 }, { d: [4, 5, 6], t: 'M', q: 3 }]).ok).toBe(true);
  });
  test('1万枚（連番＋バラ）の照合が高速', () => {
    const g = mk(9, 1e10);
    untilOnSale(g, 'jumbo');
    for (let k = 0; k < 9; k++) expect(g.lottery.buyDraw('jumbo', 'renban', 10000).ok).toBe(true);
    expect(g.lottery.buyDraw('jumbo', 'bara', 10000).ok).toBe(true);
    const sale = g.lottery.sale('jumbo');
    while (g.s.tick < sale.draw - 1) g.step();
    const t0 = performance.now();
    g.step();
    const ms = performance.now() - t0;
    console.log(`ジャンボ10万枚の抽選・照合 ${ms.toFixed(1)}ms`);
    expect(ms).toBeLessThan(500);
    const mine = g.s.lottery!.tickets.filter((p) => p.g === 'jumbo');
    expect(mine.every((p) => p.st !== 'open')).toBe(true);
    // バラ1万枚は10枚1組なので7等（下1桁）がちょうど1000本
    const baraP = mine.find((p) => p.bara)!;
    expect(baraP.wins!.find((w) => w.tier === 8)!.count).toBe(1000);
  });
});

describe('抽選・受取・セーブ', () => {
  test('抽選後の賞金は未受取として保持され、受け取りは1回だけ。資産には確定賞金のみ含む', () => {
    const g = mk(10, 1e9);
    untilOnSale(g, 'mini');
    const r = g.lottery.buyDraw('mini', 'bara', 1000); // 下1桁0〜9なので7等が必ず100本
    expect(r.ok).toBe(true);
    stepDays(g, 2);
    const p = g.s.lottery!.tickets.find((x) => r.ok && x.id === r.p.id)!;
    expect(p.st).toBe('won');
    const expectSum = p.wins!.reduce((a, w) => a + w.count * LOTTERY_MAP.mini.tiers![w.tier].prize, 0);
    expect(p.prize).toBe(expectSum);
    expect(g.lottery.assets()).toBe(p.prize);
    expect(g.lottery.stats().unclaimed).toBe(p.prize);
    // セーブ→ロード
    const json = serialize(g.s);
    const g2 = new Game(deserialize(json), new SeededRng(999));
    const p2 = g2.s.lottery!.tickets.find((x) => x.id === p.id)!;
    expect(p2.prize).toBe(p.prize);
    expect(p2.wins).toEqual(p.wins);
    expect(g2.s.lottery!.draws.mini![0]).toEqual(g.s.lottery!.draws.mini![0]);
    const cash0 = g2.s.cash;
    expect(g2.lottery.claim(p.id)).toBe(p.prize);
    expect(g2.s.cash).toBe(cash0 + p.prize);
    expect(g2.lottery.claim(p.id)).toBe(0);
    expect(g2.lottery.claimAll()).toBe(0);
    expect(g2.s.cash).toBe(cash0 + p.prize);
    // 受取済みでリロードしても再受取できない
    const g3 = new Game(deserialize(serialize(g2.s)), new SeededRng(5));
    expect(g3.lottery.claim(p.id)).toBe(0);
    expect(g3.lottery.assets()).toBe(0);
    const st = g3.lottery.stats();
    expect(st.won).toBe(p.prize);
    expect(st.net).toBe(p.prize - 1000 * 100);
  });
  test('スクラッチ：購入時に確定・配置と結果が一致・開示前は資産に含めない・リロードで変わらない', () => {
    const g = mk(12, 1e8);
    const r = g.lottery.buyScratch(100);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    for (const c of r.cards) expect(judgeLayout(c.cells)).toBe(c.tier);
    expect(g.lottery.assets()).toBe(0);
    const snap = JSON.parse(serialize(g.s)).data.lottery.scratch;
    const g2 = new Game(deserialize(serialize(g.s)), new SeededRng(77));
    expect(g2.s.lottery!.scratch).toEqual(snap);
    let total = 0;
    for (const c of g2.s.lottery!.scratch) { g2.lottery.revealScratch(c.id); g2.lottery.revealScratch(c.id); total += c.prize; }
    expect(g2.lottery.assets()).toBe(total);
    expect(g2.lottery.stats().won).toBe(total);
    expect(g2.lottery.claimAll()).toBe(total);
    expect(g2.lottery.claimAll()).toBe(0);
    // 配置生成は等級どおり
    const rr = new SeededRng(3);
    for (let t = -1; t < SCRATCH_TIERS.length; t++) for (let k = 0; k < 200; k++) expect(judgeLayout(scratchLayout(t, rr))).toBe(t);
  });
  test('旧セーブ（lotteryなし・仮実装v1）からの移行で既存データを消さない', () => {
    const s = newState('normal', 13);
    delete (s as any).lottery;
    s.cash = 123456;
    const g = new Game(s, new SeededRng(1));
    expect(g.s.lottery!.v).toBe(2);
    expect(g.s.cash).toBe(123456);
    const s2 = newState('normal', 14);
    (s2 as any).lottery = { v: 1 };
    const g2 = new Game(s2, new SeededRng(1));
    expect(g2.s.lottery!.tickets).toEqual([]);
    expect(g2.s.lottery!.next.jumbo).toBeGreaterThanOrEqual(0);
    // v2で項目が欠けていても補う
    const s3 = deserialize(serialize(g.s));
    delete (s3.lottery as any).carry; delete (s3.lottery as any).stats;
    const g3 = new Game(s3, new SeededRng(1));
    expect(g3.s.lottery!.carry.n3.S).toBe(0);
    expect(g3.lottery.stats().spent).toBe(0);
  });
  test('倍速（連続ステップ）でも抽選漏れ・二重抽選がない', () => {
    const g = mk(15, 1e10);
    const start = g.s.tick;
    stepDays(g, 250);
    for (const d of SCHEDULED) {
      const h = g.lottery.history(d.id);
      const first = firstDrawFrom(d, start + 1);
      const expected: number[] = [];
      for (let n = first; drawTick(d, n) <= g.s.tick; n++) expected.push(n);
      const got = h.map((x) => x.n).reverse();
      // 保存件数の上限内で連続して一致
      expect(got).toEqual(expected.slice(-got.length));
      expect(new Set(got).size).toBe(got.length);
      expect(g.s.lottery!.next[d.id]).toBe(expected[expected.length - 1] + 1);
      for (const r of h) expect(r.day).toBe(drawDay(d, r.n));
    }
    // ロト6は週2回、ロト7は週1回、ジャンボは季節末
    expect(drawDay(LOTTERY_MAP.loto6, 0) % 7).toBe(0); expect(drawDay(LOTTERY_MAP.loto6, 1) % 7).toBe(3);
    expect(drawDay(LOTTERY_MAP.loto7, 0) % 7).toBe(4);
    expect(drawDay(LOTTERY_MAP.jumbo, 0) % 60).toBe(59);
  });
  test('購入した券は他の画面に関係なく抽選され、すべて精算される', () => {
    const g = mk(16, 1e10);
    const bought: number[] = [];
    for (let day = 0; day < 130; day++) {
      for (const id of ['mini', 'n3', 'n4', 'loto6', 'loto7', 'normal', 'jumbo', 'super', 'millionaire', 'mega'] as const) {
        if (!g.lottery.sale(id).onSale) continue;
        const d = LOTTERY_MAP[id];
        const r = d.kind === 'draw' ? g.lottery.buyDraw(id, 'bara', 10)
          : d.kind === 'loto' ? g.lottery.buyLoto(id, g.lottery.quickLoto(id, 3), 'quick')
            : g.lottery.buyNumbers(id, [{ d: g.lottery.quickDigits(d.digits!), t: 'S', q: 1 }]);
        if (r.ok) bought.push(r.p.id);
      }
      stepDays(g, 1);
    }
    stepDays(g, 140);
    const t = g.s.lottery!.tickets;
    for (const id of bought) { const p = t.find((x) => x.id === id); if (p) expect(p.st).not.toBe('open'); }
    const st = g.lottery.stats();
    expect(st.spent).toBeGreaterThan(0);
    expect(st.net).toBe(st.won - st.spent);
    // 締め切り後の購入はできない（抽選時刻の前後）
    const d = LOTTERY_MAP.loto7;
    const s = saleAt(d, g.s.tick);
    expect(closeTick(d, s.n)).toBeGreaterThan(g.s.tick);
  });
  test('calendar() は抽選日・発売開始日を返し、関連画面のパスを持つ', () => {
    const g = mk(17);
    const ev = g.lottery.calendar(0, 120);
    const jumbo = ev.filter((e) => e.label.includes('ジャンボ') && e.kind === 'lottery');
    expect(jumbo.map((e) => e.day)).toEqual([59, 119]);
    expect(ev.some((e) => e.kind === 'lotterySale' && e.label.includes('ジャンボ'))).toBe(true);
    expect(ev.filter((e) => e.label.includes('メリロト7')).every((e) => e.day % 7 === 4)).toBe(true);
    expect(ev.every((e) => e.route.startsWith('/lottery') && !e.route.includes('-'))).toBe(true);
    expect(g.extCalendar(0, 30).some((e) => e.kind === 'lottery')).toBe(true);
  });
  test('stats() と総資産：未抽選の券は含めず、確定した未受取賞金だけを含める', () => {
    const g = mk(18, 1e8);
    untilOnSale(g, 'mini');
    const before = g.totalAssets();
    const r = g.lottery.buyDraw('mini', 'bara', 100);
    expect(r.ok).toBe(true);
    expect(g.totalAssets()).toBeCloseTo(before - 10000, 0);
    stepDays(g, 2);
    const st = g.lottery.stats();
    expect(st.spent).toBe(10000);
    expect(st.unclaimed).toBe(st.won);
    expect(g.lottery.assets()).toBe(st.unclaimed);
  });
});
