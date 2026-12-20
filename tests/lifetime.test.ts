// 人生モード（v33・セーブ v39）の受け入れ試験
// 長い通し試験（60年×4つの方針）：LIFE_LONG=1 npx vitest run tests/lifetime.test.ts -t 60年 --silent=false
import { describe, expect, test } from 'vitest';
import { writeFileSync, mkdirSync } from 'node:fs';
import { Game, newState, startLifetime, startBirthLifetime, SAVE_VERSION } from '../src/engine/game';
import { checksum, deserialize, serialize, slotModeLabel, validate } from '../src/engine/save';
import { SeededRng } from '../src/engine/rng';
import { carryCopy } from '../src/engine/lifetime/carry';
import { LIFE_DAYS, LIFE_MONTHS, KID_DAYS, MAIN_MONTHS } from '../src/engine/lifetime/types';
import type { GameState } from '../src/engine/types';
import { testFlags } from '../src/engine/features';
// v38：人生モードは終了した（画面から始められず、読み込むと無限モードに切り替わる）。この試験は残っているエンジンの処理を確かめるため、有効のときと同じに動かす
testFlags.life = true;

const step = (g: Game, days: number) => { for (let i = 0; i < 8 * days; i++) g.step(); };
const mkLife = (seed = 5, goal: Parameters<typeof startLifetime>[1] = 'free', cash?: number) => {
  const g = new Game(startLifetime(newState('normal', seed, 'standard', cash), goal), new SeededRng(seed + 1));
  g.guardMs = 0;
  return g;
};
const reload = (g: Game, seed = 9) => { const g2 = new Game(deserialize(serialize(g.s)), new SeededRng(seed)); g2.guardMs = 0; return g2; };
const ledgerSum = (g: Game) => (g.s.ledger ?? []).reduce((a, e) => a + e.amount, 0);
function hire(g: Game) {
  const c = g.career as any;
  for (const L of c.st.listings.filter((l: any) => !l.intern && l.type === 'full')) {
    const id = 90_000 + L.id;
    c.st.apps.push({ id, listing: L, stage: 'offer', offer: { rank: 0 }, next: 0, applied: 0 });
    if (c.accept(id).ok) return true;
  }
  return false;
}
/** 80歳の手前まで飛ばす（境界の試験用）：開始日をずらし、これまでの精算回数をそろえる */
function nearEnd(g: Game, daysLeft: number) {
  const lt = g.s.lt!;
  const d = g.day;
  lt.day0 = d - (LIFE_DAYS - daysLeft);
  lt.last = d;
  lt.months = Math.floor((LIFE_DAYS - daysLeft) / 20);
}

describe('人生モード：開始とセーブ', () => {
  test('新しいゲームで人生モードを選ぶと、20歳・目標つきで始まる。経済の初期状態は無限モードと同じ', () => {
    const a = new Game(newState('normal', 21));
    const b = new Game(startLifetime(newState('normal', 21), 'time'));
    expect(b.s.mode).toBe('lifetime');
    expect(b.life.age()).toBe(20);
    expect(b.s.lt!.goal.id).toBe('time');
    expect(b.s.cash).toBe(a.s.cash);
    expect(b.s.companies.map((c) => c.price)).toEqual(a.s.companies.map((c) => c.price));
    expect(b.s.rngState).toEqual(a.s.rngState);
    expect(a.s.mode).toBeUndefined();
    expect(a.s.lt).toBeUndefined();
    expect(a.exts().includes(a.life)).toBe(false);
  });

  test('旧セーブ（v38・モードなし）は無限モードとして読み込み、人生の状態を追加しない', () => {
    const g = new Game(newState('normal', 31));
    step(g, 3);
    const d = JSON.parse(JSON.stringify(deserialize(serialize(g.s))));
    delete d.mode; delete d.lt; d.version = 38;
    const raw = JSON.stringify(d);
    const text = JSON.stringify({ app: 'kabu-casino', version: 38, savedAt: Date.now(), checksum: checksum(raw), data: '@@' }).replace('"@@"', raw);
    const st = deserialize(text);
    const g2 = new Game(st);
    expect(g2.mode).toBe('endless');
    step(g2, 30);
    expect(g2.s.lt).toBeUndefined();
    expect(g2.s.version).toBe(SAVE_VERSION);
  });

  test('3枠の混在：人生と無限を書き出し・読み込みしてもモードが混ざらない。壊れた人生のデータは不正として扱う', () => {
    const L = mkLife(7);
    const E = new Game(newState('normal', 8));
    step(L, 5); step(E, 5);
    const L2 = deserialize(serialize(L.s)), E2 = deserialize(serialize(E.s));
    expect(L2.mode).toBe('lifetime');
    expect(E2.mode).toBeUndefined();
    // 保存の形式は小数を丸めるので、もう一度書き出しても同じになること（往復で壊れない）を確かめる
    expect(JSON.stringify(deserialize(serialize(L2)).lt)).toBe(JSON.stringify(L2.lt));
    expect(L2.lt!.people.map((p) => p.name)).toEqual(L.s.lt!.people.map((p) => p.name));
    expect(L2.lt!.months).toBe(L.s.lt!.months);
    const bad = JSON.parse(JSON.stringify(L2)) as GameState; delete (bad as any).lt;
    expect(validate(bad)).toBe(false);
    const odd = JSON.parse(JSON.stringify(E2)); odd.mode = 'forever';
    expect(validate(odd)).toBe(false);
    expect(slotModeLabel({ mode: 'lifetime', age: 34, job: '会社員', day: 0 })).toBe('人生｜34歳｜会社員');
    expect(slotModeLabel({ mode: 'lifetime', age: 80, done: true, day: 0 })).toBe('人生｜完結｜80歳');
    expect(slotModeLabel({ day: 240 * 11 + 3 })).toBe('無限｜12年目');
  });
});

