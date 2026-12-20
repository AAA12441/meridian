import { testFlags } from '../features';
// 世界経済エンジン（WorldEconomy）：国家・中央銀行・政府・産業・資源・貿易・為替・NPC・イベント・ニュース・経済史を
// 共通のゲームクロックで動かす。画面描画とは独立。国内（日本）のマクロは既存の国内経済モデルと同期させ、
// 同じ出来事を二重に計算しないよう、世界→国内への影響はここで一度だけ受け渡す。
import { linkCurrencies, linkRates } from './world/unions';
import { EVENT_REACTION } from '../market_stats';
import { hashGauss } from '../pricemodel';
import { ensureLite, stepLite, viewAll, recordAnnual, setPolFx, type CountryView, type ExtraComm, type LiteC, type LiteState } from './world/lite';
import { ensurePol, polDay, DEFAULT_POL_SETTINGS, type PolHost } from '../politics/sim';
import { ensureGeo, geoDay, settingsOf as geoSettingsOf, type GeoHost } from './geopolitics/sim';
import { geoEffects, marginFor, type GeoDayFx } from './geopolitics/impact';
import { setGeoLite, setGeoOn } from './geopolitics/replaced';
import { geoViews } from './geopolitics/view';
import type { GeoState } from './geopolitics/types';
import type { PolState } from '../politics/types';
import { WORLD, WORLD_MAP, detailOf, isoOf } from './world/registry';
import { runLiteEvents, type RunHost } from './world/run';
import { computeTrade, type TradeResult } from './world/trade';
import { SeededRng, gauss, type Rng } from '../rng';
import type { Company, GameState, NewsItem, SectorId } from '../types';
import { COUNTRY_DEFS, COUNTRY_MAP, HOME, RESERVE } from './countries';
import { COMMODITY_DEFS, COMMODITY_MAP, INDUSTRY_DEFS, INDUSTRY_MAP, STAGE_NAME } from './industries';
import {
  INDEX_NAME, MONTH, PHASE_NAME, PHASE_TONE, QUARTER, YEAR, classify, clamp, emptyAcc, findC, fxDrivers, hpiFair, newCountry, nominalGdp,
  recordCountry, setPhase, stepCountryDay, stepCountryMonth, stepCountryYear, stepIndexTick, updatePpp, worldAvg, type MacroInputs,
} from './model';
import { POLICY_NAME, plannedMove, policyIndustryBoost, stepCentralBank, stepGovernment, taylor, type CbResult } from './policy';
import { ensureMacro, reviewRating, stepBanks, stepBudget, yieldCurve } from './macro';
import { RATINGS } from './countries';
import { indExcess, newCommodity, newIndustry, stepCommodityDay, stepCommodityTick, stepIndustries, stepIndustriesYear, stepTrade } from './sectors';
import { applyEvents, emptyEvAcc, maybeStartEvent, type EvAcc, type EvHost } from './events';
import { TPL_MAP as TPL_MAP_DBG } from './flow/templates';
import { debugStart, ensureFlow, flowConvFx, flowDay, flowOf, type FlowConvFx, type FlowHost, type FlowStart } from './flow/engine';
import { TPL_MAP } from './flow/templates';
import { trimNews } from '../news';
import { convRelated } from '../newsMeta';
import type { AnalystFc, AnnualReport, CalendarItem, CommodityId, CountryId, CountryState, HistoryEntry, IndustryId, NewsCat, Phase, PubCountry, PubKey, PubStat, WxEvent, WxState } from './types';
import { recessionRisk } from './macro';

export const MEDIA = 'メリディアン・エコノミック・タイムズ';
export const GUIDE_TEXT: Record<'tighten' | 'ease' | 'hold' | 'watch', string> = { tighten: '物価の動向次第で追加の利上げもありうる', ease: '景気の下支えのため利下げの余地がある', hold: '当面は現在の金利を維持する', watch: '経済指標を見ながら慎重に判断する' };
export const MEDIA_SHORT = 'MET';

const round1 = (x: number) => Math.round(x * 10) / 10;
/** 毎月の指標の発表日（月の何日目か）と、市場予想のぶれ */
const PUB_SCHEDULE: { k: PubKey; m: number; noise: number }[] = [
  { k: 'pmi', m: 4, noise: 0.8 }, { k: 'unemp', m: 7, noise: 0.15 }, { k: 'cpi', m: 11, noise: 0.2 }, { k: 'core', m: 11, noise: 0.15 },
  { k: 'ppi', m: 12, noise: 0.4 }, { k: 'retail', m: 14, noise: 0.6 }, { k: 'tb', m: 16, noise: 0.3 },
];
export const PUB_NAME: Record<PubKey, { name: string; unit: string; freq: string }> = {
  gdp: { name: '実質GDP成長率', unit: '%', freq: '四半期' }, cpi: { name: '消費者物価（前年比）', unit: '%', freq: '毎月' }, core: { name: 'コア消費者物価', unit: '%', freq: '毎月' },
  ppi: { name: '生産者物価（前年比）', unit: '%', freq: '毎月' }, unemp: { name: '失業率（雇用統計）', unit: '%', freq: '毎月' }, pmi: { name: '製造業景況指数', unit: '', freq: '毎月' },
  retail: { name: '小売売上高（前年比・名目）', unit: '%', freq: '毎月' }, tb: { name: '貿易収支（GDP比）', unit: '%', freq: '毎月' },
};
/** 内部の値（発表の元になる真の値） */
function pubTrue(c: CountryState, k: PubKey): number {
  const m = c.mx!;
  switch (k) {
    case 'gdp': return c.growth;
    case 'cpi': return c.infl;
    case 'core': return m.core;
    case 'ppi': return m.ppiInfl;
    case 'unemp': return c.unemp;
    case 'pmi': return c.pmi;
    case 'retail': return c.growth * 0.9 + m.cD * 0.3 + c.infl;
    case 'tb': return c.tb / Math.max(1, nominalGdp(c)) * 100;
  }
}
export const ANALYSTS: { id: 'bull' | 'bear' | 'hawk' | 'growth' | 'long'; name: string; style: string }[] = [
  { id: 'bull', name: 'ハーバーライト証券', style: '強気派' },
  { id: 'bear', name: 'ノースゲート総合研究所', style: '弱気派' },
  { id: 'hawk', name: 'セントラル・クレジット', style: 'インフレ警戒派' },
  { id: 'growth', name: 'ブライトフィールド経済研究所', style: '成長重視派' },
  { id: 'long', name: 'ロングビュー資産運用', style: '長期投資重視派' },
];
export const ANALYST_COUNTRIES: CountryId[] = ['mizuho', 'armelia', 'huaron', 'eisen', 'albion', 'indra'];
/** アナリストの予想（1年後の成長率・物価・政策金利・景気後退の確率）。公表値・市場価格・自分の見方だけを使う */
function analystForecast(id: 'bull' | 'bear' | 'hawk' | 'growth' | 'long', c: CountryState, P: PubCountry, target: number, oilTrend: number): AnalystFc {
  const m = c.mx!;
  const g0 = P.stats.gdp!.v, i0 = P.stats.cpi!.v;
  const gHist = P.log.filter((x) => x.k === 'gdp').map((x) => x.v);
  const trend = gHist.length ? gHist.reduce((a, b) => a + b, 0) / gHist.length : g0;
  const pmi = P.stats.pmi?.v ?? 50;
  const uHist = P.log.filter((x) => x.k === 'unemp').map((x) => x.v);
  const uCh = uHist.length >= 4 ? uHist[0] - uHist[3] : 0;
  const slope = (m.yc[4] ?? 0) - (m.yc[0] ?? 0);
  const risk0 = recessionRisk(c, m, pmi, uCh);
  let g = 0.45 * g0 + 0.55 * trend + (pmi - 50) * 0.12 + slope * 0.2 - risk0 * 1.5;
  let i = 0.6 * i0 + 0.4 * target + oilTrend * 0.02;
  let risk = risk0;
  if (id === 'bull') { g += 0.7; risk *= 0.6; i -= 0.2; }
  if (id === 'bear') { g -= 0.7; risk = Math.min(0.95, risk * 1.6 + 0.05); }
  if (id === 'hawk') { i += 0.8 + Math.max(0, oilTrend) * 0.02; }
  if (id === 'growth') { g = 0.3 * g0 + 0.3 * trend + (pmi - 50) * 0.25 + slope * 0.3; }
  if (id === 'long') { g = trend; i = 0.3 * i0 + 0.7 * target; risk = 0.5 * risk + 0.07; }
  // 政策金利の予想：公表値から見た政策ルール（中央銀行の本当の判断は知らない）
  const rStar = 1.3;
  const rule = rStar + i + 0.5 * (i - target) + 0.5 * (g - trend);
  const r = c.rate + (rule - c.rate) * 0.5 + (id === 'hawk' ? 0.5 : 0);
  return { g: round1(g), i: round1(i), r: Math.round(r * 4) / 4, risk: Math.round(clamp(risk, 0.01, 0.95) * 100) / 100 };
}
const TPD = 8;
const GOLD_OZ = 31.1035;

/** 本体（Game）とのつなぎ */
export interface WxHost {
  readonly s: GameState;
  companies(): Company[];
  /** 国内の株価指数（MERIDIAN総合） */
  homeIndex(): number;
  /** 国内の不動産価格指数（なければ null） */
  homeHpi(): number | null;
  /** 金の価格（円／g）と変更 */
  goldYen(): number;
  bumpGold(logRet: number): void;
  /** 国債利回りへの波及（%ポイント） */
  bumpYield(dy: number): void;
  /** 国内の景気局面を変える（金融危機の波及など） */
  homeCrisis(): void;
  /** 純資産・株式評価額・含み損益・確定損益・配当・事業の評価額 */
  netWorth(): number;
  stockValue(): number;
  estateEquity(): number;
  notify(text: string, tone: 'pos' | 'neg' | 'neu' | 'gold', go?: string): void;
  /** 株式分割（持ち株・注文・チャートもあわせて調整） */
  split(c: Company, n: number): void;
  /** 海外企業の新規上場 */
  listForeign(cty: CountryId, ind: IndustryId): Company | null;
  /** v18：プレイヤーが事業・投資をしている国（ISO） */
  activeCountries?(): string[];
  /** v39：世界経済100テーマの効果を受け皿へ（乱数なし・上限つき） */
  themeFx?(acc: EvAcc, w: WxState, day: number): void;
  /** v40：企業グループ・技術・国の興亡の効果（受け皿へ。上限つき） */
  corpFx?(acc: EvAcc, w: WxState, day: number): void;
  /** v40：通貨統合を終えた連合（既存のユーロ圏以外） */
  curUnions?(): CountryId[][];
}

export function newWx(seed: number, day: number, scenario = 'standard'): WxState {
  const rng = new SeededRng((seed ^ 0x77e7_0bad) >>> 0);
  const w: WxState = {
    v: 1, rs: rng.s, scenario, last: day - 1, start: day,
    countries: COUNTRY_DEFS.map((d) => newCountry(d.id, day, rng)),
    comms: COMMODITY_DEFS.map((d) => newCommodity(d.id)),
    inds: INDUSTRY_DEFS.map((d) => newIndustry(d.id)),
    events: [], eventLog: [], cooldown: {}, history: [], reports: [],
    world: { stk: 1000, stkHigh: 1000, hist: [] }, tension: 0.25, yearStart: null, nextEventId: 1,
  };
  w.rs = rng.s;
  return w;
}

