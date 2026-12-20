// NPC企業の自律的な経営判断（v40）。
// ・月次（会社ごとに日をずらす）に資金・業績を点検し、四半期ごとに「現状維持・内製投資・新会社・業務提携・少数出資・買収・売却・撤退」を比べる。
//   買収しない選択も有効。買い手の候補をプレイヤーの保有・閲覧・資産順位で絞らない。
// ・評価は公開情報だけ：予想追加利益の現在価値＋調達費の削減＋販路・技術の価値−取得対価−統合費用−資金調達の負担−規制・失敗の見込損失。
//   将来の乱数・他社の非公開情報・未発表の出来事を使わない。
// ・全企業の総当たりはしない：国・業種・規模で候補を絞り、1社の判断で見る候補は最大12社。
import type { CorpSim } from './sim';
import { MONTH, QUARTER, YEAR, addCash, addDebt, addEq, companyOf, entForCompany, entOf, fin, floatSh, hash01, hist, moveShares, newPrivate, rnd, rootOf, members, privValue } from './core';
import { DEAL_TUNE, newDeal, publish, counterBid } from './deal';
import { LINKS, INDUSTRY_MAP } from '../wx/industries';
import { COUNTRY_MAP } from '../wx/countries';
import type { CountryId, IndustryId } from '../wx/types';
import type { Ent } from './types';

/** 調整値（実測で変えたら docs/CORP_GROUPS.md に理由を書く） */
export const STRAT_TUNE = {
  /** 1か月に公表できる新しい買収（公開買付け・相対）の上限（世界全体） */
  dealsPerMonth: 3,
  /** 1社が次の買収を検討できるまでの日数 */
  coolDays: YEAR,
  /** 新会社の設立：手元資金の余裕（売上比）と資本金（売上比） */
  foundCash: 0.12, foundCap: [0.015, 0.05] as [number, number],
  /** 判断の閾値（企業価値に対する正味の価値の割合。リスク許容度で下がる） */
  hurdle: 0.004,
  /** 対抗提案を検討する確率（1日・案件ごと） */
  counterP: 0.03,
  /** 持株会社化：支配する会社の数・業種の数 */
  holdKids: 3, holdInds: 2,
  /** グループの大きさの上限（頂点の売上で決まる：4社＋売上1,000億円の10倍ごとに3社、最大30社）・新会社の設立の間隔（同じ親で日） */
  groupMin: 4, groupPerDec: 3, groupMax: 30, foundGap: YEAR / 2,
  /** 世界の未上場の法人の数の上限（上場企業1社あたり。超えると新会社を作らない＝長期で処理が重くならない） */
  privPerListed: 4.5,
};
/** グループの大きさの上限 */
export function groupCap(rootRev: number): number {
  return Math.max(STRAT_TUNE.groupMin, Math.min(STRAT_TUNE.groupMax, STRAT_TUNE.groupMin + Math.floor(Math.log10(Math.max(1, rootRev / 1e11)) * STRAT_TUNE.groupPerDec)));
}

const up = new Map<IndustryId, IndustryId[]>(), down = new Map<IndustryId, IndustryId[]>();
for (const [a, b] of LINKS) { (up.get(b) ?? up.set(b, []).get(b)!).push(a); (down.get(a) ?? down.set(a, []).get(a)!).push(b); }
export const upstreamOf = (i: IndustryId) => up.get(i) ?? [];
export const downstreamOf = (i: IndustryId) => down.get(i) ?? [];
const SUB_SUFFIX = ['テクノロジーズ', 'サービス', 'ソリューションズ', 'インターナショナル', 'ラボ', 'ロジスティクス', 'エナジー', 'マテリアル'];
const yen = (v: number) => (Math.abs(v) >= 1e12 ? `${(v / 1e12).toFixed(2)}兆円` : `${Math.round(v / 1e8).toLocaleString()}億円`);
const short = (nm: string) => nm.replace(/(ホールディングス|グループ|株式会社|テクノロジーズ|インダストリー|システムズ|ワークス|ラボ)$/u, '') || nm;