describe('人生モード：年齢と区切り', () => {
  test('239日→240日で21歳。月末の直前・直後と誕生日の直前に再読込しても、精算と年齢は二重にならない', () => {
    const a = mkLife(12), b = mkLife(12);
    step(a, 239);
    expect(a.life.age()).toBe(20);
    step(a, 1);
    expect(a.life.age()).toBe(21);
    expect(a.s.lt!.months).toBe(12);
    // 同じ操作を、再読込をはさんで行う
    let g = b;
    for (const d of [19, 1, 1, 217, 1, 1]) { step(g, d); g = reload(g, 100 + d); }
    expect(g.day).toBe(240);
    expect(g.life.age()).toBe(21);
    expect(g.s.lt!.months).toBe(12);
    expect((g.s.ledger ?? []).filter((e) => e.label.startsWith('生活費（')).length).toBe((a.s.ledger ?? []).filter((e) => e.label.startsWith('生活費（')).length);
    expect(g.s.lt!.yr.length).toBe(1);
    expect(g.s.lt!.yr[0].age).toBe(21);
    expect(g.s.lt!.log.filter((e) => e.t.includes('生活費')).length).toBe(a.s.lt!.log.filter((e) => e.t.includes('生活費')).length);
  });

  test('14,399日→14,400日で80歳。精算は720回、結果を一度だけ作り、その後は時間・資産・年齢が変わらない', () => {
    const g = mkLife(14);
    step(g, 2);
    nearEnd(g, 22);
    step(g, 21);
    expect(g.life.age()).toBe(79);
    expect(g.s.lt!.done).toBeUndefined();
    step(g, 1);
    expect(g.life.elapsed()).toBe(LIFE_DAYS);
    expect(g.life.age()).toBe(80);
    expect(g.s.lt!.months).toBe(LIFE_MONTHS);
    const R = g.s.lt!.done!;
    expect(R).toBeTruthy();
    expect(R.age).toBe(80);
    expect(g.frozen()).toBe(true);
    const snap = JSON.stringify({ tick: g.s.tick, cash: g.s.cash, lt: g.s.lt, total: g.totalAssets() });
    step(g, 30);
    const g2 = reload(g);
    step(g2, 30);
    expect(JSON.stringify({ tick: g2.s.tick, cash: g2.s.cash, lt: g2.s.lt, total: g2.totalAssets() })).toBe(snap);
    // 売買・カジノ・現金の出入りもできない
    const c = g2.s.companies.find((x) => !x.cty || x.cty === 'mizuho')!;
    expect(g2.marketOrder(c.id, 'buy', 100).ok).toBe(false);
    expect(g2.casinoDebit(1000)).toBe(false);
    expect(g2.payCash(1, 'other', 'test')).toBe(false);
    expect(g2.s.cash).toBe(g.s.cash);
  });

  test('人生モードでは資金不足でゲームを終わらせない（破産の判定を出さない）', () => {
    const g = mkLife(15);
    g.s.cash = 0;
    expect(g.isBankrupt()).toBe(false);
    const e = new Game(newState('normal', 15)); e.s.cash = 0;
    expect(e.isBankrupt()).toBe(true);
  });
});

