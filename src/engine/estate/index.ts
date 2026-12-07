// 不動産投資システム（架空都市「蒼都市」の12地域・12物件タイプ）
//
// 時間：1か月＝20日、1年＝240日。家賃は日割りで積み上げて月末（isMonthEnd）にまとめて受け取り、
// 管理費・修繕積立・固定資産税・ローン返済も月末に支払う。評価額は毎日少しずつ適正価格へ近づく（株より緩やか）。
// 金額は円の整数（Math.round）。double は 2^53≈9e15 までの整数を誤差なく表せ、本システムの最大額（〜1e13）より十分大きいので BigInt は不要。
import type { CalEvent } from '../calendar';
import { isMonthEnd } from '../calendar';
import type { ExtHost, Extension } from '../ext';
import { SeededRng, gauss, type Rng } from '../rng';
import type { GameState } from '../types';
import { setConvEstateHooks } from '../conv/sim';
import type { Store } from '../conv/types';
import {
  BANK_MAP, CONV_AREA_REGION, NAME_PARTS, REGIONS, REGION_MAP, RENO_MAP, TYPES, TYPE_MAP,
  type BankId, type DemandSrc, type RegionId, type RenoId, type TypeId,
} from './data';
import {
  MAX_OWNED, MONTH, PROPERTY_TAX, SHORT_TERM_DAYS, TAX_LONG, TAX_SHORT, YEAR, ageYears, annuity, capRate, capTarget, clamp, condRent,
  convMax, convUsed, demandOf, fairValue, flowRates, hasReno, hotelOcc, instantRate, loanDebt, loanRate, maxYears, metrics, minDown,
  overageMult, purchaseCosts, regionState, rentable, renoSum, sellBroker, stableOcc, unitMarketRent, unitRent, working, CYCLE_LAND,
} from './calc';
import type { EstateState, Loan, MonthPL, Prop, RegionState, SaleRec } from './types';

export type { EstateState, Prop, Loan, RegionState, SaleRec, MonthPL } from './types';
export * from './data';
export * from './calc';

const SRCS: DemandSrc[] = ['res', 'office', 'retail', 'tourism', 'logi', 'it'];
const emptyMonth = (m: number): MonthPL => ({ m, rent: 0, mgmt: 0, repair: 0, tax: 0, other: 0, ad: 0, extra: 0, interest: 0, principal: 0, capex: 0, occ: 0, value: 0, debt: 0 });

function newRegion(id: RegionId): RegionState {
  const d = REGION_MAP[id];
  return {
    id, pop: d.pop, pop0: d.pop, popGrowth: d.popGrowth, land: d.land, safety: d.safety, transit: d.transit, redev: d.redev, growthAdj: 0,
    supply: d.supply, dm: { res: 1, office: 1, retail: 1, tourism: 1, logi: 1, it: 1 }, tmp: [], shock: 0, hist: [],
  };
}

export const newEstateState = (): EstateState => ({
  v: 2, lastDay: -1, nextId: 1, cpi: 1, capAdj: 0, boost: {},
  regions: REGIONS.map((r) => newRegion(r.id)), market: [], owned: [], loans: [], score: 700, scoreHist: [],
  months: [], cur: emptyMonth(0), sales: [], events: [], nextEvent: -1, lastNews: 0, shortfall: 0, unpaid: 0,
  stats: { rent: 0, opex: 0, interest: 0, realized: 0, bought: 0, sold: 0, auctions: 0, renewals: 0 },
});

/** 旧セーブ（estate なし・仮実装の {v:1}）からの移行。既存の値は消さない */
function migrate(st: any): EstateState {
  const base = newEstateState();
  for (const k of Object.keys(base) as (keyof EstateState)[]) if (st[k] === undefined) st[k] = (base as any)[k];
  for (const r of REGIONS) if (!st.regions.find((x: RegionState) => x.id === r.id)) st.regions.push(newRegion(r.id));
  st.v = 2;
  return st as EstateState;
}

const binom = (r: Rng, n: number, p: number) => {
  if (n <= 0 || p <= 0) return 0;
  if (p >= 1) return n;
  if (n <= 40) { let k = 0; for (let i = 0; i < n; i++) if (r.next() < p) k++; return k; }
  return clamp(Math.round(n * p + gauss(r) * Math.sqrt(n * p * (1 - p))), 0, n);
};
const roundPrice = (v: number) => (v >= 1e8 ? Math.round(v / 1e6) * 1e6 : Math.round(v / 1e5) * 1e5);
const pickW = <T,>(r: Rng, items: { v: T; w: number }[]) => {
  const tot = items.reduce((a, x) => a + x.w, 0);
  let x = r.next() * tot;
  for (const it of items) { x -= it.w; if (x < 0) return it.v; }
  return items[items.length - 1].v;
};

export interface LoanOpts { bank: BankId; kind: 'fixed' | 'variable'; years: number; down: number }
export interface LoanQuote {
  bank: BankId; kind: 'fixed' | 'variable'; years: number; rate: number; amount: number; down: number; downAmt: number;
  months: number; payment: number; totalInterest: number; minDown: number; maxYears: number; collateral: number; ltv: number;
  dsr: number; maxDsr: number; approved: boolean; reasons: string[];
}
export interface Result { ok: boolean; error?: string }

