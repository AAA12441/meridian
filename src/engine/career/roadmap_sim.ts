// キャリアロードマップの実行（v26.4）。CareerSim.stepDay から1日1回だけ呼ばれる（lastDay で二重に動かない）。
// ・毎日、いまの状態から計画を作り直す（修了・取得した工程は自然に消え、仕事を失えば踏み台の職が入る）
// ・自動受講：前提を満たした講座から順に、空いている受講枠（3講座）で既存の enroll を呼ぶ（受講料は enroll の中で1回だけ払う）
//   資金が足りないときは止めて理由を出し、足りるようになれば自動で再開する。資格試験・学校・転職・起業は確認を求めるだけ
// ・景気や人材需要が変わっても目標は変えない。変更案（prop）を出し、プレイヤーが選んだときだけ変える
// ・乱数を使わない（既存の乱数列を変えない）
import { COURSE_MAP } from './courses';
import { CERT_MAP, type CertId } from './certs';
import { JOB_DEFS, JOB_MAP } from './jobs';
import { PROGRAM_MAP, SCHOOL_MAP } from './schools';
import { SKILL_MAP, type SkillId } from './skills';
import { goalDef, planRoute, pickJob, annualNow, annualOf, profOf, profWith, vcheck, type Route } from './roadmap';
import { wxOf } from '../wx/registry';
import { HOME } from '../wx/countries';
import { GOAL_MAP, NEXT_BIZ, NEXT_CAREER, ROAD_GOALS, ROUTE_INFO, ROUTE_KINDS, newRoadState, type RoadAsk, type RoadState, type RoadStep, type RouteKind } from './roadmap_data';
import type { CareerSim } from './sim';

const YEAR = 240;
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const yen = (v: number) => `${Math.round(v).toLocaleString('ja-JP')}円`;
export const man = (v: number) => (Math.abs(v) >= 10_000 ? `${(Math.round(v / 1000) / 10).toLocaleString('ja-JP', { maximumFractionDigits: v >= 1e7 ? 0 : 1 })}万円` : yen(v));
/** 日数の目安（ゲーム内：1か月20日・1年240日） */
export function dur(days: number): string {
  const d = Math.max(0, Math.round(days));
  if (d < 20) return `${d}日`;
  if (d < YEAR) return `${Math.round(d / 20)}か月`;
  const y = Math.floor(d / YEAR), m = Math.round((d % YEAR) / 20);
  return m ? `${y}年${m === 12 ? '' : `${m}か月`}` : `${y}年`;
}
const MAX_COURSES = 3;
const TH: Record<RouteKind, number> = { fast: 0.6, save: 0.6, balance: 0.85, work: 0.85, stable: 0.85, income: 0.85 };

export interface Result<T = {}> { ok: boolean; error?: string; data?: T }
const ok = <T>(data?: T): Result<T> => ({ ok: true, data });
const ng = (error: string): Result<any> => ({ ok: false, error });

export interface RoadTip { id: string; tone: 'pos' | 'neg' | 'neu' | 'gold'; title: string; body: string; action?: { kind: 'enroll' | 'strat' | 'goal' | 'go'; ref: string; label: string } }

export class RoadmapSim {
  private cache = new Map<string, Route>();
  private cacheSig = '';
  private pickCache = new Map<string, string | null>();
  constructor(public c: CareerSim) {
    const st = c.st;
    st.road ??= newRoadState();
    const R = st.road;
    // 旧データの補完（足りない項目だけ）
    R.hist ??= []; R.achieved ??= []; R.log ??= []; R.cool ??= {}; R.noted ??= {}; R.steps ??= []; R.base ??= { days: 0, cost: 0 };
  }
  get st(): RoadState { return this.c.st.road!; }
  get day() { return this.c.day; }

