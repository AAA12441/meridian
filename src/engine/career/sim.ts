// 仕事・キャリア・学習のシミュレーション（Extension）。
// ・時間は既存のゲームクロック（1日=8ティック、1か月=20日、1年=240日）で進む。日次処理は stepDay で1日1回（冪等）
// ・現金の出入りはすべて共通ウォレット（h.pay / h.earn）。給与は月末の給料日に手取りを入金
// ・求人数・給与・雇用の安定性は世界経済エンジン（国家・産業）と株式市場の企業業績に連動
// ・乱数は独自（st.rs）。既存の市場・カジノの乱数列を変えない
import type { ExtHost, Extension } from '../ext';
import type { CalEvent } from '../calendar';
import { gameDate, isMonthEnd, weekdayOf } from '../calendar';
import type { Company } from '../types';
import { SeededRng } from '../rng';
import { wxOf } from '../wx/registry';
import { COUNTRY_MAP, HOME } from '../wx/countries';
import { INDUSTRY_MAP } from '../wx/industries';
import type { CountryId, IndustryId } from '../wx/types';
import { SKILL_IDS, SKILL_MAP, XP_PER_HOUR, levelOf, xpAt, type SkillId } from './skills';
import { JOB_DEFS, JOB_MAP, ORGS, ORG_MAP, TIER_WEIGHT, ladderOf, type Field, type JobDef, type OrgDef, DEGREE_LEVEL_NAME } from './jobs';
import { CERT_DEFS, CERT_MAP, type CertId, type CertDef } from './certs';
import { COURSE_MAP, type CourseDef } from './courses';
import { FULL_DAY_HOURS, HOURS_PER_YEAR, MODE_FEE, PROGRAM_MAP, SCHOOL_MAP, type ProgramDef, type StudyMode } from './schools';
import { CLIENTS, GIG_TYPES, GIG_MAP } from './gigs';
import { RoadmapSim } from './roadmap_sim';
import { expFieldsOf } from './roadmap';
import { convOn } from '../features';
import type {
  ActiveGig, Application, CareerState, CareerGoal, DayPlan, EmployerRef, EmployerTraits, Employment, Gig, Listing, MonthIncome, Payslip, Schedule,
} from './types';

export type CareerSound = 'enroll' | 'level' | 'course' | 'cert' | 'offer' | 'hired' | 'promo' | 'pay' | 'goal' | 'fail';
export interface CareerHost extends ExtHost {
  /** 自社株の付与（株式報酬）：予算内で市場から買う */
  buyStock(id: string, budget: number): { qty: number; amt: number; error?: string };
  company(id: string): Company | undefined;
  /** 給料日・賞与日の入金後に呼ぶ（給与連動の積立を実行） */
  afterPay(day: number): void;
  sound(kind: CareerSound): void;
  /** 金融資産（株式・投資信託・国債・金）の評価額 */
  investAssets(): number;
  /** v26.4：事業の状況（キャリアロードマップの起業の目標の判定） */
  biz?(): { solo: boolean; firm: boolean; listed: boolean };
  /** v16：昇進の打診をプレイヤーの判断に回す（true を返したら判断待ち。未設定なら従来どおり即時に昇進） */
  askPromotion?(rankName: string, pay: number): boolean;
  /** v16：人員削減の通知（今後の過ごし方をプレイヤーが選ぶ） */
  onLayoff?(company: string): void;
  /** v33：人生モードの自由時間（交流・趣味・地域活動・短期の仕事・約束）。無限モードでは null（従来どおり） */
  leisure?(d: number, avail: number, holiday: boolean): import('../lifetime/sim').LeisureSplit | null;
  /** v34 人生モード：学費のうち家族の支援・奨学金でまかなう額（本人の現金からは払わない）。無限モードでは 0 */
  eduAid?(fee: number, prog: string): number;
}

export interface Result<T = {}> { ok: boolean; error?: string; data?: T }
const ok = <T>(data?: T): Result<T> => ({ ok: true, data });
const ng = (error: string): Result<any> => ({ ok: false, error });

export const DAYS_YEAR = 240;
export const DAYS_MONTH = 20;
type CourseEnrollLike = { id: string; h: number; xp: number; repeat?: boolean };
const MAX_COURSES = 3;
export const MAX_QUEUE = 10;
const MAX_GIGS = 3;
const MAX_APPS = 6;
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
const yen = (v: number) => `${Math.round(v).toLocaleString('ja-JP')}円`;

export const START_SKILLS: Partial<Record<SkillId, number>> = { comm: 15, service: 10, office: 12, itbasic: 8, math: 15, english: 12, finance: 5 };

export const TEMPLATES: Record<string, { name: string; wd: DayPlan; we: DayPlan; desc: string }> = {
  balance: { name: 'バランス', wd: { study: 1.5, side: 0, sleep: 7 }, we: { study: 3, side: 0, sleep: 8 }, desc: '平日は夜に1.5時間、休日は3時間勉強' },
  study: { name: '学習集中', wd: { study: 3, side: 0, sleep: 7 }, we: { study: 6, side: 0, sleep: 7 }, desc: '平日3時間・休日6時間。疲れやすい' },
  side: { name: '副業重視', wd: { study: 0.5, side: 2, sleep: 7 }, we: { study: 1, side: 5, sleep: 7.5 }, desc: '夜と休日に副業。収入を増やす' },
  rest: { name: '休養重視', wd: { study: 0.5, side: 0, sleep: 8 }, we: { study: 1, side: 0, sleep: 9 }, desc: '疲労とストレスを回復させる' },
  school: { name: '通学（全日制）', wd: { study: 7, side: 0, sleep: 7 }, we: { study: 3, side: 0, sleep: 8 }, desc: '全日制の学校に通う（平日7時間）' },
  freelance: { name: 'フリーランス', wd: { study: 1.5, side: 7, sleep: 7 }, we: { study: 2, side: 3, sleep: 8 }, desc: '独立後：平日の日中を副業案件に使う' },
};

export function newCareerState(day: number, seed: number, cpi: number): CareerState {
  const r = new SeededRng((seed ^ 0x5bd1e995) >>> 0);
  const xp: Record<string, number> = {};
  for (const id of SKILL_IDS) xp[id] = xpAt(START_SKILLS[id] ?? 0);
  return {
    v: 1, rs: r.s, started: day, lastDay: day - 1, cpi0: cpi || 100, xp, mode: 'normal', job: null, history: [], exp: {},
    degrees: [], certs: [], exams: [], examLog: [], courses: [], done: [], school: null, schoolApps: [], schoolLog: [],
    sched: { wd: { ...TEMPLATES.balance.wd }, we: { ...TEMPLATES.balance.we }, template: 'balance', auto: true, self: 'itbasic', focus: 'even' },
    life: { fatigue: 15, stress: 20, motivation: 70 }, casual: false,
    listings: [], apps: [], gigs: [], active: [], gigLog: [], rep: 0, pay: [], month: { m: Math.floor(day / DAYS_MONTH), days: 0, workDays: 0, otHours: 0 },
    unemp: null, goals: [], log: [], days: [], inc: [], living: 150_000, livingOn: true,
    totals: { gross: 0, net: 0, bonus: 0, side: 0, tax: 0, social: 0, edu: 0, benefit: 0, severance: 0 }, nextId: 1,
  };
}

/** 所得税（年額・簡略化した累進課税）。課税所得から */
export function incomeTax(taxable: number): number {
  const B: [number, number][] = [[1_950_000, 0.05], [3_300_000, 0.1], [6_950_000, 0.2], [9_000_000, 0.23], [18_000_000, 0.33], [40_000_000, 0.4], [Infinity, 0.45]];
  let t = 0, prev = 0;
  for (const [lim, r] of B) { if (taxable <= prev) break; t += (Math.min(taxable, lim) - prev) * r; prev = lim; }
  return Math.max(0, t);
}
/** 月給の控除（社会保険料15%・所得税・住民税10%） */
export function deductions(gross: number): { social: number; tax: number } {
  const social = Math.round(Math.min(gross, 1_390_000) * 0.15);
  const annual = (gross - social) * 12;
  const ded = Math.min(1_950_000, 550_000 + annual * 0.2) + 480_000;
  const taxable = Math.max(0, annual - ded);
  const tax = Math.round((incomeTax(taxable) + taxable * 0.1) / 12);
  return { social, tax };
}

export class CareerSim implements Extension {
  r: SeededRng;
  road!: RoadmapSim;
  constructor(public h: CareerHost) {
    const s = h.s;
    const wx = wxOf(s);
    s.career ??= newCareerState(h.day, (s.seed ?? 1) >>> 0, wx?.ready ? wx.country(HOME).cpi : 100);
    const st = s.career;
    // 旧データの補完（足りない項目だけ追加）
    for (const id of SKILL_IDS) st.xp[id] ??= xpAt(START_SKILLS[id] ?? 0);
    st.livingOn ??= true; st.totals.living ??= 0;
    st.schoolLog ??= []; st.gigLog ??= []; st.inc ??= []; st.days ??= []; st.goals ??= []; st.log ??= [];
    st.queue ??= []; st.queueNote ??= null;
    this.r = new SeededRng(st.rs);
    // v26.4：キャリアロードマップ（旧セーブには空の状態だけを追加。乱数は使わない）
    this.road = new RoadmapSim(this);
    if (!st.listings.length) this.refreshListings(h.day, true);
    if (!st.gigs.length) this.refreshGigs(h.day);
    st.rs = this.r.s;
  }
  get st(): CareerState { return this.h.s.career!; }
  get day() { return this.h.day; }
  private rnd() { const x = this.r.next(); this.st.rs = this.r.s; return x; }

  // ================= スキル =================
  level(id: SkillId): number { return levelOf(this.st.xp[id] ?? 0); }
  levels(): Record<SkillId, number> { return Object.fromEntries(SKILL_IDS.map((k) => [k, this.level(k)])) as Record<SkillId, number>; }
  /** 経験値を加える（上限レベルを超えない）。上がったレベルを返す */
  addXp(id: SkillId, amount: number, cap = 100): number {
    if (!(amount > 0)) return 0;
    const st = this.st;
    const before = this.level(id);
    if (before >= cap) return 0;
    st.xp[id] = Math.min((st.xp[id] ?? 0) + amount, xpAt(Math.min(100, cap)));
    const after = this.level(id);
    if (after > before) {
      const tierUp = [10, 20, 40, 60, 80, 95].some((t) => before < t && after >= t);
      if (tierUp) { this.logEv(`${SKILL_MAP[id].name}がLv${after}に到達`, 'pos'); this.h.sound('level'); }
    }
    return after - before;
  }

  // ================= 物価・景気 =================
  /** 物価の上昇率（基準＝キャリア開始時） */
  wageIdx(): number {
    const wx = wxOf(this.h.s);
    if (!wx?.ready) return 1;
    return clamp(wx.country(HOME).cpi / (this.st.cpi0 || 100), 0.8, 5);
  }
  /** 労働市場の強さ（求人の多さ）0.4〜1.6 */
  hiringMult(cty: CountryId = HOME): number {
    const wx = wxOf(this.h.s);
    if (!wx?.ready) {
      const e = this.h.s.economy;
      return clamp(1 + (e?.sentiment ?? 0) * 0.3, 0.5, 1.4);
    }
    const c = wx.country(cty);
    const PH: Record<string, number> = { boom: 0.22, overheat: 0.25, bubble: 0.2, expansion: 0.12, recovery: 0, slowdown: -0.1, recession: -0.3, depression: -0.45, crisis: -0.5 };
    return clamp(1 + (c.nairu - c.unemp) * 0.12 + (PH[c.phase] ?? 0), 0.35, 1.6);
  }
  /** 産業の需要（求人の増減）0.4〜1.9 */
  indMult(ind: IndustryId): number {
    const wx = wxOf(this.h.s);
    if (!wx?.ready) return 1;
    const s = wx.industry(ind);
    let m = 1 + clamp(s.g, -20, 40) * 0.025;
    if (s.stage === 'surge') m *= 1.25; else if (s.stage === 'decline') m *= 0.75; else if (s.stage === 'glut') m *= 0.85;
    // 政府の産業政策（半導体補助金・グリーン投資・インフラ投資）
    const home = wx.country(HOME);
    for (const p of home.policies) {
      if (p.kind === 'chips' && ['chipdesign', 'foundry', 'semiequip', 'memory'].includes(ind)) m *= 1.2;
      if (p.kind === 'green' && ['renew', 'power', 'ev'].includes(ind)) m *= 1.15;
      if ((p.kind === 'infra' || p.kind === 'housing') && ['construction', 'realestate'].includes(ind)) m *= 1.15;
      if (p.ind === ind && p.kind === 'subsidy') m *= 1.15;
    }
    return clamp(m, 0.4, 1.9);
  }
  /** AI・ロボットによる自動化の進み具合 0〜1.5 */
  automation(): number {
    const wx = wxOf(this.h.s);
    const t = (this.day - (this.st.started ?? 0)) / DAYS_YEAR;
    if (!wx?.ready) return clamp(t * 0.03, 0, 1);
    const ai = wx.industry('ai'), rb = wx.industry('robotics');
    const g = (ai.size / INDUSTRY_MAP.ai.size - 1) * 0.35 + (rb.size / INDUSTRY_MAP.robotics.size - 1) * 0.25;
    return clamp(g * 0.6 + t * 0.012, 0, 1.5);
  }
  /** 新しい職業が誕生しているか */
  emerged(j: JobDef): boolean {
    if (!j.emerge) return true;
    if ('day' in j.emerge) return this.day - this.st.started >= j.emerge.day;
    const wx = wxOf(this.h.s);
    if (!wx?.ready) return false;
    return wx.industry(j.emerge.ind).size / INDUSTRY_MAP[j.emerge.ind].size >= j.emerge.size;
  }
  /** 職業の需要（将来性の表示と求人の出やすさ）0.2〜2.5 */
  jobDemand(j: JobDef): number {
    if (!this.emerged(j)) return 0;
    let ind = 1;
    if (j.inds.length) ind = j.inds.reduce((a, x) => a + this.indMult(x), 0) / j.inds.length;
    const wx = wxOf(this.h.s);
    // 人口の高齢化・労働力不足：医療・介護・物流は需要が強い
    let pop = 1;
    if (wx?.ready && (j.field === 'medical' || j.field === 'logistics')) pop = 1 + clamp(-wx.country(HOME).popG, 0, 1) * 0.25;
    const auto = 1 - (j.auto ?? 0) * this.automation() * 0.55;
    return clamp(ind * pop * Math.max(0.25, auto), 0.2, 2.5);
  }
  /** 将来性（1〜5の星） */
  outlook(j: JobDef): number {
    const d = this.jobDemand(j);
    return clamp(Math.round(j.future * 0.5 + (d - 0.6) * 3), 1, 5);
  }

