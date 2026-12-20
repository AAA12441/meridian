// 政党・公約・選挙と経済（v41・セーブ v44）の状態。s.wx.pol.ag
// ・政党の理念（Party.p）、選挙ごとの公約（Pledge）、連立合意（Deal）、政府の施策（Measure）、施行中の制度の水準（lv）を別の状態として持つ。
//   党の理念や pc.pol が変わっただけでは税率・法律は変わらない（施策が法案・予算・行政の手続きを通って初めて変わる）。
// ・公約 → 連立合意 → 予算 → 法案（既存の Law）→ 施行 → 効果 → 評価 → 改廃 を id でつなぐ。
// ・乱数は ag.rs（政治・世界経済・メインの乱数列は使わない）。日はゲーム内の日（1年240日）。
import type { GovKind } from '../types';

/** 施策の手段：法律・予算・行政措置・規制当局の決定・中央銀行（政府は決められない） */
export type Tool = 'law' | 'budget' | 'exec' | 'reg' | 'cb';
/** 財源：増税・他の歳出削減・国債・基金の取り崩し・示されていない・（それ自体が増収） */
export type Fund = 'tax' | 'cut' | 'bond' | 'fund' | 'none' | 'rev';
/** 進み具合：未着手・協議中・合意・審議中・成立（未施行）・部分実施・実施・否決・撤回・失効 */
export type MStage = 'none' | 'talk' | 'agreed' | 'bill' | 'passed' | 'partial' | 'done' | 'failed' | 'withdrawn' | 'lapsed';
export type DealMode = 'adopt' | 'shrink' | 'limit' | 'defer' | 'drop';

/** 公約の版（発表時の版を残し、修正は版を足す） */
export interface PVer { d: number; val: number; dur: number; cost: number; fund: Fund; why: string }

export interface Pledge {
  id: number;
  iso: string;
  party: string;
  /** 選挙の鍵（国:種類:予定日）と、行われた選挙の記録 id */
  e: string; el?: number;
  /** 政策 id（catalog.ts の P01〜P31） */
  pk: string;
  /** 優先度 1 最優先〜3。top：争点の上位。red：譲れない政策 */
  prio: 1 | 2 | 3; top?: boolean; red?: boolean;
  /** 現行値・目標値（単位は catalog）・開始（政権発足からの日数）・期間（日。0 は恒久） */
  cur: number; val: number; start: number; dur: number;
  /** 年間の財政への影響（GDP比%。＋＝支出増・税収減）と財源 */
  cost: number; fund: Fund;
  /** 実現の見込み（財源の明確さ・過去の履行実績・党の結束から。0〜1） */
  cred: number;
  /** real：実在政党の公式公約（開発時に原文を確認したもの。現在は収録なし）／gen：ゲーム内で作った公約 */
  src: 'real' | 'gen';
  vers: PVer[];
  d: number;
}

export interface DealItem { pl: number; pk: string; who: string; mode: DealMode; val: number; dur: number; start: number }
export interface Deal {
  id: number; iso: string; d: number;
  gov: string[]; kind: GovKind; support: string[];
  items: DealItem[];
  /** 閣僚の配分（政党 → ポスト数）と担当分野 */
  posts: Record<string, number>; port: Record<string, string>;
  /** 各党の譲れない条件（政策 id） */
  red: string[];
  note: string;
}

/** 長期の契約（公共工事・調達など）の帳簿（GDP比%×年。国の会計と企業の受注の両方に使う） */
export interface Contract { total: number; spent: number; cancel: number; fee: number; asset: number }