export class WorldEconomy {
  private _rng: SeededRng | null = null;
  private acc: EvAcc = emptyEvAcc(emptyAcc());
  /** プレイヤーの会社グループなど、世界経済の外からの影響（翌日の受け皿に足す。セーブには残さない） */
  private ext: { gap: number; stress: number; ind: Partial<Record<IndustryId, number>> } = { gap: 0, stress: 0, ind: {} };
  externalShock(x: { gap?: number; stress?: number; ind?: Partial<Record<string, number>> }) {
    this.ext.gap = clamp(this.ext.gap + (x.gap ?? 0), -0.03, 0.03);
    this.ext.stress = clamp(this.ext.stress + (x.stress ?? 0), 0, 0.03);
    for (const [k, v] of Object.entries(x.ind ?? {})) this.ext.ind[k as IndustryId] = clamp((this.ext.ind[k as IndustryId] ?? 0) + (v ?? 0), -8, 8);
  }
  private newsToday = 0;
  /** 直近ティックの国別の為替変化（対数）と業界の株価要因（ティックあたり） */
  readonly fxRet: Partial<Record<CountryId, number>> = {};
  readonly indTick: Partial<Record<IndustryId, number>> = {};
  private comms!: Record<CommodityId, WxState['comms'][number]>;
  private cache = { inp: null as MacroInputs | null };
  /** v20：追加の国の株価指数・為替の前日からの変化（保存しない。読み込み直後は0） */
  liteRet: Record<string, { stk: number; fx: number; lvl: [number, number] }> = {};
  constructor(readonly h: WxHost) {}

  get s() { return this.h.s; }
  get w(): WxState { return this.s.wx!; }
  get rng(): Rng { if (!this._rng) this._rng = new SeededRng(this.w.rs); return this._rng; }
  private sync() { if (this._rng) this.w.rs = this._rng.s; }
  get ready() { return !!this.s.wx; }

  /** 状態の準備（新規・旧セーブ共通）。既存のデータは変更しない */
  ensure(day: number) {
    if (!this.s.wx) this.s.wx = newWx(this.s.seed ?? 1, day);
    this._rng = null;
    this.comms = Object.fromEntries(this.w.comms.map((c) => [c.id, c])) as any;
    // 後から追加された資源・産業・国家があれば補う（既存の値は変えない）
    for (const d of COMMODITY_DEFS) if (!this.w.comms.some((c) => c.id === d.id)) this.w.comms.push(newCommodity(d.id));
    for (const d of INDUSTRY_DEFS) if (!this.w.inds.some((c) => c.id === d.id)) this.w.inds.push(newIndustry(d.id));
    for (const d of COUNTRY_DEFS) if (!this.w.countries.some((c) => c.id === d.id)) this.w.countries.push(newCountry(d.id, day, this.rng));
    this.comms = Object.fromEntries(this.w.comms.map((c) => [c.id, c])) as any;
    this.w.yearStart ??= this.snapshotYear(day);
    // v12：支出面のGDP・銀行・利回り曲線などの拡張項目（旧セーブには初期値を補うだけ）
    for (const c of this.w.countries) ensureMacro(c);
    // v19：テンプレート方式のイベント（旧セーブには空の状態を足すだけ）
    ensureFlow(this.w, this.s.seed ?? 1, day);
    // v18：追加の国・地域（新しいゲーム・旧セーブとも、読み込んだ時点で作る。最初の日を待たずに一覧・地図に出るように）
    ensureLite(this.w, this.s.seed ?? 1, day);
    // v30：選挙・政党・政治（旧セーブには読み込んだ時点で現実の基準日の初期データから作る）
    this.pol(day);
    // v32：世界情勢（旧セーブには読み込んだ時点の経済・政治から作る。過去の紛争は作らない）
    this.geo(day);
    setGeoOn(!this.w.quiet && !testFlags.geoOff);
    // 金は既存の金市場（円／g）が正。開始直後は基準値をその価格に合わせる（初日に前日比が大きく出ないように）
    const gold = this.comms.gold;
    if (gold && gold.hist.length === 0) {
      const p = this.h.goldYen() * GOLD_OZ / this.fx(RESERVE);
      if (Number.isFinite(p) && p > 0) gold.price = gold.prev = gold.base = gold.cost = p;
    }
  }

  country(id: CountryId) { return findC(this.w, id); }
  commodity(id: CommodityId) { return this.comms[id]; }
  industry(id: IndustryId) { return this.w.inds.find((x) => x.id === id)!; }
  /** 現地通貨→円 */
  fx(id: CountryId | undefined) { return !id || id === HOME ? 1 : this.country(id).fx; }
  /** 資源の円建て価格 */
  commodityYen(id: CommodityId) { return this.comms[id].price * this.fx(RESERVE); }

  // ===================== ティック（ゲーム内3時間） =====================
  tick() {
    const w = this.w, r = this.rng;
    const inp = this.cache.inp ?? this.inputs();
    // 為替：基準（円）に対する各通貨の動き。円そのものの要因は相対化で反映
    const home = this.country(HOME);
    const zh = fxDrivers(home, inp, this.acc) / TPD;
    const nh = gauss(r) * 0.0026 / Math.sqrt(TPD);
    for (const c of w.countries) {
      if (c.id === HOME) { this.fxRet[HOME] = 0; continue; }
      const d = COUNTRY_MAP[c.id];
      const z = fxDrivers(c, inp, this.acc) / TPD;
      const sig = 0.0042 * (1 + (1 - d.safe) * 0.5) * (1 + c.stress) / Math.sqrt(TPD);
      const lr = clamp(z - zh + sig * gauss(r) - nh, -0.05, 0.05);
      c.fx *= Math.exp(lr);
      this.fxRet[c.id] = lr;
    }
    // v18：共通通貨・固定相場（ユーロ圏の3か国は同じユーロ、サウジ・リヤルは米ドルに固定）。乱数は使わない
    for (const [id, lr] of linkCurrencies(w, this.h.curUnions?.())) this.fxRet[id] = (this.fxRet[id] ?? 0) + lr;
    // 資源
    const ci = { worldGap: inp.worldGap, worldGrowth: inp.worldGrowth, worldInfl: inp.worldInfl, indExcess: indExcess(w), supplyShock: this.acc.comSupply, demandShock: this.acc.comDemand, tradeLoss: this.tradeLoss };
    for (const c of w.comms) stepCommodityTick(c, ci, r, TPD);
    // 金（既存の金市場が正）：米ドル建て・オンスに換算して表示
    const gold = this.comms.gold;
    gold.price = this.h.goldYen() * GOLD_OZ / this.fx(RESERVE);
    // 株価指数（国内は既存の指数）
    for (const c of w.countries) {
      if (c.id === HOME) continue;
      stepIndexTick(c, inp, this.acc, r, TPD);
    }
    for (const s of w.inds) this.indTick[s.id] = s.ret / TPD;
    this.sync();
  }
  private tradeLoss: Partial<Record<CommodityId, number>> = {};

  /** 企業株価に効く要因（1ティック分）。海外企業は国の株価指数と為替、全企業に業界要因 */
  factor(c: Company): { foreign: boolean; macro: number; fx: number; ind: number; fair: number } | null {
    if (!this.ready) return null;
    const ind = c.ind ? this.indTick[c.ind] ?? 0 : 0;
    if (c.iso && this.liteRet[c.iso]) { const lr = this.liteRet[c.iso]; return { foreign: true, macro: lr.stk / TPD, fx: lr.fx / TPD, ind, fair: 1 }; }
    if (!c.cty || c.cty === HOME) return { foreign: false, macro: 0, fx: 0, ind, fair: 1 };
    const k = this.country(c.cty);
    // 売上は初期レートで円換算した値なので、適正株価には為替の変化（現在／初期）を掛ける
    return { foreign: true, macro: k.stkRet, fx: this.fxRet[c.cty] ?? 0, ind, fair: k.stkVal * Math.exp(-0.04 * (k.rateEff - this.country(HOME).rateEff)) * (k.fx / COUNTRY_MAP[c.cty].fx0) };
  }

  /** 企業の業績に効く日次の要因（売上成長の上乗せ・利益率の変化） */
  fundamentals(c: Company): { demand: number; margin: number } {
    if (!this.ready) return { demand: 0, margin: 0 };
    let demand = 0, margin = 0;
    if (c.ind) {
      const s = this.industry(c.ind);
      demand += (s.g - Math.min(s.trend, INDUSTRY_MAP[c.ind].trend)) / 100 * 0.5;
      margin += (s.margin - INDUSTRY_MAP[c.ind].margin) * 0.0012;
    }
    if (c.cty && c.cty !== HOME) {
      const k = this.country(c.cty);
      demand += (k.growth - k.pot) * 0.012 * c.beta + k.gapV * YEAR * 0.004;
    }
    // v30：政治（施行中の法人税・規制などの法案）による利益率の変化
    const pf = this.w.pol?.fx;
    if (pf) { const iso = c.iso ?? (c.cty ? isoOf(c.cty) : 'JP'); const m = pf[iso]?.m; if (m) margin += m * 0.00015; }
    // v32：世界情勢（社会不安・制裁・紛争・復興）による国×産業の需要・利益率（企業ごとに感応度が違う。出来事の間だけ効く）
    if (this.geoFx) { const iso = c.iso ?? (c.cty ? isoOf(c.cty) : 'JP'); const gm = marginFor(this.geoFx, iso, c.ind, c.id); if (gm) { margin += gm * 0.003; demand += gm * 8; } }
    return { demand, margin };
  }

