// テーマの処理から本体（Game）を動かす窓口。お金・株数・権利を変える処理はすべてここを通す。
// ・プレイヤーの現金は payCash／earnCash（取引履歴と同じ額）。株の受け渡しは pushTrade で約定履歴に残す。
// ・企業の株数を変えるときは、プレイヤー・投信・ETF・注文・拘束・配当権利・チャート・アドバイザー・ロックアップを一緒に直す。
// ・乱数を使わない（判断はテーマの乱数で呼び出し側が決める）。
import type { Game } from '../game';
import type { Company } from '../types';
import { fairValue, makeCompany, marketCap, marketIndex, dayTime, isHome } from '../market';
import { announceIpo, freshCompanyId, newName } from '../corporate';
import { pushNews } from '../news';
import { splitDiv, initDiv } from '../dividends';
import { TRADE_UNIT } from '../data';
import type { ThCo, ThCase } from './types';
type ThFxCty = import('../wx/types').CountryId;

const yen = (v: number) => `${Math.round(v).toLocaleString('ja-JP')}円`;
export const lotOf = (c: Pick<Company, 'tc'>) => c.tc?.lot ?? TRADE_UNIT;
export const tcOf = (c: Company): ThCo => (c.tc ??= {});

/** 株式の売買停止中か（個別・市場全体） */
export function haltedOf(c: Company, tick: number, hall?: number): string | null {
  if (hall !== undefined && tick < hall) return '市場全体の売買停止（サーキットブレーカー）中です';
  const h = c.tc?.halt;
  if (h !== undefined && Math.floor(tick / 8) < h) return `${c.tc?.haltWhy ?? '売買停止'}のため、売買を一時停止しています`;
  return null;
}

/** 価格の刻み（呼値）。細分化した銘柄は細かい刻み */
export function tickSize(c: Company, price: number): number {
  const fine = !!c.tc?.tick;
  if (price < 1000) return fine ? 0.1 : 1;
  if (price < 3000) return fine ? 0.5 : 1;
  if (price < 10000) return fine ? 1 : 5;
  if (price < 30000) return fine ? 5 : 10;
  return fine ? 10 : 50;
}

export class ThOps {
  constructor(private g: Game) {}
  private get s() { return this.g.s; }
  get day() { return this.g.day; }

  co(id?: string) { return id ? this.g.company(id) : undefined; }
  held(c: Company) { return this.s.holdings[c.id]?.shares ?? 0; }
  listedOk(c?: Company): c is Company { return !!c && c.status === 'listed' && !c.action && !c.pf; }

  // ===================== 業績・需給（企業） =====================
  tweak(c: Company, d: { rev?: number; margin?: number; growth?: number }) {
    const cl = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
    if (d.rev) c.revenue *= 1 + cl(d.rev, -0.25, 0.25);
    if (d.margin) c.margin = cl(c.margin + d.margin, -0.6, 0.6);
    if (d.growth) c.growth = cl(c.growth + d.growth, -0.3, 0.8);
  }
  shock(c: Company, x: number) { c.pendingShock += Math.max(-0.5, Math.min(0.5, x)); }
  flow(c: Company, x: number) { c.flow += Math.max(-0.05, Math.min(0.05, x)); }
  /** 会社の財務（売上高に対する割合で1回） */
  fin(c: Company, d: { cash?: number; debt?: number; eq?: number }) {
    const rv = c.revenue;
    if (d.cash) c.cash = Math.max(0, (c.cash ?? rv * 0.15) + d.cash * rv);
    if (d.debt) c.debt = Math.max(0, (c.debt ?? rv * 0.3) + d.debt * rv);
    if (d.eq) c.equity = (c.equity ?? rv * 0.4) + d.eq * rv;
  }
  halt(c: Company, days: number, why: string) { const t = tcOf(c); t.halt = this.day + days; t.haltWhy = why; }
  resume(c: Company) { if (c.tc) { delete c.tc.halt; delete c.tc.haltWhy; } }

