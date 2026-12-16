// 破産・再起・引退・事業承継・新人の登場・年齢と能力の変化。
// 資金が足りない（未払金がある）と：預金 → 投資信託・債券 → 株 → 不動産 → 借入 → 事業の売却・縮小 → 支払不能なら破産。
// 破産した人はすぐには消えない（記録を残し、会社員として再就職・小さな事業から再起・他のライバルの会社に入る・プレイヤーに支援を頼む・引退）
import type { RCore } from './core';
import { clamp, man, sur, YEAR } from './core';
import { borrow, fromDeposit, fundNav, rEarn, sheet } from './accounting';
import { sell } from './stocks';
import { sellProp } from './estate';
import { closeBiz, foundBiz } from './business';
import { bumpRR } from './relationship';
import { heirOf, rookie } from './generator';
import { JOBS } from './data';
import type { Rival, Tier } from './types';

/** 資金不足のときの対応（毎日）。破産したら true */
export function crisisCheck(core: RCore, r: Rival): boolean {
  if (r.st !== 'active' && r.st !== 'employee') return false;
  if (r.ap <= 0) return false;
  const need = () => r.ap - r.cash;
  // 現金で払えるだけ払う
  const payAp = () => { const x = Math.min(r.ap, r.cash); r.ap -= x; r.cash -= x; };
  payAp();
  if (r.ap <= 0) return false;
  fromDeposit(r, need()); payAp(); if (r.ap <= 0) return false;
  // 投資信託・債券
  const v = core.view();
  for (const f of [...r.fund]) { const got = f.u * fundNav(v, f.k); rEarn(r, got); r.real += got - f.cost; r.fund = r.fund.filter((x) => x !== f); if (r.ap <= 0) return false; }
  for (const b of [...r.bond]) { rEarn(r, b.face * 0.98); r.bond = r.bond.filter((x) => x !== b); if (r.ap <= 0) return false; }
  // 株（1日の上限があるので、何日かに分かれる）
  for (const p of [...r.pos].sort((a, b) => a.cost - b.cost)) { sell(core, r, p.cid, p.q, '資金不足'); if (r.ap <= 0) return false; }
  // 不動産
  for (const p of [...r.prop]) { sellProp(core, r, p, '資金繰り'); if (r.ap <= 0) return false; }
  // 借入
  borrow(core, r, need() * 1.1, 'bank'); payAp(); if (r.ap <= 0) return false;
  // 事業の売却（会社の価値の6割で、ほかの資産家に）
  for (const b of [...r.biz]) {
    if (b.st === 'closed' || b.own <= 0) continue;
    const price = b.val * b.own * 0.6;
    const buyer = core.st.list.filter((o) => o !== r && o.st === 'active' && o.cash > price * 1.5).sort((a, b2) => b2.cash - a.cash)[0];
    if (buyer && price > 0) {
      buyer.cash -= price; rEarn(r, price);
      r.biz = r.biz.filter((x) => x !== b); buyer.biz.push(b);
      core.logTrade(r, `資金繰りのため${b.nm}を${sur(buyer)}に${man(price)}で売却`, 0);
      core.news({ t: `${sur(buyer)}、経営難の${sur(r)}から${b.nm}を買収`, b: `買収額 約${man(price)}。`, lv: 2, rid: buyer.id, rid2: r.id, tone: 'neu', go: `/rivals/p/${r.id}` });
      bumpRR(r, buyer, 8, 5);
      if (r.ap <= 0) return false;
    } else if (b.own > 0 && b.cash > 0) {
      // 事業の縮小：会社の現金の一部を引き出す
      const x = b.cash * 0.5; b.cash -= x; b.rev *= 0.8; rEarn(r, x);
      if (r.ap <= 0) return false;
    }
  }
  // まだ払えず、純資産がマイナスなら破産
  const sh = sheet(core, r);
  if (r.ap > 0 && (sh.nw < 0 || (r.pos.length === 0 && r.prop.length === 0 && r.fund.length === 0 && r.ord.length === 0))) {
    bankrupt(core, r, sh.nw < 0 ? '負債が資産を上回り支払不能' : '資金が尽きて支払不能');
    return true;
  }
  return false;
}

