// コンビニ経営のシミュレーション本体。
// 方針：経済処理（売上・在庫・経費）は全店舗を統計的（ポアソン近似）に処理し、
// 画面に表示中の店舗だけ、実際の販売結果を来店客のかごに分解して描画用に渡す。
import { convOn } from '../features';
import { gauss, pick, randInt, type Rng } from '../rng';
import type { GameState } from '../types';
import {
  CAMPAIGNS, CAMPAIGN_MAP, type CampaignDef,
  AREA_MAP, AREA_MANAGER_SPAN, AREAS, CAT_MAP, CONTRACT_MAP, CONV_MODEL, type ContractId, CATEGORIES, EQUIP_MAP, EQUIPMENT, FRANCHISE_COST, HQ_LEVELS, LOGISTICS_COST, PB_COST,
  PRODUCTS, PRODUCT_INDEX, ROLE_MAP, SEGMENTS, SHIFTS, SLOT_SHIFT, STAFF_NAMES_FAMILY, STAFF_NAMES_GIVEN, STORE_NAME_SUFFIX,
  STORE_TYPES, SUPPLIERS, TYPE_MAP, type AreaId, type CategoryId, type EquipId, type PolicyId, type RoleId, type SegmentId,
  type StoreTypeId, type SupplierId, type Weather, type Zone,
} from './data';
import type { Candidate, ConvState, DayRecord, Decision, Lot, ProdState, Staff, Store } from './types';

export const TICKS_PER_DAY = 8;
/** 仕入れ原価の全体係数（粗利率の調整） */
const COST_MULT = 1.185;
const EATIN_CATS = ['bento', 'onigiri', 'sandwich', 'noodle', 'coffee', 'hotsnack'];
/** 開店キャンペーン・開業支援の期間（日） */
export const OPENING_DAYS = 30;
const SEG_INDEX = Object.fromEntries(SEGMENTS.map((s, i) => [s.id, i])) as Record<SegmentId, number>;

/** ゲーム本体（Game クラス）に要求するインターフェース。循環importを避けるため型だけ定義 */
export interface ConvHost {
  s: GameState;
  rng: Rng;
  /** 必須の支出（足りなければ不足分を未払金に） */
  bizPay(amount: number): void;
  /** 任意の支出（足りなければ失敗） */
  bizSpend(amount: number): boolean;
  bizIncome(amount: number): void;
  news(title: string, body: string, tone: 'pos' | 'neg' | 'neu', importance?: 1 | 2 | 3): void;
  notify(text: string, tone: 'pos' | 'neg' | 'neu' | 'gold'): void;
  aiSectorRatio(): number;
  /** 事業が使える現金（法人化していれば会社の現金） */
  bizCash?(): number;
}

/** 不動産投資モジュールが登録するフック（自社物件への出店の家賃・地域の発展による客数・物流倉庫による物流費） */
export interface ConvEstateHooks {
  /** 家賃を上書き（自社物件なら0）。null なら通常の家賃 */
  rentFor?: (s: GameState, st: Store) => number | null;
  /** 客数の倍率 */
  trafficFor?: (s: GameState, st: Store) => number;
  /** 物流費の倍率 */
  logiFor?: (s: GameState, st: Store) => number;
}
let estateHooks: ConvEstateHooks = {};
export function setConvEstateHooks(h: ConvEstateHooks) { estateHooks = h; }
/** 大型競馬開催日などの集客イベント（Game が登録） */
let eventTraffic: (s: GameState, day: number) => number = () => 1;
/** 世界の商品価格（小麦・米・コーヒー）による仕入れ原価の倍率（世界経済エンジンから設定） */
let commodityCost: (s: GameState, cat: string) => number = () => 1;
export function setConvCommodityCost(fn: (s: GameState, cat: string) => number) { commodityCost = fn; }
export function setConvEventTraffic(fn: (s: GameState, day: number) => number) { eventTraffic = fn; }
/** プレイヤーの物流管理スキルによる物流費の倍率（Game が登録） */
let skillLogi: (s: GameState) => number = () => 1;
export function setConvSkillLogi(fn: (s: GameState) => number) { skillLogi = fn; }

export interface Basket { seg: SegmentId; items: number[]; amount: number }
export interface ConvVisual { storeId: number; slot: number; customers: number; lost: number; baskets: Basket[]; trucks: number; revenue: number }

export function emptyDay(d: number): DayRecord {
  return { d, rev: 0, cogs: 0, waste: 0, wages: 0, rent: 0, util: 0, logi: 0, maint: 0, other: 0, income: 0, cust: 0, lost: 0, units: 0, sat: 0, slots: [0, 0, 0, 0, 0, 0, 0, 0] };
}
/** v19 で追加した経費（本部チャージ・広告宣伝費・決済手数料・減価償却費・その他運営経費）。旧記録は0 */
export const extraCosts = (r: DayRecord) => (r.roy ?? 0) + (r.ads ?? 0) + (r.fee ?? 0) + (r.dep ?? 0) + (r.misc ?? 0);
/** 営業利益（本業の損益。本部チャージ・減価償却費などすべての営業経費を引いた後） */
export const opProfit = (r: DayRecord) => r.rev - r.cogs - r.waste - r.wages - r.rent - r.util - r.logi - r.maint - extraCosts(r);
/** 税引前の利益（万引き・イベント費用・本部経費などの特別損失と、手数料・ロイヤリティ収入を含む） */
export const netProfit = (r: DayRecord) => opProfit(r) - r.other + r.income;
/** 税引後利益（借入の利息と事業の税金を引いた後） */
export const afterTaxProfit = (r: DayRecord) => netProfit(r) - (r.int ?? 0) - (r.tax ?? 0);
/** 借入返済後のキャッシュフロー＝オーナーが受け取れる金額（減価償却費は現金が出ていかないので足し戻し、元本返済を引く） */
export const ownerCash = (r: DayRecord) => afterTaxProfit(r) + (r.dep ?? 0) - (r.prin ?? 0);
/** 日次の現金ベースの損益（取引履歴に記録する額） */
export const cashProfit = (r: DayRecord) => netProfit(r) + (r.dep ?? 0) - (r.int ?? 0) - (r.prin ?? 0) - (r.tax ?? 0);
/** 記録を合算するときの項目 */
export const DAY_KEYS = ['rev', 'cogs', 'waste', 'wages', 'rent', 'util', 'logi', 'maint', 'other', 'income', 'cust', 'lost', 'units', 'roy', 'ads', 'fee', 'dep', 'misc', 'hq', 'night', 'int', 'prin', 'tax', 'sup'] as const;
export function addDay(acc: DayRecord, r: DayRecord) { for (const k of DAY_KEYS) { const v = r[k]; if (v) (acc as any)[k] = ((acc as any)[k] ?? 0) + v; } r.slots.forEach((v, i) => (acc.slots[i] += v)); return acc; }

/** 世界経済からコンビニへの直接の影響（訪日客・消費の冷え込みなど。景気・物価・原材料・原油は別の経路で反映済み） */
export interface ConvWorldFx { traffic: number; tourist: number; cost: number; notes: { label: string; pct: number; kind: 'traffic' | 'tourist' | 'cost' }[] }
let worldFx: (s: GameState) => ConvWorldFx | null = () => null;
export function setConvWorldFx(fn: (s: GameState) => ConvWorldFx | null) { worldFx = fn; }
/** 店舗イベント用の独立した乱数（既存の乱数列を変えない） */
function evRand(c: ConvState): number {
  let x = (c.evSeed ?? 0x9e3779b9) | 0;
  x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
  c.evSeed = x | 0;
  return ((x >>> 0) % 1_000_000) / 1_000_000;
}
export const grossProfit = (r: DayRecord) => r.rev - r.cogs;

export function newConvState(): ConvState {
  return {
    v: 1, chainName: 'ひだまりマート', stores: [], deliveries: [], orders: [], decisions: [], alerts: [], franchises: [], areaManagers: [],
    pb: [], logistics: false, priceLevel: 1, wageLevel: 1, weather: 'sunny', weatherDay: 0, tourismBoomUntil: -1, cumOpProfit: 0,
    chainHistory: [], nextId: 1, globalPrice: {}, arrears: 0, stats: { opened: 0, sold: 0, closedLoss: 0 },
  };
}

const poisson = (r: Rng, lambda: number): number => {
  if (lambda <= 0) return 0;
  if (lambda > 30) return Math.max(0, Math.round(lambda + gauss(r) * Math.sqrt(lambda)));
  const L = Math.exp(-lambda);
  let k = 0, p = 1;
  do { k++; p *= r.next(); } while (p > L);
  return k - 1;
};

export const season = (day: number) => Math.floor((day % 240) / 60);
export const weekday = (day: number) => ((day % 7) + 7) % 7;
const dayOf = (tick: number) => Math.floor(tick / TICKS_PER_DAY);

export class ConvSim {
  h: ConvHost;
  /** 画面で表示中の店舗（来店客の描画用データを作る） */
  viewStore: number | null = null;
  visual: ConvVisual | null = null;
  constructor(h: ConvHost) { this.h = h; }
  get c(): ConvState { return this.h.s.conv; }
  get day() { return dayOf(this.h.s.tick); }
  get r() { return this.h.rng; }
  store(id: number) { return this.c.stores.find((s) => s.id === id); }

  // ===== 本部レベル・解放 =====
  hqLevel(): number {
    const c = this.c;
    let lv = 1;
    const n = c.stores.length + c.franchises.length;
    for (const L of HQ_LEVELS) if (c.cumOpProfit >= L.profit && n >= L.stores) lv = L.level;
    return lv;
  }
  unlocked(feature: 'autoOrder' | 'manager' | 'autoShift' | 'autoDiscount' | 'pb' | 'logistics' | 'franchise' | 'areaManager' | 'autoPrice' | 'global' | 'assistant' | 'aiForecast'): boolean {
    const lv = this.hqLevel();
    const need = { autoOrder: 2, manager: 1, autoShift: 2, autoDiscount: 2, pb: 3, logistics: 3, franchise: 3, areaManager: 3, autoPrice: 4, global: 4, assistant: 4, aiForecast: 4 }[feature];
    return lv >= need;
  }

  // ===== 価格・コスト =====
  /** AI関連株の上昇で自動化設備が安くなる */
  automationMult(): number {
    const ratio = this.h.aiSectorRatio();
    return Math.max(0.65, Math.min(1.1, 1.05 - 0.25 * (ratio - 1)));
  }
  equipCost(id: EquipId, level: number): number {
    const e = EQUIP_MAP[id];
    let cost = e.cost * level * this.c.priceLevel;
    if (e.auto || id === 'selfreg') cost *= this.automationMult();
    return Math.round(cost / 1000) * 1000;
  }
  openCost(type: StoreTypeId, area: AreaId, contract: ContractId = 'A'): number {
    const k = CONTRACT_MAP[contract];
    const build = TYPE_MAP[type].cost * (0.85 + 0.15 * AREA_MAP[area].land);
    return Math.round((Math.max(k.costMin, build * k.costK) * Math.sqrt(this.c.priceLevel)) / 10000) * 10000;
  }
  contractOf(st: Store) { return CONTRACT_MAP[st.contract ?? 'A']; }
  /** 店舗タイプと立地の相性（人通りの多さが前提の店舗を、客足の少ない立地に出したときの客数の割合） */
  denseFit(type: StoreTypeId, area: AreaId): number {
    const need = TYPE_MAP[type].dense;
    if (!need) return 1;
    return Math.max(0.55, Math.min(1, Math.pow(AREA_MAP[area].traffic / need, 0.8)));
  }
  /** 月間の売上総利益に対するチャージ（段階制）の累計額 */
  chargeFor(contract: ContractId, monthGross: number): number {
    let prev = 0, total = 0;
    for (const [cap0, rate] of CONTRACT_MAP[contract].tiers) {
      const cap = cap0 * this.c.priceLevel;
      if (monthGross <= prev) break;
      total += (Math.min(monthGross, cap) - prev) * rate;
      prev = cap;
    }
    return total;
  }
  /** 開業ローンの条件（金利は政策金利＋上乗せ） */
  loanTerms(cost: number) {
    const principal = Math.round((cost * CONV_MODEL.loanShare) / 10000) * 10000;
    const rate = Math.max(0.5, this.h.s.economy.rate + CONV_MODEL.loanSpread);
    return { principal, rate, pay: Math.ceil(principal / CONV_MODEL.loanMonths), months: CONV_MODEL.loanMonths };
  }
  loanBalance() { return this.c.stores.reduce((a, st) => a + (st.loan?.bal ?? 0), 0); }
  /** 借入の繰上返済（全額） */
  repayLoan(st: Store): boolean {
    if (!st.loan) return false;
    if (!this.h.bizSpend(st.loan.bal)) return false;
    delete st.loan;
    return true;
  }
  unitCost(pi: number, supplier: SupplierId, qty: number): number {
    const p = PRODUCTS[pi];
    const sup = SUPPLIERS.find((x) => x.id === supplier)!;
    const pb = this.c.pb.includes(p.cat) ? 0.88 : 1;
    const bulk = qty >= 150 ? 0.94 : qty >= 50 ? 0.97 : 1;
    return p.cost * COST_MULT * this.c.priceLevel * sup.costMult * pb * bulk * commodityCost(this.h.s, p.cat) * this.costFx();
  }
  refPrice(pi: number) { return PRODUCTS[pi].price * this.c.priceLevel; }
  logisticsFee(st?: Store): number {
    const oil = this.h.s.economy.oil / 100;
    const size = st ? Math.max(0.6, Math.min(3, TYPE_MAP[st.type].traffic / 480)) : 1;
    const own = st ? estateHooks.logiFor?.(this.h.s, st) ?? 1 : 1;
    return Math.round(1_800 * size * (0.6 + 0.4 * oil) * this.c.priceLevel * (this.c.logistics ? 0.6 : 1) * own * skillLogi(this.h.s));
  }

