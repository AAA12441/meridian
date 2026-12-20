// v39：世界経済100・株式市場100テーマ（セーブ v42）
import { beforeAll, describe, expect, test } from 'vitest';
import { Game, newState, startLifetime, SAVE_VERSION } from '../src/engine/game';
import { deserialize, serialize } from '../src/engine/save';
import { SeededRng } from '../src/engine/rng';
import { testFlags } from '../src/engine/features';
import { THEMES, THEME_MAP, validateThemes } from '../src/engine/themes/registry';
import { lotOf, tcOf } from '../src/engine/themes/ops';
import type { ThCase } from '../src/engine/themes/types';
import type { Company } from '../src/engine/types';

const mk = (seed = 7) => { const g = new Game(newState('normal', seed), new SeededRng(seed + 1)); g.guardMs = 0; g.s.cash = 5e8; return g; };
const days = (g: Game, n: number) => { for (let i = 0; i < 8 * n; i++) g.step(); };
const money = (g: Game) => g.s.cash + (g.s.reservedCash ?? 0);
const ledgerSince = (g: Game, id: number) => (g.s.ledger ?? []).filter((e) => e.id >= id).reduce((a, e) => a + e.amount, 0);
/** 案件を次の段階へ（期限を今日にして1日進める） */
const next = (g: Game, k: ThCase) => { const st = k.st; g.th!.hurry(k); days(g, 1); return k.st !== st || k.end !== undefined; };
const finish = (g: Game, k: ThCase, max = 12) => { for (let i = 0; i < max && k.end === undefined; i++) next(g, k); return k; };
const home = (g: Game, f: (c: Company) => boolean = () => true) => g.s.companies.find((c) => c.status === 'listed' && !c.action && !c.pf && (!c.cty || c.cty === 'mizuho') && f(c))!;
const answer = (g: Game, k: ThCase, ch: string) => g.th!.runCrisis({ kind: 'th', data: { cid: k.id, st: k.st }, until: g.day + 5, dflt: 'none' } as never, ch);

let base: Game;
beforeAll(() => { base = mk(); days(base, 5); });

describe('定義', () => {
  test('W01〜W100・S01〜S100 がそろい、遷移と連鎖の先が存在する', () => {
    expect(validateThemes()).toEqual([]);
    expect(THEMES.filter((d) => d.ns === 'W').length).toBe(100);
    expect(THEMES.filter((d) => d.ns === 'S').length).toBe(100);
  });
  test('すべてのテーマに到達の経路がある（抽選・既存の出来事・連鎖・日程・本体のフック）', () => {
    const spawned = new Set(THEMES.flatMap((d) => d.st.flatMap((s) => (s.sp ?? []).map((p) => p.th))));
    const hooked = new Set(['S19', 'S20', 'S70', 'S50']);
    const lost = THEMES.filter((d) => d.bw === 0 && !(d.ext?.length) && !spawned.has(d.id) && !hooked.has(d.id)).map((d) => d.id);
    expect(lost).toEqual([]);
  });
  test('仕様書の20本の連鎖の各段がつながっている', () => {
    const chains = [
      ['W01', 'W15', 'S30', 'S32'], ['W03', 'W32', 'W05', 'W33'], ['W09', 'W36', 'W22', 'W02'], ['W13', 'S31', 'W14'], ['W04', 'S26', 'S27'], ['S26', 'S01'],
      ['S07', 'S21', 'S11'], ['S37', 'S06', 'S10'], ['S06', 'S39'], ['S02', 'S03', 'S40'], ['W41', 'W36', 'S39'], ['W48', 'S14', 'S13'], ['W50', 'S49', 'W20'],
      ['W51', 'W39', 'S76'], ['W53', 'S80', 'S79'], ['W62', 'S83', 'S93'], ['W71', 'S91', 'S29'], ['W78', 'S87', 'S76'], ['W83', 'S30', 'S86'], ['W88', 'S26', 'S90'],
      ['W95', 'S95', 'S32'], ['W100', 'S100', 'S84'],
    ];
    for (const ch of chains) for (let i = 0; i + 1 < ch.length; i++) {
      const d = THEME_MAP[ch[i]];
      const to = d.st.flatMap((s) => (s.sp ?? []).map((p) => p.th));
      expect(to, `${ch[i]} → ${ch[i + 1]}`).toContain(ch[i + 1]);
    }
  });
});

