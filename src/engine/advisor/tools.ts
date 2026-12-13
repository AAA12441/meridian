// アドバイザーがゲーム内の情報を読むための共通の窓口（v25）。
// ・ゲームのデータを複製して持たない。呼ばれたときに、いまの状態から必要な分だけを読む
// ・読むだけ（状態を変えない・乱数を使わない）。画面に公表されている情報だけを返す
//   （株価の内部の傾き alpha・需給 flow・未消化の材料 pendingShock・未発生のイベント・乱数の種は返さない）
// ・内蔵エンジンも、ブラウザ内AI・外部AIも、同じ関数を使う（外部AIには TOOL_DEFS を道具の一覧として渡す）
import type { Game } from '../game';
import type { Company } from '../types';
import { SECTOR_MAP, CYCLES, RANKS } from '../data';
import { dayChange, isHome } from '../market';
import { divMetrics } from '../dividends';
import { LEDGER_CAT_NAME, type LedgerCat } from '../ledger';
import { FUND_DEFS, FUND_MAP, type FundId } from '../funds/defs';
import { allStockRows, type StockRow } from '../lco/view';
import { WORLD_MAP, isoOf } from '../wx/world/registry';
import { PHASE_NAME } from '../wx/model';
import type { CountryView } from '../wx/world/lite';
import { newsImpact } from '../newsImpact';
import { balance, metrics as firmMetrics, needStaff, opInc } from '../firm/model';
import { FIRM_IND } from '../firm/industries';
import { analyzeFirm, LIFE_NAME, PRI_NAME } from '../firm/assist';
import { ipoCriteria } from '../firm/ipo';
import { liquidationQuote } from '../firm/liquidquote';
import type { Firm } from '../firm/types';
import { takeSnap, type Snap } from './snapshot';
import { bankRisk, findings, health } from './analyze';
import { BASE_RET, OPT_ADD, PES_SUB } from './project';
import { TIER_MAP } from './defs';
import { isOpen } from './trade';
import { searchKb, screenHelp } from './kb';
import { followOns, ipoCandidates, portfolioReview, rankDeals, riskAlerts, scoreVenture, valuationCheck } from '../vc/advice';
import { SEC as VSEC, STAGES as VSTAGES } from '../vc/data';

const r1 = (v: number) => Math.round(v * 10) / 10;
const r2 = (v: number) => Math.round(v * 100) / 100;
const r4 = (v: number) => Math.round(v * 10000) / 10000;
const R = Math.round;

// ---------------------------------------------------------------- 対象を探す
const norm = (q: string) => q.normalize('NFKC').toLowerCase().replace(/[\s　]/g, '');
/** 国の呼び名（よく使われる別名 → ISO） */
const COUNTRY_ALIAS: Record<string, string> = {
  米国: 'US', アメリカ: 'US', usa: 'US', 日本: 'JP', 国内: 'JP', 英国: 'GB', イギリス: 'GB', 中国: 'CN', 韓国: 'KR', ドイツ: 'DE', フランス: 'FR', インド: 'IN', ロシア: 'RU', ブラジル: 'BR',
  豪州: 'AU', オーストラリア: 'AU', カナダ: 'CA', 台湾: 'TW', シンガポール: 'SG', ベトナム: 'VN', インドネシア: 'ID', スイス: 'CH', オランダ: 'NL', メキシコ: 'MX', サウジ: 'SA', 南アフリカ: 'ZA',
};
/** 質問の中の国・地域（ISO）。長い名前を優先 */
export function findCountries(q: string): string[] {
  const n = q.normalize('NFKC');
  const hit: { iso: string; at: number; len: number }[] = [];
  for (const [a, iso] of Object.entries(COUNTRY_ALIAS)) { const at = n.toLowerCase().indexOf(a); if (at >= 0) hit.push({ iso, at, len: a.length }); }
  for (const d of Object.values(WORLD_MAP)) { if (d.name.length < 2) continue; const at = n.indexOf(d.name); if (at >= 0) hit.push({ iso: d.iso, at, len: d.name.length }); }
  hit.sort((a, b) => a.at - b.at || b.len - a.len);
  const out: string[] = [];
  for (const h of hit) if (!out.includes(h.iso)) out.push(h.iso);
  return out;
}
/** 質問に出てきた企業（詳しい銘柄）。複数あれば出てきた順。社名は2文字以上、ティッカーは3文字以上の一致 */
export function findCompanies(q: string, companies: Company[]): Company[] {
  const n = q.normalize('NFKC'), up = n.toUpperCase();
  const hit: { c: Company; at: number; len: number }[] = [];
  for (const c of companies) {
    if (c.status === 'delisted') continue;
    let at = c.name.length >= 2 ? n.indexOf(c.name) : -1, len = c.name.length;
    if (at < 0 && c.ticker.length >= 3) { const tk = c.ticker.toUpperCase().replace(/[^A-Z0-9]/g, ''); const m = tk ? new RegExp(`(^|[^A-Z0-9])${tk}([^A-Z0-9]|$)`).exec(up) : null; if (m) { at = m.index; len = tk.length; } }
    if (at >= 0) hit.push({ c, at, len });
  }
  // 「東京電力」と「東京」のように重なるときは長い名前を残す
  hit.sort((a, b) => b.len - a.len);
  const keep: typeof hit = [];
  for (const h of hit) if (!keep.some((k) => h.at >= k.at && h.at < k.at + k.len && k.c.name.includes(h.c.name) && k.c !== h.c)) keep.push(h);
  return keep.sort((a, b) => a.at - b.at).map((h) => h.c);
}
export function findFunds(q: string): FundId[] {
  const n = norm(q);
  return FUND_DEFS.filter((d) => n.includes(norm(d.name)) || (d.short && d.short.length >= 4 && n.includes(norm(d.short))) || (d.ticker.length >= 3 && new RegExp(`(^|[^a-z0-9])${d.ticker.toLowerCase()}([^a-z0-9]|$)`).test(n))).map((d) => d.id);
}
export function findFirms(q: string, g: Game): Firm[] {
  const n = q.normalize('NFKC');
  return (g.firm?.st.firms ?? []).filter((f) => f.name.length >= 2 && n.includes(f.name));
}
/** id・ティッカー・社名から銘柄を1つ探す（詳しい銘柄 → 標準銘柄の順） */
export function resolveStock(g: Game, query: string): { c?: Company; row?: StockRow } {
  const q = String(query ?? '').trim();
  if (!q) return {};
  const byId = g.company(q);
  if (byId && byId.status !== 'delisted') return { c: byId };
  const rows = allStockRows(g.s, (c) => g.fxOf(c));
  const lm = /^L(\d+)$/.exec(q);
  if (lm) { const row = rows.find((r) => r.kind === 'l' && r.i === Number(lm[1])); if (row) return { row }; }
  const cs = findCompanies(q, g.s.companies);
  if (cs[0]) return { c: cs[0] };
  const n = q.normalize('NFKC'), up = n.toUpperCase();
  let best: StockRow | undefined, len = 0;
  for (const r of rows) {
    if (r.kind !== 'l') continue;
    if (r.name.length >= 3 && n.includes(r.name) && r.name.length > len) { best = r; len = r.name.length; continue; }
    const head = r.name.split(' ')[0];
    if (head.length >= 5 && n.includes(head) && head.length > len) { best = r; len = head.length; continue; }
    if (r.ticker.length >= 3 && new RegExp(`(^|[^A-Z0-9])${r.ticker.toUpperCase()}([^A-Z0-9]|$)`).test(up) && r.ticker.length > len) { best = r; len = r.ticker.length; }
  }
  return best ? { row: best } : {};
}

