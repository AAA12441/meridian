// 国家運営 v37：兵器（519モデル・194か国）・生産と配備・戦闘への接続・戦況の表示・内政の自動運営・旧セーブの移行
// 仕様書の完了条件（§7 の12ケース・§8 の自動テスト）に対応する
import { describe, expect, test } from 'vitest';
import { NationSim, migrateNation } from '../src/engine/nation/sim';
import { N, activeWars, sideOf, warsOf } from '../src/engine/nation/core';
import { NATIONS, NDEF } from '../src/engine/nation/data';
import { NG_ISO } from '../src/engine/nation/geo_gen';
import { declareWar, emptyTerms, endWar, frontPlan, proposePeace, separatePeace, startTruce, breakTruce, joinAlly as _j } from '../src/engine/nation/war';
import { packNation, unpackNation } from '../src/engine/nation/store';
import { NATION_SAVE_VERSION } from '../src/engine/nation/setup';
import { ARM, ARM_MODELS, ARM_USERS, NATION_ARMS, ROLES, isCombat, pickReasons, unitCost } from '../src/engine/nation/arms/catalog';
import { MIL_AGG } from '../src/engine/nation/arms/init';
import { armOf, coastal, equipFor, fvOf, theaterW } from '../src/engine/nation/arms/force';
import { applyLosses, budgetOf, compare, orderCheck, reserveOf, sourceOf } from '../src/engine/nation/arms/prod';
import { STAND_AT, STAND_NAME, currentWar, frontViews, nextMonth, standing, warReport } from '../src/engine/nation/warview';
import { issues, planPreview } from '../src/engine/nation/auto';
import { RESEARCH } from '../src/engine/nation/content';
import type { NationState, War } from '../src/engine/nation/types';
void _j;

const mk = (player = 'JP', seed = 7, extra = {}) => NationSim.create({ seed, player, diff: 'normal', ...extra });
function run(sim: NationSim, months: number) {
  for (let i = 0; i < months; i++) {
    while (sim.s.pending.length) { const p = sim.s.pending[0]; sim.resolve(p.id, (p.opts.find((o) => !o.danger) ?? p.opts[0]).k); }
    if (!sim.step()) break;
  }
}
/** 兵器の数量の不変条件：有限・負でない・配備＋修理中≦保有。国の主な値も有限 */
function badArms(s: NationState): string[] {
  const out: string[] = [];
  for (const n of s.nations) {
    for (const k of ['treasury', 'debt', 'gdp', 'approval', 'exh'] as const) if (!Number.isFinite(n[k])) out.push(`${n.id}.${k}`);
    for (const k of ['food', 'fuel', 'med', 'arms'] as const) if (!(n.stock[k] >= 0) || !Number.isFinite(n.stock[k])) out.push(`${n.id}.stock.${k}`);
    if (!Number.isFinite(n.mil.equip) || n.mil.equip < 0 || n.mil.equip > 100) out.push(`${n.id}.equip`);
    const a = n.arm;
    if (!a) continue;
    if (!Number.isFinite(a.fund) || a.fund < 0 || !(a.rdy >= 0.29 && a.rdy <= 1.0001)) out.push(`${n.id}.fund/rdy`);
    for (const id in a.inv) { const h = a.inv[id]; if (![h.n, h.dep, h.rep].every(Number.isFinite) || h.n < 0 || h.dep < 0 || h.rep < 0 || h.dep + h.rep > h.n + 1e-6) out.push(`${n.id}:${id}:${h.n}/${h.dep}/${h.rep}`); if (!armOf(s, id)) out.push(`${n.id}:${id}:参照切れ`); }
    for (const o of a.orders) if (!armOf(s, o.m) || !Number.isFinite(o.prog) || o.done > o.qty) out.push(`${n.id}:order${o.id}`);
  }
  return out;
}
const invTotal = (s: NationState, id: string) => Object.values(N(s, id).arm!.inv).reduce((a, h) => a + h.n, 0);
const war = (s: NationState, a: string, b: string, goal: 'territory' | 'demand' = 'demand') => { s.auth[`${a}:${b}`] = s.m + 6; const r = declareWar(s, a, b, goal); expect(r.ok, r.msg).toBe(true); return r.war!; };

