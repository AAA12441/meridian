// 株式市場テーマ S51〜S100（企業行動・市場制度・会計・事業運営）
import { defS, st, fin, go } from './dsl';
import { cos, coPairs, capOf, homeCo, consumerCo, hasInd, ctyOf, C } from './h';
import { lotOf, tcOf } from './ops';
import { fairValue } from '../market';
import type { Company } from '../types';
import type { Ctx, ThCase, ThDef } from './types';

const CO = (x: Ctx, k: ThCase) => x.co(k.t.co);
const CO2 = (x: Ctx, k: ThCase) => x.co(k.t.co2);
const held = (x: Ctx, c?: Company) => (c ? x.s.holdings[c.id]?.shares ?? 0 : 0);
const busy = (x: Ctx, c: Company, ths: string[]) => (x.s.th?.cases ?? []).some((k) => k.end === undefined && k.t.co === c.id && ths.includes(k.th));
const coOk = (x: Ctx, k: ThCase) => { const c = CO(x, k); return !!c && c.status === 'listed'; };
const cheap = (x: Ctx, c: Company) => c.price < fairValue(c, x.s.economy) * 0.85;
const MFG = ['auto', 'ev', 'robotics', 'foundry', 'memory', 'semiequip', 'foodmfg', 'beverage', 'aero', 'defense', 'pharma'] as const;
const cut = (c: Company) => (c.cash ?? 0) < c.revenue * 0.05;

