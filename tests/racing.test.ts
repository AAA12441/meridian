import { describe, expect, test } from 'vitest';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { deserialize, serialize } from '../src/engine/save';
import { TAKEOUT, frameOf, type BetType } from '../src/engine/racing/data';
import { expand, expandW5, isRefund, isSold, nCr, nPr, payouts, placeCount, winningKeys, type FieldInfo } from '../src/engine/racing/bets';
import { allShares, type Q } from '../src/engine/racing/odds';
import { commentary, decodeReplay, standings } from '../src/engine/racing/replay';
import type { BetSpec, Race } from '../src/engine/racing';

const field = (n: number, out: number[] = []): FieldInfo => {
  const fr = frameOf(n);
  const nums = Array.from({ length: n }, (_, i) => i + 1);
  return { nums, frame: Object.fromEntries(nums.map((x, i) => [x, fr[i]])), out };
};
const rankOf = (order: number[][]) => { const r: Record<number, number> = {}; let p = 1; for (const g of order) { for (const n of g) r[n] = p; p += g.length; } return r; };
const spec = (t: BetType, m: BetSpec['m'], sel: number[][], extra: Partial<BetSpec> = {}): BetSpec => ({ t, m, sel, ...extra });

function newGame(seed = 1) {
  const g = new Game(newState('normal', seed), new SeededRng(seed + 100));
  g.s.cash = 1e9;
  return g;
}
function openRace(g: Game, minField = 9): Race {
  for (let i = 0; i < 400; i++) {
    const r = g.racing.st.races.filter((x) => x.st === 1 && x.e && x.e.length >= minField && g.racing.ticksToPost(x) > 2).sort((a, b) => a.day * 8 + a.post - b.day * 8 - b.post)[0];
    if (r) return r;
    g.step();
  }
  throw new Error('no open race');
}
function runUntilDone(g: Game, r: Race) { for (let i = 0; i < 200 && r.st !== 3; i++) g.step(); expect(r.st).toBe(3); }

describe('馬券の的中判定', () => {
  const f = field(12);
  const rank = rankOf([[5], [3], [9], [1], [2], [4], [6], [7], [8], [10], [11], [12]]);
  test('全券種の的中組番', () => {
    expect(winningKeys('win', rank, f.frame)).toEqual(['5']);
    expect(winningKeys('plc', rank, f.frame).sort()).toEqual(['3', '5', '9']);
    expect(winningKeys('qui', rank, f.frame)).toEqual(['3-5']);
    expect(winningKeys('exa', rank, f.frame)).toEqual(['5-3']);
    expect(winningKeys('wid', rank, f.frame).sort()).toEqual(['3-5', '3-9', '5-9']);
    expect(winningKeys('trio', rank, f.frame)).toEqual(['3-5-9']);
    expect(winningKeys('tri', rank, f.frame)).toEqual(['5-3-9']);
    // 12頭立て：枠 1,2,3,4 が1頭、5〜8枠が2頭 → 5番=5枠、3番=3枠
    expect(winningKeys('wak', rank, f.frame)).toEqual(['3-5']);
  });
  test('枠連のゾロ目', () => {
    const r2 = rankOf([[9], [10], [1], [2], [3], [4], [5], [6], [7], [8], [11], [12]]);
    expect(f.frame[9]).toBe(f.frame[10]);
    expect(winningKeys('wak', r2, f.frame)).toEqual([`${f.frame[9]}-${f.frame[9]}`]);
  });
  test('出走頭数による複勝・枠連の発売条件', () => {
    expect(placeCount(4)).toBe(0); expect(isSold('plc', 4)).toBe(false);
    expect(placeCount(7)).toBe(2); expect(placeCount(8)).toBe(3);
    expect(isSold('wak', 8)).toBe(false); expect(isSold('wak', 9)).toBe(true);
    const f7 = field(7);
    const r7 = rankOf([[2], [6], [1], [3], [4], [5], [7]]);
    expect(winningKeys('plc', r7, f7.frame).sort()).toEqual(['2', '6']);
    expect(winningKeys('wak', r7, f7.frame)).toEqual([]);
  });
  test('同着：組み合わせがすべて的中になる', () => {
    const r = rankOf([[4, 7], [2], [1], [3], [5], [6], [8], [9], [10]]);
    const fr = field(10).frame;
    expect(winningKeys('win', r, fr).sort()).toEqual(['4', '7']);
    expect(winningKeys('exa', r, fr).sort()).toEqual(['4-7', '7-4']);
    expect(winningKeys('qui', r, fr)).toEqual(['4-7']);
    expect(winningKeys('tri', r, fr).sort()).toEqual(['4-7-2', '7-4-2']);
    const r3 = rankOf([[1], [2], [3, 4], [5], [6], [7], [8], [9], [10]]);
    expect(winningKeys('plc', r3, fr).sort()).toEqual(['1', '2', '3', '4']);
    expect(winningKeys('trio', r3, fr).sort()).toEqual(['1-2-3', '1-2-4']);
    expect(winningKeys('wid', r3, fr).length).toBe(6);
  });
});

