// プレイスタイル別の資産推移（1・7・30・90・365日、10年）を比較する経済バランス検証
import { expect, test } from 'vitest';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { TICKS_PER_DAY } from '../src/engine/data';
import { compress, serialize } from '../src/engine/save';

type Style = 'conv' | 'stock' | 'estate' | 'income' | 'mixed' | 'fun';
const CHECK = [1, 7, 30, 90, 365, 2400];

function play(style: Style, days: number, seed = 7) {
  const g = new Game(newState('normal', seed), new SeededRng(seed));
  g.guardMs = 0;
  const out: Record<number, number> = {};
  const listed = () => g.s.companies.filter((c) => c.status === 'listed' && !c.action);
  const buyStocks = (budget: number, pickDiv = false) => {
    const cs = listed().sort((a, b) => (pickDiv ? b.divYield - a.divYield : b.shares * b.price - a.shares * a.price)).slice(0, pickDiv ? 3 : 8);
    for (const c of cs) { const q = g.maxBuyQty(c.id, budget / cs.length); if (q >= 100) g.marketOrder(c.id, 'buy', q); }
  };
  const buyEstate = (maxPrice: number, useLoan: boolean) => {
    const m = g.estate.st.market.filter((p) => p.ask <= maxPrice).sort((a, b) => g.estate.metrics(b).net - g.estate.metrics(a).net);
    for (const p of m.slice(0, 3)) {
      const r = useLoan ? g.estate.buy(p.id, { bank: 'mirai', kind: 'fixed', years: 25, down: 0.2 }) : g.estate.buy(p.id);
      if (r.ok) return true;
    }
    return false;
  };
  let lastConv = -99;
  for (let d = 1; d <= days; d++) {
    const cash = g.s.cash;
    if (style === 'conv' || style === 'mixed') {
      // 合理的な経営者：立地を分散し、チェーンが黒字のときだけ出店、赤字が続く店は売却
      const AREAS = ['residential', 'suburb', 'station', 'student', 'office', 'residential'] as const;
      const recent = g.s.conv.chainHistory.slice(-20).reduce((a, r) => a + r.rev - r.cogs - r.waste - r.wages - r.rent - r.util - r.logi - r.maint - r.other + r.income, 0);
      const n = g.s.conv.stores.length;
      if (d === 1 || (d - lastConv > 30 && cash > 3_000_000 && recent > 0 && n < 8)) {
        const best = [...AREAS].sort((a, b) => g.conv.forecast('small', b).profit - g.conv.forecast('small', a).profit)[n % 3];
        if (g.conv.openStore('small', best, { initialStock: true, hireStaff: true, manager: true }).ok) lastConv = d;
      }
      if (d % 20 === 0) for (const st of [...g.s.conv.stores]) {
        if (d - st.openedDay < 60) continue;
        const p = st.history.slice(-30).reduce((a, r) => a + r.rev - r.cogs - r.waste - r.wages - r.rent - r.util - r.logi - r.maint - r.other + r.income, 0);
        if (p < 0) g.conv.sellStore(st.id);
      }
    }
    if ((style === 'stock' || style === 'mixed') && d % 20 === 1 && cash > 300_000) buyStocks(cash * (style === 'mixed' ? 0.4 : 0.95));
    if (style === 'income' && d % 20 === 1 && cash > 300_000) { buyStocks(cash * 0.4, true); buyEstate(g.s.cash * 0.9, false); }
    if ((style === 'estate' || style === 'mixed') && d % 20 === 1) buyEstate(style === 'mixed' ? g.s.cash * 2 : g.s.cash * 4, true);
    if (style === 'fun' && d % 7 === 5 && cash > 20_000) {
      g.lottery.buyScratch(10);
      const r = g.racing.st.races.find((x) => x.day === d && x.st === 1 && x.e?.length);
      if (r) { const fav = r.e![0]; g.racing.buy([{ raceId: r.id, spec: { t: 'win', m: 'norm', sel: [[fav.no]] }, unit: 1000 }]); }
    }
    for (let k = 0; k < TICKS_PER_DAY; k++) g.step();
    if (style === 'fun') g.lottery.claimAll();
    if (CHECK.includes(d)) out[d] = Math.round(g.totalAssets());
    expect(g.s.cash).toBeGreaterThanOrEqual(0);
    expect(Number.isFinite(g.totalAssets())).toBe(true);
  }
  return { out, g };
}