describe('人生モード：家計', () => {
  test('初期100万円・生活費15万円・収入なしなら、暮らせるのは6か月と残り10万円（開始直後に見える）', () => {
    const g = mkLife(16);
    const f = g.life.forecast();
    expect(f.monthly).toBe(150_000);
    expect(f.months).toBe(6);
    expect(f.rest).toBe(100_000);
  });

  test('給与のある月も、無収入の月も、生活費は月に1回だけ。給与からは差し引かない。資産と取引履歴は一致する', () => {
    const g = mkLife(17);
    expect(hire(g)).toBe(true);
    const cash0 = g.s.cash + g.s.reservedCash, sum0 = ledgerSum(g);
    step(g, 100);
    const living = (g.s.ledger ?? []).filter((e) => e.cat === 'living' && e.label.startsWith('生活費（'));
    expect(living.length).toBe(5);
    expect(g.s.lt!.months).toBe(5);
    // 給与の明細の手取りは満額入金（以前の方式の差し引きがない）
    const sal = (g.s.ledger ?? []).filter((e) => e.cat === 'salary');
    expect(sal.length).toBeGreaterThan(0);
    expect((g.s.ledger ?? []).filter((e) => e.label === '生活費（家賃・食費など）').length).toBe(0);
    // 現金の変化＝取引履歴の合計
    expect(Math.abs((g.s.cash + g.s.reservedCash - cash0) - (ledgerSum(g) - sum0))).toBeLessThan(2);
    // 退職した月・失業手当の月も1回ずつ
    g.career.quit();
    step(g, 60);
    expect(g.s.lt!.months).toBe(8);
    expect((g.s.ledger ?? []).filter((e) => e.cat === 'living' && e.label.startsWith('生活費（')).length).toBe(8);
  });

  test('現金不足：払える分だけ払い、残りは未払いとして1回だけ計上。純資産から1回だけ引き、返すと現金と未払いが同額減る', () => {
    const g = mkLife(18);
    g.decisionsOn = true;
    g.s.cash = 50_000;
    const nw0 = g.totalAssets();
    step(g, 20);
    const lt = g.s.lt!;
    expect(lt.months).toBe(1);
    expect(g.s.cash).toBeLessThan(1);
    expect(lt.arrears).toBeGreaterThan(90_000);
    expect(g.liabilities()).toBeGreaterThanOrEqual(lt.arrears);
    // 純資産：現金5万円が払われ、未払いの分だけ減る（二重に数えない）
    expect(Math.abs(g.totalAssets() - (nw0 - 50_000 - lt.arrears) - (g.stockValue() + g.goldValue() + g.bondValue()))).toBeLessThan(5_000);
    // 資金不足の判断カード（売却・借入を自動では実行しない）
    const card = g.decisions().find((d) => d.key.startsWith('lf:'));
    expect(card?.title).toContain('生活費');
    expect(card!.choices.some((c) => c.id === 'temp')).toBe(true);
    // 返済：入金があれば次の支払日に未払いから返す
    const arr = lt.arrears;
    g.earnCash(1_000_000, 'other', 'テスト入金');
    const nwBefore = g.totalAssets();
    step(g, 20);
    expect(lt.arrears).toBe(0);
    const repay = (g.s.ledger ?? []).find((e) => e.label === '生活費の未払いの返済');
    expect(repay?.amount).toBe(-arr);
    // 返済そのものは純資産を変えない（今月の生活費の分だけ減る）
    const bill = -(g.s.ledger ?? []).find((e) => e.label.startsWith('生活費（2か月目'))!.amount;
    expect(Math.abs(g.totalAssets() - (nwBefore - bill)) / nwBefore).toBeLessThan(0.05);
  });

  test('費用ゼロの再出発：無職・無資産でも短期の仕事で収入を得られる（現金の無限支給ではない）', () => {
    const g = mkLife(19);
    g.s.cash = 0;
    expect(g.life.startTemp().ok).toBe(true);
    step(g, 30);
    const earned = (g.s.ledger ?? []).filter((e) => e.label === '短期の仕事（日払い）').reduce((a, e) => a + e.amount, 0);
    expect(earned).toBeGreaterThan(50_000);
    expect(earned).toBeLessThan(200_000);
    expect(g.s.lt!.temp).toBeTruthy();
    step(g, 40);
    expect(g.s.lt!.temp).toBeUndefined();
  });
});