  // ================= 雇用主 =================
  company(id: string) { return this.h.company(id); }
  employerName(e: EmployerRef): string { return e.kind === 'org' ? ORG_MAP[e.id]?.name ?? '（不明）' : this.company(e.id)?.name ?? '（上場廃止）'; }
  /** 企業業績（0.2〜1.5、1=標準） */
  perf(e: EmployerRef): number {
    if (e.kind === 'org') return 1;
    const c = this.company(e.id);
    if (!c) return 0.6;
    if (c.status === 'delisted') return 0.5;
    let p = 0.8 + clamp(c.growth, -0.3, 0.5) * 1.6 + (c.margin - 0.1) * 1.4 + (c.health - 3) * 0.08;
    if (c.status === 'distressed') p *= 0.4;
    return clamp(p, 0.2, 1.5);
  }
  traits(e: EmployerRef): EmployerTraits {
    const hsh = hash(e.id);
    const CULT = ['実力主義', '年功序列', '挑戦を歓迎', 'チームワーク重視', 'ワークライフバランス重視', '成果主義', '研究志向', '顧客第一'];
    const BEN = ['住宅手当', '退職金制度', '社員持株会', '資格取得支援', 'リモート勤務', '社員食堂', '育児支援', '研修制度', '健康診断・人間ドック', '確定拠出年金'];
    if (e.kind === 'org') {
      const o = ORG_MAP[e.id];
      const gov = o.kind === 'gov' || o.kind === 'univ' || o.kind === 'lab';
      return {
        payLevel: o.pay, bonusMonths: gov ? 4.4 : o.kind === 'local' ? 1 : 3.5, growth: gov ? 2 : 3, stability: gov ? 5 : o.kind === 'local' ? 2 : 4, promo: gov ? 2 : 3,
        training: gov ? 4 : 3, sat: gov ? 4 : 3, otMult: o.kind === 'hospital' || o.kind === 'law' || o.kind === 'consult' ? 1.4 : gov ? 0.8 : 1, remote: o.kind === 'consult' || o.kind === 'studio',
        culture: gov ? '年功序列' : CULT[hsh % CULT.length], benefits: BEN.filter((_, i) => ((hsh >>> i) & 1) || i === 1 || (gov && i === 8)).slice(0, 5), stock: 0,
      };
    }
    const c = this.company(e.id);
    if (!c) return { payLevel: 1, bonusMonths: 2, growth: 3, stability: 3, promo: 3, training: 3, sat: 3, otMult: 1, remote: false, culture: CULT[hsh % CULT.length], benefits: ['退職金制度'], stock: 0 };
    const size = Math.log10(Math.max(1e9, c.revenue));
    const payLevel = clamp(0.92 + (c.margin - 0.08) * 1.3 + (size - 11.3) * 0.09 + ((hsh % 11) - 5) / 100, 0.82, 1.38);
    const bonusMonths = Math.round(clamp(1.6 + c.margin * 9 + (c.health - 3) * 0.4 + ((hsh >>> 4) % 5) * 0.2, 0.5, 6) * 10) / 10;
    const growth = clamp(Math.round(3 + c.growth * 12), 1, 5);
    const stability = clamp(Math.round(c.health - (c.status === 'distressed' ? 2 : 0) + (size > 12 ? 0.5 : 0)), 1, 5);
    const culture = CULT[(hsh >>> 3) % CULT.length];
    const otMult = culture === 'ワークライフバランス重視' ? 0.6 : culture === '成果主義' || culture === '挑戦を歓迎' ? 1.3 : 1;
    const techy = ['ai', 'software', 'cloud', 'chipdesign', 'robotics', 'biotech', 'space', 'cyber', 'ev'].includes(c.ind ?? '');
    const promo = clamp(Math.round(growth * 0.6 + (culture === '実力主義' || culture === '成果主義' ? 2 : culture === '年功序列' ? 0 : 1)), 1, 5);
    const training = clamp(1 + ((hsh >>> 7) % 3) + (size > 12 ? 1 : 0) + (culture === '研究志向' ? 1 : 0), 1, 5);
    const remote = techy && ((hsh >>> 9) & 1) === 1;
    const benefits = BEN.filter((_, i) => ((hsh >>> (i + 2)) & 1) === 1 || i === 1).slice(0, 6);
    if (remote && !benefits.includes('リモート勤務')) benefits.push('リモート勤務');
    const sat = clamp(Math.round((payLevel - 0.8) * 5 + (otMult < 1 ? 1 : otMult > 1 ? -1 : 0) + stability * 0.4 + 1), 1, 5);
    const stock = techy ? Math.round((0.04 + ((hsh >>> 11) % 9) / 100) * 100) / 100 : ((hsh >>> 11) % 7 === 0 ? 0.03 : 0);
    return { payLevel, bonusMonths, growth, stability, promo, training, sat, otMult, remote, culture, benefits, stock };
  }
  /** 勤務地の給与水準（瑞穂国＝1） */
  ctyPay(cty: CountryId): number {
    if (cty === HOME) return 1;
    const d = COUNTRY_MAP[cty], h = COUNTRY_MAP[HOME];
    return clamp(Math.pow((d.gdp0 / d.pop0) / (h.gdp0 / h.pop0), 0.6), 0.45, 1.7);
  }
  employers(j: JobDef, foreign: boolean): (EmployerRef & { w: number; cty: CountryId; city: string })[] {
    const out: (EmployerRef & { w: number; cty: CountryId; city: string })[] = [];
    for (const c of this.h.s.companies) {
      if (c.status !== 'listed' || !c.ind || !j.inds.includes(c.ind)) continue;
      const cty = (c.cty ?? HOME) as CountryId;
      if ((cty !== HOME) !== foreign) continue;
      const cities = COUNTRY_MAP[cty].cities;
      out.push({ kind: 'co', id: c.id, w: Math.sqrt(Math.max(1e9, c.revenue) / 1e11) * this.perf({ kind: 'co', id: c.id }), cty, city: cities[hash(c.id) % cities.length] });
    }
    if (!foreign && j.orgs?.length) for (const o of ORGS) if (j.orgs.includes(o.kind)) out.push({ kind: 'org', id: o.id, w: o.size * (out.length ? 0.8 : 1.5), cty: HOME, city: o.city });
    return out;
  }

  // ================= 求人市場 =================
  listingTarget(): number { return Math.round(clamp(64 * this.hiringMult(), 22, 110)); }
  private makeListing(day: number, intern = false): Listing | null {
    const jobs = JOB_DEFS.filter((j) => this.emerged(j) && (!intern || (j.tier <= 3 && j.type !== 'part' && !j.certs?.length && j.field !== 'exec')));
    const w = jobs.map((j) => TIER_WEIGHT[j.tier] * this.jobDemand(j));
    let tot = w.reduce((a, b) => a + b, 0);
    if (!(tot > 0)) return null;
    for (let tries = 0; tries < 6; tries++) {
      let x = this.rnd() * tot, j = jobs[0];
      for (let i = 0; i < jobs.length; i++) { x -= w[i]; if (x <= 0) { j = jobs[i]; break; } }
      const foreign = !intern && this.rnd() < 0.14 && j.inds.length > 0;
      const emps = this.employers(j, foreign);
      if (!emps.length) continue;
      let ew = emps.reduce((a, e) => a + e.w, 0), y = this.rnd() * ew, e = emps[0];
      for (const c of emps) { y -= c.w; if (y <= 0) { e = c; break; } }
      const traits = this.traits(e);
      const perf = this.perf(e);
      const c = e.kind === 'co' ? this.company(e.id) : undefined;
      // 業績が悪い企業は採用を絞る（確率的に求人を出さない）
      if (perf < 0.6 && this.rnd() > perf) continue;
      const dem = this.jobDemand(j);
      const shortage = clamp(1 + (dem - 1) * 0.08 + (this.hiringMult(e.cty) - 1) * 0.06, 0.9, 1.15);
      const base = Math.round(j.pay * traits.payLevel * this.ctyPay(e.cty) * shortage * this.wageIdx() * (intern ? 0.55 : 1) * (0.95 + this.rnd() * 0.1) / 1000) * 1000;
      const lang = e.cty === HOME ? undefined : { skill: (e.cty === 'huaron' || e.cty === 'suikai' ? 'chinese' : 'english') as 'english' | 'chinese', lv: 40 + j.tier * 4 };
      const ratio = Math.round(clamp((2.4 / this.hiringMult(e.cty)) * (j.tier >= 4 ? 1.5 : 1) * (traits.payLevel > 1.12 ? 1.4 : 1) * (dem > 1.3 ? 0.7 : 1) * (0.8 + this.rnd() * 0.5), 0.5, 14) * 10) / 10;
      const openings = Math.max(1, Math.round((j.tier <= 2 ? 3 : 1.5) * (0.5 + this.rnd()) * perf));
      return {
        id: this.st.nextId++, emp: { kind: e.kind, id: e.id }, name: e.kind === 'co' ? c!.name : ORG_MAP[e.id].name, cty: e.cty, city: e.city, job: j.id,
        base, type: intern ? 'part' : j.type, openings, ratio, posted: day, until: day + 18 + Math.floor(this.rnd() * 22), traits, lang, intern: intern || undefined,
      };
    }
    return null;
  }
  /** 求人の入れ替え：締切の過ぎたものを外し、景気に応じた件数まで補充 */
  refreshListings(day: number, full = false) {
    const st = this.st;
    st.listings = st.listings.filter((l) => l.until >= day && (l.emp.kind === 'org' || this.company(l.emp.id)?.status === 'listed'));
    // 業績が悪化した企業は掲載中の求人を取り下げることがある
    st.listings = st.listings.filter((l) => { const p = this.perf(l.emp); return p >= 0.45 || this.rnd() < 0.85; });
    const target = this.listingTarget();
    const need = Math.max(0, target - st.listings.filter((l) => !l.intern).length);
    const add = full ? need : Math.min(need, Math.ceil(target * 0.08));
    for (let i = 0; i < add; i++) { const l = this.makeListing(day); if (l) st.listings.push(l); }
    // 在学中はインターンシップの求人も出る
    if (st.school && !st.school.leave) {
      const n = st.listings.filter((l) => l.intern).length;
      for (let i = n; i < 4; i++) { const l = this.makeListing(day, true); if (l) st.listings.push(l); }
    } else st.listings = st.listings.filter((l) => !l.intern);
  }

  // ================= 学歴・資格・経験 =================
  degreeLevel(): number { return Math.max(0, ...this.st.degrees.map((d) => d.level)); }
  degreeName(): string { const top = [...this.st.degrees].sort((a, b) => b.level - a.level)[0]; return top ? top.name : DEGREE_LEVEL_NAME[0]; }
  hasCert(id: CertId): boolean { const c = this.st.certs.find((x) => x.id === id); return !!c && (c.until === null || c.until >= this.day); }
  expYears(fields: string[]): number { return fields.reduce((a, f) => a + (this.st.exp[f] ?? 0), 0) / DAYS_YEAR; }