  // ===================== 日次 =====================
  day(day: number) {
    const w = this.w, r = this.rng;
    if (day <= w.last) return;
    w.last = day;
    setGeoOn(!!w.geo && !w.quiet && !testFlags.geoOff);
    this.newsToday = 0;
    const base = emptyAcc();
    this.acc = emptyEvAcc(base);
    if (this.ext.gap || this.ext.stress || Object.keys(this.ext.ind).length) {
      const a = this.acc;
      a.gapV[HOME] = (a.gapV[HOME] ?? 0) + this.ext.gap;
      a.stress[HOME] = (a.stress[HOME] ?? 0) + this.ext.stress;
      a.ind ??= {};
      for (const [k, v] of Object.entries(this.ext.ind)) a.ind[k as IndustryId] = (a.ind[k as IndustryId] ?? 0) + (v ?? 0);
      this.ext = { gap: 0, stress: 0, ind: {} };
    }
    // イベント（効果は受け皿へ）
    const evHost = this.evHost();
    const { ended, spawned } = applyEvents(w, day, this.acc, r, evHost);
    const started = maybeStartEvent(w, day, r, evHost);
    for (const e of [...spawned, ...(started ? [started] : [])]) this.onEventStart(e, day);
    for (const e of ended) this.onEventEnd(e, day);
    // テンプレート方式のイベント（日常ニュース〜歴史的。連鎖は時間差で起きる）
    const flow = ensureFlow(w, this.s.seed ?? 1, day);
    for (const fs of flowDay(w, flow, day, this.acc, this.flowHost())) this.onFlowStart(fs, day);
    // v39：世界経済100テーマ（効果は受け皿へ。テーマ側は独自の乱数で進む）
    if (!w.quiet) this.h.themeFx?.(this.acc, w, day);
    if (!w.quiet) this.h.corpFx?.(this.acc, w, day);
    // v18：追加の国・地域の出来事と国際組織（効果は詳細国の受け皿と資源にも届く）
    const lite = ensureLite(w, this.s.seed ?? 1, day);
    this.extraDemand = {};
    const views0 = viewAll(w);
    runLiteEvents(w, lite, views0, day, this.acc, this.liteHost(), this.extraDemand);
    // v30：選挙・政党・政治（独自の乱数。効果は受け皿と追加の国の効果へ。ショックテスト中は止める）
    setPolFx(undefined);
    if (!w.quiet) { const pol = this.pol(day); polDay(w, pol, day, this.polHost(views0, lite)); setPolFx(pol.fx); }
    // v32：世界情勢（独自の乱数。政治の後に。効果は受け皿・追加の国の効果・資源へ。ショックテスト中は止める）
    setGeoLite(undefined); this.geoFx = undefined;
    if (!w.quiet && !testFlags.geoOff) {
      const g = this.geo(day);
      const gv = geoViews(views0);
      geoDay(g, day, this.geoHost(gv, lite));
      this.geoFx = geoEffects(g, day, this.acc, geoSettingsOf(g), gv, (k, v) => { this.extraDemand[k as ExtraComm] = (this.extraDemand[k as ExtraComm] ?? 0) + v; });
      setGeoLite(this.geoFx.lite);
    }
    w.tension = clamp(w.tension * 0.997 + this.acc.tension + gauss(r) * 0.006, 0, 1);
    if (this.acc.gold) this.h.bumpGold(this.acc.gold);
    // 国内（日本）の同期と、世界→国内の影響
    const inp = this.inputs();
    this.cache.inp = inp;
    this.syncHome(day, inp);
    // 海外の国家
    for (const c of w.countries) {
      if (c.id === HOME) continue;
      stepCountryDay(w, c, inp, this.acc, r, day);
      this.financial(c, day);
      c.senti += (clamp(Math.tanh(Math.log(c.stk / c.stkPrev) * 6) * 0.5 + (c.conf - 50) / 100 - c.stress + inp.worldSenti * 0.3, -1, 1) + (this.acc.senti[c.id] ?? 0) - c.senti) * 0.05;
      c.senti = clamp(c.senti, -1, 1);
      this.updatePhase(c, day);
      const cb = stepCentralBank(w, c, day, r);
      if (cb) this.onCb(c, cb, day);
    }
    linkRates(w);
    // v18：追加の国・地域（177）の経済
    stepLite(w, lite, inp, day, { active: () => this.activeIsos() }, this.extraDemand);
    // v20：追加の国の株価指数・為替（円換算）の1日の変化。格上げした標準銘柄（c.iso）の値動きに使う
    { const usdYen = this.country('armelia').fx; const nx: Record<string, { stk: number; fx: number; lvl: [number, number] }> = {};
      for (const lc of lite.c) { const yen = usdYen / lc.fx; const p = this.liteRet[lc.iso]; nx[lc.iso] = { stk: p && p.lvl[0] > 0 && lc.stk > 0 ? Math.log(lc.stk / p.lvl[0]) : 0, fx: p ? Math.log(yen / p.lvl[1]) : 0, lvl: [lc.stk, yen] }; }
      this.liteRet = nx; }
    if (day % MONTH === 0) this.trade = null;
    updatePpp(w, this.country(HOME));
    // 世界の株価指数
    this.updateWorldIndex();
    // 資源・産業
    for (const c of w.comms) stepCommodityDay(c, inp.worldInfl, day);
    const policy = policyIndustryBoost(w);
    stepIndustries(w, { worldGap: inp.worldGap, worldSlope: worldAvg(w, (c) => c.gapV) * YEAR, worldRate: worldAvg(w, (c) => c.rateEff), worldInfl: inp.worldInfl, worldSenti: inp.worldSenti, policy, shock: this.acc.ind, comms: this.comms, consumer: { ess: worldAvg(w, (c) => c.mx?.ess ?? 0), disc: worldAvg(w, (c) => c.mx?.disc ?? 0) } }, r, day);
    // データ発表の予想と結果
    this.releases(day);
    // 月次
    if (day % MONTH === 0) {
      for (const c of w.countries) { stepCountryMonth(c, r); c.stkPrev = c.stk; }
      const tr = stepTrade(w, this.comms);
      this.tradeLoss = tr.lost;
      this.monthlyNews(day);
    }
    // 四半期
    if (day % QUARTER === 0) {
      for (const c of w.countries) {
        const p = stepGovernment(w, c, day, r);
        if (p) this.onPolicy(c, p, day);
        recordCountry(c, day);
      }
      w.world.hist.push({ d: day, g: round2(inp.worldGrowth), inf: round2(inp.worldInfl), rate: round2(worldAvg(w, (c) => c.rate)), u: round2(worldAvg(w, (c) => c.unemp)), stk: Math.round(w.world.stk * 10) / 10 });
      if (w.world.hist.length > 400) w.world.hist.splice(0, w.world.hist.length - 400);
      this.companyActions(day);
    }
    // 年次
    if (day > w.start && (day - w.start) % YEAR === 0) {
      for (const c of w.countries) stepCountryYear(c, r);
      stepIndustriesYear(w, r);
      this.annualReport(day);
      recordAnnual(w, day, Math.round((day - w.start) / YEAR));
    }
    // 株価の記録・最高値
    if (day % MONTH === 0) this.records(day);
    this.sync();
  }

  /** 世界の状態をまとめた入力 */
  inputs(): MacroInputs {
    const w = this.w;
    // 前年比は対数変化（%）。単純な変化率の平均は値動きが大きいほど上に偏る（変動だけで「毎年値上がり」に見える）ため使わない
    const yoy = (id: CommodityId) => { const c = this.comms[id]; const h = c.hist; const past = h.length > 24 ? h[h.length - 24].p : c.base; return Math.log(c.price / past) * 100; };
    const tot: Partial<Record<CountryId, number>> = {};
    for (const d of COUNTRY_DEFS) {
      let a = 0, t = 0;
      for (const [k, v] of Object.entries(d.res)) { const c = this.comms[k as CommodityId]; if (!c || !v) continue; a += Math.log(c.price / c.cost) * v; t += v; }
      tot[d.id] = t ? a / t : 0;
    }
    return {
      tot, energyYoY: (yoy('crude') * 0.7 + yoy('natgas') * 0.3), foodYoY: (yoy('wheat') + yoy('rice')) / 2,
      worldGap: worldAvg(w, (c) => c.gap), worldSenti: worldAvg(w, (c) => c.senti) + this.acc.worldSenti,
      worldRealRate: worldAvg(w, (c) => c.rate - c.infl), worldInfl: worldAvg(w, (c) => c.infl), worldGrowth: worldAvg(w, (c) => c.growth),
      worldStress: worldAvg(w, (c) => c.stress),
      energyLvl: (this.comms.crude.price / this.comms.crude.base * 0.7 + this.comms.natgas.price / this.comms.natgas.base * 0.3) * 100,
      foodLvl: (this.comms.wheat.price / this.comms.wheat.base + this.comms.rice.price / this.comms.rice.base) / 2 * 100,
    };
  }

  /** 国内（日本）を既存の国内モデルと同期し、世界からの影響を一度だけ国内モデルへ渡す */
  private syncHome(day: number, inp: MacroInputs) {
    const s = this.s, e = s.economy, c = this.country(HOME), a = this.acc;
    // 世界→国内
    if (this.comms.crude) e.oil = clamp(this.comms.crude.price / COMMODITY_MAP.crude.p0 * 100, 40, 220);
    const xs = c.shares.x;
    const ext = worldAvg(this.w, (x) => (x.id === HOME ? 0 : x.gap));
    e.gdp += (ext - c.gap) * 0.0025 * xs + (a.gapV[HOME] ?? 0) * 1.5 + (c.tourism - 1) * 0.004;
    e.inflation += inp.energyYoY * 0.00024 + inp.foodYoY * 0.00016 + importPushHome(this.w) * 0.00005 + (a.infl[HOME] ?? 0) * 4;
    e.sentiment = clamp(e.sentiment + (a.senti[HOME] ?? 0) * 0.05 + a.worldSenti * 0.004, -1, 1);
    if (a.stk[HOME]) for (const co of this.h.companies()) if ((!co.cty || co.cty === HOME) && co.status !== 'delisted') co.pendingShock += a.stk[HOME]! * co.beta;
    // 円の対外的な動き（米ドルに対する変化）を国内企業へ（輸出企業は円安で有利）
    // ※既存の為替モデルと同じ係数。円安＝米ドルの円建て価格の上昇
    // 国内→国家データ
    c.growth = e.gdp;
    const gapNew = (e.gdp - c.pot) * 1.3;
    c.gapV = (gapNew - c.gap) * 0.05;
    c.gap += c.gapV;
    c.y *= Math.exp(e.gdp / 100 / YEAR);
    c.infl = e.inflation;
    c.cpi *= Math.pow(1 + e.inflation / 100, 1 / YEAR);
    c.pLvl = c.cpi / 100;
    c.rate = e.rate;
    c.rateEff += (c.rate - c.rateEff) * 0.012;
    c.senti = e.sentiment;
    c.stress = clamp(c.stress + (a.stress[HOME] ?? 0) - c.stress * 0.012 + (e.state === 'crisis' ? 0.01 : 0), 0, 1);
    if (c.stress > 0.6 && e.state !== 'crisis' && e.state !== 'bust') { this.h.homeCrisis(); c.stress -= 0.2; }
    c.tourism += (1 + (a.tourism[HOME] ?? 0) - c.tourism) * 0.03;
    c.conf += (clamp(50 + 5 * c.gap + 12 * e.sentiment - 2 * Math.max(0, e.inflation - 2), 5, 95) - c.conf) * 0.05;
    c.pmi += (clamp(50 + c.gapV * YEAR * 1.6 + c.gap * 0.7, 30, 70) - c.pmi) * 0.08;
    const idx = this.h.homeIndex();
    c.stkRet = Math.log(idx / Math.max(1, c.stk));
    c.stk = idx; c.stkHigh = Math.max(c.stkHigh, idx);
    const hp = this.h.homeHpi();
    if (hp) { c.hpiMom = c.hpiMom * 0.92 + Math.log(hp / c.hpi) * 48 * 100 * 0.08; c.hpi = hp; }
    c.unemp += ((COUNTRY_MAP[HOME].nairu - 0.4 * c.gap) - c.unemp) * 0.01;
    const sch = e.scheduled.find((x) => x.kind === 'rate');
    c.nextMeeting = sch?.day ?? c.nextMeeting;
    c.consensus = sch?.announced ? sch.forecast : null;
    // 表示用の内訳（支出面・銀行・財政・利回り曲線）。国内のGDPそのものは既存の国内モデルが決める
    ensureMacro(c);
    const mh = c.mx!;
    mh.cD += (c.gap * 0.8 - mh.cD) * 0.05; mh.iD += (c.gap * 2.2 + c.gapV * YEAR * 1.5 - mh.iD) * 0.05;
    mh.gD += (c.fiscal / Math.max(0.12, c.shares.g) - mh.gD) * 0.04; mh.xD += ((ext - c.gap) * 0.3 * xs - mh.xD) * 0.03;
    mh.gS += (c.gapV * YEAR - mh.gS) * 0.007;
    mh.rL += (c.rate + mh.spread - mh.rL) * 0.08; mh.rH += ((mh.yc[4] ?? c.rate) + 1.2 + mh.spread * 0.6 - mh.rH) * 0.03; mh.rI += (mh.rL - mh.rI) * 0.016; mh.rC += (mh.rL - 1.5 - mh.rC) * 0.008;
    mh.util = clamp(80 + 2.5 * c.gap, 55, 97);
    mh.core += (c.infl - mh.core) * 0.05; mh.ppiInfl += (c.infl + inp.energyYoY * 0.08 - mh.ppiInfl) * 0.05;
    mh.ePass += (inp.energyYoY - mh.ePass) * 0.025; mh.fPass += (inp.foodYoY - mh.fPass) * 0.018;
    c.deficit = stepBudget(c, mh, mh.base.res0);
    c.debt = clamp(c.debt + (-c.deficit - (c.growth + c.infl) * c.debt / 100) / YEAR, 0, 600);
    this.financial(c, day);
    const map: Record<string, Phase> = { expansion: 'expansion', boom: 'boom', bubble: 'bubble', bust: 'recession', slowdown: 'slowdown', recession: 'depression', crisis: 'crisis', recovery: 'recovery' };
    let ph = map[e.state] ?? 'expansion';
    if (ph === 'boom' && e.inflation > 3.5) ph = 'overheat';
    if (ph !== c.phase) { const prev = c.phase; setPhase(c, ph); this.onPhase(c, prev, day); } else c.phaseDays++;
  }

