// 人生モード（v33・セーブ v39 ／ v34 から0歳開始・セーブ v40）：0歳（v33 の枠は20歳）から80歳まで。年齢・子ども時代と18歳の独立・月末の家計・自由時間・目標・人間関係・連続イベント・80歳の振り返り
// ・経済の計算（株価・世界経済・仕事・会社など）は既存の処理をそのまま使う。ここは人生専用の処理だけ
// ・無限モード（s.mode が 'lifetime' 以外）では何もしない：乱数を作らない・使わない、出来事・履歴を増やさない
// ・乱数は独自（s.lt.rs）。日次処理は stepDay で1日1回（st.last で二重処理を防ぐ）、生活費は月に1回（st.months で数える）
// ・現金の出入りは Game.payCash／earnCash（取引履歴に同額を記録）。未払いは負債として純資産から1回だけ引く
import type { Game } from '../game';
import type { Extension, ExtHost } from '../ext';
import type { CalEvent } from '../calendar';
import type { LedgerCat } from '../ledger';
import type { Decision, Outcome } from '../decide';
import { SeededRng } from '../rng';
import { netInc } from '../firm/model';
import { SKILL_IDS } from '../career/skills';
import {
  BUDGET_SPLIT, GOAL_MAP, HOBBIES, HOBBY_MAP, HOBBY_STAGE_H, HOUR_COST, KID_COST, KID_YEARS, KIND_NAME, LOCAL_STAGE_H, PARTNER_SHARE,
  POLICY_MAP, TEMP_DAYS, TEMP_HOURS, TEMP_WAGE, decadeOf, personName,
} from './data';
import { drawBirth, type Birth } from './birth_stats';
import { KID_EVENTS, kidChoose, kidNext, kidOptions, kidSkills, newKid, type KidEvent, type KidHost } from './kid';
import { GRANT, HIGHER_SUPPORT, HOME_FOOD_SHARE, INTEREST_SKILL, INTEREST_SKILL_CAP, LEAVE_GIFT, LOAN_MONTHLY } from './kid_tune';
import { PROGRAM_MAP, SCHOOL_MAP } from '../career/schools';
import { xpAt, type SkillId } from '../career/skills';
import {
  KID_DAYS, LIFE_DAYS, LIFE_DAYS_MONTH, LIFE_DAYS_YEAR, LIFE_END_AGE, LIFE_START_AGE,
  type Alloc, type Ask, type AskChoice, type Chain, type ChainKind, type GoalId, type LifeResult, type LogEntry, type LtState, type Person, type PersonKind, type PolicyId,
} from './types';
import { buildResult } from './result';

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const man = (v: number) => `${Math.round(v / 1e4).toLocaleString('ja-JP')}万円`;
const yenS = (v: number) => (Math.abs(v) >= 1e8 ? `${(v / 1e8).toFixed(2)}億円` : Math.abs(v) >= 1e4 ? man(v) : `${Math.round(v).toLocaleString('ja-JP')}円`);
/** 給与以外の継続的な収入（目標「自分の時間を取り戻す」）。借入・売却代金・当選金は含めない */
const PASSIVE: LedgerCat[] = ['dividend', 'rent', 'interest', 'solo', 'rivalInc', 'estateOp'];
const SALARY: LedgerCat[] = ['salary', 'bonus'];

export interface Res { ok: boolean; error?: string; text?: string }
const ok = (text?: string): Res => ({ ok: true, text });
const ng = (error: string): Res => ({ ok: false, error });

export interface Bill { house: number; share: number; food: number; daily: number; leisure: number; over: number; kids: number; total: number; base: number }
export interface LeisureSplit { h: number; credit: number; load: number; temp: number; commit: number; social: number; hobby: number; local: number }

/** 0歳の誕生から始める人生（v34）。出生家庭は日本の統計を参考に専用の乱数で1回だけ抽選し、以後変えない。
 *  本編（世界経済）は18歳から：子ども時代の4,320日は Game.day を進めず、day0＝本編の開始日−4,320 として年齢を数える */
export function newBirthLifetime(seed: number, day: number): LtState {
  const birth: Birth = drawBirth(seed, day);
  const st = newLifetime(seed, day, 0, 'free', true);
  st.a0 = 0;
  st.day0 = day - KID_DAYS;
  st.birth = birth;
  st.kid = newKid(birth.band);
  st.home = true;
  st.goal = { id: 'free', since: day };
  st.goals = [{ id: 'free', since: day }];
  // 家族（世帯の構成に合わせた最小限の人物。統計が示さない部分は創作を控える）
  const r = new SeededRng(st.rs);
  const rn = () => r.next();
  const fam = (t: string, bond: number) => st.people.push({ id: st.nid++, name: personName(rn), kind: 'family', bond, met: st.day0, face: Math.floor(rn() * 1e9), mem: [{ d: st.day0, t }] });
  if (birth.hh === 'couple') { fam('親（生まれた日から一緒に暮らす）', 70); fam('親（生まれた日から一緒に暮らす）', 70); }
  else if (birth.hh === 'single') fam('親（生まれた日から一緒に暮らす）', 75);
  else if (birth.hh === 'three') { fam('親（生まれた日から一緒に暮らす）', 70); fam('祖父母（一緒に暮らす）', 65); }
  else fam('保護者（生まれた日から一緒に暮らす）', 70);
  if (birth.order !== 'first') fam(birth.order === 'second' ? '上のきょうだい' : '上のきょうだいたち', 55);
  st.rs = r.s;
  st.nw0 = 0; st.peak = 0;
  return st;
}

/** 人生モードの初期状態（v33：20歳から。新しい人生は newBirthLifetime） */
export function newLifetime(seed: number, day: number, nw: number, goal: GoalId, bare = false): LtState {
  const r = new SeededRng((seed ^ 0x1f3d5b79) >>> 0);
  const rn = () => r.next();
  const st: LtState = {
    v: 1, day0: day, rs: r.s, last: day, months: 0, arrears: 0,
    alloc: { policy: 'social', ...POLICY_MAP.social.alloc },
    hours: { social: 0, hobby: 0, local: 0, temp: 0 },
    mon: { n: 0, fat: 0, str: 0, work: 0, social: 0, hobby: 0, local: 0, passive: 0, salary: 0 },
    salHist: [], health: 80,
    goal: { id: goal, since: day }, goals: [{ id: goal, since: day }], streak: 0,
    snap: { best: 0, bestId: '', exp: 0, certs: 0 },
    people: [], nid: 1, chains: [], commits: [], ask: [], log: [], yr: [],
    hobby: { h: 0, stage: 0 }, local: { h: 0, stage: 0 }, kids: [], stake: 0, marks: {},
    nw0: nw, peak: nw,
  };
  if (bare) { st.rs = r.s; return st; }
  // はじめから知っている2人：家族と、学生時代からの友人
  st.people.push({ id: st.nid++, name: personName(rn), kind: 'family', bond: 60, met: day, face: Math.floor(rn() * 1e9), mem: [{ d: day, t: '20歳の誕生日を祝ってくれた' }] });
  st.people.push({ id: st.nid++, name: personName(rn), kind: 'friend', bond: 45, met: day, face: Math.floor(rn() * 1e9), mem: [{ d: day, t: '学生時代からの友人' }] });
  st.rs = r.s;
  st.log.push({ d: day, t: '20歳の誕生日。人生の目標を決めて歩き始めた', k: 'age', tone: 'gold' });
  return st;
}

export class LifetimeSim implements Extension {
  private r: SeededRng | null = null;
  constructor(private g: Game, private h: ExtHost) {}

  get st(): LtState | undefined { return this.g.s.lt; }
  /** 人生モードで遊んでいる（終了後も true） */
  get on(): boolean { return this.g.s.mode === 'lifetime' && !!this.g.s.lt; }
  /** 80歳で完結した（時間・資産・年齢を変えない読み取り専用） */
  frozen(): boolean { return this.on && !!this.g.s.lt!.done; }
  rnd(): number {
    const st = this.st!;
    if (!this.r) this.r = new SeededRng(st.rs);
    return this.r.next();
  }
  /** 開始年齢（v33 の人生は20、v34 からは0） */
  a0(): number { return this.st?.a0 ?? LIFE_START_AGE; }
  /** 人生全体の日数（0歳から：19,200日、20歳から：14,400日） */
  span(): number { return (LIFE_END_AGE - this.a0()) * LIFE_DAYS_YEAR; }
  /** 子ども時代（18歳の独立の前。本編の時間は進まない） */
  isChild(): boolean { return this.on && !!this.st!.kid && this.st!.kid.done === undefined; }
  /** 開始年齢の日からの完了した日数（子ども時代は子ども時代の日数） */
  /** いまの人生の日（子ども時代は開始日＋子ども時代の日数。本編の時間は進めない） */
  now(): number { const st = this.st; if (st?.kid && st.kid.done === undefined) return st.day0 + st.kid.d; return this.g.day; }
  elapsed(day = this.now()): number { const st = this.st; if (!st) return 0; return Math.max(0, Math.min(this.span(), day - st.day0)); }
  age(day = this.now()): number { return this.a0() + Math.floor(this.elapsed(day) / LIFE_DAYS_YEAR); }
  /** 年齢（小数。表示・進み具合用） */
  ageExact(day = this.now()): number { return this.a0() + this.elapsed(day) / LIFE_DAYS_YEAR; }
  daysLeft(day = this.now()): number { return Math.max(0, this.span() - this.elapsed(day)); }
  nextBirthday(day = this.now()): number { const st = this.st!; return st.day0 + (Math.floor(this.elapsed(day) / LIFE_DAYS_YEAR) + 1) * LIFE_DAYS_YEAR; }
  /** 次の生活費の支払日（その日の処理の中で精算する） */
  nextBill(day = this.g.day): number { const st = this.st!; return st.day0 + (Math.floor((day - st.day0) / LIFE_DAYS_MONTH) + 1) * LIFE_DAYS_MONTH; }
  endDay(): number { return this.st!.day0 + this.span(); }

