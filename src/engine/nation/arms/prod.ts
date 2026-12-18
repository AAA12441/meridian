// 国家運営モード：兵器の生産・配備・修理・損耗・売却と、毎月の維持（v37）。プレイヤーとAI国家は同じ規則・同じ制約
// お金の流れ：防衛予算（毎月の決算で歳出に計上済み）の半分が「装備の維持と調達」の枠。維持費を引いた残りが調達の繰越（arm.fund）になる。
//   繰越から払う分は国庫を動かさない（すでに歳出に入っている）。繰越で足りない分を国庫から払うときは core.pay（決算 fin と照合）。
//   無償の生産・負の在庫を作らない：作業は払えた額だけ進み、数は必ず 0 以上・配備＋修理中 ≤ 保有
import { FAC_OF, RES, RESEARCH } from '../content';
import { N, alive, atWar, clamp, earn, hist, news, op, pay, sanctioned, treaty, warsOf } from '../core';
import { NATION_ARMS, ROLES, isCombat, leadMonths, unitCost, unitUpkeep, upgradeRoom, type ArmModel, type Dom, type RoleId } from './catalog';
import { armOf, coastal, equipFrom, forceView, fvOf, syncEquip, theaterW, touchArms, type Theater } from './force';
import { UPKEEP_SHARE } from './init';
import type { ArmHold, ArmOrder, Nation, NationState } from '../types';

export interface ARes { ok: boolean; msg: string; why?: string[] }
const ok = (msg: string): ARes => ({ ok: true, msg });
const no = (msg: string, why?: string[]): ARes => ({ ok: false, msg, why });
export const reserveOf = (h: ArmHold) => Math.max(0, h.n - h.dep - h.rep);
const hold = (n: Nation, id: string): ArmHold => (n.arm!.inv[id] ??= { n: 0, dep: 0, rep: 0, src: 'b' });

// ───── 研究：国内で生産できる世代の上限
const resDone = (n: Nation, id: string) => (n.res[id] ?? 0) >= 1;
export function genCap(n: Nation, d: Dom): number {
  let lv = clamp(1 + Math.floor(n.tech / 22), 1, 4);
  for (const r of RESEARCH) if (r.mil?.d === d && resDone(n, r.id)) lv++;
  return Math.min(5, lv);
}
export const milBonus = (n: Nation, k: 'fac' | 'rdy' | 'intel') => RESEARCH.reduce((a, r) => a + (r.mil?.[k] && resDone(n, r.id) ? r.mil[k]! : 0), 0);

export type Source = { kind: 'dom' } | { kind: 'imp'; from: string } | { kind: 'no'; why: string };
/** 調達の方法：国内生産（自国の収録候補・一般装備・自国の設計で、世代が上限以内）か、輸入（その機種を収録候補に持ち、関係が悪くない国から） */
export function sourceOf(s: NationState, n: Nation, m: ArmModel): Source {
  if (m.id.startsWith('u_')) return { kind: 'no', why: '型式未詳の装備は新しく調達できません' };
  const own = m.generic || m.by === n.id || !!NATION_ARMS[n.id]?.all.includes(m.id);
  if (m.base && m.by !== n.id) return { kind: 'no', why: 'ほかの国の独自設計です' };
  if (m.base && s.des?.[m.id]?.st !== 'ready') return { kind: 'no', why: '試作・評価が終わっていません' };
  if (own) {
    if (m.gen <= genCap(n, m.dom)) return { kind: 'dom' };
    if (m.generic || m.base) return { kind: 'no', why: `この世代を作る技術がありません（${DOMR[m.dom]}の研究が必要）` };
  }
  if (m.base) return { kind: 'no', why: '設計した国だけが生産できます' };
  // 輸入：相手はその機種を収録候補に持つ国。制裁・交戦・評価の低さで断られる。最新世代は同盟・防衛条約の相手だけ
  let best = '', bv = -1e9, why = own ? `国内では作れません（${DOMR[m.dom]}の研究が必要）。売ってくれる国もありません` : '売ってくれる国がありません';
  for (const o of alive(s)) {
    if (o.id === n.id || !NATION_ARMS[o.id]?.all.includes(m.id)) continue;
    if (atWar(s, n.id, o.id)) { why = '持っている国と交戦中です'; continue; }
    if (sanctioned(s, o.id, n.id)) { why = '持っている国から制裁を受けています'; continue; }
    const v = op(s, o.id, n.id);
    if (v < -10) { why = '持っている国からの評価が低く、売ってもらえません'; continue; }
    if (m.gen >= 5 && !treaty(s, n.id, o.id, 'alliance') && !treaty(s, n.id, o.id, 'defense')) { why = '最新世代は、同盟・防衛条約の相手にしか売ってもらえません'; continue; }
    if (v > bv) { bv = v; best = o.id; }
  }
  return best ? { kind: 'imp', from: best } : { kind: 'no', why };
}
const DOMR: Record<Dom, string> = { inf: '歩兵装備', land: '車両・火砲', air: '航空', sea: '艦艇' };
export const IMPORT_MARKUP = 1.3, IMPORT_WAIT = 3, REFIT_COST = 0.15, SELL_RATE = 0.2, REPAIR_COST = 0.2;
export const priceOf = (m: ArmModel, src: Source) => unitCost(m) * (src.kind === 'imp' ? IMPORT_MARKUP : 1);

