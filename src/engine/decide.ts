// 重要な意思決定（v16）
// ・プレイヤーの判断が必要な出来事を「判断カード」として一か所に集める。
//   既存の仕組み（会社の判断・承認・提案・株主の要求、内定、アドバイザーの提案）はその場で判断カードに変換し、
//   この仕組みが新しく見つける危機（資金不足・保有株の急落・保有企業の破綻・世界的な危機・昇進・人員削減など）は s.dq に保存する。
// ・pausePolicy が「止める」と判断したカードが残っている間は Game.step() が進まない（株価・損益・世界経済・新しい出来事・給与のすべて）。
// ・選択の処理は既存の処理（借入・増資・売買・内定の承諾など）を呼ぶだけ。無からお金を作らない。
// ・解決したカードは元の一覧から消えるので、同じボタンを2回押しても二重に処理されない。
import { settingsOf } from './wx/geopolitics/sim';
import { playerExposure, isoOfCompany } from './wx/geopolitics/exposure';
import { DOM_NAME, INTL_NAME } from './wx/geopolitics/data';
import { WORLD_MAP } from './wx/world/registry';
import { TRADE_UNIT } from './data';
import type { Game } from './game';
import { metrics, loanTerms } from './firm/model';
import { STAGE_NAME } from './firm/types';
import type { Firm, FirmDecision, Approval, Offer, Demand } from './firm/types';

export type DCat = 'firm' | 'invest' | 'world' | 'career' | 'rival' | 'life';
export type DSev = 'major' | 'important';
export const DCAT_NAME: Record<DCat, string> = { firm: '企業経営', invest: '投資・資産', world: '世界経済', career: 'キャリア', rival: 'ライバル', life: '人生' };

export interface DChoice {
  id: string;
  label: string;
  pros: string[];
  cons: string[];
  /** 必要な費用・受け取る額の目安（不確実なときは「約」「見込み」を付ける） */
  cost?: string;
  /** 結果が不確実なときの見込み（確率・リスク） */
  risk?: string;
  /** 選べない理由（現金不足など） */
  disabled?: string;
  /** 選ぶと画面を移動する（判断は完了しない） */
  go?: string;
}
export interface Decision {
  key: string;
  cat: DCat;
  sev: DSev;
  /** 画面のアイコン名（UI が対応表で描く） */
  icon: string;
  title: string;
  day: number;
  /** 発生した理由・現在の状況・プレイヤーへの影響（それぞれ1〜2文） */
  why: string;
  now: string;
  impact: string;
  choices: DChoice[];
  /** アドバイザーの簡潔な助言（公開情報だけ。断定しない） */
  advice: string;
  /** 詳しい情報の画面 */
  go?: { path: string; label: string };
  /** 時間を止める設定に関係なく、必ず画面の中央に出す（保有株の破綻など、すぐ対応しないとお金を失うもの） */
  force?: boolean;
}
/** この仕組みが見つけて保存する出来事 */
export interface Crisis extends Decision {
  kind: string;
  data: Record<string, number | string>;
  /** 時間を止めていないときの回答期限（日）。過ぎたら dflt（何もしない側の選択肢）で閉じる */
  until: number;
  dflt: string;
}
export interface DecisionLog { d: number; title: string; choice: string; result: string }
export interface DecisionState { v: 1; seq: number; q: Crisis[]; cool: Record<string, number>; log: DecisionLog[] }

export interface Outcome { ok: boolean; text: string; tone: 'pos' | 'neg' | 'neu' }

const man = (v: number) => `${Math.round(v / 1e4).toLocaleString('ja-JP')}万円`;
const yenS = (v: number) => (Math.abs(v) >= 1e8 ? `${(v / 1e8).toFixed(2)}億円` : Math.abs(v) >= 1e4 ? man(v) : `${Math.round(v).toLocaleString('ja-JP')}円`);

export function dqOf(g: Game): DecisionState {
  return (g.s.dq ??= { v: 1, seq: 1, q: [], cool: {}, log: [] });
}

// ============ 会社の出来事（既存の選択肢）のメリット・デメリット ============
const PROCON: Record<string, [string, string][]> = {
  scandal_choice: [['信用の低下を小さく抑えられる', '調査費用（月の売上の約5%）がかかる'], ['費用がかからない', '半分の確率で炎上が長引き、売上・信用が下がる']],
  buyout_rumor: [['資金が入り、取引先との取引が増える見込み', 'あなたの持株比率が下がる'], ['経営の独立性を保てる', '成長資金と取引拡大の機会を逃す']],
  wage_demand: [['士気が大きく上がり、退職が減る', '人件費が約3%増える'], ['費用と士気のバランスがとれる', '効果はどちらも小さい'], ['人件費が増えない', '士気が下がり、退職が増える']],
  big_contract: [['売上が約15%増える', '利益率が下がり、売掛金で現金が減る'], ['うまくいけばよい条件で契約できる', '約50%の確率で破談'], ['今の顧客に集中できる', '売上を伸ばす機会を逃す']],
  rd_bet: [['成功すれば売上・品質が大きく伸びる', '月の売上の3倍の費用。成功は約40%'], ['費用がかからない', '技術で差をつける機会を逃す']],
  rent_up: [['売上に影響しない', '固定費が上がる'], ['固定費を抑えられる', '移転費用と一時的な売上の減少']],
  poach_offer: [['幹部が残り、忠誠度が大きく上がる', '幹部の報酬が30%上がる'], ['報酬が増えない', '約50%の確率で幹部が退任する']],
  green_invest: [['エネルギー費用が下がり、信用が上がる', '月の売上の約1.5倍の現金が出ていく'], ['現金を残せる', '長期の費用削減を逃す']],
  price_hike: [['利益が改善する', '客数が減るおそれ（知名度で変わる）'], ['影響を抑えつつ利益を少し改善', '効果は中くらい'], ['客数を守れる', '利益率が下がる']],
  whistle: [['法令遵守と統治が良くなる', '調査費用がかかる'], ['費用がかからない', '約30%の確率で不祥事として発覚する']],
  franchise: [['投資なしで加盟料の売上が増える', '品質の管理が難しくなる'], ['品質と評判を自分で管理できる', '店舗を増やすには自前の投資が必要']],
  ipo_weak: [['予定どおり上場して資金を得られる', '安い価格で株を出すため、調達額が減る'], ['相場の回復を待てる', '上場の時期が遅れ、準備費用が増える']],
};
// 重大（時間を止める）とする会社の出来事
const MAJOR_EV = new Set(['scandal_choice', 'buyout_rumor', 'big_contract', 'rd_bet', 'franchise', 'whistle', 'ipo_weak']);
const EV_ICON: Record<string, string> = { scandal_choice: 'alert', whistle: 'alert', buyout_rumor: 'handshake', big_contract: 'contract', rd_bet: 'flask', franchise: 'store', ipo_weak: 'rocket', wage_demand: 'users', poach_offer: 'users', rent_up: 'building', green_invest: 'leaf', price_hike: 'tag' };

function firmDecisionCard(g: Game, f: Firm, d: FirmDecision): Decision {
  const pc = PROCON[d.ev] ?? [];
  const m = metrics(f);
  return {
    key: `fd:${f.id}:${d.id}`, cat: 'firm', sev: MAJOR_EV.has(d.ev) ? 'major' : 'important', icon: EV_ICON[d.ev] ?? 'factory',
    title: `${f.name}：${d.title}`, day: g.day,
    why: d.body,
    now: `現金 ${yenS(f.cash)}・月の売上 約${yenS(m.rev / 12)}・営業利益 ${m.op >= 0 ? '黒字' : '赤字'}`,
    impact: '選んだ内容で、会社の売上・費用・信用がこの先変わります',
    choices: d.options.map((o, i) => ({ id: String(i), label: o.label, pros: pc[i]?.[0] ? [pc[i][0]] : o.desc ? [o.desc] : [], cons: pc[i]?.[1] ? [pc[i][1]] : [] })),
    advice: firmAdvice(f, d.ev),
    go: { path: `/firm/${f.id}`, label: '会社の画面を見る' },
  };
}
function firmAdvice(f: Firm, ev: string): string {
  const m = metrics(f);
  const thin = f.cash < Math.max(0, m.rev - m.op) / 12 * 3;
  if (ev === 'rd_bet' || ev === 'green_invest') return thin ? '手元資金が薄い時期の大きな出費は資金繰りを苦しくします。見送るのも一つの判断です' : '資金に余裕があるなら、長期の競争力のための投資は検討の価値があります（結果は確実ではありません）';
  if (ev === 'big_contract') return thin ? '売掛金が増えると現金が減ります。資金が薄いなら交渉か見送りが無難です' : '売上は伸びますが利益率は下がります。今の利益率と比べて判断しましょう';
  if (ev === 'buyout_rumor') return '資金と取引が増える一方、持株比率は下がります。将来の上場や支配権をどう考えるかで選びましょう';
  if (ev === 'scandal_choice' || ev === 'whistle') return '費用はかかっても早めに対応したほうが、信用の低下は小さく済む傾向があります';
  if (ev === 'ipo_weak') return '急ぐ理由がなければ延期も選択肢です。資金が必要なら価格を下げてでも上場する価値があります';
  if (ev === 'price_hike') return f.brand >= 60 ? '知名度が高いので、値上げしても客離れは小さめと見込まれます' : '知名度がまだ低いので、大幅な値上げは客離れのリスクがあります';
  return '短期の費用と長期の効果を比べて選びましょう。正解は1つではありません';
}

function approvalCard(g: Game, f: Firm, a: Approval): Decision {
  const major = ['capex', 'ipo', 'raise', 'ma'].includes(a.kind);
  return {
    key: `ap:${f.id}:${a.id}`, cat: 'firm', sev: major ? 'major' : 'important', icon: a.kind === 'capex' ? 'factory' : a.kind === 'ipo' ? 'rocket' : a.kind === 'raise' ? 'coins' : 'landmark',
    title: `${f.name}：承認の依頼「${a.title}」`, day: g.day,
    why: `${a.from}から承認を求められています。${a.body}`,
    now: `会社の現金 ${yenS(f.cash)}・格付け ${f.rating}`,
    impact: '承認すると会社の資金を使って実行します。あなたの個人の現金は動きません',
    choices: [
      { id: 'yes', label: '承認する', pros: ['経営陣の計画どおり事業が進む'], cons: [a.kind === 'raise' ? '持株比率が下がる' : a.kind === 'loan' || a.kind === 'bond' ? '借入が増え、利息がかかる' : '会社の現金が減る'] },
      { id: 'no', label: '見送る', pros: ['会社の現金・持株比率を守れる'], cons: ['成長の機会を逃すおそれ'] },
    ],
    advice: f.cash < 0 ? '会社の現金がマイナスです。支出を伴う案件は慎重に' : '会社の現金と事業の成長性を比べて判断しましょう',
    go: { path: `/firm/${f.id}`, label: '会社の画面を見る' },
  };
}

