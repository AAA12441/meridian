// 総合監査（v12.3）で見つけた不具合の再現テスト。修正前は失敗し、修正後は通る
import { describe, expect, test } from 'vitest';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { testFlags } from '../src/engine/features';
// v20.2：このファイルにはコンビニ経営（画面からは外した）の店舗を使う試験があるため、エンジンを有効にして動かす
testFlags.conv = true;

const mk = (seed = 7, cash = 1e8) => { const g = new Game(newState('normal', seed), new SeededRng(seed + 1)); g.guardMs = 0; g.s.cash = cash; return g; };

describe('競馬', () => {
  test('枠連を買った後の取消で出走頭数が9→8になったら、枠連は全額返還（以前は払戻も返還もなく全損）', () => {
    let checked = 0;
    for (const seed of [3, 5, 8, 13]) {
      const g = mk(seed);
      // 9頭立てで発売中のレースを探す
      let race;
      for (let d = 0; d < 40 && !race; d++) {
        race = g.s.racing!.races.find((r: any) => r.st === 1 && r.e && g.racing.starters(r) === 9 && !g.racing.closed(r));
        if (!race) for (let i = 0; i < 8; i++) g.step();
      }
      if (!race) continue;
      const frames = [...new Set(race.e!.map((x) => x.f))];
      const res = g.racing.buy([{ raceId: race.id, spec: { t: 'wak', m: 'box', sel: [frames] }, unit: 100 }]);
      expect(res.ok).toBe(true);
      const tk = res.tickets[0];
      const stake = tk.tot;
      // 同じ枠に2頭いる馬を取り消す（枠連の組番自体は残る）
      const dupFrame = frames.find((f) => race!.e!.filter((x) => x.f === f).length > 1)!;
      const i = race.e!.findIndex((x) => x.f === dupFrame);
      race.e![i].sc = 1; race.npc![i] = 0;
      for (let k = 0; k < 8 * 6 && tk.st === 0; k++) g.step();
      expect(tk.st).not.toBe(0);
      expect(tk.ret).toBe(stake);
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
  });
});

describe('競馬の着差表示', () => {
  test('「同着」は同じ着順の馬だけ（着順が違うのに同着と表示しない）', () => {
    let pairs = 0;
    for (const seed of [1, 2, 3]) {
      const g = mk(seed);
      for (let i = 0; i < 8 * 120; i++) g.step();
      for (const r of g.s.racing!.races as any[]) {
        if (!r.res?.rk || !r.res?.mg) continue;
        r.e.forEach((_: unknown, i: number) => {
          if (r.res.mg[i] !== '同着') return;
          pairs++;
          // 同着の馬には、同じ着順の馬がもう1頭いる
          expect(r.res.rk.filter((x: number) => x === r.res.rk[i]).length).toBeGreaterThan(1);
        });
      }
    }
    expect(pairs).toBeGreaterThanOrEqual(0);
  }, 120_000);
});

import { maxYears } from '../src/engine/estate';
describe('不動産ローン', () => {
  const step1 = (g: Game) => { for (let i = 0; i < 8; i++) g.step(); };
  const setup = () => {
    const g = mk(12, 30_000_000);
    const p = g.estate.genProp(g.day, 'oneroom', 'residential'); g.estate.st.market.push(p);
    expect(g.estate.buy(p.id, { bank: 'wangan', kind: 'fixed', years: Math.min(25, maxYears(p, 'wangan', g.day)), down: 0.2 }).ok).toBe(true);
    return { g, l: g.estate.st.loans[0] };
  };
  for (const left of [1, 2]) test(`最終回付近の延滞を返すと、元本を二重に払わず残高0で完済（残り${left}回）`, () => {
    const { g, l } = setup();
    l.months = l.paidMonths + left;
    if (left === 2) l.payment = 1_500_000;
    g.s.cash = 0;
    const pm = l.paidMonths;
    while (l.paidMonths === pm) step1(g);
    const debt = g.estate.liabilities();
    g.s.cash = 100_000_000;
    const ids = new Set((g.s.ledger ?? []).map((e) => e.id));
    for (let k = 0; k < 80 && g.estate.st.loans.includes(l); k++) step1(g);
    expect(g.estate.st.loans.includes(l)).toBe(false);
    expect(l.balance).toBeGreaterThanOrEqual(-1);
    const paid = -(g.s.ledger ?? []).filter((e) => !ids.has(e.id) && e.cat === 'loan').reduce((a, e) => a + e.amount, 0);
    // 払った額は、延滞時点の負債＋その後の利息・遅延損害金の範囲（二重払いなら負債の約2倍になる）
    expect(paid).toBeLessThan(debt * 1.1);
  });
  test('最終回を2回延滞して延滞分を返すと、ローンは完済になり競売されない', () => {
    const { g, l } = setup();
    l.months = l.paidMonths + 1;
    for (let k = 0; k < 2; k++) { g.s.cash = 0; const pm = l.paidMonths; while (l.paidMonths === pm) step1(g); }
    const debt = g.estate.liabilities();
    g.s.cash = 100_000_000;
    const c0 = g.s.cash;
    expect(g.estate.payOverdue(l.id).ok).toBe(true);
    expect(c0 - g.s.cash).toBeLessThan(debt * 1.05);
    expect(g.estate.liabilities()).toBeGreaterThanOrEqual(0);
    expect(g.estate.st.loans.includes(l)).toBe(false);
    for (let m = 0; m < 4; m++) { const d0 = g.day; while (g.day < d0 + 20) step1(g); }
    expect(g.estate.st.owned.length).toBe(1);
    expect(g.estate.st.stats.auctions ?? 0).toBe(0);
  });
});

describe('仕事', () => {
  test('経済的自立の前に「退職して専念」しても、退職金は自己都合と同じ（退職→復帰→再就職で2倍にならない）', () => {
    const g = mk(5, 1e7);
    const c = g.career;
    // 正社員・退職金制度あり・勤続5年の職を作る
    for (let i = 0; i < 8 * 3; i++) g.step();
    const l = g.s.career!.listings.find((x: any) => x.type === 'full');
    expect(l).toBeTruthy();
    const L = l as any;
    (g.s.career as any).job = { emp: L.emp, name: L.name, cty: L.cty, city: L.city, job: L.job, type: 'full', traits: { ...L.traits, benefits: ['退職金制度'] },
      base: L.base, rank: 0, rankSince: g.day, start: g.day - 240 * 5, eval: 55, raisedYear: 0, promoChecked: g.day };
    const quitRate = c.severance('quit');
    expect(quitRate).toBeGreaterThan(0);
    const before = g.s.cash;
    c.retire();
    const got = (g.s.ledger ?? []).filter((e) => e.label.startsWith('退職金')).reduce((a, e) => a + e.amount, 0);
    expect(got).toBe(quitRate);
    expect(g.s.cash - before).toBeGreaterThanOrEqual(quitRate);
  });
});

describe('配当落ち', () => {
  // 権利落ち日をまたいで1ティックだけ保有したときの「配当＋値動き」の平均が、権利落ちのない銘柄と同じくらいであること
  // （以前は配当日に株価が下がらず、直前に買って直後に売るだけで配当分を確実に得られた）
  test('権利付き最終日に買って権利落ち日に売っても、配当込みの平均リターンは他の銘柄と同程度', () => {
    let exSum = 0, exN = 0, ctSum = 0, ctN = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const g = mk(seed);
      for (let d = 0; d < 60; d++) {
        while (g.s.tick % 8 !== 7) g.step();
        const tomorrow = g.day + 1;
        const list = g.s.companies.filter((c) => c.status === 'listed' && (c.dv?.dps ?? 0) > 0);
        const p0 = new Map(list.map((c) => [c.id, c.price]));
        const ex = new Map(list.filter((c) => c.dv!.next?.ex === tomorrow).map((c) => [c.id, (c.dv!.next!.per + (c.dv!.next!.sp ?? 0)) * g.fxOf(c)]));
        g.step();
        for (const c of list) {
          if (c.status !== 'listed') continue;
          const r = c.price / p0.get(c.id)! - 1;
          const per = ex.get(c.id);
          if (per !== undefined) { exSum += r + per / p0.get(c.id)!; exN++; } else { ctSum += r; ctN++; }
        }
      }
    }
    expect(exN).toBeGreaterThan(20);
    expect(Math.abs(exSum / exN - ctSum / ctN)).toBeLessThan(0.004);
  }, 180_000);
});

