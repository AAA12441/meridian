// 標準銘柄の日々の計算（v20）。
// ・株価は1取引日に1回、v19 の株価モデル（pricemodel.ts）と同じ要素で動かす：市場（国内は詳細銘柄と同じ共通要因、
//   海外は国の株価指数）・業界（業界の衝撃と世界経済の業界株価要因）・企業固有（規模・業界・財務で大きさが変わる）・
//   為替（円換算）・適正価格への回帰。保有していなくても、画面を開いていなくても毎日動く。
// ・業績（売上・利益率・成長率）は毎日少しずつ、決算は四半期、配当は年1回、新規上場・倒産・買収は月1回。
// ・乱数は（シード, 日, 銘柄）から作る別の乱数。ゲームのほかの乱数列は変えない。
import { fatTail, gauss, SeededRng } from '../rng';
import { CYCLES, SECTOR_MAP } from '../data';
import { earningsReaction, idioDayVol, MKT_DAY, SEC_DAY, sectorRel, sizeVol } from '../pricemodel';
import { INDUSTRY_STATS } from '../market_stats';
import { growthPEFactor } from '../market';
import type { Company, GameState } from '../types';
import type { CountryView } from '../wx/world/lite';
import type { WxState } from '../wx/types';
import { INITIAL_COUNT, lcoDef, SUB_MAP, type LcoDef } from './catalog';

const YEAR = 240, MONTH = 20, QUARTER = 60;
/** 1銘柄の状態（セーブに入る。会社の設定は lcoDef(i) から作り直す） */
export interface LcoState {
  i: number;
  /** 株価（円）・発行済株式数・前日終値 */
  p: number; sh: number; pc: number;
  /** 売上（円・年）・営業利益率・成長率・負債（円） */
  rev: number; m: number; g: number; debt: number;
  /** 年間の1株配当（円）・状態（0上場 1経営危機）・上場日 */
  dps: number; st: 0 | 1; ld?: number;
  /** 1か月（20日）ごとの終値（最大13点＝約1年）と、直近の高値 */
  h: number[]; hi: number;
  /** 前回の決算の市場予想との差（表示用）・人気（出来高の目安） */
  sur?: number; pop?: number;
}
export interface LcoBook {
  v: 1; next: number; last: number;
  c: LcoState[];
  /** 前日の国の株価指数・為替（円）。国別の1日の騰落を出すために保存する */
  px?: Record<string, [number, number]>;
  /** 上場廃止の記録（直近40件） */
  log: { i: number; d: number; why: 'bankrupt' | 'tob' | 'merger' | 'mbo' | 'low'; p: number; by?: number }[];
  /** 格上げした（詳細銘柄にした）通し番号 */
  promoted: number[];
}

const r3 = (x: number) => Number(x.toPrecision(4));
const s3 = (x: number) => Number(x.toPrecision(3));
export function newLcoBook(day: number): LcoBook {
  const c: LcoState[] = [];
  for (let i = 0; i < INITIAL_COUNT; i++) c.push(initState(lcoDef(i), day));
  return { v: 1, next: INITIAL_COUNT, last: day - 1, c, log: [], promoted: [] };
}
function initState(d: LcoDef, day: number, ipo = false): LcoState {
  const x: LcoState = { i: d.idx, p: d.price, sh: d.shares, pc: d.price, rev: d.rev, m: d.m, g: d.g, debt: d.debt, dps: 0, st: d.arch === 'distress' ? 1 : 0, ld: ipo ? day : undefined, h: [d.price], hi: d.price };
  // 株価は適正価格の前後±約15%から始める（上場直後に大きく値上がりし続ける銘柄ができないように）
  const u = (((d.idx * 2654435761) >>> 0) % 1000) / 1000 - 0.5;
  const p = Math.max(20, r3(lcoFair(x, 1.5, d) * Math.exp(u * 0.3)));
  x.p = x.pc = x.hi = p; x.h = [p];
  return x;
}
export function ensureLco(s: GameState, day: number): LcoBook {
  if (!s.lco) s.lco = newLcoBook(day);
  return s.lco;
}