  /** 応募条件の判定。blocks があると応募できない */
  check(j: JobDef, l?: Listing) {
    const blocks: string[] = [];
    const gaps: { skill: SkillId; need: number; have: number }[] = [];
    let ratioSum = 0, n = 0;
    for (const [k, need] of Object.entries(j.skills) as [SkillId, number][]) {
      const have = this.level(k);
      if (have < need) gaps.push({ skill: k, need, have });
      if (have < need * 0.55 - 2) blocks.push(`${SKILL_MAP[k].name}が大きく不足（${have}／推奨${need}）`);
      ratioSum += clamp(need > 0 ? have / need : 1, 0, 1.25); n++;
    }
    if (l?.lang) {
      const have = this.level(l.lang.skill);
      if (have < l.lang.lv) { gaps.push({ skill: l.lang.skill, need: l.lang.lv, have }); if (have < l.lang.lv - 12) blocks.push(`海外勤務のため${SKILL_MAP[l.lang.skill].name}Lv${l.lang.lv}程度が必要`); }
    }
    const missingCerts = (j.certs ?? []).filter((c) => !this.hasCert(c));
    for (const c of missingCerts) blocks.push(`必須資格「${CERT_MAP[c].name}」がない`);
    if (j.degree !== undefined && this.degreeLevel() < j.degree) blocks.push(`学歴：${DEGREE_LEVEL_NAME[j.degree]}以上が必要`);
    if (j.spec?.length && !this.st.degrees.some((d) => j.spec!.includes(d.spec))) blocks.push(`専攻：${j.spec.map(specName).join('・')}の学位が必要`);
    // 経営層の職（事業部長・COO・CEO）は、どの分野の実務経験でも数える（v26.4 で修正。以前は「経営」分野だけを数えていた）
    const fields = expFieldsOf(j);
    const have = this.expYears(fields);
    let expScore = 1;
    if (j.exp) {
      const alt = j.expOrCert && j.expOrCert.certs.some((c) => this.hasCert(c));
      if (have < j.exp && !alt) {
        if (have < j.exp * 0.5) blocks.push(`関連実務経験${j.exp}年以上が必要（現在${have.toFixed(1)}年）${j.expOrCert ? `。または資格「${j.expOrCert.certs.map((c) => CERT_MAP[c].name).join('／')}」` : ''}`);
        expScore = have / j.exp;
      }
    } else if (j.expOrCert) {
      const alt = j.expOrCert.certs.some((c) => this.hasCert(c));
      const h2 = this.expYears(expFieldsOf(j));
      if (!alt && h2 < j.expOrCert.years) {
        if (h2 < j.expOrCert.years * 0.5) blocks.push(`実務経験${j.expOrCert.years}年以上、または資格「${j.expOrCert.certs.map((c) => CERT_MAP[c].name).join('／')}」が必要`);
        expScore = h2 / j.expOrCert.years;
      }
    }
    if (j.mgmtExp) {
      const m = (this.st.exp.mgmt ?? 0) / DAYS_YEAR;
      if (m < j.mgmtExp * 0.5) blocks.push(`管理職経験${j.mgmtExp}年以上が必要（現在${m.toFixed(1)}年）`);
      else if (m < j.mgmtExp) expScore = Math.min(expScore, m / j.mgmtExp);
    }
    // 在学中（全日制）は短時間の仕事だけ
    if (this.st.school && !this.st.school.leave && this.st.school.mode === 'full' && j.hours > 6 && !l?.intern) blocks.push('全日制の学校に在学中のため、短時間の仕事（インターン・アルバイト）のみ');
    const skillScore = n ? ratioSum / n : 1;
    // 関連職種の経験（同じ職種・同じ分野）
    const same = (this.st.exp[`job:${j.id}`] ?? 0) / DAYS_YEAR;
    const related = this.expYears([j.field]);
    const bonus = Math.min(10, same * 4 + related * 1.5);
    const certBonus = (CERT_DEFS.filter((c) => c.field === j.field && this.hasCert(c.id)).length) * 3;
    const degBonus = Math.max(0, this.degreeLevel() - (j.degree ?? 0)) * 2;
    const score = clamp(skillScore * 62 + clamp(expScore, 0, 1) * 18 + bonus + certBonus + degBonus, 0, 100);
    return { ok: blocks.length === 0, blocks, gaps, missingCerts, skillScore, expScore, score };
  }
  /** 面接の出来（コミュニケーション・交渉・疲労・ストレス） */
  interviewPower(): number {
    const L = this.st.life;
    const fat = this.st.casual ? 0 : Math.max(0, L.fatigue - 55) * 0.25 + Math.max(0, L.stress - 60) * 0.15;
    return clamp(40 + this.level('comm') * 0.55 + this.level('negotiation') * 0.2 + (L.motivation - 50) * 0.1 - fat, 10, 100);
  }
  /** 合格の基準点（応募倍率・企業の採用方針で変わる） */
  hireBar(l: Listing, stage: 'doc' | 'int'): number {
    const strict = l.traits.payLevel > 1.15 ? 4 : 0;
    const policy = l.traits.culture === '実力主義' || l.traits.culture === '成果主義' ? 2 : l.traits.culture === '年功序列' ? -1 : 0;
    return (stage === 'doc' ? 48 : 55) + Math.log2(Math.max(0.5, l.ratio)) * 5 + strict + policy;
  }
  /** 採用見込み（表示用・概算 0〜1） */
  chance(l: Listing): number {
    const j = JOB_MAP[l.job];
    const c = this.check(j, l);
    if (!c.ok) return 0;
    const p1 = 1 / (1 + Math.exp(-(c.score - this.hireBar(l, 'doc')) / 6));
    const ints = c.score * 0.55 + this.interviewPower() * 0.45;
    const p2 = 1 / (1 + Math.exp(-(ints - this.hireBar(l, 'int')) / 6));
    return clamp(p1 * p2, 0, 0.97);
  }
  /** 中途入社の役職（経験年数とスキルで決まる。課長まで） */
  startRank(j: JobDef): number {
    const lad = ladderOf(j);
    const yrs = this.expYears(expFieldsOf(j));
    const core = this.coreLevel(j);
    let r = 0;
    for (let i = 1; i < Math.min(lad.length, 6); i++) {
      const R = lad[i];
      if (yrs >= R.years * 0.85 && core >= (R.core ?? 0) && Object.entries(R.skills ?? {}).every(([k, v]) => this.level(k as SkillId) >= (v ?? 0))) r = i; else break;
    }
    return r;
  }
  coreLevel(j: JobDef): number {
    const ks = Object.keys(j.skills) as SkillId[];
    const list = ks.length ? ks : j.grow.map((g) => g[0]);
    return list.reduce((a, k) => a + this.level(k), 0) / Math.max(1, list.length);
  }

  // ================= 応募・選考 =================
  apply(listingId: number): Result<Application> {
    const st = this.st, l = st.listings.find((x) => x.id === listingId);
    if (!l) return ng('求人が見つかりません（締め切られた可能性があります）');
    if (st.apps.some((a) => a.listing.id === listingId && ['doc', 'interview', 'offer'].includes(a.stage))) return ng('この求人には応募済みです');
    if (st.apps.filter((a) => ['doc', 'interview', 'offer'].includes(a.stage)).length >= MAX_APPS) return ng(`同時に選考を進められるのは${MAX_APPS}社までです`);
    if (st.job && st.job.emp.id === l.emp.id && st.job.job === l.job) return ng('現在の勤務先の同じ職種です');
    const c = this.check(JOB_MAP[l.job], l);
    if (!c.ok) return ng(c.blocks[0]);
    const a: Application = { id: st.nextId++, listing: { ...l }, applied: this.day, stage: 'doc', next: this.day + 2 };
    st.apps.unshift(a);
    if (st.apps.length > 40) st.apps.length = 40;
    this.logEv(`${l.name}の「${JOB_MAP[l.job].name}」に応募`, 'neu');
    this.h.changed();
    return ok(a);
  }
  withdraw(appId: number): Result {
    const a = this.st.apps.find((x) => x.id === appId);
    if (!a || !['doc', 'interview', 'offer'].includes(a.stage)) return ng('取り下げできる応募がありません');
    a.stage = 'withdrawn'; a.note = '辞退しました';
    this.h.changed();
    return ok();
  }
  private progressApps(d: number) {
    const st = this.st;
    for (const a of st.apps) {
      if (a.stage === 'offer' && a.offer && d > a.offer.until) { a.stage = 'expired'; a.note = '回答期限を過ぎたため内定は取り消されました'; continue; }
      if (a.next > d || !(a.stage === 'doc' || a.stage === 'interview')) continue;
      const j = JOB_MAP[a.listing.job];
      const c = this.check(j, a.listing);
      if (a.stage === 'doc') {
        const s = c.score + (this.rnd() - 0.5) * 16;
        a.docScore = Math.round(clamp(s, 0, 100));
        if (!c.ok || s < this.hireBar(a.listing, 'doc')) {
          a.stage = 'rejected';
          a.note = !c.ok ? c.blocks[0] : c.gaps.length ? `書類選考で不合格。不足：${c.gaps.slice(0, 2).map((g) => SKILL_MAP[g.skill].name).join('・')}` : '書類選考で不合格（応募者が多かった）';
          this.logEv(`${a.listing.name}：書類選考不合格`, 'neg');
          this.h.notify(`${a.listing.name}の書類選考は不合格でした`, 'neg');
        } else { a.stage = 'interview'; a.next = d + 3; this.h.notify(`${a.listing.name}の書類選考を通過。面接は${3}日後`, 'pos'); }
      } else {
        const s = c.score * 0.55 + this.interviewPower() * 0.45 + (this.rnd() - 0.5) * 18;
        a.intScore = Math.round(clamp(s, 0, 100));
        if (!c.ok || s < this.hireBar(a.listing, 'int')) {
          a.stage = 'rejected'; a.note = this.level('comm') < 40 ? '面接で不合格（コミュニケーション力を高めると有利）' : '面接で不合格（他の候補者が採用された）';
          this.logEv(`${a.listing.name}：面接不合格`, 'neg');
          this.h.notify(`${a.listing.name}の面接は不合格でした`, 'neg');
        } else {
          const rank = a.listing.intern ? 0 : this.startRank(j);
          const pay = Math.round(a.listing.base * ladderOf(j)[rank].mult);
          a.stage = 'offer'; a.offer = { rank, pay, until: d + 7 };
          this.logEv(`${a.listing.name}から内定（月給${yen(pay)}）`, 'gold');
          this.h.notify(`内定！ ${a.listing.name}「${j.name}」月給${yen(pay)}`, 'gold');
          this.h.sound('offer');
        }
      }
    }
  }
  /** 内定を承諾する。negotiate=true なら給与交渉（交渉スキルで成功率・上げ幅が変わる。失敗しても内定は取り消されない） */
  accept(appId: number, negotiate = false): Result<{ raise: number }> {
    const st = this.st, a = st.apps.find((x) => x.id === appId);
    if (!a || a.stage !== 'offer' || !a.offer) return ng('承諾できる内定がありません');
    const j = JOB_MAP[a.listing.job];
    // 内定から入社までの間に必須資格が失効した場合は入社できない（以前は確認していなかった）
    const lapsed = (j.certs ?? []).filter((c) => !this.hasCert(c));
    if (lapsed.length) return ng(`必須資格「${lapsed.map((c) => CERT_MAP[c].name).join('・')}」が有効でないため入社できません`);
    if (st.school && st.school.mode === 'full' && !st.school.leave && j.hours > 6 && !a.listing.intern) return ng('全日制の学校に在学中は、フルタイムの仕事に就けません');
    let raise = 0;
    if (negotiate && !a.offer.negotiated) {
      a.offer.negotiated = true;
      const lv = this.level('negotiation');
      if (this.rnd() < 0.35 + lv / 160) raise = Math.round(clamp(0.02 + lv / 1200, 0.02, 0.09) * 1000) / 1000;
    }
    if (st.job) this.leave(st.job.intern ? 'school' : 'switch');
    const base = Math.round(a.listing.base * (1 + raise));
    const rank = a.offer.rank;
    st.job = {
      emp: a.listing.emp, name: a.listing.name, cty: a.listing.cty, city: a.listing.city, job: j.id, type: a.listing.type, traits: a.listing.traits,
      base, rank, rankSince: this.day, start: this.day, eval: 55, contractEnd: a.listing.type === 'contract' ? this.day + DAYS_YEAR : undefined,
      raisedYear: Math.floor(this.day / DAYS_YEAR), promoChecked: this.day, intern: a.listing.intern,
    };
    a.stage = 'accepted';
    this.road?.onDone('job', j.id, `「${j.name}」に就職`);
    for (const o of st.apps) if (o !== a && ['doc', 'interview', 'offer'].includes(o.stage)) { o.stage = 'withdrawn'; o.note = '他社に入社したため辞退'; }
    const L = st.listings.find((x) => x.id === a.listing.id);
    if (L && --L.openings <= 0) st.listings = st.listings.filter((x) => x !== L);
    if (st.mode !== 'normal') st.mode = 'normal';
    st.unemp = null;
    st.life.motivation = clamp(st.life.motivation + 15, 0, 100);
    this.logEv(`${a.listing.name}に入社（${j.name}・${ladderOf(j)[rank].name}）${raise ? `。給与交渉で+${(raise * 100).toFixed(1)}%` : ''}`, 'gold');
    this.h.notify(`${a.listing.name}に入社しました${raise ? `（交渉で月給+${(raise * 100).toFixed(1)}%）` : negotiate ? '（給与交渉は不調。提示額で入社）' : ''}`, 'gold');
    this.h.sound('hired');
    this.h.changed();
    return ok({ raise });
  }
  decline(appId: number): Result {
    const a = this.st.apps.find((x) => x.id === appId);
    if (!a || a.stage !== 'offer') return ng('辞退できる内定がありません');
    a.stage = 'declined'; a.note = '内定を辞退しました';
    this.h.changed();
    return ok();
  }

