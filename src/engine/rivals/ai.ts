// ライバルの意思決定。性格・スタイル・能力で、同じ市場の情報から違う行動をとる。
// ・投資判断（人ごとの間隔：3〜15日。日は人ごとにずらす）：損切り・利益確定・入れ替え・買い増し・現金比率の調整
// ・毎月：給与・生活費・利息と返済・預金と債券の利息・配当・家賃・事業の損益
// ・大型の判断（60日ごと・人ごとにずらす）：不動産・起業・事業の拡大・上場・買収・ベンチャー出資・借入
// 将来の値動き・未発表の情報は使わない。能力が高くても、市場が逆に動けば損をする
import type { RCore } from './core';
import { clamp, man, sur, MONTH, QUARTER } from './core';
import { borrow, borrowRoom, debtOf, fromDeposit, fundNav, rEarn, rOwe, rPay, repay, sheet, toDeposit } from './accounting';
import { buy, payDividends, sell, settleDelisted, workOrders } from './stocks';
import { buyProp, monthEstate, proposeProp, reviewEstate, sellProp } from './estate';
import { expandBiz, foundBiz, ipoBiz, monthBiz } from './business';
import { recentVcLosses, vcInvest, vcSettle } from './venture';
import { pickStocks, rawScore, targetMix } from './strategy';
import { bumpRR } from './relationship';
import type { Rival } from './types';

/** 毎日：注文の執行・上場廃止の精算・資金の危機の点検の前処理 */
export function daily(core: RCore, r: Rival) {
  settleDelisted(core, r);
  workOrders(core, r);
}

/** 投資判断（株・投信・債券） */
export function investStep(core: RCore, r: Rival) {
  const v = core.view();
  const g = core.g;
  const sh = sheet(core, r);
  if (sh.nw <= 0) return;
  const mix = targetMix(r, v);
  const day = core.day;
  // ---- 売り：損切り・利益確定・評価の低下・偏りすぎ
  for (const p of [...r.pos]) {
    const c = g.company(p.cid);
    if (!c || c.status === 'delisted') continue;
    const val = p.q * c.price;
    const ret = val / Math.max(1, p.cost) - 1;
    const held = day - p.d;
    const cand = v.byId.get(p.cid);
    const sc = cand ? rawScore(r, cand) : 0.3;
    if (held >= 3 && ret <= r.pr.stop && !(r.style === 'contra' && v.cyc < -0.5 && (cand?.f.hlth ?? 0) > 0.5)) {
      sell(core, r, p.cid, p.q, '損切り');
      continue;
    }
    if (ret >= r.pr.take && held >= r.pr.hold) { sell(core, r, p.cid, Math.ceil(p.q / 2), '利益確定'); continue; }
    // 高値から大きく下げたら（順張りの人は）降りる
    if (r.style === 'momentum' && p.hi > 0 && c.price / p.hi - 1 < -0.12 && held >= 2) { sell(core, r, p.cid, p.q, '勢いの失速'); continue; }
    if (held >= r.pr.hold && sc < 0.35 && core.rnd() < 0.5) { sell(core, r, p.cid, p.q, '銘柄の入れ替え'); continue; }
    if (val > sh.nw * r.pr.maxPos * 1.4) sell(core, r, p.cid, Math.floor(p.q * 0.25), '比率の調整');
  }
  // ---- 現金の調整（危機に備える人は売って現金を厚く）
  const cashNow = r.cash + r.dep;
  const wantCash = sh.gross * mix.cs;
  // ---- 買い：株
  const stockNow = sh.st;
  const room = Math.max(0, sh.nw * mix.st - stockNow);
  const spare = Math.max(0, cashNow - wantCash - r.liv * 3);
  let budget = Math.min(room, spare);
  if (budget > Math.max(30_000, sh.nw * 0.01)) {
    if (r.dep > 0 && r.cash < budget) fromDeposit(r, budget - r.cash);
    const nNew = Math.max(1, Math.min(3, r.pr.nPos - r.pos.length));
    const picks = pickStocks(core, r, nNew + 2, new Set());
    let bought = 0;
    for (const x of picks) {
      if (budget <= 30_000) break;
      const have = r.pos.find((p) => p.cid === x.c.cid);
      const c = g.company(x.c.cid);
      if (!c) continue;
      const cur = have ? have.q * c.price : 0;
      const cap = sh.nw * r.pr.maxPos - cur;
      if (cap <= c.price) continue;
      if (!have && r.pos.length >= r.pr.nPos) continue;
      const amt = Math.min(budget / Math.max(1, nNew - bought) * 1.2, cap);
      const before = r.cash;
      buy(core, r, x.c.cid, amt, x.c.f.val > 0.7 ? '割安' : x.c.f.gro > 0.7 ? '成長性' : x.c.f.trend > 0.7 ? '上昇トレンド' : '総合評価');
      budget -= before - r.cash;
      if (before - r.cash > 0) bought++;
    }
  }
  // ---- 投資信託・債券
  const fdRoom = sh.nw * mix.fd - sh.fd;
  if (fdRoom > 50_000 && r.cash - wantCash > 50_000) {
    const amt = Math.min(fdRoom, r.cash - wantCash);
    const k: 'jp' | 'wd' = r.tier === 'foreign' || core.rnd() < 0.4 ? 'wd' : 'jp';
    if (rPay(r, amt)) { const f = r.fund.find((x) => x.k === k); const u = amt / fundNav(v, k); if (f) { f.u += u; f.cost += amt; } else r.fund.push({ k, u, cost: amt }); }
  } else if (fdRoom < -sh.nw * 0.1 && r.fund.length) {
    // 多すぎる分を売る（利益には税）
    const f = r.fund[0];
    const sellU = Math.min(f.u, -fdRoom / fundNav(v, f.k));
    const got = sellU * fundNav(v, f.k), cost = f.cost * sellU / f.u;
    const tax = got > cost ? (got - cost) * 0.2 : 0;
    f.u -= sellU; f.cost -= cost; rEarn(r, got - tax); r.tax += tax; r.real += got - cost;
  }
  const bdRoom = sh.nw * mix.bd - sh.bd;
  if (bdRoom > 1e6 && r.cash - wantCash > 1e6 && v.y10 > 0.5) {
    const amt = Math.min(bdRoom, r.cash - wantCash);
    if (rPay(r, amt)) r.bond.push({ face: Math.round(amt), cpn: v.y10, mat: day + 240 * (3 + Math.floor(core.rnd() * 8)), cost: Math.round(amt) });
  }
  // 余った現金の一部は預金へ
  if (r.cash > wantCash * 1.5 + r.liv * 6) toDeposit(r, (r.cash - wantCash) * 0.5);
}

