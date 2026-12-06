// 重要な判断と自動一時停止（v16）
import { describe, expect, test } from 'vitest';
import { Game, newState, SAVE_VERSION } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { checksum, deserialize, serialize } from '../src/engine/save';
import { JOB_DEFS, ladderOf } from '../src/engine/career/jobs';
import { askPromotion, dqOf, noticeLayoff, detectDaily, type Decision } from '../src/engine/decide';

const mk = (seed = 21, cash = 50e8) => { const g = new Game(newState('normal', seed), new SeededRng(1)); g.guardMs = 0; g.s.cash = cash; return g; };
const days = (g: Game, n: number) => { for (let i = 0; i < n * 8; i++) g.step(); };
const majorOnly = (d: Decision) => d.sev === 'major';
const found = (g: Game) => g.firm.found({ name: '判断商事', ind: 'saas', hq: '蒼都', capital: 10e8, founderPct: 1, emp: 12, units: 1, policy: 'stable', loan: 0, angel: 0 }).data!.firm;
const ledgerSince = (g: Game, id: number) => (g.s.ledger ?? []).filter((e) => e.id >= id).reduce((a, e) => a + e.amount, 0);

describe('自動一時停止', () => {
  test('重大な判断が残っている間は、時間・株価・会社の損益・世界経済・現金が動かない', () => {
    const g = mk();
    g.decisionsOn = true; g.pausePolicy = majorOnly;
    const f = found(g);
    days(g, 3);
    noticeLayoff(g, 'テスト工業');
    expect(g.blocking().length).toBe(1);
    const snap = JSON.stringify({ t: g.s.tick, p: g.s.companies.map((c) => c.price), cash: g.s.cash, fc: f.cash, fr: f.today, wx: JSON.stringify(g.s.wx), news: g.s.news.length, rs: g.s.rngState, frs: g.s.firm?.rs });
    for (let i = 0; i < 8 * 30; i++) g.step(); // 10倍速で30日分の呼び出しに相当
    expect(JSON.stringify({ t: g.s.tick, p: g.s.companies.map((c) => c.price), cash: g.s.cash, fc: f.cash, fr: f.today, wx: JSON.stringify(g.s.wx), news: g.s.news.length, rs: g.s.rngState, frs: g.s.firm?.rs })).toBe(snap);
    // 選ぶと再開する
    const key = g.blocking()[0].key;
    const r = g.decide(key, 'rest');
    expect(r.ok).toBe(true);
    expect(g.blocking().length).toBe(0);
    const t0 = g.s.tick;
    g.step();
    expect(g.s.tick).toBe(t0 + 1);
  });

  test('止める設定がない（pausePolicy=null）ときは従来どおり進む', () => {
    const g = mk();
    g.decisionsOn = true;
    noticeLayoff(g, 'テスト工業');
    const t0 = g.s.tick;
    days(g, 1);
    expect(g.s.tick).toBe(t0 + 8);
  });

  test('期限を過ぎた判断（止めていない場合）は「何もしない」側で閉じる', () => {
    const g = mk();
    g.decisionsOn = true;
    noticeLayoff(g, 'テスト工業');
    days(g, 12);
    expect(dqOf(g).q.length).toBe(0);
    expect(dqOf(g).log[0].choice).toContain('期限切れ');
  });
});

