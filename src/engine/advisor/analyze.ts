// 資産健全度・破産リスク・問題点の抽出（ルールと計算だけ。乱数なし）
import type { Finding, PersonaId } from './types';
import { PERSONA_MAP } from './defs';
import { clamp, type Snap } from './snapshot';
import { SKILL_MAP } from '../career/skills';

export const yen = (v: number) => `${v < 0 ? '-' : ''}¥${Math.round(Math.abs(v)).toLocaleString('ja-JP')}`;
export function man(v: number): string {
  const a = Math.abs(v), s = v < 0 ? '-' : '';
  if (a >= 1e12) return `${s}¥${(a / 1e12).toFixed(2)}兆`;
  if (a >= 1e8) return `${s}¥${(a / 1e8).toFixed(a >= 1e10 ? 0 : 2)}億`;
  if (a >= 1e4) return `${s}¥${(a / 1e4).toFixed(a >= 1e6 ? 0 : 1)}万`;
  return `${s}¥${Math.round(a).toLocaleString('ja-JP')}`;
}
export const pc = (v: number, d = 1) => `${(v * 100).toFixed(d)}%`;
export const spc = (v: number, d = 1) => `${v > 0 ? '+' : ''}${(v * 100).toFixed(d)}%`;
export const months = (m: number) => (m >= 24 ? `${(m / 12).toFixed(1)}年` : m < 1 ? '1か月未満' : `${m.toFixed(1)}か月`);

export interface ScorePart { id: string; name: string; got: number; max: number; note: string }
export interface Health { score: number; grade: string; label: string; parts: ScorePart[] }

/** 資産健全度 0〜100点。内訳の合計が総合点 */
export function health(sn: Snap): Health {
  const parts: ScorePart[] = [];
  const add = (id: string, name: string, ratio: number, max: number, note: string) => parts.push({ id, name, got: Math.round(clamp(ratio, 0, 1) * max), max, note });
  const fm = sn.fundMonths;
  add('fund', '生活防衛資金', fm === null ? 1 : fm / 6, 25, fm === null ? '支出の目安がないため満点' : `現金は支出の約${months(fm)}分（6か月分で満点）`);
  const sr = sn.savingRate;
  const passiveOk = sn.income.total <= 0 && sn.total > 0 && sn.expense.total === 0;
  add('saving', '毎月の収支', sr === null ? (passiveOk ? 0.5 : 0) : sr / 0.3, 20, sr === null ? '収入がありません' : sr < -1 ? `月 ${man(-sn.saving)} の赤字` : `貯蓄率 ${pc(sr, 0)}（30%で満点）`);
  add('debt', '負債の重さ', 1 - sn.debtRatio / 0.6 - (sn.loanOverdue ? 0.5 : 0), 15, sn.debt > 0 ? `負債は資産の${pc(sn.debtRatio, 0)}${sn.loanOverdue ? '・延滞あり' : ''}` : '負債なし');
  const base = sn.stock + sn.fund;
  const div = base <= 0 ? 0.45 : 1 - clamp((Math.sqrt(sn.hhi) - 0.25) / 0.6, 0, 1);
  add('diversify', '分散', div, 15, base <= 0 ? '株式・投資信託を持っていません' : sn.topW > 0 ? `最大の1銘柄が${pc(sn.topW, 0)}` : '投資信託で分散されています');
  const is = sn.investShare;
  add('invest', '資産の働かせ方', is <= 0 ? 0.3 : is < 0.2 ? 0.3 + is * 3.5 : is <= 0.9 ? 1 : 1 - (is - 0.9) * 6, 10, `投資資産の割合 ${pc(is, 0)}（20〜90%で満点）`);
  const gl = sn.expense.gamble, ref = Math.max(sn.income.total, sn.total * 0.01, 1);
  add('gamble', '娯楽の損失', 1 - gl / (ref * 0.3), 10, gl > 0 ? `直近1か月の損失 ${man(gl)}` : '直近1か月の損失なし');
  add('trend', '資産の推移', sn.chg20 === null ? 0.6 : sn.chg20 >= 0 ? 1 : 1 + sn.chg20 / 0.15, 5, sn.chg20 === null ? '記録が1か月に満たない' : `1か月で ${spc(sn.chg20)}`);
  const score = parts.reduce((a, p) => a + p.got, 0);
  const [grade, label] = score >= 85 ? ['A', '非常に健全'] : score >= 70 ? ['B', '健全'] : score >= 55 ? ['C', '注意点あり'] : score >= 40 ? ['D', '要改善'] : ['E', '危険'];
  return { score, grade, label, parts };
}

