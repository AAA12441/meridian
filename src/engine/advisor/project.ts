// 将来の資産の試算と目標の進み具合（前提を置いた単純な複利計算。結果を保証するものではない）
import type { Game } from '../game';
import { JOB_MAP } from '../career/jobs';
import type { AdvGoal } from './types';
import { clamp, type Snap } from './snapshot';
import { man, months, pc } from './analyze';

export interface ProjInput {
  /** 現金（増えない前提） */
  cash: number;
  /** 投資資産（想定利回りで増減） */
  invested: number;
  /** 毎月の収入・支出（円） */
  income: number;
  expense: number;
  /** 黒字のうち投資に回す割合 0..1 */
  investRate: number;
  /** 標準シナリオの想定利回り（年率%） */
  ret: number;
  years: number;
}
export interface ProjPoint { m: number; opt: number; base: number; pes: number }
export const PROJ_MARKS: [number, string][] = [[1, '1か月後'], [12, '1年後'], [36, '3年後'], [60, '5年後'], [120, '10年後'], [240, '20年後']];
/** 標準の想定利回り（年率%）。楽観は＋3、悲観は−4。収支は楽観で黒字1.1倍、悲観で0.8倍（赤字は1.2倍） */
export const BASE_RET = 4, OPT_ADD = 3, PES_SUB = 4;

function run(i: ProjInput, ret: number, saveMul: number, n: number): number[] {
  let cash = i.cash, inv = i.invested;
  const r = Math.pow(1 + ret / 100, 1 / 12) - 1;
  const sv0 = i.income - i.expense;
  const sv = sv0 >= 0 ? sv0 * saveMul : sv0 * (2 - saveMul);
  const out = [cash + inv];
  for (let m = 1; m <= n; m++) {
    inv *= 1 + r;
    if (sv >= 0) { inv += sv * i.investRate; cash += sv * (1 - i.investRate); }
    else { cash += sv; if (cash < 0) { inv += cash; cash = 0; } if (inv < 0) inv = 0; }
    out.push(cash + inv);
  }
  return out;
}
export function project(i: ProjInput): ProjPoint[] {
  const n = Math.round(clamp(i.years, 1, 40) * 12);
  const b = run(i, i.ret, 1, n), o = run(i, i.ret + OPT_ADD, 1.1, n), p = run(i, i.ret - PES_SUB, 0.8, n);
  return b.map((v, m) => ({ m, base: Math.round(v), opt: Math.round(o[m]), pes: Math.round(p[m]) }));
}
export function defaultInput(sn: Snap, years = 20): ProjInput {
  const invested = Math.max(0, sn.total - sn.cash - sn.reserved);
  return {
    cash: Math.max(0, sn.cash + sn.reserved), invested, income: Math.round(sn.income.total), expense: Math.round(sn.expense.total),
    investRate: sn.plans > 0 && sn.saving > 0 ? clamp(sn.planMonthly / sn.saving, 0.1, 1) : invested > 0 ? 0.5 : 0, ret: BASE_RET, years,
  };
}
/** 標準シナリオで target に届くまでの月数（50年以内に届かなければ null） */
export function monthsTo(i: ProjInput, target: number): number | null {
  const b = run(i, i.ret, 1, 600);
  const k = b.findIndex((v) => v >= target);
  return k < 0 ? null : k;
}
/** years 年で target に届くために必要な毎月の積み増し（標準シナリオ・全額を投資に回す前提） */
export function needMonthly(start: number, target: number, years: number, ret = BASE_RET): number {
  const n = years * 12, r = Math.pow(1 + ret / 100, 1 / 12) - 1;
  const fv = start * Math.pow(1 + r, n);
  if (fv >= target) return 0;
  return (target - fv) * r / (Math.pow(1 + r, n) - 1);
}

