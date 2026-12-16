// プレイヤーとライバルの交流（13種類）。
// ・相手は性格・資産の状況・信頼度・事業の将来性などで返事をする（全部は成功しない。判定はライバル専用の乱数）
// ・同じ行動はクールタイムの間はできず、繰り返すと効果が小さくなる（relationship.ts の bump）
// ・お金が動くときは、両方の残高を確かめてから1回だけ決済する（プレイヤーは Game.payCash/earnCash で取引履歴に記録）
import { metrics } from '../firm/model';
import type { SectorId } from '../types';
import type { RCore } from './core';
import { clamp, man, sur } from './core';
import { bizEquity, rEarn, rPay, sheet } from './accounting';
import { bump, bumpRR, relLabel } from './relationship';
import { say } from './speech';
import { pickStocks } from './strategy';
import { STYLE_NAME } from './data';
import { FACTOR_NAME } from './types';
import type { Factor, PDebt, RBiz, Rival, Tier } from './types';

export type ActId = 'meet' | 'dinner' | 'info' | 'policy' | 'joint' | 'askInvest' | 'offerInvest' | 'loanReq' | 'aid' | 'buyout' | 'ally' | 'duel' | 'peace';
export interface ActDef { id: ActId; label: string; desc: string; cd: number }
export const ACTS: ActDef[] = [
  { id: 'meet', label: '面会を申し込む', desc: '顔を合わせて話す。関係の第一歩', cd: 10 },
  { id: 'dinner', label: '食事に誘う', desc: '費用はあなたが払う。親しくなりやすい', cd: 20 },
  { id: 'info', label: '情報交換する', desc: '相手が注目している銘柄と相場の見方を聞く', cd: 15 },
  { id: 'policy', label: '投資方針を聞く', desc: '相手の投資の考え方を教えてもらう', cd: 30 },
  { id: 'joint', label: '共同事業を提案する', desc: 'お互いに出資して新しい事業を始める', cd: 60 },
  { id: 'askInvest', label: '出資を依頼する', desc: 'あなたの会社への出資を頼む', cd: 60 },
  { id: 'offerInvest', label: '出資を申し出る', desc: '相手の会社の新株を引き受ける', cd: 40 },
  { id: 'loanReq', label: '融資を申し込む', desc: '相手からお金を借りる（毎月返済）', cd: 40 },
  { id: 'aid', label: '資金援助する', desc: '困っている相手にお金を貸す・贈る', cd: 30 },
  { id: 'buyout', label: '企業買収を提案する', desc: '相手の会社の持分を買い取る', cd: 60 },
  { id: 'ally', label: '業務提携を提案する', desc: 'あなたの会社と相手の会社が協力する', cd: 60 },
  { id: 'duel', label: '競争を申し込む', desc: '期間を決めて成績で勝負する（対決）', cd: 5 },
  { id: 'peace', label: '関係改善を申し込む', desc: 'こじれた関係を修復する（手土産の費用がかかる）', cd: 30 },
];
const TIER_K: Record<Tier, number> = { rookie: 1, indiv: 1.5, young: 1.5, estate: 3, mid: 5, large: 10, vc: 6, foreign: 15, zaibatsu: 25 };
const TIER_LV: Record<Tier, number> = { rookie: 0, indiv: 1, young: 1, estate: 2, mid: 3, large: 4, vc: 3, foreign: 5, zaibatsu: 6 };

export interface ActRes { ok: boolean; text: string; line?: string; tone: 'pos' | 'neg' | 'neu' }
const res = (ok: boolean, text: string, line?: string, tone?: ActRes['tone']): ActRes => ({ ok, text, line, tone: tone ?? (ok ? 'pos' : 'neg') });

/** プレイヤーの格（相手との差で、面会の通りやすさが変わる） */
function meLevel(core: RCore): number {
  const nw = core.g.totalAssets();
  return nw >= 1e11 ? 6 : nw >= 1e10 ? 5 : nw >= 1e9 ? 4 : nw >= 1e8 ? 3 : nw >= 3e7 ? 2 : nw >= 3e6 ? 1 : 0;
}
export const dinnerCost = (r: Rival) => Math.round(30_000 * TIER_K[r.tier]);
export const peaceCost = (r: Rival) => Math.round(50_000 * TIER_K[r.tier]);

