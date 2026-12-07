// v23：会社経営の経営アシスト（おすすめ行動・成長段階・経営診断・目標・設定）を、いくつもの経営状況で確かめる
import { expect, test } from 'vitest';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { deserialize, serialize } from '../src/engine/save';
import { analyzeFirm, assistOf, hideAction, visibleActions, TERMS, type Analysis } from '../src/engine/firm/assist';
import { emptyPeriod } from '../src/engine/firm/model';
import type { Firm, FirmIndId } from '../src/engine/firm/types';

const mk = (seed = 41) => { const g = new Game(newState('normal', seed), new SeededRng(1)); g.guardMs = 0; g.s.cash = 50e8; return g; };
const found = (g: Game, ind: FirmIndId = 'restaurant', capital = 1e8, emp = 6, units = 1) => g.firm.found({ name: 'アシスト商事', ind, hq: '蒼都', capital, founderPct: 1, emp, units, policy: 'stable', loan: 0, angel: 0 }).data!.firm;
const env = { peer: null };
const an = (g: Game, f: Firm) => analyzeFirm(g.firm, f, env);
/** 月次の決算を作る（売上・原価・人件費・固定費）。黒字・赤字の状況を作るため */
function months(f: Firm, n: number, rev: number, cost: number) {
  f.months = [];
  for (let i = 0; i < n; i++) { const p = emptyPeriod(i * 20); p.rev = rev; p.cogs = cost * 0.5; p.labor = cost * 0.3; p.fixed = cost * 0.2; f.months.push(p); }
  f.today = emptyPeriod(n * 20);
}
const ids = (a: Analysis) => a.actions.map((x) => x.id);
const valid = (a: Analysis) => {
  expect(a.diag.length).toBe(7);
  for (const d of a.diag) { expect(d.score).toBeGreaterThanOrEqual(0); expect(d.score).toBeLessThanOrEqual(100); expect(d.reason.length).toBeGreaterThan(5); expect(d.fix.length).toBeGreaterThan(5); }
  for (const x of a.actions) { expect(x.why && x.effect && x.cost && x.risk).toBeTruthy(); expect(['ov', 'fin', 'biz', 'hr', 'fund', 'holders', 'ipo', 'policy']).toContain(x.tab); }
  // 矛盾する提案を同時に出さない
  expect(ids(a).includes('hire') && ids(a).includes('overstaff')).toBe(false);
  if (ids(a).includes('cash')) expect(a.actions.filter((x) => x.dir === 'expand' && x.id !== 'first').length).toBe(0);
  expect(a.hints.length).toBe(5);
  expect(a.goals.length).toBeGreaterThan(0);
  for (const gl of a.goals) { expect(gl.v).toBeGreaterThanOrEqual(0); expect(gl.v).toBeLessThanOrEqual(1); }
};

test('創業直後：創業期と判定し、提案・診断・目標が出る。分析は会社の状態を変えない', () => {
  const g = mk(); const f = found(g);
  const snap = JSON.stringify(g.s.firm);
  const a = an(g, f);
  expect(JSON.stringify(g.s.firm)).toBe(snap);
  valid(a);
  expect(a.life).toBe('startup');
  expect(a.goals.some((x) => x.id === 'profit1' || x.id === 'profit3')).toBe(true);
  // 同じ状況なら同じ結果（乱数を使わない）
  expect(JSON.stringify(an(g, f))).toBe(JSON.stringify(a));
});

test('資金不足：最優先で運転資金の確保を出し、拡大の提案は出さない。危険・倒産の危機と判定', () => {
  const g = mk(); const f = found(g);
  months(f, 8, 3e6, 9e6); f.lossMonths = 8;
  f.cash = 2e5; f.ap = 4e6; f.stress = 6;
  const a = an(g, f);
  valid(a);
  expect(a.life).toBe('crisis');
  expect(a.actions[0].id).toBe('cash');
  expect(a.actions[0].pri).toBe('urgent');
  expect(['危険', '倒産の危機']).toContain(a.overall);
  expect(a.actions.some((x) => x.dir === 'expand')).toBe(false);
  expect(a.diag.find((x) => x.id === 'cash')!.score).toBe(0);
});

