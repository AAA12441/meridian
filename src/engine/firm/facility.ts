// v26：施設投資（見積もり・シミュレーション・助言・建設〜売却）。
// ・見積もりと助言は乱数を使わず、会社の状態を変えない（同じ状況なら同じ結果）。表示する予測は「見込み」で、確定した収益ではない
// ・お金は会社の現金（f.cash）だけが動く。投資は固定資産（施設の土地・建物・設備）として計上し、建物と設備は毎日減価償却する
// ・費用は国・地域（地価・人件費）、資材価格、建設需要、物価、為替、規模、技術水準、景気で変わる（世界経済の現在の値から計算）
import { convLinked } from '../features';
import { abroadFactors } from './abroad';
import { FIRM_IND, HQ_CITIES, type FirmIndDef } from './industries';
import { annualize, balance, clamp, loanTerms, metrics, MONTH, needStaff, opCf, TAX_RATE, ttm, wageK, YEAR, type Ctx } from './model';
import { DOM_LOC_MAP, DOM_LOCS, EFF_CAP, FAC_MAP, ROLE_NAME, SIZE_K, TECH_K, facsOf, sizeLabel, type FacDef, type FacSize } from './facdata';
import { capOn, condK, facBook, facCapNom, facQ, utilAt, utilRel } from './facrun';
import type { Facility, Firm, Segment } from './types';
import type { FirmSim, Res } from './sim';

const ok = (): Res => ({ ok: true });
const ng = (error: string): Res => ({ ok: false, error });
const man = (v: number) => {
  const a = Math.abs(v), s = v < 0 ? '−' : '';
  if (a >= 1e12) return `${s}${(a / 1e12).toFixed(2)}兆円`;
  if (a >= 1e8) return `${s}${(a / 1e8).toFixed(a >= 1e10 ? 0 : 1)}億円`;
  return `${s}${Math.round(a / 1e4).toLocaleString('ja-JP')}万円`;
};
const pc = (v: number, d = 0) => `${(v * 100).toFixed(d)}%`;
/** 1区分に建てられる施設の上限 */
export const FAC_LIMIT = 24;
/** 予測の期間（か月）。ゲームの1年＝12か月（1か月＝20日） */
export const HORIZON = 60;

// ================================================================ 建設地・費用の指標
export interface LocInfo { id: string; name: string; land: number; wage: number; dem: number; note: string; overseas: boolean; infra: number; politics: number }
/** 区分で選べる建設地（国内の区分は国内の都市、海外の区分はその国だけ） */
export function locsFor(sim: FirmSim, s: Segment): LocInfo[] {
  if (s.cty) {
    const c = sim.ctx().cond?.(s.cty);
    const name = c?.name ?? s.cty;
    return [{ id: s.cty, name, overseas: true, land: clamp(c?.rent ?? 1, 0.1, 4), wage: clamp(c?.wage ?? 1, 0.05, 3), dem: 1, infra: c?.infra ?? 70, politics: c?.politics ?? 30, note: c ? `人件費は日本の${pc(c.wage)}・地価（賃料）は${pc(c.rent)}・インフラ ${c.infra}/100・政治リスク ${c.politics}/100` : '現地の条件' }];
  }
  return DOM_LOCS.map((l) => ({ ...l, overseas: false, infra: 90, politics: 5 }));
}
export function locOf(sim: FirmSim, s: Segment, id?: string): LocInfo {
  const ls = locsFor(sim, s);
  return ls.find((l) => l.id === id) ?? (s.cty ? ls[0] : ls.find((l) => l.id === '名古城')!);
}
/** 会社の本社の都市を、既定の建設地にする */
export function defaultLoc(f: Firm, s: Segment): string { return s.cty ?? (DOM_LOC_MAP[f.hq] ? f.hq : HQ_CITIES.includes(f.hq) ? f.hq : '名古城'); }

export interface CostIdx {
  cpi: number; land: number; mat: number; cons: number; wageR: number; yen: number; rate: number; infl: number; state: string;
}
/** 費用の指標（開始時＝1）。世界経済・国内経済・不動産市場の現在の値 */
export function costIdx(ctx: Ctx): CostIdx {
  const c = ctx.cost?.() ?? { land: 1, mat: 1, cons: 0.9 };
  return {
    cpi: ctx.cpi, land: clamp(c.land, 0.4, 3), mat: clamp(c.mat, 0.5, 2.5), cons: clamp(c.cons, 0.5, 1.4),
    wageR: wageK(ctx) / Math.max(1e-6, ctx.cpi), yen: clamp(ctx.yenWeak, 0.5, 2), rate: ctx.rate, infl: ctx.infl, state: ctx.state,
  };
}
const consF = (ix: CostIdx) => clamp(1 + (ix.cons - 0.9) * 0.6 + (ix.state === 'boom' || ix.state === 'bubble' ? 0.04 : ix.state === 'crisis' || ix.state === 'recession' || ix.state === 'bust' ? -0.05 : 0), 0.85, 1.2);

/** 建設期間（日）：施設の大きさで決まる。人が中心の業種は短い（従来の拠点の計算と同じ式） */
export function facBuildDays(d: FirmIndDef, def: FacDef, size: FacSize, loc: LocInfo): number {
  const base = Math.max(1e6, d.unitCost * def.cost);
  const k = d.group === 'tech' && base < 10e8 ? 0.45 : d.group === 'service' ? 0.7 : 1;
  const days = clamp((15 + Math.log10(base / 1e6) * 40) * k, 10, 360) * def.days * SIZE_K.days[size] * (loc.overseas ? 1.15 + (100 - loc.infra) / 400 : loc.id === '北都' ? 1.08 : 1);
  return Math.round(clamp(days, 8, 540));
}

export interface CostLines { land: number; bld: number; eq: number; other: number; total: number }
interface CostOv { land?: number; mat?: number; wage?: number; cons?: number; fx?: number; cpi?: number; size?: number; tech?: number }
/** 費用の内訳（ov で指標を1にして比べると、その要因でいくら変わったかが分かる） */
function lines(d: FirmIndDef, def: FacDef, size: FacSize, tech: 0 | 1, loc: LocInfo, ix: CostIdx, ov: CostOv = {}): CostLines {
  const sz = ov.size ?? SIZE_K.cost[size];
  const B = d.unitCost * def.cost * sz;
  const cpi = ov.cpi ?? ix.cpi;
  const landF = ov.land ?? loc.land * ix.land;
  const matF = ov.mat ?? ix.mat;
  const wageF = ov.wage ?? ix.wageR * loc.wage;
  const cons = ov.cons ?? consF(ix);
  const fxF = ov.fx ?? 1 + def.imp * (ix.yen - 1);
  const techF = ov.tech ?? (tech ? TECH_K.eq : 1);
  const abroad = loc.overseas ? 1.1 : 1;
  const land = B * def.mix[0] * landF * cpi;
  const bld = B * def.mix[1] * cpi * (0.45 * matF + 0.4 * wageF + 0.15) * cons * abroad;
  const eq = B * def.mix[2] * cpi * fxF * (0.85 + 0.15 * matF) * techF * (loc.overseas ? 1.08 * (loc.infra < 50 ? 1.1 : 1) : 1);
  const other = B * def.mix[3] * cpi * cons * (loc.overseas ? 1.6 : 1);
  const r = (x: number) => Math.round(x);
  const L = { land: r(land), bld: r(bld), eq: r(eq), other: r(other), total: 0 };
  L.total = L.land + L.bld + L.eq + L.other;
  return L;
}

