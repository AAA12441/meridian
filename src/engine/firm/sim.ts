// 起業・企業経営のシミュレーション本体（v14）。Extension として Game から毎日・毎ティック呼ばれる。
// 原則：
// - 会社のお金（f.cash）とプレイヤーの現金（s.cash）は別。会社からプレイヤーへは、役員報酬・配当・株式の売却だけで移る
// - プレイヤーの現金が動くときは必ず host.pay / host.earn（取引履歴に同じ額を記録）
// - 上場している会社のプレイヤー持分は株式市場の保有株（s.holdings）が正。総資産では非上場分だけを数える（二重に数えない）
import { assistDay } from './assist';
import { convLinked } from '../features';
import { ENTRY_MAP, abroadFactors, type CountryCond, type EntryMode } from './abroad';
import type { CalEvent } from '../calendar';
import type { Extension } from '../ext';
import type { LedgerCat } from '../ledger';
import type { Company, DelistReason, GameState, NewsItem } from '../types';
import { FIRM_IND, FIRM_INDS, HQ_CITIES, OVERSEAS, POLICIES, UNLOCKS, indForCompany } from './industries';
import {
  GAIN_TAX, MONTH, PERSONAL_TAX, SPREAD, TAX_RATE, YEAR, addP, assetsOf, balance, clamp, controlOf, debtOf, emptyPeriod, equityOf, estimateValue, issueMath, loanTerms,
  metrics, needStaff, netInc, opInc, shareOf, ownership, preTax, ratingOf, stageOf, sumP, ttm, type Ctx, type Peers,
} from './model';
import type { Approval, Demand, Firm, FirmIndId, FirmState, Holder, HolderKind, HolderStyle, Loan, Manager, MarketSeg, Offer, Period, PolicyId, SaleTarget, Segment, Stage } from './types';
import { FIRM_EVENTS, type FirmEvCtx } from './events';
import { advanceIpo, checkMaintenance, IPO_STEPS, ipoCriteria, startIpo } from './ipo';
import { closeDeals, holdingFees, maTargets, refreshTargets } from './ma';

export interface FirmHost {
  readonly s: GameState;
  readonly day: number;
  pay(amount: number, cat: LedgerCat, label: string): boolean;
  earn(amount: number, cat: LedgerCat, label: string): void;
  /** 株式の譲渡益・配当の税金（特定口座の源泉徴収。損失は年内の利益と相殺） */
  tax(gain: number): number;
  notify(text: string, tone?: 'pos' | 'neg' | 'neu' | 'gold'): void;
  news(n: Omit<NewsItem, 'id' | 'tick' | 'day'>): void;
  changed(): void;
  company(id: string): Company | undefined;
  companies(): Company[];
  ctx(): Ctx;
  peers(f: Firm): Peers;
  /** 株式市場への上場（銘柄を作り、プレイヤーの持分を保有株にする） */
  list(f: Firm, price: number, playerShares: number, playerCost: number): Company;
  /** 上場廃止：settle='none' は保有株を精算しない（非上場の株主として残す）、'price' は指定の価格で現金化 */
  delist(cid: string, reason: DelistReason, settle: 'none' | 'price', price?: number): void;
  /** 他社によるTOB（株式市場の上場廃止の仕組みで、保有者に買付価格を払う） */
  tob(cid: string, price: number, acquirer: string, days: number): void;
  split(c: Company, n: number): void;
  /** v40：買収の審査（NPC と同じ基準。否決なら理由） */
  corpReview?(fid: string, cid: string): string | null;
  /** 世界経済への影響（大企業の雇用・投資・倒産）。翌日の世界経済に足す */
  wxShock(x: { gap?: number; stress?: number; ind?: Partial<Record<string, number>> }): void;
  /** v31：ライバルからの出資・買収の提案の決済（代金をライバルの現金から払えるか確かめて払う。払えなければ false）と、成立の通知 */
  rivalPay?(rid: string, amount: number, label: string): boolean;
  rivalDone?(rid: string, kind: 'invest' | 'buyout', f: Firm, amount: number, holder: string): void;
  /** 既存のコンビニ事業 */
  conv: { stores(): number; book(): number; inventory(): number; loans(): number; arrears(): number; staff(): number; incorporate(firmId: string | null): void };
}

const r2 = (x: number) => Math.round(x);
const NAMES_FAM = ['佐藤', '鈴木', '高橋', '田中', '伊藤', '渡辺', '山本', '中村', '小林', '加藤', '吉田', '山田', '佐々木', '松本', '井上', '木村', '林', '清水', '森', '池田', '橋本', '石川', '前田', '藤田', '岡田', '後藤', '長谷川', '村上', '近藤', '坂本'];
const NAMES_GIV = ['誠', '直樹', '恵', '健一', '美穂', '拓也', '彩', '大輔', '香織', '浩二', '裕子', '亮', '千秋', '剛', '典子', '和人', '真理', '修', '陽子', '聡'];
const ANGELS = ['個人投資家 桐生氏', '元経営者 早瀬氏', 'エンジェル投資家 真壁氏', '個人投資家 嵯峨氏'];
const VCS = ['蒼穹ベンチャーズ', 'ミライ・キャピタル', 'ノースゲート・パートナーズ', 'フロンティア・グロース', '暁インキュベート'];
const FUNDS = ['北辰パートナーズ', 'アトラス投資ファンド', 'グローブ・キャピタル', 'ブルーオーシャン・キャピタル'];
const ACTIVISTS = ['オリオン・アクティビスト・ファンド', 'シルバーアロー・キャピタル', 'レッドアロー投資顧問'];
const CORPS = ['大和田ホールディングス', '暁商事', '蒼海産業', 'ミナト総合', '北斗テクノ'];
export const KIND_NAME: Record<HolderKind, string> = { player: 'あなた（創業者）', cofounder: '共同創業者', angel: 'エンジェル投資家', vc: 'ベンチャーキャピタル', fund: '投資ファンド', activist: 'アクティビスト', corp: '事業会社', inst: '機関投資家', retail: '個人投資家', employee: '従業員持株会', sponsor: 'スポンサー企業', creditor: '債権者（債務の株式化）', parent: '親会社（自社グループ）' };
export const STYLE_NAME: Record<HolderStyle, string> = { dividend: '配当重視', growth: '成長重視', short: '短期利益重視', patient: '長期保有', control: '経営参加' };

export interface Res<T = {}> { ok: boolean; error?: string; data?: T }
const ok = <T>(data?: T): Res<T> => ({ ok: true, data });
const ng = (error: string): Res<any> => ({ ok: false, error });

export function newFirmState(seed: number): FirmState {
  return { v: 1, rs: (seed * 1103515245 + 12345) >>> 0 || 7, next: 1, firms: [], deals: [], targets: [], offers: [], pool: [], personal: { invested: 0, received: 0, guaranteePaid: 0, salary: 0, divs: 0, sales: 0 }, archive: [], ipoMood: 0.5 };
}

export interface FoundOpts {
  name: string; ind: FirmIndId; desc?: string; hq: string;
  /** 資本金（円）と、プレイヤーの持株比率（残りは共同創業者が出資） */
  capital: number; founderPct: number;
  /** 最初の従業員数と、事業規模（最初に立ち上げる拠点の数） */
  emp: number; units: number;
  policy: PolicyId;
  /** 資金調達：創業融資（代表者の個人保証つき）・エンジェル投資家からの出資（金額） */
  loan: number; angel: number;
}

/** 清算のときの資産の回収率（売掛金・在庫・設備・子会社株は帳簿の額で売れない） */
export const LIQ_RATE = { ar: 0.7, inv: 0.4, ppe: 0.3, sub: 0.6 } as const;