describe('各テーマ：適格なら始まり、決着まで進み、お金の整合が保たれる', () => {
  for (const d of THEMES) {
    test(`${d.id} ${d.name}`, () => {
      const g = mk(11 + d.n + (d.ns === 'S' ? 200 : 0));
      days(g, 3);
      // 権利・判断のある案件はプレイヤーが保有しているときの流れも通す
      const x = g.th!.ctx();
      const cands = d.elig(x);
      if (!cands.length) { expect(g.th!.force(d.id)).toBeNull(); return; }
      const t = cands[0];
      if (t.co) { const c = g.company(t.co)!; if (c.status === 'listed' && !c.action) g.marketOrder(c.id, 'buy', Math.max(lotOf(c), 100)); }
      const id0 = g.s.nextId, m0 = money(g);
      const k = g.th!.force(d.id, t);
      expect(k).not.toBeNull();
      expect(k!.h.length).toBe(1);
      finish(g, k!, 20);
      expect(k!.end, `${d.id} が決着しない（段階 ${k!.st}）`).toBeDefined();
      expect(k!.h.length).toBeGreaterThanOrEqual(1);
      expect(Math.abs(money(g) - m0 - ledgerSince(g, id0))).toBeLessThan(2);
      expect(Number.isFinite(g.totalAssets())).toBe(true);
    });
  }
});

describe('数値の例（仕様書）', () => {
  test('S41 株主割当：100株・5株につき1株・800円。全部行使で120株・現金16,000円減／失効で100株・支払いなし', () => {
    for (const ch of ['all', 'skip']) {
      const g = mk(41);
      days(g, 2);
      const c = home(g, (y) => y.growth > 0.03 && y.price > 200);
      c.growth = Math.max(c.growth, 0.05);
      g.marketOrder(c.id, 'buy', 100);
      expect(g.s.holdings[c.id].shares).toBe(100);
      c.price = 1000;
      const k = g.th!.force('S41', { co: c.id })!;
      expect(k.v.px).toBe(800);
      next(g, k);
      expect(k.st).toBe('rec');
      expect(k.v.mine).toBe(20);
      answer(g, k, ch);
      const cash0 = g.s.cash, id0 = g.s.nextId;
      next(g, k);
      if (ch === 'all') { expect(g.s.holdings[c.id].shares).toBe(120); expect(cash0 - g.s.cash).toBe(16000); expect(ledgerSince(g, id0)).toBe(-16000); }
      else { expect(g.s.holdings[c.id].shares).toBe(100); expect(g.s.cash).toBe(cash0); }
    }
  });
  test('S44 自己株式の消却：発行済1,000・自己株100 → 60株消却 → 発行済940・自己株40・外部保有900', () => {
    const g = mk(44);
    const c = home(g);
    c.shares = 900; tcOf(c).tr = 100;
    expect(g.th!.ops.issued(c)).toBe(1000);
    g.th!.ops.cancelTreasury(c, 60);
    expect(g.th!.ops.issued(c)).toBe(940);
    expect(c.tc!.tr).toBe(40);
    expect(c.shares).toBe(900);
  });
  test('S80 債権売却：額面100万を97万で売る → 会社の現金+97万・費用3万・後で再び回収しない', () => {
    const g = mk(80);
    const c = home(g, (y) => ['construction', 'logistics', 'defense', 'aero', 'software'].some((i) => (y.ind ?? '') === i) || y.sector === 'cyber' || y.sector === 'infra');
    c.revenue = 100e4 / 0.04; c.cash = 0; c.equity = 1e9;
    const k = g.th!.force('S80', { co: c.id }) ?? (() => { const d = THEME_MAP.S80; const x = g.th!.ctx(); return g.th!.start(x, d, { co: c.id }, { direct: true }); })();
    expect(k).not.toBeNull();
    expect(Math.round(c.cash!)).toBe(970000);
    expect(Math.round(Number(k!.v.fee))).toBe(30000);
    expect(Math.round(1e9 - c.equity!)).toBe(30000);
    const cash1 = c.cash!;
    next(g, k!);
    expect(c.cash!).toBeLessThanOrEqual(cash1 + c.revenue); // 決着で売掛金の額を再び足さない（日々の営業の変動だけ）
    expect(k!.v.sold).toBe(1);
  });
  test('株式分割：100株×3,000円・平均取得2,400円、1→3 → 300株×1,000円・平均800円、評価30万・含み益6万', () => {
    const g = mk(15);
    const c = home(g);
    g.s.holdings[c.id] = { shares: 100, reserved: 0, cost: 240000 };
    c.price = 3000;
    g.th!.ops.split(c, 3);
    const h = g.s.holdings[c.id];
    expect(h.shares).toBe(300);
    expect(c.price).toBe(1000);
    expect(h.cost / h.shares).toBe(800);
    expect(h.shares * c.price).toBe(300000);
    expect(h.shares * c.price - h.cost).toBe(60000);
    expect(c.tc!.adj).toBe(3);
  });
  test('S16 株式併合：端株は併合前の株価で精算し、単元にならない注文は理由を通知して取り消す', () => {
    const g = mk(16);
    const c = home(g);
    g.marketOrder(c.id, 'buy', 123);
    const r0 = g.placeOrder(c.id, 'sell', 'limit', 7, c.price * 3);
    expect(r0.ok).toBe(true);
    const px = c.price, id0 = g.s.nextId, m0 = money(g);
    const r = g.th!.ops.reverseSplit(c, 10)!;
    expect(r.canceled).toBe(1);
    expect(r.frac).toBe(3);
    expect(r.cash).toBe(Math.floor(3 * px));
    expect(g.s.holdings[c.id].shares).toBe(12);
    expect(g.s.orders.filter((o) => o.companyId === c.id).length).toBe(0);
    expect(Math.abs(money(g) - m0 - ledgerSince(g, id0))).toBeLessThan(2);
  });
});

