// 国家運営モード：外交の操作（プレイヤーもAI国家も同じ関数を使う）。再実施までの期間と成果の条件がある
import { TUNE } from './content';
import {
  N, TREATY_NAME, activeWars, addOp, addPending, addThreat, addTreaty, addTrust, alive, atWar, canReach, cdLeft, clamp, dropTreaty, earn, hist, leaderOf, mods, news, nm, op, pay, power, partners,
  rnd, sanctioned, setCd, sideOf, threat, treaty, trust,
} from './core';
import { applyTension, bi } from './tension';
import { emptyTerms, endWar, joinWar, peaceWill, startTruce, hasDispute } from './war';
import { provName } from './data';
import type { NationState, TreatyKind } from './types';

export interface Res { ok: boolean; msg: string; why?: string[] }
const fail = (msg: string, why?: string[]): Res => ({ ok: false, msg, why });
const cdMsg = (left: number) => `再び行えるまであと${left}か月`;

/** 首脳会談。成功すると緊張が下がる（連打では下げられない：6か月に1回・成果は条件しだい） */
export function summit(s: NationState, a: string, b: string): Res {
  if (atWar(s, a, b)) return fail('交戦中の相手とは、戦争の画面から停戦・講和を交渉してください');
  const left = cdLeft(s, `summit:${a}:${b}`);
  if (left > 0) return fail(cdMsg(left));
  setCd(s, `summit:${a}:${b}`, TUNE.cd.summit); setCd(s, `summit:${b}:${a}`, TUNE.cd.summit);
  const A = N(s, a);
  pay(A, A.gdp * 0.00002, 'diplomacy');
  const p = clamp(0.4 + (A.leader.skill.dip - 50) / 200 + op(s, b, a) / 250 + mods(s, A).dip / 100 + (A.bud.admin / 0.015 - 1) * 0.1 - Math.max(0, bi(s, a, b) - 60) / 200, 0.08, 0.92);
  if (rnd(s) < p) {
    addOp(s, b, a, 8); addOp(s, a, b, 6); addTrust(s, b, a, 5); addTrust(s, a, b, 4); addThreat(s, b, a, -5);
    const t = applyTension(s, { id: `summit:${a}:${b}:${s.m}`, kind: 'summit', a, b, note: `${nm(s, a)}と${nm(s, b)}の首脳会談が成功` });
    news(s, `${nm(s, a)}と${nm(s, b)}の首脳会談が成功。二国間緊張度は${t ? `${t.bi[1].toFixed(0)}から${t.bi[2].toFixed(0)}へ` : '低下'}`, 'dip', 2, a);
    if (a === s.player) s.ach.summit ??= s.m;
    return { ok: true, msg: `会談は成功しました（成功の見込み ${(p * 100).toFixed(0)}%）`, why: ['相手の評価と信頼が上がった', '二国間緊張度 −8・地域 −2'] };
  }
  addOp(s, b, a, 1);
  news(s, `${nm(s, a)}と${nm(s, b)}の首脳会談は成果なく終了`, 'dip', 1, a);
  return fail(`会談は物別れに終わりました（成功の見込みは ${(p * 100).toFixed(0)}% でした）`, ['相手の評価が低いと成功しにくい', '使節の派遣や支援で関係を温めると成功しやすくなります']);
}
export function envoy(s: NationState, a: string, b: string): Res {
  const left = cdLeft(s, `envoy:${a}:${b}`);
  if (left > 0) return fail(cdMsg(left));
  setCd(s, `envoy:${a}:${b}`, TUNE.cd.envoy);
  pay(N(s, a), N(s, a).gdp * 0.00001, 'diplomacy');
  addOp(s, b, a, 3); addTrust(s, b, a, 2);
  if (!atWar(s, a, b)) applyTension(s, { id: `envoy:${a}:${b}:${s.m}`, kind: 'envoy', a, b, note: `${nm(s, a)}が${nm(s, b)}に使節を派遣` });
  return { ok: true, msg: '使節を派遣しました（評価 +3・信頼 +2・二国間緊張度 −3）' };
}