/** 施設の能力・人員・維持費・効果（規模・技術水準・地域の補正後） */
function specOf(d: FirmIndDef, def: FacDef, size: FacSize, tech: 0 | 1, loc: LocInfo) {
  const ek = SIZE_K.eff[size] * (tech ? TECH_K.eff : 1);
  const demK = d.group === 'service' || d.group === 'finance' ? loc.dem : 1 + (loc.dem - 1) * 0.2;
  return {
    cap: def.role === 'cap' ? def.cap * SIZE_K.cap[size] * (tech ? TECH_K.cap : 1) : 0,
    staff: Math.round(d.staff * def.staffK * SIZE_K.staff[size] * 10) / 10,
    fixU: def.fixedK * SIZE_K.fixed[size],
    ramp: def.role === 'cap' ? Math.round(d.ramp * SIZE_K.ramp[size]) : def.role === 'eff' ? 40 : 1,
    lifeE: d.life * def.life * (tech ? TECH_K.life : 1),
    lifeB: clamp(d.life * 2.5, 15, 45),
    locDem: demK, locWage: loc.wage,
    gmAdj: def.gmAdj + (tech ? TECH_K.gm : 0), revK: def.revK,
    eff: def.role === 'eff' ? { gm: (def.gm ?? 0) * ek, rev: (def.rev ?? 0) * ek, cut: (def.cut ?? 0) * ek, cov: (def.cov ?? 3) * SIZE_K.cov[size] } : undefined,
    q: def.role === 'rd' ? (def.q ?? 5) * ek : undefined,
  };
}

// ================================================================ 区分の事業環境（operateDay と同じ式。ゆらぎは入れない）
interface SegEnv {
  /** 能力1つ・1日あたりの売上（平常の稼働率・立ち上がり済み・人員充足） */
  perCap: number;
  gm: number; dem: number; qm: number;
  /** 拠点1つ・1日の固定費（物価・為替・進出方法の補正後）と、1人1日の人件費 */
  fixUnit: number; wageDay: number;
  /** 区分の公称の能力（稼働中）・建設中を含む能力 */
  T: number; Tplan: number;
  /** 実績との差の補正 */
  calib: number;
}
function segEnv(sim: FirmSim, f: Firm, s: Segment, ctx: Ctx): SegEnv {
  const d = FIRM_IND[s.ind];
  const ind = ctx.ind(d.wx), ev = ctx.evFx(d.wx);
  let dem = 1 + d.beta * ((ctx.gdp - 2) * 0.035 + ctx.senti * 0.05);
  dem *= clamp(1 + ind.dg * 0.5 + (ind.util - 0.9) * 0.4, 0.7, 1.35);
  dem *= 1 - clamp(d.rate * (ctx.rate - 2) * 0.012, -0.12, 0.15);
  if (d.id === 'hotel' || d.id === 'airline') dem *= 1 + (ctx.tourism - 1) * 0.6;
  if (ctx.state === 'crisis' || ctx.state === 'bust') dem *= 1 - 0.06 * d.beta;
  let fxm = 1, mkt = d.market;
  if (s.cty) {
    const c = ctx.cty(s.cty);
    fxm = c.fxIdx;
    dem *= 1 + (c.growth - 2) * 0.03 * Math.max(0.3, d.beta) - (c.phase === 'crisis' || c.phase === 'depression' ? 0.1 : 0);
    mkt = d.market * c.gdpRatio;
  } else fxm = 1 + d.exp * (ctx.yenWeak - 1) * 0.7;
  let ab: ReturnType<typeof abroadFactors> | null = null;
  if (s.cty && s.mode) { const cc = ctx.cond?.(s.cty); if (cc) ab = abroadFactors(s.mode, cc, d); }
  const segShare = (s.rev30 * (YEAR / MONTH) / 1.5) / Math.max(1, mkt * ctx.cpi);
  const sat = 1 / (1 + Math.pow(segShare / Math.max(0.01, d.shareCap), 4));
  const qm = 0.75 + f.quality / 200, bm = 0.92 + f.brand / 600;
  const policyPrice = f.policy === 'share' ? 0.97 : f.policy === 'margin' ? 1.02 : 1;
  const policyVol = f.policy === 'share' ? 1.06 : f.policy === 'margin' ? 0.97 : 1;
  // 顧客が積み上がる業種：いまの顧客の水準（実績の補正用）と、立ち上がり後の水準（見込み用）
  const baseNow = d.base ? Math.max(0.25, s.base) : 1;
  const baseSteady = d.base ? Math.max(baseNow, d.base * (0.6 + f.quality / 125)) : 1;
  const k0 = (d.unitRev / YEAR) * dem * qm * bm * sat * fxm * ev.rev * policyVol * ctx.cpi * (ab ? ab.rev : 1) * (f.fit ?? 1);
  const perCap = k0 * baseSteady;
  let gm = d.gm * policyPrice + ind.dm * 0.6 - d.oil * (ctx.oil / 100 - 1) - (ev.cost - 1) * (1 - d.gm) + clamp(segShare * 0.15, 0, 0.03) + (ab ? ab.gmAdj : 0);
  gm = clamp(gm, 0.02, 0.97);
  const fl = s.fac ?? [];
  const T = s.units * (s.k ?? 1) + facCapNom(fl);
  const Tplan = T + s.building.length + fl.reduce((a, x) => a + (x.st === 'build' && x.cap > 0 ? x.cap : 0), 0);
  // 実績との差：区分がひと月以上動いていれば、実際の売上と式の売上の比で補正する（0.6〜1.4倍）
  let calib = 1;
  const mature = Math.pow(clamp(s.age / d.ramp, 0.05, 1), 0.7);
  const w = s.units * (s.k ?? 1) * mature + fl.reduce((a, x) => a + (capOn(x) ? x.cap * x.revK * x.locDem * utilRel(x.size, dem * x.locDem) * Math.pow(clamp((sim.day - x.done) / Math.max(1, x.ramp), 0.05, 1), 0.7) * condK(x) : 0), 0);
  // 人手不足による売上の減少は補正に含めない（施設の人員はそろえる前提。人員の助言は別に出す）
  const need = Math.max(1e-6, needStaff(f));
  const capRate = Math.pow(clamp(f.emp / need, 0.1, 1), 0.8);
  if (w > 0.2 && s.rev30 > 0 && s.age > MONTH * 2) calib = clamp(s.rev30 / Math.max(1, k0 * baseNow * capRate * w * MONTH), 0.6, 1.4);
  const fixUnit = (d.fixed / YEAR) * ctx.cpi * (s.cty ? fxm : 1) * (ab ? ab.fixed : 1);
  return { perCap, gm, dem, qm, fixUnit, wageDay: (d.wage * wageK(ctx)) / YEAR, T, Tplan, calib };
}

// ================================================================ 見積もり
export interface QuoteOpts { def: string; size: FacSize; tech: 0 | 1; loc?: string }
export type Level = '低' | '中' | '高';
export interface ScenPath {
  id: 'opt' | 'std' | 'pess'; name: string;
  /** 前提（需要・建設費・立ち上がり） */
  dem: number; costK: number; rampK: number;
  /** 月ごと（0＝今月の投資直後。HORIZON か月）：会社の現金・会社の売上・会社の営業利益・施設の売上・施設の営業利益・稼働率 */
  cash: number[]; rev: number[]; op: number[]; facRev: number[]; facOp: number[]; util: number[];
  /** 立ち上がり後の月間：売上・営業利益・回収額（税引後＋減価償却） */
  steady: { rev: number; op: number; cf: number; util: number };
  /** 回収までの月数（初期投資を回収できない場合は null）・期間中の最小の現金・資金ショート */
  payM: number | null; minCash: number; short: boolean; thin: boolean;
  total: number;
}
export interface Factor { name: string; value: string; delta: number; note: string }
export interface Quote {
  def: FacDef; size: FacSize; tech: 0 | 1; loc: LocInfo;
  title: string; roleName: string; effect: string;
  cost: CostLines; factors: Factor[];
  /** 必要人員（人）・月間の人件費・月間の維持費（人件費を除く）・月間の減価償却 */
  staff: number; laborMo: number; fixedMo: number; depMo: number;
  buildDays: number; startDay: number;
  /** 能力（拠点何個分）：施設の追加分・区分の投資前と投資後。効率化・研究開発は効果の説明 */
  capAdd: number; capBefore: number; capAfter: number;
  /** 効率化：効果が及ぶ割合（区分の規模に対して）・上限に達して効かない分 */
  cover?: number; marginal?: number;
  scen: ScenPath[];
  std: ScenPath;
  payYears: number | null;
  risk: { level: Level; score: number; reasons: string[] };
  timing: { label: '投資に適した時期' | '平常' | '慎重に検討する時期'; score: number; reasons: string[] };
  shortfall: { level: Level; text: string };
  cashNow: number; cashAfter: number; minCash: number;
  /** 実行できない理由（なければ undefined） */
  block?: string;
  /** 借入で賄う場合：年利・年間の利息・建設期間中の利息 */
  borrow: { rate: number; interestYr: number; buildInterest: number; cap: number };
  /** 投資前と投資後（立ち上がり後の標準シナリオ・年換算） */
  compare: { k: string; before: number; after: number; good: 'up' | 'down' }[];
  advice: FacAdvice[];
}