  // ===== 店舗の能力 =====
  lvl(st: Store, id: EquipId): number {
    if (st.broken[id] !== undefined) return 0;
    return st.equip[id] ?? 0;
  }
  zoneCap(st: Store, z: Zone): number {
    switch (z) {
      case 'ambient': return 8 + 8 * this.lvl(st, 'shelf');
      case 'chill': return 4 + 7 * this.lvl(st, 'fridge');
      case 'frozen': return 4 * this.lvl(st, 'freezer');
      case 'hot': return (this.lvl(st, 'coffee') > 0 ? 3 : 0) + (this.lvl(st, 'hotsnack') > 0 ? 4 : 0);
    }
  }
  zoneUsed(st: Store, z: Zone): number {
    let n = 0;
    st.prods.forEach((p, i) => { if (p.carry && CAT_MAP[PRODUCTS[i].cat].zone === z) n++; });
    return n;
  }
  /** 商品を扱えるか（設備・店舗タイプ・季節） */
  sellable(st: Store, pi: number, day = this.day): boolean {
    const p = PRODUCTS[pi];
    const cat = CAT_MAP[p.cat];
    if (cat.needs && this.lvl(st, cat.needs) <= 0) return false;
    if (cat.premium && !TYPE_MAP[st.type].premium) return false;
    if (p.season !== undefined && p.season !== season(day)) return false;
    return true;
  }
  maxStock(st: Store, pi: number): number {
    const scale = Math.max(0.8, Math.pow(TYPE_MAP[st.type].traffic / 480, 0.85)) * CONV_MODEL.basket;
    return Math.round(PRODUCTS[pi].facing * scale * (2.2 + 0.6 * (st.equip.warehouse ?? 0)));
  }
  stockOf(ps: ProdState) { let q = 0; for (const l of ps.lots) q += l.q; return q; }
  inTransit(st: Store, pi: number) {
    let q = 0;
    for (const d of this.c.deliveries) if (d.storeId === st.id) for (const it of d.items) if (it.p === pi) q += it.q;
    return q;
  }
  inventoryValue(st: Store) {
    let v = 0;
    for (const ps of st.prods) for (const l of ps.lots) v += l.q * l.cost;
    return v;
  }
  bookFactor(st: Store) { return Math.max(1 - CONV_MODEL.depShare, 1 - ((this.day - st.openedDay) / CONV_MODEL.depDays) * CONV_MODEL.depShare); }
  storeBook(st: Store) { return (st.invest + st.equipInvest) * this.bookFactor(st); }
  /** 店舗の評価額＝売却時に受け取れる額（建物・設備の簿価＋在庫原価） */
  storeValue(st: Store) { return Math.round(this.storeBook(st) + this.inventoryValue(st)); }
  transitValue() { let v = 0; for (const d of this.c.deliveries) v += d.total; return v; }
  valuation() {
    let v = this.transitValue();
    for (const st of this.c.stores) v += this.storeValue(st);
    return Math.round(v - this.c.arrears - this.loanBalance());
  }
  /** チェーン全体に効く一時的な効果（店舗イベント）と世界経済からの直接の影響 */
  private chainMult(kind: 'cost' | 'traffic' | 'labor'): number {
    let m = 1;
    for (const f of this.c.chainFx ?? []) if (f.kind === kind && f.until >= this.day) m *= f.mult;
    return m;
  }
  costFx(): number { return this.chainMult('cost') * (worldFx(this.h.s)?.cost ?? 1); }
  /**
   * 世界経済・景気がいまの店舗経営に与えている影響（表示用。中立のときを0%とした目安）。
   * kind：traffic＝来店客数、cost＝仕入れ原価、expense＝経費
   */
  worldImpact(): { label: string; pct: number; kind: 'traffic' | 'cost' | 'expense'; note: string }[] {
    const e = this.h.s.economy;
    const out: { label: string; pct: number; kind: 'traffic' | 'cost' | 'expense'; note: string }[] = [];
    out.push({ label: '景気（成長率・消費者心理）', pct: ((e.gdp - 2) * 0.025 + e.sentiment * 0.04) * 100, kind: 'traffic', note: `成長率 ${e.gdp.toFixed(1)}%・心理 ${e.sentiment >= 0 ? '+' : ''}${e.sentiment.toFixed(2)}` });
    const ev = eventTraffic(this.h.s, this.day);
    if (Math.abs(ev - 1) > 0.002) out.push({ label: '観光客・消費者の信頼感', pct: (ev - 1) * 100, kind: 'traffic', note: '訪問客数と消費者信頼感の変化' });
    const cats = ['bread', 'onigiri', 'coffee'];
    const com = cats.reduce((a, c) => a + commodityCost(this.h.s, c), 0) / cats.length;
    out.push({ label: '原材料（小麦・米・コーヒー豆）', pct: (com - 1) * 100 * 0.5, kind: 'cost', note: 'パン・麺・おにぎり・弁当・コーヒーの仕入れ価格（円建て）' });
    out.push({ label: '原油（光熱費・物流費）', pct: (0.4 * (e.oil / 100 - 1)) * 100, kind: 'expense', note: `資源価格指数 ${Math.round(e.oil)}（100が基準）` });
    const wfx = worldFx(this.h.s);
    for (const n of wfx?.notes ?? []) out.push({ label: n.label, pct: n.pct, kind: n.kind === 'cost' ? 'cost' : 'traffic', note: n.kind === 'tourist' ? '観光地・高速道路周辺・駅前・都心の店舗の客数' : n.kind === 'cost' ? '仕入れ原価' : '全店の客数' });
    for (const f of this.c.chainFx ?? []) if (f.until >= this.day) out.push({ label: f.label, pct: (f.mult - 1) * 100, kind: f.kind === 'cost' ? 'cost' : f.kind === 'labor' ? 'expense' : 'traffic', note: `あと${f.until - this.day + 1}日` });
    return out;
  }
  worldFx(): ConvWorldFx | null { return worldFx(this.h.s); }

  // ===== 出店 =====
  defaultStoreName(area: AreaId) {
    const a = AREA_MAP[area].name;
    const used = new Set(this.c.stores.map((s) => s.name));
    for (const suf of STORE_NAME_SUFFIX) { const n = `${a}${suf}`; if (!used.has(n)) return n; }
    return `${a}${this.c.nextId}号店`;
  }

  forecast(type: StoreTypeId, area: AreaId, contract: ContractId = 'A') {
    const t = TYPE_MAP[type];
    const a = AREA_MAP[area];
    const k = CONTRACT_MAP[contract];
    const comp = a.competition;
    const parking = (t.base.parking ?? 0) * a.parking * 0.07;
    // 曜日平均と、基本設備のレジ処理能力（混む時間帯は客を逃す）を考慮
    const daily = t.traffic * a.traffic * this.denseFit(type, area) * (1 - comp) * (1 + parking);
    const cap = (t.base.register ?? 0) * CONV_MODEL.regCap + (t.base.selfreg ?? 0) * 70;
    // 曜日ごとに、時間帯の来店数がレジの処理能力を超えた分は逃す
    const cust = Math.round(a.weekday.reduce((tot, wd) => tot + a.slot.reduce((sum, share) => sum + Math.min(daily * wd * share, cap), 0), 0) / 7);
    const ticket = this.estTicket(type, area);
    const sales = cust * ticket;
    const gross = sales * 0.31;
    const royalty = this.chargeFor(contract, gross * 20) / 20;
    const rent = k.rent ? t.rentBase * a.rent * this.c.priceLevel : 0;
    const util = t.utilBase * this.c.priceLevel * (1 - k.utilHq);
    const staffPerShift = this.recommendedStaff(type, area);
    const wages = t.unmanned ? 0 : (staffPerShift[0] + staffPerShift[1] + staffPerShift[2] * (1 + CONV_MODEL.nightPremium)) * ROLE_MAP.part.wage * 1.03 * this.c.wageLevel * a.wage;
    const size = Math.max(0.6, Math.min(3, t.traffic / 480));
    const invest = this.openCost(type, area, contract);
    const waste = sales * 0.027 * (1 - k.wasteHq);
    const dep = invest * CONV_MODEL.depShare / CONV_MODEL.depDays;
    const other = waste + dep + sales * (CONV_MODEL.adRate + CONV_MODEL.cashlessShare * CONV_MODEL.cashlessFee + CONV_MODEL.miscRate + (t.sysFee ?? 0)) + (CONV_MODEL.miscFixed + 1_800 * 2) * size * this.c.priceLevel + t.cost * 0.00004;
    const profit = gross - royalty - rent - util - wages - other;
    const mix = Object.entries(a.mix).sort((x, y) => (y[1] as number) - (x[1] as number)).slice(0, 3).map(([k2, v]) => `${SEGMENTS[SEG_INDEX[k2 as SegmentId]].name} ${Math.round((v as number) * 100)}%`);
    return { cust, ticket, sales, gross, royalty, rent, util, wages, other, profit, invest, payback: profit > 0 ? invest / profit : Infinity, comp, mix, staffPerShift };
  }

  estTicket(type: StoreTypeId, area: AreaId) {
    const a = AREA_MAP[area];
    const t = TYPE_MAP[type];
    const base = t.base;
    // 基本設備で扱える品目数の割合（売場の広さ）
    const cap: Record<Zone, number> = {
      ambient: 8 + 8 * (base.shelf ?? 0), chill: 4 + 7 * (base.fridge ?? 0), frozen: 4 * (base.freezer ?? 0),
      hot: ((base.coffee ?? 0) > 0 ? 3 : 0) + ((base.hotsnack ?? 0) > 0 ? 4 : 0),
    };
    const zoneTotal: Record<Zone, number> = { ambient: 0, chill: 0, frozen: 0, hot: 0 };
    for (const p of PRODUCTS) if (p.season === undefined || p.season === 0) zoneTotal[CAT_MAP[p.cat].zone]++;
    let spend = 0;
    for (const cat of CATEGORIES) {
      if (cat.premium && !t.premium) continue;
      if (cat.needs && (base[cat.needs] ?? 0) <= 0) continue;
      const share = Math.min(1, cap[cat.zone] / Math.max(1, zoneTotal[cat.zone]));
      let aff = 0;
      for (const [k, v] of Object.entries(a.mix)) aff += (v as number) * (cat.seg[k as SegmentId] ?? 1) * SEGMENTS[SEG_INDEX[k as SegmentId]].units / 2.2;
      const prods = PRODUCTS.filter((p) => p.cat === cat.id);
      const avgPrice = prods.reduce((x, p) => x + p.price, 0) / prods.length;
      spend += cat.units * aff * Math.pow(share, 0.9) * avgPrice * (cat.premium ? t.ticket : Math.pow(t.ticket, 0.8));
    }
    return spend * 0.8 * this.c.priceLevel * CONV_MODEL.basket;
  }

  /** 時間帯ごとの推奨人数 [朝昼, 夕方, 深夜] */
  recommendedStaff(type: StoreTypeId, area: AreaId): number[] {
    const t = TYPE_MAP[type];
    if (t.unmanned) return [0, 0, 0];
    const a = AREA_MAP[area];
    const daily = t.traffic * a.traffic * this.denseFit(type, area) * (1 - a.competition);
    const regs = Math.max(1, t.base.register ?? 1);
    return SHIFTS.map((sh) => {
      const peak = Math.max(...sh.slots.map((k) => a.slot[k])) * daily;
      const self = (t.base.selfreg ?? 0) * 70;
      const need = Math.min(regs, Math.max(0, peak - self * 0.45) / CONV_MODEL.regCap) + peak / CONV_MODEL.restock;
      return Math.max(1, Math.round(need));
    });
  }

  canOpen(type: StoreTypeId): boolean { return this.hqLevel() >= TYPE_MAP[type].unlock; }

  openStore(type: StoreTypeId, area: AreaId, opts: { name?: string; initialStock?: boolean; hireStaff?: boolean; manager?: boolean; estateId?: number; contract?: ContractId; loan?: boolean } = {}): { ok: boolean; error?: string; store?: Store } {
    if (!convOn()) return { ok: false, error: 'コンビニ経営は終了しました（v20.2）' };
    if (!this.canOpen(type)) return { ok: false, error: `${TYPE_MAP[type].name}は本部レベル${TYPE_MAP[type].unlock}で解放されます` };
    if (this.c.stores.length >= 150) return { ok: false, error: '直営店は150店舗までです' };
    const contract: ContractId = opts.estateId != null ? 'A' : opts.contract ?? 'A';
    const cost = this.openCost(type, area, contract);
    const loan = opts.loan ? this.loanTerms(cost) : null;
    const own = cost - (loan?.principal ?? 0);
    if (!this.h.bizSpend(own)) return { ok: false, error: `${loan ? '自己資金' : '開設費用'} ${own.toLocaleString()}円 が不足しています` };
    const t = TYPE_MAP[type];
    const a = AREA_MAP[area];
    const id = this.c.nextId++;
    const st: Store = {
      id, name: opts.name?.trim() || this.defaultStoreName(area), type, area, openedDay: this.day, invest: cost, open: true,
      equip: { ...t.base }, broken: {}, equipInvest: 0,
      prods: PRODUCTS.map((p) => ({
        carry: false, price: this.c.globalPrice[p.id] ?? Math.round((this.refPrice(PRODUCT_INDEX[p.id]) * (type === 'luxury' ? 1.2 : 1)) / 10) * 10, lots: [],
        min: 0, target: 0, soldToday: 0, sold: 0, revenue: 0, profit: 0, wasted: 0, recent: [],
      })),
      staff: [], candidates: [], layout: 'standard', policy: 'balanced',
      autoOrder: !!t.base.autoOrder, autoDiscount: false, autoShift: false, autoPrice: false, delegated: false,
      supplier: 'standard', orderBudget: Math.round(t.traffic * 450 * CONV_MODEL.basket), discountRate: 0.3,
      reputation: 50, satisfaction: 60, cleanliness: 90, competition: a.competition, effects: [],
      today: emptyDay(this.day), history: [], cum: { rev: 0, profit: 0, cust: 0 }, lastQueue: 1, lastRestock: 1,
    };
    if (opts.estateId != null) st.estateId = opts.estateId;
    st.contract = contract;
    if (loan && loan.principal > 0) st.loan = { bal: loan.principal, rate: loan.rate, pay: loan.pay, orig: loan.principal };
    this.autoAssortment(st);
    this.setDefaultTargets(st);
    this.c.stores.push(st);
    this.c.stats.opened++;
    this.refreshCandidates(st);
    if (opts.manager) {
      // 店長は朝昼シフトに入るので、その分のアルバイトは減らす
      this.hireManager(st, true);
    }
    if (opts.hireStaff && !t.unmanned) {
      const need = this.recommendedStaff(type, area);
      if (opts.manager && need[0] > 1) need[0]--;
      else if (opts.manager && need[0] === 1) need[0] = 0;
      need.forEach((n, shift) => {
        for (let i = 0; i < n; i++) {
          const cand = this.makeCandidate('part');
          const sf = this.hireCandidate(st, cand, true);
          if (sf) sf.shifts = SHIFTS.map((_, k) => k === shift);
        }
      });
    }
    if (opts.initialStock) this.orderToTargets(st, false, 'standard', Infinity);
    this.alert(st.id, `${st.name}（${t.name}・${a.name}）を開店しました`, 'pos');
    return { ok: true, store: st };
  }

  /** 品揃えの初期値：設備容量の範囲で人気順に */
  autoAssortment(st: Store) {
    const order = PRODUCTS.map((p, i) => ({ i, w: p.pop * CAT_MAP[p.cat].units })).sort((a, b) => b.w - a.w);
    for (const { i } of order) {
      const z = CAT_MAP[PRODUCTS[i].cat].zone;
      if (!this.sellable(st, i)) continue;
      if (this.zoneUsed(st, z) < this.zoneCap(st, z)) st.prods[i].carry = true;
    }
  }

  setDefaultTargets(st: Store) {
    st.prods.forEach((ps, i) => {
      const max = this.maxStock(st, i);
      const life = CAT_MAP[PRODUCTS[i].cat].life;
      const est = this.estDailyDemand(st, i);
      const cover = life <= 1 ? 1.0 : life <= 3 ? 1.4 : 2.5;
      ps.target = Math.max(2, Math.min(max, Math.round(est * cover)));
      ps.min = Math.max(1, Math.round(ps.target * 0.4));
    });
  }

  /** 商品の1日あたりの需要見込み（直近販売実績があればそれを使う） */
  estDailyDemand(st: Store, pi: number): number {
    const ps = st.prods[pi];
    const model = this.modelDemand(st, pi);
    if (ps.recent.length >= 2) {
      const avg = ps.recent.reduce((a, b) => a + b, 0) / ps.recent.length;
      // 欠品していた日は実需要より販売数が少ないので上方修正
      return Math.max(avg * (1 + 0.8 * (ps.short ?? 0)), model * 0.6);
    }
    return model;
  }

  /** 立地と品ぞろえから見積もった需要 */
  modelDemand(st: Store, pi: number): number {
    const t = TYPE_MAP[st.type], a = AREA_MAP[st.area];
    const cust = t.traffic * a.traffic * (1 - st.competition);
    const p = PRODUCTS[pi];
    const cat = CAT_MAP[p.cat];
    let aff = 0;
    for (const [k, v] of Object.entries(a.mix)) aff += (v as number) * (cat.seg[k as SegmentId] ?? 1);
    const sameCat = PRODUCTS.filter((x, i) => x.cat === p.cat && st.prods[i].carry && this.sellable(st, i));
    const popSum = sameCat.reduce((x, y) => x + y.pop, 0) || p.pop;
    return cust * cat.units * aff * (p.pop / popSum) * Math.pow(Math.min(1, popSum / PRODUCTS.filter((x) => x.cat === p.cat).reduce((x, y) => x + y.pop, 0)), 0.6) * cat.season[season(this.day)];
  }

