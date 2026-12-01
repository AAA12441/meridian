// v12 の世界経済の拡張（支出面のGDP・銀行・利回り曲線・物価の内訳・人口構成・財政・公表値・アナリスト）の検証
import { describe, expect, test } from 'vitest';
import { Game, newState, SAVE_VERSION } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { checksum, deserialize, serialize } from '../src/engine/save';
import { stepEconomy, stepScheduled } from '../src/engine/news';
import { REVENUE_KEYS, SPEND_KEYS, TENORS } from '../src/engine/wx/macro';
import { marketProbs } from '../src/engine/wx/policy';

function run(g: Game, days: number) {
  const s = g.s;
  for (let i = 0; i < days; i++) { const d = s.wx!.last + 1; s.tick += 8; stepEconomy(s, g.rng); stepScheduled(s, g.rng, d); g.wx.day(d); for (let k = 0; k < 8; k++) g.wx.tick(); }
}
const mk = (seed = 3) => new Game(newState('normal', seed), new SeededRng(seed));

describe('世界経済 v12', () => {
  test('すべての国に拡張項目があり、値が有限', () => {
    const g = mk();
    run(g, 240);
    for (const c of g.s.wx!.countries) {
      const m = c.mx!;
      expect(m).toBeTruthy();
      for (const v of [m.cD, m.iD, m.gD, m.xD, m.npl, m.cap, m.std, m.spread, m.core, m.eH, m.eF, m.eM, m.cred, ...m.yc, ...m.coh]) expect(Number.isFinite(v)).toBe(true);
      expect(m.yc.length).toBe(TENORS.length);
      expect(m.coh.every((x) => x > 0)).toBe(true);
      // 年齢層の合計は総人口と一致する
      expect(Math.abs(m.coh.reduce((a, b) => a + b, 0) / c.pop - 1)).toBeLessThan(0.02);
    }
  });

  test('財政：歳入−歳出が財政収支と一致する', () => {
    const g = mk(5);
    run(g, 300);
    for (const c of g.s.wx!.countries) {
      const b = c.mx!.bud;
      const rev = REVENUE_KEYS.reduce((a, k) => a + b[k], 0), exp = SPEND_KEYS.reduce((a, k) => a + b[k], 0);
      expect(Math.abs(rev - exp - c.deficit)).toBeLessThan(1e-6);
    }
  });

  test('GDP は支出項目（消費・投資・政府・純輸出）の合計に追随する', () => {
    const g = mk(7);
    run(g, 200);
    for (const c of g.s.wx!.countries) {
      if (c.id === 'mizuho') continue;
      const m = c.mx!, sh = c.shares;
      const sum = sh.c * m.cD + sh.i * m.iD + sh.g * m.gD + m.xD + m.adj;
      expect(Math.abs(sum - c.gap)).toBeLessThan(2.5);
    }
  });

  test('利上げの効果は経路ごとに時間差がある（貸出金利は早く、消費に効く金利は遅い）', () => {
    const g = mk(9);
    run(g, 60);
    const c = g.s.wx!.countries.find((x) => x.id === 'eisen')!;
    const m = c.mx!;
    const r0 = { L: m.rL, C: m.rC, I: m.rI };
    c.rate += 3; // 政策金利を3ポイント上げる（ショック試験）
    run(g, 20);
    const dL = m.rL - r0.L, dC = m.rC - r0.C, dI = m.rI - r0.I;
    expect(dL).toBeGreaterThan(dI);
    expect(dI).toBeGreaterThan(dC);
    expect(dC).toBeGreaterThan(0);
  });

  test('市場の織り込み：確率の合計は1で、期待値は -2〜2 の範囲', () => {
    const g = mk(11);
    run(g, 100);
    for (const c of g.s.wx!.countries) {
      const p = marketProbs(c, 0);
      expect(Math.abs(p.cut + p.hold + p.hike - 1)).toBeLessThan(1e-9);
      expect(Math.abs(p.exp)).toBeLessThanOrEqual(2);
    }
  });

  test('公表値：GDP は速報値 → 改定値 → 確定値の順に出て、確定値は内部の値に一致', () => {
    const g = mk(13);
    run(g, 240);
    const P = g.s.wx!.pub!.armelia!;
    const stages = P.log.filter((x) => x.k === 'gdp').map((x) => x.stage);
    expect(stages).toContain('prelim');
    expect(stages).toContain('revised');
    expect(stages).toContain('final');
    for (const k of ['cpi', 'unemp', 'pmi', 'ppi', 'core', 'retail', 'tb'] as const) expect(P.stats[k]).toBeTruthy();
  });

  test('アナリストの予想は互いに異なり、答え合わせが記録される', () => {
    const g = mk(15);
    run(g, 240 * 2 + 40);
    const as = g.s.wx!.analysts!;
    expect(as.length).toBe(5);
    const gs = as.map((a) => a.fc.armelia!.g);
    expect(new Set(gs).size).toBeGreaterThan(2);
    expect(as.every((a) => a.err.n > 0)).toBe(true);
  });

  test(`v11 のセーブ（拡張項目なし）を読み込むと、既存の値は変えずに拡張項目だけが加わる（SAVE_VERSION ${SAVE_VERSION}）`, () => {
    const g = mk(17);
    g.s.cash = 3e6; g.guardMs = 0;
    const co = g.s.companies.find((c) => c.status === 'listed')!;
    g.marketOrder(co.id, 'buy', 10);
    for (let i = 0; i < 8 * 30; i++) g.step();
    const d = deserialize(serialize(g.s)) as any;
    for (const c of d.wx.countries) delete c.mx;
    delete d.wx.pub; delete d.wx.analysts;
    d.version = 11;
    const before = { cash: d.cash, prices: d.companies.map((c: any) => c.price), hold: JSON.stringify(d.holdings), gaps: d.wx.countries.map((c: any) => c.gap), fx: d.wx.countries.map((c: any) => c.fx), debt: d.wx.countries.map((c: any) => c.debt) };
    const raw = JSON.stringify(d);
    const text = JSON.stringify({ app: 'kabu-casino', version: 11, savedAt: Date.now(), checksum: checksum(raw), data: '@@' }).replace('"@@"', raw);
    const g2 = new Game(deserialize(text));
    expect(g2.s.version).toBe(SAVE_VERSION);
    expect(g2.s.cash).toBe(before.cash);
    expect(g2.s.companies.map((c) => c.price)).toEqual(before.prices);
    expect(JSON.stringify(g2.s.holdings)).toBe(before.hold);
    expect(g2.s.wx!.countries.map((c) => c.gap)).toEqual(before.gaps);
    expect(g2.s.wx!.countries.map((c) => c.fx)).toEqual(before.fx);
    expect(g2.s.wx!.countries.map((c) => c.debt)).toEqual(before.debt);
    expect(g2.s.wx!.countries.every((c) => !!c.mx)).toBe(true);
    // 読み込み直後の数日で、株価・為替・需給ギャップが不自然に急変しない
    // 企業は id で対応させる（上場廃止などで配列の並びが変わることがある。以前は添字で比べていたため、
    // v12.4 で乱数の並びが変わり、この3日間に企業が配列から外れると別の企業どうしを比べてしまった）。株式分割に備えて時価総額で比べる
    const p0 = new Map(g2.s.companies.map((c) => [c.id, c.price * c.shares])), f0 = g2.s.wx!.countries.map((c) => c.fx), gp0 = g2.s.wx!.countries.map((c) => c.gap);
    for (let i = 0; i < 8 * 3; i++) g2.step();
    g2.s.companies.forEach((c) => { const v0 = p0.get(c.id); if (c.status === 'listed' && v0 && v0 > 0) expect(Math.abs(Math.log((c.price * c.shares) / v0)), c.ticker).toBeLessThan(0.35); });
    g2.s.wx!.countries.forEach((c, i) => { expect(Math.abs(Math.log(c.fx / f0[i]))).toBeLessThan(0.1); expect(Math.abs(c.gap - gp0[i])).toBeLessThan(1.5); });
  });
});
