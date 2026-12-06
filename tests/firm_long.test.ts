// 起業・企業経営の長期シミュレーション（描画なし・ゲーム全体を進める）。結果は docs/sim/firm_long.json
// 通常のテストでは1年の短い版だけを実行し、FIRM_LONG=1 で 1・5・10・30年×戦略×シードを実行する。
// 確認すること：いつも儲かるわけではない／上場が常に最適ではない／非上場でも成長できる／資産の分離（会社の現金を個人の資産に数えない）
// ／現金の変化と取引履歴の一致／異常な値（NaN・負の株数）がない／処理時間
import { writeFileSync, mkdirSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { metrics, needStaff } from '../src/engine/firm/model';
import { FIRM_IND } from '../src/engine/firm/industries';
import { startIpo } from '../src/engine/firm/ipo';
import type { Firm, FirmIndId } from '../src/engine/firm/types';
import { findBadNumbers } from './random_player';

const LONG = !!(globalThis as any).process?.env?.FIRM_LONG;

interface Strat { key: string; name: string; ind: FirmIndId; capital: number; loan: number; policy: 'stable' | 'growth' | 'margin'; vc?: boolean; ipo?: boolean; ceo?: boolean; reckless?: boolean; passive?: boolean }
const STRATS: Strat[] = [
  { key: 'boot', name: '自己資金・非上場（飲食店チェーン）', ind: 'restaurant', capital: 1e8, loan: 0, policy: 'stable' },
  { key: 'boot2', name: '自己資金・非上場（物流）', ind: 'logistics', capital: 40e8, loan: 0, policy: 'stable', ceo: true },
  { key: 'vc', name: 'VC調達→上場を目指す（SaaS）', ind: 'saas', capital: 6e8, loan: 0, policy: 'growth', vc: true, ipo: true, ceo: true },
  { key: 'reck', name: '借入で急拡大（AI開発）', ind: 'ai', capital: 3e8, loan: 6e8, policy: 'growth', reckless: true },
  { key: 'idx', name: '比較：起業せず6億円を全世界株式に投資', ind: 'saas', capital: 0, loan: 0, policy: 'stable', passive: true },
];
const START = 50e8;

interface Row { years: number; net: number; cash: number; firmValue: number; state: string; listed: boolean; stage: number; rev: number; op: number; pct: number; received: number; ledgerGap: number }

function money(g: Game) { return g.s.cash + (g.s.reservedCash ?? 0) - (g.s.conv.cashFlow ?? 0); }

function run(seed: number, st: Strat, years: number[]): { rows: Row[]; ms: number; bad: string[] } {
  const g = new Game(newState('normal', seed), new SeededRng(seed));
  g.guardMs = 0;
  g.s.cash = START;
  const rows: Row[] = [];
  let f: Firm | undefined;
  const t0 = Date.now();
  let gap = 0;
  if (st.passive) g.funds.buy('gac', 6e8);
  else {
    const r = g.firm.found({ name: `${st.key}社`, ind: st.ind, hq: '蒼都', capital: st.capital, founderPct: 1, emp: Math.ceil(FIRM_IND[st.ind].staff), units: 1, policy: st.policy, loan: st.loan, angel: 0 });
    expect(r.error).toBeUndefined();
    f = r.data!.firm;
    g.firm.setExecPay(f, st.capital >= 10e8 ? 150e4 : st.capital >= 3e8 ? 60e4 : 25e4);
  }
  const maxY = Math.max(...years);
  let cash0 = money(g), lastId = g.s.nextId;
  for (let day = 1; day <= maxY * 240; day++) {
    for (let i = 0; i < 8; i++) g.step();
    // 取引履歴の整合（毎日）：現金＋拘束金の変化＝その日に増えた取引履歴の合計
    const fresh = (g.s.ledger ?? []).filter((e) => e.id >= lastId).reduce((a, e) => a + e.amount, 0);
    gap = Math.max(gap, Math.abs(money(g) - cash0 - fresh));
    if (f && f.state === 'active' && day % 10 === 0) strategy(g, f, st, day);
    cash0 = money(g); lastId = g.s.nextId;
    if (years.includes(day / 240)) {
      const m = f ? metrics(f) : null;
      rows.push({
        years: day / 240, net: Math.round(g.totalAssets()), cash: Math.round(g.s.cash), firmValue: Math.round(f ? f.value : 0), state: f?.state ?? '—', listed: f?.listing.status === 'listed',
        stage: f ? g.firm.stage(f) : 0, rev: Math.round(m?.rev ?? 0), op: Math.round(m?.op ?? 0), pct: f ? g.firm.econPct(f) : 0, received: Math.round(g.firm.st.personal.received), ledgerGap: Math.round(gap),
      });
    }
  }
  const bad = findBadNumbers(g.s.firm);
  return { rows, ms: Date.now() - t0, bad };
}

/** 戦略ごとの操作（10日ごと） */
function strategy(g: Game, f: Firm, st: Strat, day: number) {
  const sim = g.firm;
  const d = FIRM_IND[f.ind];
  for (const x of [...f.decisions]) sim.resolve(f, x.id, x.def);
  for (const a of [...f.approvals]) sim.approve(f, a.id, !st.reckless || a.kind !== 'restructure');
  if (st.ceo && !f.mgrs.some((m) => m.role === 'ceo') && sim.stage(f) >= 2) { const c = sim.st.pool.find((m) => m.role === 'ceo'); if (c) { sim.hireMgr(f, c.id); sim.setDelegated(f, true); } }
  if (st.ipo && !f.mgrs.some((m) => m.role === 'cfo') && sim.stage(f) >= 2) { const c = sim.st.pool.find((m) => m.role === 'cfo'); if (c) sim.hireMgr(f, c.id); }
  if (!f.delegated) {
    const s = f.segs[0];
    f.empTarget = Math.ceil(needStaff(f));
    const reserve = st.reckless ? 1.1 : 2.2;
    if (!s.building.length && (s.units === 0 || s.op30 > 0 || st.reckless) && f.cash > d.unitCost * reserve + sim.minCash(f)) sim.buildUnit(f, s, true);
    if (st.reckless && f.cash < d.unitCost && sim.ctx()) sim.borrow(f, Math.min(d.unitCost * 2, 20e8), true);
    f.rdBudget = Math.max(metrics(f).rev, 3e7) * d.rd; f.adBudget = Math.max(metrics(f).rev, 3e7) * d.ad;
  }
  if (st.vc && day % 240 === 0 && f.listing.status === 'private' && !f.ipo && f.cash < d.unitCost * 3) sim.raise(f, 'vc', Math.min(sim.raiseOffer(f, 'vc').max, Math.max(5e8, f.value * 0.25)));
  if (st.ipo && f.listing.status === 'private' && !f.ipo && sim.stage(f) >= 3 && metrics(f).growth > 0.1) startIpo(sim, f, 'growth');
  // 黒字で現金が余れば配当（非上場・自己資金の戦略は配当で受け取る）
  if (!st.vc && day % 240 === 120 && metrics(f).net > 0) { const a = Math.min(sim.distributable(f) * 0.3, metrics(f).net * 0.3); if (a > 1e6) sim.payDividend(f, a); }
}

describe('企業経営の長期シミュレーション', () => {
  test(LONG ? '1・5・10・30年×戦略×3シード' : '1年×戦略（短い版）', () => {
    const years = LONG ? [1, 5, 10, 30] : [1];
    const seeds = LONG ? [3, 5, 8] : [3];
    const out: Record<string, Record<string, { rows: Row[]; ms: number }>> = {};
    for (const st of STRATS) {
      out[st.key] = {};
      for (const seed of seeds) {
        const r = run(seed, st, years);
        out[st.key][seed] = { rows: r.rows, ms: r.ms };
        expect(r.bad).toEqual([]);
        for (const row of r.rows) {
          expect(Number.isFinite(row.net)).toBe(true);
          expect(row.ledgerGap).toBeLessThanOrEqual(2);
          expect(row.pct).toBeGreaterThanOrEqual(0);
          expect(row.pct).toBeLessThanOrEqual(1 + 1e-9);
        }
      }
    }
    // 要約：戦略ごとの最終年の純資産（中央値）・倒産率・上場率
    const sum = STRATS.map((st) => {
      const last = Object.values(out[st.key]).map((x) => x.rows[x.rows.length - 1]);
      const nets = last.map((x) => x.net).sort((a, b) => a - b);
      return { key: st.key, name: st.name, medianNet: nets[Math.floor(nets.length / 2)], minNet: nets[0], maxNet: nets[nets.length - 1], bankrupt: last.filter((x) => x.state === 'bankrupt').length / last.length, listed: last.filter((x) => x.listed).length / last.length, ms: Math.round(Object.values(out[st.key]).reduce((a, x) => a + x.ms, 0) / seeds.length) };
    });
    console.log(sum.map((x) => `${x.name}: 純資産 中央値 ${(x.medianNet / 1e8).toFixed(1)}億円（${(x.minNet / 1e8).toFixed(1)}〜${(x.maxNet / 1e8).toFixed(1)}）・倒産 ${Math.round(x.bankrupt * 100)}%・上場 ${Math.round(x.listed * 100)}%・${x.ms}ms`).join('\n'));
    if (LONG) {
      mkdirSync('docs/sim', { recursive: true });
      writeFileSync('docs/sim/firm_long.json', JSON.stringify({ generated: 'tests/firm_long.test.ts (FIRM_LONG=1)', start: START, years, seeds, summary: sum, runs: out }, null, 1));
    }
  }, LONG ? 3_600_000 : 300_000);
});
