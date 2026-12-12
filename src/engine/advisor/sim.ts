// パーソナルアドバイザー：契約・相談・自動通知・目標・履歴。
// 助言は支援であり、株の売買・転職・契約などを勝手に実行しない。ゲームの乱数は使わず、公開されている数字だけを読む。
import type { Game } from '../game';
import type { ExtHost, Extension } from '../ext';
import type { CalEvent } from '../calendar';
import { JOB_MAP } from '../career/jobs';
import type { AdvGoal, AdvNotice, AdvisorState, Answer, Finding, GoalKind, NoticeKind, PersonaId, TierId } from './types';
import { GOAL_KINDS, PERSONA_MAP, TIER_MAP, tierRank } from './defs';
import { bankRisk, findings, health, man, months, pc, prioritize, spc, type BankRisk, type Health } from './analyze';
import { takeSnap, type Snap } from './snapshot';
import { classify, findLco, type IntentId } from './intent';
import { ACTIONS_BY_RANK, answer, makeCtx } from './answer';
import { goalStatus, type GoalStatus } from './project';
import type { PropStatus, Proposal, TradeState } from './types';
import { PROP_KIND } from './defs';
import { OPEN_BY_RANK, draft, execute, isOpen, newTradeState, onExDiv, onSell, onSplit, perfOf, preview, record, recordChat, stepProps, type Perf, type Preview } from './trade';
import { UNLOCKS } from '../firm/industries';
import { chatReply } from './chat/reply';
import type { ChatReply, ChatReq } from './chat/types';

export type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const ok = <T extends object>(x?: T) => ({ ok: true, ...(x ?? {}) }) as { ok: true } & T;
const ng = (error: string): { ok: false; error: string } => ({ ok: false, error });
const DAYS_MONTH = 20;
import { PERSONAS, AI_ADVISOR } from './defs';
const PERSONAS_IDS = PERSONAS.map((p) => p.id);
export const MAX_NOTICES = 60, MAX_LOG = 60, MAX_GOALS = 8;
/** 無料でも届く通知（基本的なリスクの警告と自分で設定したもの） */
const FREE_NOTICES: NoticeKind[] = ['bankrupt', 'cash', 'casino', 'jobloss', 'goal', 'contract', 'holdfall', 'firm', 'debt', 'divpay', 'unlock', 'road'];

export const newAdvisorState = (day: number): AdvisorState => ({
  v: 1, tier: 'free', persona: 'balance', hired: day, paidUntil: 0, lastDay: day, seq: 0, notices: [], notifyOn: true, mute: {}, marks: {}, goals: [], log: [], fees: 0, prev: {}, nextId: 1,
});

export interface Overview { sn: Snap; health: Health; risk: BankRisk; all: Finding[]; top: Finding[]; hidden: number; today: string }

export class AdvisorSim implements Extension {
  private cache: { key: string; v: Overview } | null = null;
  constructor(readonly g: Game, readonly h: ExtHost) {
    // 旧セーブには新しい項目だけを追加する（既存のデータは変えない）
    const st = (h.s.advisor ??= newAdvisorState(h.day));
    st.notices ??= []; st.mute ??= {}; st.marks ??= {}; st.goals ??= []; st.log ??= []; st.prev ??= {}; st.nextId ??= 1; st.seq ??= 0; st.fees ??= 0;
    if (!TIER_MAP[st.tier]) st.tier = 'free';
    if (!PERSONA_MAP[st.persona]) st.persona = 'balance';
    st.tp ??= newTradeState(); // v17：売買提案（旧セーブには空の記録を追加）
    // v18：自動運用は項目がなければオフ（旧セーブで勝手に売買を始めない）
  }
  get tp(): TradeState { return (this.st.tp ??= newTradeState()); }
  get st(): AdvisorState { return this.h.s.advisor!; }
  get day() { return this.h.day; }
  /** 実際に使える機能のランク。AIアドバイザーが担当のあいだは、契約ランクに関係なく最上位（専属プライベート）と同じ（v26.4.5） */
  get tierEff(): TierId { return this.st.ai?.on ? 'private' : this.st.tier; }
  get rank() { return tierRank(this.tierEff); }

  /** 月額の契約料（賃金の水準に連動。100円単位） */
  monthlyFee(t: TierId = this.st.tier): number { return Math.round(TIER_MAP[t].fee * this.g.career.wageIdx() / 100) * 100; }

