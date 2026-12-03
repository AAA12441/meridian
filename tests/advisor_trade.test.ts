import { describe, expect, test } from 'vitest';
import { Game, newState, SAVE_VERSION } from '../src/engine/game';
import { checksum, deserialize, serialize } from '../src/engine/save';
import { SeededRng } from '../src/engine/rng';
import { PERSONAS, EVAL_MAIN } from '../src/engine/advisor/defs';
import { takeSnap } from '../src/engine/advisor/snapshot';
import { diffAt, draft, isOpen, newTradeState } from '../src/engine/advisor/trade';
import type { Proposal } from '../src/engine/advisor/types';

const mk = (seed = 7, cash = 10_000_000) => { const g = new Game(newState('normal', seed), new SeededRng([seed, 2, 3, 4])); g.s.cash = cash; g.guardMs = 0; return g; };
const days = (g: Game, n: number) => { for (let i = 0; i < 8 * n; i++) g.step(); };
const tier = (g: Game, t: 'standard' | 'senior' | 'private' = 'senior') => { g.s.advisor!.tier = t; g.s.advisor!.paidUntil = g.day + 100000; };
const home = (g: Game, n: number, from = 0) => g.s.companies.filter((c) => (!c.cty || c.cty === 'mizuho') && c.status === 'listed' && !c.action).slice(from, from + n);
const fake = (g: Game, over: Partial<Proposal>): Proposal => ({ id: g.s.nextId++, persona: 'balance', kind: 'stoploss', side: 'sell', t: 'stock', cid: '', name: '', tk: '', d: g.day, tick: g.s.tick, px0: 0, idx0: 100, qty: 0, amt: 0, held0: 0, avg0: 0, pl0: 0, horizon: 0, expire: g.day + 10, prio: 2, conf: 60, reasons: ['r'], risks: ['k'], status: 'new', sd: g.day, exec: [], ev: {}, div: 0, ...over });

describe('提案の生成', () => {
  test('無料では提案しない。一般以上で、ゲーム内の上場銘柄・ファンドだけを提案する', () => {
    const g = mk(31);
    days(g, 3);
    expect(g.advisor.proposals().length).toBe(0);
    tier(g, 'standard');
    days(g, 3);
    const ps = g.advisor.proposals();
    expect(ps.length).toBeGreaterThan(0); expect(ps.length).toBeLessThanOrEqual(3);
    for (const p of g.s.advisor!.tp!.props) {
      if (p.t === 'stock') { const c = g.company(p.cid)!; expect(c.status).not.toBe('delisted'); expect(p.name).toBe(c.name); expect(p.tk).toBe(c.ticker); }
      else expect(g.funds.fund(p.cid)).toBeTruthy();
      expect(p.reasons.length).toBeGreaterThan(0); expect(p.risks.length).toBeGreaterThan(0);
      expect(p.conf).toBeGreaterThanOrEqual(20); expect(p.conf).toBeLessThanOrEqual(90);
      expect(JSON.stringify(p)).not.toMatch(/NaN|undefined|Infinity/);
    }
  });
  test('業績が崩れた含み損は損切り、崩れていない含み損は継続保有。ナンピンは下落だけでは提案しない', () => {
    const g = mk(32, 20_000_000);
    const [a, b] = home(g, 2);
    g.marketOrder(a.id, 'buy', Math.floor(1_500_000 / a.price)); g.marketOrder(b.id, 'buy', Math.floor(1_500_000 / b.price));
    for (const c of [a, b]) g.s.holdings[c.id].cost *= 1.3; // 取得単価を上げて含み損にする
    a.growth = -0.1; a.margin = -0.05; a.health = 2; // a は中身が悪化
    b.growth = 0.05; b.margin = 0.1; b.health = 4;
    const sn = takeSnap(g), tp = newTradeState();
    for (const P of PERSONAS) {
      const ds = draft(g, sn, P.id, tp);
      const da = ds.find((d) => d.cid === a.id), db = ds.find((d) => d.cid === b.id);
      expect(da?.kind, P.id).toBe('stoploss');
      expect(['hold', 'avgdown', 'stoploss']).toContain(db?.kind); // b は中身が崩れていない
      if (P.id !== 'trend') expect(db?.kind).not.toBe('stoploss');
      expect(ds.some((d) => d.cid === a.id && d.kind === 'avgdown')).toBe(false); // 悪化した銘柄のナンピンはしない
      if (db?.kind === 'avgdown') expect(['growth', 'balance', 'contra']).toContain(P.id);
    }
    // 市場全体の下げという理由がなければ、ナンピンは出さない
    expect(sn.idx.d20 === null || sn.idx.d20 >= -0.05 ? draft(g, sn, 'contra', tp).some((d) => d.kind === 'avgdown' && !takeSnap(g).sectorTrend.some((t) => t.id === b.sector && t.m20 < -0.05) && sn.cycle.tone !== 'neg') : false).toBe(false);
  });
  test('1銘柄への集中はリバランス、現金不足は現金比率の引き上げを提案する', () => {
    const g = mk(33, 5_000_000);
    const [a] = home(g, 1);
    g.buyStockWithin(a.id, 4_600_000);
    const tp = newTradeState();
    const d = draft(g, takeSnap(g), 'stable', tp);
    expect(d.some((x) => x.cid === a.id && (x.kind === 'rebalance' || x.kind === 'raiseCash' || x.kind === 'stoploss'))).toBe(true);
    for (const x of d) if (x.t === 'stock' && x.kind !== 'buy' && x.kind !== 'hold') expect(x.qty).toBeLessThanOrEqual(g.s.holdings[a.id].shares);
  });
  test('同じ銘柄・同じ向きの提案は短期間に繰り返さない', () => {
    const g = mk(34); tier(g, 'private');
    days(g, 30);
    const ps = g.s.advisor!.tp!.props;
    const seen = new Map<string, number[]>();
    for (const p of ps) { const k = `${p.persona}:${p.cid}:${p.side}`; (seen.get(k) ?? seen.set(k, []).get(k)!).push(p.d); }
    for (const ds of seen.values()) { ds.sort((x, y) => x - y); for (let i = 1; i < ds.length; i++) expect(ds[i] - ds[i - 1]).toBeGreaterThanOrEqual(20); }
    expect(g.advisor.proposals().length).toBeLessThanOrEqual(8);
  });
});

