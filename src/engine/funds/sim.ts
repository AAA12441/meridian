// 投資信託・ETF と積立投資の本体。
// ファンドは独自の値動きを持たず、実際に組み入れた企業の株価・配当・為替・債券・金から基準価額を計算する。
import type { CalEvent } from '../calendar';
import { weekdayOf } from '../calendar';
import type { ExtHost, Extension } from '../ext';
import type { Company } from '../types';
import { COUNTRY_DEFS, COUNTRY_MAP } from '../wx/countries';
import { gdpPerCap, nominalGdp } from '../wx/model';
import { wxOf } from '../wx/registry';
import type { CountryId } from '../wx/types';
import { FUND_DEFS, FUND_MAP, FUND_ORDER, LAUNCH_NAV, REB_DAYS, type FundDef, type FundId, type Universe } from './defs';
import { divMetrics, yieldNow } from '../dividends';
import type { FundBond, FundHolding, FundState, FundsState, Plan, PlanItem, PlanRun, TargetAlloc } from './types';

/** ファンドが本体に求める機能 */
export interface FundHost extends ExtHost {
  company(id: string): Company | undefined;
  /** 金の仲値（円/g） */
  goldPrice(): number;
  /** 譲渡益・分配金の課税（マイナスは損失）。戻り値は今回の徴収額（還付はマイナス） */
  tax(gain: number): number;
  /** 個別株を予算内で成行買い（最低売買単位の倍数）。実際に払った金額と株数 */
  buyStock(id: string, budget: number): { qty: number; amt: number; error?: string };
  /** 積立で使ってはいけない資金（コンビニの運転資金・ローン返済予定額） */
  reserveNeeds(): number;
  /** 効果音 */
  sound(kind: 'buy' | 'sell' | 'plan' | 'run' | 'dist' | 'goal'): void;
  /** 保有個別株の評価額・国債・不動産の純資産（目標配分の計算用） */
  allocBase(): { stock: number; bond: number; estate: number; gold: number; cash: number };
  /** 円換算の為替（国内は1） */
  fx(c: Company): number;
  /** 受け取った分配金の記録（配当金管理の画面用） */
  logDiv(rec: import('../dividends').DivPay): void;
}

export const FUND_CASH_TARGET = 0.005;
const BOND_DURATION = 6;
const MAX_HIST = 480;
export const MIN_ORDER = 100;

export type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

export function newFundsState(): FundsState {
  return {
    v: 1, funds: {}, hold: {}, plans: [], runs: [], trades: [], distLog: [],
    target: { on: false, stockFund: 60, stock: 15, bond: 10, estate: 10, gold: 0, cash: 5 },
    income: { conv: 0, rent: 0, dividend: 0, salary: 0, bonus: 0, side: 0 }, planPrincipal: 0, nextPlanId: 1, track: [],
  };
}

const r2 = (x: number) => Math.round(x * 100) / 100;
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

export class FundSim implements Extension {
  private devCache: { day: number; set: Set<CountryId> } | null = null;
  private dayNotes: { runs: PlanRun[] } = { runs: [] };

  constructor(readonly h: FundHost) {
    this.ensure();
  }

  get st(): FundsState { return this.h.s.funds!; }

  /** 保存データの準備。旧セーブには新規項目だけを追加し、まだないファンドをこの日に設定する */
  ensure() {
    const s = this.h.s;
    s.funds ??= newFundsState();
    const st = s.funds;
    st.target ??= newFundsState().target;
    st.income ??= { conv: 0, rent: 0, dividend: 0, salary: 0, bonus: 0, side: 0 };
    st.income.salary ??= 0; st.income.bonus ??= 0; st.income.side ??= 0;
    st.track ??= [];
    st.fav ??= [];
    st.realized ??= {};
    for (const id of FUND_ORDER) if (!st.funds[id]) this.launch(FUND_MAP[id]);
    for (const h of Object.values(st.hold)) h.paid ??= h.cost;
  }

  // ===================== 評価 =====================
  fund(id: string): FundState | undefined { return this.st.funds[id]; }
  def(id: string): FundDef { return FUND_MAP[id as FundId]; }

  /** ファンドの純資産（円）。今の株価・為替・金価格で計算 */
  value(id: string): number { return this.calc(id).v; }
  /** 今の基準価額（1口あたり） */
  navNow(id: string): number { return this.calc(id).nav; }
  /** 毎回いまの価格で計算する（株価は売買の影響でティックの途中でも動くため、キャッシュしない） */
  private calc(id: string): { v: number; nav: number } {
    const f = this.st.funds[id];
    if (!f) return { v: 0, nav: LAUNCH_NAV };
    let v = f.cash;
    for (const p of f.pos) { const co = this.h.company(p.id); if (co && co.status !== 'delisted') v += p.sh * co.price; }
    for (const b of f.bonds ?? []) v += b.v;
    if (f.gold) v += f.gold * this.h.goldPrice();
    for (const x of f.sub ?? []) v += x.u * this.navNow(x.f);
    return { v, nav: f.units > 0 ? v / f.units : LAUNCH_NAV };
  }
  private dirty() { /* 互換のため残す（計算は毎回行う） */ }

  /** 保有ファンドの評価額 */
  holdingValue(id: string): number { const h = this.st.hold[id]; return h ? h.u * this.navNow(id) : 0; }
  assets(): number { let v = 0; for (const id of Object.keys(this.st.hold)) v += this.holdingValue(id); return v; }
  liabilities(): number { return 0; }
  /** 投資元本（現金から払い込んだ額）の合計 */
  principal(): number { return Object.values(this.st.hold).reduce((a, h) => a + h.paid, 0); }
  distTotal(): number { return Object.values(this.st.hold).reduce((a, h) => a + h.distTotal, 0); }

