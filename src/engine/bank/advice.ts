// 銀行アドバイザー（v27）：プレイヤーの財務を見て、預金・返済・借り換え・融資・警告を提案する。
// 乱数なし・状態を変えない。提案ごとに根拠・メリット・デメリット・将来の収支への影響を必ず出す。
// 実行は画面の確認ダイアログから既存の処理（openTime・prepay・refinance・withdraw など）を呼ぶ
import type { Game } from '../game';
import { INSURED_LIMIT, INTEREST_TAX, LOAN_NAME } from './data';
import { yearlyPay } from './calc';
import { corpQuote } from './corp';

export type BankAct =
  | { t: 'time'; bank: string; amount: number; term: number }
  | { t: 'prepay'; loan: number; amount: number }
  | { t: 'refi'; loan: number; bank: string }
  | { t: 'move'; from: number; bank: string; amount: number }
  | { t: 'overdue'; loan: number };
export interface BankTip {
  id: string;
  level: 'warn' | 'info';
  title: string;
  why: string;
  merit: string;
  risk: string;
  /** 将来の収支への影響（1年あたりの目安） */
  impact: string;
  /** 確からしさ */
  conf: '低' | '中' | '高';
  act?: BankAct;
  go?: [string, string];
}

const man = (v: number) => (Math.abs(v) >= 1e8 ? `${(v / 1e8).toFixed(2)}億円` : `${Math.round(v / 1e4).toLocaleString('ja-JP')}万円`);
const yenS = (v: number) => (Math.abs(v) >= 1e4 ? man(v) : `${Math.round(v).toLocaleString('ja-JP')}円`);

