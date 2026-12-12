// 法人向け融資（v27）：会社経営（FirmSim）の借入に、商品・銀行・審査の項目を加える。乱数なし。
// ・上限と基準の金利は既存の loanTerms（格付け・利益・資産・景気）から決め、商品と銀行で調整する
// ・黒字でも、借入が利益に比べて重すぎる・自己資本が薄い・資金繰りが悪化している会社には貸さない
// ・借入は会社の借入（f.loans）として記録し、返済は既存の会社の毎月の処理が行う（個人の現金とは別）
import { assetsOf, balance, debtOf, loanTerms, metrics } from '../firm/model';
import { FIRM_IND } from '../firm/industries';
import type { Firm } from '../firm/types';
import type { Game } from '../game';
import { clamp } from './calc';
import { BANK_DEF, CORP_PROD, type CorpKind } from './data';

const YEAR = 240;
const man = (v: number) => (Math.abs(v) >= 1e8 ? `${(v / 1e8).toFixed(1)}億円` : `${Math.round(v / 1e4).toLocaleString('ja-JP')}万円`);
const pc = (v: number) => `${(v * 100).toFixed(1)}%`;

export interface CorpCheck { label: string; value: string; grade: '◎' | '○' | '△' | '×'; note: string }
export interface CorpQuote {
  kind: CorpKind; bank: string; amount: number; months: number;
  rate: number; cap: number; pay: number; interest: number;
  approved: boolean; reasons: string[]; checks: CorpCheck[];
}

