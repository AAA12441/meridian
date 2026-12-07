// v20.2：コンビニ経営の終了（既存の店舗は読み込み時に売却して現金にする）
import { afterEach, expect, test } from 'vitest';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { deserialize, serialize } from '../src/engine/save';
import { TICKS_PER_DAY } from '../src/engine/data';
import { testFlags } from '../src/engine/features';

const run = (g: Game, days: number) => { for (let i = 0; i < days * TICKS_PER_DAY; i++) g.step(); };
const ledgerSum = (g: Game) => (g.s.ledger ?? []).reduce((a, l: any) => a + l.amount, 0);
afterEach(() => { testFlags.conv = false; });

test('新しく店舗は出せない', () => {
  const g = new Game(newState('normal', 1), new SeededRng(1));
  g.s.cash = 1e8;
  const r = g.conv.openStore('small', 'residential', { initialStock: true, hireStaff: true });
  expect(r.ok).toBe(false);
  expect(g.s.conv.stores.length).toBe(0);
});

test('店舗のあるセーブを読み込むと、全店を売却して代金が現金に入り、取引履歴と一致する', () => {
  const g = new Game(newState('normal', 2), new SeededRng(2));
  g.s.cash = 1e8;
  testFlags.conv = true;
  expect(g.conv.openStore('small', 'residential', { initialStock: true, hireStaff: true, manager: true }).ok).toBe(true);
  expect(g.conv.openStore('standard', 'station', { initialStock: true, hireStaff: true, manager: true }).ok).toBe(true);
  run(g, 40);
  testFlags.conv = false;
  const n = g.s.conv.stores.length;
  const quote = g.s.conv.stores.reduce((a, st) => a + g.conv.saleQuote(st).total, 0) - g.conv.loanBalance();
  // その日の途中の売上（まだ取引履歴にまとめていない分）は、売却のときに一緒に記録される
  const cash0 = g.s.cash, led0 = ledgerSum(g) + (g.s.conv.cashFlow ?? 0);
  const g2 = new Game(deserialize(serialize(g.s)), new SeededRng(3));
  expect(n).toBe(2);
  expect(g2.s.conv.stores.length).toBe(0);
  expect(g2.s.conv.franchises.length).toBe(0);
  expect(g2.s.cash - cash0).toBeGreaterThan(0);
  expect(Math.abs(g2.s.cash - cash0 - (quote - g.s.conv.arrears))).toBeLessThan(2);
  expect(Math.round(g2.s.cash - cash0)).toBe(Math.round(ledgerSum(g2) - led0));
  expect(g2.s.news.some((x) => x.title === 'コンビニ経営を終了しました')).toBe(true);
  // 2回目以降は何もしない・日々の処理を続けても現金は取引履歴と一致
  const cash1 = g2.s.cash, led1 = ledgerSum(g2);
  run(g2, 5);
  expect(Math.round(g2.s.cash - cash1)).toBe(Math.round(ledgerSum(g2) - led1));
  expect(new Game(deserialize(serialize(g2.s))).s.news.filter((x) => x.title === 'コンビニ経営を終了しました').length).toBe(1);
});

test('コンビニ業界だけの話題はニュースに出ない', async () => {
  const { pushNews } = await import('../src/engine/news');
  const g = new Game(newState('normal', 4), new SeededRng(4));
  const len = g.s.news.length;
  pushNews(g.s, { title: 'コンビニ各社が新作スイーツを発売、SNSで話題に', body: '', importance: 1, tone: 'pos', sectors: [], companies: [], kind: 'macro' });
  expect(g.s.news.length).toBe(len);
  pushNews(g.s, { title: '個人消費が拡大', body: '', importance: 1, tone: 'pos', sectors: [], companies: [], kind: 'macro' });
  expect(g.s.news.length).toBe(len + 1);
});

test('起業の「コンビニ」業種は普通の会社として作れて、店舗を建てられる', () => {
  const g = new Game(newState('normal', 5), new SeededRng(5));
  g.s.cash = 5e8;
  const r = g.firm.found({ name: 'みらいマート', ind: 'conv', hq: 'mizuho', capital: 1e8, founderPct: 1, emp: 8, units: 1, policy: 'stable', loan: 0, angel: 0 });
  expect(r.ok, (r as any).error).toBe(true);
  const f = g.firm.st.firms.find((x) => x.name === 'みらいマート')!;
  expect(f).toBeTruthy();
  expect(f.segs[0].units + (f.segs[0].building?.length ?? 0)).toBeGreaterThan(0);
});