export const S_DEFS_2: ThDef[] = [
  defS(51, '合併審査の条件付き承認', {
    mode: 'corp', ext: ['corp_m_merger', 'corp_l_megamerger'], extP: 0.3, bw: 0.4,
    bg: '同じ業種の大手同士の統合が、競争当局の審査を受けています。', test: 'tests/themes_s.test.ts S51（事業の一部売却・白紙撤回で統合費用）',
    elig: (x) => coPairs(x, (c) => capOf(c) > 800e8, (a, b) => a.sector === b.sector && capOf(b) > 800e8),
    st: [
      st('a', '初報', [30, 60], '{co}と{co2}の統合に競争当局が審査、一部事業の売却が条件に', { cfx: { shock: -0.02 }, nx: [go('ok', 0.6), go('ng', 0.4)] }),
      fin('ok', [20, 40], '{co}と{co2}の統合を条件付きで承認、重複する事業を売却', '条件付き承認', { cfx: [{ rev: -0.04, margin: 0.015 }, { to: 'co2', margin: 0.01 }] }),
      fin('ng', [20, 40], '{co}と{co2}の統合が白紙撤回、それまでの統合費用を計上', '白紙撤回', { tone: 'neg', cfx: [{ cash: -0.01, shock: -0.05 }, { to: 'co2', cash: -0.01, shock: -0.04 }] }),
    ],
  }),
  defS(52, '対等合併の文化摩擦', {
    mode: 'follow', bw: 0.3,
    bg: '規模の近い2社が統合した後、組織の文化が合わず摩擦が起きています。', test: 'tests/themes_s.test.ts S52',
    elig: (x) => cos(x, (c) => capOf(c) > 500e8 && c.margin < 0.12),
    st: [
      st('a', '初報', [40, 80], '{co}の統合後の組織で摩擦、統合費用がかさむ', { cfx: { margin: -0.015 }, nx: [go('ok', 0.5), go('ng', 0.5)] }),
      fin('ok', [80, 140], '{co}の統合が進み、重複した固定費が減る', '固定費の削減', { tone: 'pos', cfx: { margin: 0.03 } }),
      fin('ng', [60, 120], '{co}から人材が流出し、開発が遅れる', '人材流出', { tone: 'neg', cfx: { growth: -0.02 } }),
    ],
  }),
  defS(53, '共同事業会社の設立', {
    mode: 'corp', bw: 0.5,
    bg: '2社が新しい分野に共同で出資します。出資と損益は出資比率で分けます。', test: 'tests/themes_s.test.ts S53（出資比率で配分・縮小／中止）',
    elig: (x) => coPairs(x, (c) => (c.cash ?? 0) > c.revenue * 0.1, (a, b) => a.sector !== b.sector && (b.cash ?? 0) > b.revenue * 0.1),
    st: [
      st('a', '確定', [40, 80], '{co}と{co2}が共同事業会社を設立（出資比率 {r1}%：{r2}%）', { on: (x, k) => { const r1 = 40 + Math.floor(x.r() * 21); k.v.r1 = r1; k.v.r2 = 100 - r1; }, cfx: [{ cash: -0.02 }, { to: 'co2', cash: -0.02 }], nx: [go('ok', 0.5), go('sm', 0.3), go('ng', 0.2)] }),
      fin('ok', [120, 200], '{co}と{co2}の共同事業が黒字化、利益を出資比率で配分', '黒字化', { tone: 'pos', on: (x, k) => { const a = CO(x, k), b = CO2(x, k); const r1 = Number(k.v.r1) / 100; if (a) x.ops.tweak(a, { rev: 0.03 * r1 * 2 }); if (b) x.ops.tweak(b, { rev: 0.03 * (1 - r1) * 2 }); } }),
      fin('sm', [80, 140], '{co}と{co2}の共同事業を縮小', '縮小', {}),
      fin('ng', [60, 120], '{co}と{co2}の共同事業を中止、出資を損失に', '中止', { tone: 'neg', cfx: [{ eq: -0.02 }, { to: 'co2', eq: -0.02 }] }),
    ],
  }),
  defS(54, '不採算部門の売却', {
    mode: 'corp', bw: 0.6,
    bg: '一部の事業が赤字を続けています。', test: 'tests/themes_s.test.ts S54',
    elig: (x) => cos(x, (c) => c.margin < 0.05 && capOf(c) > 200e8),
    st: [
      st('a', '確定', [20, 40], '{co}が赤字の事業の売却を決定、一時的な損失を計上', { cfx: { eq: -0.03, shock: 0.02 }, nx: [go('ok', 0.65), go('ng', 0.35)] }),
      fin('ok', [60, 120], '{co}の事業売却が完了、固定費が減り利益率が改善', '売却完了', { tone: 'pos', cfx: { rev: -0.06, margin: 0.03 } }),
      fin('ng', [60, 120], '{co}は買い手が見つからず事業を閉鎖、閉鎖費用を計上', '閉鎖', { tone: 'neg', cfx: { rev: -0.06, cash: -0.03, margin: 0.015 } }),
    ],
  }),
  defS(55, 'ブランド使用権の供与', {
    mode: 'corp', bw: 0.5,
    bg: '海外に自ら進出するのが難しいブランドを、現地企業に使わせます。', test: 'tests/themes_s.test.ts S55',
    elig: (x) => cos(x, (c) => consumerCo(c) && homeCo(c)),
    st: [
      st('a', '確定', [40, 80], '{co}が海外企業にブランドの使用権を供与、使用料の収入へ', { cfx: { rev: 0.015, margin: 0.01 }, nx: [go('ok', 0.7), go('ng', 0.3)] }),
      fin('ok', [120, 240], '{co}のブランド使用料が安定した収入に', '安定収入', { tone: 'pos', cfx: { margin: 0.005 } }),
      fin('ng', [60, 120], '現地の品質問題で{co}が使用権の契約を終了', '品質問題で終了', { tone: 'neg', cfx: { rev: -0.015, margin: -0.01, shock: -0.03 } }),
    ],
  }),
  defS(56, '買収のれんの減損', {
    mode: 'follow', bw: 0.5,
    bg: '過去に買収した事業が計画に届いていません。のれんの減損は帳簿上の損失で、現金は動きません。', test: 'tests/themes_s.test.ts S56（純資産だけ減り現金は不変）',
    elig: (x) => cos(x, (c) => capOf(c) > 300e8 && c.growth < 0.02),
    st: [
      st('a', '初報', [10, 20], '{co}が買収した事業ののれんを減損（現金の流出はなし）', { cfx: { eq: -0.08, shock: -0.05 }, nx: [go('b', 1)] }),
      fin('b', [60, 100], '{co}の減損で利益の見通しを整理、翌期の償却負担は軽く', '減損の処理', { cfx: { margin: 0.005 } }),
    ],
  }),
  defS(57, '後継者を巡る委任状争奪戦', {
    mode: 'corp', bw: 0.4, imp: 3,
    bg: '創業者の退任で、後継の経営陣を株主の投票で選びます。投票は持株比率で集計し、棄権もできます。', test: 'tests/themes_s.test.ts S57（持分で集計・勝者の方針）',
    elig: (x) => cos(x, (c) => capOf(c) > 200e8 && !busy(x, c, ['S08', 'S24'])),
    st: [
      st('a', '確定', [15, 25], '{co}の創業者が退任、後継の経営陣を巡り会社案と株主提案が委任状を争う', {
        ask: { title: '{co}の株主総会：後継の経営陣を選ぶ', why: '会社が推す成長路線の経営陣と、株主が推す効率重視の経営陣が争っています', impact: '成長路線は研究開発と設備投資、効率重視はコスト削減と株主還元に向かいます（結果は他の株主の票しだい）', dflt: 'none', days: 15,
          need: (x, k) => { const c = CO(x, k); const h = held(x, c); return !!c && (h / c.shares >= 0.0005 || h * c.price >= 1e7); },
          ch: [{ id: 'grow', label: '会社案（成長路線）', pros: ['将来の成長'], cons: ['当面の利益率は下がる'] }, { id: 'eff', label: '株主提案（効率重視）', pros: ['利益率と還元が上がる'], cons: ['成長は鈍る'] }, { id: 'none', label: '棄権', pros: [], cons: [] }] },
        nx: [go('grow', 1, (x, k) => vote(x, k) === 'grow'), go('eff', 1)] }),
      fin('grow', [60, 120], '{co}の総会で会社案が勝利、成長投資を続ける', '会社案', { cfx: { growth: 0.02, margin: -0.01 } }),
      fin('eff', [60, 120], '{co}の総会で株主提案が勝利、効率重視へ', '株主提案', { on: (x, k) => { const c = CO(x, k); if (c?.dv) c.dv.dps *= 1.15; }, cfx: { growth: -0.01, margin: 0.02 } }),
    ],
  }),
  defS(58, '取締役の兼任解消', {
    bw: 0.4,
    bg: '取引先の役員を兼ねる取締役がいて、利益相反が指摘されました。', test: 'tests/themes_s.test.ts S58',
    elig: (x) => coPairs(x, (c) => capOf(c) > 100e8),
    st: [
      st('a', '初報', [20, 40], '{co}の取締役が{co2}の役員を兼任、利益相反を指摘され兼任を解消へ', { nx: [go('buy', 0.5), go('end', 0.5)] }),
      fin('buy', [30, 60], '{co}が{co2}との取引条件を見直し、調達費が上がる', '調達費の上昇', { cfx: { margin: -0.01 } }),
      fin('end', [30, 60], '{co}が{co2}との契約を解約、解約費を支払う', '解約費', { cfx: [{ cash: -0.01 }, { to: 'co2', rev: -0.02 }] }),
    ],
  }),
  defS(59, '業績連動報酬の見直し', {
    mode: 'corp', bw: 0.5,
    bg: '資本の効率が悪化し、経営陣の報酬を利益率に連動させます。', test: 'tests/themes_s.test.ts S59',
    elig: (x) => cos(x, (c) => c.margin < 0.08 && c.growth > 0.03),
    st: [
      st('a', '確定', [30, 60], '{co}が経営陣の報酬を資本効率に連動させる制度へ', { nx: [go('b', 1)] }),
      fin('b', [80, 140], '{co}が成長より利益率を重視する経営に', '利益率重視', { cfx: { growth: -0.01, margin: 0.015 } }),
    ],
  }),
  defS(60, '創業家の相続による議決権分散', {
    bw: 0.4,
    bg: '創業家が大株主の企業で相続が起き、株が複数の相続人に分かれます。', test: 'tests/themes_s.test.ts S60',
    elig: (x) => cos(x, (c) => capOf(c) > 100e8 && capOf(c) < 3000e8),
    st: [
      st('a', '初報', [20, 40], '{co}の創業家で相続、相続税の支払いのため一部を売却する可能性', { cfx: { flow: -0.002 }, nx: [go('sell', 0.5), go('keep', 0.5)] }),
      fin('sell', [20, 40], '{co}の相続人が株を売却、浮動株が増える', '一部売却', { on: (x, k) => { const c = CO(x, k); if (c) { x.ops.flow(c, -0.01); const t = tcOf(c); t.ff = Math.min(0.98, (t.ff ?? 0.6) + 0.08); } } }),
      fin('keep', [20, 40], '{co}の創業家が資産管理会社で株を保有し、経営は安定', '安定', { tone: 'pos', cfx: { flow: 0.002 } }),
    ],
  }),
  defS(61, '監理銘柄からの復帰審査', {
    mode: 'sched', bw: 0.4,
    bg: '上場の基準を下回った企業に、改善の期間が与えられます。国家救済（S10）の対象とは重ねません。', test: 'tests/themes_s.test.ts S61（解除／既存の上場廃止の処理・S10 と排他）',
    elig: (x) => cos(x, (c) => (c.health <= 2 || capOf(c) < 30e8) && !c.tc?.watch && !busy(x, c, ['S10'])),
    st: [
      st('a', '確定', [60, 100], '{co}が監理銘柄に指定、改善期間に入る（期限までに基準を回復できなければ上場廃止）', { on: (x, k) => { tcOf(CO(x, k)!).watch = x.day + 100; }, cfx: { flow: -0.003, shock: -0.05 }, nx: [go('ok', 1, (x, k) => (CO(x, k)?.health ?? 0) >= 3 || x.r() < 0.45), go('ng', 1)] }),
      fin('ok', [5, 10], '{co}の監理銘柄の指定を解除、上場を維持', '指定解除', { tone: 'pos', on: (x, k) => { const c = CO(x, k); if (c?.tc) delete c.tc.watch; }, cfx: { shock: 0.06 } }),
      fin('ng', [5, 10], '{co}は基準を回復できず、上場廃止へ', '上場廃止', { tone: 'neg', on: (x, k) => { const c = CO(x, k); if (c?.tc) delete c.tc.watch; if (c && !c.action) x.ops.delistStandards(c, 20); } }),
    ],
  }),
  defS(62, '上位市場への昇格', {
    mode: 'sched', bw: 0.5,
    bg: '利益と流通株の規模が上位市場の基準を満たしました。主要指数への採用（S19）とは別の手続きです。', test: 'tests/themes_s.test.ts S62',
    elig: (x) => cos(x, (c) => !c.tc?.prime && capOf(c) > 800e8 && c.margin > 0.06),
    st: [
      st('a', '確定', [20, 40], '{co}が上位市場に昇格へ、投資家層が広がる（開示の費用は増える）', { cfx: { flow: 0.004 }, nx: [go('b', 1)] }),
      fin('b', [10, 20], '{co}が上位市場に移る', '昇格', { tone: 'pos', on: (x, k) => { const c = CO(x, k); if (c) tcOf(c).prime = 1; }, cfx: { margin: -0.002 } }),
    ],
  }),
  defS(63, '海外市場への重複上場', {
    mode: 'corp', bw: 0.4,
    bg: '海外の売上が大きい企業が、海外の取引所にも上場します。時価総額は二重に数えません。', test: 'tests/themes_s.test.ts S63（時価総額は1回だけ）',
    elig: (x) => cos(x, (c) => homeCo(c) && capOf(c) > 2000e8 && !c.tc?.dual),
    st: [
      st('a', '確定', [30, 60], '{co}が海外市場への重複上場を発表', { nx: [go('b', 1)] }),
      fin('b', [20, 40], '{co}が{c2}の取引所にも上場、海外の投資家の買い（上場維持の費用は増える）', '重複上場', { on: (x, k) => { const c = CO(x, k); if (c) tcOf(c).dual = String(k.t.c2 ?? 'armelia'); }, cfx: { flow: 0.005, margin: -0.002 } }),
    ],
    w: () => 1,
  }),
  defS(64, '売買単位の引下げ', {
    mode: 'corp', bw: 0.5,
    bg: '最低購入額が高い銘柄の売買単位（最小注文の株数）を引き下げます。既存の注文は新しい単位で検証します。', test: 'tests/themes_s.test.ts S64（最小注文の株数・既存の注文の検証）',
    elig: (x) => cos(x, (c) => lotOf(c) > 1 && c.price * lotOf(c) > 500000),
    st: [
      st('a', '確定', [10, 20], '{co}が売買単位を{l0}株から{l1}株に引き下げると発表', { on: (x, k) => { const c = CO(x, k)!; k.v.l0 = lotOf(c); k.v.l1 = Math.max(1, Math.floor(lotOf(c) / 10)); }, nx: [go('b', 1, coOk)] }),
      fin('b', [5, 10], '{co}の売買単位を{l1}株に変更、個人投資家が買いやすく', '単位の引下げ', { on: (x, k) => { const c = CO(x, k)!; tcOf(c).lot = Number(k.v.l1); x.ops.flow(c, 0.004); } }),
    ],
  }),
  defS(65, '呼値単位の細分化', {
    mode: 'corp', bw: 0.4,
    bg: '取引所が値段の刻み（呼値）を細かくします。刻みに合わない注文の値段は近い刻みに直し、理由を表示します。', test: 'tests/themes_s.test.ts S65（注文できる値段・スプレッドの下限）',
    elig: (x) => cos(x, (c) => !c.tc?.tick && capOf(c) > 3000e8),
    st: [
      st('a', '確定', [10, 20], '取引所が{co}の呼値の刻みを細かくすると発表', { nx: [go('b', 1, coOk)] }),
      fin('b', [5, 10], '{co}の呼値を細分化、売りと買いの値段の差が縮む', '細分化', { on: (x, k) => { const c = CO(x, k)!; const t = tcOf(c); t.tick = 1; t.spr = Math.min(t.spr ?? 1, 0.7); } }),
    ],
  }),
  defS(66, 'マーケットメーカーの撤退', {
    bw: 0.5,
    bg: '売買の少ない銘柄で、値段を出していた業者が撤退します。', test: 'tests/themes_s.test.ts S66（スプレッドと価格への影響・後任で回復）',
    elig: (x) => cos(x, (c) => capOf(c) < 300e8),
    st: [
      st('a', '初報', [30, 60], '{co}の値付け業者が撤退、売りと買いの値段の差が広がる', { on: (x, k) => { tcOf(CO(x, k)!).spr = 2.5; }, nx: [go('ok', 0.6), go('ng', 0.4)] }),
      fin('ok', [5, 10], '{co}に後任の値付け業者が決まり、値段の差が戻る', '後任で回復', { tone: 'pos', on: (x, k) => { const c = CO(x, k); if (c?.tc) delete c.tc.spr; } }),
      fin('ng', [40, 80], '{co}の値付け業者は見つからず、薄商いが続く', '薄商いが続く', { tone: 'neg', on: (x, k) => { const c = CO(x, k); if (c?.tc) c.tc.spr = 1.6; } }),
    ],
  }),
  defS(67, '個別銘柄の特別気配', {
    mode: 'follow', bw: 0.5,
    bg: '重要な開示の直後に、売り買いの注文が一方に偏りました。売買を一時保留し、釣り合う値段で再開します。', test: 'tests/themes_s.test.ts S67（保留中は約定しない・指値の再確認）',
    elig: (x) => cos(x, (c) => Math.abs(c.pendingShock) > 0.05 || Math.abs(c.flow) > 0.01),
    st: [
      st('a', '初報', [1, 2], '{co}に注文が殺到し特別気配、売買を一時保留（指値の注文は再開後に確認してください）', { on: (x, k) => { const c = CO(x, k)!; x.ops.halt(c, 1, '特別気配（注文の偏り）'); }, nx: [go('b', 1)] }),
      fin('b', [1, 2], '{co}の売買が再開、釣り合う値段で寄り付く', '再開', { on: (x, k) => { const c = CO(x, k); if (c) x.ops.resume(c); } }),
    ],
  }),
  defS(68, '大口の立会外取引', {
    bw: 0.5,
    bg: '大株主が、取引時間外にまとめて株を売る相手を探しています。', test: 'tests/themes_s.test.ts S68',
    elig: (x) => cos(x, (c) => capOf(c) > 300e8),
    st: [
      st('a', '噂', [3, 8], '{co}の大株主が立会外で株をまとめて売る計画（割引価格）', { cfx: { flow: -0.004 }, nx: [go('ok', 0.6), go('ng', 0.4)] }),
      fin('ok', [3, 8], '{co}株の立会外取引が成立、割引価格で長期の投資家に移る', '成立', { cfx: { shock: -0.02 } }),
      fin('ng', [10, 20], '{co}株の立会外取引は不成立、市場での売却の懸念が残る', '不成立', { tone: 'neg', cfx: { flow: -0.004, shock: -0.03 } }),
    ],
  }),
  defS(69, '貸株の一斉返却要請', {
    mode: 'sched', bw: 0.4,
    bg: 'NPC の売り残がある銘柄で、貸し手が株の返却を求めます（S03 と共通の売り残）。', test: 'tests/themes_s.test.ts S69',
    elig: (x) => cos(x, (c) => (c.tc?.si ?? 0) > 0.03),
    st: [
      st('a', '確定', [5, 10], '{co}の貸株に一斉の返却要請、売り方の買い戻しと調達料の上昇', { cfx: { flow: 0.008 }, nx: [go('b', 1)] }),
      fin('b', [5, 10], '{co}の売り残が減る', '買い戻し', { on: (x, k) => { const c = CO(x, k); if (c?.tc) c.tc.si = (c.tc.si ?? 0) * 0.4; } }),
    ],
  }),
  defS(70, '浮動株比率の定期修正', {
    mode: 'sched', bw: 0,
    bg: '主要指数の構成銘柄の浮動株比率を定期的に見直します。連動資金が差の分だけ売買します。', test: 'tests/themes_s.test.ts S70',
    elig: (x) => (x.s.th?.idx.m ?? []).map((id) => ({ co: id })).filter((t) => x.co(t.co)?.tc?.ff !== undefined),
    st: [
      st('a', '確定', [10, 15], '主要指数で{co}の浮動株比率を修正、連動資金の売買へ', { nx: [go('b', 1)] }),
      fin('b', [2, 5], '{co}の浮動株比率の修正を反映', '反映', { on: (x, k) => { const c = CO(x, k); if (c?.tc?.ff !== undefined) x.ops.flow(c, (c.tc.ff - 0.7) * 0.02); } }),
    ],
  }),
  defS(71, 'アナリストの新規調査開始', {
    bw: 0.6,
    bg: '調べる人のいなかった中型株に、アナリストが調査を始めました。', test: 'tests/themes_s.test.ts S71（初回の決算で再評価）',
    elig: (x) => cos(x, (c) => capOf(c) > 100e8 && capOf(c) < 1000e8),
    st: [
      st('a', '初報', [10, 20], '{co}にアナリストが調査を開始、予想が作られ売買が増える', { cfx: { flow: 0.003 }, nx: [go('b', 1)] }),
      fin('b', [40, 80], '{co}の初めての決算で評価を見直し', '再評価', { on: (x, k) => { const c = CO(x, k); if (c) x.ops.flow(c, (cheap(x, c) ? 1 : -1) * 0.004); } }),
    ],
  }),
  defS(72, '会社予想の撤回', {
    mode: 'follow', bw: 0.4,
    bg: '大きな契約の条件が決まらず、会社が業績予想を出せなくなりました。', test: 'tests/themes_s.test.ts S72（予想の幅が広がる・再開）',
    elig: (x) => cos(x, (c) => c.risk >= 3),
    st: [
      st('a', '撤回', [30, 60], '{co}が業績予想を撤回（大型契約の条件が未確定）、予想の幅が広がる', { cfx: { flow: -0.003, shock: -0.03 }, nx: [go('b', 1)] }),
      fin('b', [10, 20], '{co}が業績予想を再び公表', '予想の再開', { cfx: { shock: 0.02 } }),
    ],
  }),
  defS(73, '決算期変更による変則決算', {
    mode: 'corp', bw: 0.3,
    bg: '決算の締めの月を変えるため、1回だけ短い期間の決算になります。', test: 'tests/themes_s.test.ts S73（月数の調整）',
    elig: (x) => cos(x, (c) => c.earningsDay > x.day + 20),
    st: [
      st('a', '確定', [10, 20], '{co}が決算期を変更、次の決算は{m}か月の変則決算（前年と単純に比べられません）', { on: (x, k) => { k.v.m = 6 + Math.floor(x.r() * 4); }, nx: [go('b', 1)] }),
      fin('b', [40, 80], '{co}の変則決算を発表（{m}か月分）', '変則決算', {}),
    ],
  }),
  defS(74, '売上認識基準の移行', {
    mode: 'corp', bw: 0.4,
    bg: '代理で売る取引の売上を、手数料の分だけで数える基準に変えます。表示の売上は減り利益率は上がりますが、実際の利益と現金は変わりません。', test: 'tests/themes_s.test.ts S74（利益と現金は不変）',
    elig: (x) => cos(x, (c) => hasInd(c, ['retail', 'logistics', 'software', 'entertainment', 'hotel'])),
    st: [
      st('a', '確定', [20, 40], '{co}が売上の計上基準を変更へ（利益と現金は変わりません）', { nx: [go('b', 1)] }),
      fin('b', [10, 20], '{co}の新しい基準での売上：表示の売上は減り、利益率が上がる', '基準の移行', { on: (x, k) => { const c = CO(x, k); if (!c) return; const p = c.revenue * c.margin; c.revenue *= 0.8; c.margin = p / c.revenue; } }),
    ],
  }),
  defS(75, '返品引当金の積み増し', {
    mode: 'follow', bw: 0.4,
    bg: '販売が急に増えた商品で、返品が見込まれます。', test: 'tests/themes_s.test.ts S75（引当→消し込み・戻し入れ）',
    elig: (x) => cos(x, (c) => consumerCo(c) && c.growth > 0.05),
    st: [
      st('a', '初報', [30, 60], '{co}が返品に備えて引当金を積み増し', { cfx: { margin: -0.01 }, nx: [go('use', 0.5), go('back', 0.5)] }),
      fin('use', [40, 80], '{co}の返品が見込みどおりで、引当金を消し込み', '消し込み', { cfx: { margin: 0.01 } }),
      fin('back', [40, 80], '{co}の返品は見込みより少なく、引当金を戻し入れ', '戻し入れ', { tone: 'pos', cfx: { margin: 0.015 } }),
    ],
  }),
  defS(76, '棚卸資産の評価損', {
    mode: 'follow', bw: 0.5,
    bg: '新しい型の発売や規格の変更で、古い在庫の価値が下がりました。評価損は1回だけ計上します。', test: 'tests/themes_s.test.ts S76（二重に計上しない・W39/S87 から）',
    elig: (x) => cos(x, (c) => hasInd(c, ['retail', 'auto', 'ev', 'memory', 'robotics', 'foodmfg', 'semiequip', 'chipdesign'])),
    st: [
      st('a', '確定', [20, 40], '{co}が売れ残った在庫の評価損を計上（転用できない分）', { cfx: { eq: -0.03, margin: -0.01, shock: -0.03 }, nx: [go('b', 1)] }),
      fin('b', [60, 100], '{co}の在庫が適正に戻る', '在庫の正常化', { cfx: { margin: 0.01 } }),
    ],
  }),
  defS(77, '税務上の繰越欠損の利用', {
    mode: 'sched', bw: 0.4,
    bg: '赤字から黒字に戻った企業は、過去の赤字の分だけ税の負担が軽くなります。控除を使い切ると元に戻ります。', test: 'tests/themes_s.test.ts S77（使い切りで正常化）',
    elig: (x) => cos(x, (c) => c.margin > 0 && c.margin < 0.06 && c.health <= 3),
    st: [
      st('a', '確定', [100, 200], '{co}が黒字化し、過去の赤字で税の負担が軽くなる（控除の残高がある間）', { cfx: { margin: 0.02 }, nx: [go('b', 1)] }),
      fin('b', [5, 10], '{co}の繰越欠損の控除を使い切り、税の負担が通常に戻る', '控除の終了', { cfx: { margin: -0.02 } }),
    ],
  }),
  defS(78, '退職給付債務の再評価', {
    bw: 0.4,
    bg: '長期金利が大きく動き、将来の退職金の見積もりが変わりました。', test: 'tests/themes_s.test.ts S78（積立不足は分割で拠出）',
    elig: (x) => cos(x, (c) => capOf(c) > 1000e8 && hasInd(c, ['auto', 'bank', 'power', 'construction', 'foodmfg', 'insurance'])),
    st: [
      st('a', '初報', [20, 40], '長期金利の変化で{co}の退職給付の積立不足が膨らむ', { cfx: { eq: -0.03 }, nx: [go('b', 1)] }),
      fin('b', [120, 200], '{co}が積立不足を数年に分けて拠出', '分割拠出', { cfx: { cash: -0.02, margin: -0.005 } }),
    ],
  }),
  defS(79, '財務制限条項への抵触', {
    mode: 'follow', bw: 0.4,
    bg: '利益が下がり、借入の契約の条件（財務の基準）を割りました。', test: 'tests/themes_s.test.ts S79（配当制限か期限前の返済・解消で解除）',
    elig: (x) => cos(x, (c) => (c.debt ?? 0) > c.revenue * 0.3 && c.margin < 0.05),
    st: [
      st('a', '初報', [20, 40], '{co}が借入の財務条件を割り、銀行と再交渉', { cfx: { shock: -0.05 }, nx: [go('ban', 0.6), go('pay', 0.4)] }),
      st('ban', '続報', [80, 160], '{co}は条件の解消まで配当を止める', { on: (x, k) => { const c = CO(x, k)!; tcOf(c).divBan = x.day + 200; }, nx: [go('ok', 1)] }),
      fin('pay', [20, 40], '{co}が借入を期限前に一部返済', '期限前返済', { cfx: { cash: -0.04, debt: -0.04 } }),
      fin('ok', [5, 10], '{co}が財務条件を回復し、配当の制限を解除', '制限の解除', { tone: 'pos', on: (x, k) => { const c = CO(x, k); if (c?.tc) delete c.tc.divBan; } }),
    ],
  }),
  defS(80, 'つなぎ資金の債権売却', {
    mode: 'follow', bw: 0.4,
    bg: '代金の入金を待つ企業が、売掛金を割り引いて売り、先に現金を受け取ります。受け取った額が現金に入り、割引分は費用です。後で同じ代金を回収しません。', test: 'tests/themes_s.test.ts S80（額面100万を97万で売却→現金+97万・費用3万・再回収なし・→S79）',
    elig: (x) => cos(x, (c) => (c.cash ?? 0) < c.revenue * 0.1 && hasInd(c, ['construction', 'logistics', 'defense', 'aero', 'software'])),
    st: [
      st('a', '確定', [10, 20], '{co}が売掛金を割り引いて売却、つなぎの資金を確保', { on: (x, k) => { const c = CO(x, k)!; const face = c.revenue * 0.04; const got = face * 0.97; k.v.face = face; k.v.got = got; k.v.fee = face - got; c.cash = (c.cash ?? 0) + got; c.equity = (c.equity ?? 0) - (face - got); k.v.sold = 1; }, nx: [go('b', 1)] }),
      fin('b', [30, 60], '{co}の売却した売掛金は買い手が回収（{co}は再び受け取りません）', '売却済み', { sp: [{ th: 'S79', p: 1, lag: [5, 20], if: (x, k) => { const c = CO(x, k); return !!c && (c.debt ?? 0) > c.revenue * 0.3 && c.margin < 0.05; } }] }),
    ],
  }),
  defS(81, '月額課金への全面移行', {
    mode: 'corp', bw: 0.5,
    bg: '売り切りの製品を月額の課金に切り替えます。短い間は売上が減り、続けて入る収入が増えます。', test: 'tests/themes_s.test.ts S81',
    elig: (x) => cos(x, (c) => hasInd(c, ['software', 'cloud', 'entertainment', 'cyber'])),
    st: [
      st('a', '確定', [40, 80], '{co}が製品を月額課金に全面移行、当面の売上は減少', { cfx: { rev: -0.08, shock: -0.03 }, nx: [go('ok', 0.6), go('ng', 0.4)] }),
      fin('ok', [120, 200], '{co}の継続収入が積み上がり、成長が加速', '継続収入の増加', { tone: 'pos', cfx: { rev: 0.1, growth: 0.03, margin: 0.02 } }),
      fin('ng', [80, 140], '{co}の解約率が高く、売上の回復が遅れる', '解約率が高い', { tone: 'neg', cfx: { rev: 0.03, growth: -0.01 } }),
    ],
  }),
  defS(82, '無料利用者の有料化', {
    mode: 'corp', bw: 0.5,
    bg: '無料の利用者が多いサービスが、一部の機能を有料にします。', test: 'tests/themes_s.test.ts S82（転換率で分岐）',
    elig: (x) => cos(x, (c) => hasInd(c, ['software', 'cloud', 'entertainment', 'network'])),
    st: [
      st('a', '確定', [40, 80], '{co}が無料サービスを一部有料に、有料への転換率に注目', { on: (x, k) => { k.v.cv = Math.round((2 + x.r() * 8) * 10) / 10; }, nx: [go('ok', 1, (x, k) => Number(k.v.cv) >= 5), go('ng', 1)] }),
      fin('ok', [20, 40], '{co}の有料への転換率は{cv}%、収益が改善', '転換率が高い', { tone: 'pos', cfx: { rev: 0.06, margin: 0.03 } }),
      fin('ng', [20, 40], '{co}の有料への転換率は{cv}%にとどまり、利用者が離れる', '転換率が低い', { tone: 'neg', cfx: { rev: -0.02, growth: -0.02 } }),
    ],
  }),
  defS(83, '直販サイトの開設', {
    mode: 'corp', bw: 0.5,
    bg: '卸売の手数料を払ってきた企業が、直接売るサイトを開きます。', test: 'tests/themes_s.test.ts S83（W62 から・→S93）',
    elig: (x) => cos(x, (c) => consumerCo(c) || hasInd(c, ['foodmfg', 'beverage', 'auto'])),
    st: [
      st('a', '確定', [40, 80], '{co}が直販サイトを開設、中間の費用は減り配送費は増える', { cfx: { margin: 0.01 }, sp: [{ th: 'S93', p: 0.4, lag: [60, 120] }], nx: [go('ok', 0.6), go('ng', 0.4)] }),
      fin('ok', [60, 120], '{co}の直販が伸び、利益率が上がる', '直販の拡大', { tone: 'pos', cfx: { margin: 0.01, rev: 0.02 } }),
      fin('ng', [60, 120], '{co}の直販に代理店が反発し、取扱いが減る', '代理店の反発', { tone: 'neg', cfx: { rev: -0.03 } }),
    ],
  }),
  defS(84, '競合との値下げ合戦', {
    mode: 'follow', ext: ['corp_m_price_war'], extP: 0.5, bw: 0.4,
    bg: '同じ業種の2社が値下げで顧客を奪い合います。数量は増えても粗利は減ります。', test: 'tests/themes_s.test.ts S84（S100 から・撤退後に回復）',
    elig: (x) => coPairs(x, (c) => c.margin > 0.03),
    st: [
      st('a', '初報', [40, 80], '{co}と{co2}が値下げ合戦、販売数量は増えるが粗利が減る', { cfx: [{ rev: 0.02, margin: -0.03, shock: -0.03 }, { to: 'co2', rev: 0.02, margin: -0.03, shock: -0.03 }], nx: [go('ok', 0.5), go('ng', 0.5)] }),
      fin('ok', [60, 120], '{co2}が値下げから撤退、{co}の利益率が回復', '一方の撤退', { tone: 'pos', cfx: [{ margin: 0.025 }, { to: 'co2', rev: -0.03 }] }),
      fin('ng', [60, 120], '{co}と{co2}の値下げ合戦が長引く', '長期化', { tone: 'neg', cfx: [{ margin: -0.01 }, { to: 'co2', margin: -0.01 }] }),
    ],
  }),
  defS(85, '高級路線への転換', {
    mode: 'corp', bw: 0.5,
    bg: '販売数量が頭打ちの企業が、高い価格の商品に切り替えます。', test: 'tests/themes_s.test.ts S85',
    elig: (x) => cos(x, (c) => consumerCo(c) && c.growth < 0.03),
    st: [
      st('a', '確定', [40, 80], '{co}が高級路線に転換、客単価は上がり客数は減る', { cfx: { rev: -0.02, margin: 0.015 }, nx: [go('ok', 0.55), go('ng', 0.45)] }),
      fin('ok', [80, 140], '{co}の高級路線が定着', '定着', { tone: 'pos', cfx: { margin: 0.02 } }),
      fin('ng', [60, 120], '{co}の高級商品が売れ残り、値引きで処分', '値引き処分', { tone: 'neg', cfx: { margin: -0.03 } }),
    ],
  }),
  defS(86, '大型入札の次点繰上げ', {
    mode: 'follow', ext: ['corp_d_award'], extP: 0.15, bw: 0.3,
    bg: '大型の契約を落札した企業が納期を守れず、次点の企業に仕事が移ります。', test: 'tests/themes_s.test.ts S86（S30 から・分割発注）',
    elig: (x) => coPairs(x, (c) => capOf(c) > 100e8),
    st: [
      st('a', '初報', [20, 40], '{co}が納期を守れず、大型契約の残りが次点の{co2}に移る可能性', { cfx: { shock: -0.04 }, nx: [go('all', 0.5), go('half', 0.5)] }),
      fin('all', [20, 40], '大型契約の残りを{co2}に移管', '次点へ移管', { cfx: [{ rev: -0.04 }, { to: 'co2', rev: 0.04, shock: 0.05 }] }),
      fin('half', [20, 40], '大型契約を{co}と{co2}に分けて発注', '分割発注', { cfx: [{ rev: -0.02 }, { to: 'co2', rev: 0.02, shock: 0.02 }] }),
    ],
  }),
  defS(87, '製品規格の採用争い', {
    mode: 'follow', bw: 0.4,
    bg: '2つの方式が業界の標準を争っています。', test: 'tests/themes_s.test.ts S87（W78 から・→S76）',
    elig: (x) => coPairs(x, (c) => hasInd(c, ['ev', 'auto', 'chipdesign', 'network', 'software', 'robotics', 'memory'])),
    st: [
      st('a', '初報', [40, 80], '{co}と{co2}の方式が業界の標準を争う', { nx: [go('win', 0.5), go('lose', 0.5)] }),
      fin('win', [20, 40], '{co}の方式が標準に採用、{co2}は改修の費用', '{co}の方式が採用', { cfx: [{ rev: 0.05, shock: 0.06 }, { to: 'co2', cash: -0.02, shock: -0.05 }], sp: [{ th: 'S76', p: 0.5, lag: [20, 60], if: (x, k) => !!CO2(x, k) }] }),
      fin('lose', [20, 40], '{co2}の方式が標準に採用、{co}は改修の費用', '{co2}の方式が採用', { cfx: [{ cash: -0.02, shock: -0.05 }, { to: 'co2', rev: 0.05, shock: 0.06 }], sp: [{ th: 'S76', p: 0.5, lag: [20, 60] }] }),
    ],
  }),
  defS(88, '試験結果の再現に失敗', {
    mode: 'follow', ext: ['drug_success', 'corp_m_breakthrough'], extP: 0.3, bw: 0.3,
    bg: '成功と発表された試験の結果を、別の試験で再現できませんでした。', test: 'tests/themes_s.test.ts S88（再試験成功／中止）',
    elig: (x) => cos(x, (c) => hasInd(c, ['pharma', 'biotech', 'ai', 'robotics'])),
    st: [
      st('a', '初報', [30, 60], '{co}の試験結果が別の試験で再現できず、開発の価値を見直し', { cfx: { shock: -0.1, growth: -0.02 }, nx: [go('ok', 0.4), go('ng', 0.6)] }),
      fin('ok', [60, 120], '{co}の再試験が成功', '再試験成功', { tone: 'pos', cfx: { shock: 0.08, growth: 0.02 } }),
      fin('ng', [40, 80], '{co}が開発を中止', '開発中止', { tone: 'neg', cfx: { eq: -0.03 } }),
    ],
  }),
  defS(89, '創薬ライセンスの段階報酬', {
    mode: 'sched', bw: 0.4,
    bg: '開発中の薬を他社に導出した企業が、開発の節目ごとに一時金を受け取ります。一時金は毎年の売上には加えません。', test: 'tests/themes_s.test.ts S89（一時金を経常の売上にしない）',
    elig: (x) => cos(x, (c) => hasInd(c, ['pharma', 'biotech'])),
    st: [
      st('a', '確定', [60, 120], '{co}の導出した薬が開発の節目に、一時金を受け取る予定', { nx: [go('ok', 0.7), go('ng', 0.3)] }),
      fin('ok', [5, 10], '{co}が節目の一時金を受け取る（一時的な収入）', '一時金', { tone: 'pos', cfx: { cash: 0.04, eq: 0.04, shock: 0.04 } }),
      fin('ng', [5, 10], '{co}の導出先が開発を中止、一時金は受け取れず', '導出先の中止', { tone: 'neg', cfx: { shock: -0.06 } }),
    ],
  }),
  defS(90, '部品の二社購買化', {
    mode: 'follow', bw: 0.4,
    bg: '供給の不安から、顧客が部品を2社から買うようにします。独占の契約が終わってから切り替えます。', test: 'tests/themes_s.test.ts S90（S26 から）',
    elig: (x) => coPairs(x, (c) => hasInd(c, ['chipdesign', 'foundry', 'memory', 'auto', 'semiequip', 'robotics', 'optical'])),
    st: [
      st('a', '初報', [40, 80], '{co}の顧客が部品の購買先を2社に分ける方針、{co2}も採用へ', { nx: [go('b', 1)] }),
      fin('b', [20, 40], '{co}の受注の一部が{co2}に移る', '受注の分散', { cfx: [{ rev: -0.03 }, { to: 'co2', rev: 0.03, shock: 0.03 }] }),
    ],
  }),
  defS(91, '長期電力購入契約の締結', {
    mode: 'corp', bw: 0.4,
    bg: '電力を多く使う企業が、長期間の固定単価で電力を買う契約を結びます。電力が値上がりするほど得になります。', test: 'tests/themes_s.test.ts S91（W71 から・→S29）',
    elig: (x) => cos(x, (c) => hasInd(c, ['foundry', 'memory', 'datacenter', 'mining', 'cloud', 'ai'])),
    st: [
      st('a', '確定', [40, 80], '{co}が長期の電力購入契約を締結、電力の単価を固定', { on: (x, k) => { k.v.p0 = Number(C(x, ctyOf(CO(x, k)!))?.infl ?? 2); }, nx: [go('up', 1, (x, k) => Number(C(x, ctyOf(CO(x, k)!))?.infl ?? 2) > Number(k.v.p0)), go('dn', 1)] }),
      fin('up', [80, 140], '電力の値上がりで{co}の固定契約が得に、工場が安定稼働', '固定単価の恩恵', { tone: 'pos', cfx: { margin: 0.015 }, sp: [{ th: 'S29', p: 0.5, lag: [20, 60] }] }),
      fin('dn', [80, 140], '電力が値下がりし、{co}の固定契約は割高に', '割高な契約', { tone: 'neg', cfx: { margin: -0.005 } }),
    ],
  }),
  defS(92, '遊休不動産の賃貸転換', {
    mode: 'corp', bw: 0.4,
    bg: '使っていない旧工場を改装して貸し出します。', test: 'tests/themes_s.test.ts S92',
    elig: (x) => cos(x, (c) => hasInd(c, [...MFG, 'retail'])),
    st: [
      st('a', '確定', [40, 80], '{co}が旧工場を改装して賃貸へ、改装費を支出', { cfx: { cash: -0.015 }, nx: [go('ok', 0.6), go('ng', 0.4)] }),
      fin('ok', [60, 120], '{co}の賃貸物件が埋まり、賃料の収入', '賃料収入', { tone: 'pos', cfx: { rev: 0.01, margin: 0.005 } }),
      fin('ng', [60, 120], '{co}の賃貸物件は空室が続く', '空室', { tone: 'neg', cfx: { margin: -0.003 } }),
    ],
  }),
  defS(93, '物流拠点の統廃合', {
    mode: 'corp', bw: 0.4,
    bg: '配送網の拠点が重なっています。', test: 'tests/themes_s.test.ts S93（S83 から）',
    elig: (x) => cos(x, (c) => consumerCo(c) || hasInd(c, ['logistics', 'foodmfg', 'beverage'])),
    st: [
      st('a', '確定', [40, 80], '{co}が物流拠点を統廃合、閉鎖費用を計上', { cfx: { cash: -0.01 }, nx: [go('ok', 0.6), go('ng', 0.4)] }),
      fin('ok', [60, 120], '{co}の配送費が下がる', '配送費の削減', { tone: 'pos', cfx: { margin: 0.015 } }),
      fin('ng', [60, 120], '{co}の一部地域で納期が悪化', '納期の悪化', { tone: 'neg', cfx: { rev: -0.02 } }),
    ],
  }),
  defS(94, '熟練職の大量退職', {
    mode: 'sched', bw: 0.4,
    bg: '同じ世代の熟練の職人がまとめて定年を迎えます。', test: 'tests/themes_s.test.ts S94',
    elig: (x) => cos(x, (c) => hasInd(c, [...MFG, 'construction', 'power'])),
    st: [
      st('a', '確定', [40, 80], '{co}で熟練の職人がまとめて定年退職', { nx: [go('ok', 0.5), go('ng', 0.5)] }),
      fin('ok', [60, 120], '{co}は技術の継承が進み、賃金の負担が減る', '賃金負担の減少', { tone: 'pos', cfx: { margin: 0.01 } }),
      fin('ng', [60, 120], '{co}の不良品が増える', '不良率の上昇', { tone: 'neg', cfx: { margin: -0.015, rev: -0.01 } }),
    ],
  }),
  defS(95, '決済手数料の新契約', {
    mode: 'sched', bw: 0.4,
    bg: '大手の加盟店と決済会社の手数料の契約が更新されます。', test: 'tests/themes_s.test.ts S95（W95 から・→S32）',
    elig: (x) => coPairs(x, (c) => consumerCo(c), (a, b) => hasInd(b, ['bank', 'software', 'cloud', 'cyber']) && b !== a),
    st: [
      st('a', '確定', [30, 60], '{co}が決済の手数料の新契約、決済会社{co2}は件数増と単価低下', { cfx: [{ margin: 0.008 }, { to: 'co2', rev: 0.01, margin: -0.01 }], sp: [{ th: 'S32', p: 0.4, lag: [10, 40] }], nx: [go('b', 1)] }),
      fin('b', [40, 80], '{co}の手数料の削減が利益に反映', '手数料の削減', { cfx: { margin: 0.004 } }),
    ],
  }),
  defS(96, '独占放映権の獲得', {
    mode: 'sched', bw: 0.4,
    bg: '人気の番組や競技の放映権の契約が満了します。権利料と会員の増加は契約の期間に合わせて計上します。', test: 'tests/themes_s.test.ts S96（期間に合わせる・更新見送り）',
    elig: (x) => cos(x, (c) => hasInd(c, ['entertainment', 'network', 'software'])),
    st: [
      st('a', '確定', [80, 160], '{co}が独占放映権を獲得、権利料を払い会員が増える', { cfx: { rev: 0.04, margin: -0.01, shock: 0.04 }, nx: [go('re', 0.5), go('end', 0.5)] }),
      fin('re', [20, 40], '{co}が放映権を更新', '更新', { tone: 'pos', cfx: { margin: 0.005 } }),
      fin('end', [20, 40], '{co}が放映権の更新を見送り、会員が減る', '更新見送り', { tone: 'neg', cfx: { rev: -0.04, margin: 0.01 } }),
    ],
  }),
  defS(97, '保証期間の延長競争', {
    mode: 'corp', bw: 0.4,
    bg: '同じ業種の企業が製品の保証期間を延ばし合っています。', test: 'tests/themes_s.test.ts S97（販売の増加と数期後の修理費）',
    elig: (x) => cos(x, (c) => hasInd(c, ['auto', 'ev', 'robotics', 'retail'])),
    st: [
      st('a', '確定', [60, 120], '{co}が保証期間を延長、販売が伸びる', { cfx: { rev: 0.03 }, nx: [go('b', 1)] }),
      fin('b', [120, 240], '{co}の延長した保証の修理費が増える', '修理費の増加', { cfx: { margin: -0.012 } }),
    ],
  }),
  defS(98, '資産売却後のリースバック', {
    mode: 'corp', bw: 0.4,
    bg: '工場を持つ企業が、工場を売ってそのまま借りて使います。', test: 'tests/themes_s.test.ts S98（売却代金→賃借料）',
    elig: (x) => cos(x, (c) => hasInd(c, [...MFG, 'retail', 'hotel']) && cut(c)),
    st: [
      st('a', '確定', [20, 40], '{co}が工場を売却して借り戻す、売却代金を受け取る', { cfx: { cash: 0.06, eq: 0.01 }, nx: [go('b', 1)] }),
      fin('b', [60, 120], '{co}が賃借料を支払い、利益率がやや下がる', '賃借料', { cfx: { margin: -0.008 } }),
    ],
  }),
  defS(99, '災害保険金の査定決着', {
    mode: 'follow', bw: 0, ext: ['dis_m_quake', 'dis_l_megaquake', 'dis_s_typhoon', 'dis_s_flood', 'flood', 'typhoon'],
    bg: '災害で被害を受けた企業の保険金の請求の査定が終わります。認められた額を1回だけ受け取ります。', test: 'tests/themes_s.test.ts S99（1回だけ入金・否認で自己負担。W23 から）',
    elig: (x) => cos(x, (c) => hasInd(c, [...MFG, 'retail', 'logistics', 'power', 'realestate', 'hotel'])),
    st: [
      st('a', '初報', [40, 80], '{co}が災害の被害で保険金を請求、査定を待つ', { on: (x, k) => { k.v.amt = Math.round((CO(x, k)?.revenue ?? 0) * 0.03); }, cfx: { cash: -0.03 }, nx: [go('ok', 0.7), go('ng', 0.3)] }),
      fin('ok', [10, 20], '{co}の保険金の査定が決着、認定額を受け取る', '保険金の受け取り', { tone: 'pos', on: (x, k) => { const c = CO(x, k); if (c && !k.v.paid) { c.cash = (c.cash ?? 0) + Number(k.v.amt) * (0.6 + x.r() * 0.4); k.v.paid = 1; } } }),
      fin('ng', [10, 20], '{co}の保険金の請求は否認、被害は自社で負担', '否認', { tone: 'neg', cfx: { eq: -0.02 } }),
    ],
  }),
  defS(100, '長期保守契約の更新集中', {
    mode: 'sched', bw: 0.4,
    bg: '過去に売った設備の保守契約が、同じ時期にまとめて更新を迎えます。', test: 'tests/themes_s.test.ts S100（W100 から・→S84）',
    elig: (x) => coPairs(x, (c) => hasInd(c, ['semiequip', 'robotics', 'aero', 'power', 'datacenter', 'network', 'construction'])),
    st: [
      st('a', '確定', [40, 80], '{co}の保守契約の更新が集中、更新率に注目', { on: (x, k) => { k.v.rt = Math.round(60 + x.r() * 35); }, nx: [go('ok', 1, (x, k) => Number(k.v.rt) >= 75), go('ng', 1)] }),
      fin('ok', [20, 40], '{co}の保守契約の更新率は{rt}%、保守の収入が続く', '更新が多い', { tone: 'pos', cfx: { margin: 0.01 } }),
      fin('ng', [20, 40], '{co}の保守契約の更新率は{rt}%、契約を失い競合{co2}と価格競争へ', '契約を失う', { tone: 'neg', cfx: { rev: -0.04 }, sp: [{ th: 'S84', p: 0.8, lag: [10, 30] }] }),
    ],
  }),
];

function vote(x: Ctx, k: ThCase): string {
  const c = CO(x, k);
  const mine = c ? held(x, c) / Math.max(1, c.shares) : 0;
  let a = 0.5 + (x.r() - 0.5) * 0.3, b = 1 - a;
  if (k.v.ch === 'grow') a += mine; else if (k.v.ch === 'eff') b += mine;
  return a >= b ? 'grow' : 'eff';
}
