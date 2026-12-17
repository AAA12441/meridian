// 人生モード（v33・セーブ v39、v34・セーブ v40 で0歳の誕生から）の状態。s.lt に置く（career.life とは別物）
// ・無限モード（s.mode が無い・'endless'）では作らない。乱数・出来事・履歴を増やさない
// ・人生モードの終了後に無限モードへ引き継いだ写しは s.lt を残すが、s.mode は 'endless'（未払いの精算だけ続く）

/** ゲームの設計値：v34 から0歳の誕生日から80歳の誕生日まで（v33 の20歳開始の人生は a0=20 のまま続く） */
export const LIFE_BIRTH_AGE = 0;
/** v33 の人生（a0 が無い状態）の開始年齢 */
export const LIFE_START_AGE = 20;
export const LIFE_END_AGE = 80;
export const LIFE_DAYS_YEAR = 240;
export const LIFE_DAYS_MONTH = 20;
export const LIFE_YEARS = LIFE_END_AGE - LIFE_START_AGE;
export const LIFE_DAYS = LIFE_YEARS * LIFE_DAYS_YEAR; // 14,400日（20歳開始）
export const LIFE_MONTHS = LIFE_DAYS / LIFE_DAYS_MONTH; // 720回（20歳開始）
/** 0歳からの人生：全体19,200日、子ども時代4,320日（親の世帯216か月）、本編14,880日（本人の生活費744か月） */
export const BIRTH_LIFE_DAYS = (LIFE_END_AGE - LIFE_BIRTH_AGE) * LIFE_DAYS_YEAR;
export const KID_DAYS = 18 * LIFE_DAYS_YEAR;
export const KID_MONTHS = KID_DAYS / LIFE_DAYS_MONTH;
export const MAIN_DAYS = BIRTH_LIFE_DAYS - KID_DAYS;
export const MAIN_MONTHS = MAIN_DAYS / LIFE_DAYS_MONTH;

export type GameMode = 'endless' | 'lifetime';
export type GoalId = 'time' | 'company' | 'expert' | 'people' | 'hobby' | 'free';
export type PolicyId = 'career' | 'indep' | 'social' | 'leisure' | 'custom';
export type PersonKind = 'friend' | 'colleague' | 'mentor' | 'partner' | 'family' | 'junior' | 'rival';
export type ChainKind = 'friend' | 'promo' | 'down' | 'promise' | 'firm' | 'hobby' | 'kid';

/** 自由時間の配分（1日あたりの希望時間。休日は2倍まで使う） */
export interface Alloc { policy: PolicyId; social: number; hobby: number; local: number }

export interface Memory { d: number; t: string }
export interface Person {
  id: number;
  name: string;
  kind: PersonKind;
  /** つながりの強さ 0〜100 */
  bond: number;
  met: number;
  /** 似顔絵（ドット絵）の種 */
  face: number;
  /** ライバル機能の人物（rv.list の id）。状態は読むだけ */
  rid?: string;
  /** 'away' 疎遠・'gone' 引退や転居で会えない */
  st?: 'away' | 'gone';
  /** 交際・同居の状態 */
  rel?: 'dating' | 'together';
  /** 子どもの頃に出会った人の印（'craft' 秘密基地・'read' 図書館・'play' 外遊び） */
  ck?: string;
  mem: Memory[];
}

/** 時間の約束（週あたり何時間、いつまで） */
export interface Commit { chain: number; hpw: number; until: number; label: string }

export interface Chain {
  id: number;
  k: ChainKind;
  /** 段階：1 発端（判断待ち）・2 後日の変化・3 結末・9 終了 */
  st: number;
  d0: number;
  next: number;
  pid?: number;
  /** 会社の将来の系列：対象の会社 */
  fid?: string;
  ch?: string;
  ch2?: string;
  ok?: boolean;
  end?: string;
  amt?: number;
  /** 系列ごとの数値（費用・時間の記録など） */
  n?: Record<string, number>;
  /** 判断の記録（結果の画面で「選んだこと → 数年後の結果」を示す） */
  rec: { d: number; t: string }[];
}

export interface AskChoice { id: string; label: string; pros: string[]; cons: string[]; cost?: string; time?: string; risk?: string; need?: number; go?: string; /** 勤務中は選べない */ noJob?: boolean }
export interface Ask {
  id: number;
  chain?: number;
  /** 'chain' 連続イベント・'short' 資金不足・'partner' 相手の返事・'goal' 目標の達成 */
  t: 'chain' | 'short' | 'goal';
  title: string;
  why: string;
  now: string;
  impact: string;
  advice: string;
  sev: 'major' | 'important';
  d: number;
  until: number;
  dflt: string;
  icon: string;
  choices: AskChoice[];
}

export interface LogEntry { d: number; t: string; k: 'goal' | 'work' | 'people' | 'money' | 'hobby' | 'chain' | 'age' | 'crisis' | 'kid'; tone?: 'pos' | 'neg' | 'neu' | 'gold' }
export interface YearSum { age: number; d: number; nw: number; inc: number; living: number; social: number; hobby: number; local: number; health: number; job: string }
export interface GoalRec { id: GoalId; since: number; until?: number; done?: number }