/** 生産能力（円／月。領域ごと）。経済の規模・技術・工場・動員・研究から */
export function capacity(n: Nation, d: Dom): number {
  const fac = n.built[FAC_OF[d]] ?? 0;
  return (n.gdp * 0.0012 / 12) * (0.4 + n.tech / 80) * (1 + 0.6 * fac) * (1 + 0.25 * n.mob) * (1 + milBonus(n, 'fac'));
}
/** 今月の枠：維持に必要な額・維持に回せる額・調達の繰越に入る額 */
export function budgetOf(s: NationState | null, n: Nation) {
  const defM = (n.bud.defense * n.gdp) / 12, env = defM * UPKEEP_SHARE;
  const need = forceView(s, n).upNeed / 12;
  const r = need > 0 ? Math.min(1, env / need) : 1;
  return { defM, env, need, r, add: clamp(env - need, 0, defM * 0.25), cap: defM * 18 };
}

// ───── 発注
export interface OrderOpts { cont?: boolean; repl?: string; pri?: number }
export function orderCheck(s: NationState, n: Nation, id: string, qty: number): { ok: boolean; why: string; src: Source; total: number; lead: number; upkeepM: number } {
  const m = armOf(s, id);
  const bad = (why: string) => ({ ok: false, why, src: { kind: 'no', why } as Source, total: 0, lead: 0, upkeepM: 0 });
  if (!m) return bad('その機種はありません');
  if (!(qty >= 1) || !Number.isFinite(qty)) return bad('数を1以上で入れてください');
  if (NATION_ARMS[n.id]?.guard && isCombat(m)) return bad('この国は常備軍を持たない方針のため、戦闘用の装備は調達できません');
  if (m.dom === 'sea' && !coastal(n.id) && ROLES[m.role].id !== 'pat') return bad('海に面していないため、艦艇は運用できません');
  const src = sourceOf(s, n, m);
  if (src.kind === 'no') return { ok: false, why: src.why, src, total: 0, lead: 0, upkeepM: 0 };
  return { ok: true, why: '', src, total: priceOf(m, src) * qty, lead: leadMonths(m) + (src.kind === 'imp' ? IMPORT_WAIT : 0), upkeepM: (unitUpkeep(m) * qty) / 12 };
}
export function placeOrder(s: NationState, n: Nation, id: string, qty: number, o: OrderOpts = {}): ARes {
  const a = n.arm!;
  qty = Math.floor(qty);
  const c = orderCheck(s, n, id, qty);
  if (!c.ok) return no(c.why);
  if (a.orders.length >= 24) return no('発注は24件までです。終わったものを待つか、取り消してください');
  if (o.repl && !a.inv[o.repl]) return no('置き換える機種を保有していません');
  const m = armOf(s, id)!;
  a.orders.push({ id: ++s.ids, m: id, qty, done: 0, prog: 0, wait: c.lead, pri: o.pri ?? a.orders.length + 1, cont: !!o.cont, imp: c.src.kind === 'imp' ? c.src.from : undefined, pause: false, why: '', start: s.m, repl: o.repl, paid: 0 });
  if (n.id === s.player) hist(s, `${m.name}を${qty}${ROLES[m.role].unit}発注（${c.src.kind === 'imp' ? `${N(s, c.src.from).name}から輸入` : '国内生産'}・準備${c.lead}か月）`, 'arms', id);
  return ok(`${m.name}を${qty}${ROLES[m.role].unit}発注しました（準備に${c.lead}か月）`);
}
/** 改修：保有する機種の任務点を1段階上げる（+3）。費用は調達費の15%×保有数。改修中は稼働が2割下がる */
export function placeRefit(s: NationState, n: Nation, id: string): ARes {
  const a = n.arm!, h = a.inv[id], m = armOf(s, id);
  if (!m || !h || h.n <= 0) return no('保有していません');
  if ((h.up ?? 0) >= upgradeRoom(m)) return no('この機種はこれ以上改修できません');
  if (a.orders.some((x) => x.kind === 'up' && x.m === id)) return no('すでに改修中です');
  const months = Math.max(3, Math.round(leadMonths(m) * 0.6));
  a.orders.push({ id: ++s.ids, m: id, qty: h.n, done: 0, prog: 0, wait: 0, pri: a.orders.length + 1, cont: false, pause: false, why: '', start: s.m, kind: 'up', paid: 0 });
  h.ref = months;
  touchArms(n);
  if (n.id === s.player) hist(s, `${m.name}の改修を開始（${h.n}${ROLES[m.role].unit}・約${months}か月）`, 'arms', id);
  return ok(`${m.name}の改修を始めました（費用 合計で調達費の${REFIT_COST * 100}%・改修中は稼働が2割下がります）`);
}
export function cancelOrder(s: NationState, n: Nation, oid: number): ARes {
  const a = n.arm!, i = a.orders.findIndex((x) => x.id === oid);
  if (i < 0) return no('その発注はありません');
  const o = a.orders[i], m = armOf(s, o.m)!;
  // 中止：完成した分は残る。作りかけの作業（まだ1単位に届かない分）は戻らない
  a.orders.splice(i, 1);
  if (o.kind === 'up') { const h = a.inv[o.m]; if (h) h.ref = 0; touchArms(n); }
  if (n.id === s.player) hist(s, `${m.name}の${o.kind === 'up' ? '改修' : '発注'}を中止（完成 ${o.done}／${o.qty}）`, 'arms', o.m);
  return ok('中止しました。完成した分は残り、作りかけの分の費用は戻りません');
}
/** 中止したときに失う額（確定の前に見せる） */
export const cancelLoss = (s: NationState, o: ArmOrder) => { const m = armOf(s, o.m); if (!m) return 0; return o.kind === 'up' ? o.prog : Math.max(0, o.prog - o.done * unitCost(m) * (o.imp ? IMPORT_MARKUP : 1)); };

