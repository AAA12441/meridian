// 国家マクロモデル：GDP（需給ギャップ）・物価・雇用・金融政策・財政・為替・株価指数・不動産・NPC（集約）
// 数値は互いに影響し合う。独立した乱数で個別に動かさず、平均回帰・時間差・減衰で長期の安定性を保つ。
import { gauss, type Rng } from '../rng';
import { COUNTRY_DEFS, COUNTRY_MAP, HOME, RATINGS, distance } from './countries';
import type { CountryId, CountryState, Phase, WxState } from './types';
import { ensureMacro, inflationParts, priceAfter, stepBudget, stepCohorts, stepDemand, stepExpectations, stepHouseholds } from './macro';

export const YEAR = 240;
export const MONTH = 20;
export const QUARTER = 60;
export const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
/** 柔らかい上限：x が大きくなるほど上限に漸近する（切り捨てではなく飽和） */
export const soft = (x: number, lim: number) => lim * Math.tanh(x / lim);

export const PHASE_NAME: Record<Phase, string> = {
  recovery: '景気回復', expansion: '景気拡大', boom: '好景気', overheat: '経済過熱', bubble: 'バブル',
  slowdown: '景気減速', recession: '景気後退', depression: '不況', crisis: '金融危機',
};
export const PHASE_TONE: Record<Phase, 'pos' | 'neg' | 'neu'> = {
  recovery: 'pos', expansion: 'pos', boom: 'pos', overheat: 'neu', bubble: 'neu', slowdown: 'neg', recession: 'neg', depression: 'neg', crisis: 'neg',
};

/** 株価指数の名称と初期値 */
export const INDEX_NAME: Record<CountryId, string> = {
  // ゲーム独自の指数名（実在の株価指数の名称・商標は使わない）
  mizuho: 'MERIDIAN総合', armelia: 'アメリカ大型株500', huaron: '中国本土総合', eisen: 'ドイツ株40', albion: 'イギリス株100', lumiere: 'フランス株40',
  indra: 'インド株50', hanseong: '韓国総合', suikai: '台湾加権', volga: 'ロシア株指数', alzahra: 'サウジ全株', ocia: 'オーストラリア株200',
  maplia: 'カナダ総合', verde: 'ブラジル株指数', meridia: 'シンガポール株30', hekinan: 'ベトナム株指数', nusalia: 'インドネシア総合', alpina: 'スイス株20',
  nederia: 'オランダ株25', norvia: 'ノルウェー全株', kalahari: '南アフリカ株40', aztelia: 'メキシコ株35',
};
const INDEX_START: Record<CountryId, number> = {
  mizuho: 1000, armelia: 5200, huaron: 3100, eisen: 18000, albion: 8100, lumiere: 7500, indra: 22000, hanseong: 2600, suikai: 21000, volga: 3000,
  alzahra: 12000, ocia: 7800, maplia: 22000, verde: 128000, meridia: 3400, hekinan: 1250, nusalia: 7200, alpina: 11800, nederia: 900, norvia: 1500, kalahari: 80000, aztelia: 55000,
};

