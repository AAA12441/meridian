// ベンチャー投資・未上場株式（v29・セーブ v34）。Extension として Game につながる。
// ・世界各国でベンチャー企業が生まれ、月1回（会社ごとに日をずらす）成長を計算する（core.ts）。乱数は独自の s.vc.rs（世界経済・メインの乱数は使わない）
// ・資金調達ラウンドは1か月募集し、締め切りで新株を発行する。プレイヤーの申込金は申込のときに現金から払い、締め切りで株数が決まる（端数は返金）
// ・お金の動きは必ず g.payCash / g.earnCash（取引履歴の区分 'venture'・VCの報酬 'vcfee'）。売却益・損失は g.applyTax で株式と同じ扱い
// ・上場した会社は株式市場の銘柄になり、プレイヤーの未上場株は保有株に引き継ぐ（取得価額もそのまま。ロックアップ中は売れない）。
//   引き継いだ時点で未上場株の保有（pos）を消すので、資産の二重計上はない
// ・毎日の処理は stepDay で1日1回（lastDay）。ゲームの速さに関係なく同じ日数なら同じ結果になる
import type { CalEvent } from '../calendar';
import type { ExtHost, Extension } from '../ext';
import type { Game } from '../game';
import { SeededRng } from '../rng';
import { pushSideNews } from '../news';
import { CYCLES } from '../data';
import { HOME } from '../wx/countries';
import type { CountryId, IndustryId } from '../wx/types';
import { WORLD, WORLD_MAP, detailOf, flagEmoji } from '../wx/world/registry';
import type { CountryView } from '../wx/world/lite';
import { closeRound, exitPps, exitTo, fmtOku, gauss, markOf, markPps, monthStep, newVenture, NEUTRAL, pickSector, trueVal, TUNE, type BirthCtx, type Climate, type CoreEnv } from './core';
import { ATTR_NAME, MONTH, RESEARCH, SEC, SECS, STAGES, UNICORN, YEAR } from './data';
import type { AttrKey, DoneRec, PlayerExit, Pos, Research, Round, Stage, VcFund, VcState, Venture, VSec } from './types';

type R<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const ng = (error: string): { ok: false; error: string } => ({ ok: false, error });
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const man = (v: number) => `${Math.round(v / 1e4).toLocaleString('ja-JP')}万円`;

/** 未上場のまま残す会社の数の上限（古い出口の記録から消す） */
const KEEP_EXITED = 40;
/** ロックアップ（上場後に売れない期間） */
export const LOCKUP_DAYS = 90;
/** VCファンドを作れる条件 */
export const FUND_UNLOCK = { net: 3e8, deals: 3 };
export const STAFF_PAY = 80e4;

export function newVcState(seed: number, day: number): VcState {
  const r = new SeededRng(((seed >>> 0) ^ 0x7e_c0_00_29) >>> 0);
  return {
    v: 1, rs: r.s, lastDay: day - 1, nid: 1, cos: [], pos: [], res: {}, lock: {}, log: [], done: [],
    stats: { born: 0, ipo: 0, acq: 0, dead: 0, liq: 0, unicorn: 0, jobs: {}, valCreated: 0 },
    watch: [], rep: 10, funds: [], newsSeq: 0, seen: {},
  };
}

/** 誕生する国の重み（世界の国のデータから。技術力・経済規模・政治の安定） */
function birthWeights(views: CountryView[] | null): { iso: string; w: number; ctx: BirthCtx; tags: string[] }[] {
  const out: { iso: string; w: number; ctx: BirthCtx; tags: string[] }[] = [];
  for (const d of WORLD) {
    if (d.kind !== 's' && d.kind !== 'r') continue;
    const v = views?.find((x) => x.iso === d.iso);
    const gdp = v ? v.gdpUsd : d.gdpUsd, tech = v ? v.tech : d.tech, stab = v ? v.stab : d.stab, growth = v ? v.growth : d.growth;
    if (gdp < 20 || tech < 35) continue;
    const w = Math.pow(gdp, 0.6) * Math.pow(tech / 60, 3) * clamp(stab / 60, 0.3, 1.4) * (1 + clamp(growth, -3, 8) / 15) * (d.iso === 'JP' ? 1.6 : 1);
    out.push({ iso: d.iso, w, ctx: { iso: d.iso, tech, stab, growth, jp: d.iso === 'JP' }, tags: d.inds });
  }
  return out;
}

export interface VentureRow {
  v: Venture;
  /** プレイヤーの保有（個人＋ファンド） */
  mine?: { sh: number; cost: number; val: number; pct: number };
}

export class VentureSim implements Extension {
  private r: SeededRng;
  /** 1日ごとの景気の計算の使い回し（保存しない） */
  private cache: { day: number; base: Omit<Climate, 'heat' | 'ctry' | 'sub'>; heat: Partial<Record<VSec, number>>; ctry: Record<string, number>; sub: Record<string, number> } | null = null;
  constructor(private g: Game, private h: ExtHost) {
    if (!h.s.vc) {
      h.s.vc = newVcState(h.s.seed, h.day);
      this.r = new SeededRng(this.st.rs);
      this.warmUp();
    } else this.r = new SeededRng(this.st.rs);
    const st = this.st;
    st.funds ??= []; st.seen ??= {}; st.watch ??= []; st.lock ??= {};
  }
  get st(): VcState { return this.h.s.vc!; }
  get day() { return this.h.day; }
  rnd = () => { const x = this.r.next(); this.st.rs = this.r.s; return x; };

  // ================= 環境（世界経済から） =================
  private climBase() {
    const day = this.day;
    if (this.cache?.day === day) return this.cache;
    const s = this.g.s, e = s.economy;
    const wx = this.g.wx?.ready ? this.g.wx : null;
    const w = wx?.w;
    const dd = w ? w.world.stk / Math.max(1, w.world.stkHigh) - 1 : 0;
    const us = wx ? wx.country('armelia') : null;
    const rate = (e.rate + (us?.rate ?? e.rate)) / 2;
    const cyc = CYCLES[e.state];
    const sent = clamp(e.sentiment, -1, 1);
    // 株価の下落は「高値からの下げ」を上限つきで使う（長い下げ相場で何年も資金が止まらないように）
    const ddc = Math.max(dd, -0.35);
    const rt = clamp(rate - 2.5, -2.5, 4);
    const fund = clamp(1 + sent * 0.25 + ddc * 0.7 - rt * 0.05 - ((w?.tension ?? 0.25) - 0.25) * 0.3 + (cyc?.name?.includes('好況') ? 0.06 : 0), 0.6, 1.4);
    const val = clamp(Math.exp(sent * 0.3 + ddc * 0.6 - rt * 0.04), 0.6, 1.6);
    const ipo = clamp(0.55 + sent * 0.35 + ddc * 1.2 - rt * 0.04, 0.05, 1);
    const heat: Partial<Record<VSec, number>> = {};
    for (const d of SECS) {
      const ind = w?.inds.find((x) => x.id === d.ind);
      if (!ind) { heat[d.id] = 0; continue; }
      const stg = ind.stage === 'surge' ? 0.45 : ind.stage === 'growth' || ind.stage === 'regrowth' ? 0.2 : ind.stage === 'glut' ? -0.3 : ind.stage === 'decline' ? -0.45 : 0;
      heat[d.id] = clamp(stg + (ind.val - 1) * 1.2 + ind.shock / 25 + (ind.g - ind.trend * 100) / 40, -1, 1);
    }
    const ctry: Record<string, number> = {}, sub: Record<string, number> = {};
    const views = wx ? wx.viewsCached() : null;
    if (views) for (const v of views) ctry[v.iso] = clamp((v.growth - 2.5) / 5 + (v.tech - 60) / 80 + (v.stab - 60) / 120, -1, 1);
    if (w) for (const c of w.countries) {
      const iso = WORLD.find((d) => d.detail === c.id)?.iso;
      if (!iso) continue;
      sub[iso] = c.policies.some((p) => (p.kind === 'chips' || p.kind === 'green' || p.kind === 'subsidy' || p.kind === 'stimulus') && p.end >= day) ? 1 : 0.3;
    }
    this.cache = { day, base: { fund, val, ipo }, heat, ctry, sub };
    return this.cache;
  }
  clim(v: Venture): Climate {
    const c = this.climBase();
    return { ...c.base, heat: c.heat[v.sec] ?? 0, ctry: c.ctry[v.iso] ?? 0, sub: c.sub[v.iso] ?? 0.3 };
  }
  /** 画面用：資金調達の環境と業界の勢い（公開情報） */
  climate() { const c = this.climBase(); return { ...c.base, heat: { ...c.heat } as Record<VSec, number> }; }