describe('提案画面からの注文', () => {
  test('買いは既存の売買処理で約定し、現金・保有・取引履歴が一致する。二重には実行されない', () => {
    const g = mk(35); tier(g); g.advisor.setPersona('growth');
    days(g, 3);
    const p = g.advisor.proposals().find((x) => x.side === 'buy' && x.t === 'stock')!;
    expect(p).toBeTruthy();
    const pv = g.advisor.preview(p.id, p.qty)!;
    expect(pv.ok).toBe(true);
    const cash0 = g.s.cash, trades0 = g.s.trades.length;
    const r = g.advisor.execute(p.id, p.qty);
    expect(r.ok).toBe(true);
    expect(g.s.cash).toBeCloseTo(cash0 - pv.total, 0);
    expect(g.s.holdings[p.cid].shares).toBe(p.qty);
    expect(g.s.trades.length).toBe(trades0 + 1);
    expect(g.s.ledger![0].amount).toBe(-Math.round(pv.total));
    expect(p.status).toBe('adopted'); expect(p.exec.length).toBe(1);
    expect(g.advisor.execute(p.id, p.qty).ok).toBe(false); // 採用済みの提案はもう注文できない
    expect(g.s.trades.length).toBe(trades0 + 1);
    expect(g.s.advisor!.tp!.lots[p.cid][p.persona]).toBe(p.qty);
  });
  test('株数を変えると一部採用になる。見送り・拒否・継続保有・参考提案は注文できない', () => {
    const g = mk(36); tier(g);
    const [a] = home(g, 1);
    g.marketOrder(a.id, 'buy', 200);
    const tp = g.s.advisor!.tp!;
    const sell = fake(g, { cid: a.id, name: a.name, tk: a.ticker, px0: a.price, qty: 200, held0: 200 }); tp.props.unshift(sell);
    const bad = g.advisor.preview(sell.id, 500)!;
    expect(bad.ok).toBe(false); expect(bad.max).toBeLessThanOrEqual(200);
    expect(g.advisor.execute(sell.id, 500).ok).toBe(false);
    expect(g.advisor.execute(sell.id, 80).ok).toBe(true);
    expect(sell.status).toBe('partial'); expect(g.s.holdings[a.id].shares).toBe(120);
    expect(sell.exec[0].realized).toBeDefined();
    expect(g.advisor.execute(sell.id, 120).ok).toBe(true);
    expect(sell.status).toBe('adopted'); expect(g.s.holdings[a.id]).toBeUndefined();
    const rej = fake(g, { cid: a.id, kind: 'buy', side: 'buy', px0: a.price, qty: 10 }); tp.props.unshift(rej);
    expect(g.advisor.respond(rej.id, 'rejected').ok).toBe(true);
    expect(g.advisor.execute(rej.id, 10).ok).toBe(false);
    const hold = fake(g, { cid: a.id, kind: 'hold', side: 'hold', px0: a.price, qty: 10 }); tp.props.unshift(hold);
    expect(g.advisor.execute(hold.id, 10).ok).toBe(false);
    const sh = fake(g, { cid: a.id, kind: 'buy', side: 'buy', px0: a.price, qty: 10, shadow: true }); tp.props.unshift(sh);
    expect(g.advisor.execute(sh.id, 10).ok).toBe(false);
    const def = fake(g, { cid: a.id, kind: 'buy', side: 'buy', px0: a.price, qty: 10 }); tp.props.unshift(def);
    g.advisor.respond(def.id, 'deferred');
    expect(g.advisor.execute(def.id, 10).ok).toBe(true); // 見送りは期限までなら後で実行できる
  });
  test('提案で買った株を通常の画面から売っても、担当者の成績に反映する（平均取得単価で按分）', () => {
    const g = mk(37); tier(g);
    const [a] = home(g, 1);
    g.marketOrder(a.id, 'buy', 100); // 自分で100株
    const tp = g.s.advisor!.tp!;
    const buy = fake(g, { cid: a.id, kind: 'buy', side: 'buy', px0: a.price, qty: 100, persona: 'growth' }); tp.props.unshift(buy);
    expect(g.advisor.execute(buy.id, 100).ok).toBe(true); // 提案で100株
    a.price *= 1.2;
    g.marketOrder(a.id, 'sell', 100); // 通常の売却で半分
    const realized = g.s.trades[0].realized!;
    expect(tp.real.growth!.realized).toBeCloseTo(realized / 2, -1); // 200株のうち提案分は100株 → 半分
    expect(tp.lots[a.id].growth).toBeCloseTo(50, 6);
    g.marketOrder(a.id, 'sell', 100);
    expect(tp.lots[a.id]).toBeUndefined();
    expect(tp.real.growth!.realized).toBeCloseTo((realized + g.s.trades[0].realized!) / 2, -1);
    expect(g.advisor.perf('growth').real.unrealized).toBe(0);
  });
  test('ファンドへの移行の提案は、既存のファンド購入処理で実行する', () => {
    const g = mk(38); tier(g);
    const fid = Object.keys(g.funds.st.funds)[0];
    const p = fake(g, { t: 'fund', cid: fid, kind: 'toIndex', side: 'buy', px0: g.funds.navNow(fid), qty: 200_000, amt: 200_000 }); g.s.advisor!.tp!.props.unshift(p);
    const cash0 = g.s.cash;
    expect(g.advisor.execute(p.id, 150_000).ok).toBe(true);
    expect(g.s.cash).toBe(cash0 - 150_000); expect(g.funds.st.hold[fid].paid).toBe(150_000); expect(p.status).toBe('partial');
  });
});