describe('権利・拘束・停止', () => {
  test('S22 公開買付け：応募で株を1回だけ拘束し、不成立で解除する', () => {
    const g = mk(22);
    const c = home(g, (y) => y.price * y.shares < 5000e8);
    g.marketOrder(c.id, 'buy', 200);
    const x = g.th!.ctx();
    const k = g.th!.start(x, THEME_MAP.S22, { co: c.id }, { direct: true })!;
    expect(c.action?.kind).toBe('tob');
    k.st = 'b'; // 対抗の買付けの段階で応募する
    g.th!.runCrisis({ kind: 'th', data: { cid: k.id, st: 'b' }, until: g.day + 5, dflt: 'hold' } as never, 'apply');
    expect(g.s.holdings[c.id].reserved).toBe(200);
    expect(g.th!.runCrisis({ kind: 'th', data: { cid: k.id, st: 'b' }, until: g.day + 5, dflt: 'hold' } as never, 'apply').text).toContain('回答済み');
    expect(g.s.holdings[c.id].reserved).toBe(200);
    expect(g.marketOrder(c.id, 'sell', 1).ok).toBe(false);
    const ng = THEME_MAP.S22.st.find((s) => s.k === 'ng')!;
    g.th!.enter(g.th!.ctx(), k, ng);
    expect(g.s.holdings[c.id].reserved).toBe(0);
    expect(c.action).toBeUndefined();
  });
  test('売買停止中は成行・予約注文が約定せず、再開後は売買できる', () => {
    const g = mk(67);
    const c = home(g);
    g.th!.ops.halt(c, 1, '特別気配');
    const r = g.marketOrder(c.id, 'buy', 10);
    expect(r.ok).toBe(false);
    expect(r.error).toContain('売買を一時停止');
    expect(g.placeOrder(c.id, 'buy', 'limit', 10, c.price * 2).ok).toBe(true);
    const p0 = c.price;
    days(g, 0.5);
    expect(c.price).toBe(p0);
    expect(g.s.holdings[c.id]?.shares ?? 0).toBe(0);
    days(g, 2);
    expect(g.s.holdings[c.id]?.shares ?? 0).toBe(10);
  });
  test('S64 売買単位：単位の倍数でない注文を断り、引下げ後は小さい単位で買える', () => {
    const g = mk(64);
    const c = home(g);
    tcOf(c).lot = 100;
    expect(g.marketOrder(c.id, 'buy', 50).ok).toBe(false);
    expect(g.marketOrder(c.id, 'buy', 100).ok).toBe(true);
    c.tc!.lot = 10;
    expect(g.marketOrder(c.id, 'buy', 50).ok).toBe(true);
    expect(lotOf(c)).toBe(10);
  });
  test('S09 優待：権利確定日の保有で1回だけ付与、使うと現金化、二重使用・期限切れは不可', () => {
    const g = mk(9);
    const c = home(g);
    tcOf(c).perk = { v: 3000, min: 100 };
    g.s.holdings[c.id] = { shares: 100, reserved: 0, cost: 100 * c.price };
    g.th!.ops.addPerk(c, 3000, g.day + 10);
    g.th!.ops.addPerk(c, 3000, g.day + 10);
    expect(g.s.th!.perks.length).toBe(1);
    const id = g.s.th!.perks[0].id, cash0 = g.s.cash;
    expect(g.th!.ops.usePerk(id).ok).toBe(true);
    expect(g.s.cash - cash0).toBe(3000);
    expect(g.th!.ops.usePerk(id).ok).toBe(false);
    g.th!.ops.addPerk(c, 3000, g.day - 1);
    expect(g.th!.ops.usePerk(g.s.th!.perks[1].id).ok).toBe(false);
  });
  test('S49 外貨配当：送金停止中は原通貨で記録、解除で1回だけ入金（権利は再判定しない）', () => {
    const g = mk(49);
    days(g, 2);
    const k = g.th!.start(g.th!.ctx(), THEME_MAP.S49, { c: 'armelia' }, { direct: true })!;
    expect(g.th!.onDivPay({ k: 'x@1', cid: 'cx', tk: 'TK', cty: 'armelia', amt: 10000, pay: g.day })).toBe('hold');
    expect(g.th!.onDivPay({ k: 'x@1', cid: 'cx', tk: 'TK', cty: 'armelia', amt: 10000, pay: g.day })).toBe('hold');
    expect(g.s.th!.fxdiv.length).toBe(1);
    const cash0 = g.s.cash, id0 = g.s.nextId;
    const paid = g.th!.ops.releaseFxDiv(k);
    expect(paid).toBeGreaterThan(0);
    expect(g.s.th!.fxdiv.length).toBe(0);
    expect(g.th!.ops.releaseFxDiv(k)).toBe(0);
    expect(money(g) - cash0).toBe(ledgerSince(g, id0));
  });
  test('S50 残余財産：破綻の時点の保有で請求権、残額ゼロなら支払いなし、二重に払わない', () => {
    const g = mk(50);
    days(g, 2);
    const c = home(g);
    g.s.holdings[c.id] = { shares: 300, reserved: 0, cost: 300 * c.price };
    c.cash = 1e12; c.debt = 0;
    g.th!.onDelist(c, 300);
    const k = g.s.th!.cases.find((y) => y.th === 'S50')!;
    expect(Number(k.v.per)).toBeGreaterThan(0);
    expect(g.s.th!.claims[0].sh).toBe(300);
    const cash0 = g.s.cash;
    finish(g, k);
    expect(k.res).toBe('残余財産の分配');
    expect(g.s.cash).toBeGreaterThan(cash0);
    expect(g.th!.ops.payClaim(k)).toBe(0);
  });
});

