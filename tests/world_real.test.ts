// v18：世界の国・地域（実在の国名・約200の国と地域）の検査
import { describe, expect, test } from 'vitest';
import { writeFileSync, mkdirSync } from 'node:fs';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { checksum, deserialize, serialize } from '../src/engine/save';
import { WORLD, WORLD_MAP, DETAIL_ISO, LITE_DEFS, REGIONS } from '../src/engine/wx/world/registry';
import { viewAll, type LiteEv } from '../src/engine/wx/world/lite';
import { LITE_TEMPLATES } from '../src/engine/wx/world/events';
import { ORGS } from '../src/engine/wx/world/orgs';
import { orgMembers } from '../src/engine/wx/world/run';
import { GOODS, computeTrade } from '../src/engine/wx/world/trade';
import { countryCond, ENTRY_MODES } from '../src/engine/firm/abroad';

const env = (globalThis as any).process?.env ?? {};
const DAY = 8;
const run = (g: Game, days: number) => { for (let i = 0; i < days * DAY; i++) g.step(); };

describe('国・地域のデータ', () => {
  test('199の国・地域・ISOの重複なし・必須項目がそろう', () => {
    expect(WORLD.length).toBe(199);
    expect(new Set(WORLD.map((d) => d.iso)).size).toBe(WORLD.length);
    expect(new Set(WORLD.map((d) => d.name)).size).toBe(WORLD.length);
    for (const d of WORLD) {
      expect(REGIONS).toContain(d.region);
      expect(d.gdpUsd).toBeGreaterThan(0);
      expect(d.pop).toBeGreaterThan(0);
      expect(d.perUsd).toBeGreaterThan(0);
      expect(Math.abs(d.lat)).toBeLessThanOrEqual(90);
      expect(Math.abs(d.lon)).toBeLessThanOrEqual(180);
    }
    // 国（国連加盟193）と経済地域を区別
    expect(WORLD.filter((d) => d.kind === 's').length).toBe(194); // 国連加盟193＋バチカン（国連のオブザーバー国）
    // 詳細の22か国はすべて実在の国に対応し、重複しない
    const isos = Object.values(DETAIL_ISO);
    expect(isos.length).toBe(22);
    expect(new Set(isos).size).toBe(22);
    for (const i of isos) expect(WORLD_MAP[i]).toBeTruthy();
    expect(LITE_DEFS.length).toBe(199 - 22);
  });
  test('イベントのテンプレートは名前の言い換えでなく別々（id・題名が一意）', () => {
    expect(new Set(LITE_TEMPLATES.map((t) => t.id)).size).toBe(LITE_TEMPLATES.length);
    expect(new Set(LITE_TEMPLATES.map((t) => t.title)).size).toBe(LITE_TEMPLATES.length);
    expect(LITE_TEMPLATES.length).toBeGreaterThanOrEqual(200);
  });
  test('経済圏・国際組織：12組織・加盟国はすべて登録された国', () => {
    expect(ORGS.length).toBe(12);
    for (const o of ORGS) for (const iso of orgMembers(undefined, o.id)) expect(WORLD_MAP[iso]).toBeTruthy();
    expect(orgMembers(undefined, 'g7').length).toBe(7);
    expect(orgMembers(undefined, 'eu').length).toBe(27);
  });
});