describe('従った場合と従わなかった場合の比較', () => {
  test('損切りの例：取得2,000円・提案時1,750円・1か月後1,400円・100株 → 回避した損失35,000円（手数料を除く）', () => {
    const g = mk(39);
    const p = fake(g, { px0: 1750, qty: 100, avg0: 2000, held0: 100 });
    const fee = g.feeFor(175_000);
    expect(diffAt(g, p, 1400)).toBe(35_000 - fee);
    expect(diffAt(g, p, 2100)).toBe(-35_000 - fee); // 売ったあとに上がれば機会損失
    const b = fake(g, { kind: 'buy', side: 'buy', px0: 1000, qty: 50, div: 20 });
    expect(diffAt(g, b, 1100)).toBe(50 * 100 + 50 * 20 - g.feeFor(50_000));
  });
  test('拒否した提案も追跡を続け、期間ごとに評価が入る。実際の資産や株価には影響しない', () => {
    const a = mk(40), b = mk(40);
    tier(b, 'private');
    days(a, 3); days(b, 3);
    for (const p of b.advisor.proposals()) b.advisor.respond(p.id, 'rejected');
    days(a, 25); days(b, 25);
    expect(b.s.companies.map((c) => c.price)).toEqual(a.s.companies.map((c) => c.price));
    expect(b.s.rngState).toEqual(a.s.rngState);
    expect(b.s.cash).toBe(a.s.cash);
    const rej = b.s.advisor!.tp!.props.filter((p) => p.status === 'rejected');
    expect(rej.length).toBeGreaterThan(0);
    for (const p of rej) { expect(p.ev['1']).toBeDefined(); expect(p.ev['7']).toBeDefined(); expect(p.ev[String(EVAL_MAIN)]).toBeDefined(); expect(p.ev['60']).toBeUndefined(); }
    const pf = b.advisor.perf(null);
    expect(pf.evaluated).toBeGreaterThan(0);
    expect(pf.wins).toBeLessThanOrEqual(pf.evaluated);
    // 評価期間に達していない提案は成功率に入らない。担当者ごとの合計は、その人の評価済みの提案の合計と一致する
    for (const P of PERSONAS) { const x = b.advisor.perf(P.id), mine = b.s.advisor!.tp!.props.filter((p) => p.persona === P.id && p.ev['20']); expect(x.evaluated).toBe(mine.length); expect(x.hypo).toBe(mine.reduce((s, p) => s + p.ev['20'].diff, 0)); }
    // 全員の合計では、同じ銘柄・同じ向きの重なった提案を二重に数えない
    expect(pf.evaluated).toBeLessThanOrEqual(b.s.advisor!.tp!.props.filter((p) => p.ev['20']).length);
    const keys = new Set(b.s.advisor!.tp!.props.filter((p) => p.ev['20']).map((p) => `${p.cid}:${p.side}`));
    expect(pf.evaluated).toBeGreaterThanOrEqual(keys.size);
  });
  test('担当外のアドバイザーの参考提案も記録され、担当者ごとに成績が出る。期限切れ・撤回でも記録は消えない', () => {
    const g = mk(41); tier(g, 'private');
    days(g, 40);
    const ps = g.s.advisor!.tp!.props;
    expect(new Set(ps.map((p) => p.persona)).size).toBeGreaterThan(3);
    expect(ps.some((p) => p.status === 'expired' || p.status === 'withdrawn')).toBe(true);
    for (const p of ps) if (p.status === 'withdrawn') expect(p.note).toBeTruthy();
    const total = PERSONAS.reduce((a, P) => a + g.advisor.perf(P.id).total, 0);
    expect(total).toBe(ps.length);
    expect(ps.filter(isOpen).every((p) => !p.shadow)).toBe(true);
  });
});