  setCarry(st: Store, pi: number, on: boolean): string | null {
    const ps = st.prods[pi];
    if (on && !ps.carry) {
      if (!this.sellable(st, pi)) return '必要な設備がないか、この店舗・季節では扱えない商品です';
      const z = CAT_MAP[PRODUCTS[pi].cat].zone;
      if (this.zoneUsed(st, z) >= this.zoneCap(st, z)) return '売場（棚・冷蔵庫など）の空きがありません。設備を増やしてください';
    }
    ps.carry = on;
    if (on && ps.target === 0) { const est = this.estDailyDemand(st, pi); ps.target = Math.max(2, Math.min(this.maxStock(st, pi), Math.round(est * 1.5))); ps.min = Math.max(1, Math.round(ps.target * 0.4)); }
    return null;
  }

  setPrice(st: Store, pi: number, price: number) {
    const ref = this.refPrice(pi);
    st.prods[pi].price = Math.max(Math.round(ref * 0.5), Math.min(Math.round(ref * 3), Math.round(price)));
  }

  // ===== 仕入れ =====
  /** 発注。items: [商品index, 数量] */
  order(st: Store, items: [number, number][], supplier: SupplierId, auto = false): { ok: boolean; error?: string; total?: number } {
    const lines: { p: number; q: number; cost: number }[] = [];
    let total = 0;
    for (const [pi, q0] of items) {
      if (!(q0 > 0) || !Number.isInteger(q0)) continue;
      if (!this.sellable(st, pi)) continue;
      const room = this.maxStock(st, pi) - this.stockOf(st.prods[pi]) - this.inTransit(st, pi);
      const q = Math.min(q0, Math.max(0, room));
      if (q <= 0) continue;
      const cost = this.unitCost(pi, supplier, q);
      lines.push({ p: pi, q, cost });
      total += cost * q;
    }
    if (!lines.length) return { ok: false, error: '発注できる商品がありません（在庫上限・取り扱い条件を確認してください）' };
    const fee = this.logisticsFee(st);
    total = Math.round(total);
    if (!this.h.bizSpend(total + fee)) {
      // 自動発注は「掛け仕入れ」：現金が足りなくても、チェーンの売上7日分までは後払いで仕入れる（在庫切れ→売上ゼロ→赤字の悪循環を防ぐ）
      if (!auto || this.c.arrears + total + fee > this.creditLimit()) return { ok: false, error: `仕入れ代金 ${(total + fee).toLocaleString()}円 が不足しています` };
      this.h.bizPay(total + fee);
    }
    st.today.logi += fee;
    const sup = SUPPLIERS.find((x) => x.id === supplier)!;
    let ticks: number = sup.ticks;
    if (this.c.logistics) ticks = Math.max(1, Math.ceil(ticks / 2));
    const delayed = this.r.next() < sup.delayRisk || st.effects.some((e) => e.kind === 'delay' && e.until >= this.day);
    if (delayed) ticks += 4;
    const id = this.c.nextId++;
    this.c.deliveries.push({ id, storeId: st.id, arrive: this.h.s.tick + ticks, items: lines, total, supplier });
    this.c.orders.unshift({ id, tick: this.h.s.tick, storeId: st.id, items: lines.reduce((a, l) => a + l.q, 0), total: total + fee, supplier, auto, status: delayed ? 'delayed' : 'transit' });
    if (this.c.orders.length > 200) this.c.orders.length = 200;
    return { ok: true, total: total + fee };
  }

  /** 目標在庫まで発注（自動発注・初期在庫用） */
  orderToTargets(st: Store, auto: boolean, supplier: SupplierId, budget: number, onlyBelowMin = true, freshOnly = false) {
    const items: [number, number][] = [];
    let est = 0;
    st.prods.forEach((ps, i) => {
      if (!ps.carry || !this.sellable(st, i)) return;
      if (freshOnly && CAT_MAP[PRODUCTS[i].cat].life > 3) return;
      const pos = this.stockOf(ps) + this.inTransit(st, i);
      if (onlyBelowMin && pos >= ps.min && pos > 0) return;
      const q = Math.max(0, ps.target - pos);
      if (q <= 0) return;
      const c = this.unitCost(i, supplier, q) * q;
      if (est + c > budget) return;
      est += c;
      items.push([i, q]);
    });
    if (items.length) return this.order(st, items, supplier, auto);
    return { ok: false };
  }

  private receive(tick: number) {
    const c = this.c;
    if (!c.deliveries.length) return;
    const day = dayOf(tick);
    const keep = [];
    for (const d of c.deliveries) {
      if (d.arrive > tick) { keep.push(d); continue; }
      const st = this.store(d.storeId);
      if (st) {
        for (const it of d.items) {
          const life = CAT_MAP[PRODUCTS[it.p].cat].life;
          st.prods[it.p].lots.push({ q: it.q, exp: day + (life <= 3 ? life - 1 : life), cost: it.cost });
        }
        if (this.viewStore === st.id && this.visual) this.visual.trucks++;
      }
      const log = c.orders.find((o) => o.id === d.id);
      if (log) log.status = 'done';
    }
    c.deliveries = keep;
  }

  disposeExpired(st: Store, pi: number) {
    const ps = st.prods[pi];
    const day = this.day;
    let q = 0, cost = 0;
    ps.lots = ps.lots.filter((l) => { if (l.exp <= day) { q += l.q; cost += l.q * l.cost; return false; } return true; });
    ps.wasted += q;
    st.today.waste += cost;
    return { q, cost };
  }

  // ===== 従業員 =====
  private randomName() { return `${pick(this.r, STAFF_NAMES_FAMILY)} ${pick(this.r, STAFF_NAMES_GIVEN)}`; }
  /** 店長の日給は店舗の規模で変わる（小型店はオーナー店長並みの水準） */
  managerWage(type: StoreTypeId): number {
    const k = { small: 0.5, standard: 0.8, large: 1, urban: 1.2, luxury: 1.3, unmanned: 0.9, ai: 1.1 }[type];
    return Math.round((ROLE_MAP.manager.wage * k * this.c.wageLevel) / 100) * 100;
  }

  /** 従業員を店長に任命する（既存の店長は副店長になる） */
  appoint(st: Store, staffId: number): { ok: boolean; error?: string } {
    const sf = st.staff.find((x) => x.id === staffId);
    if (!sf) return { ok: false, error: '従業員が見つかりません' };
    if (sf.role === 'manager') return { ok: false, error: 'すでに店長です' };
    for (const m of st.staff) if (m.role === 'manager') { m.role = 'sub'; m.shifts = [true, false, false]; }
    sf.role = 'manager';
    sf.wage = Math.max(sf.wage, this.managerWage(st.type));
    sf.shifts = [true, false, false];
    sf.morale = Math.min(100, sf.morale + 20);
    st.delegated = true;
    st.autoOrder = true;
    this.forecastTargets(st, true);
    return { ok: true };
  }

  /** 店長を新しく雇って任命する（候補にいなければ採用市場から） */
  hireManager(st: Store, free = false): { ok: boolean; error?: string } {
    if (st.staff.some((x) => x.role === 'manager')) return { ok: false, error: 'すでに店長がいます' };
    const cand = st.candidates.find((x) => x.role === 'manager') ?? this.makeCandidate('manager');
    cand.wage = this.managerWage(st.type);
    const sf = this.hireCandidate(st, cand, free);
    if (!sf) return { ok: false, error: '採用費が不足しているか、人数が上限です' };
    st.delegated = true;
    st.autoOrder = true;
    this.forecastTargets(st, true);
    return { ok: true };
  }

  makeCandidate(role: RoleId): Candidate {
    const base = ROLE_MAP[role];
    const lv = role === 'part' ? 1 + randInt(this.r, 2) : role === 'full' ? 3 + randInt(this.r, 2) : role === 'veteran' ? 5 + randInt(this.r, 2) : role === 'sub' ? 6 + randInt(this.r, 2) : 8 + randInt(this.r, 2);
    const q = 0.85 + this.r.next() * 0.35;
    return {
      id: this.c.nextId++, name: this.randomName(), role, level: lv,
      speed: Math.round(base.speed * q * 100) / 100, service: Math.round(base.service * (0.85 + this.r.next() * 0.35) * 100) / 100,
      wage: Math.round((base.wage * (0.9 + q * 0.15) * this.c.wageLevel) / 100) * 100,
    };
  }
  refreshCandidates(st: Store) {
    const lv = this.hqLevel();
    const roles: RoleId[] = ['part', 'part', 'full', 'veteran', 'manager'];
    if (lv >= 2) roles.push('sub');
    st.candidates = roles.map((r) => this.makeCandidate(r));
  }
  hireCandidate(st: Store, cand: Candidate, free = false): Staff | null {
    if (TYPE_MAP[st.type].unmanned && cand.role !== 'manager') return null;
    if (cand.role === 'manager' && st.staff.some((x) => x.role === 'manager')) return null;
    if (cand.role === 'manager') cand.wage = Math.max(cand.wage, this.managerWage(st.type));
    if (st.staff.length >= 24) return null;
    const fee = Math.round(8_000 * this.c.wageLevel);
    if (!free && !this.h.bizSpend(fee)) return null;
    if (!free) st.today.other += fee;
    const sf: Staff = {
      id: cand.id, name: cand.name, role: cand.role, wage: cand.wage, level: cand.level, exp: 0, speed: cand.speed, service: cand.service,
      fatigue: 10, morale: 65, shifts: [false, false, false], hiredDay: this.day,
    };
    if (cand.role === 'manager') { sf.shifts = [true, false, false]; st.delegated = true; }
    st.staff.push(sf);
    st.candidates = st.candidates.filter((x) => x.id !== cand.id);
    return sf;
  }
  fire(st: Store, staffId: number) {
    const sf = st.staff.find((x) => x.id === staffId);
    if (!sf) return;
    const sev = sf.wage * 3;
    this.h.bizPay(sev);
    st.today.other += sev;
    st.staff = st.staff.filter((x) => x !== sf);
    if (!st.staff.some((x) => x.role === 'manager')) st.delegated = false;
  }
  raise(st: Store, staffId: number): boolean {
    const sf = st.staff.find((x) => x.id === staffId);
    if (!sf) return false;
    sf.wage = Math.round((sf.wage * 1.08) / 100) * 100;
    sf.morale = Math.min(100, sf.morale + 22);
    return true;
  }
  train(st: Store, staffId: number): { ok: boolean; error?: string } {
    const sf = st.staff.find((x) => x.id === staffId);
    if (!sf) return { ok: false };
    const cost = Math.round(18_000 * this.c.wageLevel);
    if (!this.h.bizSpend(cost)) return { ok: false, error: '研修費が不足しています' };
    st.today.other += cost;
    sf.service = Math.min(2.2, Math.round((sf.service + 0.08) * 100) / 100);
    sf.speed = Math.min(2.2, Math.round((sf.speed + 0.05) * 100) / 100);
    sf.exp += 6;
    sf.fatigue = Math.min(100, sf.fatigue + 8);
    return { ok: true };
  }
  promote(st: Store, staffId: number): { ok: boolean; error?: string } {
    const sf = st.staff.find((x) => x.id === staffId);
    if (!sf) return { ok: false };
    const r = ROLE_MAP[sf.role];
    if (!r.promoteTo) return { ok: false, error: 'これ以上昇進できません' };
    if (sf.level < (r.promoteLevel ?? 99)) return { ok: false, error: `レベル${r.promoteLevel}以上で昇進できます` };
    if (r.promoteTo === 'manager') return this.appoint(st, staffId);
    const next = ROLE_MAP[r.promoteTo];
    sf.role = next.id;
    sf.wage = Math.max(sf.wage, Math.round((next.wage * this.c.wageLevel) / 100) * 100);
    sf.speed = Math.max(sf.speed, next.speed * 0.95);
    sf.service = Math.max(sf.service, next.service * 0.95);
    sf.morale = Math.min(100, sf.morale + 15);
    if (next.id === 'manager') st.delegated = true;
    return { ok: true };
  }
  hireAreaManager(): { ok: boolean; error?: string } {
    if (!this.unlocked('areaManager')) return { ok: false, error: '本部レベル3で解放されます' };
    const cost = Math.round(50_000 * this.c.wageLevel);
    if (!this.h.bizSpend(cost)) return { ok: false, error: '採用費が不足しています' };
    const cand = this.makeCandidate('veteran');
    this.c.areaManagers.push({ id: cand.id, name: cand.name, role: 'area', wage: Math.round(ROLE_MAP.area.wage * this.c.wageLevel), level: 8, exp: 0, speed: 1, service: 1, fatigue: 0, morale: 70, shifts: [true, true, true], hiredDay: this.day });
    return { ok: true };
  }
  /** 同じエリアに自社店舗が多いと客を奪い合う */
  cannibal(st: Store): number {
    let n = 0;
    for (const o of this.c.stores) if (o !== st && o.area === st.area && o.open) n++;
    return Math.min(0.3, n * 0.035);
  }
  /** 本部の管理能力を超えた店舗数 */
  overSpan(): number { return Math.max(0, this.c.stores.length - (5 + this.c.areaManagers.length * AREA_MANAGER_SPAN)); }
  /** 本部経費（店舗数に応じて増える） */
  hqOverhead(): number { const n = this.c.stores.filter((st) => st.open).length; return n <= 1 ? 0 : Math.round(2_500 * Math.pow(n - 1, 1.25) * this.c.priceLevel); }
  hasManager(st: Store) { return st.staff.some((x) => x.role === 'manager' && !x.absentToday); }
  areaCovered(st: Store) { const idx = this.c.stores.indexOf(st); return idx >= 0 && idx < this.c.areaManagers.length * AREA_MANAGER_SPAN; }

  /** シフトごとの実働力（スピード×疲労） */
  workforce(st: Store, shift: number): number {
    let w = 0;
    const area = this.areaCovered(st) ? 1.05 : 1;
    const hasSub = st.staff.some((x) => x.role === 'sub' && !x.absentToday);
    for (const sf of st.staff) {
      if (!sf.shifts[shift] || sf.absentToday) continue;
      const fat = sf.fatigue > 70 ? 1 - (sf.fatigue - 70) / 100 : 1;
      w += sf.speed * fat;
    }
    const extra = st.effects.filter((e) => e.kind === 'staff' && e.until >= this.day).reduce((a, e) => a + e.mult, 0);
    const span = this.overSpan() > 0 ? 0.85 : 1;
    let wf = 1;
    for (const e of st.effects) if (e.kind === 'wf' && e.until >= this.day) wf *= e.mult;
    return (w * wf * this.chainMult('labor') + extra) * area * span * (hasSub ? 1.04 : 1);
  }

  autoShift(st: Store) {
    if (TYPE_MAP[st.type].unmanned) return;
    const need = this.shiftNeed(st);
    const pol = st.policy;
    const mult = pol === 'sales' ? 1.15 : pol === 'profit' ? 0.9 : 1;
    const avail = st.staff.filter((x) => x.role !== 'manager').sort((a, b) => a.fatigue - b.fatigue);
    for (const sf of avail) sf.shifts = [false, false, false];
    const covered = [0, 0, 0];
    const target = need.map((n) => n * mult);
    // 1人1シフトを基本に、不足するシフトから埋める
    for (const sf of avail) {
      let best = -1, gap = 0;
      for (let k = 0; k < 3; k++) { const g = target[k] - covered[k]; if (g > gap) { gap = g; best = k; } }
      if (best < 0) best = covered.indexOf(Math.min(...covered));
      sf.shifts[best] = true;
      covered[best] += sf.speed;
    }
    // まだ足りなければ疲労の少ない人に2シフト目
    for (let k = 0; k < 3; k++) {
      for (const sf of avail) {
        if (covered[k] >= target[k] - 0.3) break;
        if (sf.shifts[k] || sf.fatigue > 45 || sf.shifts.filter(Boolean).length >= 2) continue;
        sf.shifts[k] = true; covered[k] += sf.speed;
      }
    }
  }