  // ===================== 組入の世界 =====================
  universe(): Universe {
    const day = this.h.day;
    if (!this.devCache || this.devCache.day !== day) {
      const w = wxOf(this.h.s);
      const set = new Set<CountryId>();
      for (const c of w?.w.countries ?? []) if (gdpPerCap(c) >= 400) set.add(c.id);
      if (!w) for (const d of COUNTRY_DEFS) set.add(d.id);
      this.devCache = { day, set };
    }
    const dev = this.devCache.set;
    const listed = this.h.s.companies.filter((c) => c.status === 'listed' && c.price > 0 && !c.action);
    return {
      listed,
      fcap: (c) => c.shares * c.price * clamp(0.55 + 0.08 * c.health, 0.55, 0.95),
      developed: (cty) => dev.has(cty),
      // 実際の年間1株配当÷株価（v12.4。以前は目標利回りを固定で使っていた）
      dy: (c) => yieldNow(c, this.h.fx(c)),
      safety: (c) => divMetrics(c, this.h.fx(c)).safety,
      streak: (c) => c.dv?.streak ?? 0,
      mom: (c) => { const k = c.candles; const p = k[Math.max(0, k.length - 121)]?.c; return p ? Math.log(c.price / p) : 0; },
    };
  }

  /** 組入候補と目標比率 */
  targetWeights(d: FundDef, u = this.universe()): { c: Company; w: number }[] {
    if (!d.select) return [];
    let list = d.select(u).filter((c) => c.price > 0);
    if (d.max) list = [...list].sort((a, b) => u.fcap(b) - u.fcap(a)).slice(0, d.max);
    if (!list.length) return [];
    const raw = list.map((c) => ({ c, w: d.weight === 'equal' ? 1 : d.weight === 'divcap' ? u.fcap(c) * Math.max(0.001, u.dy(c)) : u.fcap(c) }));
    let tot = raw.reduce((a, x) => a + x.w, 0);
    for (const x of raw) x.w /= tot;
    // 1銘柄の上限：超えた分を残りに比例配分（数回くり返す）
    const cap = d.capW && d.capW * raw.length > 1 ? d.capW : 0;
    if (cap) {
      for (let k = 0; k < 20; k++) {
        let excess = 0, free = 0;
        for (const x of raw) { if (x.w > cap) { excess += x.w - cap; x.w = cap; } else if (x.w < cap) free += x.w; }
        if (excess < 1e-9 || free <= 0) break;
        for (const x of raw) if (x.w < cap) x.w += excess * (x.w / free);
      }
      tot = raw.reduce((a, x) => a + x.w, 0);
      for (const x of raw) x.w /= tot;
    }
    return raw;
  }

  /** 債券の利回り（%）：政策金利＋期間プレミアム＋信用スプレッド（社債はさらに上乗せ） */
  bondYield(cty: CountryId, corp: boolean): number {
    const k = wxOf(this.h.s)?.country(cty);
    if (!k) return 2;
    let y = k.rate + 0.8 + Math.max(0, k.rating - 2) * 0.35 + k.stress * 3;
    if (corp) y += 1.0 + k.stress * 4;
    return clamp(y, -0.5, 40);
  }
  private bondTargets(): { c: CountryId; corp: boolean; w: number }[] {
    const w = wxOf(this.h.s);
    const list = (w?.w.countries ?? []).map((c) => ({ c: c.id, g: nominalGdp(c), dev: gdpPerCap(c) >= 400 && c.rating <= 4 }));
    const tot = list.reduce((a, x) => a + x.g, 0) || 1;
    const out: { c: CountryId; corp: boolean; w: number }[] = [];
    const corpTot = list.filter((x) => x.dev).reduce((a, x) => a + x.g, 0) || 1;
    for (const x of list) {
      out.push({ c: x.c, corp: false, w: 0.7 * x.g / tot });
      if (x.dev) out.push({ c: x.c, corp: true, w: 0.3 * x.g / corpTot });
    }
    return out;
  }

  // ===================== 設定・リバランス =====================
  private launch(d: FundDef) {
    const day = this.h.day;
    const seed = d.aum0 * 1e8;
    const f: FundState = {
      id: d.id, start: day, units: seed / LAUNCH_NAV, cash: seed, inc: 0, pos: [], nav: LAUNCH_NAV, hist: [[day, LAUNCH_NAV]], aum: [[day, d.aum0]],
      lastReb: day, changes: [], dists: [], feeTotal: 0, incomeTotal: 0,
    };
    this.st.funds[d.id] = f;
    this.dirty();
    this.rebalance(f, true);
    this.dirty();
    f.nav = this.navNow(d.id);
    f.hist = [[day, r2(f.nav)]];
  }