export function newCountry(id: CountryId, day: number, r: Rng): CountryState {
  const d = COUNTRY_MAP[id];
  const gap = gauss(r) * 0.8;
  return {
    id, pop: d.pop0, popG: d.popG, y: 100 * (1 + gap / 100), pLvl: 1, gdp0: d.gdp0, pot: d.pot, gap, gapV: gauss(r) * 0.004, growth: d.pot, shares: { ...d.shares },
    prod: 100, tech: d.tech, infl: d.infl0, inflExp: (d.infl0 + d.target) / 2, cpi: 100, ppi: 100, unemp: d.unemp0, nairu: d.nairu, wage: 100,
    rate: d.rate0, rateEff: d.rate0, qe: id === 'mizuho' ? 120 : id === 'armelia' ? 25 : d.cb.qe * 15, cbStance: 'hold',
    nextMeeting: day + 6 + (COUNTRY_DEFS.findIndex((x) => x.id === id) * 3) % MONTH, consensus: null,
    debt: d.debt0, deficit: d.deficit0, fiscal: 0, tariff: 3,
    exports: d.gdp0 * d.shares.x, imports: d.gdp0 * d.shares.m, tb: d.gdp0 * (d.shares.x - d.shares.m), reserves: d.gdp0 * (0.12 + d.safe * 0.1),
    partners: [], mix: {}, mixM: {},
    fx: d.fx0, fxPrev: d.fx0, fxPpp: d.fx0, stk: INDEX_START[id], stkPrev: INDEX_START[id], stkVal: 1, stkRet: 0, stkHigh: INDEX_START[id],
    hpi: 100, hpiMom: 0, conf: 50 + gap * 4, pmi: 50 + gap, senti: gap * 0.05, stress: 0.05, rating: 2,
    phase: gap > 0 ? 'expansion' : 'recovery', phaseDays: 30,
    retail: 0, inst: 0, foreign: 0, credit: 0, tourism: 1, policies: [], hist: [], yLag: [], cpiLag: [],
  };
}

/** 名目GDP（兆円） */
export const nominalGdp = (c: CountryState) => c.gdp0 * (c.y / 100) * c.pLvl * (c.fx / COUNTRY_MAP[c.id].fx0);
/** 実質GDP（兆円・初期の物価と為替で評価） */
export const realGdp = (c: CountryState) => c.gdp0 * (c.y / 100);
/** 一人当たりGDP（万円） */
export const gdpPerCap = (c: CountryState) => (nominalGdp(c) * 1e12) / (c.pop * 1e6) / 1e4;
/** 平均所得（年・万円） */
export const avgIncome = (c: CountryState) => gdpPerCap(c) * 0.62 * (1 - c.unemp / 200);
/** 公表されている格付け（審査で1段階ずつ動く）。内部評価は c.rating */
export const pubRating = (c: CountryState) => c.mx?.rPub ?? Math.round(c.rating);
export const ratingLabel = (c: CountryState) => RATINGS[Math.round(clamp(pubRating(c), 0, 9))];
export const findC = (w: WxState, id: CountryId) => w.countries.find((c) => c.id === id)!;

/** 世界の加重平均（GDPの重み） */
export function worldAvg(w: WxState, f: (c: CountryState) => number) {
  let a = 0, wt = 0;
  for (const c of w.countries) { const g = nominalGdp(c); a += f(c) * g; wt += g; }
  return wt ? a / wt : 0;
}

/** 貿易・地理の近さから見た相手国の重み（行ごとに合計1）。貿易計算の結果があればそれを優先 */
export function partnerWeights(w: WxState, c: CountryState): { id: CountryId; v: number }[] {
  if (c.partners.length) {
    const t = c.partners.reduce((a, p) => a + p.v, 0) || 1;
    return c.partners.map((p) => ({ id: p.id, v: p.v / t }));
  }
  const d = COUNTRY_MAP[c.id];
  const list = w.countries.filter((x) => x.id !== c.id).map((x) => {
    const bloc = COUNTRY_MAP[x.id].bloc === d.bloc ? 1.6 : 1;
    return { id: x.id, v: (nominalGdp(x) * bloc) / Math.pow(distance(c.id, x.id), 1.1) };
  });
  const t = list.reduce((a, p) => a + p.v, 0);
  return list.map((p) => ({ id: p.id, v: p.v / t }));
}

/** 日次の効果の受け皿（イベント・政策・資源から集めて毎日リセットする） */
export interface DayAcc {
  gapV: Partial<Record<CountryId, number>>;
  infl: Partial<Record<CountryId, number>>;
  stress: Partial<Record<CountryId, number>>;
  senti: Partial<Record<CountryId, number>>;
  hpi: Partial<Record<CountryId, number>>;
  stk: Partial<Record<CountryId, number>>;
  fx: Partial<Record<CountryId, number>>;
  tourism: Partial<Record<CountryId, number>>;
  popG: Partial<Record<CountryId, number>>;
  prod: Partial<Record<CountryId, number>>;
  worldSenti: number;
}
export const emptyAcc = (): DayAcc => ({ gapV: {}, infl: {}, stress: {}, senti: {}, hpi: {}, stk: {}, fx: {}, tourism: {}, popG: {}, prod: {}, worldSenti: 0 });
const add = (o: Partial<Record<CountryId, number>>, id: CountryId, v: number) => { o[id] = (o[id] ?? 0) + v; };
export const accAdd = add;

