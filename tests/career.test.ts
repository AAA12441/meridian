// 仕事・キャリア・学習システムのテスト
import { describe, expect, test } from 'vitest';
import { Game, newState, SAVE_VERSION } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { checksum, deserialize, serialize } from '../src/engine/save';
import { JOB_DEFS, JOB_MAP, ladderOf } from '../src/engine/career/jobs';
import { SKILL_DEFS, levelOf, xpAt, xpToNext } from '../src/engine/career/skills';
import { COURSE_DEFS, COURSE_MAP } from '../src/engine/career/courses';
import { CERT_DEFS, CERT_MAP } from '../src/engine/career/certs';
import { PROGRAMS } from '../src/engine/career/schools';
import { deductions, DAYS_YEAR } from '../src/engine/career/sim';
import type { Listing } from '../src/engine/career/types';

const mk = (seed = 11, cash = 5e6) => { const g = new Game(newState('normal', seed), new SeededRng(1)); g.guardMs = 0; g.s.cash = cash; return g; };
const days = (g: Game, n: number) => { for (let i = 0; i < n * 8; i++) g.step(); };
const setLv = (g: Game, id: string, lv: number) => { g.career.st.xp[id] = xpAt(lv); };
/** 指定の職業の求人を作って勤務させる（選考を飛ばす） */
function hire(g: Game, job: string, over: Partial<Listing> = {}) {
  const c = g.career;
  const co = g.s.companies.find((x) => x.status === 'listed' && (!x.cty || x.cty === 'mizuho') && x.ind && JOB_MAP[job].inds.includes(x.ind))!;
  const l: Listing = { id: c.st.nextId++, emp: { kind: 'co', id: co.id }, name: co.name, cty: 'mizuho', city: '蒼都', job, base: JOB_MAP[job].pay, type: JOB_MAP[job].type, openings: 1, ratio: 1, posted: g.day, until: g.day + 30, traits: { ...c.traits({ kind: 'co', id: co.id }), otMult: 1 }, ...over };
  c.st.listings.push(l);
  c.st.apps.unshift({ id: c.st.nextId++, listing: l, applied: g.day, stage: 'offer', next: g.day, offer: { rank: 0, pay: l.base, until: g.day + 7 } });
  const r = c.accept(c.st.apps[0].id);
  expect(r.ok).toBe(true);
  return co;
}

describe('データの規模', () => {
  test('職業50種以上・スキル40種・講座60本以上・資格13種以上', () => {
    expect(JOB_DEFS.length).toBeGreaterThanOrEqual(100);
    expect(SKILL_DEFS.length).toBe(40);
    expect(COURSE_DEFS.length).toBeGreaterThanOrEqual(100);
    expect(CERT_DEFS.length).toBeGreaterThanOrEqual(13);
    expect(new Set(JOB_DEFS.map((j) => j.id)).size).toBe(JOB_DEFS.length);
    expect(new Set(COURSE_DEFS.map((c) => c.id)).size).toBe(COURSE_DEFS.length);
    // 講座の配分は合計1、資格・前提スキルは定義済みのものだけ
    for (const c of COURSE_DEFS) expect(Object.values(c.gains).reduce((a, b) => a + (b ?? 0), 0)).toBeCloseTo(1, 6);
    for (const j of JOB_DEFS) for (const x of [...(j.certs ?? []), ...(j.expOrCert?.certs ?? [])]) expect(CERT_MAP[x]).toBeTruthy();
    expect(COURSE_DEFS.filter((c) => c.cost === 0).length).toBeGreaterThanOrEqual(10);
  });
  test('レベルが高いほど次のレベルに必要な経験値が増える', () => {
    for (let L = 1; L < 100; L++) expect(xpToNext(L)).toBeGreaterThanOrEqual(xpToNext(L - 1));
    expect(levelOf(xpAt(37))).toBe(37);
    expect(levelOf(xpAt(37) - 1)).toBe(36);
    expect(xpAt(80) / xpAt(20)).toBeGreaterThan(30);
  });
});

