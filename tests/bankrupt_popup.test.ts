// v22.1：保有している株の会社が経営破綻したとき、必ず判断の画面（ポップアップ）を出し、上場廃止の前に売れるようにする
import { expect, test } from 'vitest';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { TRADE_UNIT } from '../src/engine/data';
import { hbankSellQty } from '../src/engine/decide';
import type { Company } from '../src/engine/types';

const mk = () => { const g = new Game(newState('normal', 31), new SeededRng(1)); g.guardMs = 0; g.decisionsOn = true; g.s.cash = 50e8; return g; };
const stepDay = (g: Game) => { for (let i = 0; i < 8; i++) g.step(); };
const ledgerSince = (g: Game, id: number) => (g.s.ledger ?? []).filter((e) => e.id >= id).reduce((a, e) => a + e.amount, 0);
/** 国内の上場企業を1つ選び、指定の株数を持たせて破綻させる（5日後に上場廃止） */
function bankrupt(g: Game, shares: number, before?: (c: Company) => void): Company {
  const c = g.s.companies.find((x) => x.status === 'listed' && !x.action && !x.pf && (!x.cty || x.cty === 'mizuho'))!;
  g.s.holdings[c.id] = { shares, reserved: 0, cost: shares * c.price };
  before?.(c);
  c.status = 'distressed';
  c.delistDay = g.day + 5;
  c.action = { kind: 'bankrupt', announceDay: g.day, endDay: g.day + 5 };
  return c;
}
const card = (g: Game, cid: string) => g.decisions().find((d) => d.title.includes('経営破綻') && d.go?.path === `/stock/${cid}`);

test('保有額が小さくても、破綻した保有株のカードが出て、設定に関係なく画面の中央に出る（force）', () => {
  const g = mk();
  const c = bankrupt(g, TRADE_UNIT); // 100株だけ（以前は資産の1%未満なら知らせなかった）
  stepDay(g);
  const d = card(g, c.id);
  expect(d).toBeTruthy();
  expect(d!.force).toBe(true);
  expect(d!.choices.map((x) => x.id)).toEqual(['sell', 'hold']);
});

test('「売る」で全株を売却し、現金の増加と取引履歴が一致する。保有はなくなる', () => {
  const g = mk();
  const c = bankrupt(g, 300);
  stepDay(g);
  const d = card(g, c.id)!;
  const cash0 = g.s.cash, lid = g.s.nextId;
  const r = g.decide(d.key, 'sell');
  expect(r.ok).toBe(true);
  expect(g.s.holdings[c.id]?.shares ?? 0).toBe(0);
  expect(g.s.cash).toBeGreaterThan(cash0);
  expect(Math.abs(ledgerSince(g, lid) - (g.s.cash - cash0))).toBeLessThan(1);
  expect(card(g, c.id)).toBeUndefined();
});

test('1日の売却上限より多く持っていても、売れる分を売り、残りは翌日にもう一度知らせて上場廃止の前に売り切れる', () => {
  const g = mk();
  const c0 = g.s.companies.find((x) => x.status === 'listed' && !x.action && !x.pf && (!x.cty || x.cty === 'mizuho'))!;
  const cap = g.limits(c0.id).daySell;
  const c = bankrupt(g, cap * 3 + 50); // 端数つき・上限の3倍超
  expect(c.id).toBe(c0.id);
  let sold = 0;
  for (let day = 0; day < 5 && (g.s.holdings[c.id]?.shares ?? 0) > 0; day++) {
    stepDay(g);
    const d = card(g, c.id);
    expect(d).toBeTruthy();
    const before = g.s.holdings[c.id].shares;
    expect(hbankSellQty(g, c.id)).toBeGreaterThan(0);
    const r = g.decide(d!.key, 'sell');
    expect(r.ok).toBe(true);
    sold += before - (g.s.holdings[c.id]?.shares ?? 0);
  }
  expect(g.s.holdings[c.id]?.shares ?? 0).toBe(0);
  expect(sold).toBe(cap * 3 + 50);
  expect(c.status).not.toBe('delisted');
});

test('売り注文を出している株も、注文を取り消して売れる', () => {
  const g = mk();
  const c = bankrupt(g, 200, (x) => { expect(g.placeOrder(x.id, 'sell', 'limit', 200, Math.round(x.price * 3)).ok).toBe(true); });
  expect(g.s.holdings[c.id].reserved).toBe(200);
  stepDay(g);
  const r = g.decide(card(g, c.id)!.key, 'sell');
  expect(r.ok).toBe(true);
  expect(g.s.holdings[c.id]?.shares ?? 0).toBe(0);
  expect(g.s.orders.some((o) => o.companyId === c.id)).toBe(false);
});

test('「持ち続ける」を選ぶと、上場廃止までもう聞かない。上場廃止で株は無価値になる', () => {
  const g = mk();
  const c = bankrupt(g, 500);
  stepDay(g);
  g.decide(card(g, c.id)!.key, 'hold');
  stepDay(g);
  expect(card(g, c.id)).toBeUndefined();
  for (let i = 0; i < 6; i++) stepDay(g);
  expect(g.s.holdings[c.id]).toBeUndefined();
  expect(g.s.delistedLog.some((x) => x.id === c.id && x.reason === 'bankrupt')).toBe(true);
});