const NEED: Record<string, number> = { trade: 22, research: 30, fta: 40, nap: 28, defense: 55, alliance: 72 };
/** 条約の提案に相手が応じる気持ち（値と理由。乱数なし） */
export function treatyWill(s: NationState, a: string, b: string, kind: TreatyKind): { v: number; need: number; why: string[]; block?: string } {
  const why: string[] = [];
  if (treaty(s, a, b, kind)) return { v: 0, need: 0, why, block: 'すでに結んでいます' };
  if (atWar(s, a, b)) return { v: 0, need: 0, why, block: '交戦中です' };
  if (kind === 'fta' && !treaty(s, a, b, 'trade')) return { v: 0, need: 0, why, block: '先に貿易協定が必要です' };
  if (kind === 'alliance' && !treaty(s, a, b, 'defense')) return { v: 0, need: 0, why, block: '先に防衛条約が必要です' };
  if ((kind === 'trade' || kind === 'fta') && (sanctioned(s, a, b) || sanctioned(s, b, a))) return { v: 0, need: 0, why, block: '制裁を解除する必要があります' };
  let v = op(s, b, a) * 0.5 + trust(s, b, a) * 0.4 - bi(s, a, b) * 0.4 + mods(s, N(s, a)).dip;
  why.push(`評価 ${op(s, b, a).toFixed(0)}・信頼 ${trust(s, b, a).toFixed(0)}・緊張度 ${bi(s, a, b).toFixed(0)}`);
  if (kind === 'nap' && threat(s, b, a) > 40) { v += 12; why.push('こちらを脅威と見ているので、不可侵には前向き'); }
  if (kind === 'defense' || kind === 'alliance') {
    const common = alive(s).find((c) => c.id !== a && c.id !== b && threat(s, b, c.id) > 45 && threat(s, a, c.id) > 30);
    if (common) { v += 12; why.push(`${common.name}という共通の脅威がある`); }
    if (partners(s, b, ['alliance', 'defense']).some((x) => atWar(s, x, a))) { v -= 60; why.push('相手の同盟国と交戦している'); }
  }
  return { v, need: NEED[kind], why };
}
export function proposeTreaty(s: NationState, a: string, b: string, kind: TreatyKind): Res {
  const left = cdLeft(s, `prop:${kind}:${a}:${b}`);
  if (left > 0) return fail(cdMsg(left));
  const w = treatyWill(s, a, b, kind);
  if (w.block) return fail(w.block);
  if (b === s.player) {
    if (s.pending.some((p) => p.kind === 'treaty' && p.from === a && p.data?.kind === kind)) return fail('回答待ちです');
    setCd(s, `prop:${kind}:${a}:${b}`, TUNE.cd.propose * 2);
    addPending(s, { kind: 'treaty', due: s.m + 3, from: a, title: `${nm(s, a)}が${TREATY_NAME[kind]}を提案`, body: [`${nm(s, a)}が${TREATY_NAME[kind]}の締結を求めています。`, kind === 'defense' ? '防衛条約：どちらかが宣戦されたとき、もう一方に参戦の義務が生じます。' : kind === 'alliance' ? '同盟：防衛に加えて、相手が始めた戦争への参加も求められます。' : kind === 'nap' ? '不可侵条約：10年間、互いに宣戦できなくなります（破棄には3か月かかります）。' : '貿易が増え、互いの評価が上がります。'], opts: [{ k: 'accept', label: '締結する' }, { k: 'decline', label: '断る', note: '評価が少し下がる' }], data: { kind } });
    return { ok: true, msg: '提案を送りました' };
  }
  setCd(s, `prop:${kind}:${a}:${b}`, TUNE.cd.propose);
  if (w.v + (rnd(s) - 0.5) * 6 < w.need) { addOp(s, b, a, -1); return fail(`${nm(s, b)}は${TREATY_NAME[kind]}を断りました`, [...w.why, `応じる目安 ${w.need}（いま ${w.v.toFixed(0)}）`]); }
  signTreaty(s, a, b, kind);
  return { ok: true, msg: `${nm(s, b)}と${TREATY_NAME[kind]}を結びました`, why: w.why };
}
export function signTreaty(s: NationState, a: string, b: string, kind: TreatyKind) {
  addTreaty(s, kind, a, b, kind === 'nap' ? 120 : 0);
  const d = kind === 'alliance' ? 14 : kind === 'defense' ? 10 : 6;
  addOp(s, a, b, d); addOp(s, b, a, d); addTrust(s, a, b, d * 0.6); addTrust(s, b, a, d * 0.6);
  applyTension(s, { id: `treaty:${kind}:${a}:${b}:${s.m}`, kind: 'treaty', a, b, note: `${nm(s, a)}と${nm(s, b)}が${TREATY_NAME[kind]}を締結` });
  if (kind === 'defense' || kind === 'alliance') {
    // 軍事的な条約は、相手を脅威と見ている第三国を警戒させる
    for (const c of alive(s)) if (c.id !== a && c.id !== b && (threat(s, c.id, a) > 40 || threat(s, c.id, b) > 40)) { addThreat(s, c.id, a, 5); addThreat(s, c.id, b, 5); }
    if (a === s.player || b === s.player) s.ach.ally ??= s.m;
  }
  news(s, `${nm(s, a)}と${nm(s, b)}が${TREATY_NAME[kind]}を締結`, 'dip', 2, a);
  hist(s, `${nm(s, a)}と${nm(s, b)}が${TREATY_NAME[kind]}を締結`, 'treaty');
}
/** 条約の破棄（a から）。信頼が下がる。不可侵条約は破棄から宣戦まで待つ必要がある */
export function breakTreaty(s: NationState, a: string, b: string, kind: TreatyKind): Res {
  if (!treaty(s, a, b, kind)) return fail('その条約はありません');
  if (kind === 'truce') return fail('休戦条約は破棄できません（期間が終わるまで有効です）');
  dropTreaty(s, a, b, kind);
  if (kind === 'alliance' && treaty(s, a, b, 'defense')) { /* 同盟だけをやめ、防衛条約は残す */ }
  const big = kind === 'alliance' || kind === 'defense' || kind === 'nap';
  addTrust(s, b, a, big ? -30 : -8); addOp(s, b, a, big ? -22 : -8);
  if (big) for (const c of alive(s)) if (c.id !== a && c.id !== b) addTrust(s, c.id, a, -5);
  if (kind === 'nap') { setCd(s, `napwait:${a}:${b}`, TUNE.napWait); applyTension(s, { id: `napbreak:${a}:${b}:${s.m}`, kind: 'napBreak', a, b, note: `${nm(s, a)}が不可侵条約を破棄` }); addThreat(s, b, a, 20); }
  news(s, `${nm(s, a)}が${nm(s, b)}との${TREATY_NAME[kind]}を破棄`, 'dip', big ? 3 : 2, a);
  hist(s, `${nm(s, a)}が${nm(s, b)}との${TREATY_NAME[kind]}を破棄`, 'treaty');
  return { ok: true, msg: `${TREATY_NAME[kind]}を破棄しました${kind === 'nap' ? `（宣戦できるのは${TUNE.napWait}か月後から）` : ''}` };
}