  // ===================== 株数の変更 =====================
  /** 株式分割（既存の splitStock に、テーマの状態とロックアップの調整を足す） */
  split(c: Company, n: number) {
    if (!(n >= 2) || !Number.isInteger(n) || !this.listedOk(c)) return false;
    this.g.splitStock(c, n);
    const t = tcOf(c); t.adj = (t.adj ?? 1) * n;
    if (t.tr) t.tr *= n;
    const lk = this.s.vc?.lock[c.id]; if (lk) lk.sh *= n;
    return true;
  }

  /** 株式併合：n株→1株。端株は基準価格（併合前の株価）で現金に。整数にならない注文は理由を通知して取り消す */
  reverseSplit(c: Company, n: number): { frac: number; cash: number; canceled: number } | null {
    if (!(n >= 2) || !Number.isInteger(n) || c.status === 'delisted') return null;
    const s = this.s, g = this.g;
    const px = c.price;
    let canceled = 0;
    for (const o of s.orders.filter((x) => x.companyId === c.id)) {
      const q = o.qty / n;
      if (!Number.isInteger(q) || q % lotOf(c) !== 0) {
        g.cancelOrder(o.id, true);
        canceled++;
        g.emit({ type: 'notice', text: `${c.name}の株式併合（${n}株→1株）で注文株数が単元にならないため、注文を取り消しました（拘束を解除）`, tone: 'neu', cid: c.id });
      }
    }
    const m = (x: number) => x * n;
    c.price = m(c.price); c.prevClose = m(c.prevClose); c.dayOpen = m(c.dayOpen); c.dayHigh = m(c.dayHigh); c.dayLow = m(c.dayLow);
    c.dayVolume = Math.floor(c.dayVolume / n); c.shares = Math.max(1, Math.round(c.shares / n)); c.lastEps = m(c.lastEps);
    if (c.consensusEps !== undefined) c.consensusEps = m(c.consensusEps);
    if (c.offerPrice !== undefined) c.offerPrice = m(c.offerPrice);
    if (c.action?.price !== undefined) c.action.price = m(c.action.price);
    if (c.action?.ratio !== undefined) c.action.ratio = m(c.action.ratio);
    for (const x of s.companies) if (x !== c && x.action?.intoId === c.id && x.action.ratio !== undefined) x.action.ratio /= n;
    for (const k of c.candles) { k.o = m(k.o); k.h = m(k.h); k.l = m(k.l); k.c = m(k.c); k.v = Math.floor(k.v / n); }
    for (const tk of c.ticks) { tk.p = m(tk.p); if (tk.v) tk.v = Math.floor(tk.v / n); }
    for (const o of s.orders) if (o.companyId === c.id) { o.qty /= n; o.price *= n; }
    const f = s.flow;
    if (f) { if (f.buy[c.id]) f.buy[c.id] = Math.floor(f.buy[c.id] / n); if (f.sell[c.id]) f.sell[c.id] = Math.floor(f.sell[c.id] / n); }
    g.funds?.onSplit(c, 1 / n);
    for (const ef of Object.values(s.etf?.f ?? {})) for (const e of ef.q) if (e[0] === c.id) { e[1] /= n; e[2] *= n; }
    g.advisor?.onSplit(c.id, 1 / n);
    g.corp?.onSplit(c, 1 / n);
    splitDiv(c, 1 / n);
    const t = tcOf(c); t.adj = (t.adj ?? 1) / n; if (t.tr) t.tr = Math.floor(t.tr / n);
    const lk = s.vc?.lock[c.id]; if (lk) lk.sh = Math.floor(lk.sh / n);
    // プレイヤーの保有：端株は基準価格で精算
    const h = s.holdings[c.id];
    let frac = 0, cash = 0;
    if (h && h.shares > 0) {
      const newSh = Math.floor(h.shares / n);
      frac = h.shares - newSh * n;
      const costFrac = h.cost * (frac / h.shares);
      if (frac > 0) {
        cash = Math.floor(frac * px);
        g.earnCash(cash, 'stock', `${c.ticker} 株式併合の端株の精算（${frac}株×${yen(px)}）`);
        const realized = cash - costFrac;
        g.recordClose(realized); g.applyTax(realized);
        g.pushTrade(c, 'sell', frac, px, 0, 'delist', realized);
      }
      h.shares = newSh; h.cost -= costFrac;
      h.reserved = s.orders.filter((o) => o.companyId === c.id && o.side === 'sell').reduce((a, o) => a + o.qty, 0);
      if (h.shares <= 0) delete s.holdings[c.id];
      g.emit({ type: 'notice', text: `${c.name}が${n}株→1株の株式併合。保有株は${newSh.toLocaleString()}株${frac ? `（端株${frac}株は${yen(cash)}で精算）` : ''}`, tone: 'neu', cid: c.id });
    }
    return { frac, cash, canceled };
  }

