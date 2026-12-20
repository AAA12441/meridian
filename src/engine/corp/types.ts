// 企業グループ・NPCの買収と連結・商品・供給網・技術の時代・国の興亡（v40・セーブ v43）の型。
// セーブに保存されるので、項目は追加だけにする（名前を変えない）。
// ・法人ID（E番号）は上場・上場廃止・改称・支配権の移動があっても変えない。銘柄の id（Company.id）は別に持つ。
// ・会計の正本：上場中の NPC は Company の財務（cash・debt・equity・revenue・margin）、未上場の NPC は Ent.p、
//   プレイヤーの会社は Firm。プレイヤー個人の持株は s.holdings が正本で、株主の台帳には入れない（読むだけ）。
import type { CountryId, IndustryId } from '../wx/types';
import type { SectorId } from '../types';

/** 経営方針：垂直統合・同業集約・多角化・技術獲得・海外進出・再建・独立堅持 */
export type Style = 'vert' | 'horiz' | 'divers' | 'tech' | 'global' | 'rebuild' | 'indep';
export const STYLE_NAME: Record<Style, string> = { vert: '垂直統合型', horiz: '同業集約型', divers: '多角化型', tech: '技術獲得型', global: '海外進出型', rebuild: '再建型', indep: '独立堅持型' };

/** 未上場の法人の財務（年間の売上・利益率・成長率と、残高） */
export interface PrivFin {
  rev: number; m: number; g: number;
  cash: number; debt: number; eq: number;
  /** 発行済株式数（未上場でも株数で持分を数える） */
  sh: number;
  emp: number;
}

export interface EntHist { d: number; t: string; k?: string }

export interface Ent {
  id: string;
  nm: string;
  /** 名前の履歴（投稿・沿革は当時の名前で残す） */
  names?: { d: number; nm: string }[];
  /** 上場中（または最後に上場していた）銘柄の id */
  cid?: string;
  /** プレイヤーの会社（Firm.id） */
  fid?: string;
  ind: IndustryId;
  sec: SectorId;
  cty: CountryId;
  born: number;
  st: 'active' | 'gone';
  /** 未上場の財務（上場中は Company の値を使う） */
  p?: PrivFin;
  style: Style;
  /** リスク許容度 0〜1 */
  risk: number;
  /** 次の点検日（月次）・次の戦略判断の日（四半期） */
  nm1: number; nq: number;
  /** 持株会社になった日 */
  hold?: number;
  /** 取得時の記録（連結：のれん＝取得価額−取得時の純資産×持分） */
  acq?: { d: number; cost: number; pct: number; na: number; gw: number; imp: number };
  /** 沿革（新しい順・最大30件） */
  hist: EntHist[];
  /** 公式アカウントを作った日（SNS） */
  off?: number;
  /** 直近の経営判断の結果（公開情報だけ。画面用） */
  last?: string;
  /** 連続赤字の四半期数・資金難の判定 */
  bad?: number;
  /** 終了の理由 */
  why?: string;
  /** 供給網・商品からの利益率・成長率の調整（月ごとに置き換える。積み上げない） */
  sadj?: number; padj?: number;
  /** 前月の商品の売上（成長率の調整の基準） */
  /** 子会社の名前に使う呼び名（設立した親から受け継ぐ） */
  br?: string;
  prev30?: number;
}

/** 株主の台帳の1行（保有者の法人 → 対象の法人） */
export interface Hold { sh: number; cost: number; d: number }

export type DealKind = 'tob' | 'buy' | 'sell' | 'minor';
export type DealStage = 'review' | 'public' | 'screen' | 'settle' | 'integrate' | 'done' | 'withdrawn' | 'lapsed' | 'blocked' | 'failed';
export const DEAL_STAGE_NAME: Record<DealStage, string> = {
  review: '検討中', public: '公表・応募期間', screen: '審査中', settle: '決済', integrate: '統合中', done: '完了', withdrawn: '撤回', lapsed: '不成立', blocked: '否決', failed: '統合失敗',
};
export const DEAL_KIND_NAME: Record<DealKind, string> = { tob: '公開買付け', buy: '相対取引（買収）', sell: '事業の売却', minor: '少数出資' };