  /** 銀行・利回り曲線・格付け審査（1日分）。日本も同じ計算で表示用の値を持つ */
  private financial(c: CountryState, day: number) {
    const m = c.mx!;
    const b = stepBanks(c, m, day);
    c.stress = clamp(c.stress + b.stress, 0, 1);
    if (b.failed) {
      const d = COUNTRY_MAP[c.id];
      this.news({ cat: 'crisis', title: `${d.short}で中堅銀行が経営破綻、不良債権の処理で自己資本が不足`, body: `${d.short}の銀行の不良債権比率は${m.npl.toFixed(1)}%、自己資本比率は${m.cap.toFixed(1)}%に低下していました。融資基準が厳しくなり、企業の設備投資や住宅購入に影響が出るおそれがあります。`, importance: this.isMajor(c.id) ? 3 : 2, tone: 'neg', countries: [c.id], impact: { short: '銀行株・不動産の下落、信用スプレッドの拡大', long: '融資の縮小で設備投資・住宅・消費が数か月〜数年にわたって弱くなる。政府の資本注入で回復が早まる' } });
      this.hist({ kind: 'crisis', text: `${d.short}で銀行破綻`, country: c.id, tone: 'neg' }, day);
    }
    m.yc = yieldCurve(c, m, c.id === HOME ? c.rate : taylor(c));
    const rv = reviewRating(c, m, day);
    if (rv && (this.isMajor(c.id) || rv === 'down' || rv === 'up')) {
      const d = COUNTRY_MAP[c.id];
      const lab = RATINGS[m.rPub];
      const txt = rv === 'up' ? `格上げ（${lab}）` : rv === 'down' ? `格下げ（${lab}）` : rv === 'outlook+' ? `格付けの見通しを「ポジティブ」に（${lab}）` : `格付けの見通しを「ネガティブ」に（${lab}）`;
      this.news({ cat: 'govt', title: `格付け会社が${d.short}の国債を${txt}`, body: `政府債務はGDP比${c.debt.toFixed(0)}%、財政収支は${c.deficit.toFixed(1)}%、利払いはGDP比${m.bud.interest.toFixed(1)}%。`, importance: rv === 'down' || rv === 'up' ? 2 : 1, tone: rv === 'up' || rv === 'outlook+' ? 'pos' : 'neg', countries: [c.id], impact: { short: rv === 'down' || rv === 'outlook-' ? '国債利回りの上昇・通貨安に傾きやすい' : '国債利回りの低下・通貨高に傾きやすい', long: '格付けは国債の利回り、海外からの投資、企業の資金調達に影響する' } });
    }
  }

  private updatePhase(c: CountryState, day: number) {
    const next = classify(c);
    if (next === c.phase) return;
    const minDays = next === 'crisis' ? 0 : 60;
    if (c.phaseDays < minDays) return;
    const prev = c.phase;
    setPhase(c, next);
    this.onPhase(c, prev, day);
  }

  private updateWorldIndex() {
    const w = this.w;
    let ret = 0, wt = 0;
    for (const c of w.countries) { const g = nominalGdp(c); ret += (c.stkRet * TPD + Math.log(c.fx / c.fxPrev)) * g; wt += g; c.fxPrev = c.fx; }
    // 国内は日次の指数変化、海外は直近ティック×8で近似
    const home = this.country(HOME);
    void home;
    w.world.stk *= Math.exp(clamp(ret / wt, -0.2, 0.2));
    if (w.world.stk > w.world.stkHigh) w.world.stkHigh = w.world.stk;
  }

  // ===================== 本体への窓口 =====================
  private evHost(): EvHost {
    return {
      companies: () => this.h.companies().filter((c) => c.status === 'listed').map((c) => ({ id: c.id, name: c.name, cty: (c.cty ?? HOME) as CountryId, ind: c.ind, cap: c.price * c.shares })),
      shockCompany: (id, x) => { const c = this.h.companies().find((y) => y.id === id); if (c) c.pendingShock += x; },
      bumpTrend: (id, x) => { const s = this.industry(id); s.trend += x; },
    };
  }

  /** 開発用（デバッグパネル）：世界の出来事を起こす。効果は翌日からの受け皿に入る */
  debugFire(id: string, day: number): string | null {
    const w = this.s.wx!;
    const flow = ensureFlow(w, this.s.seed ?? 1, day);
    const fs = debugStart(w, flow, id, day, this.flowHost());
    if (!fs) return null;
    const before = this.s.news[0];
    this.onFlowStart(fs, day);
    return this.s.news[0] !== before ? this.s.news[0].title : (TPL_MAP_DBG[id]?.title ?? id).replace('{c}', fs.ev.c ?? '');
  }
  private flowHost(): FlowHost {
    return {
      companies: () => this.h.companies().filter((c) => c.status === 'listed').map((c) => ({ id: c.id, name: c.name, cty: (c.cty ?? HOME) as CountryId, ind: c.ind, cap: c.price * c.shares })),
      shockCompany: (id, x) => { const c = this.h.companies().find((y) => y.id === id); if (c) c.pendingShock += x; },
      tweakCompany: (id, d) => {
        const c = this.h.companies().find((y) => y.id === id);
        if (!c) return;
        if (d.rev) c.revenue *= 1 + clamp(d.rev, -0.1, 0.1);
        if (d.margin) c.margin = clamp(c.margin + d.margin, -0.3, 0.6);
        if (d.growth) c.growth = clamp(c.growth + d.growth, -0.2, 0.6);
      },
    };
  }
  /** コンビニへの直接の影響（訪日客・消費税・決済障害など。景気・物価・原材料は別の経路） */
  convFx(): FlowConvFx { return flowConvFx(flowOf(this.w), this.w.last); }

  /** テンプレート方式のイベントをニュースにする */
  private onFlowStart(fs: FlowStart, day: number) {
    const { ev, tpl } = fs;
    const s = this.s;
    const imp = (tpl.sev >= 4 ? 3 : tpl.sev === 3 ? 2 : 1) as 1 | 2 | 3;
    const tone = tpl.dir > 0 ? 'pos' : tpl.dir < 0 ? 'neg' : 'neu';
    const newsCat: NewsCat = ({ finance: 'world', intl: 'trade', tech: 'tech', energy: 'commodity', disaster: 'world', society: 'govt', corporate: 'earnings', consumer: 'retail' } as const)[tpl.cat];
    const item: NewsItem = {
      id: s.nextId++, tick: s.tick, day, title: fs.title, body: fs.body, importance: imp, tone,
      sectors: [...new Set(fs.inds.map((i) => INDUSTRY_MAP[i].sector))], companies: fs.companies, kind: 'world',
      cat: newsCat, countries: fs.countries, inds: fs.inds, impact: { short: tpl.short, long: tpl.long ?? '' },
      sev: tpl.sev, fcat: tpl.cat, ev: ev.id, tpl: tpl.id, cause: fs.cause, dur: tpl.dur, end: tpl.end ?? '影響期間の経過',
    };
    if (fs.parent) item.parent = fs.parent;
    if (ev.coEff) item.eff = { co: ev.coEff };
    const home = !fs.countries.length || fs.countries.includes(HOME);
    const convInd = fs.inds.some((i) => i === 'conv' || i === 'retail' || i === 'foodmfg' || i === 'logistics' || i === 'beverage');
    const convCom = [...Object.keys(tpl.fx?.comS ?? {}), ...Object.keys(tpl.fx?.comD ?? {})].some((k) => k === 'wheat' || k === 'rice' || k === 'coffee' || k === 'crude');
    item.cv = !!tpl.fx?.conv || (home && tpl.scope !== 'company' && (convInd || tpl.cat === 'consumer')) || (tpl.sev >= 2 && convCom) || (home && convRelated({ ...item, cv: undefined }));
    s.news.unshift(item);
    trimNews(s);
    if (tpl.sev >= 3) this.hist({ kind: tpl.cat === 'tech' ? 'tech' : tpl.sev >= 4 && tpl.dir < 0 && tpl.cat === 'finance' ? 'crisis' : 'event', text: fs.title, country: fs.countries[0], ind: fs.inds[0], tone: tone === 'neu' ? 'neu' : tone }, day);
    if (tpl.sev >= 4) this.h.notify(`【${MEDIA_SHORT}】${fs.title}`, tpl.dir > 0 ? 'gold' : tpl.dir < 0 ? 'neg' : 'neu');
  }

  /** テスト用：テンプレート方式のイベントを強制的に起こす */
  forceFlow(id: string, country?: CountryId) {
    const f = ensureFlow(this.w, this.s.seed ?? 1, this.w.last);
    if (!TPL_MAP[id]) return false;
    f.pending.push({ t: id, day: this.w.last + 1, ...(country ? { c: country } : {}), root: 0, depth: 0, from: 0, seen: [] });
    return true;
  }