export class FirmSim implements Extension {
  h: FirmHost;
  constructor(h: FirmHost) {
    this.h = h;
    const s = h.s as GameState & { firm?: FirmState };
    s.firm ??= newFirmState(s.seed ?? 1);
    if (!this.st.pool.length) this.refreshPool();
  }
  get st(): FirmState { return (this.h.s as GameState & { firm: FirmState }).firm; }
  get day() { return this.h.day; }
  /** 独立した乱数（既存の株価・世界経済の乱数列を変えない） */
  rnd(): number { const f = this.st; let x = f.rs | 0; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; f.rs = x >>> 0 || 1; return (f.rs % 1_000_003) / 1_000_003; }
  gauss(): number { let u = 0, v = 0; while (u === 0) u = this.rnd(); v = this.rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  pick<T>(xs: T[]): T { return xs[Math.floor(this.rnd() * xs.length)]; }
  firm(id: string) { return this.st.firms.find((f) => f.id === id); }
  active() { return this.st.firms.filter((f) => f.state === 'active'); }

  // ===================== 持分・支配 =====================
  /** プレイヤーが直接持つ株数（上場中は株式市場の保有株） */
  playerShares(f: Firm): number {
    if (f.listing.status === 'listed' && f.listing.cid) return Math.min(f.shares, this.h.s.holdings[f.listing.cid]?.shares ?? 0);
    return f.holders.find((h) => h.kind === 'player')?.shares ?? 0;
  }
  /** 親会社（自社グループ）の持分 */
  parentOf(f: Firm): { p: Firm; h: Holder } | null {
    for (const h of f.holders) if (h.kind === 'parent' && h.firm) { const p = this.firm(h.firm); if (p && p.state === 'active') return { p, h }; }
    return null;
  }
  /** プレイヤーが支配する議決権の比率（直接の持分＋プレイヤーが過半数を持つ親会社の持分） */
  votePct(f: Firm, depth = 0): number {
    const tot = Math.max(1, f.shares);
    let v = this.playerShares(f);
    if (depth < 4) for (const h of f.holders) if (h.kind === 'parent' && h.firm) { const p = this.firm(h.firm); if (p && p.state === 'active' && this.votePct(p, depth + 1) > 0.5) v += h.shares; }
    return Math.min(1, v / tot);
  }
  /** プレイヤーの経済的な持分（直接＋親会社経由の持分の掛け算） */
  econPct(f: Firm, depth = 0): number {
    const tot = Math.max(1, f.shares);
    let v = this.playerShares(f) / tot;
    if (depth < 4) for (const h of f.holders) if (h.kind === 'parent' && h.firm) { const p = this.firm(h.firm); if (p && p.state === 'active') v += (h.shares / tot) * this.econPct(p, depth + 1); }
    return Math.min(1, v);
  }
  /** プレイヤーが経営する会社か（議決権の過半数、または社長） */
  controls(f: Firm) { return this.votePct(f) > 0.5 || f.playerCeo; }
  subsOf(p: Firm): { f: Firm; stake: number }[] {
    return this.active().filter((f) => f.holders.some((h) => h.kind === 'parent' && h.firm === p.id)).map((f) => ({ f, stake: f.holders.filter((h) => h.kind === 'parent' && h.firm === p.id).reduce((a, h) => a + h.shares, 0) / Math.max(1, f.shares) }));
  }
  stage(f: Firm): Stage {
    const g = this.subsOf(f).filter((x) => x.stake > 0.5);
    const grp = g.length ? this.consolidated(f) : null;
    return stageOf(f, grp ? { groupRev: grp.rev, groupEmp: grp.emp, subs: g.length } : {});
  }
  share(f: Firm) { return shareOf(f, this.h.ctx()); }
  unlocked(f: Firm, id: string) { const u = UNLOCKS.find((x) => x.id === id); return !u || this.stage(f) >= u.stage; }

  // ===================== 設立 =====================
  /** 設立できるか（資本金・許認可・信用力） */
  foundCheck(o: Pick<FoundOpts, 'ind' | 'capital' | 'founderPct'>): string | null {
    const d = FIRM_IND[o.ind];
    if (!d || d.id === 'holding') return '業種を選んでください';
    if (!(o.capital >= d.minCap)) return `${d.name}の最低資本金は${(d.minCap / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円です`;
    if (d.license) {
      if (o.capital < d.license.minCap) return `${d.license.name}には資本金${(d.license.minCap / 1e8).toFixed(1)}億円以上が必要です`;
      if (d.license.netWorth > 0 && this.netWorth() < d.license.netWorth) return `${d.license.name}には、出資者の信用力として純資産${(d.license.netWorth / 1e8).toFixed(0)}億円以上が必要です（ゲーム独自の条件）`;
    }
    if (!(o.founderPct > 0 && o.founderPct <= 1)) return '持株比率は1〜100%で指定してください';
    if (convLinked(o.ind) && this.st.firms.some((f) => convLinked(f.ind) && f.state === 'active')) return 'コンビニ事業はすでに会社として運営しています';
    if (this.active().length >= 30) return '会社は30社まで経営できます';
    return null;
  }
  netWorth(): number { const s = this.h.s; return s.cash + (s.reservedCash ?? 0) + Object.entries(s.holdings).reduce((a, [id, h]) => a + (this.h.company(id)?.price ?? 0) * h.shares, 0) + this.assets(); }

  found(o: FoundOpts): Res<{ firm: Firm }> {
    const bad = this.foundCheck(o);
    if (bad) return ng(bad);
    const d = FIRM_IND[o.ind];
    const name = o.name.trim();
    if (!name) return ng('会社名を入力してください');
    if (this.st.firms.some((f) => f.name === name && f.state === 'active')) return ng('同じ名前の会社があります');
    const playerPay = Math.round(o.capital * o.founderPct);
    const lic = d.license?.cost ?? 0;
    if (playerPay > this.h.s.cash) return ng(`出資金 ${playerPay.toLocaleString()}円 が現金残高を超えています`);
    if (o.angel > 0 && o.angel > Math.max(5000e4, o.capital * 2)) return ng('創業時のエンジェル出資は、資本金の2倍か5,000万円までです');
    const id = `f${this.st.next++}`;
    const day = this.day;
    const f = blankFirm(id, name, o.ind, o.desc?.trim() || d.desc, o.hq, day, o.policy, 'founded');
    // 出資：プレイヤーと共同創業者。1株＝1万円で発行する（ゲーム独自の設定）
    const PAR = 1e4;
    f.shares = Math.max(1, Math.round(o.capital / PAR));
    const pShares = Math.round(f.shares * o.founderPct);
    f.holders.push(holder(this, 'player', 'あなた（創業者）', pShares, 'control', playerPay, day));
    if (pShares < f.shares) f.holders.push(holder(this, 'cofounder', `共同創業者 ${this.pick(NAMES_FAM)}氏`, f.shares - pShares, 'patient', o.capital - playerPay, day));
    if (!this.h.pay(playerPay, 'firm', `${name} 設立の出資金`)) return ng('出資金の支払いに失敗しました');
    this.st.personal.invested += playerPay;
    f.cash = o.capital; f.paidIn = o.capital;
    f.segs.push(newSeg(this, o.ind, undefined, day));
    if (convLinked(o.ind)) {
      // 既存のコンビニ事業を現物出資として会社に移す（店舗・在庫・未払金・開業ローン）
      const c = this.h.conv;
      const book = c.book(), inv = c.inventory();
      f.ppe = book; f.ppeGross = book * 1.4; f.inv = inv; f.paidIn += book + inv;
      f.holders[0].cost += book + inv;
      f.ap = 0;
      if (c.loans() > 0) f.loans.push({ id: this.st.next++, kind: 'bank', bal: c.loans(), rate: 0, pay: 0, start: day, orig: c.loans(), ext: true });
      f.paidIn -= c.loans() + c.arrears();
      f.segs[0].units = c.stores();
      f.emp = c.staff(); f.empTarget = f.emp;
      f.origin = 'conv';
      c.incorporate(id);
      this.note(f, `既存のコンビニ事業（${c.stores()}店舗）を現物出資として引き継ぎました。以後、店舗の売上と経費は会社の口座で管理されます`, 'pos');
    }
    // 許認可
    if (lic > 0) { f.cash -= lic; f.today.other += lic; this.note(f, `${d.license!.name}を取得しました（${(lic / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円）`, 'neu'); }
    // 資金調達：創業融資（個人保証）・エンジェル
    if (o.loan > 0) {
      const t = loanTerms(f, this.h.ctx(), 0, true);
      const amt = Math.min(o.loan, Math.max(3000e4, o.capital * 2));
      f.loans.push({ id: this.st.next++, kind: 'bank', bal: amt, rate: t.rate, pay: Math.ceil(amt / 84), start: day, orig: amt, guarantee: true, spr: t.rate - this.h.ctx().rate });
      f.cash += amt; f.today.borrowed += amt;
      this.note(f, `創業融資 ${(amt / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円（年${t.rate.toFixed(2)}%・7年返済・代表者の個人保証つき）`, 'neu');
    }
    if (o.angel > 0) {
      const pre = Math.max(o.capital * 1.5, o.angel * 3);
      const m = issueMath(pre, f.shares, o.angel);
      f.holders.push(holder(this, 'angel', this.pick(ANGELS), m.newShares, 'growth', o.angel, day));
      f.shares = m.after; f.cash += o.angel; f.paidIn += o.angel; f.today.raised += o.angel;
      f.lastRound = { day, post: m.post, kind: 'エンジェル' };
      this.note(f, `エンジェル投資家から${(o.angel / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円を調達（評価額 ${(pre / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円・持分${(m.dilution * 100).toFixed(1)}%）`, 'neu');
    }
    f.emp = convLinked(o.ind) ? f.emp : Math.max(1, Math.round(o.emp));
    f.empTarget = f.emp;
    // 最初の拠点
    for (let i = 0; i < Math.max(0, Math.min(5, o.units)) && !convLinked(o.ind); i++) { const r = this.buildUnit(f, f.segs[0], true); if (!r.ok) { this.note(f, `最初の${d.unit}は資金が足りず建設できませんでした（${r.error}）`, 'neg'); break; } }
    // 事業の手応え：同じ業種・同じ資金でも、商品が市場に合うかどうかで売上が大きく変わる（0.5〜1.5倍）
    if (!convLinked(o.ind)) f.fit = clamp(Math.exp(this.gauss() * 0.3), 0.5, 1.5);
    f.quality = 45 + this.rnd() * 10; f.brand = 5; f.gov = 20; f.comp = 70; f.trust = 50; f.morale = 65;
    f.rdBudget = 0; f.adBudget = 0;
    f.value = Math.max(0, equityOf(f));
    f.rating = ratingOf(f, day);
    f.agm = day + YEAR;
    this.st.firms.push(f);
    this.h.news({ title: `${name}が設立、${d.name}に参入`, body: `本社は${o.hq}。資本金${(o.capital / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円。${f.desc}`, importance: 1, tone: 'pos', sectors: [d.sector], companies: [], kind: 'company' });
    this.h.notify(`${name}を設立しました`, 'gold');
    this.h.changed();
    return ok({ firm: f });
  }

  // ===================== 事業の操作 =====================
  /** 拠点の立ち上げ日数：設備の大きさで決まる。人が中心の事業（サービス・IT）は短い */
  buildDays(d: (typeof FIRM_INDS)[number]) { const k = d.group === 'tech' && d.unitCost < 10e8 ? 0.45 : d.group === 'service' ? 0.7 : 1; return Math.round(clamp((15 + Math.log10(Math.max(1e6, d.unitCost) / 1e6) * 40) * k, 10, 360)); }
  /** 拠点1つの建設費（実際に払う額。見積もり unitQuote も同じ値を使う） */
  unitCost(s: Segment): number { return Math.round(FIRM_IND[s.ind].unitCost * this.h.ctx().cpi * (s.cty ? 1.2 : 1)); }
  buildUnit(f: Firm, s: Segment, quiet = false): Res {
    const d = FIRM_IND[s.ind];
    if (convLinked(d.id)) return ng('コンビニの店舗は「店舗一覧・本部」から出店します');
    if (d.id === 'holding') return ng('持株会社は自分では事業を行いません');
    const cost = this.unitCost(s);
    if (f.cash < cost) return ng(`建設費 ${(cost / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円 が会社の現金を超えています`);
    f.cash -= cost; f.ppe += cost; f.ppeGross += cost; f.today.capex += cost;
    s.building.push({ done: this.day + this.buildDays(d), cost });
    f.empTarget = Math.max(f.empTarget, Math.round(needStaff(f)));
    if (!quiet) this.note(f, `${d.name}の${d.unit}の建設を始めました（${(cost / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円・約${this.buildDays(d)}日）`, 'neu');
    return ok();
  }
  closeUnit(f: Firm, s: Segment): Res {
    if (s.units <= 0) return ng('閉鎖できる拠点がありません');
    const d = FIRM_IND[s.ind];
    const book = f.ppe * (1 / Math.max(1, f.segs.reduce((a, x) => a + x.units, 0)));
    const salvage = book * 0.35;
    f.ppe -= book; f.ppeGross = Math.max(0, f.ppeGross - d.unitCost);
    f.cash += salvage; f.today.extra += salvage - book;
    s.units--;
    f.empTarget = Math.max(0, Math.round(needStaff(f)));
    this.note(f, `${d.unit}を1つ閉鎖しました（売却額 ${(salvage / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円・損失 ${((book - salvage) / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円）`, 'neu');
    return ok();
  }
  setEmpTarget(f: Firm, n: number): Res {
    if (!(n >= 0) || n > 500000) return ng('人数を正しく入力してください');
    f.empTarget = Math.round(n);
    return ok();
  }
  setBudgets(f: Firm, rd: number, ad: number): Res {
    if (!(rd >= 0) || !(ad >= 0)) return ng('予算を正しく入力してください');
    if ((rd > 0 && !this.unlocked(f, 'rd'))) return ng('研究開発はスタートアップの段階から始められます');
    f.rdBudget = Math.round(rd); f.adBudget = Math.round(ad);
    return ok();
  }
  /** 新規事業への参入（国内）・海外進出（国を指定） */
  newSegment(f: Firm, ind: FirmIndId, cty?: string, mode?: EntryMode): Res {
    let cond: CountryCond | null = null;
    if (cty) {
      if (!this.unlocked(f, 'global')) return ng('海外進出は中堅企業の段階から行えます');
      cond = this.h.ctx().cond?.(cty) ?? null;
      if (!cond && !OVERSEAS.includes(cty as never)) return ng('その国には進出できません');
      if (cond?.blocked) return ng(cond.blocked);
      if (mode && ENTRY_MAP[mode]?.soon) return ng(`${ENTRY_MAP[mode].name}は準備中です`);
    } else if (!this.unlocked(f, 'newbiz')) return ng('新規事業への参入は中小企業の段階から行えます');
    const d = FIRM_IND[ind];
    if (!d || ind === 'holding' || convLinked(ind)) return ng('その業種には参入できません');
    if (d.license && d.license.netWorth > 0 && equityOf(f) < d.license.netWorth) return ng(`${d.license.name}には、会社の純資産${(d.license.netWorth / 1e8).toFixed(0)}億円以上が必要です`);
    if (f.segs.some((s) => s.ind === ind && (s.cty ?? '') === (cty ?? ''))) return ng('同じ事業がすでにあります');
    if (f.segs.length >= 8) return ng('事業は8つまでです');
    const setup = abroadSetup(d, cty, mode, cond);
    if (f.cash < setup) return ng(`参入の準備費用 ${(setup / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円 が足りません`);
    f.cash -= setup; f.today.other += setup;
    const s = newSeg(this, ind, cty as never, this.day);
    if (cty && mode) s.mode = mode;
    f.segs.push(s);
    this.note(f, `${cty ? '海外進出：' : '新規事業：'}${d.name}${cty ? `（${cond?.name ?? cty}${mode ? `・${ENTRY_MAP[mode].name}` : ''}）` : ''}を始めました。拠点を建設すると売上が立ちます`, 'pos');
    return ok();
  }
  /** v18：海外事業の混乱（政治・為替・品質管理）。進出方法と国の条件で起きやすさが変わる */
  private abroadRisk(f: Firm, day: number, ctx: Ctx) {
    for (const s of f.segs) {
      if (!s.cty || !s.mode || s.units <= 0) continue;
      const cc = ctx.cond?.(s.cty);
      if (!cc) continue;
      const fac = abroadFactors(s.mode, cc, FIRM_IND[s.ind]);
      if (this.rnd() >= fac.riskDay) continue;
      const kind = this.rnd();
      const [text, mult] = kind < cc.politics / (cc.politics + cc.fxRisk + (100 - cc.infra)) ? ['現地の政治の混乱で営業が一時的に制限されました', 0.7] : kind < 0.8 ? ['現地通貨の急落で円換算の売上が減っています', 0.85] : ['現地の工場・店舗で品質の問題が見つかり、出荷を一時停止しました', 0.75];
      f.fx.push({ k: 'rev', mult: mult as number, until: day + 45, seg: s.id, why: text as string });
      this.note(f, `${cc.name}の事業：${text}`, 'neg');
    }
  }
  /** 事業からの撤退（拠点を閉じ、残りの設備を売却） */
  exitSegment(f: Firm, segId: number): Res {
    const s = f.segs.find((x) => x.id === segId);
    if (!s) return ng('事業が見つかりません');
    if (f.segs.length <= 1) return ng('主力事業からは撤退できません（会社の清算・売却を選んでください）');
    while (s.units > 0) this.closeUnit(f, s);
    for (const b of s.building) { f.cash += b.cost * 0.3; f.ppe -= b.cost; f.today.extra -= b.cost * 0.7; }
    f.segs = f.segs.filter((x) => x !== s);
    this.meetDemand(f, 'exit');
    this.note(f, `${FIRM_IND[s.ind].name}${s.cty ? `（${s.cty}）` : ''}から撤退しました`, 'neu');
    return ok();
  }
  setPolicy(f: Firm, p: PolicyId) { f.policy = p; this.note(f, `経営方針を「${POLICIES.find((x) => x.id === p)?.name}」にしました`, 'neu'); }

  // ===================== 経営者・役員 =====================
  refreshPool() {
    const roles: Manager['role'][] = ['ceo', 'coo', 'cfo', 'cto', 'cmo', 'ceo', 'cfo'];
    const specs: Manager['spec'][] = ['growth', 'cost', 'finance', 'tech', 'sales', 'global', 'governance'];
    this.st.pool = roles.map((role) => {
      const ability = Math.round(clamp(55 + this.gauss() * 15, 25, 98));
      return { id: this.st.next++, name: `${this.pick(NAMES_FAM)} ${this.pick(NAMES_GIV)}`, role, ability, pay: Math.round((900 + (ability - 40) * 60 + this.rnd() * 400) * 1e4), spec: this.pick(specs), risk: Math.round(this.rnd() * 100) / 100, loyalty: Math.round(40 + this.rnd() * 50), since: 0 };
    });
  }
  hireMgr(f: Firm, mid: number): Res {
    if (!this.unlocked(f, 'exec') && f.mgrs.length >= 1) return ng('経営幹部を2人以上採用できるのは小規模企業の段階からです');
    const m = this.st.pool.find((x) => x.id === mid);
    if (!m) return ng('候補が見つかりません');
    if (f.mgrs.some((x) => x.role === m.role)) return ng('同じ役職の幹部がいます（先に退任させてください）');
    const fee = m.pay * 0.3;
    if (f.cash < fee) return ng(`採用費（年俸の30%・${(fee / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円）が足りません`);
    f.cash -= fee; f.today.other += fee;
    f.mgrs.push({ ...m, since: this.day });
    this.st.pool = this.st.pool.filter((x) => x !== m);
    if (m.role === 'cfo') f.gov = Math.min(100, f.gov + 8);
    this.note(f, `${ROLE_NAME[m.role]}に${m.name}氏を迎えました（能力${m.ability}・年俸${(m.pay / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円）`, 'pos');
    return ok();
  }
  fireMgr(f: Firm, mid: number): Res {
    const m = f.mgrs.find((x) => x.id === mid);
    if (!m) return ng('役員が見つかりません');
    if (m.role === 'ceo' && !f.playerCeo) return ng('社長の解任は株主総会の決議が必要です（議決権の過半数があれば「社長に復帰」できます）');
    f.mgrs = f.mgrs.filter((x) => x !== m);
    f.cash -= m.pay * 0.25; f.today.extra -= m.pay * 0.25;
    f.morale = Math.max(0, f.morale - 3);
    if (f.delegated && !f.mgrs.some((x) => x.role === 'ceo' || x.role === 'coo')) f.delegated = false;
    this.note(f, `${m.name}氏が退任しました（退職金 ${(m.pay * 0.25 / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円）`, 'neu');
    return ok();
  }
  setDelegated(f: Firm, on: boolean): Res {
    if (on && !f.mgrs.some((x) => x.role === 'ceo' || x.role === 'coo')) return ng('日常の経営を任せるには、社長（CEO）か最高執行責任者（COO）を採用してください');
    f.delegated = on;
    return ok();
  }
  setExecPay(f: Firm, monthly: number): Res {
    if (!f.playerCeo) return ng('社長ではないため、役員報酬は株主総会で決まります');
    const m = metrics(f);
    const cap = Math.max(100e4, m.rev * 0.02 / 12, 50e4);
    if (!(monthly >= 0) || monthly > cap * 3) return ng(`役員報酬は月${(cap * 3 / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円までにしてください（売上の規模に比べて高すぎると株主・税務署に認められません）`);
    f.execPay = Math.round(monthly);
    if (monthly > cap) for (const h of f.holders) if (h.kind !== 'player') h.mood = Math.max(0, h.mood - 10);
    return ok();
  }

  // ===================== 資金調達 =====================
  ctx() { return this.h.ctx(); }
  borrow(f: Firm, amount: number, guarantee: boolean): Res {
    const t = loanTerms(f, this.ctx(), this.homeStress(), guarantee);
    if (!(amount > 0)) return ng('金額を入力してください');
    if (amount > t.cap) return ng(`銀行が貸せる上限は${(t.cap / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円です（格付け ${f.rating}・利益と資産から算出）`);
    if (f.rating === 'D' || f.state !== 'active') return ng('取引停止中のため借りられません');
    f.loans.push({ id: this.st.next++, kind: 'bank', bal: amount, rate: t.rate, pay: Math.ceil(amount / t.months), start: this.day, orig: amount, guarantee, spr: t.rate - this.ctx().rate });
    f.cash += amount; f.today.borrowed += amount;
    this.note(f, `銀行から${(amount / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円を借り入れました（年${t.rate.toFixed(2)}%・${t.months}か月返済${guarantee ? '・個人保証つき' : ''}）`, 'neu');
    return ok();
  }
  repay(f: Firm, loanId: number, amount: number): Res {
    const l = f.loans.find((x) => x.id === loanId);
    if (!l || l.ext) return ng('返済できる借入がありません');
    const a = Math.min(amount, l.bal);
    if (!(a > 0) || a > f.cash) return ng('会社の現金が足りません');
    const fee = l.kind === 'bond' ? a * 0.01 : 0;
    f.cash -= a + fee; l.bal -= a; f.today.repaid += a; f.today.extra -= fee;
    if (l.bal <= 0.5) f.loans = f.loans.filter((x) => x !== l);
    this.meetDemand(f, 'cost');
    return ok();
  }
  bondTerms(f: Firm) {
    const okRating = ['AAA', 'AA', 'A', 'BBB'].includes(f.rating) || (f.listing.status === 'listed' && f.rating === 'BB');
    const rate = Math.max(0.2, this.ctx().rate + SPREAD[f.rating] * 0.8 + this.homeStress() * 3 - 0.1);
    const cap = Math.max(0, assetsOf(f) * 0.3 + metrics(f).ebitda * 2 - debtOf(f) * 0.5);
    return { ok: okRating && this.unlocked(f, 'bond'), rate: Math.round(rate * 100) / 100, cap, why: !this.unlocked(f, 'bond') ? '社債の発行は中堅企業の段階からです' : !okRating ? `格付けBBB以上（上場会社はBB以上）が必要です（現在 ${f.rating}）` : '' };
  }
  issueBond(f: Firm, amount: number, years: number): Res {
    const t = this.bondTerms(f);
    if (!t.ok) return ng(t.why);
    if (!(amount >= 10e8)) return ng('社債は10億円以上で発行します');
    if (amount > t.cap) return ng(`発行できる上限は約${(t.cap / 1e8).toFixed(0)}億円です`);
    const y = clamp(Math.round(years), 3, 10);
    const fee = amount * 0.006;
    f.loans.push({ id: this.st.next++, kind: 'bond', bal: amount, rate: t.rate + (y - 5) * 0.08, pay: 0, due: this.day + y * YEAR, start: this.day, orig: amount });
    f.cash += amount - fee; f.today.borrowed += amount; f.today.other += fee;
    this.note(f, `社債${(amount / 1e8).toFixed(0)}億円を発行しました（年${(t.rate + (y - 5) * 0.08).toFixed(2)}%・${y}年後に一括償還）`, 'neu');
    return ok();
  }
  /** 第三者割当増資・エンジェル・VC・プレイヤーの追加出資（非上場）。上場会社は公募増資 */
  raiseOffer(f: Firm, kind: 'angel' | 'vc' | 'third' | 'player' | 'public'): { pre: number; max: number; why: string; ok: boolean } {
    const st = this.stage(f);
    const m = metrics(f);
    const v = Math.max(f.value, equityOf(f), 1e6);
    const mood = this.st.ipoMood;
    const techy = ['tech', 'industry'].includes(FIRM_IND[f.ind].group) && FIRM_IND[f.ind].growth >= 0.06;
    if (kind === 'public') return { ok: f.listing.status === 'listed', pre: v * 0.95, max: v * 0.3, why: f.listing.status === 'listed' ? '' : '公募増資は上場会社だけが行えます' };
    if (f.listing.status === 'listed') return { ok: kind === 'third' || kind === 'player', pre: v * 0.92, max: v * 0.25, why: kind === 'third' || kind === 'player' ? '' : '上場会社は公募増資か第三者割当増資で調達します' };
    if (kind === 'angel') return { ok: st <= 2, pre: v * (0.9 + mood * 0.2), max: Math.min(1e8, v * 0.6), why: st <= 2 ? '' : 'エンジェル投資家は創業期〜小規模企業の会社にだけ出資します' };
    if (kind === 'vc') {
      const okv = st <= 4 && (m.growth >= 0.2 || techy) && (m.rev > 0 || techy);
      return { ok: okv, pre: v * (0.85 + mood * 0.5) * (1 + clamp(m.growth, 0, 1) * 0.5), max: v * 0.6, why: okv ? '' : 'ベンチャーキャピタルは、成長率20%以上か成長産業の、中堅企業までの会社に出資します' };
    }
    if (kind === 'third') return { ok: st >= 1, pre: v * 0.88, max: v * 0.5, why: st >= 1 ? '' : '事業の実績ができてから（スタートアップの段階から）調達できます' };
    return { ok: true, pre: v, max: Infinity, why: '' };
  }
  raise(f: Firm, kind: 'angel' | 'vc' | 'third' | 'player' | 'public', amount: number): Res<{ price: number; newShares: number; dilution: number }> {
    this.followSplit(f);
    const o = this.raiseOffer(f, kind);
    if (!o.ok) return ng(o.why);
    if (!(amount > 0)) return ng('金額を入力してください');
    if (amount > o.max) return ng(`この方法で調達できる上限は約${(o.max / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円です（評価額の一定割合まで）`);
    if (f.listing.status === 'listed' && this.mnpiBlocked(f) && kind !== 'player') return ng('重要事実の公表前のため、増資を発表できません');
    // 投資家が応じるか（景気・IPO市場・会社の状態）
    if (kind === 'vc' || kind === 'angel' || kind === 'third') {
      const m = metrics(f);
      const p = clamp(0.45 + this.st.ipoMood * 0.4 + (m.op > 0 ? 0.1 : 0) + clamp(m.growth, -0.3, 0.5) * 0.4 - (f.ap > 0 ? 0.4 : 0) + (f.trust - 50) / 200, 0.05, 0.95);
      if (this.rnd() > p) { f.trust = Math.max(0, f.trust - 2); return ng(`投資家との交渉がまとまりませんでした（景気・業績・信用から見た成立の見込み 約${Math.round(p * 100)}%）。時期を変えて再挑戦できます`); }
    }
    if (kind === 'player' && !this.h.pay(amount, 'firm', `${f.name} への追加出資（増資の引受け）`)) return ng('現金が足りません');
    const m = issueMath(o.pre, f.shares, amount);
    const fee = kind === 'public' ? amount * 0.03 : kind === 'player' ? 0 : amount * 0.01;
    const day = this.day;
    if (kind === 'player') { const p = this.playerHolderOrNew(f); if (f.listing.status === 'listed' && f.listing.cid) { const hh = (this.h.s.holdings[f.listing.cid] ??= { shares: 0, reserved: 0, cost: 0 }); hh.shares += m.newShares; hh.cost += amount; } else { p.shares += m.newShares; p.cost += amount; } this.st.personal.invested += amount; }
    else if (kind === 'public') { /* 一般の投資家（流通株）に割り当てる：名前のある株主にはしない */ }
    else {
      const k: HolderKind = kind === 'angel' ? 'angel' : kind === 'vc' ? 'vc' : this.rnd() < 0.5 ? 'corp' : 'fund';
      const nm = k === 'angel' ? this.pick(ANGELS) : k === 'vc' ? this.pick(VCS) : k === 'corp' ? this.pick(CORPS) : this.pick(FUNDS);
      const hd = holder(this, k, nm, m.newShares, k === 'vc' ? 'growth' : k === 'fund' ? 'short' : k === 'corp' ? 'patient' : 'growth', amount, day);
      if (k === 'vc') { hd.board = true; hd.exitBy = day + YEAR * 5; }
      f.holders.push(hd);
    }
    f.shares = m.after; f.cash += amount - fee; f.paidIn += amount - fee; f.today.raised += amount; f.today.other += 0;
    if (kind !== 'player' && kind !== 'public') f.lastRound = { day, post: m.post, kind: kind === 'vc' ? 'ベンチャーキャピタル' : kind === 'angel' ? 'エンジェル' : '第三者割当' };
    if (f.listing.status === 'listed' && f.listing.cid) {
      const c = this.h.company(f.listing.cid);
      if (c) { c.shares = f.shares; c.pendingShock += kind === 'public' ? -0.04 : -0.02; }
    }
    this.note(f, `${RAISE_NAME[kind]}で${(amount / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円を調達（1株 ${Math.round(m.price).toLocaleString()}円・新株 ${m.newShares.toLocaleString()}株・希薄化 ${(m.dilution * 100).toFixed(1)}%）。あなたの持株比率は ${(this.playerShares(f) / f.shares * 100).toFixed(1)}% に`, kind === 'player' ? 'neu' : 'neu');
    this.h.changed();
    return ok({ price: m.price, newShares: m.newShares, dilution: m.dilution });
  }
  playerHolderOrNew(f: Firm): Holder {
    let p = f.holders.find((h) => h.kind === 'player');
    if (!p) { p = holder(this, 'player', 'あなた', 0, 'control', 0, this.day); f.holders.unshift(p); }
    return p;
  }

  // ===================== 株主への還元・プレイヤーの受取 =====================
  /** 分配可能額（利益剰余金。現金が足りる範囲） */
  distributable(f: Firm) { return Math.max(0, Math.min(f.retained - f.treasury * 0, f.cash - this.minCash(f))); }
  minCash(f: Firm) { const m = metrics(f); return Math.max(100e4, (m.rev - m.op) / 12 * 0.5); }
  /** 配当の支払い（総額）。上場会社は1株あたりで計算し、プレイヤーの保有株分を個人の口座に入れる */
  payDividend(f: Firm, total: number, why = '配当'): Res {
    this.followSplit(f);
    if (!(total > 0)) return ng('金額を入力してください');
    if (total > this.distributable(f) + 1) return ng(`配当できるのは利益剰余金の範囲で、手元資金を残せる額（約${(this.distributable(f) / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円）までです`);
    if (!this.controls(f) && why === '配当') return ng('議決権が過半数に届かないため、配当は株主総会で決まります');
    const out = f.shares; // 自己株式は消却しているので発行済＝流通
    const dps = total / Math.max(1, out);
    f.cash -= total; f.retained -= total; f.today.div += total;
    // プレイヤーの直接の持分
    const ps = this.playerShares(f);
    const mine = Math.floor(dps * ps);
    if (mine > 0) { this.h.earn(mine, 'dividend', `${f.name} からの${why}`); this.h.tax(mine); this.st.personal.divs += mine; this.st.personal.received += mine; }
    // 親会社（自社グループ）の持分は親会社の現金へ（受取配当。連結では消去）
    for (const h of f.holders) if (h.kind === 'parent' && h.firm) { const p = this.firm(h.firm); if (p) { const a = dps * h.shares; p.cash += a; p.today.intInc += a; p.today.sdiv += a; } }
    for (const h of f.holders) if (h.style === 'dividend' || h.kind === 'activist') h.mood = Math.min(100, h.mood + 8);
    this.meetDemand(f, 'div');
    if (f.listing.status === 'listed' && f.listing.cid) { const c = this.h.company(f.listing.cid); if (c) { c.price = Math.max(1, c.price - dps); c.prevClose = Math.max(1, c.prevClose - dps); } }
    this.note(f, `${why}：総額 ${(total / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円（1株 ${dps.toFixed(1)}円）。あなたの受取 ${(mine / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円（税引前）`, 'pos');
    this.h.changed();
    return ok();
  }
  /** 自社株買い（上場会社は市場から、非上場会社は他の株主から評価額で買い取る）。取得した株は消却する */
  buyback(f: Firm, amount: number): Res {
    this.followSplit(f);
    if (!(amount > 0)) return ng('金額を入力してください');
    if (amount > this.distributable(f) + 1) return ng('自社株買いは分配可能額の範囲で行えます');
    if (f.listing.status === 'listed' && this.mnpiBlocked(f)) return ng('重要事実の公表前は自社株買いができません（インサイダー取引の規制）');
    const price = f.listing.status === 'listed' && f.listing.cid ? (this.h.company(f.listing.cid)?.price ?? 0) * 1.02 : (f.value / Math.max(1, f.shares)) * 0.95;
    if (!(price > 0)) return ng('株価が決まっていません');
    let n = Math.floor(amount / price);
    if (f.listing.status === 'listed') {
      const pub = ownership(f, this.playerShares(f)).pub;
      n = Math.min(n, Math.floor(pub * 0.5));
    } else {
      // 非上場：プレイヤー以外の株主から、持分に応じて買い取る
      const others = f.holders.filter((h) => h.kind !== 'player' && h.kind !== 'parent');
      const tot = others.reduce((a, h) => a + h.shares, 0);
      if (tot <= 0) return ng('買い取れる株主がいません（自社株買いは他の株主の持分を減らすためのものです）');
      n = Math.min(n, tot);
      let left = n;
      for (const h of others) { const k = Math.min(h.shares, Math.round(n * h.shares / tot)); h.shares -= k; left -= k; }
      for (const h of others) if (left > 0 && h.shares > 0) { const k = Math.min(h.shares, left); h.shares -= k; left -= k; }
      f.holders = f.holders.filter((h) => h.shares > 0 || h.kind === 'player');
    }
    if (n <= 0) return ng('買い付けられる株がありません');
    const cost = n * price;
    f.cash -= cost; f.retained -= cost; f.today.buyback += cost;
    f.shares -= n;
    if (f.listing.status === 'listed' && f.listing.cid) { const c = this.h.company(f.listing.cid); if (c) { c.shares = f.shares; c.pendingShock += 0.02; } }
    this.meetDemand(f, 'buyback');
    for (const h of f.holders) if (h.kind === 'activist' || h.style === 'short') h.mood = Math.min(100, h.mood + 8);
    this.note(f, `自社株買い：${n.toLocaleString()}株を${(cost / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円で取得し消却しました。あなたの持株比率は ${(this.playerShares(f) / f.shares * 100).toFixed(1)}% に`, 'neu');
    this.h.changed();
    return ok();
  }
  /** 非上場株式の売却（ファンド・事業会社・従業員持株会へ）。上場会社は株式市場で売る */
  sellPrivate(f: Firm, shares: number, buyer: 'fund' | 'corp' | 'employee'): Res<{ proceeds: number }> {
    if (f.listing.status === 'listed') return ng('上場している会社の株は、銘柄のページから株式市場で売却します');
    const p = f.holders.find((h) => h.kind === 'player');
    if (!p || p.shares < shares || !(shares > 0)) return ng('持株数が足りません');
    const per = f.value / Math.max(1, f.shares);
    // 非上場株は買い手が限られる：評価額から割り引き、従業員持株会は小口だけ
    const disc = buyer === 'employee' ? 0.85 : buyer === 'corp' ? 0.8 : 0.7;
    if (buyer === 'employee' && shares > f.shares * 0.1) return ng('従業員持株会が引き受けるのは発行済株式の10%までです');
    if (buyer !== 'employee') {
      const p2 = clamp(0.3 + this.st.ipoMood * 0.4 + (metrics(f).op > 0 ? 0.2 : -0.1), 0.05, 0.9);
      if (this.rnd() > p2) return ng(`買い手が見つかりませんでした（非上場株は売却先を探しにくい。見込み 約${Math.round(p2 * 100)}%）`);
    }
    const proceeds = Math.floor(shares * per * disc);
    const costPart = p.cost * (shares / p.shares);
    p.shares -= shares; p.cost -= costPart;
    const k: HolderKind = buyer === 'employee' ? 'employee' : buyer === 'corp' ? 'corp' : 'fund';
    const ex = f.holders.find((h) => h.kind === k && k === 'employee');
    if (ex) ex.shares += shares; else f.holders.push(holder(this, k, k === 'employee' ? '従業員持株会' : k === 'corp' ? this.pick(CORPS) : this.pick(FUNDS), shares, k === 'employee' ? 'patient' : k === 'corp' ? 'patient' : 'short', proceeds, this.day));
    this.h.earn(proceeds, 'firm', `${f.name} 株式 ${shares.toLocaleString()}株の売却（非上場）`);
    this.h.tax(proceeds - costPart);
    this.st.personal.sales += proceeds; this.st.personal.received += proceeds;
    if (k === 'employee') f.morale = Math.min(100, f.morale + 6);
    this.note(f, `あなたの株式 ${shares.toLocaleString()}株を${k === 'employee' ? '従業員持株会' : '投資家'}に${(proceeds / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円で売却しました（評価額の${Math.round(disc * 100)}%）`, 'neu');
    this.h.changed();
    return ok({ proceeds });
  }

  // ===================== 日次処理 =====================
  stepTick() {}
  stepDay(day: number) {
    const st = this.st;
    const ctx = this.h.ctx();
    // v23：経営アシスト（金利の記録と、閉じた提案の期限切れの整理。会社があるときだけ。乱数は使わない）
    if (st.firms.some((f) => f.state === 'active')) assistDay(this, day, ctx.rate);
    st.ipoMood = clamp(st.ipoMood * 0.97 + 0.03 * clamp(0.5 + ctx.senti * 0.4 + (ctx.gdp - 2) * 0.08 - (ctx.state === 'crisis' || ctx.state === 'recession' || ctx.state === 'bust' ? 0.25 : 0), 0, 1), 0, 1);
    for (const f of this.active()) {
      this.dayFirm(f, day, ctx);
      if (f.state !== 'active') continue;
      if (f.ind === 'holding') holdingFees(this, f);
      if (f.listing.status === 'listed') this.syncListed(f);
      if (f.ipo) advanceIpo(this, f, day);
      if (this.rnd() < this.eventRate(f)) this.fireEvent(f, ctx);
      this.abroadRisk(f, day, ctx);
      for (const d of [...f.decisions]) if (d.expires <= day) this.resolve(f, d.id, d.def, true);
      f.approvals = f.approvals.filter((a) => { if (a.expires <= day) { this.report(f, `承認待ちの案件「${a.title}」は期限切れで見送りました`); return false; } return true; });
    }
    closeDeals(this, day);
    st.offers = st.offers.filter((o) => o.expires > day);
    if (day % MONTH === 0) this.monthly(day, ctx);
    if (day % YEAR === 0) this.yearly(day);
    for (const f of this.active()) if (day >= f.agm) this.agm(f, day);
  }

  homeStress() { const wx = (this.h.s as GameState).wx; return wx ? (wx.countries.find((c) => c.id === 'mizuho')?.stress ?? 0) : 0; }

  private dayFirm(f: Firm, day: number, ctx: Ctx) {
    // 完成した拠点
    for (const s of f.segs) {
      const done = s.building.filter((b) => b.done <= day);
      if (done.length) {
        const oldU = s.units;
        s.units += done.length;
        s.age = oldU > 0 ? (s.age * oldU) / s.units : 0;
        if (FIRM_IND[s.ind].base && s.base < 0.3) s.base = 0.3;
        s.building = s.building.filter((b) => b.done > day);
        this.note(f, `${FIRM_IND[s.ind].name}の${FIRM_IND[s.ind].unit}が${done.length}つ完成しました（稼働 ${s.units}）`, 'pos');
      }
    }
    // コンビニ事業（会社化した既存の店舗）は店舗の側で処理し、締めのときに損益を受け取る（onConvDay）
    const convOnly = convLinked(f.ind) && f.segs.length === 1;
    if (convOnly) { this.syncConv(f); }
    else {
      // 採用と退職：目標人員に向かって動く。人手不足（失業率が低い）のときは採用が遅い。上場していると採用しやすい
      const ease = clamp(0.5 + (ctx.unemp - 2.5) * 0.25 + f.brand / 200 + (f.listing.status === 'listed' ? 0.25 : 0) + (f.morale - 50) / 200, 0.15, 1.6);
      if (f.emp < f.empTarget) { const add = Math.max(this.rnd() < ease * 0.5 ? 1 : 0, Math.floor((f.empTarget - f.emp) * 0.04 * ease)); f.emp += Math.min(add, f.empTarget - f.emp); f.today.other += add * 15e4; f.cash -= add * 15e4; }
      else if (f.emp > f.empTarget) { const cut = Math.max(1, Math.floor((f.emp - f.empTarget) * 0.1)); f.emp -= cut; const sev = cut * 150e4; f.cash -= sev; f.today.extra -= sev; f.morale = Math.max(0, f.morale - cut / Math.max(1, f.emp) * 40); }
      const quit = f.emp * (0.12 + Math.max(0, 50 - f.morale) * 0.006) / YEAR;
      if (this.rnd() < quit % 1) f.emp = Math.max(0, f.emp - 1);
      f.emp = Math.max(0, f.emp - Math.floor(quit));
      const r = operateDay(f, ctx, () => this.rnd(), () => this.gauss(), { sameInd: 0 });
      f.cash += r.cashIn - r.cashOut;
    }
    // 研究開発と広告：品質と知名度。研究開発は成果が出るかどうかに運がある
    const m = metrics(f);
    const rdNorm = Math.max(1e7, m.rev * Math.max(0.02, FIRM_IND[f.ind].rd));
    const cto = f.mgrs.find((x) => x.role === 'cto');
    const rdEff = (f.rdBudget / YEAR) / rdNorm * YEAR * (cto ? 0.8 + cto.ability / 125 : 1);
    f.rdStock = f.rdStock * (1 - 0.6 / YEAR) + f.rdBudget / YEAR;
    f.quality += (clamp(45 + rdEff * 25 + Math.log10(1 + f.patents) * 6, 20, 98) - f.quality) * 0.004 + this.gauss() * 0.05;
    const cmo = f.mgrs.find((x) => x.role === 'cmo');
    const adNorm = Math.max(5e6, m.rev * Math.max(0.01, FIRM_IND[f.ind].ad));
    f.brand += (clamp(10 + (f.adBudget / adNorm) * 35 * (cmo ? 0.8 + cmo.ability / 125 : 1) + Math.log10(Math.max(1, m.rev / 1e8)) * 8 + (f.listing.status === 'listed' ? 10 : 0), 0, 95) - f.brand) * 0.006;
    f.quality = clamp(f.quality, 0, 100); f.brand = clamp(f.brand, 0, 100);
    f.morale += (60 + (f.listing.status === 'listed' ? 4 : 0) - f.morale) * 0.01;
    if (f.ipo || f.listing.status === 'listed') f.gov = Math.min(100, f.gov + 0.02 * (f.mgrs.some((x) => x.role === 'cfo') ? 2 : 1));
    // 一時的な効果の整理
    if (f.fx.length) f.fx = f.fx.filter((e) => e.until >= day);
    // 資金繰り：未払金があれば先に払う。現金が足りなければ未払金になり、続くと倒産する
    if (f.cash < 0) { f.ap += -f.cash; f.cash = 0; }
    if (f.ap > 0 && f.cash > 0) { const pay = Math.min(f.ap, f.cash); f.ap -= pay; f.cash -= pay; }
    if (f.ap > 1) {
      f.stress++;
      if (f.stress === 1) this.note(f, `資金が足りず、支払いの一部（${(f.ap / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円）が滞っています。追加の融資・増資・出資で資金を入れないと倒産します`, 'neg');
      const m2 = metrics(f);
      const limit = Math.max(500e4, (m2.rev - m2.op) / 12 * 0.6);
      // 支払いの延滞が60日続くか、延滞額が月の支出の2倍近くに膨らんだ状態が30日続くと倒産（取引先・銀行が取引を止める）
      if (f.stress >= 60 || (f.ap > limit * 3 && f.stress >= 30)) this.bankrupt(f, '資金繰りの行き詰まり（支払いの延滞が続いた）');
    } else f.stress = 0;
  }

  syncConv(f: Firm) {
    const c = this.h.conv;
    f.segs[0].units = c.stores();
    f.ppe = c.book(); f.inv = c.inventory();
    const ext = f.loans.find((l) => l.ext);
    if (ext) ext.bal = c.loans(); else if (c.loans() > 0) f.loans.push({ id: this.st.next++, kind: 'bank', bal: c.loans(), rate: 0, pay: 0, start: this.day, orig: c.loans(), ext: true });
    f.emp = c.staff(); f.empTarget = f.emp;
  }
  /** コンビニ事業の1日の損益を会社の損益に入れる（現金はコンビニ側が会社の口座で動かしている） */
  onConvDay(r: { rev: number; cogs: number; waste: number; wages: number; rent: number; util: number; logi: number; maint: number; other: number; income: number; roy?: number; ads?: number; fee?: number; dep?: number; misc?: number; int?: number }) {
    const f = this.st.firms.find((x) => x.ind === 'conv' && x.origin === 'conv' && x.state === 'active') ?? this.st.firms.find((x) => x.ind === 'conv' && x.state === 'active');
    if (!f) return;
    const p = f.today;
    p.rev += r.rev; p.cogs += r.cogs + r.waste; p.labor += r.wages; p.fixed += r.rent + r.util + r.logi + r.maint + (r.roy ?? 0) + (r.fee ?? 0) + (r.misc ?? 0);
    p.ads += r.ads ?? 0; p.dep += r.dep ?? 0; p.other += r.other; p.intInc += r.income; p.intExp += r.int ?? 0;
    (p as Period & { n?: number }).n = ((p as Period & { n?: number }).n ?? 0) + 1;
    p.emp = f.emp;
  }

  eventRate(f: Firm) { return 0.03 + this.stage(f) * 0.004 + (f.listing.status === 'listed' ? 0.006 : 0); }
  fireEvent(f: Firm, ctx: Ctx) {
    const ec: FirmEvCtx = { sim: this, f, ctx, day: this.day, stage: this.stage(f), d: FIRM_IND[f.ind], m: metrics(f) };
    const cands = FIRM_EVENTS.map((e) => ({ e, w: e.w(ec) })).filter((x) => x.w > 0);
    const tot = cands.reduce((a, x) => a + x.w, 0);
    if (tot <= 0) return;
    let k = this.rnd() * tot;
    for (const x of cands) { k -= x.w; if (k < 0) { x.e.run(ec); (f as Firm & { evc?: Record<string, number> }).evc ??= {}; const evc = (f as Firm & { evc: Record<string, number> }).evc; evc[x.e.id] = (evc[x.e.id] ?? 0) + 1; return; } }
  }

  // ===================== 月次・年次 =====================
  private monthly(day: number, ctx: Ctx) {
    if (day % (MONTH * 2) === 0) this.refreshPool();
    refreshTargets(this, day);
    for (const f of this.active()) {
      const p = f.today;
      // 税金：月の税引前利益が黒字なら30%（赤字は繰り越して差し引く）。子会社からの受取配当は非課税（連結納税・受取配当の益金不算入を簡略化）
      const pre = preTax(p) - p.sdiv;
      const carry = (f as Firm & { carry?: number }).carry ?? 0;
      const base = pre - carry;
      if (base > 0) { const tax = base * TAX_RATE; p.tax += tax; f.cash -= tax; (f as Firm & { carry?: number }).carry = 0; }
      else (f as Firm & { carry?: number }).carry = -base;
      f.retained += netInc(p);
      // 借入：変動金利の見直し・元本返済・社債の償還
      for (const l of [...f.loans]) {
        if (l.ext) continue;
        if (l.spr !== undefined) l.rate = Math.max(0.3, ctx.rate + l.spr);
        if (l.pay > 0) { const a = Math.min(l.bal, l.pay); f.cash -= a; l.bal -= a; p.repaid += a; }
        if (l.due !== undefined && day >= l.due) { f.cash -= l.bal; p.repaid += l.bal; this.note(f, `社債 ${(l.orig / 1e8).toFixed(0)}億円を償還しました`, 'neu'); l.bal = 0; }
        if (l.bal <= 0.5) f.loans = f.loans.filter((x) => x !== l);
      }
      // 役員報酬：会社は日々人件費として計上済み。プレイヤーは税・社会保険料を引いた額を受け取る
      if (f.playerCeo && f.execPay > 0 && f.state === 'active') {
        const net = Math.floor(f.execPay * (1 - PERSONAL_TAX));
        this.h.earn(net, 'exec', `${f.name} 役員報酬（税・社会保険料を差し引いた額）`);
        this.st.personal.salary += net; this.st.personal.received += net;
      }
      f.months.push(p);
      if (f.months.length > 60) f.months.shift();
      f.today = emptyPeriod(day);
      // 業績の悪化の判定
      f.lossMonths = opInc(p) < 0 ? (f.lossMonths ?? 0) + 1 : 0;
      f.rating = ratingOf(f, day);
      this.revalue(f);
      this.monthlyGov(f, day);
      this.mgrsMonthly(f);
      if (f.delegated) this.autoManage(f, day);
      if (f.listing.status === 'listed') this.listedMonthly(f, day);
    }
    // 経済への影響：グループ全体が大きくなると、雇用と設備投資が国内景気に効く
    const tot = this.active().reduce((a, f) => a + f.emp, 0);
    const capex = this.active().reduce((a, f) => a + (f.months[f.months.length - 1]?.capex ?? 0), 0);
    const last = this.st.lastImpact ?? tot;
    if (tot > 5000 || capex > 500e8) this.h.wxShock({ gap: clamp((tot - last) / 6e7 * 100 + capex / 6e14 * 100, -0.02, 0.02) });
    this.st.lastImpact = tot;
    // 他社からの出資・買収提案（金融緩和で増える）
    for (const f of this.active()) if (this.rnd() < 0.02 + (ctx.rate < 1 ? 0.02 : 0) + (f.value > 0 && metrics(f).op > 0 ? 0.01 : 0)) this.makeOffer(f, ctx);
  }
  private yearly(day: number) {
    for (const f of this.active()) {
      const y = sumP(f.months.slice(-12));
      y.d = day - YEAR;
      f.years.push(y);
      if (f.years.length > 40) f.years.shift();
      f.prevRev = metrics(f).rev;
      if (f.listing.status === 'listed') checkMaintenance(this, f, day);
    }
  }

  /** 企業価値の見直し（非上場は推定、上場は時価総額） */
  revalue(f: Firm) {
    if (f.listing.status === 'listed' && f.listing.cid) { const c = this.h.company(f.listing.cid); if (c) { f.value = c.price * c.shares; return; } }
    const subs = this.subsOf(f).reduce((a, x) => a + x.stake * Math.max(0, x.f.value), 0);
    f.value = estimateValue(f, this.h.peers(f), this.day, subs).equity;
  }

  /** 連結（親会社＋過半数を持つ子会社。グループ内取引・子会社株式・子会社からの配当を消去） */
  consolidated(p: Firm, depth = 0) {
    const own = ttm(p);
    const k = YEAR / own.days;
    let rev = own.p.rev * k, op = opInc(own.p) * k, net = netInc(own.p) * k - own.p.sdiv * k, emp = p.emp;
    let assets = assetsOf(p) - p.invest, liab = debtOf(p) + p.ap, gw = 0, nci = 0, cash = Math.max(0, p.cash), intra = 0;
    const members: { f: Firm; stake: number }[] = [];
    if (depth < 4) for (const { f, stake } of this.subsOf(p)) {
      if (stake <= 0.5) { assets += Math.max(0, f.value) * stake; continue; } // 持分法：過半数に届かない会社は企業価値×持分（簡略化）
      const c = this.consolidated(f, depth + 1);
      const t = ttm(f);
      const kk = YEAR / t.days;
      const intraRev = (t.p.intra) * kk;
      rev += c.rev - intraRev; op += c.op; net += c.net * stake - (t.p.sdiv * kk * 0); emp += c.emp; intra += intraRev;
      assets += c.assets; liab += c.liab; cash += c.cash; gw += (f.gw ?? 0) + c.gw;
      nci += Math.max(0, c.assets - c.liab) * (1 - stake);
      members.push({ f, stake }, ...c.members);
    }
    // 親会社の原価に含まれるグループ内の仕入れも消去（売上と同額）
    return { rev, op, net, emp, assets: assets + gw, liab, equity: assets + gw - liab - nci, nci, gw, cash, intra, members };
  }

  // ===================== ガバナンス（株主・取締役会・株主総会） =====================
  private monthlyGov(f: Firm, day: number) {
    const m = metrics(f);
    // 社会的信用は、法令遵守・内部管理・業績に向かってゆっくり戻る（不祥事の影響は時間とともに薄れる）
    f.trust = clamp(f.trust + (clamp(30 + f.comp * 0.2 + f.gov * 0.15 + (m.op > 0 ? 8 : -5) + (f.listing.status === 'listed' ? 5 : 0), 0, 90) - f.trust) * 0.04, 0, 100);
    const perf = clamp(m.roe * 3 + (m.growth) + (m.op > 0 ? 0.1 : -0.2), -1, 1);
    for (const h of f.holders) {
      if (h.kind === 'player' || h.kind === 'parent') continue;
      const want = h.style === 'growth' ? m.growth * 2 : h.style === 'dividend' ? (f.months.slice(-12).reduce((a, p) => a + p.div, 0) / Math.max(1, f.value)) * 15 : h.style === 'short' ? perf : h.style === 'control' ? perf * 0.5 : 0.1;
      h.mood = clamp(h.mood + (50 + perf * 30 + want * 20 - h.mood) * 0.08 + (f.trust - 50) * 0.02, 0, 100);
    }
    f.demands = f.demands.filter((d) => d.status === 'open' || day - d.day < YEAR);
    for (const d of f.demands) if (d.status === 'open' && day > d.due) { d.status = 'ignored'; const h = f.holders.find((x) => x.id === d.holder); if (h) h.mood = Math.max(0, h.mood - 20); f.trust = Math.max(0, f.trust - 3); this.note(f, `株主の要求「${d.text}」に応えないまま期限が過ぎました。株主総会で反対票が増えます`, 'neg'); }
    if (f.demands.filter((d) => d.status === 'open').length >= 3) return;
    // 要求の発生
    const pick = f.holders.filter((h) => h.kind !== 'player' && h.kind !== 'parent' && h.shares / Math.max(1, f.shares) >= 0.03 && h.mood < 55);
    if (!pick.length || this.rnd() > 0.25) return;
    const h = this.pick(pick);
    const has = (k: Demand['kind']) => f.demands.some((d) => d.kind === k && d.status === 'open');
    const bad = f.segs.filter((s) => s.units > 0 && s.op30 < 0 && f.segs.length > 1);
    const cands: [Demand['kind'], string][] = [];
    if ((h.style === 'dividend' || h.kind === 'activist') && f.cash > assetsOf(f) * 0.25 && m.op > 0) cands.push(['div', '配当を増やしてほしい']);
    if (h.kind === 'activist' && f.cash > assetsOf(f) * 0.3) cands.push(['buyback', '余った現金で自社株買いをしてほしい']);
    if (bad.length) cands.push(['exit', `不採算の${FIRM_IND[bad[0].ind].name}${bad[0].cty ? '（海外）' : ''}から撤退してほしい`]);
    if ((h.style === 'short' || h.kind === 'activist') && m.op < 0) cands.push(['cost', '経費を削減して黒字にしてほしい']);
    if (h.style === 'growth' && m.growth < 0.08 && f.rdBudget < m.rev * 0.03) cands.push(['rd', '研究開発費を増やして成長力を高めてほしい']);
    if (h.kind === 'vc' && h.exitBy && day > h.exitBy - YEAR && f.listing.status === 'private' && !f.ipo) cands.push(['ipo', '上場の準備を始めるか、会社の売却を検討してほしい']);
    if ((h.kind === 'activist' || h.kind === 'fund') && m.roe < 0.03 && (f.lossMonths ?? 0) >= 6 && h.shares / f.shares >= 0.1) cands.push(['ceo', '業績が回復しないなら経営陣を交代してほしい']);
    const c = cands.filter(([k]) => !has(k));
    if (!c.length) return;
    const [kind, text] = this.pick(c);
    const dm: Demand = { id: this.st.next++, kind, holder: h.id, day, due: day + 120, text: `${h.name}：${text}`, status: 'open' };
    f.demands.push(dm);
    this.note(f, `株主からの要求：${dm.text}（期限 約120日）`, 'neg', 'demand');
  }
  meetDemand(f: Firm, kind: Demand['kind']) {
    for (const d of f.demands) if (d.kind === kind && d.status === 'open') { d.status = 'met'; const h = f.holders.find((x) => x.id === d.holder); if (h) h.mood = Math.min(100, h.mood + 15); this.note(f, `株主の要求「${d.text}」に応えました`, 'pos'); }
  }
  /** 議案の採決。プレイヤー（と、プレイヤーが支配する親会社）は賛成。他の株主は方針と満足度で賛否を決める */
  vote(f: Firm, title: string, special: boolean, lean: number): { pass: boolean; yes: number; no: number; player: number } {
    const tot = Math.max(1, f.shares);
    const pv = this.votePct(f);
    let yes = pv * tot, no = 0;
    const own = ownership(f, this.playerShares(f));
    for (const h of f.holders) {
      if (h.kind === 'player') continue;
      if (h.kind === 'parent' && h.firm && this.firm(h.firm) && this.votePct(this.firm(h.firm)!) > 0.5) continue;
      const p = clamp(0.35 + (h.mood - 50) / 80 + lean, 0.02, 0.98);
      if (this.rnd() < p) yes += h.shares; else no += h.shares;
    }
    // 一般の株主（流通株）：出席率60%、賛成は会社の信用と議案しだい
    const pubP = clamp(0.6 + (f.trust - 50) / 120 + lean, 0.05, 0.95);
    yes += own.pub * 0.6 * pubP; no += own.pub * 0.6 * (1 - pubP);
    const present = yes + no;
    const pass = special ? yes >= present * (2 / 3) : yes > present / 2;
    f.votes.unshift({ d: this.day, t: title, for: yes / Math.max(1, present), against: no / Math.max(1, present), pass, player: pv });
    if (f.votes.length > 30) f.votes.length = 30;
    return { pass, yes, no, player: pv };
  }
  /** 定時株主総会（年1回）：剰余金の処分・取締役の選任。業績が悪く要求を無視していると、経営者の交代を求める議案が出る */
  agm(f: Firm, day: number) {
    f.agm = day + YEAR;
    if (f.holders.every((h) => h.kind === 'player') && this.playerShares(f) >= f.shares) return; // 完全所有：書面決議で省略
    const m = metrics(f);
    const ignored = f.demands.filter((d) => d.status === 'ignored' && day - d.day < YEAR * 1.5).length;
    // 1) 配当（方針に応じた提案）
    const payout = f.policy === 'dividend' ? 0.5 : f.policy === 'stable' || f.policy === 'solid' ? 0.25 : f.listing.status === 'listed' ? 0.2 : 0.1;
    const prop = Math.max(0, Math.min(m.net * payout, this.distributable(f)));
    if (prop > 1e5) {
      const v = this.vote(f, `剰余金の処分（配当 総額${(prop / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円）`, false, 0.25);
      if (v.pass) this.payDividend(f, prop, '期末配当');
    }
    // 2) 取締役の選任（プレイヤーが社長の場合）
    if (f.playerCeo) {
      const poor = (f.lossMonths ?? 0) >= 6 || m.roe < -0.05 || ignored >= 2;
      const lean = poor ? -0.35 - ignored * 0.08 : 0.2;
      const v = this.vote(f, '取締役選任（あなたを社長に再任）', false, lean);
      if (!v.pass) {
        f.playerCeo = false; f.execPay = 0; f.ousted = day;
        const cand = [...this.st.pool].filter((x) => x.role === 'ceo').sort((a, b) => b.ability - a.ability)[0] ?? this.st.pool[0];
        if (cand) { f.mgrs = f.mgrs.filter((x) => x.role !== 'ceo'); f.mgrs.push({ ...cand, role: 'ceo', since: day }); this.st.pool = this.st.pool.filter((x) => x !== cand); }
        f.delegated = true;
        this.note(f, `株主総会であなたの社長再任が否決されました（賛成${(v.yes / (v.yes + v.no) * 100).toFixed(0)}%）。新しい社長が経営します。議決権の過半数を確保すれば社長に復帰できます`, 'neg', 'ceo');
        this.h.notify(`${f.name}の株主総会で社長の再任が否決されました`, 'neg');
      } else this.note(f, `定時株主総会：あなたの社長再任が可決されました（賛成${(v.yes / (v.yes + v.no) * 100).toFixed(0)}%）`, 'neu');
    }
    for (const d of f.demands) if (d.status === 'ignored') d.status = 'voted';
  }
  /** 社長への復帰（議決権の過半数が必要。臨時株主総会） */
  reinstate(f: Firm): Res {
    if (f.playerCeo) return ng('すでに社長です');
    if (this.votePct(f) <= 0.5) return ng(`議決権が過半数に届きません（現在 ${(this.votePct(f) * 100).toFixed(1)}%）`);
    const cost = 300e4;
    if (f.cash < cost) return ng('臨時株主総会の費用が足りません');
    f.cash -= cost; f.today.other += cost;
    f.playerCeo = true;
    this.vote(f, '臨時株主総会：あなたを取締役・社長に選任', false, 0.3);
    this.note(f, 'あなたが社長に復帰しました', 'pos');
    return ok();
  }

  private mgrsMonthly(f: Firm) {
    const m = metrics(f);
    for (const g of [...f.mgrs]) {
      const market = (900 + (g.ability - 40) * 60) * 1e4;
      g.loyalty = clamp(g.loyalty + (g.pay >= market ? 1 : -2) + (m.op > 0 ? 0.5 : -1) + (f.morale - 55) * 0.03, 0, 100);
      if (g.loyalty < 20 && this.rnd() < 0.25) {
        f.mgrs = f.mgrs.filter((x) => x !== g);
        f.morale = Math.max(0, f.morale - 6);
        if (f.delegated && !f.mgrs.some((x) => x.role === 'ceo' || x.role === 'coo')) f.delegated = false;
        this.note(f, `${ROLE_NAME[g.role]}の${g.name}氏が他社に移籍しました（人材流出）。忠誠度が低かったためです`, 'neg');
      }
    }
  }

  // ===================== 自動運営（経営者に委任） =====================
  report(f: Firm, t: string, tone: 'pos' | 'neg' | 'neu' = 'neu') { (f.reports ??= []).unshift({ d: this.day, t, tone }); if (f.reports.length > 40) f.reports.length = 40; }
  requestApproval(f: Firm, a: Omit<Approval, 'id' | 'expires'>) {
    if (f.approvals.some((x) => x.kind === a.kind && x.title === a.title)) return;
    f.approvals.push({ ...a, id: this.st.next++, expires: this.day + 30 });
    if (f.approvals.length > 8) f.approvals.shift();
    this.h.notify(`${f.name}：承認が必要な案件「${a.title}」`, 'neu');
  }
  approve(f: Firm, id: number, yes: boolean): Res {
    const a = f.approvals.find((x) => x.id === id);
    if (!a) return ng('案件が見つかりません');
    f.approvals = f.approvals.filter((x) => x !== a);
    if (!yes) { this.report(f, `「${a.title}」は見送りました（あなたの判断）`); return ok(); }
    const d = a.data;
    let r: Res = ok();
    if (a.kind === 'capex') { const s = f.segs.find((x) => x.id === Number(d.seg)); r = s ? this.buildUnit(f, s) : ng('事業が見つかりません'); }
    else if (a.kind === 'loan') r = this.borrow(f, Number(d.amount), false);
    else if (a.kind === 'raise') r = this.raise(f, String(d.how) as 'third', Number(d.amount));
    else if (a.kind === 'ipo') r = startIpo(this, f, String(d.seg) as MarketSeg);
    else if (a.kind === 'restructure') r = this.exitSegment(f, Number(d.seg));
    else if (a.kind === 'bond') r = this.issueBond(f, Number(d.amount), 5);
    this.report(f, `「${a.title}」を承認しました${r.ok ? '' : `が実行できませんでした（${r.error}）`}`, r.ok ? 'pos' : 'neg');
    return r;
  }
  /** 経営者による日常の経営（月1回）。大型投資・増資・上場などはプレイヤーの承認を求める */
  autoManage(f: Firm, day: number) {
    const boss = f.mgrs.find((x) => x.role === 'ceo') ?? f.mgrs.find((x) => x.role === 'coo');
    if (!boss) { f.delegated = false; return; }
    if (f.ind === 'holding' || (convLinked(f.ind) && f.segs.length === 1)) return;
    const m = metrics(f);
    const skill = boss.ability / 100;
    const pol = f.policy;
    // 人員：必要人数に合わせる（利益率重視は少なめ、急成長は多め）
    const need = needStaff(f);
    f.empTarget = Math.round(need * (pol === 'margin' ? 0.95 : pol === 'growth' || pol === 'share' ? 1.08 : 1.0));
    // 研究開発・広告の予算（売上比）
    const d = FIRM_IND[f.ind];
    const rdK = pol === 'rd' ? 1.8 : pol === 'margin' || pol === 'dividend' ? 0.6 : pol === 'growth' ? 1.2 : 1;
    const adK = pol === 'share' ? 1.8 : pol === 'growth' ? 1.3 : pol === 'margin' ? 0.6 : 1;
    const baseRev = Math.max(m.rev, 3e7);
    f.rdBudget = Math.round(baseRev * d.rd * rdK); f.adBudget = Math.round(baseRev * d.ad * adK);
    // 拠点の増設：人員が足り、黒字で、手元資金に余裕があるとき。大きな投資は承認を求める
    const s = f.segs.filter((x) => FIRM_IND[x.ind].unitCost > 0).sort((a, b) => b.op30 - a.op30)[0];
    if (s && !s.building.length) {
      const dd = FIRM_IND[s.ind];
      const cost = dd.unitCost * this.ctx().cpi;
      const reserve = pol === 'stable' || pol === 'solid' ? 3 : pol === 'growth' || pol === 'share' || pol === 'global' ? 1.2 : 2;
      const profitable = s.units === 0 || s.op30 > 0 || (pol === 'growth' && this.rnd() < skill);
      if (profitable && f.cash > cost * reserve + this.minCash(f)) {
        if (cost > assetsOf(f) * 0.15) this.requestApproval(f, { kind: 'capex', title: `${dd.name}の${dd.unit}の増設（${(cost / 1e8).toFixed(1)}億円）`, body: `${boss.name}氏の提案：直近の事業の利益は月${(s.op30 / 1e4).toFixed(0)}万円。総資産の15%を超える大型投資のため承認が必要です`, data: { seg: s.id }, from: boss.name });
        else { this.buildUnit(f, s, true); this.report(f, `${boss.name}氏が${dd.unit}を増設しました（${(cost / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円）`); }
      } else if (profitable && pol === 'growth' && f.cash < cost) {
        const t = loanTerms(f, this.ctx(), this.homeStress(), false);
        if (t.cap > cost) this.requestApproval(f, { kind: 'loan', title: `増設資金の借入（${(cost / 1e8).toFixed(1)}億円・年${t.rate.toFixed(2)}%）`, body: `${boss.name}氏の提案：拠点の増設資金を銀行から借り入れます`, data: { amount: Math.round(cost) }, from: boss.name });
      }
    }
    // 不採算事業：6か月赤字が続いた事業は撤退を提案
    const bad = f.segs.find((x) => f.segs.length > 1 && x.op30 < 0 && day - x.opened > YEAR);
    if (bad && (pol === 'margin' || this.rnd() < skill * 0.5)) this.requestApproval(f, { kind: 'restructure', title: `不採算の${FIRM_IND[bad.ind].name}${bad.cty ? '（海外）' : ''}からの撤退`, body: `直近の事業の損益は月${(bad.op30 / 1e4).toFixed(0)}万円の赤字です`, data: { seg: bad.id }, from: boss.name });
    // 借入の返済（財務健全性重視）
    if (pol === 'solid' && f.cash > this.minCash(f) * 3) { const l = f.loans.filter((x) => !x.ext && x.kind !== 'bond').sort((a, b) => b.rate - a.rate)[0]; if (l) this.repay(f, l.id, Math.min(l.bal, f.cash - this.minCash(f) * 2)); }
    // 資金不足：借入で埋める（小口は経営者の判断、大口は承認）
    if (f.cash < this.minCash(f) && f.ap === 0) {
      const t = loanTerms(f, this.ctx(), this.homeStress(), false);
      const need2 = this.minCash(f) * 2 - f.cash;
      if (t.cap >= need2) { if (need2 < assetsOf(f) * 0.1) this.borrow(f, Math.round(need2), false); else this.requestApproval(f, { kind: 'loan', title: `運転資金の借入（${(need2 / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円）`, body: `手元資金が少なくなっています（${boss.name}氏）`, data: { amount: Math.round(need2) }, from: boss.name }); }
      else if (f.listing.status === 'private') this.requestApproval(f, { kind: 'raise', title: `第三者割当増資（${(need2 / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円）`, body: '銀行の融資枠が足りないため、投資家からの出資を提案します（あなたの持株比率が下がります）', data: { amount: Math.round(need2), how: 'third' }, from: boss.name });
    }
    // 上場準備重視：条件がそろえば上場準備の開始を提案
    if (pol === 'ipo' && f.listing.status === 'private' && !f.ipo && this.stage(f) >= 2) {
      const seg: MarketSeg = ipoCriteria(this, f, 'standard').pass ? 'standard' : 'growth';
      this.requestApproval(f, { kind: 'ipo', title: `${MARKET_NAME[seg]}への上場準備の開始`, body: '上場準備には約1年半と費用がかかります', data: { seg }, from: boss.name });
    }
    // 経営の巧拙：能力が低いと無駄な経費、高いと効率化
    const eff = (skill - 0.55) * 0.02;
    if (eff < 0) { const waste = Math.max(0, m.rev) / 12 * -eff; f.cash -= waste; f.today.other += waste; }
    else f.fx.push({ k: 'cost', mult: 1 - eff, until: day + MONTH, why: '経営者による効率化' });
    this.report(f, `月次報告（${boss.name}）：売上 年${(m.rev / 1e8).toFixed(1)}億円・営業利益 年${(m.op / 1e8).toFixed(1)}億円・現金 ${(f.cash / 1e8).toFixed(2)}億円・人員 ${f.emp}人`, m.op >= 0 ? 'neu' : 'neg');
  }

  // ===================== 上場会社 =====================
  /** 重要事実の公表前（インサイダー取引の規制）：自社株の売買・自社株買い・増資の発表を制限 */
  mnpiBlocked(f: Firm): boolean {
    if (f.listing.status !== 'listed') return false;
    const day = this.day;
    if ((f.listing.mnpi ?? -1) >= day) return true;
    const c = f.listing.cid ? this.h.company(f.listing.cid) : undefined;
    // 決算発表の10日前から発表まで（ゲーム独自の簡略化した期間）
    if (c && c.earningsDay - day <= 10 && c.earningsDay >= day) return true;
    if (this.st.deals.some((d) => d.status === 'open' && d.buyer === f.id)) return true;
    return false;
  }
  private listedMonthly(f: Firm, day: number) {
    const c = f.listing.cid ? this.h.company(f.listing.cid) : undefined;
    if (!c) return;
    // ロックアップ（上場後180日）が明けたVC・ファンドは、市場で少しずつ売る
    for (const h of f.holders) {
      if ((h.kind === 'vc' || h.kind === 'fund') && day - (f.listing.day ?? 0) > 180 && h.shares > 0 && this.rnd() < 0.35) {
        const n = Math.floor(h.shares * (0.15 + this.rnd() * 0.25));
        h.shares -= n; c.pendingShock -= Math.min(0.05, n / Math.max(1, f.shares) * 0.8);
        this.note(f, `${h.name}が保有株の一部（${n.toLocaleString()}株）を市場で売却しました（ロックアップ明け）`, 'neu');
      }
    }
    f.holders = f.holders.filter((h) => h.shares > 0 || h.kind === 'player' || h.kind === 'parent');
    // アクティビストの登場：割安（純資産より株価が低い、現金が多い）なとき
    const pbr = (c.price * c.shares) / Math.max(1, equityOf(f));
    const own = ownership(f, this.playerShares(f));
    if (!f.holders.some((h) => h.kind === 'activist') && (pbr < 1 || f.cash > assetsOf(f) * 0.35) && this.rnd() < 0.08 && own.pub > f.shares * 0.2) {
      const n = Math.floor(f.shares * (0.05 + this.rnd() * 0.07));
      f.holders.push(holder(this, 'activist', this.pick(ACTIVISTS), n, 'short', n * c.price, day));
      c.pendingShock += 0.04;
      this.note(f, `アクティビストが${(n / f.shares * 100).toFixed(1)}%を取得したと大量保有報告。増配や自社株買いを求めてくる見込みです`, 'neg', 'activist');
      this.h.news({ title: `${c.name}（${c.ticker}）株をアクティビストが大量取得`, body: '株主還元の強化を求めるとみられています。', importance: 2, tone: 'neu', sectors: [c.sector], companies: [c.id], kind: 'company' });
    }
    // 機関投資家の比率（表示用：流通株のうち機関投資家・個人の内訳）
    const inst = f.holders.find((h) => h.kind === 'inst');
    const target = Math.floor(own.pub * clamp(0.3 + (f.listing.seg === 'prime' ? 0.25 : f.listing.seg === 'standard' ? 0.1 : 0) + (f.trust - 50) / 200, 0.1, 0.7));
    if (inst) inst.shares = Math.max(0, Math.round(inst.shares + (target - inst.shares) * 0.2));
    else if (target > 0) f.holders.push(holder(this, 'inst', '国内外の機関投資家', Math.round(target * 0.3), 'growth', target * 0.3 * c.price, day));
    // 敵対的買収：プレイヤーの議決権が過半数未満で、株価が割安なとき
    const vp = this.votePct(f);
    if (vp < 0.5 && pbr < 1.3 && !c.action && !this.st.offers.some((o) => o.firm === f.id) && this.rnd() < 0.04 + (this.ctx().rate < 1 ? 0.03 : 0)) {
      const price = Math.round(c.price * (1.25 + this.rnd() * 0.25));
      this.st.offers.push({ id: this.st.next++, firm: f.id, kind: 'hostile', from: this.pick([...FUNDS, ...CORPS]), price, pct: 0.51, expires: day + 25 });
      this.note(f, `敵対的買収の提案：1株${price.toLocaleString()}円でTOBを計画（あなたの議決権は${(vp * 100).toFixed(1)}%）。対抗策を検討してください`, 'neg', 'hostile');
      this.h.notify(`${f.name}に敵対的買収の提案`, 'neg');
    }
    // 株価の評価：経営者の信用（PERの倍率）
    c.peMul = clamp(0.75 + f.trust / 250 + (f.gov - 50) / 500, 0.6, 1.3);
  }
  /** 株式市場で株式分割があったら、会社の発行済株式数と株主名簿も同じ比率で分割する（保有株は市場側で分割済み） */
  followSplit(f: Firm, c?: Company) {
    c ??= f.listing.cid ? this.h.company(f.listing.cid) : undefined;
    if (!c || c.shares === f.shares || f.shares <= 0) return;
    const n = c.shares / f.shares;
    const k = Math.round(n);
    if (k >= 2 && Math.abs(n - k) < 1e-6) {
      f.shares = c.shares;
      for (const h of f.holders) h.shares *= k;
      if (f.ipo) { f.ipo.primary *= k; f.ipo.secondary *= k; }
      this.note(f, `株式分割（1株→${k}株）を行いました`, 'neu');
    }
  }
  /** 上場会社の財務を株式市場の銘柄に反映する（毎日） */
  syncListed(f: Firm) {
    const c = f.listing.cid ? this.h.company(f.listing.cid) : undefined;
    if (!c) return;
    this.followSplit(f, c);
    const m = metrics(f);
    if (m.days >= MONTH) {
      c.revenue = Math.max(1e6, m.rev);
      c.margin = clamp(m.opMargin, -1.2, 0.6);
      const g = f.prevRev && f.prevRev > 0 ? m.rev / f.prevRev - 1 : FIRM_IND[f.ind].growth + 0.05;
      c.growth = clamp(c.growth + (clamp(g, -0.3, 0.8) - c.growth) * 0.05, -0.3, 0.8);
    }
    c.shares = f.shares;
    c.cash = Math.max(0, f.cash); c.debt = debtOf(f); c.equity = equityOf(f);
    c.health = clamp(Math.round(6 - (RATING_RANK[f.rating] ?? 4) * 0.8), 1, 5);
  }

  // ===================== 他社からの提案 =====================
  makeOffer(f: Firm, ctx: Ctx) {
    if (this.st.offers.some((o) => o.firm === f.id)) return;
    const per = f.value / Math.max(1, f.shares);
    if (!(per > 0)) return;
    const invest = this.rnd() < 0.55;
    const o: Offer = invest
      ? { id: this.st.next++, firm: f.id, kind: 'invest', from: this.pick(FUNDS), price: Math.round(per * (0.9 + this.rnd() * 0.25)), pct: 0.1 + this.rnd() * 0.15, expires: this.day + 30 }
      : { id: this.st.next++, firm: f.id, kind: 'buyout', from: this.pick(CORPS), price: Math.round(per * (1.1 + this.rnd() * 0.35 + (ctx.rate < 1 ? 0.1 : 0))), pct: 1, expires: this.day + 30 };
    this.st.offers.push(o);
    this.note(f, o.kind === 'invest' ? `${o.from}から出資の提案：${(o.pct * 100).toFixed(0)}%分の新株を1株${o.price.toLocaleString()}円で引き受けたい` : `${o.from}から買収の提案：全株式を1株${o.price.toLocaleString()}円で買い取りたい（評価額の${Math.round(o.price / per * 100)}%）`, 'neu', 'offer');
  }
  answerOffer(id: number, accept: boolean, action?: 'buyback' | 'whiteknight' | 'none'): Res {
    const o = this.st.offers.find((x) => x.id === id);
    if (!o) return ng('提案が見つかりません');
    const f = this.firm(o.firm);
    this.st.offers = this.st.offers.filter((x) => x !== o);
    if (!f) return ng('会社が見つかりません');
    if (!accept) {
      if (o.kind === 'hostile') return this.defendHostile(f, o, action ?? 'none');
      this.note(f, `${o.from}の提案を断りました`, 'neu');
      return ok();
    }
    if (o.kind === 'invest') {
      const amount = Math.round(o.price * f.shares * o.pct / (1 - o.pct));
      // v31：ライバルからの出資は、その人の現金から払う（足りなければ成立しない）
      if (o.rv && !(this.h.rivalPay?.(o.rv, amount, `${f.name}への出資`) ?? false)) { this.note(f, `${o.from}は資金を用意できず、出資は成立しませんでした`, 'neg'); return ng(`${o.from}の資金が足りず、出資は成立しませんでした`); }
      const m = issueMath(o.price * f.shares, f.shares, amount);
      f.holders.push(holder(this, 'fund', o.from, m.newShares, 'short', amount, this.day));
      f.shares = m.after; f.cash += amount; f.paidIn += amount; f.today.raised += amount;
      if (f.listing.cid) { const c = this.h.company(f.listing.cid); if (c) c.shares = f.shares; }
      f.lastRound = { day: this.day, post: m.post, kind: o.rv ? 'ライバルの出資' : '投資ファンド' };
      this.note(f, `${o.from}から${(amount / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円の出資を受けました（希薄化 ${(m.dilution * 100).toFixed(1)}%）`, 'pos');
      if (o.rv) this.h.rivalDone?.(o.rv, 'invest', f, amount, o.from);
      return ok();
    }
    // 会社の売却（友好的な買収に応じる）：プレイヤーと他の株主に代金が払われ、会社はグループから外れる
    if (o.rv) {
      // v31：ライバルによる買収は、買い手が全株式の代金を払えるときだけ成立する
      const total = Math.round(o.price * f.shares);
      if (!(this.h.rivalPay?.(o.rv, total, `${f.name}の買収`) ?? false)) return ng(`${o.from}の資金が足りず、買収は成立しませんでした`);
      const r = this.sellCompany(f, o.price, o.from);
      if (!r.ok) { this.h.rivalPay?.(o.rv, -total, `${f.name}の買収の取りやめ`); return r; }
      this.h.rivalDone?.(o.rv, 'buyout', f, total, o.from);
      return r;
    }
    return this.sellCompany(f, o.price, o.from);
  }
  /** v16：出資・買収の提案の条件を交渉する（1回だけ）。成功すると価格が上がり、失敗すると相手が手を引く */
  negotiateOffer(id: number): Res<{ won: boolean }> {
    const o = this.st.offers.find((x) => x.id === id);
    if (!o || o.kind === 'hostile') return ng('交渉できる提案がありません');
    if (o.neg) return ng('この提案はすでに交渉済みです');
    const f = this.firm(o.firm);
    if (!f) return ng('会社が見つかりません');
    const m = metrics(f);
    // 業績がよく、知名度が高いほど交渉は通りやすい（最大75%）
    const p = clamp(0.4 + (m.growth > 0.1 ? 0.12 : 0) + (m.op > 0 ? 0.1 : -0.1) + (f.brand - 50) / 400, 0.15, 0.75);
    if (this.rnd() < p) {
      o.price = Math.round(o.price * 1.12); o.neg = 1; o.expires = this.day + 20;
      this.note(f, `${o.from}との交渉がまとまり、提示価格が1株${o.price.toLocaleString()}円に上がりました`, 'pos', 'offer');
      return { ok: true, data: { won: true } };
    }
    this.st.offers = this.st.offers.filter((x) => x !== o);
    this.note(f, `${o.from}は条件の引き上げに応じず、提案を取り下げました`, 'neg', 'offer');
    return { ok: true, data: { won: false } };
  }
  /** 会社をまるごと売却する（全株主に1株あたりの価格を払う） */
  sellCompany(f: Firm, price: number, buyer: string): Res {
    if (this.votePct(f) < 2 / 3 && this.vote(f, `${buyer}への会社の売却`, true, 0.3).pass === false) return ng('株主総会で売却が否決されました');
    if (f.listing.status === 'listed' && f.listing.cid) {
      this.h.tob(f.listing.cid, price, buyer, 12);
      f.state = 'sold'; f.ended = this.day;
      this.archive(f, `${buyer}に売却（TOB・1株${price.toLocaleString()}円）`);
      this.note(f, `${buyer}によるTOBに応じました。12日後に上場廃止となり、保有株は1株${price.toLocaleString()}円で現金化されます`, 'neu');
      return ok();
    }
    const ps = this.playerShares(f);
    const p = f.holders.find((h) => h.kind === 'player');
    const gross = Math.floor(ps * price);
    if (gross > 0) {
      this.h.earn(gross, 'firm', `${f.name} の売却代金（${ps.toLocaleString()}株）`);
      this.h.tax(gross - (p?.cost ?? 0));
      this.st.personal.sales += gross; this.st.personal.received += gross;
    }
    // 親会社（自社グループ）の持分：代金は親会社の現金へ。取得原価との差は売却損益
    for (const h of f.holders) if (h.kind === 'parent' && h.firm) { const pp = this.firm(h.firm); if (pp) { const a = price * h.shares; pp.cash += a; pp.today.extra += a - h.cost; pp.invest = Math.max(0, pp.invest - h.cost); } }
    f.state = 'sold'; f.ended = this.day;
    if (f.ind === 'conv' && f.origin === 'conv') this.h.conv.incorporate(null);
    this.archive(f, `${buyer}に売却（1株${price.toLocaleString()}円）`);
    this.note(f, `${buyer}に会社を売却しました。あなたの受取 ${(gross / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円（税引前）`, 'pos');
    this.h.notify(`${f.name}を売却しました（受取 ${(gross / 1e8).toFixed(2)}億円）`, 'gold');
    this.h.changed();
    return ok();
  }
  /** 敵対的買収への対応：自社株買い（株価を上げる）・ホワイトナイト（友好的な買い手を探す）・何もしない（株主の判断） */
  defendHostile(f: Firm, o: Offer, action: 'buyback' | 'whiteknight' | 'none'): Res {
    const c = f.listing.cid ? this.h.company(f.listing.cid) : undefined;
    if (!c) return ng('上場していません');
    let p = clamp(0.35 + (o.price / c.price - 1) * 1.2 - this.votePct(f) * 0.8 - (f.trust - 50) / 150, 0.05, 0.9);
    if (action === 'buyback') { const r = this.buyback(f, Math.min(this.distributable(f), f.value * 0.08)); if (r.ok) p -= 0.15; }
    if (action === 'whiteknight') {
      if (this.rnd() < 0.5) {
        const wk = this.pick(CORPS);
        const price = Math.round(o.price * 1.08);
        this.note(f, `ホワイトナイトとして${wk}が1株${price.toLocaleString()}円での友好的な買収を提案しました`, 'neu');
        this.st.offers.push({ id: this.st.next++, firm: f.id, kind: 'buyout', from: wk, price, pct: 1, expires: this.day + 20 });
        return ok();
      }
      p -= 0.05;
    }
    // v31：ライバルの敵対的TOBは、買付の代金（全株式）を払えないと撤回される
    if (o.rv) {
      const win = this.rnd() < p;
      if (win && !(this.h.rivalPay?.(o.rv, Math.round(o.price * f.shares), `${f.name}のTOB`) ?? false)) { this.note(f, `${o.from}は買付資金を確保できず、TOBを撤回しました`, 'pos'); return ok(); }
      p = win ? 1 : 0; // 成立したときは代金を払い済み
    }
    if (this.rnd() < p) {
      // 買収が成立：TOBで過半数を取られ、上場廃止まで進む（保有株は買付価格で現金化）
      if (o.rv) this.h.rivalDone?.(o.rv, 'buyout', f, Math.round(o.price * f.shares), o.from);
      f.state = 'lost'; f.ended = this.day;
      this.h.tob(c.id, o.price, o.from, 12);
      this.archive(f, `${o.from}による敵対的買収（TOB成立）`);
      this.note(f, `${o.from}の敵対的TOBが成立し、会社の支配権を失いました。保有株は1株${o.price.toLocaleString()}円で現金化されます`, 'neg');
      this.h.notify(`${f.name}が敵対的買収で他社の傘下に`, 'neg');
    } else this.note(f, `${o.from}の敵対的TOBは、応募が過半数に届かず不成立に終わりました`, 'pos');
    return ok();
  }

  // ===================== 経営悪化・倒産 =====================
  /** 債務再編：銀行が借入の一部を株式に振り替える（債務の株式化）。プレイヤーの持株比率は大きく下がる */
  restructureDebt(f: Firm): Res {
    const debt = f.loans.filter((l) => !l.ext).reduce((a, l) => a + l.bal, 0);
    if (debt < 1e7) return ng('再編できる借入がありません');
    const cut = debt * 0.4;
    const pre = Math.max(f.value * 0.5, 1e6);
    const m = issueMath(pre, f.shares, cut);
    for (const l of f.loans) if (!l.ext) { l.bal *= 0.6; l.kind = 'restructured'; l.guarantee = false; }
    f.holders.push(holder(this, 'creditor', '取引銀行（債務の株式化）', m.newShares, 'patient', cut, this.day));
    f.shares = m.after; f.paidIn += cut; f.trust = Math.max(0, f.trust - 15); f.rating = 'CCC';
    if (f.listing.cid) { const c = this.h.company(f.listing.cid); if (c) { c.shares = f.shares; c.pendingShock -= 0.2; } }
    f.stress = 0;
    this.note(f, `債務再編：借入の40%（${(cut / 1e8).toFixed(2)}億円）を銀行が株式に振り替えました。あなたの持株比率は${(this.playerShares(f) / f.shares * 100).toFixed(1)}%に下がりました`, 'neg');
    return ok();
  }
  /** スポンサー企業による再建：新株の大半を引き受けてもらう（支配権を失うことが多い） */
  sponsorRescue(f: Firm): Res {
    const need = Math.max(f.ap * 1.5 + this.minCash(f) * 3, 3000e4);
    const pre = Math.max(f.value * 0.3, 1e6);
    const m = issueMath(pre, f.shares, need);
    f.holders.push(holder(this, 'sponsor', this.pick(CORPS), m.newShares, 'control', need, this.day));
    f.holders[f.holders.length - 1].board = true;
    f.shares = m.after; f.cash += need; f.paidIn += need; f.today.raised += need;
    if (f.listing.cid) { const c = this.h.company(f.listing.cid); if (c) { c.shares = f.shares; c.pendingShock -= 0.15; } }
    f.stress = 0;
    const vp = this.votePct(f);
    this.note(f, `スポンサーが${(need / 1e8).toFixed(2)}億円を出資して再建を支援します。あなたの議決権は${(vp * 100).toFixed(1)}%に`, 'neg');
    if (vp < 0.5) { f.playerCeo = false; f.execPay = 0; f.delegated = true; if (!f.mgrs.some((x) => x.role === 'ceo')) f.mgrs.push({ id: this.st.next++, name: `${this.pick(NAMES_FAM)} ${this.pick(NAMES_GIV)}`, role: 'ceo', ability: 70, pay: 2400e4, spec: 'cost', risk: 0.3, loyalty: 70, since: this.day }); this.note(f, 'スポンサーから新しい社長が派遣されました', 'neg'); }
    return ok();
  }
  /** リストラ（人員削減。退職金がかかる） */
  layoff(f: Firm, pct: number): Res {
    // v24：割合が数値でない（NaN・Infinity）と会社の現金が NaN になっていた。範囲の外は断り、士気・信用にも丸めた値を使う
    if (!Number.isFinite(pct) || pct <= 0) return ng('削減の割合を正しく指定してください');
    pct = clamp(pct, 0.05, 0.5);
    const n = Math.floor(f.emp * pct);
    if (n < 1) return ng('削減できる人員がいません');
    f.empTarget = Math.max(0, f.emp - n);
    const sev = n * 250e4 * this.ctx().wage;
    f.cash -= sev; f.today.extra -= sev;
    f.emp -= n;
    f.morale = Math.max(0, f.morale - pct * 60); f.trust = Math.max(0, f.trust - pct * 10);
    this.meetDemand(f, 'cost');
    this.note(f, `${n}人の人員削減を行いました（退職金 ${(sev / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円）。士気が下がっています`, 'neg');
    return ok();
  }
  /** 会社の清算（自主的な解散）：資産を売却して負債を返し、残りを株主に分配する */
  liquidate(f: Firm, why = '株主総会の決議による解散'): Res {
    if (f.state !== 'active') return ng('この会社はすでに経営していません');
    // v26.2：上場したまま清算すると、市場で持っている株に残余財産が届かなかった。先に非上場化する
    if (f.listing.status === 'listed') return ng('上場している会社は清算できません。先に非上場化（上場・M&Aの画面）してください');
    if (this.votePct(f) < 2 / 3 && !this.vote(f, '会社の解散', true, 0).pass) return ng('解散の決議（3分の2以上）が否決されました');
    const rec = this.liquidationValue(f);
    this.windUp(f, rec, 'liquidated', why);
    return ok();
  }
  liquidationValue(f: Firm) {
    const subs = this.subsOf(f).reduce((a, x) => a + x.stake * Math.max(0, x.f.value) * LIQ_RATE.sub, 0);
    return Math.max(0, f.cash) + f.ar * LIQ_RATE.ar + f.inv * LIQ_RATE.inv + f.ppe * LIQ_RATE.ppe + subs;
  }
  bankrupt(f: Firm, why: string) {
    if (f.state !== 'active') return;
    const rec = this.liquidationValue(f) * 0.8;
    this.windUp(f, rec, 'bankrupt', why);
    this.h.notify(`${f.name}が倒産しました`, 'neg');
    this.h.news({ title: `${f.name}が経営破綻`, body: `${why}。負債総額${((debtOf(f) + f.ap) / 1e8).toFixed(1)}億円。`, importance: metrics(f).rev > 100e8 ? 3 : 2, tone: 'neg', sectors: [FIRM_IND[f.ind].sector], companies: f.listing.cid ? [f.listing.cid] : [], kind: 'company' });
    if (metrics(f).rev > 1000e8) this.h.wxShock({ stress: 0.01, gap: -0.01, ind: { [FIRM_IND[f.ind].wx]: -4 } });
  }
  /** 清算・倒産の処理：回収額を未払金→借入の順に払い、残りを株主に。個人保証の借入は不足分をプレイヤーが払う */
  private windUp(f: Firm, recovery: number, state: 'bankrupt' | 'liquidated', why: string) {
    let left = recovery;
    const payAp = Math.min(left, f.ap); left -= payAp;
    const loans = f.loans.filter((l) => !l.ext);
    const debt = loans.reduce((a, l) => a + l.bal, 0) + f.loans.filter((l) => l.ext).reduce((a, l) => a + l.bal, 0);
    const payDebt = Math.min(left, debt); left -= payDebt;
    const ratio = debt > 0 ? payDebt / debt : 1;
    // 個人保証：保証した借入の返されなかった分をプレイヤーが払う（現金の範囲で。足りない分は帳消しとして扱う＝ゲーム独自の簡略化）
    let guar = 0;
    for (const l of loans) if (l.guarantee) guar += l.bal * (1 - ratio);
    if (guar > 0) {
      // v24：現金に端数があると支払い額の丸めで支払いが失敗し、払っていない額が「履行済み」と記録されていた。円未満を切り捨て、支払えた額だけを記録する
      let payable = Math.floor(Math.min(guar, this.h.s.cash));
      if (payable > 0 && !this.h.pay(payable, 'firm', `${f.name} の借入の個人保証の履行`)) payable = 0;
      this.st.personal.guaranteePaid += payable;
      this.note(f, `代表者の個人保証により、あなたが${(payable / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円を返済しました${guar > payable ? `（残り${((guar - payable) / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円は返せず、債権者が損失を負いました）` : ''}`, 'neg');
    }
    // 残余財産：株主に持分に応じて分配
    if (left > 0) {
      const per = left / Math.max(1, f.shares);
      const mine = Math.floor(per * this.playerShares(f));
      if (mine > 0 && f.listing.status !== 'listed') { this.h.earn(mine, 'firm', `${f.name} の残余財産の分配`); this.st.personal.received += mine; }
      for (const h of f.holders) if (h.kind === 'parent' && h.firm) { const p = this.firm(h.firm); if (p) { p.cash += per * h.shares; p.today.extra += per * h.shares - h.cost; p.invest = Math.max(0, p.invest - h.cost); } }
    } else for (const h of f.holders) if (h.kind === 'parent' && h.firm) { const p = this.firm(h.firm); if (p) { p.today.extra -= h.cost; p.invest = Math.max(0, p.invest - h.cost); } }
    // 子会社は清算人が売却する（グループから外れる）
    for (const { f: sub } of this.subsOf(f)) { sub.holders = sub.holders.map((h) => (h.kind === 'parent' && h.firm === f.id ? { ...h, kind: 'corp' as HolderKind, firm: undefined, name: '清算人が売却した先の事業会社' } : h)); }
    if (f.listing.status === 'listed' && f.listing.cid) this.h.delist(f.listing.cid, 'bankrupt', 'none');
    if (f.ind === 'conv' && f.origin === 'conv') this.h.conv.incorporate(null);
    f.state = state; f.ended = this.day; f.cash = 0;
    this.archive(f, `${state === 'bankrupt' ? '倒産' : '清算'}：${why}`);
    this.note(f, `${state === 'bankrupt' ? '倒産しました' : '清算しました'}：${why}。回収額 ${(recovery / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円、債権者への返済率 ${(ratio * 100).toFixed(0)}%`, 'neg');
    this.h.changed();
  }
  archive(f: Firm, why: string) { this.st.archive.unshift({ id: f.id, name: f.name, ind: f.ind, day: this.day, why, peak: Math.max(f.value, ...f.years.map((y) => y.rev)) }); if (this.st.archive.length > 40) this.st.archive.length = 40; }

  // ===================== 記録・イベントの選択 =====================
  note(f: Firm, t: string, tone: 'pos' | 'neg' | 'neu' = 'neu', k?: string) { f.news.unshift({ d: this.day, t, tone, k }); if (f.news.length > 60) f.news.length = 60; }
  fxAdd(f: Firm, k: 'rev' | 'cost' | 'quality' | 'cap', mult: number, days: number, why: string, seg?: number) { f.fx.push({ k, mult, until: this.day + days, why, ...(seg !== undefined ? { seg } : {}) }); }
  /** 特別損益（現金も同額動く） */
  extra(f: Firm, amount: number, why: string) { f.cash += amount; f.today.extra += amount; if (Math.abs(amount) > 0) this.note(f, `${why}（${amount >= 0 ? '+' : ''}${(amount / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円）`, amount >= 0 ? 'pos' : 'neg'); }
  decide(f: Firm, ev: string, title: string, body: string, options: { label: string; desc: string }[], def: number, data?: Record<string, number | string>) {
    if (f.decisions.length >= 4) return this.resolveDirect(f, ev, def, data);
    const d = { id: this.st.next++, ev, title, body, options, def, expires: this.day + 10, data };
    if (f.delegated || !f.playerCeo) { f.decisions.push(d); this.resolve(f, d.id, def, true); return; }
    f.decisions.push(d);
    this.h.notify(`${f.name}：${title}（判断が必要です）`, 'neu');
  }
  private resolveDirect(f: Firm, ev: string, choice: number, data?: Record<string, number | string>) { FIRM_EVENTS.find((e) => e.id === ev)?.resolve?.({ sim: this, f, ctx: this.ctx(), day: this.day, stage: this.stage(f), d: FIRM_IND[f.ind], m: metrics(f) }, choice, data ?? {}); }
  resolve(f: Firm, id: number, choice: number, auto = false) {
    const d = f.decisions.find((x) => x.id === id);
    if (!d) return;
    f.decisions = f.decisions.filter((x) => x !== d);
    this.resolveDirect(f, d.ev, choice, d.data);
    if (auto) this.report(f, `「${d.title}」→ ${d.options[choice]?.label ?? ''}（${f.delegated || !f.playerCeo ? '経営陣が判断' : '期限切れで既定の対応'}）`);
  }

  // ===================== 評価額（プレイヤーの資産） =====================
  /** 総資産に含める額：プレイヤーが直接持つ非上場株の評価額（上場株は株式市場の保有株として別に数える） */
  assets(): number {
    let v = 0;
    for (const f of this.active()) {
      if (f.listing.status === 'listed') continue;
      const ps = this.playerShares(f);
      if (ps > 0) v += Math.max(0, f.value) * ps / Math.max(1, f.shares);
    }
    return v;
  }
  liabilities(): number { return 0; }
  calendar(from: number, to: number): CalEvent[] {
    const out: CalEvent[] = [];
    for (const f of this.active()) {
      if (f.agm >= from && f.agm <= to) out.push({ day: f.agm, kind: 'other', title: `${f.name} 定時株主総会`, importance: 1 } as unknown as CalEvent);
      if (f.ipo && f.ipo.stepEnd >= from && f.ipo.stepEnd <= to) out.push({ day: f.ipo.stepEnd, kind: 'other', title: `${f.name} 上場準備：${IPO_STEPS[f.ipo.step]?.name}の完了予定`, importance: 2 } as unknown as CalEvent);
    }
    return out;
  }

  // ===================== M&A（ma.ts） =====================
  targets(f: Firm) { return maTargets(this, f); }
}

export const ROLE_NAME: Record<Manager['role'], string> = { ceo: '社長（CEO）', coo: '最高執行責任者（COO）', cfo: '最高財務責任者（CFO）', cto: '最高技術責任者（CTO）', cmo: '最高マーケティング責任者（CMO）' };
export const SPEC_NAME: Record<Manager['spec'], string> = { growth: '事業拡大', cost: 'コスト管理', finance: '財務・資金調達', tech: '技術・開発', sales: '営業・販売', global: '海外事業', governance: '内部管理・法令遵守' };
export const MARKET_NAME: Record<MarketSeg, string> = { growth: 'グロース市場', standard: 'スタンダード市場', prime: 'プライム市場' };
export const RAISE_NAME = { angel: 'エンジェル投資家からの出資', vc: 'ベンチャーキャピタルからの出資', third: '第三者割当増資', player: 'あなたの追加出資', public: '公募増資' } as const;
export const RATING_RANK: Record<string, number> = { AAA: 0, AA: 1, A: 2, BBB: 3, BB: 4, B: 5, CCC: 6, D: 7 };

export function holder(sim: FirmSim, kind: HolderKind, name: string, shares: number, style: HolderStyle, cost: number, day: number): Holder {
  return { id: sim.st.next++, kind, name, shares, style, cost, since: day, mood: 60 };
}
export function newSeg(sim: FirmSim, ind: FirmIndId, cty: import('../wx/types').CountryId | undefined, day: number): Segment {
  return { id: sim.st.next++, ind, ...(cty ? { cty } : {}), units: 0, building: [], age: 0, base: FIRM_IND[ind].base ? 0.3 : 1, opened: day, rev30: 0, op30: 0 };
}
export function blankFirm(id: string, name: string, ind: FirmIndId, desc: string, hq: string, day: number, policy: PolicyId, origin: Firm['origin']): Firm {
  return {
    id, name, ind, desc, hq, founded: day, origin, policy, delegated: false,
    cash: 0, ar: 0, inv: 0, ppe: 0, ppeGross: 0, intang: 0, invest: 0, ap: 0, loans: [], paidIn: 0, retained: 0, treasury: 0, shares: 1, holders: [],
    segs: [], emp: 0, empTarget: 0, quality: 50, brand: 5, morale: 60, gov: 20, comp: 70, trust: 50, rdBudget: 0, adBudget: 0, rdStock: 0, patents: 0, mgrs: [],
    playerCeo: true, execPay: 0, today: emptyPeriod(day), months: [], years: [], fx: [], news: [], decisions: [], approvals: [], demands: [],
    listing: { status: 'private' }, rating: 'BB', value: 0, stress: 0, state: 'active', agm: day + YEAR, votes: [],
  };
}

// 上で使う関数（循環 import を避けるため最後に）
import { operateDay } from './model';
export { HQ_CITIES, POLICIES, FIRM_INDS, controlOf, balance, metrics, addP };

/** 海外進出の準備費用：基準（業種の拠点費用の1割＋5,000万円）×進出方法×規制の厳しさ */
export function abroadSetup(d: { license?: { cost: number }; unitCost: number }, cty?: string, mode?: EntryMode, cond?: CountryCond | null): number {
  const base = (d.license?.cost ?? 0) + d.unitCost * 0.1;
  if (!cty) return Math.round(base);
  const m = mode ? ENTRY_MAP[mode].setup : 1;
  const reg = cond ? 1 + cond.regulation / 150 : 1;
  return Math.round(base + 5000e4 * m * reg + (mode === 'acq' ? d.unitCost * 2 : 0));
}
