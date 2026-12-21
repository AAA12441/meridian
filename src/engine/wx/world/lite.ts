import { applyTerrViews } from '../geopolitics/war/terr';
import { geoLite } from '../geopolitics/replaced';
// 追加の国・地域の経済シミュレーション（v18。詳細22か国以外の177か国・地域）
// ・処理レベル：標準（毎日）と簡易（5日ごと。同じ式を5日分まとめて進める）。プレイヤーが事業を持つ国・出来事が起きている国は標準に上げる。
// ・詳細シミュレーションの世界（成長・物価・米国とユーロ圏の金利・為替・資源価格・世界の株価）を読み、各国の産業・資源・為替制度で反応する。
// ・乱数は独自（s.wx.lite.rs）。詳細シミュレーションの乱数列は変えない。詳細の世界へは、国際組織の決定（産油量の調整など）だけが日々の受け皿を通して届く。
// ・成長は「所得が低いほど追いつく余地が大きい」収束型で、潜在成長率と景気の振れ幅に上限があるため、複利だけで極端な規模にならない。
import { SeededRng, gauss } from '../../rng';
import type { CommodityId, CountryId, Phase, WxState } from '../types';
import type { MacroInputs } from '../model';
import { YEAR, MONTH, QUARTER, nominalGdp } from '../model';
import { LITE_DEFS, WORLD_MAP, WORLD, ratingIdx, type WorldDef } from './registry';

export interface LitePol { k: PolKind; until: number; size: number; law?: number }
export type PolKind = 'stimulus' | 'austerity' | 'taxcut' | 'taxhike' | 'infra' | 'subsidy' | 'fdi' | 'tariff' | 'exportban' | 'jobs' | 'ease' | 'tighten';
export const POL_NAME: Record<PolKind, string> = {
  stimulus: '財政出動', austerity: '財政再建', taxcut: '減税', taxhike: '増税', infra: 'インフラ投資', subsidy: '産業補助金', fdi: '外国企業の誘致',
  tariff: '関税の引き上げ', exportban: '輸出規制', jobs: '雇用対策', ease: '金融緩和', tighten: '金融引き締め',
};
/** 出来事の効果（年率・%ポイント。期間中ずっと効く） */
export interface LiteFx { g?: number; inf?: number; fx?: number; stk?: number; tour?: number; exp?: number; fdi?: number }
export interface LiteEv { id: number; tpl: string; iso: string; d: number; until: number; title: string; body: string; tone: 'pos' | 'neg' | 'neu'; fx: LiteFx; imp: 1 | 2 | 3; org?: string }

export interface LiteC {
  iso: string;
  y: number; pl: number; pop: number; popG: number; pot: number;
  gap: number; gS: number; g: number;
  infl: number; ie: number; u: number; rate: number;
  debt: number; def: number;
  fx: number; stk: number; stkY: number;
  exp: number; imp: number; fdi: number;
  tech: number; infra: number; stab: number; rating: number;
  phase: Phase; pd: number;
  tour: number;
  pol: LitePol[];
  /** 最後に計算した日（簡易レベルは5日ごと） */
  at: number;
  /** 固定相場の切り下げ（1=基準。切り下げの出来事で上がる） */
  dv?: number;
  /** 通貨の下落率（年率%・半年ほどで平滑化。物価への波及に使う） */
  dS?: number;
  /** 需要のショック（ゆっくり減衰する。景気の波の元） */
  sh?: number;
}
export interface LiteAnn { y: number; d: number; v: Record<string, number[]> }
export interface LiteState {
  v: 1;
  rs: [number, number, number, number];
  start: number;
  last: number;
  c: LiteC[];
  /** 追加の商品（詳細の世界にない品目）：国際価格（米ドル建て・初期=基準） */
  comm: { id: ExtraComm; p: number; base: number; hist: number[] }[];
  /** 毎年の記録（ランキングの推移用。直近21年は毎年、それより前は5年ごと） */
  ann: LiteAnn[];
  /** 発生中・最近の出来事（最大120件） */
  ev: LiteEv[];
  nextEv: number;
  cool: Record<string, number>;
  /** 国際組織の加盟国（基準時点から変化する） */
  orgs: Record<string, string[]>;
  /** 制裁を受けている国（解除日） */
  sanc: Record<string, number>;
  /** 自由貿易協定で下がった関税（組織 id → 期限） */
  fta: Record<string, number>;
  /** 世界の株価指数の前日値（各国の株価の共通要因） */
  wStk: number;
}
export type ExtraComm = 'nickel' | 'cobalt' | 'soy' | 'corn';
export const EXTRA_COMM: { id: ExtraComm; name: string; base: number; unit: string }[] = [
  { id: 'nickel', name: 'ニッケル', base: 21500, unit: 'ドル/トン' },
  { id: 'cobalt', name: 'コバルト', base: 33000, unit: 'ドル/トン' },
  { id: 'soy', name: '大豆', base: 13.5, unit: 'ドル/ブッシェル' },
  { id: 'corn', name: 'トウモロコシ', base: 5.3, unit: 'ドル/ブッシェル' },
];

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const r2 = (v: number) => Math.round(v * 100) / 100;
const r4 = (v: number) => Math.round(v * 1e4) / 1e4;