  // ================= 在職・退職 =================
  jobDef(): JobDef | null { return this.st.job ? JOB_MAP[this.st.job.job] : null; }
  /** 現在の月給（基本給×役職倍率） */
  monthlyPay(e: Employment | null = this.st.job): number {
    if (!e) return 0;
    const j = JOB_MAP[e.job];
    return Math.round(e.base * ladderOf(j)[e.rank].mult);
  }
  rankName(e: Employment | null = this.st.job): string { if (!e) return '—'; return ladderOf(JOB_MAP[e.job])[e.rank].name; }
  tenureYears(e: Employment | null = this.st.job): number { return e ? (this.day - e.start) / DAYS_YEAR : 0; }
  /** 退職金（勤続3年以上・正社員） */
  severance(reason: 'quit' | 'layoff' | 'bankrupt' | 'retire'): number {
    const e = this.st.job;
    if (!e || e.type !== 'full') return 0;
    const yrs = this.tenureYears(e);
    if (yrs < 3 && reason !== 'layoff') return 0;
    const m = reason === 'quit' ? 0.5 : reason === 'bankrupt' ? 0.3 : 1;
    return Math.round(this.monthlyPay(e) * yrs * m * (e.traits.benefits.includes('退職金制度') ? 1 : 0.4));
  }
  private leave(reason: 'quit' | 'layoff' | 'bankrupt' | 'contract' | 'switch' | 'retire' | 'independent' | 'school') {
    const st = this.st, e = st.job;
    if (!e) return;
    // 退職月の給与（日割り）を精算
    this.payroll(this.day, true);
    // 「退職して資産運用に専念」の満額の退職金は、経済的自立を達成している場合だけ（以前は誰でも満額で、
    // 退職→通常に戻る→再就職を繰り返すと自己都合退職の2倍を受け取れた）
    const sev = this.severance(reason === 'layoff' || reason === 'contract' ? 'layoff' : reason === 'bankrupt' ? 'bankrupt' : reason === 'retire' && st.fiHit ? 'retire' : 'quit');
    if (sev > 0) { this.h.earn(sev, 'salary', `退職金（${e.name}）`); st.totals.severance += sev; }
    st.history.unshift({ name: e.name, job: e.job, rank: this.rankName(e), start: e.start, end: this.day, reason, pay: this.monthlyPay(e), severance: sev || undefined });
    if (st.history.length > 50) st.history.length = 50;
    // 失業手当（会社都合・契約満了は待期なし、自己都合は2か月待ち）
    if (reason !== 'switch' && reason !== 'school' && e.type !== 'part' && this.tenureYears(e) >= 0.5) {
      const amount = Math.round(Math.min(this.monthlyPay(e) * 0.6, 330_000 * this.wageIdx()));
      st.unemp = reason === 'quit' || reason === 'independent' || reason === 'retire' ? { left: reason === 'quit' ? 3 : 0, amount, wait: 2 } : { left: 6, amount, wait: 0 };
      if (st.unemp.left === 0) st.unemp = null;
    }
    st.job = null;
  }
  quit(): Result {
    if (!this.st.job) return ng('勤務先がありません');
    const name = this.st.job.name;
    this.leave('quit');
    this.logEv(`${name}を自己都合で退職`, 'neu');
    this.h.notify(`${name}を退職しました`, 'neu');
    this.h.changed();
    return ok();
  }
  /** 独立（フリーランス）：副業案件に日中の時間を使える。報酬+15% */
  goFreelance(): Result {
    if (this.st.job) this.leave('independent');
    this.st.mode = 'freelance';
    this.applyTemplate('freelance');
    this.logEv('独立してフリーランスになった', 'gold');
    this.h.changed();
    return ok();
  }
  /** 退職して投資・事業に専念（経済的自立後の選択。強制はしない） */
  retire(): Result {
    if (this.st.job) this.leave('retire');
    this.st.mode = 'retired';
    this.logEv('仕事を辞めて資産運用と事業に専念', 'gold');
    this.h.changed();
    return ok();
  }
  backToNormal(): Result { this.st.mode = 'normal'; this.h.changed(); return ok(); }

  // ================= 講座 =================
  courseEff(c: CourseDef): number {
    // 前提スキルに届かない講座は効率が下がる（最大で半分）
    let worst = 1;
    for (const [k, need] of Object.entries(c.pre) as [SkillId, number][]) {
      const have = this.level(k);
      if (have < need) worst = Math.min(worst, clamp(0.5 + (have / Math.max(1, need)) * 0.5, 0.5, 1));
    }
    return worst;
  }
  courseFee(c: CourseDef): number { return Math.round(c.cost * (1 - this.eduDiscount()) / 100) * 100; }
  enroll(id: string, opt: { repeat?: boolean; auto?: boolean; road?: boolean } = {}): Result {
    const st = this.st, c = COURSE_MAP[id];
    if (!c) return ng('講座が見つかりません');
    if (st.courses.some((x) => x.id === id)) return ng('受講中です');
    if (st.courses.length >= MAX_COURSES) return ng(`同時に受講できるのは${MAX_COURSES}講座までです`);
    const fee = this.courseFee(c);
    if (fee > 0 && !this.h.pay(fee, 'edu', `受講料：${c.name}${opt.road ? '（ロードマップ・自動）' : opt.auto ? '（自動）' : ''}`)) return ng(`受講料 ${yen(fee)} が足りません`);
    st.totals.edu += fee;
    st.courses.push({ id, h: 0, start: this.day, xp: 0, ...(opt.repeat ? { repeat: true } : {}) });
    // 予約していた講座を手動で始めた場合は予約から外す
    st.queue = (st.queue ?? []).filter((x) => x !== id);
    this.logEv(`講座「${c.name}」の受講を開始${opt.road ? '（キャリアロードマップ）' : opt.auto ? '（予約・自動再受講）' : ''}`, 'neu');
    if (!opt.auto) this.h.sound('enroll');
    this.h.changed();
    return ok();
  }
  /** 修了後の自動再受講の切り替え */
  setRepeat(id: string, on: boolean): Result {
    const e = this.st.courses.find((x) => x.id === id);
    if (!e) return ng('受講していません');
    if (on) e.repeat = true; else delete e.repeat;
    this.h.changed();
    return ok();
  }
  /** 次に受講する講座の予約 */
  queueCourse(id: string): Result {
    const st = this.st, c = COURSE_MAP[id];
    if (!c) return ng('講座が見つかりません');
    const q = (st.queue ??= []);
    if (q.includes(id)) return ng('すでに予約しています');
    if (st.courses.some((x) => x.id === id)) return ng('受講中の講座は「修了したら自動で再受講」を使ってください');
    if (q.length >= MAX_QUEUE) return ng(`予約できるのは${MAX_QUEUE}講座までです`);
    q.push(id);
    st.queueNote = null;
    this.h.changed();
    // 空きがあればすぐに始める
    this.fillFromQueue();
    return ok();
  }
  unqueueCourse(id: string): Result {
    const st = this.st;
    if (!(st.queue ?? []).includes(id)) return ng('予約していません');
    st.queue = st.queue!.filter((x) => x !== id);
    st.queueNote = null;
    this.h.changed();
    return ok();
  }
  /** 予約の順番を入れ替える（dir: -1＝前へ、1＝後ろへ） */
  moveQueue(id: string, dir: -1 | 1): Result {
    const q = this.st.queue ?? [];
    const i = q.indexOf(id), j = i + dir;
    if (i < 0 || j < 0 || j >= q.length) return ng('動かせません');
    [q[i], q[j]] = [q[j], q[i]];
    this.h.changed();
    return ok();
  }
  /** 受講枠に空きがあれば、予約の先頭から順に受講を始める。受講料が足りなければ待つ（通知は1回だけ） */
  private fillFromQueue() {
    const st = this.st;
    const q = (st.queue ??= []);
    let started = 0;
    while (q.length && st.courses.length < MAX_COURSES) {
      const id = q[0];
      const c = COURSE_MAP[id];
      if (!c || st.courses.some((x) => x.id === id)) { q.shift(); continue; }
      const r = this.enroll(id, { auto: true });
      if (!r.ok) {
        const note = `予約の講座「${c.name}」を始められません：${r.error}`;
        if (st.queueNote !== note) { st.queueNote = note; this.h.notify(note, 'neg'); }
        break;
      }
      started++;
    }
    if (started) { st.queueNote = null; this.h.notify(`予約していた講座の受講を${started}件始めました`, 'pos'); }
  }
  dropCourse(id: string): Result {
    const st = this.st;
    if (!st.courses.some((x) => x.id === id)) return ng('受講していません');
    st.courses = st.courses.filter((x) => x.id !== id);
    this.fillFromQueue();
    this.h.changed();
    return ok();
  }
  /** 講座の学習（hours 時間）。経験値は講座の上限まで */
  private studyCourse(e: CourseEnrollLike, hours: number, eff: number) {
    const c = COURSE_MAP[e.id];
    if (!c || hours <= 0) return;
    const ce = this.courseEff(c) * eff;
    const h = Math.min(hours, c.hours - e.h);
    e.h += h;
    for (const [k, w] of Object.entries(c.gains) as [SkillId, number][]) {
      const amt = h * XP_PER_HOUR * ce * w;
      if (this.level(k) < c.cap) { this.addXp(k, amt, c.cap); e.xp += amt; }
    }
    if (e.h >= c.hours - 1e-6) this.completeCourse(e);
  }
  private completeCourse(e: CourseEnrollLike) {
    const st = this.st, c = COURSE_MAP[e.id];
    const first = !st.done.some((x) => x.id === e.id);
    // 修了ボーナス（初回のみ・学習時間の25%ぶん）
    if (first) for (const [k, w] of Object.entries(c.gains) as [SkillId, number][]) this.addXp(k, c.hours * XP_PER_HOUR * 0.25 * w, c.cap);
    st.done.unshift({ id: c.id, d: this.day, xp: Math.round(e.xp) });
    if (st.done.length > 200) st.done.length = 200;
    st.courses = st.courses.filter((x) => x.id !== e.id);
    st.life.motivation = clamp(st.life.motivation + 6, 0, 100);
    this.logEv(`講座「${c.name}」を修了${first ? '' : '（再受講）'}`, 'pos');
    this.road?.onDone('course', c.id, c.name);
    this.h.notify(`講座「${c.name}」を修了しました`, 'pos');
    this.h.sound('course');
    // 自動再受講：講座の上限レベルに全スキルが届いたら、もう効果がないので止める
    if ((e as CourseEnrollLike).repeat) {
      const useful = (Object.keys(c.gains) as SkillId[]).some((k) => this.level(k) < c.cap);
      if (!useful) this.h.notify(`「${c.name}」で伸ばせるスキルが講座の上限（Lv${c.cap}）に達したため、自動再受講を終了しました`, 'neu');
      else {
        const r = this.enroll(c.id, { repeat: true, auto: true });
        if (!r.ok) this.h.notify(`「${c.name}」を自動で再受講できませんでした：${r.error}`, 'neg');
      }
    }
    this.fillFromQueue();
  }

