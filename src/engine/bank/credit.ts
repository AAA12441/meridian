// 信用スコア（v27）：300〜850。ゲーム独自の計算（現実の信用情報機関の方式ではない）。
// ・基準の700に、年収・雇用形態・勤続年数・資産・預金・借入・返済の記録・延滞・債務不履行・収入の安定性による加点・減点を足す
// ・延滞・債務不履行などの出来事は時間とともに影響が薄れる（延滞は約1年、債務不履行は約3年で半分）
// ・不動産ローンの返済の記録（estate の信用スコアの増減）もここに取り込む（同じスコアを不動産の審査にも使う）
// ・乱数なし・状態を変えない
import { clamp } from './calc';
import type { CreditEv } from './types';

export interface CreditIn {
  day: number;
  /** 年収の見込み（給与・賞与・副業・事業・家賃・配当。円） */
  income: number;
  /** 雇用形態 */
  emp: 'full' | 'contract' | 'part' | 'freelance' | 'exec' | 'retired' | 'none';
  /** 勤続年数 */
  tenure: number;
  /** 純資産（円） */
  netWorth: number;
  /** 現金＋預金（円） */
  liquid: number;
  /** 年間の返済額（すべてのローン） */
  debtService: number;
  /** 無担保の借入残高 */
  unsecured: number;
  /** 借入残高の合計 */
  debt: number;
  /** 期日どおりの返済の回数 */
  onTime: number;
  /** 延滞中のローンがある */
  overdue: boolean;
  /** 月ごとの収入（直近6か月。足りなければ短い） */
  months: number[];
  ev: CreditEv[];
}

export interface Factor { key: string; label: string; pts: number; min: number; max: number; note: string; tip?: string }

const log2 = Math.log2, log10 = Math.log10;
export const EV_HALF: Record<CreditEv['k'], number> = { late: 240, default: 720, payoff: 480, estate: 360, card: 240 };
/** 出来事の今の影響（時間とともに半減） */
export function evNow(e: CreditEv, day: number): number { return e.pts * Math.pow(0.5, Math.max(0, day - e.d) / EV_HALF[e.k]); }

const EMP_PTS: Record<CreditIn['emp'], [number, string]> = {
  full: [20, '正社員'], contract: [0, '契約社員'], part: [-10, 'アルバイト・パート'], freelance: [-5, 'フリーランス'], exec: [10, '会社の役員'], retired: [0, '退職（資産で生活）'], none: [-15, '無職・求職中'],
};