// ---------------------------------------------------------------- 値動き（公開されている日足だけ）
export const closes = (c: Company, n: number): number[] => { const k = c.candles.slice(-n).map((x) => x.c); if (!k.length || k[k.length - 1] !== c.price) k.push(c.price); return k; };
export function chgOver(c: Company, n: number): number | null { const k = c.candles; const b = k.length > n ? k[k.length - 1 - n].c : null; return b && b > 0 ? c.price / b - 1 : null; }
/** 過去の日足から求めた年率の変動率（将来の値動きの保証ではない） */
export function histVol(c: Company, n = 60): number | null {
  const k = c.candles.slice(-n - 1).map((x) => x.c);
  if (k.length < 12) return null;
  const rs: number[] = [];
  for (let i = 1; i < k.length; i++) if (k[i - 1] > 0 && k[i] > 0) rs.push(Math.log(k[i] / k[i - 1]));
  const m = rs.reduce((a, x) => a + x, 0) / rs.length;
  const v = rs.reduce((a, x) => a + (x - m) * (x - m), 0) / Math.max(1, rs.length - 1);
  return Math.sqrt(v * 240);
}
const ago = (g: Game, d: number) => (g.day - d <= 0 ? '今日' : `${g.day - d}日前`);

// ---------------------------------------------------------------- 道具
export interface ToolEnv { route?: string }

/** プレイヤーの概要（資産・収支・仕事・契約） */
export function getPlayerProfile(g: Game, sn: Snap = takeSnap(g)) {
  const h = health(sn), risk = bankRisk(sn);
  const rk = RANKS[g.s.rankIndex], next = RANKS[g.s.rankIndex + 1];
  return {
    day: sn.day, year: Math.floor(sn.day / 240) + 1,
    netWorth: R(sn.total), cash: R(sn.cash), reservedCash: R(sn.reserved), debt: R(sn.debt),
    assets: { stocks: R(sn.stock), funds: R(sn.fund), bondsGold: R(sn.safe), realEstate: R(sn.estate), business: R(sn.biz) },
    monthly: { income: R(sn.income.total), expense: R(sn.expense.total), saving: R(sn.saving), salary: R(sn.income.salary), dividend: R(sn.income.dividend), living: R(sn.expense.living), loan: R(sn.expense.loan) },
    change: { m1: sn.chg20 === null ? null : r4(sn.chg20), y1: sn.chg240 === null ? null : r4(sn.chg240), peak: R(sn.peak) },
    health: { score: h.score, grade: h.grade, label: h.label }, bankruptRisk: risk.label,
    cashMonths: sn.fundMonths === null ? null : r1(sn.fundMonths),
    rank: rk.name, nextRank: next ? { name: next.name, need: R(next.min - sn.total) } : null,
    job: sn.job ? { name: sn.job.name, employer: sn.job.employer, monthlyPay: R(sn.job.pay) } : null,
    advisorTier: g.advisor.aiOn ? `AIアドバイザー（全機能）・契約ランク ${TIER_MAP[g.advisor.st.tier].name}` : TIER_MAP[g.advisor.st.tier].name, startCash: g.s.startCash ?? 1_000_000,
  };
}

/** 保有している株式・投資信託 */
export function getPortfolio(g: Game, sn: Snap = takeSnap(g), limit = 20) {
  return {
    stockValue: R(sn.stock), fundValue: R(sn.fund), unrealized: R(sn.unrealized), cash: R(sn.cash),
    positions: sn.pos.slice(0, limit).map((p) => ({
      id: p.c.id, name: p.c.name, ticker: p.c.ticker, sector: SECTOR_MAP[p.c.sector].name, shares: p.shares, avgCost: r1(p.cost / Math.max(1, p.shares)), price: r1(p.c.price),
      value: R(p.value), pl: R(p.pl), plPct: r4(p.plPct), weight: r4(p.w), chg1d: r4(p.day), chg20d: p.m20 === null ? null : r4(p.m20), yield: r4(p.yld), risk: p.c.risk, health: p.c.health, status: p.c.status,
    })),
    funds: sn.funds.map((f) => ({ id: f.id, name: f.name, value: R(f.value), pl: R(f.pl), weight: r4(f.w) })),
    sectors: sn.sectorW.map((x) => ({ name: x.name, weight: r4(x.w) })),
    topWeight: r4(sn.topW), foreignWeight: r4(sn.foreignW), indexFundWeight: r4(sn.indexFundW),
    dividend: { annual: R(sn.div.annual), monthly: R(sn.div.monthly), yieldOnCost: r4(sn.div.yoc) },
    orders: g.s.orders.length,
  };
}