describe('税金', () => {
  test('現金0でファンドを利益確定しても、売却代金から源泉徴収される', () => {
    const g = mk(9, 10_000_000);
    expect(g.funds.buy('gac', 10_000_000).ok).toBe(true);
    g.s.cash = 0;
    const f = g.funds.fund('gac')!;
    for (const p of f.pos) g.company(p.id)!.price *= 1.1;
    const u = g.s.funds!.hold['gac'].u;
    const r = g.funds.sell('gac', u);
    expect(r.ok).toBe(true);
    const t = g.taxState();
    expect(t.withheld).toBeGreaterThan(150_000);
  });
  test('税の徴収で取引履歴に記録した額と現金の変化が一致する（現金が足りない場合も）', () => {
    const g = mk(9, 1000);
    const c0 = g.s.cash; const id0 = g.s.nextId;
    g.applyTax(1_000_000);
    const led = (g.s.ledger ?? []).filter((e) => e.id >= id0).reduce((a, e) => a + e.amount, 0);
    expect(g.s.cash - c0).toBe(led);
    expect(g.s.cash).toBeGreaterThanOrEqual(0);
  });
});

describe('合併と株式分割', () => {
  for (const who of ['into', 'target'] as const) test(`合併の発表後に${who === 'into' ? '存続会社' : '対象会社'}が分割しても、交換で受け取る価値は変わらない`, () => {
    const g = mk(4, 1e8);
    const list = g.s.companies.filter((c) => c.status === 'listed');
    const c = list[0], into = list[1];
    c.action = { kind: 'merger', announceDay: g.day, endDay: g.day + 15, intoId: into.id, acquirer: into.name, ratio: 0.5 } as any;
    g.s.holdings[c.id] = { shares: 1000, reserved: 0, cost: 1 };
    const value0 = 1000 * 0.5 * into.price;
    g.splitStock(who === 'into' ? into : c, 2);
    const cash0 = g.s.cash;
    (g as any).delist(c, 'merger');
    const h = g.s.holdings[into.id];
    const value1 = (h?.shares ?? 0) * into.price + (g.s.cash - cash0);
    expect(value1 / value0).toBeGreaterThan(0.98);
    expect(value1 / value0).toBeLessThan(1.02);
  });
});