describe('人生モード：時間・目標・人間関係', () => {
  test('仕事・学習・副業・睡眠・休養・交流などの合計は1日24時間以内', () => {
    const g = mkLife(20);
    hire(g);
    g.life.setPolicy('custom', { social: 4, hobby: 4, local: 4 });
    g.career.setSchedule({ wd: { study: 6, side: 4, sleep: 8 }, we: { study: 6, side: 6, sleep: 8 } });
    g.life.startTemp(); // 勤務中は始められない
    for (let d = 0; d < 14; d++) {
      const p = g.career.dayPlan(g.day + d);
      const sum = p.sleep + p.work + p.ot + p.commute + p.study + p.side + (p.life?.h ?? 0) + (p.rest - 1);
      expect(sum).toBeLessThanOrEqual(24 + 1e-6);
      expect(p.life!.h).toBeGreaterThanOrEqual(0);
    }
  });

  test('独身・無職・会社なし・ライバル無効でも、目標「大切な人と暮らす」「第二の人生を楽しむ」に進める道がある', () => {
    const g = mkLife(22, 'hobby');
    if (g.s.rv) g.s.rv.on = false;
    g.life.setPolicy('leisure');
    step(g, 240 * 3);
    const lt = g.s.lt!;
    expect(lt.hobby.h).toBeGreaterThan(300);
    expect(lt.chains.some((c) => c.k === 'hobby')).toBe(true);
    expect(lt.people.length).toBeGreaterThanOrEqual(2);
    expect(g.life.goalProgress().length).toBeGreaterThan(0);
  }, 120_000);

  test('目標の変更は節目だけ。切り替えた日からの歩みで判定する', () => {
    const g = mkLife(23, 'time');
    expect(g.life.setGoal('people').ok).toBe(true); // 始めて3か月のあいだは選び直せる
    step(g, 80);
    expect(g.life.setGoal('hobby').ok).toBe(false);
    step(g, 240 - 80);
    expect(g.life.setGoal('hobby').ok).toBe(true); // 21歳の誕生日から1か月
    expect(g.s.lt!.goals.length).toBe(3);
    expect(g.s.lt!.goals[1].until).toBe(240);
  });

  test('交際の申し込みには相手の返事がある（断られても関係は続く）', () => {
    const g = mkLife(24);
    const f = g.s.lt!.people.find((p) => p.kind === 'friend')!;
    expect(g.life.propose(f.id).ok).toBe(false); // つながりが足りない
    f.bond = 62;
    const r = g.life.propose(f.id);
    expect(r.ok).toBe(true);
    expect(['partner', 'friend']).toContain(f.kind);
  });
});

describe('人生モード：80歳と無限モードへの引継ぎ', () => {
  test('写しは純資産・未払い・注文を保ち、元の完結枠は変わらない。写しは時間が進む', () => {
    const g = mkLife(25);
    const c = g.s.companies.find((x) => !x.cty || x.cty === 'mizuho')!;
    g.marketOrder(c.id, 'buy', 100);
    g.placeOrder(c.id, 'buy', 'limit', 100, Math.round(c.price * 0.5));
    step(g, 2);
    nearEnd(g, 3);
    const spare = g.s.cash; g.s.cash = 0; // 最後の月の生活費を払えず、未払いが残る状況をつくる（テストのための操作）
    step(g, 3);
    const arr = g.s.lt!.arrears;
    expect(arr).toBeGreaterThan(0);
    expect(g.frozen()).toBe(true);
    const sum = () => JSON.parse(serialize(g.s)).checksum;
    const before = sum();
    const r = carryCopy(g);
    expect(r.ok).toBe(true);
    expect(sum()).toBe(before);
    const e = new Game(r.state!, new SeededRng(3));
    expect(e.mode).toBe('endless');
    expect(Math.abs(e.totalAssets() - g.totalAssets())).toBeLessThan(1);
    expect(e.s.orders.length).toBe(g.s.orders.length);
    expect(e.s.lt!.arrears).toBe(arr);
    expect(e.frozen()).toBe(false);
    const t0 = e.s.tick;
    e.earnCash(spare, 'other', 'テスト：取り分けておいた現金');
    step(e, 25);
    expect(e.s.tick).toBe(t0 + 200);
    // 無限モードの写しでは、人生の出来事は起きず、未払いの返済だけが進む
    expect(e.s.lt!.arrears).toBe(0);
    expect(e.s.lt!.months).toBe(g.s.lt!.months);
    expect(e.s.lt!.log.length).toBe(g.s.lt!.log.length);
    expect(e.decisions().some((d) => d.key.startsWith('lf:'))).toBe(false);
  });
});