  // ================= 子ども時代（0〜17歳）と18歳の独立 =================
  private kidHost(): KidHost { return this as unknown as KidHost; }
  /** 次の思い出（記録または選択）まで進める。子ども時代の間だけ */
  kidNext() {
    if (!this.isChild()) return { adult: false as boolean };
    const r = kidNext(this.kidHost());
    if (this.r) this.st!.rs = this.r.s;
    this.g.afterChange();
    return r;
  }
  kidPending(): KidEvent | undefined { const k = this.st?.kid; return k?.pend ? KID_EVENTS.find((e) => e.id === k.pend) : undefined; }
  kidOptions(e: KidEvent) { return kidOptions(this.kidHost(), e); }
  kidChoose(id: string) {
    if (!this.isChild()) return { ok: false, text: '子ども時代は終わっています' };
    const r = kidChoose(this.kidHost(), id);
    if (this.r) this.st!.rs = this.r.s;
    this.g.afterChange();
    return r;
  }
  /** 18歳に着いた（独立の画面を出す） */
  kidReady(): boolean { const k = this.st?.kid; return !!k && k.done === undefined && k.d >= KID_DAYS && !k.pend; }
  /** 18歳で受け取るお金の内訳（本人の貯金＋独立祝い）。まだ移していない */
  leaveMoney() {
    const st = this.st!, k = st.kid!;
    const gift = LEAVE_GIFT[k.inc] ?? 0;
    return { sav: Math.round(k.sav), gift, total: Math.round(k.sav) + gift };
  }
  /** 実家／一人暮らしのときの月の生活費の見込み（画面用。状態を変えない） */
  billFor(home: boolean): Bill { const st = this.st!, h0 = st.home; st.home = home; try { return this.bill(); } finally { st.home = h0; } }
  /** 18歳で足すスキル（子どもの頃の興味と活動から） */
  kidSkillAdds() { return kidSkills(this.st!.kid!, INTEREST_SKILL, INTEREST_SKILL_CAP); }
  /** 18歳から選べる進路と、学費の見込み（家族の支援・給付・貸与）。乱数なし・状態を変えない */
  adultPaths() {
    const st = this.st!, k = st.kid!, c = this.g.career;
    const band = k.inc;
    const sup = HIGHER_SUPPORT[band] ?? 0, grant = GRANT[band] ?? 0;
    const lv = kidSkills(k, INTEREST_SKILL, INTEREST_SKILL_CAP);
    const lvl = (id: string) => c.level(id as never) + (lv[id as never] ?? 0);
    const progs = ['u_econ', 'u_law', 'u_lit', 'u_info', 'tu_cs', 'tu_me', 'eu_mgmt', 'mu_ns', 'tv_sys', 'tv_design', 'bv_acct', 'bv_retail', 'ev_mech', 'ev_elec', 'ns_nurse', 'kr_it', 'kr_acct', 'kr_mech']
      .map((id) => PROGRAM_MAP[id]).filter((p) => !!p && !p.req.degree && !p.req.exp && p.modes.includes('full'))
      .map((p) => {
        const gaps = Object.entries(p.req.skills ?? {}).filter(([s, v]) => lvl(s) < (v ?? 0)).map(([s, v]) => ({ s, need: v ?? 0, have: lvl(s) }));
        const fee = c.programFee(p, 'full'), first = p.entry + fee;
        const cover = Math.min(first, sup + grant);
        return { id: p.id, name: p.name, school: SCHOOL_MAP[p.school].name, years: p.years, fee, entry: p.entry, first, cover, rest: first - cover, gaps, ok: gaps.length === 0, kunren: p.school === 'kunren' };
      });
    return { band, sup, grant, progs };
  }
  /** 18歳の独立を確定する（1回だけ）。本人の貯金と独立祝いを本編の現金に移し、本編の世界経済を始める */
  becomeAdult(o: { path: 'school' | 'job' | 'solo' | 'train'; prog?: string; home: boolean; loan?: boolean; goal: GoalId }): Res {
    const st = this.st;
    if (!st || !this.isChild()) return ng('すでに18歳の独立を終えています');
    const k = st.kid!;
    if (!this.kidReady()) return ng('まだ18歳になっていません');
    const c = this.g.career, day = this.g.day;
    if ((o.path === 'school' || o.path === 'train') && !o.prog) return ng('学校を選んでください');
    const pl = this.adultPaths();
    const pr = o.prog ? pl.progs.find((x) => x.id === o.prog) : undefined;
    if (o.prog && (!pr || !pr.ok)) return ng('入学の条件を満たしていません');
    if (pr && !o.loan && pr.rest > this.leaveMoney().total) return ng('1年目の費用が足りません（貸与型の奨学金を使うか、費用の少ない道を選べます）');
    // 子ども時代を閉じる（この後は本編。以後は子どもの台帳を変えない）
    const m = this.leaveMoney();
    k.done = day; k.path = o.path;
    st.last = day;
    // スキル：高校卒業までの基礎（キャリアの初期値）に、子どもの頃の興味と活動を足す
    const add = kidSkills(k, INTEREST_SKILL, INTEREST_SKILL_CAP);
    for (const [id, v] of Object.entries(add)) { const L = c.level(id as never) + (v ?? 0); c.st.xp[id] = Math.max(c.st.xp[id] ?? 0, xpAt(Math.min(100, L))); }
    // お金：本人の貯金と独立祝いを、それぞれ1回だけ現金に（取引履歴に同額）
    if (m.sav > 0) this.g.earnCash(m.sav, 'life', '子どもの頃からの貯金（18歳の独立）');
    if (m.gift > 0) this.g.earnCash(m.gift, 'life', '家族からの独立祝い');
    st.home = o.home;
    this.setGoal(o.goal, true);
    if (pr) {
      const p = PROGRAM_MAP[pr.id];
      st.aid = { prog: p.id, sup: o.home ? pl.sup : Math.round(pl.sup * 0.5), grant: pl.grant, loan: !!o.loan, until: day + Math.ceil(p.years * 2) * LIFE_DAYS_YEAR, used: { sup: 0, grant: 0, loan: 0 } };
      const r = c.enrollDirect(p.id, 'full');
      if (!r.ok) { this.log(day, `「${p.name}」への入学は見送った（${r.error}）`, 'kid', 'neg'); st.aid = undefined; }
    }
    const pathName = { school: pr ? `${pr.school}「${pr.name}」に進学` : '進学', job: '就職活動を始めた', solo: '起業の準備を始めた', train: pr ? `${pr.school}「${pr.name}」で学び直し` : '職業訓練' }[o.path];
    this.log(day, `18歳。${pathName}${o.home ? '（実家から）' : '（一人暮らし）'}。ここから本編の世界経済が始まる`, 'age', 'gold');
    if (o.path === 'solo') this.setPolicy('indep');
    st.nw0 = this.g.totalAssets(); st.peak = Math.max(st.peak, st.nw0);
    st.snap = this.snapNow();
    if (this.r) st.rs = this.r.s;
    this.g.afterChange();
    return ok(`18歳の生活が始まりました（${yenS(m.total)}を受け取りました）`);
  }
  /** 学費の支え（キャリアの学費の請求から呼ばれる）：家族の支援→給付→貸与の順にあて、残りを本人が払う */
  eduAid(fee: number, prog: string): number {
    const st = this.st;
    if (!this.on || !st?.aid || st.aid.prog !== prog || this.g.day > st.aid.until || !(fee > 0)) return 0;
    const a = st.aid;
    const s1 = Math.min(fee, a.sup), s2 = Math.min(fee - s1, a.grant);
    let s3 = 0;
    if (a.loan) {
      s3 = Math.max(0, fee - s1 - s2);
      if (s3 > 0) { st.loan ??= { bal: 0, orig: 0, paid: 0 }; st.loan.bal += s3; st.loan.orig += s3; }
    }
    a.used.sup += s1; a.used.grant += s2; a.used.loan += s3;
    if (s1 + s2 + s3 > 0) this.log(this.g.day, `学費 ${yenS(fee)}：家族の支援 ${yenS(s1)}・給付 ${yenS(s2)}${s3 ? `・貸与 ${yenS(s3)}` : ''}`, 'money');
    return s1 + s2 + s3;
  }
  /** 貸与型の奨学金の返済（卒業・修了の後、月に1回。足りない月は延期して記録する） */
  private repayLoan(day: number) {
    const st = this.st!, L = st.loan;
    if (!L || !(L.bal > 0) || this.g.career.st.school) return;
    const pay = Math.min(L.bal, LOAN_MONTHLY);
    if (this.g.s.cash >= pay && this.g.payCash(pay, 'life', '奨学金（貸与）の返済')) { L.bal -= pay; L.paid += pay; if (L.bal <= 0) this.log(day, '奨学金を返し終えた', 'money', 'gold'); }
    else if (!st.marks.loanLate || day - st.marks.loanLate > LIFE_DAYS_YEAR) { st.marks.loanLate = day; this.h.notify('奨学金の返済に現金が足りず、今月は延期しました（残高は負債として残ります）', 'neg'); }
  }
  /**
   * v38：人生モードの終了（ユーザーの指示）。人生モードのセーブを、その場で無限モードに切り替える（1回だけ。無限モードでは何もしない）。
   * 現金・資産・会社・注文・負債・世界の時刻・乱数はそのまま。完結した人生の引継ぎ（carry.ts）と同じく、人生専用の判断・約束・短期の仕事は止め、
   * 生活費の未払い・奨学金の残高は負債として残して月に1回の返済だけを続ける。子ども時代（0〜17歳）のセーブは、
   * 18歳で受け取るはずだった本人の貯金と独立祝いを1回だけ現金に移してから切り替える（取引履歴に同額）
   */
  endMode(): { kid: boolean; money: number } | null {
    const st = this.st;
    if (!st || !this.on) return null;
    const day = this.g.day;
    let kid = false, money = 0;
    if (this.isChild()) {
      kid = true;
      const m = this.leaveMoney();
      st.kid!.done = day;
      if (m.sav > 0) this.g.earnCash(m.sav, 'life', '子どもの頃からの貯金（人生モードの終了）');
      if (m.gift > 0) this.g.earnCash(m.gift, 'life', '家族からの独立祝い（人生モードの終了）');
      money = m.total;
    }
    this.g.s.mode = 'endless';
    st.carried = day;
    st.last = Math.max(st.last, day);
    st.ask = []; st.commits = []; st.temp = undefined;
    return { kid, money };
  }
  /** 実家を出る（住居費・食費が全額になる。戻ることもできる） */
  setHome(on: boolean): Res { const st = this.st; if (!st || !this.on || this.isChild()) return ng('いまは変更できません'); st.home = on; this.g.afterChange(); return ok(on ? '実家に戻りました（住居費なし・食費の一部）' : '一人暮らしを始めました（次の支払日から住居費・食費が全額になります）'); }

  // ================= 時間の配分（キャリアの1日の予定から呼ばれる。状態を変えない） =================
  /** 勤務・通勤・学習・副業・睡眠の後に残った時間から、短期の仕事・約束・交流・趣味・地域活動に使う時間 */
  leisure(d: number, avail: number, holiday: boolean): LeisureSplit {
    const st = this.st!;
    let left = Math.max(0, avail);
    const take = (want: number) => { const x = Math.min(Math.max(0, want), left); left -= x; return Math.round(x * 100) / 100; };
    const temp = take(st.temp && !holiday && d < st.temp.until && !this.g.career.st.job ? TEMP_HOURS : 0);
    const commit = take(st.commits.filter((c) => c.until > d).reduce((a, c) => a + c.hpw, 0) / 7);
    const k = holiday ? 2 : 1;
    const social = take(st.alloc.social * k), hobby = take(st.alloc.hobby * k), local = take(st.alloc.local * k);
    const free = social + hobby + local;
    // 趣味・交流は気分転換になるが、休養の満額にはしない（半分だけ休養に数える）
    return { h: temp + commit + free, credit: free * 0.5 + commit * 0.2, load: temp * 0.8 + commit * 0.5, temp, commit, social, hobby, local };
  }

  // ================= 家計 =================
  wageIdx(): number { const c = this.g.career; return c.st.living > 0 ? c.livingCost() / c.st.living : 1; }
  /** 今月の生活費の請求（内訳の合計＝total）。自由時間の費用は今月これまでの実績 */
  bill(): Bill {
    const st = this.st!, wi = this.wageIdx();
    const base = this.g.career.livingCost();
    // 実家に住む間は住居費なし・食費は家族と分ける（本人負担だけを請求する）
    const house = st.home ? 0 : Math.round(base * BUDGET_SPLIT.house);
    const food = Math.round(base * BUDGET_SPLIT.food * (st.home ? HOME_FOOD_SHARE : 1));
    const p = st.people.find((x) => x.rel === 'together' && x.st !== 'gone');
    const share = p ? Math.round(house * PARTNER_SHARE) : 0;
    const want = Math.round((st.mon.social * HOUR_COST.social + st.mon.hobby * HOUR_COST.hobby + st.mon.local * HOUR_COST.local) * wi);
    const cap = Math.round(base * 0.15);
    const leisure = Math.min(want, cap), over = Math.max(0, want - cap);
    const daily = st.home ? Math.round(base * (1 - BUDGET_SPLIT.house - BUDGET_SPLIT.food)) - leisure : base - house - food - leisure;
    const age = this.g.day;
    const kids = st.kids.filter((b) => age - b < KID_YEARS * LIFE_DAYS_YEAR).length * Math.round(KID_COST * wi);
    const total = house - share + food + daily + leisure + over + kids;
    return { house: house - share, share, food, daily, leisure, over, kids, total, base: st.home ? house + food + daily + leisure : base };
  }
  /** 家計の見通し（画面用）：手元の現金・次の支払日・支払見込み・収入が途絶えたときに暮らせる月数 */
  forecast() {
    const st = this.st!, s = this.g.s;
    const b = this.bill();
    const monthly = Math.max(1, b.base - b.share + b.kids);
    const cash = Math.floor(s.cash);
    const free = Math.max(0, cash - st.arrears);
    return { cash, arrears: st.arrears, next: this.nextBill(), bill: b, monthly, months: Math.floor(free / monthly), rest: free - Math.floor(free / monthly) * monthly, short: cash < b.total + st.arrears };
  }
  private payMonth(day: number) {
    const st = this.st!, g = this.g;
    // 1) 前の月までの未払いを返す（現金と未払いが同額ずつ減る。純資産は変わらない）
    if (st.arrears > 0) {
      const pay = Math.min(st.arrears, Math.floor(g.s.cash));
      if (pay > 0 && g.payCash(pay, 'living', '生活費の未払いの返済')) { st.arrears -= pay; if (st.arrears <= 0) this.log(day, '生活費の未払いを返し終えた', 'money', 'pos'); }
    }
    // 2) 今月の生活費。足りなければ払える分だけ払い、残りを未払いとして1回だけ計上する（保留中の資金・会社の資金は使わない）
    const b = this.bill();
    st.months++;
    const pay = Math.min(b.total, Math.max(0, Math.floor(g.s.cash)));
    if (pay > 0) g.payCash(pay, 'living', `生活費（${st.months}か月目：住居・食費・日用品・交流など）`);
    g.career.st.totals.living = (g.career.st.totals.living ?? 0) + pay;
    const short = b.total - pay;
    if (short > 0) {
      st.arrears += short;
      // 不足が続くあいだ、年表への記録は始まりの1回、止める判断カードは半年に1回（毎月止めない）
      const first = st.marks.shortOn === undefined;
      if (first) { this.log(day, `生活費が${yenS(short)}足りず、未払いになった`, 'crisis', 'neg'); st.marks.shortOn = day; }
      st.marks.short = day;
      if (first || day - (st.marks.shortAsk ?? 0) >= LIFE_DAYS_MONTH * 6) {
        st.marks.shortAsk = day;
        this.h.notify(`生活費が${yenS(short)}足りません。未払いとして記録しました（次の支払日に返します）`, 'neg');
        if (!st.ask.some((a) => a.t === 'short')) this.askShort(day, short);
      }
    } else if (st.arrears <= 0) delete st.marks.shortOn;
  }
  /** 資金不足の判断カード（売却・借入は実行しない。行ける画面と、費用ゼロの再出発を示す） */
  private askShort(day: number, short: number) {
    const st = this.st!;
    const jobless = !this.g.career.st.job;
    this.addAsk({
      t: 'short', title: '生活費が足りません', icon: 'wallet', sev: 'major', d: day, until: day + 10, dflt: 'wait',
      why: `今月の生活費のうち${yenS(short)}を払えず、未払いになりました（未払いの合計 ${yenS(st.arrears)}）`,
      now: `手元の現金 ${yenS(this.g.s.cash)}。未払いは次の支払日に現金から返します`,
      impact: '未払いは純資産から差し引かれます。ゲームは終わりませんが、立て直しの手を打ちましょう',
      advice: jobless ? '仕事がない場合は、短期の仕事（費用ゼロ・日払い）で当面の生活費を得られます。並行して求人に応募しましょう' : '支出の予算を見直すか、売れる資産があれば計画的に現金化しましょう（売却は自分で選んで実行します）',
      choices: [
        { id: 'budget', label: '支出を見直す', pros: ['毎月の支払いが減る'], cons: ['交流・趣味の時間や暮らしの質が下がる'], go: '/life/money' },
        ...(jobless ? [{ id: 'temp', label: '短期の仕事を始める', pros: [`費用ゼロ。平日6時間・日払い 約${yenS(TEMP_WAGE * this.wageIdx())}`], cons: ['自由時間と体力を使う', '給与より少ない'], time: '平日1日6時間・60日' } as AskChoice] : []),
        { id: 'jobs', label: '求人を探す', pros: ['安定した収入につながる'], cons: ['採用まで時間がかかる'], go: '/career/jobs' },
        { id: 'bank', label: '預金を確認する', pros: ['銀行の預金を引き出して充てられる'], cons: ['預金が減る'], go: '/bank/deposit' },
        { id: 'sell', label: '保有資産を見る', pros: ['売れる資産を確かめられる'], cons: ['売るかどうかは自分で決める（自動では売らない）'], go: '/portfolio' },
        { id: 'wait', label: 'このまま様子を見る', pros: ['何も売らない'], cons: ['未払いが残る'] },
      ],
    });
  }