  /** シフトごとの必要人数（直近の来店実績から） */
  shiftNeed(st: Store): number[] {
    const hist = st.history.slice(-5);
    const t = TYPE_MAP[st.type];
    const a = AREA_MAP[st.area];
    const daily = hist.length ? hist.reduce((x, r) => x + r.cust + r.lost, 0) / hist.length : t.traffic * a.traffic * (1 - st.competition);
    const selfCap = this.lvl(st, 'selfreg') * 70;
    const bots = this.lvl(st, 'restockbot') * 0.8;
    const regs = Math.max(1, this.lvl(st, 'register'));
    return SHIFTS.map((sh) => {
      const peak = Math.max(...sh.slots.map((k) => a.slot[k])) * daily;
      // レジの台数以上に人を置いても会計は速くならない
      const reg = Math.min(regs, Math.max(0, peak - Math.min(selfCap, peak * 0.45)) / CONV_MODEL.regCap);
      return Math.max(1, reg + Math.max(0, peak / CONV_MODEL.restock - bots));
    });
  }

  // ===== 1ティック（3時間）の営業 =====
  tick() {
    const s = this.h.s;
    const tick = s.tick;
    const slot = tick % TICKS_PER_DAY;
    this.visual = this.viewStore !== null ? { storeId: this.viewStore, slot, customers: 0, lost: 0, baskets: [], trucks: 0, revenue: 0 } : null;
    this.receive(tick);
    // 昼の追加便：日配品だけ自動発注を再チェック
    if (slot === 4) for (const st of this.c.stores) if (st.open && this.autoOrdering(st)) this.orderToTargets(st, true, st.supplier, st.orderBudget * 0.5, true, true);
    let income = 0;
    for (const st of this.c.stores) if (st.open) income += this.sell(st, slot);
    if (income > 0) this.h.bizIncome(income);
  }

  private trafficMult(st: Store): number {
    const day = this.day;
    const a = AREA_MAP[st.area];
    const e = this.h.s.economy;
    const sea = season(day);
    let m = 1;
    m *= a.weekday[weekday(day)];
    m *= 1 + a.seasonVar * [0.05, 0.45, 0.15, -0.45][sea];
    if (a.tourism && this.c.tourismBoomUntil >= day) m *= 1.35;
    const ac = this.lvl(st, 'ac');
    const w = this.c.weather;
    const wf = { sunny: 1.03, cloudy: 1, rain: 0.9, heat: 0.93 + 0.03 * Math.min(2, ac), cold: 0.94 + 0.03 * Math.min(2, ac), typhoon: 0.55, snow: 0.75 }[w];
    m *= wf;
    m *= 1 + (e.gdp - 2) * 0.025 + e.sentiment * 0.04;
    m *= 0.7 + 0.6 * (st.reputation / 100);
    m *= 1 - Math.min(0.5, st.competition + this.cannibal(st));
    m *= 1 + 0.04 * this.lvl(st, 'atm') + 0.02 * this.lvl(st, 'copier');
    m *= 1 + 0.05 * this.lvl(st, 'signage') + 0.03 * this.lvl(st, 'locker') + this.lvl(st, 'parking') * a.parking * 0.07;
    for (const ef of st.effects) if (ef.kind === 'traffic' && ef.until >= day) m *= ef.mult;
    // 新規開店効果（オープン直後は物珍しさで客が多い）
    const age = day - st.openedDay;
    if (age < OPENING_DAYS) m *= 1 + 0.3 * (1 - age / OPENING_DAYS);
    m *= estateHooks.trafficFor?.(this.h.s, st) ?? 1;
    m *= eventTraffic(this.h.s, day);
    m *= this.chainMult('traffic');
    const wfx = worldFx(this.h.s);
    if (wfx) { m *= wfx.traffic; if (a.tourism || st.area === 'station' || st.area === 'downtown') m *= a.tourism ? wfx.tourist : 1 + (wfx.tourist - 1) * 0.35; }
    return m;
  }

  /** 品ぞろえ率（人気で加重） */
  assortment(st: Store): number {
    let have = 0, all = 0;
    st.prods.forEach((ps, i) => {
      if (!this.sellable(st, i)) return;
      const w = PRODUCTS[i].pop * CAT_MAP[PRODUCTS[i].cat].units;
      all += w;
      if (ps.carry && ps.lots.length) have += w;
    });
    return all ? have / all : 0;
  }

  private sell(st: Store, slot: number): number {
    const r = this.r;
    const day = this.day;
    const t = TYPE_MAP[st.type];
    const a = AREA_MAP[st.area];
    const cover = this.assortment(st);
    const expect = t.traffic * a.traffic * this.denseFit(st.type, st.area) * a.slot[slot] * this.trafficMult(st) * (0.7 + 0.3 * cover);
    const arrivals = poisson(r, expect);
    // 処理能力
    const shift = SLOT_SHIFT[slot];
    const W = t.unmanned ? 0 : this.workforce(st, shift);
    const regs = this.lvl(st, 'register');
    const selfCap = this.lvl(st, 'selfreg') * 70;
    const manned = Math.min(regs, W);
    const selfServed = Math.min(selfCap, arrivals * (manned >= 1 ? 0.45 : 1));
    const rest = arrivals - selfServed;
    const layoutF = st.layout === 'impulse' ? 0.95 : 1;
    const staffCap = manned * CONV_MODEL.regCap * layoutF;
    const ratio = rest > 0 ? Math.min(1, staffCap / rest) : 1;
    const lost = Math.round(rest * (1 - ratio) * 0.75);
    const served = Math.max(0, arrivals - lost);
    const used = rest > 0 ? Math.min(W, rest / CONV_MODEL.regCap) : 0;
    const spare = Math.max(0, W - used) + this.lvl(st, 'restockbot') * 0.8;
    const restockNeed = arrivals / CONV_MODEL.restock;
    const restock = restockNeed > 0 ? Math.min(1, spare / restockNeed) : 1;
    st.lastQueue = st.lastQueue * 0.7 + ratio * 0.3;
    st.lastRestock = st.lastRestock * 0.7 + restock * 0.3;
    st.cleanliness = Math.max(0, Math.min(100, st.cleanliness - served * 0.012 * (st.layout === 'loop' ? 1.1 : 1) + spare * 1.6 + this.lvl(st, 'cleanbot') * 3));
    const avail = 0.65 + 0.35 * restock;

    // 客層ミックス
    const mixEntries = Object.entries(a.mix) as [SegmentId, number][];
    let segUnits = 0;
    for (const [k, v] of mixEntries) segUnits += v * SEGMENTS[SEG_INDEX[k]].units / 2.2;
    let priceSens = 0;
    for (const [k, v] of mixEntries) priceSens += v * SEGMENTS[SEG_INDEX[k]].priceSens;

    const sea = season(day);
    const w = this.c.weather;
    const e = this.h.s.economy;
    const sold: { p: number; q: number; amount: number }[] = [];
    let revenue = 0, cogs = 0, units = 0;
    for (const cat of CATEGORIES) {
      let aff = 0;
      for (const [k, v] of mixEntries) aff += v * (cat.seg[k] ?? 1);
      let catMult = cat.units * aff * segUnits * cat.slot[slot] / 1.0 * cat.season[sea] * (cat.weather[w] ?? 1);
      if (cat.id === 'coffee') catMult *= 1 + 0.15 * (this.lvl(st, 'coffee') - 1);
      if (cat.id === 'hotsnack') catMult *= 1 + 0.15 * (this.lvl(st, 'hotsnack') - 1);
      if (st.layout === 'loop') catMult *= 1.04;
      if (st.layout === 'impulse' && (cat.id === 'snack' || cat.id === 'sweets' || cat.id === 'hotsnack')) catMult *= 1.1;
      if (cat.premium || cat.id === 'sweets') catMult *= Math.max(0.5, 1 + (e.gdp - 2) * 0.08 + e.sentiment * 0.05);
      if (this.c.pb.includes(cat.id)) catMult *= 1.05;
      if (EATIN_CATS.includes(cat.id)) catMult *= 1 + 0.08 * this.lvl(st, 'eatin');
      for (const ef of st.effects) if (ef.kind === 'cat' && ef.cat === cat.id && ef.until >= day) catMult *= ef.mult;
      if (catMult <= 0) continue;
      // カテゴリ内の商品
      let popAll = 0, popAvail = 0;
      const cand: { i: number; w: number; near: number; stock: number }[] = [];
      for (let i = 0; i < PRODUCTS.length; i++) {
        const p = PRODUCTS[i];
        if (p.cat !== cat.id) continue;
        if (p.season !== undefined && p.season !== sea) continue;
        popAll += p.pop;
        const ps = st.prods[i];
        if (!ps.carry || !this.sellable(st, i)) continue;
        let stock = 0, near = 0;
        for (const l of ps.lots) { stock += l.q; if (l.exp <= day && slot >= 6) near += l.q; }
        if (stock <= 0) continue;
        const ratioP = ps.price / this.refPrice(i);
        const pf = Math.pow(ratioP, -cat.elasticity * priceSens * 1.1);
        let wgt = p.pop * pf;
        for (const ef of st.effects) if (ef.kind === 'prod' && ef.prod === i && ef.until >= day) wgt *= ef.mult;
        popAvail += p.pop;
        cand.push({ i, w: wgt, near, stock });
      }
      if (!cand.length || popAll <= 0) continue;
      const scale = Math.pow(popAvail / popAll, 0.6);
      let wSum = 0;
      for (const x of cand) wSum += x.w;
      // 価格が高いとカテゴリ全体の需要も下がる（加重平均の価格係数）
      const popSumAvail = cand.reduce((s2, x) => s2 + PRODUCTS[x.i].pop, 0);
      const priceF = wSum / popSumAvail;
      for (const x of cand) {
        const ps = st.prods[x.i];
        let lambda = served * catMult * scale * (x.w / wSum) * Math.min(1.25, priceF) * avail * (cat.premium ? t.ticket : Math.pow(t.ticket, 0.8)) * CONV_MODEL.basket;
        const discount = (st.autoDiscount || st.discountRate > 0) && x.near > 0 ? st.discountRate : 0;
        if (discount > 0) lambda += Math.min(x.near, lambda * discount * 2.5);
        let q = Math.min(x.stock, poisson(r, lambda));
        if (q <= 0) continue;
        // 古い在庫から販売（期限当日分は値引き価格）
        let amt = 0, c = 0, left = q;
        for (const l of ps.lots) {
          if (left <= 0) break;
          const take = Math.min(l.q, left);
          const unitPrice = l.exp <= day && slot >= 6 && discount > 0 ? ps.price * (1 - discount) : ps.price;
          amt += take * unitPrice; c += take * l.cost;
          l.q -= take; left -= take;
        }
        ps.lots = ps.lots.filter((l) => l.q > 0);
        amt = Math.round(amt);
        ps.soldToday += q; ps.sold += q; ps.revenue += amt; ps.profit += amt - c;
        revenue += amt; cogs += c; units += q;
        sold.push({ p: x.i, q, amount: amt });
      }
    }
    // 高級店は客単価が高い（高級食品以外の単価には反映しない代わりに来店1人あたりの点数を補正）
    const rec = st.today;
    rec.rev += revenue; rec.cogs += cogs; rec.units += units; rec.cust += served; rec.lost += lost; rec.slots[slot] += revenue;
    st.cum.rev += revenue; st.cum.cust += served;
    if (this.visual && this.visual.storeId === st.id) this.buildBaskets(st, served, lost, sold, revenue);
    return revenue;
  }

  /** 実際の販売結果を来店客のかごに分解（描画用） */
  private buildBaskets(st: Store, served: number, lost: number, sold: { p: number; q: number; amount: number }[], revenue: number) {
    const v = this.visual!;
    v.customers = served; v.lost = lost; v.revenue = revenue;
    const n = Math.min(14, served);
    if (n <= 0) return;
    const a = AREA_MAP[st.area];
    const segs = Object.entries(a.mix) as [SegmentId, number][];
    const baskets: Basket[] = Array.from({ length: n }, () => {
      let x = this.r.next(), seg: SegmentId = segs[0][0];
      for (const [k, w] of segs) { x -= w; if (x < 0) { seg = k; break; } }
      return { seg, items: [], amount: 0 };
    });
    // 実際に売れた単位を代表客に割り当てる（全体の一部）。金額は実売の単価
    const share = n / served;
    let k = 0;
    for (const s of sold) {
      const units = Math.max(this.r.next() < s.q * share ? 1 : 0, Math.round(s.q * share));
      const unit = s.amount / s.q;
      for (let u = 0; u < units; u++) {
        const b = baskets[k % n];
        b.items.push(s.p); b.amount += Math.round(unit);
        k++;
      }
    }
    v.baskets = baskets.filter((b) => b.items.length > 0);
  }

  // ===== 日次処理 =====
  /** 前日を締めて新しい日を始める */
  closeDay() {
    const c = this.c;
    const day = this.day; // 新しい日
    const prevDay = day - 1;
    const chain = emptyDay(prevDay);
    const monthEnd = day % 20 === 0;
    // 経済連動
    const e = this.h.s.economy;
    c.priceLevel *= 1 + Math.max(-1, e.inflation) / 100 / 240;
    c.wageLevel *= 1 + (Math.max(0, e.inflation) * 0.8 + 0.4) / 100 / 240;
    for (const st of c.stores) {
      const rec = st.today;
      if (st.open) this.dailyCosts(st, rec);
      else { const rent = this.rentOf(st) * 0.5; this.h.bizPay(rent); rec.rent += rent; }
      let wasteToday = 0;
      // 廃棄（期限切れ）
      st.prods.forEach((ps, i) => {
        let q = 0, cost = 0;
        ps.lots = ps.lots.filter((l) => { if (l.exp < day) { q += l.q; cost += l.q * l.cost; return false; } return true; });
        if (q) { ps.wasted += q; rec.waste += cost; wasteToday += cost; }
        const oos = ps.carry && this.stockOf(ps) === 0 ? 1 : 0;
        ps.short = (ps.short ?? 0) * 0.6 + oos * 0.4;
        ps.recent.push(ps.soldToday);
        if (ps.recent.length > 7) ps.recent.shift();
        ps.soldToday = 0;
      });
      // 廃棄の本部負担：期限切れの原価の一部を本部が補填する（損益には純額だけを計上＝二重に数えない）
      if (wasteToday > 0) {
        const sub = Math.round(wasteToday * this.contractOf(st).wasteHq);
        if (sub > 0) { this.h.bizIncome(sub); rec.waste -= sub; rec.hq = (rec.hq ?? 0) + sub; }
      }
      // 月末：開業ローンの返済（利息は費用、元本は現金の支出だけ）
      if (monthEnd && st.loan) {
        const interest = Math.round(st.loan.bal * st.loan.rate / 100 / 12);
        const prin = Math.min(st.loan.bal, st.loan.pay);
        this.h.bizPay(interest + prin);
        st.loan.bal -= prin;
        rec.int = (rec.int ?? 0) + interest; rec.prin = (rec.prin ?? 0) + prin;
        if (st.loan.bal <= 0) { delete st.loan; this.alert(st.id, `${st.name}：開業ローンを完済しました`, 'pos'); }
      }
      this.openingSupport(st, rec);
      this.updateSatisfaction(st, rec);
      rec.sat = st.satisfaction;
      st.history.push(rec);
      if (st.history.length > 120) st.history.shift();
      const op = netProfit(rec);
      st.cum.profit += op;
      addDay(chain, rec);
      this.lossWatch(st);
      st.today = emptyDay(day);
      this.staffDaily(st);
      st.effects = st.effects.filter((ef) => ef.until >= day);
      for (const [k, until] of Object.entries(st.broken)) if ((until as number) <= day) delete st.broken[k as EquipId];
      st.competition = Math.max(AREA_MAP[st.area].competition, st.competition - 0.0007);
      this.indexPrices(st);
    }
    // 本部経費（エリアマネージャー・本部管理費）
    for (const am of c.areaManagers) { this.h.bizPay(am.wage); chain.wages += am.wage; }
    const hq = this.hqOverhead();
    if (hq) { this.h.bizPay(hq); chain.other += hq; }
    // フランチャイズのロイヤリティ
    if (c.franchises.length) {
      const avgSat = c.stores.length ? c.stores.reduce((a, s) => a + s.reputation, 0) / c.stores.length : 50;
      let roy = 0;
      for (const f of c.franchises) {
        const sales = f.dailySales * (0.8 + avgSat / 250) * (1 + (e.gdp - 2) * 0.03) * c.priceLevel * (0.9 + this.r.next() * 0.2);
        roy += sales * 0.04;
      }
      roy = Math.round(roy);
      this.h.bizIncome(roy);
      chain.income += roy;
    }
    chain.sat = c.stores.length ? c.stores.reduce((a, s) => a + s.satisfaction, 0) / c.stores.length : 0;
    // 月末：事業の利益にかかる税金（その月の税引前利益−利息が黒字のときだけ。赤字は翌月以降に繰り越して差し引く）
    // 法人化していれば会社が法人税を払う（ここでは払わない）
    if (monthEnd && !c.corp && (c.stores.length || c.franchises.length)) {
      let pre = netProfit(chain) - (chain.int ?? 0);
      for (const r of c.chainHistory) if (r.d >= day - 20 && r.d < prevDay) pre += netProfit(r) - (r.int ?? 0);
      const carry = c.lossCarry ?? 0;
      const base = pre - carry;
      if (base > 0) {
        const tax = Math.round(base * CONV_MODEL.taxRate);
        c.lossCarry = 0;
        if (tax > 0) { this.h.bizPay(tax); chain.tax = (chain.tax ?? 0) + tax; }
      } else c.lossCarry = -base;
    }
    if (c.stores.length || c.franchises.length) {
      c.chainHistory.push(chain);
      if (c.chainHistory.length > 720) c.chainHistory.shift();
      const op = netProfit(chain);
      c.cumOpProfit += op;
      const st = this.h.s.stats;
      if (op > 0) st.cumProfit += op; else st.cumLoss += -op;
    }
    this.distressGuard();
    // 新しい日の準備
    const lvBefore = (c as any)._lv ?? this.hqLevel();
    this.newWeather();
    this.macroEvents();
    this.chainEvents();
    if (c.chainFx?.length) c.chainFx = c.chainFx.filter((f) => f.until >= day);
    // 全店一括の価格設定も、推奨売価の改定に合わせて動かす
    if (c.globalLv === undefined) c.globalLv = c.priceLevel;
    else if (Math.abs(c.priceLevel / c.globalLv - 1) >= 0.02) { const k = c.priceLevel / c.globalLv; for (const id of Object.keys(c.globalPrice)) c.globalPrice[id] = Math.max(1, Math.round(c.globalPrice[id] * k)); c.globalLv = c.priceLevel; }
    for (const st of c.stores) {
      if (!st.open) continue;
      this.autoManage(st);
      this.autoCampaign(st);
      this.storeEvents(st);
      this.storeEvents2(st);
      this.stockAlerts(st);
      if (this.r.next() < 0.34) this.refreshCandidates(st);
    }
    this.expireDecisions();
    const lv = this.hqLevel();
    if (lv > lvBefore) {
      const L = HQ_LEVELS[lv - 1];
      this.h.notify(`本部レベル${lv}「${L.name}」に昇格：${L.unlocks.join('・')}が解放されました`, 'gold');
    }
    (c as any)._lv = lv;
  }

