// 会社の事業・財務のモデル（純関数に近い形。乱数は呼び出し側から渡す）。
// 数値はゲーム独自の設定値。現実の制度や統計を参考にしているが、そのままではない。
import { convLinked } from '../features';
import { abroadFactors } from './abroad';
import type { CountryId, IndustryId as WxInd } from '../wx/types';
import { FIRM_IND, STAGE_REQ, type FirmIndDef } from './industries';
import type { Firm, Holder, Period, Segment, Stage } from './types';
import { attrDay, capOn, capW, effOf, facCapNom, facCut, facStaff, firmFacBook } from './facrun';

export const YEAR = 240, MONTH = 20;
export const TAX_RATE = 0.3;           // 法人税等の実効税率（ゲーム独自の値）
export const PERSONAL_TAX = 0.2;       // 役員報酬にかかる所得税・社会保険料の概算（ゲーム独自の値）
export const GAIN_TAX = 0.20315;       // 株式の譲渡益・配当にかかる税率（現実の申告分離課税の税率を参考）
export const RATINGS = ['AAA', 'AA', 'A', 'BBB', 'BB', 'B', 'CCC', 'D'] as const;
export const SPREAD: Record<string, number> = { AAA: 0.25, AA: 0.45, A: 0.8, BBB: 1.3, BB: 2.4, B: 4.2, CCC: 8, D: 15 };
export const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

/** 経済の状況（呼び出し側が世界経済・国内経済から作る） */
export interface Ctx {
  day: number;
  gdp: number; senti: number; rate: number; infl: number; oil: number;
  state: string;
  /** 物価・賃金の水準（ゲーム開始時＝1） */
  cpi: number; wage: number;
  /** 失業率（採用のしやすさ） */
  unemp: number;
  /** 観光客の水準（1＝平常） */
  tourism: number;
  /** 世界の産業の状況：需要の伸びの平常との差（年率）・稼働率・利益率の平常との差・業界の局面 */
  ind(id: WxInd): { dg: number; util: number; dm: number; stage: string };
  /** 国：為替（円/現地通貨）の初期比・成長率・景気局面 */
  cty(id: string): { fxIdx: number; growth: number; phase: string; gdpRatio: number };
  /** v18：進出先の国の条件（日本との比較）。ない国は null */
  cond?(id: string): import('./abroad').CountryCond | null;
  /** 円安の度合い（基軸通貨の円建て価格の初期比。1より大きいと円安） */
  yenWeak: number;
  /** 世界経済イベントの業種別の一時的な効果（売上・原価の倍率） */
  evFx(id: WxInd): { rev: number; cost: number };
  /** v26：建設費の指標（地価・資材価格・建設需要。開始時＝1）。ない場合は1として扱う */
  cost?(): { land: number; mat: number; cons: number };
}

export const emptyPeriod = (d: number): Period => ({ d, rev: 0, cogs: 0, labor: 0, fixed: 0, ads: 0, rd: 0, dep: 0, other: 0, intExp: 0, intInc: 0, extra: 0, tax: 0, capex: 0, dWc: 0, div: 0, buyback: 0, raised: 0, borrowed: 0, repaid: 0, intra: 0, sdiv: 0, exec: 0, emp: 0 });
export const PKEYS = ['rev', 'cogs', 'labor', 'fixed', 'ads', 'rd', 'dep', 'other', 'intExp', 'intInc', 'extra', 'tax', 'capex', 'dWc', 'div', 'buyback', 'raised', 'borrowed', 'repaid', 'intra', 'sdiv', 'exec'] as const;
export function addP(a: Period, b: Period) { for (const k of PKEYS) a[k] += b[k] ?? 0; a.emp = b.emp; return a; }
export function sumP(ps: Period[]): Period { const a = emptyPeriod(ps[0]?.d ?? 0); for (const p of ps) addP(a, p); return a; }

