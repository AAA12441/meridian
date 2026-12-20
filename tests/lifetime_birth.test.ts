// 人生モードを0歳から（v34・セーブ v40）の受け入れ試験
// 出生家庭の抽選（重み・境界・100万回）・子ども時代・18歳の独立・年齢の境界・年齢制限・保存と復元
import { describe, expect, test } from 'vitest';
import { Game, newState, startBirthLifetime, startLifetime } from '../src/engine/game';
import { deserialize, serialize, slotModeLabel, validate } from '../src/engine/save';
import { SeededRng } from '../src/engine/rng';
import { BIRTH_TABLES, INCOME_TABLE, HOUSEHOLD_TABLE, ORDER_TABLE, drawBirth, pickWeighted, type Household, type IncomeBand } from '../src/engine/lifetime/birth_stats';
import { gambleBlock, inChildhood, lifeAgeOf } from '../src/engine/lifetime/age';
import { KID_DAYS, KID_MONTHS, BIRTH_LIFE_DAYS, MAIN_MONTHS } from '../src/engine/lifetime/types';
import { LOTTERIES } from '../src/engine/lottery/games';
import { testFlags } from '../src/engine/features';
// v38：人生モードは終了した（画面から始められず、読み込むと無限モードに切り替わる）。この試験は残っているエンジンの処理を確かめるため、有効のときと同じに動かす
testFlags.life = true;

const mk = (seed = 5, diff: 'easy' | 'normal' | 'hard' = 'normal', scenario?: string) => {
  const g = new Game(startBirthLifetime(newState(diff, seed, scenario ?? 'standard')), new SeededRng(seed + 1));
  g.guardMs = 0;
  return g;
};
const reload = (g: Game, seed = 9) => { const g2 = new Game(deserialize(serialize(g.s)), new SeededRng(seed)); g2.guardMs = 0; return g2; };
const ledgerSum = (g: Game) => (g.s.ledger ?? []).reduce((a, e) => a + e.amount, 0);
/** 子ども時代を最後まで進める（選択は乱数で。選べる選択肢から） */
function playKid(g: Game, seed = 1, stopAt = 99) {
  const r = new SeededRng(seed);
  const l = g.life;
  let n = 0, choices = 0;
  while (!l.kidReady() && n++ < 200) {
    if (l.age() >= stopAt) return choices;
    l.kidNext();
    const e = l.kidPending();
    if (e) {
      const os = l.kidOptions(e).filter((o) => o.ok);
      expect(os.length).toBeGreaterThan(0);
      const res = l.kidChoose(os[Math.floor(r.next() * os.length)].id);
      expect(res.ok).toBe(true);
      choices++;
    }
    expect(g.s.lt!.kid!.sav).toBeGreaterThanOrEqual(0);
  }
  return choices;
}
function forceBirth(g: Game, band: IncomeBand, hh: Household) {
  const lt = g.s.lt!;
  lt.birth = { ...lt.birth!, band, hh };
  lt.kid!.inc = Number(band.slice(1));
}

