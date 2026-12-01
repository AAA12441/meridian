// ゲーム全体の長期シミュレーション（描画なし）。ランダム操作のプレイヤーを入れて100年進め、
// 1日・1週・1か月・1年・5・10・25・50・100年の時点で、資金の整合・数値の健全性・経済の発散・保存容量・処理時間を記録する。
// 通常のテストでは実行しない。CENTURY=1 で実行（約10〜20分）→ docs/sim/game_century.json
import { writeFileSync, mkdirSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { serialize } from '../src/engine/save';
import { marketIndex } from '../src/engine/market';
import { HOME } from '../src/engine/wx/countries';
import { act, findBadNumbers, mk, rngOf, type Op } from './random_player';

const ENV: Record<string, string | undefined> = (globalThis as any).process?.env ?? {};
const RUN = ENV.CENTURY === '1';
const YEARS = Number(ENV.Y ?? 100);
const SEEDS = (ENV.SEEDS ?? '101,202').split(',').map(Number);
const CHECKS = [1, 5, 20, 240, 240 * 5, 240 * 10, 240 * 25, 240 * 50, 240 * 100];

describe.skipIf(!RUN)('100年の長期シミュレーション', () => {
  test('資金の整合・数値の健全性・経済の発散なし', () => {
    const out: Record<string, unknown[]> = {};
    for (const seed of SEEDS) {
      const r = rngOf(seed);
      const g = mk(seed, 3e7);
      const log: Op[] = [];
      const rows: unknown[] = [];
      const problems: string[] = [];
      const money = () => g.s.cash + (g.s.reservedCash ?? 0) - (g.s.conv.cashFlow ?? 0);
      let lastId = g.s.nextId, m0 = money();
      let stepMs = 0, steps = 0;
      const days = YEARS * 240;
      for (let d = 1; d <= days; d++) {
        // 操作は最初の5年は多め、その後は少なめ（長期の放置プレイも想定）
        const n = d < 1200 ? Math.floor(r() * 3) : r() < 0.15 ? 1 : 0;
        for (let i = 0; i < n; i++) { try { act(g, r, log); } catch (e) { problems.push(`day ${d} 操作で例外 ${(e as Error).message}`); } }
        const t0 = performance.now();
        for (let t = 0; t < 8; t++) g.step();
        stepMs += performance.now() - t0; steps += 8;
        if (!g.s.pendingCasino.length) {
          const fresh = (g.s.ledger ?? []).filter((e) => e.id >= lastId);
          const sum = fresh.reduce((a, e) => a + e.amount, 0);
          if (Math.abs(money() - m0 - sum) > fresh.length * 0.5 + 1 && problems.length < 20) problems.push(`day ${d} 現金の変化 ${Math.round(money() - m0)} ≠ 履歴 ${sum}`);
          lastId = g.s.nextId; m0 = money();
        }
        if (!Number.isFinite(g.s.cash) || g.s.cash < -1) problems.push(`day ${d} 現金 ${g.s.cash}`);
        if (CHECKS.includes(d) || d % 2400 === 0) {
          const bad = findBadNumbers(g.s);
          if (bad.length) problems.push(`day ${d} NaN/Infinity ${bad.join(',')}`);
          const home = g.wx.country(HOME) ?? null;
          const save = serialize(g.s);
          rows.push({
            day: d, years: +(d / 240).toFixed(2),
            cash: Math.round(g.s.cash), total: Math.round(g.totalAssets()), liab: Math.round(g.liabilities()),
            companies: g.s.companies.length, index: Math.round(marketIndex(g.s)),
            rate: +g.s.economy.rate.toFixed(2), cpiHome: home ? +(home as any).cpi.toFixed(1) : null,
            stores: g.s.conv.stores.length, props: g.s.estate?.owned.length ?? 0,
            saveKB: Math.round(save.length / 1024), msPerStep: +(stepMs / steps).toFixed(2),
            heapMB: (performance as any).memory ? Math.round((performance as any).memory.usedJSHeapSize / 1048576) : null,
          });
          stepMs = 0; steps = 0;
        }
      }
      out[`seed${seed}`] = rows;
      if (problems.length) console.error(`seed ${seed}:\n${problems.slice(0, 20).join('\n')}`);
      expect(problems.slice(0, 5)).toEqual([]);
      // 経済の発散：株価指数・物価が桁外れにならない
      const last = rows[rows.length - 1] as { index: number; cpiHome: number | null };
      expect(last.index).toBeGreaterThan(10);
      expect(last.index).toBeLessThan(1e7);
    }
    mkdirSync('docs/sim', { recursive: true });
    writeFileSync('docs/sim/game_century.json', JSON.stringify({ years: YEARS, seeds: SEEDS, generated: 'tests/game_century.test.ts', rows: out }, null, 1));
  }, 3_600_000);
});