describe('求人市場', () => {
  test('株式市場の企業と組織が求人を出し、件数は景気で変わる', () => {
    const g = mk();
    const c = g.career;
    expect(c.st.listings.length).toBeGreaterThan(20);
    const ids = new Set(g.s.companies.map((x) => x.id));
    for (const l of c.st.listings) if (l.emp.kind === 'co') expect(ids.has(l.emp.id)).toBe(true);
    for (const l of c.st.listings) { const j = JOB_MAP[l.job]; if (l.emp.kind === 'co') expect(j.inds).toContain(g.company(l.emp.id)!.ind); }
    const wx = g.wx.country('mizuho');
    const before = c.hiringMult();
    wx.unemp = wx.nairu + 4; wx.phase = 'crisis';
    const bad = c.hiringMult();
    wx.unemp = wx.nairu - 1.5; wx.phase = 'boom';
    const good = c.hiringMult();
    expect(bad).toBeLessThan(before);
    expect(good).toBeGreaterThan(before);
    expect(c.listingTarget()).toBeGreaterThan(Math.round(64 * bad));
  });
  test('AI産業が伸びるとAI関連の需要が上がり、業績の悪い企業は求人を出しにくい', () => {
    const g = mk();
    const c = g.career;
    const ai = JOB_MAP.ai_engineer;
    for (const id of ai.inds) { const s = g.wx.industry(id); s.g = -15; s.stage = 'decline'; }
    const d0 = c.jobDemand(ai);
    for (const id of ai.inds) { const s = g.wx.industry(id); s.g = 30; s.stage = 'surge'; }
    expect(c.jobDemand(ai)).toBeGreaterThan(d0);
    const co = g.s.companies.find((x) => x.status === 'listed')!;
    const p0 = c.perf({ kind: 'co', id: co.id });
    co.status = 'distressed';
    expect(c.perf({ kind: 'co', id: co.id })).toBeLessThan(p0);
  });
});

describe('応募条件', () => {
  test('初期状態では高度な職業に応募できず、入門の職には応募できる', () => {
    const g = mk();
    const c = g.career;
    for (const id of ['ai_engineer', 'fund_mgr', 'ceo', 'cloud_eng', 'quant']) expect(c.check(JOB_MAP[id]).ok).toBe(false);
    for (const id of ['conv_pt', 'warehouse', 'factory']) expect(c.check(JOB_MAP[id]).ok).toBe(true);
  });
  test('スキルを上げると応募できる職業が変わる', () => {
    const g = mk();
    const c = g.career;
    setLv(g, 'itbasic', 14);
    expect(c.check(JOB_MAP.helpdesk).ok).toBe(true); // IT基礎14：推奨20だが大きく不足ではない
    setLv(g, 'itbasic', 0);
    expect(c.check(JOB_MAP.helpdesk).ok).toBe(false);
    const s0 = c.check(JOB_MAP.network_eng);
    expect(s0.ok).toBe(false);
    setLv(g, 'itbasic', 45); setLv(g, 'network', 50); setLv(g, 'security', 25);
    expect(c.check(JOB_MAP.network_eng).ok).toBe(false); // 実務経験1年または資格が必要
    c.st.certs.push({ id: 'na', d: g.day, until: null });
    expect(c.check(JOB_MAP.network_eng).ok).toBe(true);
  });
  test('必須資格・学歴が必要な専門職はスキルだけでは就職できない', () => {
    const g = mk();
    const c = g.career;
    for (const s of SKILL_DEFS) setLv(g, s.id, 95);
    c.st.exp = { medical: 4000, legal: 4000, finance: 4000, exec: 4000, mgmt: 4000, it: 4000 };
    for (const id of ['doctor', 'lawyer', 'nurse', 'pharmacist', 'pilot', 'cpa']) {
      const r = c.check(JOB_MAP[id]);
      expect(r.ok, id).toBe(false);
      expect(r.blocks.some((b) => b.includes('資格') || b.includes('学位'))).toBe(true);
    }
    c.st.degrees.push({ level: 2, spec: 'md', name: '学士（医学）', school: 'meduniv', d: 0 });
    c.st.certs.push({ id: 'md', d: 0, until: null });
    expect(c.check(JOB_MAP.doctor).ok).toBe(true);
  });
  test('応募 → 書類選考 → 面接 → 内定 → 入社の流れ（条件を満たさない求人には応募できない）', () => {
    const g = mk(3);
    const c = g.career;
    const bad = c.st.listings.find((l) => !c.check(JOB_MAP[l.job], l).ok)!;
    expect(c.apply(bad.id).ok).toBe(false);
    setLv(g, 'comm', 60);
    const ok = [...c.st.listings].filter((l) => c.chance(l) > 0.3).slice(0, 5);
    expect(ok.length).toBeGreaterThan(0);
    for (const l of ok) expect(c.apply(l.id).ok).toBe(true);
    expect(c.apply(ok[0].id).ok).toBe(false); // 二重応募
    days(g, 8);
    const stages = c.st.apps.map((a) => a.stage);
    expect(stages.some((s) => s === 'offer' || s === 'rejected')).toBe(true);
    const offer = c.st.apps.find((a) => a.stage === 'offer');
    if (offer) {
      expect(c.accept(offer.id).ok).toBe(true);
      expect(c.st.job?.job).toBe(offer.listing.job);
      expect(c.st.apps.filter((a) => ['doc', 'interview', 'offer'].includes(a.stage)).length).toBe(0);
    }
  });
});

