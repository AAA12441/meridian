// 国家マクロモデルの拡張（v12）：支出面のGDP・金利の時間差・銀行・物価の内訳・インフレ期待・利回り曲線・人口構成・財政の内訳・格付け審査。
// 既存の CountryState に `mx` として追加する（旧セーブには ensureMacro で補う。既存の値は変えない）。
// すべて集約モデル。現実の経済を簡略化したゲーム内の仮定であり、現実の予測には使えない。
import { COUNTRY_MAP, HOME } from './countries';
import type { CountryId, CountryState } from './types';

export const YEAR_D = 240;
const clampN = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const softN = (x: number, lim: number) => lim * Math.tanh(x / lim);

/** 利回り曲線の期間（年） */
export const TENORS = [0.25, 1, 2, 5, 10, 20, 30] as const;
export const TENOR_LABEL = ['3か月', '1年', '2年', '5年', '10年', '20年', '30年'];

/** インフレ率の内訳（%ポイント。合計＋目標＝インフレの目標値） */
export interface InflParts { exp: number; dem: number; wage: number; energy: number; food: number; imp: number; prod: number; ev: number }
export const INFL_PART_NAME: Record<keyof InflParts, string> = {
  exp: 'インフレ期待', dem: '需要（需給ギャップ）', wage: '人件費', energy: 'エネルギー', food: '食料', imp: '輸入物価（為替）', prod: '生産性の向上', ev: '供給ショック',
};

/** 年齢層 */
export const COHORT_LABEL = ['0〜14歳', '15〜24歳', '25〜39歳', '40〜64歳', '65歳以上'];

/** 財政の内訳（GDP比%） */
export interface Budget {
  inc: number; corp: number; vat: number; tariff: number; res: number;      // 歳入
  soc: number; health: number; edu: number; infra: number; admin: number; ind: number; interest: number; // 歳出
}
export const BUDGET_NAME: Record<keyof Budget, string> = {
  inc: '所得税', corp: '法人税', vat: '消費税', tariff: '関税', res: '資源収入',
  soc: '社会保障', health: '医療', edu: '教育', infra: 'インフラ', admin: '行政', ind: '産業支援', interest: '国債の利払い',
};
export const REVENUE_KEYS: (keyof Budget)[] = ['inc', 'corp', 'vat', 'tariff', 'res'];
export const SPEND_KEYS: (keyof Budget)[] = ['soc', 'health', 'edu', 'infra', 'admin', 'ind', 'interest'];

/** 中央銀行の性格 */
export type CbFocus = 'inflation' | 'employment' | 'growth' | 'currency' | 'stability';
export const CB_FOCUS_NAME: Record<CbFocus, string> = { inflation: 'インフレ抑制重視', employment: '雇用重視', growth: '景気刺激重視', currency: '通貨安定重視', stability: '金融安定重視' };

export interface MacroExt {
  // 支出面のGDP：各項目の潜在水準からの乖離（%）。xD のみ GDP比の%ポイント
  cD: number; iD: number; gD: number; xD: number;
  /** 需給ギャップの傾き（年率・約2か月の平滑化）。景気局面の判定に使う */
  gS: number;
  /** 長期的な自己修正（価格・賃金の調整で需要が潜在水準へ戻る力。ギャップの積分、GDP比%） */
  adj: number;
  /** 設備の過剰感（投資の積み上がり。稼働率を押し下げ、のちの投資を減らす） */
  kO: number;
  /** 設備稼働率（%） */
  util: number;
  // 政策金利の時間差（チャネル別の実効金利）
  rL: number;   // 新規貸出金利（数日〜数週間）
  rH: number;   // 住宅ローン金利（数週間〜数か月）
  rI: number;   // 設備投資に効く金利（数か月）
  rC: number;   // 消費に効く金利（数か月〜1年）
  // 銀行（集約）
  loans: number;   // 貸出残高の指数（初期=100）
  npl: number;     // 不良債権比率（%）
  nplN: number;    // 不良債権比率の平常水準（約10年の平均）
  cap: number;     // 自己資本比率（%）
  std: number;     // 融資基準（正＝厳しい、-1..2）
  spread: number;  // 信用スプレッド（%）
  lastFail: number;
  // 物価
  ePass: number;   // エネルギー価格の波及（原油→物流→卸売→小売。%・前年比）
  fPass: number;   // 食料価格の波及
  ip: InflParts;
  core: number;    // コアインフレ率（エネルギー・食料の直接分を除く）
  energyI: number; foodI: number; ppiInfl: number;
  eH: number; eF: number; eM: number;  // 家計・企業・市場のインフレ期待
  cred: number;    // 中央銀行の信頼性 0..1
  // 金融政策
  focus: CbFocus;
  prob: { cut: number; hold: number; hike: number; exp: number } | null; // 次回会合の市場の織り込み
  guide: 'tighten' | 'ease' | 'hold' | 'watch';  // 政策発表後の今後の方針
  yc: number[];    // 利回り曲線（TENORS の順）
  ir: number;      // 政府債務の平均利率（%）
  // 人口
  coh: number[];   // 年齢層別の人口（百万人）
  lfG: number;     // 労働力人口の増加率（年率%）
  // 財政
  bud: Budget;
  base: { rev: number; exp: number; old: number; ir: number; rest: number; res0: number };
  // 格付け（公表値は審査で動く）
  rPub: number; outlook: number; nextReview: number;
  // 家計（所得階層別の消費。生活必需品と裁量的支出の伸び、%）
  ess: number; disc: number;
}

