// ライバルAI・資産家ランキング・人間関係（v31・セーブ v37）の型。
// すべて JSON で保存できる形（数値・文字列・配列・プレーンなオブジェクト）にする
import type { SectorId } from '../types';

/** 資産規模の区分（初期の30人の内訳と、新人の生成に使う） */
export type Tier = 'rookie' | 'indiv' | 'young' | 'estate' | 'mid' | 'large' | 'vc' | 'foreign' | 'zaibatsu';
/** 投資のスタイル（評価項目の重みの元） */
export type Style = 'value' | 'growth' | 'contra' | 'income' | 'index' | 'momentum' | 'estate' | 'business' | 'venture' | 'macro' | 'balanced';
/** 話し方 */
export type Voice = 'polite' | 'casual' | 'rough' | 'cool' | 'haughty' | 'gentle' | 'elder' | 'foreign' | 'energetic' | 'blunt';
/** 活動の状態：活動中・破産（整理中）・会社員として再出発・引退 */
export type RStatus = 'active' | 'bankrupt' | 'employee' | 'retired';
export type RivalDiff = 'casual' | 'normal' | 'hard';

/** 能力値（0〜100）。成功を保証するものではなく、判断の誤差・頻度・交渉の成否に効く */
export interface Abil { inv: number; mgmt: number; nego: number; info: number; risk: number; judge: number; pat: number; amb: number; cred: number; soc: number }
export const ABIL_NAME: Record<keyof Abil, string> = { inv: '投資能力', mgmt: '経営能力', nego: '交渉能力', info: '情報収集能力', risk: 'リスク許容度', judge: '判断力', pat: '忍耐力', amb: '野心', cred: '信用力', soc: '社交性' };

/** 投資判断の評価項目 */
export type Factor = 'val' | 'gro' | 'prof' | 'hlth' | 'div' | 'trend' | 'cyc' | 'ind' | 'safe' | 'liq' | 'dd' | 'rec';
export const FACTOR_NAME: Record<Factor, string> = { val: '割安度', gro: '成長性', prof: '収益性', hlth: '財務健全性', div: '配当利回り', trend: '株価トレンド', cyc: '景気との相性', ind: '業界の将来性', safe: '低リスク', liq: '流動性', dd: '下落率', rec: '回復可能性' };

/** 似顔絵の部品（SVG で描く。外部の画像は使わない） */
export interface Av { sk: number; hc: number; hs: number; f: 0 | 1; gl: number; bd: number; cl: number; ac: number; ey: number }

/** 株式（実在の銘柄の価格を参照する保有。市場への影響の設定がないときは市場の所有権を動かさない仮想の保有） */
export interface RPos { cid: string; q: number; cost: number; d: number; hi: number }
/** 分割して執行中の注文（巨大な注文は複数日に分ける） */
export interface ROrd { cid: string; side: 'b' | 's'; q: number; why: string; d: number }
/** 投資信託（国内株指数・世界株指数に連動） */
export interface RFund { k: 'jp' | 'wd'; u: number; cost: number }
/** 債券（国債。満期で額面を受け取る） */
export interface RBond { face: number; cpn: number; mat: number; cost: number }
/** 不動産（地域の地価・空室率を参照する、ライバル自身の物件。プレイヤーの物件・売り物件は取得しない） */
export interface RProp { id: string; nm: string; reg: string; type: string; price: number; land0: number; gy: number; occ: number; d: number; val: number; sens: number }
/** 事業・会社（軽量モデル）。own はこのライバル、pOwn はプレイヤー、xo はほかのライバルの持分 */
export interface RBiz {
  id: string; nm: string; sec: SectorId; kind: 'solo' | 'firm' | 'group' | 'jv';
  /** 年間売上・営業利益率・成長の傾向（年率） */
  rev: number; mg: number; g: number;
  own: number; pOwn: number; xo: { rid: string; sh: number }[];
  cash: number; debt: number; emp: number; d: number;
  st: 'run' | 'listed' | 'closed';
  /** 直近の評価額（月1回） */
  val: number;
  /** 直近12か月の売上（月1点） */
  rh: number[];
  /** プレイヤーとの業務提携 */
  ally?: number;
  /** 設立者（引き継いだ会社の記録） */
  fd?: string;
  /** プレイヤーの出資額（取得原価） */
  pCost?: number;
}
/** 借入。kind：銀行・不動産ローン・信用取引・プレイヤーから・ほかのライバルから */
export interface RLoan { id: string; bal: number; rate: number; pay: number; kind: 'bank' | 'estate' | 'margin' | 'player' | 'rival'; src?: string; prop?: string }
/** ベンチャー（s.vc の実在の会社）への出資 */
export interface RVc { vid: string; sh: number; cost: number; d: number }
/** プレイヤーの会社への出資（会社の株主名簿に名前で載る） */
export interface RPf { fid: string; holder: string; cost: number; val: number }

