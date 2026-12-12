// キャリアロードマップの計画（v26.4）。目標（職業・事業・能力）から、必要なスキル・講座・学校・資格・実務経験を逆算する。
// ・乱数を使わない。ゲームの状態を変えない（プレイヤーのスキル・資格・学歴・経験を写した「仮の自分」で講座の効果を試算する）
// ・講座の効果は CareerSim と同じ式（学習1時間＝経験値10×効率、講座ごとの上限、修了ボーナスは初回だけ）で数える
// ・前提スキルに届かない講座は、前提を満たす講座の後ろに置く（受講できない講座が先に来ない）
// ・ルートの種類（最短・節約・バランス・両立・安定・高収入）で、目標の水準・講座の選び方・学校の通い方・学習時間を変える
import { SKILL_DEFS, SKILL_MAP, XP_PER_HOUR, levelOf, xpAt, type SkillId } from './skills';
import { COURSE_DEFS, COURSE_MAP, type CourseDef } from './courses';
import { CERT_DEFS, CERT_MAP, type CertId, type CertDef } from './certs';
import { JOB_DEFS, JOB_MAP, ladderOf, FIELD_NAME, DEGREE_LEVEL_NAME, type JobDef, type Field, type DegreeSpec } from './jobs';
import { PROGRAMS, SCHOOL_MAP, HOURS_PER_YEAR, MODE_FEE, MODE_NAME, type ProgramDef, type StudyMode } from './schools';
import { GOAL_MAP, NEXT_CAREER, ROUTE_INFO, type GoalDef, type RoadStep, type RouteKind, type PickKind } from './roadmap_data';
import type { CareerSim } from './sim';

const YEAR = 240;
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
export const ALL_FIELDS = Object.keys(FIELD_NAME) as Field[];
/** 実務経験として数える分野（経営層の職は、どの分野の経験でもよい） */
export function expFieldsOf(j: JobDef): Field[] {
  return j.expFields ?? (j.field === 'exec' ? ALL_FIELDS : [j.field]);
}

/** 学習時間の配分（ルートごとの推奨。sim.ts の TEMPLATES と同じ値） */
const TPL: Record<string, { wd: number; we: number; sleep: number }> = {
  balance: { wd: 1.5, we: 3, sleep: 7 }, study: { wd: 3, we: 6, sleep: 7 }, side: { wd: 0.5, we: 1, sleep: 7 }, rest: { wd: 0.5, we: 1, sleep: 8 }, school: { wd: 7, we: 3, sleep: 7 }, freelance: { wd: 1.5, we: 2, sleep: 7 },
};

interface Factor { skill: number; exp: number; cert: number; th: number; prep: boolean; alt: boolean; extraCert: boolean }
const FACTOR: Record<RouteKind, Factor> = {
  fast: { skill: 0.75, exp: 0.5, cert: 0.92, th: 0.6, prep: true, alt: true, extraCert: false },
  save: { skill: 0.75, exp: 0.75, cert: 0.97, th: 0.6, prep: false, alt: false, extraCert: false },
  balance: { skill: 0.9, exp: 0.75, cert: 1, th: 0.85, prep: true, alt: true, extraCert: false },
  work: { skill: 0.85, exp: 0.75, cert: 1, th: 0.85, prep: true, alt: true, extraCert: false },
  stable: { skill: 1, exp: 1, cert: 1, th: 0.85, prep: true, alt: true, extraCert: true },
  income: { skill: 1, exp: 1, cert: 1, th: 0.85, prep: true, alt: true, extraCert: true },
};

// ===== 仮の自分 =====
export interface Prof {
  xp: Record<string, number>;
  done: Set<string>;
  certs: Set<CertId>;
  deg: number;
  specs: Set<DegreeSpec>;
  exp: Record<string, number>;
  job: string | null;
}
const lvOf = (p: Prof, k: SkillId) => levelOf(p.xp[k] ?? 0);
function addXp(p: Prof, k: SkillId, amt: number, cap: number) {
  if (!(amt > 0) || lvOf(p, k) >= cap) return;
  p.xp[k] = Math.min((p.xp[k] ?? 0) + amt, xpAt(Math.min(100, cap)));
}
function courseEff(p: Prof, c: CourseDef) {
  let worst = 1;
  for (const [k, need] of Object.entries(c.pre) as [SkillId, number][]) {
    const have = lvOf(p, k);
    if (have < need) worst = Math.min(worst, clamp(0.5 + (have / Math.max(1, need)) * 0.5, 0.5, 1));
  }
  return worst;
}
/** 講座を hours 時間学び、修了する（CareerSim の studyCourse・completeCourse と同じ式） */
export function simCourse(p: Prof, c: CourseDef, hours: number, eff: number) {
  const ce = courseEff(p, c) * eff;
  for (const [k, w] of Object.entries(c.gains) as [SkillId, number][]) if (lvOf(p, k) < c.cap) addXp(p, k, hours * XP_PER_HOUR * ce * w, c.cap);
  if (!p.done.has(c.id)) { for (const [k, w] of Object.entries(c.gains) as [SkillId, number][]) addXp(p, k, c.hours * XP_PER_HOUR * 0.25 * w, c.cap); p.done.add(c.id); }
}
function cloneProf(p: Prof): Prof { return { xp: { ...p.xp }, done: new Set(p.done), certs: new Set(p.certs), deg: p.deg, specs: new Set(p.specs), exp: { ...p.exp }, job: p.job }; }
export function profOf(c: CareerSim): Prof {
  const st = c.st;
  return {
    xp: { ...st.xp }, done: new Set(st.done.map((x) => x.id)), certs: new Set(st.certs.filter((h) => c.hasCert(h.id)).map((h) => h.id)),
    deg: c.degreeLevel(), specs: new Set(st.degrees.map((d) => d.spec)), exp: { ...st.exp }, job: st.job && !st.job.intern ? st.job.job : null,
  };
}
/** 講座を修了したときの仮の自分（アドバイザーの「この講座で応募できる職業」に使う） */
export function profWith(c: CareerSim, courseId: string, rep = 1): Prof {
  const p = profOf(c), cd = COURSE_MAP[courseId];
  if (!cd) return p;
  const eff = clamp(c.efficiency(), 0.6, 1);
  for (let i = 0; i < rep; i++) simCourse(p, cd, cd.hours, eff);
  return p;
}
const expYrs = (p: Prof, fields: string[]) => fields.reduce((a, f) => a + (p.exp[f] ?? 0), 0) / YEAR;