/** 中央銀行の性格（国の定義から決める） */
export function cbFocus(id: CountryId): CbFocus {
  const d = COUNTRY_MAP[id];
  if (d.safe < 0.12 && d.rate0 >= 6) return 'currency';
  if (d.cb.hawk >= 0.75) return 'inflation';
  if (d.safe >= 0.8) return 'stability';
  if (d.cb.hawk <= 0.35) return 'growth';
  return 'employment';
}

function initCohorts(c: CountryState): number[] {
  const a = clampN((1.2 - COUNTRY_MAP[c.id].popG) / 2.2, 0, 1);
  const sh = [0.28 - 0.16 * a, 0.17 - 0.07 * a, 0.23 - 0.04 * a, 0.24 + 0.09 * a, 0.08 + 0.18 * a];
  return sh.map((x) => x * c.pop);
}

const oldShare = (coh: number[]) => coh[4] / coh.reduce((a, b) => a + b, 0);
const youngShare = (coh: number[]) => coh[0] / coh.reduce((a, b) => a + b, 0);

/** 初期の財政：歳出の構成を人口・債務から決め、収支が初期の財政収支に合うように歳入を置く */
function initBudget(c: CountryState, ir: number): { bud: Budget; base: MacroExt['base'] } {
  const d = COUNTRY_MAP[c.id];
  const coh = initCohorts(c);
  const old = oldShare(coh), young = youngShare(coh);
  const interest = c.debt * ir / 100;
  const soc = 4 + 38 * old, health = 2.5 + 14 * old, edu = 2 + 9 * young, infra = 2.5, admin = 4, ind = 0.4;
  const exp = soc + health + edu + infra + admin + ind + interest;
  const rev = exp + d.deficit0;
  const resShare = Object.values(d.res).reduce((a: number, v) => a + (v ?? 0), 0);
  const res = Math.min(rev * 0.5, resShare * 0.25);
  const tariff = c.tariff * Math.min(0.45, d.shares.m) / 100;
  const rest = Math.max(1, rev - res - tariff);
  return { bud: { inc: rest * 0.42, corp: rest * 0.2, vat: rest * 0.38, tariff, res, soc, health, edu, infra, admin, ind, interest }, base: { rev, exp, old, ir, rest, res0: res } };
}

/** 旧セーブ・新規国家に拡張項目を補う（既存の値は変えない） */
export function ensureMacro(c: CountryState) {
  if (c.mx) return;
  const d = COUNTRY_MAP[c.id];
  const ir = Math.max(0.3, d.rate0 + 0.8);
  const { bud, base } = initBudget(c, ir);
  const gap = c.gap;
  c.mx = {
    cD: gap * 0.8, iD: gap * 2.2, gD: 0, xD: 0, gS: c.gapV * YEAR_D, adj: 0, kO: 0, util: 80 + gap * 2.5,
    rL: c.rate + 1.6, rH: c.rate + 2, rI: c.rate + 1.6, rC: c.rate,
    loans: 100, nplN: 2.5, npl: 1.8 + Math.max(0, -gap) * 0.5, cap: 12.5 - c.stress * 4, std: 0, spread: 1.5, lastFail: -9999,
    ePass: 0, fPass: 0, ip: { exp: c.inflExp - d.target, dem: 0, wage: 0, energy: 0, food: 0, imp: 0, prod: 0, ev: 0 },
    core: c.infl, energyI: 100, foodI: 100, ppiInfl: c.infl,
    eH: c.inflExp, eF: c.inflExp, eM: c.inflExp, cred: 0.5 + d.cb.hawk * 0.4,
    focus: cbFocus(c.id), prob: null, guide: 'hold', yc: TENORS.map(() => c.rate), ir,
    coh: initCohorts(c), lfG: d.popG,
    bud, base,
    rPub: Math.round(c.rating), outlook: 0, nextReview: 40 + (Object.keys(COUNTRY_MAP).indexOf(c.id) * 11) % 120,
    ess: 0, disc: 0,
  };
}