export interface Deal {
  /** 案件ID（K番号。ニュース・SNS・取引明細・沿革がこの ID でつながる） */
  id: string;
  k: DealKind;
  buyer: string;
  tgt: string;
  /** 売り手（相対取引で株を売る法人） */
  seller?: string;
  /** 1株あたりの価格（円） */
  px: number;
  /** 取得を目指す株数（下限・上限） */
  min: number; max: number;
  st: DealStage;
  d0: number;
  /** 次の期日 */
  due: number;
  /** 拘束した買い手の資金（円） */
  esc: number;
  /** 借入で用意した額（不成立なら返す） */
  bor: number;
  /** 応募された株数・取得した株数 */
  got?: number;
  /** 対抗提案の案件ID */
  vs?: string;
  /** 公表した理由（公開情報） */
  why: string;
  /** 審査の結果 */
  rev?: { v: 'ok' | 'cond' | 'no'; why: string };
  /** 応募の締め切りで確定した応募（流通株の応募率・応募した法人）。決済はこれで行う */
  tq?: { rate: number; ents: { o: string; sh: number }[] };
  /** 決着の説明 */
  res?: string;
  /** プレイヤーの応募株数（拘束中） */
  pl?: number;
  /** 統合の費用・効果（統合の段階で使う） */
  syn?: number; cost?: number;
  log: { d: number; t: string }[];
  /** 取得前後の持株比率・資金（報告用） */
  rep?: { before: number; after: number; paid: number; buyerCash0: number; buyerCash1: number };
}

/** 供給契約（供給元 → 購入先） */
export interface Contract {
  id: string;
  from: string; to: string;
  /** 品目（世界経済の産業） */
  item: IndustryId;
  /** 年間の数量（相対単位）と単価（円） */
  qty: number; px: number;
  /** 固定価格（更新まで価格が変わらない）か、市場連動か */
  fixed: boolean;
  /** 開始・満期の日 */
  d0: number; end: number;
  /** 代替先（法人ID） */
  alt?: string;
  /** 在庫の日数（購入先の手元） */
  inv: number;
  /** 当期の不足率（0〜1）と、不足が続いた日数 */
  short: number; sd: number;
  /** 輸送経路（国→国） */
  route: [CountryId, CountryId];
  /** 支払条件（日） */
  pay: number;
  /** 公表済みか（他社の画面では公表済みだけ確定値、ほかは推定） */
  pub: boolean;
  /** 案件ID（提携・契約の発表） */
  k?: string;
}

export type ProdStage = 'dev' | 'intro' | 'grow' | 'mature' | 'decline' | 'ended' | 'failed';
export const PROD_STAGE_NAME: Record<ProdStage, string> = { dev: '開発中', intro: '導入期', grow: '成長期', mature: '成熟期', decline: '衰退期', ended: '終売', failed: '開発失敗' };

/** 商品（サービス業ではプラン・路線・作品・保険契約などに読み替える） */
export interface Product {
  id: string;
  /** 持ち主の法人 */
  own: string;
  /** プレイヤーの会社のときの会社 id（売上は会社の決算に入る） */
  fid?: string;
  nm: string;
  /** 業種（20業種の id） */
  ind: string;
  /** 対象層と販売国 */
  seg: 'mass' | 'premium' | 'value' | 'biz';
  ctys: CountryId[];
  /** 目標品質と実際の品質（0〜100）・価格（円／単位）・原価（円／単位） */
  tq: number; q: number; px: number; uc: number;
  /** 開発費（総額）・開発期間（日）・年間の広告費・供給能力（単位／年） */
  dev: number; days: number; ad: number; cap: number;
  /** 販路（0〜1。高いほど届く範囲が広い）・ブランド（法人ID のブランドを使うか独自か） */
  ch: number; brand: string;
  st: ProdStage;
  d0: number; launch?: number;
  /** 知名度・評判（0〜100）・在庫（単位）・世代 */
  aw: number; rep: number; inv: number; gen: number;
  /** 業種固有の判断（例：ホテルの客室単価の水準、鉄道の運行頻度）の値（0〜1） */
  lever: number;
  /** 直近30日の販売数・売上・粗利・返品、累計 */
  sold30: number; rev30: number; gp30: number; ret30: number;
  sold: number; revT: number; costT: number;
  /** 業種固有の指標（直近） */
  kpi: Record<string, number>;
  /** 回収・品質問題の残り日数 */
  recall?: number;
  /** 前の持ち主（買収で引き継いだ） */
  prev?: string;
  /** 案件ID（発売の発表） */
  k?: string;
  /** 開発の成否（乱数は開発開始時に1回） */
  ok?: boolean;
}