function offerCard(g: Game, f: Firm, o: Offer): Decision {
  const per = f.value / Math.max(1, f.shares);
  const myPct = g.firm.playerShares(f) / Math.max(1, f.shares);
  if (o.kind === 'hostile') {
    return {
      key: `of:${o.id}`, cat: 'firm', sev: 'major', icon: 'alert',
      title: `${f.name}に敵対的買収の提案`, day: g.day,
      why: `${o.from}が1株${o.price.toLocaleString()}円での買い付け（TOB）を計画しています`,
      now: `あなたの持株比率 ${(myPct * 100).toFixed(1)}%・評価額は1株 約${Math.round(per).toLocaleString()}円`,
      impact: '買収が成立すると、会社の経営権を失うおそれがあります',
      choices: [
        { id: 'buyback', label: '自社株買いで防衛する', pros: ['株価が上がり、買収が成立しにくくなる'], cons: ['会社の現金が大きく減る'], risk: '防衛が成功するかは株主の判断次第（確実ではない）' },
        { id: 'whiteknight', label: '友好的な買い手を探す', pros: ['よい条件の買い手に会社を任せられる'], cons: ['会社は手放すことになる'], risk: '見つからない場合もある' },
        { id: 'none', label: '特に対抗しない', pros: ['費用がかからない'], cons: ['買収が成立する可能性が高まる'] },
        { id: 'accept', label: '買収に応じて売却する', pros: [`持ち株が1株${o.price.toLocaleString()}円で売れる`], cons: ['会社を手放す'], cost: `受取 約${yenS(o.price * g.firm.playerShares(f))}` },
      ],
      advice: myPct >= 0.5 ? 'あなたの持株が過半数あれば、成立しにくい状況です。費用をかけない選択も考えられます' : '持株が過半数に届かないため、何もしないと経営権を失う可能性があります',
      go: { path: `/firm/${f.id}/holders`, label: '株主の構成を見る' },
    };
  }
  if (o.kind === 'invest') {
    const amount = Math.round(o.price * f.shares * o.pct / (1 - o.pct));
    return {
      key: `of:${o.id}`, cat: 'firm', sev: 'major', icon: 'handshake',
      title: `${f.name}への出資の提案`, day: g.day,
      why: `${o.from}が、新株を${(o.pct * 100).toFixed(0)}%分（1株${o.price.toLocaleString()}円）引き受けたいと申し出ています${o.neg ? '（交渉済みの条件）' : ''}`,
      now: `評価額は1株 約${Math.round(per).toLocaleString()}円（提示はその${Math.round(o.price / per * 100)}%）・会社の現金 ${yenS(f.cash)}`,
      impact: `受け入れると会社に約${yenS(amount)}が入り、あなたの持株比率は ${(myPct * 100).toFixed(1)}% → ${(myPct * (1 - o.pct) * 100).toFixed(1)}% になります`,
      choices: [
        { id: 'accept', label: '出資を受け入れる', pros: [`会社の資金が約${yenS(amount)}増える`], cons: ['持株比率が下がる', '株主からの要求が増える'] },
        { id: 'negotiate', label: '条件を交渉する', pros: ['成功すれば1株の価格が約12%上がる'], cons: ['失敗すると相手が手を引く'], risk: '成功の見込みは業績しだい（おおむね40〜75%）', disabled: o.neg ? 'すでに交渉済みです' : undefined },
        { id: 'decline', label: '出資を断る', pros: ['持株比率と経営の自由を守れる'], cons: ['成長資金を自力で用意する必要がある'] },
      ],
      advice: o.price < per * 0.95 ? '提示価格は評価額より低めです。交渉の余地があります' : f.cash < metrics(f).rev / 12 ? '会社の資金が薄い時期の出資は、事業を続けるうえで助けになります' : '急いで資金が必要でなければ、断って持株比率を守る選択もあります',
      go: { path: `/firm/${f.id}/fund`, label: '資金調達の画面を見る' },
    };
  }
  return {
    key: `of:${o.id}`, cat: 'firm', sev: 'major', icon: 'handshake',
    title: `${f.name}の買収の提案`, day: g.day,
    why: `${o.from}が全株式を1株${o.price.toLocaleString()}円で買い取りたいと申し出ています${o.neg ? '（交渉済みの条件）' : ''}`,
    now: `評価額は1株 約${Math.round(per).toLocaleString()}円（提示はその${Math.round(o.price / per * 100)}%）`,
    impact: `応じると、あなたの持ち株が約${yenS(o.price * g.firm.playerShares(f))}で売れ、会社はグループから外れます`,
    choices: [
      { id: 'accept', label: '会社を売却する', pros: [`現金 約${yenS(o.price * g.firm.playerShares(f))}を受け取れる`], cons: ['会社の将来の成長を手放す'], risk: '株主総会で否決される場合がある' },
      { id: 'negotiate', label: '条件を交渉する', pros: ['成功すれば価格が約12%上がる'], cons: ['失敗すると相手が手を引く'], risk: '成功の見込みは業績しだい（おおむね40〜75%）', disabled: o.neg ? 'すでに交渉済みです' : undefined },
      { id: 'decline', label: '提案を断る', pros: ['経営を続けて、さらに価値を高められる'], cons: ['今の価格で売る機会を逃す'] },
    ],
    advice: o.price > per * 1.3 ? '評価額を大きく上回る提示です。売却も十分に検討の価値があります' : '提示は評価額に近い水準です。成長が続く見込みなら、経営を続ける選択もあります',
    go: { path: `/firm/${f.id}/ipo`, label: '上場・M&Aの画面を見る' },
  };
}

const DEMAND_ACT: Partial<Record<Demand['kind'], string>> = { div: '配当を出す', buyback: '自社株買いを行う', exit: '不採算事業から撤退する', cost: '人員を10%削減する', rd: '研究開発費を売上の3%にする' };
function demandCard(g: Game, f: Firm, d: Demand): Decision {
  const major = d.kind === 'ceo' || d.kind === 'sell' || d.kind === 'ipo';
  const act = DEMAND_ACT[d.kind];
  const choices: DChoice[] = [];
  if (act) choices.push({ id: 'meet', label: act, pros: ['株主の満足度が上がり、総会での反対が減る'], cons: [d.kind === 'cost' ? '退職金がかかり、士気が下がる' : d.kind === 'exit' ? 'その事業の売上がなくなる' : '会社の現金が減る'] });
  choices.push({ id: 'ack', label: '検討すると回答する', pros: [`期限（あと${Math.max(0, d.due - g.day)}日）まで判断を保留できる`], cons: ['期限までに応えないと株主の不満が残る'] });
  choices.push({ id: 'reject', label: '要求を断る', pros: ['自分の経営方針を貫ける'], cons: ['株主の満足度が下がり、総会で反対が増える'] });
  return {
    key: `dm:${f.id}:${d.id}`, cat: 'firm', sev: major ? 'major' : 'important', icon: 'users',
    title: `${f.name}：株主からの要求`, day: g.day,
    why: d.text,
    now: `あなたの議決権 ${(g.firm.votePct(f) * 100).toFixed(1)}%`,
    impact: d.kind === 'ceo' ? '応えないと、株主総会で社長を解任されるおそれがあります' : '応えないと、株主総会での反対票が増えます',
    choices,
    advice: g.firm.votePct(f) >= 0.5 ? '議決権が過半数あるため、断っても経営は続けられます。ただし関係の悪化には注意' : '議決権が過半数に届かないため、要求を無視し続けるのは危険です',
    go: { path: `/firm/${f.id}/holders`, label: '株主の画面を見る' },
  };
}

// ============ この仕組みが見つける出来事（保存する） ============
/** v31：ほかの仕組み（ライバル）が判断カードを出す入口。間隔はその仕組みが管理する */
export function pushCrisis(g: Game, c: Omit<Crisis, 'key' | 'day'>): void {
  const st = dqOf(g);
  st.q.push({ ...c, key: `cr:${st.seq++}`, day: g.day });
  if (st.q.length > 20) st.q.shift();
}

function push(g: Game, c: Omit<Crisis, 'key' | 'day'>, cool: string, coolDays: number): void {
  const st = dqOf(g);
  if ((st.cool[cool] ?? -1) > g.day) return;
  if (st.q.some((x) => x.kind === c.kind && JSON.stringify(x.data) === JSON.stringify(c.data))) return;
  st.cool[cool] = g.day + coolDays;
  st.q.push({ ...c, key: `cr:${st.seq++}`, day: g.day });
  if (st.q.length > 20) st.q.shift();
}

function firmBurn(f: Firm): number {
  const m = metrics(f);
  return Math.max(0, -(m.op + (m.ebitda - m.op))) / 12;
}

