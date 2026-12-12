// 銀行・金融システム（v27・セーブ v33）。Extension として Game につながる。
// ・預金（普通・定期・外貨）・個人向けローン・信用スコア・NPC 銀行の経営・破綻と預金保険
// ・お金の動きはすべて h.pay / h.earn（取引履歴の区分：預金 'deposit'・借入と元金の返済 'borrow'・利息 'interest'・手数料 'bankfee'）
// ・日次処理は stepDay で1日1回（lastDay）、月次処理は月が変わったときに1回（lastMonth）。利息は毎日積み上げて月初・満期・解約で支払う（二重に払わない）
// ・乱数は独自の s.bank.rs。世界経済・メインの乱数は使わない（既存の乱数列を変えない）
// ・不動産ローン（estate）は不動産の画面で扱い、ここでは一覧と合計に含めるだけ（二重に数えない）
import type { CalEvent } from '../calendar';
import type { ExtHost, Extension } from '../ext';
import type { Game } from '../game';
import { SeededRng } from '../rng';
import { pushSideNews } from '../news';
import { COUNTRY_MAP, HOME } from '../wx/countries';
import type { CountryId, CountryState } from '../wx/types';
import {
  BANK_DEF, BANK_DEFS, DEFAULT_AFTER, DEP_NAME, FX_CCYS, INSURED_LIMIT, INTEREST_TAX, LATE_RATE, LOAN_NAME, LOAN_PROD, MAX_DEPOSITS, MAX_LOANS,
  MIN_DEPOSIT, UNSECURED_CAP, termLabel, type DepKind, type LoanKind,
} from './data';
import { annuity, clamp, dueOf, fxRate, fxSpread, loanRateOf, maxDepositRate, minScoreOf, nperOf, ordinaryRate, planOf, pvOf, timeRate, yearlyPay, type Plan, type RateCtx } from './calc';
import { evNow, factors, scoreOf, type CreditIn, type Factor } from './credit';
import { capitalNeed, emptyPL, insolvent, newNpcBank, npcDay, npcMonth, rate, type NpcCtx } from './npc';
import type { BankState, BankTx, CreditEv, Deposit, NpcBank, PLoan } from './types';

const MONTH = 20, YEAR = 240;
type R<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const ng = (error: string): { ok: false; error: string } => ({ ok: false, error });
const man = (v: number) => `${Math.round(v / 1e4).toLocaleString('ja-JP')}万円`;
const yenT = (v: number) => `${Math.round(v).toLocaleString('ja-JP')}円`;

export function newBankState(seed: number, day: number): BankState {
  const r = new SeededRng(((seed >>> 0) ^ 0xba_4c_00_27) >>> 0);
  return {
    v: 1, rs: r.s, lastDay: day - 1, lastMonth: Math.floor(day / MONTH), nid: 1, newsSeq: 0, banks: [], dep: [], loans: [],
    credit: { score: 700, hist: [], ev: [], onTime: 0, estSeen: 700, last: {}, why: null },
    log: [], hist: [], totals: { intGot: 0, intPaid: 0, fees: 0, insured: 0, lost: 0, fxGain: 0 }, events: [], lastFail: {},
  };
}

export interface LoanOpts { bank: string; kind: LoanKind; amount: number; months: number; rtype: 'fixed' | 'variable'; method: 'annuity' | 'principal' }
export interface LoanQuote {
  opts: LoanOpts;
  rate: number;
  spr: number;
  plan: Plan;
  /** 借入可能上限（今の条件で） */
  max: number;
  approved: boolean;
  reasons: string[];
  /** 審査のときに見た数字 */
  checks: { label: string; value: string; ok: boolean }[];
  /** 借りたあとの年間返済額÷年収 */
  dti: number;
}

export class BankSim implements Extension {
  private r: SeededRng;
  constructor(private g: Game, private h: ExtHost) {
    h.s.bank ??= newBankState(h.s.seed, h.day);
    this.r = new SeededRng(this.st.rs);
    const st = this.st;
    // 銀行が足りなければ作る（旧セーブ・新しく足した銀行）
    for (const d of BANK_DEFS) if (!d.reserve && !st.banks.some((b) => b.id === d.id)) st.banks.push(newNpcBank(d.id, h.day, this.country(d.cty)));
    // 不動産ローンの返済の記録（estate の信用スコア）を取り込む：旧セーブの増減を1回だけ出来事として記録
    const est = this.g.estate?.st;
    if (est && !st.credit.hist.length) {
      const d0 = Math.round(est.score - 700);
      if (d0) st.credit.ev.push({ d: h.day, k: 'estate', pts: d0, t: d0 < 0 ? 'これまでの不動産ローンの延滞・競売' : 'これまでの不動産ローンの返済' });
      st.credit.estSeen = est.score;
    }
  }
  get st(): BankState { return this.h.s.bank!; }
  get day() { return this.h.day; }
  private rnd() { const x = this.r.next(); this.st.rs = this.r.s; return x; }

  // ================= 参照 =================
  country(id: CountryId): CountryState | null { const w = this.g.wx; return w?.ready ? w.country(id) ?? null : null; }
  rateCtx(): RateCtx {
    const g = this.g;
    return {
      home: g.s.economy.rate,
      rate: (c) => (c === HOME ? g.s.economy.rate : this.country(c)?.rate ?? 2),
      yc: (c) => this.country(c)?.mx?.yc ?? null,
      fx: (c) => (c === HOME ? 1 : g.wx?.ready ? g.wx.fx(c) : COUNTRY_MAP[c]?.fx0 ?? 1),
    };
  }
  bank(id: string): NpcBank | undefined { return this.st.banks.find((b) => b.id === id); }
  /** 取引できる銀行（破綻・合併で消えた銀行を除く） */
  open(): NpcBank[] { return this.st.banks.filter((b) => b.status !== 'failed' && b.status !== 'merged'); }
  /** 口座の引き継ぎ先をたどる */
  successor(id: string): string { let b = this.bank(id); let n = 0; while (b && b.to && n++ < 10) b = this.bank(b.to); return b?.id ?? id; }
  offers(bank: string, kind: DepKind | LoanKind): boolean {
    const p = BANK_DEF[bank]?.products;
    if (!p) return true;
    if (kind === 'ordinary' || kind === 'time' || kind === 'fx') return !p.dep || p.dep.includes(kind);
    return !p.loan || p.loan.includes(kind as LoanKind);
  }
  floor(): number { return maxDepositRate(this.rateCtx(), this.st.banks); }

  // ================= 預金 =================
  depValue(d: Deposit): number { return d.ccy ? d.bal * this.rateCtx().fx(d.ccy) : d.bal; }
  /** 預金の合計（円換算） */
  depositTotal(): number { return this.st.dep.reduce((a, d) => a + this.depValue(d), 0); }
  /** 1つの銀行の円の預金（元本＋経過利息）。預金保険の上限との比較に使う */
  yenAt(bank: string): number { return this.st.dep.filter((d) => d.bank === bank && !d.ccy).reduce((a, d) => a + d.bal + d.ai, 0); }
  ordinaryOf(bank: string): Deposit | undefined { return this.st.dep.find((d) => d.bank === bank && d.kind === 'ordinary'); }
  rateFor(bank: string, kind: DepKind, term: number, ccy?: CountryId): number {
    const c = this.rateCtx(), b = this.bank(bank);
    return kind === 'ordinary' ? ordinaryRate(c, bank, b) : kind === 'time' ? timeRate(c, bank, term, b) : fxRate(c, bank, ccy ?? 'armelia', term, b);
  }
  private canDeposit(bank: string, kind: DepKind, amount: number): string | null {
    const b = this.bank(bank);
    if (!b || b.status === 'failed' || b.status === 'merged') return 'この銀行とは取引できません';
    if (!this.offers(bank, kind)) return `${b.name}は${DEP_NAME[kind]}を扱っていません`;
    if (!(amount >= MIN_DEPOSIT) || !Number.isFinite(amount)) return `${MIN_DEPOSIT.toLocaleString('ja-JP')}円以上を入力してください`;
    if (amount > this.h.s.cash) return `現金が足りません（現金 ${yenT(this.h.s.cash)}）`;
    if (this.st.dep.length >= MAX_DEPOSITS) return `預金は${MAX_DEPOSITS}件までです`;
    return null;
  }
  private tx(t: BankTx) { this.st.log.unshift(t); if (this.st.log.length > 300) this.st.log.length = 300; }