/** 世界の状態（詳細シミュレーションから読む） */
export interface LiteInputs {
  worldGrowth: number; worldInfl: number; worldStress: number; tension: number;
  usRate: number; usInfl: number; ecbRate: number; usGap: number; euGap: number; cnGrowth: number;
  usdYen: number; eurYen: number; inrYen: number; zarYen: number; sgdYen: number; audYen: number; chfYen: number;
  /** 資源の価格の基準比（log）。詳細の世界の13品目＋追加の4品目 */
  px: Record<string, number>;
  energyYoY: number; foodYoY: number;
  worldStkRet: number;
}

export function liteInputs(w: WxState, inp: MacroInputs): LiteInputs {
  const f = (id: CountryId) => w.countries.find((c) => c.id === id)!;
  const us = f('armelia'), de = f('eisen'), cn = f('huaron');
  const px: Record<string, number> = {};
  for (const c of w.comms) px[c.id] = Math.log(Math.max(1e-9, c.price) / Math.max(1e-9, c.base));
  for (const c of w.lite?.comm ?? []) px[c.id] = Math.log(c.p / c.base);
  return {
    worldGrowth: inp.worldGrowth, worldInfl: inp.worldInfl, worldStress: inp.worldStress, tension: w.tension,
    usRate: us.rate, usInfl: us.infl, ecbRate: de.rate, usGap: us.gap, euGap: de.gap, cnGrowth: cn.growth,
    usdYen: us.fx, eurYen: de.fx, inrYen: f('indra').fx, zarYen: f('kalahari').fx, sgdYen: f('meridia').fx, audYen: f('ocia').fx, chfYen: f('alpina').fx,
    px, energyYoY: inp.energyYoY, foodYoY: inp.foodYoY,
    worldStkRet: w.lite ? Math.log(Math.max(1, w.world.stk) / Math.max(1, w.lite.wStk || w.world.stk)) : 0,
  };
}

/** 為替制度ごとの通貨の基準（米ドル以外にそろえる通貨） */
const ANCHOR: Record<string, 'INR' | 'ZAR' | 'SGD' | 'AUD' | 'CHF' | 'EUR'> = {
  BT: 'INR', NP: 'INR', LS: 'ZAR', NA: 'ZAR', SZ: 'ZAR', BN: 'SGD', KI: 'AUD', NR: 'AUD', TV: 'AUD', LI: 'CHF',
};
function anchorPerUsd(a: 'INR' | 'ZAR' | 'SGD' | 'AUD' | 'CHF' | 'EUR', I: LiteInputs): number {
  // 1米ドルあたりのアンカー通貨（＝円/ドル ÷ 円/アンカー）
  const yen = a === 'EUR' ? I.eurYen : a === 'INR' ? I.inrYen : a === 'ZAR' ? I.zarYen : a === 'SGD' ? I.sgdYen : a === 'AUD' ? I.audYen : I.chfYen;
  return I.usdYen / Math.max(1e-9, yen);
}
const BASE_ANCHOR: Record<string, number> = { EUR: 0.92, INR: 82.6, ZAR: 18.5, SGD: 1.34, AUD: 1.51, CHF: 0.9 };

export function newLite(seed: number, day: number): LiteState {
  const rng = new SeededRng((seed ^ 0x5eed11) >>> 0);
  const c: LiteC[] = LITE_DEFS.map((d) => ({
    iso: d.iso, y: 100, pl: 1, pop: d.pop, popG: d.popG, pot: d.pot,
    gap: clamp((d.growth - d.pot) * 0.6, -3, 3), gS: 0, g: d.growth,
    infl: d.infl, ie: clamp(d.infl * 0.7 + d.target * 0.3, -2, 200), u: d.unemp, rate: d.rate,
    debt: d.debt, def: d.deficit,
    fx: d.perUsd, stk: d.mkt > 0 ? 1000 : 0, stkY: d.mkt > 0 ? 1000 : 0,
    exp: d.gdpUsd * d.expPct / 100, imp: d.gdpUsd * d.impPct / 100, fdi: d.gdpUsd * (d.mkt >= 2 ? 0.025 : 0.015) * (1 - d.entry / 150),
    tech: d.tech, infra: d.infra, stab: d.stab, rating: ratingIdx(d.rating, d.gdpPc),
    phase: 'expansion', pd: 0, tour: 1, pol: [], at: day - 1,
  }));
  return { v: 1, rs: rng.s, start: day, last: day - 1, c, comm: EXTRA_COMM.map((x) => ({ id: x.id, p: x.base, base: x.base, hist: [] })), ann: [], ev: [], nextEv: 1, cool: {}, orgs: {}, sanc: {}, fta: {}, wStk: 0 };
}

