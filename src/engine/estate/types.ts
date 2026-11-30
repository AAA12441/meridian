// 不動産投資の状態（JSONで保存する：数値・文字列・配列・プレーンオブジェクトのみ）
import type { BankId, DemandSrc, RegionId, RenoId, TypeId } from './data';

export interface RegionEvent { day: number; region: RegionId; kind: string; title: string; tone: 'pos' | 'neg' | 'neu' }

export interface RegionState {
  id: RegionId;
  pop: number; pop0: number;
  popGrowth: number;       // 年率%
  land: number;            // 地価指数
  safety: number; transit: number; redev: number;
  growthAdj: number;       // 経済成長率の地域補正（イベントで変化）
  supply: number;          // 物件供給量指数
  dm: Record<DemandSrc, number>;   // イベントによる需要の補正（ゆっくり1に戻る）
  tmp: { src: DemandSrc; mult: number; until: number }[]; // 期間限定の需要（観光ブームなど）
  shock: number;           // 未消化の地価ショック（対数）
  hist: { d: number; land: number; vac: number }[];  // 月1点
}

export interface MonthPL {
  m: number;               // 月番号（day/20）
  rent: number; mgmt: number; repair: number; tax: number; other: number; ad: number; extra: number;
  interest: number; principal: number; capex: number;
  occ: number;             // 月末の入居率
  value: number;           // 月末の評価額合計
  debt: number;            // 月末のローン残高
}

export interface OwnedInfo {
  buyDay: number;
  buyPrice: number;
  buyCosts: number;        // 購入諸費用
  capex: number;           // リフォーム費用の累計
  loanId?: number;
  sale?: { ask: number; since: number };
  acc: number;             // 今月の家賃の未収（日割りで積み上げ・月末に受け取り）
  cur: { rent: number; out: number; in: number; renew: number };
  pl: { m: number; rent: number; exp: number }[];   // 物件ごとの月次収支（最大24か月）
  cum: { rent: number; exp: number };
}

export interface Prop {
  id: number;
  name: string;
  region: RegionId;
  type: TypeId;
  seed: number;
  units: number;
  area: number;            // 延床面積（㎡）
  built: number;           // 竣工日（ゲーム内日。マイナス可）
  age0: number;            // 生成時の築年数
  value: number;           // 評価額（円）
  value0: number;
  land0: number;
  cond0: number;
  capPrem: number;         // 物件固有の還元利回り
  rentBase: number;        // 生成時の家賃相場（1ユニット・月額）
  dem0: number;            // 生成時の需要指数
  cpi0: number;
  occ: number;             // 入居ユニット数（ホテルは稼働室数）
  cond: number;            // 状態 0〜100
  rentLevel: number;       // 家賃水準（相場=1.0、0.8〜1.3）
  renos: { id: RenoId; day: number; until: number; cost: number }[];
  ad?: { until: number; mult: number; level: number };
  hist: { d: number; v: number }[];
  ask: number;             // 販売価格（市場）
  listedDay: number;
  expires: number;
  owned?: OwnedInfo;
}

export interface Loan {
  id: number;
  propId: number;
  propName: string;
  bank: BankId;
  kind: 'fixed' | 'variable';
  spread: number;          // 変動金利の上乗せ（政策金利＋spread）
  rate: number;            // 現在の年利%
  principal: number;
  balance: number;
  months: number;          // 総返済回数
  paidMonths: number;
  payment: number;         // 毎月の返済額
  overdue: number;         // 延滞額
  pendingPrin: number;     // 延滞分に含まれる元金
  missed: number;          // 連続延滞回数
  startDay: number;
  paidInterest: number;
  paidPrincipal: number;
}

export interface SaleRec {
  id: number; propId: number; name: string; type: TypeId; region: RegionId; day: number;
  kind: 'instant' | 'listing' | 'auction';
  price: number; broker: number; tax: number; payoff: number; net: number;
  cost: number;            // 取得費（購入価格＋諸費用＋リフォーム）
  gain: number;            // 売却損益（税引後）
  holdDays: number;
}

export interface EstateState {
  v: number;
  /** 不動産市場専用の乱数の状態 */
  rngState?: [number, number, number, number];
  lastDay: number;
  nextId: number;
  cpi: number;             // 家賃の物価指数
  capAdj: number;          // 市場全体の還元利回り補正
  boost: Partial<Record<DemandSrc, number>>; // 経済ニュースによる全体需要の補正
  regions: RegionState[];
  market: Prop[];
  owned: Prop[];
  loans: Loan[];
  score: number;           // 信用スコア 300〜850
  scoreHist: { d: number; v: number }[];
  months: MonthPL[];       // 全体の月次収支（最大120か月）
  cur: MonthPL;            // 今月の集計中
  sales: SaleRec[];
  events: RegionEvent[];
  nextEvent: number;
  lastNews: number;
  shortfall: number;       // 競売で回収しきれなかった残債
  unpaid: number;          // 現金不足で払えなかった経費
  stats: { rent: number; opex: number; interest: number; realized: number; bought: number; sold: number; auctions: number; renewals: number };
}