// ───── 配備・売却・廃棄
/** 動かせる人員の残り。歩兵装備は「持たせる人数」が兵の数まで、車両・航空・艦艇は兵の半分までを乗員・整備に回せる（ゲームの単純化） */
export const CREW_SHARE = 0.5;
export function crewFree(s: NationState, n: Nation, d?: Dom) {
  const men = n.mil.active + n.mil.reserve * [0, 0.4, 0.9][n.mob], fv = fvOf(s, n);
  return d === 'inf' ? men - fv.crewInf : men * CREW_SHARE - fv.crew;
}
export function setDeployed(s: NationState, n: Nation, id: string, dep: number): ARes {
  const h = n.arm!.inv[id], m = armOf(s, id);
  if (!h || !m) return no('保有していません');
  dep = clamp(Math.floor(dep), 0, h.n - h.rep);
  const add = dep - h.dep;
  if (add > 0 && isCombat(m)) {
    const free = crewFree(s, n, m.dom), need = add * ROLES[m.role].crew;
    if (need > free) { const can = Math.max(0, Math.floor(free / ROLES[m.role].crew)); if (can <= 0) return no('動かす人員が足りません（動員するか、ほかの装備を予備に回してください）'); dep = h.dep + can; }
  }
  h.dep = dep;
  touchArms(n); syncEquip(s, n);
  return ok(`${m.name}：配備 ${h.dep}・予備 ${reserveOf(h)}`);
}
export function scrap(s: NationState, n: Nation, id: string, qty: number, sell: boolean): ARes {
  const h = n.arm!.inv[id], m = armOf(s, id);
  if (!h || !m) return no('保有していません');
  qty = Math.floor(qty);
  if (!(qty >= 1)) return no('数を入れてください');
  if (qty > reserveOf(h)) return no(`予備にある分（${reserveOf(h)}）だけ${sell ? '売却' : '廃棄'}できます。先に配備から外してください`);
  h.n -= qty;
  if (h.n <= 0 && !h.rep) delete n.arm!.inv[id];
  let got = 0;
  if (sell) { got = unitCost(m) * SELL_RATE * qty; earn(n, got, 'armsale'); }
  touchArms(n); syncEquip(s, n);
  if (n.id === s.player) hist(s, `${m.name}を${qty}${ROLES[m.role].unit}${sell ? '売却' : '廃棄'}`, 'arms', id);
  return ok(sell ? `${m.name}を${qty}${ROLES[m.role].unit}売却しました` : `${m.name}を${qty}${ROLES[m.role].unit}廃棄しました`);
}