  // ===== 計画（同じ状態なら同じ結果を返す） =====
  private sig(): string {
    const st = this.c.st;
    let xs = 0;
    for (const v of Object.values(st.xp)) xs += v;
    return [this.day, Math.round(xs), st.courses.map((e) => `${e.id}:${Math.floor(e.h)}`).join(','), st.certs.map((h) => h.id).join(','), st.exams.length, st.degrees.length,
      st.job?.job ?? '', st.job?.rank ?? '', st.school?.prog ?? '', Math.floor(st.school?.h ?? 0), st.done.length, st.sched.template, st.sched.auto, st.sched.wd.study, st.sched.we.study,
      Math.round(this.c.h.s.cash / 10_000)].join('|');
  }
  private fresh() { const s = this.sig(); if (s !== this.cacheSig) { this.cacheSig = s; this.cache.clear(); this.pickCache.clear(); } }
  /** 目的の目標で選ぶ職業（選んだ目標はその職業のまま。ほかは毎日選び直す） */
  resolve(goal: string): string | null {
    const g = goalDef(goal);
    if (!g) return null;
    if (g.job) return g.job;
    if (!g.pick) return null;
    if (goal === this.st.goal && this.st.target) return this.st.target;
    this.fresh();
    if (!this.pickCache.has(goal)) this.pickCache.set(goal, pickJob(this.c, g.pick).job);
    return this.pickCache.get(goal) ?? null;
  }
  route(goal: string, kind: RouteKind): Route {
    this.fresh();
    const job = this.resolve(goal);
    const key = `${goal}|${kind}|${job ?? ''}`;
    let r = this.cache.get(key);
    if (!r) { r = this.annotate(planRoute(this.c, goal, kind, job)); this.cache.set(key, r); }
    return r;
  }
  routes(goal: string): Route[] { return ROUTE_KINDS.map((k) => this.route(goal, k)); }
  current(): Route | null { return this.st.goal ? this.route(this.st.goal, this.st.strat) : null; }

  /** 工程ごとに「まだ始められない理由」を付ける */
  private annotate(r: Route): Route {
    const c = this.c;
    const th = TH[r.kind];
    r.steps.forEach((s, i) => {
      if (s.active) return;
      if (s.kind === 'course') {
        const cd = COURSE_MAP[s.ref];
        for (const [p, n] of Object.entries(cd.pre) as [SkillId, number][]) {
          const need = Math.ceil(n * th);
          if (c.level(p) >= need) continue;
          const feed = r.steps.slice(0, i).reverse().find((t) => (t.kind === 'course' && (COURSE_MAP[t.ref].gains[p] ?? 0) > 0) || (t.kind === 'school' && PROGRAM_MAP[t.ref]?.gains.some(([k]) => k === p)));
          if (feed) { s.wait = `前提：${SKILL_MAP[p].name}Lv${need}（現在${c.level(p)}）。先に「${feed.name}」を修了`; break; }
        }
      } else if (s.kind === 'cert') {
        const el = c.certElig(CERT_MAP[s.ref as CertId]);
        if (el.length) s.wait = `受験資格：${el.join('・')}`;
      } else if (s.kind === 'job') {
        const ck = c.check(JOB_MAP[s.ref]);
        if (!ck.ok) s.wait = ck.blocks[0];
      }
    });
    return r;
  }

  // ===== 達成率・残り =====
  progress(r: Route | null = this.current()): { pct: number; leftCost: number; leftDays: number; done: number } {
    const R = this.st;
    if (!r) return { pct: 0, leftCost: 0, leftDays: 0, done: 0 };
    const hist = R.hist.filter((h) => h.goal === R.goal && h.d >= R.set);
    const doneW = hist.reduce((a, h) => a + h.w, 0);
    let part = 0, rem = 0;
    for (const s of r.steps) {
      const w = Math.max(1, s.days);
      rem += w;
      if (s.prog && s.prog > 0 && s.prog < 1) part += (s.prog / (1 - s.prog)) * w;
    }
    const pct = doneW + part + rem > 0 ? (doneW + part) / (doneW + part + rem) : 1;
    return { pct: clamp(pct, 0, 1), leftCost: r.cost, leftDays: r.days, done: hist.length };
  }