describe('世界地図', () => {
  test('199か国すべてを国の形か円で描ける・形の座標は地図の範囲内', async () => {
    const { GEO, GEO_SMALL, GEO_W, GEO_H } = await import('../src/engine/wx/world/geo');
    const shaped = WORLD.filter((d) => GEO[d.iso]).length;
    expect(shaped).toBeGreaterThanOrEqual(195); // 形のデータがないのはツバルとバチカンだけ（円で描く）
    for (const [iso, d] of Object.entries(GEO)) {
      expect(WORLD_MAP[iso], iso).toBeTruthy();
      if (!d) { expect(GEO_SMALL).toContain(iso); continue; } // 簡略化で消えた小さな国は円で描く
      const m = d.match(/M(-?[\d.]+) (-?[\d.]+)/g)!;
      for (const x of m) { const [px, py] = x.slice(1).split(' ').map(Number); expect(px).toBeGreaterThanOrEqual(-500); expect(px).toBeLessThanOrEqual(GEO_W + 500); expect(py).toBeGreaterThanOrEqual(-20); expect(py).toBeLessThanOrEqual(GEO_H + 20); }
    }
  });
  test('新しいゲームは最初の日を待たずに199か国を表示できる', () => {
    const g = new Game(newState('normal', 21), new SeededRng(2));
    expect(viewAll(g.s.wx!).length).toBe(199);
  });
});

describe('シミュレーション', () => {
  test('1年：全199か国が動き、値が有限、品目ごとに輸入＝輸出', () => {
    const g = new Game(newState('normal', 11), new SeededRng(3));
    run(g, 240);
    const v = viewAll(g.s.wx!);
    expect(v.length).toBe(199);
    for (const x of v) {
      for (const k of ['gdpUsd', 'growth', 'infl', 'unemp', 'rate', 'fxPerUsd', 'debt'] as const) expect(Number.isFinite(x[k])).toBe(true);
      expect(x.gdpUsd).toBeGreaterThan(0);
      expect(x.unemp).toBeGreaterThanOrEqual(0);
    }
    const t = computeTrade(g.s.wx!, v, g.day);
    for (const gd of GOODS) {
      const ex = Object.values(t.country).reduce((a, c) => a + (c.xg[gd.id] ?? 0), 0);
      const im = Object.values(t.country).reduce((a, c) => a + (c.mg[gd.id] ?? 0), 0);
      if (ex > 0 && im > 0) expect(Math.abs(ex - im) / ex).toBeLessThan(1e-6);
    }
    // 年次の記録
    expect(g.s.wx!.lite!.ann.length).toBeGreaterThanOrEqual(1);
  }, 120000);

  test('停止中（判断待ち）は国の計算も進まない', () => {
    const g = new Game(newState('normal', 12), new SeededRng(4));
    run(g, 5);
    const before = JSON.stringify(g.s.wx!.lite);
    const d0 = g.day;
    g.pausePolicy = () => true;
    (g as any).decisions = () => [{ key: 'test' }]; // 判断待ちのカードが1枚ある状態
    for (let i = 0; i < 40; i++) g.step();
    expect(g.day).toBe(d0);
    expect(JSON.stringify(g.s.wx!.lite)).toBe(before);
  });

  test('海外進出の条件：8つの進出方法・制裁中の国は進出できない', () => {
    const g = new Game(newState('normal', 13), new SeededRng(5));
    run(g, 2);
    const v = viewAll(g.s.wx!);
    const jp = v.find((x) => x.iso === 'JP')!;
    expect(ENTRY_MODES.length).toBe(8);
    const vn = countryCond(v.find((x) => x.iso === 'VN')!, jp, false);
    expect(vn.wage).toBeLessThan(1);
    expect(vn.blocked).toBeFalsy();
    expect(countryCond(v.find((x) => x.iso === 'KP')!, jp, true).blocked).toBeTruthy();
  });

  test('旧セーブ（国の追加前）を読み込むと、国が自動で加わり既存の値は変わらない', () => {
    const g0 = new Game(newState('normal', 14), new SeededRng(6));
    run(g0, 3);
    const d = deserialize(serialize(g0.s)) as any;
    delete d.wx.lite;
    d.version = 22;
    const raw = JSON.stringify(d);
    const text = JSON.stringify({ app: 'kabu-casino', version: 22, savedAt: Date.now(), checksum: checksum(raw), data: '@@' }).replace('"@@"', raw);
    const st = deserialize(text);
    const cash = st.cash, ids = st.companies.map((c) => c.id), cty = st.wx!.countries.map((c) => c.id);
    const g = new Game(st, new SeededRng(7));
    expect(g.s.cash).toBe(cash);
    expect(g.s.companies.map((c) => c.id)).toEqual(ids);
    expect(g.s.wx!.countries.map((c) => c.id)).toEqual(cty);
    run(g, 2);
    expect(g.s.wx!.lite).toBeTruthy();
    expect(viewAll(g.s.wx!).length).toBe(199);
  });
});