// ───── 毎月：維持・整備の水準・調達の繰越・修理・生産・配備（sim.ts の ②「研究・建設」の段階で呼ぶ）
export function armsMonth(s: NationState, n: Nation) {
  const a = n.arm;
  if (!a) return;
  const b = budgetOf(s, n);
  const tgt = clamp(0.35 + 0.65 * b.r + 0.05 * (n.built.maint ?? 0) + milBonus(n, 'rdy'), 0.3, 1);
  a.rdy += (tgt - a.rdy) * 0.15;
  // 戦時は戦費（別に計上済み）の一部が調達に回る
  let add = b.add;
  const ws = warsOf(s, n.id);
  if (ws.length) add += (n.gdp / 12) * 0.006 * (1 + n.mob);
  a.fund = Math.min(b.cap, a.fund + add);
  let spent = 0;
  const payFor = (amt: number): number => {
    let got = Math.min(amt, a.fund);
    a.fund -= got;
    if (got < amt && a.tre && n.treasury > 0) { const x = Math.min(amt - got, n.treasury); pay(n, x, 'arms'); got += x; }
    spent += got;
    return got;
  };
  // 修理：修理中の15%（最低1）が戻る。費用は調達費の20%
  for (const id in a.inv) {
    const h = a.inv[id];
    if (h.ref) { h.ref--; }
    if (h.rep <= 0) continue;
    const m = armOf(s, id)!;
    const want = Math.min(h.rep, Math.max(1, Math.ceil(h.rep * 0.15 * a.rdy))), unit = unitCost(m) * REPAIR_COST;
    const k = Math.min(want, Math.floor(payFor(unit * want) / unit + 1e-9));
    h.rep -= k;
    if (a.auto.dep) h.dep = Math.min(h.n - h.rep, h.dep + k);
  }
  // 生産：優先度の順に、領域の生産能力と払える額の範囲で進む
  const capLeft: Record<Dom, number> = { inf: capacity(n, 'inf'), land: capacity(n, 'land'), air: capacity(n, 'air'), sea: capacity(n, 'sea') };
  a.orders.sort((x, y) => x.pri - y.pri || x.id - y.id);
  for (const o of a.orders) {
    const m = armOf(s, o.m);
    if (!m) { o.why = '定義がありません'; continue; }
    if (o.pause) { o.why = '一時停止中'; continue; }
    if (o.kind === 'up') {
      const h = a.inv[o.m];
      if (!h || h.n <= 0) { o.done = o.qty; continue; }
      const total = unitCost(m) * REFIT_COST * o.qty;
      const got = payFor(Math.min(total - o.prog, total / Math.max(3, Math.round(leadMonths(m) * 0.6))));
      o.prog += got; o.paid += got;
      o.why = got <= 0 ? '資金が足りません' : '';
      if (o.prog >= total - 1) { o.done = o.qty; h.up = (h.up ?? 0) + 1; h.ref = 0; if (n.id === s.player) { news(s, `${m.name}の改修が完了（任務 +3）`, 'war', 2, n.id); hist(s, `${m.name}の改修が完了`, 'arms', o.m); } }
      else if ((h.ref ?? 0) <= 0) h.ref = 1;
      continue;
    }
    if (o.wait > 0) { o.wait--; o.why = `生産の準備中（あと${o.wait + 1}か月）`; continue; }
    const price = unitCost(m) * (o.imp ? IMPORT_MARKUP : 1), left = price * o.qty - o.prog;
    let room = left;
    if (o.imp) {
      const seller = N(s, o.imp);
      if (!seller.alive || atWar(s, n.id, o.imp) || sanctioned(s, o.imp, n.id)) { o.why = '輸入元との関係が悪化し、引き渡しが止まっています'; continue; }
      room = Math.min(room, price * Math.max(1, Math.ceil(o.qty / 6)));
    } else {
      if (m.gen > genCap(n, m.dom) && !m.generic) { o.why = '前提の技術がありません'; continue; }
      room = Math.min(room, capLeft[m.dom]);
      if (room <= 0) { o.why = '工場の能力がほかの発注で埋まっています'; continue; }
    }
    const got = payFor(room);
    if (!o.imp) capLeft[m.dom] -= got;
    o.prog += got; o.paid += got;
    o.why = got < room * 0.999 ? (got <= 0 ? '資金が足りません（調達の繰越が空です）' : '資金が足りず、進みが遅れています') : room < left && !o.imp ? '工場の能力いっぱいで生産中' : '';
    const made = Math.min(o.qty, Math.floor(o.prog / price + 1e-9)) - o.done;
    if (made > 0) {
      o.done += made;
      const h = hold(n, o.m);
      h.n += made;
      if (a.auto.dep || o.repl) deployNew(s, n, o, h, made);
      if (n.id === s.player) news(s, `${m.name}が${made}${ROLES[m.role].unit}完成（${o.done}／${o.qty}）`, 'war', 1, n.id);
    }
  }
  // 完了：継続生産は同じ数でもう一度（準備なし）
  const next: ArmOrder[] = [];
  for (const o of a.orders) {
    if (o.done < o.qty) { next.push(o); continue; }
    const m = armOf(s, o.m);
    if (n.id === s.player && m && o.kind !== 'up') { news(s, `${m.name}の発注分（${o.qty}${ROLES[m.role].unit}）がそろった`, 'war', 2, n.id); hist(s, `${m.name} ${o.qty}${ROLES[m.role].unit}の調達が完了`, 'arms', o.m); }
    if (o.cont && o.kind !== 'up') next.push({ ...o, id: ++s.ids, done: 0, prog: 0, wait: 0, start: s.m, why: '', paid: 0 });
  }
  a.orders = next;
  a.last = { up: Math.min(b.env, b.need), need: b.need, add, spent, cap: b.cap };
  touchArms(n);
  syncEquip(s, n);
}
function deployNew(s: NationState, n: Nation, o: ArmOrder, h: ArmHold, made: number) {
  const m = armOf(s, o.m)!;
  let can = made;
  if (isCombat(m)) {
    // 置き換え：旧機種を同じ数だけ予備に回して人員を空ける
    if (o.repl) { const old = n.arm!.inv[o.repl]; if (old) old.dep = Math.max(0, old.dep - made); touchArms(n); }
    can = Math.min(made, Math.max(0, Math.floor(crewFree(s, n, m.dom) / ROLES[m.role].crew)));
  }
  h.dep = Math.min(h.n - h.rep, h.dep + can);
}