export interface LifeResult {
  day: number;
  age: number;
  goal: GoalId;
  goals: GoalRec[];
  nw: { start: number; final: number; peak: number };
  startCash: number;
  diff: string;
  decades: { age: number; lines: string[] }[];
  work: { jobs: string[]; certs: number; firms: number; months: number };
  people: { n: number; close: { name: string; kind: PersonKind; bond: number }[]; kept: number };
  leisure: { hobby: string; hours: number; stage: number; local: number };
  recover: string[];
  stories: { title: string; choice: string; result: string; years: number }[];
  open: { orders: number; tickets: number; casino: number };
  arrears: number;
  /** 0歳から始めた人生：出生の環境・最初の思い出・18歳の貯金と進路 */
  birth?: { text: string; first: string; sav: number; path: string };
  loan?: number;
}

/** 子ども時代の本人のお金（本編の取引履歴とは別の台帳）。k：allow お小遣い・gift お祝い・work アルバイト・buy 本人の買い物・act 本人負担の活動費 */
export interface KidBook { kd: number; t: string; a: number; k: 'allow' | 'gift' | 'work' | 'buy' | 'act' }
/** 続けている活動（習い事・部活・塾など）。毎年の誕生日に、親の支援→本人の貯金の順で費用をあてる */
export interface KidAct { id: string; label: string; cost: number; until: number; own?: boolean }
export interface KidState {
  /** 子ども時代の完了した日数（0〜4,320）。本編の Game.day は進めない */
  d: number;
  /** 親の世帯で過ごした月（18歳で216） */
  months: number;
  /** 本人の貯金（本編の現金とは別。18歳で1回だけ現金に移す） */
  sav: number;
  book: KidBook[];
  /** 年ごとの親の支援（任意の教育・活動）の利用額。未使用分は本人に入らない */
  sup: { age: number; cap: number; used: number }[];
  /** いまの世帯所得帯（0〜9。出生の記録とは別に、家庭の出来事で変わる） */
  inc: number;
  /** 家計の余裕（1＝ふつう。収入が減ると下がる） */
  mul: number;
  /** お小遣いを残す割合 */
  keep: number;
  int: Record<string, number>;
  /** 18歳で足すスキルのレベル（選んだ活動から直接） */
  sk: Record<string, number>;
  /** 選んだこと（出来事のid → 選択肢のid） */
  ch: Record<string, string>;
  /** 次の出来事の番号 */
  ev: number;
  /** 選択を待っている出来事 */
  pend?: string;
  act: KidAct[];
  /** 16〜17歳のアルバイト */
  part?: number;
  /** 子どもの頃の友人（印→人物id） */
  fr: Record<string, number>;
  /** 最初の思い出 */
  first?: string;
  /** 1年分の集計（誕生日に台帳へまとめて書く） */
  acc: { allow: number; work: number };
  /** 18歳の独立を確定した日（ゲーム日）。それまでは子ども時代 */
  done?: number;
  /** 18歳の進路 */
  path?: string;
}
/** 18歳以降の学費の支え（家族の支援・給付・貸与）。在学中の学費の請求ごとに使う */
export interface Aid { prog: string; sup: number; grant: number; loan: boolean; until: number; used: { sup: number; grant: number; loan: number } }

export interface LtState {
  v: 1;
  /** 開始年齢の日（ゲーム日）。年齢＝a0＋(日−day0)÷240。0歳からの人生は本編の開始日−4,320 */
  day0: number;
  /** 開始年齢（無い＝20：v33 の人生） */
  a0?: number;
  /** 出生の抽選の結果（抽選済み・以後変えない） */
  birth?: import('./birth_stats').Birth;
  /** 子ども時代（0〜17歳） */
  kid?: KidState;
  /** 実家に住んでいる（住居費なし・食費の一部） */
  home?: boolean;
  aid?: Aid;
  /** 貸与型の奨学金（負債） */
  loan?: { bal: number; orig: number; paid: number };
  rs: [number, number, number, number];
  /** 処理した最後の日（stepDay の day） */
  last: number;
  /** 生活費を精算した回数（月）。終了時に720 */
  months: number;
  /** 生活費の未払い（純資産から1回だけ引く） */
  arrears: number;
  alloc: Alloc;
  hours: { social: number; hobby: number; local: number; temp: number };
  /** 今月の集計（月末にまとめて使う） */
  mon: { n: number; fat: number; str: number; work: number; social: number; hobby: number; local: number; passive: number; salary: number };
  /** 直近の月の収入（給与・手当）。収入の急減の判定 */
  salHist: number[];
  health: number;
  goal: GoalRec;
  goals: GoalRec[];
  /** 給与以外の手取りで生活費を賄えた月の連続数（目標「自分の時間を取り戻す」） */
  streak: number;
  /** 目標の判定用：その目標にした時点のスキル・経験の控え */
  snap: { best: number; bestId: string; exp: number; certs: number };
  people: Person[];
  nid: number;
  chains: Chain[];
  commits: Commit[];
  ask: Ask[];
  log: LogEntry[];
  yr: YearSum[];
  hobby: { kind?: string; h: number; stage: number };
  local: { h: number; stage: number };
  /** 短期の仕事（費用ゼロの再出発。日払い） */
  temp?: { until: number; wage: number };
  kids: number[];
  /** 友人の事業への出資（記録上の持分・帳簿価額） */
  stake: number;
  /** 実際に起きたことの印（目標の判定用。日） */
  marks: Record<string, number>;
  nw0: number;
  peak: number;
  /** 前回の勤務先・役職（昇進・失業の検出） */
  job?: string;
  rank?: number;
  /** 今月の警告を出した日 */
  warned?: number;
  /** 誕生日に「次の誕生日まで」以外の早送りも止める */
  stopBirthday?: boolean;
  /** 80歳の結果（一度だけ作る。以後は読み取り専用） */
  done?: LifeResult;
  /** 無限モードに引き継いだ写し（精算だけ続ける） */
  carried?: number;
}