// スキルの深さ（前提の多いスキルほど後ろ）
const DEPTH: Record<string, number> = {};
function depthOf(k: SkillId, seen = new Set<string>()): number {
  if (DEPTH[k] !== undefined) return DEPTH[k];
  if (seen.has(k)) return 0;
  seen.add(k);
  const d = SKILL_MAP[k].pre.length ? 1 + Math.max(...SKILL_MAP[k].pre.map((x) => depthOf(x, seen))) : 0;
  DEPTH[k] = d;
  return d;
}
for (const s of SKILL_DEFS) depthOf(s.id);
const byDepth = (ks: [SkillId, number][]) => [...ks].sort((a, b) => DEPTH[a[0]] - DEPTH[b[0]]);
/** スキルごとの講座（配分2割以上） */
const BY_SKILL: Record<string, CourseDef[]> = {};
for (const s of SKILL_DEFS) BY_SKILL[s.id] = COURSE_DEFS.filter((c) => (c.gains[s.id] ?? 0) >= 0.2);

// ===== 計画の文脈 =====
interface Ctx {
  c: CareerSim;
  kind: RouteKind;
  f: Factor;
  p: Prof;
  p0: Prof;
  steps: RoadStep[];
  /** 学習・学校・試験の時間の流れ（今日からの日数） */
  t: number;
  /** 実務経験が満ちる日 */
  expEnd: number;
  /** 今の職（または踏み台の職）に就いた日 */
  jobAt: number;
  perDay: number;
  eff: number;
  targets: Map<SkillId, number>;
  short: Map<SkillId, number>;
  certPlan: Set<CertId>;
  needQuit: boolean;
  notes: string[];
  template: string | null;
  depth: number;
  /** 講座の選び方（既定はルートと同じ。最短・節約ルートはほかの選び方も試して良いほうを使う） */
  mk?: RouteKind;
}

function studyPerDay(c: CareerSim, tpl: { wd: number; we: number; sleep: number }): number {
  const e = c.st.job;
  let wdAvail = 24 - tpl.sleep - 1, weAvail = 24 - tpl.sleep - 1;
  if (e) { const w = c.workHours(false); wdAvail -= w.work + w.ot + w.commute; }
  const wd = Math.min(tpl.wd, Math.max(0, wdAvail)), we = Math.min(tpl.we, Math.max(0, weAvail));
  return Math.max(0.3, (wd * 5 + we * 2) / 7);
}
/** ルートで使う学習時間の配分（テンプレートの id と1日あたりの平均学習時間） */
export function routeTemplate(c: CareerSim, kind: RouteKind): { id: string | null; perDay: number } {
  const s = c.st.sched;
  const cur = { wd: s.auto ? s.wd.study : 0, we: s.auto ? s.we.study : 0, sleep: s.wd.sleep };
  const curDay = studyPerDay(c, cur);
  if (kind === 'work') return { id: null, perDay: Math.max(curDay, 0.3) };
  const want = kind === 'fast' ? 'study' : 'balance';
  const d = studyPerDay(c, TPL[want]);
  // 今の設定のほうが多く学べるなら、今の設定のまま
  if (curDay >= d - 0.01) return { id: null, perDay: curDay };
  return { id: want, perDay: d };
}

function fee(x: Ctx, c: CourseDef) { return x.c.courseFee(c); }
function metric(x: Ctx, c: CourseDef): number {
  const y = fee(x, c);
  switch (x.mk ?? x.kind) {
    case 'fast': return c.hours + y / 1e7;
    case 'save': return y / 1000 + 1 + c.hours / 2000;
    case 'stable': case 'income': return c.hours + y / 4000;
    default: return c.hours + y / 2500;
  }
}
/** 講座で上がるレベル（目標までの分を主に、ほかの目標スキルの分も少し数える） */
function gainOf(x: Ctx, c: CourseDef, k: SkillId, target: number): number {
  const q: Prof = { ...x.p, xp: { ...x.p.xp }, done: new Set(x.p.done) };
  const before: Record<string, number> = {};
  for (const s of Object.keys(c.gains)) before[s] = lvOf(x.p, s as SkillId);
  simCourse(q, c, c.hours, x.eff);
  const now = lvOf(q, k) - before[k];
  const need = Math.max(0, target - before[k]);
  let g = Math.min(now, need) + 0.25 * Math.min(Math.max(0, now - need), 5);
  for (const s of Object.keys(c.gains) as SkillId[]) {
    if (s === k) continue;
    const t = x.targets.get(s);
    if (t === undefined || before[s] >= t) continue;
    g += 0.3 * Math.min(lvOf(q, s) - before[s], t - before[s]);
  }
  return g;
}

function push(x: Ctx, s: Omit<RoadStep, 'at'> & { at?: number }) {
  x.steps.push({ ...s, at: Math.round(s.at ?? x.t) } as RoadStep);
}
function addCourse(x: Ctx, c: CourseDef, why: string) {
  const before: Record<string, number> = {};
  for (const s of Object.keys(c.gains)) before[s] = lvOf(x.p, s as SkillId);
  simCourse(x.p, c, c.hours, x.eff);
  const gives = (Object.keys(c.gains) as SkillId[]).map((s) => [s, lvOf(x.p, s) - before[s]] as const).filter(([, d]) => d > 0).map(([s, d]) => `${SKILL_MAP[s].name}+${d}`);
  const days = c.hours / x.perDay;
  const y = fee(x, c);
  const last = x.steps[x.steps.length - 1];
  if (last && last.kind === 'course' && last.ref === c.id && !last.active) {
    last.rep = (last.rep ?? 1) + 1; last.cost += y; last.hours += c.hours; last.days += days;
    last.gives = mergeGives(last.gives, gives);
  } else push(x, { key: `course:${c.id}`, kind: 'course', ref: c.id, name: c.name, cost: y, hours: c.hours, days, why, gives });
  x.t += days;
}
function mergeGives(a: string[], b: string[]): string[] {
  const m = new Map<string, number>();
  for (const s of [...a, ...b]) { const i = s.lastIndexOf('+'); if (i < 0) { m.set(s, 0); continue; } const k = s.slice(0, i); m.set(k, (m.get(k) ?? 0) + Number(s.slice(i + 1))); }
  return [...m.entries()].map(([k, v]) => (v ? `${k}+${v}` : k));
}

