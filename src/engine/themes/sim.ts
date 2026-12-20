// 世界経済100・株式市場100テーマ（v39）の進行。
// ・1日1回（Game.step の日付が変わるとき）。無限モードだけ（人生モードの状態では何もしない）。
// ・発生枠：W は年ごと、S は月ごとに目標件数（2〜5件）を先に決め、その枠の中で適格な候補から重み付きで選ぶ
//   （テーマの数を増やしても頻度が比例して増えない）。続報・連鎖・権利処理は枠に数えない。
// ・既存のイベント（events.ts・flow）の開始を読み、続編を予約する（既存の抽選・候補・乱数は変えない）。
// ・世界経済への効果は WorldEconomy の受け皿（EvAcc）へ毎日足す（addWorld。乱数なし・上限つき）。
// ・企業への効果：需給（flow）は毎日、業績・財務・株数は段階に入ったとき1回（同じ段階で二度かけない）。
import type { Game } from '../game';
import type { Company } from '../types';
import type { Extension } from '../ext';
import type { CalEvent } from '../calendar';
import type { EvAcc } from '../wx/events';
import { accAdd } from '../wx/model';
import { flowOf } from '../wx/flow/engine';
import { COUNTRY_MAP, HOME } from '../wx/countries';
import { INDUSTRY_MAP } from '../wx/industries';
import type { CountryId, IndustryId, WxState } from '../wx/types';
import type { Crisis, Decision, Outcome } from '../decide';
import { pushCrisis } from '../decide';
import { THEMES, THEME_MAP } from './registry';
import { ThOps } from './ops';
import { indsOf } from './h';
import type { Ctx, Stage, ThCase, ThDef, ThPend, ThState, ThTarget, WFx, CFx } from './types';
import { stepIndex } from './index_rev';
import { testFlags } from '../features';

/** 調整値（実測で変えたら docs/THEMES_200.md に理由を書く） */
export const TH_TUNE = {
  /** 新しい世界テーマの年間の目標件数 [最小, 最大] */
  wPerYear: [2, 5] as [number, number],
  /** 新しい株式テーマの月間の目標件数（市場全体） */
  sPerMonth: [2, 5] as [number, number],
  /** 既存イベントからの続編の既定の確率と、1か月に始められる続編の上限（世界・株式それぞれ） */
  extP: 0.35, extPerMonth: { W: 2, S: 3 } as Record<'W' | 'S', number>,
  /** 世界経済への効果の係数（重要度ごと）。テンプレート方式（flow）より小さめ */
  sevK: { 3: 0.25, 4: 0.55, 5: 0.9 } as Record<3 | 4 | 5, number>,
  /** 1日の効果の上限（国ごと・チャンネルごと。flow の CAP の半分） */
  cap: { gap: 0.015, infl: 0.0025, stk: 0.002, fx: 0.0015, senti: 0.18, stress: 0.002, hpi: 0.001, tour: 0.12, prod: 0.00004, ind: 6, com: 6, ws: 0.15, gold: 0.0006, yld: 0.01 },
  /** 連鎖の深さ・1日に始められる続報の数 */
  maxDepth: 5, maxPerDay: 6,
  /** 終わった案件を残す日数と件数 */
  keepDays: 480, keepMax: 260,
  /** 重大な危機の再発までの日数（数年） */
  graveCool: 240 * 6,
};

export const newTh = (seed: number, day: number): ThState => ({
  v: 1, rs: ((seed * 2246822519) ^ 0x9e3779b9) >>> 0 || 1, nid: 1, cases: [], pend: [], cool: {}, count: {},
  wy: { y: -1, n: 0, goal: 0 }, sm: { m: -1, n: 0, goal: 0 }, seenWx: -1, seenFlow: -1, co: {},
  idx: { m: [], rv: day + 30 }, perks: [], fxdiv: [], claims: [], stat: { drawW: 0, drawS: 0, follow: 0, ext: 0, rights: 0 }, start: day, last: day - 1, titles: [],
});

const rnd = (st: ThState) => { let x = st.rs | 0; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; st.rs = x >>> 0 || 1; return (st.rs % 1_000_003) / 1_000_003; };

