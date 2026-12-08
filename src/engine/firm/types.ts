// 起業・企業経営（v14）の型。セーブに保存されるので、項目は追加だけにする（名前を変えない）。
import type { CountryId, IndustryId as WxInd } from '../wx/types';
import type { SectorId } from '../types';

export type FirmIndId =
  // 小売・サービス
  | 'conv' | 'super' | 'drug' | 'ec' | 'restaurant' | 'hotel' | 'gym' | 'laundry' | 'parking' | 'care' | 'school'
  // IT・テクノロジー
  | 'sier' | 'ai' | 'game' | 'saas' | 'security' | 'telecom' | 'datacenter' | 'robot'
  // 製造・インフラ
  | 'semi' | 'parts' | 'auto' | 'food' | 'logistics' | 'construction' | 'devel' | 'solar' | 'power' | 'shipping' | 'airline' | 'space' | 'pharma'
  // 金融
  | 'bank' | 'securities' | 'insurance' | 'invest' | 'am'
  // 持株会社
  | 'holding';

export type FirmGroup = 'service' | 'tech' | 'industry' | 'finance' | 'holding';
export type Stage = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
export const STAGE_NAME = ['創業期', 'スタートアップ', '小規模企業', '中小企業', '中堅企業', '大企業', 'グローバル企業', '巨大企業グループ'] as const;

export type PolicyId = 'stable' | 'growth' | 'margin' | 'share' | 'rd' | 'dividend' | 'solid' | 'global' | 'ipo';
export type MarketSeg = 'growth' | 'standard' | 'prime';
export type HolderKind = 'player' | 'cofounder' | 'angel' | 'vc' | 'fund' | 'activist' | 'corp' | 'inst' | 'retail' | 'employee' | 'sponsor' | 'creditor' | 'parent';
/** 株主の投資方針：配当重視・成長重視・短期利益重視・長期安定・支配目的 */
export type HolderStyle = 'dividend' | 'growth' | 'short' | 'patient' | 'control';

/** 株主（非上場の段階から管理する） */
export interface Holder {
  id: number;
  kind: HolderKind;
  name: string;
  shares: number;
  style: HolderStyle;
  /** 取得額（円）と取得日 */
  cost: number;
  since: number;
  /** 親会社が自社グループの会社のときの会社id */
  firm?: string;
  /** 取締役の派遣（VC・スポンサー・親会社） */
  board?: boolean;
  /** VC：上場・売却を求める期限（日） */
  exitBy?: number;
  /** 満足度 0〜100（低いと要求・反対票が増える） */
  mood: number;
}

export interface Loan {
  id: number;
  kind: 'bank' | 'bond' | 'lbo' | 'restructured';
  bal: number;
  /** 年利（%） */
  rate: number;
  /** 毎月の元本返済（社債・一括返済は0） */
  pay: number;
  /** 満期の日（社債・一括返済） */
  due?: number;
  /** 代表者の個人保証 */
  guarantee?: boolean;
  /** 変動金利の上乗せ幅（政策金利＋この値。毎月見直す）。未設定は固定金利 */
  spr?: number;
  /** 既存のコンビニ事業の開業ローン（返済はコンビニ側で行う。残高だけを会社の負債に含める） */
  ext?: boolean;
  start: number;
  orig: number;
}

/** 事業セグメント（新規事業・海外事業も1つのセグメント） */
export interface Segment {
  id: number;
  ind: FirmIndId;
  /** 国（海外事業）。未設定は国内。v18：詳細22か国の内部 id か、追加の国・地域の ISO コード */
  cty?: string;
  /** v18：海外進出の方法（未設定は従来の現地法人と同じ計算） */
  mode?: import('./abroad').EntryMode;
  /** 稼働中の拠点（店舗・工場・開発チームなど）と、建設中の拠点 */
  units: number;
  building: { done: number; cost: number }[];
  /** 拠点の平均の稼働年数（日）：立ち上がりの計算用 */
  age: number;
  /** 顧客基盤（0〜。ソフトウェア・サービス型は顧客が積み上がる） */
  base: number;
  opened: number;
  /** 直近30日の売上と営業利益（不採算事業の判定・事業売却の評価） */
  rev30: number; op30: number;
  /** 拠点あたりの売上の倍率（買収した会社の事業規模を合わせる） */
  k?: number;
  /** v26：施設（種類・規模を選んで建てたもの）。古いセーブにはない */
  fac?: Facility[];
}