  /** 普通預金に預ける */
  depositOrdinary(bank: string, amount: number): R {
    amount = Math.floor(amount);
    const e = this.canDeposit(bank, 'ordinary', amount);
    if (e) return ng(e);
    const b = this.bank(bank)!;
    if (!this.h.pay(amount, 'deposit', `${b.name} 普通預金に預け入れ`)) return ng('支払いに失敗しました');
    let d = this.ordinaryOf(bank);
    if (!d) { d = { id: this.st.nid++, bank, kind: 'ordinary', bal: 0, rate: this.rateFor(bank, 'ordinary', 0), term: 0, start: this.day, ai: 0, got: 0 }; this.st.dep.push(d); }
    d.bal += amount;
    this.tx({ d: this.day, t: `${b.name} 普通預金に預け入れ`, a: amount, bank, k: 'dep' });
    this.h.changed();
    return { ok: true };
  }
  /** 定期預金を作る */
  openTime(bank: string, amount: number, term: number, roll = true): R<{ id: number }> {
    amount = Math.floor(amount);
    const e = this.canDeposit(bank, 'time', amount);
    if (e) return ng(e);
    if (![1, 3, 6, 12, 36, 60].includes(term)) return ng('期間を選んでください');
    const b = this.bank(bank)!;
    const rate = this.rateFor(bank, 'time', term);
    if (!this.h.pay(amount, 'deposit', `${b.name} 定期預金（${termLabel(term)}）に預け入れ`)) return ng('支払いに失敗しました');
    const d: Deposit = { id: this.st.nid++, bank, kind: 'time', bal: amount, rate, term, start: this.day, due: this.day + term * MONTH, roll, ai: 0, got: 0 };
    this.st.dep.push(d);
    this.tx({ d: this.day, t: `${b.name} 定期預金（${termLabel(term)}・年${rate.toFixed(3)}%）`, a: amount, bank, k: 'dep' });
    this.h.changed();
    return { ok: true, id: d.id };
  }
  /** 外貨預金を作る（円を外貨に替えて預ける。term=0 は外貨普通預金） */
  openFx(bank: string, ccy: CountryId, yenAmount: number, term: number, roll = true): R<{ id: number; fc: number }> {
    yenAmount = Math.floor(yenAmount);
    const e = this.canDeposit(bank, 'fx', yenAmount);
    if (e) return ng(e);
    if (!FX_CCYS.includes(ccy)) return ng('この通貨は扱っていません');
    if (![0, 1, 3, 6, 12].includes(term)) return ng('期間を選んでください');
    const b = this.bank(bank)!;
    const fx = this.rateCtx().fx(ccy);
    if (!(fx > 0)) return ng('為替が取得できません');
    const tts = fx * (1 + fxSpread(bank));
    const fc = Math.floor((yenAmount / tts) * 100) / 100;
    const name = COUNTRY_MAP[ccy].ccy.name;
    if (!this.h.pay(yenAmount, 'deposit', `${b.name} 外貨預金（${name}）に預け入れ`)) return ng('支払いに失敗しました');
    let d = term === 0 ? this.st.dep.find((x) => x.bank === bank && x.kind === 'fx' && x.ccy === ccy && x.term === 0) : undefined;
    if (d) { d.fx0 = ((d.fx0 ?? fx) * d.bal + tts * fc) / (d.bal + fc); d.bal += fc; }
    else { d = { id: this.st.nid++, bank, kind: 'fx', ccy, bal: fc, rate: this.rateFor(bank, 'fx', term, ccy), term, start: this.day, due: term ? this.day + term * MONTH : undefined, roll: term ? roll : undefined, ai: 0, got: 0, fx0: tts }; this.st.dep.push(d); }
    this.tx({ d: this.day, t: `${b.name} ${name}を購入（1${name}＝${tts.toFixed(2)}円）`, a: yenAmount, bank, k: 'fx' });
    this.h.changed();
    return { ok: true, id: d.id, fc };
  }
  /** 中途解約・引き出しの見積もり */
  withdrawQuote(id: number, amount?: number): { yen: number; interest: number; tax: number; penalty: number; fx?: number; note: string } | null {
    const d = this.st.dep.find((x) => x.id === id);
    if (!d) return null;
    const amt = Math.min(d.bal, amount ?? d.bal);
    if (d.kind === 'ordinary') { const it = d.bal > 0 ? d.ai * (amt / d.bal) : 0; return { yen: amt, interest: it, tax: Math.floor(it * INTEREST_TAX), penalty: 0, note: '普通預金はいつでも引き出せます。経過した分の利息も受け取ります' }; }
    if (d.kind === 'time') {
      // 中途解約：預けた日からの利息を普通預金の金利で計算（約定の金利で受け取れなかった分を損失として表示）
      const days = this.day - d.start;
      const ord = this.rateFor(d.bank, 'ordinary', 0);
      const it = d.bal * ord / 100 * days / YEAR;
      const full = d.bal * d.rate / 100 * days / YEAR;
      return { yen: d.bal, interest: it, tax: Math.floor(it * INTEREST_TAX), penalty: Math.max(0, full - it), note: `満期（${termLabel(d.term)}）の前に解約すると、利息は普通預金の金利（年${ord.toFixed(3)}%）で計算されます` };
    }
    const fx = this.rateCtx().fx(d.ccy!);
    const ttb = fx * (1 - fxSpread(d.bank));
    const early = d.term > 0 && d.due !== undefined && this.day < d.due;
    const base = early ? amt : amt + (d.bal > 0 ? d.ai * (amt / d.bal) : 0) * (1 - INTEREST_TAX);
    return { yen: Math.floor(base * ttb), interest: 0, tax: 0, penalty: early ? Math.floor(d.bal * d.rate / 100 * (this.day - d.start) / YEAR * ttb) : 0, fx: ttb, note: early ? '外貨定期を満期の前に解約すると、経過した分の利息は受け取れません' : `外貨を円に替えて受け取ります（1${COUNTRY_MAP[d.ccy!].ccy.name}＝${ttb.toFixed(2)}円）` };
  }
  /** 引き出す・解約する（amount を省くと全額。定期は全額だけ） */
  withdraw(id: number, amount?: number): R<{ yen: number }> {
    const st = this.st, d = st.dep.find((x) => x.id === id);
    if (!d) return ng('この預金はありません');
    const b = this.bank(d.bank);
    const bn = b?.name ?? d.bank;
    if (b && (b.status === 'failed')) return ng('破綻の処理中です');
    if (d.kind === 'time') amount = undefined;
    const amt = amount === undefined ? d.bal : Math.min(d.bal, Math.floor(amount * 100) / 100);
    if (!(amt > 0)) return ng('金額を入力してください');
    const q = this.withdrawQuote(id, amt)!;
    if (d.kind === 'fx') {
      const fc = amt;
      const it = d.bal > 0 ? d.ai * (fc / d.bal) : 0;
      d.ai -= it; d.bal -= fc;
      if (q.yen > 0) this.h.earn(q.yen, 'deposit', `${bn} 外貨預金（${COUNTRY_MAP[d.ccy!].ccy.name}）を円で引き出し`);
      st.totals.fxGain += q.yen - fc * (d.fx0 ?? q.fx ?? 0);
      this.tx({ d: this.day, t: `${bn} ${COUNTRY_MAP[d.ccy!].ccy.name}を売却（1${COUNTRY_MAP[d.ccy!].ccy.name}＝${(q.fx ?? 0).toFixed(2)}円）`, a: -q.yen, bank: d.bank, k: 'fx' });
      if (d.bal <= 0.005) st.dep = st.dep.filter((x) => x !== d);
      this.h.changed();
      return { ok: true, yen: q.yen };
    }
    // 円の預金：元本と利息（税引後）
    const net = Math.floor(q.interest - q.tax);
    d.bal -= amt;
    if (d.kind === 'ordinary') d.ai = Math.max(0, d.ai - q.interest);
    this.h.earn(amt, 'deposit', `${bn} ${DEP_NAME[d.kind]}${d.kind === 'time' ? 'を解約' : 'から引き出し'}`);
    if (net > 0) { this.h.earn(net, 'interest', `${bn} ${DEP_NAME[d.kind]}の利息（税引後）`); d.got += net; st.totals.intGot += net; }
    this.tx({ d: this.day, t: `${bn} ${DEP_NAME[d.kind]}${d.kind === 'time' ? 'を中途解約' : 'から引き出し'}`, a: -amt, bank: d.bank, k: 'wd' });
    if (d.bal <= 0.5 && (d.kind === 'time' || d.ai <= 0.5)) st.dep = st.dep.filter((x) => x !== d);
    this.h.changed();
    return { ok: true, yen: amt + Math.max(0, net) };
  }
  /** 満期の受取予定額（税引後） */
  maturityValue(d: Deposit): number {
    if (d.kind === 'ordinary') return d.bal;
    const it = d.bal * d.rate / 100 * d.term / 12;
    return d.bal + it * (1 - INTEREST_TAX);
  }
  setRoll(id: number, roll: boolean): R { const d = this.st.dep.find((x) => x.id === id); if (!d || d.term === 0) return ng('この預金には満期がありません'); d.roll = roll; this.h.changed(); return { ok: true }; }

