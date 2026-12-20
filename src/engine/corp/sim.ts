// 企業グループ・NPCの自律経営（v40・セーブ v43）の進行。CorpSim は Extension（game.corp、状態 s.corp）。
// ・1日1回（Game.step の日付が変わるとき）。無限モードだけ（人生モードの状態では何もしない）。testFlags.corpOff で停止。
// ・乱数は独自（s.corp.rs＝経営、s.corp.ds＝決済）。メイン・世界経済・flow・テーマ・カジノの乱数を使わない。
// ・NPC同士の買収・子会社の設立・持株会社化・売却・清算は、通常の時間進行の中で実際のお金と株の移動を伴って起きる。
//   プレイヤーの起業・売買・投稿・ライバル機能（v38で終了）に関係なく動く。
// ・旧セーブは開始日から（過去の買収を作らない）。
import type { Game } from '../game';
import type { Company, DelistReason } from '../types';
import type { Extension } from '../ext';
import type { CalEvent } from '../calendar';
import type { Crisis, Decision, Outcome } from '../decide';
import { pushCrisis } from '../decide';
import { pushNews } from '../news';
import { testFlags } from '../features';
import type { CountryId, IndustryId } from '../wx/types';
import { COUNTRY_MAP } from '../wx/countries';
import { INDUSTRY_MAP } from '../wx/industries';
import {
  MONTH, YEAR, addCash, addEq, companyOf, computeCtrl, entForCompany, entOf, fin, hash01, hist, members, moveShares, newCorp, newPrivate,
  floatSh, playerSh, rnd, rootOf, scaleHolders, sharesOut, type Ctrl,
} from './core';
import { stepDeals, release, review } from './deal';
import { brandBase, groupFits, maybeCounter, stepStrategy, subName, subPlan, upstreamOf, downstreamOf } from './strategy';
import type { CorpState, Deal, Ent } from './types';
import { STYLE_NAME } from './types';
import { stepSupply } from './supply';
import { stepProducts } from './products';
import { stepTech, techFx, TECHS, TECH_DEF, adoption } from './tech';
import { stepNations, natFx, currencyGroups } from './nations';
import { IND20, IND20_MAP, type Ind20 } from './ind20';
import { newProduct, quote } from './products';
import { FIRM_IND } from '../firm/industries';
import type { EvAcc } from '../wx/events';
import type { WxState } from '../wx/types';
import type { NatTrend, Product, TechId, TechStage, Union } from './types';
import { NAT_TREND_NAME, TECH_NAME, TECH_STAGE_NAME } from './types';

const yen = (v: number) => (Math.abs(v) >= 1e12 ? `${(v / 1e12).toFixed(2)}兆円` : `${Math.round(v / 1e8).toLocaleString()}億円`);

export class CorpSim implements Extension {
  private _ctrl: Ctrl | null = null;
  private _ctrlDay = -1;
  /** 事実の出来事を受け取る（SNS の投稿の材料。公表済みの事実だけ） */
  onFact: ((f: CorpFact) => void) | null = null;
  constructor(public g: Game) {
    const s = g.s;
    s.corp ??= newCorp(s.seed ?? 1, g.day);
    const st = s.corp;
    st.past ??= []; st.con ??= []; st.prods ??= []; st.tech ??= {}; st.era ??= []; st.nat ??= {}; st.unions ??= []; st.q ??= [];
  }
  get st(): CorpState { return this.g.s.corp!; }
  get day() { return this.g.day; }
  /** 無限モードだけ（人生モードの状態では動かない） */
  on(): boolean { return this.g.mode === 'endless' && !!this.g.wx?.ready && !testFlags.corpOff; }

  /** 支配関係（議決権の過半数）。台帳が変わったとき（dirty）と、月が変わったとき（増資・自社株買いで発行済株式数が変わる分）に作り直す */
  ctrl(): Ctrl {
    if (!this._ctrl || Math.floor(this._ctrlDay / MONTH) !== Math.floor(this.day / MONTH)) { const a = this.prof ? performance.now() : 0; this._ctrl = computeCtrl(this.g); this._ctrlDay = this.day; if (this.prof) { this.prof.ctrl = (this.prof.ctrl ?? 0) + performance.now() - a; this.prof.ctrlN = (this.prof.ctrlN ?? 0) + 240; } }
    return this._ctrl;
  }
  dirty() { this._ctrl = null; }
  /** 処理時間の内訳（試験・開発用。状態には保存しない） */
  prof: Record<string, number> | null = null;

  // ===================== Extension =====================
  stepDay(day: number) {
    const st = this.st;
    if (day <= st.last) return;
    st.last = day;
    if (!this.on()) return;
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const P = this.prof;
    const tm = (k: string, f: () => unknown) => { if (!P) { f(); return; } const a = performance.now(); f(); P[k] = (P[k] ?? 0) + performance.now() - a; };
    tm('fix', () => this.reconcile());
    tm('deals', () => stepDeals(this, day));
    tm('counter', () => maybeCounter(this));
    tm('strategy', () => stepStrategy(this, day));
    tm('supply', () => stepSupply(this, day));
    tm('products', () => stepProducts(this, day));
    tm('tech', () => stepTech(this, day));
    tm('nations', () => stepNations(this, day));
    const ms = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
    st.ms = st.ms === undefined ? ms : st.ms * 0.95 + ms * 0.05;
  }
  stepTick() { /* 日次だけ */ }
  assets() { return 0; }
  liabilities() { return 0; }
  calendar(from: number, to: number): CalEvent[] {
    const out: CalEvent[] = [];
    for (const d of this.st.deals) {
      if (d.st !== 'public' || d.due < from || d.due > to) continue;
      const t = entOf(this.st, d.tgt);
      if (!t || !playerSh(this.g, t)) continue;
      out.push({ day: d.due, kind: 'theme', title: `${t.nm}：公開買付けの期限`, sub: entOf(this.st, d.buyer)?.nm ?? '' } as unknown as CalEvent);
    }
    return out;
  }