// ───── 戦闘の損耗（war.ts から。frac＝その月に失う配備の割合、th＝戦域）
/** 損耗を機種へ配る。防護が高いほど少ない。失った分の4割は修理中に回る。端数は機種ごとに持ち越す（乱数を使わない）。戻り値＝機種別の損耗 */
export function applyLosses(s: NationState, n: Nation, frac: number, th: Theater): Record<string, number> {
  const a = n.arm, out: Record<string, number> = {};
  if (!a || !(frac > 0)) return out;
  const w = theaterW(th, coastal(n.id)), wmax = Math.max(w.inf, w.land, w.air, w.sea);
  for (const id in a.inv) {
    const h = a.inv[id], m = armOf(s, id);
    if (!m || h.dep <= 0 || !isCombat(m) || w[m.dom] <= 0) continue;
    const exact = h.dep * frac * (w[m.dom] / wmax) * (1.4 - m.prot / 100);
    h.c = Math.round(((h.c ?? 0) + exact) * 1000) / 1000;
    const k = Math.min(h.dep, Math.floor(h.c));
    if (k <= 0) continue;
    h.c = Math.round((h.c - k) * 1000) / 1000;
    h.cr = Math.round(((h.cr ?? 0) + k * 0.4) * 1000) / 1000;
    const fix = Math.floor(h.cr);
    h.cr = Math.round((h.cr - fix) * 1000) / 1000;
    h.dep -= k; h.rep += fix; h.n -= k - fix;
    out[id] = k - fix;
    a.lost[id] = (a.lost[id] ?? 0) + (k - fix);
    // 補充：予備があれば前線へ（自動の配備と補充）
    if (a.auto.dep) { const r = Math.min(reserveOf(h), k); h.dep += r; }
  }
  touchArms(n);
  return out;
}

