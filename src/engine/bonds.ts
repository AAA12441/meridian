// 国債（利付国債と個人向け国債）
import { DAYS_PER_YEAR } from './data';
import { gauss, type Rng } from './rng';
import type { Economy, GameState } from './types';

export type BondId = 'jgb2' | 'jgb5' | 'jgb10' | 'jgb20' | 'jgb30' | 'kojin3' | 'kojin5' | 'kojin10';

export interface BondDef {
  id: BondId;
  name: string;
  short: string;
  years: number;
  retail: boolean;       // 個人向け国債（元本保証・中途換金は1年後から）
  floating?: boolean;    // 変動金利
  unit: number;          // 額面の最低単位
  desc: string;
}

export const BONDS: BondDef[] = [
  { id: 'jgb2', name: '2年利付国債', short: '2年債', years: 2, retail: false, unit: 50_000, desc: '期間が短く、金利が動いても価格はあまり変わりません。' },
  { id: 'jgb5', name: '5年利付国債', short: '5年債', years: 5, retail: false, unit: 50_000, desc: '中期の国債。利回りと値動きのバランス型。' },
  { id: 'jgb10', name: '10年利付国債', short: '10年債', years: 10, retail: false, unit: 50_000, desc: '長期金利の指標。利上げで価格が下がり、利下げで上がります。' },
  { id: 'jgb20', name: '20年利付国債', short: '20年債', years: 20, retail: false, unit: 50_000, desc: '超長期債。利回りが高い分、金利変動による値動きが大きい。' },
  { id: 'jgb30', name: '30年利付国債', short: '30年債', years: 30, retail: false, unit: 50_000, desc: '最も長い国債。金利が下がる局面では大きな値上がり益も。' },
  { id: 'kojin3', name: '個人向け国債 固定3年', short: '個人向け固定3', years: 3, retail: true, unit: 10_000, desc: '元本保証。満期まで金利が変わりません。' },
  { id: 'kojin5', name: '個人向け国債 固定5年', short: '個人向け固定5', years: 5, retail: true, unit: 10_000, desc: '元本保証。固定3年より少し金利が高い。' },
  { id: 'kojin10', name: '個人向け国債 変動10年', short: '個人向け変動10', years: 10, retail: true, floating: true, unit: 10_000, desc: '元本保証。半年ごとに金利が見直され、利上げ局面に強い。' },
];
export const BOND_MAP = Object.fromEntries(BONDS.map((b) => [b.id, b])) as Record<BondId, BondDef>;

export const COUPON_DAYS = DAYS_PER_YEAR / 2;   // 利払いは年2回
export const BOND_SPREAD = 0.0012;               // 売買の価格差（片道0.06%）
export const MIN_RETAIL_RATE = 0.05;             // 個人向け国債の最低金利（%）

export interface BondLot {
  id: number;
  bond: BondId;
  face: number;          // 額面（円）
  coupon: number;        // 年利（%）
  issueDay: number;
  maturityDay: number;
  nextCoupon: number;
  cost: number;          // 取得額（円）
  received: number;      // 受け取った利子の累計
}

export interface BondState {
  lots: BondLot[];
  shock: Record<string, number>;  // 年限ごとの利回りの揺らぎ（%）
  interest: number;               // 受取利子の累計
  realized: number;               // 売却・償還の損益累計（利子を除く）
  history: { t: number; y2: number; y10: number; y30: number }[];
}

export const newBondState = (): BondState => ({ lots: [], shock: {}, interest: 0, realized: 0, history: [] });

const TENORS = [1, 2, 3, 5, 10, 20, 30];

/** 年限 T 年の市場利回り（%） */
export function yieldFor(e: Economy, st: BondState, T: number): number {
  const base = e.rate * 0.95 + 0.35 * Math.log(1 + T) + (e.inflation - 2) * 0.12 * Math.min(T, 10) / 10 - e.sentiment * 0.05 * Math.min(T, 10) / 10;
  // 揺らぎは近い年限から補間
  let lo = TENORS[0], hi = TENORS[TENORS.length - 1];
  for (const t of TENORS) { if (t <= T) lo = t; if (t >= T) { hi = t; break; } }
  const sLo = st.shock[lo] ?? 0, sHi = st.shock[hi] ?? 0;
  const shock = hi === lo ? sLo : sLo + (sHi - sLo) * (T - lo) / (hi - lo);
  return Math.max(0.001, base + shock);
}

/** 個人向け国債の適用金利（%） */
export function retailRate(e: Economy, st: BondState, def: BondDef): number {
  if (def.floating) return Math.max(MIN_RETAIL_RATE, yieldFor(e, st, 10) * 0.66);
  return Math.max(MIN_RETAIL_RATE, yieldFor(e, st, def.years) - (def.years === 3 ? 0.03 : 0.05));
}

/** 残存期間の利払い（日）と元本から、利回り y(%) で割り引いた現在価値（額面100あたり） */
export function pricePer100(lot: Pick<BondLot, 'coupon' | 'maturityDay' | 'nextCoupon'>, day: number, y: number): number {
  const k = 1 + y / 200;
  let pv = 0;
  for (let d = lot.nextCoupon; d <= lot.maturityDay + 1e-6; d += COUPON_DAYS) {
    if (d < day) continue;
    pv += (lot.coupon / 2) / Math.pow(k, 2 * ((d - day) / DAYS_PER_YEAR));
  }
  pv += 100 / Math.pow(k, 2 * Math.max(0, (lot.maturityDay - day) / DAYS_PER_YEAR));
  return pv;
}

/** 日次：利回りの揺らぎを更新 */
export function stepBondMarket(st: BondState, r: Rng, e: Economy, day: number) {
  const common = gauss(r) * 0.012;
  for (const t of TENORS) {
    const prev = st.shock[t] ?? 0;
    st.shock[t] = prev * 0.97 + common * (0.6 + t / 60) + gauss(r) * 0.006;
  }
  st.history.push({ t: day, y2: yieldFor(e, st, 2), y10: yieldFor(e, st, 10), y30: yieldFor(e, st, 30) });
  if (st.history.length > 480) st.history.splice(0, st.history.length - 480);
}

export const bondState = (s: GameState): BondState => (s.bonds ??= newBondState());