/** 毎日の点検（Game.step の日付が変わるときに1回）。乱数を使わない */
export function detectDaily(g: Game): void {
  const s = g.s, day = g.day;
  const total = g.totalAssets();
  const st = dqOf(g);
  // 期限切れ（時間を止めていなかったもの）は「何もしない」側で閉じる
  for (const c of [...st.q]) if (day > c.until) resolveDecision(g, c.key, c.dflt, true);

  // ---- 会社：資金不足・倒産の危機・上場廃止の危機
  for (const f of g.firm.active()) {
    if (!g.firm.controls(f)) continue;
    const burn = firmBurn(f);
    const danger = f.ap > 0 || f.cash < 0;
    if (danger || (burn > 0 && f.cash < burn * 2)) {
      const need = Math.max(f.ap * 1.5, burn * 6, 100e4);
      push(g, {
        kind: 'fcash', cat: 'firm', sev: 'major', icon: 'alert', title: danger ? `${f.name}：倒産の危機` : `${f.name}：資金が不足しています`,
        why: danger ? `支払いが滞っています（延滞 ${yenS(Math.max(f.ap, -f.cash))}）。このままでは倒産します` : `赤字が続き、現金が約${Math.max(0, Math.floor(f.cash / Math.max(1, burn)))}か月分しか残っていません`,
        now: `会社の現金 ${yenS(f.cash)}・毎月の不足 約${yenS(burn)}`,
        impact: '倒産すると株式は無価値になり、個人保証の借入はあなたが返済します',
        choices: [], advice: '', data: { fid: f.id, need: Math.round(need) }, until: day + 10, dflt: 'wait',
      }, `fcash:${f.id}`, danger ? 15 : 30);
    }
    if (f.listing.warn !== undefined) push(g, {
      kind: 'fwarn', cat: 'firm', sev: 'major', icon: 'alert', title: `${f.name}：上場廃止の危機`,
      why: '上場維持基準を満たしていません。1年以内に改善しないと上場廃止になります',
      now: `時価総額・利益・株主数などの基準が不足しています`,
      impact: '上場廃止になると、株式を市場で売れなくなります',
      choices: [], advice: '', data: { fid: f.id }, until: day + 15, dflt: 'wait',
    }, `fwarn:${f.id}`, 120);
  }

  // ---- 保有企業の経営破綻（v22.1：保有額に関係なく必ず知らせる。売り切れなかった分は翌日にもう一度）
  for (const [id, h] of Object.entries(s.holdings)) {
    const c = g.company(id);
    if (!c || !h.shares || c.pf) continue;
    if (c.action?.kind === 'bankrupt' && c.status !== 'delisted') {
      if ((st.cool[`hbankHold:${id}`] ?? -1) > day) continue; // 「持ち続ける」を選んだ
      const v = h.shares * c.price * g.fxOf(c);
      push(g, {
        kind: 'hbank', cat: 'invest', sev: 'major', icon: 'trendDown', title: `保有中の${c.name}が経営破綻`, force: true,
        why: `${c.name}の資金繰りが行き詰まり、${Math.max(0, c.action.endDay - day)}日後に上場廃止になります`,
        now: `保有 ${h.shares.toLocaleString()}株・評価額 約${yenS(v)}`,
        impact: '上場廃止の時点で持っている株は無価値になります',
        choices: [], advice: '', data: { cid: id }, until: c.action.endDay - 1, dflt: 'hold',
      }, `hbank:${id}`, 1);
    }
  }

  // ---- 保有資産の急落（株式・投資信託の合計が5日で12%以上減った）
  const mix = s.assetMix ?? [];
  if (mix.length >= 6) {
    const a = mix[mix.length - 1], b = mix[mix.length - 6];
    const eqA = a.s + a.f, eqB = b.s + b.f;
    if (eqB > 50e4 && eqA < eqB * 0.88 && eqB > Math.max(1, b.c + b.s + b.f + b.b + b.k + b.e + b.o - b.d) * 0.2) push(g, {
      kind: 'pdrop', cat: 'invest', sev: 'major', icon: 'trendDown', title: '保有資産が急に減っています',
      why: `株式と投資信託の評価額が、5日間で${((1 - eqA / eqB) * 100).toFixed(1)}%下がりました`,
      now: `株式・投資信託 ${yenS(eqA)}（5日前 ${yenS(eqB)}）・現金 ${yenS(s.cash)}`,
      impact: '下落が続くと資産が減りますが、売ると回復時の利益を逃します',
      choices: [], advice: '', data: { drop: Math.round((1 - eqA / eqB) * 1000) / 10 }, until: day + 5, dflt: 'hold',
    }, 'pdrop', 40);
  }

  // ---- 世界的な危機（プレイヤーへの影響が大きいときだけ）
  const exposure = (g.stockValue() + g.funds.assets()) / Math.max(1, total);
  const hasBiz = g.firm.active().length > 0 || s.conv.stores.length > 0;
  const home = g.wx?.ready ? g.wx.country('mizuho').phase : null;
  const idx = s.indexHistory;
  const idxDrop = idx.length >= 2 ? idx[idx.length - 1].v / idx[idx.length - 2].v - 1 : 0;
  const crisis = home === 'crisis' || home === 'depression' || s.economy.state === 'crisis';
  if ((exposure >= 0.15 || hasBiz) && (crisis || idxDrop <= -0.06)) push(g, {
    kind: 'world', cat: 'world', sev: 'major', icon: 'globe', title: idxDrop <= -0.06 ? '株式市場が歴史的な暴落' : '金融危機・大規模な景気後退',
    why: idxDrop <= -0.06 ? `株価指数が1日で${(idxDrop * 100).toFixed(1)}%下がりました` : '国内の景気が危機的な局面に入りました。企業の倒産や失業が増えやすい時期です',
    now: `株式・投資信託が資産に占める割合 ${(exposure * 100).toFixed(0)}%・現金 ${yenS(s.cash)}`,
    impact: hasBiz ? '保有資産の値下がりに加え、事業の売上が落ちやすくなります' : '保有資産が値下がりしやすい局面です',
    choices: [], advice: '', data: { drop: Math.round(idxDrop * 1000) / 10 }, until: day + 10, dflt: 'hold',
  }, 'world', 90);

  // ---- 世界情勢（v32）：保有資産に大きく関わる国の重大な出来事だけ（小さな出来事・関係の薄い出来事ではカードにしない）
  const geo = g.wx?.w.geo;
  if (geo) {
    const gs = settingsOf(geo);
    for (const e of geo.ev) {
      if (e.d1 !== null) continue;
      const big = e.t === 'i' ? e.lv >= 3 : e.lv >= 5;
      if (!big) continue;
      const isos = e.t === 'd' ? [e.iso] : [...e.a, ...e.b];
      const ex = playerExposure(g.geoExpoHost(), isos);
      if (ex.amount < 50e4 || ex.share < 0.1) continue;
      const name = e.t === 'd' ? `${WORLD_MAP[e.iso]?.name ?? e.iso}の${DOM_NAME[e.lv]}` : e.nm;
      const lvName = e.t === 'd' ? DOM_NAME[e.lv] : INTL_NAME[e.lv];
      push(g, {
        kind: 'geo', cat: 'world', sev: gs.pause && ex.share >= 0.2 && (e.t === 'i' ? e.lv >= 4 : e.lv >= 5) ? 'major' : 'important', icon: 'globe',
        title: `${name}：保有資産への影響に注意`,
        why: `${lvName}（ゲーム内の架空の出来事）が起きています。当事国に関係する資産が総資産の${(ex.share * 100).toFixed(0)}%あります`,
        now: `関係する資産 約${yenS(ex.amount)}（株式${ex.stocks}社・投資信託${ex.funds}本・事業${ex.biz}社）・現金 ${yenS(s.cash)}`,
        impact: '当事国の株価・通貨・資源価格が大きく動くことがあります。和平や沈静化で戻ることもあります',
        choices: [], advice: '', data: { ev: e.id, iso: isos.join(','), share: Math.round(ex.share * 1000) / 10 }, until: day + 10, dflt: 'hold',
      }, `geo:${e.id}:${e.lv}`, 400);
    }
  }

  // ---- 追加資金が必要（延滞）
  const es = g.estate.summary();
  const overdue = Math.max(0, es.liabilities - es.loanBalance) + s.conv.arrears;
  if (overdue > 1 && s.cash < overdue) push(g, {
    kind: 'cashneed', cat: 'invest', sev: 'major', icon: 'wallet', title: '支払いのための現金が足りません',
    why: `不動産・コンビニの支払いが ${yenS(overdue)} 滞っています`,
    now: `現金 ${yenS(s.cash)}・株式 ${yenS(g.stockValue())}・投資信託 ${yenS(g.funds.assets())}`,
    impact: '延滞が続くと、物件の競売や店舗の営業停止につながります',
    choices: [], advice: '', data: { need: Math.round(overdue - s.cash) }, until: day + 5, dflt: 'wait',
  }, 'cashneed', 20);

  // ---- 独立・起業の機会（勤続3年以上・評価が高い・まとまった現金）
  const job = g.career.st.job;
  if (job && !job.intern && day - job.start >= 720 && job.eval >= 70 && s.cash >= 300e4 && !g.firm.active().length && g.career.st.mode === 'normal') push(g, {
    kind: 'indep', cat: 'career', sev: 'important', icon: 'rocket', title: '独立・起業の機会',
    why: `${job.name}で${Math.floor((day - job.start) / 240)}年の経験を積み、取引先から独立を勧められています`,
    now: `現金 ${yenS(s.cash)}・勤務評価 ${Math.round(job.eval)}`,
    impact: '独立すると収入は不安定になりますが、上限もなくなります',
    choices: [], advice: '', data: {}, until: day + 20, dflt: 'stay',
  }, 'indep', 480);
}

/** 保存した出来事の選択肢・助言を、今の状況で組み立てる */
/** 破綻した保有株のうち、今日売れる株数（売り注文中の株も含め、1日の売却上限まで。全株なら端数も売れる） */
export function hbankSellQty(g: Game, cid: string): number {
  const h = g.s.holdings[cid];
  if (!h?.shares) return 0;
  const L = g.limits(cid);
  if (h.shares <= L.sellable) return h.shares;
  return Math.max(0, Math.floor(L.sellable / TRADE_UNIT) * TRADE_UNIT);
}