  // ===================== 共通の小道具 =====================
  rateOf(cty: string): number { return this.g.s.wx?.countries.find((c) => c.id === cty)?.rate ?? 2; }
  /** 買い手のグループ（頂点の支配下の全法人）が対象に持つ議決権の割合 */
  groupPct(buyer: string, tgt: string): number {
    const c = this.ctrl(), r = rootOf(c, buyer);
    const t = entOf(this.st, tgt);
    if (!t) return 0;
    let n = 0;
    for (const [o, h] of Object.entries(this.st.own[tgt] ?? {})) if (rootOf(c, o) === r) n += h.sh;
    return n / Math.max(1, sharesOut(this.g, t));
  }
  groupSize(id: string): number { const c = this.ctrl(); return members(c, rootOf(c, id)).length; }
  /** 相乗効果（利益率のポイント）：関係が近いほど大きい。公開情報（業種・国）だけで決まる */
  synergy(b: Ent, t: Ent): number {
    let s = 0.004;
    if (b.ind === t.ind) s += 0.01;
    if (upstreamOf(b.ind).includes(t.ind) || downstreamOf(b.ind).includes(t.ind)) s += 0.008;
    if (b.cty === t.cty) s += 0.003;
    return Math.min(0.02, s);
  }
  subPlan(e: Ent) { return subPlan(this, e); }

  news(title: string, body: string, imp: 1 | 2 | 3, tone: 'pos' | 'neg' | 'neu', d: Deal | null, es: Ent[]) {
    const g = this.g;
    const cids = es.map((e) => companyOf(g, e)?.id).filter((x): x is string => !!x);
    const big = es.some((e) => fin(g, e).cap > 3e12);
    const item = pushNews(g.s, { title, body, importance: big && imp < 3 ? ((imp + 1) as 2 | 3) : imp, tone, sectors: es.map((e) => e.sec), companies: cids, kind: 'company', countries: [...new Set(es.map((e) => e.cty))] as CountryId[], ...(d ? { ck: d.id } : {}) });
    this.onFact?.({ k: 'news', d: this.day, title, body, deal: d?.id, ents: es.map((e) => e.id), tone, nid: item.id });
    // 保有銘柄に関わるものはプレイヤーに知らせる
    if (cids.some((id) => g.s.holdings[id]?.shares)) g.emit({ type: 'notice', text: title, tone: tone === 'neg' ? 'neg' : 'gold', cid: cids[0] });
  }

  // ===================== 判断カード（保有者だけ） =====================
  askTender(d: Deal, c: Company) {
    const g = this.g;
    const t = entOf(this.st, d.tgt)!, b = entOf(this.st, d.buyer)!;
    const q = g.s.holdings[c.id]?.shares ?? 0;
    const out = sharesOut(g, t);
    pushCrisis(g, {
      kind: 'corp', cat: 'invest', sev: 'important', icon: 'firm', force: false,
      title: `${c.name}株の公開買付け：応募しますか`,
      why: `${b.nm}が${c.name}株を1株${Math.round(d.px).toLocaleString()}円で買い付けます（上限は発行済株式の${(d.max / out * 100).toFixed(0)}%）。`,
      now: `あなたの保有 ${q.toLocaleString()}株・現在の株価 ${Math.round(c.price).toLocaleString()}円`,
      impact: `応募すると成立時に買付価格で売れます（上限を超える応募は按分）。不成立なら株は戻ります。応募しなければ株主のまま残り、成立後も配当と議決権は続きます${d.max >= out * 0.95 ? '（全株の取得を目指す案件なので、成立すると残りの株は同じ価格で買い取られます）' : ''}。`,
      choices: [
        { id: 'tender', label: '応募する', pros: [`1株${Math.round(d.px).toLocaleString()}円で売れる見込み`], cons: ['成立前は売却できない（応募株を拘束）', '上限を超えると一部だけ買い取られる'] },
        { id: 'keep', label: '応募せずに持ち続ける', pros: ['株主として残り、今後の配当・値上がりを受けられる'], cons: ['成立後は親会社の方針の影響を受ける'] },
      ],
      advice: `買付価格は現在の株価の${(d.px / c.price * 100).toFixed(0)}%です。成立の条件・期限・ほかの提案の有無を確かめて判断しましょう（成立は保証されません）`,
      go: { path: `/groups/deal/${d.id}`, label: '案件の経過を見る' },
      data: { k: d.id, cid: c.id }, until: d.due - 1, dflt: 'keep',
    });
  }
  tenderResult(d: Deal, ok: boolean) {
    const dq = this.g.s.dq;
    if (dq) dq.q = dq.q.filter((x) => !(x.kind === 'corp' && x.data.k === d.id));
    void ok;
  }
  cardOf(c: Crisis, d: Decision): Decision | null {
    const deal = this.st.deals.find((x) => x.id === c.data.k);
    if (!deal || deal.st !== 'public') return null;
    return { ...d, choices: c.choices };
  }
  runCrisis(c: Crisis, choice: string): Outcome {
    const g = this.g;
    const d = this.st.deals.find((x) => x.id === c.data.k);
    if (!d || d.st !== 'public') return { ok: true, text: '案件はすでに終わっています', tone: 'neu' };
    if (choice !== 'tender') return { ok: true, text: '応募せず、株主として持ち続けます', tone: 'neu' };
    return this.tender(d.id);
  }
  /** プレイヤーの応募（保有株を拘束。画面からも呼ぶ） */
  tender(dealId: string): Outcome {
    const g = this.g;
    const d = this.st.deals.find((x) => x.id === dealId);
    if (!d || d.st !== 'public' || d.k !== 'tob') return { ok: false, text: '応募できる期間ではありません', tone: 'neg' };
    const c = companyOf(g, entOf(this.st, d.tgt)!);
    const h = c ? g.s.holdings[c.id] : undefined;
    if (!c || !h) return { ok: false, text: '株を保有していません', tone: 'neg' };
    const q = h.shares - h.reserved;
    if (q <= 0) return { ok: false, text: '応募できる株がありません（売り注文などで拘束中）', tone: 'neg' };
    h.reserved += q; d.pl = (d.pl ?? 0) + q;
    this.tenderResult(d, true);
    g.afterChange();
    return { ok: true, text: `${c.name}株${q.toLocaleString()}株を応募しました（成立まで拘束）`, tone: 'pos' };
  }
  /** 流通株（プレイヤーが市場で買える上限）。法人の株主がいない銘柄は undefined */
  floatOf(c: Company): number | undefined {
    const id = this.st.byCid[c.id];
    const e = id ? entOf(this.st, id) : undefined;
    if (!e || !this.st.own[e.id]) return undefined;
    return floatSh(this.g, e);
  }
  /** 応募の取り消し（期間中だけ） */
  untender(dealId: string): Outcome {
    const g = this.g;
    const d = this.st.deals.find((x) => x.id === dealId);
    if (!d || d.st !== 'public' || !d.pl) return { ok: false, text: '取り消せる応募はありません', tone: 'neg' };
    const c = companyOf(g, entOf(this.st, d.tgt)!);
    const h = c ? g.s.holdings[c.id] : undefined;
    if (h) h.reserved = Math.max(0, h.reserved - d.pl);
    d.pl = 0;
    g.afterChange();
    return { ok: true, text: '応募を取り消しました', tone: 'neu' };
  }
  /** 応募した株の売却（成立時）。お金は取引履歴に同じ額を記録する */
  sellPlayer(d: Deal, t: Ent, n: number): number {
    const c = companyOf(this.g, t);
    if (!c || n <= 0) return 0;
    const got = this.g.corpSellTendered(c, n, d.px, `${c.ticker} 公開買付けへの応募（${entOf(this.st, d.buyer)?.nm ?? ''}）`);
    d.pl = Math.max(0, (d.pl ?? 0) - n);
    return got;
  }

