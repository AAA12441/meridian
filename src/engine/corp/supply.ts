// 企業間のサプライチェーン（v40）。供給元と購入先を法人IDで結ぶ契約。
// ・契約は月に1回、上流の業種（wx/industries.ts の LINKS）から結ぶ。グループ内・同じ国・ほかの国の順に選ぶ。
// ・供給元の能力（売上の6割に当たる量）を超える契約は按分して不足にする（同じ製品を二重に売らない）。
// ・短い不足は購入先の在庫（日数）で吸収し、在庫が尽きると生産が止まる（利益率が下がる）。不足が30日続くと代替先へ切り替える（割高）。
// ・固定価格の契約は更新まで価格が変わらない。利益率への効果は「市場価格との差」だけを毎月の差し替えで反映する
//   （業界の原価の上昇は既存の産業モデルが利益率に入れているので、同じ値上がりを二重に数えない。前月の効果を外してから新しい効果を足す）。
// ・不足の波及は翌日以降の待ち行列で下流へ伝わり、1段ごとに弱まる（同じ日の中で無限に増幅しない）。
import type { CorpSim } from './sim';
import { MONTH, YEAR, companyOf, entOf, fin, hash01, rnd, rootOf } from './core';
import { upstreamOf } from './strategy';
import { LINKS } from '../wx/industries';
import type { Contract, Ent } from './types';
import type { CountryId, IndustryId } from '../wx/types';

export const SUP_TUNE = {
  /** 1か月に新しく結ぶ契約の上限 */
  perMonth: 24,
  /** 購入先1社あたりの主要な契約の数の上限 */
  maxPerBuyer: 3,
  /** 契約の年間の金額（購入先の売上×LINKSの重み×この値） */
  share: 0.08,
  /** 供給元の能力（売上に対する割合） */
  cap: 0.6,
  /** 在庫の標準日数・代替調達の割増・代替への切り替えまでの日数 */
  invDays: 30, altPremium: 0.06, switchDays: 30,
  /** 利益率への効果の上限（ポイント） */
  maxAdj: 0.02,
};

const W = new Map<string, number>();
for (const [a, b, w] of LINKS) W.set(`${a}>${b}`, w);

/** 業界の価格指数（世界経済の産業の製品価格） */
function priceIdx(sim: CorpSim, ind: IndustryId): number { return sim.g.s.wx?.inds.find((x) => x.id === ind)?.price ?? 1; }

/** 供給元が出荷できる割合（能力・資金難・国の混乱） */
function supplierOk(sim: CorpSim, e: Ent): number {
  if (e.st !== 'active') return 0;
  const co = companyOf(sim.g, e);
  let k = 1;
  if (co && co.status === 'distressed') k *= 0.5;
  if (e.p && e.p.cash < 0) k *= 0.6;
  const c = sim.g.s.wx?.countries.find((x) => x.id === e.cty);
  if (c && c.stress > 0.6) k *= 0.8;
  // 待ち行列で届いた上流の不足
  const q = sim.st.q.filter((x) => x.ent === e.id && x.d <= sim.day);
  for (const x of q) k *= 1 - Math.min(0.6, x.k);
  return Math.max(0, k);
}

export function stepSupply(sim: CorpSim, day: number) {
  const st = sim.st;
  if (day % MONTH === 7) { formContracts(sim, day); monthly(sim, day); }
  // 待ち行列の古いものを捨てる
  if (st.q.length) st.q = st.q.filter((x) => x.d > day - 10);
}