/** 行動ができるか（できなければ理由） */
export function blockReason(core: RCore, r: Rival, a: ActId): string | null {
  if (!core.st.on) return 'ライバル機能が停止中です';
  if (r.st === 'retired') return '引退しています';
  const cd = r.rel.cd[a] ?? -1;
  if (cd > core.day) return `あと${cd - core.day}日は同じ申し込みができません`;
  const g = core.g;
  const myFirm = g.firm?.active().find((f) => g.firm.controls(f));
  const liveBiz = r.biz.filter((b) => b.st !== 'closed' && b.own > 0);
  switch (a) {
    case 'dinner': if (g.s.cash < dinnerCost(r)) return `現金が足りません（${man(dinnerCost(r))}）`; if (dinnerCost(r) > g.s.cash * 0.2) return `費用（${man(dinnerCost(r))}）が手元の現金の2割を超えます`; if (TIER_LV[r.tier] - meLevel(core) >= 3 && r.rel.n === 0) return 'まず面会して面識を作りましょう'; break;
    case 'info': if (r.rel.n === 0) return 'まず面会して面識を作りましょう'; break;
    case 'policy': if (r.rel.n === 0) return 'まず面会して面識を作りましょう'; break;
    case 'joint': if (r.rel.trust < 40) return '信頼度が40以上必要です'; if (r.st !== 'active') return '相手は今、事業を始められる状況ではありません'; break;
    case 'askInvest': if (!myFirm) return 'あなたが経営する会社がありません'; if (core.g.firm.st.offers.some((o) => o.firm === myFirm.id)) return '会社にはすでに検討中の提案があります'; if (r.rel.n === 0) return 'まず面会して面識を作りましょう'; break;
    case 'offerInvest': if (!liveBiz.length) return '出資できる会社がありません'; break;
    case 'loanReq': if (r.rel.trust < 35) return '信頼度が35以上必要です'; if (core.st.pdebt.some((d) => d.rid === r.id)) return 'この人への返済が残っています'; break;
    case 'buyout': if (!liveBiz.length) return '買収できる会社がありません'; break;
    case 'ally': if (!myFirm) return 'あなたが経営する会社がありません'; if (!liveBiz.length) return '相手に会社がありません'; if (liveBiz.some((b) => b.ally)) return 'すでに提携しています'; break;
    case 'duel': if (core.st.ch) return '対決は同時に1つまでです'; if (r.st === 'bankrupt') return '相手は破産の手続き中です'; break;
    case 'peace': if (r.rel.like >= 0 && r.rel.wary < 40) return '関係はこじれていません'; if (g.s.cash < peaceCost(r)) return `現金が足りません（${man(peaceCost(r))}）`; if (peaceCost(r) > g.s.cash * 0.3) return `費用（${man(peaceCost(r))}）が手元の現金の3割を超えます`; break;
  }
  return null;
}

/** 面会・食事などの通りやすさ（0〜1） */
function warmth(core: RCore, r: Rival): number {
  const gap = Math.max(0, TIER_LV[r.tier] - meLevel(core));
  return clamp(0.35 + r.ab.soc / 250 + r.rel.like / 200 + r.rel.trust / 400 - gap * 0.12 + core.st.fame / 400 - r.rel.wary / 300, 0.03, 0.95);
}

function done(core: RCore, r: Rival, a: ActId, cd: number) { r.rel.cd[a] = core.day + cd; r.rel.n++; r.rel.last = core.day; }