  // ===== 操作 =====
  /** 目標とルートを決めて始める。前の目標で修了した講座・資格の記録は残る */
  start(goal: string, kind: RouteKind, opt: { auto?: boolean; template?: boolean } = {}): Result {
    const g = goalDef(goal);
    if (!g) return ng('目標が見つかりません');
    const R = this.st;
    const job = g.pick ? (this.st.goal === goal && this.st.target ? this.st.target : this.resolve(goal)) : g.job ?? null;
    if (g.pick && !job) return ng('いまの状況で条件に合う職業が見つかりません');
    if (job && this.c.st.job?.job === job) return ng(`すでに「${JOB_MAP[job].name}」として働いています`);
    const prev = R.goal;
    R.goal = goal; R.target = g.pick ? job : null; R.strat = kind; R.set = this.day; R.paused = false; R.hold = null; R.ask = null; R.prop = null;
    if (opt.auto !== undefined) R.auto = opt.auto;
    R.pay0 = annualNow(this.c);
    this.cache.clear(); this.cacheSig = '';
    const r = this.route(goal, kind);
    if (opt.template && r.template) { this.c.applyTemplate(r.template); this.cache.clear(); this.cacheSig = ''; }
    if (opt.template && !this.c.st.sched.auto) this.c.setSchedule({ auto: true });
    const r2 = this.route(goal, kind);
    R.steps = r2.steps; R.planDay = this.day; R.base = { days: r2.days, cost: r2.cost };
    R.snap = this.snapNow(r2);
    const name = this.goalName(goal);
    this.log(prev && prev !== goal ? `目標を「${this.goalName(prev)}」から「${name}」（${ROUTE_INFO[kind].name}）に変更。修了した講座・資格はそのまま活かします` : prev === goal ? `ルートを「${ROUTE_INFO[kind].name}」に変更` : `目標「${name}」を${ROUTE_INFO[kind].name}で開始`, 'gold');
    if (R.auto) this.autoRun(r2);
    this.c.h.changed();
    return ok();
  }
  setStrat(kind: RouteKind): Result { if (!this.st.goal) return ng('目標がありません'); return this.start(this.st.goal, kind); }
  setAuto(on: boolean): Result {
    const R = this.st;
    if (!R.goal) return ng('目標がありません');
    R.auto = on; R.hold = null;
    if (on) { R.paused = false; const r = this.current(); if (r) this.autoRun(r); }
    this.log(on ? '自動受講をオン' : '手動受講に切り替え', 'neu');
    this.c.h.changed();
    return ok();
  }
  pause(): Result { const R = this.st; if (!R.goal) return ng('目標がありません'); R.paused = true; this.log('自動受講を一時停止', 'neu'); this.c.h.changed(); return ok(); }
  resume(): Result { const R = this.st; if (!R.goal) return ng('目標がありません'); R.paused = false; R.hold = null; const r = this.current(); if (r && R.auto) this.autoRun(r); this.log('自動受講を再開', 'neu'); this.c.h.changed(); return ok(); }
  /** 目標をやめる（受講中の講座はそのまま続く。記録は残る） */
  stop(): Result {
    const R = this.st;
    if (!R.goal) return ng('目標がありません');
    this.log(`目標「${this.goalName(R.goal)}」を中止（受講中の講座はそのまま続きます）`, 'neu');
    R.goal = null; R.target = null; R.ask = null; R.prop = null; R.hold = null; R.steps = []; R.paused = false;
    this.c.h.changed();
    return ok();
  }
  /** 工程の講座を今すぐ受講する（手動。受講料は enroll が1回だけ払う） */
  enrollStep(courseId: string): Result {
    const r = this.c.enroll(courseId);
    if (r.ok) this.cache.clear();
    return r;
  }