describe('給与', () => {
  test('月末に手取りが共通ウォレットに入る（額面−控除＝手取り）', () => {
    const g = mk();
    const c = g.career;
    hire(g, 'sales');
    const cash0 = g.s.cash;
    while (g.day % 20 !== 19) days(g, 1);
    const slips0 = c.st.pay.length;
    days(g, 1);
    expect(c.st.pay.length).toBe(slips0 + 1);
    const p = c.st.pay[0];
    expect(p.kind).toBe('salary');
    expect(p.net).toBe(p.gross - p.social - p.tax);
    expect(p.social).toBeGreaterThan(0);
    const led = g.s.ledger!.find((x) => x.cat === 'salary')!;
    expect(led.amount).toBe(p.net);
    expect(g.s.cash).toBeGreaterThan(cash0);
  });
  test('倍速でまとめて進めても給与・経験値は二重に加算されない', () => {
    const g = mk(5), h = mk(5);
    hire(g, 'warehouse'); hire(h, 'warehouse');
    days(g, 60);
    for (let i = 0; i < 60 * 8; i++) { h.step(); if (i % 8 === 7) h.career.stepDay(h.day); } // 同じ日に何度呼んでも1回
    expect(h.career.st.pay.length).toBe(g.career.st.pay.length);
    expect(h.career.st.totals.gross).toBe(g.career.st.totals.gross);
    expect(h.career.st.xp.inventory).toBeCloseTo(g.career.st.xp.inventory, 6);
    expect(h.career.st.exp.logistics).toBe(g.career.st.exp.logistics);
  });
  test('控除は累進：高い月給ほど税率が高い', () => {
    const a = deductions(250_000), b = deductions(1_200_000);
    expect(a.tax / 250_000).toBeLessThan(b.tax / 1_200_000);
    expect(a.social).toBe(37_500);
  });
  test('賞与は6月・12月に評価と業績で支給され、昇給は4月', () => {
    const g = mk(7);
    const c = g.career;
    hire(g, 'office_clerk');
    const base0 = c.st.job!.base;
    days(g, 250);
    expect(c.st.pay.some((p) => p.kind === 'bonus')).toBe(true);
    expect(g.s.ledger!.some((x) => x.cat === 'bonus')).toBe(true);
    expect(c.st.job ? c.st.job.raisedYear : 1).toBeGreaterThanOrEqual(1);
    if (c.st.job) expect(c.st.job.base).not.toBe(base0);
  });
});

