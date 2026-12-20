// 株式市場テーマ S01〜S50（S01〜S40 は前回案を継承。既存の企業イベント・上場・廃止・配当の後に新しい段階・判断・結末を足す）
import { defS, st, fin, go } from './dsl';
import { cos, coPairs, capOf, homeCo, consumerCo, hasInd, ctyOf } from './h';
import { lotOf, tcOf } from './ops';
import { fairValue } from '../market';
import type { Company } from '../types';
import type { Ctx, ThCase, ThDef } from './types';

const CO = (x: Ctx, k: ThCase) => x.co(k.t.co);
const CO2 = (x: Ctx, k: ThCase) => x.co(k.t.co2);
const held = (x: Ctx, c?: Company) => (c ? x.s.holdings[c.id]?.shares ?? 0 : 0);
const busy = (x: Ctx, c: Company, ths: string[]) => (x.s.th?.cases ?? []).some((k) => k.end === undefined && k.t.co === c.id && ths.includes(k.th));
const cheap = (x: Ctx, c: Company) => c.price < fairValue(c, x.s.economy) * 0.8;
const r10 = (v: number) => Math.max(1, Math.round(v / (v >= 1000 ? 10 : 1)) * (v >= 1000 ? 10 : 1));
const coAct = (x: Ctx, k: ThCase) => { const c = CO(x, k); return !!c && c.status === 'listed'; };