  /** 目標の構成に組み替える（売買は今の価格。基準価額はほぼ変わらない） */
  rebalance(f: FundState, initial = false) {
    const d = FUND_MAP[f.id];
    const day = this.h.day;
    this.dirty();
    const total = this.value(f.id);
    const invest = total * (1 - FUND_CASH_TARGET);
    if (d.select) {
      const tw = this.targetWeights(d);
      if (!tw.length) { f.lastReb = day; return; }
      const before = new Set(f.pos.map((p) => p.id));
      let turnover = 0;
      const oldVal = new Map(f.pos.map((p) => [p.id, p.sh * (this.h.company(p.id)?.price ?? 0)]));
      const pos = tw.map((x) => ({ id: x.c.id, sh: (invest * x.w) / x.c.price }));
      for (const p of pos) turnover += Math.abs(invest * (tw.find((x) => x.c.id === p.id)!.w) - (oldVal.get(p.id) ?? 0));
      for (const [id, v] of oldVal) if (!pos.some((p) => p.id === id)) turnover += v;
      f.pos = pos;
      f.cash = total - invest;
      if (!initial) {
        const cost = turnover * (d.tradeCost ?? 0.0002); // 売買コスト（既定0.02%、アクティブは0.4%）
        f.cash -= cost;
        const after = new Set(pos.map((p) => p.id));
        const add = [...after].filter((x) => !before.has(x));
        const del = [...before].filter((x) => !after.has(x));
        if (add.length || del.length) {
          f.changes.unshift({ d: day, add: add.map((id) => this.h.company(id)?.ticker ?? id), del: del.map((id) => this.h.company(id)?.ticker ?? id) });
          if (f.changes.length > 40) f.changes.length = 40;
        }
      }
    } else if (d.cat === 'bond') {
      const tb = this.bondTargets();
      const fxOf = (c: CountryId) => wxOf(this.h.s)?.fx(c) ?? 1;
      f.bonds = tb.map((x) => ({ c: x.c, corp: x.corp, v: invest * x.w, y: this.bondYield(x.c, x.corp), fx: fxOf(x.c) }));
      f.cash = total - invest;
    } else if (d.cat === 'gold') {
      f.gold = invest / this.h.goldPrice();
      f.cash = total - invest;
    } else if (d.mix) {
      f.sub ??= d.mix.map((m) => ({ f: m.f, u: 0 }));
      for (const m of d.mix) {
        const x = f.sub.find((s) => s.f === m.f) ?? (f.sub.push({ f: m.f, u: 0 }), f.sub[f.sub.length - 1]);
        const navS = this.navNow(m.f);
        const want = invest * m.w;
        const cur = x.u * navS;
        this.subTrade(f, x, want - cur);
      }
    }
    f.lastReb = day;
    this.dirty();
  }

  /** バランス型が組入ファンドの口数を設定・解約する（組入ファンドの基準価額は変わらない） */
  private subTrade(f: FundState, x: { f: FundId; u: number }, yen: number) {
    if (Math.abs(yen) < 1) return;
    const sub = this.st.funds[x.f];
    const nav = this.navNow(x.f);
    let du = yen / nav;
    if (du < 0) du = Math.max(du, -x.u);
    x.u += du;
    sub.units += du;
    sub.cash += du * nav;
    f.cash -= du * nav;
    this.dirty();
  }

  /** 現金を目標水準に保つ：余れば今の比率で買い増し、足りなければ比率どおりに売る */
  private deploy(f: FundState) {
    this.dirty();
    const total = this.value(f.id);
    if (total <= 0) return;
    const excess = f.cash - total * FUND_CASH_TARGET;
    if (Math.abs(excess) < total * FUND_CASH_TARGET && f.cash >= 0) return;
    const parts: { v: number; apply: (yen: number) => void }[] = [];
    for (const p of f.pos) {
      const c = this.h.company(p.id);
      if (!c || c.status === 'delisted' || c.price <= 0) continue;
      parts.push({ v: p.sh * c.price, apply: (y) => { p.sh = Math.max(0, p.sh + y / c.price); } });
    }
    for (const b of f.bonds ?? []) parts.push({ v: b.v, apply: (y) => { b.v = Math.max(0, b.v + y); } });
    if (f.gold !== undefined) { const gp = this.h.goldPrice(); parts.push({ v: f.gold * gp, apply: (y) => { f.gold = Math.max(0, f.gold! + y / gp); } }); }
    for (const x of f.sub ?? []) parts.push({ v: x.u * this.navNow(x.f), apply: (y) => { f.cash += y; this.subTrade(f, x, y); } });
    const tv = parts.reduce((a, p) => a + p.v, 0);
    if (tv <= 0) return;
    for (const p of parts) p.apply(excess * (p.v / tv));
    f.cash -= excess;
    this.dirty();
  }

  // ===================== 日次の処理 =====================
  stepTick() { /* 基準価額は参照時に計算する（キャッシュあり） */ }

  stepDay(day: number) {
    this.dirty();
    const st = this.st;
    for (const id of FUND_ORDER) this.fundDay(st.funds[id], day);
    this.runPlans(day);
    // 資産推移（投信の評価額と払込元本）
    if (Object.keys(st.hold).length || st.track.length) {
      st.track.push([day, Math.round(this.assets()), Math.round(this.principal())]);
      if (st.track.length > 1200) st.track = st.track.filter((_, i) => i % 2 === 0 || i > st.track.length - 400);
    }
  }