  // ===== 確認が必要な工程 =====
  /** 確認画面で「はい」を押したとき */
  confirmAsk(): Result<{ go?: string }> {
    const R = this.st, a = R.ask;
    if (!a) return ng('確認が必要な工程はありません');
    const c = this.c;
    let res: Result<any>;
    if (a.kind === 'cert') res = c.registerExam(a.ref as CertId);
    else if (a.kind === 'school') { const s = R.steps.find((x) => x.kind === 'school' && x.ref === a.ref); res = c.applySchool(a.ref, s?.mode ?? PROGRAM_MAP[a.ref].modes[0]); }
    else if (a.kind === 'enroll') res = c.enrollSchool(a.ref);
    else if (a.kind === 'job') return ok({ go: `/career/jobs/${a.ref}` });
    else return ok({ go: a.ref === 'solo' ? '/solo' : a.ref === 'ipo' ? '/firm' : '/firm/new' });
    if (!res.ok) return res;
    this.log(a.kind === 'cert' ? `資格「${CERT_MAP[a.ref as CertId].name}」に受験を申し込みました` : a.kind === 'school' ? `「${SCHOOL_MAP[PROGRAM_MAP[a.ref].school].name}」に出願しました` : `「${SCHOOL_MAP[PROGRAM_MAP[a.ref].school].name}」に入学しました`, 'pos');
    R.ask = null;
    this.cache.clear();
    this.c.h.changed();
    return ok({});
  }
  /** 確認をあとにする（20日後にもう一度たずねる） */
  laterAsk(): Result {
    const R = this.st;
    if (!R.ask) return ng('確認が必要な工程はありません');
    R.cool[`ask:${R.ask.kind}:${R.ask.ref}`] = this.day;
    R.ask = null;
    this.c.h.changed();
    return ok();
  }
  askText(a: RoadAsk | null = this.st.ask): { title: string; body: string; yes: string } | null {
    if (!a) return null;
    const c = this.c;
    if (a.kind === 'cert') {
      const cd = CERT_MAP[a.ref as CertId], rd = c.readiness(cd), d = c.nextExamDay(cd);
      return { title: `資格「${cd.name}」の受験を申し込みますか`, body: `受験料 ${yen(c.examFee(cd))}・試験日は${Math.max(0, d - this.day)}日後。いまの予想得点は${Math.round(rd.expect)}点（合格${cd.pass}点）${rd.expect < cd.pass ? '。まだ届いていないので、対策講座を先に終えるのも手です' : ''}。`, yes: '申し込む' };
    }
    if (a.kind === 'school' || a.kind === 'enroll') {
      const p = PROGRAM_MAP[a.ref], s = this.st.steps.find((x) => x.kind === 'school' && x.ref === a.ref), mode = s?.mode ?? p.modes[0];
      const fee = c.programFee(p, mode);
      return a.kind === 'school'
        ? { title: `「${SCHOOL_MAP[p.school].name}」に出願しますか`, body: `「${p.name}」（${mode === 'full' ? '全日制' : mode === 'evening' ? '夜間・週末' : '通信制'}）。検定料 ${yen(c.examFeeFor(p))}。合格後、入学金 ${yen(p.entry)}と学費 年${yen(fee)}（${p.years}年）がかかります${mode === 'full' && c.st.job ? '。全日制はフルタイムの仕事と両立できません' : ''}。`, yes: '出願する' }
        : { title: `「${SCHOOL_MAP[p.school].name}」に入学しますか`, body: `入学金と1年目の学費 ${yen(p.entry + fee)}を支払います（2年目以降は毎年 ${yen(fee)}）。`, yes: '入学する' };
    }
    if (a.kind === 'job') {
      const j = JOB_MAP[a.ref], n = c.st.listings.filter((l) => l.job === a.ref).length;
      return { title: `「${j.name}」に応募できる条件がそろいました`, body: `${n ? `いま求人が${n}件あります。` : 'いまは求人がありません。求人は毎日入れ替わります。'}転職は今の仕事を辞めることになるので、求人の条件を見てご自身で応募してください。`, yes: '求人を見る' };
    }
    const name = a.ref === 'solo' ? '個人事業' : a.ref === 'ipo' ? '上場' : '会社の設立';
    return { title: `${name}の準備ができました`, body: a.ref === 'solo' ? '元手の少ない商売から始められます。' : a.ref === 'ipo' ? '会社の画面で上場の準備を進められます。' : '業種・資本金・資金調達を決めて会社を作ります。資金は自分の現金から出します。', yes: a.ref === 'solo' ? '個人事業の画面へ' : '会社の画面へ' };
  }
  /** 転職の工程：応募できる求人（採用見込みの高い順） */
  listingsFor(jobId: string) {
    const c = this.c;
    return c.st.listings.filter((l) => l.job === jobId && c.check(JOB_MAP[jobId], l).ok).map((l) => ({ l, p: c.chance(l) })).sort((a, b) => b.p - a.p);
  }

  // ===== 変更案 =====
  acceptProp(): Result {
    const R = this.st, p = R.prop;
    if (!p) return ng('変更案はありません');
    R.prop = null;
    return p.kind === 'strat' ? this.setStrat(p.to as RouteKind) : this.start(p.to, R.strat);
  }
  dismissProp(): Result {
    const R = this.st, p = R.prop;
    if (!p) return ng('変更案はありません');
    R.cool[`${p.kind}:${p.to}`] = this.day;
    R.prop = null;
    this.c.h.changed();
    return ok();
  }

  // ===== 日次処理 =====
  daily(d: number) {
    const R = this.st;
    if (!R.goal) return;
    if (this.checkAchieved(d)) return;
    const r = this.current();
    if (!r) return;
    const jobLost = this.detectChanges(r, d);
    R.steps = r.steps; R.planDay = d;
    if (R.auto && !R.paused) this.autoRun(r);
    this.updateAsk(this.current() ?? r, d);
    if (d % 20 === 0 || jobLost) this.propose(r, d);
  }

