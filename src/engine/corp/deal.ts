// 買収の案件（v40）：検討 → 公表（応募期間）→ 審査 → 決済 → 統合、または撤回・不成立・否決。
// ・上場会社は公開買付け（応募を集める）、未上場は相対の交渉。支払資金は公表時に拘束し（足りない分は借入）、
//   不成立・撤回・否決のときは拘束を解いて借入も返す（無からお金を作らない・消さない）。
// ・支配権を取っても全株取得・上場廃止にはしない（上限を決めて買う。全株を目指す案件だけ、成立後に既存の上場廃止の手続きで残りを買い取る）。
// ・審査（独占の禁止）は国×業種の売上シェアの集中度（HHI）で、プレイヤーとNPCに同じ基準を使う。
// ・プレイヤーは保有株があるときだけ判断カード（応募するか、持ち続けるか）を受け取る。NPC同士の交渉では止めない。
import type { CorpSim } from './sim';
import { YEAR, addCash, addDebt, companyOf, entOf, fin, floatSh, hash01, hist, moveShares, playerSh, rnd, rootOf, sharesOut, members } from './core';
import type { Deal, DealKind, Ent } from './types';

/** 調整値（実測で変えたら docs/CORP_GROUPS.md に理由を書く） */
export const DEAL_TUNE = {
  /** 公開買付けの期間（日）・審査の期間・統合の期間 */
  tenderDays: [20, 30] as [number, number], screenDays: [10, 25] as [number, number], integDays: [60, 120] as [number, number],
  /** 買い手が借りられる上限（有利子負債 ÷ 税引前の利益の倍数） */
  maxLev: 4.5,
  /** 審査：統合後のHHIと増加幅の基準 */
  hhiHigh: 2500, hhiDelta: 200, hhiBlock: 4500,
  /** 統合費用（対象の売上比）・相乗効果の上限（利益率のポイント） */
  integCost: 0.03, synMax: 0.02,
};

const r10 = (x: number) => Math.round(x * 100) / 100;
const yen = (v: number) => (Math.abs(v) >= 1e12 ? `${(v / 1e12).toFixed(2)}兆円` : `${Math.round(v / 1e8).toLocaleString()}億円`);

export function newDeal(sim: CorpSim, k: DealKind, buyer: Ent, tgt: Ent, px: number, min: number, max: number, why: string, seller?: Ent): Deal {
  const st = sim.st;
  const d: Deal = { id: `K${st.nk++}`, k, buyer: buyer.id, tgt: tgt.id, ...(seller ? { seller: seller.id } : {}), px: r10(px), min: Math.round(min), max: Math.round(max), st: 'review', d0: sim.day, due: sim.day + 1, esc: 0, bor: 0, why, log: [] };
  st.deals.push(d);
  return d;
}
const log = (d: Deal, day: number, t: string) => { d.log.push({ d: day, t }); if (d.log.length > 20) d.log.shift(); };

/** 支払資金を拘束する（手元資金の余裕→足りない分は借入。借入の上限を超えるなら false） */
export function escrow(sim: CorpSim, d: Deal, total: number): boolean {
  const g = sim.g, b = entOf(sim.st, d.buyer)!;
  const f = fin(g, b);
  const spare = Math.max(0, f.cash - f.rev * 0.05);
  const need = Math.max(0, total - spare);
  const ebit = Math.max(1, f.rev * Math.max(0.02, f.m));
  if (need > 0 && (f.debt + need) / ebit > DEAL_TUNE.maxLev) return false;
  if (need > 0) { addDebt(g, b, need); addCash(g, b, need); d.bor += need; }
  addCash(g, b, -total);
  d.esc += total;
  return true;
}
/** 拘束を解く（使わなかった資金を戻し、そのための借入を返す） */
export function release(sim: CorpSim, d: Deal) {
  const g = sim.g, b = entOf(sim.st, d.buyer);
  if (b && d.esc > 0) {
    addCash(g, b, d.esc);
    const back = Math.min(d.bor, d.esc);
    addCash(g, b, -back); addDebt(g, b, -back);
    d.bor -= back;
  }
  d.esc = 0;
  if (d.pl) { const c = companyOf(g, entOf(sim.st, d.tgt)!); const h = c ? g.s.holdings[c.id] : undefined; if (h) h.reserved = Math.max(0, h.reserved - d.pl); d.pl = 0; }
}

