// 積立投資の長期シミュレーション（描画なし・ゲーム全体を進める）。結果は docs/sim/funds_long.json
// 通常のテストでは短い版だけを実行し、FUNDS_LONG=1 で 50年×2シード＋ショック試験を実行する。
import { writeFileSync, mkdirSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { fundStats, lumpWinRate, totalReturnSeries } from '../src/engine/funds/analytics';
import type { FundId } from '../src/engine/funds/defs';

const LONG = !!(globalThis as any).process?.env?.FUNDS_LONG;
const MONTHLY = 100_000;
const STRATS: { key: string; name: string; fund?: FundId; stock?: boolean }[] = [
  { key: 'gac', name: '全世界株式', fund: 'gac' },
  { key: 'a500', name: 'アルメリア大型株', fund: 'a500' },
  { key: 't100', name: 'テック・リーダーズ', fund: 't100' },
  { key: 'hdv', name: '世界高配当株', fund: 'hdv' },
  { key: 'bond', name: '世界債券', fund: 'bond' },
  { key: 'bal', name: 'グローバルバランス', fund: 'bal' },
  { key: 'stock', name: '個別株（国内最大手）', stock: true },
];

interface Checkpoint { years: number; strat: Record<string, { principal: number; value: number; multiple: number }>; funds: Record<string, { annual: number | null; vol: number | null; maxDd: number | null; nav: number }>; lumpWin: number | null; gacTop: { country: string; w: number }[]; gacChanged: number }

function runSeries(seed: number, years: number[], scenario?: string, force?: { day: number; id: string }[]) {
  const g = new Game(newState('normal', seed, scenario), new SeededRng(seed));
  g.guardMs = 0;
  g.s.cash = 1e13; // 資金の制約なし（各戦略が互いに影響しない）
  g.setTax(false);
  const big = g.s.companies.filter((c) => (!c.cty || c.cty === 'mizuho') && c.status === 'listed').sort((a, b) => b.price * b.shares - a.price * a.shares)[0];
  for (const s of STRATS) {
    const r = g.funds.createPlan({ name: s.name, enabled: true, freq: 'monthly', dom: 1, amount: MONTHLY, start: g.day + 1, items: [s.fund ? { t: 'fund', id: s.fund, w: 100 } : { t: 'stock', id: big.id, w: 100 }] });
    if (!r.ok) throw new Error(r.error);
  }
  for (const id of Object.keys(g.funds.st.funds)) if (g.funds.st.hold[id]) g.funds.setDistMode(id, 'reinvest');
  const initialPos = new Set(g.funds.fund('gac')!.pos.map((p) => p.id));
  const out: Checkpoint[] = [];
  let day = 0;
  const maxY = Math.max(...years);
  const t0 = performance.now();
  for (let y = 1; y <= maxY; y++) {
    for (let d = 0; d < 240; d++) {
      for (let k = 0; k < 8; k++) g.step();
      day++;
      for (const f of force ?? []) if (f.day === day) g.wx.force(f.id);
      // 分配金を再投資に（初回購入後に設定）
      if (day % 20 === 2) for (const id of Object.keys(g.funds.st.hold)) if (g.funds.st.hold[id].dist !== 'reinvest') g.funds.setDistMode(id, 'reinvest');
    }
    if (!years.includes(y)) continue;
    const strat: Checkpoint['strat'] = {};
    for (const s of STRATS) {
      const p = g.funds.st.plans.find((x) => x.name === s.name)!;
      const value = s.fund ? g.funds.holdingValue(s.fund) : (g.s.holdings[big.id]?.shares ?? 0) * (g.company(big.id)?.price ?? 0);
      strat[s.key] = { principal: p.invested, value, multiple: value / Math.max(1, p.invested) };
    }
    const funds: Checkpoint['funds'] = {};
    for (const id of Object.keys(g.funds.st.funds)) { const st = fundStats(g.funds, id); funds[id] = { annual: st.annual, vol: st.vol, maxDd: st.maxDd, nav: g.funds.navNow(id) }; }
    const gac = g.funds.fund('gac')!;
    const tot = g.funds.value('gac');
    const byC: Record<string, number> = {};
    for (const p of gac.pos) { const c = g.company(p.id); if (c) byC[c.cty ?? 'mizuho'] = (byC[c.cty ?? 'mizuho'] ?? 0) + p.sh * c.price / tot; }
    const now = new Set(gac.pos.map((p) => p.id));
    out.push({
      years: y, strat, funds,
      lumpWin: lumpWinRate(gac, Math.min(240 * 5, Math.floor(y * 240 / 2)))?.lumpWins ?? null,
      gacTop: Object.entries(byC).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([country, w]) => ({ country, w })),
      gacChanged: 1 - [...initialPos].filter((x) => now.has(x)).length / Math.max(1, initialPos.size),
    });
  }
  // 健全性
  for (const id of Object.keys(g.funds.st.funds)) {
    const tr = totalReturnSeries(g.funds.fund(id)!);
    for (const [, v] of tr) expect(Number.isFinite(v) && v > 0).toBe(true);
  }
  return { seed, scenario: scenario ?? 'standard', sec: (performance.now() - t0) / 1000, checkpoints: out };
}

