import type { ConvState } from './conv/types';

export type SectorId =
  | 'infra' | 'food' | 'pharma' | 'finance' | 'realestate' | 'energy' | 'cyber'
  | 'semi' | 'ai' | 'robotics' | 'biotech' | 'space' | 'startup'
  | 'auto' | 'industrial' | 'consumer' | 'materials' | 'logistics' | 'telecom';

export type CycleState =
  | 'boom' | 'expansion' | 'slowdown' | 'recession' | 'crisis' | 'recovery' | 'bubble' | 'bust';

export type Difficulty = 'easy' | 'normal' | 'hard';

export interface Candle { t: number; o: number; h: number; l: number; c: number; v: number }
export interface TickPoint { t: number; p: number; v?: number }

export interface Company {
  id: string;
  ticker: string;
  name: string;
  sector: SectorId;
  desc: string;
  shares: number;        // 発行済株式数（株）
  price: number;         // 現在値（仲値）
  prevClose: number;
  dayOpen: number;
  dayHigh: number;
  dayLow: number;
  dayVolume: number;     // 当日出来高（株）
  revenue: number;       // 年間売上高（円）
  margin: number;        // 営業利益率
  growth: number;        // 年率売上成長率
  divYield: number;      // 目標配当利回り
  vol: number;           // 日次ボラティリティ
  health: number;        // 財務健全性 1-5
  risk: number;          // 投資リスク 1-5
  beta: number;
  alpha: number;         // 個別の超過トレンド（日次、ゆっくり変化）
  flow: number;          // 需給による一時的乖離（対数）
  pendingShock: number;  // ニュース等の未消化ショック（対数）
  hue: number;           // ロゴ色
  shape: number;         // ロゴ形状
  candles: Candle[];
  ticks: TickPoint[];
  status: 'listed' | 'distressed' | 'delisted';
  delistDay?: number;
  /** 上場廃止に向けた進行中のコーポレートアクション */
  action?: CorpAction;
  /** プレイヤーが経営する会社（firm の id）。上場後の財務は会社のシミュレーションから同期する */
  pf?: string;
  /** v39：テーマ（S01〜S100）の企業ごとの状態（自己株式・売買単位・呼値・売買停止・優待など）。必要な企業だけ */
  tc?: import('./themes/types').ThCo;
  /** 上場日（新規上場銘柄のみ） */
  listedDay?: number;
  offerPrice?: number;
  consensusEps?: number; // 次回決算の市場予想EPS
  earningsDay: number;   // 次回決算日
  lastEps: number;
  /** 所属国家（未設定は日本＝国内）。海外企業の株価は円換算で保持し、現地通貨建ては為替で求める */
  cty?: import('./wx/types').CountryId;
  /** 所属産業（世界経済エンジンの産業サイクル・サプライチェーンに連動） */
  ind?: import('./wx/types').IndustryId;
  /** v20：標準銘柄から格上げした銘柄の通し番号と国（ISO）。cty は計算用の近い詳細国 */
  lidx?: number;
  iso?: string;
  /** 財務（円）：現金・有利子負債・純資産。四半期ごとに更新 */
  cash?: number;
  debt?: number;
  equity?: number;
  /** 直近の企業行動（表示用） */
  acts?: { d: number; t: string }[];
  /** 配当方針・1株配当・履歴（v12.4） */
  dv?: import('./dividends').DivState;
  /** 適正PERの補正（v12.4 の高配当企業だけ。成熟した高配当株は低PER） */
  peMul?: number;
}

export interface Holding { shares: number; reserved: number; cost: number }

export type OrderType = 'market' | 'limit' | 'stop' | 'ipo' | 'delist';
export type Side = 'buy' | 'sell';

export interface PendingOrder {
  id: number;
  companyId: string;
  side: Side;
  type: 'limit' | 'stop';
  qty: number;
  price: number;      // 指値 or 逆指値トリガー
  reservedCash: number;
  createdTick: number;
}