export interface GoalStatus { title: string; now: string; target: string; pct: number; done: boolean; eta: string; need: string; advice: string; path: string }
export function goalStatus(g: Game, sn: Snap, goal: AdvGoal): GoalStatus {
  const inp = defaultInput(sn);
  const etaTxt = (m: number | null) => (m === null ? '今の収支のままでは50年以内に届きません' : m === 0 ? '達成済み' : `標準シナリオで約${months(m)}後`);
  const prog = (now: number, base: number, target: number) => (target <= base ? (now >= target ? 1 : 0) : clamp((now - base) / (target - base), 0, 1));
  switch (goal.kind) {
    case 'assets': {
      const m = monthsTo(inp, goal.value), need = needMonthly(sn.total, goal.value, 10);
      return { title: `純資産 ${man(goal.value)}`, now: man(sn.total), target: man(goal.value), pct: prog(sn.total, goal.base, goal.value), done: sn.total >= goal.value, eta: etaTxt(sn.total >= goal.value ? 0 : m),
        need: need > 0 ? `10年で届くには毎月 ${man(need)} の積み増し（年${inp.ret}%の前提）` : '今の資産を年4%で運用できれば10年以内に届く計算です', advice: sn.saving < need ? `今の黒字（月 ${man(sn.saving)}）では足りません。収入を上げるか期間を延ばす必要があります` : '今の黒字を続ければ届く見込みです', path: '/advisor/plan' };
    }
    case 'divMonth': case 'divLife': {
      const target = goal.kind === 'divLife' ? sn.expense.livingRef : goal.value;
      const y = sn.div.portYield > 0.005 ? sn.div.portYield : 0.035;
      const capital = (target * 12) / y, have = (sn.div.monthly * 12) / y;
      const m = monthsTo({ ...inp, cash: 0, invested: have, investRate: 1 }, capital);
      return { title: goal.kind === 'divLife' ? `配当金だけで生活する（月 ${man(target)}）` : `月あたりの配当金 ${man(target)}`, now: `月 ${man(sn.div.monthly)}（予想・税引前）`, target: `月 ${man(target)}`, pct: prog(sn.div.monthly, goal.base, target), done: sn.div.monthly >= target,
        eta: etaTxt(sn.div.monthly >= target ? 0 : m), need: `利回り${pc(y)}なら、配当を出す資産が約 ${man(capital)} 必要です（今は約 ${man(have)} 相当）`, advice: '毎月の黒字を配当を出す資産に回し、受け取った配当も再投資すると近づきます', path: '/dividend' };
    }
    case 'salary': {
      const now = sn.job?.pay ?? 0;
      const hit = sn.ready.find((r) => r.pay >= goal.value) ?? null, aim = sn.aims.find((a) => a.j.pay >= goal.value) ?? null;
      return { title: `月収（額面）${man(goal.value)}`, now: man(now), target: man(goal.value), pct: prog(now, goal.base, goal.value), done: now >= goal.value, eta: now >= goal.value ? '達成済み' : hit ? '応募できる求人があります' : '昇進・転職・スキル次第',
        need: hit ? `「${hit.j.name}」（月給 ${man(hit.pay)}）に応募できます` : aim ? `「${aim.j.name}」（目安 ${man(aim.j.pay)}）が候補。${aim.blocks[0] ?? (aim.gaps[0] ? '推奨スキルに不足があります' : '')}` : '今の職で昇進を重ねるか、より上位の職を目指します', advice: '給与は職種と役職で決まります。必要なスキルと経験を先に確認しましょう', path: '/career/jobs' };
    }
    case 'job': {
      const j = JOB_MAP[goal.target ?? ''];
      const ck = j ? g.career.check(j) : null;
      const done = !!j && g.career.st.job?.job === j.id;
      return { title: `「${j?.name ?? '—'}」に就く`, now: done ? '就業中' : ck ? `適合度 ${Math.round(ck.score)}点` : '—', target: '採用', pct: done ? 1 : ck ? clamp(ck.score / 100, 0, 0.95) : 0, done, eta: done ? '達成済み' : ck?.ok ? '応募の条件を満たしています' : '条件を満たしてから',
        need: ck && !ck.ok ? ck.blocks.slice(0, 2).join('／') : ck?.gaps.length ? '推奨スキルに不足があります（応募はできます）' : '求人が出ているか確認してください', advice: ck && !ck.ok ? '足りない条件を1つずつ埋めます。講座・資格・実務経験のどれが必要かを確認しましょう' : '求人検索でこの職種の募集を探してください', path: '/career/jobs' };
    }
    case 'debtFree': {
      const m = sn.expense.loan > 0 ? sn.debt / sn.expense.loan : null;
      return { title: '借金を完済する', now: `残り ${man(sn.debt)}`, target: '¥0', pct: goal.base > 0 ? clamp(1 - sn.debt / goal.base, 0, 1) : sn.debt <= 0 ? 1 : 0, done: sn.debt <= 0, eta: sn.debt <= 0 ? '達成済み' : m ? `今の返済額で約${months(m)}（利息を除く目安）` : '返済の予定がありません',
        need: sn.debt > 0 ? `毎月の返済 ${man(sn.expense.loan)}。繰上げ返済で期間を縮められます` : '負債はありません', advice: '金利の高い借入から先に返すと利息が減ります', path: '/estate/loans' };
    }
    default: {
      const r = sn.fi.ratio;
      return { title: '経済的自立を達成する', now: `生活費の${pc(r, 0)}をまかなえています`, target: '100%', pct: clamp(r, 0, 1), done: r >= 1, eta: r >= 1 ? '達成済み' : etaTxt(monthsTo(inp, sn.fi.living * 12 / 0.04)),
        need: `生活費（月 ${man(sn.fi.living)}）を年4%の取り崩しでまかなうには、金融資産が約 ${man(sn.fi.living * 12 / 0.04)} 必要です`, advice: '配当・家賃・事業の収入を増やすか、金融資産を積み上げます', path: '/career/life' };
    }
  }
}
