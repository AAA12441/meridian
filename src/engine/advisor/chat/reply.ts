// 内蔵型アドバイザーの回答（v25）。外部のAI・乱数は使わない。
// 質問を「対象 × 聞き方 × 画面 × 直前の会話」に分けて読み（parse.ts）、ゲーム内の情報を tools.ts から必要な分だけ取り、
// 文章・表・グラフ・操作ボタンに組み立てる。答えられる情報がないときは、推測で文章を作らず「答えられない」と返す。
// ・数字はすべていまのゲームの状態から読む（存在しない銘柄・会社・機能を作らない）
// ・値動きの理由は公開情報からの推定と明示する。将来は確定として言わない。利益を保証しない
// ・売買などの操作は「ボタンを出すだけ」。実行は画面側で確認を取ってから、既存の処理を呼ぶ
import type { Game } from '../../game';
import type { Company } from '../../types';
import { SECTOR_MAP } from '../../data';
import { divMetrics } from '../../dividends';
import { FUND_DEFS, FUND_MAP, type FundId } from '../../funds/defs';
import { periodReturn } from '../../funds/analytics';
import { allStockRows } from '../../lco/view';
import type { Answer, TierId } from '../types';
import { PERSONA_MAP, TIER_MAP, tierRank, type PersonaDef } from '../defs';
import { man, months, pc, spc, yen } from '../analyze';
import type { Snap } from '../snapshot';
import { classify, type IntentId } from '../intent';
import { answer, makeCtx, pickStocks } from '../answer';
import { BASE_RET, OPT_ADD, PES_SUB, defaultInput, monthsTo, needMonthly, project } from '../project';
import { signals } from '../trade';
import { kbById, screenHelp, searchKb, type KbEntry } from '../kb';
import {
  analyzeBusiness, analyzePortfolio, closes, getAdviceRecord, getCasinoStats, getCountryEconomy, getRealEstate, getRecentNews, getStockDetails, getTransactionHistory, getWorldEconomy,
  getLiquidationEstimate, playerFirms, simulateInvestment, type StockInfo,
} from '../tools';
import { parse, pickFirm, pickRef, type Parse } from './parse';
import { followOns, ipoCandidates, portfolioReview, rankDeals, riskAlerts, scoreVenture, valuationCheck, RISK_NAME } from '../../vc/advice';
import { SEC as VSEC, STAGES as VSTAGES } from '../../vc/data';
import { fmtOku } from '../../vc/core';
import type { Venture } from '../../vc/types';
import { changeImpact, countryInText, exposure, govAgenda, govRisk, pendingLaws, polOf, sectorName } from '../../politics/advice';
import { leaderBrief, recentLeaderChanges } from '../../politics/people/advice';
import { EL_KIND, ctyName, govText, leadersOf, nextElection, upcoming, uncLabel } from '../../politics/view';
import type { ChatAction, ChatBlock, ChatMem, ChatReply, ChatReq, Ref } from './types';

interface Ctx { g: Game; req: ChatReq; p: Parse; sn: Snap; mem: ChatMem; rank: number; P: PersonaDef }
interface Out { topic: string; blocks: (ChatBlock | null | false | undefined)[]; actions?: (ChatAction | null | false | undefined)[]; chips?: string[]; focus?: Ref; list?: Ref[]; amount?: number; pending?: { q: string }; unknown?: boolean }

// ---------------------------------------------------------------- 部品
const tx = (text: string, em = false): ChatBlock => ({ t: 'text', text, ...(em ? { em: true } : {}) });
const li = (h: string | undefined, items: (string | false | null | undefined)[]): ChatBlock | null => { const xs = items.filter(Boolean) as string[]; return xs.length ? { t: 'list', h, items: xs } : null; };
const note = (text: string): ChatBlock => ({ t: 'note', text });
const nav = (label: string, path: string): ChatAction => ({ k: 'nav', label, path });
const ask = (label: string, q: string): ChatAction => ({ k: 'ask', label, q });
const NO_GUARANTEE = '将来の値動きは分かりません。公開されている数字からの見立てで、利益を保証するものではありません。';
const GUESS = 'ここに挙げた理由は公開されている情報からの推定です。実際の原因と違うことがあります。';
const sref = (c: Company): Ref => ({ k: 'stock', id: c.id, name: c.name });
const per = (v: number | null) => (v === null ? '—（赤字）' : `${v.toFixed(1)}倍`);
const sy = (v: number) => `${v >= 0 ? '+' : '−'}${man(Math.abs(v))}`;

/** 新しく買うのに使える目安の額：生活費3か月分を残した現金の25%（純資産の10%まで） */
function budgetOf(sn: Snap): number {
  const spare = sn.cash - (sn.expense.livingRef + sn.expense.loan) * 3;
  return spare <= 0 ? 0 : Math.max(0, Math.min(spare * 0.25, Math.max(sn.total, 0) * 0.1));
}
/** 売買のボタン。rec（アドバイザーが勧めた）のときは提案として記録し、その後の値動きを追跡する */
function tradeAct(c: Ctx, co: Company, side: 'buy' | 'sell', qty: number, reasons: string[], risks: string[], rec: boolean): ChatAction | null {
  const g = c.g;
  if (!(qty > 0) || co.status === 'delisted' || g.checkQty(co, side, qty)) return null;
  let prop: number | undefined;
  if (rec) {
    const p = g.advisor.chatPropose({ t: 'stock', cid: co.id, side, qty, reasons, risks });
    if (p) { prop = p.id; if (p.qty !== qty && !g.checkQty(co, side, p.qty)) qty = p.qty; }
  }
  return { k: 'trade', label: `${co.name}を${qty.toLocaleString('ja-JP')}株 ${side === 'buy' ? '購入する' : '売却する'}`, cid: co.id, side, qty, ...(prop !== undefined ? { prop } : {}) };
}
function stockCard(i: StockInfo, tag?: string) {
  return {
    title: `${i.name}（${i.ticker}）`, sub: `${i.sector}・${i.country}`, tag, path: i.path,
    rows: [
      ['現在値', `${yen(i.price)}（前日比 ${spc(i.chg1d)}）`], ['PER', per(i.per)], ['配当利回り', pc(i.yield)], ['売上成長率', `年${pc(i.growth, 0)}`], ['財務の健全度', `${i.health}/5`],
      ...(i.risk !== null ? [['投資リスク', `${i.risk}/5`] as [string, string]] : []),
      ...(i.held ? [['保有', `${i.held.shares.toLocaleString('ja-JP')}株・評価損益 ${sy(i.held.pl)}（${spc(i.held.plPct)}）`] as [string, string]] : []),
    ] as [string, string][],
  };
}
function sectorPe(g: Game, co: Company): number | null {
  const xs = g.s.companies.filter((x) => x.sector === co.sector && x.status === 'listed' && x.id !== co.id).map((x) => divMetrics(x, g.fxOf(x)).per).filter((v): v is number => v !== null && v > 0 && v < 200).sort((a, b) => a - b);
  return xs.length >= 3 ? xs[Math.floor(xs.length / 2)] : null;
}
/** 銘柄の良い点・気になる点（公開されている指標だけ） */
function verdict(c: Ctx, co: Company) {
  const { g, sn } = c, m = divMetrics(co, g.fxOf(co)), pros: string[] = [], cons: string[] = [];
  const sg = signals(g, sn, co, g.advisor.tp), med = sectorPe(g, co), p = sn.pos.find((x) => x.c.id === co.id);
  const k = co.candles, b20 = k.length > 20 ? k[k.length - 21].c : 0, m20 = b20 > 0 ? co.price / b20 - 1 : null;
  if (med && m.per !== null) { const r = m.per / med; if (r < 0.75) pros.push(`PER ${m.per.toFixed(1)}倍は同じ業種の中央値（${med.toFixed(1)}倍）より割安`); else if (r > 1.5) cons.push(`PER ${m.per.toFixed(1)}倍は同じ業種の中央値（${med.toFixed(1)}倍）より割高で、期待が外れると下げが大きい`); }
  if (co.growth >= 0.08 && co.margin > 0) pros.push(`売上が年${pc(co.growth, 0)}で伸び、営業利益率は${pc(co.margin, 0)}`);
  if (co.health >= 4) pros.push(`財務の健全度が ${co.health}/5 と高い`);
  if (m.yld >= 0.03 && m.safety >= 55) pros.push(`配当利回り ${pc(m.yld)}（配当の安全性の推定値 ${Math.round(m.safety)}）`);
  for (const x of sg.fNotes) cons.push(x);
  if (m20 !== null && m20 <= -0.1) cons.push(`この1か月で ${spc(m20)} と下げが続いている`);
  if (m20 !== null && m20 >= 0.2) cons.push(`この1か月で ${spc(m20)} 上がっており、高値づかみのおそれがある`);
  if (co.action) cons.push('買収・統合の手続き中で、株価は条件に沿って動く');
  if (co.risk >= 4) cons.push(`投資リスクが ${co.risk}/5 と高く、値動きが大きい`);
  if (p && p.w > 0.25) cons.push(`すでに株式・投資信託の${pc(p.w, 0)}を占めており、買い増すと偏りが強まる`);
  if (sn.fundMonths !== null && sn.fundMonths < 3) cons.push(`現金が支出の約${months(sn.fundMonths)}分しかなく、先に現金を厚くしたい`);
  for (const x of sg.mNotes) cons.push(`${x}（会社の外の要因）`);
  const hard = co.status === 'distressed' || sg.F >= 2 || !!co.action;
  const score = pros.length - sg.F * 1.5 - (cons.length - sg.F - sg.M) * 0.7 - sg.M * 0.3;
  return { pros, cons, score, hard, F: sg.F, M: sg.M, m, p, m20 };
}
const chartOf = (co: Company, n = 60): ChatBlock | null => { const pts = closes(co, n); return pts.length >= 5 ? { t: 'line', h: `株価の推移（直近${pts.length}日）`, series: [{ name: co.name, pts }], x0: `${pts.length}日前`, x1: '今日', fmt: 'price' } : null; };

/** 既存の相談の回答（answer.ts）をチャットの部品に直す */
function fromAnswer(c: Ctx, a: Answer, topic: string): Out {
  const blocks: ChatBlock[] = [tx(a.head, true)];
  for (const s of a.sections) blocks.push({ t: 'list', h: s.h, items: s.lines });
  if (a.table) blocks.push({ t: 'table', cols: a.table.cols, rows: a.table.rows });
  const actions: ChatAction[] = a.links.map((l) => nav(l.label, l.path));
  if (a.locked) actions.unshift({ k: 'hire', label: `${TIER_MAP[a.locked].name}と契約する`, tier: a.locked });
  return { topic, blocks, actions, chips: a.chips };
}
function legacy(c: Ctx, intent: IntentId, cid?: string): Out {
  const adv = c.g.advisor, st = adv.st;
  // チャットでは、無料でも基本の分析（一般アドバイザー相当）までは答える。上級・専属の分析は契約が必要
  const tier: TierId = c.rank < 1 ? 'standard' : adv.tierEff;
  const base = classify(c.p.raw, c.g.s.companies);
  return fromAnswer(c, answer(makeCtx(c.g, st.persona, tier, st.seq, { ...base, intent, score: 9, cid: cid ?? base.cid, years: c.p.years !== undefined ? Math.max(1, Math.round(c.p.years)) : base.years })), intent);
}

// ---------------------------------------------------------------- 株式
function stockView(c: Ctx, r: Ref): Out {
  const { g, sn } = c;
  const info = getStockDetails(g, r.id);
  if (!info) return unknownOut(c, `「${r.name}」はいま取引できる銘柄の中に見つかりませんでした。`);
  if (info.kind === 'lstock') {
    return { topic: 'stock', focus: r, blocks: [
      tx(`${info.name}（${info.ticker}）は${info.country}の${info.sector}の会社です。財務の健全度は ${info.health}/5、売上は年${pc(info.growth, 0)}で${info.growth >= 0.05 ? '伸びています' : info.growth < 0 ? '減っています' : 'ほぼ横ばいです'}。`, true),
      { t: 'cards', cards: [stockCard(info)] },
      li('見るポイント', [info.per !== null && info.per > 35 ? `PER ${info.per.toFixed(1)}倍は割高な水準です` : info.per !== null && info.per < 10 ? `PER ${info.per.toFixed(1)}倍は低い水準です（低い理由がないかを確認）` : null, info.margin < 0 ? '営業赤字です' : `営業利益率 ${pc(info.margin, 0)}`, info.status !== '上場' ? `状態：${info.status}` : null]),
      note(`この銘柄は、銘柄の画面を開くと売買できます。${NO_GUARANTEE}`),
    ], actions: [nav(`${info.ticker}の画面を開く`, info.path)], chips: ['おすすめの株は？', 'ポートフォリオを評価して'] };
  }
  const co = g.company(info.id)!, v = verdict(c, co);
  const stance = v.hard ? 'いまは新しく買うのを見送ることを勧めます。' : v.score >= 2 ? '買いを検討できる水準です（少額から、数回に分けて）。' : v.score >= 0.5 ? '大きな不安はありませんが、急いで買う理由も強くありません。' : '気になる点が多く、いまは様子を見ることを勧めます。';
  const budget = budgetOf(sn), qty = budget > 0 ? g.maxBuyQty(co.id, budget) : 0;
  const rec = !v.hard && v.score >= 2 && qty > 0;
  const acts: (ChatAction | null)[] = [];
  if (rec) acts.push(tradeAct(c, co, 'buy', qty, v.pros.slice(0, 3), v.cons.slice(0, 2).concat('株価は下がることがあります'), true));
  else if (!v.hard && v.score >= 0.5 && qty > 1) acts.push(tradeAct(c, co, 'buy', Math.max(1, Math.floor(qty / 2)), [], [], false)); // 強くは勧めないとき：目安の半分の数量だけ出す（気になる点が多いときは出さない）
  if (v.p && v.hard) acts.push(tradeAct(c, co, 'sell', g.availableShares(co.id), v.cons.slice(0, 3), ['売ったあとに株価が戻ることがあります'], true));
  else if (v.p) acts.push(tradeAct(c, co, 'sell', Math.max(1, Math.floor(g.availableShares(co.id) / 2)), [], [], false));
  acts.push(nav(`${co.ticker}の詳細を確認する`, `/stock/${co.id}`), ask('投資シミュレーションを実行する', `${co.name}を${man(Math.max(100_000, Math.round(budget / 1e4) * 1e4 || 1_000_000))}買ったらどうなる？`));
  return { topic: 'stock', focus: r, blocks: [
    tx(`${co.name}（${co.ticker}）：${stance}`, true),
    { t: 'cards', cards: [stockCard(info, v.p ? '保有中' : undefined)] },
    chartOf(co),
    { t: 'proscons', proLabel: '良い点', conLabel: '気になる点', pros: v.pros.length ? v.pros : ['目立つ強みは見当たりません'], cons: v.cons.length ? v.cons : ['目立つ悪材料は見当たりません'] },
    c.req.level === 'expert' ? li('追加の指標', [`PBR ${v.m.pbr !== null ? `${v.m.pbr.toFixed(2)}倍` : '—'}・ROE ${v.m.roe !== null ? pc(v.m.roe) : '—'}・配当性向 ${v.m.payout !== null ? pc(v.m.payout, 0) : '—'}`, info.vol !== null ? `過去の値動きからみた年率の変動率 約${pc(info.vol, 0)}` : null, info.earningsIn !== null ? `次の決算発表まで${info.earningsIn}日` : null]) : info.earningsIn !== null && info.earningsIn <= 5 ? li(undefined, [`あと${info.earningsIn}日で決算発表です。発表の前後は値動きが大きくなります`]) : null,
    rec ? tx(`買う場合の目安：${qty.toLocaleString('ja-JP')}株（約${man(qty * co.price)}）。生活費の3か月分を残した現金の4分の1、かつ純資産の1割までに抑えた額です。`) : !qty && !v.hard ? tx('いまは生活費の3か月分を超える余裕資金がないため、買う数量の目安は出していません。') : null,
    note(NO_GUARANTEE),
  ], actions: acts, chips: [`${co.name}はなぜ${(v.m20 ?? 0) < 0 ? '下がって' : '動いて'}いる？`, v.p ? '損切りしたほうがいい？' : '100万円買ったらどうなる？', 'ほかのおすすめは？'] };
}

function moveReasons(c: Ctx, co: Company, down: boolean): { rs: string[]; news: ReturnType<typeof getRecentNews> } {
  const { g, sn } = c, rs: string[] = [];
  const d1 = sn.idx.d1, d20 = sn.idx.d20, t = sn.sectorTrend.find((x) => x.id === co.sector);
  if (down) {
    if (d1 !== null && d1 < -0.01) rs.push(`市場全体が前日比 ${spc(d1)} と下げている`); else if (d20 !== null && d20 < -0.05) rs.push(`市場全体がこの1か月で ${spc(d20)} 下げている`);
    if (t && t.m20 < -0.03) rs.push(`${t.name}の株がこの1か月で平均 ${spc(t.m20)} と弱い`);
    for (const x of signals(g, sn, co, g.advisor.tp).fNotes) rs.push(x);
    if (sn.cycle.tone === 'neg') rs.push(`景気は「${sn.cycle.name}」の局面`);
  } else {
    if (d1 !== null && d1 > 0.01) rs.push(`市場全体が前日比 ${spc(d1)} と上げている`); else if (d20 !== null && d20 > 0.05) rs.push(`市場全体がこの1か月で ${spc(d20)} 上げている`);
    if (t && t.m20 > 0.03) rs.push(`${t.name}の株がこの1か月で平均 ${spc(t.m20)} と強い`);
    if (co.growth >= 0.1) rs.push(`売上が年${pc(co.growth, 0)}で伸びている`);
  }
  if (co.action) rs.push('買収・統合の手続きが進んでおり、株価は提示された条件に沿って動いている');
  const news = getRecentNews(g, { days: 10, limit: 20 }).filter((n) => n.companies.includes(co.name) && (down ? n.tone !== 'pos' : n.tone !== 'neg')).slice(0, 3);
  for (const n of news) rs.push(`${n.ago}のニュース「${n.title}」`);
  return { rs, news };
}
function stockWhy(c: Ctx, r: Ref | undefined): Out {
  const { g, sn } = c;
  const co = r && r.k === 'stock' ? g.company(r.id) : undefined;
  if (!co) {
    if (r?.k === 'lstock') return stockView(c, r);
    const down = /(上|騰|高)/.test(c.p.n) && !/(下|落|安)/.test(c.p.n) ? [] : sn.pos.filter((p) => p.day < -0.003 || (p.m20 ?? 0) < -0.04 || p.plPct < -0.05).sort((a, b) => a.pl - b.pl).slice(0, 3);
    if (!sn.pos.length) return { topic: 'stock', blocks: [tx('どの銘柄のことか分かりませんでした。銘柄の名前を入れるか、銘柄の画面を開いてから聞いてください。', true)], chips: ['おすすめの株は？', '今の世界経済はどんな状況？'] };
    if (!down.length) return { topic: 'stock', blocks: [tx('いま大きく下げている保有株はありません。', true), { t: 'table', cols: ['銘柄', '前日比', '評価損益'], rows: sn.pos.slice(0, 5).map((p) => ({ cells: [p.c.name, spc(p.day), `${sy(p.pl)}（${spc(p.plPct)}）`], path: `/stock/${p.c.id}`, tone: p.pl >= 0 ? 'pos' as const : 'neg' as const })) }], list: sn.pos.slice(0, 5).map((p) => sref(p.c)), chips: ['ポートフォリオを評価して'] };
    const blocks: ChatBlock[] = [tx(`下げが目立つ保有株は ${down.map((p) => p.c.name).join('・')} です。それぞれ考えられる理由を挙げます。`, true)];
    for (const p of down) { const { rs } = moveReasons(c, p.c, true); blocks.push({ t: 'list', h: `${p.c.name}（前日比 ${spc(p.day)}・評価損益 ${spc(p.plPct)}）`, items: rs.length ? rs : ['目立つ悪材料は見当たらず、日々の売り買いによる値動きの範囲とみられます'] }); }
    blocks.push(note(GUESS));
    return { topic: 'stock', blocks, list: down.map((p) => sref(p.c)), focus: sref(down[0].c), actions: [nav(`${down[0].c.ticker}の詳細を確認する`, `/stock/${down[0].c.id}`), nav('経済ニュースを確認する', '/news')], chips: ['損切りしたほうがいい？', 'ポートフォリオを評価して'] };
  }
  const k = co.candles, b20 = k.length > 20 ? k[k.length - 21].c : 0, m20 = b20 > 0 ? co.price / b20 - 1 : 0;
  const d = co.prevClose ? co.price / co.prevClose - 1 : 0;
  const down = /(上|騰|高)/.test(c.p.n) && !/(下|落|安)/.test(c.p.n) ? false : /(下|落|安)/.test(c.p.n) ? true : d < 0 || (d === 0 && m20 < 0);
  const { rs, news } = moveReasons(c, co, down);
  const opposite = down ? d > 0.003 && m20 > 0.02 : d < -0.003 && m20 < -0.02;
  return { topic: 'stock', focus: sref(co), blocks: [
    tx(opposite ? `${co.name}は、前日比 ${spc(d)}・1か月で ${spc(m20)} と、いまは${down ? '下がって' : '上がって'}いません。参考として${down ? '下げ' : '上げ'}につながる材料を挙げます。` : `${co.name}は前日比 ${spc(d)}・この1か月で ${spc(m20)} です。${rs.length ? `考えられる理由は${rs.length}つあります。` : '理由になりそうな材料は見当たりません。'}`, true),
    chartOf(co),
    li('考えられる理由（推定）', rs.length ? rs : ['目立つ材料は見当たらず、日々の売り買いによる値動きの範囲とみられます']),
    news.length ? { t: 'news', h: '関連するニュース', items: news.map((n) => ({ title: n.title, ago: n.ago, tone: n.tone, impact: n.impact ?? undefined, path: '/news' })) } : null,
    note(GUESS),
  ], actions: [nav(`${co.ticker}の詳細を確認する`, `/stock/${co.id}`), nav('経済ニュースを確認する', '/news')], chips: [g.s.holdings[co.id]?.shares ? '損切りしたほうがいい？' : 'これ買ったほうがいい？', '今の世界経済はどんな状況？'] };
}