export const S_DEFS_1: ThDef[] = [
  defS(1, '伝説のテンバガー', {
    mode: 'draw', imp: 2, bw: 0.6, cool: 720, pre: false,
    bg: '小さな企業が独自技術を実証しました。受注・増産・黒字化を追います。', test: 'tests/themes_s.test.ts S01（分割調整後10倍で称号・量産失敗も）',
    elig: (x) => cos(x, (c) => capOf(c) < 400e8 && c.growth > 0.08 && c.margin < 0.12),
    st: [
      st('a', '初報', [30, 50], '{co}が独自技術の実証に成功、量産に向けた受注を目指す', { on: (x, k) => { const c = CO(x, k)!; k.v.p0 = c.price; k.v.adj0 = c.tc?.adj ?? 1; }, cfx: { shock: 0.08, flow: 0.002 }, nx: [go('b', 0.65), go('ng', 0.35)] }),
      st('b', '続報', [60, 100], '{co}が大口の受注を獲得、増産の設備投資へ（受注は売上の計上より先）', { cfx: { growth: 0.12, margin: -0.02, shock: 0.06 }, nx: [go('c', 0.6), go('ng', 0.4)] }),
      st('c', '続報', [80, 140], '{co}が黒字化、量産が軌道に', { cfx: { margin: 0.08, growth: 0.06, rev: 0.12, shock: 0.05 }, nx: [go('ok', 1)] }),
      fin('ok', [200, 400], '{co}の量産が定着、成長の持続が焦点に（株価の倍率は分割を調整して追跡）', '量産定着', { tone: 'pos' }),
      fin('ng', [40, 80], '{co}が量産に失敗、計画を見直し', '量産失敗', { tone: 'neg', cfx: { growth: -0.08, shock: -0.12 } }),
    ],
  }),
  defS(2, 'ミーム株', {
    bw: 0.8, cool: 360,
    bg: '流通する株が少ない銘柄に、個人投資家の注目が集まっています。', test: 'tests/themes_s.test.ts S02（→S03）',
    elig: (x) => cos(x, (c) => capOf(c) < 300e8 && c.risk >= 3),
    st: [
      st('a', '初報', [5, 12], '{co}に個人投資家の買いが殺到、出来高が急増', { on: (x, k) => { const c = CO(x, k)!; const t = tcOf(c); t.si = Math.max(t.si ?? 0, 0.06 + x.r() * 0.08); }, cfx: { flow: 0.012, shock: 0.1 }, sp: [{ th: 'S03', p: 0.5, lag: [2, 8], if: (x, k) => (CO(x, k)?.tc?.si ?? 0) > 0.08 }], nx: [go('b', 0.4), go('ng', 0.6)] }),
      st('b', '続報', [8, 15], '{co}への追随買いが続く', { cfx: { flow: 0.008 }, nx: [go('ng', 1)] }),
      fin('ng', [10, 20], '{co}の熱狂が崩れ、株価が急落', '熱狂の崩壊', { tone: 'neg', cfx: { flow: -0.01, shock: -0.15 } }),
    ],
  }),
  defS(3, '踏み上げ相場', {
    mode: 'follow', bw: 0,
    bg: '売り持ちが集中した企業に好材料が出ました。NPC の買い戻しが連鎖します（プレイヤーの空売りはありません）。', test: 'tests/themes_s.test.ts S03（売り残があるときだけ・→S40）',
    elig: (x) => cos(x, (c) => (c.tc?.si ?? 0) > 0.05),
    st: [
      st('a', '初報', [4, 10], '{co}で売り方の買い戻しが連鎖、株価が急騰', { cfx: { flow: 0.015, shock: 0.12 }, nx: [go('b', 1)] }),
      fin('b', [10, 20], '{co}の売り残が解消し、株価が反落', '売り残の解消と反落', { on: (x, k) => { const c = CO(x, k); if (c?.tc) c.tc.si = Math.max(0, (c.tc.si ?? 0) * 0.2); }, cfx: { flow: -0.008, shock: -0.1 }, sp: [{ th: 'S40', p: 0.35, lag: [3, 10] }] }),
    ],
  }),
  defS(4, '巨大企業の解体', {
    mode: 'corp', ext: ['corp_m_antitrust'], extP: 0.3, imp: 3, bw: 0.3, cool: 1440,
    bg: '市場の支配力が強い企業に分割の命令が出ました。', test: 'tests/themes_s.test.ts S04（分離の前後で合計の価値が同じ）',
    elig: (x) => { const L = x.listed(); const top = [...L].sort((a, b) => capOf(b) - capOf(a)).slice(0, 6); return top.filter((c) => !busy(x, c, ['S04'])).map((c) => ({ co: c.id, c: ctyOf(c) })); },
    st: [
      st('a', '確定', [30, 60], '当局が{co}に事業の分割を命令、株主に新会社の株を配る予定', { cfx: { shock: -0.04 }, nx: [go('sp', 1, coAct)] }),
      st('sp', '確定', [20, 40], '{co}が事業を分離、新会社{nm}が上場（1株につき新会社株1株）', { on: (x, k) => { const c = CO(x, k)!; const ch = x.ops.spinOff(c, 0.25 + x.r() * 0.15, 1, '事業'); if (ch) { k.t.co2 = ch.id; k.v.nm = ch.name; } }, nx: [go('ok', 0.5), go('ng', 0.5)] }),
      fin('ok', [120, 200], '分離した{co2}が独立して成長', '独立成長', { tone: 'pos', cfx: { to: 'co2', growth: 0.05, margin: 0.02 } }),
      fin('ng', [120, 200], '{co}と{co2}は規模の利益を失い利益率が低下', '規模の利益の喪失', { tone: 'neg', cfx: [{ margin: -0.02 }, { to: 'co2', margin: -0.03 }] }),
    ],
  }),
  defS(5, '創業者の復帰', {
    ext: ['corp_s_ceo'], extP: 0.15, bw: 0.7,
    bg: '業績の低迷が数期続いています。', test: 'tests/themes_s.test.ts S05（次の決算で判定）',
    elig: (x) => cos(x, (c) => c.margin < 0.06 && c.growth < 0.04),
    st: [
      st('a', '初報', [50, 70], '{co}に創業者が経営者として復帰、改革費用で一時的に減益', { cfx: { margin: -0.02, shock: 0.04 }, nx: [go('ok', 0.5), go('ng', 0.5)] }),
      fin('ok', [60, 120], '{co}の次の決算で粗利が改善、改革に手応え', '粗利改善', { tone: 'pos', cfx: { margin: 0.05, growth: 0.03 } }),
      fin('ng', [60, 120], '{co}の再建は進まず', '再建失敗', { tone: 'neg', cfx: { margin: -0.02, shock: -0.06 } }),
    ],
  }),
  defS(6, '世紀の粉飾決算', {
    mode: 'follow', ext: ['corp_m_fraud'], extP: 0.4, imp: 3, bw: 0.25,
    bg: '利益と資金繰りが合っていません。', test: 'tests/themes_s.test.ts S06（調査→訂正→再開／上場廃止／疑惑が晴れる・→S10/S39）',
    elig: (x) => cos(x, (c) => c.margin > 0.12 && (c.cash ?? 1) < c.revenue * 0.1),
    st: [
      st('a', '初報', [10, 20], '{co}に会計不正の疑い、特別調査委員会を設置', { on: (x, k) => x.ops.halt(CO(x, k)!, 3, '重要な事実の確認'), cfx: { shock: -0.15 }, nx: [go('re', 0.55), go('clr', 0.2), go('del', 0.25)] }),
      st('re', '確定', [20, 40], '{co}が決算を訂正、過去の利益を大幅に減額', { cfx: { margin: -0.08, eq: -0.2, shock: -0.12 }, sp: [{ th: 'S10', p: 0.35, lag: [5, 20] }], nx: [go('ok', 1)] }),
      fin('ok', [40, 80], '{co}の取引が通常に戻り、再発防止策を公表', '訂正して取引再開', {}),
      fin('clr', [20, 40], '{co}の調査で不正は確認されず、疑惑が晴れる', '疑惑が晴れる', { tone: 'pos', cfx: { shock: 0.12 } }),
      fin('del', [10, 20], '{co}の不正が確定、上場廃止へ', '上場廃止', { tone: 'neg', on: (x, k) => { const c = CO(x, k); if (c && !c.action) x.ops.bankrupt(c); }, sp: [{ th: 'S39', p: 0.6, lag: [8, 20] }] }),
    ],
  }),
  defS(7, '超大型IPO', {
    mode: 'sched', imp: 3, bw: 0.35, cool: 720, pre: true,
    bg: '大型の上場候補が上場の準備を進めています。', test: 'tests/themes_s.test.ts S07（一部当選・延期・中止の返金・→S21）',
    elig: (x) => ((x.s.ipos ?? []).filter((i) => i.status === 'upcoming').length < 4 ? [{}] : []),
    st: [
      st('a', '確定', [12, 16], '大型の新規上場：{nm}が{d}日後に上場予定、公募価格{px}円（申込は上場前日まで）', { on: (x, k) => { const i = x.ops.megaIpo(x.r, 30); k.v.ipo = i.id; k.v.nm = i.company.name; k.v.coName = i.company.name; k.v.px = i.offer; k.v.d = 30; }, nx: [go('go', 0.75), go('dl', 0.15), go('cx', 0.1)] }),
      st('go', '続報', [16, 22], '{nm}の公募条件が確定、上場へ（当選は抽選。一部だけの当選もあります）', { nx: [go('ok', 1)] }),
      st('dl', '延期', [20, 30], '{nm}の上場が延期、申込金は拘束したまま（取消もできます）', { on: (x, k) => x.ops.ipoDelay(Number(k.v.ipo), 45), nx: [go('ok', 0.7), go('cx', 0.3)] }),
      fin('ok', [10, 20], '{nm}が上場', '上場', { on: (x, k) => { const i = x.ops.ipoOf(Number(k.v.ipo)); if (i?.status === 'listed') k.t.co = i.company.id; }, sp: [{ th: 'S21', p: 1, lag: [70, 80], if: (x, k) => !!k.t.co }] }),
      fin('cx', [5, 10], '{nm}の上場が中止、申込金は全額返金', '中止と返金', { tone: 'neg', on: (x, k) => { x.ops.ipoCancel(Number(k.v.ipo)); } }),
    ],
  }),
  defS(8, '大株主への招待', {
    mode: 'corp', bw: 0.7,
    bg: '株主総会で会社の方針を投票で決めます。基準日に一定の議決権（0.05%以上または1,000万円以上）を持つ株主は投票できます。', test: 'tests/themes_s.test.ts S08（持分で集計・後日の結果）',
    elig: (x) => cos(x, (c) => (c.cash ?? 0) > c.revenue * 0.15),
    st: [
      st('a', '確定', [12, 18], '{co}が株主総会で「増配・研究開発・債務返済」のどれを優先するか投票へ', {
        ask: { title: '{co}の株主総会：資金の使い道に投票', why: '{co}が余った資金の使い道を株主の投票で決めます。あなたの議決権は持株比率の分だけ数えられます', impact: '増配は配当が増え、研究開発は将来の成長、債務返済は財務の安全性につながります（結果は他の株主の票しだい）', dflt: 'none', days: 12,
          ch: [{ id: 'div', label: '増配', pros: ['配当が増える'], cons: ['成長投資が減る'] }, { id: 'rd', label: '研究開発', pros: ['将来の成長'], cons: ['当面の配当は増えない'] }, { id: 'debt', label: '債務返済', pros: ['財務が安全に'], cons: ['株価の上昇は小さめ'] }, { id: 'none', label: '棄権する', pros: [], cons: ['意見は反映されない'] }],
          need: (x, k) => { const c = CO(x, k); const h = held(x, c); return !!c && (h / c.shares >= 0.0005 || h * c.price >= 1e7); } },
        nx: [go('div', 1, (x, k) => vote(x, k) === 'div'), go('rd', 1, (x, k) => vote(x, k) === 'rd'), go('debt', 1, (x, k) => vote(x, k) === 'debt')] }),
      fin('div', [60, 100], '{co}の株主総会で増配が可決', '増配', { tone: 'pos', on: (x, k) => { const c = CO(x, k); if (c?.dv) c.dv.dps *= 1.25; }, cfx: { growth: -0.01 } }),
      fin('rd', [60, 100], '{co}の株主総会で研究開発の拡大が可決', '研究開発', { cfx: { growth: 0.03, margin: -0.01 } }),
      fin('debt', [60, 100], '{co}の株主総会で債務返済が可決', '債務返済', { cfx: { debt: -0.08, cash: -0.08 }, on: (x, k) => { const c = CO(x, k); if (c) c.health = Math.min(5, c.health + 1); } }),
    ],
  }),
  defS(9, '株主優待の導入', {
    mode: 'corp', bw: 0.6, cool: 720, pre: true,
    bg: '消費者向けの企業が、長く持つ株主を増やすために優待を始めます。', test: 'tests/themes_s.test.ts S09（権利確定日の保有判定・期限・二重使用なし・廃止）',
    elig: (x) => cos(x, (c) => consumerCo(c) && !c.tc?.perk),
    st: [
      st('a', '確定', [15, 25], '{co}が株主優待を導入、{min}株以上の株主に年1回の優待券（権利確定日まで）', { on: (x, k) => { const c = CO(x, k)!; const min = Math.max(lotOf(c), 100); tcOf(c).perk = { v: 3000, min }; k.v.min = min; }, cfx: { flow: 0.002, shock: 0.03 }, nx: [go('r1', 1)] }),
      st('r1', '確定', [200, 240], '{co}の優待の権利が確定（{got}）', { on: (x, k) => grantPerk(x, k), nx: [go('r2', 0.6), go('stop', 0.4)] }),
      fin('r2', [200, 240], '{co}の優待の2回目の権利が確定（{got}）', '継続', { on: (x, k) => grantPerk(x, k) }),
      fin('stop', [20, 40], '{co}が費用負担を理由に株主優待を廃止（発行済みの優待券は期限まで使えます）', '廃止', { tone: 'neg', on: (x, k) => { const c = CO(x, k); if (c?.tc?.perk) c.tc.perk.until = x.day; }, cfx: { flow: -0.003 } }),
    ],
  }),
  defS(10, '国家救済', {
    mode: 'follow', imp: 3, bw: 0,
    bg: '経済に重要な企業が資金難に陥っています。', test: 'tests/themes_s.test.ts S10（資本注入で希薄化／決裂で既存の破綻処理。S39 と排他）',
    elig: (x) => cos(x, (c) => capOf(c) > 1000e8 && c.health <= 3 && !busy(x, c, ['S61'])),
    st: [
      st('a', '初報', [10, 20], '政府が{co}の救済を検討、公的資金の注入を協議', { cfx: { shock: -0.06 }, nx: [go('ok', 0.6), go('ng', 0.4)] }),
      fin('ok', [40, 80], '{co}に公的資金を注入、存続するが株式が大きく希薄化', '資本注入で存続', { on: (x, k) => { const c = CO(x, k); if (c) { const px = c.price * 0.6; x.ops.issue(c, c.shares * 0.5, px); c.health = Math.max(c.health, 3); } }, cfx: { shock: -0.1 } }),
      fin('ng', [5, 10], '{co}の救済交渉が決裂、経営破綻へ', '交渉決裂で破綻', { tone: 'neg', on: (x, k) => { const c = CO(x, k); if (c && !c.action) x.ops.bankrupt(c); } }),
    ],
  }),
  defS(11, '伝説の投資家が大量購入', {
    mode: 'draw', ext: [], bw: 0.6,
    bg: '割安な企業の大量保有が報告されました（過去の保有の報告で、今の保有ではありません）。', test: 'tests/themes_s.test.ts S11（報告時の追随・次の報告）',
    elig: (x) => cos(x, (c) => cheap(x, c) && c.health >= 3),
    st: [
      st('a', '初報', [40, 70], '著名投資家が{co}株を大量保有と報告（報告時点の保有）、追随の買い', { cfx: { flow: 0.006, shock: 0.06 }, nx: [go('add', 0.5), go('sell', 0.5)] }),
      fin('add', [30, 60], '次の報告で著名投資家が{co}株を買い増していたことが判明', '買い増し', { tone: 'pos', cfx: { flow: 0.003 } }),
      fin('sell', [30, 60], '次の報告で著名投資家が{co}株を売っていたことが判明', '売却', { tone: 'neg', cfx: { flow: -0.004, shock: -0.04 } }),
    ],
  }),
  defS(12, '100年に一度の大暴落', {
    mode: 'draw', imp: 3, bw: 1, grave: true, cool: 240 * 10,
    bg: '市場の過熱と流動性の低下が重なった極端な局面です。既存の同時株安と同時のときは下落を上乗せしません。', test: 'tests/themes_s.test.ts S12（極端な条件だけ・売買停止と再開）',
    elig: (x) => { const h = x.s.indexHistory; if (h.length < 12) return []; const now = h[h.length - 1].v, prev = h[h.length - 11].v; const stress = x.w.countries.reduce((a, c) => a + c.stress, 0) / x.w.countries.length; return now < prev * 0.88 && stress > 0.25 ? [{}] : []; },
    st: [
      st('a', '初報', [2, 4], '株式市場で投げ売りが連鎖、取引所が市場全体の売買を一時停止', { on: (x, k) => { x.s.th!.hall = x.s.tick + 8; k.v.dbl = (x.w.events ?? []).some((e) => !e.ended && (e.def === 'global_selloff' || e.def === 'global_crisis')) ? 1 : 0; for (const c of x.listed()) if (homeCo(c)) x.ops.flow(c, Number(k.v.dbl) ? 0 : -0.02); }, nx: [go('b', 1)] }),
      st('b', '続報', [5, 10], '売買を再開、段階的に取引が戻る', { nx: [go('up', 0.5), go('dn', 0.5)] }),
      fin('up', [20, 40], '大暴落の後、株式市場が急反発', '急反発', { tone: 'pos', on: (x) => { for (const c of x.listed()) if (homeCo(c)) x.ops.flow(c, 0.012); } }),
      fin('dn', [60, 120], '大暴落の後、株式市場は長い低迷に', '長期低迷', { tone: 'neg', on: (x) => { for (const c of x.listed()) if (homeCo(c)) c.alpha -= 0.0002; } }),
    ],
  }),
  defS(13, '自社株買いの未達', {
    mode: 'corp', ext: ['corp_s_buyback'], extP: 0.4, bw: 0.7,
    bg: '現金の多い企業が自社株買いの枠を公表しました。実際に買った分だけ現金と流通株に反映します。', test: 'tests/themes_s.test.ts S13（実行分だけ）',
    elig: (x) => cos(x, (c) => (c.cash ?? 0) > c.revenue * 0.2),
    st: [
      st('a', '確定', [30, 50], '{co}が発行済株式の{pct}%を上限に自社株買いを発表', { on: (x, k) => { const c = CO(x, k)!; const pct = 2 + Math.floor(x.r() * 4); k.v.pct = pct; k.v.lim = Math.floor(c.shares * pct / 100); k.v.done = 0; }, cfx: { flow: 0.004, shock: 0.03 }, nx: [go('b', 1, (x, k) => (CO(x, k)?.margin ?? 0) > 0.03), go('stop', 1)] }),
      fin('b', [30, 60], '{co}が自社株買いを実行（{done}株）', '実行', { on: (x, k) => { const c = CO(x, k); if (c) k.v.done = x.ops.buyback(c, Number(k.v.lim) * (0.7 + x.r() * 0.3)); } }),
      fin('stop', [20, 40], '{co}が業績悪化で自社株買いを中断（実行は{done}株）', '中断', { tone: 'neg', on: (x, k) => { const c = CO(x, k); if (c) k.v.done = x.ops.buyback(c, Number(k.v.lim) * 0.2); }, cfx: { shock: -0.05 } }),
    ],
  }),
  defS(14, '公募増資', {
    mode: 'corp', bw: 0.6,
    bg: '成長企業が大型の投資を計画しています。', test: 'tests/themes_s.test.ts S14（新株で希薄化・新工場の稼働／遅延・→S13）',
    elig: (x) => cos(x, (c) => c.growth > 0.06 || hasInd(c, ['bank'])),
    st: [
      st('a', '確定', [10, 20], '{co}が公募増資を発表、発行済株式の{pct}%の新株を発行', { on: (x, k) => { const c = CO(x, k)!; const pct = 5 + Math.floor(x.r() * 10); k.v.pct = pct; x.ops.issue(c, c.shares * pct / 100, c.price * 0.95); }, cfx: { shock: -0.04 }, nx: [go('ok', 0.6), go('ng', 0.4)] }),
      fin('ok', [100, 160], '{co}の増資で得た資金の投資が実を結び、利益の成長へ', '投資の成果', { tone: 'pos', cfx: { growth: 0.04, margin: 0.01 }, sp: [{ th: 'S13', p: 0.3, lag: [60, 120], if: (x, k) => ((CO(x, k)?.cash ?? 0) > (CO(x, k)?.revenue ?? 1) * 0.2) }] }),
      fin('ng', [100, 160], '{co}の投資の成果が遅れ、資金の負担が続く', '成果の遅れ', { tone: 'neg', cfx: { margin: -0.02 } }),
    ],
  }),
  defS(15, '株式分割', {
    mode: 'corp', ext: ['corp_s_split'], extP: 0.6, bw: 0.6,
    bg: '株価が高くなり、最低購入額が上がっています。分割だけでは資産額は変わりません。', test: 'tests/themes_s.test.ts S15（100株×3,000円→300株×1,000円・平均取得800円）',
    elig: (x) => cos(x, (c) => c.price * lotOf(c) > 8000 || c.price > 8000),
    st: [
      st('a', '確定', [10, 20], '{co}が1株を{n}株に分割すると発表（基準日まで{d}日）', { on: (x, k) => { k.v.n = (CO(x, k)!.price > 20000 ? 5 : 3); k.v.d = 15; }, cfx: { flow: 0.003 }, nx: [go('b', 1, coAct)] }),
      fin('b', [20, 40], '{co}の株式分割を実施（1株→{n}株）', '分割の実施', { on: (x, k) => { x.ops.split(CO(x, k)!, Number(k.v.n)); } }),
    ],
  }),
  defS(16, '株式併合', {
    mode: 'corp', bw: 0.5,
    bg: '株価の低い企業が上場を維持するため、株式の併合を発表しました。端株は基準価格で精算します。', test: 'tests/themes_s.test.ts S16（端株の精算・注文の取消）',
    elig: (x) => cos(x, (c) => c.price < 300),
    st: [
      st('a', '確定', [10, 20], '{co}が{n}株を1株に併合すると発表（{n}株未満の端株は現金で精算）', { on: (x, k) => { k.v.n = CO(x, k)!.price < 100 ? 10 : 5; }, nx: [go('b', 1, coAct)] }),
      st('b', '確定', [40, 80], '{co}の株式併合を実施（{n}株→1株）', { on: (x, k) => { x.ops.reverseSplit(CO(x, k)!, Number(k.v.n)); }, nx: [go('ok', 0.5), go('ng', 0.5)] }),
      fin('ok', [40, 80], '{co}の再建が進む', '再建の進展', { tone: 'pos', cfx: { margin: 0.03 } }),
      fin('ng', [40, 80], '{co}の再建は進まず', '再建の停滞', { tone: 'neg', cfx: { margin: -0.02 } }),
    ],
  }),
  defS(17, '特別配当', {
    mode: 'corp', ext: ['corp_s_div_up'], extP: 0.15, bw: 0.6,
    bg: '主力でない事業の売却益が出ました。一時的な配当で、翌期の予想配当には加えません。', test: 'tests/themes_s.test.ts S17（権利落ち・恒久加算しない）',
    elig: (x) => cos(x, (c) => !!c.dv && (c.cash ?? 0) > c.revenue * 0.12),
    st: [
      st('a', '確定', [5, 10], '{co}が事業売却益で1株{sp}の特別配当（次の配当に上乗せ）', { on: (x, k) => { const c = CO(x, k)!; const per = Math.max(0.01, (c.price / x.ops.fxOf(c)) * (0.02 + x.r() * 0.03)); k.v.sp = `${per.toFixed(2)}（現地通貨）`; x.ops.specialDiv(c, per); }, cfx: { flow: 0.004, cash: -0.03 }, nx: [go('b', 1)] }),
      fin('b', [60, 100], '{co}の特別配当の権利落ちと支払い（年間配当の予想は変わらず）', '一時配当', {}),
    ],
  }),
  defS(18, '連続増配の終焉', {
    mode: 'corp', ext: ['corp_s_div_dn'], extP: 0.3, bw: 0.6,
    bg: '配当の負担が利益を上回っています。', test: 'tests/themes_s.test.ts S18',
    elig: (x) => cos(x, (c) => (c.dv?.streak ?? 0) >= 5 && c.margin < 0.06),
    st: [
      st('a', '初報', [15, 30], '{co}が減配を発表、連続増配が途切れる', { on: (x, k) => { const c = CO(x, k); if (c?.dv) { c.dv.dps *= 0.7; c.dv.streak = 0; c.dv.cuts++; } }, cfx: { flow: -0.006, shock: -0.06 }, nx: [go('ok', 0.5), go('ng', 0.5)] }),
      fin('ok', [60, 120], '{co}の資金繰りが改善し、市場が再評価', '再評価', { tone: 'pos', cfx: { margin: 0.02, shock: 0.04 } }),
      fin('ng', [60, 120], '利回り目的の売りが続き、{co}は割安なまま', '売りが続く', { tone: 'neg', cfx: { flow: -0.003 } }),
    ],
  }),
  defS(19, '指数への新規採用', {
    mode: 'sched', bw: 0,
    bg: '時価総額と流動性の順位が上がり、主要指数（MERIDIAN コア30）の定期見直しで採用されます。', test: 'tests/themes_s.test.ts S19（予告→組入日→反動）',
    elig: (x) => (x.s.th?.idx.add ?? []).map((id) => ({ co: id })),
    st: [
      st('a', '確定', [12, 15], '{co}が主要指数に採用へ、組入日に向けて先回りの買い', { cfx: { flow: 0.004 }, nx: [go('b', 1)] }),
      st('b', '続報', [2, 4], '{co}の主要指数への組入日、連動資金の買い', { cfx: { flow: 0.01 }, nx: [go('c', 1)] }),
      fin('c', [10, 20], '{co}の組入れが一巡し、反動で株価が調整', '反動', { cfx: { flow: -0.004 } }),
    ],
  }),
  defS(20, '指数からの除外', {
    mode: 'sched', bw: 0,
    bg: '定期見直しで順位が下がり、主要指数から外れます。', test: 'tests/themes_s.test.ts S20',
    elig: (x) => (x.s.th?.idx.del ?? []).map((id) => ({ co: id })),
    st: [
      st('a', '確定', [12, 15], '{co}が主要指数から除外へ、売り需要が集中', { cfx: { flow: -0.005 }, nx: [go('b', 1)] }),
      fin('b', [30, 60], '{co}の除外による売りが一巡、業績しだいで回復へ', '売り一巡', { cfx: { flow: 0.002 } }),
    ],
  }),
  defS(21, '大株主の売却解禁', {
    mode: 'sched', bw: 0,
    bg: '上場から一定の期間が過ぎ、上場前からの大株主が株を売れるようになります。', test: 'tests/themes_s.test.ts S21（→S11）',
    elig: (x) => cos(x, (c) => c.listedDay !== undefined && x.day - c.listedDay > 40 && x.day - c.listedDay < 200),
    st: [
      st('a', '確定', [8, 12], '{co}の上場前からの大株主の売却制限が{d}日後に解除（売却可能な株は発行済の約{pct}%）', { on: (x, k) => { k.v.d = 10; k.v.pct = 10 + Math.floor(x.r() * 20); }, cfx: { flow: -0.002 }, nx: [go('sell', 0.5), go('hold', 0.5)] }),
      fin('sell', [20, 40], '{co}の大株主が実際に売却、需給が悪化', '実売却', { tone: 'neg', cfx: { flow: -0.006, shock: -0.05 }, sp: [{ th: 'S11', p: 0.4, lag: [20, 60], if: (x, k) => { const c = CO(x, k); return !!c && cheap(x, c); } }] }),
      fin('hold', [20, 40], '{co}の大株主は保有を続け、安心感', '継続保有', { tone: 'pos', cfx: { flow: 0.003 } }),
    ],
  }),
  defS(22, '公開買付け競争', {
    mode: 'corp', ext: ['corp_m_ma'], extP: 0.2, imp: 3, bw: 0.4,
    bg: '買収の候補に、別の買い手が名乗りを上げました。', test: 'tests/themes_s.test.ts S22（応募の拘束1回・撤回／不成立で解除）',
    elig: (x) => cos(x, (c) => cheap(x, c) && capOf(c) < 5000e8 && !busy(x, c, ['S23', 'S36'])),
    st: [
      st('a', '確定', [6, 10], '{bidder}が{co}に1株{p1}円の公開買付け（TOB）', { on: (x, k) => { const c = CO(x, k)!; const p1 = r10(c.price * (1.25 + x.r() * 0.15)); k.v.p1 = p1; k.v.bidder = 'ブルーオーシャン・キャピタル'; x.ops.tender(c, 'tob', p1, 60, String(k.v.bidder)); }, nx: [go('b', 0.7, coOk), go('ng', 0.3, coOk)] }),
      st('b', '続報', [10, 14], '対抗の買い手が{co}に1株{p2}円を提示、買付け競争に', {
        on: (x, k) => { const c = CO(x, k)!; const p2 = r10(Number(k.v.p1) * (1.08 + x.r() * 0.1)); k.v.p2 = p2; if (c.action) { c.action.price = p2; c.action.acquirer = '北辰パートナーズ'; c.pendingShock += Math.log(p2 / Number(k.v.p1)); } },
        ask: { title: '{co}の公開買付け：応募するか', why: '{co}に2つの買い手が公開買付けをしています。応募すると保有株は成立か不成立が決まるまで売れなくなります（拘束）', impact: '成立すれば買付価格で現金化されます（応募しなくても成立後は同じ価格で精算されます）。不成立なら拘束は解除され、株価は下がりやすくなります', dflt: 'hold', days: 10,
          ch: [{ id: 'apply', label: '応募する（株を拘束）', pros: ['成立時に確実に買付価格で売れる'], cons: ['結果が出るまで売れない'] }, { id: 'hold', label: '保留する', pros: ['市場でいつでも売れる'], cons: ['不成立なら株価が下がるおそれ'] }] },
        nx: [go('win', 0.7, coOk), go('ng', 0.3, coOk)] }),
      fin('win', [3, 6], '{co}の公開買付けが成立、買付価格で上場廃止へ', '成立', { tone: 'pos', on: (x, k) => { const c = CO(x, k); if (c?.action) c.action.endDay = x.day + 3; x.ops.releaseTender(c!, k); } }),
      fin('ng', [5, 10], '{co}の公開買付けが不成立、応募株の拘束を解除', '不成立', { tone: 'neg', on: (x, k) => { const c = CO(x, k); if (c) x.ops.withdraw(c, k); } }),
    ],
    onAsk: (x, k, ch) => { if (ch !== 'apply') return; const c = CO(x, k); if (!c) return { ok: false, text: '銘柄がありません', tone: 'neg' }; const q = x.ops.tenderApply(c, k); return { ok: true, text: q > 0 ? `${q.toLocaleString()}株を応募しました（結果が出るまで売れません）` : '応募できる株がありません', tone: 'neu' }; },
  }),
  defS(23, '経営陣による非公開化', {
    mode: 'corp', ext: [], bw: 0.4,
    bg: '割安で安定した黒字の企業で、経営陣が株式の買い取りを提案しました。', test: 'tests/themes_s.test.ts S23（成立で精算・否決で独立継続）',
    elig: (x) => cos(x, (c) => cheap(x, c) && c.margin > 0.06 && capOf(c) < 2000e8 && !busy(x, c, ['S22', 'S36'])),
    st: [
      st('a', '確定', [12, 18], '{co}の経営陣が1株{p}円で株式の非公開化（MBO）を提案、株主総会で賛否', {
        on: (x, k) => { const c = CO(x, k)!; const p = r10(c.price * (1.2 + x.r() * 0.15)); k.v.p = p; x.ops.tender(c, 'mbo', p, 60, `${c.name}経営陣`); },
        ask: { title: '{co}の非公開化（MBO）に賛成するか', why: '{co}の経営陣が1株{p}円で全株式を買い取り、上場をやめる提案です', impact: '成立すると保有株は1株{p}円で現金化されます。否決されると上場を続け、株価は下がりやすくなります', dflt: 'none', days: 12,
          ch: [{ id: 'yes', label: '賛成', pros: ['買付価格で現金化'], cons: ['将来の値上がりは得られない'] }, { id: 'no', label: '反対', pros: ['上場を続けて将来に期待'], cons: ['否決なら株価が下がるおそれ'] }, { id: 'none', label: '棄権', pros: [], cons: [] }] },
        nx: [go('ok', 0.65, coOk), go('ng', 0.35, coOk)] }),
      fin('ok', [3, 6], '{co}の非公開化が成立、1株{p}円で上場廃止へ', '成立', { on: (x, k) => { const c = CO(x, k); if (c?.action) c.action.endDay = x.day + 3; } }),
      fin('ng', [10, 20], '{co}の非公開化は否決、独立を続ける', '否決', { tone: 'neg', on: (x, k) => { const c = CO(x, k); if (c) x.ops.withdraw(c, k); } }),
    ],
  }),
  defS(24, '物言う株主の参入', {
    mode: 'corp', ext: ['corp_s_activist'], extP: 0.5, bw: 0.6,
    bg: '現金が多く、資本の効率が低い企業です。', test: 'tests/themes_s.test.ts S24（総会の結果で配当方針と設備投資）',
    elig: (x) => cos(x, (c) => (c.cash ?? 0) > c.revenue * 0.2 && c.margin < 0.1),
    st: [
      st('a', '初報', [20, 30], '物言う株主が{co}株を取得、株主還元の強化を要求', {
        cfx: { flow: 0.004, shock: 0.04 },
        ask: { title: '{co}の株主総会：還元強化か再投資か', why: '物言う株主が還元の強化を求め、会社側は事業への再投資を主張しています', impact: '還元強化は配当が増え、再投資は将来の成長につながります（結果は他の株主の票しだい）', dflt: 'none', days: 15,
          ch: [{ id: 'ret', label: '還元強化に賛成', pros: ['配当・自社株買いが増える'], cons: ['成長投資が減る'] }, { id: 'inv', label: '会社案（再投資）に賛成', pros: ['将来の成長'], cons: ['当面の還元は増えない'] }, { id: 'none', label: '棄権', pros: [], cons: [] }] },
        nx: [go('ret', 1, (x, k) => vote2(x, k, 'ret', 'inv', 0.5) === 'ret'), go('inv', 1)] }),
      fin('ret', [80, 140], '{co}の総会で還元強化が可決、配当を増やし設備投資を抑える', '還元強化', { tone: 'pos', on: (x, k) => { const c = CO(x, k); if (c?.dv) c.dv.dps *= 1.3; }, cfx: { growth: -0.015, cash: -0.05 } }),
      fin('inv', [80, 140], '{co}の総会で会社案が可決、再投資を続ける', '再投資', { cfx: { growth: 0.02 } }),
    ],
  }),
  defS(25, '主力特許の期限切れ', {
    mode: 'sched', bw: 0.6, pre: true,
    bg: '利益率の高い製品の独占期間の終わりが近づいています。', test: 'tests/themes_s.test.ts S25',
    elig: (x) => cos(x, (c) => hasInd(c, ['pharma', 'biotech', 'chipdesign', 'software']) && c.margin > 0.15),
    st: [
      st('a', '確定', [40, 60], '{co}の主力製品の特許が期限切れに、競合の参入へ', { cfx: { shock: -0.04 }, nx: [go('b', 1)] }),
      st('b', '続報', [40, 80], '競合の参入で{co}の利益率が低下', { cfx: { margin: -0.05 }, nx: [go('ok', 0.45), go('ng', 0.55)] }),
      fin('ok', [60, 120], '{co}の後継製品が成功し、減益が和らぐ', '後継製品の成功', { tone: 'pos', cfx: { margin: 0.03, growth: 0.02 } }),
      fin('ng', [60, 120], '{co}の後継製品は振るわず', '後継製品の不振', { tone: 'neg', cfx: { growth: -0.02 } }),
    ],
  }),
  defS(26, '独占供給契約', {
    mode: 'corp', ext: ['corp_s_contract', 'corp_d_award'], extP: 0.15, bw: 0.6,
    bg: '大口の顧客が、部品や製品の調達先を一社にまとめます。', test: 'tests/themes_s.test.ts S26（受注先と競合・→S01/S27/S90）',
    elig: (x) => coPairs(x, (c) => c.growth > -0.05),
    st: [
      st('a', '確定', [40, 70], '{co}が大口顧客と独占供給契約、競合の{co2}は受注を失う（契約は売上の計上より先）', { cfx: [{ rev: 0.05, growth: 0.03, shock: 0.06 }, { to: 'co2', rev: -0.03, shock: -0.04 }], sp: [{ th: 'S01', p: 0.3, lag: [10, 30], if: (x, k) => capOf(CO(x, k)!) < 400e8 }, { th: 'S90', p: 0.3, lag: [80, 160] }], nx: [go('ok', 0.65), go('ng', 0.35)] }),
      fin('ok', [120, 200], '{co}の供給が順調、売上が伸びる', '順調', { tone: 'pos', cfx: { rev: 0.04 } }),
      fin('ng', [40, 80], '顧客への依存が裏目に、{co}の契約が打ち切りの危機', '依存のリスク', { tone: 'neg', sp: [{ th: 'S27', p: 0.7, lag: [5, 20] }] }),
    ],
  }),
  defS(27, '最大顧客の離脱', {
    mode: 'follow', bw: 0.5, ext: [],
    bg: '最大の顧客が内製に切り替えるか、経営破綻しました。', test: 'tests/themes_s.test.ts S27',
    elig: (x) => cos(x, (c) => hasInd(c, ['chipdesign', 'foundry', 'semiequip', 'auto', 'logistics', 'software', 'space', 'aero', 'pharma'])),
    st: [
      st('a', '初報', [30, 60], '{co}の最大顧客が取引を終了、受注が減り設備が余る', { cfx: { rev: -0.1, margin: -0.03, shock: -0.1 }, nx: [go('ok', 0.45), go('ng', 0.55)] }),
      fin('ok', [60, 120], '{co}が新しい顧客を確保', '代替顧客の確保', { tone: 'pos', cfx: { rev: 0.05 } }),
      fin('ng', [40, 80], '{co}が余った設備の減損を計上', '減損', { tone: 'neg', cfx: { eq: -0.1, margin: -0.01 } }),
    ],
  }),
  defS(28, 'リコール', {
    mode: 'follow', ext: ['corp_s_recall'], extP: 0.4, bw: 0.6,
    bg: '急に売れた製品に不具合の報告があります。', test: 'tests/themes_s.test.ts S28',
    elig: (x) => cos(x, (c) => hasInd(c, ['auto', 'ev', 'foodmfg', 'beverage', 'pharma', 'retail', 'robotics'])),
    st: [
      st('a', '初報', [10, 20], '{co}が製品の回収を発表、回収費用を計上', { cfx: { cash: -0.02, margin: -0.02, shock: -0.06 }, nx: [go('ok', 0.6), go('ng', 0.4)] }),
      fin('ok', [40, 80], '{co}の早い対応で信頼が回復', '信頼回復', { tone: 'pos', cfx: { margin: 0.015 } }),
      fin('ng', [40, 80], '{co}の回収が拡大、競合にシェアが移る', '回収の拡大', { tone: 'neg', cfx: [{ rev: -0.06, cash: -0.02 }, { to: 'peers', rev: 0.01 }] }),
    ],
  }),
  defS(29, '工場の歩留まり改善', {
    mode: 'draw', bw: 0.6,
    bg: '量産を始めた後、品質の改善が進んでいます。', test: 'tests/themes_s.test.ts S29（S91 からの連鎖は品質改善に成功したときだけ）',
    elig: (x) => cos(x, (c) => hasInd(c, ['foundry', 'memory', 'auto', 'ev', 'robotics', 'foodmfg', 'semiequip'])),
    st: [
      st('a', '初報', [30, 60], '{co}の工場の歩留まりが改善、原価が下がる', { cfx: { margin: 0.02 }, nx: [go('px', 0.5), go('mg', 0.5)] }),
      fin('px', [60, 120], '{co}が値下げでシェアを拡大', '値下げでシェア拡大', { tone: 'pos', cfx: { rev: 0.05, margin: -0.01 } }),
      fin('mg', [60, 120], '{co}が価格を据え置き、利益率が改善', '利益率の改善', { tone: 'pos', cfx: { margin: 0.02 } }),
    ],
  }),
  defS(30, '新工場の稼働延期', {
    mode: 'follow', ext: ['corp_s_plant'], extP: 0.3, bw: 0.5,
    bg: '設備投資の途中で、資材高や電力不足が起きています。', test: 'tests/themes_s.test.ts S30（W15・W83 から・→S32/S86）',
    elig: (x) => cos(x, (c) => hasInd(c, ['foundry', 'memory', 'datacenter', 'auto', 'ev', 'chipdesign', 'semiequip', 'construction', 'power', 'robotics'])),
    st: [
      st('a', '初報', [30, 50], '{co}の新工場の稼働が延期、売上の計上が後ろにずれ追加費用', { cfx: { rev: -0.03, cash: -0.02, shock: -0.05 }, sp: [{ th: 'S32', p: 0.55, lag: [5, 15] }, { th: 'S86', p: 0.35, lag: [10, 30] }], nx: [go('ok', 0.5), go('ng', 0.5)] }),
      fin('ok', [60, 100], '{co}が他の工場で代替生産、損失は小さく', '代替生産で緩和', { tone: 'pos', cfx: { rev: 0.02 } }),
      fin('ng', [60, 100], '{co}の新工場はさらに遅れる', 'さらに遅延', { tone: 'neg', cfx: { margin: -0.02 } }),
    ],
  }),
  defS(31, '受注残の落とし穴', {
    mode: 'follow', bw: 0.5,
    bg: '受注が急に増える一方で、原価も上がっています。', test: 'tests/themes_s.test.ts S31（W13 から・→W14）',
    elig: (x) => cos(x, (c) => hasInd(c, ['construction', 'shipping', 'logistics', 'aero', 'defense', 'robotics', 'semiequip'])),
    st: [
      st('a', '初報', [30, 60], '{co}の固定価格の受注が原価高で赤字に', { cfx: { margin: -0.04, shock: -0.06 }, sp: [{ th: 'W14', p: 0.3, lag: [40, 100] }], nx: [go('ok', 0.5), go('ng', 0.5)] }),
      fin('ok', [60, 100], '{co}が顧客と価格の再交渉に成功', '再交渉成功', { tone: 'pos', cfx: { margin: 0.03 } }),
      fin('ng', [60, 100], '{co}の価格の再交渉が失敗、次の期も赤字の受注が残る', '再交渉失敗', { tone: 'neg', cfx: { margin: -0.02 } }),
    ],
  }),
  defS(32, '決算前の期待過熱', {
    mode: 'follow', bw: 0.5, ext: ['corp_d_beat'], extP: 0.3,
    bg: '好決算の予想で株価が先に上がっています。', test: 'tests/themes_s.test.ts S32（予想を引き上げ→実際の決算で答え合わせ）',
    elig: (x) => cos(x, (c) => c.earningsDay - x.day >= 8 && c.earningsDay - x.day <= 40),
    st: [
      st('a', '噂', [3, 6], '{co}の決算に期待が過熱、市場予想が引き上げ', { on: (x, k) => { const c = CO(x, k)!; k.v.ed = c.earningsDay; }, cfx: { flow: 0.006, shock: 0.04 }, nx: [go('b', 1)] }),
      st('b', '続報', [5, 40], '{co}の決算発表を待つ（予想は実績より高めに設定）', { on: (x, k) => { const c = CO(x, k)!; if (c.consensusEps !== undefined) c.consensusEps *= 1.08; k.until = Math.max(x.day + 1, c.earningsDay + 1); }, nx: [go('miss', 1, (x, k) => lastSurp(x, k) < 0), go('beat', 1)] }),
      fin('miss', [10, 20], '{co}は増益でも予想に届かず失望売り', '予想未達', { tone: 'neg', cfx: { flow: -0.004 } }),
      fin('beat', [10, 20], '{co}が予想を超え、見通しを上方修正', '予想超過', { tone: 'pos', cfx: { growth: 0.01 } }),
    ],
  }),
  defS(33, '黒字倒産の危機', {
    bw: 0.5,
    bg: '利益は黒字なのに、売掛金の回収が遅れて手元の現金が足りません。', test: 'tests/themes_s.test.ts S33（実際の現金で判定）',
    elig: (x) => cos(x, (c) => c.margin > 0 && (c.cash ?? c.revenue) < c.revenue * 0.06 && c.health <= 3),
    st: [
      st('a', '初報', [10, 20], '{co}の資金繰りが悪化、売掛金の回収遅れで現金が不足', { cfx: { shock: -0.08 }, nx: [go('ok', 1, (x, k) => (CO(x, k)?.health ?? 0) >= 2 && x.r() < 0.75), go('ng', 1)] }),
      fin('ok', [30, 60], '{co}が銀行からつなぎ融資を受け、危機を回避', 'つなぎ融資', { tone: 'pos', cfx: { cash: 0.05, debt: 0.05 } }),
      fin('ng', [5, 10], '{co}が支払い不能に、経営破綻', '支払い不能', { tone: 'neg', on: (x, k) => { const c = CO(x, k); if (c && !c.action) x.ops.bankrupt(c); } }),
    ],
  }),
  defS(34, '社債の格下げ', {
    bw: 0.6,
    bg: '債務の多い企業の借換えの時期に、金利が上がっています。', test: 'tests/themes_s.test.ts S34',
    elig: (x) => cos(x, (c) => (c.debt ?? 0) > c.revenue * 0.5),
    st: [
      st('a', '初報', [20, 40], '{co}の社債が格下げ、資金調達の費用が増える', { cfx: { margin: -0.01, shock: -0.05 }, nx: [go('ok', 0.5), go('ng', 0.5)] }),
      fin('ok', [60, 100], '{co}が資産を売って信用を回復', '資産売却で回復', { tone: 'pos', cfx: { debt: -0.1, rev: -0.03 } }),
      fin('ng', [40, 80], '{co}の社債がさらに格下げ', '追加格下げ', { tone: 'neg', cfx: { margin: -0.01, shock: -0.05 }, on: (x, k) => { const c = CO(x, k); if (c) c.health = Math.max(1, c.health - 1); } }),
    ],
  }),
  defS(35, '為替予約の期限切れ', {
    mode: 'sched', bw: 0.5,
    bg: '為替が急に動いたとき、輸出入企業の為替予約の期限が切れました。輸出型と輸入型で向きが逆になります。', test: 'tests/themes_s.test.ts S35',
    elig: (x) => cos(x, (c) => hasInd(c, ['auto', 'semiequip', 'retail', 'foodmfg', 'beverage', 'robotics'])),
    st: [
      st('a', '確定', [20, 40], '{co}の為替予約が期限切れ、次の決算に為替の差が遅れて出る', { on: (x, k) => { const c = CO(x, k)!; k.v.exp = hasInd(c, ['auto', 'semiequip', 'robotics']) ? 1 : -1; const h = x.w.countries.find((y) => y.id === 'mizuho'); k.v.fx = h ? Math.sign(Math.log(h.fx / h.fxPrev)) || 1 : 1; }, nx: [go('b', 1)] }),
      fin('b', [40, 60], '{co}の決算に為替の影響', '為替の影響', { on: (x, k) => { const c = CO(x, k); if (c) x.ops.tweak(c, { margin: 0.015 * Number(k.v.exp) * -Number(k.v.fx) }); } }),
    ],
  }),
  defS(36, '親子上場の解消', {
    mode: 'corp', bw: 0.4,
    bg: '親会社と上場子会社の利害がぶつかっています。', test: 'tests/themes_s.test.ts S36（株式交換・現金買収）',
    elig: (x) => coPairs(x, (c) => capOf(c) < 3000e8 && !busy(x, c, ['S22', 'S23']), (a, b) => a.sector === b.sector && capOf(b) > capOf(a) * 3),
    st: [
      st('a', '確定', [10, 15], '{co2}が子会社の{co}を完全子会社にすると発表', { on: (x, k) => { const c = CO(x, k)!, p = CO2(x, k)!; tcOf(c).par = p.id; }, nx: [go('ex', 0.5, both), go('cash', 0.5, both)] }),
      fin('ex', [12, 18], '{co}株1株に{co2}株{ratio}株を割り当てる株式交換（少数株主の対価）', '株式交換', { on: (x, k) => { const c = CO(x, k)!, p = CO2(x, k)!; const ratio = (c.price * (1.15 + x.r() * 0.1)) / p.price; k.v.ratio = Math.round(ratio * 1000) / 1000; x.ops.exchange(c, p, ratio, 12); } }),
      fin('cash', [12, 18], '{co2}が{co}株を1株{p}円で現金買収', '現金買収', { on: (x, k) => { const c = CO(x, k)!; const p = r10(c.price * (1.2 + x.r() * 0.1)); k.v.p = p; x.ops.tender(c, 'tob', p, 12, CO2(x, k)!.name); } }),
    ],
  }),
  defS(37, '監査意見の保留', {
    bw: 0.4,
    bg: '決算の発表が遅れています。', test: 'tests/themes_s.test.ts S37（→S06）',
    elig: (x) => cos(x, (c) => c.health <= 3 && c.earningsDay - x.day < 10 && c.earningsDay >= x.day),
    st: [
      st('a', '初報', [15, 25], '{co}の監査法人が意見を保留、決算の発表が延期', { on: (x, k) => { const c = CO(x, k)!; c.earningsDay += 20; }, cfx: { shock: -0.08, flow: -0.003 }, nx: [go('ok', 0.6), go('ng', 0.4)] }),
      fin('ok', [10, 20], '{co}に適正意見、決算を発表', '適正意見', { tone: 'pos', cfx: { shock: 0.05 } }),
      fin('ng', [5, 10], '{co}の不正の証拠が見つかる', '不正の発覚', { tone: 'neg', sp: [{ th: 'S06', p: 1, lag: [1, 3] }] }),
    ],
  }),
  defS(38, '人材流出と新興企業の台頭', {
    bw: 0.5,
    bg: '研究開発企業で、報酬の差が開いています。', test: 'tests/themes_s.test.ts S38',
    elig: (x) => coPairs(x, (c) => hasInd(c, ['ai', 'chipdesign', 'software', 'biotech', 'pharma']), (a, b) => a.sector === b.sector && capOf(b) < capOf(a)),
    st: [
      st('a', '初報', [30, 60], '{co}の研究者が{co2}へ相次ぎ移籍', { cfx: [{ growth: -0.01 }, { to: 'co2', growth: 0.02, shock: 0.04 }], nx: [go('keep', 0.5), go('lose', 0.5)] }),
      fin('keep', [60, 100], '{co}が報酬を上げて人材を引き留め、人件費は増える', '引き留め', { cfx: { margin: -0.015 } }),
      fin('lose', [60, 100], '{co}の開発が遅れ、{co2}が新製品を投入', '開発の遅れ', { tone: 'neg', cfx: [{ growth: -0.02 }, { to: 'co2', rev: 0.05 }] }),
    ],
  }),
  defS(39, '競合倒産の余波', {
    mode: 'follow', ext: ['corp_m_default', 'corp_l_bankruptcy'], extP: 0.4, bw: 0,
    bg: '同じ業種の企業の破綻が確定しました。', test: 'tests/themes_s.test.ts S39（実際に破綻したときだけ・S10 と排他）',
    elig: (x) => cos(x, (c) => capOf(c) > 100e8),
    st: [
      st('a', '初報', [20, 40], '競合の破綻で{co}が顧客を引き継ぐ、取引先には売掛金の損失', { cfx: [{ rev: 0.04, shock: 0.05 }, { to: 'peers', cash: -0.005 }], nx: [go('b', 1)] }),
      fin('b', [40, 80], '{co}が引き継いだ顧客の取り込みを進める', '顧客の引継ぎ', { tone: 'pos', cfx: { growth: 0.01 } }),
    ],
  }),
  defS(40, '大型ファンドの解約売り', {
    mode: 'follow', ext: ['fin_d_flow_out', 'global_selloff', 'fin_m_stock_slide'], extP: 0.25, bw: 0.5,
    bg: '同じ銘柄群に資金が集まり、市場が急に下がっています。', test: 'tests/themes_s.test.ts S40（S03 から・優良株にも波及）',
    elig: (x) => cos(x, (c) => capOf(c) > 2000e8 && c.health >= 4),
    st: [
      st('a', '初報', [5, 12], '大型ファンドの解約で換金売り、優良株の{co}にも売りが波及', { on: (x) => { const big = x.listed().filter((c) => homeCo(c)).sort((a, b) => capOf(b) - capOf(a)).slice(0, 10); for (const c of big) x.ops.flow(c, -0.006); }, cfx: { flow: -0.004 }, nx: [go('ok', 0.6), go('ng', 0.4)] }),
      fin('ok', [10, 20], '資金流出が収まり、{co}など優良株の割安が修正される', '割安修正', { tone: 'pos', cfx: { flow: 0.004 } }),
      fin('ng', [20, 40], '資金流出が続き、市場の流動性が悪化', '流動性の悪化', { tone: 'neg', cfx: { flow: -0.003 } }),
    ],
  }),
  defS(41, '株主割当増資', {
    mode: 'corp', bw: 0.5,
    bg: '設備の資金が必要な企業が、既存の株主に新株を買う権利を割り当てます。行使した分だけ払込みと株の受け取りがあり、失効した分に請求はありません。', test: 'tests/themes_s.test.ts S41（100株・5株につき1株・800円：全行使で120株と現金16,000円減／失効で100株・支払ゼロ）',
    elig: (x) => cos(x, (c) => c.growth > 0.03 && c.price > 200),
    st: [
      st('a', '確定', [8, 12], '{co}が株主割当増資：{per}株につき1株を{px}円で（基準日まで{d}日）', { on: (x, k) => { const c = CO(x, k)!; k.v.per = 5; k.v.px = r10(c.price * 0.8); k.v.d = 10; }, nx: [go('rec', 1, coOk)] }),
      st('rec', '確定', [10, 14], '{co}の割当の基準日：権利を確定（あなたの権利 {mine}株分）', {
        on: (x, k) => { const c = CO(x, k)!; const r = x.ops.rightsRecord(c, Number(k.v.per), Number(k.v.px), 0.85); k.v.mine = r.mine; x.s.th!.stat.rights++; },
        ask: { title: '{co}の株主割当：権利を行使するか', why: '{co}の株主割当で、{per}株につき1株を{px}円で買う権利（{mine}株分）を受け取りました', impact: '行使すると払込みの現金が減り、同じ数の株が増えます。行使しないと権利は失効し、請求はありません（株価は権利落ちで下がっています）', dflt: 'skip', days: 10,
          need: (x, k) => Number(k.v.mine) > 0,
          ch: [{ id: 'all', label: 'すべて行使する', pros: ['理論価格より安く株を増やせる'], cons: ['払込みの現金が必要'] }, { id: 'skip', label: '行使しない（失効）', pros: ['現金を使わない'], cons: ['持株比率が下がる'] }] },
        nx: [go('pay', 1)] }),
      fin('pay', [5, 10], '{co}の株主割当増資の払込み（行使 {ex}株）', '払込み', { on: (x, k) => { const c = CO(x, k); const q = k.v.ch === 'all' ? Number(k.v.mine) : 0; k.v.ex = 0; if (c && q > 0) { if (x.ops.rightsExercise(c, q, Number(k.v.px))) k.v.ex = q; else x.ops.notify(`${c.name}の株主割当：現金が足りず、権利は失効しました`, 'neg', c.id); } } }),
    ],
  }),
  defS(42, '転換社債の株式転換', {
    mode: 'corp', bw: 0.5,
    bg: '企業が転換社債を発行し、転換できる期間に入ります。NPC の債権者が株に転換すると負債が減り、株式が希薄化します。', test: 'tests/themes_s.test.ts S42（発行の入口・転換・満期償還）',
    elig: (x) => cos(x, (c) => c.growth > 0.05 && capOf(c) > 300e8),
    st: [
      st('a', '確定', [40, 80], '{co}が転換社債を発行（転換価格{cp}円・額面合計は売上高の{pct}%）', { on: (x, k) => { const c = CO(x, k)!; const pct = 5 + Math.floor(x.r() * 6); const amt = c.revenue * pct / 100; k.v.pct = pct; k.v.cp = r10(c.price * 1.15); tcOf(c).cb = (c.tc?.cb ?? 0) + amt; k.v.amt = amt; c.debt = (c.debt ?? 0) + amt; c.cash = (c.cash ?? 0) + amt; }, nx: [go('cv', 1)] }),
      st('cv', '続報', [60, 120], '{co}の転換社債が転換できる期間に（株価 {px}円・転換価格 {cp}円）', { on: (x, k) => { k.v.px = Math.round(CO(x, k)?.price ?? 0); }, nx: [go('conv', 1, (x, k) => (CO(x, k)?.price ?? 0) > Number(k.v.cp)), go('red', 1)] }),
      fin('conv', [10, 20], '{co}の転換社債の多くが株式に転換、負債が減り株式が希薄化', '株式転換', { on: (x, k) => { const c = CO(x, k)!; const amt = Number(k.v.amt) * 0.9; const sh = amt / Number(k.v.cp); x.ops.issue(c, sh, Number(k.v.cp), { cash: false }); c.debt = Math.max(0, (c.debt ?? 0) - amt); if (c.tc) c.tc.cb = Math.max(0, (c.tc.cb ?? 0) - amt); c.equity = (c.equity ?? 0) + amt; k.v.left = Math.round(Number(k.v.amt) * 0.1); repay(c, Number(k.v.left)); } }),
      fin('red', [10, 20], '{co}の株価が転換価格を下回り、転換社債は満期に現金で償還', '満期償還', { on: (x, k) => { const c = CO(x, k)!; repay(c, Number(k.v.amt)); } }),
    ],
  }),
  defS(43, '従業員向け株式報酬の権利確定', {
    mode: 'sched', bw: 0.5,
    bg: '株式報酬の契約の勤務期間と業績の条件を判定します。自己株を使う分と新株を発行する分を分けて数えます。', test: 'tests/themes_s.test.ts S43',
    elig: (x) => cos(x, (c) => hasInd(c, ['ai', 'software', 'chipdesign', 'biotech', 'cloud'])),
    st: [
      st('a', '確定', [40, 80], '{co}の従業員向け株式報酬の権利確定日が近づく（業績の条件つき）', { on: (x, k) => { const c = CO(x, k)!; k.v.n = Math.round(c.shares * 0.005); k.v.m0 = c.margin; }, nx: [go('ok', 1, (x, k) => (CO(x, k)?.margin ?? 0) >= Number(k.v.m0) - 0.02), go('ng', 1)] }),
      fin('ok', [10, 20], '{co}の株式報酬の条件を達成、{tr}株を自己株から・{nw}株を新株で交付', '権利確定', { on: (x, k) => { const c = CO(x, k)!; const n = Number(k.v.n); const fromTr = Math.min(n, c.tc?.tr ?? 0); if (fromTr && c.tc) { c.tc.tr = (c.tc.tr ?? 0) - fromTr; c.shares += fromTr; } const nw = n - fromTr; x.ops.issue(c, nw, c.price, { cash: false, scale: false }); k.v.tr = fromTr; k.v.nw = nw; } }),
      fin('ng', [10, 20], '{co}の株式報酬は業績の条件に届かず失効', '条件未達で失効', {}),
    ],
  }),
  defS(44, '自己株式の消却', {
    mode: 'corp', bw: 0.6,
    bg: '企業が買い戻した自己株式を持っています。消却は発行済と自己株を同時に減らし、流通株は変わりません（買い需要や1株利益の増加は生じません）。', test: 'tests/themes_s.test.ts S44（発行済1,000・自己株100→60株消却→940・40、外部保有900）',
    elig: (x) => cos(x, (c) => (c.tc?.tr ?? 0) > 0),
    st: [
      st('a', '確定', [10, 20], '{co}が自己株式の{n}株を消却すると発表', { on: (x, k) => { const c = CO(x, k)!; k.v.n = Math.floor((c.tc?.tr ?? 0) * (0.4 + x.r() * 0.6)); }, nx: [go('b', 1)] }),
      fin('b', [5, 10], '{co}が自己株式{n}株を消却（発行済 {iss}株・自己株 {tr}株）', '消却', { on: (x, k) => { const c = CO(x, k); if (!c) return; x.ops.cancelTreasury(c, Number(k.v.n)); k.v.iss = x.ops.issued(c); k.v.tr = c.tc?.tr ?? 0; } }),
    ],
  }),
  defS(45, '持ち合い株の解消', {
    mode: 'corp', bw: 0.5,
    bg: '事業の提携を終えた2社が、互いに持つ株を手放します。', test: 'tests/themes_s.test.ts S45（市場売却か相対で需給が変わる）',
    elig: (x) => coPairs(x, (c) => capOf(c) > 200e8),
    st: [
      st('a', '確定', [10, 20], '{co}と{co2}が持ち合い株の解消を発表', { on: (x, k) => { const a = CO(x, k)!, b = CO2(x, k)!; tcOf(a).cross = b.id; tcOf(b).cross = a.id; }, nx: [go('mkt', 0.5), go('otc', 0.5)] }),
      fin('mkt', [20, 40], '{co}と{co2}が市場で株を売却、両社の株に売りが出る', '市場売却', { on: (x, k) => { for (const c of [CO(x, k), CO2(x, k)]) if (c) { x.ops.flow(c, -0.012); if (c.tc) delete c.tc.cross; tcOf(c).ff = Math.min(0.98, (c.tc?.ff ?? 0.7) + 0.05); } } }),
      fin('otc', [20, 40], '{co}と{co2}が相手先に相対で譲渡、市場への影響は小さい', '相対譲渡', { on: (x, k) => { for (const c of [CO(x, k), CO2(x, k)]) if (c?.tc) delete c.tc.cross; } }),
    ],
  }),
  defS(46, '第三者割当による資本提携', {
    mode: 'corp', bw: 0.5,
    bg: '資金の苦しい企業に、同じ業種の会社が出資を提案しました。', test: 'tests/themes_s.test.ts S46（支配比率の変化・審査で否決）',
    elig: (x) => coPairs(x, (c) => c.health <= 3 && capOf(c) < 2000e8, (a, b) => a.sector === b.sector && capOf(b) > capOf(a) * 2),
    st: [
      st('a', '確定', [15, 30], '{co2}が{co}に第三者割当で出資、発行済の{pct}%の新株を引き受けへ', { on: (x, k) => { k.v.pct = 15 + Math.floor(x.r() * 15); }, nx: [go('ok', 0.7), go('ng', 0.3)] }),
      fin('ok', [60, 120], '{co}への出資が完了、{co2}が筆頭株主に', '出資完了', { on: (x, k) => { const c = CO(x, k); if (c) { x.ops.issue(c, c.shares * Number(k.v.pct) / 100, c.price * 0.92); c.health = Math.min(5, c.health + 1); } }, cfx: { shock: 0.03 } }),
      fin('ng', [10, 20], '当局の審査で{co}への出資が否決、提携は中止', '審査で中止', { tone: 'neg', cfx: { shock: -0.06 } }),
    ],
  }),
  defS(47, '現物配当', {
    mode: 'corp', bw: 0.4,
    bg: '他社の株を持つ企業が、その株を株主に分配します（子会社以外の投資株）。端株は現金で精算します。', test: 'tests/themes_s.test.ts S47',
    elig: (x) => coPairs(x, (c) => capOf(c) > 500e8, (a, b) => b.sector !== a.sector && capOf(b) < capOf(a) && b.price > 0),
    st: [
      st('a', '確定', [10, 20], '{co}が保有する{co2}株を株主に配る現物配当（1株につき{co2}株{r}株）', { on: (x, k) => { const a = CO(x, k)!, b = CO2(x, k)!; const r = Math.max(0.001, Math.round(((a.price * 0.03) / b.price) * 1000) / 1000); k.v.r = r; tcOf(a).cross = b.id; }, nx: [go('b', 1, both)] }),
      fin('b', [10, 20], '{co}の現物配当の権利落ち、{co2}株を株主へ', '現物配当', { on: (x, k) => { const a = CO(x, k)!, b = CO2(x, k)!; x.ops.inKind(a, b, Number(k.v.r)); if (a.tc) delete a.tc.cross; } }),
    ],
  }),
  defS(48, '配当の受取方法選択', {
    mode: 'corp', bw: 0.4,
    bg: '資金を手元に残したい黒字企業が、次の配当を現金か株式かで選べるようにしました。答えなければ現金です。', test: 'tests/themes_s.test.ts S48（無回答は現金・交付価格と端株）',
    elig: (x) => cos(x, (c) => !!c.dv?.next && c.dv.next.pay > x.day + 15 && c.margin > 0),
    st: [
      st('a', '確定', [8, 12], '{co}が次の配当の受け取りを「現金」か「株式」で選べるように（株式は交付価格{px}円・端数は現金）', {
        on: (x, k) => { const c = CO(x, k)!; k.v.px = r10(c.price * 0.97); k.v.pay = c.dv?.next?.pay ?? x.day + 30; },
        ask: { title: '{co}の配当：現金か株式か', why: '{co}の次の配当（支払日 {pay}日目）を、交付価格{px}円の株式で受け取ることもできます', impact: '株式を選ぶと配当の額の分だけ株が増え（端数は現金）、現金は増えません。答えなければ現金で受け取ります', dflt: 'cash', days: 8,
          ch: [{ id: 'cash', label: '現金で受け取る', pros: ['現金が増える'], cons: [] }, { id: 'stock', label: '株式で受け取る', pros: ['手数料なしで株を増やせる'], cons: ['現金は増えない'] }] },
        nx: [go('b', 1)] }),
      fin('b', [40, 80], '{co}の配当の支払い（選んだ方法で受け取り）', '支払い', { on: (x, k) => { k.until = Math.max(x.day + 1, Number(k.v.pay) + 1); } }),
    ],
  }),
  defS(49, '外貨建て配当の送金遅延', {
    mode: 'follow', bw: 0,
    bg: '海外の企業の配当の支払い時に、決済の制限がかかっています。受け取れなかった配当は原通貨で記録し、解除されたときに1回だけ換算して入金します。', test: 'tests/themes_s.test.ts S49（原通貨で記録・解除で1回だけ入金・権利を再判定しない・→W20）',
    elig: (x) => x.w.countries.filter((c) => c.id !== 'mizuho').map((c) => ({ c: c.id })),
    st: [
      st('a', '初報', [40, 80], '{c}の決済制限で、{c}企業の配当の海外送金が止まる', { nx: [go('b', 1)] }),
      fin('b', [5, 10], '{c}の決済制限が解除、止まっていた配当を送金', '送金再開', { tone: 'pos', on: (x, k) => { x.ops.releaseFxDiv(k); }, sp: [{ th: 'W20', p: 0.3, lag: [5, 20] }] }),
    ],
  }),
  defS(50, '企業清算後の残余財産', {
    mode: 'follow', bw: 0,
    bg: '上場廃止した企業の資産の売却が終わりました。債務と清算の費用を引いた残りだけを、旧株主に株数で分けます。', test: 'tests/themes_s.test.ts S50（残額ゼロなら支払いなし）',
    elig: () => [{}],
    st: [
      st('a', '初報', [60, 120], '経営破綻した{nm}の清算手続きが進む（旧株主への残余財産の有無を確認中）', { nx: [go('pay', 1, (x, k) => Number(k.v.per) > 0), go('none', 1)] }),
      fin('pay', [5, 10], '{nm}の清算が完了、旧株主に1株{per}円の残余財産', '残余財産の分配', { tone: 'pos', on: (x, k) => { x.ops.payClaim(k); } }),
      fin('none', [5, 10], '{nm}の清算が完了、残余財産はなし', '残額ゼロ', { tone: 'neg', on: (x, k) => { x.ops.payClaim(k); } }),
    ],
  }),
];