/** 毎月の収支 */
export function monthStep(core: RCore, r: Rival) {
  const v = core.view();
  const day = core.day;
  // 給与（外部の資金）・生活費
  if (r.sal > 0) { rEarn(r, r.sal); r.salI += r.sal; r.fl += r.sal; }
  rOwe(r, r.liv); r.fl -= r.liv;
  // 預金の利息
  if (r.dep > 0) { const x = r.dep * Math.max(0, v.rate * 0.3) / 100 / 12; r.dep += Math.round(x); }
  // 債券の利払いと満期
  for (const b of [...r.bond]) {
    rEarn(r, b.face * b.cpn / 100 / 12 * 0.8);
    if (day >= b.mat) { rEarn(r, b.face); r.bond = r.bond.filter((x) => x !== b); }
  }
  // 配当・家賃・事業
  payDividends(core, r);
  monthEstate(core, r);
  for (const b of r.biz) monthBiz(core, r, b);
  vcSettle(core, r);
  // 借入の利息と元金の返済（プレイヤー・ほかのライバルからの借入は約束どおり）
  for (const l of r.loans) {
    const int = l.bal * l.rate / 100 / 12;
    const prin = Math.min(l.bal, l.pay);
    if (l.kind === 'player') continue; // プレイヤーへの返済は RivalSim が行う（取引履歴に記録するため）
    if (l.kind === 'rival' && l.src) {
      const o = core.rival(l.src);
      const amt = int + prin;
      if (r.cash >= amt) { r.cash -= amt; if (o) rEarn(o, amt); l.bal -= prin; r.intr += int; }
      else { if (o) { bumpRR(r, o, -6, 4); } r.intr += 0; }
      continue;
    }
    rOwe(r, int + prin);
    l.bal -= prin; r.intr += int;
  }
  r.loans = r.loans.filter((l) => l.bal > 1);
  // 余裕があれば高い金利の借入を返す（慎重な人ほど）
  if (r.ab.risk < 60 && r.cash > r.liv * 12) repay(r, (r.cash - r.liv * 12) * 0.3);
}