  private fundDay(f: FundState, day: number) {
    const d = FUND_MAP[f.id];
    // 債券：利回りの変化による価格変動・利子・為替・債務不履行
    if (f.bonds) {
      const w = wxOf(this.h.s);
      for (const b of f.bonds) {
        const y = this.bondYield(b.c, b.corp);
        const fx = w?.fx(b.c) ?? 1;
        const k = w?.country(b.c);
        b.v *= Math.max(0.5, 1 - BOND_DURATION * (y - b.y) / 100) * (b.fx > 0 ? fx / b.fx : 1);
        if (k && k.stress > 0.85 && k.rating >= 7 && (b.def === undefined || day - b.def > 720)) {
          b.def = day;
          b.v *= b.corp ? 0.55 : 0.65;
          this.h.news({ title: `${COUNTRY_MAP[b.c].short}の${b.corp ? '社債' : '国債'}が債務不履行、世界債券ファンドの基準価額に影響`, body: `${COUNTRY_MAP[b.c].name}の財政・金融危機で、${b.corp ? '企業の社債' : '国債'}の元利払いが滞りました。保有する債券の評価額を引き下げています。`, importance: 2, tone: 'neg', sectors: [], companies: [], kind: 'world' } as any);
        }
        const income = b.v * Math.max(0, y) / 100 / 240;
        f.cash += income; f.incomeTotal += income;
        if (d.dist) f.inc += income;
        b.y = y; b.fx = fx;
      }
    }
    // 信託報酬（純資産から日割りで差し引く。保有者の現金からは取らない）
    this.dirty();
    const fee = this.value(f.id) * d.fee / 100 / 240;
    f.cash -= fee; f.feeTotal += fee;
    // リバランス
    if (day - f.lastReb >= REB_DAYS[d.reb]) this.rebalance(f);
    this.deploy(f);
    // 分配（四半期）
    // 毎月分配型は毎月15日目、それ以外は四半期ごと
    if (d.dist && (d.distMonthly ? day % 20 === 15 : day % 60 === 35) && f.inc > 0 && f.units > 0) this.distribute(f, day);
    // ほかの投資家の資金の出入り（毎月。基準価額で設定・解約するので基準価額は変わらない）
    if (day % 20 === 0) this.npcFlow(f, day);
    this.dirty();
    f.nav = this.navNow(f.id);
    f.hist.push([day, r2(f.nav)]);
    if (f.hist.length > MAX_HIST) {
      // 古い記録は10日ごとに間引く（直近1年＝240日は毎日）。50年でも約1,400点
      const cut = f.hist.length - 240;
      f.hist = f.hist.filter((x, i) => i >= cut || x[0] % 10 === 0);
    }
    if (day % 20 === 0) { f.aum.push([day, Math.round(this.value(f.id) / 1e8)]); if (f.aum.length > 400) f.aum.splice(0, f.aum.length - 400); }
  }

  private distribute(f: FundState, day: number) {
    const total = f.inc;
    const per = total / f.units;
    f.inc = 0;
    f.cash -= total;
    f.dists.unshift({ d: day, per: r2(per) });
    if (f.dists.length > 400) f.dists.length = 400; // 成績（分配金再投資）の計算に使うので100年分を残す
    // バランス型が組入れている口数の分配金は、そのバランス型の現金に入れる。
    // 以前は組入ファンドの純資産から分配分が減るだけで、バランス型は分配を受け取れず価値が流出していた
    for (const g of Object.values(this.st.funds)) {
      const x = g.sub?.find((y) => y.f === f.id);
      if (!x || !(x.u > 0)) continue;
      const amt = per * x.u;
      g.cash += amt; g.incomeTotal += amt;
      if (this.def(g.id).dist) g.inc += amt;
    }
    const h = this.st.hold[f.id];
    this.dirty();
    if (h && h.u > 0) {
      const gross = Math.floor(per * h.u);
      if (gross <= 0) { this.dirty(); return; }
      // いったん現金で受け取って源泉徴収し、再投資型は税引後の額で同じファンドを買い増す
      this.h.earn(gross, 'dividend', `分配金：${FUND_MAP[f.id].short}`);
      const tax = this.h.tax(gross);
      this.h.logDiv({ d: day, k: `fund:${f.id}@${day}`, cid: f.id, tk: FUND_MAP[f.id].ticker, nm: FUND_MAP[f.id].short, sh: h.u, per, gross, tax: Math.max(0, tax), src: 'fund' });
      const net = Math.floor(gross - Math.max(0, tax));
      if (net > 0) {
        h.distTotal += net;
        if (h.dist === 'reinvest' && net >= 1 && this.h.pay(net, 'fund', `分配金の再投資：${FUND_MAP[f.id].short}`)) {
          // 再投資した分は「配当収入に連動する積立」の原資から除く（以前は再投資済みの分をもう一度積み立てていた）
          this.st.income.dividend -= net;
          const nav = this.navNow(f.id);
          const u = net / nav;
          h.u += u; h.cost += net;
          f.units += u; f.cash += net;
          this.pushTrade({ d: day, tick: this.h.tick, f: f.id, t: 'fund', side: 'buy', q: u, px: nav, amt: net, src: 'reinvest' });
        }
        this.h.s.stats.dividends += net;
        this.st.distLog.unshift({ d: day, f: f.id, u: h.u, per, gross: Math.round(gross), net, mode: h.dist });
        if (this.st.distLog.length > 200) this.st.distLog.length = 200;
        this.h.sound('dist');
        this.h.notify(`${FUND_MAP[f.id].short}の分配金 ${net.toLocaleString()}円を${h.dist === 'reinvest' ? '再投資しました' : '受け取りました'}`, 'pos');
      }
    }
    this.dirty();
  }

  private npcFlow(f: FundState, day: number) {
    const past = f.hist.find((x) => x[0] >= day - 60)?.[1] ?? f.nav;
    const r3 = f.nav / past - 1;
    const playerU = this.st.hold[f.id]?.u ?? 0;
    const npcU = Math.max(0, f.units - playerU);
    const nav = this.navNow(f.id);
    const rate = clamp(0.004 + 0.25 * r3, -0.05, 0.06);
    let du = npcU * rate;
    const floor = (FUND_MAP[f.id].aum0 * 1e8 / LAUNCH_NAV) * 0.1;
    if (du < 0) du = Math.max(du, -(npcU - floor));
    if (!(Math.abs(du) > 0)) return;
    f.units += du;
    f.cash += du * nav;
    this.deploy(f);
  }

