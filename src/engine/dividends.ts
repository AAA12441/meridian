// 配当エンジン：企業ごとの配当方針・1株当たり配当（DPS）・支払頻度・権利落ち・増配／減配／無配・配当安全性。
// DPS は企業の利益・キャッシュフロー・財務・配当方針から年1回決める（株価に固定の年利をかけるのではない）。
// 株価が動いても DPS は変わらず、配当利回り（＝年間DPS÷株価）だけが変わる。海外企業の DPS は現地通貨建てで持ち、支払時の為替で円換算する。
// 演出用の揺らぎは企業IDと年から作る決定的な値で、ゲームの乱数列は消費しない。
import type { Company, SectorId } from './types';
import type { IndustryId, Phase } from './wx/types';

export type DivPolicy = 'none' | 'growth' | 'stable' | 'progressive' | 'variable' | 'reit';
export type DivFreq = 12 | 4 | 2 | 1;
export type DivEvKind = 'init' | 'up' | 'flat' | 'cut' | 'stop' | 'resume' | 'special';

/** 年間の配当実績。pre=1 はゲーム開始前の架空の履歴（シミュレーションの結果ではない） */
/** 年間DPSの記録 [年, 年間DPS（現地通貨）, 開始前の架空の記録なら1]。保存容量を抑えるため配列で持つ */
export type DivRec = [y: number, dps: number, pre?: 1];
/** 変更の理由（保存容量を抑えるため番号で持つ。文章は WHY_TEXT） */
export const WHY_TEXT = ['財務の悪化により配当を見送り', '業績の回復を受けて配当を再開', '利益の減少に連動して配当を減らす', '利益に連動して配当を増やす', '賃料収入に応じた分配', '賃料収入の減少で分配を減らす', '赤字が続き、配当を削減', '一時的な赤字だが手元資金で配当を維持', '増益と財務の余力を受けて増配', '小幅な増配で連続増配を継続', '配当を据え置き', '利益に対して配当が重く、減配', '好業績と手元資金の積み上がりを受けて特別配当'];
export interface DivEvent { d: number; k: DivEvKind; dps: number; prev: number; why: number }
export const whyText = (e: Pick<DivEvent, 'k' | 'why'>) => WHY_TEXT[e.why] ?? EV_NAME[e.k];
export interface DivState {
  pol: DivPolicy;
  freq: DivFreq;
  /** 最初の支払月（0〜11） */
  m0: number;
  /** 年間の1株当たり配当（現地通貨） */
  dps: number;
  /** 連続増配の年数（開始前の架空分を含む） */
  streak: number;
  /** 開始前の架空の連続増配年数（記録の区別用） */
  streak0: number;
  /** ゲーム内の減配・無配転落の回数 */
  cuts: number;
  /** 開始前の架空の減配回数 */
  cuts0: number;
  hist: DivRec[];
  ev: DivEvent[];
  /** 発表済みの次回配当 */
  next?: { ex: number; pay: number; per: number; sp?: number };
  /** 最後に年間配当を決めた年 */
  decY: number;
  /** 平滑化した1株利益（現地通貨） */
  eps: number;
  /** 赤字が続いた年数 */
  lossY: number;
  /** 黒字が続いた年数 */
  profY: number;
  /** 次の支払いに上乗せする特別配当（1株・現地通貨） */
  sp?: number;
}

/** 権利確定済みで支払いを待っている配当（権利落ち日に保有していた株数で確定。金額は確定時の為替で固定） */
export interface DivEnt { k: string; cid: string; tk: string; nm: string; sh: number; per: number; amt: number; ex: number; pay: number; sp?: number; cty?: string; sec?: string }
/** 受け取った配当・分配金の記録（src：個別株／ファンド） */
export interface DivPay { d: number; k: string; cid: string; tk: string; nm: string; sh: number; per: number; gross: number; tax: number; src: 'stock' | 'fund'; cty?: string; sec?: string }
/** 配当の集計と目標 */
export interface DivBook { life: number; byYear: Record<string, number>; byMonth: Record<string, number>; paidKeys: string[]; goal?: { per: 'month' | 'year'; amt: number } }
export const newDivBook = (): DivBook => ({ life: 0, byYear: {}, byMonth: {}, paidKeys: [] });

export const DAYS_MONTH = 20;
export const DAYS_YEAR = 240;
/** 月内の日（0始まり）：発表・権利付き最終日・権利落ち日・権利確定日・支払日 */
export const DOM = { declare: 2, lastWith: 8, ex: 9, record: 10, pay: 17 } as const;

