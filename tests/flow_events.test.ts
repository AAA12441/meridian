// v19：テンプレート方式の世界経済イベントの検証（発生頻度・種類の偏り・連鎖・異常値・処理時間・セーブ容量）
import { describe, expect, test } from 'vitest';
import { writeFileSync, mkdirSync } from 'node:fs';
import { runEngine } from './wx_harness';
import { EVENT_DEFS } from '../src/engine/wx/events';
import { TEMPLATES, TPL_MAP } from '../src/engine/wx/flow/templates';
import { FLOW_RATE, MAX_CHAIN_DEPTH, flowOf, validateTemplates, flowConvFx } from '../src/engine/wx/flow/engine';
import { FLOW_CAT_NAME, type FlowCat, type Sev } from '../src/engine/wx/flow/types';
import { serialize, deserialize, compress, checksum } from '../src/engine/save';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { LIVE_NEWS } from '../src/engine/newsMeta';

const report: Record<string, unknown> = {};

describe('イベントテンプレートの定義', () => {
  test('200種類以上（既存の大型イベントと合わせて300種類以上）あり、定義に誤りがない', () => {
    expect(validateTemplates()).toEqual([]);
    expect(TEMPLATES.length).toBeGreaterThanOrEqual(200);
    expect(TEMPLATES.length + EVENT_DEFS.length).toBeGreaterThanOrEqual(300);
    const byCat: Record<string, number> = {}, bySev: Record<number, number> = {};
    for (const t of TEMPLATES) { byCat[t.cat] = (byCat[t.cat] ?? 0) + 1; bySev[t.sev] = (bySev[t.sev] ?? 0) + 1; }
    for (const c of Object.keys(FLOW_CAT_NAME)) expect(byCat[c] ?? 0).toBeGreaterThanOrEqual(15);
    for (const s of [1, 2, 3, 4, 5]) expect(bySev[s] ?? 0).toBeGreaterThanOrEqual(5);
    // 実際に効果を持つもの（ニュースの文章だけではない）が大半
    const withFx = TEMPLATES.filter((t) => t.fx || t.scope === 'industry').length;
    expect(withFx / TEMPLATES.length).toBeGreaterThan(0.75);
    report.templates = { total: TEMPLATES.length, legacy: EVENT_DEFS.length, byCat, bySev, withFx };
    console.log('templates', TEMPLATES.length, '+ legacy', EVENT_DEFS.length, byCat, bySev, 'withFx', withFx);
  });
  test('連鎖は必ず止まる（深さの上限と、同じ連鎖で同じ種類を繰り返さない）', () => {
    // すべてのテンプレートを起点に、確率1で連鎖させたときの最長の深さ
    const depth = (id: string, seen: string[]): number => {
      const t = TPL_MAP[id];
      if (seen.length > MAX_CHAIN_DEPTH) return seen.length;
      let d = seen.length;
      for (const l of t.chain ?? []) if (!seen.includes(l.to) && l.to !== id) d = Math.max(d, depth(l.to, [...seen, id]));
      return d;
    };
    for (const t of TEMPLATES) expect(depth(t.id, [])).toBeLessThanOrEqual(MAX_CHAIN_DEPTH + 1);
  });
  test('仕様の3つの連鎖がたどれる（エネルギー危機・AI産業・観光）', () => {
    const reach = (from: string, to: string, seen = new Set<string>()): boolean => {
      if (from === to) return true;
      if (seen.has(from)) return false;
      seen.add(from);
      return (TPL_MAP[from].chain ?? []).some((l) => reach(l.to, to, seen));
    };
    // 原油価格上昇→物流コスト→食品価格→インフレ→利上げ→株安→消費低迷→コンビニの営業利益減少
    for (const [a, b] of [['ene_m_crude_up', 'con_m_logi_cost'], ['con_m_logi_cost', 'con_m_food_price'], ['con_m_food_price', 'fin_m_infl_accel'], ['fin_m_infl_accel', 'fin_m_hike'], ['fin_m_hike', 'fin_m_stock_slide'], ['fin_m_stock_slide', 'con_m_spend_dn'], ['con_m_spend_dn', 'con_s_conv_squeeze']]) expect(reach(a, b)).toBe(true);
    // AI技術の革新→半導体需要→半導体企業の業績→データセンター投資→電力需要→電力企業の業績→IT雇用
    for (const [a, b] of [['tec_l_ai_break', 'tec_m_chip_demand'], ['tec_m_chip_demand', 'tec_m_chip_earn'], ['tec_m_chip_demand', 'tec_m_dc_invest'], ['tec_m_dc_invest', 'ene_m_power_demand'], ['ene_m_power_demand', 'ene_m_utility_earn'], ['ene_m_utility_earn', 'tec_m_it_jobs']]) expect(reach(a, b)).toBe(true);
    // 円安→訪日外国人→ホテル需要→観光地のコンビニ売上→観光関連企業の業績
    for (const [a, b] of [['fin_m_yen_weak', 'soc_m_inbound_up'], ['soc_m_inbound_up', 'soc_m_hotel_demand'], ['soc_m_hotel_demand', 'con_m_tourist_sales'], ['con_m_tourist_sales', 'corp_m_tourism_earn']]) expect(reach(a, b)).toBe(true);
  });
});