  // ===================== 再編の操作 =====================
  foundSub(e: Ent, ind: IndustryId, cty: CountryId, cap: number, why: string): boolean {
    const g = this.g, st = this.st;
    const f = fin(g, e);
    if (f.cash - cap < f.rev * 0.05) return false;
    const indS = g.s.wx?.inds.find((x) => x.id === ind);
    const sub = newPrivate(st, this.day, { nm: subName(this, e, ind, cty), ind, sec: e.sec, cty, style: e.style === 'divers' ? 'horiz' : e.style, risk: e.risk },
      { rev: cap * 0.5, m: -0.04, g: 0.25 + Math.max(0, (indS?.g ?? 3) / 100), cash: cap, debt: 0, eq: cap, sh: 1_000_000, emp: Math.max(10, Math.round(cap / 5e7)) });
    sub.br = brandBase(e);
    addCash(g, e, -cap);
    moveShares(g, this.ctrl(), e.id, sub.id, 1_000_000, cap, this.day);
    this.dirty();
    const depth = members(this.ctrl(), rootOf(this.ctrl(), e.id)).find((m) => m.id === sub.id)?.depth ?? 1;
    st.stat.found++; if (depth >= 2) st.stat.grand++;
    hist(e, this.day, `${sub.nm}を設立（資本金${yen(cap)}）`);
    hist(sub, this.day, `${e.nm}の${depth >= 2 ? '孫会社' : '子会社'}として設立（${why}）`);
    this.news(`${e.nm}が${sub.nm}を設立`, `${COUNTRY_MAP[cty]?.short ?? cty}で${INDUSTRY_MAP[ind]?.name ?? ind}の事業を始めます。資本金は${yen(cap)}（${why}）。`, 1, 'pos', null, [e, sub]);
    return true;
  }
  minorStake(e: Ent, t: Ent, why: string): boolean {
    const g = this.g;
    const co = companyOf(g, t);
    if (!co) return false;
    const fl = Math.max(0, sharesOut(g, t) - Object.values(this.st.own[t.id] ?? {}).reduce((a, h) => a + h.sh, 0) - playerSh(g, t));
    // 少数出資は、グループ全体の持分が3分の1未満にとどまる範囲だけ（少しずつ買い増して支配に至らない）
    const room = Math.max(0, sharesOut(g, t) * 0.33 - this.groupPct(e.id, t.id) * sharesOut(g, t));
    // 市場に出回る株（流通株）は発行済の35%以上を残す（多くの会社が少しずつ買って市場から株が消えないように）
    const n = Math.floor(Math.min(fl - sharesOut(g, t) * 0.35, sharesOut(g, t) * 0.15, room));
    if (n <= 0) return false;
    const px = co.price * 1.02;
    const f = fin(g, e);
    if (f.cash - n * px < f.rev * 0.05) return false;
    if (moveShares(g, this.ctrl(), e.id, t.id, n, n * px, this.day)) return false;
    addCash(g, e, -n * px);
    co.pendingShock += 0.02;
    this.dirty();
    this.st.stat.minor++;
    const k = `K${this.st.nk++}`;
    const d: Deal = { id: k, k: 'minor', buyer: e.id, tgt: t.id, px, min: n, max: n, st: 'done', d0: this.day, due: this.day, esc: 0, bor: 0, why, log: [{ d: this.day, t: `市場で${(n / sharesOut(g, t) * 100).toFixed(1)}%を取得（${yen(n * px)}）` }], got: n, res: `少数出資（${(n / sharesOut(g, t) * 100).toFixed(1)}%）` };
    this.st.past.unshift(d);
    hist(e, this.day, `${t.nm}に${(n / sharesOut(g, t) * 100).toFixed(0)}%出資（${why}）`, k);
    hist(t, this.day, `${e.nm}が${(n / sharesOut(g, t) * 100).toFixed(0)}%を保有`, k);
    this.news(`${e.nm}が${t.nm}に資本参加`, `発行済株式の${(n / sharesOut(g, t) * 100).toFixed(1)}%を市場で取得しました（${yen(n * px)}）。${why}。経営の支配は目指さないとしています。`, 1, 'pos', d, [e, t]);
    return true;
  }
  /** 子会社の売却：上場子会社は市場へ売り出し、未上場は他のNPCへ相対で売る（買い手が無ければファンドへ） */
  divest(par: Ent, k: Ent, why: string): boolean {
    const g = this.g, st = this.st;
    const h = st.own[k.id]?.[par.id];
    if (!h) return false;
    const co = companyOf(g, k);
    if (co) {
      const px = co.price * 0.93;
      const got = h.sh * px;
      moveShares(g, this.ctrl(), par.id, k.id, -h.sh, 0, this.day);
      addCash(g, par, got);
      co.pendingShock -= 0.04;
      this.dirty(); st.stat.sell++;
      hist(par, this.day, `${k.nm}株を市場で売却（${yen(got)}・${why}）`);
      hist(k, this.day, `${par.nm}が保有株を売却し、独立`);
      this.news(`${par.nm}が${k.nm}株を売り出し`, `保有していた${h.sh.toLocaleString()}株を市場で売却し、${yen(got)}を得ました。${k.nm}は${par.nm}のグループから離れます。理由：${why}。`, 2, 'neu', null, [par, k]);
      return true;
    }
    // 未上場：買い手を探す（同じ業種か上流・下流で資金に余裕がある NPC）
    const c = this.ctrl();
    const val = fin(g, k).cap * (h.sh / Math.max(1, sharesOut(g, k)));
    let buyer: Ent | null = null;
    for (const x of g.s.companies) {
      if (x.status !== 'listed' || x.action || x.pf) continue;
      const e = entForCompany(g, x);
      if (rootOf(c, e.id) === rootOf(c, par.id) || e.style === 'indep') continue;
      if (!(e.ind === k.ind || upstreamOf(k.ind).includes(e.ind) || downstreamOf(k.ind).includes(e.ind))) continue;
      const f = fin(g, e);
      if (f.cash - val > f.rev * 0.08 && groupFits(this, e, k)) { buyer = e; break; }
    }
    if (buyer) {
      // 売り手の希望（独立して続けた価値＋資金難の割引）と買い手の上限（価値＋相乗効果）の間で決まる
      const ask = val * (par.bad ? 0.85 : 0.95);
      const bid = val * (1 + this.synergy(buyer, k) * 10);
      if (bid >= ask) {
        const px = ((ask + bid) / 2) / h.sh;
        const d: Deal = { id: `K${st.nk++}`, k: 'buy', buyer: buyer.id, tgt: k.id, seller: par.id, px, min: h.sh, max: h.sh, st: 'review', d0: this.day, due: this.day + 2, esc: 0, bor: 0, why: `${par.nm}の事業売却（${why}）`, log: [{ d: this.day, t: `${par.nm}が売却先を募集し、${buyer.nm}と合意（希望${yen(ask)}・提示${yen(bid)}）` }] };
        st.deals.push(d);
        hist(par, this.day, `${k.nm}の売却で${buyer.nm}と合意`, d.id);
        return true;
      }
    }
    // ファンドへ（外部の買い手。価値の8割）
    const got = val * 0.8;
    moveShares(g, c, par.id, k.id, -h.sh, 0, this.day);
    addCash(g, par, got);
    this.dirty(); st.stat.sell++;
    hist(par, this.day, `${k.nm}を投資ファンドへ売却（${yen(got)}）`);
    hist(k, this.day, `投資ファンドの傘下で独立（${par.nm}から離脱）`);
    this.news(`${par.nm}が${k.nm}を投資ファンドへ売却`, `売却額は${yen(got)}。${why}。`, 1, 'neu', null, [par, k]);
    return true;
  }
  /** 審査の条件：買い手のグループの同じ業種の子会社を手放す */
  sellForCondition(d: Deal): boolean {
    const st = this.st, c = this.ctrl();
    const b = entOf(st, d.buyer)!, t = entOf(st, d.tgt)!;
    const rb = rootOf(c, b.id);
    const cand = members(c, rb).slice(1).map((m) => entOf(st, m.id)!).filter((e) => e && e.st === 'active' && e.ind === t.ind && e.cty === t.cty);
    for (const e of cand) {
      const par = c.parent.get(e.id);
      const pe = par ? entOf(st, par) : undefined;
      if (pe && this.divest(pe, e, `${t.nm}の買収の承認条件`)) return true;
    }
    return false;
  }
  /** 未上場の法人の清算：持っている株を売り（上場は市場へ・未上場は親へ移す）、残った純資産を株主に分ける */
  windUp(e: Ent, why: string) {
    const g = this.g, st = this.st;
    if (e.st !== 'active' || !e.p) return;
    const par = this.ctrl().parent.get(e.id);
    for (const [t, tab] of Object.entries(st.own)) {
      const h = tab[e.id];
      if (!h) continue;
      const te = entOf(st, t);
      const co = te ? companyOf(g, te) : undefined;
      if (co) { e.p.cash += h.sh * co.price * 0.9; delete tab[e.id]; }
      else if (par && te) { const ph = (tab[par] ??= { sh: 0, cost: 0, d: this.day }); ph.sh += h.sh; delete tab[e.id]; }
      else delete tab[e.id];
      if (!Object.keys(tab).length) delete st.own[t];
    }
    const left = Math.max(0, e.p.cash - e.p.debt);
    const loss = Math.max(0, e.p.debt - e.p.cash);
    const tot = Math.max(1, e.p.sh);
    for (const [o, h] of Object.entries(st.own[e.id] ?? {})) {
      const oe = entOf(st, o);
      if (!oe) continue;
      addCash(g, oe, left * h.sh / tot);
      // 親会社の帳簿：出資額との差は損失（現金は動かない）
      addEq(g, oe, left * h.sh / tot - h.cost);
      // 親会社が融資していた分（親子ローン）は回収できない分を損失に
      if (loss > 0 && o === par) addEq(g, oe, -Math.min(loss, e.p.debt));
    }
    delete st.own[e.id];
    e.p.cash = 0; e.p.debt = 0; e.p.eq = 0;
    e.st = 'gone'; e.why = why;
    st.stat.bank++;
    this.dirty();
    hist(e, this.day, why);
    const pe = par ? entOf(st, par) : undefined;
    if (pe) hist(pe, this.day, `${e.nm}を清算（${why}）`);
    this.news(`${e.nm}が清算`, `${why}。${pe ? `親会社の${pe.nm}は残った資産${yen(left)}を回収します。` : ''}取引・保証のない関係会社には影響しません。`, 1, 'neg', null, pe ? [e, pe] : [e]);
  }
  toHolding(e: Ent) {
    const g = this.g;
    e.hold = this.day;
    const old = e.nm;
    const nm = /ホールディングス$/u.test(e.nm) ? e.nm : `${e.nm.replace(/(グループ|株式会社)$/u, '')}ホールディングス`.slice(0, 24);
    if (nm !== e.nm) {
      (e.names ??= []).push({ d: this.day, nm: e.nm });
      e.nm = nm;
      const co = companyOf(g, e);
      if (co) co.name = nm;
    }
    this.st.stat.hold++;
    hist(e, this.day, `持株会社体制へ移行（株式移転・交換比率1対1、既存株主の持分は変わらない）`);
    this.news(`${old}が持株会社体制へ`, `${nm}に商号を変え、事業会社を傘下に置きます。株式は1対1で移るので、株主の持分と株数は変わりません。`, 1, 'neu', null, [e]);
  }