export const POLICY_NAME: Record<DivPolicy, string> = {
  none: '無配', growth: '成長優先（低配当）', stable: '安定配当', progressive: '累進配当（減配しない方針）', variable: '業績連動', reit: '利益の大半を分配（REIT）',
};
export const FREQ_NAME: Record<DivFreq, string> = { 12: '毎月', 4: '四半期', 2: '半年', 1: '年1回' };
export const EV_NAME: Record<DivEvKind, string> = { init: '初配当', up: '増配', flat: '据え置き', cut: '減配', stop: '無配転落', resume: '復配', special: '特別配当' };

/** 決定的な0〜1の値（企業IDと用途から） */
export function h01(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); }
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const r2 = (x: number) => Math.round(x * 100) / 100;

/** 業種ごとの設備投資の重さ（利益のうち配当に回せない割合の目安） */
const CAPEX: Partial<Record<SectorId, number>> = { telecom: 0.45, infra: 0.5, energy: 0.35, materials: 0.3, logistics: 0.35, auto: 0.35, industrial: 0.3, semi: 0.45, food: 0.2, pharma: 0.2, consumer: 0.25, finance: 0.05, realestate: 0.1 };
/** 景気敏感度（安全性スコア用。0=安定〜1=敏感） */
const CYCLICAL: Partial<Record<SectorId, number>> = { food: 0.1, pharma: 0.15, telecom: 0.15, infra: 0.15, realestate: 0.45, finance: 0.55, consumer: 0.45, industrial: 0.6, logistics: 0.75, auto: 0.7, energy: 0.8, materials: 0.85, semi: 0.8 };
const BANKS: IndustryId[] = ['bank', 'insurance'];
/** 業種ごとの標準的な配当性向（安定・累進配当の目標） */
const NORM_PAYOUT: Partial<Record<SectorId, number>> = { infra: 0.75, telecom: 0.7, food: 0.7, pharma: 0.6, consumer: 0.5, energy: 0.5, realestate: 0.6, finance: 0.4, materials: 0.4, logistics: 0.35, industrial: 0.4, auto: 0.35 };

/** 開始前の配当実績が長い企業（連続増配の架空の初期値。ゲーム内では表示上「開始前」と区別する） */
export const STREAK_INIT: Record<string, number> = {
  // 既存企業
  ALPH: 27, ZRPH: 14, CHVM: 9, TRFL: 38, FLSV: 11, GLCR: 8, MPCB: 12, BKDR: 7, CVGD: 6, MLTB: 5, STPB: 9,
};

/** 既定の配当方針（業種・財務から） */
export function defaultPolicy(c: Company): DivPolicy {
  const sec = c.sector, ind = c.ind;
  if (c.divYield <= 0) return 'none';
  if (sec === 'realestate' || ind === 'realestate') return 'reit';
  if (sec === 'energy' && ind !== 'nuclear' && ind !== 'power') return 'variable';
  if (sec === 'materials' || ind === 'shipping') return 'variable';
  if (sec === 'food' || sec === 'pharma' || sec === 'infra') return c.health >= 4 ? 'progressive' : 'stable';
  if (sec === 'finance' || sec === 'telecom' || ind === 'nuclear' || ind === 'power') return 'stable';
  if (c.divYield >= 0.02) return 'stable';
  return 'growth';
}

/** 国ごとの既定の支払頻度 */
export function defaultFreq(c: Company, pol: DivPolicy): DivFreq {
  const cty = c.cty ?? 'mizuho';
  if (['armelia', 'maplia'].includes(cty)) return 4;
  if (['mizuho', 'hanseong', 'suikai', 'albion', 'ocia', 'meridia', 'nusalia', 'huaron'].includes(cty)) return pol === 'variable' ? 2 : 2;
  return 1;
}

export function payMonths(dv: Pick<DivState, 'freq' | 'm0'>): number[] {
  const step = 12 / dv.freq;
  return Array.from({ length: dv.freq }, (_, i) => (dv.m0 + i * step) % 12).sort((a, b) => a - b);
}

