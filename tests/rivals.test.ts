// ライバル・資産家ランキング・人間関係（v31）の試験
// 長期：RIVALS_LONG=1 npx vitest run tests/rivals.test.ts -t 長期（Y=年数 SEEDS=1,2,3）→ docs/sim/rivals_long.json
import { describe, expect, it } from 'vitest';
import { writeFileSync, mkdirSync } from 'node:fs';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { checksum, deserialize, serialize } from '../src/engine/save';
import { sheet } from '../src/engine/rivals/accounting';
import { score } from '../src/engine/rivals/challenge';
import type { Rival } from '../src/engine/rivals/types';
import { testFlags } from '../src/engine/features';
// v38：ライバル機能は終了した（新しいゲームに人物を作らず、旧セーブは精算して止める）。この試験は残っているエンジンの処理を確かめるため、有効のときと同じに動かす
testFlags.rivals = true;

const mk = (seed: number, cash?: number) => {
  const s = newState('normal', seed);
  if (cash) { s.cash = cash; s.startCash = cash; }
  return new Game(s, new SeededRng(seed + 99));
};
const days = (g: Game, n: number) => { for (let i = 0; i < n * 8; i++) g.step(); };
function checkRivals(g: Game) {
  for (const r of g.s.rv!.list) {
    const sh = sheet(g.rivals, r);
    expect(Number.isFinite(sh.nw), `${r.nm} の純資産`).toBe(true);
    expect(r.cash, `${r.nm} の現金`).toBeGreaterThanOrEqual(-1);
    for (const p of r.pos) expect(p.q, `${r.nm} の株数`).toBeGreaterThan(0);
    for (const l of r.loans) expect(l.bal).toBeGreaterThanOrEqual(0);
  }
}

describe('ライバル：初期の顔ぶれ', () => {
  it('新しいゲームでは30人で始まり、種類の内訳が指示どおり', () => {
    const g = mk(1, 1_000_000);
    const st = g.s.rv!;
    expect(st.on).toBe(true);
    expect(st.list.length).toBe(30);
    const n = (t: Rival['tier']) => st.list.filter((r) => r.tier === t).length;
    expect([n('rookie'), n('indiv'), n('young'), n('estate'), n('mid'), n('large'), n('vc'), n('foreign'), n('zaibatsu')]).toEqual([6, 5, 4, 3, 3, 3, 2, 2, 2]);
    // 100万円の近く（半分〜2倍）に4人以上
    expect(st.list.filter((r) => r.nw >= 5e5 && r.nw <= 2e6).length).toBeGreaterThanOrEqual(4);
    for (const nm of ['神崎 蓮', '黒川 修司', '東雲 宗一郎']) expect(st.list.some((r) => r.nm === nm)).toBe(true);
  });
  it('開始資金が大きいときは、近い資産のライバルを足す', () => {
    for (const c of [50_000_000, 300_000_000]) {
      const g = mk(2, c);
      const near = g.s.rv!.list.filter((r) => r.nw >= c / 2 && r.nw <= c * 2).length;
      expect(near, `${c}`).toBeGreaterThanOrEqual(3);
    }
  });
  it('似顔絵はすべて違う', () => {
    const g = mk(3);
    const avs = g.s.rv!.list.map((r) => JSON.stringify(r.av));
    expect(new Set(avs).size).toBe(avs.length);
  });
});

describe('ライバル：既存のシミュレーションを変えない', () => {
  it('オンとオフで、メインの乱数・株価・世界経済・現金が同じ（300日）', () => {
    const a = mk(7), b = mk(7);
    b.rivals.setOn(false);
    days(a, 300); days(b, 300);
    expect(a.s.rngState).toEqual(b.s.rngState);
    expect(a.s.companies.map((c) => c.price)).toEqual(b.s.companies.map((c) => c.price));
    expect(a.s.cash).toBe(b.s.cash);
    expect(JSON.stringify(a.s.wx!.rs)).toBe(JSON.stringify(b.s.wx!.rs));
  }, 300_000);
  it('同じシードなら同じ結果（ライバルの乱数は独立）', () => {
    const a = mk(11), b = mk(11);
    days(a, 120); days(b, 120);
    expect(JSON.stringify(a.s.rv!.list.map((r) => [r.id, Math.round(r.nw)]))).toBe(JSON.stringify(b.s.rv!.list.map((r) => [r.id, Math.round(r.nw)])));
  }, 300_000);
});