function crisisCard(g: Game, c: Crisis): Decision | null {
  const s = g.s;
  if (c.kind === 'rv' || c.kind === 'rvs' || c.kind === 'rvjoin') return g.rivals ? g.rivals.cardOf(c) : null;
  const d: Decision = { ...c };
  if (c.kind === 'fcash' || c.kind === 'fwarn') {
    const f = g.firm.firm(String(c.data.fid));
    if (!f || f.state !== 'active') return null;
    if (c.kind === 'fcash') {
      const need = Number(c.data.need);
      const cap = loanTerms(f, g.firm.ctx(), g.firm.homeStress(), false);
      const loan = Math.min(cap.cap, need);
      const inv = Math.min(Math.floor(s.cash * 0.5), need);
      d.choices = [
        { id: 'loan', label: '銀行から借りる', pros: [`会社に約${yenS(loan)}が入る`, '持株比率は変わらない'], cons: [`年${cap.rate.toFixed(1)}%の利息と毎月の返済`], cost: `借入 ${yenS(loan)}`, disabled: loan < 50e4 || f.rating === 'D' ? '銀行が貸せる額がありません' : undefined },
        { id: 'invest', label: 'あなたが追加出資する', pros: ['借金を増やさずに資金を入れられる', 'あなたの持株比率が上がる'], cons: ['あなたの個人の現金が減る'], cost: `個人の現金から ${yenS(inv)}`, disabled: inv < 10e4 ? '個人の現金が足りません' : undefined },
        { id: 'cut', label: '人員を15%削減する', pros: ['毎月の人件費が下がる'], cons: ['退職金がかかり、士気と信用が下がる'], disabled: f.emp < 7 ? '削減できる人員がいません' : undefined },
        { id: 'wait', label: '様子を見る', pros: ['費用がかからない'], cons: ['売上が戻らなければ倒産のおそれ'] },
      ];
      d.advice = f.ap > 0 ? 'すでに支払いが滞っています。何もしないと倒産する可能性が高い状況です' : cap.cap >= need ? '借入なら持株比率を保てます。ただし赤字が続くと返済も重くなります' : '銀行の貸せる額が足りません。追加出資か費用の削減を組み合わせましょう';
      d.go = { path: `/firm/${f.id}/fund`, label: '資金調達の画面を見る' };
    } else {
      d.choices = [
        { id: 'raise', label: '公募増資で資本を厚くする', pros: ['純資産と株主数の基準を満たしやすくなる'], cons: ['株式が希薄化し、株価が下がりやすい'], risk: '市場の需要しだいで調達額は変わる' },
        { id: 'cut', label: '経費を削減して利益を出す', pros: ['利益の基準を満たしやすくなる'], cons: ['人員削減で士気と信用が下がる'], disabled: f.emp < 7 ? '削減できる人員がいません' : undefined },
        { id: 'wait', label: '様子を見る', pros: ['費用がかからない'], cons: ['1年以内に改善しなければ上場廃止'] },
      ];
      d.advice = '上場廃止まで猶予はありますが、業績の改善には時間がかかります。早めの対応が安全です';
      d.go = { path: `/firm/${f.id}/ipo`, label: '上場の画面を見る' };
    }
    return d;
  }
  if (c.kind === 'hbank') {
    const cid = String(c.data.cid), co = g.company(cid), h = s.holdings[cid];
    if (!co || !h?.shares || co.status === 'delisted') return null;
    const fx = g.fxOf(co);
    const v = h.shares * co.price * fx;
    const q = hbankSellQty(g, cid);
    const left = Math.max(0, (co.action?.endDay ?? g.day) - g.day);
    d.now = `保有 ${h.shares.toLocaleString()}株・いまの株価 ${Math.round(co.price * fx).toLocaleString('ja-JP')}円・評価額 約${yenS(v)}${h.reserved ? `（うち${h.reserved.toLocaleString()}株は売り注文中）` : ''}`;
    d.why = `${co.name}の資金繰りが行き詰まり、${left}日後に上場廃止になります。それまでは市場で売れます`;
    const all = q >= h.shares;
    d.choices = [
      { id: 'sell', label: all ? `今すぐ全株（${h.shares.toLocaleString()}株）を売る` : `今日売れるだけ売る（${q.toLocaleString()}株）`, pros: [`いまの株価で約${yenS(q * co.price * fx)}を回収できる見込み`, ...(all ? [] : [`残り${(h.shares - q).toLocaleString()}株は明日以降にもう一度お知らせします`])], cons: ['売買の手数料がかかる', ...(h.reserved ? ['出している売り注文は取り消してから売ります'] : [])], risk: '値下がりが続くため、受取額は表示より少なくなることがある', disabled: q <= 0 ? '今日の売却上限に達しています。明日もう一度お知らせします' : undefined },
      { id: 'hold', label: '持ち続ける', pros: ['手数料がかからない'], cons: ['上場廃止の時点で価値がなくなる'], risk: '回復する見込みはほとんどない' },
    ];
    d.advice = '破綻した企業の株は、上場廃止で価値を失うのが通常です。売却を優先して考えましょう';
    d.go = { path: `/stock/${cid}`, label: '銘柄の画面を見る' };
    return d;
  }
  if (c.kind === 'pdrop' || c.kind === 'world') {
    const sv = g.stockValue();
    const buy = Math.floor(s.cash * 0.3);
    d.choices = [
      { id: 'hold', label: '持ち続ける（静観）', pros: ['回復したときの利益を逃さない', '手数料がかからない'], cons: ['下落が続くと損失が広がる'] },
      { id: 'trim', label: '株式の3割を売って現金にする', pros: ['さらに下がったときの損失を抑えられる'], cons: ['下がった価格で売ることになる', '回復時の利益が減る'], cost: `受取 約${yenS(sv * 0.3)}（見込み）`, disabled: sv < 5e4 ? '売れる株式がありません' : undefined },
      { id: 'buy', label: '余力で全世界株式インデックスを買う', pros: ['安い価格で買える可能性がある', '長期では有利になりやすい'], cons: ['短期ではさらに下がるおそれ'], cost: `現金から ${yenS(buy)}`, disabled: buy < 10e4 ? '現金の余力が足りません' : undefined },
    ];
    d.advice = c.kind === 'world' ? '危機の直後は値動きが荒くなります。慌てて全部を売るより、資産の配分を確認して判断しましょう（先のことは誰にも分かりません）' : '短期の急落は回復することも多い一方、下落が続く場合もあります。生活に必要な現金が足りているかを先に確認しましょう';
    d.go = { path: '/portfolio', label: '保有資産を見る' };
    return d;
  }
  if (c.kind === 'geo') {
    const isos = new Set(String(c.data.iso ?? '').split(','));
    const rel = (co: import('./types').Company) => isos.has(isoOfCompany(co as never));
    const sv = Object.entries(s.holdings).reduce((a, [id, h]) => { const co = g.company(id); return co && !co.pf && co.status !== 'delisted' && rel(co) ? a + h.shares * co.price * g.fxOf(co) : a; }, 0);
    d.choices = [
      { id: 'hold', label: '保有を続ける（静観）', pros: ['沈静化・和平で戻ったときの利益を逃さない', '手数料がかからない'], cons: ['事態が悪化すると損失が広がる'] },
      { id: 'trim', label: '当事国の株式を3割売る', pros: ['悪化したときの損失を抑えられる'], cons: ['下がった価格で売ることになりやすい', '回復時の利益が減る'], cost: `受取 約${yenS(sv * 0.3)}（見込み）`, disabled: sv < 5e4 ? '当事国の個別株を保有していません（投資信託・事業は各画面から）' : undefined },
    ];
    d.advice = '地政学的な出来事の直後は値動きが荒くなります。当事国への集中度を確認し、分散を考えましょう（先のことは誰にも分かりません）';
    d.go = { path: `/world/geo/e/${c.data.ev}`, label: '出来事の経過を見る' };
    return d;
  }
  if (c.kind === 'bankrisk') {
    const bk = g.bank, b = bk.bank(String(c.data.bank));
    if (!b || b.status === 'failed' || b.status === 'merged') return null;
    const yen = bk.yenAt(b.id);
    const fx = bk.st.dep.filter((x) => x.bank === b.id && x.ccy).reduce((a, x) => a + bk.depValue(x), 0);
    if (yen + fx <= 0) return null;
    const safe = bankSafe(g, b.id);
    d.now = `${b.name}の預金：円 ${yenS(yen)}・外貨 ${yenS(fx)}（自己資本比率 ${b.car.toFixed(1)}%・格付け ${b.rating}）`;
    d.choices = [
      { id: 'moveAll', label: safe ? `預金をすべて${safe.name}に移す` : '預金をすべて引き出す', pros: ['破綻したときの損失と手続きを避けられる'], cons: ['定期預金は途中解約になり、利息が普通預金の金利になる', '外貨預金は円に替えるので為替の損益が確定する'] },
      { id: 'moveOver', label: '保護の上限（1,000万円）を超える分だけ移す', pros: ['定期預金をなるべく続けられる', '円の預金は全額保護の範囲に収まる'], cons: ['外貨預金は保護されない'], disabled: yen <= 10_000_000 && fx <= 0 ? 'すでに保護の範囲内です（外貨預金もありません）' : undefined },
      { id: 'wait', label: '様子を見る', pros: ['手間も費用もかからない'], cons: ['破綻すると、上限を超えた分と外貨預金の一部を失うおそれ'] },
    ];
    d.advice = yen > 10_000_000 || fx > 0 ? '保護の上限を超える預金や外貨預金は、破綻すると一部しか戻りません。超える分だけでも移すのが安全です' : '円の預金は1,000万円まで預金保険で守られます。急いで動く必要は大きくありません';
    d.go = { path: '/bank/deposit', label: '預金の画面を見る' };
    return d;
  }
  if (c.kind === 'bankfail') {
    d.choices = [{ id: 'ok', label: '内容を確認した', pros: ['預金は引き継ぎ先でそのまま使える'], cons: [] }, { id: 'see', label: '預金の画面を見る', pros: ['引き継がれた預金とローンを確かめられる'], cons: [], go: '/bank/deposit' }];
    d.advice = Number(c.data.lost) > 0 ? '今後は1つの銀行の円の預金を1,000万円以内にし、外貨預金は経営の健全な銀行を選ぶと損失を防げます' : '保護の範囲内だったので損失はありません。ローンの返済の条件も変わりません';
    return d;
  }
  if (c.kind === 'bankdef') {
    d.choices = [
      { id: 'pay', label: '現金で全額を返す', pros: ['遅延損害金（年14.6%）が止まる', '回収の手続きが終わる'], cons: ['手元の現金が大きく減る'], cost: `現金から ${yenS(Number(c.data.rest))}`, disabled: s.cash < Number(c.data.rest) ? `現金が足りません（現金 ${yenS(s.cash)}）` : undefined },
      { id: 'sellStock', label: '株式を売って返す', pros: ['延滞を早く終わらせられる'], cons: ['売却のタイミングを選べない'], disabled: g.stockValue() < Number(c.data.rest) * 0.2 ? '売れる株式が足りません' : undefined },
      { id: 'wait', label: '少しずつ返す', pros: ['資産を売らずに済む'], cons: ['毎月、現金から払える分が回収される', '遅延損害金がつき続ける'] },
    ];
    d.advice = '債務不履行の記録は数年残ります。借金は消えないので、返せる資産があれば早く返すほど損失は小さくなります';
    d.go = { path: '/bank/loan', label: 'ローンの画面を見る' };
    return d;
  }
  if (c.kind === 'cashneed') {
    const need = Number(c.data.need);
    const sv = g.stockValue(), fv = g.funds.assets();
    d.choices = [
      { id: 'sellStock', label: '株式を売って充てる', pros: ['延滞をすぐに解消できる'], cons: ['売却のタイミングを選べない'], cost: `売却 約${yenS(Math.min(sv, need * 1.1))}`, disabled: sv < need * 0.2 ? '売れる株式が足りません' : undefined },
      { id: 'sellFund', label: '投資信託を解約して充てる', pros: ['個別株を残せる'], cons: ['長期の運用が途切れる'], cost: `解約 約${yenS(Math.min(fv, need * 1.05))}`, disabled: fv < need * 0.2 ? '投資信託が足りません' : undefined },
      { id: 'wait', label: '様子を見る', pros: ['資産を売らずに済む'], cons: ['延滞が続くと競売・営業停止のおそれ'] },
    ];
    d.advice = '延滞は信用と資産を大きく損ないます。売れる資産があるなら、早めに充てるのが安全です';
    d.go = { path: '/portfolio', label: '保有資産を見る' };
    return d;
  }
  if (c.kind === 'promo') {
    if (!g.career.st.job) return null;
    d.choices = [
      { id: 'accept', label: '昇進を受ける', pros: [`月給が約${yenS(Number(c.data.pay))}になる`], cons: ['責任が増え、ストレスが上がりやすい'] },
      { id: 'decline', label: '今の役職を続ける', pros: ['仕事の負担が増えない', '学習や副業の時間を保ちやすい'], cons: ['給与が上がらず、評価が少し下がる'] },
    ];
    d.advice = g.career.st.life.stress >= 70 ? 'ストレスが高い状態です。無理をしない選択も長い目で見れば有利な場合があります' : '給与が上がる機会です。体調と時間に余裕があれば受けるのが一般的です';
    d.go = { path: '/career', label: 'キャリアの画面を見る' };
    return d;
  }
  if (c.kind === 'layoff') {
    d.choices = [
      { id: 'search', label: 'すぐに再就職を目指す', pros: ['失業手当を受けながら求人に応募できる'], cons: ['条件のよい求人が少ない時期もある'], go: '/career/jobs' },
      { id: 'free', label: 'フリーランスとして独立する', pros: ['副業案件の報酬が15%上がる', '働く時間を自分で決められる'], cons: ['収入が不安定になる'] },
      { id: 'rest', label: 'しばらく休む', pros: ['ストレスが大きく下がり、意欲が戻る'], cons: ['その間の収入は失業手当だけ'] },
    ];
    d.advice = g.s.cash >= 200e4 ? '手元資金に余裕があります。焦らず、条件を選んで次の仕事を探せます' : '手元資金が少なめです。収入の確保を優先しましょう';
    d.go = { path: '/career', label: 'キャリアの画面を見る' };
    return d;
  }
  if (c.kind.startsWith('vc')) return vcCardOf(g, c, d);
  // v39：テーマ（株主総会・公開買付け・株主割当・配当の受取方法など）。保存したときの選択肢をそのまま出す
  if (c.kind === 'th') return g.th ? g.th.cardOf(c, d) : null;
  if (c.kind === 'corp') return g.corp ? g.corp.cardOf(c, d) : null;
  if (c.kind === 'indep') {
    if (!g.career.st.job) return null;
    d.choices = [
      { id: 'free', label: 'フリーランスとして独立する', pros: ['副業案件の報酬が15%上がる'], cons: ['給与・賞与がなくなり、収入が不安定になる'] },
      { id: 'found', label: '会社の設立を検討する', pros: ['事業を大きく育てられる可能性'], cons: ['資本金などの資金が必要（設立の画面で決める）'], go: '/firm/new' },
      { id: 'stay', label: '今の仕事を続ける', pros: ['安定した給与が続く'], cons: ['独立の機会を見送る'] },
    ];
    d.advice = '会社員の安定と、独立の自由・リスクを比べましょう。生活費の半年分以上の現金があると安心です';
    d.go = { path: '/career', label: 'キャリアの画面を見る' };
    return d;
  }
  return d;
}

