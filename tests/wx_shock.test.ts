// 経済ショックテスト：テスト用にイベント・条件を強制し、同じシードの基準ケースと比べて影響の方向を確かめる
// （通常プレイの発生確率とは無関係。確率的イベントは止めて比較する）
import { describe, expect, test } from 'vitest';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { stepEconomy, stepScheduled } from '../src/engine/news';
import type { CountryId } from '../src/engine/wx/types';
import { PRODUCTS } from '../src/engine/conv/data';

function mk(seed = 11) {
  const s = newState('normal', seed);
  const g = new Game(s, new SeededRng(seed));
  g.guardMs = 0;
  s.wx!.quiet = true;
  return g;
}
/** 世界経済だけを進める（株価・店舗は動かさない高速版） */
function run(g: Game, days: number) {
  const s = g.s;
  for (let i = 0; i < days; i++) {
    const d = Math.floor(s.tick / 8) + 1;
    s.tick = d * 8;
    stepEconomy(s, g.rng); stepScheduled(s, g.rng, d); g.wx.day(d);
    for (let k = 0; k < 8; k++) g.wx.tick();
  }
}
/** 本体ごと進める（株価・コンビニ・不動産も動く） */
function runFull(g: Game, days: number) { for (let i = 0; i < days * 8; i++) g.step(); }
const C = (g: Game, id: CountryId) => g.wx.country(id);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