  // ================= 開始時：過去6年分の会社をつくる =================
  private warmUp() {
    const st = this.st;
    const used = new Set<string>();
    const ws = birthWeights(null);
    const start = this.day - 6 * YEAR;
    const cos: Venture[] = [];
    for (let m = 0; m < 6 * 12; m++) {
      const day = start + m * MONTH;
      const n = Math.round(TUNE.births * (0.8 + this.rnd() * 0.4));
      for (let k = 0; k < n; k++) cos.push(this.born(day, used, ws, NEUTRAL));
      const env: CoreEnv = { rnd: this.rnd, day, clim: () => NEUTRAL };
      for (const v of cos) {
        if (v.status !== 'active') continue;
        if (v.r && day >= v.r.close) closeRound(v, env);
        monthStep(v, env);
      }
    }
    // 開始前に終わった会社は記録だけ残す（上場した会社は市場に加えない）
    for (const v of cos) {
      if (v.status === 'active') { v.ipoDay = undefined; st.cos.push(v); continue; }
      if (v.rounds.length && v.exit && v.exit.k !== 'dead') st.done.push(this.doneRec(v));
    }
    st.done = st.done.sort((a, b) => b.d - a.d).slice(0, 80);
    // 募集中のラウンドの日付を今日に合わせる（開始直後から投資できる）
    for (const v of st.cos) if (v.r) { const left = v.r.close - v.r.open; v.r.open = this.day; v.r.close = this.day + Math.max(5, Math.min(MONTH, left)); }
    st.stats.born = st.cos.length;
  }
  private born(day: number, used: Set<string>, ws: ReturnType<typeof birthWeights>, cl: Climate): Venture {
    let x = this.rnd() * ws.reduce((a, b) => a + b.w, 0);
    let c = ws[0];
    for (const w of ws) { x -= w.w; if (x < 0) { c = w; break; } }
    const heat = (s: VSec) => (this.cache?.heat[s] ?? 0);
    const sec = pickSector(this.rnd, c.tags, c.ctx.tech, heat);
    const id = `v${this.st.nid++}`;
    return newVenture(id, sec, c.ctx, day, this.rnd, used, { ...cl, heat: heat(sec) });
  }

  // ================= 毎日の処理 =================
  stepDay(day: number): void {
    const st = this.st;
    if (day <= st.lastDay) return;
    for (let d = st.lastDay + 1; d <= day; d++) this.oneDay(d);
    st.lastDay = day;
  }
  stepTick(): void { /* 日次でまとめて処理する */ }

  private oneDay(day: number) {
    const st = this.st;
    const env: CoreEnv = { rnd: this.rnd, day, clim: (v) => this.clim(v) };
    // 誕生（月初）
    if (day % MONTH === 0) {
      const b = this.climBase().base;
      const n = Math.max(1, Math.round(TUNE.births * (0.75 + this.rnd() * 0.5) * clamp(0.6 + b.fund * 0.4, 0.6, 1.3)));
      const used = new Set(st.cos.map((v) => v.n));
      const ws = birthWeights(this.g.wx?.ready ? this.g.wx.viewsCached() : null);
      for (let k = 0; k < n; k++) { const v = this.born(day, used, ws, this.clim({ sec: 'ai', iso: 'JP' } as Venture)); st.cos.push(v); st.stats.born++; }
    }
    // ラウンドの締め切り（毎日）・月次の成長（会社ごとの日）
    for (const v of st.cos) {
      if (v.status !== 'active') continue;
      if (v.r && day >= v.r.close) this.close(v, env);
      if (day % MONTH !== v.md) continue;
      const before = v.r;
      const stBefore = v.st;
      const o = monthStep(v, env);
      // 不正の発覚で募集中のラウンドは中止（申込金は返す）
      if (v.scandal && v.r) { this.refundRound(v, '不正の発覚で資金調達が中止'); v.r = undefined; }
      if (v.status !== 'active' && before && (before.mine || before.fund)) { v.r = before; this.refundRound(v, '資金調達の中止'); v.r = undefined; }
      if (o.roundOpened) this.onRoundOpen(v, o.roundOpened, stBefore);
      if (o.ipoPlanned) this.onIpoPlanned(v);
      for (const e of o.ev) this.onEvent(v, e.k, e.t, e.tone);
      if (o.exit) this.onExit(v);
    }
    // 調査の完了
    for (const [vid, rs] of Object.entries(st.res)) if (rs.pend && day >= rs.pend.done) this.finishResearch(vid, rs);
    // 買い戻しの提案の期限
    for (const v of st.cos) if (v.bb && day > v.bb.until) v.bb = undefined;
    // ロックアップの解除
    for (const [cid, l] of Object.entries(st.lock)) if (day >= l.until) { delete st.lock[cid]; const c = this.g.company(cid); if (c && this.g.s.holdings[cid]?.shares) this.h.notify(`${c.name}のロックアップが解除され、売却できるようになりました`, 'gold'); }
    // ファンド
    this.fundDay(day);
    // 古い記録の整理（月1回）
    if (day % MONTH === 7) this.cleanup();
  }