  // ================= 学校 =================
  programFee(p: ProgramDef, mode: StudyMode): number { return Math.round(p.fee * MODE_FEE[mode] * (1 - this.eduDiscount()) / 1000) * 1000; }
  programCheck(p: ProgramDef, mode: StudyMode) {
    const blocks: string[] = [];
    if (!p.modes.includes(mode)) blocks.push('この課程にない通学形態です');
    if (p.req.degree !== undefined && this.degreeLevel() < p.req.degree) blocks.push(`${DEGREE_LEVEL_NAME[p.req.degree]}以上が必要`);
    if (p.req.spec?.length && !this.st.degrees.some((d) => p.req.spec!.includes(d.spec))) blocks.push('指定の学位が必要');
    if (p.req.exp && this.expYears(Object.keys(this.st.exp).filter((k) => !k.startsWith('job:') && k !== 'mgmt')) < p.req.exp) blocks.push(`実務経験${p.req.exp}年以上が必要`);
    if (mode === 'full' && this.st.job && JOB_MAP[this.st.job.job].hours > 6 && !this.st.job.intern) blocks.push('全日制はフルタイムの仕事と両立できません（退職するか、夜間・通信を選択）');
    if (this.st.degrees.some((d) => d.name === p.grant.name && d.school === p.school) && p.grant.level > 0) blocks.push('この学位はすでに持っています');
    const gaps = Object.entries(p.req.skills ?? {}).filter(([k, v]) => this.level(k as SkillId) < (v ?? 0)).map(([k, v]) => ({ skill: k as SkillId, need: v ?? 0, have: this.level(k as SkillId) }));
    const sc = Object.entries(p.req.skills ?? {}).reduce((a, [k, v]) => a + clamp(this.level(k as SkillId) / Math.max(1, v ?? 1), 0, 1.25), 0) / Math.max(1, Object.keys(p.req.skills ?? {}).length);
    return { ok: blocks.length === 0, blocks, gaps, score: Object.keys(p.req.skills ?? {}).length ? sc : 1.1 };
  }
  examFeeFor(p: ProgramDef) { return p.school === 'kunren' ? 0 : 30_000; }
  applySchool(prog: string, mode: StudyMode): Result {
    const st = this.st, p = PROGRAM_MAP[prog];
    if (!p) return ng('課程が見つかりません');
    if (st.school) return ng('在学中は別の学校に出願できません');
    if (st.schoolApps.some((a) => a.prog === prog && (!a.result || (a.result === 'pass' && (a.until ?? 0) >= this.day)))) return ng('出願済みです');
    const c = this.programCheck(p, mode);
    if (!c.ok) return ng(c.blocks[0]);
    const fee = this.examFeeFor(p);
    if (fee && !this.h.pay(fee, 'edu', `入学検定料：${SCHOOL_MAP[p.school].name}`)) return ng(`検定料 ${yen(fee)} が足りません`);
    st.totals.edu += fee;
    st.schoolApps.unshift({ prog, mode, applied: this.day, decide: this.day + (p.school === 'kunren' ? 3 : 8) });
    if (st.schoolApps.length > 20) st.schoolApps.length = 20;
    this.logEv(`${SCHOOL_MAP[p.school].name}「${p.name}」に出願`, 'neu');
    this.h.changed();
    return ok();
  }
  private decideSchools(d: number) {
    for (const a of this.st.schoolApps) {
      if (a.result || a.decide > d) continue;
      const p = PROGRAM_MAP[a.prog];
      const c = this.programCheck(p, a.mode);
      const s = c.score * 75 + this.rnd() * 25 + (p.school === 'kunren' ? 30 : 0);
      a.score = Math.round(clamp(s, 0, 100));
      a.result = c.blocks.filter((b) => !b.includes('フルタイム')).length === 0 && s >= 70 ? 'pass' : 'fail';
      a.until = d + 20;
      if (a.result === 'pass') { this.h.notify(`${SCHOOL_MAP[p.school].name}に合格！ 入学手続きをしてください`, 'gold'); this.h.sound('offer'); this.logEv(`${SCHOOL_MAP[p.school].name}「${p.name}」に合格`, 'gold'); }
      else { this.h.notify(`${SCHOOL_MAP[p.school].name}は不合格でした`, 'neg'); this.logEv(`${SCHOOL_MAP[p.school].name}「${p.name}」不合格${c.gaps.length ? `（不足：${c.gaps.map((g) => SKILL_MAP[g.skill].name).join('・')}）` : ''}`, 'neg'); }
    }
  }
  enrollSchool(prog: string): Result {
    const st = this.st;
    const a = st.schoolApps.find((x) => x.prog === prog && x.result === 'pass' && (x.until ?? 0) >= this.day);
    if (!a) return ng('合格した出願がありません');
    if (st.school) return ng('すでに在学中です');
    const p = PROGRAM_MAP[prog];
    const c = this.programCheck(p, a.mode);
    if (!c.ok) return ng(c.blocks[0]);
    const fee0 = p.entry + this.programFee(p, a.mode);
    const fee = fee0 - Math.min(fee0, this.h.eduAid?.(fee0, prog) ?? 0);
    if (fee > 0 && !this.h.pay(fee, 'edu', `入学金・学費（1年目）：${SCHOOL_MAP[p.school].name}`)) return ng(`入学金と1年目の学費 ${yen(fee)} が足りません`);
    st.totals.edu += fee;
    st.school = { prog, mode: a.mode, start: this.day, h: 0, paidYears: 1 };
    a.until = this.day - 1;
    if (a.mode === 'full') this.applyTemplate('school');
    this.logEv(`${SCHOOL_MAP[p.school].name}「${p.name}」に入学（${a.mode === 'full' ? '全日制' : a.mode === 'evening' ? '夜間' : '通信制'}）`, 'gold');
    this.h.sound('enroll');
    this.refreshListings(this.day);
    this.h.changed();
    return ok();
  }
  /** v34 人生モードの18歳の進学：子どもの頃の学びで入学の条件を満たしていれば、出願・選考なしで入学する（入学金と1年目の学費は支援・奨学金→本人の現金） */
  enrollDirect(prog: string, mode: StudyMode): Result {
    const st = this.st, p = PROGRAM_MAP[prog];
    if (!p) return ng('課程が見つかりません');
    if (st.school) return ng('すでに在学中です');
    const c = this.programCheck(p, mode);
    if (!c.ok) return ng(c.blocks[0]);
    const fee0 = p.entry + this.programFee(p, mode);
    const fee = fee0 - Math.min(fee0, this.h.eduAid?.(fee0, prog) ?? 0);
    if (fee > 0 && !this.h.pay(fee, 'edu', `入学金・学費（1年目）：${SCHOOL_MAP[p.school].name}`)) return ng(`入学金と1年目の学費 ${yen(fee)} が足りません`);
    st.totals.edu += fee;
    st.school = { prog, mode, start: this.day, h: 0, paidYears: 1 };
    if (mode === 'full') this.applyTemplate('school');
    this.logEv(`${SCHOOL_MAP[p.school].name}「${p.name}」に入学（${mode === 'full' ? '全日制' : mode === 'evening' ? '夜間' : '通信制'}）`, 'gold');
    this.refreshListings(this.day);
    this.h.changed();
    return ok();
  }
  dropSchool(): Result {
    const st = this.st;
    if (!st.school) return ng('在学していません');
    st.schoolLog.unshift({ prog: st.school.prog, mode: st.school.mode, start: st.school.start, end: this.day, result: 'drop' });
    st.school = null;
    if (st.sched.template === 'school') this.applyTemplate('balance');
    this.logEv('学校を退学', 'neg');
    this.h.changed();
    return ok();
  }
  schoolNeed(p: ProgramDef) { return Math.round(p.years * HOURS_PER_YEAR); }
  private studySchool(hours: number, eff: number) {
    const st = this.st, e = st.school;
    if (!e || e.leave || hours <= 0) return;
    const p = PROGRAM_MAP[e.prog];
    e.h += hours;
    for (const [k, w, cap] of p.gains) this.addXp(k, hours * XP_PER_HOUR * eff * w * 0.9, cap);
  }
  private checkGraduation(d: number) {
    const st = this.st, e = st.school;
    if (!e) return;
    const p = PROGRAM_MAP[e.prog];
    // 学費：入学から1年ごと
    const yrs = Math.floor((d - e.start) / DAYS_YEAR) + 1;
    if (yrs > e.paidYears && yrs <= Math.ceil(p.years * 2)) {
      const fee0 = this.programFee(p, e.mode);
      // 家族の支援・奨学金は、本人が払える年だけ請求の前にあてる（休学中に二重にあてない）
      const aid = e.aidY === yrs ? (e.aid ?? 0) : Math.min(fee0, this.h.eduAid?.(fee0, e.prog) ?? 0);
      if (aid > 0) { e.aidY = yrs; e.aid = aid; }
      const fee = fee0 - aid;
      if (fee <= 0 || this.h.pay(fee, 'edu', `学費（${yrs}年目）：${SCHOOL_MAP[p.school].name}`)) { e.paidYears = yrs; e.leave = false; st.totals.edu += fee; }
      else if (!e.leave) { e.leave = true; this.h.notify(`学費 ${yen(fee)} が払えないため休学になりました（入金後に自動で復学）`, 'neg'); this.logEv('学費未納で休学', 'neg'); }
    }
    const minDays = Math.round(p.years * DAYS_YEAR) - 2;
    if (e.h >= this.schoolNeed(p) && d - e.start >= minDays) {
      st.degrees.push({ level: p.grant.level, spec: p.grant.spec, name: p.grant.name, school: p.school, d });
      st.schoolLog.unshift({ prog: e.prog, mode: e.mode, start: e.start, end: d, result: 'grad' });
      st.school = null;
      if (st.sched.template === 'school') this.applyTemplate('balance');
      st.life.motivation = clamp(st.life.motivation + 15, 0, 100);
      this.logEv(`${SCHOOL_MAP[p.school].name}を卒業：${p.grant.name}`, 'gold');
      this.road?.onDone('school', p.id, `${SCHOOL_MAP[p.school].name}「${p.name}」`);
      this.h.notify(`卒業おめでとう！ ${p.grant.name}を取得`, 'gold');
      this.h.sound('cert');
      st.listings = st.listings.filter((l) => !l.intern);
    }
  }

  // ================= 資格 =================
  /** 次の試験日（from 日以降、申込は前日まで） */
  nextExamDay(c: CertDef, from = this.day + 1): number {
    for (let y = Math.floor(from / DAYS_YEAR); y < Math.floor(from / DAYS_YEAR) + 3; y++) {
      const days = c.months.map((m) => y * DAYS_YEAR + ((m + 8) % 12) * DAYS_MONTH + 14).sort((a, b) => a - b);
      for (const dd of days) if (dd >= from) return dd;
    }
    return from + DAYS_YEAR;
  }
  certElig(c: CertDef): string[] {
    const out: string[] = [];
    const e = c.elig;
    if (!e) return out;
    if (e.degree !== undefined && this.degreeLevel() < e.degree) out.push(`${DEGREE_LEVEL_NAME[e.degree]}以上`);
    if (e.spec?.length && !this.st.degrees.some((d) => e.spec!.includes(d.spec))) out.push(`${e.spec.map(specName).join('・')}の学位`);
    if (e.exp && this.expYears(e.expFields ?? Object.keys(this.st.exp).filter((k) => !k.startsWith('job:') && k !== 'mgmt')) < e.exp) out.push(`実務経験${e.exp}年${e.expFields ? `（${e.expFields.map((f) => f).join('・')}）` : ''}`);
    for (const r of e.certs ?? []) if (!this.hasCert(r)) out.push(`「${CERT_MAP[r].name}」の取得`);
    return out;
  }
  examFee(c: CertDef) { return Math.round(c.fee * (1 - this.eduDiscount() * 0.5) / 100) * 100; }
  registerExam(id: CertId): Result<{ day: number }> {
    const st = this.st, c = CERT_MAP[id];
    if (!c) return ng('資格が見つかりません');
    if (this.hasCert(id)) return ng('取得済みです');
    if (st.exams.some((x) => x.id === id)) return ng('申込済みです');
    const el = this.certElig(c);
    if (el.length) return ng(`受験資格がありません：${el.join('・')}`);
    const fee = this.examFee(c);
    if (!this.h.pay(fee, 'edu', `受験料：${c.name}`)) return ng(`受験料 ${yen(fee)} が足りません`);
    st.totals.edu += fee;
    const day = this.nextExamDay(c);
    st.exams.push({ id, day, fee });
    this.logEv(`「${c.name}」に受験申込（${gameDate(day).month}月${gameDate(day).dom}日）`, 'neu');
    this.h.changed();
    return ok({ day });
  }
  cancelExam(id: CertId): Result {
    const st = this.st;
    if (!st.exams.some((x) => x.id === id)) return ng('申込がありません');
    st.exams = st.exams.filter((x) => x.id !== id);
    this.h.changed();
    return ok();
  }
  /** 試験の準備度（0〜1以上）と予想得点 */
  readiness(c: CertDef): { ratio: number; prep: number; expect: number; weak: SkillId[] } {
    const parts = (Object.entries(c.skills) as [SkillId, number][]).map(([k, need]) => ({ k, r: clamp(this.level(k) / need, 0, 1.15) }));
    // 苦手分野があると大きく失点する（平均6割・最も弱い分野4割で評価）
    const avg = parts.reduce((a, p) => a + p.r, 0) / Math.max(1, parts.length);
    const ratio = avg * 0.6 + Math.min(...parts.map((p) => p.r)) * 0.4;
    const prepId = `p_${c.id}`;
    const done = this.st.done.some((x) => x.id === prepId);
    const cur = this.st.courses.find((x) => x.id === prepId);
    const prep = done ? 1 : cur ? cur.h / COURSE_MAP[prepId].hours : 0;
    const fat = this.st.casual ? 0 : Math.max(0, this.st.life.fatigue - 60) * 0.15;
    const expect = clamp(ratio * 72 + prep * 12 + 4 - fat, 0, 100);
    return { ratio, prep, expect, weak: parts.filter((p) => p.r < 1).map((p) => p.k) };
  }
  private takeExams(d: number) {
    const st = this.st;
    for (const x of [...st.exams]) {
      if (x.day !== d) continue;
      st.exams = st.exams.filter((e) => e !== x);
      const c = CERT_MAP[x.id];
      const rd = this.readiness(c);
      const score = Math.round(clamp(rd.expect + (this.rnd() - 0.5) * 16 * (1 - rd.prep * 0.4), 0, 100));
      const pass = score >= c.pass;
      st.examLog.unshift({ id: x.id, d, score, pass, weak: rd.weak });
      if (st.examLog.length > 60) st.examLog.length = 60;
      if (pass) {
        st.certs = st.certs.filter((h) => h.id !== x.id);
        st.certs.push({ id: x.id, d, until: c.valid ? d + c.valid * DAYS_YEAR : null });
        st.life.motivation = clamp(st.life.motivation + 10, 0, 100);
        this.logEv(`資格「${c.name}」に合格（${score}点）`, 'gold');
        this.road?.onDone('cert', x.id, `資格「${c.name}」`);
        this.h.notify(`合格！ 資格「${c.name}」を取得しました（${score}点／合格${c.pass}点）`, 'gold');
        this.h.sound('cert');
      } else {
        this.logEv(`資格「${c.name}」不合格（${score}点／合格${c.pass}点）${rd.weak.length ? `。不足分野：${rd.weak.map((k) => SKILL_MAP[k].name).join('・')}` : ''}`, 'neg');
        this.h.notify(`「${c.name}」は不合格（${score}点）。${rd.weak.length ? `${rd.weak.map((k) => SKILL_MAP[k].name).join('・')}を補強しましょう` : 'あと少し。対策講座で仕上げましょう'}`, 'neg');
        this.h.sound('fail');
      }
    }
  }
  private renewCerts(d: number) {
    const st = this.st;
    for (const h of st.certs) {
      if (h.until === null || h.until !== d) continue;
      const c = CERT_MAP[h.id];
      const okSkill = (Object.entries(c.skills) as [SkillId, number][]).every(([k, need]) => this.level(k) >= need - 5);
      const fee = c.renewFee ?? c.fee;
      if (okSkill && this.h.pay(fee, 'edu', `資格の更新：${c.name}`)) { h.until = d + c.valid * DAYS_YEAR; st.totals.edu += fee; this.logEv(`資格「${c.name}」を更新`, 'neu'); }
      else { this.logEv(`資格「${c.name}」の有効期限が切れた${okSkill ? '（更新料不足）' : '（知識が更新基準に届かない）'}`, 'neg'); this.h.notify(`資格「${c.name}」が失効しました。再受験で再取得できます`, 'neg'); }
    }
    st.certs = st.certs.filter((h) => h.until === null || h.until >= d);
  }

