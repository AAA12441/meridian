// v26：施設投資（業種ごとの施設・費用の内訳・規模・試算・建設・完成・増設・改修・休止・再開・売却・会計・セーブ）
import { expect, test } from 'vitest';
import { Game, newState, SAVE_VERSION } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { checksum, deserialize, serialize } from '../src/engine/save';
import { FIRM_IND, FIRM_INDS } from '../src/engine/firm/industries';
import { FAC_DEFS, facsOf } from '../src/engine/firm/facdata';
import {
  buildFacility, expandFacility, facAdvice, facQuote, facRows, idleFacility, renovateFacility, reopenFacility, salePrice, sellFacility,
} from '../src/engine/firm/facility';
import { facBook, firmFacBook, utilAt } from '../src/engine/firm/facrun';
import { assetsOf, balance, equityOf, needStaff } from '../src/engine/firm/model';
import { analyzeFirm } from '../src/engine/firm/assist';
import { getFacilities } from '../src/engine/advisor/tools';
import type { Firm, FirmIndId } from '../src/engine/firm/types';

const mk = (seed = 7) => { const g = new Game(newState('normal', seed), new SeededRng(1)); g.guardMs = 0; g.decisionsOn = false; g.s.cash = 1e13; return g; };
const found = (g: Game, ind: FirmIndId = 'logistics', k = 40) => {
  const d = FIRM_IND[ind];
  return g.firm.found({ name: '施設テスト', ind, hq: '蒼都', capital: d.unitCost * k + (d.fixed + d.staff * d.wage) * 8 + d.minCap, founderPct: 1, emp: Math.ceil(d.staff * 2), units: 2, policy: 'stable', loan: 0, angel: 0 }).data!.firm;
};
const days = (g: Game, n: number) => { for (let i = 0; i < n * 8; i++) g.step(); };
const firstCap = (f: Firm) => facsOf(f.segs[0].ind).find((d) => d.role === 'cap')!;

test('すべての業種（持株会社を除く）に2種類以上の施設があり、能力の施設を含む', () => {
  for (const d of FIRM_INDS) {
    if (d.id === 'holding') continue;
    const xs = facsOf(d.id);
    expect(xs.length, d.id).toBeGreaterThanOrEqual(2);
    expect(xs.some((x) => x.role === 'cap'), d.id).toBe(true);
    for (const x of xs) { expect(x.cost).toBeGreaterThan(0); expect(x.mix.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 5); expect(x.desc.length).toBeGreaterThan(5); }
  }
  expect(new Set(FAC_DEFS.map((d) => d.id)).size).toBe(FAC_DEFS.length);
});

test('試算：内訳の合計＝総額、規模で費用・能力・人員・工期が増える。試算は状態も乱数も変えない', () => {
  const g = mk(); const f = found(g); days(g, 30);
  const s = f.segs[0], def = firstCap(f);
  const snap = JSON.stringify(g.s.firm), rs = JSON.stringify(g.s.firm!.rs);
  const q = [0, 1, 2].map((z) => facQuote(g.firm, f, s, { def: def.id, size: z as 0 | 1 | 2, tech: 0 })!);
  expect(JSON.stringify(g.s.firm)).toBe(snap);
  expect(JSON.stringify(g.s.firm!.rs)).toBe(rs);
  for (const x of q) {
    expect(x.cost.land + x.cost.bld + x.cost.eq + x.cost.other).toBe(x.cost.total);
    expect(x.scen.length).toBe(3);
    expect(x.scen[0].cash.length).toBeGreaterThanOrEqual(60);
    expect(x.scen[0].steady.op).toBeGreaterThanOrEqual(x.scen[2].steady.op);
    expect(['低', '中', '高']).toContain(x.risk.level);
    expect(x.factors.length).toBeGreaterThanOrEqual(6);
  }
  expect(q[0].cost.total).toBeLessThan(q[1].cost.total); expect(q[1].cost.total).toBeLessThan(q[2].cost.total);
  expect(q[0].capAdd).toBeLessThan(q[2].capAdd);
  expect(q[0].staff).toBeLessThan(q[2].staff);
  expect(q[0].buildDays).toBeLessThanOrEqual(q[2].buildDays);
  // 最新鋭は設備費が高い
  const t = facQuote(g.firm, f, s, { def: def.id, size: 1, tech: 1 })!;
  expect(t.cost.eq).toBeGreaterThan(q[1].cost.eq);
});