/** 大型の判断（60日ごと） */
export function bigStep(core: RCore, r: Rival) {
  const v = core.view();
  const sh = sheet(core, r);
  if (sh.nw <= 0) return;
  const mix = targetMix(r, v);
  const crisis = v.cyc < -0.6;
  const k = core.diffK();
  // ---- 不動産
  reviewEstate(core, r, crisis);
  const esRoom = sh.nw * mix.es - (sh.es - r.loans.filter((l) => l.kind === 'estate').reduce((a, l) => a + l.bal, 0));
  if (esRoom > 3e6 && !crisis && r.cash > 2e6) {
    // 金利が上がると買いにくい（白石の弱点）
    const rateOk = v.rate < 3 + r.ab.risk / 50;
    if (rateOk && core.rnd() < 0.6 * k.speed) {
      const p = proposeProp(core, r, Math.min(esRoom, r.cash * 2.5));
      if (p) buyProp(core, r, p, r.tier === 'rookie' || r.tier === 'indiv' ? 0.75 : clamp(r.pr.lev + 0.2, 0.3, 0.7));
    }
  }
  // ---- 事業：起業・拡大・上場
  const live = r.biz.filter((b) => b.st !== 'closed');
  const wantBiz = mix.bz > 0.3 || (r.style === 'business');
  if (wantBiz && !live.length && r.cash > 5e5 && r.st === 'active' && r.age < 62) {
    const cap = Math.min(r.cash * 0.7, Math.max(5e5, sh.nw * 0.6));
    const sec = r.fav[Math.floor(core.rnd() * r.fav.length)];
    const b = foundBiz(core, r, sec, cap);
    if (b) core.news({ t: `${sur(r)}${r.no === 1 ? ' 蓮' : ''}、${b.kind === 'solo' ? '個人事業' : '新会社'}「${b.nm.replace('（個人事業）', '')}」を${b.kind === 'solo' ? '開業' : '設立'}`, b: `資本金 ${man(cap)}。${r.title}。`, lv: r.no ? 2 : 1, rid: r.id, tone: 'pos', go: `/rivals/p/${r.id}` });
  }
  for (const b of live) {
    // 拡大：業績が伸びていて、本人に現金がある（野心が強いと借入を使ってでも）
    const growing = b.rh.length >= 3 && b.rh[b.rh.length - 1] > b.rh[Math.max(0, b.rh.length - 4)] * 1.03;
    if (growing && b.mg > 0 && b.own >= 0.5) {
      let amt = Math.min(r.cash * 0.4, b.rev * 0.25);
      if (r.ab.amb > 80 && r.ab.risk > 70 && amt < b.rev * 0.2) amt += borrow(core, r, b.rev * 0.15, 'bank'); // 借入で急拡大（神崎の弱点）
      if (amt > 5e5) expandBiz(core, r, b, Math.min(amt, r.cash));
    }
    // 個人事業が大きくなったら会社に
    if (b.kind === 'solo' && b.rev > 1.2e8 && b.mg > 0.03) { b.kind = 'firm'; b.nm = b.nm.replace('（個人事業）', ''); core.news({ t: `${sur(r)}、個人事業を法人化「${b.nm}」`, b: `年間の売上は約${man(b.rev)}。`, lv: 1, rid: r.id, tone: 'pos', go: `/rivals/p/${r.id}` }); core.remember(r, 'corp', `${b.nm}を法人化した`, 2, b.id); }
    // 上場
    if (b.st === 'run' && b.kind === 'firm' && b.rev > 3e9 && b.mg > 0.05 && v.cyc > 0 && core.day - b.d > 480 && core.rnd() < 0.5) {
      if (ipoBiz(core, r, b)) core.news({ t: `${sur(r)}の${b.nm}が上場`, b: `売上 約${man(b.rev)}・評価額 約${man(b.val)}。`, lv: 3, rid: r.id, tone: 'pos', go: `/rivals/p/${r.id}` });
    }
  }
  // ---- 買収：割安・不振の他人の会社（買収投資家・財閥・大手）
  if ((r.style === 'value' || r.tier === 'zaibatsu' || r.tier === 'large') && r.cash > 1e8 && core.rnd() < 0.35 * k.hostile) acquireOther(core, r);
  // ---- ベンチャー
  const vcRoom = sh.nw * mix.vc - sh.vc;
  if (vcRoom > 1e6 && !crisis) {
    // 投資先の連続倒産（天城の弱点）が続くと控える
    const losses = recentVcLosses(r, core.day);
    if (losses < 3 || core.rnd() < 0.3) vcInvest(core, r, Math.min(vcRoom * 0.3, r.cash * 0.5));
  }
  // ---- 借入：野心の強い人は借りて投資を増やす、慎重な人は返す
  const debtR = debtOf(r) / Math.max(1, sh.gross);
  if (r.pr.lev > 0.3 && debtR < r.pr.lev * 0.6 && v.cyc > 0 && r.ab.risk > 65) borrow(core, r, borrowRoom(core, r) * 0.3, 'bank');
  else if (debtR > r.pr.lev && r.cash > 0) repay(r, r.cash * 0.5);
  // ---- 危機が深いときは不動産を手放して現金に（慎重な人）
  if (crisis && r.ab.risk < 35 && r.prop.length > 1) { const p = [...r.prop].sort((a, b) => b.val - a.val)[0]; if (p) sellProp(core, r, p, '危機に備えて現金化'); }
}