test('赤字経営（資金はある）：黒字化か費用の見直しを提案し、拡大を急がせない', () => {
  const g = mk(); const f = found(g, 'restaurant', 20e8);
  months(f, 6, 10e6, 16e6); f.lossMonths = 6;
  const a = an(g, f);
  valid(a);
  expect(ids(a).some((x) => ['breakeven', 'overstaff', 'execpay', 'lossseg'].includes(x))).toBe(true);
  expect(ids(a).includes('unit')).toBe(false);
  expect(ids(a).includes('newbiz')).toBe(false);
});

test('黒字経営・急成長：成長期と判定し、成長の提案（拠点・広告など）を出す', () => {
  const g = mk(); const f = found(g, 'restaurant', 20e8, 30, 3);
  months(f, 12, 40e6, 30e6);
  f.prevRev = 40e6 * 12 / 1.4; // 前年比+40%
  f.emp = 30; f.empTarget = 30;
  f.brand = 20;
  const a = an(g, f);
  valid(a);
  expect(['growth', 'expand']).toContain(a.life);
  expect(a.actions.some((x) => x.dir === 'expand')).toBe(true);
  expect(ids(a).includes('cash')).toBe(false);
});

test('景気後退：現金の確保を促し、需要が強くないかぎり積極的な拡大を勧めない。金利上昇の注意', () => {
  const g = mk(); const f = found(g, 'restaurant', 20e8, 30, 3);
  months(f, 12, 40e6, 30e6);
  g.s.economy.state = 'recession'; g.s.economy.gdp = -1.5;
  const a = an(g, f);
  valid(a);
  expect(ids(a).includes('recession')).toBe(true);
  expect(ids(a).includes('unit')).toBe(false);
  expect(ids(a).includes('newbiz')).toBe(false);
  // 金利上昇：記録より0.4%以上上がった・借入がある
  const as = assistOf(g.firm); as.rates = [{ d: 0, r: g.s.economy.rate - 1 }, { d: 20, r: g.s.economy.rate - 1 }];
  f.loans.push({ id: 99, kind: 'bank', bal: 5e8, rate: 3, pay: 1e6, start: 0, orig: 5e8, spr: 1 });
  expect(ids(an(g, f)).includes('rate')).toBe(true);
});

test('上場の前と後：企業価値が育った非上場の会社には上場の比較を、上場後は出さない', () => {
  const g = mk(); const f = found(g, 'saas', 30e8, 40, 3);
  months(f, 12, 300e6, 200e6);
  f.value = 200e8;
  const before = an(g, f);
  valid(before);
  expect(ids(before).includes('ipo')).toBe(g.firm.unlocked(f, 'ipo'));
  f.listing = { status: 'listed', seg: 'growth', cid: 'x' };
  expect(ids(an(g, f)).includes('ipo')).toBe(false);
});

test('人員の過不足は片方だけ。業種で財務の基準が変わる', () => {
  const g = mk(); const f = found(g, 'restaurant', 5e8, 6, 1);
  months(f, 6, 10e6, 8e6);
  f.emp = 40;
  expect(ids(an(g, f)).includes('overstaff')).toBe(true);
  f.emp = 1;
  const a = an(g, f);
  expect(ids(a).includes('hire')).toBe(true);
  expect(ids(a).includes('overstaff')).toBe(false);
  // 同じ自己資本比率でも、金融業は基準が低い
  g.s.cash = 5e12;
  const fin = g.firm.found({ name: '金融テスト', ind: 'am', hq: '蒼都', capital: 500e8, founderPct: 1, emp: 20, units: 1, policy: 'stable', loan: 0, angel: 0 }).data!.firm;
  months(fin, 6, 50e6, 40e6);
  expect(an(g, fin).diag.find((x) => x.id === 'fin')!.reason).toMatch(/金融業/);
});

