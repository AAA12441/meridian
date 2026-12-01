// 講座の自動再受講と予約（受講枠が空いたら予約順に自動で受講開始）
import { describe, expect, test } from 'vitest';
import { Game, newState, SAVE_VERSION } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { checksum, deserialize, serialize } from '../src/engine/save';
import { COURSE_MAP } from '../src/engine/career/courses';

const mk = (cash = 5e6) => { const g = new Game(newState('normal', 41), new SeededRng(1)); g.guardMs = 0; g.s.cash = cash; const c = g.career; c.st.sched.wd.study = 6; c.st.sched.we.study = 6; c.st.sched.auto = true; return g; };
const days = (g: Game, n: number) => { for (let i = 0; i < n * 8; i++) g.step(); };
const runUntil = (g: Game, cond: () => boolean, max = 120) => { for (let d = 0; d < max && !cond(); d++) days(g, 1); return cond(); };

describe('講座の自動再受講', () => {
  test('修了すると受講料を払ってもう一度受講し、上限に届いたら止まる', () => {
    const g = mk(), c = g.career;
    const id = 'c_electronics_0';
    const x = COURSE_MAP[id];
    expect(c.enroll(id).ok).toBe(true);
    expect(c.setRepeat(id, true).ok).toBe(true);
    const fee = c.courseFee(x);
    expect(fee).toBeGreaterThan(0);
    const edu0 = c.st.totals.edu;
    // 1回目の修了 → 自動で2回目が始まる（受講料をもう一度払う）
    expect(runUntil(g, () => c.st.done.filter((d) => d.id === id).length >= 1)).toBe(true);
    const e = c.st.courses.find((y) => y.id === id);
    if (c.level('electronics') < x.cap) {
      expect(e?.repeat).toBe(true);
      expect(c.st.totals.edu - edu0).toBe(fee);
    }
    // 何度か繰り返すと、講座の上限レベルに届いて自動で止まる
    expect(runUntil(g, () => !c.st.courses.some((y) => y.id === id), 600)).toBe(true);
    expect(c.level('electronics')).toBeGreaterThanOrEqual(x.cap);
    const n = c.st.done.filter((d) => d.id === id).length;
    expect(c.st.totals.edu - edu0).toBe(fee * (n - 1));   // 2回目以降の分だけ（最初の受講料は開始時に払い済み）
  });

  test('受講料が足りないと再受講せず、止まる', () => {
    const g = mk(), c = g.career;
    const id = 'c_logistics_0';
    c.enroll(id); c.setRepeat(id, true);
    g.s.cash = 0;
    c.st.livingOn = false;
    expect(runUntil(g, () => c.st.done.some((d) => d.id === id))).toBe(true);
    expect(c.st.courses.some((y) => y.id === id)).toBe(false);
  });
});

describe('講座の予約', () => {
  test('受講枠がいっぱいのときは予約でき、空いたら予約順に自動で始まる', () => {
    const g = mk(), c = g.career;
    for (const id of ['c_mech_0', 'c_security_0', 'c_data_0']) expect(c.enroll(id).ok).toBe(true);
    expect(c.enroll('c_invest_0').ok).toBe(false);
    expect(c.queueCourse('c_invest_0').ok).toBe(true);
    expect(c.queueCourse('c_electronics_0').ok).toBe(true);
    expect(c.queueCourse('c_invest_0').ok).toBe(false);          // 二重予約はできない
    expect(c.queueCourse('c_mech_0').ok).toBe(false);            // 受講中の講座は予約しない
    expect(c.moveQueue('c_electronics_0', -1).ok).toBe(true);
    expect(c.st.queue).toEqual(['c_electronics_0', 'c_invest_0']);
    const cash0 = g.s.cash;
    expect(c.dropCourse('c_mech_0').ok).toBe(true);
    // 先頭の講座が受講料を払って始まる
    expect(c.st.courses.map((y) => y.id)).toContain('c_electronics_0');
    expect(c.st.queue).toEqual(['c_invest_0']);
    expect(cash0 - g.s.cash).toBe(c.courseFee(COURSE_MAP.c_electronics_0));
    // 修了で枠が空くと次の予約が始まり、同じ講座が二重に始まらない
    expect(runUntil(g, () => c.st.queue!.length === 0)).toBe(true);
    expect(c.st.courses.filter((y) => y.id === 'c_invest_0').length).toBe(1);
  });

  test('空きがあれば予約した直後に始まる。お金が足りなければ待ち、足りたら翌日に始まる（通知は1回）', () => {
    const g = mk(0), c = g.career;
    c.st.livingOn = false;
    const notes: string[] = [];
    const notify = g.career.h.notify; g.career.h.notify = (t, tone) => { notes.push(t); notify(t, tone); };
    expect(c.queueCourse('c_electronics_0').ok).toBe(true);
    expect(c.st.courses.length).toBe(0);
    expect(c.st.queueNote).toContain('受講料');
    days(g, 3);
    expect(notes.filter((t) => t.includes('始められません')).length).toBe(1);
    g.s.cash = 1e6;
    days(g, 2);
    expect(c.st.courses.map((y) => y.id)).toContain('c_electronics_0');
    expect(c.st.queue).toEqual([]);
    expect(c.st.queueNote).toBeNull();
  });

  test(`旧セーブ（予約なし）を読み込むと予約は空で始まる（SAVE_VERSION ${SAVE_VERSION}）`, () => {
    const g = mk(), c = g.career;
    c.enroll('c_mech_0');
    days(g, 2);
    const d = deserialize(serialize(g.s)) as any;
    delete d.career.queue; delete d.career.queueNote;
    for (const e of d.career.courses) delete e.repeat;
    d.version = 12;
    const before = { cash: d.cash, courses: JSON.stringify(d.career.courses) };
    const raw = JSON.stringify(d);
    const text = JSON.stringify({ app: 'kabu-casino', version: 12, savedAt: Date.now(), checksum: checksum(raw), data: '@@' }).replace('"@@"', raw);
    const g2 = new Game(deserialize(text));
    expect(g2.s.version).toBe(SAVE_VERSION);
    expect(g2.s.cash).toBe(before.cash);
    expect(JSON.stringify(g2.career.st.courses)).toBe(before.courses);
    expect(g2.career.st.queue).toEqual([]);
  });
});