/** 財務の計算（すべて売上・利益率・負債・株数・株価から作る。独立した乱数の値は持たない） */
export interface LcoFin {
  cap: number; op: number; ni: number; assets: number; equity: number; eps: number; bps: number;
  per: number | null; pbr: number | null; roe: number | null; yld: number; payout: number | null; de: number;
  health: number; risk: number; rating: string;
}
const RATINGS = ['AAA', 'AA', 'A', 'BBB', 'BB', 'B', 'CCC', 'CC'];
export function lcoFin(x: LcoState, d = lcoDef(x.i)): LcoFin {
  const sub = SUB_MAP[d.sub];
  const op = x.rev * x.m;
  const interest = x.debt * 0.02 * (sub.lev > 0.8 ? 0.3 : 1); // 銀行・保険は負債（預金など）の利息を営業費用に含む
  const ni = (op - Math.max(0, interest - op * 0.05)) * (op > 0 ? 0.7 : 1);
  const assets = Math.max(x.rev / sub.at, x.debt * 1.02);
  const equity = assets - x.debt;
  const eps = ni / x.sh, bps = equity / x.sh;
  const de = equity > 0 ? x.debt / equity : 99;
  const lev = x.debt / Math.max(1, assets);
  // 財務健全性（1〜5）：利益率・負債比率（業種の平均との比）・状態
  let h = 3 + (x.m > 0.15 ? 1 : x.m > 0.05 ? 0.5 : x.m < 0 ? -1.2 : 0) - (lev - sub.lev) * 6 - (x.st ? 1.5 : 0) + (x.g > 0.1 ? 0.3 : 0);
  h = Math.max(1, Math.min(5, Math.round(h)));
  const vk = d.vk * (x.st ? 1.6 : 1);
  const risk = Math.max(1, Math.min(5, Math.round(1 + vk * 2 + (x.m < 0 ? 1 : 0) - (h >= 4 ? 0.5 : 0) - 0.6)));
  return {
    cap: x.p * x.sh, op, ni, assets, equity, eps, bps,
    per: eps > 0 ? x.p / eps : null, pbr: bps > 0 ? x.p / bps : null, roe: equity > 0 && ni !== 0 ? ni / equity : null,
    yld: x.dps / x.p, payout: eps > 0 ? x.dps / eps : null, de, health: h, risk, rating: RATINGS[Math.max(0, Math.min(7, 5 - h + (x.st ? 2 : 0) + (x.m < 0 ? 1 : 0)))],
  };
}

/** 適正株価：利益の力×PER（成長率に応じたPERの倍率・金利）。赤字企業は成長からみた潜在的な利益で評価する */
export function lcoFair(x: LcoState, rate: number, d = lcoDef(x.i)): number {
  const sub = SUB_MAP[d.sub];
  const pe0 = (sub.pe || 30) * d.peMul;
  const pe = Math.max(4, Math.min(90, pe0 * growthPEFactor(x.g, Math.max(sub.g, 0.03)) * (1 - (rate - 2) * 0.045 * sub.rate)));
  const power = Math.max(x.m, 0.035 + Math.max(0, x.g) * 0.28) * 0.7;
  const netDebtAdj = sub.lev > 0.8 ? 0 : Math.max(0, x.debt - x.rev / sub.at * sub.lev) * 0.5; // 業種の平均を超える負債は価値を下げる
  return Math.max(1, (x.rev * power * pe - netDebtAdj) / x.sh);
}

const mkRng = (seed: number, day: number, i: number) => new SeededRng(((seed * 2654435761) ^ (day * 40503) ^ (i * 97 + 0x3c6ef372)) >>> 0 || 1);

export interface LcoHost {
  seed: number; day: number; e: GameState['economy']; wx?: WxState;
  views: () => CountryView[];
  /** 国内の共通要因（詳細銘柄と同じ日の市場の衝撃。日次） */
  homeMkt: number; sec: (s: string) => number;
  /** 世界経済の業界株価要因（日次の対数）と業界の需要の伸び（年率%） */
  indRet: (id: string) => number; indG: (id: string) => number; indTrend: (id: string) => number;
  rate: number; news: (title: string, body: string, tone: 'pos' | 'neg' | 'neu', imp: 1 | 2 | 3) => void;
}