  // ================= 時間配分・生活 =================
  setSchedule(patch: Partial<Schedule>): Result {
    const s = this.st.sched;
    const fix = (p: DayPlan): DayPlan => ({ study: clamp(round2(p.study), 0, 14), side: clamp(round2(p.side), 0, 14), sleep: clamp(round2(p.sleep), 4, 10) });
    if (patch.wd) s.wd = fix({ ...s.wd, ...patch.wd });
    if (patch.we) s.we = fix({ ...s.we, ...patch.we });
    if (patch.auto !== undefined) s.auto = patch.auto;
    if (patch.self !== undefined) s.self = patch.self;
    if (patch.focus) s.focus = patch.focus;
    if (patch.wd || patch.we) s.template = 'custom';
    this.h.changed();
    return ok();
  }
  applyTemplate(id: string): Result {
    const t = TEMPLATES[id];
    if (!t) return ng('テンプレートが見つかりません');
    const s = this.st.sched;
    s.wd = { ...t.wd }; s.we = { ...t.we }; s.template = id;
    this.h.changed();
    return ok();
  }
  setCasual(on: boolean) { this.st.casual = on; this.h.changed(); }
  /** 1日の労働（所定＋残業）と通勤 */
  workHours(holiday: boolean): { work: number; ot: number; commute: number } {
    const e = this.st.job;
    if (!e || holiday) return { work: 0, ot: 0, commute: 0 };
    const j = JOB_MAP[e.job];
    const rankOt = ladderOf(j)[e.rank]?.mgmt ? 0.5 : 0;
    const ot = e.type === 'part' ? 0 : Math.round(j.ot * e.traits.otMult * 10 + rankOt * 10) / 10;
    const hours = e.intern ? 4 : j.hours;
    return { work: hours, ot, commute: e.traits.remote ? 0.3 : 1 };
  }
  /** その日の時間配分（24時間を超えないように学習→副業の順で削る） */
  dayPlan(d: number) {
    const st = this.st;
    const holiday = weekdayOf(d) >= 5;
    const plan = holiday ? st.sched.we : st.sched.wd;
    const w = this.workHours(holiday);
    const sleep = st.casual ? 7 : plan.sleep;
    let avail = Math.max(0, 24 - sleep - w.work - w.ot - w.commute - 1);
    const studyWant = st.sched.auto ? plan.study : 0;
    const sideWant = st.sched.auto || st.mode === 'freelance' ? plan.side : 0;
    const study = Math.min(studyWant, avail); avail -= study;
    const side = Math.min(sideWant, avail); avail -= side;
    // v33：人生モードでは残った時間の一部を交流・趣味・地域活動などに使う（無限モードでは life は null で、従来と同じ）
    const life = this.h.leisure ? this.h.leisure(d, avail, holiday) : null;
    if (life) avail -= life.h;
    return { holiday, work: w.work, ot: w.ot, commute: w.commute, study, side, sleep, rest: avail + 1, trimmed: study < studyWant || side < sideWant, life };
  }
  /** 学習・勤務の効率（疲労・ストレス・やる気） */
  efficiency(): number {
    const L = this.st.life;
    if (this.st.casual) return 1;
    return clamp((1 - Math.max(0, L.fatigue - 40) / 110 - Math.max(0, L.stress - 55) / 160) * (0.85 + L.motivation / 100 * 0.25), 0.4, 1.1);
  }
  private updateLife(p: ReturnType<CareerSim['dayPlan']>) {
    const L = this.st.life;
    if (this.st.casual) { L.fatigue = 15; L.stress = 20; L.motivation = clamp(L.motivation * 0.98 + 70 * 0.02, 0, 100); return; }
    const j = this.jobDef();
    const load = (p.work + p.ot) * ((j?.fatigue ?? 3) / 3) + p.commute * 0.5 + p.study * 0.7 + p.side * 0.8 + (p.life ? p.life.load : 0);
    const rest = p.life ? p.rest + p.life.credit : p.rest;
    const target = clamp(load * 4 - (p.sleep - 6) * 6 - rest * 2, 0, 100);
    L.fatigue = clamp(L.fatigue * 0.7 + target * 0.3, 0, 100);
    const sTarget = clamp((p.work > 0 ? (j?.stress ?? 3) * 10 : 8) + p.ot * 5 + Math.max(0, p.study + p.side - 4) * 4 - (p.holiday ? 12 : 0) - rest * 1.2 + (this.st.job ? 0 : this.st.mode === 'normal' ? 12 : 0), 0, 100);
    L.stress = clamp(L.stress * 0.85 + sTarget * 0.15, 0, 100);
    const mTarget = clamp(75 - L.stress * 0.35 - Math.max(0, L.fatigue - 50) * 0.4, 10, 95);
    L.motivation = clamp(L.motivation * 0.95 + mTarget * 0.05, 0, 100);
  }

  // ================= 副業 =================
  gigRate(): number { return (1 + Math.min(0.5, this.st.rep / 200)) * (this.st.mode === 'freelance' ? 1.15 : 1); }
  refreshGigs(d: number) {
    const st = this.st;
    st.gigs = st.gigs.filter((g) => g.until >= d);
    const want = 8 - st.gigs.length;
    for (let i = 0; i < want; i++) {
      // 受注できそうな案件を中心に、少し背伸びの案件も混ぜる
      const elig = GIG_TYPES.filter((t) => Object.entries(t.skills).every(([k, v]) => this.level(k as SkillId) >= (v ?? 0) * 0.75));
      const pool = elig.length && this.rnd() < 0.8 ? elig : GIG_TYPES;
      const t = pool[Math.floor(this.rnd() * pool.length)];
      const lv = Object.keys(t.skills).reduce((a, k) => a + this.level(k as SkillId), 0) / Object.keys(t.skills).length;
      const hours = Math.round(t.hours[0] + this.rnd() * (t.hours[1] - t.hours[0]));
      const diff = clamp(Math.round(1 + this.rnd() * 3 + (lv > 60 ? 1 : 0)), 1, 5);
      const skills: Partial<Record<SkillId, number>> = {};
      for (const [k, v] of Object.entries(t.skills)) skills[k as SkillId] = Math.round((v ?? 0) * (0.8 + diff * 0.12));
      const pay = Math.round(t.rate * hours * (0.75 + Math.min(lv, 100) / 120) * (0.85 + diff * 0.08) * this.wageIdx() * this.gigRate() / 500) * 500;
      st.gigs.push({ id: st.nextId++, type: t.id, title: t.titles[Math.floor(this.rnd() * t.titles.length)], client: CLIENTS[Math.floor(this.rnd() * CLIENTS.length)], pay, hours, days: Math.max(4, Math.ceil(hours / 2.5) + 2), diff, skills, until: d + 5 + Math.floor(this.rnd() * 6) });
    }
  }
  gigCheck(g: Gig): string[] { return Object.entries(g.skills).filter(([k, v]) => this.level(k as SkillId) < (v ?? 0)).map(([k, v]) => `${SKILL_MAP[k as SkillId].name}${v}`); }
  acceptGig(id: number): Result {
    const st = this.st, g = st.gigs.find((x) => x.id === id);
    if (!g) return ng('案件が見つかりません');
    if (st.active.length >= MAX_GIGS) return ng(`同時に受けられる案件は${MAX_GIGS}件までです`);
    const lack = this.gigCheck(g);
    if (lack.length) return ng(`スキル不足：${lack.join('・')}`);
    st.gigs = st.gigs.filter((x) => x !== g);
    st.active.push({ ...g, accepted: this.day, due: this.day + g.days, done: 0 });
    this.h.changed();
    return ok();
  }
  abandonGig(id: number): Result {
    const st = this.st, g = st.active.find((x) => x.id === id);
    if (!g) return ng('案件が見つかりません');
    st.active = st.active.filter((x) => x !== g);
    st.rep = Math.max(0, st.rep - 4);
    st.gigLog.unshift({ d: this.day, title: g.title, pay: 0, ok: false });
    this.h.changed();
    return ok();
  }
  private workGigs(hours: number, eff: number, d: number) {
    const st = this.st;
    // 自動受注（IT×プログラミングのスキル特典）：空きがあれば条件に合う案件を受ける
    if (this.perkOn('autogig') && st.sched.auto) {
      while (st.active.length < MAX_GIGS) {
        const g = [...st.gigs].filter((x) => !this.gigCheck(x).length).sort((a, b) => b.pay / b.hours - a.pay / a.hours)[0];
        if (!g) break;
        st.gigs = st.gigs.filter((x) => x !== g);
        st.active.push({ ...g, accepted: d, due: d + g.days, done: 0 });
      }
    }
    let left = hours * eff;
    for (const g of [...st.active].sort((a, b) => a.due - b.due)) {
      if (left <= 0) break;
      const use = Math.min(left, g.hours - g.done);
      g.done += use; left -= use;
      const t = GIG_MAP[g.type];
      for (const k of t.grow) this.addXp(k, use * XP_PER_HOUR * 0.35, 70);
      if (g.done >= g.hours - 1e-6) {
        st.active = st.active.filter((x) => x !== g);
        this.h.earn(g.pay, 'side', `副業：${g.title}（${g.client}）`);
        st.totals.side += g.pay;
        st.rep = Math.min(100, st.rep + 1 + g.diff * 0.5);
        st.gigLog.unshift({ d, title: g.title, pay: g.pay, ok: true });
        if (st.gigLog.length > 80) st.gigLog.length = 80;
        this.h.notify(`副業「${g.title}」を納品。報酬${yen(g.pay)}`, 'pos');
      }
    }
    for (const g of [...st.active]) if (g.due < d) {
      st.active = st.active.filter((x) => x !== g);
      st.rep = Math.max(0, st.rep - 5);
      st.gigLog.unshift({ d, title: g.title, pay: 0, ok: false });
      this.logEv(`副業「${g.title}」が納期に間に合わず失注`, 'neg');
      this.h.notify(`副業「${g.title}」が納期に間に合いませんでした（評判が下がりました）`, 'neg');
    }
  }

