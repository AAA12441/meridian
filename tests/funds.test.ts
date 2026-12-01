import { describe, expect, test } from 'vitest';
import { Game, newState, SAVE_VERSION } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { deserialize, serialize } from '../src/engine/save';
import { FUND_DEFS, FUND_MAP, LAUNCH_NAV } from '../src/engine/funds/defs';
import { fundExposure, lumpVsDca, lumpWinRate, monteCarlo, overlap, portfolioExposure, project } from '../src/engine/funds/analytics';

const mk = (seed = 7, cash = 1e8) => { const g = new Game(newState('normal', seed), new SeededRng(1)); g.guardMs = 0; g.s.cash = cash; return g; };
const days = (g: Game, n: number) => { for (let i = 0; i < n * 8; i++) g.step(); };
const nextDay = (g: Game) => { while (g.s.tick % 8 !== 7) g.step(); g.step(); };

describe('ファンドの構成と基準価額', () => {
  test('設定時は基準価額1万円・組入比率の合計100%・1銘柄の上限を守る', () => {
    const g = mk();
    for (const d of FUND_DEFS) {
      expect(g.funds.navNow(d.id)).toBeCloseTo(LAUNCH_NAV, 0);
      const ex = fundExposure(g.funds, d.id);
      const sum = [...ex.companies.values(), ...ex.other.values()].reduce((a, x) => a + x, 0);
      expect(sum / ex.total).toBeCloseTo(1, 6);
      if (d.capW && d.select) {
        const tw = g.funds.targetWeights(d);
        if (tw.length * d.capW > 1) for (const x of tw) expect(x.w).toBeLessThanOrEqual(d.capW + 1e-9);
        expect(tw.reduce((a, x) => a + x.w, 0)).toBeCloseTo(1, 9);
      }
    }
  });

  test('基準価額＝純資産÷口数で、組入銘柄の株価から計算される（独自の乱数で動かない）', () => {
    const g = mk();
    days(g, 30);
    const f = g.funds.fund('gac')!;
    let v = f.cash;
    for (const p of f.pos) v += p.sh * g.company(p.id)!.price;
    expect(g.funds.navNow('gac')).toBeCloseTo(v / f.units, 6);
    // 組入銘柄の株価を10%上げると、その比率の分だけ基準価額が上がる
    const top = [...f.pos].sort((a, b) => b.sh * g.company(b.id)!.price - a.sh * g.company(a.id)!.price)[0];
    const c = g.company(top.id)!;
    const w = (top.sh * c.price) / g.funds.value('gac');
    const before = g.funds.navNow('gac');
    c.price *= 1.1;
    expect(g.funds.navNow('gac') / before - 1).toBeCloseTo(w * 0.1, 6);
  });

  test('購入で口数が増えても基準価額は変わらず、即時の売買で資金は増えない', () => {
    const g = mk();
    days(g, 5);
    const nav0 = g.funds.navNow('gac');
    const total0 = g.totalAssets();
    const r = g.funds.buy('gac', 1_234_567);
    expect(r.ok).toBe(true);
    expect(g.funds.navNow('gac')).toBeCloseTo(nav0, 6);
    expect(g.totalAssets()).toBeCloseTo(total0, -1);
    const h = g.funds.st.hold.gac;
    const s = g.funds.sell('gac', h.u);
    expect(s.ok).toBe(true);
    expect(g.totalAssets()).toBeLessThanOrEqual(total0 + 1e-6);
    expect(g.totalAssets()).toBeGreaterThan(total0 - 2);
    expect(g.funds.st.hold.gac).toBeUndefined();
  });

  test('端数口数・平均取得単価・売却損益', () => {
    const g = mk();
    g.funds.buy('t100', 10_000);
    days(g, 20);
    g.funds.buy('t100', 3_333);
    const h = g.funds.st.hold.t100;
    expect(h.u % 1).not.toBe(0);
    expect(h.cost).toBe(13_333);
    expect(h.paid).toBe(13_333);
    const nav = g.funds.navNow('t100');
    const cash0 = g.s.cash;
    const u0 = h.u;
    g.setTax(false);
    const r = g.funds.sell('t100', u0 / 2);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.amount).toBe(Math.floor((u0 / 2) * nav));
      expect(r.pl).toBeCloseTo(r.amount - 13_333 / 2, 6);
      expect(g.s.cash - cash0).toBe(r.amount);
      expect(g.funds.st.hold.t100.cost).toBeCloseTo(13_333 / 2, 6);
    }
  });

  test('信託報酬は純資産から日割りで引かれ、プレイヤーの現金からは引かれない', () => {
    const g = mk();
    g.funds.buy('act', 1_000_000);
    const cash0 = g.s.cash;
    let sumVal = 0;
    const f = g.funds.fund('act')!;
    const fee0 = f.feeTotal;
    for (let d = 0; d < 120; d++) { nextDay(g); sumVal += g.funds.value('act'); }
    const expected = sumVal * FUND_MAP.act.fee / 100 / 240;
    expect((f.feeTotal - fee0) / expected).toBeGreaterThan(0.9);
    expect((f.feeTotal - fee0) / expected).toBeLessThan(1.1);
    expect(g.s.cash).toBe(cash0); // 現金は変わらない（分配なし・税なし）
  });

  test('株式分割で基準価額は変わらない', () => {
    const g = mk();
    days(g, 3);
    const f = g.funds.fund('gac')!;
    const c = g.company(f.pos[0].id)!;
    const nav0 = g.funds.navNow('gac');
    g.splitStock(c, 5);
    expect(g.funds.navNow('gac')).toBeCloseTo(nav0, 6);
  });

  test('組入企業の倒産は、その比率の分だけ基準価額を下げる', () => {
    const g = mk();
    days(g, 3);
    const f = g.funds.fund('gac')!;
    const p = f.pos[f.pos.length - 1];
    const c = g.company(p.id)!;
    const w = (p.sh * c.price) / g.funds.value('gac');
    const nav0 = g.funds.navNow('gac');
    (g as any).delist(c, 'bankrupt');
    expect(g.funds.navNow('gac') / nav0 - 1).toBeCloseTo(-w, 6);
    expect(f.pos.some((x) => x.id === c.id)).toBe(false);
    expect(f.changes[0].note).toContain('倒産');
  });

  test('TOB による上場廃止は買付価格で現金化（基準価額は買付価格の分だけ変わる）', () => {
    const g = mk();
    days(g, 3);
    const f = g.funds.fund('mzx')!;
    const p = f.pos[0];
    const c = g.company(p.id)!;
    c.action = { kind: 'tob', announceDay: 0, endDay: g.day, price: c.price * 1.3, acquirer: 'テスト' } as any;
    const v0 = g.funds.value('mzx');
    const gain = p.sh * c.price * 0.3;
    (g as any).delist(c, 'tob');
    expect(g.funds.value('mzx') - v0).toBeCloseTo(gain, -2);
  });

  test('リバランスで基準価額は売買コスト（0.02%）以上に変わらない', () => {
    const g = mk();
    days(g, 20);
    for (const id of ['gac', 'hdv', 'nt10', 'bond', 'bal'] as const) {
      const f = g.funds.fund(id)!;
      const nav0 = g.funds.navNow(id);
      g.funds.rebalance(f);
      expect(Math.abs(g.funds.navNow(id) / nav0 - 1)).toBeLessThan(0.0005);
    }
  });

  test('債券ファンドは金利が上がると値下がりする', () => {
    const g = mk();
    days(g, 3);
    const f = g.funds.fund('bond')!;
    const v0 = g.funds.value('bond');
    for (const c of g.wx.w.countries) c.rate += 2;
    nextDay(g);
    expect(g.funds.value('bond')).toBeLessThan(v0 * 0.95);
    expect(f.bonds!.every((b) => b.y > 0)).toBe(true);
  });

  test('バランス型は組入ファンドの口数を保有し、60:30:10 に近い', () => {
    const g = mk();
    days(g, 30);
    const f = g.funds.fund('bal')!;
    const tot = g.funds.value('bal');
    const w = Object.fromEntries(f.sub!.map((x) => [x.f, (x.u * g.funds.navNow(x.f)) / tot]));
    expect(w.gac).toBeGreaterThan(0.5); expect(w.gac).toBeLessThan(0.7);
    expect(w.bond).toBeGreaterThan(0.2); expect(w.bond).toBeLessThan(0.4);
  });
});