  // ================= 信用スコア =================
  income(): number {
    const g = this.g, c = g.career;
    if (!c) return 0;
    const a = c.monthlyAvg(6);
    const job = c.st.job ? c.monthlyPay() * 12 : 0;
    const exec = (g.firm?.active() ?? []).filter((f) => f.playerCeo).reduce((s, f) => s + (f.execPay ?? 0) * 12, 0);
    const solo = g.solo ? g.solo.dailyEstimate() * YEAR : 0;
    return Math.max(0, Math.round(Math.max(job, (a.salary + a.bonus) * 12) + Math.max(0, a.side) * 12 + Math.max(0, a.rent) * 12 + Math.max(0, a.dividend) * 12 + exec + solo));
  }
  empType(): CreditIn['emp'] {
    const c = this.g.career;
    const j = c?.st.job;
    if (j) return j.type;
    if ((this.g.firm?.active() ?? []).some((f) => f.playerCeo && f.execPay > 0)) return 'exec';
    if (c?.st.mode === 'freelance') return 'freelance';
    if (c?.st.mode === 'retired') return 'retired';
    return 'none';
  }
  /** 不動産ローンの年間返済額・残高 */
  private estateDebt() { const ls = this.g.estate?.st.loans ?? []; return { pay: ls.reduce((a, l) => a + l.payment * 12, 0), bal: this.g.estate ? this.g.estate.liabilities() : 0 }; }
  creditIn(extra?: { pay: number; debt: number; unsecured: number }): CreditIn {
    const g = this.g, st = this.st;
    const ed = this.estateDebt();
    const own = st.loans.reduce((a, l) => a + yearlyPay(l), 0);
    const unsec = st.loans.filter((l) => LOAN_PROD[l.kind].unsecured).reduce((a, l) => a + l.bal, 0);
    const debt = this.liabilities() + ed.bal;
    const cur = Math.floor(this.day / MONTH);
    const months = (g.career?.st.inc ?? []).filter((x) => x.m < cur && x.m >= cur - 6).map((x) => x.salary + x.bonus + x.side + Math.max(0, x.rent) + x.conv + x.dividend);
    const ten = g.career?.st.job ? g.career.tenureYears() : this.empType() === 'exec' ? Math.max(0, ...(g.firm?.active() ?? []).filter((f) => f.playerCeo).map((f) => (this.day - f.founded) / YEAR)) : 0;
    return {
      day: this.day, income: this.income(), emp: this.empType(), tenure: ten,
      netWorth: g.totalAssets(), liquid: g.s.cash + this.depositTotal(),
      debtService: own + ed.pay + (extra?.pay ?? 0), unsecured: unsec + (extra?.unsecured ?? 0), debt: debt + (extra?.debt ?? 0),
      onTime: st.credit.onTime, overdue: st.loans.some((l) => l.overdue > 0) || (g.estate?.st.loans ?? []).some((l) => l.overdue > 0),
      months, ev: st.credit.ev,
    };
  }
  factorsNow(): Factor[] { return factors(this.creditIn()); }
  get score(): number { return this.st.credit.score; }
  /** 出来事を記録（信用スコアに反映） */
  private creditEv(k: CreditEv['k'], pts: number, t: string) {
    const ev = this.st.credit.ev;
    ev.push({ d: this.day, k, pts, t });
    if (ev.length > 80) ev.splice(0, ev.length - 80);
    this.refreshScore();
  }
  /** 信用スコアを計算し直し、不動産の審査に使う値（estate）にも書く */
  refreshScore() {
    const cr = this.st.credit;
    const est = this.g.estate?.st;
    // 不動産ローンの返済・延滞・競売で estate の値が動いた分を、出来事として取り込む
    if (est) {
      const delta = Math.round(est.score - cr.estSeen);
      if (delta) {
        const last = cr.ev[cr.ev.length - 1];
        if (delta > 0 && last && last.k === 'estate' && last.pts > 0 && this.day - last.d < MONTH * 6) last.pts += delta;
        else cr.ev.push({ d: this.day, k: 'estate', pts: delta, t: delta < 0 ? '不動産ローンの延滞・競売' : '不動産ローンの期日どおりの返済・完済' });
      }
    }
    cr.ev = cr.ev.filter((e) => Math.abs(evNow(e, this.day)) >= 0.5 || this.day - e.d < MONTH);
    const v = scoreOf(factors(this.creditIn()));
    cr.score = v;
    if (est) { est.score = v; cr.estSeen = v; }
  }