describe('セーブ', () => {
  test('提案・実行の記録はセーブとロードで残り、v16 のセーブには空の記録が加わる', () => {
    const g = mk(42); tier(g);
    days(g, 4);
    const p = g.advisor.proposals().find((x) => x.side === 'buy')!;
    g.advisor.execute(p.id, p.t === 'fund' ? 20_000 : 1);
    days(g, 2);
    const g2 = new Game(deserialize(serialize(g.s)));
    expect(g2.s.advisor!.tp).toEqual(JSON.parse(JSON.stringify(g.s.advisor!.tp)));
    const d = deserialize(serialize(g.s)) as any;
    delete d.advisor.tp; d.version = 16;
    const before = { cash: d.cash, hold: JSON.stringify(d.holdings), adv: d.advisor.tier };
    const raw = JSON.stringify(d);
    const st = deserialize(JSON.stringify({ app: 'kabu-casino', version: 16, savedAt: Date.now(), checksum: checksum(raw), data: '@@' }).replace('"@@"', raw));
    const g3 = new Game(st);
    expect(st.version).toBe(SAVE_VERSION);
    expect(g3.s.cash).toBe(before.cash); expect(JSON.stringify(g3.s.holdings)).toBe(before.hold); expect(g3.s.advisor!.tier).toBe(before.adv);
    expect(g3.s.advisor!.tp).toMatchObject({ props: [], lots: {} });
    days(g3, 3);
    expect(g3.s.advisor!.tp!.props.length).toBeGreaterThan(0);
  });
});

