// 仕事・キャリア・学習の保存データ（JSON。数値・配列・プレーンオブジェクトのみ）
import type { CountryId } from '../wx/types';
import type { CertId } from './certs';
import type { DegreeLevel, DegreeSpec, Field } from './jobs';
import type { SkillId } from './skills';
import type { StudyMode } from './schools';
import type { RoadState } from './roadmap_data';

/** 雇用主：上場企業（株式市場の企業 id）または非上場の組織 */
export interface EmployerRef { kind: 'co' | 'org'; id: string }

/** 企業ごとの働き方の特徴（求人に表示） */
export interface EmployerTraits {
  payLevel: number;
  bonusMonths: number;
  /** 1〜5 */
  growth: number;
  stability: number;
  promo: number;
  training: number;
  sat: number;
  /** 残業の多さの倍率 */
  otMult: number;
  remote: boolean;
  culture: string;
  benefits: string[];
  /** 株式報酬（年収に対する割合） */
  stock: number;
}

export interface Listing {
  id: number;
  emp: EmployerRef;
  /** 表示名（企業名の写し） */
  name: string;
  cty: CountryId;
  city: string;
  job: string;
  /** 月給（新入社員〜一般社員の基準。役職で倍率がかかる） */
  base: number;
  type: 'part' | 'full' | 'contract';
  openings: number;
  /** 応募倍率 */
  ratio: number;
  posted: number;
  until: number;
  traits: EmployerTraits;
  /** 海外勤務の語学要件 */
  lang?: { skill: 'english' | 'chinese'; lv: number };
  /** 学生向け（インターンシップ） */
  intern?: boolean;
}

export type AppStage = 'doc' | 'interview' | 'offer' | 'rejected' | 'accepted' | 'declined' | 'withdrawn' | 'expired';
export interface Application {
  id: number;
  listing: Listing;
  applied: number;
  stage: AppStage;
  /** 次の選考結果が出る日 */
  next: number;
  /** 書類・面接の評価（0〜100） */
  docScore?: number;
  intScore?: number;
  /** 内定時の条件 */
  offer?: { rank: number; pay: number; until: number; negotiated?: boolean };
  /** 不採用・見送りの理由 */
  note?: string;
}

export interface Employment {
  emp: EmployerRef;
  name: string;
  cty: CountryId;
  city: string;
  job: string;
  type: 'part' | 'full' | 'contract';
  traits: EmployerTraits;
  /** 求人の基準月給（役職倍率をかける前）。昇給で上がる */
  base: number;
  rank: number;
  rankSince: number;
  start: number;
  /** 勤務評価 0〜100 */
  eval: number;
  /** 契約社員の契約満了日 */
  contractEnd?: number;
  /** 最後に昇給した年 */
  raisedYear: number;
  /** 最後に昇進判定した日 */
  promoChecked: number;
  intern?: boolean;
}

export interface CareerRecord {
  name: string;
  job: string;
  rank: string;
  start: number;
  end: number;
  reason: 'quit' | 'layoff' | 'bankrupt' | 'contract' | 'switch' | 'retire' | 'independent' | 'school';
  pay: number;
  severance?: number;
}

export interface Payslip {
  d: number;
  kind: 'salary' | 'bonus' | 'benefit' | 'stock';
  name: string;
  job: string;
  rank: string;
  base: number;
  ot: number;
  otHours: number;
  allowCert: number;
  allowRank: number;
  perf: number;
  gross: number;
  social: number;
  tax: number;
  net: number;
  days: number;
}

export interface CourseEnroll { id: string; h: number; start: number; xp: number; /** 修了したら自動でもう一度受講する（受講料はその都度かかる） */ repeat?: boolean }
export interface SchoolEnroll { prog: string; mode: StudyMode; start: number; h: number; paidYears: number; leave?: boolean; /** v34 人生モード：その年に支援・奨学金をあてた年と額（二重にあてない） */ aidY?: number; aid?: number }
export interface SchoolApp { prog: string; mode: StudyMode; applied: number; decide: number; result?: 'pass' | 'fail'; score?: number; until?: number }
export interface Degree { level: DegreeLevel; spec: DegreeSpec; name: string; school: string; d: number }
export interface CertHeld { id: CertId; d: number; until: number | null }
export interface ExamReg { id: CertId; day: number; fee: number }
export interface ExamResult { id: CertId; d: number; score: number; pass: boolean; weak: SkillId[] }