export interface StockInfo {
  kind: 'stock' | 'lstock'; id: string; name: string; ticker: string; sector: string; country: string; path: string;
  price: number; chg1d: number; chg20d: number | null; chg60d: number | null; marketCap: number;
  per: number | null; pbr: number | null; yield: number; growth: number; margin: number; revenue: number; health: number; risk: number | null;
  status: string; vol: number | null; earningsIn: number | null;
  held: { shares: number; avgCost: number; value: number; pl: number; plPct: number; weight: number } | null;
}
function infoOf(g: Game, c: Company): StockInfo {
  const m = divMetrics(c, g.fxOf(c)), h = g.s.holdings[c.id];
  const base = g.stockValue() + g.funds.assets();
  const iso = c.iso ?? isoOf(c.cty ?? 'mizuho');
  const ein = c.earningsDay - g.day;
  return {
    kind: 'stock', id: c.id, name: c.name, ticker: c.ticker, sector: SECTOR_MAP[c.sector].name, country: WORLD_MAP[iso]?.name ?? '日本', path: `/stock/${c.id}`,
    price: r1(c.price), chg1d: r4(dayChange(c)), chg20d: chgOver(c, 20), chg60d: chgOver(c, 60), marketCap: R(c.price * c.shares),
    per: m.per === null ? null : r1(m.per), pbr: m.pbr === null ? null : r2(m.pbr), yield: r4(m.yld), growth: r4(c.growth), margin: r4(c.margin), revenue: R(c.revenue), health: c.health, risk: c.risk,
    status: c.status === 'distressed' ? '経営危機' : c.action ? '買収・統合の手続き中' : '上場', vol: histVol(c), earningsIn: ein >= 0 && ein <= 60 ? ein : null,
    held: h && h.shares > 0 ? { shares: h.shares, avgCost: r1(h.cost / h.shares), value: R(h.shares * c.price), pl: R(h.shares * c.price - h.cost), plPct: r4(h.cost > 0 ? (h.shares * c.price) / h.cost - 1 : 0), weight: r4(base > 0 ? (h.shares * c.price) / base : 0) } : null,
  };
}
function infoOfRow(r: StockRow): StockInfo {
  return {
    kind: 'lstock', id: r.id, name: r.name, ticker: r.ticker, sector: r.subName, country: WORLD_MAP[r.iso]?.name ?? r.iso, path: `/lstock/${r.i}`,
    price: r1(r.price), chg1d: r4(r.chg), chg20d: null, chg60d: null, marketCap: R(r.cap), per: r.per === null ? null : r1(r.per), pbr: r.pbr === null ? null : r2(r.pbr), yield: r4(r.yld), growth: r4(r.g), margin: r4(r.m), revenue: R(r.rev),
    health: r.health, risk: null, status: r.distressed ? '経営危機' : '上場', vol: null, earningsIn: null, held: null,
  };
}
/** 銘柄の詳細（株価・指標・保有状況）。見つからなければ null（存在しない銘柄を作らない） */
export function getStockDetails(g: Game, query: string): StockInfo | null {
  const { c, row } = resolveStock(g, query);
  return c ? infoOf(g, c) : row ? infoOfRow(row) : null;
}
/** 企業の財務（売上・利益・現金・負債・配当） */
export function getCompanyFinancials(g: Game, query: string) {
  const { c, row } = resolveStock(g, query);
  if (c) {
    const m = divMetrics(c, g.fxOf(c));
    return {
      name: c.name, ticker: c.ticker, revenue: R(c.revenue), operatingProfit: R(c.revenue * c.margin), operatingMargin: r4(c.margin), revenueGrowth: r4(c.growth), lastEps: r2(c.lastEps),
      cash: c.cash === undefined ? null : R(c.cash), debt: c.debt === undefined ? null : R(c.debt), equity: c.equity === undefined ? null : R(c.equity), roe: m.roe === null ? null : r4(m.roe),
      dps: c.dv ? r2(c.dv.dps) : 0, dividendYield: r4(m.yld), payout: m.payout === null ? null : r4(m.payout), dividendStreakYears: c.dv?.streak ?? 0, dividendSafetyEst: R(m.safety), health: c.health,
      recentActions: (c.acts ?? []).slice(-3).map((a) => ({ ago: ago(g, a.d), text: a.t })),
    };
  }
  if (row) return { name: row.name, ticker: row.ticker, revenue: R(row.rev), operatingProfit: R(row.rev * row.m), operatingMargin: r4(row.m), revenueGrowth: r4(row.g), roe: row.roe === null ? null : r4(row.roe), dividendYield: r4(row.yld), health: row.health, rating: row.rating };
  return null;
}

/** 国内の株式市場の概要 */
export function getMarketOverview(g: Game, sn: Snap = takeSnap(g)) {
  const listed = g.s.companies.filter((c) => c.status === 'listed' && isHome(c));
  const mv = listed.map((c) => ({ id: c.id, name: c.name, ticker: c.ticker, chg: r4(dayChange(c)) })).sort((a, b) => b.chg - a.chg);
  return {
    index: { d1: sn.idx.d1 === null ? null : r4(sn.idx.d1), d5: sn.idx.d5 === null ? null : r4(sn.idx.d5), d20: sn.idx.d20 === null ? null : r4(sn.idx.d20) },
    cycle: { name: sn.cycle.name, tone: sn.cycle.tone, days: sn.cycle.days }, policyRate: r2(sn.rate), yield10y: r2(g.bondYield(10)),
    sectors: sn.sectorTrend.map((x) => ({ name: x.name, chg20d: r4(x.m20) })),
    gainers: mv.slice(0, 5), losers: mv.slice(-5).reverse(), listed: listed.length,
  };
}

const viewOut = (v: CountryView) => ({
  iso: v.iso, name: v.def.name, capital: v.def.capital, currency: v.def.ccy.name, path: `/world/n/${v.iso}`,
  growth: r1(v.growth), inflation: r1(v.infl), unemployment: r1(v.unemp), policyRate: r2(v.rate), govDebtPctGdp: R(v.debt), gdpBnUsd: R(v.gdpUsd), gdpPerCapitaUsd: R(v.gdpPc), populationM: r1(v.pop),
  yenPerUnit: v.fxYen >= 1 ? r2(v.fxYen) : r4(v.fxYen), stockYtdPct: v.stk > 0 ? r1(v.stkYtd) : null, phase: PHASE_NAME[v.phase], estimated: v.def.q !== 'A',
});
/** 世界経済の概要（成長の速い国・遅い国・景気の局面・進行中の出来事） */
export function getWorldEconomy(g: Game, limit = 6) {
  const vs = g.wx.viewsCached();
  const big = vs.filter((v) => v.gdpUsd >= 300).sort((a, b) => b.growth - a.growth);
  const wgdp = vs.reduce((a, v) => a + v.gdpUsd, 0);
  const wg = wgdp > 0 ? vs.reduce((a, v) => a + v.growth * v.gdpUsd, 0) / wgdp : 0;
  const phases: Record<string, number> = {};
  for (const v of vs) phases[PHASE_NAME[v.phase]] = (phases[PHASE_NAME[v.phase]] ?? 0) + 1;
  const hot = vs.filter((v) => v.gdpUsd >= 100 && v.infl >= 8).sort((a, b) => b.infl - a.infl).slice(0, 4);
  const events = (g.s.wx?.events ?? []).filter((e) => !e.ended && e.importance >= 2).slice(0, 6).map((e) => ({ name: e.name, cause: e.cause, effect: e.dir > 0 ? '追い風' : '逆風', importance: e.importance, ago: ago(g, e.day) }));
  const home = vs.find((v) => v.iso === 'JP');
  return {
    worldGrowth: r1(wg), countries: vs.length, phases,
    fastest: big.slice(0, limit).map(viewOut), slowest: big.slice(-limit).reverse().map(viewOut), highInflation: hot.map(viewOut),
    home: home ? viewOut(home) : null, events,
  };
}
/** 1つの国・地域の経済（ISO・国名・通称のどれでも） */
export function getCountryEconomy(g: Game, country: string) {
  const q = String(country ?? '').trim();
  const iso = WORLD_MAP[q.toUpperCase()] ? q.toUpperCase() : WORLD_MAP[isoOf(q)] ? isoOf(q) : findCountries(q)[0];
  const v = iso ? g.wx.viewsCached().find((x) => x.iso === iso) : undefined;
  if (!v) return null;
  const c = v.detail ? g.s.wx?.countries.find((x) => x.id === v.detail) : undefined;
  const hist = c ? c.hist.slice(-8).map((p) => ({ growth: r1(p.g), inflation: r1(p.inf), rate: r2(p.rate), unemployment: r1(p.u) })) : [];
  const news = g.s.news.filter((n) => n.day >= g.day - 30 && ((v.detail && n.countries?.includes(v.detail)) || (n as { isos?: string[] }).isos?.includes(v.iso))).slice(0, 4).map((n) => ({ title: n.title, ago: ago(g, n.day), tone: n.tone }));
  const events = (g.s.wx?.events ?? []).filter((e) => !e.ended && v.detail && (e.country === v.detail || e.countries.includes(v.detail))).slice(0, 4).map((e) => ({ name: e.name, effect: e.dir > 0 ? '追い風' : '逆風' }));
  return { ...viewOut(v), tradeBalanceBnUsd: r1(v.tb), rating: v.def.rating, mainIndustries: v.def.inds.slice(0, 5), history: hist, news, events };
}