  // ===== 契約 =====
  /** 契約ランクを変える。上げるときは新しいランクの1か月分をその場で支払う。下げるときは支払い済みの期間が終わるまで料金はかからない */
  hire(t: TierId): Result {
    const st = this.st;
    if (!TIER_MAP[t]) return ng('契約ランクが見つかりません');
    if (t === st.tier) return ng('すでにこのランクで契約しています');
    const up = tierRank(t) > tierRank(st.tier);
    if (up) {
      const fee = this.monthlyFee(t);
      if (!this.h.pay(fee, 'advisor', `${TIER_MAP[t].name}の契約料`)) return ng(`現金が足りません（契約料 ${fee.toLocaleString('ja-JP')}円）`);
      st.fees += fee;
      st.paidUntil = this.day + DAYS_MONTH;
    } else if (t === 'free') st.paidUntil = 0;
    st.tier = t; st.hired = this.day;
    this.cache = null;
    this.h.changed();
    return ok();
  }
  setPersona(id: PersonaId): Result {
    if (!PERSONA_MAP[id]) return ng('アドバイザーが見つかりません');
    // 人の担当を選んだら、AIの担当は終わる（支払い済みの期間は残るので、期間内に戻せば追加の支払いはない）
    if (this.st.ai?.on) this.st.ai.on = false;
    this.st.persona = id; this.st.ctx = undefined; this.cache = null;
    this.h.changed();
    return ok();
  }
  // ===== AIアドバイザー（担当のAI枠・v26.4.4） =====
  /** AIが担当か */
  get aiOn(): boolean { return !!this.st.ai?.on; }
  /** AIアドバイザーの月額（賃金の水準に連動。100円単位） */
  aiFee(): number { return Math.round(AI_ADVISOR.fee * this.g.career.wageIdx() / 100) * 100; }
  /** AIを担当にする。支払い済みの期間がなければ1か月分をその場で払う */
  hireAi(): Result {
    const st = this.st;
    if (st.ai?.on) return ng('すでにAIアドバイザーが担当です');
    const paid = !!st.ai && this.day < st.ai.paidUntil;
    let paidUntil = st.ai?.paidUntil ?? 0;
    if (!paid) {
      const fee = this.aiFee();
      if (!this.h.pay(fee, 'advisor', `${AI_ADVISOR.name}の契約料`)) return ng(`現金が足りません（契約料 ${fee.toLocaleString('ja-JP')}円）`);
      st.fees += fee;
      paidUntil = this.day + DAYS_MONTH;
    }
    const basis = st.ai?.basis && PERSONA_MAP[st.ai.basis] ? st.ai.basis : AI_ADVISOR.basis;
    st.ai = { on: true, paidUntil, since: this.day, prev: st.persona, basis };
    st.persona = basis; st.ctx = undefined;
    this.cache = null;
    this.h.changed();
    return ok();
  }
  /** AIが担当のあいだ使う分析の方針（10人のどの考え方で優先順位・提案を決めるか）。無料で変えられる */
  setAiBasis(id: PersonaId): Result {
    const st = this.st;
    if (!PERSONA_MAP[id]) return ng('その方針はありません');
    if (!st.ai) return ng('AIアドバイザーと契約していません');
    st.ai.basis = id;
    if (st.ai.on) { st.persona = id; st.ctx = undefined; this.cache = null; }
    this.h.changed();
    return ok();
  }
  /** AIの担当をやめて、契約前の担当に戻す（支払い済みの期間の返金はない） */
  endAi(): Result {
    const st = this.st;
    if (!st.ai?.on) return ng('AIアドバイザーは担当ではありません');
    st.ai.on = false;
    st.persona = PERSONA_MAP[st.ai.prev] ? st.ai.prev : 'balance'; st.ctx = undefined;
    this.cache = null;
    this.h.changed();
    return ok();
  }
  private renewAi(day: number) {
    const ai = this.st.ai;
    if (!ai?.on || day < ai.paidUntil) return;
    const fee = this.aiFee();
    if (this.h.pay(fee, 'advisor', `${AI_ADVISOR.name}の契約料`)) { this.st.fees += fee; ai.paidUntil = day + DAYS_MONTH; return; }
    this.endAi();
    this.push('contract', 2, 'AIアドバイザーの契約を終えました', `現金が足りず、${AI_ADVISOR.name}の契約料（${fee.toLocaleString('ja-JP')}円）を支払えませんでした。担当は契約前のアドバイザーに戻しました。`, '/advisor/contract', 'contract-ai', 1, true);
  }

  /** 契約料の更新（月に1回）。払えないときは無料に戻す */
  private renew(day: number) {
    const st = this.st;
    if (st.tier === 'free' || day < st.paidUntil) return;
    const fee = this.monthlyFee();
    if (this.h.pay(fee, 'advisor', `${TIER_MAP[st.tier].name}の契約料`)) { st.fees += fee; st.paidUntil = day + DAYS_MONTH; }
    else {
      const was = TIER_MAP[st.tier].name;
      st.tier = 'free'; st.paidUntil = 0;
      this.push('contract', 2, '契約を無料アドバイザーに戻しました', `現金が足りず、${was}の契約料（${fee.toLocaleString('ja-JP')}円）を支払えませんでした。基本的な警告は引き続きお届けします。`, '/advisor/contract', 'contract', 1, true);
    }
  }

