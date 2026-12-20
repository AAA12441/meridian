// 世界経済テーマ W01〜W50（W01〜W40 は前回案を継承し、既存イベントの後に新しい段階・波及・結末を足す）
import { defW, st, fin, go } from './dsl';
import { C, cs, big, ctys, pairs, isEm, res, indW, wInfl, wStress, comLvl, gdp, EM } from './h';
import { HOME } from '../wx/countries';
import type { Ctx, ThCase, ThDef } from './types';
import type { CountryState } from '../wx/types';

const K = (x: Ctx, k: ThCase) => C(x, k.t.c)!;
const helped = (c?: CountryState) => !!c && (c.cbStance === 'emergency' || c.cbStance === 'cut' || c.cbStance === 'qe' || c.policies.some((p) => p.kind === 'rescue' || p.kind === 'stimulus'));
const any = (x: Ctx) => cs(x).map((c) => ({ c: c.id }));
const bigT = (x: Ctx, n = 8) => big(x, n).map((c) => ({ c: c.id }));

export const W_DEFS_1: ThDef[] = [
  defW(1, 'AI産業革命', {
    mode: 'follow', ext: ['ai_revolution', 'tec_m_ai_boom', 'tec_l_ai_break'], extP: 0.6, extLag: [20, 60], imp: 3, sev: 4, pre: true,
    bg: 'AI革命の後、各国の企業がAIの設備投資に資金を集中させています。', test: 'tests/themes_w.test.ts W01（続編の予約・電力不足の分岐→W15）',
    elig: (x) => bigT(x, 10),
    st: [
      st('a', '初報', [40, 70], '{c}でAI向けの設備投資が集中、半導体と電力の受注が過去最高に', { b: 'AI向けの受注は過去最高ですが、受注は工場の稼働とは別です。工場への送電の増強が間に合うかが次の焦点です。', wfx: { ind: { ai: 6, foundry: 4, datacenter: 5, power: 4 }, gap: 0.01 }, nx: [go('ok', 1, (x, k) => K(x, k).unemp < 7), go('pw', 1)] }),
      fin('ok', [120, 200], '{c}でAI導入企業の生産性が改善、利益率が上向く', '生産性改善', { tone: 'pos', wfx: { prod: 0.00004, gap: 0.006, stk: 0.0008 } }),
      fin('pw', [90, 160], '{c}でAI投資に電力が追いつかず、事務職の採用抑制で消費が鈍る', '電力不足と雇用悪化', { tone: 'neg', wfx: { senti: -0.12, gap: -0.006, ind: { power: 5 } }, sp: [{ th: 'W15', p: 0.6, lag: [10, 30] }] }),
    ],
  }),
  defW(2, '世界同時金融危機', {
    mode: 'follow', ext: ['global_crisis', 'fin_l_bank_run'], extP: 0.5, extLag: [15, 40], imp: 3, sev: 5, grave: true, pre: false,
    bg: '既存の金融危機の後、複数の国で銀行の経営が同時に悪化しています。', test: 'tests/themes_w.test.ts W02（協調支援の有無で分岐）',
    elig: (x) => bigT(x, 6),
    st: [
      st('a', '初報', [30, 50], '複数国の銀行で資金繰りが悪化、国際融資が縮小', { wfx: { stress: 0.003, gap: -0.01, at: 'big', ws: -0.1 }, nx: [go('ok', 1, (x, k) => helped(K(x, k))), go('ng', 1, (x, k) => !helped(K(x, k)))] }),
      fin('ok', [60, 100], '各国の協調支援で銀行の資金繰りが回復', '協調支援で回復', { tone: 'pos', wfx: { stress: -0.002, at: 'big', ws: 0.06 } }),
      fin('ng', [90, 150], '支援の遅れで信用収縮が長引き、不動産と設備投資が落ち込む', '不動産・設備投資へ波及', { tone: 'neg', wfx: { hpi: -0.0012, gap: -0.012, at: 'big', ind: { construction: -6, realestate: -6 } } }),
    ],
  }),
  defW(3, '第三次石油危機', {
    mode: 'follow', ext: ['oil_shortage', 'ene_l_oil_shock'], extP: 0.5, extLag: [20, 50], imp: 3, sev: 5, grave: true,
    bg: '原油の供給不足が長期化しています。', test: 'tests/themes_w.test.ts W03（備蓄放出／長期化→W32）',
    elig: (x) => [{ c: HOME }],
    st: [
      st('a', '初報', [30, 50], '原油不足が長期化、主要国が戦略備蓄の放出を協議', { wfx: { comS: { crude: 8 }, infl: 0.002, at: 'all', ws: -0.06 }, nx: [go('rel', 1, (x) => comLvl(x, 'crude') < 1.6), go('long', 1)] }),
      fin('rel', [40, 70], '戦略備蓄の放出で原油価格が一時的に落ち着く', '備蓄放出で緩和', { tone: 'pos', wfx: { comS: { crude: -4 } } }),
      fin('long', [120, 200], '原油不足が続き運輸コストが上昇、省エネ投資が広がる', '長期化と省エネ投資', { tone: 'neg', wfx: { comS: { crude: 6 }, infl: 0.0015, at: 'all', ind: { renew: 5, logistics: -4, shipping: -3 } }, sp: [{ th: 'W32', p: 0.55, lag: [20, 50], if: (x) => comLvl(x, 'natgas') > 1.05 }] }),
    ],
  }),
  defW(4, '宇宙開発競争', {
    mode: 'follow', ext: ['space_boom', 'tec_m_space_invest'], extP: 0.5, extLag: [30, 80], sev: 3, pre: true,
    bg: '宇宙産業の拡大を受けて、複数の国が宇宙開発の予算を増やしています。', test: 'tests/themes_w.test.ts W04（打上げ成功／失敗→S26）',
    elig: (x) => bigT(x, 8),
    st: [
      st('a', '初報', [40, 80], '{c}が宇宙開発の予算を拡大、通信・精密機器に発注', { wfx: { ind: { space: 7, network: 2, aero: 3 } }, sp: [{ th: 'S26', p: 0.5, lag: [10, 40] }], nx: [go('ok', 0.6), go('ng', 0.4)] }),
      fin('ok', [100, 160], '{c}の大型ロケットの打上げが成功、民間の衛星需要が広がる', '打上げ成功', { tone: 'pos', wfx: { ind: { space: 6, network: 3 } } }),
      fin('ng', [60, 100], '{c}の打上げが失敗、宇宙予算の縮小が議論に', '打上げ失敗', { tone: 'neg', wfx: { ind: { space: -6 } } }),
    ],
  }),
  defW(5, '世界食料危機', {
    mode: 'follow', ext: ['food_spike', 'crop_fail', 'dis_m_crop_fail'], extP: 0.45, extLag: [20, 50], imp: 3, sev: 4,
    bg: '食料価格の高騰と穀物輸出国の不作が重なっています。', test: 'tests/themes_w.test.ts W05（代替調達／長期化→W33）',
    elig: (x) => ctys(x, (c) => res(c.id, 'wheat') + res(c.id, 'rice') > 4),
    st: [
      st('a', '初報', [30, 50], '{c}が穀物の輸出を制限、輸入国で食品価格が上昇', { wfx: { comS: { wheat: 8, rice: 6 }, infl: 0.0015, at: 'all' }, nx: [go('ok', 1, (x) => comLvl(x, 'wheat') < 1.5), go('long', 1)] }),
      fin('ok', [40, 80], '代替の調達先が見つかり、食料不足が解消に向かう', '代替調達で解消', { tone: 'pos', wfx: { comS: { wheat: -3 } } }),
      fin('long', [100, 160], '食料高が長引き、小売の粗利が悪化', '長期化', { tone: 'neg', wfx: { infl: 0.001, at: 'all', ind: { retail: -4, restaurant: -4, foodmfg: -3 } }, sp: [{ th: 'W33', p: 0.4, lag: [120, 200] }] }),
    ],
  }),
  defW(6, '核融合の商用化', {
    mode: 'follow', ext: ['fusion', 'ene_h_fusion'], extP: 0.7, extLag: [60, 120], imp: 3, sev: 4, pre: true,
    bg: '核融合技術の進展の後、実証設備が完成しました。商用化の成否が焦点です（技術の進展そのものは既存の出来事）。', test: 'tests/themes_w.test.ts W06（成功／延期）',
    elig: (x) => bigT(x, 8),
    st: [
      st('a', '初報', [60, 100], '{c}で核融合の実証設備が完成、商用運転の審査へ', { wfx: { ind: { nuclear: 4, power: 2 } }, nx: [go('ok', 0.45), go('ng', 0.55)] }),
      fin('ok', [200, 320], '{c}で核融合発電の商用運転が始まる、工業用電力の価格が下がる', '商用化に成功', { tone: 'pos', wfx: { prod: 0.00004, comD: { natgas: -5, coal: -5 }, gap: 0.006, ind: { power: 3 } } }),
      fin('ng', [120, 200], '{c}の核融合の商用化が延期、建設費が膨らみ燃料需要は続く', '延期', { tone: 'neg', wfx: { ind: { nuclear: -5 }, comD: { natgas: 3 } } }),
    ],
  }),
  defW(7, '新興国の経済大国化', {
    mode: 'follow', ext: ['em_boom', 'fin_h_super_cycle'], extP: 0.4, extLag: [120, 240], imp: 2, sev: 4,
    bg: '高い成長が複数年にわたって続いた新興国です。', test: 'tests/themes_w.test.ts W07（インフラ不足で通貨反落）',
    elig: (x) => ctys(x, (c) => isEm(c.id) && c.growth > 3),
    st: [
      st('a', '初報', [80, 140], '{c}に海外資金が流入、内需が急拡大', { wfx: { fx: 0.0006, gap: 0.01, stk: 0.001 }, nx: [go('ok', 1, (x, k) => K(x, k).infl < 6), go('ng', 1)] }),
      fin('ok', [120, 200], '{c}が内需中心の成長に移行、経済大国の仲間入り', '大国化', { tone: 'pos', wfx: { prod: 0.00003, gap: 0.004 } }),
      fin('ng', [80, 140], '{c}でインフラ不足から物価が上がり、通貨が反落', 'インフラ不足で反落', { tone: 'neg', wfx: { infl: 0.002, fx: -0.0008 } }),
    ],
  }),
  defW(8, '人口減少時代', {
    mode: 'follow', ext: ['aging', 'soc_m_aging'], extP: 0.4, extLag: [60, 120], sev: 3,
    bg: '高齢化と労働力の不足が長く続いています。', test: 'tests/themes_w.test.ts W08（移民の流入で緩和）',
    elig: (x) => ctys(x, (c) => c.popG < 0.3),
    st: [
      st('a', '初報', [120, 200], '{c}で人口減少が加速、住宅需要が減り介護・自動化の需要が増える', { wfx: { hpi: -0.0005, ind: { robotics: 4, pharma: 2, realestate: -3 } }, nx: [go('ok', 1, (x, k) => K(x, k).unemp > 5), go('ng', 1)] }),
      fin('ok', [120, 200], '{c}で移住者の流入が増え、一部の地域で人口減少が緩和', '移住で緩和', { tone: 'pos', wfx: { hpi: 0.0003 } }),
      fin('ng', [120, 200], '{c}で働き手の不足が続き、自動化投資が加速', '自動化の加速', { wfx: { ind: { robotics: 4 }, gap: -0.003 } }),
    ],
  }),
  defW(9, '超低金利時代', {
    mode: 'draw', ext: ['fin_l_qe'], extP: 0.35, imp: 2, sev: 4, bw: 0.8, pre: true,
    bg: '物価が低いまま、中央銀行が利下げを続けています。', test: 'tests/themes_w.test.ts W09（出口→W36）',
    elig: (x) => ctys(x, (c) => c.rate < 1.2 && c.infl < 2.5),
    st: [
      st('a', '初報', [100, 180], '{c}で超低金利が長期化、住宅と成長株に資金が流入', { wfx: { hpi: 0.0008, stk: 0.0008, ind: { bank: -4, realestate: 4 } }, nx: [go('exit', 1)] }),
      fin('exit', [80, 140], '{c}が低金利の出口へ、借換えの負担が増える見通し', '出口', { wfx: { hpi: -0.0004, yld: 0.002 }, sp: [{ th: 'W36', p: 0.6, lag: [30, 80] }] }),
    ],
  }),
  defW(10, '基軸通貨の交代', {
    imp: 3, sev: 4, bw: 0.4, cool: 2400, pre: true,
    bg: '主要通貨の信用が低下し、貿易決済で別の通貨の存在感が増しています。', test: 'tests/themes_w.test.ts W10（段階的な移行／頓挫）',
    elig: (x) => pairs(x, (a, b) => gdp(a) > gdp(b) * 0 && a.id === 'armelia' && b.id !== a.id && gdp(b) > gdp(a) * 0.5 && b.rating < a.rating + 1, 4),
    st: [
      st('a', '初報', [80, 140], '貿易決済で{c2}の通貨の比率が上昇、{c}の通貨の地位が揺らぐ', { wfx: { fx: -0.0004, at: 'c', infl: 0.0006 }, nx: [go('b', 0.6), go('stop', 0.4)] }),
      st('b', '続報', [120, 200], '決済通貨の移行が段階的に進む、{c2}の通貨高と{c}の輸入物価上昇', { wfx: { fx: 0.0006, at: 'c2' }, nx: [go('done', 1)] }),
      fin('done', [80, 120], '国際決済での{c2}の通貨の比率が大きく上昇、移行が一段落', '移行', { wfx: { stk: 0.0005, at: 'c2' } }),
      fin('stop', [40, 80], '{c2}の通貨への移行が頓挫、決済比率は元に戻る', '移行の頓挫', { wfx: { fx: 0.0003, at: 'c' } }),
    ],
  }),
  defW(11, '週休3日制', {
    sev: 3, bw: 0.8, pre: true,
    bg: '人手不足の国で、週休3日制の試験導入が始まります。', test: 'tests/themes_w.test.ts W11（普及／撤回）',
    elig: (x) => ctys(x, (c) => c.unemp < 4.5 && c.gap > -1),
    st: [
      st('a', '初報', [80, 120], '{c}で週休3日制の試験導入、観光・娯楽の需要が増加', { wfx: { tour: 0.06, ind: { entertainment: 4, hotel: 3, restaurant: 2 } }, nx: [go('ok', 1, (x, k) => K(x, k).prod > 1), go('ng', 1)] }),
      fin('ok', [120, 200], '{c}で生産性が補い週休3日制が普及', '普及', { tone: 'pos', wfx: { senti: 0.08, ind: { entertainment: 3 } } }),
      fin('ng', [60, 100], '{c}で製造原価が上がり週休3日制の試験を撤回', '撤回', { tone: 'neg', wfx: { gap: -0.003 } }),
    ],
  }),
  defW(12, '不老化技術の発見', {
    ext: ['drug_success'], extP: 0.2, imp: 3, sev: 3, bw: 0.4, cool: 2400,
    bg: '先端医療の研究で、健康寿命を延ばす治療の候補が見つかりました。', test: 'tests/themes_w.test.ts W12（承認／失敗）',
    elig: (x) => ctys(x, (c) => indW(c.id, 'biotech') + indW(c.id, 'pharma') > 3),
    st: [
      st('a', '初報', [80, 140], '{c}の研究機関が健康寿命を延ばす治療を発表、臨床試験へ', { wfx: { ind: { biotech: 6, pharma: 3 } }, nx: [go('ok', 0.35), go('ng', 0.65)] }),
      fin('ok', [160, 240], '{c}で健康寿命を延ばす治療が承認、医療需要が増える', '承認', { tone: 'pos', wfx: { ind: { biotech: 6, pharma: 4, insurance: -2 } } }),
      fin('ng', [60, 100], '{c}の不老化治療が臨床試験で失敗、研究費の負担が残る', '臨床試験で失敗', { tone: 'neg', wfx: { ind: { biotech: -6 } } }),
    ],
  }),
  defW(13, '主要運河の閉鎖', {
    ext: ['logistics_chaos', 'int_m_logistics_chaos'], extP: 0.3, imp: 3, sev: 4, bw: 0.7,
    bg: '海運が集中する運河で事故が起き、通航が止まりました（突発）。', test: 'tests/themes_w.test.ts W13（迂回→再開で運賃反落・S31）',
    elig: (x) => [{ c: 'alzahra' as const }, { c: 'aztelia' as const }].filter((t) => C(x, t.c)),
    st: [
      st('a', '初報', [20, 50], '{c}近くの主要運河が事故で閉鎖、船舶が迂回し運賃と燃料需要が上昇', { wfx: { ind: { shipping: 8, retail: -3 }, comD: { crude: 4 }, infl: 0.001, at: 'all' }, sp: [{ th: 'S31', p: 0.5, lag: [10, 30] }], nx: [go('re', 1)] }),
      fin('re', [40, 70], '運河の通航が再開、滞留した在庫が一斉に到着し運賃が反落', '再開と運賃反落', { wfx: { ind: { shipping: -6, retail: 2 } }, sp: [{ th: 'W14', p: 0.5, lag: [30, 80] }] }),
    ],
  }),
  defW(14, '海運の供給過剰', {
    mode: 'follow', ext: ['ene_l_oil_glut'], extP: 0.1, sev: 3,
    bg: '高い運賃の後、新しく造った船が一斉に完成しています。', test: 'tests/themes_w.test.ts W14（減便で均衡）',
    elig: (x) => bigT(x, 3),
    st: [
      st('a', '初報', [60, 100], '新造船の竣工が集中、海運の運賃が下落し輸入小売の原価が改善', { wfx: { ind: { shipping: -7, retail: 3 } }, nx: [go('ok', 1)] }),
      fin('ok', [60, 100], '海運各社が減便、運賃の需給が均衡に戻る', '減便で均衡', { wfx: { ind: { shipping: 3 } } }),
    ],
  }),
  defW(15, '送電網の限界', {
    ext: ['power_short', 'ene_m_power_short'], extP: 0.3, sev: 4, bw: 0.7, pre: true,
    bg: '電力需要が供給能力の限界に近づいています。', test: 'tests/themes_w.test.ts W15（増強／再燃→S30）',
    elig: (x) => bigT(x, 10),
    st: [
      st('a', '初報', [40, 80], '{c}で送電網が限界に、工場に稼働制限・送電設備に特需', { wfx: { gap: -0.006, ind: { power: 6, construction: 2, foundry: -3 } }, nx: [go('ok', 0.55), go('ng', 0.45)] }),
      fin('ok', [60, 100], '{c}の送電網の増強が完了、工場の稼働制限を解除', '増強完了', { tone: 'pos', wfx: { gap: 0.004 } }),
      fin('ng', [60, 100], '{c}で電力不足が再燃、新工場の稼働に遅れ', '電力不足の再燃', { tone: 'neg', wfx: { gap: -0.004 }, sp: [{ th: 'S30', p: 0.65, lag: [5, 25] }] }),
    ],
  }),
  defW(16, '水資源の争奪', {
    ext: ['drought', 'dis_m_drought'], extP: 0.35, sev: 3, bw: 0.7,
    bg: '雨の少ない地域に工場が集中し、水の奪い合いが起きています。', test: 'tests/themes_w.test.ts W16',
    elig: (x) => ctys(x, (c) => indW(c.id, 'foundry') + indW(c.id, 'agri') > 3),
    st: [
      st('a', '初報', [40, 80], '{c}で農業と半導体工場に取水制限', { wfx: { ind: { agri: -4, foundry: -4, construction: 2 }, gap: -0.004 }, nx: [go('ok', 1, (x, k) => K(x, k).tech > 1), go('ng', 1)] }),
      fin('ok', [60, 100], '{c}で水の再利用設備に投資した地域から回復', '再利用設備で回復', { tone: 'pos', wfx: { gap: 0.003 } }),
      fin('ng', [60, 100], '{c}の取水制限が長引き、工場の移転が議論に', '長期化', { tone: 'neg', wfx: { gap: -0.003 } }),
    ],
  }),
  defW(17, '炭素国境税', {
    mode: 'sched', ext: ['ene_m_carbon_tax', 'dis_m_env_rule'], extP: 0.3, sev: 4, bw: 0.7, pre: true,
    bg: '大きな市場が、排出の多い輸入品に課税すると予告しました。', test: 'tests/themes_w.test.ts W17（予告→駆け込み→発効）',
    elig: (x) => ctys(x, (c) => ['lumiere', 'eisen', 'albion', 'armelia', 'nederia'].includes(c.id)),
    st: [
      st('a', '確定', [60, 80], '{c}が炭素国境税を予告、発効前に駆け込み輸出', { wfx: { ind: { mining: 2, foodmfg: 1 }, comD: { coal: 3 } }, nx: [go('b', 1)] }),
      fin('b', [120, 200], '{c}の炭素国境税が発効、排出の多い産業の競争力が低下', '発効', { wfx: { ind: { mining: -4, oilgas: -3, renew: 4 }, comD: { coal: -5 } } }),
    ],
  }),
  defW(18, 'レアメタル再資源化', {
    mode: 'follow', ext: ['rareearth_short', 'ene_m_rare_ctrl'], extP: 0.4, extLag: [40, 90], sev: 3,
    bg: '資源価格の高止まりで、使用済み製品から金属を回収する技術に注目が集まっています。', test: 'tests/themes_w.test.ts W18',
    elig: (x) => bigT(x, 8),
    st: [
      st('a', '初報', [60, 100], '{c}でレアメタルの回収設備の受注が急増', { wfx: { ind: { construction: 2 }, comS: { rareearth: -2 } }, nx: [go('ok', 0.5), go('ng', 0.5)] }),
      fin('ok', [100, 160], '{c}で回収の量産に成功、採掘企業の価格の優位が縮小', '量産成功', { tone: 'pos', wfx: { comS: { rareearth: -5, lithium: -3 }, ind: { mining: -3 } } }),
      fin('ng', [60, 100], '{c}の回収技術は量産でつまずき、資源高が続く', '量産でつまずく', { tone: 'neg', wfx: { comS: { rareearth: 2 } } }),
    ],
  }),
  defW(19, '大規模な債務再編', {
    mode: 'follow', ext: ['fin_h_debt_crisis', 'currency_crisis'], extP: 0.4, imp: 3, sev: 4,
    bg: '債務の多い国で、利払いの負担が限界に近づいています。', test: 'tests/themes_w.test.ts W19（合意／決裂）',
    elig: (x) => ctys(x, (c) => c.debt > 80 || c.rating > 4),
    st: [
      st('a', '初報', [40, 70], '{c}が債務再編を要請、債権国の銀行に損失', { wfx: { stress: 0.002, at: 'big', ind: { bank: -4 } }, nx: [go('ok', 0.6), go('ng', 0.4)] }),
      fin('ok', [60, 100], '{c}の債務再編が合意、通貨が安定', '合意', { tone: 'pos', wfx: { fx: 0.0006, stress: -0.002 } }),
      fin('ng', [60, 100], '{c}の債務再編交渉が決裂、資金流出が加速', '決裂', { tone: 'neg', wfx: { fx: -0.001, stk: -0.0015, stress: 0.002 } }),
    ],
  }),
  defW(20, '協調為替介入', {
    sev: 4, bw: 0.6, pre: false,
    bg: '複数の国の為替相場が急に大きく動いています。', test: 'tests/themes_w.test.ts W20（金利差で反転）',
    elig: (x) => ctys(x, (c) => Math.abs(Math.log(c.fx / c.fxPrev)) > 0.004 || c.id === HOME),
    st: [
      st('a', '初報', [20, 40], '主要国が協調して為替介入、{c}の通貨の変動が縮小', { wfx: { fx: 0.0008, ws: 0.05 }, nx: [go('ok', 1, (x, k) => Math.abs(K(x, k).rate - (C(x, 'armelia')?.rate ?? 0)) < 2.5), go('ng', 1)] }),
      fin('ok', [40, 80], '協調介入の後、{c}の為替は落ち着いた動きに', '変動縮小', { tone: 'pos' }),
      fin('ng', [40, 80], '金利差が残り{c}の通貨が反転、輸入企業の採算が悪化', '金利差で反転', { tone: 'neg', wfx: { fx: -0.0008, ind: { retail: -2 } } }),
    ],
  }),
  defW(21, '金融引き締めの時差', {
    sev: 3, bw: 0.7,
    bg: '主要国の金融政策が逆の方向に動いています。', test: 'tests/themes_w.test.ts W21',
    elig: (x) => pairs(x, (a, b) => a.rate - b.rate > 2.5 && gdp(a) > 100 && gdp(b) > 100, 6),
    st: [
      st('a', '初報', [60, 100], '{c}と{c2}の金利差が拡大、高金利の{c}に資金が移る', { wfx: { fx: 0.0006, at: 'c' }, nx: [go('b', 1)] }),
      fin('b', [40, 80], '{c}の政策転換で資金の巻き戻しが集中', '巻き戻し', { tone: 'neg', wfx: { fx: -0.0008, stk: -0.0008, at: 'c' } }),
    ],
  }),
  defW(22, '預金流出と信用収縮', {
    mode: 'follow', ext: ['bank_failure', 'fin_m_credit_worry'], extP: 0.35, sev: 4,
    bg: '銀行への不安が広がり、預金金利の差も開いています。', test: 'tests/themes_w.test.ts W22（流動性支援→沈静化／遅れ→W02）',
    elig: (x) => ctys(x, (c) => c.stress > 0.15 || c.id === HOME),
    st: [
      st('a', '初報', [20, 40], '{c}で弱い銀行から預金が流出、資金調達の負担が増加', { wfx: { stress: 0.003, ind: { bank: -5 } }, nx: [go('ok', 1, (x, k) => helped(K(x, k))), go('ng', 1)] }),
      fin('ok', [40, 70], '{c}の当局が流動性を供給、預金流出が沈静化', '流動性支援で沈静化', { tone: 'pos', wfx: { stress: -0.002 } }),
      fin('ng', [60, 100], '{c}で支援が遅れ、中小企業の投資が縮小', '投資の縮小', { tone: 'neg', wfx: { gap: -0.008 }, sp: [{ th: 'W02', p: 0.25, lag: [20, 50] }] }),
    ],
  }),
  defW(23, '保険の引受危機', {
    mode: 'follow', ext: ['typhoon', 'flood', 'dis_l_superstorm', 'dis_l_megaquake', 'dis_m_quake'], extP: 0.3, sev: 3,
    bg: '同じ地域に災害が集中しています。', test: 'tests/themes_w.test.ts W23（公的補償／撤退）',
    elig: (x) => any(x),
    st: [
      st('a', '初報', [40, 70], '{c}で保険会社が災害保険の引受を制限、保険料と建設費が上昇', { wfx: { infl: 0.0006, ind: { insurance: -4, construction: 2 } }, sp: [{ th: 'S99', p: 0.5, lag: [15, 40] }], nx: [go('ok', 0.55), go('ng', 0.45)] }),
      fin('ok', [60, 100], '{c}で公的な補償制度が創設、保険市場が回復', '公的補償', { tone: 'pos', wfx: { ind: { insurance: 3 } } }),
      fin('ng', [60, 100], '{c}で保険会社が撤退、住宅投資が減少', '撤退', { tone: 'neg', wfx: { hpi: -0.0006, gap: -0.003 } }),
    ],
  }),
  defW(24, '国際スポーツ大会', {
    mode: 'sched', imp: 2, sev: 3, bw: 0.6, cool: 1440, pre: true,
    bg: '大きな国際スポーツ大会の開催地が決まりました。', test: 'tests/themes_w.test.ts W24（建設→開催→施設過剰／観光定着）',
    elig: (x) => ctys(x, (c) => gdp(c) > 50),
    st: [
      st('a', '確定', [160, 220], '{c}が国際スポーツ大会の開催地に、競技場の建設が始まる', { wfx: { ind: { construction: 5 }, gap: 0.004 }, nx: [go('b', 1)] }),
      st('b', '続報', [20, 30], '{c}で国際スポーツ大会が開幕、旅行・小売の需要が急増', { wfx: { tour: 0.12, ind: { hotel: 6, retail: 3, entertainment: 4 } }, nx: [go('ok', 0.5), go('ng', 0.5)] }),
      fin('ok', [100, 160], '大会後も{c}に観光客が定着', '観光定着', { tone: 'pos', wfx: { tour: 0.05 } }),
      fin('ng', [100, 160], '大会後の{c}で施設が余り、維持費が重荷に', '施設過剰', { tone: 'neg', wfx: { ind: { construction: -3 }, gap: -0.002 } }),
    ],
  }),
  defW(25, '観光公害と入国制限', {
    mode: 'follow', ext: ['tourism_boom', 'soc_m_inbound_up'], extP: 0.35, extLag: [60, 120], sev: 3,
    bg: '観光ブームが長く続き、住民の生活に影響が出ています。', test: 'tests/themes_w.test.ts W25',
    elig: (x) => ctys(x, (c) => c.tourism > 1.05),
    st: [
      st('a', '初報', [60, 100], '{c}が観光客の入国を制限、宿泊需要が近隣国へ移る', { wfx: { tour: -0.08, ind: { hotel: -3 } }, nx: [go('ok', 0.5), go('ng', 0.5)] }),
      fin('ok', [60, 100], '{c}が入国制限を緩和、観光が回復', '規制緩和', { tone: 'pos', wfx: { tour: 0.05 } }),
      fin('ng', [80, 140], '{c}の入国制限が長引き、航空便が減少', '長期化', { tone: 'neg', wfx: { tour: -0.05, ind: { aero: -2 } } }),
    ],
  }),
  defW(26, '巨大都市の家賃危機', {
    sev: 3, bw: 0.8,
    bg: '大都市の住宅費が所得よりも速く上がっています。', test: 'tests/themes_w.test.ts W26',
    elig: (x) => ctys(x, (c) => c.hpiMom > 3 || c.hpi > 1.2),
    st: [
      st('a', '初報', [60, 100], '{c}の大都市で家賃が急騰、可処分所得が減り小売が低迷', { wfx: { senti: -0.1, ind: { retail: -3, restaurant: -2 } }, nx: [go('ok', 0.5), go('ng', 0.5)] }),
      fin('ok', [80, 120], '{c}で住宅の供給が増え、家賃の上昇が緩和', '供給増で緩和', { tone: 'pos', wfx: { hpi: -0.0004, ind: { construction: 3 } } }),
      fin('ng', [80, 120], '{c}で企業と住民の郊外移転が進む', '郊外移転', { wfx: { ind: { realestate: -2, logistics: 2 } } }),
    ],
  }),
  defW(27, '技術者の大移動', {
    sev: 3, bw: 0.8,
    bg: '国同士の賃金の差が広がっています。', test: 'tests/themes_w.test.ts W27',
    elig: (x) => pairs(x, (a, b) => a.tech > b.tech && a.wage > b.wage * 1.3 && gdp(b) > 50, 8),
    st: [
      st('a', '初報', [60, 120], '{c2}の技術者が{c}へ流出、{c}の研究能力と住宅需要が増える', { wfx: { prod: 0.00002, hpi: 0.0004, at: 'c' }, nx: [go('raise', 0.5), go('delay', 0.5)] }),
      fin('raise', [60, 100], '{c2}が技術者の賃上げで流出に歯止め', '流出国の賃上げ', { wfx: { infl: 0.0005, at: 'c2' } }),
      fin('delay', [60, 100], '{c2}で開発計画の延期が相次ぐ', '流出国で開発延期', { tone: 'neg', wfx: { prod: -0.00002, at: 'c2' } }),
    ],
  }),
  defW(28, '製造業の国内回帰', {
    ext: ['int_m_relocate'], extP: 0.35, sev: 3, bw: 0.7,
    bg: '関税と輸送費の高止まりで、工場を国内に戻す動きが出ています。', test: 'tests/themes_w.test.ts W28',
    elig: (x) => bigT(x, 6),
    st: [
      st('a', '初報', [80, 140], '{c}で工場の国内回帰が相次ぎ、建設・機械に先行需要', { wfx: { ind: { construction: 5, robotics: 3 }, gap: 0.004 }, nx: [go('ok', 1, (x, k) => K(x, k).unemp > 4), go('ng', 1)] }),
      fin('ok', [100, 160], '{c}で回帰した工場が稼働、輸入への依存が低下', '稼働', { tone: 'pos', wfx: { gap: 0.003 } }),
      fin('ng', [60, 100], '{c}で賃金が高く、国内回帰の計画が縮小', '計画縮小', { tone: 'neg', wfx: { ind: { construction: -3 } } }),
    ],
  }),
  defW(29, '貿易圏の分裂', {
    mode: 'follow', ext: ['int_h_bloc_split', 'export_control', 'int_l_trade_war'], extP: 0.4, imp: 3, sev: 4,
    bg: '輸出規制が続き、貿易圏が分かれ始めています。', test: 'tests/themes_w.test.ts W29',
    elig: (x) => ctys(x, (c) => !['armelia', 'huaron'].includes(c.id) && gdp(c) > 30),
    st: [
      st('a', '初報', [80, 140], '貿易圏の分裂で圏内取引が増加、中立の{c}に中継需要', { wfx: { gap: 0.006, ind: { logistics: 3 }, at: 'c', ws: -0.06 }, nx: [go('b', 1)] }),
      fin('b', [80, 140], '圏外の供給企業が受注を失い、{c}の中継貿易は定着', '中継需要の定着', { wfx: { ind: { semiequip: -3, chipdesign: -2 } } }),
    ],
  }),
  defW(30, '海底通信網の断絶', {
    sev: 4, bw: 0.6, pre: false,
    bg: '通信回線が集中する海域で設備の事故が起きました（突発）。', test: 'tests/themes_w.test.ts W30',
    elig: (x) => bigT(x, 12),
    st: [
      st('a', '初報', [10, 25], '{c}周辺の海底通信ケーブルが断絶、決済とネットサービスが減速', { wfx: { gap: -0.006, ind: { cloud: -4, network: 5, software: -2 } }, nx: [go('ok', 0.6), go('ng', 0.4)] }),
      fin('ok', [20, 40], '迂回回線を確保、{c}の通信は正常化', '迂回回線', { tone: 'pos' }),
      fin('ng', [60, 120], '{c}の海底ケーブルの復旧が長期化、復旧工事の特需', '長期の復旧', { wfx: { ind: { network: 5, construction: 2 } } }),
    ],
  }),
  defW(31, 'データセンター空室問題', {
    mode: 'follow', ext: ['tec_m_dc_invest', 'tec_m_ai_winter', 'tec_m_chip_glut'], extP: 0.35, extLag: [80, 160], sev: 3,
    bg: 'AI投資の後、データセンターの需要の伸びが鈍っています。', test: 'tests/themes_w.test.ts W31',
    elig: (x) => bigT(x, 6),
    st: [
      st('a', '初報', [40, 80], '{c}でデータセンターの空室が増加、電力と半導体の予約が取り消し', { wfx: { ind: { datacenter: -7, foundry: -3, power: -2 } }, nx: [go('ok', 0.5), go('ng', 0.5)] }),
      fin('ok', [60, 100], '{c}で空いたデータセンターの用途転換が進み損失は縮小', '用途転換', { tone: 'pos', wfx: { ind: { datacenter: 3 } } }),
      fin('ng', [60, 100], '{c}のデータセンター事業者に減損が広がる', '減損', { tone: 'neg', wfx: { ind: { datacenter: -4 } } }),
    ],
  }),
  defW(32, '肥料価格の急騰', {
    mode: 'follow', ext: ['gas_spike', 'ene_m_gas_short'], extP: 0.35, sev: 3,
    bg: '天然ガスの高騰と作付けの時期が重なっています。', test: 'tests/themes_w.test.ts W32（補助金・豊作で回避／W05）',
    elig: (x) => bigT(x, 10),
    st: [
      st('a', '初報', [40, 60], '{c}で肥料価格が急騰、翌収穫期の供給減の懸念', { wfx: { ind: { agri: -4 }, comS: { wheat: 3, rice: 2 } }, nx: [go('ok', 1, (x) => comLvl(x, 'wheat') < 1.3), go('ng', 1)] }),
      fin('ok', [60, 100], '補助金と好天で{c}の収穫は平年並み、食料高を回避', '回避', { tone: 'pos' }),
      fin('ng', [60, 100], '{c}の収穫が減り、食品価格が上昇', '食料高', { tone: 'neg', wfx: { comS: { wheat: 5 }, infl: 0.001 }, sp: [{ th: 'W05', p: 0.5, lag: [20, 60] }] }),
    ],
  }),
  defW(33, '豊作による価格崩壊', {
    ext: ['dis_m_bumper'], extP: 0.4, sev: 3, bw: 0.6,
    bg: '複数の農産国で供給が余っています。', test: 'tests/themes_w.test.ts W33',
    elig: (x) => ctys(x, (c) => res(c.id, 'wheat') + res(c.id, 'rice') + res(c.id, 'coffee') > 3),
    st: [
      st('a', '初報', [60, 100], '{c}など農産国で豊作、農産物の価格が崩れ食品加工に恩恵', { wfx: { comS: { wheat: -6, rice: -5, coffee: -4 }, ind: { foodmfg: 3, agri: -4 } }, nx: [go('b', 1)] }),
      fin('b', [60, 100], '農業収入が減り、{c}では翌期の減産が見込まれる', '翌期の減産', { wfx: { comS: { wheat: 2 } } }),
    ],
  }),
  defW(34, '賃金と物価の連鎖', {
    sev: 4, bw: 0.9,
    bg: '物価が高く、失業率も低い状態が続いています。', test: 'tests/themes_w.test.ts W34',
    elig: (x) => ctys(x, (c) => c.infl > 3.5 && c.unemp < c.nairu + 0.5),
    st: [
      st('a', '初報', [40, 80], '{c}で賃上げと値上げが連鎖', { wfx: { infl: 0.0015, senti: 0.05 }, nx: [go('ok', 1, (x, k) => K(x, k).infl < 5), go('ng', 1)] }),
      fin('ok', [60, 100], '{c}で実質賃金が改善、消費が回復', '消費回復', { tone: 'pos', wfx: { gap: 0.005, ind: { retail: 3 } } }),
      fin('ng', [60, 100], '{c}で価格転嫁が続き、追加利上げ観測', '追加利上げ', { tone: 'neg', wfx: { infl: 0.001, yld: 0.003, stk: -0.0008 } }),
    ],
  }),
  defW(35, 'デフレ心理の定着', {
    ext: ['fin_m_deflation'], extP: 0.4, sev: 3, bw: 0.7,
    bg: '物価の下落と消費の不振が続いています。', test: 'tests/themes_w.test.ts W35',
    elig: (x) => ctys(x, (c) => c.infl < 0.8),
    st: [
      st('a', '初報', [60, 100], '{c}で耐久財の買い控えが広がり在庫が増加', { wfx: { gap: -0.006, ind: { auto: -3, retail: -2 } }, nx: [go('ok', 1, (x, k) => helped(K(x, k))), go('ng', 1)] }),
      fin('ok', [60, 100], '{c}の需要刺激策で消費が反転', '需要刺激で反転', { tone: 'pos', wfx: { gap: 0.005 } }),
      fin('ng', [60, 100], '{c}で値下げ競争が激化', '値下げ競争', { tone: 'neg', wfx: { infl: -0.0006, ind: { retail: -3 } } }),
    ],
  }),
  defW(36, '住宅ローン更新の波', {
    mode: 'follow', ext: ['soc_m_mortgage_up'], extP: 0.35, sev: 4,
    bg: '低金利の時期から数年後、金利が急に上がっています。', test: 'tests/themes_w.test.ts W36（借換支援で延滞抑制／W22・S39へ）',
    elig: (x) => any(x),
    st: [
      st('a', '初報', [40, 80], '{c}で住宅ローンの金利更新が集中、家計の返済負担が増加', { wfx: { senti: -0.1, hpi: -0.0008, ind: { realestate: -4, bank: -2 } }, nx: [go('ok', 1, (x, k) => helped(K(x, k))), go('ng', 1)] }),
      fin('ok', [60, 100], '{c}で借換え支援策、延滞の増加は限定的', '借換支援で抑制', { tone: 'pos', wfx: { senti: 0.05 } }),
      fin('ng', [60, 100], '{c}で住宅の売りが増え延滞が増加', '延滞の増加', { tone: 'neg', wfx: { hpi: -0.001, stress: 0.002 }, sp: [{ th: 'W22', p: 0.4, lag: [15, 40] }, { th: 'S39', p: 0.4, lag: [20, 60] }] }),
    ],
  }),
  defW(37, '廃炉・発電所更新', {
    sev: 3, bw: 0.7, pre: true,
    bg: '電力の供給余力が小さい国で、古い発電所の更新が始まります。', test: 'tests/themes_w.test.ts W37',
    elig: (x) => ctys(x, (c) => indW(c.id, 'nuclear') > 1 || indW(c.id, 'power') > 1),
    st: [
      st('a', '確定', [60, 100], '{c}で発電所の更新工事、代替燃料の輸入が増加', { wfx: { comD: { natgas: 4, coal: 3 }, ind: { construction: 2, nuclear: 2 } }, nx: [go('ok', 0.6), go('ng', 0.4)] }),
      fin('ok', [40, 70], '{c}の発電所が予定どおり再稼働', '予定どおり再稼働', { tone: 'pos', wfx: { comD: { natgas: -2 } } }),
      fin('ng', [80, 120], '{c}の発電所の工期が延長、燃料輸入が続く', '工期延長', { tone: 'neg', wfx: { comD: { natgas: 3 }, infl: 0.0005 } }),
    ],
  }),
  defW(38, '国際復興基金', {
    mode: 'follow', ext: ['rebuild', 'dis_m_rebuild', 'dis_l_megaquake'], extP: 0.4, sev: 3,
    bg: '大きな災害の後、複数の国が復興を支援しています。', test: 'tests/themes_w.test.ts W38',
    elig: (x) => any(x),
    st: [
      st('a', '初報', [60, 100], '{c}の復興に国際基金、資材と建機の需要が国外にも波及', { wfx: { ind: { construction: 5, mining: 2 }, comD: { ironore: 3, copper: 2 }, gap: 0.004 }, nx: [go('ok', 0.6), go('ng', 0.4)] }),
      fin('ok', [60, 100], '{c}の復興工事が順調に進む', '順調', { tone: 'pos' }),
      fin('ng', [80, 140], '{c}の工事が遅れ、資材高が長期化', '資材高の長期化', { tone: 'neg', wfx: { comD: { ironore: 3 }, infl: 0.0005, at: 'all' } }),
    ],
  }),
  defW(39, '世界的な在庫調整', {
    mode: 'follow', ext: ['chip_glut', 'tec_m_chip_glut', 'logistics_chaos'], extP: 0.3, extLag: [40, 100], sev: 3,
    bg: '供給不足が解消した後も、多めの発注が残っています。', test: 'tests/themes_w.test.ts W39（→S76）',
    elig: (x) => bigT(x, 8),
    st: [
      st('a', '初報', [40, 80], '{c}で余剰在庫が積み上がり、製造業が減産', { wfx: { gap: -0.006, ind: { memory: -4, auto: -2, retail: -2 } }, sp: [{ th: 'S76', p: 0.5, lag: [10, 40] }], nx: [go('b', 1)] }),
      fin('b', [40, 80], '{c}で値引き販売の後、補充の需要が戻る', '補充需要', { tone: 'pos', wfx: { gap: 0.003 } }),
    ],
  }),
  defW(40, '平和配当', {
    mode: 'follow', ext: ['detente', 'int_l_detente', 'int_m_ceasefire'], extP: 0.45, sev: 3,
    bg: '長い緊張状態の後に関係が改善しました。', test: 'tests/themes_w.test.ts W40（合意破綻で凍結）',
    elig: (x) => bigT(x, 8),
    st: [
      st('a', '初報', [80, 140], '{c}が防衛予算を民間インフラへ振り向け', { wfx: { ind: { defense: -5, construction: 3, network: 2 }, ws: 0.05 }, nx: [go('ok', 0.7), go('ng', 0.3)] }),
      fin('ok', [80, 140], '{c}でインフラ投資が本格化', 'インフラ投資', { tone: 'pos', wfx: { gap: 0.003 } }),
      fin('ng', [40, 80], '合意が破綻し{c}の計画が凍結', '合意破綻で凍結', { tone: 'neg', wfx: { ind: { defense: 4 }, ws: -0.06 } }),
    ],
  }),
  defW(41, '国債入札の不調', {
    ext: ['fin_d_bond'], extP: 0.04, sev: 4, bw: 0.9,
    bg: '国債の大量発行が続き、買い手が不足しています。', test: 'tests/themes_w.test.ts W41（再入札成功／社債調達の悪化→W36）',
    elig: (x) => ctys(x, (c) => c.debt > 70 && c.deficit < -3),
    st: [
      st('a', '初報', [10, 20], '{c}の国債入札が不調、長期金利が先に上昇', { wfx: { yld: 0.004, stk: -0.0008, stress: 0.001 }, nx: [go('ok', 1, (x, k) => K(x, k).rating < 3.5), go('ng', 1)] }),
      fin('ok', [30, 60], '{c}の再入札が成功、金利上昇は沈静化', '再入札成功', { tone: 'pos', wfx: { yld: -0.002 } }),
      fin('ng', [60, 100], '{c}で入札不調が続き、社債の調達環境も悪化', '社債調達の悪化', { tone: 'neg', wfx: { yld: 0.003, gap: -0.004 }, sp: [{ th: 'W36', p: 0.55, lag: [15, 40] }] }),
    ],
  }),
  defW(42, '中央銀行の独立性を巡る対立', {
    sev: 4, bw: 0.7,
    bg: '物価が高い中、政府が中央銀行に利下げを求めています。', test: 'tests/themes_w.test.ts W42（据置き／屈服）',
    elig: (x) => ctys(x, (c) => c.infl > 5),
    st: [
      st('a', '初報', [20, 40], '{c}の政府が中央銀行に利下げを要求、通貨が下落', { wfx: { fx: -0.0008, stk: -0.0005 }, nx: [go('ok', 1, (x, k) => K(x, k).rating < 4), go('ng', 1)] }),
      fin('ok', [40, 70], '{c}の中央銀行が金利を据え置き、通貨安が収束', '据置きで収束', { tone: 'pos', wfx: { fx: 0.0006 } }),
      fin('ng', [60, 100], '{c}の中央銀行が圧力に屈して利下げ、輸入物価が上昇', '圧力に屈する', { tone: 'neg', wfx: { infl: 0.002, fx: -0.0008 } }),
    ],
  }),
  defW(43, '外貨準備の積み増し', {
    sev: 3, bw: 0.7,
    bg: '輸出で稼ぐ国に外貨が集まっています。', test: 'tests/themes_w.test.ts W43',
    elig: (x) => ctys(x, (c) => c.tb > 1.5),
    st: [
      st('a', '初報', [40, 80], '{c}が外貨を買い自国通貨の上昇を抑制', { wfx: { fx: -0.0004 }, nx: [go('ok', 0.5), go('ng', 0.5)] }),
      fin('ok', [60, 100], '{c}が余った資金を吸収、物価は安定', '資金吸収で安定', { tone: 'pos' }),
      fin('ng', [60, 100], '{c}で余った資金が物価を押し上げる', '物価上昇', { tone: 'neg', wfx: { infl: 0.0012, hpi: 0.0005 } }),
    ],
  }),
  defW(44, '資本規制の導入', {
    sev: 4, bw: 0.6,
    bg: '急な資金の流出で外貨準備が減っています。', test: 'tests/themes_w.test.ts W44（解除時に為替変動）',
    elig: (x) => ctys(x, (c) => c.id !== HOME && (c.reserves < gdp(c) * 0.08 || c.stress > 0.2)),
    st: [
      st('a', '初報', [60, 100], '{c}が資本規制を導入、海外投資と対内投資が鈍る', { wfx: { stk: -0.0008, gap: -0.004, fx: 0.0003 }, sp: [{ th: 'S49', p: 0.5, lag: [5, 30] }], nx: [go('b', 1)] }),
      fin('b', [30, 60], '{c}が資本規制を解除、滞っていた資金が動き為替が大きく変動', '解除', { wfx: { fx: -0.0008, stk: 0.0006 } }),
    ],
  }),
  defW(45, '通貨統合の国民投票', {
    mode: 'sched', sev: 4, bw: 0.4, cool: 2400, pre: true,
    bg: '経済圏の中で物価と金利が近づいています。既存の保有通貨の単位は変えません。', test: 'tests/themes_w.test.ts W45（可決／否決）',
    elig: (x) => pairs(x, (a, b) => COUNTRY_BLOC(a.id) === COUNTRY_BLOC(b.id) && Math.abs(a.infl - b.infl) < 1.5 && Math.abs(a.rate - b.rate) < 1.5 && a.id !== HOME && b.id !== HOME, 6),
    st: [
      st('a', '確定', [40, 60], '{c}が{c2}との通貨統合の国民投票を予定', { wfx: { stk: 0.0003 }, nx: [go('ok', 0.5), go('ng', 0.5)] }),
      fin('ok', [80, 140], '{c}の国民投票で通貨統合を可決、域内の為替リスクが縮小（移行は将来。現在の通貨単位は維持）', '可決', { tone: 'pos', wfx: { stk: 0.0006, at: 'both', ind: { bank: 2 } } }),
      fin('ng', [40, 80], '{c}の国民投票で通貨統合を否決、企業の為替対策費が増える', '否決', { tone: 'neg', wfx: { fx: -0.0005, stk: -0.0004 } }),
    ],
  }),
  defW(46, '国債の主要指数採用', {
    sev: 3, bw: 0.7, pre: true,
    bg: '新興国で市場の開放と信用の改善が進んでいます。', test: 'tests/themes_w.test.ts W46',
    elig: (x) => ctys(x, (c) => isEm(c.id) && c.rating < 4),
    st: [
      st('a', '噂', [40, 60], '{c}の国債が主要な債券指数に採用される見通し', { wfx: { fx: 0.0004, yld: -0.001 }, nx: [go('ok', 0.6), go('ng', 0.4)] }),
      fin('ok', [60, 100], '{c}の国債が指数に採用、海外資金の流入で調達金利が低下', '採用', { tone: 'pos', wfx: { fx: 0.0004, stk: 0.0005 } }),
      fin('ng', [40, 70], '{c}の国債の指数採用が延期、先回りの資金が流出', '延期', { tone: 'neg', wfx: { fx: -0.0006 } }),
    ],
  }),
  defW(47, '中央銀行の保有債券圧縮', {
    sev: 4, bw: 0.7, pre: true,
    bg: '物価が落ち着き、金融緩和を終える段階です。', test: 'tests/themes_w.test.ts W47',
    elig: (x) => ctys(x, (c) => c.qe > 0.05 && c.infl < 3.5),
    st: [
      st('a', '確定', [80, 140], '{c}の中央銀行が保有債券の圧縮を開始、長期債の供給が増える', { wfx: { yld: 0.002, hpi: -0.0004 }, nx: [go('ok', 1, (x, k) => K(x, k).gap > -1), go('ng', 1)] }),
      fin('ok', [60, 100], '{c}の民間需要は堅調、金利上昇の影響は小さい', '影響は限定的', { tone: 'pos' }),
      fin('ng', [60, 100], '{c}で住宅ローン金利が上がり住宅市場が冷え込む', '住宅ローン金利の上昇', { tone: 'neg', wfx: { hpi: -0.0008, ind: { realestate: -3 } } }),
    ],
  }),
  defW(48, '銀行の自己資本規制強化', {
    sev: 4, bw: 0.7, pre: true,
    bg: '好景気の中で銀行の融資が急に増えています。', test: 'tests/themes_w.test.ts W48（→S14→S13）',
    elig: (x) => ctys(x, (c) => c.credit > 0.15 || c.id === HOME),
    st: [
      st('a', '確定', [40, 70], '{c}が銀行の自己資本規制を強化、銀行は増資か融資圧縮を迫られる', { wfx: { ind: { bank: -3 } }, sp: [{ th: 'S14', p: 0.6, lag: [5, 25] }], nx: [go('ok', 0.6), go('ng', 0.4)] }),
      fin('ok', [60, 100], '{c}の銀行の安全性が改善', '安全性改善', { tone: 'pos', wfx: { stress: -0.001 } }),
      fin('ng', [60, 100], '{c}で融資の圧縮が広がり、設備投資が一時減速', '融資圧縮', { tone: 'neg', wfx: { gap: -0.005 } }),
    ],
  }),
  defW(49, '預金保護上限の拡大', {
    sev: 3, bw: 0.6, pre: true,
    bg: '小さな銀行から大手へ預金が移っています。', test: 'tests/themes_w.test.ts W49',
    elig: (x) => ctys(x, (c) => c.stress > 0.08 || c.id === HOME),
    st: [
      st('a', '確定', [40, 60], '{c}が預金保護の上限を拡大、小規模銀行の資金調達が安定', { wfx: { stress: -0.002, ind: { bank: 2 } }, nx: [go('ok', 0.6), go('ng', 0.4)] }),
      fin('ok', [60, 100], '{c}の預金の偏りが落ち着く', '安定', { tone: 'pos' }),
      fin('ng', [60, 100], '{c}で保証料の負担が重く、貸出金利が上昇', '貸出金利の上昇', { tone: 'neg', wfx: { gap: -0.002 } }),
    ],
  }),
  defW(50, '決済通貨の不足', {
    sev: 4, bw: 0.6,
    bg: '外貨建ての輸入代金の支払いが集中しています。', test: 'tests/themes_w.test.ts W50（→S49→W20）',
    elig: (x) => ctys(x, (c) => c.id !== HOME && c.tb < 0 && c.reserves < gdp(c) * 0.15),
    st: [
      st('a', '初報', [20, 40], '{c}で外貨の決済資金が不足、原材料の輸入が遅れる', { wfx: { gap: -0.006, fx: -0.0006 }, sp: [{ th: 'S49', p: 0.6, lag: [3, 15] }], nx: [go('ok', 0.55), go('ng', 0.45)] }),
      fin('ok', [30, 60], '通貨の融通協定で{c}の外貨不足が収束', '融通協定で収束', { tone: 'pos', wfx: { fx: 0.0004 } }),
      fin('ng', [40, 80], '{c}で輸入の遅れから減産が広がる、為替の混乱も', '減産', { tone: 'neg', wfx: { gap: -0.005 }, sp: [{ th: 'W20', p: 0.5, lag: [10, 30] }] }),
    ],
  }),
];

const BLOC: Record<string, string> = {};
export function COUNTRY_BLOC(id: string): string { return BLOC[id] ?? id; }
import { COUNTRY_DEFS } from '../wx/countries';
for (const d of COUNTRY_DEFS) BLOC[d.id] = d.bloc;
void EM; void wInfl; void wStress;