describe('分配金', () => {
  test('受取型は現金へ、再投資型は口数へ。二重に加算しない', () => {
    const run = (mode: 'cash' | 'reinvest') => {
      const g = mk(9);
      g.setTax(false);
      g.funds.buy('hdv', 5_000_000);
      g.funds.setDistMode('hdv', mode);
      while (g.day % 60 !== 34) nextDay(g);
      const u0 = g.funds.st.hold.hdv.u, cash0 = g.s.cash;
      nextDay(g); // 35日目に分配
      const f = g.funds.fund('hdv')!;
      const per = f.dists[0].per;
      return { g, u0, cash0, per, h: g.funds.st.hold.hdv, log: g.funds.st.distLog[0] };
    };
    const a = run('cash');
    expect(a.log.mode).toBe('cash');
    expect(a.g.s.cash - a.cash0).toBe(a.log.net);
    expect(a.h.u).toBeCloseTo(a.u0, 9);
    const b = run('reinvest');
    expect(b.g.s.cash).toBe(b.cash0);
    expect(b.h.u).toBeGreaterThan(b.u0);
    expect((b.h.u - b.u0) * b.g.funds.fund('hdv')!.nav).toBeCloseTo(b.log.net, -1);
  });

  test('分配型でないファンドは配当をファンド内で再投資する（分配なし）', () => {
    const g = mk();
    days(g, 200);
    expect(g.funds.fund('gac')!.dists.length).toBe(0);
    expect(g.funds.fund('gac')!.incomeTotal).toBeGreaterThan(0);
  });
});