/** 売るべきか（損切り・利益確定）。会社の中身の悪化と、外の要因による下げを分けて判断する */
function stockCut(c: Ctx, r: Ref | undefined): Out {
  const { g, sn } = c;
  const one = r && r.k === 'stock' ? sn.pos.find((p) => p.c.id === r.id) : undefined;
  if (r && r.k === 'stock' && !one) {
    const co = g.company(r.id);
    return { topic: 'stock', focus: r, blocks: [tx(`${r.name}は保有していないので、売る判断は必要ありません。`, true)], actions: co ? [nav(`${co.ticker}の詳細を確認する`, `/stock/${co.id}`)] : [], chips: ['これ買ったほうがいい？', 'ポートフォリオを評価して'] };
  }
  const judge = (p: Snap['pos'][number]) => {
    const sg = signals(g, sn, p.c, g.advisor.tp), av = g.availableShares(p.c.id);
    if (p.c.status === 'distressed' || sg.F >= 2) return { sell: av, rec: true, word: '売却を勧めます', why: `会社の中身が悪化しています（${sg.fNotes.slice(0, 2).join('・') || '経営危機'}）。値段が戻るのを待つ理由が弱い状態です。` };
    if (sg.F === 1 && p.plPct < -0.1) return { sell: Math.max(1, Math.floor(av / 2)), rec: true, word: '半分を売って様子を見ることを勧めます', why: `気になる点が1つあります（${sg.fNotes[0]}）。全部を持ち続けるより、損失の広がりを半分に抑える案です。` };
    if (p.plPct >= 0.3 && p.w > 0.2) return { sell: Math.max(1, Math.floor(av / 3)), rec: true, word: '一部の利益確定を勧めます', why: `含み益が ${spc(p.plPct)} あり、株式・投資信託の${pc(p.w, 0)}を占めています。3分の1を売ると偏りが和らぎます。` };
    if (p.plPct < -0.05) return { sell: Math.max(1, Math.floor(av / 2)), rec: false, word: '急いで売る必要はありません', why: sg.M > 0 ? `下げの理由は会社の外にあります（${sg.mNotes[0]}）。会社の中身（売上・利益・財務）は崩れていません。` : '会社の中身（売上・利益・財務）に悪化は見当たりません。買った理由が変わっていないなら、値動きだけで売る必要はありません。' };
    return { sell: Math.max(1, Math.floor(av / 2)), rec: false, word: '持ち続けて問題ありません', why: '会社の中身に悪化は見当たらず、損失も大きくありません。' };
  };
  if (one) {
    const j = judge(one), co = one.c;
    return { topic: 'stock', focus: sref(co), blocks: [
      tx(`${co.name}：${j.word}。`, true),
      tx(`保有 ${one.shares.toLocaleString('ja-JP')}株・取得単価 ${yen(one.cost / one.shares)} → 現在値 ${yen(co.price)}。評価損益は ${sy(one.pl)}（${spc(one.plPct)}）で、株式・投資信託の${pc(one.w, 0)}を占めています。`),
      li('判断した理由', [j.why]),
      { t: 'proscons', proLabel: '売る場合', conLabel: '持ち続ける場合', pros: ['損失（または利益）がいまの額で確定し、資金をほかに回せる', one.pl < 0 ? '売却損は年内の利益と相殺され、税金が減る' : '売却益には約20%の税金がかかる'], cons: ['株価が戻れば損失は消える', '中身が悪化している場合は、さらに下がるおそれがある'] },
      note(NO_GUARANTEE),
    ], actions: [tradeAct(c, co, 'sell', j.sell, [j.why], ['売ったあとに株価が戻ることがあります'], j.rec), nav(`${co.ticker}の詳細を確認する`, `/stock/${co.id}`)], chips: [`${co.name}はなぜ下がっている？`, 'ポートフォリオを評価して'] };
  }
  const cand = sn.pos.filter((p) => p.plPct < -0.05 || p.c.status !== 'listed').sort((a, b) => a.plPct - b.plPct).slice(0, 5);
  if (!sn.pos.length) return { topic: 'stock', blocks: [tx('個別の株を保有していないので、損切りの対象はありません。', true)], chips: ['おすすめの株は？'] };
  if (!cand.length) return { topic: 'stock', blocks: [tx('いま損切りを考える必要のある保有株はありません（5%を超える含み損の銘柄がありません）。', true)], actions: [nav('資産状況を確認する', '/portfolio')], chips: ['ポートフォリオを評価して'] };
  const js = cand.map((p) => ({ p, j: judge(p) }));
  const top = js.find((x) => x.j.rec);
  return { topic: 'stock', list: cand.map((p) => sref(p.c)), focus: top ? sref(top.p.c) : undefined, blocks: [
    tx(top ? `含み損のある${cand.length}銘柄のうち、売却を考えたいのは${js.filter((x) => x.j.rec).map((x) => x.p.c.name).join('・')}です。` : `含み損のある${cand.length}銘柄を見ましたが、会社の中身が崩れているものはありません。急いで売る必要はありません。`, true),
    { t: 'table', cols: ['銘柄', '評価損益', '構成比', '判断'], rows: js.map(({ p, j }) => ({ cells: [p.c.name, `${sy(p.pl)}（${spc(p.plPct)}）`, pc(p.w, 0), j.word], path: `/stock/${p.c.id}`, tone: j.rec ? 'neg' as const : 'neu' as const })) },
    li('判断の基準', ['会社の中身（売上・利益・財務・配当）が悪化した → 売却を検討', '市場全体や業種につられて下がっただけ → 持ち続ける選択もある', top ? `${top.p.c.name}：${top.j.why}` : null]),
    note(NO_GUARANTEE),
  ], actions: [top ? tradeAct(c, top.p.c, 'sell', top.j.sell, [top.j.why], ['売ったあとに株価が戻ることがあります'], true) : null, nav('資産状況を確認する', '/portfolio')], chips: cand.slice(0, 2).map((p) => `${p.c.name}はなぜ下がっている？`) };
}

function stockSim(c: Ctx, r: Ref, amount: number): Out {
  const { g, sn } = c;
  const s = simulateInvestment(g, { query: r.id, amount });
  if (!s) return unknownOut(c, `「${r.name}」はいま取引できる銘柄の中に見つかりませんでした。`);
  if (s.kind === 'lstock') return { topic: 'sim', focus: r, amount, blocks: [tx(`${s.name}を${man(amount)}買うと、いまの株価（${yen(s.price)}）で約${s.qty.toLocaleString('ja-JP')}株です。配当は年およそ ${man(s.dividendYear)} の見込みです。`, true), note('この銘柄は、銘柄の画面を開くと売買と詳しい試算ができます。')], actions: [nav('銘柄の画面を開く', `/lstock/${r.id.slice(1)}`)] };
  const over = amount > sn.cash;
  const blocks: (ChatBlock | null)[] = [
    tx(`${s.name}を${man(amount)}買う場合の試算です。${s.kind === 'fund' ? `基準価額 ${yen(s.price)}` : `いまの株価 ${yen(s.price)} で${s.qty.toLocaleString('ja-JP')}株、代金は手数料 ${yen(s.fee)} を含めて ${yen(s.cost)}`}です。`, true),
    s.scenarios.length ? { t: 'table', h: '1年後の評価額の幅（過去の値動きの大きさから）', cols: ['場合', '値動き', '評価額', '損益（配当込み）'], rows: s.scenarios.map((x) => ({ cells: [x.label, spc(x.pct, 0), man(x.value), sy(x.pl)], tone: x.pl > 0 ? 'pos' as const : x.pl < 0 ? 'neg' as const : 'neu' as const })) } : null,
    li('買った後の状態', [over ? `いまの現金（${man(sn.cash)}）では足りません。買えるのは ${man(sn.cash)} までです` : `現金は ${man(s.cashAfter)} になります${sn.expense.livingRef > 0 ? `（支出の約${months(s.cashAfter / Math.max(1, sn.expense.livingRef + sn.expense.loan))}分）` : ''}`, s.kind === 'stock' ? `この銘柄が株式・投資信託に占める割合は ${pc(s.weightAfter, 0)} になります${s.weightAfter > 0.25 ? '（偏りが大きくなります）' : ''}` : null, s.dividendYear > 0 ? `配当は年およそ ${man(s.dividendYear)}（税引前・いまの配当が続いた場合）` : null]),
    note(`値動きの幅は、過去の日々の値動きから求めた目安（年率${s.vol !== null ? pc(s.vol, 0) : '—'}）で、この範囲に収まる保証はありません。もっと大きく下がることもあります。`),
  ];
  const co = s.kind === 'stock' ? g.company(s.id) : undefined;
  const acts: (ChatAction | null)[] = [];
  if (co && s.ok) acts.push(tradeAct(c, co, 'buy', s.qty, [], [], false));
  if (s.kind === 'fund' && s.ok) acts.push({ k: 'fund', label: `${s.name}を${man(s.qty)}購入する`, fid: s.id, amt: s.qty });
  if (!s.ok && s.error && !over) blocks.splice(1, 0, tx(`いまは注文できません：${s.error}`));
  acts.push(nav(s.kind === 'fund' ? 'ファンドの詳細を確認する' : '銘柄詳細を確認する', s.kind === 'fund' ? `/fund/${s.id}` : `/stock/${s.id}`));
  return { topic: 'sim', focus: r, amount, blocks, actions: acts, chips: ['これ買ったほうがいい？', '半分の金額ならどうなる？', 'ポートフォリオを評価して'] };
}

type Theme = 'defensive' | 'dividend' | 'growth' | 'cheap' | null;
function themeOf(n: string): Theme {
  if (/(景気後退|不況|暴落|下落|下げ|リセッション).{0,8}(強|耐|備|負けな)|ディフェンシブ|守り|安全|安定し|リスクが?(低|小さ|少)/.test(n)) return 'defensive';
  if (/(高配当|配当.{0,6}(高|多|良|重視|狙)|インカム)/.test(n)) return 'dividend';
  if (/(成長|グロース|伸び|将来性)/.test(n)) return 'growth';
  if (/(割安|バリュー|安い|お買い得)/.test(n)) return 'cheap';
  return null;
}
function stockPick(c: Ctx): Out {
  const { g, sn, p } = c, theme = themeOf(p.n), sec = p.sector;
  const n = c.req.detail === 'short' ? 2 : c.rank >= 2 ? 4 : 3;
  let cos: { co: Company; reason: string }[] = [];
  let label = `${c.P.title}の基準で選んだ候補`;
  if (theme || sec) {
    let pool = g.s.companies.filter((x) => x.status === 'listed' && !x.action && x.price > 0 && (!sec || x.sector === sec.id));
    const m = (x: Company) => divMetrics(x, g.fxOf(x));
    if (theme === 'defensive') { pool = pool.filter((x) => x.health >= 4 && x.risk <= 3 && x.margin > 0).sort((a, b) => a.risk - b.risk || SECTOR_MAP[a.sector].cycleBeta - SECTOR_MAP[b.sector].cycleBeta || b.health - a.health || m(b).yld - m(a).yld); label = '景気の悪化に比較的強い候補（財務が健全・値動きが小さい・景気に左右されにくい業種）'; }
    else if (theme === 'dividend') { pool = pool.filter((x) => x.health >= 3 && m(x).safety >= 50 && m(x).yld >= 0.025).sort((a, b) => m(b).yld - m(a).yld); label = '配当利回りが高く、配当の安全性（推定）が一定以上の候補'; }
    else if (theme === 'growth') { pool = pool.filter((x) => x.margin > 0 && x.health >= 3).sort((a, b) => b.growth - a.growth); label = '売上の伸びが大きく、黒字の候補'; }
    else if (theme === 'cheap') { pool = pool.filter((x) => x.health >= 3 && m(x).per !== null && m(x).per! > 0).sort((a, b) => m(a).per! - m(b).per!); label = 'PERが低く、財務に大きな不安のない候補'; }
    else { pool = pool.filter((x) => x.margin > 0).sort((a, b) => b.health - a.health || b.growth - a.growth); label = `${sec!.name}の中で、財務と成長のバランスが良い候補`; }
    if (sec && theme) label = `${sec.name}の中で：${label}`;
    const used = new Set<string>();
    for (const co of pool) { if (!sec && used.has(co.sector)) continue; used.add(co.sector); const mm = m(co); cos.push({ co, reason: `${SECTOR_MAP[co.sector].name}・財務の健全度 ${co.health}/5・投資リスク ${co.risk}/5・配当利回り ${pc(mm.yld)}・売上成長 年${pc(co.growth, 0)}` }); if (cos.length >= n) break; }
  } else cos = pickStocks({ g, sn, P: c.P }, n).map((x) => ({ co: x.co, reason: x.reason }));
  if (!cos.length) return { topic: 'pick', blocks: [tx(sec ? `いまの上場銘柄の中に、条件に合う${sec.name}の候補が見つかりませんでした。` : '条件に合う候補が、いまの上場銘柄の中に見つかりませんでした。', true), note('条件に合わない銘柄を無理に挙げることはしません。')], actions: [nav('スクリーナーで探す', '/stocks/screen')], chips: ['おすすめの株は？', '投資の基本を教えて'] };
  const warn = sn.fundMonths !== null && sn.fundMonths < 3 && sn.expense.livingRef > 0;
  const fund = !theme && !sec ? FUND_DEFS.find((d) => d.cat === 'global') : undefined;
  const top = cos[0].co, v = verdict(c, top), budget = budgetOf(sn), qty = budget > 0 ? g.maxBuyQty(top.id, budget) : 0;
  const cards = cos.map((x, i) => stockCard(getStockDetails(g, x.co.id)!, i === 0 ? '第1候補' : undefined));
  return { topic: 'pick', list: cos.map((x) => sref(x.co)), focus: sref(top), blocks: [
    tx(warn ? `先に現金を厚くすることを勧めます（いまは支出の約${months(sn.fundMonths!)}分）。そのうえで候補を挙げます。` : `${label}を${cos.length}社挙げます。`, true),
    { t: 'cards', cards },
    li('選んだ理由', cos.map((x) => `${x.co.name}：${x.reason}`)),
    fund ? tx(`個別の銘柄を選ぶのが不安なら、広く分散した「${fund.short || fund.name}」（信託報酬 年${fund.fee}%）を毎月積み立てる方法もあります。`) : null,
    li('買うときの注意', ['一度に買わず、数回に分ける', '1銘柄は株式・投資信託の2割までにする', qty > 0 ? `${top.name}なら、いまの余裕資金からの目安は${qty.toLocaleString('ja-JP')}株（約${man(qty * top.price)}）` : 'いまは生活費の3か月分を超える余裕資金がないため、数量の目安は出していません']),
    note(`候補はいまの公開されている指標で選んだものです。${NO_GUARANTEE}`),
  ], actions: [
    !warn && qty > 0 && !v.hard ? tradeAct(c, top, 'buy', qty, [cos[0].reason], v.cons.slice(0, 2).concat('株価は下がることがあります'), true) : null,
    nav(`${top.ticker}の詳細を確認する`, `/stock/${top.id}`), ask('投資シミュレーションを実行する', `${top.name}を100万円買ったらどうなる？`), fund ? nav('積立を設定する', '/funds/plans') : null,
  ], chips: ['その中でリスクが低いのは？', 'その中で配当が多いのは？', '2社を比較して'] };
}

function stockCompare(c: Ctx, refs: Ref[], pickOne: boolean): Out {
  const { g } = c;
  const infos = refs.map((r) => getStockDetails(g, r.id)).filter((x): x is StockInfo => !!x).slice(0, 4);
  if (infos.length < 2) return infos[0] ? stockView(c, refs[0]) : unknownOut(c, '比べる銘柄が分かりませんでした。銘柄の名前を2つ入れてください。');
  const n = c.p.n;
  const crit: [RegExp, string, (i: StockInfo) => number][] = [
    [/(リスク|安全|安定|堅|手堅|低い|危な)/, 'リスクが低い（財務が健全で、投資リスクが小さい）', (i) => -(i.risk ?? 3) * 2 + i.health * 2 - (i.vol ?? 0.3) * 4],
    [/(配当|利回り|インカム)/, '配当利回りが高い', (i) => i.yield],
    [/(割安|安い|per)/, 'PERが低い（割安）', (i) => (i.per === null ? -999 : -i.per)],
    [/(成長|伸び|将来)/, '売上の伸びが大きい', (i) => i.growth],
    [/(利益率|儲|稼)/, '営業利益率が高い', (i) => i.margin],
  ];
  const cr = crit.find((x) => x[0].test(n)) ?? (pickOne ? crit[0] : undefined);
  const best = cr ? [...infos].sort((a, b) => cr[2](b) - cr[2](a))[0] : undefined;
  const bref = best ? refs.find((r) => r.id === best.id) : undefined;
  return { topic: 'compare', list: refs, focus: bref, blocks: [
    best && cr ? tx(`${infos.map((i) => i.name).join('・')}の中で「${cr[1]}」のは ${best.name} です。`, true) : tx(`${infos.map((i) => i.name).join('・')}を比べます。`, true),
    { t: 'cards', h: '企業の比較', cards: infos.map((i) => stockCard(i, best && i.id === best.id ? '該当' : undefined)) },
    { t: 'table', cols: ['指標', ...infos.map((i) => i.name)], rows: [
      { cells: ['PER', ...infos.map((i) => per(i.per))] }, { cells: ['配当利回り', ...infos.map((i) => pc(i.yield))] }, { cells: ['売上成長率', ...infos.map((i) => `年${pc(i.growth, 0)}`)] }, { cells: ['営業利益率', ...infos.map((i) => pc(i.margin, 0))] },
      { cells: ['財務の健全度', ...infos.map((i) => `${i.health}/5`)] }, { cells: ['投資リスク', ...infos.map((i) => (i.risk === null ? '—' : `${i.risk}/5`))] }, { cells: ['1か月の騰落', ...infos.map((i) => (i.chg20d === null ? '—' : spc(i.chg20d)))] },
    ] },
    best ? li('理由', [`${best.name}：財務の健全度 ${best.health}/5・投資リスク ${best.risk ?? '—'}/5・PER ${per(best.per)}・配当利回り ${pc(best.yield)}`]) : null,
    note(`どれが値上がりするかは分かりません。${NO_GUARANTEE}`),
  ], actions: [best ? nav(`${best.ticker}の詳細を確認する`, best.path) : null, best ? ask('投資シミュレーションを実行する', `${best.name}を100万円買ったらどうなる？`) : null], chips: best ? ['100万円買ったらどうなる？', 'これ買ったほうがいい？'] : ['その中でリスクが低いのは？', 'その中で配当が多いのは？'] };
}