export function bankTips(g: Game): BankTip[] {
  const bk = g.bank, st = bk.st, out: BankTip[] = [];
  const living = g.career ? g.career.livingCost() : 150_000;
  const cash = g.s.cash;
  const sum = bk.summary();
  const income = bk.income();
  const open = bk.open().filter((b) => b.cty === 'mizuho' && b.status === 'ok');
  // ---- 延滞（最優先）
  for (const l of st.loans) if (l.overdue > 0 && l.defaulted === undefined) out.push({
    id: `od:${l.id}`, level: 'warn', title: `${LOAN_NAME[l.kind]}の延滞を解消する`, why: `延滞額 ${yenS(l.overdue)}（${l.missed}回目）。${3 - l.missed}回続けて遅れると債務不履行になります`,
    merit: '遅延損害金（年14.6%）が止まり、信用スコアの下落を抑えられます', risk: '手元の現金が減ります', impact: `遅延損害金 年${yenS(l.overdue * 0.146)}を避けられる`, conf: '高', act: { t: 'overdue', loan: l.id },
  });
  // ---- 資金繰り・過剰債務の警告
  const monthlyIncome = income / 12;
  if (sum.monthlyPay > 0 && monthlyIncome > 0 && sum.monthlyPay > monthlyIncome * 0.4) out.push({
    id: 'heavy', level: 'warn', title: '返済の負担が重すぎます（過剰債務の警告）', why: `毎月の返済 ${yenS(sum.monthlyPay)} は月収の目安 ${yenS(monthlyIncome)} の${Math.round(sum.monthlyPay / monthlyIncome * 100)}%です`,
    merit: '繰上返済や新しい借入を控えることで、延滞の危険を下げられます', risk: '投資や事業に回すお金が減ります', impact: '収入が減ると延滞・債務不履行のおそれ', conf: '高', go: ['/bank/loan', 'ローンを見る'],
  });
  if (sum.monthlyPay > 0 && cash + st.dep.filter((d) => d.kind === 'ordinary').reduce((a, d) => a + d.bal, 0) < sum.monthlyPay * 1.2) out.push({
    id: 'cashflow', level: 'warn', title: '次の返済日に現金が足りないおそれ', why: `現金と普通預金の合計が、毎月の返済 ${yenS(sum.monthlyPay)} を下回りそうです`,
    merit: '定期預金の解約・資産の売却で早めに用意すれば延滞を防げます', risk: '定期預金を途中で解約すると利息が減ります', impact: '延滞すると信用スコアが約45点下がる', conf: '中', go: ['/bank/deposit', '預金を見る'],
  });
  // ---- 高金利の借入の優先返済
  const surplus = cash - living * 6 - sum.monthlyPay * 3;
  const hi = [...st.loans].filter((l) => l.bal > 0 && l.defaulted === undefined && l.overdue <= 0 && l.rate >= 4).sort((a, b) => b.rate - a.rate)[0];
  if (hi && surplus > 100_000) {
    const amt = Math.floor(Math.min(hi.bal, surplus) / 1e4) * 1e4;
    if (amt > 0) out.push({
      id: `pre:${hi.id}`, level: 'info', title: `金利の高い${LOAN_NAME[hi.kind]}を先に返す`, why: `年${hi.rate.toFixed(2)}%は、預金の金利（最高でも年${bk.floor().toFixed(2)}%）や株の配当より確実に高いコストです`,
      merit: `毎年の利息が約${yenS(amt * hi.rate / 100)}減ります`, risk: '手元資金が減り、急な出費に弱くなります', impact: `利息 年−${yenS(amt * hi.rate / 100)}`, conf: '高', act: { t: 'prepay', loan: hi.id, amount: amt },
    });
  }
  // ---- 借り換え
  for (const l of st.loans) {
    if (l.kind === 'card' || l.defaulted !== undefined || l.overdue > 0 || l.bal < 500_000) continue;
    let best: { bank: string; saved: number; rate: number } | null = null;
    for (const b of open) {
      if (b.id === l.bank) continue;
      const rq = bk.refinanceQuote(l.id, b.id, 'fixed');
      if (rq && rq.q.approved && rq.saved > 50_000 && (!best || rq.saved > best.saved)) best = { bank: b.id, saved: rq.saved, rate: rq.q.rate };
    }
    if (best) out.push({
      id: `refi:${l.id}`, level: 'info', title: `${LOAN_NAME[l.kind]}を${bk.bank(best.bank)!.name}に借り換える`, why: `今の金利 年${l.rate.toFixed(2)}% → 借り換え後 年${best.rate.toFixed(2)}%（固定）`,
      merit: `残りの期間の利息が約${yenS(best.saved)}減る見込み（手数料を差し引き後）`, risk: '一括返済の手数料がかかります。審査の時点の条件で決まります', impact: `利息 合計−${yenS(best.saved)}`, conf: '中', act: { t: 'refi', loan: l.id, bank: best.bank },
    });
  }
  // ---- 余剰資金の定期預金
  if (surplus > 1_000_000 && open.length) {
    const amt = Math.floor(Math.min(surplus * 0.5, 30e6) / 1e5) * 1e5;
    let best = { bank: open[0].id, rate: 0 };
    for (const b of open) { if (!bk.offers(b.id, 'time')) continue; const r = bk.rateFor(b.id, 'time', 12); if (r > best.rate && bk.yenAt(b.id) + amt <= INSURED_LIMIT) best = { bank: b.id, rate: r }; }
    if (best.rate > 0 && amt >= 100_000) out.push({
      id: 'time', level: 'info', title: '使う予定のない現金を定期預金に', why: `生活費の6か月分と返済の3か月分を除いても ${yenS(surplus)} の現金があります。${bk.bank(best.bank)!.name}の1年定期は年${best.rate.toFixed(3)}%`,
      merit: `元本が減らず、利息が約${yenS(amt * best.rate / 100 * (1 - INTEREST_TAX))}（税引後・1年）つきます。預金保険の範囲内です`, risk: '満期の前に解約すると利息が普通預金の金利になります。物価の上昇に負けることもあります', impact: `利息 年+${yenS(amt * best.rate / 100 * (1 - INTEREST_TAX))}`, conf: '高', act: { t: 'time', bank: best.bank, amount: amt, term: 12 },
    });
  }
  // ---- 預金先の分散・経営の悪い銀行
  for (const b of bk.open()) {
    const yen = bk.yenAt(b.id);
    const ord = bk.ordinaryOf(b.id);
    const safe = open.filter((x) => x.id !== b.id && bk.yenAt(x.id) < INSURED_LIMIT * 0.5).sort((p, q) => q.health - p.health)[0];
    if ((b.status === 'stress' || b.status === 'run' || b.status === 'watch') && yen > 0) {
      out.push({
        id: `risk:${b.id}`, level: b.status === 'watch' ? 'info' : 'warn', title: `${b.name}の預金を移す`, why: `${b.name}は「${b.status === 'watch' ? '要注意' : b.status === 'run' ? '取り付け騒ぎ' : '経営不安'}」（自己資本比率 ${b.car.toFixed(1)}%・格付け ${b.rating}）。預金 ${yenS(yen)}`,
        merit: '破綻したときの損失と手続きの手間を避けられます', risk: '定期預金を途中で解約すると利息が減ります。経営が持ち直すこともあります', impact: yen > INSURED_LIMIT ? `保護の上限を超える ${yenS(yen - INSURED_LIMIT)} を守れる` : '円の預金は1,000万円まで保護されます', conf: b.status === 'watch' ? '低' : '中',
        act: ord && ord.bal > 0 && safe ? { t: 'move', from: ord.id, bank: safe.id, amount: Math.floor(ord.bal) } : undefined, go: ['/bank/deposit', '預金を見る'],
      });
    } else if (yen > INSURED_LIMIT && ord && safe) {
      const amt = Math.floor(Math.min(ord.bal, yen - INSURED_LIMIT) / 1e4) * 1e4;
      if (amt > 0) out.push({
        id: `div:${b.id}`, level: 'info', title: '預金先を分散する', why: `${b.name}の円の預金が ${yenS(yen)} で、預金保険の上限（1つの銀行につき1,000万円）を超えています`,
        merit: '万一の破綻のときも全額が保護されます', risk: '口座の管理が少し増えます', impact: `保護されない ${yenS(yen - INSURED_LIMIT)} がなくなる`, conf: '高', act: { t: 'move', from: ord.id, bank: safe.id, amount: amt },
      });
    }
  }
  // ---- 信用スコアの改善
  const fs = bk.factorsNow().filter((f) => f.pts < 0 && f.tip).sort((a, b) => a.pts - b.pts).slice(0, 2);
  if (bk.score < 700 && fs.length) out.push({
    id: 'score', level: 'info', title: '信用スコアを上げる', why: `いまのスコアは${bk.score}。下げている主な理由：${fs.map((f) => `${f.label}（${f.pts}）`).join('、')}`,
    merit: '金利が下がり、借りられる上限が増えます', risk: '改善には時間がかかります', impact: fs.map((f) => f.tip).join('。'), conf: '中', go: ['/bank/score', '信用スコアを見る'],
  });
  // ---- 事業拡大に必要な融資（経営中の会社）
  for (const f of g.firm.active().filter((x) => g.firm.controls(x)).slice(0, 2)) {
    const bank = open[0]?.id;
    if (!bank) break;
    const q = corpQuote(g, f, 'expand', bank, 1);
    if (q.cap >= 1000e4 && q.reasons.length <= 1) out.push({
      id: `corp:${f.id}`, level: 'info', title: `${f.name}：事業拡大の融資枠`, why: `いまの財務なら、事業拡大融資で約${man(q.cap)}まで借りられる見込み（年${q.rate.toFixed(2)}%）`,
      merit: '持株比率を下げずに拠点・事業を増やせます', risk: '利益が想定を下回ると返済が重くなります', impact: `1億円借りると利息 年約${yenS(1e8 * q.rate / 100)}`, conf: '中', go: ['/bank/corp', '法人融資を見る'],
    });
  }
  // 年間の返済に対する受取利息（参考）
  void yearlyPay;
  return out.slice(0, 8);
}