export interface MacroInputs {
  /** 国ごとの資源の交易条件（輸出資源の価格変化、対数・前年比） */
  tot: Partial<Record<CountryId, number>>;
  /** エネルギー・食料価格の前年比（%） */
  energyYoY: number;
  foodYoY: number;
  /** 世界の平均 */
  worldGap: number;
  worldSenti: number;
  worldRealRate: number;
  worldInfl: number;
  worldGrowth: number;
  worldStress: number;
  /** エネルギー・食料の国際価格の水準（初期=100） */
  energyLvl?: number;
  foodLvl?: number;
}

/** 景気局面の判定（ヒステリシスつき） */
export function classify(c: CountryState): Phase {
  const target = COUNTRY_MAP[c.id].target;
  // 傾きは約2か月で平滑化した値を使う（日々のぶれで「後退」と「回復」を行き来しない）
  const slope = c.mx ? c.mx.gS : c.gapV * YEAR;
  if (c.stress > 0.55) return 'crisis';
  if (c.gap < -4) return 'depression';
  if ((c.stkVal > 1.45 || c.hpi / hpiFair(c) > 1.35) && c.gap > 0) return 'bubble';
  if (c.gap > 2.2 && c.infl > target + 1.5) return 'overheat';
  if (c.gap > 1.2 && slope > 0) return 'boom';
  // 後退：需要が潜在水準を下回り、はっきり縮小している。回復：下回っているが縮小は止まった
  if (c.gap < -0.8 && slope < -0.6) return 'recession';
  if (slope < -0.6) return 'slowdown';
  if (c.gap < 0) return c.phase === 'recession' && slope < -0.2 ? 'recession' : 'recovery';
  return 'expansion';
}

/** 不動産の理論価格（所得・人口に比例。初期=100） */
export function hpiFair(c: CountryState) {
  return 100 * (c.y / 100) * c.pLvl * Math.pow(c.pop / COUNTRY_MAP[c.id].pop0, 0.5) * clamp(Math.exp(-(c.rateEff - c.inflExp - (COUNTRY_MAP[c.id].rate0 - COUNTRY_MAP[c.id].infl0)) * 0.05), 0.7, 1.4);
}