/** 未上場の法人の月次の業績（売上・利益・利息・税・配当）。乱数なし */
export function privMonth(sim: CorpSim, e: Ent) {
  const p = e.p!;
  const ind = sim.g.s.wx?.inds.find((x) => x.id === e.ind);
  const trend = ind ? ind.g / 100 : 0.03;
  p.g += ((Math.max(-0.1, Math.min(0.25, trend)) * 0.8) - p.g) * 0.04;
  p.rev = Math.max(1e7, p.rev * (1 + p.g / 12));
  const tm = ind ? ind.margin : 0.08;
  p.m += (tm - p.m) * 0.03;
  const rate = (sim.rateOf(e.cty) + 1.5) / 100;
  const ebit = p.rev * p.m / 12;
  const intr = p.debt * rate / 12;
  const pre = ebit - intr;
  const tax = pre > 0 ? pre * 0.3 : 0;
  const net = pre - tax;
  p.cash += net; p.eq += net;
  p.emp = Math.max(5, Math.round(p.rev / 3e7));
  // 配当：年1回、黒字で現金に余裕があれば利益の3割を株主へ（親会社には内部の配当。連結では消す）
  if ((sim.day - e.born) % YEAR < MONTH && sim.day - e.born >= YEAR && p.m > 0 && p.cash > p.rev * 0.2) {
    const pay = Math.max(0, p.rev * p.m * 0.7 * 0.3);
    if (pay > 0) {
      p.cash -= pay; p.eq -= pay;
      for (const [o, h] of Object.entries(sim.st.own[e.id] ?? {})) { const oe = entOf(sim.st, o); if (oe) { addCash(sim.g, oe, pay * h.sh / Math.max(1, p.sh)); addEq(sim.g, oe, pay * h.sh / Math.max(1, p.sh)); } }
    }
  }
  return net;
}

/** 資金難の未上場の法人：親が融資するか、整理する（保証・貸付・取引のない子会社まで連鎖倒産させない） */
function privDistress(sim: CorpSim, e: Ent) {
  const p = e.p!, g = sim.g, st = sim.st;
  if (p.cash >= 0) return;
  const par = sim.ctrl().parent.get(e.id);
  const pe = par ? entOf(st, par) : undefined;
  const need = -p.cash + p.rev * 0.05;
  if (pe && pe.st === 'active') {
    const pf = fin(g, pe);
    if (pf.cash - need > pf.rev * 0.05 && (e.bad ?? 0) < 6) {
      addCash(g, pe, -need); p.cash += need; p.debt += need;   // 親子ローン（連結では消す）
      e.bad = (e.bad ?? 0) + 1;
      if (e.bad === 1 || e.bad % 3 === 0) hist(e, sim.day, `${pe.nm}から${yen(need)}の融資を受ける`);
      return;
    }
  }
  // 整理：残った資産を負債の返済にあて、株主には残余だけ（マイナスなら0）
  sim.windUp(e, '資金繰りに行き詰まり、清算');
}