describe('モード・セーブ', () => {
  test('人生モードではテーマが発生しない', () => {
    testFlags.life = true;
    try {
      const g = new Game(startLifetime(newState('normal', 31), 'time'), new SeededRng(32));
      g.guardMs = 0;
      days(g, 60);
      expect(g.s.th?.cases.length ?? 0).toBe(0);
    } finally { testFlags.life = false; }
  });
  test('旧セーブ（v41・テーマなし）：足りない項目を足すだけで、過去の出来事の続編を一括で起こさない', () => {
    const g = mk(3);
    days(g, 30);
    const raw = JSON.parse(JSON.stringify(g.s));
    delete raw.th; raw.version = 41;
    for (const c of raw.companies) delete c.tc;
    const g2 = new Game(raw, new SeededRng(9));
    expect(g2.s.th).toBeDefined();
    expect(g2.s.th!.cases.length).toBe(0);
    expect(g2.s.th!.pend.length).toBe(0);
    expect(g2.s.th!.seenWx).toBeGreaterThanOrEqual(0);
    expect(SAVE_VERSION).toBeGreaterThanOrEqual(42);
  });
  test('セーブ・読み込みで案件の状態がそのまま戻り、同じセーブからは同じ案件・結果・残高で進む', () => {
    const a = mk(123); days(a, 90);
    const save = serialize(a.s);
    const b = new Game(deserialize(save), new SeededRng(1)); b.guardMs = 0;
    // 案件・予約・発生枠・乱数の状態がそのまま戻る（小数はセーブの形式で6桁に丸められる）
    const shape = (g: Game) => JSON.stringify({ ...g.s.th, cases: g.s.th!.cases.map((k) => [k.id, k.th, k.st, k.sd, k.until, k.root, k.h, Object.keys(k.v)]) });
    expect(shape(b)).toBe(shape(a));
    // 本体のセーブは数値の一部を丸めて保存する（v25 から）ので、比べるのは同じセーブから始めた2つの続き
    const c = new Game(deserialize(save), new SeededRng(1)); c.guardMs = 0;
    days(b, 40); days(c, 40);
    const sig = (g: Game) => JSON.stringify(g.s.th!.cases.map((k) => [k.id, k.th, k.st, k.res ?? '', k.t.co ?? k.t.c ?? '']));
    expect(b.s.th!.cases.length).toBeGreaterThan(5);
    expect(sig(c)).toBe(sig(b));
    expect(c.s.cash).toBe(b.s.cash);
  });
  test('2年間で発生枠が守られる（W 年2〜5件・S 月2〜5件＋続編の上限）', () => {
    const g = mk(5);
    days(g, 480);
    const st = g.s.th!;
    expect(st.stat.drawW).toBeGreaterThanOrEqual(3);
    expect(st.stat.drawW).toBeLessThanOrEqual(10);
    expect(st.stat.drawS).toBeGreaterThanOrEqual(2 * 24 * 0.7);
    expect(st.stat.drawS).toBeLessThanOrEqual(5 * 24);
    expect(st.stat.ext).toBeLessThanOrEqual((2 + 3) * 24);
    expect(st.cases.length).toBeLessThanOrEqual(260);
  });
});