  /** 開業支援（最低保証）：開店から一定期間は、赤字分と最低利益をメーカー協賛・出店支援金で補う */
  private openingSupport(st: Store, rec: DayRecord) {
    if (!st.open || rec.d - st.openedDay >= OPENING_DAYS) return;
    const floor = Math.max(2_000, rec.rev * 0.03);
    const net = netProfit(rec);
    if (net >= floor) return;
    const sup = Math.round(Math.min(floor - net, this.fixedCostPerDay(st) * 1.5 + rec.rev * 0.2));
    if (sup <= 0) return;
    this.h.bizIncome(sup);
    rec.income += sup;
    rec.sup = (rec.sup ?? 0) + sup;
    this.c.stats.support = (this.c.stats.support ?? 0) + sup;
  }
  supportDaysLeft(st: Store) { return Math.max(0, OPENING_DAYS - (this.day - st.openedDay)); }

  rentOf(st: Store) {
    const own = estateHooks.rentFor?.(this.h.s, st);
    if (own != null) return own;
    if (!this.contractOf(st).rent) return 0;
    return Math.round(TYPE_MAP[st.type].rentBase * AREA_MAP[st.area].rent * this.c.priceLevel); }
  /** 水道光熱費のうちオーナーが負担する額（本部負担分を除いた純額） */
  utilOf(st: Store) { return Math.round(this.utilGross(st) * (1 - this.contractOf(st).utilHq)); }
  /** 水道光熱費の総額（本部負担分を含む） */
  utilGross(st: Store) {
    const t = TYPE_MAP[st.type];
    const elec = 0.6 + 0.4 * (this.h.s.economy.oil / 100);
    const w = this.c.weather;
    const climate = w === 'heat' ? 1.18 : w === 'cold' || w === 'snow' ? 1.12 : 1;
    const eq = 1 + 0.04 * ((st.equip.fridge ?? 0) + (st.equip.freezer ?? 0)) + 0.05 * (st.equip.ac ?? 0);
    const solar = Math.max(0.4, 1 - 0.15 * this.lvl(st, 'solar'));
    return Math.round(t.utilBase * elec * climate * eq * solar * this.c.priceLevel);
  }
  maintOf(st: Store) {
    let m = 0;
    for (const [id, lv] of Object.entries(st.equip)) m += EQUIP_MAP[id as EquipId].cost * (lv as number) * 0.0009;
    return Math.round(m * this.c.priceLevel);
  }
  wagesOf(st: Store) {
    return this.wageDetail(st).total;
  }
  /** 人件費の内訳（地域の賃金水準と深夜勤務手当を含む） */
  wageDetail(st: Store) {
    const k = AREA_MAP[st.area].wage;
    let w = 0, night = 0;
    for (const sf of st.staff) {
      if (sf.role === 'manager' || sf.role === 'sub') { w += sf.wage * k; continue; }
      w += sf.wage * k * sf.shifts.filter(Boolean).length;
      if (sf.shifts[2]) night += sf.wage * k * CONV_MODEL.nightPremium;
    }
    return { total: Math.round(w + night), night: Math.round(night) };
  }
  depOf(st: Store) { return this.day - st.openedDay < CONV_MODEL.depDays ? Math.round((st.invest + st.equipInvest) * CONV_MODEL.depShare / CONV_MODEL.depDays) : 0; }
  fixedCostPerDay(st: Store) { return this.rentOf(st) + this.utilOf(st) + this.maintOf(st) + this.wagesOf(st); }

  private dailyCosts(st: Store, rec: DayRecord) {
    const rent = this.rentOf(st), util = this.utilOf(st), maint = this.maintOf(st);
    const wd = this.wageDetail(st), wages = wd.total;
    // 万引き
    const theftRate = AREA_MAP[st.area].theft * (TYPE_MAP[st.type].unmanned ? 1.8 : 1) * Math.pow(0.65, this.lvl(st, 'camera'));
    let theft = 0;
    for (const ps of st.prods) {
      if (!ps.lots.length) continue;
      const q = Math.min(this.stockOf(ps), poisson(this.r, ps.soldToday * theftRate));
      let left = q;
      for (const l of ps.lots) { if (left <= 0) break; const tk = Math.min(l.q, left); theft += tk * l.cost; l.q -= tk; left -= tk; }
      ps.lots = ps.lots.filter((l) => l.q > 0);
    }
    const locker = this.lvl(st, 'locker') * 1_500;
    // ATM・マルチコピー機の手数料収入
    const fees = Math.round(rec.cust * (0.03 * 110 * this.lvl(st, 'atm') + 0.015 * 80 * this.lvl(st, 'copier')) * this.c.priceLevel);
    this.h.bizPay(rent + util + maint + wages);
    if (locker + fees) this.h.bizIncome(locker + fees);
    rec.rent += rent; rec.util += util; rec.maint += maint; rec.wages += wages; rec.other += Math.round(theft); rec.income += locker + fees;
    rec.night = (rec.night ?? 0) + wd.night;
    rec.hq = (rec.hq ?? 0) + (this.utilGross(st) - util);
    // 宅配デリバリー：店頭売上の約6%を追加販売（原価62%・配達費18%）
    if (this.lvl(st, 'delivery') > 0 && rec.rev > 0) {
      const extra = Math.round(rec.rev * 0.06 * (0.8 + st.reputation / 250));
      const c2 = Math.round(extra * 0.62), fee = Math.round(extra * 0.18);
      this.h.bizIncome(extra); this.h.bizPay(c2 + fee);
      rec.rev += extra; rec.cogs += c2; rec.logi += fee;
    }
    // ---- 売上・売上総利益に連動する経費（v19） ----
    // 本部チャージ：売上総利益（売上−売れた商品の原価。廃棄は含めない）が基準。Cタイプは月間の累計に応じた段階制
    const gross = Math.max(0, rec.rev - rec.cogs);
    const month = Math.floor(rec.d / 20);
    if (st.mMonth !== month) { st.mMonth = month; st.mGross = 0; }
    const before = st.mGross ?? 0;
    const cid = st.contract ?? 'A';
    const roy = Math.round(this.chargeFor(cid, before + gross) - this.chargeFor(cid, before));
    st.mGross = before + gross;
    const size = Math.max(0.6, Math.min(3, TYPE_MAP[st.type].traffic / 480));
    const ads = Math.round(rec.rev * CONV_MODEL.adRate);
    const pay = Math.round(rec.rev * CONV_MODEL.cashlessShare * CONV_MODEL.cashlessFee);
    const misc = Math.round(rec.rev * (CONV_MODEL.miscRate + (TYPE_MAP[st.type].sysFee ?? 0)) + CONV_MODEL.miscFixed * size * this.c.priceLevel);
    this.h.bizPay(roy + ads + pay + misc);
    rec.roy = (rec.roy ?? 0) + roy; rec.ads = (rec.ads ?? 0) + ads; rec.fee = (rec.fee ?? 0) + pay; rec.misc = (rec.misc ?? 0) + misc;
    // 減価償却費は現金を払わない（店舗の簿価が同じ額だけ減る）
    rec.dep = (rec.dep ?? 0) + this.depOf(st);
  }

  private updateSatisfaction(st: Store, rec: DayRecord) {
    const queue = st.lastQueue;
    const clean = st.cleanliness / 100;
    const cover = this.assortment(st);
    let priceIdx = 0, n = 0;
    st.prods.forEach((ps, i) => { if (ps.carry) { priceIdx += ps.price / this.refPrice(i); n++; } });
    priceIdx = n ? priceIdx / n : 1;
    let service = 1;
    const working = st.staff.filter((x) => x.shifts.some(Boolean));
    if (working.length) service = working.reduce((a, x) => a + x.service, 0) / working.length;
    if (TYPE_MAP[st.type].unmanned) service = 1.05;
    const ac = Math.min(2, st.equip.ac ?? 0) * 0.025 + 0.03 * this.lvl(st, 'eatin');
    const lostRate = rec.cust + rec.lost > 0 ? rec.lost / (rec.cust + rec.lost) : 0;
    const target = 100 * Math.max(0, Math.min(1,
      0.28 * queue + 0.18 * clean + 0.2 * cover + 0.16 * Math.max(0, Math.min(1, 1.6 - priceIdx)) + 0.12 * Math.min(1.2, service) / 1.2 + ac + 0.06 * (1 - lostRate * 2)));
    st.satisfaction = st.satisfaction * 0.6 + target * 0.4;
    st.reputation = Math.max(0, Math.min(100, st.reputation + (st.satisfaction - st.reputation) * 0.05));
  }

  private staffDaily(st: Store) {
    const keep: Staff[] = [];
    for (const sf of st.staff) {
      const n = sf.shifts.filter(Boolean).length;
      const managerRelief = st.staff.some((x) => x.role === 'sub') ? 0.85 : 1;
      const area = this.areaCovered(st) ? 0.85 : 1;
      if (!sf.absentToday) {
        const delta = n === 0 ? -18 : n === 1 ? -3 : n === 2 ? 14 : 30;
        sf.fatigue = Math.max(0, Math.min(100, sf.fatigue + (delta > 0 ? delta * managerRelief * area : delta)));
        sf.exp += n;
        const need = 12 * sf.level;
        if (sf.exp >= need && sf.level < 10) {
          sf.exp -= need; sf.level++;
          sf.speed = Math.min(2.2, Math.round((sf.speed + 0.03) * 100) / 100);
          sf.service = Math.min(2.2, Math.round((sf.service + 0.03) * 100) / 100);
        }
      } else sf.fatigue = Math.max(0, sf.fatigue - 20);
      sf.morale = Math.max(0, Math.min(100, sf.morale + (60 - sf.morale) * 0.05 - (sf.fatigue > 75 ? 3 : 0) - (n >= 2 ? 1.5 : 0)));
      if (sf.morale < 25 && this.r.next() < 0.04 && sf.role !== 'manager') {
        this.alert(st.id, `${st.name}：${sf.name}（${ROLE_MAP[sf.role].name}）が退職しました`, 'neg');
        continue;
      }
      sf.absentToday = sf.role === 'manager' ? false : this.r.next() < 0.008 + Math.max(0, sf.fatigue - 70) * 0.004;
      keep.push(sf);
    }
    st.staff = keep;
    if (!st.staff.some((x) => x.role === 'manager')) st.delegated = false;
  }

  // ===== 自動運営 =====
  private autoManage(st: Store) {
    const mgr = st.delegated && this.hasManager(st);
    const lvAuto = this.unlocked('autoOrder');
    if ((st.autoShift && this.unlocked('autoShift')) || mgr) this.autoShift(st);
    if ((st.autoPrice && this.unlocked('autoPrice')) || (mgr && this.unlocked('autoPrice') && st.policy === 'profit')) this.optimizePrices(st);
    if (mgr || (st.autoDiscount && this.unlocked('autoDiscount'))) {
      st.discountRate = st.policy === 'lowwaste' ? 0.35 : st.policy === 'profit' ? 0.2 : 0.3;
      st.autoDiscount = true;
    }
    if (this.autoOrdering(st)) {
      if (this.lvl(st, 'aiForecast') > 0 || mgr) this.forecastTargets(st, mgr && !this.lvl(st, 'aiForecast'));
      this.orderToTargets(st, true, st.supplier, st.orderBudget);
    }
    // 店長はレジ待ちで客を逃していればレジを増設する（上限まで）
    if (mgr && !TYPE_MAP[st.type].unmanned) {
      const h = st.history.slice(-5);
      const lost = h.reduce((a2, r2) => a2 + r2.lost, 0), cust = h.reduce((a2, r2) => a2 + r2.cust, 0);
      const lv = this.lvl(st, 'register');
      if (h.length >= 3 && lost > (lost + cust) * 0.12 && lv < TYPE_MAP[st.type].max) {
        const cost = this.equipCost('register', lv + 1);
        if ((this.h.bizCash?.() ?? this.h.s.cash) > cost * 3 && this.upgrade(st, 'register').ok) this.alert(st.id, `${st.name}：店長がレジを増設しました（${cost.toLocaleString()}円）`, 'neu', true);
      }
    }
    // 店長は人手不足なら採用する
    if (mgr && !TYPE_MAP[st.type].unmanned) {
      const need = this.shiftNeed(st).reduce((a, b) => a + b, 0) * (st.policy === 'sales' ? 1.15 : 1);
      const have = st.staff.filter((x) => x.role !== 'manager').reduce((a, x) => a + x.speed, 0);
      if (have < need - 0.8) {
        const cand = st.candidates.find((x) => x.role === 'part' || x.role === 'full');
        if (cand) this.hireCandidate(st, cand);
      }
    }
  }

  /** 自動発注が動く条件：自動発注システム（ONのとき）、店長への委任、物流センター＋全店一括管理 */
  autoOrdering(st: Store): boolean {
    const mgr = st.delegated && this.hasManager(st);
    const hasSystem = this.lvl(st, 'autoOrder') > 0 && this.unlocked('autoOrder') && st.autoOrder;
    const logistics = this.c.logistics && this.unlocked('global') && st.autoOrder;
    return hasSystem || mgr || logistics;
  }

