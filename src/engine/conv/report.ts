// コンビニ経営ダッシュボード用の集計（画面に依存しない純関数）。
import { addDay, emptyDay, extraCosts, netProfit, opProfit } from './sim';
import type { DayRecord } from './types';

export const MONTH_DAYS = 20;
export const YEAR_DAYS = 240;

export function sumDays(rs: DayRecord[]): DayRecord {
  const acc = emptyDay(rs.length ? rs[0].d : 0);
  for (const r of rs) addDay(acc, r);
  acc.sat = rs.length ? rs.reduce((a, r) => a + r.sat, 0) / rs.length : 0;
  return acc;
}

export interface MonthRow { m: number; days: number; rec: DayRecord }
/** 月ごとの集計（古い順）。今月（途中）も含む */
export function byMonth(hist: DayRecord[], n = 13): MonthRow[] {
  const map = new Map<number, DayRecord[]>();
  for (const r of hist) { const m = Math.floor(r.d / MONTH_DAYS); (map.get(m) ?? map.set(m, []).get(m)!).push(r); }
  return [...map.entries()].sort((a, b) => a[0] - b[0]).slice(-n).map(([m, rs]) => ({ m, days: rs.length, rec: sumDays(rs) }));
}

/** 経費の内訳（売上原価を除く営業経費＋営業外） */
export const COST_ITEMS: { key: keyof DayRecord; label: string; kind: 'var' | 'fixed'; color: string }[] = [
  { key: 'cogs', label: '商品仕入れ原価', kind: 'var', color: '#8a9ab2' },
  { key: 'roy', label: '本部チャージ（ロイヤリティ）', kind: 'var', color: '#d1a954' },
  { key: 'wages', label: '従業員の人件費', kind: 'fixed', color: '#5b8def' },
  { key: 'rent', label: '店舗賃料', kind: 'fixed', color: '#b7a6d9' },
  { key: 'waste', label: '廃棄商品の損失', kind: 'var', color: '#f04a5d' },
  { key: 'util', label: '水道光熱費', kind: 'fixed', color: '#3ccf9e' },
  { key: 'dep', label: '減価償却費', kind: 'fixed', color: '#7d8ba0' },
  { key: 'misc', label: 'その他運営経費', kind: 'fixed', color: '#8d99ae' },
  { key: 'fee', label: '決済手数料', kind: 'var', color: '#ef8f6b' },
  { key: 'ads', label: '広告宣伝費', kind: 'var', color: '#e86a92' },
  { key: 'maint', label: '設備維持費', kind: 'fixed', color: '#f2c14e' },
  { key: 'logi', label: '物流費（配送料）', kind: 'var', color: '#6bb7ef' },
];
export const val = (r: DayRecord, k: keyof DayRecord): number => (r[k] as number | undefined) ?? 0;

/**
 * 損益分岐点売上高（1日あたり）＝固定費 ÷ 限界利益率。
 * 変動費：仕入れ原価・本部チャージ・廃棄・決済手数料・広告宣伝費・物流費。固定費：人件費・賃料・光熱費・減価償却・維持費・その他
 */
export function breakEven(total: DayRecord, days: number) {
  if (total.rev <= 0 || days <= 0) return { fixed: 0, marginRate: 0, sales: Infinity, safety: 0 };
  let variable = 0, fixed = 0;
  for (const it of COST_ITEMS) (it.kind === 'var' ? (variable += val(total, it.key)) : (fixed += val(total, it.key)));
  const marginRate = 1 - variable / total.rev;
  const sales = marginRate > 0 ? fixed / days / marginRate : Infinity;
  const daily = total.rev / days;
  return { fixed: fixed / days, marginRate, sales, safety: Number.isFinite(sales) ? (daily - sales) / daily : -1 };
}

export interface Rating { id: 'slump' | 'small' | 'standard' | 'good' | 'boom'; name: string; grade: string; tone: 'pos' | 'neg' | 'neu'; note: string }
/** 経営状況の評価（1店舗・1日あたりの売上と、月間営業利益から）。売上は物価水準で割って比べる */
export function rateStore(dailySales: number, monthlyOp: number, priceLevel = 1): Rating {
  const s = dailySales / priceLevel;
  const base: Rating = s >= 1_000_000 ? { id: 'boom', name: '超繁盛店舗', grade: 'S', tone: 'pos', note: '日販100万円以上。人員とレジの処理能力が売上の上限になります' }
    : s >= 700_000 ? { id: 'good', name: '優良店舗', grade: 'A', tone: 'pos', note: '日販70〜100万円。安定して利益が出る水準です' }
    : s >= 500_000 ? { id: 'standard', name: '標準的な店舗', grade: 'B', tone: 'neu', note: '日販50〜70万円。経費の管理で利益が大きく変わります' }
    : s >= 350_000 ? { id: 'small', name: '小規模店舗', grade: 'C', tone: 'neu', note: '日販35〜50万円。人件費と廃棄を抑えないと利益が残りません' }
    : { id: 'slump', name: '経営不振', grade: 'D', tone: 'neg', note: '日販35万円未満。品ぞろえ・立地・競合を見直す必要があります' };
  if (monthlyOp < 0 && base.id !== 'slump') return { ...base, tone: 'neg', note: `${base.note}（現在は営業赤字です）` };
  return base;
}