/** 旧セーブ・旧版の状態に足りない国を補う（国を足したときも） */
export function ensureLite(w: WxState, seed: number, day: number): LiteState {
  if (!w.lite) w.lite = newLite(seed, day);
  const L = w.lite;
  const have = new Set(L.c.map((x) => x.iso));
  if (have.size !== LITE_DEFS.length) {
    const fresh = newLite(seed, day);
    for (const c of fresh.c) if (!have.has(c.iso)) L.c.push(c);
  }
  L.comm ??= newLite(seed, day).comm;
  L.orgs ??= {}; L.sanc ??= {}; L.fta ??= {}; L.cool ??= {}; L.ev ??= []; L.ann ??= [];
  return L;
}

/** その国の資源・産業の交易条件（資源の価格が上がると輸出国は潤う） */
function terms(d: WorldDef, I: LiteInputs): number {
  let t = 0, wsum = 0;
  d.res.forEach((r, i) => { const p = I.px[r]; if (p === undefined) return; const wt = i === 0 ? 0.5 : i === 1 ? 0.3 : 0.2 / Math.max(1, d.res.length - 2); t += p * wt; wsum += wt; });
  const dep = clamp(d.expPct / 100, 0.05, 1) * (d.inds.includes('oil') || d.inds.includes('gas') || d.inds.includes('mining') ? 1.4 : 0.7);
  return wsum > 0 ? (t / wsum) * dep : 0;
}
const isEnergyExporter = (d: WorldDef) => d.res.includes('crude') || d.res.includes('natgas') || d.inds.includes('oil');

/** 地域の景気の牽引役（中国・米国・ユーロ圏の景気） */
function lead(d: WorldDef, I: LiteInputs): number {
  switch (d.region) {
    case 'ea': case 'sea': case 'oc': case 'ca': return (I.cnGrowth - 5) * 0.5;
    case 'na': case 'la': return I.usGap * 0.6;
    case 'eu': return I.euGap * 0.6;
    case 'me': return I.px.crude !== undefined ? I.px.crude * 2 : 0;
    default: return (I.cnGrowth - 5) * 0.25 + I.euGap * 0.25;
  }
}

/** 出来事・政策の効果の合計 */
/** v30：政治（法案の施行・選挙の反応）の効果。WorldEconomy.day() が stepLite の前に毎日入れ直す（保存しない） */
let POL_FX: Record<string, { g: number; inf: number; fx: number; stk: number }> = {};
export function setPolFx(m: Record<string, { g: number; inf: number; fx: number; stk: number }> | undefined) { POL_FX = m ?? {}; }
function effects(L: LiteState, c: LiteC, day: number): Required<LiteFx> {
  const out = { g: 0, inf: 0, fx: 0, stk: 0, tour: 0, exp: 0, fdi: 0 };
  const pf = POL_FX[c.iso];
  if (pf) { out.g += pf.g; out.inf += pf.inf; out.fx += pf.fx; out.stk += pf.stk; }
  for (const e of L.ev) if (e.iso === c.iso && e.until >= day) for (const k of Object.keys(e.fx) as (keyof LiteFx)[]) out[k] += e.fx[k] ?? 0;
  for (const p of c.pol) if (p.until >= day) {
    const s = p.size;
    if (p.k === 'stimulus') { out.g += 0.8 * s; out.inf += 0.25 * s; }
    else if (p.k === 'austerity') { out.g -= 0.5 * s; out.inf -= 0.1 * s; }
    else if (p.k === 'taxcut') { out.g += 0.5 * s; out.stk += 2 * s; }
    else if (p.k === 'taxhike') { out.g -= 0.35 * s; }
    else if (p.k === 'infra') { out.g += 0.4 * s; out.inf += 0.1 * s; }
    else if (p.k === 'subsidy') { out.g += 0.2 * s; out.exp += 1.5 * s; }
    else if (p.k === 'fdi') { out.fdi += 15 * s; out.g += 0.15 * s; }
    else if (p.k === 'tariff') { out.g -= 0.2 * s; out.inf += 0.3 * s; out.exp -= 2 * s; }
    else if (p.k === 'exportban') { out.exp -= 4 * s; out.g -= 0.15 * s; }
    else if (p.k === 'jobs') { out.g += 0.2 * s; }
  }
  const gf = geoLite(c.iso);
  if (gf) { out.g += gf.g; out.inf += gf.inf; out.fx += gf.fx; out.stk += gf.stk; out.tour += gf.tour; out.exp += gf.exp; out.fdi += gf.fdi; }
  if (L.sanc[c.iso] && L.sanc[c.iso] >= day) { out.g -= 1.5; out.fx += 12; out.exp -= 12; out.stk -= 8; out.fdi -= 30; }
  return out;
}