// ===================== 審査（独占の禁止） =====================

/** 国×業種の売上シェアのHHI（グループごとに合算。上場会社と未上場の法人の両方） */
export function hhiOf(sim: CorpSim, cty: string, ind: string, merge?: [string, string]): { hhi: number; share: Map<string, number> } {
  const g = sim.g, c = sim.ctrl();
  const by = new Map<string, number>();
  let tot = 0;
  for (const e of sim.st.ents) {
    if (e.st !== 'active' || e.cty !== cty || e.ind !== ind) continue;
    const rev = Math.max(0, fin(g, e).rev);
    let r = rootOf(c, e.id);
    if (merge && (r === merge[1])) r = merge[0];
    by.set(r, (by.get(r) ?? 0) + rev); tot += rev;
  }
  let hhi = 0;
  const share = new Map<string, number>();
  for (const [k, v] of by) { const s = tot > 0 ? v / tot : 0; share.set(k, s); hhi += (s * 100) ** 2; }
  return { hhi, share };
}
/** 審査の判断（理由付き）。水平（同じ国・業種）はシェアと集中度、垂直（上流・下流）は供給遮断の恐れ */
export function review(sim: CorpSim, d: Deal): { v: 'ok' | 'cond' | 'no'; why: string } {
  const st = sim.st, c = sim.ctrl();
  const b = entOf(st, d.buyer)!, t = entOf(st, d.tgt)!;
  const rb = rootOf(c, b.id), rt = rootOf(c, t.id);
  // 買い手のグループが同じ国・業種に持つ会社
  const same = members(c, rb).map((m) => entOf(st, m.id)!).filter((e) => e && e.st === 'active' && e.cty === t.cty && e.ind === t.ind);
  if (same.length) {
    const before = hhiOf(sim, t.cty, t.ind);
    const after = hhiOf(sim, t.cty, t.ind, [rb, rt]);
    const delta = after.hhi - before.hhi;
    const sh = (after.share.get(rb) ?? 0) * 100;
    if (after.hhi > DEAL_TUNE.hhiBlock && delta > DEAL_TUNE.hhiDelta * 2) return { v: 'no', why: `統合後の${t.nm}の業界（${t.cty}）の集中度がHHI ${Math.round(after.hhi)}（増加${Math.round(delta)}）・シェア${sh.toFixed(0)}%になり、競争を大きく妨げるため` };
    if (after.hhi > DEAL_TUNE.hhiHigh && delta > DEAL_TUNE.hhiDelta) {
      // 条件：同じ業種の既存の子会社を1社手放す（手放せる会社が無ければ否決）
      const sellable = same.filter((e) => e.id !== rb && e.id !== d.buyer);
      if (!sellable.length) return { v: 'no', why: `集中度がHHI ${Math.round(after.hhi)}（増加${Math.round(delta)}）に上がり、問題を解消する事業の売却先もないため` };
      return { v: 'cond', why: `集中度がHHI ${Math.round(after.hhi)}に上がるため、同じ業種の${sellable[0].nm}の株式を売却することを条件に承認` };
    }
    return { v: 'ok', why: `統合後のHHIは${Math.round(after.hhi)}（増加${Math.round(delta)}）で、競争への影響は限定的` };
  }
  // 垂直：対象が買い手の取引先の大口の供給元で、他社にも供給している場合
  const dep = st.con.filter((x) => x.from === t.id && x.to !== b.id).length;
  const own = st.con.filter((x) => x.from === t.id && x.to === b.id).length;
  if (own && dep >= 3) return { v: 'cond', why: `${t.nm}は他社${dep}社にも供給しているため、既存の契約を期限まで同じ条件で続けることを条件に承認` };
  return { v: 'ok', why: '競合する事業の重なりが小さく、競争への影響は小さい' };
}

// ===================== 進行 =====================

