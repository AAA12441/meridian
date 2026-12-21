// v33：無限モード（旧セーブ・従来の新規ゲーム）の結果が、人生モードの導入前と一致することの検査
// tests/fixtures/endless_fp_v32.json は導入前（v32.0.0）のコードで同じ操作をして記録した値。
// v35：世界情勢の武力紛争の進行（armed.ts・独自の乱数）を変えたので、v35 の無限モードで記録し直した（人生モードの有無で変わらないことの検査は同じ）
// v42：戦争の地理の重み（Lv1〜3 の相手の選び方・発端）で世界情勢の道筋が変わったので、v42 の無限モードで記録し直した
// 記録し直す（導入前のコードで）：FP_OUT=tests/fixtures/endless_fp_v32.json npx vitest run tests/lifetime_endless_fp.test.ts
import { expect, test } from 'vitest';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { Game, newState } from '../src/engine/game';
import { deserialize, serialize } from '../src/engine/save';
import { SeededRng } from '../src/engine/rng';
import { testFlags } from '../src/engine/features';

// v39：この試験は「人生モードの導入で無限モードが変わっていない」ことを見る。v39 のテーマは無限モードを意図して変えるので止めて比べる
testFlags.themesOff = true;

function hire(g: Game) {
  const c = g.career as any;
  const L = c.st.listings.find((l: any) => !l.intern && l.type === 'full');
  if (!L) return false;
  c.st.apps.push({ id: 99_999, listing: L, stage: 'offer', offer: { rank: 0 }, next: 0, applied: 0 });
  return c.accept(99_999).ok;
}

function run(seed: number, days: number) {
  // 賭けの抽選用の乱数（通常は暗号論的乱数）も固定して、同じ結果になるようにする
  let g = new Game(newState('normal', seed), new SeededRng(seed * 7 + 1));
  g.guardMs = 0;
  const home = g.s.companies.find((c) => !c.cty || c.cty === 'mizuho')!;
  g.marketOrder(home.id, 'buy', 100);
  const hired = hire(g);
  for (let d = 0; d < days; d++) {
    for (let i = 0; i < 8; i++) g.step();
    // 途中で保存して読み込み直す（再読込で結果が変わらないこと）
    if (d === Math.floor(days / 2)) { g = new Game(deserialize(serialize(g.s)), new SeededRng(seed * 13 + 5)); g.guardMs = 0; }
  }
  const s = g.s;
  return {
    seed, hired, tick: s.tick, cash: Math.round(s.cash), total: Math.round(g.totalAssets()), rng: s.rngState, wx: s.wx?.rs, career: s.career?.rs,
    life: s.career?.life, living: s.career?.totals.living ?? 0, net: s.career?.totals.net, job: s.career?.job?.name ?? null,
    prices: s.companies.slice(0, 25).map((c) => Math.round(c.price * 100) / 100), ledgerN: (s.ledger ?? []).length,
    ledgerSum: Math.round((s.ledger ?? []).reduce((a, e) => a + e.amount, 0)), bankrupt: g.isBankrupt(),
    hasLt: 'lt' in s, mode: (s as any).mode ?? null,
  };
}

test('無限モード：導入前と同じシード・同じ操作で株価・資産・仕事・乱数・破産の判定が一致する', () => {
  const out = [run(3, 120), run(11, 120)];
  const file = (globalThis as any).process.env.FP_OUT;
  if (file) { writeFileSync(file, JSON.stringify(out, null, 1)); return; }
  const path = 'tests/fixtures/endless_fp_v32.json';
  expect(existsSync(path)).toBe(true);
  const base = JSON.parse(readFileSync(path, 'utf8'));
  for (let i = 0; i < out.length; i++) {
    const { hasLt, mode, ...cur } = out[i];
    const { hasLt: _h, mode: _m, ...b } = base[i];
    expect(cur).toEqual(b);
    expect(hasLt).toBe(false);
    expect(mode).toBe(null);
  }
}, 300_000);