  // ===================== 企業の出来事 =====================
  /** 株式分割：保有株数を増やす（評価額は変わらない） */
  /** 権利落ち日：組入株の配当をファンドの現金に計上（同時に株価が配当分下がるので基準価額は変わらない） */
  onExDividend(c: Company, perYen: number) {
    for (const id of FUND_ORDER) {
      const f = this.st.funds[id];
      const p = f?.pos.find((x) => x.id === c.id);
      if (!f || !p || p.sh <= 0) continue;
      const amt = p.sh * perYen;
      f.cash += amt; f.incomeTotal += amt;
      if (this.def(id).dist) f.inc += amt;
    }
    this.dirty();
  }
  onSplit(c: Company, n: number) {
    for (const f of Object.values(this.st.funds)) for (const p of f.pos) if (p.id === c.id) p.sh *= n;
    this.dirty();
  }
  /** 上場廃止：個別株と同じ条件で精算（倒産は無価値、TOB は買付価格、統合は株式交換） */
  onDelist(c: Company, reason: string, settle: number, into?: Company, ratio?: number) {
    for (const f of Object.values(this.st.funds)) {
      const i = f.pos.findIndex((p) => p.id === c.id);
      if (i < 0) continue;
      const p = f.pos[i];
      f.pos.splice(i, 1);
      let note = '';
      if (reason === 'bankrupt') note = '倒産（評価額ゼロ）';
      else if (reason === 'merger' && into && into.status !== 'delisted' && ratio) {
        const q = f.pos.find((x) => x.id === into.id);
        if (q) q.sh += p.sh * ratio; else f.pos.push({ id: into.id, sh: p.sh * ratio });
        note = `${into.ticker}株に交換`;
      } else { f.cash += p.sh * settle; note = '上場廃止で現金化'; }
      f.changes.unshift({ d: this.h.day, add: [], del: [c.ticker], note: `${c.name}：${note}` });
      if (f.changes.length > 40) f.changes.length = 40;
    }
    this.dirty();
  }
  /** 共通ウォレットの記録（積立の収入連動に使う） */
  onLedger(cat: string, amount: number) {
    const inc = this.st.income;
    if (cat === 'conv') inc.conv += amount;
    else if (cat === 'rent' || cat === 'estateOp') inc.rent += amount;
    else if (cat === 'dividend') inc.dividend += amount;
    else if (cat === 'salary') inc.salary += amount;
    else if (cat === 'bonus') inc.bonus += amount;
    else if (cat === 'side') inc.side += amount;
  }

  // ===================== 売買 =====================
  private pushTrade(t: FundsState['trades'][number]) {
    this.st.trades.unshift(t);
    if (this.st.trades.length > 400) this.st.trades.length = 400;
  }

  /** 金額を指定して買う（端数口数あり）。基準価額で約定し、手数料はかからない */
  buy(id: string, yen: number, src: 'manual' | 'plan' = 'manual', plan?: number): Result<{ units: number; nav: number }> {
    const f = this.st.funds[id];
    if (!f) return { ok: false, error: 'ファンドが見つかりません' };
    const a = Math.floor(yen);
    if (!(a >= MIN_ORDER)) return { ok: false, error: `${MIN_ORDER}円以上で指定してください` };
    const nav = this.navNow(id);
    if (!(nav > 0)) return { ok: false, error: '基準価額を計算できません' };
    if (!this.h.pay(a, 'fund', `${src === 'plan' ? '積立：' : ''}${FUND_MAP[id as FundId].short}の購入`)) return { ok: false, error: '現金が不足しています' };
    const u = a / nav;
    f.units += u;
    f.cash += a;
    const h = (this.st.hold[id] ??= { u: 0, cost: 0, paid: 0, dist: FUND_MAP[id as FundId].dist ? 'cash' : 'reinvest', distTotal: 0 });
    h.u += u; h.cost += a; h.paid += a;
    this.dirty();
    this.pushTrade({ d: this.h.day, tick: this.h.tick, f: id, t: 'fund', side: 'buy', q: u, px: nav, amt: a, src, plan });
    if (src === 'manual') { this.h.sound('buy'); this.h.changed(); }
    return { ok: true, units: u, nav };
  }

  /** 口数を指定して売る（解約）。受取額は1円未満切り捨て */
  sell(id: string, units: number): Result<{ amount: number; pl: number }> {
    const f = this.st.funds[id];
    const h = this.st.hold[id];
    if (!f || !h || h.u <= 0) return { ok: false, error: '保有していません' };
    const u = Math.min(units, h.u);
    if (!(u > 0)) return { ok: false, error: '口数を指定してください' };
    const nav = this.navNow(id);
    const amt = Math.floor(u * nav);
    const ratio = u / h.u;
    const cost = h.cost * ratio;
    const pl = amt - cost;
    f.units -= u;
    f.cash -= amt;
    h.u -= u; h.cost -= cost; h.paid -= h.paid * ratio;
    if (h.u < 1e-9) delete this.st.hold[id];
    // 売却代金を受け取ってから源泉徴収する（以前は先に徴収し、現金が少ないと税が取れずに消えていた）
    this.h.earn(amt, 'fund', `${FUND_MAP[id as FundId].short}の売却`);
    this.h.tax(pl);
    (this.st.realized ??= {})[id] = (this.st.realized[id] ?? 0) + pl;
    this.dirty();
    this.pushTrade({ d: this.h.day, tick: this.h.tick, f: id, t: 'fund', side: 'sell', q: u, px: nav, amt, src: 'manual', pl });
    this.h.sound('sell');
    this.h.changed();
    return { ok: true, amount: amt, pl };
  }

