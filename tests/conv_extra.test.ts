import { expect, test } from 'vitest';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { netProfit } from '../src/engine/conv/sim';
import { testFlags } from '../src/engine/features';
// v20.2：コンビニ経営は画面から外したが、残っている処理（店舗の計算・法人化・旧セーブの読み込み）を確かめるため、この試験だけエンジンを有効にして動かす
testFlags.conv = true;

const mk = () => { const g = new Game(newState('normal', 31), new SeededRng(2)); g.guardMs = 0; g.s.cash = 1e9; (g.conv as any).hqLevel = () => 5; return g; };
const days = (g: Game, n: number) => { for (let i = 0; i < n * 8; i++) g.step(); };

test('販促キャンペーン：費用がかかり、期間中は客数が増え、再実施には間隔が必要', () => {
  const run = (camp: boolean) => {
    const g = mk();
    const st = g.conv.openStore('standard', 'residential', { initialStock: true, hireStaff: true, manager: true }).store!;
    st.openedDay = -100;
    days(g, 40);
    const c0 = g.s.cash;
    if (camp) {
      const cost = g.conv.campaignCost(st, { id: 'lottery', lift: 0.14, days: 7 } as any);
      expect(g.conv.runCampaign(st, 'lottery').ok).toBe(true);
      expect(g.s.cash).toBeCloseTo(c0 - cost, 0);
      expect(g.conv.runCampaign(st, 'point').ok).toBe(false); // 実施中は別企画不可
    }
    days(g, 7);
    const h = st.history.slice(-7);
    return { cust: h.reduce((a, r) => a + r.cust, 0), g, st };
  };
  const a = run(false), b = run(true);
  expect(b.cust).toBeGreaterThan(a.cust * 1.05);
  expect(b.g.conv.runCampaign(b.st, 'lottery').ok).toBe(false); // クールダウン中
});

test('季節企画は季節外に実施できない', () => {
  const g = mk();
  const st = g.conv.openStore('small', 'residential', { hireStaff: true }).store!;
  // 1日目は春
  expect(g.conv.runCampaign(st, 'ehomaki').ok).toBe(false);
  expect(g.conv.runCampaign(st, 'spring').ok).toBe(true);
});

test('ATM・デリバリー：手数料収入と追加売上が入る', () => {
  const g = mk();
  const st = g.conv.openStore('standard', 'residential', { initialStock: true, hireStaff: true, manager: true }).store!;
  st.openedDay = -100;
  expect(g.conv.upgrade(st, 'atm').ok).toBe(true);
  expect(g.conv.upgrade(st, 'atm').ok).toBe(false); // 1台まで
  expect(g.conv.upgrade(st, 'delivery').ok).toBe(true);
  days(g, 10);
  const r = st.history[st.history.length - 1];
  expect(r.income).toBeGreaterThan(r.cust * 2);
  expect(Number.isFinite(netProfit(r))).toBe(true);
});