describe('積立投資', () => {
  test('積立日の判定（毎日・毎週・隔週・毎月・3か月・毎年・カスタム）と次回予定日', () => {
    const g = mk();
    const base = { items: [{ t: 'fund' as const, id: 'gac', w: 100 }], amount: 10_000, start: 0 };
    const p = (x: object) => g.funds.createPlan({ ...base, ...x }).ok ? g.funds.st.plans[g.funds.st.plans.length - 1] : null;
    const cnt = (pl: any, n: number) => { let c = 0; for (let d = 0; d < n; d++) if (g.funds.isDue(pl, d)) c++; return c; };
    expect(cnt(p({ freq: 'daily' }), 240)).toBe(240);
    expect(cnt(p({ freq: 'weekly', wd: 2 }), 70)).toBe(10);
    expect(cnt(p({ freq: 'biweekly', wd: 2 }), 70)).toBe(5);
    expect(cnt(p({ freq: 'monthly', dom: 25 }), 240)).toBe(12); // 21日以上は月末に読み替え
    expect(cnt(p({ freq: 'quarterly', dom: 5, mon: 1 }), 240)).toBe(4);
    expect(cnt(p({ freq: 'yearly', dom: 1, mon: 3 }), 480)).toBe(2);
    expect(cnt(p({ freq: 'custom', every: 9 }), 90)).toBe(10);
    const m = p({ freq: 'monthly', dom: 10 })!;
    expect(g.funds.nextDue(m, 0)).toBe(9);
    expect(g.funds.nextDue(m, 10)).toBe(29);
    expect(cnt(p({ freq: 'daily', start: 10, end: 19 }), 100)).toBe(10);
  });

  test('配分の合計は100%でなければ作れない', () => {
    const g = mk();
    expect(g.funds.createPlan({ items: [{ t: 'fund', id: 'gac', w: 60 }, { t: 'fund', id: 'bond', w: 30 }] }).ok).toBe(false);
    expect(g.funds.createPlan({ items: [{ t: 'fund', id: 'gac', w: 60 }, { t: 'fund', id: 'gac', w: 40 }] }).ok).toBe(false);
    expect(g.funds.createPlan({ items: [{ t: 'fund', id: 'gac', w: 60 }, { t: 'fund', id: 'bond', w: 40 }] }).ok).toBe(true);
    // 明示的に有効にするまで動かない
    expect(g.funds.st.plans[0].enabled).toBe(false);
  });

  test('複数ファンドへの配分：予定額を超えず、端数口数で購入する', () => {
    const g = mk();
    const r = g.funds.createPlan({ enabled: true, freq: 'daily', amount: 100_001, start: g.day + 1, items: [{ t: 'fund', id: 'gac', w: 50 }, { t: 'fund', id: 'a500', w: 20 }, { t: 'fund', id: 'semi', w: 10 }, { t: 'fund', id: 'hdv', w: 10 }, { t: 'fund', id: 'bond', w: 10 }] });
    expect(r.ok).toBe(true);
    const cash0 = g.s.cash;
    nextDay(g);
    const run = g.funds.st.runs[0];
    expect(run.status).toBe('ok');
    expect(run.amt).toBeLessThanOrEqual(100_001);
    expect(run.amt).toBeGreaterThan(100_001 - 5);
    expect(cash0 - g.s.cash).toBe(run.amt);
    expect(run.items.map((x) => x.amt)).toEqual([50_000, 20_000, 10_000, 10_000, 10_000]);
  });

  test('同じ積立日に二重購入しない（同じ日に再実行・セーブして読み込み直しても1回）', () => {
    const g = mk();
    g.funds.createPlan({ enabled: true, freq: 'monthly', dom: 3, amount: 50_000, start: 0, items: [{ t: 'fund', id: 'gac', w: 100 }] });
    while (g.day % 20 !== 2) nextDay(g);
    const n = g.funds.st.runs.length;
    expect(g.funds.st.runs[0].d).toBe(g.day);
    g.funds.runPlans(g.day); // 同じ日にもう一度
    expect(g.funds.st.runs.length).toBe(n);
    // 保存して読み込み、同じ日を進める
    const g2 = new Game(deserialize(serialize(g.s)), new SeededRng(2));
    g2.funds.runPlans(g2.day);
    expect(g2.funds.st.runs.length).toBe(n);
    expect(g2.funds.st.runs.filter((r) => r.key === g.funds.st.runs[0].key).length).toBe(1);
  });

  test('高速で進めても積立日の抜け・重複がない', () => {
    const g = mk();
    g.funds.createPlan({ enabled: true, freq: 'weekly', wd: 4, amount: 10_000, start: g.day + 1, items: [{ t: 'fund', id: 'gac', w: 100 }] });
    const start = g.day + 1;
    days(g, 140);
    const expected = Array.from({ length: g.day - start + 1 }, (_, i) => start + i).filter((d) => d % 7 === 4 && d <= g.day).length;
    const runs = g.funds.st.runs.filter((r) => r.plan === 1);
    expect(runs.length).toBe(expected);
    expect(new Set(runs.map((r) => r.d)).size).toBe(runs.length);
  });

  test('残高不足：スキップ／使える範囲で積立／一時停止。借金はしない', () => {
    const mkp = (onShort: 'skip' | 'partial' | 'pause') => {
      const g = mk(7, 30_000);
      g.funds.createPlan({ enabled: true, freq: 'daily', amount: 50_000, start: g.day + 1, onShort, items: [{ t: 'fund', id: 'gac', w: 100 }] });
      nextDay(g);
      return { g, run: g.funds.st.runs[0], p: g.funds.st.plans[0] };
    };
    const a = mkp('skip');
    expect(a.run.status).toBe('skip'); expect(a.run.amt).toBe(0); expect(a.run.reason).toContain('不足');
    const b = mkp('partial');
    expect(b.run.status).toBe('partial'); expect(b.run.amt).toBeLessThanOrEqual(30_000); expect(b.g.s.cash).toBeGreaterThanOrEqual(0);
    const c = mkp('pause');
    expect(c.run.status).toBe('paused'); expect(c.p.enabled).toBe(false);
  });

  test('最低現金残高と運転資金を残す', () => {
    const g = mk(7, 200_000);
    g.funds.createPlan({ enabled: true, freq: 'daily', amount: 150_000, minCash: 100_000, start: g.day + 1, onShort: 'partial', items: [{ t: 'fund', id: 'gac', w: 100 }] });
    nextDay(g);
    expect(g.s.cash).toBeGreaterThanOrEqual(100_000 - 1);
  });

  test('余剰資金積立・残高連動・収入連動', () => {
    const g = mk(7, 1_000_000);
    g.funds.createPlan({ enabled: true, freq: 'daily', mode: 'surplus', minCash: 600_000, start: g.day + 1, items: [{ t: 'fund', id: 'gac', w: 100 }] });
    nextDay(g);
    expect(g.funds.st.runs[0].amt).toBeGreaterThan(390_000);
    expect(g.s.cash).toBeGreaterThanOrEqual(600_000 - 1);
    const g2 = mk(7, 1_000_000);
    g2.funds.createPlan({ enabled: true, freq: 'daily', mode: 'cash', pct: 10, cap: 50_000, start: g2.day + 1, items: [{ t: 'fund', id: 'gac', w: 100 }] });
    nextDay(g2);
    expect(g2.funds.st.runs[0].amt).toBe(50_000); // 上限
    const g3 = mk(7, 1_000_000);
    g3.funds.createPlan({ enabled: true, freq: 'daily', mode: 'income', pct: 50, incomeSrc: ['rent'], start: g3.day + 1, items: [{ t: 'fund', id: 'gac', w: 100 }] });
    g3.earnCash(80_000, 'rent', 'テストの家賃');
    nextDay(g3);
    expect(g3.funds.st.runs[0].want).toBe(40_000);
    nextDay(g3);
    expect(g3.funds.st.runs[0].status).toBe('skip'); // 新しい収入がない
  });

  test('個別株の積立は単元に満たない額を現金に残す', () => {
    const g = mk();
    const c = g.s.companies.find((x) => (!x.cty || x.cty === 'mizuho') && x.status === 'listed' && x.price > 3000 && x.price < 20_000)!;
    g.funds.createPlan({ enabled: true, freq: 'daily', amount: 100_000, start: g.day + 1, items: [{ t: 'stock', id: c.id, w: 100 }] });
    const cash0 = g.s.cash;
    nextDay(g);
    const run = g.funds.st.runs[0];
    expect(run.items[0].q).toBeGreaterThan(0);
    expect(cash0 - g.s.cash).toBe(run.amt);
    expect(run.amt).toBeLessThanOrEqual(100_000);
    expect(g.s.holdings[c.id].shares).toBe(run.items[0].q);
  });

  test('積立を解除しても保有は残る', () => {
    const g = mk();
    g.funds.createPlan({ enabled: true, freq: 'daily', amount: 10_000, start: g.day + 1, items: [{ t: 'fund', id: 'gac', w: 100 }] });
    days(g, 5);
    const u = g.funds.st.hold.gac.u;
    g.funds.removePlan(1);
    days(g, 3);
    expect(g.funds.st.hold.gac.u).toBe(u);
  });
});