export interface MacroDayInputs {
  rStar: number;
  ext: number;           // 貿易相手国のギャップの加重平均
  tot: number;           // 交易条件
  energyYoY: number; foodYoY: number;
  energyLvl: number; foodLvl: number; // 国際価格の水準（初期=100）
  evGap: number;         // イベントによる需要ショック（日次の受け皿）
  impFx: number;         // 自国通貨安による輸入物価の押し上げ（%）
  hpiRatio: number;      // 住宅価格／理論価格
  noise: number;         // 当日の需要ノイズ（標準正規）
}

/**
 * 1日分：金利の時間差 → 支出項目 → 需給ギャップ。戻り値は新しい需給ギャップ（%）。
 * 景気循環は固定周期の振動ではなく、加速度原理（投資は需要の伸びに反応）・設備の過剰感・金融政策の時間差・
 * 信用（融資基準）・資産価格・実質所得の相互作用から生まれる。
 */
export function stepDemand(c: CountryState, m: MacroExt, inp: MacroDayInputs): number {
  const d = COUNTRY_MAP[c.id];
  // --- 金利の時間差（同じ政策金利でも、効く先によって浸透の速さが違う。危機時は銀行の貸し渋りで遅れる） ---
  const lag = 1 - Math.min(0.5, Math.max(0, m.std) * 0.25);
  m.rL += (c.rate + m.spread - m.rL) * 0.08 * lag;
  m.rH += ((m.yc[4] ?? c.rate) + 1.2 + m.spread * 0.6 - m.rH) * 0.03 * lag;
  m.rI += (m.rL - m.rI) * 0.016;
  m.rC += (m.rL - 1.5 - m.rC) * 0.008; // 平常時のスプレッド（約1.5%）を除いた、消費者が感じる金利
  const rr = (x: number) => x - c.inflExp - inp.rStar;
  const sh = c.shares;
  const ev = inp.evGap * 65; // イベントの需要ショック（GDP比%）
  // --- 個人消費：雇用・所得・実質所得の目減り・資産効果・金利・融資基準・心理 ---
  const empGap = -(c.unemp - c.nairu);
  const wealth = 0.9 * Math.log(Math.max(0.3, c.stkVal)) + 1.6 * Math.log(Math.max(0.4, inp.hpiRatio));
  const squeeze = -0.5 * Math.max(0, c.infl - c.inflExp - 0.5);
  const transfers = Math.max(0, c.fiscal) * 0.4;
  // 自動安定化装置：景気が悪いと税負担が減り給付が増えるので、可処分所得の落ち込みは生産より小さい
  const stabil = -0.25 * c.gap;
  const qeEase = c.qe * 0.01; // 量的緩和は長期金利・ローン金利を押し下げる
  const cT = 0.45 * empGap + (c.conf - 50) * 0.025 + wealth + squeeze - 0.45 * (rr(m.rC) - qeEase) - 0.8 * m.std + transfers + stabil + inp.tot * 1.5 + ev * 0.5 / Math.max(0.3, sh.c);
  m.cD += (softN(cT, 9) - m.cD) * 0.015 + inp.noise * 0.04;
  // --- 設備投資：需要の伸び（加速度原理）・稼働率・企業価値（トービンのq）・借入金利・融資基準・金融ストレス ---
  // 加速度原理：需要の伸び（約3か月で平滑化した傾き）に投資が反応する。日々のぶれには反応しない
  const slope = m.gS;
  m.util = clampN(80 + 2.5 * c.gap - 1.5 * m.kO, 55, 97);
  const iT = 1.6 * softN(slope, 5) + 0.35 * (m.util - 80) + 2.5 * Math.log(Math.max(0.3, c.stkVal)) - 1.1 * (rr(m.rI - 1.5) - qeEase) - 2.5 * m.std - 4 * c.stress + ev * 0.5 / Math.max(0.12, sh.i);
  m.iD += (softN(iT, 25) - m.iD) * 0.012 + inp.noise * 0.08; // 投資計画は数か月かけて実行される
  // 投資が潜在水準を上回るほど設備が積み上がり、数年かけて償却される
  m.kO = clampN(m.kO + m.iD * 0.0012 - m.kO * 0.0035, -5, 8);
  // --- 政府支出：裁量的な財政政策（景気刺激・緊縮） ---
  const gT = c.fiscal / Math.max(0.12, sh.g);
  m.gD += (gT - m.gD) * 0.04;
  // --- 純輸出：海外の需要・実質為替（割高なら輸出減）・関税・交易条件（GDP比%ポイント） ---
  const xs = Math.min(0.8, sh.x);
  const rer = Math.log(c.fx / c.fxPpp);
  // 輸入需要は景気に対してGDP以上に大きく動く（弾力性 約1.8）。輸出依存度の高い国ほど相手国の不況の影響を受ける
  const xT = xs * (1.8 * inp.ext) - 2.5 * rer * xs - (c.tariff - 3) * 0.03 * xs + inp.tot * 2 * xs;
  m.xD += (softN(xT, 6) - m.xD) * 0.03;
  // --- 需給ギャップ：支出の合計。生産は2週間ほどで需要に追いつく ---
  // 長期の自己修正：ギャップが続くと価格・賃金・期待の調整で需要が潜在水準へ戻る（数年かけて効く）
  m.adj = clampN(m.adj - c.gap * 0.0005, -3, 3);
  const gT2 = sh.c * m.cD + sh.i * m.iD + sh.g * m.gD + m.xD + m.adj;
  void d;
  return softN(c.gap + (gT2 - c.gap) * 0.08, 9);
}