function firmOut(g: Game, f: Firm) {
  const sim = g.firm, m = firmMetrics(f), b = balance(f), need = needStaff(f);
  const last = f.months[f.months.length - 1];
  const burn = Math.max(0, -m.ebitda) / 12;
  return {
    id: f.id, name: f.name, industry: FIRM_IND[f.ind].name, path: `/firm/${f.id}`, foundedYearsAgo: r1((g.day - f.founded) / 240), state: f.state,
    revenue: R(m.rev), operatingProfit: R(m.op), netProfit: R(m.net), operatingMargin: r4(m.opMargin), laborCost: R(m.labor), fixedCost: last ? R(last.fixed * 12) : null, growth: r4(m.growth),
    lastMonth: last ? { revenue: R(last.rev), cogs: R(last.cogs), labor: R(last.labor), fixed: R(last.fixed), ads: R(last.ads), rd: R(last.rd), dep: R(last.dep), other: R(last.other), interest: R(last.intExp), operatingProfit: R(opInc(last)) } : null,
    cash: R(f.cash), unpaid: R(f.ap), debt: R(m.debt), equityRatio: r4(b.eqRatio), runwayMonths: burn > 0 ? r1(Math.max(0, f.cash) / burn) : null, lossMonths: f.lossMonths ?? 0,
    loans: f.loans.map((l) => ({ id: l.id, balance: R(l.bal), rate: r2(l.rate), guarantee: !!l.guarantee })),
    employees: f.emp, staffNeeded: R(need), morale: R(f.morale), quality: R(f.quality), brand: R(f.brand),
    segments: f.segs.map((s) => ({ name: FIRM_IND[s.ind].name, units: s.units, country: s.cty ? (WORLD_MAP[s.cty]?.name ?? s.cty) : '国内' })),
    listing: f.listing.status, rating: f.rating, value: R(f.value), playerCeo: f.playerCeo, playerSharePct: r4(sim.econPct(f)), votePct: r4(sim.votePct(f)),
    holders: f.holders.slice().sort((x, y) => y.shares - x.shares).slice(0, 5).map((h) => ({ name: h.name, pct: r4(h.shares / Math.max(1, f.shares)) })),
    pending: f.approvals.length + f.decisions.length, stage: sim.stage(f),
  };
}
export type FirmInfo = ReturnType<typeof firmOut>;
/** プレイヤーが関わっている会社（経営中のもの） */
export function playerFirms(g: Game): Firm[] {
  const sim = g.firm;
  return sim ? sim.active().filter((f) => sim.playerShares(f) > 0 || sim.votePct(f) > 0.5 || f.playerCeo) : [];
}
/** 会社の状況（id を省くと経営中のすべて） */
export function getBusinessStatus(g: Game, firmId?: string) {
  const fs = playerFirms(g).filter((f) => !firmId || f.id === firmId || f.name === firmId);
  return { count: fs.length, firms: fs.map((f) => firmOut(g, f)) };
}
/** 会社の診断と次の一手（経営アシストと同じ計算） */
export function analyzeBusiness(g: Game, firmId?: string) {
  const f = playerFirms(g).find((x) => !firmId || x.id === firmId || x.name === firmId);
  if (!f) return null;
  const sec = FIRM_IND[f.segs[0]?.ind ?? f.ind]?.sector;
  const peers = g.s.companies.filter((c) => c.sector === sec && c.status === 'listed' && !c.pf).map((c) => c.margin).filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  const an = analyzeFirm(g.firm, f, { peer: peers.length >= 3 ? { margin: peers[Math.floor(peers.length / 2)], n: peers.length } : null });
  const seg = f.listing.status === 'private' ? ipoCriteria(g.firm, f, 'growth') : null;
  return {
    firm: firmOut(g, f), life: LIFE_NAME[an.life], lifeWhy: an.lifeWhy, overall: an.overall, score: an.total, headline: an.headline,
    diagnosis: an.diag.map((d) => ({ name: d.name, score: d.score, reason: d.reason, fix: d.fix })),
    actions: an.actions.slice(0, 6).map((a) => ({ priority: PRI_NAME[a.pri], title: a.title, why: a.why, effect: a.effect, cost: a.cost, risk: a.risk, confidence: a.conf, path: `/firm/${f.id}${a.tab === 'ov' ? '' : `/${a.tab}`}`, dir: a.dir })),
    ipo: seg ? { market: 'グロース市場', pass: seg.pass, items: seg.items.map((x) => ({ label: x.label, ok: x.ok, value: x.value, need: x.need })) } : null,
  };
}

/** 会社を清算（解散）した場合の見積もり（読み取りだけ。清算はしない） */
export function getLiquidationEstimate(g: Game, firmId?: string) {
  const f = playerFirms(g).find((x) => !firmId || x.id === firmId || x.name === firmId);
  if (!f) return null;
  const q = liquidationQuote(g.firm, f);
  return {
    firm: { id: f.id, name: f.name }, recovery: Math.round(q.recovery), payables: Math.round(q.payAp), debtRepaid: Math.round(q.payDebt), debt: Math.round(q.debt), repayRatio: q.repayRatio,
    residual: Math.round(q.residual), playerPct: q.myPct, playerReceives: q.myGets, personalGuarantee: q.guaranteePay, playerNet: q.myNet,
    valueNow: Math.round(q.myValueNow), invested: Math.round(q.myCost), assets: q.assets.map((a) => ({ name: a.name, book: Math.round(a.book), recovered: Math.round(a.value) })),
    effects: q.effects, vote: q.vote.note, blocked: q.block ?? null, path: `/firm/${f.id}/fund`,
  };
}