describe('分析', () => {
  test('重複分析：全世界株式とアルメリア大型株は大きく重なり、債券とは重ならない', () => {
    const g = mk();
    expect(overlap(g.funds, 'gac', 'a500')).toBeGreaterThan(0.3);
    expect(overlap(g.funds, 'gac', 'bond')).toBe(0);
    g.funds.buy('gac', 1_000_000); g.funds.buy('a500', 1_000_000);
    const c = g.s.companies.find((x) => x.status === 'listed' && x.cty === 'armelia')!;
    g.marketOrder(c.id, 'buy', 1);
    const ex = portfolioExposure(g.funds);
    expect(ex.direct).toBeGreaterThan(0);
    expect(ex.viaFunds).toBeCloseTo(2_000_000, -2);
    const sumCountry = [...ex.country.values()].reduce((a, x) => a + x, 0);
    expect(sumCountry).toBeCloseTo(ex.total, 0);
  });

  test('将来資産の試算：0%なら元本どおり、分配を受け取ると複利が弱まる', () => {
    const z = project({ initial: 0, monthly: 10_000, years: 10, annual: 0, fee: 0, distYield: 0, reinvest: true, inflation: 0 });
    expect(z[10].value).toBeCloseTo(1_200_000, 0);
    const a = project({ initial: 0, monthly: 10_000, years: 20, annual: 5, fee: 0.1, distYield: 2, reinvest: true, inflation: 2 });
    const b = project({ initial: 0, monthly: 10_000, years: 20, annual: 5, fee: 0.1, distYield: 2, reinvest: false, inflation: 2 });
    expect(a[20].value).toBeGreaterThan(b[20].value);
    expect(a[20].real).toBeLessThan(a[20].value);
  });

  test('モンテカルロ：元本割れの可能性もあり、分布は広がる', () => {
    const r = monteCarlo({ initial: 0, monthly: 10_000, years: 20, assets: [{ w: 1, mu: 0.06, sigma: 0.18 }], corr: [[1]], fee: 0.001, goal: 3_000_000, paths: 600 });
    expect(r.finalP10).toBeLessThan(r.finalP50);
    expect(r.finalP50).toBeLessThan(r.finalP90);
    expect(r.lossProb).toBeGreaterThan(0);
    expect(r.lossProb).toBeLessThan(0.5);
  });

  test('一括と積立の比較：同じ元本・期間で計算し、どちらが常に勝つわけでもない', () => {
    const g = mk(5);
    days(g, 480);
    const f = g.funds.fund('gac')!;
    const r = lumpVsDca(f, f.start, 240, 1_000_000)!;
    expect(r.length).toBe(4);
    for (const x of r) expect(x.invested).toBe(1_000_000);
    const w = lumpWinRate(f, 120)!;
    expect(w.n).toBeGreaterThan(10);
    expect(w.lumpWins).toBeGreaterThan(0);
    expect(w.lumpWins).toBeLessThan(1);
  }, 120000);
});