/** スキル k を target まで上げる講座を選ぶ（前提が足りなければ先に前提を上げる） */
function raise(x: Ctx, k: SkillId, target0: number, why: string, depth = 0) {
  const target = Math.min(95, Math.round(target0));
  x.targets.set(k, Math.max(x.targets.get(k) ?? 0, target));
  for (let guard = 0; guard < 16 && lvOf(x.p, k) < target; guard++) {
    const cur = lvOf(x.p, k);
    let best: CourseDef | null = null, bs = 0;
    let blocked: { c: CourseDef; lack: [SkillId, number][] } | null = null, blockedScore = 0;
    for (const c of BY_SKILL[k]) {
      if (c.cap <= cur) continue;
      // 資格対策講座は、その資格を目指すときだけ使う
      if (c.cert && !x.certPlan.has(c.cert)) continue;
      const lack = (Object.entries(c.pre) as [SkillId, number][]).map(([s, n]) => [s, Math.ceil(n * x.f.th)] as [SkillId, number]).filter(([s, n]) => lvOf(x.p, s) < n);
      const g = gainOf(x, c, k, target);
      const again = x.p.done.has(c.id);
      if (g < (again ? 1.5 : 0.8)) continue;
      // 同じ講座の繰り返しより、次の段階の講座を少し優先する
      const sc = (g / metric(x, c)) * (again ? 0.7 : 1);
      if (lack.length) { if (!blocked || sc > blockedScore) { blocked = { c, lack }; blockedScore = sc; } continue; }
      if (sc > bs) { bs = sc; best = c; }
    }
    if (!best) {
      if (blocked && depth < 5) {
        for (const [s, n] of blocked.lack) raise(x, s, n, `「${blocked.c.name}」の前提（${SKILL_MAP[s].name}Lv${n}）`, depth + 1);
        if (blocked.lack.every(([s, n]) => lvOf(x.p, s) >= n)) continue;
      }
      x.short.set(k, Math.max(x.short.get(k) ?? 0, target));
      break;
    }
    addCourse(x, best, why);
  }
}

/** 対策講座なしの予想得点（CareerSim.readiness と同じ式） */
function expectOf(p: Prof, cd: CertDef): number {
  const rs = (Object.entries(cd.skills) as [SkillId, number][]).map(([k, n]) => clamp(lvOf(p, k) / n, 0, 1.15));
  const avg = rs.reduce((a, b) => a + b, 0) / Math.max(1, rs.length);
  return (avg * 0.6 + Math.min(...rs) * 0.4) * 72 + 4;
}
function examWait(x: Ctx, cd: CertDef): number {
  const from = x.c.day + Math.ceil(x.t) + 1;
  return x.c.nextExamDay(cd, from) - (x.c.day + x.t);
}

function needCert(x: Ctx, id: CertId, why: string) {
  if (x.p.certs.has(id) || x.certPlan.has(id) && x.steps.some((s) => s.kind === 'cert' && s.ref === id)) return;
  const cd = CERT_MAP[id];
  x.certPlan.add(id);
  const e = cd.elig;
  for (const r of e?.certs ?? []) needCert(x, r, `「${cd.name}」の受験資格`);
  if (e && (e.degree !== undefined || e.spec?.length)) needDegree(x, e.degree ?? 2, e.spec, `「${cd.name}」の受験資格`);
  if (e?.exp) needExp(x, e.expFields ?? ALL_FIELDS, e.exp, `「${cd.name}」の受験資格（実務経験${e.exp}年）`);
  for (const [k, n] of byDepth(Object.entries(cd.skills) as [SkillId, number][])) raise(x, k, Math.ceil(n * x.f.cert), `「${cd.name}」の合格（${SKILL_MAP[k].name}Lv${n}が目安）`);
  const prep = COURSE_MAP[`p_${id}`];
  // 対策講座：試験のぶれ（±8点）を見込んでも合格点に届かないとき（安定重視は必ず）受ける
  if (x.f.prep && prep && !x.p.done.has(prep.id) && (x.kind === 'stable' || expectOf(x.p, cd) < cd.pass + 8)) addCourse(x, prep, `「${cd.name}」の試験対策（予想得点が上がる）`);
  // 試験日まで待つ
  const wait = Math.max(1, examWait(x, cd));
  const at = x.t;
  x.t += wait;
  const y = x.c.examFee(cd);
  push(x, { key: `cert:${id}`, kind: 'cert', ref: id, name: `資格「${cd.name}」を取得`, cost: y, hours: 0, days: wait, at, why, gives: [cd.name, ...(cd.allowance ? [`資格手当 月${Math.round(cd.allowance / 1000)}千円`] : [])] });
  x.p.certs.add(id);
}