/** 1日分の実体経済・物価・市場（瑞穂国は既存の国内経済モデルが担当するので除く） */
export function stepCountryDay(w: WxState, c: CountryState, inp: MacroInputs, acc: DayAcc, r: Rng, day: number) {
  const d = COUNTRY_MAP[c.id];
  const dt = 1 / YEAR;
  // --- 需給ギャップ：支出面（個人消費＋設備投資＋政府支出＋純輸出）から決まる（macro.ts） ---
  ensureMacro(c);
  const mx = c.mx!;
  const rStar = 0.5 + c.pot * 0.4;                       // 中立的な実質金利
  const realRate = c.rateEff - c.inflExp - c.qe * 0.008;
  const ext = partnerWeights(w, c).reduce((a, p) => a + findC(w, p.id).gap * p.v, 0);
  const impFx = importFxPush(w, c);
  const dIn = {
    rStar, ext, tot: (inp.tot[c.id] ?? 0) * Math.min(1, commodityExportShare(c.id) * 3), energyYoY: inp.energyYoY, foodYoY: inp.foodYoY,
    energyLvl: inp.energyLvl ?? 100, foodLvl: inp.foodLvl ?? 100, evGap: acc.gapV[c.id] ?? 0, impFx, hpiRatio: c.hpi / hpiFair(c), noise: gauss(r) * d.amp,
  };
  const gapPrev = c.gap;
  c.gap = stepDemand(c, mx, dIn);
  c.gapV = c.gap - gapPrev;
  mx.gS += (c.gapV * YEAR - mx.gS) * 0.007;
  stepHouseholds(c, mx);
  // 潜在GDPと実質GDP
  c.pot += (structuralPot(c) - c.pot) * 0.002;
  c.prod *= Math.exp((c.pot - Math.max(-1, c.popG)) / 100 * dt + (acc.prod[c.id] ?? 0));
  const yPot = c.y / (1 + gapPrev / 100);
  const yPotNew = yPot * Math.exp(c.pot / 100 * dt);
  c.y = yPotNew * (1 + c.gap / 100);
  // --- 物価（毎日少しずつ。月次でまとめて評価） ---
  const target = COUNTRY_MAP[c.id].target;
  // 物価：期待・需要・人件費・エネルギー・食料・輸入物価・生産性・供給ショックの合計（macro.ts）。目標からの乖離は飽和させる
  let piNew = target + soft(inflationParts(c, mx, dIn, (acc.infl[c.id] ?? 0) * 400), 30);
  // 名目賃金の下方硬直性：物価の下落は起きにくい（デフレは浅く、長引いても深まりにくい）
  if (piNew < 0) piNew *= 0.4;
  c.infl += (piNew - c.infl) * 0.018 + gauss(r) * 0.03;
  c.infl = clamp(c.infl, -6, 120);
  c.cpi *= Math.pow(1 + c.infl / 100, dt);
  priceAfter(c, mx);
  c.ppi *= Math.pow(1 + mx.ppiInfl / 100, dt);
  c.pLvl = c.cpi / 100;
  c.wage *= Math.pow(1 + (c.infl + c.pot * 0.7 - (c.unemp - c.nairu) * 0.4) / 100, dt);
  // 時間差のある実効金利（約4か月で浸透）
  c.rateEff += (c.rate - c.rateEff) * 0.012;
  // --- 財政 ---
  const nomG = c.growth + c.infl;
  // 財政：歳入（所得税・法人税・消費税・関税・資源）−歳出（社会保障・医療・教育・インフラ・行政・産業支援・利払い）
  c.deficit = stepBudget(c, mx, mx.base.res0 + (inp.tot[c.id] ?? 0) * 8 * commodityExportShare(c.id));
  c.debt = clamp(c.debt + (-c.deficit - nomG * c.debt / 100) * dt, 0, 600);
  c.reserves = Math.max(0, c.reserves + c.tb * dt * 0.3);
  // --- NPC（集約モデル） ---
  const mom20 = Math.log(c.stk / c.stkPrev);
  c.retail = clamp(c.retail * 0.96 + Math.tanh(mom20 * 25) * 0.04, -1, 1);                       // 個人：順張り
  c.inst = clamp(c.inst * 0.98 + Math.tanh((1 - c.stkVal) * 3 - c.stress * 2) * 0.02, -1, 1);       // 機関：割安なら買う
  const carry = c.rate - c.infl - inp.worldRealRate;
  c.foreign = clamp(c.foreign * 0.98 + Math.tanh(carry * 0.3 + (c.growth - inp.worldGrowth) * 0.15 - (pubRating(c) - 3) * 0.2 + inp.worldSenti * (0.5 - d.safe)) * 0.02, -1, 1); // 海外：金利差・成長・格付け
  void realRate; // 銀行の貸出態度（c.credit）は macro.ts の stepBanks が融資基準から決める
  // --- 消費者信頼感・景況感 ---
  const slope = c.gapV * YEAR;
  c.conf += (clamp(50 + 5 * c.gap + 3 * slope - 2 * Math.max(0, c.infl - d.target) - 3 * (c.unemp - c.nairu) + 12 * c.senti, 5, 95) - c.conf) * 0.05;
  c.pmi += (clamp(50 + 1.6 * slope + 0.7 * c.gap - c.stress * 8, 30, 70) - c.pmi) * 0.08 + gauss(r) * 0.15;
  // --- 金融ストレス ---
  const hpiDrop = Math.max(0, -c.hpiMom);
  // 住宅価格の下落は担保価値の低下を通じて金融を不安定にする（下落率と債務水準は上限つきで効く）
  c.stress += (acc.stress[c.id] ?? 0) + Math.min(hpiDrop, 8) * Math.min(c.debt, 150) / 100 * 0.0004 + Math.max(0, c.rate - c.rateEff - 1.5) * 0.0006 + Math.max(0, pubRating(c) - 6) * 0.0004 - c.stress * 0.012;
  c.stress = clamp(c.stress, 0, 1);
  // --- 観光・人口 ---
  c.tourism += (1 + (acc.tourism[c.id] ?? 0) + c.gap * 0.005 - c.tourism) * 0.03;
  c.popG += (acc.popG[c.id] ?? 0);
  // --- 不動産（週1回） ---
  if (day % 5 === 0) stepHousing(c, acc, r);
  // --- 景気局面 ---
  c.phaseDays++;
  void inp;
}