/** 破産：残りの資産で債権者に払い、借入は免除。プレイヤーへの借金は回収できない分が損失になる */
export function bankrupt(core: RCore, r: Rival, why: string) {
  const peak = r.peak;
  // プレイヤーが持分を持つ会社は、本人の持分だけ債権者に渡り、会社とプレイヤーの持分は残る（あなたの資産を勝手に消さない）
  for (const b of [...r.biz]) if (b.st !== 'closed' && b.pOwn > 0) { b.own = 0; for (const e of b.xo) e.sh = 0; r.biz = r.biz.filter((x) => x !== b); core.st.pbiz.push(b); }
  for (const b of r.biz) if (b.st !== 'closed') closeBiz(core, r, b, '破産にともなう清算');
  r.pos = []; r.ord = []; r.fund = []; r.bond = []; r.prop = []; r.vc = []; r.pf = [];
  // プレイヤーへの借金：回収できない
  const owed = r.loans.filter((l) => l.kind === 'player').reduce((a, l) => a + l.bal, 0);
  r.loans = []; r.ap = 0; r.cash = Math.min(r.cash, 300_000); r.dep = 0;
  r.st = 'bankrupt'; r.bk++; r.out = { d: core.day, why };
  r.now = '破産の手続き中';
  core.st.stat.bankrupt++;
  core.remember(r, 'bankrupt', `破産した（${why}。過去最高の資産 ${man(peak)}）`, -5);
  core.news({ t: r.peak >= 1e10 ? `かつての資産家・${r.nm}が破産を申請` : `${r.nm}、破産を申請`, b: `${why}。過去最高の資産は${man(peak)}。`, lv: r.peak >= 1e9 || r.rel.n > 0 ? 3 : 2, rid: r.id, tone: 'neg', go: `/rivals/p/${r.id}` });
  if (owed > 0) core.g.notify(`${r.nm}の破産で、貸していた${man(owed)}が回収できなくなりました`, 'neg');
  // 周りの人の反応
  for (const o of core.st.list) if (o.rr[r.id] && o.rr[r.id].like > 30) core.remember(o, 'friendfall', `${r.nm}の破産を見た`, -1, r.id);
}

/** 破産・会社員の人の再起（毎月）。性格と年齢で道が分かれる */
export function rebuild(core: RCore, r: Rival) {
  if (r.st !== 'bankrupt' || !r.out || core.day - r.out.d < 60) return;
  const k = core.rnd();
  if (r.age >= 64 || (r.bk >= 3 && k < 0.5)) { retire(core, r, '破産の後に引退'); return; }
  // 経験を反映：慎重になる人と、懲りない人
  if (r.ab.pat >= 50) { r.ab.risk = clamp(r.ab.risk - 15, 10, 95); r.pr.lev = clamp(r.pr.lev - 0.2, 0, 0.7); r.pr.stop = Math.max(r.pr.stop, -0.15); }
  else r.ab.risk = clamp(r.ab.risk + 5, 10, 95);
  r.ab.judge = clamp(r.ab.judge + 5, 10, 95);
  core.st.stat.reborn++;
  const friend = core.st.list.find((o) => o !== r && o.st === 'active' && (o.rr[r.id]?.like ?? 0) > 25 && o.biz.some((b) => b.st !== 'closed' && b.kind !== 'solo'));
  if (friend && k < 0.35) {
    r.st = 'employee'; r.job = `${sur(friend)}の会社の社員`; r.sal = 450_000 + Math.round(r.ab.mgmt * 4000); r.liv = Math.round(r.sal * 0.7);
    r.now = `${friend.nm}の会社で働きながら再起を目指す`;
    bumpRR(r, friend, 20, -10);
    core.news({ t: `${sur(r)}、${sur(friend)}の会社に入社`, b: `破産から${Math.round((core.day - r.out.d) / 20)}か月。かつてのライバルのもとで再出発する。`, lv: 1, rid: r.id, rid2: friend.id, tone: 'neu', go: `/rivals/p/${r.id}` });
  } else if (k < 0.7 || r.ab.amb < 60) {
    const j = JOBS[Math.floor(core.rnd() * JOBS.length)];
    r.st = 'employee'; r.job = j.job; r.sal = j.sal + Math.round(r.ab.mgmt * 2000); r.liv = Math.round(r.sal * 0.7);
    r.now = '会社員として働き、資金を貯めている';
    core.news({ t: `${r.nm}、会社員として再出発`, b: `${j.job}として働きながら再起を目指す。`, lv: 1, rid: r.id, tone: 'neu', go: `/rivals/p/${r.id}` });
  } else {
    r.st = 'active'; r.sal = 0; r.liv = 180_000; r.now = '小さな事業から再挑戦している';
    if (r.cash > 2e5) foundBiz(core, r, r.fav[0], r.cash * 0.6, 'solo');
    core.news({ t: `${r.nm}、小さな事業から再挑戦`, b: '破産を経て、規模を小さくして事業を始めた。', lv: 1, rid: r.id, tone: 'pos', go: `/rivals/p/${r.id}` });
  }
  r.out = undefined;
  core.remember(r, 'reborn', '再出発した', 2);
}

/** 会社員の人が資金を貯めたら、また投資家・経営者に戻る（毎月） */
export function promote(core: RCore, r: Rival) {
  if (r.st !== 'employee') return;
  if (r.nw > 5e6 && core.rnd() < 0.08 + r.ab.amb / 1000) {
    r.st = 'active'; r.now = '再び投資・事業に挑戦している';
    core.news({ t: `${r.nm}、再び表舞台へ`, b: `会社員として貯めた${man(r.nw)}を元手に、ふたたび挑戦を始めた。`, lv: 1, rid: r.id, tone: 'pos', go: `/rivals/p/${r.id}` });
    core.remember(r, 'comeback', '再起した', 3);
  }
}