/** 1か国を dt 日分進める */
function stepOne(L: LiteC, S: LiteState, d: WorldDef, I: LiteInputs, r: SeededRng, day: number, dtDays: number) {
  const dt = dtDays / YEAR;
  const fx = effects(S, L, day);
  const open = clamp(d.expPct / 60, 0.15, 1.2);
  const tot = terms(d, I);
  const oilHit = isEnergyExporter(d) ? 0 : -(I.px.crude ?? 0) * clamp(0.6 - L.tech / 250, 0.15, 0.6);
  const neutral = L.ie + 1;
  const ratePull = clamp((d.regime === 'F' || d.regime === 'M' ? -0.15 : -0.08) * (L.rate - neutral), -2.5, 2.5);
  // 景気の需要要因（どれも平常時に0になるよう中心をそろえる。偏りがあると全世界が不況・好況に張り付くため）
  const drive = 0.45 * (I.worldGrowth - 2.8) * open + lead(d, I) * open * 0.8 + 2.5 * tot + 0.8 * oilHit + ratePull + fx.g + (L.tour - 1) * (d.inds.includes('tour') ? 3 : 1) - Math.max(0, I.worldStress - 0.15) * (1 - L.stab / 100) * 2;
  const vol = (0.9 + (100 - L.stab) / 60) * (d.mkt === 0 ? 1.2 : 1);
  const gap0 = L.gap;
  // 需要のショックは数か月かけて減衰する（景気の波）。需給ギャップはその積分なので日々は滑らかに動く
  L.sh = (L.sh ?? 0) * Math.exp(-dt * 2.5) + gauss(r) * vol * 1.6 * Math.sqrt(dt);
  L.gap = clamp(L.gap + dt * (drive + L.sh * 2.2 - L.gap / 1.1), -15, 10);
  const inst = clamp(L.pot + (L.gap - gap0) / dt, -30, 30);
  L.y *= Math.exp(inst / 100 * dt);
  L.g += (inst - L.g) * Math.min(1, dt * 1.2);
  L.gS += ((L.gap - gap0) / dt - L.gS) * Math.min(1, dt * 4);
  // 物価：期待インフレは目標へ（信認＝安定性）。需給・通貨安・エネルギーと食料・出来事
  const fxPrev = L.fx;
  const cred = clamp(L.stab / 100, 0.15, 0.95);
  // 高インフレは政策・国際支援・通貨改革で数年かけて落ち着く（信認が低いほど遅い）
  // 期待インフレが目標を大きく上回るほど強く戻す（12%から効き始め、40%で最大）。通貨安→物価→通貨安の循環が何十年も続かないように
  const disinf = clamp((L.ie - Math.max(12, d.target + 6)) / 28, 0, 1) * (0.35 + cred * 0.35);
  L.ie = clamp(L.ie + dt * (0.6 * cred * (d.target - L.ie) + disinf * (d.target - L.ie) + 0.4 * (L.infl - L.ie)), -2, 300);
  // 為替（1米ドルあたりの現地通貨）
  if (d.regime === 'E' || (d.regime === 'D' && d.ccy.code === 'EUR')) L.fx = anchorPerUsd('EUR', I);
  else if (d.regime === 'X') L.fx = (d.perUsd / BASE_ANCHOR.EUR) * anchorPerUsd('EUR', I) * (L.dv ?? 1);
  else if (ANCHOR[d.iso]) { const a = ANCHOR[d.iso]; L.fx = (d.perUsd / BASE_ANCHOR[a]) * anchorPerUsd(a, I) * (L.dv ?? 1); }
  else if (d.regime === 'P' || d.regime === 'D' || d.regime === 'C') L.fx = d.perUsd * (L.dv ?? 1); // 固定・他国通貨：切り下げの出来事のときだけ動く
  else {
    const managed = d.regime === 'M';
    const fair = d.perUsd * L.pl / Math.max(0.2, plUs(I, S));
    const rr = (L.rate - L.infl) - (I.usRate - I.usInfl);
    // 物価の差の分だけ通貨は下がり、購買力平価から離れすぎると戻る。実質金利が高いと買われ、資源高・格付け・世界の不安でも動く
    const z = (L.infl - I.usInfl) / 100 - 0.012 * clamp(rr, -20, 20) - 0.15 * tot + 0.35 * Math.log(fair / L.fx) + (L.rating - 4) * 0.004 * (1 + I.worldStress * 3) + fx.fx / 100;
    const sig = (0.05 + (100 - L.stab) / 100 * 0.12) * (managed ? 0.45 : 1);
    L.fx = clamp(L.fx * Math.exp(z * dt * (managed ? 0.8 : 1) + gauss(r) * sig * Math.sqrt(dt)), d.perUsd * 0.02, d.perUsd * 1e7);
  }
  // 通貨の下落率は半年ほどで平滑化してから物価に波及させる（日々の値動きをそのまま年率にすると物価が暴れるため）
  const depNow = Math.log(L.fx / fxPrev) * 100; // この期間の下落率（%）
  const al = 1 - Math.exp(-dt / 0.35);
  L.dS = (L.dS ?? 0) + al * (depNow / Math.max(dt, 1e-9) - (L.dS ?? 0));
  const energy = clamp((I.energyYoY + I.foodYoY) / 2, -30, 60);
  L.infl = clamp(L.ie + 0.3 * L.gap + clamp(L.dS, -30, 150) * (d.regime === 'F' || d.regime === 'M' ? 0.2 : 0.05) + energy * clamp(0.06 - L.tech / 2500, 0.015, 0.06) + fx.inf, -6, 500);
  L.pl *= Math.exp(L.infl / 100 * dt);
  // 雇用
  L.u = clamp(L.u + dt * 2.2 * ((d.unemp - 0.45 * L.gap) - L.u), 0.3, 45);
  // 財政：景気・政策・金利。債務は名目成長で薄まる
  const n = L.g + L.infl;
  const polDef = L.pol.reduce((a, p) => a + (p.until >= day ? (p.k === 'stimulus' ? -1 : p.k === 'infra' ? -0.6 : p.k === 'taxcut' ? -0.5 : p.k === 'austerity' ? 1 : p.k === 'taxhike' ? 0.6 : p.k === 'jobs' ? -0.3 : p.k === 'subsidy' ? -0.3 : 0) * p.size : 0), 0);
  L.def = clamp(L.def + dt * (0.5 * (d.deficit + polDef + 0.35 * L.gap - 0.02 * Math.max(0, L.rate - 5) * L.debt / 10 - L.def)) + (isEnergyExporter(d) ? tot * dt * 4 : 0), -20, 15);
  L.debt = clamp(L.debt + dt * (-L.def - clamp(n, -30, 60) * L.debt / 100), 0, 400);
  // 株価（市場がある国）：世界の株価と自国の景気・物価・出来事
  if (L.stk > 0) {
    const beta = d.mkt === 3 ? 0.9 : d.mkt === 2 ? 1.1 : 0.6;
    const ret = beta * I.worldStkRet * dtDays + (L.g - L.pot) / 100 * dt * 1.5 + (L.infl * 0.8 + 3) / 100 * dt + fx.stk / 100 * dt - (L.dS! > 0 ? L.dS! / 100 * dt * 0.3 : 0) + gauss(r) * (0.12 + (100 - L.stab) / 300) * (d.mkt === 1 ? 1.3 : 1) * Math.sqrt(dt);
    L.stk = clamp(L.stk * Math.exp(clamp(ret, -0.4, 0.4)), 1, 1e9);
  }
  L.tour += (1 + fx.tour / 100 - L.tour) * Math.min(1, dt * 3);
  L.fdi = Math.max(0, L.fdi + dt * (gdpUsd(L, d) * (0.02 + (100 - (d.entry)) / 4000 + fx.fdi / 1000) * (L.stab / 70) - L.fdi) * 0.8);
  L.pop *= Math.exp(L.popG / 100 * dt);
  L.at = day;
}

