// v24 総合監査：資金の無限増殖・二重処理・境界値を「プレイヤーが繰り返し操作する」形で探す。
// 同じティックの中で買って売る（相場は動かない）往復で、純資産が増えないことを確かめる。
import { describe, expect, test } from 'vitest';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { deserialize, serialize } from '../src/engine/save';
import { FUND_DEFS } from '../src/engine/funds/defs';
import { findBadNumbers } from './random_player';

const mk = (seed = 7, cash = 5e8) => { const g = new Game(newState('normal', seed), new SeededRng(seed + 1)); g.guardMs = 0; g.decisionsOn = false; g.s.cash = cash; return g; };
const days = (g: Game, n: number) => { for (let i = 0; i < n * 8; i++) g.step(); };
const net = (g: Game) => g.totalAssets();
/** 往復を n 回繰り返して、純資産の増加（あれば無限増殖の疑い）を返す */
function roundTrip(g: Game, n: number, one: () => void) { const a = net(g); for (let i = 0; i < n; i++) one(); return net(g) - a; }

describe('同じティックの往復売買で純資産が増えない', () => {
  test('国内株（成行の買い→売り）', () => {
    const g = mk(); days(g, 2);
    const c = g.s.companies.find((x) => x.status === 'listed' && !x.cty)!;
    const gain = roundTrip(g, 20, () => { g.marketOrder(c.id, 'buy', 100); g.marketOrder(c.id, 'sell', g.availableShares(c.id)); });
    expect(gain).toBeLessThanOrEqual(1);
  });
  test('海外株（為替つき）', () => {
    const g = mk(); days(g, 2);
    const c = g.s.companies.find((x) => x.status === 'listed' && x.cty && x.cty !== 'mizuho')!;
    const gain = roundTrip(g, 20, () => { g.marketOrder(c.id, 'buy', 100); g.marketOrder(c.id, 'sell', g.availableShares(c.id)); });
    expect(gain).toBeLessThanOrEqual(1);
  });
  test('標準銘柄（売買で詳しい銘柄になる）', () => {
    const g = mk(); days(g, 2);
    const row = g.s.lco!.c.find((x) => !x.st)!;
    const c = g.promoteLco(row.i)!;
    expect(c).toBeTruthy();
    const gain = roundTrip(g, 10, () => { g.marketOrder(c.id, 'buy', 100); g.marketOrder(c.id, 'sell', g.availableShares(c.id)); });
    expect(gain).toBeLessThanOrEqual(1);
  });
  test('ETF・投資信託・金・国債', () => {
    const g = mk(); days(g, 2);
    const eid = Object.keys(g.s.etf?.f ?? {})[0] ?? 'jp_all';
    let gain = roundTrip(g, 10, () => { const r = g.etfBuy(eid, 1_000_000); if (r.ok) { const u = g.s.etf!.f[eid].u; if (u > 0) g.etfSell(eid, u); } });
    expect(gain).toBeLessThanOrEqual(1);
    const f = FUND_DEFS[0];
    gain = roundTrip(g, 10, () => { const r = g.funds.buy(f.id, 1_000_000); if (r.ok) g.funds.sell(f.id, r.units); });
    expect(gain).toBeLessThanOrEqual(1);
    gain = roundTrip(g, 10, () => { g.buyGold(100); g.sellGold(100); });
    expect(gain).toBeLessThanOrEqual(1);
    gain = roundTrip(g, 5, () => { const r = g.buyBond('jgb5', 1_000_000); const lots = (g.s.bonds as unknown as { lots: { id: number }[] } | undefined)?.lots ?? []; const lot = lots[lots.length - 1]; if (r.ok && lot) g.sellBond(lot.id); });
    expect(gain).toBeLessThanOrEqual(1);
  });
  test('不動産（買ってすぐ売る）', () => {
    const g = mk(); days(g, 2);
    const p = g.s.estate!.market[0];
    const a = net(g);
    const r = g.estate.buy(p.id);
    if (r.ok) g.estate.sellNow(p.id);
    expect(net(g) - a).toBeLessThanOrEqual(1);
  });
});