export interface DayPlan { study: number; side: number; sleep: number }
export interface Schedule {
  wd: DayPlan;
  we: DayPlan;
  template: string;
  /** 自動学習（ゲーム内時間に応じて学習・副業を自動で進める） */
  auto: boolean;
  /** 受講中の講座・学校がないときの自習スキル */
  self: SkillId | null;
  /** 講座の配分：均等／先頭優先 */
  focus: 'even' | 'first';
}

export interface Gig {
  id: number;
  type: string;
  title: string;
  client: string;
  pay: number;
  hours: number;
  /** 受注から納期までの日数 */
  days: number;
  diff: number;
  skills: Partial<Record<SkillId, number>>;
  until: number;
}
export interface ActiveGig extends Gig { accepted: number; due: number; done: number }

export interface LifeState { fatigue: number; stress: number; motivation: number }
export interface DayLog { d: number; work: number; commute: number; study: number; side: number; sleep: number; rest: number; eff: number; holiday: boolean }

export interface CareerGoal { id: number; kind: 'job' | 'salary' | 'skill' | 'cert' | 'fi'; target: string; value: number; set: number; done?: number }

export interface MonthIncome { m: number; salary: number; bonus: number; side: number; dividend: number; rent: number; conv: number; fund: number; edu: number }

export interface CareerState {
  v: number;
  rs: [number, number, number, number];
  started: number;
  lastDay: number;
  /** 物価指数の基準（給与の物価連動に使う） */
  cpi0: number;
  xp: Record<string, number>;
  /** 生活：フリーランス（独立）・退職（経済的自立）の選択 */
  mode: 'normal' | 'freelance' | 'retired';
  job: Employment | null;
  history: CareerRecord[];
  /** 分野別の実務経験（日）。'mgmt' は管理職経験、'job:<id>' は職種ごとの経験 */
  exp: Record<string, number>;
  degrees: Degree[];
  certs: CertHeld[];
  exams: ExamReg[];
  examLog: ExamResult[];
  courses: CourseEnroll[];
  /** 次に受講する講座の予約（先頭から順に、空きができたら自動で受講を始める。受講料は開始時に払う） */
  queue?: string[];
  /** 予約の講座を始められなかった理由（同じ通知を繰り返さないため） */
  queueNote?: string | null;
  done: { id: string; d: number; xp: number }[];
  school: SchoolEnroll | null;
  schoolApps: SchoolApp[];
  schoolLog: { prog: string; mode: StudyMode; start: number; end: number; result: 'grad' | 'drop' }[];
  sched: Schedule;
  life: LifeState;
  casual: boolean;
  listings: Listing[];
  apps: Application[];
  gigs: Gig[];
  active: ActiveGig[];
  gigLog: { d: number; title: string; pay: number; ok: boolean }[];
  rep: number;
  pay: Payslip[];
  /** 今月の勤務の集計 */
  month: { m: number; days: number; workDays: number; otHours: number };
  unemp: { left: number; amount: number; wait: number } | null;
  goals: CareerGoal[];
  log: { d: number; t: string; tone: 'pos' | 'neg' | 'neu' | 'gold' }[];
  days: DayLog[];
  inc: MonthIncome[];
  /** 経済的自立：1か月の生活費（基準物価） */
  living: number;
  /** 給与・手当から生活費を差し引く（給与がない月は差し引かない） */
  livingOn?: boolean;
  fiHit?: number;
  totals: { gross: number; net: number; bonus: number; side: number; tax: number; social: number; edu: number; benefit: number; severance: number; living?: number };
  nextId: number;
  /** v26.4：キャリアロードマップ（旧セーブは CareerSim のコンストラクタで追加） */
  road?: RoadState;
}