  private cleanup() {
    const st = this.st;
    const held = new Set(st.pos.map((p) => p.vid));
    const ended = st.cos.filter((v) => v.status !== 'active' && !held.has(v.id));
    if (ended.length > KEEP_EXITED) {
      const drop = new Set(ended.sort((a, b) => (a.exit?.d ?? 0) - (b.exit?.d ?? 0)).slice(0, ended.length - KEEP_EXITED).map((v) => v.id));
      st.cos = st.cos.filter((v) => !drop.has(v.id));
      for (const id of drop) { delete st.res[id]; }
      st.watch = st.watch.filter((id) => !drop.has(id));
    }
    // 生まれてすぐ資金を集められずに消えた会社は1年で消す
    st.cos = st.cos.filter((v) => v.status === 'active' || v.rounds.length || held.has(v.id) || this.day - (v.exit?.d ?? 0) < YEAR);
    if (st.done.length > 150) st.done.length = 150;
    if (st.log.length > 300) st.log.length = 300;
    for (const [k, d] of Object.entries(st.seen)) if (d < this.day - YEAR) delete st.seen[k];
  }

  // ================= 参照 =================
  co(id: string): Venture | undefined { return this.st.cos.find((v) => v.id === id); }
  active(): Venture[] { return this.st.cos.filter((v) => v.status === 'active'); }
  openRounds(): Venture[] { return this.st.cos.filter((v) => v.status === 'active' && v.r && this.day < v.r.close); }
  positions(own?: 'me' | 'fund'): Pos[] { return this.st.pos.filter((p) => p.sh > 0 && (!own || p.own === own)); }
  posOf(vid: string, own: 'me' | 'fund' = 'me'): Pos | undefined { return this.st.pos.find((p) => p.vid === vid && p.own === own); }
  research(vid: string): Research | undefined { return this.st.res[vid]; }
  /** 公開されている推定評価額 */
  mark(v: Venture): number { return v.status === 'active' ? v.mark : v.exit?.val ?? 0; }
  posValue(p: Pos): number { const v = this.co(p.vid); return v ? Math.round(p.sh * markPps(v)) : 0; }
  pct(p: Pos): number { const v = this.co(p.vid); return v ? p.sh / v.shares : 0; }
  /** 申込中の金額 */
  pending(own: 'me' | 'fund' = 'me'): number { let a = 0; for (const v of this.st.cos) if (v.r) a += own === 'me' ? v.r.mine : v.r.fund; return a; }
  flag(iso: string) { return flagEmoji(iso); }
  countryName(iso: string) { return WORLD_MAP[iso]?.name ?? iso; }
  stageName(st: Stage) { return STAGES[st].name; }
  /** 今の申込の上限（個人・ファンド） */
  allocation(v: Venture, own: 'me' | 'fund' = 'me'): { min: number; max: number; prorata: number; left: number } {
    const r = v.r;
    if (!r) return { min: 0, max: 0, prorata: 0, left: 0 };
    const st = STAGES[r.st];
    const p = this.posOf(v.id, own);
    const prorata = p ? Math.floor(p.sh / v.shares * r.amt) : 0;
    const rep = this.st.rep;
    const staff = own === 'fund' ? (this.st.fund?.staff ?? 0) : 0;
    const base = r.amt * st.alloc * clamp(1.25 - r.hot * 0.95, 0.25, 1.25) * (0.55 + rep / 100 * 0.9 + staff * 0.08) * (own === 'fund' ? 2 : 1);
    const max = Math.floor(Math.max(prorata, Math.min(base, r.amt * 0.5)) / 1e4) * 1e4;
    const used = own === 'me' ? r.mine : r.fund;
    // 最低投資額：既存の株主は持分を保つ額（プロラタ）が最低額より小さければその額から
    const min = prorata > 0 ? Math.min(st.minTicket, Math.max(1e4, prorata)) : st.minTicket;
    return { min, max, prorata, left: Math.max(0, max - used) };
  }
  /** 申込額に対して受け取れる株数・持株比率の見込み */
  quote(v: Venture, amt: number, own: 'me' | 'fund' = 'me') {
    const r = v.r!;
    const sh = Math.floor(amt / r.pps);
    const after = v.shares + Math.round(r.amt / r.pps);
    const p = this.posOf(v.id, own);
    const cur = p?.sh ?? 0;
    return { sh, pct: (cur + sh) / after, pctBefore: cur / v.shares, pctDiluted: cur / after, post: r.pre + r.amt };
  }

  // ================= プレイヤーの操作 =================
  invest(vid: string, amount: number, own: 'me' | 'fund' = 'me'): R<{ amt: number }> {
    const v = this.co(vid);
    if (!v || v.status !== 'active') return ng('この会社には投資できません');
    const r = v.r;
    if (!r || this.day >= r.close) return ng('いまは資金調達をしていません');
    const amt = Math.floor(amount / 1e4) * 1e4;
    if (!(amt > 0)) return ng('金額を正しく入力してください');
    const a = this.allocation(v, own);
    const used = own === 'me' ? r.mine : r.fund;
    if (used + amt < a.min) return ng(`この段階の最低投資額は${man(a.min)}です`);
    if (amt > a.left) return ng(a.left > 0 ? `申込できるのはあと${man(a.left)}までです（人気の案件は割当が小さくなります）` : 'この案件の割当の上限に達しています');
    if (Math.floor(amt / r.pps) < 1) return ng('1株の価格より少ない金額です');
    if (own === 'fund') {
      const f = this.st.fund;
      if (!f || f.phase !== 'run') return ng('運用中のファンドがありません');
      if (f.cash < amt) return ng(`ファンドの現金が足りません（${man(f.cash)}）`);
      f.cash -= amt; f.invested += amt; r.fund += amt;
    } else {
      if (!this.g.payCash(amt, 'venture', `${v.n}の${STAGES[r.st].name}に出資（申込）`)) return ng(`現金が足りません（必要 ${man(amt)}）`);
      r.mine += amt;
    }
    this.h.changed();
    return { ok: true, amt };
  }
  cancel(vid: string, own: 'me' | 'fund' = 'me'): R {
    const v = this.co(vid);
    const r = v?.r;
    if (!v || !r || this.day >= r.close) return ng('取り消せる申込がありません');
    const amt = own === 'me' ? r.mine : r.fund;
    if (!(amt > 0)) return ng('取り消せる申込がありません');
    if (own === 'me') { r.mine = 0; this.g.earnCash(amt, 'venture', `${v.n}への出資の申込を取り消し（返金）`); }
    else { r.fund = 0; const f = this.st.fund; if (f) { f.cash += amt; f.invested -= amt; } }
    this.h.changed();
    return { ok: true };
  }
  private refundRound(v: Venture, why: string) {
    const r = v.r;
    if (!r) return;
    if (r.mine > 0) { this.g.earnCash(r.mine, 'venture', `${v.n}：${why}（申込金の返金）`); this.h.notify(`${v.n}の${why}。申込金${man(r.mine)}を返金しました`, 'neg'); r.mine = 0; }
    if (r.fund > 0) { const f = this.st.fund; if (f) { f.cash += r.fund; f.invested -= r.fund; } r.fund = 0; }
  }
  /** ラウンドの締め切り：株を発行し、プレイヤーの株数を確定する */
  private close(v: Venture, env: CoreEnv) {
    const r = v.r!;
    const pps = r.pps;
    const give = (own: 'me' | 'fund', amt: number) => {
      if (!(amt > 0)) return;
      const sh = Math.floor(amt / pps);
      const cost = Math.round(sh * pps);
      const back = amt - cost;
      let p = this.posOf(v.id, own);
      if (!p) { p = { vid: v.id, own, sh: 0, cost: 0, first: this.day, buys: [] }; this.st.pos.push(p); }
      p.sh += sh; p.cost += cost;
      p.buys.push({ d: this.day, st: r.st, amt: cost, sh, pps, ri: v.rounds.length });
      if (own === 'me') { if (back > 0) this.g.earnCash(back, 'venture', `${v.n}：1株未満の端数の返金`); }
      else { const f = this.st.fund; if (f) { f.cash += back; f.invested -= back; } }
      if (own === 'me') this.h.notify(`${v.n}の${STAGES[r.st].name}の募集が締め切られ、${sh.toLocaleString()}株（持株比率${((p.sh / (v.shares + Math.round(r.amt / pps))) * 100).toFixed(2)}%）を取得しました`, 'gold');
    };
    give('me', r.mine);
    give('fund', r.fund);
    closeRound(v, env);
    v.mark = markOf(v);
  }