/** 米国の物価水準（追加国の購買力平価の基準。米国の物価で毎日伸ばす） */
function plUs(I: LiteInputs, S: LiteState): number { return Math.exp(((S.last - S.start) / YEAR) * I.usInfl / 100) ; }

/** 名目GDP（十億米ドル） */
export function gdpUsd(c: LiteC, d: WorldDef = WORLD_MAP[c.iso]): number {
  return d.gdpUsd * (c.y / 100) * c.pl * (d.perUsd / Math.max(1e-9, c.fx));
}

function classify(c: LiteC, d: WorldDef): Phase {
  if (c.infl > 60 || (c.rating >= 8 && c.gap < -2)) return 'crisis';
  if (c.gap < -4) return 'depression';
  if (c.gap > 2.2 && c.infl > d.target + 3) return 'overheat';
  if (c.gap > 1.2 && c.gS > 0) return 'boom';
  if (c.gap < -0.8 && c.gS < -0.6) return 'recession';
  if (c.gS < -0.6) return 'slowdown';
  if (c.gap < 0) return c.phase === 'recession' && c.gS < -0.2 ? 'recession' : 'recovery';
  return 'expansion';
}

/** 中央銀行（月1回）：為替制度ごと。変動・管理相場は物価と景気で、固定・共通通貨はアンカーの金利に連動 */
function centralBank(c: LiteC, d: WorldDef, I: LiteInputs) {
  const spread = d.regime === 'E' ? 0 : d.regime === 'X' || (d.regime === 'D' && d.ccy.code === 'EUR') ? d.rate - 4.5 : d.rate - 5.5;
  if (d.regime === 'E') { c.rate = r2(I.ecbRate); return; }
  if (d.regime === 'X' || (d.regime === 'D' && d.ccy.code === 'EUR')) { c.rate = r2(Math.max(0, I.ecbRate + spread)); return; }
  if (d.regime === 'P' || d.regime === 'D' || d.regime === 'C') { c.rate = r2(Math.max(0, I.usRate + spread)); return; }
  const risk = Math.max(0, c.rating - 3) * 0.6;
  const target = Math.max(0, 1 + c.infl + 0.5 * (c.infl - d.target) + 0.5 * c.gap + risk);
  const step = clamp((target - c.rate) * 0.35, -3, Math.max(3, c.infl / 6));
  if (Math.abs(step) >= 0.2) c.rate = r2(clamp(c.rate + Math.round(step * 4) / 4, 0, 150));
}