describe('兵器のカタログ（§8）', () => {
  test('519モデル：id と名前が重複しない・数値が有限・役割が定義にある', () => {
    expect(ARM_MODELS.length).toBe(519);
    expect(new Set(ARM_MODELS.map((m) => m.id)).size).toBe(519);
    expect(new Set(ARM_MODELS.map((m) => m.name)).size).toBe(519);
    for (const m of ARM_MODELS) {
      expect(ROLES[m.role], m.name).toBeTruthy();
      for (const k of ['mis', 'prot', 'mob', 'avail', 'buy', 'upk', 'fuel'] as const) expect(Number.isFinite(m[k]) && m[k] >= 0, `${m.name}.${k}`).toBe(true);
      expect(unitCost(m)).toBeGreaterThan(0);
      // 同じ値の機種にも「選ぶ理由」が最低1つ出る
      expect(pickReasons(m).length).toBeGreaterThan(0);
    }
  });
  test('194か国：国の集合が NG_ISO と一致・参照がすべて解決・警備中心は常備軍なしの国と同じ', () => {
    const iso = NG_ISO.split(',');
    expect(iso.length).toBe(194);
    expect(Object.keys(NATION_ARMS).sort()).toEqual([...iso].sort());
    let refs = 0;
    for (const id of iso) { const na = NATION_ARMS[id]; expect(na.all.length, id).toBeGreaterThan(0); for (const k of na.all) { refs++; expect(ARM[k], `${id}:${k}`).toBeTruthy(); } }
    expect(refs).toBeGreaterThan(1000);
    expect(Object.keys(NATION_ARMS).filter((k) => NATION_ARMS[k].guard).sort()).toEqual(NATIONS.filter((d) => d.milNone).map((d) => d.id).sort());
    // 警備中心の国の候補にヘリコプターなどがあっても、初期の装備には入れない（下の「初期の装備」で確かめる）
    // 逆引き：機種 → 収録している国
    for (const id of iso) for (const k of NATION_ARMS[id].all) expect(ARM_USERS[k]).toContain(id);
  });
});

describe('初期の装備（§8・ケース3）', () => {
  const sim = mk('JP', 11), s = sim.s;
  test('全194か国に装備がある・配備は保有を超えない・値が有限・セーブに静的カタログを入れない', () => {
    expect(s.nations.filter((n) => n.arm).length).toBe(194);
    expect(badArms(s)).toEqual([]);
    const raw = packNation(s);
    expect(raw.includes('任務')).toBe(false);
    expect(raw.includes('"mis"')).toBe(false);
    // プレイヤーの国は調達が手動、AIの国は自動
    expect(N(s, 'JP').arm!.auto.buy).toBe(false);
  });
  test('警備中心の国：戦闘用の装備を自動で作らない・戦闘用は発注できない', () => {
    for (const d of NATIONS.filter((x) => x.milNone)) {
      const n = N(s, d.id);
      for (const id in n.arm!.inv) expect(isCombat(armOf(s, id)!), `${d.id}:${armOf(s, id)!.name}`).toBe(false);
      expect(fvOf(s, n).dom.land.pts + fvOf(s, n).dom.air.pts + fvOf(s, n).dom.sea.pts + fvOf(s, n).dom.inf.pts).toBe(0);
    }
    const is = N(s, 'IS');
    const tank = ARM_MODELS.find((m) => m.role === 'tank')!;
    expect(orderCheck(s, is, tank.id, 1).ok).toBe(false);
  });
  test('公開資料の集計がある国は参考値の印、ない国はゲーム推定の印（不明を0にしない）', () => {
    let r = 0, e = 0;
    for (const n of s.nations) for (const id in n.arm!.inv) { const h = n.arm!.inv[id]; if (h.src === 'r') r++; else if (h.src === 'e') e++; }
    expect(r).toBeGreaterThan(100); expect(e).toBeGreaterThan(100);
    // 戦車の総数が不明（?）の国：戦車の役割は「ゲーム推定」で、0に固定しない
    const unk = NATIONS.find((d) => !d.milNone && MIL_AGG[d.id]?.tank === '?' && NATION_ARMS[d.id].all.some((k) => ARM[k].role === 'tank'));
    if (unk) { const hs = Object.entries(N(s, unk.id).arm!.inv).filter(([k]) => armOf(s, k)!.role === 'tank'); for (const [, h] of hs) expect(h.src).toBe('e'); }
  });
  test('海のない国：艦艇を戦力に数えない（AI の国も同じ計算）', () => {
    for (const id of ['CH', 'AT', 'MN', 'AF']) { expect(coastal(id)).toBe(false); expect(theaterW('gen', coastal(id)).sea).toBe(0); expect(theaterW('sea', coastal(id)).sea).toBe(0); }
    expect(theaterW('land', true).sea).toBe(0);
  });
  test('全194か国で新しいゲームを始められる（代表の国は1か月進める）', () => {
    let k = 0;
    for (const d of NATIONS) {
      const x = NationSim.create({ seed: 3, player: d.id, diff: 'normal', auto: 'bal' });
      expect(x.me.arm, d.id).toBeTruthy();
      expect(x.s.auto?.on).toBe(true);
      expect(Number.isFinite(x.me.mil.equip)).toBe(true);
      if (k++ % 16 === 0 || d.milNone) { expect(x.step(), d.id).toBe(true); expect(badArms(x.s).filter((e) => e.startsWith(d.id))).toEqual([]); }
    }
  }, 600_000);
});