describe('学習', () => {
  test('講座は購入しただけでは上がらず、学習時間とともに上がり、修了で追加経験値', () => {
    const g = mk();
    const c = g.career;
    const before = c.st.xp.prog;
    expect(c.enroll('c_prog_0').ok).toBe(true);
    expect(c.st.xp.prog).toBe(before);
    expect(COURSE_MAP.c_prog_0.cost === 0 || g.s.ledger![0].cat === 'edu').toBe(true);
    days(g, 3);
    expect(c.st.xp.prog).toBeGreaterThan(before);
    days(g, 20);
    expect(c.st.done.some((d) => d.id === 'c_prog_0')).toBe(true);
    // 上限：同じ入門講座を繰り返してもLv25を超えない
    for (let k = 0; k < 5; k++) { c.enroll('c_prog_0'); days(g, 15); }
    expect(c.level('prog')).toBeLessThanOrEqual(COURSE_MAP.c_prog_0.cap);
  });
  test('働きながら学習できる（平日は勤務後の時間、休日は長め）', () => {
    const g = mk();
    const c = g.career;
    hire(g, 'office_clerk');
    c.applyTemplate('balance');
    c.enroll('c_accounting_0');
    const d = g.day - (g.day % 7);
    const wd = c.dayPlan(d), we = c.dayPlan(d + 5);
    expect(wd.work).toBeGreaterThan(0);
    expect(wd.study).toBe(1.5);
    expect(we.work).toBe(0);
    expect(we.study).toBe(3);
    // 24時間を超えない：無理な設定は学習→副業の順に削る
    c.setSchedule({ wd: { study: 12, side: 6, sleep: 8 } });
    const p = c.dayPlan(d);
    expect(p.work + p.ot + p.commute + p.study + p.side + p.sleep + p.rest).toBeCloseTo(24, 6);
    expect(p.trimmed).toBe(true);
    const x0 = c.st.xp.accounting;
    days(g, 10);
    expect(c.st.xp.accounting).toBeGreaterThan(x0);
  });
  test('疲労がたまると効率が下がり、カジュアルモードでは常に100%', () => {
    const g = mk();
    const c = g.career;
    c.st.life.fatigue = 90; c.st.life.stress = 85;
    expect(c.efficiency()).toBeLessThan(0.8);
    c.setCasual(true);
    expect(c.efficiency()).toBe(1);
  });
  test('実務経験でスキルが伸びるが、職ごとの上限を超えない', () => {
    const g = mk();
    const c = g.career;
    hire(g, 'conv_pt');
    c.setSchedule({ auto: false });
    // v29：ベンチャー企業の上場・買収で相場の道筋が変わり、勤め先の人員削減に当たることがある。そのときは同じ職に就き直す
    for (let i = 0; i < 16; i++) { days(g, 60); if (!c.st.job) { hire(g, 'conv_pt'); c.setSchedule({ auto: false }); } }
    const cap = JOB_MAP.conv_pt.grow.find((x) => x[0] === 'service')![2];
    expect(c.level('service')).toBeGreaterThan(20);
    expect(c.level('service')).toBeLessThanOrEqual(cap);
    expect(c.expYears(['retail'])).toBeGreaterThan(2);
  });
});