  // ===== 相談 =====
  overview(): Overview {
    const s = this.h.s, st = this.st;
    const key = `${s.tick}:${s.nextId}:${Math.round(s.cash)}:${this.tierEff}:${st.persona}:${st.goals.length}`;
    if (this.cache?.key === key) return this.cache.v;
    const sn = takeSnap(this.g);
    const all = prioritize(findings(sn), st.persona);
    const n = ACTIONS_BY_RANK[this.rank];
    const top = all.slice(0, n);
    const v: Overview = { sn, health: health(sn), risk: bankRisk(sn), all, top, hidden: Math.max(0, all.length - n), today: top[0] ? `${top[0].title}。${top[0].fix}` : '大きな問題はありません。今の形を続け、月に一度だけ点検しましょう。' };
    this.cache = { key, v };
    return v;
  }
  /** 質問に答える（状態は相談の記録と文脈だけが変わる。売買・契約などは一切実行しない） */
  ask(q: string, persona?: PersonaId): Answer {
    const st = this.st;
    const text = q.trim().slice(0, 200);
    let p = classify(text, this.h.s.companies, st.ctx);
    // v20：標準銘柄（詳しい銘柄になっていない約570社）の名前・ティッカーなら、その銘柄の分析
    if (p.intent === 'lstock' && p.cid?.startsWith('L')) p = { ...p, li: Number(p.cid.slice(1)) };
    else if (!p.cid) {
      const li = findLco(text, this.h.s.lco);
      if (li !== undefined && (p.intent === 'unknown' || p.intent === 'greet' || p.intent === 'picks' || p.score <= 3)) p = { intent: 'lstock', score: 5, li, cid: `L${li}` };
    }
    const who = persona ?? st.persona;
    const a = answer(makeCtx(this.g, who, this.tierEff, st.seq, p));
    st.seq++;
    if (p.intent !== 'unknown' && p.intent !== 'greet' && p.intent !== 'help') st.ctx = { intent: p.intent, cid: p.cid };
    st.log.unshift({ d: this.day, q: text, intent: p.intent, persona: who, head: a.head });
    if (st.log.length > MAX_LOG) st.log.length = MAX_LOG;
    this.h.changed();
    return a;
  }
  /** v25：常駐チャットの質問に答える（内蔵型）。資産・株価・乱数は変えない。変わるのは相談の記録と、勧めた売買を追跡する提案の記録だけ */
  chat(req: ChatReq): ChatReply {
    const st = this.st;
    const text = req.text.trim().slice(0, 300);
    const r = chatReply(this.g, { ...req, text });
    st.seq++;
    st.log.unshift({ d: this.day, q: text.slice(0, 200), intent: 'chat', persona: st.persona, head: r.blocks[0]?.t === 'text' ? r.blocks[0].text.slice(0, 120) : '' });
    if (st.log.length > MAX_LOG) st.log.length = MAX_LOG;
    this.h.changed();
    return r;
  }
  /** 指定した意図の回答（おすすめ質問のボタン・画面の部品用。記録には残さない） */
  peek(intent: IntentId, persona?: PersonaId): Answer {
    return answer(makeCtx(this.g, persona ?? this.st.persona, this.tierEff, this.st.seq, { intent, score: 9 }));
  }

  // ===== 目標 =====
  addGoal(kind: GoalKind, value = 0, target?: string): Result {
    const st = this.st;
    if (!GOAL_KINDS.some((k) => k.id === kind)) return ng('目標の種類が見つかりません');
    if (st.goals.length >= MAX_GOALS) return ng(`目標は${MAX_GOALS}件までです`);
    if ((kind === 'assets' || kind === 'divMonth' || kind === 'salary') && !(value >= 1000 && value <= 1e13)) return ng('目標額は1,000円以上で入力してください');
    if (kind === 'job' && !JOB_MAP[target ?? '']) return ng('職業を選んでください');
    if (st.goals.some((x) => x.kind === kind && x.value === value && x.target === target)) return ng('同じ目標がすでにあります');
    const sn = this.overview().sn;
    const base = kind === 'assets' ? sn.total : kind === 'divMonth' || kind === 'divLife' ? sn.div.monthly : kind === 'salary' ? sn.job?.pay ?? 0 : kind === 'debtFree' ? sn.debt : 0;
    st.goals.push({ id: st.nextId++, kind, value: Math.round(value), target, set: this.day, base });
    this.cache = null;
    this.h.changed();
    return ok();
  }
  removeGoal(id: number): Result { this.st.goals = this.st.goals.filter((x) => x.id !== id); this.cache = null; this.h.changed(); return ok(); }
  goalStatus(goal: AdvGoal): GoalStatus { return goalStatus(this.g, this.overview().sn, goal); }

