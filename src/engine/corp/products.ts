// 商品の開発・発売・改良・撤退（v40）。プレイヤーと NPC が同じ処理を使う。
// ・地域（国）ごとの有限な需要を、実質価格・品質・知名度・評判・販路・技術適合度で配分する（月1回）。
//   供給能力と在庫を超えては売らない。足りない分の半分は代わりの商品へ移り、残りは買い控え。
// ・NPC の上場会社の商品は「売上の内訳」として持つ（会社の売上は既存のモデルのまま。商品の出来は成長率へ小さく反映するだけで二重に数えない）。
// ・プレイヤーの会社の商品は、会社の決算（売上・原価・広告費・研究開発費）と現金に入る（既存の事業の拠点の売上とは別の行）。
// ・開発の成否は開発開始時に1回だけ決まる（研究費を払えば必ず成功する設計にしない）。
import type { CorpSim } from './sim';
import { MONTH, QUARTER, YEAR, companyOf, entOf, fin, hash01, rnd, hist } from './core';
import { IND20, IND20_MAP, WX_TO_IND20, leverPx, month, type Ind20 } from './ind20';
import type { Ent, Product } from './types';
import type { CountryId } from '../wx/types';
import { nominalGdp } from '../wx/model';

/** 商品名に使う会社の呼び名（「ホールディングス」などを除き、長い名前は区切りの前まで） */
export function brandOf(nm: string): string {
  const b = nm.replace(/(ホールディングス|グループ|株式会社)$/u, '') || nm;
  return b.length > 12 && /[・ ]/u.test(b) ? b.split(/[・ ]/u)[0] : b;
}

export const PROD_TUNE = {
  /** 外部の競合（台帳にない会社の商品）の魅力。需要が商品だけに集まらないようにする */
  outside: 1.4,
  /** NPC 企業が最初に持つ商品の数・新商品を出す確率（四半期） */
  npcInit: 1, npcNew: 0.12,
  /** 品質問題の起きやすさ（品質が低いほど）と回収の費用（売上比） */
  recallP: 0.004, recallCost: 0.3,
  /** NPC の売上の成長率への反映の上限（年率） */
  maxG: 0.004,
};

const gdpOf = (sim: CorpSim, cty: CountryId) => { const c = sim.g.s.wx?.countries.find((x) => x.id === cty); return c ? nominalGdp(c) : 0; };
/** 国の市場の大きさ（単位・月）：基準の市場×その国の名目GDPの比（日本=1）×業界の需要指数 */
export function marketSize(sim: CorpSim, ind: Ind20, cty: CountryId): number {
  const d = IND20_MAP[ind];
  const home = gdpOf(sim, 'mizuho') || 1;
  const k = gdpOf(sim, cty) / home;
  const s = sim.g.s.wx?.inds.find((x) => x.id === d.wx);
  const dem = s ? s.dem / Math.max(1, s.cap) : 1;
  const tech = sim.techFit(ind, cty);
  return d.mkt * Math.max(0.01, k) * Math.max(0.5, Math.min(1.5, dem)) * tech / 12;
}

/** 魅力（配分の重み） */
export function attract(p: Product): number {
  const d = IND20_MAP[p.ind as Ind20];
  const lp = leverPx(d.id, p.lever);
  const realPx = p.px / Math.max(1, d.px * lp.pxMul);
  return Math.pow(Math.max(5, p.q) / 50, 1.5) * (p.aw / 50 + 0.2) * (p.rep / 50 + 0.2) * Math.pow(Math.max(0.2, p.px / d.px), -d.el) * lp.attr * (0.3 + p.ch) * (realPx > 0 ? 1 : 1);
}

/** 発売前の見積もり（想定原価・損益分岐数量・失敗リスク）。乱数なし・状態を変えない */
export function quote(sim: CorpSim, p: Pick<Product, 'ind' | 'tq' | 'px' | 'dev' | 'days' | 'ad' | 'cap' | 'lever' | 'ctys' | 'ch'>) {
  const d = IND20_MAP[p.ind as Ind20];
  const uc = d.uc * (0.7 + p.tq / 100 * 0.6);
  const margin = p.px - uc;
  const fixedY = p.ad + p.dev / 3;
  const be = margin > 0 ? fixedY / margin : Infinity;
  // 失敗リスク：目標品質が高く、開発費が少なく、期間が短いほど高い
  const need = d.px * 400 * (p.tq / 50) ** 2;
  const risk = Math.max(0.05, Math.min(0.85, 0.15 + (p.tq - 50) / 150 - Math.log(Math.max(1, p.dev) / need) * 0.12 - (p.days - 120) / 1200));
  const mkt = p.ctys.reduce((a, c) => a + marketSize(sim, p.ind as Ind20, c) * 12, 0);
  return { uc, be, risk, mkt, margin };
}