describe('自動シミュレーション（1年・5年・10年）', () => {
  for (const [years, seed] of [[1, 31], [5, 32], [10, 33]] as [number, number][]) {
    test(`${years}年・シード${seed}：頻度・偏り・異常値`, () => {
      const { g, stats } = runEngine(seed, years);
      const f = flowOf(g.s.wx!)!;
      const days = years * 240;
      const perDay = (s: Sev) => f.sev[s] / days;
      // 発生頻度（仕様の目安）：日常 3〜8件/日、小規模 1〜3件/日、中規模 2〜5件/週、大規模 1〜3件/月、歴史的 1〜5年に1回
      const legacy = Object.values(stats.events).reduce((a, b) => a + b, 0);
      const legacy3 = EVENT_DEFS.filter((d) => d.imp === 3).reduce((a, d) => a + (stats.events[d.id] ?? 0), 0);
      const legacy2 = legacy - legacy3;
      const freq = { daily: perDay(1), small: perDay(2), mediumPerWeek: (f.sev[3] + legacy2) / days * 7, largePerMonth: (f.sev[4] + legacy3) / days * 20, historic: f.sev[5], chained: f.chained };
      console.log(`${years}y`, JSON.stringify(freq), 'ms/day', (stats.ms / days).toFixed(2));
      expect(freq.daily).toBeGreaterThanOrEqual(3); expect(freq.daily).toBeLessThanOrEqual(8);
      expect(freq.small).toBeGreaterThanOrEqual(1); expect(freq.small).toBeLessThanOrEqual(3);
      expect(freq.mediumPerWeek).toBeGreaterThanOrEqual(2); expect(freq.mediumPerWeek).toBeLessThanOrEqual(5);
      expect(freq.largePerMonth).toBeGreaterThanOrEqual(years >= 5 ? 1 : 0.5); expect(freq.largePerMonth).toBeLessThanOrEqual(3);
      if (years >= 10) { expect(freq.historic + (stats.events.global_crisis ?? 0) + (stats.events.ai_revolution ?? 0) + (stats.events.fusion ?? 0)).toBeGreaterThanOrEqual(1); expect(freq.historic).toBeLessThanOrEqual(12); }
      // 種類の偏り：カテゴリーごとの割合と、1種類への集中
      const byCat: Partial<Record<FlowCat, number>> = {};
      let total = 0, top = 0;
      for (const [id, n] of Object.entries(f.count)) { const t = TPL_MAP[id]; byCat[t.cat] = (byCat[t.cat] ?? 0) + n; total += n; top = Math.max(top, n); }
      for (const c of Object.keys(FLOW_CAT_NAME) as FlowCat[]) expect((byCat[c] ?? 0) / total).toBeGreaterThan(0.03);
      expect(Math.max(...Object.values(byCat)) / total).toBeLessThan(0.5);
      expect(top / total).toBeLessThan(0.04);
      if (years >= 5) expect(Object.keys(f.count).length / TEMPLATES.length).toBeGreaterThan(0.9); // ほぼすべての種類が起きる
      if (years >= 5) expect(f.chained).toBeGreaterThan(years * 20); // 連鎖が実際に起きている
      // 異常値なし：株価・物価・金利・資源
      for (const c of Object.values(stats.countries)) {
        for (const v of [c.g, c.inf, c.rate, c.stkCagr, c.fxCagr]) expect(Number.isFinite(v)).toBe(true);
        expect(c.infMax).toBeLessThan(45); expect(c.infMin).toBeGreaterThan(-12);
        expect(c.rateMax).toBeLessThan(40);
        if (years >= 5) { expect(c.stkCagr).toBeGreaterThan(-12); expect(c.stkCagr).toBeLessThan(25); }
      }
      for (const [k, v] of Object.entries(stats.comms)) { if (k === 'gold') continue; expect(v.max).toBeLessThan(5.01); expect(v.min).toBeGreaterThan(0.15); }
      if (years >= 5) expect(stats.world.synch).toBeLessThan(0.55); // 世界が同じ方向にそろいすぎない
      // 状態が膨らまない
      expect(f.events.length).toBeLessThan(260);
      expect(f.pending.length).toBeLessThan(200);
      expect(g.s.news.length).toBeLessThanOrEqual(LIVE_NEWS);
      expect(f.arch.length).toBeLessThanOrEqual(2500);
      // 処理時間：1日あたり（世界経済の全処理）
      // v18：国・地域が177増えて単独実行で約2.3〜4.4ms（旧1.5〜2.7ms）。全テストを並列で回すと重くなるため上限は8ms
      expect(stats.ms / days).toBeLessThan(8);
      report[`y${years}`] = { freq, byCat, kinds: Object.keys(f.count).length, msPerDay: Math.round(stats.ms / days * 100) / 100, world: stats.world, active: f.events.length, pending: f.pending.length, arch: f.arch.length };
    }, 300000);
  }
  test('セーブ・ロード：イベントの状態と過去ニュースが保たれ、容量が増えすぎない', () => {
    const { g } = runEngine(34, 3);
    const text = serialize(g.s);
    const back = deserialize(text);
    const f0 = flowOf(g.s.wx!)!, f1 = flowOf(back.wx!)!;
    expect(f1.events.length).toBe(f0.events.length);
    expect(f1.pending.length).toBe(f0.pending.length);
    expect(f1.arch.length).toBe(f0.arch.length);
    expect(f1.rs).toBe(f0.rs);
    const flowBytes = JSON.stringify(f0).length, newsBytes = JSON.stringify(g.s.news).length;
    const packed = compress(text).length;
    console.log('flow', (flowBytes / 1e3).toFixed(0), 'KB / news', (newsBytes / 1e3).toFixed(0), 'KB / save', (text.length / 1e6).toFixed(2), 'MB → compressed', (packed / 1e3).toFixed(0), 'KB');
    expect(flowBytes).toBeLessThan(600_000);
    expect(newsBytes).toBeLessThan(400_000);
    report.save = { flowKB: Math.round(flowBytes / 1e3), newsKB: Math.round(newsBytes / 1e3), saveMB: Math.round(text.length / 1e4) / 100, compressedKB: Math.round(packed / 1e3) };
    // 読み込んだ状態から続きを進めても同じ結果になる（乱数の状態が保存されている）
    const a = new Game(deserialize(text), new SeededRng(9)), b = new Game(deserialize(text), new SeededRng(9));
    a.guardMs = 0; b.guardMs = 0;
    for (let i = 0; i < 8 * 15; i++) { a.step(); b.step(); }
    expect(flowOf(a.s.wx!)!.next).toBe(flowOf(b.s.wx!)!.next);
    expect(a.s.news[0].title).toBe(b.s.news[0].title);
  }, 120000);
  test('旧セーブ（イベントの状態がない）を読んでも、そのまま続けられる', () => {
    const g0 = new Game(newState('normal', 41), new SeededRng(1));
    g0.guardMs = 0;
    for (let i = 0; i < 8 * 5; i++) g0.step();
    const raw = JSON.parse(serialize(g0.s));
    delete raw.data.wx.flow;                    // v18 以前の形
    raw.version = 18;
    for (const n of raw.data.news) { delete n.sev; delete n.fcat; delete n.ev; delete n.tpl; delete n.cv; }
    const data = JSON.stringify(raw.data);
    raw.checksum = checksum(data);
    const st = deserialize(JSON.stringify(raw));
    const g = new Game(st, new SeededRng(2));
    g.guardMs = 0;
    const cash = g.s.cash;
    for (let i = 0; i < 8 * 10; i++) g.step();
    expect(flowOf(g.s.wx!)!.sev[1]).toBeGreaterThan(20);
    expect(Number.isFinite(g.s.cash)).toBe(true);
    expect(g.s.cash).toBeGreaterThanOrEqual(0);
    void cash;
  });
  test('連鎖：強制的に起こしたイベントから、時間差で次のイベントが起き、世界が止まっていても増え続けない', () => {
    const g = new Game(newState('normal', 51), new SeededRng(3));
    g.guardMs = 0;
    g.s.wx!.quiet = true;                       // ランダムな発生を止めて、連鎖だけを見る
    for (let i = 0; i < 8 * 2; i++) g.step();
    expect(g.wx.forceFlow('fin_m_yen_weak', 'mizuho')).toBe(true);
    const seen: Record<string, number> = {};
    for (let d = 0; d < 400; d++) {
      for (let i = 0; i < 8; i++) g.step();
      for (const e of flowOf(g.s.wx!)!.events) seen[e.t] ??= e.day;
    }
    const f = flowOf(g.s.wx!)!;
    expect(seen.fin_m_yen_weak).toBeDefined();
    // 連鎖で起きたイベントは、起点より後の日に起きている（同時ではない）
    const later = Object.entries(seen).filter(([k]) => k !== 'fin_m_yen_weak');
    for (const [, day] of later) expect(day).toBeGreaterThan(seen.fin_m_yen_weak);
    // 400日後には予約が残っていない（無限に続かない）
    expect(f.pending.length).toBe(0);
    expect(f.next).toBeLessThan(40);
    console.log('chain from yen_weak:', Object.keys(seen).join(' → '));
  }, 120000);
  test('コンビニへの直接の影響は上限の範囲に収まる', () => {
    const { g } = runEngine(35, 5);
    const fx = flowConvFx(flowOf(g.s.wx!), g.s.wx!.last);
    expect(fx.traffic).toBeGreaterThanOrEqual(0.88); expect(fx.traffic).toBeLessThanOrEqual(1.1);
    expect(fx.tourist).toBeGreaterThanOrEqual(0.7); expect(fx.tourist).toBeLessThanOrEqual(1.45);
    expect(fx.cost).toBeGreaterThanOrEqual(0.96); expect(fx.cost).toBeLessThanOrEqual(1.1);
  }, 120000);
  test('結果の保存', () => {
    mkdirSync('docs/sim', { recursive: true });
    writeFileSync('docs/sim/flow_events.json', JSON.stringify(report, null, 1));
    expect(FLOW_RATE.daily[0]).toBe(3);
  });
});