/** 配当方針の初期化（既存のセーブ・新しい企業）。初期の年間DPSは「目標利回り×現地株価」 */
export function initDiv(c: Company, fx: number, day: number, seed?: { pol?: DivPolicy; freq?: DivFreq; streak?: number; m0?: number }): DivState {
  const pol = seed?.pol ?? defaultPolicy(c);
  const freq = seed?.freq ?? defaultFreq(c, pol);
  const step = 12 / freq;
  const m0 = seed?.m0 ?? Math.floor(h01(c.id + ':m') * step) % step;
  const priceL = c.price / Math.max(1e-9, fx);
  const dps = pol === 'none' ? 0 : r2(Math.max(0, c.divYield) * priceL);
  const y = Math.floor(day / DAYS_YEAR);
  let streak0 = seed?.streak ?? STREAK_INIT[c.ticker];
  if (streak0 === undefined) {
    const u = h01(c.id + ':s');
    streak0 = pol === 'progressive' ? 3 + Math.floor(u * 22) : pol === 'stable' ? Math.floor(u * 9) : pol === 'reit' ? Math.floor(u * 8) : 0;
  }
  const cuts0 = pol === 'variable' ? 1 + Math.floor(h01(c.id + ':c') * 4) : streak0 >= 10 ? 0 : Math.floor(h01(c.id + ':c') * 2);
  // 開始前10年の架空の年間配当（連続増配の年は少しずつ増え、それ以前は横ばい）
  const hist: DivRec[] = [];
  let v = dps;
  const g = clamp(0.02 + Math.max(0, c.growth) * 0.4, 0.02, 0.1);
  for (let k = 1; k <= 10 && dps > 0; k++) {
    if (k <= streak0) v = v / (1 + g * (0.7 + 0.6 * h01(`${c.id}:g${k}`)));
    else if (pol === 'variable') v = v * (0.75 + 0.5 * h01(`${c.id}:v${k}`));
    hist.unshift([y - k, r2(v), 1]);
  }
  const epsL = (c.revenue * c.margin * 0.7) / c.shares / Math.max(1e-9, fx);
  return { pol, freq, m0, dps, streak: streak0, streak0, cuts: 0, cuts0, hist, ev: [], decY: y, eps: epsL, lossY: epsL < 0 ? 1 : 0, profY: epsL > 0 ? 3 : 0 };
}

/** 年間の1株配当（円）。海外企業は今の為替で換算 */
export function annualDpsYen(c: Company, fx: number): number { return c.dv ? c.dv.dps * fx : 0; }
/** 今の配当利回り（年間DPS÷株価）。株価が下がると見かけの利回りは上がる */
export function yieldNow(c: Company, fx: number): number { return c.dv && c.price > 0 ? (c.dv.dps * fx) / c.price : 0; }

export interface DivMetrics {
  dpsY: number;       // 年間DPS（円）
  yld: number;        // 配当利回り
  epsY: number;       // 1株利益（円）
  payout: number | null; // 配当性向
  fcfY: number;       // 1株あたりフリーキャッシュフロー（円・推定）
  roe: number | null;
  pbr: number | null;
  per: number | null;
  de: number | null;  // 負債比率（有利子負債÷純資産）
  cashYears: number;  // 現金で何年分の配当を払えるか
  safety: number;     // 配当安全性 0〜100（推定）
}

/** 公開情報から計算する指標と配当安全性スコア。将来の減配を確実に予測するものではない */
export function divMetrics(c: Company, fx: number): DivMetrics {
  const epsY = (c.revenue * c.margin * 0.7) / c.shares;
  const dpsY = annualDpsYen(c, fx);
  const capex = CAPEX[c.sector] ?? 0.25;
  const reit = c.dv?.pol === 'reit';
  const fcfY = reit ? epsY * 1.3 : epsY * (1 - capex);
  const ni = c.revenue * c.margin * 0.7;
  const roe = c.equity && c.equity > 0 ? ni / c.equity : null;
  const pbr = c.equity && c.equity > 0 ? (c.price * c.shares) / c.equity : null;
  const per = epsY > 0 ? c.price / epsY : null;
  const de = c.equity && c.equity > 0 ? (c.debt ?? 0) / c.equity : null;
  const payout = epsY > 0 && dpsY > 0 ? dpsY / epsY : dpsY > 0 ? null : 0;
  const totalDiv = dpsY * c.shares;
  const cashYears = totalDiv > 0 ? (c.cash ?? 0) / totalDiv : 99;
  let safety = 0;
  if (dpsY > 0) {
    const base = reit ? fcfY : Math.min(epsY, fcfY * 1.2);
    const cover = base / dpsY; // 利益・キャッシュフローで何倍まかなえるか
    const sCover = clamp((cover - 0.6) / 1.4, 0, 1) * 30;
    const sFcf = clamp((fcfY / dpsY - 0.5) / 1.5, 0, 1) * 15;
    const sHealth = (clamp(c.health, 1, 5) - 1) / 4 * 15;
    const sDebt = de === null ? 5 : clamp(1 - de / 2, 0, 1) * 10;
    const dv = c.dv;
    const sRecord = dv ? clamp(dv.streak / 25, 0, 1) * 8 + clamp(1 - (dv.cuts + dv.cuts0) / 4, 0, 1) * 4 : 6;
    const sStable = (1 - (CYCLICAL[c.sector] ?? 0.5)) * 10;
    const sGrowth = clamp((c.growth + 0.02) / 0.1, 0, 1) * 5;
    const sCash = clamp(cashYears / 3, 0, 1) * 3;
    safety = Math.round(clamp(sCover + sFcf + sHealth + sDebt + sRecord + sStable + sGrowth + sCash, 0, 100));
    if (c.status === 'distressed') safety = Math.min(safety, 10);
  }
  return { dpsY, yld: c.price > 0 ? dpsY / c.price : 0, epsY, payout, fcfY, roe, pbr, per, de, cashYears, safety };
}

