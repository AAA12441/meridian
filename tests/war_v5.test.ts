// 遠隔参戦・実効戦力・占領と講和・領土台帳（v42・セーブ v45）。架空のシナリオを固定シード・隔離した状態で検証する
import { describe, expect, it } from 'vitest';
import { Game, newState } from '../src/engine/game';
import { deserialize, serialize } from '../src/engine/save';
import { SeededRng } from '../src/engine/rng';
import { WORLD } from '../src/engine/wx/world/registry';
import type { CountryView } from '../src/engine/wx/world/lite';
import { relOf, bumpRel } from '../src/engine/wx/geopolitics/diplomacy';
import { MI } from '../src/engine/wx/geopolitics/military/data';
import { milBook, milDay, type MilCtx } from '../src/engine/wx/geopolitics/military/mil';
import { MILEX_MEDIAN, MILEX_REF } from '../src/engine/wx/geopolitics/military/data';
import { allRegions, distKm, geoKind, geoW, isLand, landNeighbors, regionById, regionsOf } from '../src/engine/wx/geopolitics/war/geo';
import { allocOf } from '../src/engine/wx/geopolitics/war/force';
import { applyTerrViews, owned, regSt, terrDelta, transfer, regMut } from '../src/engine/wx/geopolitics/war/terr';
import { _warInternals, adoptWar, evaluate, forceOf, warEnd, warOpen, warStep, warYear, MIN_STAY } from '../src/engine/wx/geopolitics/war/sim';
import type { WarInfo } from '../src/engine/wx/geopolitics/war/types';
import { env, intl, ledgerDay, openArm, type Env } from './war_harness';

const setRel = (x: Env, a: string, b: string, v: number) => { const cur = relOf(x.g, a, b, () => 2).v; bumpRel(x.g, a, b, v - cur, 0, 0); };
const rawOf = (x: Env) => (iso: string) => { const v = x.V.get(iso); return v ? { pop: v.pop ?? 1, gdp: v.gdpUsd, tax: 20 } : undefined; };
const lh = (x: Env) => ({ V: x.V, mil: x.g.mil, recPg: () => null, gdpConst: (i: string) => x.V.get(i)!.gdpUsd });
/** 戦争を day0 から days 日進める（5日ごとの処理・台帳） */
function run(x: Env, e: ReturnType<typeof intl>, from: number, days: number, each?: (d: number) => void) {
  const ar = x.g.arm?.[e.id] ?? openArm(x.g, e, from, new SeededRng(5));
  for (let d = from + 1; d <= from + days; d++) {
    x.setDay(d);
    ledgerDay(x.g, d, lh(x), new SeededRng(d));
    if ((d - from) % 5 === 0) warStep(x.h, e, ar, 5);
    each?.(d);
  }
  return ar;
}

describe('地理と仮想地域', () => {
  it('陸上の隣接・距離・重み：遠隔国も0にしない', () => {
    expect(isLand('PL', 'CZ')).toBe(true);
    expect(isLand('US', 'PL')).toBe(false);
    expect(landNeighbors('FR')).toContain('DE');
    expect(geoKind('GB', 'FR')).toBe('near');
    expect(geoKind('US', 'PL')).toBe('far');
    expect(geoW('US', 'PL')).toBeGreaterThan(0);
    expect(distKm('JP', 'US')).toBeGreaterThan(8000);
  });
  it('全ての国に安定した id の地域。人口・生産・面積の割合は合計1、首都と単一区画は割譲不可', () => {
    const all = allRegions();
    expect(new Set(all.map((r) => r.id)).size).toBe(all.length);
    for (const d of WORLD) {
      const rs = regionsOf(d.iso);
      expect(rs.length).toBeGreaterThan(0);
      for (const k of ['pop', 'prod', 'area'] as const) expect(Math.abs(rs.reduce((a, r) => a + r[k], 0) - 1)).toBeLessThan(1e-3);
      expect(rs[0].lock).toBe(true);
      expect(rs.filter((r) => !r.lock).length).toBe(rs.length - 1);
    }
    expect(regionsOf('MC').length).toBe(1);
    expect(regionsOf('JP')).toEqual(regionsOf('JP')); // 同じ入力なら同じ
  });
});