describe('セーブ', () => {
  test(`v8 のセーブを読み込むとファンドが追加され、既存の資産は変わらない（SAVE_VERSION ${SAVE_VERSION}）`, () => {
    const g = mk();
    days(g, 3);
    const raw = JSON.parse(JSON.stringify(deserialize(serialize(g.s))));
    delete raw.funds;
    raw.version = 8;
    const cash = raw.cash, hold = JSON.stringify(raw.holdings), comps = raw.companies.length;
    const g2 = new Game(raw);
    expect(g2.s.cash).toBe(cash);
    expect(JSON.stringify(g2.s.holdings)).toBe(hold);
    expect(g2.s.companies.length).toBe(comps);
    expect(Object.keys(g2.s.funds!.funds).length).toBe(FUND_DEFS.length);
    expect(g2.funds.navNow('gac')).toBeCloseTo(LAUNCH_NAV, 0);
  });

  test('保有・積立設定・履歴は保存して読み込める', () => {
    const g = mk();
    g.funds.buy('gac', 500_000);
    g.funds.createPlan({ enabled: true, freq: 'daily', amount: 20_000, start: g.day + 1, items: [{ t: 'fund', id: 'bond', w: 100 }], goal: 1e9 });
    days(g, 10);
    const g2 = new Game(deserialize(serialize(g.s)));
    expect(g2.funds.st.hold.gac.u).toBeCloseTo(g.funds.st.hold.gac.u, 9);
    expect(g2.funds.st.plans[0]).toEqual(g.funds.st.plans[0]);
    expect(g2.funds.st.runs.length).toBe(g.funds.st.runs.length);
    expect(g2.funds.navNow('gac')).toBeCloseTo(g.funds.navNow('gac'), 1);
    expect(g2.totalAssets()).toBeCloseTo(g.totalAssets(), -2);
  });
});