export interface Trade {
  id: number;
  tick: number;
  day: number;
  companyId: string;
  ticker: string;
  side: Side;
  qty: number;
  price: number;
  fee: number;
  orderType: OrderType;
  realized?: number;  // 売却時の確定損益（手数料控除後）
}

export interface CasinoRecord {
  id: number;
  tick: number;
  day: number;
  game: string;
  bet: number;
  payout: number;
  detail: string;
}

export interface NewsItem {
  id: number;
  tick: number;
  day: number;
  title: string;
  body: string;
  importance: 1 | 2 | 3;
  tone: 'pos' | 'neg' | 'neu';
  sectors: SectorId[];
  companies: string[];
  kind: 'macro' | 'sector' | 'company' | 'earnings' | 'forecast' | 'indicator' | 'world';
  /** 世界経済ニュースのカテゴリ・関連国家・関連産業（世界経済エンジンが付与） */
  cat?: import('./wx/types').NewsCat;
  /** v32：世界情勢の出来事の id（詳細画面へのリンク） */
  geo?: number;
  /** v39：テーマの案件ID（案件の詳細画面へのリンク） */
  th?: number;
  /** v40：企業グループの案件ID（K番号。案件の詳細画面へのリンク） */
  ck?: string;
  countries?: import('./wx/types').CountryId[];
  /** v18：関係する国・地域（ISO。追加の国を含む） */
  isos?: string[];
  inds?: import('./wx/types').IndustryId[];
  /** v19：イベント方式のニュース。重要度（1日常〜5歴史的）・分類・イベントid・テンプレートid・発生原因・影響期間・終了条件・連鎖元・コンビニ関連 */
  sev?: import('./wx/flow/types').Sev;
  fcat?: import('./wx/flow/types').FlowCat;
  ev?: number;
  tpl?: string;
  cause?: string;
  dur?: number;
  end?: string;
  parent?: string;
  cv?: boolean;
  /** 指標の市場予想・結果・差 */
  data?: { label: string; fc: number; act: number; unit: string };
  /** 想定される影響（短期・中長期）。確実な値動きを保証するものではない */
  impact?: { short: string; long: string };
  /**
   * 株価への押し上げ・押し下げ（このニュースと同時にエンジンが株価にかけた力。対数）。画面の「株価への影響（見込み）」に使う。
   * mkt＝その国（scope、無ければ国内）の株式市場全体、home＝国内株への波及、sec＝業種ごとの上乗せ、co＝対象企業1社
   */
  eff?: { mkt?: number; scope?: import('./wx/types').CountryId; home?: number; sec?: Partial<Record<SectorId, number>>; /** companies[0] への個別の力 */ co?: number; /** すぐの値動きではなく、その後の流れの向き（景気判断など） */ drift?: 1 | -1 };
}

export interface ScheduledEvent {
  day: number;
  kind: 'cpi' | 'rate' | 'gdp';
  forecast: number;
  announced: boolean;
}

export interface Economy {
  state: CycleState;
  stateDays: number;
  rate: number;        // 政策金利（%）
  inflation: number;   // インフレ率（%）
  sentiment: number;   // -1..1
  gdp: number;         // 実質成長率（%）
  oil: number;         // 資源価格指数
  indexBase: number;
  scheduled: ScheduledEvent[];
  /** v19：株価の変動率の集中（GJR-GARCH の分散の倍率。平均1）。旧セーブは1として扱う */
  vh?: number;
  /** v19：vh を更新した日 */
  vhDay?: number;
}

export interface Stats {
  realizedStock: number;
  dividends: number;
  fees: number;
  casinoNet: number;
  cumProfit: number;
  cumLoss: number;
  peakAssets: number;
  maxDrawdown: number;
  tradesClosed: number;
  tradesWon: number;
  bestTrade: number;
  worstTrade: number;
  casinoRounds: number;
  casinoWins: number;
  winStreak: number;
  loseStreak: number;
  maxWinStreak: number;
  maxLoseStreak: number;
  biggestCasinoWin: number;
  jackpots: number;
  bankruptcies: number;
}