export interface Measure {
  id: number; iso: string; pk: string;
  /** 由来：公約・連立合意・指導部の方針・前政権の施策の改廃・見直し */
  src: 'pledge' | 'deal' | 'leader' | 'repeal' | 'review';
  pl?: number; deal?: number;
  /** 改廃の対象（法案 id） */
  tg?: number; part?: number;
  party: string[];
  val: number; dur: number;
  /** 作った日・開始できる最も早い日 */
  d0: number; from: number;
  /** 法案（既存の Law の id）・施行日・終了日 */
  law?: number; de?: number; du?: number;
  st: MStage;
  /** 実施した値（修正で縮小した場合は小さい） */
  done?: number;
  cost: number; fund: Fund;
  /** 予算で確保できた割合（0〜1。未編成は undefined） */
  got?: number;
  prio: number;
  /** 需要の効果の内訳（生産・輸入・物価。合計1） */
  dec?: { out: number; imp: number; px: number };
  ctr?: Contract;
  /** 中央銀行に委ねた（政府は金利を決めない） */
  cb?: 'indep' | 'press';
  ev: [number, string][];
  /** 案件の鍵（市場の予想・ニュース・SNS と共通） */
  key: string;
}

/** 施行中の制度の水準（税率など）：基準値＋施策ごとの差。施策の終了ではその施策の差だけを外す */
export interface LvlEntry { base: number; by: { m: number; v: number }[] }

export interface Budget { y: number; d: number; ok: boolean; room: number; newDebt: number; items: { m: number; req: number; got: number; fund: Fund }[]; note: string }

/** 指導者の8つの優先分野（catalog.ts の AX8） */
export type LeadMode = 'keep' | 'fix' | 'inherit' | 'gradual' | 'shift' | 'collective' | 'acting';
export interface LeaderPlan {
  /** 指導者の人物 id（不明は null）・就任日・代行か */
  p: number | null; d: number; ac?: boolean;
  v: number[]; prev: number[];
  mode: LeadMode;
  steps: { k: 'speech' | 'staff' | 'plan' | 'budget' | 'local'; d: number; done: boolean }[];
  kept: number[]; changed: number[];
  /** 次の決定機関と予定日 */
  next: { body: string; d: number } | null;
  /** 部分的な再緩和を1回だけ */
  reease?: boolean;
}

/** 国ごとの集計 */
export interface CtyAg {
  /** 価格水準・名目所得の指数（開始＝100）と政権発足時の値 */
  P: number; W: number; P0: number; W0: number; g0: number;
  /** 価格水準の上昇の内訳（累積・ポイント）：世界の要因・前政権からの引継ぎ・現政権の期間の国内要因 */
  dw: number; dp: number; dc: number;
  /** 家計の実績の評価（-10〜10）と、その内訳 */
  hh: number;
  /** 争点の重み（catalog の Issue） */
  sal: Record<string, number>;
  /** 市場の予想（案件の鍵 → 規模×確率×割引） */
  ex: Record<string, number>;
  lv: Record<string, LvlEntry>;
  /** 公約を作った選挙の鍵と、その選挙の予定日 */
  ek?: string; ekd?: number;
  /** 政党ごとの公約による支持の押し上げ（週次に計算。画面用に保存） */
  sh?: Record<string, number>;
  lead?: LeaderPlan;
  /** 一党制：直近の党大会の予定日（変わったら党大会が開かれた） */
  cg?: number | null;
  bud?: Budget;
  /** 国の会計（GDP比%の累積）：施策の費用・国債・解約費・完成した資産 */
  fis: { cost: number; debt: number; fee: number; asset: number; tax: number; cut: number };
  /** 公約の評価（直近の選挙）：政党 → [約束の履行, 生活の実績] */
  evl?: Record<string, [number, number]>;
}

export interface AgState {
  v: 1;
  rs: [number, number, number, number];
  nid: number;
  /** 導入した日（これより前の選挙の公約は「導入前のため記録なし」） */
  since: number;
  last: number;
  pl: Pledge[];
  deals: Deal[];
  ms: Measure[];
  c: Record<string, CtyAg>;
  /** 政党の公約の実績（作った数・実施・一部・不履行） */
  rec: Record<string, { made: number; kept: number; part: number; broke: number }>;
  /** 世界の物価（中央値）の推移の最新 */
  wInf: number;
}