function formContracts(sim: CorpSim, day: number) {
  const g = sim.g, st = sim.st, c = sim.ctrl();
  // 満期の契約：更新（価格を市場に合わせ直す）か終了
  for (const k of st.con) {
    if (day < k.end) continue;
    const a = entOf(st, k.from), b = entOf(st, k.to);
    if (!a || !b || a.st !== 'active' || b.st !== 'active') { k.end = -1; continue; }
    k.px = Math.round(1e6 * priceIdx(sim, k.item)); k.end = day + YEAR * (1 + Math.floor(hash01(`${k.id}:${day}`) * 3)); k.short = 0; k.sd = 0;
  }
  st.con = st.con.filter((k) => k.end >= 0);
  let made = 0;
  const ents = st.ents.filter((e) => e.st === 'active' && !e.fid);
  const start = Math.floor(rnd(st) * Math.max(1, ents.length));
  for (let i = 0; i < ents.length && made < SUP_TUNE.perMonth; i++) {
    const b = ents[(start + i) % ents.length];
    const ups = upstreamOf(b.ind);
    if (!ups.length) continue;
    const have = st.con.filter((k) => k.to === b.id);
    if (have.length >= SUP_TUNE.maxPerBuyer) continue;
    const item = ups.find((u) => !have.some((k) => k.item === u)) ?? null;
    if (!item) continue;
    const bf = fin(g, b);
    // 供給元：グループ内 → 同じ国 → ほかの国（規模の大きい順。能力の余裕があるもの）
    const cand = ents.filter((e) => e.ind === item && e.id !== b.id);
    if (!cand.length) continue;
    const rb = rootOf(c, b.id);
    const used = (e: Ent) => st.con.filter((k) => k.from === e.id).reduce((a, k) => a + k.qty * k.px, 0);
    const room = (e: Ent) => fin(g, e).rev * SUP_TUNE.cap - used(e);
    cand.sort((x, y) => (rootOf(c, y.id) === rb ? 1 : 0) - (rootOf(c, x.id) === rb ? 1 : 0) || (y.cty === b.cty ? 1 : 0) - (x.cty === b.cty ? 1 : 0) || room(y) - room(x));
    const val = bf.rev * (W.get(`${item}>${b.ind}`) ?? 0.2) * SUP_TUNE.share;
    const a = cand.find((e) => room(e) > val);
    if (!a) continue;
    const alt = cand.find((e) => e.id !== a.id && room(e) > val * 0.5);
    const px = Math.round(1e6 * priceIdx(sim, item));
    const fixed = hash01(`fx:${a.id}:${b.id}`) < 0.5;
    const k: Contract = {
      id: `C${st.nc++}`, from: a.id, to: b.id, item, qty: val / px, px, fixed, d0: day, end: day + YEAR * (1 + Math.floor(hash01(`t:${a.id}:${b.id}`) * 3)),
      ...(alt ? { alt: alt.id } : {}), inv: SUP_TUNE.invDays, short: 0, sd: 0, route: [a.cty as CountryId, b.cty as CountryId], pay: 30 + Math.floor(hash01(`p:${a.id}`) * 4) * 15,
      pub: fin(g, b).cap > 1e12 || rootOf(c, a.id) === rb,
    };
    st.con.push(k);
    made++;
  }
}