/** 常駐のAIチャットアドバイザーの設定（v25） */
export interface ChatSettings {
  /** アドバイザー（チャット）を使う */
  on: boolean;
  /** 画面右端の常駐アイコンを出す */
  dock: boolean;
  /** 自動アドバイス（重要な変化をチャットに知らせる） */
  auto: boolean;
  level: 'beginner' | 'normal' | 'expert';
  detail: 'short' | 'normal' | 'long';
  /** 回答に使うエンジン：builtin＝内蔵型（標準・通信なし）、local＝ブラウザ内AI、external＝外部AI */
  engine: 'builtin' | 'local' | 'external';
  /** 会話の履歴を端末に保存する */
  keep: boolean;
  /** 外部AIへゲーム内のデータを送ることを許可したか（プレイヤーが明示的にオンにしたときだけ true） */
  extOk?: boolean;
  extModel?: string;
  /** 外部AIの接続先（自分で用意した中継サーバーを使うとき。空なら公式のAPI） */
  extBase?: string;
  /** ブラウザ内AIのモデルのダウンロードを許可したか */
  localOk?: boolean;
  /** ブラウザ内AIのモデルの大きさ（v26.4.2）：auto＝端末に合わせる（スマホは軽量）、light＝軽量、std＝標準 */
  localModel?: 'auto' | 'light' | 'std';
}
export const DEFAULT_CHAT: ChatSettings = { on: true, dock: true, auto: true, level: 'normal', detail: 'normal', engine: 'builtin', keep: true };

export interface Settings {
  volume: number;
  muted: boolean;
  reduceMotion: boolean;
  skipAnimations: boolean;
  noFlash: boolean;
  speed: GameSpeed;
  favorites: string[];
  /** 画面のテーマ（v15）：light＝明るい（基本）、dark＝暗い、auto＝端末の設定に合わせる */
  theme?: 'light' | 'dark' | 'auto';
  /** 画面に出す通知（v15）：all＝すべて、important＝重要以上、urgent＝緊急だけ（ほかは通知の一覧にだけ残る） */
  popups?: 'all' | 'important' | 'urgent';
  /** 画面に出さない通知の種類（v26.4.1。notify.ts の NoteTopic。緊急の通知は種類に関係なく出す。出さない通知も一覧には残る） */
  popOff?: string[];
  /** ホームに出すカードの順番と非表示（v15） */
  home?: { order: string[]; hidden: string[] };
  /** 初めての人向けの案内を閉じたか（v15） */
  guideDone?: boolean;
  /** 常駐のAIチャットアドバイザー（v25）。APIキーはここに入れない（端末内の別の場所に保存） */
  chat?: ChatSettings;
  /** v18：お気に入りの国・地域（ISO） */
  favCountries?: string[];
  /** v18：実在の国名に切り替えたことの注意を見た */
  realNotice?: boolean;
  /** v16：重要な出来事で時間を止める範囲（level：all＝重要以上・major＝重大のみ。cats：止める分類） */
  pause?: { level: 'all' | 'major'; cats: { firm: boolean; invest: boolean; world: boolean; career: boolean; rival?: boolean; life?: boolean } };
  /** v22：触覚フィードバック（対応する端末だけ。初期値はオン） */
  haptics?: boolean;
  /** v22：低負荷モード（カジノの演出を簡略にし、待機中の描画を止める） */
  lowPower?: boolean;
  /** v27：銀行の画面の初心者向けの説明・経営のヒント（初期値はオン） */
  bankTips?: boolean;
  /** v41.1：一時停止から再開するときの速さ（止める直前の速さ。無いときは通常） */
  resume?: GameSpeed;
}

/** 時間の速さ（0＝一時停止）。1倍速で1ティック1.5秒 */
export const SPEEDS = [1, 2, 5, 10, 20] as const;
export type GameSpeed = 0 | (typeof SPEEDS)[number];