/** 損益の段階 */
export const gross = (p: Period) => p.rev - p.cogs;
export const sga = (p: Period) => p.labor + p.fixed + p.ads + p.rd + p.dep + p.other;
export const opInc = (p: Period) => gross(p) - sga(p);
export const ordInc = (p: Period) => opInc(p) - p.intExp + p.intInc;
export const preTax = (p: Period) => ordInc(p) + p.extra;
export const netInc = (p: Period) => preTax(p) - p.tax;
export const ebitda = (p: Period) => opInc(p) + p.dep;
/** 営業キャッシュフロー・フリーキャッシュフロー */
export const opCf = (p: Period) => netInc(p) + p.dep - p.dWc;
export const fcf = (p: Period) => opCf(p) - p.capex;

/** 直近12か月（足りなければあるだけ＋今月の途中）の合計と、年換算の係数 */
export function ttm(f: Firm): { p: Period; days: number } {
  const ms = f.months.slice(-12);
  const p = sumP([...ms, f.today]);
  const days = ms.length * MONTH + (f.today.d >= 0 ? (f.today as Period & { n?: number }).n ?? 0 : 0);
  return { p, days: Math.max(1, days) };
}
export const annualize = (v: number, days: number) => (v * YEAR) / Math.max(1, days);

export function debtOf(f: Firm) { return f.loans.reduce((a, l) => a + l.bal, 0); }
/** 総資産（v26：施設の帳簿価額を含む） */
export function assetsOf(f: Firm) { return Math.max(0, f.cash) + f.ar + f.inv + f.ppe + firmFacBook(f) + f.intang + f.invest; }
export function liabOf(f: Firm) { return debtOf(f) + f.ap; }
export function equityOf(f: Firm) { return assetsOf(f) - liabOf(f); }

/** 貸借対照表 */
export function balance(f: Firm) {
  const assets = assetsOf(f), debt = debtOf(f), liab = liabOf(f), eq = assets - liab;
  return {
    cash: f.cash, ar: f.ar, inv: f.inv, ppe: f.ppe + firmFacBook(f), fac: firmFacBook(f), intang: f.intang, invest: f.invest, assets,
    ap: f.ap, debt, bank: f.loans.filter((l) => l.kind !== 'bond').reduce((a, l) => a + l.bal, 0), bonds: f.loans.filter((l) => l.kind === 'bond').reduce((a, l) => a + l.bal, 0), liab,
    paidIn: f.paidIn, retained: f.retained, treasury: -f.treasury, equity: eq,
    /** 資本金＋剰余金の合計と、資産−負債のずれ（評価差額・その他。整合の確認用） */
    other: eq - (f.paidIn + f.retained - f.treasury),
    eqRatio: assets > 0 ? eq / assets : 0,
  };
}

/** 主な指標（直近12か月） */
export function metrics(f: Firm) {
  const { p, days } = ttm(f);
  const k = YEAR / days;
  const rev = p.rev * k, op = opInc(p) * k, net = netInc(p) * k, ebit = ebitda(p) * k;
  const b = balance(f);
  return {
    rev, gross: gross(p) * k, op, ord: ordInc(p) * k, net, ebitda: ebit, fcf: fcf(p) * k, rd: p.rd * k, capex: p.capex * k, labor: p.labor * k, tax: p.tax * k, intExp: p.intExp * k,
    opMargin: rev > 0 ? op / rev : 0, roe: b.equity > 0 ? net / b.equity : 0, roa: b.assets > 0 ? net / b.assets : 0,
    eqRatio: b.eqRatio, debt: b.debt, netDebt: b.debt - Math.max(0, f.cash), cover: p.intExp > 0 ? opInc(p) / p.intExp : 99,
    growth: f.prevRev && f.prevRev > 0 && days >= YEAR * 0.5 ? rev / f.prevRev - 1 : 0, days,
  };
}