export function factors(x: CreditIn): Factor[] {
  const out: Factor[] = [];
  const man = (v: number) => `${Math.round(v / 1e4).toLocaleString('ja-JP')}万円`;
  // 年収：200万→−10、400万→+10、800万→+30、1,600万以上→+50
  const inc = x.income > 0 ? clamp(-10 + 20 * log2(x.income / 200e4), -40, 50) : -15;
  out.push({ key: 'income', label: '年収', pts: inc, min: -40, max: 50, note: x.income > 0 ? `年収の見込み ${man(x.income)}` : '継続的な収入がありません', tip: '仕事・副業・個人事業・家賃などの収入が増えると上がります' });
  let emp = EMP_PTS[x.emp][0];
  if (x.emp === 'freelance' && x.income <= 0) emp = -15;
  if (x.emp === 'retired' && x.netWorth < 1e8) emp = -10;
  out.push({ key: 'emp', label: '雇用形態', pts: emp, min: -15, max: 20, note: EMP_PTS[x.emp][1], tip: '正社員・役員として安定して働くと上がります' });
  const ten = x.emp === 'full' || x.emp === 'contract' || x.emp === 'part' || x.emp === 'exec' ? Math.min(5, x.tenure) * 5 : 0;
  out.push({ key: 'tenure', label: '勤続年数', pts: ten, min: 0, max: 25, note: ten > 0 ? `${x.tenure.toFixed(1)}年` : '勤務先がありません', tip: '同じ勤務先で長く働くほど上がります（5年で最大）' });
  const nw = x.netWorth <= 0 ? -20 : clamp(-10 + 12 * log10(x.netWorth / 1e5), -10, 45);
  out.push({ key: 'nw', label: '保有資産（純資産）', pts: nw, min: -20, max: 45, note: `純資産 ${man(x.netWorth)}`, tip: '資産が負債を上回るほど上がります' });
  const lq = x.liquid < 10e4 ? -10 : clamp(-10 + 15 * log10(x.liquid / 1e5), -10, 25);
  out.push({ key: 'liquid', label: '預金残高', pts: lq, min: -10, max: 25, note: `現金と預金 ${man(x.liquid)}`, tip: '生活費の数か月分以上の現金・預金があると上がります' });
  const cap = Math.max(x.income, 1);
  const dti = x.debtService / cap;
  let debt = x.debt <= 0 ? 10 : clamp(10 - 120 * Math.max(0, dti - 0.1), -70, 10);
  if (x.income <= 0 && x.debtService > 0) debt = -50;
  if (x.unsecured > x.income / 3 && x.unsecured > 0) debt -= 25;
  out.push({ key: 'debt', label: '借入残高', pts: debt, min: -95, max: 10, note: x.debt > 0 ? `残高 ${man(x.debt)}・年収に対する返済の割合 ${x.income > 0 ? Math.round(dti * 100) + '%' : '—'}` : '借入はありません', tip: '年間の返済額が年収の10%以下だと満点。無担保の借入が年収の1/3を超えると大きく下がります' });
  const hist = Math.min(40, x.onTime);
  out.push({ key: 'hist', label: '返済の記録', pts: hist, min: 0, max: 40, note: x.onTime > 0 ? `期日どおりの返済 ${x.onTime}回` : '返済の記録はまだありません', tip: 'ローンを期日どおりに返すたびに上がります（40回で最大）' });
  let late = 0, def = 0, est = 0, good = 0;
  for (const e of x.ev) {
    const v = evNow(e, x.day);
    if (e.k === 'late' || e.k === 'card') late += v; else if (e.k === 'default') def += v; else if (e.k === 'estate') est += v; else good += v;
  }
  if (x.overdue) late -= 20;
  out.push({ key: 'late', label: '支払いの遅れ', pts: Math.round(late), min: -200, max: 0, note: late < -0.5 ? '延滞の記録があります（約1年で影響が半分になります）' : '延滞はありません', tip: '延滞があるとすぐに大きく下がります。延滞中の分を返すのが最優先です' });
  out.push({ key: 'default', label: '債務不履行', pts: Math.round(def), min: -400, max: 0, note: def < -0.5 ? '債務不履行の記録があります（約3年で影響が半分になります）' : 'ありません', tip: '3か月続けて延滞すると債務不履行になり、長く記録が残ります' });
  if (Math.abs(est) >= 0.5 || Math.abs(good) >= 0.5) out.push({ key: 'record', label: '完済・不動産ローンの記録', pts: Math.round(est + good), min: -300, max: 60, note: '不動産ローンの返済・延滞・競売と、ローンの完済の記録', tip: 'ローンを完済すると上がり、競売になると大きく下がります' });
  // 収入の安定性：月ごとの収入のばらつき
  let stab = 0, sn = '記録がまだ少ないため評価していません';
  const ms = x.months;
  if (ms.length >= 3) {
    const mean = ms.reduce((a, v) => a + v, 0) / ms.length;
    if (mean <= 0) { stab = -20; sn = 'この数か月、収入がありません'; }
    else {
      const sd = Math.sqrt(ms.reduce((a, v) => a + (v - mean) ** 2, 0) / ms.length);
      const cv = sd / mean;
      stab = clamp(25 - cv * 45, -25, 25);
      sn = cv < 0.15 ? '毎月の収入が安定しています' : cv < 0.5 ? '収入に多少のばらつきがあります' : '収入の変動が大きい状態です';
    }
  }
  out.push({ key: 'stab', label: '収入の安定性', pts: Math.round(stab), min: -25, max: 25, note: sn, tip: '毎月の収入が安定しているほど上がります' });
  for (const f of out) f.pts = Math.round(f.pts);
  return out;
}

export const BASE_SCORE = 700;
export function scoreOf(fs: Factor[]): number { return Math.round(clamp(BASE_SCORE + fs.reduce((a, f) => a + f.pts, 0), 300, 850)); }

export function scoreBand(v: number): { label: string; tone: 'up' | 'flat' | 'down' } {
  return v >= 780 ? { label: '非常に良好', tone: 'up' } : v >= 720 ? { label: '良好', tone: 'up' } : v >= 660 ? { label: '標準', tone: 'flat' } : v >= 580 ? { label: 'やや注意', tone: 'down' } : { label: '要注意', tone: 'down' };
}