export function sendAid(s: NationState, a: string, b: string, share = 0.001): Res {
  const left = cdLeft(s, `aid:${a}:${b}`);
  if (left > 0) return fail(cdMsg(left));
  const A = N(s, a), B = N(s, b), amt = A.gdp * share;
  if (A.treasury < amt) return fail('国庫が足りません');
  setCd(s, `aid:${a}:${b}`, TUNE.cd.aid);
  pay(A, amt, 'aid'); earn(B, amt, 'aid');
  const g = clamp((amt / B.gdp) * 4000, 2, 14);
  addOp(s, b, a, g); addTrust(s, b, a, g * 0.4);
  if (!atWar(s, a, b)) applyTension(s, { id: `aid:${a}:${b}:${s.m}`, kind: 'aid', a, b, note: `${A.name}が${B.name}を支援` });
  news(s, `${A.name}が${B.name}に経済・人道支援`, 'dip', 1, a);
  return { ok: true, msg: `支援を送りました（相手の評価 +${g.toFixed(0)}）` };
}

export function sanction(s: NationState, a: string, b: string): Res {
  if (sanctioned(s, a, b)) return fail('すでに制裁しています');
  if (treaty(s, a, b, 'alliance') || treaty(s, a, b, 'defense')) return fail('同盟国には制裁できません');
  const left = cdLeft(s, `sanc:${a}:${b}`);
  if (left > 0) return fail(cdMsg(left));
  setCd(s, `sanc:${a}:${b}`, TUNE.cd.sanction);
  s.sanctions.push({ from: a, to: b, start: s.m });
  for (const k of ['trade', 'fta'] as const) dropTreaty(s, a, b, k);
  addOp(s, b, a, -20); addTrust(s, b, a, -10); addThreat(s, b, a, 6);
  const t = applyTension(s, { id: `sanc:${a}:${b}:${s.m}`, kind: 'sanction', a, b, note: `${nm(s, a)}が${nm(s, b)}に経済制裁を発動` });
  news(s, `${nm(s, a)}が${nm(s, b)}に経済制裁を発動。二国間緊張度は${t ? `${t.bi[1].toFixed(0)}から${t.bi[2].toFixed(0)}へ` : '上昇'}`, 'dip', 2, a);
  hist(s, `${nm(s, a)}が${nm(s, b)}に経済制裁`, 'dip');
  return { ok: true, msg: '経済制裁を発動しました（二国間 +8・地域 +2・世界 +1）' };
}
export function liftSanction(s: NationState, a: string, b: string): Res {
  if (!sanctioned(s, a, b)) return fail('制裁していません');
  s.sanctions = s.sanctions.filter((x) => !(x.from === a && x.to === b));
  setCd(s, `sanc:${a}:${b}`, TUNE.cd.sanction);
  addOp(s, b, a, 8);
  applyTension(s, { id: `lift:${a}:${b}:${s.m}`, kind: 'liftSanction', a, b, note: `${nm(s, a)}が${nm(s, b)}への制裁を解除` });
  news(s, `${nm(s, a)}が${nm(s, b)}への制裁を解除`, 'dip', 1, a);
  return { ok: true, msg: '制裁を解除しました' };
}