import { Shoe, bjDeal, bjDealerPlay, bjStand, bjStandOutcome } from '../src/casino/cards';
describe('ブラックジャックの中断精算', () => {
  test('中断時の精算額は「その場でスタンドした結果」と同じで、実際の山札・ラウンドを変えない', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const shoe = new Shoe(6, new SeededRng(seed));
      const rd = bjDeal(shoe, 1000);
      if (rd.phase !== 'player') continue;
      const snap = JSON.stringify(rd); const rem = shoe.remaining;
      const v = bjStandOutcome(rd, shoe);
      expect(JSON.stringify(rd)).toBe(snap);
      expect(shoe.remaining).toBe(rem);
      bjStand(rd); bjDealerPlay(rd, shoe);
      expect(v).toBe(rd.results.reduce((a, x) => a + x.payout, 0));
    }
  });
});

import { checksum, deserialize, serialize } from '../src/engine/save';
import { SAVE_VERSION } from '../src/engine/game';
describe('セーブ形式14への移行', () => {
  test('旧セーブ（形式13・集計欄なし）を読み込むと、現金・店舗・取引履歴はそのままで集計欄が0で追加される', () => {
    const g = mk(3, 5e7);
    g.conv.openStore('standard' as any, 'residential' as any, { initialStock: true, hireStaff: true });
    for (let i = 0; i < 8 * 3; i++) g.step();
    const d = deserialize(serialize(g.s)) as any;
    delete d.conv.cashFlow;
    d.version = 13;
    const before = { cash: d.cash, stores: d.conv.stores.length, ledger: d.ledger.length };
    const raw = JSON.stringify(d);
    const text = JSON.stringify({ app: 'kabu-casino', version: 13, savedAt: Date.now(), checksum: checksum(raw), data: '@@' }).replace('"@@"', raw);
    const g2 = new Game(deserialize(text));
    expect(g2.s.version).toBe(SAVE_VERSION);
    expect(g2.s.cash).toBe(before.cash);
    expect(g2.s.conv.stores.length).toBe(before.stores);
    expect(g2.s.ledger!.length).toBe(before.ledger);
    expect(g2.s.conv.cashFlow).toBe(0);
  });
});

describe('コンビニの未払金', () => {
  test('現金が尽きた赤字チェーンを放置しても、未払金は際限なく増えない（赤字店の休業→売却）', () => {
    const g = mk(21, 2e7);
    for (const a of ['residential', 'office', 'industrial'] as const) g.conv.openStore('standard' as any, a as any, { initialStock: false, hireStaff: true });
    g.s.cash = 0;
    for (let i = 0; i < 8 * 365; i++) g.step();
    const limit = g.conv.creditLimit();
    expect(g.s.conv.arrears).toBeLessThan(Math.max(limit, 1) * 3 + 5_000_000);
    expect(Number.isFinite(g.totalAssets())).toBe(true);
  }, 120_000);
});

