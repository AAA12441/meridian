// v19：コンビニ経営の長期検証（1年・5年・10年の自動シミュレーション）
// 利益が異常に高くならないか／赤字店舗が出るか／経費の二重計上がないか／セーブ・ロード／長期でも重くならないか
import { describe, expect, test } from 'vitest';
import { writeFileSync, mkdirSync } from 'node:fs';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { AREAS, CONTRACT_MAP, CONV_MODEL, STORE_TYPES, type AreaId, type ContractId, type StoreTypeId } from '../src/engine/conv/data';
import { cashProfit, netProfit, opProfit } from '../src/engine/conv/sim';
import { MONTH_DAYS, breakEven, profitDrivers, profitLadder, rateStore, sumDays } from '../src/engine/conv/report';
import { deserialize, serialize } from '../src/engine/save';
import { testFlags } from '../src/engine/features';
// v20.2：コンビニ経営は画面から外したが、残っている処理（店舗の計算・法人化・旧セーブの読み込み）を確かめるため、この試験だけエンジンを有効にして動かす
testFlags.conv = true;
// v39：終了したコンビニの長期の収益は、テーマ（v39）のない従来の経済の道筋で確かめる
testFlags.themesOff = true;

const report: Record<string, unknown> = {};
const PLAN: [StoreTypeId, AreaId, ContractId][] = [
  ['small', 'residential', 'C'], ['small', 'regional', 'A'], ['standard', 'residential', 'A'], ['standard', 'suburb', 'A'], ['standard', 'student', 'C'],
  ['standard', 'office', 'A'], ['standard', 'downtown', 'A'], ['standard', 'highway', 'A'], ['large', 'residential', 'A'], ['large', 'tourist', 'C'],
  ['urban', 'station', 'C'], ['urban', 'downtown', 'C'], ['small', 'industrial', 'C'], ['standard', 'upscale', 'A'], ['standard', 'nightlife', 'C'],
];
function chain(seed: number, manager = true) {
  const g = new Game(newState('normal', seed), new SeededRng(seed + 7));
  g.guardMs = 0;
  g.s.cash = 5e9;
  (g.conv as any).hqLevel = () => 5;
  for (const [t, a, c] of PLAN) { const r = g.conv.openStore(t, a, { initialStock: true, hireStaff: true, manager, contract: c }); if (!r.ok) throw new Error(r.error); r.store!.openedDay = -40; }
  return g;
}