  // ================= 日次処理 =================
  stepDay(day: number) {
    const st = this.st;
    if (!st) return;
    if (this.g.s.mode !== 'lifetime') { this.carryDay(day); return; }
    if (st.done || day <= st.last || this.isChild()) return;
    // 1日ずつ（飛ばした日があっても順に処理する。通常は1日）
    for (let x = st.last + 1; x <= day && !st.done; x++) this.oneDay(x);
    st.rs = this.r ? this.r.s : st.rs;
  }
  /** 無限モードに引き継いだ写し：人生の出来事は起こさず、未払いの返済だけ月に1回 */
  private carryDay(day: number) {
    const st = this.st!;
    if (!(st.arrears > 0) && !(st.loan?.bal) || day <= st.last) return;
    st.last = day;
    if ((day - st.day0) % LIFE_DAYS_MONTH !== 0) return;
    const pay = Math.min(st.arrears, Math.floor(this.g.s.cash));
    if (pay > 0 && this.g.payCash(pay, 'living', '人生モードの生活費の未払いの返済')) st.arrears -= pay;
    this.repayLoan(day);
  }
  private oneDay(day: number) {
    const st = this.st!;
    st.last = day;
    const d = day - 1;
    const rel = day - st.day0;
    this.daily(d);
    this.watchCareer(day);
    if (rel % LIFE_DAYS_MONTH === LIFE_DAYS_MONTH - 5) this.warn(day);
    if (rel > 0 && rel % LIFE_DAYS_MONTH === 0) this.monthEnd(day);
    if (rel > 0 && rel % LIFE_DAYS_YEAR === 0) this.birthday(day);
    this.stepChains(day);
    for (const a of [...st.ask]) if (day > a.until) this.answer(a.id, a.dflt, true);
    st.commits = st.commits.filter((c) => c.until > day);
    if (st.temp && day >= st.temp.until) { st.temp = undefined; this.log(day, '短期の仕事の期間が終わった', 'work'); }
    if (rel >= this.span()) this.finish(day);
  }
  private daily(d: number) {
    const st = this.st!, c = this.g.career;
    const p = c.dayPlan(d);
    const L = c.st.life;
    const m = st.mon;
    m.n++; m.fat += L.fatigue; m.str += L.stress; m.work += p.work + p.ot + p.side + (p.life?.temp ?? 0);
    const lx = p.life;
    if (lx) {
      m.social += lx.social; m.hobby += lx.hobby; m.local += lx.local;
      st.hours.social += lx.social; st.hours.hobby += lx.hobby; st.hours.local += lx.local; st.hours.temp += lx.temp;
      st.hobby.h += lx.hobby; st.local.h += lx.local;
      if (lx.temp > 0) this.g.earnCash(Math.round(TEMP_WAGE * this.wageIdx() * lx.temp / TEMP_HOURS), 'salary', '短期の仕事（日払い）');
    }
  }
  /** 勤務先の変化（実際の昇進・失業）を見つける。昇進そのものは既存の処理が行う（ここでは再実行しない） */
  private watchCareer(day: number) {
    const st = this.st!, e = this.g.career.st.job;
    const key = e ? `${e.name}|${e.job}` : '';
    if (e && st.job === key && st.rank !== undefined && e.rank > st.rank) this.startChain('promo', day, { rank: e.rank });
    if (!e && st.job && this.g.career.st.unemp) this.startChain('down', day, { why: 1 });
    if (e && st.job !== key) { st.marks.job = day; if (st.job !== undefined) this.log(day, `${e.name}で働き始めた（${this.g.career.jobDef()?.name ?? ''}）`, 'work'); else if (!st.marks.firstJob) this.log(day, `${e.name}で働いている`, 'work'); st.marks.firstJob ??= day; }
    st.job = key; st.rank = e?.rank;
  }
  private warn(day: number) {
    const st = this.st!;
    if (st.warned && day - st.warned < 10) return;
    const f = this.forecast();
    const income = this.g.career.st.job ? this.g.career.monthlyPay() * 0.75 : 0;
    if (f.cash + income < f.bill.total + st.arrears) {
      st.warned = day;
      this.h.notify(`5日後の生活費（約${yenS(f.bill.total + st.arrears)}）に現金が足りない見込みです。家計の画面で対策を選べます`, 'neg');
    }
  }
  private monthEnd(day: number) {
    const st = this.st!, m = st.mon;
    const b = this.bill();
    this.payMonth(day);
    this.repayLoan(day);
    // 健康：過去数か月の疲労・ストレスからゆっくり変わる（収入・能力は既存の疲労で下がるので、ここで二重に下げない）
    const n = Math.max(1, m.n);
    const fat = m.fat / n, str = m.str / n;
    const free = (m.social + m.hobby + m.local) / n;
    const casual = this.g.career.st.casual;
    const target = casual ? 85 : clamp(100 - Math.max(0, fat - 45) * 0.9 - Math.max(0, str - 50) * 0.7 + Math.min(8, free * 4) - Math.max(0, this.age(day) - 60) * 0.3, 15, 100);
    st.health = Math.round(clamp(st.health * 0.85 + target * 0.15, 0, 100) * 10) / 10;
    // 目標「自分の時間を取り戻す」：労働が1日平均4時間以下で、給与以外の手取りが生活費以上
    const work = m.work / n;
    if (st.goal.id === 'time' && !st.goal.done) st.streak = work <= 4 && m.passive >= b.total ? st.streak + 1 : 0;
    // 収入の急減（直近6か月の平均の半分未満）
    const avg = st.salHist.length >= 3 ? st.salHist.slice(-6).reduce((a, x) => a + x, 0) / Math.min(6, st.salHist.length) : 0;
    if (avg > 100_000 && m.salary < avg * 0.5 && this.g.career.st.job) this.startChain('down', day, { why: 2 });
    st.salHist.push(m.salary); if (st.salHist.length > 12) st.salHist.shift();
    this.collabPay(day);
    this.people(day, m.social);
    this.stages(day);
    this.meet(day);
    this.triggers(day);
    this.checkGoal(day);
    this.syncRival(day);
    const nw = this.g.totalAssets();
    if (nw > st.peak) st.peak = nw;
    // 四半期の要約（毎日の通知を増やさない）
    if (st.months % 3 === 0) {
      const a = this.age(day);
      this.h.notify(`【${a}歳・四半期のまとめ】純資産 ${yenS(nw)}・健康 ${Math.round(st.health)}・自由時間 月${Math.round((m.social + m.hobby + m.local))}時間${st.arrears > 0 ? `・未払い ${yenS(st.arrears)}` : ''}`, 'neu');
    }
    st.mon = { n: 0, fat: 0, str: 0, work: 0, social: 0, hobby: 0, local: 0, passive: 0, salary: 0 };
  }
  private birthday(day: number) {
    const st = this.st!;
    const age = this.age(day);
    const c = this.g.career;
    const inc = c.st.pay.filter((p) => p.d >= day - LIFE_DAYS_YEAR).reduce((a, p) => a + p.net, 0);
    st.yr.push({ age, d: day, nw: Math.round(this.g.totalAssets()), inc: Math.round(inc), living: this.bill().base, social: Math.round(st.hours.social), hobby: Math.round(st.hours.hobby), local: Math.round(st.hours.local), health: Math.round(st.health), job: c.st.job ? `${c.st.job.name}・${c.rankName()}` : c.st.mode === 'freelance' ? 'フリーランス' : '仕事なし' });
    if (st.yr.length > 70) st.yr.shift();
    if (age % 10 === 0 && age < LIFE_END_AGE) this.log(day, `${age}歳になった。${decadeOf(age).theme}の年代へ`, 'age', 'gold');
    if (age % 10 === 0 && age >= 30) this.decadeNotes(day, age);
    if (age < LIFE_END_AGE) this.h.notify(`${age}歳の誕生日。残り${LIFE_END_AGE - age}年です`, 'gold');
  }

  /** 10年ごとの節目：記録に残っている事実だけで、過ぎた10年をふり返る（新しい思い出は作らない） */
  private decadeNotes(day: number, age: number) {
    const st = this.st!, prev = `${age - 10}代`;
    const y0 = st.yr.find((y) => y.age === age - 10), y1 = st.yr[st.yr.length - 1];
    if (y0 && y1) {
      const a = y0.nw, b = y1.nw;
      this.log(day, `${prev}の10年で、純資産は${yenS(a)}から${yenS(b)}になった`, 'money', b >= a ? 'pos' : 'neg');
      const hrs = st.yr.filter((y) => y.age > age - 10 && y.age <= age);
      const soc = hrs.length ? hrs[hrs.length - 1].social - (y0.social ?? 0) : 0;
      const hob = hrs.length ? hrs[hrs.length - 1].hobby - (y0.hobby ?? 0) : 0;
      // 時間の使い方は、最初の10年と、前の10年から2割以上変わったときだけ書く（同じ文を繰り返さない）
      const y00 = st.yr.find((y) => y.age === age - 20);
      const t1 = soc + hob, t0 = y00 ? (y0.social - y00.social) + (y0.hobby - y00.hobby) : -1;
      if (t1 >= 500 && t0 < 0) this.log(day, `${prev}は人との時間に約${Math.round(soc)}時間、趣味に約${Math.round(hob)}時間を使った`, 'hobby');
      else if (t0 >= 0 && Math.abs(t1 - t0) > Math.max(300, t0 * 0.2)) this.log(day, `${prev}は、人や趣味に使った時間がその前の10年より${t1 > t0 ? '増えた' : '減った'}（約${Math.round(t0)}時間 → 約${Math.round(t1)}時間）`, 'hobby', t1 > t0 ? 'pos' : undefined);
      if (y0.job !== y1.job) this.log(day, `${prev}のあいだに働き方が「${y0.job}」から「${y1.job}」に変わった`, 'work');
    }
    const old = st.people.filter((p) => p.st !== 'gone' && p.kind !== 'rival' && p.bond >= 60 && day - p.met >= LIFE_DAYS_YEAR * 20).sort((a, b) => a.met - b.met)[0];
    if (old) this.log(day, `${old.name}さんとの付き合いが${Math.floor((day - old.met) / LIFE_DAYS_YEAR)}年になった`, 'people', 'pos');
  }

