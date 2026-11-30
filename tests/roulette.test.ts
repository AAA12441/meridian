import { describe, expect, test } from 'vitest';
import {
  ANNOUNCED, BET_INFO, INSIDE_BETS, expandAnnounced, expandFinal, expandNeighbors, findBet, isValidBet, outsideBets, payoutFor,
  payoutTable, wheelNeighbors, WHEEL_ORDER, RED, type BetKind, type RouletteBet,
} from '../src/casino/roulette';
import { hitTest, spotPos } from '../src/ui/components/roulette/geometry';

const all: RouletteBet[] = [...INSIDE_BETS, ...outsideBets()].map((b) => ({ kind: b.kind as BetKind, numbers: b.numbers, amount: 1000 }));

describe('ルーレットのベット種類', () => {
  test('有効なインサイドベットの数', () => {
    const count = (k: string) => INSIDE_BETS.filter((b) => b.kind === k).length;
    expect(count('straight')).toBe(37);
    expect(count('split')).toBe(60);
    expect(count('street')).toBe(12);
    expect(count('trio')).toBe(2);
    expect(count('corner')).toBe(22);
    expect(count('firstfour')).toBe(1);
    expect(count('sixline')).toBe(11);
  });

  test('全ベット×全37通りの払い戻しが正しい（純利益＋元本）', () => {
    let checks = 0;
    for (const b of all) {
      for (let n = 0; n <= 36; n++) {
        const expected = b.numbers.includes(n) ? 1000 * (BET_INFO[b.kind].odds + 1) : 0;
        expect(payoutFor([b], n)).toBe(expected);
        checks++;
      }
    }
    expect(checks).toBe(all.length * 37);
  });

  test('すべてのベットの理論RTPは36/37（ハウスエッジ2.70%）', () => {
    for (const b of all) {
      const t = payoutTable([b]);
      const ev = t.reduce((a, x) => a + x, 0) / 37;
      expect(ev / b.amount).toBeCloseTo(36 / 37, 12);
    }
  });

  test('配当倍率：例 スプリット1,000円 → 18,000円', () => {
    expect(payoutFor([{ kind: 'split', numbers: [17, 20], amount: 1000 }], 20)).toBe(18000);
    expect(payoutFor([{ kind: 'sixline', numbers: [1, 2, 3, 4, 5, 6], amount: 1000 }], 6)).toBe(6000);
    expect(payoutFor([{ kind: 'firstfour', numbers: [0, 1, 2, 3], amount: 1000 }], 0)).toBe(9000);
  });

  test('0は外側ベットの対象外', () => {
    for (const b of outsideBets()) expect(b.numbers.includes(0)).toBe(false);
    expect(outsideBets().find((b) => b.kind === 'red')!.numbers.every((n) => RED.has(n))).toBe(true);
  });

  test('重なったベットは合算される', () => {
    const bets: RouletteBet[] = [
      { kind: 'straight', numbers: [17], amount: 100 },
      { kind: 'split', numbers: [17, 20], amount: 200 },
      { kind: 'corner', numbers: [16, 17, 19, 20], amount: 300 },
      { kind: 'black', numbers: outsideBets().find((b) => b.kind === 'black')!.numbers, amount: 400 },
    ];
    expect(payoutFor(bets, 17)).toBe(3600 + 3600 + 2700 + 800);
    expect(payoutFor(bets, 20)).toBe(3600 + 2700 + 800);
    expect(payoutFor(bets, 0)).toBe(0);
  });

  test('無効な組み合わせは拒否', () => {
    expect(isValidBet({ kind: 'split', numbers: [1, 5] })).toBe(false);
    expect(isValidBet({ kind: 'split', numbers: [3, 4] })).toBe(false);
    expect(isValidBet({ kind: 'corner', numbers: [1, 2, 3, 4] })).toBe(false);
    expect(isValidBet({ kind: 'street', numbers: [2, 3, 4] })).toBe(false);
    expect(isValidBet({ kind: 'sixline', numbers: [2, 3, 4, 5, 6, 7] })).toBe(false);
    expect(isValidBet({ kind: 'trio', numbers: [0, 1, 3] })).toBe(false);
    expect(isValidBet({ kind: 'split', numbers: [0, 4] })).toBe(false);
    expect(findBet('corner', [5, 2, 6, 3])).not.toBeNull();
    expect(findBet('split', [34, 35])).not.toBeNull();
    expect(findBet('split', [36, 1])).toBeNull();
  });
});

describe('コールベット（ホイール配列）', () => {
  test('ネイバーはホイール上の隣（テーブル上ではない）', () => {
    expect(wheelNeighbors(0, 2)).toEqual([3, 26, 0, 32, 15]);
    expect(wheelNeighbors(17, 1)).toEqual([25, 17, 34]);
    expect(expandNeighbors(5, 2, 100).map((b) => b.numbers[0])).toEqual([23, 10, 5, 24, 16]);
  });
  test('ヴォワザン・ティア・オルフェラン・ゼロ・ファイナルの枚数と数字', () => {
    const chips = (a: keyof typeof ANNOUNCED) => ANNOUNCED[a].parts.reduce((x, p) => x + p.units, 0);
    expect(chips('voisins')).toBe(9);
    expect(chips('tiers')).toBe(6);
    expect(chips('orphelins')).toBe(5);
    expect(chips('jeuzero')).toBe(4);
    const cover = (a: keyof typeof ANNOUNCED) => new Set(expandAnnounced(a, 1).flatMap((b) => b.numbers));
    expect(cover('voisins').size).toBe(17);
    expect(cover('tiers').size).toBe(12);
    expect(cover('orphelins').size).toBe(8);
    expect(cover('jeuzero').size).toBe(7);
    // 3つで全37数字を重複なく覆う
    const u = new Set([...cover('voisins'), ...cover('tiers'), ...cover('orphelins')]);
    expect(u.size).toBe(37);
    // ティアはホイール上で連続する12数字
    const ti = [...cover('tiers')].map((n) => WHEEL_ORDER.indexOf(n)).sort((a, b) => a - b);
    expect(ti[ti.length - 1] - ti[0]).toBe(11);
    for (const a of ['voisins', 'tiers', 'orphelins', 'jeuzero'] as const) for (const b of expandAnnounced(a, 100)) expect(isValidBet(b)).toBe(true);
    expect(expandFinal(7, 100).map((b) => b.numbers[0])).toEqual([7, 17, 27]);
    expect(expandFinal(0, 100).map((b) => b.numbers[0])).toEqual([0, 10, 20, 30]);
    expect(expandFinal(9, 100).length).toBe(3);
  });
  test('ヴォワザン：0が出ると2枚のトリオが当たる', () => {
    const v = expandAnnounced('voisins', 100);
    expect(payoutFor(v, 0)).toBe(200 * 12);
    expect(payoutFor(v, 26)).toBe(200 * 9);
    expect(payoutFor(v, 1)).toBe(0);
  });
});

describe('テーブル座標のヒットテスト', () => {
  test('全有効ベットの表示位置をヒットテストすると同じベットに戻る', () => {
    for (const b of all) {
      const p = spotPos(b);
      const h = hitTest(p.x, p.y);
      expect(h, `${b.kind} ${b.numbers}`).not.toBeNull();
      expect(h!.kind).toBe(b.kind);
      expect([...h!.numbers].sort((x, y) => x - y)).toEqual([...b.numbers].sort((x, y) => x - y));
    }
  });
});