function schoolHoursPerDay(x: Ctx, mode: StudyMode) { return mode === 'full' ? (TPL.school.wd * 5 + TPL.school.we * 2) / 7 : Math.max(0.5, x.perDay); }
function pickProgram(x: Ctx, level: number, specs: DegreeSpec[] | undefined): { p: ProgramDef; mode: StudyMode } | null {
  const cands = PROGRAMS.filter((p) => p.grant.level > 0 && p.grant.level >= level && (!specs?.length || specs.includes(p.grant.spec)));
  if (!cands.length) return null;
  const working = !!x.p.job;
  const modeOf = (p: ProgramDef): StudyMode => {
    const has = (m: StudyMode) => p.modes.includes(m);
    if (x.kind === 'fast') return has('full') ? 'full' : p.modes[0];
    if (x.kind === 'save') return has('online') ? 'online' : has('evening') ? 'evening' : p.modes[0];
    if (x.kind === 'work' || working) return has('evening') ? 'evening' : has('online') ? 'online' : p.modes[0];
    return has('full') ? 'full' : p.modes[0];
  };
  const rel = (p: ProgramDef) => p.gains.reduce((a, [k, w]) => a + (x.targets.has(k) ? w : 0), 0);
  const total = (p: ProgramDef, m: StudyMode) => p.entry + p.fee * MODE_FEE[m] * Math.ceil(p.years);
  let best: { p: ProgramDef; mode: StudyMode } | null = null, bs = -Infinity;
  for (const p of cands) {
    const m = modeOf(p);
    // 学位の段階が必要以上に高い課程は、時間と費用がかかるので避ける
    const over = (p.grant.level - level) * 2 + (p.req.degree ?? 0);
    const sc = x.kind === 'save' ? -total(p, m) / 1e5 - over * 3
      : x.kind === 'fast' ? -p.years * 10 - over * 5 + rel(p)
      : rel(p) * 10 - p.years * 2 - total(p, m) / 1e6 - over * 4;
    if (sc > bs) { bs = sc; best = { p, mode: m }; }
  }
  return best;
}
function needDegree(x: Ctx, level: number, specs: DegreeSpec[] | undefined, why: string) {
  const has = x.p.deg >= level && (!specs?.length || specs.some((s) => x.p.specs.has(s)));
  if (has) return;
  const pick = pickProgram(x, level, specs);
  if (!pick) { x.notes.push(`${DEGREE_LEVEL_NAME[level]}の学位を取れる課程が見つかりません`); return; }
  const { p, mode } = pick;
  if (p.req.degree !== undefined || p.req.spec?.length) needDegree(x, p.req.degree ?? 2, p.req.spec, `「${SCHOOL_MAP[p.school].name}」の入学条件`);
  if (p.req.exp) needExp(x, ALL_FIELDS, p.req.exp, `「${SCHOOL_MAP[p.school].name}」の入学条件（実務経験${p.req.exp}年）`);
  for (const [k, n] of byDepth(Object.entries(p.req.skills ?? {}) as [SkillId, number][])) raise(x, k, n, `「${SCHOOL_MAP[p.school].name}」の入学試験（${SKILL_MAP[k].name}Lv${n}が目安）`);
  const hours = p.years * HOURS_PER_YEAR;
  const days = Math.max(p.years * YEAR, hours / schoolHoursPerDay(x, mode)) + 10;
  const disc = x.c.eduDiscount();
  const yearly = Math.round(p.fee * MODE_FEE[mode] * (1 - disc) / 1000) * 1000;
  const cost = (p.school === 'kunren' ? 0 : 30_000) + p.entry + yearly * Math.ceil(p.years);
  const before: Record<string, number> = {};
  for (const [k] of p.gains) before[k] = lvOf(x.p, k);
  for (const [k, w, cap] of p.gains) addXp(x.p, k, hours * XP_PER_HOUR * x.eff * w * 0.9, cap);
  const gives = [p.grant.name, ...p.gains.map(([k]) => [k, lvOf(x.p, k) - before[k]] as const).filter(([, d]) => d > 0).map(([k, d]) => `${SKILL_MAP[k].name}+${d}`)];
  push(x, { key: `school:${p.id}`, kind: 'school', ref: p.id, name: `${SCHOOL_MAP[p.school].name}「${p.name}」（${MODE_NAME[mode]}）`, cost, hours, days, why, gives, mode });
  x.t += days;
  x.p.deg = Math.max(x.p.deg, p.grant.level);
  x.p.specs.add(p.grant.spec);
  if (mode === 'full' && x.p.job) { x.needQuit = true; x.p.job = null; x.expEnd = Math.max(x.expEnd, x.t); }
}

/** 実務経験を積む職業（踏み台）を選ぶ */
function pickStepping(x: Ctx, fields: string[], mgmt: boolean): JobDef | null {
  let best: JobDef | null = null, bs = Infinity;
  for (const j of JOB_DEFS) {
    if (!fields.includes(j.field) || j.field === 'exec' || j.tier > 3) continue;
    if (j.certs?.length || j.spec?.length || j.exp || j.expOrCert || j.mgmtExp || j.type === 'part') continue;
    if ((j.degree ?? 0) > x.p.deg) continue;
    if (!x.c.emerged(j)) continue;
    if (mgmt && j.track !== 'mgmt') continue;
    let gap = 0;
    for (const [k, n] of Object.entries(j.skills) as [SkillId, number][]) gap += Math.max(0, Math.ceil(n * 0.75) - lvOf(x.p, k));
    // どの分野でもよいとき（経営層を目指すとき）は、事務・営業・金融・IT・コンサルの職を優先する
    const pref = fields.length >= ALL_FIELDS.length && !['office', 'retail', 'finance', 'it', 'consulting'].includes(j.field) ? 40 : 0;
    const sc = gap * 10 + pref - (x.kind === 'stable' ? j.stability * 30 : j.pay / 10_000);
    if (sc < bs) { bs = sc; best = j; }
  }
  return best;
}
function needExp(x: Ctx, fields: string[], years: number, why: string, mgmt = false) {
  const have = expYrs(x.p, fields);
  if (have >= years - 1e-6) return;
  const cur = x.p.job ? JOB_MAP[x.p.job] : null;
  if (!cur || !fields.includes(cur.field) || (mgmt && cur.track !== 'mgmt')) {
    // 管理職経験も必要な職なら、昇進できる職場（管理職コース）を選ぶ
    const sj = (mgmt ? pickStepping(x, fields, true) : null) ?? pickStepping(x, fields, false);
    if (!sj) { x.notes.push(`${fields.map((f) => FIELD_NAME[f as Field] ?? f).join('・')}の実務経験を積める職業が見つかりません`); return; }
    needJob(x, sj.id, `${FIELD_NAME[sj.field]}の実務経験を積むため`, true);
  }
  const j = JOB_MAP[x.p.job!];
  const k = j.type === 'part' ? 0.6 : 1;
  const left = years - expYrs(x.p, fields);
  const days = (left * YEAR) / k;
  const start = x.p.job === x.p0.job ? 0 : x.jobAt;
  const fname = fields.length >= ALL_FIELDS.length ? '仕事' : fields.map((f) => FIELD_NAME[f as Field] ?? f).join('・');
  push(x, { key: `exp:${fields.length >= ALL_FIELDS.length ? 'all' : fields.join(',')}`, kind: 'exp', ref: fields.length >= ALL_FIELDS.length ? 'all' : fields.join(','), name: `${fname}の実務経験 ${Math.round(years * 10) / 10}年`, cost: 0, hours: 0, days, at: start, why, gives: [`実務経験 +${Math.round(left * 10) / 10}年`], prog: clamp(have / years, 0, 1) });
  x.expEnd = Math.max(x.expEnd, start + days);
  x.p.exp[j.field] = (x.p.exp[j.field] ?? 0) + left * YEAR;
}
function needMgmt(x: Ctx, years: number, why: string) {
  const have = (x.p.exp.mgmt ?? 0) / YEAR;
  if (have >= years - 1e-6) return;
  const cur = x.p.job ? JOB_MAP[x.p.job] : null;
  if (!cur || cur.track !== 'mgmt') {
    const sj = pickStepping(x, ALL_FIELDS, true);
    if (sj) needJob(x, sj.id, '管理職に昇進できる職場で経験を積むため', true);
  }
  // 係長に必要なスキル
  raise(x, 'leadership', 35, '係長への昇進（リーダーシップLv35）');
  raise(x, 'pm', 25, '係長への昇進（プロジェクト管理Lv25）');
  const j = x.p.job ? JOB_MAP[x.p.job] : null;
  // 係長への昇進は勤続（＋同分野の経験の半分）6年が目安。いまの職なら今までの経験を数える
  const yrs = j && x.p.job === x.p0.job ? (x.c.tenureYears() + expYrs(x.p0, [j.field]) * 0.5) : 0;
  const promo = Math.max(0, 6 - yrs) * YEAR;
  const left = years - have;
  const start = x.p.job === x.p0.job ? 0 : x.jobAt;
  const days = promo + left * YEAR;
  push(x, { key: 'mgmt:', kind: 'mgmt', ref: '', name: `管理職（係長以上）として${Math.round(years * 10) / 10}年`, cost: 0, hours: 0, days, at: start, why, gives: [`管理職経験 +${Math.round(left * 10) / 10}年`], prog: clamp(have / years, 0, 1) });
  x.expEnd = Math.max(x.expEnd, start + days);
  x.p.exp.mgmt = (x.p.exp.mgmt ?? 0) + left * YEAR;
}