describe('出生家庭の抽選', () => {
  test('重みの合計と出典の表', () => {
    expect(INCOME_TABLE.rows.map((r) => r.w)).toEqual([36, 48, 47, 70, 104, 110, 117, 104, 88, 276]);
    for (const t of BIRTH_TABLES) expect(t.rows.reduce((a, r) => a + r.w, 0)).toBe(t.total);
    expect(INCOME_TABLE.total).toBe(1000);
    expect(HOUSEHOLD_TABLE.total).toBe(9174);
    expect(ORDER_TABLE.total).toBe(671270);
  });
  test('累積区間の境界：[累積前, 累積後) に入る', () => {
    for (const t of BIRTH_TABLES) {
      let c = 0;
      for (const r of t.rows) {
        expect(pickWeighted(t as never, c / t.total)).toBe(r.k);
        c += r.w;
        expect(pickWeighted(t as never, (c - 1) / t.total)).toBe(r.k);
      }
      expect(pickWeighted(t as never, 0)).toBe(t.rows[0].k);
      expect(pickWeighted(t as never, 0.9999999999)).toBe(t.rows[t.rows.length - 1].k);
    }
  });
  test('固定シードで100万回：各項目の割合が理論値から標準誤差の5倍以内', () => {
    const N = 1_000_000;
    for (const t of BIRTH_TABLES) {
      const r = new SeededRng(20251);
      const cnt: Record<string, number> = {};
      for (let i = 0; i < N; i++) { const k = pickWeighted(t as never, r.next()) as string; cnt[k] = (cnt[k] ?? 0) + 1; }
      for (const row of t.rows) {
        const p = row.w / t.total, se = Math.sqrt(p * (1 - p) / N);
        expect(Math.abs((cnt[row.k] ?? 0) / N - p)).toBeLessThan(5 * se);
      }
    }
  });
  test('出生専用の乱数：同じシードなら同じ家庭。難易度・シナリオで変わらない。世界の乱数を使わない', () => {
    const a = mk(77, 'easy'), b = mk(77, 'hard'), c = mk(77, 'normal', 'standard');
    expect(a.s.lt!.birth).toEqual({ ...drawBirth(77, 0) });
    expect(b.s.lt!.birth!.band).toBe(a.s.lt!.birth!.band);
    expect(b.s.lt!.birth!.hh).toBe(a.s.lt!.birth!.hh);
    expect(c.s.lt!.birth!.order).toBe(a.s.lt!.birth!.order);
    const e = new Game(newState('normal', 77));
    expect(c.s.rngState).toEqual(e.s.rngState);
    expect(c.s.lt!.birth!.drawn).toBe(true);
    expect(c.s.lt!.birth!.v).toBe('jp-2025-v1');
  });
  test('いろいろなシードで、所得帯・世帯・出生順位が偏りなく出る（引き直しなし）', () => {
    const seen = new Set<string>();
    for (let s = 1; s <= 400; s++) { const b = drawBirth(s, 0); seen.add(b.band); seen.add(b.hh); seen.add(b.order); }
    for (const t of BIRTH_TABLES) for (const r of t.rows) expect(seen.has(r.k)).toBe(true);
  });
});

