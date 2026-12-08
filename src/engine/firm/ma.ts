// M&A（企業買収・合併・事業売却・会社分割）と持株会社・子会社（v14）。
// 原則：買収の代金は買い手の会社の現金・借入・新株（株式交換）から出し、売り手（株主）に払う。お金や株が無から増えないこと。
import type { Company } from '../types';
import { segFacBook } from './facrun';
import { FIRM_IND, indForCompany } from './industries';
import { MONTH, TAX_RATE, YEAR, assetsOf, clamp, debtOf, emptyPeriod, equityOf, issueMath, loanTerms, metrics, ownership, steadyMargin } from './model';
import { blankFirm, holder, newSeg, type FirmSim, type Res } from './sim';
import type { Firm, FirmIndId, MaDeal, SaleTarget } from './types';

const SELLERS = ['創業者の引退', '事業の選択と集中', 'ファンドの投資回収', '後継者不在', '親会社の再編'];

/** 買収の候補：株式市場の銘柄（国内・海外）と、非上場の売り案件 */
export function maTargets(sim: FirmSim, f: Firm) {
  const cap = acqCapacity(sim, f);
  const listed = sim.h.companies().filter((c) => c.status === 'listed' && !c.action && !c.pf && c.price * c.shares <= cap.total * 2.5)
    .map((c) => ({ c, fit: (indForCompany(c.sector, c.ind) === f.ind ? 2 : 1) * (c.cty && c.cty !== 'mizuho' ? 0.8 : 1) }))
    .sort((a, b) => b.fit - a.fit || a.c.price * a.c.shares - b.c.price * b.c.shares).slice(0, 30).map((x) => x.c);
  return { listed, priv: sim.st.targets, cap };
}

/** 買収に使える資金の目安：会社の現金＋買収ローン（買い手と対象の利益の4倍まで）＋株式交換（上場会社のみ） */
export function acqCapacity(sim: FirmSim, f: Firm, targetEbitda = 0) {
  const m = metrics(f);
  const cash = Math.max(0, f.cash - sim.minCash(f));
  const ctx = sim.ctx();
  const easy = ctx.rate < 1 ? 1.25 : ctx.rate > 4 ? 0.8 : 1;
  const debt = Math.max(0, (Math.max(0, m.ebitda) + Math.max(0, targetEbitda)) * 4 * easy - debtOf(f));
  const stock = f.listing.status === 'listed' ? f.value * 0.3 : 0;
  return { cash, debt, stock, total: cash + debt + stock };
}

/** 非上場の売り案件を毎月入れ替える */
export function refreshTargets(sim: FirmSim, day: number) {
  const st = sim.st;
  st.targets = st.targets.filter((t) => t.until > day);
  const biggest = Math.max(1e8, ...sim.active().map((f) => metrics(f).rev));
  while (st.targets.length < 5) {
    const inds = FIRM_IND ? Object.values(FIRM_IND).filter((d) => d.id !== 'holding' && d.id !== 'conv' && d.group !== 'finance') : [];
    const d = sim.pick(inds);
    const rev = clamp(biggest * (0.05 + sim.rnd() * 0.6), 1e8, 5000e8);
    const margin = clamp(steadyMargin(d) * (0.4 + sim.rnd() * 0.9), -0.05, 0.3);
    const growth = d.growth + (sim.rnd() - 0.4) * 0.1;
    const pe = 8 + sim.rnd() * 8;
    const value = Math.max(rev * 0.2, rev * margin * (1 - TAX_RATE) * pe);
    st.targets.push({ id: st.next++, name: `${sim.pick(['あおば', '銀河', '朝日', '杜', '昴', '浜風', '若葉', '旭日', '白峰', '藍'])}${d.name.replace(/（.*$/, '').slice(0, 4)}${sim.pick(['', '工業', 'サービス', '産業', 'システム'])}`, ind: d.id, rev, margin, growth, cash: rev * (0.05 + sim.rnd() * 0.15), debt: rev * sim.rnd() * 0.3, ask: Math.round(value * (1.05 + sim.rnd() * 0.3)), until: day + MONTH * (2 + Math.floor(sim.rnd() * 3)) });
  }
}

export interface DealPlan { cid?: string; target?: number; pct: number; premium: number; hostile: boolean; debtPct: number; stockPct: number }

