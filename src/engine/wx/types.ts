// 世界経済エンジンの型定義。UI に依存しない。
import type { MacroExt } from './macro';
// 金額の単位：特記がない限り「基準通貨（瑞穂円）」。為替 fx[c] は「現地通貨1単位＝何円か」。

export type CountryId =
  | 'mizuho' | 'armelia' | 'huaron' | 'eisen' | 'albion' | 'lumiere' | 'indra' | 'hanseong' | 'suikai' | 'volga'
  | 'alzahra' | 'ocia' | 'maplia' | 'verde' | 'meridia' | 'hekinan' | 'nusalia' | 'alpina' | 'nederia' | 'norvia'
  | 'kalahari' | 'aztelia';

export type CommodityId =
  | 'gold' | 'silver' | 'copper' | 'crude' | 'natgas' | 'uranium' | 'lithium' | 'ironore' | 'wheat' | 'coffee' | 'rice'
  | 'coal' | 'rareearth';

export type IndustryId =
  | 'ai' | 'chipdesign' | 'foundry' | 'semiequip' | 'memory' | 'datacenter' | 'cloud' | 'software' | 'network' | 'optical'
  | 'cyber' | 'robotics' | 'auto' | 'ev' | 'space' | 'aero' | 'defense' | 'power' | 'nuclear' | 'oilgas' | 'renew'
  | 'mining' | 'agri' | 'foodmfg' | 'beverage' | 'pharma' | 'biotech' | 'bank' | 'insurance' | 'realestate'
  | 'construction' | 'logistics' | 'shipping' | 'retail' | 'conv' | 'restaurant' | 'hotel' | 'entertainment';

/** 貿易品目 */
export type TradeCat =
  | 'crude' | 'natgas' | 'coal' | 'uranium' | 'ironore' | 'copper' | 'gold' | 'lithium' | 'rareearth' | 'wheat' | 'rice'
  | 'coffee' | 'food' | 'semis' | 'electronics' | 'autos' | 'machinery' | 'pharma';

/** 景気局面（9段階） */
export type Phase = 'recovery' | 'expansion' | 'boom' | 'overheat' | 'bubble' | 'slowdown' | 'recession' | 'depression' | 'crisis';

/** 産業サイクル（7段階） */
export type IndStage = 'birth' | 'growth' | 'surge' | 'mature' | 'glut' | 'decline' | 'regrowth';

export type NewsCat = 'world' | 'policy' | 'stocks' | 'fx' | 'commodity' | 'earnings' | 'tech' | 'realestate' | 'retail' | 'trade' | 'govt' | 'crisis';

/** 四半期ごとの記録（グラフ用） */
export interface CountryPoint {
  d: number;        // 日
  gdp: number;      // 名目GDP（兆円）
  g: number;        // 実質成長率（前年比%）
  inf: number;      // インフレ率（%）
  rate: number;     // 政策金利（%）
  u: number;        // 失業率（%）
  fx: number;       // 為替（円／現地通貨）
  stk: number;      // 株価指数
  hpi: number;      // 不動産価格指数
  pop: number;      // 人口（百万人）
}