/** 判断が必要なカードの一覧（古い順）。保存した出来事 → 会社 → キャリア → アドバイザー */
export function collectDecisions(g: Game): Decision[] {
  const out: Decision[] = [];
  const st = g.s.dq;
  if (st) for (const c of st.q) { const d = crisisCard(g, c); if (d) out.push(d); }
  // v33：人生モードの判断（連続イベント・資金不足・目標の達成）。無限モードでは空
  if (g.life?.on) out.push(...g.life.cards());
  if (g.firm) {
    for (const o of g.firm.st.offers) { const f = g.firm.firm(o.firm); if (f && f.state === 'active') out.push(offerCard(g, f, o)); }
    for (const f of g.firm.active()) {
      for (const d of f.decisions) out.push(firmDecisionCard(g, f, d));
      for (const a of f.approvals) out.push(approvalCard(g, f, a));
      for (const d of f.demands) if (d.status === 'open' && !d.ack) out.push(demandCard(g, f, d));
    }
  }
  const cs = g.s.career;
  if (cs) for (const a of cs.apps) if (a.stage === 'offer' && a.offer) {
    const L = a.listing;
    out.push({
      key: `co:${a.id}`, cat: 'career', sev: 'major', icon: 'briefcase', title: `${L.name}から内定（転職のオファー）`, day: g.day,
      why: '応募していた会社から内定が出ました',
      now: `提示の基本給 月${yenS(L.base)}・回答期限 あと${Math.max(0, a.offer.until - g.day)}日`,
      impact: cs.job ? `承諾すると、今の${cs.job.name}を退職して移ります` : '承諾すると、この会社で働き始めます',
      choices: [
        { id: 'accept', label: '承諾する', pros: ['提示どおりの条件で入社できる'], cons: cs.job ? ['今の職場の勤続年数がリセットされる'] : ['働く時間が増える'] },
        { id: 'negotiate', label: '給与を交渉して承諾する', pros: ['成功すれば基本給が2〜9%上がる'], cons: ['交渉が不調なら提示額のまま'], risk: '成功の見込みは交渉スキルしだい', disabled: a.offer.negotiated ? 'すでに交渉済みです' : undefined },
        { id: 'decline', label: '辞退する', pros: ['今の生活を続けられる'], cons: ['この求人には入れなくなる'] },
      ],
      advice: cs.job && L.base <= g.career.monthlyPay() ? '今の月給より低い条件です。仕事内容や成長の機会で判断しましょう' : '給与の条件はよくなります。勤務時間と通勤の負担も確認しましょう',
      go: { path: '/career/apps', label: '応募状況を見る' },
    });
  }
  try {
    const total = Math.max(1, g.totalAssets());
    for (const p of g.advisor.proposals()) {
      if (p.prio !== 3 || p.status === 'deferred' || p.status === 'rejected' || p.side === 'hold') continue;
      const big = p.amt >= total * 0.1;
      out.push({
        key: `ad:${p.id}`, cat: 'invest', sev: big ? 'major' : 'important', icon: 'advisor', title: `アドバイザーの提案：${p.name}を${p.side === 'buy' ? '買う' : '売る'}`, day: g.day,
        why: p.reasons.slice(0, 2).join('。'),
        now: `${p.t === 'fund' ? '金額' : `${p.qty.toLocaleString()}株・`}約${yenS(p.amt)}・確信度 ${p.conf}（利益の確率ではありません）`,
        impact: p.side === 'buy' ? '現金が減り、その銘柄の保有が増えます' : '保有が減り、現金が増えます',
        choices: [
          { id: 'exec', label: '提案どおり実行する', pros: [p.reasons[0] ?? '分析にもとづく売買'], cons: [p.risks[0] ?? '結果は保証されない'], cost: `約${yenS(p.amt)}` },
          { id: 'defer', label: 'あとで考える', pros: ['自分で調べてから判断できる'], cons: ['期限を過ぎると提案は無効になる'] },
          { id: 'reject', label: '見送る', pros: ['今の保有を変えない'], cons: ['提案の効果は得られない'] },
        ],
        advice: p.risks[0] ? `注意点：${p.risks[0]}` : '提案は過去と現在の公開情報にもとづく見立てです。将来を約束するものではありません',
        go: { path: '/advisor/props', label: '提案の一覧を見る' },
      });
    }
  } catch { /* アドバイザーの計算に失敗しても判断の一覧は出す */ }
  return out;
}

// ============ 選択の処理 ============
function sellFraction(g: Game, frac: number, only?: (c: import('./types').Company) => boolean): number {
  const before = g.s.cash;
  for (const [id, h] of Object.entries(g.s.holdings)) {
    const c = g.company(id);
    if (!c || c.status === 'delisted' || c.pf || !h.shares) continue;
    if (only && !only(c)) continue;
    const q = Math.floor(h.shares * frac);
    if (q > 0) g.marketOrder(id, 'sell', q);
  }
  return g.s.cash - before;
}
function sellUntil(g: Game, need: number): number {
  const before = g.s.cash;
  const list = Object.entries(g.s.holdings).map(([id, h]) => ({ id, h, c: g.company(id) })).filter((x) => x.c && x.c.status !== 'delisted' && !x.c.pf && x.h.shares > 0)
    .sort((a, b) => b.h.shares * b.c!.price - a.h.shares * a.c!.price);
  for (const x of list) {
    const got = g.s.cash - before;
    if (got >= need) break;
    const px = x.c!.price * g.fxOf(x.c!);
    const q = Math.min(x.h.shares, Math.ceil((need - got) * 1.03 / Math.max(1, px)));
    if (q > 0) g.marketOrder(x.id, 'sell', q);
  }
  return g.s.cash - before;
}
function sellFundsUntil(g: Game, need: number): number {
  const before = g.s.cash;
  for (const [id, h] of Object.entries(g.funds.st.hold)) {
    const got = g.s.cash - before;
    if (got >= need) break;
    if (!(h.u > 0)) continue;
    const v = g.funds.holdingValue(id);
    const u = v <= need - got ? h.u : h.u * Math.min(1, (need - got) * 1.02 / v);
    g.funds.sell(id, u);
  }
  return g.s.cash - before;
}