describe('購入方式の点数', () => {
  const f = field(18);
  const n = (s: BetSpec) => expand(s, f).keys.length;
  test('ボックス＝組合せ・順列の公式', () => {
    for (const k of [2, 3, 5, 7, 10]) {
      const sel = [Array.from({ length: k }, (_, i) => i + 1)];
      expect(n(spec('qui', 'box', sel))).toBe(nCr(k, 2));
      expect(n(spec('wid', 'box', sel))).toBe(nCr(k, 2));
      expect(n(spec('exa', 'box', sel))).toBe(nPr(k, 2));
      expect(n(spec('trio', 'box', sel))).toBe(nCr(k, 3));
      expect(n(spec('tri', 'box', sel))).toBe(nPr(k, 3));
    }
    expect(n(spec('tri', 'box', [Array.from({ length: 18 }, (_, i) => i + 1)]))).toBe(4896);
  });
  test('流し（軸1頭・2頭・マルチ）', () => {
    const part = [2, 3, 4, 5, 6];
    const p = part.length;
    expect(n(spec('qui', 'nag', [[1], part]))).toBe(p);
    expect(n(spec('exa', 'nag', [[1], part], { pos: [1] }))).toBe(p);
    expect(n(spec('exa', 'nag', [[1], part], { pos: [2] }))).toBe(p);
    expect(n(spec('exa', 'nag', [[1], part], { multi: true }))).toBe(2 * p);
    expect(n(spec('trio', 'nag', [[1], part]))).toBe(nCr(p, 2));
    expect(n(spec('trio', 'nag', [[1, 2], [3, 4, 5, 6]]))).toBe(4);
    expect(n(spec('tri', 'nag', [[1], part], { pos: [1] }))).toBe(p * (p - 1));
    expect(n(spec('tri', 'nag', [[1], part], { multi: true }))).toBe(3 * p * (p - 1));
    expect(n(spec('tri', 'nag', [[1, 2], [3, 4, 5, 6]], { pos: [1, 2] }))).toBe(4);
    expect(n(spec('tri', 'nag', [[1, 2], [3, 4, 5, 6]], { multi: true }))).toBe(6 * 4);
    // 軸3着固定：相手の並びは順列
    const k3 = expand(spec('tri', 'nag', [[7], [1, 2]], { pos: [3] }), f).keys.sort();
    expect(k3).toEqual(['1-2-7', '2-1-7']);
  });
  test('フォーメーション（重複・同じ馬の組は除外）', () => {
    const a = [1, 2], b = [1, 2, 3], c = [2, 3, 4];
    // 三連単：全積から同じ馬を含む並びを除く（総当たりで検証）
    let brute = 0;
    for (const x of a) for (const y of b) for (const z of c) if (x !== y && y !== z && x !== z) brute++;
    const r = expand(spec('tri', 'form', [a, b, c]), f);
    expect(r.keys.length).toBe(brute);
    expect(r.invalid).toBe(a.length * b.length * c.length - brute);
    // 三連複は同じ組を1点にまとめる
    const u = new Set<string>();
    for (const x of a) for (const y of b) for (const z of c) if (new Set([x, y, z]).size === 3) u.add([x, y, z].sort((p, q) => p - q).join('-'));
    const r2 = expand(spec('trio', 'form', [a, b, c]), f);
    expect(r2.keys.length).toBe(u.size);
    expect(r2.dup).toBeGreaterThan(0);
  });
  test('無効・重複の除外', () => {
    const f2 = field(10, [4]);
    const r = expand(spec('qui', 'norm', [[1, 2], [2, 1], [3, 3], [1, 11], [4, 5], [5, 6]]), f2);
    expect(r.keys).toEqual(['1-2', '5-6']);
    expect(r.dup).toBe(1);
    expect(r.invalid).toBe(3);
    // 枠連：1頭しかいない枠のゾロ目は無効
    const f12 = field(12);
    expect(expand(spec('wak', 'norm', [[1, 1], [8, 8], [1, 8]]), f12).keys).toEqual(['8-8', '1-8']);
    expect(expandW5([[1, 2], [3], [4], [5], [6, 7]], [field(10), field(10), field(10), field(10), field(10)]).keys.length).toBe(4);
  });
});