// ===== 地域イベント =====
interface EvDef { kind: string; w: number; regions?: RegionId[]; tone: 'pos' | 'neg'; title: (n: string) => string; body: string; apply: (rs: RegionState, sim: EstateSim, day: number) => void }
const EVENTS: EvDef[] = [
  { kind: 'redev', w: 3, regions: ['redev', 'center', 'subcenter', 'industrial', 'regional', 'sez'], tone: 'pos', title: (n) => `${n}で大規模再開発計画が決定`, body: '駅前の再整備と複合施設の建設が決まり、周辺の地価と賃貸需要の上昇が見込まれます。',
    apply: (rs) => { rs.redev = Math.min(100, rs.redev + 20); rs.dm.res *= 1.04; rs.dm.retail *= 1.06; rs.dm.office *= 1.05; rs.shock += 0.07; rs.popGrowth += 0.3; rs.growthAdj += 0.3; } },
  { kind: 'station', w: 2, tone: 'pos', title: (n) => `${n}に新駅が開業`, body: '都心への所要時間が短縮され、住宅・商業の需要が高まっています。',
    apply: (rs) => { rs.transit = Math.min(100, rs.transit + 8); rs.dm.res *= 1.05; rs.dm.retail *= 1.04; rs.shock += 0.05; } },
  { kind: 'tourism', w: 2, regions: ['tourist', 'center', 'subcenter', 'upscale'], tone: 'pos', title: (n) => `${n}に観光ブーム、ホテルの予約が殺到`, body: '海外からの旅行者が急増し、ホテルの稼働率と商業施設の売上が伸びています（約60日間）。',
    apply: (rs, _s, day) => { rs.tmp.push({ src: 'tourism', mult: 1.4, until: day + 60 }); rs.tmp.push({ src: 'retail', mult: 1.08, until: day + 60 }); rs.shock += 0.015; } },
  { kind: 'depop', w: 2, regions: ['regional', 'industrial', 'suburb', 'tourist', 'student'], tone: 'neg', title: (n) => `${n}で人口減少が加速`, body: '転出超過が続き、住宅の空室率が上昇しています。',
    apply: (rs) => { rs.popGrowth -= 0.5; rs.dm.res *= 0.94; rs.shock -= 0.04; } },
  { kind: 'factory', w: 1.5, regions: ['industrial', 'regional', 'suburb'], tone: 'neg', title: (n) => `${n}の大型工場が撤退を発表`, body: '雇用の減少で住宅・物流の需要が落ち込む見通しです。',
    apply: (rs) => { rs.dm.logi *= 0.88; rs.dm.res *= 0.95; rs.pop = Math.round(rs.pop * 0.98); rs.shock -= 0.05; rs.growthAdj -= 0.3; } },
  { kind: 'dc', w: 1.5, regions: ['sez', 'industrial', 'suburb', 'regional'], tone: 'pos', title: (n) => `${n}にデータセンター誘致が決定`, body: 'AI・クラウド需要を背景に大型データセンターの集積が進みます。',
    apply: (rs) => { rs.dm.it *= 1.3; rs.shock += 0.03; rs.growthAdj += 0.3; } },
  { kind: 'hq', w: 1.5, regions: ['office', 'center', 'sez', 'redev', 'subcenter'], tone: 'pos', title: (n) => `大手企業が${n}へ本社移転`, body: 'オフィス需要が高まり、周辺の飲食・商業にも波及しています。',
    apply: (rs) => { rs.dm.office *= 1.1; rs.dm.retail *= 1.03; rs.shock += 0.03; } },
  { kind: 'univ', w: 1, regions: ['student'], tone: 'neg', title: (n) => `${n}の大学キャンパスが郊外へ移転`, body: '学生向け単身住宅の需要が減少する見込みです。',
    apply: (rs) => { rs.dm.res *= 0.9; rs.pop = Math.round(rs.pop * 0.985); rs.shock -= 0.03; } },
  { kind: 'crime', w: 1, tone: 'neg', title: (n) => `${n}で治安悪化が問題に`, body: '犯罪件数の増加が報じられ、ファミリー層の転入が鈍っています。',
    apply: (rs) => { rs.safety = Math.max(20, rs.safety - 8); rs.shock -= 0.02; } },
  { kind: 'supply', w: 1.5, tone: 'neg', title: (n) => `${n}で新築マンションの供給ラッシュ`, body: '大量供給で賃貸物件の競争が激化し、空室が埋まりにくくなっています。',
    apply: (rs) => { rs.supply *= 1.12; rs.shock -= 0.01; } },
  { kind: 'disaster', w: 1, regions: ['tourist', 'industrial', 'suburb', 'regional', 'sez'], tone: 'neg', title: (n) => `大型台風で${n}に浸水被害`, body: '一部の建物が被害を受けました。耐震補強・外装修繕済みの建物は被害が軽微です。',
    apply: (rs, sim) => {
      rs.shock -= 0.03;
      for (const p of [...sim.st.owned, ...sim.st.market]) if (p.region === rs.id) {
        const prot = (hasReno(p, 'quake') ? 0.5 : 1) * (hasReno(p, 'exterior') ? 0.7 : 1);
        p.cond = Math.max(5, p.cond - (5 + sim.rng.next() * 10) * prot);
      }
    } },
  { kind: 'logi', w: 1.5, regions: ['industrial', 'suburb', 'sez'], tone: 'pos', title: (n) => `EC拡大で${n}の物流施設が逼迫`, body: '物流倉庫の賃料が上昇しています。',
    apply: (rs) => { rs.dm.logi *= 1.15; rs.shock += 0.015; } },
  { kind: 'park', w: 1, regions: ['residential', 'suburb', 'upscale', 'redev'], tone: 'pos', title: (n) => `${n}に大型公園と子育て支援施設が完成`, body: 'ファミリー層の転入が増えています。',
    apply: (rs) => { rs.dm.res *= 1.04; rs.popGrowth += 0.2; rs.shock += 0.02; } },
];

export class EstateSim implements Extension {
  h: ExtHost;
  constructor(h: ExtHost) {
    this.h = h;
    const s = h.s as GameState;
    s.estate = s.estate ? migrate(s.estate) : newEstateState();
    const st = s.estate;
    if (st.lastDay < 0) st.lastDay = h.day;
    if (st.nextEvent < 0) st.nextEvent = h.day + 25 + Math.floor(this.rng.next() * 30);
    if (!st.lastNews) st.lastNews = h.s.news[0]?.id ?? 0;
    if (st.cur.m === 0 && h.day >= MONTH) st.cur = emptyMonth(Math.floor(h.day / MONTH));
    if (st.market.length < 20) this.fillMarket(h.day, true);
    if (!st.regions[0].hist.length) for (const r of st.regions) r.hist.push({ d: h.day, land: r.land, vac: this.vacancy(r.id) });
    this.syncRng();
  }
  get st(): EstateState { return (this.h.s as GameState).estate!; }
  /**
   * 不動産市場専用のシード付き乱数（状態は estate.rngState に保存）。
   * 本体の h.rng と系列を分けることで、不動産の有無や操作で株価・コンビニの乱数系列が変わらないようにしている。
   */
  private _rng: SeededRng | null = null;
  get rng(): SeededRng {
    const st = this.st;
    if (!this._rng || this._rngOwner !== st) {
      st.rngState ??= new SeededRng(((this.h.s.seed ?? 1) ^ 0x5eed1e57) >>> 0).s;
      this._rng = new SeededRng(st.rngState);
      this._rngOwner = st;
    }
    return this._rng;
  }
  private _rngOwner: EstateState | null = null;
  private syncRng() { if (this._rng) this.st.rngState = this._rng.s; }
  get s(): GameState { return this.h.s as GameState; }
  get day() { return this.h.day; }

  // ===== 参照 =====
  prop(id: number) { return this.st.owned.find((p) => p.id === id) ?? this.st.market.find((p) => p.id === id); }
  loanOf(p: Prop) { return p.owned?.loanId ? this.st.loans.find((l) => l.id === p.owned!.loanId) : undefined; }
  region(id: RegionId) { return regionState(this.st, id); }
  demand(p: Prop) { return demandOf(this.st, this.s, p, this.day); }
  vacancy(rid: RegionId) {
    // 地域の空室率（住宅の標準物件）
    const d = this.regionDemand(rid, 'res');
    const rs = this.region(rid);
    const fill = (1 / 45) * Math.pow(d / rs.supply, 3);
    const out = (0.25 / YEAR) / Math.sqrt(d);
    return clamp(1 - fill / (fill + out) + 0.03, 0, 0.6);
  }
  regionDemand(rid: RegionId, src: DemandSrc) {
    const dummy = { region: rid, type: TYPES.find((t) => t.src === src)!.id } as Prop;
    return demandOf(this.st, this.s, dummy, this.day);
  }
  metrics(p: Prop, price = p.owned ? p.owned.buyPrice : p.ask) { return metrics(this.st, this.s, p, this.day, price); }
  unitRent(p: Prop, level = p.rentLevel) { return Math.round(unitMarketRent(this.st, this.s, p, this.day) * level / 100) * 100; }
  marketUnitRent(p: Prop) { return Math.round(unitMarketRent(this.st, this.s, p, this.day)); }
  stableOcc(p: Prop, level = p.rentLevel) { return stableOcc(this.st, this.s, p, this.day, level); }
  fair(p: Prop) { return fairValue(this.st, this.s, p, this.day); }
  capRate(p: Prop) { return capRate(this.st, p, this.day); }
  working(p: Prop) { return working(p, this.day); }
  rentable(p: Prop) { return rentable(this.s, p, this.day); }
  /** 取得費（購入価格＋諸費用＋リフォーム） */
  costBasis(p: Prop) { return p.owned ? p.owned.buyPrice + p.owned.buyCosts + p.owned.capex : 0; }
  /** 含み損益（評価額−購入価格−リフォーム費） */
  unrealized(p: Prop) { return p.owned ? p.value - p.owned.buyPrice - p.owned.capex : 0; }

  // ===== 総資産 =====
  assets() { return this.st.owned.reduce((a, p) => a + p.value, 0); }
  loanBalance() { return this.st.loans.reduce((a, l) => a + loanDebt(l), 0); }
  liabilities() { return this.loanBalance() + this.st.shortfall + this.st.unpaid; }

