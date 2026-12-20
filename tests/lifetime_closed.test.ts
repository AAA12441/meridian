// v38：人生モードの終了（ユーザーの指示）。新しく始められず、人生モードのセーブは読み込み時に無限モードへ切り替わる
import { afterEach, expect, test } from 'vitest';
import { Game, newState, startBirthLifetime, startLifetime } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { deserialize, serialize, validate } from '../src/engine/save';
import { TICKS_PER_DAY } from '../src/engine/data';
import { testFlags } from '../src/engine/features';

const run = (g: Game, days: number) => { for (let i = 0; i < days * TICKS_PER_DAY; i++) g.step(); };
const ledgerSum = (g: Game) => (g.s.ledger ?? []).reduce((a, l: any) => a + l.amount, 0);
const reload = (g: Game, seed = 9) => new Game(deserialize(serialize(g.s)), new SeededRng(seed));
const closedNews = (g: Game) => g.s.news.filter((x) => x.title === '人生モードを終了しました').length;
afterEach(() => { testFlags.life = false; });

test('無限モードのセーブは何も変わらない', () => {
  const g = new Game(newState('normal', 1), new SeededRng(1));
  run(g, 3);
  const g2 = reload(g);
  const news = g2.s.news.length, cash = g2.s.cash, nw = g2.totalAssets();
  expect(g2.mode).toBe('endless');
  expect(g2.s.mode).toBe(g.s.mode);
  expect(g2.s.lt).toBe(undefined);
  expect(g2.closeLifetimeMode()).toBe(null);
  expect(closedNews(g2)).toBe(0);
  expect(g2.s.news.length).toBe(news);
  expect(g2.s.cash).toBe(cash);
  expect(g2.totalAssets()).toBe(nw);
});

test('18歳以降の人生モードのセーブは、資産を変えずに無限モードへ切り替わる（1回だけ）', () => {
  testFlags.life = true;
  const g = new Game(startLifetime(newState('normal', 2)), new SeededRng(2));
  run(g, 30);
  expect(g.mode).toBe('lifetime');
  const nw = g.totalAssets(), cash = g.s.cash;
  testFlags.life = false;
  const g2 = reload(g);
  expect(g2.mode).toBe('endless');
  expect(g2.frozen()).toBe(false);
  expect(g2.life.on).toBe(false);
  expect(Math.abs(g2.totalAssets() - nw)).toBeLessThan(1);
  expect(g2.s.cash).toBe(cash);
  expect(g2.s.lt?.carried).toBe(g2.day);
  expect(g2.s.lt?.ask.length).toBe(0);
  expect(closedNews(g2)).toBe(1);
  expect(validate(deserialize(serialize(g2.s)))).toBe(true);
  // 読み込み直しても2回目は起きない。その後も普通に進む
  const g3 = reload(g2, 10);
  expect(closedNews(g3)).toBe(1);
  run(g3, 25);
  expect(g3.mode).toBe('endless');
  const c = g3.s.companies.find((x) => x.status === 'listed' && x.price > 0 && x.price < g3.s.cash)!;
  expect(g3.marketOrder(c.id, 'buy', 1).ok).toBe(true);
});

test('子ども時代のセーブは、貯金と独立祝いを1回だけ現金に移して切り替わる（取引履歴と一致）', () => {
  testFlags.life = true;
  const g = new Game(startBirthLifetime(newState('normal', 3)), new SeededRng(3));
  expect(g.life.isChild()).toBe(true);
  expect(g.frozen()).toBe(true);
  const money = g.life.leaveMoney().total;
  const cash0 = g.s.cash, led0 = ledgerSum(g);
  testFlags.life = false;
  const g2 = reload(g);
  expect(g2.mode).toBe('endless');
  expect(g2.frozen()).toBe(false);
  expect(g2.s.cash - cash0).toBe(money);
  expect(Math.round(ledgerSum(g2) - led0)).toBe(money);
  expect(closedNews(g2)).toBe(1);
  const g3 = reload(g2, 11);
  expect(g3.s.cash).toBe(g2.s.cash);
  expect(closedNews(g3)).toBe(1);
  run(g3, 5);
  expect(g3.s.tick).toBeGreaterThan(g2.s.tick);
});

test('80歳で完結した（振り返り専用だった）セーブも、続きから遊べるようになる', () => {
  testFlags.life = true;
  const g = new Game(startLifetime(newState('normal', 4)), new SeededRng(4));
  run(g, 5);
  g.s.lt!.done = { day: g.day } as never;
  expect(g.frozen()).toBe(true);
  testFlags.life = false;
  const g2 = reload(g);
  expect(g2.frozen()).toBe(false);
  expect(g2.mode).toBe('endless');
});

test('生活費の未払いは負債のまま残り、月に1回の返済だけが続く', () => {
  testFlags.life = true;
  const g = new Game(startLifetime(newState('normal', 5)), new SeededRng(5));
  run(g, 3);
  g.s.lt!.arrears = 50_000;
  testFlags.life = false;
  const g2 = reload(g);
  const nw = g2.totalAssets();
  expect(g2.life.liabilities()).toBe(50_000);
  run(g2, 25);
  expect(g2.s.lt!.arrears).toBeLessThan(50_000);
  expect(nw).toBeGreaterThan(-Infinity);
});