export interface BankRisk { level: 0 | 1 | 2; label: string; reasons: string[] }
export function bankRisk(sn: Snap): BankRisk {
  const hi: string[] = [], mid: string[] = [];
  if (sn.total < 50_000) hi.push(`純資産が ${yen(sn.total)} しかありません`);
  if (sn.loanOverdue) hi.push('ローンの返済が延滞しています');
  if (sn.runway !== null && sn.runway < 3 && sn.total < Math.max(1, sn.expense.total) * 6) hi.push(`今の収支（月 ${man(sn.saving)}）が続くと、現金は約${months(sn.runway)}で尽きます`);
  if (sn.runway !== null && sn.runway < 6 && !hi.length) mid.push(`今の収支（月 ${man(sn.saving)}）が続くと、現金は約${months(sn.runway)}で尽きます`);
  if (sn.debtRatio > 0.6) mid.push(`負債が資産の${pc(sn.debtRatio, 0)}に達しています`);
  if (sn.expense.gamble > Math.max(sn.income.total * 0.5, sn.total * 0.1) && sn.expense.gamble > 10_000) mid.push(`直近1か月の娯楽の損失が ${man(sn.expense.gamble)} あります`);
  if (sn.income.total <= 0 && sn.total < Math.max(sn.expense.livingRef, 1) * 3) mid.push('収入がなく、資産も生活費の3か月分未満です');
  if (sn.reserveNeeds > sn.cash && sn.reserveNeeds > 0) mid.push(`近く必要な支払い（${man(sn.reserveNeeds)}）に現金が足りません`);
  const level = hi.length ? 2 : mid.length ? 1 : 0;
  return { level, label: ['低い', 'やや高い', '高い'][level], reasons: [...hi, ...mid] };
}