export function dealQuote(sim: FirmSim, f: Firm, p: DealPlan) {
  let price = 0, shares = 0, total = 0, name = '', ebitda = 0, odds = 0;
  if (p.cid) {
    const c = sim.h.company(p.cid);
    if (!c) return null;
    price = Math.round(c.price * (1 + p.premium));
    const already = f.holders.length >= 0 ? 0 : 0;
    shares = Math.round(c.shares * p.pct) - already;
    total = shares * price; name = c.name;
    ebitda = c.revenue * Math.max(0, c.margin) * 1.2;
    const ctx = sim.ctx();
    odds = clamp(0.2 + p.premium * 1.5 + (f.trust - 50) / 200 + (ctx.rate < 1 ? 0.06 : 0) - (p.pct > 0.99 ? 0.08 : 0) - (c.price * c.shares > f.value ? 0.08 : 0), 0.05, 0.92) * (p.hostile ? 0.55 : 1);
  } else {
    const t = sim.st.targets.find((x) => x.id === p.target);
    if (!t) return null;
    total = Math.round(t.ask * (1 + p.premium)); shares = 1; price = total; name = t.name; ebitda = t.rev * Math.max(0, t.margin) * 1.2;
    odds = clamp(0.55 + p.premium * 2, 0.2, 0.95);
  }
  const cap = acqCapacity(sim, f, ebitda);
  const stock = f.listing.status === 'listed' ? total * clamp(p.stockPct, 0, 1) : 0;
  const debt = Math.min(total - stock, total * clamp(p.debtPct, 0, 1));
  const cash = total - stock - debt;
  return { price, shares, total, name, cash, debt, stock, odds, cap, okFunds: cash <= cap.cash + 1 && debt <= cap.debt + 1 && stock <= cap.stock + 1 };
}

export function launchDeal(sim: FirmSim, f: Firm, p: DealPlan): Res {
  if (!sim.unlocked(f, 'ma')) return { ok: false, error: '企業買収は中小企業の段階から行えます' };
  if (sim.st.deals.some((d) => d.status === 'open' && d.buyer === f.id)) return { ok: false, error: '進行中の買収があります' };
  if (!(p.pct > 0 && p.pct <= 1)) return { ok: false, error: '取得比率を指定してください' };
  if (p.cid && p.pct < 0.5 && !p.hostile) return { ok: false, error: '子会社化には50%を超える取得が必要です' };
  const q = dealQuote(sim, f, p);
  if (!q) return { ok: false, error: '対象が見つかりません' };
  if (!q.okFunds) return { ok: false, error: `資金が足りません（現金 ${(q.cash / 1e8).toFixed(1)}億円／使える ${(q.cap.cash / 1e8).toFixed(1)}億円、借入 ${(q.debt / 1e8).toFixed(1)}億円／上限 ${(q.cap.debt / 1e8).toFixed(1)}億円）` };
  if (q.total > f.value * 1.5 + q.cap.total && sim.votePct(f) < 2 / 3 && !sim.vote(f, `大型買収（${q.name}・${(q.total / 1e8).toFixed(0)}億円）`, true, 0.1).pass) return { ok: false, error: '株主総会で大型買収が否決されました' };
  // 現金分は買付期間中、会社の口座から分けて確保する（不成立なら戻す）
  f.cash -= q.cash;
  const fee = Math.max(1000e4, q.total * 0.015);
  f.cash -= fee; f.today.other += fee;
  const d: MaDeal = { id: sim.st.next++, buyer: f.id, ...(p.cid ? { cid: p.cid } : { target: p.target }), kind: p.hostile ? 'hostile' : p.cid ? 'tob' : 'friendly', pct: p.pct, price: q.price, start: sim.day, end: sim.day + (p.cid ? 15 : 20), cash: q.cash, debt: q.debt, stock: q.stock, odds: q.odds, status: 'open' };
  sim.st.deals.push(d);
  if (p.cid) { const c = sim.h.company(p.cid); if (c) { c.pendingShock += Math.log(q.price / c.price) * 0.8; sim.h.news({ title: `${f.name}が${c.name}（${c.ticker}）に${p.hostile ? '敵対的' : ''}TOB、1株${q.price.toLocaleString()}円（プレミアム${Math.round(p.premium * 100)}%）`, body: `取得を目指す比率は${Math.round(p.pct * 100)}%。買付期間は15日間。`, importance: 2, tone: 'neu', sectors: [c.sector], companies: [c.id], kind: 'company' }); } }
  if (f.listing.status === 'listed') f.listing.mnpi = sim.day + 15;
  sim.note(f, `${q.name}の買収を始めました（${p.cid ? `TOB・1株${q.price.toLocaleString()}円` : `譲渡価格 ${(q.total / 1e8).toFixed(1)}億円`}）。成立の見込み 約${Math.round(q.odds * 100)}%`, 'neu', 'ma');
  sim.h.changed();
  return { ok: true };
}