describe('選択の結果と二重計上の防止', () => {
  test('出資の提案を受け入れると会社の資金が増え、持株比率が下がる。2回押しても1回分だけ', () => {
    const g = mk();
    g.decisionsOn = true; g.pausePolicy = majorOnly;
    const f = found(g);
    const per = f.value / f.shares;
    g.firm.st.offers.push({ id: 9001, firm: f.id, kind: 'invest', from: 'テストファンド', price: Math.round(per), pct: 0.2, expires: g.day + 30 });
    const card = g.decisions().find((d) => d.key === 'of:9001')!;
    expect(card.sev).toBe('major');
    expect(card.choices.map((c) => c.id)).toEqual(['accept', 'negotiate', 'decline']);
    const cash0 = f.cash, pct0 = g.firm.playerShares(f) / f.shares, my0 = g.s.cash;
    expect(g.decide('of:9001', 'accept').ok).toBe(true);
    const cash1 = f.cash;
    expect(cash1).toBeGreaterThan(cash0);
    expect(g.firm.playerShares(f) / f.shares).toBeLessThan(pct0);
    expect(g.decide('of:9001', 'accept').ok).toBe(false);
    expect(f.cash).toBe(cash1);
    expect(g.s.cash).toBe(my0);
  });

  test('条件の交渉は1回だけ。成功なら価格が上がり、失敗なら提案が消える', () => {
    const g = mk();
    const f = found(g);
    g.firm.st.offers.push({ id: 9002, firm: f.id, kind: 'buyout', from: 'テスト商会', price: 1000, pct: 1, expires: g.day + 30 });
    expect(g.decide('of:9002', 'negotiate').ok).toBe(true);
    const o = g.firm.st.offers.find((x) => x.id === 9002);
    if (o) { expect(o.price).toBe(1120); expect(o.neg).toBe(1); expect(g.decisions().find((d) => d.key === 'of:9002')!.choices.find((c) => c.id === 'negotiate')!.disabled).toBeTruthy(); }
    else expect(g.decisions().some((d) => d.key === 'of:9002')).toBe(false);
  });

  test('会社の資金不足：借入を選ぶと会社の現金が増え、個人の現金は動かない', () => {
    const g = mk();
    g.decisionsOn = true;
    const f = found(g);
    f.cash = -1e6; f.ap = 2e6;
    detectDaily(g);
    const card = g.decisions().find((d) => d.title.includes('倒産の危機'))!;
    expect(card).toBeTruthy();
    const my0 = g.s.cash, c0 = f.cash;
    const r = g.decide(card.key, 'loan');
    if (card.choices.find((c) => c.id === 'loan')!.disabled) expect(r.ok).toBe(false);
    else { expect(r.ok).toBe(true); expect(f.cash).toBeGreaterThan(c0); expect(g.s.cash).toBe(my0); }
  });

  test('追加出資は個人の現金から会社へ移り、取引履歴に同額が記録される', () => {
    const g = mk();
    g.decisionsOn = true;
    const f = found(g);
    f.cash = -1e6; f.ap = 2e6;
    detectDaily(g);
    const card = g.decisions().find((d) => d.title.includes('倒産の危機'))!;
    const id0 = g.s.nextId, my0 = g.s.cash;
    expect(g.decide(card.key, 'invest').ok).toBe(true);
    expect(g.s.cash).toBeLessThan(my0);
    expect(ledgerSince(g, id0)).toBe(g.s.cash - my0);
  });

  test('保有資産の急落：3割を売ると保有が減り現金が増える（取引履歴と一致）', () => {
    const g = mk(5, 3e7);
    g.decisionsOn = true;
    const c = g.s.companies.find((x) => x.status === 'listed' && !x.cty)!;
    g.marketOrder(c.id, 'buy', Math.floor(2e7 / c.price));
    days(g, 6);
    const mix = g.s.assetMix!;
    for (let i = 0; i < 5; i++) mix[mix.length - 1 - i] = { ...mix[mix.length - 1 - i] };
    mix[mix.length - 6] = { ...mix[mix.length - 6], s: mix[mix.length - 1].s * 1.3 };
    detectDaily(g);
    const card = g.decisions().find((d) => d.title === '保有資産が急に減っています')!;
    expect(card).toBeTruthy();
    const sh0 = g.s.holdings[c.id].shares, my0 = g.s.cash, id0 = g.s.nextId;
    expect(g.decide(card.key, 'trim').ok).toBe(true);
    expect(g.s.holdings[c.id].shares).toBe(sh0 - Math.floor(sh0 * 0.3));
    expect(g.s.cash).toBeGreaterThan(my0);
    expect(Math.abs(ledgerSince(g, id0) - (g.s.cash - my0))).toBeLessThan(1);
  });

  test('昇進の打診：受けると役職が上がり、断ると変わらない', () => {
    const g = mk();
    g.decisionsOn = true;
    g.career.st.job = { emp: { kind: 'co', id: g.s.companies[0].id }, name: 'テスト工業', cty: 'mizuho', city: '蒼都', job: JOB_DEFS.find((j) => ladderOf(j).length > 3)!.id, type: 'regular', traits: { promo: 3, stability: 3, wlb: 3, growth: 3 }, base: 25e4, rank: 0, rankSince: 0, start: 0, eval: 60, raisedYear: 0, promoChecked: 0 } as unknown as typeof g.career.st.job;
    askPromotion(g, '主任', 30e4);
    const k = g.decisions().find((d) => d.title.includes('昇進'))!.key;
    expect(g.decide(k, 'accept').ok).toBe(true);
    expect(g.career.st.job!.rank).toBe(1);
    askPromotion(g, '係長', 35e4);
    const k2 = g.decisions().find((d) => d.title.includes('係長'))!.key;
    expect(g.decide(k2, 'decline').ok).toBe(true);
    expect(g.career.st.job!.rank).toBe(1);
  });
});

describe('セーブ・ロード', () => {
  test('未対応の判断はセーブに残り、ロード後も同じ内容で表示される', () => {
    const g = mk();
    g.decisionsOn = true;
    noticeLayoff(g, 'テスト工業');
    noticeLayoff(g, '別の会社');
    const keys = g.decisions().map((d) => d.key);
    const g2 = new Game(deserialize(serialize(g.s)), new SeededRng(1));
    expect(g2.decisions().map((d) => d.key)).toEqual(keys);
    g2.pausePolicy = majorOnly;
    const t0 = g2.s.tick;
    g2.step();
    expect(g2.s.tick).toBe(t0);
  });

  test('判断の項目がない旧セーブ（v20）を読み込むと空の状態が加わる', () => {
    const g = mk();
    days(g, 1);
    const d = deserialize(serialize(g.s)) as any;
    delete d.dq; d.version = 20;
    const raw = JSON.stringify(d);
    const text = JSON.stringify({ app: 'kabu-casino', version: 20, savedAt: Date.now(), checksum: checksum(raw), data: '@@' }).replace('"@@"', raw);
    const st = deserialize(text);
    expect(st.version).toBe(SAVE_VERSION);
    expect(st.dq).toEqual({ v: 1, seq: 1, q: [], cool: {}, log: [] });
    expect(st.cash).toBe(g.s.cash);
  });
});
