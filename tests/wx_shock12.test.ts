// 経済ショックの強制テスト（v12）：同じシードの基準ケースと比べ、短期（1か月）・中期（6か月）・長期（3年）の影響を記録する。
// 通常プレイの発生確率とは無関係（確率的イベントは止める）。SHOCK_OUT を指定すると結果を JSON に書き出す。
import { describe, expect, test } from 'vitest';
import { writeFileSync } from 'node:fs';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { stepEconomy, stepScheduled } from '../src/engine/news';
import type { CountryId, CountryState, IndustryId } from '../src/engine/wx/types';

const ENV = (globalThis as any).process?.env ?? {};
function mk(seed = 21) {
  const s = newState('normal', seed);
  const g = new Game(s, new SeededRng(seed));
  g.guardMs = 0;
  s.wx!.quiet = true;
  return g;
}
function run(g: Game, days: number) {
  const s = g.s;
  for (let i = 0; i < days; i++) {
    const d = Math.floor(s.tick / 8) + 1;
    s.tick = d * 8;
    stepEconomy(s, g.rng); stepScheduled(s, g.rng, d); g.wx.day(d);
    for (let k = 0; k < 8; k++) g.wx.tick();
  }
}
const C = (g: Game, id: CountryId) => g.wx.country(id);
function snap(c: CountryState) {
  const m = c.mx!;
  return { gap: c.gap, growth: c.growth, infl: c.infl, core: m.core, rate: c.rate, unemp: c.unemp, stk: c.stk, hpi: c.hpi, npl: m.npl, std: m.std, spread: m.spread, loans: m.loans, util: m.util, y10: m.yc[4], foodI: m.foodI, energyI: m.energyI, pot: c.pot, debt: c.debt, cD: m.cD, iD: m.iD };
}
type Snap = ReturnType<typeof snap>;
const diff = (a: Snap, b: Snap) => Object.fromEntries(Object.keys(a).map((k) => {
  const x = (a as any)[k], y = (b as any)[k];
  const rel = ['stk', 'hpi', 'loans', 'foodI', 'energyI'].includes(k);
  return [k, Math.round((rel ? (x / y - 1) * 100 : x - y) * 100) / 100];
})) as Record<keyof Snap, number>;

interface Scenario { id: string; name: string; target: CountryId; apply: (g: Game) => void; check: (r: { short: Record<string, number>; mid: Record<string, number>; long: Record<string, number> }, extra: Record<string, number>) => void; extra?: (shock: Game, base: Game) => Record<string, number> }