describe('会社経営で無からお金が増えない', () => {
  const found = (g: Game, cap = 1e8) => g.firm.found({ name: `監査社${g.s.nextId}`, ind: 'restaurant', hq: '蒼都', capital: cap, founderPct: 1, emp: 3, units: 1, policy: 'stable', loan: 0, angel: 0 }).data!.firm;
  test('設立→すぐ清算：出資額より多くは戻らない', () => {
    const g = mk();
    const a = net(g);
    const f = found(g);
    g.firm.liquidate(f);
    expect(net(g) - a).toBeLessThanOrEqual(1);
  });
  test('追加出資→従業員への株式売却を繰り返しても、純資産は増えない', () => {
    const g = mk();
    const f = found(g);
    const a = net(g);
    for (let i = 0; i < 15; i++) {
      g.firm.raise(f, 'player', 5e7);
      const p = g.firm.playerShares(f);
      g.firm.sellPrivate(f, Math.max(1, Math.floor(p * 0.05)), 'employee');
    }
    expect(net(g) - a).toBeLessThanOrEqual(1);
  });
  test('借入→配当で個人に移しても、借入の分だけ得をしない（配当は利益剰余金の範囲だけ）', () => {
    const g = mk();
    const f = found(g);
    g.firm.borrow(f, 5e7, false);
    const before = g.s.cash;
    const r = g.firm.payDividend(f, 5e7);
    // 利益がまだないので配当できない（できても会社の純資産の範囲）
    if (r.ok) expect(g.s.cash - before).toBeLessThanOrEqual(Math.max(0, f.retained) + 1);
    else expect(g.s.cash).toBe(before);
  });
  test('自社株買い・役員報酬の往復で純資産が増えない', () => {
    const g = mk();
    const f = found(g, 3e8);
    const a = net(g);
    g.firm.setExecPay(f, 500e4);
    for (let i = 0; i < 5; i++) g.firm.buyback(f, 1e7);
    // 同じ日の中（時間を進めない）では、役員報酬も配当も個人に入らない
    expect(net(g) - a).toBeLessThanOrEqual(1);
  });
});

describe('二重処理・境界値', () => {
  test('カジノ：同じ保留を2回確定しても1回分だけ', () => {
    const g = mk();
    g.casinoDebit(1000);
    const id = g.casinoPending('roulette', 1000, 36000, 't');
    const c0 = g.s.cash;
    g.casinoResolve(id); g.casinoResolve(id);
    expect(g.s.cash - c0).toBe(36000);
  });
  test('カジノ：負・NaN・Infinity・現金超えの賭け金は断る', () => {
    const g = mk(1, 1000);
    for (const v of [-1, 0, NaN, Infinity, 1001]) expect(g.casinoDebit(v)).toBe(false);
    expect(g.s.cash).toBe(1000);
  });
  test('株：負・小数・0株・巨大な数量は断る。現金が足りなければ買えない', () => {
    const g = mk(1, 1e5); days(g, 1);
    const c = g.s.companies.find((x) => x.status === 'listed' && !x.cty)!;
    for (const q of [-100, 0, 50.5, NaN, Infinity, 1e12]) expect(g.marketOrder(c.id, 'buy', q).ok).toBe(false);
    const big = Math.ceil(1e5 / c.price / 100 + 2) * 100;
    expect(g.marketOrder(c.id, 'buy', big).ok).toBe(false);
    expect(g.s.cash).toBe(1e5);
    expect(g.marketOrder(c.id, 'sell', 100).ok).toBe(false);
  });
  test('保存して読み込んでも、配当・給与・家賃・積立が二重に入らない（同じ日を2回処理しない）', () => {
    const g = mk();
    days(g, 30);
    const s1 = serialize(g.s);
    const a = new Game(deserialize(s1), new SeededRng(1)); a.guardMs = 0; a.decisionsOn = false;
    const b = new Game(deserialize(s1), new SeededRng(1)); b.guardMs = 0; b.decisionsOn = false;
    days(a, 20);
    // b は途中で保存・読み込みをはさむ
    days(b, 10);
    const b2 = new Game(deserialize(serialize(b.s)), new SeededRng(1)); b2.guardMs = 0; b2.decisionsOn = false;
    days(b2, 10);
    expect(Math.round(b2.s.cash)).toBe(Math.round(a.s.cash));
    expect((b2.s.ledger ?? []).length).toBe((a.s.ledger ?? []).length);
    expect(b2.s.tick).toBe(a.s.tick);
  });
  test('一時停止中（判断待ち）は何回 step しても時間・現金が動かない', () => {
    const g = mk();
    g.decisionsOn = true; g.pausePolicy = () => true;
    (g.s as { dq?: unknown }).dq = { v: 1, seq: 1, q: [{ key: 'cr:0', kind: 'world', cat: 'world', sev: 'major', icon: 'x', title: 't', day: 0, why: '', now: '', impact: '', choices: [], advice: '', data: {}, until: 99, dflt: 'hold' }], cool: {}, log: [] };
    const t = g.s.tick, c = g.s.cash;
    for (let i = 0; i < 500; i++) g.step();
    expect(g.s.tick).toBe(t);
    expect(g.s.cash).toBe(c);
  });
  test('1年進めても状態に NaN・Infinity がない', () => {
    const g = mk(3, 3e7);
    days(g, 240);
    expect(findBadNumbers(g.s)).toEqual([]);
  });
});