describe('0歳からの開始と子ども時代', () => {
  test('本人の所持金0円で生まれる。世界の時間は進まず、売買・借入・賭け事はできない', () => {
    const g = mk(3);
    expect(g.s.cash).toBe(0);
    expect(g.s.startCash).toBe(0);
    expect(g.life.age()).toBe(0);
    expect(inChildhood(g.s)).toBe(true);
    expect(g.frozen()).toBe(true);
    const t0 = g.s.tick;
    for (let i = 0; i < 80; i++) g.step();
    expect(g.s.tick).toBe(t0);
    g.s.cash = 0;
    expect(g.payCash(1, 'other', 'test')).toBe(false);
    const id = g.s.companies[0].id;
    expect(g.marketOrder(id, 'buy', 100).ok).toBe(false);
    expect(g.casinoDebit(100)).toBe(false);
    expect(g.casinoDenied).toMatch(/子ども時代/);
    expect(gambleBlock(g.s)).toMatch(/20歳から/);
    const d = LOTTERIES.find((x) => x.kind === 'draw')!;
    const r = g.lottery.buyDraw(d.id, 'free', 1);
    expect(r.ok).toBe(false);
    expect(g.racing.buy([]).ok).toBe(false);
    expect(Number.isFinite(g.totalAssets())).toBe(true);
    expect(slotModeLabel({ mode: 'lifetime', age: 0, job: '子ども時代', day: 0 })).toBe('人生｜0歳｜子ども時代');
  });

  test('所得の低い家庭・高い家庭、4つの世帯それぞれで18歳まで進める（貯金は0以上・親の世帯216か月）', () => {
    const cases: [IncomeBand, Household][] = [['i0', 'couple'], ['i9', 'couple'], ['i2', 'single'], ['i5', 'three'], ['i1', 'other'], ['i8', 'single']];
    for (const [i, [band, hh]] of cases.entries()) {
      const g = mk(100 + i);
      forceBirth(g, band, hh);
      const n = playKid(g, i + 1);
      const k = g.s.lt!.kid!;
      expect(g.life.kidReady()).toBe(true);
      expect(k.d).toBe(KID_DAYS);
      expect(k.months).toBe(KID_MONTHS);
      expect(n).toBeGreaterThanOrEqual(12);
      expect(n).toBeLessThanOrEqual(20);
      expect(k.sav).toBeGreaterThanOrEqual(0);
      expect(g.s.cash).toBe(0);
      expect(g.life.age()).toBe(18);
      // 使い残した家の支援は本人のお金にならない：本人の台帳の合計＝貯金
      const bookSum = k.book.reduce((a, b) => a + b.a, 0);
      if (k.book.length < 80) expect(Math.abs(bookSum - k.sav)).toBeLessThan(2);
      for (const y of k.sup) expect(y.used).toBeLessThanOrEqual(y.cap + 1e-6);
    }
  });

  test('18歳の独立：貯金と独立祝いを1回だけ現金に（取引履歴と同額）。2回目はできない', () => {
    const g = mk(11);
    playKid(g, 2);
    const m = g.life.leaveMoney();
    const before = ledgerSum(g);
    const r = g.life.becomeAdult({ path: 'job', home: true, goal: 'free' });
    expect(r.ok).toBe(true);
    expect(g.s.cash).toBeCloseTo(m.total, 6);
    expect(ledgerSum(g) - before).toBeCloseTo(m.total, 6);
    expect(g.life.becomeAdult({ path: 'job', home: true, goal: 'free' }).ok).toBe(false);
    expect(g.s.cash).toBeCloseTo(m.total, 6);
    expect(inChildhood(g.s)).toBe(false);
    expect(g.frozen()).toBe(false);
    expect(g.life.age()).toBe(18);
    // 18・19歳は賭け事ができない（ゲーム内のルール）
    expect(g.casinoDebit(100)).toBe(false);
    expect(g.casinoDenied).toMatch(/20歳から/);
    // 本編の時間が進む
    const t0 = g.s.tick;
    for (let i = 0; i < 8 * 3; i++) g.step();
    expect(g.s.tick).toBe(t0 + 24);
  });

  test('貯金0円・収入なしでも破綻しない（未払いに記録・0で割らない）', () => {
    const g = mk(12);
    playKid(g, 3);
    const k = g.s.lt!.kid!;
    k.sav = 0; k.book = [];
    g.s.lt!.birth!.band = 'i0'; k.inc = 0;
    const r = g.life.becomeAdult({ path: 'job', home: false, goal: 'free' });
    expect(r.ok).toBe(true);
    expect(g.s.cash).toBeGreaterThanOrEqual(0);
    for (let i = 0; i < 8 * 240; i++) g.step();
    expect(g.s.lt!.arrears).toBeGreaterThan(0);
    expect(Number.isFinite(g.totalAssets())).toBe(true);
    expect(g.s.lt!.done).toBeUndefined();
    expect(g.life.forecast().months).toBe(0);
  });

  test('学費が足りない：貸与なしでは入学できず、貸与を使うと負債として記録し、在学中は返済しない', () => {
    const g = mk(13);
    playKid(g, 4);
    const k = g.s.lt!.kid!;
    k.sav = 0; k.inc = 4; // 家族の支援・給付が少ない家庭
    const pl = g.life.adultPaths();
    const p = pl.progs.find((x) => x.ok && x.rest > g.life.leaveMoney().total);
    expect(p).toBeTruthy();
    expect(g.life.becomeAdult({ path: 'school', prog: p!.id, home: true, goal: 'free' }).ok).toBe(false);
    expect(inChildhood(g.s)).toBe(true);
    const r = g.life.becomeAdult({ path: 'school', prog: p!.id, home: true, loan: true, goal: 'free' });
    expect(r.ok).toBe(true);
    expect(g.career.st.school?.prog ?? (g.career.st.school as any)?.id).toBeTruthy();
    const lt = g.s.lt!;
    expect(lt.loan!.bal).toBeGreaterThan(0);
    expect(g.life.liabilities()).toBeGreaterThanOrEqual(lt.loan!.bal);
    const bal = lt.loan!.bal;
    for (let i = 0; i < 8 * 60; i++) g.step();
    expect(lt.loan!.paid).toBe(0);
    expect(lt.loan!.bal).toBeGreaterThanOrEqual(bal);
  });

  test('実家と一人暮らし：実家は住居費0・食費の一部だけ', () => {
    const g = mk(14);
    playKid(g, 5);
    g.life.becomeAdult({ path: 'job', home: true, goal: 'free' });
    const a = g.life.billFor(true), b = g.life.billFor(false);
    expect(a.house).toBe(0);
    expect(b.house).toBeGreaterThan(0);
    expect(a.food).toBeLessThan(b.food);
    expect(a.total).toBeLessThan(b.total);
    expect(g.s.lt!.home).toBe(true);
    expect(g.life.setHome(false).ok).toBe(true);
    expect(g.s.lt!.home).toBe(false);
  });
});