  /** ダッシュボード用の要約 */
  summary() {
    const st = this.st;
    let rent = 0, exp = 0, unr = 0, units = 0, occ = 0;
    for (const p of st.owned) {
      const m = this.metrics(p);
      rent += m.expAnnual / 12;
      exp += m.opex / 12;
      unr += this.unrealized(p);
      units += p.units; occ += p.occ;
    }
    const value = this.assets();
    const loanBalance = this.loanBalance();
    const loanMonthly = st.loans.reduce((a, l) => a + l.payment, 0);
    const last = st.months[st.months.length - 1];
    return {
      count: st.owned.length, value, loanBalance, liabilities: this.liabilities(), equity: value - this.liabilities(),
      rentMonthly: Math.round(rent), expenseMonthly: Math.round(exp), loanMonthly, cashflowMonthly: Math.round(rent - exp - loanMonthly),
      unrealized: Math.round(unr), occupancy: units ? occ / units : 0, creditScore: st.score, listed: st.owned.filter((p) => p.owned?.sale).length,
      lastMonth: last ? { rent: last.rent, expense: last.mgmt + last.repair + last.tax + last.other + last.ad + last.extra, loan: last.interest + last.principal } : null,
      realized: st.stats.realized, totalRent: st.stats.rent,
    };
  }

  // ===== 時間進行 =====
  stepTick() {}
  stepDay(day: number) {
    const st = this.st;
    if (day <= st.lastDay) return;
    // 倍速・復帰時も1日ずつ処理（取りこぼし防止・最大10年分）
    const from = Math.max(st.lastDay + 1, day - YEAR * 10);
    for (let d = from; d <= day; d++) { this.oneDay(d); st.lastDay = d; }
    this.syncRng();
    this.h.changed();
  }

  private oneDay(day: number) {
    const st = this.st, s = this.s, e = s.economy, r = this.rng;
    st.cpi *= 1 + Math.max(-1, e.inflation) / 100 / YEAR * 0.6;
    st.capAdj += (capTarget(e) - st.capAdj) * 0.02;
    for (const k of SRCS) if (st.boost[k] !== undefined) { st.boost[k]! += (1 - st.boost[k]!) * 0.01; if (Math.abs(st.boost[k]! - 1) < 0.002) delete st.boost[k]; }
    this.readNews();
    this.stepRegions(day);
    if (day >= st.nextEvent) { this.regionEvent(day); st.nextEvent = day + 30 + Math.floor(r.next() * 35); }
    for (const p of [...st.owned]) this.stepOwned(p, day);
    this.stepMarket(day);
    if (isMonthEnd(day)) this.settleMonth(day);
  }

  /** 既存の経済ニュースへの反応 */
  private readNews() {
    const st = this.st;
    const fresh = this.s.news.filter((n) => n.id > st.lastNews);
    if (!fresh.length) return;
    st.lastNews = Math.max(...fresh.map((n) => n.id));
    const bump = (k: DemandSrc, m: number) => { st.boost[k] = clamp((st.boost[k] ?? 1) * m, 0.8, 1.3); };
    for (const n of fresh) {
      if (n.title.startsWith('【不動産】')) continue;
      const t = n.title;
      if (t.includes('利下げ')) { bump('res', 1.04); bump('office', 1.02); if (this.st.owned.length) this.h.notify('利下げで不動産需要が高まっています', 'pos'); }
      if (t.includes('利上げ') && this.st.loans.some((l) => l.kind === 'variable')) this.h.notify('利上げ：変動金利ローンの返済額は次の返済日から増えます', 'neg');
      if (t.includes('AI需要') || t.includes('データセンター')) bump('it', 1.12);
      if (t.includes('物流') || t.includes('EC')) bump('logi', 1.08);
      if (t.includes('観光') || t.includes('インバウンド')) bump('tourism', 1.1);
      if (t.includes('人口減少')) bump('res', 0.97);
    }
  }

  private stepRegions(day: number) {
    const e = this.s.economy, r = this.rng;
    for (const rs of this.st.regions) {
      const def = REGION_MAP[rs.id];
      rs.pop = Math.max(1000, Math.round(rs.pop * (1 + rs.popGrowth / 100 / YEAR)));
      rs.popGrowth += (def.popGrowth - rs.popGrowth) * 0.0015;
      rs.growthAdj *= 0.998;
      rs.supply += (def.supply - rs.supply) * 0.002;
      rs.redev += (def.redev - rs.redev) * 0.0008;
      rs.transit += (def.transit - rs.transit) * 0.0003;
      rs.safety += (def.safety - rs.safety) * 0.002;
      for (const k of SRCS) rs.dm[k] += (1 - rs.dm[k]) * 0.0008;
      rs.tmp = rs.tmp.filter((t) => t.until >= day);
      const growth = def.growth + rs.growthAdj + (e.gdp - 2) * 0.5;
      const trend = (growth * 0.5 + rs.popGrowth * 1.5 + Math.max(-1, e.inflation) * 0.3 - (e.rate - 2) * 1.0 + (rs.redev - 30) * 0.02) / 100
        + CYCLE_LAND[e.state] * (0.5 + def.land / 200);
      const absorb = rs.shock * 0.05;
      rs.shock -= absorb;
      rs.land = clamp(rs.land * Math.exp(trend / YEAR + absorb + gauss(r) * 0.0015), 10, 2000);
    }
  }

  private regionEvent(day: number) {
    const r = this.rng;
    const ev = pickW(r, EVENTS.map((x) => ({ v: x, w: x.w })));
    const cands = ev.regions ?? REGIONS.map((x) => x.id);
    const rid = cands[Math.floor(r.next() * cands.length)];
    const rs = this.region(rid);
    ev.apply(rs, this, day);
    const name = REGION_MAP[rid].name;
    const title = ev.title(name);
    const mine = this.st.owned.filter((p) => p.region === rid).length;
    this.st.events.unshift({ day, region: rid, kind: ev.kind, title, tone: ev.tone });
    if (this.st.events.length > 60) this.st.events.length = 60;
    this.h.news({ title: `【不動産】${title}`, body: ev.body + (mine ? `（保有物件 ${mine}件が対象地域にあります）` : ''), importance: mine ? 3 : 2, tone: ev.tone, sectors: ['realestate'], companies: [], kind: 'macro' });
    if (mine) this.h.notify(`保有物件のある${name}：${title}`, ev.tone);
  }

  private stepValue(p: Prop, day: number) {
    const f = fairValue(this.st, this.s, p, day);
    const v = p.value + (f - p.value) * 0.06 + p.value * gauss(this.rng) * 0.0012;
    p.value = Math.max(1, Math.round(v));
  }

  private stepOwned(p: Prop, day: number) {
    const st = this.st, s = this.s, r = this.rng, t = TYPE_MAP[p.type], o = p.owned!;
    // 劣化
    const w = working(p, day);
    if (!w) p.cond = Math.max(0, p.cond - t.decay / YEAR * (0.7 + r.next() * 0.6));
    // 工事の完了
    for (const rn of p.renos) if (rn.until === day) {
      const def = RENO_MAP[rn.id];
      p.cond = Math.min(100, p.cond + def.cond);
      this.h.notify(`${p.name}の${def.name}が完了しました`, 'pos');
    }
    // 入退去
    const cap = rentable(s, p, day);
    if (p.occ > cap) { o.cur.out += p.occ - cap; p.occ = cap; }
    const adMult = p.ad && p.ad.until >= day ? p.ad.mult : 1;
    if (p.type === 'hotel') {
      const occ = clamp(hotelOcc(st, s, p, day) * (1 + (adMult - 1) * 0.15) + gauss(r) * 0.03, 0, 1);
      p.occ = Math.min(cap, Math.round(p.units * occ));
    } else {
      const fr = flowRates(st, s, p, day, p.rentLevel, adMult);
      const outs = binom(r, p.occ, fr.out);
      const ins = binom(r, cap - p.occ, fr.fill);
      p.occ = clamp(p.occ - outs + ins, 0, cap);
      o.cur.out += outs; o.cur.in += ins;
      // 契約更新（住宅は2年ごと。更新料＝家賃0.5か月）
      if (t.src === 'res') {
        const ren = binom(r, p.occ, 1 / (YEAR * 2));
        if (ren) { o.cur.renew += ren; st.stats.renewals += ren; o.acc += ren * unitRent(st, s, p, day) * 0.5; }
      }
    }
    // 家賃の日割り計上
    o.acc += p.occ * unitRent(st, s, p, day) * overageMult(s.economy, p) / MONTH;
    this.stepValue(p, day);
    // 売り出し中：買い手が見つかるか
    if (o.sale) {
      const ratio = o.sale.ask / Math.max(1, p.value);
      const prob = clamp((1 / t.sellDays) * Math.exp(-12 * (ratio - 0.98)) * (1 + this.s.economy.sentiment * 0.3), 0, 0.5);
      if (r.next() < prob) this.closeSale(p, o.sale.ask, 'listing');
    }
  }