describe('開戦と途中参戦', () => {
  it('近隣2国の戦争に遠方の同盟国が途中参戦：到着前は戦力ゼロ、到着後は配分分だけ。別の遠隔国は制裁だけで直接の死者ゼロ', () => {
    const x = env(3);
    setRel(x, 'US', 'CZ', 95); setRel(x, 'US', 'PL', -90);
    setRel(x, 'JP', 'CZ', 35); setRel(x, 'JP', 'PL', -25);
    const e = intl(x.g, 1, 'PL', 'CZ', 5);
    openArm(x.g, e, 0, new SeededRng(1));
    const w = warOpen(x.h, e);
    expect(w.mot).toBe('territory');
    expect(w.aa).toBe('claim');
    expect(w.tg.length).toBeGreaterThan(0);
    expect(w.tg.every((id) => id.startsWith('CZ-'))).toBe(true);
    // 参戦するまで30日ごとに再評価
    let day = 0, joined = -1;
    for (const iso of Object.keys(x.g.c)) if (!['US', 'JP', 'PL', 'CZ'].includes(iso)) x.g.c[iso].fs = 5; // ほかの国は参戦しにくくする
    for (let k = 0; k < 80 && joined < 0; k++) {
      day += 30; x.setDay(day);
      evaluate(x.h, e, w);
      if (e.b.includes('US')) joined = day;
    }
    expect(joined).toBeGreaterThan(0);
    const p = w.p.US;
    expect(p.arr).toBeGreaterThan(20); // 遠方は到着に時間がかかる
    const fj = forceOf(x.h, e)!.share;
    const al = p.al; p.al = 0;
    const f0 = forceOf(x.h, e)!.share;
    p.al = al;
    expect(fj).toBeCloseTo(f0, 6); // 到着前は戦力ゼロ（配分が0のときと同じ）
    x.setDay(joined + p.arr);
    const f1 = forceOf(x.h, e)!;
    expect(f1.share).toBeLessThan(f0); // 到着後は b 側（防衛側）の比率が上がる
    expect(f1.rows.find((r) => r[0] === 'US')![3]).toBe(1);
    expect(f1.rows.find((r) => r[0] === 'US')![4]).toBeLessThanOrEqual(0.3);
    // 制裁だけの国：当事国に入らない・直接の死者を作らない
    if (w.p.JP) { expect(w.p.JP.r.some((r) => r === 'lim' || r === 'full')).toBe(false); }
    expect(e.a.includes('JP') || e.b.includes('JP')).toBe(false);
    const ar = run(x, e, joined + p.arr, 120);
    expect(ar.cas.JP).toBeUndefined();
    expect(ar.cas.US).toBeDefined();
    expect(ar.cas.US.v[0] + ar.cas.US.v[1]).toBeGreaterThanOrEqual(0);
    // 援軍が来ても元の開戦日・被害はリセットしない
    expect(ar.a0).toBe(0);
    expect(e.d0).toBe(0);
  }, 60000);

  it('遠隔国どうしの直接開戦（動機を記録）', () => {
    const x = env(4);
    const e = intl(x.g, 2, 'AU', 'BR', 4, '資源の権益をめぐる対立');
    const w = warOpen(x.h, e);
    expect(geoKind('AU', 'BR')).toBe('far');
    expect(w.mot).toBe('interest');
    expect(w.aa).toBe('concession');
    expect(w.tg).toEqual([]); // 全ての戦争を領土争いにしない
    expect(w.p.AU.arr).toBeGreaterThan(40);
    expect(x.g.war!.cnt.farOpen).toBe(1);
  });

  it('経済制裁から武力紛争へ悪化しても、制裁国は自動で参戦しない', () => {
    const x = env(5);
    const e = intl(x.g, 3, 'PL', 'CZ', 3);
    e.a.push('DE', 'FR'); // Lv2 の制裁の同調国
    const w = warOpen(x.h, e);
    expect(e.a.filter((i) => i === 'DE' || i === 'FR')).toEqual(w.p.DE.r.includes('lim') ? ['DE'] : []);
    expect(w.p.FR.r).toContain('sanc');
  });

  it('財政難の上位国が撤退：当事国から外れ、それまでの被害の記録は残る。別陣営への二重参加はしない', () => {
    const x = env(6);
    const e = intl(x.g, 4, 'PL', 'CZ', 5);
    const ar = openArm(x.g, e, 0, new SeededRng(2));
    const w = warOpen(x.h, e);
    setRel(x, 'US', 'CZ', 95); setRel(x, 'US', 'PL', -90);
    const sc = { side: 'b' as const, s: 3, why: ['試験'], relS: 90, relO: -90 };
    _warInternals.joinRole(x.h, e, w, 'US', sc, 'full');
    expect(e.b).toContain('US');
    run(x, e, 0, 120);
    expect(ar.cas.US).toBeDefined();
    x.g.c.US.fs = 5;
    let day = 120;
    for (let k = 0; k < 40 && e.b.includes('US'); k++) { day += 30; x.setDay(day); evaluate(x.h, e, w); }
    expect(e.b).not.toContain('US');
    expect(w.p.US.h.some((y) => y[2].includes('財政難'))).toBe(true);
    expect(ar.cas.US).toBeDefined();
    expect(day - w.p.US.d0).toBeGreaterThanOrEqual(MIN_STAY); // 短期の出入りをしない
    expect(e.a).not.toContain('US');
  }, 60000);

  it('欠測のある同盟国：その項目は対象外として扱い、ほかの国の既知データは捨てない', () => {
    const x = env(7);
    const e = intl(x.g, 5, 'RO', 'HU', 5);
    const w = warOpen(x.h, e);
    const miss = WORLD.map((d) => d.iso).find((iso) => { const c = x.g.mil!.c[iso]; return c && c.v[MI.mbt] === null && (c.v[MI.act] ?? 0) > 10000; })!;
    _warInternals.joinRole(x.h, e, w, miss, { side: 'b', s: 2.2, why: ['試験'], relS: 80, relO: -50 }, 'lim');
    x.setDay(400);
    const f = forceOf(x.h, e)!;
    expect(f.keys).toContain('mbt');
    expect(f.abs).toBe(0);
    expect(f.conf).toBeLessThan(1);
  });

  it('二正面：全戦争への配分の合計は国内留保を除いて1以下', () => {
    const x = env(8);
    const e1 = intl(x.g, 6, 'PL', 'CZ', 5), e2 = intl(x.g, 7, 'PL', 'DE', 5);
    const w1 = warOpen(x.h, e1), w2 = warOpen(x.h, e2);
    for (const w of [w1, w2]) { w.p.PL.al = 0.7; }
    const tot = allocOf(x.g.war!, 'PL', 6) + allocOf(x.g.war!, 'PL', 7);
    expect(tot).toBeLessThanOrEqual(0.8 + 1e-9);
  });

  it('年越しの損耗決算：未決算の損耗はすぐに利用可能数から除き、年末に一度だけ確定', () => {
    const x = env(9);
    const e = intl(x.g, 8, 'PL', 'CZ', 5);
    warOpen(x.h, e);
    x.setDay(100);
    const a0 = forceOf(x.h, e)!.b;
    milBook(x.g.mil, 'CZ', 'act', 15000);
    expect(forceOf(x.h, e)!.b).toBeLessThan(a0);
    const ctx: MilCtx = { views: x.V, ten: 0.35, war: new Map(), ft: () => 0, law: () => 0, sec: () => 0, fsp: () => 50 };
    milDay(x.g.mil!, 240, ctx);
    const c = x.g.mil!.c.CZ;
    expect(c.yb[MI.act]![5]).toBe(15000);
    expect(c.yl[MI.act]).toBe(0);
    milDay(x.g.mil!, 240, ctx); // 同じ年をもう一度処理しない
    expect(c.yb[MI.act]![5]).toBe(15000);
  });

  it('軍事援助：援助元の在庫から受領側へ一度だけ移す（合計は変わらない）', () => {
    const x = env(10);
    const e = intl(x.g, 9, 'PL', 'CZ', 5);
    const w = warOpen(x.h, e);
    const sum = () => (x.g.mil!.c.US.v[MI.ftr] ?? 0) + (x.g.mil!.c.CZ.v[MI.ftr] ?? 0);
    const s0 = sum(), us0 = x.g.mil!.c.US.v[MI.ftr]!;
    _warInternals.joinRole(x.h, e, w, 'US', { side: 'b', s: 1.5, why: ['試験'], relS: 80, relO: -50 }, 'arms');
    expect(x.g.mil!.c.US.v[MI.ftr]).toBeLessThan(us0);
    expect(sum()).toBe(s0);
    const ax = JSON.stringify(w.p.US.ax);
    _warInternals.armsAid(x.h, e, w, 'US', 'CZ', w.p.US);
    expect(JSON.stringify(w.p.US.ax)).toBe(ax);
    expect(x.g.mil!.c.US.v[MI.ftr]).toBe(us0 - w.p.US.ax.find((a) => a[0] === MI.ftr)![1]);
    expect(e.b).not.toContain('US'); // 援助だけでは当事国にならない（戦死者・敗戦処理なし）
  });
});