const SCEN: { id: ScenPath['id']; name: string; dem: number; costK: number; rampK: number }[] = [
  { id: 'opt', name: '楽観', dem: 1.12, costK: 1, rampK: 0.85 },
  { id: 'std', name: '標準', dem: 1, costK: 1, rampK: 1 },
  { id: 'pess', name: '悲観', dem: 0.8, costK: 1.08, rampK: 1.35 },
];

/** 効率化の効果の合計（上限つき・効果の及ぶ割合つき） */
function effSum(xs: { gm: number; rev: number; cut: number; cov: number; k: number }[], T: number) {
  let gm = 0, rev = 0, cut = 0;
  if (T <= 0) return { gm, rev, cut };
  for (const x of xs) { const w = Math.min(1, x.cov / T) * x.k; gm += x.gm * w; rev += x.rev * w; cut += x.cut * w; }
  return { gm: Math.min(EFF_CAP.gm, gm), rev: Math.min(EFF_CAP.rev, rev), cut: Math.min(EFF_CAP.cut, cut) };
}

/** 施設投資の見積もり（実行前に表示する情報のすべて）。会社の状態は変えない */
export function facQuote(sim: FirmSim, f: Firm, s: Segment, o: QuoteOpts): Quote | null {
  const def = FAC_MAP[o.def];
  if (!def || def.ind !== s.ind) return null;
  const d = FIRM_IND[s.ind];
  const size: FacSize = def.sizes ? o.size : 1;
  const tech = o.tech ? 1 : 0;
  const ctx = sim.ctx();
  const ix = costIdx(ctx);
  const loc = locOf(sim, s, o.loc ?? defaultLoc(f, s));
  const cost = lines(d, def, size, tech, loc, ix);
  const sp = specOf(d, def, size, tech, loc);
  const env = segEnv(sim, f, s, ctx);
  const day = sim.day;
  const buildDays = facBuildDays(d, def, size, loc);
  const Bm = Math.max(1, Math.ceil(buildDays / MONTH));
  const lifeB = sp.lifeB, lifeE = sp.lifeE;
  const depMo = ((cost.bld + cost.other) / lifeB + cost.eq / lifeE) / 12;
  const laborMo = sp.staff * env.wageDay * MONTH;
  const fixedMo = env.fixUnit * MONTH * sp.fixU + sp.staff * env.wageDay * MONTH * (sp.locWage - 1);
  const m = metrics(f);
  const fl = s.fac ?? [];

  // ---- 立ち上がり後の月間の効果（シナリオの需要の倍率 kD）
  let cover: number | undefined, marginal: number | undefined;
  const legStaff = d.staff * s.units * (s.k ?? 1);
  const Tafter = env.Tplan + sp.cap;
  const effNow = effSum(fl.filter((x) => x.eff && x.st !== 'idle').map((x) => ({ ...x.eff!, k: condK(x) })), Math.max(env.Tplan, 1e-9));
  const effNew = sp.eff ? effSum([...fl.filter((x) => x.eff && x.st !== 'idle').map((x) => ({ ...x.eff!, k: condK(x) })), { ...sp.eff, k: 1 }], Math.max(env.Tplan, 1e-9)) : effNow;
  const qNow = Math.min(EFF_CAP.q, facQ(f) + f.segs.reduce((a, z) => a + (z.fac ?? []).reduce((b, x) => b + (x.q && x.st === 'build' ? x.q : 0), 0), 0));
  const qAdd = sp.q ? Math.min(EFF_CAP.q, qNow + sp.q) - qNow : 0;
  const steadyOf = (kD: number) => {
    if (def.role === 'cap') {
      const util = utilAt(size, env.dem * kD * sp.locDem);
      const rev = env.perCap * env.calib * MONTH * sp.cap * sp.revK * sp.locDem * utilRel(size, env.dem * kD * sp.locDem) * kD;
      const gp = rev * clamp(env.gm + effNow.gm + sp.gmAdj, 0.02, 0.97);
      return { rev, gp, util };
    }
    const segRev = env.perCap * env.calib * MONTH * Math.max(0, env.Tplan) * kD;
    if (def.role === 'eff') {
      const dg = effNew.gm - effNow.gm, dr = effNew.rev - effNow.rev, dc = effNew.cut - effNow.cut;
      const rev = segRev * dr;
      const gp = rev * env.gm + segRev * dg + dc * legStaff * env.wageDay * MONTH;
      const cov = sp.eff!.cov;
      return { rev, gp, util: env.Tplan > 0 ? Math.min(1, env.Tplan / cov) : 0 };
    }
    // 研究開発：会社全体の売上に効く（品質の上乗せ。効果は少しずつ）
    const firmRev = Math.max(m.rev / 12, segRev) * kD;
    const rev = firmRev * (qAdd / 200) / Math.max(0.5, env.qm);
    return { rev, gp: rev * env.gm, util: qAdd > 0 ? 1 : 0 };
  };
  if (def.role === 'eff') {
    cover = env.Tplan > 0 ? Math.min(1, env.Tplan / sp.eff!.cov) : 0;
    const full = (sp.eff!.gm + sp.eff!.rev + sp.eff!.cut) * Math.max(cover, 1e-9);
    const got = (effNew.gm - effNow.gm) + (effNew.rev - effNow.rev) + (effNew.cut - effNow.cut);
    marginal = full > 0 ? clamp(got / full, 0, 1) : 0;
  } else if (def.role === 'rd') marginal = sp.q ? qAdd / sp.q : 0;

  // ---- 会社全体の現在の姿（月間）
  const { p, days } = ttm(f);
  const baseRev = m.rev / 12, baseOp = m.op / 12;
  const principal = f.loans.reduce((a, l) => a + (l.ext ? 0 : l.pay), 0);
  const baseCf = annualize(opCf(p), days) / 12 - principal;
  const gmF = m.rev > 0 ? clamp(m.gross / m.rev, 0.1, 0.9) : env.gm;
  const minCash = sim.minCash(f);

  const scen: ScenPath[] = SCEN.map((sc) => {
    const total = Math.round(cost.total * sc.costK);
    const st = steadyOf(sc.dem);
    const opSteady = st.gp - fixedMo - laborMo - depMo * sc.costK;
    const kB = 1 + (sc.dem - 1) * clamp(d.beta, 0.2, 1.6) * 0.6;
    const bRev = baseRev * kB, bOp = baseOp + baseRev * (kB - 1) * gmF, bCf = baseCf + baseRev * (kB - 1) * gmF * 0.7;
    const ramp = sp.ramp * sc.rampK;
    const mat = (t: number) => {
      if (t <= Bm) return 0;
      const a = (t - Bm) * MONTH - MONTH / 2;
      return def.role === 'cap' ? Math.pow(clamp(a / Math.max(1, ramp), 0.05, 1), 0.7) : def.role === 'eff' ? clamp(a / ramp, 0, 1) : 1 - Math.exp(-0.004 * a);
    };
    const cash: number[] = [f.cash - total], rev: number[] = [bRev], op: number[] = [bOp], facRev: number[] = [0], facOp: number[] = [0], util: number[] = [0];
    let c = f.cash - total, cum = 0, payM: number | null = null, minC = c;
    for (let t = 1; t <= 600; t++) {
      const k = mat(t);
      let fr: number, fo: number;
      if (t <= Bm) { fr = 0; fo = -laborMo * 0.3; }
      else { fr = st.rev * k; fo = st.gp * k - fixedMo - laborMo - depMo * sc.costK; }
      const cf = (fo > 0 ? fo * (1 - TAX_RATE) : fo) + (t > Bm ? depMo * sc.costK : 0);
      cum += cf;
      if (payM === null && cum >= total) payM = t;
      if (t <= HORIZON) {
        c += bCf + cf;
        minC = Math.min(minC, c);
        cash.push(c); rev.push(bRev + fr); op.push(bOp + fo); facRev.push(fr); facOp.push(fo); util.push(def.role === 'cap' ? st.util * k : Math.min(1, st.util) * k);
      } else if (payM !== null) break;
    }
    return { ...sc, cash, rev, op, facRev, facOp, util, steady: { rev: st.rev, op: opSteady, cf: (opSteady > 0 ? opSteady * (1 - TAX_RATE) : opSteady) + depMo * sc.costK, util: st.util }, payM, minCash: minC, short: minC < 0, thin: minC < minCash, total };
  });
  const std = scen[1];
  const payYears = std.payM === null ? null : std.payM / 12;

  // ---- 実行できるか
  let block: string | undefined;
  if (f.state !== 'active') block = '会社が経営中ではありません';
  else if (!sim.controls(f)) block = '経営権がないため、投資を決められません';
  else if (convLinked(s.ind) || d.id === 'holding') block = 'この事業には施設を建てられません';
  else if (!sim.unlocked(f, def.role === 'cap' ? 'unit' : 'capex')) block = `${def.role === 'cap' ? '施設の建設' : '設備投資（効率化・研究開発）'}は会社が「${def.role === 'cap' ? '創業期' : 'スタートアップ'}」の段階から行えます`;
  else if (fl.length >= FAC_LIMIT) block = `1つの事業に建てられる施設は${FAC_LIMIT}までです（使っていない施設を売却すると建てられます）`;
  else if (f.cash < cost.total) block = `会社の現金 ${man(f.cash)} が初期投資 ${man(cost.total)} に ${man(cost.total - f.cash)} 足りません（借入・増資で資金を用意してください）`;

  // ---- 借入で賄う場合
  const lt = loanTerms(f, ctx, sim.homeStress(), false);
  const borrow = { rate: lt.rate, interestYr: cost.total * lt.rate / 100, buildInterest: cost.total * lt.rate / 100 * (buildDays / YEAR) * 0.5, cap: lt.cap };

  // ---- 要因ごとの影響（その要因が平常（＝1）だった場合との差）
  const base = cost.total;
  const dOf = (ov: CostOv) => base - lines(d, def, size, tech, loc, ix, ov).total;
  const factors: Factor[] = [
    { name: s.cty ? '地価（現地の賃料水準）' : '地価', value: `平常の${pc(loc.land * ix.land)}`, delta: dOf({ land: 1 }), note: s.cty ? `${loc.name}の地価・賃料の水準` : `${loc.name}の地価（全国平均の${pc(loc.land)}）×不動産市場の地価の動き（${pc(ix.land)}）` },
    { name: '資材価格', value: `${pc(ix.mat)}`, delta: dOf({ mat: 1 }), note: '鉄鉱石・銅の国際価格（円換算・開始時＝100%）' },
    { name: '人件費（建設工事）', value: `${pc(ix.wageR * loc.wage)}`, delta: dOf({ wage: 1 }), note: `物価を除いた賃金の水準×建設地の賃金（${pc(loc.wage)}）` },
    { name: '建設需要・景気', value: `${pc(consF(ix))}`, delta: dOf({ cons: 1 }), note: `建設業の稼働率 ${pc(ix.cons)}。工事が混んでいると高く、不況のときは安い` },
    { name: '為替（輸入設備）', value: `${pc(1 + def.imp * (ix.yen - 1))}`, delta: dOf({ fx: 1 }), note: `設備の${pc(def.imp)}が輸入。円安だと高くなる（基軸通貨の円建て価格 ${pc(ix.yen)}）` },
    { name: '物価（インフレ）', value: `${pc(ix.cpi)}`, delta: dOf({ cpi: 1 }), note: `開始時からの物価の上昇。いまの物価上昇率は年${ix.infl.toFixed(1)}%` },
    { name: '規模', value: `${SIZE_K.cost[size]}倍`, delta: dOf({ size: 1 }), note: `中規模を1とした費用。能力は${SIZE_K.cap[size]}倍（大きいほど能力あたりは安い）` },
    { name: '技術水準', value: tech ? '最新鋭' : '標準', delta: dOf({ tech: 1 }), note: tech ? `設備費が${pc(TECH_K.eq - 1)}高いが、能力・効果が上がり寿命が延びる` : '標準的な設備' },
    { name: '金利（借入で賄う場合）', value: `年${borrow.rate.toFixed(2)}%`, delta: Math.round(borrow.buildInterest), note: `全額を借りたときの建設期間中の利息の目安（政策金利 ${ctx.rate.toFixed(2)}%）。初期投資の合計には含めない。完成後は年 約${man(borrow.interestYr)}` },
  ];

  // ---- リスク
  const reasons: string[] = [];
  let sc = 0;
  const ratio = cost.total / Math.max(1, f.cash);
  if (ratio >= 0.8) { sc += 25; reasons.push(`投資額が会社の現金の${pc(ratio)}を占めます`); } else if (ratio >= 0.5) { sc += 15; reasons.push(`投資額が会社の現金の${pc(ratio)}を占めます`); }
  const eq = balance(f).equity;
  if (eq > 0 && cost.total / eq >= 0.5) { sc += 10; reasons.push(`投資額が純資産の${pc(cost.total / eq)}にあたります`); }
  if (payYears === null) { sc += 30; reasons.push('標準シナリオでは初期投資を回収できない見込みです'); }
  else if (payYears > 8) { sc += 20; reasons.push(`回収に約${payYears.toFixed(1)}年かかります`); }
  else if (payYears > 5) { sc += 10; reasons.push(`回収に約${payYears.toFixed(1)}年かかります`); }
  if (scen[2].steady.op < 0) { sc += 15; reasons.push(`悲観シナリオ（需要${pc(SCEN[2].dem - 1)}）では施設の営業損益が月${man(scen[2].steady.op)}の赤字です`); }
  if (std.short) { sc += 35; reasons.push('標準シナリオでも資金が尽きる見込みです'); } else if (scen[2].short) { sc += 20; reasons.push('悲観シナリオでは資金が尽きる見込みです'); }
  if (d.vol >= 0.15) { sc += Math.round(d.vol * 40); reasons.push(`${d.name}は業績の振れ幅が大きい業種です`); }
  if (d.beta >= 1.3) { sc += 8; reasons.push(`${d.name}は景気の影響を大きく受けます`); }
  if (def.role === 'cap' && size === 2) { sc += 8; reasons.push(`大規模は需要が落ちると稼働率が大きく下がります（平常時 ${pc(SIZE_K.u0[2])}）`); }
  if (loc.overseas) { sc += Math.round(loc.politics * 0.15); if (loc.politics >= 40) reasons.push(`${loc.name}の政治リスク ${loc.politics}/100`); }
  if (marginal !== undefined && marginal < 0.4) { sc += 15; reasons.push(def.role === 'rd' ? '品質の上乗せが上限に近く、効果が小さくなります' : `事業の規模に対して効果が小さく（効果の及ぶ割合 ${pc(cover ?? 0)}・上限に達していない分 ${pc(marginal)}）、回収しにくい投資です`); }
  if (!reasons.length) reasons.push('目立ったリスクはありません（予測は需要と経済で変わります）');
  const risk = { level: (sc < 30 ? '低' : sc < 55 ? '中' : '高') as Level, score: Math.min(100, sc), reasons };

  // ---- 時期
  const neutral = lines(d, def, size, tech, loc, ix, { land: loc.land, mat: 1, wage: loc.wage, cons: 1, fx: 1 }).total;
  const costRatio = cost.total / Math.max(1, neutral);
  const indS = ctx.ind(d.wx);
  const bad = ctx.state === 'crisis' || ctx.state === 'recession' || ctx.state === 'bust' || ctx.gdp < 0;
  let ts = 50 + (1 - costRatio) * 150 - Math.max(0, ctx.rate - 2) * 8 + indS.dg * 100 * 2 + (ctx.gdp - 1.5) * 4 - (bad ? 12 : 0) + (ctx.infl > 3 ? 4 : 0);
  ts = Math.round(clamp(ts, 0, 100));
  const treasons = [
    `建設費の水準：平常の${pc(costRatio)}（地価・資材・人件費・建設需要・為替。物価の上昇分を除く）`,
    `政策金利 ${ctx.rate.toFixed(2)}%・借入の年利の目安 ${lt.rate.toFixed(2)}%`,
    `${d.name}の需要の伸び：平常より${indS.dg >= 0 ? '+' : ''}${pc(indS.dg, 1)}・業界の稼働率 ${pc(indS.util)}`,
    `景気：成長率 ${ctx.gdp.toFixed(1)}%${bad ? '（景気後退の局面）' : ''}・物価上昇率 ${ctx.infl.toFixed(1)}%${ctx.infl > 3 ? '（待つほど建設費が上がりやすい）' : ''}`,
  ];
  const timing = { label: (ts >= 62 ? '投資に適した時期' : ts >= 42 ? '平常' : '慎重に検討する時期') as Quote['timing']['label'], score: ts, reasons: treasons };

  const shortfall: Quote['shortfall'] = std.short ? { level: '高', text: `標準シナリオで約${HORIZON / 12}年のうちに現金が尽きます（最小 ${man(std.minCash)}）` }
    : scen[2].short ? { level: '中', text: `悲観シナリオでは現金が尽きます（最小 ${man(scen[2].minCash)}）。借入枠（${man(lt.cap)}）の確保を勧めます` }
    : scen[2].thin ? { level: '中', text: `悲観シナリオでは手元資金が月の経費の半月分（${man(minCash)}）を下回ります（最小 ${man(scen[2].minCash)}）` }
    : { level: '低', text: `悲観シナリオでも現金は ${man(scen[2].minCash)} 以上を保つ見込みです` };

  // ---- 投資前と投資後（年換算・立ち上がり後の標準シナリオ）
  const b = balance(f);
  const fixedAddYr = (fixedMo + laborMo + depMo) * 12;
  const compare: Quote['compare'] = [
    { k: '売上高（年）', before: m.rev, after: m.rev + std.steady.rev * 12, good: 'up' },
    { k: '営業利益（年）', before: m.op, after: m.op + std.steady.op * 12, good: 'up' },
    { k: '固定費（維持費・人件費・減価償却。年）', before: Math.max(0, m.rev - m.op - (m.rev - m.gross)), after: Math.max(0, m.rev - m.op - (m.rev - m.gross)) + fixedAddYr, good: 'down' },
    { k: '会社の現金（投資直後）', before: f.cash, after: f.cash - cost.total, good: 'up' },
    { k: '総資産', before: b.assets, after: b.assets, good: 'up' },
    { k: '固定資産（設備・施設）', before: b.ppe, after: b.ppe + cost.total, good: 'up' },
    { k: '必要な従業員', before: Math.round(needStaff(f)), after: Math.round(needStaff(f) + sp.staff), good: 'down' },
  ];

  const roleName = ROLE_NAME[def.role];
  const effect = def.role === 'cap'
    ? `能力が拠点${sp.cap.toFixed(2)}個分増えます（${d.unit}の能力 ${env.T.toFixed(1)} → ${(env.T + sp.cap).toFixed(1)}）。平常時の稼働率 ${pc(utilAt(size, sp.locDem * env.dem))}`
    : def.role === 'eff'
      ? `効果：${[sp.eff!.gm ? `粗利率 +${pc(sp.eff!.gm, 1)}` : '', sp.eff!.rev ? `売上 +${pc(sp.eff!.rev, 1)}` : '', sp.eff!.cut ? `必要人員 −${pc(sp.eff!.cut)}` : ''].filter(Boolean).join('・')}（拠点${sp.eff!.cov.toFixed(1)}個分まで。いまの事業の規模 ${env.Tplan.toFixed(1)}個分 → 効果の及ぶ割合 ${pc(cover ?? 0)}）`
      : `品質の目標 +${(sp.q ?? 0).toFixed(1)}点（会社全体。上限 +${EFF_CAP.q}点・いま +${qNow.toFixed(1)}点）。効果は少しずつ表れます`;
  const q: Quote = {
    def, size, tech, loc, title: `${def.name}・${def.sizes ? `${SIZE_NAME_OF(size)}${def.label ? `（${sizeLabel(def, size)}）` : ''}` : '標準'}${tech ? '・最新鋭' : ''}`,
    roleName, effect, cost, factors, staff: sp.staff, laborMo, fixedMo, depMo, buildDays, startDay: day + buildDays,
    capAdd: sp.cap, capBefore: env.T, capAfter: env.T + sp.cap, cover, marginal,
    scen, std, payYears, risk, timing, shortfall, cashNow: f.cash, cashAfter: f.cash - cost.total, minCash, block, borrow, compare, advice: [],
  };
  q.advice = facAdvice(sim, f, s, q);
  return q;
}
const SIZE_NAME_OF = (z: FacSize) => ['小規模', '中規模', '大規模'][z];