/** 行動する。opt は金額などの指定 */
export function act(core: RCore, r: Rival, a: ActId, opt: { amt?: number; sec?: SectorId; kind?: 'gift' | 'loan'; bizId?: string; price?: number } = {}): ActRes {
  const why = blockReason(core, r, a);
  if (why) return res(false, why, undefined, 'neu');
  const g = core.g, def = ACTS.find((x) => x.id === a)!;
  if (core.st.stat.ev) core.st.stat.ev[`act:${a}`] = (core.st.stat.ev[`act:${a}`] ?? 0) + 1;
  switch (a) {
    case 'meet': {
      done(core, r, a, def.cd);
      if (core.rnd() < warmth(core, r)) { bump(core, r, { like: 6, trust: 3 }, '面会した', 'meet'); r.rel.intel = Math.max(r.rel.intel, 1) as Rival['rel']['intel']; return res(true, `${r.nm}と面会しました`, say(r, 'meetOk')); }
      bump(core, r, { like: -1 }, '面会を断られた'); return res(false, `${r.nm}に面会を断られました`, say(r, 'meetNg'));
    }
    case 'dinner': {
      const cost = dinnerCost(r);
      if (!g.payCash(cost, 'rival', `${r.nm}との会食`)) return res(false, '現金が足りません');
      done(core, r, a, def.cd);
      if (core.rnd() < warmth(core, r) + 0.1) { bump(core, r, { like: 10, trust: 4 }, '食事をともにした', 'dinner'); return res(true, `${r.nm}と食事をしました（${man(cost)}）`, say(r, 'dinnerOk')); }
      // 断られても予約の費用はかかる（キャンセル料として半額を返す）
      g.earnCash(Math.floor(cost / 2), 'rival', `${r.nm}との会食のキャンセル（半額の返金）`);
      bump(core, r, { like: -1 }, '食事の誘いを断られた'); return res(false, `${r.nm}は都合がつきませんでした（費用の半額が戻りました）`, say(r, 'dinnerNg'));
    }
    case 'info': {
      done(core, r, a, def.cd);
      if (core.rnd() > clamp(0.3 + r.rel.like / 120 + r.rel.trust / 200 - r.rel.comp / 300, 0.1, 0.95)) { bump(core, r, { like: -1 }, '情報交換を断られた'); return res(false, `${r.nm}は手の内を明かしませんでした`, say(r, 'cool')); }
      const top = pickStocks(core, r, 1, new Set())[0];
      const c = top ? g.company(top.c.cid) : undefined;
      const ks = top ? (Object.keys(r.w) as Factor[]).sort((x, y) => (r.w[y] ?? 0) * top.c.f[y] - (r.w[x] ?? 0) * top.c.f[x]).slice(0, 2).map((k) => FACTOR_NAME[k]) : [];
      const view = core.view().cyc > 0.3 ? '相場は強いが、浮かれすぎには注意' : core.view().cyc < -0.3 ? '相場は弱い。現金を厚めに持つべき時期' : '方向感のない相場';
      bump(core, r, { like: 3, trust: 3 }, '情報交換をした', 'info');
      return res(true, c ? `${r.nm}の注目：${c.name}（理由：${ks.join('・')}）。相場観：${view}。※相手の意見で、将来の値動きを保証するものではありません` : `相場観：${view}`, say(r, 'info', c?.name ?? 'いまの相場'), 'neu');
    }
    case 'policy': {
      done(core, r, a, def.cd);
      if (core.rnd() > clamp(0.4 + r.rel.trust / 150 + r.ab.soc / 300, 0.15, 0.95)) return res(false, `${r.nm}ははぐらかしました`, say(r, 'cool'));
      bump(core, r, { like: 2, trust: 2 }, '投資方針を聞いた', 'policy');
      if (r.rel.intel < 2) r.rel.intel = 2;
      const top = (Object.keys(r.w) as Factor[]).sort((x, y) => (r.w[y] ?? 0) - (r.w[x] ?? 0)).slice(0, 3).map((k) => FACTOR_NAME[k]);
      return res(true, `${STYLE_NAME[r.style]}。重視：${top.join('・')}。損切りの目安 ${Math.round(r.pr.stop * 100)}%・1銘柄の上限 資産の${Math.round(r.pr.maxPos * 100)}%`, say(r, 'policy', STYLE_NAME[r.style]), 'neu');
    }
    case 'joint': {
      const amt = Math.floor(opt.amt ?? 0);
      if (!(amt >= 1e6)) return res(false, '出資額は100万円以上にしてください', undefined, 'neu');
      if (g.s.cash < amt) return res(false, '現金が足りません');
      const sec = opt.sec ?? r.fav[0];
      const v = core.view();
      const outlook = (v.sec60[sec] ?? 0) * 2 + v.cyc * 0.2;
      const theirs = Math.floor(Math.min(amt * (0.6 + core.rnd() * 0.8), r.cash * 0.4));
      const p = clamp(0.25 + r.rel.trust / 200 + r.rel.like / 300 + outlook + (r.fav.includes(sec) ? 0.15 : 0), 0.05, 0.9);
      done(core, r, a, def.cd);
      if (theirs < amt * 0.3 || core.rnd() > p) { bump(core, r, { like: -1 }, '共同事業の提案を断られた'); return res(false, `${r.nm}は共同事業を見送りました`, say(r, 'jointNg')); }
      // 決済：プレイヤー → 事業、ライバル → 事業（1回だけ）
      if (!rPay(r, theirs)) return res(false, `${r.nm}の資金が足りませんでした`, say(r, 'jointNg'));
      if (!g.payCash(amt, 'rival', `${r.nm}との共同事業に出資`)) { rEarn(r, theirs); return res(false, '現金が足りません'); }
      const tot = amt + theirs;
      const b: RBiz = { id: `${r.id}B${core.st.nid++}`, nm: `${sur(r)}・あなたの共同事業（${(SECTOR_LABEL[sec] ?? '新規事業')}）`, sec, kind: 'jv', rev: tot * 0.8, mg: -0.02, g: 0.25, own: theirs / tot, pOwn: amt / tot, xo: [], cash: tot * 0.7, debt: 0, emp: Math.max(2, Math.round(tot / 1e7)), d: core.day, st: 'run', val: tot, rh: [], fd: r.id, pCost: amt };
      r.biz.push(b);
      if (!r.rel.tags.includes('partner')) r.rel.tags.push('partner');
      r.rel.deals++; r.rel.coop++;
      bump(core, r, { like: 8, trust: 8 }, '共同事業を始めた', 'joint');
      core.st.ach.jv = (core.st.ach.jv ?? 0) + 1;
      core.news({ t: `あなたと${sur(r)}、共同事業を開始`, b: `出資 あなた${man(amt)}・${r.nm}${man(theirs)}。`, lv: 2, rid: r.id, tone: 'pos', go: `/rivals/p/${r.id}` });
      return res(true, `共同事業を始めました（あなたの持分 ${(b.pOwn * 100).toFixed(0)}%）`, say(r, 'jointOk'));
    }
    case 'askInvest': {
      const f = g.firm.active().find((x) => g.firm.controls(x))!;
      const m = metrics(f);
      const per = f.value / Math.max(1, f.shares);
      const want = clamp(0.05 + core.rnd() * 0.1, 0.05, 0.15);
      const amount = per * f.shares * want / (1 - want);
      const p = clamp(0.2 + r.rel.trust / 180 + r.rel.like / 300 + (m.growth > 0.1 ? 0.15 : 0) + (m.op > 0 ? 0.1 : -0.15) + r.ab.risk / 500, 0.05, 0.9);
      done(core, r, a, def.cd);
      if (amount > r.cash * 0.3 || per <= 0 || core.rnd() > p) { bump(core, r, { like: -1 }, '出資の依頼を断られた'); return res(false, `${r.nm}は出資を見送りました`, say(r, 'investNg')); }
      const price = Math.round(per * (0.9 + r.rel.like / 500));
      // 会社への出資の提案として出す（あなたの判断カードで受けるか決める。受けたときに相手の現金から払う）
      g.firm.st.offers.push({ id: g.firm.st.next++, firm: f.id, kind: 'invest', from: r.nm, price, pct: want, expires: core.day + 20, rv: r.id });
      bump(core, r, { trust: 2 }, '出資の依頼を受けた', 'askInvest');
      return res(true, `${r.nm}から${f.name}への出資の提案が届きました（新株${(want * 100).toFixed(0)}%・1株${price.toLocaleString()}円）。判断の一覧から回答できます`, say(r, 'investOk'));
    }
    case 'offerInvest': {
      const b = r.biz.find((x) => x.id === opt.bizId && x.st !== 'closed') ?? r.biz.find((x) => x.st !== 'closed' && x.own > 0);
      const amt = Math.floor(opt.amt ?? 0);
      if (!b) return res(false, '出資できる会社がありません', undefined, 'neu');
      if (!(amt >= 1e6)) return res(false, '出資額は100万円以上にしてください', undefined, 'neu');
      if (g.s.cash < amt) return res(false, '現金が足りません');
      const eq = Math.max(1, bizEquity(core.view(), b));
      const need = b.cash < b.rev * 0.1 || r.ap > 0;
      const p = clamp(0.2 + (need ? 0.4 : 0) + r.rel.like / 250 + r.rel.trust / 300 - (amt / eq > 0.3 ? 0.3 : 0) - (r.voice === 'haughty' ? 0.15 : 0), 0.05, 0.9);
      done(core, r, a, def.cd);
      if (core.rnd() > p) { bump(core, r, { like: -1 }, '出資の申し出を断った'); return res(false, `${r.nm}は出資を受けませんでした`, say(r, 'aidProud')); }
      if (!g.payCash(amt, 'rival', `${b.nm}に出資`)) return res(false, '現金が足りません');
      const s = amt / (eq + amt);
      b.own *= 1 - s; for (const e of b.xo) e.sh *= 1 - s; b.pOwn = b.pOwn * (1 - s) + s; b.cash += amt; b.pCost = (b.pCost ?? 0) + amt;
      r.rel.deals++;
      bump(core, r, { like: 5, trust: 5, owe: need ? 10 : 0 }, `${b.nm}に出資してもらった`, 'offerInvest');
      return res(true, `${b.nm}に${man(amt)}を出資しました（持分 ${(b.pOwn * 100).toFixed(1)}%）`, say(r, 'investOk'));
    }
    case 'loanReq': {
      const amt = Math.floor(opt.amt ?? 0);
      if (!(amt >= 1e5)) return res(false, '10万円以上を指定してください', undefined, 'neu');
      const cap = Math.floor(r.cash * 0.25 * clamp(r.rel.trust / 60, 0.2, 1.2));
      const rate = clamp(core.view().rate + 4 - r.rel.like / 25 - r.rel.trust / 40 + (r.voice === 'haughty' || r.voice === 'cool' ? 1.5 : 0), 1, 12);
      done(core, r, a, def.cd);
      if (amt > cap || core.rnd() > clamp(0.3 + r.rel.trust / 120, 0.1, 0.95)) { bump(core, r, { like: -1 }, '融資を断った'); return res(false, `${r.nm}は融資に応じませんでした${amt > cap ? `（貸せるのは最大 ${man(Math.max(0, cap))} 程度）` : ''}`, say(r, 'loanNg')); }
      if (!rPay(r, amt)) return res(false, `${r.nm}の資金が足りませんでした`, say(r, 'loanNg'));
      g.earnCash(amt, 'rival', `${r.nm}からの借入`);
      const d: PDebt = { id: `D${core.st.nid++}`, rid: r.id, bal: amt, rate: Math.round(rate * 100) / 100, pay: Math.ceil(amt / 24), miss: 0, d: core.day };
      core.st.pdebt.push(d);
      r.rel.deals++;
      bump(core, r, { trust: 2 }, `${man(amt)}を貸した`, 'loanReq');
      return res(true, `${r.nm}から${man(amt)}を借りました（年${d.rate}%・毎月${man(d.pay)}の返済。返済が滞ると信頼を失います）`, say(r, 'loanOk', man(amt)));
    }
    case 'aid': {
      const amt = Math.floor(opt.amt ?? 0);
      if (!(amt >= 1e5)) return res(false, '10万円以上を指定してください', undefined, 'neu');
      if (g.s.cash < amt) return res(false, '現金が足りません');
      const need = r.ap > 0 || r.st === 'bankrupt' || r.st === 'employee' || r.cash < r.liv * 2 || r.biz.some((b) => b.cash < 0);
      done(core, r, a, def.cd);
      if (!need && core.rnd() < 0.8) { bump(core, r, { like: 1 }, '援助を申し出てくれた'); return res(false, `${r.nm}は援助を必要としていません`, say(r, 'aidProud'), 'neu'); }
      if ((r.voice === 'haughty' || r.voice === 'rough') && r.rel.like < 20 && core.rnd() < 0.5) { bump(core, r, { like: 2 }, '援助を申し出てくれた'); return res(false, `${r.nm}は援助を断りました`, say(r, 'aidProud'), 'neu'); }
      const kind = opt.kind ?? 'loan';
      if (!g.payCash(amt, 'rival', `${r.nm}への${kind === 'gift' ? '資金援助' : '貸付'}`)) return res(false, '現金が足りません');
      rEarn(r, amt);
      if (kind === 'loan') r.loans.push({ id: `${r.id}L${core.st.nid++}`, bal: amt, rate: 2, pay: Math.ceil(amt / 36), kind: 'player' });
      else { r.fl += amt; }
      if (r.st === 'bankrupt') { r.st = 'active'; r.out = undefined; r.now = 'あなたの援助で再起を目指している'; core.st.ach.rescue = (core.st.ach.rescue ?? 0) + 1; }
      r.rel.coop++;
      bump(core, r, { like: kind === 'gift' ? 22 : 14, trust: 10, owe: kind === 'gift' ? 45 : 30 }, `${man(amt)}の${kind === 'gift' ? '援助' : '融資'}を受けた`, 'aid');
      core.remember(r, 'aided', `苦しいときにあなたから${man(amt)}の${kind === 'gift' ? '援助' : '融資'}を受けた`, 4);
      core.st.ach.aid = (core.st.ach.aid ?? 0) + 1;
      return res(true, `${r.nm}に${man(amt)}を${kind === 'gift' ? '援助しました' : '貸しました（年2%・36回で返済）'}`, say(r, 'aidThanks'));
    }
    case 'buyout': {
      const b = r.biz.find((x) => x.id === opt.bizId && x.st !== 'closed') ?? r.biz.find((x) => x.st !== 'closed' && x.own > 0);
      if (!b) return res(false, '買収できる会社がありません', undefined, 'neu');
      const eq = bizEquity(core.view(), b);
      const fair = eq * b.own;
      const price = Math.floor(opt.price ?? fair * 1.2);
      if (g.s.cash < price) return res(false, `現金が足りません（${man(price)}）`);
      const distress = b.cash < 0 || r.ap > 0 || b.mg < 0;
      const attach = b.fd === r.id ? 0.35 : 0.1;
      const p = clamp((price / Math.max(1, fair) - 1 - attach) * 2 + (distress ? 0.45 : 0) + r.rel.trust / 400, 0.02, 0.92);
      done(core, r, a, def.cd);
      if (core.rnd() > p) { bump(core, r, { wary: 8, comp: 4 }, '会社の買収を持ちかけられた'); return res(false, `${r.nm}は売却を断りました（評価の目安 ${man(fair)}）`, say(r, 'buyNg')); }
      if (!g.payCash(price, 'rival', `${b.nm}の買収（${r.nm}の持分${(b.own * 100).toFixed(0)}%）`)) return res(false, '現金が足りません');
      rEarn(r, price);
      r.real += price - fair;
      b.pOwn += b.own; b.pCost = (b.pCost ?? 0) + price; b.own = 0;
      r.biz = r.biz.filter((x) => x !== b);
      core.st.pbiz.push(b);
      core.st.ach.buyout = (core.st.ach.buyout ?? 0) + 1;
      bump(core, r, { trust: 4, wary: distress ? -5 : 6 }, `${b.nm}を売却した`, 'buyout');
      core.remember(r, 'soldToMe', `${b.nm}をあなたに売った`, distress ? 2 : 0, b.id);
      core.news({ t: `あなたが${sur(r)}の${b.nm}を買収`, b: `買収額 ${man(price)}。`, lv: 2, rid: r.id, tone: 'pos', go: '/rivals/mine' });
      return res(true, `${b.nm}を${man(price)}で買収しました`, say(r, 'buyOk'));
    }
    case 'ally': {
      const f = g.firm.active().find((x) => g.firm.controls(x))!;
      const b = r.biz.find((x) => x.st !== 'closed' && x.own > 0)!;
      const p = clamp(0.25 + r.rel.trust / 200 + r.rel.like / 300 + f.brand / 400 - r.rel.comp / 300, 0.05, 0.9);
      done(core, r, a, def.cd);
      if (core.rnd() > p) { bump(core, r, { like: -1 }, '提携の提案を断った'); return res(false, `${r.nm}は提携を見送りました`, say(r, 'allyNg')); }
      b.ally = core.day;
      f.brand = clamp(f.brand + 3, 0, 100);
      if (!r.rel.tags.includes('partner')) r.rel.tags.push('partner');
      r.rel.coop++;
      bump(core, r, { like: 6, trust: 8 }, '業務提携を結んだ', 'ally');
      g.firm.note(f, `${r.nm}の${b.nm}と業務提携を結びました（知名度 +3）`, 'pos');
      return res(true, `${f.name}と${b.nm}が業務提携を結びました（あなたの会社の知名度 +3・相手の会社の成長にも少し効きます）`, say(r, 'allyOk'));
    }
    case 'duel': {
      // 受けるかどうかだけ判定する（対決の作成は challenge.ts）
      const p = clamp(0.4 + r.rel.comp / 150 + r.ab.amb / 300 - (r.rel.like < -40 ? -0.2 : 0), 0.1, 0.98);
      r.rel.cd[a] = core.day + def.cd;
      if (core.rnd() > p) return res(false, `${r.nm}は勝負を受けませんでした`, say(r, 'duelNg'));
      return res(true, `${r.nm}が勝負を受けました`, say(r, 'duelOk'));
    }
    case 'peace': {
      const cost = peaceCost(r);
      if (!g.payCash(cost, 'rival', `${r.nm}への手土産・会食`)) return res(false, '現金が足りません');
      done(core, r, a, def.cd);
      const p = clamp(0.35 + r.ab.pat / 250 + (r.rel.like + 50) / 300 - (r.rel.tags.includes('nemesis') ? 0.25 : 0), 0.05, 0.9);
      if (core.rnd() > p) { bump(core, r, { like: -2 }, '関係改善の申し出を断った'); return res(false, `${r.nm}は応じませんでした`, say(r, 'peaceNg')); }
      bump(core, r, { like: 14, wary: -15, trust: 4 }, '関係を修復した', 'peace');
      if (r.rel.like > -30) r.rel.tags = r.rel.tags.filter((t) => t !== 'nemesis');
      return res(true, `${r.nm}との関係が改善しました（${relLabel(r.rel)}）`, say(r, 'peaceOk'));
    }
  }
  return res(false, 'この行動はできません', undefined, 'neu');
}

