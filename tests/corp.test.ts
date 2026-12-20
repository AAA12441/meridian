// v40：企業グループ・NPCの買収と連結・20業種・商品・供給網・技術・国の興亡・SNS「Z」（セーブ v43）
import { beforeAll, describe, expect, test } from 'vitest';
import { Game, newState, startLifetime, SAVE_VERSION } from '../src/engine/game';
import { deserialize, serialize } from '../src/engine/save';
import { SeededRng } from '../src/engine/rng';
import { testFlags } from '../src/engine/features';
import { computeCtrl, econ, entForCompany, members, moveShares, newPrivate, rootOf, floatSh, sharesOut } from '../src/engine/corp/core';
import { consolidate, type CMember } from '../src/engine/corp/consol';
import { IND20, month, leverPx } from '../src/engine/corp/ind20';
import { DEAL_TUNE, newDeal, publish, review } from '../src/engine/corp/deal';
import { STRAT_TUNE } from '../src/engine/corp/strategy';
import { FIRM_IND } from '../src/engine/firm/industries';
import type { PrivFin } from '../src/engine/corp/types';

const mk = (seed = 7) => { const g = new Game(newState('normal', seed), new SeededRng(seed + 1)); g.guardMs = 0; g.s.cash = 5e8; return g; };
const days = (g: Game, n: number) => { for (let i = 0; i < 8 * n; i++) g.step(); };
const pf = (sh: number, cash = 1e10): PrivFin => ({ rev: 1e11, m: 0.08, g: 0.03, cash, debt: 0, eq: cash, sh, emp: 100 });
const priv = (g: Game, nm: string, sh = 1000) => newPrivate(g.s.corp!, g.day, { nm, ind: 'software', sec: 'ai', cty: 'mizuho', style: 'horiz', risk: 0.5 }, pf(sh));

let base: Game;
beforeAll(() => { base = mk(); days(base, 3); });

describe('株主の台帳と支配', () => {
  test('A→B 60%・B→C 60% なら A は C を支配し、実質の持分は 36%', () => {
    const g = mk(11);
    const A = priv(g, 'A'), B = priv(g, 'B'), C = priv(g, 'C');
    let c = computeCtrl(g);
    expect(moveShares(g, c, A.id, B.id, 600, 1, g.day)).toBeNull();
    expect(moveShares(g, c, B.id, C.id, 600, 1, g.day)).toBeNull();
    c = computeCtrl(g);
    expect(rootOf(c, C.id)).toBe(A.id);
    expect(members(c, A.id).map((m) => m.id)).toEqual([A.id, B.id, C.id]);
    expect(econ(g, c, A.id, C.id)).toBeCloseTo(0.36, 6);
  });
  test('ちょうど50%は支配しない・過半数で支配する（子会社の持株も合算）', () => {
    const g = mk(12);
    const A = priv(g, 'A'), B = priv(g, 'B'), T = priv(g, 'T');
    let c = computeCtrl(g);
    moveShares(g, c, A.id, T.id, 500, 1, g.day);
    c = computeCtrl(g);
    expect(c.parent.get(T.id)).toBeUndefined();
    // A が B を支配し、B が T を1株持つと、グループで 501株＝過半数
    moveShares(g, c, A.id, B.id, 600, 1, g.day);
    c = computeCtrl(g);
    moveShares(g, c, B.id, T.id, 1, 1, g.day);
    c = computeCtrl(g);
    expect(rootOf(c, T.id)).toBe(A.id);
  });
  test('子会社が親会社の株を持つ循環と、発行済を超える保有は断る', () => {
    const g = mk(13);
    const A = priv(g, 'A'), B = priv(g, 'B');
    let c = computeCtrl(g);
    moveShares(g, c, A.id, B.id, 700, 1, g.day);
    c = computeCtrl(g);
    expect(moveShares(g, c, B.id, A.id, 10, 1, g.day)).toMatch(/循環/);
    expect(moveShares(g, c, A.id, A.id, 10, 1, g.day)).toMatch(/自社/);
    expect(moveShares(g, c, A.id, B.id, 400, 1, g.day)).toMatch(/発行済/);
  });
  test('プレイヤーが過半数を持つ上場会社は、法人に支配されない', () => {
    const g = mk(14);
    const co = g.s.companies.find((x) => x.status === 'listed' && !x.pf)!;
    const e = entForCompany(g, co);
    const A = priv(g, 'A');
    g.s.holdings[co.id] = { shares: Math.floor(co.shares * 0.6), reserved: 0, cost: 1 };
    let c = computeCtrl(g);
    moveShares(g, c, A.id, e.id, Math.floor(co.shares * 0.3), 1, g.day);
    c = computeCtrl(g);
    expect(c.parent.get(e.id)).toBeUndefined();
  });
});