export interface AssetPoint { t: number; v: number }
/** 資産の内訳の推移（1日1点・円・整数）。c 現金 s 株式 f 投資信託 b 国債・金 k 事業（コンビニ） e 不動産 o その他（拘束中・未受取の賞金） d 負債 */
export interface AssetMixPoint { t: number; c: number; s: number; f: number; b: number; k: number; e: number; o: number; d: number }

/** 画面スタイル：simple＝シンプル表示（主要な情報を中心に、詳しい情報は開いて見る）、standard＝スタンダード表示（従来の画面） */
export type DisplayStyle = 'simple' | 'standard';
/** 画面の表示の状態（セーブ枠ごと）。ゲームの計算には使わない */
export interface UiState {
  style?: DisplayStyle;
  /** 「最初にやってみよう」を閉じた */
  starterOff?: boolean;
  /** 「最初にやってみよう」で、見たことのある画面（search・chart・assets） */
  tried?: string[];
  /** 「最初にやってみよう」を始めた日（時間を進めたかの判定） */
  d0?: number;
}

export interface GameState {
  version: number;
  /** v33（セーブ v39）：遊び方。無い・'endless' は無限モード（従来どおり）。'lifetime' は人生モード（新規開始で選んだときだけ） */
  mode?: import('./lifetime/types').GameMode;
  /** v33：人生モードの状態（career.life とは別。無限モードでは無い） */
  lt?: import('./lifetime/types').LtState;
  /** v17：開始資金（100万・5,000万・3億円から選ぶ。旧セーブは100万円） */
  startCash?: number;
  /** v16：重要な判断（未対応のカードはセーブに残り、ロード後も表示される） */
  dq?: import('./decide').DecisionState;
  /** v43（セーブ v46）：画面の表示（セーブ枠ごと）。style＝画面スタイル（無い旧セーブはスタンダード）。
   *  ゲームの進行・お金には使わない（画面だけが読む） */
  ui?: UiState;
  bonds?: import('./bonds').BondState;
  estate?: import('./estate').EstateState;
  lottery?: import('./lottery').LotteryState;
  racing?: import('./racing').RacingState;
  /** 共通ウォレットの取引履歴 */
  ledger?: import('./ledger').LedgerEntry[];
  /** 配当：権利確定済みで支払待ちの受取予定・受取記録・集計（v12.4） */
  divEnt?: import('./dividends').DivEnt[];
  divLog?: import('./dividends').DivPay[];
  divBook?: import('./dividends').DivBook;
  world?: import('./world').WorldState;
  /** 世界経済エンジン（国家・産業・資源・為替） */
  wx?: import('./wx/types').WxState;
  /** 投資信託・積立投資（v9） */
  funds?: import('./funds/types').FundsState;
  /** 仕事・キャリア・学習（v10） */
  career?: import('./career/types').CareerState;
  /** パーソナルアドバイザー（v16） */
  advisor?: import('./advisor/types').AdvisorState;
  /** 起業・企業経営・株式上場（v14・セーブ v20） */
  firm?: import('./firm/types').FirmState;
  /** v31：小さな個人事業（旧セーブは SoloSim が空の状態を追加する） */
  solo?: import('./solo').SoloState;
  /** v33：銀行・金融システム（預金・ローン・信用スコア・NPC 銀行） */
  bank?: import('./bank/types').BankState;
  /** v29：ベンチャー投資・未上場株式（旧セーブには VentureSim が開始前の会社をつくって追加する） */
  vc?: import('./vc/types').VcState;
  /** v39：世界経済100・株式市場100テーマ（無限モードだけ） */
  th?: import('./themes/types').ThState;
  /** v40：企業グループ・法人台帳（セーブ v43） */
  corp?: import('./corp/types').CorpState;
  /** v40：ゲーム内SNS「Z」 */
  sns?: import('./sns/types').SnsState;
  /** v31：ライバルAI・資産家ランキング・人間関係（セーブ v37） */
  rv?: import('./rivals/types').RivalState;
  gold?: import('./gold').GoldState;
  /** 特定口座（源泉徴収あり）の年間損益と源泉徴収額 */
  tax?: { year: number; gain: number; withheld: number; on: boolean; paidTotal: number; history: { year: number; gain: number; tax: number }[] };
  /** 当日の銘柄別売買株数（売買上限の判定用） */
  flow?: { day: number; buy: Record<string, number>; sell: Record<string, number> };
  /** v20：標準銘柄（約570社）。会社の設定は lco/catalog.ts の lcoDef から作り直す */
  lco?: import('./lco/sim').LcoBook;
  /** v20：国・業種・スタイル別のETF（組入銘柄の株価から基準価額を計算） */
  etf?: import('./lco/etf').EtfBook;
  seed: number;
  rngState: [number, number, number, number];
  difficulty: Difficulty;
  tick: number;
  cash: number;
  reservedCash: number;
  holdings: Record<string, Holding>;
  orders: PendingOrder[];
  companies: Company[];
  economy: Economy;
  news: NewsItem[];
  trades: Trade[];
  casino: CasinoRecord[];
  rouletteHistory: number[];
  /** ルーレット1回ごとの記録（統計用・最大1000件） */
  rouletteRounds: RouletteRound[];
  pendingCasino: PendingCasino[];
  ipos: Ipo[];
  delistedLog: DelistRecord[];
  /** v21 以前の単一ジャックポット（読み込み時に s.jp の MAJOR へ引き継ぐ。以後は使わない） */
  jackpotPool: number;
  /** v21：プログレッシブジャックポット（MINI・MAJOR・GRAND） */
  jp?: import('./jackpot').JpBook;
  /** v21：カジノのゲーム別の累計（賭け金・払戻・回数・最大の獲得） */
  cstats?: Record<string, { bet: number; pay: number; n: number; max: number }>;
  /** v22：カジノの日別・月別の記録・自己制限・カジノで過ごした時間 */
  cplay?: import('./casinoPlay').CPlay;
  /** v22：ゲーム世界のカジノ（NPCの利用者・売上・高額当選） */
  cw?: import('./casinoWorld').CwBook;
  /** コンビニ経営 */
  conv: ConvState;
  slotFree: { theme: string; left: number; lineBet: number; won: number } | null;
  stats: Stats;
  achievements: Record<string, number>; // id -> 達成tick
  assetHistory: AssetPoint[];
  /** 資産の内訳の推移（v11） */
  assetMix?: AssetMixPoint[];
  indexHistory: AssetPoint[];
  nextId: number;
  rankIndex: number;
  startedAt: number;
}

export interface PendingCasino { id: number; game: string; bet: number; payout: number; detail: string; jackpot?: boolean }

export interface RouletteRound { n: number; bet: number; payout: number; session: string; day: number }

export type DelistReason = 'bankrupt' | 'tob' | 'mbo' | 'merger' | 'standards';
export interface CorpAction {
  kind: DelistReason;
  announceDay: number;
  endDay: number;
  /** TOB・MBOの買付価格 */
  price?: number;
  /** 買収側の名前（TOB・MBO）／存続会社のid（経営統合） */
  acquirer?: string;
  intoId?: string;
  /** 経営統合の株式交換比率（1株あたり存続会社の株数） */
  ratio?: number;
}
export interface Ipo {
  id: number;
  status: 'upcoming' | 'listed';
  announceDay: number;
  listDay: number;
  offer: number;          // 公募価格
  offered: number;        // 公募株数
  hype: number;           // 人気度 0..1（高いほど初値は上がりやすいが当選しにくい）
  company: Company;       // 上場時に市場へ加わる企業
  app?: { qty: number; reserved: number };
  result?: { allotted: number; firstClose?: number };
}
export interface DelistRecord { id: string; ticker: string; name: string; sector: SectorId; day: number; reason: DelistReason; price: number; note: string }