describe('バランス型ファンドと組入ファンドの分配金（v12.4）', () => {
  test('組入ファンド（世界債券）が分配しても、バランス型の評価額は分配分が流出せず変わらない', () => {
    const g = new Game(newState('normal', 77), new SeededRng(3));
    for (let i = 0; i < 8 * 3; i++) g.step();
    const fs = g.funds as any;
    const bond = fs.st.funds.bond;
    for (const id of ['bal', 'binc']) {
      const x = fs.st.funds[id].sub.find((y: any) => y.f === 'bond');
      expect(x.u).toBeGreaterThan(0);
    }
    bond.inc = bond.units * 50; // 1口あたり50円の分配原資（現金の一部）
    fs.dirty();
    const v0 = { bal: fs.value('bal'), binc: fs.value('binc') };
    const inc0 = fs.st.funds.binc.inc;
    fs.distribute(bond, g.day);
    fs.dirty();
    expect(fs.value('bal')).toBeCloseTo(v0.bal, -2);
    expect(fs.value('binc')).toBeCloseTo(v0.binc, -2);
    // 分配型のバランスインカムは、受け取った分を次の分配の原資に回す
    expect(fs.st.funds.binc.inc).toBeGreaterThan(inc0);
  });
});

import { COMPANY_SEEDS_EXTRA } from '../src/engine/data';
import { DIV_FOREIGN_SEEDS } from '../src/engine/wx/companies_div';
describe('セーブ形式15への移行（配当・高配当企業・配当ファンド）', () => {
  test('旧セーブ（形式14）を読み込むと、保有株・ファンド・積立・取得額・履歴・現金・企業IDはそのままで、配当の項目と新しい企業・ファンドが追加される', () => {
    const g = new Game(newState('normal', 88), new SeededRng(4));
    g.s.cash = 5e7;
    const home = g.s.companies.find((c) => c.ticker === 'LGPK')!;
    g.marketOrder(home.id, 'buy', 300);
    g.funds.buy('gac', 1_000_000);
    g.funds.buy('hdv', 300_000);
    const plan = g.funds.createPlan({ name: '毎月積立', mode: 'fixed', amount: 30_000, freq: 'monthly', dom: 5, items: [{ t: 'fund', id: 'gac', w: 100 }] } as any);
    expect(plan.ok).toBe(true);
    for (let i = 0; i < 8 * 25; i++) g.step();
    // 形式14の生データを作る：v12.4 で増えた企業・ファンド・配当の項目を取り除く
    const d = deserialize(serialize(g.s)) as any;
    const added = new Set([...COMPANY_SEEDS_EXTRA.map(([, r]) => r[0]), ...DIV_FOREIGN_SEEDS.map((x) => x.ticker)]);
    d.companies = d.companies.filter((c: any) => !added.has(c.ticker));
    for (const c of d.companies) { delete c.dv; delete c.peMul; }
    delete d.divEnt; delete d.divLog; delete d.divBook;
    for (const id of ['ahd', 'adq', 'ahy', 'mreit', 'geinc', 'gutil', 'binc']) delete d.funds.funds[id];
    d.version = 14;
    const before = {
      ids: d.companies.map((c: any) => c.id), prices: d.companies.map((c: any) => c.price), cash: d.cash,
      hold: JSON.stringify(d.holdings), fhold: JSON.stringify(d.funds.hold), plans: JSON.stringify(d.funds.plans), ledger: d.ledger.length, trades: d.funds.trades.length,
    };
    const raw = JSON.stringify(d);
    const text = JSON.stringify({ app: 'kabu-casino', version: 14, savedAt: Date.now(), checksum: checksum(raw), data: '@@' }).replace('"@@"', raw);
    const g2 = new Game(deserialize(text));
    expect(g2.s.version).toBe(SAVE_VERSION);
    expect(SAVE_VERSION).toBeGreaterThanOrEqual(15); // v16：アドバイザーの追加（tests/advisor.test.ts に移行テスト）
    expect(g2.s.companies.slice(0, before.ids.length).map((c) => c.id)).toEqual(before.ids);
    expect(g2.s.companies.slice(0, before.ids.length).map((c) => c.price)).toEqual(before.prices);
    expect(g2.s.cash).toBe(before.cash);
    expect(JSON.stringify(g2.s.holdings)).toBe(before.hold);
    expect(JSON.stringify(g2.s.funds!.hold)).toBe(before.fhold);
    expect(JSON.stringify(g2.s.funds!.plans)).toBe(before.plans);
    expect(g2.s.ledger!.length).toBe(before.ledger);
    expect(g2.s.funds!.trades.length).toBe(before.trades);
    // 追加：配当の項目・高配当企業・配当ファンド
    expect(g2.s.divEnt).toEqual([]);
    expect(g2.s.divBook).toBeTruthy();
    for (const c of g2.s.companies) if (c.status !== 'delisted') expect(c.dv, c.ticker).toBeTruthy();
    for (const t of added) expect(g2.s.companies.some((c) => c.ticker === t), t).toBe(true);
    for (const id of ['ahd', 'adq', 'ahy', 'mreit', 'geinc', 'gutil', 'binc']) expect(g2.s.funds!.funds[id], id).toBeTruthy();
    expect(new Set(g2.s.companies.map((c) => c.id)).size).toBe(g2.s.companies.length);
    // 続けて遊べて、配当を受け取れる
    for (let i = 0; i < 8 * 40; i++) g2.step();
    expect(g2.s.companies.every((c) => Number.isFinite(c.price) && c.price > 0)).toBe(true);
    expect((g2.s.divLog ?? []).length).toBeGreaterThan(0);
  });
});