  // ================= 個人向けローン =================
  /** 借入可能上限と審査 */
  quote(o: LoanOpts): LoanQuote {
    const st = this.st, c = this.rateCtx();
    const p = LOAN_PROD[o.kind];
    const b = this.bank(o.bank);
    const months = o.kind === 'card' ? 1 : Math.round(o.months);
    const amount = Math.floor(o.amount);
    const score = this.score;
    const { rate, spr } = loanRateOf(c, o.bank, o.kind, o.rtype, Math.max(12, months), score, this.floor());
    const method = o.kind === 'card' ? 'revolving' : o.method;
    const plan = planOf(amount, rate, o.kind === 'card' ? 1 : months, method);
    const inc = this.income();
    const liquid = this.h.s.cash + this.depositTotal();
    // 返済能力：年収＋手元資金の5%（資産で暮らす人も少しは借りられる）
    const capacity = inc + Math.max(0, liquid) * 0.05;
    const x = this.creditIn();
    const newPay = o.kind === 'card' ? Math.max(10_000, amount * 0.03) * 12 + amount * rate / 100 : method === 'principal' ? (amount / months + amount * rate / 1200) * 12 : plan.first * 12;
    const dti = capacity > 0 ? (x.debtService + newPay) / capacity : 99;
    const strict = BANK_DEF[o.bank]?.strict ?? 0.5;
    const maxDti = 0.3 + (1 - strict) * 0.15;
    const unsecNow = st.loans.filter((l) => LOAN_PROD[l.kind].unsecured).reduce((a, l) => a + (l.limit ?? l.bal), 0);
    // 上限：商品の上限・年収の倍率・総量の上限・返済比率の上限
    const roomPay = Math.max(0, maxDti * capacity - x.debtService) / 12;
    const byDti = o.kind === 'card' ? roomPay / 0.04 : method === 'principal' ? roomPay / (1 / Math.max(1, months) + rate / 1200) : pvOf(roomPay, rate, months);
    let max = Math.min(p.max, byDti, p.incMult > 0 ? capacity * p.incMult : Infinity);
    if (p.unsecured) max = Math.min(max, Math.max(0, capacity * UNSECURED_CAP - unsecNow));
    if (o.kind === 'edu') max = Math.min(max, p.max);
    if (b?.kind === 'regional') max = Math.min(max, 30_000_000);
    max = Math.max(0, Math.floor(max / 1e4) * 1e4);
    const reasons: string[] = [];
    const checks: LoanQuote['checks'] = [];
    const minScore = minScoreOf(o.bank);
    checks.push({ label: '信用スコア', value: `${score}（この銀行の目安 ${minScore}以上）`, ok: score >= minScore });
    checks.push({ label: '年収（返済能力）', value: inc > 0 ? man(inc) : '継続的な収入なし', ok: capacity > 0 });
    checks.push({ label: '返済比率（年間の返済÷年収）', value: `${Math.round(dti * 100)}%（上限 ${Math.round(maxDti * 100)}%）`, ok: dti <= maxDti });
    if (p.unsecured) checks.push({ label: '無担保の借入の合計', value: `${man(unsecNow + amount)}（年収の1/3まで）`, ok: unsecNow + amount <= capacity * UNSECURED_CAP });
    if (!b || b.status === 'failed' || b.status === 'merged') reasons.push('この銀行とは取引できません');
    else if (b.status === 'run' || b.status === 'stress') reasons.push(`${b.name}は経営の立て直し中のため、新しい融資を止めています`);
    if (b && !this.offers(o.bank, o.kind)) reasons.push(`${b.name}は${LOAN_NAME[o.kind]}を扱っていません`);
    if (p.viaEstate) reasons.push('住宅ローン・不動産投資ローンは、不動産の画面で物件を選んで申し込みます');
    if (!(amount > 0)) reasons.push('借入希望額を入力してください');
    if (amount > p.max) reasons.push(`この商品の上限（${man(p.max)}）を超えています`);
    if (o.kind !== 'card' && (months < p.minM || months > p.maxM)) reasons.push(`借入期間は${p.minM}〜${p.maxM}か月です`);
    if (st.loans.length >= MAX_LOANS) reasons.push(`同時に借りられるのは${MAX_LOANS}件までです`);
    if (o.kind === 'card' && st.loans.some((l) => l.kind === 'card' && l.bank === o.bank)) reasons.push('この銀行のカードローンはすでに契約しています（限度額の中で借りられます）');
    if (st.loans.some((l) => l.defaulted !== undefined)) reasons.push('債務不履行のローンが残っています');
    if (x.overdue) reasons.push('延滞中のローンがあります（先に延滞分を返済してください）');
    if (score < minScore) reasons.push(`信用スコアがこの銀行の基準（${minScore}）に届いていません`);
    if (capacity <= 0) reasons.push('返済に充てる収入がありません（仕事・事業の収入があると借りられます）');
    else if (dti > maxDti) reasons.push(`返済の負担が重すぎます（年間の返済が年収の${Math.round(dti * 100)}%。この銀行の上限は${Math.round(maxDti * 100)}%）`);
    if (p.unsecured && unsecNow + amount > capacity * UNSECURED_CAP) reasons.push('無担保の借入（個人ローン・カードローン）の合計が年収の1/3を超えます');
    if (o.kind === 'edu') {
      const cs = this.g.career?.st;
      const enrolled = !!cs && (!!cs.school || cs.schoolApps.length > 0 || cs.courses.length > 0);
      checks.push({ label: '学校・講座', value: enrolled ? '在学中・入学予定・受講中' : 'なし', ok: enrolled });
      if (!enrolled) reasons.push('教育ローンは、学校に在学中か入学予定、または講座を受講中のときに借りられます');
    }
    if (o.kind === 'auto' && amount > 0 && amount < 300_000) reasons.push('自動車ローンは30万円からです');
    if (!reasons.length && amount > max) reasons.push(`借入可能上限（${man(max)}）を超えています`);
    return { opts: { ...o, months }, rate, spr: o.rtype === 'variable' ? spr : 0, plan, max, approved: reasons.length === 0, reasons, checks, dti };
  }
  /** 借りる（審査に通ったときだけ） */
  borrow(o: LoanOpts): R<{ id: number }> {
    if (!Number.isFinite(o.amount) || !Number.isFinite(o.months)) return ng('条件を正しく入力してください');
    const q = this.quote(o);
    if (!q.approved) return ng(`審査に通りませんでした：${q.reasons[0]}`);
    const b = this.bank(o.bank)!;
    const amount = Math.floor(o.amount);
    const card = o.kind === 'card';
    const months = card ? 0 : q.opts.months;
    const method = card ? 'revolving' : o.method;
    const pay = card ? 0 : method === 'principal' ? Math.ceil(amount / months) : annuity(amount, q.rate, months);
    const l: PLoan = {
      id: this.st.nid++, bank: o.bank, kind: o.kind, rtype: card ? 'variable' : o.rtype, method, rate: q.rate, spr: q.spr, principal: amount, bal: card ? 0 : amount,
      months, paid: 0, pay, limit: card ? amount : undefined, start: this.day, overdue: 0, missed: 0, paidInt: 0, paidPrin: 0, ai: 0, next: this.nextPayDay(this.day),
    };
    if (card) l.spr = q.rate - this.rateCtx().home;
    this.st.loans.push(l);
    if (!card) {
      this.h.earn(amount, 'borrow', `${b.name} ${LOAN_NAME[o.kind]}の借入`);
      this.tx({ d: this.day, t: `${b.name} ${LOAN_NAME[o.kind]}（年${q.rate.toFixed(2)}%・${months}か月）`, a: amount, bank: o.bank, k: 'loan' });
    } else this.tx({ d: this.day, t: `${b.name} カードローンを契約（限度額 ${man(amount)}・年${q.rate.toFixed(2)}%）`, a: 0, bank: o.bank, k: 'loan' });
    this.refreshScore();
    this.h.changed();
    return { ok: true, id: l.id };
  }
  /** 次の返済日：月の1日。借りてから10日以内なら翌月の1日 */
  private nextPayDay(day: number): number { let d = (Math.floor(day / MONTH) + 1) * MONTH; if (d - day < 10) d += MONTH; return d; }
  loan(id: number) { return this.st.loans.find((l) => l.id === id); }
  /** カードローン：限度額の中で借りる */
  cardDraw(id: number, amount: number): R {
    const l = this.loan(id);
    amount = Math.floor(amount);
    if (!l || l.kind !== 'card') return ng('カードローンがありません');
    if (l.defaulted !== undefined || l.overdue > 0) return ng('延滞中は借りられません');
    const b = this.bank(l.bank);
    if (!b || b.status === 'failed' || b.status === 'stress' || b.status === 'run') return ng('この銀行は新しい貸出を止めています');
    if (!(amount >= 10_000)) return ng('1万円以上で入力してください');
    if (l.bal + amount > (l.limit ?? 0)) return ng(`限度額を超えます（あと ${yenT(Math.max(0, (l.limit ?? 0) - l.bal))}）`);
    l.bal += amount; l.principal += amount;
    if (l.next < this.day) l.next = this.nextPayDay(this.day);
    this.h.earn(amount, 'borrow', `${b.name} カードローンの借入`);
    this.tx({ d: this.day, t: `${b.name} カードローンで借入`, a: amount, bank: l.bank, k: 'loan' });
    this.refreshScore();
    this.h.changed();
    return { ok: true };
  }
  /** 繰上返済の見積もり。mode：term＝期間を短く、payment＝毎月の返済を軽く */
  prepayQuote(id: number, amount: number, mode: 'term' | 'payment') {
    const l = this.loan(id);
    if (!l) return null;
    const fee = l.kind === 'card' ? 0 : BANK_DEF[l.bank]?.fee ?? 0;
    const amt = Math.min(Math.floor(amount), l.bal);
    const left = Math.max(1, l.months - l.paid);
    const after = l.bal - amt;
    let pay = l.pay, months = left;
    if (l.method === 'annuity') {
      if (mode === 'payment') pay = annuity(after, l.rate, left);
      else months = Math.min(left, nperOf(after, l.rate, l.pay));
    } else if (l.method === 'principal') {
      if (mode === 'payment') pay = Math.ceil(after / left);
      else months = Math.ceil(after / Math.max(1, l.pay));
    }
    const before = planOf(l.bal, l.rate, left, l.method === 'revolving' ? 'revolving' : l.method);
    const aft = l.method === 'annuity' && mode === 'term' ? { interest: Math.max(0, pay * months - after) } : planOf(after, l.rate, months, l.method === 'revolving' ? 'revolving' : l.method);
    return { amt, fee, pay, months, saved: Math.max(0, before.interest - aft.interest), after };
  }
  prepay(id: number, amount: number, mode: 'term' | 'payment' = 'term'): R<{ saved: number }> {
    const l = this.loan(id);
    if (!l) return ng('このローンはありません');
    if (l.overdue > 0) return ng('先に延滞分を返済してください');
    const q = this.prepayQuote(id, amount, mode)!;
    if (!(q.amt > 0)) return ng('金額を入力してください');
    if (q.amt + q.fee > this.h.s.cash) return ng(`現金が足りません（必要 ${yenT(q.amt + q.fee)}）`);
    const bn = this.bank(l.bank)?.name ?? l.bank;
    if (!this.h.pay(q.amt, 'borrow', `${bn} ${LOAN_NAME[l.kind]}の繰上返済`)) return ng('支払いに失敗しました');
    if (q.fee > 0 && this.h.pay(q.fee, 'bankfee', `${bn} 繰上返済の手数料`)) this.st.totals.fees += q.fee;
    l.bal -= q.amt; l.paidPrin += q.amt;
    if (l.method !== 'revolving') {
      if (mode === 'payment') l.pay = q.pay;
      else l.months = l.paid + q.months;
    }
    this.tx({ d: this.day, t: `${bn} ${LOAN_NAME[l.kind]}を繰上返済`, a: -q.amt, bank: l.bank, k: 'pay' });
    if (l.bal <= 0.5 && l.kind !== 'card') this.closeLoan(l, true);
    this.refreshScore();
    this.h.changed();
    return { ok: true, saved: q.saved };
  }
  /** 一括返済の見積もり（残高＋経過利息＋延滞分＋手数料） */
  payoffQuote(id: number) {
    const l = this.loan(id);
    if (!l) return null;
    const fee = l.kind === 'card' || l.bal <= 0 ? 0 : BANK_DEF[l.bank]?.fee ?? 0;
    const interest = Math.round(l.ai);
    return { principal: Math.ceil(l.bal), interest, overdue: Math.round(l.overdue), fee, total: Math.ceil(l.bal) + interest + Math.round(l.overdue) + fee };
  }
  payoff(id: number): R {
    const l = this.loan(id);
    if (!l) return ng('このローンはありません');
    const q = this.payoffQuote(id)!;
    if (q.total > this.h.s.cash) return ng(`現金が足りません（必要 ${yenT(q.total)}）`);
    const bn = this.bank(l.bank)?.name ?? l.bank;
    this.settle(l, q.principal, q.interest, q.overdue, `${bn} ${LOAN_NAME[l.kind]}の一括返済`);
    if (q.fee > 0 && this.h.pay(q.fee, 'bankfee', `${bn} 一括返済の手数料`)) this.st.totals.fees += q.fee;
    l.ai = 0;
    if (l.kind === 'card') { l.overdue = 0; l.missed = 0; this.refreshScore(); this.h.changed(); return { ok: true }; }
    this.closeLoan(l, true);
    this.refreshScore();
    this.h.changed();
    return { ok: true };
  }
  /** 延滞分だけを返す */
  payOverdue(id: number): R {
    const l = this.loan(id);
    if (!l || l.overdue <= 0) return ng('延滞はありません');
    const a = Math.round(l.overdue);
    if (a > this.h.s.cash) return ng(`現金が足りません（必要 ${yenT(a)}）`);
    const bn = this.bank(l.bank)?.name ?? l.bank;
    this.settle(l, 0, 0, a, `${bn} ${LOAN_NAME[l.kind]}の延滞分の返済`);
    if (l.defaulted === undefined) l.missed = 0;
    this.refreshScore();
    this.h.changed();
    return { ok: true };
  }
  /** 元金・利息・延滞分を払う（現金が足りることを確かめてから呼ぶ）。延滞分のうち元金（ovp）は元金として記録する */
  private settle(l: PLoan, principal: number, interest: number, overdue: number, label: string) {
    const st = this.st;
    const prin = Math.min(principal, Math.ceil(l.bal));
    const ovPrin = Math.min(overdue, Math.round(l.ovp ?? 0));
    const p = prin + ovPrin;
    if (p > 0 && this.h.pay(p, 'borrow', `${label}（元金）`)) { l.bal = Math.max(0, l.bal - prin); l.ovp = Math.max(0, (l.ovp ?? 0) - ovPrin); l.overdue = Math.max(0, l.overdue - ovPrin); l.paidPrin += p; }
    const it = interest + (overdue - ovPrin);
    if (it > 0 && this.h.pay(it, 'interest', `${label}（利息${overdue ? '・遅延損害金' : ''}）`)) { l.paidInt += it; st.totals.intPaid += it; l.overdue = Math.max(0, l.overdue - (overdue - ovPrin)); }
    if (l.overdue < 0.5) { l.overdue = 0; l.ovp = 0; }
    this.tx({ d: this.day, t: label, a: -(p + it), bank: l.bank, k: 'pay' });
  }
  private closeLoan(l: PLoan, completed: boolean) {
    this.st.loans = this.st.loans.filter((x) => x !== l);
    if (completed) {
      this.creditEv('payoff', 10, `${LOAN_NAME[l.kind]}を完済`);
      this.h.notify(`${LOAN_NAME[l.kind]}（${this.bank(l.bank)?.name ?? ''}）を完済しました`, 'gold');
    }
  }
  /** 借り換え：別の銀行の同じ種類のローンで今の残高を借りて、今のローンを一括返済する */
  refinanceQuote(id: number, bank: string, rtype: 'fixed' | 'variable' = 'fixed') {
    const l = this.loan(id);
    if (!l || l.kind === 'card') return null;
    const left = Math.max(this.minMonths(l.kind), l.months - l.paid);
    const po = this.payoffQuote(id)!;
    const q = this.quote({ bank, kind: l.kind, amount: po.total - po.fee, months: left, rtype, method: l.method === 'principal' ? 'principal' : 'annuity' });
    const nowPlan = planOf(l.bal, l.rate, Math.max(1, l.months - l.paid), l.method === 'principal' ? 'principal' : 'annuity');
    return { q, saved: nowPlan.interest - q.plan.interest - po.fee, payoff: po };
  }
  private minMonths(k: LoanKind) { return LOAN_PROD[k].minM; }
  refinance(id: number, bank: string, rtype: 'fixed' | 'variable' = 'fixed'): R {
    const l = this.loan(id);
    if (!l) return ng('このローンはありません');
    if (l.bank === bank) return ng('同じ銀行への借り換えはできません');
    const rq = this.refinanceQuote(id, bank, rtype);
    if (!rq) return ng('このローンは借り換えできません');
    if (!rq.q.approved) return ng(`審査に通りませんでした：${rq.q.reasons[0]}`);
    // 新しいローンを先に組んでから、今のローンを一括返済（どちらかが失敗したら元に戻す）
    const cash0 = this.h.s.cash;
    if (rq.payoff.total - rq.q.opts.amount > cash0) return ng('手数料の分の現金が足りません');
    const r1 = this.borrow(rq.q.opts);
    if (!r1.ok) return r1;
    const r2 = this.payoff(id);
    if (!r2.ok) return r2;
    return { ok: true };
  }