export const nameC = (id?: CountryId) => (id ? COUNTRY_MAP[id]?.short ?? id : '世界');
export const nameInd = (id?: IndustryId) => (id ? INDUSTRY_MAP[id]?.name ?? id : '');

export class ThemeSim implements Extension {
  ops: ThOps;
  constructor(private g: Game) {
    this.ops = new ThOps(g);
    const s = g.s;
    s.th ??= newTh(s.seed ?? 1, g.day);
    const st = s.th;
    st.pend ??= []; st.cool ??= {}; st.count ??= {}; st.co ??= {}; st.perks ??= []; st.fxdiv ??= []; st.claims ??= []; st.titles ??= [];
    st.idx ??= { m: [], rv: g.day + 30 };
    st.stat ??= { drawW: 0, drawS: 0, follow: 0, ext: 0, rights: 0 };
    // 旧セーブ：既存のイベントの読み取り位置を今に合わせる（過去分の続編を一括で起こさない）
    if (st.seenWx < 0) st.seenWx = s.wx?.nextEventId ? s.wx.nextEventId - 1 : 0;
    if (st.seenFlow < 0) st.seenFlow = (s.wx && flowOf(s.wx)?.next) ? flowOf(s.wx)!.next - 1 : 0;
  }
  get st(): ThState { return this.g.s.th!; }
  /** 無限モードだけで動く（人生モードの状態・完結した枠では何もしない） */
  on(): boolean { return this.g.mode === 'endless' && !!this.g.wx?.ready && !testFlags.themesOff; }

  ctx(): Ctx {
    const g = this.g, st = this.st;
    let listed: Company[] | null = null;
    return {
      s: g.s, w: g.s.wx as WxState, day: g.day, r: () => rnd(st), co: (id) => (id ? g.company(id) : undefined),
      listed: () => (listed ??= g.s.companies.filter((c) => c.status === 'listed' && !c.action && !c.pf)),
      ops: this.ops,
    };
  }

  // ===================== Extension =====================
  stepDay(day: number) {
    const st = this.st;
    if (day <= st.last) return;
    st.last = day;
    if (!this.on()) return;
    const x = this.ctx();
    this.readExisting(x, day);
    // 予約（続編・連鎖）
    let started = 0;
    const due = st.pend.filter((p) => p.day <= day);
    if (due.length) {
      st.pend = st.pend.filter((p) => p.day > day);
      for (const p of due) { if (started >= TH_TUNE.maxPerDay) { st.pend.push({ ...p, day: day + 1 }); continue; } if (this.startPend(x, p)) started++; }
    }
    // 進行中の案件
    for (const k of st.cases) {
      if (k.end !== undefined) continue;
      if (day >= k.until) this.advance(x, k, day);
    }
    this.dailyCompany(x);
    // 発生枠
    this.draws(x, day);
    // 主要指数の定期見直し（日程）・テンバガーの判定・優待・請求権の整理
    stepIndex(this, x, day);
    this.tenbagger(x, day);
    this.tidy(day);
  }
  stepTick() { /* 日次だけ */ }
  assets() { return 0; }
  liabilities() { return 0; }
  calendar(from: number, to: number): CalEvent[] {
    const out: CalEvent[] = [];
    for (const k of this.st.cases) {
      if (k.end !== undefined || k.until < from || k.until > to) continue;
      const d = THEME_MAP[k.th];
      const c = k.t.co ? this.g.company(k.t.co) : undefined;
      if (d.ns === 'S' && !(c && this.g.s.holdings[c.id]?.shares)) continue;
      out.push({ day: k.until, kind: 'theme', title: `${d.id} ${d.name}：次の確認`, sub: c?.name ?? nameC(k.t.c) } as unknown as CalEvent);
    }
    return out;
  }