  // ================= 給与 =================
  allowances(e: Employment): { cert: number; rank: number } {
    const j = JOB_MAP[e.job];
    const cert = this.st.certs.filter((h) => this.hasCert(h.id) && (CERT_MAP[h.id].field === j.field || (j.certs ?? []).includes(h.id) || (j.expOrCert?.certs ?? []).includes(h.id))).reduce((a, h) => a + CERT_MAP[h.id].allowance, 0);
    const rank = Math.round(e.base * (ladderOf(j)[e.rank].allow ?? 0));
    return { cert: Math.round(cert * this.wageIdx()), rank };
  }
  /** 月末の給料日：日割りの基本給＋残業代＋手当＋成果報酬 − 控除 → 手取りを入金 */
  private payroll(d: number, final = false) {
    const st = this.st, e = st.job, M = st.month;
    if (!e || M.days <= 0) { M.days = 0; M.workDays = 0; M.otHours = 0; return; }
    const j = JOB_MAP[e.job];
    const pay = this.monthlyPay(e);
    const frac = Math.min(1, M.days / DAYS_MONTH);
    const base = Math.round(pay * frac);
    const hourly = pay / (14.3 * (e.intern ? 4 : j.hours));
    const ot = Math.round(M.otHours * hourly * 1.25);
    const al = this.allowances(e);
    const allowCert = Math.round(al.cert * frac), allowRank = Math.round(al.rank * frac);
    const perf = j.perf ? Math.round(pay * j.perf * clamp((e.eval - 45) / 45, 0, 1.2) * clamp(this.perf(e.emp), 0.3, 1.3) * frac) : 0;
    const gross = base + ot + allowCert + allowRank + perf;
    const ded = e.intern || e.type === 'part' && gross < 88_000 ? { social: 0, tax: Math.round(gross * 0.03) } : deductions(gross);
    const net = Math.max(0, gross - ded.social - ded.tax);
    this.h.earn(net, 'salary', `給与：${e.name}（${j.name}）${final ? '・退職月' : ''}`);
    const slip: Payslip = { d, kind: 'salary', name: e.name, job: j.name, rank: this.rankName(e), base, ot, otHours: Math.round(M.otHours * 10) / 10, allowCert, allowRank, perf, gross, social: ded.social, tax: ded.tax, net, days: M.days };
    this.pushSlip(slip);
    st.totals.gross += gross; st.totals.net += net; st.totals.tax += ded.tax; st.totals.social += ded.social;
    M.days = 0; M.workDays = 0; M.otHours = 0;
    if (!final) this.h.sound('pay');
    this.payLiving(net);
  }
  /** 生活費：その月の給与・手当の手取りを上限に差し引く（働いていない月の資産は減らさない） */
  private payLiving(income: number) {
    const st = this.st;
    // v33：人生モードでは、就業状態に関係なく月末に生活費をまとめて精算する（lifetime/sim.ts）。ここでは差し引かない
    if (this.h.s.mode === 'lifetime') return;
    if (!st.livingOn || !(income > 0)) return;
    const amt = Math.min(this.livingCost(), Math.round(income));
    if (amt > 0 && this.h.pay(amt, 'living', '生活費（家賃・食費など）')) st.totals.living = (st.totals.living ?? 0) + amt;
  }
  setLivingOn(on: boolean) { this.st.livingOn = on; this.h.changed(); }
  private pushSlip(p: Payslip) { this.st.pay.unshift(p); if (this.st.pay.length > 72) this.st.pay.length = 72; }
  /** 賞与（6月末・12月末）。評価と会社業績で増減 */
  private bonus(d: number) {
    const st = this.st, e = st.job;
    if (!e || e.type === 'part' || e.intern) return;
    if (this.day - e.start < DAYS_MONTH * 2) return;
    const j = JOB_MAP[e.job];
    const pay = this.monthlyPay(e);
    const evalF = clamp(0.6 + (e.eval - 50) / 60, 0.5, 1.45);
    const perfF = clamp(this.perf(e.emp), 0.25, 1.35);
    // 査定期間（半年）のうち在籍していた割合で按分
    const served = clamp((this.day - e.start) / (DAYS_MONTH * 6), 0, 1);
    const months = e.traits.bonusMonths / 2 * (e.type === 'contract' ? 0.5 : 1) * (j.field === 'exec' ? 1.5 : 1) * served;
    const gross = Math.round(pay * months * evalF * perfF / 1000) * 1000;
    if (gross <= 0) return;
    const social = Math.round(gross * 0.15);
    const marg = deductions(pay).tax / Math.max(1, pay - deductions(pay).social);
    const tax = Math.round((gross - social) * clamp(marg + 0.02, 0.05, 0.5));
    const net = gross - social - tax;
    this.h.earn(net, 'bonus', `賞与：${e.name}`);
    this.pushSlip({ d, kind: 'bonus', name: e.name, job: j.name, rank: this.rankName(e), base: gross, ot: 0, otHours: 0, allowCert: 0, allowRank: 0, perf: 0, gross, social, tax, net, days: 0 });
    st.totals.gross += gross; st.totals.net += net; st.totals.bonus += net; st.totals.tax += tax; st.totals.social += social;
    if (perfF < 0.6) this.logEv(`業績悪化で賞与が減額（${e.traits.bonusMonths}か月→実質${(months * evalF * perfF * 2).toFixed(1)}か月）`, 'neg');
    this.h.notify(`賞与 ${yen(net)}（手取り）が入金されました`, 'gold');
    this.h.sound('pay');
    // 株式報酬（12月）：自社株を市場で買い付けて付与
    const mi = gameDate(d).monthIndex;
    if (mi === 8 && e.emp.kind === 'co' && e.traits.stock > 0 && j.tier >= 2) {
      const c = this.company(e.emp.id);
      if (c && c.status === 'listed') {
        const grant = Math.round(pay * 12 * e.traits.stock * clamp(e.eval / 60, 0.5, 1.4) / 1000) * 1000;
        if (grant > 0) {
          this.h.earn(grant, 'bonus', `株式報酬：${c.name}`);
          const r = this.h.buyStock(c.id, grant);
          this.pushSlip({ d, kind: 'stock', name: e.name, job: j.name, rank: this.rankName(e), base: grant, ot: 0, otHours: 0, allowCert: 0, allowRank: 0, perf: 0, gross: grant, social: 0, tax: 0, net: grant, days: 0 });
          st.totals.gross += grant;
          this.logEv(r.qty > 0 ? `株式報酬：${c.name}株を${r.qty.toLocaleString()}株付与` : `株式報酬 ${yen(grant)}（単元未満のため現金で支給）`, 'gold');
        }
      }
    }
  }
  /** 失業手当・訓練手当（月末） */
  private benefits(d: number) {
    const st = this.st;
    if (!st.job && st.unemp && st.mode === 'normal') {
      if (st.unemp.wait > 0) st.unemp.wait--;
      else if (st.unemp.left > 0) {
        this.h.earn(st.unemp.amount, 'salary', '失業手当');
        this.payLiving(st.unemp.amount);
        st.totals.benefit += st.unemp.amount;
        this.pushSlip({ d, kind: 'benefit', name: '公共職業安定所', job: '失業手当', rank: '—', base: st.unemp.amount, ot: 0, otHours: 0, allowCert: 0, allowRank: 0, perf: 0, gross: st.unemp.amount, social: 0, tax: 0, net: st.unemp.amount, days: 0 });
        if (--st.unemp.left <= 0) st.unemp = null;
      }
    }
    const sc = st.school;
    if (sc && !st.job && !sc.leave) {
      const p = PROGRAM_MAP[sc.prog];
      if (p.allowance) { const a = Math.round(p.allowance * this.wageIdx()); this.h.earn(a, 'salary', '職業訓練の訓練手当'); st.totals.benefit += a; }
    }
  }
  /** 月次の勤務評価 */
  private evaluate() {
    const e = this.st.job;
    if (!e) return;
    const j = JOB_MAP[e.job];
    const fit = clamp(this.check(j).skillScore, 0, 1.25);
    const tgt = clamp(50 + (fit - 0.85) * 90 + (this.efficiency() - 0.9) * 50 + (this.st.life.motivation - 60) * 0.15 + (this.rnd() - 0.5) * 14, 5, 100);
    e.eval = Math.round(clamp(e.eval * 0.7 + tgt * 0.3, 0, 100));
  }
  /** 昇給（4月）：物価・評価・業績・勤続 */
  private raise(d: number) {
    const st = this.st, e = st.job;
    if (!e) return;
    const y = Math.floor(d / DAYS_YEAR);
    if (e.raisedYear >= y) return;
    e.raisedYear = y;
    const wx = wxOf(this.h.s);
    const infl = wx?.ready ? clamp(wx.country(HOME).infl, -1, 8) : this.h.s.economy.inflation;
    let r = e.type === 'part' ? clamp(infl / 100 * 0.8 + 0.003, 0, 0.06) : clamp(infl / 100 * 0.7 + (e.eval - 55) / 2500 + (this.perf(e.emp) - 1) * 0.015 + (this.tenureYears(e) >= 1 ? 0.005 : 0), -0.02, 0.07);
    // 相場との釣り合い：職業の相場（物価連動）の1.25倍を超えては上がらない（役職の上昇は役職倍率で反映）
    const cap = JOB_MAP[e.job].pay * e.traits.payLevel * this.ctyPay(e.cty) * this.wageIdx() * 1.25;
    if (e.base * (1 + r) > cap) r = Math.min(r, Math.max(0, cap / e.base - 1));
    e.base = Math.round(e.base * (1 + r) / 100) * 100;
    if (Math.abs(r) >= 0.001) this.logEv(`${r >= 0 ? '昇給' : '減給'} ${(r * 100).toFixed(1)}%（月給${yen(this.monthlyPay(e))}）`, r >= 0 ? 'pos' : 'neg');
  }
  /** 次の役職の条件 */
  promoNeeds(e: Employment | null = this.st.job): { rank: string; items: { label: string; ok: boolean }[] } | null {
    if (!e) return null;
    const j = JOB_MAP[e.job], lad = ladderOf(j);
    const R = lad[e.rank + 1];
    if (!R) return null;
    const items: { label: string; ok: boolean }[] = [];
    const ten = this.tenureYears(e) + this.expYears([j.field]) * 0.5;
    items.push({ label: `経験年数 ${R.years}年（勤続＋同分野の経験の半分：${ten.toFixed(1)}年）`, ok: ten >= R.years });
    items.push({ label: `現役職の在任 ${R.stay}年（${((this.day - e.rankSince) / DAYS_YEAR).toFixed(1)}年）`, ok: (this.day - e.rankSince) / DAYS_YEAR >= R.stay });
    items.push({ label: `勤務評価 ${R.eval}以上（現在${e.eval}）`, ok: e.eval >= R.eval });
    if (R.core) items.push({ label: `職務の主要スキル平均 Lv${R.core}（現在${Math.round(this.coreLevel(j))}）`, ok: this.coreLevel(j) >= R.core });
    for (const [k, v] of Object.entries(R.skills ?? {})) items.push({ label: `${SKILL_MAP[k as SkillId].name} Lv${v}（現在${this.level(k as SkillId)}）`, ok: this.level(k as SkillId) >= (v ?? 0) });
    items.push({ label: `会社の業績（現在${this.perf(e.emp) >= 0.9 ? '好調' : this.perf(e.emp) >= 0.6 ? '普通' : '不振'}）と役職の空き`, ok: this.perf(e.emp) >= 0.6 });
    return { rank: R.name, items };
  }
  /** 昇進判定（4月・10月） */
  private promote(d: number) {
    const st = this.st, e = st.job;
    if (!e || e.intern) return;
    const j = JOB_MAP[e.job], lad = ladderOf(j);
    const need = this.promoNeeds(e);
    if (!need || !need.items.every((x) => x.ok)) return;
    const R = lad[e.rank + 1];
    const speed = 0.7 + e.traits.promo * 0.1;
    if (this.rnd() > clamp(R.seats * speed * clamp(this.perf(e.emp), 0.4, 1.3) + 0.15, 0.05, 0.95)) { this.logEv(`昇進の条件を満たしたが、今回は役職の空きがなかった`, 'neu'); return; }
    if (this.h.askPromotion?.(R.name, Math.round(this.monthlyPay({ ...e, rank: e.rank + 1 })))) return;
    this.applyPromotion(d);
  }
  /** 昇進を確定する（打診を受けたとき・判断なしの従来の流れ） */
  applyPromotion(d = this.day): boolean {
    const st = this.st, e = st.job;
    if (!e || e.intern) return false;
    const lad = ladderOf(JOB_MAP[e.job]);
    const R = lad[e.rank + 1];
    if (!R) return false;
    e.rank++; e.rankSince = d;
    st.life.motivation = clamp(st.life.motivation + 12, 0, 100);
    this.logEv(`${R.name}に昇進（月給${yen(this.monthlyPay(e))}）`, 'gold');
    this.h.notify(`昇進！ ${R.name}になりました。月給${yen(this.monthlyPay(e))}`, 'gold');
    this.h.sound('promo');
    this.h.changed();
    return true;
  }
  /** 昇進の打診を断る：役職はそのまま。負担が増えない代わりに、次の機会まで待つ */
  declinePromotion(): void {
    const st = this.st;
    st.life.stress = clamp(st.life.stress - 5, 0, 100);
    if (st.job) st.job.eval = clamp(st.job.eval - 4, 0, 100);
    this.logEv('昇進の打診を辞退した（今の役職を続ける）', 'neu');
    this.h.changed();
  }
  /** 失業後にしばらく休む：ストレスを下げ、意欲を戻す */
  restBreak(): void {
    const st = this.st;
    st.life.stress = clamp(st.life.stress - 25, 0, 100);
    st.life.motivation = clamp(st.life.motivation + 10, 0, 100);
    this.logEv('しばらく休んで心身を整えた', 'pos');
    this.h.changed();
  }
  /** 雇用の継続（倒産・リストラ・契約満了） */
  private employment(d: number) {
    const st = this.st, e = st.job;
    if (!e) return;
    if (e.emp.kind === 'co') {
      const c = this.company(e.emp.id);
      const rec = this.h.s.delistedLog.find((x) => x.id === e.emp.id);
      if (!c || (c.status === 'delisted' && (!rec || rec.reason === 'bankrupt'))) {
        const name = e.name;
        this.leave('bankrupt');
        this.logEv(`${name}が倒産し、失業した`, 'neg');
        this.h.notify(`${name}が倒産しました。失業手当を受けながら再就職先を探しましょう`, 'neg');
        st.life.stress = clamp(st.life.stress + 20, 0, 100);
        return;
      }
    }
    if (e.contractEnd !== undefined && d >= e.contractEnd) {
      const p = clamp(0.55 + (e.eval - 50) / 100 + (this.perf(e.emp) - 1) * 0.3 + (this.hiringMult() - 1) * 0.3, 0.1, 0.95);
      if (this.rnd() < p) { e.contractEnd = d + DAYS_YEAR; this.logEv('契約が1年更新された', 'pos'); }
      else { const name = e.name; this.leave('contract'); this.logEv(`${name}との契約期間が満了`, 'neg'); this.h.notify(`${name}との契約が満了しました`, 'neg'); }
      return;
    }
    if (isMonthEnd(d) && e.emp.kind === 'co') {
      const c = this.company(e.emp.id);
      const wx = wxOf(this.h.s);
      const bad = wx?.ready && ['recession', 'depression', 'crisis'].includes(wx.country(HOME).phase) ? 0.004 * (6 - e.traits.stability) : 0;
      const p = (c?.status === 'distressed' ? 0.06 : Math.max(0, 0.55 - this.perf(e.emp)) * 0.12) + bad - (e.eval > 70 ? 0.003 : 0);
      if (p > 0 && this.rnd() < p) {
        const name = e.name;
        this.leave('layoff');
        this.logEv(`${name}の人員削減の対象になった（会社都合退職）`, 'neg');
        this.h.notify(`${name}で人員削減。会社都合で退職になりました（退職金・失業手当あり）`, 'neg');
        st.life.stress = clamp(st.life.stress + 15, 0, 100);
        this.h.onLayoff?.(name);
      }
    }
  }

  // ================= 収入の集計・経済的自立 =================
  onLedger(cat: string, amount: number) {
    const st = this.h.s.career;
    if (!st) return;
    const m = Math.floor(this.day / DAYS_MONTH);
    let r = st.inc[st.inc.length - 1];
    if (!r || r.m !== m) { r = { m, salary: 0, bonus: 0, side: 0, dividend: 0, rent: 0, conv: 0, fund: 0, edu: 0 }; st.inc.push(r); if (st.inc.length > 36) st.inc.shift(); }
    if (cat === 'salary') r.salary += amount;
    else if (cat === 'bonus') r.bonus += amount;
    else if (cat === 'side') r.side += amount;
    else if (cat === 'dividend') r.dividend += amount;
    else if (cat === 'rent' || cat === 'estateOp') r.rent += amount;
    else if (cat === 'conv') r.conv += amount;
    else if (cat === 'edu') r.edu += amount;
  }
  /** 直近の完了した月の平均（n か月） */
  monthlyAvg(n = 6): MonthIncome {
    const cur = Math.floor(this.day / DAYS_MONTH);
    const list = this.st.inc.filter((x) => x.m < cur && x.m >= cur - n);
    const z: MonthIncome = { m: cur, salary: 0, bonus: 0, side: 0, dividend: 0, rent: 0, conv: 0, fund: 0, edu: 0 };
    const div = Math.max(1, Math.min(n, cur - Math.floor((this.st.started ?? 0) / DAYS_MONTH)));
    for (const r of list) for (const k of ['salary', 'bonus', 'side', 'dividend', 'rent', 'conv', 'fund', 'edu'] as const) z[k] += r[k] / div;
    return z;
  }
  livingCost(): number { return Math.round(this.st.living * this.wageIdx()); }
  /** 経済的自立：継続的な投資・事業収入（配当・家賃・コンビニ利益）÷生活費 */
  fiRatio(): { passive: number; living: number; ratio: number; withdraw: number; income: number } {
    const a = this.monthlyAvg(6);
    // 分配のないファンド・株の値上がり分は「4%ルール」（金融資産の年4%）を取り崩し可能額とみなし、配当・分配金と大きいほうを使う
    const withdraw = Math.max(0, this.h.investAssets()) * 0.04 / 12;
    const income = Math.max(0, a.dividend);
    const passive = Math.max(income, withdraw) + a.rent + a.conv;
    const living = this.livingCost();
    return { passive, living, ratio: living > 0 ? passive / living : 0, withdraw, income };
  }
  setLiving(v: number): Result { if (!(v >= 50_000 && v <= 5_000_000)) return ng('生活費は5万〜500万円で設定してください'); this.st.living = Math.round(v / 1000) * 1000; this.h.changed(); return ok(); }