export function closeDeals(sim: FirmSim, day: number) {
  for (const d of sim.st.deals) {
    if (d.status !== 'open' || day < d.end) continue;
    const f = sim.firm(d.buyer);
    if (!f || f.state !== 'active') { d.status = 'failed'; continue; }
    if (sim.rnd() > d.odds) {
      d.status = 'failed';
      f.cash += d.cash;
      if (d.cid) { const c = sim.h.company(d.cid); if (c) c.pendingShock -= Math.log(d.price / Math.max(1, c.price)) * 0.6; }
      sim.note(f, `買収は${d.cid ? '応募が目標に届かず' : '条件が折り合わず'}不成立に終わりました（確保していた資金は戻りました）`, 'neg', 'ma');
      continue;
    }
    d.status = 'done';
    if (d.cid) acquireListed(sim, f, d); else acquirePrivate(sim, f, d);
  }
  sim.st.deals = sim.st.deals.filter((d) => d.status === 'open' || day - d.end < YEAR);
}

/** 代金の支払い：現金（確保済み）・買収ローン・株式交換（買い手の新株を売り手に渡す） */
function payDeal(sim: FirmSim, f: Firm, d: MaDeal, total: number) {
  if (d.debt > 0) {
    const t = loanTerms(f, sim.ctx(), sim.homeStress(), false);
    f.loans.push({ id: sim.st.next++, kind: 'lbo', bal: d.debt, rate: t.rate + 0.5, pay: Math.ceil(d.debt / 84), start: sim.day, orig: d.debt, spr: t.rate + 0.5 - sim.ctx().rate });
    f.today.borrowed += d.debt;
  }
  if (d.stock > 0 && f.listing.cid) {
    const c = sim.h.company(f.listing.cid);
    const per = c ? c.price : f.value / Math.max(1, f.shares);
    const n = Math.round(d.stock / Math.max(1, per));
    f.shares += n; f.paidIn += d.stock;
    if (c) { c.shares = f.shares; c.pendingShock -= 0.02; }
  }
  f.invest += total;
}

/** 株式市場の銘柄を買収した：対象を自社グループの会社にする。100%なら上場廃止（他の株主には買付価格を払う） */
function acquireListed(sim: FirmSim, f: Firm, d: MaDeal) {
  const c = sim.h.company(d.cid!);
  if (!c) { f.cash += d.cash; d.status = 'failed'; return; }
  const shares = Math.round(c.shares * d.pct);
  const total = shares * d.price;
  payDeal(sim, f, d, total);
  const sub = fromCompany(sim, c, f, shares, total);
  if (d.pct >= 0.999) {
    // 完全子会社化：残りの株主（あなた個人の保有株を含む）は買付価格で現金化される
    sim.h.delist(c.id, 'tob', 'price', d.price);
    sub.listing = { status: 'private', was: true };
  } else {
    c.pf = sub.id;
    sub.listing = { status: 'listed', seg: c.price * c.shares > 250e8 ? 'prime' : 'standard', cid: c.id, day: sim.day, was: true };
  }
  sim.note(f, `${c.name}の買収が成立しました（${Math.round(d.pct * 100)}%・${(total / 1e8).toFixed(1)}億円）。${d.pct >= 0.999 ? '完全子会社' : '子会社'}になりました`, 'pos', 'ma');
  sim.h.notify(`${c.name}を買収しました`, 'gold');
  sim.h.changed();
}