function structuralPot(c: CountryState) {
  const d = COUNTRY_MAP[c.id];
  // 所得水準が低い国ほど追い上げで成長しやすく、豊かになるにつれて鈍化（収束）。人口増加と技術力も効く
  const catchUp = clamp(Math.log(450 / Math.max(30, gdpPerCap(c))) * 0.9, -1, 3);
  const techBonus = (c.tech - d.tech) * 0.04;
  // 労働力人口の伸び（人口構成から）。旧セーブなどで人口構成がなければ人口増加率で代用
  const labor = c.mx ? c.mx.lfG : c.popG;
  return clamp(d.pot * 0.55 + 0.45 * (1.3 + catchUp) + (labor - d.popG) * 0.7 + techBonus, -1.5, 9);
}

/** 円に対する過去1年の為替の変化（対数）。記録が足りなければ null */
function fxChange(c: CountryState): number | null {
  if (c.id === 'mizuho') return 0;
  const h = c.hist;
  if (h.length < 4) return null;
  return Math.log(c.fx / h[Math.max(0, h.length - 4)].fx);
}

/** 自国通貨安による輸入物価の押し上げ（%）：貿易相手国で加重した実効為替レートの過去1年の変化から */
function importFxPush(w: WxState, c: CountryState) {
  const own = fxChange(c);
  if (own === null) return 0;
  let eff = 0, tw = 0;
  for (const p of partnerWeights(w, c)) {
    const o = fxChange(findC(w, p.id));
    if (o === null) continue;
    eff += (own - o) * p.v; tw += p.v;
  }
  if (tw <= 0) return 0;
  return -(eff / tw) * 100 * 0.4;
}

/** 資源輸出の重要度（輸出全体に占める資源の割合 0..1） */
const RES_CATS = ['crude', 'natgas', 'coal', 'uranium', 'ironore', 'copper', 'gold', 'lithium', 'rareearth', 'wheat', 'rice', 'coffee'];
const resShareCache = new Map<CountryId, number>();
export function commodityExportShare(id: CountryId) {
  let v = resShareCache.get(id);
  if (v === undefined) {
    const e = COUNTRY_MAP[id].exp;
    let a = 0, t = 0;
    for (const [k, x] of Object.entries(e)) { t += x ?? 0; if (RES_CATS.includes(k)) a += x ?? 0; }
    v = t ? a / t : 0;
    resShareCache.set(id, v);
  }
  return v;
}

function stepHousing(c: CountryState, acc: DayAcc, r: Rng) {
  const d = COUNTRY_MAP[c.id];
  const fair = hpiFair(c);
  const wk = 1 / 48;
  // 住宅ローン金利（時間差つき）が初期より高いほど住宅需要は弱い
  const mortgageGap = c.mx ? c.mx.rH - (d.rate0 + 2) : 0;
  let g = (c.growth + c.infl) * 0.6 + c.popG * 0.6 + c.credit * 3 - c.stress * 12 - mortgageGap * 0.4;
  g += c.hpiMom * 0.55 - Math.log(c.hpi / fair) * 18 + (acc.hpi[c.id] ?? 0) * 48;
  const ch = g / 100 * wk + gauss(r) * 0.004;
  c.hpi *= Math.exp(ch);
  c.hpiMom = c.hpiMom * 0.92 + ch * 48 * 100 * 0.08;
}