  // ================= 目標 =================
  addGoal(kind: CareerGoal['kind'], target: string, value = 0): Result {
    const st = this.st;
    if (st.goals.filter((g) => !g.done).length >= 6) return ng('目標は6件まで設定できます');
    st.goals.push({ id: st.nextId++, kind, target, value, set: this.day });
    this.h.changed();
    return ok();
  }
  removeGoal(id: number): Result { this.st.goals = this.st.goals.filter((g) => g.id !== id); this.h.changed(); return ok(); }
  goalProgress(g: CareerGoal): number {
    switch (g.kind) {
      case 'job': { if (this.st.job?.job === g.target) return 1; const c = this.check(JOB_MAP[g.target]); return c.ok ? 0.85 : clamp(c.score / 100 * 0.8, 0, 0.8); }
      case 'salary': return clamp(this.monthlyPay() * 12 / Math.max(1, g.value), 0, 1);
      case 'skill': return clamp(this.level(g.target as SkillId) / Math.max(1, g.value), 0, 1);
      case 'cert': return this.hasCert(g.target as CertId) ? 1 : clamp(this.readiness(CERT_MAP[g.target as CertId]).expect / 100, 0, 0.9);
      case 'fi': return clamp(this.fiRatio().ratio, 0, 1);
    }
  }
  private checkGoals(d: number) {
    for (const g of this.st.goals) if (!g.done && this.goalProgress(g) >= 1) {
      g.done = d;
      this.logEv(`キャリア目標を達成：${this.goalLabel(g)}`, 'gold');
      this.h.notify(`目標達成！ ${this.goalLabel(g)}`, 'gold');
      this.h.sound('goal');
    }
    const fi = this.fiRatio();
    if (!this.st.fiHit && fi.ratio >= 1 && fi.living > 0 && d - this.st.started > DAYS_MONTH * 6) {
      this.st.fiHit = d;
      this.logEv('経済的自立を達成：投資・事業収入が生活費を上回った', 'gold');
      this.h.notify('経済的自立を達成しました！ 仕事を続けるか、独立・退職するかを選べます', 'gold');
      this.h.sound('goal');
    }
  }
  goalLabel(g: CareerGoal): string {
    switch (g.kind) {
      case 'job': return `${JOB_MAP[g.target]?.name ?? g.target}に就く`;
      case 'salary': return `年収${Math.round(g.value / 10_000).toLocaleString()}万円`;
      case 'skill': return `${SKILL_MAP[g.target as SkillId]?.name}をLv${g.value}`;
      case 'cert': return `「${CERT_MAP[g.target as CertId]?.name}」を取得`;
      case 'fi': return '経済的自立（投資・事業収入 ≧ 生活費）';
    }
  }

  // ================= スキルの事業への活用（上限あり） =================
  /** コンビニの物流費の倍率（物流管理：最大-8%） */
  logiMult(): number { return 1 - clamp((this.level('logistics') - 30) / 50, 0, 1) * 0.08; }
  /** コンビニの客数の倍率（マーケティング：最大+3%） */
  trafficMult(): number { return 1 + clamp((this.level('marketing') - 30) / 50, 0, 1) * 0.03; }
  /** 仕入れ原価の倍率（交渉・在庫管理：最大-3%） */
  purchaseMult(): number { return 1 - clamp(((this.level('negotiation') + this.level('inventory')) / 2 - 30) / 50, 0, 1) * 0.03; }
  /** 受講料・学費の割引（交渉：最大10%） */
  eduDiscount(): number { return clamp((this.level('negotiation') - 20) / 60, 0, 1) * 0.1; }
  /** v26.4：自分の会社の固定費の倍率（経営管理・会計・財務の平均：最大−4%・平均Lv80） */
  firmCostMult(): number { return 1 - clamp(((this.level('mgmt') + this.level('accounting') + this.level('corpfin')) / 3 - 30) / 50, 0, 1) * 0.04; }
  /** v26.4：個人事業の利益の倍率（営業・マーケティング・接客の平均：最大+8%・平均Lv75） */
  soloMult(): number { return 1 + clamp(((this.level('sales') + this.level('marketing') + this.level('service')) / 3 - 25) / 50, 0, 1) * 0.08; }
  perks() {
    const L = (k: SkillId) => this.level(k);
    const avg = (...ks: SkillId[]) => ks.reduce((a, k) => a + L(k), 0) / ks.length;
    const conv = convOn();
    return [
      { id: 'firm', name: '会社経営の効率化', skill: '経営管理・会計・財務', need: 30, on: avg('mgmt', 'accounting', 'corpfin') > 30, effect: `自分の会社の固定費 −${((1 - this.firmCostMult()) * 100).toFixed(1)}%（最大−4%・平均Lv80）`, route: '/firm' },
      { id: 'solo', name: '個人事業の売り込み', skill: '営業・マーケティング・接客', need: 25, on: avg('sales', 'marketing', 'service') > 25, effect: `個人事業の利益 +${((this.soloMult() - 1) * 100).toFixed(1)}%（最大+8%・平均Lv75）`, route: '/solo' },
    ...(!conv ? [] : [
      { id: 'logi', name: '配送・仕入れの最適化', skill: '物流管理', need: 30, on: L('logistics') > 30, effect: `コンビニの物流費 −${((1 - this.logiMult()) * 100).toFixed(1)}%（最大−8%・Lv80）`, route: '/conv/inventory' },
      { id: 'mkt', name: '集客施策の改善', skill: 'マーケティング', need: 30, on: L('marketing') > 30, effect: `コンビニの客数 +${((this.trafficMult() - 1) * 100).toFixed(1)}%（最大+3%・Lv80）`, route: '/conv' },
      { id: 'buy', name: '仕入れ条件の交渉', skill: '交渉・在庫管理', need: 30, on: (L('negotiation') + L('inventory')) / 2 > 30, effect: `コンビニの仕入れ原価 −${((1 - this.purchaseMult()) * 100).toFixed(1)}%（最大−3%）`, route: '/conv/products' },
    ]),
      { id: 'edu', name: '受講料の交渉', skill: '交渉', need: 20, on: L('negotiation') > 20, effect: `講座・学費 −${(this.eduDiscount() * 100).toFixed(1)}%（最大−10%）`, route: '/learn/courses' },
      { id: 'econ', name: '詳細な経済指標の分析', skill: '経済分析', need: 40, on: L('econ') >= 40, effect: '主要国の景気先行指標・失業率・政策金利の比較パネルを解放', route: '/career/perks' },
      { id: 'risk', name: '高度な資産分析', skill: '金融知識', need: 40, on: L('finance') >= 40, effect: '資産の集中度・負債比率・現金比率の分析を解放', route: '/career/perks' },
      ...(!conv ? [] : [{ id: 'acct', name: 'コンビニの経営分析', skill: '会計', need: 40, on: L('accounting') >= 40, effect: '原価率・人件費率・営業利益率（直近20日）の分析を解放', route: '/career/perks' }]),
      { id: 'estate', name: '物件の収益分析', skill: '不動産', need: 40, on: L('realestate') >= 40, effect: '保有不動産の家賃・経費の分析パネルを解放', route: '/career/perks' },
      { id: 'labor', name: '求人市場の分析', skill: 'データ分析', need: 35, on: L('data') >= 35, effect: '職種別の需要・平均月給・将来性の一覧を解放', route: '/career/perks' },
      { id: 'autogig', name: '副業の自動受注', skill: 'IT基礎50・プログラミング40', need: 50, on: L('itbasic') >= 50 && L('prog') >= 40, effect: '自動学習がオンのとき、条件に合う副業案件を自動で受注', route: '/career/gigs' },
    ];
  }
  perkOn(id: string) { return !!this.perks().find((p) => p.id === id && p.on); }

  // ================= 記録 =================
  logEv(t: string, tone: 'pos' | 'neg' | 'neu' | 'gold') {
    const st = this.h.s.career;
    if (!st) return;
    st.log.unshift({ d: this.day, t, tone });
    if (st.log.length > 150) st.log.length = 150;
  }

  // ================= 日次処理 =================
  /** 1日分（d 日）の勤務・学習・副業を処理する */
  private processDay(d: number) {
    const st = this.st;
    const p = this.dayPlan(d);
    const eff = this.efficiency();
    const e = st.job;
    // 勤務と実務経験
    if (e) {
      const j = JOB_MAP[e.job];
      const k = e.intern ? 0.5 : e.type === 'part' ? 0.6 : 1;
      st.exp[j.field] = (st.exp[j.field] ?? 0) + k;
      st.exp[`job:${j.id}`] = (st.exp[`job:${j.id}`] ?? 0) + k;
      if (ladderOf(j)[e.rank]?.mgmt || j.field === 'exec') st.exp.mgmt = (st.exp.mgmt ?? 0) + 1;
      st.month.days++;
      if (!p.holiday) {
        st.month.workDays++; st.month.otHours += p.ot;
        const train = 0.85 + e.traits.training * 0.07;
        const hours = p.work + p.ot * 0.5;
        for (const [k2, rate, cap] of j.grow) this.addXp(k2, hours * XP_PER_HOUR * 0.12 * rate * eff * train, cap);
        // 役職に応じてリーダーシップ・経営管理も伸びる
        const R = ladderOf(j)[e.rank];
        if (e.rank >= 3) this.addXp('leadership', hours * XP_PER_HOUR * 0.04 * eff, 45 + e.rank * 5);
        if (R?.mgmt) this.addXp('mgmt', hours * XP_PER_HOUR * 0.035 * eff, 40 + e.rank * 5);
      }
    }
    // 学習：学校 → 講座 → 自習
    let study = p.study;
    if (study > 0) {
      const sc = st.school && !st.school.leave ? st.school : null;
      if (sc) {
        const take = sc.mode === 'full' ? (p.holiday ? Math.min(study, 3) : Math.min(study, FULL_DAY_HOURS + 1)) : Math.min(study, Math.max(1, study * (st.courses.length ? 0.65 : 1)));
        this.studySchool(take, eff); study -= take;
      }
      if (study > 0 && st.courses.length) {
        if (st.sched.focus === 'first') { let left = study; for (const c of [...st.courses]) { const need = COURSE_MAP[c.id].hours - c.h; const use = Math.min(left, need); this.studyCourse(c, use, eff); left -= use; if (left <= 0) break; } }
        else { const n = st.courses.length; for (const c of [...st.courses]) this.studyCourse(c, study / n, eff); }
        study = 0;
      }
      if (study > 0 && st.sched.self && !sc) {
        // 自習：効率は講座の6割、Lv30まで
        this.addXp(st.sched.self, study * XP_PER_HOUR * 0.6 * eff, 30);
      }
    }
    // 副業
    if (p.side > 0) this.workGigs(p.side, eff, d);
    else if (st.active.length) this.workGigs(0, eff, d);
    this.updateLife(p);
    st.days.push({ d, work: p.work + p.ot, commute: p.commute, study: p.study, side: p.side, sleep: p.sleep, rest: p.rest, eff: Math.round(eff * 100) / 100, holiday: p.holiday });
    if (st.days.length > 28) st.days.shift();
  }

  stepDay(day: number) {
    const st = this.st;
    const d = day - 1;
    if (d <= st.lastDay) return;
    st.lastDay = d;
    const mi = gameDate(d).monthIndex;
    this.processDay(d);
    // 予約の講座：受講料が足りずに待っている場合も、毎日1回だけ再確認する
    if ((st.queue ?? []).length && st.courses.length < MAX_COURSES) this.fillFromQueue();
    this.progressApps(d);
    this.decideSchools(d);
    this.takeExams(d);
    this.renewCerts(d);
    this.checkGraduation(d);
    this.employment(d);
    if (isMonthEnd(d)) {
      this.evaluate();
      this.payroll(d);
      if (mi === 2 || mi === 8) this.bonus(d);
      this.benefits(d);
      st.month.m = Math.floor(day / DAYS_MONTH);
      this.h.afterPay(day);
    }
    if (day % DAYS_YEAR === 0) this.raise(day);
    if (day % 120 === 0 && day > 0) this.promote(day);
    this.refreshListings(day);
    if (day % 7 === 0 || st.gigs.length < 3) this.refreshGigs(day);
    this.checkGoals(d);
    // v26.4：キャリアロードマップ（再計算・自動受講・確認・変更案。乱数は使わない）
    this.road.daily(d);
    st.rs = this.r.s;
  }
  stepTick() {}
  assets() { return 0; }
  liabilities() { return 0; }

  /** 次の給料日 */
  nextPayday(): number { const d = this.day; return d - (d % DAYS_MONTH) + DAYS_MONTH - 1; }
  calendar(from: number, to: number): CalEvent[] {
    const st = this.st, out: CalEvent[] = [];
    if (st.job || st.unemp) for (let d = from - (from % DAYS_MONTH) + DAYS_MONTH - 1; d <= to; d += DAYS_MONTH) {
      if (d < from) continue;
      const mi = gameDate(d).monthIndex;
      out.push({ day: d, kind: 'career', label: st.job ? (mi === 2 || mi === 8 ? '給料日・賞与支給日' : '給料日') : '失業手当の支給日', route: '/career/pay', important: mi === 2 || mi === 8 });
    }
    for (const x of st.exams) if (x.day >= from && x.day <= to) out.push({ day: x.day, kind: 'career', label: `資格試験：${CERT_MAP[x.id].name}`, route: '/learn/certs', important: true });
    for (const g of st.active) if (g.due >= from && g.due <= to) out.push({ day: g.due, kind: 'career', label: `副業の納期：${g.title}`, route: '/career/gigs' });
    for (const a of st.apps) if ((a.stage === 'doc' || a.stage === 'interview') && a.next >= from && a.next <= to) out.push({ day: a.next, kind: 'career', label: `${a.stage === 'doc' ? '書類選考の結果' : '面接'}：${a.listing.name}`, route: '/career/apps' });
    if (st.job && st.job.contractEnd !== undefined && st.job.contractEnd >= from && st.job.contractEnd <= to) out.push({ day: st.job.contractEnd, kind: 'career', label: '契約期間の満了日', route: '/career/work', important: true });
    return out;
  }
}

export function specName(s: string): string {
  return ({ md: '医学', pharm: '薬学', nurse: '看護', jd: '法務（法科大学院）', mba: 'MBA', it: '情報', eng: '工学', econ: '経済・経営', law: '法学', arch: '建築', lit: '文学', sci: '理学・博士', aviation: '航空操縦', biz: '商業', voc: '職業訓練' } as Record<string, string>)[s] ?? s;
}
function round2(x: number) { return Math.round(x * 2) / 2; }
export type { OrgDef, Field };
