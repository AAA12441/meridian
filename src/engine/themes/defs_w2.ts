// 世界経済テーマ W51〜W100（新しく追加したテーマ）
import { flowOf } from '../wx/flow/engine';
import { defW, st, fin, go } from './dsl';
import { C, cs, big, ctys, pairs, isEm, res, indW, comLvl, gdp } from './h';
import { HOME } from '../wx/countries';
import type { Ctx, ThCase, ThDef } from './types';

const K = (x: Ctx, k: ThCase) => C(x, k.t.c)!;
const bigT = (x: Ctx, n = 8) => big(x, n).map((c) => ({ c: c.id }));
const any = (x: Ctx) => cs(x).map((c) => ({ c: c.id }));

export const W_DEFS_2: ThDef[] = [
  defW(51, '消費税率の引上げ予告', {
    mode: 'sched', ext: ['soc_m_tax_up'], extP: 0.4, sev: 4, bw: 0.8, pre: true,
    bg: '財政赤字が長く続いています。', test: 'tests/themes_w.test.ts W51（予告→駆け込み→施行後の反動・W39）',
    elig: (x) => ctys(x, (c) => c.deficit < -3),
    st: [
      st('a', '確定', [60, 80], '{c}が消費税率の引上げを予告、耐久財に駆け込み需要（食品は軽減税率で変動が小さい）', { wfx: { gap: 0.006, ind: { auto: 4, retail: 4 } }, sp: [{ th: 'W39', p: 0.45, lag: [70, 100] }], nx: [go('b', 1)] }),
      fin('b', [60, 100], '{c}で消費税率の引上げを施行、反動で耐久財の販売が減少', '施行と反動', { wfx: { gap: -0.007, ind: { auto: -4, retail: -3 }, infl: 0.001 } }),
    ],
  }),
  defW(52, '臨時の家計給付', {
    sev: 3, bw: 0.7,
    bg: '景気後退と実質所得の減少が重なっています。プレイヤーの現金には直接加えません。', test: 'tests/themes_w.test.ts W52（心理で分岐・プレイヤーへの加算なし）',
    elig: (x) => ctys(x, (c) => c.gap < -1.5 && c.infl > 2),
    st: [
      st('a', '確定', [20, 40], '{c}が家計に臨時の給付を決定', { wfx: { senti: 0.05 }, nx: [go('ok', 1, (x, k) => K(x, k).conf > 45), go('ng', 1)] }),
      fin('ok', [40, 70], '{c}で給付が消費に回り小売の売上が増加', '消費に回る', { tone: 'pos', wfx: { gap: 0.006, ind: { retail: 4, restaurant: 3 } } }),
      fin('ng', [40, 70], '{c}で給付の多くが預金に回り、消費の押し上げは小さい', '預金に回る', { wfx: { gap: 0.001 } }),
    ],
  }),
  defW(53, '公共予算の執行停止', {
    mode: 'sched', sev: 3, bw: 0.6,
    bg: '予算の合意が期限を過ぎています。', test: 'tests/themes_w.test.ts W53（→S80→S79）',
    elig: (x) => ctys(x, (c) => c.debt > 60),
    st: [
      st('a', '初報', [15, 30], '{c}で予算が成立せず公共予算の執行が停止、公的な契約の入金が遅れる', { wfx: { gap: -0.005, ind: { construction: -5, defense: -2 } }, sp: [{ th: 'S80', p: 0.6, lag: [3, 15] }], nx: [go('ok', 0.6), go('ng', 0.4)] }),
      fin('ok', [20, 40], '{c}で予算が合意、未払い分を精算', '合意して精算', { tone: 'pos', wfx: { gap: 0.004, ind: { construction: 3 } } }),
      fin('ng', [40, 80], '{c}で執行停止が長引き、公共工事が中断', '工事中断', { tone: 'neg', wfx: { gap: -0.004, ind: { construction: -4 } } }),
    ],
  }),
  defW(54, '法人税の国際最低税率', {
    mode: 'sched', sev: 3, bw: 0.5, cool: 2400, pre: true,
    bg: '税率の低い国に利益が集まっています。', test: 'tests/themes_w.test.ts W54',
    elig: (x) => ctys(x, (c) => ['alpina', 'nederia', 'albion', 'norvia'].includes(c.id)),
    st: [
      st('a', '確定', [80, 120], '法人税の国際最低税率が発効へ、{c}に利益を置く多国籍企業の負担が増える', { nx: [go('b', 1)] }),
      fin('b', [120, 200], '最低税率が発効、立地の競争は税率から人材へ', '発効', { wfx: { stk: -0.0004, gap: -0.002 } }),
    ],
  }),
  defW(55, '設備投資の即時償却枠', {
    mode: 'sched', sev: 3, bw: 0.7, pre: true,
    bg: '景気が低迷する国で、投資を促す税制が成立しました。', test: 'tests/themes_w.test.ts W55（期限前の発注→反動）',
    elig: (x) => ctys(x, (c) => c.gap < -0.5),
    st: [
      st('a', '確定', [80, 120], '{c}が設備投資の即時償却を期限付きで導入、機械の発注が増加', { wfx: { gap: 0.005, ind: { robotics: 4, semiequip: 2, construction: 2 } }, nx: [go('b', 1)] }),
      fin('b', [60, 100], '{c}の即時償却の期限が終了、発注は反動で減少（稼働した工場の能力は残る）', '期限終了と反動', { wfx: { gap: -0.003, prod: 0.00001, ind: { robotics: -3 } } }),
    ],
  }),
  defW(56, '燃料補助金の打切り', {
    sev: 3, bw: 0.7, pre: true,
    bg: '財政の余力が減り、原油価格も落ち着いています。', test: 'tests/themes_w.test.ts W56（原油の再高騰で一部復活）',
    elig: (x) => ctys(x, (c) => c.deficit < -2.5),
    st: [
      st('a', '確定', [60, 100], '{c}が燃料補助金を打切り、消費者の燃料負担が上昇し公共交通に需要が移る', { wfx: { infl: 0.001, senti: -0.06, ind: { logistics: 2, auto: -2 } }, nx: [go('back', 1, (x) => comLvl(x, 'crude') > 1.4), go('ok', 1)] }),
      fin('ok', [40, 70], '{c}で補助金の打切りが定着、財政は改善', '定着', { wfx: { yld: -0.001 } }),
      fin('back', [40, 70], '原油が再び高騰し{c}が補助金を一部復活', '一部復活', { wfx: { infl: -0.0005 } }),
    ],
  }),
  defW(57, '年金基金の運用方針変更', {
    mode: 'sched', sev: 3, bw: 0.6, pre: true,
    bg: '高齢化で年金の給付の負担が増えています。', test: 'tests/themes_w.test.ts W57（移行完了で買いが消える）',
    elig: (x) => ctys(x, (c) => c.popG < 0.4 && gdp(c) > 100),
    st: [
      st('a', '確定', [100, 160], '{c}の年金基金が国内債から配当株・海外資産へ段階的に移行', { wfx: { stk: 0.0006, yld: 0.001, fx: -0.0002 }, nx: [go('b', 1)] }),
      fin('b', [40, 80], '{c}の年金基金の移行が完了、買い需要が消える', '移行完了', { wfx: { stk: -0.0003 } }),
    ],
  }),
  defW(58, '定年延長の段階導入', {
    mode: 'sched', sev: 3, bw: 0.6, pre: true,
    bg: '働く人の数が減り、求人が埋まりにくくなっています。', test: 'tests/themes_w.test.ts W58',
    elig: (x) => ctys(x, (c) => c.unemp < 4),
    st: [
      st('a', '確定', [80, 120], '{c}で定年の段階的な延長が始まる、熟練工の不足が緩和', { wfx: { prod: 0.00001, ind: { robotics: -1 } }, nx: [go('ok', 1, (x, k) => K(x, k).gap > 0), go('ng', 1)] }),
      fin('ok', [80, 120], '{c}で採用枠も増え、雇用全体が安定', '雇用が安定', { tone: 'pos' }),
      fin('ng', [80, 120], '{c}で若年層の採用が絞られ、若者の雇用が悪化', '若年雇用の悪化', { tone: 'neg', wfx: { senti: -0.05 } }),
    ],
  }),
  defW(59, '保育制度の拡充', {
    mode: 'sched', ext: ['soc_m_childcare'], extP: 0.4, sev: 3, bw: 0.6, pre: true,
    bg: '人手不足なのに、働く人の割合が伸び悩んでいます。', test: 'tests/themes_w.test.ts W59',
    elig: (x) => ctys(x, (c) => c.popG < 0.6),
    st: [
      st('a', '確定', [80, 120], '{c}が保育所の大幅な拡充を決定、建設が始まる', { wfx: { ind: { construction: 2 } }, nx: [go('ok', 0.6), go('ng', 0.4)] }),
      fin('ok', [100, 160], '{c}で保育所が開所し、働く人が増える', '労働供給の増加', { tone: 'pos', wfx: { prod: 0.00001, gap: 0.002 } }),
      fin('ng', [60, 100], '{c}で保育士が足りず開所が延期、費用だけが先行', '開所の延期', { tone: 'neg' }),
    ],
  }),
  defW(60, '全国規模の賃金交渉決裂', {
    ext: ['soc_s_strike', 'int_s_strike_port'], extP: 0.2, sev: 4, bw: 0.7,
    bg: '生活費の上昇が賃上げを上回っています。', test: 'tests/themes_w.test.ts W60',
    elig: (x) => ctys(x, (c) => c.infl > 3),
    st: [
      st('a', '初報', [10, 25], '{c}で全国規模のストライキ、物流と工場の稼働が低下', { wfx: { gap: -0.01, ind: { logistics: -5, auto: -3 } }, nx: [go('ok', 0.6), go('ng', 0.4)] }),
      fin('ok', [20, 40], '{c}で賃金交渉が妥結、振替生産で遅れを取り戻す', '妥結と振替生産', { tone: 'pos', wfx: { gap: 0.006 } }),
      fin('ng', [40, 80], '{c}のストが長引き、輸出の契約を失う', '輸出契約の喪失', { tone: 'neg', wfx: { gap: -0.005, fx: -0.0003 } }),
    ],
  }),
  defW(61, '国際送金コストの低下', {
    sev: 3, bw: 0.5,
    bg: '出稼ぎの人が多い2つの国の間で、新しい送金網が開通しました。', test: 'tests/themes_w.test.ts W61',
    elig: (x) => pairs(x, (a, b) => a.wage > b.wage * 2 && isEm(b.id), 8),
    st: [
      st('a', '初報', [60, 100], '{c}と{c2}の間で送金網が開通、受取国の消費が増える', { wfx: { gap: 0.004, senti: 0.05, at: 'c2' }, nx: [go('ok', 0.6), go('ng', 0.4)] }),
      fin('ok', [60, 100], '送金網の利用が広がり、既存の送金業の手数料収入が減少', '普及', { wfx: { ind: { bank: -1 } } }),
      fin('ng', [40, 80], '送金網の利用が伸びず、効果は限定的', '利用低迷'),
    ],
  }),
  defW(62, '越境通販の免税枠廃止', {
    mode: 'sched', sev: 3, bw: 0.7, pre: true,
    bg: '小口の輸入が急に増えています。', test: 'tests/themes_w.test.ts W62（→S83→S93）',
    elig: (x) => ctys(x, (c) => gdp(c) > 100),
    st: [
      st('a', '確定', [40, 70], '{c}が越境通販の免税枠を廃止', { sp: [{ th: 'S83', p: 0.6, lag: [20, 60] }], nx: [go('ok', 0.5), go('wh', 0.5)] }),
      fin('ok', [60, 100], '{c}で国内の小売に需要が戻る', '国内小売へ回帰', { tone: 'pos', wfx: { ind: { retail: 3 } } }),
      fin('wh', [60, 100], '海外の業者が{c}に現地倉庫を設け、物流施設の需要が増える', '現地倉庫', { wfx: { ind: { logistics: 4, realestate: 2 } } }),
    ],
  }),
  defW(63, '原産地証明の厳格化', {
    mode: 'sched', sev: 3, bw: 0.6, pre: true,
    bg: '第三国を経由した迂回輸出が急に増えた貿易圏です。', test: 'tests/themes_w.test.ts W63',
    elig: (x) => bigT(x, 6),
    st: [
      st('a', '確定', [60, 100], '{c}が原産地証明を厳格化、通関の遅れと書類の費用が増える', { wfx: { gap: -0.003, ind: { logistics: -2, auto: -2 } }, nx: [go('b', 1)] }),
      fin('b', [80, 140], '企業が現地調達に切り替え、{c}の優遇関税を再び受ける', '現地調達で回復', { tone: 'pos', wfx: { gap: 0.002 } }),
    ],
  }),
  defW(64, '国際規格の相互承認', {
    sev: 3, bw: 0.6, pre: true,
    bg: '規格の違う市場の間で交渉が進んでいます。', test: 'tests/themes_w.test.ts W64',
    elig: (x) => pairs(x, (a, b) => COUNTRY_BLOC2(a.id) !== COUNTRY_BLOC2(b.id) && gdp(a) > 100 && gdp(b) > 100, 8),
    st: [
      st('a', '確定', [60, 100], '{c}と{c2}が製品規格の相互承認で合意、二重の認証費用が減る', { wfx: { gap: 0.003, at: 'both' }, nx: [go('b', 1)] }),
      fin('b', [80, 140], '中小企業の輸出参入が増え、{c}の現地企業の利益率は低下', '競争の激化', { wfx: { stk: -0.0002, at: 'c' } }),
    ],
  }),
  defW(65, '漁業権交渉の決裂', {
    mode: 'sched', sev: 3, bw: 0.5,
    bg: '水産資源が減り、漁期が近づいています。', test: 'tests/themes_w.test.ts W65',
    elig: (x) => pairs(x, (a, b) => ['mizuho', 'norvia', 'hanseong', 'huaron', 'ocia', 'verde'].includes(a.id) && ['mizuho', 'norvia', 'hanseong', 'huaron', 'ocia', 'verde'].includes(b.id), 6),
    st: [
      st('a', '初報', [30, 60], '{c}と{c2}の漁業交渉が決裂、漁獲枠の縮小で水産物が値上がり', { wfx: { infl: 0.0005, ind: { foodmfg: -2, restaurant: -2 } }, nx: [go('ok', 0.5), go('ng', 0.5)] }),
      fin('ok', [30, 60], '漁期内に合意、水産物の供給が回復', '合意', { tone: 'pos' }),
      fin('ng', [60, 100], '交渉が決裂したまま、養殖品に需要が移る', '養殖へ移行', { wfx: { ind: { agri: 2 } } }),
    ],
  }),
  defW(66, '穀物備蓄の一斉放出', {
    sev: 3, bw: 0.6,
    bg: '在庫は十分あるのに、食品価格が高止まりしています。', test: 'tests/themes_w.test.ts W66（不作なら高値再燃）',
    elig: (x) => (comLvl(x, 'wheat') > 1.2 || comLvl(x, 'rice') > 1.2 ? bigT(x, 4) : []),
    st: [
      st('a', '確定', [30, 50], '{c}など主要国が穀物備蓄を一斉に放出、穀物の現物価格が下落', { wfx: { comS: { wheat: -6, rice: -5 }, infl: -0.0005, at: 'all' }, nx: [go('ng', 1, (x) => (flowOf(x.w)?.events ?? []).some((e) => !e.ended && (e.t === 'dis_m_crop_fail' || e.t === 'dis_m_drought'))), go('ok', 1)] }),
      fin('ok', [60, 100], '翌期の買い戻しは補充分だけ、穀物価格は落ち着く', '落ち着く', { tone: 'pos' }),
      fin('ng', [60, 100], '不作が重なり、放出後の買い戻しで穀物が再び高値', '高値再燃', { tone: 'neg', wfx: { comS: { wheat: 6 } } }),
    ],
  }),
  defW(67, '家畜伝染病による禁輸', {
    sev: 3, bw: 0.6, pre: false,
    bg: '畜産の輸出国で家畜の伝染病が見つかりました（突発）。', test: 'tests/themes_w.test.ts W67',
    elig: (x) => ctys(x, (c) => ['verde', 'ocia', 'maplia', 'armelia', 'norvia', 'aztelia'].includes(c.id)),
    st: [
      st('a', '初報', [40, 80], '{c}で家畜の伝染病、各国が{c}産の肉を禁輸', { wfx: { ind: { agri: -4, foodmfg: 2 }, gap: -0.002 }, nx: [go('b', 1)] }),
      fin('b', [40, 80], '検疫が解除され、{c}産の肉の取引が再開', '検疫解除', { tone: 'pos', wfx: { ind: { agri: 2 } } }),
    ],
  }),
  defW(68, '冷蔵物流網の開通', {
    sev: 3, bw: 0.5, pre: true,
    bg: '生鮮食品の廃棄が多い地域で、冷蔵の物流設備が完成しました。', test: 'tests/themes_w.test.ts W68',
    elig: (x) => ctys(x, (c) => isEm(c.id)),
    st: [
      st('a', '確定', [60, 100], '{c}で冷蔵物流網が開通、食品の実質供給と輸出が増える', { wfx: { gap: 0.003, ind: { logistics: 3, agri: 3 } }, nx: [go('ok', 1, (x) => comLvl(x, 'natgas') < 1.3), go('ng', 1)] }),
      fin('ok', [80, 140], '{c}の冷蔵物流が定着', '定着', { tone: 'pos', wfx: { infl: -0.0004 } }),
      fin('ng', [60, 100], '{c}で電力費が高く冷蔵物流の利用が低迷', '利用低迷', { tone: 'neg' }),
    ],
  }),
  defW(69, '海水淡水化の普及', {
    sev: 3, bw: 0.5,
    bg: '水が足りない沿岸の国で、電力に余裕が出ています。', test: 'tests/themes_w.test.ts W69',
    elig: (x) => ctys(x, (c) => ['alzahra', 'kalahari', 'ocia', 'aztelia', 'indra'].includes(c.id)),
    st: [
      st('a', '初報', [60, 100], '{c}で海水淡水化の工場が相次ぎ稼働、工業用水が増え電力消費も増える', { wfx: { gap: 0.003, comD: { natgas: 2 }, ind: { construction: 2, power: 2 } }, nx: [go('ok', 1, (x) => comLvl(x, 'natgas') < 1.3), go('ng', 1)] }),
      fin('ok', [80, 140], '{c}で水不足が和らぎ工場の誘致が進む', '普及', { tone: 'pos', wfx: { gap: 0.002 } }),
      fin('ng', [60, 100], '電力が高く{c}の淡水化工場が操業を抑制', '操業抑制', { tone: 'neg' }),
    ],
  }),
  defW(70, '河川の水位低下', {
    ext: ['drought', 'dis_s_heat', 'heatwave'], extP: 0.2, sev: 3, bw: 0.6,
    bg: '内陸の水運に頼る工業地帯で雨が少なくなっています。', test: 'tests/themes_w.test.ts W70',
    elig: (x) => ctys(x, (c) => ['eisen', 'armelia', 'huaron', 'volga', 'nederia'].includes(c.id)),
    st: [
      st('a', '初報', [30, 60], '{c}で河川の水位が下がり船の積載を制限、原料の到着が遅れ鉄道運賃が上昇', { wfx: { gap: -0.004, ind: { logistics: 2, foodmfg: -1 } }, nx: [go('b', 1)] }),
      fin('b', [20, 40], '{c}に雨が戻り、滞っていた貨物が解消', '降雨で解消', { tone: 'pos', wfx: { gap: 0.002 } }),
    ],
  }),
  defW(71, '国際連系線の開通', {
    mode: 'sched', sev: 3, bw: 0.6, pre: true,
    bg: '隣の国との電力価格の差が続いています。', test: 'tests/themes_w.test.ts W71（→S91→S29）',
    elig: (x) => pairs(x, (a, b) => (a.id === HOME && b.id === 'hanseong') || (a.id === 'eisen' && b.id === 'lumiere') || (a.id === 'norvia' && b.id === 'eisen') || (a.id === 'nederia' && b.id === 'albion') || (a.id === 'maplia' && b.id === 'armelia'), 6),
    st: [
      st('a', '確定', [60, 100], '{c}と{c2}を結ぶ電力の国際連系線が開通、電力価格の差が縮小', { wfx: { gap: 0.002, ind: { power: -2 }, at: 'both' }, sp: [{ th: 'S91', p: 0.6, lag: [10, 40] }], nx: [go('ok', 0.6), go('ng', 0.4)] }),
      fin('ok', [60, 100], '連系線の利用が定着し、電力価格がそろう', '価格差縮小', { tone: 'pos' }),
      fin('ng', [60, 100], '送電の上限に達し、{c}と{c2}の価格差が残る', '上限で差が残る'),
    ],
  }),
  defW(72, '再エネ余剰と出力抑制', {
    sev: 3, bw: 0.6,
    bg: '電力需要の少ない時期に発電が集中しています。', test: 'tests/themes_w.test.ts W72',
    elig: (x) => ((Math.floor((x.day % 240) / 60) === 0 || Math.floor((x.day % 240) / 60) === 2) ? ctys(x, (c) => indW(c.id, 'renew') > 2) : []),
    st: [
      st('a', '初報', [20, 40], '{c}で再生可能エネルギーが余り出力を抑制、発電収入が悪化し蓄電の採算が改善', { wfx: { ind: { renew: -3, power: -2 } }, nx: [go('ok', 0.5), go('ng', 0.5)] }),
      fin('ok', [40, 80], '{c}で蓄電設備の導入が進む', '蓄電設備', { tone: 'pos', wfx: { ind: { renew: 2 } } }),
      fin('ng', [40, 80], '{c}は蓄電が足りず余った電力を捨てる', '余剰の廃棄', { tone: 'neg' }),
    ],
  }),
  defW(73, '容量市場の創設', {
    mode: 'sched', sev: 3, bw: 0.5, pre: true,
    bg: '需要の山の時期に予備の電力が足りません。', test: 'tests/themes_w.test.ts W73',
    elig: (x) => bigT(x, 8),
    st: [
      st('a', '確定', [60, 100], '{c}が電力の容量市場を創設、待機する発電所に固定収入', { wfx: { ind: { power: 3 } }, nx: [go('ok', 0.6), go('ng', 0.4)] }),
      fin('ok', [60, 100], '{c}の容量市場で必要量を落札、予備力が確保される', '予備力の確保', { tone: 'pos' }),
      fin('ng', [60, 100], '{c}で落札量が足りず追加調達、電力料金が上がる', '追加調達で料金上昇', { tone: 'neg', wfx: { infl: 0.0006 } }),
    ],
  }),
  defW(74, '長期ガス契約の更新', {
    mode: 'sched', sev: 3, bw: 0.6, pre: true,
    bg: '主要な輸入国の固定価格の契約が満期を迎えます。', test: 'tests/themes_w.test.ts W74',
    elig: (x) => ctys(x, (c) => res(c.id, 'natgas') < 1 && gdp(c) > 150),
    st: [
      st('a', '確定', [30, 50], '{c}の長期ガス契約が満期、更新価格の交渉へ', { nx: [go('up', 1, (x) => comLvl(x, 'natgas') > 1.15), go('dn', 1, (x) => comLvl(x, 'natgas') <= 1.15), go('ng', 0.3)] }),
      fin('up', [120, 200], '{c}が高い価格でガス契約を更新、化学・電力の原価が上がる', '高値で更新', { tone: 'neg', wfx: { infl: 0.0005, ind: { power: -2 } } }),
      fin('dn', [120, 200], '{c}が安い価格でガス契約を更新、化学・電力の原価が下がる', '安値で更新', { tone: 'pos', wfx: { infl: -0.0004 } }),
      fin('ng', [80, 140], '{c}のガス契約の交渉が決裂、現物の相場に頼る割合が増える', '交渉決裂', { tone: 'neg', wfx: { comD: { natgas: 3 } } }),
    ],
  }),
  defW(75, '産油国の減産協定崩壊', {
    ext: ['ene_d_opec'], extP: 0.05, sev: 4, bw: 0.6,
    bg: '産油国の間で生産枠の争いが起きています。', test: 'tests/themes_w.test.ts W75',
    elig: (x) => ctys(x, (c) => res(c.id, 'crude') > 6),
    st: [
      st('a', '初報', [40, 80], '{c}など産油国の減産協定が崩壊、増産で原油安', { wfx: { comS: { crude: -8 }, infl: -0.0006, at: 'all', ind: { oilgas: -4, aero: 2, logistics: 2 } }, nx: [go('b', 1)] }),
      fin('b', [40, 80], '生産コストの高い油田が休止、原油価格が反発', '反発', { wfx: { comS: { crude: 3 } } }),
    ],
  }),
  defW(76, '鉱山権益の国有化', {
    ext: ['int_m_regime'], extP: 0.12, sev: 3, bw: 0.5,
    bg: '資源価格が高い産出国で政権が交代しました。', test: 'tests/themes_w.test.ts W76',
    elig: (x) => ctys(x, (c) => res(c.id, 'copper') + res(c.id, 'lithium') + res(c.id, 'ironore') > 8 && c.id !== HOME),
    st: [
      st('a', '初報', [40, 70], '{c}が鉱山の権益を国有化、海外企業の権益が縮小', { wfx: { stk: -0.0006, ind: { mining: -3 }, comS: { copper: 2, lithium: 2 } }, nx: [go('ok', 0.5), go('ng', 0.5)] }),
      fin('ok', [60, 100], '{c}が補償で合意、操業は続く', '補償合意', { tone: 'pos' }),
      fin('ng', [80, 140], '{c}との紛争が続き、資源の供給が減る', '紛争で供給減', { tone: 'neg', wfx: { comS: { copper: 4, lithium: 3 } } }),
    ],
  }),
  defW(77, '鉱石の国内精錬義務', {
    mode: 'sched', sev: 3, bw: 0.5, pre: true,
    bg: '産出国が加工産業を育てることを決めました。', test: 'tests/themes_w.test.ts W77',
    elig: (x) => ctys(x, (c) => isEm(c.id) && res(c.id, 'copper') + res(c.id, 'rareearth') + res(c.id, 'ironore') > 4),
    st: [
      st('a', '確定', [60, 100], '{c}が鉱石の国内精錬を義務づけ、未加工の鉱石の輸出が減る', { wfx: { comS: { copper: 3, rareearth: 3 } }, nx: [go('ok', 0.5), go('ng', 0.5)] }),
      fin('ok', [100, 160], '{c}の精錬所が整い、加工品の輸出が増える', '加工品輸出の増加', { tone: 'pos', wfx: { gap: 0.004, comS: { copper: -2 } } }),
      fin('ng', [80, 140], '{c}の精錬所の整備が遅れ、鉱石の在庫が積み上がる', '在庫増', { tone: 'neg', wfx: { gap: -0.003 } }),
    ],
  }),
  defW(78, '代替電池への規格転換', {
    sev: 3, bw: 0.6,
    bg: '希少な金属が高く、新しい方式の電池の採用が広がっています。', test: 'tests/themes_w.test.ts W78（→S87→S76）',
    elig: (x) => (comLvl(x, 'lithium') > 1.1 ? bigT(x, 6) : []),
    st: [
      st('a', '初報', [60, 100], '{c}の電池メーカーが新方式へ転換、材料の需要の構成が変わる', { wfx: { comD: { lithium: -4 }, ind: { ev: -2 } }, sp: [{ th: 'S87', p: 0.6, lag: [10, 40] }], nx: [go('b', 1)] }),
      fin('b', [60, 100], '旧設備の改修期間に電池の供給が不足、その後は新方式が主流に', '改修期間の不足', { wfx: { ind: { ev: -2, auto: -1 } } }),
    ],
  }),
  defW(79, '廃棄物の越境移動禁止', {
    mode: 'sched', sev: 3, bw: 0.5, pre: true,
    bg: '廃棄物を受け入れてきた国の処理能力が限界です。', test: 'tests/themes_w.test.ts W79',
    elig: (x) => ctys(x, (c) => gdp(c) > 150),
    st: [
      st('a', '確定', [40, 70], '廃棄物の越境移動が禁止に、{c}の処理費が上昇', { wfx: { infl: 0.0003, ind: { construction: 2 } }, nx: [go('ok', 0.5), go('ng', 0.5)] }),
      fin('ok', [80, 140], '{c}で再利用設備の需要が増え、処理が追いつく', '再利用設備', { tone: 'pos', wfx: { ind: { construction: 2 } } }),
      fin('ng', [60, 100], '{c}で処理が遅れ、工場の稼働率が下がる', '稼働率低下', { tone: 'neg', wfx: { gap: -0.003 } }),
    ],
  }),
  defW(80, '排出枠の初回競売', {
    mode: 'sched', ext: ['ene_m_carbon_tax'], extP: 0.15, sev: 3, bw: 0.6, pre: true,
    bg: '国内の排出量の上限が決まりました。', test: 'tests/themes_w.test.ts W80（落札価格で原価が変わる）',
    elig: (x) => bigT(x, 8),
    st: [
      st('a', '確定', [30, 50], '{c}で排出枠の初回の競売を実施へ', { nx: [go('hi', 1, (x, k) => K(x, k).gap > 0), go('lo', 1)] }),
      fin('hi', [100, 160], '{c}の排出枠は高値で落札、排出の多い企業の原価が上がる', '高値で落札', { tone: 'neg', wfx: { ind: { mining: -3, oilgas: -3, renew: 3 }, infl: 0.0003 } }),
      fin('lo', [100, 160], '{c}の排出枠は安値で落札、省エネ投資で次回の必要量が減る', '安値で落札', { wfx: { ind: { renew: 2 } } }),
    ],
  }),
  defW(81, '国際航空路線の自由化', {
    mode: 'sched', sev: 3, bw: 0.6, pre: true,
    bg: '観光需要が強いのに、航空の運航枠が足りません。', test: 'tests/themes_w.test.ts W81',
    elig: (x) => ctys(x, (c) => c.tourism > 1),
    st: [
      st('a', '確定', [40, 70], '{c}が国際線を自由化、新規の参入で運賃が下がる', { wfx: { tour: 0.06, ind: { aero: 2, hotel: 2 } }, nx: [go('ok', 1, (x, k) => K(x, k).tourism > 1.05), go('ng', 1)] }),
      fin('ok', [80, 140], '{c}の空港の小売が成長', '空港小売の成長', { tone: 'pos', wfx: { ind: { retail: 2 } } }),
      fin('ng', [60, 100], '{c}で搭乗率が低く、航空会社の撤退が相次ぐ', '航空会社の撤退', { tone: 'neg', wfx: { ind: { aero: -3 } } }),
    ],
  }),
  defW(82, '高速鉄道の全線開通', {
    mode: 'sched', sev: 3, bw: 0.5, pre: true,
    bg: '近い都市の間で航空の利用が多かった区間です。', test: 'tests/themes_w.test.ts W82',
    elig: (x) => ctys(x, (c) => gdp(c) > 80),
    st: [
      st('a', '確定', [40, 70], '{c}で高速鉄道が全線開通、短い距離の航空便から鉄道へ需要が移る', { wfx: { ind: { aero: -2, construction: 1 } }, nx: [go('ok', 0.5), go('ng', 0.5)] }),
      fin('ok', [80, 120], '{c}の沿線で人の行き来が増え、消費が広がる', '沿線の消費増', { tone: 'pos', wfx: { gap: 0.002 } }),
      fin('ng', [80, 120], '{c}で日帰りが増え、ホテルの需要が減る', '宿泊需要の減少', { wfx: { ind: { hotel: -2 } } }),
    ],
  }),
  defW(83, '港湾の自動化移行', {
    mode: 'sched', sev: 3, bw: 0.6, pre: true,
    bg: '港の混雑と人手不足が続いています。', test: 'tests/themes_w.test.ts W83（→S30→S86）',
    elig: (x) => bigT(x, 10),
    st: [
      st('a', '確定', [30, 60], '{c}の主要港が自動化へ移行、切り替え期間は処理能力が低下', { wfx: { gap: -0.003, ind: { logistics: -2, shipping: -2 } }, sp: [{ th: 'S30', p: 0.55, lag: [5, 25] }], nx: [go('ok', 0.6), go('ng', 0.4)] }),
      fin('ok', [80, 140], '{c}の港の自動化が軌道に乗り、船の待ち時間が短縮', '習熟', { tone: 'pos', wfx: { gap: 0.002, ind: { logistics: 2 } } }),
      fin('ng', [40, 80], '{c}で労使が対立し、自動化が延期', '延期', { tone: 'neg' }),
    ],
  }),
  defW(84, '首都機能の分散', {
    mode: 'sched', sev: 3, bw: 0.4, cool: 2400, pre: true,
    bg: '過密になった首都から官庁を移すことが決まりました。', test: 'tests/themes_w.test.ts W84',
    elig: (x) => ctys(x, (c) => gdp(c) > 100),
    st: [
      st('a', '確定', [100, 160], '{c}が首都機能の一部を地方へ移転、移転先の事務所需要が増え旧都心に空室', { wfx: { ind: { construction: 2, realestate: -1 } }, nx: [go('ok', 0.5), go('ng', 0.5)] }),
      fin('ok', [100, 160], '{c}で民間企業も追随し、移転先が新しい拠点に', '定着', { tone: 'pos', wfx: { gap: 0.002 } }),
      fin('ng', [80, 120], '{c}で民間は追随せず、旧都心の空室だけが残る', '空室が残る', { tone: 'neg', wfx: { hpi: -0.0003 } }),
    ],
  }),
  defW(85, 'オフィスの住宅転用解禁', {
    mode: 'sched', sev: 3, bw: 0.5, pre: true,
    bg: 'オフィスの空室が多いのに、住宅は足りません。', test: 'tests/themes_w.test.ts W85',
    elig: (x) => ctys(x, (c) => c.hpiMom > 1),
    st: [
      st('a', '確定', [60, 100], '{c}がオフィスの住宅への転用を解禁、改修の需要が増える', { wfx: { ind: { construction: 3 } }, nx: [go('ok', 1, (x) => comLvl(x, 'ironore') < 1.3), go('ng', 1)] }),
      fin('ok', [100, 160], '{c}で転用住宅が完成し、家賃の上昇が鈍る', '家賃上昇の鈍化', { tone: 'pos', wfx: { hpi: -0.0003 } }),
      fin('ng', [60, 100], '改修費が高騰し、{c}の転用工事が中断', '改修の中断', { tone: 'neg' }),
    ],
  }),
  defW(86, '建築耐震基準の改定', {
    mode: 'sched', ext: ['dis_m_quake', 'dis_l_megaquake'], extP: 0.15, sev: 3, bw: 0.4, pre: true,
    bg: '古い建物の多い地域で法律が変わります。', test: 'tests/themes_w.test.ts W86',
    elig: (x) => ctys(x, (c) => ['mizuho', 'huaron', 'aztelia', 'nusalia', 'hanseong'].includes(c.id)),
    st: [
      st('a', '確定', [80, 120], '{c}が建物の耐震基準を改定、補強の需要と既存物件の改修費が増える', { wfx: { ind: { construction: 4 }, hpi: -0.0002 }, nx: [go('ok', 0.5), go('ng', 0.5)] }),
      fin('ok', [80, 120], '{c}で補強工事が期限までに完了', '改修完了', { tone: 'pos' }),
      fin('ng', [60, 100], '{c}で期限前に古い物件の売却が集中', '売却集中', { tone: 'neg', wfx: { hpi: -0.0005 } }),
    ],
  }),
  defW(87, '不動産の海外購入制限', {
    mode: 'sched', sev: 3, bw: 0.5, pre: true,
    bg: '海外からの資金で、住宅価格が所得とかけ離れています。', test: 'tests/themes_w.test.ts W87',
    elig: (x) => ctys(x, (c) => c.hpiMom > 3 && c.id !== HOME),
    st: [
      st('a', '確定', [60, 100], '{c}が外国人による住宅購入を制限、高価格帯の取引が減る', { wfx: { hpi: -0.0005, fx: -0.0002 }, nx: [go('ok', 1, (x, k) => K(x, k).gap > 0), go('ng', 1)] }),
      fin('ok', [60, 100], '{c}の国内需要は強く、価格の下落は限られる', '下落は限定的', { tone: 'pos' }),
      fin('ng', [60, 100], '{c}の住宅価格が調整局面に', '価格調整', { tone: 'neg', wfx: { hpi: -0.0006 } }),
    ],
  }),
  defW(88, '医薬品の共同調達', {
    mode: 'sched', sev: 3, bw: 0.6, pre: true,
    bg: '複数の国で医療費の抑制策が成立しました。', test: 'tests/themes_w.test.ts W88（→S26→S90）',
    elig: (x) => bigT(x, 8),
    st: [
      st('a', '確定', [40, 70], '{c}など複数国が医薬品の共同調達を開始、落札企業は販売量が増え単価が下がる', { wfx: { ind: { pharma: -2 } }, sp: [{ th: 'S26', p: 0.6, lag: [5, 25] }], nx: [go('ok', 0.6), go('ng', 0.4)] }),
      fin('ok', [80, 140], '共同調達で{c}の医療費が抑えられる', '医療費の抑制', { tone: 'pos' }),
      fin('ng', [60, 100], '供給元が一社に集中し、{c}で医薬品の欠品が起きる', '欠品', { tone: 'neg', wfx: { ind: { pharma: 2 } } }),
    ],
  }),
  defW(89, '公的医療の給付対象拡大', {
    mode: 'sched', sev: 3, bw: 0.5, pre: true,
    bg: '新しい治療の有効性が確かめられ、財源も確保されました。', test: 'tests/themes_w.test.ts W89',
    elig: (x) => ctys(x, (c) => gdp(c) > 80),
    st: [
      st('a', '確定', [60, 100], '{c}が新しい治療を公的医療の対象に、医療機器の需要が増える', { wfx: { ind: { pharma: 3, biotech: 2 } }, nx: [go('ok', 1, (x, k) => K(x, k).unemp > 4), go('ng', 1)] }),
      fin('ok', [80, 140], '{c}で受診が増え、新しい治療が普及', '普及', { tone: 'pos' }),
      fin('ng', [60, 100], '{c}で医療の人手が足りず待機期間が延び、普及が鈍る', '普及の鈍化', { tone: 'neg' }),
    ],
  }),
  defW(90, '観光ビザの相互免除', {
    mode: 'sched', sev: 3, bw: 0.6, pre: true,
    bg: '所得の差がある2つの国が、行き来を緩和します。', test: 'tests/themes_w.test.ts W90',
    elig: (x) => pairs(x, (a, b) => a.wage > b.wage * 1.8 && gdp(b) > 40, 8),
    st: [
      st('a', '確定', [40, 70], '{c}と{c2}が観光ビザを相互に免除、旅行先が通貨と運賃で偏る', { wfx: { tour: 0.08, at: 'c2' }, nx: [go('ok', 0.5), go('ng', 0.5)] }),
      fin('ok', [80, 140], '{c2}への旅行客が増え、宿泊・小売が潤う', '旅行客の増加', { tone: 'pos', wfx: { ind: { hotel: 2 } } }),
      fin('ng', [60, 100], '{c2}で客室が足りず宿泊費が先に上がる', '宿泊費の上昇', { wfx: { infl: 0.0003, at: 'c2' } }),
    ],
  }),
  defW(91, '通信周波数の大型入札', {
    mode: 'sched', sev: 3, bw: 0.5, pre: true,
    bg: '通信量の増加で、古い回線が混雑しています。', test: 'tests/themes_w.test.ts W91',
    elig: (x) => bigT(x, 8),
    st: [
      st('a', '確定', [30, 60], '{c}で通信周波数の大型入札', { nx: [go('hi', 0.5), go('lo', 0.5)] }),
      fin('hi', [100, 160], '{c}の周波数が高額で落札、通信会社の投資余力が減り基地局整備が遅れる', '高額落札', { tone: 'neg', wfx: { ind: { network: -3 } } }),
      fin('lo', [100, 160], '{c}の周波数が妥当な額で落札、基地局整備が進む', '妥当な落札', { tone: 'pos', wfx: { ind: { network: 3, optical: 2 } } }),
    ],
  }),
  defW(92, 'データの国内保管義務', {
    mode: 'sched', sev: 3, bw: 0.5, pre: true,
    bg: '海外のクラウドに頼ってきた国で規制が成立しました。', test: 'tests/themes_w.test.ts W92',
    elig: (x) => ctys(x, (c) => c.id !== 'armelia' && gdp(c) > 50),
    st: [
      st('a', '確定', [60, 100], '{c}がデータの国内保管を義務化、現地のデータセンター需要と移行費用が発生', { wfx: { ind: { datacenter: 3, cloud: -2 } }, nx: [go('ok', 0.5), go('ng', 0.5)] }),
      fin('ok', [80, 140], '{c}で共同利用のデータセンターが整備される', '共同利用', { tone: 'pos' }),
      fin('ng', [60, 100], '{c}で小規模なサービスの撤退が相次ぐ', '小規模サービスの撤退', { tone: 'neg', wfx: { ind: { software: -2 } } }),
    ],
  }),
  defW(93, 'デジタル市場の相互接続義務', {
    mode: 'sched', sev: 3, bw: 0.5, pre: true,
    bg: '巨大なプラットフォームに取引が集中しています。', test: 'tests/themes_w.test.ts W93',
    elig: (x) => bigT(x, 6),
    st: [
      st('a', '確定', [60, 100], '{c}が巨大プラットフォームに相互接続を義務化、乗り換え費用が下がる', { wfx: { ind: { software: 2, cloud: -2 } }, nx: [go('ok', 0.5), go('ng', 0.5)] }),
      fin('ok', [80, 140], '{c}で新規参入が増える', '新規参入の増加', { tone: 'pos', wfx: { ind: { software: 2 } } }),
      fin('ng', [80, 140], '{c}の大手が手数料を下げてシェアを維持', '大手のシェア維持'),
    ],
  }),
  defW(94, '衛星測位サービスの障害', {
    sev: 3, bw: 0.5, pre: false,
    bg: '広い地域で位置測定の精度が一時的に落ちました（突発）。', test: 'tests/themes_w.test.ts W94',
    elig: (x) => bigT(x, 12),
    st: [
      st('a', '初報', [5, 15], '{c}周辺で衛星測位に障害、精密農業と輸送の効率が低下', { wfx: { gap: -0.004, ind: { logistics: -3, agri: -2 } }, nx: [go('ok', 1, (x, k) => K(x, k).tech > 1), go('ng', 1)] }),
      fin('ok', [10, 20], '代替設備のある{c}は早く回復', '早期回復', { tone: 'pos' }),
      fin('ng', [20, 40], '{c}の復旧に時間がかかる', '復旧の長期化', { tone: 'neg', wfx: { gap: -0.002, ind: { space: 3 } } }),
    ],
  }),
  defW(95, '現金決済の縮小', {
    sev: 3, bw: 0.6,
    bg: '電子決済の利用率が一定の水準を超えました。', test: 'tests/themes_w.test.ts W95（→S95→S32）',
    elig: (x) => ctys(x, (c) => c.tech > 0.9),
    st: [
      st('a', '初報', [60, 100], '{c}で現金決済が縮小、決済件数が増え現金輸送の需要が減る', { wfx: { ind: { software: 2, bank: -1 } }, sp: [{ th: 'S95', p: 0.6, lag: [10, 40] }], nx: [go('ok', 0.5), go('ng', 0.5)] }),
      fin('ok', [80, 140], '{c}の決済会社が増益', '決済会社の増益', { tone: 'pos' }),
      fin('ng', [80, 140], '{c}で手数料の規制が入り、決済会社の増益幅が縮む', '手数料規制', { wfx: { ind: { software: -1 } } }),
    ],
  }),
  defW(96, '国際研究施設の誘致競争', {
    mode: 'sched', sev: 3, bw: 0.4, cool: 1800, pre: true,
    bg: '複数の国に研究投資の余力があります。', test: 'tests/themes_w.test.ts W96',
    elig: (x) => pairs(x, (a, b) => a.tech > 1 && b.tech > 1, 6),
    st: [
      st('a', '確定', [60, 100], '国際研究施設の誘致に{c}と{c2}が名乗り', { nx: [go('ok', 0.5), go('ng', 0.5)] }),
      fin('ok', [120, 200], '国際研究施設が{c}に決定、精密機器の発注と人材の流入', '{c}に決定', { tone: 'pos', wfx: { prod: 0.00002, ind: { semiequip: 2, construction: 2 } } }),
      fin('ng', [120, 200], '国際研究施設は{c2}に決定、{c}は予算を国内の研究助成に回す', '{c2}に決定', { wfx: { prod: 0.00002, at: 'c2' } }),
    ],
  }),
  defW(97, '特許の国際共同利用協定', {
    sev: 3, bw: 0.4,
    bg: '互換性の低い技術が乱立しています。', test: 'tests/themes_w.test.ts W97',
    elig: (x) => bigT(x, 6),
    st: [
      st('a', '確定', [60, 100], '{c}など各国の企業が特許の共同利用で合意、参入費用が下がり普及が加速', { wfx: { prod: 0.00001, at: 'all', ind: { ev: 2, network: 2 } }, nx: [go('ok', 0.5), go('ng', 0.5)] }),
      fin('ok', [80, 140], '利用件数が増え、特許を持つ側も単価の低下を補う', '件数で補う', { tone: 'pos' }),
      fin('ng', [80, 140], '特許を持つ側の収入が減り、研究費を削る', '研究費の削減', { tone: 'neg', wfx: { ind: { chipdesign: -2 } } }),
    ],
  }),
  defW(98, '統計の大幅な遡及改定', {
    sev: 3, bw: 0.5,
    bg: '速報値と確報値の差が積み重なっています。過去の約定・決算・資産の履歴は書き換えません。', test: 'tests/themes_w.test.ts W98（履歴を書き換えない）',
    elig: (x) => bigT(x, 8),
    st: [
      st('a', '初報', [20, 40], '{c}の統計当局が過去の成長率を大幅に改定、景気予想と政策期待を見直し', { on: (x, k) => { const c = C(x, k.t.c); k.v.dir = c && c.gap > 0 ? 1 : -1; }, wfx: { stk: 0.0004 }, nx: [go('up', 1, (x, k) => Number(k.v.dir) > 0), go('dn', 1)] }),
      fin('up', [40, 70], '{c}の過去の成長は速報より強かった、利上げ観測が強まる', '上方改定', { wfx: { yld: 0.001, senti: 0.05 } }),
      fin('dn', [40, 70], '{c}の過去の成長は速報より弱かった、利下げ観測が強まる', '下方改定', { wfx: { yld: -0.001, senti: -0.05 } }),
    ],
  }),
  defW(99, '地下資源収入の国民基金化', {
    mode: 'sched', sev: 3, bw: 0.4, cool: 2400, pre: true,
    bg: '資源の輸出で黒字が数年続いています。', test: 'tests/themes_w.test.ts W99',
    elig: (x) => ctys(x, (c) => c.tb > 2 && res(c.id, 'crude') + res(c.id, 'natgas') + res(c.id, 'copper') > 5),
    st: [
      st('a', '確定', [80, 140], '{c}が資源収入を国民基金にし海外で分散運用、通貨高を抑える', { wfx: { fx: -0.0003 }, nx: [go('lo', 1, (x) => comLvl(x, 'crude') < 0.9), go('ok', 1)] }),
      fin('ok', [120, 200], '{c}の国民基金が順調に積み上がる', '積み上がる', { tone: 'pos' }),
      fin('lo', [80, 140], '資源安でも{c}は基金の範囲で財政支出を下支え', '資源安の下支え', { wfx: { gap: 0.003 } }),
    ],
  }),
  defW(100, '世界同時の設備更新期', {
    mode: 'sched', sev: 4, bw: 0.4, cool: 2400, pre: true,
    bg: '過去の投資ブームで入れた設備の更新時期が重なっています。', test: 'tests/themes_w.test.ts W100（→S100→S84）',
    elig: (x) => bigT(x, 6),
    st: [
      st('a', '確定', [80, 140], '{c}など世界で設備の更新期が集中、機械の受注が増える', { wfx: { ind: { robotics: 4, semiequip: 3, construction: 2 }, gap: 0.003, at: 'all' }, sp: [{ th: 'S100', p: 0.6, lag: [10, 40] }], nx: [go('ok', 0.6), go('ng', 0.4)] }),
      fin('ok', [60, 100], '更新需要が一巡し、機械の受注が平常に戻る', '一巡', {}),
      fin('ng', [80, 140], '資金難の国では延命修理に需要が移り、更新の山がずれる', '延命修理へ', { wfx: { ind: { robotics: -2 } } }),
    ],
  }),
];

import { COUNTRY_DEFS } from '../wx/countries';
const BL: Record<string, string> = Object.fromEntries(COUNTRY_DEFS.map((d) => [d.id, d.bloc]));
function COUNTRY_BLOC2(id: string) { return BL[id] ?? id; }
void indW;