  /** 調査の費用 */
  researchCost(v: Venture, lv: 1 | 2 | 3): number {
    const d = RESEARCH[lv]!;
    const disc = 1 - Math.min(0.4, (this.st.fund?.phase === 'run' ? this.st.fund.staff : 0) * 0.08);
    return Math.round(clamp(this.mark(v) * d.rate, d.min, d.max) * disc / 1e4) * 1e4;
  }
  startResearch(vid: string, lv: 1 | 2 | 3): R<{ cost: number; days: number }> {
    const v = this.co(vid);
    if (!v || v.status !== 'active') return ng('この会社は調査できません');
    const cur = this.st.res[vid];
    if (cur?.pend) return ng('調査中です');
    if (cur && cur.lv >= lv && this.day - cur.d < YEAR / 2) return ng('同じ段階の調査は半年以内に済んでいます');
    const cost = this.researchCost(v, lv);
    if (!this.g.payCash(cost, 'venture', `${v.n}の${RESEARCH[lv]!.name}（調査費用）`)) return ng(`現金が足りません（${man(cost)}）`);
    const staff = this.st.fund?.phase === 'run' ? this.st.fund.staff : 0;
    const days = Math.max(1, Math.round(RESEARCH[lv]!.days * (1 - Math.min(0.5, staff * 0.1))));
    const err = Math.max(3, RESEARCH[lv]!.err - Math.min(4, staff));
    this.st.res[vid] = { ...(cur ?? { lv: 0, d: this.day, est: {}, err: 99, flags: [] }), pend: { lv, done: this.day + days, err } };
    this.h.changed();
    return { ok: true, cost, days };
  }
  private finishResearch(vid: string, rs: Research) {
    const v = this.co(vid);
    const p = rs.pend!;
    rs.pend = undefined;
    if (!v) return;
    const d = RESEARCH[p.lv]!;
    const est: Partial<Record<AttrKey, number>> = { ...rs.est };
    for (const k of d.keys) est[k] = Math.round(clamp(v.a[k] + gauss(this.rnd) * p.err, 1, 99));
    est.fame = v.a.fame;
    const flags: string[] = [];
    if (v.a.fraud >= 55 && this.rnd() < d.flag * (v.a.fraud - 40) / 60) flags.push('会計処理に不審な点（売上の計上の時期・取引先の実在）');
    if (v.a.fraud >= 70 && p.lv >= 2 && this.rnd() < d.flag) flags.push('経営陣の説明と資料の数字が合わない');
    if (v.a.fin < 35 && this.rnd() < d.flag) flags.push('資金繰りが苦しい（支払いの遅れ）');
    if (v.a.ceo < 30 && this.rnd() < d.flag) flags.push('経営陣の入れ替わりが多い');
    if (v.a.moat < 30 && this.rnd() < d.flag) flags.push('参入障壁が低く、競合が増えやすい');
    if (v.a.tech > 75 && v.a.rnd > 70 && this.rnd() < d.flag) flags.push('研究チームの技術水準が非常に高い');
    if (v.a.monet > 75 && this.rnd() < d.flag) flags.push('顧客の継続率が高く、収益化が進んでいる');
    const runway = v.burn > 0 ? Math.max(0, Math.round(v.cash / v.burn)) : 99;
    this.st.res[vid] = { lv: Math.max(rs.lv, p.lv) as Research['lv'], d: this.day, est, err: Math.min(rs.lv ? rs.err : 99, p.err), flags, runway };
    this.h.notify(`${v.n}の${d.name}が完了しました`, 'neu');
    this.h.changed();
  }

  /** セカンダリー市場での売却の見積もり（推定評価額からの割引） */
  secondaryQuote(v: Venture, own: 'me' | 'fund' = 'me'): { ok: boolean; why?: string; disc: number; pps: number } {
    const p = this.posOf(v.id, own);
    if (!p || p.sh <= 0) return { ok: false, why: '保有していません', disc: 0, pps: 0 };
    if (v.status !== 'active') return { ok: false, why: 'この会社はすでに出口を迎えています', disc: 0, pps: 0 };
    if (v.st < 2) return { ok: false, why: 'シリーズA より前の会社の株は買い手が見つかりません', disc: 0, pps: 0 };
    if (v.scandal) return { ok: false, why: '不正が発覚した会社の株は買い手が見つかりません', disc: 0, pps: 0 };
    if (v.ipoDay !== undefined) return { ok: false, why: '上場の手続き中は売れません', disc: 0, pps: 0 };
    const b = this.climBase().base;
    const disc = clamp(0.42 - v.st * 0.04 - (b.fund - 1) * 0.2 - (v.a.fame - 40) / 400 + (v.fail ? 0.12 : 0), 0.15, 0.7);
    return { ok: true, disc, pps: (v.mark / v.shares) * (1 - disc) };
  }
  sellSecondary(vid: string, frac: number, own: 'me' | 'fund' = 'me'): R<{ got: number }> {
    const v = this.co(vid);
    if (!v) return ng('会社が見つかりません');
    const q = this.secondaryQuote(v, own);
    if (!q.ok) return ng(q.why ?? '売却できません');
    const p = this.posOf(vid, own)!;
    const sh = frac >= 1 ? p.sh : Math.floor(p.sh * clamp(frac, 0, 1));
    if (sh <= 0) return ng('売る株数を選んでください');
    const got = Math.floor(sh * q.pps);
    const cost = Math.round(p.cost * sh / p.sh);
    p.sh -= sh; p.cost -= cost;
    this.payout(v, own, got, cost, 'sale', `セカンダリー市場で${sh.toLocaleString()}株を売却（推定評価額の${Math.round(q.disc * 100)}%引き）`);
    if (p.sh <= 0) this.st.pos = this.st.pos.filter((x) => x !== p);
    this.h.changed();
    return { ok: true, got };
  }
  acceptBuyback(vid: string): R<{ got: number }> {
    const v = this.co(vid);
    const p = this.posOf(vid, 'me');
    if (!v || !p || !v.bb || this.day > v.bb.until) return ng('買い戻しの提案はありません');
    const got = Math.floor(p.sh * v.bb.pps);
    const cost = p.cost;
    this.payout(v, 'me', got, cost, 'buyback', `${v.n}が${p.sh.toLocaleString()}株を買い戻し`);
    this.st.pos = this.st.pos.filter((x) => x !== p);
    v.bb = undefined;
    this.h.changed();
    return { ok: true, got };
  }
  declineBuyback(vid: string) { const v = this.co(vid); if (v) v.bb = undefined; }
  toggleWatch(vid: string) { const w = this.st.watch; const i = w.indexOf(vid); if (i >= 0) w.splice(i, 1); else w.unshift(vid); if (w.length > 60) w.length = 60; this.h.changed(); }
  watching(vid: string) { return this.st.watch.includes(vid); }