  /**
   * 新株の発行（NPC が引き受ける：公募増資・第三者割当・公的資金・転換・株式報酬）。
   * 企業価値＝発行前の時価総額＋払込額になるよう売上を比例させる（理論上の希薄化だけが株価に出る）
   */
  issue(c: Company, k: number, px: number, opts: { cash?: boolean; scale?: boolean } = {}) {
    if (!(k > 0) || c.status === 'delisted') return 0;
    k = Math.round(k);
    const N = c.shares, P = c.price;
    if (opts.scale !== false) c.revenue *= (P * N + px * k) / (P * N);
    c.shares += k;
    if (opts.cash !== false) { c.cash = (c.cash ?? 0) + px * k; c.equity = (c.equity ?? 0) + px * k; }
    return k;
  }

  /** 自社株買い（市場から k 株。流通株を減らし自己株に） */
  buyback(c: Company, k: number) {
    k = Math.min(Math.round(k), Math.floor(c.shares * 0.2));
    if (!(k > 0)) return 0;
    const t = tcOf(c);
    c.shares -= k; t.tr = (t.tr ?? 0) + k;
    c.cash = Math.max(0, (c.cash ?? 0) - k * c.price);
    return k;
  }
  /** 自己株式の消却：発行済と自己株を同時に減らす。流通株（c.shares）は変えない */
  cancelTreasury(c: Company, k: number) {
    const t = tcOf(c);
    k = Math.min(Math.round(k), t.tr ?? 0);
    if (!(k > 0)) return 0;
    t.tr = (t.tr ?? 0) - k;
    return k;
  }
  /** 発行済株式数（流通＋自己株） */
  issued(c: Company) { return c.shares + (c.tc?.tr ?? 0); }

  // ===================== 権利（プレイヤー） =====================
  /** 株主割当増資の権利確定（基準日）：権利落ちの理論価格に合わせて株価を調整し、NPC の行使分を発行する */
  rightsRecord(c: Company, per: number, px: number, npcRate: number): { mine: number } {
    const P = c.price;
    const mine = Math.floor(this.held(c) / per);
    const terp = (P * per + px) / (per + 1);
    const k = terp / P;
    this.adjustPrice(c, k);
    // NPC の行使分（プレイヤーの分は払込みのときに発行）
    const npcNew = Math.floor(((c.shares - this.held(c)) / per) * npcRate);
    // 売上は払込みの額に比例させる（全員が行使したときに理論価格どおりになる）。価格は上で調整済みなので発行前の株価で計る
    c.price /= k;
    this.issue(c, npcNew, px);
    c.price *= k;
    return { mine };
  }
  /** 株主割当の払込み（プレイヤー）。行使した分だけ現金を払い、株を受け取る */
  rightsExercise(c: Company, qty: number, px: number): boolean {
    if (!(qty > 0)) return true;
    const cost = qty * px;
    if (!this.g.payCash(cost, 'stock', `${c.ticker} 株主割当増資の払込み（${qty}株×${yen(px)}）`)) return false;
    const h = (this.s.holdings[c.id] ??= { shares: 0, reserved: 0, cost: 0 });
    h.shares += qty; h.cost += cost;
    this.g.pushTrade(c, 'buy', qty, px, 0, 'ipo');
    this.issue(c, qty, px);
    return true;
  }