export type Demand = 'cede' | 'pay' | 'lift';
export const DEMAND_NAME: Record<Demand, string> = { cede: '係争地の引き渡し', pay: '補償金の支払い', lift: '制裁の解除' };
/** 最後通告に相手が屈する気持ち（25以上で受諾） */
export function ultimatumWill(s: NationState, a: string, b: string, d: Demand): { v: number; why: string[] } {
  const A = N(s, a), B = N(s, b);
  const mine = power(s, A), theirs = power(s, B) + partners(s, b, ['defense', 'alliance']).reduce((x, id) => x + power(s, N(s, id)) * 0.6, 0);
  const ratio = mine / Math.max(1, theirs);
  const why = [`戦力比（同盟国を含む相手との比）${ratio.toFixed(2)}`];
  let v = (Math.min(ratio, 2.5) - 1) * 30 - B.aggr * 18 - (d === 'cede' ? 28 : d === 'pay' ? 8 : 2) + B.exh * 0.3;
  if (B.approval < 40) { v -= 6; why.push('弱腰と見られると政権がもたない'); }
  if (d === 'cede') why.push('領土の引き渡しは受け入れにくい');
  return { v, why };
}
export function ultimatum(s: NationState, a: string, b: string, d: Demand): Res {
  if (atWar(s, a, b)) return fail('すでに交戦中です');
  if (bi(s, a, b) < 40) return fail('緊張度が40（緊迫）に達していない相手には出せません');
  const left = cdLeft(s, `ult:${a}:${b}`);
  if (left > 0) return fail(cdMsg(left));
  const disp = hasDispute(s, a, b);
  if (d === 'cede' && !disp) return fail('係争中の地域がありません');
  if (d === 'lift' && !sanctioned(s, b, a)) return fail('相手はこちらを制裁していません');
  setCd(s, `ult:${a}:${b}`, TUNE.cd.ultimatum);
  const t = applyTension(s, { id: `ult:${a}:${b}:${s.m}`, kind: 'ultimatum', a, b, note: `${nm(s, a)}が${nm(s, b)}に最後通告（${DEMAND_NAME[d]}）` });
  addOp(s, b, a, -12); addThreat(s, b, a, 12);
  for (const c of alive(s)) if (c.id !== a && c.id !== b) addOp(s, c.id, a, -2);
  news(s, `${nm(s, a)}が${nm(s, b)}に最後通告（${DEMAND_NAME[d]}）。二国間緊張度は${t ? `${t.bi[1].toFixed(0)}から${t.bi[2].toFixed(0)}へ` : '上昇'}`, 'dip', 3, a);
  hist(s, `${nm(s, a)}が${nm(s, b)}に最後通告（${DEMAND_NAME[d]}）`, 'dip');
  if (b === s.player) {
    const B = N(s, b);
    addPending(s, { kind: 'ultimatum', due: s.m + 2, from: a, title: `${nm(s, a)}からの最後通告`, body: [
      `${nm(s, a)}が期限付きで要求を突きつけました：${DEMAND_NAME[d]}${d === 'cede' && disp ? `（${provName(disp.prov)}）` : d === 'pay' ? '（GDPの1%）' : ''}`,
      '受け入れなければ、相手は開戦の口実を得ます。ただし、すぐに戦争になるとは限りません。', '交渉（首脳会談）に持ち込むと、成功すれば通告は取り下げられます。',
    ], opts: [
      { k: 'talk', label: '首脳会談を申し入れて交渉する', note: `成功の見込みは外交の能力（${B.leader.skill.dip}）と相手の評価しだい` },
      { k: 'accept', label: '要求を受け入れる', note: d === 'cede' ? '地域を失う。支持率が大きく下がる' : d === 'pay' ? 'GDPの1%を支払う' : '制裁を解除する' },
      { k: 'reject', label: '拒否する', note: '相手に開戦の口実を与える', danger: true },
    ], data: { d, prov: disp?.prov ?? -1 } });
    return { ok: true, msg: '最後通告を送りました' };
  }
  const w = ultimatumWill(s, a, b, d);
  if (w.v + (rnd(s) - 0.5) * 8 >= 25) { acceptUltimatum(s, a, b, d, disp?.prov ?? -1); return { ok: true, msg: `${nm(s, b)}は要求を受け入れました`, why: w.why }; }
  setCd(s, `ultrej:${a}:${b}`, 12);
  hist(s, `${nm(s, b)}が${nm(s, a)}の最後通告を拒否（${w.why[0]}）`, 'ai');
  news(s, `${nm(s, b)}は${nm(s, a)}の最後通告を拒否`, 'dip', 2, b);
  return fail(`${nm(s, b)}は要求を拒否しました`, w.why);
}
export function acceptUltimatum(s: NationState, a: string, b: string, d: Demand, prov: number) {
  const A = N(s, a), B = N(s, b);
  if (d === 'cede' && prov >= 0 && s.owner[prov] === b) {
    const share = 1 / Math.max(1, s.owner.filter((o) => o === b).length);
    s.owner[prov] = a; s.ctrl[prov] = a; s.disputes = s.disputes.filter((x) => x.prov !== prov);
    const dp = B.pop * share, dg = B.gdp * share * 0.8;
    B.pop -= dp; A.pop += dp; B.gdp -= dg; A.gdp += dg;
    B.approval = clamp(B.approval - 15, 0, 100);
    hist(s, `${provName(prov)}が${B.name}から${A.name}へ（最後通告の受諾）`, 'nation');
  } else if (d === 'pay') { const amt = B.gdp * 0.01; pay(B, amt, 'tribute'); earn(A, amt, 'tribute'); B.approval = clamp(B.approval - 6, 0, 100); }
  else if (d === 'lift') { s.sanctions = s.sanctions.filter((x) => !(x.from === b && x.to === a)); B.approval = clamp(B.approval - 3, 0, 100); }
  applyTension(s, { id: `ultok:${a}:${b}:${s.m}`, kind: 'ultok', a, b, note: `${B.name}が要求を受諾`, d: [-12, -3, -1] });
  news(s, `${B.name}が${A.name}の要求を受け入れ、危機は回避された`, 'dip', 3, b);
}

