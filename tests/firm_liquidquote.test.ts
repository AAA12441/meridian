// v26.2：会社を清算する前の見積もり（実際の清算と同じ額・状態を変えない・上場中は清算できない）
import { expect, test } from 'vitest';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { liquidationQuote } from '../src/engine/firm/liquidquote';

const mk = () => { const g = new Game(newState('normal', 7), new SeededRng(1)); g.guardMs = 0; g.decisionsOn = false; g.s.cash = 5e9; return g; };
const found = (g: Game, founderPct = 1) => g.firm.found({ name: `清算テスト${g.s.nextId}`, ind: 'shipping' as never, hq: '蒼都', capital: 5e8, founderPct, emp: 3, units: 1, policy: 'stable', loan: 0, angel: founderPct < 1 ? 5e8 * (1 - founderPct) : 0 }).data?.firm;
const days = (g: Game, n: number) => { for (let i = 0; i < n * 8; i++) g.step(); };

test('見積もりの受取額＝清算で実際に増える現金。見積もりは状態を変えない', () => {
  const g = mk();
  const f = found(g)!; expect(f).toBeTruthy();
  days(g, 30);
  const snap = JSON.stringify(g.s);
  const q = liquidationQuote(g.firm, f);
  expect(JSON.stringify(g.s)).toBe(snap);
  expect(q.block).toBeUndefined();
  expect(q.vote.sure).toBe(true);
  expect(q.assets.reduce((a, x) => a + x.value, 0)).toBeCloseTo(q.recovery, 0);
  expect(q.myGets).toBeGreaterThan(0);
  const before = g.s.cash;
  expect(g.firm.liquidate(f).ok).toBe(true);
  expect(f.state).toBe('liquidated');
  expect(Math.abs(g.s.cash - before - q.myNet)).toBeLessThanOrEqual(1);
});

test('借入が返せないときは、個人保証の支払いを見積もりに出す（実際の支払いと同じ）', () => {
  const g = mk();
  const f = found(g)!;
  expect(g.firm.borrow(f, 3e8, true).ok).toBe(true);
  f.cash = 1e6; f.ap = 1e8; // 資金が尽きかけた状態
  const q = liquidationQuote(g.firm, f);
  expect(q.guarantee).toBeGreaterThan(0);
  expect(q.myGets).toBe(0);
  expect(q.repayRatio).toBeLessThan(1);
  expect(q.effects.some((e) => e.includes('個人保証'))).toBe(true);
  const before = g.s.cash;
  expect(g.firm.liquidate(f).ok).toBe(true);
  expect(Math.abs(g.s.cash - before - q.myNet)).toBeLessThanOrEqual(1);
  expect(q.myNet).toBeLessThan(0);
});

test('上場している会社は見積もりで止め、清算もしない', () => {
  const g = mk();
  const f = found(g)!;
  f.listing.status = 'listed';
  const q = liquidationQuote(g.firm, f);
  expect(q.block).toContain('非上場化');
  const r = g.firm.liquidate(f);
  expect(r.ok).toBe(false);
  expect(f.state).toBe('active');
});