test('世界経済で費用が変わる（資材・地価・円安）。建設地で地価と人件費が変わる', () => {
  const g = mk(); const f = found(g); days(g, 5);
  const s = f.segs[0], def = firstCap(f);
  const base = facQuote(g.firm, f, s, { def: def.id, size: 1, tech: 0 })!;
  const ctx0 = g.firm.ctx.bind(g.firm);
  (g.firm as unknown as { ctx: typeof ctx0 }).ctx = () => { const c = ctx0(); return { ...c, cost: () => ({ ...c.cost!(), mat: 1.6, land: 1.5 }) }; };
  const hi = facQuote(g.firm, f, s, { def: def.id, size: 1, tech: 0 })!;
  (g.firm as unknown as { ctx: typeof ctx0 }).ctx = ctx0;
  expect(hi.cost.bld).toBeGreaterThan(base.cost.bld);
  if (base.cost.land > 0) expect(hi.cost.land).toBeGreaterThan(base.cost.land);
  const a = facQuote(g.firm, f, s, { def: def.id, size: 1, tech: 0, loc: '蒼都' })!;
  const b = facQuote(g.firm, f, s, { def: def.id, size: 1, tech: 0, loc: '北都' })!;
  expect(a.cost.land).not.toBe(b.cost.land);
});

test('大規模は需要が弱いと稼働率が下がり、能力あたりの利益で不利になりうる', () => {
  const g = mk(); const f = found(g, 'semi', 6); days(g, 60);
  const s = f.segs[0], def = firstCap(f);
  const [sm, , lg] = [0, 1, 2].map((z) => facQuote(g.firm, f, s, { def: def.id, size: z as 0 | 1 | 2, tech: 0 })!);
  expect(lg.std.steady.util).toBeLessThanOrEqual(sm.std.steady.util);
  // 需要が平常の8割になると、大規模の稼働率は小規模より大きく下がる
  expect(utilAt(2, 0.8)).toBeLessThan(utilAt(0, 0.8) - 0.15);
  expect(utilAt(2, 0.8)).toBeLessThan(0.75);
  // 悲観シナリオの稼働率は大規模ほど低い
  expect(lg.scen[2].steady.util).toBeLessThanOrEqual(sm.scen[2].steady.util);
});

test('建設：現金が総額だけ減り、帳簿価額が同額増える（純資産は変わらない）。完成で稼働し、売上と減価償却が出る', () => {
  const g = mk(); const f = found(g); days(g, 20);
  const s = f.segs[0], def = firstCap(f);
  const q = facQuote(g.firm, f, s, { def: def.id, size: 1, tech: 0 })!;
  const cash0 = f.cash, eq0 = equityOf(f), as0 = assetsOf(f), capex0 = f.today.capex;
  const r = buildFacility(g.firm, f, s, { def: def.id, size: 1, tech: 0 });
  expect(r.ok).toBe(true);
  expect(f.cash).toBe(cash0 - q.cost.total);
  expect(firmFacBook(f)).toBe(q.cost.total);
  expect(f.today.capex - capex0).toBe(q.cost.total);
  expect(assetsOf(f)).toBeCloseTo(as0, -2);
  expect(equityOf(f)).toBeCloseTo(eq0, -2);
  expect(balance(f).fac).toBe(q.cost.total);
  const x = r.fac!;
  expect(x.st).toBe('build');
  expect(facRows(g.firm, f, s)[0].state).toBe('建設中');
  days(g, q.buildDays + 2);
  expect(x.st).toBe('run');
  days(g, 40);
  expect(x.cumRev).toBeGreaterThan(0);
  expect(facBook(x)).toBeLessThan(q.cost.total); // 減価償却で帳簿価額が減る（土地は減らない）
  expect(facBook(x)).toBeGreaterThanOrEqual(x.land);
  const row = facRows(g.firm, f, s)[0];
  expect(row.util).toBeGreaterThan(0);
  expect(needStaff(f)).toBeGreaterThan(0);
});