const fmt = (x: number) => (x >= 1e8 ? `${(x / 1e8).toFixed(2)}億` : `${Math.round(x / 1e4)}万`);

test('プレイスタイル別の資産推移（1年）', () => {
  const rows: string[] = [];
  for (const st of ['conv', 'stock', 'estate', 'income', 'mixed', 'fun'] as Style[]) {
    const { out, g } = play(st, 365);
    rows.push(`${st.padEnd(7)} ${CHECK.filter((d) => out[d]).map((d) => `${d}日:${fmt(out[d])}`).join('  ')}  不動産${g.estate.st.owned.length}件 負債${fmt(g.liabilities())} 店舗${g.s.conv.stores.length}`);
    if (st === 'fun') expect(out[365]).toBeLessThan(1_200_000); // 娯楽だけでは増えない（期待値はマイナス）
  }
  console.log(rows.join('\n'));
}, 600_000);

test('10年（2400日）の長期シミュレーション：分散投資で破綻せず、セーブ容量が上限内', () => {
  const t0 = performance.now();
  const { out, g } = play('mixed', 2400, 11);
  const ms = performance.now() - t0;
  const raw = serialize(g.s);
  const packed = compress(raw);
  console.log(`mixed 10年: ${CHECK.map((d) => `${d}日:${fmt(out[d])}`).join('  ')}  処理 ${(ms / 1000).toFixed(1)}秒  セーブ ${(raw.length / 1024).toFixed(0)}KB→圧縮${(packed.length / 1024).toFixed(0)}KB`);
  console.log('内訳KB', Object.entries(g.s).map(([k, v]) => [k, Math.round(JSON.stringify(v ?? null).length / 1024)] as [string, number]).filter(([, v]) => v > 20).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}:${v}`).join(' '));
  // localStorage（Chrome・Firefox は約520万文字）に本体と予備の2つが入る大きさ。
  // v12.4 で企業が35社増え（チャートの記録が約17%増）、10年後に約163万文字になったため上限を170万文字にした。
  // 入らない環境（Safari など）は予備を捨てて本体だけを保存する（save.ts）。本体は IndexedDB にも保存される
  // v29 でベンチャー企業（活動中の約200〜300社と、出口を迎えた会社の記録）が加わり、約5万文字増えたため上限を180万文字にした
  // v30 で世界199の国・地域の政治（政党・議会・選挙・法案の記録）が加わり、10年後に約30万文字増えたため上限を210万文字にした
  // （本体と予備の2つで約420万文字。localStorage の約520万文字に収まる）
  // v30.1 で政治家（在任者・候補・歴代の記録。主要国以外の候補は必要になったときに作る）が加わり、約30万文字増えたため上限を235万文字にした
  // （本体と予備の2つで約470万文字。localStorage の約520万文字に収まる）
  // v31 でライバル（約50人の保有・事業・不動産・推移・関係・ニュース）が加わり、10年後に約10万文字増えたため上限を245万文字にした
  // （v30.1.1 から予備は IndexedDB だけに置くので、localStorage は本体の1つだけ。Safari の約250万文字の上限は e2e_autosave.mjs で確認）
  // v35 で年次の軍事力（199か国の台帳・直近10年の推移。圧縮後 約5万文字）と紛争の台帳が加わった。保存の形を詰めても
  // このシードで約245.4万文字（v34 は約244.8万文字で、すでに上限の0.1%以内）になったため上限を247万文字にした（Safari の約250万文字に収まる）
  expect(packed.length).toBeLessThan(2_470_000);
  // 破綻しないこと（v18：世界の国が増えて相場の道筋が変わり、このシードは10年後に94万円。
  // 旧版は104万円。シード12〜15の比較では旧版158〜235万円・新版148〜215万円で、全体の傾向は変わっていない）
  expect(out[2400]).toBeGreaterThan(out[1] * 0.5);
}, 900_000);