  /** 発行済株式数が減ったとき（自社株買い・消却・併合の端数）に、法人の保有の合計が発行済を超えないよう比例で減らす。
   *  減った分は会社が市場から買い戻した株として扱う（保有の簿価は比例で減らし、現金は動かさない） */
  reconcile() {
    const st = this.st, g = this.g;
    for (const [t, tab] of Object.entries(st.own)) {
      const e = entOf(st, t);
      if (!e || e.st !== 'active') { delete st.own[t]; continue; }
      const out = sharesOut(g, e);
      const sum = Object.values(tab).reduce((a, h) => a + h.sh, 0) + playerSh(g, e);
      if (sum <= out) continue;
      const k = Math.max(0, (out - playerSh(g, e)) / Math.max(1, sum - playerSh(g, e)));
      for (const [o, h] of Object.entries(tab)) { const n = Math.floor(h.sh * k); h.cost *= n / Math.max(1, h.sh); h.sh = n; if (n <= 0) delete tab[o]; }
      if (!Object.keys(tab).length) delete st.own[t];
      this.dirty();
    }
  }

  // ===================== 既存の処理からの連絡 =====================
  /** 株式分割・併合（台帳の株数をそろえる） */
  onSplit(c: Company, k: number) { const id = this.st.byCid[c.id]; if (id) scaleHolders(this.st, id, k); }
  /** 配当の権利落ち：法人の株主に配当を払う（会社の現金は既存の処理で減らしている） */
  onDividend(c: Company, perYen: number) {
    const id = this.st.byCid[c.id];
    if (!id) return;
    for (const [o, h] of Object.entries(this.st.own[id] ?? {})) { const oe = entOf(this.st, o); if (oe) addCash(this.g, oe, h.sh * perYen); }
  }
  /** 上場廃止：法人の株主に精算し、買い手のグループが全株を持つなら未上場の法人として続ける */
  onDelist(c: Company, reason: DelistReason, settle: number, into?: Company, ratio?: number) {
    const st = this.st, g = this.g;
    const id = st.byCid[c.id];
    const e = id ? entOf(st, id) : undefined;
    if (!e || e.st !== 'active') return;
    const tab = st.own[e.id] ?? {};
    const ourTob = reason === 'tob' && Object.keys(tab).some((o) => entOf(st, o)?.nm === c.action?.acquirer);
    const p = { rev: c.revenue, m: c.margin, g: c.growth, cash: c.cash ?? c.revenue * 0.15, debt: c.debt ?? c.revenue * 0.3, eq: c.equity ?? c.revenue * 0.4, sh: c.shares, emp: Math.round(c.revenue / 3e7) };
    if (ourTob) {
      // 全株取得：残りの株主（外部・プレイヤー）は既存の手続きで精算済み。買い手が全株を持つ未上場の法人として続ける
      const buyer = Object.keys(tab).find((o) => entOf(st, o)?.nm === c.action?.acquirer)!;
      for (const o of Object.keys(tab)) if (o !== buyer) { const oe = entOf(st, o); if (oe) addCash(g, oe, tab[o].sh * settle); delete tab[o]; }
      const bh = tab[buyer];
      const rest = c.shares - bh.sh;
      if (rest > 0) { const be = entOf(st, buyer)!; addCash(g, be, -rest * settle); bh.cost += rest * settle; bh.sh = c.shares; }
      e.p = p;
      hist(e, this.day, `上場廃止（${entOf(st, buyer)?.nm}の完全子会社に）`);
      this.dirty();
      return;
    }
    // ほかの理由：法人の株主に精算（合併は存続会社の株へ、破綻は無価値）
    const ie = into ? entForCompany(g, into) : undefined;
    for (const [o, h] of Object.entries(tab)) {
      const oe = entOf(st, o);
      if (!oe) continue;
      if (reason === 'merger' && ie && ratio) { moveShares(g, this.ctrl(), o, ie.id, Math.floor(h.sh * ratio), h.cost, this.day); }
      else if (reason !== 'bankrupt') addCash(g, oe, h.sh * settle);
      else addEq(g, oe, -h.cost);
      hist(oe, this.day, `${c.name}の上場廃止（${reason === 'bankrupt' ? '破綻で無価値に' : reason === 'merger' ? '合併で存続会社の株へ' : '保有株を精算'}）`);
    }
    delete st.own[e.id];
    // この法人が持っていた株：合併なら存続会社へ、それ以外は市場で売却（子会社は独立）
    for (const [t, tb] of Object.entries(st.own)) {
      const h = tb[e.id];
      if (!h) continue;
      if (reason === 'merger' && ie) { const x = (tb[ie.id] ??= { sh: 0, cost: 0, d: this.day }); x.sh += h.sh; x.cost += h.cost; }
      delete tb[e.id];
      if (!Object.keys(tb).length) delete st.own[t];
    }
    for (const d of st.deals) if ((d.buyer === e.id || d.tgt === e.id) && d.st !== 'integrate') { release(this, d); d.st = 'withdrawn'; d.res = `${c.name}の上場廃止により撤回`; }
    e.st = 'gone'; e.why = reason === 'bankrupt' ? '経営破綻' : reason === 'merger' ? `${into?.name ?? ''}と合併` : '上場廃止（外部の買い手が取得）';
    hist(e, this.day, e.why);
    this.dirty();
  }