  // ================= 人間関係 =================
  addPerson(day: number, kind: PersonKind, t: string, bond = 30, extra: Partial<Person> = {}): Person {
    const st = this.st!;
    const p: Person = { id: st.nid++, name: personName(() => this.rnd()), kind, bond, met: day, face: Math.floor(this.rnd() * 1e9), mem: [{ d: day, t }], ...extra };
    st.people.push(p);
    this.log(day, `${KIND_NAME[kind]}の${p.name}さんと出会った（${t}）`, 'people', 'pos');
    return p;
  }
  person(id: number | undefined) { return id === undefined ? undefined : this.st?.people.find((p) => p.id === id); }
  memo(p: Person | undefined, day: number, t: string) { if (!p) return; p.mem.unshift({ d: day, t }); if (p.mem.length > 12) p.mem.length = 12; }
  private people(day: number, hours: number) {
    const st = this.st!;
    const act = st.people.filter((p) => p.st !== 'gone' && p.kind !== 'rival');
    if (!act.length) return;
    const k = st.health < 40 ? 0.5 : 1;
    // 交流の時間は、パートナー・家族・つながりの強い人から順に多く配る
    const w = act.map((p) => (p.rel ? 3 : p.kind === 'family' ? 2 : 1) * (0.5 + p.bond / 100));
    const tw = w.reduce((a, x) => a + x, 0);
    act.forEach((p, i) => {
      const hrs = hours * w[i] / tw;
      const gain = Math.min(5, hrs * 0.35) * k;
      const decay = p.kind === 'family' || p.rel ? 0.3 : 0.8;
      p.bond = Math.round(clamp(p.bond + gain - decay, p.kind === 'family' ? 15 : 0, 100) * 10) / 10;
      if (p.bond < 12 && !p.rel) { if (p.st !== 'away') this.memo(p, day, 'しばらく連絡が途絶えている'); p.st = 'away'; }
      else if (p.st === 'away' && p.bond >= 20) p.st = undefined;
    });
    for (const p of act) if (p.kind === 'junior' && p.bond >= 60 && !st.marks[`jr${p.id}`]) { st.marks[`jr${p.id}`] = day; st.marks.junior = day; this.log(day, `後輩の${p.name}さんが一人前に育った`, 'people', 'gold'); }
  }
  /** 新しい出会い（実際の勤務・学習・交流の時間がきっかけ） */
  private meet(day: number) {
    const st = this.st!, c = this.g.career;
    if (st.people.filter((p) => p.st !== 'gone').length >= 12) return;
    const age = this.age(day);
    const e = c.st.job;
    if (e && !st.people.some((p) => p.kind === 'colleague' && p.mem.some((m) => m.t.includes(e.name))) && this.rnd() < 0.12) this.addPerson(day, 'colleague', `${e.name}の同僚`, 30);
    else if ((c.st.courses.length || c.st.school) && !st.people.some((p) => p.kind === 'mentor') && this.rnd() < 0.06) this.addPerson(day, 'mentor', '学びの場で出会った先生', 35);
    else if (st.mon.social >= 15 && this.rnd() < (age < 30 ? 0.08 : 0.04)) this.addPerson(day, 'friend', '共通の友人の紹介', 25);
  }
  /** ライバル機能が動いているときは、いちばん信頼している人物をつながりとして表示する（状態は読むだけ） */
  private syncRival(_day: number) {
    const st = this.st!, rv = this.g.s.rv;
    if (!rv?.on || !rv.list?.length) return;
    const top = [...rv.list].filter((r) => r.rel && r.rel.n > 0).sort((a, b) => b.rel.trust - a.rel.trust)[0];
    let p = st.people.find((x) => x.kind === 'rival');
    if (!top) return;
    if (!p) { p = { id: st.nid++, name: top.nm, kind: 'rival', bond: top.rel.trust, met: this.g.day, face: Math.floor(this.rnd() * 1e9), rid: top.id, mem: [{ d: this.g.day, t: '資産家ランキングで競う相手' }] }; st.people.push(p); }
    const r = rv.list.find((x) => x.id === p!.rid);
    if (r) { p.bond = Math.round(r.rel.trust); p.name = r.nm; p.st = r.st === 'retired' ? 'gone' : undefined; }
  }
  /** 会う（1日・費用あり）。つながりが少し強くなる */
  meetUp(pid: number): Res {
    if (!this.on || this.frozen()) return ng('いまは行えません');
    const st = this.st!, p = this.person(pid);
    if (!p || p.st === 'gone' || p.kind === 'rival') return ng('会えない相手です');
    if ((st.marks[`mu${pid}`] ?? -99) > this.g.day - 10) return ng('最近会ったばかりです（10日後から）');
    const cost = Math.round(10_000 * this.wageIdx());
    if (!this.g.payCash(cost, 'life', `${p.name}さんと過ごす`)) return ng('現金が足りません');
    st.marks[`mu${pid}`] = this.g.day;
    p.bond = clamp(p.bond + 4, 0, 100); p.st = undefined;
    this.memo(p, this.g.day, '一緒に過ごした');
    this.g.afterChange();
    return ok(`${p.name}さんと過ごしました（つながり+4）`);
  }
  /** 交際を申し込む（相手が返事をする。断られることもある） */
  propose(pid: number): Res {
    if (!this.on || this.frozen()) return ng('いまは行えません');
    const st = this.st!, p = this.person(pid), day = this.g.day;
    if (!p || p.st || !['friend', 'colleague'].includes(p.kind)) return ng('この相手には申し込めません');
    if (st.people.some((x) => x.rel && x.st !== 'gone')) return ng('いまのパートナーがいます');
    if (p.bond < 60) return ng('もう少しつながりを育ててから（強さ60以上）');
    if ((st.marks[`pr${pid}`] ?? -999) > day - 120) return ng('返事を受けてからまだ日が浅いです');
    st.marks[`pr${pid}`] = day;
    const yes = this.rnd() < clamp(0.25 + (p.bond - 60) / 50, 0.1, 0.9);
    st.rs = this.r!.s;
    if (!yes) { p.bond = clamp(p.bond - 4, 0, 100); this.memo(p, day, '交際の申し込みを、ていねいに断られた'); this.g.afterChange(); return ok(`${p.name}さんの返事：「今は友人のままでいたい」。関係は続きます`); }
    p.kind = 'partner'; p.rel = 'dating'; st.marks[`rel${pid}`] = day;
    this.memo(p, day, '交際を始めた'); this.log(day, `${p.name}さんと交際を始めた`, 'people', 'gold');
    this.g.afterChange();
    return ok(`${p.name}さんの返事：「よろしくお願いします」`);
  }
  /** 一緒に暮らす提案（相手が返事をする）。住居費の一部を相手が負担する（相手の資産はあなたの資産に足さない） */
  cohabit(pid: number): Res {
    if (!this.on || this.frozen()) return ng('いまは行えません');
    const st = this.st!, p = this.person(pid), day = this.g.day;
    if (!p || p.rel !== 'dating') return ng('交際中の相手に提案できます');
    if (day - (st.marks[`rel${pid}`] ?? day) < LIFE_DAYS_YEAR) return ng('交際して1年たってから提案できます');
    if (p.bond < 70) return ng('つながりの強さ70以上で提案できます');
    if ((st.marks[`co${pid}`] ?? -999) > day - 120) return ng('返事を受けてからまだ日が浅いです');
    st.marks[`co${pid}`] = day;
    const yes = this.rnd() < clamp(0.5 + (p.bond - 70) / 40, 0.2, 0.95);
    st.rs = this.r!.s;
    if (!yes) { this.memo(p, day, '同居は「もう少し先に」と話し合った'); this.g.afterChange(); return ok(`${p.name}さんの返事：「もう少し先にしたい」`); }
    p.rel = 'together'; st.marks.together = day;
    this.memo(p, day, '一緒に暮らし始めた'); this.log(day, `${p.name}さんと一緒に暮らし始めた（住居費の${Math.round(PARTNER_SHARE * 100)}%を相手が負担）`, 'people', 'gold');
    this.g.afterChange();
    return ok(`${p.name}さんと一緒に暮らすことになりました`);
  }
  /** 子どもを迎える（同居1年以上・相手の同意が必要） */
  child(): Res {
    if (!this.on || this.frozen()) return ng('いまは行えません');
    const st = this.st!, day = this.g.day;
    const p = st.people.find((x) => x.rel === 'together' && x.st !== 'gone');
    if (!p) return ng('一緒に暮らしているパートナーと話し合って決めます');
    if (day - (st.marks.together ?? day) < LIFE_DAYS_YEAR) return ng('一緒に暮らして1年たってから話し合えます');
    if (st.kids.length >= 3) return ng('この版では3人までです');
    if ((st.marks.kidAsk ?? -999) > day - 120) return ng('話し合ってからまだ日が浅いです');
    st.marks.kidAsk = day;
    const yes = this.rnd() < (p.bond >= 75 ? 0.75 : 0.35);
    st.rs = this.r!.s;
    if (!yes) { this.memo(p, day, '子どものことは、もう少し考えたいと話した'); this.g.afterChange(); return ok(`${p.name}さんの返事：「もう少し考えたい」`); }
    st.kids.push(day);
    const kid = this.addPerson(day, 'family', '家族に子どもが加わった', 70);
    this.memo(p, day, '子どもを迎えた');
    this.g.afterChange();
    return ok(`家族に${kid.name.split(' ')[1]}が加わりました。養育費（月約${yenS(KID_COST * this.wageIdx())}）が生活費に加わります`);
  }

  // ================= 自由時間・短期の仕事 =================
  setPolicy(id: PolicyId, custom?: Partial<Omit<Alloc, 'policy'>>): Res {
    if (!this.on || this.frozen()) return ng('いまは変えられません');
    const st = this.st!, P = POLICY_MAP[id];
    if (!P) return ng('方針が見つかりません');
    const fix = (x: number) => clamp(Math.round(x * 2) / 2, 0, 6);
    const a = id === 'custom' ? { ...st.alloc, ...custom } : P.alloc;
    st.alloc = { policy: id, social: fix(a.social ?? 0), hobby: fix(a.hobby ?? 0), local: fix(a.local ?? 0) };
    if (P.tmpl && this.g.career.st.sched.template !== 'school') this.g.career.applyTemplate(P.tmpl);
    this.g.afterChange();
    return ok(`時間の方針を「${P.name}」にしました`);
  }
  /** 方針の週あたりの時間と月の費用の見込み（変更前に見せる） */
  policyPreview(a: Omit<Alloc, 'policy'>) {
    const wk = (x: number) => x * 5 + x * 2 * 2;
    const wi = this.wageIdx();
    const month = (a.social * HOUR_COST.social + a.hobby * HOUR_COST.hobby + a.local * HOUR_COST.local) * (LIFE_DAYS_MONTH * 9 / 7) * wi;
    return { week: { social: wk(a.social), hobby: wk(a.hobby), local: wk(a.local) }, month: Math.round(month) };
  }
  setHobby(kind: string): Res {
    const st = this.st!;
    if (!this.on || this.frozen() || !HOBBY_MAP[kind]) return ng('選べません');
    if (st.hobby.kind && st.hobby.kind !== kind && st.hobby.h > 40) return ng('長く続けている趣味は変えられません（この版）');
    st.hobby.kind = kind;
    this.g.afterChange();
    return ok(`趣味を「${HOBBY_MAP[kind].name}」にしました`);
  }
  startTemp(): Res {
    if (!this.on || this.frozen()) return ng('いまは始められません');
    const st = this.st!, day = this.g.day;
    if (this.g.career.st.job) return ng('勤務中は始められません（短期の仕事は仕事がないときの再出発の手段です）');
    if (st.temp) return ng('すでに短期の仕事をしています');
    st.temp = { until: day + TEMP_DAYS, wage: TEMP_WAGE };
    this.log(day, '短期の仕事を始めた（平日6時間・日払い）', 'work');
    this.g.afterChange();
    return ok(`短期の仕事を始めました（${TEMP_DAYS}日間・平日1日 約${yenS(TEMP_WAGE * this.wageIdx())}）`);
  }
  setStopBirthday(on: boolean) { if (this.st) { this.st.stopBirthday = on; this.g.afterChange(); } }

  // ================= 趣味・地域活動の段階 =================
  private stages(day: number) {
    const st = this.st!;
    const hs = HOBBY_STAGE_H.filter((x) => st.hobby.h >= x).length - 1;
    if (hs > st.hobby.stage && st.hobby.stage < 2) { st.hobby.stage = Math.min(2, hs); if (st.hobby.stage >= 1) this.log(day, `${st.hobby.kind ? HOBBY_MAP[st.hobby.kind].name : '趣味'}が生活の一部になってきた`, 'hobby'); }
    const ls = LOCAL_STAGE_H.filter((x) => st.local.h >= x).length - 1;
    if (ls > st.local.stage) {
      st.local.stage = ls;
      const t = ['', '地域の集まりで顔見知りができた', '地域活動の世話役を任された', '地域の支援企画を仲間と実現した'][ls];
      this.log(day, t, 'hobby', ls >= 3 ? 'gold' : 'pos');
      if (ls >= 3) st.marks.local3 = day;
      if (ls === 2 && st.people.filter((p) => p.st !== 'gone').length < 12) this.addPerson(day, 'friend', '地域活動の仲間', 35);
    }
  }

  // ================= 目標 =================
  canChangeGoal(day = this.g.day): { ok: boolean; why: string } {
    const st = this.st!;
    const rel = day - (st.kid?.done ?? st.day0);
    if (st.done) return { ok: false, why: '人生は完結しています' };
    if (st.goal.done) return { ok: true, why: '目標を達成したので、新しい目標を選べます' };
    if (rel < 60) return { ok: true, why: '始めてから3か月のあいだは選び直せます' };
    if (rel >= LIFE_DAYS_YEAR && rel % LIFE_DAYS_YEAR < LIFE_DAYS_MONTH) return { ok: true, why: '誕生日から1か月のあいだは、節目として目標を変えられます' };
    return { ok: false, why: `次に変えられるのは${this.age() + 1}歳の誕生日から1か月のあいだです` };
  }
  setGoal(id: GoalId, first = false): Res {
    if (!this.on || this.frozen()) return ng('いまは変えられません');
    const st = this.st!, day = this.g.day;
    if (!GOAL_MAP[id]) return ng('目標が見つかりません');
    if (first) { st.goal = { id, since: day }; st.goals = [{ id, since: day }]; st.streak = 0; st.snap = this.snapNow(); this.log(day, `人生の目標を「${GOAL_MAP[id].name}」にした`, 'goal', 'gold'); return ok(); }
    if (id === st.goal.id && !st.goal.done) return ng('いまの目標です');
    const c = this.canChangeGoal(day);
    if (!c.ok) return ng(c.why);
    const cur = st.goals[st.goals.length - 1];
    if (cur && cur.until === undefined) cur.until = day;
    st.goal = { id, since: day };
    st.goals.push({ id, since: day });
    st.streak = 0;
    st.snap = this.snapNow();
    this.log(day, `人生の目標を「${GOAL_MAP[id].name}」にした`, 'goal', 'gold');
    this.g.afterChange();
    return ok(`目標を「${GOAL_MAP[id].name}」にしました。これからの歩みで判定します`);
  }
  snapNow(): LtState['snap'] {
    const c = this.g.career;
    let best = 0, bestId = '';
    for (const k of SKILL_IDS) { const v = c.level(k); if (v > best) { best = v; bestId = k; } }
    const exp = Math.max(0, ...Object.entries(c.st.exp).filter(([k]) => !k.startsWith('job:') && k !== 'mgmt').map(([, v]) => v));
    return { best, bestId, exp, certs: c.st.certs.length };
  }
  /** 目標の進み具合（画面用。条件ごとに達成しているか） */
  goalProgress(): { label: string; ok: boolean; now: string }[] {
    const st = this.st!, g = this.g, c = g.career, since = st.goal.since;
    switch (st.goal.id) {
      case 'time': return [{ label: '12か月連続で、労働4時間以下・給与以外の手取りが生活費以上', ok: st.streak >= 12, now: `${st.streak}か月連続` }];
      case 'company': {
        const fs = (g.firm?.st.firms ?? []).filter((f) => f.origin === 'founded' && f.founded >= since);
        const n = Math.max(0, ...fs.map((f) => f.years.filter((p) => p.d >= since && netInc(p) > 0).length));
        return [{ label: 'この目標にした後に会社を創業', ok: fs.length > 0, now: fs.length ? fs.map((f) => f.name).join('・') : 'まだ創業していません' }, { label: '黒字の決算を3期', ok: n >= 3, now: `${n}期` }];
      }
      case 'expert': {
        const nb = Math.max(0, ...SKILL_IDS.map((k) => c.level(k)));
        const newCert = c.st.certs.filter((x) => x.d >= since).length;
        const exp = Math.max(0, ...Object.entries(c.st.exp).filter(([k]) => !k.startsWith('job:') && k !== 'mgmt').map(([, v]) => v));
        const jr = st.people.filter((p) => p.kind === 'junior' && p.met >= since).sort((a, b) => b.bond - a.bond)[0];
        return [
          { label: '得意なスキルを10レベル以上伸ばす', ok: nb - st.snap.best >= 10, now: `+${Math.max(0, Math.round(nb - st.snap.best))}レベル` },
          { label: '新しい資格、または実務経験480日', ok: newCert > 0 || exp - st.snap.exp >= 480, now: `資格${newCert}件・実務+${Math.round(Math.max(0, exp - st.snap.exp))}日` },
          { label: '後輩とのつながり60以上', ok: !!jr && jr.bond >= 60, now: jr ? `${jr.name}さん ${Math.round(jr.bond)}` : 'まだ後輩がいません' },
        ];
      }
      case 'people': {
        const close = st.people.filter((p) => p.st !== 'gone' && p.kind !== 'rival' && this.g.day - p.met >= LIFE_DAYS_YEAR * 5).sort((a, b) => b.bond - a.bond)[0];
        return [
          { label: '大切な人との約束を果たす', ok: (st.marks.promise ?? -1) >= since, now: (st.marks.promise ?? -1) >= since ? '果たした' : 'まだ' },
          { label: '5年以上の相手とつながり75以上', ok: !!close && close.bond >= 75, now: close ? `${close.name}さん ${Math.round(close.bond)}` : '5年以上の相手がいません' },
        ];
      }
      case 'hobby': return [{ label: '作品展・教室・地域の企画のどれかを完成', ok: Math.max(st.marks.hobby3 ?? -1, st.marks.local3 ?? -1) >= since, now: `趣味の段階${st.hobby.stage}・地域活動の段階${st.local.stage}` }];
      default: return [];
    }
  }
  private checkGoal(day: number) {
    const st = this.st!;
    if (st.goal.done || st.goal.id === 'free') return;
    const p = this.goalProgress();
    if (!p.length || !p.every((x) => x.ok)) return;
    st.goal.done = day;
    const rec = st.goals[st.goals.length - 1]; if (rec) rec.done = day;
    this.log(day, `目標「${GOAL_MAP[st.goal.id].name}」を達成した`, 'goal', 'gold');
    this.h.notify(`人生の目標「${GOAL_MAP[st.goal.id].name}」を達成しました。新しい目標を選べます`, 'gold');
    this.addAsk({
      t: 'goal', title: `目標「${GOAL_MAP[st.goal.id].name}」を達成`, icon: 'trophy', sev: 'important', d: day, until: day + 40, dflt: 'stay',
      why: 'これまでの選択が実を結びました', now: '達成の記録は年表と80歳の振り返りに残ります', impact: '新しい目標を選ぶか、いまの暮らしを続けるかを決めます',
      advice: '達成した目標はそのまま残ります。次の目標を決めると、そこからの歩みで判定します',
      choices: [
        { id: 'pick', label: '新しい目標を選ぶ', pros: ['次の挑戦が始まる'], cons: [], go: '/life/goal' },
        { id: 'stay', label: 'このまま続ける', pros: ['いまの暮らしを保つ'], cons: [] },
      ],
    });
  }