export function newProduct(sim: CorpSim, own: Ent, a: Omit<Product, 'id' | 'own' | 'st' | 'd0' | 'aw' | 'rep' | 'inv' | 'gen' | 'sold30' | 'rev30' | 'gp30' | 'ret30' | 'sold' | 'revT' | 'costT' | 'kpi' | 'q' | 'uc'> & { q?: number }, launchNow = false): Product {
  const st = sim.st;
  const qv = quote(sim, a);
  const p: Product = {
    id: `P${st.np++}`, own: own.id, ...a, q: a.q ?? 0, uc: qv.uc, st: launchNow ? 'mature' : 'dev', d0: sim.day, aw: launchNow ? 50 : 5, rep: 50, inv: 0, gen: 1,
    sold30: 0, rev30: 0, gp30: 0, ret30: 0, sold: 0, revT: 0, costT: 0, kpi: {},
  };
  if (launchNow) { p.q = a.tq; p.launch = sim.day; p.ok = true; }
  else p.ok = rnd(st) >= qv.risk;   // 成否は開始時に1回だけ（画面には出さない）
  st.prods.push(p);
  return p;
}

/** NPC の上場会社に最初の商品を持たせる（20業種に当たる業種だけ） */
function ensureNpcProducts(sim: CorpSim) {
  const st = sim.st;
  const has = new Set(st.prods.map((p) => p.own));
  for (const e of st.ents) {
    if (e.st !== 'active' || e.fid || has.has(e.id)) continue;
    const ind = WX_TO_IND20[e.ind];
    if (!ind || !companyOf(sim.g, e)) continue;
    const d = IND20_MAP[ind];
    const f = fin(sim.g, e);
    const q = 40 + Math.floor(hash01(`q:${e.id}`) * 40);
    const units = f.rev / Math.max(1, d.px) / 12;
    newProduct(sim, e, { nm: `${e.br ?? brandOf(e.nm)}の${d.item}`, ind, seg: 'mass', ctys: [e.cty as CountryId], tq: q, px: d.px * (0.9 + hash01(`px:${e.id}`) * 0.2), dev: 0, days: 0, ad: f.rev * 0.01, cap: units * 1.2, ch: 0.6, brand: e.id, lever: 0.5 }, true);
  }
}

export function stepProducts(sim: CorpSim, day: number) {
  const st = sim.st;
  // 開発中：期間が来たら発売（失敗は開発失敗）。プレイヤーの開発費は毎日会社から払う
  for (const p of st.prods) {
    if (p.st !== 'dev') continue;
    if (p.fid) sim.firmSpend(p, p.dev / Math.max(1, p.days), 'rd');
    if (day >= p.d0 + p.days) launch(sim, p);
  }
  if (day % MONTH !== 11) return;
  if (day % QUARTER === 11) ensureNpcProducts(sim);
  allocate(sim, day);
  if (day % QUARTER === 11) npcDecisions(sim, day);
}

function launch(sim: CorpSim, p: Product) {
  const own = entOf(sim.st, p.own);
  if (!p.ok) {
    p.st = 'failed';
    if (own) { hist(own, sim.day, `${p.nm}の開発を断念（目標の品質に届かず）`); sim.news(`${own.nm}：${p.nm}の開発を断念`, `目標の品質に届かず、発売を見送りました。開発費は回収できません。`, 1, 'neg', null, [own]); }
    sim.prodEvent?.(p, 'failed');
    return;
  }
  p.q = Math.max(10, Math.min(100, p.tq * (0.85 + hash01(`${p.id}:q`) * 0.2)));
  p.st = 'intro'; p.launch = sim.day; p.aw = 15 + Math.min(40, p.ad / Math.max(1, IND20_MAP[p.ind as Ind20].px * 2000));
  p.k = `K${sim.st.nk++}`;
  if (own) { hist(own, sim.day, `${p.nm}を発売`, p.k); sim.news(`${own.nm}が${p.nm}を発売`, `${IND20_MAP[p.ind as Ind20].nm}の新しい${IND20_MAP[p.ind as Ind20].item}。価格は${Math.round(p.px).toLocaleString()}円、販売国は${p.ctys.length}か国。`, 1, 'pos', null, [own]); }
  sim.prodEvent?.(p, 'launch');
}

