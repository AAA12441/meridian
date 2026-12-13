// ベンチャー投資・未上場株式（v29・セーブ v34）
import { describe, expect, test } from 'vitest';
import { Game, newState, SAVE_VERSION } from '../src/engine/game';
import { deserialize, serialize } from '../src/engine/save';
import { SeededRng } from '../src/engine/rng';
import { markPps } from '../src/engine/vc/core';
import { MONTH, STAGES } from '../src/engine/vc/data';
import type { Venture } from '../src/engine/vc/types';

const mk = (seed = 3, cash = 3e9) => { const g = new Game(newState('normal', seed), new SeededRng(1)); g.guardMs = 0; g.s.cash = cash; return g; };
const days = (g: Game, n: number) => { for (let i = 0; i < 8 * n; i++) g.step(); };
const money = (g: Game) => g.s.cash + (g.s.reservedCash ?? 0);
const ledgerSince = (g: Game, id: number) => (g.s.ledger ?? []).filter((e) => e.id >= id).reduce((a, e) => a + e.amount, 0);
const openOf = (g: Game, st?: number) => g.vc.openRounds().filter((v) => st === undefined || v.r!.st === st).sort((a, b) => a.r!.close - b.r!.close)[0];

describe('ベンチャー投資（v29）', () => {
  test('新しいゲームに、各国・各段階のベンチャー企業がそろっている', () => {
    const g = mk();
    const act = g.vc.active();
    expect(act.length).toBeGreaterThan(150);
    const stages = new Set(act.map((v) => v.st));
    for (const st of [0, 1, 2, 3]) expect(stages.has(st as 0)).toBe(true);
    expect(new Set(act.map((v) => v.iso)).size).toBeGreaterThan(10);
    expect(new Set(act.map((v) => v.sec)).size).toBe(15);
    expect(g.vc.openRounds().length).toBeGreaterThan(5);
    expect(g.vc.assets()).toBe(0);
    // 持分の計算：直近のラウンドの投資後評価額＝株数×1株の価格
    for (const v of act.filter((x) => x.rounds.length).slice(0, 30)) expect(Math.abs(v.post - v.shares * v.pps) / v.post).toBeLessThan(0.001);
  });

  test('出資：申込で現金が減り、締め切りで株数が決まる。総資産は変わらず、履歴と現金の動きが一致する', () => {
    const g = mk();
    const v = openOf(g)!;
    const a = g.vc.allocation(v);
    const amt = Math.max(a.min, Math.min(a.left, 1000e4));
    const id0 = g.s.nextId, m0 = money(g), ta0 = g.totalAssets();
    const r = g.vc.invest(v.id, amt);
    expect(r.ok).toBe(true);
    expect(Math.abs(g.totalAssets() - ta0)).toBeLessThan(2);
    days(g, MONTH + 2);
    const p = g.vc.posOf(v.id)!;
    expect(p).toBeTruthy();
    expect(p.sh).toBeGreaterThan(0);
    expect(p.cost).toBeLessThanOrEqual(amt);
    expect(Math.round(money(g) - m0)).toBe(Math.round(ledgerSince(g, id0)));
  });

  test('割当の上限・最低額・現金不足は断る。取り消すと全額戻る', () => {
    const g = mk(3, 1e6);
    const v = openOf(g)!;
    const a = g.vc.allocation(v);
    expect(g.vc.invest(v.id, a.left + 1e6).ok).toBe(false);
    if (a.min > 1e4) expect(g.vc.invest(v.id, a.min - 1e4).ok).toBe(false);
    const g2 = mk(3, 5e9);
    const v2 = openOf(g2)!;
    const c0 = g2.s.cash;
    const amt = Math.max(g2.vc.allocation(v2).min, 100e4);
    expect(g2.vc.invest(v2.id, amt).ok).toBe(true);
    expect(g2.vc.cancel(v2.id).ok).toBe(true);
    expect(g2.s.cash).toBe(c0);
  });

  test('希薄化：次のラウンドで株数が増えると持株比率は下がるが、株数は変わらない', () => {
    const g = mk(5);
    const v = openOf(g)!;
    g.vc.invest(v.id, Math.max(g.vc.allocation(v).min, 300e4));
    days(g, MONTH + 1);
    const p = g.vc.posOf(v.id)!;
    const sh = p.sh, pct0 = g.vc.pct(p), shares0 = v.shares;
    let n = 0;
    while (n++ < 800 && v.status === 'active' && v.shares === shares0) days(g, 5);
    if (v.status === 'active' && v.shares > shares0) {
      expect(p.sh).toBe(sh);
      expect(g.vc.pct(p)).toBeLessThan(pct0);
      expect(Math.abs(g.vc.pct(p) - sh / v.shares)).toBeLessThan(1e-12);
    }
  });

  test('上場：未上場株は保有株に引き継がれ、二重に数えない。ロックアップ中は売れない', () => {
    const g = mk(7);
    const v = g.vc.openRounds().find((x) => x.r!.st >= 2) ?? openOf(g)!;
    g.vc.invest(v.id, Math.max(g.vc.allocation(v).min, Math.min(g.vc.allocation(v).left, 5000e4)));
    days(g, MONTH + 1);
    const p = g.vc.posOf(v.id)!;
    const before = g.totalAssets();
    const vcVal = g.vc.assets();
    expect(vcVal).toBeGreaterThan(0);
    g.vc.forceExit(v.id, 'ipo');
    expect(v.status).toBe('ipo');
    expect(g.vc.posOf(v.id)).toBeUndefined();
    const cid = v.exit!.cid!;
    const c = g.company(cid)!;
    expect(c).toBeTruthy();
    const h = g.s.holdings[cid];
    expect(h.shares).toBeGreaterThan(0);
    expect(h.cost).toBeLessThanOrEqual(p.cost);
    // 資産：未上場株の分は消え、上場株の分だけが残る（同じ会社を二重に数えない）
    expect(g.vc.assets()).toBe(0);
    expect(Math.abs(g.totalAssets() - before - (h.shares * c.price - vcVal))).toBeLessThan(Math.max(10, c.price * 2));
    expect(g.checkQty(c, 'sell', 100)).toMatch(/ロックアップ/);
    days(g, 95);
    expect(g.vc.lockedShares(cid)).toBe(0);
  });

  test('買収・破綻：代金を受け取り（破綻は0円）、取引履歴と一致する', () => {
    const g = mk(9);
    const vs = g.vc.openRounds().slice(0, 2);
    for (const v of vs) g.vc.invest(v.id, Math.max(g.vc.allocation(v).min, 200e4));
    days(g, MONTH + 1);
    const id0 = g.s.nextId, m0 = money(g);
    g.vc.forceExit(vs[0].id, 'acq');
    g.vc.forceExit(vs[1].id, 'dead');
    expect(g.vc.positions().length).toBe(0);
    expect(Math.round(money(g) - m0)).toBe(Math.round(ledgerSince(g, id0)));
    const log = g.vc.st.log.slice(0, 2);
    expect(log.find((x) => x.k === 'dead')!.got).toBe(0);
    expect(log.find((x) => x.k === 'acq')!.got).toBeGreaterThan(0);
  });

  test('セーブ・ロードで保有・調査・ラウンドが同じ', () => {
    const g = mk(11);
    const v = openOf(g)!;
    g.vc.invest(v.id, Math.max(g.vc.allocation(v).min, 100e4));
    g.vc.startResearch(v.id, 1);
    const text = serialize(g.s);
    const st = deserialize(text);
    expect(st.version).toBe(SAVE_VERSION);
    const g2 = new Game(st, new SeededRng(1));
    expect(g2.vc.st.cos.length).toBe(g.vc.st.cos.length);
    expect(g2.vc.co(v.id)!.r!.mine).toBe(v.r!.mine);
    expect(g2.vc.assets()).toBe(g.vc.assets());
  });

  test('旧セーブ（v33・ベンチャーなし）を読み込むと、開始前の会社がそろい、ほかは変わらない', () => {
    const g = mk(13);
    const old: any = JSON.parse(JSON.stringify(g.s));
    delete old.vc; old.version = 33;
    const cash = old.cash;
    const g2 = new Game(old, new SeededRng(1));
    expect(g2.s.vc!.cos.length).toBeGreaterThan(100);
    expect(g2.s.cash).toBe(cash);
    expect(g2.vc.assets()).toBe(0);
  });

  test('ゲームの速さに関係なく、同じ日数なら同じ結果（日次でまとめて処理）', () => {
    const a = mk(17), b = mk(17);
    days(a, 60);
    for (let d = 0; d < 60; d++) { for (let i = 0; i < 8; i++) b.step(); }
    expect(a.vc.st.cos.map((v) => `${v.id}:${v.L.toFixed(6)}:${v.status}`).join()).toBe(b.vc.st.cos.map((v) => `${v.id}:${v.L.toFixed(6)}:${v.status}`).join());
  });

  test('調査：費用を払い、日数のあとに推定値が分かる（誤差あり）', () => {
    const g = mk(19);
    const v = g.vc.active().find((x) => x.st >= 1)!;
    const r = g.vc.startResearch(v.id, 2);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    days(g, r.days + 1);
    const res = g.vc.research(v.id)!;
    expect(res.lv).toBe(2);
    for (const k of STAGES.length ? ['tech', 'ceo', 'mkt', 'moat'] as const : []) expect(res.est[k]).toBeGreaterThan(0);
  });

  test('1年進めると会社が生まれ、いくつかは出口を迎える', () => {
    const g = mk(23);
    const born0 = g.vc.st.stats.born;
    days(g, 240);
    expect(g.vc.st.stats.born).toBeGreaterThan(born0 + 50);
    expect(g.vc.st.stats.acq + g.vc.st.stats.dead + g.vc.st.stats.ipo).toBeGreaterThan(10);
    for (const v of g.vc.active()) { expect(Number.isFinite(v.L)).toBe(true); expect(v.shares).toBeGreaterThan(0); expect(markPps(v as Venture)).toBeGreaterThanOrEqual(0); }
  });
});