/** 案件を公表する（拘束・ニュース・保有者への判断カード） */
export function publish(sim: CorpSim, d: Deal): boolean {
  const g = sim.g, st = sim.st;
  const b = entOf(st, d.buyer)!, t = entOf(st, d.tgt)!;
  const total = d.max * d.px;
  if (!escrow(sim, d, total)) { d.st = 'withdrawn'; d.res = '資金の手当てがつかず、公表前に見送り'; log(d, sim.day, d.res); return false; }
  d.st = 'public';
  const days = d.k === 'tob' ? DEAL_TUNE.tenderDays[0] + Math.floor(rnd(st) * (DEAL_TUNE.tenderDays[1] - DEAL_TUNE.tenderDays[0])) : 15;
  d.due = sim.day + days;
  const out = sharesOut(g, t);
  const c = companyOf(g, t);
  const prem = c ? d.px / c.price - 1 : 0;
  const before = sim.groupPct(b.id, t.id);
  d.rep = { before, after: before, paid: 0, buyerCash0: fin(g, b).cash + d.esc, buyerCash1: 0 };
  if (d.k === 'tob') {
    log(d, sim.day, `公開買付けを公表：1株${Math.round(d.px).toLocaleString()}円（プレミアム${(prem * 100).toFixed(0)}%）・下限${(d.min / out * 100).toFixed(1)}%・上限${(d.max / out * 100).toFixed(1)}%・期限${d.due}日`);
    if (c) c.pendingShock += Math.log(Math.max(0.5, (d.px * 0.97) / c.price)) * 0.85;
    sim.news(`${b.nm}が${t.nm}株の公開買付けを公表`, `買付価格は1株${Math.round(d.px).toLocaleString()}円（直前の株価に対するプレミアム${(prem * 100).toFixed(0)}%）。応募後の議決権が過半数になることが成立の条件で、上限は発行済株式の${(d.max / out * 100).toFixed(0)}%。上場は${d.max >= out * 0.95 ? '成立後に廃止する予定' : '維持する予定'}です。理由：${d.why}`, 2, 'neu', d, [b, t]);
    // 保有者への判断カード（応募／継続保有。期限切れは継続保有＝何もしない側）
    if (c && playerSh(g, t) > 0) sim.askTender(d, c);
  } else if (d.k === 'buy') {
    const s = d.seller ? entOf(st, d.seller) : undefined;
    log(d, sim.day, `${s ? s.nm + 'から' : ''}${t.nm}株を${yen(d.max * d.px)}で取得する契約を公表`);
    sim.news(`${b.nm}が${t.nm}を買収へ（${s ? s.nm + 'から取得' : '相対取引'}）`, `取得するのは発行済株式の${(d.max / out * 100).toFixed(0)}%で、総額${yen(d.max * d.px)}。理由：${d.why}。審査を経て決済します。`, 2, 'neu', d, [b, t]);
  }
  hist(b, sim.day, d.k === 'tob' ? `${t.nm}株の公開買付けを公表` : `${t.nm}の買収契約を公表`, d.id);
  return true;
}

/** 公開買付けの応募を集計する（流通株の応募率は価格の上乗せ幅で決まり、決済の乱数で少し揺れる） */
function tenderCount(sim: CorpSim, d: Deal) {
  const g = sim.g, st = sim.st, c = sim.ctrl();
  const t = entOf(st, d.tgt)!;
  // 締め切りで確定した応募があれば、それを使う（決済までの株価の動き・乱数で応募が変わらない）。保有が減った分だけ減らす
  if (d.tq) {
    const ents = d.tq.ents.map((x) => ({ o: x.o, sh: Math.min(x.sh, st.own[d.tgt]?.[x.o]?.sh ?? 0) })).filter((x) => x.sh > 0);
    return { floatT: Math.floor(floatSh(g, t) * d.tq.rate), ents, pl: d.pl ?? 0, rate: d.tq.rate };
  }
  const co = companyOf(g, t);
  const prem = co ? d.px / co.price - 1 : 0.2;
  const fl = floatSh(g, t) + (d.pl ?? 0) * 0; // 流通株（プレイヤーの応募は別に数える）
  const rate = Math.max(0, Math.min(0.97, 0.22 + prem * 1.7 + (rnd(st, 'ds') - 0.5) * 0.25));
  const floatT = Math.floor(fl * rate);
  // 法人の保有者（買い手のグループ以外）：上乗せが大きく、独立堅持でない法人は応募する
  const rb = rootOf(c, d.buyer);
  const ents: { o: string; sh: number }[] = [];
  for (const [o, h] of Object.entries(st.own[d.tgt] ?? {})) {
    if (rootOf(c, o) === rb) continue;
    const oe = entOf(st, o);
    if (!oe) continue;
    // 対象の親（支配株主）は、上乗せが20%以上なら応募して売る
    const okP = prem > (c.parent.get(d.tgt) === o ? 0.2 : 0.12) && oe.style !== 'indep';
    if (okP || hash01(`${d.id}:${o}`) < 0.2) ents.push({ o, sh: h.sh });
  }
  return { floatT, ents, pl: d.pl ?? 0, rate };
}