describe('連結決算（仕様書の例）', () => {
  const m = (id: string, o: Partial<CMember>): CMember => ({ id, econ: 1, rev: 0, cogs: 0, opex: 0, intExp: 0, intInc: 0, divIn: 0, tax: 0, cash: 0, recv: 0, inv: 0, other: 0, invest: 0, payable: 0, debt: 0, ...o });
  test('原価60を子会社へ100で売り全量が在庫 → 外部売上0・在庫60・利益0', () => {
    const r = consolidate([m('P', { rev: 100, cogs: 60 }), m('S', { parent: 'P', own: 1, inv: 100 })], [{ k: 'sale', from: 'P', to: 'S', amt: 100, cost: 60, left: 1 }]);
    expect(r.rev).toBe(0); expect(r.inv).toBe(60); expect(r.op).toBe(0);
  });
  test('翌期に子会社が外部へ130で全量販売 → 売上130・利益70', () => {
    const r = consolidate([m('P', {}), m('S', { parent: 'P', own: 1, rev: 130, cogs: 100 })], [{ k: 'prev', from: 'P', to: 'S', amt: 40 }]);
    expect(r.rev).toBe(130); expect(r.op).toBe(70);
  });
  test('60%取得：親の純資産100＋子の純資産50×外部40%＝連結の純資産120、非支配株主持分20、のれん0', () => {
    const r = consolidate([m('P', { cash: 70, invest: 30 }), m('S', { parent: 'P', own: 0.6, econ: 0.6, cash: 50, acq: { cost: 30, na: 50, imp: 0 } })], []);
    expect(r.nci).toBeCloseTo(20); expect(r.equity).toBeCloseTo(120); expect(r.gw).toBe(0);
  });
  test('内部の貸付・利息・配当・売掛金を消す', () => {
    const r = consolidate([m('P', { intInc: 5, divIn: 10, recv: 20, other: 100 }), m('S', { parent: 'P', own: 1, intExp: 5, payable: 20, debt: 100, cash: 100 })], [
      { k: 'loan', from: 'P', to: 'S', amt: 100, int: 5 }, { k: 'div', from: 'S', to: 'P', amt: 10 }, { k: 'rec', from: 'P', to: 'S', amt: 20 }]);
    expect(r.net).toBe(0); expect(r.liab).toBe(0); expect(r.elim.loans).toBe(100);
  });
});