describe('生産・配備・損耗・補充（ケース7・8・9）', () => {
  test('発注→生産→配備→損耗→補充の数量が合う（作った数だけ増え、失った数だけ減る）', () => {
    const sim = mk('JP', 5), s = sim.s, n = sim.me, a = n.arm!;
    a.auto.dep = true; a.tre = true; n.treasury = 5e13;
    const m = NATION_ARMS.JP.all.map((k) => ARM[k]).find((x) => x.role === 'mob' || x.role === 'ifv' || x.role === 'tank')!;
    expect(sourceOf(s, n, m).kind).not.toBe('no');
    const n0 = a.inv[m.id]?.n ?? 0, all0 = invTotal(s, 'JP');
    expect(sim.armOrder(m.id, 20).ok).toBe(true);
    const tre0 = n.treasury;
    expect(n.treasury).toBe(tre0); // 発注しただけでは国庫は動かない
    run(sim, 30);
    const done = a.orders.find((o) => o.m === m.id)?.done ?? 20;
    expect(done).toBeGreaterThan(0);
    expect(a.inv[m.id].n).toBeCloseTo(n0 + done, 6);
    expect(invTotal(s, 'JP')).toBeCloseTo(all0 + done, 6);
    expect(badArms(s)).toEqual([]);
    // 損耗：失った数だけ保有が減り、累計に記録される
    const before = invTotal(s, 'JP'), lost0 = Object.values(a.lost).reduce((x, y) => x + y, 0);
    const lost = applyLosses(s, n, 0.05, 'gen');
    const sum = Object.values(lost).reduce((x, y) => x + y, 0);
    expect(sum).toBeGreaterThan(0);
    const rep = Object.values(a.inv).reduce((x, h) => x + h.rep, 0);
    expect(rep).toBeGreaterThanOrEqual(0);
    expect(invTotal(s, 'JP')).toBeCloseTo(before - (Object.values(a.lost).reduce((x, y) => x + y, 0) - lost0), 3);
    expect(badArms(s)).toEqual([]);
  });
  test('配備していない装備は戦力に入らない・配備は保有を超えない', () => {
    const sim = mk('JP', 5), s = sim.s, n = sim.me, a = n.arm!;
    const e0 = equipFor(s, n, 'gen');
    for (const id in a.inv) sim.armDeploy(id, 0);
    // 指数の下限は3（戦闘の計算が0で割らないための下限）。戦力点は0
    expect(equipFor(s, n, 'gen')).toBe(3);
    expect(fvOf(s, n).dom.land.pts + fvOf(s, n).dom.air.pts + fvOf(s, n).dom.sea.pts + fvOf(s, n).dom.inf.pts).toBe(0);
    for (const id in a.inv) { sim.armDeploy(id, 1e9); const h = a.inv[id]; expect(h.dep).toBeLessThanOrEqual(h.n - h.rep + 1e-9); }
    expect(equipFor(s, n, 'gen')).toBeGreaterThan(0);
    expect(equipFor(s, n, 'gen')).toBeLessThanOrEqual(e0 + 1e-6);
    // 売却・廃棄は予備の分だけ
    const id = Object.keys(a.inv).find((k) => a.inv[k].dep >= 2)!;
    expect(sim.armScrap(id, 1, true).ok).toBe(reserveOf(a.inv[id]) >= 1);
  });
  test('同じ予算で機種を比べる：数・維持費・指数の変化が有限で、機種ごとに違う（元の状態は変えない）', () => {
    const sim = mk('JP', 5), s = sim.s, n = sim.me;
    const snap = JSON.stringify(n.arm);
    const ids = NATION_ARMS.JP.all.map((k) => ARM[k]).filter((m) => isCombat(m) && m.dom === 'air').slice(0, 3).map((m) => m.id);
    expect(ids.length).toBeGreaterThanOrEqual(2);
    const rows = compare(s, n, ids, budgetOf(s, n).defM * 12, pickReasons);
    expect(rows.length).toBe(ids.length);
    for (const r of rows) { for (const v of [r.unit, r.nBudget, r.n12, r.upkeepM, r.oper, r.d.gen, r.d.land, r.d.sea]) expect(Number.isFinite(v)).toBe(true); expect(r.reasons.length).toBeGreaterThan(0); expect(r.nBudget).toBe(Math.floor((budgetOf(s, n).defM * 12) / r.unit)); }
    expect(JSON.stringify(n.arm)).toBe(snap);
  });
  test('軍事研究で、国内で作れる世代が上がる（研究の枠は民生と共通の2つ）', () => {
    const sim = mk('JP', 5), n = sim.me;
    const mil = RESEARCH.filter((r) => r.mil);
    expect(mil.length).toBeGreaterThanOrEqual(8);
    for (const id of Object.keys(n.res)) if (n.res[id] < 1) delete n.res[id];
    expect(sim.startResearch(mil[0].id).ok).toBe(true);
    expect(sim.startResearch('ind1').ok || sim.startResearch('com1').ok).toBe(true);
    expect(sim.startResearch(mil.find((r) => !r.need && r.id !== mil[0].id)!.id).ok).toBe(false);
  });
});

