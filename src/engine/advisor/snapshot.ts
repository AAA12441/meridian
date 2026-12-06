// ゲームの今の状態を読み取って、助言の材料（事実と計算値）にまとめる。状態は変えない・乱数は使わない。
// 使うのは画面に公表されている情報だけ（内部の真の値・未発生のイベント・乱数は参照しない）。
import type { Game } from '../game';
import type { Company, SectorId } from '../types';
import { SECTOR_MAP, CYCLES } from '../data';
import { dayChange, per, isHome } from '../market';
import { divMetrics } from '../dividends';
import { divSummary, otherIncome } from '../divview';
import { FUND_MAP, type FundId } from '../funds/defs';
import { JOB_DEFS, JOB_MAP, type JobDef } from '../career/jobs';
import { COURSE_DEFS, type CourseDef } from '../career/courses';
import { SKILL_MAP, type SkillId } from '../career/skills';
import type { Listing } from '../career/types';
import { ROULETTE_RTP } from '../../casino/roulette';
import { HILO_EDGE, VP_RTP } from '../../casino/poker';
import { THEMES, computeRtp } from '../../casino/slots';
import { BACCARAT_RTP, BJ_RTP, DICE_RTP } from './defs';
import { metrics as firmMetrics } from '../firm/model';

const DAYS_MONTH = 20;
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export interface PosRow {
  c: Company; shares: number; value: number; cost: number; pl: number; plPct: number;
  /** 株式＋投資信託に占める割合 */
  w: number; day: number; m20: number | null; per: number | null; yld: number; safety: number;
}
export interface FundRow { id: string; name: string; cat: string; value: number; cost: number; pl: number; w: number }
export interface GameStat { key: string; name: string; n: number; bet: number; payout: number; net: number; wins: number; rtp: number | null; path: string }
export interface JobOpt { l: Listing; j: JobDef; pay: number; chance: number; score: number }
export interface JobAim { j: JobDef; score: number; blocks: string[]; gaps: { skill: SkillId; need: number; have: number }[] }
export interface CourseOpt { c: CourseDef; skill: SkillId; fee: number; hours: number; forJob?: string; payback: number | null }

export interface FirmRow { id: string; name: string; value: number; pct: number; op: number; cash: number; ap: number; guarantee: number; listed: boolean; lossMonths: number; stage: number; alerts: number; ceo: boolean }
export interface Snap {
  day: number;
  // 資産
  total: number; gross: number; cash: number; reserved: number; stock: number; fund: number; safe: number; estate: number; biz: number; debt: number;
  invested: number; investShare: number; debtRatio: number;
  chg20: number | null; chg240: number | null; peak: number;
  // 収支（月あたり・円）
  income: { salary: number; salaryEst: boolean; benefit: number; side: number; dividend: number; rent: number; biz: number; total: number };
  expense: { living: number; livingOn: boolean; livingRef: number; loan: number; edu: number; fee: number; gamble: number; total: number };
  saving: number; savingRate: number | null;
  /** 生活防衛資金：現金が何か月分の支出（生活費の目安＋ローン返済）にあたるか */
  fundMonths: number | null;
  /** 今の収支が続いた場合に現金が尽きるまでの月数（黒字なら null） */
  runway: number | null;
  reserveNeeds: number; loanOverdue: boolean;
  // 自分の会社（v14）
  firms: FirmRow[]; firmValue: number;
  // 投資
  pos: PosRow[]; funds: FundRow[]; unrealized: number;
  sectorW: { id: SectorId; name: string; w: number }[]; topW: number; hhi: number; foreignW: number;
  indexFundW: number; dividendW: number;
  div: { annual: number; monthly: number; yoc: number; portYield: number };
  plans: number; planMonthly: number;
  troubled: PosRow[];
  // 市場・経済（公表値）
  idx: { d1: number | null; d5: number | null; d20: number | null };
  cycle: { id: string; name: string; tone: 'pos' | 'neg' | 'neu'; days: number };
  rate: number; gdp: number | null; cpi: number | null; unemp: number | null;
  events: { name: string; cause: string; dir: 1 | -1; importance: number }[];
  sectorTrend: { id: SectorId; name: string; m20: number }[];
  // キャリア
  job: { name: string; employer: string; rank: string; pay: number; type: string; years: number } | null;
  mode: string; unemployed: boolean;
  ready: JobOpt[]; aims: JobAim[]; courses: CourseOpt[];
  topSkills: { id: SkillId; name: string; lv: number }[];
  studying: number;
  // 娯楽
  casino: {
    net: number; rounds: number; wins: number; games: GameStat[];
    /** 直近20日 */
    net20: number; bet20: number; maxLoss: number; avgBet: number;
    lotteryNet: number; racingNet: number; allNet: number; all20: number;
    /** 理論上の期待損失（賭け金×（1−還元率）の合計。記録に残っている分） */
    expLoss: number; betRecorded: number;
  };
  fi: { passive: number; living: number; ratio: number };
}