  // ===================== 既存イベントの続編 =====================
  private readExisting(x: Ctx, day: number) {
    const st = this.st, w = x.w;
    const fresh: { id: string; c: CountryId | null }[] = [];
    for (const e of w.eventLog) if (e.id > st.seenWx) { fresh.push({ id: e.def, c: e.country }); st.seenWx = e.id; }
    const f = flowOf(w);
    if (f) for (const e of f.events) if (e.id > st.seenFlow) { fresh.push({ id: e.t, c: e.c ?? null }); st.seenFlow = Math.max(st.seenFlow, e.id); }
    if (!fresh.length) return;
    const m = Math.floor(day / 20);
    if (!st.ex || st.ex.m !== m) st.ex = { m, W: 0, S: 0 };
    for (const e of fresh) for (const d of EXT_BY[e.id] ?? []) {
      if (rnd(st) >= (d.extP ?? TH_TUNE.extP)) continue;
      if (st.ex[d.ns] >= TH_TUNE.extPerMonth[d.ns]) continue;
      st.ex[d.ns]++;
      const lag = d.extLag ?? [10, 60];
      const t: ThTarget = { c: e.c ?? undefined };
      st.pend.push({ th: d.id, day: day + lag[0] + Math.floor(rnd(st) * (lag[1] - lag[0] + 1)), t, root: 0, dep: 0, cause: `既存の出来事：${e.id}` });
      st.stat.ext++;
    }
  }

  // ===================== 発生 =====================
  private coolKey(d: ThDef, t: ThTarget) { return `${d.id}:${t.co ?? t.c ?? ''}`; }
  /** 対象を決めて案件を始める。適格でなければ null（発生させない） */
  start(x: Ctx, d: ThDef, t0: ThTarget | null, meta: { root?: number; from?: number; dep?: number; cause?: string; direct?: boolean; v?: ThCase['v'] } = {}): ThCase | null {
    const st = this.st, day = x.day;
    const cands = meta.direct && t0 ? [t0] : d.elig(x).filter((t) => (st.cool[this.coolKey(d, t)] ?? -1) <= day && !this.busy(d, t));
    let t: ThTarget | null = null;
    if (t0) {
      // 引き継いだ対象：同じ国・企業の候補があればそれを、無ければ国だけ合う候補、それも無ければ発生しない
      t = cands.find((c) => (t0.co && c.co === t0.co) || (!t0.co && t0.c && c.c === t0.c && !c.co)) ?? cands.find((c) => t0.c && c.c === t0.c) ?? null;
      if (!t && !t0.c && !t0.co && cands.length) t = this.pick(x, d, cands);
      if (t) t = { ...t0, ...t };
    } else if (cands.length) t = this.pick(x, d, cands);
    if (!t) return null;
    const k: ThCase = { id: st.nid++, th: d.id, t, st: '', sd: day, until: day, d0: day, root: meta.root ?? 0, from: meta.from, dep: meta.dep ?? 0, cause: meta.cause, h: [], v: { ...(meta.v ?? {}) } };
    if (!k.root) k.root = k.id;
    st.cases.push(k);
    st.cool[this.coolKey(d, t)] = day + (d.grave ? Math.max(d.cool, TH_TUNE.graveCool) : d.cool);
    st.count[d.id] = (st.count[d.id] ?? 0) + 1;
    this.enter(x, k, d.st[0]);
    return k;
  }
  private busy(d: ThDef, t: ThTarget) {
    if (d.id === 'S50') return false; return this.st.cases.some((k) => k.end === undefined && k.th === d.id && (t.co ? k.t.co === t.co : k.t.c === t.c)); }
  private pick(x: Ctx, d: ThDef, cands: ThTarget[]): ThTarget {
    const ws = cands.map((t) => Math.max(0, d.w ? d.w(x, t) : 1));
    const tot = ws.reduce((a, b) => a + b, 0);
    if (!(tot > 0)) return cands[0];
    let r = rnd(this.st) * tot;
    for (let i = 0; i < cands.length; i++) { r -= ws[i]; if (r < 0) return cands[i]; }
    return cands[cands.length - 1];
  }
  private startPend(x: Ctx, p: ThPend): boolean {
    const d = THEME_MAP[p.th];
    if (!d || p.dep > TH_TUNE.maxDepth) return false;
    // 同じ連鎖で同じテーマを繰り返さない（親子の循環を防ぐ）
    if (p.root && this.st.cases.some((k) => k.root === p.root && k.th === p.th)) return false;
    const k = this.start(x, d, p.t, { root: p.root, from: p.from, dep: p.dep, cause: p.cause });
    if (k) this.st.stat.follow++;
    return !!k;
  }