// ================================================================ 助言
export interface FacAdvice { id: string; tone: 'pos' | 'neg' | 'neu'; title: string; text: string }
/** 施設投資の助言（具体的な数値と理由つき）。q があればその投資について、なければ事業全体について */
export function facAdvice(sim: FirmSim, f: Firm, s: Segment, q?: Quote): FacAdvice[] {
  const out: FacAdvice[] = [];
  const ctx = sim.ctx();
  const fl = s.fac ?? [];
  const m = metrics(f);
  const monthCost = Math.max(1, (m.rev - m.op) / 12);
  if (q) {
    if (q.timing.label === '投資に適した時期') out.push({ id: 'timing', tone: 'pos', title: '現在は設備投資に適した時期です', text: `${q.timing.reasons[0]}。${q.timing.reasons[2]}。` });
    else if (q.timing.label === '慎重に検討する時期') out.push({ id: 'timing', tone: 'neg', title: 'いまは投資を急がない方がよい時期です', text: `${q.timing.reasons[0]}。${q.timing.reasons[3]}。` });
    const ratio = q.cost.total / Math.max(1, f.cash);
    if (ratio > 0.6 || q.cashAfter < q.minCash * 2) out.push({ id: 'cash', tone: 'neg', title: '手元資金に対して投資額が大きすぎます', text: `初期投資 ${man(q.cost.total)} は会社の現金 ${man(f.cash)} の${pc(ratio)}です。投資後の現金 ${man(q.cashAfter)} は、月の経費（約${man(monthCost)}）の${(Math.max(0, q.cashAfter) / monthCost).toFixed(1)}か月分です。${q.def.role === 'cap' ? `完成まで${Math.ceil(q.buildDays / MONTH)}か月、満額の売上まではさらに時間がかかります。` : ''}` });
    if (q.def.role === 'cap' && (q.std.steady.util < 0.8 || q.scen[2].steady.op < 0)) out.push({ id: 'demand', tone: 'neg', title: '現在の需要では施設を十分に活用できない可能性があります', text: `標準シナリオの稼働率は${pc(q.std.steady.util)}、悲観シナリオでは${pc(q.scen[2].steady.util)}です。悲観シナリオの施設の営業損益は月${man(q.scen[2].steady.op)}。${q.size === 2 ? '規模を小さくすると稼働率は上がり、損失の幅が小さくなります。' : ''}` });
    if (q.def.role === 'eff' && (q.cover ?? 0) < 0.5) out.push({ id: 'cover', tone: 'neg', title: '事業の規模に対して効果が小さい投資です', text: `この施設は拠点${(q.def.cov ?? 3) * SIZE_K.cov[q.size]}個分まで効果がありますが、いまの事業の規模は${q.capBefore.toFixed(1)}個分です（効果の及ぶ割合 ${pc(q.cover ?? 0)}）。先に能力を増やすか、規模を小さくしましょう。` });
    if (q.borrow.rate >= 4 || ctx.rate >= 3) out.push({ id: 'rate', tone: 'neg', title: '金利が高いため、借入による投資には注意してください', text: `借入の年利の目安は${q.borrow.rate.toFixed(2)}%（政策金利 ${ctx.rate.toFixed(2)}%）。初期投資の全額を借りると利息は年 約${man(q.borrow.interestYr)}で、施設の営業利益（標準・月${man(q.std.steady.op)}）の${q.std.steady.op > 0 ? pc(q.borrow.interestYr / 12 / q.std.steady.op) : '—'}を占めます。` });
    if (q.staff >= 1) {
      const gap = Math.round(needStaff(f) + q.staff - f.emp);
      if (gap > 0) out.push({ id: 'staff', tone: 'neu', title: `完成までに約${Math.round(q.staff)}人の採用が必要です`, text: `いまの従業員 ${f.emp}人に対し、投資後に必要な人数は約${Math.round(needStaff(f) + q.staff)}人です（失業率 ${ctx.unemp.toFixed(1)}%。低いほど採用に時間がかかります）。人手が足りないと売上が満額になりません。` });
    }
    if (q.payYears !== null && q.payYears <= 5 && q.risk.level !== '高' && !out.some((x) => x.tone === 'neg')) out.push({ id: 'good', tone: 'pos', title: '収益性の高い投資です', text: `標準シナリオで約${q.payYears.toFixed(1)}年で回収でき、立ち上がり後の営業利益は月 約${man(q.std.steady.op)}の見込みです。` });
  }
  // 既存施設：稼働率の高い施設は増設、老朽化した施設は更新を先に
  const hot = fl.filter((x) => capOn(x) && x.size < 2 && FAC_MAP[x.def]?.sizes && x.util > 0.93 && !x.up && sim.day - x.done > x.ramp);
  if (hot.length) {
    const x = hot[0];
    const e = expandQuote(sim, f, s, x);
    const nw = facQuote0(sim, f, s, x.def, (x.size + 1) as FacSize, x.tech, x.loc);
    if (e && nw) out.push({ id: 'expand', tone: 'pos', title: '既存施設の増設を推奨します', text: `${FAC_MAP[x.def].name}（${SIZE_NAME_OF(x.size)}）の稼働率が${pc(x.util)}で、能力が足りていません。増設の費用は約${man(e.cost)}で、同じ能力を新しく建てる（約${man(nw.total)}）より${man(nw.total - e.cost)}安く、工期も約${e.days}日と短く済みます。` });
  }
  const old = fl.filter((x) => x.st !== 'build' && x.cond < 45 && x.reno === undefined).sort((a, b) => a.cond - b.cond);
  if (old.length) {
    const x = old[0];
    const r = renoQuote(sim, f, x);
    out.push({ id: 'renew', tone: 'neg', title: '新規建設より既存設備の更新を優先してください', text: `${FAC_MAP[x.def]?.name ?? '施設'}の設備の状態が${Math.round(x.cond)}/100まで下がり、能力が${pc(1 - condK(x))}落ち、維持費が${pc(0.6 * (1 - x.cond / 100))}増えています。改修の費用は約${man(r.cost)}（工期 約${r.days}日）です。` });
  }
  const idle = fl.filter((x) => capOn(x) && sim.day - x.done > x.ramp * 1.5 && x.op30 < 0 && x.util < 0.6);
  if (idle.length) { const x = idle[0]; out.push({ id: 'lowutil', tone: 'neg', title: '稼働率の低い赤字の施設があります', text: `${FAC_MAP[x.def]?.name ?? '施設'}は稼働率${pc(x.util)}・月 約${man(x.op30)}の赤字です。需要が戻る見込みがなければ、休止（維持費を85%減らす）か売却を検討しましょう。` }); }
  return out;
}