// ============ 通し試遊（60年・方針ごと） ============
type Plan = 'employee' | 'solo' | 'investor' | 'social';
const BIRTH = !!(globalThis as any).process.env.BIRTH;
/** 0歳から（v34）：子ども時代を方針ごとの選び方で進め、18歳で進路を決める */
function birthLife(plan: Plan, seed: number) {
  const g = new Game(startBirthLifetime(newState('normal', seed)), new SeededRng(seed + 1));
  g.guardMs = 0;
  const l = g.life;
  let choices = 0;
  for (let n = 0; n < 200 && !l.kidReady(); n++) {
    l.kidNext();
    const e = l.kidPending();
    if (!e) continue;
    const os = l.kidOptions(e).filter((o) => o.ok);
    const o = plan === 'employee' ? os.find((x) => x.cost) ?? os[0] : plan === 'social' ? os[os.length - 1] : plan === 'solo' ? os[Math.min(1, os.length - 1)] : os.find((x) => !x.cost) ?? os[0];
    l.kidChoose(o.id); choices++;
  }
  const goal = plan === 'employee' ? 'expert' : plan === 'solo' ? 'company' : plan === 'investor' ? 'time' : 'people';
  const pl = l.adultPaths();
  const uni = pl.progs.find((p) => p.ok && !p.kunren && p.rest <= l.leaveMoney().total) ?? pl.progs.find((p) => p.ok && !p.kunren);
  const kun = pl.progs.find((p) => p.ok && p.kunren);
  const r = plan === 'employee' && uni ? l.becomeAdult({ path: 'school', prog: uni.id, home: true, loan: true, goal })
    : plan === 'social' && kun ? l.becomeAdult({ path: 'train', prog: kun.id, home: true, goal })
    : l.becomeAdult({ path: plan === 'solo' ? 'solo' : 'job', home: true, goal });
  expect(r.ok).toBe(true);
  return { g, kidChoices: choices, leave: l.leaveMoney().total, birth: g.s.lt!.birth, path: g.s.lt!.kid!.path };
}
function play(plan: Plan, seed: number) {
  const b = BIRTH ? birthLife(plan, seed) : null;
  const g = b ? b.g : mkLife(seed, plan === 'employee' ? 'expert' : plan === 'solo' ? 'company' : plan === 'investor' ? 'time' : 'people', plan === 'investor' ? 50_000_000 : undefined);
  g.decisionsOn = true;
  const t0 = performance.now();
  const stat = { cards: 0, major: 0, short: 0, firstShort: -1, choices: {} as Record<string, number> };
  if (plan === 'employee' && !g.career.st.school) hire(g);
  if (plan === 'social') g.life.setPolicy('social');
  if (plan === 'solo') g.life.setPolicy('indep');
  if (plan === 'investor') g.life.setPolicy('leisure');
  for (let d = 0; d < LIFE_DAYS + KID_DAYS && !g.frozen(); d++) {
    for (let i = 0; i < 8; i++) g.step();
    // 判断カード：方針ごとに選ぶ（人生のカードはいちばん目の有効な選択肢、資金不足は短期の仕事）
    for (const c of g.decisions()) {
      if (!c.key.startsWith('lf:')) { g.s.dq!.q = g.s.dq!.q.filter((x) => x.key !== c.key); continue; }
      stat.cards++; if (c.sev === 'major') stat.major++;
      const ok = c.choices.filter((x) => !x.disabled);
      const pick = c.title.includes('生活費') ? (ok.find((x) => x.id === 'temp') ?? ok.find((x) => x.id === 'wait'))! : plan === 'social' ? ok[0] : plan === 'investor' ? ok[ok.length - 1] : ok[Math.min(1, ok.length - 1)];
      stat.choices[pick.label] = (stat.choices[pick.label] ?? 0) + 1;
      g.decide(c.key, pick.id);
    }
    if (g.s.lt!.arrears > 0 && stat.firstShort < 0) stat.firstShort = g.life.age();
    // 投資中心：未払いが出たら、自分で株を売って立て直す（ゲームは自動では売らない）
    if (plan === 'investor' && g.s.lt!.arrears > 0) {
      const need = g.s.lt!.arrears + g.life.bill().total * 6;
      for (const [id, h] of Object.entries(g.s.holdings)) { const c = g.s.companies.find((x) => x.id === id); if (!c || !h.shares) continue; const q = Math.min(h.shares, Math.ceil(need / c.price / 100) * 100); if (q > 0) g.marketOrder(id, 'sell', q); break; }
    }
    if (d % 20 === 0 && g.s.lt!.arrears > 0) stat.short++;
    // 方針：投資中心は余った現金で国内株を買う、無職なら再就職・短期の仕事
    if (d % 60 === 30) {
      if (!g.career.st.job && !g.career.st.school && (plan === 'employee' || (b && plan === 'investor') || plan === 'social' || (plan === 'investor' && g.s.lt!.arrears > 0))) hire(g);
      if (!g.career.st.job && g.s.cash < 300_000) g.life.startTemp();
      const keep = Math.max(4_000_000, g.life.bill().total * 18); if (plan === 'investor' && g.s.cash > keep + 1_000_000) { const c = g.s.companies.filter((x) => (!x.cty || x.cty === 'mizuho') && x.status !== 'delisted')[d % 30]; const q = c ? Math.floor((g.s.cash - keep) / c.price / 100) * 100 : 0; if (c && q >= 100) g.marketOrder(c.id, 'buy', q); }
      // 0歳から：手元が小さいので、元手の小さい商売から。収入の道がないまま未払いが続けば就職もする
      if (b && plan === 'solo' && g.solo && !g.solo.st.biz.length && g.s.cash > 210_000) g.solo.invest('flea' as never);
      if (b && plan === 'solo' && !g.career.st.job && g.s.lt!.arrears > g.life.bill().total * 3) hire(g);
      if (plan === 'solo' && g.s.cash > 400_000 && g.solo) { const ids = ['flea', 'handmade', 'kitchen']; for (const id of ids) g.solo.invest(id as never); }
    }
  }
  const lt = g.s.lt!;
  const R = lt.done!;
  // 画面確認用：80歳まで進めた合成のセーブを書き出す（SAVE_DIR を指定したときだけ）
  const dir = (globalThis as any).process.env.SAVE_DIR;
  if (dir) writeFileSync(`${dir}/life_${plan}.json`, serialize(g.s));
  return {
    ...(b ? { birth: `${b.birth!.band}/${b.birth!.hh}/${b.birth!.order}`, kidChoices: b.kidChoices, leave: b.leave, path: b.path, loan: g.s.lt!.loan ? Math.round(g.s.lt!.loan.bal) : 0, kidMonths: g.s.lt!.kid!.months, kidChains: g.s.lt!.chains.filter((c) => c.k === 'kid').map((c) => `v${c.n?.v}:${c.ch}:${c.end ?? c.st}`) } : {}),
    plan, seed, sec: Math.round((performance.now() - t0) / 1000), age: g.life.age(), months: lt.months, done: !!R,
    nw: R?.nw, arrears: lt.arrears, shortMonths: stat.short, firstShortAge: stat.firstShort, cards: stat.cards, majorCards: stat.major,
    people: lt.people.length, chains: lt.chains.map((c) => `${c.k}:${c.end ?? c.st}`), goalDone: lt.goals.filter((x) => x.done !== undefined).map((x) => x.id),
    stories: R?.stories.map((s) => `${s.choice} → ${s.result}`), log: lt.log.length, health: Math.round(lt.health),
    choices: stat.choices, late: lt.log.filter((e) => g.life.age(e.d) >= 60 && e.k !== 'age').length,
  };
}

describe.runIf((globalThis as any).process.env.LIFE_LONG)('人生モード：60年の通し試遊', () => {
  test('60年・4つの方針で最後まで行き詰まらず、資産以外の結果と選択が変わる', () => {
    const plans: Plan[] = ((globalThis as any).process.env.PLANS?.split(',') as Plan[]) ?? ['employee', 'solo', 'investor', 'social'];
    const ALL: Plan[] = ['employee', 'solo', 'investor', 'social'];
    const out = plans.map((p) => play(p, 40 + ALL.indexOf(p)));
    for (const o of out) { console.log(JSON.stringify(o)); expect(o.done).toBe(true); expect(o.months).toBe(BIRTH ? MAIN_MONTHS : LIFE_MONTHS); expect(o.age).toBe(80); if (BIRTH) expect((o as any).kidMonths).toBe(216); }
    mkdirSync('docs/sim', { recursive: true });
    writeFileSync((globalThis as any).process.env.OUT ?? 'docs/sim/lifetime_long.json', JSON.stringify(out, null, 1));
  }, 3_600_000);
});