/** 技術の7分野 */
export type TechId = 'digital' | 'ai' | 'decarb' | 'auto' | 'space' | 'med' | 'fusion';
export const TECH_NAME: Record<TechId, string> = { digital: 'デジタル革新', ai: 'AI革命', decarb: '脱炭素', auto: '自動化', space: '宇宙開発', med: '次世代医療', fusion: '核融合' };
/** 段階：研究・実証・商用化・普及・成熟・陳腐化 */
export type TechStage = 0 | 1 | 2 | 3 | 4 | 5;
export const TECH_STAGE_NAME = ['研究', '実証', '商用化', '普及', '成熟', '陳腐化'] as const;

/** 国×分野の技術の状態 */
export interface TechCell {
  st: TechStage;
  /** 段階の中の進み具合（0〜1）・普及率（0〜1） */
  pr: number; ad: number;
  /** 停滞・失敗の日数 */
  stall: number;
  /** 段階に入った日 */
  d: number;
  /** 研究計画の強さ（国×分野ごとに1回だけ決める当たり外れ。0.35〜2） */
  k?: number;
}

/** 経済史の技術の記録 */
export interface TechEra {
  id: TechId;
  /** 発祥国（最初に商用化した国）と日 */
  origin?: CountryId; d?: number;
  /** 採用した企業（法人ID） */
  adopters: string[];
  /** 転機（日・文） */
  turns: { d: number; t: string; c?: CountryId }[];
}

/** 国の興亡の判定 */
export type NatTrend = 'rise' | 'stable' | 'stagnant' | 'decline' | 'crisis' | 'recover';
export const NAT_TREND_NAME: Record<NatTrend, string> = { rise: '台頭', stable: '安定', stagnant: '停滞', decline: '衰退', crisis: '財政危機', recover: '回復' };
export interface NatState {
  tr: NatTrend;
  /** 判定の点数（直近）と理由 */
  sc: number;
  why: string[];
  /** 変化の記録（新しい順） */
  log: { d: number; t: string }[];
  /** 判定した日 */
  d: number;
  /** 国の企業活動からの寄与（海外工場・雇用。年率％・上限つき） */
  fdi: number;
}

/** 経済連合 */
export interface Union {
  id: string;
  nm: string;
  /** 加盟国（詳しい国の内部 id） */
  mem: CountryId[];
  /** 域内関税の引き下げ（0〜1）・通貨統合の状態 */
  tariff: number;
  cur: 'none' | 'talks' | 'agreed' | 'delayed' | 'done';
  /** 統合の予定日・統合した日・換算の基準日 */
  curDay?: number;
  /** 出来事の記録 */
  log: { d: number; t: string }[];
}

export interface CorpStat {
  tob: number; tobOk: number; tobFail: number; blocked: number; cond: number; buy: number; sell: number; found: number; grand: number;
  hold: number; bank: number; integFail: number; minor: number; withdrawn: number; counter: number;
}

export interface CorpState {
  v: 1;
  /** 経営判断の乱数・決済（応募の集計・統合の成否）の乱数 */
  rs: number; ds: number;
  /** 法人・案件・契約・商品の通し番号 */
  ne: number; nk: number; nc: number; np: number;
  ents: Ent[];
  /** 銘柄 id → 法人ID */
  byCid: Record<string, string>;
  /** 株主の台帳：対象の法人ID → 保有者の法人ID → 保有 */
  own: Record<string, Record<string, Hold>>;
  deals: Deal[];
  /** 終わった案件（新しい順・上限あり） */
  past: Deal[];
  con: Contract[];
  prods: Product[];
  tech: Partial<Record<CountryId, Partial<Record<TechId, TechCell>>>>;
  era: TechEra[];
  nat: Partial<Record<CountryId, NatState>>;
  unions: Union[];
  stat: CorpStat;
  /** 処理した最後の日 */
  last: number;
  /** 開始した日（旧セーブはここから。過去の買収を作らない） */
  start: number;
  /** 日次の処理時間（ms・直近の平均） */
  ms?: number;
  /** 供給不足の波及（翌日以降に反映する待ち行列） */
  q: { d: number; ent: string; k: number; why: string }[];
}