  // ================= 毎日・毎月の処理 =================
  stepDay(day: number): void {
    const st = this.st;
    if (day <= st.lastDay) return;
    st.lastDay = day;
    const c = this.rateCtx();
    // --- 利息の積み上げ（1日分。休日も含む）
    for (const d of st.dep) {
      if (d.kind === 'time') continue;
      d.ai += d.bal * d.rate / 100 / YEAR;
    }
    for (const l of st.loans) if (l.bal > 0) {
      l.ai += l.bal * l.rate / 100 / YEAR;
      if (l.overdue > 0) l.overdue += l.overdue * LATE_RATE / 100 / YEAR;
    }
    // --- 満期
    for (const d of [...st.dep]) if (d.due !== undefined && day >= d.due) this.mature(d);
    // --- NPC 銀行（毎日：預金の流出と流動性）
    const x = this.npcCtx();
    for (const b of st.banks) npcDay(b, x);
    this.linkMacroFailures(day);
    for (const b of [...st.banks]) if (insolvent(b)) this.resolve(b, 'insolvent');
    // --- 月次
    const m = Math.floor(day / MONTH);
    if (m > st.lastMonth) {
      st.lastMonth = m;
      for (const b of st.banks) npcMonth(b, x, m);
      for (const b of [...st.banks]) if (insolvent(b)) this.resolve(b, 'insolvent');
      this.systemic(day);
      this.mergers(day);
      this.founding(day);
      this.monthlyDeposits(c);
      // 変動金利の見直し（月1回）
      for (const l of st.loans) if (l.rtype === 'variable' && l.defaulted === undefined) {
        const nr = Math.round(clamp(c.home + l.spr, this.floor() + 0.5, 18) * 1000) / 1000;
        if (nr !== l.rate) {
          const before = l.pay;
          l.rate = nr;
          if (l.method === 'annuity') l.pay = annuity(l.bal, l.rate, Math.max(1, l.months - l.paid));
          if (l.pay !== before && l.method === 'annuity') this.h.notify(`${LOAN_NAME[l.kind]}の変動金利が年${nr.toFixed(2)}%になり、毎月の返済が${yenT(l.pay)}になりました`, l.pay > before ? 'neg' : 'pos');
        }
      }
    }
    // --- 返済日
    for (const l of [...st.loans]) if (day >= l.next) this.payMonth(l);
    // --- 信用スコア（毎日。変化の理由は月1回まとめる）
    this.refreshScore();
    if (m > (st.hist[st.hist.length - 1]?.m ?? -1)) this.monthlyRecord(m);
  }
  stepTick(): void { /* 日次だけ */ }