/** 毎日の進行 */
export function stepDeals(sim: CorpSim, day: number) {
  const st = sim.st;
  for (const d of st.deals) {
    if (day < d.due) continue;
    if (d.st === 'review') { publish(sim, d); continue; }
    if (d.st === 'public') { closeTender(sim, d); continue; }
    if (d.st === 'screen') { settle(sim, d); continue; }
    if (d.st === 'integrate') { integrate(sim, d); continue; }
  }
  const done = st.deals.filter((d) => ['done', 'withdrawn', 'lapsed', 'blocked', 'failed'].includes(d.st));
  if (done.length) {
    st.deals = st.deals.filter((d) => !done.includes(d));
    st.past.unshift(...done.reverse());
    if (st.past.length > 160) st.past.length = 160;
  }
}

function closeTender(sim: CorpSim, d: Deal) {
  const g = sim.g, st = sim.st;
  const b = entOf(st, d.buyer), t = entOf(st, d.tgt);
  if (!b || !t || b.st !== 'active' || t.st !== 'active') { release(sim, d); d.st = 'withdrawn'; d.res = '対象または買い手がなくなったため撤回'; log(d, sim.day, d.res); return; }
  if (d.k === 'tob') {
    const r = tenderCount(sim, d);
    d.tq = { rate: r.rate, ents: r.ents };
    const tot = r.floatT + r.ents.reduce((a, x) => a + x.sh, 0) + r.pl;
    d.got = tot;
    const out = sharesOut(g, t);
    log(d, sim.day, `応募の締め切り：応募${(tot / out * 100).toFixed(1)}%（流通株の応募率${(r.rate * 100).toFixed(0)}%）`);
    if (tot < d.min) {
      release(sim, d);
      d.st = 'lapsed'; st.stat.tobFail++;
      d.res = `応募が下限に届かず不成立（応募${(tot / out * 100).toFixed(1)}%・下限${(d.min / out * 100).toFixed(1)}%）`;
      log(d, sim.day, d.res);
      const co = companyOf(g, t); if (co) co.pendingShock -= 0.08;
      sim.news(`${b.nm}による${t.nm}株の公開買付けが不成立`, `${d.res}。拘束していた資金と応募株は返されます。`, 2, 'neg', d, [b, t]);
      hist(b, sim.day, `${t.nm}株の公開買付けが不成立`, d.id);
      sim.tenderResult(d, false);
      return;
    }
  }
  // 審査へ
  d.rev = review(sim, d);
  d.st = 'screen';
  d.due = sim.day + DEAL_TUNE.screenDays[0] + Math.floor(rnd(st) * (DEAL_TUNE.screenDays[1] - DEAL_TUNE.screenDays[0]));
  log(d, sim.day, `競争当局の審査に入りました（結果は${d.due}日ごろ）`);
}