/** 見積もりの費用だけ（助言の比較用・軽い計算） */
function facQuote0(sim: FirmSim, f: Firm, s: Segment, defId: string, size: FacSize, tech: 0 | 1, loc: string): CostLines | null {
  const def = FAC_MAP[defId]; if (!def) return null;
  return lines(FIRM_IND[s.ind], def, size, tech, locOf(sim, s, loc), costIdx(sim.ctx()));
}

// ================================================================ 施設の操作
/** 施設の役割・能力の一覧（画面の選択肢） */
export function facChoices(s: Segment) { return facsOf(s.ind); }

function newFacility(sim: FirmSim, f: Firm, s: Segment, q: Quote): Facility {
  const d = FIRM_IND[s.ind];
  const sp = specOf(d, q.def, q.size, q.tech, q.loc);
  const ix = costIdx(sim.ctx());
  const bld = q.cost.bld + q.cost.other;
  return {
    id: sim.st.next++, def: q.def.id, size: q.size, tech: q.tech, loc: q.loc.id, st: 'build', start: sim.day, done: sim.day + q.buildDays,
    land: q.cost.land, bld, eq: q.cost.eq, bldBook: bld, eqBook: q.cost.eq, li: ix.land * ix.cpi * q.loc.land, cond: 100,
    cap: sp.cap, staff: sp.staff, fixU: sp.fixU, ramp: sp.ramp, lifeB: sp.lifeB, lifeE: sp.lifeE, locDem: sp.locDem, locWage: sp.locWage,
    gmAdj: sp.gmAdj, revK: sp.revK, ...(sp.eff ? { eff: sp.eff } : {}), ...(sp.q ? { q: sp.q } : {}),
    spent: q.cost.total, cumRev: 0, cumOp: 0, cumCf: 0, rev30: 0, op30: 0, util: 0,
    plan: { rev: Math.round(q.std.steady.rev), op: Math.round(q.std.steady.op), pay: q.payYears === null ? -1 : Math.round(q.payYears * 10) / 10, total: q.cost.total },
  };
}