  // ===== 通知 =====
  unread(): number { return this.st.notices.reduce((a, n) => a + (n.read ? 0 : 1), 0); }
  markRead(id?: number) { for (const n of this.st.notices) if (id === undefined || n.id === id) n.read = true; this.h.changed(); }
  clearNotices() { this.st.notices = []; this.h.changed(); }
  setNotify(on: boolean) { this.st.notifyOn = on; this.h.changed(); }
  setFreq(f: 'low' | 'normal' | 'high') { this.st.freq = f; this.h.changed(); }
  setMute(kind: NoticeKind, muted: boolean) { if (muted) this.st.mute[kind] = true; else delete this.st.mute[kind]; this.h.changed(); }
  private allowed(kind: NoticeKind) { return this.st.notifyOn && !this.st.mute[kind] && (this.rank >= 1 || FREE_NOTICES.includes(kind)); }
  /** 通知を出す。同じキーは cd 日のあいだ繰り返さない */
  private push(kind: NoticeKind, sev: 1 | 2 | 3, title: string, body: string, route: string | undefined, key: string, cd: number, force = false): boolean {
    const st = this.st, d = this.day;
    if (!force && !this.allowed(kind)) return false;
    // v25：頻度の設定。少なめ＝重要なものだけ・同じ通知の間隔を2倍に、多め＝間隔を半分に
    const fq = st.freq ?? 'normal';
    if (!force && fq === 'low' && sev < 3) return false;
    if (!force) cd = fq === 'low' ? cd * 2 : fq === 'high' ? Math.ceil(cd / 2) : cd;
    if (st.marks[key] !== undefined && d - st.marks[key] < cd) return false;
    st.marks[key] = d;
    st.notices.unshift({ id: st.nextId++, d, kind, sev, title, body, route });
    if (st.notices.length > MAX_NOTICES) st.notices.length = MAX_NOTICES;
    if (sev >= 2) this.h.notify(`アドバイザー：${title}`, sev === 3 ? 'neg' : 'neu');
    return true;
  }
  private scan(day: number) {
    const st = this.st, g = this.g, s = this.h.s;
    const sn = takeSnap(g);
    const risk = bankRisk(sn);
    const prev = st.prev, first = prev.cycle === undefined;
    const base = sn.stock + sn.fund;
    if (risk.level === 2) this.push('bankrupt', 3, '破産のおそれが高まっています', `${risk.reasons[0]}。娯楽への支出を止め、収入の確保を最優先にしてください。`, '/advisor', 'bankrupt', 20);
    else if (sn.fundMonths !== null && sn.fundMonths < 3 && sn.total > 0 && sn.expense.livingRef > 0 && (sn.invested > 0 || sn.saving < 0)) this.push('cash', sn.fundMonths < 1 ? 3 : 2, '生活資金が少なくなっています', `現金 ${man(sn.cash)} は支出の約${months(sn.fundMonths)}分です。目安は3〜6か月分。${sn.invested > 0 ? '新しい投資を控えて現金を厚くしてください。' : '収支の赤字を先に止めてください。'}`, '/advisor', 'cash', 40);
    if (sn.idx.d1 !== null && sn.idx.d1 <= -0.04 || sn.idx.d5 !== null && sn.idx.d5 <= -0.09) {
      const x = sn.idx.d1 !== null && sn.idx.d1 <= -0.04 ? sn.idx.d1 : sn.idx.d5!;
      this.push('crash', base > 0 ? 3 : 2, '株式市場が急落しました', `市場全体が ${spc(x)}。${base > 0 ? `あなたの株式・投資信託（${man(base)}）も影響を受けます。現金は支出の${sn.fundMonths === null ? '—' : months(sn.fundMonths)}分あり、${(sn.fundMonths ?? 9) >= 3 ? 'あわてて売る必要はありません。' : '生活費のために売らずに済むかを確認してください。'}` : '株式を持っていないため、資産への直接の影響はありません。'}`, '/advisor/chat', 'crash', 10);
    }
    const ah = s.assetHistory, b5 = ah.length > 5 ? ah[ah.length - 6].v : null;
    if (b5 !== null && b5 > 100_000) { const ch = sn.total / b5 - 1; if (Math.abs(ch) >= 0.15) this.push('swing', 2, ch > 0 ? '純資産が大きく増えました' : '純資産が大きく減りました', `この5日で ${spc(ch)}（${man(sn.total - b5)}）。${ch > 0 ? '増えた分で偏りが強まっていないか、配分を確認しましょう。' : '原因が1つの銘柄や賭けに集中していないか確認しましょう。'}`, '/advisor', 'swing', 10); }
    // 保有企業の業績・配当（前日の値との比較。初日は基準を記録するだけ）
    const co: Record<string, [number, number]> = {};
    for (const p of sn.pos) {
      const dps = p.c.dv?.dps ?? 0, eps = p.c.lastEps ?? 0;
      co[p.c.id] = [dps, eps];
      const was = prev.co?.[p.c.id];
      if (!was) continue;
      if (dps < was[0] * 0.97) (this.tp.flags[p.c.id] ??= {}).cut = day;
      if (eps !== was[1] && (eps < was[1] * 0.7 || (eps < 0 && was[1] >= 0))) (this.tp.flags[p.c.id] ??= {}).earn = day;
      if (dps < was[0] * 0.97) this.push('divcut', 2, `${p.c.name}が${dps <= 0 ? '無配' : '減配'}になりました`, `年間の1株配当が ${was[0].toFixed(1)} → ${dps.toFixed(1)}。保有 ${p.shares.toLocaleString('ja-JP')}株で、受け取る配当は年およそ ${man((was[0] - dps) * p.shares * g.fxOf(p.c))} 減ります。配当が目的なら、持ち続ける理由を見直してください。`, `/stock/${p.c.id}`, `div:${p.c.id}`, 40);
      if (eps !== was[1] && (eps < was[1] * 0.7 || (eps < 0 && was[1] >= 0))) this.push('earnings', 2, `${p.c.name}の業績が悪化しました`, `直近の決算の1株利益が ${was[1].toFixed(1)} → ${eps.toFixed(1)}。保有額 ${man(p.value)}（株式・投資信託の${pc(p.w, 0)}）。一時的な要因か、続く悪化かを確認してください。`, `/stock/${p.c.id}`, `earn:${p.c.id}`, 40);
    }
    prev.co = co;
    if (base > sn.total * 0.3 && sn.topW > 0.4 && sn.pos[0]) this.push('concentration', 2, '投資が1銘柄に集中しています', `${sn.pos[0].c.name}が株式・投資信託の${pc(sn.topW, 0)}（${man(sn.pos[0].value)}）を占めています。この銘柄が30%下がると ${man(sn.pos[0].value * 0.3)} の損失です。`, '/portfolio', 'conc', 60);
    if (!first && prev.cycle !== sn.cycle.id && sn.cycle.tone === 'neg') this.push('recession', sn.cycle.id === 'crisis' || sn.cycle.id === 'bust' ? 3 : 2, `景気が「${sn.cycle.name}」に入りました`, `${base > 0 ? `株式・投資信託（${man(base)}）は下げやすい局面です。` : ''}${sn.job ? '求人が減り、賞与も下がりやすくなります。' : '求人が減るため、仕事探しは早めに。'}現金は支出の${sn.fundMonths === null ? '—' : months(sn.fundMonths)}分です。`, '/advisor/chat', `cyc:${sn.cycle.id}`, 30);
    prev.cycle = sn.cycle.id;
    if (prev.rate === undefined) prev.rate = sn.rate;
    else if (Math.abs(sn.rate - prev.rate) >= 0.5) {
      const up = sn.rate > prev.rate;
      if (this.push('rate', 2, `政策金利が${up ? '上がりました' : '下がりました'}`, `${prev.rate.toFixed(2)}% → ${sn.rate.toFixed(2)}%。${sn.debt > 0 ? `負債 ${man(sn.debt)} の利息は年およそ ${man(Math.abs(sn.rate - prev.rate) / 100 * sn.debt)} ${up ? '増える' : '減る'}計算です。` : ''}${up ? '金利の上昇は株価と債券価格の重しになります。' : '金利の低下は株価と債券価格の支えになります。'}`, '/world', 'rate', 5)) prev.rate = sn.rate;
      else if (!this.allowed('rate')) prev.rate = sn.rate;
    }
    const jobNow = g.career.st.job?.job ?? null;
    if (!first && prev.job && !jobNow && sn.mode === 'normal') this.push('jobloss', 3, '仕事を失いました', `給与収入がなくなります。現金は支出の${sn.fundMonths === null ? '—' : months(sn.fundMonths)}分。${sn.ready.length ? `応募できる求人が${sn.ready.length}件あります。` : '応募できる求人を探してください。'}`, '/career/jobs', 'jobloss', 5);
    prev.job = jobNow;
    const readyIds = sn.ready.map((r) => r.j.id);
    if (!first && sn.job) for (const r of sn.ready) if (!(prev.ready ?? []).includes(r.j.id) && r.pay > sn.job.pay * 1.15) { this.push('jobready', 1, `「${r.j.name}」に応募できるようになりました`, `月給 ${man(r.pay)}（今より月 ${man(r.pay - sn.job.pay)}）・採用見込み ${pc(r.chance, 0)}。`, `/career/listing/${r.l.id}`, `ready:${r.j.id}`, 60); break; }
    prev.ready = readyIds;
    const gl = sn.expense.gamble;
    if (gl > 10_000 && gl > Math.max(sn.income.total * 0.2, sn.total * 0.05)) this.push('casino', gl > sn.total * 0.15 ? 3 : 2, '娯楽の損失が膨らんでいます', `直近1か月で ${man(gl)} の損失です（純資産の${pc(gl / Math.max(sn.total, 1), 0)}）。どのゲームも続けるほど損失が積み上がる設計です。1か月の上限を決めてください。`, '/advisor/chat', 'casino', 20);
    for (const goal of st.goals) {
      if (goal.done !== undefined) continue;
      const gs = goalStatus(g, sn, goal);
      if (gs.done) { goal.done = day; this.push('goal', 2, `目標を達成しました：${gs.title}`, '次の目標を設定すると、そこから逆算した行動をお伝えできます。', '/advisor/goals', `goal:${goal.id}`, 1, true); }
    }
    this.scanExtra(day, sn, first);
    this.proposeDaily(day, sn);
    // 古い記録の掃除
    for (const k of Object.keys(st.marks)) if (day - st.marks[k] > 240) delete st.marks[k];
  }