function huntDays(x: Ctx) { return Math.round(15 / clamp(x.c.hiringMult(), 0.4, 1.6)); }
function needJob(x: Ctx, id: string, why: string, stepping: boolean) {
  const j = JOB_MAP[id];
  if (!j || x.p.job === id) return;
  if (x.depth > 4) return;
  x.depth++;
  const sf = stepping ? 0.75 : x.f.skill;
  const tgtOf = (n: number) => Math.min(Math.max(Math.ceil(n * sf), Math.ceil(n * 0.55) + 2), n + 8);
  // 先に目標のスキルを登録しておく（学校の学部や講座を選ぶときに、目標に役立つものを優先する）
  for (const [k, n] of Object.entries(j.skills) as [SkillId, number][]) x.targets.set(k, Math.max(x.targets.get(k) ?? 0, tgtOf(n)));
  for (const c of j.certs ?? []) needCert(x, c, `「${j.name}」の必須資格`);
  if (j.degree !== undefined || j.spec?.length) needDegree(x, j.degree ?? 2, j.spec, `「${j.name}」の応募条件（学歴）`);
  const fields = expFieldsOf(j);
  const altCert = () => {
    const alts = (j.expOrCert?.certs ?? []).filter((c) => !CERT_MAP[c].elig?.exp);
    if (!alts.length) return null;
    return [...alts].sort((a, b) => CERT_MAP[a].hours - CERT_MAP[b].hours)[0];
  };
  const altHeld = (j.expOrCert?.certs ?? []).some((c) => x.p.certs.has(c));
  const ef = stepping ? 0.5 : x.f.exp;
  if (j.exp && !altHeld) {
    const need = j.exp * ef, have = expYrs(x.p, fields);
    if (have < need) { const a = x.f.alt ? altCert() : null; if (a && have < j.exp * 0.5) needCert(x, a, `「${j.name}」の実務経験の代わり`); else needExp(x, fields, need, `「${j.name}」の応募条件（実務経験${j.exp}年${ef < 1 ? `。応募は${Math.round(need * 10) / 10}年から` : ''}）`, !!j.mgmtExp); }
  } else if (j.expOrCert && !altHeld) {
    const need = j.expOrCert.years * ef, have = expYrs(x.p, fields);
    if (have < need) { const a = x.f.alt ? altCert() : null; if (a) needCert(x, a, `「${j.name}」の応募条件（実務経験の代わり）`); else needExp(x, fields, need, `「${j.name}」の応募条件（実務経験${j.expOrCert.years}年）`); }
  }
  if (j.mgmtExp) needMgmt(x, j.mgmtExp * (stepping ? 0.5 : x.f.exp), `「${j.name}」の応募条件（管理職経験${j.mgmtExp}年）`);
  for (const [k, n] of byDepth(Object.entries(j.skills) as [SkillId, number][])) raise(x, k, tgtOf(n), `「${j.name}」の推奨スキル（${SKILL_MAP[k].name}Lv${n}）`);
  // 高収入ルート：次の上位職で求められるスキルも伸ばしておく（入社後の昇進・転職で年収が上がる）
  if (!stepping && x.kind === 'income') {
    const nj = JOB_MAP[(NEXT_CAREER[j.id] ?? [])[0] ?? ''];
    if (nj) for (const [k, n] of byDepth((Object.entries(nj.skills) as [SkillId, number][]).filter(([k]) => !(k in j.skills)).sort((a, b) => b[1] - a[1]).slice(0, 2))) raise(x, k, Math.min(70, Math.ceil(n * 0.7)), `次の上位職「${nj.name}」に向けて（${SKILL_MAP[k].name}Lv${n}）`);
  }
  if (!stepping && x.f.extraCert) {
    const extra = CERT_DEFS.filter((c) => c.field === j.field && !x.p.certs.has(c.id) && !c.elig && c.allowance > 0).sort((a, b) => (x.kind === 'income' ? b.allowance - a.allowance : a.hours - b.hours))[0];
    if (extra) needCert(x, extra.id, x.kind === 'income' ? `資格手当で月給が上がる（月${Math.round(extra.allowance / 1000)}千円）` : '関連資格は選考で加点される');
  }
  const at = Math.max(x.t, x.expEnd);
  const days = huntDays(x);
  push(x, { key: `job:${id}`, kind: 'job', ref: id, name: stepping ? `「${j.name}」として働く` : `「${j.name}」に就職・転職`, cost: 0, hours: 0, days, at, why, gives: [j.name], stepping });
  x.t = at + days;
  x.jobAt = x.t;
  x.p.job = id;
  x.depth--;
}