export interface CountryState {
  id: CountryId;
  // 実体経済
  pop: number;              // 百万人
  popG: number;             // 人口増加率（年率%）
  y: number;                // 実質GDP指数（初期=100）
  pLvl: number;             // GDPデフレーター（初期=1）
  gdp0: number;             // 初期名目GDP（兆・現地通貨換算前の円）
  pot: number;              // 潜在成長率（年率%）
  gap: number;              // 需給ギャップ（%）
  gapV: number;             // ギャップの変化速度（景気循環の慣性）
  growth: number;           // 実質GDP成長率（年率%・直近）
  shares: { c: number; i: number; g: number; x: number; m: number }; // GDP構成比
  prod: number;             // 生産性指数
  tech: number;             // 技術力 0..100
  // 物価・雇用
  infl: number;             // インフレ率（前年比%）
  inflExp: number;          // 期待インフレ率
  cpi: number;              // 消費者物価指数
  ppi: number;              // 生産者物価指数
  unemp: number;            // 失業率
  nairu: number;
  wage: number;             // 平均所得（年・千円換算前の現地指数）
  // 金融政策
  rate: number;             // 政策金利
  rateEff: number;          // 実体経済に効いている金利（時間差）
  qe: number;               // 中央銀行の資産（GDP比%）
  cbStance: 'hike' | 'cut' | 'hold' | 'qe' | 'qt' | 'emergency';
  nextMeeting: number;
  consensus: number | null; // 次回会合の市場予想（変更幅）
  // 財政
  debt: number;             // 政府債務（GDP比%）
  deficit: number;          // 財政収支（GDP比%、赤字は負）
  fiscal: number;           // 裁量的な財政刺激（GDP比%、正=拡張）
  tariff: number;           // 平均関税率（%）
  // 対外
  exports: number;          // 年率換算（兆円）
  imports: number;
  tb: number;               // 貿易収支（兆円・年率）
  reserves: number;         // 外貨準備（兆円）
  partners: { id: CountryId; v: number }[];
  mix: Partial<Record<TradeCat, number>>; // 輸出構成（兆円）
  mixM: Partial<Record<TradeCat, number>>; // 輸入構成
  // 市場
  fx: number;               // 円／現地通貨
  fxPrev: number;           // 前日の為替
  fxPpp: number;            // 購買力平価の目安
  stk: number;              // 株価指数（現地通貨建て）
  stkPrev: number;
  stkVal: number;           // バリュエーション（PER倍率の相対値、1=平常）
  stkE?: number;            // 利益の指数（株価指数＝利益×評価）
  stkRet: number;           // 直近ティックの株価指数の対数変化（企業株価の共通要因）
  stkHigh: number;
  hpi: number;              // 不動産価格指数
  hpiMom: number;           // 不動産のモメンタム
  conf: number;             // 消費者信頼感（0..100）
  pmi: number;              // 製造業景況指数（50が境目）
  senti: number;            // 市場センチメント -1..1
  stress: number;           // 金融ストレス 0..1
  rating: number;           // 信用格付け（0=AAA … 9=D）
  // 景気
  phase: Phase;
  phaseDays: number;
  // NPC（集約）
  retail: number;           // 個人投資家の強気度 -1..1
  inst: number;             // 機関投資家のリスク選好 -1..1
  foreign: number;          // 海外資金の流入（-1..1）
  credit: number;           // 銀行の貸出態度 -1..1
  tourism: number;          // 観光需要（1=平常）
  // 政策
  policies: PolicyInst[];
  hist: CountryPoint[];
  /** 前年同期の値（前年比の計算用） */
  yLag: number[];
  cpiLag: number[];
  /** v12：支出面のGDP・銀行・物価の内訳・利回り曲線・人口構成・財政の内訳（旧セーブには ensureMacro で補う） */
  mx?: MacroExt;
}

export interface CommodityState {
  id: CommodityId;
  price: number;            // 国際価格（アルム建て）
  prev: number;             // 前日終値
  base: number;             // 初期価格
  cost: number;             // 限界生産コスト
  supply: number;           // 生産能力（相対）
  demand: number;           // 需要（相対）
  inv: number;              // 在庫（需要の何日分か）
  shock: number;            // 供給ショック（%・減衰）
  hist: { d: number; p: number }[];
}

export interface IndustryState {
  id: IndustryId;
  stage: IndStage;
  stageDays: number;
  size: number;             // 産業規模（兆円）
  dem: number;              // 需要指数
  cap: number;              // 供給能力
  inv: number;              // 在庫水準（1=適正）
  price: number;            // 製品価格指数
  margin: number;           // 平均営業利益率
  capex: number;            // 設備投資（売上比）
  pipe: number[];           // 建設中の設備（数か月後に供給能力になる）
  trend: number;            // 構造的な需要成長率（年率）
  g: number;                // 需要成長率（年率・直近）
  val: number;              // 市場評価（PER倍率の相対値）
  ret: number;              // 直近の業界株価要因（日次対数）
  pull: number;             // 下流からの需要の引き（減衰つき）
  shock: number;            // イベントによる需要ショック（%）
  hist: { d: number; g: number; m: number; p: number; u: number }[];
}

export type PolicyKind =
  | 'infra' | 'taxcut' | 'taxhike' | 'subsidy' | 'chips' | 'green' | 'housing' | 'stimulus'
  | 'tariff' | 'exportban' | 'austerity' | 'rescue';

export interface PolicyInst {
  kind: PolicyKind;
  start: number;
  end: number;
  size: number;             // GDP比%（関税は%ポイント）
  target?: CountryId;       // 関税・輸出規制の相手国
  ind?: IndustryId;
  /** v30：政治の法案から登録したもの（法案の番号。終了時に取り除く） */
  law?: number;
}

/** 発生中の世界経済イベント */
export interface WxEvent {
  id: number;
  def: string;
  name: string;
  day: number;
  country: CountryId | null;       // 発生国家（世界全体なら null）
  cause: string;
  countries: CountryId[];           // 影響対象国家
  companies: string[];              // 影響対象企業
  inds: IndustryId[];               // 影響対象産業
  comms: CommodityId[];             // 影響対象資源
  importance: 1 | 2 | 3;
  dir: 1 | -1;                      // 影響の方向（経済全体にとって）
  strength: number;                 // 影響の強さ 0..1
  duration: number;                 // 影響期間（日）
  spread: number;                   // 波及速度（1日あたりの浸透率）
  recovery: number;                 // 回復速度（1日あたりの減衰率）
  secondary: string[];              // 二次的影響（起こりうるイベント）
  endCond: string;                  // 終了条件
  level: number;                    // 現在の効き具合 0..1
  peak: boolean;                    // 最大まで浸透したか
  ended?: number;
  title?: string;
  body?: string;
  short?: string;
  long?: string;
  cat?: NewsCat;
}