  /** お気に入りの切り替え */
  toggleFav(id: string): boolean {
    const L = (this.st.fav ??= []);
    const i = L.indexOf(id);
    if (i >= 0) L.splice(i, 1); else if (FUND_MAP[id as FundId]) L.push(id);
    this.h.changed();
    return i < 0;
  }
  isFav(id: string) { return (this.st.fav ?? []).includes(id); }
  /** 口数を指定して買うときの金額（1円未満切り上げ。端数の分だけ指定より少し多く買える） */
  costOfUnits(id: string, units: number): number { return Math.ceil(units * this.navNow(id)); }
  setDistMode(id: string, mode: 'cash' | 'reinvest') { const h = this.st.hold[id]; if (h) { h.dist = mode; this.h.changed(); } }

  // ===================== 積立 =====================
  /** その日が積立日か。毎日取引できるので休場日はない。月は20日で「存在しない日付」は起きないが、21日以上は月末（20日）に読み替える */
  isDue(p: Plan, day: number): boolean {
    if (day < p.start || (p.end !== null && day > p.end)) return false;
    const dom = clamp(Math.round(p.dom), 1, 20) - 1;
    switch (p.freq) {
      case 'daily': return true;
      case 'weekly': return weekdayOf(day) === p.wd;
      case 'biweekly': return weekdayOf(day) === p.wd && Math.floor((day - p.start) / 7) % 2 === 0;
      case 'monthly': return day % 20 === dom;
      case 'quarterly': return day % 60 === (clamp(p.mon, 0, 2) * 20 + dom);
      case 'yearly': return day % 240 === (clamp(p.mon, 0, 11) * 20 + dom);
      case 'custom': return (day - p.start) % Math.max(1, Math.round(p.every)) === 0;
      // 給料日：月末の給与・賞与の入金後に runPayday から実行する（ここでは扱わない）
      case 'payday': return false;
    }
  }
  nextDue(p: Plan, from = this.h.day + 1): number | null {
    for (let d = Math.max(from, p.start); d < from + 500; d++) {
      if (p.end !== null && d > p.end) return null;
      if (this.isDue(p, d) || (p.freq === 'payday' && d % 20 === 0)) return d;
    }
    return null;
  }
  /** 積立で使える現金（指値注文の拘束分は元から現金に含まれない。運転資金・ローン返済予定・最低残高を残す） */
  planCash(p?: Plan): number {
    return Math.max(0, this.h.s.cash - this.h.reserveNeeds() - (p?.minCash ?? 0));
  }
  incomeOf(p: Plan): number { return p.incomeSrc.reduce((a, k) => a + this.st.income[k], 0); }
  /** 今回の積立予定額 */
  planAmount(p: Plan): number {
    let a = 0;
    if (p.mode === 'fixed') a = p.amount;
    else if (p.mode === 'income') a = Math.max(0, this.incomeOf(p) - p.incBase) * p.pct / 100;
    else if (p.mode === 'cash') a = Math.max(0, this.h.s.cash - this.h.reserveNeeds()) * p.pct / 100;
    else a = this.planCash(p);
    if (p.cap > 0) a = Math.min(a, p.cap);
    return Math.floor(Math.max(0, a));
  }
  /** 1か月あたりの積立予定額（固定金額のみ正確） */
  monthlyAmount(p: Plan): number {
    const per = p.mode === 'fixed' ? p.amount : p.cap;
    const n = p.freq === 'daily' ? 20 : p.freq === 'weekly' ? 20 / 7 : p.freq === 'biweekly' ? 10 / 7 : p.freq === 'monthly' ? 1 : p.freq === 'quarterly' ? 1 / 3 : p.freq === 'yearly' ? 1 / 12 : p.freq === 'payday' ? 1 : 20 / Math.max(1, p.every);
    return per * n;
  }

  validatePlan(p: Partial<Plan>): string | null {
    if (!p.items || !p.items.length) return '積立先を1つ以上選んでください';
    const sum = p.items.reduce((a, x) => a + x.w, 0);
    if (Math.abs(sum - 100) > 0.01) return `配分の合計を100%にしてください（現在 ${Math.round(sum * 100) / 100}%）`;
    if (p.items.some((x) => !(x.w > 0))) return '配分は0%より大きくしてください';
    for (const x of p.items) {
      if (x.t === 'fund' && !FUND_MAP[x.id as FundId]) return '存在しないファンドが含まれています';
      if (x.t === 'stock') { const c = this.h.company(x.id); if (!c || c.status === 'delisted') return '上場していない銘柄が含まれています'; }
    }
    if (new Set(p.items.map((x) => x.t + x.id)).size !== p.items.length) return '同じ積立先が重複しています';
    if (p.mode === 'fixed' && !((p.amount ?? 0) >= MIN_ORDER)) return `積立金額は${MIN_ORDER}円以上にしてください`;
    if ((p.mode === 'income' || p.mode === 'cash') && !((p.pct ?? 0) > 0 && (p.pct ?? 0) <= 100)) return '割合は0〜100%で指定してください';
    if (p.mode === 'income' && !(p.incomeSrc ?? []).length) return '収入の種類を選んでください';
    if (p.freq === 'custom' && !((p.every ?? 0) >= 1)) return '間隔は1日以上にしてください';
    if (p.end !== null && p.end !== undefined && p.start !== undefined && p.end < p.start) return '終了日は開始日より後にしてください';
    return null;
  }