export const needStaff = (f: Firm) => f.segs.reduce((a, s) => {
  if (!s.fac?.length) return a + (s.units * (s.k ?? 1) + s.building.length * 0.5) * (convLinked(s.ind) ? 0 : FIRM_IND[s.ind].staff);
  // v26：施設の人員と、効率化の施設による従来の拠点の人員の削減
  const st = convLinked(s.ind) ? 0 : FIRM_IND[s.ind].staff;
  return a + (s.units * (s.k ?? 1) + s.building.length * 0.5) * st * (1 - facCut(s.fac, s.units * (s.k ?? 1))) + facStaff(s.fac);
}, 0);
export const unitsOf = (f: Firm) => f.segs.reduce((a, s) => a + s.units, 0);

/** 市場シェア（国内の主力事業の売上÷市場規模） */
export function shareOf(f: Firm, ctx: Pick<Ctx, 'cpi'>): number {
  const d = FIRM_IND[f.segs[0]?.ind ?? f.ind];
  const s = f.segs.filter((x) => !x.cty && x.ind === d.id).reduce((a, x) => a + x.rev30, 0) * (YEAR / MONTH) / 1.5;
  return d.market > 0 ? s / (d.market * ctx.cpi) : 0;
}

/** 1日分の事業（売上・原価・販管費）。現金と運転資本の動きもここで計算する */
export function operateDay(f: Firm, ctx: Ctx, rnd: () => number, gauss: () => number, firmCount: { sameInd: number }) {
  const p = f.today;
  let rev = 0, cogs = 0, fixed = 0;
  const need = Math.max(1e-6, needStaff(f));
  const staffRatio = f.emp / need;
  const capRate = Math.pow(clamp(staffRatio, 0.1, 1), 0.8);
  const qm = 0.75 + f.quality / 200, bm = 0.92 + f.brand / 600;
  const policyPrice = f.policy === 'share' ? 0.97 : f.policy === 'margin' ? 1.02 : 1;
  const policyVol = f.policy === 'share' ? 1.06 : f.policy === 'margin' ? 0.97 : 1;
  let facDep = 0;
  for (const s of f.segs) {
    const d = FIRM_IND[s.ind];
    if (d.id === 'holding' || convLinked(d.id)) { s.age += 1; continue; }
    s.age += 1;
    // v26：施設（ない区分は従来と同じ計算）
    const fl = s.fac && s.fac.length ? s.fac : null;
    if (s.units <= 0 && !(fl && fl.some(capOn))) {
      if (fl) {
        // 能力のある施設が稼働していない区分：維持費と減価償却だけかかる
        const fu = (d.fixed / YEAR) * ctx.cpi * (s.cty ? ctx.cty(s.cty).fxIdx : 1);
        const a = attrDay(fl, ctx.day, { r: 0, boost: 0, gm: d.gm, legacyW: 0, facW: 0, dIdx: 1, fixUnit: fu, wageDay: (d.wage * wageK(ctx)) / YEAR, eff: null, qm: 1, legStaff: 0, T: 0 });
        fixed += a.fixed; facDep += a.dep;
        s.op30 = s.op30 * (1 - 1 / MONTH) - a.fixed - a.labor;
        s.rev30 *= 0.95;
      } else { s.rev30 *= 0.95; s.op30 *= 0.95; }
      continue;
    }
    const mature = Math.pow(clamp(s.age / d.ramp, 0.05, 1), 0.7);
    // 顧客が積み上がる型：品質が高いほど早く・大きく積み上がり、低いと解約が増える
    if (d.base) {
      const target = d.base * (0.6 + f.quality / 125);
      s.base += ((target - s.base) / (d.ramp * 2.5)) * (0.6 + f.brand / 100);
    }
    const baseF = d.base ? Math.max(0.25, s.base) : 1;
    const ind = ctx.ind(d.wx);
    const ev = ctx.evFx(d.wx);
    // 景気・業界・金利・観光
    let dem = 1 + d.beta * ((ctx.gdp - 2) * 0.035 + ctx.senti * 0.05);
    dem *= clamp(1 + ind.dg * 0.5 + (ind.util - 0.9) * 0.4, 0.7, 1.35);
    dem *= 1 - clamp(d.rate * (ctx.rate - 2) * 0.012, -0.12, 0.15);
    if (d.id === 'hotel' || d.id === 'airline') dem *= 1 + (ctx.tourism - 1) * 0.6;
    if (ctx.state === 'crisis' || ctx.state === 'bust') dem *= 1 - 0.06 * d.beta;
    // 海外事業：現地の成長・景気・為替（円換算）。国内事業の輸出分は円安で増える
    let fxm = 1, mkt = d.market;
    if (s.cty) {
      const c = ctx.cty(s.cty);
      fxm = c.fxIdx;
      dem *= 1 + (c.growth - 2) * 0.03 * Math.max(0.3, d.beta) - (c.phase === 'crisis' || c.phase === 'depression' ? 0.1 : 0);
      mkt = d.market * c.gdpRatio;
    } else fxm = 1 + d.exp * (ctx.yenWeak - 1) * 0.7;
    // v18：進出方法と国の条件（人件費・規制・需要・物流・品質管理など）
    let ab: ReturnType<typeof abroadFactors> | null = null;
    if (s.cty && s.mode) { const cc = ctx.cond?.(s.cty); if (cc) ab = abroadFactors(s.mode, cc, d); }
    // 市場の飽和：シェアの上限に近づくと売上が伸びにくい
    const segShare = (s.rev30 * (YEAR / MONTH) / 1.5) / Math.max(1, mkt * ctx.cpi);
    const sat = 1 / (1 + Math.pow(segShare / Math.max(0.01, d.shareCap), 4));
    // 同じ業種の自社グループ内での食い合いはない（会社が別でも同じ市場）
    void firmCount;
    let mult = 1;
    for (const e of f.fx) if (e.until >= ctx.day && (e.seg === undefined || e.seg === s.id)) { if (e.k === 'rev') mult *= e.mult; if (e.k === 'cap') mult *= e.mult; }
    mult = clamp(mult, 0.5, 1.5); // 一時的な効果が重なっても売上は半分〜1.5倍まで
    mult *= f.fit ?? 1;
    const noise = Math.exp(gauss() * d.vol * 0.12);
    // 従来の拠点の分（掛け算の順序を変えない）＋施設の分
    let cu = (d.unitRev / YEAR) * s.units * (s.k ?? 1) * mature;
    let fW = 0, legW = 0, T = 0, eff: ReturnType<typeof effOf> | null = null;
    if (fl) {
      legW = s.units * (s.k ?? 1) * mature;
      for (const x of fl) fW += capW(x, ctx.day, dem);
      if (fW > 0) cu += (d.unitRev / YEAR) * fW;
      T = s.units * (s.k ?? 1) + facCapNom(fl);
      eff = effOf(fl, ctx.day, T);
    }
    let r = cu * baseF * dem * qm * bm * capRate * sat * fxm * mult * ev.rev * noise * policyVol * ctx.cpi * (ab ? ab.rev : 1);
    const rBase = r;
    if (eff && eff.rev > 0) r *= 1 + eff.rev;
    // 原価：燃料費・業界の価格（世界の利益率の平常との差）・物価
    let gm = d.gm * policyPrice + ind.dm * 0.6 - d.oil * (ctx.oil / 100 - 1);
    for (const e of f.fx) if (e.k === 'cost' && e.until >= ctx.day && (e.seg === undefined || e.seg === s.id)) gm -= (e.mult - 1) * (1 - d.gm);
    gm -= (ev.cost - 1) * (1 - d.gm);
    // 規模の利益：シェアが高いほど原価率が少し下がる（上限つき）
    gm += clamp(segShare * 0.15, 0, 0.03);
    if (ab) gm += ab.gmAdj;
    if (eff && eff.gm > 0) gm += eff.gm;
    gm = clamp(gm, 0.02, 0.97);
    const sf = (d.fixed / YEAR) * (s.units * (s.k ?? 1) + s.building.length * 0.3) * ctx.cpi * (s.cty ? fxm : 1) * (ab ? ab.fixed : 1);
    rev += r; cogs += r * (1 - gm); fixed += sf;
    s.rev30 = s.rev30 * (1 - 1 / MONTH) + r;
    if (!fl) s.op30 = s.op30 * (1 - 1 / MONTH) + r * gm - sf - (d.staff * s.units * d.wage * wageK(ctx)) / YEAR;
    else {
      const wageDay = (d.wage * wageK(ctx)) / YEAR;
      const legStaff = d.staff * s.units * (s.k ?? 1);
      const a = attrDay(fl, ctx.day, { r: rBase, boost: eff?.rev ?? 0, gm, legacyW: legW, facW: fW, dIdx: dem, fixUnit: (d.fixed / YEAR) * ctx.cpi * (s.cty ? fxm : 1) * (ab ? ab.fixed : 1), wageDay, eff, qm, legStaff, T });
      fixed += a.fixed; facDep += a.dep; cogs += a.cogsAdj;
      s.op30 = s.op30 * (1 - 1 / MONTH) + r * gm - a.cogsAdj - sf - a.fixed - (d.staff * s.units * d.wage * wageK(ctx)) / YEAR * (1 - (eff?.cut ?? 0)) - a.labor;
    }
  }
  // 人件費：従業員（地域・業種の平均）・経営幹部・プレイヤーの役員報酬
  const avgWage = f.segs.length ? f.segs.reduce((a, s) => a + FIRM_IND[s.ind].wage * Math.max(1, s.units), 0) / Math.max(1, f.segs.reduce((a, s) => a + Math.max(1, s.units), 0)) : 500e4;
  const listedPrem = f.listing.status === 'listed' ? 0.97 : 1;
  const labor = (f.emp * avgWage * wageK(ctx) * listedPrem) / YEAR + f.mgrs.reduce((a, m) => a + m.pay, 0) / YEAR + (f.playerCeo ? f.execPay / MONTH : 0);
  const ads = f.adBudget / YEAR, rd = f.rdBudget / YEAR;
  const depOld = f.ppe > 0 ? Math.min(f.ppe, f.ppeGross / (Math.max(3, avgLife(f)) * YEAR)) : 0;
  // v26：施設の減価償却（施設の帳簿価額は attrDay で減らしている。f.ppe からは引かない）
  const dep = facDep > 0 ? depOld + facDep : depOld;
  const intExp = f.loans.reduce((a, l) => a + (l.ext ? 0 : (l.bal * l.rate) / 100 / YEAR), 0);
  const intInc = f.cash > 0 ? (f.cash * Math.max(0, ctx.rate - 1)) / 100 / YEAR * 0.5 : 0;
  // 上場維持費（年額。上場していれば毎日按分）
  const listCost = f.listing.status === 'listed' ? listingUpkeep(f) / YEAR : 0;
  const other = listCost + (f.listing.status === 'prep' ? 0 : 0) + fixedOverhead(f) / YEAR * ctx.cpi;
  // 運転資本：売掛金・在庫は業種の日数に向かって動く
  const d0 = FIRM_IND[f.segs[0]?.ind ?? f.ind];
  const arT = rev * d0.arDays, invT = cogs * d0.invDays;
  const dAr = (arT - f.ar) * 0.08, dInv = (invT - f.inv) * 0.05;
  f.ar += dAr; f.inv += dInv;
  f.ppe = Math.max(0, f.ppe - depOld);
  p.rev += rev; p.cogs += cogs; p.labor += labor; p.fixed += fixed; p.ads += ads; p.rd += rd; p.dep += dep; p.other += other; p.intExp += intExp; p.intInc += intInc; p.dWc += dAr + dInv;
  p.exec += f.playerCeo ? f.execPay / MONTH : 0;
  p.emp = f.emp;
  (p as Period & { n?: number }).n = ((p as Period & { n?: number }).n ?? 0) + 1;
  // 現金の動き（減価償却は現金を伴わない）
  const cashOut = cogs + labor + fixed + ads + rd + intExp + other + dAr + dInv;
  return { cashIn: rev + intInc, cashOut, rev, op: rev - cogs - labor - fixed - ads - rd - dep - other };
}