/** 施設を建設する（会社の現金から初期投資を払い、固定資産に計上する） */
export function buildFacility(sim: FirmSim, f: Firm, s: Segment, o: QuoteOpts): Res & { fac?: Facility } {
  if (!f.segs.includes(s)) return ng('事業が見つかりません');
  const q = facQuote(sim, f, s, o);
  if (!q) return ng('その施設はこの事業では建てられません');
  if (o.loc && !locsFor(sim, s).some((l) => l.id === o.loc)) return ng('その場所には建設できません');
  if (q.block) return ng(q.block);
  const x = newFacility(sim, f, s, q);
  f.cash -= q.cost.total; f.today.capex += q.cost.total;
  (s.fac ??= []).push(x);
  f.empTarget = Math.max(f.empTarget, Math.round(needStaff(f)));
  sim.note(f, `${FIRM_IND[s.ind].name}：${q.title}の建設を始めました（${q.loc.name}・${man(q.cost.total)}・完成まで約${q.buildDays}日）`, 'neu', 'fac');
  sim.h.changed();
  return { ok: true, fac: x };
}

/** 増設の見積もり（1段階大きい規模へ。費用は規模の差額の1.1倍、工期は新設の6割） */
export function expandQuote(sim: FirmSim, f: Firm, s: Segment, x: Facility): { cost: number; days: number; land: number; bld: number; eq: number; capAdd: number; staffAdd: number } | null {
  const def = FAC_MAP[x.def];
  if (!def || !def.sizes || x.size >= 2) return null;
  const d = FIRM_IND[s.ind];
  const loc = locOf(sim, s, x.loc);
  const ix = costIdx(sim.ctx());
  const a = lines(d, def, x.size, x.tech, loc, ix), b = lines(d, def, (x.size + 1) as FacSize, x.tech, loc, ix);
  const k = 1.1;
  const land = Math.max(0, b.land - a.land) * k, bld = Math.max(0, b.bld + b.other - a.bld - a.other) * k, eq = Math.max(0, b.eq - a.eq) * k;
  const sa = specOf(d, def, x.size, x.tech, loc), sb = specOf(d, def, (x.size + 1) as FacSize, x.tech, loc);
  return { cost: Math.round(land + bld + eq), days: Math.round(facBuildDays(d, def, (x.size + 1) as FacSize, loc) * 0.6), land, bld, eq, capAdd: sb.cap - sa.cap, staffAdd: sb.staff - sa.staff };
}
export function expandFacility(sim: FirmSim, f: Firm, s: Segment, id: number): Res {
  const x = s.fac?.find((y) => y.id === id);
  if (!x) return ng('施設が見つかりません');
  const bad = guard(sim, f); if (bad) return ng(bad);
  if (x.st !== 'run') return ng('稼働中の施設だけ増設できます');
  if (x.up) return ng('増設の工事中です');
  if (x.reno !== undefined) return ng('改修の工事中です');
  const e = expandQuote(sim, f, s, x);
  if (!e) return ng('これ以上大きくできません');
  if (f.cash < e.cost) return ng(`増設の費用 ${man(e.cost)} が会社の現金を超えています`);
  f.cash -= e.cost; f.today.capex += e.cost;
  x.land += e.land; x.bld += e.bld; x.bldBook += e.bld; x.eq += e.eq; x.eqBook += e.eq; x.spent += e.cost;
  x.up = { size: (x.size + 1) as FacSize, done: sim.day + e.days, cost: e.cost, from: sim.day };
  sim.note(f, `${FAC_MAP[x.def].name}の増設を始めました（${man(e.cost)}・約${e.days}日。工事中も稼働を続けます）`, 'neu', 'fac');
  sim.h.changed();
  return ok();
}

