import { test } from 'vitest';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { AREAS, STORE_TYPES } from '../src/engine/conv/data';
import { opProfit, netProfit } from '../src/engine/conv/sim';
import { testFlags } from '../src/engine/features';
// v20.2：コンビニ経営は画面から外したが、残っている処理（店舗の計算・法人化・旧セーブの読み込み）を確かめるため、この試験だけエンジンを有効にして動かす
testFlags.conv = true;

export function runStore(type: any, area: any, days = 90, seed = 1, manage = true, contract: any = 'A') {
  const g = new Game(newState('normal', seed), new SeededRng(3));
  g.guardMs = 0;
  g.s.cash = 2e9;
  (g.conv as any).hqLevel = () => 5;
  const r = g.conv.openStore(type, area, { initialStock: true, hireStaff: true, contract });
  if (!r.ok) throw new Error(r.error);
  const st = r.store!;
  st.autoDiscount = true;
  for (let i = 0; i < days * 8; i++) {
    g.step();
    if (manage && (g.s.tick % 8 === 1 || g.s.tick % 8 === 4)) { g.conv.forecastTargets(st, false); g.conv.orderToTargets(st, false, "standard", Infinity, true, g.s.tick % 8 === 4); }
  }
  const h = st.history.slice(35);
  const avg = (f: (x: any) => number) => h.reduce((a, x) => a + f(x), 0) / Math.max(1, h.length);
  const fc = g.conv.forecast(type, area, contract);
  return { fcSales: fc.sales, fcProfit: fc.profit, invest: st.invest, rev: avg((x) => x.rev), gm: avg((x) => x.rev - x.cogs) / avg((x) => x.rev), op: avg(opProfit), net: avg(netProfit), cust: avg((x) => x.cust), lost: avg((x) => x.lost), waste: avg((x) => x.waste), wages: avg((x) => x.wages), rent: avg((x) => x.rent), roy: avg((x) => x.roy ?? 0), sat: st.satisfaction };
}
const man = (v: number) => (v / 1e4).toFixed(1) + '万';

test('balance', () => {
  for (const t of STORE_TYPES) {
    const res = runStore(t.id, 'residential');
    console.log(t.id.padEnd(9), 'invest', man(res.invest), '日販', man(res.rev), '粗利率', (res.gm * 100).toFixed(1), '月間営業利益', man(res.op * 20), '月間税引前', man(res.net * 20), '予測(日販/月利)', man(res.fcSales), man(res.fcProfit * 20), 'cust', Math.round(res.cust), 'lost', Math.round(res.lost), '単価', Math.round(res.rev / res.cust), 'waste', Math.round(res.waste), 'wages', Math.round(res.wages), 'rent', Math.round(res.rent), 'roy', Math.round(res.roy), 'sat', res.sat.toFixed(0));
  }
  for (const a of AREAS) {
    const res = runStore('standard', a.id);
    const u = runStore('urban', a.id);
    const c = runStore('standard', a.id, 90, 1, true, 'C');
    console.log('std', a.id.padEnd(11), '日販', man(res.rev), 'A月間営業利益', man(res.op * 20), 'C月間営業利益', man(c.op * 20), '予測A', man(res.fcSales), man(res.fcProfit * 20), 'lost', Math.round(res.lost), '｜都市型 日販', man(u.rev), '月利', man(u.op * 20));
  }
}, 400000);

test('mismanagement', () => {
  const a = runStore('standard', 'residential', 60, 2, false);
  console.log('UNMANAGED std', 'rev', Math.round(a.rev), 'op', Math.round(a.op));
});