/** 不振・割安な他のライバルの会社を買う（持分を現金で。売り手は現金を受け取る） */
function acquireOther(core: RCore, r: Rival) {
  const v = core.view();
  let best: { o: Rival; b: (typeof r.biz)[number]; price: number } | null = null;
  for (const o of core.st.list) {
    if (o === r || o.st === 'retired') continue;
    for (const b of o.biz) {
      if (b.st === 'closed' || b.own < 0.5 || b.kind === 'group') continue;
      const distress = b.cash < 0 || b.mg < 0 || o.ap > 0 || o.st === 'bankrupt';
      if (!distress) continue;
      const eq = Math.max(b.rev * 0.15, b.val);
      const price = eq * b.own * (0.6 + core.rnd() * 0.3);
      if (price > r.cash * 0.6 || price < 5e6) continue;
      if (!best || price < best.price) best = { o, b, price };
    }
  }
  if (!best) return;
  const { o, b, price } = best;
  // 売り手が応じるか：困っているほど応じる
  const p = o.st === 'bankrupt' || o.ap > 0 ? 0.9 : 0.4;
  if (core.rnd() > p) return;
  if (!rPay(r, price)) return;
  rEarn(o, price);
  o.biz = o.biz.filter((x) => x !== b);
  r.biz.push(b);
  b.d = core.day;
  b.fd ??= o.id;
  core.logTrade(r, `${sur(o)}の${b.nm}を${man(price)}で買収`);
  core.logTrade(o, `${b.nm}を${sur(r)}に${man(price)}で売却`, 0);
  bumpRR(r, o, o.ap > 0 ? 5 : -10, 15);
  core.remember(o, 'sold', `${b.nm}を${r.nm}に手放した`, -1, r.id);
  core.news({ t: `${sur(r)}${r.no === 6 ? 'グループ' : ''}、${sur(o)}の${b.nm}を買収`, b: `買収額 約${man(price)}。${b.cash < 0 || b.mg < 0 ? '経営不振の会社の立て直しを狙う。' : ''}`, lv: 2, rid: r.id, rid2: o.id, tone: 'neu', go: `/rivals/p/${r.id}` });
  void v;
}

/** 人ごとの処理日 */
export const isInvestDay = (r: Rival, day: number, off: number, speed: number) => (day + off) % Math.max(2, Math.round(r.pr.every / speed)) === 0;
export const isMonthDay = (day: number, off: number) => (day + off) % MONTH === 0;
export const isQuarterDay = (day: number, off: number) => (day + off) % QUARTER === 0;