describe('パリミュチュエル方式の払戻', () => {
  test('控除率どおり：払戻総額＝売上×(1−控除率)（10円未満の端数と元返しを除く）', () => {
    const rng = new SeededRng(3);
    for (const t of ['win', 'plc', 'wak', 'qui', 'exa', 'wid', 'trio', 'tri'] as BetType[]) {
      for (let trial = 0; trial < 30; trial++) {
        const N = 9 + Math.floor(rng.next() * 9);
        const f = field(N);
        const raw = f.nums.map(() => Math.exp(rng.next() * 3));
        const s = raw.reduce((a, b) => a + b, 0);
        const q: Q = []; f.nums.forEach((n, i) => (q[n] = raw[i] / s));
        const shares = allShares(t, q, f);
        let tot = 0; for (const v of shares.values()) tot += v;
        expect(tot).toBeCloseTo(1, 6);
        const pool = 1e8;
        const votes = (k: string) => pool * (shares.get(k) ?? 0);
        const order = [...f.nums].sort(() => rng.next() - 0.5).map((x) => [x]);
        const winners = winningKeys(t, rankOf(order), f.frame);
        const ps = payouts(pool, TAKEOUT[t], winners, votes);
        const paid = ps.reduce((a, p) => a + (p.y / 100) * votes(p.k), 0);
        const net = Math.floor(pool * (1 - TAKEOUT[t]));
        const W = winners.reduce((a, k) => a + votes(k), 0);
        const breakage = ps.reduce((a, p) => a + (10 / 100) * votes(p.k), 0);
        const guarantee = ps.filter((p) => p.y === 100).reduce((a, p) => a + votes(p.k), 0);
        expect(paid).toBeLessThanOrEqual(net + guarantee + 1e-6);
        expect(paid).toBeGreaterThanOrEqual(Math.min(net, W) - breakage - 1e-6);
        for (const p of ps) { expect(p.y % 10).toBe(0); expect(p.y).toBeGreaterThanOrEqual(100); }
      }
    }
  });
  test('元返し・10円未満切り捨て・同着の按分', () => {
    // 売上1000円・的中票990円 → 控除後800円 < 的中票 → 100円（元返し）
    expect(payouts(1000, 0.2, ['1'], () => 990)[0].y).toBe(100);
    // 1万円、的中1000円、単勝20% → 8000/1000 = 800円
    expect(payouts(10000, 0.2, ['1'], () => 1000)[0].y).toBe(800);
    // 端数：7777×0.8=6221 → 6221/1000×100 = 622.1 → 620円
    expect(payouts(7777, 0.2, ['3'], () => 1000)[0].y).toBe(620);
    // 同着2頭：利益を2等分（(1000 + (8000-3000)/2)/1000 = 3.5 → 350円、(2000+2500)/2000=2.25 → 220円）
    const ps = payouts(10000, 0.2, ['1', '2'], (k) => (k === '1' ? 1000 : 2000));
    expect(ps.find((p) => p.k === '1')!.y).toBe(350);
    expect(ps.find((p) => p.k === '2')!.y).toBe(220);
  });
  test('取消馬を含む組み合わせは返還', () => {
    const f = field(10, [3]);
    expect(isRefund('qui', '1-3', f)).toBe(true);
    expect(isRefund('qui', '1-2', f)).toBe(false);
    // 枠連は枠に他の馬が残っていれば返還しない
    const f12 = field(12, [9]);
    expect(f12.frame[9]).toBe(f12.frame[10]);
    expect(isRefund('wak', `1-${f12.frame[9]}`, f12)).toBe(false);
    expect(isRefund('wak', `${f12.frame[9]}-${f12.frame[9]}`, f12)).toBe(true);
  });
});