  private monthlyDeposits(c: RateCtx) {
    const st = this.st;
    for (const d of [...st.dep]) {
      if (d.kind === 'time') continue;
      // 普通預金の金利は毎月見直す
      d.rate = d.kind === 'ordinary' ? ordinaryRate(c, d.bank, this.bank(d.bank)) : d.term === 0 ? fxRate(c, d.bank, d.ccy!, 0, this.bank(d.bank)) : d.rate;
      const gross = d.ai;
      if (d.kind === 'fx') {
        // 外貨の利息は外貨のまま口座に入る（税引後）
        if (gross >= 0.01) { const net = Math.floor(gross * (1 - INTEREST_TAX) * 100) / 100; d.bal += net; d.got += net; d.ai = 0; }
        continue;
      }
      const net = Math.floor(gross * (1 - INTEREST_TAX));
      if (net >= 1) {
        this.h.earn(net, 'interest', `${this.bank(d.bank)?.name ?? ''} 普通預金の利息（税引後）`);
        d.got += net; st.totals.intGot += net; d.ai = 0;
      }
      if (d.bal <= 0.5 && d.ai < 1) st.dep = st.dep.filter((x) => x !== d);
    }
  }
  /** 定期預金・外貨定期の満期 */
  private mature(d: Deposit) {
    const st = this.st;
    const bn = this.bank(d.bank)?.name ?? d.bank;
    const gross = d.bal * d.rate / 100 * d.term / 12;
    if (d.kind === 'fx') {
      const net = Math.floor(gross * (1 - INTEREST_TAX) * 100) / 100;
      d.bal += net; d.got += net;
      this.tx({ d: this.day, t: `${bn} 外貨定期が満期（利息 ${net.toFixed(2)} ${COUNTRY_MAP[d.ccy!].ccy.name}）`, a: 0, bank: d.bank, k: 'int' });
      if (d.roll) { d.start = this.day; d.due = this.day + d.term * MONTH; d.rate = this.rateFor(d.bank, 'fx', d.term, d.ccy); }
      else { d.term = 0; d.due = undefined; d.rate = this.rateFor(d.bank, 'fx', 0, d.ccy); }
      return;
    }
    const net = Math.floor(gross * (1 - INTEREST_TAX));
    if (net > 0) { this.h.earn(net, 'interest', `${bn} 定期預金（${termLabel(d.term)}）の満期の利息（税引後）`); d.got += net; st.totals.intGot += net; }
    const b = this.bank(d.bank);
    if (d.roll && b && b.status !== 'failed' && b.status !== 'merged') {
      d.start = this.day; d.due = this.day + d.term * MONTH; d.rate = this.rateFor(d.bank, 'time', d.term);
      this.tx({ d: this.day, t: `${bn} 定期預金が満期、同じ期間で継続（年${d.rate.toFixed(3)}%）`, a: net, bank: d.bank, k: 'int' });
    } else {
      st.dep = st.dep.filter((x) => x !== d);
      this.h.earn(Math.round(d.bal), 'deposit', `${bn} 定期預金（${termLabel(d.term)}）の満期の元本`);
      this.tx({ d: this.day, t: `${bn} 定期預金が満期、元本を受け取り`, a: Math.round(d.bal) + net, bank: d.bank, k: 'int' });
    }
  }
  /** 月々の返済（約定）。現金が足りなければ同じ銀行の普通預金から引き落とし、それでも足りなければ延滞 */
  private payMonth(l: PLoan) {
    const st = this.st, h = this.h;
    const bn = this.bank(l.bank)?.name ?? l.bank;
    l.next += MONTH;
    if (l.bal <= 0 && l.overdue <= 0) { if (l.kind !== 'card') this.closeLoan(l, true); else l.ai = 0; return; }
    const due = dueOf(l);
    const interest = Math.round(l.ai);
    const principal = due.principal;
    const overdue = Math.round(l.overdue);
    const total = principal + interest + overdue;
    if (h.s.cash < total) this.autoDebit(l.bank, total - h.s.cash);
    if (h.s.cash >= total) {
      this.settle(l, principal, interest, overdue, `${bn} ${LOAN_NAME[l.kind]}の返済${overdue ? '（延滞分を含む）' : ''}`);
      l.ai = 0;
      if (l.kind !== 'card') l.paid++;
      if (l.defaulted === undefined) { l.missed = 0; st.credit.onTime++; }
      if (l.bal <= 0.5 && l.kind !== 'card') this.closeLoan(l, l.defaulted === undefined);
      return;
    }
    // 債務不履行のあと：払えるだけ回収する（利息→元金の順）
    if (l.defaulted !== undefined) {
      const can = Math.floor(h.s.cash);
      if (can > 0) {
        const it = Math.min(can, interest);
        this.settle(l, Math.min(can - it, principal), it, 0, `${bn} ${LOAN_NAME[l.kind]}の回収`);
        l.ai = Math.max(0, l.ai - it);
        if (l.bal <= 0.5 && l.ai < 1) this.closeLoan(l, false);
      }
      return;
    }
    // 延滞：今月の元金と利息が延滞額になる（遅延損害金は延滞額に毎日つく）
    l.bal -= principal; l.ovp = (l.ovp ?? 0) + principal;
    l.overdue += principal + interest; l.ai = 0;
    l.missed++;
    if (l.kind !== 'card') l.paid++;
    this.creditEv('late', -45, `${LOAN_NAME[l.kind]}（${bn}）の返済が遅れた`);
    h.notify(`${LOAN_NAME[l.kind]}（${bn}）の返済ができず延滞になりました（${l.missed}回目。${DEFAULT_AFTER}回続くと債務不履行になります）`, 'neg');
    if (l.missed >= DEFAULT_AFTER) this.defaultLoan(l);
  }
  /** 口座振替：返済の不足分を普通預金から現金へ（同じ銀行→ほかの銀行の順） */
  private autoDebit(bank: string, need: number) {
    const ords = this.st.dep.filter((d) => d.kind === 'ordinary' && d.bal > 0).sort((a, b) => (a.bank === bank ? -1 : 0) - (b.bank === bank ? -1 : 0));
    for (const d of ords) {
      if (need <= 0) break;
      const bk = this.bank(d.bank);
      if (bk?.status === 'failed') continue;
      const a = Math.min(d.bal, Math.ceil(need));
      d.bal -= a; need -= a;
      this.h.earn(a, 'deposit', `${bk?.name ?? ''} 普通預金からローン返済の引き落とし`);
    }
  }
  /** 債務不履行（期限の利益の喪失）：残りの全額が延滞額になり、同じ銀行の円の預金と相殺する */
  private defaultLoan(l: PLoan) {
    const st = this.st;
    const bn = this.bank(l.bank)?.name ?? l.bank;
    l.defaulted = this.day;
    // 残りの全額（元金＋延滞の利息・遅延損害金）の返済を求められる。以後は遅延損害金の利率
    const total = l.bal + l.overdue + Math.round(l.ai);
    l.bal = total; l.overdue = 0; l.ovp = 0; l.ai = 0;
    l.rate = LATE_RATE; l.rtype = 'fixed'; l.method = 'annuity';
    // 相殺：同じ銀行の円の預金
    let off = 0;
    for (const d of st.dep.filter((x) => x.bank === l.bank && !x.ccy)) {
      const a = Math.min(d.bal, l.bal - off);
      if (a <= 0) break;
      d.bal -= a; off += a;
      if (d.bal <= 0.5) st.dep = st.dep.filter((x) => x !== d);
    }
    if (off > 0) { l.bal -= off; l.paidPrin += off; this.tx({ d: this.day, t: `${bn} 預金と借入を相殺（債務不履行）`, a: -off, bank: l.bank, k: 'pay' }); }
    l.months = l.paid + 1;
    this.creditEv('default', -180, `${LOAN_NAME[l.kind]}（${bn}）が債務不履行に`);
    this.h.notify(`${LOAN_NAME[l.kind]}（${bn}）が債務不履行になりました。残り${yenT(l.bal)}の一括返済を求められています`, 'neg');
    this.h.news({ title: `【銀行】${LOAN_NAME[l.kind]}が債務不履行に`, body: `3か月続けて返済が遅れたため、${bn}は残りの全額の返済を求めています。同じ銀行の預金は借入と相殺されました。信用スコアが大きく下がり、数年は新しく借りにくくなります。`, importance: 3, tone: 'neg', sectors: ['finance'], companies: [], kind: 'macro' });
    if (this.g.decisionsOn) this.g.bankDefault(LOAN_NAME[l.kind], bn, l.bal);
  }