describe('コンビニ経営：収益モデル', () => {
  test('営業利益は固定値ではなく、売上・契約・立地・経費から計算される', () => {
    const g = chain(3);
    for (let i = 0; i < 8 * 45; i++) g.step();
    for (const st of g.s.conv.stores) {
      const t = sumDays(st.history.slice(-20));
      // 営業利益＝売上−原価−チャージ−人件費−賃料−光熱費−廃棄−維持費−広告−決済手数料−減価償却−その他−物流費
      const manual = t.rev - t.cogs - (t.roy ?? 0) - t.wages - t.rent - t.util - t.waste - t.maint - (t.ads ?? 0) - (t.fee ?? 0) - (t.dep ?? 0) - (t.misc ?? 0) - t.logi;
      expect(opProfit(t)).toBeCloseTo(manual, 0);
      // 12種類の経費がすべて計上されている（Cタイプは賃料なし、無人店は人件費なし）
      for (const k of ['cogs', 'roy', 'util', 'dep', 'misc', 'fee', 'ads', 'maint'] as const) expect((t as any)[k]).toBeGreaterThan(0);
      if (CONTRACT_MAP[st.contract ?? 'A'].rent) expect(t.rent).toBeGreaterThan(0); else expect(t.rent).toBe(0);
      expect(t.wages).toBeGreaterThan(0);
      expect(t.night ?? 0).toBeGreaterThan(0);
      // チャージは売上総利益が基準（Aタイプは30%、Cタイプは36〜56%の段階制）
      const gross = t.rev - t.cogs, rate = (t.roy ?? 0) / gross;
      if ((st.contract ?? 'A') === 'A') expect(rate).toBeCloseTo(0.30, 2); else { expect(rate).toBeGreaterThan(0.355); expect(rate).toBeLessThan(0.565); }
      // 本部負担（光熱費の8割）：計上額は純額だけ
      expect(t.util).toBeLessThan((t.hq ?? 0));
      // 4つの利益は別の値
      const L = profitLadder(t);
      expect(L.owner).not.toBe(L.op);
      expect(L.after).toBeCloseTo(L.pre - L.interest - L.tax, 0);
      expect(L.owner).toBeCloseTo(L.after + L.dep - L.prin, 0);
    }
  }, 120000);
  test('開業ローン：自己資金が減り、月末に元利を返済、完済まで残高が減る。売却時は残債を返す', () => {
    const g = new Game(newState('normal', 5), new SeededRng(2));
    g.guardMs = 0; g.s.cash = 2e7;
    const cost = g.conv.openCost('standard', 'residential', 'A');
    const lt = g.conv.loanTerms(cost);
    const r = g.conv.openStore('standard', 'residential', { contract: 'A', loan: true, manager: true, initialStock: true, hireStaff: true });
    expect(r.ok).toBe(true);
    const st = r.store!;
    expect(st.loan!.bal).toBe(lt.principal);
    expect(lt.principal).toBeCloseTo(cost * CONV_MODEL.loanShare, -5);
    const a0 = g.totalAssets();
    void a0;
    for (let i = 0; i < 8 * 41; i++) g.step();
    expect(st.loan!.bal).toBe(lt.principal - lt.pay * 2);
    const paid = st.history.reduce((a, x) => a + (x.int ?? 0) + (x.prin ?? 0), 0);
    expect(paid).toBeGreaterThan(lt.pay * 2);
    const bal = st.loan!.bal, cash = g.s.cash, q = g.conv.saleQuote(st).total;
    g.conv.sellStore(st.id);
    expect(g.s.cash).toBeCloseTo(cash + q - bal, 0);
  });
  test('税金：月間の黒字にだけかかり、赤字は繰り越して差し引く', () => {
    const g = chain(4);
    for (let i = 0; i < 8 * 61; i++) g.step();
    const h = g.s.conv.chainHistory;
    const taxDays = h.filter((x) => (x.tax ?? 0) > 0);
    expect(taxDays.length).toBeGreaterThan(0);
    for (const x of taxDays) expect((x.d + 1) % MONTH_DAYS).toBe(0);   // 月末にだけ
    const m = h.filter((x) => x.d >= 40 && x.d < 60);
    const pre = m.reduce((a, x) => a + netProfit(x) - (x.int ?? 0), 0), tax = m.reduce((a, x) => a + (x.tax ?? 0), 0);
    if (pre > 0 && !(g.s.conv.lossCarry ?? 0)) expect(tax).toBeLessThanOrEqual(Math.round(pre * CONV_MODEL.taxRate) + 1);
  }, 120000);
  test('放置すると赤字が続き、営業停止になる', () => {
    const g = new Game(newState('normal', 6), new SeededRng(3));
    g.guardMs = 0; g.s.cash = 1e9;
    const st = g.conv.openStore('standard', 'office', { contract: 'A', hireStaff: true }).store!; // 仕入れをしない
    // v42：世界情勢（戦争の地理の重み）で経済の道筋が変わり、この種では閉店が約350日目→約790日目になった。放置で閉店する性質を確かめる試験なので期間を1,000日に
    for (let i = 0; i < 8 * 1000 && st.open; i++) g.step();
    expect(st.open).toBe(false);
    expect(g.s.conv.stats.closedLoss).toBeGreaterThan(0);
  }, 300000);
  test('ダッシュボードの集計：損益分岐点・評価・利益が変わった原因', () => {
    const g = chain(8);
    for (let i = 0; i < 8 * 60; i++) g.step();
    const h = g.s.conv.chainHistory;
    const cur = sumDays(h.slice(-20)), prev = sumDays(h.slice(-40, -20));
    const be = breakEven(cur, 20);
    expect(be.marginRate).toBeGreaterThan(0.05); expect(be.marginRate).toBeLessThan(0.3);
    expect(be.sales).toBeGreaterThan(0);
    const d = profitDrivers(cur, 20, prev, 20);
    // 原因の合計は、税引前利益（減価償却を含む）の変化とほぼ一致する
    const sum = d.reduce((a, x) => a + x.delta, 0), actual = netProfit(cur) / 20 - netProfit(prev) / 20;
    expect(Math.abs(sum - actual)).toBeLessThan(Math.max(3000, Math.abs(actual) * 0.15));
    expect(rateStore(600_000, 300_000).id).toBe('standard');
    expect(rateStore(300_000, -100_000).id).toBe('slump');
    expect(rateStore(1_200_000, 2_000_000).id).toBe('boom');
  }, 120000);
});