  /** 発生枠：先に件数を決め、その日の確率＝残り件数÷残り日数で1件を選ぶ */
  private draws(x: Ctx, day: number) {
    const st = this.st;
    const y = Math.floor(day / 240), m = Math.floor(day / 20);
    if (st.wy.y !== y) { const [a, b] = TH_TUNE.wPerYear; st.wy = { y, n: 0, goal: a + Math.floor(rnd(st) * (b - a + 1)) }; }
    if (st.sm.m !== m) { const [a, b] = TH_TUNE.sPerMonth; st.sm = { m, n: 0, goal: a + Math.floor(rnd(st) * (b - a + 1)) }; }
    const wLeft = 240 - (day % 240), sLeft = 20 - (day % 20);
    if (st.wy.n < st.wy.goal && rnd(st) < (st.wy.goal - st.wy.n) / wLeft) { if (this.drawOne(x, 'W')) { st.wy.n++; st.stat.drawW++; } }
    if (st.sm.n < st.sm.goal && rnd(st) < (st.sm.goal - st.sm.n) / sLeft) { if (this.drawOne(x, 'S')) { st.sm.n++; st.stat.drawS++; } }
  }
  private drawOne(x: Ctx, ns: 'W' | 'S'): ThCase | null {
    const st = this.st;
    const pool = DRAWABLE[ns].filter((d) => !this.st.cases.some((k) => k.end === undefined && k.th === d.id));
    // 適格な候補があるテーマだけを重み付きで選ぶ（候補の判定は軽い順に最大12件まで）
    const tries: ThDef[] = [];
    const ws = pool.map((d) => d.bw ?? 1);
    for (let n = 0; n < 12 && pool.length; n++) {
      const tot = ws.reduce((a, b) => a + b, 0);
      let r = rnd(st) * tot, i = 0;
      for (; i < pool.length - 1; i++) { r -= ws[i]; if (r < 0) break; }
      tries.push(pool[i]); pool.splice(i, 1); ws.splice(i, 1);
      const k = this.start(x, tries[tries.length - 1], null, { cause: '抽選' });
      if (k) return k;
    }
    return null;
  }