/** 長期：1・5・10・30・50年（WORLD_LONG=1）。docs/sim/world_long.json に書き出す */
describe.runIf(env.WORLD_LONG === '1')('長期', () => {
  test('1/5/10/30/50年の分布・暴走しないこと', () => {
    const marks = [1, 5, 10, 30, 50];
    const out: any[] = [];
    for (const seed of (env.SEEDS ?? '1').split(',').map(Number)) {
      const g = new Game(newState('normal', seed), new SeededRng(seed + 100));
      const v0 = Object.fromEntries(Object.values(WORLD_MAP).map((d) => [d.iso, d.gdpUsd])); // 初期値（2023年の概数）
      const seen = new Map<number, LiteEv>();
      let y = 0;
      const t0 = performance.now();
      for (const m of marks) {
        while (y < m) { for (let d = 0; d < 240; d++) { run(g, 1); if (d % 60 === 0) for (const e of g.s.wx!.lite!.ev) seen.set(e.id, e); } y++; }
        const v = viewAll(g.s.wx!);
        const ph: Record<string, number> = {};
        for (const x of v) ph[x.phase] = (ph[x.phase] ?? 0) + 1;
        const evBy: Record<string, number> = {};
        for (const e of seen.values()) evBy[e.iso] = (evBy[e.iso] ?? 0) + 1;
        const evCounts = Object.values(evBy).sort((a, b) => b - a);
        const ratio = v.map((x) => x.gdpUsd / v0[x.iso]).sort((a, b) => a - b);
        const med = (a: number[]) => a[Math.floor(a.length / 2)];
        const row = {
          seed, year: m, msPerDay: +((performance.now() - t0) / (m * 240)).toFixed(2),
          gdpRatioMedian: +med(ratio).toFixed(3), gdpRatioMin: +ratio[0].toFixed(3), gdpRatioMax: +ratio[ratio.length - 1].toFixed(3),
          growthMedian: +med(v.map((x) => x.growth).sort((a, b) => a - b)).toFixed(2),
          inflMedian: +med(v.map((x) => x.infl).sort((a, b) => a - b)).toFixed(2), inflMax: +Math.max(...v.map((x) => x.infl)).toFixed(1),
          unempMax: +Math.max(...v.map((x) => x.unemp)).toFixed(1),
          fxMaxChange: +Math.max(...v.map((x) => x.fxPerUsd / x.def.perUsd)).toFixed(2),
          phases: ph, eventsSeen: seen.size, countriesWithEvents: Object.keys(evBy).length, topCountryShare: +(evCounts[0] / Math.max(1, seen.size)).toFixed(3),
          top5: [...v].sort((a, b) => b.gdpUsd - a.gdpUsd).slice(0, 5).map((x) => `${x.def.name} ${(x.gdpUsd / 1000).toFixed(1)}兆ドル`),
          liteBytes: JSON.stringify(g.s.wx!.lite).length,
        };
        out.push(row);
        console.log(JSON.stringify(row));
        for (const x of v) { expect(Number.isFinite(x.gdpUsd) && x.gdpUsd > 0).toBe(true); expect(x.infl).toBeLessThan(150); }
        expect(Object.keys(ph).length).toBeGreaterThanOrEqual(3);
        expect(row.topCountryShare).toBeLessThan(0.1);
      }
    }
    mkdirSync('docs/sim', { recursive: true });
    writeFileSync('docs/sim/world_long.json', JSON.stringify(out, null, 1));
  }, 3600000);
});