/** 銀行（1日分）：景気・失業・住宅価格・金利から不良債権 → 自己資本 → 融資基準・スプレッド。戻り値＝今日の銀行経営の悪化（金融ストレスへの上乗せ） */
export function stepBanks(c: CountryState, m: MacroExt, day: number): { stress: number; failed: boolean } {
  const d = COUNTRY_MAP[c.id];
  // 不良債権（貸出に対する%）は「新たな延滞の発生 − 償却 − 正常化」で増減する
  const inflow = 0.8 + Math.max(0, -c.gap) * 0.45 + Math.max(0, c.unemp - c.nairu) * 0.25 + Math.max(0, -c.hpiMom) * 0.05 + Math.max(0, m.rL - (d.rate0 + 1.6)) * 0.12 + c.stress * 2;
  const writeOff = m.npl * 0.3;
  m.npl = clampN(m.npl + (inflow - writeOff - m.npl * 0.1) / YEAR_D, 0.3, 30);
  // 自己資本：利ざやの利益で積み上がり、償却の損失（回収できない分）と資産価格の下落で目減りする。余裕があれば配当で還元
  const earn = 0.6 + 0.15 * m.spread;
  const loss = writeOff * 0.7 + c.stress * 1.5;
  m.cap = clampN(m.cap + (earn - loss - Math.max(0, m.cap - 12) * 0.5) / YEAR_D, 2, 20);
  // 融資基準：不良債権・自己資本不足・ストレスで厳しく、好況と資産高では緩む（信用拡大 → バブルの温床）
  // 銀行は平常の水準より不良債権が増えたときに慎重になる
  m.nplN += (m.npl - m.nplN) * 0.0004;
  const stdT = (m.npl - m.nplN - 0.3) * 0.25 + (12 - m.cap) * 0.15 + c.stress * 1.5 - c.gap * 0.06 - Math.max(0, c.stkVal - 1.1) * 0.5;
  m.std += (clampN(stdT, -1, 2) - m.std) * 0.012;
  m.spread = clampN(1 + 0.2 * m.npl + 2 * c.stress + 0.3 * Math.max(0, m.std) + Math.max(0, m.rPub - 3) * 0.2, 0.5, 12);
  m.loans *= Math.exp((c.growth + c.infl - 5 * m.std + c.gap * 0.4) / 100 / YEAR_D);
  c.credit = clampN(-m.std, -1, 1); // 既存の「銀行の貸出態度」はここから決まる
  let failed = false;
  // 自己資本が大きく不足すると銀行の経営破綻（同じ国では最低3年は空ける）
  if (m.cap < 8.5 && day - m.lastFail > YEAR_D * 3) { failed = true; m.lastFail = day; }
  return { stress: Math.max(0, 9.5 - m.cap) * 0.0004 + (failed ? 0.2 : 0), failed };
}