  // ===================== 段階の進行 =====================
  stageOf(k: ThCase): Stage | undefined { return THEME_MAP[k.th]?.st.find((s) => s.k === k.st); }
  private advance(x: Ctx, k: ThCase, day: number) {
    const d = THEME_MAP[k.th];
    const cur = this.stageOf(k);
    // 企業が上場廃止になったら、続報を出さずに終える（廃止銘柄への続報を防ぐ）
    if (d.ns === 'S' && k.t.co && !this.g.company(k.t.co) && !cur?.k.startsWith('=')) { this.finish(k, day, '対象が上場廃止'); return; }
    // 条件つきの行き先が1つでも当てはまれば、その中から選ぶ。どれも当てはまらなければ条件なしの行き先（それ以外のとき）から選ぶ
    const all = cur?.nx ?? [];
    const condOk = all.filter((b) => b.if && b.if(x, k));
    const opts = condOk.length ? condOk : all.filter((b) => !b.if);
    if (!opts.length) { this.finish(k, day, cur?.res ?? k.res ?? '終了'); return; }
    const tot = opts.reduce((a, b) => a + (b.p ?? 1), 0);
    let r = rnd(this.st) * tot, nx = opts[opts.length - 1];
    for (const b of opts) { r -= b.p ?? 1; if (r < 0) { nx = b; break; } }
    const s2 = d.st.find((s) => s.k === nx.to);
    if (!s2) { this.finish(k, day, nx.to); return; }
    this.enter(x, k, s2);
  }
  finish(k: ThCase, day: number, res: string) {
    k.end = day; k.res = k.res ?? res;
    // 拘束の残り（応募株など）を必ず解除する
    if (k.v.tq && k.t.co) { const c = this.g.company(k.t.co); if (c) this.ops.releaseTender(c, k); }
  }
  /** 段階に入る：見出し・1回の効果・連鎖の予約・判断カード */
  enter(x: Ctx, k: ThCase, s: Stage) {
    const d = THEME_MAP[k.th], day = x.day, st = this.st;
    k.st = s.k; k.sd = day;
    k.until = day + s.d[0] + Math.floor(rnd(st) * (s.d[1] - s.d[0] + 1));
    if (s.res) k.res = s.res;
    s.on?.(x, k);
    if (k.end !== undefined) return;
    for (const f of arr(s.cfx)) this.applyCo(x, k, f, true);
    const title = this.fill(s.t, k);
    k.h.push([day, s.k, title]);
    if (k.h.length > 12) k.h.splice(1, k.h.length - 12);
    const c = k.t.co ? this.g.company(k.t.co) : undefined;
    const held = !!(c && this.g.s.holdings[c.id]?.shares);
    const tone = s.tone ?? (d.st[0] === s ? 'neu' : 'neu');
    const imp = (s.imp ?? (held ? Math.max(2, d.imp) : d.imp)) as 1 | 2 | 3;
    const body = `${s.b ? this.fill(s.b, k) : d.bg}${held ? '（保有銘柄）' : ''}【${s.tag}】${this.nextNote(k, s)}`;
    this.ops.news(`${s.tag === '噂' ? '【観測】' : ''}${title}`, body, tone, imp, k, d.ns === 'W' ? 'world' : 'company', [k.t.co, k.t.co2].filter(Boolean) as string[], c?.sector);
    for (const sp of s.sp ?? []) {
      if (sp.if && !sp.if(x, k)) continue;
      if (rnd(st) >= sp.p) continue;
      st.pend.push({ th: sp.th, day: day + sp.lag[0] + Math.floor(rnd(st) * (sp.lag[1] - sp.lag[0] + 1)), t: { ...k.t }, root: k.root, from: k.id, dep: k.dep + 1, cause: `${d.id}「${d.name}」の${s.res ?? s.tag}` });
    }
    if (s.ask) this.ask(x, k, s);
  }
  private nextNote(k: ThCase, s: Stage): string {
    if (!s.nx?.length) return '';
    return `次の確認は約${Math.max(1, k.until - k.sd)}日後（${s.nx.length > 1 ? '結果は条件と情勢で分かれます' : '進み具合を確認します'}）。`;
  }
  fill(t: string, k: ThCase): string {
    const c = k.t.co ? this.g.company(k.t.co) : undefined, c2 = k.t.co2 ? this.g.company(k.t.co2) : undefined;
    return t.replace(/\{c\}/g, nameC(k.t.c)).replace(/\{c2\}/g, nameC(k.t.c2)).replace(/\{co\}/g, c?.name ?? String(k.v.coName ?? '対象企業')).replace(/\{co2\}/g, c2?.name ?? String(k.v.co2Name ?? '相手企業')).replace(/\{ind\}/g, nameInd(k.t.ind))
      .replace(/\{(\w+)\}/g, (m, key) => (k.v[key] !== undefined ? (typeof k.v[key] === 'number' ? Number(k.v[key]).toLocaleString('ja-JP') : String(k.v[key])) : m));
  }

  // ===================== 企業への効果 =====================
  private coTargets(k: ThCase, f: CFx): Company[] {
    const g = this.g;
    if (f.to === 'co2') { const c = k.t.co2 ? g.company(k.t.co2) : undefined; return c ? [c] : []; }
    if (f.to === 'peers') {
      const c = k.t.co ? g.company(k.t.co) : undefined;
      const inds = c ? indsOf(c) : k.t.ind ? [k.t.ind] : [];
      return g.s.companies.filter((y) => y !== c && y.status === 'listed' && !y.pf && (c ? y.sector === c.sector : indsOf(y).some((i) => inds.includes(i)) && (!k.t.c || (y.cty ?? HOME) === k.t.c))).slice(0, 12);
    }
    const c = k.t.co ? g.company(k.t.co) : undefined;
    return c ? [c] : [];
  }
  private applyCo(x: Ctx, k: ThCase, f: CFx, once: boolean) {
    for (const c of this.coTargets(k, f)) {
      if (c.status === 'delisted') continue;
      if (!once) { if (f.flow) this.ops.flow(c, f.flow); continue; }
      if (f.shock) this.ops.shock(c, f.shock);
      if (f.rev || f.margin || f.growth) this.ops.tweak(c, f);
      if (f.cash || f.debt || f.eq) this.ops.fin(c, f);
    }
  }
  private dailyCompany(x: Ctx) {
    for (const k of this.st.cases) {
      if (k.end !== undefined) continue;
      const s = this.stageOf(k);
      if (!s?.cfx) continue;
      const lv = level(k, x.day);
      for (const f of arr(s.cfx)) if (f.flow) this.applyCo(x, k, { ...f, flow: f.flow * lv }, false);
    }
  }