  /** v25：保有株の急落・自分の会社・返済の負担・配当の受け取り・機能の解放（公開されている数字と前日との差だけで判定） */
  private scanExtra(day: number, sn: Snap, first: boolean) {
    const st = this.st, g = this.g, prev = st.prev, base = sn.stock + sn.fund;
    for (const p of sn.pos) {
      if (!(p.day <= -0.08) || p.value < Math.max(10_000, sn.total * 0.01)) continue;
      const big = p.value > sn.total * 0.1;
      this.push('holdfall', big ? 3 : 2, `${p.c.name}が急落しました`, `前日比 ${spc(p.day)}。保有額 ${man(p.value)}（株式・投資信託の${pc(p.w, 0)}）・評価損益 ${man(p.pl)}。会社の中身が悪くなったのか、市場全体につられただけかを先に確かめてください。理由はチャットで「なぜ下がった？」と聞けます。`, `/stock/${p.c.id}`, `fall:${p.c.id}`, 5);
    }
    for (const f of sn.firms) {
      const burn = f.op < 0 ? -f.op / 12 : 0, run = burn > 0 ? Math.max(0, f.cash) / burn : null;
      if (f.ap > 0) this.push('firm', 3, `${f.name}の支払いが滞っています`, `未払金が ${man(f.ap)} あります。この状態が続くと倒産します。増資・借入で現金を入れるか、赤字の拠点と人員を減らしてください。${f.guarantee > 0 ? `個人で保証している借入が ${man(f.guarantee)} あります。` : ''}`, `/firm/${f.id}/fund`, `firm:${f.id}:ap`, 10);
      else if (run !== null && run < 3) this.push('firm', 3, `${f.name}の資金が残り約${months(run)}分です`, `営業利益は年 ${man(f.op)}、現金は ${man(f.cash)}。いまの赤字が続くと資金が尽きます。余裕のあるうちのほうが良い条件で調達できます。`, `/firm/${f.id}/fund`, `firm:${f.id}:run`, 20);
      else if (f.lossMonths >= 3) this.push('firm', 2, `${f.name}の赤字が${f.lossMonths}か月続いています`, `営業利益は年 ${man(f.op)}。売上に対して大きい費用（人件費・固定費）から見直してください。チャットで「なぜ赤字？」と聞くと内訳を示します。`, `/firm/${f.id}/fin`, `firm:${f.id}:loss`, 40);
    }
    if (sn.debt > 0) {
      const pay = sn.expense.loan, inc = sn.income.total;
      if (pay > 0 && inc > 0 && pay > inc * 0.35) this.push('debt', pay > inc * 0.6 ? 3 : 2, '借入の返済が重くなっています', `毎月の返済 ${man(pay)} は収入 ${man(inc)} の${pc(pay / inc, 0)}です（目安は3割まで）。金利の高い借入から繰上返済するか、借り換えを検討してください。`, '/estate', 'debt:pay', 60);
      else if (sn.debtRatio > 0.6) this.push('debt', 2, '負債の割合が高くなっています', `負債 ${man(sn.debt)} は資産の${pc(sn.debtRatio, 0)}です。資産の値下がりと金利の上昇の両方に弱い状態です。`, '/advisor', 'debt:ratio', 60);
    }
    const divNow = g.s.stats.dividends;
    if (prev.div !== undefined && divNow > prev.div + 0.5 && base > 0) {
      const got = divNow - prev.div;
      this.push('divpay', 1, `配当金 ${man(got)} を受け取りました`, `年間の配当の予想は ${man(sn.div.annual)}（月あたり ${man(sn.div.monthly)}）です。${sn.fundMonths !== null && sn.fundMonths < 3 ? '現金が少ないので、今回は手元に残すのが安全です。' : '使う予定がなければ、再投資すると複利が働きます。'}`, '/dividend', 'divpay', 5);
    }
    prev.div = divNow;
    const stages: Record<string, number> = {};
    for (const f of sn.firms) {
      stages[f.id] = f.stage;
      const was = prev.stage?.[f.id];
      if (first || was === undefined || f.stage <= was) continue;
      const un = UNLOCKS.filter((u) => u.stage > was && u.stage <= f.stage).map((u) => u.name);
      if (un.length) this.push('unlock', 2, `${f.name}で新しい機能が使えます`, `会社が成長し、${un.join('・')}が使えるようになりました。使うかどうかは資金の余裕を見て決めてください。`, `/firm/${f.id}`, `unlock:${f.id}:${f.stage}`, 1);
    }
    prev.stage = stages;
    const perks = g.career.perks().filter((x) => x.on).map((x) => x.id);
    if (!first && prev.perks) for (const x of g.career.perks()) if (x.on && !prev.perks.includes(x.id)) { this.push('unlock', 1, `「${x.name}」が使えるようになりました`, `スキル「${x.skill}」が伸びた効果です：${x.effect}。`, x.route, `perk:${x.id}`, 240); break; }
    prev.perks = perks;
    // v26.4：キャリアロードマップ。目標は変えず、確認と変更案を知らせるだけ
    const rd = g.career.road, R = rd?.st;
    if (R?.goal && !first) {
      const ask = rd.askText();
      if (ask && R.ask) this.push('road', 2, `ロードマップ：${ask.title}`, `${ask.body} 確認するまで、この工程には進みません。`, '/career/roadmap', `road:ask:${R.ask.kind}:${R.ask.ref}`, 30);
      if (R.hold) this.push('road', 2, 'ロードマップの自動受講が止まりました', `${R.hold}。条件が整うと自動で再開します。`, '/career/roadmap', 'road:hold', 20);
      if (R.prop) this.push('road', 1, R.prop.kind === 'strat' ? 'ロードマップのルートの変更案' : 'キャリアの目標の変更案', `${R.prop.why} 目標は自動では変わりません。`, '/career/roadmap', `road:prop:${R.prop.d}`, 60);
    }
  }