/** 物価の内訳（1日分）。目標からの乖離の合計を返す（インフレ率はこの値へ徐々に近づく） */
export function inflationParts(c: CountryState, m: MacroExt, inp: MacroDayInputs, ev: number): number {
  const d = COUNTRY_MAP[c.id];
  const mm = Math.min(0.45, c.shares.m);
  // 原油 → 物流費・卸売 → 小売：数か月かけて段階的に波及する
  m.ePass += (inp.energyYoY - m.ePass) * 0.025;
  m.fPass += (inp.foodYoY - m.fPass) * 0.018;
  const ip = m.ip;
  ip.exp = c.inflExp - d.target;
  ip.dem = 0.32 * c.gap;
  ip.wage = (c.nairu - c.unemp) * 0.22 + (m.eH - d.target) * 0.05; // 賃上げ要求は物価の見通しにも左右される
  ip.energy = (mm * 0.05 + 0.012) * softN(m.ePass, 60);           // 輸入分＋国内のエネルギー価格
  ip.food = (mm * 0.035 + 0.01) * softN(m.fPass, 60);
  ip.imp = softN(inp.impFx, 30) * mm * 0.25;
  ip.prod = -Math.max(0, c.tech - d.tech) * 0.015 - Math.max(0, m.kO) * 0.05; // 生産性向上・設備過剰による値下げ
  ip.ev = ev;
  // エネルギー・食料の価格指数（国際価格の水準を時間差つきで反映。流通・税で変動は半分程度）
  m.energyI += (100 * Math.pow(Math.max(0.2, inp.energyLvl / 100), 0.5) * c.pLvl - m.energyI) * 0.02;
  m.foodI += (100 * Math.pow(Math.max(0.2, inp.foodLvl / 100), 0.4) * c.pLvl - m.foodI) * 0.015;
  return ip.exp + ip.dem + ip.wage + ip.energy + ip.food + ip.imp + ip.prod + ip.ev;
}

/** コアインフレ（エネルギー・食料の直接分を除く）と卸売物価 */
export function priceAfter(c: CountryState, m: MacroExt) {
  m.core += ((c.infl - m.ip.energy - m.ip.food) - m.core) * 0.05;
  m.ppiInfl += ((c.infl + m.ePass * 0.08 + m.fPass * 0.03) - m.ppiInfl) * 0.05;
}

/** 月次：インフレ期待（家計・企業・市場）と中央銀行の信頼性 */
export function stepExpectations(c: CountryState, m: MacroExt) {
  const d = COUNTRY_MAP[c.id];
  const dev = Math.abs(c.infl - d.target);
  // 目標近くに物価を保てば信頼が高まり、外れ続けると失われる
  m.cred = clampN(m.cred + (dev < 1 ? 0.02 : -0.025 * (dev - 1) / 2), 0.15, 0.98);
  const anchor = (c.inflExp < d.target - 1 ? 0.2 : 0.1) * (0.4 + m.cred);
  // 家計：身近な食料・エネルギーの値上がりに敏感
  m.eH += (c.infl + 0.015 * m.fPass + 0.01 * m.ePass - m.eH) * 0.14 + (d.target - m.eH) * anchor;
  // 企業：仕入れ価格（卸売物価）から
  m.eF += (0.6 * c.infl + 0.4 * m.ppiInfl - m.eF) * 0.12 + (d.target - m.eF) * anchor;
  // 市場：中央銀行の信頼性が高いほど目標に固定される
  m.eM += (d.target + (c.infl - d.target) * (1 - m.cred) * 0.8 - m.eM) * 0.3;
  for (const k of ['eH', 'eF', 'eM'] as const) m[k] = clampN(m[k], -3, 60);
  return 0.35 * m.eH + 0.4 * m.eF + 0.25 * m.eM;
}