  /** 需要予測に基づく発注目標（店長は精度が少し低い） */
  forecastTargets(st: Store, rough: boolean) {
    const pol = st.policy;
    const wk = AREA_MAP[st.area].weekday;
    const wAvg = wk.reduce((a, b) => a + b, 0) / 7;
    // 曜日による客数の波（平日・週末）を見込む
    const wkF = (wk[weekday(this.day)] + wk[weekday(this.day + 1)]) / 2 / wAvg;
    st.prods.forEach((ps, i) => {
      if (!ps.carry) return;
      const life = CAT_MAP[PRODUCTS[i].cat].life;
      let d = this.estDailyDemand(st, i);
      if (life <= 3) d *= wkF;
      d *= CAT_MAP[PRODUCTS[i].cat].weather[this.c.weather] ?? 1;
      const fresh = life <= 3;
      let cover = fresh ? (life <= 1 ? 0.75 : 1.0) : 2.4;
      if (pol === 'profit') cover *= 0.88;
      if (pol === 'sales') cover *= 1.2;
      if (pol === 'lowwaste' && fresh) cover *= 0.8;
      if (rough) cover *= 1.1;
      ps.target = Math.max(1, Math.min(this.maxStock(st, i), Math.round(d * cover + (fresh ? 0 : 2))));
      ps.min = Math.max(1, Math.round(ps.target * (fresh ? 0.9 : 0.45)));
    });
  }

  /** 価格弾力性から利益最大化価格を計算 */
  optimizePrices(st: Store) {
    const a = AREA_MAP[st.area];
    let ps2 = 0;
    for (const [k, v] of Object.entries(a.mix)) ps2 += (v as number) * SEGMENTS[SEG_INDEX[k as SegmentId]].priceSens;
    st.prods.forEach((ps, i) => {
      const cat = CAT_MAP[PRODUCTS[i].cat];
      const e = Math.max(1.15, cat.elasticity * ps2 * 1.1);
      const cost = this.unitCost(i, st.supplier, 50);
      const ref = this.refPrice(i);
      let p = (cost * e) / (e - 1);
      p = Math.max(ref * 0.85, Math.min(ref * 1.35, p));
      ps.price = Math.round(p / 10) * 10;
    });
  }

  // ===== 天候・マクロ =====
  private newWeather() {
    const c = this.c;
    const day = this.day;
    const sea = season(day);
    const table: Record<number, [Weather, number][]> = {
      0: [['sunny', 45], ['cloudy', 30], ['rain', 25]],
      1: [['sunny', 34], ['heat', 30], ['cloudy', 14], ['rain', 17], ['typhoon', 5]],
      2: [['sunny', 42], ['cloudy', 28], ['rain', 24], ['typhoon', 6]],
      3: [['sunny', 38], ['cloudy', 26], ['cold', 26], ['snow', 7], ['rain', 3]],
    };
    let x = this.r.next() * 100;
    let w: Weather = 'sunny';
    for (const [k, p] of table[sea]) { x -= p; if (x < 0) { w = k; break; } }
    c.weather = w; c.weatherDay = day;
    if (c.stores.length) {
      if (w === 'heat') this.cnews('記録的な猛暑、飲料・アイスの需要が急増', 'コンビニでは冷たい飲み物とアイスが品薄になる店舗も出ています。', 'neu');
      if (w === 'typhoon') this.cnews('大型台風が接近、外出控えで来店客が減少', '傘・カップ麺・冷凍食品などの備蓄需要が高まっています。', 'neg', 2);
      if (w === 'snow') this.cnews('大雪で交通が乱れる', '来店客は減る一方、温かい食品と保存食品が売れています。', 'neg');
    }
  }

  private macroEvents() {
    const c = this.c;
    const day = this.day;
    if (c.tourismBoomUntil < day && this.r.next() < 1 / 150) {
      c.tourismBoomUntil = day + 14;
      this.cnews('観光ブームが到来、観光地の人出が急増', '観光地の店舗では2週間ほど来店客が大きく増える見込みです。', 'pos', 2);
    }
  }

  // ===== 店舗イベント =====
  private storeEvents(st: Store) {
    const c = this.c;
    if (c.decisions.filter((d) => d.storeId === st.id).length >= 2) return;
    const todayCount = (c as any)._evDay === this.day ? (c as any)._evCount : 0;
    if (todayCount >= 3) return;
    if (this.r.next() > 0.045) return;
    (c as any)._evDay = this.day; (c as any)._evCount = todayCount + 1;
    const day = this.day;
    const carried = st.prods.map((p, i) => i).filter((i) => st.prods[i].carry);
    const kinds = ['sns', 'launch', 'breakdown', 'absence', 'delay', 'competitor', 'recall', 'theft', 'local', 'fair', 'bulk'];
    const k = pick(this.r, kinds);
    const big = Math.max(1, TYPE_MAP[st.type].traffic / 480);
    switch (k) {
      case 'sns':
        st.effects.push({ kind: 'traffic', mult: 1.25, until: day + 3 });
        st.reputation = Math.min(100, st.reputation + 4);
        this.alert(st.id, `${st.name}がSNSで話題に！3日間 来店客が増えます`, 'pos');
        break;
      case 'launch': {
        const i = pick(this.r, carried.length ? carried : [0]);
        st.effects.push({ kind: 'prod', prod: i, mult: 2.2, until: day + 5 });
        this.alert(st.id, `${st.name}：「${PRODUCTS[i].name}」が人気に。5日間 需要が2倍以上`, 'pos');
        break;
      }
      case 'breakdown': {
        const owned = (Object.keys(st.equip) as EquipId[]).filter((x) => (st.equip[x] ?? 0) > 0 && st.broken[x] === undefined && x !== 'parking' && x !== 'warehouse' && x !== 'shelf');
        if (!owned.length) return;
        const eq = pick(this.r, owned);
        const full = Math.round(this.equipCost(eq, 1) * 0.12);
        st.broken[eq] = day + 1;
        this.decide(st, 'breakdown', `${EQUIP_MAP[eq].name}が故障`, `${st.name}の${EQUIP_MAP[eq].name}が動かなくなりました。修理するまで効果がなくなります。`,
          [{ label: `今日中に修理（${full.toLocaleString()}円）`, desc: '明日から通常営業' }, { label: `部品を取り寄せる（${Math.round(full * 0.35).toLocaleString()}円）`, desc: '4日間使えない' }], 0, { eq, full });
        break;
      }
      case 'absence': {
        const sf = st.staff.find((x) => x.shifts.some(Boolean) && !x.absentToday && x.role !== 'manager');
        if (!sf) return;
        sf.absentToday = true;
        const ot = Math.round(sf.wage * 1.5);
        this.decide(st, 'absence', `${sf.name}が急に欠勤`, `${st.name}で${sf.name}が体調不良で休みます。シフトに穴があきます。`,
          [{ label: `代わりを手配（${ot.toLocaleString()}円）`, desc: '割増賃金で人員を確保' }, { label: '少ない人数で営業', desc: 'レジ待ちが増えるかも' }], 0, { ot, shift: sf.shifts.findIndex(Boolean) });
        break;
      }
      case 'delay':
        st.effects.push({ kind: 'delay', mult: 1, until: day + 1 });
        for (const d of c.deliveries) if (d.storeId === st.id) d.arrive += 4;
        this.alert(st.id, `${st.name}：配送トラックが渋滞で遅延しています（半日遅れ）`, 'neg');
        break;
      case 'competitor': {
        st.competition = Math.min(0.45, st.competition + 0.07);
        const cost = Math.round(90_000 * big * c.priceLevel);
        this.decide(st, 'competitor', '近くに競合店が出店', `${st.name}の近くにライバルチェーンが開店しました。客足が流れる恐れがあります。`,
          [{ label: `対抗キャンペーン（${cost.toLocaleString()}円）`, desc: '10日間 客足+12%、評判アップ' }, { label: '静観する', desc: '費用はかからない' }], 1, { cost });
        break;
      }
      case 'recall': {
        const i = pick(this.r, carried.length ? carried : [0]);
        this.decide(st, 'recall', `「${PRODUCTS[i].name}」に異物混入の疑い`, `メーカーから${PRODUCTS[i].name}の自主回収の要請がありました。`,
          [{ label: '全店で自主回収する', desc: '在庫を廃棄、評判が上がる' }, { label: '様子を見る', desc: '問題が広がると評判が大きく下がる' }], 0, { i });
        break;
      }
      case 'theft': {
        const cam = this.lvl(st, 'camera');
        const loss = Math.round((25_000 + this.r.next() * 40_000) * big * Math.pow(0.5, cam) * c.priceLevel);
        this.h.bizPay(loss); st.today.other += loss;
        this.alert(st.id, `${st.name}：まとまった万引き被害（${loss.toLocaleString()}円）${cam ? '。防犯カメラで被害を抑えました' : '。防犯カメラで被害を減らせます'}`, 'neg');
        break;
      }
      case 'local': {
        const cost = Math.round(18_000 * c.wageLevel);
        st.effects.push({ kind: 'traffic', mult: 1.45, until: day });
        this.decide(st, 'local', '近所でお祭りが開催', `今日は${st.name}の近くで地域のお祭りがあり、来店客が大幅に増えそうです。`,
          [{ label: `臨時スタッフを追加（${cost.toLocaleString()}円）`, desc: 'レジ処理能力を大きく上げる' }, { label: '通常の体制で営業', desc: 'レジ待ちで客を逃す可能性' }], 0, { cost });
        break;
      }
      case 'fair': {
        const cat = pick(this.r, ['onigiri', 'sweets', 'hotsnack', 'bento', 'drink'] as CategoryId[]);
        const cost = Math.round(50_000 * big * c.priceLevel);
        this.decide(st, 'fair', `${CAT_MAP[cat].name}フェアの提案`, `本部から${CAT_MAP[cat].name}フェアの販促キットが届きました。`,
          [{ label: `フェアを開催（${cost.toLocaleString()}円）`, desc: `7日間 ${CAT_MAP[cat].name}の需要+35%` }, { label: '見送る', desc: '費用はかからない' }], 0, { cat, cost });
        break;
      }
      case 'bulk': {
        const i = pick(this.r, carried.filter((x) => ['onigiri', 'bento', 'drink', 'sandwich', 'bread'].includes(PRODUCTS[x].cat)).concat(carried).slice(0, 12));
        if (i === undefined) return;
        const q = 20 + randInt(this.r, 30);
        this.decide(st, 'bulk', '大口注文の依頼', `近くの会社から「${PRODUCTS[i].name}」を${q}個まとめて購入したいと連絡がありました（在庫が必要です）。`,
          [{ label: '受注する', desc: `在庫から${q}個を通常価格で販売` }, { label: '断る', desc: '在庫を店頭販売に回す' }], 0, { i, q });
        break;
      }
    }
  }

  decide(st: Store, kind: string, title: string, body: string, options: { label: string; desc: string }[], def: number, data?: any) {
    const d: Decision = { id: this.c.nextId++, storeId: st.id, day: this.day, expires: this.day + 1, title, body, kind, options, defaultIndex: def, data };
    if (st.delegated && this.hasManager(st)) { this.c.decisions.push(d); this.resolve(d.id, def, true); return; }
    this.c.decisions.push(d);
    this.alert(st.id, `${st.name}：${title}（対応を選んでください）`, 'neu');
  }

  resolve(id: number, choice: number, byManager = false) {
    const c = this.c;
    const d = c.decisions.find((x) => x.id === id);
    if (!d) return;
    c.decisions = c.decisions.filter((x) => x !== d);
    const st = this.store(d.storeId);
    if (!st) return;
    const day = this.day;
    const data = d.data ?? {};
    let note = '';
    switch (d.kind) {
      case 'breakdown':
        if (choice === 0) { if (this.h.bizSpend(data.full)) { st.today.other += data.full; st.broken[data.eq as EquipId] = day + 1; note = '即日修理'; } else { st.broken[data.eq as EquipId] = day + 4; note = '資金不足のため取り寄せ'; } }
        else { const cst = Math.round(data.full * 0.35); this.h.bizPay(cst); st.today.other += cst; st.broken[data.eq as EquipId] = day + 4; note = '部品取り寄せ'; }
        break;
      case 'absence':
        if (choice === 0 && this.h.bizSpend(data.ot)) { st.today.wages += data.ot; st.effects.push({ kind: 'staff', mult: 1, until: day }); note = '代役を手配'; } else note = '少人数で営業';
        break;
      case 'competitor':
        if (choice === 0 && this.h.bizSpend(data.cost)) { st.today.other += data.cost; st.effects.push({ kind: 'traffic', mult: 1.12, until: day + 10 }); st.reputation = Math.min(100, st.reputation + 6); note = 'キャンペーン実施'; } else note = '静観';
        break;
      case 'recall': {
        if (choice === 0) {
          let loss = 0;
          for (const s2 of c.stores) { const ps = s2.prods[data.i]; for (const l of ps.lots) loss += l.q * l.cost; ps.lots = []; }
          st.today.waste += loss;
          for (const s2 of c.stores) s2.reputation = Math.min(100, s2.reputation + 3);
          note = `全店で回収（${Math.round(loss).toLocaleString()}円の廃棄）`;
        } else if (this.r.next() < 0.5) {
          for (const s2 of c.stores) s2.reputation = Math.max(0, s2.reputation - 10);
          this.cnews(`${c.chainName}の対応に批判、回収の遅れが問題に`, '問題の商品が販売され続けたことで、チェーン全体の評判が下がっています。', 'neg', 2);
          note = '対応の遅れで評判が下落';
        } else note = '問題は広がらなかった';
        break;
      }
      case 'laborshort':
        if (choice === 0 && this.h.bizSpend(data.cost)) { st.today.wages += data.cost; note = '派遣スタッフを手配'; }
        else { st.effects.push({ kind: 'wf', mult: 0.8, until: day + 13 }); note = '少人数で営業（14日間）'; }
        break;
      case 'coldfail':
        if (choice === 0 && this.h.bizSpend(data.full)) { st.today.other += data.full; st.broken.fridge = day + 1; note = '緊急修理'; }
        else {
          const cst = Math.round(data.full * 0.4); this.h.bizPay(cst); st.today.other += cst; st.broken.fridge = day + 3;
          let loss = 0;
          st.prods.forEach((ps, i) => { if (CAT_MAP[PRODUCTS[i].cat].zone !== 'chill') return; for (const l of ps.lots) { const q = Math.floor(l.q * 0.4); loss += q * l.cost; l.q -= q; ps.wasted += q; } ps.lots = ps.lots.filter((l) => l.q > 0); });
          st.today.waste += loss;
          note = `冷蔵商品を廃棄（${Math.round(loss).toLocaleString()}円）`;
        }
        break;
      case 'local':
        if (choice === 0 && this.h.bizSpend(data.cost)) { st.today.wages += data.cost; st.effects.push({ kind: 'staff', mult: 2, until: day }); note = '臨時スタッフ追加'; } else note = '通常体制';
        break;
      case 'fair':
        if (choice === 0 && this.h.bizSpend(data.cost)) { st.today.other += data.cost; st.effects.push({ kind: 'cat', cat: data.cat, mult: 1.35, until: day + 7 }); note = 'フェア開催'; } else note = '見送り';
        break;
      case 'bulk': {
        if (choice === 0) {
          const ps = st.prods[data.i];
          const have = this.stockOf(ps);
          const q = Math.min(have, data.q);
          if (q > 0) {
            let amt = 0, cost = 0, left = q;
            for (const l of ps.lots) { if (left <= 0) break; const tk = Math.min(l.q, left); amt += tk * ps.price; cost += tk * l.cost; l.q -= tk; left -= tk; }
            ps.lots = ps.lots.filter((l) => l.q > 0);
            ps.sold += q; ps.revenue += amt; ps.profit += amt - cost; ps.soldToday += q;
            st.today.rev += amt; st.today.cogs += cost; st.today.units += q;
            this.h.bizIncome(Math.round(amt));
            note = `${q}個を販売（${Math.round(amt).toLocaleString()}円）`;
          } else note = '在庫がなく受注できず';
        } else note = '辞退';
        break;
      }
    }
    this.alert(st.id, `${st.name}：${d.title} → ${d.options[choice].label}${byManager ? '（店長が判断）' : ''}${note ? `／${note}` : ''}`, 'neu');
  }

