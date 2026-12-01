// 投資戦略の長期比較（1・5・10・20・30・50年）。STRAT_LONG=1 のときだけ実行（約8分）。
// 同じ世界（シード）の中で、各戦略を仮想の口座として同時に追いかける（プレイヤーの現金・保有は使わない）。
// ・ファンドは基準価額と実際の分配（分配金の現金受取 or 再投資）で評価
// ・個別株は開始時に均等に買って保有し続け、権利落ち日の1株配当（その日の為替）を受け取る。上場廃止は倒産なら0、TOB・合併は精算価格
// ・税金・売買手数料は含めない（戦略どうしの比較用）
import { expect, test } from 'vitest';
import { writeFileSync, mkdirSync } from 'node:fs';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { divMetrics, yieldNow } from '../src/engine/dividends';
import type { Company } from '../src/engine/types';

const ENV: Record<string, string | undefined> = (globalThis as any).process?.env ?? {};
const RUN = ENV.STRAT_LONG === '1';
const YEARS = [1, 5, 10, 20, 30, 50];
const SEEDS = (ENV.SEEDS ?? '1,2,3').split(',').map(Number);
const BUDGET = 10_000_000;

interface FundAcc { kind: 'fund'; id: string; u: number; cash: number; reinvest: boolean; lastDist: number }
interface StockAcc { kind: 'stock'; pos: { id: string; sh: number }[]; cash: number; reinvest: boolean; seen: Set<string> }
type Acc = FundAcc | StockAcc;

const STRATS: { k: string; name: string; make: (g: Game) => Acc }[] = [
  { k: 'allworld', name: '全世界株式（gac）', make: (g) => fund(g, 'gac', false) },
  { k: 'largecap', name: 'アルメリア大型株（a500）', make: (g) => fund(g, 'a500', false) },
  { k: 'hdstock', name: '高配当株15銘柄（配当は現金）', make: (g) => stocks(g, highDiv(g), false) },
  { k: 'hdreinv', name: '高配当株15銘柄（配当を再投資）', make: (g) => stocks(g, highDiv(g), true) },
  { k: 'hdetf', name: '世界高配当株ETF（hdv・現金受取）', make: (g) => fund(g, 'hdv', false) },
  { k: 'hdetfre', name: '世界高配当株ETF（hdv・再投資）', make: (g) => fund(g, 'hdv', true) },
  { k: 'divgrowth', name: '配当成長株ETF（dgr）', make: (g) => fund(g, 'dgr', true) },
  { k: 'growth', name: 'グロース株15銘柄', make: (g) => stocks(g, growthPicks(g), true) },
  { k: 'bond', name: '世界債券（bond・再投資）', make: (g) => fund(g, 'bond', true) },
];

function fund(g: Game, id: string, reinvest: boolean): FundAcc {
  const f = g.funds.fund(id)!;
  return { kind: 'fund', id, u: BUDGET / g.funds.navNow(id), cash: 0, reinvest, lastDist: f.dists[0]?.d ?? -1 };
}
function stocks(g: Game, list: Company[], reinvest: boolean): StockAcc {
  const each = BUDGET / list.length;
  return { kind: 'stock', pos: list.map((c) => ({ id: c.id, sh: each / c.price })), cash: 0, reinvest, seen: new Set() };
}
const listed = (g: Game) => g.s.companies.filter((c) => c.status === 'listed' && c.price * c.shares > 3e11);
function highDiv(g: Game) {
  return listed(g).filter((c) => divMetrics(c, g.fxOf(c)).safety >= 40).sort((a, b) => yieldNow(b, g.fxOf(b)) - yieldNow(a, g.fxOf(a))).slice(0, 15);
}
function growthPicks(g: Game) {
  return listed(g).filter((c) => c.margin > 0.05).sort((a, b) => b.growth - a.growth).slice(0, 15);
}

function valueOf(g: Game, a: Acc): number {
  if (a.kind === 'fund') return a.u * g.funds.navNow(a.id) + a.cash;
  let v = a.cash;
  for (const p of a.pos) { const c = g.company(p.id); if (c && c.status !== 'delisted') v += p.sh * c.price; }
  return v;
}