export interface DecideCtx { day: number; fx: number; stress: number; phase?: Phase }

/**
 * 年1回の配当決定。利益（平滑化）・キャッシュフロー・現金・財務・方針から新しい年間DPSを決める。
 * 戻り値はイベント（増配・減配など）。DPS の変更は c.dv に反映済み。
 */
export function decideAnnual(c: Company, ctx: DecideCtx): DivEvent | null {
  const dv = c.dv!;
  const y = Math.floor(ctx.day / DAYS_YEAR);
  if (dv.decY >= y) return null;
  dv.decY = y;
  const fx = Math.max(1e-9, ctx.fx);
  const epsNow = (c.revenue * c.margin * 0.7) / c.shares / fx;
  dv.eps = dv.eps * 0.5 + epsNow * 0.5;
  if (epsNow < 0) { dv.lossY++; dv.profY = 0; } else { dv.profY++; dv.lossY = 0; }
  const prev = dv.dps;
  const capex = CAPEX[c.sector] ?? 0.25;
  const reit = dv.pol === 'reit';
  const fcf = reit ? dv.eps * 1.3 : dv.eps * (1 - capex);
  // 目標配当性向：安定・累進配当は業種の標準（設備が重く収入が安定した公益・通信は高め）、
  // 業績連動・成長企業は方針で決める。REITは賃料収入（FFO≒利益×1.3）の約7割（利益の約9割）
  const norm = NORM_PAYOUT[c.sector] ?? 0.45;
  const payoutT: Record<DivPolicy, number> = { none: 0, growth: 0.25, stable: norm, progressive: norm * 1.1, variable: 0.45, reit: 0.68 };
  // 支払える上限：利益×目標性向。ただしフリーキャッシュフローで賄える額（負債で一部まかなう前提で1.4倍）を超えない
  let cap = Math.max(0, reit ? fcf * payoutT.reit : Math.min(dv.eps * payoutT[dv.pol], Math.max(fcf, dv.eps * 0.5) * 1.4));
  // 金融：金融ストレスが高いと当局・自己資本の制約で配当を抑える
  if (c.ind && BANKS.includes(c.ind) && ctx.stress > 0.35) cap *= clamp(1 - (ctx.stress - 0.35) * 1.6, 0.2, 1);
  const cashYen = c.cash ?? 0;
  const cashCover = prev > 0 ? cashYen / (prev * fx * c.shares) : 99;
  const distressed = c.status === 'distressed' || c.health <= 1;
  let next = prev;
  let why = -1;
  const g = clamp(0.015 + Math.max(0, c.growth) * 0.45, 0.01, 0.1) * (0.8 + 0.4 * h01(`${c.id}:${y}:g`));
  if (dv.pol === 'none') next = 0;
  else if (distressed) { next = 0; why = 0; }
  else if (prev <= 0) {
    // 復配・初配当：黒字が2年以上続き、現金に余裕がある
    if (dv.profY >= 2 && cap > 0 && cashYen > c.revenue * 0.05) { next = r2(cap * 0.5); why = 1; }
  } else if (dv.pol === 'variable') {
    next = cap;
    why = cap < prev ? 2 : 3;
    // 特別配当：利益が大きく現金が積み上がった年
    if (cap > prev * 1.2 && cashYen > c.revenue * 0.3) { dv.sp = r2(cap * 0.3); }
  } else if (dv.pol === 'reit') {
    next = cap >= prev * 0.9 ? prev * 0.6 + cap * 0.4 : cap;
    why = cap >= prev * 0.9 ? 4 : 5;
  } else {
    const cover = prev > 0 ? cap / prev : 9;
    const keepUp = dv.pol === 'progressive' ? 0.85 : dv.pol === 'growth' ? 1.3 : 1.05;
    if (dv.lossY >= 2 || (dv.lossY >= 1 && cashCover < 1.5)) { next = dv.lossY >= 3 || cashCover < 0.5 ? 0 : prev * 0.5; why = 6; }
    else if (dv.lossY === 1 && dv.pol === 'progressive' && cashCover >= 1.5) { next = prev; why = 7; }
    else if (cover >= keepUp * 1.15) { next = prev * (1 + (dv.pol === 'stable' ? Math.min(g, 0.04) : g)); why = 8; }
    else if (cover >= keepUp * 0.9 && dv.pol === 'progressive' && cashCover >= 1) { next = prev * 1.01; why = 9; }
    else if (cover >= 0.7) { next = prev; why = 10; }
    else { next = Math.max(cap, prev * 0.5); why = 11; }
  }
  next = r2(Math.max(0, next));
  // 異常値の防止：1年での増配は最大+30%（業績連動は+60%）
  if (prev > 0) next = Math.min(next, r2(prev * (dv.pol === 'variable' ? 1.6 : 1.3)));
  let k: DivEvKind;
  if (prev <= 0 && next > 0) k = dv.ev.length || dv.hist.some((h) => h[1] > 0) ? 'resume' : 'init';
  else if (prev > 0 && next <= 0) k = 'stop';
  else if (next > prev * 1.0005) k = 'up';
  else if (next < prev * 0.9995) k = 'cut';
  else k = 'flat';
  // 増配だけが連続増配を伸ばす。据え置き・減配・無配転落・復配で記録は途切れる
  if (k === 'up') dv.streak++;
  else { if (k === 'cut' || k === 'stop') dv.cuts++; dv.streak = 0; }
  dv.dps = next;
  dv.hist.push([y, next]);
  if (dv.hist.length > 40) dv.hist.splice(0, dv.hist.length - 40);
  const ev: DivEvent = { d: ctx.day, k, dps: next, prev, why };
  if (k !== 'flat' || prev > 0) { dv.ev.push(ev); if (dv.ev.length > 10) dv.ev.splice(0, dv.ev.length - 10); }
  return ev;
}