  // ===== 売買提案 =====
  /** v25：チャットの相談から出た提案を記録する（注文はしない）。同じ銘柄・同じ向きの受付中の提案があればそれを返す */
  chatPropose(d: { t: 'stock' | 'fund'; cid: string; side: 'buy' | 'sell'; qty: number; reasons: string[]; risks: string[] }): Proposal | null {
    const p = recordChat(this.g, this.tp, this.st.persona, d, () => this.st.nextId++);
    return p;
  }
  /** 1日1回：担当者の提案を作り、過去の提案を評価する。担当外の人の提案も参考として1日1人ずつ記録する（成績の比較用） */
  private proposeDaily(day: number, sn: Snap) {
    const st = this.st, tp = this.tp, g = this.g;
    stepProps(g, tp, sn);
    if (this.rank < 1) return;
    const next = () => st.nextId++;
    let open = tp.props.filter((p) => isOpen(p) && p.src !== 'chat').length, added = 0, top: Proposal | null = null;
    for (const d of draft(g, sn, st.persona, tp)) {
      if (open >= OPEN_BY_RANK[this.rank] || added >= 2) break;
      const p = record(g, tp, st.persona, d, false, next);
      if (p) { open++; added++; if (!top || p.prio > top.prio) top = p; }
    }
    if (top && top.prio >= 2) this.push('proposal', top.prio === 3 ? 3 : 2, `売買提案：${top.name}の${PROP_KIND[top.kind].name}`, `${top.reasons[0]}。${st.auto?.on ? '自動運用がオンのため、この点検で推奨どおり注文します。' : '提案の内容と理由を確認してください（注文はご自身で確定するまで行われません）。'}`, '/advisor/trade', `prop:${top.id}`, 1);
    this.autoRun(day, sn);
    const others = PERSONAS_IDS.filter((x) => x !== st.persona);
    const pid = others[day % others.length];
    const ds = draft(g, sn, pid, tp);
    for (const d of ds) if (record(g, tp, pid, d, true, next)) break;
  }
  /** 自動運用のオン・オフと、買い1回の上限（純資産に対する%）。オンにできるのは売買提案が使える契約（一般以上）のとき */
  setAuto(on: boolean, cap?: number): Result {
    const st = this.st;
    if (on && this.rank < 1) return ng('自動運用は一般アドバイザー以上の契約で利用できます');
    const a = (st.auto ??= { on: false, cap: 10, since: this.day, n: 0 });
    if (cap !== undefined) a.cap = Math.max(1, Math.min(50, Math.round(cap)));
    if (on && !a.on) a.since = this.day;
    a.on = on;
    this.h.changed();
    return ok();
  }
  get autoOn(): boolean { return !!this.st.auto?.on && this.rank >= 1; }
  /** 自動運用：担当アドバイザーの未対応の提案を、推奨の数量で注文する（1日3件まで）。注文は手動と同じ既存の売買処理を通す。
   *  買いは「純資産の cap% まで」「注文後も現金が支出の3か月分以上残る」範囲に抑える。売り（損切り・リバランスなど）は推奨どおり。見送り・拒否した提案には手を出さない */
  private autoRun(day: number, sn: Snap) {
    const st = this.st, a = st.auto, g = this.g;
    if (!a?.on || this.rank < 1) return;
    const floor = (sn.expense.livingRef + sn.expense.loan) * 3;
    const done: string[] = [], skipped: string[] = [];
    let n = 0;
    // チャットから出た提案は自動では注文しない（プレイヤーが確認画面で確定したときだけ）
    for (const p of this.tp.props.filter((x) => isOpen(x) && x.src !== 'chat' && x.persona === st.persona && (x.status === 'new' || x.status === 'seen')).sort((x, y) => y.prio - x.prio || x.id - y.id)) {
      if (n >= 3) break;
      if (p.side === 'hold') { p.status = 'adopted'; p.sd = day; continue; }
      let qty = p.qty - p.exec.reduce((s, x) => s + x.qty, 0);
      if (p.side === 'buy') {
        const capAmt = Math.max(0, sn.total) * a.cap / 100;
        const px = p.t === 'fund' ? 1 : g.company(p.cid)?.price ?? p.px0;
        qty = Math.min(qty, Math.floor(capAmt / px));
        if (p.t === 'fund') qty = Math.floor(qty / 1000) * 1000;
      }
      let pv = qty > 0 ? preview(g, p, qty) : null;
      if (pv && !pv.ok && pv.max > 0 && pv.max < qty) { qty = pv.max; pv = preview(g, p, qty); }
      if (!pv || !pv.ok) { skipped.push(`${p.name}（${pv?.error ?? '上限の範囲で買える数量がありません'}）`); continue; }
      if (p.side === 'buy' && pv.cashAfter < floor) { skipped.push(`${p.name}（買うと現金が支出の3か月分を下回るため）`); continue; }
      const r = execute(g, this.tp, p, qty);
      if (!r.ok) { skipped.push(`${p.name}（${r.error}）`); continue; }
      p.exec[p.exec.length - 1].auto = true;
      a.n++; n++;
      done.push(`${p.name}を${PROP_KIND[p.kind].name}（${p.t === 'fund' ? `${qty.toLocaleString('ja-JP')}円` : `${r.qty.toLocaleString('ja-JP')}株・約定 ${Math.round(r.px).toLocaleString('ja-JP')}円`}）`);
    }
    if (done.length) this.push('auto', 2, `自動運用：${done.length}件の注文を実行しました`, `${done.join('、')}。${skipped.length ? `見送り：${skipped.join('、')}。` : ''}内容は「実行済み取引」で確認できます。`, '/advisor/done', `auto:${day}`, 0);
    else if (skipped.length) this.push('auto', 1, '自動運用：注文を見送りました', `${skipped.join('、')}。`, '/advisor/trade', 'auto:skip', 5);
    this.cache = null;
  }
  proposals(open = true): Proposal[] { return this.tp.props.filter((p) => !p.shadow && (open ? isOpen(p) : true)); }
  prop(id: number): Proposal | undefined { return this.tp.props.find((p) => p.id === id); }
  markSeen() { let ch = false; for (const p of this.tp.props) if (p.status === 'new') { p.status = 'seen'; ch = true; } if (ch) this.h.changed(); }
  /** 見送り（期限までは後で実行できる）・拒否（受付を終える）。どちらも提案後の値動きは追跡を続ける */
  respond(id: number, to: 'deferred' | 'rejected' | 'adopted'): Result {
    const p = this.prop(id);
    if (!p || !isOpen(p) || p.status === 'partial') return ng('この提案は受付を終えています');
    if (to === 'adopted' && p.side !== 'hold') return ng('売買の提案は注文で採用してください');
    p.status = to as PropStatus; p.sd = this.day;
    this.h.changed();
    return ok();
  }
  preview(id: number, qty: number): Preview | null { const p = this.prop(id); return p ? preview(this.g, p, qty) : null; }
  /** 提案に沿って注文する（プレイヤーが確定したときだけ呼ぶ）。既存の売買処理を使う */
  execute(id: number, qty: number): Result<{ px: number; qty: number }> {
    const p = this.prop(id);
    if (!p) return ng('提案が見つかりません');
    const r = execute(this.g, this.tp, p, qty);
    this.cache = null;
    if (r.ok) this.h.changed();
    return r;
  }
  perf(persona: PersonaId | null, from?: number): Perf { return perfOf(this.g, this.tp, persona, from); }
  /** 本体からの通知：株の売却（どの画面からでも）・権利落ち・株式分割 */
  onSell(cid: string, qty: number, sharesBefore: number, realized: number) { onSell(this.tp, this.day, cid, qty, sharesBefore, realized); }
  onExDividend(cid: string, perYen: number) { onExDiv(this.tp, this.day, cid, perYen); }
  onSplit(cid: string, n: number) { onSplit(this.tp, cid, n); }

  // ===== Extension =====
  stepDay(day: number) {
    const st = this.st;
    if (day <= st.lastDay) return;
    st.lastDay = day;
    this.renew(day);
    this.renewAi(day);
    this.scan(day);
    this.cache = null;
  }
  stepTick() {}
  assets() { return 0; }
  liabilities() { return 0; }
  calendar(from: number, to: number): CalEvent[] {
    const st = this.st;
    if (st.tier === 'free' || st.paidUntil < from || st.paidUntil > to) return [];
    return [{ day: st.paidUntil, kind: 'event', label: 'アドバイザー契約の更新', sub: `${TIER_MAP[st.tier].name}・${this.monthlyFee().toLocaleString('ja-JP')}円`, route: '/advisor/contract' }];
  }
}