/** 1日分（前日の取引日の分を1回だけ。last で二重に進めない） */
export function stepLco(s: GameState, h: LcoHost): void {
  const B = ensureLco(s, h.day);
  if (h.day <= B.last) return;
  B.last = h.day;
  bookRef = B;
  const cyc = CYCLES[h.e.state];
  const vq = Math.min(Math.sqrt(h.e.vh ?? 1), 4.5 / cyc.volMult);
  // 国の株価指数・為替の1日の変化（詳細国も追加の国も同じ見方で）
  const views = h.views();
  const ctyRet: Record<string, { stk: number; fx: number }> = {};
  const px = (B.px ??= {});
  for (const v of views) {
    const p = px[v.iso];
    ctyRet[v.iso] = p && v.stk > 0 && p[0] > 0 && p[1] > 0 ? { stk: Math.log(v.stk / p[0]), fx: Math.log(v.fxYen / p[1]) } : { stk: 0, fx: 0 };
    px[v.iso] = [v.stk, v.fxYen];
  }
  const monthly = h.day % MONTH === 0;
  for (const x of B.c) {
    const d = lcoDef(x.i), sub = SUB_MAP[d.sub];
    const r = mkRng(h.seed, h.day, x.i);
    const cap = x.p * x.sh;
    // 市場：国内は詳細銘柄と同じ共通要因、海外は国の株価指数（＋円換算）
    const beta = Math.max(0.3, Math.min(1.8, (INDUSTRY_STATS[sub.sec]?.beta ?? 0.91) / 0.91)) * (d.arch === 'defensive' ? 0.75 : d.arch === 'cyclical' ? 1.2 : 1);
    const cr = ctyRet[d.iso] ?? { stk: 0, fx: 0 };
    let ret = d.iso === 'JP' ? h.homeMkt * beta : cr.stk * Math.min(beta, 1.3) + cr.fx;
    // 業界：株価モデルの業界の衝撃＋世界経済の業界株価要因
    ret += h.sec(sub.sec) * (d.iso === 'JP' ? 1 : 0.6) + h.indRet(sub.wx);
    // 企業固有：規模・業界・財務・上場直後
    const mult = (x.st ? 1.8 : 1) * (x.m < 0 ? 1.25 : 1) * (x.ld !== undefined && h.day - x.ld < 60 ? 1.4 : 1) * d.vk;
    // 年率の変動率は75%まで（小型のバイオ・宇宙などの赤字企業でも、現実の小型株の上位程度）
    const total = Math.min(0.75, sizeVol(cap) * sectorRel(sub.sec) * mult) / Math.sqrt(YEAR);
    const k = 0.65 + 0.35 * Math.max(0, Math.min(1, (12 - Math.log10(Math.max(1, cap))) / 2));
    const sd = k * idioDayVol(total, beta, SEC_DAY * sectorRel(sub.sec)) * Math.pow(cyc.volMult, 0.6) * Math.sqrt(vq);
    // 対数の値動きの平均を -σ²/2 にして、値動きの大きい銘柄ほど期待リターンが高くなる偏りを除く
    ret += sd * fatTail(r) - 0.5 * sd * sd;
    // 適正価格への回帰（ずれが大きいほど強く）・金利（業種の金利感応度）・資源
    const fair = lcoFair(x, h.rate, d);
    const gap = Math.log(x.p / fair);
    // 回帰は弱め（強いと値動きが行って戻るだけになり、組み直すだけで儲かる形になる）
    ret += -gap * (Math.abs(gap) > 0.6 ? 0.003 : 0.0012);
    ret += ((h.e.oil - 100) / 100) * sub.oil * 0.0006;
    ret += (cyc.drift * 0.3 + (cyc.bias[sub.sec] ?? 0)) * (d.iso === 'JP' ? 1 : 0.3);
    ret = Math.max(-0.35, Math.min(0.5, ret));
    x.pc = x.p;
    x.p = Math.max(1, r3(x.p * Math.exp(ret)));
    x.hi = Math.max(x.hi * 0.999, x.p);
    // 業績：売上は成長率＋業界の需要の上振れで伸びる
    const dem = (h.indG(sub.wx) - h.indTrend(sub.wx)) / 100 * 0.5;
    x.rev *= Math.exp((x.g + dem) / YEAR + gauss(r) * 0.0015);
    if (monthly) monthlyStep(x, d, r, h);
    // 株式分割：株価が高くなりすぎた銘柄は1株を2〜10株に（時価総額・配当の総額・ETFの持分の価値は変わらない）
    if (monthly && x.p > 60_000) splitLco(s, x, x.p > 300_000 ? 10 : x.p > 150_000 ? 5 : 2, h);
    if (h.day % MONTH === 0) { x.h.push(s3(x.p)); if (x.h.length > 13) x.h.splice(0, x.h.length - 13); }
    if (monthly) { x.rev = s3(x.rev); x.debt = s3(x.debt); x.m = Math.round(x.m * 1e4) / 1e4; x.g = Math.round(x.g * 1e4) / 1e4; x.hi = s3(x.hi); x.pc = r3(x.pc); if (x.pop !== undefined) x.pop = Math.round(x.pop * 10) / 10; }
  }
  if (monthly) lifecycle(B, h);
}