/** 最近のニュース（新しい順）。query は題名・本文・関係する企業名の一致 */
export function getRecentNews(g: Game, o: { days?: number; limit?: number; query?: string; minImportance?: number } = {}) {
  const days = Math.max(1, Math.min(60, o.days ?? 10)), lim = Math.max(1, Math.min(20, o.limit ?? 6));
  const q = o.query ? o.query.normalize('NFKC') : '';
  const cs = q ? findCompanies(q, g.s.companies).map((c) => c.id) : [];
  const held = new Set(Object.entries(g.s.holdings).filter(([, h]) => h.shares > 0).map(([id]) => id));
  const out = [];
  for (const n of g.s.news) {
    if (n.day < g.day - days) break;
    if (n.importance < (o.minImportance ?? 1)) continue;
    if (q && !(n.title.includes(q) || n.body.includes(q) || n.companies.some((id) => cs.includes(id)))) continue;
    const im = newsImpact(n, (id) => g.company(id)?.ticker);
    out.push({ id: n.id, title: n.title, body: n.body.slice(0, 140), ago: ago(g, n.day), tone: n.tone, importance: n.importance, impact: im?.text ?? null, mine: n.companies.some((id) => held.has(id)), companies: n.companies.slice(0, 3).map((id) => g.company(id)?.name).filter(Boolean) });
    if (out.length >= lim) break;
  }
  return out;
}

/** 過去の行動（株の売買と入出金の履歴・成績の集計） */
export function getTransactionHistory(g: Game, o: { limit?: number; category?: string } = {}) {
  const lim = Math.max(1, Math.min(40, o.limit ?? 12)), st = g.s.stats;
  const cat = o.category as LedgerCat | undefined;
  const byCat: Record<string, number> = {};
  for (const e of g.s.ledger ?? []) if (e.day > g.day - 20) byCat[LEDGER_CAT_NAME[e.cat]] = (byCat[LEDGER_CAT_NAME[e.cat]] ?? 0) + e.amount;
  return {
    trades: g.s.trades.slice(0, lim).map((t) => ({ ago: ago(g, t.day), name: g.company(t.companyId)?.name ?? t.ticker, ticker: t.ticker, side: t.side === 'buy' ? '買い' : '売り', qty: t.qty, price: r1(t.price), realized: t.realized === undefined ? null : R(t.realized) })),
    ledger: (g.s.ledger ?? []).filter((e) => !cat || e.cat === cat).slice(0, lim).map((e) => ({ ago: ago(g, e.day), category: LEDGER_CAT_NAME[e.cat], label: e.label, amount: e.amount })),
    last20DaysByCategory: byCat,
    stats: { closedTrades: st.tradesClosed, wonTrades: st.tradesWon, winRate: st.tradesClosed ? r4(st.tradesWon / st.tradesClosed) : null, realizedStock: R(st.realizedStock), dividends: R(st.dividends), fees: R(st.fees), bestTrade: R(st.bestTrade), worstTrade: R(st.worstTrade), maxDrawdown: r4(st.maxDrawdown), casinoNet: R(st.casinoNet), casinoRounds: st.casinoRounds, bankruptcies: st.bankruptcies },
  };
}

/** いま開いている画面と、その画面に出ている対象 */
export function getCurrentScreen(g: Game, route = '/') {
  const p = route.split('/').filter(Boolean);
  const help = screenHelp(route);
  let subject: { kind: string; id: string; name: string } | null = null;
  if (p[0] === 'stock' && p[1]) { const c = g.company(p[1]); if (c) subject = { kind: 'stock', id: c.id, name: c.name }; }
  else if (p[0] === 'lstock' && p[1]) { const r = resolveStock(g, `L${p[1]}`).row; if (r) subject = { kind: 'lstock', id: r.id, name: r.name }; }
  else if (p[0] === 'fund' && p[1] && FUND_MAP[p[1] as FundId]) subject = { kind: 'fund', id: p[1], name: FUND_MAP[p[1] as FundId].name };
  else if (p[0] === 'firm' && p[1] && p[1] !== 'new') { const f = g.firm?.firm(p[1]); if (f) subject = { kind: 'firm', id: f.id, name: f.name }; }
  else if (p[0] === 'world' && (p[1] === 'n' || p[1] === 'country') && p[2]) { const iso = isoOf(p[2]).toUpperCase(); const d = WORLD_MAP[iso] ?? WORLD_MAP[isoOf(p[2])]; if (d) subject = { kind: 'country', id: d.iso, name: d.name }; }
  return { route, title: help.title, about: help.about, howToRead: help.points, subject };
}

export const searchGameKnowledge = (query: string, limit = 3) => searchKb(query, limit).map((h) => ({ title: h.e.t, category: h.e.cat, text: h.e.a, related: h.e.rel ?? [], score: r2(h.score) }));

/** 積立・複利の計算（年率は前提として受け取る。結果を保証しない） */
export function calculateInvestmentReturn(o: { amount: number; annualPct: number; years: number; monthly?: number }) {
  const start = Math.max(0, Number(o.amount) || 0), mo = Math.max(0, Number(o.monthly) || 0), yrs = Math.max(0, Math.min(60, Number(o.years) || 0)), r = (Number(o.annualPct) || 0) / 100;
  const run = (rate: number) => { let v = start; const mr = Math.pow(1 + rate, 1 / 12) - 1; for (let i = 0; i < Math.round(yrs * 12); i++) v = v * (1 + mr) + mo; return R(v); };
  const paid = R(start + mo * Math.round(yrs * 12));
  return { paidIn: paid, final: run(r), gain: run(r) - paid, low: run(r - PES_SUB / 100), high: run(r + OPT_ADD / 100), note: '前提の利回りが続いた場合の計算です。実際の結果は上下します' };
}