/** 1社の四半期の判断 */
export function decide(sim: CorpSim, e: Ent) {
  const g = sim.g, st = sim.st;
  const f = fin(g, e);
  const c = sim.ctrl();
  const rootId = rootOf(c, e.id);
  const isRoot = rootId === e.id;
  const co = companyOf(g, e);
  if (co && (co.pf || co.action || co.status !== 'listed')) return;
  const choices: { k: string; v: number; run: () => boolean; t: string }[] = [{ k: 'hold', v: 0, run: () => true, t: '現状維持' }];
  const spare = f.cash - f.rev * 0.08;
  const lev = f.debt / Math.max(1, f.rev * Math.max(0.02, f.m));
  const scale = Math.max(1, f.cap);
  const hurdle = STRAT_TUNE.hurdle * (1.4 - e.risk);
  const stressed = f.cash < f.rev * 0.03 || lev > 6 || f.m < -0.03;
  // ---- 売却・撤退（資金難のとき） ----
  if (stressed) {
    const kids = (c.kids.get(e.id) ?? []).map((k) => entOf(st, k)!).filter((k) => k && k.st === 'active');
    const nonCore = kids.filter((k) => k.ind !== e.ind).sort((a, b) => fin(g, a).cap - fin(g, b).cap);
    if (nonCore.length) {
      const k = nonCore[0];
      choices.push({ k: 'sell', v: f.cap * 0.02, t: `${k.nm}の売却`, run: () => sim.divest(e, k, '資金繰りの改善（非中核事業の売却）') });
    }
    const losers = kids.filter((k) => k.p && (k.bad ?? 0) >= 3);
    if (losers.length) choices.push({ k: 'exit', v: f.cap * 0.015, t: `${losers[0].nm}の撤退`, run: () => { sim.windUp(losers[0], '不採算のため撤退（清算）'); return true; } });
    if (!choices.some((x) => x.k !== 'hold')) e.last = '資金繰りを優先（投資を凍結）';
  }
  const coolOk = !e.hist.some((h) => sim.day - h.d < STRAT_TUNE.coolDays && /買付け|買収契約|子会社化/.test(h.t));
  const monthDeals = st.deals.filter((d) => sim.day - d.d0 < MONTH).length;
  if (!stressed && spare > 0 && e.style !== 'rebuild') {
    // ---- 新会社の設立 ----
    const root = rootOf(c, e.id);
    const room = members(c, root).length < groupCap(fin(g, entOf(st, root) ?? e).rev);
    const roomNew = room && sim.privCount() < g.s.companies.length * STRAT_TUNE.privPerListed;
    const recent = e.hist.some((h) => sim.day - h.d < STRAT_TUNE.foundGap && /を設立/.test(h.t));
    if (roomNew && !recent && spare > f.rev * STRAT_TUNE.foundCash && f.m > 0.02) {
      const capPct = STRAT_TUNE.foundCap[0] + rnd(st) * (STRAT_TUNE.foundCap[1] - STRAT_TUNE.foundCap[0]);
      const cap = Math.min(spare * 0.5, f.rev * capPct);
      const plan = sim.subPlan(e);
      // 子会社・孫会社は、自分と同じ国・同じ業種の会社を重ねて作らない（同じ会社の連鎖を防ぐ）
      if (plan && cap > 5e8 && !(e.id !== root && plan.ind === e.ind && plan.cty === e.cty)) {
        const indG = (g.s.wx?.inds.find((x) => x.id === plan.ind)?.g ?? 3) / 100;
        const v = cap * (0.06 + Math.max(-0.05, indG) * 2 + (e.style === 'divers' || e.style === 'global' ? 0.06 : 0) - 0.05);
        choices.push({ k: 'found', v, t: `${INDUSTRY_MAP[plan.ind]?.name ?? plan.ind}の新会社`, run: () => sim.foundSub(e, plan.ind, plan.cty, cap, plan.why) });
      }
    }
    // ---- 買収・少数出資 ----
    if (coolOk && monthDeals < STRAT_TUNE.dealsPerMonth && e.style !== 'indep' && (isRoot || f.cap > 5e11)) {
      const best = bestTarget(sim, e);
      if (best) {
        const v = best.npv;
        if (best.minor) choices.push({ k: 'minor', v, t: `${best.t.nm}への少数出資`, run: () => sim.minorStake(e, best.t, best.why) });
        else if (room) choices.push({ k: 'buy', v, t: `${best.t.nm}の買収`, run: () => launchBuy(sim, e, best) });
      }
    }
  }
  // 最良の選択（閾値を超えたものだけ。同点は現状維持）
  let pick = choices[0];
  for (const x of choices) if (x.v > pick.v && (x.k === 'sell' || x.k === 'exit' || x.v > scale * hurdle)) pick = x;
  if (pick.k !== 'hold') { if (pick.run()) e.last = pick.t; }
  else if (!e.last || sim.day - (e.hist[0]?.d ?? 0) > YEAR) e.last = '現状維持（大きな投資は見送り）';
  // 持株会社化：複数の事業を持つグループの頂点
  if (isRoot && !e.hold) {
    const ms = members(c, e.id).slice(1).map((m) => entOf(st, m.id)!).filter(Boolean);
    const inds = new Set([e.ind, ...ms.map((m) => m.ind)]);
    if (ms.length >= STRAT_TUNE.holdKids && inds.size >= STRAT_TUNE.holdInds) sim.toHolding(e);
  }
}

interface Pick { t: Ent; px: number; min: number; max: number; npv: number; why: string; minor?: boolean; full?: boolean }

