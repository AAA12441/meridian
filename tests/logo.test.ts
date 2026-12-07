// v20.1：企業ロゴの素材と自動判別
import { expect, test } from 'vitest';
import { FRAMES, MOTIFS, MOTIF_MAP } from '../src/engine/logo/motifs';
import { logoFor, pickMotif } from '../src/engine/logo/classify';
import { SUBINDS, INITIAL_COUNT, lcoDef } from '../src/engine/lco/catalog';
import { INDUSTRY_DEFS } from '../src/engine/wx';
import { FIRM_INDS } from '../src/engine/firm/industries';
import { SECTORS } from '../src/engine/data';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';

test('素材：図柄と枠のidは一意で、パスに不正な値がない', () => {
  expect(MOTIFS.length).toBeGreaterThanOrEqual(60);
  expect(new Set(MOTIFS.map((m) => m.id)).size).toBe(MOTIFS.length);
  expect(new Set(FRAMES.map((f) => f.id)).size).toBe(FRAMES.length);
  for (const m of MOTIFS) for (const p of m.parts) expect(p.d).toMatch(/^[MmLlHhVvCcSsQqTtAaZz0-9 .,-]+$/);
  for (const f of FRAMES) expect(f.d).not.toMatch(/NaN|undefined/);
});

test('判別：標準銘柄の84業種・世界の産業・起業の業種・セクターはすべて専用の図柄に結びつく', () => {
  for (const s of SUBINDS) { const r = pickMotif({ key: 'X', sub: s.id }); expect(r.by, s.id).toBe('sub'); expect(MOTIF_MAP[r.m.id]).toBeTruthy(); }
  for (const d of INDUSTRY_DEFS) expect(pickMotif({ key: 'X', ind: d.id }).by, d.id).toBe('ind');
  for (const d of FIRM_INDS) expect(pickMotif({ key: 'X', firm: d.id }).by, d.id).toBe('firm');
  for (const d of SECTORS) expect(pickMotif({ key: 'X', sector: d.id }).by, d.id).toBe('sector');
});

test('判別：社名から業種を読む（業種が分からない会社）', () => {
  const m = (name: string) => pickMotif({ key: 'X', name }).m.id;
  expect(m('帝都フィナンシャル・グループ')).toBe('columns');
  expect(m('瑞穂電信ホールディングス')).toBe('tower');
  expect(m('みなと製薬')).toBe('pill');
  expect(m('Northstar Bancorp')).toBe('columns');
  expect(m('ミナト・ホールディングス')).not.toBe('columns'); // 持株会社名だけでは決めない
  // 細かい業種は社名より優先（銀行という名前の飲食店は飲食）
  expect(pickMotif({ key: 'X', name: 'みらい銀行', firm: 'restaurant' }).m.id).toBe('bowl');
});

test('同じ会社は必ず同じロゴ。全銘柄に付き、見た目の組み合わせはほとんど重ならない', () => {
  expect(JSON.stringify(logoFor({ key: 'ABCD', ind: 'bank' }))).toBe(JSON.stringify(logoFor({ key: 'ABCD', ind: 'bank' })));
  const g = new Game(newState('normal', 2), new SeededRng(2));
  const specs = [
    ...g.s.companies.map((c) => logoFor({ key: c.ticker, name: c.name, ind: c.ind, sector: c.sector })),
    ...Array.from({ length: INITIAL_COUNT }, (_, i) => { const d = lcoDef(i); return logoFor({ key: d.ticker, name: d.name, sub: d.sub }); }),
  ];
  expect(specs.length).toBeGreaterThan(750);
  for (const s of specs) { expect(MOTIF_MAP[s.motif]).toBeTruthy(); expect(FRAMES.some((f) => f.id === s.frame)).toBe(true); }
  const keys = new Set(specs.map((s) => `${s.motif}|${s.frame}|${s.style}|${s.hue}`));
  expect(keys.size / specs.length).toBeGreaterThan(0.9);
  // ティッカーだけで決める（業種の分からない）会社はほとんどない
  expect(specs.filter((s) => s.by === 'hash').length).toBeLessThan(specs.length * 0.02);
  // 図柄は偏らない（1種類が全体の1割を超えない）
  const cnt = new Map<string, number>(); for (const s of specs) cnt.set(s.motif, (cnt.get(s.motif) ?? 0) + 1);
  expect(Math.max(...cnt.values())).toBeLessThan(specs.length * 0.1);
});