/** 株式分割：1株あたりの値をすべて 1/n に（受け取る総額は変わらない） */
export function splitDiv(c: Company, n: number) {
  const dv = c.dv;
  if (!dv) return;
  dv.dps = r2(dv.dps / n); dv.eps /= n;
  if (dv.sp) dv.sp = r2(dv.sp / n);
  for (const h of dv.hist) h[1] = r2(h[1] / n);
  for (const e of dv.ev) { e.dps = r2(e.dps / n); e.prev = r2(e.prev / n); }
  if (dv.next) dv.next.per /= n;
}

/** 連続増配の区分 */
export function streakClass(n: number): string | null {
  if (n >= 50) return '配当王（50年以上）';
  if (n >= 25) return '配当貴族（25年以上）';
  if (n >= 10) return '10年以上連続増配';
  if (n >= 5) return '5年以上連続増配';
  return null;
}

/** 今日が支払月の何の日か */
export function dayRole(dv: DivState, day: number): 'declare' | 'ex' | 'pay' | null {
  const m = Math.floor(day / DAYS_MONTH) % 12, dom = day % DAYS_MONTH;
  if (!payMonths(dv).includes(m)) return null;
  if (dom === DOM.declare) return 'declare';
  if (dom === DOM.ex) return 'ex';
  if (dom === DOM.pay) return 'pay';
  return null;
}

/** これから先の支払予定（日・1株あたり・現地通貨）。発表済みの回は確定額、それ以降は今の年間DPSからの予想 */
export function upcoming(dv: DivState, fromDay: number, days: number): { ex: number; pay: number; perL: number; declared: boolean }[] {
  const out: { ex: number; pay: number; perL: number; declared: boolean }[] = [];
  if (dv.dps <= 0 && !dv.next) return out;
  const months = payMonths(dv);
  const m0 = Math.floor(fromDay / DAYS_MONTH);
  for (let mm = m0; mm * DAYS_MONTH <= fromDay + days; mm++) {
    if (!months.includes(mm % 12)) continue;
    const ex = mm * DAYS_MONTH + DOM.ex, pay = mm * DAYS_MONTH + DOM.pay;
    if (pay < fromDay) continue;
    if (dv.next && dv.next.ex === ex) out.push({ ex, pay, perL: dv.next.per + (dv.next.sp ?? 0), declared: true });
    else if (ex >= fromDay && dv.dps > 0) out.push({ ex, pay, perL: dv.dps / dv.freq, declared: false });
  }
  return out;
}