/** 人件費の水準：物価に連動し、物価を上回る賃上げは15%まで（会社は価格改定で一部を転嫁する。長期で利益率が際限なく削られないように） */
export const wageK = (ctx: Pick<Ctx, 'cpi' | 'wage'>) => ctx.cpi * clamp(ctx.wage / Math.max(1e-6, ctx.cpi), 0.9, 1.15);

function avgLife(f: Firm) { const s = f.segs[0]; return s ? FIRM_IND[s.ind].life : 10; }

/** 本社の間接費（経理・総務・オフィス）：規模に応じて増える */
export function fixedOverhead(f: Firm): number {
  const n = Math.max(1, f.emp);
  return 120e4 + n * 12e4 + Math.max(0, f.segs.length - 1) * 1500e4;
}

/** 上場維持費（年額）：監査・開示・IR・上場料・株主総会。ゲーム独自の値 */
export function listingUpkeep(f: Firm): number {
  const seg = f.listing.seg ?? 'growth';
  const base = seg === 'prime' ? 3.0e8 : seg === 'standard' ? 1.5e8 : 0.9e8;
  return base + Math.min(5e8, f.shares * (f.value / Math.max(1, f.shares)) * 0.00015);
}

/** 規模の段階：売上・従業員・総資産・企業価値・海外展開・子会社数から総合判定 */
export function stageOf(f: Firm, extra: { groupRev?: number; groupEmp?: number; subs?: number } = {}): Stage {
  const m = metrics(f);
  const rev = Math.max(m.rev, extra.groupRev ?? 0), emp = Math.max(f.emp, extra.groupEmp ?? 0);
  const assets = assetsOf(f), val = f.value;
  let st = 0;
  for (let i = 1; i < STAGE_REQ.length; i++) {
    const q = STAGE_REQ[i];
    const hits = (rev >= q.rev ? 1 : 0) + (emp >= q.emp ? 1 : 0) + (assets >= q.rev * 0.7 ? 1 : 0) + (val >= q.rev * 0.8 ? 1 : 0);
    if (hits >= 2 && rev >= q.rev * 0.5) st = i; else break;
  }
  // グローバル企業：海外事業がある／巨大企業グループ：子会社3社以上
  if (st >= 6 && !f.segs.some((s) => s.cty)) st = 5;
  if (st >= 7 && (extra.subs ?? 0) < 3) st = 6;
  return st as Stage;
}