  /** 積立プランの作成（有効化はプレイヤーが明示的に選んだときのみ） */
  createPlan(input: Partial<Plan>): Result<{ plan: Plan }> {
    const day = this.h.day;
    const p: Plan = {
      id: this.st.nextPlanId, name: input.name?.trim() || `積立プラン${this.st.nextPlanId}`, enabled: input.enabled ?? false,
      mode: input.mode ?? 'fixed', amount: Math.floor(input.amount ?? 10_000), pct: input.pct ?? 10, incomeSrc: input.incomeSrc ?? ['conv', 'rent', 'dividend'],
      cap: Math.floor(input.cap ?? 0), minCash: Math.floor(input.minCash ?? 0), freq: input.freq ?? 'monthly', dom: input.dom ?? 1, mon: input.mon ?? 0, wd: input.wd ?? 0, every: input.every ?? 10,
      start: input.start ?? day + 1, end: input.end ?? null, items: (input.items ?? []).map((x) => ({ ...x })), onShort: input.onShort ?? 'skip', useTarget: input.useTarget ?? false,
      goal: Math.floor(input.goal ?? 0), lastDay: -1, incBase: 0, invested: 0, runs: 0, created: day,
    };
    p.incBase = this.incomeOf(p);
    const err = this.validatePlan(p);
    if (err) return { ok: false, error: err };
    this.st.nextPlanId++;
    this.st.plans.push(p);
    this.h.sound('plan');
    this.h.changed();
    return { ok: true, plan: p };
  }
  updatePlan(id: number, patch: Partial<Plan>): Result<{ plan: Plan }> {
    const p = this.st.plans.find((x) => x.id === id);
    if (!p) return { ok: false, error: 'プランが見つかりません' };
    const next = { ...p, ...patch, id: p.id, lastDay: p.lastDay, invested: p.invested, runs: p.runs, created: p.created };
    if (patch.items) next.items = patch.items.map((x) => ({ ...x }));
    const err = this.validatePlan(next);
    if (err) return { ok: false, error: err };
    if (patch.mode === 'income' && p.mode !== 'income') next.incBase = this.incomeOf(next);
    Object.assign(p, next);
    this.h.changed();
    return { ok: true, plan: p };
  }
  /** 積立の解除（買った資産はそのまま保有） */
  removePlan(id: number) { this.st.plans = this.st.plans.filter((x) => x.id !== id); this.h.changed(); }
  setPlanEnabled(id: number, on: boolean) {
    const p = this.st.plans.find((x) => x.id === id);
    if (!p) return;
    p.enabled = on;
    if (on && p.mode === 'income') p.incBase = this.incomeOf(p);
    this.h.sound(on ? 'plan' : 'sell');
    this.h.changed();
  }

  /** 資産の区分ごとの評価額（目標配分用） */
  allocation(): TargetAlloc {
    const base = this.h.allocBase();
    const out: TargetAlloc = { stockFund: 0, stock: base.stock, bond: base.bond, estate: base.estate, gold: base.gold, cash: base.cash };
    for (const id of Object.keys(this.st.hold)) {
      const v = this.holdingValue(id);
      const cat = FUND_MAP[id as FundId].cat;
      if (cat === 'bond') out.bond += v;
      else if (cat === 'gold') out.gold += v;
      else if (cat === 'reit') out.estate += v;
      else if (cat === 'balanced') { out.stockFund += v * 0.6; out.bond += v * 0.3; out.estate += v * 0.1; }
      else out.stockFund += v;
    }
    return out;
  }
  itemCat(x: PlanItem): keyof TargetAlloc {
    if (x.t === 'stock') return 'stock';
    const cat = FUND_MAP[x.id as FundId].cat;
    return cat === 'bond' ? 'bond' : cat === 'gold' ? 'gold' : cat === 'reit' ? 'estate' : 'stockFund';
  }
  /** 目標配分との差（%ポイント、プラス＝不足） */
  allocGap(): Record<keyof TargetAlloc, number> {
    const a = this.allocation();
    const tot = Object.values(a).reduce((x, y) => x + y, 0) || 1;
    const t = this.st.target;
    const keys: (keyof TargetAlloc)[] = ['stockFund', 'stock', 'bond', 'estate', 'gold', 'cash'];
    return Object.fromEntries(keys.map((k) => [k, t[k] - (a[k] / tot) * 100])) as Record<keyof TargetAlloc, number>;
  }
  /** 今回の配分（目標配分モードでは不足している区分へ多めに） */
  planWeights(p: Plan): PlanItem[] {
    if (!p.useTarget || !this.st.target.on) return p.items;
    const gap = this.allocGap();
    const adj = p.items.map((x) => ({ ...x, w: x.w * Math.max(0.05, gap[this.itemCat(x)]) }));
    if (!adj.some((x) => gap[this.itemCat(x)] > 0)) return p.items;
    const tot = adj.reduce((a, x) => a + x.w, 0);
    return adj.map((x) => ({ ...x, w: (x.w / tot) * 100 }));
  }