function acquirePrivate(sim: FirmSim, f: Firm, d: MaDeal) {
  const t = sim.st.targets.find((x) => x.id === d.target);
  if (!t) { f.cash += d.cash; d.status = 'failed'; return; }
  const total = d.price;
  payDeal(sim, f, d, total);
  const sub = fromTarget(sim, t, f, total);
  sim.st.targets = sim.st.targets.filter((x) => x !== t);
  sim.note(f, `${t.name}を${(total / 1e8).toFixed(1)}億円で買収し、完全子会社にしました`, 'pos', 'ma');
  void sub;
  sim.h.changed();
}

/** 株式市場の企業から会社のデータを作る（売上・利益率・財務を引き継ぐ） */
function fromCompany(sim: FirmSim, c: Company, parent: Firm, shares: number, cost: number): Firm {
  const ind = indForCompany(c.sector, c.ind);
  const d = FIRM_IND[ind];
  const day = sim.day;
  const sub = blankFirm(`f${sim.st.next++}`, c.name, ind, c.desc, c.cty && c.cty !== 'mizuho' ? '海外' : '蒼都', day - YEAR * 10, 'stable', 'acquired');
  const seg = newSeg(sim, ind, c.cty && c.cty !== 'mizuho' ? c.cty : undefined, day - YEAR * 5);
  const cpi = sim.ctx().cpi;
  seg.units = Math.max(1, Math.round(c.revenue / (d.unitRev * cpi)));
  seg.k = c.revenue / (seg.units * d.unitRev * cpi);
  seg.age = d.ramp * 3; seg.base = d.base ?? 1;
  seg.rev30 = c.revenue / YEAR * MONTH; seg.op30 = seg.rev30 * c.margin;
  sub.segs.push(seg);
  sub.emp = Math.round(seg.units * seg.k * d.staff) || Math.round(c.revenue / 3000e4);
  sub.empTarget = sub.emp;
  // 業種の標準の利益率と、実際の利益率の差を原価で調整する（買収直後の業績を引き継ぐ）
  const gap = c.margin - steadyMargin(d);
  if (Math.abs(gap) > 0.01) sub.fx.push({ k: 'cost', mult: clamp(1 - gap / Math.max(0.1, 1 - d.gm), 0.6, 1.4), until: day + YEAR * 3, why: '買収前からの事業の収益構造' });
  sub.cash = c.cash ?? c.revenue * 0.12;
  const debt = c.debt ?? c.revenue * 0.2;
  if (debt > 0) sub.loans.push({ id: sim.st.next++, kind: 'bank', bal: debt, rate: sim.ctx().rate + 1, pay: Math.ceil(debt / 120), start: day, orig: debt, spr: 1 });
  sub.ppe = seg.units * d.unitCost * cpi * 0.6; sub.ppeGross = sub.ppe * 1.6;
  sub.ar = c.revenue / YEAR * d.arDays; sub.inv = c.revenue / YEAR * d.invDays * (1 - d.gm);
  sub.shares = c.shares;
  sub.paidIn = Math.max(0, equityOf(sub)); sub.retained = 0;
  sub.quality = 55; sub.brand = 40; sub.gov = 70; sub.comp = 75; sub.trust = 55;
  sub.rdBudget = c.revenue * d.rd; sub.adBudget = c.revenue * d.ad;
  sub.holders.push({ ...holder(sim, 'parent', parent.name, shares, 'control', cost, day), firm: parent.id, board: true });
  sub.playerCeo = false; sub.delegated = true;
  sub.mgrs.push({ id: sim.st.next++, name: `${c.name}の現社長`, role: 'ceo', ability: 60 + Math.round(sim.rnd() * 20), pay: 3000e4, spec: 'cost', risk: 0.4, loyalty: 55, since: day });
  sub.months.push({ ...emptyPeriod(day - MONTH), rev: seg.rev30, cogs: seg.rev30 * (1 - c.margin - 0.15), labor: seg.rev30 * 0.15, emp: sub.emp });
  sub.prevRev = c.revenue / (1 + c.growth);
  sub.value = (cost / Math.max(1, shares)) * sub.shares;
  sub.gw = Math.max(0, cost - Math.max(0, equityOf(sub)) * (shares / Math.max(1, c.shares)));
  sub.acqStake = shares / Math.max(1, c.shares);
  sub.rating = 'BBB';
  sim.st.firms.push(sub);
  return sub;
}