describe('年齢の境界と保存', () => {
  test('子ども時代 239→240日で1歳、4319→4320日で18歳', () => {
    const g = mk(21);
    const k = g.s.lt!.kid!;
    k.d = 239; expect(g.life.age()).toBe(0); expect(lifeAgeOf(g.s)).toBe(0);
    k.d = 240; expect(g.life.age()).toBe(1); expect(lifeAgeOf(g.s)).toBe(1);
    k.d = 4319; expect(g.life.age()).toBe(17); expect(lifeAgeOf(g.s)).toBe(17);
    k.d = 4320; expect(g.life.age()).toBe(18); expect(lifeAgeOf(g.s)).toBe(18);
  });
  test('本編 19,199→19,200日で80歳（完結）。親の世帯216か月・自分の生活744か月', () => {
    const g = mk(22);
    playKid(g, 6);
    g.life.becomeAdult({ path: 'job', home: true, goal: 'free' });
    const lt = g.s.lt!;
    expect(lt.kid!.months).toBe(KID_MONTHS);
    // 80歳の手前まで飛ばす：開始日をずらし、これまでの精算の回数をそろえる
    const d = g.day, left = 41;
    lt.day0 = d - (BIRTH_LIFE_DAYS - left);
    lt.last = d;
    lt.months = Math.floor((BIRTH_LIFE_DAYS - KID_DAYS - left) / 20);
    expect(lifeAgeOf(g.s, lt.day0 + 19_199)).toBe(79);
    expect(lifeAgeOf(g.s, lt.day0 + 19_200)).toBe(80);
    let guard = 0;
    while (!lt.done && guard++ < 8 * 60) g.step();
    expect(lt.done).toBeTruthy();
    expect(lt.done!.age).toBe(80);
    expect(lt.months).toBe(MAIN_MONTHS);
    expect(g.life.elapsed()).toBe(BIRTH_LIFE_DAYS);
    expect(lt.done!.birth?.sav).toBe(Math.round(lt.kid!.sav));
    expect(lt.done!.decades[0].age).toBe(0);
    expect(lt.done!.decades.length).toBe(8);
    expect(g.frozen()).toBe(true);
  });
  test('0・1・6・12・15・18・20・80歳で保存して読み込むと、年齢・家庭・台帳が同じ', () => {
    const g = mk(23);
    const check = (want: number) => {
      const g2 = reload(g);
      expect(validate(JSON.parse(serialize(g2.s)).data ?? g2.s)).toBe(true);
      expect(g2.life.age()).toBe(want);
      if (JSON.stringify(g2.s.lt!.birth) !== JSON.stringify(g.s.lt!.birth)) console.log(JSON.stringify(g2.s.lt!.birth), JSON.stringify(g.s.lt!.birth));
      expect(g2.s.lt!.birth).toEqual(g.s.lt!.birth);
      expect(g2.s.lt!.kid!.sav).toBe(g.s.lt!.kid!.sav);
      expect(g2.s.cash).toBe(g.s.cash);
      expect(lifeAgeOf(g2.s)).toBe(want);
      return g2;
    };
    check(0);
    for (const a of [1, 6, 12, 15]) { playKid(g, 7, a); while (g.life.age() < a) { g.life.kidNext(); const e = g.life.kidPending(); if (e) g.life.kidChoose(g.life.kidOptions(e).find((o) => o.ok)!.id); } check(g.life.age()); }
    playKid(g, 7);
    check(18);
    const g18 = reload(g);
    g18.life.becomeAdult({ path: 'job', home: true, goal: 'free' });
    expect(reload(g18).life.age()).toBe(18);
    // 20歳：本編を2年進める
    const lt = g18.s.lt!;
    lt.day0 -= 480; lt.last = g18.day; lt.months += 24;
    expect(reload(g18).life.age()).toBe(20);
    expect(gambleBlock(g18.s)).toBe('');
    // 80歳
    lt.day0 = g18.day - BIRTH_LIFE_DAYS + 1; lt.months = MAIN_MONTHS - 1;
    while (!lt.done) g18.step();
    const g80 = reload(g18);
    expect(g80.life.age()).toBe(80);
    expect(g80.s.lt!.done!.age).toBe(80);
  });
  test('20歳から始めた人生（v33のセーブ）は、そのまま20歳から（出生を後から抽選しない）', () => {
    const g = new Game(startLifetime(newState('normal', 31), 'time'), new SeededRng(32));
    const g2 = reload(g);
    expect(g2.life.a0()).toBe(20);
    expect(g2.life.age()).toBe(20);
    expect(g2.s.lt!.birth).toBeUndefined();
    expect(g2.s.lt!.kid).toBeUndefined();
    expect(gambleBlock(g2.s)).toBe('');
    expect(g2.frozen()).toBe(false);
  });
});