/** 信用格付け：自己資本比率・利払い能力・借入の重さ・規模・業歴・上場・延滞 */
export function ratingOf(f: Firm, day: number): string {
  if (f.state === 'bankrupt') return 'D';
  const m = metrics(f);
  const b = balance(f);
  let sc = 50;
  sc += clamp(b.eqRatio * 60, -40, 30);
  sc += clamp(Math.log10(Math.max(0.1, m.cover)) * 12, -15, 15);
  const lev = m.ebitda > 0 ? m.netDebt / m.ebitda : m.netDebt > 0 ? 12 : 0;
  sc -= clamp(lev * 3, -5, 30);
  sc += clamp(Math.log10(Math.max(1e7, m.rev) / 1e9) * 8, -12, 20);
  sc += clamp((day - f.founded) / YEAR * 2, 0, 10);
  if (f.listing.status === 'listed') sc += 6;
  if (m.op < 0) sc -= 10;
  if (f.ap > 0) sc -= 20 + Math.min(30, f.stress);
  sc += (f.gov - 50) * 0.08 + (f.trust - 50) * 0.06;
  const cuts = [88, 78, 66, 54, 42, 30, 0];
  for (let i = 0; i < cuts.length; i++) if (sc >= cuts[i]) return RATINGS[i];
  return 'CCC';
}