/** 第三国として戦争を仲裁する。双方が応じれば一時停戦、強く望めば白紙講和 */
export function mediate(s: NationState, me: string, warId: number): Res {
  const w = activeWars(s).find((x) => x.id === warId);
  if (!w) return fail('その戦争は終わっています');
  if (sideOf(w, me)) return fail('当事国は仲裁できません');
  const left = cdLeft(s, `med:${me}:${warId}`);
  if (left > 0) return fail(cdMsg(left));
  setCd(s, `med:${me}:${warId}`, TUNE.cd.mediate);
  const a = leaderOf(w, 'atk'), d = leaderOf(w, 'def');
  if (op(s, a, me) < -30 || op(s, d, me) < -30) return fail('当事国の一方から信用されておらず、仲裁を受け入れてもらえません', ['双方の評価が −30 以上のときに仲裁できます']);
  const bonus = (N(s, me).leader.skill.dip - 50) / 5 + mods(s, N(s, me)).dip;
  const wa = peaceWill(s, w, a, emptyTerms(), true), wd = peaceWill(s, w, d, emptyTerms(), true);
  const va = wa.v + bonus, vd = wd.v + bonus;
  w.talks.push({ m: s.m, by: me, text: `${nm(s, me)}が仲裁`, ok: va >= TUNE.truceAt && vd >= TUNE.truceAt, why: [`${nm(s, a)}：${wa.why[0]}`, `${nm(s, d)}：${wd.why[0]}`] });
  if (va >= TUNE.peaceAt && vd >= TUNE.peaceAt) { endWar(s, w, emptyTerms(), '白紙講和', nm(s, me)); addOp(s, a, me, 6); addOp(s, d, me, 6); if (me === s.player) s.ach.mediator ??= s.m; return { ok: true, msg: '仲裁が実り、白紙の講和が成立しました', why: [...wa.why, ...wd.why] }; }
  if (va >= TUNE.truceAt && vd >= TUNE.truceAt && w.truce === null) { startTruce(s, w, TUNE.ceasefire, `${nm(s, me)}の仲裁`); if (me === s.player) s.ach.mediator ??= s.m; return { ok: true, msg: '仲裁が実り、一時停戦が成立しました', why: [...wa.why, ...wd.why] }; }
  return fail(`仲裁は不調でした（${va < vd ? nm(s, a) : nm(s, d)}が応じません）`, [`${nm(s, a)}：${wa.why.join('／')}`, `${nm(s, d)}：${wd.why.join('／')}`]);
}