  // ===================== 世界経済への効果（WorldEconomy から毎日） =====================
  addWorld(a: EvAcc, w: WxState, day: number) {
    if (!this.on()) return;
    const K = TH_TUNE.cap;
    const sum: Record<string, number> = {};
    const add = (o: Partial<Record<CountryId, number>>, id: CountryId, ch: keyof typeof K, v: number) => {
      const key = `${ch}:${id}`;
      const cur = sum[key] ?? 0;
      const nv = Math.max(-K[ch], Math.min(K[ch], cur + v));
      sum[key] = nv;
      accAdd(o, id, nv - cur);
    };
    for (const k of this.st.cases) {
      if (k.end !== undefined) continue;
      const s = this.stageOf(k);
      const f = s?.wfx;
      if (!f) continue;
      const d = THEME_MAP[k.th];
      const l = level(k, day) * TH_TUNE.sevK[d.sev];
      const ids = targetsOf(w, f, k);
      for (const id of ids) {
        if (f.gap) add(a.gapV, id, 'gap', f.gap * l);
        if (f.infl) add(a.infl, id, 'infl', f.infl * l);
        if (f.stk) add(a.stk, id, 'stk', f.stk * l);
        if (f.fx) add(a.fx, id, 'fx', f.fx * l);
        if (f.senti) add(a.senti, id, 'senti', f.senti * l);
        if (f.stress) add(a.stress, id, 'stress', f.stress * l);
        if (f.hpi) add(a.hpi, id, 'hpi', f.hpi * l);
        if (f.tour) add(a.tourism, id, 'tour', f.tour * l);
        if (f.prod) add(a.prod, id, 'prod', f.prod * l);
      }
      if (f.ws) a.worldSenti += clampK(f.ws * l, K.ws);
      if (f.gold) a.gold += clampK(f.gold * l, K.gold);
      if (f.yld) this.g.bumpYield(clampK(f.yld * l, K.yld));
      for (const [i, v] of Object.entries(f.ind ?? {})) a.ind[i as IndustryId] = (a.ind[i as IndustryId] ?? 0) + clampK((v ?? 0) * l, K.ind);
      for (const [i, v] of Object.entries(f.comS ?? {})) a.comSupply[i as keyof typeof a.comSupply] = (a.comSupply[i as keyof typeof a.comSupply] ?? 0) + clampK((v ?? 0) * l, K.com);
      for (const [i, v] of Object.entries(f.comD ?? {})) a.comDemand[i as keyof typeof a.comDemand] = (a.comDemand[i as keyof typeof a.comDemand] ?? 0) + clampK((v ?? 0) * l, K.com);
    }
  }

