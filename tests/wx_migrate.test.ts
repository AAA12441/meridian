import { expect, test } from 'vitest';
import { Game, newState } from '../src/engine/game';
import { checksum, deserialize, serialize } from '../src/engine/save';

/** 世界経済の追加前（v7）のセーブを作る：海外企業・世界経済・企業の国／産業情報を取り除く */
function makeV7(seed: number) {
  const g = new Game(newState('normal', seed));
  g.s.cash = 5e6;
  const home = g.s.companies.find((c) => !c.cty || c.cty === 'mizuho')!;
  g.marketOrder(home.id, 'buy', 10);
  for (let i = 0; i < 8 * 5; i++) g.step();
  const d = deserialize(serialize(g.s)) as any; // 列形式のチャートを元に戻した生データ
  d.companies = d.companies.filter((c: any) => !c.cty || c.cty === 'mizuho');
  for (const c of d.companies) { delete c.cty; delete c.ind; delete c.cash; delete c.debt; delete c.equity; delete c.acts; }
  delete d.wx;
  d.version = 7;
  return { d, home };
}


test('v7 のセーブを読み込むと、既存の企業・保有株・現金はそのままで世界経済と海外企業が加わる', () => {
  const { d, home } = makeV7(31);
  const before = { ids: d.companies.map((c: any) => c.id), prices: d.companies.map((c: any) => c.price), cash: d.cash, hold: JSON.stringify(d.holdings) };
  const raw = JSON.stringify(d);
  const text = JSON.stringify({ app: 'kabu-casino', version: 7, savedAt: Date.now(), checksum: checksum(raw), data: '@@' }).replace('"@@"', raw);
  const st = deserialize(text);
  const g = new Game(st);
  // 既存の企業は id・株価とも変わらず、順番も先頭に残る
  expect(g.s.companies.slice(0, before.ids.length).map((c) => c.id)).toEqual(before.ids);
  expect(g.s.companies.slice(0, before.ids.length).map((c) => c.price)).toEqual(before.prices);
  expect(g.s.cash).toBe(before.cash);
  expect(JSON.stringify(g.s.holdings)).toBe(before.hold);
  expect(g.s.holdings[home.id].shares).toBe(10);
  // 世界経済と海外企業が加わる
  expect(g.s.wx).toBeTruthy();
  expect(g.s.wx!.countries.length).toBe(22);
  const foreign = g.s.companies.filter((c) => c.cty && c.cty !== 'mizuho');
  expect(foreign.length).toBeGreaterThan(100);
  expect(new Set(g.s.companies.map((c) => c.id)).size).toBe(g.s.companies.length);
  // 国内企業には産業が付与される（国は未設定＝瑞穂のまま）
  for (const c of g.s.companies.slice(0, before.ids.length)) { expect(c.cty ?? 'mizuho').toBe('mizuho'); expect(c.ind).toBeTruthy(); }
  // そのまま遊べる・保存し直せる
  for (let i = 0; i < 8 * 3; i++) g.step();
  expect(g.s.companies.every((c) => Number.isFinite(c.price) && c.price > 0)).toBe(true);
  const again = new Game(deserialize(serialize(g.s)));
  expect(again.s.companies.length).toBe(g.s.companies.length);
});

test('企業 id が重複した旧セーブは、後ろの企業の id を残して前の企業を付け替える（保有株は後ろの企業のまま）', () => {
  const g0 = new Game(newState('normal', 32));
  const s = JSON.parse(JSON.stringify(g0.s));
  const a = s.companies[0], b = s.companies[1];
  const oldId = b.id;
  a.id = oldId; // 重複を作る
  s.holdings = { [oldId]: { shares: 100, cost: 100 * b.price } };
  const g = new Game(s);
  const ids = g.s.companies.map((c) => c.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(g.s.companies[1].id).toBe(oldId);      // 後ろの企業が元の id
  expect(g.s.companies[0].id).not.toBe(oldId);  // 前の企業は新しい id
  expect(g.s.holdings[oldId].shares).toBe(100);
});