  /** 受け取り・税・記録（個人とファンド） */
  private payout(v: Venture, own: 'me' | 'fund', got: number, cost: number, k: PlayerExit['k'], note: string) {
    if (own === 'me') {
      if (got > 0) this.g.earnCash(got, 'venture', `${v.n}：${note}`);
      this.g.applyTax(got - cost);
    } else {
      const f = this.st.fund;
      if (f) { f.cash += got; f.realized += got; }
    }
    const first = this.posOf(v.id, own)?.buys[0]?.st ?? v.st;
    const mult = cost > 0 ? got / cost : 0;
    this.st.log.unshift({ d: this.day, vid: v.id, n: v.n, sec: v.sec, iso: v.iso, own, k, cost, got, mult, st0: first, note });
    // 投資業界での評価（大きな成功ほど上がる・失敗で少し下がる）
    const w = clamp(cost / 1e7, 0.3, 3);
    this.st.rep = clamp(this.st.rep + clamp(Math.log(Math.max(0.05, mult)) * 2.2, -2.5, 9) * w * (own === 'fund' ? 1.3 : 1), 0, 100);
  }

  // ================= 出来事 =================
  private news(title: string, body: string, tone: 'pos' | 'neg' | 'neu', imp: 1 | 2 | 3, v?: Venture) {
    const st = this.st;
    const sec = v ? SEC[v.sec].sector : 'startup';
    pushSideNews(this.h.s, { title: `【ベンチャー】${title}`, body, importance: imp, tone, sectors: [sec], companies: [], kind: 'company', cat: 'stocks' }, () => { st.newsSeq = (st.newsSeq ?? 0) + 1; return 60_000_000 + st.newsSeq; });
  }
  held(v: Venture): boolean { return this.st.pos.some((p) => p.vid === v.id && p.sh > 0); }
  private interest(v: Venture): boolean { return this.held(v) || this.st.watch.includes(v.id) || !!(v.r && (v.r.mine || v.r.fund)); }
  private onEvent(v: Venture, k: string, t: string, tone: 'pos' | 'neg' | 'neu') {
    if (k === 'round' || k === 'ipo') return;
    const mine = this.interest(v);
    if (mine) {
      this.news(`${v.n}：${t}`, `${this.flag(v.iso)}${this.countryName(v.iso)}の${SEC[v.sec].name}企業（${STAGES[v.st].name}）。推定評価額 ${fmtOku(v.mark)}。`, tone, k === 'fraud' || k === 'broke' ? 2 : 1, v);
      if (this.held(v)) this.h.notify(`保有中の${v.n}：${t}`, tone === 'pos' ? 'gold' : tone === 'neg' ? 'neg' : 'neu');
      if (this.held(v) && (k === 'fraud' || k === 'raisefail') && this.g.decisionsOn) this.g.vcCard('warn', v, { why: t });
    } else if (k === 'break' || (k === 'fraud' && v.st >= 3)) {
      this.news(`${v.n}：${t}`, `${this.countryName(v.iso)}の${SEC[v.sec].name}企業。`, tone, 1, v);
    }
    // 買い戻しの提案：資金に余裕のある会社が初期の株主から株を買い戻す
    if (k === 'surge' || k === 'alliance') {
      const p = this.posOf(v.id, 'me');
      if (p && v.st >= 3 && v.cash > v.burn * 18 && this.rnd() < 0.25) {
        v.bb = { pps: (v.mark / v.shares) * (0.85 + this.rnd() * 0.1), until: this.day + MONTH };
        if (this.g.decisionsOn) this.g.vcCard('bb', v, { got: Math.floor(p.sh * v.bb.pps), cost: p.cost });
      }
    }
  }
  private onRoundOpen(v: Venture, r: Round, stBefore: Stage) {
    const p = this.posOf(v.id, 'me');
    if (p && this.g.decisionsOn) {
      const a = this.allocation(v, 'me');
      this.g.vcCard('round', v, { prorata: a.prorata, max: a.max, kind: r.kind, stBefore });
    } else if (this.st.watch.includes(v.id)) this.h.notify(`お気に入りの${v.n}が${STAGES[r.st].name}の資金調達を始めました`, 'gold');
    if (r.amt >= 100e8 || (r.st >= 3 && this.interest(v))) this.news(`${v.n}が${STAGES[r.st].name}で${fmtOku(r.amt)}を調達へ`, `投資前評価額 ${fmtOku(r.pre)}。主な引受先は${r.lead}。募集は${MONTH}日間。`, r.kind === 'down' ? 'neg' : 'pos', 1, v);
  }
  private onIpoPlanned(v: Venture) {
    const imp = this.interest(v) || v.mark >= UNICORN ? 2 : 1;
    this.news(`${v.n}の上場が決定（${MONTH}日後）`, `${this.flag(v.iso)}${this.countryName(v.iso)}の${SEC[v.sec].name}企業。推定評価額 ${fmtOku(v.mark)}。`, 'pos', imp as 1 | 2, v);
    if (this.held(v)) this.h.notify(`保有中の${v.n}の上場が決まりました（${MONTH}日後）`, 'gold');
  }

  private doneRec(v: Venture): DoneRec {
    const first = v.rounds[0]?.pps ?? v.pps;
    return { d: v.exit!.d, id: v.id, n: v.n, sec: v.sec, iso: v.iso, k: v.exit!.k, val: v.exit!.val, mult: first > 0 ? exitPps(v, 0) / first : 0, st: v.st, by: v.exit!.by };
  }

