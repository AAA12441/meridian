import { describe, expect, test } from 'vitest';
import { COMPANY_SEEDS, IPO_NAMES } from '../src/engine/data';
import { ALL_PROFILES, FOREIGN_SEEDS, HOME_PROFILES } from '../src/engine/wx/companies';
import { COUNTRY_DEFS } from '../src/engine/wx/countries';
import { INDUSTRY_IDS, INDUSTRY_MAP } from '../src/engine/wx/industries';

const domestic = Object.values(COMPANY_SEEDS).flat().map((r) => r[0]);
const ipo = IPO_NAMES.map((r) => r[0]);
const foreign = FOREIGN_SEEDS.map((s) => s.ticker);
const allTickers = [...domestic, ...ipo, ...foreign];
const known = new Set(allTickers);
const ctyMap = Object.fromEntries(COUNTRY_DEFS.map((c) => [c.id, c]));
const sum = (xs: [unknown, number][]) => xs.reduce((a, [, v]) => a + v, 0);

describe('企業データベース', () => {
  test('ティッカーは一意で形式が正しい', () => {
    expect(new Set(allTickers).size).toBe(allTickers.length);
    for (const t of foreign) expect(t).toMatch(/^[A-Z]{3,5}$/);
  });

  test('国内企業とIPO候補すべてにプロフィールがある', () => {
    for (const t of [...domestic, ...ipo]) {
      expect(HOME_PROFILES[t], t).toBeDefined();
      expect(HOME_PROFILES[t].cty).toBe('mizuho');
    }
    expect(Object.keys(ALL_PROFILES).length).toBe(domestic.length + ipo.length + foreign.length);
  });

  test('海外企業は瑞穂以外・セクターが産業と一致・数値が範囲内', () => {
    for (const s of FOREIGN_SEEDS) {
      expect(s.cty, s.ticker).not.toBe('mizuho');
      if (s.sector !== 'startup') expect(s.sector, s.ticker).toBe(INDUSTRY_MAP[s.ind].sector);
      const yen = s.price * ctyMap[s.cty].fx0;
      expect(yen, s.ticker).toBeGreaterThanOrEqual(300);
      expect(yen, s.ticker).toBeLessThanOrEqual(200_000);
      expect(s.margin).toBeGreaterThanOrEqual(-0.9); expect(s.margin).toBeLessThanOrEqual(0.6);
      expect(s.growth).toBeGreaterThanOrEqual(-0.1); expect(s.growth).toBeLessThanOrEqual(0.8);
      expect(s.div).toBeGreaterThanOrEqual(0); expect(s.div).toBeLessThanOrEqual(0.08);
      expect(s.health).toBeGreaterThanOrEqual(1); expect(s.health).toBeLessThanOrEqual(5);
      expect(s.rev).toBeGreaterThan(0);
    }
  });

  test('プロフィールの整合性', () => {
    for (const [t, p] of Object.entries(ALL_PROFILES)) {
      expect(ctyMap[p.cty], t).toBeDefined();
      expect(INDUSTRY_MAP[p.ind], t).toBeDefined();
      expect(ctyMap[p.cty].cities, `${t} hq`).toContain(p.hq);
      expect(Math.abs(sum(p.segments) - 100), `${t} segments`).toBeLessThanOrEqual(1);
      expect(Math.abs(sum(p.regions) - 100), `${t} regions`).toBeLessThanOrEqual(1);
      for (const [r] of p.regions) expect(r === 'other' || !!ctyMap[r], `${t} region ${r}`).toBe(true);
      for (const ref of [...p.customers, ...p.suppliers, ...p.competitors]) {
        expect(known.has(ref), `${t} → ${ref}`).toBe(true);
        expect(ref, `${t} self-ref`).not.toBe(t);
      }
      expect(p.products.length).toBeGreaterThanOrEqual(2);
      expect(p.products.length).toBeLessThanOrEqual(4);
      expect(p.founded).toBeGreaterThanOrEqual(1800); expect(p.founded).toBeLessThanOrEqual(2025);
      expect(p.rnd).toBeGreaterThanOrEqual(0); expect(p.rnd).toBeLessThanOrEqual(0.4);
      expect(p.brand).toBeGreaterThanOrEqual(1); expect(p.brand).toBeLessThanOrEqual(5);
      expect(p.tech).toBeGreaterThanOrEqual(1); expect(p.tech).toBeLessThanOrEqual(5);
      expect(p.logo.mark).toBeGreaterThanOrEqual(0); expect(p.logo.mark).toBeLessThanOrEqual(15);
      expect(p.logo.c1).toMatch(/^#[0-9a-f]{6}$/i); expect(p.logo.c2).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  test('すべての産業に2社以上', () => {
    const count: Record<string, number> = {};
    for (const p of Object.values(ALL_PROFILES)) count[p.ind] = (count[p.ind] ?? 0) + 1;
    for (const id of INDUSTRY_IDS) expect(count[id] ?? 0, id).toBeGreaterThanOrEqual(2);
  });
});