const results: unknown[] = [];

describe('積立投資の長期シミュレーション', () => {
  test('1年（短い版）：すべての戦略が実行され、値が有限', () => {
    const r = runSeries(41, [1]);
    results.push(r);
    const cp = r.checkpoints[0];
    for (const s of Object.values(cp.strat)) { expect(s.principal).toBeGreaterThan(MONTHLY * 10); expect(Number.isFinite(s.value)).toBe(true); }
  }, 300000);

  test.skipIf(!LONG)('1・5・10・20・30・50年 × 2シード', () => {
    for (const seed of [51, 52]) {
      const r = runSeries(seed, [1, 5, 10, 20, 30, 50]);
      results.push(r);
      const last = r.checkpoints[r.checkpoints.length - 1];
      for (const id of ['gac', 'a500', 't100', 'hdv', 'bal', 'mzx'] as const) {
        const f = last.funds[id];
        expect(f.annual!).toBeGreaterThan(-0.06);   // 永久に下がり続けない
        expect(f.annual!).toBeLessThan(0.2);        // 永久に急上昇しない
        expect(f.maxDd!).toBeLessThan(-0.15);       // 50年で一度は大きく下がる
      }
      expect(last.funds.bond.vol!).toBeLessThan(last.funds.gac.vol!);
      expect(last.gacChanged).toBeGreaterThan(0.2);  // 構成銘柄が入れ替わる
      if (last.lumpWin !== null) { expect(last.lumpWin).toBeGreaterThan(0.05); expect(last.lumpWin).toBeLessThan(0.98); }
    }
  }, 1_800_000);

  test.skipIf(!LONG)('ショック：世界金融危機・インフレ・半導体バブル崩壊・ハイパーインフレのシナリオ（10年）', () => {
    for (const [scenario, force] of [['crisis', []], ['hyper', []], ['chipbubble', [{ day: 300, id: 'chip_glut' }]], ['standard', [{ day: 200, id: 'global_crisis' }, { day: 600, id: 'inflation_spike' }]]] as [string, { day: number; id: string }[]][]) {
      const r = runSeries(61, [1, 5, 10], scenario, force);
      results.push(r);
      for (const cp of r.checkpoints) for (const s of Object.values(cp.strat)) expect(Number.isFinite(s.value)).toBe(true);
    }
  }, 1_800_000);

  test('結果の保存', () => {
    if (!LONG) return;
    mkdirSync('docs/sim', { recursive: true });
    writeFileSync('docs/sim/funds_long.json', JSON.stringify(results));
  });
});