/** 利回り曲線：将来の政策金利の予想の平均＋期間プレミアム＋信用リスク（＋国債の需給：量的緩和で低下） */
export function yieldCurve(c: CountryState, m: MacroExt, policyTarget: number): number[] {
  const rStar = 0.5 + c.pot * 0.4;
  const neutral = rStar + m.eM;
  // 信用リスクは格付けを通じて反映する（債務そのものを二重に数えない）
  const credit = Math.max(0, m.rPub - 3) * 0.35;
  return TENORS.map((h) => {
    // 予想される政策金利の経路：短期は政策ルールの方向へ、長期は中立金利へ
    let avg = 0;
    const n = 12;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n * h;
      const toward = c.rate + (policyTarget - c.rate) * (1 - Math.exp(-t / 0.8));
      const wN = 1 - Math.exp(-t / 3);
      avg += toward * (1 - wN) + neutral * wN;
    }
    avg /= n;
    const tp = (1.1 + Math.max(0, c.debt - 60) * 0.0015 + Math.abs(c.infl - COUNTRY_MAP[c.id].target) * 0.12 + (1 - m.cred) * 0.6 - c.qe * 0.012) * (1 - Math.exp(-h / 5));
    return Math.max(-1, avg + Math.max(-0.5, tp) + credit * Math.min(1, h / 2));
  });
}

/** 年次：人口構成（出生・死亡・加齢・移動）。総人口は既存の人口増加率と一致させる */
export function stepCohorts(c: CountryState, m: MacroExt, popG: number) {
  const coh = m.coh;
  const tot0 = coh.reduce((a, b) => a + b, 0);
  const lf = (x: number[]) => x[1] * 0.5 + x[2] * 0.85 + x[3] * 0.8 + x[4] * 0.12;
  const lf0 = lf(coh);
  const death = [0.001, 0.0006, 0.001, 0.004, 0.045];
  const flow = [coh[0] / 15, coh[1] / 10, coh[2] / 15, coh[3] / 25];
  const deaths = coh.map((x, i) => x * death[i]);
  const target = tot0 * (1 + popG / 100);
  // 出生（と純移民）は、総人口が既存の人口増加率と一致するように決める
  const births = Math.max(0, target - tot0 + deaths.reduce((a, b) => a + b, 0));
  const next = [
    coh[0] + births - flow[0] - deaths[0],
    coh[1] + flow[0] - flow[1] - deaths[1],
    coh[2] + flow[1] - flow[2] - deaths[2],
    coh[3] + flow[2] - flow[3] - deaths[3],
    coh[4] + flow[3] - deaths[4],
  ].map((x) => Math.max(0.01, x));
  const k = c.pop / Math.max(1e-6, next.reduce((a, b) => a + b, 0)); // 既存の人口と合わせる
  m.coh = next.map((x) => x * k);
  m.lfG = clampN((lf(m.coh) / Math.max(1e-6, lf0) - 1) * 100, -3, 4);
}

export const laborShare = (m: MacroExt) => { const t = m.coh.reduce((a, b) => a + b, 0); return (m.coh[1] * 0.5 + m.coh[2] * 0.85 + m.coh[3] * 0.8 + m.coh[4] * 0.12) / t; };