  /** 価格の一括調整（権利落ち・分離など。前日終値・チャートの最後の足も同じ比率） */
  adjustPrice(c: Company, k: number) {
    c.price = Math.max(1, c.price * k); c.prevClose *= k; c.dayOpen *= k; c.dayHigh *= k; c.dayLow *= k;
    const lc = c.candles[c.candles.length - 1];
    if (lc) { lc.o *= k; lc.h *= k; lc.l *= k; lc.c = c.price; }
  }

  /** 現物配当：c が保有する other の株を、c の株主へ1株あたり r 株配る。端株は other の株価で現金に */
  inKind(c: Company, other: Company, r: number): { got: number; cash: number } {
    const s = this.s, g = this.g;
    const perVal = other.price * r;
    const k = Math.max(0.5, 1 - perVal / Math.max(1e-9, c.price));
    this.adjustPrice(c, k);
    c.revenue *= k;
    const h = s.holdings[c.id];
    let got = 0, cash = 0;
    if (h && h.shares > 0) {
      const exact = h.shares * r;
      got = Math.floor(exact);
      cash = Math.floor((exact - got) * other.price);
      if (got > 0) {
        const ho = (s.holdings[other.id] ??= { shares: 0, reserved: 0, cost: 0 });
        ho.shares += got; ho.cost += got * other.price;
        g.pushTrade(other, 'buy', got, other.price, 0, 'delist');
      }
      if (cash > 0) g.earnCash(cash, 'dividend', `${c.ticker} 現物配当の端株の精算`);
      g.emit({ type: 'notice', text: `${c.name}の現物配当：${other.name}株${got.toLocaleString()}株${cash ? `と端株の代金${yen(cash)}` : ''}を受け取りました`, tone: 'gold', cid: c.id });
    }
    for (const f of Object.values(s.funds?.funds ?? {})) for (const p of f.pos) if (p.id === c.id) { /* 投信は現物を受け取らず、同額を現金で受け取る（端株の扱いと同じ） */ f.cash += p.sh * perVal; }
    for (const ef of Object.values(s.etf?.f ?? {})) for (const e of ef.q) if (e[0] === c.id) ef.c += e[1] * perVal;
    return { got, cash };
  }