function fromTarget(sim: FirmSim, t: SaleTarget, parent: Firm, cost: number): Firm {
  const d = FIRM_IND[t.ind];
  const day = sim.day;
  const sub = blankFirm(`f${sim.st.next++}`, t.name, t.ind, d.desc, t.cty ? '海外' : '蒼都', day - YEAR * 6, 'stable', 'acquired');
  const seg = newSeg(sim, t.ind, t.cty, day - YEAR * 3);
  const cpi = sim.ctx().cpi;
  seg.units = Math.max(1, Math.round(t.rev / (d.unitRev * cpi)));
  seg.k = t.rev / (seg.units * d.unitRev * cpi);
  seg.age = d.ramp * 3; seg.base = d.base ?? 1;
  seg.rev30 = t.rev / YEAR * MONTH; seg.op30 = seg.rev30 * t.margin;
  sub.segs.push(seg);
  sub.emp = Math.max(3, Math.round(seg.units * seg.k * d.staff)); sub.empTarget = sub.emp;
  const gap = t.margin - steadyMargin(d);
  if (Math.abs(gap) > 0.01) sub.fx.push({ k: 'cost', mult: clamp(1 - gap / Math.max(0.1, 1 - d.gm), 0.6, 1.4), until: day + YEAR * 3, why: '買収前からの事業の収益構造' });
  sub.cash = t.cash;
  if (t.debt > 0) sub.loans.push({ id: sim.st.next++, kind: 'bank', bal: t.debt, rate: sim.ctx().rate + 1.5, pay: Math.ceil(t.debt / 84), start: day, orig: t.debt, spr: 1.5 });
  sub.ppe = seg.units * d.unitCost * cpi * 0.5; sub.ppeGross = sub.ppe * 1.8;
  sub.ar = t.rev / YEAR * d.arDays; sub.inv = t.rev / YEAR * d.invDays * (1 - d.gm);
  sub.shares = 100000;
  sub.paidIn = Math.max(0, equityOf(sub));
  sub.quality = 50; sub.brand = 25; sub.gov = 45; sub.comp = 70; sub.trust = 50;
  sub.rdBudget = t.rev * d.rd; sub.adBudget = t.rev * d.ad;
  sub.holders.push({ ...holder(sim, 'parent', parent.name, sub.shares, 'control', cost, day), firm: parent.id, board: true });
  sub.playerCeo = false; sub.delegated = true;
  sub.mgrs.push({ id: sim.st.next++, name: `${t.name}の現社長`, role: 'ceo', ability: 50 + Math.round(sim.rnd() * 25), pay: 1800e4, spec: 'growth', risk: 0.5, loyalty: 50, since: day });
  sub.months.push({ ...emptyPeriod(day - MONTH), rev: seg.rev30, cogs: seg.rev30 * (1 - t.margin - 0.15), labor: seg.rev30 * 0.15, emp: sub.emp });
  sub.prevRev = t.rev / (1 + t.growth);
  sub.value = cost;
  sub.gw = Math.max(0, cost - Math.max(0, equityOf(sub)));
  sub.acqStake = 1;
  sub.rating = 'BB';
  sim.st.firms.push(sub);
  return sub;
}