  private stepMarket(day: number) {
    const st = this.st, r = this.rng;
    for (const p of st.market) {
      this.stepValue(p, day);
      p.cond = Math.max(0, p.cond - TYPE_MAP[p.type].decay / YEAR);
      if (day - p.listedDay === 30) p.ask = roundPrice(p.ask * 0.97); // 値下げ
    }
    // 他の投資家に買われる・掲載終了
    st.market = st.market.filter((p) => {
      if (p.expires <= day) return false;
      const cheap = p.ask / p.value;
      return r.next() > (1 / (TYPE_MAP[p.type].sellDays * 1.5)) * Math.exp(-6 * (cheap - 1));
    });
    this.fillMarket(day, false);
  }

  /** 売り物件を補充（常時20〜40件） */
  fillMarket(day: number, init: boolean) {
    const st = this.st, e = this.s.economy, r = this.rng;
    const target = clamp(30 + (({ bubble: -6, boom: -3, crisis: 8, bust: 6, recession: 4 } as Record<string, number>)[e.state] ?? 0), 20, 40);
    let add = init ? target - st.market.length : Math.min(3, Math.max(0, target - st.market.length) + (r.next() < 0.3 ? 1 : 0));
    if (st.market.length + add > 40) add = 40 - st.market.length;
    if (st.market.length + add < 20) add = 20 - st.market.length;
    for (let i = 0; i < add; i++) {
      const cheap = st.market.filter((p) => p.ask <= 12_000_000).length;
      const type = cheap < 5 ? (r.next() < 0.6 ? 'oneroom' : 'mansion') : undefined;
      st.market.push(this.genProp(day, type));
    }
  }

  /** 物件を生成（市場の売り物件） */
  genProp(day: number, typeId?: TypeId, regionId?: RegionId): Prop {
    const st = this.st, s = this.s, r = this.rng;
    const type = typeId ?? pickW(r, TYPES.map((t) => ({ v: t.id, w: t.weight })));
    const t = TYPE_MAP[type];
    const region = regionId ?? pickW(r, REGIONS.map((x) => ({ v: x.id, w: (x.typeW[type] ?? (t.src === 'res' ? 1 : 0.4)) * Math.pow(x.demand[t.src], 2) })));
    const def = REGION_MAP[region];
    const rs = this.region(region);
    const maxAge = type === 'dc' ? 15 : type === 'tower' ? 30 : type === 'luxury' ? 25 : 40;
    const age = Math.floor(Math.pow(r.next(), 1.3) * maxAge * 10) / 10;
    const units = t.units[0] + Math.floor(r.next() * (t.units[1] - t.units[0] + 1));
    const avgUnits = (t.units[0] + t.units[1]) / 2;
    const sizeF = t.units[0] === t.units[1] ? clamp(Math.exp(gauss(r) * 0.2), 0.7, 1.6) : units / avgUnits;
    const area = Math.round(units * t.unitArea * (t.units[0] === t.units[1] ? sizeF : clamp(Math.exp(gauss(r) * 0.1), 0.8, 1.25)) * 10) / 10;
    const ageF = 1 - 0.4 * Math.min(1, age / t.life);
    const mkt = 0.045 / (0.045 + st.capAdj);
    const v0 = roundPrice(t.basePrice * Math.pow(rs.land / 100, 0.6) * sizeF * ageF * Math.exp(gauss(r) * 0.1) * mkt);
    const cond = Math.round(clamp(100 - age * t.decay * (0.6 + r.next() * 0.6) + r.next() * 8, 20, 100) * 10) / 10;
    const gy = t.grossYield * (1 + def.yieldRel) * (1 + 0.004 * age) * Math.exp(gauss(r) * 0.07);
    const id = st.nextId++;
    const place = def.places[Math.floor(r.next() * def.places.length)];
    const parts = NAME_PARTS[type];
    const pre = parts.pre[Math.floor(r.next() * parts.pre.length)];
    const suf = parts.suf[Math.floor(r.next() * parts.suf.length)];
    let name = pre + suf.replace('{p}', place);
    if ([...st.market, ...st.owned].some((x) => x.name === name)) name += `${['II', 'III', '東', '西', '南', '北'][id % 6]}`;
    const p: Prop = {
      id, name, region, type, seed: Math.floor(r.next() * 1e9), units, area, built: Math.round(day - age * YEAR), age0: age,
      value: v0, value0: v0, land0: rs.land, cond0: cond, capPrem: 0, rentBase: 0, dem0: 1, cpi0: st.cpi,
      occ: 0, cond, rentLevel: [0.95, 1, 1, 1.05][Math.floor(r.next() * 4)], renos: [], hist: [], ask: v0, listedDay: day, expires: day + 20 + Math.floor(r.next() * 50),
    };
    p.dem0 = demandOf(st, s, p, day);
    p.rentBase = v0 * gy / (12 * units * condRent(cond));
    // 適正価格＝v0 になるよう物件固有の還元利回りを逆算
    p.capPrem = 0;
    const occ = stableOcc(st, s, p, day, 1);
    const gp = units * unitMarketRent(st, s, p, day) * 12;
    const opx = (() => { const a = Math.max(gp * occ * overageMult(s.economy, p) * t.mgmt, type === 'hotel' ? 0 : units * 2000 * 12); return a + gp * t.other * (type === 'dc' ? s.economy.oil / 100 : 1); })();
    const ageRep = 1 + Math.max(0, age - 15) / 30;
    p.capPrem = Math.max(0.005, (gp * occ * overageMult(s.economy, p) - opx) / v0 - t.repair * ageRep - PROPERTY_TAX - st.capAdj * (0.6 + 0.4 * t.sens));
    p.value = Math.round(fairValue(st, s, p, day));
    p.occ = type === 'hotel' ? Math.round(units * hotelOcc(st, s, p, day)) : binom(r, units, stableOcc(st, s, p, day));
    const bargain = r.next() < 0.15;
    p.ask = roundPrice(p.value * (bargain ? 0.86 + r.next() * 0.08 : 0.95 + r.next() * 0.2));
    // 過去1年の価格推移（月1点）
    const m0 = Math.floor(day / MONTH);
    let v = p.value;
    const g = 0.012 + (def.growth + def.popGrowth) * 0.005;
    const hist: { d: number; v: number }[] = [];
    for (let k = 0; k < 12; k++) { hist.unshift({ d: (m0 - k) * MONTH - 1, v: Math.round(v) }); v = v / Math.exp(g / 12 + gauss(r) * 0.012); }
    p.hist = hist;
    return p;
  }