/** 選択を実行する。同じカードを2回選んでも、2回目は見つからないので何もしない */
export function resolveDecision(g: Game, key: string, choice: string, auto = false): Outcome {
  const st = dqOf(g);
  const card = collectDecisions(g).find((x) => x.key === key) ?? (auto ? st.q.find((x) => x.key === key) : undefined);
  if (!card) { st.q = st.q.filter((x) => x.key !== key); return { ok: false, text: 'この案件はすでに対応済みです', tone: 'neu' }; }
  const ch = card.choices.find((x) => x.id === choice);
  if (!auto && ch?.disabled) return { ok: false, text: ch.disabled, tone: 'neg' };
  const [src, a, b] = key.split(':');
  let r: Outcome = { ok: true, text: '', tone: 'neu' };
  const cashBefore = g.s.cash;
  const firmMsg = (f: Firm | undefined, fallback: string): string => f?.news[0]?.t && f.news[0].d === g.day ? f.news[0].t : fallback;

  if (src === 'fd') {
    const f = g.firm.firm(a); const before = f?.news[0];
    if (f) g.firm.resolve(f, Number(b), Number(choice), auto);
    r.text = f && f.news[0] !== before ? f.news[0].t : `「${ch?.label}」を選びました。効果はこの先の業績に表れます`;
  } else if (src === 'ap') {
    const f = g.firm.firm(a);
    const res = f ? g.firm.approve(f, Number(b), choice === 'yes') : { ok: false, error: '会社が見つかりません' };
    r = res.ok ? { ok: true, text: choice === 'yes' ? '承認し、実行しました' : '見送りました', tone: choice === 'yes' ? 'pos' : 'neu' } : { ok: false, text: res.error ?? '実行できませんでした', tone: 'neg' };
  } else if (src === 'of') {
    const o = g.firm.st.offers.find((x) => x.id === Number(a));
    const f = o ? g.firm.firm(o.firm) : undefined;
    if (choice === 'negotiate') {
      const res = g.firm.negotiateOffer(Number(a));
      r = res.ok ? { ok: true, text: res.data?.won ? `交渉がまとまり、提示価格が上がりました。改めて判断してください` : '相手は条件の引き上げに応じず、提案を取り下げました', tone: res.data?.won ? 'pos' : 'neg' } : { ok: false, text: res.error ?? '', tone: 'neg' };
    } else {
      const accept = choice === 'accept';
      const res = g.firm.answerOffer(Number(a), accept, accept ? undefined : (choice as 'buyback' | 'whiteknight' | 'none' | 'decline') === 'decline' ? undefined : choice as 'buyback' | 'whiteknight' | 'none');
      r = res.ok ? { ok: true, text: firmMsg(f, accept ? '提案を受け入れました' : '提案を断りました'), tone: accept ? 'pos' : 'neu' } : { ok: false, text: res.error ?? '実行できませんでした', tone: 'neg' };
    }
  } else if (src === 'dm') {
    const f = g.firm.firm(a); const d = f?.demands.find((x) => x.id === Number(b));
    if (f && d) {
      if (choice === 'ack') { d.ack = true; r.text = `「検討する」と回答しました。期限まであと${Math.max(0, d.due - g.day)}日です`; }
      else if (choice === 'reject') { d.status = 'ignored'; const h = f.holders.find((x) => x.id === d.holder); if (h) h.mood = Math.max(0, h.mood - 12); g.firm.note(f, `株主の要求「${d.text}」を断りました`, 'neg'); r = { ok: true, text: '要求を断りました。株主の満足度が下がっています', tone: 'neg' }; }
      else {
        const m = metrics(f);
        let res: { ok: boolean; error?: string } = { ok: false, error: 'この要求には画面から対応してください' };
        if (d.kind === 'div') res = g.firm.payDividend(f, Math.floor(g.firm.distributable(f) * 0.3));
        else if (d.kind === 'buyback') res = g.firm.buyback(f, Math.floor(g.firm.distributable(f) * 0.3));
        else if (d.kind === 'exit') { const bad = [...f.segs].filter((x) => x.units > 0).sort((x, y) => x.op30 - y.op30)[0]; res = bad ? g.firm.exitSegment(f, bad.id) : { ok: false, error: '撤退できる事業がありません' }; }
        else if (d.kind === 'cost') res = g.firm.layoff(f, 0.1);
        else if (d.kind === 'rd') res = g.firm.setBudgets(f, Math.round(m.rev * 0.03 / 12), f.adBudget);
        if (res.ok) { g.firm.meetDemand(f, d.kind); r = { ok: true, text: firmMsg(f, '要求に応えました'), tone: 'pos' }; }
        else r = { ok: false, text: res.error ?? '実行できませんでした', tone: 'neg' };
      }
    }
  } else if (src === 'co') {
    const id = Number(a);
    const res = choice === 'decline' ? g.career.decline(id) : g.career.accept(id, choice === 'negotiate');
    r = res.ok ? { ok: true, text: choice === 'decline' ? '内定を辞退しました' : `入社しました${(res as { data?: { raise: number } }).data?.raise ? `（交渉で基本給 +${(((res as { data?: { raise: number } }).data!.raise) * 100).toFixed(1)}%）` : choice === 'negotiate' ? '（交渉は不調。提示額で入社）' : ''}`, tone: choice === 'decline' ? 'neu' : 'pos' } : { ok: false, text: res.error ?? '', tone: 'neg' };
  } else if (src === 'ad') {
    const id = Number(a), p = g.advisor.prop(id);
    if (choice === 'exec' && p) { const res = g.advisor.execute(id, p.qty); r = res.ok ? { ok: true, text: `${p.name}を${p.side === 'buy' ? '買いました' : '売りました'}`, tone: 'pos' } : { ok: false, text: res.error ?? '', tone: 'neg' }; }
    else { g.advisor.respond(id, choice === 'defer' ? 'deferred' : 'rejected'); r.text = choice === 'defer' ? '提案を保留しました（アドバイザーの画面から実行できます）' : '提案を見送りました'; }
  } else if (src === 'lf') {
    r = g.life.resolve(Number(a), choice);
    if (!r.ok && !auto) return r;
  } else if (src === 'cr') {
    const c = st.q.find((x) => x.key === key);
    if (!c) return { ok: false, text: 'この案件はすでに対応済みです', tone: 'neu' };
    r = runCrisis(g, c, choice);
    if (!r.ok && !auto) return r; // 実行できなかったときは残して選び直してもらう
    st.q = st.q.filter((x) => x.key !== key);
  }
  const moved = g.s.cash - cashBefore;
  if (moved !== 0 && r.ok && !/円/.test(r.text)) r.text += `（あなたの現金 ${moved > 0 ? '+' : ''}${yenS(moved)}）`;
  st.log.unshift({ d: g.day, title: card.title, choice: (ch?.label ?? choice) + (auto ? '（期限切れ・自動）' : ''), result: r.text });
  if (st.log.length > 60) st.log.length = 60;
  g.afterChange();
  return r;
}

