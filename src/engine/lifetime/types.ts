// 人生モード（v33・セーブ v39）の状態。s.lt に置く（career.life とは別物）
// ・無限モード（s.mode が無い・'endless'）では作らない。乱数・出来事・履歴を増やさない
// ・人生モードの終了後に無限モードへ引き継いだ写しは s.lt を残すが、s.mode は 'endless'（未払いの精算だけ続く）

/** ゲームの設計値（初版）：20歳の誕生日から80歳の誕生日まで */
export const LIFE_START_AGE = 20;
export const LIFE_END_AGE = 80;
export const LIFE_DAYS_YEAR = 240;
export const LIFE_DAYS_MONTH = 20;
export const LIFE_YEARS = LIFE_END_AGE - LIFE_START_AGE;
export const LIFE_DAYS = LIFE_YEARS * LIFE_DAYS_YEAR; // 14,400日
export const LIFE_MONTHS = LIFE_DAYS / LIFE_DAYS_MONTH; // 720回

export type GameMode = 'endless' | 'lifetime';
export type GoalId = 'time' | 'company' | 'expert' | 'people' | 'hobby' | 'free';
export type PolicyId = 'career' | 'indep' | 'social' | 'leisure' | 'custom';
export type PersonKind = 'friend' | 'colleague' | 'mentor' | 'partner' | 'family' | 'junior' | 'rival';
export type ChainKind = 'friend' | 'promo' | 'down' | 'promise' | 'firm' | 'hobby';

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

export interface LogEntry { d: number; t: string; k: 'goal' | 'work' | 'people' | 'money' | 'hobby' | 'chain' | 'age' | 'crisis'; tone?: 'pos' | 'neg' | 'neu' | 'gold' }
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
}

export interface LtState {
  v: 1;
  /** 開始した日（ゲーム日）。年齢＝20＋(日−day0)÷240 */
  day0: number;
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