/** v26：施設1つ。建設時に決まった値（能力・人員・寿命など）を保存し、データ定義を変えても既存の施設は変わらない */
export interface Facility {
  id: number;
  /** 施設の種類（facdata.ts の id）・規模（0小 1中 2大）・技術水準（0標準 1最新鋭）・建設地（国内の都市名か国の id） */
  def: string; size: 0 | 1 | 2; tech: 0 | 1; loc: string;
  /** 建設中・稼働中・休止中 */
  st: 'build' | 'run' | 'idle';
  start: number;
  /** 完成（稼働開始）の日。稼働後は立ち上がりの起点 */
  done: number;
  /** 取得原価：土地（減価償却しない）・建物（設計・開業準備を含む）・設備 */
  land: number; bld: number; eq: number;
  /** 帳簿価額（建物・設備） */
  bldBook: number; eqBook: number;
  /** 取得時の地価の水準（売却額の計算） */
  li: number;
  /** 設備の状態 0〜100（老朽化。低いと能力が落ち、維持費が増える） */
  cond: number;
  /** 能力（拠点何個分）・必要人員・維持費（拠点の固定費の何個分）・立ち上がりの日数・耐用年数（建物・設備）・地域の需要と賃金の倍率 */
  cap: number; staff: number; fixU: number; ramp: number; lifeB: number; lifeE: number; locDem: number; locWage: number;
  /** 売上総利益率の調整・能力あたりの売上の倍率 */
  gmAdj: number; revK: number;
  /** 効率化の効果（粗利率・売上・人員の削減・効果の及ぶ規模）と、品質の目標の上乗せ */
  eff?: { gm: number; rev: number; cut: number; cov: number };
  q?: number;
  /** 累計：投資額・売上・営業利益（減価償却後）・回収額（営業利益＋減価償却） */
  spent: number; cumRev: number; cumOp: number; cumCf: number;
  /** 直近30日の売上・営業利益と稼働率 */
  rev30: number; op30: number; util: number;
  /** 投資を決めたときの見込み（月間の売上・営業利益・回収年数・初期投資） */
  plan: { rev: number; op: number; pay: number; total: number };
  /** 増設の工事（完成すると規模が上がる）・改修の完了日 */
  up?: { size: 0 | 1 | 2; done: number; cost: number; from?: number };
  /** 改修の開始日（進み具合の表示用） */
  renoFrom?: number;
  reno?: number;
}

export interface Manager {
  id: number;
  name: string;
  role: 'ceo' | 'coo' | 'cfo' | 'cto' | 'cmo';
  ability: number;
  /** 年俸（円） */
  pay: number;
  spec: 'growth' | 'cost' | 'finance' | 'tech' | 'sales' | 'global' | 'governance';
  /** リスク許容度 0〜1 */
  risk: number;
  /** 忠誠度 0〜100 */
  loyalty: number;
  since: number;
}

/** 期間の損益・キャッシュフローの記録（日次を月・年に集計） */
export interface Period {
  d: number;
  rev: number; cogs: number;
  /** 販管費の内訳 */
  labor: number; fixed: number; ads: number; rd: number; dep: number; other: number;
  /** 営業外：支払利息・受取利息・持分投資の評価損益など */
  intExp: number; intInc: number;
  /** 特別損益（事業売却・減損・リストラ費用・訴訟） */
  extra: number;
  tax: number;
  /** キャッシュフロー：設備投資・運転資本の増減・配当・自社株買い・資金調達 */
  capex: number; dWc: number; div: number; buyback: number; raised: number; borrowed: number; repaid: number;
  /** グループ内の売上（連結で消去する）・子会社からの受取配当（連結で消去する） */
  intra: number; sdiv: number;
  /** 役員報酬（labor の内数） */
  exec: number;
  emp: number;
}

export interface FirmNews { d: number; t: string; tone: 'pos' | 'neg' | 'neu'; k?: string }

/** プレイヤーの承認が必要な案件（大型投資・増資・買収・上場など） */
export interface Approval {
  id: number;
  kind: 'capex' | 'raise' | 'ma' | 'ipo' | 'loan' | 'bond' | 'offer' | 'restructure';
  title: string;
  body: string;
  /** 実行に必要な情報 */
  data: Record<string, number | string>;
  expires: number;
  from: string;
}