export interface SimResult {
  ok: boolean; error?: string; name: string; id: string; kind: 'stock' | 'lstock' | 'fund'; price: number; qty: number; cost: number; fee: number; cashAfter: number; weightAfter: number;
  vol: number | null; dividendYear: number; scenarios: { label: string; pct: number; value: number; pl: number }[];
}
/** ある銘柄をある金額だけ買った場合の試算。手数料は実際の見積もり、値動きの幅は過去の日足の変動率から（将来を保証しない） */
export function simulateInvestment(g: Game, o: { query: string; amount: number }): SimResult | null {
  const { c, row } = resolveStock(g, o.query);
  const amount = Math.max(0, Number(o.amount) || 0);
  const fid = !c && !row ? (FUND_MAP[o.query as FundId] ? o.query : findFunds(o.query)[0]) : undefined;
  if (fid) {
    const d = FUND_MAP[fid as FundId], nav = g.funds.navNow(fid), amt = Math.floor(amount);
    const vol = 0.04 + d.risk * 0.035;
    const sc = (label: string, pct: number) => ({ label, pct: r4(pct), value: R(amt * (1 + pct)), pl: R(amt * pct) });
    return { ok: amt >= 100 && amt <= g.s.cash, error: amt < 100 ? '100円以上で指定してください' : amt > g.s.cash ? '現金が不足しています' : undefined, name: d.short || d.name, id: fid, kind: 'fund', price: r1(nav), qty: amt, cost: amt, fee: 0, cashAfter: R(g.s.cash - amt), weightAfter: 0, vol, dividendYear: 0,
      scenarios: [sc('悲観（1年）', BASE_RET / 100 - vol), sc('標準（1年）', BASE_RET / 100 - d.fee / 100), sc('楽観（1年）', BASE_RET / 100 + vol)] };
  }
  if (!c) {
    if (!row) return null;
    const qty = Math.floor(amount / row.price);
    return { ok: false, error: 'この銘柄は銘柄の画面を開くと売買できます', name: row.name, id: row.id, kind: 'lstock', price: r1(row.price), qty, cost: R(qty * row.price), fee: 0, cashAfter: R(g.s.cash - qty * row.price), weightAfter: 0, vol: null, dividendYear: R(qty * row.price * row.yld), scenarios: [] };
  }
  const qty = Math.max(0, g.maxBuyQty(c.id, amount));
  const q = qty > 0 ? g.quote(c.id, 'buy', qty) : null;
  const cost = q ? q.total : 0, fee = q ? q.fee : 0;
  const m = divMetrics(c, g.fxOf(c)), vol = histVol(c) ?? SECTOR_MAP[c.sector].vol * Math.sqrt(240);
  const base = g.stockValue() + g.funds.assets(), held = (g.s.holdings[c.id]?.shares ?? 0) * c.price;
  const val = qty * c.price;
  const sc = (label: string, pct: number) => ({ label, pct: r4(pct), value: R(val * (1 + pct)), pl: R(val * (1 + pct) + val * m.yld - cost) });
  const err = qty <= 0 ? 'この金額では1株も買えません' : cost > g.s.cash ? '現金が不足しています' : g.checkQty(c, 'buy', qty) ?? undefined;
  return { ok: !err, error: err, name: c.name, id: c.id, kind: 'stock', price: r1(c.price), qty, cost: R(cost), fee: R(fee), cashAfter: R(g.s.cash - cost), weightAfter: r4((held + val) / Math.max(1, base + val)), vol: r4(vol), dividendYear: R(val * m.yld),
    scenarios: [sc('悲観（1年・変動率1つ分の下げ）', -vol), sc('横ばい（1年）', 0), sc('楽観（1年・変動率1つ分の上げ）', vol)] };
}

/** ポートフォリオの評価（偏り・リスク・改善点） */
export function analyzePortfolio(g: Game, sn: Snap = takeSnap(g)) {
  const base = sn.stock + sn.fund;
  const fs = findings(sn).filter((f) => f.cat === 'diversify' || f.cat === 'invest' || f.cat === 'macro' || f.cat === 'income' || f.cat === 'cash');
  const wRisk = base > 0 ? sn.pos.reduce((a, p) => a + p.w * p.c.risk, 0) + sn.funds.reduce((a, f) => a + f.w * 2, 0) : 0;
  const conc = Math.min(100, R(sn.hhi * 180)), sector = R((sn.sectorW[0]?.w ?? 0) * 100), cashBuf = sn.fundMonths === null ? 50 : Math.max(0, Math.min(100, R(100 - sn.fundMonths / 6 * 100)));
  const level = (base <= 0 ? 1 : Math.max(1, Math.min(5, R((wRisk / 5 * 0.45 + conc / 100 * 0.3 + sector / 100 * 0.15 + cashBuf / 100 * 0.1) * 5 + 0.6)))) as 1 | 2 | 3 | 4 | 5;
  return {
    invested: R(base), unrealized: R(sn.unrealized), positions: sn.pos.length, funds: sn.funds.length, riskLevel: level, weightedRisk: r2(wRisk),
    concentration: conc, topHolding: sn.pos[0] ? { name: sn.pos[0].c.name, weight: r4(sn.topW) } : null, topSector: sn.sectorW[0] ? { name: sn.sectorW[0].name, weight: r4(sn.sectorW[0].w) } : null, cashBufferRisk: cashBuf,
    issues: fs.map((f) => ({ title: f.title, why: f.why, fix: f.fix, effect: f.effect })),
    stress: base > 0 ? { minus20: R(-base * 0.2), minus40: R(-base * 0.4) } : null,
  };
}

/** アドバイザーの提案の実績（採用・成功率・損益）。利益の出た提案も損失の出た提案も同じ基準で数える */
export function getAdviceRecord(g: Game) {
  const adv = g.advisor, pf = adv.perf(null), cur = adv.perf(adv.st.persona);
  const rows = adv.tp.props.filter((p) => !p.shadow).slice(0, 12).map((p) => {
    const c = p.t === 'stock' ? g.company(p.cid) : null;
    const px = p.end ?? (p.t === 'fund' ? (g.funds.fund(p.cid) ? g.funds.navNow(p.cid) : p.px0) : c?.price ?? p.px0);
    const done = p.exec.reduce((a, x) => a + x.qty, 0);
    const realized = p.exec.reduce((a, x) => a + (x.realized ?? 0), 0);
    const unreal = p.side === 'buy' ? p.exec.reduce((a, x) => a + (p.t === 'fund' ? (x.amt / x.px) * (px - x.px) : x.qty * (px - x.px) - x.fee), 0) : 0;
    const cost = p.exec.reduce((a, x) => a + x.amt, 0);
    return { id: p.id, ago: ago(g, p.d), name: p.name, action: p.side === 'buy' ? '買い' : p.side === 'sell' ? '売り' : '継続保有', fromChat: p.src === 'chat', reason: p.reasons[0] ?? '', priceThen: r1(p.px0), priceNow: r1(px), executedQty: done, executedPrice: p.exec[0] ? r1(p.exec[0].px) : null,
      realized: R(realized), unrealized: R(unreal), returnPct: p.side === 'buy' && cost > 0 ? r4(unreal / cost) : null, moveSince: r4(px / p.px0 - 1), open: isOpen(p), status: p.status };
  });
  return {
    proposals: pf.total, adopted: pf.adopted, evaluated: pf.evaluated, successRate: pf.winRate === null ? null : r4(pf.winRate), hypotheticalPl: R(pf.hypo),
    actual: { bought: R(pf.real.buy), realized: R(pf.real.realized), unrealized: R(pf.real.unrealized), dividends: R(pf.real.div), fees: R(pf.real.fee), total: R(pf.real.realized + pf.real.unrealized + pf.real.div), roi: pf.real.roi === null ? null : r4(pf.real.roi) },
    currentAdvisor: { proposals: cur.total, successRate: cur.winRate === null ? null : r4(cur.winRate) }, recent: rows,
    note: '成功率は、提案から1か月後に「従った場合 − 従わなかった場合」がプラスだった割合です。1か月たっていない提案は含みません',
  };
}