export interface HistoryEntry { d: number; kind: 'crisis' | 'cycle' | 'country' | 'tech' | 'ipo' | 'bankrupt' | 'merger' | 'record' | 'bubble' | 'rate' | 'commodity' | 'policy' | 'event'; text: string; country?: CountryId; ind?: IndustryId; company?: string; tone: 'pos' | 'neg' | 'neu' }

export interface AnnualReport {
  year: number;
  day: number;
  worldGrowth: number;
  worldInfl: number;
  worldStock: number;       // 世界株価指数の年間騰落率（%）
  worldHousing: number;
  best: { id: CountryId; g: number }[];
  worst: { id: CountryId; g: number }[];
  indUp: { id: IndustryId; g: number }[];
  indDown: { id: IndustryId; g: number }[];
  topCaps: { id: string; name: string; cap: number }[];
  events: string[];
  player: {
    start: number; end: number; ret: number;        // 純資産と騰落率（%）
    real: number;                                   // インフレ調整後（%）
    homeInfl: number;
    stockRet: number;                               // 株式の損益（実現＋含み・円）
    bizProfit: number;                              // 事業（コンビニ）の年間損益
    estateProfit: number;
    benchmark: number;                              // 国内株価指数の騰落率（%）
  };
  summary: string;
}

export interface CalendarItem { d: number; kind: 'cb' | 'cpi' | 'gdp' | 'budget' | 'event'; country?: CountryId; title: string; forecast?: string; importance: 1 | 2 | 3 }

/** 公表された経済指標（内部の正確な値とは別。発表には遅れ・予想との差・改定がある） */
export type PubKey = 'gdp' | 'cpi' | 'core' | 'ppi' | 'unemp' | 'pmi' | 'retail' | 'tb';
export interface PubStat {
  v: number;              // 公表値
  d: number;              // 発表日
  fc: number | null;      // 市場予想
  prev: number | null;    // 前回値
  stage?: 'prelim' | 'revised' | 'final'; // GDP：速報値・改定値・確定値
  prelim?: number;        // GDP：速報値（改定・確定のときに比較用に残す）
}
export interface PubCountry {
  stats: Partial<Record<PubKey, PubStat>>;
  /** 直近の発表の記録（新しい順・最大40件） */
  log: { k: PubKey; d: number; v: number; fc: number | null; stage?: string }[];
  /** GDP：速報値の元になった内部値（改定・確定のときに使う。画面には出さない） */
  gdpTrue?: number;
  /** 次の発表の市場予想（発表の数日前に出る） */
  next: Partial<Record<PubKey, { d: number; fc: number }>>;
}

/** 経済アナリスト（公表された情報だけから予測する。予測は外れることがある） */
export interface AnalystFc { g: number; i: number; r: number; risk: number }
export interface Analyst {
  id: 'bull' | 'bear' | 'hawk' | 'growth' | 'long';
  made: number;
  fc: Partial<Record<CountryId, AnalystFc>> & { oil?: number };
  /** 1年前の予想（答え合わせ用） */
  past: { d: number; id: CountryId; g: number; i: number }[];
  /** 答え合わせの累計（成長率・インフレ率の平均絶対誤差の合計と件数） */
  err: { g: number; i: number; n: number };
}

export interface WxState {
  v: 1;
  rs: [number, number, number, number];
  scenario: string;
  last: number;                     // 最後に処理した日
  start: number;                    // 世界経済を開始した日
  countries: CountryState[];
  comms: CommodityState[];
  inds: IndustryState[];
  events: WxEvent[];                // 発生中＋直近に終わったもの
  eventLog: { id: number; def: string; day: number; country: CountryId | null; name: string }[];
  cooldown: Record<string, number>; // イベントごとの再発禁止期間（日）
  history: HistoryEntry[];
  reports: AnnualReport[];
  world: { stk: number; stkHigh: number; hist: { d: number; g: number; inf: number; rate: number; u: number; stk: number }[] };
  tension: number;                  // 地政学リスク 0..1
  yearStart: { day: number; net: number; homeCpi: number; stocks: number; biz: number; estate: number; stkW: number; hpiW: number; idxHome: number; caps: Record<string, number>; inds: Record<string, number>; y: Record<string, number> } | null;
  nextEventId: number;
  /** ショックテスト用：通常の確率的イベントを止める */
  quiet?: boolean;
  /** v12：公表された経済指標（国別） */
  pub?: Partial<Record<CountryId, PubCountry>>;
  /** v12：経済アナリストの見通し */
  analysts?: Analyst[];
  /** v18：追加の国・地域（177か国・地域の簡易シミュレーション・出来事・国際組織・年次の記録） */
  lite?: import('./world/lite').LiteState;
  /** v30：選挙・政党・政治（全199か国。独自の乱数） */
  pol?: import('../politics/types').PolState;
  /** v32：世界情勢（社会不安・外交・制裁・紛争・政権危機・復興） */
  geo?: import('./geopolitics/types').GeoState;
}