/** 1日分の財政：歳入・歳出の項目から収支を出す（GDP比%） */
export function stepBudget(c: CountryState, m: MacroExt, resRevenue: number): number {
  const d = COUNTRY_MAP[c.id];
  const b = m.bud, base = m.base;
  const old = oldShare(m.coh), young = youngShare(m.coh);
  // 債務の平均利率：満期の到来に合わせて市場金利（5年債）へ数年かけて近づく
  m.ir += ((m.yc[3] ?? c.rate) - m.ir) * 0.0007;
  const taxPol = c.policies.reduce((a, p) => a + (p.kind === 'taxhike' ? p.size : p.kind === 'taxcut' ? -p.size : 0), 0);
  const cyc = 1 + 0.012 * c.gap;
  const restBase = base.rest;
  b.inc = restBase * 0.42 * cyc + taxPol * 0.5;
  b.corp = restBase * 0.2 * (1 + 0.035 * c.gap) + taxPol * 0.2;
  b.vat = restBase * 0.38 * (1 + 0.006 * c.gap) + taxPol * 0.3;
  b.tariff = c.tariff * Math.min(0.45, c.shares.m) / 100;
  b.res = resRevenue;
  b.soc = 4 + 38 * old + Math.max(0, c.unemp - c.nairu) * 0.3;
  b.health = 2.5 + 14 * old;
  b.edu = 2 + 9 * young;
  b.infra = 2.5 + c.policies.filter((p) => p.kind === 'infra').reduce((a, p) => a + p.size, 0);
  b.ind = 0.4 + c.policies.filter((p) => ['subsidy', 'chips', 'green', 'stimulus', 'housing', 'rescue'].includes(p.kind)).reduce((a, p) => a + p.size * (p.kind === 'stimulus' || p.kind === 'housing' || p.kind === 'rescue' ? 1 : 0.6), 0);
  b.interest = c.debt * m.ir / 100;
  // 財政の反応：債務と利払いが増えるほど、政府は増税と歳出の抑制で基礎的収支を改善させる（発散の防止。緊縮政策は別途 austerity）
  const int0 = d.debt0 * base.ir / 100;
  // 基礎的収支は債務比率に反応する（ボーンの財政反応関数）。高齢化で増える社会保障・医療費は年金改革・増税で一部を賄う
  const consol = clampN((c.debt - Math.max(60, d.debt0)) * 0.04, -2, 12) + c.policies.filter((p) => p.kind === 'austerity').reduce((a, p) => a + p.size, 0);
  const aging = (38 + 14) * (old - base.old);
  const taxResp = clampN((b.interest - int0) * 0.7 + Math.max(0, aging) * 0.6 + Math.max(0, consol - 3) * 0.6, -1, 20);
  b.inc += taxResp * 0.5; b.vat += taxResp * 0.5;
  b.admin = Math.max(1, 4 - consol);
  const rev = b.inc + b.corp + b.vat + b.tariff + b.res;
  const exp = b.soc + b.health + b.edu + b.infra + b.admin + b.ind + b.interest;
  return rev - exp;
}

/** 格付け審査（半年ごと）。内部評価と公表格付けの差が続くと見通しを変え、次の審査で1段階動かす */
export function reviewRating(c: CountryState, m: MacroExt, day: number): 'up' | 'down' | 'outlook+' | 'outlook-' | null {
  if (day < m.nextReview) return null;
  m.nextReview = day + 120;
  const diff = c.rating - m.rPub;
  if (Math.abs(diff) < 0.6) { m.outlook = 0; return null; }
  const dir = diff > 0 ? 1 : -1; // 1＝悪化
  if (m.outlook === dir) { m.rPub = clampN(m.rPub + dir, 0, 9); m.outlook = Math.abs(diff) > 1.6 ? dir : 0; return dir > 0 ? 'down' : 'up'; }
  m.outlook = dir;
  return dir > 0 ? 'outlook-' : 'outlook+';
}

/** 家計の所得階層（6区分）の消費：生活必需品は景気・物価に強く、裁量的支出（娯楽・高額品）は弱い */
export const HH_TIERS = [
  { k: '低所得層', inc: 0.06, mpc: 0.98, ess: 0.72 },
  { k: '中低所得層', inc: 0.11, mpc: 0.93, ess: 0.62 },
  { k: '中間層', inc: 0.17, mpc: 0.86, ess: 0.52 },
  { k: '中高所得層', inc: 0.22, mpc: 0.78, ess: 0.42 },
  { k: '高所得層', inc: 0.24, mpc: 0.68, ess: 0.32 },
  { k: '富裕層', inc: 0.2, mpc: 0.5, ess: 0.2 },
];
export function stepHouseholds(c: CountryState, m: MacroExt) {
  // 必需品は消費の乖離に弱く反応、裁量的支出は強く反応（物価高の実質所得の目減りは裁量的支出に集中）
  const squeeze = Math.max(0, c.infl - c.inflExp);
  m.ess += ((m.cD * 0.35 - squeeze * 0.2) - m.ess) * 0.05;
  m.disc += ((m.cD * 1.7 - squeeze * 1.2 + Math.log(Math.max(0.3, c.stkVal)) * 3) - m.disc) * 0.05;
}

/** 景気後退の確率（公開情報のみ：利回り曲線の傾き・景況指数・信用スプレッド・失業率の上昇）。0..1 */
export function recessionRisk(c: CountryState, m: MacroExt, pmiPub: number, unempChange: number): number {
  const slope = (m.yc[4] ?? 0) - (m.yc[0] ?? 0);
  const z = -1.6 - slope * 0.55 + (50 - pmiPub) * 0.12 + (m.spread - 2) * 0.35 + unempChange * 1.2;
  return 1 / (1 + Math.exp(-z));
}

export const isHome = (c: CountryState) => c.id === HOME;