describe('積立の個別株購入は連打対策の対象外', () => {
  test('同じ銘柄を買う積立が毎日・複数あっても、連打対策で弾かれない', () => {
    const g = new Game(newState('normal', 31), new SeededRng(2));
    expect(g.guardMs).toBeGreaterThan(0); // 実際のゲームと同じ設定
    g.s.cash = 5e6;
    const fs = g.funds;
    const c = g.s.companies.find((x) => x.status === 'listed' && x.price < 5000)!;
    const base = { mode: 'fixed' as const, amount: 30_000, freq: 'daily' as const, start: g.day + 1, enabled: true };
    fs.createPlan({ ...base, name: 'A', items: [{ t: 'stock', id: c.id, w: 100 }] });
    fs.createPlan({ ...base, name: 'B', items: [{ t: 'stock', id: c.id, w: 100 }] });
    for (let i = 0; i < 3 * 8; i++) g.step();
    const runs = fs.st.runs;
    expect(runs.length).toBe(6);
    for (const r of runs) { expect(r.amt).toBeGreaterThan(0); expect(r.items[0].q).toBeGreaterThan(0); }
  });
});

describe('積立に回さずに残す現金（運転資金）', () => {
  const rec = (rev: number, cogs: number, fixed: number) => ({ d: 0, rev, cogs, waste: 0, wages: fixed * 0.5, rent: fixed * 0.25, util: fixed * 0.1, logi: fixed * 0.1, maint: fixed * 0.03, other: fixed * 0.02, income: 0, cust: 0, lost: 0, units: 0, sat: 0, slots: [] });
  test('黒字のコンビニでは、仕入れ（売上原価）を除いた固定費の3日分だけを残す', () => {
    const g = new Game(newState('normal', 31), new SeededRng(2));
    g.s.conv.chainHistory = Array.from({ length: 7 }, () => rec(720_000, 460_000, 160_000));
    g.s.cash = 2_000_000;
    expect(g.reserveBreakdown().store).toBe(480_000);
    expect(g.funds.planCash()).toBe(2_000_000 - 480_000);
    // 毎月3万円の積立は見送られずに実行される
    const fs = g.funds;
    fs.createPlan({ name: 'P', mode: 'fixed', amount: 30_000, freq: 'daily', start: g.day + 1, enabled: true, items: [{ t: 'fund', id: 'gac', w: 100 }] });
    for (let i = 0; i < 8; i++) g.step();
    expect(fs.st.runs[0]?.status).toBe('ok');
  });
  test('赤字のときは赤字額の3日分も残す', () => {
    const g = new Game(newState('normal', 31), new SeededRng(2));
    g.s.conv.chainHistory = Array.from({ length: 7 }, () => rec(100_000, 80_000, 100_000));
    expect(g.reserveBreakdown().store).toBe((100_000 + 80_000) * 3);
  });
});