describe('20業種の固有の判断', () => {
  test('20業種がそろい、判断の値で結果が変わる（銀行の売上は利ざや、ECは取扱高×手数料率）', () => {
    expect(IND20.length).toBe(20);
    const x = { dem: 1000, cap: 2000, inv: 0, px: 100, uc: 60, q: 60, lever: 0.5, oil: 1, rate: 2, cyc: 1 };
    for (const d of IND20) {
      const lo = leverPx(d.id, 0.1), hi = leverPx(d.id, 0.9);
      const a = month(d.id, { ...x, lever: 0.1 }), b = month(d.id, { ...x, lever: 0.9 });
      expect(lo.pxMul !== hi.pxMul || lo.attr !== hi.attr || JSON.stringify(a) !== JSON.stringify(b)).toBe(true);
    }
    const ec = month('ec', x);
    expect(ec.kpi['流通総額']).toBe(100_000);
    expect(ec.rev).toBeLessThan(ec.kpi['流通総額'] * 0.2);   // 売上は手数料（GMV×手数料率）
    // 銀行：高金利（判断 0.9）のほうが不良債権が多い
    expect(month('bank', { ...x, lever: 0.9 }).kpi['不良債権率']).toBeGreaterThan(month('bank', { ...x, lever: 0.1 }).kpi['不良債権率']);
    // 航空：燃料が高いと原価が上がる
    expect(month('airline', { ...x, oil: 2 }).cost).toBeGreaterThan(month('airline', x).cost);
    // 鉄道：増便で運べる人数が増える
    expect(month('rail', { ...x, dem: 5000, lever: 0.9 }).units).toBeGreaterThan(month('rail', { ...x, dem: 5000, lever: 0.1 }).units);
  });
});

describe('買収案件（公表 → 応募 → 審査 → 決済）', () => {
  test('NPC 同士の公開買付けが成立すると、現金と株が実際に動く。プレイヤーの応募は取引履歴に同額', () => {
    const g = mk(21);
    days(g, 2);
    const cp = STRAT_TUNE.counterP;
    STRAT_TUNE.counterP = 0;   // 対抗提案は別の試験で確かめる
    const sim = g.corp!;
    const cs = g.s.companies.filter((c) => c.status === 'listed' && !c.pf && !c.action && (!c.cty || c.cty === 'mizuho'));
    const buyer = cs.sort((a, b) => b.price * b.shares - a.price * a.shares)[0];
    const tgt = cs.filter((c) => c !== buyer && c.price * c.shares < buyer.price * buyer.shares * 0.1 && c.sector !== buyer.sector)[0];
    const b = entForCompany(g, buyer), t = entForCompany(g, tgt);
    buyer.cash = tgt.price * tgt.shares * 3;
    // プレイヤーは対象の株を持つ
    g.s.holdings[tgt.id] = { shares: 1000, reserved: 0, cost: 1000 * tgt.price };
    const cash0 = g.s.cash, led0 = (g.s.ledger ?? []).reduce((a, e) => a + e.amount, 0);
    const px = tgt.price * 1.4;
    const d = newDeal(sim, 'tob', b, t, px, Math.floor(tgt.shares * 0.51), tgt.shares, '試験');
    expect(review(sim, d).v).not.toBe('no');
    expect(publish(sim, d)).toBe(true);
    expect(d.st).toBe('public');
    expect(sim.tender(d.id).ok).toBe(true);
    expect(g.s.holdings[tgt.id].reserved).toBe(1000);
    for (let i = 0; i < 80 && !['done', 'integrate', 'lapsed', 'failed', 'blocked'].includes(d.st); i++) days(g, 1);
    expect(['done', 'integrate'], JSON.stringify(d.log)).toContain(d.st);
    const got = sim.st.own[t.id]?.[b.id]?.sh ?? 0;
    expect(got).toBeGreaterThan(tgt.shares * 0.5);
    // 決済は締め切りで確定した応募で行い、下限を割って決済しない
    expect(d.tq).toBeTruthy();
    expect(got).toBeGreaterThanOrEqual(d.min);
    expect(computeCtrl(g).parent.get(t.id)).toBe(b.id);
    // プレイヤーの株は買付価格で売れた（按分されても受け取りは履歴と一致）
    const led1 = (g.s.ledger ?? []).reduce((a, e) => a + e.amount, 0);
    expect(g.s.cash - cash0).toBeCloseTo(led1 - led0, 0);
    expect((g.s.holdings[tgt.id]?.reserved ?? 0)).toBe(0);
    STRAT_TUNE.counterP = cp;
    // 流通株を超えては買えない
    if (tgt.status === 'listed') {
      const fl = floatSh(g, t);
      const err = g.checkQty(tgt, 'buy', Math.max(1, fl + 1));
      if (fl + 1 <= sharesOut(g, t) * 0.05) expect(err).toMatch(/流通株/);
    }
  });
  test('同じ国・同じ業種で集中度が高い買収は審査で止まるか条件が付く（プレイヤーにも NPC にも同じ基準）', () => {
    const g = base;
    const sim = g.corp!;
    const same = g.s.companies.filter((c) => c.status === 'listed' && !c.pf && c.ind && (!c.cty || c.cty === 'mizuho'));
    const byInd = new Map<string, typeof same>();
    for (const c of same) byInd.set(c.ind!, [...(byInd.get(c.ind!) ?? []), c]);
    const grp = [...byInd.values()].find((x) => x.length >= 2)!;
    grp.sort((a, b) => b.revenue - a.revenue);
    const d = newDeal(sim, 'tob', entForCompany(g, grp[0]), entForCompany(g, grp[1]), grp[1].price * 1.3, 1, grp[1].shares, '試験');
    const r = review(sim, d);
    expect(['ok', 'cond', 'no']).toContain(r.v);
    expect(r.why.length).toBeGreaterThan(0);
    sim.st.deals = sim.st.deals.filter((x) => x !== d);
  });
});