/** 審査（会社の状態は変えない） */
export function corpQuote(g: Game, f: Firm, kind: CorpKind, bank: string, amount: number, months?: number): CorpQuote {
  const p = CORP_PROD[kind];
  const d = BANK_DEF[bank];
  const ctx = g.firm.ctx();
  const stress = g.firm.homeStress();
  const t = loanTerms(f, ctx, stress, !!p.guarantee);
  const m = metrics(f);
  const b = balance(f);
  const debt = debtOf(f);
  const age = (g.day - f.founded) / YEAR;
  const ind = FIRM_IND[f.ind];
  const nb = g.bank?.bank(bank);
  const mo = Math.round(clamp(months ?? p.months, 12, p.months));
  // 金利：会社の格付け・景気（既存）＋商品＋銀行（大手は低く、地方は中小向けに柔軟、投資銀行はM&Aが得意）
  const bankAdj = !d ? 0 : d.kind === 'major' ? -0.1 : d.kind === 'regional' ? 0.3 : d.kind === 'invest' ? (kind === 'ma' ? -0.3 : 0.4) : d.kind === 'net' ? 0.5 : 0.2;
  const rate = Math.round(Math.max(0.3, t.rate + p.add + bankAdj) * 100) / 100;
  // 上限：既存の上限×商品の倍率（不動産は担保の分を上乗せ）。地方銀行は1社30億円、ネット銀行は5億円まで
  let cap = t.cap * p.capMult + (kind === 'property' ? Math.max(0, f.ppe) * 0.3 : 0);
  if (kind === 'startup') cap = age <= 2 ? Math.max(0, Math.max(3000e4, f.paidIn * 2) - debt) : 0;
  if (kind === 'emergency') cap = Math.max(cap, Math.max(1000e4, m.rev * 0.15) - debt * 0.1);
  if (d?.kind === 'regional') cap = Math.min(cap, 30e8);
  if (d?.kind === 'net') cap = Math.min(cap, 5e8);
  if (d?.kind === 'foreign' && !f.segs.some((s) => s.cty)) cap = Math.min(cap, 1e8);
  cap = Math.max(0, Math.floor(cap / 1e4) * 1e4);
  // 会社の借入は元金均等（毎月 元金÷回数＋利息）。初回の返済額と利息の総額
  const pay = Math.ceil(amount / mo + amount * rate / 1200);
  const interest = Math.round(amount * rate / 1200 * (mo + 1) / 2);
  // ---- 審査の項目
  const checks: CorpCheck[] = [];
  const gr = (ok: boolean, good: boolean, bad = false): CorpCheck['grade'] => (bad ? '×' : good ? '◎' : ok ? '○' : '△');
  checks.push({ label: '売上高', value: man(m.rev), grade: gr(m.rev > 1e8, m.rev > 10e8), note: '年換算の売上' });
  checks.push({ label: '営業利益', value: `${man(m.op)}（${pc(m.opMargin)}）`, grade: gr(m.op > 0, m.opMargin > 0.08, m.op < 0 && age > 2), note: '本業の利益' });
  checks.push({ label: '純利益', value: man(m.net), grade: gr(m.net > 0, m.roe > 0.08, m.net < 0 && age > 2) , note: '税引後の利益' });
  checks.push({ label: 'キャッシュフロー', value: man(m.ebitda), grade: gr(m.ebitda > 0, m.ebitda > debt * 0.2, m.ebitda < 0 && age > 1), note: '減価償却前の利益（返済の原資）' });
  checks.push({ label: '自己資本比率', value: pc(b.eqRatio), grade: gr(b.eqRatio > 0.15, b.eqRatio > 0.35, b.eqRatio < 0.05), note: '総資産のうち返す必要のないお金の割合' });
  const de = b.equity > 0 ? debt / b.equity : 99;
  checks.push({ label: '負債比率', value: b.equity > 0 ? `${(de * 100).toFixed(0)}%` : '債務超過', grade: gr(de < 2, de < 0.8, de > 4 || b.equity <= 0), note: '借入÷自己資本' });
  const lev = m.ebitda > 0 ? (debt + amount) / m.ebitda : 99;
  checks.push({ label: '既存の借入', value: `${man(debt)}（借入後 利益の${lev >= 99 ? '—' : lev.toFixed(1)}年分）`, grade: gr(lev < 5, lev < 3, lev > 7), note: '借入の合計÷キャッシュフロー' });
  checks.push({ label: '事業の成長性', value: m.growth ? pc(m.growth) : `業界 ${pc(ind.growth)}`, grade: gr((m.growth || ind.growth) > 0, (m.growth || ind.growth) > 0.08, (m.growth || ind.growth) < -0.1), note: '前年比の売上の伸び' });
  checks.push({ label: '業界の景気耐性', value: ind.beta <= 0.4 ? '強い' : ind.beta <= 0.8 ? 'ふつう' : '弱い', grade: gr(ind.beta <= 0.8, ind.beta <= 0.4), note: `${ind.name}は景気の影響を${ind.beta <= 0.4 ? '受けにくい' : ind.beta <= 0.8 ? 'ある程度受ける' : '受けやすい'}` });
  const coll = f.ppe * 0.6 + Math.max(0, f.cash) * 0.2;
  checks.push({ label: '担保価値', value: man(coll), grade: gr(coll > amount * 0.5, coll > amount, coll < amount * 0.1 && kind === 'property'), note: '設備・建物の簿価の60%など' });
  checks.push({ label: '経営年数', value: `${age.toFixed(1)}年`, grade: gr(age >= 1, age >= 3), note: '設立からの年数' });
  // ---- 判断
  const reasons: string[] = [];
  const runway = m.op < 0 ? f.cash / Math.max(1, -m.op / 12) : 99;
  if (f.state !== 'active') reasons.push('営業していない会社には貸せません');
  if (!nb || nb.status === 'failed' || nb.status === 'merged') reasons.push('この銀行とは取引できません');
  else if ((nb.status === 'stress' || nb.status === 'run') && kind !== 'emergency') reasons.push(`${nb.name}は経営の立て直し中のため、新しい融資を止めています`);
  if (f.rating === 'D') reasons.push('格付けが D（取引停止）です');
  if (kind === 'startup' && age > 2) reasons.push('創業融資は設立から2年以内の会社が対象です');
  if (!(amount > 0)) reasons.push('借入希望額を入力してください');
  if (f.ap > 0 && kind !== 'emergency') reasons.push(`支払いが滞っています（未払金 ${man(f.ap)}）。緊急支援融資を検討してください`);
  if (kind !== 'startup' && kind !== 'emergency') {
    if (b.equity <= 0) reasons.push('債務超過です（負債が資産を上回っています）');
    else if (b.eqRatio < 0.05 && age > 1) reasons.push(`自己資本比率が低すぎます（${pc(b.eqRatio)}）`);
    if (m.ebitda > 0 && lev > 7) reasons.push(`借入が利益に比べて重すぎます（借入後は利益の${lev.toFixed(1)}年分。上限7年分）`);
    if (m.ebitda <= 0 && age > 2) reasons.push('返済の原資になる利益（キャッシュフロー）が出ていません');
    if (runway < 2 && m.op < 0) reasons.push(`資金繰りが悪化しています（赤字で手元資金が約${Math.max(0, runway).toFixed(1)}か月分）`);
  }
  if (kind === 'emergency') {
    const need = f.ap > 0 || runway < 4 || stress > 0.25 || ctx.state === 'crisis' || ctx.state === 'recession' || ctx.state === 'bust';
    if (!need) reasons.push('緊急支援融資は、不況・災害・資金繰りの悪化のときに使えます');
  }
  if (kind === 'ma' && !(m.ebitda > 0)) reasons.push('M&A向け融資には安定した利益が必要です');
  if (amount > cap) reasons.push(`借入可能上限（${man(cap)}）を超えています`);
  if (d?.kind === 'invest' && kind !== 'ma' && kind !== 'expand' && f.listing.status !== 'listed' && m.rev < 50e8) reasons.push(`${d.name}は大企業・上場企業の資金調達とM&Aが中心です`);
  return { kind, bank, amount, months: mo, rate, cap, pay, interest, approved: reasons.length === 0, reasons, checks };
}