function settle(sim: CorpSim, d: Deal) {
  const g = sim.g, st = sim.st;
  const b = entOf(st, d.buyer)!, t = entOf(st, d.tgt)!;
  const rv = d.rev ?? { v: 'ok', why: '' };
  if (rv.v === 'cond') {
    // 条件：同じ業種の子会社の株を市場（または他社）へ売る。売れなければ決済しない
    const done = sim.sellForCondition(d);
    if (!done) rv.v = 'no', rv.why = `${rv.why}。ただし条件を満たせなかった`;
    else st.stat.cond++;
  }
  if (rv.v === 'no') {
    release(sim, d);
    d.st = 'blocked'; st.stat.blocked++;
    d.res = `競争当局が否決：${rv.why}`;
    log(d, sim.day, d.res);
    sim.news(`${b.nm}による${t.nm}の買収、当局が認めず`, `${rv.why}。拘束していた資金と応募株は返されます。`, 2, 'neg', d, [b, t]);
    hist(b, sim.day, `${t.nm}の買収が否決`, d.id);
    sim.tenderResult(d, false);
    return;
  }
  const out = sharesOut(g, t);
  const before = sim.groupPct(b.id, t.id);
  let paid = 0, take = 0;
  if (d.k === 'tob') {
    const r = tenderCount(sim, d);
    const tot = Math.max(1, r.floatT + r.ents.reduce((a, x) => a + x.sh, 0) + r.pl);
    // 審査の間に応募株が減って下限を割ったら、決済しない（不成立）
    if (tot < d.min) {
      release(sim, d);
      d.st = 'lapsed'; st.stat.tobFail++;
      d.res = `審査の間に応募株が減り、下限に届かず不成立（応募${(tot / out * 100).toFixed(1)}%・下限${(d.min / out * 100).toFixed(1)}%）`;
      log(d, sim.day, d.res);
      sim.news(`${b.nm}による${t.nm}株の公開買付けが不成立`, `${d.res}。拘束していた資金と応募株は返されます。`, 2, 'neg', d, [b, t]);
      sim.tenderResult(d, false);
      return;
    }
    take = Math.min(tot, d.max, Math.floor(out - (st.own[t.id]?.[b.id]?.sh ?? 0)));
    const k = take / tot;   // 上限を超えた分は按分
    // 流通株：外部の株主へ支払い（ゲームの外へ出るお金）
    const fT = Math.floor(r.floatT * k);
    paid += fT * d.px;
    // 法人の保有者
    for (const x of r.ents) {
      const n = Math.floor(x.sh * k);
      if (n <= 0) continue;
      const oe = entOf(st, x.o)!;
      const err = moveShares(g, sim.ctrl(), x.o, t.id, -n, 0, sim.day);
      if (err) continue;
      addCash(g, oe, n * d.px); paid += n * d.px;
      hist(oe, sim.day, `${t.nm}株を${b.nm}の公開買付けに応募して売却`, d.id);
    }
    // プレイヤー
    if (r.pl > 0) { const n = Math.floor(r.pl * k); paid += sim.sellPlayer(d, t, n); }
    take = fT + r.ents.reduce((a, x) => a + Math.floor(x.sh * k), 0) + Math.floor(r.pl * k);
  } else {
    // 相対取引：売り手の法人から買う
    const s = d.seller ? entOf(st, d.seller) : undefined;
    if (!s) { release(sim, d); d.st = 'withdrawn'; d.res = '売り手がいなくなったため撤回'; return; }
    take = Math.min(d.max, st.own[t.id]?.[s.id]?.sh ?? 0);
    if (take <= 0 || moveShares(g, sim.ctrl(), s.id, t.id, -take, 0, sim.day)) { release(sim, d); d.st = 'withdrawn'; d.res = '売り手の株がなくなったため撤回'; return; }
    addCash(g, s, take * d.px); paid += take * d.px;
    hist(s, sim.day, `${t.nm}の株式を${b.nm}へ売却`, d.id);
    st.stat.sell++;
  }
  // 買い手へ株を移す
  const err = moveShares(g, sim.ctrl(), b.id, t.id, take, paid, sim.day);
  if (err) { // 起きないはずだが、起きたら返金して打ち切る
    release(sim, d); d.st = 'withdrawn'; d.res = `決済できず撤回（${err}）`; log(d, sim.day, d.res); return;
  }
  sim.dirty();
  // 使わなかった拘束資金を戻す
  d.esc -= paid;
  release(sim, d);
  const after = sim.groupPct(b.id, t.id);
  d.got = take;
  d.rep = { before, after, paid, buyerCash0: d.rep?.buyerCash0 ?? 0, buyerCash1: fin(g, b).cash };
  // のれん：取得価額−取得時の純資産×取得割合
  const na = fin(g, t).eq;
  const pct = take / Math.max(1, out);
  const gw = Math.max(0, paid - na * pct);
  t.acq = { d: sim.day, cost: (t.acq?.cost ?? 0) + paid, pct: (t.acq?.pct ?? 0) + pct, na, gw: (t.acq?.gw ?? 0) + gw, imp: t.acq?.imp ?? 0 };
  const ctrlNow = sim.ctrl().parent.get(t.id);
  const gained = ctrlNow && rootOf(sim.ctrl(), ctrlNow) === rootOf(sim.ctrl(), b.id);
  if (d.k === 'tob') { st.stat.tobOk++; } else st.stat.buy++;
  d.res = `決済：${t.nm}株を${(pct * 100).toFixed(1)}%取得（${yen(paid)}）。${b.nm}のグループの議決権は${(before * 100).toFixed(1)}%→${(after * 100).toFixed(1)}%${gained ? '。子会社になりました' : ''}${companyOf(g, t) ? '。上場は維持' : ''}`;
  log(d, sim.day, d.res);
  sim.news(`${b.nm}の議決権比率が${(after * 100).toFixed(0)}%に（${t.nm}）`, `${d.res}。${rv.v === 'cond' ? `当局の条件：${rv.why}。` : ''}のれん${yen(gw)}を計上しました。`, 2, 'pos', d, [b, t]);
  hist(b, sim.day, `${t.nm}を${gained ? '子会社化' : '一部取得'}（${(after * 100).toFixed(0)}%）`, d.id);
  hist(t, sim.day, `${b.nm}${gained ? 'の子会社に' : 'が筆頭株主に'}（${(after * 100).toFixed(0)}%）`, d.id);
  sim.tenderResult(d, true);
  // 全株を目指した案件：残りを既存の上場廃止の手続き（同じ価格での買い取り）へ
  const co = companyOf(g, t);
  if (co && d.max >= out * 0.95 && after >= 0.9 && !co.action) {
    co.action = { kind: 'tob', announceDay: sim.day, endDay: sim.day + 20, price: Math.round(d.px), acquirer: b.nm };
    log(d, sim.day, `残りの株を同じ価格で買い取る手続きを開始（${sim.day + 20}日に上場廃止）`);
  }
  // 統合へ
  d.st = 'integrate';
  d.due = sim.day + DEAL_TUNE.integDays[0] + Math.floor(rnd(st) * (DEAL_TUNE.integDays[1] - DEAL_TUNE.integDays[0]));
  const tf = fin(g, t);
  d.cost = tf.rev * DEAL_TUNE.integCost;
  d.syn = sim.synergy(b, t);
}

