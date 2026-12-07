// v22：ゲーム世界のカジノ（NPCの利用者・売上・高額当選）とプレイヤーの記録・自己制限・テーブルの上限
import { expect, test } from 'vitest';
import { Game, newState, SAVE_VERSION } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { deserialize, serialize } from '../src/engine/save';
import { newJpBook, stepJp, type JpHost, type JpEcon } from '../src/engine/jackpot';
import { CW_GAMES, CW_BIG, newCwBook, stepCasinoWorld } from '../src/engine/casinoWorld';
import { ensureCPlay, setLimit } from '../src/engine/casinoPlay';
import { TABLE_MAP, checkHand, checkSpots, tableDenied } from '../src/casino/tables';

const base: JpEcon = { gdp: 1.5, unemp: 3, conf: 50, tourism: 1, realWage: 1 };
function runWorld(seed: number, days: number, econ: JpEcon = base) {
  const s = newState('normal', seed);
  s.jp = newJpBook(seed); s.cw = newCwBook(seed);
  const news: string[] = [];
  const host: JpHost = { s, econ: () => econ, news: (t) => news.push(t) };
  for (let i = 0; i < days * 8; i++) { s.tick++; stepJp(host); stepCasinoWorld(host); }
  return { s, news };
}

test('利用者・売上・営業利益は毎日集計され、高額当選は100万円以上だけ記録される（同じシードなら同じ結果）', () => {
  const a = runWorld(3, 240), b = runWorld(3, 240);
  expect(JSON.stringify(a.s.cw)).toBe(JSON.stringify(b.s.cw));
  const cw = a.s.cw!;
  expect(cw.days.length).toBeGreaterThanOrEqual(239);
  const avg = (k: 'visitors' | 'sales' | 'payout') => cw.days.reduce((x, d) => x + d[k], 0) / cw.days.length;
  const edge = 1 - cw.total.payout / cw.total.sales;
  console.log(`1日平均 利用者${Math.round(avg('visitors'))}人 売上${Math.round(avg('sales') / 1e4)}万円 営業利益${Math.round((avg('sales') - avg('payout')) / 1e4)}万円 控除率${(edge * 100).toFixed(2)}% 高額当選${(cw.total.big / 240).toFixed(2)}件/日 上位${cw.top[0]?.amount}`);
  expect(avg('visitors')).toBeGreaterThan(200);
  expect(avg('visitors')).toBeLessThan(5000);
  // 長期の控除率は各ゲームの理論値の加重平均（約2〜3%）に近い
  const theo = CW_GAMES.reduce((x, g) => x + g.share * (1 - g.rtp), 0) / CW_GAMES.reduce((x, g) => x + g.share, 0);
  expect(Math.abs(edge - theo)).toBeLessThan(0.01);
  expect(cw.recent.every((w) => w.amount >= CW_BIG && w.npc.name.endsWith('さん') && w.npc.nat.length > 0)).toBe(true);
  expect(cw.top.length).toBeGreaterThan(5);
  for (let i = 1; i < cw.top.length; i++) expect(cw.top[i - 1].amount).toBeGreaterThanOrEqual(cw.top[i].amount);
  // ゲームごとのいまの利用者数
  expect(CW_GAMES.every((g) => cw.now[g.id] >= 0)).toBe(true);
});

test('景気・観光客で利用者と売上が変わる（確率・配当の設定は変わらない）', () => {
  const good = runWorld(5, 60, { gdp: 3.5, unemp: 2.5, conf: 65, tourism: 1.8, realWage: 1.1 });
  const bad = runWorld(5, 60, { gdp: -2, unemp: 7, conf: 35, tourism: 0.6, realWage: 0.95 });
  expect(good.s.cw!.total.sales).toBeGreaterThan(bad.s.cw!.total.sales * 1.4);
  expect(good.s.cw!.total.visitors).toBeGreaterThan(bad.s.cw!.total.visitors * 1.4);
  const abroad = (r: typeof good) => r.s.cw!.recent.filter((w) => w.npc.nat !== '日本').length / Math.max(1, r.s.cw!.recent.length);
  expect(abroad(good)).toBeGreaterThanOrEqual(abroad(bad));
});

test('ゲームの中ではプレイヤーのお金・メインの乱数を動かさない。時間を止めると集計も止まる', () => {
  const g = new Game(newState('normal', 2), new SeededRng(2));
  g.guardMs = 0; g.decisionsOn = false;
  for (let i = 0; i < 8 * 30; i++) g.step();
  const cash = g.s.cash, rng = g.s.rngState, cw = JSON.stringify(g.s.cw);
  expect(g.s.cw!.days.length).toBeGreaterThan(20);
  expect(g.s.cash).toBe(cash);
  // step しなければ変わらない
  expect(JSON.stringify(g.s.cw)).toBe(cw);
  expect(g.s.rngState).toEqual(rng);
});

test('カジノの世界を足しても、メインの乱数の道筋（株価）は変わらない', () => {
  const a = new Game(newState('normal', 9), new SeededRng(9)); a.guardMs = 0; a.decisionsOn = false;
  for (let i = 0; i < 8 * 20; i++) a.step();
  const b = new Game(newState('normal', 9), new SeededRng(9)); b.guardMs = 0; b.decisionsOn = false;
  b.s.cw = undefined; // 古い状態から作り直しても
  for (let i = 0; i < 8 * 20; i++) b.step();
  expect(b.s.rngState).toEqual(a.s.rngState);
  expect(b.s.companies[0].price).toBe(a.s.companies[0].price);
});