/** 問題点の抽出。数値と事実だけで決まる（個性では変わらない） */
export function findings(sn: Snap): Finding[] {
  const f: Finding[] = [];
  const risk = bankRisk(sn);
  const refExp = sn.expense.livingRef + sn.expense.loan;
  if (risk.level === 2) f.push({ id: 'bankrupt', cat: 'cash', sev: 96, basic: true, title: '資金が尽きるおそれが高い', why: risk.reasons.join('。'), fix: sn.unemployed || !sn.job ? 'まず収入を作ります。今のスキルで応募できる求人に応募し、娯楽への支出は止めてください' : '娯楽への支出を止め、現金を増やすことを最優先にしてください。延滞がある場合は返済を先に', effect: '毎月の収支が黒字になれば、資金が尽きる心配はなくなります', link: { label: '求人を探す', path: '/career/jobs' } });
  if (sn.unemployed && sn.fi.ratio < 1) f.push({ id: 'nojob', cat: 'career', sev: sn.total < refExp * 6 ? 88 : 62, basic: true, title: '仕事に就いていない', why: `給与収入がなく、配当・家賃などの収入（月 ${man(sn.fi.passive)}）は生活費の目安（月 ${man(sn.fi.living)}）に届いていません`, fix: sn.ready.length ? `「${sn.ready[0].j.name}」（月給 ${man(sn.ready[0].pay)}・採用見込み ${pc(sn.ready[0].chance, 0)}）など、応募できる求人が${sn.ready.length}件あります` : '未経験でも応募できる求人から始め、働きながらスキルを伸ばしましょう', effect: sn.ready.length ? `採用されれば月 ${man(sn.ready[0].pay)}（額面）の収入になります` : '毎月の給与が入り、資産を取り崩さずに済みます', link: { label: '求人を探す', path: '/career/jobs' } });
  if (sn.saving < 0 && risk.level < 2) f.push({ id: 'deficit', cat: 'cash', sev: 74, basic: true, title: '毎月の収支が赤字', why: `収入 月 ${man(sn.income.total)} に対して支出が 月 ${man(sn.expense.total)} で、月 ${man(-sn.saving)} の赤字です`, fix: sn.expense.gamble > 0 ? `娯楽の損失（月 ${man(sn.expense.gamble)}）を減らすのがいちばん早い方法です` : sn.expense.loan > sn.income.total * 0.4 ? 'ローンの返済が重いので、繰上げ返済か物件の見直しを検討してください' : '収入を増やす（転職・副業）か、生活費の設定を見直してください', effect: `赤字がなくなれば、年間で約 ${man(-sn.saving * 12)} の資産の減少を防げます`, link: { label: '収支を確認', path: '/career/pay' } });
  if (sn.fundMonths !== null && sn.fundMonths < 3 && sn.total > 0 && risk.level < 2) f.push({ id: 'lowcash', cat: 'cash', sev: sn.fundMonths < 1 ? 82 : 66, basic: true, title: '生活防衛資金が足りない', why: `現金 ${man(sn.cash)} は、生活費とローン返済（月 ${man(refExp)}）の${months(sn.fundMonths)}分です。目安は3〜6か月分`, fix: sn.invested > refExp * 3 ? `投資資産の一部を現金に戻すか、しばらく新規の投資を止めて、現金を ${man(refExp * 3)} まで増やしましょう` : `毎月の黒字を現金のまま積み上げ、まず ${man(refExp * 3)} を目指しましょう`, effect: '失業や急な出費があっても、株を安値で売らずに済みます' });
  if (sn.loanOverdue && risk.level < 2) f.push({ id: 'overdue', cat: 'debt', sev: 90, basic: true, title: 'ローンの返済が延滞している', why: '延滞が続くと信用が下がり、物件を手放すことになります', fix: '現金を用意して延滞分を支払ってください', effect: '信用の低下と強制的な売却を避けられます', link: { label: 'ローンを確認', path: '/estate/loans' } });
  else if (sn.debtRatio > 0.5) f.push({ id: 'debt', cat: 'debt', sev: 64, title: '負債の割合が高い', why: `負債 ${man(sn.debt)} は資産の${pc(sn.debtRatio, 0)}。金利が上がると返済額（今は月 ${man(sn.expense.loan)}）が増えます`, fix: '余裕資金で繰上げ返済をするか、新しい借入を控えてください', effect: '利息の支払いが減り、金利上昇や空室に強くなります', link: { label: 'ローンを確認', path: '/estate/loans' } });
  const c = sn.casino;
  if (sn.expense.gamble > 0) {
    const share = sn.expense.gamble / Math.max(sn.income.total, 1);
    const ofAssets = sn.expense.gamble / Math.max(sn.total, 1);
    if (share > 0.2 || ofAssets > 0.05) f.push({ id: 'gamble', cat: 'casino', sev: clamp(50 + Math.max(share, ofAssets * 4) * 60, 55, 92), basic: true, title: '娯楽の損失が大きい', why: `直近1か月で ${man(sn.expense.gamble)} の損失です（${sn.income.total > 0 ? `月収の${pc(share, 0)}` : `純資産の${pc(ofAssets, 0)}`}）。どのゲームも長く続けるほど、賭けた額の一定割合が減る設計です`, fix: `1か月に使う上限を決めてください。目安は月収の5%（${man(sn.income.total * 0.05)}）以内`, effect: `損失を上限内に抑えると、年間で約 ${man(Math.max(0, sn.expense.gamble - sn.income.total * 0.05) * 12)} が手元に残ります`, link: { label: '娯楽の収支を見る', path: '/history' } });
  }
  if (c.avgBet > 0 && sn.total > 0 && c.avgBet / sn.total > 0.05) f.push({ id: 'betsize', cat: 'casino', sev: 58, title: '1回の賭け金が資産に対して大きい', why: `平均の賭け金 ${man(c.avgBet)} は純資産の${pc(c.avgBet / sn.total)}。数回の負けで資産が大きく減ります`, fix: `1回の賭け金は純資産の1%（${man(sn.total * 0.01)}）以内に`, effect: '負けが続いても資産への打撃が小さくなります' });
  const base = sn.stock + sn.fund;
  if (sn.troubled.length) { const p = sn.troubled[0]; f.push({ id: 'troubled', cat: 'invest', sev: 78, title: `${p.c.name}に上場廃止に関わる動きがある`, why: `保有額 ${man(p.value)}。${p.c.status === 'distressed' ? '経営危機に指定されています' : '買収・統合などの手続きが進んでいます'}`, fix: '銘柄の詳細で条件と期限を確認し、持ち続けるか売るかを決めてください', effect: '期限までに判断すれば、想定外の損失を避けられます', link: { label: `${p.c.ticker}を確認`, path: `/stock/${p.c.id}` } }); }
  if (base > 0 && sn.topW > 0.35 && sn.pos.length) { const p = sn.pos[0]; f.push({ id: 'conc1', cat: 'diversify', sev: clamp(45 + (sn.topW - 0.35) * 80, 45, 80), title: `${p.c.name}に集中しすぎている`, why: `株式・投資信託の${pc(sn.topW, 0)}（${man(p.value)}）がこの1銘柄です。この会社だけの悪材料で資産全体が大きく動きます`, fix: `1銘柄は多くても20〜25%までに。一部を売って広く分散したファンドに移すか、今後の買い付けを他に回してください`, effect: `仮にこの銘柄が30%下がった場合の損失は ${man(p.value * 0.3)}。25%まで減らせば ${man(base * 0.25 * 0.3)} に抑えられます`, link: { label: '保有資産を見る', path: '/portfolio' } }); }
  if (base > 0 && sn.sectorW[0] && sn.sectorW[0].w > 0.5 && sn.pos.length >= 2) f.push({ id: 'concSec', cat: 'diversify', sev: 52, title: `${sn.sectorW[0].name}に偏っている`, why: `株式・投資信託の${pc(sn.sectorW[0].w, 0)}が同じ業種です。同じ業種の株は同じ材料で一緒に動きます`, fix: '値動きの違う業種か、市場全体に連動するファンドを加えてください', effect: '業種ごとの好不調が打ち消し合い、資産の振れが小さくなります', link: { label: 'セクター分析', path: '/sectors' } });
  if (sn.invested <= 0 && sn.fundMonths !== null && sn.fundMonths > 6 && sn.cash > 300_000) f.push({ id: 'idle', cat: 'invest', sev: 50, title: '現金のまま置いている額が多い', why: `現金 ${man(sn.cash)} は支出の約${months(sn.fundMonths)}分。6か月分（${man(refExp * 6)}）を超える分は、物価が上がると実質的に目減りします`, fix: `6か月分を残し、超える分（約 ${man(sn.cash - refExp * 6)}）の一部から、広く分散したファンドの積立を始める方法があります`, effect: '値下がりの可能性はありますが、長い期間では資産が増える見込みが生まれます', link: { label: 'ファンドを見る', path: '/funds' } });
  else if (sn.saving > 0 && sn.plans === 0 && sn.total > 0 && (sn.fundMonths ?? 9) >= 3) f.push({ id: 'noplan', cat: 'invest', sev: 40, title: '毎月の黒字を投資に回す仕組みがない', why: `毎月 ${man(sn.saving)} の黒字がありますが、積立の設定がありません`, fix: `黒字の一部（たとえば ${man(Math.round(sn.saving * 0.5 / 1000) * 1000)}）を毎月自動で積み立てる設定を作る方法があります`, effect: '買う時期が分かれるので、高値でまとめて買う失敗を避けやすくなります', link: { label: '積立を設定', path: '/funds/plans' } });
  if (sn.job && sn.ready.length) { const r = sn.ready[0]; f.push({ id: 'jobup', cat: 'career', sev: clamp(40 + (r.pay / Math.max(sn.job.pay, 1) - 1) * 50, 42, 72), title: '今より給与の高い求人に応募できる', why: `「${r.j.name}」（${r.l.name}）は月給 ${man(r.pay)}。今（${man(sn.job.pay)}）より月 ${man(r.pay - sn.job.pay)} 高く、採用見込みは${pc(r.chance, 0)}です`, fix: '求人の条件（勤務時間・安定性）を確認して応募を検討してください', effect: `採用されれば年間で約 ${man((r.pay - sn.job.pay) * 12)}（額面）の増収です`, link: { label: '求人を見る', path: `/career/listing/${r.l.id}` } }); }
  if (sn.courses.length && sn.studying === 0 && sn.mode !== 'retired') { const o = sn.courses[0]; f.push({ id: 'study', cat: 'career', sev: sn.total < 5_000_000 ? 56 : 40, title: '学習が止まっている', why: `受講中の講座がありません。「${o.forJob}」を目指すには「${SKILL_MAP[o.skill].name}」が不足しています`, fix: `講座「${o.c.name}」（${o.fee > 0 ? yen(o.fee) : '無料'}・約${o.hours}時間）が合っています`, effect: o.payback !== null && o.payback > 0 ? `目標の職に就ければ、受講料は約${months(o.payback)}で回収できます` : 'スキルが上がると応募できる求人と給与の上限が広がります', link: { label: '講座を見る', path: `/learn/course/${o.c.id}` } }); }
  if ((sn.cycle.id === 'recession' || sn.cycle.id === 'crisis' || sn.cycle.id === 'bust') && base > sn.total * 0.6 && (sn.fundMonths ?? 0) < 6) f.push({ id: 'macro', cat: 'macro', sev: 60, title: `${sn.cycle.name}の局面で株式の割合が高い`, why: `いまは${sn.cycle.name}です。株式・投資信託が純資産の${pc(base / Math.max(sn.total, 1), 0)}を占め、現金は支出の${sn.fundMonths === null ? '—' : months(sn.fundMonths)}分です`, fix: '下がった所で売らずに済むよう、新規の買い付けを抑えて現金の比率を上げることを検討してください', effect: '下落が続いても生活費のために株を売る必要がなくなります', link: { label: '世界経済を見る', path: '/world' } });
  // 自分の会社（v14）
  for (const x of sn.firms) {
    if (x.ap > 0) f.push({ id: `firm-ap-${x.id}`, cat: 'debt', sev: 88, basic: true, title: `${x.name}の支払いが滞っている`, why: `会社の支払いの延滞が ${man(x.ap)} あります。延滞が続くと倒産し、あなたの株式は無価値になります${x.guarantee > 0 ? `。個人保証の借入（${man(x.guarantee)}）はあなたが返済することになります` : ''}`, fix: '追加の借入・増資（あなたの出資を含む）で資金を入れるか、不採算の事業から撤退・売却してください', effect: '延滞を解消すれば倒産を避けられます', link: { label: '資金調達を開く', path: `/firm/${x.id}/fund` } });
    else if (x.lossMonths >= 6) f.push({ id: `firm-loss-${x.id}`, cat: 'income', sev: 62, title: `${x.name}の赤字が${x.lossMonths}か月続いている`, why: `営業利益は年換算で ${man(x.op)}、会社の現金は ${man(x.cash)} です。赤字が続くと株主の不満が高まり、資金が尽きるおそれがあります`, fix: '事業ごとの損益を見て、不採算の拠点を閉じるか、人員・経費を見直してください。成長のための赤字なら、資金が何か月もつかを確認してください', effect: '赤字を止めれば、会社の価値とあなたの持分の価値の目減りを防げます', link: { label: '事業を見る', path: `/firm/${x.id}/biz` } });
    if (x.guarantee > 0 && x.ap <= 0) f.push({ id: `firm-guar-${x.id}`, cat: 'debt', sev: 48, title: `${x.name}の借入に個人保証がついている`, why: `会社の借入 ${man(x.guarantee)} に代表者保証がついています。会社が倒産すると、返しきれなかった分をあなたが払います`, fix: '会社の利益が安定したら、保証つきの借入から先に繰上返済することを検討してください', effect: '会社の倒産が個人の資産に及ぶリスクがなくなります', link: { label: '借入を見る', path: `/firm/${x.id}/fund` } });
    if (x.alerts > 0) f.push({ id: `firm-wait-${x.id}`, cat: 'income', sev: 46, title: `${x.name}に判断待ちの案件が${x.alerts}件ある`, why: '経営陣からの承認依頼や、会社の出来事への対応が残っています。期限を過ぎると見送りや既定の対応になります', fix: '会社の概要で内容を確認してください', effect: '期限内に判断すれば、投資の機会を逃さずに済みます', link: { label: '概要を開く', path: `/firm/${x.id}` } });
  }
  if (sn.total > 0 && sn.firmValue > sn.total * 0.7 && sn.firms.length) f.push({ id: 'firm-conc', cat: 'diversify', sev: 50, title: '資産の大半が自分の会社の株式', why: `純資産の${pc(sn.firmValue / sn.total, 0)}が自分の会社の株式です。会社の業績が悪化すると、資産全体が大きく減ります`, fix: '役員報酬・配当で受け取った現金を、会社とは値動きの違う資産（広く分散したファンドなど）に回す方法があります。上場していれば株式の一部売却も選べます', effect: '会社に何かあっても生活と資産の土台が残ります', link: { label: '会社経営を開く', path: '/firm' } });
  if (sn.div.annual <= 0 && base > 1_000_000) f.push({ id: 'nodiv', cat: 'income', sev: 30, title: '配当・分配金の収入がない', why: `株式・投資信託を ${man(base)} 持っていますが、受け取る配当の予想は0円です`, fix: '定期的な収入がほしい場合は、配当を出す銘柄や分配型のファンドを一部に加える方法があります', effect: '値上がりを待たずに現金収入が得られます（配当は減ることもあります）', link: { label: '高配当株式', path: '/dividend/stocks' } });
  return f;
}

/** 個性の重みで並べ替える（内容は変えない） */
export function prioritize(list: Finding[], persona: PersonaId): Finding[] {
  const w = PERSONA_MAP[persona].w;
  return [...list].sort((a, b) => {
    // 基本的な警告（資金が尽きる・延滞）は誰が担当でも最優先
    const ka = a.sev >= 88 ? 1000 + a.sev : a.sev * w[a.cat], kb = b.sev >= 88 ? 1000 + b.sev : b.sev * w[b.cat];
    return kb - ka || a.id.localeCompare(b.id);
  });
}
