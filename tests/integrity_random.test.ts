// ランダム操作プレイヤーによる整合性テスト（共通ウォレット・NaN・保存復元）
// 既定：3シード×120日（数十秒）。RANDOM_LONG=1 で 5シード×720日。
// 失敗時はシードと操作履歴（直近60件）を表示するので、同じシードで再現できる。
import { describe, expect, test } from 'vitest';
import { act, findBadNumbers, mk, reload, rngOf, type Op } from './random_player';

const ENV: Record<string, string | undefined> = (globalThis as any).process?.env ?? {};
const LONG = ENV.RANDOM_LONG === '1';
const SEEDS = LONG ? [11, 23, 37, 41, 59] : [11, 23, 37];
const DAYS = LONG ? 720 : 120;

describe('ランダム操作プレイヤー：共通ウォレットと状態の整合性', () => {
  for (const seed of SEEDS) {
    test(`seed ${seed}：${DAYS}日`, () => {
      const r = rngOf(seed);
      let g = mk(seed, [1e6, 3e7, 2e8][seed % 3]);
      const log: Op[] = [];
      const problems: string[] = [];
      let lastId = g.s.nextId;
      // 未記録のコンビニの現金の動き（日次でまとめて記録される）は差し引く
      const money = () => g.s.cash + (g.s.reservedCash ?? 0) - (g.s.conv.cashFlow ?? 0);
      let cash0 = money();
      const fail = (m: string) => { if (problems.length < 12) problems.push(`day ${g.day}: ${m}`); };
      for (let d = 0; d < DAYS; d++) {
        const n = Math.floor(r() * 4);
        for (let i = 0; i < n; i++) {
          try { act(g, r, log); } catch (e) { fail(`操作で例外: ${log[log.length - 1]?.op ?? '?'} ${(e as Error).message}`); }
        }
        for (let t = 0; t < 8; t++) {
          try { g.step(); } catch (e) { fail(`step で例外: ${(e as Error).stack?.split('\n').slice(0, 3).join(' | ')}`); break; }
        }
        // 1. 現金の変化＝取引履歴の合計（カジノの保留中は除く）
        if (!g.s.pendingCasino.length) {
          const fresh = (g.s.ledger ?? []).filter((e) => e.id >= lastId);
          const sum = fresh.reduce((a, e) => a + e.amount, 0);
          const dc = money() - cash0;
          if (Math.abs(dc - sum) > fresh.length * 0.5 + 1) fail(`現金の変化 ${Math.round(dc)} ≠ 取引履歴の合計 ${sum}（${fresh.length}件）`);
          lastId = g.s.nextId; cash0 = money();
        }
        // 2. 数値の健全性
        if (!Number.isFinite(g.s.cash)) fail(`現金が ${g.s.cash}`);
        if (g.s.cash < -1) fail(`現金がマイナス ${g.s.cash}`);
        const ta = g.totalAssets();
        if (!Number.isFinite(ta)) fail(`総資産が ${ta}`);
        if (d % 30 === 29) {
          const bad = findBadNumbers(g.s);
          if (bad.length) fail(`NaN/Infinity: ${bad.join(', ')}`);
        }
        // 3. 保存→読み込みで同じ状態
        if (d % 45 === 44 && !g.s.pendingCasino.length) {
          const before = { cash: g.s.cash, ta: g.totalAssets(), li: g.liabilities() };
          g = reload(g, seed);
          const after = { cash: g.s.cash, ta: g.totalAssets(), li: g.liabilities() };
          if (Math.abs(before.cash - after.cash) > 0.5) fail(`保存復元で現金が変化 ${before.cash} → ${after.cash}`);
          // 保存時に小数は4桁に丸める（save.ts の round4）。株価×株数などで数円の差は出うる
          if (Math.abs(before.ta - after.ta) > Math.max(10, Math.abs(before.ta) * 1e-7)) fail(`保存復元で総資産が変化 ${before.ta} → ${after.ta}`);
          if (Math.abs(before.li - after.li) > 1) fail(`保存復元で負債が変化 ${before.li} → ${after.li}`);
          lastId = g.s.nextId; cash0 = money();
        }
      }
      if (problems.length) {
        console.error(`seed ${seed} の問題:\n${problems.join('\n')}\n直近の操作:\n${log.slice(-60).map((o) => `${o.day} ${o.op} ${o.ok}`).join('\n')}`);
      }
      expect(problems).toEqual([]);
    }, LONG ? 600_000 : 180_000);
  }
});