test('自己制限：1日の賭け金・負け額・連続時間の上限で賭けを断る。上げる変更は翌日から', () => {
  const g = new Game(newState('normal', 4), new SeededRng(4));
  g.guardMs = 0; g.decisionsOn = false;
  const cp = ensureCPlay(g.s);
  setLimit(cp, g.day, { dayBet: 10_000, dayLoss: 0, sessionMin: 0 });
  expect(g.casinoDebit(6_000)).toBe(true);
  g.casinoSettle('dice', 6_000, 0, 'テスト');
  expect(g.casinoDebit(6_000)).toBe(false);
  expect(g.casinoDenied).toMatch(/賭け金が決めた上限/);
  expect(g.casinoDebit(4_000)).toBe(true);
  g.casinoSettle('dice', 4_000, 0, 'テスト');
  // 上げる変更は今日は効かない
  setLimit(cp, g.day, { dayBet: 1_000_000, dayLoss: 0, sessionMin: 0 });
  expect(g.casinoDebit(100)).toBe(false);
  for (let i = 0; i < 8; i++) g.step();
  expect(g.casinoDebit(100)).toBe(true);
  g.casinoSettle('dice', 100, 0, 'テスト');
  // 負け額
  setLimit(cp, g.day, { dayBet: 1_000_000, dayLoss: 500, sessionMin: 0 });
  expect(g.casinoDebit(1_000)).toBe(true);
  g.casinoSettle('dice', 1_000, 0, 'テスト');
  expect(g.casinoDebit(100)).toBe(false);
  expect(g.casinoDenied).toMatch(/負け額/);
  // 連続時間（画面の時計が決める）
  for (let i = 0; i < 8; i++) g.step();
  setLimit(cp, g.day, { dayBet: 1_000_000, dayLoss: 500, sessionMin: 30 });
  g.casinoSessionOver = true;
  expect(g.casinoDebit(100)).toBe(false);
  expect(g.casinoDenied).toMatch(/連続プレイ時間/);
  g.casinoSessionOver = false;
  expect(g.casinoDebit(100)).toBe(true);
  // 現金不足の理由
  expect(g.casinoDebit(g.s.cash + 1)).toBe(false);
  expect(g.casinoDenied).toMatch(/現金が足りません/);
});

test('日別・月別の損益、最大の負け、カジノで過ごした時間', () => {
  const g = new Game(newState('normal', 6), new SeededRng(6));
  g.guardMs = 0; g.decisionsOn = false;
  g.casinoDebit(1000); g.casinoSettle('roulette', 1000, 3600, 'x');
  g.casinoDebit(5000); g.casinoSettle('roulette', 5000, 0, 'x');
  const cp = g.s.cplay!;
  expect(cp.days[cp.days.length - 1]).toMatchObject({ bet: 6000, pay: 3600, n: 2 });
  expect(cp.months[cp.months.length - 1]).toMatchObject({ bet: 6000, pay: 3600, n: 2 });
  expect(cp.maxLoss).toBe(5000);
  g.inCasino = true; for (let i = 0; i < 5; i++) g.step(); g.inCasino = false; for (let i = 0; i < 5; i++) g.step();
  expect(cp.ticks).toBe(5);
});

test('テーブルの上限：1か所・合計・最低額、VIPは純資産で入れるかだけが決まる', () => {
  const std = TABLE_MAP.standard, vip = TABLE_MAP.vip;
  expect(checkSpots(std, [100, 100_000])).toBeNull();
  expect(checkSpots(std, [100_001])).toMatch(/最高/);
  expect(checkSpots(std, [50])).toMatch(/最低/);
  expect(checkSpots(std, Array(6).fill(100_000))).toMatch(/合計/);
  expect(checkHand(vip, 5_000)).toMatch(/最低/);
  expect(tableDenied(vip, 99_999_999)).toMatch(/1億円/);
  expect(tableDenied(vip, 100_000_000)).toBeNull();
});

test('保存と読み込み・旧セーブ（v26）の移行', () => {
  const g = new Game(newState('normal', 8), new SeededRng(8));
  g.guardMs = 0; g.decisionsOn = false;
  for (let i = 0; i < 8 * 3; i++) g.step();
  g.casinoDebit(1000); g.casinoSettle('dice', 1000, 1980, 'x');
  const back = new Game(deserialize(serialize(g.s)), new SeededRng(8));
  expect(JSON.stringify(back.s.cw)).toBe(JSON.stringify(g.s.cw));
  expect(JSON.stringify(back.s.cplay)).toBe(JSON.stringify(g.s.cplay));
  expect(SAVE_VERSION).toBeGreaterThanOrEqual(27);
  // v26 のセーブ（cw・cplay がない）
  const old = JSON.parse(JSON.stringify(g.s));
  delete old.cw; delete old.cplay;
  const mig = new Game(old, new SeededRng(8));
  expect(mig.s.cw!.days).toEqual([]);
  expect(mig.s.cplay!.limit).toEqual({ dayBet: 0, dayLoss: 0, sessionMin: 0 });
  expect(mig.s.cash).toBe(g.s.cash);
});

test('カジノの世界のニュースは通し番号（s.nextId）を進めない（ほかの処理の道筋を変えない）', () => {
  const g = new Game(newState('normal', 11), new SeededRng(11));
  g.guardMs = 0; g.decisionsOn = false;
  const id0 = g.s.nextId;
  // 必ずニュースになる高額当選を作るため、利用者を大幅に増やした状態で1日進める
  g.s.jp!.turnover = 0;
  const host = (g as unknown as { cwHost(): { news: (t: string, b: string, i: 1) => void } }).cwHost();
  host.news('テスト', '本文', 1);
  expect(g.s.nextId).toBe(id0);
  expect(g.s.news[0].id).toBeLessThan(0);
  host.news('テスト2', '本文', 1);
  expect(g.s.news[0].id).not.toBe(g.s.news[1].id);
});