  /** テスト用：イベントを強制的に起こす（通常プレイの確率とは別） */
  force(id: string, country?: CountryId) {
    const e = maybeStartEvent(this.w, this.w.last, this.rng, this.evHost(), { id, country });
    if (e) this.onEventStart(e, this.w.last);
    this.sync();
    return e;
  }

  // ===================== ニュース =====================
  // ===================== v18：追加の国・地域 =====================
  private extraDemand: Partial<Record<ExtraComm, number>> = {};
  private trade: TradeResult | null = null;
  /** プレイヤーが事業・投資をしている国（簡易レベルの国も毎日計算する） */
  /** v30：政治の状態（なければ作る） */
  pol(day = this.w.last): PolState {
    return ensurePol(this.w, this.s.seed ?? 1, day, (iso) => {
      const v = viewAll(this.w).find((x) => x.iso === iso);
      return v ? [v.growth, v.infl, v.unemp, v.debt] : [0, 0, 0, 0];
    });
  }
  /** v32：世界情勢の状態（なければ作る） */
  geoFx: GeoDayFx | undefined;
  geo(day = this.w.last): GeoState { return ensureGeo(this.w, this.s.seed ?? 1, day); }
  private partnersOf(iso: string): string[] {
    const id = detailOf(iso);
    if (id) return this.country(id).partners.slice(0, 3).map((p) => isoOf(p.id));
    const reg = WORLD_MAP[iso]?.region;
    return WORLD.filter((d) => d.region === reg && d.iso !== iso).sort((a, b) => b.gdpUsd - a.gdpUsd).slice(0, 3).map((d) => d.iso);
  }
  private geoHost(views: ReturnType<typeof geoViews>, lite: LiteState): GeoHost {
    let lmap: Map<string, LiteC> | null = null;
    const stk = new Map(views.map((v) => [v.iso, v.stk]));
    return {
      views: () => views,
      pol: () => this.w.pol,
      stkLevel: (iso) => stk.get(iso) ?? 0,
      news: (n) => this.news({ cat: n.cat, title: n.title, body: n.body, importance: n.imp, tone: n.tone, isos: n.isos, countries: n.isos.map((i) => detailOf(i)).filter((x): x is CountryId => !!x), geo: n.ev }),
      notify: (text, tone, path) => this.h.notify(text, tone, path),
      tension: () => this.w.tension,
      energyYoY: () => this.cache.inp?.energyYoY ?? 0,
      foodYoY: () => this.cache.inp?.foodYoY ?? 0,
      partnersOf: (iso) => this.partnersOf(iso),
      shock: (iso, s, fx) => {
        if (!Number.isFinite(s) || !Number.isFinite(fx)) return;
        if (iso === 'JP') { for (const co of this.h.companies()) if ((!co.cty || co.cty === HOME) && co.status !== 'delisted') co.pendingShock += s * co.beta; return; }
        if (detailOf(iso)) { const g = this.w.geo!; const p = (g.pulse[iso] ??= [0, 0]); p[0] = Math.round((p[0] + s) * 1e5) / 1e5; p[1] = Math.round((p[1] + fx) * 1e5) / 1e5; return; }
        const L = (lmap ??= new Map(lite.c.map((x) => [x.iso, x]))).get(iso);
        if (L && L.stk > 0) { L.stk *= Math.exp(s); L.fx *= Math.exp(-fx); }
      },
    };
  }
  private polHost(views: CountryView[], lite: LiteState): PolHost {
    let lmap: Map<string, LiteC> | null = null;
    const self = this;
    return {
      views: () => views,
      get acc() { return self.acc; },
      detail: (iso) => { const id = detailOf(iso); return id ? this.country(id) : undefined; },
      lite: (iso) => (lmap ??= new Map(lite.c.map((x) => [x.iso, x]))).get(iso),
      partnersOf: (iso) => this.partnersOf(iso),
      tension: () => this.w.tension,
      recentLiteEvents: (iso, since) => lite.ev.filter((e) => e.iso === iso && e.d >= since).map((e) => ({ title: e.title, tone: e.tone, imp: e.imp })),
      news: (n) => { if (n.importance >= 2) this.news({ cat: 'govt', title: n.title, body: n.body, importance: n.importance, tone: n.tone, isos: n.isos, countries: n.isos.map((i) => detailOf(i)).filter((x): x is CountryId => !!x), inds: n.inds, sectors: n.sectors }); },
      notice: (text, tone, iso, path) => this.h.notify(text, tone, path ?? `/politics/c/${iso}`),
      homeShock: (stk, sec) => {
        for (const co of this.h.companies()) if ((!co.cty || co.cty === HOME) && co.status !== 'delisted') co.pendingShock += stk * co.beta + (sec[co.sector] ?? 0);
      },
      settings: () => ({ ...DEFAULT_POL_SETTINGS, ...this.w.pol?.set }),
      live: (iso, el) => { const p = this.w.pol; if (p) p.live = { iso, el, d: this.w.last, seen: false }; },
    };
  }
  activeIsos(): Set<string> { return new Set(this.h.activeCountries?.() ?? []); }
  /** すべての国・地域を同じ形で */
  views(): CountryView[] { return viewAll(this.w); }
  private vCache: { d: number; t: number; v: CountryView[] } | null = null;
  /** 同じ日・同じティックの間は使い回す（会社の海外事業の計算などで何度も呼ばれるため） */
  viewsCached(): CountryView[] {
    const t = this.s.tick;
    if (!this.vCache || this.vCache.t !== t) this.vCache = { d: this.w.last, t, v: viewAll(this.w) };
    return this.vCache.v;
  }
  /** 国際貿易（月1回の計算をキャッシュ） */
  tradeNow(): TradeResult { if (!this.trade) this.trade = computeTrade(this.w, viewAll(this.w), this.w.last); return this.trade; }
  private liteHost(): RunHost {
    return { news: (n) => this.news({ cat: n.org ? 'trade' : 'world', title: n.title, body: `${n.body}（ゲーム内の架空の出来事です）`, importance: n.imp, tone: n.tone, countries: n.detail ? [n.detail] : undefined, isos: [n.iso] }) };
  }

  private news(n: { cat: NewsCat; title: string; body: string; importance: 1 | 2 | 3; tone: 'pos' | 'neg' | 'neu'; countries?: CountryId[]; isos?: string[]; inds?: IndustryId[]; companies?: string[]; sectors?: SectorId[]; data?: NewsItem['data']; impact?: NewsItem['impact']; eff?: NewsItem['eff']; geo?: number }) {
    // 同じ日に大量のニュースが出ないよう、重要度1は1日3件まで
    if (n.importance === 1 && this.newsToday >= 3) return;
    this.newsToday++;
    const s = this.s;
    const item: NewsItem = {
      id: s.nextId++, tick: s.tick, day: Math.floor(s.tick / 8), title: n.title, body: n.body, importance: n.importance, tone: n.tone,
      sectors: n.sectors ?? [...new Set((n.inds ?? []).map((i) => INDUSTRY_MAP[i].sector))], companies: n.companies ?? [], kind: 'world',
      cat: n.cat, countries: n.countries, inds: n.inds, data: n.data, impact: n.impact, eff: n.eff, isos: n.isos, ...(n.geo ? { geo: n.geo } : {}),
    };
    s.news.unshift(item);
    trimNews(s);
  }

  private hist(h: Omit<HistoryEntry, 'd'>, day: number) {
    this.w.history.push({ d: day, ...h });
    if (this.w.history.length > 1500) this.w.history.splice(0, this.w.history.length - 1500);
  }

  private isMajor(id: CountryId) { return ['armelia', 'huaron', 'eisen', 'albion', 'lumiere', 'indra', HOME].includes(id) || nominalGdp(this.country(id)) > 400; }

  private onEventStart(e: WxEvent, day: number) {
    this.news({ cat: e.cat ?? 'world', title: e.title ?? e.name, body: `${e.body ?? ''}（発生原因：${e.cause}）`, importance: e.importance, tone: e.dir > 0 ? 'pos' : 'neg', countries: e.countries.slice(0, 6), inds: e.inds, companies: e.companies, impact: e.short ? { short: e.short, long: e.long ?? '' } : undefined });
    if (e.importance >= 2) this.hist({ kind: e.cat === 'tech' ? 'tech' : e.cat === 'crisis' ? 'crisis' : e.cat === 'realestate' && e.def === 'housing_bubble' ? 'bubble' : 'event', text: e.title ?? e.name, country: e.country ?? undefined, ind: e.inds[0], tone: e.dir > 0 ? 'pos' : 'neg' }, day);
    if (e.importance === 3) this.h.notify(`【${MEDIA_SHORT}】${e.title ?? e.name}`, e.dir > 0 ? 'gold' : 'neg');
  }
  private onEventEnd(e: WxEvent, day: number) {
    if (e.importance < 2) return;
    this.news({ cat: e.cat ?? 'world', title: `${e.name}の影響が一巡`, body: `${e.country ? COUNTRY_MAP[e.country].short + 'で起きた' : ''}${e.name}の影響は和らいでいます（${e.endCond}）。発生から${day - e.day}日。`, importance: 1, tone: 'neu', countries: e.countries.slice(0, 4), inds: e.inds });
  }

  private onPhase(c: CountryState, prev: Phase, day: number) {
    if (c.id === HOME) { this.hist({ kind: 'cycle', text: `日本の景気が「${PHASE_NAME[c.phase]}」へ`, country: HOME, tone: PHASE_TONE[c.phase] }, day); return; }
    const major = this.isMajor(c.id);
    const imp: 1 | 2 | 3 = c.phase === 'crisis' ? 3 : major ? 2 : 1;
    const d = COUNTRY_MAP[c.id];
    const body = `${d.short}の景気は「${PHASE_NAME[prev]}」から「${PHASE_NAME[c.phase]}」に移りました。成長率${c.growth.toFixed(1)}%、インフレ率${c.infl.toFixed(1)}%、失業率${c.unemp.toFixed(1)}%、政策金利${c.rate.toFixed(2)}%。`;
    this.news({ cat: c.phase === 'crisis' ? 'crisis' : 'world', title: `${d.short}の景気判断が「${PHASE_NAME[c.phase]}」に`, body, importance: imp, tone: PHASE_TONE[c.phase], countries: [c.id] });
    if (major || c.phase === 'crisis' || c.phase === 'bubble') this.hist({ kind: c.phase === 'crisis' ? 'crisis' : c.phase === 'bubble' ? 'bubble' : 'cycle', text: `${d.short}が「${PHASE_NAME[c.phase]}」入り`, country: c.id, tone: PHASE_TONE[c.phase] }, day);
  }