/** 政府（四半期）：景気・債務・雇用・インフラに応じて政策を選ぶ。短期と長期の効果が異なる */
function government(c: LiteC, d: WorldDef, r: SeededRng, day: number): LitePol | null {
  c.pol = c.pol.filter((p) => p.until >= day);
  if (c.pol.length >= 3) return null;
  const has = (k: PolKind) => c.pol.some((p) => p.k === k);
  const roll = r.next();
  let k: PolKind | null = null;
  if ((c.phase === 'recession' || c.phase === 'depression' || c.phase === 'crisis') && c.debt < 120 && !has('stimulus')) k = roll < 0.5 ? 'stimulus' : roll < 0.7 ? 'jobs' : roll < 0.85 ? 'taxcut' : null;
  else if (c.debt > 100 && c.phase !== 'recession' && !has('austerity')) k = roll < 0.25 ? 'austerity' : roll < 0.35 ? 'taxhike' : null;
  else if (c.infra < 55 && c.debt < 90 && !has('infra')) k = roll < 0.12 ? 'infra' : null;
  else if (c.u > d.unemp + 2 && !has('jobs')) k = roll < 0.3 ? 'jobs' : null;
  else if (c.fdi < gdpUsd(c, d) * 0.02 && !has('fdi')) k = roll < 0.08 ? 'fdi' : null;
  else if (c.tech < 60 && d.gdpUsd > 50 && !has('subsidy')) k = roll < 0.05 ? 'subsidy' : null;
  if (!k) return null;
  const p: LitePol = { k, until: day + (k === 'infra' ? YEAR * 2 : k === 'austerity' ? YEAR * 2 : YEAR), size: r2(0.6 + r.next() * 0.8) };
  c.pol.push(p);
  return p;
}

/** 長期（年1回）：人口の変化・高齢化・技術・インフラ・安定性・潜在成長率（所得が低いほど追いつきやすい） */
function yearly(c: LiteC, d: WorldDef, r: SeededRng) {
  const pc = gdpUsd(c, d) * 1e3 / Math.max(0.001, c.pop);
  const inc = clamp((Math.log10(Math.max(300, pc)) - 2.5) / 2.7, 0, 1);
  // 人口：所得が上がると増加率は下がる（少子化）。下限・上限つき
  c.popG = r2(clamp(c.popG - 0.02 - inc * 0.02 + gauss(r) * 0.02, -1.5, 3.5));
  const infraInv = c.pol.some((p) => p.k === 'infra') ? 2 : 0;
  const subs = c.pol.some((p) => p.k === 'subsidy') ? 1.2 : 0;
  c.infra = r2(clamp(c.infra + 0.3 + infraInv + (c.g - 2) * 0.1 - (c.stab < 30 ? 1 : 0), 3, 99));
  c.tech = r2(clamp(c.tech + 0.25 + subs + (c.fdi / Math.max(1, gdpUsd(c, d))) * 10 + (c.infra - c.tech) * 0.01 + gauss(r) * 0.3, 3, 99));
  c.stab = r2(clamp(c.stab + (d.stab - c.stab) * 0.1 + (c.infl > 30 ? -2 : 0) + (c.u > 20 ? -1.5 : 0) + gauss(r) * 2, 2, 98));
  const aging = c.popG < 0 ? c.popG * 0.6 : 0;
  c.pot = r2(clamp(0.8 + (1 - inc) * 4.4 * (0.4 + c.stab / 180) * (0.6 + c.infra / 250) + c.popG * 0.45 + aging + (c.tech - 50) * 0.01, -0.5, 7.5));
  // 格付け：債務・物価・安定性
  const score = (c.debt > 120 ? 2 : c.debt > 80 ? 1 : 0) + (c.infl > 25 ? 2 : c.infl > 10 ? 1 : 0) + (c.stab < 30 ? 2 : c.stab < 50 ? 1 : 0) - (inc > 0.7 ? 2 : inc > 0.5 ? 1 : 0);
  const target = clamp(ratingIdx(d.rating, d.gdpPc) + Math.round(score / 2) - 1, 0, 9);
  if (target > c.rating) c.rating++; else if (target < c.rating && r.next() < 0.5) c.rating--;
}