function fundView(c: Ctx, r: Ref): Out {
  const d = FUND_MAP[r.id as FundId], g = c.g;
  if (!d) return unknownOut(c);
  const f = g.funds.fund(d.id), nav0 = g.funds.navNow(d.id), r1y = f ? periodReturn(f, 240, nav0) : null, held = g.funds.holdingValue(d.id);
  return { topic: 'fund', focus: r, blocks: [
    tx(`${d.name}は、${d.bench}に連動を目指す${d.kind === 'etf' ? 'ETF' : '投資信託'}です。1本で多くの企業に分散でき、リスクは5段階の${d.risk}です。`, true),
    { t: 'cards', cards: [{ title: d.short || d.name, sub: d.mgr, path: `/fund/${d.id}`, rows: [['基準価額', yen(nav0)], ['信託報酬', `年${d.fee}%`], ['リスク', `${d.risk}/5`], ['1年の騰落', r1y === null ? '—' : spc(r1y)], ...(held > 0 ? [['保有', man(held)] as [string, string]] : [])] }] },
    li('向いている使い方', [d.policy, '毎月同じ額を積み立てると、買う時期を気にせずに続けられます']),
    note(NO_GUARANTEE),
  ], actions: [nav('ファンドの詳細を確認する', `/fund/${d.id}`), nav('積立を設定する', '/funds/plans'), ask('投資シミュレーションを実行する', `${d.short || d.name}を100万円買ったらどうなる？`)], chips: ['インデックス投資とは？', 'ポートフォリオを評価して'] };
}

// ---------------------------------------------------------------- ポートフォリオ・資産
function pfEval(c: Ctx): Out {
  const { g, sn } = c, a = analyzePortfolio(g, sn);
  if (a.invested <= 0) return { topic: 'pf', blocks: [tx('まだ株式・投資信託を持っていないので、評価する材料がありません。', true), tx(`現金は ${man(sn.cash)}${sn.fundMonths !== null ? `（支出の約${months(sn.fundMonths)}分）` : ''}です。最初は、広く分散したファンドの積立から始めるのが無難です。`)], actions: [nav('ファンドを見る', '/funds'), nav('資産状況を確認する', '/portfolio')], chips: ['100万円あったらどう運用する？', '初心者は何から始めればいい？'] };
  const top = [...sn.pos.map((p) => ({ label: p.c.name, value: p.value })), ...sn.funds.map((f) => ({ label: f.name, value: f.value }))].sort((x, y) => y.value - x.value);
  const slices = top.slice(0, 6); const rest = top.slice(6).reduce((s, x) => s + x.value, 0); if (rest > 0) slices.push({ label: 'その他', value: rest });
  const lv = ['', '低い', 'やや低い', '中くらい', 'やや高い', '高い'][a.riskLevel];
  const good = a.issues.length === 0;
  return { topic: 'pf', list: sn.pos.slice(0, 6).map((p) => sref(p.c)), blocks: [
    tx(good ? `大きな偏りはなく、いまの持ち方に目立つ問題はありません。全体のリスクは「${lv}」です。` : `改善したい点が${a.issues.length}つあります。いちばん大きいのは「${a.issues[0].title}」です。全体のリスクは「${lv}」です。`, true),
    tx(`株式 ${man(sn.stock)}（${sn.pos.length}銘柄）・投資信託 ${man(sn.fund)}（${sn.funds.length}本）・評価損益 ${sy(sn.unrealized)}・予想配当 年${man(sn.div.annual)}`),
    { t: 'pie', h: '構成比', slices },
    { t: 'table', h: '銘柄ごとの損益', cols: ['銘柄', '評価額', '評価損益', '構成比', 'リスク'], rows: [...sn.pos.slice(0, 10).map((p) => ({ cells: [p.c.name, man(p.value), `${sy(p.pl)}（${spc(p.plPct)}）`, pc(p.w, 0), `${p.c.risk}/5`], path: `/stock/${p.c.id}`, tone: p.pl >= 0 ? 'pos' as const : 'neg' as const })), ...sn.funds.slice(0, 5).map((f) => ({ cells: [`${f.name}（ファンド）`, man(f.value), sy(f.pl), pc(f.w, 0), '分散'], path: `/fund/${f.id}`, tone: f.pl >= 0 ? 'pos' as const : 'neg' as const }))] },
    { t: 'risk', h: 'リスク評価', level: a.riskLevel, label: lv, items: [
      { name: '銘柄の集中', v: a.concentration, note: a.topHolding ? `最大は${a.topHolding.name}の${pc(a.topHolding.weight, 0)}` : '—' },
      { name: '業種の偏り', v: Math.round((a.topSector?.weight ?? 0) * 100), note: a.topSector ? `${a.topSector.name}が${pc(a.topSector.weight, 0)}` : '—' },
      { name: '値動きの大きさ', v: Math.round(a.weightedRisk / 5 * 100), note: `保有の平均リスク ${a.weightedRisk.toFixed(1)}/5` },
      { name: '現金の薄さ', v: a.cashBufferRisk, note: sn.fundMonths !== null ? `現金は支出の約${months(sn.fundMonths)}分` : '支出の記録がまだありません' },
    ] },
    li('改善案', a.issues.length ? a.issues.slice(0, 4).map((x) => `${x.title} → ${x.fix}`) : ['いまの形を続け、年に1回だけ配分を見直してください']),
    a.stress ? li('下落した場合', [`株式・投資信託が20%下がると ${man(-a.stress.minus20)} の損失（純資産の${pc(-a.stress.minus20 / Math.max(sn.total, 1), 0)}）`, `40%下がると ${man(-a.stress.minus40)} の損失`]) : null,
    note('分散しても、市場全体が下がるときは一緒に下がります。'),
  ], actions: [nav('資産状況を確認する', '/portfolio'), ask('売ったほうがいい株を聞く', '損切りしたほうがいい？'), nav('セクター分析を見る', '/sectors')], chips: ['損切りしたほうがいい？', '1年後の資産を予測して', '景気後退に強い銘柄を教えて'] };
}

function pfAlloc(c: Ctx, amount: number): Out {
  const { g, sn } = c, m = c.P.mix;
  const idx = FUND_DEFS.find((d) => d.cat === 'global') ?? FUND_DEFS[0], dv = FUND_DEFS.find((d) => d.cat === 'dividend');
  const grow = pickStocks({ g, sn, P: PERSONA_MAP.growth }, 1)[0]?.co;
  const parts = [
    { label: '現金（すぐ使える備え）', pctv: m.cash, ex: '手元に残す' }, { label: 'インデックスファンド', pctv: m.index, ex: idx.short || idx.name },
    { label: '高配当', pctv: m.dividend, ex: dv ? dv.short || dv.name : '高配当株式' }, { label: '成長株', pctv: m.growth, ex: grow ? grow.name : '成長している企業' }, { label: '国債', pctv: m.bond, ex: '国債（国債・金の画面）' },
  ].filter((x) => x.pctv > 0);
  const have = amount <= sn.cash, idxAmt = Math.floor(amount * m.index / 100 / 1000) * 1000;
  const acts: (ChatAction | null)[] = [];
  if (have && idxAmt >= 1000 && sn.cash - idxAmt >= (sn.expense.livingRef + sn.expense.loan) * 3) {
    const p = g.advisor.chatPropose({ t: 'fund', cid: idx.id, side: 'buy', qty: idxAmt, reasons: [`${man(amount)}の運用案のうち、インデックスファンドの分（${m.index}%）`, '1本で広く分散できる'], risks: ['市場全体が下がれば基準価額も下がります'] });
    acts.push({ k: 'fund', label: `${idx.short || idx.name}を${man(idxAmt)}購入する`, fid: idx.id, amt: idxAmt, ...(p ? { prop: p.id } : {}) });
  }
  acts.push(nav('積立を設定する', '/funds/plans'), grow ? nav(`${grow.ticker}の詳細を確認する`, `/stock/${grow.id}`) : null, nav('国債・金を見る', '/bonds'));
  return { topic: 'alloc', amount, focus: grow ? sref(grow) : undefined, blocks: [
    tx(`${man(amount)}を運用するなら、1つに集中させず、役割の違う資産に分ける案を勧めます（${c.P.name}・${c.P.title}の目安配分）。`, true),
    { t: 'pie', h: '配分の案', slices: parts.map((x) => ({ label: x.label, value: Math.round(amount * x.pctv / 100) })) },
    { t: 'table', cols: ['資産', '割合', '金額', 'ゲーム内の例'], rows: parts.map((x) => ({ cells: [x.label, `${x.pctv}%`, man(amount * x.pctv / 100), x.ex] })) },
    li('進め方', [have ? null : `いまの現金は ${man(sn.cash)} です。この案は ${man(amount)} あった場合の考え方として見てください`, sn.fundMonths !== null && sn.fundMonths < 3 ? '先に、生活費の3〜6か月分の現金を確保してください' : '生活費の3〜6か月分は、この配分とは別に現金で残します', '一度に全額を入れず、数か月に分けると、買う時期による差が小さくなります', `年${BASE_RET}%で増えた場合、10年後は約${man(amount * Math.pow(1 + BASE_RET / 100, 10))}（年${BASE_RET - PES_SUB}%なら約${man(amount)}、年${BASE_RET + OPT_ADD}%なら約${man(amount * Math.pow(1 + (BASE_RET + OPT_ADD) / 100, 10))}）`]),
    note(`配分は考え方の一例で、担当アドバイザーによって違います。${NO_GUARANTEE}`),
  ], actions: acts, chips: ['インデックス投資とは？', 'おすすめの株は？', '10年後にはいくら貯まる？'] };
}

function pfForecast(c: Ctx, years: number): Out {
  const { sn } = c, inp = defaultInput(sn, Math.max(1, Math.ceil(years))), pts = project(inp), n = Math.min(pts.length - 1, Math.round(years * 12));
  const step = Math.max(1, Math.round(n / 24)), xs = pts.slice(0, n + 1).filter((_, i) => i % step === 0 || i === n);
  const marks = [Math.round(n / 4), Math.round(n / 2), n].filter((v, i, a) => v > 0 && a.indexOf(v) === i);
  const lab = (m: number) => (m % 12 === 0 ? `${m / 12}年後` : `${m}か月後`);
  const e = pts[n];
  return { topic: 'forecast', blocks: [
    tx(`いまの収支が続いた場合、${lab(n)}の純資産は 標準で約${man(e.base)}（悲観 ${man(e.pes)}〜楽観 ${man(e.opt)}）の見込みです。確定した数字ではありません。`, true),
    { t: 'line', h: '資産の見通し', series: [{ name: '楽観', pts: xs.map((x) => x.opt) }, { name: '標準', pts: xs.map((x) => x.base) }, { name: '悲観', pts: xs.map((x) => x.pes) }], x0: 'いま', x1: lab(n), fmt: 'yen' },
    { t: 'forecast', h: '時点ごとの試算', rows: marks.map((m) => ({ label: lab(m), pes: pts[m].pes, base: pts[m].base, opt: pts[m].opt })), note: `前提：投資した資産が年${BASE_RET}%で増える（楽観は年${BASE_RET + OPT_ADD}%、悲観は年${BASE_RET - PES_SUB}%）` },
    li('計算の前提', [`いまの純資産 ${man(sn.total)}（現金 ${man(sn.cash)}）`, `毎月の収入 ${man(sn.income.total)}・支出 ${man(sn.expense.total)}・差し引き ${sy(sn.saving)}`, sn.saving < 0 ? '毎月の収支が赤字のため、資産は減っていく計算です。黒字にすることが先です' : `黒字のうち${pc(inp.investRate, 0)}を投資に回す前提です`]),
    note('この試算は、いまの収支と一定の利回りを前提にした計算です。株価の急落・失業・会社の業績などで結果は大きく変わります。'),
  ], actions: [nav('将来の試算を詳しく見る', '/advisor/plan'), nav('資産状況を確認する', '/portfolio')], chips: ['総資産1億円を目指すには？', '効率的にお金を稼ぐには？', 'ポートフォリオを評価して'] };
}

function pfGoal(c: Ctx, target: number): Out {
  const { sn } = c, inp = defaultInput(sn, 40), mo = monthsTo(inp, target);
  if (sn.total >= target) return { topic: 'goal', blocks: [tx(`純資産は ${man(sn.total)} で、すでに ${man(target)} に届いています。`, true)], actions: [nav('目標を設定する', '/advisor/goals')], chips: ['1年後の資産を予測して'] };
  const rows = [5, 10, 20, 30].map((y) => ({ y, need: needMonthly(Math.max(0, sn.total), target, y) }));
  const raise = sn.ready[0] ? sn.ready[0].pay - (sn.job?.pay ?? 0) : 0;
  return { topic: 'goal', amount: target, blocks: [
    tx(mo !== null ? `いまの収支（毎月 ${sy(sn.saving)}）を続けると、${man(target)}に届くのは標準の試算で約${months(mo)}後です。` : sn.saving <= 0 ? `いまは毎月の収支が ${sy(sn.saving)} のため、このままでは ${man(target)} に届きません。まず黒字にすることが出発点です。` : `いまの収支（毎月 ${sy(sn.saving)}）では、50年以内に ${man(target)} に届かない計算です。毎月の黒字を増やす必要があります。`, true),
    { t: 'table', h: `${man(target)}に届くために必要な、毎月の積み増し`, cols: ['期間', '毎月の積み増し', 'いまの黒字との差'], rows: rows.map((r) => ({ cells: [`${r.y}年`, man(r.need), r.need <= Math.max(0, sn.saving) ? '足りています' : `あと月${man(r.need - Math.max(0, sn.saving))}`], tone: r.need <= Math.max(0, sn.saving) ? 'pos' as const : 'neu' as const })) },
    li('近づくための手段（効果の大きい順の目安）', [
      sn.saving <= 0 ? '支出を見直して毎月の収支を黒字にする' : null,
      raise > 0 ? `応募できる求人に移る：月 ${man(raise)} の増収（年 ${man(raise * 12)}）` : sn.total < 5_000_000 ? 'スキルを伸ばして給与の高い職に移る（資産が小さいうちは、利回りより収入の増加が効きます）' : null,
      '黒字を毎月自動で積み立てる（積立投資）', sn.firms.length ? '自分の会社の利益を伸ばし、配当・役員報酬・株式の価値を増やす' : '会社を作って事業の利益を得る（赤字と倒産のリスクがあります）',
      '娯楽（カジノ・宝くじ・競馬）は資産を増やす手段にはなりません',
    ]),
    note(`投資した資産が年${BASE_RET}%で増える前提の計算です。実際の利回りは上下し、結果は保証されません。`),
  ], actions: [nav('目標を設定する', '/advisor/goals'), nav('積立を設定する', '/funds/plans'), nav('求人を見る', '/career/jobs')], chips: ['効率的にお金を稼ぐには？', '1年後の資産を予測して', '今一番優先すべきことは？'] };
}

// ---------------------------------------------------------------- 会社経営
function noFirm(c: Ctx, what: string): Out {
  const kb = /上場/.test(what) ? kbById('ipo') : /赤字/.test(what) ? kbById('firmLoss') : /倒産/.test(what) ? kbById('firmDie') : kbById('firm');
  return { topic: 'firm', blocks: [tx('いま経営している会社はありません。一般的な説明をします。', true), kb ? tx(kb.a) : null], actions: [nav('事業を立ち上げる', '/firm/new'), nav('企業一覧を見る', '/firm')], chips: ['起業するにはどうすればいい？', '上場するメリットとデメリットは？'] };
}
function whichFirm(c: Ctx): Out {
  const fs = playerFirms(c.g);
  return { topic: 'firm', pending: { q: c.p.raw }, list: fs.map((f) => ({ k: 'firm' as const, id: f.id, name: f.name })), blocks: [tx('どの会社についてですか？', true), li(undefined, fs.map((f) => f.name))], chips: fs.slice(0, 4).map((f) => f.name) };
}
type FirmMode = 'next' | 'loss' | 'hire' | 'newbiz' | 'ipo' | 'ipoPros' | 'survive' | 'grow';
/** 会社をたたむ（清算・解散）：見積もりを見せ、清算の画面へ案内する（チャットからは清算しない） */
function firmClose(c: Ctx): Out {
  const { g } = c, { firm: f, all } = pickFirm(g, c.p, c.mem);
  if (!all.length) return noFirm(c, c.p.raw);
  if (!f) return whichFirm(c);
  const q = getLiquidationEstimate(g, f.id)!, ref: Ref = { k: 'firm', id: f.id, name: f.name };
  const chips = ['なぜ会社が赤字なの？', '倒産を回避するには？', '次に何をすればいい？'];
  if (q.blocked) return { topic: 'firm', focus: ref, blocks: [tx(`${f.name}はいまは清算できません。${q.blocked}。`, true), tx('会社をたたむ方法は、清算（解散）のほかに、買収の提案に応じて会社ごと売る方法があります。')], actions: [nav('会社の画面へ移動する', `/firm/${f.id}`)], chips };
  const big = q.valueNow > Math.max(0, q.playerNet) * 1.2;
  return { topic: 'firm', focus: ref, blocks: [
    tx(`${f.name}をいま清算すると、あなたの手取りは約${sy(q.playerNet)}の見込みです。`, true),
    tx('清算では、会社の資産を売却し、取引先への未払金と借入を返して、残りを株主に持株数に応じて分配します。売掛金・在庫・設備は帳簿の額では売れないため、回収額は帳簿より少なくなります。'),
    { t: 'table', h: '清算の見積もり', cols: ['項目', '金額'], rows: [
      { cells: ['資産の回収額', man(q.recovery)] },
      { cells: ['未払金の支払い', `−${man(q.payables)}`] },
      { cells: ['借入の返済', `−${man(q.debtRepaid)}`] },
      { cells: ['株主に分配する額', man(q.residual)] },
      { cells: [`あなたの受け取り（持株 ${pc(q.playerPct, 1)}）`, man(q.playerReceives)], tone: 'pos' },
      ...(q.personalGuarantee > 0 ? [{ cells: ['個人保証の支払い', `−${man(q.personalGuarantee)}`], tone: 'neg' as const }] : []),
      { cells: ['いまの企業価値（あなたの持分）', man(q.valueNow)] },
    ] },
    li('清算すると', q.effects),
    li('ほかの方法', [big && '清算は企業価値より受け取りが少なくなります。買収の提案が届いたら、会社ごと売るほうが多く受け取れることがあります', '赤字の事業だけをやめたいなら、事業の売却・撤退（事業・投資の画面）でも小さくできます', '経営の手間を減らしたいなら、日常の経営を幹部に任せる方法もあります（経営方針の画面）']),
    tx(q.vote),
    note('清算は元に戻せません。チャットからは清算しません。会社の画面の「会社を清算する」で、見積もりを確かめてから決めてください。'),
  ], actions: [nav('清算の見積もりを開く（会社の資金調達の画面へ）', q.path), nav('事業の売却・撤退を見る', `/firm/${f.id}/biz`)], chips };
}