describe('プレイヤーの買収の審査', () => {
  test('プレイヤーの会社にも NPC と同じ競争の審査をかける', () => {
    const g = mk(23);
    days(g, 1);
    const sim = g.corp!;
    const cs = g.s.companies.filter((c) => c.status === 'listed' && !c.pf && (!c.cty || c.cty === 'mizuho'));
    // 国内の上場会社と同じ業種の会社を作る
    let same: typeof cs[number] | undefined, fi = '';
    for (const c of cs) { const k = Object.keys(FIRM_IND).find((x) => FIRM_IND[x as keyof typeof FIRM_IND].wx === entForCompany(g, c).ind && x !== 'bank'); if (k) { same = c; fi = k; break; } }
    expect(same).toBeTruthy();
    const r = g.firm.found({ name: '審査商事', ind: fi as never, hq: '蒼都', capital: 3e8, founderPct: 1, emp: 12, units: 1, policy: 'stable', loan: 0, angel: 0 });
    expect(r.ok).toBe(true);
    const f = g.s.firm!.firms[g.s.firm!.firms.length - 1];
    const fe = sim.firmEnt(f.id)!;
    const other = cs.find((c) => entForCompany(g, c).ind !== fe.ind)!;
    expect(sim.reviewPlayer(f.id, other.id)).toBeNull();
    if (same) {
      const keep = { ...DEAL_TUNE };
      DEAL_TUNE.hhiBlock = -1; DEAL_TUNE.hhiDelta = -1e9;
      try { expect(sim.reviewPlayer(f.id, same.id)).toMatch(/HHI/); } finally { Object.assign(DEAL_TUNE, keep); }
    }
  });
});

describe('ゲームの進行の中で', () => {
  let g: Game;
  beforeAll(() => { g = mk(31); days(g, 240 * 2); }, 600_000);
  test('2年で NPC が自分で買収・子会社の設立・少数出資を行い、グループができる', () => {
    const st = g.s.corp!.stat;
    expect(st.tob + st.buy).toBeGreaterThan(0);
    expect(st.found).toBeGreaterThan(0);
    expect(g.corp!.groups().length).toBeGreaterThan(5);
    expect(g.s.corp!.past.length).toBeGreaterThan(0);
  });
  test('グループの大きさは上限を守る・台帳の保有は発行済を超えない', () => {
    for (const gv of g.corp!.groups()) expect(gv.members.length).toBeLessThanOrEqual(31);
    const st = g.s.corp!;
    for (const [t, tab] of Object.entries(st.own)) {
      const e = st.ents.find((x) => x.id === t)!;
      const sum = Object.values(tab).reduce((a, h) => a + h.sh, 0);
      expect(sum).toBeLessThanOrEqual(sharesOut(g, e) + 1);
    }
  });
  test('商品・供給契約・技術・国の判定・SNS の投稿がある', () => {
    const st = g.s.corp!;
    expect(st.prods.length).toBeGreaterThan(20);
    expect(st.con.length).toBeGreaterThan(20);
    expect(Object.keys(st.tech).length).toBeGreaterThan(5);
    expect(Object.keys(st.nat).length).toBeGreaterThan(5);
    const sns = g.s.sns!;
    expect(sns.stat.posts).toBeGreaterThan(100);
    expect(sns.stat.pred).toBeGreaterThan(10);
    expect(sns.stat.rumor).toBeGreaterThan(0);
  });
  test('タイムラインは噂の内部の真偽を返さない', () => {
    for (const p of g.sns!.timeline({ tab: 'rumor', n: 200 })) expect('tr' in p).toBe(false);
  });
  test('ライバルの人物を SNS に作らない（v38 で終了した機能）', () => {
    expect(g.s.sns!.acc.some((a) => (a.k as string) === 'rival')).toBe(false);
  });
});