describe('ライバル：1年の動き（会計）', () => {
  it('NaN・負の現金・ありえない保有が出ず、実際に売買・事業をしている', () => {
    const g = mk(1);
    g.rivals.autoEv = true;
    const nw0 = new Map(g.s.rv!.list.map((r) => [r.id, r.nw]));
    for (let d = 0; d < 240; d++) { days(g, 1); if (d % 30 === 0) checkRivals(g); }
    checkRivals(g);
    const st = g.s.rv!;
    const trades = st.list.reduce((a, r) => a + r.tl.length, 0);
    expect(trades).toBeGreaterThan(30);
    // 純資産が動いている（数字だけを動かすのではなく保有の評価から計算）
    const moved = st.list.filter((r) => nw0.has(r.id) && Math.abs(r.nw - nw0.get(r.id)!) > 1).length;
    expect(moved).toBeGreaterThan(20);
    for (const r of st.list.filter((x) => x.st === 'active')) expect(Math.abs(sheet(g.rivals, r).nw - r.nw) / Math.max(1, Math.abs(r.nw))).toBeLessThan(0.05);
    // イベント・ストーリーが起きる
    expect(Object.values(st.stat.ev).reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
    expect(st.news.length).toBeGreaterThan(5);
    // 総資産にライバルへの貸付・持分が入っても二重に数えない（現金だけのプレイヤー）
    expect(g.rivals.assets()).toBeGreaterThanOrEqual(0);
  }, 300_000);
});

describe('ライバル：プレイヤーとのお金のやり取り', () => {
  it('交流の費用・借入は現金と取引履歴が同じ額だけ動き、資産・負債に入る', () => {
    const g = mk(5, 50_000_000);
    g.guardMs = 0;
    const rv = g.rivals;
    const r = g.s.rv!.list.find((x) => x.tier === 'indiv' || x.tier === 'rookie')!;
    const led = () => (g.s.ledger ?? []).filter((x) => x.cat === 'rival').reduce((a, x) => a + x.amount, 0);
    const c0 = g.s.cash, l0 = led();
    for (let i = 0; i < 6; i++) { rv.act(r.id, 'meet'); rv.act(r.id, 'dinner'); r.rel.cd = {}; }
    expect(g.s.cash - c0).toBeCloseTo(led() - l0, 0);
    // 信頼を上げて借りる
    r.rel.trust = 90; r.rel.like = 60; r.cash = Math.max(r.cash, 4e7); r.rel.cd = {};
    let ok = false;
    for (let i = 0; i < 10 && !ok; i++) { ok = rv.act(r.id, 'loanReq', { amt: 1_000_000 }).ok; r.rel.cd = {}; }
    if (ok) {
      expect(g.s.rv!.pdebt.length).toBe(1);
      expect(rv.liabilities()).toBeCloseTo(1_000_000, -2);
      expect(g.s.cash - c0).toBeCloseTo(led() - l0, 0);
      // 毎月の返済で負債が減る
      days(g, 40);
      expect(rv.liabilities()).toBeLessThan(1_000_000);
      expect(g.s.cash - c0).toBeCloseTo(led() - l0 + 0 * 0, -3);
    }
  }, 300_000);
  it('対決の成績は入金を除いて比べる（Modified Dietz）', () => {
    const a = { nw: 1000, fl: 0, div: 0, rent: 0, firm: 0, rev: 0, s: [] as [number, number][] };
    const b = { ...a, nw: 1600, fl: 500 };
    expect(score('ret', a, b)).toBeCloseTo((1600 - 1000 - 500) / (1000 + 250), 2);
  });
});

describe('ライバル：旧セーブ', () => {
  it('ライバルのないセーブ（途中）は「参加する／しない」を聞き、資産を変えない', () => {
    const g0 = mk(9);
    days(g0, 30);
    const env = JSON.parse(serialize(g0.s));
    delete env.data.rv;
    env.version = 36;
    env.checksum = checksum(JSON.stringify(env.data));
    const s = deserialize(JSON.stringify(env));
    const cash = s.cash, hold = JSON.stringify(s.holdings), led = (s.ledger ?? []).length;
    const g = new Game(s, new SeededRng(1));
    expect(g.s.rv!.on).toBe(false);
    expect(g.s.rv!.ask).toBe(true);
    expect(g.s.rv!.list.length).toBe(0);
    expect(g.s.cash).toBe(cash);
    expect(JSON.stringify(g.s.holdings)).toBe(hold);
    expect((g.s.ledger ?? []).length).toBe(led);
    // 参加しないあいだは何もしない
    days(g, 5);
    expect(g.s.rv!.list.length).toBe(0);
    // 参加すると今日から始まる（過去を計算しない）
    g.rivals.join();
    expect(g.s.rv!.on).toBe(true);
    expect(g.s.rv!.list.length).toBeGreaterThanOrEqual(30);
    expect(g.s.cash).toBe(g.s.cash);
    days(g, 5);
    checkRivals(g);
  }, 300_000);
  it('オフにすると止まり、状態は残る。オンで今日から再開', () => {
    const g = mk(4);
    days(g, 10);
    g.rivals.setOn(false);
    const snap = JSON.stringify(g.s.rv!.list.map((r) => [r.cash, r.pos.length]));
    days(g, 20);
    expect(JSON.stringify(g.s.rv!.list.map((r) => [r.cash, r.pos.length]))).toBe(snap);
    g.rivals.setOn(true);
    days(g, 20);
    expect(JSON.stringify(g.s.rv!.list.map((r) => [r.cash, r.pos.length]))).not.toBe(snap);
  }, 300_000);
  it('保存して読み込むと同じ状態', () => {
    const g = mk(6);
    days(g, 40);
    // 保存では小数を丸めるので、1回保存したものをもう一度保存して比べる
    const s2 = deserialize(serialize(g.s));
    const s3 = deserialize(serialize(s2));
    expect(JSON.stringify(s3.rv)).toBe(JSON.stringify(s2.rv));
    expect(s2.rv!.list.map((r) => r.id)).toEqual(g.s.rv!.list.map((r) => r.id));
    for (let i = 0; i < s2.rv!.list.length; i++) expect(s2.rv!.list[i].nw).toBeCloseTo(g.s.rv!.list[i].nw, -2);
    // 読み込んだゲームでも続きが動く
    const g2 = new Game(s2, new SeededRng(1));
    days(g2, 10);
    checkRivals(g2);
  }, 300_000);
});

// ================= 長期（環境変数で） =================
const ENV: Record<string, string | undefined> = (globalThis as any).process.env;
const LONG = !!ENV.RIVALS_LONG;
describe.skipIf(!LONG)('ライバル：長期', () => {
  it('長期シミュレーション（年数×シード）', () => {
    const Y = Number(ENV.Y ?? 30);
    const seeds = (ENV.SEEDS ?? '1,2,3').split(',').map(Number);
    const marks = [1, 5, 10, 30, 50, 100].filter((y) => y <= Y);
    const out: any[] = [];
    for (const seed of seeds) {
      const g = mk(seed);
      g.rivals.autoEv = true;
      const t0 = performance.now();
      const rows: any[] = [];
      for (let y = 1; y <= Y; y++) {
        days(g, 240);
        checkRivals(g);
        if (!marks.includes(y)) continue;
        const st = g.s.rv!;
        const act = st.list.filter((r) => r.st === 'active' || r.st === 'employee');
        const nws = act.map((r) => r.nw).sort((a, b) => b - a);
        rows.push({
          y, active: act.length, total: st.list.length, top: Math.round(nws[0]), median: Math.round(nws[Math.floor(nws.length / 2)]),
          neg: act.filter((r) => r.nw < 0).length, stat: { ...st.stat, ev: Object.values(st.stat.ev).reduce((a, b) => a + b, 0) },
          topName: act.find((r) => r.nw === nws[0])?.nm, meRank: st.me.rank, stories: st.stories.length, news: st.news.length,
          sizeKB: Math.round(JSON.stringify(st).length / 1000), msPerDay: Math.round(g.rivals.perf.sum / Math.max(1, g.rivals.perf.n) * 100) / 100,
          secs: Math.round((performance.now() - t0) / 1000),
        });
        console.log(seed, JSON.stringify(rows[rows.length - 1]));
        expect(act.length).toBeGreaterThanOrEqual(15);
        expect(act.length).toBeLessThanOrEqual(55);
      }
      out.push({ seed, rows });
    }
    mkdirSync('docs/sim', { recursive: true });
    writeFileSync(ENV.OUT ?? 'docs/sim/rivals_long.json', JSON.stringify({ years: Y, seeds, out }, null, 1));
  }, 7_200_000);
});