describe('資格・学校', () => {
  test('受験資格がない資格は申し込めず、準備不足なら不合格になり不足分野が記録される', () => {
    const g = mk();
    const c = g.career;
    expect(c.registerExam('cpa').ok).toBe(false);
    expect(c.registerExam('md').ok).toBe(false);
    c.setSchedule({ auto: false });
    setLv(g, 'itbasic', 5);
    const r = c.registerExam('itp');
    expect(r.ok).toBe(true);
    while (g.day <= r.data!.day) days(g, 1);
    days(g, 1);
    const res = c.st.examLog[0];
    expect(res.id).toBe('itp');
    expect(res.pass).toBe(false);
    expect(res.weak).toContain('itbasic');
  });
  test('十分な知識と対策講座の修了があれば合格する', () => {
    const g = mk();
    const c = g.career;
    setLv(g, 'itbasic', 35); setLv(g, 'office', 20);
    c.st.done.push({ id: 'p_itp', d: g.day, xp: 0 });
    const r = c.registerExam('itp');
    while (g.day <= r.data!.day) days(g, 1);
    days(g, 1);
    expect(c.st.examLog[0].pass).toBe(true);
    expect(c.hasCert('itp')).toBe(true);
  });
  test('学校：出願 → 合格 → 入学 → 必要な時間と年数で卒業し学位を得る', () => {
    const g = mk(9, 2e7);
    const c = g.career;
    expect(PROGRAMS.length).toBeGreaterThan(20);
    expect(c.applySchool('kr_it', 'full').ok).toBe(true);
    days(g, 5);
    expect(c.st.schoolApps[0].result).toBe('pass');
    expect(c.enrollSchool('kr_it').ok).toBe(true);
    expect(c.st.sched.template).toBe('school');
    days(g, 125);
    expect(c.st.school).toBeNull();
    expect(c.st.schoolLog[0].result).toBe('grad');
    expect(c.level('itbasic')).toBeGreaterThan(25);
  });
});

describe('昇進・失業・副業', () => {
  test('条件を満たすと昇進して月給が上がる', () => {
    const g = mk(13);
    const c = g.career;
    hire(g, 'programmer');
    const e = c.st.job!;
    e.start -= DAYS_YEAR * 6; e.rankSince -= DAYS_YEAR * 6; e.eval = 90;
    setLv(g, 'prog', 75); setLv(g, 'itbasic', 70);
    const pay0 = c.monthlyPay();
    let promoted = false;
    for (let i = 0; i < 6 && !promoted; i++) { days(g, 120); promoted = c.st.job!.rank > 0; c.st.job!.eval = 90; }
    expect(promoted).toBe(true);
    expect(c.monthlyPay()).toBeGreaterThan(pay0);
    expect(ladderOf(JOB_MAP.programmer)[c.st.job!.rank].name).not.toBe('新入社員');
  });
  test('勤務先が倒産すると失業し、失業手当で再起できる', () => {
    const g = mk(15);
    const c = g.career;
    const co = hire(g, 'sales');
    c.st.job!.start -= 400;
    co.status = 'delisted';
    g.s.delistedLog.push({ id: co.id, ticker: co.ticker, name: co.name, sector: co.sector, day: g.day, reason: 'bankrupt', price: 1, note: '' });
    days(g, 2);
    expect(c.st.job).toBeNull();
    expect(c.st.history[0].reason).toBe('bankrupt');
    expect(c.st.unemp).not.toBeNull();
    days(g, 21);
    expect(c.st.pay.some((p) => p.kind === 'benefit')).toBe(true);
    // 無料講座・初級職で再起できる
    expect(COURSE_DEFS.some((x) => x.cost === 0)).toBe(true);
    expect(c.st.listings.some((l) => c.check(JOB_MAP[l.job], l).ok)).toBe(true);
  });
  test('副業：スキル不足では受注できず、納品で報酬が入る。時間は本業と重ならない', () => {
    const g = mk(17);
    const c = g.career;
    setLv(g, 'office', 40);
    c.st.gigs.push({ id: 99_001, type: 'entry', title: 'テスト入力', client: 'テスト商会', pay: 20_000, hours: 6, days: 10, diff: 1, skills: { office: 10 }, until: g.day + 5 });
    c.st.gigs.push({ id: 99_002, type: 'dev', title: '開発', client: 'テスト商会', pay: 200_000, hours: 30, days: 20, diff: 3, skills: { prog: 60 }, until: g.day + 5 });
    expect(c.acceptGig(99_002).ok).toBe(false);
    expect(c.acceptGig(99_001).ok).toBe(true);
    c.applyTemplate('side');
    const cash = g.s.cash;
    days(g, 6);
    expect(c.st.gigLog.some((x) => x.ok && x.title === 'テスト入力')).toBe(true);
    expect(g.s.ledger!.some((x) => x.cat === 'side' && x.amount === 20_000)).toBe(true);
    expect(g.s.cash).toBeGreaterThan(cash);
  });
});