  private expireDecisions() {
    for (const d of [...this.c.decisions]) if (d.expires < this.day) this.resolve(d.id, d.defaultIndex, true);
  }

  private stockAlerts(st: Store) {
    let out = 0, over = 0;
    st.prods.forEach((ps, i) => {
      if (!ps.carry || !this.sellable(st, i)) return;
      const stock = this.stockOf(ps);
      if (stock === 0 && this.inTransit(st, i) === 0 && PRODUCTS[i].pop >= 1.2) out++;
      const life = CAT_MAP[PRODUCTS[i].cat].life;
      const avg = ps.recent.length ? ps.recent.reduce((a, b) => a + b, 0) / ps.recent.length : 0;
      if (life <= 3 && avg > 0 && stock > avg * (life + 0.5) * 1.6) over++;
    });
    if (out >= 3) this.alert(st.id, `${st.name}：人気商品${out}品目が欠品しています`, 'neg', true);
    if (over >= 3) this.alert(st.id, `${st.name}：日配品${over}品目が過剰在庫です（廃棄に注意）`, 'neg', true);
  }

  alert(storeId: number, text: string, tone: 'pos' | 'neg' | 'neu', quiet = false) {
    // 同じ内容のお知らせは3日以内なら繰り返さない
    const recent = this.c.alerts.find((a) => a.text === text && this.h.s.tick - a.tick < 24);
    if (recent) return;
    this.c.alerts.unshift({ id: this.c.nextId++, tick: this.h.s.tick, storeId, text, tone });
    if (this.c.alerts.length > 80) this.c.alerts.length = 80;
    if (!quiet && (this.viewStore === storeId || this.c.stores.length <= 3)) this.h.notify(text, tone);
  }

  // ===== 設備 =====
  upgrade(st: Store, id: EquipId): { ok: boolean; error?: string } {
    const cur = st.equip[id] ?? 0;
    const t = TYPE_MAP[st.type];
    const def = EQUIP_MAP[id];
    if (this.hqLevel() < def.unlock) return { ok: false, error: `本部レベル${def.unlock}で解放されます` };
    if (id === 'aiForecast' && !this.unlocked('aiForecast')) return { ok: false, error: '本部レベル4で解放されます' };
    if (cur >= t.max) return { ok: false, error: 'この店舗タイプの上限です' };
    if (['coffee', 'hotsnack', 'aiForecast', 'autoOrder', 'parking', 'atm', 'copier', 'delivery', 'eatin'].includes(id) && cur >= (id === 'parking' ? Math.min(3, t.max) : id === 'coffee' || id === 'hotsnack' || id === 'eatin' ? (id === 'eatin' ? 2 : 3) : 1)) return { ok: false, error: 'これ以上強化できません' };
    const cost = this.equipCost(id, cur + 1);
    if (!this.h.bizSpend(cost)) return { ok: false, error: `${cost.toLocaleString()}円が不足しています` };
    st.equip[id] = cur + 1;
    st.equipInvest += cost;
    if (id === 'autoOrder') st.autoOrder = true;
    return { ok: true };
  }

  // ===== 推奨売価の改定 =====
  /**
   * 物価が上がると仕入れ価格も上がる。販売価格を据え置いたままだと粗利が削られ続けるので、
   * 物価水準が前回の改定から2%以上動いたら、本部の推奨売価の改定として全商品の販売価格を同じ割合で動かす
   * （プレイヤーが決めた「推奨売価に対する高め・安め」の比率はそのまま保つ）。店舗ごとにオフにできる
   */
  private indexPrices(st: Store) {
    const lv = this.c.priceLevel;
    if (st.priceLv === undefined) { st.priceLv = lv; return; }
    if (st.priceIndex === false) return;
    const k = lv / st.priceLv;
    if (Math.abs(k - 1) < 0.02) return;
    for (const ps of st.prods) ps.price = Math.max(1, Math.round(ps.price * k));
    st.priceLv = lv;
    this.alert(st.id, `${st.name}：本部の推奨売価の改定に合わせて、販売価格を約${((k - 1) * 100).toFixed(1)}%${k > 1 ? '引き上げ' : '引き下げ'}ました（物価の変化に連動）`, 'neu', true);
  }

  // ===== 放置による営業停止 =====
  /** 直近60日の平均が赤字の状態が続くと警告し、さらに続くと本部の指導で営業を停止する（再開・売却はプレイヤーが決める） */
  private lossWatch(st: Store) {
    if (!st.open || this.day - st.openedDay < OPENING_DAYS + 30) { st.lossDays = 0; return; }
    const h = st.history.slice(-60);
    const avg = h.reduce((a, r) => a + netProfit(r), 0) / Math.max(1, h.length);
    if (avg >= 0) { st.lossDays = 0; return; }
    // 不況・経済危機の間は、本部が営業停止の指導を猶予する（日数を進めない）
    const es = this.h.s.economy.state;
    if (es === 'recession' || es === 'crisis' || es === 'bust') return;
    st.lossDays = (st.lossDays ?? 0) + 1;
    if (st.lossDays === 60) this.alert(st.id, `${st.name}：赤字が60日続いています（直近60日の平均 ${Math.round(avg).toLocaleString()}円/日）。経営ダッシュボードで原因を確認してください`, 'neg');
    if (st.lossDays === 120) this.alert(st.id, `${st.name}：赤字が120日続いています。このまま改善しないと本部の指導で営業停止になります`, 'neg');
    if (st.lossDays >= 180) {
      st.lossDays = 0;
      this.setOpen(st, false);
      this.c.stats.closedLoss++;
      this.alert(st.id, `${st.name}：赤字が180日続いたため営業を停止しました。立て直して再開するか、売却を検討してください`, 'neg');
      this.h.notify(`${st.name}が赤字続きで営業停止になりました`, 'neg');
    }
  }

  // ===== 店舗イベント（v19 追加分。定義は STORE_EVENTS／CHAIN_EVENTS の表で管理） =====
  pushChainFx(kind: 'cost' | 'traffic' | 'labor', mult: number, days: number, label: string) {
    (this.c.chainFx ??= []).push({ kind, mult, until: this.day + days - 1, label });
  }
  private storeEvents2(st: Store) {
    const c = this.c;
    if (evRand(c) > 0.022) return;
    const ctx = { sim: this, st, day: this.day, rnd: () => evRand(c) };
    const cands = STORE_EVENTS.map((d) => ({ d, w: d.w(ctx) })).filter((x) => x.w > 0);
    const tot = cands.reduce((a, x) => a + x.w, 0);
    if (tot <= 0) return;
    let k = evRand(c) * tot;
    for (const x of cands) { k -= x.w; if (k < 0) { x.d.run(ctx); return; } }
  }
  private chainEvents() {
    const c = this.c;
    if (!c.stores.some((st) => st.open)) return;
    const ctx = { sim: this, day: this.day, rnd: () => evRand(c) };
    for (const d of CHAIN_EVENTS) {
      const p = d.p(ctx);
      if (p > 0 && evRand(c) < p) d.run(ctx);
    }
  }

  // ===== 販促キャンペーン =====
  campaignAvailable(st: Store, def: CampaignDef): string | null {
    const day = this.day;
    if (def.season && !def.season.includes(season(day))) return `${def.season.map((x) => ['春', '夏', '秋', '冬'][x]).join('・')}限定です`;
    if (st.campRun && st.campRun.until >= day) return '別のキャンペーンを実施中です';
    const last = st.camp?.[def.id];
    if (last !== undefined && day - last < def.cooldown) return `あと${def.cooldown - (day - last)}日で再実施できます`;
    return null;
  }
  /** 費用は直近の売上規模に比例（見込み粗利増の約半分） */
  campaignCost(st: Store, def: CampaignDef): number {
    const h = st.history.slice(-7);
    const rev = h.length ? h.reduce((a, r) => a + r.rev, 0) / h.length : this.forecast(st.type, st.area).sales;
    return Math.max(10_000, Math.round((rev * 0.31 * 0.58 * def.lift * def.days * 0.5) / 1000) * 1000);
  }
  runCampaign(st: Store, id: string, byManager = false): { ok: boolean; error?: string } {
    const def = CAMPAIGN_MAP[id];
    if (!def) return { ok: false, error: '企画が見つかりません' };
    const why = this.campaignAvailable(st, def);
    if (why) return { ok: false, error: why };
    const cost = this.campaignCost(st, def);
    if (!this.h.bizSpend(cost)) return { ok: false, error: `費用 ${cost.toLocaleString()}円が不足しています` };
    const day = this.day;
    st.today.ads = (st.today.ads ?? 0) + cost;
    st.camp = { ...(st.camp ?? {}), [id]: day };
    st.campRun = { id, until: day + def.days - 1, cost, start: day };
    st.effects.push({ kind: 'traffic', mult: 1 + def.lift, until: day + def.days - 1 });
    st.reputation = Math.min(100, st.reputation + def.rep);
    this.alert(st.id, `${st.name}：${byManager ? '店長が' : ''}「${def.name}」を開始しました（${def.days}日間・費用${cost.toLocaleString()}円）`, 'pos', byManager);
    return { ok: true };
  }
  /** 店長による自動実施：実施可能で最も集客効果の高い企画 */
  private autoCampaign(st: Store) {
    if (!st.autoCampaign || !(st.delegated && this.hasManager(st))) return;
    if (st.campRun && st.campRun.until >= this.day) return;
    if ((this.h.bizCash?.() ?? this.h.s.cash) < 500_000) return;
    const best = CAMPAIGNS.filter((d) => !this.campaignAvailable(st, d)).sort((a, b) => b.lift * b.days - a.lift * a.days)[0];
    if (best) this.runCampaign(st, best.id, true);
  }

  // ===== 多店舗 =====
  /** 売却価格の内訳：居抜きの建物・設備（簿価の85%）＋在庫（原価の90%）＋配送中の商品＋営業権（のれん） */
  saleQuote(st: Store) {
    const building = Math.round(this.storeBook(st) * 0.85);
    const stock = Math.round(this.inventoryValue(st) * 0.9);
    let transit = 0;
    for (const d of this.c.deliveries) if (d.storeId === st.id) transit += d.total;
    const age = this.day - st.openedDay;
    const h = st.history.filter((r) => r.d - st.openedDay >= OPENING_DAYS).slice(-30);
    const avg = h.length ? h.reduce((a, r) => a + netProfit(r) - (r.sup ?? 0), 0) / h.length : 0;
    // 開業支援期間が明けて実績が7日以上ある黒字店には、利益60日分ののれんが付く
    const goodwill = age >= OPENING_DAYS && h.length >= 7 ? Math.max(0, Math.round(avg * 60)) : 0;
    const total = building + stock + Math.round(transit) + goodwill;
    return { building, stock, transit: Math.round(transit), goodwill, total, avgProfit: avg, invested: st.invest + st.equipInvest };
  }

  /** 掛け仕入れの上限（直近7日の全店売上と、営業中の店舗の標準的な売上3日分の大きい方） */
  creditLimit(): number {
    const h = this.c.chainHistory.slice(-7);
    const recent = h.reduce((a, r) => a + r.rev, 0);
    const base = this.c.stores.filter((st) => st.open).reduce((a, st) => a + this.forecast(st.type, st.area).sales * 3, 0);
    return Math.max(recent, base);
  }

  /** 未払金が膨らみ続けるときは、赤字の店舗から休業させて損失の拡大を止める。
   *  以前は店長に任せた店舗だけが対象で、店長のいない店舗は現金0でも営業を続け、未払金が際限なく増えていた
   *  （ランダム操作の100年シミュレーションで数百億円の未払金）。全店休業後も未払金が限度を超え続ける場合は、
   *  評価の低い休業中の店舗から売却して未払金に充てる（債権者による処分） */
  private distressGuard() {
    const c = this.c as typeof this.c & { distress?: number; distressLong?: number };
    if (c.arrears > this.creditLimit()) c.distress = (c.distress ?? 0) + 1; else { c.distress = 0; c.distressLong = 0; }
    if ((c.distress ?? 0) < 5) return;
    c.distress = 0;
    const loss = (st: Store) => st.history.slice(-14).reduce((a, r) => a + netProfit(r), 0);
    const open = c.stores.filter((st) => st.open).map((st) => ({ st, p: loss(st) })).filter((x) => x.p < 0);
    // 店長に任せた店舗を優先し、なければ赤字の店舗を休業
    const cand = open.filter((x) => x.st.delegated && this.hasManager(x.st)).sort((a, b) => a.p - b.p)[0] ?? open.sort((a, b) => a.p - b.p)[0];
    if (cand) {
      this.setOpen(cand.st, false);
      this.alert(cand.st.id, `${cand.st.name}：未払金が限度を超えて膨らんでいるため、赤字店舗を一時休業にしました。現金を用意してから営業を再開してください。`, 'neg', false);
      return;
    }
    // 休業しても未払金が限度を超え続ける（5日×6回＝約30日）なら、休業中の店舗を売却して返済
    c.distressLong = (c.distressLong ?? 0) + 1;
    if (c.distressLong < 6) return;
    c.distressLong = 0;
    const closed = c.stores.filter((st) => !st.open).map((st) => ({ st, v: this.saleQuote(st).total })).sort((a, b) => a.v - b.v)[0];
    if (!closed) return;
    const got = this.sellStore(closed.st.id);
    this.h.notify(`未払金が返済できないため、休業中の${closed.st.name}を売却して未払金に充てました（${got.toLocaleString()}円）`, 'neg');
  }

  /** コンビニのニュース（v20.2：コンビニ経営を終了した後は出さない。乱数の使い方は変えない） */
  private cnews(title: string, body: string, tone: 'pos' | 'neg' | 'neu', imp?: 1 | 2 | 3) { if (convOn()) this.h.news(title, body, tone, imp); }
  /** v20.2：コンビニ経営の終了。全店舗を売却し（売却額は通常の売却と同じ計算）、加盟店・エリアマネージャー・判断待ちをなくす */
  liquidateAll(): { n: number; total: number } {
    let total = 0;
    const n = this.c.stores.length;
    for (const st of [...this.c.stores]) total += this.sellStore(st.id, true);
    this.c.franchises = [];
    this.c.areaManagers = [];
    this.c.decisions = [];
    this.c.deliveries = [];
    this.viewStore = null;
    return { n, total };
  }
  sellStore(id: number, quiet = false): number {
    const st = this.store(id);
    if (!st) return 0;
    const q = this.saleQuote(st);
    this.c.deliveries = this.c.deliveries.filter((d) => d.storeId !== id);
    this.c.decisions = this.c.decisions.filter((d) => d.storeId !== id);
    this.c.stores = this.c.stores.filter((s) => s !== st);
    if (this.viewStore === id) this.viewStore = null;
    this.h.bizIncome(q.total);
    if (st.loan) { this.h.bizPay(st.loan.bal); delete st.loan; }
    this.c.stats.sold++;
    this.c.stats.saleGain = (this.c.stats.saleGain ?? 0) + (q.total - q.invested);
    if (!quiet) this.h.notify(`${st.name}を${q.total.toLocaleString()}円で売却しました`, 'gold');
    return q.total;
  }
  setOpen(st: Store, open: boolean) { st.open = open; }

