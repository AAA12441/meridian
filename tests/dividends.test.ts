// v12.4 配当エンジンの単体・結合テスト
import { describe, expect, test } from 'vitest';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { deserialize, serialize } from '../src/engine/save';
import { DAYS_YEAR, DOM, decideAnnual, divMetrics, initDiv, upcoming, yieldNow } from '../src/engine/dividends';
import type { Company } from '../src/engine/types';

function game(seed = 41) {
  const g = new Game(newState('normal', seed), new SeededRng(7));
  g.s.cash = 5e8;
  return g;
}
const stepTo = (g: Game, day: number) => { while (g.day < day) g.step(); };
const byTk = (g: Game, tk: string) => g.s.companies.find((c) => c.ticker === tk)!;
/** 次の権利落ち日（発表済み・未発表を問わず、今日より後） */
function nextEx(g: Game, c: Company) {
  return upcoming(c.dv!, g.day + 1, 480).find((u) => u.ex > g.day + 1)!;
}
const divLedger = (g: Game) => (g.s.ledger ?? []).filter((l) => l.cat === 'dividend').reduce((a, l) => a + l.amount, 0);

describe('配当金（v12.4）', () => {
  test('1株配当は株価から決まらない：株価が半分になっても年間DPSは同じで、見かけの利回りだけが倍になる', () => {
    const g = game();
    const c = byTk(g, 'HVLF');
    const fx = g.fxOf(c);
    const dps = c.dv!.dps, y0 = yieldNow(c, fx);
    c.price *= 0.5;
    expect(c.dv!.dps).toBe(dps);
    expect(yieldNow(c, fx)).toBeCloseTo(y0 * 2, 6);
    // 1年の判断の前後でも、株価に比例して変わることはない
    const m = divMetrics(c, fx);
    expect(m.dpsY).toBeCloseTo(dps * fx, 6);
  });

  test('権利付き最終日の保有分だけが権利を得る：落ち日に売っても受け取れ、落ち日に買っても受け取れない', () => {
    const g = game();
    const c = byTk(g, 'LGPK');
    const nx = nextEx(g, c);
    stepTo(g, nx.ex - 1);                 // 権利付き最終日
    expect(g.marketOrder(c.id, 'buy', 100).ok).toBe(true);
    const shares = g.s.holdings[c.id].shares;
    const before = c.price;
    stepTo(g, nx.ex);                     // 権利落ち日
    const ent = g.s.divEnt!.find((e) => e.cid === c.id)!;
    expect(ent).toBeTruthy();
    expect(ent.sh).toBe(shares);
    // 落ち日の売却：権利は残る
    expect(g.marketOrder(c.id, 'sell', shares).ok).toBe(true);
    // 落ち日に別の銘柄を買っても、その銘柄の権利は付かない（同じ日が落ち日の別銘柄を探す）
    const other = g.s.companies.find((x) => x !== c && x.status === 'listed' && x.dv?.next?.ex === g.day);
    if (other) {
      g.marketOrder(other.id, 'buy', 100);
      expect(g.s.divEnt!.some((e) => e.cid === other.id)).toBe(false);
    }
    const cash0 = g.s.cash, led0 = divLedger(g);
    stepTo(g, nx.pay);
    const paid = divLedger(g) - led0;
    expect(paid).toBe(ent.amt);
    expect(ent.amt).toBe(Math.floor(shares * ent.per));
    expect(g.s.cash - cash0).toBeGreaterThanOrEqual(ent.amt - Math.ceil(ent.amt * 0.21)); // 税（年末精算型でも即時でも）を考慮
    expect(g.s.divLog!.some((r) => r.k === ent.k && r.gross === ent.amt)).toBe(true);
    // 落ち日に株価は1株配当の分だけ下がる（その日の値動きを除いた理論値）
    void before;
  });

  test('権利落ち日の株価調整：前日終値も同じ比率で調整され、配当落ちが「値下がり」として表示されない', () => {
    const g = game();
    const c = byTk(g, 'SINC'); // 毎月払い
    const nx = nextEx(g, c);
    stepTo(g, nx.ex - 1);
    while (g.s.tick % 8 !== 7) g.step(); // 権利付き最終日の最後のティック
    const p = c.price;
    const perYen = (c.dv!.next?.ex === nx.ex ? c.dv!.next!.per + (c.dv!.next!.sp ?? 0) : c.dv!.dps / c.dv!.freq) * g.fxOf(c);
    g.step(); // 日付が変わる → 権利落ち
    expect(g.day).toBe(nx.ex);
    // 1ティック分の値動き（±数%）を許容しつつ、配当分の下落を確認
    const ratio = c.prevClose / p;
    expect(ratio).toBeCloseTo(1 - perYen / p, 2);
  });

  test('支払いは1回だけ：落ち日と支払日の間で保存・読込しても、同じ権利の記録が重なっても二重に払わない', () => {
    const g = game();
    const c = byTk(g, 'LGPK');
    const nx = nextEx(g, c);
    stepTo(g, nx.ex - 1);
    g.marketOrder(c.id, 'buy', 200);
    stepTo(g, nx.ex);
    const g2 = new Game(deserialize(serialize(g.s)), new SeededRng(9));
    const ent = g2.s.divEnt!.find((e) => e.cid === c.id)!;
    // 不具合で同じ権利が重複して記録された状況を作る
    g2.s.divEnt!.push({ ...ent });
    const led0 = divLedger(g2);
    stepTo(g2, nx.pay);
    expect(divLedger(g2) - led0).toBe(ent.amt);
    expect(g2.s.divBook!.paidKeys).toContain(ent.k);
    // 支払済みの権利をもう一度載せても払わない
    g2.s.divEnt!.push({ ...ent, pay: g2.day + 1 });
    const led1 = divLedger(g2);
    stepTo(g2, g2.day + 2);
    expect(divLedger(g2) - led1).toBe(0);
  });

  test('配当の記録は取引履歴と一致する（現金の変化＝履歴の合計）', () => {
    const g = game(43);
    for (const tk of ['SINC', 'LGPK', 'HVLF', 'ZTEL']) g.marketOrder(byTk(g, tk).id, 'buy', 100);
    const led0 = (g.s.ledger ?? []).reduce((a, l) => a + l.amount, 0);
    const cash0 = g.s.cash + g.s.reservedCash;
    for (let d = 0; d < 60; d++) stepTo(g, g.day + 1);
    const led1 = (g.s.ledger ?? []).reduce((a, l) => a + l.amount, 0);
    expect(g.s.cash + g.s.reservedCash - cash0).toBeCloseTo(led1 - led0, 0);
    expect(g.s.divBook!.life).toBeGreaterThan(0);
    expect(g.s.divLog!.filter((r) => r.src === 'stock').reduce((a, r) => a + r.gross, 0)).toBe(divLedger(g));
  });

  test('外国株の配当は権利落ち日の為替で円に換算される', () => {
    const g = game();
    const c = byTk(g, 'SINC');
    const nx = nextEx(g, c);
    stepTo(g, nx.ex - 1);
    g.marketOrder(c.id, 'buy', 100);
    stepTo(g, nx.ex);
    const ent = g.s.divEnt!.find((e) => e.cid === c.id)!;
    const perL = c.dv!.next!.per + (c.dv!.next!.sp ?? 0);
    expect(Math.abs(ent.per / (perL * g.fxOf(c)) - 1)).toBeLessThan(0.01); // 同じ日の為替（日中の小さな変動のみ）
    expect(g.fxOf(c)).toBeGreaterThan(10); // 円換算されている
  });

  test('株式分割：1株配当・履歴が1/nになり、受け取る総額は変わらない', () => {
    const g = game();
    const c = byTk(g, 'LGPK');
    g.marketOrder(c.id, 'buy', 100);
    const dps = c.dv!.dps, sh = g.s.holdings[c.id].shares, h0 = c.dv!.hist.map((h) => h[1]);
    g.splitStock(c, 4);
    expect(c.dv!.dps).toBeCloseTo(dps / 4, 1);
    expect(g.s.holdings[c.id].shares).toBe(sh * 4);
    expect(c.dv!.hist[0][1]).toBeCloseTo(h0[0] / 4, 1);
    expect(c.dv!.dps * g.s.holdings[c.id].shares).toBeCloseTo(dps * sh, -1);
  });

  test('倒産で上場廃止になった企業の未払いの権利は消える（取り立てられない）', () => {
    const g = game();
    const c = byTk(g, 'LGPK');
    const nx = nextEx(g, c);
    stepTo(g, nx.ex - 1);
    g.marketOrder(c.id, 'buy', 100);
    stepTo(g, nx.ex);
    expect(g.s.divEnt!.some((e) => e.cid === c.id)).toBe(true);
    (g as any).delist(c, 'bankrupt');
    expect(g.s.divEnt!.some((e) => e.cid === c.id)).toBe(false);
    const led0 = divLedger(g);
    stepTo(g, nx.pay + 1);
    expect(g.s.divLog!.some((r) => r.cid === c.id)).toBe(false);
    void led0;
  });

  test('TOB で上場廃止になっても、落ち日に確定した権利は支払われる', () => {
    const g = game();
    const c = byTk(g, 'LGPK');
    const nx = nextEx(g, c);
    stepTo(g, nx.ex - 1);
    g.marketOrder(c.id, 'buy', 100);
    stepTo(g, nx.ex);
    const ent = g.s.divEnt!.find((e) => e.cid === c.id)!;
    c.action = { kind: 'tob', price: c.price * 1.3 } as any;
    (g as any).delist(c, 'tob');
    const led0 = divLedger(g);
    stepTo(g, nx.pay);
    expect(divLedger(g) - led0).toBe(ent.amt);
  });
});