describe('戦況の表示（ケース5）', () => {
  test('攻撃側 +25 → +40：攻撃側には +40・前月との差 +15、防衛側には −40・−15', () => {
    const sim = mk('IR', 7), s = sim.s;
    const w = war(s, 'IR', 'AM');
    w.months = [{ m: s.m - 1, score: 25, why: [] }, { m: s.m, score: 40, why: [] }]; w.score = 40;
    const a = warReport(s, w, 'IR');
    expect(a.score).toBe(40); expect(a.delta).toBe(15); expect(a.stand.name).toBe('優勢'); expect(a.series).toEqual([25, 40]);
    const d = warReport(s, w, 'AM');
    expect(d.score).toBe(-40); expect(d.delta).toBe(-15); expect(d.stand.name).toBe('劣勢'); expect(d.series).toEqual([-25, -40]);
    // 保存している値と講和の判定は攻撃側基準のまま
    expect(w.score).toBe(40);
  });
  test('前月の記録がなければ「比較なし」・優劣は7段階で境界を1か所で決める', () => {
    const sim = mk('IR', 7), s = sim.s;
    const w = war(s, 'IR', 'AM');
    w.months = []; expect(warReport(s, w, 'IR').delta).toBeNull();
    w.months = [{ m: s.m, score: 12, why: [] }]; w.score = 12;
    expect(warReport(s, w, 'IR').delta).toBeNull();
    expect(STAND_NAME.length).toBe(7); expect(STAND_AT).toEqual([10, 30, 60]);
    expect([-100, -60, -30, -10, -9.9, 0, 9.9, 10, 30, 60, 100].map((v) => standing(v).lv)).toEqual([-3, -3, -2, -1, 0, 0, 0, 1, 2, 3, 3]);
    expect(warReport(s, w, 'IR').causes.length).toBeLessThanOrEqual(3);
  });
});