/** 引退（記録は残す。事業と資産は後継者が引き継ぐことがある） */
export function retire(core: RCore, r: Rival, why: string): Rival | null {
  if (r.st === 'retired') return null;
  r.st = 'retired'; r.out = { d: core.day, why }; r.now = '引退';
  core.st.stat.retired++;
  core.news({ t: `${r.nm}が引退`, b: `${why}。${r.peak >= 1e8 ? `過去最高の資産は${man(r.peak)}。` : ''}`, lv: r.peak >= 1e10 || r.rel.n > 0 ? 2 : 1, rid: r.id, tone: 'neu', go: `/rivals/p/${r.id}` });
  // 事業承継：大きな資産があれば、後継者が相続税（3割）を払って引き継ぐ
  const sh = sheet(core, r);
  if (sh.nw > 5e7 && core.st.list.filter((x) => x.st !== 'retired').length < 50) {
    const h = heirOf(core, r);
    h.pos = r.pos; h.fund = r.fund; h.bond = r.bond; h.prop = r.prop; h.biz = r.biz; h.vc = r.vc; h.pf = r.pf; h.loans = r.loans; h.cash = r.cash; h.dep = r.dep; h.ap = r.ap;
    r.pos = []; r.fund = []; r.bond = []; r.prop = []; r.biz = []; r.vc = []; r.pf = []; r.loans = []; r.cash = 0; r.dep = 0; r.ap = 0; r.ord = [];
    for (const l of h.loans) l.id = l.id.replace(r.id, h.id);
    // 相続税：現金と預金から、足りなければ未払金（資産の売却で払う）
    const tax = Math.max(0, sh.nw) * 0.3;
    const fromCash = Math.min(tax, h.cash + h.dep);
    fromDeposit(h, Math.max(0, fromCash - h.cash));
    h.cash -= Math.min(h.cash, fromCash);
    h.ap += tax - fromCash;
    h.tax += tax;
    // プレイヤーとの関係の一部は後継者に引き継がれる
    h.rel.like = Math.round(r.rel.like * 0.5); h.rel.trust = Math.round(r.rel.trust * 0.6 + 10); h.rel.comp = Math.round(r.rel.comp * 0.7);
    if (r.rel.tags.includes('partner')) h.rel.tags.push('partner');
    r.heir = h.id;
    h.nw = Math.round(sh.nw - tax); h.peak = h.nw; h.nw0 = h.nw;
    core.st.list.push(h);
    core.st.stat.born++;
    core.news({ t: `${r.nm}の後継者に${h.nm}`, b: `${r.title}の事業と資産を引き継ぐ（相続税 約${man(tax)}）。`, lv: 2, rid: h.id, rid2: r.id, tone: 'neu', go: `/rivals/p/${h.id}` });
    return h;
  }
  return null;
}

/** 年に1回：年齢・能力の変化・引退・新人の登場 */
export function yearStep(core: RCore) {
  const st = core.st;
  for (const r of st.list) {
    if (r.st === 'retired') continue;
    r.age++;
    // 経験による能力の変化（成績が良ければ自信、悪ければ慎重に）
    const good = r.ret > 0.1, bad = r.ret < -0.15;
    if (good) { r.ab.inv = clamp(r.ab.inv + 1, 10, 98); r.ab.risk = clamp(r.ab.risk + 1, 10, 98); }
    if (bad) { r.ab.pat = clamp(r.ab.pat + 2, 10, 98); r.ab.risk = clamp(r.ab.risk - 2, 10, 98); }
    if (r.age > 60) r.ab.amb = clamp(r.ab.amb - 1, 10, 98);
    // 引退：高齢になるほど
    if (r.st === 'active' && r.age >= 66 && core.rnd() < (r.age - 64) * 0.035) retire(core, r, '高齢のため第一線を退く');
  }
  // 新人の登場（活動中が50人に満たなければ）
  const active = () => st.list.filter((r) => r.st !== 'retired').length;
  const n = Math.min(50 - active(), 1 + Math.floor(core.rnd() * 3));
  for (let i = 0; i < n; i++) {
    const tier: Tier = (['rookie', 'rookie', 'indiv', 'young', 'young'] as Tier[])[Math.floor(core.rnd() * 5)];
    const r = rookie(core, tier);
    st.list.push(r);
    st.stat.born++;
    core.news({ t: `新星：${r.nm}（${r.age}歳）が台頭`, b: `${r.title}。資産 約${man(sheet(core, r).nw)}。`, lv: 1, rid: r.id, tone: 'neu', go: `/rivals/p/${r.id}` });
  }
  // 引退した人の記録が増えすぎないように（古い順に、関係の薄い人から消す）
  const gone = st.list.filter((r) => r.st === 'retired');
  if (gone.length > 30) {
    const drop = new Set(gone.filter((r) => !r.no && r.rel.n === 0).slice(0, gone.length - 30).map((r) => r.id));
    st.list = st.list.filter((r) => !drop.has(r.id));
  }
  void YEAR;
}
