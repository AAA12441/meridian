import { expect, test } from 'vitest';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { FX_SENS, worldState } from '../src/engine/world';

const mk = (seed = 3) => { const g = new Game(newState('normal', seed), new SeededRng(1)); g.guardMs = 0; return g; };

test('国際ニュース：世界経済エンジンから定期的に発生し、中央銀行の会合・指標・為替が動く', () => {
  const g = mk();
  const fx0 = worldState(g.s).fx;
  for (let i = 0; i < 8 * 120; i++) g.step();
  const all = g.s.news.filter((n) => n.kind === 'world');
  console.log('world news', all.length, all.slice(0, 5).map((n) => n.title));
  expect(all.length).toBeGreaterThan(20);
  expect(all.some((n) => n.cat === 'policy' && n.title.includes('AFR'))).toBe(true);  // アルメリアの中央銀行
  expect(all.some((n) => n.data && n.data.label.includes('消費者物価'))).toBe(true); // 予想と結果のある指標
  const w = worldState(g.s);
  expect(w.fx).not.toBe(fx0);
  expect(Math.abs(w.fx / g.wx.country('armelia').fx - 1)).toBeLessThan(0.01); // 表示用の為替はエンジンの値と一致（日次同期のため日中の変動分だけずれる）
  expect(w.fx).toBeGreaterThan(90);
  expect(w.fx).toBeLessThan(220);
  // 実在の国名・機関名は使わない
  for (const n of all) expect(/米国|中国|日銀|FOMC|ドル円|WHO/.test(n.title + n.body)).toBe(false);
  for (const c of g.s.companies) expect(Number.isFinite(c.price)).toBe(true);
});

test('円安は輸出株にプラス、輸入・内需株にマイナスの影響', () => {
  const g = mk(5);
  for (let i = 0; i < 8; i++) g.step();
  for (const c of g.s.companies) c.pendingShock = 0;
  const before = new Map(g.s.companies.map((c) => [c.id, c.pendingShock]));
  // アルム高・円安へ動かして1日進める（為替の変化は翌日の処理で国内企業に反映される）
  const a = g.wx.country('armelia');
  a.fx *= 1.05;
  const day = g.day;
  while (g.day === day) g.step();
  const home = (sec: string) => g.s.companies.filter((c) => c.sector === sec && (!c.cty || c.cty === 'mizuho'));
  const sum = (xs: { id: string; pendingShock: number }[]) => xs.reduce((s, c) => s + c.pendingShock - (before.get(c.id) ?? 0), 0);
  expect(sum(home('robotics'))).toBeGreaterThan(sum(home('food')));
  expect(FX_SENS.semi).toBeGreaterThan(0);
  expect(FX_SENS.energy).toBeLessThan(0);
});

test('架空国家の通貨記号に実在の通貨記号を使わない（自国の円とアルムの独自記号を除く）', async () => {
  const { COUNTRY_DEFS } = await import('../src/engine/wx/countries');
  const real = ['$', '€', '£', '₹', '₩', '₽', '﷼', '₫', '₺', '₡', '₣', 'ƒ', 'kr', 'Rp', 'R$', 'S$', 'A$', 'C$', 'Fr', 'zł', '元', '₪', '฿', '₱'];
  for (const c of COUNTRY_DEFS) if (c.id !== 'mizuho') expect(real.includes(c.ccy.sym)).toBe(false);
  expect(new Set(COUNTRY_DEFS.map((c) => c.ccy.sym)).size).toBe(COUNTRY_DEFS.length);
});