/** 月次の配分と決算 */
function allocate(sim: CorpSim, day: number) {
  const g = sim.g, st = sim.st;
  const live = st.prods.filter((p) => p.st !== 'dev' && p.st !== 'ended' && p.st !== 'failed');
  const groups = new Map<string, Product[]>();
  for (const p of live) for (const c of p.ctys) { const k = `${p.ind}|${c}`; (groups.get(k) ?? groups.set(k, []).get(k)!).push(p); }
  const dem = new Map<string, number>(), capLeft = new Map<string, number>();
  for (const p of live) { capLeft.set(p.id, p.cap / 12 + p.inv); dem.set(p.id, 0); }
  const w = g.s.wx;
  const oil = (() => { const c = w?.comms.find((x) => x.id === 'crude'); return c ? c.price / Math.max(1, c.base) : 1; })();
  for (const [k, ps] of groups) {
    const [ind, cty] = k.split('|') as [Ind20, CountryId];
    const D = marketSize(sim, ind, cty);
    const A = ps.map((p) => attract(p));
    const tot = A.reduce((a, b) => a + b, 0) + PROD_TUNE.outside;
    let unmet = 0;
    ps.forEach((p, i) => {
      const want = D * A[i] / tot;
      const can = Math.min(want, capLeft.get(p.id)!);
      dem.set(p.id, dem.get(p.id)! + can);
      capLeft.set(p.id, capLeft.get(p.id)! - can);
      unmet += want - can;
    });
    // 供給不足：半分は代わりの商品へ（余力のある商品に魅力の比で）、残りは買い控え
    if (unmet > 0) {
      const spare = ps.filter((p) => capLeft.get(p.id)! > 0);
      const sa = spare.reduce((a, p) => a + attract(p), 0);
      for (const p of spare) { const add = Math.min(capLeft.get(p.id)!, unmet * 0.5 * attract(p) / Math.max(1e-9, sa)); dem.set(p.id, dem.get(p.id)! + add); capLeft.set(p.id, capLeft.get(p.id)! - add); }
    }
  }
  for (const p of live) {
    const d = IND20_MAP[p.ind as Ind20];
    const own = entOf(st, p.own);
    const c = own ? g.s.wx?.countries.find((x) => x.id === own.cty) : undefined;
    const cyc = c ? Math.max(0.6, Math.min(1.3, 1 + (c.gap ?? 0) / 10)) : 1;
    const o = month(d.id, { dem: dem.get(p.id)!, cap: p.cap / 12, inv: p.inv, px: p.px * leverPx(d.id, p.lever).pxMul, uc: p.uc, q: p.q, lever: p.lever, oil, rate: c?.rate ?? 2, cyc });
    // 品質問題・回収（品質が低いほど起きやすい。決まった値で判定し、乱数列を使わない）
    let recall = 0;
    if (!p.recall && hash01(`${p.id}:rc:${day}`) < PROD_TUNE.recallP * (100 - p.q) / 50) { p.recall = 60; recall = o.rev * PROD_TUNE.recallCost; p.rep = Math.max(5, p.rep - 20); if (own) sim.news(`${own.nm}の${p.nm}に品質問題、回収へ`, `回収と補償の費用は約${Math.round(recall / 1e8).toLocaleString()}億円。評判の回復には時間がかかる見込みです。`, 1, 'neg', null, [own]); sim.prodEvent?.(p, 'recall'); }
    if (p.recall) p.recall = Math.max(0, p.recall - MONTH);
    const produced = Math.min(p.cap / 12, Math.max(0, o.units - p.inv) + p.cap / 12 * 0.1);
    p.inv = Math.max(0, p.inv + produced - o.units);
    const ads = p.ad / 12;
    const cost = o.cost + o.fixed + o.loss + recall + p.inv * p.uc * 0.01;
    p.sold30 = o.units; p.rev30 = o.rev; p.gp30 = o.rev - cost - ads; p.ret30 = o.ret;
    p.sold += o.units; p.revT += o.rev; p.costT += cost + ads;
    p.kpi = o.kpi;
    // 知名度・評判：広告と販売で上がり、時間で下がる。評判は品質へ近づく
    p.aw = Math.max(1, Math.min(100, p.aw * 0.97 + Math.min(6, ads / Math.max(1, d.px * 200)) + Math.min(3, o.units / Math.max(1, marketSize(sim, d.id, p.ctys[0])) * 10)));
    p.rep += ((p.q - (p.recall ? 25 : 0)) - p.rep) * 0.08;
    // 段階：導入 → 成長 → 成熟 → 衰退（売れ行きの変化と経過年数）
    const age = (sim.day - (p.launch ?? sim.day)) / YEAR;
    const prev = p.kpi.__prev ?? 0;
    p.kpi.__prev = o.units;
    if (p.st === 'intro' && age > 0.25) p.st = 'grow';
    else if (p.st === 'grow' && (age > 1.5 || (prev > 0 && o.units < prev * 0.98))) p.st = 'mature';
    else if (p.st === 'mature' && age > 4 + p.gen) p.st = 'decline';
    if (p.fid) sim.firmBook(p, o.rev, cost, ads);
  }
  // NPC：商品の出来（前月比）を会社の成長率へ小さく反映（上限つき・積み上げない）
  for (const e of st.ents) {
    if (e.fid || e.st !== 'active') continue;
    const ps = live.filter((p) => p.own === e.id);
    if (!ps.length) continue;
    const share = ps.reduce((a, p) => a + p.rev30, 0);
    const prev = e.prev30 ?? share;
    e.prev30 = share;
    const f = fin(g, e);
    const nv = Math.max(-PROD_TUNE.maxG, Math.min(PROD_TUNE.maxG, prev > 0 ? (share / prev - 1) * 0.05 : 0));
    const old = e.padj ?? 0;
    const co = companyOf(g, e);
    if (co) co.growth += nv - old; else if (e.p) e.p.g += nv - old;
    e.padj = nv;
    void f;
  }
}

