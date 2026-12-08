// v23：会社経営の「経営アシスト」（初心者向け）。会社の数字・業種・世界経済から、次にやるとよいこと・経営診断・
// 成長段階・目標を作る。外部AIは使わず、乱数も使わない（同じ状況なら同じ結果）。会社の状態は一切変えない。
// 提案は「見込み」であり、成功を約束しない（リスクと確からしさを必ず添える）。実行はプレイヤーが画面で行う。
import type { Firm } from './types';
import type { FirmSim } from './sim';
import { FIRM_IND, STAGE_REQ } from './industries';
import { balance, clamp, loanTerms, metrics, MONTH, needStaff, opInc, steadyMargin, YEAR } from './model';
import { ipoCriteria } from './ipo';
import { facAdvice } from './facility';

export type AssistLevel = 'full' | 'lite' | 'off';
export const ASSIST_LEVELS: { id: AssistLevel; name: string; desc: string }[] = [
  { id: 'full', name: '詳細アシスト', desc: '初心者向け。次にやることを詳しく、用語の解説・警告・画面への案内・メリットとデメリットも表示' },
  { id: 'lite', name: '簡易アシスト', desc: '中級者向け。重要な提案と重大な問題だけ。詳しい説明はタップで開く' },
  { id: 'off', name: 'オフ', desc: '上級者向け。提案・案内・通知を出さず、自分の判断で経営する' },
];
export interface AssistState {
  level: AssistLevel;
  /** 閉じた・後で見るにした提案（キー＝会社id:提案id → この日まで出さない） */
  hide: Record<string, number>;
  /** 政策金利の記録（月に1回。金利の上がり下がりの判定） */
  rates: { d: number; r: number }[];
}
export function assistOf(sim: FirmSim): AssistState {
  const st = sim.st as typeof sim.st & { assist?: AssistState };
  return (st.assist ??= { level: 'full', hide: {}, rates: [] });
}
/** 日付が変わるときに1回（月初に政策金利を記録し、期限の切れた「閉じた提案」を消す） */
export function assistDay(sim: FirmSim, day: number, rate: number) {
  const a = assistOf(sim);
  if (day % MONTH === 0 && a.rates[a.rates.length - 1]?.d !== day) { a.rates.push({ d: day, r: rate }); if (a.rates.length > 12) a.rates.shift(); }
  for (const k of Object.keys(a.hide)) if (a.hide[k] < day) delete a.hide[k];
}

// ---------------------------------------------------------------- 型
export type LifeStage = 'startup' | 'growth' | 'expand' | 'mature' | 'crisis';
export const LIFE_NAME: Record<LifeStage, string> = { startup: '創業期', growth: '成長期', expand: '拡大期', mature: '成熟期', crisis: '経営危機' };
export type Pri = 'urgent' | 'recommend' | 'chance' | 'caution';
export const PRI_NAME: Record<Pri, string> = { urgent: '最優先', recommend: 'おすすめ', chance: '成長機会', caution: '注意' };
export type Tab = 'ov' | 'fin' | 'biz' | 'hr' | 'fund' | 'holders' | 'ipo' | 'policy';
export interface AssistAction {
  id: string; pri: Pri;
  title: string; why: string; effect: string; cost: string; risk: string;
  /** 確からしさ（見込みの当たりやすさ） */
  conf: '低' | '中' | '高';
  /** 移動する画面（会社の中のタブ） */
  tab: Tab; goLabel: string;
  /** 向き（拡大・縮小）。矛盾する提案を同時に出さないため */
  dir: 'expand' | 'shrink' | 'none';
  /** 同時に出さない組（同じ組は上位の1つだけ） */
  group?: string;
  score: number;
}
export interface DiagItem { id: string; name: string; score: number; reason: string; fix: string }
export type Overall = '非常に良好' | '良好' | '安定' | '要改善' | '危険' | '倒産の危機';
export interface Goal { id: string; name: string; v: number; now: string; target: string; done: boolean }
export interface StageHint { text: string; done: boolean; tab?: Tab }
export interface Analysis {
  life: LifeStage; lifeWhy: string;
  diag: DiagItem[]; total: number; overall: Overall;
  actions: AssistAction[];
  hints: StageHint[];
  goals: Goal[];
  /** 画面の要約（1行） */
  headline: string;
}

// ---------------------------------------------------------------- 補助
const man = (v: number) => {
  const a = Math.abs(v), s = v < 0 ? '−' : '';
  if (a >= 1e12) return `${s}${(a / 1e12).toFixed(1)}兆円`;
  if (a >= 1e8) return `${s}${(a / 1e8).toFixed(a >= 1e10 ? 0 : 1)}億円`;
  return `${s}${Math.round(a / 1e4).toLocaleString('ja-JP')}万円`;
};
const pc = (v: number, d = 0) => `${(v * 100).toFixed(d)}%`;
const sc = (x: number) => Math.round(clamp(x, 0, 100));

export interface AssistEnv {
  /** 同業の上場企業（ゲーム内）の営業利益率の中央値と社数。いなければ null */
  peer: { margin: number; n: number } | null;
}