describe('ゲーム内の購入・確定', () => {
  test('購入→確定→払戻が共通ウォレットに反映、締め切り後は購入不可', () => {
    const g = newGame(2);
    const r = openRace(g);
    const nums = r.e!.filter((x) => !x.sc).map((x) => x.no);
    const cash0 = g.s.cash;
    const items = [
      { raceId: r.id, spec: spec('win', 'norm', nums.map((n) => [n])), unit: 100 },
      { raceId: r.id, spec: spec('plc', 'norm', nums.map((n) => [n])), unit: 100 },
      { raceId: r.id, spec: spec('qui', 'box', [nums]), unit: 100 },
      { raceId: r.id, spec: spec('exa', 'box', [nums]), unit: 100 },
      { raceId: r.id, spec: spec('wid', 'box', [nums]), unit: 100 },
      { raceId: r.id, spec: spec('trio', 'box', [nums]), unit: 100 },
      { raceId: r.id, spec: spec('tri', 'box', [nums]), unit: 100 },
    ];
    if (isSold('wak', nums.length)) items.push({ raceId: r.id, spec: spec('wak', 'box', [[1, 2, 3, 4, 5, 6, 7, 8]]), unit: 100 });
    // 100円単位でない金額は不可
    expect(g.racing.buy([{ ...items[0], unit: 150 }]).ok).toBe(false);
    const res = g.racing.buy(items);
    expect(res.ok).toBe(true);
    const spent = res.tickets.reduce((a, t) => a + t.tot, 0);
    expect(g.s.cash).toBe(cash0 - spent);
    expect(g.s.ledger!.filter((l) => l.cat === 'racing' && l.amount < 0).length).toBe(items.length);
    runUntilDone(g, r);
    // 締め切り後
    expect(g.racing.buy([items[0]]).ok).toBe(false);
    expect(g.racing.quote(items[0]).error).toMatch(/締め切/);
    const pays = r.res!.pay;
    for (const tk of res.tickets) {
      expect(tk.st).toBe(1);
      const scratched = g.racing.fieldOf(r).out;
      const hit = pays.filter((p) => p.t === tk.spec.t);
      // 全通り買っているので（取消がなければ）すべての的中組番を持っている
      if (!scratched.length) expect(tk.hit.map((h) => h.k).sort()).toEqual(hit.map((p) => p.k).sort());
      const expected = tk.hit.reduce((a, h) => a + (h.y * tk.u) / 100, 0) + tk.rf;
      expect(tk.ret).toBe(Math.round(expected));
    }
    const back = res.tickets.reduce((a, t) => a + t.ret, 0);
    expect(g.s.cash).toBe(cash0 - spent + back);
    const st = g.racing.stats();
    expect(st.bought).toBe(spent);
    expect(st.paid).toBe(back);
    expect(st.net).toBe(back - spent);
  });

  test('確定オッズと払戻の整合（単勝の払戻≒確定オッズ×100）・控除率', () => {
    const g = newGame(5);
    let checked = 0;
    for (let i = 0; i < 8 * 30; i++) {
      g.step();
      for (const r of g.racing.st.races) {
        if (r.st !== 3 || !r.res || (r as any)._c) continue;
        (r as any)._c = 1;
        const winP = r.res.pay.filter((p) => p.t === 'win');
        if (winP.length === 1 && !r.res.dh) {
          const i0 = r.e!.findIndex((x) => String(x.no) === winP[0].k);
          // 確定オッズは0.1倍単位切り捨て、払戻は10円単位切り捨て
          expect(Math.abs(winP[0].y - r.fo![i0] * 100)).toBeLessThanOrEqual(10);
          expect(r.res.rk[i0]).toBe(1);
          checked++;
        }
        // 着順と払戻の整合：三連単の的中組番 = 1〜3着の馬番
        const ord = r.res.ord.map((i) => r.e![i].no);
        if (!r.res.dh) expect(r.res.pay.find((p) => p.t === 'tri')!.k).toBe(ord.slice(0, 3).join('-'));
      }
    }
    expect(checked).toBeGreaterThan(20);
  });

  test('出走取消・競走除外の馬券は返還（同着の払戻も正しく）', () => {
    const g = newGame(7);
    const r = openRace(g, 10);
    const a = r.e![0].no, b = r.e![1].no;
    const res = g.racing.buy([
      { raceId: r.id, spec: spec('win', 'norm', [[a], [b]]), unit: 1000 },
      { raceId: r.id, spec: spec('qui', 'norm', [[a, b]]), unit: 500 },
    ]);
    expect(res.ok).toBe(true);
    // 購入後に a が取消
    r.e![0].sc = 1;
    r.npc![0] = 0;
    runUntilDone(g, r);
    const [t1, t2] = res.tickets;
    expect(t1.rf).toBe(1000);
    expect(t2.rf).toBe(500);
    expect(t2.ret).toBe(500);
    const winB = r.res!.rk[1] === 1;
    expect(t1.ret).toBe(1000 + (winB ? (r.res!.pay.find((p) => p.t === 'win' && p.k === String(b))!.y * 10) : 0));
    // 取消後の購入では、取消馬を含む組み合わせは無効
    const r2 = openRace(g, 10);
    r2.e![2].sc = 1;
    const q = g.racing.quote({ raceId: r2.id, spec: spec('qui', 'box', [[r2.e![0].no, r2.e![1].no, r2.e![2].no]]), unit: 100 });
    expect(q.n).toBe(1);
    expect(q.invalid).toBe(2);
  });

  test('WIN5の購入と確定', () => {
    const g = newGame(9);
    let w = g.racing.st.w5.find((x) => x.st === 1);
    for (let i = 0; i < 400 && !w; i++) { g.step(); w = g.racing.st.w5.find((x) => x.st === 1); }
    expect(w).toBeTruthy();
    const races = w!.rs.map((id) => g.racing.race(id)!);
    const sel = races.map((r) => r.e!.filter((x) => !x.sc).map((x) => x.no));
    const n = sel.reduce((a, s) => a * s.length, 1);
    const res = g.racing.buy([{ raceId: w!.id, w5: true, spec: { t: 'w5', m: 'form', sel }, unit: 100 }]);
    expect(res.ok).toBe(true);
    expect(res.tickets[0].n).toBe(n);
    for (let i = 0; i < 200 && w!.st !== 3; i++) g.step();
    expect(w!.st).toBe(3);
    const tk = res.tickets[0];
    expect(tk.st).toBe(1);
    expect(tk.hit.length).toBeGreaterThanOrEqual(1);
    expect(tk.ret).toBeGreaterThanOrEqual(100);
  });
});