function runCrisis(g: Game, c: Crisis, choice: string): Outcome {
  const s = g.s;
  const ok = (text: string, tone: Outcome['tone'] = 'neu'): Outcome => ({ ok: true, text, tone });
  const ng = (text: string): Outcome => ({ ok: false, text, tone: 'neg' });
  switch (c.kind) {
    case 'rv': case 'rvs': case 'rvjoin': return g.rivals ? g.rivals.runCrisis(c, choice) : ok('確認しました');
    case 'th': return g.th ? g.th.runCrisis(c, choice) : ok('確認しました');
    case 'corp': return g.corp ? g.corp.runCrisis(c, choice) : ok('確認しました');
    case 'fcash': case 'fwarn': {
      const f = g.firm.firm(String(c.data.fid));
      if (!f) return ok('会社はすでにありません');
      const need = Number(c.data.need ?? 0);
      if (choice === 'loan') { const t = loanTerms(f, g.firm.ctx(), g.firm.homeStress(), false); const r = g.firm.borrow(f, Math.round(Math.min(t.cap, need)), false); return r.ok ? ok(`銀行から${yenS(Math.min(t.cap, need))}を借り入れました`, 'pos') : ng(r.error ?? ''); }
      if (choice === 'invest') { const amt = Math.min(Math.floor(s.cash * 0.5), need); const r = g.firm.raise(f, 'player', amt); return r.ok ? ok(`${yenS(amt)}を追加出資しました`, 'pos') : ng(r.error ?? ''); }
      if (choice === 'cut') { const r = g.firm.layoff(f, c.kind === 'fcash' ? 0.15 : 0.1); return r.ok ? ok(f.news[0]?.t ?? '人員を削減しました', 'neg') : ng(r.error ?? ''); }
      if (choice === 'raise') { const o = g.firm.raiseOffer(f, 'public'); const amt = Math.round(Math.min(o.max, f.value * 0.15)); if (!(amt > 0)) return ng('今は増資できません'); const r = g.firm.raise(f, 'public', amt); return r.ok ? ok(`公募増資で${yenS(amt)}を調達しました`, 'pos') : ng(r.error ?? ''); }
      g.firm.note(f, c.kind === 'fcash' ? '資金不足への対応を見送りました' : '上場維持基準への対応を見送りました', 'neg');
      return ok('様子を見ることにしました。状況が悪化したら再度お知らせします', 'neg');
    }
    case 'hbank': {
      const cid = String(c.data.cid), h = s.holdings[cid];
      if (choice === 'sell' && h?.shares) {
        // 出している売り注文を取り消してから、今日売れるだけ売る（全株が売却上限を超えると以前は売れなかった）
        for (const o of s.orders.filter((x) => x.companyId === cid && x.side === 'sell')) g.cancelOrder(o.id, true);
        const qty = hbankSellQty(g, cid);
        if (qty <= 0) return ng('今日の売却上限に達しています。明日もう一度お知らせします');
        const before = s.cash;
        const r = g.marketOrder(cid, 'sell', qty);
        if (!r.ok) return ng(r.error ?? '');
        const rest = s.holdings[cid]?.shares ?? 0;
        return ok(rest > 0 ? `${qty.toLocaleString()}株を売却し、${yenS(s.cash - before)}を回収しました。残り${rest.toLocaleString()}株は明日以降にもう一度お知らせします` : `全株を売却し、${yenS(s.cash - before)}を回収しました`, 'neu');
      }
      const co = g.company(cid);
      dqOf(g).cool[`hbankHold:${cid}`] = (co?.action?.endDay ?? g.day) + 1;
      return ok('保有を続けます。上場廃止の時点で価値がなくなる見込みです', 'neg');
    }
    case 'pdrop': case 'world': {
      if (choice === 'trim') { const got = sellFraction(g, 0.3); return ok(`株式の3割を売却し、${yenS(got)}を現金にしました`); }
      if (choice === 'buy') { const amt = Math.floor(s.cash * 0.3); const r = g.funds.buy('gac', amt); return r.ok ? ok(`全世界株式インデックスを${yenS(amt)}分買いました`, 'pos') : ng(r.error ?? ''); }
      return ok('保有を続けます。回復を待つ判断です');
    }
    case 'geo': {
      if (choice === 'trim') { const isos = new Set(String(c.data.iso ?? '').split(',')); const got = sellFraction(g, 0.3, (co) => isos.has(isoOfCompany(co as never))); return got > 0 ? ok(`当事国の株式の3割を売却し、${yenS(got)}を現金にしました`) : ng('売却できる株式がありませんでした'); }
      return ok('保有を続けます。経過は世界情勢の画面で確認できます');
    }
    case 'bankrisk': {
      const bk = g.bank, id = String(c.data.bank);
      if (choice === 'wait') return ok('様子を見ます。状況が悪くなったら、またお知らせします', 'neg');
      const safe = bankSafe(g, id);
      let moved = 0;
      const over = choice === 'moveOver';
      let yenNow = bk.yenAt(id);
      for (const dep of [...bk.st.dep.filter((x) => x.bank === id)]) {
        if (over && !dep.ccy && yenNow <= 10_000_000) continue;
        if (over && !dep.ccy && dep.kind === 'time' && yenNow - dep.bal < 10_000_000) continue;
        const amt = over && !dep.ccy && dep.kind === 'ordinary' ? Math.min(dep.bal, yenNow - 10_000_000) : undefined;
        const r = bk.withdraw(dep.id, amt);
        if (r.ok) { moved += r.yen; if (!dep.ccy) yenNow -= amt ?? dep.bal; }
      }
      if (safe && moved >= 10_000) bk.depositOrdinary(safe.id, Math.min(moved, s.cash));
      return ok(moved > 0 ? `${yenS(moved)}を${safe ? `${safe.name}の普通預金に移しました` : '引き出しました'}` : '移せる預金がありませんでした');
    }
    case 'bankfail': return ok('確認しました');
    case 'vcipo': case 'vcexit': case 'vcbig': case 'vcwarn': return ok('確認しました');
    case 'vcround': {
      const v = g.vc.co(String(c.data.vid));
      if (!v?.r) return ok('募集は終わっています');
      if (choice === 'skip') return ok('今回の追加出資は見送りました');
      const a = g.vc.allocation(v, 'me');
      const amt = choice === 'prorata' ? Math.max(a.min, a.prorata) : 0;
      const r = g.vc.invest(v.id, Math.min(amt, a.left, Math.floor(s.cash / 1e4) * 1e4));
      return r.ok ? ok(`${v.n}に${yenS(r.amt)}を追加出資しました（締め切りで株数が決まります）`, 'pos') : ng(r.error);
    }
    case 'vcbb': {
      const vid = String(c.data.vid);
      if (choice === 'accept') { const r = g.vc.acceptBuyback(vid); return r.ok ? ok(`買い戻しに応じ、${yenS(r.got)}を受け取りました`, 'pos') : ng(r.error); }
      g.vc.declineBuyback(vid);
      return ok('保有を続けます');
    }
    case 'bankdef': {
      const loans = g.bank.st.loans.filter((l) => l.defaulted !== undefined);
      if (choice === 'sellStock') { const need = loans.reduce((a, l) => a + l.bal, 0); sellUntil(g, need); }
      if (choice === 'pay' || choice === 'sellStock') {
        let paid = 0;
        for (const l of loans) { const q = g.bank.payoffQuote(l.id); if (q && q.total <= s.cash && g.bank.payoff(l.id).ok) paid += q.total; }
        return paid > 0 ? ok(`${yenS(paid)}を返済しました`, 'pos') : ng('現金が足りず返済できませんでした');
      }
      return ok('毎月、払える分が回収されます', 'neg');
    }
    case 'cashneed': {
      const need = Number(c.data.need);
      if (choice === 'sellStock') { const got = sellUntil(g, need); return ok(`株式を売却して${yenS(got)}を用意しました`); }
      if (choice === 'sellFund') { const got = sellFundsUntil(g, need); return ok(`投資信託を解約して${yenS(got)}を用意しました`); }
      return ok('様子を見ます。入金があれば自動で支払われます', 'neg');
    }
    case 'promo': {
      if (choice === 'accept') return g.career.applyPromotion() ? ok(`${c.data.rank}に昇進しました`, 'pos') : ng('昇進できませんでした（勤務先が変わった可能性があります）');
      g.career.declinePromotion();
      return ok('今の役職を続けることにしました');
    }
    case 'layoff': {
      if (choice === 'free') { g.career.goFreelance(); return ok('フリーランスとして独立しました', 'pos'); }
      if (choice === 'rest') { g.career.restBreak(); return ok('しばらく休むことにしました。ストレスが下がりました', 'pos'); }
      return ok('再就職を目指します。求人を探しましょう');
    }
    case 'indep': {
      if (choice === 'free') { g.career.goFreelance(); return ok('退職してフリーランスとして独立しました', 'pos'); }
      if (choice === 'found') return ok('会社の設立画面で、業種と資金を決めましょう');
      return ok('今の仕事を続けます');
    }
  }
  return ok('');
}

/** v27：預金を移す先（同じ国の健全な銀行のうち、円の預金が少なく健全度の高い銀行） */
function bankSafe(g: Game, not: string) {
  return g.bank.open().filter((b) => b.id !== not && b.cty === 'mizuho' && b.status === 'ok' && g.bank.offers(b.id, 'ordinary')).sort((a, b) => (g.bank.yenAt(a.id) - g.bank.yenAt(b.id)) / 1e7 + (b.health - a.health))[0];
}
/** v27：取引のある銀行の経営不安（銀行の処理から呼ぶ） */
export function noticeBankRisk(g: Game, b: { id: string; name: string; status: string }, mine: number): void {
  push(g, {
    kind: 'bankrisk', cat: 'invest', sev: 'major', icon: 'landmark', title: `${b.name}の経営に不安（${b.status === 'run' ? '取り付け騒ぎ' : '経営不安'}）`,
    why: `取引のある${b.name}の自己資本が不足し、破綻のおそれが出ています`,
    now: `あなたの預金 約${yenS(mine)}`,
    impact: '破綻すると、円の預金は1,000万円まで保護されますが、超えた分と外貨預金は一部しか戻りません',
    choices: [], advice: '', data: { bank: b.id }, until: g.day + 10, dflt: 'wait',
  }, `bankrisk:${b.id}`, 60);
}
export function noticeBankFail(g: Game, b: { id: string; name: string }, acq: { name: string }, insured: number, paid: number, lost: number): void {
  push(g, {
    kind: 'bankfail', cat: 'invest', sev: 'major', icon: 'landmark', title: `${b.name}が経営破綻しました`, force: true,
    why: `${b.name}は自己資本が不足して破綻し、${acq.name}が預金と貸出を引き継ぎました`,
    now: `保護された預金 ${yenS(insured)}（${acq.name}へ）・支払われた額 ${yenS(paid)}・失った額 ${yenS(lost)}`,
    impact: lost > 0 ? '保護の上限を超えた預金・外貨預金の一部を失いました。ローンは引き継ぎ先に移り、条件は変わりません' : '預金はすべて保護されました。ローンは引き継ぎ先に移り、条件は変わりません',
    choices: [], advice: '', data: { bank: b.id, lost: Math.round(lost) }, until: g.day + 10, dflt: 'ok',
  }, `bankfail:${b.id}`, 1);
}
export function noticeBankDefault(g: Game, loan: string, bank: string, rest: number): void {
  push(g, {
    kind: 'bankdef', cat: 'invest', sev: 'major', icon: 'alert', title: `${loan}が債務不履行になりました`, force: true,
    why: `3か月続けて返済が遅れたため、${bank}は残りの全額の返済を求めています`,
    now: `残り ${yenS(rest)}（遅延損害金 年14.6%）・現金 ${yenS(g.s.cash)}`,
    impact: '信用スコアが大きく下がり、数年は新しい借入が難しくなります。借金は消えません',
    choices: [], advice: '', data: { rest: Math.round(rest) }, until: g.day + 10, dflt: 'wait',
  }, `bankdef:${g.day}`, 1);
}
/** キャリアの打診・通知を判断カードにする（Game がキャリアの窓口から呼ぶ） */
export function askPromotion(g: Game, rank: string, pay: number): void {
  push(g, {
    kind: 'promo', cat: 'career', sev: 'major', icon: 'award', title: `${rank}への昇進の打診`,
    why: `${g.career.st.job?.name ?? '勤務先'}で評価が認められ、昇進を打診されました`,
    now: `今の月給 ${yenS(g.career.monthlyPay())} → 昇進後 ${yenS(pay)}`,
    impact: '昇進すると給与が上がりますが、責任と負担も増えます',
    choices: [], advice: '', data: { rank, pay }, until: g.day + 10, dflt: 'accept',
  }, `promo:${g.day}:${rank}`, 1);
}
export function noticeLayoff(g: Game, company: string): void {
  push(g, {
    kind: 'layoff', cat: 'career', sev: 'major', icon: 'briefcase', title: `${company}から解雇（人員削減）の通知`,
    why: `${company}の業績悪化による人員削減の対象になりました`,
    now: `退職金と失業手当が支払われます・現金 ${yenS(g.s.cash)}`,
    impact: '給与収入がなくなります。次の過ごし方を選んでください',
    choices: [], advice: '', data: { company }, until: g.day + 10, dflt: 'search',
  }, `layoff:${g.day}:${company}`, 1);
}