  /** 前提を満たした講座を空いている受講枠で始める */
  autoRun(r: Route) {
    const c = this.c, st = c.st, R = this.st;
    let slots = MAX_COURSES - st.courses.length;
    // 受講枠が埋まっているあいだは始める講座がないので、止まっている理由（資金不足など）も消す
    if (slots <= 0) { if (R.hold) R.hold = null; return; }
    const reserve = this.reserve();
    let hold: string | null = null, started = 0;
    for (const s of r.steps) {
      if (s.kind !== 'course' || s.active || s.wait) continue;
      if (st.courses.some((e) => e.id === s.ref)) continue;
      const cd = COURSE_MAP[s.ref];
      const fee = c.courseFee(cd);
      if (fee > 0 && c.h.s.cash - fee < reserve) { hold = `「${cd.name}」の受講料 ${yen(fee)} が足りません（生活費として ${yen(reserve)} を手元に残します）`; break; }
      const res = c.enroll(s.ref, { auto: true, road: true });
      if (!res.ok) { hold = `「${cd.name}」を始められません：${res.error}`; break; }
      started++;
      this.c.h.notify(`ロードマップ：「${cd.name}」の受講を始めました${fee ? `（受講料 ${yen(fee)}）` : '（無料）'}`, 'neu');
      if (--slots <= 0) break;
    }
    if (started) this.cache.clear();
    if (hold) {
      if (R.hold !== hold) { R.hold = hold; this.c.h.notify(`自動受講を一時停止：${hold}`, 'neg'); this.log(`自動受講を一時停止（資金不足など）：${hold}`, 'neg'); }
    } else if (R.hold) { R.hold = null; this.c.h.notify('自動受講を再開しました', 'pos'); this.log('条件が整ったので自動受講を再開', 'pos'); }
  }
  /** 自動受講で手元に残す現金（生活費1か月分。上限30万円） */
  reserve(): number { return this.c.st.livingOn === false ? 0 : Math.min(300_000, this.c.livingCost()); }

  /** 次の確認が必要な工程（資格試験・出願・入学・転職・起業） */
  private updateAsk(r: Route, d: number) {
    const R = this.st, c = this.c;
    let next: RoadAsk | null = null;
    let pendingBefore = false;
    for (const s of r.steps) {
      if (s.kind === 'exp' || s.kind === 'mgmt') continue;
      if (s.active) { if (s.kind !== 'course') pendingBefore = true; continue; }
      if (s.kind === 'course') { pendingBefore = true; continue; }
      if (s.kind === 'cert') {
        const cd = CERT_MAP[s.ref as CertId];
        if (c.st.exams.some((x) => x.id === s.ref) || c.certElig(cd).length) break;
        if (pendingBefore && c.readiness(cd).expect < cd.pass + 3) break;
        next = { kind: 'cert', ref: s.ref, d };
      } else if (s.kind === 'school') {
        if (pendingBefore || c.st.school) break;
        const app = c.st.schoolApps.find((a) => a.prog === s.ref && (!a.result || (a.result === 'pass' && (a.until ?? 0) >= this.day)));
        if (app && !app.result) break;
        next = { kind: app?.result === 'pass' ? 'enroll' : 'school', ref: s.ref, d };
      } else if (s.kind === 'job') {
        if (pendingBefore || !c.check(JOB_MAP[s.ref]).ok) break;
        next = { kind: 'job', ref: s.ref, d };
      } else if (s.kind === 'biz') {
        if (pendingBefore) break;
        next = { kind: 'biz', ref: s.ref, d };
      }
      break;
    }
    if (next && R.cool[`ask:${next.kind}:${next.ref}`] !== undefined && d - R.cool[`ask:${next.kind}:${next.ref}`] < 20) next = null;
    const same = !!next && !!R.ask && R.ask.kind === next.kind && R.ask.ref === next.ref;
    if (same) return;
    R.ask = next;
    if (next) { const t = this.askText(next); if (t) this.c.h.notify(`ロードマップ：${t.title}`, 'gold'); }
  }