  // ===================== 判断カード =====================
  private ask(x: Ctx, k: ThCase, s: Stage) {
    const a = s.ask!;
    const c = k.t.co ? this.g.company(k.t.co) : undefined;
    const ok = a.need ? a.need(x, k) : !!(c && this.g.s.holdings[c.id]?.shares);
    if (!ok || !this.g.decisionsOn) return;
    pushCrisis(this.g, {
      kind: 'th', cat: 'invest', sev: 'important', icon: 'briefcase', title: this.fill(a.title, k),
      why: this.fill(a.why, k), now: `保有 ${(c ? this.g.s.holdings[c.id]?.shares ?? 0 : 0).toLocaleString()}株・回答の期限 ${a.days}日後（無回答は「${a.ch.find((h) => h.id === a.dflt)?.label ?? a.dflt}」）`,
      impact: this.fill(a.impact, k), choices: a.ch.map((h) => ({ ...h })), advice: '結果は公開情報と情勢で決まり、どの選択が得になるかは保証されません。保有の割合と期限を確かめて決めましょう',
      go: { path: `/themes/c/${k.id}`, label: '案件の経緯を見る' },
      data: { cid: k.id, st: s.k }, until: x.day + a.days, dflt: a.dflt,
    });
  }
  cardOf(c: Crisis, d: Decision): Decision | null {
    const k = this.st.cases.find((y) => y.id === Number(c.data.cid));
    if (!k || k.end !== undefined || k.st !== String(c.data.st) || k.v.ch !== undefined) return null;
    return d;
  }
  runCrisis(c: Crisis, choice: string): Outcome {
    const k = this.st.cases.find((y) => y.id === Number(c.data.cid));
    if (!k || k.end !== undefined || k.st !== String(c.data.st)) return { ok: true, text: '案件はすでに進んでいます', tone: 'neu' };
    if (k.v.ch !== undefined) return { ok: true, text: 'すでに回答済みです', tone: 'neu' };
    k.v.ch = choice;
    const d = THEME_MAP[k.th];
    const r = d.onAsk?.(this.ctx(), k, choice);
    const label = this.stageOf(k)?.ask?.ch.find((h) => h.id === choice)?.label ?? choice;
    return r ?? { ok: true, text: `「${label}」を選びました。結果は${Math.max(1, k.until - this.g.day)}日後ごろに分かります`, tone: 'neu' };
  }

  // ===================== テンバガー（S01） =====================
  private tenbagger(x: Ctx, day: number) {
    for (const k of this.st.cases) {
      if (k.th !== 'S01' || k.end !== undefined || k.v.p0 === undefined) continue;
      const c = k.t.co ? this.g.company(k.t.co) : undefined;
      if (!c) continue;
      // 分割・併合で調整した株価で比べる（分割だけでは倍率は変わらない）
      const adj = (c.tc?.adj ?? 1) / Number(k.v.adj0 ?? 1);
      const m = (c.price * adj) / Number(k.v.p0);
      k.v.mult = Math.round(m * 100) / 100;
      if (m >= 10 && !k.v.ten) {
        k.v.ten = day;
        this.st.titles.push({ d: day, t: `伝説のテンバガー：${c.name}（分割調整後${m.toFixed(1)}倍）`, cid: c.id });
        if (this.g.s.holdings[c.id]?.shares) this.g.s.achievements['__tenbagger'] ??= this.g.s.tick || 1;
        this.ops.news(`${c.name}の株価が分割調整後で10倍に、伝説のテンバガーに`, `技術の実証から${day - k.d0}日。受注・増産・黒字化を経て、株価は当初の${m.toFixed(1)}倍になりました。`, 'pos', 3, k, 'company', [c.id], c.sector);
      }
    }
  }

  private tidy(day: number) {
    const st = this.st;
    if (st.cases.length > TH_TUNE.keepMax) {
      const old = st.cases.filter((k) => k.end !== undefined && day - k.end > 60).sort((a, b) => a.end! - b.end!);
      const drop = new Set(old.slice(0, st.cases.length - TH_TUNE.keepMax).map((k) => k.id));
      st.cases = st.cases.filter((k) => !drop.has(k.id));
    }
    st.cases = st.cases.filter((k) => k.end === undefined || day - k.end < TH_TUNE.keepDays);
    if (st.pend.length > 80) st.pend = st.pend.slice(-80);
    st.perks = st.perks.filter((p) => !(p.used !== undefined || p.exp < day) || day - Math.max(p.exp, p.used ?? 0) < 120);
    st.claims = st.claims.filter((c) => !c.paid || day - c.paid < 240);
    if (st.titles.length > 40) st.titles.splice(0, st.titles.length - 40);
    for (const [k, v] of Object.entries(st.cool)) if (v < day) delete st.cool[k];
  }

