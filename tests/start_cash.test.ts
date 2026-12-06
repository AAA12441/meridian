// 開始資金の選択（v17）と旧セーブの移行
import { describe, expect, test } from 'vitest';
import { Game, newState, SAVE_VERSION } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { checksum, deserialize, serialize } from '../src/engine/save';
import { START_OPTIONS } from '../src/engine/data';

describe('開始資金', () => {
  test('選択肢は100万・5,000万・3億円', () => {
    expect(START_OPTIONS.map((o) => o.cash)).toEqual([1_000_000, 50_000_000, 300_000_000]);
  });

  for (const o of START_OPTIONS) test(`${o.name}で始めると現金・資産の推移・最高資産がその額から始まる`, () => {
    const s = newState('normal', 5, 'standard', o.cash);
    expect(s.cash).toBe(o.cash);
    expect(s.startCash).toBe(o.cash);
    expect(s.assetHistory[0].v).toBe(o.cash);
    expect(s.stats.peakAssets).toBe(o.cash);
  });

  test('3億円で始めても、到達の実績（500万〜1億円）は自動で解除されない。称号の昇格演出も出ない', () => {
    const g = new Game(newState('normal', 5, 'standard', 300_000_000), new SeededRng(1));
    const events: string[] = [];
    g.on((e) => { if (e.type === 'rank' || e.type === 'achievement') events.push(e.type + ':' + ((e as { id?: string }).id ?? '')); });
    for (let i = 0; i < 8 * 3; i++) g.step();
    expect(g.s.achievements['rank-5m']).toBeUndefined();
    expect(g.s.achievements['rank-100m']).toBeUndefined();
    expect(events.filter((x) => x.startsWith('rank'))).toEqual([]);
  });

  test('乱数の列は開始資金で変わらない（企業・株価の初期状態が同じ）', () => {
    const a = newState('normal', 9, 'standard', 1_000_000), b = newState('normal', 9, 'standard', 300_000_000);
    expect(b.companies.map((c) => c.price)).toEqual(a.companies.map((c) => c.price));
    expect(b.rngState).toEqual(a.rngState);
  });

  test('開始資金の項目がない旧セーブ（v21）は100万円で始めたものとして読み込む', () => {
    const g = new Game(newState('normal', 3), new SeededRng(1));
    for (let i = 0; i < 8; i++) g.step();
    const d = deserialize(serialize(g.s)) as any;
    delete d.startCash; d.version = 21;
    const raw = JSON.stringify(d);
    const text = JSON.stringify({ app: 'kabu-casino', version: 21, savedAt: Date.now(), checksum: checksum(raw), data: '@@' }).replace('"@@"', raw);
    const st = deserialize(text);
    expect(st.version).toBe(SAVE_VERSION);
    expect(st.startCash).toBe(1_000_000);
    expect(st.cash).toBe(g.s.cash);
  });
});