/** 銀行融資の条件：金利（政策金利＋格付けの上乗せ＋金融ストレス）と、借りられる上限 */
export function loanTerms(f: Firm, ctx: Pick<Ctx, 'rate' | 'state'>, stress: number, guarantee: boolean) {
  const m = metrics(f);
  const r = f.rating;
  const listedDisc = f.listing.status === 'listed' ? -0.2 : 0;
  const rate = Math.max(0.3, ctx.rate + SPREAD[r] + stress * 4 + listedDisc - (guarantee ? 0.4 : 0) + (ctx.state === 'crisis' ? 1 : 0));
  const mult: Record<string, number> = { AAA: 5, AA: 4.5, A: 4, BBB: 3.5, BB: 2.8, B: 2, CCC: 0.6, D: 0 };
  const byCf = Math.max(0, m.ebitda) * (mult[r] ?? 0);
  const byAsset = assetsOf(f) * (r === 'CCC' || r === 'D' ? 0.1 : 0.45);
  // 創業期の会社：代表者の個人保証つきなら、資本金の2倍か3,000万円まで（公的な創業融資を参考にしたゲーム独自の値）
  const startup = guarantee && r !== 'D' ? Math.max(3000e4, f.paidIn * 2) : 0;
  const tight = ctx.state === 'crisis' ? 0.5 : ctx.state === 'recession' || ctx.state === 'bust' ? 0.75 : 1;
  const cap = Math.max(byCf + byAsset * 0.3, startup) * tight;
  return { rate: Math.round(rate * 100) / 100, cap: Math.max(0, cap - debtOf(f)), months: 60 };
}

