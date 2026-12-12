// キャリアロードマップ（v26.4）のテスト：計画（前提条件・取得済みの省略・6ルート）、自動受講（二重受講・二重払いなし・資金不足で停止）、
// 目標の変更、セーブ・旧セーブの読み込み、経営者の実務経験の数え方、スキルの事業効果の上限
import { describe, expect, test } from 'vitest';
import { Game, newState, SAVE_VERSION } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { checksum, deserialize, serialize } from '../src/engine/save';
import { JOB_MAP } from '../src/engine/career/jobs';
import { SKILL_DEFS, levelOf, xpAt, type SkillId } from '../src/engine/career/skills';
import { COURSE_MAP } from '../src/engine/career/courses';
import { CERT_MAP, type CertId } from '../src/engine/career/certs';
import { ROAD_GOALS, ROUTE_KINDS } from '../src/engine/career/roadmap_data';
import { profOf, simCourse } from '../src/engine/career/roadmap';

const mk = (seed = 11, cash = 5e6) => { const g = new Game(newState('normal', seed), new SeededRng(1)); g.guardMs = 0; g.s.cash = cash; return g; };
const days = (g: Game, n: number) => { for (let i = 0; i < n * 8; i++) g.step(); };
const setLv = (g: Game, id: string, lv: number) => { g.career.st.xp[id] = xpAt(lv); };

describe('ルートの計算', () => {
  test('すべての目標で6種類のルートを作れ、同じ状態なら同じ結果になる（乱数を使わない）', () => {
    const g = mk();
    const rm = g.career.road;
    for (const goal of ROAD_GOALS) {
      const rs = rm.routes(goal.id);
      expect(rs.map((x) => x.kind)).toEqual(ROUTE_KINDS);
      for (const r of rs) {
        expect(r.cost).toBeGreaterThanOrEqual(0);
        expect(r.days).toBeGreaterThanOrEqual(0);
        expect(Number.isFinite(r.income)).toBe(true);
        // 年収は現実的な範囲（最大でも1億円未満）
        expect(r.income).toBeLessThan(1e8);
      }
    }
    const a = JSON.stringify(rm.route('it_eng', 'balance'));
    const b = JSON.stringify(g.career.road.route('it_eng', 'balance'));
    expect(a).toBe(b);
  });

  test('講座の順番は前提スキルを満たす（前の講座で伸ばしたスキルで次の講座の前提に届く）', () => {
    const g = mk();
    for (const goal of ['ai_eng', 'fund_mgr', 'cpa', 'exec', 'doctor', 'sec_eng']) {
      for (const kind of ROUTE_KINDS) {
        const r = g.career.road.route(goal, kind);
        const p = profOf(g.career);
        for (const s of r.steps) {
          if (s.kind === 'school') break; // 学校で伸びる分はここでは数えない
          if (s.kind !== 'course') continue;
          const cd = COURSE_MAP[s.ref];
          const th = kind === 'fast' || kind === 'save' ? 0.6 : 0.85;
          for (const [k, v] of Object.entries(cd.pre)) expect(levelOf(p.xp[k] ?? 0), `${goal}/${kind}：${cd.name} の前提 ${k}`).toBeGreaterThanOrEqual(Math.floor(v! * th) - 1);
          for (let i = 0; i < (s.rep ?? 1); i++) simCourse(p, cd, cd.hours, 1);
        }
      }
    }
  });

  test('取得済みのスキル・資格は省き、受講中の講座は進行中として先頭に置く', () => {
    const g = mk();
    const j = JOB_MAP.web_engineer;
    const before = g.career.road.route('it_eng', 'balance');
    expect(before.steps.some((s) => s.kind === 'course')).toBe(true);
    for (const [k, v] of Object.entries(j.skills)) setLv(g, k, v! + 5);
    const after = g.career.road.route('it_eng', 'balance');
    expect(after.steps.filter((s) => s.kind === 'course').length).toBe(0);
    expect(after.cost).toBeLessThan(before.cost + 1);
    // 資格：持っている資格は工程に出ない
    const g2 = mk();
    const fp = g2.career.road.route('fin_pro', 'balance');
    const certs = fp.steps.filter((s) => s.kind === 'cert').map((s) => s.ref as CertId);
    if (certs.length) {
      g2.career.st.certs.push({ id: certs[0], d: 0, until: null });
      const fp2 = g2.career.road.route('fin_pro', 'balance');
      expect(fp2.steps.some((s) => s.kind === 'cert' && s.ref === certs[0])).toBe(false);
    }
    // 受講中の講座
    const first = before.steps.find((s) => s.kind === 'course')!;
    const g3 = mk();
    expect(g3.career.enroll(first.ref).ok).toBe(true);
    const r3 = g3.career.road.route('it_eng', 'balance');
    expect(r3.steps[0].ref).toBe(first.ref);
    expect(r3.steps[0].active).toBe(true);
    // 同じ講座をもう一度受ける工程は、受講中の工程より後ろにだけ置く
    const idx = r3.steps.findIndex((s) => s.ref === first.ref && !s.active);
    expect(idx === -1 || idx > 0).toBe(true);
  });

  test('節約ルートは費用が最も少ないルートのひとつ、最短ルートは期間が節約ルート以下', () => {
    const g = mk();
    for (const goal of ['it_eng', 'net_eng', 'fin_pro', 'mkt', 'logi']) {
      const rs = g.career.road.routes(goal);
      const by = Object.fromEntries(rs.map((x) => [x.kind, x]));
      expect(by.save.cost, goal).toBeLessThanOrEqual(Math.min(...rs.map((x) => x.cost)) * 1.05 + 1);
      expect(by.fast.days, goal).toBeLessThanOrEqual(by.save.days + 1);
    }
  });

  test('目的の目標（年収1,000万円など）は具体的な職業に置き換わり、どの職業も目標にできる', () => {
    const g = mk();
    const rm = g.career.road;
    expect(rm.resolve('p_10m')).toBeTruthy();
    expect(rm.resolve('p_stable')).toBeTruthy();
    expect(rm.route('job:sre', 'balance').job).toBe('sre');
  });
});