  private onCb(c: CountryState, cb: CbResult, day: number) {
    const d = COUNTRY_MAP[c.id];
    const major = this.isMajor(c.id);
    // 市場の反応：予想との差が株価と為替を動かす（翌日以降の受け皿ではなく即時の値動き）
    // 市場はすでに織り込んだ分（確率で加重した期待値）には反応せず、差だけに反応する
    const sur = cb.surprise;
    const unexp = cb.emergency ? cb.move : cb.move - cb.expected;
    c.stkVal *= Math.exp(clamp(-unexp * 0.035, -0.06, 0.06));
    c.fx *= Math.exp(clamp(unexp * 0.02, -0.04, 0.04));
    if (c.id === RESERVE) {
      // 基軸通貨国の決定は国内の金利・金・成長株にも波及する
      this.h.bumpYield(unexp * 0.45);
      this.h.bumpGold(-unexp * 0.05);
      for (const co of this.h.companies()) if ((!co.cty || co.cty === HOME) && co.status !== 'delisted') co.pendingShock += (-unexp * 0.07) * co.beta * 0.5 + (['ai', 'startup', 'biotech', 'space'].includes(co.sector) ? -unexp * 0.05 : 0);
    }
    if (!major && cb.move === 0 && !cb.qe && !cb.emergency) return;
    const what = cb.emergency ? `緊急利下げ（${Math.abs(cb.move).toFixed(2)}%）と資金供給` : cb.move > 0 ? `${cb.move.toFixed(2)}%の利上げ` : cb.move < 0 ? `${Math.abs(cb.move).toFixed(2)}%の利下げ` : '政策金利の据え置き';
    const qe = cb.qe === 'qe' ? '・量的緩和を拡大' : cb.qe === 'qt' ? '・量的引き締めを継続' : '';
    const fcText = cb.consensus === 0 ? '据え置き' : cb.consensus > 0 ? `${cb.consensus.toFixed(2)}%の利上げ` : `${Math.abs(cb.consensus).toFixed(2)}%の利下げ`;
    this.news({
      cat: 'policy', title: `${d.cb.short}が${what}${qe}（政策金利${c.rate.toFixed(2)}%）${sur !== 0 && !cb.emergency ? '・市場予想と異なる決定' : ''}`,
      body: `${d.cb.name}は会合で${what}を決めました。市場予想は${fcText}でした（織り込み：${cb.expected >= 0 ? '+' : ''}${cb.expected.toFixed(2)}%）。インフレ率${c.infl.toFixed(1)}%、成長率${c.growth.toFixed(1)}%、失業率${c.unemp.toFixed(1)}%。今後の方針：${GUIDE_TEXT[c.mx?.guide ?? 'hold']}。`,
      importance: cb.emergency || Math.abs(sur) >= 0.25 ? 3 : major ? 2 : 1, tone: sur < 0 || cb.move < 0 ? 'pos' : sur > 0 || cb.move > 0 ? 'neg' : 'neu', countries: [c.id],
      data: { label: '政策金利の変更幅', fc: cb.consensus, act: cb.move, unit: '%' },
      impact: { short: sur > 0 ? '予想より引き締め的で、株安・通貨高に傾きやすい' : sur < 0 ? '予想より緩和的で、株高・通貨安に傾きやすい' : '予想どおりで反応は限定的になりやすい', long: '金利の変更は数か月かけて景気・物価・住宅市場に効いてくる' },
      eff: { mkt: clamp(-unexp * 0.035, -0.06, 0.06), scope: c.id, home: c.id === RESERVE ? -unexp * 0.035 : undefined },
    });
    if (cb.move !== 0 && major) this.hist({ kind: 'rate', text: `${d.cb.short}が${what}（${c.rate.toFixed(2)}%）`, country: c.id, tone: cb.move < 0 ? 'pos' : 'neg' }, day);
  }

  private onPolicy(c: CountryState, p: CountryState['policies'][number], day: number) {
    const d = COUNTRY_MAP[c.id];
    const tgt = p.target ? `（対象：${COUNTRY_MAP[p.target].short}）` : p.ind ? `（${INDUSTRY_MAP[p.ind].name}）` : '';
    const size = p.kind === 'tariff' ? `${p.size}%` : p.kind === 'exportban' ? '' : `GDP比${p.size.toFixed(1)}%`;
    const pos = !['taxhike', 'austerity', 'tariff', 'exportban'].includes(p.kind);
    this.news({ cat: 'govt', title: `${d.short}政府が${POLICY_NAME[p.kind]}を決定${tgt}`, body: `${d.short}政府は${POLICY_NAME[p.kind]}${size ? `（規模${size}）` : ''}を決めました。期間は約${Math.round((p.end - p.start) / MONTH)}か月。政府債務はGDP比${c.debt.toFixed(0)}%、財政収支は${c.deficit.toFixed(1)}%。`, importance: this.isMajor(c.id) ? 2 : 1, tone: pos ? 'pos' : 'neg', countries: p.target ? [c.id, p.target] : [c.id], inds: p.ind ? [p.ind] : undefined });
    if (this.isMajor(c.id)) this.hist({ kind: 'policy', text: `${d.short}が${POLICY_NAME[p.kind]}${tgt}`, country: c.id, tone: pos ? 'pos' : 'neg' }, day);
  }

  /**
   * 経済指標の発表。内部の正確な値とは別に「公表値」を持つ（w.pub）。
   * 市場予想は発表の数日前に、前回の公表値と、その時点で見えている材料だけから作る（確定値の先読みはしない）。
   * GDPは速報値 → 改定値（20日後）→ 確定値（40日後）と修正される。
   */
  private releases(day: number) {
    const w = this.w;
    w.pub ??= {};
    const majors: CountryId[] = ['armelia', 'huaron', 'eisen', 'albion', 'lumiere', 'indra'];
    const m = day % MONTH, q = day % QUARTER;
    const r = this.rng;
    for (const c of w.countries) {
      const id = c.id, mx = c.mx!;
      const P = (w.pub[id] ??= { stats: {}, log: [], next: {} });
      const major = majors.includes(id);
      for (const sc of PUB_SCHEDULE) {
        if (m === sc.m - 3) {
          const prev = P.stats[sc.k]?.v ?? pubTrue(c, sc.k);
          P.next[sc.k] = { d: day + 3, fc: round1(prev + (pubTrue(c, sc.k) - prev) * 0.6 + gauss(r) * sc.noise) };
        }
        if (m === sc.m) {
          const act = round1(pubTrue(c, sc.k));
          const fc = P.next[sc.k]?.fc ?? null;
          this.publish(P, sc.k, { v: act, d: day, fc, prev: P.stats[sc.k]?.v ?? null });
          delete P.next[sc.k];
          if (fc !== null) this.onRelease(c, sc.k, act, fc, major, day);
        }
      }
      // GDP：予想（4日前）→ 速報値 → 改定値 → 確定値
      if (q === 30) { const prev = P.stats.gdp?.v ?? c.growth; P.next.gdp = { d: day + 4, fc: round1(prev + (c.growth - prev) * 0.6 + gauss(r) * 0.35) }; }
      if (q === 34) {
        P.gdpTrue = c.growth;
        const act = round1(c.growth + gauss(r) * 0.4);
        const fc = P.next.gdp?.fc ?? null;
        this.publish(P, 'gdp', { v: act, d: day, fc, prev: P.stats.gdp?.v ?? null, stage: 'prelim', prelim: act });
        delete P.next.gdp;
        if (fc !== null) this.onRelease(c, 'gdp', act, fc, major, day);
      }
      if ((q === 54 || q === 14) && P.stats.gdp && P.gdpTrue !== undefined) {
        const g0 = P.stats.gdp;
        const final = q === 14;
        if (final && g0.stage !== 'revised') continue;
        if (!final && g0.stage !== 'prelim') continue;
        const v = round1(final ? P.gdpTrue : P.gdpTrue + gauss(r) * 0.15);
        this.publish(P, 'gdp', { v, d: day, fc: null, prev: g0.prev, stage: final ? 'final' : 'revised', prelim: g0.prelim });
        const diff = v - (g0.prelim ?? v);
        // 改定による株価の反応は小さい（すでに多くの情報が出ているため）
        if (major && Math.abs(diff) >= 0.3) {
          c.stkVal *= Math.exp(clamp(diff * 0.004, -0.008, 0.008));
          const d = COUNTRY_MAP[id];
          this.news({ cat: 'world', title: `${d.short}のGDP成長率を${final ? '確定値' : '改定値'}で${diff > 0 ? '上方' : '下方'}修正：${v.toFixed(1)}%（速報値${(g0.prelim ?? v).toFixed(1)}%）`, body: `${d.short}の実質GDP成長率は、${final ? '確定値' : '改定値'}で年率${v.toFixed(1)}%に修正されました。速報の時点では集まっていなかったデータが反映されました。`, importance: 1, tone: diff > 0 ? 'pos' : 'neg', countries: [id], data: { label: `実質GDP成長率（${final ? '確定値' : '改定値'}）`, fc: g0.prelim ?? v, act: v, unit: '%' } });
        }
      }
      void mx;
    }
    if (m === 2) this.updateAnalysts(day);
  }

  private publish(P: NonNullable<WxState['pub']>[CountryId] & {}, k: PubKey, st: PubStat) {
    P.stats[k] = st;
    P.log.unshift({ k, d: st.d, v: st.v, fc: st.fc, stage: st.stage });
    if (P.log.length > 40) P.log.length = 40;
  }

  /** 発表への市場の反応（予想との差に反応する。主要国のみニュース） */
  private onRelease(c: CountryState, k: PubKey, act: number, fc: number, major: boolean, day: number) {
    const sur = act - fc;
    const d = COUNTRY_MAP[c.id];
    const id = c.id;
    void day;
    if (k === 'cpi') {
      // 物価の上振れは利上げ観測 → 株安・通貨高
      c.stkVal *= Math.exp(clamp(-sur * (major ? 0.015 : 0.008), -0.03, 0.03)); c.fx *= Math.exp(clamp(sur * 0.004, -0.01, 0.01));
      if (major) this.news({ cat: 'world', title: `${d.short}の消費者物価：前年比${act.toFixed(1)}%（予想${fc.toFixed(1)}%）${Math.abs(sur) < 0.15 ? '' : sur > 0 ? '・予想を上回る' : '・予想を下回る'}`, body: `${Math.abs(sur) < 0.15 ? 'ほぼ予想どおりでした。' : sur > 0 ? '物価の上振れで利上げ観測が強まっています。' : '物価の下振れで利下げ観測が出ています。'}コア指数（エネルギー・食料を除く）は${(c.mx?.core ?? act).toFixed(1)}%。`, importance: Math.abs(sur) >= 0.3 ? 2 : 1, tone: sur > 0.15 ? 'neg' : sur < -0.15 ? 'pos' : 'neu', countries: [id], data: { label: '消費者物価（前年比）', fc, act, unit: '%' }, impact: { short: sur > 0 ? '債券安・通貨高・株安に傾きやすい' : '債券高・通貨安・株高に傾きやすい', long: '中央銀行の次回会合の判断材料になる' } });
    } else if (k === 'gdp') {
      // 成長率が前回より改善していても、予想を下回れば株価は下がりうる
      c.stkVal *= Math.exp(clamp(sur * (major ? 0.01 : 0.005), -0.02, 0.02));
      if (major) this.news({ cat: 'world', title: `${d.short}のGDP成長率（速報値）：${act.toFixed(1)}%（予想${fc.toFixed(1)}%）`, body: `${d.short}の実質GDP成長率は年率${act.toFixed(1)}%でした。${sur > 0.2 ? '予想を上回り、景気の強さが確認されました。' : sur < -0.2 ? '予想を下回り、景気減速が意識されています。' : 'ほぼ予想どおりでした。'}速報値は今後、改定値・確定値で修正されることがあります。`, importance: Math.abs(sur) >= 0.5 ? 2 : 1, tone: sur > 0.2 ? 'pos' : sur < -0.2 ? 'neg' : 'neu', countries: [id], data: { label: '実質GDP成長率（速報値）', fc, act, unit: '%' } });
    } else if (k === 'unemp') {
      c.stkVal *= Math.exp(clamp(-sur * (major ? 0.006 : 0.003), -0.01, 0.01));
      if (major && Math.abs(sur) >= 0.3) this.news({ cat: 'world', title: `${d.short}の雇用統計：失業率${act.toFixed(1)}%（予想${fc.toFixed(1)}%）`, body: sur > 0 ? '雇用の悪化が予想以上で、景気の先行きへの警戒が強まっています。' : '雇用は予想以上に堅調です。', importance: 1, tone: sur > 0 ? 'neg' : 'pos', countries: [id], data: { label: '失業率', fc, act, unit: '%' } });
    } else if (k === 'pmi') {
      c.stkVal *= Math.exp(clamp(sur * (major ? 0.002 : 0.001), -0.008, 0.008));
      if (major && Math.abs(sur) >= 1.5) this.news({ cat: 'world', title: `${d.short}の製造業景況指数：${act.toFixed(1)}（予想${fc.toFixed(1)}）`, body: act >= 50 ? '景況感の境目の50を上回り、製造業は拡大しています。' : '景況感の境目の50を下回り、製造業は縮小しています。', importance: 1, tone: sur > 0 ? 'pos' : 'neg', countries: [id], data: { label: '製造業景況指数', fc, act, unit: '' } });
    }
  }