describe('経済ショック', () => {
  test('原油価格50%上昇 → 物価・利上げ・エネルギー企業と輸送業の利益', () => {
    const base = mk(), shock = mk();
    run(base, 20); run(shock, 20);
    const crude = shock.wx.commodity('crude');
    crude.price *= 1.5; crude.inv = 25;
    run(base, 120); run(shock, 120);
    const imp: CountryId[] = ['eisen', 'lumiere', 'hanseong', 'suikai', 'indra'];
    expect(shock.s.economy.oil).toBeGreaterThan(base.s.economy.oil * 1.15);
    expect(mean(imp.map((c) => C(shock, c).infl))).toBeGreaterThan(mean(imp.map((c) => C(base, c).infl)));
    expect(shock.s.economy.inflation).toBeGreaterThan(base.s.economy.inflation);
    expect(shock.wx.industry('oilgas').margin).toBeGreaterThan(base.wx.industry('oilgas').margin);
    expect(shock.wx.industry('aero').margin).toBeLessThan(base.wx.industry('aero').margin);
    expect(shock.wx.industry('logistics').margin).toBeLessThan(base.wx.industry('logistics').margin);
    // 産油国の交易条件が改善し、通貨が強くなる（効果は小さく1つの乱数の道筋では逆になることもあるので、3つのシードの平均で確かめる）
    let rel = Math.log((C(shock, 'alzahra').fx / C(shock, 'eisen').fx) / (C(base, 'alzahra').fx / C(base, 'eisen').fx));
    for (const sd of [12, 13]) {
      const b2 = mk(sd), s2 = mk(sd); run(b2, 20); run(s2, 20);
      const cr = s2.wx.commodity('crude'); cr.price *= 1.5; cr.inv = 25; run(b2, 120); run(s2, 120);
      rel += Math.log((C(s2, 'alzahra').fx / C(s2, 'eisen').fx) / (C(b2, 'alzahra').fx / C(b2, 'eisen').fx));
    }
    expect(rel / 3).toBeGreaterThan(0);
  }, 180000);

  test('政策金利3ポイント上昇 → 景気・住宅・株価が下がり通貨は上がる（時間差あり）', () => {
    const base = mk(), shock = mk();
    run(base, 20); run(shock, 20);
    const a = C(shock, 'armelia');
    a.rate += 3;
    // 実効金利は時間をかけて上がる
    run(shock, 10); run(base, 10);
    expect(C(shock, 'armelia').rateEff - C(base, 'armelia').rateEff).toBeLessThan(1.5);
    // 通貨は金利差で先に上がる（その後は中央銀行が利下げで戻すので、為替の差は時間とともに縮む）
    run(base, 30); run(shock, 30);
    expect(C(shock, 'armelia').fx).toBeGreaterThan(C(base, 'armelia').fx);
    // 景気・住宅・株価は時間差で下がる
    run(base, 200); run(shock, 200);
    expect(C(shock, 'armelia').gap).toBeLessThan(C(base, 'armelia').gap);
    expect(C(shock, 'armelia').hpi).toBeLessThan(C(base, 'armelia').hpi);
    expect(C(shock, 'armelia').stk).toBeLessThan(C(base, 'armelia').stk);
  }, 60000);

  test('半導体需要の急増 → 製造・装置・メモリへ需要が連鎖（上限・減衰あり）', () => {
    const base = mk(), shock = mk();
    run(base, 20); run(shock, 20);
    shock.wx.force('ai_revolution', 'armelia');
    run(base, 200); run(shock, 200);
    for (const id of ['ai', 'datacenter', 'chipdesign', 'foundry', 'semiequip'] as const) {
      expect(shock.wx.industry(id).g).toBeGreaterThan(base.wx.industry(id).g);
    }
    // 上流への引きは有限（暴走しない）
    for (const s of shock.wx.w.inds) expect(Math.abs(s.pull)).toBeLessThan(25);
    expect(shock.wx.industry('power').pull).toBeGreaterThan(base.wx.industry('power').pull);
  }, 60000);

  test('世界金融危機 → ストレス・株安・各国の利下げ・国内への波及', () => {
    const base = mk(), shock = mk();
    run(base, 20); run(shock, 20);
    shock.wx.force('global_crisis', 'armelia');
    run(base, 160); run(shock, 160);
    const ids: CountryId[] = ['armelia', 'albion', 'eisen', 'huaron'];
    expect(mean(ids.map((c) => C(shock, c).stress))).toBeGreaterThan(mean(ids.map((c) => C(base, c).stress)));
    expect(mean(ids.map((c) => C(shock, c).rate))).toBeLessThan(mean(ids.map((c) => C(base, c).rate)));
    expect(shock.wx.w.world.stk).toBeLessThan(base.wx.w.world.stk);
    expect(shock.s.economy.gdp).toBeLessThan(base.s.economy.gdp + 0.5);
    // 影響は永久ではない：イベントは減衰して終わる
    run(shock, 600);
    expect(shock.wx.w.events.filter((e) => e.def === 'global_crisis' && !e.ended).length).toBe(0);
  }, 60000);

  test('食料供給不足 → 小麦・米の上昇とコンビニの仕入れ原価の上昇', () => {
    const base = mk(), shock = mk();
    runFull(base, 10); runFull(shock, 10);
    shock.wx.force('food_spike', 'indra');
    shock.wx.force('drought', 'verde');
    runFull(base, 80); runFull(shock, 80);
    expect(shock.wx.commodity('wheat').price).toBeGreaterThan(base.wx.commodity('wheat').price);
    // 仕入れ原価（パン：小麦）
    const bread = PRODUCTS.findIndex((p: any) => p.cat === 'bread');
    expect(shock.conv.unitCost(bread, 'standard' as any, 10)).toBeGreaterThan(base.conv.unitCost(bread, 'standard' as any, 10));
  }, 120000);

  test('不動産バブル崩壊 → 住宅価格の下落と金融ストレス', () => {
    const base = mk(), shock = mk();
    run(base, 20); run(shock, 20);
    for (const g of [base, shock]) { const c = C(g, 'albion'); c.hpi *= 1.4; c.hpiMom = 8; c.stkVal = 1.5; }
    shock.wx.force('bubble_burst', 'albion');
    run(base, 150); run(shock, 150);
    expect(C(shock, 'albion').hpi).toBeLessThan(C(base, 'albion').hpi);
    expect(C(shock, 'albion').stress).toBeGreaterThan(C(base, 'albion').stress);
    expect(C(shock, 'albion').stk).toBeLessThan(C(base, 'albion').stk);
  }, 60000);

  test('主要国の景気後退 → 貿易相手国にも波及', () => {
    const base = mk(), shock = mk();
    run(base, 40); run(shock, 40);
    shock.wx.force('recession_major', 'armelia');
    run(base, 200); run(shock, 200);
    expect(C(shock, 'armelia').gap).toBeLessThan(C(base, 'armelia').gap);
    const near: CountryId[] = ['maplia', 'aztelia'];
    expect(mean(near.map((c) => C(shock, c).gap))).toBeLessThan(mean(near.map((c) => C(base, c).gap)) + 0.05);
  }, 60000);

  test('新技術による産業成長 → 産業の構造トレンドと関連企業の売上成長', () => {
    const base = mk(), shock = mk();
    runFull(base, 5); runFull(shock, 5);
    const t0 = shock.wx.industry('robotics').trend;
    shock.wx.force('robot_rev', 'mizuho');
    expect(shock.wx.industry('robotics').trend).toBeGreaterThan(t0 + 5);
    runFull(base, 120); runFull(shock, 120);
    const rev = (g: Game) => g.s.companies.filter((c) => c.ind === 'robotics' && c.status !== 'delisted').reduce((a, c) => a + c.revenue, 0);
    expect(rev(shock)).toBeGreaterThan(rev(base));
    expect(shock.wx.industry('robotics').g).toBeGreaterThan(base.wx.industry('robotics').g);
  }, 120000);
});