const GAME_NAME: Record<string, [string, string, number]> = {
  roulette: ['ルーレット', '/casino/roulette', ROULETTE_RTP], blackjack: ['ブラックジャック', '/casino/blackjack', BJ_RTP],
  baccarat: ['バカラ', '/casino/baccarat', BACCARAT_RTP], dice: ['ダイス', '/casino/dice', DICE_RTP],
  videopoker: ['ビデオポーカー', '/casino/poker', VP_RTP], hilo: ['ハイ＆ロー', '/casino/hilo', 1 - HILO_EDGE],
};
function gameMeta(key: string): { name: string; path: string; rtp: number | null } {
  const m = GAME_NAME[key];
  if (m) return { name: m[0], path: m[1], rtp: m[2] };
  if (key.startsWith('slot:')) {
    const t = THEMES.find((x) => x.name === key.slice(5));
    return { name: `スロット「${key.slice(5)}」`, path: t ? `/casino/slots/${t.id}` : '/casino', rtp: t ? computeRtp(t).total : null };
  }
  return { name: key, path: '/casino', rtp: null };
}

const back = (arr: { v: number }[], n: number) => (arr.length > n ? arr[arr.length - 1 - n].v : null);
const m20Of = (c: Company) => { const k = c.candles; const b = k.length > 20 ? k[k.length - 21].c : null; return b && b > 0 ? c.price / b - 1 : null; };