test('現金が足りないと建設できず、理由が出る', () => {
  const g = mk(); const f = found(g); days(g, 5);
  const s = f.segs[0], def = firstCap(f);
  f.cash = 1;
  const q = facQuote(g.firm, f, s, { def: def.id, size: 1, tech: 0 })!;
  expect(q.block).toBeTruthy();
  const r = buildFacility(g.firm, f, s, { def: def.id, size: 1, tech: 0 });
  expect(r.ok).toBe(false);
  expect(s.fac?.length ?? 0).toBe(0);
});

test('増設・改修・休止・再開・売却：現金と帳簿価額と特別損益の整合', () => {
  const g = mk(); const f = found(g); days(g, 10);
  const s = f.segs[0], def = firstCap(f);
  const x = buildFacility(g.firm, f, s, { def: def.id, size: 0, tech: 0 }).fac!;
  days(g, 400);
  expect(x.st).toBe('run');
  // 増設
  const c0 = f.cash, b0 = facBook(x);
  expect(expandFacility(g.firm, f, s, x.id).ok).toBe(true);
  const spent = c0 - f.cash;
  expect(spent).toBeGreaterThan(0);
  expect(facBook(x) - b0).toBeCloseTo(spent, -1);
  expect(expandFacility(g.firm, f, s, x.id).ok).toBe(false); // 工事中は二重に増設できない
  days(g, 400);
  expect(x.size).toBe(1);
  // 改修
  x.cond = 30;
  const c1 = f.cash;
  expect(renovateFacility(g.firm, f, s, x.id).ok).toBe(true);
  expect(f.cash).toBeLessThan(c1);
  expect(renovateFacility(g.firm, f, s, x.id).ok).toBe(false);
  days(g, 200);
  expect(x.reno).toBeUndefined();
  expect(x.cond).toBeGreaterThan(90);
  // 休止（現金は減らず、減損だけ）→ 再開
  const c2 = f.cash, eqb = x.eqBook, ex0 = f.today.extra;
  expect(idleFacility(g.firm, f, s, x.id).ok).toBe(true);
  expect(f.cash).toBe(c2);
  expect(x.eqBook).toBeCloseTo(eqb * 0.5, 0);
  expect(f.today.extra - ex0).toBeCloseTo(-eqb * 0.5, 0);
  expect(x.st).toBe('idle');
  expect(reopenFacility(g.firm, f, s, x.id).ok).toBe(true);
  expect(x.st).toBe('run');
  // 売却：現金＋売却額、特別損益＝売却額−帳簿価額
  const sp = salePrice(g.firm, f, x);
  const c3 = f.cash, ex1 = f.today.extra;
  expect(sellFacility(g.firm, f, s, x.id).ok).toBe(true);
  expect(f.cash - c3).toBe(sp.price);
  expect(f.today.extra - ex1).toBeCloseTo(sp.price - sp.book, 0);
  expect(s.fac!.length).toBe(0);
  expect(firmFacBook(f)).toBe(0);
});

test('建設中の施設も売却できる（建物・設備は大きく値引き）', () => {
  const g = mk(); const f = found(g); days(g, 5);
  const s = f.segs[0], def = firstCap(f);
  const x = buildFacility(g.firm, f, s, { def: def.id, size: 1, tech: 0 }).fac!;
  const sp = salePrice(g.firm, f, x);
  expect(sp.price).toBeLessThan(sp.book);
  expect(sellFacility(g.firm, f, s, x.id).ok).toBe(true);
});