/** 株主からの要求 */
export interface Demand {
  id: number;
  kind: 'div' | 'buyback' | 'exit' | 'cost' | 'rd' | 'ceo' | 'ma' | 'newbiz' | 'ipo' | 'sell';
  holder: number;
  day: number;
  due: number;
  text: string;
  status: 'open' | 'met' | 'ignored' | 'voted';
  /** v16：プレイヤーが「検討する」と回答した（判断の画面に再び出さない） */
  ack?: boolean;
}

/** 意思決定が必要な出来事（企業イベントの選択肢） */
export interface FirmDecision {
  id: number;
  ev: string;
  title: string;
  body: string;
  options: { label: string; desc: string }[];
  def: number;
  expires: number;
  data?: Record<string, number | string>;
}

export interface IpoPrep {
  /** 0〜9：仕様の10工程（0上場準備開始 … 9上場） */
  step: number;
  stepEnd: number;
  start: number;
  target: MarketSeg;
  /** 主幹事証券（選定後） */
  broker?: string;
  /** 費用の累計 */
  spent: number;
  /** 審査の結果（不合格は延期） */
  fails: number;
  /** 公募（新株）と売出し（既存株）の株数・想定価格 */
  primary: number;
  secondary: number;
  price?: number;
  /** 需要の倍率（ブックビルディング） */
  demand?: number;
  note?: string;
}

export interface Listing {
  status: 'private' | 'prep' | 'listed';
  seg?: MarketSeg;
  /** 株式市場の銘柄id（上場中） */
  cid?: string;
  day?: number;
  /** 上場維持基準を満たさなくなった日（改善期間の起点） */
  warn?: number;
  /** 重要事実の公表待ち（この日までは自社株の売買を制限） */
  mnpi?: number;
  /** 上場したことがある（上場廃止後も記録） */
  was?: boolean;
  /** 公表している配当予想（1株あたり・年間） */
  dps?: number;
}

export interface Firm {
  id: string;
  name: string;
  ind: FirmIndId;
  desc: string;
  hq: string;
  founded: number;
  /** 'founded' 起業・'acquired' 買収・'conv' 既存のコンビニ事業の法人化・'spinoff' 会社分割・'holding' 持株会社 */
  origin: 'founded' | 'acquired' | 'conv' | 'spinoff' | 'holding';
  policy: PolicyId;
  /** 自動運営（経営者に委任） */
  delegated: boolean;
  // ---- 財務 ----
  cash: number;
  ar: number;          // 売掛金
  inv: number;         // 棚卸資産
  ppe: number;         // 有形固定資産（簿価）
  ppeGross: number;    // 取得原価（減価償却の計算用）
  intang: number;      // 無形資産（研究開発の資産化はしない。買収ののれんは連結で計算）
  invest: number;      // 子会社・投資有価証券（取得原価）
  ap: number;          // 未払金（資金が足りずに払えなかった経費）
  loans: Loan[];
  paidIn: number;      // 資本金＋資本剰余金（払込額の累計）
  retained: number;    // 利益剰余金
  treasury: number;    // 自己株式（取得原価）
  shares: number;
  holders: Holder[];
  // ---- 事業 ----
  segs: Segment[];
  emp: number;
  /** 目標人員（採用・削減の目標） */
  empTarget: number;
  quality: number;     // 製品・サービスの競争力 0〜100
  brand: number;       // 知名度 0〜100
  morale: number;      // 社員の士気 0〜100
  gov: number;         // 内部管理体制 0〜100
  comp: number;        // 法令遵守 0〜100
  trust: number;       // 経営者・会社の社会的信用 0〜100
  rdBudget: number;    // 年間の研究開発予算（売上比ではなく金額）
  adBudget: number;    // 年間の広告宣伝予算
  rdStock: number;     // 研究開発の蓄積
  patents: number;
  mgrs: Manager[];
  /** プレイヤーが社長（代表取締役）か。株主総会で解任されると false */
  playerCeo: boolean;
  /** プレイヤーの役員報酬（月額） */
  execPay: number;
  // ---- 記録 ----
  today: Period;
  months: Period[];    // 直近60か月
  years: Period[];     // 直近40年
  /** 一時的な効果（イベント） */
  fx: { k: 'rev' | 'cost' | 'quality' | 'cap'; mult: number; until: number; why: string; seg?: number }[];
  news: FirmNews[];
  decisions: FirmDecision[];
  approvals: Approval[];
  demands: Demand[];
  listing: Listing;
  ipo?: IpoPrep;
  rating: string;
  /** 直近の企業価値の推定（非上場）・資金調達の評価額（ポストマネー） */
  value: number;
  lastRound?: { day: number; post: number; kind: string };
  /** 資金不足の日数（支払いが滞った日が続くと倒産） */
  stress: number;
  /** 状態：経営中・倒産・清算・他社の子会社に（支配権を失った） */
  state: 'active' | 'bankrupt' | 'liquidated' | 'sold' | 'lost' | 'merged';
  ended?: number;
  /** 前年度の売上・営業利益（成長率の計算） */
  prevRev?: number;
  /** 次に株主総会を開く日 */
  agm: number;
  /** 直近の総会・取締役会の決議 */
  votes: { d: number; t: string; for: number; against: number; pass: boolean; player: number }[];
  /** 経営者の交代を求められた回数・解任された日 */
  ousted?: number;
  /** グループ内の取引先（親会社）と、親会社への売上の割合 */
  intraShare?: number;
  /** 世界での存在感（大企業の経済への影響用） */
  lastEmp?: number;
  /** 親会社が認識したのれん（取得価額−取得時の純資産×持分）と、取得時の持分 */
  gw?: number; acqStake?: number;
  /** 赤字の月が続いた数（業績悪化の判定） */
  lossMonths?: number;
  /** 自動運営の記録（経営者からの報告） */
  /** 事業の手応え（商品・サービスが市場に合っているか）。設立時に決まる売上の倍率。成否は運にも左右される */
  fit?: number;
  reports?: FirmNews[];
}