  // ===================== 本体からの呼び出し（配当・上場廃止） =====================
  /** 配当の支払いの直前：送金の停止（S49）なら 'hold'、株式で受け取る選択（S48）なら交付株数 */
  onDivPay(e: { k: string; cid: string; tk: string; cty: string; amt: number; pay: number }): 'hold' | { shares: number; px: number } | undefined {
    if (!this.on()) return undefined;
    const st = this.st;
    const fx = e.cty !== HOME && this.g.wx?.ready ? this.g.wx.fx(e.cty as CountryId) : 1;
    if (e.cty !== HOME && st.cases.some((k) => k.th === 'S49' && k.end === undefined && k.st === 'a' && k.t.c === e.cty)) { this.ops.holdFxDiv(e, fx); return 'hold'; }
    const k = st.cases.find((y) => y.th === 'S48' && y.end === undefined && y.t.co === e.cid && y.v.ch === 'stock' && !y.v.done && Math.abs(Number(y.v.pay) - e.pay) <= 1);
    if (!k) return undefined;
    k.v.done = 1;
    const px = Number(k.v.px);
    const shares = px > 0 ? Math.floor(e.amt / px) : 0;
    return shares > 0 ? { shares, px } : undefined;
  }
  /** 破綻による上場廃止の直前：請求権を記録し、清算の案件（S50）を始める */
  onDelist(c: Company, sh: number) {
    if (!this.on()) return;
    const x = this.ctx();
    const fx = this.g.fxOf(c);
    const net = ((c.cash ?? 0) - (c.debt ?? 0)) * fx;
    let per = net > 0 ? (net / Math.max(1, c.shares)) * 0.5 : 0;
    if (!(per > 0) && rnd(this.st) < 0.2) per = c.price * (0.03 + rnd(this.st) * 0.07);
    per = Math.floor(Math.max(0, per) * 100) / 100;
    if (sh > 0) this.ops.addClaim(c, sh);
    this.start(x, THEME_MAP.S50, { c: (c.cty ?? HOME) as CountryId }, { direct: true, cause: `${c.name}の経営破綻`, v: { cid: c.id, nm: c.name, coName: c.name, per, sh } });
  }

  // ===================== 画面・試験用 =====================
  /** 試験・開発パネル用：テーマを強制的に始める（本番の画面には出さない） */
  force(id: string, t?: ThTarget): ThCase | null {
    const d = THEME_MAP[id];
    if (!d) return null;
    return this.start(this.ctx(), d, t ?? null, { cause: '強制（試験）' });
  }
  /** 試験用：案件を次の段階へ進める（期限を今日にする） */
  hurry(k: ThCase) { k.until = this.g.day; }
}

const arr = <T>(x: T | T[] | undefined): T[] => (x === undefined ? [] : Array.isArray(x) ? x : [x]);
const clampK = (v: number, k: number) => Math.max(-k, Math.min(k, v));
/** 効き具合：段階の最初の10日で立ち上がり、最後の2割で弱まる */
export function level(k: ThCase, day: number): number {
  const len = Math.max(1, k.until - k.sd), age = day - k.sd;
  const up = Math.min(1, (age + 1) / Math.min(10, len));
  const left = (k.until - day) / len;
  return Math.max(0, Math.min(up, left < 0.2 ? Math.max(0.1, left / 0.2) : 1));
}
function targetsOf(w: WxState, f: WFx, k: ThCase): CountryId[] {
  switch (f.at ?? 'c') {
    case 'all': return w.countries.map((c) => c.id);
    case 'big': return [...w.countries].sort((a, b) => b.y * b.pLvl - a.y * a.pLvl).slice(0, 8).map((c) => c.id);
    case 'c2': return k.t.c2 ? [k.t.c2] : [];
    case 'both': return [k.t.c, k.t.c2].filter(Boolean) as CountryId[];
    default: return k.t.c ? [k.t.c] : [HOME];
  }
}

/** 既存イベントの id → 続編のテーマ */
export const EXT_BY: Record<string, ThDef[]> = {};
for (const d of THEMES) for (const e of d.ext ?? []) (EXT_BY[e] ??= []).push(d);
/** 発生枠で抽選するテーマ（抽選・企業の決議。日程・先行イベントの結果は枠に入れない） */
export const DRAWABLE: Record<'W' | 'S', ThDef[]> = {
  W: THEMES.filter((d) => d.ns === 'W' && (d.mode === 'draw' || d.mode === 'sched' || d.mode === 'corp') && d.bw !== 0),
  S: THEMES.filter((d) => d.ns === 'S' && (d.mode === 'draw' || d.mode === 'corp' || d.mode === 'sched') && d.bw !== 0),
};