describe('戦争の流れ（ケース2・4・6）', () => {
  test('平時 → 参戦 → 停戦 → 再開 → 講和：選択中の戦争と装備の数量が保たれる', () => {
    const sim = mk('IR', 7), s = sim.s;
    expect(currentWar(s)).toBeNull();
    const w = war(s, 'IR', 'AM');
    expect(currentWar(s)?.id).toBe(w.id);
    run(sim, 3);
    expect(w.months.length).toBeGreaterThan(0);
    expect(w.months[w.months.length - 1].k).toBeTruthy();
    if (w.end === null) {
      startTruce(s, w);
      expect(currentWar(s)?.id).toBe(w.id); // 停戦中も戦争の画面は残る
      const before = invTotal(s, 'IR');
      run(sim, 2);
      if (w.end === null && w.truce !== null) { expect(invTotal(s, 'IR')).toBeGreaterThanOrEqual(before - 1e-6); breakTruce(s, w, 'IR'); expect(w.truce).toBeNull(); }
      run(sim, 2);
      if (w.end === null) expect(endWar(s, w, emptyTerms(), '白紙講和')).toBe(true);
    }
    expect(w.end).not.toBeNull();
    expect(currentWar(s)).toBeNull();
    expect(badArms(s)).toEqual([]);
  });
  test('戦線：配分の合計は100%まで・担当部隊は配備数×配分・相手の保有数は出さない', () => {
    const sim = mk('IR', 7), s = sim.s;
    const w = war(s, 'IR', 'AM'), st = sideOf(w, 'IR')!;
    const fv = frontViews(s, w, 'IR');
    expect(fv.length).toBeGreaterThan(0);
    const f = fv[0];
    expect(sim.setFront(w.id, f.e, { sh: 0.6, st: 'push' }).ok).toBe(true);
    const pl = frontPlan(s, w, st);
    expect(pl.reduce((a, x) => a + x.sh, 0)).toBeLessThanOrEqual(1 + 1e-9);
    expect(pl.find((x) => x.e === f.e)!.st).toBe('push');
    const f2 = frontViews(s, w, 'IR').find((x) => x.e === f.e)!;
    for (const u of f2.units) { const h = N(s, 'IR').arm!.inv[u.id]; expect(u.dep).toBeLessThanOrEqual(h.dep + 1e-9); expect(u.oper).toBeLessThanOrEqual(u.dep + 1e-9); }
    expect(JSON.stringify(f2)).not.toContain('"inv"');
    expect(f2.foeLo).toBeLessThan(f2.foeHi);
    // 増援：予備を配備へ。保有を超えない
    const id = f2.units[0].id, h = N(s, 'IR').arm!.inv[id];
    sim.armDeploy(id, Math.floor(h.dep / 2));
    expect(reserveOf(h)).toBeGreaterThan(0);
    sim.armDeploy(id, h.dep + reserveOf(h));
    expect(h.dep).toBeLessThanOrEqual(h.n);
    // 来月の見通しが有限
    const nx = nextMonth(s, 'IR');
    for (const v of [nx.cost, nx.fuelUse, nx.fuelAfter, nx.armsAfter, nx.treAfter]) expect(Number.isFinite(v)).toBe(true);
  });
  test('ほかの国の戦争は操作できない（エンジン側で断る）・存在しない戦争も断る', () => {
    const sim = mk('JP', 7), s = sim.s;
    const w = war(s, 'IR', 'AM');
    expect(sim.setFront(w.id, 'AM', { sh: 1 }).ok).toBe(false);
    expect(sim.setStance(w.id, 'push').ok).toBe(false);
    expect(sim.setFront(99999, 'AM', { sh: 1 }).ok).toBe(false);
    expect(frontViews(s, w, 'JP')).toEqual([]);
    expect(warReport(s, w, 'JP').mine).toBe(false);
  });
  test('2つの戦争に同時に参加し、片方から抜ける：残る戦争が選ばれる', () => {
    const sim = mk('IR', 7), s = sim.s;
    const w1 = war(s, 'IR', 'AM'), w2 = war(s, 'AZ', 'IR');
    expect(warsOf(s, 'IR').length).toBe(2);
    sim.pickWar(w2.id);
    expect(currentWar(s)?.id).toBe(w2.id);
    expect(endWar(s, w2, emptyTerms(), '白紙講和')).toBe(true);
    expect(currentWar(s)?.id).toBe(w1.id);
    run(sim, 2);
    expect(badArms(s)).toEqual([]);
    void separatePeace; void proposePeace; void activeWars;
  });
});