  private snapNow(r: Route) {
    const c = this.c;
    const j = r.job ? JOB_MAP[r.job] : null;
    return { job: c.st.job?.job ?? null, certs: c.st.certs.map((h) => h.id).sort().join(','), degs: c.st.degrees.length, cash: c.h.s.cash, phase: this.phase(), dem: j ? Math.round(c.jobDemand(j) * 100) / 100 : 1 };
  }
  private phase(): string {
    const wx = wxOf(this.c.h.s);
    if (wx?.ready) return wx.country(HOME).phase;
    return String(Math.round((this.c.h.s.economy?.sentiment ?? 0) * 2));
  }
  /** 再計算の理由を記録する。仕事を失ったら true */
  private detectChanges(r: Route, d: number): boolean {
    const R = this.st, prev = R.snap, now = this.snapNow(r);
    R.snap = now;
    if (!prev) return false;
    const reasons: string[] = [];
    let lost = false;
    if (prev.job && !now.job) { reasons.push('仕事を失った'); lost = true; }
    else if (prev.job !== now.job && now.job) reasons.push(`「${JOB_MAP[now.job].name}」に就いた`);
    if (now.certs !== prev.certs) { const add = now.certs.split(',').filter((x) => x && !prev.certs.split(',').includes(x)); if (add.length) reasons.push(`資格「${add.map((x) => CERT_MAP[x as CertId]?.name ?? x).join('・')}」を取得した`); }
    if (now.degs > prev.degs) reasons.push('学位を取得した');
    if (now.cash < prev.cash * 0.6 && now.cash < r.cost * 1.2) reasons.push('資産が大きく減った');
    const bad = ['recession', 'depression', 'crisis'];
    if (prev.phase !== now.phase && bad.includes(now.phase) && !bad.includes(prev.phase)) reasons.push('景気が悪化した（求人が減り、就職までの期間が延びる）');
    if (r.job && Math.abs(now.dem - prev.dem) >= 0.15) reasons.push(`「${JOB_MAP[r.job].name}」の人材需要が${now.dem > prev.dem ? '増えた' : '減った'}（想定年収・採用見込みに反映）`);
    const before = R.steps.filter((s) => !s.active).map((s) => s.key).join(','), after = r.steps.filter((s) => !s.active).map((s) => s.key).join(',');
    if (!reasons.length && before !== after) {
      const gone = R.steps.filter((s) => !s.active && !r.steps.some((t) => t.key === s.key)).map((s) => s.name);
      const added = r.steps.filter((s) => !s.active && !R.steps.some((t) => t.key === s.key)).map((s) => s.name);
      if (added.length) reasons.push(`工程を見直した（追加：${added.slice(0, 2).join('・')}${added.length > 2 ? ' ほか' : ''}）`);
      else if (gone.length && gone.some((n) => !n.startsWith('講座'))) void 0;
    }
    if (reasons.length) {
      this.log(`ロードマップを再計算：${reasons.join('／')}。残り ${man(r.cost)}・約${dur(r.days)}`, lost ? 'neg' : 'neu');
      if (lost) this.c.h.notify('仕事を失ったため、キャリアロードマップを再計算しました', 'neg');
    }
    return lost;
  }

  /** 変更案（自動では変えない） */
  private propose(r: Route, d: number) {
    const R = this.st, c = this.c;
    if (R.prop) return;
    const cool = (k: string) => R.cool[k] !== undefined && d - R.cool[k] < 120;
    const cash = c.h.s.cash;
    if (R.strat !== 'save' && r.cost > cash * 0.9 && !cool('strat:save')) {
      const sv = this.route(R.goal!, 'save');
      if (sv.cost < r.cost * 0.8) {
        R.prop = { kind: 'strat', to: 'save', why: `残りの費用 ${man(r.cost)} に対して、現金は ${man(cash)} です。節約ルートなら ${man(sv.cost)}（約${dur(sv.days)}）で進められます。`, d };
        this.c.h.notify('キャリアアドバイザー：今の資金では節約ルートがおすすめです', 'neu');
        return;
      }
    }
    if (!r.job) return;
    const cur = JOB_MAP[r.job], dem = c.jobDemand(cur);
    let best: { id: string; dem: number; sc: number } | null = null;
    for (const g of ROAD_GOALS) {
      if (!g.job || g.id === R.goal || cool(`goal:${g.id}`)) continue;
      const j = JOB_MAP[g.job];
      if (!c.emerged(j) || j.field !== cur.field && g.cat !== goalDef(R.goal!)?.cat) continue;
      const dj = c.jobDemand(j);
      if (dj < Math.max(1.25, dem + 0.35)) continue;
      const sc = dj * annualOf(c, j);
      if (!best || sc > best.sc) best = { id: g.id, dem: dj, sc };
    }
    if (!best) return;
    const alt = this.route(best.id, R.strat);
    if (alt.days > r.days * 1.5 + YEAR) return;
    R.prop = { kind: 'goal', to: best.id, why: `「${GOAL_MAP[best.id].name}」の人材需要が高まっています（求人の出やすさ ${best.dem.toFixed(2)}倍）。いまの目標「${cur.name}」は ${dem.toFixed(2)}倍。変えると約${dur(alt.days)}・${man(alt.cost)}。修了した講座と資格はそのまま活かせます。`, d };
    this.c.h.notify(`キャリアアドバイザー：「${GOAL_MAP[best.id].name}」の需要が高まっています`, 'neu');
  }

