// ライバルAI・資産家ランキング・人間関係（v31・セーブ v37）。Extension として Game につながる。
// ・状態は s.rv。乱数は独自の s.rv.rs（メイン・世界経済・カジノの乱数は使わない）
// ・1日1回（lastDay）。人ごとに処理の日をずらし（投資判断3〜15日・月次20日・大型の判断60日）、1日に動く人数を平らにする
// ・プレイヤーのお金が動くのは、プレイヤーが選んだ交流・判断カード・持分の配当・貸し借りの返済だけ。必ず g.payCash / g.earnCash（区分 'rival'・'rivalInc'）
// ・ニュースは独自の一覧（s.rv.news）。重要なものだけ経済ニュースにも出す（通し番号 s.nextId を進めない pushSideNews）
// ・オフにしても状態は残す（再びオンにすると、その日から活動を再開する。止めていた間の計算はしない）
import type { CalEvent } from '../calendar';
import type { ExtHost, Extension } from '../ext';
import type { Game } from '../game';
import { SeededRng } from '../rng';
import { pushNews, pushSideNews } from '../news';
import { rivalsOn } from '../features';
import type { Crisis, Decision, Outcome } from '../decide';
import { pushCrisis, dqOf } from '../decide';
import { FIRM_IND } from '../firm/industries';
import { metrics } from '../firm/model';
import type { Firm } from '../firm/types';
import type { LedgerCat } from '../ledger';
import type { SectorId } from '../types';
import type { RCore } from './core';
import { clamp, man, slot, sur, MONTH, YEAR } from './core';
import { buildView, refreshView, type MktView } from './market';
import { bizEquity, markAll, rEarn, rPay, sanitize, sheet, type Sheet } from './accounting';
import { bigStep, daily, investStep, isInvestDay, isMonthDay, isQuarterDay, monthStep } from './ai';
import { crisisCheck, promote, rebuild, retire, yearStep } from './lifecycle';
import { inRanking, rankAll, type RankRow } from './ranking';
import { monthBiz } from './business';
import { sellProp } from './estate';
import { sell } from './stocks';
import { act as doAct, ripple, sellStake as doSellStake, type ActId, type ActRes } from './interaction';
import { bump, monthDecay } from './relationship';
import { heirOf, rookie, seedRoster } from './generator';
import { EVENT_MAP, rollEvent, type Ctx, type EvDef, type EvOut } from './events';
import { STORIES, STORY_MAP } from './story';
import { grant, quitChallenge, startChallenge as doStart, stepChallenge } from './challenge';
import type { ChKind, Challenge, PDebt, RBiz, Rival, RivalDiff, RivalState, RNews } from './types';

export const RIVAL_MAX = 50;
/** 1か月に出すイベント（判断カード）の上限（難易度別） */
const EV_PER_MONTH: Record<RivalDiff, number> = { casual: 3, normal: 4, hard: 5 };
const DIFF: Record<RivalDiff, ReturnType<RCore['diffK']>> = {
  // casual：ライバルの判断の誤差が大きく・行動がゆっくり・敵対的な行動が少ない。資産を直接増減させる補正はしない
  casual: { err: 1.4, speed: 0.8, hostile: 0.6, coop: 1.25, skill: 0.7 },
  normal: { err: 1, speed: 1, hostile: 1, coop: 1, skill: 1 },
  hard: { err: 0.7, speed: 1.15, hostile: 1.3, coop: 0.85, skill: 1.25 },
};
/** プレイヤーの「労働の収支」（運用の成績から除く外部の資金） */
const LABOR: LedgerCat[] = ['salary', 'bonus', 'side', 'edu', 'living'];

/** セーブを小さく保つ：方針の数値を丸め、引退から1年たった人の記録を短くする（月1回） */
function compact(r: Rival, day: number) {
  const rd = (o: Record<string, number>, k = 1000) => { for (const x of Object.keys(o)) if (typeof o[x] === 'number') o[x] = Math.round(o[x] * k) / k; };
  rd(r.pr as unknown as Record<string, number>); rd(r.w as unknown as Record<string, number>); rd(r.ab as unknown as Record<string, number>, 1);
  if (r.st === 'retired' && r.out && day - r.out.d >= YEAR) {
    r.h = []; if (r.tl.length > 3) r.tl.length = 3; if (r.rel.log.length > 5) r.rel.log.length = 5; if (r.mem.length > 5) r.mem.length = 5; r.rr = {};
  }
}

export function newRivalState(seed: number, day: number, on: boolean): RivalState {
  const r = new SeededRng(((seed >>> 0) ^ 0x51_7a_15_31) >>> 0);
  const me0 = { d: day, nw: 0, fl: 0 };
  return {
    v: 1, on, ask: on ? undefined : true, diff: 'normal', mkt: 0, rs: r.s, lastDay: day - 1, start: day, nid: 1, list: [], news: [], nseq: 0,
    me: { rank: 0, prank: 0, best: 0, joinRank: 0, n: 0, top1: 0, top1Run: 0, fl: 0, nw0: 0, y0: { ...me0 }, m0: { ...me0 }, ret: 0, mchg: 0, h: [], hy: [], rent: 0, div: 0 },
    watch: [], ch: null, chLog: [], stories: [], cool: {}, pdebt: [], pbiz: [], ach: {}, titles: [], fame: 0, atJoin: [],
    stat: { born: 0, bankrupt: 0, retired: 0, reborn: 0, ev: {} }, evm: { m: -1, n: 0 },
  };
}

export class RivalSim implements Extension, RCore {
  private r: SeededRng;
  private v: MktView | null = null;
  private vDay = -1;
  private rows: RankRow[] = [];
  private rowsDay = -1;
  /** 前日の順位（逆転の検出用。保存しない） */
  private yRank = new Map<string, number>();
  private sheets = new Map<string, Sheet>();
  private sheetsDay = -1;
  /** 試験用：判断の仕組みを使わないときも、イベントを「期限切れの選択」で自動処理する */
  autoEv = false;
  /** 処理時間の計測（ms。画面のデバッグ用） */
  perf = { last: 0, sum: 0, n: 0 };