  // ===================== 技術・国・商品の連絡 =====================
  /** 技術の普及による商品の市場の大きさの係数（0.7〜1.4。伸びる産業は普及で広がり、置き換わる産業は縮む） */
  techFit(ind: string, cty: CountryId): number {
    const d = IND20_MAP[ind as Ind20];
    if (!d) return 1;
    let k = 1;
    for (const t of TECHS) {
      const ad = adoption(this, cty, t);
      if (TECH_DEF[t].grow.includes(d.wx)) k += ad * 0.25;
      if (TECH_DEF[t].shrink.includes(d.wx)) k -= ad * 0.15;
    }
    return Math.max(0.7, Math.min(1.4, k));
  }
  /** 前月に計算した業界の需要への効果（国|産業 → 年率％の変化）。世界経済の受け皿へ */
  techFx: Record<string, number> | null = null;
  /** 世界経済の受け皿へ（WorldEconomy から1日1回） */
  addWorld(acc: EvAcc, w: WxState) {
    if (!this.on()) return;
    techFx(this, acc, w);
    natFx(this, acc, w);
  }
  currencyGroups(): CountryId[][] { return this.on() ? currencyGroups(this) : []; }
  /** プレイヤーの会社の商品の支出（開発費など）。会社の現金から払い、決算に入れる（個人の現金は動かない） */
  firmSpend(p: Product, amt: number, k: 'rd' | 'ads') {
    const f = this.g.s.firm?.firms.find((x) => String(x.id) === p.fid);
    if (!f || f.state !== 'active' || amt <= 0) return;
    f.cash -= amt; f.today[k] += amt;
  }
  /** プレイヤーの会社の商品の月次の損益を会社の決算へ */
  firmBook(p: Product, rev: number, cost: number, ads: number) {
    const f = this.g.s.firm?.firms.find((x) => String(x.id) === p.fid);
    if (!f || f.state !== 'active') return;
    f.cash += rev - cost - ads;
    f.today.rev += rev; f.today.cogs += cost; f.today.ads += ads;
  }
  /** 商品の出来事（SNS の材料） */
  prodEvent?: (p: Product, k: 'launch' | 'failed' | 'recall') => void;
  rootEnt(e: Ent): Ent | undefined { return entOf(this.st, rootOf(this.ctrl(), e.id)); }
  revOf(e: Ent): number { return fin(this.g, e).rev; }
  techNews(t: TechId, c: CountryId, stage: number) {
    const nm = COUNTRY_MAP[c]?.short ?? c;
    const title = stage === 2 ? `${nm}で${TECH_NAME[t]}の商用化が始まる` : `${nm}の${TECH_NAME[t]}が${TECH_STAGE_NAME[stage as TechStage]}の段階へ`;
    const item = pushNews(this.g.s, { title, body: `${TECH_NAME[t]}の分野で、${nm}が新しい段階に入りました（ゲーム内の架空の出来事）。関連する産業の需要と原価に、普及の速さに応じて影響します。`, importance: stage === 2 ? 2 : 1, tone: 'pos', sectors: [], companies: [], kind: 'world', cat: 'tech', countries: [c] });
    this.onFact?.({ k: 'news', d: this.day, title, body: item.body, ents: [], tone: 'pos', nid: item.id });
  }
  natNews(c: CountryId, tr: NatTrend, why: string[]) {
    const nm = COUNTRY_MAP[c]?.short ?? c;
    const title = `${nm}の経済は「${NAT_TREND_NAME[tr]}」の局面に`;
    const item = pushNews(this.g.s, { title, body: `判定の主な理由：${why.join('・') || '指標の変化'}。公表された指標から判定した、ゲーム内の評価です。`, importance: tr === 'crisis' ? 3 : 2, tone: tr === 'rise' ? 'pos' : 'neg', sectors: [], companies: [], kind: 'world', cat: 'world', countries: [c] });
    this.onFact?.({ k: 'news', d: this.day, title, body: item.body, ents: [], tone: item.tone, nid: item.id });
  }
  unionNews(u: Union, what: string) {
    const title = `${u.nm}：${what === '結成' ? '経済連合を結成' : what === '協議' ? '通貨統合の協議を開始' : what === '合意' ? '通貨統合に合意' : what === '統合' ? '共通通貨へ移行' : '通貨統合を延期'}`;
    const item = pushNews(this.g.s, { title, body: `${u.log[0]?.t ?? ''}（ゲーム内の架空の出来事）`, importance: what === '統合' || what === '結成' ? 2 : 1, tone: what === '延期' ? 'neg' : 'pos', sectors: [], companies: [], kind: 'world', cat: 'trade', countries: u.mem });
    this.onFact?.({ k: 'news', d: this.day, title, body: item.body, ents: [], tone: item.tone, nid: item.id });
  }