  /** 達成の判定。達成したら記録して目標を外す（次のキャリアは画面で選ぶ） */
  private checkAchieved(d: number): boolean {
    const R = this.st, c = this.c, g = goalDef(R.goal!);
    if (!g) { R.goal = null; return true; }
    let done = false;
    const target = g.job ?? R.target;
    if (target && c.st.job?.job === target) done = true;
    if (g.pick === 'income' && annualNow(c) >= 10_000_000) done = true;
    if (g.pick === 'stable' && c.st.job && JOB_MAP[c.st.job.job].stability >= 5 && !c.st.job.intern) done = true;
    if (g.pick === 'quick' && R.pay0 > 0 && annualNow(c) >= R.pay0 * 1.15) done = true;
    if (g.skillOnly && g.skills) done = (Object.entries(g.skills) as [SkillId, number][]).every(([k, n]) => c.level(k) >= n);
    if (g.biz) { const b = c.h.biz?.(); if (b) done = g.biz === 'solo' ? b.solo : g.biz === 'firm' ? b.firm : b.listed; }
    if (!done) return false;
    const name = this.goalName(R.goal!);
    R.achieved.unshift({ goal: R.goal!, name, d });
    if (R.achieved.length > 30) R.achieved.length = 30;
    this.log(`目標「${name}」を達成！`, 'gold');
    this.c.h.notify(`キャリアロードマップの目標「${name}」を達成しました。次のキャリアを選べます`, 'gold');
    this.c.h.sound('goal');
    R.goal = null; R.target = null; R.ask = null; R.prop = null; R.hold = null; R.steps = [];
    return true;
  }

  /** 修了・取得・入社のとき（CareerSim から呼ばれる）。計画にあった工程なら達成の記録に入れる */
  onDone(kind: RoadStep['kind'], ref: string, name: string) {
    const R = this.st;
    if (!R.goal) return;
    const s = R.steps.find((x) => x.kind === kind && x.ref === ref);
    if (!s) return;
    R.hist.unshift({ d: this.day, goal: R.goal, kind, ref, name, w: Math.max(1, s.days / (s.rep ?? 1)) });
    if (R.hist.length > 300) R.hist.length = 300;
    if (kind !== 'course') this.log(`工程「${name}」を完了`, 'pos');
  }

  // ===== 次のキャリア =====
  nextGoals(): { id: string; name: string; why: string }[] {
    const R = this.st, c = this.c;
    const last = R.achieved[0];
    const out: { id: string; name: string; why: string }[] = [];
    const add = (id: string, why: string) => { const g = goalDef(id); if (g && !out.some((x) => x.id === id) && id !== R.goal) out.push({ id, name: g.name, why }); };
    const g = last ? goalDef(last.goal) : null;
    if (g?.biz) for (const id of NEXT_BIZ[g.biz]) add(id, '事業を次の段階へ');
    const job = c.st.job?.job;
    if (job) for (const id of NEXT_CAREER[job] ?? []) { const goal = ROAD_GOALS.find((x) => x.job === id); add(goal?.id ?? `job:${id}`, `「${JOB_MAP[job].name}」の次のキャリア`); }
    if (job && JOB_MAP[job].field !== 'exec') add('exec', '一般社員 → 管理職 → 役員 → 経営者');
    if (!g?.biz) add('startup', 'スキルを活かして自分の会社を作る');
    return out.slice(0, 6);
  }