  // ================= 連続イベント =================
  private chainOf(k: ChainKind, active = true) { return this.st!.chains.filter((c) => c.k === k && (!active || c.st < 9)); }
  private triggers(day: number) {
    const st = this.st!, age = this.age(day);
    const fc = this.chainOf('friend', false);
    const friend = st.people.filter((p) => p.kind === 'friend' && p.st !== 'gone' && p.bond >= 35 && !fc.some((c) => c.pid === p.id)).sort((a, b) => b.bond - a.bond)[0];
    const pf = age < 30 ? 0.05 : age < 40 ? 0.05 : age < 50 ? 0.03 : age < 56 ? 0.015 : 0.01;
    if (age >= 22 && age <= 65 && friend && !this.chainOf('friend').length && this.chainOf('friend', false).length < 3 && this.rnd() < pf) this.startChain('friend', day, {}, friend.id);
    // 約束：年代ごとに1回まで・前の約束から5年あける・できれば前と違う人
    const pr = this.chainOf('promise', false), lastPr = pr[pr.length - 1];
    const dears = st.people.filter((p) => p.st !== 'gone' && p.kind !== 'rival' && p.bond >= 50).sort((a, b) => b.bond - a.bond);
    const dear = dears.find((p) => !pr.some((c) => c.pid === p.id)) ?? dears[0];
    const dec0 = st.day0 + Math.floor((age - this.a0()) / 10) * 10 * LIFE_DAYS_YEAR;
    const prOk = !pr.some((c) => c.d0 >= dec0) && (!lastPr || day - lastPr.d0 >= LIFE_DAYS_YEAR * 5);
    if (dear && prOk && !this.chainOf('promise').length && this.rnd() < (age >= 60 ? 0.04 : 0.025)) this.startChain('promise', day, {}, dear.id);
    const fm = this.g.firm;
    if (fm) for (const f of fm.active()) {
      if (fm.votePct(f) <= 0.5 || st.chains.some((c) => c.k === 'firm' && c.fid === f.id)) continue;
      if (age >= 50 || day - f.founded >= LIFE_DAYS_YEAR * 10) { this.startChain('firm', day, {}, undefined, f.id, f.name); break; }
    }
    if (st.hobby.h >= 40 && !this.chainOf('hobby', false).length) this.startChain('hobby', day, {});
    // 子ども時代の選択が大人になってから戻ってくる（0歳から始めた人生だけ。各系統1回まで・月に1回の判定）
    const k = st.kid;
    if (k?.done !== undefined && !this.chainOf('kid').length) {
      const had = new Set(this.chainOf('kid', false).map((c) => c.n?.v));
      const craft = this.person(k.fr.craft);
      if (!had.has(1) && craft && craft.st !== 'gone' && age >= 24 && age <= 50 && this.rnd() < 0.05) this.startChain('kid', day, { v: 1 }, craft.id);
      else if (!had.has(2) && (k.ch.after8 === 'library' || k.ch.club12 === 'home' || k.ch.school6 === 'read') && age >= 22 && age <= 45 && this.rnd() < 0.04) this.startChain('kid', day, { v: 2 });
      else if (!had.has(3) && (k.ch.side16 === 'tutor' || k.ch.side16 === 'family' || k.ch.after8 === 'help' || k.ch.shock14 === 'help') && age >= 35 && age <= 65 && this.rnd() < 0.03) this.startChain('kid', day, { v: 3 }, st.people.find((x) => x.kind === 'family' && x.st !== 'gone')?.id);
    }
  }
  private startChain(k: ChainKind, day: number, n: Record<string, number>, pid?: number, fid?: string, fname?: string) {
    const st = this.st!;
    if (this.chainOf(k).length) return;
    if (k === 'down' && st.chains.some((c) => c.k === 'down' && day - c.d0 < LIFE_DAYS_YEAR)) return;
    if (k === 'promo' && st.chains.some((c) => c.k === 'promo' && day - c.d0 < LIFE_DAYS_YEAR)) return;
    const c: Chain = { id: st.nid++, k, st: 1, d0: day, next: day, pid, n: { ...n }, rec: [] };
    if (fid) { c.fid = fid; c.rec.push({ d: day, t: `会社「${fname}」の将来を考え始めた` }); }
    st.chains.push(c);
    if (st.chains.length > 60) { const i = st.chains.findIndex((x) => x.st >= 9); if (i >= 0) st.chains.splice(i, 1); }
    this.chainAsk(c, day);
  }
  private fidOf(c: Chain): string | undefined { return c.fid; }
  private commit(c: Chain, hpw: number, days: number, label: string, day: number) { this.st!.commits.push({ chain: c.id, hpw, until: day + days, label }); }
  /** 各段階の判断カード（段階1と、一部の段階2） */
  private chainAsk(c: Chain, day: number) {
    const p = this.person(c.pid), wi = this.wageIdx();
    const nm = p ? `${p.name}さん` : '';
    const A = (title: string, why: string, now: string, impact: string, advice: string, choices: AskChoice[], dflt: string, sev: 'major' | 'important' = 'important', icon = 'users', days = 20) =>
      this.addAsk({ t: 'chain', chain: c.id, title, why, now, impact, advice, choices, dflt, sev, icon, d: day, until: day + days });
    if (c.k === 'friend' && c.st === 1) {
      const inv = Math.round(300_000 * wi);
      c.amt = inv;
      A(`友人の${nm}が店を開く`, `${nm}が小さな店を開くことになり、手伝いや出資を頼まれました`, '本業との両立や手元の資金を考えて決めます', '選び方で、時間・お金・つながり・将来の誘いが変わります（結果は半年後と数年後）',
        '生活費の半年分の現金を残せるかを先に確かめましょう。時間で手伝う方法なら資金は要りません',
        [
          { id: 'help', label: '週4時間を半年手伝う', pros: ['お金は使わない', `${nm}とのつながりが深まる`], cons: ['自由時間と体力を使う'], time: '週4時間・6か月' },
          { id: 'invest', label: `${man(inv)}を出資する`, pros: ['うまくいけば数年後に返礼がある'], cons: ['失敗すると大半を失う', '持分はゲーム内の記録だけで、途中で現金にできない'], cost: yenS(inv), need: inv, risk: '店の成否は不確か' },
          { id: 'pass', label: '本業を優先して見送る', pros: ['時間もお金も使わない'], cons: ['つながりが少し弱まる'] },
        ], 'pass');
    } else if (c.k === 'promo' && c.st === 1) {
      A('昇進して、暮らしが変わる', `${this.g.career.st.job?.name ?? '勤務先'}で${this.g.career.rankName()}になりました`, '新しい役割の時間の使い方を決めます', '時間配分・後輩・以前の約束に違いが出ます（半年後と2年後）',
        '昇進の手続きはすでに済んでいます。ここでは、時間をどこに使うかを選びます',
        [
          { id: 'push', label: '新しい役割に集中する', pros: ['仕事の人脈と専門性が伸びる'], cons: ['週4時間、自由時間が減る', '疲れやすくなる'], time: '週4時間・1年' },
          { id: 'mentor', label: '部下を育てる時間をとる', pros: ['後輩が育つ', '目標「専門家になる」に近づく'], cons: ['週2時間を使う'], time: '週2時間・1年' },
          { id: 'keep', label: '私生活の約束を守る', pros: ['大切な人とのつながりが保てる'], cons: ['仕事での広がりは控えめ'] },
        ], 'keep', 'important', 'briefcase');
    } else if (c.k === 'down' && c.st === 1) {
      A(c.n?.why === 1 ? '仕事を失った。ここからの再出発' : '収入が大きく減った', c.n?.why === 1 ? '勤務先を離れることになりました（実際の失業）' : '直近の給与が、それまでの平均の半分を下回りました', `手元の現金 ${yenS(this.g.s.cash)}・生活費 月${yenS(this.bill().base)}`, '選んだ道によって、半年後と1年半後の働き方が変わります',
        '生活費の何か月分の現金があるかを確認し、収入の道を一つ決めましょう（どれを選んでも、実際の応募・受講・開業は各画面で行います）',
        [
          { id: 'learn', label: '学び直す', pros: ['スキルと資格で次の仕事を選べる'], cons: ['受講料と時間がかかる'], go: '/learn' },
          { id: 'switch', label: '転職活動をする', pros: ['給与収入に早く戻れる'], cons: ['条件を選びにくいこともある'], go: '/career/jobs' },
          { id: 'self', label: '自営を始める', pros: ['少ない元手で始められる'], cons: ['収入が安定するまで時間がかかる'], go: '/solo' },
          { id: 'rest', label: 'しばらく休む', pros: ['心身を立て直す'], cons: ['その間の収入は手当だけ'] },
        ], 'rest', 'major', 'trending-down');
    } else if (c.k === 'promise' && c.st === 1) {
      const trip = Math.round(200_000 * wi);
      c.amt = trip;
      const tog = p?.rel === 'dating';
      A(`${nm}との約束`, `${nm}と、これから一緒にしたいことを話しました`, `つながりの強さ ${Math.round(p?.bond ?? 0)}`, '約束は準備の期間のあとに実現・延期・別の形のどれかになります',
        '約束は、費用と時間を前もって用意できるかで決めましょう',
        [
          { id: 'trip', label: '半年後に旅行に行く', pros: ['大きな思い出になる'], cons: [`費用 約${yenS(trip)}（半年後に払う）`], cost: `約${yenS(trip)}（半年後）` },
          { id: 'make', label: '1年かけて一緒に何かをつくる', pros: ['費用が少ない', '長く残る'], cons: ['週2時間を1年'], time: '週2時間・1年' },
          ...(tog ? [{ id: 'live', label: '一緒に暮らそうと提案する', pros: ['住居費を分け合える'], cons: ['相手の返事しだい'] } as AskChoice] : []),
          { id: 'later', label: 'いまは約束しない', pros: ['時間もお金も使わない'], cons: ['つながりが少し弱まる'] },
        ], 'later', 'important', 'heart');
    } else if (c.k === 'firm' && c.st === 1) {
      const f = this.g.firm.firm(this.fidOf(c) ?? '');
      if (!f) { c.st = 9; c.end = 'gone'; return; }
      A(`会社「${f.name}」の将来`, this.age(day) >= 50 ? '年齢を重ね、会社の将来を考える時期になりました' : '創業から10年が過ぎ、会社の将来を考える時期になりました', `あなたの議決権 ${Math.round(this.g.firm.votePct(f) * 100)}%`, '1年後と数年後に、時間・収入・つながりに違いが出ます（会社の売却・処分は自動では行いません）',
        '後継者を育てると、経営を任せて自由な時間を取り戻せます。売却は会社の画面で条件を確かめて行います',
        [
          { id: 'keep', label: '自分で経営を続ける', pros: ['会社の方針を自分で決め続けられる'], cons: ['時間の負担は変わらない'] },
          { id: 'heir', label: '後継者を育てる', pros: ['経営を任せる道が開ける'], cons: ['週3時間を2年使う'], time: '週3時間・2年' },
          { id: 'sell', label: '売却を検討する', pros: ['資産を現金にできる可能性'], cons: ['売却は会社の画面で自分で行う'], go: '/firm' },
        ], 'keep', 'important', 'factory', 40);
    } else if (c.k === 'kid' && c.st === 1) {
      const kc = this.st!.kid?.ch ?? {};
      if (c.n?.v === 1) {
        A(`${nm}から起業の相談`, `小学校で一緒に秘密基地をつくった${nm}が、ものづくりの会社を始めたいと相談に来ました`, `つながりの強さ ${Math.round(p?.bond ?? 0)}・子どもの頃の選択「工作が好きな子と秘密基地をつくる」から`, '試作を手伝うか、助言だけにするかで、1年後と数年後が変わります（出資はしません）',
          '時間に余裕があるかを確かめて選びましょう。費用はかかりません',
          [
            { id: 'join', label: '週3時間、1年間試作を手伝う', pros: [`${nm}とのつながりが深まる`, 'うまくいけば共同の仕事になる'], cons: ['自由時間を使う'], time: '週3時間・1年' },
            { id: 'advise', label: '相談に乗るだけにする', pros: ['時間をほとんど使わない'], cons: ['関わりは小さい'] },
            { id: 'pass', label: 'いまは自分の仕事を優先する', pros: ['時間を使わない'], cons: ['つながりが少し弱まる'] },
          ], 'advise', 'important', 'users', 30);
      } else if (c.n?.v === 2) {
        const from = kc.after8 === 'library' ? '放課後に図書館で調べものをした' : kc.school6 === 'read' ? '本が好きな友達と図書館に通った' : '部活に入らず自分の時間で本を読んだ';
        A('独学の習慣をもう一度', `子どもの頃に${from}習慣が、いまも残っています`, '仕事に役立つ分野を、本と図書館で1年かけて学び直せます', '1年後に、資格の勉強に役立つスキルが伸びます（試験の申し込みはキャリアの画面で行います）',
          '受講料はかかりません。週3時間を1年確保できるかで決めましょう',
          [
            { id: 'acct', label: '会計・お金の本で学ぶ', pros: ['簿記・FPなどの勉強に役立つ'], cons: ['週3時間・1年'], time: '週3時間・1年' },
            { id: 'it', label: 'ITの本で学ぶ', pros: ['IT系の資格の勉強に役立つ'], cons: ['週3時間・1年'], time: '週3時間・1年' },
            { id: 'pass', label: 'いまは見送る', pros: ['時間を使わない'], cons: [] },
          ], 'pass', 'important', 'book', 30);
      } else {
        A('地域で小さな教室を開く', `${kc.side16 === 'tutor' ? '高校生のころに地域の子に勉強を教えた' : '家族と支え合って過ごした'}経験を、地域の子どもたちのために使えないかと声をかけられました`, `${nm ? `${nm}も応援しています。` : ''}地域の集会所を週1回借りられます`, '2年後に、教室が地域の行事になるかが分かります（少額の謝礼）',
          '費用は少額です。週2時間を2年続けられるかで決めましょう',
          [
            { id: 'open', label: '自分で教室を開く', pros: ['地域とのつながりが広がる', '少額の謝礼'], cons: [`準備の費用 約${yenS(Math.round(30_000 * wi))}`, '週2時間・2年'], cost: yenS(Math.round(30_000 * wi)), need: Math.round(30_000 * wi), time: '週2時間・2年' },
            { id: 'help', label: '月に1回だけ手伝う', pros: ['負担が小さい'], cons: ['広がりは控えめ'] },
            { id: 'pass', label: 'いまは見送る', pros: ['時間もお金も使わない'], cons: [] },
          ], 'pass', 'important', 'heart', 30);
      }
    } else if (c.k === 'hobby' && c.st === 1) {
      const st = this.st!;
      if (st.hobby.kind) { c.ch = st.hobby.kind; c.st = 2; c.next = day; return; }
      A('趣味を一つ決める', `自由時間のうち趣味に${Math.round(st.hobby.h)}時間を使ってきました`, '何を続けるかを選ぶと、仲間や作品が育ちます', '長く続けると、展示・教室・地域活動につながります',
        '続けやすいものを選びましょう。費用は趣味の時間に応じて生活費に入ります',
        HOBBIES.slice(0, 4).map((h) => ({ id: h.id, label: h.name, pros: [`いつか${h.work}を開ける`], cons: [] })), HOBBIES[0].id, 'important', 'palette', 40);
    }
  }
  /** 判断カードの答え（期限切れは dflt）。お金は payCash／earnCash を通す */
  answer(id: number, choice: string, auto = false): Outcome {
    const st = this.st;
    const a = st?.ask.find((x) => x.id === id);
    if (!st || !a) return { ok: false, text: 'この案件はすでに対応済みです', tone: 'neu' };
    const ch = a.choices.find((x) => x.id === choice);
    if (!ch) return { ok: false, text: '選択肢が見つかりません', tone: 'neg' };
    if (!auto && ch.need && this.g.s.cash < ch.need) return { ok: false, text: '現金が足りません', tone: 'neg' };
    const day = this.g.day;
    st.ask = st.ask.filter((x) => x !== a);
    let text = `「${ch.label}」を選びました`;
    if (a.t === 'short') {
      if (choice === 'temp') { const r = this.startTemp(); text = r.ok ? r.text! : r.error!; }
      else text = choice === 'wait' ? '様子を見ます。未払いは次の支払日に現金から返します' : `「${ch.label}」：画面を開いて確かめましょう`;
    } else if (a.t === 'goal') text = choice === 'pick' ? '目標の画面で新しい目標を選べます' : 'いまの暮らしを続けます';
    else if (a.chain !== undefined) {
      const c = st.chains.find((x) => x.id === a.chain);
      if (c) text = this.chainChoose(c, choice, day, auto) || text;
    }
    if (this.r) st.rs = this.r.s;
    this.g.afterChange();
    return { ok: true, text: text + (auto ? '（期限切れ・自動）' : ''), tone: 'neu' };
  }
  private chainChoose(c: Chain, choice: string, day: number, auto: boolean): string {
    const st = this.st!, p = this.person(c.pid), nm = p ? `${p.name}さん` : '';
    const rec = (t: string) => c.rec.push({ d: day, t });
    if (c.st === 1) {
      c.ch = choice; c.st = 2;
      if (c.k === 'friend') {
        c.next = day + 120;
        if (choice === 'invest') {
          if (!this.g.payCash(c.amt ?? 0, 'lifeInv', `${nm}の店への出資`)) { c.ch = 'pass'; rec('出資を考えたが、現金が足りず見送った'); p && (p.bond -= 3); return '現金が足りず、見送りました'; }
          st.stake += c.amt ?? 0;
          rec(`${nm}の店に${man(c.amt ?? 0)}を出資した`); this.memo(p, day, '店に出資した'); if (p) p.bond = clamp(p.bond + 4, 0, 100);
          return `${man(c.amt ?? 0)}を出資しました（結果は半年後に分かり始めます）`;
        }
        if (choice === 'help') { this.commit(c, 4, 120, `${nm}の店の手伝い`, day); rec(`${nm}の店を週4時間手伝うことにした`); this.memo(p, day, '店を手伝うと約束した'); if (p) p.bond = clamp(p.bond + 6, 0, 100); return '週4時間、半年間手伝います（自由時間から使います）'; }
        rec(auto ? `${nm}の誘いに返事をしないまま、見送った` : `本業を優先して、${nm}の誘いを見送った`); if (p) p.bond = clamp(p.bond - 3, 0, 100);
        return '見送りました。関係は続きます';
      }
      if (c.k === 'promo') {
        c.next = day + 120;
        if (choice === 'push') { this.commit(c, 4, LIFE_DAYS_YEAR, '新しい役割', day); rec('昇進後、新しい役割に集中すると決めた'); return '週4時間を新しい役割に使います'; }
        if (choice === 'mentor') { this.commit(c, 2, LIFE_DAYS_YEAR, '部下の育成', day); const jr = this.addPerson(day, 'junior', '昇進して部下になった', 30); c.n = { ...c.n, jr: jr.id }; rec(`部下の${jr.name}さんを育てる時間をとると決めた`); return `部下の${jr.name}さんを育てます（週2時間）`; }
        const dear = st.people.filter((x) => x.st !== 'gone' && x.kind !== 'rival' && x.kind !== 'junior').sort((a, b) => b.bond - a.bond)[0];
        if (dear) { c.pid = dear.id; this.memo(dear, day, '昇進しても、一緒に過ごす時間を守ると約束した'); }
        rec(`昇進しても、${dear ? `${dear.name}さんとの` : ''}私生活の約束を守ると決めた`);
        return '私生活の約束を守ります';
      }
      if (c.k === 'down') { c.next = day + 120; rec(`再出発の道として「${['learn', 'switch', 'self', 'rest'].includes(choice) ? ({ learn: '学び直し', switch: '転職活動', self: '自営', rest: '休養' } as Record<string, string>)[choice] : choice}」を選んだ`); if (choice === 'rest') this.g.career.restBreak?.(); return choice === 'rest' ? 'しばらく休みます' : '画面を開いて、最初の一歩を踏み出しましょう'; }
      if (c.k === 'promise') {
        if (choice === 'trip') { c.next = day + 120; rec(`${nm}と半年後に旅行する約束をした`); this.memo(p, day, '旅行の約束をした'); return `半年後に約${yenS(c.amt ?? 0)}が必要です。準備しておきましょう`; }
        if (choice === 'make') { c.next = day + LIFE_DAYS_YEAR; this.commit(c, 2, LIFE_DAYS_YEAR, `${nm}との共同制作`, day); rec(`${nm}と1年かけて一緒に何かをつくると約束した`); this.memo(p, day, '共同制作の約束をした'); return '週2時間、1年かけて一緒につくります'; }
        if (choice === 'live' && p) { const r = this.cohabit(p.id); c.next = day + LIFE_DAYS_YEAR; c.ok = p.rel === 'together'; rec(c.ok ? `${nm}と一緒に暮らし始めた` : `一緒に暮らす提案に「もう少し先に」と返事があった`); if (c.ok) st.marks.promise = day; return r.ok ? r.text! : r.error!; }
        c.st = 9; c.end = 'none'; rec('いまは約束しなかった'); if (p) p.bond = clamp(p.bond - 2, 0, 100); return 'いまは約束しません';
      }
      if (c.k === 'firm') {
        c.next = day + LIFE_DAYS_YEAR;
        if (choice === 'heir') { this.commit(c, 3, LIFE_DAYS_YEAR * 2, '後継者の育成', day); const h = this.addPerson(day, 'junior', '後継者の候補', 35); c.pid = h.id; rec(`後継者の候補として${h.name}さんを育て始めた`); return `${h.name}さんを後継者として育てます（週3時間）`; }
        rec(choice === 'sell' ? '会社の売却を検討し始めた' : '自分で経営を続けると決めた');
        return choice === 'sell' ? '会社の画面で、売却の条件を確かめましょう（自動では売りません）' : '経営を続けます';
      }
      if (c.k === 'kid') {
        const v = c.n?.v;
        if (choice === 'pass') { c.st = 9; c.end = 'none'; rec(v === 1 ? `${nm}の相談に、いまは手伝えないと伝えた` : 'いまは見送った'); if (p && v === 1) p.bond = clamp(p.bond - 3, 0, 100); return '見送りました'; }
        if (v === 1) { c.next = day + LIFE_DAYS_YEAR; if (choice === 'join') { this.commit(c, 3, LIFE_DAYS_YEAR, `${nm}の試作の手伝い`, day); if (p) p.bond = clamp(p.bond + 6, 0, 100); } this.memo(p, day, choice === 'join' ? '起業の試作を手伝うと約束した' : '起業の相談に乗った'); rec(choice === 'join' ? `小学校の友達の${nm}の起業を、週3時間手伝うことにした` : `小学校の友達の${nm}の起業の相談に乗った`); return choice === 'join' ? '週3時間、1年間手伝います' : '相談に乗りました'; }
        if (v === 2) { c.next = day + LIFE_DAYS_YEAR; this.commit(c, 3, LIFE_DAYS_YEAR, '図書館での独学', day); rec(`子どもの頃の独学の習慣で、${choice === 'it' ? 'IT' : '会計・お金'}の本を読み始めた`); return '週3時間、1年かけて学びます'; }
        if (choice === 'open') { const cost = c.amt = Math.round(30_000 * this.wageIdx()); if (!this.g.payCash(cost, 'life', '地域の教室の準備')) { c.st = 9; c.end = 'none'; rec('教室を開こうとしたが、準備の費用が足りず見送った'); return '現金が足りず、見送りました'; } this.commit(c, 2, LIFE_DAYS_YEAR * 2, '地域の教室', day); }
        c.next = day + LIFE_DAYS_YEAR * 2;
        rec(choice === 'open' ? '地域で小さな教室を開いた' : '地域の教室を月に1回手伝い始めた'); this.memo(p, day, choice === 'open' ? '地域で教室を開いた' : '地域の教室を手伝い始めた');
        return choice === 'open' ? '教室を開きました（週2時間）' : '月に1回手伝います';
      }
      if (c.k === 'hobby') { st.hobby.kind = choice; c.next = day; rec(`趣味として「${HOBBY_MAP[choice]?.name ?? choice}」を続けると決めた`); return `「${HOBBY_MAP[choice]?.name}」を続けます`; }
    }
    if (c.st === 2) {
      c.ch2 = choice; c.st = 3;
      if (c.k === 'hobby') {
        c.next = day + LIFE_DAYS_YEAR * 2;
        const H = HOBBY_MAP[st.hobby.kind ?? 'photo'];
        if (choice === 'show') { const cost = Math.round(50_000 * this.wageIdx()); if (!this.g.payCash(cost, 'life', `${H.work}の準備`)) { c.ch2 = 'keep'; rec('展示を考えたが、費用が足りずマイペースで続けた'); return '費用が足りず、マイペースで続けます'; } rec(`${H.work}を開く準備を始めた`); return `${H.work}の準備を始めました`; }
        if (choice === 'teach') { this.commit(c, 2, LIFE_DAYS_YEAR * 2, '教室の手伝い', day); rec('地域の教室を手伝い始めた'); return '週2時間、教室を手伝います'; }
        rec('マイペースで続けることにした'); return 'マイペースで続けます';
      }
      if (c.k === 'firm') {
        c.next = day + LIFE_DAYS_YEAR * 3;
        const f = this.g.firm.firm(this.fidOf(c) ?? '');
        if (choice === 'hand' && f) { const r = this.g.firm.setDelegated(f, true); if (!r.ok) { c.ch2 = 'keep'; rec('経営を任せようとしたが、社長かCOOがいなかった'); return r.error ?? '任せられませんでした'; } rec('日常の経営を任せた'); this.log(day, `会社「${f.name}」の日常の経営を任せ、時間を取り戻した`, 'work', 'gold'); return '日常の経営を任せました（会社の画面でいつでも戻せます）'; }
        rec('もうしばらく自分で経営を続けることにした'); return '自分で続けます';
      }
    }
    return '';
  }
  /** 段階が進む日（判断の後の「後日の変化」と「結末」） */
  private stepChains(day: number) {
    const st = this.st!;
    for (const c of st.chains) {
      if (c.st >= 9 || c.next > day || st.ask.some((a) => a.chain === c.id)) continue;
      if (c.st === 1) continue;
      if (c.st === 2) this.stage2(c, day);
      else if (c.st === 3) this.stage3(c, day);
    }
  }
  private stage2(c: Chain, day: number) {
    const st = this.st!, p = this.person(c.pid), nm = p ? `${p.name}さん` : '';
    const rec = (t: string) => c.rec.push({ d: day, t });
    const econ = this.g.s.economy.state;
    if (c.k === 'friend') {
      const pOk = 0.45 + (c.ch === 'help' ? 0.15 : 0) + (c.ch === 'invest' ? 0.1 : 0) + (econ === 'boom' ? 0.1 : econ === 'crisis' || econ === 'recession' ? -0.15 : 0);
      c.ok = this.rnd() < pOk;
      if (c.ch === 'invest' && !c.ok) { const loss = Math.round(st.stake * 0.5); st.stake -= loss; c.n = { ...c.n, loss }; }
      rec(c.ok ? `${nm}の店は軌道に乗り始めた` : `${nm}の店は客足が伸びず苦戦している`);
      this.memo(p, day, c.ok ? '店が軌道に乗った' : '店が苦戦している');
      this.log(day, c.ok ? `${nm}の店が軌道に乗った` : `${nm}の店が苦戦している`, 'chain', c.ok ? 'pos' : 'neg');
      c.st = 3; c.next = day + LIFE_DAYS_YEAR * (2 + Math.floor(this.rnd() * 2));
      return;
    }
    if (c.k === 'promo') {
      const t = c.ch === 'push' ? '新しい役割で仕事の幅が広がったが、自由時間は減った' : c.ch === 'mentor' ? '部下と過ごす時間が増え、チームがまとまってきた' : '忙しくなったが、大切な人との時間は守れている';
      rec(t); this.log(day, t, 'chain');
      if (c.ch === 'keep' && p) { p.bond = clamp(p.bond + 5, 0, 100); this.memo(p, day, '忙しい中でも時間をつくってくれた'); }
      if (c.ch === 'mentor') { const jr = this.person(c.n?.jr); if (jr) jr.bond = clamp(jr.bond + 10, 0, 100); }
      c.st = 3; c.next = day + LIFE_DAYS_YEAR * 2; return;
    }
    if (c.k === 'down') {
      const g = this.g, working = !!g.career.st.job || g.career.st.mode === 'freelance' || !!g.solo?.st.biz.length || !!g.firm?.active().length || !!st.temp;
      c.ok = working;
      if (working) { rec('新しい働き方が見え始めた'); this.log(day, '再出発の道が見え始めた', 'chain', 'pos'); }
      else {
        const f = st.people.filter((x) => x.st !== 'gone' && x.kind !== 'rival').sort((a, b) => b.bond - a.bond)[0];
        rec(f ? `${f.name}さんが短期の仕事を紹介してくれた` : '短期の仕事の募集を見つけた');
        if (f) { this.memo(f, day, '仕事を紹介してくれた'); f.bond = clamp(f.bond + 4, 0, 100); }
        this.addAsk({ t: 'chain', chain: c.id, title: '短期の仕事の紹介', icon: 'briefcase', sev: 'important', d: day, until: day + 20, dflt: 'no', why: f ? `${f.name}さんが、短期の仕事を紹介してくれました` : '短期の仕事の募集がありました', now: `手元の現金 ${yenS(g.s.cash)}`, impact: '費用はかかりません。平日の6時間を使い、日払いで収入が入ります',
          advice: '収入の道を一つ確保しながら、求人への応募や学び直しを続けましょう',
          choices: [{ id: 'yes', label: '引き受ける', pros: ['費用ゼロで収入が入る'], cons: ['平日6時間・60日'], time: '平日6時間・60日', noJob: true }, { id: 'no', label: '断る', pros: ['時間を自分の準備に使える'], cons: ['収入は増えない'] }] });
      }
      c.st = 3; c.next = day + Math.round(LIFE_DAYS_YEAR * 1.5); return;
    }
    if (c.k === 'promise') {
      if (c.ch === 'trip') {
        const cost = c.amt ?? 0;
        if (this.g.s.cash >= cost + this.bill().total && this.g.payCash(cost, 'life', `${nm}との旅行`)) { c.ok = true; c.end = 'kept'; st.marks.promise = day; rec(`約束どおり${nm}と旅行した`); this.memo(p, day, '一緒に旅行した'); if (p) p.bond = clamp(p.bond + 12, 0, 100); this.log(day, `${nm}と約束の旅行に行った`, 'people', 'gold'); }
        else if (!c.n?.delay) { c.n = { ...c.n, delay: 1 }; c.next = day + 120; rec('費用が足りず、旅行を延期した'); this.memo(p, day, '旅行を延期した'); if (p) p.bond = clamp(p.bond - 4, 0, 100); this.log(day, `${nm}との旅行を延期した`, 'people', 'neg'); return; }
        else { const alt = Math.round(30_000 * this.wageIdx()); this.g.payCash(Math.min(alt, Math.floor(this.g.s.cash)), 'life', `${nm}と近場で過ごす`); c.ok = true; c.end = 'alt'; st.marks.promise = day; rec('遠出はできなかったが、近場で過ごして約束を形を変えて果たした'); this.memo(p, day, '近場で一緒に過ごした'); if (p) p.bond = clamp(p.bond + 6, 0, 100); this.log(day, `${nm}との約束を、形を変えて果たした`, 'people', 'pos'); }
      } else if (c.ch === 'make') {
        c.ok = (st.health >= 35); c.end = c.ok ? 'kept' : 'alt'; st.marks.promise = day;
        rec(c.ok ? `${nm}との共同制作が完成した` : '体調を崩して予定どおりにはいかなかったが、小さな形で完成させた');
        this.memo(p, day, '一緒につくったものが完成した'); if (p) p.bond = clamp(p.bond + (c.ok ? 10 : 5), 0, 100);
        this.log(day, `${nm}との共同制作が完成した`, 'people', 'gold');
      } else if (c.ch === 'live') { c.end = c.ok ? 'kept' : 'later'; if (c.ok && p) p.bond = clamp(p.bond + 5, 0, 100); rec(c.ok ? '一緒に暮らす日々が続いている' : '同居の話は、もう少し先にすることにした'); }
      c.st = 3; c.next = day + LIFE_DAYS_YEAR * (1 + Math.floor(this.rnd() * 3)); return;
    }
    if (c.k === 'firm') {
      const f = this.g.firm.firm(this.fidOf(c) ?? '');
      if (!f || f.state !== 'active') { rec('会社はすでに手を離れている'); c.st = 3; c.next = day; return; }
      if (c.ch === 'heir') {
        const h = this.person(c.pid); if (h) h.bond = clamp(h.bond + 15, 0, 100);
        const can = f.mgrs.some((x) => x.role === 'ceo' || x.role === 'coo');
        this.addAsk({ t: 'chain', chain: c.id, title: `${h?.name ?? '後継者'}さんに経営を任せるか`, icon: 'factory', sev: 'important', d: day, until: day + 40, dflt: 'keep', why: '後継者が育ってきました', now: can ? '社長かCOOがいるので、日常の経営を任せられます' : '日常の経営を任せるには、会社の画面で社長かCOOを採用します', impact: '任せると時間を取り戻せます。方針は会社の画面でいつでも戻せます',
          advice: '任せた後も、大きな判断は会社の画面で確かめましょう',
          choices: [{ id: 'hand', label: '日常の経営を任せる', pros: ['自由な時間が増える'], cons: ['細かな方針は任せることになる'], risk: can ? undefined : '社長かCOOの採用が必要' }, { id: 'keep', label: 'もうしばらく自分で続ける', pros: ['方針を自分で決め続ける'], cons: ['時間の負担は変わらない'] }] });
        rec(`後継者の${h?.name ?? ''}さんが育ってきた`); return;
      }
      rec(c.ch === 'sell' ? (f.state === 'active' ? '売却の話は進んでいない' : '会社は売却された') : `会社「${f.name}」の経営を続けている`);
      c.st = 3; c.next = day + LIFE_DAYS_YEAR * 2; return;
    }
    if (c.k === 'kid') {
      const v = c.n?.v;
      if (v === 1) {
        c.ok = this.rnd() < 0.45 + (c.ch === 'join' ? 0.2 : 0) + (econ === 'boom' ? 0.1 : econ === 'crisis' || econ === 'recession' ? -0.1 : 0);
        rec(c.ok ? `${nm}の試作品が形になり、最初の注文が入った` : `${nm}の試作は思うように進まず、作り直すことになった`);
        this.memo(p, day, c.ok ? '試作品が形になった' : '試作をやり直すことになった');
        this.log(day, c.ok ? `小学校の友達の${nm}の試作品が形になった` : `${nm}の試作は作り直しになった`, 'chain', c.ok ? 'pos' : 'neu');
        c.st = 3; c.next = day + LIFE_DAYS_YEAR * 2; return;
      }
      if (v === 2) {
        const ids = (c.ch === 'it' ? ['itbasic', 'prog'] : ['accounting', 'finance']) as SkillId[];
        const cr = this.g.career;
        for (const id of ids) { const L = Math.min(100, cr.level(id) + 6); cr.st.xp[id] = Math.max(cr.st.xp[id] ?? 0, xpAt(L)); }
        const t = `図書館での1年の独学で、${c.ch === 'it' ? 'IT' : '会計・お金'}のスキルが伸び、資格の勉強がしやすくなった`;
        c.st = 9; c.end = 'kept'; c.ok = true; rec(t); this.log(day, t, 'chain', 'gold'); return;
      }
      c.ok = c.ch === 'open' ? this.rnd() < 0.7 : this.rnd() < 0.5;
      const t = c.ok ? (c.ch === 'open' ? '教室は地域の行事になり、毎週子どもたちが集まるようになった' : '手伝っていた教室が続き、子どもたちに顔を覚えてもらった') : '参加者が少なく、教室は季節ごとの集まりに形を変えた';
      c.st = 9; c.end = c.ok ? (c.ch === 'open' ? 'collab' : 'kept') : 'alt';
      if (c.ok && c.ch === 'open') c.n = { ...c.n, pay: Math.round(10_000 * this.wageIdx()), until: day + LIFE_DAYS_YEAR * 2 };
      st.local.h += 40; if (p) { p.bond = clamp(p.bond + 6, 0, 100); this.memo(p, day, '教室のことを喜んでくれた'); }
      rec(t); this.log(day, t, 'chain', c.ok ? 'gold' : 'neu');
      if (c.ok && st.people.filter((x) => x.st !== 'gone').length < 14) this.addPerson(day, 'junior', '地域の教室に通っていた子', 30);
      return;
    }
    if (c.k === 'hobby') {
      if (st.hobby.h < HOBBY_STAGE_H[2]) { c.next = day + LIFE_DAYS_MONTH * 3; return; }
      const H = HOBBY_MAP[st.hobby.kind ?? 'photo'];
      const mate = st.people.filter((x) => x.st !== 'gone').length < 12 ? this.addPerson(day, 'friend', `${H.name}の仲間`, 35) : undefined;
      st.hobby.stage = Math.max(st.hobby.stage, 2);
      rec(`${H.name}を続けるうちに${mate ? `${mate.name}さんという` : ''}仲間ができた`);
      const cost = Math.round(50_000 * this.wageIdx());
      this.addAsk({ t: 'chain', chain: c.id, title: `${H.name}をこれからどう楽しむか`, icon: 'palette', sev: 'important', d: day, until: day + 40, dflt: 'keep', why: `${H.name}に${Math.round(st.hobby.h)}時間を使い、仲間もできました`, now: '人に見せる・教える・マイペースで続ける、の3つの道があります', impact: '費用・時間・つながりの広がり方が変わります（2年後に結果）',
        advice: '自由時間と費用に無理がない道を選びましょう',
        choices: [
          { id: 'show', label: `${H.work}を開く準備をする`, pros: ['作品を多くの人に見てもらえる'], cons: [`費用 約${yenS(cost)}`], cost: yenS(cost), need: cost },
          { id: 'teach', label: '地域の教室を手伝う', pros: ['教える側になり、後輩ができる', '少額の謝礼'], cons: ['週2時間を2年'], time: '週2時間・2年' },
          { id: 'keep', label: 'マイペースで続ける', pros: ['費用も約束もない'], cons: ['広がりは控えめ'] },
        ] });
      return;
    }
  }
  private stage3(c: Chain, day: number) {
    const st = this.st!, p = this.person(c.pid), nm = p ? `${p.name}さん` : '';
    const rec = (t: string) => c.rec.push({ d: day, t });
    const done = (end: string, t: string, tone: LogEntry['tone'] = 'pos') => { c.end = end; c.st = 9; rec(t); this.log(day, t, 'chain', tone); };
    const wi = this.wageIdx();
    if (c.k === 'kid') {
      if (c.ok && c.ch === 'join') { done('collab', `${nm}の会社が小さく動き出し、試作を手伝った縁で仕事を頼まれるようになった`, 'gold'); c.n = { ...c.n, pay: Math.round(20_000 * wi), until: day + LIFE_DAYS_YEAR }; if (p) p.bond = clamp(p.bond + 10, 0, 100); this.memo(p, day, '会社が動き出した'); }
      else if (c.ok) { done('kept', `${nm}の会社が動き出し、相談に乗ったお礼の便りが届いた`); if (p) p.bond = clamp(p.bond + 4, 0, 100); }
      else { done('alt', `${nm}は会社をたたみ、別の仕事を始めた。子どもの頃の話をして励ました`, 'neu'); if (p) p.bond = clamp(p.bond + 3, 0, 100); }
      this.memo(p, day, '子どもの頃の秘密基地の話をした');
      return;
    }
    if (c.k === 'friend') {
      if (c.ch === 'help' && c.ok) { done('collab', `数年後、${nm}から共同企画に誘われ、手伝った経験が収入につながった`, 'gold'); this.commit(c, 2, LIFE_DAYS_YEAR, `${nm}との共同企画`, day); c.n = { ...c.n, pay: Math.round(20_000 * wi), until: day + LIFE_DAYS_YEAR }; if (p) p.bond = clamp(p.bond + 10, 0, 100); this.memo(p, day, '共同企画を一緒に始めた'); }
      else if (c.ch === 'invest' && c.ok) { const back = Math.round(st.stake * 2); st.stake = 0; this.g.earnCash(back, 'lifeInv', `${nm}の店からの返礼（出資の返還と利益）`); done('return', `${nm}の店が成功し、出資が${man(back)}になって返ってきた`, 'gold'); if (p) p.bond = clamp(p.bond + 6, 0, 100); }
      else if (c.ch === 'invest') { const back = Math.round(st.stake * 0.6); st.stake = 0; if (back > 0) this.g.earnCash(back, 'lifeInv', `${nm}の店の整理に伴う返還`); done('loss', `${nm}の店は閉じることになり、出資は${man(back)}だけ戻った`, 'neg'); }
      else if (c.ch === 'help') { done('retry', `店は閉じたが、${nm}は手伝ってくれたことを覚えていて、再挑戦の相談に来た`); if (p) p.bond = clamp(p.bond + 8, 0, 100); this.memo(p, day, '再挑戦の相談をされた'); }
      else { done('reunion', `しばらく疎遠だった${nm}と、ひさしぶりに再会した`); if (p) { p.bond = clamp(p.bond + 6, 0, 100); p.st = undefined; this.memo(p, day, 'ひさしぶりに再会した'); } }
      return;
    }
    if (c.k === 'promo') {
      const still = !!this.g.career.st.job;
      if (c.ch === 'mentor') { const jr = this.person(c.n?.jr); if (jr) { jr.bond = clamp(jr.bond + 15, 0, 100); this.memo(jr, day, '一人前になった'); } done('grow', `育てた部下の${jr?.name ?? ''}さんが一人前になり、チームを支えている`, 'gold'); }
      else if (c.ch === 'push') { done(still ? 'wide' : 'change', still ? '新しい役割で築いた人脈が、仕事の選択肢を広げた' : '職場は変わったが、役割で身につけた経験は残っている'); if (still && st.people.filter((x) => x.st !== 'gone').length < 12) this.addPerson(day, 'colleague', '取引先で知り合った', 35); }
      else { done('kept', `昇進しても守った${nm}との約束が、いまも続く関係になった`, 'gold'); if (p) p.bond = clamp(p.bond + 10, 0, 100); st.marks.promise = day; }
      return;
    }
    if (c.k === 'down') {
      const g = this.g, working = !!g.career.st.job || g.career.st.mode === 'freelance' || !!g.solo?.st.biz.length || !!g.firm?.active().length;
      if (working) { done('newway', `苦しい時期を越えて、${g.career.st.job ? `${g.career.st.job.name}で` : g.solo?.st.biz.length ? '自営で' : '新しい形で'}働いている`, 'gold'); st.marks.recover = day; }
      else done('slow', 'まだ道を探している。それでも、支えてくれる人がいる', 'neu');
      return;
    }
    if (c.k === 'promise') {
      if (c.end === 'later' || !c.ok) { done(c.end ?? 'later', `${nm}との約束は先送りになったが、話し合える関係は続いている`, 'neu'); return; }
      done(c.end ?? 'kept', `何年たっても、${nm}とあの約束の話をする`, 'pos');
      if (p) { p.bond = clamp(p.bond + 4, 0, 100); this.memo(p, day, 'あの約束の話をした'); }
      return;
    }
    if (c.k === 'firm') {
      const f = this.g.firm.firm(this.fidOf(c) ?? '');
      if (!f || f.state !== 'active') { done('sold', '会社はあなたの手を離れ、別の担い手のもとで続いている（数年後の報告）'); return; }
      if (f.delegated) { done('handed', `会社「${f.name}」は任せた経営陣のもとで続き、あなたは自分の時間を取り戻した`, 'gold'); const h = this.person(c.pid); if (h) h.bond = clamp(h.bond + 10, 0, 100); st.marks.junior = day; return; }
      done('kept', `会社「${f.name}」の経営を、いまも自分で続けている`); return;
    }
    if (c.k === 'hobby') {
      const H = HOBBY_MAP[st.hobby.kind ?? 'photo'];
      if (c.ch2 === 'show') { st.hobby.stage = 3; st.marks.hobby3 = day; done('show', `${H.work}を開き、多くの人に作品を見てもらった`, 'gold'); }
      else if (c.ch2 === 'teach') { st.hobby.stage = 3; st.marks.hobby3 = day; const s = this.addPerson(day, 'junior', `${H.name}の教室の生徒`, 45); this.g.earnCash(Math.round(30_000 * wi), 'side', `${H.name}の教室の謝礼`); done('teach', `${H.name}を教える側になり、生徒の${s.name}さんができた`, 'gold'); }
      else done('keep', `${H.name}はいまも暮らしの楽しみとして続いている`);
      return;
    }
  }
  /** 共同企画の報酬（月末）。時間で手伝った友人の店が成功したときの結末 */
  private collabPay(day: number) {
    const st = this.st!;
    for (const c of st.chains) if ((c.k === 'friend' || c.k === 'kid') && c.end === 'collab' && c.n?.pay && (c.n.until ?? 0) > day) this.g.earnCash(c.n.pay, 'side', c.k === 'kid' && c.n.v === 3 ? '地域の教室の謝礼' : c.k === 'kid' ? '友人の会社の仕事の報酬' : '友人との共同企画の報酬');
  }