/** 改修の見積もり（設備の状態を100に戻す。費用は傷んだ分に比例） */
export function renoQuote(sim: FirmSim, f: Firm, x: Facility): { cost: number; days: number } {
  const ix = costIdx(sim.ctx());
  const def = FAC_MAP[x.def];
  const d = def ? FIRM_IND[def.ind] : FIRM_IND[f.ind];
  const priceK = ix.cpi * (0.6 + 0.4 * ix.mat);
  const cost = Math.round((x.bld + x.eq) * 0.4 * (1 - clamp(x.cond, 0, 100) / 100) * priceK + (x.bld + x.eq) * 0.02);
  const days = Math.max(10, Math.round((def ? clamp((15 + Math.log10(Math.max(1e6, d.unitCost * def.cost) / 1e6) * 40), 10, 360) * def.days : 60) * 0.25));
  return { cost, days };
}
export function renovateFacility(sim: FirmSim, f: Firm, s: Segment, id: number): Res {
  const x = s.fac?.find((y) => y.id === id);
  if (!x) return ng('施設が見つかりません');
  const bad = guard(sim, f); if (bad) return ng(bad);
  if (x.st === 'build') return ng('建設中の施設は改修できません');
  if (x.reno !== undefined) return ng('改修の工事中です');
  if (x.cond >= 90) return ng('設備の状態が良いため、改修の必要はありません');
  const r = renoQuote(sim, f, x);
  if (f.cash < r.cost) return ng(`改修の費用 ${man(r.cost)} が会社の現金を超えています`);
  f.cash -= r.cost; f.today.capex += r.cost;
  x.eq += r.cost * 0.6; x.eqBook += r.cost * 0.6; x.bld += r.cost * 0.4; x.bldBook += r.cost * 0.4; x.spent += r.cost;
  x.reno = sim.day + r.days; x.renoFrom = sim.day;
  sim.note(f, `${FAC_MAP[x.def]?.name ?? '施設'}の改修を始めました（${man(r.cost)}・約${r.days}日。工事中は能力が6割になります）`, 'neu', 'fac');
  sim.h.changed();
  return ok();
}

/** 休止：維持費を85%減らし、人員を外す。設備の帳簿価額の半分を減損（特別損失・現金は動かない） */
export function idleFacility(sim: FirmSim, f: Firm, s: Segment, id: number): Res {
  const x = s.fac?.find((y) => y.id === id);
  if (!x) return ng('施設が見つかりません');
  const bad = guard(sim, f); if (bad) return ng(bad);
  if (x.st !== 'run') return ng('稼働中の施設だけ休止できます');
  if (x.up || x.reno !== undefined) return ng('工事中は休止できません');
  const loss = Math.round(x.eqBook * 0.5);
  x.eqBook -= loss; f.today.extra -= loss;
  x.st = 'idle';
  f.empTarget = Math.max(0, Math.round(needStaff(f)));
  sim.note(f, `${FAC_MAP[x.def]?.name ?? '施設'}を休止しました（設備の減損 ${man(loss)}。現金は減りません）`, 'neg', 'fac');
  sim.h.changed();
  return ok();
}
export const reopenCost = (x: Facility) => Math.round(x.eq * 0.05);
export function reopenFacility(sim: FirmSim, f: Firm, s: Segment, id: number): Res {
  const x = s.fac?.find((y) => y.id === id);
  if (!x) return ng('施設が見つかりません');
  const bad = guard(sim, f); if (bad) return ng(bad);
  if (x.st !== 'idle') return ng('休止中の施設だけ再開できます');
  const c = reopenCost(x);
  if (f.cash < c) return ng(`再開の費用 ${man(c)} が会社の現金を超えています`);
  f.cash -= c; f.today.capex += c; x.eq += c; x.eqBook += c; x.spent += c;
  x.st = 'run'; x.done = sim.day - Math.round(x.ramp * 0.5);
  f.empTarget = Math.max(f.empTarget, Math.round(needStaff(f)));
  sim.note(f, `${FAC_MAP[x.def]?.name ?? '施設'}の稼働を再開しました（${man(c)}）`, 'pos', 'fac');
  sim.h.changed();
  return ok();
}

/** 売却額：土地は地価の動きを反映（手数料5%）、建物は帳簿価額の7割×状態、設備は帳簿価額の35%×状態。建設中は投資額の3割 */
export function salePrice(sim: FirmSim, f: Firm, x: Facility): { price: number; book: number } {
  const ix = costIdx(sim.ctx());
  const loc = DOM_LOC_MAP[x.loc]?.land ?? 1;
  const landNow = x.li > 0 ? x.land * (ix.land * ix.cpi * loc) / x.li : x.land;
  const mk = ix.state === 'crisis' || ix.state === 'bust' ? 0.85 : ix.state === 'recession' ? 0.92 : 1;
  const book = facBook(x);
  const c = clamp(x.cond, 0, 100) / 100;
  const price = x.st === 'build' ? x.land * 0.9 + (x.bldBook + x.eqBook) * 0.3 : (landNow * 0.95 + x.bldBook * 0.7 * (0.6 + 0.4 * c) + x.eqBook * 0.35 * (0.3 + 0.7 * c)) * mk;
  void f;
  return { price: Math.max(0, Math.round(price)), book };
}
export function sellFacility(sim: FirmSim, f: Firm, s: Segment, id: number, quiet = false): Res {
  const x = s.fac?.find((y) => y.id === id);
  if (!x) return ng('施設が見つかりません');
  if (!quiet) { const bad = guard(sim, f); if (bad) return ng(bad); }
  const { price, book } = salePrice(sim, f, x);
  f.cash += price; f.today.extra += price - book;
  s.fac = s.fac!.filter((y) => y !== x);
  f.empTarget = Math.max(0, Math.round(needStaff(f)));
  if (!quiet) sim.note(f, `${FAC_MAP[x.def]?.name ?? '施設'}を${man(price)}で売却しました（帳簿価額 ${man(book)}・売却損益 ${man(price - book)}）`, price >= book ? 'pos' : 'neg', 'fac');
  if (!quiet) sim.h.changed();
  return ok();
}
function guard(sim: FirmSim, f: Firm): string | null {
  if (f.state !== 'active') return '会社が経営中ではありません';
  if (!sim.controls(f)) return '経営権がないため、決められません';
  return null;
}