  // ===== 月末の精算 =====
  private settleMonth(day: number) {
    const st = this.st, s = this.s, h = this.h, r = this.rng, e = s.economy;
    const cur = st.cur;
    const m = Math.floor(day / MONTH);
    let rentTotal = 0, expTotal = 0;
    for (const p of st.owned) {
      const t = TYPE_MAP[p.type], o = p.owned!;
      const rent = Math.round(o.acc);
      o.acc = 0;
      const mgmt = Math.round(Math.max(rent * t.mgmt, p.type === 'hotel' ? 0 : p.units * 2000));
      const ageF = 1 + Math.max(0, ageYears(p, day) - 15) / 30;
      const repair = Math.round(p.value * t.repair * (1 + renoSum(p, day, 'repair')) * ageF / 12);
      const tax = Math.round(p.value * PROPERTY_TAX / 12);
      const energy = p.type === 'dc' ? e.oil / 100 : 1;
      const other = Math.round(p.units * unitMarketRent(st, s, p, day) * t.other * (1 + renoSum(p, day, 'opex')) * energy);
      // 突発的な修繕（状態が悪いほど起きやすい）
      let extra = 0;
      if (r.next() < 0.01 + (1 - p.cond / 100) * 0.12) {
        extra = Math.round(p.value * (0.002 + r.next() * 0.01) * (hasReno(p, 'quake') ? 0.6 : 1));
        h.notify(`${p.name}で設備の故障が発生し、修繕費 ${extra.toLocaleString()}円 がかかりました`, 'neg');
      }
      const exp = mgmt + repair + tax + other + extra;
      cur.rent += rent; cur.mgmt += mgmt; cur.repair += repair; cur.tax += tax; cur.other += other; cur.extra += extra;
      rentTotal += rent; expTotal += exp;
      o.pl.push({ m, rent, exp: exp + o.cur.out * 0 });
      if (o.pl.length > 24) o.pl.shift();
      o.cum.rent += rent; o.cum.exp += exp;
      o.cur = { rent: 0, out: 0, in: 0, renew: 0 };
    }
    if (rentTotal > 0) h.earn(rentTotal, 'rent', `家賃収入（${st.owned.length}件）`);
    st.stats.rent += rentTotal;
    const due = expTotal + st.unpaid;
    if (due > 0) {
      const pay = Math.min(due, Math.floor(s.cash));
      if (pay > 0) h.pay(pay, 'estateOp', `不動産の管理費・修繕費・固定資産税（${st.owned.length}件）`);
      st.unpaid = due - pay;
      if (st.unpaid > 0) h.notify(`現金不足で不動産の経費 ${st.unpaid.toLocaleString()}円 が未払いです`, 'neg');
    }
    st.stats.opex += expTotal;
    // ローン返済
    let loanPaid = 0;
    const hadLoans = st.loans.length > 0;
    for (const l of [...st.loans]) loanPaid += this.payLoan(l, day);
    // 遅れずに返済した月は信用スコアが少し上がる
    if (hadLoans && st.loans.every((l) => l.missed === 0)) st.score = Math.min(850, st.score + 2);
    if (st.shortfall > 0) {
      const pay = Math.min(st.shortfall, Math.floor(s.cash));
      if (pay > 0) { h.pay(pay, 'loan', '競売後の残債の返済'); st.shortfall -= pay; }
    }
    // 記録
    cur.occ = (() => { const u = st.owned.reduce((a, p) => a + p.units, 0); return u ? st.owned.reduce((a, p) => a + p.occ, 0) / u : 0; })();
    cur.value = this.assets();
    cur.debt = this.liabilities();
    st.months.push(cur);
    if (st.months.length > 120) st.months.shift();
    st.cur = emptyMonth(m + 1);
    for (const p of [...st.owned, ...st.market]) { p.hist.push({ d: day, v: p.value }); if (p.hist.length > 120) p.hist.shift(); }
    for (const rs of st.regions) { rs.hist.push({ d: day, land: Math.round(rs.land * 10) / 10, vac: Math.round(this.vacancy(rs.id) * 1000) / 1000 }); if (rs.hist.length > 120) rs.hist.shift(); }
    st.scoreHist.push({ d: day, v: st.score }); if (st.scoreHist.length > 120) st.scoreHist.shift();
    if (rentTotal > 0 || loanPaid > 0) h.notify(`家賃収入 ${rentTotal.toLocaleString()}円 を受け取りました（経費 ${expTotal.toLocaleString()}円・ローン返済 ${loanPaid.toLocaleString()}円）`, rentTotal >= expTotal + loanPaid ? 'pos' : 'neu');
  }

  /** 月次のローン返済。戻り値は支払った額 */
  private payLoan(l: Loan, day: number): number {
    const st = this.st, h = this.h, s = this.s;
    // 変動金利の見直し
    if (l.kind === 'variable') {
      const nr = Math.round(Math.max(0.3, s.economy.rate + l.spread) * 1000) / 1000;
      if (nr !== l.rate) {
        const before = l.payment;
        l.rate = nr;
        l.payment = annuity(Math.max(0, l.balance - l.pendingPrin), l.rate, Math.max(1, l.months - l.paidMonths));
        if (l.payment !== before) h.notify(`${l.propName}の変動金利が年${nr.toFixed(2)}%になり、返済額が月${l.payment.toLocaleString()}円に変わりました`, l.payment > before ? 'neg' : 'pos');
      }
    }
    const rm = l.rate / 100 / 12;
    // 延滞中の元本（pendingPrin）は延滞額（overdue）に含まれているので、今月の利息・返済額は残りの元本だけで計算する
    // （以前は残高全体で計算し、最終回の延滞を返すときに元本を二重に請求していた）
    const out = Math.max(0, l.balance - l.pendingPrin);
    const interest = Math.round(out * rm);
    const last = l.months - l.paidMonths <= 1;
    const pay = last ? out + interest : Math.min(l.payment, out + interest);
    const principal = pay - interest;
    const due = pay + l.overdue;
    if (due <= 0) { this.closeLoan(l, true); return 0; }
    if (s.cash >= due && h.pay(due, 'loan', `${l.propName} ローン返済${l.overdue ? '（延滞分を含む）' : ''}`)) {
      l.balance -= principal + l.pendingPrin;
      st.cur.interest += interest + (l.overdue - l.pendingPrin);
      st.cur.principal += principal + l.pendingPrin;
      l.paidInterest += interest + (l.overdue - l.pendingPrin);
      l.paidPrincipal += principal + l.pendingPrin;
      st.stats.interest += interest + (l.overdue - l.pendingPrin);
      l.overdue = 0; l.pendingPrin = 0; l.missed = 0;
      l.paidMonths++;
      if (l.balance <= 0 || l.paidMonths >= l.months) this.closeLoan(l, true);
      return due;
    }
    // 延滞（遅延損害金 年14.6%）
    const late = Math.round(l.overdue * 0.146 / 12);
    l.overdue += pay + late;
    l.pendingPrin += principal;
    l.missed++;
    l.paidMonths++;
    st.score = Math.max(300, st.score - 40);
    h.notify(`${l.propName}のローン返済ができず延滞になりました（${l.missed}か月目。3か月で物件は競売になります）`, 'neg');
    if (l.missed >= 3) {
      const p = st.owned.find((x) => x.id === l.propId);
      if (p) this.auction(p, day);
    }
    return 0;
  }

  private closeLoan(l: Loan, completed: boolean) {
    const st = this.st;
    st.loans = st.loans.filter((x) => x !== l);
    const p = st.owned.find((x) => x.id === l.propId);
    if (p?.owned) delete p.owned.loanId;
    if (completed) { st.score = Math.min(850, st.score + 15); this.h.notify(`${l.propName}のローンを完済しました`, 'gold'); }
  }

  private auction(p: Prop, _day: number) {
    const price = Math.round(p.value * 0.7);
    this.st.stats.auctions++;
    this.st.score = Math.max(300, this.st.score - 150);
    this.h.news({ title: `【不動産】保有物件「${p.name}」が競売にかけられました`, body: `ローンの延滞が3か月続いたため、評価額の70%（${price.toLocaleString()}円）で強制売却されました。`, importance: 3, tone: 'neg', sectors: ['realestate'], companies: [], kind: 'macro' });
    this.closeSale(p, price, 'auction');
  }

  // ===== 売却 =====
  quoteSale(p: Prop, price: number, kind: 'instant' | 'listing' | 'auction' = 'listing') {
    const o = p.owned!;
    const broker = kind === 'auction' ? Math.round(price * 0.02) : sellBroker(price);
    const cost = this.costBasis(p);
    const hold = this.day - o.buyDay;
    const rate = hold < SHORT_TERM_DAYS ? TAX_SHORT : TAX_LONG;
    const taxable = price - broker - cost;
    const tax = taxable > 0 ? Math.round(taxable * rate) : 0;
    const l = this.loanOf(p);
    const payoff = l ? loanDebt(l) : 0;
    return { price, broker, cost, taxable, tax, taxRate: rate, holdDays: hold, payoff, net: price - broker - tax - payoff, gain: price - broker - tax - cost };
  }
  instantPrice(p: Prop) { return Math.round(p.value * instantRate(this.s.economy) / 10000) * 10000; }