  // ===================== プレイヤーの会社の商品（起業・企業経営の会社） =====================
  /** プレイヤーの会社の法人（商品・供給契約の持ち主。株の台帳には載せない＝持分は Firm が正本） */
  firmEnt(fid: string): Ent | null {
    const f = this.g.s.firm?.firms.find((x) => x.id === fid);
    if (!f) return null;
    let e = this.st.ents.find((x) => x.fid === fid);
    if (!e) {
      e = newPrivate(this.st, this.day, { nm: f.name, ind: (FIRM_IND[f.ind]?.wx ?? 'software') as IndustryId, sec: FIRM_IND[f.ind]?.sector ?? 'consumer', cty: 'mizuho', style: 'indep', risk: 0.5 }, { rev: 0, m: 0, g: 0, cash: 0, debt: 0, eq: 0, sh: 1, emp: 0 });
      e.fid = fid; delete e.p;
    }
    e.nm = f.name;
    return e;
  }
  /** 開発できる業種（会社の事業部門の業種と一致するもの）と、できない理由 */
  prodInds(fid: string): { id: Ind20; ok: boolean; why: string }[] {
    const f = this.g.s.firm?.firms.find((x) => x.id === fid);
    const have = new Set((f?.segs ?? []).map((s) => s.ind as string).concat(f ? [f.ind] : []));
    return IND20.map((d) => ({ id: d.id, ok: have.has(d.firm), why: have.has(d.firm) ? '' : `「${FIRM_IND[d.firm as keyof typeof FIRM_IND]?.name ?? d.nm}」の事業部門が必要です` }));
  }
  /** 商品開発を始める（開発費は毎日会社の現金から払う。成否は開始時に決まり、画面には発売日まで出さない） */
  startProduct(fid: string, a: { nm: string; ind: Ind20; seg: Product['seg']; tq: number; pxMul: number; dev: number; days: number; ad: number; cap: number; lever: number; ctys: CountryId[]; ch: number }): Outcome {
    const g = this.g;
    if (!this.on()) return { ok: false, text: '無限モードで世界経済が動いているときに使えます', tone: 'neg' };
    const f = g.s.firm?.firms.find((x) => x.id === fid);
    if (!f || f.state !== 'active') return { ok: false, text: '会社が見つかりません', tone: 'neg' };
    if (!g.firm.controls(f)) return { ok: false, text: '会社を支配していない（議決権の過半数か社長の地位がない）ため決められません', tone: 'neg' };
    const ok = this.prodInds(fid).find((x) => x.id === a.ind);
    if (!ok?.ok) return { ok: false, text: ok?.why ?? '業種を選んでください', tone: 'neg' };
    const nm = a.nm.trim().slice(0, 24);
    if (!nm) return { ok: false, text: '商品名を入力してください', tone: 'neg' };
    if (!a.ctys.length) return { ok: false, text: '販売する国を1つ以上選んでください', tone: 'neg' };
    if (this.st.prods.filter((p) => p.fid === fid && p.st !== 'ended' && p.st !== 'failed').length >= 8) return { ok: false, text: '同時に扱える商品は8つまでです（販売終了にすると枠が空きます）', tone: 'neg' };
    const daily = a.dev / Math.max(30, a.days);
    if (f.cash < daily * 20) return { ok: false, text: `会社の現金が足りません（最初の1か月の開発費 ${yen(daily * 20)} が必要）`, tone: 'neg' };
    const e = this.firmEnt(fid)!;
    const d = IND20_MAP[a.ind];
    const p = newProduct(this, e, { fid, nm, ind: a.ind, seg: a.seg, ctys: a.ctys, tq: Math.max(10, Math.min(95, a.tq)), px: d.px * Math.max(0.4, Math.min(3, a.pxMul)), dev: a.dev, days: Math.max(30, Math.min(720, a.days)), ad: a.ad, cap: a.cap, ch: Math.max(0, Math.min(1, a.ch)), brand: e.id, lever: Math.max(0, Math.min(1, a.lever)) });
    hist(e, this.day, `${p.nm}の開発を開始`);
    g.afterChange();
    return { ok: true, text: `${nm}の開発を始めました（約${p.days}日後に発売予定・開発費は毎日会社から支払い）`, tone: 'pos' };
  }
  /** 価格・広告・固有の判断の変更、販売終了 */
  setProduct(id: string, ch: { pxMul?: number; ad?: number; lever?: number; end?: boolean }): Outcome {
    const p = this.st.prods.find((x) => x.id === id);
    if (!p?.fid) return { ok: false, text: '商品が見つかりません', tone: 'neg' };
    const d = IND20_MAP[p.ind as Ind20];
    if (ch.end) { p.st = 'ended'; return { ok: true, text: `${p.nm}の販売を終了しました`, tone: 'neu' }; }
    if (ch.pxMul !== undefined) p.px = d.px * Math.max(0.4, Math.min(3, ch.pxMul));
    if (ch.ad !== undefined) p.ad = Math.max(0, ch.ad);
    if (ch.lever !== undefined) p.lever = Math.max(0, Math.min(1, ch.lever));
    return { ok: true, text: `${p.nm}の設定を変えました（翌月の販売から反映）`, tone: 'pos' };
  }
  productQuote(a: Parameters<typeof quote>[1]) { return quote(this, a); }
  /** プレイヤーの会社の買収の審査（NPC と同じ review。否決のときだけ理由を返す） */
  reviewPlayer(fid: string, cid: string): string | null {
    const c = this.g.company(cid);
    const b = this.firmEnt(fid);
    if (!c || !b) return null;
    const f = this.g.s.firm?.firms.find((x) => x.id === fid);
    if (f) { b.ind = (FIRM_IND[f.ind]?.wx ?? b.ind) as IndustryId; b.cty = 'mizuho'; }
    const t = entForCompany(this.g, c);
    const d: Deal = { id: 'K?', k: 'tob', buyer: b.id, tgt: t.id, px: c.price, min: 0, max: c.shares, st: 'review', d0: this.day, due: this.day, esc: 0, bor: 0, why: '', log: [] };
    const r = review(this, d);
    return r.v === 'no' ? r.why : null;
  }