/** 買収の候補を選ぶ（関係・規模・資金で絞り、最大12社を評価） */
function bestTarget(sim: CorpSim, e: Ent): Pick | null {
  const g = sim.g, st = sim.st, c = sim.ctrl();
  const f = fin(g, e);
  const rootId = rootOf(c, e.id);
  const ebit = Math.max(0, f.rev * f.m);
  const capacity = Math.max(0, f.cash - f.rev * 0.08) + Math.max(0, ebit * DEAL_TUNE.maxLev * 0.85 - f.debt);
  if (capacity < 5e9) return null;
  const rel = (t: Ent): { k: string; w: number } | null => {
    if (e.style === 'vert' || e.style === 'rebuild') { if (upstreamOf(e.ind).includes(t.ind)) return { k: '部品・原料の内製化（垂直統合）', w: 1.3 }; if (downstreamOf(e.ind).includes(t.ind)) return { k: '販路の確保（垂直統合）', w: 1.1 }; }
    if (e.style === 'horiz' && t.ind === e.ind) return { k: '同業の集約で規模を拡大', w: 1.3 };
    if (e.style === 'tech' && ['ai', 'chipdesign', 'software', 'robotics', 'biotech', 'cyber', 'cloud', 'space'].includes(t.ind)) return { k: '技術と人材の獲得', w: 1.2 };
    if (e.style === 'global' && t.cty !== e.cty && (t.ind === e.ind || downstreamOf(e.ind).includes(t.ind))) return { k: `${COUNTRY_MAP[t.cty as CountryId]?.short ?? t.cty}への進出`, w: 1.2 };
    if (e.style === 'divers' && t.ind !== e.ind) return { k: '事業の多角化', w: 0.9 };
    if (t.ind === e.ind) return { k: '同業との統合', w: 0.8 };
    if (upstreamOf(e.ind).includes(t.ind) || downstreamOf(e.ind).includes(t.ind)) return { k: '取引先との統合', w: 0.8 };
    return null;
  };
  // 候補：上場中の NPC（プレイヤーの会社・手続き中・自分のグループ・他のグループの子会社は除く）
  const pool: { t: Ent; r: { k: string; w: number } }[] = [];
  const list = g.s.companies;
  const start = Math.floor(rnd(st) * Math.max(1, list.length));
  for (let i = 0; i < list.length && pool.length < 40; i++) {
    const co = list[(start + i) % list.length];
    if (co.status !== 'listed' || co.action || co.pf) continue;
    const cap = co.price * co.shares;
    if (cap > capacity * 1.6 || cap < 2e9) continue;
    const t = entForCompany(g, co);
    if (t.id === e.id || t.st !== 'active' || rootOf(c, t.id) === rootId || c.parent.has(t.id)) continue;
    if (st.deals.some((d) => d.tgt === t.id && (d.st === 'public' || d.st === 'screen' || d.st === 'review'))) continue;
    const r = rel(t);
    if (r) pool.push({ t, r });
  }
  let best: Pick | null = null;
  for (const { t, r } of pool.slice(0, 12)) {
    const tf = fin(g, t);
    const co = companyOf(g, t)!;
    const held = (st.own[t.id]?.[e.id]?.sh ?? 0);
    const out = tf.sh;
    const full = e.style === 'horiz' && tf.cap < f.cap * 0.15 && hash01(`full:${e.id}:${t.id}`) < 0.35;
    const want = full ? out : Math.ceil(out * (0.51 + hash01(`pct:${e.id}:${t.id}`) * 0.17));
    const max = Math.max(0, Math.min(want - held, floatSh(g, t) + (st.own[t.id] ? Object.entries(st.own[t.id]).filter(([o]) => o !== e.id).reduce((a, [, h]) => a + h.sh, 0) : 0)));
    const min = Math.max(1, Math.floor(out / 2) + 1 - held);
    if (max < min) continue;
    // 価格：市場価格＋上乗せ（割安なほど上乗せが大きい。公開情報のPERだけで判断）
    const per = co.price * out / Math.max(1, tf.rev * Math.max(0.01, tf.m) * 0.7);
    const prem = Math.max(0.18, Math.min(0.5, 0.28 + (14 - per) * 0.01));
    const px = co.price * (1 + prem);
    const cost = max * px;
    if (cost > capacity) continue;
    // 価値：取得した持分の利益＋相乗効果（調達費の削減・販路・技術）−統合費用−借入の負担−規制と失敗の見込み損失
    const stake = (max + held) / out;
    const profit = tf.rev * Math.max(0, tf.m) * 0.7 * stake;
    const syn = sim.synergy(e, t) * tf.rev * r.w;
    const value = (profit + syn) * Math.min(14, 9 + Math.max(0, tf.g) * 30);
    const integ = tf.rev * DEAL_TUNE.integCost;
    const borrow = Math.max(0, cost - Math.max(0, f.cash - f.rev * 0.08));
    const fund = borrow * (sim.rateOf(e.cty) + 1.5) / 100 * 4;
    const regP = t.ind === e.ind && t.cty === e.cty ? 0.25 : 0.05;
    const fail = 0.35 * (cost - tf.eq * stake) * 0.45;
    const npv = value - cost - integ - fund - regP * integ * 2 - fail * 0.3;
    // 少数出資：技術獲得型・垂直統合型で、買収には届かないとき
    if (npv <= 0 && (e.style === 'tech' || e.style === 'vert') && tf.cap < capacity * 3 && !held) {
      const n = Math.floor(Math.min(floatSh(g, t), out * 0.15));
      const v2 = syn * 3 - n * co.price * 0.02;
      if (n > 0 && v2 > 0 && (!best || v2 > best.npv)) best = { t, px: co.price, min: n, max: n, npv: v2, why: `${r.k}のための資本提携`, minor: true };
      continue;
    }
    if (!best || npv > best.npv) best = { t, px, min, max, npv, why: r.k, full };
  }
  return best;
}

