// v26.1：拠点を1つ建設する前の見積もり（実際の建設費と一致・内訳の合計・見込み・資金不足・状態を変えない）と、v26.0 の施設の除去
import { expect, test } from 'vitest';
import { Game, newState, SAVE_VERSION } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { checksum, deserialize, dropFacilities, serialize } from '../src/engine/save';
import { FIRM_IND, FIRM_INDS } from '../src/engine/firm/industries';
import { unitQuote } from '../src/engine/firm/unitquote';
import type { FirmIndId } from '../src/engine/firm/types';
import { convLinked } from '../src/engine/features';

const mk = () => { const g = new Game(newState('normal', 7), new SeededRng(1)); g.guardMs = 0; g.decisionsOn = false; g.s.cash = 1e13; return g; };
const found = (g: Game, ind: FirmIndId) => { const d = FIRM_IND[ind]; return g.firm.found({ name: '見積テスト' + ind, ind, hq: '蒼都', capital: d.unitCost * 4 + (d.fixed + d.staff * d.wage) * 6 + d.minCap, founderPct: 1, emp: Math.ceil(d.staff * 2), units: 1, policy: 'stable', loan: 0, angel: 0 }).data?.firm; };
const days = (g: Game, n: number) => { for (let i = 0; i < n * 8; i++) g.step(); };

test('すべての業種で見積もりが出て、内訳の合計＝実際の建設費。見積もりは状態を変えない', () => {
  let g = mk(), n = 0;
  for (const d of FIRM_INDS) {
    if (n++ % 8 === 0) g = mk(); // 1つのゲームで作れる会社の数には上限がある
    if (d.id === 'holding' || convLinked(d.id)) continue;
    const f = found(g, d.id); expect(f, d.id).toBeTruthy(); if (!f) continue;
    const s = f.segs[0];
    const snap = JSON.stringify(g.s.firm);
    const q = unitQuote(g.firm, f, s)!;
    expect(JSON.stringify(g.s.firm), d.id).toBe(snap);
    expect(q.cost, d.id).toBe(g.firm.unitCost(s));
    expect(q.parts.reduce((a, x) => a + x.amount, 0), d.id).toBe(q.cost);
    expect(q.parts.length).toBe(4);
    expect(q.scen.map((x) => x.name)).toEqual(['楽観', '標準', '悲観']);
    expect(q.scen[0].opMo).toBeGreaterThanOrEqual(q.scen[2].opMo);
    expect(q.revMo).toBeGreaterThan(0);
    expect(['低', '中', '高']).toContain(q.risk.level);
    expect(q.cashAfter).toBe(f.cash - q.cost);
  }
});

test('駐車場：見積もりどおりの額で建設でき、資金不足なら理由が出る', () => {
  const g = mk(); const f = found(g, 'parking')!; days(g, 30);
  const s = f.segs[0];
  const q = unitQuote(g.firm, f, s)!;
  expect(q.unitName).toBe('駐車場');
  expect(q.parts[2].name).toMatch(/精算機/);
  const c0 = f.cash, n0 = s.building.length;
  expect(g.firm.buildUnit(f, s).ok).toBe(true);
  expect(c0 - f.cash).toBe(q.cost);
  expect(s.building.length).toBe(n0 + 1);
  expect(s.building[s.building.length - 1].done).toBe(q.doneDay);
  f.cash = 1;
  const q2 = unitQuote(g.firm, f, s)!;
  expect(q2.block).toMatch(/足りません/);
  expect(g.firm.buildUnit(f, s).ok).toBe(false);
});

test('v26.0 の施設があるセーブ：施設の帳簿価額を会社の現金に戻して読み込む', () => {
  const g = mk(); const f = found(g, 'logistics')!;
  const env = JSON.parse(serialize(g.s));
  const ff = env.data.firm.firms.find((x: { id: string }) => x.id === f.id);
  const cash0 = ff.cash;
  ff.segs[0].fac = [{ id: 1, def: 'logistics.wh', land: 1e8, bldBook: 2e8, eqBook: 0.5e8 }];
  env.version = 29; env.checksum = checksum(JSON.stringify(env.data));
  const g2 = new Game(deserialize(JSON.stringify(env)), new SeededRng(1));
  const f2 = g2.firm.firm(f.id)!;
  expect((f2.segs[0] as unknown as { fac?: unknown }).fac).toBeUndefined();
  expect(f2.cash).toBeCloseTo(cash0 + 3.5e8, 0);
  expect(dropFacilities({ firm: { firms: [] } })).toBe(0);
  expect(SAVE_VERSION).toBeGreaterThanOrEqual(30);
});