describe('レースシミュレーション', () => {
  test('大量のレースで人気上位の勝率が現実的・脚質が偏りすぎない・同着も起こる', () => {
    let n = 0, fav = 0, top3 = 0, dh = 0, scratch = 0;
    const styleWin = [0, 0, 0, 0];
    const popWin = new Array(19).fill(0);
    const paceCnt = { H: 0, M: 0, S: 0 } as Record<string, number>;
    let sumPaid = 0, sumPool = 0;
    for (const seed of [21, 22]) {
      const g = newGame(seed);
      const seen = new Set<number>();
      for (let i = 0; i < 8 * 240; i++) {
        g.step();
        for (const r of g.racing.st.races) {
          if (r.st !== 3 || !r.res || seen.has(r.id)) continue;
          seen.add(r.id);
          n++;
          const fi = r.fp!.indexOf(1);
          if (r.res.rk[fi] === 1) fav++;
          if (r.res.rk[fi] >= 1 && r.res.rk[fi] <= 3) top3++;
          const w = r.res.ord[0];
          popWin[r.fp![w]]++;
          styleWin[r.e![w].sy]++;
          if (r.res.dh) dh++;
          if (r.e!.some((x) => x.sc)) scratch++;
          paceCnt[r.res.pace]++;
          // 単勝の払戻総額 / 売上 ≒ 0.8
          const wp = r.res.pay.filter((p) => p.t === 'win');
          const winVotes = wp.reduce((a, p) => a + (p.y / 100) * g.racing.votes(r, 'win', p.k), 0);
          sumPaid += winVotes; sumPool += r.res.sales.win ?? 0;
        }
      }
    }
    const rate = fav / n;
    console.log(`races=${n} 1番人気勝率=${(rate * 100).toFixed(1)}% 複勝率=${(top3 / n * 100).toFixed(1)}% 人気別勝率=${popWin.slice(1, 8).map((x) => (x / n * 100).toFixed(1)).join('/')} 脚質別勝利=${styleWin.join('/')} ペース=${JSON.stringify(paceCnt)} 同着=${dh} 取消/除外=${scratch} 単勝還元率=${(sumPaid / sumPool).toFixed(3)}`);
    expect(rate).toBeGreaterThan(0.22);
    expect(rate).toBeLessThan(0.4);
    expect(top3 / n).toBeGreaterThan(0.45);
    // 人気順に勝率が下がる傾向（1番人気 > 3番人気 > 6番人気）
    expect(popWin[1]).toBeGreaterThan(popWin[3]);
    expect(popWin[3]).toBeGreaterThan(popWin[6]);
    // 伏兵（6番人気以下）も勝つ
    expect(popWin.slice(6).reduce((a, b) => a + b, 0) / n).toBeGreaterThan(0.08);
    // 脚質ごとの勝ち数が偏りすぎない（どの脚質も勝利の5%以上、55%以下）
    const tot = styleWin.reduce((a, b) => a + b, 0);
    for (const s of styleWin) { expect(s / tot).toBeGreaterThan(0.05); expect(s / tot).toBeLessThan(0.55); }
    for (const p of ['H', 'M', 'S']) expect(paceCnt[p] / n).toBeGreaterThan(0.1);
    expect(sumPaid / sumPool).toBeGreaterThan(0.77);
    expect(sumPaid / sumPool).toBeLessThanOrEqual(0.8 + 1e-9);
  }, 120_000);

  test('観戦データの最終順位＝確定着順、実況の順位がデータと一致', () => {
    const g = newGame(11);
    let checked = 0;
    for (let i = 0; i < 8 * 21; i++) {
      g.step();
      for (const r of g.racing.st.races) {
        if (r.st !== 3 || !r.rp || (r as any)._c) continue;
        (r as any)._c = 1;
        const rp = decodeReplay(r.rp, r.ds);
        const end = Math.max(...rp.cp.filter((c) => c.length).map((c) => c[c.length - 1])) + 0.01;
        // 同着は順不同なので着順（rk）の並びで比較
        expect(standings(rp, end, r.res!.rk).map((i) => r.res!.rk[i])).toEqual(r.res!.ord.map((i) => r.res!.rk[i]));
        // 着順どおりにゴール板を通過している（同着は同じ時刻扱い）
        const fin = r.res!.ord.map((i) => rp.cp[i][rp.cp[i].length - 1]);
        for (let k = 1; k < fin.length; k++) expect(fin[k]).toBeGreaterThanOrEqual(fin[k - 1] - 1e-9);
        // 走破タイムと観戦データのゴール時刻が一致（1/100秒）
        r.res!.ord.forEach((i) => expect(Math.abs(rp.cp[i][rp.cp[i].length - 1] * 1000 - r.res!.t[i])).toBeLessThanOrEqual(6));
        // 実況：その時点の先頭・2番手がデータと一致
        const lines = commentary(rp, r.e!, r.res!, r.c, r.s, r.fp!);
        expect(lines.length).toBeGreaterThanOrEqual(4);
        for (const l of lines) {
          if (l.lead === undefined) continue;
          const o = standings(rp, l.t, r.res!.rk);
          expect(r.e![o[0]].no).toBe(l.lead);
          if (l.second !== undefined) expect(r.e![o[1]].no).toBe(l.second);
        }
        expect(lines[lines.length - 1].lead).toBe(r.e![r.res!.ord[0]].no);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(20);
  });
});

describe('セーブ・時間', () => {
  test('旧セーブ（racingなし）から移行しても既存データは消えない', () => {
    const g = newGame(13);
    const r0 = openRace(g);
    g.racing.buy([{ raceId: r0.id, spec: spec('win', 'norm', [[r0.e![0].no]]), unit: 100 }]);
    for (let i = 0; i < 40; i++) g.step();
    const s: any = deserialize(serialize(g.s));
    delete s.racing;
    const cash = s.cash, tick = s.tick, ledger = s.ledger.length;
    const g2 = new Game(deserialize(serialize(s)), new SeededRng(1));
    expect(g2.s.cash).toBe(cash);
    expect(g2.s.tick).toBe(tick);
    expect(g2.s.ledger!.length).toBe(ledger);
    expect(ledger).toBeGreaterThan(0);
    expect(g2.racing.st.horses.length).toBeGreaterThan(150);
    expect(g2.racing.st.races.some((r) => r.st !== 3 && r.day >= g2.day)).toBe(true);
    // 仮実装の状態（{v:1}）からも移行できる
    s.racing = { v: 1 };
    const g3 = new Game(deserialize(serialize(s)), new SeededRng(1));
    expect(g3.racing.st.v).toBe(2);
    // 保存→読み込みで競馬の状態が保たれる
    const g4 = new Game(deserialize(serialize(g2.s)), new SeededRng(1));
    expect(g4.racing.st.horses.length).toBe(g2.racing.st.horses.length);
    expect(g4.racing.st.races.map((r) => r.id)).toEqual(g2.racing.st.races.map((r) => r.id));
  });

  test('長時間進めても処理漏れ・二重払いがなく、セーブ容量が肥大しない', () => {
    const g = newGame(17);
    let bought = 0;
    const sizes: number[] = [];
    for (let day = 0; day < 480; day++) {
      for (let k = 0; k < 8; k++) {
        g.step();
        // 週末は毎レース単勝を1点買う
        const r = g.racing.nextRace();
        if (r && g.racing.ticksToPost(r) === 1 && !g.racing.st.tickets.some((t) => t.r === r.id)) {
          const res = g.racing.buy([{ raceId: r.id, spec: spec('win', 'norm', [[r.e!.find((x) => !x.sc)!.no]]), unit: 100 }]);
          if (res.ok) bought += 100;
        }
      }
      if (day % 120 === 119) sizes.push(JSON.stringify(g.racing.st).length);
    }
    const st = g.racing.st;
    // 締め切りを過ぎて未確定のレースがない
    expect(st.races.filter((r) => r.st === 1 && r.day * 8 + r.post <= g.s.tick).length).toBe(0);
    // すべての馬券が1回だけ確定
    const open = st.tickets.filter((t) => t.st === 0);
    for (const t of open) expect(g.racing.race(t.r)?.st).toBe(1);
    const earned = g.s.ledger!.filter((l) => l.cat === 'racing' && l.amount > 0).reduce((a, l) => a + l.amount, 0);
    expect(st.stats.bought).toBe(bought);
    // 取引履歴（直近600件）の払戻は統計の払戻以下（二重払いなし）
    expect(earned).toBeLessThanOrEqual(st.stats.paid);
    // 観戦データは直近30レースだけ、レースは直近3週間＋予定分
    expect(st.races.filter((r) => r.rp).length).toBeLessThanOrEqual(30);
    expect(st.races.length).toBeLessThan(120);
    expect(st.tickets.length).toBeLessThanOrEqual(400);
    // 2年経っても状態のサイズはほぼ一定
    console.log('racing state size (KB):', sizes.map((s) => (s / 1000).toFixed(0)).join(' → '));
    expect(Math.max(...sizes)).toBeLessThan(800_000);
    expect(sizes[sizes.length - 1]).toBeLessThan(sizes[0] * 1.5);
    // 世代交代
    expect(st.horses.length).toBeGreaterThan(150);
    expect(st.horses.length).toBeLessThanOrEqual(230);
    expect(st.retired.length).toBeGreaterThan(20);
  }, 120_000);

  test('isBigRaceDay・calendar', () => {
    const g = newGame(19);
    const ev = g.racing.calendar(0, 239);
    const g1 = ev.filter((e) => e.kind === 'g1');
    expect(g1.length).toBeGreaterThanOrEqual(10);
    expect(g1.length).toBeLessThanOrEqual(15);
    for (const e of g1) { expect(g.racing.isBigRaceDay(e.day)).toBe(true); expect([5, 6]).toContain(e.day % 7); }
    expect(ev.filter((e) => e.kind === 'race' && !e.tick).every((e) => e.day % 7 === 5 || e.day % 7 === 6)).toBe(true);
    // 年末グランプリは年度末付近
    expect(g1[g1.length - 1].day).toBeGreaterThan(220);
  });
});