/** 買収後のグループが大きさの上限（＋2社）に収まるか。同じグループで進行中の案件の対象も数える */
export function groupFits(sim: CorpSim, e: Ent, tgt: Ent): boolean {
  const c = sim.ctrl(), root = rootOf(c, e.id);
  const ms = new Set(members(c, root).map((m) => m.id));
  const open = sim.st.deals.filter((d) => !['done', 'withdrawn', 'lapsed', 'blocked', 'failed'].includes(d.st) && ms.has(d.buyer)).reduce((a, d) => a + members(c, d.tgt).length, 0);
  const after = ms.size + open + members(c, tgt.id).length;
  return after <= groupCap(fin(sim.g, entOf(sim.st, root) ?? e).rev) + 2;
}

function launchBuy(sim: CorpSim, e: Ent, p: Pick): boolean {
  if (!groupFits(sim, e, p.t)) return false;
  const d = newDeal(sim, 'tob', e, p.t, p.px, p.min, p.max, p.why);
  // 検討の期間（非公開）：公表は数日後。検討中の内容は画面・SNS に出さない
  d.due = sim.day + 3 + Math.floor(rnd(sim.st) * 8);
  sim.st.stat.tob++;
  return true;
}

/** 公表中の公開買付けへの対抗提案（1日1回、案件ごとに小さな確率） */
export function maybeCounter(sim: CorpSim) {
  const g = sim.g, st = sim.st, c = sim.ctrl();
  for (const d of [...st.deals]) {
    if (d.st !== 'public' || d.k !== 'tob' || d.vs || sim.day > d.due - 6 || sim.day < d.d0 + 5) continue;
    if (rnd(st) > STRAT_TUNE.counterP) continue;
    const t = entOf(st, d.tgt)!, b = entOf(st, d.buyer)!;
    const tf = fin(g, t);
    const need = d.max * d.px * 1.15;
    // 対抗できる会社：同じ業種か上流・下流で、資金の余力があり、買い手のグループでも対象のグループでもない
    let rival: Ent | null = null;
    for (const co of g.s.companies) {
      if (co.status !== 'listed' || co.action || co.pf) continue;
      const e = entForCompany(g, co);
      if (e.id === b.id || e.id === t.id || rootOf(c, e.id) === rootOf(c, b.id) || rootOf(c, e.id) === rootOf(c, t.id) || e.style === 'indep') continue;
      if (!(e.ind === t.ind || upstreamOf(t.ind).includes(e.ind) || downstreamOf(t.ind).includes(e.ind))) continue;
      const f = fin(g, e);
      const cap = Math.max(0, f.cash - f.rev * 0.08) + Math.max(0, f.rev * Math.max(0, f.m) * DEAL_TUNE.maxLev * 0.85 - f.debt);
      if (cap > need && f.cap > tf.cap && groupFits(sim, e, t)) { rival = e; break; }
    }
    if (rival) counterBid(sim, d, rival);
  }
}