/** 追加の商品（ニッケル・コバルト・大豆・トウモロコシ）：需要は電気自動車・世界の景気・食料価格、供給はゆっくり追いつく */
function stepExtraComm(L: LiteState, I: LiteInputs, evDemand: Partial<Record<ExtraComm, number>>, r: SeededRng, w: WxState, day: number) {
  const ev = w.inds.find((x) => x.id === 'ev');
  const evG = ev ? ev.g : 5;
  for (const c of L.comm) {
    const dem = c.id === 'nickel' || c.id === 'cobalt' ? (evG - 8) / 100 * 0.5 + (I.worldGrowth - 3) / 100 : (I.worldGrowth - 3) / 200 + I.foodYoY / 400;
    const mr = -0.4 * Math.log(c.p / c.base);
    const sig = c.id === 'cobalt' ? 0.35 : c.id === 'nickel' ? 0.28 : 0.2;
    c.p = clamp(c.p * Math.exp((dem + mr + (evDemand[c.id] ?? 0)) / YEAR + gauss(r) * sig / Math.sqrt(YEAR)), c.base * 0.25, c.base * 5);
    if (day % 5 === 0) { c.hist.push(Math.round(c.p * 100) / 100); if (c.hist.length > 240) c.hist.shift(); }
  }
}

export interface LiteHost {
  /** プレイヤーが事業・投資をしている国（標準レベルで計算する） */
  active(): Set<string>;
}

/** 1日分（詳細の世界の日次処理のあとに呼ぶ） */
export function stepLite(w: WxState, L: LiteState, inp: MacroInputs, day: number, host: LiteHost, evDemand: Partial<Record<ExtraComm, number>> = {}): void {
  if (day <= L.last) return;
  L.last = day;
  const r = new SeededRng(L.rs);
  const I = liteInputs(w, inp);
  stepExtraComm(L, I, evDemand, r, w, day);
  const act = host.active();
  const evCty = new Set(L.ev.filter((e) => e.until >= day).map((e) => e.iso));
  for (const c of L.c) {
    const d = WORLD_MAP[c.iso];
    if (!d) continue;
    // 処理レベル：GDP 1,000億ドル以上・事業のある国・出来事の起きている国は毎日、それ以外は5日ごと
    const std = d.gdpUsd >= 100 || act.has(c.iso) || evCty.has(c.iso);
    const due = std || day - c.at >= 5;
    if (!due) continue;
    stepOne(c, L, d, I, r, day, Math.max(1, Math.min(10, day - c.at)));
    const ph = classify(c, d);
    if (ph !== c.phase) { c.phase = ph; c.pd = 0; } else c.pd += Math.max(1, day - c.at);
    if ((day + c.iso.charCodeAt(0)) % MONTH === 0) centralBank(c, d, I);
    if ((day + c.iso.charCodeAt(1)) % QUARTER === 0) government(c, d, r, day);
  }
  if (day > L.start && (day - L.start) % YEAR === 0) {
    for (const c of L.c) { const d = WORLD_MAP[c.iso]; if (d) yearly(c, d, r); c.stkY = c.stk; }
  }
  // 古い出来事・制裁の整理
  if (day % MONTH === 0) {
    L.ev = L.ev.filter((e) => e.until >= day - YEAR).slice(-50);
    for (const [k, v] of Object.entries(L.cool)) if (v < day) delete L.cool[k];
    for (const [k, v] of Object.entries(L.sanc)) if (v < day) delete L.sanc[k];
    for (const [k, v] of Object.entries(L.fta)) if (v < day) delete L.fta[k];
  }
  L.wStk = w.world.stk;
  L.rs = r.s;
  // 端数を丸めてセーブを軽くする（四半期ごと）
  if (day % MONTH === 0) for (const c of L.c) roundC(c);
}
function roundC(c: LiteC) {
  c.y = Number(c.y.toPrecision(5)); c.pl = Number(c.pl.toPrecision(5)); c.pop = r4(c.pop); c.gap = r2(c.gap); c.gS = r2(c.gS); c.g = r2(c.g); c.infl = r2(c.infl); c.ie = r2(c.ie); c.u = r2(c.u);
  c.debt = r2(c.debt); c.def = r2(c.def); c.fx = Number(c.fx.toPrecision(6)); c.stk = Number(c.stk.toPrecision(6)); c.exp = r2(c.exp); c.imp = r2(c.imp); c.fdi = r2(c.fdi); c.tour = r4(c.tour);
  c.stkY = Number(c.stkY.toPrecision(5)); if (c.sh !== undefined) c.sh = r2(c.sh); if (c.dS !== undefined) c.dS = r2(c.dS);
}

// ===================== すべての国の共通の見方（詳細・追加の両方） =====================
export interface CountryView {
  iso: string;
  def: WorldDef;
  detail?: CountryId;
  gdpUsd: number;     // 十億米ドル
  gdpPc: number;      // 米ドル
  growth: number; infl: number; unemp: number; rate: number; debt: number; deficit: number;
  pop: number; popG: number;
  fxPerUsd: number;   // 1米ドルあたりの現地通貨
  fxYen: number;      // 1現地通貨＝何円
  exp: number; imp: number; tb: number; // 十億米ドル（年率）
  stk: number;        // 株価指数（0は市場なし）
  stkYtd: number;     // 年初からの騰落率（%）
  mktCap: number;     // 株式市場の規模（十億米ドル・推定）
  tech: number; infra: number; stab: number; entry: number;
  wage: number;       // 平均賃金（年・米ドル・推定）
  fdi: number;        // 対内直接投資（十億米ドル・年率・推定）
  rating: number;
  phase: Phase;
  tour: number;
  pol: LitePol[];
  /** v42：領土の変更（割譲・占領）を反映する前の人口・GDP。変更がなければ無し */
  raw?: [number, number];
}