/** 標準銘柄の株式分割（1株→n株）。過去の株価・配当・ETFの組入株数もあわせて直す */
export function splitLco(s: GameState, x: LcoState, n: number, h?: Pick<LcoHost, 'news'>) {
  x.p = r3(x.p / n); x.pc = r3(x.pc / n); x.hi = r3(x.hi / n); x.dps = Math.round((x.dps / n) * 100) / 100; x.sh *= n;
  x.h = x.h.map((v) => s3(v / n));
  const id = `L${x.i}`;
  for (const f of Object.values(s.etf?.f ?? {})) for (const e of f.q) if (e[0] === id) { e[1] *= n; e[2] /= n; }
  const d = lcoDef(x.i);
  h?.news(`${d.name}が1株→${n}株の株式分割`, `${d.name}（${d.ticker}）は投資しやすくするため株式を分割しました。株価は1/${n}になりますが、時価総額は変わりません。`, 'neu', 1);
}

/** 月1回：利益率・成長率の変化、決算（四半期）、配当（年1回）、経営危機の判定 */
function monthlyStep(x: LcoState, d: LcoDef, r: SeededRng, h: LcoHost) {
  const sub = SUB_MAP[d.sub];
  // 成長率は数年で業種の成熟した水準に戻る（v19 と同じ考え方）。赤字成長企業は売上が増えるほど黒字に近づく
  const youth = Math.max(0, Math.min(1, Math.log(1e12 / Math.max(1, x.rev)) / Math.log(100)));
  // 高い成長は長く続かない（企業の成長率に持続性はほとんどない：Chan・Karceski・Lakonishok 2003）。目安は年10%まで
  const gT = Math.min(0.1, 0.03 + (Math.max(sub.g, 0.03) - 0.03) * youth * 0.35);
  x.g += (gT - x.g) * 0.03 + gauss(r) * 0.006;
  const mT = d.arch === 'distress' || d.arch === 'turnaround' ? sub.m * 0.6 : d.arch === 'niche' ? sub.m * 1.6 + 0.05 : Math.max(sub.m, x.m < 0 ? 0.05 : sub.m);
  x.m += (mT - x.m) * (x.m < 0 ? 0.02 : 0.015) + gauss(r) * 0.004;
  // 赤字は負債で埋める・黒字は負債を返す（財務が業績とつながる）
  const ni = x.rev * x.m * 0.7 / 12;
  x.debt = Math.max(0, x.debt - ni * 0.5);
  // 決算（四半期）：市場予想との差で株価が動く（v19 の決算モデル）。取引先にも一部が伝わる
  if ((h.day + x.i * 7) % QUARTER < MONTH) {
    const se = 0.04 + (d.vk > 1.3 ? 4 : d.vk > 1 ? 3 : 2) * 0.03;
    const sur = Math.max(-1, Math.min(1, gauss(r) * se + 0.85 * se * 0.75));
    const run = x.h.length > 2 ? x.p / x.h[x.h.length - 3] - 1 : 0;
    const react = earningsReaction(sur, d.vk > 1.3 ? 4 : d.vk > 1 ? 3 : 2, run, gauss(r));
    x.p = Math.max(1, r3(x.p * Math.exp(react)));
    x.m += sur * 0.01; x.sur = Math.round(sur * 1000) / 1000;
    supplyRipple(x, d, sur);
  }
  // 配当（年1回）：利益×配当性向。赤字なら無配、減益なら減配。特別配当を出す企業は利益の大きい年に上乗せ
  if ((h.day + x.i * 13) % YEAR < MONTH) {
    const f = lcoFin(x, d);
    let dps = f.eps > 0 ? f.eps * d.pay : 0;
    if (d.arch === 'divgrow' && f.eps > 0) dps = Math.max(dps, Math.min(x.dps * 1.04, f.eps * 0.9)); // 連続増配（利益の9割まで）
    if (d.arch === 'special' && f.eps > 0 && x.m > SUB_MAP[d.sub].m * 1.1) dps += f.eps * 0.2;
    if (f.health <= 2) dps *= 0.5;
    const chg = x.dps > 0 ? dps / x.dps - 1 : 0;
    if (x.dps > 0 && Math.abs(chg) > 0.15 && x.pop && x.pop > 2) h.news(`${lcoDef(x.i).name}が${chg > 0 ? '増配' : '減配'}（1株${Math.round(dps)}円）`, `${lcoDef(x.i).name}は年間配当を${chg > 0 ? '引き上げ' : '引き下げ'}ました。`, chg > 0 ? 'pos' : 'neg', 1);
    x.dps = Math.round(dps * 100) / 100;
    // 配当落ち：株価は配当の分だけ下がる（配当で無料の利益が出ないように）
    if (x.dps > 0) x.p = Math.max(1, r3(x.p - x.dps * 0.95));
  }
  // 経営危機の判定：赤字で負債が業種の水準を大きく超える
  const f = lcoFin(x, d);
  x.st = f.equity < f.assets * 0.05 || (x.m < -0.15 && f.de > 4) ? 1 : x.st && x.m > 0.02 && f.equity > f.assets * 0.15 ? 0 : x.st;
  x.pop = Math.max(0, (x.pop ?? 0) * 0.8 + Math.abs(Math.log(x.p / Math.max(1, x.pc))) * 50);
}