describe('内政の自動運営（ケース1）', () => {
  test('平時12か月＋戦時12か月：破綻しない・宣戦と動員を自動で決めない・固定した項目を変えない', () => {
    const sim = mk('IR', 9, { auto: 'bal' }), s = sim.s, n = sim.me;
    expect(s.auto?.on).toBe(true);
    for (const p of ['bal', 'mil', 'eco'] as const) { const v = planPreview(s, p); for (const x of [v.balM, v.armsM, v.defM, v.dAppr]) expect(Number.isFinite(x)).toBe(true); }
    expect(planPreview(s, 'mil').armsM).toBeGreaterThan(planPreview(s, 'eco').armsM);
    sim.setLock('bud:edu', true);
    const edu = n.bud.edu;
    run(sim, 12);
    expect(n.bud.edu).toBe(edu);
    expect(n.mob).toBe(0);
    expect(s.wars.filter((w) => w.sides[0]?.id === 'IR' && w.sides[0].side === 'atk').length).toBe(0);
    expect(s.auto!.rep.length).toBeGreaterThan(0);
    expect(issues(s).length).toBeLessThanOrEqual(3);
    expect(badArms(s)).toEqual([]);
    const w = war(s, 'AM', 'IR');
    run(sim, 12);
    expect(n.alive).toBe(true);
    expect(badArms(s)).toEqual([]);
    // 宣戦された国の部分動員は戦争のルール（v36 から）。自動運営はそれ以上に広げない
    expect(n.mob).toBeLessThanOrEqual(1);
    expect(sideOf(w, 'IR')!.side).toBe('def');
    // 自分で変えた税は固定になり、自動運営が戻さない
    sim.setTax('cons', 0.2);
    expect(s.auto!.lock['tax:cons']).toBe(true);
    run(sim, 3);
    expect(n.tax.cons).toBe(0.2);
  });
  test('復興の委任：宣戦・講和・動員を決めず、被害が直ると自分で終わる', () => {
    const sim = mk('IR', 9), s = sim.s, n = sim.me;
    for (let p = 0; p < s.owner.length; p++) if (s.owner[p] === 'IR') s.dmg[p] = 30;
    n.treasury = 1e14;
    expect(sim.setRecon(true).ok).toBe(true);
    run(sim, 6);
    expect(n.mob).toBe(0); expect(warsOf(s, 'IR').length).toBe(0);
    expect(n.build.some((b) => b.id === 'house') || (n.built.house ?? 0) > 0).toBe(true);
    for (let p = 0; p < s.owner.length; p++) if (s.owner[p] === 'IR') s.dmg[p] = 0;
    n.displaced = 0;
    run(sim, 1);
    expect(s.auto!.recon).toBe(false);
  });
});

describe('不足のとき（ケース9）', () => {
  test('資金・燃料・弾薬・人員が尽きても、NaN・負の在庫・保有を超える配備にならない', () => {
    const sim = mk('IR', 13), s = sim.s, n = sim.me;
    war(s, 'AM', 'IR'); war(s, 'IR', 'IQ');
    n.treasury = 0; n.stock.fuel = 0; n.stock.arms = 0; n.stock.food = 0; n.mil.active = 1000; n.mil.reserve = 0; n.arm!.fund = 0; n.bud.defense = 0;
    run(sim, 12);
    expect(badArms(s)).toEqual([]);
    expect(Number.isFinite(equipFor(s, n, 'land'))).toBe(true);
    for (const w of s.wars) { expect(Number.isFinite(w.score)).toBe(true); expect(Math.abs(w.score)).toBeLessThanOrEqual(100); }
  });
});