/** 経営段階の名前（UI 用） */
export const stageName = (i: number) => STAGE_NAME[i] ?? '';

// ---------------------------------------------------------------- v29：ベンチャー投資
/** ベンチャー投資の出来事を判断カードにする（上場・買収などは画面の中央に出して時間を止める） */
export function noticeVc(g: Game, kind: 'ipo' | 'exit' | 'round' | 'bb' | 'warn' | 'big', v: import('./vc/types').Venture, data: Record<string, number | string>): void {
  const vcName = g.vc.stageName(v.st);
  const base = { cat: 'invest' as DCat, choices: [], advice: '', until: g.day + 10 };
  if (kind === 'ipo') {
    const val = Number(data.val), cost = Number(data.cost), m = cost > 0 ? val / cost : 0;
    push(g, { ...base, kind: 'vcipo', sev: 'major', icon: 'rocket', title: m >= 200 ? `歴史的な成功：${v.n}が上場（投資額の${Math.round(m)}倍）` : `${v.n}が株式市場に上場しました`,
      why: `${v.n}（${g.vc.countryName(v.iso)}・${vcName}）が上場の審査を通り、公開市場で取引が始まりました`,
      now: `保有株 ${Number(data.sh).toLocaleString()}株・公募価格での評価 ${yenS(val)}（投資額 ${yenS(cost)}・${m.toFixed(1)}倍）`,
      impact: `未上場株は上場株として保有株に引き継がれました。${90}日間のロックアップの後に売れます。保有を続けることもできます`,
      data: { vid: v.id, cid: String(data.cid), m: Math.round(m * 100) / 100 }, dflt: 'ok' }, `vcipo:${v.id}`, 1);
  } else if (kind === 'exit') {
    const got = Number(data.got), cost = Number(data.cost), k = String(data.k), m = cost > 0 ? got / cost : 0;
    const good = k === 'acq' && m >= 1;
    if (!good && cost < Math.max(500e4, g.totalAssets() * 0.02) && !(k === 'acq' && m >= 3)) { g.emit({ type: 'notice', text: `${v.n}：${k === 'acq' ? '買収' : k === 'liq' ? '清算' : '経営破綻'}。受取 ${yenS(got)}（投資額 ${yenS(cost)}）`, tone: good ? 'gold' : 'neg' }); return; }
    push(g, { ...base, kind: 'vcexit', sev: 'major', icon: k === 'acq' ? 'coins' : 'alert',
      title: k === 'acq' ? (m >= 50 ? `大成功：${v.n}が買収され投資額の${Math.round(m)}倍に` : `${v.n}が${v.exit?.by ?? '大手企業'}に買収されました`) : k === 'liq' ? `${v.n}が会社を清算しました` : `${v.n}が経営破綻しました`,
      why: k === 'acq' ? `${v.exit?.by ?? '大手企業'}が${v.n}を推定評価額 ${yenS(v.exit?.val ?? 0)}で買収しました` : k === 'liq' ? '成長が止まり、資金が残っているうちに会社を解散しました' : '資金が尽き、追加の資金調達もできませんでした',
      now: `受け取った額 ${yenS(got)}（投資額 ${yenS(cost)}・${m.toFixed(2)}倍）`,
      impact: k === 'dead' ? '株式は無価値になりました。損失は株式の譲渡益と通算されます' : '代金は現金で受け取りました。利益には株式と同じ税金がかかります',
      data: { vid: v.id, m: Math.round(m * 100) / 100, k }, dflt: 'ok' }, `vcexit:${v.id}`, 1);
  } else if (kind === 'round') {
    if (!v.r) return;
    push(g, { ...base, kind: 'vcround', sev: 'important', icon: 'coins', title: `${v.n}の追加出資の機会（${g.vc.stageName(v.r.st)}）`,
      why: `保有中の${v.n}が${v.r.kind === 'down' ? '前回より低い評価額で' : ''}資金調達を始めました。既存の株主は持株比率を保つ分まで優先して出資できます`,
      now: `投資前評価額 ${yenS(v.r.pre)}（前回の投資後 ${yenS(v.post)}）・調達額 ${yenS(v.r.amt)}・持分を保つ額 ${yenS(Number(data.prorata))}`,
      impact: '出資しないと新株の発行で持株比率が下がります（株式の価値の総額は変わりません）',
      data: { vid: v.id }, until: v.r.close, dflt: 'skip' }, `vcround:${v.id}:${v.r.open}`, 1);
  } else if (kind === 'bb') {
    push(g, { ...base, kind: 'vcbb', sev: 'important', icon: 'coins', title: `${v.n}から株の買い戻しの提案`,
      why: `資金に余裕のある${v.n}が、初期の株主から株を買い戻したいと提案しています`,
      now: `受け取る額 ${yenS(Number(data.got))}（投資額 ${yenS(Number(data.cost))}）`,
      impact: '応じると保有はなくなり、利益が確定します。上場などでさらに増える可能性は手放します',
      data: { vid: v.id }, until: v.bb?.until ?? g.day + 20, dflt: 'decline' }, `vcbb:${v.id}`, 60);
  } else if (kind === 'warn') {
    push(g, { ...base, kind: 'vcwarn', sev: 'important', icon: 'alert', title: `保有中の${v.n}：${String(data.why)}`,
      why: `${v.n}（${vcName}）で悪い出来事がありました`,
      now: `推定評価額 ${yenS(v.mark)}・調達の失敗 ${v.fail}回`,
      impact: '資金が尽きると経営破綻し、株式が無価値になるおそれがあります。シリーズA以降ならセカンダリー市場で割り引いて売れます',
      data: { vid: v.id, w: String(data.why) }, dflt: 'ok' }, `vcwarn:${v.id}`, 40);
  } else if (kind === 'big') {
    const k = String(data.k);
    push(g, { ...base, cat: 'world', kind: 'vcbig', sev: 'major', icon: 'rocket', title: k === 'ipo' ? `大型上場：${v.n}（${yenS(Number(data.val))}）` : `大型買収：${v.exit?.by ?? '大手企業'}が${v.n}を${yenS(Number(data.val))}で買収`,
      why: `${g.vc.countryName(v.iso)}の${v.n}が${k === 'ipo' ? '上場しました' : '買収されました'}。ベンチャー投資の世界で注目の出来事です`,
      now: `初期の投資家の価値はおよそ${Math.round(v.exit && v.rounds[0] ? v.exit.pps / v.rounds[0].pps : 0)}倍`,
      impact: '同じ業界のベンチャー企業の評価額と資金調達が上向きやすくなります（業界の勢い）',
      data: { vid: v.id }, dflt: 'ok' }, `vcbig:${v.id}`, 1);
  }
}
function vcCardOf(g: Game, c: Crisis, d: Decision): Decision | null {
  const vid = String(c.data.vid);
  const v = g.vc?.co(vid);
  const see = { id: 'see', label: '会社の詳細を見る', pros: ['これまでの経緯と評価額を確かめられる'], cons: [], go: `/venture/c/${vid}` };
  const ok = { id: 'ok', label: '内容を確認した', pros: [], cons: [] };
  d.go = { path: `/venture/c/${vid}`, label: '会社の詳細を見る' };
  if (c.kind === 'vcipo') {
    d.choices = [ok, { id: 'pf', label: '保有株を見る', pros: ['上場後の値動きを確かめられる'], cons: [], go: `/stock/${String(c.data.cid)}` }];
    d.advice = '上場直後は値動きが大きくなりがちです。ロックアップの後に一部を売って元本を回収し、残りを持ち続ける方法もあります（先のことは誰にも分かりません）';
    return d;
  }
  if (c.kind === 'vcexit') { d.choices = [ok, { ...see, go: '/venture/history', label: '投資の成績を見る' }]; d.advice = Number(c.data.m) >= 1 ? 'ベンチャー投資は少数の成功が全体の成績を決めます。回収した資金の一部を次の有望な会社に分けて投資しましょう' : 'ベンチャー投資では多くの会社が失敗します。1社に集中せず、資産の一部を多くの会社に分けるのが基本です'; return d; }
  if (c.kind === 'vcbig' || c.kind === 'vcwarn') {
    d.choices = [ok, see];
    d.advice = c.kind === 'vcbig' ? '話題の業界は評価額が高くなりやすく、割高な価格で投資してしまう危険もあります' : '悪い出来事が続く会社は資金調達が難しくなります。追加の出資は慎重に判断しましょう';
    return d;
  }
  if (c.kind === 'vcround') {
    if (!v?.r || g.day >= v.r.close) return null;
    const a = g.vc.allocation(v, 'me');
    const amt = Math.max(a.min, a.prorata);
    d.choices = [
      { id: 'prorata', label: '持株比率を保つ分だけ出資する', pros: ['持株比率が下がらない', '成功したときの取り分を保てる'], cons: ['現金が減る・未上場株は自由に売れない'], cost: `約${yenS(amt)}`, disabled: amt <= 0 ? '出資できる額がありません' : amt > g.s.cash ? `現金が足りません（現金 ${yenS(g.s.cash)}）` : amt > a.left ? '割当の上限を超えます' : undefined },
      { id: 'see', label: '詳しく見て金額を決める', pros: ['評価額・推定の資金・調査の結果を確かめてから決められる'], cons: [], go: `/venture/c/${vid}` },
      { id: 'skip', label: '今回は見送る', pros: ['現金を残せる'], cons: ['新株の発行で持株比率が下がる'] },
    ];
    d.advice = v.r.kind === 'down' ? '評価額を下げての調達は事業が計画どおりに進んでいない合図です。追加の出資は慎重に' : '順調な会社への追加出資は持分を保つ方法です。ただし評価額が上がった分、倍率は小さくなります';
    return d;
  }
  if (c.kind === 'vcbb') {
    if (!v?.bb || g.day > v.bb.until) return null;
    d.choices = [
      { id: 'accept', label: '買い戻しに応じる', pros: ['すぐに現金で受け取れる', '未上場株のリスクがなくなる'], cons: ['その後の成長の利益は得られない'] },
      { id: 'decline', label: '保有を続ける', pros: ['上場・買収でさらに増える可能性を残せる'], cons: ['失敗すると価値が下がる'] },
    ];
    d.advice = '投資額の何倍になっているか、資産全体に占める割合が大きすぎないかで判断しましょう';
    return d;
  }
  return d;
}