/** 統合：費用を払い、相乗効果が出るか（成否は決済の乱数で1回だけ）。失敗ならのれんを減損 */
function integrate(sim: CorpSim, d: Deal) {
  const g = sim.g, st = sim.st;
  const b = entOf(st, d.buyer), t = entOf(st, d.tgt);
  if (!b || !t || t.st !== 'active') { d.st = 'done'; return; }
  addCash(g, b, -(d.cost ?? 0));
  const okP = 0.7 + (b.style === t.style ? 0.08 : 0) + (b.ind === t.ind ? 0.08 : 0) - (sim.groupSize(b.id) > 12 ? 0.06 : 0);
  const good = rnd(st, 'ds') < okP;
  const co = companyOf(g, t);
  if (good) {
    const syn = Math.min(DEAL_TUNE.synMax, d.syn ?? 0.01);
    if (co) co.margin += syn; else if (t.p) t.p.m += syn;
    d.st = 'done';
    d.res = `${d.res ?? ''}／統合完了：調達・販路の統合で利益率が約${(syn * 100).toFixed(1)}ポイント改善（統合費用${yen(d.cost ?? 0)}）`;
    log(d, sim.day, '統合が完了し、相乗効果が出始めました');
    sim.news(`${b.nm}：${t.nm}の統合が完了`, `調達費の削減と販路の統合で、${t.nm}の利益率は約${(syn * 100).toFixed(1)}ポイント改善の見込み。統合費用は${yen(d.cost ?? 0)}でした。`, 1, 'pos', d, [b, t]);
  } else {
    if (co) co.margin -= 0.01; else if (t.p) t.p.m -= 0.01;
    const imp = (t.acq?.gw ?? 0) * (0.3 + rnd(st, 'ds') * 0.3);
    if (t.acq) t.acq.imp += imp;
    const be = companyOf(g, b);
    if (be) { be.equity = (be.equity ?? 0) - imp; be.pendingShock -= Math.min(0.08, imp / Math.max(1, be.price * be.shares)); } else if (b.p) b.p.eq -= imp;
    d.st = 'failed'; st.stat.integFail++;
    d.res = `${d.res ?? ''}／統合がうまく進まず、のれん${yen(imp)}を減損`;
    log(d, sim.day, '統合の遅れで、のれんの一部を減損しました');
    sim.news(`${b.nm}：${t.nm}の統合が難航、のれんを減損`, `システム統合と人材の流出で計画が遅れ、${yen(imp)}を特別損失に計上します（現金は動きません）。`, 2, 'neg', d, [b, t]);
    hist(b, sim.day, `${t.nm}ののれんを減損`, d.id);
  }
}