  // ===================== 画面・アドバイザー・SNS 用の読み取り（状態を変えない） =====================
  /** 支配関係のある法人グループの一覧（頂点ごと。メンバー2社以上） */
  /** 世界の上場企業の売上合計（巨大企業グループの条件の分母。1日1回だけ計算） */
  private _tot = { d: -1, v: 1 };
  private _priv = { d: -1, v: 0 };
  /** 活動中の未上場の法人の数（1日1回だけ数える） */
  privCount(): number {
    if (this._priv.d !== this.day) this._priv = { d: this.day, v: this.st.ents.reduce((a, e) => a + (e.st === 'active' && e.p && !e.cid && !e.fid ? 1 : 0), 0) };
    return this._priv.v;
  }
  totalRev(): number {
    if (this._tot.d !== this.day) this._tot = { d: this.day, v: this.g.s.companies.reduce((a, c) => a + (c.status !== 'delisted' ? c.revenue : 0), 0) };
    return this._tot.v;
  }
  groups(): GroupView[] {
    const c = this.ctrl(), st = this.st;
    const roots = new Set<string>();
    for (const k of c.parent.keys()) roots.add(rootOf(c, k));
    return [...roots].map((r) => this.groupView(r)).filter((x): x is GroupView => !!x).sort((a, b) => b.rev - a.rev);
  }
  groupView(rootId: string): GroupView | null {
    const g = this.g, st = this.st, c = this.ctrl();
    const root = entOf(st, rootId);
    if (!root) return null;
    const ms = members(c, rootId);
    const rows: GroupMember[] = [];
    let rev = 0, op = 0, net = 0, nciNet = 0, emp = 0, cap = 0, gw = 0, intra = 0;
    const ctys = new Set<string>(), inds = new Set<string>();
    for (const m of ms) {
      const e = entOf(st, m.id)!;
      const f = fin(g, e);
      const par = c.parent.get(m.id);
      const direct = par ? (st.own[m.id]?.[par]?.sh ?? 0) / Math.max(1, f.sh) : 1;
      const ec = m.id === rootId ? 1 : econOf(this, rootId, m.id);
      rows.push({ id: e.id, nm: e.nm, depth: m.depth, parent: par, direct, econ: ec, listed: f.listed, cid: companyOf(g, e)?.id, ind: e.ind, cty: e.cty, rev: f.rev, m: f.m, cap: f.cap, hold: !!e.hold });
      rev += f.rev; op += f.rev * f.m;
      const n = f.rev * f.m * 0.7;
      net += n; if (m.id !== rootId) nciNet += n * (1 - ec);
      emp += f.emp; ctys.add(e.cty); inds.add(e.ind);
      if (m.id === rootId || !f.listed) cap += 0; // 親子上場の時価総額は合算しない
      if (e.acq) gw += Math.max(0, e.acq.gw - e.acq.imp);
    }
    // グループ内の取引（供給契約）の売上を消す
    const ids = new Set(ms.map((m) => m.id));
    for (const k of st.con) if (ids.has(k.from) && ids.has(k.to)) intra += k.qty * k.px;
    const rf = fin(g, root);
    return { root: rootId, nm: root.nm, style: STYLE_NAME[root.style], members: rows, rev: rev - intra, intra, op, net: net - nciNet, nciNet, emp, cap: rf.cap, gw, ctys: [...ctys], inds: [...inds], depth: Math.max(...ms.map((m) => m.depth)), mega: megaCheck(rows.length, ctys.size, inds.size, rev - intra, this.totalRev()) };
  }
}

