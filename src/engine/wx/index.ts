// 世界経済エンジン（WorldEconomy）：国家・中央銀行・政府・産業・資源・貿易・為替・NPC・イベント・ニュース・経済史を
// 共通のゲームクロックで動かす。画面描画とは独立。国内（瑞穂国）のマクロは既存の国内経済モデルと同期させ、
// 同じ出来事を二重に計算しないよう、世界→国内への影響はここで一度だけ受け渡す。
import { SeededRng, gauss, type Rng } from '../rng';
import type { Company, GameState, NewsItem, SectorId } from '../types';
import { COUNTRY_DEFS, COUNTRY_MAP, HOME, RESERVE } from './countries';
import { COMMODITY_DEFS, COMMODITY_MAP, INDUSTRY_DEFS, INDUSTRY_MAP, STAGE_NAME } from './industries';
import {
  INDEX_NAME, MONTH, PHASE_NAME, PHASE_TONE, QUARTER, YEAR, classify, clamp, emptyAcc, findC, fxDrivers, hpiFair, newCountry, nominalGdp,
  recordCountry, setPhase, stepCountryDay, stepCountryMonth, stepCountryYear, stepIndexTick, updatePpp, worldAvg, type MacroInputs,
} from './model';
import { POLICY_NAME, plannedMove, policyIndustryBoost, stepCentralBank, stepGovernment, type CbResult } from './policy';
import { indExcess, newCommodity, newIndustry, stepCommodityDay, stepCommodityTick, stepIndustries, stepIndustriesYear, stepTrade } from './sectors';
import { applyEvents, emptyEvAcc, maybeStartEvent, type EvAcc, type EvHost } from './events';
import type { AnnualReport, CalendarItem, CommodityId, CountryId, CountryState, HistoryEntry, IndustryId, NewsCat, Phase, WxEvent, WxState } from './types';