/** 同業の上場企業から作る評価倍率（中央値）。peers は [株価収益率, 売上倍率] */
export interface Peers { pe: number; ps: number; n: number }

/**
 * 企業価値の推定（非上場）。直近12か月の利益または売上に、同業の上場企業の倍率をかけ、
 * 非上場の流動性の低さを割り引く。直近の資金調達の評価額があれば、1年かけてその重みを下げる。
 */
export function estimateValue(f: Firm, peers: Peers, day: number, subs = 0): { equity: number; ev: number; basis: string } {
  const m = metrics(f);
  const b = balance(f);
  // 子会社株式は取得原価ではなく、子会社の企業価値×持分（subs）で数える（二重に数えない）
  const bookEq = b.equity - f.invest;
  const growthAdj = clamp(1 + (m.growth - 0.05) * 1.2, 0.6, 2.2);
  const disc = f.listing.status === 'listed' ? 1 : 0.7;
  let ev: number, basis: string;
  const pe = clamp(peers.pe, 6, 45), ps = clamp(peers.ps, 0.2, 10);
  // 利益による評価と売上による評価の大きい方（利益が小さい・赤字の成長企業は売上で評価される。境目で値が跳ねないように両方を計算する）
  const byOp = m.op > 0 && m.days >= MONTH * 3 ? m.op * (1 - TAX_RATE) * pe * growthAdj * disc : 0;
  const gmr = m.rev > 0 ? m.gross / m.rev : 0;
  const byRev = m.rev > 0 && m.days >= MONTH * 2 ? m.rev * ps * clamp(gmr / 0.35, 0.3, 2) * growthAdj * disc * 0.6 * clamp(1 + m.opMargin * 2, 0.4, 1) : 0;
  if (byOp <= 0 && byRev <= 0) { ev = 0; basis = '純資産（事業の実績がまだない）'; }
  else if (byOp >= byRev) { ev = byOp; basis = `営業利益（税引後）×同業の株価収益率 ${pe.toFixed(1)}倍`; }
  else { ev = byRev; basis = `売上高×同業の売上倍率 ${ps.toFixed(2)}倍（利益がまだ小さいため）`; }
  let equity = ev - m.netDebt - f.ap;
  // 下限：純資産の6割（解散した場合の目安）。上限：売上の15倍
  equity = Math.max(equity, Math.max(0, bookEq) * 0.6);
  if (m.rev > 0) equity = Math.min(equity, m.rev * 15 + Math.max(0, f.cash));
  equity += subs;
  if (subs > 0) basis += '・子会社の企業価値×持分を加算';
  // 直近の資金調達の評価額（ポストマネー）を、1年かけて実績ベースの評価に置き換える
  if (f.lastRound && day - f.lastRound.day < YEAR) {
    const w = 1 - (day - f.lastRound.day) / YEAR;
    equity = equity * (1 - w) + f.lastRound.post * w;
    basis += '・直近の資金調達の評価額を加味';
  }
  return { equity: Math.max(0, equity), ev: Math.max(0, ev), basis };
}