function firmTalk(c: Ctx, mode: FirmMode): Out {
  const { g } = c, { firm: f, all } = pickFirm(g, c.p, c.mem);
  if (!all.length) return mode === 'ipoPros' ? { topic: 'firm', blocks: [tx('上場には良い面と悪い面の両方があります。', true), prosConsIpo(), tx('いま経営している会社はありません。')], actions: [nav('事業を立ち上げる', '/firm/new')], chips: ['上場するにはどうすればいい？'] } : noFirm(c, c.p.raw);
  if (!f) return whichFirm(c);
  const an = analyzeBusiness(g, f.id)!, fi = an.firm, ref: Ref = { k: 'firm', id: f.id, name: f.name }, path = `/firm/${f.id}`;
  const lm = fi.lastMonth, need = fi.staffNeeded;
  const head = `${f.name}（${fi.industry}・${an.life}）`;
  const base: ChatBlock = tx(`売上 年${man(fi.revenue)}・営業利益 年${sy(fi.operatingProfit)}（利益率 ${pc(fi.operatingMargin, 0)}）・現金 ${man(fi.cash)}・借入 ${man(fi.debt)}・従業員 ${fi.employees}人${fi.runwayMonths !== null ? `・いまの赤字が続くと資金は約${months(fi.runwayMonths)}分` : ''}`);
  const acts = (xs: typeof an.actions) => xs.slice(0, 3).map((a) => nav(`${a.title}（会社の画面へ）`, a.path));
  const chips = ['なぜ会社が赤字なの？', '従業員を増やしたほうがいい？', '上場するにはどうすればいい？', '売上や利益を増やす方法は？'];
  if (mode === 'loss') {
    if (!lm) return { topic: 'firm', focus: ref, blocks: [tx(`${head}：まだ1か月分の決算がないため、赤字の内訳を出せません。`, true), base], actions: [nav('会社経営画面へ移動する', path)], chips };
    const r = Math.max(1, lm.revenue), costs = [['売上原価', lm.cogs], ['人件費', lm.labor], ['固定費（賃料など）', lm.fixed], ['広告宣伝', lm.ads], ['研究開発', lm.rd], ['減価償却', lm.dep], ['その他', lm.other], ['支払利息', lm.interest]] as [string, number][];
    const why: string[] = [];
    if (fi.foundedYearsAgo < 1) why.push(`設立から${(fi.foundedYearsAgo * 12).toFixed(0)}か月で、拠点の売上がまだ満額に達していない時期です`);
    if (fi.employees > need * 1.15 && need > 0) why.push(`従業員 ${fi.employees}人は、拠点を動かすのに必要な約${need}人より多く、人件費が余分にかかっています`);
    if (fi.employees < need * 0.85) why.push(`従業員 ${fi.employees}人は必要な約${need}人に足りず、売上が満額に届いていません`);
    if (lm.labor / r > 0.35) why.push(`人件費が売上の${pc(lm.labor / r, 0)}を占めています（役員報酬・幹部の年俸を含む）`);
    if (lm.fixed / r > 0.25) why.push(`固定費が売上の${pc(lm.fixed / r, 0)}で、売上が固定費を賄える規模に届いていません`);
    if ((lm.ads + lm.rd) / r > 0.2) why.push(`広告・研究開発の予算が売上の${pc((lm.ads + lm.rd) / r, 0)}と大きめです`);
    if (lm.interest / r > 0.05) why.push(`借入の利息が売上の${pc(lm.interest / r, 0)}です`);
    if ((lm.revenue - lm.cogs) / r < 0.25) why.push(`売上総利益率が${pc((lm.revenue - lm.cogs) / r, 0)}と低く、売っても手元に残りにくい状態です`);
    const loss = lm.operatingProfit < 0;
    return { topic: 'firm', focus: ref, blocks: [
      tx(loss ? `${head}：直近の月は ${man(-lm.operatingProfit)} の営業赤字です。${why.length ? `主な原因は${why.length}つあります。` : ''}` : `${head}：直近の月は ${man(lm.operatingProfit)} の営業黒字です。${fi.operatingProfit < 0 ? '年間ではまだ赤字ですが、足元は改善しています。' : '赤字ではありません。'}`, true),
      { t: 'table', h: '直近の月の損益', cols: ['項目', '金額', '売上に対する割合'], rows: [{ cells: ['売上', man(lm.revenue), '100%'] }, ...costs.filter((x) => x[1] > 0).map(([k, v]) => ({ cells: [k, `−${man(v)}`, pc(v / r, 0)], tone: v / r > 0.3 ? 'neg' as const : 'neu' as const })), { cells: ['営業利益', sy(lm.operatingProfit), pc(lm.operatingProfit / r, 0)], tone: loss ? 'neg' as const : 'pos' as const }] },
      { t: 'pie', h: '費用の内訳', slices: costs.filter((x) => x[1] > 0).map(([label, value]) => ({ label, value })) },
      li(loss ? '赤字の原因' : '気をつけたい点', why.length ? why : [loss ? '費用の割合に極端な偏りはありません。売上そのものを伸ばす（拠点・広告・品質）ことが必要です' : '大きな問題は見当たりません']),
      li('直し方', an.diagnosis.filter((d) => d.score < 60).slice(0, 3).map((d) => `${d.name}：${d.fix}`)),
    ], actions: [nav('財務を確認する（会社の画面へ）', `${path}/fin`), ...acts(an.actions.filter((a) => a.dir !== 'expand'))], chips: ['倒産を回避するには？', '売上や利益を増やす方法は？', '次に何をすればいい？'] };
  }
  if (mode === 'hire') {
    const short = fi.employees < need * 0.95, over = fi.employees > need * 1.1;
    const cashOk = fi.runwayMonths === null || fi.runwayMonths > 6;
    return { topic: 'firm', focus: ref, blocks: [
      tx(`${head}：${short ? (cashOk ? `増やすことを勧めます。必要な人数に約${Math.max(1, Math.round(need - fi.employees))}人足りません。` : `人数は足りていませんが、資金に余裕がありません。先に資金を確保してから採用してください。`) : over ? `いまは増やさないほうがよいです。すでに必要な人数より約${Math.round(fi.employees - need)}人多い状態です。` : 'いまの人数でちょうど足りています。拠点を増やすときに合わせて採用してください。'}`, true),
      { t: 'table', cols: ['項目', '現在'], rows: [{ cells: ['従業員', `${fi.employees}人`] }, { cells: ['拠点を動かすのに必要な人数', `約${need}人`] }, { cells: ['人件費（年）', man(fi.laborCost)] }, { cells: ['売上に対する人件費', fi.revenue > 0 ? pc(fi.laborCost / fi.revenue, 0) : '—'] }, { cells: ['社員の士気', `${fi.morale}/100`] }] },
      { t: 'proscons', proLabel: '増やすと', conLabel: '注意点', pros: [short ? '人手不足が解消し、拠点の売上が満額に近づく' : '次の拠点を早く立ち上げられる'], cons: ['人件費は売上に関係なく毎月かかる', over ? 'いまは人が余っており、利益を押し下げている' : '採用してから戦力になるまで時間がかかる'] },
    ], actions: [nav('人事を確認する（会社の画面へ）', `${path}/hr`), nav('会社経営画面へ移動する', path)], chips };
  }
  if (mode === 'ipo' || mode === 'ipoPros') {
    const ip = an.ipo, listed = fi.listing === 'listed';
    const blocks: (ChatBlock | null)[] = [];
    if (mode === 'ipoPros') blocks.push(tx(`${head}：上場には良い面と悪い面の両方があります。`, true), prosConsIpo(), tx(`いまのあなたの持株は${pc(fi.playerSharePct, 0)}（議決権 ${pc(fi.votePct, 0)}）です。公募で株を増やすとこの割合が下がります。`));
    else blocks.push(tx(listed ? `${head}はすでに上場しています。` : ip ? (ip.pass ? `${head}：グロース市場の上場条件をすべて満たしています。準備を始められます。` : `${head}：グロース市場の上場条件のうち、${ip.items.filter((x) => !x.ok).length}項目がまだ足りません。`) : `${head}：上場の準備はまだ始められません。`, true));
    if (ip && !listed) blocks.push({ t: 'table', h: '上場条件の達成状況（グロース市場）', cols: ['条件', 'いま', '必要', '判定'], rows: ip.items.map((x) => ({ cells: [x.label, x.value, x.need, x.ok ? '達成' : '未達'], tone: x.ok ? 'pos' as const : 'neg' as const })) });
    if (mode === 'ipo' && !listed) blocks.push(li('上場までの手順', ['準備開始 → 証券会社の選定（20日）→ 財務監査（120日）→ 内部管理体制の整備（120日）', '上場申請 → 上場審査（60日）→ 企業価値の算定 → 公募価格の決定 → 株式の販売 → 上場', '準備費用は合計およそ7,500万円から（会社が大きいほど増えます）。途中で条件を割ると先に進めません']));
    blocks.push(note('上場後の株価は業績と市場で決まり、公募価格を下回ることもあります。'));
    return { topic: 'firm', focus: ref, blocks, actions: [nav('上場の準備を確認する（会社の画面へ）', `${path}/ipo`), nav('株主構成を確認する', `${path}/holders`)], chips: [mode === 'ipo' ? '上場するメリットとデメリットは？' : '上場するにはどうすればいい？', '次に何をすればいい？'] };
  }
  if (mode === 'survive') {
    const danger = fi.unpaid > 0 || (fi.runwayMonths !== null && fi.runwayMonths < 6);
    const loan = fi.loans.slice().sort((a, b) => b.rate - a.rate)[0];
    return { topic: 'firm', focus: ref, blocks: [
      tx(`${head}：${fi.unpaid > 0 ? `支払いの延滞が ${man(fi.unpaid)} あり、このままでは倒産します。すぐに現金を入れる必要があります。` : fi.runwayMonths !== null && fi.runwayMonths < 6 ? `いまの赤字が続くと、資金は約${months(fi.runwayMonths)}で尽きます。早めの対応が必要です。` : 'いますぐ倒産するおそれは低い状態です。'}`, true), base,
      li('倒産を避ける手順（上から順に）', [
        fi.unpaid > 0 || danger ? '1. 現金を入れる：増資（返済不要・持株比率は下がる）か借入（利息と返済がある）' : '1. 資金に余裕があるうちに、借入の枠や増資の相手を確かめておく',
        `2. 毎月の現金の減りを止める：赤字の拠点を閉じる・目標人員を必要数（約${need}人）に合わせる・広告と研究開発の予算を下げる`,
        fi.playerCeo ? '3. 役員報酬を下げる（固定費の中で、すぐに変えられる項目です）' : null,
        fi.debt > 0 ? '4. 借入が重いときは、返済条件の見直し（リスケ）や支援先を探す' : null,
        fi.loans.some((l) => l.guarantee) ? '個人で保証している借入があります。倒産すると個人に請求されます' : null,
      ]),
      li('経営アシストの診断', an.actions.filter((a) => a.priority === '最優先' || a.priority === '注意').slice(0, 3).map((a) => `${a.title}：${a.why}`)),
    ], actions: [nav('資金調達を確認する（会社の画面へ）', `${path}/fund`), loan && fi.cash > loan.balance * 2 && !danger ? { k: 'firmRepay', label: `借入を${man(Math.min(loan.balance, Math.floor(fi.cash * 0.3)))}返済する（年${loan.rate}%）`, firm: f.id, loan: loan.id, amt: Math.min(loan.balance, Math.floor(fi.cash * 0.3)) } : null, nav('会社経営画面へ移動する', path)], chips: ['なぜ会社が赤字なの？', '次に何をすればいい？'] };
  }
  if (mode === 'newbiz') {
    const stable = fi.operatingProfit > 0 && (fi.runwayMonths === null || fi.runwayMonths > 12), unlocked = fi.stage >= 3;
    return { topic: 'firm', focus: ref, blocks: [
      tx(`${head}：${!unlocked ? '新規事業への参入は、会社が「中小企業」の段階になると使えます。いまは本業を伸ばす時期です。' : stable ? '本業が黒字で資金にも余裕があるので、新しい事業を検討できる状態です。' : '本業がまだ安定していないため、いまは新しい事業より本業の立て直しを勧めます。'}`, true), base,
      { t: 'proscons', proLabel: '始めると', conLabel: '注意点', pros: ['収益の柱が増え、1つの事業の不振に強くなる', '成長の余地が広がり、企業価値が上がりやすい'], cons: ['立ち上げの費用がかかり、売上が満額になるまで赤字が続く', '人員と資金が分散し、本業が手薄になる', '慣れない業種は利益率が読みにくい'] },
      li('始める目安', ['本業の営業利益が黒字で安定している', '新しい拠点の立ち上げ費用と、立ち上がるまでの赤字を賄える現金がある（目安は1年分）']),
    ], actions: [nav('事業を確認する（会社の画面へ）', `${path}/biz`), nav('会社経営画面へ移動する', path)], chips };
  }
  if (mode === 'grow') {
    const grow = an.actions.filter((a) => a.dir === 'expand' || a.priority === '成長機会' || a.priority === 'おすすめ').slice(0, 4);
    return { topic: 'firm', focus: ref, blocks: [
      tx(`${head}：売上は「拠点の数×拠点あたりの売上」、利益は「売上−費用」です。いまの会社で効きそうな手を挙げます。`, true), base,
      li('経営アシストの提案', grow.length ? grow.map((a) => `${a.title}：${a.why}（期待：${a.effect}／リスク：${a.risk}）`) : ['いまは拡大より、費用の見直しが先です']),
      li('一般的な方法', ['利益の出ている拠点を増やす（完成から満額までの期間は赤字）', `必要な人数（約${need}人）をそろえる。いまは${fi.employees}人`, `広告で知名度（いま${fi.brand}/100）を、研究開発で品質（いま${fi.quality}/100）を上げる`, '売上に対する割合の大きい費用を抑える']),
    ], actions: [...acts(grow), nav('会社経営画面へ移動する', path)], chips };
  }
  const top = an.actions.slice(0, c.req.detail === 'short' ? 2 : 4);
  return { topic: 'firm', focus: ref, blocks: [
    tx(`${head}：総合評価は「${an.overall}」（${an.score}点）。${top[0] ? `いちばん先にやることは「${top[0].title}」です。` : 'いま急いで対応することはありません。'}`, true), base,
    li('次の一手', top.map((a, i) => `${i + 1}. 【${a.priority}】${a.title}：${a.why}（期待：${a.effect}／リスク：${a.risk}）`)),
    { t: 'table', h: '経営の診断', cols: ['項目', '点数', '理由'], rows: an.diagnosis.slice(0, 7).map((d) => ({ cells: [d.name, `${d.score}`, d.reason], tone: d.score >= 70 ? 'pos' as const : d.score < 45 ? 'neg' as const : 'neu' as const })) },
    fi.pending > 0 ? tx(`承認・判断を待っている案件が${fi.pending}件あります。`) : null,
    note('提案は公開されている会社の数字からの見立てです。効果は保証されません。'),
  ], actions: [...acts(top), nav('会社経営画面へ移動する', path)], chips };
}
function prosConsIpo(): ChatBlock {
  return { t: 'proscons', proLabel: 'メリット', conLabel: 'デメリット', pros: ['公募で大きな資金を集められる', '自分の持株を市場で売れるようになる', '知名度と信用が上がり、採用や借入の条件が良くなる'], cons: ['準備に1年以上と数千万円以上の費用がかかる', '株主から配当と成長を求められる', '持株比率が下がり、買収や社長の解任のおそれが出る', '業績が悪いと株価が下がり、基準を割ると上場廃止になる'] };
}