// ===== 年収・採用見込み =====
/** 職業の想定年収（月給×12＋賞与2.5か月＋成果報酬の半分）。物価・人材需要で変わる */
export function annualOf(c: CareerSim, j: JobDef, rank = 0, certAllow = 0): number {
  const dem = c.jobDemand(j);
  const shortage = clamp(1 + (dem - 1) * 0.08 + (c.hiringMult() - 1) * 0.06, 0.9, 1.15);
  const base = j.pay * shortage * c.wageIdx();
  const lad = ladderOf(j), R = lad[Math.min(rank, lad.length - 1)];
  const monthly = base * R.mult + base * (R.allow ?? 0) + certAllow * c.wageIdx();
  const bonus = j.type === 'part' ? 0 : base * 2.5;
  const perf = base * (j.perf ?? 0) * 0.5 * 12;
  return Math.round(monthly * 12 + bonus + perf);
}
/** 今の年収（月給×12＋賞与の目安） */
export function annualNow(c: CareerSim): number {
  const e = c.st.job;
  if (!e) return 0;
  const j = JOB_MAP[e.job];
  const a = c.allowances(e);
  return Math.round((c.monthlyPay() + a.cert + a.rank) * 12 + (j.type === 'part' ? 0 : e.base * e.traits.bonusMonths) + e.base * (j.perf ?? 0) * 0.5 * 12);
}
/** 仮の自分での応募条件の判定（CareerSim.check と同じ式） */
export function vcheck(c: CareerSim, j: JobDef, p: Prof) {
  const blocks: string[] = [];
  let ratioSum = 0, n = 0;
  for (const [k, need] of Object.entries(j.skills) as [SkillId, number][]) {
    const have = lvOf(p, k);
    if (have < need * 0.55 - 2) blocks.push(`${SKILL_MAP[k].name}が大きく不足`);
    ratioSum += clamp(need > 0 ? have / need : 1, 0, 1.25); n++;
  }
  for (const x of j.certs ?? []) if (!p.certs.has(x)) blocks.push(`資格「${CERT_MAP[x].name}」`);
  if (j.degree !== undefined && p.deg < j.degree) blocks.push('学歴');
  if (j.spec?.length && !j.spec.some((s) => p.specs.has(s))) blocks.push('専攻の学位');
  const fields = expFieldsOf(j);
  let expScore = 1;
  const alt = (j.expOrCert?.certs ?? []).some((x) => p.certs.has(x));
  const yrs = expYrs(p, fields);
  if (j.exp && !alt && yrs < j.exp) { if (yrs < j.exp * 0.5) blocks.push('実務経験'); expScore = yrs / j.exp; }
  else if (!j.exp && j.expOrCert && !alt && yrs < j.expOrCert.years) { if (yrs < j.expOrCert.years * 0.5) blocks.push('実務経験'); expScore = yrs / j.expOrCert.years; }
  if (j.mgmtExp) { const m = (p.exp.mgmt ?? 0) / YEAR; if (m < j.mgmtExp * 0.5) blocks.push('管理職経験'); else if (m < j.mgmtExp) expScore = Math.min(expScore, m / j.mgmtExp); }
  const skillScore = n ? ratioSum / n : 1;
  const bonus = Math.min(10, ((p.exp[`job:${j.id}`] ?? 0) / YEAR) * 4 + expYrs(p, [j.field]) * 1.5);
  const certBonus = CERT_DEFS.filter((x) => x.field === j.field && p.certs.has(x.id)).length * 3;
  const degBonus = Math.max(0, p.deg - (j.degree ?? 0)) * 2;
  const score = clamp(skillScore * 62 + clamp(expScore, 0, 1) * 18 + bonus + certBonus + degBonus, 0, 100);
  return { ok: blocks.length === 0, blocks, score };
}
/** 1社あたりの採用見込み（求人の倍率は需要と景気から見積もる） */
export function vchance(c: CareerSim, j: JobDef, p: Prof): number {
  const v = vcheck(c, j, p);
  if (!v.ok) return 0;
  const dem = c.jobDemand(j), hire = c.hiringMult();
  const ratio = clamp((2.4 / hire) * (j.tier >= 4 ? 1.5 : 1) * (dem > 1.3 ? 0.7 : 1), 0.5, 14);
  const bar = (b: number) => b + Math.log2(Math.max(0.5, ratio)) * 5;
  const p1 = 1 / (1 + Math.exp(-(v.score - bar(48)) / 6));
  const p2 = 1 / (1 + Math.exp(-(v.score * 0.55 + c.interviewPower() * 0.45 - bar(55)) / 6));
  return clamp(p1 * p2, 0, 0.97);
}
/** 仮の自分の中途入社の役職（CareerSim.startRank と同じ考え方） */
function vstartRank(j: JobDef, p: Prof): number {
  const lad = ladderOf(j);
  const yrs = expYrs(p, expFieldsOf(j));
  const ks = Object.keys(j.skills) as SkillId[];
  const list = ks.length ? ks : j.grow.map((g) => g[0]);
  const core = list.reduce((a, k) => a + lvOf(p, k), 0) / Math.max(1, list.length);
  let r = 0;
  for (let i = 1; i < Math.min(lad.length, 6); i++) {
    const R = lad[i];
    if (yrs >= R.years * 0.85 && core >= (R.core ?? 0) && Object.entries(R.skills ?? {}).every(([k, v]) => lvOf(p, k as SkillId) >= (v ?? 0))) r = i; else break;
  }
  return r;
}

// ===== ルート =====
export interface Route {
  kind: RouteKind;
  goal: string;
  name: string;
  /** 目標の職業（事業・能力の目標は null） */
  job: string | null;
  steps: RoadStep[];
  cost: number;
  days: number;
  courses: number;
  hours: number;
  certs: CertId[];
  degrees: string[];
  skills: { id: SkillId; from: number; to: number }[];
  /** 新しく応募できるようになる職業（月給の高い順） */
  jobs: string[];
  /** 想定年収（目標の職業・入社時） */
  income: number;
  incomeNow: number;
  /** 将来のキャリアアップの可能性 1〜5 と説明 */
  upside: number;
  upsideText: string;
  /** 1社あたりの採用見込み */
  chance: number;
  /** 講座だけでは届かない（実務で伸ばす）スキル */
  short: { id: SkillId; need: number; reach: number }[];
  template: string | null;
  perDay: number;
  needQuit: boolean;
  notes: string[];
  feasible: boolean;
}

