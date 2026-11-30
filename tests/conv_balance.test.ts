import { test } from 'vitest';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { AREAS, STORE_TYPES } from '../src/engine/conv/data';
import { opProfit } from '../src/engine/conv/sim';

function run(type: any, area: any, days = 90, seed = 1, manage = true) {
  const g = new Game(newState('normal', seed), new SeededRng(3));
  g.guardMs = 0;
  g.s.cash = 2e9;
  (g.conv as any).hqLevel = () => 5;
  const r = g.conv.openStore(type, area, { initialStock: true, hireStaff: true });
  if (!r.ok) throw new Error(r.error);
  const st = r.store!;
  st.autoDiscount = true;
  for (let i = 0; i < days * 8; i++) {
    g.step();
    if (manage && (g.s.tick % 8 === 1 || g.s.tick % 8 === 4)) { g.conv.forecastTargets(st, false); g.conv.orderToTargets(st, false, "standard", Infinity, true, g.s.tick % 8 === 4); }
  }
  const h = st.history.slice(10);
  const avg = (f: (x: any) => number) => h.reduce((a, x) => a + f(x), 0) / h.length;
  return { invest: st.invest, rev: avg((x) => x.rev), op: avg(opProfit), cust: avg((x) => x.cust), lost: avg((x) => x.lost), waste: avg((x) => x.waste), wages: avg((x) => x.wages), rent: avg((x) => x.rent), sat: st.satisfaction };
}

test('balance', () => {
  for (const t of STORE_TYPES) {
    const res = run(t.id, 'residential');
    console.log(t.id.padEnd(9), 'invest', (res.invest / 1e4).toFixed(0) + '万', 'rev', Math.round(res.rev), 'op', Math.round(res.op), 'payback', (res.invest / res.op).toFixed(0) + 'd', 'cust', Math.round(res.cust), 'lost', Math.round(res.lost), 'waste', Math.round(res.waste), 'wages', Math.round(res.wages), 'rent', Math.round(res.rent), 'sat', res.sat.toFixed(0));
  }
  for (const a of AREAS) {
    const res = run('standard', a.id);
    console.log('std', a.id.padEnd(11), 'rev', Math.round(res.rev), 'op', Math.round(res.op), 'payback', (res.invest / res.op).toFixed(0) + 'd', 'cust', Math.round(res.cust), 'lost', Math.round(res.lost));
  }
}, 120000);

test('mismanagement', () => {
  const a = run('standard', 'residential', 60, 2, false);
  console.log('UNMANAGED std', 'rev', Math.round(a.rev), 'op', Math.round(a.op));
});