/** 子会社の設立（親会社の現金で出資する） */
export function foundSub(sim: FirmSim, parent: Firm, name: string, ind: FirmIndId, capital: number): Res<{ firm: Firm }> {
  if (!sim.unlocked(parent, 'sub')) return { ok: false, error: '子会社の設立は中小企業の段階から行えます' };
  const d = FIRM_IND[ind];
  if (!d || ind === 'holding' || ind === 'conv') return { ok: false, error: 'その業種の子会社は作れません' };
  if (capital < d.minCap) return { ok: false, error: `${d.name}の最低資本金は${(d.minCap / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円です` };
  if (d.license && d.license.netWorth > 0 && equityOf(parent) < d.license.netWorth) return { ok: false, error: `${d.license.name}には親会社の純資産${(d.license.netWorth / 1e8).toFixed(0)}億円以上が必要です` };
  if (parent.cash < capital) return { ok: false, error: '親会社の現金が足りません' };
  if (!name.trim() || sim.st.firms.some((f) => f.name === name.trim() && f.state === 'active')) return { ok: false, error: '会社名を入力してください（同じ名前は使えません）' };
  const day = sim.day;
  const sub = blankFirm(`f${sim.st.next++}`, name.trim(), ind, d.desc, parent.hq, day, 'stable', 'founded');
  sub.shares = Math.max(1, Math.round(capital / 1e4));
  sub.holders.push({ ...holder(sim, 'parent', parent.name, sub.shares, 'control', capital, day), firm: parent.id, board: true });
  parent.cash -= capital; parent.invest += capital;
  sub.cash = capital; sub.paidIn = capital;
  if (d.license) { sub.cash -= d.license.cost; sub.today.other += d.license.cost; }
  sub.segs.push(newSeg(sim, ind, undefined, day));
  sub.emp = 3; sub.empTarget = 3;
  sub.quality = 50; sub.brand = Math.min(50, parent.brand * 0.6); sub.gov = parent.gov * 0.8; sub.comp = parent.comp; sub.trust = parent.trust;
  sub.playerCeo = true;
  sub.rating = 'BB'; sub.agm = day + YEAR;
  // 親会社と取引の関係がある業種は、売上の一部が親会社向けになる（連結で消去）
  const pd = FIRM_IND[parent.ind];
  if ((d.id === 'logistics' && pd.group === 'service') || (d.id === 'sier' || d.id === 'security') || (d.id === 'food' && (parent.ind === 'super' || parent.ind === 'restaurant' || parent.ind === 'conv'))) sub.intraShare = 0.3;
  sim.st.firms.push(sub);
  sim.note(parent, `子会社「${sub.name}」（${d.name}）を設立しました（出資 ${(capital / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円）`, 'pos', 'ma');
  return { ok: true, data: { firm: sub } };
}

/** 事業売却：事業（セグメント）を他社に売る。代金は会社に入り、帳簿価額との差は特別損益 */
export function segValue(sim: FirmSim, f: Firm, segId: number) {
  const s = f.segs.find((x) => x.id === segId);
  if (!s) return 0;
  const annOp = s.op30 * (YEAR / MONTH), annRev = s.rev30 * (YEAR / MONTH);
  return Math.max(0, annOp * (1 - TAX_RATE) * 10, annRev * 0.35);
}
export function sellSegment(sim: FirmSim, f: Firm, segId: number): Res {
  const s = f.segs.find((x) => x.id === segId);
  if (!s) return { ok: false, error: '事業が見つかりません' };
  if (f.segs.length <= 1) return { ok: false, error: '唯一の事業は売却できません（会社ごとの売却を選んでください）' };
  if (sim.votePct(f) < 0.5 && !sim.vote(f, `${FIRM_IND[s.ind].name}事業の売却`, false, 0.1).pass) return { ok: false, error: '取締役会・株主に否決されました' };
  const units = f.segs.reduce((a, x) => a + x.units, 0) || 1;
  const share = s.units / units;
  const price = segValue(sim, f, segId) * (0.8 + sim.rnd() * 0.3);
  const legacyBook = f.ppe * share;
  f.ppe -= legacyBook; f.ppeGross *= 1 - share;
  // v26：事業の施設も一緒に売る（帳簿価額を売却損益の計算に含める）
  const book = legacyBook + segFacBook(s);
  const empOut = Math.round(f.emp * share);
  f.emp -= empOut; f.empTarget = Math.max(0, f.empTarget - empOut);
  f.segs = f.segs.filter((x) => x !== s);
  f.cash += price; f.today.extra += price - book;
  sim.meetDemand(f, 'exit');
  sim.note(f, `${FIRM_IND[s.ind].name}事業を${(price / 1e8).toFixed(2)}億円で売却しました（従業員${empOut}人も移籍。売却損益 ${((price - book) / 1e8).toFixed(2)}億円）`, price >= book ? 'pos' : 'neg', 'ma');
  return { ok: true };
}