  /** 出口：保有の精算・上場・世界経済への影響・記録 */
  private onExit(v: Venture) {
    const st = this.st, ex = v.exit!;
    const k = ex.k;
    if (k === 'ipo') st.stats.ipo++; else if (k === 'acq') st.stats.acq++; else if (k === 'liq') st.stats.liq++; else st.stats.dead++;
    if (v.rounds.length) { st.done.unshift(this.doneRec(v)); }
    const big = ex.val >= UNICORN;
    if (big) st.stats.unicorn++;
    let cid: string | undefined;
    if (k === 'ipo') {
      const c = this.g.listVenture(v, this.rnd);
      cid = c?.id; ex.cid = cid;
      st.stats.jobs[v.iso] = (st.stats.jobs[v.iso] ?? 0) + v.emp;
      st.stats.valCreated += ex.val;
    } else if (k === 'acq') st.stats.valCreated += ex.val;
    // 世界経済へ：成功した会社は雇用と需要を生み、その産業を押し上げる（翌日の受け皿へ・上限つき）
    if (k === 'ipo' || (k === 'acq' && ex.val >= 300e8)) {
      const sz = clamp(Math.log10(ex.val / 1e10), 0, 2);
      this.g.wx?.externalShock({ ind: { [SEC[v.sec].ind as IndustryId]: 0.4 + sz * 0.6 }, gap: v.iso === 'JP' ? 0.0005 + sz * 0.001 : 0 });
      if (big || k === 'ipo') this.g.wx?.record(k === 'ipo' ? 'ipo' : 'merger', `${v.n}（${SEC[v.sec].short}）が${k === 'ipo' ? '上場' : '買収'}（${fmtOku(ex.val)}）`, 'pos', { country: (detailOf(v.iso) ?? undefined) as CountryId | undefined, ind: SEC[v.sec].ind as IndustryId });
    }
    // プレイヤーの保有
    for (const p of st.pos.filter((x) => x.vid === v.id && x.sh > 0)) {
      if (k === 'ipo') this.convertIpo(v, p, cid);
      else {
        const got = k === 'dead' ? 0 : this.exitValue(v, p);
        const what = k === 'acq' ? `${ex.by}による買収（優先分配のあとの受取）` : k === 'liq' ? '清算による残余財産の分配' : '経営破綻（株式は無価値）';
        this.payout(v, p.own, got, p.cost, k, what);
        if (p.own === 'me' && this.g.decisionsOn) this.g.vcCard('exit', v, { got, cost: p.cost, k });
        else if (p.own === 'me') this.h.notify(`${v.n}：${what}。受取 ${man(got)}（投資額 ${man(p.cost)}）`, got >= p.cost ? 'gold' : 'neg');
      }
      p.sh = 0;
    }
    st.pos = st.pos.filter((p) => p.sh > 0);
    // ニュース
    const tone = k === 'ipo' || k === 'acq' ? 'pos' : 'neg';
    if (k === 'ipo') this.news(`${v.n}が上場、時価総額${fmtOku(ex.val)}`, `${this.countryName(v.iso)}の${SEC[v.sec].name}企業。設立から${Math.max(1, Math.round((this.day - v.born) / YEAR))}年。初期の投資家の価値は約${Math.round(ex.pps / (v.rounds[0]?.pps ?? ex.pps))}倍に。`, tone, big ? 3 : 2, v);
    else if (k === 'acq' && (ex.val >= 100e8 || this.interest(v))) this.news(`${ex.by}が${v.n}を${fmtOku(ex.val)}で買収`, `${this.countryName(v.iso)}の${SEC[v.sec].name}企業。`, tone, big ? 3 : ex.val >= 500e8 ? 2 : 1, v);
    else if (this.interest(v)) this.news(k === 'liq' ? `${v.n}が会社を清算` : `${v.n}が経営破綻`, `${this.countryName(v.iso)}の${SEC[v.sec].name}企業（${STAGES[v.st].name}）。`, tone, 2, v);
    // 世界的な大型の出口は、保有していなくても重要な出来事として知らせる
    if (big && !st.pos.some((p) => p.vid === v.id) && this.g.decisionsOn && (st.seen.bigExit ?? -999) < this.day - MONTH * 2) {
      st.seen.bigExit = this.day;
      this.g.vcCard('big', v, { k, val: ex.val });
    }
  }

  /** 出口での受取額（ラウンドごとの優先分配を反映。売却した分は比例で減らす） */
  exitValue(v: Venture, p: Pos): number {
    const tot = p.buys.reduce((a, b) => a + b.sh, 0);
    if (!(tot > 0)) return Math.floor(p.sh * (v.exit?.pps ?? 0));
    let x = 0;
    for (const b of p.buys) x += b.sh * exitPps(v, b.ri);
    return Math.floor(x * p.sh / tot);
  }
  /** 上場：未上場株を保有株に引き継ぐ（取得価額は同じ。端数は公募価格で現金に） */
  private convertIpo(v: Venture, p: Pos, cid: string | undefined) {
    const c = cid ? this.g.company(cid) : undefined;
    if (!c) {
      // 上場の手続きに失敗した場合は公募価格で精算する（安全側）
      const got = this.exitValue(v, p);
      this.payout(v, p.own, got, p.cost, 'ipo', '上場（公募価格で精算）');
      return;
    }
    const ratio = c.shares / v.shares;
    const exact = p.sh * ratio;
    const sh = Math.floor(exact);
    const frac = exact - sh;
    const fracYen = Math.floor(frac * c.price);
    const costFrac = exact > 0 ? Math.round(p.cost * frac / exact) : 0;
    const cost = p.cost - costFrac;
    const mult = p.cost > 0 ? (sh * c.price + fracYen) / p.cost : 0;
    if (p.own === 'me') {
      if (sh > 0) {
        const h = (this.g.s.holdings[c.id] ??= { shares: 0, reserved: 0, cost: 0 });
        h.shares += sh; h.cost += cost;
        const l = this.st.lock[c.id];
        this.st.lock[c.id] = { until: this.day + LOCKUP_DAYS, sh: (l?.sh ?? 0) + sh };
      }
      if (fracYen > 0) this.g.earnCash(fracYen, 'venture', `${v.n}：上場時の1株未満の端数の精算`);
      this.g.applyTax(fracYen - costFrac);
      this.st.log.unshift({ d: this.day, vid: v.id, n: v.n, sec: v.sec, iso: v.iso, own: 'me', k: 'ipo', cost: p.cost, got: Math.round(sh * c.price + fracYen), mult, st0: p.buys[0]?.st ?? v.st, note: `上場（${c.ticker}）。${sh.toLocaleString()}株を保有株に引き継ぎ（${LOCKUP_DAYS}日間のロックアップ）` });
      if (this.g.decisionsOn) this.g.vcCard('ipo', v, { cid: c.id, sh, val: Math.round(sh * c.price), cost: p.cost });
      else this.h.notify(`${v.n}が上場！${sh.toLocaleString()}株を保有株に引き継ぎました（${LOCKUP_DAYS}日間は売れません）`, 'gold');
    } else {
      const f = this.st.fund;
      if (f) { f.listed.push({ cid: c.id, sh, cost, until: this.day + LOCKUP_DAYS }); f.cash += fracYen; }
      this.st.log.unshift({ d: this.day, vid: v.id, n: v.n, sec: v.sec, iso: v.iso, own: 'fund', k: 'ipo', cost: p.cost, got: Math.round(sh * c.price + fracYen), mult, st0: p.buys[0]?.st ?? v.st, note: `上場（${c.ticker}）。ファンドが${sh.toLocaleString()}株を保有` });
    }
    const w = clamp(p.cost / 1e7, 0.3, 3);
    this.st.rep = clamp(this.st.rep + clamp(Math.log(Math.max(0.05, mult)) * 2.2, -2.5, 9) * w, 0, 100);
  }