function coOk(x: Ctx, k: ThCase) { const c = CO(x, k); return !!c && c.status === 'listed'; }
function both(x: Ctx, k: ThCase) { const a = CO(x, k), b = CO2(x, k); return !!a && !!b && a.status === 'listed' && b.status === 'listed'; }
function repay(c: Company, amt: number) { c.cash = Math.max(0, (c.cash ?? 0) - amt); c.debt = Math.max(0, (c.debt ?? 0) - amt); if (c.tc) c.tc.cb = Math.max(0, (c.tc.cb ?? 0) - amt); }
/** 総会の投票：NPC の票（乱数）とプレイヤーの持分を合わせる */
function vote(x: Ctx, k: ThCase): string {
  const c = CO(x, k);
  const mine = c ? held(x, c) / Math.max(1, c.shares) : 0;
  const npc = { div: 0.3 + x.r() * 0.3, rd: 0.2 + x.r() * 0.3, debt: 0.2 + x.r() * 0.3 } as Record<string, number>;
  const ch = String(k.v.ch ?? 'none');
  if (npc[ch] !== undefined) npc[ch] += mine;
  return Object.entries(npc).sort((a, b) => b[1] - a[1])[0][0];
}
function vote2(x: Ctx, k: ThCase, a: string, b: string, pa: number): string {
  const c = CO(x, k);
  const mine = c ? held(x, c) / Math.max(1, c.shares) : 0;
  let va = pa + (x.r() - 0.5) * 0.3, vb = 1 - va;
  if (k.v.ch === a) va += mine; else if (k.v.ch === b) vb += mine;
  return va >= vb ? a : b;
}
function grantPerk(x: Ctx, k: ThCase) {
  const c = CO(x, k);
  const p = c?.tc?.perk;
  if (!c || !p) { k.v.got = '対象外'; return; }
  const sh = held(x, c);
  if (sh >= p.min) {
    const v = sh >= p.min * 10 ? p.v * 3 : sh >= p.min * 5 ? p.v * 2 : p.v;
    x.ops.addPerk(c, v, x.day + 240);
    k.v.got = `あなたは${v.toLocaleString('ja-JP')}円分の優待券を受け取り`;
  } else k.v.got = `${p.min}株以上の株主が対象`;
}
function lastSurp(x: Ctx, k: ThCase): number {
  const c = CO(x, k);
  if (!c) return 0;
  const n = x.s.news.find((y) => y.kind === 'earnings' && y.companies.includes(c.id) && y.day >= Number(k.v.ed));
  return n?.eff?.co ?? 0;
}