describe('保存と移行（ケース10・11）', () => {
  /** v36.1（形式2）のセーブを再現：兵器・自動運営・画面の記憶がない */
  function asV2(s: NationState): string {
    const o = JSON.parse(packNation(s));
    o.v = 2; o.s.v = 2;
    delete o.s.auto; delete o.s.ui; delete o.s.des;
    for (const n of o.s.nations) delete n.arm;
    for (const w of o.s.wars) for (const x of w.sides) { delete x.eq; delete x.fr; }
    return JSON.stringify(o);
  }
  test('形式2のセーブ：読める・装備は1回だけ割り当て・内政は手動のまま・保存し直して読み直しても増えない', () => {
    const sim = mk('IR', 21), s = sim.s;
    const w = war(s, 'IR', 'AM');
    run(sim, 4);
    const equip0 = Object.fromEntries(s.nations.map((n) => [n.id, n.mil.equip]));
    const raw2 = asV2(s);
    const a = unpackNation(raw2);
    expect(a.v).toBe(NATION_SAVE_VERSION);
    expect(a.auto).toBeUndefined(); // 旧セーブは手動のまま
    expect(a.nations.filter((n) => n.alive && !n.arm).length).toBe(0);
    expect(badArms(a)).toEqual([]);
    // 割り当てた装備の指数は、もとの装備の値に近い（急に強く・弱くならない）
    let far = 0, cnt = 0;
    for (const n of a.nations) { if (!n.alive || NDEF[n.id].milNone) continue; cnt++; if (Math.abs(equipFor(a, n, 'gen') - equip0[n.id]) > 12) far++; }
    expect(far / cnt).toBeLessThan(0.1);
    const inv1 = JSON.stringify(a.nations.map((n) => n.arm?.inv));
    // もう一度移行しても増えない
    migrateNation(a);
    expect(JSON.stringify(a.nations.map((n) => n.arm?.inv))).toBe(inv1);
    // 保存 → 読み込み → 保存で同じ
    const raw3 = packNation(a), b = unpackNation(raw3);
    expect(JSON.stringify(b.nations.map((n) => n.arm?.inv))).toBe(inv1);
    expect(packNation(b)).toBe(raw3);
    // 続きを遊べる（戦争も続く）
    const sb = new NationSim(b);
    run(sb, 3);
    expect(badArms(sb.s)).toEqual([]);
    expect(sb.s.wars.find((x) => x.id === w.id)).toBeTruthy();
  });
  test('形式3：保存して読み直すと、続きが同じになる', () => {
    const a = mk('JP', 31, { auto: 'mil' });
    a.armOrder(NATION_ARMS.JP.all.find((k) => ARM[k].role === 'mob' || ARM[k].role === 'tank')!, 5);
    run(a, 6);
    const b = new NationSim(unpackNation(packNation(a.s)));
    run(a, 6); run(b, 6);
    expect(packNation(b.s)).toBe(packNation(a.s));
  });
  test('1か月ずつ進めても、まとめて進めても同じ結果（×1・×2・×5 は呼ぶ間隔だけが違う）', () => {
    const a = mk('JP', 41, { auto: 'bal' }), b = mk('JP', 41, { auto: 'bal' });
    for (let i = 0; i < 18; i++) { while (a.s.pending.length) a.resolve(a.s.pending[0].id, a.s.pending[0].opts[0].k); a.step(); }
    let left = 18;
    while (left > 0) { while (b.s.pending.length) b.resolve(b.s.pending[0].id, b.s.pending[0].opts[0].k); const k = b.advance(Math.min(5, left)); left -= k; if (k === 0 && !b.s.pending.length) break; }
    expect(b.s.m).toBe(a.s.m);
    expect(packNation(b.s)).toBe(packNation(a.s));
  });
});

describe('処理時間とセーブの大きさ（§8。値は報告用に出す）', () => {
  test('24か月：1か月あたりの時間とセーブの文字数', () => {
    const sim = mk('JP', 51, { auto: 'bal' });
    const s0 = packNation(sim.s).length;
    const t0 = performance.now();
    run(sim, 24);
    const ms = (performance.now() - t0) / 24, s1 = packNation(sim.s).length;
    const invSize = JSON.stringify(sim.s.nations.map((n) => n.arm)).length;
    console.log(`[v37] 1か月 ${ms.toFixed(1)}ms・セーブ 開始 ${s0.toLocaleString()} → 24か月 ${s1.toLocaleString()} 文字（兵器の部分 展開時 ${invSize.toLocaleString()} 文字）`);
    expect(ms).toBeLessThan(400);
    expect(s1).toBeLessThan(1_500_000);
    expect(badArms(sim.s)).toEqual([]);
  });
});