export const MEDIA = 'メリディアン・エコノミック・タイムズ';
export const MEDIA_SHORT = 'MET';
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
  notify(text: string, tone: 'pos' | 'neg' | 'neu' | 'gold'): void;
  /** 株式分割（持ち株・注文・チャートもあわせて調整） */
  split(c: Company, n: number): void;
  /** 海外企業の新規上場 */
  listForeign(cty: CountryId, ind: IndustryId): Company | null;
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
  private newsToday = 0;
  /** 直近ティックの国別の為替変化（対数）と業界の株価要因（ティックあたり） */
  readonly fxRet: Partial<Record<CountryId, number>> = {};
  readonly indTick: Partial<Record<IndustryId, number>> = {};
  private comms!: Record<CommodityId, WxState['comms'][number]>;
  private cache = { inp: null as MacroInputs | null };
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
    // 資源
    const ci = { worldGap: inp.worldGap, worldGrowth: inp.worldGrowth, worldInfl: inp.worldInfl, indExcess: indExcess(w), supplyShock: this.acc.comSupply, demandShock: this.acc.comDemand, tradeLoss: this.tradeLoss };
    for (const c of w.comms) stepCommodityTick(c, ci, r, TPD);
    // 金（既存の金市場が正）：アルム建て・オンスに換算して表示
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
    return { demand, margin };
  }

  // ===================== 日次 =====================
  day(day: number) {
    const w = this.w, r = this.rng;
    if (day <= w.last) return;
    w.last = day;
    this.newsToday = 0;
    const base = emptyAcc();
    this.acc = emptyEvAcc(base);
    // イベント（効果は受け皿へ）
    const evHost = this.evHost();
    const { ended, spawned } = applyEvents(w, day, this.acc, r, evHost);
    const started = maybeStartEvent(w, day, r, evHost);
    for (const e of [...spawned, ...(started ? [started] : [])]) this.onEventStart(e, day);
    for (const e of ended) this.onEventEnd(e, day);
    w.tension = clamp(w.tension * 0.997 + this.acc.tension + gauss(r) * 0.006, 0, 1);
    if (this.acc.gold) this.h.bumpGold(this.acc.gold);
    // 国内（瑞穂国）の同期と、世界→国内の影響
    const inp = this.inputs();
    this.cache.inp = inp;
    this.syncHome(day, inp);
    // 海外の国家
    for (const c of w.countries) {
      if (c.id === HOME) continue;
      stepCountryDay(w, c, inp, this.acc, r, day);
      c.senti += (clamp(Math.tanh(Math.log(c.stk / c.stkPrev) * 6) * 0.5 + (c.conf - 50) / 100 - c.stress + inp.worldSenti * 0.3, -1, 1) + (this.acc.senti[c.id] ?? 0) - c.senti) * 0.05;
      c.senti = clamp(c.senti, -1, 1);
      this.updatePhase(c, day);
      const cb = stepCentralBank(w, c, day, r);
      if (cb) this.onCb(c, cb, day);
    }
    updatePpp(w, this.country(HOME));
    // 世界の株価指数
    this.updateWorldIndex();
    // 資源・産業
    for (const c of w.comms) stepCommodityDay(c, inp.worldInfl, day);
    const policy = policyIndustryBoost(w);
    stepIndustries(w, { worldGap: inp.worldGap, worldSlope: worldAvg(w, (c) => c.gapV) * YEAR, worldRate: worldAvg(w, (c) => c.rateEff), worldInfl: inp.worldInfl, worldSenti: inp.worldSenti, policy, shock: this.acc.ind, comms: this.comms }, r, day);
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
    }
    // 株価の記録・最高値
    if (day % MONTH === 0) this.records(day);
    this.sync();
  }

  /** 世界の状態をまとめた入力 */
  inputs(): MacroInputs {
    const w = this.w;
    const yoy = (id: CommodityId) => { const c = this.comms[id]; const h = c.hist; const past = h.length > 24 ? h[h.length - 24].p : c.base; return (c.price / past - 1) * 100; };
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
    };
  }

  /** 国内（瑞穂国）を既存の国内モデルと同期し、世界からの影響を一度だけ国内モデルへ渡す */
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
    // 円の対外的な動き（アルメリア通貨に対する変化）を国内企業へ（輸出企業は円安で有利）
    // ※既存の為替モデルと同じ係数。円安＝アルメリア通貨の円建て価格の上昇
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
    c.deficit = COUNTRY_MAP[HOME].deficit0 + 0.45 * c.gap + clamp((c.debt - COUNTRY_MAP[HOME].debt0) * 0.03, -2, 6);
    c.debt = clamp(c.debt + (-c.deficit - (c.growth + c.infl) * c.debt / 100) / YEAR, 0, 600);
    c.unemp += ((COUNTRY_MAP[HOME].nairu - 0.4 * c.gap) - c.unemp) * 0.01;
    const sch = e.scheduled.find((x) => x.kind === 'rate');
    c.nextMeeting = sch?.day ?? c.nextMeeting;
    c.consensus = sch?.announced ? sch.forecast : null;
    const map: Record<string, Phase> = { expansion: 'expansion', boom: 'boom', bubble: 'bubble', bust: 'recession', slowdown: 'slowdown', recession: 'depression', crisis: 'crisis', recovery: 'recovery' };
    let ph = map[e.state] ?? 'expansion';
    if (ph === 'boom' && e.inflation > 3.5) ph = 'overheat';
    if (ph !== c.phase) { const prev = c.phase; setPhase(c, ph); this.onPhase(c, prev, day); } else c.phaseDays++;
  }

  private updatePhase(c: CountryState, day: number) {
    const next = classify(c);
    if (next === c.phase) return;
    const minDays = next === 'crisis' ? 0 : 30;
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

  /** テスト用：イベントを強制的に起こす（通常プレイの確率とは別） */
  force(id: string, country?: CountryId) {
    const e = maybeStartEvent(this.w, this.w.last, this.rng, this.evHost(), { id, country });
    if (e) this.onEventStart(e, this.w.last);
    this.sync();
    return e;
  }

  // ===================== ニュース =====================
  private news(n: { cat: NewsCat; title: string; body: string; importance: 1 | 2 | 3; tone: 'pos' | 'neg' | 'neu'; countries?: CountryId[]; inds?: IndustryId[]; companies?: string[]; sectors?: SectorId[]; data?: NewsItem['data']; impact?: NewsItem['impact'] }) {
    // 同じ日に大量のニュースが出ないよう、重要度1は1日3件まで
    if (n.importance === 1 && this.newsToday >= 3) return;
    this.newsToday++;
    const s = this.s;
    const item: NewsItem = {
      id: s.nextId++, tick: s.tick, day: Math.floor(s.tick / 8), title: n.title, body: n.body, importance: n.importance, tone: n.tone,
      sectors: n.sectors ?? [...new Set((n.inds ?? []).map((i) => INDUSTRY_MAP[i].sector))], companies: n.companies ?? [], kind: 'world',
      cat: n.cat, countries: n.countries, inds: n.inds, data: n.data, impact: n.impact,
    };
    s.news.unshift(item);
    if (s.news.length > 400) s.news.length = 400;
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
    if (c.id === HOME) { this.hist({ kind: 'cycle', text: `瑞穂国の景気が「${PHASE_NAME[c.phase]}」へ`, country: HOME, tone: PHASE_TONE[c.phase] }, day); return; }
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
    const sur = cb.surprise;
    c.stkVal *= Math.exp(clamp(-sur * 0.035 - cb.move * 0.01, -0.06, 0.06));
    c.fx *= Math.exp(clamp(cb.move * 0.01 + sur * 0.015, -0.04, 0.04));
    if (c.id === RESERVE) {
      // 基軸通貨国の決定は国内の金利・金・成長株にも波及する
      this.h.bumpYield(cb.move * 0.25 + sur * 0.2);
      this.h.bumpGold(-cb.move * 0.03);
      for (const co of this.h.companies()) if ((!co.cty || co.cty === HOME) && co.status !== 'delisted') co.pendingShock += (-sur * 0.06 - cb.move * 0.02) * co.beta * 0.5 + (['ai', 'startup', 'biotech', 'space'].includes(co.sector) ? -sur * 0.05 : 0);
    }
    if (!major && cb.move === 0 && !cb.qe && !cb.emergency) return;
    const what = cb.emergency ? `緊急利下げ（${Math.abs(cb.move).toFixed(2)}%）と資金供給` : cb.move > 0 ? `${cb.move.toFixed(2)}%の利上げ` : cb.move < 0 ? `${Math.abs(cb.move).toFixed(2)}%の利下げ` : '政策金利の据え置き';
    const qe = cb.qe === 'qe' ? '・量的緩和を拡大' : cb.qe === 'qt' ? '・量的引き締めを継続' : '';
    const fcText = cb.consensus === 0 ? '据え置き' : cb.consensus > 0 ? `${cb.consensus.toFixed(2)}%の利上げ` : `${Math.abs(cb.consensus).toFixed(2)}%の利下げ`;
    this.news({
      cat: 'policy', title: `${d.cb.short}が${what}${qe}（政策金利${c.rate.toFixed(2)}%）${sur !== 0 && !cb.emergency ? '・市場予想と異なる決定' : ''}`,
      body: `${d.cb.name}は会合で${what}を決めました。市場予想は${fcText}でした。インフレ率${c.infl.toFixed(1)}%、成長率${c.growth.toFixed(1)}%、失業率${c.unemp.toFixed(1)}%。`,
      importance: cb.emergency || Math.abs(sur) >= 0.25 ? 3 : major ? 2 : 1, tone: sur < 0 || cb.move < 0 ? 'pos' : sur > 0 || cb.move > 0 ? 'neg' : 'neu', countries: [c.id],
      data: { label: '政策金利の変更幅', fc: cb.consensus, act: cb.move, unit: '%' },
      impact: { short: sur > 0 ? '予想より引き締め的で、株安・通貨高に傾きやすい' : sur < 0 ? '予想より緩和的で、株高・通貨安に傾きやすい' : '予想どおりで反応は限定的になりやすい', long: '金利の変更は数か月かけて景気・物価・住宅市場に効いてくる' },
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

  /** 主要国の物価・GDPの発表（予想→結果） */
  private releaseFc = new Map<string, number>();
  private releases(day: number) {
    const majors: CountryId[] = ['armelia', 'huaron', 'eisen', 'albion', 'lumiere', 'indra'];
    const m = day % MONTH, q = day % QUARTER;
    for (const id of majors) {
      const c = this.country(id), d = COUNTRY_MAP[id];
      if (m === 8) this.releaseFc.set(`cpi:${id}`, Math.round((c.infl + gauss(this.rng) * 0.2) * 10) / 10);
      if (m === 11) {
        const fc = this.releaseFc.get(`cpi:${id}`) ?? c.infl;
        const act = Math.round(c.infl * 10) / 10;
        const sur = act - fc;
        c.stkVal *= Math.exp(clamp(-sur * 0.015, -0.03, 0.03)); c.fx *= Math.exp(clamp(sur * 0.004, -0.01, 0.01));
        this.news({ cat: 'world', title: `${d.short}の消費者物価：前年比${act.toFixed(1)}%（予想${fc.toFixed(1)}%）${Math.abs(sur) < 0.15 ? '' : sur > 0 ? '・予想を上回る' : '・予想を下回る'}`, body: `${Math.abs(sur) < 0.15 ? 'ほぼ予想どおりでした。' : sur > 0 ? '物価の上振れで利上げ観測が強まっています。' : '物価の下振れで利下げ観測が出ています。'}`, importance: Math.abs(sur) >= 0.3 ? 2 : 1, tone: sur > 0.15 ? 'neg' : sur < -0.15 ? 'pos' : 'neu', countries: [id], data: { label: '消費者物価（前年比）', fc, act, unit: '%' }, impact: { short: sur > 0 ? '債券安・通貨高・株安に傾きやすい' : '債券高・通貨安・株高に傾きやすい', long: '中央銀行の次回会合の判断材料になる' } });
      }
      if (q === 30) this.releaseFc.set(`gdp:${id}`, Math.round((c.growth + gauss(this.rng) * 0.35) * 10) / 10);
      if (q === 34) {
        const fc = this.releaseFc.get(`gdp:${id}`) ?? c.growth;
        const act = Math.round(c.growth * 10) / 10;
        const sur = act - fc;
        c.stkVal *= Math.exp(clamp(sur * 0.01, -0.02, 0.02));
        this.news({ cat: 'world', title: `${d.short}のGDP成長率：${act.toFixed(1)}%（予想${fc.toFixed(1)}%）`, body: `${d.short}の実質GDP成長率は年率${act.toFixed(1)}%でした。${sur > 0.2 ? '予想を上回り、景気の強さが確認されました。' : sur < -0.2 ? '予想を下回り、景気減速が意識されています。' : 'ほぼ予想どおりでした。'}`, importance: Math.abs(sur) >= 0.5 ? 2 : 1, tone: sur > 0.2 ? 'pos' : sur < -0.2 ? 'neg' : 'neu', countries: [id], data: { label: '実質GDP成長率', fc, act, unit: '%' } });
      }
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
        c.pendingShock += 0.015; acts.push(`自社株買いを発表（発行済株式の${(amt / cap * 100).toFixed(1)}%）`);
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