export function getCareer(g: Game, sn: Snap = takeSnap(g)) {
  return {
    job: sn.job, mode: sn.mode, unemployed: sn.unemployed, topSkills: sn.topSkills.map((s) => ({ name: s.name, level: s.lv })), certificates: g.career.st.certs.length, studying: sn.studying,
    openJobs: sn.ready.map((r) => ({ name: r.j.name, monthlyPay: R(r.pay), chance: r2(r.chance), path: `/career/listing/${r.l.id}` })),
    nextTargets: sn.aims.map((a) => ({ name: a.j.name, monthlyPay: a.j.pay, missing: a.blocks.slice(0, 2) })),
    courses: sn.courses.map((c) => ({ name: c.c.name, fee: R(c.fee), hours: c.hours, forJob: c.forJob ?? null })),
  };
}
export function getRealEstate(g: Game) {
  const es = g.estate.summary();
  return { ...es, loans: (g.s.estate?.loans ?? []).map((l) => ({ id: l.id, balance: R(l.balance), rate: r2(l.rate), payment: R(l.payment), overdue: R(l.overdue) })) };
}
export function getCasinoStats(g: Game, sn: Snap = takeSnap(g)) {
  const k = sn.casino;
  return { net: R(k.net), rounds: k.rounds, wins: k.wins, last20Days: R(k.all20), lotteryNet: R(k.lotteryNet), racingNet: R(k.racingNet), theoreticalLoss: R(k.expLoss), games: k.games.slice(0, 8).map((x) => ({ name: x.name, rounds: x.n, bet: R(x.bet), net: R(x.net), rtp: x.rtp })), note: 'どのゲームも還元率は100%未満で、毎回独立した抽選です。必ず勝てる方法はありません' };
}

// ---------------------------------------------------------------- 外部AI・ブラウザ内AI向けの道具の一覧
export interface ToolDef { name: string; description: string; input_schema: { type: 'object'; properties: Record<string, { type: string; description: string; enum?: string[] }>; required?: string[] } }
const T = (name: string, description: string, properties: ToolDef['input_schema']['properties'] = {}, required: string[] = []): ToolDef => ({ name, description, input_schema: { type: 'object', properties, required } });
export const TOOL_DEFS: ToolDef[] = [
  T('getPlayerProfile', 'プレイヤーの純資産・現金・負債・毎月の収支・仕事・資産健全度を返す'),
  T('getPortfolio', '保有している株式・投資信託（取得単価・評価損益・構成比・配当）を返す'),
  T('getStockDetails', '銘柄1つの株価・指標・保有状況を返す。存在しない銘柄は null', { query: { type: 'string', description: '企業id・ティッカー・社名' } }, ['query']),
  T('getCompanyFinancials', '上場企業1社の売上・利益・財務・配当を返す', { query: { type: 'string', description: '企業id・ティッカー・社名' } }, ['query']),
  T('getMarketOverview', '国内株式市場の概要（指数の騰落・景気の局面・政策金利・業種別の動き・値上がり/値下がり上位）'),
  T('getWorldEconomy', '世界経済の概要（成長の速い国・遅い国・景気の局面・進行中の出来事）'),
  T('getCountryEconomy', '1つの国・地域の成長率・物価・金利・失業率・為替などを返す', { country: { type: 'string', description: 'ISOコードまたは国名（例：US、ドイツ）' } }, ['country']),
  T('getBusinessStatus', 'プレイヤーが経営する会社の売上・利益・人件費・固定費・現金・借入・上場状況・株主構成', { firmId: { type: 'string', description: '会社のid（省略ですべて）' } }),
  T('analyzeBusiness', '会社の診断と次の一手（優先度・理由・効果・リスク）、上場条件の達成状況', { firmId: { type: 'string', description: '会社のid（省略で最初の1社）' } }),
  T('getLiquidationEstimate', '会社を清算（解散）した場合に、プレイヤーが受け取る額・返済・個人保証・失うものの見積もり（清算はしない）', { firmId: { type: 'string', description: '会社のid（省略で最初の1社）' } }),
  T('getRecentNews', '最近の経済ニュース（株価への影響の見込みつき）', { days: { type: 'number', description: '何日前まで（既定10）' }, query: { type: 'string', description: '題名・企業名での絞り込み' } }),
  T('getTransactionHistory', '過去の売買・入出金の履歴と、投資・娯楽の成績の集計', { limit: { type: 'number', description: '件数（既定12）' } }),
  T('getCurrentScreen', 'プレイヤーがいま開いている画面と、その画面に出ている対象（銘柄・会社・国）'),
  T('searchGameKnowledge', 'ゲームの仕様・操作方法と、経済・金融・経営・会計・投資の用語の知識ベースを検索する', { query: { type: 'string', description: '調べたい言葉・質問' } }, ['query']),
  T('calculateInvestmentReturn', '元本・毎月の積立・年利・年数から将来の金額を計算する', { amount: { type: 'number', description: '元本（円）' }, annualPct: { type: 'number', description: '年利（%）' }, years: { type: 'number', description: '年数' }, monthly: { type: 'number', description: '毎月の積立（円）' } }, ['amount', 'annualPct', 'years']),
  T('simulateInvestment', 'ある銘柄・ファンドをある金額だけ買った場合の株数・手数料・値動きの幅の試算', { query: { type: 'string', description: '企業id・ティッカー・社名・ファンド名' }, amount: { type: 'number', description: '金額（円）' } }, ['query', 'amount']),
  T('analyzePortfolio', 'ポートフォリオの偏り・リスクの水準・改善点・下落時の試算'),
  T('getCareer', '仕事・スキル・資格・応募できる求人'),
  T('getRealEstate', '保有不動産・家賃・ローン'),
  T('getCasinoStats', 'カジノ・宝くじ・競馬の利用状況と収支（予想や必勝法は返さない）'),
  T('getAdviceRecord', 'アドバイザーの過去の提案の実績（成功率・実現損益・含み損益）'),
  T('getVentureMarket', 'ベンチャー投資：資金調達中の会社の注目度ランキング・上場候補・資金調達の環境・自分の未上場株の分析と倒産リスクの警告（公開情報と調査の推定値だけ）', { query: { type: 'string', description: '会社名（省略で市場の概要）' } }),
  T('proposeAction', 'プレイヤーに操作を提案する（ボタンを出すだけ。実行はプレイヤーが確認画面で確定したときだけ）', {
    kind: { type: 'string', description: '操作の種類', enum: ['buy', 'sell', 'open'] }, query: { type: 'string', description: 'buy/sell：企業id・ティッカー・社名。open：開く画面のパス（例 /portfolio）' },
    qty: { type: 'number', description: 'buy/sell の株数' }, reason: { type: 'string', description: '提案する理由（短く）' },
  }, ['kind', 'query']),
];