/** 会社の分析（画面を開いたときに計算。軽い計算だけ） */
export function analyzeFirm(sim: FirmSim, f: Firm, env: AssistEnv): Analysis {
  const ctx = sim.ctx();
  const day = sim.day;
  const m = metrics(f);
  const b = balance(f);
  const d = FIRM_IND[f.ind];
  const main = FIRM_IND[f.segs[0]?.ind ?? f.ind];
  const size = sim.stage(f);
  const need = needStaff(f);
  const months = f.months;
  const last = months[months.length - 1];
  const lastOp = last ? opInc(last) : opInc(f.today);
  const monthCost = last ? last.cogs + last.labor + last.fixed + last.ads + last.rd + last.other + last.intExp : Math.max(1, (m.rev - m.op) / 12);
  const burn = Math.max(0, -m.ebitda) / 12; // 月の現金の減り（営業の赤字）
  const runway = burn > 0 ? Math.max(0, f.cash) / burn : Infinity;
  const profitMonths = (() => { let n = 0; for (let i = months.length - 1; i >= 0 && opInc(months[i]) > 0; i--) n++; return n; })();
  const everProfit = months.some((p) => opInc(p) > 0);
  const recentGrowth = (() => {
    if (m.growth) return m.growth;
    const r3 = months.slice(-3).reduce((a, p) => a + p.rev, 0), p3 = months.slice(-6, -3).reduce((a, p) => a + p.rev, 0);
    return months.length >= 6 && p3 > 0 ? Math.pow(r3 / p3, 4) - 1 : 0;
  })();
  const norm = steadyMargin(main) || 0.08;
  const share = sim.share(f), shareCap = main.shareCap || 0.2;
  const staffRatio = need > 0 ? f.emp / need : 1;
  const laborRatio = m.rev > 0 ? m.labor / m.rev : 0;
  const normLabor = main.unitRev > 0 ? (main.staff * main.wage) / main.unitRev : 0.3;
  const ind = ctx.ind(main.wx);
  const bad = ctx.state === 'recession' || ctx.state === 'crisis' || ctx.state === 'bust' || ctx.gdp < 0;
  const rates = sim.st.assist?.rates ?? []; // 読むだけ（分析で状態を作らない）
  const r6 = rates.length ? rates[Math.max(0, rates.length - 4)].r : ctx.rate;
  const rateUp = ctx.rate - r6 >= 0.4 || ctx.rate >= 4;
  const varLoans = f.loans.filter((l) => !l.ext && l.spr !== undefined).reduce((x, l) => x + l.bal, 0);
  const debt = m.debt;
  const lev = m.ebitda > 0 ? m.netDebt / m.ebitda : m.netDebt > 0 ? 99 : 0;
  const cap = loanTerms(f, ctx, sim.homeStress(), false);
  const finance = d.group === 'finance';
  const young = (day - f.founded) < YEAR;

  // ------------------------------------------------------------ 経営診断（0〜100点。業種・規模で基準を変える）
  const eqNorm = finance ? 0.08 : d.group === 'industry' ? 0.35 : 0.4;
  const diag: DiagItem[] = [];
  {
    const s1 = f.ap > 0 ? 5 : sc(50 + (b.eqRatio - eqNorm) * 120 - clamp(lev - 3, 0, 10) * 5);
    diag.push({ id: 'fin', name: '財務健全性', score: s1,
      reason: `自己資本比率 ${pc(b.eqRatio)}（${finance ? '金融業' : d.group === 'industry' ? '製造・インフラ' : 'この業種'}の目安 ${pc(eqNorm)}）${debt > 0 ? `・借入は利益（EBITDA）の${lev >= 99 ? '回収できない水準' : `${lev.toFixed(1)}年分`}` : '・借入なし'}${f.ap > 0 ? `・支払いの延滞 ${man(f.ap)}` : ''}`,
      fix: s1 >= 70 ? '今の水準を保ちましょう。余裕があれば成長への投資に回せます' : '利益を積み上げる・増資で自己資本を厚くする・借入を返すと上がります' });
    const s2 = m.rev <= 0 ? 10 : sc(55 + ((m.opMargin - norm) / Math.max(0.05, Math.abs(norm))) * 30 + (m.net > 0 ? 5 : -10));
    diag.push({ id: 'profit', name: '収益性', score: s2,
      reason: `営業利益率 ${pc(m.opMargin, 1)}（${main.name}の標準的な水準 約${pc(norm, 0)}）${env.peer ? `・同業の上場企業の中央値 ${pc(env.peer.margin, 1)}` : ''}`,
      fix: s2 >= 65 ? '利益率は十分です。値下げ競争に巻き込まれないよう品質と知名度を保ちましょう' : '固定費・人件費の見直し、拠点の稼働の改善、不採算の拠点の整理で上がります' });
    const expect = young || size <= 1 ? 0.3 : size <= 3 ? 0.12 : 0.05;
    const s3 = sc(50 + (recentGrowth - expect * 0.5) / Math.max(0.02, expect) * 35);
    diag.push({ id: 'growth', name: '成長性', score: s3,
      reason: `売上の伸び ${recentGrowth ? pc(recentGrowth) : 'まだ測れません'}（この規模の目安 ${pc(expect)}）・業界の長期の伸び ${pc(main.growth)}`,
      fix: s3 >= 65 ? '伸びが続くうちに、人員と拠点の不足がないか確かめましょう' : '拠点を増やす・広告で知名度を上げる・研究開発で品質を上げると伸びやすくなります' });
    const s4 = f.ap > 0 ? 0 : runway === Infinity ? sc(60 + Math.min(40, (f.cash / Math.max(1, monthCost)) * 4)) : sc(runway * 8);
    diag.push({ id: 'cash', name: '資金繰り', score: s4,
      reason: f.ap > 0 ? `支払いが滞っています（延滞 ${man(f.ap)}）` : runway === Infinity ? `営業で現金が増えています・現金 ${man(f.cash)}（月の経費の約${(f.cash / Math.max(1, monthCost)).toFixed(1)}か月分）` : `今の赤字（月 ${man(burn)}）が続くと、現金は約${runway.toFixed(1)}か月分`,
      fix: s4 >= 70 ? '手元資金は十分です' : '借入・増資で資金を確保し、同時に赤字の原因（人件費・固定費・稼働の低い拠点）を直しましょう' });
    const revPerEmp = f.emp > 0 ? m.rev / f.emp : 0;
    const normRpe = main.staff > 0 ? (main.unitRev * (main.base ?? 1)) / main.staff : revPerEmp;
    const s5 = sc(50 + clamp((revPerEmp / Math.max(1, normRpe) - 0.8) * 60, -40, 35) - Math.abs(staffRatio - 1) * 40 + clamp(m.roa * 150, -15, 15));
    diag.push({ id: 'eff', name: '経営効率', score: s5,
      reason: `従業員1人あたりの売上 ${man(revPerEmp)}（業種の目安 ${man(normRpe)}）・必要な人数に対して ${pc(staffRatio)}・ROA ${pc(m.roa, 1)}`,
      fix: staffRatio < 0.9 ? '人手が足りず売上を取りこぼしています。採用しましょう' : staffRatio > 1.15 ? '必要な人数より多く雇っています。配置を見直しましょう' : '拠点の立ち上がりを待ち、稼働を上げると改善します' });
    const s6 = sc(f.quality * 0.35 + f.brand * 0.25 + clamp(share / Math.max(0.001, shareCap), 0, 1) * 30 + (env.peer ? clamp((m.opMargin - env.peer.margin) * 150, -10, 10) : 0) + main.barrier * 2);
    diag.push({ id: 'comp', name: '競争力', score: s6,
      reason: `品質 ${Math.round(f.quality)}点・知名度 ${Math.round(f.brand)}点・国内シェア ${pc(share, 2)}（1社で取れる上限の目安 ${pc(shareCap, 0)}）・参入障壁 ${main.barrier}/5${env.peer ? `・同業の上場企業 ${env.peer.n}社` : ''}`,
      fix: '研究開発で品質を、広告で知名度を上げると、売上と価格の両方で有利になります' });
    let risk = 80;
    risk -= clamp(lev - 2, 0, 10) * 4;
    risk -= f.segs.length <= 1 ? 10 : 0;
    risk -= bad ? 10 * Math.max(0.5, main.beta) : 0;
    risk -= rateUp && debt > 0 ? 8 : 0;
    risk -= f.segs.some((s) => s.cty) ? 4 : 0;
    risk -= m.cover < 2 && debt > 0 ? 12 : 0;
    risk -= f.morale < 35 ? 8 : 0;
    risk -= f.comp < 40 ? 8 : 0;
    risk -= f.loans.some((l) => l.guarantee) ? 5 : 0;
    const s7 = sc(risk);
    diag.push({ id: 'risk', name: '経営リスク（高いほど安全）', score: s7,
      reason: [f.segs.length <= 1 ? '事業が1つだけ' : `${f.segs.length}事業に分散`, bad ? `景気が悪い局面（${ctx.state}）` : '景気は平常', debt > 0 ? `利払いの余裕 ${m.cover >= 99 ? '十分' : `${m.cover.toFixed(1)}倍`}` : '借入なし', rateUp ? '金利が上がっている' : '', f.loans.some((l) => l.guarantee) ? '個人保証の借入あり' : ''].filter(Boolean).join('・'),
      fix: '借入を減らす・事業を分散する・手元資金を厚くすると、景気や金利の変化に強くなります' });
  }
  const W: Record<string, number> = { fin: 1.2, profit: 1.2, growth: 0.8, cash: 1.5, eff: 0.8, comp: 0.8, risk: 1 };
  const total = Math.round(diag.reduce((x, i) => x + i.score * W[i.id], 0) / diag.reduce((x, i) => x + W[i.id], 0));
  let overall: Overall = total >= 80 ? '非常に良好' : total >= 66 ? '良好' : total >= 52 ? '安定' : total >= 38 ? '要改善' : '危険';
  if (f.ap > 0 && (f.stress >= 5 || f.cash < 0)) overall = '倒産の危機';
  else if (f.ap > 0 || runway < 2) overall = total < 52 ? '危険' : '要改善';

  // ------------------------------------------------------------ 成長段階（設立年数ではなく、財務・規模・成長率から）
  let life: LifeStage, lifeWhy: string;
  if (f.ap > 0 || runway < 3 || (m.op < 0 && (f.lossMonths ?? 0) >= 6 && runway < 9) || b.equity < 0) {
    life = 'crisis'; lifeWhy = f.ap > 0 ? '支払いが滞っています' : b.equity < 0 ? '負債が資産を上回っています（債務超過）' : `赤字が続き、資金が約${runway === Infinity ? '−' : runway.toFixed(1)}か月分`;
  } else if (!everProfit || size <= 0 || (m.rev < STAGE_REQ[2].rev * 0.5 && months.length < 12)) {
    life = 'startup'; lifeWhy = !everProfit ? 'まだ黒字の月がありません' : '事業の規模がまだ小さい段階です';
  } else if (recentGrowth >= 0.12 && size <= 3) {
    life = 'growth'; lifeWhy = `売上が年${pc(recentGrowth)}で伸びています`;
  } else if (size >= 3 && m.op > 0 && (recentGrowth >= 0.05 || share >= shareCap * 0.5) && f.segs.length < 4) {
    life = 'expand'; lifeWhy = share >= shareCap * 0.5 ? '主力事業のシェアが上限に近づき、次の柱が必要な段階です' : '利益を出しながら規模が大きくなっています';
  } else if (m.op > 0 && recentGrowth < 0.05 && size >= 2) {
    life = 'mature'; lifeWhy = '利益は出ていますが、伸びが落ち着いています';
  } else { life = recentGrowth >= 0.05 ? 'growth' : 'startup'; lifeWhy = recentGrowth >= 0.05 ? '売上が伸びています' : '収益の基盤を固める段階です'; }

  // ------------------------------------------------------------ 次のおすすめ行動（実行できるものだけ・矛盾しないように）
  const acts: AssistAction[] = [];
  const add = (x: Omit<AssistAction, 'score'> & { score?: number }) => acts.push({ score: 50, ...x });
  const unlocked = (id: string) => sim.unlocked(f, id);
  const unitCost = Math.round(main.unitCost * ctx.cpi);
  const pendingN = f.approvals.length + f.decisions.length;

  if (pendingN > 0) add({ id: 'pending', pri: 'urgent', title: '承認待ちの案件に答えましょう', why: `経営陣からの承認依頼・判断が${pendingN}件あります`, effect: '期限内に答えないと、初期の選択で自動的に決まります', cost: '案件ごとに異なる', risk: '内容をよく読まずに承認すると、資金を大きく使うことがあります', conf: '高', tab: 'ov', goLabel: '承認待ちを見る', dir: 'none', score: 95 });
  if (f.ap > 0 || runway < 3) {
    const needCash = Math.max(f.ap, burn * 6 - Math.max(0, f.cash), monthCost * 2);
    const how = cap.cap >= needCash ? `銀行から借りられる上限は約${man(cap.cap)}（年${cap.rate.toFixed(1)}%）` : cap.cap > 0 ? `銀行の上限は約${man(cap.cap)}で足りないため、増資（出資を受ける）と組み合わせが必要` : '銀行から借りるのは難しい状況です。増資（出資を受ける）を検討しましょう';
    add({ id: 'cash', pri: 'urgent', title: '運転資金を確保しましょう', why: f.ap > 0 ? `支払いが${man(f.ap)}滞っています。延滞が続くと倒産します` : `今の赤字が続くと、現金は約${runway.toFixed(1)}か月で尽きます`, effect: `倒産を避け、立て直しの時間を作れます。${how}`, cost: `目安 ${man(needCash)}`, risk: '借入は利息と返済、増資は持株比率の低下を伴います。赤字の原因を直さないと同じことが起きます', conf: '高', tab: 'fund', goLabel: '資金調達へ', dir: 'none', group: 'cash', score: 100 });
  }
  if (staffRatio > 1.15 && f.emp - need >= 2) {
    const extra = Math.round(f.emp - need);
    const save = extra * main.wage * ctx.cpi;
    add({ id: 'overstaff', pri: m.op < 0 ? 'urgent' : 'recommend', title: '従業員の配置を見直しましょう', why: `必要な人数（約${Math.round(need)}人）より${extra}人多く雇っています${laborRatio > normLabor * 1.3 ? `。人件費が売上の${pc(laborRatio)}（業種の目安 ${pc(normLabor)}）` : ''}`, effect: `目標人数を下げると、人件費を年 最大約${man(save)}減らせます（自然な退職と採用の停止で徐々に減ります）`, cost: '費用はかかりません（人員削減を行う場合は退職金などの費用）', risk: '急に減らすと士気が下がり、拠点を増やすときに人手が足りなくなります', conf: '中', tab: 'hr', goLabel: '人事へ', dir: 'shrink', group: 'staff', score: m.op < 0 ? 85 : 60 });
  } else if (staffRatio < 0.9 && need - f.emp >= 1) {
    const lack = Math.round(need - f.emp);
    add({ id: 'hire', pri: 'recommend', title: '従業員を採用しましょう', why: `拠点を回すのに必要な人数（約${Math.round(need)}人）に${lack}人足りず、売上を取りこぼしています`, effect: '人手がそろうと拠点の売上が満額に近づきます', cost: `人件費 年 約${man(lack * main.wage * ctx.cpi)}`, risk: `失業率が低いと採用に時間がかかります（いま ${ctx.unemp.toFixed(1)}%）。売上が伸びなければ人件費だけが増えます`, conf: '中', tab: 'hr', goLabel: '人事へ', dir: 'expand', group: 'staff', score: 70 });
  }
  if (m.op < 0 && laborRatio > normLabor * 1.4 && staffRatio <= 1.15 && f.playerCeo && f.execPay * 12 > m.rev * 0.1) add({ id: 'execpay', pri: 'recommend', title: '役員報酬を見直しましょう', why: `あなたの役員報酬（年 ${man(f.execPay * 12)}）が売上の${pc((f.execPay * 12) / Math.max(1, m.rev))}を占めています`, effect: '会社の赤字が減り、資金が長持ちします', cost: '費用はかかりません（あなたの収入は減ります）', risk: 'あなたの個人の収入が減ります', conf: '高', tab: 'hr', goLabel: '役員報酬を変える', dir: 'shrink', score: 72 });
  // 不採算の事業
  const loss = f.segs.filter((s) => s.units > 0 && s.op30 < 0 && s.age > FIRM_IND[s.ind].ramp * 1.2 && f.segs.length > 1).sort((x, y) => x.op30 - y.op30)[0];
  if (loss) add({ id: 'lossseg', pri: life === 'crisis' ? 'urgent' : 'recommend', title: '赤字の事業を見直しましょう', why: `${FIRM_IND[loss.ind].name}${loss.cty ? '（海外）' : ''}が立ち上がり期間を過ぎても赤字です（月 約${man(loss.op30)}）`, effect: '拠点の整理・撤退で赤字が止まり、資金を伸びている事業に回せます', cost: '撤退すると設備の売却損（特別損失）が出ます', risk: '景気が戻ると黒字になる事業もあります。撤退は元に戻せません', conf: '中', tab: 'biz', goLabel: '事業の画面へ', dir: 'shrink', score: 74 });
  // 借入の重さ・金利
  if (debt > 0 && (lev > 5 || (m.cover < 2 && m.op > 0))) add({ id: 'debt', pri: life === 'crisis' ? 'urgent' : 'recommend', title: '借入金を見直しましょう', why: `借入 ${man(debt)} は利益（EBITDA）の${lev >= 99 ? '回収できない水準' : `${lev.toFixed(1)}年分`}・利払いの余裕 ${m.cover.toFixed(1)}倍`, effect: '手元に余裕がある分を返すと、利息が減り格付けが上がります', cost: f.cash > monthCost * 6 ? `返済に使える目安 ${man(Math.max(0, f.cash - monthCost * 6))}` : '返済の余裕がない場合は、返済条件の見直し（リスケ）も選べます', risk: '返しすぎると運転資金が足りなくなります。月の経費の6か月分は手元に残しましょう', conf: '中', tab: 'fund', goLabel: '資金調達へ', dir: 'shrink', group: 'debt', score: 66 });
  if (rateUp && (varLoans > 0 || debt > 0)) add({ id: 'rate', pri: 'caution', title: '金利の上昇に注意しましょう', why: `政策金利が ${ctx.rate.toFixed(2)}% に上がっています${varLoans > 0 ? `。変動金利の借入 ${man(varLoans)} は利息が増えます` : ''}`, effect: '新しい借入は慎重に。余裕があれば変動金利の借入から返すと、利息の増加を抑えられます', cost: '—', risk: '金利が下がると返済した分の利息の節約は小さくなります。先のことは分かりません', conf: '中', tab: 'fund', goLabel: '借入を確認する', dir: 'none', score: 52 });
  if (bad && life !== 'crisis') add({ id: 'recession', pri: 'caution', title: '景気後退に備えて現金を厚くしましょう', why: `景気が悪い局面です（成長率 ${ctx.gdp.toFixed(1)}%）。${main.name}は景気の影響を${main.beta >= 1.3 ? '大きく' : main.beta <= 0.6 ? 'あまり' : 'ある程度'}受けます`, effect: '大きな設備投資を控え、手元資金を厚くすると、売上が落ちても持ちこたえられます', cost: '—', risk: '景気が早く戻ると、投資を控えた分だけ成長の機会を逃します', conf: '中', tab: 'policy', goLabel: '経営方針へ', dir: 'none', score: 55 });
  if (ctx.infl >= 4 && m.op > 0) add({ id: 'infl', pri: 'caution', title: '物価の上昇で原価・人件費が増えています', why: `物価上昇率 ${ctx.infl.toFixed(1)}%。原材料と賃金が上がりやすい局面です`, effect: '「利益率重視」の方針にすると価格を少し高めに設定し、利益率を守りやすくなります', cost: '—', risk: '値上げは客数を少し減らします', conf: '低', tab: 'policy', goLabel: '経営方針へ', dir: 'none', score: 40 });
  // 成長の機会（危機・大きな赤字のときは出さない）
  const healthy = life !== 'crisis' && f.ap <= 0 && runway > 9;
  const firstUnit = f.segs.every((s) => s.units === 0 && s.building.length === 0 && !s.fac?.length);
  if (firstUnit && main.unitCost > 0 && f.ind !== 'holding') {
    // 建設費が会社の現金を超えるときは、建設ではなく資金の用意を勧める（実行できない提案は出さない）
    if (f.cash >= unitCost) add({ id: 'first', pri: 'urgent', title: '最初の拠点を建設しましょう', why: `まだ${main.unit}がなく、売上が立っていません`, effect: `${main.unit}が完成すると売上が立ち始めます（立ち上がりまで約${Math.round(main.ramp / MONTH)}か月）`, cost: `建設費 約${man(unitCost)}`, risk: '立ち上がるまでは人件費と固定費だけがかかります', conf: '高', tab: 'biz', goLabel: '事業の画面へ', dir: 'expand', group: 'unit', score: 98 });
    else add({ id: 'firstfund', pri: 'urgent', title: '最初の拠点の建設資金を用意しましょう', why: `${main.unit}の建設費 約${man(unitCost)} に対して、会社の現金は ${man(f.cash)} です。拠点がないと売上が立ちません`, effect: `不足分 約${man(unitCost - f.cash)} を借入か増資（あなたの追加出資も可）で用意すると、建設できます`, cost: `不足分 約${man(unitCost - f.cash)}＋立ち上がりまでの運転資金`, risk: '借入は利息と返済、増資は持株比率の低下を伴います。立ち上がるまでは赤字が続きます', conf: '高', tab: 'fund', goLabel: '資金調達へ', dir: 'none', group: 'cash', score: 101 });
  }
  const demandUp = ind.dg > 0.015 || ind.util > 0.95;
  const sat = share >= shareCap * 0.75;
  if (healthy && !firstUnit && m.op > 0 && staffRatio >= 0.9 && !sat && main.unitCost > 0 && f.cash > unitCost * 1.5 && !bad && unlocked('unit')) add({ id: 'unit', pri: demandUp ? 'recommend' : 'chance', title: demandUp ? '需要が増えています。拠点を増やしましょう' : '拠点を増やして売上を伸ばしましょう', why: demandUp ? `業界の需要が平常より強く（伸び ${pc(ind.dg, 1)}・稼働率 ${pc(ind.util)}）、黒字が出ています` : `黒字が出ていて、国内シェア（${pc(share, 2)}）にはまだ伸びる余地があります`, effect: `${main.unit}1つで、立ち上がり後に年 約${man(main.unitRev * ctx.cpi * (main.base ?? 1) * 0.8)}の売上が見込めます`, cost: `建設費 約${man(unitCost)}＋人件費`, risk: '需要が落ちると拠点の固定費が重くなります。立ち上がりには時間がかかります', conf: demandUp ? '中' : '低', tab: 'biz', goLabel: '事業の画面へ', dir: 'expand', group: 'unit', score: demandUp ? 68 : 50 });
  const adRatio = m.rev > 0 ? (f.adBudget) / m.rev : 0;
  if (healthy && f.brand < 45 && adRatio < main.ad * 0.8 && m.rev > 0 && !firstUnit) {
    const want = Math.max(main.ad * m.rev, 120e4);
    add({ id: 'ads', pri: 'recommend', title: '広告への投資を検討しましょう', why: `知名度が${Math.round(f.brand)}点と低く、広告費は売上の${pc(adRatio, 1)}（業種の目安 ${pc(main.ad, 1)}）です`, effect: '知名度が上がると来店・申し込みが増え、売上が伸びやすくなります（効果は少しずつ表れます）', cost: `広告費 年 約${man(want)}`, risk: '効果は確実ではありません。赤字のときは資金を圧迫します', conf: '低', tab: 'biz', goLabel: '予算を設定する', dir: 'expand', group: 'budget', score: 56 });
  }
  if (healthy && f.quality < 45 && unlocked('rd') && f.rdBudget < Math.max(1, m.rev * main.rd) * 0.8 && m.op > 0) add({ id: 'rd', pri: 'chance', title: '研究開発で品質を上げましょう', why: `品質が${Math.round(f.quality)}点で、競合に比べて見劣りしやすい水準です`, effect: '品質が上がると売上と価格の両方で有利になり、顧客が離れにくくなります', cost: `研究開発費 年 約${man(Math.max(300e4, m.rev * main.rd))}`, risk: '成果が出るまで時間がかかり、出ないこともあります', conf: '低', tab: 'biz', goLabel: '予算を設定する', dir: 'expand', group: 'budget', score: 48 });
  if (f.morale < 35) add({ id: 'morale', pri: 'recommend', title: '社員の士気が下がっています', why: `士気 ${Math.round(f.morale)}点。人手不足・人員削減・赤字が続くと下がります`, effect: '人員を適正にし、業績が安定すると士気は戻ります。士気が高いと品質が上がりやすくなります', cost: '—', risk: '士気が低いままだと、退職が増え品質が下がることがあります', conf: '中', tab: 'hr', goLabel: '人事へ', dir: 'none', score: 58 });
  // 新規事業・海外・上場・資金調達（安定して黒字のとき）
  const stableProfit = profitMonths >= 3 && m.op > 0;
  if (healthy && stableProfit && unlocked('newbiz') && f.segs.length < 8 && f.cash > 5e8 && !bad) add({ id: 'newbiz', pri: 'chance', title: '新規事業への進出を検討しましょう', why: `${profitMonths}か月連続で黒字です。事業が1つだけだと、その業界の不振の影響をまともに受けます`, effect: '2つ目の柱ができると、売上の伸びと経営の安定の両方につながります', cost: '参入の準備費用と拠点の建設費（業種によって数千万〜数十億円）', risk: '慣れない業種は軌道に乗るまで赤字になりやすく、失敗することもあります', conf: '低', tab: 'biz', goLabel: '事業の画面へ', dir: 'expand', group: 'big', score: sat ? 62 : 45 });
  if (healthy && stableProfit && unlocked('global') && !f.segs.some((s) => s.cty) && (sat || recentGrowth < 0.05) && !bad) add({ id: 'global', pri: 'chance', title: '海外市場への進出を検討しましょう', why: sat ? `国内シェアが上限の目安に近づいています（${pc(share, 1)}／${pc(shareCap, 0)}）` : '国内の伸びが落ち着いています', effect: '新しい市場で売上を伸ばせます。国ごとに人件費・規制・為替の条件が違います', cost: '進出の準備費用と拠点の建設費（国内より高め）', risk: '政治・為替・品質管理の問題が起きることがあります。進出方法でリスクが変わります', conf: '低', tab: 'biz', goLabel: '海外進出の画面へ', dir: 'expand', group: 'big', score: sat ? 60 : 42 });
  if (f.listing.status === 'private' && !f.ipo && unlocked('ipo') && stableProfit && f.value >= 30e8) {
    let passN = 0, total = 0;
    try { const c = ipoCriteria(sim, f, 'growth'); passN = c.items.filter((x) => x.ok).length; total = c.items.length; } catch { /* 計算できなければ出さない */ }
    if (total) add({ id: 'ipo', pri: 'chance', title: '株式上場のメリット・デメリットを比べましょう', why: `企業価値（推定）が${man(f.value)}に育っています。グロース市場の基準は${total}項目中${passN}項目を満たしています`, effect: '上場すると大きな資金調達ができ、持株の価値が市場で決まります（売却もしやすくなります）', cost: '準備費用と、上場後の維持費（年1億円前後〜）', risk: '株主の要求・買収のリスク・開示の手間が増えます。準備には1年以上かかります', conf: '中', tab: 'ipo', goLabel: '上場の画面へ', dir: 'expand', group: 'big2', score: 50 });
  }
  if (f.listing.warn !== undefined) add({ id: 'listwarn', pri: 'urgent', title: '上場維持基準を満たしていません', why: '改善期間のうちに基準を満たさないと、上場廃止になります', effect: '利益・株主数・流通株式を増やすと基準を満たせます', cost: '対策によって異なる', risk: '上場廃止になると、株式を市場で売れなくなります', conf: '高', tab: 'ipo', goLabel: '上場の画面へ', dir: 'none', score: 90 });
  if (healthy && stableProfit && f.cash > Math.max(m.rev * 0.6, 10e8) && unlocked('ma') && size >= 3) add({ id: 'ma', pri: 'chance', title: '余った現金の使い道を考えましょう', why: `現金 ${man(f.cash)} は売上の${pc(f.cash / Math.max(1, m.rev))}にあたり、使われていません`, effect: '企業買収で成長を買う、配当や自社株買いで株主に返す、などの選択肢があります', cost: '使う額は自由に決められます', risk: '高すぎる買収は損失（のれんの減損）につながります。現金を減らしすぎると不況に弱くなります', conf: '低', tab: 'ipo', goLabel: 'M&Aの画面へ', dir: 'expand', group: 'big2', score: 44 });
  // 施設（v26）：赤字・低稼働の施設、老朽化、能力の足りない施設の増設
  for (const s of f.segs) {
    if (!s.fac?.length) continue;
    const seg = FIRM_IND[s.ind].name;
    for (const a of facAdvice(sim, f, s)) {
      if (a.id === 'lowutil' && !acts.some((x) => x.id === 'fac-low')) add({ id: 'fac-low', pri: 'recommend', title: a.title, why: `${seg}：${a.text}`, effect: '休止すると維持費が85%減り、従業員が不要になります。売却すると現金が戻ります', cost: '休止は設備の減損（現金は減らない）、売却は帳簿価額との差が特別損益', risk: '需要が戻ると、休止・売却した能力を取り戻すのに費用と時間がかかります', conf: '中', tab: 'biz', goLabel: '施設を見る', dir: 'shrink', group: 'fac', score: 63 });
      if (a.id === 'renew' && !acts.some((x) => x.id === 'fac-renew')) add({ id: 'fac-renew', pri: 'recommend', title: a.title, why: `${seg}：${a.text}`, effect: '設備の状態が100に戻り、能力の低下と維持費の増加がなくなります', cost: '改修の費用（施設のカードに表示）', risk: '工事中は能力が6割になります', conf: '高', tab: 'biz', goLabel: '施設を見る', dir: 'none', score: 57 });
      if (a.id === 'expand' && !bad && !acts.some((x) => x.id === 'fac-expand' || x.id === 'cash')) add({ id: 'fac-expand', pri: 'chance', title: a.title, why: `${seg}：${a.text}`, effect: '工事中も稼働を続けたまま能力を増やせます', cost: '増設の費用（施設のカードに表示）', risk: '需要が落ちると稼働率が下がり、固定費が重くなります', conf: '中', tab: 'biz', goLabel: '施設を見る', dir: 'expand', group: 'unit', score: 58 });
    }
  }
  if (healthy && !stableProfit && m.op < 0 && !firstUnit && (f.lossMonths ?? 0) >= 3 && !acts.some((x) => x.id === 'overstaff' || x.id === 'lossseg')) add({ id: 'breakeven', pri: 'recommend', title: '黒字化を目指しましょう', why: `営業赤字が続いています（年換算 ${man(m.op)}）。売上が費用の${pc(m.rev / Math.max(1, m.rev - m.op))}しかまかなえていません`, effect: '拠点の立ち上がりを待ちつつ、固定費（本社の経費・役員報酬・広告）を抑えると、損益分岐点が下がります', cost: '—', risk: '費用を削りすぎると成長が遅れます', conf: '中', tab: 'fin', goLabel: '財務の画面へ', dir: 'shrink', score: 64 });

  // 矛盾を除く：危機・資金不足のときは拡大の提案を出さない。同じ組は最上位の1つ
  const crisis = acts.some((x) => x.id === 'cash') || life === 'crisis';
  let list = acts.filter((x) => !(crisis && x.dir === 'expand' && x.id !== 'first'));
  if (list.some((x) => x.dir === 'shrink' && x.pri === 'urgent')) list = list.filter((x) => x.dir !== 'expand' || x.id === 'first');
  list.sort((x, y) => y.score - x.score);
  const seen = new Set<string>();
  list = list.filter((x) => { if (!x.group) return true; if (seen.has(x.group)) return false; seen.add(x.group); return true; });

  // ------------------------------------------------------------ 段階ごとのヒント（できていることには印）
  const H: Record<LifeStage, StageHint[]> = {
    startup: [
      { text: '最初の事業（拠点）を動かす', done: !firstUnit, tab: 'biz' },
      { text: '必要最低限の従業員を雇う', done: staffRatio >= 0.9 && staffRatio <= 1.2, tab: 'hr' },
      { text: '運転資金を確保する（月の経費の6か月分が目安）', done: f.cash >= monthCost * 6, tab: 'fund' },
      { text: '固定費を抑える（本社の経費・役員報酬・広告）', done: m.op >= 0 || laborRatio <= normLabor * 1.2, tab: 'fin' },
      { text: '黒字化を目指す', done: everProfit, tab: 'fin' },
    ],
    growth: [
      { text: '従業員を増やして人手不足をなくす', done: staffRatio >= 0.95, tab: 'hr' },
      { text: '広告やマーケティングを強化する', done: f.brand >= 50, tab: 'biz' },
      { text: '設備投資（拠点を増やす）', done: f.segs.some((s) => s.building.length > 0 || !!s.fac?.length), tab: 'biz' },
      { text: '生産性を上げる（1人あたりの売上）', done: (diag.find((x) => x.id === 'eff')?.score ?? 0) >= 60, tab: 'hr' },
      { text: '市場シェアを広げる', done: share >= shareCap * 0.3, tab: 'biz' },
    ],
    expand: [
      { text: '新規事業に参入する', done: new Set(f.segs.map((s) => s.ind)).size >= 2, tab: 'biz' },
      { text: '海外市場への進出を検討する', done: f.segs.some((s) => s.cty), tab: 'biz' },
      { text: '資金調達を行う（借入・増資・社債）', done: debt > 0 || f.holders.length > 1, tab: 'fund' },
      { text: '事業を多角化する', done: f.segs.length >= 3, tab: 'biz' },
      { text: '経営リスクを分散する', done: (diag.find((x) => x.id === 'risk')?.score ?? 0) >= 65, tab: 'ov' },
    ],
    mature: [
      { text: '利益率を改善する', done: (diag.find((x) => x.id === 'profit')?.score ?? 0) >= 65, tab: 'fin' },
      { text: '不採算事業を見直す', done: !loss, tab: 'biz' },
      { text: '企業買収を検討する', done: unlocked('ma') && sim.st.deals.some((x) => x.buyer === f.id), tab: 'ipo' },
      { text: '株式上場のメリット・デメリットを比べる', done: f.listing.status !== 'private', tab: 'ipo' },
      { text: '長期的な企業価値を高める（研究開発・ブランド）', done: f.quality >= 60 && f.brand >= 55, tab: 'biz' },
    ],
    crisis: [
      { text: '不要な支出を削る（広告・研究開発・役員報酬）', done: f.adBudget + f.rdBudget < Math.max(1, m.rev) * 0.03, tab: 'biz' },
      { text: '資金繰りを改善する（借入・増資）', done: f.ap <= 0 && runway >= 6, tab: 'fund' },
      { text: '赤字事業を縮小する', done: !loss, tab: 'biz' },
      { text: '借入金を見直す（返済条件の変更も選べる）', done: lev < 5, tab: 'fund' },
      { text: '倒産のリスクを避ける（支払いの延滞をなくす）', done: f.ap <= 0, tab: 'fund' },
    ],
  };

  // ------------------------------------------------------------ 目標（自動で次の目標を出す。強制しない）
  const goals: Goal[] = [];
  const g = (id: string, name: string, v: number, now: string, target: string) => goals.push({ id, name, v: clamp(v, 0, 1), now, target, done: v >= 1 });
  g('profit1', '初めての黒字化', everProfit ? 1 : m.rev > 0 ? m.rev / Math.max(1, m.rev - m.op) : 0, everProfit ? '達成' : `売上が費用の${pc(m.rev / Math.max(1, m.rev - m.op))}`, '営業利益がプラスの月');
  g('profit3', '3か月連続の黒字', profitMonths / 3, `${profitMonths}か月連続`, '3か月');
  g('cash6', '運転資金の安定化', f.cash / Math.max(1, monthCost * 6), `月の経費の${(f.cash / Math.max(1, monthCost)).toFixed(1)}か月分`, '6か月分');
  const revSteps = [1e8, 10e8, 100e8, 1000e8, 1e12];
  const rs = revSteps.find((x) => m.rev < x) ?? revSteps[revSteps.length - 1];
  g(`rev${rs}`, `売上高${man(rs)}`, m.rev / rs, man(m.rev), man(rs));
  g('newbiz', '新規事業の立ち上げ', new Set(f.segs.map((s) => s.ind)).size >= 2 ? 1 : Math.min(0.9, m.rev / STAGE_REQ[3].rev), new Set(f.segs.map((s) => s.ind)).size >= 2 ? '達成' : unlocked('newbiz') ? '参入できます' : `中小企業の段階で解放（売上${man(STAGE_REQ[3].rev)}が目安）`, '2つ目の事業');
  g('global', '海外進出', f.segs.some((s) => s.cty) ? 1 : Math.min(0.9, m.rev / STAGE_REQ[4].rev), f.segs.some((s) => s.cty) ? '達成' : unlocked('global') ? '進出できます' : `中堅企業の段階で解放（売上${man(STAGE_REQ[4].rev)}が目安）`, '海外の事業');
  g('ipo', '株式上場', f.listing.status === 'listed' ? 1 : f.ipo ? 0.3 + (f.ipo.step / 9) * 0.65 : Math.min(0.25, f.value / 100e8 * 0.25), f.listing.status === 'listed' ? '上場済み' : f.ipo ? `準備中（${f.ipo.step + 1}/10工程）` : '未着手', '上場');
  const vSteps = [10e8, 100e8, 1000e8, 1e12, 10e12];
  const vs = vSteps.find((x) => f.value < x) ?? vSteps[vSteps.length - 1];
  g(`val${vs}`, `企業価値${man(vs)}`, f.value / vs, man(f.value), man(vs));
  const order = goals.filter((x) => !x.done).sort((x, y) => y.v - x.v);
  const goalsShown = [...order.slice(0, 3)];

  const top = list[0];
  const headline = top ? `${PRI_NAME[top.pri]}：${top.title}` : '大きな問題はありません。今の方針で経営を続けられます';
  return { life, lifeWhy, diag, total, overall, actions: list, hints: H[life], goals: goalsShown, headline };
}