/** 取引先・競合への波及：大きく予想を下回ると取引先の売上が少し減り、競合は少し増える（同じ乱数を使わない決定的な処理） */
let bookRef: LcoBook | null = null;
function supplyRipple(x: LcoState, d: LcoDef, sur: number) {
  if (!bookRef || Math.abs(sur) < 0.15) return;
  const byI = (i: number) => bookRef!.c.find((y) => y.i === i);
  for (const ci of d.clients) { const y = byI(ci); if (y && y !== x) { y.rev *= 1 + sur * 0.01; y.p = Math.max(1, r3(y.p * (1 + sur * 0.008))); } }
  for (const ri of d.rivals) { const y = byI(ri); if (y && y !== x && lcoDef(ri).sub === d.sub) y.rev *= 1 - sur * 0.004; }
}

/** 月1回：倒産・買収・合併・新規上場（銘柄数がほぼ保たれるよう、上場は廃止より少し多め） */
function lifecycle(B: LcoBook, h: LcoHost) {
  bookRef = B;
  const r = mkRng(h.seed, h.day, 999_999);
  const gone = new Set<number>();
  for (const x of B.c) {
    const d = lcoDef(x.i), f = lcoFin(x, d);
    // 倒産：経営危機が続き、自己資本がなくなる（月0.2〜6%）
    if (x.st && (f.equity <= 0 || x.p < x.hi * 0.1) && r.next() < (f.equity <= 0 ? 0.06 : 0.02)) {
      B.log.unshift({ i: x.i, d: h.day, why: 'bankrupt', p: 0 }); gone.add(x.i);
      if (f.cap > 3e10) h.news(`${d.name}が経営破綻、上場廃止へ`, `${SUB_MAP[d.sub].name}の${d.name}は資金繰りが行き詰まり、法的整理を申請しました。株式は無価値になる見込みです。`, 'neg', 2);
      continue;
    }
    // 株価が低迷したまま（直近の高値の3%未満、または5円未満）：上場の基準を満たさず上場廃止（最後の株価で精算）
    if (x.p < Math.max(5, x.hi * 0.03)) {
      B.log.unshift({ i: x.i, d: h.day, why: 'low', p: x.p }); gone.add(x.i);
      if (f.cap > 1e10) h.news(`${d.name}が上場廃止へ（株価の低迷）`, `${d.name}の株価は上場を続ける基準を下回りました。`, 'neg', 1);
      continue;
    }
    // 買収（TOB）・非公開化：小さい会社ほど起きやすい（v19 と同じ考え方。2兆円以上はほぼ起きない）
    const sizeW = f.cap < 3e11 ? 1 : f.cap < 1e12 ? 0.4 : f.cap < 3e12 ? 0.08 : 0;
    if (r.next() < 0.0035 * sizeW * (f.pbr !== null && f.pbr < 1 ? 2 : 1)) {
      const prem = 0.2 + r.next() * 0.3;
      const mbo = r.next() < 0.3;
      B.log.unshift({ i: x.i, d: h.day, why: mbo ? 'mbo' : 'tob', p: r3(x.p * (1 + prem)) }); gone.add(x.i);
      h.news(`${d.name}に${mbo ? '経営陣による買収（MBO）' : '株式公開買い付け（TOB）'}、上場廃止へ`, `買付価格は直近の株価より${Math.round(prem * 100)}%高い水準です。`, 'neu', 1);
    }
  }
  if (gone.size) B.c = B.c.filter((x) => !gone.has(x.i));
  if (B.log.length > 40) B.log.length = 40;
  // 新規上場：上場数が初期より少なければ月約1.8社、多ければ約1.2社（廃止は年4%前後なので、銘柄数がほぼ保たれる）
  const n = B.c.length < INITIAL_COUNT ? (r.next() < 0.8 ? 2 : 1) : r.next() < 0.2 ? 2 : 1;
  for (let k = 0; k < n; k++) {
    const d = lcoDef(B.next++);
    B.c.push(initState(d, h.day, true));
    if (d.price * d.shares > 1e11) h.news(`${d.name}（${d.ticker}）が新規上場`, `${SUB_MAP[d.sub].name}の${d.name}が上場しました。事業：${d.biz}。`, 'pos', 1);
  }
}