/** 株主ごとの持株比率 */
export function ownership(f: Firm, playerShares: number) {
  const tot = Math.max(1, f.shares);
  const list = f.holders.map((h) => ({ h, shares: h.kind === 'player' ? playerShares : h.shares }));
  const named = list.reduce((a, x) => a + x.shares, 0);
  const pub = Math.max(0, tot - named);
  return { list, pub, tot, player: playerShares / tot };
}

/** 議決権比率による支配力（会社法を参考に簡略化した区分） */
export function controlOf(pct: number): { id: 'full' | 'special' | 'majority' | 'block' | 'minor' | 'none'; name: string; desc: string } {
  if (pct >= 0.9999) return { id: 'full', name: '完全所有', desc: 'すべての議案を単独で決められる' };
  if (pct >= 2 / 3) return { id: 'special', name: '特別決議も単独で可決', desc: '合併・定款変更などの重要議案も単独で可決できる（3分の2以上）' };
  if (pct > 0.5) return { id: 'majority', name: '過半数を支配', desc: '取締役の選任・配当など通常の議案は単独で決められる。重要議案は他の株主の賛成が必要' };
  if (pct > 1 / 3) return { id: 'block', name: '拒否権あり', desc: '合併・定款変更などの重要議案を単独で否決できる（3分の1超）。通常の議案は他の株主の協力が必要' };
  if (pct >= 0.1) return { id: 'minor', name: '有力な少数株主', desc: '経営には他の株主との協力が必要。経営陣の交代を求められることがある' };
  return { id: 'none', name: '少数株主', desc: '経営への影響力は限られる' };
}

/** 増資：プレマネーの評価額から1株の価格を決め、新株の数を求める（希薄化の計算） */
export function issueMath(preMoney: number, sharesBefore: number, raise: number) {
  const price = preMoney / Math.max(1, sharesBefore);
  const newShares = Math.max(1, Math.round(raise / Math.max(1e-9, price)));
  const post = preMoney + raise;
  return { price, newShares, post, after: sharesBefore + newShares, dilution: newShares / (sharesBefore + newShares) };
}

export const playerHolder = (f: Firm): Holder | undefined => f.holders.find((h) => h.kind === 'player');

/** 業種の定常状態の利益率の目安（調整用。拠点が立ち上がり、人員が足り、品質が平均のとき） */
export function steadyMargin(d: FirmIndDef): number {
  if (!d.unitRev) return 0;
  const labor = d.staff * d.wage;
  const dep = d.unitCost / d.life;
  const base = d.base ?? 1;
  const rev = d.unitRev * base;
  return (rev * d.gm - labor - d.fixed - dep) / rev - d.rd - d.ad;
}