test('事業から撤退すると施設も売却される。清算価値に施設を含む', () => {
  const g = mk(); const f = found(g); days(g, 5);
  const s = f.segs[0], def = firstCap(f);
  buildFacility(g.firm, f, s, { def: def.id, size: 1, tech: 0 });
  expect(g.firm.liquidationValue(f)).toBeGreaterThan(0);
  f.segs.push({ ...JSON.parse(JSON.stringify(s)), id: 99, fac: [] });
  const c0 = f.cash;
  expect(g.firm.exitSegment(f, s.id).ok).toBe(true);
  expect(f.cash).toBeGreaterThan(c0);
  expect(firmFacBook(f)).toBe(0);
});

test('長期：施設のある会社で現金・資産の整合が崩れず、助言とチャットの道具が値を返す', () => {
  const g = mk(11); const f = found(g, 'pharma'); days(g, 30);
  const s = f.segs[0];
  for (const d of facsOf(s.ind)) { const r = buildFacility(g.firm, f, s, { def: d.id, size: 1, tech: 0 }); if (d.role === 'cap') expect(r.ok, `${d.id} ${r.error}`).toBe(true); else if (!r.ok) expect(r.error).toMatch(/段階/); }
  expect(s.fac!.length).toBeGreaterThan(0);
  days(g, 480);
  expect(Number.isFinite(f.cash)).toBe(true);
  expect(Number.isFinite(equityOf(f))).toBe(true);
  for (const x of s.fac!) { expect(x.st).not.toBe('build'); expect(Number.isFinite(x.cumRev)).toBe(true); expect(x.cond).toBeGreaterThan(0); }
  const an = analyzeFirm(g.firm, f, { peer: null });
  expect(an.actions.every((a) => a.why.length > 0)).toBe(true);
  expect(facAdvice(g.firm, f, s).every((a) => a.text.length > 10)).toBe(true);
  const t = getFacilities(g, f.id)!;
  expect(t.segments[0].facilities.length).toBe(s.fac!.length);
  expect(t.segments[0].candidates.length).toBeGreaterThan(0);
});

test('セーブ：施設を保存・復元できる。施設のない旧セーブはそのまま読める', () => {
  const g = mk(); const f = found(g); days(g, 5);
  const s = f.segs[0], def = firstCap(f);
  buildFacility(g.firm, f, s, { def: def.id, size: 2, tech: 1 });
  const g2 = new Game(deserialize(serialize(g.s)), new SeededRng(1));
  const f2 = g2.firm.firm(f.id)!;
  expect(f2.segs[0].fac!.length).toBe(1);
  expect(f2.segs[0].fac![0].size).toBe(2);
  expect(firmFacBook(f2)).toBe(firmFacBook(f));
  // 旧セーブ（施設の項目なし・版が古い）
  const old = JSON.parse(serialize(g.s));
  const data = old.data ?? old;
  for (const ff of data.firm.firms) for (const sg of ff.segs) delete sg.fac;
  if (old.version !== undefined) { old.version = 28; old.checksum = checksum(JSON.stringify(old.data)); }
  const g3 = new Game(deserialize(JSON.stringify(old)), new SeededRng(1));
  expect(g3.firm.firm(f.id)!.segs[0].fac ?? []).toEqual([]);
  days(g3, 3);
  expect(SAVE_VERSION).toBeGreaterThanOrEqual(29);
});

test('チャット：施設の質問に、保有施設と候補の試算で答える（操作はボタンだけ）', () => {
  const g = mk(); const f = found(g); days(g, 20);
  buildFacility(g.firm, f, f.segs[0], { def: firstCap(f).id, size: 1, tech: 0 });
  const r = g.advisor.chat({ text: '物流倉庫を建てるべき？', route: `/firm/${f.id}`, mem: {} as never, level: 'normal', detail: 'normal' });
  const txt = JSON.stringify(r.blocks);
  expect(txt).toMatch(/新しい施設の試算/);
  expect(txt).toMatch(/保有している施設/);
  expect((r.actions ?? []).every((a) => a && a.k === 'nav')).toBe(true);
});