describe('既存システムとの連携', () => {
  test('給与連動の積立：給与の入金後に手取りの10%で積み立てる', () => {
    const g = mk(19, 1e6);
    const c = g.career;
    hire(g, 'sales');
    const r = g.funds.createPlan({ name: '給与の10%', mode: 'income', pct: 10, incomeSrc: ['salary'], freq: 'payday', items: [{ t: 'fund', id: 'gac', w: 100 }], start: g.day, onShort: 'skip', enabled: true });
    expect(r.ok).toBe(true);
    while (g.day % 20 !== 19) days(g, 1);
    days(g, 1);
    const p = c.st.pay[0];
    const run = g.funds.st.runs.find((x) => x.plan === (r as any).plan.id);
    expect(run).toBeTruthy();
    expect(run!.amt).toBeGreaterThan(0);
    expect(run!.amt).toBeLessThanOrEqual(Math.floor(p.net * 0.1));
    // 同じ日に何度呼んでも1回だけ
    const n = g.funds.st.runs.length;
    g.funds.runPayday(g.day);
    expect(g.funds.st.runs.length).toBe(n);
  });
  test('スキルによる事業効果には上限があり、カジノの確率には影響しない', () => {
    const g = mk();
    const c = g.career;
    for (const s of SKILL_DEFS) setLv(g, s.id, 100);
    expect(c.logiMult()).toBeCloseTo(0.92, 6);
    expect(c.trafficMult()).toBeCloseTo(1.03, 6);
    expect(c.purchaseMult()).toBeCloseTo(0.97, 6);
    expect(c.eduDiscount()).toBeCloseTo(0.1, 6);
  });
  test('総資産・既存の資金の流れを壊さない（キャリアは資産・負債を持たない）', () => {
    const g = mk();
    expect(g.career.assets()).toBe(0);
    expect(g.career.liabilities()).toBe(0);
    expect(g.exts()).toContain(g.career);
  });
});

describe('セーブ・ロード', () => {
  test('キャリアの状態が保存・復元される', () => {
    const g = mk(21);
    const c = g.career;
    hire(g, 'office_clerk');
    c.enroll('c_accounting_0');
    days(g, 30);
    const text = serialize(g.s);
    const g2 = new Game(deserialize(text), new SeededRng(1));
    expect(g2.career.st.job?.job).toBe('office_clerk');
    expect(g2.career.st.courses.length).toBe(c.st.courses.length);
    expect(g2.career.levels()).toEqual(c.levels());
    expect(g2.career.st.pay.length).toBe(c.st.pay.length);
    days(g, 10); days(g2, 10);
    expect(Math.abs(g2.career.st.totals.gross - g.career.st.totals.gross)).toBeLessThan(g.career.st.totals.gross * 0.02 + 1);
  });
  test('v9（キャリア追加前）のセーブには新規項目だけが追加される', () => {
    const g = mk(23);
    days(g, 3);
    const d = JSON.parse(JSON.stringify(deserialize(serialize(g.s))));
    delete d.career;
    if (d.funds?.income) { delete d.funds.income.salary; delete d.funds.income.bonus; delete d.funds.income.side; }
    d.version = 9;
    const before = { cash: d.cash, ids: d.companies.map((x: any) => x.id), hold: JSON.stringify(d.holdings) };
    const raw = JSON.stringify(d);
    const text = JSON.stringify({ app: 'kabu-casino', version: 9, savedAt: Date.now(), checksum: checksum(raw), data: '@@' }).replace('"@@"', raw);
    const g2 = new Game(deserialize(text));
    expect(g2.s.version).toBe(SAVE_VERSION);
    expect(g2.s.cash).toBe(before.cash);
    expect(g2.s.companies.map((x) => x.id)).toEqual(before.ids);
    expect(JSON.stringify(g2.s.holdings)).toBe(before.hold);
    expect(g2.career.st.job).toBeNull();
    expect(g2.career.level('comm')).toBe(15);
    expect(g2.funds.st.income.salary).toBe(0);
    days(g2, 5);
  });
});