export function takeSnap(g: Game): Snap {
  const s = g.s, day = g.day, car = g.career, cst = car.st;
  const total = g.totalAssets(), gross = g.grossAssets(), debt = g.liabilities();
  const stock = g.stockValue(), fund = g.funds.assets(), safe = g.bondValue() + g.goldValue();
  const es = g.estate.summary();
  const estate = Math.max(0, g.estate.assets()), biz = g.convPersonal() + (g.firm ? g.firm.assets() : 0);
  const invested = stock + fund + safe + Math.max(0, es.equity);
  const ah = s.assetHistory;
  const b20 = back(ah, 20), b240 = back(ah, 240);

  // ---- 収支 ----
  const avg = car.monthlyAvg(3);
  const slip = cst.pay.find((p) => p.kind === 'salary');
  const payNow = cst.job ? car.monthlyPay() : 0;
  const haveSlip = !!(cst.job && slip && slip.name === cst.job.name);
  const salary = cst.job ? (haveSlip ? slip!.net : Math.round(payNow * 0.8)) : 0;
  const benefit = !cst.job && cst.unemp && cst.unemp.left > 0 ? cst.unemp.amount : 0;
  const ds = divSummary(g);
  const oi = otherIncome(g);
  const rentNet = es.rentMonthly - es.expenseMonthly;
  const income = { salary, salaryEst: !!cst.job && !haveSlip, benefit, side: Math.max(0, Math.round(avg.side)), dividend: Math.round(ds.annual / 12), rent: Math.round(rentNet), biz: Math.round(oi.store + (g.firm ? g.firm.active().filter((f) => f.playerCeo).reduce((a, f) => a + f.execPay * 0.8, 0) : 0)), total: 0 };
  income.total = income.salary + income.benefit + income.side + income.dividend + income.rent + income.biz;
  const livingRef = car.livingCost();
  const livingOn = cst.livingOn !== false && income.salary + income.benefit > 0;
  // 娯楽の直近20日
  let net20 = 0, bet20 = 0, maxLoss = 0, betAll = 0, expLoss = 0;
  const gm = new Map<string, GameStat>();
  for (const r of s.casino) {
    const meta = gameMeta(r.game);
    let x = gm.get(r.game);
    if (!x) { x = { key: r.game, name: meta.name, n: 0, bet: 0, payout: 0, net: 0, wins: 0, rtp: meta.rtp, path: meta.path }; gm.set(r.game, x); }
    x.n++; x.bet += r.bet; x.payout += r.payout; x.net += r.payout - r.bet; if (r.payout > r.bet) x.wins++;
    betAll += r.bet; if (meta.rtp !== null) expLoss += r.bet * (1 - meta.rtp);
    maxLoss = Math.max(maxLoss, r.bet - r.payout);
    if (r.day > day - DAYS_MONTH) { net20 += r.payout - r.bet; bet20 += r.bet; }
  }
  let other20 = 0;
  for (const e of s.ledger ?? []) if (e.day > day - DAYS_MONTH && (e.cat === 'lottery' || e.cat === 'racing')) other20 += e.amount;
  const lotteryNet = g.lottery.stats().net, racingNet = g.racing.stats().net;
  const all20 = net20 + other20;
  const adv = s.advisor;
  const fee = adv && adv.tier !== 'free' ? g.advisor.monthlyFee(adv.tier) : 0;
  const expense = { living: livingOn ? Math.min(livingRef, income.salary + income.benefit) : 0, livingOn, livingRef, loan: es.loanMonthly, edu: Math.max(0, Math.round(-avg.edu)), fee, gamble: Math.max(0, Math.round(-all20)), total: 0 };
  expense.total = expense.living + expense.loan + expense.edu + expense.fee + expense.gamble;
  const saving = income.total - expense.total;
  const refExp = livingRef + es.loanMonthly;
  const fundMonths = refExp > 0 ? s.cash / refExp : null;
  const runway = saving < 0 ? s.cash / -saving : null;
  const loanOverdue = (s.estate?.loans ?? []).some((l) => l.overdue > 0);

  // ---- 保有 ----
  const base = stock + fund;
  const pos: PosRow[] = [];
  const secV = new Map<SectorId, number>();
  let foreign = 0, divStockV = 0;
  for (const [id, h] of Object.entries(s.holdings)) {
    const c = g.company(id);
    if (!c || h.shares <= 0) continue;
    const value = h.shares * c.price;
    const m = c.dv ? divMetrics(c, g.fxOf(c)) : null;
    pos.push({ c, shares: h.shares, value, cost: h.cost, pl: value - h.cost, plPct: h.cost > 0 ? value / h.cost - 1 : 0, w: base > 0 ? value / base : 0, day: dayChange(c), m20: m20Of(c), per: per(c), yld: m?.yld ?? 0, safety: m?.safety ?? 0 });
    secV.set(c.sector, (secV.get(c.sector) ?? 0) + value);
    if (!isHome(c)) foreign += value;
    if ((m?.yld ?? 0) >= 0.035) divStockV += value;
  }
  pos.sort((a, b) => b.value - a.value);
  const funds: FundRow[] = [];
  let indexV = 0, divFundV = 0;
  for (const [id, h] of Object.entries(g.funds.st.hold)) {
    if (!(h.u > 0)) continue;
    const d = FUND_MAP[id as FundId];
    if (!d) continue;
    const value = g.funds.holdingValue(id);
    funds.push({ id, name: d.short || d.name, cat: d.cat, value, cost: h.cost, pl: value - h.cost, w: base > 0 ? value / base : 0 });
    if (d.cat === 'global' || d.cat === 'country' || d.cat === 'balanced') indexV += value;
    if (d.cat === 'dividend' || d.cat === 'reit') divFundV += value;
  }
  funds.sort((a, b) => b.value - a.value);
  const sectorW = [...secV.entries()].map(([id, v]) => ({ id, name: SECTOR_MAP[id].name, w: base > 0 ? v / base : 0 })).sort((a, b) => b.w - a.w);
  // 集中度：個別株は1銘柄ずつ、ファンドは中で分散されているので 1/20 の重さで数える
  let hhi = 0;
  for (const p of pos) hhi += p.w * p.w;
  for (const f of funds) hhi += (f.w * f.w) / 20;
  const troubled = pos.filter((p) => p.c.status !== 'listed' || !!p.c.action);
  const plans = g.funds.st.plans.filter((p) => p.enabled);

  // ---- 市場・経済 ----
  const ih = s.indexHistory;
  const idxNow = ih.length ? ih[ih.length - 1].v : null;
  const idxChg = (n: number) => { const b = back(ih, n); return idxNow && b ? idxNow / b - 1 : null; };
  const cyc = CYCLES[s.economy.state];
  const pub = s.wx?.pub?.mizuho?.stats;
  const trend = new Map<SectorId, [number, number]>();
  for (const c of s.companies) {
    if (c.status !== 'listed' || !isHome(c)) continue;
    const m = m20Of(c);
    if (m === null) continue;
    const t = trend.get(c.sector) ?? [0, 0];
    t[0] += m; t[1]++; trend.set(c.sector, t);
  }
  const sectorTrend = [...trend.entries()].map(([id, [a, n]]) => ({ id, name: SECTOR_MAP[id].name, m20: a / n })).sort((a, b) => b.m20 - a.m20);
  const events = (s.wx?.events ?? []).filter((e) => !e.ended && e.importance >= 2).map((e) => ({ name: e.name, cause: e.cause, dir: e.dir, importance: e.importance })).slice(0, 5);

  // ---- キャリア ----
  const seen = new Set<string>();
  const ready: JobOpt[] = [];
  for (const l of [...cst.listings].sort((a, b) => b.base - a.base)) {
    if (l.intern || seen.has(l.job)) continue;
    const j = JOB_MAP[l.job];
    if (!j || l.base <= payNow * 1.08) continue;
    const ck = car.check(j, l);
    if (!ck.ok) continue;
    const chance = car.chance(l);
    if (chance < 0.08) continue;
    seen.add(l.job);
    ready.push({ l, j, pay: l.base, chance, score: ck.score });
    if (ready.length >= 4) break;
  }
  const aimFloor = Math.max(payNow, ready[0]?.pay ?? 0, 200_000) * 1.1;
  const aims: JobAim[] = JOB_DEFS.filter((j) => j.pay > aimFloor && j.id !== cst.job?.job && !seen.has(j.id))
    .map((j) => { const ck = car.check(j); return { j, score: ck.score + (ck.ok ? 15 : 0) - ck.blocks.length * 6, blocks: ck.blocks, gaps: ck.gaps }; })
    .filter((a) => a.blocks.length > 0 || a.gaps.length > 0)
    .sort((a, b) => b.score - a.score || b.j.pay - a.j.pay).slice(0, 4);
  const taken = new Set([...cst.courses.map((c) => c.id), ...(cst.queue ?? [])]);
  const courses: CourseOpt[] = [];
  const want: { skill: SkillId; have: number; forJob: string; pay: number }[] = [];
  for (const a of aims) for (const gp of a.gaps) if (!want.some((w) => w.skill === gp.skill)) want.push({ skill: gp.skill, have: gp.have, forJob: a.j.name, pay: a.j.pay });
  for (const w of want) {
    const c = COURSE_DEFS.filter((x) => (x.gains[w.skill] ?? 0) >= 0.3 && x.cap > w.have && !taken.has(x.id))
      .sort((x, y) => (y.gains[w.skill]! - x.gains[w.skill]!) || x.cost - y.cost || x.diff - y.diff)
      .find((x) => Object.entries(x.pre).every(([k, v]) => car.level(k as SkillId) >= (v ?? 0) - 5));
    if (!c || courses.some((o) => o.c.id === c.id)) continue;
    const fee = car.courseFee(c), raise = w.pay - payNow;
    courses.push({ c, skill: w.skill, fee, hours: c.hours, forJob: w.forJob, payback: raise > 0 && fee > 0 ? fee / raise : fee === 0 ? 0 : null });
    if (courses.length >= 4) break;
  }
  const lv = car.levels();
  const topSkills = (Object.keys(lv) as SkillId[]).map((id) => ({ id, name: SKILL_MAP[id].name, lv: lv[id] })).filter((x) => x.lv > 0).sort((a, b) => b.lv - a.lv).slice(0, 5);
  const fi = car.fiRatio();

  const firms: FirmRow[] = g.firm ? g.firm.active().filter((f) => g.firm.playerShares(f) > 0 || g.firm.votePct(f) > 0.5).map((f) => {
    const m = firmMetrics(f);
    return { id: f.id, name: f.name, value: f.value, pct: g.firm.econPct(f), op: m.op, cash: f.cash, ap: f.ap, guarantee: f.loans.filter((l) => l.guarantee).reduce((a, l) => a + l.bal, 0), listed: f.listing.status === 'listed', lossMonths: f.lossMonths ?? 0, stage: g.firm.stage(f), alerts: f.approvals.length + f.decisions.length, ceo: f.playerCeo };
  }) : [];
  return {
    firms, firmValue: g.firm ? g.firm.assets() + firms.filter((x) => x.listed).reduce((a, x) => a + x.value * x.pct, 0) : 0,
    day, total, gross, cash: s.cash, reserved: s.reservedCash, stock, fund, safe, estate, biz, debt,
    invested, investShare: gross > 0 ? invested / gross : 0, debtRatio: gross > 0 ? debt / gross : debt > 0 ? 1 : 0,
    chg20: b20 !== null && b20 > 0 ? total / b20 - 1 : null, chg240: b240 !== null && b240 > 0 ? total / b240 - 1 : null, peak: s.stats.peakAssets,
    income, expense, saving, savingRate: income.total > 0 ? saving / income.total : null, fundMonths, runway,
    reserveNeeds: g.reserveNeeds(), loanOverdue,
    pos, funds, unrealized: g.unrealized() + funds.reduce((a, f) => a + f.pl, 0),
    sectorW, topW: Math.max(0, ...pos.map((p) => p.w)), hhi, foreignW: base > 0 ? foreign / base : 0,
    indexFundW: base > 0 ? indexV / base : 0, dividendW: base > 0 ? (divStockV + divFundV) / base : 0,
    div: { annual: ds.annual, monthly: ds.annual / 12, yoc: ds.yoc, portYield: ds.portYield },
    plans: plans.length, planMonthly: plans.reduce((a, p) => a + g.funds.monthlyAmount(p), 0),
    troubled,
    idx: { d1: idxChg(1), d5: idxChg(5), d20: idxChg(20) },
    cycle: { id: s.economy.state, name: cyc.name, tone: cyc.tone as 'pos' | 'neg' | 'neu', days: s.economy.stateDays },
    rate: s.economy.rate, gdp: pub?.gdp?.v ?? null, cpi: pub?.cpi?.v ?? null, unemp: pub?.unemp?.v ?? null,
    events, sectorTrend,
    job: cst.job ? { name: JOB_MAP[cst.job.job]?.name ?? cst.job.job, employer: cst.job.name, rank: car.rankName(), pay: payNow, type: cst.job.type, years: car.tenureYears() } : null,
    mode: cst.mode, unemployed: !cst.job && cst.mode === 'normal' && !cst.school,
    ready, aims, courses, topSkills, studying: cst.courses.length + (cst.school ? 1 : 0),
    casino: {
      net: s.stats.casinoNet, rounds: s.stats.casinoRounds, wins: s.stats.casinoWins, games: [...gm.values()].sort((a, b) => b.bet - a.bet),
      net20, bet20, maxLoss, avgBet: s.casino.length ? betAll / s.casino.length : 0,
      lotteryNet, racingNet, allNet: s.stats.casinoNet + lotteryNet + racingNet, all20, expLoss, betRecorded: betAll,
    },
    fi: { passive: fi.passive, living: fi.living, ratio: fi.ratio },
  };
}