/**
 * v19：株価指数の変動率の国別の補正。現実の指数の年変動率（market_stats.ts の INDEX_STATS：S&P500 約16%、DAX 約19%、
 * 上海総合 約24%（推定）、KOSPI 約21%、FTSE100 約15%）に近づける。長期の検証（tests/market_real.test.ts）で決めた倍率
 */
const STK_VOL_K: Record<string, number> = { armelia: 1.15, eisen: 1.15, huaron: 1.6, hanseong: 1.15, albion: 1.05 };

/** 株価指数（1ティック分）。企業株価の共通要因になる */
export const EQUITY_PREMIUM = 2.5;

export function stepIndexTick(c: CountryState, inp: MacroInputs, acc: DayAcc, r: Rng, ticksPerDay: number) {
  const d = COUNTRY_MAP[c.id];
  const dt = 1 / YEAR / ticksPerDay;
  // 利益の成長（名目の潜在成長＋景気の変化）
  // 企業利益は名目成長に加えて、内部留保の再投資・生産性の分だけ GDP より速く伸びる（株式のリスクプレミアム相当 年2.5%）
  const earn = (c.pot + c.inflExp + EQUITY_PREMIUM) / 100 * dt + c.gapV / 100 * 2.5 / ticksPerDay;
  // バリュエーション：実質金利・センチメント・ストレス・量的緩和で決まる水準へ回帰。過熱時は勢いがつく
  const rStar = 0.5 + c.pot * 0.4;
  const target = Math.exp(-0.07 * (c.rateEff - c.inflExp - rStar) + 0.25 * c.senti - 0.6 * c.stress + c.qe * 0.0015 + c.inst * 0.05 + c.foreign * 0.06);
  const mom = (c.retail * 0.0004) / ticksPerDay;
  // ショック（イベント・ノイズ）は評価の側に入り、時間とともに目標水準へ戻る。利益の指数は名目成長で伸びる
  const sigma = 0.0088 * d.amp * (STK_VOL_K[c.id] ?? 1) * (1 + c.stress * 1.5) * (1 - d.safe * 0.2) / Math.sqrt(ticksPerDay);
  const ev = (acc.stk[c.id] ?? 0) / ticksPerDay;
  const dv = (Math.log(target) - Math.log(c.stkVal)) * 0.003 / ticksPerDay + mom + ev + sigma * gauss(r);
  c.stkVal = clamp(c.stkVal * Math.exp(dv), 0.25, 4);
  c.stkE ??= c.stk / c.stkVal;
  c.stkE *= Math.exp(earn);
  const prev = c.stk;
  c.stk = c.stkE * c.stkVal;
  const ret = Math.log(c.stk / prev);
  void inp;
  c.stkRet = ret;
  if (c.stk > c.stkHigh) c.stkHigh = c.stk;
}

/** 為替（1ティック分）：金利差・成長・貿易収支・物価・格付け・資源・リスク回避・資本流入・購買力平価 */
export function fxDrivers(c: CountryState, inp: MacroInputs, acc: DayAcc): number {
  const d = COUNTRY_MAP[c.id];
  let z = 0;
  z += (c.rate - c.inflExp - inp.worldRealRate) * 0.00009;
  z += (c.growth - inp.worldGrowth) * 0.00003;
  z += (c.tb / Math.max(1, nominalGdp(c)) * 100) * 0.000006;
  z += -(c.infl - inp.worldInfl) * 0.00003;
  z += -Math.max(0, pubRating(c) - 4) * 0.00006;
  z += (inp.tot[c.id] ?? 0) * 0.002 * commodityExportShare(c.id);
  z += (d.safe - 0.4) * (-inp.worldSenti) * 0.0006 + (d.safe - 0.4) * inp.worldStress * 0.002;
  z += c.foreign * 0.00025;
  z += -0.002 * Math.log(c.fx / c.fxPpp);
  z += acc.fx[c.id] ?? 0;
  return z;
}