test('設定：詳細は最大3〜4件、簡易は重要な2件まで、オフは0件。閉じた提案は出さず、期限が過ぎると消える。保存される', () => {
  const g = mk(); const f = found(g, 'restaurant', 5e8, 6, 1);
  months(f, 6, 10e6, 8e6); f.emp = 40; f.brand = 10;
  const a = an(g, f);
  const st = assistOf(g.firm);
  expect(st.level).toBe('full');
  const full = visibleActions(g.firm, f, a);
  expect(full.length).toBeGreaterThan(0);
  expect(full.length).toBeLessThanOrEqual(4);
  st.level = 'lite';
  const lite = visibleActions(g.firm, f, a);
  expect(lite.length).toBeLessThanOrEqual(2);
  expect(lite.every((x) => x.pri === 'urgent' || x.pri === 'recommend')).toBe(true);
  st.level = 'off';
  expect(visibleActions(g.firm, f, a).length).toBe(0);
  st.level = 'full';
  const first = full[0].id;
  hideAction(g.firm, f.id, first, 5);
  expect(visibleActions(g.firm, f, a).some((x) => x.id === first)).toBe(false);
  // 保存と読み込み
  st.level = 'lite';
  const back = new Game(deserialize(serialize(g.s)), new SeededRng(1));
  expect(assistOf(back.firm).level).toBe('lite');
  expect(Object.keys(assistOf(back.firm).hide)).toContain(`${f.id}:${first}`);
  // 期限が過ぎると消える（日付が変わるときに整理）
  g.guardMs = 0; g.decisionsOn = false;
  for (let i = 0; i < 8 * 7; i++) g.step();
  expect(Object.keys(assistOf(g.firm).hide)).not.toContain(`${f.id}:${first}`);
});

test('古いセーブ（assist がない）でも読み込め、初めて使うときに詳細アシストで作られる', () => {
  const g = mk(); found(g);
  const old = JSON.parse(JSON.stringify(g.s));
  delete old.firm.assist;
  const g2 = new Game(old, new SeededRng(1));
  expect(assistOf(g2.firm).level).toBe('full');
});

test('経営用語：10語に初心者向けの説明・数値の影響・ゲームでの使い方がある', () => {
  expect(Object.keys(TERMS).length).toBeGreaterThanOrEqual(10);
  for (const t of Object.values(TERMS)) { expect(t.what.length).toBeGreaterThan(15); expect(t.impact.length).toBeGreaterThan(15); expect(t.use.length).toBeGreaterThan(15); }
});

test('長く経営しても毎日の分析は軽く、どの日も矛盾のない結果になる', () => {
  const g = mk(); const f = found(g, 'restaurant', 3e8, 8, 1);
  g.decisionsOn = false;
  let worst = 0;
  for (let d = 0; d < 240; d++) {
    for (let i = 0; i < 8; i++) g.step();
    if (f.state !== 'active') break;
    const t0 = performance.now();
    const a = an(g, f);
    worst = Math.max(worst, performance.now() - t0);
    valid(a);
  }
  expect(worst).toBeLessThan(50);
});

test('実行できない提案は出さない：建設費が会社の現金を超えるときは「建設」ではなく「資金の用意」', () => {
  const g = mk(); const f = found(g, 'restaurant', 3e7, 6, 1);
  for (const s of f.segs) { s.units = 0; s.building = []; }
  f.cash = 1e6;
  const a = an(g, f);
  expect(ids(a).includes('first')).toBe(false);
  expect(ids(a)[0]).toBe('firstfund');
  expect(a.actions[0].tab).toBe('fund');
  f.cash = 50e8;
  expect(ids(an(g, f)).includes('first')).toBe(true);
});