  sellNow(id: number): Result & { rec?: SaleRec } {
    const p = this.st.owned.find((x) => x.id === id);
    if (!p) return { ok: false, error: '保有していない物件です' };
    const q = this.quoteSale(p, this.instantPrice(p), 'instant');
    if (q.net < 0 && this.s.cash < -q.net) return { ok: false, error: `売却代金でローン残債を返しきれません（不足 ${(-q.net).toLocaleString()}円の現金が必要です）` };
    const rec = this.closeSale(p, q.price, 'instant');
    return { ok: true, rec };
  }
  listForSale(id: number, ask: number): Result {
    const p = this.st.owned.find((x) => x.id === id);
    if (!p) return { ok: false, error: '保有していない物件です' };
    ask = Math.round(ask);
    if (!(ask > 0) || ask > p.value * 3) return { ok: false, error: '希望価格を正しく入力してください（評価額の3倍まで）' };
    p.owned!.sale = { ask, since: this.day };
    this.h.changed();
    return { ok: true };
  }
  unlist(id: number): Result {
    const p = this.st.owned.find((x) => x.id === id);
    if (!p?.owned?.sale) return { ok: false, error: '売り出し中ではありません' };
    delete p.owned.sale;
    this.h.changed();
    return { ok: true };
  }
  /** 平均売却日数の目安 */
  expectedSellDays(p: Prop, ask: number) {
    const ratio = ask / Math.max(1, p.value);
    const prob = clamp((1 / TYPE_MAP[p.type].sellDays) * Math.exp(-12 * (ratio - 0.98)) * (1 + this.s.economy.sentiment * 0.3), 1e-6, 0.5);
    return Math.round(1 / prob);
  }

  private closeSale(p: Prop, price: number, kind: SaleRec['kind']): SaleRec {
    const st = this.st, h = this.h;
    const q = this.quoteSale(p, price, kind);
    const label = kind === 'auction' ? '競売' : '売却';
    h.earn(price, 'estate', `${p.name} ${label}代金`);
    if (q.broker > 0) h.pay(q.broker, 'estate', kind === 'auction' ? '競売費用' : '売却の仲介手数料');
    if (q.tax > 0) h.pay(q.tax, 'tax', `不動産の譲渡所得税（${q.taxRate === TAX_SHORT ? '短期' : '長期'}）`);
    const l = this.loanOf(p);
    let paid = 0;
    if (l) {
      const can = kind === 'auction' ? Math.min(q.payoff, Math.max(0, price - q.broker - q.tax)) : Math.min(q.payoff, Math.floor(this.s.cash));
      if (can > 0) h.pay(can, 'loan', `${p.name} ローン残債の一括返済`);
      paid = can;
      st.shortfall += q.payoff - can;
      st.cur.principal += l.balance;
      st.loans = st.loans.filter((x) => x !== l);
      if (kind !== 'auction') st.score = Math.min(850, st.score + 5);
    }
    // 入居中の自社コンビニは通常の賃借に戻る
    for (const sto of this.s.conv?.stores ?? []) if (sto.estateId === p.id) delete sto.estateId;
    const rec: SaleRec = {
      id: st.nextId++, propId: p.id, name: p.name, type: p.type, region: p.region, day: this.day, kind,
      price, broker: q.broker, tax: q.tax, payoff: paid, net: price - q.broker - q.tax - paid, cost: q.cost, gain: q.gain, holdDays: q.holdDays,
    };
    // 未収の家賃は精算時に受け取る
    const acc = Math.round(p.owned!.acc);
    if (acc > 0) { h.earn(acc, 'rent', `${p.name} 家賃（日割り精算）`); st.cur.rent += acc; st.stats.rent += acc; }
    st.sales.unshift(rec);
    if (st.sales.length > 100) st.sales.length = 100;
    st.stats.realized += q.gain;
    st.stats.sold++;
    st.owned = st.owned.filter((x) => x !== p);
    if (kind === 'listing') h.notify(`${p.name}が${price.toLocaleString()}円で売れました（売却損益 ${q.gain >= 0 ? '+' : ''}${q.gain.toLocaleString()}円）`, q.gain >= 0 ? 'gold' : 'neg');
    h.changed();
    return rec;
  }

  // ===== ローン審査・購入 =====
  financialAssets() {
    const s = this.s;
    let v = s.cash;
    const byId = new Map(s.companies.map((c) => [c.id, c.price]));
    for (const [id, hd] of Object.entries(s.holdings)) v += hd.shares * (byId.get(id) ?? 0);
    return v;
  }
  /** 審査用の純資産（現金＋株式＋不動産の純資産） */
  netWorthForCredit() { return this.financialAssets() + this.assets() - this.liabilities(); }

  quoteLoan(p: Prop, price: number, o: LoanOpts, replacing?: Loan): LoanQuote {
    const st = this.st, e = this.s.economy, bank = BANK_MAP[o.bank];
    const reasons: string[] = [];
    const md = minDown(o.bank, st.score);
    const my = maxYears(p, o.bank, this.day);
    const years = Math.round(o.years);
    const down = replacing ? 0 : o.down;
    const downAmt = Math.round(price * down);
    const amount = replacing ? loanDebt(replacing) : Math.max(0, price - downAmt);
    const rate = loanRate(e, o.bank, o.kind, years, st.score);
    const months = years * 12;
    const payment = annuity(amount, rate, months);
    const collateral = Math.round(p.value * bank.haircut);
    const ltv = p.value > 0 ? amount / p.value : 0;
    // 返済比率：年間返済額 ÷（家賃収入の見込み NOI ＋ 金融資産の10%）
    let noi = 0, ds = 0;
    for (const q of st.owned) if (q !== p) noi += Math.max(0, this.metrics(q).noi);
    for (const l of st.loans) if (l !== replacing) ds += l.payment * 12;
    noi += Math.max(0, this.metrics(p, price).noi);
    const capacity = noi + this.financialAssets() * 0.1;
    const dsr = capacity > 0 ? (ds + payment * 12) / capacity : 99;
    const debtAfter = this.liabilities() - (replacing ? loanDebt(replacing) : 0) + amount;
    const nw = this.netWorthForCredit();
    if (st.score < bank.minScore) reasons.push(`信用スコアが基準（${bank.minScore}）に達していません`);
    if (st.loans.some((l) => l.overdue > 0 && l !== replacing)) reasons.push('延滞中のローンがあります');
    if (st.shortfall > 0) reasons.push('競売後の残債が残っています');
    if (!replacing && down + 1e-9 < md) reasons.push(`頭金が不足しています（最低${Math.round(md * 100)}%）`);
    if (years < 5 || years > my) reasons.push(`借入期間は5〜${my}年です（築年数と銀行の上限による）`);
    if (amount > bank.maxLoan) reasons.push(`融資上限（${(bank.maxLoan / 1e8).toLocaleString()}億円）を超えています`);
    if (amount > collateral + Math.max(0, nw) * 0.3) reasons.push('担保評価が不足しています');
    if (dsr > bank.maxDsr) reasons.push(`返済比率 ${(dsr * 100).toFixed(0)}% が上限 ${(bank.maxDsr * 100).toFixed(0)}% を超えています`);
    if (debtAfter > Math.max(0, nw) * 15) reasons.push('借入総額が自己資金（純資産）に対して過大です（純資産の15倍まで）');
    if (amount <= 0) reasons.push('借入額が0円です');
    return { bank: o.bank, kind: o.kind, years, rate, amount, down, downAmt, months, payment, totalInterest: Math.max(0, payment * months - amount), minDown: md, maxYears: my, collateral, ltv, dsr, maxDsr: bank.maxDsr, approved: reasons.length === 0, reasons };
  }

  /** 購入の見積もり（現金に必要な額と内訳） */
  quoteBuy(p: Prop, loan?: LoanOpts) {
    const price = p.ask;
    const q = loan ? this.quoteLoan(p, price, loan) : null;
    const amount = q?.approved ? q.amount : q ? q.amount : 0;
    const costs = purchaseCosts(price, amount);
    const cashNeeded = price - amount + costs.total;
    return { price, loan: q, costs, cashNeeded, downAmt: price - amount };
  }