/** 名前で道具を呼ぶ（外部AI・ブラウザ内AI用）。proposeAction は画面側で処理するので、ここでは内容を確かめて返すだけ */
export function callTool(g: Game, name: string, args: Record<string, unknown> = {}, env: ToolEnv = {}): unknown {
  const s = (k: string) => String(args[k] ?? ''), n = (k: string) => (args[k] === undefined ? undefined : Number(args[k]));
  switch (name) {
    case 'getPlayerProfile': return getPlayerProfile(g);
    case 'getPortfolio': return getPortfolio(g);
    case 'getStockDetails': return getStockDetails(g, s('query')) ?? { error: 'その銘柄はゲーム内に見つかりません' };
    case 'getCompanyFinancials': return getCompanyFinancials(g, s('query')) ?? { error: 'その企業はゲーム内に見つかりません' };
    case 'getMarketOverview': return getMarketOverview(g);
    case 'getWorldEconomy': return getWorldEconomy(g);
    case 'getCountryEconomy': return getCountryEconomy(g, s('country')) ?? { error: 'その国・地域は見つかりません' };
    case 'getBusinessStatus': return getBusinessStatus(g, args.firmId ? s('firmId') : undefined);
    case 'analyzeBusiness': return analyzeBusiness(g, args.firmId ? s('firmId') : undefined) ?? { error: '経営中の会社がありません' };
    case 'getLiquidationEstimate': return getLiquidationEstimate(g, args.firmId ? s('firmId') : undefined) ?? { error: '経営中の会社がありません' };
    case 'getRecentNews': return getRecentNews(g, { days: n('days'), query: args.query ? s('query') : undefined });
    case 'getTransactionHistory': return getTransactionHistory(g, { limit: n('limit') });
    case 'getCurrentScreen': return getCurrentScreen(g, env.route);
    case 'searchGameKnowledge': return searchGameKnowledge(s('query'));
    case 'calculateInvestmentReturn': return calculateInvestmentReturn({ amount: n('amount') ?? 0, annualPct: n('annualPct') ?? 0, years: n('years') ?? 0, monthly: n('monthly') });
    case 'simulateInvestment': return simulateInvestment(g, { query: s('query'), amount: n('amount') ?? 0 }) ?? { error: 'その銘柄はゲーム内に見つかりません' };
    case 'analyzePortfolio': return analyzePortfolio(g);
    case 'getCareer': return getCareer(g);
    case 'getRealEstate': return getRealEstate(g);
    case 'getCasinoStats': return getCasinoStats(g);
    case 'getAdviceRecord': return getAdviceRecord(g);
    case 'getVentureMarket': return getVentureMarket(g, args.query ? s('query') : undefined);
    case 'proposeAction': {
      if (s('kind') === 'open') return { ok: true, note: 'ボタンを表示しました' };
      const st = resolveStock(g, s('query'));
      if (!st.c) return { error: 'その銘柄は見つからないか、チャットから直接は売買できません' };
      return { ok: true, name: st.c.name, note: 'ボタンを表示しました。注文はプレイヤーが確認画面で確定したときだけ行われます' };
    }
    default: return { error: `道具「${name}」はありません` };
  }
}

// ---------------------------------------------------------------- v29：ベンチャー投資（公開情報と、プレイヤーが調査で得た推定値だけ）
export function getVentureMarket(g: Game, query?: string) {
  const vc = g.vc;
  if (!vc) return { error: 'ベンチャー投資のデータがありません' };
  const one = (v: import('../vc/types').Venture) => {
    const sc = scoreVenture(g, v), val = valuationCheck(g, v), p = vc.posOf(v.id, 'me');
    return {
      id: v.id, name: v.n, country: vc.countryName(v.iso), sector: VSEC[v.sec].name, stage: VSTAGES[v.st].name, status: v.status, business: v.desc, founded: v.born,
      estValue: R(v.mark), lastRound: v.rounds.length ? (({ st, kind, pre, amt }) => ({ stage: VSTAGES[st].name, kind, preMoney: R(pre), amount: R(amt) }))(v.rounds[v.rounds.length - 1]) : null,
      openRound: v.r ? { stage: VSTAGES[v.r.st].name, preMoney: R(v.r.pre), amount: R(v.r.amt), closesInDays: v.r.close - g.day } : null,
      revenue: R(v.rev), revGrowth1y: vc.revGrowth(v), runwayMonthsEst: vc.runwayEst(v), fame: v.a.fame, researched: vc.research(v.id)?.est ?? null, researchFlags: vc.research(v.id)?.flags ?? [],
      score: sc.score, risk: sc.risk, good: sc.good, bad: sc.bad, valuation: val, recentEvents: v.ev.slice(0, 5).map((e) => e.t),
      mine: p ? { shares: p.sh, ownership: r4(vc.pct(p)), cost: R(p.cost), estValue: R(vc.posValue(p)) } : null,
    };
  };
  if (query) {
    const q = norm(query);
    const v = vc.st.cos.find((x) => norm(x.n) === q || x.id === query) ?? vc.st.cos.find((x) => norm(x.n).includes(q));
    return v ? one(v) : { error: 'そのベンチャー企業は見つかりません' };
  }
  const cl = vc.climate();
  const pf = portfolioReview(g);
  return {
    climate: { fundingEase: r2(cl.fund), valuationLevel: r2(cl.val), ipoWindow: r2(cl.ipo), sectorHeat: Object.fromEntries(Object.entries(cl.heat).map(([k, x]) => [VSEC[k as keyof typeof VSEC].name, r2(x)])) },
    topDeals: rankDeals(g, 8).map(({ v, s: sc }) => ({ id: v.id, name: v.n, stage: VSTAGES[v.r!.st].name, preMoney: R(v.r!.pre), score: sc.score, risk: sc.risk })),
    ipoCandidates: ipoCandidates(g).slice(0, 6).map((v) => ({ id: v.id, name: v.n, stage: VSTAGES[v.st].name, estValue: R(v.mark), ipoInDays: v.ipoDay !== undefined ? v.ipoDay - g.day : null })),
    portfolio: { companies: pf.n, cost: R(pf.cost), estValue: R(pf.value), multiple: r2(pf.tvpi), shareOfNetWorth: r4(pf.share), warnings: pf.warn, tips: pf.tips },
    alerts: riskAlerts(g).map((x) => ({ id: x.v.id, name: x.v.n, why: x.why })),
    followOns: followOns(g).map((x) => ({ id: x.v.id, name: x.v.n, score: x.s.score, proRata: R(x.prorata) })),
    stats: vc.st.stats,
  };
}