/** 月次：失業率・期待インフレ・格付け */
export function stepCountryMonth(c: CountryState, r: Rng) {
  const d = COUNTRY_MAP[c.id];
  const target = d.nairu - 0.45 * c.gap + c.stress * 2.5;
  c.unemp = clamp(c.unemp + (target - c.unemp) * 0.3 + gauss(r) * 0.05, 0.8, 45);
  // 期待インフレ：家計・企業・市場の加重（中央銀行の信頼性が高いほど目標に固定される。macro.ts）
  ensureMacro(c);
  c.inflExp = stepExpectations(c, c.mx!);
  // 前年比の記録
  c.cpiLag.push(c.cpi); if (c.cpiLag.length > 13) c.cpiLag.shift();
  c.yLag.push(c.y); if (c.yLag.length > 13) c.yLag.shift();
  if (c.yLag.length >= 2) {
    const base = c.yLag[0], n = c.yLag.length - 1;
    c.growth = (Math.pow(c.y / base, 12 / n) - 1) * 100;
  }
  // 格付け（債務・財政・成長・物価・外貨準備・ストレス）
  const burden = c.mx ? Math.max(0, c.mx.bud.interest - 3) / 2.5 : 0; // 利払い負担
  const score = burden + c.debt / 70 + Math.max(0, -c.deficit) / 3.5 - c.growth / 3 + Math.max(0, c.infl - 6) / 4 + c.stress * 3 - Math.min(1.5, c.reserves / Math.max(1, nominalGdp(c)) * 4) - d.safe * 1.5 + (d.tech < 60 ? 1 : 0);
  c.rating += (clamp(score + 1.2, 0, 9) - c.rating) * 0.08;
}

/** 年次：人口構成・技術力・潜在成長率 */
export function stepCountryYear(c: CountryState, r: Rng) {
  const d = COUNTRY_MAP[c.id];
  c.pop *= 1 + c.popG / 100;
  ensureMacro(c);
  stepCohorts(c, c.mx!, c.popG);
  // 少子高齢化：人口増加率は時間とともにゆっくり低下し、豊かになるほど低くなる
  // 下限は「初期値と −0.4% の低い方」（豊かな国でも人口減少が際限なく加速しない）
  const popTarget = Math.max(Math.min(d.popG, -0.4), Math.min(d.popG, 1.6 - gdpPerCap(c) / 600));
  c.popG += (popTarget - c.popG) * 0.04 + gauss(r) * 0.03;
  c.popG = clamp(c.popG, -1.5, 3);
  // 中央銀行の保有資産は満期償還で年1割ずつ自然に減る（危機対応の緩和が永久に積み上がらない）
  if (!(c.rate <= 0.3 && c.gap < -1)) c.qe *= 0.9;
  c.tech = clamp(c.tech + (100 - c.tech) * 0.01 + (c.growth - 2) * 0.05 + gauss(r) * 0.4, 20, 100);
  // 購買力平価：インフレ差の分だけ動く（物価の高い国の通貨は長期的に下がる）
}

export function updatePpp(w: WxState, home: CountryState) {
  for (const c of w.countries) {
    if (c.id === HOME) { c.fxPpp = 1; continue; }
    c.fxPpp *= Math.exp((home.infl - c.infl) / 100 / YEAR);
  }
}

export const phaseOf = (c: CountryState) => c.phase;
export function setPhase(c: CountryState, p: Phase) { c.phase = p; c.phaseDays = 0; }

/** 四半期ごとの記録 */
export function recordCountry(c: CountryState, day: number) {
  c.hist.push({ d: day, gdp: Math.round(nominalGdp(c) * 10) / 10, g: Math.round(c.growth * 100) / 100, inf: Math.round(c.infl * 100) / 100, rate: Math.round(c.rate * 100) / 100, u: Math.round(c.unemp * 100) / 100, fx: c.fx, stk: Math.round(c.stk * 10) / 10, hpi: Math.round(c.hpi * 10) / 10, pop: Math.round(c.pop * 10) / 10 });
  if (c.hist.length > 400) c.hist.splice(0, c.hist.length - 400);
}