/** 子会社の計画：方針に合う業種と国 */
export function subPlan(sim: CorpSim, e: Ent): { ind: IndustryId; cty: CountryId; why: string } | null {
  const st = sim.st;
  const h = (k: string) => hash01(`${e.id}:${k}:${Math.floor(sim.day / QUARTER)}`);
  const ups = upstreamOf(e.ind), downs = downstreamOf(e.ind);
  if (e.style === 'vert' && (ups.length || downs.length)) { const a = [...ups, ...downs]; return { ind: a[Math.floor(h('v') * a.length)], cty: e.cty, why: '部品・販路の内製化' }; }
  if (e.style === 'global') {
    const opts = (sim.g.s.wx?.countries ?? []).filter((x) => x.id !== e.cty).map((x) => x.id);
    if (opts.length) return { ind: e.ind, cty: opts[Math.floor(h('g') * opts.length)], why: '海外の現地法人' };
  }
  if (e.style === 'divers') {
    const all = Object.keys(INDUSTRY_MAP) as IndustryId[];
    return { ind: all[Math.floor(h('d') * all.length)], cty: e.cty, why: '新しい事業分野への参入' };
  }
  if (e.style === 'tech') return { ind: (['ai', 'software', 'robotics', 'cloud'] as IndustryId[])[Math.floor(h('t') * 4)], cty: e.cty, why: '研究開発の子会社' };
  void st;
  return { ind: e.ind, cty: e.cty, why: '既存事業の分社化・地域展開' };
}

/** 子会社の名前に使う呼び名（設立した会社から受け継ぐ。無ければ社名から「ホールディングス」などを除いたもの） */
export function brandBase(e: Ent): string {
  if (e.br) return e.br;
  const b = short(e.nm);
  return b.length > 12 && /[・ ]/u.test(b) ? b.split(/[・ ]/u)[0] : b;
}

export function subName(sim: CorpSim, e: Ent, ind: IndustryId, cty: CountryId): string {
  // 親の名前（長すぎる名前は区切りの前まで）＋国＋業種＋接尾辞。途中で切らず、同じ名前があれば別の接尾辞・番号にする
  const base = brandBase(e);
  const place = cty !== e.cty ? (COUNTRY_MAP[cty]?.short ?? '') : '';
  const indNm = INDUSTRY_MAP[ind]?.name.replace(/・.*/, '') ?? '';
  const used = new Set(sim.st.ents.map((x) => x.nm));
  const k0 = Math.floor(hash01(`${e.id}:${ind}:${cty}`) * SUB_SUFFIX.length);
  for (let i = 0; i < SUB_SUFFIX.length; i++) {
    const nm = `${base}${place}${indNm}${SUB_SUFFIX[(k0 + i) % SUB_SUFFIX.length]}`;
    if (!used.has(nm)) return nm;
  }
  for (let n = 2; ; n++) { const nm = `${base}${place}${indNm}第${n}${SUB_SUFFIX[k0]}`; if (!used.has(nm)) return nm; }
}

/** 月次の点検と四半期の判断（会社ごとに日をずらす）。返り値は判断した会社の数 */
export function stepStrategy(sim: CorpSim, day: number): number {
  const st = sim.st, g = sim.g;
  let n = 0;
  // 上場中の NPC を台帳に載せる（新規上場の会社も）
  for (const co of g.s.companies) if (co.status !== 'delisted' && !co.pf && !st.byCid[co.id]) entForCompany(g, co);
  for (const e of [...st.ents]) {
    if (e.st !== 'active' || e.fid) continue;
    if (e.p && !companyOf(g, e) && day >= e.nm1) { e.nm1 = day + MONTH; privMonth(sim, e); privDistress(sim, e); if (e.p.m < 0) e.bad = (e.bad ?? 0) + (day % QUARTER < MONTH ? 1 : 0); else e.bad = 0; }
    if (day >= e.nq) {
      e.nq = day + QUARTER;
      const co = companyOf(g, e);
      if (co || (e.p && privValue(e.p) > 2e10)) { decide(sim, e); n++; }
    }
  }
  return n;
}

export { addDebt, moveShares, newPrivate };