/** 日付が変わるときに1回（dayFirm から）：完成・増設・改修の完了と、老朽化 */
export function facDay(sim: FirmSim, f: Firm, day: number) {
  for (const s of f.segs) {
    if (!s.fac?.length) continue;
    const d = FIRM_IND[s.ind];
    for (const x of s.fac) {
      if (x.st === 'build' && x.done <= day) {
        x.st = 'run'; x.done = day;
        sim.note(f, `${d.name}：${FAC_MAP[x.def]?.name ?? '施設'}が完成し、稼働を始めました（満額の売上まで約${Math.round(x.ramp / MONTH)}か月）`, 'pos', 'fac');
      }
      if (x.up && x.up.done <= day) {
        const def = FAC_MAP[x.def];
        const oldCap = x.cap;
        if (def) {
          const sp = specOf(d, def, x.up.size, x.tech, locOf(sim, s, x.loc));
          x.cap = sp.cap; x.staff = sp.staff; x.fixU = sp.fixU; x.ramp = sp.ramp;
          if (sp.eff) x.eff = sp.eff; if (sp.q) x.q = sp.q;
        }
        x.size = x.up.size;
        // 増えた能力は立ち上がりから：古い能力の分だけ立ち上がった状態にする
        if (x.cap > 0 && oldCap > 0) x.done = Math.min(x.done, day - Math.round(x.ramp * (oldCap / x.cap)));
        x.up = undefined;
        f.empTarget = Math.max(f.empTarget, Math.round(needStaff(f)));
        sim.note(f, `${d.name}：${def?.name ?? '施設'}の増設が完了しました（${SIZE_NAME_OF(x.size)}）`, 'pos', 'fac');
      }
      if (x.reno !== undefined && x.reno <= day) { x.reno = undefined; x.renoFrom = undefined; x.cond = 100; sim.note(f, `${d.name}：${FAC_MAP[x.def]?.name ?? '施設'}の改修が完了しました（設備の状態 100/100）`, 'pos', 'fac'); }
      // 老朽化：設備の耐用年数の1.2倍で状態が0になる（休止中はゆっくり、改修中は進まない）
      if (x.st !== 'build' && x.reno === undefined) x.cond = Math.max(0, x.cond - (100 / (Math.max(1, x.lifeE) * YEAR * 1.2)) * (x.st === 'idle' ? 0.3 : 1));
    }
  }
}

/** 事業から撤退するとき：施設をすべて売却（売却額の合計を返す） */
export function sellAllFacilities(sim: FirmSim, f: Firm, s: Segment): number {
  let tot = 0;
  for (const x of [...(s.fac ?? [])]) { const p = salePrice(sim, f, x).price; sellFacility(sim, f, s, x.id, true); tot += p; }
  return tot;
}
/** 清算するときの回収額の目安（土地8割・建物と設備は帳簿価額の3割） */
export function facLiquidation(f: Firm): number {
  let a = 0;
  for (const s of f.segs) for (const x of s.fac ?? []) a += x.land * 0.8 + (x.bldBook + x.eqBook) * 0.3;
  return a;
}

// ================================================================ 画面・アドバイザー向けの要約
export interface FacRow {
  x: Facility; def: FacDef | undefined; name: string; sizeName: string; state: string;
  progress: number; util: number; revMo: number; opMo: number; fixedMo: number; book: number;
  spent: number; recovered: number; roi: number; cond: number; loss: boolean; low: boolean; locName: string;
}
export function facRows(sim: FirmSim, f: Firm, s: Segment): FacRow[] {
  const ctx = sim.ctx();
  const d = FIRM_IND[s.ind];
  const fixUnit = (d.fixed / YEAR) * ctx.cpi;
  const day = sim.day;
  return (s.fac ?? []).map((x) => {
    const def = FAC_MAP[x.def];
    const span = (a: number, b: number) => clamp((day - a) / Math.max(1, b - a), 0, 1);
    const progress = x.st === 'build' ? span(x.start, x.done) : x.up ? span(x.up.from ?? x.up.done - 60, x.up.done) : x.reno !== undefined ? span(x.renoFrom ?? x.reno - 30, x.reno) : 1;
    const state = x.st === 'build' ? '建設中' : x.st === 'idle' ? '休止中' : x.up ? '増設工事中' : x.reno !== undefined ? '改修中' : day - x.done < x.ramp ? '立ち上げ中' : '稼働中';
    const fixedMo = (x.st === 'build' ? 0 : fixUnit * x.fixU * (1 + 0.6 * (1 - x.cond / 100)) * (x.st === 'idle' ? 0.15 : 1)) * MONTH;
    const roi = x.spent > 0 ? x.cumCf / x.spent : 0;
    const ripe = x.st === 'run' && day - x.done > Math.min(x.ramp, MONTH * 6);
    return {
      x, def, name: def?.name ?? '施設', sizeName: def?.sizes ? `${SIZE_NAME_OF(x.size)}${def.label ? `（${sizeLabel(def, x.size)}）` : ''}` : '標準',
      state, progress, util: x.util, revMo: x.rev30, opMo: x.op30, fixedMo, book: facBook(x), spent: x.spent, recovered: x.cumCf, roi, cond: x.cond,
      loss: ripe && x.op30 < 0, low: ripe && x.cap > 0 && x.util < 0.7, locName: DOM_LOC_MAP[x.loc]?.name ?? (s.cty ? (ctx.cond?.(x.loc)?.name ?? x.loc) : x.loc),
    };
  });
}

/** 会社の施設の要約（アドバイザー・チャット向け：公開されている会社の数字だけ） */
export function facSummary(sim: FirmSim, f: Firm) {
  const rows = f.segs.flatMap((s) => facRows(sim, f, s).map((r) => ({ seg: FIRM_IND[s.ind].name, ...r })));
  const adv = f.segs.flatMap((s) => facAdvice(sim, f, s));
  const ctx = sim.ctx();
  const ix = costIdx(ctx);
  const main = f.segs.find((s) => facsOf(s.ind).length) ?? f.segs[0];
  const q0 = main ? facQuote(sim, f, main, { def: facsOf(main.ind)[0]?.id ?? '', size: 1, tech: 0 }) : null;
  return {
    count: rows.length, building: rows.filter((r) => r.x.st === 'build').length,
    spent: rows.reduce((a, r) => a + r.spent, 0), recovered: rows.reduce((a, r) => a + r.recovered, 0), book: rows.reduce((a, r) => a + r.book, 0),
    loss: rows.filter((r) => r.loss).map((r) => r.name), low: rows.filter((r) => r.low).map((r) => r.name), old: rows.filter((r) => r.cond < 45).map((r) => r.name),
    rows, advice: adv,
    costIdx: { land: ix.land, mat: ix.mat, cons: ix.cons, yen: ix.yen, cpi: ix.cpi, rate: ctx.rate },
    sample: q0 ? { seg: main ? FIRM_IND[main.ind].name : '', title: q0.title, total: q0.cost.total, payYears: q0.payYears, risk: q0.risk.level, timing: q0.timing, opMo: q0.std.steady.op, block: q0.block, advice: q0.advice } : null,
  };
}