/** 一覧・ランキング・地図用に、すべての国を同じ形で読む */
export function viewAll(w: WxState): CountryView[] {
  const L = w.lite;
  const us = w.countries.find((c) => c.id === 'armelia');
  const usdYen = us ? us.fx : 150;
  const out: CountryView[] = [];
  for (const d of WORLD) {
    if (d.detail) {
      const c = w.countries.find((x) => x.id === d.detail);
      if (!c) continue;
      const gUsd = nominalGdp(c) * 1e3 / usdYen;
      const fxYen = d.detail === 'mizuho' ? 1 : c.fx;
      const pcScale = gUsd / Math.max(1, d.gdpUsd);
      const h4 = c.hist.length >= 4 ? c.hist[c.hist.length - 4].stk : c.stk;
      const stkYtd = (c.stk / Math.max(1e-9, h4) - 1) * 100;
      out.push({
        iso: d.iso, def: d, detail: d.detail, gdpUsd: gUsd, gdpPc: gUsd * 1e3 / Math.max(0.001, c.pop), growth: c.growth, infl: c.infl, unemp: c.unemp, rate: c.rate, debt: c.debt, deficit: c.deficit,
        pop: c.pop, popG: c.popG, fxPerUsd: usdYen / fxYen, fxYen, exp: c.exports * 1e3 / usdYen, imp: c.imports * 1e3 / usdYen, tb: c.tb * 1e3 / usdYen,
        stk: c.stk, stkYtd, mktCap: gUsd * (d.mkt === 3 ? 1.2 : d.mkt === 2 ? 0.6 : 0.2) * c.stkVal,
        tech: c.tech, infra: Math.round(clamp(d.infra * Math.pow(pcScale, 0.1), 3, 99)), stab: d.stab, entry: d.entry, wage: d.wage * pcScale, fdi: gUsd * 0.025 * (1 + c.foreign * 0.5),
        rating: c.rating, phase: c.phase, tour: c.tourism, pol: [],
      });
    } else if (L) {
      const c = L.c.find((x) => x.iso === d.iso);
      if (!c) continue;
      const g = gdpUsd(c, d);
      out.push({
        iso: d.iso, def: d, gdpUsd: g, gdpPc: g * 1e3 / Math.max(0.001, c.pop), growth: c.g, infl: c.infl, unemp: c.u, rate: c.rate, debt: c.debt, deficit: c.def,
        pop: c.pop, popG: c.popG, fxPerUsd: c.fx, fxYen: usdYen / c.fx, exp: c.exp, imp: c.imp, tb: c.exp - c.imp,
        stk: c.stk, stkYtd: c.stkY > 0 ? (c.stk / c.stkY - 1) * 100 : 0, mktCap: c.stk > 0 ? g * (d.mkt === 3 ? 1.2 : d.mkt === 2 ? 0.6 : 0.15) * (c.stk / 1000) / Math.max(0.2, c.pl * (d.perUsd / c.fx)) : 0,
        tech: c.tech, infra: c.infra, stab: c.stab, entry: d.entry, wage: d.wage * (g / Math.max(0.001, d.gdpUsd)) / Math.max(0.2, c.pop / d.pop), fdi: c.fdi,
        rating: c.rating, phase: c.phase, tour: c.tour, pol: c.pol,
      });
    }
  }
  applyTerrViews(out, w.geo?.war);
  return out;
}

/** 年1回の記録（ランキングの推移用）：直近21年は毎年、それより前は5年ごとに間引く */
export const ANN_KEYS = ['gdp', 'pc', 'g', 'pop', 'exp', 'tech', 'mkt', 'wage', 'infl', 'fdi', 'debt'] as const;
export function recordAnnual(w: WxState, day: number, year: number) {
  const L = w.lite;
  if (!L) return;
  const v: Record<string, number[]> = {};
  for (const c of viewAll(w)) v[c.iso] = [c.gdpUsd, c.gdpPc, c.growth, c.pop, c.exp, c.tech, c.mktCap, c.wage, c.infl, c.fdi, c.debt].map((x) => Number(x.toPrecision(3)));
  L.ann.push({ y: year, d: day, v });
  // セーブ容量のため：直近2年は毎年、それより前は5年ごと（10年・20年前との比較はいちばん近い記録を使う）
  const recent = L.ann.slice(-2), old = L.ann.slice(0, -2).filter((a) => a.y % 5 === 0);
  L.ann = [...old.slice(-10), ...recent];
}
