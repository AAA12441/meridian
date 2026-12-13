// 銀行・金融システム（v27・セーブ v33）
import { describe, expect, test } from 'vitest';
import { Game, newState, SAVE_VERSION } from '../src/engine/game';
import { deserialize, serialize } from '../src/engine/save';
import { SeededRng } from '../src/engine/rng';
import { BANK_DEFS, INSURED_LIMIT, MAX_LOANS, planOf, corpQuote, corpBorrow } from '../src/engine/bank';
import { factors, scoreOf } from '../src/engine/bank/credit';

const mk = (seed = 3, cash = 50_000_000) => { const g = new Game(newState('normal', seed), new SeededRng(1)); g.guardMs = 0; g.s.cash = cash; return g; };
const days = (g: Game, n: number) => { for (let i = 0; i < 8 * n; i++) g.step(); };
const money = (g: Game) => g.s.cash + (g.s.reservedCash ?? 0);
const ledgerSince = (g: Game, id: number) => (g.s.ledger ?? []).filter((e) => e.id >= id).reduce((a, e) => a + e.amount, 0);
/** 正社員として雇われた状態にする（審査用） */
function employ(g: Game, pay = 450_000) {
  g.bank.income = () => pay * 12;
  g.bank.empType = () => 'full';
}

describe('銀行（v27）', () => {
  test('新しいゲームに銀行がそろい、口座は空。何もしなければ現金は動かない', () => {
    const g = mk();
    expect(g.s.bank).toBeTruthy();
    expect(g.bank.open().length).toBe(BANK_DEFS.filter((d) => !d.reserve).length);
    expect(g.bank.assets()).toBe(0);
    expect(g.bank.liabilities()).toBe(0);
    const c0 = g.s.cash;
    days(g, 25);
    expect((g.s.ledger ?? []).filter((e) => ['deposit', 'borrow', 'bankfee'].includes(e.cat))).toEqual([]);
    expect(g.s.cash).toBe(c0);
    expect(g.bank.score).toBeGreaterThanOrEqual(300);
    expect(g.bank.score).toBeLessThanOrEqual(850);
  });

  test('普通預金：預け入れ・利息（月1回・税引後）・引き出しが取引履歴と一致し、総資産は変わらない', () => {
    const g = mk();
    const id0 = g.s.nextId, m0 = money(g), ta0 = g.totalAssets();
    expect(g.bank.depositOrdinary('lumina', 10_000_000).ok).toBe(true);
    expect(Math.abs(g.totalAssets() - ta0)).toBeLessThan(1);
    days(g, 45);
    const got = (g.s.ledger ?? []).filter((e) => e.cat === 'interest' && e.amount > 0);
    expect(got.length).toBeGreaterThanOrEqual(2);
    const d = g.bank.ordinaryOf('lumina')!;
    expect(g.bank.withdraw(d.id).ok).toBe(true);
    expect(Math.abs(money(g) - m0 - ledgerSince(g, id0))).toBeLessThan(2);
    expect(g.bank.ordinaryOf('lumina')).toBeUndefined();
    // 利息は1日分ずつで、同じ日を2回処理しても増えない
    const c = g.s.cash; g.bank.stepDay(g.day); g.bank.stepDay(g.day); expect(g.s.cash).toBe(c);
  });

  test('定期預金：満期で元本と利息を受け取る。途中解約は普通預金の金利', () => {
    const g = mk();
    const r = g.bank.openTime('teito', 5_000_000, 3, false);
    expect(r.ok).toBe(true);
    const r2 = g.bank.openTime('teito', 5_000_000, 12, false);
    const id2 = (r2 as any).id;
    const cash = g.s.cash;
    days(g, 61);
    expect(g.s.cash).toBeGreaterThan(cash + 5_000_000);
    expect(g.bank.st.dep.filter((d) => d.kind === 'time').length).toBe(1);
    const q = g.bank.withdrawQuote(id2)!;
    expect(q.penalty).toBeGreaterThan(0);
    expect(g.bank.withdraw(id2).ok).toBe(true);
    expect(g.bank.st.dep.length).toBe(0);
  });

  test('外貨預金：円→外貨→円で両替の手数料の分だけ減る（為替が動かなければ増えない）', () => {
    const g = mk();
    const c0 = g.s.cash;
    const r = g.bank.openFx('atlas', 'armelia', 1_000_000, 0);
    expect(r.ok).toBe(true);
    const d = g.bank.st.dep.find((x) => x.kind === 'fx')!;
    expect(g.bank.withdraw(d.id).ok).toBe(true);
    expect(g.s.cash).toBeLessThan(c0);
    expect(c0 - g.s.cash).toBeLessThan(20_000);
  });

  test('借りて預けても増えない：貸出金利は預金の最高金利より高い', () => {
    const g = mk(); employ(g);
    const floor = g.bank.floor();
    for (const b of g.bank.open()) for (const k of ['personal', 'auto', 'card'] as const) {
      if (!g.bank.offers(b.id, k)) continue;
      const q = g.bank.quote({ bank: b.id, kind: k, amount: 1_000_000, months: 60, rtype: 'variable', method: 'annuity' });
      expect(q.rate).toBeGreaterThanOrEqual(floor + 1 - 1e-9);
    }
  });

  test('ローン：借入・毎月の返済（元金と利息に分けて記録）・繰上返済・一括返済。無限には借りられない', () => {
    const g = mk(5, 3_000_000); employ(g);
    const id0 = g.s.nextId, m0 = money(g);
    const q = g.bank.quote({ bank: 'mirai', kind: 'auto', amount: 2_000_000, months: 60, rtype: 'fixed', method: 'annuity' });
    expect(q.approved).toBe(true);
    expect(q.plan.total).toBeGreaterThan(2_000_000);
    expect(g.bank.borrow(q.opts).ok).toBe(true);
    const l = g.bank.st.loans[0];
    days(g, 70);
    expect(l.paid).toBeGreaterThanOrEqual(2);
    expect(l.bal).toBeLessThan(2_000_000);
    expect((g.s.ledger ?? []).some((e) => e.cat === 'interest' && e.amount < 0)).toBe(true);
    expect(g.bank.prepay(l.id, 300_000, 'term').ok).toBe(true);
    const po = g.bank.payoffQuote(l.id)!;
    expect(g.bank.payoff(l.id).ok).toBe(true);
    expect(g.bank.st.loans.length).toBe(0);
    expect(po.total).toBeGreaterThan(0);
    expect(Math.abs(money(g) - m0 - ledgerSince(g, id0))).toBeLessThan(4);
    // 無担保の上限（年収の1/3）と件数の上限
    const big = g.bank.quote({ bank: 'pocket', kind: 'personal', amount: 10_000_000, months: 120, rtype: 'fixed', method: 'annuity' });
    expect(big.approved).toBe(false);
    let n = 0;
    for (let i = 0; i < 30; i++) { const r = g.bank.borrow({ bank: ['lumina', 'teito', 'mirai', 'toukan', 'soukan'][i % 5], kind: 'auto', amount: 300_000, months: 60, rtype: 'fixed', method: 'principal' }); if (r.ok) n++; }
    expect(n).toBeLessThanOrEqual(MAX_LOANS);
    expect(g.bank.liabilities()).toBeLessThan(bkIncome(g) * 1.5);
  });

  test('元金均等と元利均等：元金均等のほうが利息総額が少ない', () => {
    const a = planOf(10_000_000, 3, 120, 'annuity'), p = planOf(10_000_000, 3, 120, 'principal');
    expect(p.interest).toBeLessThan(a.interest);
    expect(p.first).toBeGreaterThan(a.first);
    expect(Math.abs(a.total - a.interest - 10_000_000)).toBeLessThan(2);
  });

  test('延滞・債務不履行：信用スコアが下がり、借金は消えない（預金と相殺）', () => {
    const g = mk(7, 2_000_000); employ(g, 600_000);
    expect(g.bank.depositOrdinary('teito', 200_000).ok).toBe(true);
    const r = g.bank.borrow({ bank: 'teito', kind: 'auto', amount: 3_000_000, months: 36, rtype: 'fixed', method: 'annuity' });
    expect(r.ok).toBe(true);
    const s0 = g.bank.score;
    // 現金をなくして払えなくする（給与も止める）
    g.bank.income = () => 0;
    for (let i = 0; i < 6; i++) { g.s.cash = 0; days(g, 20); }
    const l = g.bank.st.loans[0];
    expect(l).toBeTruthy();
    expect(l.defaulted).toBeDefined();
    expect(g.bank.score).toBeLessThan(s0 - 150);
    expect(g.bank.liabilities()).toBeGreaterThan(2_000_000);
    expect(g.bank.ordinaryOf('teito')).toBeUndefined();
    // 返せば消える
    g.s.cash = 10_000_000;
    expect(g.bank.payoff(l.id).ok).toBe(true);
    expect(g.bank.liabilities()).toBe(0);
  });

  test('信用スコア：300〜850、年収・資産で上がり、延滞で下がる。理由が内訳に出る', () => {
    const base = { day: 0, income: 0, emp: 'none' as const, tenure: 0, netWorth: 1e6, liquid: 1e6, debtService: 0, unsecured: 0, debt: 0, onTime: 0, overdue: false, months: [], ev: [] };
    const low = scoreOf(factors({ ...base, ev: [{ d: 0, k: 'default', pts: -180, t: '' }, { d: 0, k: 'late', pts: -45, t: '' }, { d: 0, k: 'late', pts: -45, t: '' }], debtService: 5e6, overdue: true, netWorth: -1e6 }));
    const high = scoreOf(factors({ ...base, income: 2e7, emp: 'full', tenure: 8, netWorth: 5e8, liquid: 1e8, onTime: 60, months: [1.6e6, 1.6e6, 1.6e6] }));
    expect(low).toBeGreaterThanOrEqual(300); expect(low).toBeLessThan(450);
    expect(high).toBeLessThanOrEqual(850); expect(high).toBeGreaterThan(800);
    const fs = factors({ ...base, income: 5e6, emp: 'full' });
    expect(fs.find((f) => f.key === 'income')!.pts).toBeGreaterThan(0);
  });

  test('銀行の破綻：円の預金は1,000万円まで引き継がれ、超えた分は一部だけ戻る。ローンは引き継ぎ先へ', () => {
    const g = mk(11, 40_000_000); employ(g);
    expect(g.bank.depositOrdinary('asagiri', 15_000_000).ok).toBe(true);
    expect(g.bank.borrow({ bank: 'asagiri', kind: 'auto', amount: 1_000_000, months: 60, rtype: 'fixed', method: 'annuity' }).ok).toBe(true);
    const ta0 = g.totalAssets(), id0 = g.s.nextId, m0 = money(g);
    const b = g.bank.bank('asagiri')!;
    b.equity = b.loans * 0.005; // 自己資本をほぼ失う
    g.bank.resolve(b, 'insolvent');
    expect(b.status).toBe('failed');
    const to = g.bank.bank(b.to!)!;
    expect(g.bank.yenAt(to.id)).toBeCloseTo(INSURED_LIMIT, -2);
    expect(g.bank.st.loans[0].bank).toBe(to.id);
    expect(g.bank.liabilities()).toBeGreaterThan(900_000);
    expect(g.totalAssets()).toBeLessThan(ta0);
    expect(g.totalAssets()).toBeGreaterThan(ta0 - 5_000_000);
    expect(Math.abs(money(g) - m0 - ledgerSince(g, id0))).toBeLessThan(2);
    // 連鎖破綻はしない：同じ国で2年以内の次の危機は公的資金
    const c = g.bank.bank('himawari')!;
    c.equity = c.loans * 0.005;
    g.bank.resolve(c, 'insolvent');
    expect(c.status).not.toBe('failed');
    expect(c.bail).toBeGreaterThan(0);
    // 大手は公的資金
    const m = g.bank.bank('teito')!;
    m.equity = 1; g.bank.resolve(m, 'insolvent');
    expect(m.status === 'ok' || m.status === 'watch').toBe(true);
  });

  test('深刻な不況が続いても銀行がなくならない（20年・不良債権を高くした世界）', () => {
    const g = mk(13);
    const cs = g.s.wx!.countries.find((c) => c.id === 'mizuho')!;
    for (let y = 0; y < 20; y++) {
      for (let m = 0; m < 12; m++) { if (cs.mx) cs.mx.npl = 9 + (y % 3) * 3; days(g, 20); }
    }
    const home = g.bank.open().filter((b) => b.cty === 'mizuho');
    expect(home.length).toBeGreaterThanOrEqual(5);
    expect(home.some((b) => b.kind === 'net')).toBe(true);
    for (const b of g.bank.st.banks) for (const k of ['assets', 'equity', 'deposits', 'loans', 'car'] as const) expect(Number.isFinite(b[k])).toBe(true);
  }, 600_000);

  test('法人融資：審査の項目と、過剰な借入の拒否', () => {
    const g = mk(17, 2e8);
    const r = g.firm.found({ name: '試験商事', ind: 'ec', hq: '蒼都', capital: 5000e4, founderPct: 1, emp: 3, units: 1, policy: 'stable', loan: 0, angel: 0 } as any);
    expect(r.ok).toBe(true);
    const f = g.firm.active()[0];
    const q = corpQuote(g, f, 'startup', 'asagiri', 1000e4);
    expect(q.checks.length).toBe(11);
    expect(q.approved).toBe(true);
    const cash = f.cash;
    expect(corpBorrow(g, f, 'startup', 'asagiri', 1000e4).ok).toBe(true);
    expect(f.cash).toBe(cash + 1000e4);
    expect(f.loans.some((l) => l.prod === 'startup')).toBe(true);
    const huge = corpQuote(g, f, 'capex', 'teito', 1e11);
    expect(huge.approved).toBe(false);
  });

  test('セーブ：v32 のセーブ（銀行なし）を読み込むと銀行が加わり、保存→読み込みで同じ状態', () => {
    const g = mk(19);
    days(g, 3);
    const raw = JSON.parse(JSON.stringify(g.s));
    delete raw.bank;
    const g2 = new Game(raw, new SeededRng(1));
    expect(g2.s.bank!.banks.length).toBeGreaterThan(5);
    expect(g2.s.cash).toBe(g.s.cash);
    g2.bank.depositOrdinary('teito', 1_000_000);
    g2.bank.openTime('lumina', 2_000_000, 6);
    const ta = g2.totalAssets();
    const g3 = new Game(deserialize(serialize(g2.s)), new SeededRng(1));
    expect(g3.totalAssets()).toBeCloseTo(ta, 0);
    expect(g3.bank.depositTotal()).toBeCloseTo(3_000_000, 0);
    expect(SAVE_VERSION).toBeGreaterThanOrEqual(33);
  });
});

function bkIncome(g: Game) { return g.bank.income() + 1; }