export interface CorpFact { k: 'news'; d: number; title: string; body: string; deal?: string; ents: string[]; tone: 'pos' | 'neg' | 'neu'; nid: number }
export interface GroupMember { id: string; nm: string; depth: number; parent?: string; direct: number; econ: number; listed: boolean; cid?: string; ind: string; cty: string; rev: number; m: number; cap: number; hold: boolean }
export interface GroupView { root: string; nm: string; style: string; members: GroupMember[]; rev: number; intra: number; op: number; net: number; nciNet: number; emp: number; cap: number; gw: number; ctys: string[]; inds: string[]; depth: number; mega: { ok: boolean; why: string } }

/** 巨大企業グループの条件（画面に明示する）：支配する会社6社以上・2か国以上または3業種以上・グループ外部売上5兆円以上 */
/** 巨大企業グループの条件（画面に明示する）。売上は物価と経済の成長で増えるので、世界の上場企業の売上合計に対する割合で決める */
export const MEGA = { kids: 8, ctys: 3, inds: 4, share: 0.015 };
export function megaCheck(n: number, ctys: number, inds: number, rev: number, total: number) {
  const sh = rev / Math.max(1, total);
  const ok = n >= MEGA.kids && (ctys >= MEGA.ctys || inds >= MEGA.inds) && sh >= MEGA.share;
  return { ok, why: `支配する会社${n}社（条件${MEGA.kids}社以上）・${ctys}か国・${inds}業種（${MEGA.ctys}か国以上か${MEGA.inds}業種以上）・外部売上${(rev / 1e12).toFixed(1)}兆円＝世界の上場企業の売上合計の${(sh * 100).toFixed(1)}%（${(MEGA.share * 100).toFixed(1)}%以上）` };
}
import { econ } from './core';
export function econOf(sim: CorpSim, a: string, t: string) { return econ(sim.g, sim.ctrl(), a, t); }

void MONTH; void YEAR; void hash01; void rnd;