/** プレイヤーとの関係（内部は複数の数値） */
export interface Rel {
  like: number;   // 好感度 -100〜100
  trust: number;  // 信頼度 0〜100
  comp: number;   // 競争意識 0〜100
  wary: number;   // 警戒度 0〜100
  owe: number;    // 恩義（相手がプレイヤーに感じている） 0〜100
  n: number;      // 交流の回数
  last: number;   // 最後に交流した日
  /** 開示の段階（0 公開情報のみ・1 面識・2 親しい・3 親友） */
  intel: 0 | 1 | 2 | 3;
  /** 行動ごとのクールタイム（この日まで同じ行動はできない） */
  cd: Record<string, number>;
  /** 行動ごとの直近の回数（効果の逓減。月ごとに減る） */
  rec: Record<string, number>;
  /** 関係の印：partner（共同事業）・mentor（相手が師）・pupil（相手が弟子）・nemesis（宿敵）・benefactor（プレイヤーが恩人） */
  tags: string[];
  /** 過去の取引・対立・協力の回数 */
  deals: number; fights: number; coop: number;
  /** 交流の記録（新しい順・最大20） */
  log: { d: number; t: string; v: number }[];
}
export interface Mem { d: number; k: string; t: string; v: number; ref?: string }

/** 人物ごとの売買の癖 */
export interface Params {
  /** 投資判断の間隔（日） */
  every: number;
  /** 損切り（取得価格からの下落率。負） */
  stop: number;
  /** 利益確定（上昇率） */
  take: number;
  /** 最短の保有日数 */
  hold: number;
  /** 1銘柄の上限（資産に対する割合） */
  maxPos: number;
  /** 目標の現金比率 */
  cashR: number;
  /** 借入の上限（総資産に対する割合） */
  lev: number;
  /** 分析の誤差（標準偏差。0〜0.4） */
  err: number;
  /** 保有する銘柄数の目安 */
  nPos: number;
}

export interface Rival {
  id: string;
  nm: string;
  /** 主要ライバル（固有の人物）の番号（01〜30）。新人・後継者は無し */
  no?: number;
  age: number;
  nat: string;
  job: string;
  title: string;
  prof: string;
  bio: string;
  goal: string;
  pers: string[];
  style: Style;
  voice: Voice;
  fav: SectorId[];
  weak: string;
  tier: Tier;
  av: Av;
  st: RStatus;
  since: number;
  out?: { d: number; why: string };
  // ---- 資産
  cash: number; dep: number;
  pos: RPos[]; ord: ROrd[]; fund: RFund[]; bond: RBond[]; prop: RProp[]; biz: RBiz[]; vc: RVc[]; pf: RPf[]; loans: RLoan[];
  /** 未払金 */
  ap: number;
  /** 月給・月の生活費 */
  sal: number; liv: number;
  ab: Abil;
  pr: Params;
  w: Partial<Record<Factor, number>>;
  rel: Rel;
  /** ほかのライバルとの関係（交流のあった相手だけ） */
  rr: Record<string, { like: number; comp: number }>;
  mem: Mem[];
  // ---- 成績
  peak: number; peakD: number; mdd: number;
  real: number; div: number; salI: number; bizI: number; rent: number; intr: number; tax: number; fee: number;
  bk: number;
  nw: number;
  /** 参加時・年初・月初の純資産と、その後の外部の資金の出入り（給与など。運用の成績から除く） */
  nw0: number;
  y0: { d: number; nw: number; fl: number };
  m0: { d: number; nw: number; fl: number };
  /** 累計の外部の資金の出入り（給与−生活費・プレイヤーとの資金のやり取りなど） */
  fl: number;
  /** 直近1年の運用の収益率（給与・入金を除く） */
  ret: number;
  /** 前月比 */
  mchg: number;
  /** 月次の純資産（[日, 純資産, 累計の外部の資金の出入り]、最大60点）と、それより古い年次の点 */
  h: [number, number, number][];
  hy: [number, number, number][];
  rank: number; prank: number;
  /** 主な取引・成功・失敗（新しい順・最大16） */
  tl: { d: number; t: string; pl?: number }[];
  /** 現在の状況（画面用の短い文） */
  now: string;
  /** 後継者・師匠などのつながり */
  heir?: string;
  from?: string;
  fame: number;
  /** 次の大型投資の日 */
  bigD: number;
}