  /** 会社分割（スピンオフ）：c の事業の f を新しい上場会社に。株主へ1株につき ratio 株。合計の価値は変えない */
  spinOff(c: Company, f: number, ratio: number, label: string): Company | null {
    const s = this.s, g = this.g;
    if (!(f > 0 && f < 0.8) || c.status === 'delisted') return null;
    const rnd = (() => { let x = (c.shares + s.tick) >>> 0 || 7; return { next: () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return (x % 100000) / 100000; } }; })();
    const nm = newName(s, rnd, c.sector);
    const childPx = (c.price * f) / ratio;
    const ch = makeCompany(freshCompanyId(s), c.sector, nm.ticker, nm.name, `${c.name}から分離した${label}。`, childPx, (c.revenue * f) / 1e8, c.margin, c.growth, c.divYield, c.health, rnd, s.economy);
    ch.cty = c.cty; ch.ind = c.ind; ch.iso = c.iso; ch.beta = c.beta; ch.vol = c.vol;
    ch.shares = Math.max(1000, Math.round(c.shares * ratio));
    ch.price = ch.prevClose = ch.dayOpen = ch.dayHigh = ch.dayLow = childPx;
    ch.listedDay = this.day;
    ch.earningsDay = c.earningsDay;
    ch.lastEps = c.lastEps * f / ratio;
    ch.cash = (c.cash ?? 0) * f; ch.debt = (c.debt ?? 0) * f; ch.equity = (c.equity ?? 0) * f;
    ch.candles = [{ t: dayTime(this.day), o: childPx, h: childPx, l: childPx, c: childPx, v: 0 }];
    ch.dv = initDiv(ch, g.fxOf(ch), this.day);
    ch.tc = { adj: 1 };
    this.adjustPrice(c, 1 - f);
    c.revenue *= 1 - f; c.lastEps *= 1 - f;
    if (c.consensusEps !== undefined) c.consensusEps *= 1 - f;
    if (c.cash) c.cash *= 1 - f; if (c.debt) c.debt *= 1 - f; if (c.equity) c.equity *= 1 - f;
    if (c.dv) c.dv.dps *= 1 - f;
    for (const k of c.candles) { k.o *= 1 - f; k.h *= 1 - f; k.l *= 1 - f; k.c *= 1 - f; }
    const before = marketIndex(s);
    s.companies.push(ch);
    g.reindex();
    let cap = 0;
    for (const x of s.companies) if (x.status !== 'delisted' && isHome(x)) cap += marketCap(x);
    if (isHome(ch)) s.economy.indexBase = (cap / before) * 1000;
    // 注文：c の指値・逆指値は価格の基準が変わるので取り消して拘束を解除する
    for (const o of s.orders.filter((x) => x.companyId === c.id)) { g.cancelOrder(o.id, true); g.emit({ type: 'notice', text: `${c.name}の会社分割で株価の基準が変わるため、注文を取り消しました（拘束を解除）`, tone: 'neu', cid: c.id }); }
    const h = s.holdings[c.id];
    if (h && h.shares > 0) {
      const exact = h.shares * ratio;
      const got = Math.floor(exact);
      const cash = Math.floor((exact - got) * childPx);
      const moved = h.cost * f;
      h.cost -= moved;
      if (got > 0) {
        s.holdings[ch.id] = { shares: got, reserved: 0, cost: moved * (got / exact) };
        g.pushTrade(ch, 'buy', got, (moved * (got / exact)) / got, 0, 'delist');
      }
      if (cash > 0) {
        g.earnCash(cash, 'stock', `${c.ticker} 会社分割の端株の精算`);
        const realized = cash - moved * (1 - got / exact);
        g.recordClose(realized); g.applyTax(realized);
      }
      g.emit({ type: 'notice', text: `${c.name}の会社分割：新会社${ch.name}の株${got.toLocaleString()}株を受け取りました`, tone: 'gold', cid: ch.id });
    }
    for (const fd of Object.values(s.funds?.funds ?? {})) { const p = fd.pos.find((x) => x.id === c.id); if (p) fd.pos.push({ id: ch.id, sh: p.sh * ratio }); }
    for (const ef of Object.values(s.etf?.f ?? {})) { const e = ef.q.find((x) => x[0] === c.id); if (e) ef.q.push([ch.id, e[1] * ratio, childPx]); }
    return ch;
  }

  /** 公開買付け・MBO・株式交換（既存の上場廃止の仕組みに乗せる） */
  tender(c: Company, kind: 'tob' | 'mbo', price: number, days: number, acquirer: string) {
    c.action = { kind, announceDay: this.day, endDay: this.day + days, price: Math.round(price), acquirer };
    c.pendingShock += Math.log((price * 0.985) / c.price);
  }
  exchange(c: Company, into: Company, ratio: number, days: number) {
    c.action = { kind: 'merger', announceDay: this.day, endDay: this.day + days, intoId: into.id, acquirer: into.name, ratio: Math.round(ratio * 1000) / 1000 };
  }
  /** 公開買付けの撤回・不成立：上場廃止の予定を取り消し、拘束していた応募株を戻す */
  withdraw(c: Company, k: ThCase) {
    if (c.action && (c.action.kind === 'tob' || c.action.kind === 'mbo' || c.action.kind === 'merger')) c.action = undefined;
    this.releaseTender(c, k);
    c.pendingShock -= 0.12;
  }
  /** 応募（保有株を拘束。1回だけ） */
  tenderApply(c: Company, k: ThCase): number {
    const h = this.s.holdings[c.id];
    if (!h || k.v.tq) return Number(k.v.tq ?? 0);
    const q = h.shares - h.reserved;
    if (q <= 0) return 0;
    h.reserved += q; k.v.tq = q;
    return q;
  }
  releaseTender(c: Company, k: ThCase) {
    const q = Number(k.v.tq ?? 0);
    if (!q) return;
    const h = this.s.holdings[c.id];
    if (h) h.reserved = Math.max(0, h.reserved - q);
    k.v.tq = 0;
  }

  /** 特別配当（既存の配当の仕組み：次の支払いに上乗せ。翌期の予想配当に加えない） */
  specialDiv(c: Company, perLocal: number) { if (c.dv) c.dv.sp = (c.dv.sp ?? 0) + perLocal; }

  /** 上場維持基準割れ（既存の整理銘柄の手続き） */
  delistStandards(c: Company, days: number) {
    c.action = { kind: 'standards', announceDay: this.day, endDay: this.day + days };
    c.pendingShock -= 0.25;
  }
  /** 経営破綻（既存の破綻処理：整理期間の後に上場廃止） */
  bankrupt(c: Company) {
    c.status = 'distressed';
    c.action = { kind: 'bankrupt', announceDay: this.day, endDay: this.day + 5 };
    c.delistDay = this.day + 5;
    c.pendingShock -= 0.6;
  }

  // ===================== 新規上場（既存の IPO の仕組み） =====================
  /** 超大型IPO：既存の告知（announceIpo）で上場候補を作り、規模を大きくする。公募価格・抽選・配分・上場は既存の処理 */
  megaIpo(r: () => number, days: number): import('../types').Ipo {
    const s = this.s;
    const ipo = announceIpo(s, { next: r } as import('../rng').Rng, this.day);
    const c = ipo.company;
    const m = 12 + Math.floor(r() * 10);
    c.revenue *= m; c.shares = Math.round(c.shares * m);
    ipo.offered = Math.round((ipo.offered * m) / 100) * 100;
    ipo.listDay = this.day + days;
    ipo.hype = Math.max(0.05, Math.min(0.95, ipo.hype + (r() - 0.5) * 0.4));
    c.tc = { lot: 100, adj: 1 };
    return ipo;
  }
  ipoOf(id: number) { return this.s.ipos.find((i) => i.id === id); }
  /** 上場の延期：申込金は拘束したまま、上場日だけ後ろへ（取消は既存の申込の取消でできる） */
  ipoDelay(id: number, days: number) { const i = this.ipoOf(id); if (i && i.status === 'upcoming') i.listDay = this.day + days; }
  /** 上場の中止：申込金を全額返し、候補を取り下げる（1回だけ） */
  ipoCancel(id: number): number {
    const s = this.s;
    const i = this.ipoOf(id);
    if (!i || i.status !== 'upcoming') return 0;
    const back = i.app?.reserved ?? 0;
    if (back > 0) { s.cash += back; s.reservedCash -= back; this.g.emit({ type: 'notice', text: `${i.company.name}の上場中止により、IPOの申込金${yen(back)}の拘束を解除しました`, tone: 'neu' }); }
    i.app = undefined;
    s.ipos = s.ipos.filter((x) => x !== i);
    return back;
  }


  // ===================== 優待・外貨配当・残余財産（S09・S49・S50） =====================
  fxOf(c: Company) { return this.g.fxOf(c); }
  /** 優待券を付与する（権利確定日に1回。同じ企業・同じ日の二重付与はしない） */
  addPerk(c: Company, v: number, exp: number) {
    const th = this.s.th!;
    if (th.perks.some((p) => p.cid === c.id && p.exp === exp)) return;
    th.perks.push({ id: th.nid++, cid: c.id, nm: c.name, v, exp });
    this.notify(`${c.name}の株主優待券（${yen(v)}分）を受け取りました。期限は${exp}日目です`, 'pos', c.id);
  }
  /** 優待券を使う（会社の負担で現金相当の値引き。1回だけ。期限切れ・廃止後の未使用は使えない） */
  usePerk(id: number): { ok: boolean; text: string } {
    const th = this.s.th!;
    const p = th.perks.find((x) => x.id === id);
    if (!p) return { ok: false, text: '優待券がありません' };
    if (p.used !== undefined) return { ok: false, text: 'この優待券は使用済みです' };
    if (p.exp < this.day) return { ok: false, text: 'この優待券は期限切れです' };
    p.used = this.day;
    this.g.earnCash(p.v, 'other', `株主優待：${p.nm}`);
    const c = this.co(p.cid);
    if (c) c.cash = (c.cash ?? 0) - p.v / this.fxOf(c);
    return { ok: true, text: `${p.nm}の優待券（${yen(p.v)}分）を使いました` };
  }
  /** 送金が止まった配当を原通貨で記録する（支払いの代わりに。権利は確定済み） */
  holdFxDiv(e: { k: string; cid: string; tk: string; cty: string; amt: number }, fx: number) {
    const th = this.s.th!;
    if (th.fxdiv.some((x) => x.k === e.k)) return;
    th.fxdiv.push({ k: e.k, cid: e.cid, tk: e.tk, cty: e.cty as ThFxCty, amt: e.amt / Math.max(1e-9, fx), day: this.day });
    this.notify(`${e.tk}の配当（${yen(e.amt)}相当）は決済制限で送金が止まりました。解除後に1回だけ入金されます`, 'neu', e.cid);
  }
  /** 決済制限の解除：止まっていた配当をその日の為替で1回だけ入金（権利は再判定しない） */
  releaseFxDiv(k: ThCase) {
    const th = this.s.th!;
    const cty = k.t.c;
    const due = th.fxdiv.filter((x) => x.cty === cty);
    if (!due.length) return 0;
    th.fxdiv = th.fxdiv.filter((x) => x.cty !== cty);
    let sum = 0;
    for (const x of due) {
      const fx = this.g.wx?.ready ? this.g.wx.fx(x.cty) : 1;
      const amt = Math.floor(x.amt * fx);
      if (amt <= 0) continue;
      this.g.earnCash(amt, 'dividend', `配当金（送金再開）：${x.tk}`);
      this.g.applyTax(amt);
      this.s.stats.dividends += amt; this.s.stats.cumProfit += amt;
      sum += amt;
    }
    k.v.paid = sum;
    return sum;
  }
  /** 破綻した企業の請求権を記録（上場廃止の時点の保有株） */
  addClaim(c: Company, sh: number) {
    const th = this.s.th!;
    if (sh <= 0 || th.claims.some((x) => x.cid === c.id)) return;
    th.claims.push({ cid: c.id, tk: c.ticker, nm: c.name, sh, day: this.day });
  }
  /** 残余財産の分配（1回だけ。残額ゼロなら支払いなし） */
  payClaim(k: ThCase) {
    const th = this.s.th!;
    const cl = th.claims.find((x) => x.cid === String(k.v.cid));
    if (!cl || cl.paid) return 0;
    cl.paid = this.day;
    const amt = Math.floor(cl.sh * Number(k.v.per ?? 0));
    if (amt > 0) {
      this.g.earnCash(amt, 'stock', `残余財産の分配：${cl.tk}`);
      this.g.recordClose(amt);
      this.g.applyTax(amt);
    }
    k.v.got = amt;
    return amt;
  }

  // ===================== 現金（プレイヤー） =====================
  earn(amount: number, cat: 'dividend' | 'stock' | 'other', label: string) { if (amount > 0) this.g.earnCash(Math.floor(amount), cat, label); }
  notify(text: string, tone: 'pos' | 'neg' | 'neu' | 'gold', cid?: string) { this.g.emit({ type: 'notice', text, tone, cid }); }
  news(title: string, body: string, tone: 'pos' | 'neg' | 'neu', imp: 1 | 2 | 3, k: ThCase, kind: 'world' | 'company', cos: string[], sector?: Company['sector']) {
    return pushNews(this.s, { title, body, importance: imp, tone, sectors: sector ? [sector] : [], companies: cos, kind, th: k.id, countries: k.t.c ? [k.t.c, ...(k.t.c2 ? [k.t.c2] : [])] : undefined });
  }
  fair(c: Company) { return fairValue(c, this.s.economy); }
  cap(c: Company) { return marketCap(c); }
}