export function goalDef(id: string): GoalDef | null {
  if (id.startsWith('job:')) {
    const j = JOB_MAP[id.slice(4)];
    return j ? { id, name: j.name, cat: 'work', job: j.id, desc: j.desc } : null;
  }
  return GOAL_MAP[id] ?? null;
}

function goalSkillFactor(kind: RouteKind) { return kind === 'fast' || kind === 'save' ? 0.85 : kind === 'stable' || kind === 'income' ? 1.1 : 1; }

/** 目標とルートの種類から計画を作る。job は目的の目標で選んだ職業 */
export function planRoute(c: CareerSim, goalId: string, kind: RouteKind, job?: string | null): Route {
  // 講座を1つずつ選ぶ方法は全体の最適を保証しないので、最短は期間・節約は費用が最も少ない選び方を採る
  if (kind !== 'fast' && kind !== 'save') return planWith(c, goalId, kind, job);
  let best: Route | null = null;
  // 節約ルートは、学習効率を控えめ（0.9）に見積もった計画も試す（少ない講座で足りる組み合わせが見つかることがある）
  for (const cap of kind === 'save' ? [1, 0.9] : [1]) for (const mk of [kind, 'balance', kind === 'fast' ? 'save' : 'fast'] as RouteKind[]) {
    const r = planWith(c, goalId, kind, job, mk, cap);
    if (!best || (kind === 'fast' ? r.days < best.days - 0.5 || (Math.abs(r.days - best.days) <= 0.5 && r.cost < best.cost) : r.cost < best.cost || (r.cost === best.cost && r.days < best.days))) best = r;
  }
  return best!;
}
function planWith(c: CareerSim, goalId: string, kind: RouteKind, job?: string | null, mk?: RouteKind, effCap = 1): Route {
  const g = goalDef(goalId);
  const p0 = profOf(c);
  const tpl = routeTemplate(c, kind);
  const x: Ctx = {
    c, kind, f: FACTOR[kind], p: cloneProf(p0), p0, steps: [], t: 0, expEnd: 0, jobAt: 0, perDay: tpl.perDay,
    eff: clamp(c.efficiency(), 0.6, kind === 'fast' ? 0.9 : effCap), targets: new Map(), short: new Map(), certPlan: new Set(), needQuit: false, notes: [], template: tpl.id, depth: 0, mk,
  };
  // 受講中の講座・在学中の学校・申込済みの試験は、すでに始まっている工程として先頭に置く
  const st = c.st;
  for (const e of st.courses) {
    const cd = COURSE_MAP[e.id];
    if (!cd) continue;
    const left = Math.max(0, cd.hours - e.h);
    const before: Record<string, number> = {};
    for (const s of Object.keys(cd.gains)) before[s] = lvOf(x.p, s as SkillId);
    simCourse(x.p, cd, left, x.eff);
    const gives = (Object.keys(cd.gains) as SkillId[]).map((s) => [s, lvOf(x.p, s) - before[s]] as const).filter(([, d]) => d > 0).map(([s, d]) => `${SKILL_MAP[s].name}+${d}`);
    const days = left / Math.max(0.3, x.perDay);
    push(x, { key: `course:${cd.id}`, kind: 'course', ref: cd.id, name: cd.name, cost: 0, hours: left, days, why: '受講中', gives, active: true, prog: e.h / cd.hours });
    x.t += days;
  }
  if (st.school && !st.school.leave) {
    const pg = PROGRAMS.find((q) => q.id === st.school!.prog);
    if (pg) {
      const need = pg.years * HOURS_PER_YEAR, left = Math.max(0, need - st.school.h);
      for (const [k, w, cap] of pg.gains) addXp(x.p, k, left * XP_PER_HOUR * x.eff * w * 0.9, cap);
      const days = Math.max(st.school.start + pg.years * YEAR - c.day, left / schoolHoursPerDay(x, st.school.mode));
      push(x, { key: `school:${pg.id}`, kind: 'school', ref: pg.id, name: `${SCHOOL_MAP[pg.school].name}「${pg.name}」（${MODE_NAME[st.school.mode]}）`, cost: 0, hours: left, days, why: '在学中', gives: [pg.grant.name], active: true, prog: st.school.h / need, mode: st.school.mode });
      x.t += days;
      x.p.deg = Math.max(x.p.deg, pg.grant.level); x.p.specs.add(pg.grant.spec);
    }
  }
  for (const ex of st.exams) {
    const cd = CERT_MAP[ex.id];
    if (c.readiness(cd).expect >= cd.pass) { x.p.certs.add(ex.id); x.certPlan.add(ex.id); push(x, { key: `cert:${ex.id}`, kind: 'cert', ref: ex.id, name: `資格「${cd.name}」を取得`, cost: 0, hours: 0, days: Math.max(0, ex.day - c.day), at: 0, why: '申込済み', gives: [cd.name], active: true }); }
  }
  const nActive = x.steps.length;
  let target: JobDef | null = null;
  if (g) {
    const jid = g.job ?? job ?? null;
    if (jid && JOB_MAP[jid]) { target = JOB_MAP[jid]; needJob(x, jid, `目標「${g.name}」`, false); }
    else if (g.skills) {
      const gf = goalSkillFactor(kind);
      if (x.f.extraCert) for (const cc of g.certs ?? []) needCert(x, cc, `「${g.name}」に役立つ資格`);
      for (const [k, n] of byDepth(Object.entries(g.skills) as [SkillId, number][])) raise(x, k, Math.ceil(n * gf), `「${g.name}」に必要な${SKILL_MAP[k].name}（Lv${n}が目安）`);
      if (g.biz) {
        const at = Math.max(x.t, x.expEnd);
        const bizSteps: [string, string, string][] = g.biz === 'solo' ? [['solo', '個人事業を始める', '元手20万円から始められる商売を選ぶ']]
          : g.biz === 'firm' ? [['firm', '会社を設立する', '業種・資本金・資金調達を決める（拠点の費用は最安でも1,200万円程度）']]
          : [['firm', '会社を設立する', '上場には自分の会社が必要'], ['ipo', '株式を上場する', '会社を成長させて上場審査を通す']];
        let tt = at;
        for (const [ref, name, why] of bizSteps) { push(x, { key: `biz:${ref}`, kind: 'biz', ref, name, cost: 0, hours: 0, days: ref === 'ipo' ? YEAR * 3 : 20, at: tt, why, gives: [name] }); tt += ref === 'ipo' ? YEAR * 3 : 20; }
        x.t = tt;
      }
    }
  }
  // 受講中の講座のうち、目標に関係しないものは工程から外す（学習時間は使うので期間には含めたまま）
  const rel = new Set<string>([...x.targets.keys()]);
  x.steps = x.steps.filter((s, i) => i >= nActive || s.kind !== 'course' || Object.keys(COURSE_MAP[s.ref].gains).some((k) => rel.has(k)));
  const days = Math.max(x.t, x.expEnd);
  const cost = x.steps.reduce((a, s) => a + s.cost, 0);
  const skills = (Object.keys(x.p.xp) as SkillId[]).map((k) => ({ id: k, from: lvOf(p0, k), to: lvOf(x.p, k) })).filter((s) => s.to > s.from).sort((a, b) => (b.to - b.from) - (a.to - a.from));
  const jobs = JOB_DEFS.filter((j) => c.emerged(j) && !vcheck(c, j, p0).ok && vcheck(c, j, x.p).ok).sort((a, b) => b.pay - a.pay).map((j) => j.id);
  const certAllow = target ? [...x.p.certs].filter((id) => CERT_MAP[id].field === target!.field || (target!.certs ?? []).includes(id) || (target!.expOrCert?.certs ?? []).includes(id)).reduce((a, id) => a + CERT_MAP[id].allowance, 0) : 0;
  const income = target ? annualOf(c, target, vstartRank(target, x.p), certAllow) : 0;
  const chance = target ? vchance(c, target, x.p) : 1;
  const up = upsideOf(c, g, target);
  const short = [...x.short.entries()].map(([id, need]) => ({ id, need, reach: lvOf(x.p, id) })).filter((s) => s.reach < s.need);
  const route: Route = {
    kind, goal: goalId, name: g?.name ?? '—', job: target?.id ?? null, steps: x.steps, cost, days: Math.round(days),
    courses: x.steps.filter((s) => s.kind === 'course').reduce((a, s) => a + (s.rep ?? 1), 0), hours: Math.round(x.steps.reduce((a, s) => a + s.hours, 0)),
    certs: x.steps.filter((s) => s.kind === 'cert').map((s) => s.ref as CertId), degrees: x.steps.filter((s) => s.kind === 'school').map((s) => s.gives[0]),
    skills, jobs, income, incomeNow: annualNow(c), upside: up.score, upsideText: up.text, chance, short, template: x.template, perDay: x.perDay, needQuit: x.needQuit, notes: x.notes,
    feasible: !!g && x.notes.length === 0,
  };
  return route;
}