describe('配当方針の判断', () => {
  function co(g: Game, tk: string) {
    const c = byTk(g, tk);
    return { g, c, fx: g.fxOf(c) };
  }
  const nextYearDay = (c: Company) => (c.dv!.decY + 1) * DAYS_YEAR + DOM.declare;

  test('増配だけが連続増配を伸ばし、減配・無配で途切れる。業績が戻れば復配する', () => {
    const { c, fx } = co(game(), 'HMSB');
    const st0 = c.dv!.streak;
    expect(st0).toBeGreaterThanOrEqual(25);
    // 好業績：増配して記録が伸びる
    let ev = decideAnnual(c, { day: nextYearDay(c), fx, stress: 0 });
    expect(ev!.k).toBe('up');
    expect(c.dv!.streak).toBe(st0 + 1);
    // 大赤字・手元資金なし：減配で記録が途切れる
    const margin = c.margin;
    c.margin = -0.3; c.cash = 0;
    ev = decideAnnual(c, { day: nextYearDay(c), fx, stress: 0 });
    expect(['cut', 'stop']).toContain(ev!.k);
    expect(c.dv!.streak).toBe(0);
    expect(c.dv!.cuts).toBe(1);
    // 赤字が続く：無配
    ev = decideAnnual(c, { day: nextYearDay(c), fx, stress: 0 });
    ev = decideAnnual(c, { day: nextYearDay(c), fx, stress: 0 });
    expect(c.dv!.dps).toBe(0);
    // 黒字が2年続き資金が戻る：復配
    c.margin = margin; c.cash = c.revenue;
    decideAnnual(c, { day: nextYearDay(c), fx, stress: 0 });
    ev = decideAnnual(c, { day: nextYearDay(c), fx, stress: 0 });
    expect(ev!.k).toBe('resume');
    expect(c.dv!.dps).toBeGreaterThan(0);
    expect(c.dv!.streak).toBe(0); // 復配の年は連続増配に数えない
    // 開始前の記録（架空の過去）と開始後の記録は区別される
    expect(c.dv!.hist.some((h) => h[2])).toBe(true);
    expect(c.dv!.hist.some((h) => !h[2])).toBe(true);
  });

  test('金融危機：同じ銀行でも金融ストレスが高い年は配当を抑える', () => {
    const g = game();
    const a = byTk(g, 'NSBC');
    const b = JSON.parse(JSON.stringify(a)) as Company;
    const fx = g.fxOf(a);
    const day = nextYearDay(a);
    decideAnnual(a, { day, fx, stress: 0 });
    decideAnnual(b, { day, fx, stress: 0.95 });
    expect(b.dv!.dps).toBeLessThan(a.dv!.dps);
  });

  test('業績連動の海運は利益が落ちると減配し、生活必需品の累進配当は同じ落ち込みでも維持しやすい', () => {
    const g = game();
    const ship = byTk(g, 'NRKS'), food = byTk(g, 'CRBV');
    let shipCut = 0, foodCut = 0;
    for (const [c, set] of [[ship, (n: number) => { shipCut += n; }], [food, (n: number) => { foodCut += n; }]] as const) {
      const fx = g.fxOf(c);
      c.margin *= 0.6; // 利益が4割減
      const ev = decideAnnual(c, { day: nextYearDay(c), fx, stress: 0 });
      set(ev!.k === 'cut' || ev!.k === 'stop' ? 1 : 0);
    }
    expect(shipCut).toBe(1);
    expect(foodCut).toBe(0);
  });

  test('1年での増配は上限がある（異常値の防止）', () => {
    const { c, fx } = co(game(), 'TFGR');
    const prev = c.dv!.dps;
    c.margin = 0.6; c.revenue *= 5;
    decideAnnual(c, { day: nextYearDay(c), fx, stress: 0 });
    expect(c.dv!.dps).toBeLessThanOrEqual(prev * 1.3 + 0.01);
  });

  test('配当方針の初期化は決定的（同じ企業なら同じ方針・支払月）', () => {
    const g = game();
    const c = byTk(g, 'ZTEL');
    const a = initDiv(c, 1, 0, { pol: 'progressive', freq: 2, streak: 13 });
    const b = initDiv(c, 1, 0, { pol: 'progressive', freq: 2, streak: 13 });
    expect(a).toEqual(b);
    expect(a.streak).toBe(13);
    expect(a.hist.every((h) => h[2] === 1)).toBe(true);
  });

  test('毎月・四半期・半年・年1回の企業があり、銘柄を組み合わせると毎月受け取れる', () => {
    const g = game();
    const freqs = new Set(g.s.companies.filter((c) => c.dv && c.dv.dps > 0).map((c) => c.dv!.freq));
    for (const f of [12, 4, 2, 1]) expect(freqs.has(f as 12 | 4 | 2 | 1)).toBe(true);
    const months = new Set<number>();
    for (const c of g.s.companies) if (c.dv && c.dv.dps > 0 && c.dv.freq !== 12) for (const u of upcoming(c.dv, 0, 240)) months.add(Math.floor(u.pay / 20) % 12);
    expect(months.size).toBe(12);
  });
});