/** 会社分割：事業を新しい子会社に移す（100%子会社） */
export function spinOff(sim: FirmSim, f: Firm, segId: number, name: string, cash: number): Res {
  const s = f.segs.find((x) => x.id === segId);
  if (!s) return { ok: false, error: '事業が見つかりません' };
  if (f.segs.length <= 1) return { ok: false, error: '唯一の事業は分割できません（持株会社を作る場合は「持株会社の設立」を使います）' };
  if (!name.trim()) return { ok: false, error: '新しい会社の名前を入力してください' };
  if (!(cash >= 0) || cash > f.cash) return { ok: false, error: '移す現金を正しく指定してください' };
  const day = sim.day;
  const units = f.segs.reduce((a, x) => a + x.units, 0) || 1;
  const share = s.units / units;
  const sub = blankFirm(`f${sim.st.next++}`, name.trim(), s.ind, FIRM_IND[s.ind].desc, f.hq, day, f.policy, 'spinoff');
  sub.segs.push(s);
  f.segs = f.segs.filter((x) => x !== s);
  const ppe = f.ppe * share;
  sub.ppe = ppe; sub.ppeGross = f.ppeGross * share; f.ppe -= ppe; f.ppeGross -= sub.ppeGross;
  sub.emp = Math.round(f.emp * share); f.emp -= sub.emp; sub.empTarget = sub.emp; f.empTarget = Math.max(0, f.empTarget - sub.emp);
  sub.cash = cash; f.cash -= cash;
  sub.quality = f.quality; sub.brand = f.brand; sub.gov = f.gov; sub.comp = f.comp; sub.trust = f.trust; sub.morale = f.morale;
  sub.shares = 1e6;
  const book = ppe + cash + segFacBook(s); // v26：施設は事業と一緒に新会社へ移る
  sub.paidIn = book;
  sub.holders.push({ ...holder(sim, 'parent', f.name, sub.shares, 'control', book, day), firm: f.id, board: true });
  f.invest += book;
  sub.months.push({ ...emptyPeriod(day - MONTH), rev: s.rev30, cogs: s.rev30 * 0.6, labor: s.rev30 * 0.2, emp: sub.emp });
  sub.rating = f.rating; sub.agm = day + YEAR;
  sub.playerCeo = f.playerCeo;
  sim.st.firms.push(sub);
  sim.note(f, `会社分割：${FIRM_IND[s.ind].name}事業を新しい子会社「${sub.name}」に移しました`, 'neu', 'ma');
  return { ok: true };
}

/** 合併：子会社を親会社に吸収する（3分の2以上の持分が必要）。少数株主には親会社の価値で現金を払う */
export function mergeSub(sim: FirmSim, parent: Firm, sub: Firm): Res {
  const stake = sub.holders.filter((h) => h.kind === 'parent' && h.firm === parent.id).reduce((a, h) => a + h.shares, 0) / Math.max(1, sub.shares);
  if (stake < 2 / 3) return { ok: false, error: '合併（吸収）には子会社の株式の3分の2以上が必要です' };
  const minority = 1 - stake - sim.playerShares(sub) / Math.max(1, sub.shares);
  const pay = Math.max(0, sub.value * minority * 1.1);
  const playerPart = sim.playerShares(sub) / Math.max(1, sub.shares);
  if (parent.cash + sub.cash < pay + sub.value * playerPart * 0) return { ok: false, error: '少数株主への支払い資金が足りません' };
  // 少数株主（あなた個人の持分を含む）に現金を払う
  if (sub.listing.status === 'listed' && sub.listing.cid) sim.h.delist(sub.listing.cid, 'merger', 'price', (sub.value / Math.max(1, sub.shares)) * 1.1);
  else if (playerPart > 0) { const a = Math.floor(sub.value * playerPart * 1.1); if (parent.cash >= a) { parent.cash -= a; sim.h.earn(a, 'firm', `${sub.name} 合併に伴う株式の買取り`); sim.st.personal.received += a; } }
  const paidMinority = sub.listing.status === 'listed' ? pay : Math.max(0, pay - 0);
  parent.cash += sub.cash - paidMinority; parent.ar += sub.ar; parent.inv += sub.inv; parent.ppe += sub.ppe; parent.ppeGross += sub.ppeGross; parent.intang += sub.intang + (sub.gw ?? 0); parent.ap += sub.ap;
  parent.loans.push(...sub.loans);
  const cost = sub.holders.filter((h) => h.kind === 'parent' && h.firm === parent.id).reduce((a, h) => a + h.cost, 0);
  parent.invest = Math.max(0, parent.invest - cost);
  parent.retained += equityOf({ ...sub, intang: 0 }) * 0 ;
  for (const s of sub.segs) { const same = parent.segs.find((x) => x.ind === s.ind && (x.cty ?? '') === (s.cty ?? '')); if (same) { const tot = same.units + s.units; same.k = tot > 0 ? ((same.k ?? 1) * same.units + (s.k ?? 1) * s.units) / tot : 1; same.units = tot; same.rev30 += s.rev30; same.op30 += s.op30; same.building.push(...s.building); if (s.fac?.length) (same.fac ??= []).push(...s.fac); } else parent.segs.push(s); }
  parent.emp += sub.emp; parent.empTarget += sub.empTarget;
  // 子会社の子会社は親会社の直接の子会社になる
  for (const g of sim.active()) for (const h of g.holders) if (h.kind === 'parent' && h.firm === sub.id) { h.firm = parent.id; h.name = parent.name; }
  sub.state = 'merged'; sub.ended = sim.day;
  sim.archive(sub, `${parent.name}に吸収合併`);
  sim.note(parent, `${sub.name}を吸収合併しました（少数株主への支払い ${(paidMinority / 1e8).toFixed(2)}億円）`, 'neu', 'ma');
  sim.h.changed();
  return { ok: true };
}