// v24 総合監査で見つけた不具合の再現テスト
describe('v24 監査', () => {
  test('ETFの評価額が保存→読み込みで変わらない（1口あたりの株数が小さいと、小数4桁の丸めで評価額がずれていた）', async () => {
    const { deserialize, serialize } = await import('../src/engine/save');
    const { etfAssets } = await import('../src/engine/lco/etf');
    const g = new Game(newState('normal', 113), new SeededRng(1));
    g.guardMs = 0; g.decisionsOn = false; g.s.cash = 1e9;
    for (let i = 0; i < 8 * 3; i++) g.step();
    for (const id of Object.keys(g.s.etf!.f).slice(0, 12)) g.etfBuy(id, 5e7);
    const before = etfAssets(g.s);
    const g2 = new Game(deserialize(serialize(g.s)), new SeededRng(1));
    const after = etfAssets(g2.s);
    expect(Math.abs(after - before)).toBeLessThan(Math.max(5, before * 2e-7));
  });
});

describe('v24 監査（入力の検証）', () => {
  const mk = () => { const g = new Game(newState('normal', 5), new SeededRng(1)); g.guardMs = 0; g.decisionsOn = false; g.s.cash = 1e9; for (let i = 0; i < 16; i++) g.step(); return g; };
  test('不動産：ローンの条件が数値でないと、代金を払わずに物件を取得できていた', () => {
    const g = mk();
    const p = g.s.estate!.market[0];
    const cash = g.s.cash, n = g.s.estate!.owned.length;
    const r = g.estate.buy(p.id, { bank: 'mirai', kind: 'fixed', years: NaN, down: NaN });
    expect(r.ok).toBe(false);
    expect(g.s.estate!.owned.length).toBe(n);
    expect(g.s.cash).toBe(cash);
  });
  test('会社：人員削減の割合が NaN・Infinity だと会社の現金が NaN になっていた', () => {
    const g = mk();
    const f = g.firm.found({ name: '削減テスト', ind: 'restaurant', hq: '蒼都', capital: 1e8, founderPct: 1, emp: 20, units: 1, policy: 'stable', loan: 0, angel: 0 }).data!.firm;
    for (const v of [NaN, Infinity, -1, 0]) expect(g.firm.layoff(f, v).ok).toBe(false);
    expect(Number.isFinite(f.cash)).toBe(true);
    expect(g.firm.layoff(f, 1e9).ok).toBe(true); // 大きすぎる割合は上限（50%）に丸める
    expect(Number.isFinite(f.cash) && f.morale >= 0).toBe(true);
  });
  test('会社の倒産：個人保証の支払いが現金の端数で失敗しても「支払った」と記録されていた', () => {
    const g = mk();
    const f = g.firm.found({ name: '保証テスト', ind: 'restaurant', hq: '蒼都', capital: 1e8, founderPct: 1, emp: 5, units: 1, policy: 'stable', loan: 0, angel: 0 }).data!.firm;
    g.firm.borrow(f, 5e7, true);
    f.cash = 0; f.inv = 0; f.ar = 0; f.ppe = 0;
    g.s.cash = 1000.6;
    g.firm.bankrupt(f, 'テスト');
    const paid = g.firm.st.personal.guaranteePaid;
    expect(paid).toBeGreaterThan(0);
    expect(Math.abs(g.s.cash - (1000.6 - paid))).toBeLessThan(1e-6);
  });
});