  /** ロックアップ中で売れない株数（保有株の売却の制限） */
  lockedShares(cid: string): number { const l = this.st.lock[cid]; return l && this.day < l.until ? l.sh : 0; }

  // ================= VCファンド =================
  netDeals(): number { return new Set(this.st.log.map((x) => x.vid).concat(this.st.pos.map((p) => p.vid))).size; }
  fundUnlock(): { ok: boolean; why: string[] } {
    const why: string[] = [];
    const net = this.g.totalAssets();
    if (net < FUND_UNLOCK.net) why.push(`純資産 ${man(FUND_UNLOCK.net)}以上（いま ${man(net)}）`);
    if (this.netDeals() < FUND_UNLOCK.deals && this.st.rep < 25) why.push(`ベンチャー企業${FUND_UNLOCK.deals}社以上への投資経験、または業界での評価25以上（いま ${this.netDeals()}社・評価${Math.round(this.st.rep)}）`);
    return { ok: !why.length, why };
  }
  /** 集められるファンドの規模の上限（評価と過去の実績） */
  maxFundSize(): number {
    const past = this.st.funds.filter((f) => f.result).map((f) => f.result!.tvpi);
    const best = past.length ? Math.max(...past) : 1;
    return Math.round(clamp(20e8 * Math.pow(1 + this.st.rep / 12, 1.4) * clamp(best, 0.5, 3), 10e8, 3000e8) / 1e8) * 1e8;
  }
  createFund(name: string, target: number, gp: number): R {
    const st = this.st;
    if (st.fund && st.fund.phase !== 'closed') return ng('運用中のファンドがあります');
    const u = this.fundUnlock();
    if (!u.ok) return ng(`条件を満たしていません：${u.why.join('・')}`);
    const nm = name.trim().slice(0, 24) || `ファンド${st.funds.length + 1}号`;
    const max = this.maxFundSize();
    if (!(target >= 10e8)) return ng('ファンドの目標額は10億円以上です');
    if (target > max) return ng(`いまの評価で集められる目標額は${fmtOku(max)}までです`);
    const minGp = Math.max(2000e4, target * 0.01);
    if (!(gp >= minGp)) return ng(`運用者（GP）として${man(minGp)}以上を出資してください`);
    if (!this.g.payCash(gp, 'venture', `${nm}にGPとして出資`)) return ng(`現金が足りません（${man(gp)}）`);
    st.fund = { no: st.funds.length + 1, name: nm, phase: 'raise', start: this.day, closeDay: this.day + 2 * MONTH, target, gp, lp: 0, cash: gp, fee: 0.02, carry: 0.2, staff: 0, listed: [], paidFee: 0, invested: 0, realized: 0 };
    this.news(`${nm}が投資家の募集を開始`, `目標額 ${fmtOku(target)}。`, 'neu', 1);
    this.h.changed();
    return { ok: true };
  }
  /** 外部の投資家（LP）の集まり方：評価・実績・資金調達の環境で決まる（1日あたり） */
  private lpPull(f: VcFund): number {
    const b = this.climBase().base;
    const rep = this.st.rep;
    const want = f.target - f.gp;
    const share = clamp(0.25 + rep / 100 * 0.9 + (b.fund - 1) * 0.6, 0.1, 1.15);
    return want * share / (2 * MONTH) * (0.7 + this.rnd() * 0.6);
  }
  hire(n: number): R {
    const f = this.st.fund;
    if (!f || f.phase === 'closed') return ng('ファンドがありません');
    const to = clamp(f.staff + n, 0, 8);
    if (to === f.staff) return ng(n > 0 ? '投資担当者は8人までです' : '投資担当者はいません');
    f.staff = to;
    this.h.changed();
    return { ok: true };
  }
  /** 投資先の経営支援（担当者の時間を使う。能力が少し上がる。上限つき） */
  support(vid: string): R {
    const f = this.st.fund;
    const v = this.co(vid);
    if (!f || f.phase !== 'run') return ng('運用中のファンドがありません');
    if (!v || v.status !== 'active') return ng('支援できる会社ではありません');
    if (!this.posOf(vid, 'fund') && !this.posOf(vid, 'me')) return ng('投資先の会社だけ支援できます');
    if (f.staff < 1) return ng('投資担当者を雇ってください');
    const busy = this.st.cos.filter((x) => x.sup !== undefined && this.day - x.sup < 4 * MONTH).length;
    if (busy >= f.staff * 2) return ng(`担当者1人が同時に支援できるのは2社までです（いま${busy}社）`);
    if (v.sup !== undefined && this.day - v.sup < 6 * MONTH) return ng('前回の支援から半年たっていません');
    v.sup = this.day;
    v.a.ceo = Math.min(92, v.a.ceo + 3 + Math.floor(this.rnd() * 3));
    v.a.monet = Math.min(92, v.a.monet + 2 + Math.floor(this.rnd() * 3));
    v.a.raise = Math.min(92, v.a.raise + 3);
    v.L += 0.04;
    this.st.rep = clamp(this.st.rep + 0.4, 0, 100);
    v.ev.unshift({ d: this.day, k: 'support', t: `${f.name}が経営を支援（採用・営業・資金調達の助言）`, tone: 'pos' }); if (v.ev.length > 6) v.ev.length = 6;
    this.h.changed();
    return { ok: true };
  }
  fundNav(f: VcFund = this.st.fund!): { nav: number; pos: number; listed: number; pend: number } {
    let pos = 0, listed = 0;
    for (const p of this.positions('fund')) pos += this.posValue(p);
    for (const l of f.listed) { const c = this.g.company(l.cid); if (c && c.status !== 'delisted') listed += l.sh * c.price; }
    const pend = this.pending('fund');
    return { nav: Math.round(f.cash + pos + listed + pend), pos: Math.round(pos), listed: Math.round(listed), pend };
  }
  private fundDay(day: number) {
    const f = this.st.fund;
    if (!f || f.phase === 'closed') return;
    if (f.phase === 'raise') {
      f.lp = Math.min(f.target - f.gp, f.lp + this.lpPull(f));
      if (day >= f.closeDay) {
        f.lp = Math.round(f.lp / 1e6) * 1e6;
        f.cash = f.gp + f.lp;
        f.phase = 'run';
        f.start = day;
        this.news(`${f.name}が募集を締め切り、運用を開始`, `外部の投資家から${fmtOku(f.lp)}、運用者の出資${fmtOku(f.gp)}。`, 'pos', 1);
        this.h.notify(`${f.name}の募集が終わりました。外部の投資家から${fmtOku(f.lp)}を集めました`, 'gold');
      }
      return;
    }
    // 月1回：管理報酬（ファンドから運用者へ）と担当者の給与（運用者が払う）
    if (day % MONTH === 0) {
      const fee = Math.round((f.gp + f.lp) * f.fee / 12);
      const pay = Math.min(fee, f.cash);
      if (pay > 0) { f.cash -= pay; f.paidFee += pay; this.g.earnCash(pay, 'vcfee', `${f.name}の管理報酬`); }
      if (f.staff > 0) {
        const sal = f.staff * STAFF_PAY;
        if (!this.g.payCash(sal, 'vcfee', `${f.name}の投資担当者${f.staff}人の給与`)) { f.staff = Math.max(0, f.staff - 1); this.h.notify('給与を払えず、投資担当者が1人退職しました', 'neg'); }
      }
    }
    // 上場株：ロックアップの後、月に4分の1ずつ市場で売る
    if (day % MONTH === 10) {
      for (const l of [...f.listed]) {
        const c = this.g.company(l.cid);
        if (!c) { f.listed = f.listed.filter((x) => x !== l); continue; }
        if (c.status === 'delisted') { f.listed = f.listed.filter((x) => x !== l); continue; }
        if (day < l.until) continue;
        const sh = l.sh <= 400 ? l.sh : Math.ceil(l.sh / 4);
        const got = Math.floor(sh * c.price);
        f.cash += got; f.realized += got;
        l.cost -= Math.round(l.cost * sh / l.sh); l.sh -= sh;
        if (l.sh <= 0) f.listed = f.listed.filter((x) => x !== l);
      }
    }
  }
  /** ファンドを清算する：未上場株はセカンダリーで売り、外部の投資家に元本を返してから利益を分ける */
  closeFund(): R<{ gpGot: number; carry: number }> {
    const st = this.st, f = st.fund;
    if (!f || f.phase !== 'run') return ng('運用中のファンドがありません');
    for (const v of st.cos) if (v.r && v.r.fund > 0) { f.cash += v.r.fund; f.invested -= v.r.fund; v.r.fund = 0; }
    for (const p of this.positions('fund')) {
      const v = this.co(p.vid);
      if (!v) continue;
      const q = this.secondaryQuote(v, 'fund');
      const got = q.ok ? Math.floor(p.sh * q.pps) : Math.floor(p.sh * markPps(v) * 0.3);
      this.payout(v, 'fund', got, p.cost, 'sale', 'ファンドの清算で売却');
      p.sh = 0;
    }
    st.pos = st.pos.filter((p) => p.sh > 0);
    for (const l of f.listed) { const c = this.g.company(l.cid); if (c && c.status !== 'delisted') f.cash += Math.floor(l.sh * c.price); }
    f.listed = [];
    const paidIn = f.gp + f.lp;
    const nav = Math.max(0, f.cash);
    const profit = nav - paidIn;
    const carry = profit > 0 ? Math.floor(profit * f.carry * (f.lp / paidIn)) : 0;
    const dist = nav - carry;
    const gpGot = Math.floor(dist * f.gp / paidIn);
    const lpGot = dist - gpGot;
    const tvpi = paidIn > 0 ? (nav + f.paidFee) / paidIn : 0;
    if (gpGot > 0) this.g.earnCash(gpGot, 'venture', `${f.name}の清算（GPの持分）`);
    if (carry > 0) this.g.earnCash(carry, 'vcfee', `${f.name}の成功報酬`);
    this.g.applyTax(gpGot - f.gp + carry);
    f.result = { d: this.day, nav, lpGot, gpGot, carryGot: carry, tvpi };
    f.phase = 'closed';
    f.cash = 0;
    st.funds.unshift(f);
    st.fund = undefined;
    st.rep = clamp(st.rep + clamp(Math.log(Math.max(0.2, tvpi)) * 12, -12, 20), 0, 100);
    this.news(`${f.name}が清算`, `投資倍率（手数料控除前）${tvpi.toFixed(2)}倍。外部の投資家への分配 ${fmtOku(lpGot)}。`, tvpi >= 1 ? 'pos' : 'neg', 1);
    this.h.changed();
    return { ok: true, gpGot, carry };
  }