describe('自動受講', () => {
  test('前提を満たした講座を自動で始め、受講料は1回だけ払い、同じ講座を二重に受講しない', () => {
    const g = mk(11, 8e6);
    const c = g.career;
    expect(c.road.start('it_eng', 'balance', { auto: true, template: true }).ok).toBe(true);
    expect(c.st.courses.length).toBeGreaterThan(0);
    const maxId = () => (g.s.ledger ?? []).reduce((a, e) => Math.max(a, e.id), 0);
    let lastId = maxId();
    let cash = g.s.cash;
    let enrolls = 0;
    const seen = new Set<string>();
    for (let d = 0; d < 200; d++) {
      const had = new Set(c.st.courses.map((e) => e.id));
      days(g, 1);
      // 同じ講座を同時に2回受講していない
      const ids = c.st.courses.map((e) => e.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids.length).toBeLessThanOrEqual(3);
      // 現金の変化＝取引履歴の合計（二重払いなし）
      const fresh = (g.s.ledger ?? []).filter((e) => e.id > lastId);
      const sum = fresh.reduce((a, e) => a + e.amount, 0);
      expect(g.s.cash - cash).toBeCloseTo(sum, 0);
      for (const e of fresh) if (e.label.includes('ロードマップ・自動')) enrolls++;
      for (const id of ids) if (!had.has(id)) seen.add(`${id}@${d}`);
      lastId = maxId();
      cash = g.s.cash;
    }
    // 有料の講座の自動受講の記録の数は、新しく始めた講座の数を超えない
    expect(enrolls).toBeLessThanOrEqual(seen.size);
    expect(c.road.st.hist.length).toBeGreaterThan(0);
  });

  test('資金が足りないと止まり、理由を示す。資金が戻ると自動で再開する', () => {
    const g = mk(11, 5e6);
    const c = g.career;
    // 現金0で始める：無料の講座は始められ、有料の講座の手前で止まる
    g.s.cash = 0;
    expect(c.road.start('mkt', 'balance', { auto: true }).ok).toBe(true);
    const paidNow = c.st.courses.filter((e) => c.courseFee(COURSE_MAP[e.id]) > 0);
    expect(paidNow.length).toBe(0);
    expect(c.road.st.hold).toBeTruthy();
    expect(g.s.cash).toBeGreaterThanOrEqual(0);
    // 無料の講座を外して受講枠を空け、資金を戻すと有料の講座を始める
    for (const e of [...c.st.courses]) c.dropCourse(e.id);
    g.s.cash = 8e6;
    days(g, 1);
    expect(c.road.st.hold).toBeNull();
    expect(c.st.courses.some((e) => c.courseFee(COURSE_MAP[e.id]) > 0)).toBe(true);
  });

  test('一時停止中は新しい講座を始めず、再開で続きから進む。中止しても修了の記録は残る', () => {
    const g = mk(11, 8e6);
    const c = g.career;
    c.road.start('net_eng', 'balance', { auto: true });
    for (const e of [...c.st.courses]) c.dropCourse(e.id);
    c.road.pause();
    days(g, 3);
    expect(c.st.courses.length).toBe(0);
    c.road.resume();
    expect(c.st.courses.length).toBeGreaterThan(0);
    days(g, 60);
    const done = c.st.done.length;
    c.road.stop();
    expect(c.road.st.goal).toBeNull();
    expect(c.st.done.length).toBe(done);
    days(g, 3);
    expect(c.road.st.hist.length).toBeGreaterThan(0);
  });

  test('目標を変えても修了した講座・受講中の講座・記録は消えない。目標は自動では変わらない', () => {
    const g = mk(11, 8e6);
    const c = g.career;
    c.road.start('it_eng', 'balance', { auto: true });
    days(g, 40);
    const done = c.st.done.length, courses = c.st.courses.map((e) => e.id).join(), hist = c.road.st.hist.length;
    c.road.start('mkt', 'save', { auto: false });
    expect(c.road.st.goal).toBe('mkt');
    expect(c.st.done.length).toBe(done);
    expect(c.st.courses.map((e) => e.id).join()).toBe(courses);
    expect(c.road.st.hist.length).toBe(hist);
    // 景気が悪くなっても、職を失っても、目標は変わらない（提案だけ）
    const wx = g.wx.country('mizuho'); wx.phase = 'crisis'; wx.unemp = wx.nairu + 4;
    days(g, 40);
    expect(c.road.st.goal).toBe('mkt');
  });

  test('資格試験の申込は確認してから（自動では申し込まない）', () => {
    const g = mk(11, 8e6);
    const c = g.career;
    c.road.start('fin_pro', 'fast', { auto: true, template: true });
    for (let i = 0; i < 400 && !c.road.st.ask; i++) days(g, 1);
    const ask = c.road.st.ask;
    if (ask?.kind === 'cert') {
      expect(c.st.exams.some((e) => e.id === ask.ref)).toBe(false);
      expect(c.road.askText()!.title).toContain('受験');
      expect(c.road.confirmAsk().ok).toBe(true);
      expect(c.st.exams.some((e) => e.id === ask.ref)).toBe(true);
    } else expect(ask === null || ['cert', 'school', 'enroll', 'job', 'biz'].includes(ask.kind)).toBe(true);
  });
});