const SCENARIOS: Scenario[] = [
  { id: 'oil50', name: '原油価格50%上昇', target: 'eisen',
    apply: (g) => { const c = g.wx.commodity('crude'); c.price *= 1.5; c.inv = 25; },
    check: (r) => { expect(r.mid.energyI).toBeGreaterThan(0.5); expect(r.mid.infl).toBeGreaterThan(0); } },
  { id: 'rate3', name: '政策金利3ポイント上昇', target: 'eisen',
    apply: (g) => { C(g, 'eisen').rate += 3; },
    check: (r) => { expect(r.short.y10).toBeGreaterThan(0); expect(r.mid.gap).toBeLessThan(0); expect(r.mid.hpi).toBeLessThan(0); } },
  { id: 'food20', name: '食料供給20%減少', target: 'indra',
    apply: (g) => { for (const id of ['wheat', 'rice'] as const) { const c = g.wx.commodity(id); c.shock -= 20; c.price *= 1.25; c.inv = Math.min(c.inv, 30); } },
    check: (r) => { expect(r.mid.foodI).toBeGreaterThan(0); expect(r.mid.infl).toBeGreaterThan(0); } },
  { id: 'chips', name: '半導体需要の急増', target: 'suikai',
    apply: (g) => { for (const id of ['memory', 'foundry', 'chipdesign'] as IndustryId[]) { const s = g.wx.industry(id); s.shock += 25; s.g += 20; } },
    check: (_r, x) => { expect(x.foundryG_short).toBeGreaterThan(0); },
    extra: (sh, b) => ({ foundryG_short: sh.wx.industry('foundry').g - b.wx.industry('foundry').g, foundryCap: (sh.wx.industry('foundry').cap / b.wx.industry('foundry').cap - 1) * 100 }) },
  { id: 'credit', name: '銀行の融資縮小', target: 'eisen',
    apply: (g) => { const m = C(g, 'eisen').mx!; m.std = 1.8; m.cap -= 3; },
    check: (r) => { expect(r.mid.loans).toBeLessThan(0); expect(r.mid.gap).toBeLessThan(0); } },
  { id: 'house30', name: '不動産価格30%下落', target: 'albion',
    apply: (g) => { const c = C(g, 'albion'); c.hpi *= 0.7; c.hpiMom = -25; },
    check: (r) => { expect(r.mid.npl).toBeGreaterThan(0); expect(r.mid.gap).toBeLessThan(0); } },
  { id: 'partner', name: '主要貿易国（アルメリア）の景気後退', target: 'maplia',
    apply: (g) => { g.s.wx!.quiet = false; g.wx.force('recession_major', 'armelia'); g.s.wx!.quiet = true; const c = C(g, 'armelia'); c.mx!.cD -= 3; c.mx!.iD -= 8; },
    check: (r) => { expect(r.mid.gap).toBeLessThan(0); } },
  { id: 'labor', name: '労働人口の減少', target: 'eisen',
    apply: (g) => { const c = C(g, 'eisen'); c.popG = -1.5; const m = c.mx!; m.coh = m.coh.map((x, i) => (i >= 1 && i <= 3 ? x * 0.9 : x)); c.pop = m.coh.reduce((a, b) => a + b, 0); },
    check: (r) => { expect(r.long.pot).toBeLessThan(0); } },
  { id: 'tech', name: '新技術（AI）の急速普及', target: 'armelia',
    apply: (g) => { g.s.wx!.quiet = false; g.wx.force('ai_revolution', 'armelia'); g.s.wx!.quiet = true; },
    check: (_r, x) => { expect(x.aiG_mid).toBeGreaterThan(0); },
    extra: (sh, b) => ({ aiG_mid: sh.wx.industry('ai').g - b.wx.industry('ai').g, dcG: sh.wx.industry('datacenter').g - b.wx.industry('datacenter').g }) },
];

describe('経済ショックの強制テスト（v12）', () => {
  const report: any[] = [];
  for (const sc of SCENARIOS) {
    test(sc.name, () => {
      const base = mk(), shock = mk();
      run(base, 30); run(shock, 30);
      sc.apply(shock);
      const res: any = {};
      let extra: Record<string, number> = {};
      const steps: [string, number][] = [['short', 20], ['mid', 100], ['long', 600]];
      for (const [k, d] of steps) {
        run(base, d); run(shock, d);
        res[k] = diff(snap(C(shock, sc.target)), snap(C(base, sc.target)));
        if (sc.extra) extra = { ...extra, ...Object.fromEntries(Object.entries(sc.extra(shock, base)).map(([a, v]) => [a.replace('_short', '').replace('_mid', '') + (k === 'short' ? '_short' : k === 'mid' ? '_mid' : '_long'), Math.round(v * 100) / 100])) };
        for (const v of Object.values(res[k])) expect(Number.isFinite(v as number)).toBe(true);
      }
      report.push({ id: sc.id, name: sc.name, target: sc.target, ...res, extra });
      if (ENV.SHOCK_OUT) writeFileSync(ENV.SHOCK_OUT, JSON.stringify(report, null, 1));
      sc.check(res, extra);
    }, 120_000);
  }
  test.skipIf(!ENV.SHOCK_OUT)('結果の書き出し', () => { writeFileSync(ENV.SHOCK_OUT, JSON.stringify(report, null, 1)); });
});