/** 月次：配分・不足・在庫・代替・利益率への効果（前月分を外して差し替え） */
function monthly(sim: CorpSim, day: number) {
  const g = sim.g, st = sim.st;
  // 供給元ごとの能力と契約量
  const bySup = new Map<string, Contract[]>();
  for (const k of st.con) (bySup.get(k.from) ?? bySup.set(k.from, []).get(k.from)!).push(k);
  for (const [sid, ks] of bySup) {
    const a = entOf(st, sid);
    if (!a) continue;
    const cap = fin(g, a).rev * SUP_TUNE.cap * supplierOk(sim, a);
    const want = ks.reduce((s, k) => s + k.qty * k.px, 0);
    const fill = want > 0 ? Math.min(1, cap / want) : 1;
    for (const k of ks) k.short = 1 - fill;
  }
  const adj = new Map<string, number>();
  for (const k of st.con) {
    const b = entOf(st, k.to);
    if (!b) continue;
    const bf = fin(g, b);
    const mk = Math.round(1e6 * priceIdx(sim, k.item));
    if (!k.fixed) k.px = mk;
    // 在庫：不足の分だけ減り、足りていれば標準へ戻る
    k.inv = Math.max(0, Math.min(SUP_TUNE.invDays, k.inv - k.short * MONTH * 1.5 + (k.short < 0.05 ? 10 : 0)));
    k.sd = k.short > 0.1 ? k.sd + MONTH : 0;
    let eff = (mk - k.px) * k.qty / Math.max(1, bf.rev);  // 固定価格で得した（損した）分
    if (k.inv <= 0 && k.short > 0.1) {
      // 在庫が尽きた：生産が止まる（不足分の売上総利益を失う）→ 下流へ翌日以降に波及
      eff -= k.short * (k.qty * k.px) / Math.max(1, bf.rev) * 0.8;
      st.q.push({ d: day + 1 + Math.floor(hash01(`${k.id}:${day}`) * 5), ent: b.id, k: k.short * 0.6, why: `${entOf(st, k.from)?.nm}からの${k.item}の不足` });
      if (k.sd === MONTH) sim.news(`${b.nm}で部品・原料が不足、生産に影響`, `${entOf(st, k.from)?.nm ?? ''}からの調達が契約の${Math.round((1 - k.short) * 100)}%にとどまり、在庫が尽きました。代替の調達を検討しています。`, 1, 'neg', null, [b]);
    }
    // 長期の不足：代替先へ切り替え（割高・納期が延びる）
    if (k.sd >= SUP_TUNE.switchDays && k.alt) {
      const alt = entOf(st, k.alt);
      if (alt && alt.st === 'active') {
        const old = entOf(st, k.from);
        k.from = alt.id; k.alt = old?.id; k.px = Math.round(mk * (1 + SUP_TUNE.altPremium)); k.fixed = false; k.sd = 0; k.short = 0; k.route = [alt.cty as CountryId, b.cty as CountryId];
        sim.news(`${b.nm}が調達先を${alt.nm}へ切り替え`, `${old?.nm ?? ''}からの供給不足が続いたため。代替の調達は市場価格より約${Math.round(SUP_TUNE.altPremium * 100)}%割高です。`, 1, 'neu', null, [b, alt]);
      }
    }
    adj.set(b.id, (adj.get(b.id) ?? 0) + eff);
  }
  // 利益率へ：前月の効果を外して新しい効果を足す（上限つき・積み上げない）
  for (const e of st.ents) {
    const nv = Math.max(-SUP_TUNE.maxAdj, Math.min(SUP_TUNE.maxAdj, adj.get(e.id) ?? 0));
    const old = e.sadj ?? 0;
    if (Math.abs(nv - old) < 1e-6) continue;
    const co = companyOf(g, e);
    if (co) co.margin += nv - old; else if (e.p) e.p.m += nv - old;
    e.sadj = nv;
  }
}

/** 企業の画面：主要な仕入先・販売先（公表済みは確定、ほかは推定） */
export function supplyView(sim: CorpSim, id: string, viewer?: string) {
  const st = sim.st, c = sim.ctrl();
  const mine = viewer ? rootOf(c, viewer) : undefined;
  const rid = rootOf(c, id);
  const row = (k: Contract, other: string) => {
    const o = entOf(st, other);
    const pub = k.pub || (mine !== undefined && mine === rid);
    const dep = (() => { const b = entOf(st, k.to); const bf = b ? fin(sim.g, b) : null; return bf ? (k.qty * k.px) / Math.max(1, bf.rev) : 0; })();
    return { k, other: o, nm: o?.nm ?? '（不明）', intra: rootOf(c, k.from) === rootOf(c, k.to), dep, pub, val: k.qty * k.px };
  };
  return {
    buys: st.con.filter((k) => k.to === id).map((k) => row(k, k.from)),
    sells: st.con.filter((k) => k.from === id).map((k) => row(k, k.to)),
  };
}
void YEAR;