  private addAsk(a: Omit<Ask, 'id'>) {
    const st = this.st!;
    st.ask.push({ ...a, id: st.nid++ });
    if (a.sev === 'major') this.h.notify(a.title, 'neg');
  }
  /** 判断カード（既存の判断の画面に出す） */
  cards(): Decision[] {
    const st = this.st;
    if (!this.on || !st || st.done) return [];
    return st.ask.map((a) => ({
      key: `lf:${a.id}`, cat: 'life', sev: a.sev, icon: a.icon, title: a.title, day: a.d, why: a.why, now: a.now, impact: a.impact, advice: a.advice,
      go: a.t === 'short' ? { path: '/life/money', label: '家計を見る' } : a.t === 'goal' ? { path: '/life/goal', label: '目標を見る' } : { path: '/life', label: '人生の画面を見る' },
      choices: a.choices.map((c) => ({
        id: c.id, label: c.label, pros: [...c.pros, ...(c.time ? [`時間：${c.time}`] : [])], cons: c.cons, cost: c.cost, risk: c.risk,
        disabled: c.need && this.g.s.cash < c.need ? '現金が足りません' : c.noJob && this.g.career.st.job ? '勤務中は選べません' : undefined,
      })),
    }));
  }
  /** 判断カードの選択（decide.ts の resolveDecision から）。go の選択肢は記録してから画面を案内する */
  resolve(id: number, choice: string): Outcome {
    const a = this.st?.ask.find((x) => x.id === id);
    const ch = a?.choices.find((x) => x.id === choice);
    const r = this.answer(id, choice);
    if (a && a.chain !== undefined && a.t === 'chain' && choice === 'yes') { const s = this.startTemp(); if (s.ok) r.text = s.text!; }
    if (ch?.go) r.text += `（${ch.go === '/life/money' ? '家計' : '関係する'}の画面を開けます）`;
    return r;
  }