describe('子ども時代の選択が大人になって戻ってくる', () => {
  const run = (g: Game, months: number) => { const l = g.life as any; for (let i = 0; i < months; i++) { l.triggers(g.day + i * 20); } };
  test('秘密基地の友達の起業・図書館の独学・地域の教室（子どもの頃の選択と人物を参照）', () => {
    const g = mk(41);
    const l = g.life;
    // 選択を固定して18歳まで
    let n = 0;
    const pick: Record<string, string> = { school6: 'craft', after8: 'library', side16: 'tutor', quarrel9: 'sorry' };
    while (!l.kidReady() && n++ < 200) {
      l.kidNext();
      const e = l.kidPending();
      if (e) { const os = l.kidOptions(e).filter((o) => o.ok); l.kidChoose((os.find((o) => o.id === pick[e.id]) ?? os[0]).id); }
    }
    l.becomeAdult({ path: 'job', home: true, goal: 'free' });
    const lt = g.s.lt!;
    const craft = lt.people.find((p) => p.id === lt.kid!.fr.craft)!;
    expect(craft.ck).toBe('craft');
    // 24歳から、月に1回の判定を進める（同時に進むのは1系統だけ。答えたら次へ）
    lt.day0 -= 6 * 240;
    const why: Record<number, string> = {};
    for (let m = 0; m < 600 && Object.keys(why).length < 3; m++) {
      if (m === 200) lt.day0 -= 12 * 240; // 地域の教室は35歳から
      run(g, 1);
      for (const c of lt.chains.filter((c) => c.k === 'kid' && c.st < 9)) {
        const a = lt.ask.find((x) => x.chain === c.id);
        if (a) { why[c.n!.v] = a.why; l.answer(a.id, a.choices.find((x) => x.id !== 'pass')!.id); }
        c.st = 9; c.end = 'none';
      }
    }
    expect(why[1]).toMatch(/秘密基地/);
    expect(lt.chains.find((c) => c.k === 'kid' && c.n?.v === 1)!.pid).toBe(craft.id);
    expect(why[2]).toMatch(/図書館/);
    expect(why[3]).toMatch(/地域の子/);
  });
});