  buy(id: number, loan?: LoanOpts): Result {
    const st = this.st, h = this.h;
    const p = st.market.find((x) => x.id === id);
    if (!p) return { ok: false, error: 'この物件はすでに売れたか、掲載が終了しています' };
    if (st.owned.length >= MAX_OWNED) return { ok: false, error: `保有できる物件は${MAX_OWNED}件までです` };
    // v24：ローンの条件が数値でない（NaN など）と、頭金の支払いが失敗したまま物件を取得できていた（無料で手に入る）。条件を確かめ、支払いの成否も確かめる
    if (loan && (!Number.isFinite(loan.years) || loan.years < 1 || !Number.isFinite(loan.down) || loan.down < 0 || loan.down > 1)) return { ok: false, error: 'ローンの条件を正しく指定してください' };
    const q = this.quoteBuy(p, loan);
    if (q.loan && !q.loan.approved) return { ok: false, error: `融資審査に通りませんでした：${q.loan.reasons[0]}` };
    if (![q.cashNeeded, q.downAmt, q.costs.total, q.loan?.amount ?? 0, q.loan?.rate ?? 0, q.loan?.payment ?? 0].every(Number.isFinite)) return { ok: false, error: '購入の条件を計算できませんでした' };
    if (q.cashNeeded > this.s.cash) return { ok: false, error: `現金が不足しています（必要 ${q.cashNeeded.toLocaleString()}円）` };
    // ローン資金は売主へ直接支払われる（ウォレットを通らない＝他の用途に使えない）
    if (!h.pay(q.downAmt, 'estate', `${p.name} 購入代金${q.loan ? '（頭金）' : ''}`)) return { ok: false, error: '購入代金を支払えませんでした' };
    if (!h.pay(q.costs.total, 'estate', `${p.name} 購入諸費用（仲介手数料・登記・税など）`)) {
      h.earn(Math.round(q.downAmt), 'estate', `${p.name} 購入の取り消し（代金の返金）`);
      return { ok: false, error: '購入の諸費用を支払えませんでした' };
    }
    st.market = st.market.filter((x) => x !== p);
    p.owned = { buyDay: this.day, buyPrice: q.price, buyCosts: q.costs.total, capex: 0, acc: 0, cur: { rent: 0, out: 0, in: 0, renew: 0 }, pl: [], cum: { rent: 0, exp: 0 } };
    if (q.loan) {
      const L = q.loan;
      const l: Loan = {
        id: st.nextId++, propId: p.id, propName: p.name, bank: L.bank, kind: L.kind, spread: Math.round((L.rate - this.s.economy.rate) * 1000) / 1000, rate: L.rate,
        principal: L.amount, balance: L.amount, months: L.months, paidMonths: 0, payment: L.payment, overdue: 0, pendingPrin: 0, missed: 0,
        startDay: this.day, paidInterest: 0, paidPrincipal: 0,
      };
      st.loans.push(l);
      p.owned.loanId = l.id;
    }
    st.owned.push(p);
    st.stats.bought++;
    h.changed();
    return { ok: true };
  }

  prepay(loanId: number, amount: number, mode: 'term' | 'payment'): Result {
    const st = this.st, h = this.h;
    const l = st.loans.find((x) => x.id === loanId);
    if (!l) return { ok: false, error: 'ローンが見つかりません' };
    if (l.overdue > 0) return { ok: false, error: '延滞分を先に支払ってください' };
    amount = Math.min(Math.round(amount), l.balance);
    if (!(amount > 0)) return { ok: false, error: '金額を入力してください' };
    const fee = this.prepayFee(l);
    if (!h.pay(amount + fee, 'loan', `${l.propName} 繰り上げ返済${fee ? `（手数料${fee.toLocaleString()}円を含む）` : ''}`)) return { ok: false, error: '現金が不足しています' };
    l.balance -= amount;
    l.paidPrincipal += amount;
    st.cur.principal += amount;
    if (l.balance <= 0) { this.closeLoan(l, true); h.changed(); return { ok: true }; }
    const left = l.months - l.paidMonths;
    if (mode === 'payment') l.payment = annuity(l.balance, l.rate, left);
    else {
      const r = l.rate / 100 / 12;
      const n = r > 0 ? Math.ceil(-Math.log(1 - (l.balance * r) / l.payment) / Math.log(1 + r)) : Math.ceil(l.balance / l.payment);
      l.months = l.paidMonths + Math.max(1, Math.min(left, n));
      l.payment = annuity(l.balance, l.rate, l.months - l.paidMonths);
    }
    h.changed();
    return { ok: true };
  }
  prepayFee(l: Loan) { return l.kind === 'fixed' ? 33_000 : 0; }

  payOverdue(loanId: number): Result {
    const st = this.st;
    const l = st.loans.find((x) => x.id === loanId);
    if (!l || l.overdue <= 0) return { ok: false, error: '延滞はありません' };
    if (!this.h.pay(l.overdue, 'loan', `${l.propName} 延滞分の返済`)) return { ok: false, error: '現金が不足しています' };
    l.balance -= l.pendingPrin;
    st.cur.interest += l.overdue - l.pendingPrin; st.cur.principal += l.pendingPrin;
    l.paidPrincipal += l.pendingPrin; l.paidInterest += l.overdue - l.pendingPrin;
    st.stats.interest += l.overdue - l.pendingPrin;
    l.overdue = 0; l.pendingPrin = 0; l.missed = 0;
    st.score = Math.min(850, st.score + 5);
    // 最終回の延滞を返し終えたら完済
    if (l.balance <= 0 || l.paidMonths >= l.months) this.closeLoan(l, true);
    this.h.changed();
    return { ok: true };
  }
  payUnpaid(): Result {
    const st = this.st;
    const due = st.unpaid + st.shortfall;
    if (due <= 0) return { ok: false, error: '未払いはありません' };
    const pay = Math.min(due, Math.floor(this.s.cash));
    if (pay <= 0) return { ok: false, error: '現金が不足しています' };
    const a = Math.min(pay, st.unpaid);
    if (a > 0) { this.h.pay(a, 'estateOp', '未払いの不動産経費'); st.unpaid -= a; }
    const b = Math.min(pay - a, st.shortfall);
    if (b > 0) { this.h.pay(b, 'loan', '競売後の残債の返済'); st.shortfall -= b; }
    this.h.changed();
    return { ok: true };
  }

  refiFee(l: Loan) { return Math.round(loanDebt(l) * 0.022) + 100_000; }
  refinance(loanId: number, o: Omit<LoanOpts, 'down'>): Result {
    const st = this.st;
    const l = st.loans.find((x) => x.id === loanId);
    const p = l && st.owned.find((x) => x.id === l.propId);
    if (!l || !p) return { ok: false, error: 'ローンが見つかりません' };
    if (l.overdue > 0) return { ok: false, error: '延滞中は借り換えできません' };
    const q = this.quoteLoan(p, p.value, { ...o, down: 0 }, l);
    if (!q.approved) return { ok: false, error: `審査に通りませんでした：${q.reasons[0]}` };
    const fee = this.refiFee(l);
    if (!this.h.pay(fee, 'loan', `${l.propName} 借り換え手数料`)) return { ok: false, error: `手数料 ${fee.toLocaleString()}円 の現金が不足しています` };
    // 新しい銀行が旧ローンを直接返済（現金は動かない）
    Object.assign(l, { bank: o.bank, kind: o.kind, rate: q.rate, spread: Math.round((q.rate - this.s.economy.rate) * 1000) / 1000, principal: l.balance, months: q.months, paidMonths: 0, payment: q.payment, startDay: this.day });
    this.h.changed();
    return { ok: true };
  }