  log(d: number, t: string, k: LogEntry['k'], tone?: LogEntry['tone']) {
    const st = this.st!;
    st.log.push({ d, t, k, tone });
    if (st.log.length > 500) { const i = st.log.findIndex((x) => x.k !== 'goal' && x.k !== 'age' && x.k !== 'chain' && x.k !== 'kid'); st.log.splice(i >= 0 ? i : 0, 1); }
  }
  /** 次の節目（早送りの止まる先の候補）：連続イベントの次の段階・回答期限・支払日・誕生日・終わり */
  nextMilestone(day = this.g.day): { day: number; label: string } {
    const st = this.st!;
    const xs: { day: number; label: string }[] = [
      { day: this.nextBill(day), label: '生活費の支払日' },
      { day: this.nextBirthday(day), label: `${this.age(day) + 1}歳の誕生日` },
      { day: this.endDay(), label: '80歳の誕生日（人生の区切り）' },
    ];
    for (const c of st.chains) if (c.st < 9 && c.next > day) xs.push({ day: c.next, label: ({ friend: '友人の店のその後', promo: '昇進のその後', down: '再出発のその後', promise: '約束の日', firm: '会社の将来のその後', hobby: '趣味のその後' } as Record<ChainKind, string>)[c.k] });
    for (const a of st.ask) if (a.until > day) xs.push({ day: a.until, label: `回答期限：${a.title}` });
    const cal = this.g.extCalendar(day + 1, day + LIFE_DAYS_YEAR).filter((e) => e.important);
    for (const e of cal) xs.push({ day: e.day, label: e.label });
    return xs.filter((x) => x.day > day && x.day <= this.endDay()).sort((a, b) => a.day - b.day)[0] ?? { day: this.endDay(), label: '80歳' };
  }