/** 国際会議の開催。世界と自国の地域の緊張を下げる（年1回・緊張が20以上のとき） */
export function conference(s: NationState, a: string): Res {
  const left = cdLeft(s, `conf:${a}`);
  if (left > 0) return fail(cdMsg(left));
  if (s.wd < 20) return fail('世界緊張度が20（警戒）未満のときは、会議を開いても成果がありません');
  const A = N(s, a);
  setCd(s, `conf:${a}`, TUNE.cd.conference);
  pay(A, A.gdp * 0.0003, 'diplomacy');
  const p = clamp(0.45 + (A.leader.skill.dip - 50) / 150 + mods(s, A).dip / 80, 0.1, 0.9);
  if (rnd(s) >= p) return fail(`会議は共同声明をまとめられませんでした（成功の見込み ${(p * 100).toFixed(0)}%）`);
  const t = applyTension(s, { id: `conf:${a}:${s.m}`, kind: 'conference', a, b: a, note: `${A.name}が国際会議を開催`, mult: 1 });
  for (const c of alive(s)) if (c.id !== a) addOp(s, c.id, a, 2);
  news(s, `${A.name}の呼びかけで国際会議。世界緊張度は${t ? `${t.wd[1].toFixed(0)}から${t.wd[2].toFixed(0)}へ` : '低下'}`, 'world', 2, a);
  return { ok: true, msg: '国際会議が成功しました（世界 −4・地域 −3）' };
}