export interface MaDeal {
  id: number;
  buyer: string;           // 買い手の会社id
  /** 対象：株式市場の銘柄id、または非上場の売り案件id */
  cid?: string;
  target?: number;
  kind: 'friendly' | 'hostile' | 'tob';
  pct: number;             // 取得を目指す比率（0〜1）
  price: number;           // 1株あたりの買付価格（円）
  start: number;
  end: number;
  /** 支払い方法：現金・借入・株式交換（上場会社のみ） */
  cash: number; debt: number; stock: number;
  odds: number;            // 成立の見込み（表示用の目安）
  status: 'open' | 'done' | 'failed';
  note?: string;
}

/** 非上場の売り案件（M&Aの対象） */
export interface SaleTarget {
  id: number;
  name: string;
  ind: FirmIndId;
  cty?: CountryId;
  rev: number;
  margin: number;
  growth: number;
  cash: number;
  debt: number;
  ask: number;
  until: number;
}

/** 他社からの買収提案・出資提案（プレイヤーの会社に対して） */
export interface Offer {
  id: number;
  firm: string;
  kind: 'buyout' | 'invest' | 'hostile';
  from: string;
  /** 1株あたりの価格・取得したい比率 */
  price: number;
  pct: number;
  expires: number;
  /** v16：条件の交渉をした（1回だけ） */
  neg?: number;
}

export interface FirmState {
  v: 1;
  /** 独立した乱数（既存の乱数列を変えない） */
  rs: number;
  next: number;
  firms: Firm[];
  deals: MaDeal[];
  targets: SaleTarget[];
  offers: Offer[];
  /** 経営者の候補（月ごとに入れ替わる） */
  pool: Manager[];
  /** プレイヤーの個人保証・個人への影響の記録 */
  personal: { invested: number; received: number; guaranteePaid: number; salary: number; divs: number; sales: number };
  /** 終わった会社の記録 */
  archive: { id: string; name: string; ind: FirmIndId; day: number; why: string; peak: number }[];
  /** 世界経済への影響（大企業の雇用・投資）の前回値 */
  lastImpact?: number;
  /** IPO市場の状況（0〜1。景気・心理で変わる） */
  ipoMood: number;
  /** v23：経営アシストの設定（詳細・簡易・オフ）と、閉じた提案・金利の記録。古いセーブにはない（初めて使うときに作る） */
  assist?: import('./assist').AssistState;
}

/** 銘柄（株式市場）側に持たせる情報：プレイヤーの会社にひもづく */
export interface FirmLink { firm: string; sector: SectorId; ind?: WxInd }