/** 対象地域を占領した状態を作る */
function occupy(x: Env, e: ReturnType<typeof intl>, w: WarInfo, id: string, by: string, day: number) {
  const m = regMut(x.g.war!, id);
  m.h.push([day, '占領', m.c, by, `E${e.id}`]); m.c = by; m.cd = day; m.ew = e.id; m.ds = 1;
  void w;
}

describe('占領・奪還・講和・領土台帳', () => {
  it('優勢が続くと対象地域を占領、反転で奪還。停戦中は支配線を凍結', () => {
    const x = env(11);
    const e = intl(x.g, 10, 'PL', 'CZ', 5);
    const w = warOpen(x.h, e);
    x.g.c.CZ.ft = 90; x.g.c.CZ.fs = 0; // 防衛側の継続可能率を下げる
    const ar = run(x, e, 0, 400);
    const tg = w.tg[0];
    expect(regSt(x.g.war!, tg).c).toBe('PL');
    expect(regSt(x.g.war!, tg).o).toBe('CZ'); // 占領は帰属を変えない
    // 停戦：優勢が続いても支配は動かない
    ar.cs = 1; e.ph = 'ceasefire';
    const snap = JSON.stringify(x.g.war!.r);
    run(x, e, 400, 200);
    expect(JSON.stringify(x.g.war!.r)).toBe(snap);
    // 反転：防衛側に援軍が到着し、攻撃側が疲弊
    ar.cs = 0; e.ph = 'active';
    x.g.c.CZ.ft = 0; x.g.c.CZ.fs = 80; x.g.c.PL.ft = 95; x.g.c.PL.fs = 0;
    _warInternals.joinRole(x.h, e, w, 'DE', { side: 'b', s: 3, why: ['試験'], relS: 90, relO: -90 }, 'full');
    w.adv = 0;
    run(x, e, 600, 500);
    expect(regSt(x.g.war!, tg).c).toBe('CZ');
    expect(regSt(x.g.war!, tg).h.some((h) => h[1] === '奪還')).toBe(true);
  }, 60000);

  it('検算：人口1,000万と500万の国で30万人の地域を割譲 → 970万と530万。被害20の地域は残る80だけを移す', () => {
    const x = env(12);
    const id = regionsOf('CZ').find((r) => !r.lock)!.id;
    const d = regionById(id)!;
    const popA = 0.3 / d.pop; // この地域が30万人になる人口（百万人）
    const mk = (iso: string, pop: number, gdp: number) => ({ iso, pop, gdpUsd: gdp, gdpPc: gdp * 1e3 / pop } as CountryView);
    const vs = [mk('CZ', popA, 100 / d.prod), mk('PL', 5, 50)];
    const ws = x.g.war!;
    // 占領だけでは帰属別の人口は変わらない
    regMut(ws, id).c = 'PL';
    let out = vs.map((v) => ({ ...v }));
    applyTerrViews(out, ws);
    expect(out[0].pop).toBeCloseTo(popA, 6);
    expect(out[1].pop).toBeCloseTo(5, 6);
    // 割譲（被害20）
    regMut(ws, id).c = 'CZ';
    regMut(ws, id).dm = 0.2;
    expect(transfer(ws, id, 'CZ', 'PL', 10, 'T999')).toBe(true);
    out = vs.map((v) => ({ ...v }));
    applyTerrViews(out, ws);
    expect(out[0].pop).toBeCloseTo(popA - 0.3, 6);
    expect(out[1].pop).toBeCloseTo(5.3, 6);
    expect(out[1].gdpUsd - 50).toBeCloseTo(80, 6); // 生産能力100のうち被害20を差し引いた80
    expect(out[0].gdpUsd).toBeCloseTo(100 / d.prod - 80, 6); // 被害20を再控除しない
    expect(out[0].pop + out[1].pop).toBeCloseTo(popA + 5, 6); // 移管だけで世界の人口は増減しない
    // 同じ地域を二重に譲渡しない
    expect(transfer(ws, id, 'CZ', 'DE', 11, 'T1000')).toBe(false);
  });

  function cedeCase(seed: number, out: 'winA' | 'compromise', swap = false) {
    const x = env(seed);
    const e = intl(x.g, 20, 'PL', 'CZ', 5);
    const ar = openArm(x.g, e, 0, new SeededRng(seed));
    const w = warOpen(x.h, e);
    occupy(x, e, w, w.tg[0], 'PL', 10);
    if (swap) { const b = regionsOf('PL').find((r) => !r.lock)!.id; occupy(x, e, w, b, 'CZ', 10); }
    x.g.c.CZ.ft = 80;
    x.setDay(700);
    const t = warEnd(x.h, e, out, ar, rawOf(x));
    return { x, e, w, t, ar };
  }
  it('講和条約の割譲：対象・譲渡元・譲渡先を記録。条約 id で再実行しない。戦前→戦後の人口の合計は変わらない', () => {
    let hit: ReturnType<typeof cedeCase> | null = null;
    for (let s = 1; s <= 60 && !hit; s++) { const c = cedeCase(100 + s, 'winA'); if (c.t?.ced.length) hit = c; }
    expect(hit).toBeTruthy();
    const { x, e, t, ar } = hit!;
    const [id, from, to] = t!.ced[0];
    expect([from, to]).toEqual(['CZ', 'PL']);
    expect(regSt(x.g.war!, id).o).toBe('PL');
    expect(owned(x.g.war!, 'PL')).toContain(id);
    const pre = t!.pre, post = t!.post;
    expect(pre.CZ[0] + pre.PL[0]).toBeCloseTo(post.CZ[0] + post.PL[0], 3);
    expect(post.CZ[0]).toBeLessThan(pre.CZ[0]);
    expect(t!.ced.length).toBe(1); // 通常1地域まで
    const again = warEnd(x.h, e, 'winA', ar, rawOf(x));
    expect(again!.id).toBe(t!.id);
    expect(x.g.war!.tr.filter((q) => q.id === t!.id).length).toBe(1);
  });
  it('勝者でも領土の獲得なし・停戦凍結は帰属を変えない（未確定として記録）', () => {
    let none = 0, frz = 0;
    for (let s = 1; s <= 40; s++) {
      const c = cedeCase(200 + s, 'winA');
      if (!c.t!.ced.length) none++;
    }
    expect(none).toBeGreaterThan(0);
    const x = env(300);
    const e = intl(x.g, 21, 'PL', 'CZ', 5);
    const ar = openArm(x.g, e, 0, new SeededRng(3));
    const w = warOpen(x.h, e);
    occupy(x, e, w, w.tg[0], 'PL', 10);
    e.ph = 'frozen';
    const t = warEnd(x.h, e, 'frozen', ar, rawOf(x))!;
    expect(t.terms).toContain('freeze');
    expect(regSt(x.g.war!, w.tg[0]).o).toBe('CZ');
    expect(regSt(x.g.war!, w.tg[0]).ds).toBe(2);
    frz++;
    expect(frz).toBe(1);
  });
  it('領土交換は一括で確定（片方だけの移転を残さない）', () => {
    let hit: ReturnType<typeof cedeCase> | null = null;
    for (let s = 1; s <= 80 && !hit; s++) { const c = cedeCase(400 + s, 'compromise', true); if (c.t?.terms.includes('swap')) hit = c; }
    expect(hit).toBeTruthy();
    const t = hit!.t!;
    expect(t.ced.length).toBe(2);
    expect(t.ced.map((c) => c[1]).sort()).toEqual(['CZ', 'PL']);
    const d = terrDelta(hit!.x.g.war!, rawOf(hit!.x))!;
    expect([...d.pop.values()].reduce((a, b) => a + b, 0)).toBeCloseTo(0, 9);
  });
  it('第三国による同一地域への競合：先に割譲された地域を別の戦争で二重に譲渡しない', () => {
    let hit: ReturnType<typeof cedeCase> | null = null;
    for (let s = 1; s <= 60 && !hit; s++) { const c = cedeCase(500 + s, 'winA'); if (c.t?.ced.length) hit = c; }
    const { x, t } = hit!;
    const id = t!.ced[0][0];
    const e2 = intl(x.g, 30, 'DE', 'CZ', 5);
    const ar2 = openArm(x.g, e2, 700, new SeededRng(9));
    const w2 = warOpen(x.h, e2);
    w2.tg = [id];
    x.setDay(900);
    const t2 = warEnd(x.h, e2, 'winA', ar2, rawOf(x))!;
    expect(t2.ced.some((c) => c[0] === id)).toBe(false);
    expect(regSt(x.g.war!, id).o).toBe('PL');
  });
  it('賠償は支払側と受取側で同じ額。支払不能も記録', () => {
    let hit: ReturnType<typeof cedeCase> | null = null;
    for (let s = 1; s <= 80 && !hit; s++) { const c = cedeCase(600 + s, 'winA'); if (c.t?.rep) hit = c; }
    expect(hit).toBeTruthy();
    const { x } = hit!;
    const rp = x.g.war!.rep[0];
    expect(rp.pay).toBe('CZ'); expect(rp.rcv).toBe('PL');
    x.setDay(720); warYear(x.h); // 基準年
    for (let y = 4; y <= 6; y++) { x.setDay(240 * y); warYear(x.h); }
    expect(rp.paid).toBeGreaterThan(0);
    expect(rp.paid).toBeLessThanOrEqual(rp.amt + 1e-9);
    x.g.c.CZ.fs = 2;
    x.setDay(240 * 7); warYear(x.h);
    expect(rp.def === 1 || rp.paid >= rp.amt - 1e-6).toBe(true);
  });
  it('保存して戻しても同じ（台帳を JSON にして続きを進める）', () => {
    const a = env(13), b = env(13);
    const ea = intl(a.g, 40, 'PL', 'CZ', 5), eb = intl(b.g, 40, 'PL', 'CZ', 5);
    warOpen(a.h, ea); warOpen(b.h, eb);
    run(a, ea, 0, 300); run(b, eb, 0, 150);
    // b を保存して戻す
    const ws = JSON.parse(JSON.stringify(b.g.war));
    b.g.war = ws; b.h.ws = ws;
    const mil = JSON.parse(JSON.stringify(b.g.mil)); b.g.mil = mil; b.h.mil = mil;
    b.g.arm = JSON.parse(JSON.stringify(b.g.arm));
    b.h.r = new SeededRng(b.h.r.s);
    run(b, eb, 150, 150);
    expect(JSON.stringify(b.g.war!.r)).toBe(JSON.stringify(a.g.war!.r));
    expect(JSON.stringify(b.g.war!.w[40].sh)).toBe(JSON.stringify(a.g.war!.w[40].sh));
  }, 60000);
});