// ───── 自動の調達（AI国家と、調達を委任したプレイヤー）：いちばん弱い領域に、払える範囲で効きの良い機種を発注する
const AUTO_ROLES: Record<Dom, RoleId[]> = { inf: ['inf'], land: ['tank', 'art', 'ifv', 'mob'], air: ['ftr', 'cas', 'hel'], sea: ['esc', 'aaw', 'sub'] };
export function autoProcure(s: NationState, n: Nation) {
  const a = n.arm;
  if (!a || NATION_ARMS[n.id]?.guard || n.mil.active < 500) return;
  const b = budgetOf(s, n);
  // 維持費が枠を超えている：価値の低い配備を予備へ回す（維持費が35%になる）。余った予備は廃棄する
  if (b.r < 0.8) {
    let worst = '', wv = 1e18;
    for (const id in a.inv) { const h = a.inv[id], m = armOf(s, id); if (!m || h.dep <= 0 || !isCombat(m)) continue; const v = (m.mis * ROLES[m.role].pw * ROLES[m.role].cost) / unitUpkeep(m) / ROLES[m.role].cost; if (v < wv) { wv = v; worst = id; } }
    if (worst) { const h = a.inv[worst]; h.dep -= Math.max(1, Math.floor(h.dep * 0.08)); touchArms(n); }
    return;
  }
  if (a.orders.filter((o) => o.kind !== 'up').length >= 2) return;
  const fv = fvOf(s, n), sea = coastal(n.id);
  const doms = (['inf', 'land', 'air', 'sea'] as Dom[]).filter((d) => d !== 'sea' || sea).sort((x, y) => fv.dom[x].idx - fv.dom[y].idx);
  for (const d of doms) {
    if (fv.dom[d].idx > 88 || a.orders.some((o) => armOf(s, o.m)?.dom === d && o.kind !== 'up')) continue;
    let best: ArmModel | null = null, bv = 0, bsrc: Source | null = null;
    const cands = new Set<string>([...(NATION_ARMS[n.id]?.all ?? []), ...Object.keys(a.inv)]);
    for (const id of cands) {
      const m = armOf(s, id);
      if (!m || m.dom !== d || !AUTO_ROLES[d].includes(m.role) || id.startsWith('u_')) continue;
      const src = sourceOf(s, n, m);
      if (src.kind === 'no') continue;
      const price = priceOf(m, src);
      if (price > a.fund + b.add * 18) continue;
      // 10年使うときの費用あたりの戦力点（稼働を入れる）
      const v = ((m.mis / 100) * (m.avail / 100) * ROLES[m.role].pw) / (price + unitUpkeep(m) * 10);
      if (v > bv) { bv = v; best = m; bsrc = src; }
    }
    if (!best || !bsrc) continue;
    const price = priceOf(best, bsrc);
    // 維持できる範囲：増える維持費が、枠の余りの6割まで
    const room = Math.max(0, (b.env - b.need) * 0.6);
    const qty = Math.floor(Math.min((a.fund + b.add * 12) / price, room > 0 ? (room * 12) / unitUpkeep(best) : 0, d === 'sea' ? 4 : d === 'air' ? 24 : 200));
    if (qty >= 1) { placeOrder(s, n, best.id, qty); return; }
  }
}
/** AI国家の軍事研究（同じ2枠・同じ進み方。空きがあれば、弱い領域の研究を始める） */
export function autoMilResearch(s: NationState, n: Nation) {
  if (Object.values(n.res).filter((v) => v < 1).length >= 2 || n.bud.defense < 0.012) return;
  const fv = fvOf(s, n);
  const pick = RESEARCH.filter((r) => r.mil && n.res[r.id] === undefined && (!r.need || resDone(n, r.need)) && (!r.mil.d || (r.mil.d !== 'sea' || coastal(n.id))))
    .sort((x, y) => (x.mil!.d ? fv.dom[x.mil!.d].idx : 60) - (y.mil!.d ? fv.dom[y.mil!.d].idx : 60))[0];
  if (pick && RES[pick.id]) n.res[pick.id] = 0.0001;
}