describe('コンビニ経営：自動シミュレーション（1年・5年・10年）', () => {
  for (const [years, seed] of [[1, 11], [5, 12], [10, 13]] as [number, number][]) {
    test(`${years}年・シード${seed}`, () => {
      const g = chain(seed);
      const days = years * 240;
      const perStore: Record<number, number[]> = {};
      let ledgerNet = 0, cashStart = g.s.cash, tFirst = 0, tLast = 0;
      const ledger0 = g.s.ledger?.length ?? 0;
      void ledger0; void ledgerNet; void cashStart;
      for (let d = 0; d < days; d++) {
        const t0 = performance.now();
        for (let k = 0; k < 8; k++) g.step();
        const dt = performance.now() - t0;
        if (d < 60) tFirst += dt; if (d >= days - 60) tLast += dt;
        if ((d + 1) % MONTH_DAYS === 0) for (const st of g.s.conv.stores) { const m = sumDays(st.history.slice(-MONTH_DAYS)); (perStore[st.id] ??= []).push(opProfit(m)); }
      }
      const c = g.s.conv;
      const rows = c.stores.map((st) => {
        const m = perStore[st.id] ?? [];
        const avg = m.reduce((a, b) => a + b, 0) / Math.max(1, m.length);
        const h = sumDays(st.history.slice(-60));
        return { name: `${st.type}/${st.area}/${st.contract}`, open: st.open, avgMonthlyOp: Math.round(avg), max: Math.round(Math.max(...m)), min: Math.round(Math.min(...m)), lossMonths: m.filter((x) => x < 0).length / Math.max(1, m.length), dailySales: Math.round(h.rev / 60 / c.priceLevel) };
      });
      const sold = PLAN.length - c.stores.length;
      console.log(`${years}y stores`, c.stores.length, 'closed', c.stores.filter((s) => !s.open).length, 'sold', sold, 'priceLevel', c.priceLevel.toFixed(2), 'ms/day first', (tFirst / 60).toFixed(1), 'last', (tLast / 60).toFixed(1));
      for (const r of rows) console.log('  ', r.name.padEnd(28), r.open ? '営業' : '停止', '日販', (r.dailySales / 1e4).toFixed(0) + '万', '月間営業利益 平均', (r.avgMonthlyOp / 1e4).toFixed(0) + '万', '最小', (r.min / 1e4).toFixed(0) + '万', '最大', (r.max / 1e4).toFixed(0) + '万', '赤字月', (r.lossMonths * 100).toFixed(0) + '%');
      // 利益が異常に高くならない：物価調整後、月間営業利益は売上の15%以内・1店舗あたり上限つき
      for (const st of c.stores) {
        const all = sumDays(st.history);
        if (all.rev > 0) expect(opProfit(all) / all.rev).toBeLessThan(0.15);
        for (const v of perStore[st.id] ?? []) expect(v / c.priceLevel).toBeLessThan(st.type === 'urban' ? 6_000_000 : st.type === 'large' ? 4_000_000 : 2_500_000);
      }
      // 赤字の店舗・赤字の月が実際に出る（立地や時期によって）。同時に、黒字の店舗もある
      const lossy = rows.filter((r) => r.lossMonths > 0.2 || !r.open).length + sold;
      expect(lossy).toBeGreaterThan(0);
      expect(rows.filter((r) => r.avgMonthlyOp > 0).length).toBeGreaterThan(rows.length * 0.3);
      // 標準的な店舗（住宅街・郊外）の日販は 35〜100万円の範囲
      for (const r of rows.filter((x) => x.open && /^standard\/(residential|suburb)/.test(x.name))) { expect(r.dailySales).toBeGreaterThan(350_000); expect(r.dailySales).toBeLessThan(1_000_000); }
      // 値がすべて有限・現金は負にならない
      expect(Number.isFinite(g.s.cash)).toBe(true); expect(g.s.cash).toBeGreaterThanOrEqual(0);
      for (const r of c.chainHistory) for (const v of [r.rev, r.cogs, r.wages, r.roy ?? 0, r.tax ?? 0]) expect(Number.isFinite(v) && v >= 0).toBe(true);
      // 長期でも重くならない：最後の60日の処理時間が、最初の60日の2.5倍以内。履歴は上限つき
      expect(tLast).toBeLessThan(tFirst * 2.5 + 200);
      expect(c.chainHistory.length).toBeLessThanOrEqual(720);
      for (const st of c.stores) expect(st.history.length).toBeLessThanOrEqual(120);
      expect(c.alerts.length).toBeLessThan(400);
      report[`y${years}`] = { stores: rows, sold, priceLevel: c.priceLevel, msPerDayFirst: Math.round(tFirst / 60 * 10) / 10, msPerDayLast: Math.round(tLast / 60 * 10) / 10 };
      if (years === 5) {
        // セーブ・ロード：読み込んだ状態から同じ結果が続く
        const text = serialize(g.s);
        // 2つのゲームを同時に動かすと共有のフックが後の方を指すので、1つずつ順に動かす
        const run = () => { const x = new Game(deserialize(text), new SeededRng(99)); x.guardMs = 0; for (let i = 0; i < 8 * 25; i++) x.step(); return { cash: x.s.cash, loans: x.s.conv.stores.map((s) => s.loan?.bal ?? 0), rev: x.s.conv.chainHistory[x.s.conv.chainHistory.length - 1].rev, news: x.s.news[0].title }; };
        const a = run(), b = run();
        expect(a).toEqual(b);
        report.saveMB = Math.round(text.length / 1e4) / 100;
      }
    }, 600000);
  }
  test('現金の動きと取引履歴の一致（二重計上なし）：毎日、現金の変化＝その日の取引履歴の合計', () => {
    const g = chain(21);
    g.conv.openStore('standard', 'suburb', { contract: 'A', loan: true, manager: true, initialStock: true, hireStaff: true });
    for (let i = 0; i < 8 * 3; i++) g.step();
    // 当日のコンビニの現金の動きは、日付が変わるときにまとめて取引履歴に記録される（未記録分は差し引く）
    const money = () => g.s.cash + (g.s.reservedCash ?? 0) - (g.s.conv.cashFlow ?? 0);
    let lastId = g.s.nextId, c0 = money();
    for (let d = 0; d < 65; d++) {
      for (let i = 0; i < 8; i++) g.step();
      const fresh = (g.s.ledger ?? []).filter((e) => e.id >= lastId);
      expect(Math.abs(money() - c0 - fresh.reduce((a, e) => a + e.amount, 0))).toBeLessThan(fresh.length * 0.5 + 1);
      lastId = g.s.nextId; c0 = money();
    }
    expect(cashProfit(g.s.conv.chainHistory[g.s.conv.chainHistory.length - 1])).not.toBeNaN();
  }, 120000);
  test('旧セーブ（契約・経費の内訳がない店舗）を読み込める', () => {
    const g0 = chain(31);
    for (let i = 0; i < 8 * 25; i++) g0.step();
    const st = JSON.parse(JSON.stringify(g0.s));
    for (const s of st.conv.stores) { delete s.contract; delete s.loan; delete s.mGross; delete s.mMonth; delete s.lossDays; for (const r of [...s.history, s.today]) for (const k of ['roy', 'ads', 'fee', 'dep', 'misc', 'hq', 'night', 'int', 'prin', 'tax']) delete r[k]; }
    for (const r of st.conv.chainHistory) for (const k of ['roy', 'ads', 'fee', 'dep', 'misc', 'hq', 'night', 'int', 'prin', 'tax']) delete r[k];
    delete st.conv.evSeed; delete st.conv.chainFx; delete st.conv.lossCarry;
    const g = new Game(st, new SeededRng(5));
    g.guardMs = 0;
    const n = g.s.conv.stores.length;
    for (let i = 0; i < 8 * 30; i++) g.step();
    expect(g.s.conv.stores.length).toBe(n);                 // 勝手に消えない
    expect(g.s.conv.stores[0].history[g.s.conv.stores[0].history.length - 1].roy).toBeGreaterThan(0); // 旧セーブの店舗は自己物件型（A）として続く
    expect(Number.isFinite(opProfit(sumDays(g.s.conv.chainHistory)))).toBe(true);
  }, 120000);
  test('結果の保存', () => {
    mkdirSync('docs/sim', { recursive: true });
    writeFileSync('docs/sim/conv_long.json', JSON.stringify({ model: CONV_MODEL, areas: AREAS.length, types: STORE_TYPES.length, ...report }, null, 1));
  });
});