/** 持株会社の設立：あなたが直接持つ会社の株式を、新しい持株会社に移す（株式移転）。あなたは持株会社の株を100%持つ */
export function createHolding(sim: FirmSim, name: string, ids: string[]): Res<{ firm: Firm }> {
  const firms = ids.map((id) => sim.firm(id)).filter((f): f is Firm => !!f && f.state === 'active');
  if (!firms.length) return { ok: false, error: '持株会社の下に置く会社を選んでください' };
  if (!name.trim() || sim.st.firms.some((f) => f.name === name.trim() && f.state === 'active')) return { ok: false, error: '会社名を入力してください（同じ名前は使えません）' };
  for (const f of firms) if (sim.playerShares(f) <= 0) return { ok: false, error: `${f.name}の株式をあなたが直接持っていません` };
  const day = sim.day;
  const hd = blankFirm(`f${sim.st.next++}`, name.trim(), 'holding', '子会社の株式を持ち、グループ全体を経営する持株会社', firms[0].hq, day, 'stable', 'holding');
  hd.segs.push(newSeg(sim, 'holding', undefined, day));
  hd.shares = 1e6;
  let cost = 0;
  for (const f of firms) {
    const ps = sim.playerShares(f);
    let c = 0;
    if (f.listing.status === 'listed' && f.listing.cid) { const hh = sim.h.s.holdings[f.listing.cid]; c = hh?.cost ?? 0; delete sim.h.s.holdings[f.listing.cid]; }
    else { const p = f.holders.find((h) => h.kind === 'player'); c = p?.cost ?? 0; f.holders = f.holders.filter((h) => h.kind !== 'player'); }
    f.holders.push({ ...holder(sim, 'parent', hd.name, ps, 'control', c, day), firm: hd.id, board: true });
    hd.invest += c; cost += c;
  }
  hd.paidIn = cost;
  hd.holders.push(holder(sim, 'player', 'あなた（創業者）', hd.shares, 'control', cost, day));
  hd.emp = 10; hd.empTarget = 10; hd.gov = 50; hd.comp = 75; hd.trust = Math.max(...firms.map((f) => f.trust));
  hd.rating = 'BBB'; hd.agm = day + YEAR;
  sim.st.firms.push(hd);
  sim.revalue(hd);
  sim.note(hd, `持株会社を設立し、${firms.map((f) => f.name).join('・')}を傘下に置きました（株式移転）`, 'pos', 'ma');
  sim.h.changed();
  return { ok: true, data: { firm: hd } };
}

/** 持株会社の収入：子会社からの経営指導料（グループ内の取引として連結で消去） */
export function holdingFees(sim: FirmSim, hd: Firm) {
  for (const { f, stake } of sim.subsOf(hd)) {
    if (stake <= 0.5) continue;
    const fee = Math.max(0, f.today.rev * 0.005);
    if (fee <= 0) continue;
    f.cash -= fee; f.today.other += fee;
    hd.cash += fee; hd.today.rev += fee; hd.today.intra += fee;
  }
  void ownership; void assetsOf; void issueMath;
}