// ───── 比較（状態は変えない）
export interface CompareRow { id: string; name: string; src: Source; unit: number; lead: number; n12: number; nBudget: number; upkeepM: number; oper: number; d: Record<Theater, number>; reasons: string[] }
/** 同じ予算・12か月の生産期間で比べる：調達できる数、配備後の月額の負担、いまの備蓄で動かせる割合、戦域別の装備の指数の変化（実際の計算） */
export function compare(s: NationState, n: Nation, ids: string[], budget: number, reasons: (m: ArmModel) => string[]): CompareRow[] {
  const base: Record<Theater, number> = { gen: equipFrom(forceView(s, n), n.id, 'gen'), land: equipFrom(forceView(s, n), n.id, 'land'), sea: equipFrom(forceView(s, n), n.id, 'sea') };
  return ids.map((id) => armOf(s, id)).filter((m): m is ArmModel => !!m).map((m) => {
    const src = sourceOf(s, n, m), unit = priceOf(m, src);
    const lead = leadMonths(m) + (src.kind === 'imp' ? IMPORT_WAIT : 0);
    const byMoney = Math.floor(budget / unit);
    const byCap = src.kind === 'imp' ? Math.max(1, Math.ceil(byMoney / 6)) * Math.max(0, 12 - lead) : Math.floor((capacity(n, m.dom) * Math.max(0, 12 - lead)) / unit);
    const n12 = Math.max(0, Math.min(byMoney, byCap));
    // 仮に配備したときの指数（複製で計算。元の状態は変えない）
    const clone: Nation = { ...n, arm: { ...n.arm!, inv: { ...n.arm!.inv, [m.id]: { ...(n.arm!.inv[m.id] ?? { n: 0, dep: 0, rep: 0 }), n: (n.arm!.inv[m.id]?.n ?? 0) + byMoney, dep: (n.arm!.inv[m.id]?.dep ?? 0) + byMoney } } } };
    const fv = forceView(s, clone);
    const av = (m.avail / 100) * n.arm!.rdy * (m.fuel > 0 ? clamp(0.4 + n.stock.fuel / 2, 0.4, 1) : 1);
    return { id: m.id, name: m.name, src, unit, lead, n12, nBudget: byMoney, upkeepM: (unitUpkeep(m) * byMoney) / 12, oper: av, d: { gen: equipFrom(fv, n.id, 'gen') - base.gen, land: equipFrom(fv, n.id, 'land') - base.land, sea: equipFrom(fv, n.id, 'sea') - base.sea }, reasons: reasons(m) };
  });
}
/** 更新の候補：配備中の機種より任務点が高く、いま調達できる同じ役割の機種（費用あたりの効きの順に3件まで） */
export function upgradeIdeas(s: NationState, n: Nation): { from: string; to: string; gain: number; unit: number; src: Source }[] {
  const a = n.arm!, out: { from: string; to: string; gain: number; unit: number; src: Source; v: number }[] = [];
  const cands = [...new Set([...(NATION_ARMS[n.id]?.all ?? []), ...Object.keys(s.des ?? {}).filter((d) => s.des![d].by === n.id)])].map((id) => armOf(s, id)!).filter(Boolean);
  for (const id in a.inv) {
    const h = a.inv[id], cur = armOf(s, id);
    if (!cur || h.dep <= 0 || !isCombat(cur)) continue;
    let best: ArmModel | null = null, bs: Source | null = null;
    for (const m of cands) { if (m.role !== cur.role || m.mis <= cur.mis + 3) continue; const src = sourceOf(s, n, m); if (src.kind === 'no') continue; if (!best || m.mis / priceOf(m, src) > best.mis / priceOf(best, bs!)) { best = m; bs = src; } }
    if (best && bs) out.push({ from: id, to: best.id, gain: best.mis - cur.mis, unit: priceOf(best, bs), src: bs, v: (best.mis - cur.mis) * h.dep * ROLES[cur.role].pw });
  }
  return out.sort((x, y) => y.v - x.v).slice(0, 3);
}