  // ===== アドバイザー =====
  tips(): RoadTip[] {
    const R = this.st, c = this.c, out: RoadTip[] = [];
    const r = this.current();
    const cash = c.h.s.cash;
    if (R.hold) out.push({ id: 'hold', tone: 'neg', title: '自動受講が止まっています', body: R.hold, action: { kind: 'go', ref: '/history', label: '収支を見る' } });
    if (!c.st.sched.auto) out.push({ id: 'auto', tone: 'neg', title: '自動学習がオフです', body: '学習時間が0のため、受講しても講座が進みません。「時間・生活」で自動学習をオンにしてください。', action: { kind: 'go', ref: '/career/life', label: '時間・生活へ' } });
    if (r && R.strat !== 'save' && r.cost > cash * 0.9) {
      const sv = this.route(R.goal!, 'save');
      if (sv.cost < r.cost * 0.85) out.push({ id: 'save', tone: 'neu', title: '今の資金状況では節約ルートがおすすめです', body: `残りの費用 ${man(r.cost)}・現金 ${man(cash)}。節約ルートなら ${man(sv.cost)}（約${dur(sv.days)}）。`, action: { kind: 'strat', ref: 'save', label: '節約ルートにする' } });
    }
    // この講座で応募できる職業が増える
    if (r) {
      const s = r.steps.find((x) => x.kind === 'course' && !x.active && !x.wait && !c.st.courses.some((e) => e.id === x.ref));
      if (s) {
        const cd = COURSE_MAP[s.ref];
        const p0 = profOf(c), p1 = profWith(c, s.ref, s.rep ?? 1);
        const now = annualNow(c);
        const nj = JOB_DEFS.filter((j) => c.emerged(j) && !vcheck(c, j, p0).ok && vcheck(c, j, p1).ok && annualOf(c, j) > Math.max(now, 1) * 1.05).sort((a, b) => b.pay - a.pay)[0];
        if (nj) out.push({ id: 'unlock', tone: 'pos', title: `「${cd.name}」を修了すると、より年収の高い職業に応募できます`, body: `「${nj.name}」（想定年収 ${man(annualOf(c, nj))}${now ? `・今は ${man(now)}` : ''}）の応募条件がそろいます。`, action: { kind: 'enroll', ref: cd.id, label: `受講する（${c.courseFee(cd) ? yen(c.courseFee(cd)) : '無料'}）` } });
      }
    }
    // 需要が伸びている産業
    let hot: { g: typeof ROAD_GOALS[number]; d: number } | null = null;
    for (const g of ROAD_GOALS) { if (!g.job || g.id === R.goal) continue; const j = JOB_MAP[g.job]; if (!c.emerged(j)) continue; const dd = c.jobDemand(j); if (dd >= 1.3 && (!hot || dd > hot.d)) hot = { g, d: dd }; }
    if (hot) out.push({ id: 'hot', tone: 'gold', title: `${hot.g.name}の人材需要が増加しています`, body: `求人の出やすさが平常の${hot.d.toFixed(2)}倍。世界経済の産業の動きを反映しています（先のことは変わり得ます）。`, action: { kind: 'goal', ref: hot.g.id, label: 'このコースを見る' } });
    // 今のスキルで短く届く別のコース
    if (r) {
      let quick: { id: string; days: number } | null = null;
      for (const g of ROAD_GOALS) {
        if (!g.job || g.id === R.goal || c.st.job?.job === g.job) continue;
        const q = this.route(g.id, 'balance');
        if (q.feasible && q.days < Math.min(r.days * 0.5, 120) && q.income > annualNow(c) && (!quick || q.days < quick.days)) quick = { id: g.id, days: q.days };
      }
      if (quick) out.push({ id: 'quick', tone: 'pos', title: '現在のスキルを活用すれば、別のコースを短期間で修了できます', body: `「${GOAL_MAP[quick.id].name}」なら約${dur(quick.days)}で届く見込みです（いまの目標は約${dur(r.days)}）。`, action: { kind: 'goal', ref: quick.id, label: 'ルートを比べる' } });
    }
    // 起業には経営・財務
    const g = R.goal ? goalDef(R.goal) : null;
    if (g && (g.biz || g.id === 'p_biz' || g.cat === 'biz') && (c.level('corpfin') < 30 || c.level('mgmt') < 30)) {
      const id = c.level('accounting') < 20 ? 'c_accounting_0' : c.level('corpfin') < 20 ? 'c_corpfin_0' : 'c_mgmt_0';
      const cd = COURSE_MAP[id];
      if (cd && !c.st.courses.some((e) => e.id === id)) out.push({ id: 'biz', tone: 'neu', title: '起業を目指すなら、経営や財務の講座もおすすめです', body: `会社の資金繰り・損益の判断に直結します。まずは「${cd.name}」から。`, action: { kind: 'enroll', ref: id, label: `受講する（${c.courseFee(cd) ? yen(c.courseFee(cd)) : '無料'}）` } });
    }
    if (!R.goal && !out.length) out.push({ id: 'start', tone: 'neu', title: '目標を決めると、受講の順番を逆算します', body: 'なりたい職業か目的を選ぶと、必要な講座・資格・実務経験を並べ、6種類のルートを比べられます。' });
    return out.slice(0, 5);
  }

  goalName(id: string): string {
    const g = goalDef(id);
    if (!g) return id;
    const t = id === this.st.goal ? this.st.target : null;
    return g.pick && t ? `${g.name}（${JOB_MAP[t].name}）` : g.name;
  }
  log(t: string, tone: 'pos' | 'neg' | 'neu' | 'gold') {
    const R = this.st;
    R.log.unshift({ d: this.day, t, tone });
    if (R.log.length > 60) R.log.length = 60;
  }
}
export { ROUTE_INFO };