/** 法人融資を受ける（会社の現金が増え、会社の借入として毎月返済する） */
export function corpBorrow(g: Game, f: Firm, kind: CorpKind, bank: string, amount: number, months?: number): { ok: true } | { ok: false; error: string } {
  if (!g.firm.controls(f)) return { ok: false, error: '経営権のある会社だけが借りられます' };
  const q = corpQuote(g, f, kind, bank, Math.floor(amount), months);
  if (!q.approved) return { ok: false, error: `審査に通りませんでした：${q.reasons[0]}` };
  const p = CORP_PROD[kind];
  const amt = Math.floor(amount);
  f.loans.push({ id: g.firm.st.next++, kind: 'bank', bal: amt, rate: q.rate, pay: Math.ceil(amt / q.months), start: g.day, orig: amt, guarantee: !!p.guarantee, spr: q.rate - g.firm.ctx().rate, bank, prod: kind });
  f.cash += amt; f.today.borrowed += amt;
  g.firm.note(f, `${BANK_DEF[bank]?.name ?? '銀行'}から${p.name} ${man(amt)}（年${q.rate.toFixed(2)}%・${q.months}か月返済${p.guarantee ? '・代表者の個人保証つき' : ''}）`, 'neu');
  g.afterChange();
  return { ok: true };
}

/** 株式発行（増資）と銀行融資の比較 */
export function equityVsDebt(g: Game, f: Firm, amount: number, q: CorpQuote) {
  const off = g.firm.raiseOffer(f, f.listing.status === 'listed' ? 'public' : 'third');
  const pre = Math.max(1, off.pre);
  const dil = amount / (pre + amount);
  const mine = g.firm.playerShares(f) / Math.max(1, f.shares);
  return {
    loan: { cost: q.interest, yearly: Math.round(amount / q.months * 12 + amount * q.rate / 100), rate: q.rate, months: q.months, control: mine, note: '持株比率は変わらない。毎月の返済と利息が必要で、業績が悪くても返さなければならない' },
    equity: { pre, dil, after: mine * (1 - dil), ok: off.ok && amount <= off.max, why: off.ok ? (amount > off.max ? `一度に調達できるのは${man(off.max)}まで` : '') : off.why, note: '返済も利息もいらない。新しい株主に持分を渡すので、あなたの持株比率と将来の利益の取り分が下がる' },
    assets: assetsOf(f),
  };
}
