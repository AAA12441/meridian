// 投資信託・積立投資の保存データ
import type { CountryId } from '../wx/types';
import type { FundId } from './defs';

/** ファンドが保有する株式（株数は端数あり） */
export interface FundPos { id: string; sh: number }
/** 債券（国ごとの国債・社債の束）。v は円建ての時価、y は前日の利回り（%） */
export interface FundBond { c: CountryId; corp: boolean; v: number; y: number; fx: number; def?: number }

export interface FundState {
  id: FundId;
  /** 設定日 */
  start: number;
  /** 発行済み口数 */
  units: number;
  /** 現金（円）。信託報酬の未払分で一時的にマイナスになることがある */
  cash: number;
  /** 分配に回す未分配の収益（配当・利子）。分配型のみ */
  inc: number;
  pos: FundPos[];
  bonds?: FundBond[];
  /** 金（g） */
  gold?: number;
  /** バランス型：組入ファンドの口数 */
  sub?: { f: FundId; u: number }[];
  /** 前日の基準価額 */
  nav: number;
  /** 日々の基準価額 [日, 基準価額]（古いものは間引く） */
  hist: [number, number][];
  /** 純資産総額の月次記録 [日, 億円] */
  aum: [number, number][];
  lastReb: number;
  /** 組入銘柄の変更履歴 */
  changes: { d: number; add: string[]; del: string[]; note?: string }[];
  /** 分配の履歴（1口あたり円） */
  dists: { d: number; per: number }[];
  /** 累計（円） */
  feeTotal: number;
  incomeTotal: number;
}

export interface FundHolding {
  /** 保有口数（端数あり） */
  u: number;
  /** 取得原価の合計（円）。分配金の再投資分を含む（売却益の計算用） */
  cost: number;
  /** 現金から払い込んだ元本（円）。再投資した分配金は含まない */
  paid: number;
  /** 分配金の受け取り方 */
  dist: 'cash' | 'reinvest';
  /** 累計の分配金（税引後、円） */
  distTotal: number;
}

export type PlanFreq = 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'yearly' | 'custom' | 'payday';
/** 収入連動の対象（給与・賞与・副業は仕事・キャリアの入金） */
export type IncomeSrc = 'conv' | 'rent' | 'dividend' | 'salary' | 'bonus' | 'side';
export type PlanMode = 'fixed' | 'income' | 'cash' | 'surplus';
export type ShortRule = 'skip' | 'partial' | 'pause';
export interface PlanItem { t: 'fund' | 'stock'; id: string; w: number }

export interface Plan {
  id: number;
  name: string;
  enabled: boolean;
  mode: PlanMode;
  /** 固定金額（円） */
  amount: number;
  /** 収入連動・残高連動の割合（%） */
  pct: number;
  /** 収入連動に使う収入の種類 */
  incomeSrc: IncomeSrc[];
  /** 1回あたりの上限（円、0=なし） */
  cap: number;
  /** この金額は手元に残す（円） */
  minCash: number;
  freq: PlanFreq;
  /** 毎月・3か月ごと・毎年：月内の日（1〜20） */
  dom: number;
  /** 3か月ごと・毎年：何か月目か（0始まり） */
  mon: number;
  /** 毎週・隔週：曜日（0=月〜6=日） */
  wd: number;
  /** カスタム：何日ごと */
  every: number;
  start: number;
  /** 終了日（含む）。null は無期限 */
  end: number | null;
  items: PlanItem[];
  onShort: ShortRule;
  /** 目標配分に合わせて配分を調整する */
  useTarget: boolean;
  /** 目標資産額（この積立で買った資産の評価額、0=なし） */
  goal: number;
  goalHit?: number;
  /** 最後に実行した日（同じ日の二重実行を防ぐ） */
  lastDay: number;
  /** 収入連動の基準（前回実行時の累計収入） */
  incBase: number;
  /** 累計 */
  invested: number;
  runs: number;
  created: number;
}

export interface PlanRun {
  /** 実行 ID（プランID@日） */
  key: string;
  plan: number;
  d: number;
  want: number;
  amt: number;
  status: 'ok' | 'partial' | 'skip' | 'paused' | 'fail';
  reason?: string;
  items: { t: 'fund' | 'stock'; id: string; amt: number; q: number }[];
}

export interface FundTrade { d: number; tick: number; f: string; t: 'fund' | 'stock'; side: 'buy' | 'sell'; q: number; px: number; amt: number; src: 'manual' | 'plan' | 'reinvest'; plan?: number; pl?: number }

/** 目標資産配分（%） */
export interface TargetAlloc { stockFund: number; stock: number; bond: number; estate: number; gold: number; cash: number }

export interface FundsState {
  v: 1;
  funds: Record<string, FundState>;
  hold: Record<string, FundHolding>;
  plans: Plan[];
  runs: PlanRun[];
  trades: FundTrade[];
  distLog: { d: number; f: string; u: number; per: number; gross: number; net: number; mode: 'cash' | 'reinvest' }[];
  target: TargetAlloc & { on: boolean };
  /** 収入の累計（積立の収入連動用） */
  income: { conv: number; rent: number; dividend: number; salary: number; bonus: number; side: number };
  /** 積立で買った資産の元本（円）と分配金の累計 */
  planPrincipal: number;
  nextPlanId: number;
  /** 資産推移 [日, 投信評価額, 累計投資元本] */
  track: [number, number, number][];
  /** v12.4：お気に入りのファンド */
  fav?: string[];
  /** v12.4：ファンドごとの実現損益の累計（円・税引前）。全部売っても残る */
  realized?: Record<string, number>;
}