const SECTOR_LABEL: Partial<Record<SectorId, string>> = { ai: 'AI', semi: '半導体', telecom: '通信', consumer: '小売', food: '食品', finance: '金融', realestate: '不動産', industrial: '製造', pharma: '医薬', logistics: '物流', energy: 'エネルギー', robotics: 'ロボット', cyber: 'セキュリティ', space: '宇宙', biotech: 'バイオ', infra: 'インフラ', auto: 'モビリティ', materials: '素材', startup: '新規事業' };

/** プレイヤーの持分を売る（相手が買い戻す。評価額の9割。相手の現金が足りなければ一部だけ） */
export function sellStake(core: RCore, bizId: string): ActRes {
  const g = core.g;
  for (const r of core.st.list) {
    const b = r.biz.find((x) => x.id === bizId);
    if (!b || b.pOwn <= 0) continue;
    const eq = bizEquity(core.view(), b);
    const price = Math.floor(eq * b.pOwn * 0.9);
    if (price <= 0) { b.pOwn = 0; return res(true, '持分を手放しました（価値はありませんでした）', undefined, 'neu'); }
    if (r.cash < price) return res(false, `${r.nm}に買い戻す資金がありません（必要 ${man(price)}）`);
    if (!rPay(r, price)) return res(false, '取引できませんでした');
    const cost = b.pCost ?? 0;
    g.earnCash(price, 'rival', `${b.nm}の持分を売却`);
    g.applyTax(price - cost);
    b.own += b.pOwn; b.pOwn = 0; b.pCost = 0;
    r.rel.deals++;
    return res(true, `${b.nm}の持分を${man(price)}で${r.nm}に売却しました`);
  }
  return res(false, '持分が見つかりません', undefined, 'neu');
}

/** 交流の結果をライバル同士の関係にも少し伝える（仲の良い人を助けると、その友人の好感度も少し上がる） */
export function ripple(core: RCore, r: Rival, like: number) {
  for (const id of Object.keys(r.rr)) {
    const x = r.rr[id];
    const o = core.rival(id);
    if (!o || x.like < 40) continue;
    o.rel.like = clamp(o.rel.like + like * 0.2, -100, 100);
  }
  void bumpRR; void sheet;
}