export interface RNews { id: number; d: number; t: string; b: string; lv: 0 | 1 | 2 | 3; rid?: string; rid2?: string; go?: string; tone: 'pos' | 'neg' | 'neu' }

/** 対決 */
export type ChKind = 'ret' | 'grow' | 'div' | 'firm' | 'rent' | 'biz' | 'nw';
export interface ChSide { nw: number; fl: number; div: number; rent: number; firm: number; rev: number; s: [number, number][] }
export interface Challenge {
  id: number; rid: string; kind: ChKind; days: number; d0: number; d1: number;
  a: ChSide; b: ChSide;
  /** 企業利益の積み上げ（5日ごと） */
  fa?: { a: number; b: number };
  /** 結果（終了後） */
  res?: { win: 0 | 1 | 2; me: number; op: number; why: string[]; title?: string };
}

/** 連続イベント（数か月〜数年にわたる話） */
export interface Story { id: number; k: string; rid: string; stage: number; next: number; data: Record<string, number | string>; done?: boolean; log: { d: number; t: string }[] }

/** プレイヤーがライバルから借りたお金 */
export interface PDebt { id: string; rid: string; bal: number; rate: number; pay: number; miss: number; d: number }

export interface RivalState {
  v: 1;
  /** ライバル機能を使う（オフのときは状態を残して止める） */
  on: boolean;
  /** 旧セーブで、参加するかの返事を待っている */
  ask?: boolean;
  diff: RivalDiff;
  /** 市場への影響：0＝参照だけ（初期値）、1＝小さな影響を与える */
  mkt: 0 | 1;
  rs: [number, number, number, number];
  lastDay: number;
  /** 参加した日 */
  start: number;
  nid: number;
  list: Rival[];
  news: RNews[];
  nseq: number;
  /** プレイヤーの順位など */
  me: {
    rank: number; prank: number; best: number; joinRank: number; n: number;
    /** 世界一の日数・連続日数・開始日 */
    top1: number; top1Run: number;
    /** 累計の労働の収支（給与・賞与・副業−生活費・教育費）。運用の成績から除く */
    fl: number; nw0: number;
    y0: { d: number; nw: number; fl: number }; m0: { d: number; nw: number; fl: number };
    ret: number; mchg: number; h: [number, number, number][]; hy: [number, number, number][];
    /** 下位（最下位から数えて3位以内）にいたことがある */
    wasLow?: boolean;
    /** 不動産の家賃・経費の累計（対決用） */
    rent: number;
    /** 配当の受け取りの累計（対決用） */
    div: number;
  };
  watch: string[];
  ch: Challenge | null;
  chLog: Challenge[];
  stories: Story[];
  /** イベントの再発生の間隔（キー→この日まで出さない） */
  cool: Record<string, number>;
  /** プレイヤーの借入（ライバルから） */
  pdebt: PDebt[];
  /** プレイヤーが持つ、ライバルの会社の持分（買い取った会社） */
  pbiz: RBiz[];
  /** 実績用の記録 */
  ach: Record<string, number>;
  titles: { id: string; d: number }[];
  /** v38：ライバル機能の終了で精算して止めた日（1回だけ） */
  end?: number;
  fame: number;
  /** 参加の時点ですでに満たしていた実績（参加後の達成と区別する） */
  atJoin: string[];
  stat: { born: number; bankrupt: number; retired: number; reborn: number; ev: Record<string, number> };
  /** 1か月ごとのイベントの数（多すぎないかの点検） */
  evm: { m: number; n: number };
}