export interface Driver { key: string; label: string; delta: number; hint: string }
/**
 * 利益が変わった原因：直近の期間と、その前の期間を「1日あたり」で比べ、利益への影響が大きい順に並べる。
 * delta は利益への影響（円/日。マイナス＝利益を減らした）
 */
export function profitDrivers(cur: DayRecord, curDays: number, prev: DayRecord, prevDays: number): Driver[] {
  if (curDays <= 0 || prevDays <= 0) return [];
  const per = (r: DayRecord, k: keyof DayRecord, n: number) => val(r, k) / n;
  const out: Driver[] = [];
  const custC = cur.cust / curDays, custP = prev.cust / prevDays;
  const tickC = cur.cust ? cur.rev / cur.cust : 0, tickP = prev.cust ? prev.rev / prev.cust : 0;
  const gmP = prev.rev ? (prev.rev - prev.cogs) / prev.rev : 0, gmC = cur.rev ? (cur.rev - cur.cogs) / cur.rev : 0;
  // 売上の変化を「客数」「客単価」に、粗利の変化を「粗利率」に分ける
  out.push({ key: 'cust', label: '来店客数', delta: (custC - custP) * tickP * gmP, hint: custC < custP ? '客足が減りました（競合・天候・景気・評判・レジ待ち）' : '客足が増えました' });
  out.push({ key: 'ticket', label: '客単価', delta: custC * (tickC - tickP) * gmP, hint: tickC < tickP ? '1人あたりの買上げが減りました（品切れ・品ぞろえ・節約志向）' : '1人あたりの買上げが増えました' });
  out.push({ key: 'gm', label: '粗利率（仕入れ価格・値引き）', delta: (cur.rev / curDays) * (gmC - gmP), hint: gmC < gmP ? '仕入れ価格の上昇や値引き販売で粗利率が下がりました' : '粗利率が改善しました' });
  const HINT: Record<string, [string, string]> = {
    roy: ['本部チャージが増えました（売上総利益に連動）', '本部チャージが減りました'], wages: ['人件費が増えました（増員・賃上げ・深夜手当）', '人件費が減りました'],
    rent: ['賃料が増えました', '賃料が減りました'], waste: ['廃棄が増えました（発注が多すぎる・客足の読み違い）', '廃棄が減りました'],
    util: ['水道光熱費が増えました（猛暑・寒波・燃料価格）', '水道光熱費が減りました'], dep: ['設備投資で減価償却費が増えました', '減価償却費が減りました'],
    misc: ['その他の運営経費が増えました', 'その他の運営経費が減りました'], fee: ['決済手数料が増えました', '決済手数料が減りました'],
    ads: ['広告宣伝費が増えました（キャンペーン）', '広告宣伝費が減りました'], maint: ['設備維持費が増えました', '設備維持費が減りました'], logi: ['物流費が増えました（配送回数・燃料価格）', '物流費が減りました'],
  };
  for (const it of COST_ITEMS) {
    if (it.key === 'cogs') continue;
    const d = per(cur, it.key, curDays) - per(prev, it.key, prevDays);
    out.push({ key: it.key as string, label: it.label, delta: -d, hint: HINT[it.key as string][d > 0 ? 0 : 1] });
  }
  const oth = per(cur, 'other', curDays) - per(prev, 'other', prevDays);
  out.push({ key: 'other', label: '特別損失（万引き・修理・トラブル対応）', delta: -oth, hint: oth > 0 ? '万引き・故障の修理・トラブル対応の費用が増えました' : '特別損失が減りました' });
  const inc = per(cur, 'income', curDays) - per(prev, 'income', prevDays);
  out.push({ key: 'income', label: '営業外収入（手数料・支援金）', delta: inc, hint: inc < 0 ? '開業支援金や手数料収入が減りました' : '手数料などの収入が増えました' });
  return out.filter((d) => Math.abs(d.delta) >= 1).sort((a, b) => a.delta - b.delta);
}

/** 利益の段階：営業利益 → 税引前 → 税引後 → 借入返済後（オーナーが受け取れる金額） */
export function profitLadder(r: DayRecord) {
  const op = opProfit(r), pre = netProfit(r);
  const interest = val(r, 'int'), tax = val(r, 'tax'), dep = val(r, 'dep'), prin = val(r, 'prin');
  const after = pre - interest - tax;
  return { gross: r.rev - r.cogs, op, pre, interest, tax, after, dep, prin, owner: after + dep - prin, extra: extraCosts(r) };
}