describe('自動運用', () => {
  test('初期状態はオフで、オフのあいだは注文しない。無料契約ではオンにできない', () => {
    const g = mk(51);
    expect(g.advisor.autoOn).toBe(false);
    expect(g.advisor.setAuto(true).ok).toBe(false);
    tier(g, 'private');
    days(g, 12);
    expect(g.s.trades.length).toBe(0);
    expect(Object.keys(g.funds.st.hold).length).toBe(0);
    expect(g.s.advisor!.tp!.props.every((p) => p.exec.length === 0)).toBe(true);
  });
  test('オンにすると担当者の提案を推奨どおり注文する。現金・保有・取引履歴は一致し、上限と現金の下限を守る', () => {
    const g = mk(52, 8_000_000); tier(g, 'private'); g.advisor.setPersona('growth');
    const [a] = home(g, 1);
    g.marketOrder(a.id, 'buy', Math.floor(1_200_000 / a.price));
    g.s.holdings[a.id].cost *= 1.4; a.growth = -0.1; a.margin = -0.05; a.health = 2; // 損切りの対象
    expect(g.advisor.setAuto(true, 10).ok).toBe(true);
    let cash = g.s.cash + g.s.reservedCash, lid = g.s.ledger![0].id;
    for (let d = 0; d < 15; d++) {
      days(g, 1);
      const add = g.s.ledger!.filter((e) => e.id > lid).reduce((s, e) => s + e.amount, 0);
      expect(Math.abs(g.s.cash + g.s.reservedCash - cash - add)).toBeLessThan(1.01); // 現金の変化＝取引履歴の合計
      cash = g.s.cash + g.s.reservedCash; lid = g.s.ledger![0].id;
    }
    const ps = g.s.advisor!.tp!.props, ex = ps.flatMap((p) => p.exec.map((x) => ({ p, x })));
    expect(ex.length).toBeGreaterThan(0);
    expect(ex.every((e) => e.x.auto === true && !e.p.shadow && e.p.persona === 'growth')).toBe(true);
    expect(g.s.holdings[a.id]?.shares ?? 0).toBeLessThan(Math.floor(1_200_000 / a.price)); // 損切りを実行した
    for (const e of ex) if (e.p.side === 'buy') expect(e.x.amt).toBeLessThanOrEqual(g.s.stats.peakAssets * 0.1 + 1); // 買い1回は純資産の10%まで
    expect(g.s.cash).toBeGreaterThan(g.career.livingCost() * 3 - 1);
    expect(g.s.advisor!.auto!.n).toBe(ex.length);
    expect(g.s.advisor!.notices.some((n) => n.kind === 'auto')).toBe(true);
    // 同じ提案を二重に注文しない
    for (const p of ps) expect(p.exec.reduce((s, x) => s + x.qty, 0)).toBeLessThanOrEqual(p.qty);
    // オフにすると止まる
    g.advisor.setAuto(false);
    const n = g.s.trades.length, fp = JSON.stringify(g.funds.st.hold);
    days(g, 10);
    expect(g.s.trades.length).toBe(n); expect(JSON.stringify(g.funds.st.hold)).toBe(fp);
  });
  test('見送り・拒否した提案には手を出さない。v17 のセーブではオフのまま', () => {
    const g = mk(53); tier(g, 'private'); g.advisor.setPersona('growth');
    days(g, 3);
    const open = g.advisor.proposals();
    expect(open.length).toBeGreaterThan(0);
    for (const p of open) g.advisor.respond(p.id, p.id % 2 ? 'deferred' : 'rejected');
    const ids = new Set(open.map((p) => p.id));
    g.advisor.setAuto(true);
    days(g, 2);
    for (const p of g.s.advisor!.tp!.props) if (ids.has(p.id)) expect(p.exec.length).toBe(0);
    const d = deserialize(serialize(g.s)) as any;
    delete d.advisor.auto; d.version = 17;
    const raw = JSON.stringify(d);
    const g2 = new Game(deserialize(JSON.stringify({ app: 'kabu-casino', version: 17, savedAt: Date.now(), checksum: checksum(raw), data: '@@' }).replace('"@@"', raw)));
    g2.guardMs = 0;
    expect(g2.advisor.autoOn).toBe(false);
    const n = g2.s.trades.length;
    days(g2, 6);
    expect(g2.s.trades.length).toBe(n);
  });
});