function upsideOf(c: CareerSim, g: GoalDef | null, j: JobDef | null): { score: number; text: string } {
  if (!g) return { score: 1, text: '—' };
  if (!j) {
    if (g.biz === 'solo') return { score: 3, text: '個人事業から会社の設立・上場へ広げられる' };
    if (g.biz === 'firm') return { score: 5, text: '会社を成長させれば上場も目指せる。報酬は業績しだい' };
    if (g.biz === 'ipo') return { score: 5, text: '上場企業の経営者。持株の価値が資産になる' };
    return { score: 4, text: '起業・経営・投資分析のどれにも役立つ基礎' };
  }
  const lad = ladderOf(j);
  const next = (NEXT_OF(j.id)).map((id) => JOB_MAP[id]?.name).filter(Boolean);
  const top = lad[lad.length - 1].name;
  const score = clamp(Math.round(c.outlook(j) * 0.6 + (lad.length >= 9 ? 1.5 : lad.length > 1 ? 1 : 0) + (next.length ? 0.8 : 0)), 1, 5);
  return { score, text: `${lad.length > 1 ? `${j.track === 'spec' ? '専門職' : '管理職'}コースで「${top}」まで昇進できる` : '役職の昇進はない'}${next.length ? `。次の候補：${next.join('・')}` : ''}` };
}
const NEXT_OF = (id: string) => NEXT_CAREER[id] ?? [];

/** 目的の目標：候補の職業を選ぶ */
export function pickCandidates(c: CareerSim, kind: PickKind): JobDef[] {
  const now = annualNow(c);
  const curJob = c.st.job?.job ?? null;
  let js = JOB_DEFS.filter((j) => c.emerged(j) && j.id !== curJob && j.type !== 'part');
  if (kind === 'income') js = js.filter((j) => annualOf(c, j) >= 10_000_000);
  else if (kind === 'stable') js = js.filter((j) => j.stability >= 5);
  else if (kind === 'growth') js = [...js].sort((a, b) => c.jobDemand(b) - c.jobDemand(a)).filter((j, i) => i < 10 && c.jobDemand(j) >= 1.05);
  else js = js.filter((j) => annualOf(c, j) > Math.max(now * 1.15, 3_000_000) && j.tier <= 4);
  return js.slice(0, 40);
}
export function pickJob(c: CareerSim, kind: PickKind): { job: string | null; route: Route | null } {
  let best: { job: string; route: Route; sc: number } | null = null;
  const now = annualNow(c);
  for (const j of pickCandidates(c, kind)) {
    const r = planRoute(c, `job:${j.id}`, 'balance');
    if (!r.feasible) continue;
    const sc = kind === 'growth' ? c.jobDemand(j) * j.future * 1000 / (r.days + 240)
      : kind === 'quick' ? (r.income - now) / (r.days + 120)
      : kind === 'stable' ? r.income / 10_000 * 0.3 - r.days * 0.4 - r.cost / 100_000
      : -r.days - r.cost / 20_000;
    if (!best || sc > best.sc) best = { job: j.id, route: r, sc };
  }
  return best ? { job: best.job, route: best.route } : { job: null, route: null };
}

export { ROUTE_INFO };