  /** 経済アナリストの見通し（毎月）。公表された値と市場の価格だけを使い、内部の正確な値は使わない */
  private updateAnalysts(day: number) {
    const w = this.w;
    w.analysts ??= ANALYSTS.map((a) => ({ id: a.id, made: day, fc: {}, past: [], err: { g: 0, i: 0, n: 0 } }));
    const crude = this.comms.crude;
    const oilTrend = crude.hist.length > 6 ? Math.log(crude.price / crude.hist[crude.hist.length - 6].p) * 100 : 0;
    for (const a of w.analysts) {
      // 1年前の予想の答え合わせ（公表された成長率・物価と比べる）
      const due = a.past.filter((p) => day - p.d >= YEAR);
      for (const p of due) {
        const st = w.pub?.[p.id]?.stats;
        if (!st?.gdp || !st.cpi) continue;
        a.err.g += Math.abs(st.gdp.v - p.g); a.err.i += Math.abs(st.cpi.v - p.i); a.err.n++;
      }
      a.past = a.past.filter((p) => day - p.d < YEAR);
      for (const id of ANALYST_COUNTRIES) {
        const c = this.country(id), P = w.pub?.[id];
        if (!P?.stats.gdp || !P.stats.cpi) continue;
        const fc = analystForecast(a.id, c, P, COUNTRY_MAP[id].target, oilTrend);
        a.fc[id] = fc;
        if (day % QUARTER === 2) a.past.push({ d: day, id, g: fc.g, i: fc.i });
      }
      a.fc.oil = Math.round((a.id === 'hawk' ? 6 : a.id === 'bear' ? -6 : a.id === 'bull' ? 3 : 0) + oilTrend * (a.id === 'long' ? 0.2 : 0.5));
      a.made = day;
    }
  }

  private monthlyNews(day: number) {
    // 資源価格の急変
    for (const c of this.w.comms) {
      const h = c.hist;
      if (h.length < 4) continue;
      const ch = c.price / h[h.length - 4].p - 1;
      if (Math.abs(ch) > 0.15) {
        const d = COMMODITY_MAP[c.id];
        const up = ch > 0;
        const inds = INDUSTRY_DEFS.filter((x) => (x.cost?.[c.id] ?? 0) > 0.02 || (x.sells?.[c.id] ?? 0) > 0.1).map((x) => x.id);
        this.news({ cat: 'commodity', title: `${d.name}価格が1か月で${(ch * 100).toFixed(0)}%${up ? '上昇' : '下落'}`, body: `${d.name}の国際価格は${c.price.toFixed(c.price < 10 ? 2 : 0)}アルム／${d.unit}。在庫は需要の${c.inv.toFixed(0)}日分です。${up ? '関連産業のコスト増が懸念されます。' : '生産者の採算悪化が懸念されます。'}`, importance: Math.abs(ch) > 0.25 ? 2 : 1, tone: 'neu', inds });
        if (Math.abs(ch) > 0.25) this.hist({ kind: 'commodity', text: `${d.name}が1か月で${(ch * 100).toFixed(0)}%${up ? '急騰' : '急落'}`, tone: 'neu' }, day);
      }
    }
    // 産業サイクルの変化
    for (const s of this.w.inds) {
      if (s.stageDays !== 0) continue;
      const d = INDUSTRY_MAP[s.id];
      this.news({ cat: 'tech', title: `${d.name}業界が「${STAGE_NAME[s.stage]}」に`, body: `${d.name}の需要成長率は年${s.g.toFixed(1)}%、設備の稼働率は${(s.dem / s.cap * 100).toFixed(0)}%、平均利益率は${(s.margin * 100).toFixed(1)}%です。`, importance: s.stage === 'glut' || s.stage === 'surge' ? 2 : 1, tone: s.stage === 'glut' || s.stage === 'decline' ? 'neg' : s.stage === 'surge' || s.stage === 'regrowth' ? 'pos' : 'neu', inds: [s.id] });
      if (s.stage === 'surge' || s.stage === 'glut' || s.stage === 'decline') this.hist({ kind: 'tech', text: `${d.name}業界が「${STAGE_NAME[s.stage]}」に入る`, ind: s.id, tone: s.stage === 'surge' ? 'pos' : 'neg' }, day);
    }
    // 大きな為替変動（1か月）
    for (const c of this.w.countries) {
      if (c.id === HOME || !this.isMajor(c.id)) continue;
      const h = c.hist; const past = h.length ? h[h.length - 1].fx : COUNTRY_MAP[c.id].fx0;
      const ch = c.fx / past - 1;
      if (Math.abs(ch) > 0.06) {
        const d = COUNTRY_MAP[c.id];
        this.news({ cat: 'fx', title: `${d.ccy.name}が${ch > 0 ? '上昇' : '下落'}、1${d.ccy.name}＝${c.fx >= 10 ? c.fx.toFixed(2) : c.fx.toFixed(4)}円`, body: `${d.short}の通貨は前四半期末から${(ch * 100).toFixed(1)}%${ch > 0 ? '上昇（円安）' : '下落（円高）'}しました。政策金利${c.rate.toFixed(2)}%、インフレ率${c.infl.toFixed(1)}%、貿易収支${c.tb.toFixed(0)}兆円。`, importance: 1, tone: 'neu', countries: [c.id] });
      }
    }
  }

  private records(day: number) {
    const w = this.w;
    for (const c of w.countries) {
      if (c.id === HOME || !this.isMajor(c.id)) continue;
      const key = `ath:${c.id}`;
      const last = w.cooldown[key] ?? -999;
      if (c.stk >= c.stkHigh * 0.999 && day - last > 120) {
        w.cooldown[key] = day;
        this.news({ cat: 'stocks', title: `${INDEX_NAME[c.id]}が史上最高値を更新（${Math.round(c.stk).toLocaleString()}）`, body: `${COUNTRY_MAP[c.id].short}の株式市場は景気「${PHASE_NAME[c.phase]}」のなかで上昇を続けています。市場の評価水準は平常の${(c.stkVal * 100).toFixed(0)}%。`, importance: 1, tone: 'pos', countries: [c.id] });
        this.hist({ kind: 'record', text: `${INDEX_NAME[c.id]}が史上最高値`, country: c.id, tone: 'pos' }, day);
      }
    }
  }

  // ===================== 企業の自律的な活動（四半期） =====================
  private companyActions(day: number) {
    const r = this.rng;
    for (const c of this.h.companies()) {
      if (c.status !== 'listed' || !c.ind) continue;
      const s = this.industry(c.ind);
      const util = s.dem / s.cap;
      const cap = c.price * c.shares;
      c.cash ??= c.revenue * (0.08 + c.health * 0.04);
      c.debt ??= c.revenue * (0.5 - c.health * 0.08);
      c.equity ??= c.revenue * (0.3 + c.health * 0.1);
      const ni = c.revenue * c.margin * 0.7 / 4;
      c.cash += ni * 0.6; c.equity += ni;
      const acts: string[] = [];
      const roll = r.next();
      if (c.margin < -0.05 && (s.stage === 'glut' || s.stage === 'decline') && roll < 0.35) {
        c.margin += 0.03; c.growth -= 0.01; acts.push('人員削減と不採算事業の整理を発表');
        c.pendingShock += 0.02;
      } else if (util > 0.95 && c.margin > 0.12 && roll < 0.3) {
        c.growth += 0.01; c.cash -= c.revenue * 0.05; acts.push(`新工場の建設を決定（${INDUSTRY_MAP[c.ind].name}の需要増に対応）`);
      } else if (s.g > 8 && c.margin > 0 && roll < 0.25) {
        c.growth += 0.006; acts.push('新製品を発表、研究開発費を増額');
      } else if (c.cash > c.revenue * 0.3 && c.margin > 0.12 && roll < 0.2) {
        const amt = Math.min(c.cash * 0.3, cap * 0.02);
        c.cash -= amt; c.shares = Math.max(1000, Math.round(c.shares * (1 - amt / cap)));
        c.pendingShock += EVENT_REACTION.buyback[0] + hashGauss(c.id, day) * EVENT_REACTION.buyback[1]; acts.push(`自社株買いを発表（発行済株式の${(amt / cap * 100).toFixed(1)}%）`);
      } else if (c.health <= 2 && c.cash < c.revenue * 0.05 && roll < 0.3) {
        const k = 0.06 + r.next() * 0.06;
        c.shares = Math.round(c.shares * (1 + k)); c.cash += cap * k * 0.9; c.pendingShock -= 0.05; acts.push(`公募増資を実施（株式の希薄化${(k * 100).toFixed(0)}%）`);
      } else if (c.margin > 0.1 && roll < 0.08) {
        c.growth += 0.004; acts.push('海外進出を発表');
      } else if (c.health <= 2 && c.margin > 0 && roll < 0.15) {
        c.health = Math.min(5, c.health + 1); acts.push('経営再建計画が進み、財務が改善');
      }
      // 高すぎる株価は分割（円換算で6万円超・現地価格で高額）
      if (c.price > 80_000 && r.next() < 0.5) { const n = c.price > 400_000 ? 10 : c.price > 200_000 ? 5 : 2; this.h.split(c, n); acts.push(`1株を${n}株に分割`); }
      if (acts.length) {
        c.acts = [...(c.acts ?? []), ...acts.map((t) => ({ d: day, t }))].slice(-8);
        const big = cap > 3e12;
        this.news({ cat: 'earnings', title: `${c.name}（${c.ticker}）：${acts[0]}`, body: `${c.name}は${acts.join('・')}。売上高${(c.revenue / 1e8).toFixed(0)}億円、営業利益率${(c.margin * 100).toFixed(1)}%。`, importance: big ? 2 : 1, tone: acts[0].includes('削減') || acts[0].includes('増資') ? 'neg' : 'pos', companies: [c.id], countries: [(c.cty ?? HOME) as CountryId], inds: [c.ind], sectors: [c.sector] });
      }
    }
    // 海外の上場企業数が減りすぎたら新規上場
    for (const d of COUNTRY_DEFS) {
      if (d.id === HOME) continue;
      const n = this.h.companies().filter((c) => c.cty === d.id && c.status !== 'delisted').length;
      const init = this.initCount[d.id] ?? (this.initCount[d.id] = n);
      if (n < init && this.rng.next() < 0.4) {
        const top = (Object.entries(d.ind) as [IndustryId, number][]).sort((a, b) => b[1] - a[1]);
        const ind = top.length ? top[Math.floor(this.rng.next() * Math.min(4, top.length))][0] : 'retail';
        const co = this.h.listForeign(d.id, ind);
        if (co) {
          this.news({ cat: 'stocks', title: `${co.name}（${co.ticker}）が${d.short}市場に新規上場`, body: `${INDUSTRY_MAP[ind].name}の企業が上場しました。初値は${(co.price / this.fx(d.id)).toFixed(co.price / this.fx(d.id) < 100 ? 2 : 0)}${d.ccy.name}。`, importance: 1, tone: 'pos', companies: [co.id], countries: [d.id], inds: [ind] });
          this.hist({ kind: 'ipo', text: `${co.name}が${d.short}市場に上場`, country: d.id, company: co.id, tone: 'pos' }, day);
        }
      }
    }
  }
  private initCount: Partial<Record<CountryId, number>> = {};