// ---------------------------------------------------------------- 世界経済
function worldOverview(c: Ctx): Out {
  const { g, sn } = c, w = getWorldEconomy(g, 4);
  const neg = (w.phases['景気後退'] ?? 0) + (w.phases['危機'] ?? 0) + (w.phases['不況'] ?? 0);
  return { topic: 'world', list: w.fastest.map((v) => ({ k: 'country' as const, id: v.iso, name: v.name })), blocks: [
    tx(`世界全体の成長率は年${w.worldGrowth.toFixed(1)}%です（${w.countries}の国・地域の加重平均）。${neg > w.countries * 0.3 ? '景気の悪い国が多く、世界的に弱い局面です。' : neg > w.countries * 0.12 ? '国によって明暗が分かれています。' : '多くの国が拡大の局面にあります。'}国内は「${sn.cycle.name}」、政策金利は${sn.rate.toFixed(2)}%です。`, true),
    { t: 'table', h: '成長の速い国（GDPが大きい国の中で）', cols: ['国', '成長率', '物価', '政策金利', '景気'], rows: w.fastest.map((v) => ({ cells: [v.name, `${v.growth}%`, `${v.inflation}%`, `${v.policyRate}%`, v.phase], path: v.path, tone: 'pos' as const })) },
    { t: 'table', h: '成長の遅い国', cols: ['国', '成長率', '物価', '政策金利', '景気'], rows: w.slowest.map((v) => ({ cells: [v.name, `${v.growth}%`, `${v.inflation}%`, `${v.policyRate}%`, v.phase], path: v.path, tone: v.growth < 0 ? 'neg' as const : 'neu' as const })) },
    li('景気の局面ごとの国の数', Object.entries(w.phases).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}：${v}`)),
    w.events.length ? li('進行中の出来事', w.events.map((e) => `${e.name}（${e.effect}・${e.ago}から）`)) : null,
    li('あなたへの影響', [sn.stock + sn.fund > 0 ? `株式・投資信託 ${man(sn.stock + sn.fund)}（うち海外 ${pc(sn.foreignW, 0)}）が世界の景気に連動します` : '株式を持っていないため、直接の影響は小さいです', sn.debt > 0 ? `負債 ${man(sn.debt)}：金利が1ポイント上がると利息が年およそ ${man(sn.debt * 0.01)} 増えます` : null]),
    note('数字は公表された過去の値です。出来事はすべてゲーム内の架空のもので、現実の経済とは関係ありません。'),
  ], actions: [nav('世界経済を見る', '/world'), nav('経済ニュースを確認する', '/news')], chips: ['どの国が成長している？', '今後景気後退が起きる可能性は？', '金利が上がるとどうなる？'] };
}
function worldGrow(c: Ctx): Out {
  const w = getWorldEconomy(c.g, 7);
  return { topic: 'world', list: w.fastest.map((v) => ({ k: 'country' as const, id: v.iso, name: v.name })), focus: w.fastest[0] ? { k: 'country', id: w.fastest[0].iso, name: w.fastest[0].name } : undefined, blocks: [
    tx(w.fastest[0] ? `いま成長率がいちばん高いのは${w.fastest[0].name}（年${w.fastest[0].growth}%）です。GDPが大きい国の上位を並べます。` : '成長率のデータがありません。', true),
    { t: 'table', cols: ['国', '成長率', '物価', '失業率', '株価（年初来）', '景気'], rows: w.fastest.map((v) => ({ cells: [v.name, `${v.growth}%`, `${v.inflation}%`, `${v.unemployment}%`, v.stockYtdPct === null ? '—' : `${v.stockYtdPct > 0 ? '+' : ''}${v.stockYtdPct}%`, v.phase], path: v.path, tone: 'pos' as const })) },
    li('見るときの注意', ['成長率が高くても、物価の上昇が大きい国は金利が上がりやすく、株価の重しになります', '成長している国の株がすでに高く買われていることもあります', '海外の資産は為替でも評価額が動きます']),
    note('数字は公表値です。成長がこの先も続くとは限りません。'),
  ], actions: [nav('世界経済ランキングを見る', '/world/rank'), nav('国・業種別ETFを見る', '/etf')], chips: [w.fastest[0] ? `${w.fastest[0].name}の経済を教えて` : '今の世界経済はどんな状況？', '今後景気後退が起きる可能性は？'] };
}
function countryTalk(c: Ctx, r: Ref): Out {
  const { g } = c, v = getCountryEconomy(g, r.id);
  if (!v) return unknownOut(c, `「${r.name}」の経済データが見つかりませんでした。`);
  const bad = /(悪|弱|不況|低迷|後退|落ち込)/.test(c.p.n), why: string[] = [];
  const real = v.policyRate - v.inflation;
  if (v.growth < 0) why.push(`実質成長率が年${v.growth}%とマイナスで、経済が縮んでいます`); else if (v.growth < 1) why.push(`実質成長率が年${v.growth}%と低く、伸びが止まっています`); else if (v.growth >= 3) why.push(`実質成長率が年${v.growth}%と高く、経済が拡大しています`);
  if (v.inflation >= 5) why.push(`物価の上昇が年${v.inflation}%と高く、家計の買う力を削り、中央銀行に金利の引き上げを迫っています`); else if (v.inflation < 0.5) why.push(`物価の上昇が年${v.inflation}%と低く、需要の弱さを示しています`);
  if (real >= 2) why.push(`政策金利（${v.policyRate}%）が物価の上昇を大きく上回り、借入と投資を抑えています（引き締め）`); else if (real <= -2) why.push(`政策金利（${v.policyRate}%）が物価の上昇より低く、金融は緩和的です`);
  if (v.unemployment >= 7) why.push(`失業率が${v.unemployment}%と高く、消費が伸びにくい状態です`);
  if (v.govDebtPctGdp >= 120) why.push(`政府債務がGDPの${v.govDebtPctGdp}%と大きく、財政で景気を支える余地が小さくなっています`);
  for (const e of v.events) why.push(`進行中の出来事「${e.name}」（${e.effect}）`);
  const hist = v.history;
  return { topic: 'world', focus: r, blocks: [
    tx(`${v.name}の景気は「${v.phase}」です。成長率 年${v.growth}%・物価 年${v.inflation}%・失業率 ${v.unemployment}%・政策金利 ${v.policyRate}%。${bad && v.growth >= 2 ? 'ただし、公表されている数字では景気は悪くありません。' : ''}`, true),
    { t: 'cards', cards: [{ title: v.name, sub: `首都 ${v.capital}・通貨 ${v.currency}${v.estimated ? '・一部は推定値' : ''}`, path: v.path, rows: [['GDP', `${v.gdpBnUsd.toLocaleString('ja-JP')}（十億米ドル）`], ['1人あたりGDP', `${v.gdpPerCapitaUsd.toLocaleString('ja-JP')}米ドル`], ['人口', `${v.populationM}百万人`], ['政府債務', `GDPの${v.govDebtPctGdp}%`], ...(v.iso !== 'JP' ? [['為替', `1${v.currency}＝${v.yenPerUnit}円`] as [string, string]] : []), ...(v.stockYtdPct !== null ? [['株価指数（年初来）', `${v.stockYtdPct > 0 ? '+' : ''}${v.stockYtdPct}%`] as [string, string]] : [])] }] },
    hist.length >= 3 ? { t: 'line', h: '成長率と物価の推移（%）', series: [{ name: '成長率', pts: hist.map((h) => h.growth) }, { name: '物価', pts: hist.map((h) => h.inflation) }], x0: '過去', x1: '直近', fmt: 'pct' } : null,
    li(bad ? '景気が弱い理由（推定）' : 'いまの状況の背景（推定）', why.length ? why : ['公表されている指標に、目立つ偏りはありません']),
    v.news.length ? { t: 'news', h: '関連するニュース', items: v.news.map((n) => ({ title: n.title, ago: n.ago, tone: n.tone, path: '/news' })) } : null,
    note(`${GUESS}数字はゲーム内の公表値で、現実の${v.name}の経済とは別のものです。`),
  ], actions: [nav(`${v.name}の詳細を見る`, v.path), nav('経済ニュースを確認する', '/news')], chips: ['どの国が成長している？', '為替が変動した理由は？', '今の世界経済はどんな状況？'] };
}
function worldRecession(c: Ctx): Out {
  const { g, sn } = c, w = getWorldEconomy(g, 3), sig: string[] = [], calm: string[] = [];
  let sc = 0;
  const y10 = g.bondYield(10), y2 = g.bondYield(2);
  if (sn.cycle.tone === 'neg') { sc += 2; sig.push(`国内の景気はすでに「${sn.cycle.name}」の局面です`); } else if (sn.cycle.id === 'slowdown' || sn.cycle.id === 'bubble') { sc += 1; sig.push(`国内の景気は「${sn.cycle.name}」で、次の局面で後退に入ることがあります`); } else calm.push(`国内の景気は「${sn.cycle.name}」です`);
  if (y10 < y2 - 0.05) { sc += 2; sig.push(`国債の利回りが逆転しています（10年 ${y10.toFixed(2)}%＜2年 ${y2.toFixed(2)}%）。先々の景気悪化が見込まれているしるしです`); } else calm.push(`国債の利回りは長期のほうが高く（10年 ${y10.toFixed(2)}%・2年 ${y2.toFixed(2)}%）、逆転していません`);
  if (sn.idx.d20 !== null && sn.idx.d20 < -0.08) { sc += 1; sig.push(`株式市場がこの1か月で ${spc(sn.idx.d20)} と大きく下げています`); }
  if (sn.gdp !== null && sn.gdp < 0.5) { sc += 1; sig.push(`国内の実質成長率が年${sn.gdp.toFixed(1)}%と低い水準です`); } else if (sn.gdp !== null) calm.push(`国内の実質成長率は年${sn.gdp.toFixed(1)}%です`);
  if (w.worldGrowth < 1.5) { sc += 1; sig.push(`世界全体の成長率が年${w.worldGrowth.toFixed(1)}%と低くなっています`); }
  const bad = w.events.filter((e) => e.effect === '逆風' && e.importance >= 3);
  if (bad.length) { sc += 1; sig.push(`重大な逆風の出来事が進行中です：${bad.map((e) => e.name).join('・')}`); }
  const lv = sc >= 4 ? '高い' : sc >= 2 ? 'やや高い' : '低い';
  return { topic: 'world', blocks: [
    tx(`公表されている指標からみると、近いうちに景気後退に入る（または続く）可能性は「${lv}」とみています。これは見立てで、時期を当てることはできません。`, true),
    { t: 'risk', h: '景気後退の兆し', level: (Math.max(1, Math.min(5, sc + 1))) as 1 | 2 | 3 | 4 | 5, label: lv, items: [{ name: '悪化を示す指標', v: Math.min(100, sig.length * 25), note: `${sig.length}件` }, { name: '落ち着いている指標', v: Math.min(100, calm.length * 25), note: `${calm.length}件` }] },
    li('悪化を示す材料', sig.length ? sig : ['目立つ悪化の兆しは見当たりません']), li('落ち着いている材料', calm),
    li('備え', [sn.fundMonths !== null && sn.fundMonths < 6 ? `現金を増やす（いまは支出の約${months(sn.fundMonths)}分。目安は6か月分）` : '現金は十分にあります。あわてて売る必要はありません', sn.topW > 0.3 ? '1銘柄への集中を減らす' : null, sn.debt > 0 ? '金利の高い借入を減らす' : null, '積立は止めずに続ける（下がった時期に多く買えます）']),
    note('景気の転換点は事前には分かりません。指標は過去の数字で、後から改定されることもあります。'),
  ], actions: [nav('世界経済を見る', '/world'), ask('備えになる銘柄を聞く', '景気後退に強い銘柄を教えて')], chips: ['景気後退に強い銘柄を教えて', 'ポートフォリオを評価して', '金利が上がるとどうなる？'] };
}
function worldFx(c: Ctx, r?: Ref): Out {
  const { g } = c, home = getCountryEconomy(g, 'JP'), v = getCountryEconomy(g, r && r.id !== 'JP' ? r.id : 'US');
  if (!home || !v) return kbOut(c, kbById('fx')!);
  const dr = v.policyRate - home.policyRate, di = v.inflation - home.inflation, why: string[] = [];
  if (Math.abs(dr) >= 0.75) why.push(`金利の差：${v.name} ${v.policyRate}%・日本 ${home.policyRate}%。金利の高い${dr > 0 ? v.currency : '円'}が買われやすい状態です`);
  if (Math.abs(di) >= 1.5) why.push(`物価の差：${v.name} ${v.inflation}%・日本 ${home.inflation}%。物価が大きく上がる${di > 0 ? v.currency : '円'}は、長い目では価値が下がりやすくなります`);
  if (Math.abs(v.tradeBalanceBnUsd) >= 20) why.push(`${v.name}の貿易収支は${v.tradeBalanceBnUsd > 0 ? '黒字' : '赤字'}（${Math.abs(v.tradeBalanceBnUsd)}十億米ドル）で、${v.currency}の${v.tradeBalanceBnUsd > 0 ? '買い' : '売り'}要因です`);
  for (const e of v.events) why.push(`進行中の出来事「${e.name}」（${e.effect}）`);
  return { topic: 'world', focus: { k: 'country', id: v.iso, name: v.name }, blocks: [
    tx(`いまの為替は 1${v.currency}＝${v.yenPerUnit}円 です。為替は主に、金利の差・物価の差・貿易収支・危機のときの資金の逃避で動きます。`, true),
    li(`${v.currency}と円のあいだで働いている力（推定）`, why.length ? why : ['金利・物価・貿易に、大きな差は見当たりません。日々の売り買いによる値動きの範囲とみられます']),
    li('あなたへの影響', [c.sn.foreignW > 0 ? `保有している海外株（株式・投資信託の${pc(c.sn.foreignW, 0)}）は、円安になると円での評価額が増え、円高になると減ります` : '海外の資産を持っていないため、為替の直接の影響はありません']),
    note(`${GUESS}為替の先行きは予測できません。`),
  ], actions: [nav('為替を見る', '/world/fx'), nav(`${v.name}の詳細を見る`, v.path)], chips: ['金利が上がるとどうなる？', '今の世界経済はどんな状況？'] };
}
function newsTalk(c: Ctx): Out {
  const { g, sn } = c, list = getRecentNews(g, { days: 10, limit: 5, minImportance: 2 });
  if (!list.length) return { topic: 'news', blocks: [tx('この10日間に、重要なニュースは出ていません。', true)], actions: [nav('経済ニュースを確認する', '/news')], chips: ['今の世界経済はどんな状況？'] };
  const mine = list.filter((n) => n.mine);
  return { topic: 'news', blocks: [
    tx(mine.length ? `直近の重要なニュース${list.length}件のうち、${mine.length}件があなたの保有銘柄に関係します。` : `直近の重要なニュースは${list.length}件です。保有銘柄に直接関係するものはありません。`, true),
    { t: 'news', h: '重要なニュースと株価への影響の見込み', items: list.map((n) => ({ title: `${n.mine ? '【保有銘柄】' : ''}${n.title}`, ago: n.ago, tone: n.tone, impact: n.impact ?? undefined, path: '/news' })) },
    li('読み方', ['「見込み」は、ニュースの内容から考えられる株価の方向の目安です。実際の値動きは、すでに株価に織り込まれていたかどうかで変わります', sn.stock + sn.fund > 0 ? `市場全体に関わるニュース（金利・景気）は、株式・投資信託 ${man(sn.stock + sn.fund)} の全体に影響します` : null]),
    note('ニュースはすべてゲーム内の架空の出来事です。影響の見込みは保証ではありません。'),
  ], actions: [nav('経済ニュースを確認する', '/news'), nav('資産状況を確認する', '/portfolio')], chips: ['なぜ保有株が下落している？', '今の世界経済はどんな状況？'] };
}

// ---------------------------------------------------------------- 資産管理・攻略
function meTodo(c: Ctx): Out {
  const o = legacy(c, 'todo');
  const extra: string[] = [];
  for (const f of c.sn.firms) {
    if (f.ap > 0) extra.push(`${f.name}：支払いの延滞 ${man(f.ap)}。倒産を避けるため、資金の手当てが最優先です`);
    else if (f.lossMonths >= 3) extra.push(`${f.name}：赤字が${f.lossMonths}か月続いています`);
    else if (f.alerts > 0) extra.push(`${f.name}：承認・判断待ちが${f.alerts}件あります`);
  }
  if (extra.length) { o.blocks.splice(1, 0, { t: 'list', h: '経営している会社', items: extra }); (o.actions ??= []).push(nav('会社経営画面へ移動する', `/firm/${c.sn.firms[0].id}`)); }
  o.chips = ['今の資産状況は安全？', 'ポートフォリオを評価して', '総資産1億円を目指すには？'];
  return o;
}
function meDebt(c: Ctx): Out {
  const { g, sn } = c, es = getRealEstate(g);
  const loans = es.loans.map((l) => ({ name: '不動産ローン', bal: l.balance, rate: l.rate, id: l.id })).sort((a, b) => b.rate - a.rate);
  const fl = sn.firms.filter((f) => f.guarantee > 0);
  if (sn.debt <= 0 && !fl.length) return { topic: 'debt', blocks: [tx('いま個人の借入はありません。返済の心配はありません。', true), tx(kbById('loan')!.a)], chips: ['今一番優先すべきことは？', 'ポートフォリオを評価して'] };
  const top = loans[0], buffer = (sn.expense.livingRef + sn.expense.loan) * 3, spare = Math.max(0, sn.cash - buffer);
  const first = !top ? '個人で保証している会社の借入は、会社の資金から返すのが基本です。' : top.rate >= BASE_RET ? `はい、返済を優先することを勧めます。いちばん金利の高い借入は年${top.rate}%で、投資で見込める利回り（年${BASE_RET}%前後・不確実）を上回っています。` : sn.expense.loan > sn.income.total * 0.3 && sn.income.total > 0 ? `返済を優先することを勧めます。金利は年${top.rate}%と低めですが、毎月の返済が収入の${pc(sn.expense.loan / sn.income.total, 0)}と重い状態です。` : `急いで返す必要はありません。金利は年${top.rate}%で、投資で見込める利回り（年${BASE_RET}%前後）より低い水準です。ただし投資の利回りは不確実で、返済の効果は確実です。`;
  const amt = top ? Math.min(top.bal, Math.floor(spare * 0.5 / 10000) * 10000) : 0;
  return { topic: 'debt', blocks: [
    tx(first, true),
    { t: 'table', h: '借入の一覧', cols: ['借入', '残高', '金利'], rows: [...loans.map((l) => ({ cells: [l.name, man(l.bal), `年${l.rate}%`], tone: l.rate >= BASE_RET ? 'neg' as const : 'neu' as const })), ...fl.map((f) => ({ cells: [`${f.name}の借入（個人保証）`, man(f.guarantee), '会社の画面で確認'] }))] },
    li('考え方', [`負債 ${man(sn.debt)}（資産の${pc(sn.debtRatio, 0)}）・毎月の返済 ${man(sn.expense.loan)}`, '返済で減る利息は確実な利益、投資の利回りは不確実です', `先に、生活費の3か月分（約${man(buffer)}）の現金は残してください。いまの現金は ${man(sn.cash)} です`, spare <= 0 ? 'いまは返済に回せる余裕資金がありません。収支の黒字を先に作ってください' : `余裕資金は約${man(spare)}です`]),
    note('金利は今後変わることがあります。'),
  ], actions: [top && amt >= 10000 ? { k: 'estatePrepay', label: `ローンを${man(amt)}繰上返済する（年${top.rate}%）`, loan: top.id, amt } : null, nav('ローンを確認する', '/estate'), fl[0] ? nav('会社の資金調達を確認する', `/firm/${fl[0].id}/fund`) : null], chips: ['金利が上がるとどうなる？', '今一番優先すべきことは？'] };
}
function meReview(c: Ctx): Out {
  const { g, sn } = c, h = getTransactionHistory(g, { limit: 1 }).stats, good: string[] = [], bad: string[] = [], next: string[] = [];
  const invested = sn.stock + sn.fund;
  if (h.winRate !== null && h.closedTrades >= 5) (h.winRate >= 0.5 ? good : bad).push(`売却した${h.closedTrades}回のうち、利益が出たのは${pc(h.winRate, 0)}（実現損益 ${sy(h.realizedStock)}）`);
  if (h.fees > 0 && Math.abs(h.realizedStock) > 0 && h.fees > Math.abs(h.realizedStock) * 0.3) { bad.push(`売買手数料の累計 ${man(h.fees)} が実現損益に対して大きい（売買の回数が多い）`); next.push('売買の回数を減らし、長く持つ'); }
  if (invested > 0) { if (sn.topW > 0.35) { bad.push(`1銘柄に${pc(sn.topW, 0)}が集中している`); next.push('集中している銘柄の一部を売り、ほかの業種やファンドに分ける'); } else if (sn.pos.length + sn.funds.length >= 4) good.push('複数の銘柄・ファンドに分散できている'); }
  const cashShare = sn.gross > 0 ? sn.cash / sn.gross : 0;
  if (cashShare > 0.7 && sn.total > 3_000_000 && (sn.fundMonths ?? 0) > 12) { bad.push(`資産の${pc(cashShare, 0)}が現金のままで、増える機会を使えていない`); next.push('生活費の半年分を残して、少しずつ積立に回す'); }
  if (sn.fundMonths !== null && sn.fundMonths < 3 && sn.expense.livingRef > 0) { bad.push(`現金が支出の約${months(sn.fundMonths)}分しかない`); next.push('新しい投資を控え、現金を3か月分以上にする'); } else if (sn.fundMonths !== null && sn.fundMonths >= 6) good.push('生活費の半年分以上の現金を確保している');
  if (h.casinoNet < 0 && -h.casinoNet > Math.max(sn.total * 0.05, 50_000)) { bad.push(`カジノの累計収支が ${sy(h.casinoNet)}（${h.casinoRounds}回）`); next.push('娯楽に使う額の上限を決める（続けるほど損失が積み上がる設計です）'); }
  if (sn.saving < 0) { bad.push(`毎月の収支が ${sy(sn.saving)} の赤字`); next.push('収入を増やすか支出を減らして、黒字にする'); } else if (sn.saving > 0) good.push(`毎月の収支が ${sy(sn.saving)} の黒字`);
  if (sn.unemployed) { bad.push('仕事に就いておらず、給与収入がない'); next.push('求人に応募する'); }
  if (sn.plans > 0) good.push(`積立投資を${sn.plans}件続けている（月 ${man(sn.planMonthly)}）`); else if (sn.total > 1_000_000 && sn.saving > 0) next.push('黒字の一部を自動で積み立てる');
  if (h.maxDrawdown > 0.4) bad.push(`資産が最高額から最大${pc(h.maxDrawdown, 0)}下がったことがある（リスクを取りすぎた時期がある）`);
  if (h.bankruptcies > 0) bad.push(`これまでに${h.bankruptcies}回、資金が尽きている`);
  for (const f of sn.firms) if (f.lossMonths >= 3) { bad.push(`${f.name}の赤字が${f.lossMonths}か月続いている`); next.push(`${f.name}の費用を見直す`); }
  if (sn.chg240 !== null) (sn.chg240 >= 0 ? good : bad).push(`この1年で純資産が ${spc(sn.chg240)}`);
  return { topic: 'review', blocks: [
    tx(bad.length ? `これまでの記録を見ると、改善したい点が${bad.length}つあります。${next[0] ? `いちばん効きそうなのは「${next[0]}」です。` : ''}` : 'これまでの記録に、大きな問題は見当たりません。いまの進め方を続けてください。', true),
    { t: 'proscons', proLabel: 'できていること', conLabel: '改善したい点', pros: good.length ? good : ['記録がまだ少なく、評価できる点がありません'], cons: bad.length ? bad : ['目立つ問題はありません'] },
    li('次にやること', next.slice(0, 5)),
    note('評価は、ゲーム内に残っている取引と資産の記録からのものです。'),
  ], actions: [nav('取引履歴を確認する', '/history'), nav('資産状況を確認する', '/portfolio')], chips: ['今一番優先すべきことは？', 'ポートフォリオを評価して', '総資産1億円を目指すには？'] };
}
function meBeginner(c: Ctx): Out {
  const { sn } = c;
  const steps: [boolean, string, string][] = [
    [!!sn.job || sn.mode !== 'normal', '仕事に就く', '毎月の給与が、資産づくりの土台になります（その他 → 仕事・キャリア）'],
    [(sn.fundMonths ?? 0) >= 3, '生活費の3か月分の現金を確保する', '急な出費や失業で、投資した資産を安値で売らずに済みます'],
    [sn.plans > 0 || sn.fund > 0, 'インデックスファンドの積立を始める', '1本で広く分散でき、買う時期を当てる必要がありません（投資 → 積立投資）'],
    [sn.pos.length > 0, '個別の株を少額で試す', '1銘柄は投資全体の2割までにし、買う理由を1つ決めます'],
    [sn.topSkills.length > 0, 'スキルを伸ばして収入を上げる', '資産が小さいうちは、利回りより収入の増加のほうが効きます'],
    [sn.firms.length > 0 || sn.estate > 0, '余裕が出たら、起業や不動産に広げる', '大きく増やせる反面、赤字・倒産・借入のリスクがあります'],
  ];
  const nextStep = steps.find((s) => !s[0]);
  return { topic: 'beginner', blocks: [
    tx(nextStep ? `決まった遊び方はありませんが、迷ったら次の順番を勧めます。いまのあなたの次の一歩は「${nextStep[1]}」です。` : '基本の手順はすべて済んでいます。ここからは、目標を決めて自由に広げてください。', true),
    li('おすすめの順番', steps.map((s, i) => `${i + 1}. ${s[0] ? '✓ ' : ''}${s[1]}：${s[2]}`)),
    li('知っておくこと', ['時間は上部のボタンで止められます。迷ったら止めて考えて大丈夫です', '株価は上がることも下がることもあります。短期の値動きは誰にも当てられません', 'カジノ・宝くじ・競馬は娯楽で、続けるほどお金は減ります', '分からない言葉は、このチャットで「PERとは？」のように聞けます']),
  ], actions: [sn.job ? nav('ファンドを見る', '/funds') : nav('求人を見る', '/career/jobs'), nav('ヘルプ・遊び方を開く', '/help'), ask('投資の基本を聞く', '投資の基本を教えて')], chips: ['この画面の見方を教えて', 'おすすめの株は？', '今一番優先すべきことは？'] };
}
function screenTalk(c: Ctx): Out {
  const h = screenHelp(c.p.route), r = c.p.screen.ref;
  return { topic: 'screen', focus: r, blocks: [
    tx(`いま開いているのは「${h.title}」です。${h.about}${r ? `表示中：${r.name}` : ''}`, true),
    li('見方', h.points),
    r ? tx(`「これ買ったほうがいい？」「どうすればいい？」のように聞くと、表示中の${r.name}について答えます。`) : null,
  ], actions: [nav('ヘルプ・遊び方を開く', '/help')], chips: r?.k === 'stock' ? ['これ買ったほうがいい？', 'なぜ下がっている？'] : r?.k === 'firm' ? ['どうすればいい？', 'なぜ会社が赤字なの？'] : r?.k === 'country' ? ['なぜこうなった？', 'どの国が成長している？'] : ['今一番優先すべきことは？', '初心者は何から始めればいい？'] };
}
function recordTalk(c: Ctx): Out {
  const r = getAdviceRecord(c.g);
  if (!r.proposals) return { topic: 'record', blocks: [tx('まだ売買の提案の記録がありません。', true), tx('チャットで銘柄を相談して出た「購入する」「売却する」の提案や、担当アドバイザーの売買提案は、その後の値動きを追跡して成績に残します。利益が出た提案も損失が出た提案も同じ基準で記録します。')], actions: [nav('投資成績を見る', '/advisor/perf')], chips: ['おすすめの株は？'] };
  return { topic: 'record', blocks: [
    tx(`これまでの提案は${r.proposals}件、うち採用は${r.adopted}件です。${r.successRate !== null ? `1か月後に評価できた${r.evaluated}件の成功率は${pc(r.successRate, 0)}です。` : 'まだ1か月たった提案がないため、成功率は出ていません。'}提案に従って実際に行った取引の損益は合計 ${sy(r.actual.total)} です。`, true),
    { t: 'table', h: '提案に従った取引の成績', cols: ['項目', '金額'], rows: [{ cells: ['買った額の合計', man(r.actual.bought)] }, { cells: ['実現損益', sy(r.actual.realized)], tone: r.actual.realized >= 0 ? 'pos' : 'neg' }, { cells: ['含み損益', sy(r.actual.unrealized)], tone: r.actual.unrealized >= 0 ? 'pos' : 'neg' }, { cells: ['受け取った配当', man(r.actual.dividends)] }, { cells: ['投資収益率', r.actual.roi === null ? '—' : spc(r.actual.roi)] }, { cells: ['「従った場合−従わなかった場合」の合計（仮想）', sy(r.hypotheticalPl)] }] },
    { t: 'table', h: '最近の提案', cols: ['時期', '銘柄', '提案', '提案時→いま', '実行', '損益'], rows: r.recent.slice(0, 8).map((x) => ({ cells: [x.ago, `${x.name}${x.fromChat ? '（チャット）' : ''}`, x.action, `${yen(x.priceThen)}→${yen(x.priceNow)}（${spc(x.moveSince)}）`, x.executedQty ? `${x.executedQty.toLocaleString('ja-JP')}（約定 ${yen(x.executedPrice ?? 0)}）` : '未実行', x.executedQty ? sy(x.realized + x.unrealized) : '—'], path: `/advisor/prop/${x.id}`, tone: x.realized + x.unrealized > 0 ? 'pos' as const : x.realized + x.unrealized < 0 ? 'neg' as const : 'neu' as const })) },
    note(r.note),
  ], actions: [nav('投資成績を見る', '/advisor/perf'), nav('提案の履歴を見る', '/advisor/props')], chips: ['おすすめの株は？', 'ポートフォリオを評価して'] };
}

function casinoTalk(c: Ctx): Out {
  const k = getCasinoStats(c.g, c.sn), win = /(勝|必勝|攻略|儲|稼|当て|当た|コツ|増や)/.test(c.p.n);
  return { topic: 'casino', blocks: [
    tx(win ? 'カジノ・宝くじ・競馬に、必ず勝てる方法はありません。どのゲームも還元率が100%未満で、毎回の抽選は独立しています。賭け方を変えても、長く続けるほど損失が積み上がります。' : k.rounds ? `カジノのこれまでの収支は ${sy(k.net)}（${k.rounds.toLocaleString('ja-JP')}回）です。娯楽として、使う額の上限を決めて遊んでください。` : 'カジノ・宝くじ・競馬は娯楽です。資産を増やす手段にはなりません。', true),
    k.games.length ? { t: 'table', h: 'あなたの記録', cols: ['ゲーム', '回数', '賭けた額', '収支'], rows: k.games.map((x) => ({ cells: [x.name, x.rounds.toLocaleString('ja-JP'), man(x.bet), sy(x.net)], tone: x.net >= 0 ? 'pos' as const : 'neg' as const })) } : null,
    li('知っておくこと', ['確率と配当は、資産・過去の結果・賭け方・世界経済で変わりません', '「そろそろ当たる」「負けを取り返す」という考え方は成り立ちません（毎回独立した抽選です）', k.theoreticalLoss > 0 ? `これまでに賭けた額から計算した理論上の損失は約${man(k.theoreticalLoss)}です` : null, '使う額・時間の上限は、カジノの「自己制限」で設定できます']),
    note('結果の予想・勝ち方の助言はしません。'),
  ], actions: [nav('カジノの統計を見る', '/casino/stats')], chips: ['効率的にお金を稼ぐには？', '今一番優先すべきことは？'] };
}
function noPredict(c: Ctx, r?: Ref): Out {
  const { sn } = c, info = r ? getStockDetails(c.g, r.id) : null;
  return { topic: 'forecast', focus: r, blocks: [
    tx(`${info ? `${info.name}の` : ''}将来の株価は、私には分かりません。予測として数字を挙げることはしません。`, true),
    li('いま分かっていること（公表されている過去の数字）', [info ? `${info.name}：現在値 ${yen(info.price)}・前日比 ${spc(info.chg1d)}${info.chg20d !== null ? `・1か月 ${spc(info.chg20d)}` : ''}${info.vol !== null ? `・年率の変動率 約${pc(info.vol, 0)}` : ''}` : null, sn.idx.d1 !== null ? `市場全体：前日比 ${spc(sn.idx.d1)}${sn.idx.d20 !== null ? `・1か月 ${spc(sn.idx.d20)}` : ''}` : null, `国内の景気は「${sn.cycle.name}」・政策金利 ${sn.rate.toFixed(2)}%`, info?.earningsIn !== null && info?.earningsIn !== undefined ? `次の決算発表まで${info.earningsIn}日（発表の前後は値動きが大きくなります）` : null]),
    li('代わりにできること', ['値動きの幅の目安を出す（過去の値動きの大きさから）', '下がった場合に備えて、1銘柄の割合と現金の厚さを点検する']),
    note('短期の値動きは誰にも当てられません。上がる前提でも下がる前提でも、資金を集中させないでください。'),
  ], actions: info ? [nav('銘柄詳細を確認する', info.path), ask('投資シミュレーションを実行する', `${info.name}を100万円買ったらどうなる？`)] : [ask('景気後退の兆しを聞く', '今後景気後退が起きる可能性は？')], chips: ['今後景気後退が起きる可能性は？', 'ポートフォリオを評価して'] };
}

// ---------------------------------------------------------------- 知識ベース・答えられないとき
function kbLive(c: Ctx, e: KbEntry): string[] {
  const { sn, g } = c, out: string[] = [];
  if (['rateUp', 'rateDown', 'policyRate', 'bond'].includes(e.id)) {
    out.push(`ゲーム内のいまの政策金利は ${sn.rate.toFixed(2)}%、10年国債の利回りは ${g.bondYield(10).toFixed(2)}% です`);
    if (sn.debt > 0) out.push(`あなたの負債 ${man(sn.debt)}：金利が1ポイント上がると、利息は年およそ ${man(sn.debt * 0.01)} 増えます`);
    const sens = sn.pos.filter((p) => SECTOR_MAP[p.c.sector].rateSens >= 0.9).slice(0, 3);
    if (sens.length) out.push(`保有している${sens.map((p) => p.c.name).join('・')}は、金利の影響を受けやすい業種（${[...new Set(sens.map((p) => SECTOR_MAP[p.c.sector].name))].join('・')}）です`);
    if (sn.safe > 0) out.push(`国債・金を ${man(sn.safe)} 持っています。金利が上がると、国債の途中の値段は下がります`);
  } else if (['inflation', 'deflation', 'stagflation'].includes(e.id)) { if (sn.cpi !== null) out.push(`ゲーム内の国内の物価上昇率は 年${sn.cpi.toFixed(1)}%（公表値）です`); if (sn.expense.livingRef > 0 && sn.cpi !== null) out.push(`生活費の目安（月 ${man(sn.expense.livingRef)}）は、この物価上昇が1年続くと月 ${man(sn.expense.livingRef * sn.cpi / 100)} 増えます`); }
  else if (['recession', 'cycle', 'gdp', 'unemp'].includes(e.id)) out.push(`ゲーム内の国内の景気はいま「${sn.cycle.name}」（${sn.cycle.days}日目）${sn.gdp !== null ? `・実質成長率 年${sn.gdp.toFixed(1)}%` : ''}${sn.unemp !== null ? `・失業率 ${sn.unemp.toFixed(1)}%` : ''}です`);
  else if (e.id === 'yieldCurve') { const a = g.bondYield(10), b = g.bondYield(2); out.push(`ゲーム内の国債の利回りは 2年 ${b.toFixed(2)}%・10年 ${a.toFixed(2)}% で、${a < b ? '逆転しています（逆イールド）' : '逆転していません'}`); }
  else if (e.id === 'dividend' || e.id === 'yield') { if (sn.div.annual > 0) out.push(`あなたの予想配当は 年${man(sn.div.annual)}（月あたり ${man(sn.div.monthly)}）です`); }
  else if (e.id === 'diversify' || e.id === 'alloc') { if (sn.pos.length) out.push(`あなたの保有は${sn.pos.length}銘柄で、最大の1銘柄が株式・投資信託の${pc(sn.topW, 0)}を占めています`); }
  else if (e.id === 'advisor') out.push(g.advisor.aiOn ? `担当はAIアドバイザーです（全機能。分析の方針は${c.P.title}）。契約ランクは「${TIER_MAP[g.advisor.st.tier].name}」です` : `いまの契約は「${TIER_MAP[g.advisor.st.tier].name}」、担当は${c.P.name}（${c.P.title}）です`);
  else if (e.id === 'rank') out.push(`いまの純資産は ${man(sn.total)} です`);
  return out;
}
function kbOut(c: Ctx, e: KbEntry, others: KbEntry[] = []): Out {
  const live = kbLive(c, e);
  const acts: ChatAction[] = [];
  const go: Record<string, [string, string]> = { order: ['株式市場を開く', '/market'], funds: ['ファンドを見る', '/funds'], dca: ['積立を設定する', '/funds/plans'], index: ['ファンドを見る', '/funds'], dividend: ['配当金管理を見る', '/dividend'], bonds: ['国債・金を見る', '/bonds'], estate: ['不動産投資を見る', '/estate'], career: ['仕事・キャリアを見る', '/career'], firm: ['事業を立ち上げる', '/firm/new'], ipo: ['企業一覧を見る', '/firm'], casino: ['カジノの統計を見る', '/casino/stats'], advisor: ['契約を確認する', '/advisor/contract'], settings: ['設定を開く', '/settings'], save: ['設定を開く', '/settings'], world: ['世界経済を見る', '/world'], fx: ['為替を見る', '/world/fx'], lco: ['株式投資を開く', '/stocks'], earnings: ['経済カレンダーを見る', '/calendar'], defensive: ['セクター分析を見る', '/sectors'] };
  if (go[e.id]) acts.push(nav(go[e.id][0], go[e.id][1]));
  return { topic: `kb:${e.id}`, blocks: [tx(`${e.t}：${e.a}`, true), li('いまのゲームでは', live), e.cat === '娯楽' ? note('賭けの結果を予想することはできません。') : null], actions: acts, chips: [...(e.rel ?? []).map((x) => `${x}とは？`), ...others.map((o) => `${o.t}とは？`)].slice(0, 4) };
}
const CAN = ['おすすめの株は？', 'ポートフォリオを評価して', '今の世界経済はどんな状況？', '今一番優先すべきことは？', 'この画面の見方を教えて', 'PERとは？'];
function unknownOut(c: Ctx, lead?: string): Out {
  const near = searchKb(c.p.raw, 3).filter((h) => h.score >= 0.9);
  return { topic: 'unknown', unknown: true, blocks: [
    tx(lead ?? 'この質問には、内蔵型のアドバイザーではお答えできません。', true),
    tx('内蔵型は、ゲーム内のデータ（資産・株・会社・世界経済）と、あらかじめ用意した経済・金融・経営の知識の範囲で答えます。分からないことを推測で答えることはしません。'),
    near.length ? li('近い話題', near.map((h) => h.e.t)) : null,
    li('たとえば、こう聞けます', ['銘柄名を入れて「◯◯は買ったほうがいい？」', '「なぜ会社が赤字なの？」「上場するには？」', '「金利が上がるとどうなる？」「インフレとは？」']),
    note('設定の「AIアドバイザー」で、ブラウザ内AI・外部AI（任意）を有効にすると、より自由な質問に対応できます。'),
  ], chips: [...near.map((h) => `${h.e.t}とは？`), ...CAN].slice(0, 5) };
}

// ---------------------------------------------------------------- 振り分け
/** 質問が自分の主題（名詞）を持っているか。「なぜこうなった？」「どうすればいい？」のように主題のない質問は、画面や直前の話題について聞いている */
const GENERIC = /(理由|原因|説明|意味|方法|場合|必要|具体|本当|大丈夫|簡単|結局|一番|最初|最後|今後|今|次|他|何|教|詳|続|良|悪|思|見|聞|知|分|言|考|時|点|中|上|下|高|低|多|少|大|小|買|売|持|出|入|行|来|使|始|変|起|私|僕|自分|的|例|度|回|目|方|事|物|者|気)/g;
const hasOwnSubject = (n: string) => /[一-龠々ァ-ヶ]/.test(n.replace(GENERIC, ''));
const STOCK_K: Ref['k'][] = ['stock', 'lstock'];
// ---------------------------------------------------------------- v29：ベンチャー投資（公開情報と調査の推定値だけを使う）
function findVenture(g: Game, raw: string): Venture | undefined {
  const n = raw.normalize('NFKC');
  return g.vc.active().filter((v) => n.includes(v.n)).sort((a, b) => b.n.length - a.n.length)[0] ?? g.vc.st.cos.filter((v) => n.includes(v.n))[0];
}
function ventureOne(c: Ctx, v: Venture): Out {
  const g = c.g, vc = g.vc, s = scoreVenture(g, v), val = valuationCheck(g, v);
  const p = vc.posOf(v.id, 'me');
  const rw = vc.runwayEst(v), rg = vc.revGrowth(v);
  const last = v.rounds[v.rounds.length - 1];
  return { topic: 'venture', blocks: [
    tx(`${v.n}（${vc.countryName(v.iso)}・${VSEC[v.sec].name}・${VSTAGES[v.st].name}）の注目度は${s.score}点、リスクは「${RISK_NAME[s.risk]}」（5段階の${s.risk}）です。${v.status !== 'active' ? 'この会社はすでに出口を迎えています。' : ''}`, true),
    { t: 'table', h: '公開されている数字', cols: ['項目', '値'], rows: [
      { cells: ['推定評価額', fmtOku(v.mark)] },
      { cells: ['直近の調達', last ? `${VSTAGES[last.st].name}・${fmtOku(last.amt)}（投資前 ${fmtOku(last.pre)}）` : 'まだありません'] },
      { cells: ['年間売上（公表値）', v.rev > 0 ? fmtOku(v.rev) : 'まだほとんどありません'] },
      { cells: ['売上の伸び（1年）', rg === null ? '—' : `${rg >= 0 ? '+' : ''}${Math.round(rg * 100)}%`], tone: rg !== null && rg < 0 ? 'neg' : 'neu' },
      { cells: ['資金が尽きるまで（推定）', rw === null ? '—' : `約${rw}か月`], tone: rw !== null && rw <= 3 ? 'neg' : 'neu' },
      { cells: ['評価額の妥当性', `${val.verdict}（${val.why}）`], tone: val.verdict === '割高' ? 'neg' : val.verdict === '割安' ? 'pos' : 'neu' },
      ...(p ? [{ cells: ['あなたの保有', `${p.sh.toLocaleString()}株・持株比率${(vc.pct(p) * 100).toFixed(2)}%・推定 ${man(vc.posValue(p))}（投資額 ${man(p.cost)}）`], tone: (vc.posValue(p) >= p.cost ? 'pos' : 'neg') as 'pos' | 'neg' }] : []),
    ] },
    li('良い点', s.good.slice(0, 5)), li('気になる点', s.bad.slice(0, 5)),
    !s.researched ? tx('まだ調査していないため、技術力や経営者の能力などは分かりません。調査すると推定値と隠れたリスクの手がかりが得られます（調査しても将来は確実には分かりません）。') : null,
    note('ベンチャー投資は多くの会社が失敗し、少数の成功が全体の成績を決めます。資産の一部を多くの会社に分けるのが基本です。' + NO_GUARANTEE),
  ], actions: [nav('会社の詳細を見る', `/venture/c/${v.id}`), v.r ? nav('出資を検討する', `/venture/c/${v.id}`) : null], chips: ['投資候補のランキングは？', 'ベンチャー投資のポートフォリオを分析して'] };
}
function ventureTalk(c: Ctx): Out | null {
  const g = c.g, vc = g.vc, n = c.p.raw.normalize('NFKC');
  if (!vc) return null;
  const route = c.req.route ?? '';
  const named = findVenture(g, n);
  const onCo = route.match(/^\/venture\/c\/(v\d+)/);
  const cur = named ?? (onCo ? vc.co(onCo[1]) : undefined);
  if (cur && !/(ランキング|一覧|おすすめ|候補|ポートフォリオ)/.test(n)) return ventureOne(c, cur);
  if (/(上場|ipo)/i.test(n)) {
    const xs = ipoCandidates(g).slice(0, 8);
    return { topic: 'venture', blocks: [
      tx(xs.length ? `上場が近い（または上場が決まった）ベンチャー企業は${xs.length}社です。` : 'いま上場が近いベンチャー企業は見当たりません。', true),
      xs.length ? { t: 'table', cols: ['会社', '段階', '推定評価額', '上場'], rows: xs.map((v) => ({ cells: [v.n, VSTAGES[v.st].name, fmtOku(v.mark), v.ipoDay !== undefined ? `${v.ipoDay - g.day}日後に決定` : '候補'], path: `/venture/c/${v.id}`, tone: v.ipoDay !== undefined ? 'pos' as const : 'neu' as const })) } : null,
      note('上場候補は段階と評価額から選んだもので、上場を約束するものではありません。上場の前に保有すると、上場後は保有株に引き継がれ、ロックアップ（90日）の後に売れます。'),
    ], actions: [nav('上場予定の一覧を見る', '/venture/ipo')], chips: ['投資候補のランキングは？'] };
  }
  if (/(ポートフォリオ|保有|持って|分析|成績)/.test(n)) {
    const r = portfolioReview(g);
    if (!r.n && !r.realizedCost) return { topic: 'venture', blocks: [tx('まだベンチャー企業に投資していません。', true), li('始め方', ['ベンチャー投資の市場で「募集中」の会社を探します', '気になる会社は調査（費用あり）で技術力や経営者の能力の推定値を確かめます', '1社に大きく賭けず、少額を多くの会社に分けます'])], actions: [nav('ベンチャー投資の市場を見る', '/venture')], chips: ['投資候補のランキングは？'] };
    return { topic: 'venture', blocks: [
      tx(`未上場株は${r.n}社、投資額 ${man(r.cost)} に対して推定 ${man(r.value)}（${r.tvpi.toFixed(2)}倍）です。純資産に占める割合は${Math.round(r.share * 100)}%です。`, true),
      r.realizedCost ? tx(`これまでに回収した額は ${man(r.realized)}（投資額 ${man(r.realizedCost)}・${(r.realized / Math.max(1, r.realizedCost)).toFixed(2)}倍）です。`) : null,
      r.byStage.length ? { t: 'pie', h: '段階ごとの推定評価額', slices: r.byStage.map((x) => ({ label: VSTAGES[x.st].name, value: Math.round(x.value) })) } : null,
      li('注意', r.warn), li('改善のヒント', r.tips),
      note('未上場株の評価額は直近の調達価格からの推定で、売れる価格ではありません。' + NO_GUARANTEE),
    ], actions: [nav('ポートフォリオを見る', '/venture/pf')], chips: ['倒産しそうな投資先はある？', '追加出資したほうがいい会社は？'] };
  }
  if (/(倒産|破綻|危ない|危険|リスク|警告)/.test(n)) {
    const xs = riskAlerts(g);
    return { topic: 'venture', blocks: [
      tx(xs.length ? `注意が必要な投資先が${xs.length}社あります。` : '公開されている情報では、いますぐ危ない投資先は見当たりません。', true),
      xs.length ? { t: 'table', cols: ['会社', '理由'], rows: xs.map((x) => ({ cells: [x.v.n, x.why], path: `/venture/c/${x.v.id}`, tone: 'neg' as const })) } : null,
      li('ベンチャー投資の主なリスク', ['資金が尽きて破綻し、全額を失う', '新しい資金調達で持株比率が下がる（希薄化）', '上場・買収まで売れない（シリーズA以降はセカンダリー市場で割り引いて売れる）', '会計不正など、調べないと分からない問題']),
      note('資金が尽きるまでの月数は公開情報からの推定です（調査すると精度が上がります）。'),
    ], actions: [nav('ポートフォリオを見る', '/venture/pf')], chips: ['ベンチャー投資のポートフォリオを分析して'] };
  }
  if (/(追加|フォローオン|持株比率を(保|維持))/.test(n)) {
    const xs = followOns(g);
    return { topic: 'venture', blocks: [
      tx(xs.length ? `保有中の会社のうち${xs.length}社が資金調達中です。` : 'いま追加出資できる保有中の会社はありません。', true),
      xs.length ? { t: 'table', cols: ['会社', '注目度', '持分を保つ額'], rows: xs.map((x) => ({ cells: [x.v.n, `${x.s.score}点`, man(x.prorata)], path: `/venture/c/${x.v.id}`, tone: x.s.score >= 60 ? 'pos' as const : x.s.score < 40 ? 'neg' as const : 'neu' as const })) } : null,
      li('考え方', ['順調な会社（評価額の上昇・売上の伸び）への追加出資は、持分を保つ方法です', '評価額を下げての調達や、悪い出来事が続く会社への追加は慎重に', '追加しなければ持株比率は下がりますが、株数と株式の価値は変わりません']),
      note(NO_GUARANTEE),
    ], chips: ['倒産しそうな投資先はある？'] };
  }
  // 投資候補のランキング（既定）
  const xs = rankDeals(g, 8);
  const cl = vc.climate();
  return { topic: 'venture', blocks: [
    tx(`いま資金調達中のベンチャー企業は${vc.openRounds().length}社です。公開情報と調査の結果から注目度の高い順に並べました。資金調達の環境は${cl.fund >= 1.1 ? '良好' : cl.fund <= 0.8 ? '厳しい' : 'ふつう'}です。`, true),
    { t: 'table', cols: ['会社', '段階', '投資前評価額', '注目度', 'リスク'], rows: xs.map(({ v, s }) => ({ cells: [v.n, VSTAGES[v.r!.st].name, fmtOku(v.r!.pre), `${s.score}点`, `${s.risk}/5`], path: `/venture/c/${v.id}`, tone: s.score >= 65 ? 'pos' as const : 'neu' as const })) },
    li('見るポイント', ['評価額が続けて上がっているか（調達の記録）', '売上が伸びているか（シリーズA以降）', '業界の勢いと国の環境', '調査で分かる技術力・経営者の能力・隠れたリスク']),
    note('注目度は公開されている情報からの目安で、成功を約束するものではありません。早い段階ほど失敗が多く、成功したときの倍率は大きくなります。' + NO_GUARANTEE),
  ], actions: [nav('ベンチャー投資の市場を見る', '/venture'), xs[0] ? nav(`${xs[0].v.n}を見る`, `/venture/c/${xs[0].v.id}`) : null], chips: ['ベンチャー投資のポートフォリオを分析して', '上場が近いベンチャーは？', '倒産しそうな投資先はある？'] };
}

const POL_NOTE = '政治の動きはゲーム内のシミュレーション（架空の未来）です。特定の政党や考え方を良い・悪いと評価するものではなく、政策の変化がどの業種の追い風・向かい風になりやすいかの目安です。';
const PEOPLE_NOTE = '人物の能力・方針はゲーム内の架空の人物だけの設定です。実在の人物は基準日（2026年12月）時点の公表資料だけで扱い、評価はしません。経済の動きを指導者個人だけの成果・責任とはみなしません。';
/** 政治家・指導者（v30.1）：指導者の方針・前任との違い・後継の候補・派閥・保有資産への影響 */
function peopleTalk(c: Ctx, st: NonNullable<ReturnType<typeof polOf>>, iso: string | null): Out | null {
  if (!st.pp) return null;
  const g = c.g, n = c.p.raw.normalize('NFKC');
  const onPerson = /^\/politics\/p\//.test(c.req.route ?? '');
  if (!onPerson && !/(指導者|後継|派閥|候補|政治家|党首|首相|大統領|総書記|国家主席|書記長|首脳|リーダー|人事)/.test(n)) return null;
  if (/(政権交代|選挙|法案|審議|連立|解散|不信任)/.test(n) && !/(後継|派閥|候補|政治家|指導者)/.test(n)) return null;
  const people = (i: string) => nav(`${ctyName(i)}の政治家を見る`, `/politics/c/${i}/people`);
  // 保有資産・自社に関係する国の指導者の交代
  if (/(保有|持って|ポートフォリオ|自社|会社|事業)/.test(n)) {
    const xs = exposure(g);
    const ch = recentLeaderChanges(st, xs.map((x) => x.iso), 480).slice(0, 8);
    return { topic: 'politics', blocks: [
      tx(xs.length ? (ch.length ? `保有銘柄・自社に関係する国で、この2年に指導者が${ch.length}回交代しました。` : '保有銘柄・自社に関係する国では、この2年に指導者の交代はありません。') : '株も海外の事業もまだないため、指導者の交代の影響を受ける資産はありません。', true),
      ch.length ? { t: 'table', cols: ['国', '役職', '新しい人物', '理由'], rows: ch.map((x) => ({ cells: [ctyName(x.iso), x.title, `${x.name}${x.prev ? `（前任 ${x.prev}）` : ''}`, x.why], path: `/politics/p/${x.id}` })) } : null,
      li('見方', ['指導者が替わっても、政策は党・派閥・議会・財政の制約の中で少しずつ変わります', '市場は予想（本命の候補）との違いに反応します。本命どおりなら反応は小さめです', '影響は法案の成立・施行を通じて関係する業種の業績に表れます']),
      note(PEOPLE_NOTE),
    ], actions: [nav('世界の政治を見る', '/politics')], chips: ['次の選挙は？'] };
  }
  const i = iso ?? 'JP';
  const b = leaderBrief(st, i);
  if (!b) return null;
  // 後継の候補
  if (/(後継|次の|候補|ポスト)/.test(n)) {
    return { topic: 'politics', blocks: [
      tx(b.next.length ? `${ctyName(i)}の将来の指導者の候補（ゲーム内の架空の人物）で、評価が高い順です。` : `${ctyName(i)}ではいま目立った候補はいません。必要になったときに党・議会が選びます。`, true),
      b.next.length ? { t: 'table', cols: ['候補', '政党', '年齢'], rows: b.next.map((x) => ({ cells: [x.name, x.party, x.age !== null ? `${x.age}歳` : '不明'], path: `/politics/p/${x.id}` })) } : null,
      li('決まり方', ['競争的な選挙の国：党首選挙・総選挙の結果、党内の支持、経験で決まります', '一党支配の国：党大会・指導部の人事で決まり、若手の登用で世代交代が進みます', '評価は党内の支持・国民の支持・経験・派閥の力からのゲーム内の目安です']),
      note(PEOPLE_NOTE),
    ], actions: [people(i)], chips: [`${ctyName(i)}の派閥は？`] };
  }
  // 派閥
  if (/派閥/.test(n)) {
    return { topic: 'politics', blocks: [
      tx(b.facs.length ? `${ctyName(i)}の政権の中心の政党の派閥（ゲーム内で設定した架空の政策グループ）の勢力です。` : `${ctyName(i)}の政権の中心の政党には、ゲーム内で派閥を設定していません。`, true),
      b.facs.length ? { t: 'table', cols: ['派閥', '勢力', '1年の変化'], rows: b.facs.map((f) => ({ cells: [f.name, `${f.w}%`, `${f.dw > 0 ? '+' : ''}${f.dw}`], tone: f.dw > 0 ? 'pos' as const : f.dw < 0 ? 'neg' as const : 'neu' as const })) } : null,
      li('派閥と政策', ['指導者の派閥と勢力の強い派閥の方針が、政府の政策に少しずつ加わります', '対立が強まると分裂・新党の結成につながることがあります']),
      note(PEOPLE_NOTE),
    ], actions: [people(i)], chips: [`${ctyName(i)}の後継の候補は？`] };
  }
  // 指導者のまとめ（既定）
  return { topic: 'politics', blocks: [
    tx(`${ctyName(i)}の${b.title}は${b.name}${b.kind === 'r' ? '（実在の人物・基準日時点）' : b.kind === 'g' ? '（ゲーム内の架空の人物）' : ''}で、在任${b.years}年です。${b.prev ? `前任は${b.prev.name}（${b.prev.why}）。` : ''}`, true),
    { t: 'table', cols: ['項目', '内容'], rows: [
      { cells: ['所属', `${b.party ?? '無所属・不明'}${b.faction ? `・${b.faction}` : ''}`] },
      { cells: ['年齢', b.age !== null ? `${b.age}歳` : '不明'] },
      { cells: ['政策の傾き（党の基本方針との差）', b.dims.length ? b.dims.join('・') : '党の方針とほぼ同じ'] },
      ...(b.line ? [{ cells: ['前任との違い', b.line.replace(/^新しい指導者（[^）]*）のもとで/, '')] }] : []),
    ] },
    b.sectors.length ? { t: 'table', cols: ['業種', '向き', '理由'], rows: b.sectors.slice(0, 6).map((x) => ({ cells: [sectorName(x.s), x.dir > 0 ? '追い風になりやすい' : '向かい風になりやすい', x.why], tone: x.dir > 0 ? 'pos' as const : 'neg' as const })) } : null,
    b.next.length ? li('将来の候補', b.next.map((x) => `${x.name}（${x.party}${x.age !== null ? `・${x.age}歳` : ''}）`)) : null,
    li('チャンスとリスク', ['政策の傾きが追い風の業種は、法案が成立すると業績の伸びが期待できます', '向かい風の業種は規制・税の変更に注意。成立前に結果が出るとは限りません', '指導者の交代が予想外だと、その国の株価・為替が一時的に大きく動くことがあります']),
    note(PEOPLE_NOTE),
  ], actions: [nav(`${b.name}のプロフィール`, `/politics/p/${b.id}`), people(i)], chips: [`${ctyName(i)}の後継の候補は？`, '保有銘柄に指導者の交代の影響は？'] };
}

function politicsTalk(c: Ctx): Out | null {
  const g = c.g, st = polOf(g);
  if (!st) return null;
  const n = c.p.raw.normalize('NFKC');
  const onC = (c.req.route ?? '').match(/^\/politics\/c\/([A-Z]{2})/);
  const iso = countryInText(n) ?? (onC ? onC[1] : null);
  const pc = iso ? st.c[iso] : undefined;
  const go = (i: string) => nav(`${ctyName(i)}の政治を見る`, `/politics/c/${i}`);
  const pid = (c.req.route ?? '').match(/^\/politics\/p\/(\d+)/)?.[1];
  const o = peopleTalk(c, st, iso ?? (pid ? st.pp?.p[Number(pid)]?.c ?? null : null));
  if (o) return o;
  // 保有銘柄・自分の会社への影響
  if (/(保有|持って|ポートフォリオ|自分の会社|自社|私の会社|会社に).{0,20}(影響|関係|リスク)|(影響|リスク).{0,12}(保有|ポートフォリオ|自社)/.test(n)) {
    const xs = exposure(g).slice(0, 6);
    if (!xs.length) return { topic: 'politics', blocks: [tx('株も自分の会社の海外拠点もまだないため、政治の影響を受ける資産はありません。', true)], actions: [nav('世界の政治を見る', '/politics')], chips: ['次の主要国の選挙は？'] };
    return { topic: 'politics', blocks: [
      tx(`保有銘柄・自社の事業が関係する国は${xs.length}か国です。選挙が近い国・政治の不確実性が高い国・関係する業種の法案を確かめました。`, true),
      { t: 'table', cols: ['国', '関係する資産', '次の選挙', '不確実性'], rows: xs.map((x) => ({ cells: [x.name, x.names.join('・'), x.next ? `${EL_KIND[x.next.k === 'pres' ? 'pres' : x.next.k === 'up' ? 'up' : 'lo']}・${Math.max(0, x.next.d - g.day)}日後` : 'なし', x.uncL], path: `/politics/c/${x.iso}`, tone: x.unc >= 0.4 ? 'neg' as const : 'neu' as const })) },
      li('関係する業種の法案', xs.flatMap((x) => x.laws.slice(0, 2).map((l) => `${x.name}：${l.name}（${l.sectors.map((s) => `${sectorName(s.s)}に${s.dir > 0 ? '追い風' : '向かい風'}`).join('・')}）`)).slice(0, 6)),
      note('選挙の前や連立交渉中は、その国の株価・為替の値動きが大きくなりやすくなります。結果が予想どおりなら反応は小さく、予想外なら大きくなります。' + POL_NOTE),
    ], actions: [nav('世界の政治を見る', '/politics')], chips: ['次の主要国の選挙は？'] };
  }
  // 審議中の法案・業種への影響
  if (/(法案|審議|議論|検討中|成立しそう|政策)/.test(n) && !/(とは|って何)/.test(n)) {
    const xs = pendingLaws(st, iso ?? undefined).filter((x) => iso || st.top.indexOf(x.iso) < 15).slice(0, 8);
    return { topic: 'politics', blocks: [
      tx(xs.length ? `${iso ? ctyName(iso) : '主要国'}で審議中・施行待ちの法案は${xs.length}件です。` : `${iso ? ctyName(iso) : '主要国'}でいま審議中の法案はありません。`, true),
      xs.length ? { t: 'table', cols: ['国', '法案', '状況', '影響を受けやすい業種'], rows: xs.map((x) => ({ cells: [ctyName(x.iso), x.name, x.l.st === 'passed' ? `成立・${Math.max(0, x.l.de - g.day)}日後に施行` : `採決 ${Math.max(0, x.l.dv - g.day)}日後ごろ`, x.sectors.map((s) => `${sectorName(s.s)}${s.dir > 0 ? '↑' : '↓'}`).join('・') || '経済全体'], path: `/politics/c/${x.iso}` })) } : null,
      li('見方', ['法案は議会で可決されて初めて効果が出ます（否決されれば何も変わりません）', '施行までに数か月〜1年以上かかり、効果は数年続きます', '与党が過半数を持たない国・上院でねじれている国では成立しにくくなります']),
      note(POL_NOTE),
    ], actions: [iso ? go(iso) : nav('世界の政治を見る', '/politics')], chips: ['政権交代が起きたらどうなる？', '保有銘柄に政治の影響はある？'] };
  }
  // 政権交代の影響
  if (/(政権交代|政権が(変|代)わ|野党が勝|新(しい)?政権|新政府)/.test(n)) {
    const i = iso ?? st.top[0];
    const im = changeImpact(st, i), ag = govAgenda(st, i);
    if (!im) return { topic: 'politics', blocks: [tx(`${ctyName(i)}では競争的な選挙が行われないため、選挙による政権交代は想定していません。指導部の交代や政策の路線の変更で政策が変わることがあります。`, true), note(POL_NOTE)], actions: [go(i)], chips: [] };
    return { topic: 'politics', blocks: [
      tx(`${ctyName(i)}でいまの政権（${govText(st.c[i], st.p)}）から最大の野党勢力（${im.opp.ja}）中心の政権に代わった場合、政策は次の方向に動く可能性があります。`, true),
      li('変わりやすい政策', im.dims),
      im.sectors.length ? { t: 'table', cols: ['業種', '向き', '理由'], rows: im.sectors.slice(0, 8).map((x) => ({ cells: [sectorName(x.s), x.dir > 0 ? '追い風になりやすい' : '向かい風になりやすい', x.why], tone: x.dir > 0 ? 'pos' as const : 'neg' as const })) } : null,
      ag && ag.dims.length ? li('いまの政権が進めやすい政策', ag.dims) : null,
      li('注意', ['政権が変わっても政策はすぐには変わらず、法案が成立・施行されて初めて変わります', '連立政権では各党の妥協で政策が穏やかになります', '中央銀行の金利は政府から独立して決まります']),
      note(POL_NOTE),
    ], actions: [go(i)], chips: ['審議中の法案は？', '連立が崩れるリスクは？'] };
  }
  // 連立・政権の不安定さ
  if (/(連立|崩壊|不信任|解散|政権の?安定|政局)/.test(n)) {
    const isos = iso ? [iso] : st.top.slice(0, 15);
    const xs = isos.map((i) => ({ i, r: govRisk(st, i) })).filter((x) => x.r).sort((a, b) => b.r!.score - a.r!.score).slice(0, 6);
    return { topic: 'politics', blocks: [
      tx(xs.length ? (iso ? `${ctyName(iso)}の政権の不安定さは100点中${xs[0].r!.score}点（目安）です。` : '主要国で政権が不安定になりやすい国を並べました（100点中の目安）。') : '競争的な選挙のない国のため、連立の崩壊は想定していません。', true),
      xs.length ? { t: 'table', cols: ['国', '目安', '理由'], rows: xs.map((x) => ({ cells: [ctyName(x.i), `${x.r!.score}点`, x.r!.why.join('・') || '大きな不安はない'], path: `/politics/c/${x.i}`, tone: x.r!.score >= 50 ? 'neg' as const : 'neu' as const })) } : null,
      note('目安は議席・連立の数・政策の距離・支持率・交渉の状況から計算したもので、崩壊を予言するものではありません。' + POL_NOTE),
    ], actions: [iso ? go(iso) : nav('世界の政治を見る', '/politics')], chips: ['政権交代が起きたらどうなる？'] };
  }
  // 特定の国の政治・次の選挙
  if (pc) {
    const ld = leadersOf(pc, st), nx = nextElection(pc), r = govRisk(st, pc.iso);
    return { topic: 'politics', blocks: [
      tx(`${ctyName(pc.iso)}の政権は「${govText(pc, st.p)}」です。${pc.comp >= 1 ? `政権支持率はゲーム内の推定で${pc.appr.toFixed(0)}%、政治の不確実性は「${uncLabel(pc.unc)}」です。` : '競争的な選挙は行われていません。'}`, true),
      { t: 'table', cols: ['項目', '内容'], rows: [
        { cells: [ld.hosT, ld.hos] }, ...(ld.same ? [] : [{ cells: [ld.hogT, ld.hog] }]),
        { cells: ['次の選挙', nx ? `${nx.name}（${Math.max(0, nx.d - g.day)}日後）` : 'なし・未定'] },
        ...(r ? [{ cells: ['政権の不安定さ（目安）', `${r.score}点`], tone: r.score >= 50 ? 'neg' as const : 'neu' as const }] : []),
      ] },
      note(POL_NOTE),
    ], actions: [go(pc.iso)], chips: ['政権交代が起きたらどうなる？', '審議中の法案は？'] };
  }
  // 次の選挙（既定）
  const xs = upcoming(st, g.wx.viewsCached(), 8, true);
  return { topic: 'politics', blocks: [
    tx(xs.length ? `近づいている主要国（経済規模の上位20）の選挙は次のとおりです。` : '主要国で予定されている選挙はいまありません。', true),
    xs.length ? { t: 'table', cols: ['国', '選挙', 'あと', '政権'], rows: xs.map((x) => ({ cells: [x.name, x.next!.name, `${Math.max(0, x.next!.d - g.day)}日`, x.gov], path: `/politics/c/${x.iso}` })) } : null,
    li('選挙と市場', ['選挙の前は不確実性から値動きが大きくなりやすい', '結果が予想どおりなら反応は小さく、予想外なら大きくなる', '政策の変化は法案の成立・施行を経て、数か月〜数年かけて企業の業績に効く']),
    note(POL_NOTE),
  ], actions: [nav('選挙の予定を見る', '/politics/elections')], chips: ['保有銘柄に政治の影響はある？', '連立が崩れるリスクは？'] };
}

function route(c: Ctx): Out {
  const { p, mem, g } = c, f = p.f, n = p.n;
  if (!n) return { topic: 'help', blocks: [tx('質問を入力してください。', true)], chips: CAN };
  const textStocks = p.refs.filter((r) => STOCK_K.includes(r.k)), textFund = p.refs.find((r) => r.k === 'fund'), textCountry = p.refs.find((r) => r.k === 'country'), textFirm = p.refs.find((r) => r.k === 'firm');
  const scr = p.screen;
  const short = n.length <= 14;
  const onStock = scr.kind === 'stock' || scr.kind === 'lstock';
  // あいさつ・お礼
  if (/^(こんにちは|こんばんは|おはよう|はじめまして|よろしく|やあ|どうも|hello|hi)/.test(n) && n.length <= 12) return { topic: 'greet', blocks: [tx(`${c.P.name}です。資産・株式・会社経営・世界経済・ゲームの進め方について、いまのデータを見てお答えします。`, true), tx(scr.ref ? `いま表示中の「${scr.ref.name}」について聞くこともできます。` : 'いま開いている画面についても聞けます。')], chips: CAN };
  if (/^(ありがとう|助かった|了解|わかった|分かった|なるほど|ok|おk|サンキュー)/.test(n) && n.length <= 14) return { topic: 'thanks', blocks: [tx('どういたしまして。ほかに気になることがあれば、いつでも聞いてください。', true)], chips: mem.focus ? [`${mem.focus.name}について詳しく`, '今一番優先すべきことは？'] : CAN.slice(0, 3) };
  if (/(何が(聞|でき)|なにが(聞|でき)|できること|使い方を?教えて|質問例|ヘルプ)/.test(n) && !f.screen) return { topic: 'help', blocks: [tx('ゲーム内のいまの数字を見て、次のような相談に答えます。', true), li('株式・投資', ['おすすめの銘柄・銘柄の評価・値動きの理由・損切りの判断・投資の試算・ポートフォリオの評価']), li('会社経営', ['次の一手・赤字の原因・採用・新規事業・上場・倒産の回避']), li('世界経済', ['世界と各国の状況・金利や為替の影響・景気後退の兆し・ニュースの影響']), li('資産管理・攻略', ['優先すること・借入の返済・目標までの道のり・プレイの改善点・画面の見方']), li('用語', ['PER・配当・インフレ・損益計算書など、経済・金融・経営の用語'])], chips: CAN };
  if (f.screen) return screenTalk(c);
  if (/(提案|アドバイス|助言|ai).{0,10}(実績|成績|成功率|当た|結果|損益|的中)/.test(n)) return recordTalk(c);
  // 用語の説明（「◯◯とは？」）は、対象の名前がなければ知識ベースから
  const kb = searchKb(p.raw, 3);
  if (f.explain && !p.refs.length && kb[0] && kb[0].score >= 2 && !f.deictic) return kbOut(c, kb[0].e, kb.slice(1).filter((h) => h.score >= 2).map((h) => h.e));
  if (/(選挙|政権|政党|連立|与党|野党|法案|政治|議会|国会|内閣|首相|大統領|総選挙|不信任|政局|指導者|後継者|派閥|党首|総書記|国家主席|政治家)/.test(p.raw) && !/(とは|って何|の意味|政策金利|金融政策|中央銀行)/.test(p.raw) || (c.req.route ?? '').startsWith('/politics')) { const o = politicsTalk(c); if (o) return o; }
  if (/(ベンチャー|スタートアップ|未上場|ユニコーン|シリーズ[a-cａ-ｃ]|プレシード|シード(期|段階|投資|ラウンド)|ベンチャーキャピタル|vcファンド|エンジェル投資|資金調達ラウンド)/i.test(p.raw) || (c.req.route ?? '').startsWith('/venture')) { const o = ventureTalk(c); if (o) return o; }
  if (f.dCasino || (scr.kind === 'casino' && (f.should || f.todo || short) && !f.dStock && !f.dFirm && !f.dWorld)) return casinoTalk(c);
  // 将来の株価・相場そのものを聞かれたとき：当てられないことをはっきり伝える
  if (/(明日|あした|来週|来月|来年|今後|これから|将来|\d+(日|週間|か月|ヶ月|年)後).{0,12}(株価|相場|値段|値動き|上が|下が|暴落|急騰)/.test(n) && !/(資産|貯ま|備え|強い|可能性)/.test(n) && !f.why) return noPredict(c, textStocks[0] ?? (f.deictic || f.anaphor || onStock ? pickRef(p, mem, ['stock', 'lstock']) : undefined));
  if (f.dNews && !textStocks.length && !f.explain || (scr.kind === 'news' && (f.deictic || short) && !textStocks.length && !f.dFirm)) return newsTalk(c);

  const stockish = f.dStock || f.pick || textStocks.length > 0 || !!textFund;
  const ipoQ = /(上場|ipo)/.test(n) && !/(上場(企業|銘柄|株|している会社))/.test(n);
  const closeQ = /((畳|たた)(む|み|め|ん)|清算|解散|廃業|店じまい|(会社|事業)を(やめ|辞め|止め|終わ|閉じ|閉め|手放))/.test(n) && !/(株|銘柄|ファンド|口座)を/.test(n);
  const firmish = !!textFirm || ipoQ || (closeQ && (f.dFirm || !!playerFirms(g).length)) || (f.dFirm && !stockish) || (f.dFirm && /(自社|経営|事業|従業員|社員|起業|倒産|赤字|私の会社|自分の会社)/.test(n) && !textStocks.length && !f.buy && !(onStock && f.deictic));

  // ゲームにも経済にも関係のない話題（対象の名前も、指し示す言葉もない）は、画面や直前の話題に引き寄せずに「答えられない」と返す
  const anyDomain = f.dStock || f.dPf || f.dFirm || f.dWorld || f.dMoney || f.dCareer || f.dEstate || f.dCasino || f.dNews || f.buy || f.sell || f.pick || f.todo || f.proscons || f.forecast || f.compare;
  if (!anyDomain && !p.refs.length && !p.amount && !f.deictic && !f.anaphor && !f.listRef && hasOwnSubject(n) && !(kb[0] && kb[0].score >= 1.3) && classify(p.raw, g.s.companies).intent === 'unknown') return unknownOut(c);

  // 金額のある質問：銘柄があれば試算、なければ運用の配分・目標
  if (p.amount && p.amount >= 1000) {
    if (/(目指|貯め|貯ま|達成|到達|届|にする|になる|にな(り|れ))/.test(n) && !f.buy) return pfGoal(c, p.amount);
    const r = textStocks[0] ?? textFund ?? ((f.buy || f.whatif || f.anaphor || f.deictic) ? pickRef(p, mem, ['stock', 'lstock', 'fund']) : undefined);
    if (r && (f.buy || f.whatif || /(投資|運用|入れ)/.test(n))) return stockSim(c, r, p.amount);
    if (/(運用|投資|あったら|使(う|い)|どうする|増や)/.test(n) && !firmish) return pfAlloc(c, p.amount);
  }
  if (/(半分|倍|もっと(多|少))/.test(n) && mem.amount && mem.focus && mem.topic === 'sim') return stockSim(c, mem.focus, Math.round(mem.amount * (/半分/.test(n) ? 0.5 : /倍/.test(n) ? 2 : /多/.test(n) ? 1.5 : 0.7)));
  if (/(目指|億り人|達成する(に|ため))/.test(n) && /(資産|億|お金|万)/.test(n)) return pfGoal(c, p.amount ?? 100_000_000);
  if ((p.years !== undefined || f.forecast) && /(資産|いくら|貯ま|お金)/.test(n) && !firmish && !f.dWorld) return pfForecast(c, p.years ?? 1);

  // 会社経営
  const onFirm = scr.kind === 'firm' || scr.kind === 'firmNew';
  if (firmish || (onFirm && !stockish && !f.dWorld && !f.dCareer && (f.todo || f.should || f.why || f.evalq || short))) {
    if (/(起業|会社を(作|つく|設立|立ち上)|事業を(立ち上|始め|はじめ))/.test(n) && !playerFirms(g).length) return { topic: 'firm', blocks: [tx(kbById('firm')!.a, true), li('始める前に決めること', ['業種：拠点の費用・粗利率・必要な人数・立ち上がりの日数が違います', '資本金：立ち上がるまでの赤字を賄える額にします', '持株比率：外部の出資を受けると資金は増えますが、支配権が弱まります', `いまの現金は ${man(c.sn.cash)} です。個人の生活費の半年分は残してください`])], actions: [nav('事業を立ち上げる', '/firm/new')], chips: ['上場するにはどうすればいい？', 'なぜ会社が赤字になるの？'] };
    if (closeQ && !/(倒産|破綻)/.test(n)) return firmClose(c);
    if (ipoQ) return firmTalk(c, f.proscons || /(意味|すべき|したほうが|した方が)/.test(n) ? 'ipoPros' : 'ipo');
    if (/(赤字|儲から|利益が出ない|黒字に)/.test(n)) return firmTalk(c, 'loss');
    if (/(従業員|社員|人員|人手|採用|雇)/.test(n)) return firmTalk(c, 'hire');
    if (/(新(しい|規)の?事業|多角化|海外進出|別の事業)/.test(n)) return firmTalk(c, 'newbiz');
    if (/(倒産|資金繰り|潰れ|つぶれ|資金不足|資金が(尽|足り)|破綻)/.test(n)) return firmTalk(c, 'survive');
    if (/(売上|利益|業績).{0,8}(増や|伸ば|上げ|改善|良く)/.test(n)) return firmTalk(c, 'grow');
    return firmTalk(c, 'next');
  }

  // 世界経済（銘柄の話でないとき）
  const onWorld = scr.kind === 'world' || scr.kind === 'country';
  if (!stockish || (f.dWorld && !textStocks.length && !f.pick && !/(銘柄|株を|株は)/.test(n))) {
    const cref = textCountry ?? (scr.kind === 'country' ? scr.ref : undefined) ?? (f.anaphor || f.deictic || (mem.focus?.k === 'country' && (f.why || /(詳しく|もっと)/.test(n))) ? pickRef(p, mem, ['country']) : undefined);
    if (/(為替|円安|円高|ドル高|ドル安|通貨)/.test(n) && (f.why || /(変動|動|上が|下が|影響)/.test(n))) return worldFx(c, cref);
    if (/(景気後退|リセッション|不況|不景気|恐慌|暴落).{0,12}(可能性|起き|来る|くる|確率|なる|入る|ある)/.test(n)) return worldRecession(c);
    if (/(どの国|どこの国|どこが|成長し(ている|てる)国|伸びている国|有望な国)/.test(n)) return worldGrow(c);
    if (cref && (f.dWorld || f.why || f.evalq || f.explain || short || onWorld)) return countryTalk(c, cref);
    if ((f.explain || f.whatif || f.why) && kb[0] && kb[0].score >= 1.6 && kb[0].e.cat !== 'ゲームの仕様') return kbOut(c, kb[0].e, kb.slice(1).filter((h) => h.score >= 2).map((h) => h.e));
    if (/(世界|各国|グローバル|海外)/.test(n) && f.dWorld || (onWorld && (f.why || f.evalq || f.todo || short))) return worldOverview(c);
    if (f.dWorld && kb[0] && kb[0].score >= 1.2 && !/(今|いま|現在|状況)/.test(n)) return kbOut(c, kb[0].e);
    if (f.dWorld && !f.dMoney) return /(世界)/.test(n) ? worldOverview(c) : legacy(c, 'economy');
  }

  // 資産管理・攻略（銘柄の名前がないとき）
  if (!textStocks.length && !textFund) {
    if (/(借金|ローン|負債|借入|返済|繰上)/.test(n) && !firmish) return meDebt(c);
    if (/(改善|反省|直すべき|悪い(ところ|点)|プレイ|振り返)/.test(n)) return meReview(c);
    if (/(初心者|はじめて|始め(たばかり|方)|何から|最初に)/.test(n)) return meBeginner(c);
  }
  // 株式・投資
  const follow = f.anaphor || f.deictic || f.listRef || f.buy || f.sell || /(詳しく|もっと|ほかに|他に)/.test(n);
  if (/(稼|儲け|もうけ|お?金持ち)/.test(n) && !stockish && !firmish) return legacy(c, 'rich');
  if (stockish || onStock || scr.kind === 'fund' || (mem.focus && STOCK_K.includes(mem.focus.k) && follow)) {
    if (textStocks.length >= 2) return stockCompare(c, textStocks, false);
    if ((f.listRef || f.compare) && !textStocks.length && mem.list && mem.list.filter((r) => STOCK_K.includes(r.k)).length >= 2) return stockCompare(c, mem.list.filter((r) => STOCK_K.includes(r.k)), f.listRef && !/(比較|比べ|違い)/.test(n));
    if (/(ポートフォリオ|保有(株|資産|銘柄)|持ち株|持っている株)/.test(n) && (f.evalq || /(見て|教えて|どう)/.test(n)) && !f.why) return pfEval(c);
    const sr = pickRef(p, mem, ['stock', 'lstock']);
    const fr = textFund ?? (scr.kind === 'fund' ? scr.ref : undefined);
    if (/配当.{0,10}(生活|暮ら|食べ|まかな|だけ)|不労所得|fire|経済的自立/.test(n)) return legacy(c, 'divlife');
    if (f.why && /(下|落|安|上|騰|高|動|変|含み損|マイナス)/.test(n)) return stockWhy(c, textStocks[0] ?? ((f.deictic || f.anaphor || scr.kind === 'stock' || scr.kind === 'lstock' || (mem.focus && mem.topic === 'stock')) ? sr : undefined));
    if (/(損切|ロスカット|利確|利益確定|手放|売(る|った|り|ろ|れ|却))/.test(n) && !f.pick) return stockCut(c, textStocks[0] ?? ((f.deictic || f.anaphor || scr.kind === 'stock' || !!mem.focus) ? pickRef(p, mem, ['stock']) : undefined));
    if (themeOf(n) || p.sector && f.pick || f.pick && !textStocks.length && !f.deictic && !f.anaphor) return fr && !f.pick ? fundView(c, fr) : stockPick(c);
    if (fr && !textStocks.length) return fundView(c, fr);
    if (sr && (textStocks.length || f.deictic || f.anaphor || f.buy || f.should || f.evalq || f.explain || (short && (onStock || follow)) || (onStock && (f.todo || f.why)))) return stockView(c, sr);
    if (f.buy && (f.should || /(何|どれ|どの)/.test(n))) return stockPick(c);
    if (/(ポートフォリオ|分散|配分|運用)/.test(n)) return f.explain && kb[0]?.score >= 1.6 ? kbOut(c, kb[0].e) : pfEval(c);
  }
  if (f.dPf && (f.evalq || f.should)) return pfEval(c);

  if (scr.kind === 'estate' && (f.todo || f.evalq || short) || f.dEstate && !f.explain) { const es = getRealEstate(g); return { topic: 'estate', blocks: [tx(es.count ? `保有している物件は${es.count}件、評価額は ${man(es.value)}、入居率は${pc(es.occupancy, 0)}です。毎月の手残り（家賃−経費−返済）は ${sy(es.cashflowMonthly)} です。` : 'いま保有している不動産はありません。', true), es.count ? { t: 'table', cols: ['項目', '月額'], rows: [{ cells: ['家賃収入', man(es.rentMonthly)] }, { cells: ['経費', `−${man(es.expenseMonthly)}`] }, { cells: ['ローン返済', `−${man(es.loanMonthly)}`] }, { cells: ['手残り', sy(es.cashflowMonthly)], tone: es.cashflowMonthly >= 0 ? 'pos' : 'neg' }] } : tx(kbById('estate')!.a), es.count && es.occupancy < 0.85 ? li('改善案', ['入居率が低めです。家賃の水準を下げる・広告を出す・リフォームで魅力を上げることを検討してください']) : null, note('不動産は売るのに時間がかかり、金利の上昇と空室で収支が悪化します。')], actions: [nav('不動産投資を見る', '/estate')], chips: ['借金を先に返済するべき？', '金利が上がるとどうなる？'] }; }
  if (f.dCareer || (scr.kind === 'career' && (f.todo || short))) return legacy(c, /(スキル|勉強|学習|講座|資格|学校|学)/.test(n) ? 'skill' : 'job');
  if (/(生活費|支出|出費|節約|家計|使いすぎ)/.test(n)) return legacy(c, 'cost');
  if (/(稼|儲け|もうけ|お?金持ち|資産を?(増や|ふや))/.test(n)) return legacy(c, 'rich');
  if (/(安全|健全|大丈夫|資産状況|診断)/.test(n) && f.dMoney) return legacy(c, 'safe');
  if (/(破産|破綻|お金が(尽|なくな))/.test(n)) return legacy(c, 'bankrupt');
  if (f.todo) {
    if (scr.kind === 'stock' || scr.kind === 'lstock') { const r = pickRef(p, mem, ['stock', 'lstock']); if (r) return stockView(c, r); }
    if (onWorld) return worldOverview(c);
    return meTodo(c);
  }
  // 知識ベース → 既存の相談 → 直前の対象の続き → 答えられない
  if (kb[0] && kb[0].score >= 1.8) return kbOut(c, kb[0].e, kb.slice(1).filter((h) => h.score >= 2).map((h) => h.e));
  const base = classify(p.raw, g.s.companies, mem.topic ? { intent: mem.topic } : undefined);
  if (base.intent !== 'unknown' && base.intent !== 'greet' && base.intent !== 'help' && base.intent !== 'stock' && base.intent !== 'lstock' && base.score >= 3) return legacy(c, base.intent, base.cid);
  if (mem.focus && (follow || ((f.why || f.evalq || f.should) && n.length <= 7))) {
    const r = mem.focus;
    if (r.k === 'stock' || r.k === 'lstock') return f.why ? stockWhy(c, r) : stockView(c, r);
    if (r.k === 'firm') return firmTalk(c, 'next');
    if (r.k === 'country') return countryTalk(c, r);
    if (r.k === 'fund') return fundView(c, r);
  }
  if (scr.ref && (f.deictic || (short && (f.should || f.evalq || f.why || f.todo)))) { const r = scr.ref; if (r.k === 'stock' || r.k === 'lstock') return stockView(c, r); if (r.k === 'firm') return firmTalk(c, 'next'); if (r.k === 'country') return countryTalk(c, r); if (r.k === 'fund') return fundView(c, r); }
  if (kb[0] && kb[0].score >= 1.3) return kbOut(c, kb[0].e);
  return unknownOut(c);
}

// ---------------------------------------------------------------- 仕上げ（回答の詳しさ・初心者向けの用語メモ）
const GLOSS: [RegExp, string][] = [
  [/PER/, 'PER：株価が1株あたり利益の何倍か。低いほど利益に対して割安'], [/PBR/, 'PBR：株価が1株あたり純資産の何倍か'], [/配当利回り/, '配当利回り：1年の配当÷株価'], [/営業利益/, '営業利益：売上から原価と経費を引いた、本業のもうけ'],
  [/評価損益|含み(損|益)/, '評価損益（含み損益）：いま売ったと仮定したときの損益。売るまでは確定しません'], [/構成比/, '構成比：その銘柄が投資全体に占める割合'], [/政策金利/, '政策金利：中央銀行が決める金利の目安。上がると借入の利息が増えます'],
  [/信託報酬/, '信託報酬：ファンドを持っている間、毎日少しずつ引かれる費用'], [/変動率/, '変動率：値動きの大きさ。大きいほど、増えることも減ることも大きい'], [/自己資本|純資産/, '純資産：資産から負債を引いた、返さなくてよいお金'],
];
function shape(blocks: ChatBlock[], req: ChatReq): ChatBlock[] {
  const maxList = req.detail === 'short' ? 3 : req.detail === 'long' ? 99 : 6, maxRows = req.detail === 'short' ? 4 : req.detail === 'long' ? 99 : 9;
  let bs = blocks.map((b) => (b.t === 'list' && b.items.length > maxList ? { ...b, items: b.items.slice(0, maxList) } : b.t === 'table' && b.rows.length > maxRows ? { ...b, rows: b.rows.slice(0, maxRows) } : b));
  if (req.detail === 'short') {
    const head = bs.filter((b) => b.t === 'text').slice(0, 1), body = bs.filter((b) => b.t !== 'text' && b.t !== 'note').slice(0, 2), notes = bs.filter((b) => b.t === 'note').slice(0, 1);
    bs = [...head, ...body, ...notes];
  }
  if (req.level === 'beginner') {
    const all = JSON.stringify(bs);
    const terms = GLOSS.filter(([re]) => re.test(all)).slice(0, 3).map((x) => x[1]);
    if (terms.length) bs.push({ t: 'list', h: '用語メモ', items: terms });
  }
  return bs;
}

/** 質問に答える（内蔵型）。ゲームの資産・株価・乱数は変えない。変わるのは、勧めた売買を追跡するための提案の記録だけ */
export function chatReply(g: Game, req: ChatReq): ChatReply {
  const adv = g.advisor;
  let p = parse(g, req.text, req.route);
  let mem = req.mem ?? { turns: 0 };
  // 聞き返しへの返事（例：「どの会社？」→ 会社名）なら、元の質問に対象を足してやり直す
  if (mem.pending && p.refs.length && p.n.length <= 24) { const first = p.refs[0]; p = parse(g, mem.pending.q, req.route); p.refs.unshift(first); mem = { ...mem, pending: undefined }; }
  const c: Ctx = { g, req, p, sn: adv.overview().sn, mem, rank: adv.rank, P: PERSONA_MAP[adv.st.persona] };
  let out: Out;
  try { out = route(c); } catch { out = { topic: 'error', unknown: true, blocks: [tx('回答を組み立てる途中で問題が起きました。ゲームのデータには影響していません。', true), tx('言い方を変えて、もう一度聞いてください。')], chips: CAN.slice(0, 3) }; }
  const blocks = shape(out.blocks.filter(Boolean) as ChatBlock[], req);
  const actions = (out.actions ?? []).filter(Boolean) as ChatAction[];
  const seen = new Set<string>();
  const acts = actions.filter((a) => { const k = `${a.k}:${a.label}`; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 5);
  return {
    blocks, actions: acts, chips: (out.chips ?? []).slice(0, 4), topic: out.topic, ...(out.unknown ? { unknown: true } : {}),
    mem: { topic: out.topic, focus: out.focus ?? mem.focus, list: out.list ?? mem.list, amount: out.amount ?? mem.amount, route: req.route, ...(out.pending ? { pending: out.pending } : {}), turns: (mem.turns ?? 0) + 1 },
  };
}
export { tierRank };