/** 提案を閉じる（30日）・後で見る（5日） */
export function hideAction(sim: FirmSim, firmId: string, actId: string, days: number) {
  const a = assistOf(sim);
  a.hide[`${firmId}:${actId}`] = sim.day + days;
}
export const isHidden = (sim: FirmSim, firmId: string, actId: string) => (assistOf(sim).hide[`${firmId}:${actId}`] ?? -1) >= sim.day;

/** 表示する提案（設定の段階・閉じた提案を反映。通常は1〜3件） */
export function visibleActions(sim: FirmSim, f: Firm, an: Analysis): AssistAction[] {
  const lv = assistOf(sim).level;
  if (lv === 'off') return [];
  const list = an.actions.filter((x) => !isHidden(sim, f.id, x.id) || x.pri === 'urgent' && x.id === 'cash' && f.ap > 0);
  if (lv === 'lite') return list.filter((x) => x.pri === 'urgent' || x.pri === 'recommend').slice(0, 2);
  const urgent = list.filter((x) => x.pri === 'urgent').length;
  return list.slice(0, Math.max(3, Math.min(4, urgent)));
}

// ---------------------------------------------------------------- 経営用語
export interface Term { name: string; what: string; impact: string; use: string }
export const TERMS: Record<string, Term> = {
  op: { name: '営業利益', what: '本業でもうけたお金。売上から原価・人件費・家賃・広告費などの費用を引いた残りです', impact: 'プラスなら本業で稼げている、マイナスなら事業を続けるほど現金が減ります', use: 'まず営業利益をプラスにするのが目標です。赤字なら人件費と固定費、黒字なら拠点を増やして伸ばすかを考えます' },
  net: { name: '純利益', what: '営業利益から借入の利息・特別な損益・法人税を差し引いた、最終的なもうけです', impact: '純利益が積み上がると自己資本が増え、銀行から借りやすくなります。配当の元にもなります', use: '借入が多いと利息で純利益が減ります。事業の撤退や減損で一時的に赤字になることもあります' },
  cf: { name: 'キャッシュフロー', what: '一定期間に会社に入ってきた現金と出ていった現金の差です（利益とは一致しません）', impact: '黒字でも、売掛金が増えたり設備投資をすると現金は減ります。現金が尽きると支払いが滞り倒産します', use: '「財務」の画面で営業・投資・財務のキャッシュフローを確認し、現金が月の経費の数か月分あるか見ましょう' },
  eq: { name: '自己資本比率', what: '会社の資産のうち、返さなくてよいお金（出資と利益の積み上げ）の割合です', impact: '高いほど倒産しにくく、格付けが上がって安い金利で借りられます', use: '業種で目安が違います（金融は低く、サービス業は高め）。低いときは利益を積み上げるか増資を考えます' },
  roe: { name: 'ROE・ROA', what: 'ROE＝純利益÷自己資本（株主のお金でどれだけ稼いだか）、ROA＝純利益÷総資産（会社の全資産でどれだけ稼いだか）', impact: '高いほどお金を効率よく使えています。上場すると投資家が注目する指標です', use: '使っていない現金や不採算の拠点が多いと下がります。余った現金の使い道を考えるときの目安になります' },
  be: { name: '損益分岐点', what: '売上と費用が等しくなり、利益がちょうど0になる売上の水準です', impact: '固定費（家賃・人件費など）が大きいほど損益分岐点は高くなり、黒字にするのが難しくなります', use: '立ち上げ期は損益分岐点を超えるまで赤字が続きます。固定費を抑えるか、拠点の稼働を上げて超えましょう' },
  share: { name: '市場シェア', what: '国内の市場全体の売上のうち、自社の売上の割合です', impact: 'シェアが高いと規模の利益で原価が下がりますが、上限に近づくと伸びにくくなります', use: 'シェアが上限の目安に近づいたら、新規事業や海外進出で次の成長を探しましょう' },
  value: { name: '企業価値', what: '会社全体がいくらと評価されるかの金額です。上場していれば時価総額、非上場なら利益や売上と同業の評価から推定します', impact: '企業価値が上がると、あなたの持株の価値が上がり、増資で集められるお金も増えます', use: '利益の成長と安定が企業価値を押し上げます。増資・上場・会社の売却の判断の目安になります' },
  ipo: { name: '株式上場', what: '株式を証券取引所で誰でも売買できるようにすることです', impact: '大きな資金調達ができ、持株を売りやすくなる一方、維持費・株主の要求・買収のリスクが増えます', use: '「上場・M&A」の画面で基準と上場の比較を確認できます。準備には1年以上かかります' },
  raise: { name: '資金調達', what: '事業に必要なお金を集めることです。借入（返す必要あり・利息）と増資（返さなくてよい・持株比率が下がる）があります', impact: '資金が足りないと成長できず、最悪は倒産します。調達しすぎると利息や持株の低下が重くなります', use: '急ぎで小さな額なら借入、大きな投資や赤字の立ち上げ期は増資が向いています。「資金調達」の画面で条件を比べましょう' },
};