  // ================= Extension =================
  assets(): number {
    let a = 0;
    for (const p of this.positions('me')) a += this.posValue(p);
    a += this.pending('me');
    const f = this.st.fund;
    if (f && f.phase !== 'closed') {
      if (f.phase === 'raise') a += f.gp;
      else a += this.fundNav(f).nav * f.gp / Math.max(1, f.gp + f.lp);
    }
    return Math.round(a);
  }
  liabilities(): number { return 0; }
  calendar(from: number, to: number): CalEvent[] {
    const out: CalEvent[] = [];
    for (const v of this.st.cos) {
      if (v.status !== 'active') continue;
      const mine = this.interest(v);
      if (v.ipoDay !== undefined && v.ipoDay >= from && v.ipoDay <= to) out.push({ day: v.ipoDay, kind: 'ipo', label: `${v.n} 上場（ベンチャー）`, sub: fmtOku(v.mark), route: `/venture/c/${v.id}`, important: mine });
      if (mine && v.r && v.r.close >= from && v.r.close <= to) out.push({ day: v.r.close, kind: 'event', label: `${v.n} 資金調達の締め切り`, sub: STAGES[v.r.st].name, route: `/venture/c/${v.id}` });
    }
    return out;
  }

  // ================= 画面・アドバイザー用（公開情報だけ） =================
  /** 売上の伸び（直近12か月の公表値。分からなければ null） */
  revGrowth(v: Venture): number | null {
    const h = v.rh;
    if (h.length < 13 || h[h.length - 13] <= 0) return null;
    return h[h.length - 1] / h[h.length - 13] - 1;
  }
  /** 資金が尽きるまでの推定（公開情報からの概算。調査済みなら調査時の値） */
  runwayEst(v: Venture): number | null {
    const res = this.st.res[v.id];
    if (res?.runway !== undefined && this.day - res.d < 4 * MONTH) return Math.max(0, res.runway - Math.floor((this.day - res.d) / MONTH));
    const last = v.rounds[v.rounds.length - 1];
    if (!last) return null;
    // 調達額と段階の標準的な資金の使い方からの推定
    const months = (this.day - last.d) / MONTH;
    const plan = STAGES[last.st].months + 4;
    return Math.max(0, Math.round(plan - months));
  }
  /** プレイヤーの取引で分かった能力の推定値（調査していなければ空） */
  known(v: Venture): Partial<Record<AttrKey, number>> { return { fame: v.a.fame, ...(this.st.res[v.id]?.est ?? {}) }; }
  attrName(k: AttrKey) { return ATTR_NAME[k]; }
  trueValueForTest(v: Venture) { return trueVal(v); }
  /** 開発・試験用：会社を出口に進める */
  forceExit(vid: string, k: 'ipo' | 'acq' | 'dead') {
    const v = this.co(vid); if (!v || v.status !== 'active') return;
    const env: CoreEnv = { rnd: this.rnd, day: this.day, clim: (x) => this.clim(x) };
    if (v.r) { this.refundRound(v, '資金調達の中止'); v.r = undefined; }
    if (k === 'ipo') { v.ipoDay = this.day; v.md = this.day % MONTH; const o = monthStep(v, env); for (const e of o.ev) this.onEvent(v, e.k, e.t, e.tone); if (o.exit) this.onExit(v); return; }
    exitTo(v, k, k === 'acq' ? Math.round(v.mark * 1.3) : 0, this.day, k === 'acq' ? '大手IT企業' : undefined);
    this.onExit(v);
  }
}