  // ================= 終わり（80歳） =================
  private finish(day: number) {
    const st = this.st!;
    if (st.done) return;
    // 同じ日に出ていた人生の判断は「何もしない」側で閉じる（お金を動かす選択は自動では実行しない）
    st.ask = [];
    st.commits = [];
    st.temp = undefined;
    this.log(day, '80歳の誕生日。人生の区切りを迎えた', 'age', 'gold');
    st.done = buildResult(this.g, this, day);
    this.h.notify('80歳の誕生日を迎え、人生の記録が完成しました。振り返りの画面を開けます', 'gold');
  }

  // ================= Extension =================
  stepTick() {}
  assets() { const st = this.st; return st ? st.stake : 0; }
  /** 負債：生活費の未払いと、貸与型の奨学金の残り（どちらも1回だけ数える） */
  liabilities() { const st = this.st; return st ? st.arrears + (st.loan?.bal ?? 0) : 0; }
  calendar(from: number, to: number): CalEvent[] {
    const st = this.st;
    if (!this.on || !st || st.done) return [];
    const out: CalEvent[] = [];
    for (let d = this.nextBill(from - 1); d <= to; d += LIFE_DAYS_MONTH) out.push({ day: d, kind: 'career', label: '生活費の支払日', route: '/life/money' });
    const b = this.nextBirthday(from - 1);
    if (b >= from && b <= to) out.push({ day: b, kind: 'career', label: `${this.age(from - 1) + 1}歳の誕生日`, route: '/life', important: true });
    for (const c of st.chains) if (c.st < 9 && c.next >= from && c.next <= to) out.push({ day: c.next, kind: 'career', label: '人生の出来事の節目', route: '/life' });
    return out;
  }
  onLedger(cat: LedgerCat, amount: number) {
    const st = this.st;
    if (!st || !this.on || st.done) return;
    if (PASSIVE.includes(cat)) st.mon.passive += amount;
    if (SALARY.includes(cat) && amount > 0) st.mon.salary += amount;
  }
  /** 再開時・旧データ：今の状態の控えを作る（目標の判定の基準） */
  ensure() {
    const st = this.st;
    if (!st || !this.on) return;
    if (!st.snap.bestId) st.snap = this.snapNow();
  }
  // 画面用
  get kindName() { return KIND_NAME; }
}

/** 年齢の表示（人生モードのときだけ） */
export function ageLabel(g: Game): string | null { return g.life?.on ? `${g.life.age()}歳` : null; }
export type { LifeResult };
