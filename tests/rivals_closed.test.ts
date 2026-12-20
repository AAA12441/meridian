// v38：ライバル機能の終了（ユーザーの指示）。新しいゲームには人物を作らず、ライバルのいるセーブは1回だけ精算して止める
import { afterEach, expect, test } from 'vitest';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { deserialize, serialize, validate } from '../src/engine/save';
import { TICKS_PER_DAY } from '../src/engine/data';
import { testFlags } from '../src/engine/features';
import { dqOf } from '../src/engine/decide';

const run = (g: Game, days: number) => { for (let i = 0; i < days * TICKS_PER_DAY; i++) g.step(); };
const ledgerSum = (g: Game) => (g.s.ledger ?? []).reduce((a, l: any) => a + l.amount, 0);
const reload = (g: Game, seed = 9) => new Game(deserialize(serialize(g.s)), new SeededRng(seed));
const closedNews = (g: Game) => g.s.news.filter((x) => x.title === 'ライバル機能を終了しました').length;
afterEach(() => { testFlags.rivals = false; });

test('新しいゲームにはライバルがいない・参加の確認も出ない', () => {
  const g = new Game(newState('normal', 1), new SeededRng(1));
  g.decisionsOn = true;
  expect(g.s.rv?.list.length).toBe(0);
  expect(g.s.rv?.on).toBe(false);
  expect(g.s.rv?.ask).toBeFalsy();
  run(g, 25);
  expect(g.s.rv?.list.length).toBe(0);
  expect(dqOf(g).q.some((c) => c.kind.startsWith('rv'))).toBe(false);
  expect(g.rivals.assets()).toBe(0);
  expect(closedNews(g)).toBe(0);
});

test('ライバルのいるセーブ：貸付・借入を精算して止め、純資産と取引履歴が一致する（1回だけ）', () => {
  testFlags.rivals = true;
  const g = new Game(newState('normal', 2), new SeededRng(2));
  run(g, 30);
  const st = g.s.rv!;
  expect(st.on).toBe(true);
  expect(st.list.length).toBeGreaterThan(0);
  const r = st.list.find((x) => x.st === 'active')!;
  // あなたがライバルに貸している100万円・ライバルから借りている30万円
  r.loans.push({ id: 'TL1', bal: 1_000_000, rate: 2, pay: 50_000, kind: 'player' } as never);
  st.pdebt.push({ id: 'TD1', rid: r.id, bal: 300_000, rate: 3, pay: 20_000, miss: 0, d: g.day });
  const nw = g.totalAssets(), cash = g.s.cash, led = ledgerSum(g);
  testFlags.rivals = false;
  const g2 = reload(g);
  expect(g2.s.rv!.on).toBe(false);
  expect(g2.s.rv!.end).toBeDefined();
  expect(g2.s.rv!.pdebt.length).toBe(0);
  expect(g2.rivals.assets()).toBe(0);
  expect(g2.s.cash - cash).toBe(700_000);
  expect(Math.round(ledgerSum(g2) - led)).toBe(700_000);
  expect(Math.abs(g2.totalAssets() - nw)).toBeLessThan(2);
  expect(closedNews(g2)).toBe(1);
  expect(validate(deserialize(serialize(g2.s)))).toBe(true);
  const g3 = reload(g2, 10);
  expect(closedNews(g3)).toBe(1);
  expect(g3.s.cash).toBe(g2.s.cash);
  const before = JSON.stringify(g3.s.rv!.list.map((x) => [x.id, x.cash]));
  run(g3, 25);
  expect(JSON.stringify(g3.s.rv!.list.map((x) => [x.id, x.cash]))).toBe(before);
});

test('現金で返しきれない借入は負債として残り、月に1回返済される', () => {
  testFlags.rivals = true;
  const g = new Game(newState('normal', 3), new SeededRng(3));
  run(g, 5);
  const r = g.s.rv!.list.find((x) => x.st === 'active')!;
  g.s.rv!.pdebt.push({ id: 'TD2', rid: r.id, bal: g.s.cash + 400_000, rate: 2, pay: 50_000, miss: 0, d: g.day });
  const nw = g.totalAssets();
  testFlags.rivals = false;
  const g2 = reload(g);
  expect(Math.abs(g2.totalAssets() - nw)).toBeLessThan(2);
  const left = g2.rivals.liabilities();
  expect(left).toBeGreaterThan(399_000);
  g2.s.cash += 1_000_000; // 返済の原資（試験用）
  run(g2, 25);
  expect(g2.rivals.liabilities()).toBeLessThan(left);
});