/** 対抗提案：公表中の公開買付けに、別のNPCがより高い価格で提案する（買い手の候補は公開情報だけで選ぶ） */
export function counterBid(sim: CorpSim, d: Deal, rival: Ent): Deal | null {
  const st = sim.st, g = sim.g;
  const t = entOf(st, d.tgt)!;
  const px = d.px * (1.08 + rnd(st) * 0.08);
  const nd = newDeal(sim, 'tob', rival, t, px, d.min, d.max, `${t.nm}の争奪：${rival.nm}が${entOf(st, d.buyer)?.nm}より高い価格で対抗`);
  nd.vs = d.id; d.vs = nd.id;
  if (!publish(sim, nd)) return null;
  st.stat.counter++;
  // 先行の買い手の反応：引き上げるか撤回するか（借入の余力と、価格の上がり幅で決める）
  const b = entOf(st, d.buyer)!;
  const add = (nd.px * 1.03 - d.px) * d.max;
  const canRaise = nd.px / Math.max(1, d.px) < 1.12 && b.risk > 0.45 && escrow(sim, d, add);
  if (canRaise) {
    d.px = r10(nd.px * 1.03);
    log(d, sim.day, `対抗提案を受けて買付価格を${Math.round(d.px).toLocaleString()}円に引き上げ`);
    sim.news(`${b.nm}が${t.nm}株の買付価格を引き上げ`, `${rival.nm}の対抗提案（${Math.round(nd.px).toLocaleString()}円）を上回る${Math.round(d.px).toLocaleString()}円に。`, 2, 'neu', d, [b, t]);
    // 対抗側は追わずに撤回（拘束を解く）
    release(sim, nd); nd.st = 'withdrawn'; nd.res = `${b.nm}の引き上げを受けて撤回`; log(nd, sim.day, nd.res); st.stat.withdrawn++;
    sim.news(`${rival.nm}が${t.nm}株の対抗提案を撤回`, `${b.nm}の引き上げを受け、価格をさらに上げることは見送りました。拘束していた資金は戻ります。`, 1, 'neu', nd, [rival, t]);
    sim.tenderResult(nd, false);
  } else {
    release(sim, d); d.st = 'withdrawn'; d.res = `${rival.nm}の対抗提案を受けて撤回`; log(d, sim.day, d.res); st.stat.withdrawn++;
    sim.news(`${b.nm}が${t.nm}株の公開買付けを撤回`, `${rival.nm}の対抗提案（${Math.round(nd.px).toLocaleString()}円）を受け、価格の引き上げは見送りました。拘束していた資金は戻ります。`, 2, 'neu', d, [b, t]);
    hist(b, sim.day, `${t.nm}株の公開買付けを撤回`, d.id);
    sim.tenderResult(d, false);
  }
  void g; void YEAR;
  return nd;
}