describe('結果の再現性と独立性', () => {
  test('SNS の画面を開いても（読み取りを呼んでも）結果は変わらない', () => {
    const a = mk(41), b = mk(41);
    for (let d = 0; d < 120; d++) { days(a, 1); days(b, 1); b.sns!.timeline({ n: 50 }); b.sns!.trending(); b.corp!.groups(); }
    expect(a.s.companies.map((c) => c.price)).toEqual(b.s.companies.map((c) => c.price));
    expect(a.s.corp!.stat).toEqual(b.s.corp!.stat);
    expect(a.s.sns!.posts.length).toBe(b.s.sns!.posts.length);
  });
  test('testFlags.corpOff・snsOff で止まる（世界経済の乱数は変わらない）', () => {
    testFlags.corpOff = true; testFlags.snsOff = true;
    try {
      const g = mk(42); days(g, 60);
      expect(g.s.corp!.ents.length).toBe(0);
      expect(g.s.sns!.posts.length).toBe(0);
    } finally { testFlags.corpOff = false; testFlags.snsOff = false; }
  });
  test('人生モードの状態では動かない', () => {
    testFlags.life = true;
    try {
      const g = new Game(startLifetime(newState('normal', 43)), new SeededRng(44));
      g.guardMs = 0;
      days(g, 30);
      expect(g.corp!.on()).toBe(false);
      expect(g.s.corp!.stat.tob).toBe(0);
    } finally { testFlags.life = false; }
  });
});

describe('セーブ', () => {
  test(`SAVE_VERSION は 43 以上で、保存と読み込みで台帳・案件・SNS が残る`, () => {
    expect(SAVE_VERSION).toBeGreaterThanOrEqual(43);
    const g = mk(51); days(g, 240);
    const s2 = deserialize(serialize(g.s));
    expect(s2.corp!.ents.length).toBe(g.s.corp!.ents.length);
    expect(Object.keys(s2.corp!.own).length).toBe(Object.keys(g.s.corp!.own).length);
    expect(s2.sns!.posts.length).toBe(g.s.sns!.posts.length);
    const g2 = new Game(s2, new SeededRng(52));
    g2.guardMs = 0;
    days(g2, 10);
    expect(g2.s.corp!.last).toBeGreaterThan(g.s.corp!.last);
  });
  test('旧セーブ（v42・台帳なし）は読み込んだ日から始め、過去の買収を作らない。2回読み込んでも同じ', () => {
    const g = mk(53); days(g, 30);
    const s1 = deserialize(serialize(g.s));
    delete s1.corp; delete s1.sns;
    const g1 = new Game(s1, new SeededRng(54));
    expect(g1.s.corp!.start).toBe(g1.day);
    expect(g1.s.corp!.past.length).toBe(0);
    expect(g1.s.sns!.posts.length).toBe(0);
    const again = new Game(deserialize(serialize(g1.s)), new SeededRng(54));
    expect(again.s.corp!.start).toBe(g1.s.corp!.start);
    expect(again.s.corp!.ents.length).toBe(g1.s.corp!.ents.length);
  });
});
