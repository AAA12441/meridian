import { expect, test } from 'vitest';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { AREAS, STORE_TYPES } from '../src/engine/conv/data';
import { netProfit, opProfit } from '../src/engine/conv/sim';
import { testFlags } from '../src/engine/features';
// v20.2：コンビニ経営は画面から外したが、残っている処理（店舗の計算・法人化・旧セーブの読み込み）を確かめるため、この試験だけエンジンを有効にして動かす
testFlags.conv = true;

function run(type: any, area: any, days = 90, seed = 1) {
  const g = new Game(newState('normal', seed), new SeededRng(3));
  g.s.cash = 2e9;
  (g.conv as any).hqLevel = () => 5;
  const st = g.conv.openStore(type, area, { initialStock: true, hireStaff: true, manager: true }).store!;
  for (let i = 0; i < days * 8; i++) g.step();
  const h = st.history.slice(10);
  const avg = (f: (x: any) => number) => h.reduce((a, x) => a + f(x), 0) / h.length;
  return { st, invest: st.invest + st.equipInvest, rev: avg((x) => x.rev), op: avg(opProfit), net: avg(netProfit), waste: avg((x) => x.waste), lost: avg((x) => x.lost), sat: st.satisfaction };
}

test('店長に任せるだけで黒字運営できる（開店直後から自動）', () => {
  for (const t of STORE_TYPES) {
    const r = run(t.id, 'residential');
    console.log('MGR', t.id.padEnd(9), 'rev', Math.round(r.rev), 'op', Math.round(r.op), 'net', Math.round(r.net), 'payback', Math.round(r.invest / r.net) + 'd', 'waste', Math.round(r.waste), 'lost', Math.round(r.lost), 'sat', r.sat.toFixed(0), 'staff', r.st.staff.length);
    expect(r.net).toBeGreaterThan(0);
  }
  for (const a of AREAS) {
    const r = run('small', a.id, 60, 2);
    console.log('MGR small', a.id.padEnd(11), 'net', Math.round(r.net), 'payback', Math.round(r.invest / r.net) + 'd');
  }
}, 180000);