/** NPC の商品の判断（四半期）：値下げ・改良・世代交代・海外投入・終売・新商品（プレイヤーの商品への対抗を含む） */
function npcDecisions(sim: CorpSim, day: number) {
  const st = sim.st, g = sim.g;
  for (const p of [...st.prods]) {
    if (p.fid || p.st === 'dev' || p.st === 'ended' || p.st === 'failed') continue;
    const own = entOf(st, p.own);
    if (!own || own.st !== 'active') { p.st = 'ended'; continue; }
    const h = hash01(`${p.id}:${day}`);
    // 同じ市場にプレイヤーの商品があり、シェアを奪われている
    const rivals = st.prods.filter((x) => x.fid && x.ind === p.ind && x.st !== 'ended' && x.st !== 'dev' && x.ctys.some((c) => p.ctys.includes(c)));
    const losing = rivals.some((x) => x.sold30 > p.sold30 * 0.5) && p.kpi.__prev !== undefined;
    if (losing && h < 0.5) {
      p.px *= 0.92; hist(own, day, `${p.nm}を値下げ（競合の新商品に対抗）`);
      sim.news(`${own.nm}が${p.nm}を値下げ`, `競合の新商品の発売を受け、価格を約8%下げます。`, 1, 'neu', null, [own]);
      continue;
    }
    if (losing && h < 0.8) { competitor(sim, own, p, '競合の新商品に対抗'); continue; }
    if (p.st === 'decline') {
      if (p.gp30 < 0 || h < 0.4) { p.st = 'ended'; hist(own, day, `${p.nm}を終売`); continue; }
      // 世代交代
      p.gen++; p.q = Math.min(100, p.q + 6); p.st = 'grow'; p.launch = day; p.uc *= 0.97;
      hist(own, day, `${p.nm}を第${p.gen}世代へ更新`);
      continue;
    }
    if (p.st === 'mature' && p.rep < 45 && h < 0.5) { p.q = Math.min(100, p.q + 4); hist(own, day, `${p.nm}を改良`); continue; }
    if (p.st === 'mature' && h > 0.9 && p.ctys.length < 4) {
      const cs = (g.s.wx?.countries ?? []).map((c) => c.id).filter((c) => !p.ctys.includes(c));
      if (cs.length) { const c = cs[Math.floor(hash01(`${p.id}:x`) * cs.length)]; p.ctys.push(c); p.cap *= 1.2; hist(own, day, `${p.nm}を海外（${c}）でも発売`); }
    }
  }
  // 新しい商品（まれに）
  for (const e of st.ents) {
    if (e.st !== 'active' || e.fid) continue;
    const ind = WX_TO_IND20[e.ind];
    if (!ind || !companyOf(g, e)) continue;
    if (hash01(`new:${e.id}:${day}`) < PROD_TUNE.npcNew * 0.25) {
      const base = st.prods.find((p) => p.own === e.id && p.st !== 'ended');
      if (base) competitor(sim, e, base, '新しい商品群の投入');
    }
  }
}

function competitor(sim: CorpSim, e: Ent, base: Product, why: string) {
  const d = IND20_MAP[base.ind as Ind20];
  const f = fin(sim.g, e);
  const p = newProduct(sim, e, { nm: `${e.br ?? brandOf(e.nm)}の新${d.item}`, ind: base.ind, seg: base.seg, ctys: [...base.ctys], tq: Math.min(95, base.q + 8), px: base.px * 0.95, dev: f.rev * 0.004, days: 90 + Math.floor(hash01(`${e.id}:d`) * 90), ad: f.rev * 0.004, cap: base.cap * 0.5, ch: base.ch, brand: e.id, lever: base.lever });
  hist(e, sim.day, `${p.nm}の開発を始める（${why}）`);
}

/** 業種の一覧（画面用） */
export const IND20_LIST = IND20;
export { IND20_MAP };