/** 標準銘柄を詳細銘柄（売買・保有・配当の仕組みが使える銘柄）に格上げする。国の id は計算用の近い詳細国 */
export const ISO_PROXY: Record<string, string> = {
  US: 'armelia', JP: 'mizuho', CN: 'huaron', HK: 'huaron', IN: 'indra', GB: 'albion', DE: 'eisen', FR: 'lumiere', KR: 'hanseong', TW: 'suikai', CA: 'maplia', AU: 'ocia',
  SG: 'meridia', VN: 'hekinan', ID: 'nusalia', TH: 'meridia', MY: 'meridia', PH: 'nusalia', NL: 'nederia', CH: 'alpina', NO: 'norvia', SE: 'norvia', ES: 'lumiere', IT: 'lumiere',
  SA: 'alzahra', AE: 'alzahra', IL: 'armelia', QA: 'alzahra', TR: 'eisen', BR: 'verde', MX: 'aztelia', CL: 'verde', AR: 'verde', ZA: 'kalahari', NG: 'kalahari', EG: 'kalahari', RU: 'volga',
};
export function toCompany(x: LcoState, day: number): Company {
  const d = lcoDef(x.i), sub = SUB_MAP[d.sub], f = lcoFin(x, d);
  const sec = SECTOR_MAP[sub.sec];
  const cty = ISO_PROXY[d.iso] ?? 'armelia';
  return {
    id: d.id, ticker: d.ticker, name: d.name, sector: sub.sec, desc: `${d.biz}（${sub.name}）`,
    shares: x.sh, price: x.p, prevClose: x.pc, dayOpen: x.p, dayHigh: x.p, dayLow: x.p, dayVolume: 0,
    revenue: x.rev, margin: x.m, growth: x.g, divYield: f.yld,
    vol: sizeVol(f.cap) * sectorRel(sub.sec) * d.vk / Math.sqrt(YEAR), health: f.health, risk: f.risk,
    beta: sec.cycleBeta * (d.arch === 'defensive' ? 0.75 : d.arch === 'cyclical' ? 1.2 : 1), alpha: 0, flow: 0, pendingShock: 0,
    hue: (sec.hue + (x.i * 37) % 40 - 20 + 360) % 360, shape: x.i % 4,
    candles: [], ticks: [], status: x.st ? 'distressed' : 'listed', earningsDay: day + 5 + (x.i % 50), lastEps: f.eps / 4,
    cty: cty === 'mizuho' ? undefined : cty as Company['cty'], ind: sub.wx, lidx: x.i, iso: d.iso === 'JP' ? undefined : d.iso,
    listedDay: x.ld, cash: x.rev * 0.15, equity: f.equity,
  } as Company;
}
export const lcoMkt = MKT_DAY;