  constructor(readonly g: Game, private h: ExtHost) {
    const s = h.s;
    if (!s.rv) {
      // 新しいゲームは最初から参加。旧セーブは「参加する／しない」を聞くまで止めておく（過去の再計算はしない）
      const fresh = s.tick === 0 && rivalsOn();
      s.rv = newRivalState(s.seed, h.day, fresh);
      this.r = new SeededRng(s.rv.rs);
      if (fresh) this.seed();
      // v38：ライバル機能の終了。新しいゲーム・旧セーブとも参加の確認を出さない
      if (!rivalsOn()) { s.rv.ask = undefined; s.rv.end = h.day; }
    } else this.r = new SeededRng(s.rv.rs);
    const st = this.st;
    st.watch ??= []; st.chLog ??= []; st.stories ??= []; st.cool ??= {}; st.pdebt ??= []; st.pbiz ??= []; st.ach ??= {}; st.titles ??= []; st.atJoin ??= [];
    st.me.div ??= 0;
    if (!rivalsOn()) this.close();
  }

  /**
   * v38：ライバル機能の終了（ユーザーの指示）。1回だけ精算して止める。純資産は変えない（総資産に数えていた額をそのまま現金に）
   * ・ライバルの事業・買い取った会社の持分、ライバルへの貸付 → 評価額・残高を現金で受け取る（取引履歴 rival）
   * ・ライバルからの借入 → 現金から返す。足りない分は負債のまま残し、月に1回返済する（closedDebt）
   * ・対決・判断カード・会社への提案（出資・買収）は取り下げる。ライバルの人物の記録は残すが、動かさない
   */
  close(): { got: number; paid: number; left: number } | null {
    const st = this.st, g = this.g;
    if (st.end !== undefined && !st.on && !st.ask && !st.ch) return null;
    const had = st.on || !!st.list.length;
    st.on = false; st.ask = undefined; st.end ??= this.day;
    if (st.ch) { quitChallenge(this); }
    dqOf(g).q = dqOf(g).q.filter((c) => c.kind !== 'rv' && c.kind !== 'rvs' && c.kind !== 'rvjoin');
    if (g.firm?.st?.offers) g.firm.st.offers = g.firm.st.offers.filter((o) => !o.rv);
    if (!had) return null;
    const v = this.view();
    let got = 0, paid = 0;
    const take = (x: number, label: string) => { const a = Math.floor(x); if (a > 0) { g.earnCash(a, 'rival', label); got += a; } };
    for (const r of st.list) {
      for (const b of r.biz) if (b.pOwn > 0 && b.st !== 'closed') { take(Math.max(0, bizEquity(v, b)) * b.pOwn, `ライバル機能の終了：${b.nm}の持分の精算`); b.own = Math.min(1, b.own + b.pOwn); b.pOwn = 0; b.pCost = 0; }
      for (const l of r.loans) if (l.kind === 'player' && l.bal > 0) { take(l.bal, `ライバル機能の終了：${r.nm}への貸付の返済`); l.bal = 0; }
      r.loans = r.loans.filter((l) => l.bal > 1);
    }
    for (const b of st.pbiz) if (b.st !== 'closed') { take(Math.max(0, bizEquity(v, b)) * b.pOwn, `ライバル機能の終了：${b.nm}の精算`); b.pOwn = 0; b.pCost = 0; b.st = 'closed'; }
    st.pbiz = [];
    for (const d of st.pdebt) {
      const r = this.rival(d.rid);
      const x = Math.min(Math.round(d.bal), Math.floor(g.s.cash));
      if (x > 0 && g.payCash(x, 'rival', `ライバル機能の終了：${r?.nm ?? '貸し手'}への返済`)) { d.bal -= x; paid += x; }
    }
    st.pdebt = st.pdebt.filter((d) => d.bal > 1);
    const left = st.pdebt.reduce((a, d) => a + d.bal, 0);
    const yen = (x: number) => `${Math.round(x).toLocaleString('ja-JP')}円`;
    const parts = [got > 0 ? `持分・貸付の精算で${yen(got)}を受け取りました` : '', paid > 0 ? `借入${yen(paid)}を返済しました` : '', left > 0 ? `残りの借入${yen(left)}は負債として残り、毎月返済します` : ''].filter(Boolean);
    pushNews(g.s, { title: 'ライバル機能を終了しました', body: `資産家ランキング・ライバルとの交流・対決は終了しました。${parts.length ? parts.join('。') + '。' : ''}純資産は変わりません。`, importance: 2, tone: 'neu', sectors: [], companies: [], kind: 'macro' });
    return { got, paid, left };
  }
  /** v38：終了後に残った借入の返済（月に1回・人物は動かさない） */
  private closedDebt(day: number) {
    const st = this.st;
    if (!st.pdebt.length || day <= st.lastDay) return;
    st.lastDay = day;
    if (day % MONTH !== 0) return;
    for (const d of st.pdebt) {
      const int = Math.round(d.bal * d.rate / 100 / 12);
      const prin = Math.round(Math.min(d.bal, d.pay));
      if (this.g.payCash(int + prin, 'rival', `${this.rival(d.rid)?.nm ?? '貸し手'}への返済（元金${man(prin)}・利息${man(int)}）`)) { d.bal -= prin; d.miss = 0; }
      else { d.miss++; this.g.notify(`借入の返済ができませんでした（現金不足・${d.miss}回目）`, 'neg'); }
    }
    st.pdebt = st.pdebt.filter((d) => d.bal > 1);
  }
  /** 出来事・交流で資産が動いた（日の終わりに評価し直す） */
  dirty = false;
  get st(): RivalState { return this.h.s.rv!; }
  get day() { return this.h.day; }
  rnd = () => { const x = this.r.next(); this.st.rs = this.r.s; return x; };
  gauss = () => { const u = Math.max(1e-12, this.rnd()), v = this.rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  /** 市場の情報：銘柄の評価は5日ごとに作り直し、その間は指数・金利・地価だけを更新する（処理を軽くする。どれも公開済みの値） */
  private vFull = -99;
  view(): MktView {
    const d = this.day;
    if (this.v && this.vDay === d) return this.v;
    if (!this.v || d - this.vFull >= 5 || d < this.vFull) { this.v = buildView(this.g); this.vFull = d; }
    else this.v = refreshView(this.g, this.v);
    this.vDay = d;
    return this.v;
  }
  rival(id: string) { return this.st.list.find((r) => r.id === id); }
  diffK() { return DIFF[this.st.diff] ?? DIFF.normal; }

  news(n: Omit<RNews, 'id' | 'd'>) {
    const st = this.st;
    const item: RNews = { ...n, id: ++st.nseq, d: this.day };
    this.dirty = true;
    st.news.unshift(item);
    if (st.news.length > 160) st.news.length = 160;
    // 重要なものは経済ニュースの一覧にも（通し番号を進めない）
    if (n.lv >= 2) pushSideNews(this.g.s, { title: `【ライバル】${n.t}`, body: n.b, importance: n.lv >= 3 ? 3 : 2, tone: n.tone, sectors: [], companies: [], kind: 'macro' }, () => ++st.nseq + 1_000_000);
    if (n.lv >= 3 && st.on) this.g.emit({ type: 'notice', text: `【速報】${n.t}`, tone: n.tone === 'neg' ? 'neg' : n.tone === 'pos' ? 'pos' : 'neu', go: n.go ?? '/rivals/news' });
  }
  remember(r: Rival, k: string, t: string, v: number, ref?: string) {
    r.mem.unshift({ d: this.day, k, t, v, ...(ref ? { ref } : {}) });
    if (r.mem.length > 24) r.mem.length = 24;
  }
  logTrade(r: Rival, t: string, pl?: number) {
    r.tl.unshift({ d: this.day, t, ...(pl !== undefined ? { pl: Math.round(pl) } : {}) });
    if (r.tl.length > 10) r.tl.length = 10;
  }

  // ================= 参加 =================
  /** 最初の30人と、開始資金に近い競争相手を作る */
  private seed() {
    const st = this.st;
    st.list = seedRoster(this);
    const start = this.h.s.startCash ?? 1e6;
    // 開始資金が多いときは、その近くの新人を2〜3人足す（100万円のときは最初の30人に近い人がいる）
    if (start >= 2e7) {
      const n = start >= 2e8 ? 3 : 2;
      for (let i = 0; i < n; i++) st.list.push(rookie(this, start >= 2e8 ? 'mid' : 'indiv', start * (0.6 + this.rnd() * 0.9), true));
    }
    for (const r of st.list) { r.nw = Math.round(sheet(this, r).nw); r.nw0 = r.nw; r.peak = r.nw; r.y0 = { d: this.day, nw: r.nw, fl: 0 }; r.m0 = { ...r.y0 }; r.h.push([this.day, r.nw, 0]); }
    st.start = this.day;
    const nw = this.g.totalAssets();
    st.me.nw0 = nw; st.me.y0 = { d: this.day, nw, fl: 0 }; st.me.m0 = { ...st.me.y0 }; st.me.h = [[this.day, nw, 0]];
    const rows = rankAll(this, nw);
    for (const x of rows) if (x.r) x.r.prank = x.rank;
    st.me.prank = st.me.rank; st.me.best = st.me.rank; st.me.joinRank = st.me.rank;
    st.lastDay = this.day - 1;
    // 参加（開始）の時点ですでに満たしている順位の実績は「参加時点で達成」として区別する
    st.atJoin = this.metAtJoin();
  }
  /** 旧セーブで参加する（この日から活動を始める） */
  join(): boolean {
    const st = this.st;
    if (st.on && st.list.length) return false;
    st.ask = undefined;
    if (!st.list.length) this.seed();
    st.on = true;
    st.lastDay = this.day - 1;
    this.news({ t: '資産家ランキングに参加しました', b: `あなたの順位は${st.me.rank}位（${st.me.n}人中）。`, lv: 1, tone: 'neu', go: '/rivals' });
    dqOf(this.g).q = dqOf(this.g).q.filter((c) => c.kind !== 'rvjoin');
    this.g.afterChange();
    return true;
  }
  decline() { const st = this.st; st.ask = undefined; st.on = false; dqOf(this.g).q = dqOf(this.g).q.filter((c) => c.kind !== 'rvjoin'); this.g.afterChange(); }
  setOn(on: boolean) {
    const st = this.st;
    if (on && !st.list.length) { this.join(); return; }
    st.on = on; st.ask = undefined;
    // 止めていた間の計算はしない（今日から再開）
    if (on) st.lastDay = this.day - 1;
    this.g.afterChange();
  }
  setDiff(d: RivalDiff) { this.st.diff = d; this.g.afterChange(); }
  setMkt(m: 0 | 1) { this.st.mkt = m; this.g.afterChange(); }
  toggleWatch(id: string) { const w = this.st.watch; const i = w.indexOf(id); if (i >= 0) w.splice(i, 1); else if (w.length < 5) w.push(id); else return false; this.g.afterChange(); return true; }
  private metAtJoin(): string[] { const out: string[] = []; const me = this.st.me; if (me.rank <= 25) out.push('rv-rank25'); if (me.rank <= 20) out.push('rv-rank20'); if (me.rank <= 10) out.push('rv-rank10'); if (me.rank <= 3) out.push('rv-rank3'); if (me.rank === 1) out.push('rv-top1'); return out; }

  // ================= 毎日 =================
  stepTick() { /* 1日1回の処理だけ */ }
  stepDay(day: number): void {
    const st = this.st;
    if (!rivalsOn()) { this.closedDebt(day); return; }
    if (!st.on) { if (st.ask && this.g.decisionsOn && !dqOf(this.g).q.some((c) => c.kind === 'rvjoin')) this.askJoin(); return; }
    if (day <= st.lastDay) return;
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    st.lastDay = day;
    this.sheets.clear();
    const k = this.diffK();
    const list = st.list;
    for (const r of list) {
      if (r.st === 'retired') continue;
      const off = slot(r.id, 240);
      if (r.st !== 'bankrupt') {
        daily(this, r);
        if (r.st === 'active' && isInvestDay(r, day, off, k.speed)) investStep(this, r);
        if (isMonthDay(day, off)) monthStep(this, r);
        if (r.st === 'active' && isQuarterDay(day, off)) bigStep(this, r);
        crisisCheck(this, r);
      }
      if (isMonthDay(day, off)) { monthDecay(r); rebuild(this, r); promote(this, r); }
      sanitize(r);
    }
    // プレイヤーとの貸し借り・買い取った会社（月1回、月初）
    if (day % MONTH === 0) { this.monthPlayer(); }
    markAll(this, st);
    this.rank(day);
    // 月の記録・年の処理
    if (day % MONTH === 0) this.monthRecord(day);
    if (day % YEAR === 0 && day > st.start) { const before = new Set(list.map((r) => r.id)); yearStep(this); this.afterYear(before); }
    stepChallenge(this);
    this.stepEvents(day);
    this.stepStories(day);
    this.expireCards();
    // 新しく加わった人・出来事で動いた資産を、その日のうちに評価し直す（順位は翌日に反映）
    if (day % YEAR === 0 || this.dirty) { markAll(this, st); this.sheets.clear(); this.dirty = false; }
    const ms = typeof performance !== 'undefined' ? performance.now() - t0 : 0;
    this.perf.last = ms; this.perf.sum += ms; this.perf.n++;
  }

  /** 月初：プレイヤーへの返済（ライバル→プレイヤー）・プレイヤーの返済（プレイヤー→ライバル）・買い取った会社 */
  private monthPlayer() {
    const g = this.g, st = this.st;
    // ライバルがプレイヤーに返す
    for (const r of st.list) {
      for (const l of r.loans) {
        if (l.kind !== 'player' || l.bal <= 0) continue;
        if ((st.cool[`skip:${l.id}`] ?? -1) > this.day) continue; // 猶予中
        const int = Math.round(l.bal * l.rate / 100 / 12);
        const prin = Math.round(Math.min(l.bal, l.pay));
        if (r.st !== 'bankrupt' && r.cash >= int + prin) {
          r.cash -= int + prin; l.bal -= prin; r.intr += int;
          if (prin > 0) g.earnCash(prin, 'rival', `${r.nm}からの返済（元金）`);
          if (int > 0) g.earnCash(int, 'rivalInc', `${r.nm}からの利息`);
        } else {
          // 返済できない：関係に記録し、判断カードで相談（猶予・金利の引き下げ・取り立て）
          this.remember(r, 'missed', 'あなたへの返済が遅れた', -1);
          if (r.st !== 'bankrupt') this.pushEvent(EVENT_MAP.debtTrouble, r, {});
        }
      }
      r.loans = r.loans.filter((l) => l.bal > 1);
    }
    // プレイヤーがライバルに返す
    for (const d of [...st.pdebt]) {
      const r = this.rival(d.rid);
      const int = Math.round(d.bal * d.rate / 100 / 12);
      const prin = Math.round(Math.min(d.bal, d.pay));
      if (g.payCash(int + prin, 'rival', `${r?.nm ?? '貸し手'}への返済（元金${man(prin)}・利息${man(int)}）`)) {
        d.bal -= prin; d.miss = 0;
        if (r) { rEarn(r, int + prin); r.intr -= int; if (d.bal <= 1) { bump(this, r, { trust: 8, like: 3 }, '借りたお金を約束どおり返してくれた', 'repaid'); this.st.ach.repaid = (this.st.ach.repaid ?? 0) + 1; } }
      } else {
        d.miss++;
        if (r) { bump(this, r, { trust: -8 - d.miss * 4, like: -4, wary: 6 }, '返済が遅れた'); this.remember(r, 'pmissed', 'あなたの返済が遅れた', -2); }
        g.notify(`${r?.nm ?? '貸し手'}への返済ができませんでした（現金不足・${d.miss}回目）`, 'neg');
        if (d.miss >= 3 && r) this.news({ t: `${sur(r)}、あなたへの貸付の返済の遅れに不満`, b: `返済の遅れが${d.miss}か月続いています。`, lv: 2, rid: r.id, tone: 'neg', go: `/rivals/p/${r.id}` });
      }
    }
    st.pdebt = st.pdebt.filter((d) => d.bal > 1);
    // 買い取ったライバルの会社（あなたが持ち主。経営は設立者か、雇った経営者が行う）
    for (const b of st.pbiz) {
      if (b.st === 'closed') continue;
      monthBiz(this, this.manager(b), b);
    }
    st.pbiz = st.pbiz.filter((b) => b.st !== 'closed' || this.day - b.d < 240);
  }
  /** 買い取った会社の経営者（設立者が活動中ならその人の能力、いなければ平均的な経営者） */
  private manager(b: RBiz): Rival {
    const f = b.fd ? this.rival(b.fd) : undefined;
    if (f && f.st !== 'retired' && f.st !== 'bankrupt') return { ...f, biz: [], tl: [], mem: [], cash: 0, dep: 0, ap: 0 } as Rival;
    return { id: 'mgr', nm: '雇われ経営者', age: 50, ab: { inv: 50, mgmt: 55, nego: 50, info: 50, risk: 40, judge: 55, pat: 60, amb: 40, cred: 60, soc: 50 }, biz: [], tl: [], mem: [], cash: 0, dep: 0, ap: 0, bizI: 0, rel: { like: 0 } } as unknown as Rival;
  }

  /** 順位と逆転の検出 */
  private rank(day: number) {
    const st = this.st;
    const nw = this.g.totalAssets();
    const rows = rankAll(this, nw);
    this.rows = rows; this.rowsDay = day;
    const me = st.me;
    if (!me.best || me.rank < me.best) me.best = me.rank;
    if (me.rank === 1) { me.top1++; me.top1Run++; } else me.top1Run = 0;
    if (me.n >= 10 && me.rank >= me.n - 2) me.wasLow = true;
    // 逆転（前日の順位と比べる。読み込んだ直後の日は比べない）
    if (this.yRank.size) {
      const myY = this.yRank.get('me') ?? me.rank;
      for (const x of rows) {
        if (x.me || !x.r) continue;
        const y = this.yRank.get(x.id);
        if (y === undefined) continue;
        const r = x.r;
        const notable = !!r.no || r.rel.n > 0 || r.rel.comp >= 40 || x.rank <= 10 || Math.abs(x.rank - me.rank) <= 1;
        if (!notable) continue;
        const flip = (y < myY && x.rank > me.rank) ? 1 : (y > myY && x.rank < me.rank) ? -1 : 0;
        if (!flip) continue;
        // 抜きつ抜かれつの繰り返しで知らせが増えすぎないように：差が0.5%未満は知らせず、同じ相手は30日に1回
        if (Math.abs(nw - r.nw) < Math.max(nw, r.nw) * 0.005) continue;
        if ((st.cool[`ot:${r.id}`] ?? -1) > day) continue;
        st.cool[`ot:${r.id}`] = day + 30;
        this.onOvertake(r, flip === 1, nw);
      }
      // 首位の交代
      const top = rows[0];
      const yTop = [...this.yRank.entries()].find(([, v]) => v === 1)?.[0];
      if (yTop && top && top.id !== yTop) {
        const prev = yTop === 'me' ? 'あなた' : this.rival(yTop)?.nm ?? '前の首位';
        if (top.me) { this.news({ t: 'あなたが資産家ランキングの首位に', b: `${prev}を抜いて、世界一の資産家になりました。`, lv: 3, tone: 'pos', go: '/rivals' }); grant(this, 'top1'); }
        else if (top.r) { this.news({ t: `資産家ランキングの首位が交代：${top.r.nm}`, b: `${prev}を抜いた。純資産 ${man(top.nw)}。`, lv: 2, rid: top.id, tone: 'neu', go: '/rivals' }); this.pushEvent(EVENT_MAP.topChange, top.r, { prev, nw: Math.round(top.nw) }); }
      }
    }
    if (me.rank <= 10) grant(this, 'top10');
    this.yRank = new Map(rows.map((x) => [x.id, x.rank]));
  }
  private onOvertake(r: Rival, up: boolean, nw: number) {
    const gap = Math.abs(nw - r.nw);
    if (up) {
      this.st.ach.pass = (this.st.ach.pass ?? 0) + 1;
      if (r.no) this.st.ach[`pass:${r.no}`] = 1;
      bump(this, r, { comp: 5 }, 'あなたに資産額で抜かれた');
      this.news({ t: `あなたが${r.nm}を抜いて${this.st.me.rank}位に`, b: `差は${man(gap)}。`, lv: 1, rid: r.id, tone: 'pos', go: `/rivals/p/${r.id}` });
    } else {
      this.news({ t: `${r.nm}があなたを抜いて${r.rank}位に`, b: `差は${man(gap)}。`, lv: 1, rid: r.id, tone: 'neg', go: `/rivals/p/${r.id}` });
    }
    if (r.no || r.rel.n > 0 || r.rel.comp >= 50) this.pushEvent(EVENT_MAP.overtake, r, { up: up ? 1 : 0, gap: Math.round(gap) });
  }

  /** 月の記録（純資産の推移・月間/年間の成績） */
  private monthRecord(day: number) {
    const st = this.st;
    const rec = (h: [number, number, number][], hy: [number, number, number][], p: [number, number, number]) => {
      h.push(p);
      if (h.length > 24) { const old = h.splice(0, h.length - 24); for (const x of old) if (!hy.length || x[0] - hy[hy.length - 1][0] >= YEAR) hy.push(x); if (hy.length > 120) hy.splice(0, hy.length - 120); }
    };
    // 運用の成績（外部の資金の出入りを除く。修正ディーツ法）
    const ret = (nw: number, fl: number, a: { nw: number; fl: number }) => { const f = fl - a.fl; const base = a.nw + f / 2; return base > 0 ? (nw - a.nw - f) / base : 0; };
    for (const r of st.list) {
      compact(r, day);
      if (r.st === 'retired') continue;
      r.mchg = ret(r.nw, r.fl, r.m0);
      r.m0 = { d: day, nw: r.nw, fl: r.fl };
      const ago = r.h.find((x) => day - x[0] <= YEAR) ?? r.h[0];
      if (ago) r.ret = ret(r.nw, r.fl, { nw: ago[1], fl: ago[2] });
      rec(r.h, r.hy, [day, r.nw, Math.round(r.fl)]);
      r.prank = r.rank;
      if (day - r.y0.d >= YEAR) r.y0 = { d: day, nw: r.nw, fl: r.fl };
      // 大きな損失（1か月で30%以上）
      if (r.mchg < -0.3 && r.nw > 1e6 && r.st === 'active') this.pushEvent(EVENT_MAP.stockLoss, r, { pct: Math.round(-r.mchg * 100) / 100, why: lossWhy(r) });
      this.nowText(r);
    }
    const me = st.me, nw = this.g.totalAssets();
    me.mchg = ret(nw, me.fl, me.m0);
    me.m0 = { d: day, nw, fl: me.fl };
    const ago = me.h.find((x) => day - x[0] <= YEAR) ?? me.h[0];
    if (ago) me.ret = ret(nw, me.fl, { nw: ago[1], fl: ago[2] });
    rec(me.h, me.hy, [day, Math.round(nw), Math.round(me.fl)]);
    me.prank = me.rank;
  }
  private nowText(r: Rival) {
    if (r.st !== 'active') return;
    const sh = sheet(this, r);
    const parts: [number, string][] = [[sh.st + sh.fd, '株式'], [sh.es, '不動産'], [sh.bz, '事業'], [sh.vc, 'ベンチャー投資'], [sh.cash + sh.dep + sh.bd, '現金・債券']];
    parts.sort((a, b) => b[0] - a[0]);
    const main = parts[0][1];
    r.now = r.mchg > 0.08 ? `${main}が好調で資産を伸ばしている` : r.mchg < -0.08 ? `${main}の値下がりで苦しんでいる` : r.ap > 0 ? '資金繰りに追われている' : `${main}を中心に運用している`;
  }

  /** 年の処理の後：後継者の紹介・引退の知らせ */
  private afterYear(before: Set<string>) {
    for (const r of this.st.list) {
      if (!before.has(r.id) && r.from) { const o = this.rival(r.from); if (o && (o.rel.n > 0 || o.no)) this.pushEvent(EVENT_MAP.heir, r, {}); }
      if (r.st === 'retired' && r.out && r.out.d === this.day && (r.rel.n > 0 || r.no)) this.pushEvent(EVENT_MAP.retireEv, r, {});
    }
  }

  // ================= イベント =================
  private evOk(): boolean { return this.g.decisionsOn || this.autoEv; }
  private ctx(): Ctx {
    const g = this.g;
    const firm = g.firm?.active().find((f) => g.firm.controls(f));
    return { firm, sec: firm ? (FIRM_IND[firm.ind]?.sector as SectorId) : undefined, nw: g.totalAssets(), cash: g.s.cash, active: this.st.list.filter((r) => r.st === 'active' || r.st === 'employee') };
  }
  private stepEvents(day: number) {
    if (!this.evOk()) return;
    const st = this.st;
    const m = Math.floor(day / MONTH);
    if (st.evm.m !== m) st.evm = { m, n: 0 };
    if (day % 5 !== 2) return;
    if (st.evm.n >= EV_PER_MONTH[st.diff]) return;
    if (this.openCards() >= 3) return;
    // 序盤は控えめに
    if (day - st.start < 10) return;
    if (this.rnd() > 0.55) return;
    const hit = rollEvent(this, this.ctx());
    if (hit) this.pushEvent(hit.def, hit.r, hit.d);
  }
  private openCards() { return dqOf(this.g).q.filter((c) => c.kind === 'rv' || c.kind === 'rvs').length; }
  /** イベントのカードを出す（間隔を守る）。判断の仕組みを使わないときは、期限切れの選択で自動処理する（試験用） */
  pushEvent(def: EvDef, r: Rival, d: Record<string, number | string>) {
    if (!this.evOk()) return;
    const st = this.st;
    const key = `${def.id}:${r.id}`;
    if ((st.cool[key] ?? -1) > this.day) return;
    st.cool[key] = this.day + def.cool;
    st.cool[def.id] = this.day + Math.min(30, Math.round(def.cool / 6));
    st.evm.n++;
    st.stat.ev[def.id] = (st.stat.ev[def.id] ?? 0) + 1;
    const data = { ...d, ev: def.id, rid: r.id };
    if (!this.g.decisionsOn) { this.runEv(def, r, data, def.dflt); return; }
    const c = def.card(this, r, data);
    pushCrisis(this.g, { kind: 'rv', cat: 'rival', sev: c.major ? 'major' : 'important', icon: c.icon ?? 'users', title: c.title, why: c.why, now: c.now, impact: c.impact, choices: [], advice: c.advice, go: c.go ?? { path: `/rivals/p/${r.id}`, label: '人物の詳細' }, data, until: this.day + def.until, dflt: def.dflt });
  }
  private runEv(def: EvDef, r: Rival, data: Record<string, number | string>, ch: string): EvOut {
    const out = def.run(this, r, data, ch);
    if (out.ok) ripple(this, r, out.tone === 'pos' ? 3 : out.tone === 'neg' ? -2 : 0);
    return out;
  }
  /** 判断の画面のカード（選択肢は今の状況で作り直す） */
  cardOf(c: Crisis): Decision | null {
    if (c.kind === 'rvjoin') return { ...c, choices: [
      { id: 'join', label: '参加する', pros: ['ライバルと順位を競える', '交流・対決・イベントが始まる'], cons: ['あなたの資産・会社・保有株は変わりません'] },
      { id: 'later', label: 'あとで決める', pros: ['設定の画面からいつでも参加できる'], cons: [] },
      { id: 'no', label: '参加しない', pros: ['今までどおり遊べる'], cons: ['ランキングと人物の交流は使えない（設定から変更できる）'] },
    ], advice: '参加すると、この日から活動が始まります（過去にさかのぼった計算はしません）' };
    const r = this.rival(String(c.data.rid));
    if (c.kind === 'rvs') {
      const s = this.st.stories.find((x) => x.id === Number(c.data.sid));
      const def = s ? STORY_MAP[s.k] : undefined;
      const stg = s && def ? def.stages[s.stage] : undefined;
      if (!s || !r || !stg?.card) return null;
      const x = stg.card(this, s, r);
      return { ...c, title: x.title, why: x.why, now: x.now, impact: x.impact, choices: x.choices, advice: x.advice, go: x.go ?? c.go, icon: x.icon ?? c.icon };
    }
    const def = EVENT_MAP[String(c.data.ev)];
    if (!def || !r) return null;
    const x = def.card(this, r, c.data);
    return { ...c, title: x.title, why: x.why, now: x.now, impact: x.impact, choices: x.choices, advice: x.advice, go: x.go ?? c.go, icon: x.icon ?? c.icon };
  }
  runCrisis(c: Crisis, choice: string): Outcome {
    if (c.kind === 'rvjoin') {
      if (choice === 'join') { this.join(); return { ok: true, text: `資産家ランキングに参加しました（${this.st.me.rank}位／${this.st.me.n}人）`, tone: 'pos' }; }
      if (choice === 'no') { this.decline(); return { ok: true, text: '参加しませんでした（設定の画面から参加できます）', tone: 'neu' }; }
      this.st.cool.rvjoin = this.day + 60; this.st.ask = true; return { ok: true, text: 'あとで決めます', tone: 'neu' };
    }
    const r = this.rival(String(c.data.rid));
    if (!r) return { ok: true, text: '相手はもういません', tone: 'neu' };
    if (c.kind === 'rvs') {
      const s = this.st.stories.find((x) => x.id === Number(c.data.sid));
      const def = s ? STORY_MAP[s.k] : undefined;
      const stg = s && def ? def.stages[s.stage] : undefined;
      if (!s || !def || !stg?.run) return { ok: true, text: '話は終わっています', tone: 'neu' };
      const out = stg.run(this, s, r, choice);
      if (!out.ok) return out;
      s.log.unshift({ d: this.day, t: `${def.name}：${out.text.slice(0, 60)}` });
      this.advanceStory(s, stg.next);
      return out;
    }
    const def = EVENT_MAP[String(c.data.ev)];
    if (!def) return { ok: true, text: '確認しました', tone: 'neu' };
    return this.runEv(def, r, c.data, choice);
  }
  private askJoin() {
    if ((this.st.cool.rvjoin ?? -1) > this.day) return;
    pushCrisis(this.g, { kind: 'rvjoin', cat: 'rival', sev: 'important', icon: 'trophy', title: '新機能：ライバルと資産家ランキング', why: '個性のある投資家・経営者が、実際に株や不動産、事業で資産を増やし、あなたと順位を競う機能が加わりました', now: 'このセーブではまだ参加していません', impact: '参加すると、この日から活動が始まります。あなたの資産は変わりません', choices: [], advice: '', data: {}, until: this.day + 30, dflt: 'later' });
  }
  /** 判断の仕組みが止まっている間に残ったカードは、期限で閉じる（判断の仕組みが動いていれば detectDaily が閉じる） */
  private expireCards() {
    if (this.g.decisionsOn) return;
    const q = dqOf(this.g).q;
    for (const c of q.filter((x) => (x.kind === 'rv' || x.kind === 'rvs') && this.day > x.until)) { this.runCrisis(c, c.dflt); dqOf(this.g).q = dqOf(this.g).q.filter((x) => x !== c); }
  }

  // ================= 連続イベント =================
  private stepStories(day: number) {
    if (!this.evOk()) return;
    const st = this.st;
    // 新しい話（月1回・同時に3本まで）
    if (day % MONTH === 7 && st.stories.filter((s) => !s.done).length < 3) {
      for (const def of STORIES) {
        if (!def.repeat && st.stories.some((s) => s.k === def.k)) continue;
        const r = def.start(this);
        if (!r) continue;
        if (def.repeat && st.stories.some((s) => s.k === def.k && s.rid === r.id && !s.done)) continue;
        st.stories.push({ id: st.nid++, k: def.k, rid: r.id, stage: 0, next: day + 3, data: {}, log: [{ d: day, t: `${def.name}：始まり` }] });
        st.stat.ev[`story:${def.k}`] = (st.stat.ev[`story:${def.k}`] ?? 0) + 1;
        break;
      }
    }
    for (const s of st.stories) {
      if (s.done || s.next > day) continue;
      const def = STORY_MAP[s.k];
      const r = this.rival(s.rid);
      const stg = def?.stages[s.stage];
      if (!def || !r || !stg) { s.done = true; continue; }
      if (r.st === 'retired' && s.k !== 'shinonome') { s.done = true; continue; }
      if (stg.at && !stg.at(this, s, r)) {
        s.next = day + 10;
        if (day - (s.log[0]?.d ?? day) > 600) s.done = true;
        continue;
      }
      if (stg.act && stg.act(this, s, r) === false) { s.done = true; s.log.unshift({ d: day, t: `${def.name}：終わり` }); continue; }
      if (stg.card && stg.run) {
        if (!this.g.decisionsOn) { const out = stg.run(this, s, r, stg.dflt ?? 'no'); s.log.unshift({ d: day, t: `${def.name}：${out.text.slice(0, 60)}` }); this.advanceStory(s, stg.next); continue; }
        s.next = Infinity; // 回答を待つ
        const x = stg.card(this, s, r);
        pushCrisis(this.g, { kind: 'rvs', cat: 'rival', sev: 'important', icon: x.icon ?? 'users', title: x.title, why: x.why, now: x.now, impact: x.impact, choices: [], advice: x.advice, go: x.go ?? { path: `/rivals/p/${r.id}`, label: '人物の詳細' }, data: { sid: s.id, rid: r.id, st: s.stage }, until: day + 15, dflt: stg.dflt ?? 'no' });
        continue;
      }
      s.log.unshift({ d: day, t: `${def.name}：第${s.stage + 1}段階` });
      this.advanceStory(s, stg.next);
    }
    if (st.stories.length > 40) st.stories = st.stories.filter((s) => !s.done || day - (s.log[0]?.d ?? 0) < 960);
  }
  private advanceStory(s: RivalState['stories'][number], next: number) {
    const def = STORY_MAP[s.k];
    s.stage++;
    if (!def || s.stage >= def.stages.length) { s.done = true; s.next = Infinity; return; }
    s.next = this.day + Math.max(1, next);
  }

  // ================= 画面から使う操作 =================
  act(id: string, a: ActId, opt: Parameters<typeof doAct>[3] = {}): ActRes {
    const r = this.rival(id);
    if (!r) return { ok: false, text: '人物が見つかりません', tone: 'neu' };
    if (!this.g.guard?.(`rv:${id}:${a}`, 400)) return { ok: false, text: '処理中です', tone: 'neu' };
    const out = doAct(this, r, a, opt);
    if (out.ok) ripple(this, r, out.tone === 'pos' ? 3 : 0);
    this.sheets.clear();
    this.g.afterChange();
    return out;
  }
  /** 対決を申し込む（相手が受けたら始まる）。accepted は相手が申し込んだとき */
  startChallenge(id: string, kind: ChKind, days: number, accepted = false): Challenge | null {
    const r = this.rival(id);
    if (!r || this.st.ch) return null;
    if (!accepted) { const res = doAct(this, r, 'duel'); if (!res.ok) return null; }
    const c = doStart(this, r, kind, days);
    this.g.afterChange();
    return c;
  }
  /** 申し込みの結果を返す版（画面用） */
  challenge(id: string, kind: ChKind, days: number): ActRes {
    const r = this.rival(id);
    if (!r) return { ok: false, text: '人物が見つかりません', tone: 'neu' };
    if (this.st.ch) return { ok: false, text: '対決は同時に1つまでです', tone: 'neu' };
    const res = doAct(this, r, 'duel');
    if (!res.ok) { this.g.afterChange(); return res; }
    doStart(this, r, kind, days);
    this.g.afterChange();
    return res;
  }
  quitChallenge() { quitChallenge(this); this.g.afterChange(); }
  sellStake(bid: string): ActRes {
    // 買い取った会社（あなたが持ち主）は、設立者か、ほかの資産家に売る
    const pb = this.st.pbiz.find((b) => b.id === bid);
    if (pb) return this.sellOwned(pb);
    const out = doSellStake(this, bid);
    this.g.afterChange();
    return out;
  }
  private sellOwned(b: RBiz): ActRes {
    const eq = bizEquity(this.view(), b);
    const price = Math.floor(Math.max(0, eq) * b.pOwn * 0.9);
    const founder = b.fd ? this.rival(b.fd) : undefined;
    const r = founder && founder.st === 'active' && founder.cash >= price ? founder : this.st.list.filter((o) => o.st === 'active' && o.cash > price * 1.5).sort((x, y) => y.cash - x.cash)[0];
    if (price <= 0) { b.st = 'closed'; b.pOwn = 0; this.g.afterChange(); return { ok: true, text: '価値のない持分を整理しました', tone: 'neu' }; }
    if (!r || !rPay(r, price)) return { ok: false, text: `買い手が見つかりませんでした（評価の9割 ${man(price)}）`, tone: 'neg' };
    this.g.earnCash(price, 'rival', `${b.nm}を${r.nm}に売却`);
    this.g.applyTax(price - (b.pCost ?? 0));
    b.own = b.pOwn; b.pOwn = 0; b.pCost = 0;
    this.st.pbiz = this.st.pbiz.filter((x) => x !== b);
    r.biz.push(b);
    this.logTrade(r, `${b.nm}をあなたから${man(price)}で買収`);
    this.g.afterChange();
    return { ok: true, text: `${b.nm}を${r.nm}に${man(price)}で売却しました`, tone: 'pos' };
  }
  /** 返済できないライバルから取り立てる：資産を売らせて、払えるだけ払わせる（その場で） */
  collectNow(r: Rival, amt: number) {
    let left = amt;
    const payOut = () => { const x = Math.min(left, r.cash); if (x > 0) { r.cash -= x; left -= x; this.g.earnCash(x, 'rival', `${r.nm}からの取り立て`); } };
    payOut();
    if (left > 0) { r.dep -= Math.min(r.dep, left); }
    for (const p of [...r.pos]) { if (left <= 0) break; sell(this, r, p.cid, p.q, '借金の取り立て', false); payOut(); }
    for (const p of [...r.prop]) { if (left <= 0) break; sellProp(this, r, p, '借金の取り立て'); payOut(); }
    if (left > 0) r.loans.push({ id: `${r.id}L${this.st.nid++}`, bal: left, rate: 2, pay: Math.ceil(left / 24), kind: 'player' });
  }
  forceSellProp(r: Rival, pid: string) { const p = r.prop.find((x) => x.id === pid); if (p) sellProp(this, r, p, '資金繰りのため'); }
  /** 引退して後継者に引き継ぐ（連続イベント用。mode で後継者の性格を選ぶ） */
  retireWithHeir(r: Rival, why: string, mode: 'steady' | 'reform'): Rival | null {
    const h = retire(this, r, why);
    if (h) { if (mode === 'reform') { h.ab.risk = clamp(h.ab.risk + 15, 10, 95); h.ab.amb = clamp(h.ab.amb + 10, 10, 95); h.pers = ['改革派', '野心家']; } else { h.ab.risk = clamp(h.ab.risk - 10, 10, 95); h.ab.pat = clamp(h.ab.pat + 10, 10, 95); h.pers = ['慎重', '堅実']; } }
    void heirOf;
    return h;
  }

  // ================= 会社の提案（firm/sim.ts から） =================
  /** ライバルが代金を払う（マイナスは返金） */
  rivalPay(rid: string, amount: number): boolean {
    const r = this.rival(rid);
    if (!r) return false;
    if (amount < 0) { rEarn(r, -amount); return true; }
    if (r.cash < amount && r.dep > 0) { const x = Math.min(r.dep, amount - r.cash); r.dep -= x; r.cash += x; }
    return rPay(r, amount);
  }
  rivalDone(rid: string, kind: 'invest' | 'buyout', f: Firm, amount: number, holder: string) {
    const r = this.rival(rid);
    if (!r) return;
    if (kind === 'invest') {
      r.pf.push({ fid: f.id, holder, cost: amount, val: amount });
      bump(this, r, { trust: 6, like: 4 }, `${f.name}に出資した`, 'pfInv');
      this.logTrade(r, `${f.name}に${man(amount)}を出資`);
      this.news({ t: `${sur(r)}、あなたの${f.name}に出資`, b: `出資額 ${man(amount)}。`, lv: 2, rid: r.id, tone: 'pos', go: `/rivals/p/${r.id}` });
    } else {
      // 買収した会社をライバルの事業として持つ（売上・利益率は会社の実績から）
      const m = metrics(f);
      const sec = (FIRM_IND[f.ind]?.sector ?? 'industrial') as SectorId;
      r.biz.push({ id: `${r.id}B${this.st.nid++}`, nm: f.name, sec, kind: 'firm', rev: Math.max(0, m.rev), mg: m.rev > 0 ? clamp(m.op / m.rev, -0.5, 0.45) : 0, g: clamp(m.growth, -0.2, 0.5), own: 1, pOwn: 0, xo: [], cash: Math.max(0, f.cash), debt: Math.max(0, m.debt), emp: f.emp, d: this.day, st: 'run', val: amount, rh: [], fd: 'me' });
      this.st.ach.soldToRival = (this.st.ach.soldToRival ?? 0) + 1;
      this.logTrade(r, `あなたの${f.name}を${man(amount)}で買収`);
      this.remember(r, 'boughtMine', `あなたから${f.name}を買った`, 1);
      this.news({ t: `${sur(r)}、あなたの${f.name}を買収`, b: `買収額 ${man(amount)}。`, lv: 3, rid: r.id, tone: 'neu', go: `/rivals/p/${r.id}` });
    }
  }

  // ================= 記録（Game.ledger から） =================
  onLedger(cat: LedgerCat, amount: number) {
    const me = this.st?.me;
    if (!me) return;
    if (LABOR.includes(cat)) me.fl += amount;
    else if (cat === 'dividend') me.div += amount;
    else if (cat === 'rent' || cat === 'estateOp') me.rent += amount;
  }

  // ================= 画面用の読み取り =================
  ranking(): RankRow[] {
    if (this.rowsDay !== this.day || !this.rows.length) { this.rows = rankAll(this, this.g.totalAssets()); this.rowsDay = this.day; }
    return this.rows;
  }
  sheetOf(r: Rival): Sheet {
    if (this.sheetsDay !== this.day) { this.sheets.clear(); this.sheetsDay = this.day; }
    let x = this.sheets.get(r.id);
    if (!x) { x = sheet(this, r); this.sheets.set(r.id, x); }
    return x;
  }
  /** プレイヤーが持つライバル関連の資産（持分・貸付） */
  mine(): { biz: { b: RBiz; r?: Rival; val: number }[]; loans: { r: Rival; bal: number; rate: number }[]; debts: (PDebt & { r?: Rival })[] } {
    const v = this.view();
    const biz: { b: RBiz; r?: Rival; val: number }[] = [];
    for (const r of this.st.list) for (const b of r.biz) if (b.pOwn > 0 && b.st !== 'closed') biz.push({ b, r, val: Math.max(0, bizEquity(v, b)) * b.pOwn });
    for (const b of this.st.pbiz) if (b.st !== 'closed') biz.push({ b, r: b.fd ? this.rival(b.fd) : undefined, val: Math.max(0, bizEquity(v, b)) * b.pOwn });
    const loans: { r: Rival; bal: number; rate: number }[] = [];
    for (const r of this.st.list) for (const l of r.loans) if (l.kind === 'player') loans.push({ r, bal: l.bal, rate: l.rate });
    return { biz, loans, debts: this.st.pdebt.map((d) => ({ ...d, r: this.rival(d.rid) })) };
  }
  activeCount() { return this.st.list.filter(inRanking).length; }

  // ================= Extension =================
  assets(): number {
    const st = this.h.s.rv;
    if (!st || !st.list.length && !st.pbiz.length) return 0;
    const v = this.view();
    let x = 0;
    for (const r of st.list) {
      for (const b of r.biz) if (b.pOwn > 0 && b.st !== 'closed') x += Math.max(0, bizEquity(v, b)) * b.pOwn;
      for (const l of r.loans) if (l.kind === 'player') x += l.bal;
    }
    for (const b of st.pbiz) if (b.st !== 'closed') x += Math.max(0, bizEquity(v, b)) * b.pOwn;
    return x;
  }
  liabilities(): number { const st = this.h.s.rv; return st ? st.pdebt.reduce((a, d) => a + d.bal, 0) : 0; }
  calendar(from: number, to: number): CalEvent[] {
    const out: CalEvent[] = [];
    const st = this.h.s.rv;
    if (!st?.on) return out;
    if (st.ch && st.ch.d1 >= from && st.ch.d1 <= to) out.push({ day: st.ch.d1, kind: 'event', label: `対決の決着（${this.rival(st.ch.rid)?.nm ?? ''}）`, route: '/rivals/duel', important: true });
    if (st.pdebt.length) for (let d = Math.ceil(from / MONTH) * MONTH; d <= to; d += MONTH) out.push({ day: d, kind: 'loan', label: 'ライバルへの返済', route: '/rivals/mine' });
    return out;
  }
}

/** 大きな損失の理由（実際の保有から） */
function lossWhy(r: Rival): string {
  if (r.loans.some((l) => l.kind === 'margin')) return '借入で買った株が値下がりした';
  if (r.prop.length && r.prop.some((p) => p.occ < 0.7)) return '不動産の空室と地価の下落が重なった';
  if (r.biz.some((b) => b.st !== 'closed' && b.mg < 0)) return '事業が赤字に転落した';
  if (r.pos.length && r.pos.length <= 3) return '少ない銘柄に集中していた株が値下がりした';
  return '保有資産の値下がりが重なった';
}