  openFranchise(area: AreaId): { ok: boolean; error?: string } {
    if (!this.unlocked('franchise')) return { ok: false, error: '本部レベル3で解放されます' };
    const limit = Math.max(2, this.c.stores.length * 2);
    if (this.c.franchises.length >= limit) return { ok: false, error: `加盟店は直営店の2倍（${limit}店）までです` };
    const cost = Math.round(FRANCHISE_COST * this.c.priceLevel);
    if (!this.h.bizSpend(cost)) return { ok: false, error: '募集費用が不足しています' };
    const f = this.forecast('standard', area);
    this.c.franchises.push({ id: this.c.nextId++, name: `${this.c.chainName} ${this.defaultStoreName(area)}（FC）`, area, openedDay: this.day, dailySales: f.sales / this.c.priceLevel });
    return { ok: true };
  }
  developPB(cat: CategoryId): { ok: boolean; error?: string } {
    if (!this.unlocked('pb')) return { ok: false, error: '本部レベル3で解放されます' };
    if (this.c.pb.includes(cat)) return { ok: false, error: '開発済みです' };
    const cost = Math.round(PB_COST * this.c.priceLevel);
    if (!this.h.bizSpend(cost)) return { ok: false, error: '開発費が不足しています' };
    this.c.pb.push(cat);
    return { ok: true };
  }
  buildLogistics(): { ok: boolean; error?: string } {
    if (!this.unlocked('logistics')) return { ok: false, error: '本部レベル3で解放されます' };
    if (this.c.logistics) return { ok: false, error: '建設済みです' };
    const cost = Math.round(LOGISTICS_COST * this.c.priceLevel);
    if (!this.h.bizSpend(cost)) return { ok: false, error: '建設費が不足しています' };
    this.c.logistics = true;
    return { ok: true };
  }
  setGlobalPrice(pi: number, price: number) {
    this.c.globalPrice[PRODUCTS[pi].id] = Math.round(price);
    for (const st of this.c.stores) this.setPrice(st, pi, price);
  }

  // ===== AI経営アシスタント（ルールベース） =====
  advice(): { storeId: number | null; text: string; tone: 'pos' | 'neg' | 'neu' }[] {
    const out: { storeId: number | null; text: string; tone: 'pos' | 'neg' | 'neu' }[] = [];
    const c = this.c;
    if (!c.stores.length) {
      out.push({ storeId: null, text: '最初は「小型コンビニ」を住宅街や工業地帯など家賃の低いエリアに出店すると、少ない資金で安定した収入を得やすくなります。', tone: 'neu' });
      return out;
    }
    if (c.arrears > 0) out.push({ storeId: null, text: `未払いの経費が${Math.round(c.arrears).toLocaleString()}円あります。現金を確保してください（株式の売却など）。`, tone: 'neg' });
    for (const st of c.stores) {
      const h = st.history.slice(-5);
      if (h.length < 2) continue;
      const avg = (f: (r: DayRecord) => number) => h.reduce((a, r) => a + f(r), 0) / h.length;
      const op = avg(opProfit), rev = avg((r) => r.rev), waste = avg((r) => r.waste), wages = avg((r) => r.wages), lost = avg((r) => r.lost), cust = avg((r) => r.cust);
      if (op < 0) out.push({ storeId: st.id, text: `${st.name}は直近${h.length}日平均で${Math.round(-op).toLocaleString()}円の赤字です。`, tone: 'neg' });
      if (rev > 0 && waste / rev > 0.05) out.push({ storeId: st.id, text: `${st.name}は廃棄が売上の${(waste / rev * 100).toFixed(1)}%。日配品の目標在庫を下げるか、値引きを使いましょう。`, tone: 'neg' });
      if (rev > 0 && wages / rev > 0.28) out.push({ storeId: st.id, text: `${st.name}は人件費率が${(wages / rev * 100).toFixed(0)}%と高めです。シフトを減らすかセルフレジを検討しましょう。`, tone: 'neg' });
      if (cust > 0 && lost / (cust + lost) > 0.06) out.push({ storeId: st.id, text: `${st.name}はレジ待ちで${Math.round(lost)}人/日を逃しています。混む時間帯の人員かレジを増やしましょう。`, tone: 'neg' });
      const outs = st.prods.filter((ps, i) => ps.carry && this.sellable(st, i) && this.stockOf(ps) === 0 && this.inTransit(st, i) === 0).length;
      if (outs >= 4) out.push({ storeId: st.id, text: `${st.name}で${outs}品目が欠品中。品ぞろえの低下は来店客数を減らします。`, tone: 'neg' });
      if (st.cleanliness < 50) out.push({ storeId: st.id, text: `${st.name}の清潔度が${Math.round(st.cleanliness)}まで低下。人員に余裕を持たせるか清掃ロボットを。`, tone: 'neg' });
      if (op > 0 && st.satisfaction > 75 && st.lastQueue > 0.97) out.push({ storeId: st.id, text: `${st.name}は好調です（営業利益 ${Math.round(op).toLocaleString()}円/日）。同じ立地タイプへの出店も有望です。`, tone: 'pos' });
    }
    return out.slice(0, 8);
  }
}


// ===================== 店舗イベントの定義（データで管理。1件足せば増える） =====================
export interface StoreEvCtx { sim: ConvSim; st: Store; day: number; rnd: () => number }
export interface StoreEventDef { id: string; name: string; w: (x: StoreEvCtx) => number; run: (x: StoreEvCtx) => void }
export interface ChainEvCtx { sim: ConvSim; day: number; rnd: () => number }
export interface ChainEventDef { id: string; name: string; p: (x: ChainEvCtx) => number; run: (x: ChainEvCtx) => void }
const inArea = (st: Store, ...a: AreaId[]) => a.includes(st.area);
const bigOf = (st: Store) => Math.max(1, TYPE_MAP[st.type].traffic / 700);

export const STORE_EVENTS: StoreEventDef[] = [
  { id: 'comp_close', name: '近隣の競合店が閉店', w: ({ st }) => (st.competition > AREA_MAP[st.area].competition + 0.02 ? 2 : 0.6),
    run: ({ sim, st, day }) => {
      st.competition = Math.max(AREA_MAP[st.area].competition * 0.7, st.competition - 0.06);
      st.effects.push({ kind: 'traffic', mult: 1.08, until: day + 30 });
      sim.alert(st.id, `${st.name}：近くの競合店が閉店しました。30日ほど客足が増えます`, 'pos');
    } },
  { id: 'labor_short', name: 'アルバイト不足', w: ({ st }) => (TYPE_MAP[st.type].unmanned ? 0 : 1.4),
    run: ({ sim, st }) => {
      const cost = Math.round(ROLE_MAP.part.wage * sim.c.wageLevel * AREA_MAP[st.area].wage * 0.45 * 14);
      sim.decide(st, 'laborshort', 'アルバイトが集まらない', `${st.name}の周辺で求人への応募が減り、シフトが埋まりにくくなっています（約14日間）。`,
        [{ label: `派遣スタッフで補う（${cost.toLocaleString()}円）`, desc: '人件費は増えるが、レジ待ちを防ぐ' }, { label: '今の人数で乗り切る', desc: '14日間、店員の作業量が約2割落ちる' }], 1, { cost });
    } },
  { id: 'cold_fail', name: '冷蔵設備の故障', w: ({ sim, st }) => (sim.lvl(st, 'fridge') > 0 ? 1.0 : 0),
    run: ({ sim, st, day }) => {
      const full = Math.round(sim.equipCost('fridge', 1) * 0.25);
      st.broken.fridge = day + 1;
      sim.decide(st, 'coldfail', '冷蔵ケースが故障', `${st.name}の冷蔵ケースの温度が上がっています。すぐに直さないと、弁当・おにぎり・飲料などの冷蔵商品を廃棄することになります。`,
        [{ label: `緊急修理を呼ぶ（${full.toLocaleString()}円）`, desc: '商品は無事。明日から通常営業' }, { label: '通常の修理を待つ', desc: '冷蔵商品の約4割を廃棄、3日間使えない' }], 0, { full });
    } },
  { id: 'tourists', name: '観光客の増加', w: ({ st }) => (inArea(st, 'tourist', 'highway') ? 2.2 : inArea(st, 'station', 'downtown', 'nightlife') ? 0.8 : 0),
    run: ({ sim, st, day }) => {
      st.effects.push({ kind: 'traffic', mult: 1.2, until: day + 9 });
      sim.alert(st.id, `${st.name}：周辺に観光客が増えています。10日間 来店客が約2割増えます（品切れに注意）`, 'pos');
    } },
  { id: 'corp_exit', name: '近隣企業の撤退', w: ({ st }) => (inArea(st, 'office', 'industrial', 'downtown', 'regional') ? 1.2 : 0),
    run: ({ sim, st, day }) => {
      st.effects.push({ kind: 'traffic', mult: 0.9, until: day + 60 });
      sim.alert(st.id, `${st.name}：近くの事業所が撤退しました。60日ほど平日の客足が約1割減ります`, 'neg');
    } },
  { id: 'waste_up', name: '廃棄商品の増加', w: () => 1.2,
    run: ({ sim, st, day }) => {
      st.effects.push({ kind: 'traffic', mult: 0.86, until: day + 2 });
      sim.alert(st.id, `${st.name}：近くの道路工事で3日間 客足が落ちています。弁当・おにぎりなど日配品の廃棄が増えそうです（発注量を見直せます）`, 'neg');
    } },
  { id: 'heat_drinks', name: '猛暑による飲料需要増加', w: ({ sim }) => (sim.c.weather === 'heat' ? 6 : 0),
    run: ({ sim, st, day }) => {
      st.effects.push({ kind: 'cat', cat: 'drink', mult: 1.2, until: day + 2 });
      st.effects.push({ kind: 'cat', cat: 'ice', mult: 1.2, until: day + 2 });
      sim.alert(st.id, `${st.name}：猛暑で飲料とアイスがよく売れています（3日間 需要＋20%）。在庫を多めに`, 'pos');
    } },
  { id: 'sns_bad', name: 'SNSで接客への不満が拡散', w: ({ st }) => (st.satisfaction < 55 ? 1.5 : 0.2),
    run: ({ sim, st, day }) => {
      st.reputation = Math.max(0, st.reputation - 5);
      st.effects.push({ kind: 'traffic', mult: 0.93, until: day + 5 });
      sim.alert(st.id, `${st.name}：レジ待ちや品切れへの不満がSNSに投稿されました。評判が下がり、数日客足が減ります`, 'neg');
    } },
  { id: 'big_order', name: '近隣イベントの差し入れ需要', w: () => 0.8,
    run: ({ sim, st, day }) => {
      st.effects.push({ kind: 'cat', cat: 'drink', mult: 1.3, until: day + 1 });
      st.effects.push({ kind: 'cat', cat: 'onigiri', mult: 1.3, until: day + 1 });
      sim.alert(st.id, `${st.name}：近くで催しがあり、2日間 おにぎりと飲料の需要が増えます`, 'pos');
    } },
];

export const CHAIN_EVENTS: ChainEventDef[] = [
  // 最低賃金の改定（年1回）：賃金水準そのもの（wageLevel）は物価に合わせて毎日少しずつ上がっている。
  // 雇ったときの賃金のままになっている従業員の賃金を、いまの水準まで引き上げる（賃金水準を二重に上げない）
  { id: 'min_wage', name: '最低賃金引き上げ', p: ({ sim, day }) => (day % 240 === 130 && sim.c.minWageYear !== Math.floor(day / 240) ? 1 : 0),
    run: ({ sim, day }) => {
      const c = sim.c;
      const prev = c.minWageLevel ?? 1;
      const up = Math.max(0, c.wageLevel / prev - 1);
      c.minWageYear = Math.floor(day / 240);
      c.minWageLevel = c.wageLevel;
      let raised = 0;
      for (const st of c.stores) for (const sf of st.staff) {
        const floor = Math.round((ROLE_MAP[sf.role].wage * 0.9 * c.wageLevel) / 100) * 100;
        if (sf.wage < floor) { sf.wage = floor; raised++; }
      }
      if (up < 0.004) return;
      sim.h.news(`最低賃金が${(up * 100).toFixed(1)}%引き上げ、小売・外食の人件費が増加`, 'アルバイト・パートの時給が上がります。コンビニでは人件費の増加分を、価格・シフト・セルフレジなどで吸収する必要があります。', 'neg', 2);
      sim.alert(0, `最低賃金が${(up * 100).toFixed(1)}%上がりました${raised ? `。${raised}人の賃金を新しい水準に引き上げました` : ''}（新しく雇う人の賃金も上がります）`, 'neg');
    } },
  { id: 'food_cost', name: '食品の仕入れ価格上昇', p: ({ sim }) => ((sim.c.chainFx ?? []).some((f) => f.kind === 'cost') ? 0 : 1 / 170 + Math.max(0, sim.h.s.economy.inflation - 2.5) / 600),
    run: ({ sim, rnd }) => {
      const up = 0.03 + rnd() * 0.04;
      sim.pushChainFx('cost', 1 + up, 30, '食品の仕入れ価格上昇');
      sim.h.news(`食品メーカーが相次ぎ値上げ、仕入れ価格が約${(up * 100).toFixed(0)}%上昇`, '原材料と包装資材の値上がりを理由に、弁当・パン・菓子などの仕入れ価格が30日ほど上がります。販売価格を据え置くと粗利が減ります。', 'neg', 1);
      sim.alert(0, `仕入れ価格が約${(up * 100).toFixed(0)}%上がりました（30日間）。販売価格の見直しを検討できます`, 'neg');
    } },
  { id: 'cashless_down', name: 'キャッシュレス決済障害', p: () => 1 / 200,
    run: ({ sim }) => {
      sim.pushChainFx('traffic', 0.86, 1, 'キャッシュレス決済障害');
      sim.h.news('キャッシュレス決済で大規模な障害、店頭は現金のみの対応に', '決済事業者のシステム障害で、コンビニ各社でスマホ決済とカード決済が使えなくなっています。現金を持たない客が買い物をあきらめています。', 'neg', 1);
      sim.alert(0, 'キャッシュレス決済の障害で、今日は全店で客足が約14%減ります', 'neg');
    } },
  { id: 'hq_campaign', name: '本部の販促キャンペーン', p: ({ sim }) => ((sim.c.chainFx ?? []).some((f) => f.label === '本部の販促キャンペーン') ? 0 : 1 / 60),
    run: ({ sim }) => {
      sim.pushChainFx('traffic', 1.08, 7, '本部の販促キャンペーン');
      sim.h.news('コンビニ本部が全国キャンペーンを開始、テレビCMとアプリで集客', '人気商品の増量や割引クーポンを配る全国キャンペーンが7日間行われます。費用は本部の負担です。', 'pos', 1);
      sim.alert(0, '本部の全国キャンペーンが始まりました。7日間 全店の客足が約8%増えます（費用は本部負担）', 'pos');
    } },
  { id: 'hit_product', name: '人気商品の発売', p: () => 1 / 90,
    run: ({ sim, day, rnd }) => {
      const cats: CategoryId[] = ['sweets', 'bento', 'hotsnack', 'onigiri', 'bread', 'ice', 'coffee'];
      const cat = cats[Math.floor(rnd() * cats.length)];
      for (const st of sim.c.stores) if (st.open) st.effects.push({ kind: 'cat', cat, mult: 1.3, until: day + 6 });
      sim.h.news(`コンビニの新作${CAT_MAP[cat].name}が話題、各地で品薄に`, `発売直後から人気が集まり、7日間ほど${CAT_MAP[cat].name}の需要が約3割増えます。`, 'pos', 1);
      sim.alert(0, `新作の${CAT_MAP[cat].name}が人気です。7日間 全店で${CAT_MAP[cat].name}の需要が約3割増えます`, 'pos');
    } },
  { id: 'snow_delay', name: '大雪による物流の遅延', p: ({ sim }) => (sim.c.weather === 'snow' ? 0.6 : 0),
    run: ({ sim }) => {
      for (const d of sim.c.deliveries) d.arrive += 6;
      sim.alert(0, '大雪で配送が大幅に遅れています（約18時間）。日配品が品薄になる恐れがあります', 'neg');
    } },
  { id: 'comp_open_wave', name: '競合チェーンの出店攻勢', p: ({ sim }) => (sim.h.s.economy.gdp > 2.5 ? 1 / 400 : 1 / 800) * Math.min(3, Math.sqrt(sim.c.stores.length)),
    run: ({ sim, rnd }) => {
      const open = sim.c.stores.filter((st) => st.open);
      const st = open[Math.floor(rnd() * open.length)];
      if (!st) return;
      st.competition = Math.min(0.4, st.competition + 0.04);
      sim.alert(st.id, `${st.name}：競合チェーンが近くに新店を出しました。客足が少しずつ流れます（評判と品ぞろえで対抗できます）`, 'neg');
    } },
];
