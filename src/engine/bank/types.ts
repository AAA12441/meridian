// 銀行・金融システム（v27・セーブ v33）の状態。s.bank に保存する
import type { CountryId } from '../wx/types';
import type { BankKind, BankStatus, BRating, DepKind, LoanKind } from './data';

/** NPC 銀行（独立した企業として経営する）。金額は円（海外銀行も円換算） */
export interface NpcBank {
  id: string;
  name: string;
  kind: BankKind;
  cty: CountryId;
  status: BankStatus;
  /** 貸借対照表 */
  assets: number;
  deposits: number;
  loans: number;
  bonds: number;
  liquid: number;
  equity: number;
  /** 不良債権（残高）と貸倒引当金 */
  npl: number;
  allow: number;
  /** 今月の損益（集計中） */
  cur: BankPL;
  /** 直近12か月の損益の合計 */
  ttm: BankPL;
  /** 月次の記録（最大60か月） */
  hist: { m: number; car: number; nplR: number; net: number; dep: number; loan: number; r: BRating }[];
  /** 自己資本比率（%）・不良債権比率（%）・格付け・健全度 0〜100 */
  car: number;
  nplR: number;
  rating: BRating;
  health: number;
  /** 経営の積極性（1＝標準。経営判断で変わる） */
  risk: number;
  /** 直近の預金の流出（年率%。取り付け騒ぎで大きくなる） */
  outflow: number;
  /** 資本注入を受けた額（公的資金）と日 */
  bail: number;
  bailDay?: number;
  /** 中央銀行から緊急の資金供給を受けた日 */
  lolrDay?: number;
  /** 状態が変わった日 */
  since: number;
  /** 合併・破綻の後に口座を引き継いだ銀行 */
  to?: string;
  /** 前回の保有国債の評価に使った利回り（%） */
  y5: number;
}
export interface BankPL { ii: number; ie: number; fee: number; opex: number; credit: number; mtm: number; net: number }

/** プレイヤーの預金（円の普通・定期、外貨） */
export interface Deposit {
  id: number;
  bank: string;
  kind: DepKind;
  /** 外貨預金の国（通貨）。円の預金は undefined */
  ccy?: CountryId;
  /** 残高（円。外貨預金は外貨建て） */
  bal: number;
  /** 年利（%。普通預金は毎月見直し、定期は固定） */
  rate: number;
  /** 期間（か月。普通は0） */
  term: number;
  start: number;
  /** 満期日（定期） */
  due?: number;
  /** 満期に自動で継続する（元本継続型） */
  roll?: boolean;
  /** 未払いの経過利息（税引前。普通預金・外貨普通は毎日積み上げて月初に支払う） */
  ai: number;
  /** これまでに受け取った利息（税引後・円。外貨は外貨建て） */
  got: number;
  /** 外貨預金の預け入れたときの平均の為替（円） */
  fx0?: number;
}

/** プレイヤーの個人向けローン（不動産ローンは estate 側） */
export interface PLoan {
  id: number;
  bank: string;
  kind: LoanKind;
  /** 固定金利・変動金利 */
  rtype: 'fixed' | 'variable';
  /** 元利均等・元金均等（カードローンは残高スライド） */
  method: 'annuity' | 'principal' | 'revolving';
  rate: number;
  /** 変動金利の上乗せ（政策金利＋spr） */
  spr: number;
  principal: number;
  bal: number;
  months: number;
  paid: number;
  /** 毎月の返済額（元利均等）・毎月の元金（元金均等） */
  pay: number;
  /** カードローンの限度額 */
  limit?: number;
  start: number;
  /** 延滞額（元金＋利息＋遅延損害金）と連続延滞の回数 */
  overdue: number;
  /** 延滞額のうち元金の分 */
  ovp?: number;
  missed: number;
  /** 債務不履行（期限の利益の喪失）になった日 */
  defaulted?: number;
  paidInt: number;
  paidPrin: number;
  /** 未払いの経過利息（毎日積み上げる） */
  ai: number;
  /** 次の返済日 */
  next: number;
  /** 目的（教育ローンの学校名など） */
  memo?: string;
}

export type CreditEvKind = 'late' | 'default' | 'payoff' | 'estate' | 'card';
export interface CreditEv { d: number; k: CreditEvKind; pts: number; t: string }

export interface BankTx { d: number; t: string; a: number; bank?: string; k: 'dep' | 'wd' | 'int' | 'loan' | 'pay' | 'fee' | 'ins' | 'loss' | 'fx' }

export interface BankState {
  v: 1;
  rs: [number, number, number, number];
  lastDay: number;
  lastMonth: number;
  nid: number;
  newsSeq: number;
  banks: NpcBank[];
  dep: Deposit[];
  loans: PLoan[];
  credit: {
    score: number;
    hist: { d: number; v: number }[];
    ev: CreditEv[];
    /** 期日どおりに返済した回数（不動産ローンを含まない） */
    onTime: number;
    /** 不動産側の信用スコアに最後に書いた値（差分を不動産の返済履歴として取り込む） */
    estSeen: number;
    /** 前回の内訳（変化の理由の表示用） */
    last: Record<string, number>;
    /** 前回の変化の理由 */
    why: { d: number; diff: number; items: { label: string; diff: number }[] } | null;
  };
  log: BankTx[];
  /** 月次の記録（預金・借入・信用スコア。最大120か月） */
  hist: { m: number; dep: number; debt: number; score: number }[];
  totals: { intGot: number; intPaid: number; fees: number; insured: number; lost: number; fxGain: number };
  /** 破綻・合併・公的資金の記録 */
  events: { d: number; bank: string; kind: 'fail' | 'merge' | 'bail' | 'run' | 'lolr' | 'new'; t: string }[];
  /** 国ごとの最後の破綻の日（連鎖破綻を防ぐ） */
  lastFail: Partial<Record<CountryId, number>>;
}