/** 領土問題の交渉。主張している側は主張を取り下げ、領有している側は補償金で解決を持ちかける */
export function territoryTalk(s: NationState, a: string, b: string): Res {
  const mine = s.disputes.find((d) => d.by === a && s.owner[d.prov] === b), theirs = s.disputes.find((d) => d.by === b && s.owner[d.prov] === a);
  if (!mine && !theirs) return fail('この国との間に領土問題はありません');
  const left = cdLeft(s, `terr:${a}:${b}`);
  if (left > 0) return fail(cdMsg(left));
  setCd(s, `terr:${a}:${b}`, 12);
  if (mine) {
    s.disputes = s.disputes.filter((d) => d !== mine);
    addOp(s, b, a, 18); addTrust(s, b, a, 12); addThreat(s, b, a, -15);
    N(s, a).approval = clamp(N(s, a).approval - 4, 0, 100);
    applyTension(s, { id: `terr:${a}:${b}:${s.m}`, kind: 'terr', a, b, note: `${nm(s, a)}が${provName(mine.prov)}の領有の主張を取り下げ`, d: [-12, -4, -1] });
    hist(s, `${nm(s, a)}が${provName(mine.prov)}の領有の主張を取り下げ`, 'dip');
    return { ok: true, msg: `${provName(mine.prov)}への主張を取り下げました（支持率 −4・相手の評価 +18）` };
  }
  const A = N(s, a), amt = A.gdp * 0.01;
  const v = op(s, b, a) * 0.5 + trust(s, b, a) * 0.3 - N(s, b).aggr * 30 + 10;
  if (v + (rnd(s) - 0.5) * 10 < 12) return fail(`${nm(s, b)}は補償金での解決を断りました`, [`相手の評価 ${op(s, b, a).toFixed(0)}・好戦性が高いほど応じにくい`]);
  if (A.treasury < amt) return fail('補償金（GDPの1%）を払う国庫がありません');
  pay(A, amt, 'settlement'); earn(N(s, b), amt, 'settlement');
  s.disputes = s.disputes.filter((d) => d !== theirs);
  addOp(s, b, a, 10); addThreat(s, a, b, -10);
  applyTension(s, { id: `terr:${a}:${b}:${s.m}`, kind: 'terr', a, b, note: `${provName(theirs!.prov)}の領土問題が補償金で解決`, d: [-12, -4, -1] });
  hist(s, `${provName(theirs!.prov)}の領土問題が解決（${nm(s, a)}が補償金）`, 'dip');
  return { ok: true, msg: '補償金の支払いで領土問題が解決しました' };
}

/** 同盟国の戦争に自分から加わる（条約のある側にだけ） */
export function joinAlly(s: NationState, me: string, warId: number): Res {
  const w = activeWars(s).find((x) => x.id === warId);
  if (!w) return fail('その戦争は終わっています');
  if (sideOf(w, me)) return fail('すでに参加しています');
  const d = leaderOf(w, 'def'), a = leaderOf(w, 'atk');
  const side = treaty(s, me, d, 'defense') || treaty(s, me, d, 'alliance') ? 'def' : treaty(s, me, a, 'alliance') ? 'atk' : null;
  if (!side) return fail('どちらの当事国とも、参戦の根拠になる条約がありません');
  if (!joinWar(s, w, me, side, '条約に基づく参戦')) return fail('相手側とも条約があるため参戦できません');
  return { ok: true, msg: `${w.name}に参戦しました` };
}
export { canReach };