  private monthlyRecord(m: number) {
    const st = this.st;
    const fs = factors(this.creditIn());
    const now: Record<string, number> = Object.fromEntries(fs.map((f) => [f.key, f.pts]));
    const prev = st.credit.last;
    const score = st.credit.score;
    const before = st.credit.hist[st.credit.hist.length - 1]?.v;
    if (before !== undefined && score !== before) {
      const items = fs.map((f) => ({ label: f.label, diff: f.pts - (prev[f.key] ?? 0) })).filter((x) => Math.abs(x.diff) >= 1).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff)).slice(0, 4);
      st.credit.why = { d: this.day, diff: score - before, items };
      if (Math.abs(score - before) >= 15) this.h.notify(`信用スコアが${score - before > 0 ? '上がり' : '下がり'}ました（${before}→${score}）。理由：${items.map((i) => `${i.label}${i.diff > 0 ? '+' : ''}${i.diff}`).join('、')}`, score > before ? 'pos' : 'neg');
    }
    st.credit.last = now;
    st.credit.hist.push({ d: this.day, v: score });
    if (st.credit.hist.length > 120) st.credit.hist.shift();
    st.hist.push({ m, dep: Math.round(this.depositTotal()), debt: Math.round(this.liabilities() + this.estateDebt().bal), score });
    if (st.hist.length > 120) st.hist.shift();
  }

  // ================= NPC 銀行：危機・破綻・合併 =================
  private npcCtx(): NpcCtx {
    const g = this.g;
    return {
      day: this.day,
      country: (b) => this.country(b.cty),
      cbName: (b) => COUNTRY_MAP[b.cty]?.cb.name ?? '中央銀行',
      rnd: () => this.rnd(),
      news: (title, body, tone, importance) => this.news(title, body, tone, importance),
      shock: (b, x) => { const t = BANK_DEF[b.id]?.ticker; const co = t ? g.s.companies.find((c) => c.ticker === t && c.status !== 'delisted') : undefined; if (co) co.pendingShock += x; },
      record: (b, kind, t) => this.event(b, kind, t),
      status: (b, prev) => this.onStatus(b, prev),
    };
  }
  news(title: string, body: string, tone: 'pos' | 'neg' | 'neu', importance: 1 | 2 | 3) {
    const st = this.st;
    pushSideNews(this.h.s, { title: `【銀行】${title}`, body, importance, tone, sectors: ['finance'], companies: [], kind: 'macro' }, () => { st.newsSeq = (st.newsSeq ?? 0) + 1; return 50_000_000 + st.newsSeq; });
  }
  private event(b: NpcBank, kind: BankState['events'][number]['kind'], t: string) {
    this.st.events.unshift({ d: this.day, bank: b.id, kind, t });
    if (this.st.events.length > 80) this.st.events.length = 80;
  }
  /** プレイヤーの取引がある銀行の経営が悪くなったら知らせる（判断カード） */
  private onStatus(b: NpcBank, prev: NpcBank['status']) {
    const mine = this.yenAt(b.id) + this.st.dep.filter((d) => d.bank === b.id && d.ccy).reduce((a, d) => a + this.depValue(d), 0);
    if ((b.status === 'stress' || b.status === 'run') && mine > 0) {
      this.h.notify(`取引のある${b.name}が「${b.status === 'run' ? '取り付け騒ぎ' : '経営不安'}」の状態です。預金 ${man(mine)}（保護の上限は円の預金1,000万円まで）`, 'neg');
      if (this.g.decisionsOn) this.g.bankAlert(b, mine);
    }
    void prev;
  }
  /** 世界経済の銀行破綻（国全体の自己資本不足）を、その国のいちばん弱い銀行に結びつける */
  private linkMacroFailures(day: number) {
    const ctys = new Set(this.st.banks.map((b) => b.cty));
    for (const cty of ctys) {
      const c = this.country(cty);
      if (!c?.mx || c.mx.lastFail !== day) continue;
      const weak = this.open().filter((b) => b.cty === cty && !this.systemicBank(b)).sort((a, b) => a.health - b.health)[0];
      if (!weak || weak.health > 55) continue;
      // 不良債権の処理で自己資本の大半を失う
      weak.equity *= 0.15; rate(weak);
      if (insolvent(weak)) this.resolve(weak, 'macro');
    }
  }
  /** 大手・上場の銀行は、つぶれると経済全体に大きな影響が出るので公的資金で救う */
  systemicBank(b: NpcBank): boolean { return b.kind === 'major' || !!BANK_DEF[b.id]?.ticker; }
  /** 破綻の処理：大手は公的資金、ほかは健全な銀行への引き継ぎ（預金保険）。連鎖破綻を防ぐため、同じ国では2年に1行まで */
  resolve(b: NpcBank, why: 'insolvent' | 'macro') {
    const st = this.st, day = this.day;
    const peers = this.open().filter((x) => x !== b && x.cty === b.cty);
    const coolOk = day - (st.lastFail[b.cty] ?? -9999) > YEAR * 2;
    const acq = peers.filter((x) => x.status === 'ok' || x.status === 'watch').sort((p, q) => q.health * Math.log(q.assets) - p.health * Math.log(p.assets))[0];
    // 同じ種類の最後の1行は救う（ネット銀行・地方銀行などがなくならないように）
    const lastOfKind = !peers.some((x) => x.kind === b.kind);
    if (this.systemicBank(b) || !coolOk || peers.length < 4 || !acq || lastOfKind) { this.bailout(b); return; }
    // --- 破綻：預金保険と引き継ぎ
    const cbName = COUNTRY_MAP[b.cty]?.cb.name ?? '中央銀行';
    const rr = clamp((b.loans - b.npl * 0.7 + b.bonds + Math.max(0, b.liquid)) / Math.max(1, b.assets) * 0.85, 0.35, 0.9);
    const prev = b.status;
    b.status = 'failed'; b.to = acq.id; b.since = day;
    st.lastFail[b.cty] = day;
    // 引き継ぎ先は預金と正常な貸出を引き受ける
    acq.deposits += b.deposits; acq.loans += Math.max(0, b.loans - b.npl); acq.liquid += b.deposits - Math.max(0, b.loans - b.npl);
    acq.assets = acq.loans + acq.bonds + acq.liquid; rate(acq);
    this.event(b, 'fail', `${b.name}が経営破綻、${acq.name}が預金と貸出を引き継ぎ`);
    this.news(`${b.name}が経営破綻、${acq.name}が業務を引き継ぎ`, `${b.name}は${why === 'macro' ? '不良債権の処理で' : ''}自己資本が不足し、経営破綻しました。預金保険により、1人1,000万円までの円の預金とその利息は${acq.name}に引き継がれて保護されます。上限を超える分と外貨預金は、破綻した銀行の財産から一部（見込み約${Math.round(rr * 100)}%）が支払われます。${cbName}は金融市場に資金を供給し、混乱を抑える方針です。`, 'neg', 3);
    // 国内の金融株と金融不安への波及（小さく）
    if (b.cty === HOME) {
      for (const co of this.g.s.companies) if (co.sector === 'finance' && co.status !== 'delisted' && (!co.cty || co.cty === HOME)) co.pendingShock -= 0.03;
      const hc = this.country(HOME); if (hc) hc.stress = clamp(hc.stress + 0.03, 0, 1);
    }
    this.playerFail(b, acq, rr);
    void prev;
  }
  private bailout(b: NpcBank) {
    const amt = capitalNeed(b, 10);
    if (amt <= 0) return;
    b.equity += amt; b.liquid += amt; b.assets += amt; b.bail += amt; b.bailDay = this.day;
    rate(b);
    b.status = b.car < 8 ? 'watch' : 'ok'; b.outflow = Math.min(b.outflow, 5); b.since = this.day;
    const d = COUNTRY_MAP[b.cty];
    this.event(b, 'bail', `${b.name}に公的資金 ${Math.round(amt / 1e8).toLocaleString('ja-JP')}億円`);
    this.news(`${d.short}政府、${b.name}に公的資金${Math.round(amt / 1e8).toLocaleString('ja-JP')}億円を注入`, `${b.name}の自己資本が大きく不足したため、${d.short}政府が資本を注入して経営を支えます（預金はすべて守られます）。既存の株主の持分は大きく薄まり、経営陣は退任します。`, 'neg', 3);
    const t = BANK_DEF[b.id]?.ticker;
    const co = t ? this.g.s.companies.find((c) => c.ticker === t && c.status !== 'delisted') : undefined;
    if (co) co.pendingShock -= 0.35;
    if (b.cty === HOME) { const hc = this.country(HOME); if (hc) hc.stress = clamp(hc.stress + 0.02, 0, 1); }
  }
  /** 破綻した銀行のプレイヤーの口座：円の預金は上限まで引き継ぎ、超えた分と外貨預金は一部を支払う。ローンは引き継ぎ先へ（借金は消えない） */
  private playerFail(b: NpcBank, acq: NpcBank, rr: number) {
    const st = this.st;
    const yen = st.dep.filter((d) => d.bank === b.id && !d.ccy).sort((a, c) => (a.kind === 'ordinary' ? -1 : 0) - (c.kind === 'ordinary' ? -1 : 0));
    let room = INSURED_LIMIT, insured = 0, paid = 0, lost = 0;
    for (const d of yen) {
      // 経過利息も保護の対象（上限の中で）
      const val = d.bal + d.ai;
      const keep = Math.min(val, room);
      room -= keep; insured += keep;
      const over = val - keep;
      if (over > 0) { const p = Math.floor(over * rr); paid += p; lost += over - p; }
      if (keep > 0) {
        // 保護される分は引き継ぎ先の同じ預金として続く
        d.bal = keep; d.ai = 0; d.bank = acq.id;
        if (d.kind === 'ordinary') { const o = st.dep.find((x) => x !== d && x.bank === acq.id && x.kind === 'ordinary'); if (o) { o.bal += d.bal; st.dep = st.dep.filter((x) => x !== d); } }
      } else st.dep = st.dep.filter((x) => x !== d);
    }
    for (const d of st.dep.filter((x) => x.bank === b.id && x.ccy)) {
      const v = this.depValue(d) * (1 - fxSpread(acq.id));
      const p = Math.floor(v * rr); paid += p; lost += v - p;
      st.dep = st.dep.filter((x) => x !== d);
    }
    if (paid > 0) this.h.earn(paid, 'deposit', `${b.name}の破綻：保護の上限を超えた預金・外貨預金の配当`);
    for (const l of st.loans) if (l.bank === b.id) l.bank = acq.id;
    for (const l of this.g.estate?.st.loans ?? []) if (l.bank === (b.id as any)) { /* 不動産ローンの銀行は固定の3行。破綻しても条件は変わらない */ }
    st.totals.insured += insured; st.totals.lost += lost;
    if (insured + paid + lost > 0 || st.loans.some((l) => l.bank === acq.id)) {
      this.tx({ d: this.day, t: `${b.name}の破綻：保護 ${man(insured)}・配当 ${man(paid)}・損失 ${man(lost)}`, a: paid, bank: b.id, k: 'ins' });
      this.h.notify(`${b.name}が破綻しました。円の預金 ${man(insured)}は${acq.name}に引き継がれました${lost > 0 ? `。保護の上限を超えた分などで ${man(lost)}を失いました` : ''}`, lost > 0 ? 'neg' : 'neu');
      if (this.g.decisionsOn) this.g.bankFailed(b, acq, insured, paid, lost);
    }
  }
  /** 金融システム全体の危機：国内で2行以上が経営不安なら政府がまとめて資本を注入し、中央銀行が資金を供給する */
  private systemic(day: number) {
    const weak = this.open().filter((b) => b.cty === HOME && (b.status === 'stress' || b.status === 'run'));
    if (weak.length < 2) return;
    const last = this.st.events.find((e) => e.kind === 'bail' && e.t.startsWith('金融システム'));
    if (last && day - last.d < YEAR) return;
    for (const b of weak) this.bailout(b);
    this.st.events.unshift({ d: day, bank: weak[0].id, kind: 'bail', t: '金融システムの安定化：政府が複数の銀行に資本を注入' });
    this.news('政府、金融システムの安定化へ複数の銀行に資本を注入、日本銀行は資金供給を拡大', `${weak.map((b) => b.name).join('・')}の経営不安が同時に強まったため、政府は公的資金で資本を補い、日本銀行は市場への資金供給を増やします（緊急の金融支援）。信用収縮（貸し渋り）を和らげるのがねらいです。`, 'neu', 3);
  }
  /** 銀行同士の合併：弱った銀行を健全な銀行が救済合併する（月に数%） */
  private mergers(day: number) {
    for (const b of this.open()) {
      if (b.status !== 'watch' && b.status !== 'stress') continue;
      if (this.systemicBank(b) || b.kind === 'foreign') continue;
      if (this.rnd() > 0.035) continue;
      if (!this.open().some((x) => x !== b && x.cty === b.cty && x.kind === b.kind)) continue;
      const acq = this.open().filter((x) => x !== b && x.cty === b.cty && x.status === 'ok' && x.car > 11 && x.assets > b.assets * 2).sort((p, q) => q.health - p.health)[0];
      if (!acq) continue;
      b.status = 'merged'; b.to = acq.id; b.since = day;
      acq.deposits += b.deposits; acq.loans += b.loans; acq.bonds += b.bonds; acq.liquid += b.liquid; acq.equity += Math.max(0, b.equity) * 0.8; acq.npl += b.npl; acq.allow += b.allow;
      acq.assets = acq.loans + acq.bonds + acq.liquid; rate(acq);
      this.event(b, 'merge', `${acq.name}が${b.name}を合併`);
      this.news(`${acq.name}、経営が悪化した${b.name}を救済合併`, `${b.name}の預金・貸出・店舗は${acq.name}に引き継がれます。預金者の口座はそのまま使え、損失はありません。`, 'neu', 2);
      const st = this.st;
      for (const d of st.dep.filter((x) => x.bank === b.id)) {
        if (d.kind === 'ordinary') { const o = this.ordinaryOf(acq.id); if (o) { o.bal += d.bal; o.ai += d.ai; st.dep = st.dep.filter((x) => x !== d); continue; } }
        d.bank = acq.id;
      }
      for (const l of st.loans) if (l.bank === b.id) l.bank = acq.id;
    }
  }
  /** 同じ種類の国内の銀行がなくなったら、1年後に新しい銀行が設立される（ゲームが進まなくならないように） */
  private founding(day: number) {
    const st = this.st;
    for (const d of BANK_DEFS.filter((x) => x.reserve)) {
      if (st.banks.some((b) => b.id === d.id)) continue;
      const same = this.open().filter((b) => b.cty === d.cty && b.kind === d.kind);
      const gone = st.banks.filter((b) => b.cty === d.cty && b.kind === d.kind && (b.status === 'failed' || b.status === 'merged'));
      const lastGone = Math.max(-1, ...gone.map((b) => b.since));
      if (same.length >= 1 && this.open().filter((b) => b.cty === d.cty).length >= 7) continue;
      if (!gone.length || day - lastGone < YEAR) continue;
      const nb = newNpcBank(d.id, day, this.country(d.cty));
      st.banks.push(nb);
      this.event(nb, 'new', `${nb.name}が開業`);
      this.news(`${nb.name}が開業`, `${d.desc}。預金・ローンの取り扱いを始めました。`, 'pos', 2);
    }
  }

  // ================= 集計 =================
  /** 総資産に含める額：預金（円換算） */
  assets(): number { return this.depositTotal(); }
  /** 負債：個人向けローンの残高と延滞額（不動産ローンは estate が数える） */
  liabilities(): number { return this.st.loans.reduce((a, l) => a + l.bal + l.overdue, 0); }
  /** 画面のまとめ */
  summary() {
    const st = this.st;
    const ed = this.estateDebt();
    const own = st.loans.reduce((a, l) => a + yearlyPay(l), 0);
    const monthlyPay = Math.round((own + ed.pay) / 12);
    const intYear = st.dep.reduce((a, d) => a + this.depValue(d) * d.rate / 100, 0) * (1 - INTEREST_TAX);
    const payInt = st.loans.reduce((a, l) => a + l.bal * l.rate / 100, 0) + (this.g.estate?.st.loans ?? []).reduce((a, l) => a + l.balance * l.rate / 100, 0);
    const cardRoom = st.loans.filter((l) => l.kind === 'card' && l.defaulted === undefined && l.overdue <= 0).reduce((a, l) => a + Math.max(0, (l.limit ?? 0) - l.bal), 0);
    const ordinary = st.dep.filter((d) => d.kind === 'ordinary').reduce((a, d) => a + d.bal, 0);
    return {
      deposits: Math.round(this.depositTotal()), cash: Math.round(this.h.s.cash), available: Math.round(this.h.s.cash + ordinary + cardRoom),
      debt: Math.round(this.liabilities() + ed.bal), ownDebt: Math.round(this.liabilities()), estateDebt: Math.round(ed.bal), monthlyPay,
      intYear: Math.round(intYear), payIntYear: Math.round(payInt), intGot: st.totals.intGot, intPaid: st.totals.intPaid, score: this.score,
    };
  }
  calendar(from: number, to: number): CalEvent[] {
    const out: CalEvent[] = [];
    for (const d of this.st.dep) if (d.due !== undefined && d.due >= from && d.due <= to) out.push({ day: d.due, kind: 'bond', label: `${DEP_NAME[d.kind]}の満期：${this.bank(d.bank)?.name ?? ''}`, sub: d.ccy ? `${d.bal.toFixed(2)} ${COUNTRY_MAP[d.ccy].ccy.name}` : `${Math.round(d.bal).toLocaleString('ja-JP')}円`, route: '/bank/deposit' });
    for (const l of this.st.loans) for (let x = l.next; x <= to && out.length < 200; x += MONTH) if (x >= from && (l.bal > 0 || l.overdue > 0)) out.push({ day: x, kind: 'loan', label: `${LOAN_NAME[l.kind]}の返済：${this.bank(l.bank)?.name ?? ''}`, route: '/bank/loan' });
    return out;
  }
}

export { emptyPL };