  /** 企業の倒産・買収など本体側の出来事を経済史に残す */
  record(kind: HistoryEntry['kind'], text: string, tone: HistoryEntry['tone'], extra?: Partial<HistoryEntry>) {
    if (!this.ready) return;
    this.hist({ kind, text, tone, ...extra }, this.w.last);
  }

  /** 台帳の入出金を年次レポート用に集計 */
  onLedger(cat: string, amount: number) {
    const y = this.s.wx?.yearStart;
    if (!y) return;
    (y as any).flows ??= {};
    (y as any).flows[cat] = ((y as any).flows[cat] ?? 0) + amount;
  }

  // ===================== 年次レポート =====================
  private snapshotYear(day: number): NonNullable<WxState['yearStart']> {
    const w = this.w;
    return {
      day, net: this.h.netWorth(), homeCpi: this.country(HOME).cpi, stocks: this.h.stockValue(), biz: 0, estate: this.h.estateEquity(),
      stkW: w.world.stk, hpiW: worldAvg(w, (c) => c.hpi), idxHome: this.h.homeIndex(),
      caps: Object.fromEntries(this.h.companies().filter((c) => c.status !== 'delisted').map((c) => [c.id, c.price * c.shares])),
      inds: Object.fromEntries(w.inds.map((s) => [s.id, s.size])), y: Object.fromEntries(w.countries.map((c) => [c.id, c.y])),
    };
  }

  private annualReport(day: number) {
    const w = this.w;
    const y0 = w.yearStart ?? this.snapshotYear(day - YEAR);
    const flows: Record<string, number> = (y0 as any).flows ?? {};
    const year = Math.round((day - w.start) / YEAR);
    const growth = w.countries.map((c) => ({ id: c.id, g: (c.y / (y0.y[c.id] ?? c.y) - 1) * 100 })).sort((a, b) => b.g - a.g);
    const ind = w.inds.map((s) => ({ id: s.id, g: (s.size / (y0.inds[s.id] ?? s.size) - 1) * 100 })).sort((a, b) => b.g - a.g);
    const caps = this.h.companies().filter((c) => c.status !== 'delisted').map((c) => ({ id: c.id, name: c.name, cap: Math.round(c.price * c.shares) })).sort((a, b) => b.cap - a.cap).slice(0, 10);
    const net = this.h.netWorth();
    const homeCpi = this.country(HOME).cpi;
    const homeInfl = (homeCpi / y0.homeCpi - 1) * 100;
    const ret = y0.net ? (net / y0.net - 1) * 100 : 0;
    const stockRet = this.h.stockValue() - y0.stocks + (flows.stock ?? 0) + (flows.dividend ?? 0);
    const estateProfit = this.h.estateEquity() - y0.estate + (flows.estate ?? 0) + (flows.estateOp ?? 0) + (flows.rent ?? 0) + (flows.loan ?? 0) + (flows.interest ?? 0);
    const rep: AnnualReport = {
      year, day,
      worldGrowth: round2(worldAvg(w, (c) => c.growth)), worldInfl: round2(worldAvg(w, (c) => c.infl)),
      worldStock: round2((w.world.stk / y0.stkW - 1) * 100), worldHousing: round2((worldAvg(w, (c) => c.hpi) / y0.hpiW - 1) * 100),
      best: growth.slice(0, 3).map((x) => ({ id: x.id, g: round2(x.g) })), worst: growth.slice(-3).reverse().map((x) => ({ id: x.id, g: round2(x.g) })),
      indUp: ind.slice(0, 3).map((x) => ({ id: x.id, g: round2(x.g) })), indDown: ind.slice(-3).reverse().map((x) => ({ id: x.id, g: round2(x.g) })),
      topCaps: caps,
      events: w.eventLog.filter((e) => e.day > y0.day && e.day <= day).map((e) => `${e.name}${e.country ? `（${COUNTRY_MAP[e.country].short}）` : ''}`).slice(0, 12),
      player: { start: Math.round(y0.net), end: Math.round(net), ret: round2(ret), real: round2(((1 + ret / 100) / (1 + homeInfl / 100) - 1) * 100), homeInfl: round2(homeInfl), stockRet: Math.round(stockRet), bizProfit: Math.round(flows.conv ?? 0), estateProfit: Math.round(estateProfit), benchmark: round2((this.h.homeIndex() / y0.idxHome - 1) * 100) },
      summary: '',
    };
    const best = COUNTRY_MAP[rep.best[0].id].short, worst = COUNTRY_MAP[rep.worst[0].id].short;
    rep.summary = `${year}年目の世界経済は成長率${rep.worldGrowth.toFixed(1)}%、インフレ率${rep.worldInfl.toFixed(1)}%でした。最も成長したのは${best}（${rep.best[0].g.toFixed(1)}%）、最も落ち込んだのは${worst}（${rep.worst[0].g.toFixed(1)}%）。世界の株価は${rep.worldStock >= 0 ? '+' : ''}${rep.worldStock.toFixed(1)}%、${INDUSTRY_MAP[rep.indUp[0].id].name}が最も伸びました。`;
    w.reports.push(rep);
    if (w.reports.length > 120) w.reports.splice(0, w.reports.length - 120);
    w.yearStart = this.snapshotYear(day);
    this.news({ cat: 'world', title: `【年次経済レポート】${year}年目の世界経済`, body: rep.summary, importance: 2, tone: rep.worldGrowth > 2 ? 'pos' : rep.worldGrowth < 1 ? 'neg' : 'neu' });
    this.h.notify(`${year}年目の年次経済レポートが届きました`, 'gold');
  }

  // ===================== 画面用 =====================
  /** 今後の予定（中央銀行・指標・政策の期限） */
  calendar(fromDay: number, days: number): CalendarItem[] {
    const out: CalendarItem[] = [];
    const to = fromDay + days;
    for (const c of this.w.countries) {
      if (c.id === HOME) continue;
      const d = COUNTRY_MAP[c.id];
      if (c.nextMeeting >= fromDay && c.nextMeeting <= to) {
        const fc = c.consensus;
        out.push({ d: c.nextMeeting, kind: 'cb', country: c.id, title: `${d.cb.short}（${d.short}）金融政策会合`, forecast: fc === null ? `現在${c.rate.toFixed(2)}%・予想は会合の5日前に出ます` : `予想：${fc === 0 ? '据え置き' : fc > 0 ? `${fc.toFixed(2)}%利上げ` : `${Math.abs(fc).toFixed(2)}%利下げ`}`, importance: this.isMajor(c.id) ? 2 : 1 });
      }
      for (const p of c.policies) if (p.end >= fromDay && p.end <= to && this.isMajor(c.id)) out.push({ d: p.end, kind: 'budget', country: c.id, title: `${d.short}：${POLICY_NAME[p.kind]}の期限`, importance: 1 });
    }
    for (let dd = fromDay; dd <= to; dd++) {
      if (dd % MONTH === 11) out.push({ d: dd, kind: 'cpi', title: '主要国の消費者物価指数の発表', forecast: (dd - fromDay) <= 3 ? '予想は各国のページに表示' : undefined, importance: 1 });
      if (dd % QUARTER === 34) out.push({ d: dd, kind: 'gdp', title: '主要国のGDP速報の発表', importance: 2 });
    }
    return out.sort((a, b) => a.d - b.d);
  }

  /** 世界の主な指標 */
  worldStats() {
    const w = this.w;
    let gdp = 0; for (const c of w.countries) gdp += nominalGdp(c);
    return {
      gdp, growth: worldAvg(w, (c) => c.growth), infl: worldAvg(w, (c) => c.infl), rate: worldAvg(w, (c) => c.rate), unemp: worldAvg(w, (c) => c.unemp),
      stk: w.world.stk, senti: worldAvg(w, (c) => c.senti), stress: worldAvg(w, (c) => c.stress), tension: w.tension,
    };
  }

  /** 国家の住宅価格の割高・割安（理論値に対する倍率） */
  hpiRatio(id: CountryId) { const c = this.country(id); return c.hpi / hpiFair(c); }
  nextMove(id: CountryId) { return plannedMove(this.country(id)); }
}

const round2 = (x: number) => Math.round(x * 100) / 100;
function importPushHome(w: WxState) {
  // 円の実効為替（貿易相手の通貨の円建て価格）の前年比（%）：円安で輸入物価が上がる
  const home = w.countries.find((c) => c.id === HOME)!;
  let a = 0, t = 0;
  for (const c of w.countries) {
    if (c.id === HOME || c.hist.length < 4) continue;
    const past = c.hist[c.hist.length - 4].fx;
    const wt = home.partners.find((p) => p.id === c.id)?.v ?? 0.5;
    a += Math.log(c.fx / past) * wt; t += wt;
  }
  return t ? a / t * 100 : 0;
}

export { COUNTRY_DEFS, COUNTRY_MAP, COMMODITY_DEFS, COMMODITY_MAP, INDUSTRY_DEFS, INDUSTRY_MAP, PHASE_NAME, INDEX_NAME, STAGE_NAME, HOME, RESERVE, nominalGdp };