describe('セーブ', () => {
  test('保存と読み込みでロードマップの状態が保たれる', () => {
    const g = mk(11, 8e6);
    g.career.road.start('it_eng', 'work', { auto: true });
    days(g, 5);
    const st = deserialize(serialize(g.s));
    const g2 = new Game(st);
    expect(g2.career.road.st.goal).toBe('it_eng');
    expect(g2.career.road.st.strat).toBe('work');
    expect(g2.career.road.st.auto).toBe(true);
    expect(g2.career.road.st.hist.length).toBe(g.career.road.st.hist.length);
  });

  test('旧セーブ（v31）を読み込むと、ほかの値はそのままで空のロードマップが加わる', () => {
    const g0 = new Game(newState('normal', 31));
    days(g0, 2);
    const d = deserialize(serialize(g0.s)) as any;
    delete d.career.road;
    d.version = 31;
    const raw = JSON.stringify(d);
    const text = JSON.stringify({ app: 'kabu-casino', version: 31, savedAt: Date.now(), checksum: checksum(raw), data: '@@' }).replace('"@@"', raw);
    const st = deserialize(text);
    expect(st.version).toBe(SAVE_VERSION);
    expect(SAVE_VERSION).toBeGreaterThanOrEqual(32);
    const g = new Game(st);
    expect(g.s.cash).toBe(d.cash);
    expect(g.career.road.st.goal).toBeNull();
    expect(g.career.road.st.auto).toBe(false);
    expect(g.career.st.courses).toEqual(d.career.courses);
    days(g, 2);
  });
});

describe('既存の仕組みとのつながり', () => {
  test('経営者の職業は、どの分野の実務経験も数える（以前は「経営」分野だけで条件を満たせなかった）', () => {
    const g = mk();
    const c = g.career;
    const ceo = JOB_MAP.ceo;
    for (const [k, v] of Object.entries(ceo.skills)) setLv(g, k, v! + 10);
    for (const x of ceo.certs ?? []) c.st.certs.push({ id: x, d: 0, until: null });
    c.st.exp.it = 240 * 30;
    c.st.exp.mgmt = 240 * 30;
    const ck = c.check(ceo);
    expect(ck.blocks.some((b) => b.includes('実務経験'))).toBe(false);
  });

  test('スキルの事業効果には上限がある（会社の固定費は最大4%減、個人事業は最大8%増）', () => {
    const g = mk();
    const c = g.career;
    expect(c.firmCostMult()).toBe(1);
    expect(c.soloMult()).toBe(1);
    for (const s of SKILL_DEFS) setLv(g, s.id as SkillId, 100);
    expect(c.firmCostMult()).toBeGreaterThanOrEqual(0.96 - 1e-9);
    expect(c.firmCostMult()).toBeLessThan(1);
    expect(c.soloMult()).toBeLessThanOrEqual(1.08 + 1e-9);
    expect(c.soloMult()).toBeGreaterThan(1);
  });

  test('資格の定義はすべて存在する（ロードマップの目標が参照する資格）', () => {
    for (const goal of ROAD_GOALS) for (const x of goal.certs ?? []) expect(CERT_MAP[x]).toBeTruthy();
    for (const goal of ROAD_GOALS) if (goal.job) expect(JOB_MAP[goal.job], goal.id).toBeTruthy();
  });
});