describe('旧セーブ・本体との接続', () => {
  it('旧セーブの進行中の戦争は再抽選せず、目的は推定・対象なし（遡って割譲しない）', () => {
    const x = env(14);
    const e = intl(x.g, 50, 'PL', 'CZ', 5);
    e.a.push('DE');
    const w = adoptWar(x.g.war!, e, 300);
    expect(w.late).toBe(1);
    expect(w.tg).toEqual([]);
    expect(w.p.DE.r).toContain('lim');
    expect(e.a).toEqual(['PL', 'DE']);
    const ar = openArm(x.g, e, 300, new SeededRng(1), 1);
    occupy(x, e, w, regionsOf('CZ').find((r) => !r.lock)!.id, 'PL', 310);
    x.setDay(900);
    const t = warEnd(x.h, e, 'winA', ar, rawOf(x))!;
    expect(t.ced).toEqual([]);
  });
  it('軍事費の照合：SIPRI 2025 の40件、推計の中央値は全体から', () => {
    expect(Object.keys(MILEX_REF).length).toBe(40);
    expect(MILEX_REF.UA.est).toBe(true);
    expect(MILEX_REF.US.est).toBe(false);
    const p = Object.values(MILEX_REF).map((x) => x.pct).sort((a, b) => a - b);
    expect(MILEX_MEDIAN).toBe((p[19] + p[20]) / 2);
  });
  it('本体：v44 のセーブを読み込むと戦争の台帳を補い、保存→再開で同じ結果', () => {
    const s = newState('normal', 61);
    const g = new Game(s, new SeededRng(61));
    g.guardMs = 0;
    g.s.wx!.geo!.set = { freq: 4 };
    for (let d = 0; d < 60 * 8; d++) g.step();
    delete g.s.wx!.geo!.war;
    const old = JSON.parse(serialize(g.s));
    old.version = 44;
    const s2 = deserialize(JSON.stringify(old));
    const g2 = new Game(s2, new SeededRng(62));
    g2.guardMs = 0;
    const armed = g2.s.wx!.geo!.ev.filter((e) => e.t === 'i' && e.lv >= 3 && e.d1 === null).map((e) => e.id);
    for (let d = 0; d < 8; d++) g2.step();
    const ws = g2.s.wx!.geo!.war!;
    expect(ws).toBeTruthy();
    for (const id of armed) if (ws.w[id]) expect(ws.w[id].late).toBe(1);
    // 保存→再開と、そのまま進めた結果が同じ
    const mid = serialize(g2.s);
    const gA = new Game(deserialize(mid), new SeededRng(70)); gA.guardMs = 0;
    const gB = new Game(deserialize(mid), new SeededRng(70)); gB.guardMs = 0;
    for (let d = 0; d < 40 * 8; d++) gA.step();
    for (let d = 0; d < 20 * 8; d++) gB.step();
    const gC = new Game(deserialize(serialize(gB.s)), new SeededRng(70)); gC.guardMs = 0;
    for (let d = 0; d < 20 * 8; d++) gC.step();
    // 世界経済の値は保存の際に丸められる（既存の仕様）ため、そこから計算した金額は有効数字3桁で比べる。帰属・参加・条約の構造は完全一致
    // 数値は相対誤差0.5%以内、それ以外（帰属・参加・条約・文）は完全一致
    const diffs: string[] = [];
    const cmp = (a: unknown, b: unknown, path: string) => {
      if (typeof a === 'number' && typeof b === 'number') { if (Math.abs(a - b) > 0.005 * Math.max(1, Math.abs(a), Math.abs(b))) diffs.push(`${path}: ${a} != ${b}`); return; }
      if (a && b && typeof a === 'object' && typeof b === 'object') {
        const ka = Object.keys(a as object).sort(), kb = Object.keys(b as object).sort();
        if (ka.join() !== kb.join()) { diffs.push(`${path}: keys ${ka} != ${kb}`); return; }
        for (const k of ka) cmp((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${path}.${k}`);
        return;
      }
      if (a !== b) diffs.push(`${path}: ${String(a)} != ${String(b)}`);
    };
    cmp(gC.s.wx!.geo!.war, gA.s.wx!.geo!.war, 'war');
    expect(diffs).toEqual([]);
    // 国別の集計の人口の合計は、領土の移管だけでは変わらない
    const vs = gA.wx.views();
    const raw = vs.reduce((a, v) => a + (v.raw?.[0] ?? v.pop), 0), now = vs.reduce((a, v) => a + v.pop, 0);
    expect(Math.abs(raw - now)).toBeLessThan(1e-6);
  }, 600000);
});