function daily(g: Game, a: Acc) {
  const day = g.day;
  if (a.kind === 'fund') {
    const f = g.funds.fund(a.id)!;
    const d = f.dists[0];
    if (d && d.d !== a.lastDist && d.d <= day) {
      a.lastDist = d.d;
      const amt = a.u * d.per;
      if (a.reinvest) a.u += amt / g.funds.navNow(a.id); else a.cash += amt;
    }
    return;
  }
  for (const p of a.pos) {
    if (p.sh <= 0) continue;
    const c = g.company(p.id);
    if (!c || c.status === 'delisted') {
      // 上場廃止の精算
      const log = (g.s.delistedLog ?? []).find((x) => x.id === p.id);
      const settle = !log || log.reason === 'bankrupt' ? 0 : log.price;
      a.cash += p.sh * settle;
      p.sh = 0;
      continue;
    }
    const nx = c.dv?.next;
    const key = `${c.id}@${nx?.ex}`;
    if (nx && nx.ex === day && !a.seen.has(key)) {
      a.seen.add(key);
      const amt = p.sh * (nx.per + (nx.sp ?? 0)) * g.fxOf(c);
      if (a.reinvest) p.sh += amt / c.price; else a.cash += amt;
    }
  }
}

test.skipIf(!RUN)('投資戦略の長期比較（1〜50年、税・手数料なし）', () => {
  const out: Record<string, Record<string, Record<number, { mult: number; cagr: number; income: number }>>> = {};
  const winners = new Set<string>();
  const t0 = Date.now();
  for (const seed of SEEDS) {
    const g = new Game(newState('normal', seed), new SeededRng(seed * 7 + 1));
    g.s.cash = 1e9;
    for (let i = 0; i < 8 * 2; i++) g.step(); // ファンドの設定を待つ
    const accs = STRATS.map((s) => ({ s, a: s.make(g) }));
    const start = g.day;
    out[seed] = {};
    for (const { s } of accs) out[seed][s.k] = {};
    let yi = 0;
    while (yi < YEARS.length) {
      const d0 = g.day;
      while (g.day === d0) g.step();
      for (const { a } of accs) daily(g, a);
      const y = (g.day - start) / 240;
      if (y >= YEARS[yi]) {
        let best = '', bv = -1;
        for (const { s, a } of accs) {
          const v = valueOf(g, a);
          const mult = v / BUDGET;
          out[seed][s.k][YEARS[yi]] = { mult: Math.round(mult * 1000) / 1000, cagr: Math.round((Math.pow(Math.max(1e-9, mult), 1 / YEARS[yi]) - 1) * 10000) / 10000, income: Math.round(a.cash) };
          if (mult > bv) { bv = mult; best = s.k; }
        }
        winners.add(best);
        yi++;
      }
    }
  }
  mkdirSync('docs/sim', { recursive: true });
  writeFileSync('docs/sim/strategy_long.json', JSON.stringify({ seeds: SEEDS, years: YEARS, budget: BUDGET, strategies: STRATS.map((s) => ({ k: s.k, name: s.name })), result: out, sec: Math.round((Date.now() - t0) / 1000) }, null, 1));
  // 表（年率）
  for (const y of YEARS) {
    const line = STRATS.map((s) => {
      const vals: number[] = SEEDS.map((sd: number) => out[sd][s.k][y].cagr);
      return `${s.k}=${(vals.reduce((a: number, b: number) => a + b, 0) / vals.length * 100).toFixed(1)}%`;
    }).join(' ');
    console.log(`${y}年 ${line}`);
  }
  console.log('勝った戦略', [...winners].join(','));
  for (const seed of SEEDS) for (const s of STRATS) for (const y of YEARS) expect(Number.isFinite(out[seed][s.k][y].mult), `${seed}/${s.k}/${y}`).toBe(true);
  // どの戦略も常に勝つわけではない（シード・期間で勝者が入れ替わる）
  expect(winners.size).toBeGreaterThanOrEqual(2);
}, 3_600_000);