  // ===== 運営 =====
  setRentLevel(id: number, level: number): Result {
    const p = this.st.owned.find((x) => x.id === id);
    if (!p) return { ok: false, error: '保有していない物件です' };
    p.rentLevel = Math.round(clamp(level, 0.8, 1.3) * 100) / 100;
    this.h.changed();
    return { ok: true };
  }
  adCost(p: Prop, level: 1 | 2 | 3) {
    const vac = Math.max(1, this.rentable(p) - p.occ);
    const ur = this.unitRent(p);
    if (p.type === 'hotel') return Math.round(p.units * ur * 0.02 * level);
    return Math.round(vac * ur * [0, 0.5, 1, 2][level]);
  }
  startAd(id: number, level: 1 | 2 | 3): Result {
    const p = this.st.owned.find((x) => x.id === id);
    if (!p) return { ok: false, error: '保有していない物件です' };
    if (p.type !== 'hotel' && this.rentable(p) - p.occ <= 0) return { ok: false, error: '募集できる空室がありません' };
    if (p.ad && p.ad.until >= this.day) return { ok: false, error: '募集キャンペーン中です' };
    const cost = this.adCost(p, level);
    if (!this.h.pay(cost, 'estateOp', `${p.name} 入居者募集の広告費`)) return { ok: false, error: '現金が不足しています' };
    p.ad = { until: this.day + MONTH, mult: [1, 1.5, 2.1, 2.8][level], level };
    this.st.cur.ad += cost;
    this.st.stats.opex += cost;
    this.h.changed();
    return { ok: true };
  }
  renoCost(p: Prop, id: RenoId) {
    const d = RENO_MAP[id], t = TYPE_MAP[p.type];
    return Math.round((p.value * d.rate + p.units * d.perUnit * Math.pow(t.unitArea / 25, 0.7)) / 1000) * 1000;
  }
  /** リフォームできるか（できなければ理由） */
  renoBlock(p: Prop, id: RenoId): string | null {
    const d = RENO_MAP[id];
    if (!p.owned) return '保有していない物件です';
    if (d.only && !d.only.includes(p.type)) return 'この物件タイプには設置できません';
    if (d.not?.includes(p.type)) return 'この物件タイプには設置できません';
    if (hasReno(p, id)) return '実施済みです';
    if (p.renos.length >= TYPE_MAP[p.type].renoSlots) return `この物件のリフォームは${TYPE_MAP[p.type].renoSlots}件までです`;
    if (working(p, this.day)) return '別の工事中です';
    return null;
  }
  renovate(id: number, rid: RenoId): Result {
    const p = this.st.owned.find((x) => x.id === id);
    if (!p) return { ok: false, error: '保有していない物件です' };
    const b = this.renoBlock(p, rid);
    if (b) return { ok: false, error: b };
    const cost = this.renoCost(p, rid);
    if (!this.h.pay(cost, 'estate', `${p.name} ${RENO_MAP[rid].name}`)) return { ok: false, error: '現金が不足しています' };
    p.renos.push({ id: rid, day: this.day, until: this.day + RENO_MAP[rid].days, cost });
    p.owned!.capex += cost;
    this.st.cur.capex += cost;
    this.h.changed();
    return { ok: true };
  }

  // ===== コンビニとの連動 =====
  convUsed(p: Prop) { return convUsed(this.s, p); }
  convMax(p: Prop) { return convMax(p); }
  /** 自社コンビニを出店できるか（できなければ理由） */
  convBlock(p: Prop): string | null {
    if (!p.owned) return '保有している物件にだけ出店できます';
    if (!TYPE_MAP[p.type].tenant) return 'テナント区画がない物件タイプです';
    if (this.convUsed(p) >= this.convMax(p)) return `この物件に出店できるのは${this.convMax(p)}店舗までです`;
    if (this.rentable(p) - p.occ <= 0) return '空き区画がありません（テナントの退去を待つか、工事完了後に出店してください）';
    if (p.owned.sale) return '売り出し中の物件には出店できません';
    return null;
  }
  convArea(p: Prop) { return REGION_MAP[p.region].convArea; }
  /** 自社コンビニが使う区画の家賃相場（内部取引のため実際には発生しない＝機会費用） */
  convOpportunity(p: Prop) { return this.convUsed(p) * this.unitRent(p); }
  hostedStores(p: Prop) { return (this.s.conv?.stores ?? []).filter((x) => x.estateId === p.id); }

  // ===== カレンダー =====
  calendar(from: number, to: number): CalEvent[] {
    const st = this.st, out: CalEvent[] = [];
    const has = st.owned.length > 0;
    const loanM = st.loans.reduce((a, l) => a + l.payment + l.overdue, 0);
    const sum = has ? this.summary() : null;
    for (let d = from; d <= to; d++) {
      if (!isMonthEnd(d)) continue;
      if (has) out.push({ day: d, tick: 7, kind: 'rent', label: '家賃受取日', sub: `${st.owned.length}件・見込み ${sum!.rentMonthly.toLocaleString()}円／経費 ${sum!.expenseMonthly.toLocaleString()}円`, route: '/estate/income' });
      if (st.loans.length) out.push({ day: d, tick: 7, kind: 'loan', label: 'ローン返済日', sub: `${st.loans.length}件・${loanM.toLocaleString()}円`, route: '/estate/loans', important: st.loans.some((l) => l.overdue > 0) });
    }
    for (const p of st.owned) {
      for (const rn of p.renos) if (rn.until >= from && rn.until <= to) out.push({ day: rn.until, kind: 'event', label: `${RENO_MAP[rn.id].name}完了`, sub: p.name, route: `/estate/p/${p.id}` });
      if (p.ad && p.ad.until >= from && p.ad.until <= to) out.push({ day: p.ad.until, kind: 'event', label: '入居者募集の終了', sub: p.name, route: `/estate/p/${p.id}` });
      if (p.owned?.sale && from <= this.day && this.day <= to) out.push({ day: this.day, kind: 'event', label: `売り出し中：${p.name}`, sub: `希望価格 ${p.owned.sale.ask.toLocaleString()}円`, route: `/estate/p/${p.id}` });
      const sh = p.owned!.buyDay + SHORT_TERM_DAYS;
      if (sh >= from && sh <= to) out.push({ day: sh, kind: 'event', label: '長期譲渡に切り替わり（売却益の税率 39%→20%）', sub: p.name, route: `/estate/p/${p.id}` });
    }
    return out;
  }
}

// ===== コンビニへのフック（家賃・客数・物流費） =====
const hostedProp = (s: GameState, st: Store) => (st.estateId != null ? s.estate?.owned?.find((p) => p.id === st.estateId) : undefined);
/** 地域の人口・再開発・交通の変化をコンビニの客数に反映 */
export function convTrafficFactor(s: GameState, st: Store): number {
  const e = s.estate;
  if (!e?.regions?.length) return 1;
  const p = hostedProp(s, st);
  const rid = p ? p.region : CONV_AREA_REGION[st.area];
  const rs = e.regions.find((r) => r.id === rid);
  if (!rs) return 1;
  const def = REGION_MAP[rid];
  let f = Math.pow(rs.pop / rs.pop0, 0.8) * (1 + (rs.redev - def.redev) / 100 * 0.25) * (1 + (rs.transit - def.transit) / 100 * 0.3);
  if (p) f *= ({ mall: 1.2, commercial: 1.12, tower: 1.1, office: 1.05, warehouse: 0.9 } as Record<string, number>)[p.type] ?? 1;
  // 1%単位に丸める（わずかな人口変動で毎日の客数計算が揺れないように）
  return Math.round(clamp(f, 0.75, 1.35) * 100) / 100;
}
/** 同じ地域に自社の物流倉庫があれば物流費 −20% */
export function convLogiFactor(s: GameState, st: Store): number {
  const e = s.estate;
  if (!e?.owned?.length) return 1;
  const p = hostedProp(s, st);
  const rid = p ? p.region : CONV_AREA_REGION[st.area];
  return e.owned.some((x) => x.type === 'warehouse' && x.region === rid) ? 0.8 : 1;
}
setConvEstateHooks({
  rentFor: (s, st) => (hostedProp(s, st) ? 0 : null),
  trafficFor: convTrafficFactor,
  logiFor: convLogiFactor,
});