  /** 1つのプランを実行（同じ日には1回だけ） */
  runPlan(p: Plan, day: number): PlanRun | null {
    const key = `${p.id}@${day}`;
    if (p.lastDay >= day || this.st.runs.some((r) => r.key === key)) return null;
    p.lastDay = day;
    const want = this.planAmount(p);
    const avail = this.planCash(p);
    const run: PlanRun = { key, plan: p.id, d: day, want, amt: 0, status: 'ok', items: [] };
    if (p.mode === 'income') p.incBase = this.incomeOf(p);
    if (want < MIN_ORDER) {
      run.status = 'skip';
      run.reason = p.mode === 'income' ? '前回からの対象収入がありません' : p.mode === 'surplus' ? '最低現金残高を超える余剰資金がありません' : `積立額が${MIN_ORDER}円未満です`;
    } else {
      let budget = want;
      if (want > avail) {
        if (p.onShort === 'skip') { run.status = 'skip'; run.reason = `使える現金が不足（必要 ${want.toLocaleString()}円・使える額 ${Math.floor(avail).toLocaleString()}円。運転資金・返済用に${Math.round(this.h.reserveNeeds() + (p.minCash ?? 0)).toLocaleString()}円を残しています）`; budget = 0; }
        else if (p.onShort === 'pause') { run.status = 'paused'; run.reason = `使える現金が不足したため積立を一時停止（必要 ${want.toLocaleString()}円）`; p.enabled = false; budget = 0; }
        else { budget = Math.floor(avail); run.status = 'partial'; run.reason = `使える現金の範囲（${budget.toLocaleString()}円）で積立`; if (budget < MIN_ORDER) { run.status = 'skip'; budget = 0; } }
      }
      if (budget > 0) {
        const items = this.planWeights(p);
        let why = '';
        for (const x of items) {
          const part = Math.floor((budget * x.w) / 100);
          if (part < MIN_ORDER && x.t === 'fund') continue;
          if (x.t === 'fund') {
            const r = this.buy(x.id, part, 'plan', p.id);
            if (r.ok) run.items.push({ t: 'fund', id: x.id, amt: part, q: r.units });
            else why ||= r.error;
          } else {
            const r = this.h.buyStock(x.id, part);
            if (r.qty > 0) {
              run.items.push({ t: 'stock', id: x.id, amt: r.amt, q: r.qty });
              this.pushTrade({ d: day, tick: this.h.tick, f: x.id, t: 'stock', side: 'buy', q: r.qty, px: r.amt / r.qty, amt: r.amt, src: 'plan', plan: p.id });
            } else why ||= r.error ?? '';
          }
        }
        run.amt = run.items.reduce((a, x) => a + x.amt, 0);
        if (run.amt === 0) { run.status = 'fail'; run.reason = `購入できませんでした（${why || '金額が1株・最低購入額に届かない、または買付上限'}）`; }
        else if (run.amt < budget - 1 && run.status === 'ok') { run.status = 'partial'; run.reason = `個別株は1株に満たない ${Math.round(budget - run.amt).toLocaleString()}円を購入せず現金に残しました`; }
        p.invested += run.amt;
        this.st.planPrincipal += run.amt;
        p.runs++;
      }
    }
    this.st.runs.unshift(run);
    if (this.st.runs.length > 400) this.st.runs.length = 400;
    // 目標資産額
    if (p.goal > 0 && !p.goalHit && this.planValue(p) >= p.goal) {
      p.goalHit = day;
      this.h.sound('goal');
      this.h.notify(`積立「${p.name}」が目標資産額 ${p.goal.toLocaleString()}円に到達しました`, 'gold');
    }
    return run;
  }
  /** プランの積立先の評価額（ほかの経路で買った分も含む） */
  planValue(p: Plan): number {
    let v = 0;
    for (const x of p.items) {
      if (x.t === 'fund') v += this.holdingValue(x.id);
      else { const c = this.h.company(x.id); const h = this.h.s.holdings[x.id]; if (c && h) v += h.shares * c.price; }
    }
    return v;
  }

  /** 給料日の積立：給与・賞与が共通ウォレットに入金された後に呼ばれる */
  runPayday(day: number) { this.runPlans(day, true); }
  runPlans(day: number, payday = false) {
    const done: PlanRun[] = [];
    for (const p of this.st.plans) {
      if (!p.enabled) continue;
      if (payday ? !(p.freq === 'payday' && day >= p.start && (p.end === null || day <= p.end)) : !this.isDue(p, day)) continue;
      const r = this.runPlan(p, day);
      if (r) done.push(r);
    }
    if (!done.length) return;
    // 通知と効果音はまとめて1回
    const ok = done.filter((r) => r.amt > 0);
    const ng = done.filter((r) => r.amt === 0);
    if (ok.length) {
      this.h.sound('run');
      this.h.notify(`積立 ${ok.length}件を実行：合計 ${ok.reduce((a, r) => a + r.amt, 0).toLocaleString()}円`, 'pos');
    }
    if (ng.length) this.h.notify(`積立 ${ng.length}件を見送り：${ng[0].reason ?? ''}${ng.length > 1 ? ' ほか' : ''}`, 'neg');
    this.h.changed();
  }

  calendar(from: number, to: number): CalEvent[] {
    const out: CalEvent[] = [];
    for (const p of this.st.plans) {
      if (!p.enabled) continue;
      let d = this.nextDue(p, from);
      let n = 0;
      while (d !== null && d <= to && n < 12) { out.push({ day: d, kind: 'event', label: `積立：${p.name}`, sub: p.mode === 'fixed' ? `${p.amount.toLocaleString()}円` : undefined, route: '/funds/plans' }); d = this.nextDue(p, d + 1); n++; }
    }
    for (const id of Object.keys(this.st.hold)) {
      const d = FUND_MAP[id as FundId];
      if (!d.dist) continue;
      for (let x = from; x <= to; x++) if (x % 60 === 35) out.push({ day: x, kind: 'dividend', label: `分配金：${d.short}`, route: `/fund/${id}` });
    }
    return out;
  }
}

export { FUND_DEFS };
export type { FundBond, FundHolding };
