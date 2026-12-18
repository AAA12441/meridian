// 国家運営モード：宣戦布告・参戦・毎月の戦況・戦争疲弊・停戦・講和（プレイヤーとAI国家は同じ規則）
// 被害は統計として扱う（死亡・負傷・国内避難・国外流出を別々に数える。国内避難は総人口を減らさない）
import { NDEF, NEEDS_VOTE, provName, provsOf, dist, worldMap } from './data';
import { TUNE } from './content';
import {
  N, activeWars, addOp, addPending, addThreat, addTreaty, addTrust, atWar, canReach, cdLeft, clamp, deployable, dropTreaty, earn, enemiesIn, hist, leaderOf, mods, news, nm, op, partners, pay,
  power, quality, rnd, sanctioned, scoreFor, setCd, sideOf, threat, tradeDep, treaty, trust, warsOf, ymLabel, alive, isNeighbor,
} from './core';
import { applyTension, bi } from './tension';
import { applyLosses } from './arms/prod';
import { avgAvail, equipFor, fuelLoad, intelF, liftF, mobProt, type Theater } from './arms/force';
import type { FrontOrder, Nation, NationState, PeaceTerms, War, WarGoal, WarSide, WarStance } from './types';

export const GOAL_NAME: Record<WarGoal, string> = { territory: '領土問題の解決', ally: '同盟国の支援', independence: '独立の支援', demand: '相手国への要求', none: '理由を示さない' };
export const STANCE_NAME: Record<WarStance, string> = { defend: '防衛優先', hold: '現状維持', push: '目的達成の追求', ceasefire: '停戦優先' };

// ───── 宣戦の条件
export interface Block { why: string; fix: string; left?: number }
export function declareBlocks(s: NationState, a: string, b: string): Block[] {
  const out: Block[] = [];
  const A = N(s, a), B = N(s, b);
  if (a === b) return [{ why: '自国には宣戦できません', fix: '' }];
  if (!B.alive) return [{ why: `${B.name}はすでに存在しません`, fix: '' }];
  if (!A.alive) return [{ why: '自国が存在しません', fix: '' }];
  if (atWar(s, a, b)) return [{ why: `${B.name}とはすでに交戦中です`, fix: '安全保障の「戦争」から状況を確認できます' }];
  const tr = treaty(s, a, b, 'truce');
  if (tr) out.push({ why: `休戦条約の期間中です`, fix: '期間が終わるまで宣戦できません', left: Math.max(0, tr.end - s.m) });
  if (treaty(s, a, b, 'alliance') || treaty(s, a, b, 'defense')) out.push({ why: `${B.name}とは同盟・防衛条約を結んでいます`, fix: '外交の画面で条約を破棄する必要があります（信頼が大きく下がります）' });
  if (treaty(s, a, b, 'nap')) out.push({ why: '不可侵条約を結んでいます', fix: `外交の画面で破棄し、${TUNE.napWait}か月待つ必要があります` });
  const nw = cdLeft(s, `napwait:${a}:${b}`);
  if (nw > 0) out.push({ why: '不可侵条約を破棄した直後です', fix: '待機期間が終わるまで宣戦できません', left: nw });
  if (!canReach(a, b)) out.push({ why: `${B.name}は遠く、軍を送れません`, fix: '隣国か、近い海をはさんだ国にだけ宣戦できます' });
  const easy = a === s.player && !!s.sandbox?.easyWar;
  if (NEEDS_VOTE[A.gov] && !easy && !((s.auth[`${a}:${b}`] ?? -1) >= s.m)) out.push({ why: '議会の開戦決議がありません', fix: '外交の画面から「議会に開戦決議を提出」してください' });
  return out;
}
export const hasDispute = (s: NationState, a: string, b: string) => s.disputes.find((d) => d.by === a && s.owner[d.prov] === b);

/** 開戦理由の正当性（0〜0.9）。低いほど信頼の低下・国内の反発・制裁の危険が大きい */
export function justification(s: NationState, a: string, b: string, goal: WarGoal): { v: number; why: string[] } {
  const why: string[] = [];
  let v = 0.05;
  if (goal === 'territory') { if (hasDispute(s, a, b)) { v = 0.45; why.push('係争中の地域がある'); } else { v = 0.12; why.push('領有を主張する根拠が乏しい'); } }
  else if (goal === 'independence') { v = 0.28; why.push('独立の支援を掲げる'); }
  else if (goal === 'demand') { v = 0.18; why.push('要求を通すための開戦'); }
  else if (goal === 'ally') { v = 0.55; why.push('条約に基づく支援'); }
  else why.push('理由を示していない');
  if (cdLeft(s, `ultrej:${a}:${b}`) > 0) { v += 0.15; why.push('最後通告が拒否された'); }
  if (sanctioned(s, b, a)) { v += 0.08; why.push('相手から制裁を受けている'); }
  if (threat(s, a, b) > 60) { v += 0.08; why.push('相手の脅威が大きい'); }
  return { v: clamp(v, 0, 0.9), why };
}
/** 議会の賛成の見込み（%）。乱数を除いた値 */
export function voteSupport(s: NationState, a: string, b: string, goal: WarGoal): number {
  const A = N(s, a);
  return clamp(22 + justification(s, a, b, goal).v * 45 + threat(s, a, b) * 0.25 + bi(s, a, b) * 0.2 + (A.approval - 50) * 0.3 - A.exh * 0.3 - (warsOf(s, a).length ? 12 : 0), 2, 98);
}
/** 議会に開戦決議を提出する（可決なら一定期間だけ宣戦できる。否決なら再提出まで待つ） */
export function requestVote(s: NationState, a: string, b: string, goal: WarGoal): { ok: boolean; msg: string; support: number } {
  const left = cdLeft(s, `vote:${a}:${b}`);
  if (left > 0) return { ok: false, msg: `再提出まであと${left}か月`, support: 0 };
  const sup = clamp(voteSupport(s, a, b, goal) + (rnd(s) - 0.5) * 10, 0, 100);
  setCd(s, `vote:${a}:${b}`, TUNE.cd.vote);
  if (sup >= 50) {
    s.auth[`${a}:${b}`] = s.m + TUNE.authMonths;
    hist(s, `${nm(s, a)}議会が${nm(s, b)}への開戦決議を可決（賛成${sup.toFixed(0)}%）`, 'pol');
    news(s, `${nm(s, a)}の議会が${nm(s, b)}への開戦決議を可決（賛成${sup.toFixed(0)}%）`, 'pol', 3, a);
    // 決議そのものが相手を警戒させる
    addThreat(s, b, a, 10); addOp(s, b, a, -8);
    return { ok: true, msg: `可決（賛成${sup.toFixed(0)}%）。${TUNE.authMonths}か月のあいだ宣戦できます`, support: sup };
  }
  N(s, a).approval = clamp(N(s, a).approval - 2, 0, 100);
  hist(s, `${nm(s, a)}議会が${nm(s, b)}への開戦決議を否決（賛成${sup.toFixed(0)}%）`, 'pol');
  return { ok: false, msg: `否決（賛成${sup.toFixed(0)}%）。${TUNE.cd.vote}か月は再提出できません`, support: sup };
}

// ───── 同盟国の判断
export type AllyAct = 'join' | 'support' | 'neutral' | 'refuse';
/** x が、caller の側で enemy との戦争に加わるかの判断（乱数なしの値と理由） */
export function joinScore(s: NationState, x: string, caller: string, enemy: string, defensive: boolean, just: number): { v: number; why: string[]; blocked?: string } {
  const X = N(s, x), why: string[] = [];
  if (treaty(s, x, enemy, 'alliance') || treaty(s, x, enemy, 'defense')) return { v: 0, why: ['相手側とも同盟・防衛条約がある'], blocked: '両方と条約があるため中立' };
  let v = trust(s, x, caller) * 0.35 + op(s, x, caller) * 0.2 - op(s, x, enemy) * 0.15;
  why.push(`${nm(s, caller)}への信頼 ${trust(s, x, caller).toFixed(0)}`);
  if (defensive) { v += 22; why.push('防衛の義務がある'); } else { v += just * 20 - 8; why.push(just < 0.3 ? '開戦理由が弱い' : '攻撃への参加'); }
  if (treaty(s, x, enemy, 'nap')) { v -= 35; why.push('相手と不可侵条約がある'); }
  const mine = power(s, X) + power(s, N(s, caller)), theirs = power(s, N(s, enemy));
  if (mine < theirs * 0.8) { v -= 14; why.push('戦力で不利'); }
  if (X.approval < 40) { v -= 10; why.push('国内の支持率が低い'); }
  if (X.exh > 20) { v -= X.exh * 0.4; why.push('戦争疲弊が残っている'); }
  if (warsOf(s, x).length) { v -= 25; why.push('別の戦争を抱えている'); }
  const dep = tradeDep(s, x, enemy);
  if (dep > 0.08) { v -= dep * 80; why.push(`${nm(s, enemy)}との貿易に頼っている`); }
  if (!canReach(x, enemy) && dist(x, enemy) > 24) { v -= 10; why.push('遠い'); }
  v += (X.aggr - 0.4) * 12;
  return { v, why };
}
export const actOf = (v: number): AllyAct => (v >= 45 ? 'join' : v >= 30 ? 'support' : v >= 15 ? 'neutral' : 'refuse');
export const ACT_NAME: Record<AllyAct, string> = { join: '参戦', support: '経済支援', neutral: '中立', refuse: '拒否' };

/** 確定前の予想参戦国（推定）。根拠つき */
export function expectedJoiners(s: NationState, a: string, b: string, goal: WarGoal) {
  const j = justification(s, a, b, goal).v;
  const out: { id: string; side: 'atk' | 'def'; act: AllyAct; why: string[] }[] = [];
  for (const x of partners(s, b, ['defense', 'alliance'])) if (x !== a) { const r = joinScore(s, x, b, a, true, j); out.push({ id: x, side: 'def', act: r.blocked ? 'neutral' : actOf(r.v), why: r.why }); }
  for (const x of partners(s, a, ['alliance'])) if (x !== b && !out.some((o) => o.id === x)) { const r = joinScore(s, x, a, b, false, j); out.push({ id: x, side: 'atk', act: r.blocked ? 'neutral' : actOf(r.v), why: r.why }); }
  return out;
}

/** 宣戦の確認画面に出す見通し（確定している事項と推定を分ける。状態は変えない） */
export function declarePreview(s: NationState, a: string, b: string, goal: WarGoal) {
  const A = N(s, a), j = justification(s, a, b, goal);
  const base = (A.gdp / 12) * TUNE.warCost;
  const others = alive(s).filter((n) => n.id !== a && n.id !== b);
  const sancRisk = others.filter((c) => j.v < 0.3 && op(s, c.id, a) - reactOp(s, c.id, a, b, j.v) < -35 && c.coop > 0.5).map((c) => c.id);
  return {
    just: j, initCost: A.gdp * 0.003, monthly: [base * 0.85, (A.gdp / 12) * (TUNE.warCost + TUNE.warCostMob * 2) * 1.3] as [number, number],
    stock: { ...A.stock }, stockMonths: Math.min(A.stock.fuel, A.stock.arms) / 0.3,
    tradeLoss: tradeDep(s, a, b), apprDelta: -(1 - j.v) * 8, joiners: expectedJoiners(s, a, b, goal), sancRisk,
    vote: NEEDS_VOTE[A.gov] ? { need: true, ok: (s.auth[`${a}:${b}`] ?? -1) >= s.m, until: s.auth[`${a}:${b}`] ?? -1 } : { need: false, ok: true, until: -1 },
  };
}
/** 第三国 c の a への評価の下がり幅（開戦理由・距離・条約・貿易の依存で変わる） */
function reactOp(s: NationState, c: string, a: string, b: string, just: number): number {
  let w = NDEF[c].region === NDEF[b].region ? 1 : 0.5;
  if (treaty(s, c, b, 'alliance') || treaty(s, c, b, 'defense')) w *= 1.6;
  if (treaty(s, c, a, 'alliance') || treaty(s, c, a, 'defense')) w *= 0.3;
  w *= 1 - 0.5 * clamp(tradeDep(s, c, a) / 0.2, 0, 1);
  return (6 + 18 * (1 - just)) * w;
}

function snapshot(s: NationState): string { return JSON.stringify(s); }
function restore(s: NationState, snap: string) { const o = JSON.parse(snap); for (const k of Object.keys(s)) delete (s as unknown as Record<string, unknown>)[k]; Object.assign(s, o); }

export interface DeclareResult { ok: boolean; msg: string; war?: War; blocks?: Block[] }
/**
 * 宣戦布告を確定する。条件を再検証し、失敗したら何も変えない（途中で失敗したら元に戻す）。
 * 戦争ID・参加国・外交状態・初期費用・貿易の制限・緊張度・国内の反応・参戦の要請・速報・年表を一括で反映する。
 * 同じ相手への二重の確定は「すでに交戦中」で止まる（費用・緊張・速報は一度だけ）
 */
export function declareWar(s: NationState, a: string, b: string, goal: WarGoal, reason = ''): DeclareResult {
  const blocks = declareBlocks(s, a, b);
  if (blocks.length) return { ok: false, msg: blocks[0].why, blocks };
  const snap = snapshot(s);
  try {
    const A = N(s, a), B = N(s, b), j = justification(s, a, b, goal);
    const d = hasDispute(s, a, b);
    const w: War = {
      id: ++s.ids, name: `${A.name}・${B.name}戦争`, start: s.m, end: null, goal, reason: reason || j.why.join('・'), just: j.v, target: goal === 'territory' && d ? d.prov : null,
      sides: [mkSide(s, a, 'atk'), mkSide(s, b, 'def')], score: 0, truce: null, truceBreaks: 0, talks: [], months: [], reactions: [],
    };
    s.wars.push(w);
    delete s.auth[`${a}:${b}`];
    pay(A, A.gdp * 0.003, 'warinit');
    sideOf(w, a)!.cost += A.gdp * 0.003;
    for (const k of ['trade', 'fta', 'research'] as const) dropTreaty(s, a, b, k);
    addOp(s, b, a, -60); addTrust(s, b, a, -45); addThreat(s, b, a, 45); addOp(s, a, b, -25);
    A.approval = clamp(A.approval - (1 - j.v) * 8, 0, 100);
    A.lastWar = B.lastWar = s.m; A.decl.push(s.m);
    if (B.mob < 1) { B.mobTo = 1; B.mobT = 1; }
    const t = applyTension(s, { id: `war:${w.id}`, kind: 'declare', a, b, note: `${A.name}が${B.name}に宣戦布告` });
    // 第三国の反応（国ごとに別。直接の関係が薄い国どうしの二国間緊張度は上げない）
    for (const c of alive(s)) {
      if (c.id === a || c.id === b) continue;
      const dOp = reactOp(s, c.id, a, b, j.v);
      addOp(s, c.id, a, -dOp); addTrust(s, c.id, a, -8 * (1 - j.v) * (dOp / 12)); addThreat(s, c.id, a, (isNeighbor(c.id, a) ? 14 : 6) * (1 - j.v * 0.5));
      let act = '静観', why = `評価 ${(-dOp).toFixed(0)}`;
      if (c.id !== s.player) {
        if (j.v < 0.3 && op(s, c.id, a) < -35 && c.coop > 0.5 && !sanctioned(s, c.id, a) && !treaty(s, c.id, a, 'alliance')) {
          s.sanctions.push({ from: c.id, to: a, start: s.m });
          applyTension(s, { id: `sanc:${w.id}:${c.id}`, kind: 'sanction', a: c.id, b: a, note: `${c.name}が${A.name}に制裁`, mult: 0.5 });
          act = '制裁'; why = '開戦理由が弱く、評価が大きく下がった';
        } else if (dOp > 14) { act = '非難'; why = '開戦に反対を表明'; }
        else if (treaty(s, c.id, a, 'alliance')) { act = '理解'; why = '同盟国として理解を示す'; }
      }
      w.reactions.push({ id: c.id, act, why });
    }
    news(s, `【速報】${A.name}が${B.name}に宣戦布告。世界緊張度は${t ? t.wd[1].toFixed(0) : '—'}から${s.wd.toFixed(0)}へ`, 'war', 3, a);
    hist(s, `${A.name}が${B.name}に宣戦布告（${GOAL_NAME[goal]}）`, 'war', String(w.id));
    callAllies(s, w);
    if (b === s.player) {
      addPending(s, { kind: 'wardecl', due: s.m + 1, from: a, war: w.id, title: `${A.name}が宣戦を布告しました`, body: [
        `${A.name}が${B.name}に宣戦を布告しました。開戦の責任は${A.name}にあります。`, `相手の掲げる目的：${GOAL_NAME[goal]}${w.target !== null ? `（${provName(w.target)}）` : ''}`, `これまでの経緯：${w.reason}`,
        `二国間緊張度は${t ? t.bi[1].toFixed(0) : '—'}から${t ? t.bi[2].toFixed(0) : '—'}になりました。同盟国への支援の要請は自動で送られます。`,
      ], opts: [
        { k: 'emergency', label: '緊急予算を組み、部分動員で防衛する', note: '動員の一時費用がかかる。準備に1か月' },
        { k: 'protect', label: '国民保護を優先し、防衛に徹する', note: '住民の被害を抑える。戦況は守りに徹する' },
        { k: 'talk', label: 'すぐに停戦を申し入れる', note: '相手が応じるとは限らない' },
      ] });
    }
    return { ok: true, msg: `${B.name}に宣戦を布告しました`, war: w };
  } catch (e) {
    restore(s, snap);
    return { ok: false, msg: `宣戦の処理に失敗したため、何も変更していません（${(e as Error).message}）` };
  }
}
const mkSide = (s: NationState, id: string, side: 'atk' | 'def'): WarSide => ({ id, side, joined: s.m, stance: side === 'atk' ? 'push' : 'defend', cost: 0, dead: 0, wounded: 0, displaced: 0, civ: 0 });

/** 開戦した当事国の条約の相手にだけ要請する（参戦した国の同盟国へは連鎖させない＝無限の参戦を防ぐ） */
function callAllies(s: NationState, w: War) {
  const a = leaderOf(w, 'atk'), b = leaderOf(w, 'def');
  const calls: { x: string; caller: string; enemy: string; side: 'atk' | 'def'; def: boolean; kind: string }[] = [];
  for (const x of partners(s, b, ['defense', 'alliance'])) calls.push({ x, caller: b, enemy: a, side: 'def', def: true, kind: treaty(s, x, b, 'alliance') ? 'alliance' : 'defense' });
  for (const x of partners(s, a, ['alliance'])) calls.push({ x, caller: a, enemy: b, side: 'atk', def: false, kind: 'alliance' });
  const seen = new Set<string>([a, b]);
  for (const c of calls) {
    if (seen.has(c.x)) continue; // 同じ国が両方の陣営に入らない
    seen.add(c.x);
    if (c.x === s.player) {
      addPending(s, { kind: 'allycall', due: s.m + 2, from: c.caller, war: w.id, title: `${nm(s, c.caller)}から参戦の要請`, body: [
        `${nm(s, c.caller)}が、${c.kind === 'alliance' ? '同盟' : '防衛条約'}に基づいて${nm(s, c.enemy)}との戦争への支援を求めています。`,
        c.def ? '相手から宣戦された防衛の戦争です（条約の参戦義務にあたります）。' : '相手国への攻撃への参加の要請です（防衛条約の義務ではありません）。',
        '拒否すると、条約に応じて信用が下がります。',
      ], opts: [
        { k: 'join', label: `${nm(s, c.enemy)}との戦争に参戦する`, note: '参戦すると新しい敵対関係の緊張度が上がる', danger: true },
        { k: 'support', label: '経済支援だけを行う', note: 'GDPの0.2%を送る' }, { k: 'neutral', label: '中立を保ち、仲裁を申し出る', note: '信頼が少し下がる' }, { k: 'refuse', label: '要請を拒否する', note: '信頼が大きく下がる' },
      ], data: { side: c.side, def: c.def, kind: c.kind } });
      continue;
    }
    const r = joinScore(s, c.x, c.caller, c.enemy, c.def, w.just);
    const act = r.blocked ? 'neutral' : actOf(r.v + (rnd(s) - 0.5) * 8);
    allyRespond(s, w, c.x, c.caller, c.side, act, c.kind, r.why.slice(0, 3).join('・'));
  }
}
/** 同盟国の回答を反映する（プレイヤーの回答も同じ処理） */
export function allyRespond(s: NationState, w: War, x: string, caller: string, side: 'atk' | 'def', act: AllyAct, kind: string, why: string) {
  if (w.end !== null || sideOf(w, x)) return;
  const X = N(s, x), k = kind === 'alliance' ? 1 : 0.6;
  if (act === 'join') joinWar(s, w, x, side, why);
  else if (act === 'support') {
    const amt = X.gdp * 0.002;
    pay(X, amt, 'aid'); earn(N(s, caller), amt, 'aid');
    addTrust(s, caller, x, -4 * k); addOp(s, caller, x, 4);
    news(s, `${X.name}は${nm(s, caller)}に経済支援を表明（参戦はしない）`, 'dip', 2, x);
  } else if (act === 'neutral') {
    addTrust(s, caller, x, -12 * k); addOp(s, caller, x, -6 * k);
    news(s, `${X.name}は中立を表明し、仲裁を申し出た`, 'dip', 2, x);
  } else {
    addTrust(s, caller, x, -25 * k); addOp(s, caller, x, -18 * k);
    for (const o of alive(s)) if (o.id !== x && o.id !== caller) addTrust(s, o.id, x, -3 * k);
    news(s, `${X.name}は${nm(s, caller)}の参戦要請を拒否。条約への信用が揺らぐ`, 'dip', 2, x);
  }
  w.reactions = w.reactions.filter((r) => r.id !== x);
  w.reactions.push({ id: x, act: ACT_NAME[act], why });
  hist(s, `${X.name}：${nm(s, caller)}の要請に「${ACT_NAME[act]}」（${why}）`, 'ai', String(w.id));
}
/** 第三国の参戦。地域・世界への加算は参戦イベントごとに1回。二国間は新しい敵対関係ごとに加算 */
export function joinWar(s: NationState, w: War, x: string, side: 'atk' | 'def', why = ''): boolean {
  if (w.end !== null || sideOf(w, x)) return false;
  const foes = w.sides.filter((q) => q.side !== side).map((q) => q.id);
  if (foes.some((f) => treaty(s, x, f, 'alliance') || treaty(s, x, f, 'defense'))) return false;
  w.sides.push({ ...mkSide(s, x, side), stance: 'hold' });
  const X = N(s, x);
  X.lastWar = s.m;
  if (X.mob < 1) { X.mobTo = 1; X.mobT = TUNE.mobPrep[1]; }
  foes.forEach((f, i) => {
    applyTension(s, { id: `join:${w.id}:${x}:${f}`, kind: 'join', a: x, b: f, note: `${X.name}が参戦（${nm(s, f)}と敵対）`, d: i === 0 ? undefined : [25, 0, 0] });
    addOp(s, f, x, -40); addOp(s, x, f, -25); addTrust(s, f, x, -30); addThreat(s, f, x, 30);
    for (const k of ['trade', 'fta', 'research', 'nap'] as const) dropTreaty(s, x, f, k);
  });
  news(s, `【速報】${X.name}が${w.name}に参戦（${side === 'atk' ? leaderName(s, w, 'atk') : leaderName(s, w, 'def')}の側）`, 'war', 3, x);
  hist(s, `${X.name}が${w.name}に参戦${why ? `（${why}）` : ''}`, 'war', String(w.id));
  return true;
}
const leaderName = (s: NationState, w: War, side: 'atk' | 'def') => nm(s, leaderOf(w, side));

// ───── 動員
export function setMobilization(s: NationState, id: string, to: 0 | 1 | 2): { ok: boolean; msg: string } {
  const n = N(s, id);
  if (to === n.mobTo && to === n.mob) return { ok: false, msg: 'すでにその段階です' };
  if (to > n.mob) {
    n.mobTo = to; n.mobT = TUNE.mobPrep[to] - TUNE.mobPrep[n.mob];
    pay(n, n.gdp * (TUNE.mobFee[to] - TUNE.mobFee[n.mob]), 'mobilize');
    if (to === 2) {
      // 大規模動員は、緊張している相手との緊張度を上げる（月ごとに1回）
      const rival = alive(s).filter((o) => o.id !== id && canReach(id, o.id) && !atWar(s, id, o.id)).sort((p, q) => bi(s, id, q.id) - bi(s, id, p.id))[0];
      if (rival && bi(s, id, rival.id) >= 20) applyTension(s, { id: `mob:${id}:${s.m}`, kind: 'mobilize', a: id, b: rival.id, note: `${n.name}が大規模な動員を開始` });
      for (const o of alive(s)) if (o.id !== id && canReach(o.id, id)) addThreat(s, o.id, id, 8);
    }
    news(s, `${n.name}が${to === 2 ? '総動員' : '部分動員'}を発令（準備に${n.mobT}か月）`, 'war', 2, id);
    return { ok: true, msg: `${to === 2 ? '総動員' : '部分動員'}を発令しました。準備に${n.mobT}か月かかります` };
  }
  // 段階的な解除：1段階ずつ、2か月かけて
  n.mobTo = (n.mob - 1) as 0 | 1; n.mobT = 2;
  return { ok: true, msg: '動員の解除を始めました（2か月）' };
}
function mobTick(s: NationState, n: Nation) {
  if (n.mobTo === n.mob) return;
  if (--n.mobT > 0) return;
  if (n.mobTo < n.mob) { const back = n.mil.reserve * 0.45; n.recon = { demob: (n.recon?.demob ?? 0) + back, until: s.m + 36 }; }
  n.mob = n.mobTo;
}

// ───── 毎月の戦況
// ───── 戦線（相手国ごと）。位置は地域の中心だけを使う（部隊の座標は作らない）
export const theaterOf = (a: string, b: string): Theater => (isNeighbor(a, b) ? 'land' : 'sea');
/** その国がこの戦争で向き合う相手（届く相手。いなければ相手側の代表） */
export function frontsOf(s: NationState, w: War, id: string): string[] {
  const me = sideOf(w, id);
  if (!me) return [];
  const foes = w.sides.filter((x) => x.side !== me.side).map((x) => x.id);
  const near = foes.filter((e) => canReach(id, e) || canReach(e, id));
  return near.length ? near : [leaderOf(w, me.side === 'atk' ? 'def' : 'atk')];
}
export interface FrontPlan { e: string; sh: number; st: WarStance; ai: boolean; th: Theater }
/** 戦線ごとの配分と方針。指示がなければ、戦争全体の方針で相手の代表に全部を向ける（従来と同じ）。合計は1以下に収める */
export function frontPlan(s: NationState, w: War, st: WarSide): FrontPlan[] {
  const fs = frontsOf(s, w, st.id), lead = leaderOf(w, st.side === 'atk' ? 'def' : 'atk');
  const main = fs.includes(lead) ? lead : fs[0];
  let out: FrontPlan[];
  if (st.fr && fs.some((e) => st.fr![e])) out = fs.map((e) => { const o = st.fr![e]; return { e, sh: o ? clamp(o.sh, 0, 1) : 0, st: o && !o.ai ? o.st : st.stance, ai: o ? o.ai : true, th: theaterOf(st.id, e) }; });
  else out = fs.map((e) => ({ e, sh: e === main ? 1 : 0, st: st.stance, ai: true, th: theaterOf(st.id, e) }));
  const sum = out.reduce((a, x) => a + x.sh, 0);
  if (sum > 1) for (const x of out) x.sh /= sum;
  return out;
}
/** 戦線の指示を書く（配分の合計が1を超えないように、ほかの戦線を同じ割合で詰める）。この戦争の参加国だけ */
export function setFrontOrder(s: NationState, w: War, id: string, e: string, o: Partial<FrontOrder>): { ok: boolean; msg: string } {
  const st = sideOf(w, id);
  if (!st || w.end !== null) return { ok: false, msg: 'この戦争に参加していません' };
  const fs = frontsOf(s, w, id);
  if (!fs.includes(e)) return { ok: false, msg: 'その相手との戦線はありません' };
  const cur = frontPlan(s, w, st);
  const fr: Record<string, FrontOrder> = {};
  for (const x of cur) fr[x.e] = { sh: x.sh, st: st.fr?.[x.e]?.st ?? x.st, ai: st.fr?.[x.e]?.ai ?? false };
  const me = fr[e];
  if (o.st) { me.st = o.st; me.ai = false; }
  if (o.ai !== undefined) me.ai = o.ai;
  if (o.sh !== undefined) {
    me.sh = clamp(o.sh, 0, 1);
    const others = fs.filter((x) => x !== e), osum = others.reduce((a, x) => a + fr[x].sh, 0);
    if (osum + me.sh > 1 && osum > 0) for (const x of others) fr[x].sh *= (1 - me.sh) / osum;
  }
  for (const x of fs) fr[x].sh = Math.round(fr[x].sh * 100) / 100;
  st.fr = fr;
  return { ok: true, msg: '戦線の指示を変更しました' };
}
const useF = (st: WarStance) => (st === 'push' ? 0.4 : st === 'defend' ? 0.2 : 0.28);
/** 戦費の係数（方針の配分の重みつき。economy.ts が使う） */
export function costF(s: NationState, w: War, st: WarSide): number {
  const k = (x: WarStance) => (x === 'push' ? 1.3 : x === 'defend' ? 0.85 : 1);
  if (!st.fr) return k(st.stance);
  const pl = frontPlan(s, w, st);
  const sum = pl.reduce((a, x) => a + x.sh, 0);
  return pl.reduce((a, x) => a + x.sh * k(x.st), 0) + (1 - sum) * 0.7;
}
export interface ForceOut { f: number; push: number; hold: number; loss: number; use: number; eq: number; th: Theater; plan: FrontPlan[] }
/**
 * その国がこの戦争に出している戦力。装備は機種別の稼働数から（arms/force.ts の equipFor。戦域ごと）。
 * 燃料の不足は稼働率に入っているので、ここの補給の係数には弾薬だけを使う（同じ減少を二度掛けない）
 */
function force(s: NationState, n: Nation, st: WarSide, onOwnSoil: boolean, w: War): ForceOut {
  const nw = Math.max(1, warsOf(s, n.id).filter((x) => x.truce === null).length); // 同じ人員を複数の戦争に重ねて割り当てない
  const supply = n.arm ? clamp(0.5 + n.stock.arms / 6, 0.5, 1) : clamp(0.5 + Math.min(n.stock.fuel, n.stock.arms) / 6, 0.5, 1);
  const def = mods(s, n).def;
  const base = (deployable(n) / nw) * supply * (0.6 + n.mil.morale / 250) * (1 - n.exh / 250) * Math.pow(n.gdp / 1e14, 0.12) * (onOwnSoil ? 1.3 : 1) * intelF(s, n);
  const q = (th: Theater) => (0.4 + n.mil.train / 100) * (0.4 + clamp(equipFor(s, n, th) + def, 0, 100) / 100);
  const plan = frontPlan(s, w, st);
  const o: ForceOut = { f: 0, push: 0, hold: 0, loss: 0, use: 0, eq: 0, th: 'land', plan };
  let sum = 0, top = -1;
  for (const p of plan) {
    if (p.sh <= 0) continue;
    const mp = mobProt(s, n, p.th), fi = p.sh * base * q(p.th) * (p.st === 'ceasefire' ? 0.85 : 1);
    o.f += fi; o.push += fi * pushF(p.st) * mp.mob; o.hold += fi * holdF(p.st); o.loss += p.sh * lossF(p.st) * mp.prot; o.use += p.sh * useF(p.st); o.eq += p.sh * equipFor(s, n, p.th);
    sum += p.sh;
    if (p.sh > top) { top = p.sh; o.th = p.th; }
  }
  // 配分していない分は後方の予備：守りに半分だけ効き、損耗と消費は少ない
  const idle = Math.max(0, 1 - sum);
  if (idle > 0.001) { const fi = idle * base * q('gen') * 0.5; o.f += fi; o.hold += fi; o.loss += idle * 0.2; o.use += idle * 0.1; o.eq += idle * equipFor(s, n, 'gen'); }
  return o;
}
const pushF = (st: WarStance) => (st === 'push' ? 1.2 : st === 'hold' ? 0.9 : st === 'defend' ? 0.35 : 0.3);
const holdF = (st: WarStance) => (st === 'defend' ? 1.25 : st === 'hold' ? 1 : st === 'push' ? 0.9 : 1.05);
const lossF = (st: WarStance) => (st === 'push' ? 1.3 : st === 'defend' ? 0.75 : st === 'ceasefire' ? 0.7 : 1);

/** 占領の順番：係争地 → 攻める側に近い地域 */
export function provOrder(s: NationState, of: string, from: string, target: number | null): number[] {
  const m = worldMap(), f = NDEF[from];
  const ps = provsOf(of).filter((p) => s.owner[p] === of);
  ps.sort((p, q) => (p === target ? -1 : q === target ? 1 : Math.hypot(m.px[p] - f.x, m.py[p] - f.y) - Math.hypot(m.px[q] - f.x, m.py[q] - f.y)));
  return ps;
}
export const occCount = (sc: number) => (sc >= 80 ? 3 : sc >= 50 ? 2 : sc >= 25 ? 1 : 0);

export function warMonth(s: NationState, w: War) {
  if (w.end !== null) return;
  const A = leaderOf(w, 'atk'), D = leaderOf(w, 'def');
  for (const st of w.sides) mobTick(s, N(s, st.id));
  if (w.truce !== null) {
    if (s.m >= w.truce) truceExpire(s, w);
    return;
  }
  const why: string[] = [];
  const atkOnOwn = w.score < -20, defOnOwn = w.score > -20;
  let fa = 0, fd = 0, pa = 0, pd = 0, ha = 0, hd = 0;
  const FO: Record<string, ForceOut> = {};
  for (const st of w.sides) {
    const n = N(s, st.id), own = st.side === 'atk' ? atkOnOwn && st.id === A : defOnOwn && st.id === D;
    const r = FO[st.id] = force(s, n, st, own, w);
    if (st.side === 'atk') { fa += r.f; pa += r.push; ha += r.hold; } else { fd += r.f; pd += r.push; hd += r.hold; }
  }
  // 攻める力と守る力を別に比べる（防衛優先どうしなら戦線は動かない）
  const up = 8 * Math.log(Math.max(0.05, pa) / Math.max(0.05, hd)), down = 8 * Math.log(Math.max(0.05, pd) / Math.max(0.05, ha));
  let delta = Math.max(0, up) - Math.max(0, down) + (rnd(s) - 0.5) * 4;
  delta = clamp(delta, -7, 7);
  const before = w.score;
  w.score = clamp(w.score + delta, -100, 100);
  why.push(fa > fd * 1.15 ? '攻撃側の戦力が上回る' : fd > fa * 1.15 ? '防衛側の戦力が上回る' : '戦力は拮抗');
  const sA = N(s, A), sD = N(s, D);
  for (const x of [sA, sD]) {
    if (x.stock.arms < 3) why.push(`${x.name}の弾薬が不足`);
    if (x.stock.fuel < 1.2) why.push(`${x.name}は燃料不足で装備の稼働が低下`);
    else if (x.arm && x.arm.rdy < 0.75) why.push(`${x.name}は整備費の不足で装備の稼働が低下`);
  }
  if (defOnOwn) why.push('防衛側は自国の地形を利用'); else if (atkOnOwn) why.push('戦線は攻撃側の領内');
  // 地域の支配（法的な領有 owner は変えない。支配 ctrl だけが動く）
  const setOcc = (of: string, by: string, n: number) => {
    const ps = provOrder(s, of, by, of === D ? w.target : null);
    ps.forEach((p, i) => {
      if (i < n) { if (s.ctrl[p] !== by) { s.ctrl[p] = by; s.dmg[p] = clamp(s.dmg[p] + 8, 0, 100); news(s, `${nm(s, by)}が${nm(s, of)}の${provName(p)}を占領`, 'war', 2, by); } }
      else if (s.ctrl[p] === by) { s.ctrl[p] = of; news(s, `${nm(s, of)}が${provName(p)}を奪還`, 'war', 2, of); }
    });
  };
  setOcc(D, A, occCount(w.score));
  setOcc(A, D, occCount(-w.score));
  // 被害
  const inten = 0.0035 * (1 + Math.abs(delta) / 10);
  let monthLost = 0;
  const tot = fa + fd || 1;
  for (const st of w.sides) {
    const n = N(s, st.id);
    const nw = Math.max(1, warsOf(s, n.id).filter((x) => x.truce === null).length);
    const dep = deployable(n) / nw;
    const foe = st.side === 'atk' ? fd : fa;
    const fo = FO[st.id];
    const dead = Math.min(n.mil.active * 0.2, dep * inten * fo.loss * (foe / tot) * 2 * 0.3);
    const wounded = dead * 2.6 * (1 - n.health / 400);
    st.dead += dead; st.wounded += wounded; n.dead += dead; n.wounded += wounded;
    n.pop = Math.max(1000, n.pop - dead);
    n.mil.active = Math.max(1000, n.mil.active - dead - wounded * 0.5);
    if (n.mob > 0 && n.mil.reserve > 0) { const fill = Math.min(n.mil.reserve * 0.02, dead + wounded * 0.5); n.mil.reserve -= fill; n.mil.active += fill; }
    // 備蓄の消費（制裁・占領で輸入が細ると早く減る）
    // 装備の損耗（機種別。配備数の割合。失った分の一部は修理に回る）
    const lost = applyLosses(s, n, clamp(inten * fo.loss * (foe / tot) * 2 * 2.4, 0, 0.06), fo.th);
    for (const id in lost) (st.eq ??= {})[id] = (st.eq[id] ?? 0) + lost[id];
    if (st.id === s.player) monthLost = Object.values(lost).reduce((a, b) => a + b, 0);
    const use = fo.use / nw;
    const imp = (s.sanctions.some((x) => x.to === n.id) ? 0.04 : 0.13) * liftF(s, n);
    n.stock.fuel = clamp(n.stock.fuel - use * fuelLoad(s, n) + imp, 0, 12); n.stock.arms = clamp(n.stock.arms - use + imp * (0.4 + n.tech / 150), 0, 12);
    n.stock.med = clamp(n.stock.med - use * 0.5 + imp, 0, 12);
    // 住民：戦場になった地域（自国の領土で支配が争われている）
    const M = mods(s, n);
    let occ = 0;
    if (st.id === A || st.id === D) {
      const foeLead = st.id === A ? D : A;
      const fought = provsOf(st.id).filter((p) => s.owner[p] === st.id && (s.ctrl[p] === foeLead || (st.id === D && defOnOwn && provOrder(s, D, A, w.target)[occCount(w.score)] === p) || (st.id === A && atkOnOwn && provOrder(s, A, D, null)[occCount(-w.score)] === p)));
      for (const p of fought) {
        const pp = n.pop / 3;
        const shelter = clamp(1 + M.exh / 20, 0.4, 1);
        const civ = pp * 0.00006 * (1 + Math.abs(delta) / 8) * shelter;
        const disp = Math.min(pp * 0.35 - Math.min(pp * 0.35, n.displaced / 3), pp * 0.012);
        const flee = Math.max(0, disp) * 0.12;
        st.civ += civ; n.dead += civ; n.pop -= civ;
        // 国内避難は総人口を減らさない。国外に出た分だけ減る
        n.displaced += Math.max(0, disp) - flee; st.displaced += Math.max(0, disp); n.emigrated += flee; n.pop -= flee;
        s.dmg[p] = clamp(s.dmg[p] + 1.4 * (1 + Math.abs(delta) / 10), 0, 100);
        if (s.ctrl[p] !== st.id) occ++;
      }
      if (occ) n.stock.food = clamp(n.stock.food - 0.25 * occ, 0, 12);
    }
    // 戦争疲弊
    const deadShare = (dead / Math.max(1, n.pop)) * 1e4;
    const short = Math.min(n.stock.fuel, n.stock.arms, n.stock.food) < 1.5 ? 1 : 0;
    const add = 0.55 + n.mob * 0.5 + deadShare * 1.2 + short + occ * 0.9 + (n.infl > 0.06 ? 0.3 : 0) + (st.side === 'atk' && st.id === A ? (1 - w.just) * 0.35 : 0) - (st.id === D && defOnOwn ? 0.2 : 0) + M.exh * 0.02 + (fo.use > 0.34 ? 0.2 : fo.use < 0.23 ? -0.1 : 0);
    n.exh = clamp(n.exh + Math.max(0.15, add), 0, 100);
  }
  // プレイヤーの国から見た実際の計算値（翌月の「何が変わったか」の表示に使う）
  let k: Record<string, number> | undefined;
  const pst = sideOf(w, s.player);
  if (pst) {
    const P = N(s, s.player), mine = pst.side === 'atk' ? fa : fd, foe = pst.side === 'atk' ? fd : fa, r2 = (v: number) => Math.round(v * 100) / 100;
    k = { f: r2(mine / (foe || 1)), eq: r2(FO[s.player].eq), av: r2(P.arm ? avgAvail(s, P) : 1), am: r2(P.stock.arms), fu: r2(P.stock.fuel), mo: r2(P.mil.morale), ex: r2(P.exh), ls: monthLost, dp: Math.round(deployable(P)), oc: s.ctrl.filter((c, p) => c === s.player && s.owner[p] !== s.player).length - s.ctrl.filter((c, p) => c !== s.player && s.owner[p] === s.player).length };
  }
  w.months.push({ m: s.m, score: w.score, why, d: Math.round(delta * 100) / 100, k });
  if (w.months.length > 60) w.months.splice(0, w.months.length - 60);
  if (Math.sign(Math.round(before / 25)) !== Math.sign(Math.round(w.score / 25)) && Math.abs(w.score) >= 25) news(s, `${w.name}：${w.score > 0 ? leaderName(s, w, 'atk') : leaderName(s, w, 'def')}が優勢に`, 'war', 2);
}

// ───── 停戦・講和
export const emptyTerms = (kind: PeaceTerms['kind'] = 'white'): PeaceTerms => ({ kind, cede: {}, repar: null, napYears: 0, liftSanctions: true, aid: 0, pow: true });

/** 条件が実行できるかの検証（合意していない国の領土の移転・払えない賠償を防ぐ） */
export function validateTerms(s: NationState, w: War, t: PeaceTerms): string[] {
  const errs: string[] = [];
  const leaders = [leaderOf(w, 'atk'), leaderOf(w, 'def')];
  for (const k in t.cede) {
    const p = Number(k), to = t.cede[p], owner = s.owner[p];
    if (!leaders.includes(owner)) errs.push(`${provName(p)}は講和の当事国（${leaders.map((l) => nm(s, l)).join('・')}）の領土ではないため、移せません`);
    else if (!leaders.includes(to) || to === owner) errs.push(`${provName(p)}の受け取り先が正しくありません`);
    else if (s.ctrl[p] !== to && !s.disputes.some((d) => d.prov === p && d.by === to)) errs.push(`${provName(p)}は${nm(s, to)}が支配しておらず、係争地でもないため、割譲の対象にできません`);
  }
  if (t.repar) {
    const f = N(s, t.repar.from);
    if (!leaders.includes(t.repar.from) || !leaders.includes(t.repar.to) || t.repar.from === t.repar.to) errs.push('賠償の当事国が正しくありません');
    else if (t.repar.perM * 12 > f.gdp * 0.08) errs.push(`賠償が${f.name}の支払い能力（年にGDPの8%）を超えています`);
    if (t.repar.months < 1 || t.repar.months > 240) errs.push('賠償の期間は1〜240か月です');
  }
  return errs;
}

/** who がこの条件に応じる気持ち（30以上で受諾）。主な理由つき */
export function peaceWill(s: NationState, w: War, who: string, t: PeaceTerms, mediated = false): { v: number; why: string[] } {
  const n = N(s, who), sc = scoreFor(w, who), why: string[] = [];
  const parts: [number, string][] = [];
  parts.push([-sc * 0.55, sc < -15 ? '戦況が不利' : sc > 15 ? '戦況が有利で、続ければ得られるものがある' : '戦況は五分']);
  parts.push([n.exh * 0.5, `戦争疲弊 ${n.exh.toFixed(0)}`]);
  parts.push([Math.min(20, (s.m - w.start) * 0.45), '戦争が長引いている']);
  if (n.debt / n.gdp > 1) parts.push([10, '財政が苦しい']);
  if (n.approval < 35) parts.push([8, '国内の支持が低い']);
  parts.push([s.wd * 0.1, '国際社会の圧力']);
  if (mediated) parts.push([12, '第三国の仲裁']);
  let cost = 0, gain = 0;
  for (const k in t.cede) { const p = Number(k); if (s.owner[p] === who) cost += 30; else if (t.cede[p] === who) gain += 20; }
  if (t.repar) { const tot = (t.repar.perM * t.repar.months) / N(s, t.repar.from).gdp * 100; if (t.repar.from === who) cost += tot * 1.6; else if (t.repar.to === who) gain += Math.min(25, tot * 1.2); }
  if (cost) parts.push([-cost, '失うものが大きい']);
  if (gain) parts.push([gain, '得られるものがある']);
  if (t.kind === 'white' && sc > 20) parts.push([-sc * 0.45, '白紙の講和では得るものがない']);
  const st = sideOf(w, who)!;
  if (st.side === 'atk' && who === leaderOf(w, 'atk') && sc > -20 && s.m - w.start < 8) parts.push([-n.aggr * 14, '開戦の目的をまだ果たしていない']);
  if (t.kind === 'surrender' && sc > -60) parts.push([-60, '降伏する状況ではない']);
  let v = 0;
  for (const [x] of parts) v += x;
  parts.sort((p, q) => Math.abs(q[0]) - Math.abs(p[0]));
  for (const [x, label] of parts.slice(0, 3)) why.push(`${label}（${x >= 0 ? '+' : ''}${x.toFixed(0)}）`);
  return { v, why };
}

/** 一時停戦（対象の戦争の戦闘の損失を止める。維持費は続く） */
export function startTruce(s: NationState, w: War, months = TUNE.ceasefire, by = '') {
  if (w.end !== null) return;
  const first = w.truce === null;
  w.truce = s.m + months;
  if (first) {
    applyTension(s, { id: `truce:${w.id}:${s.m}`, kind: 'truce', a: leaderOf(w, 'atk'), b: leaderOf(w, 'def'), note: `${w.name}で一時停戦が成立` });
    news(s, `${w.name}で${months}か月の一時停戦が成立${by ? `（${by}）` : ''}`, 'war', 3);
    hist(s, `${w.name}：一時停戦（${months}か月）`, 'peace', String(w.id));
  } else { news(s, `${w.name}の停戦が${months}か月延長された`, 'war', 2); hist(s, `${w.name}：停戦を延長`, 'peace', String(w.id)); }
}
/** 停戦の違反・戦闘の再開 */
export function breakTruce(s: NationState, w: War, by: string) {
  if (w.end !== null || w.truce === null) return;
  w.truce = null; w.truceBreaks++;
  const foe = enemiesIn(w, by)[0];
  applyTension(s, { id: `tbreak:${w.id}:${s.m}`, kind: 'truceBreak', a: by, b: foe, note: `${nm(s, by)}が停戦を破り戦闘を再開` });
  for (const o of alive(s)) if (o.id !== by) { addTrust(s, o.id, by, o.id === foe ? -25 : -8); addOp(s, o.id, by, o.id === foe ? -15 : -5); }
  N(s, by).approval = clamp(N(s, by).approval - 3, 0, 100);
  news(s, `【速報】${nm(s, by)}が停戦を破り、${w.name}の戦闘が再開`, 'war', 3, by);
  hist(s, `${w.name}：${nm(s, by)}が停戦に違反し戦闘再開`, 'war', String(w.id));
}
function truceExpire(s: NationState, w: War) {
  const a = leaderOf(w, 'atk'), d = leaderOf(w, 'def');
  if (a === s.player || d === s.player) {
    if (!s.pending.some((p) => p.kind === 'peace' && p.war === w.id)) {
      const foe = a === s.player ? d : a;
      addPending(s, { kind: 'peace', due: s.m + 1, from: foe, war: w.id, title: `${w.name}：停戦の期限`, body: ['一時停戦の期限が来ました。延長するか、講和を結ぶか、戦闘を再開するかを決めてください。', '延長と講和は相手の同意が必要です。'], opts: [
        { k: 'extend', label: `停戦を${TUNE.ceasefire}か月延長する` }, { k: 'white', label: '白紙の講和を提案する', note: '占領地は元に戻り、賠償はなし' }, { k: 'resume', label: '戦闘を再開する', note: '期限が切れたあとの再開は違反にはなりません', danger: true },
      ], data: { expire: true } });
    }
    return;
  }
  const wa = peaceWill(s, w, a, emptyTerms()).v, wd = peaceWill(s, w, d, emptyTerms()).v;
  if (wa >= TUNE.peaceAt && wd >= TUNE.peaceAt) endWar(s, w, emptyTerms(), '白紙講和');
  else if (wa >= TUNE.truceAt - 8 && wd >= TUNE.truceAt - 8) startTruce(s, w);
  else { w.truce = null; news(s, `${w.name}：停戦の期限が切れ、戦闘が再開`, 'war', 2); hist(s, `${w.name}：停戦の期限切れで戦闘再開`, 'war', String(w.id)); }
}

/** 勝っている側が求める条件（AI）。占領している係争地・賠償 */
export function demandTerms(s: NationState, w: War, victor: string): PeaceTerms {
  const loser = enemiesIn(w, victor).find((x) => x === leaderOf(w, 'atk') || x === leaderOf(w, 'def'))!;
  const t = emptyTerms('terms');
  const V = N(s, victor), L = N(s, loser);
  const held = provsOf(loser).filter((p) => s.owner[p] === loser && s.ctrl[p] === victor);
  if (victor === leaderOf(w, 'atk')) {
    if (w.target !== null && held.includes(w.target)) t.cede[w.target] = victor;
    if (V.aggr > 0.85 && scoreFor(w, victor) >= 80) for (const p of held) t.cede[p] = victor;
    else if (w.goal !== 'territory' && V.aggr > 0.55 && held.length) t.cede[held[0]] = victor;
  }
  const sc = scoreFor(w, victor);
  if (sc > 30) t.repar = { from: loser, to: victor, perM: Math.round((L.gdp * 0.02 * clamp(sc / 100, 0.3, 1)) / 12), months: 60 };
  t.napYears = 5;
  return t;
}

/**
 * 戦争を終える。合意した対象だけを更新する（別の戦争・ほかの国どうしの交戦はそのまま）。
 * 割譲した地域の領有を移し、それ以外の占領地は元の国に戻す。賠償は repar に1件だけ登録する（二重に処理しない）
 */
export function endWar(s: NationState, w: War, t: PeaceTerms, kind: string, mediator = ''): boolean {
  if (w.end !== null) return false;
  if (validateTerms(s, w, t).length) return false;
  const a = leaderOf(w, 'atk'), d = leaderOf(w, 'def');
  w.end = s.m; w.endKind = kind; w.terms = t; w.truce = null;
  const ids = w.sides.map((x) => x.id);
  // 領域
  for (const k in t.cede) {
    const p = Number(k), to = t.cede[p], from = s.owner[p];
    s.owner[p] = to; s.ctrl[p] = to;
    s.disputes = s.disputes.filter((x) => x.prov !== p);
    const share = 1 / Math.max(1, s.owner.filter((o) => o === from).length + 1);
    const F = N(s, from), T = N(s, to);
    const dp = F.pop * share, dg = F.gdp * share * 0.8;
    F.pop -= dp; T.pop += dp; F.gdp -= dg; T.gdp += dg;
    hist(s, `${provName(p)}が${F.name}から${T.name}へ`, 'nation', String(w.id));
  }
  // この戦争の当事国どうしの占領は解く（ほかの戦争で争っている地域は触らない）
  s.ctrl.forEach((c, p) => {
    const o = s.owner[p];
    if (c !== o && ids.includes(c) && ids.includes(o) && !atWarOther(s, w, c, o)) s.ctrl[p] = o;
  });
  if (t.repar) s.repar.push({ id: ++s.ids, from: t.repar.from, to: t.repar.to, perM: t.repar.perM, left: t.repar.months, war: w.id });
  if (t.aid > 0) { const V = N(s, scoreFor(w, a) >= 0 ? a : d), L = N(s, scoreFor(w, a) >= 0 ? d : a); pay(V, t.aid, 'reconaid'); earn(L, t.aid, 'reconaid'); }
  for (const x of w.sides) for (const y of w.sides) {
    if (x.side === y.side || x.id >= y.id) continue;
    if (atWarOther(s, w, x.id, y.id)) continue;
    addTreaty(s, 'truce', x.id, y.id, TUNE.truceTreaty);
    if (t.napYears > 0) addTreaty(s, 'nap', x.id, y.id, t.napYears * 12);
    if (t.liftSanctions) s.sanctions = s.sanctions.filter((q) => !((q.from === x.id && q.to === y.id) || (q.from === y.id && q.to === x.id)));
    if (x.id !== a && x.id !== d || y.id !== a && y.id !== d) applyTension(s, { id: `peace:${w.id}:${x.id}:${y.id}`, kind: 'peace', a: x.id, b: y.id, note: `${w.name}の終結`, d: [-25, 0, 0] });
  }
  applyTension(s, { id: `peace:${w.id}`, kind: 'peace', a, b: d, note: `${w.name}の講和が成立` });
  // 目的の達成度・復員
  const atkSc = w.score;
  w.achieved = w.goal === 'territory' && w.target !== null ? (t.cede[w.target] === a ? 1 : 0) : clamp((atkSc + 20) / 100 + (t.repar?.to === a ? 0.3 : 0), 0, 1);
  for (const x of w.sides) {
    const n = N(s, x.id);
    if (warsOf(s, x.id).length === 0) {
      const back = n.mil.reserve * [0, 0.4, 0.9][n.mob];
      n.mob = 0; n.mobTo = 0; n.mobT = 0;
      n.recon = { demob: (n.recon?.demob ?? 0) + back, until: s.m + 60 };
    }
    n.lastWar = s.m;
  }
  news(s, `【速報】${w.name}が終結（${kind}${mediator ? `・${mediator}の仲裁` : ''}）。開戦から${s.m - w.start}か月`, 'war', 3);
  hist(s, `${w.name}が終結：${kind}（${ymLabel(w.start)}〜、${s.m - w.start}か月）`, 'peace', String(w.id));
  for (const id of ids) if (N(s, id).alive && s.owner.every((o) => o !== id)) eliminate(s, id, t.cede[Object.keys(t.cede)[0] as unknown as number] ?? a);
  s.pending = s.pending.filter((p) => p.war !== w.id || p.kind === 'fallen');
  return true;
}
const atWarOther = (s: NationState, w: War, x: string, y: string) => activeWars(s).some((o) => o.id !== w.id && sideOf(o, x) && sideOf(o, y) && sideOf(o, x)!.side !== sideOf(o, y)!.side);

/** 単独講和：当事国の代表ではない参加国が、この戦争から抜ける */
export function separatePeace(s: NationState, w: War, who: string): { ok: boolean; msg: string } {
  const st = sideOf(w, who);
  if (!st || w.end !== null) return { ok: false, msg: 'この戦争に参加していません' };
  if (who === leaderOf(w, 'atk') || who === leaderOf(w, 'def')) return { ok: false, msg: '戦争の当事国の代表は単独講和できません（講和の交渉を行ってください）' };
  const foeLead = leaderOf(w, st.side === 'atk' ? 'def' : 'atk');
  if (who !== s.player && peaceWill(s, w, foeLead, emptyTerms()).v < 0) return { ok: false, msg: '相手が応じません' };
  w.sides = w.sides.filter((x) => x.id !== who);
  const lead = leaderOf(w, st.side);
  addTrust(s, lead, who, -22); addOp(s, lead, who, -15);
  for (const f of w.sides.filter((x) => x.side !== st.side)) { addTreaty(s, 'truce', who, f.id, TUNE.truceTreaty); applyTension(s, { id: `sep:${w.id}:${who}:${f.id}`, kind: 'peace', a: who, b: f.id, note: `${nm(s, who)}の単独講和`, d: [-25, 0, 0] }); }
  const n = N(s, who);
  if (!warsOf(s, who).length) { n.recon = { demob: (n.recon?.demob ?? 0) + n.mil.reserve * [0, 0.4, 0.9][n.mob], until: s.m + 36 }; n.mob = 0; n.mobTo = 0; }
  news(s, `${n.name}が${w.name}から単独講和で離脱`, 'war', 3, who);
  hist(s, `${n.name}が${w.name}から単独講和で離脱`, 'peace', String(w.id));
  return { ok: true, msg: '単独講和が成立しました' };
}

/** 国家の消滅（領土をすべて失った）。条約・制裁・係争を整理し、ほかの戦争からも外す。債務は引き継がれない */
export function eliminate(s: NationState, id: string, by: string) {
  const n = N(s, id);
  if (!n.alive) return;
  n.alive = false;
  for (const k of Object.keys(s.bi)) if (k.split('-').includes(id)) delete s.bi[k];
  s.treaties = s.treaties.filter((t) => t.a !== id && t.b !== id);
  s.sanctions = s.sanctions.filter((t) => t.from !== id && t.to !== id);
  s.repar = s.repar.filter((t) => t.from !== id && t.to !== id);
  s.disputes = s.disputes.filter((t) => t.by !== id);
  for (const w of activeWars(s)) {
    const st = sideOf(w, id);
    if (!st) continue;
    const wasLead = leaderOf(w, st.side) === id;
    w.sides = w.sides.filter((x) => x.id !== id);
    if (wasLead || !w.sides.some((x) => x.side === 'atk') || !w.sides.some((x) => x.side === 'def')) { w.end = s.m; w.endKind = '当事国の消滅'; w.truce = null; s.ctrl.forEach((c, p) => { if (c !== s.owner[p] && w.sides.some((x) => x.id === c)) s.ctrl[p] = s.owner[p]; }); }
  }
  s.ctrl.forEach((c, p) => { if (c === id) s.ctrl[p] = s.owner[p]; });
  news(s, `【速報】${n.name}が${nm(s, by)}に併合され、国家として消滅`, 'world', 3, id);
  hist(s, `${n.name}が消滅（${nm(s, by)}が併合）`, 'nation');
  for (const o of alive(s)) if (o.id !== by) { addThreat(s, o.id, by, 15); addOp(s, o.id, by, -12); }
  s.wd = clamp(s.wd + 6, 0, 100);
  if (id === s.player) {
    s.over = { kind: 'annexed', m: s.m };
    s.pending = [];
    addPending(s, { kind: 'fallen', due: s.m + 999, from: by, title: `${n.name}は主権を失いました`, body: [`${n.name}は${nm(s, by)}に併合されました。この国の歴史と記録は保存されています。`, '存続している別の国で続けるか、開戦直前のバックアップから再開するか、新しく始めるかを選べます。'], opts: [{ k: 'records', label: '記録を見る' }] });
  }
}

/** 講和・停戦の提案（プレイヤーまたはAI）。相手の代表が受諾・拒否を判断し、理由を記録する */
export function proposePeace(s: NationState, w: War, by: string, kind: 'truce' | 'white' | 'terms' | 'surrender', t: PeaceTerms = emptyTerms(), mediator = ''): { ok: boolean; msg: string; why: string[] } {
  if (w.end !== null) return { ok: false, msg: 'この戦争は終わっています', why: [] };
  const st = sideOf(w, by);
  if (!st) return { ok: false, msg: 'この戦争の当事国ではありません', why: [] };
  const foe = leaderOf(w, st.side === 'atk' ? 'def' : 'atk');
  if (kind === 'surrender') {
    // 降伏：相手の求める条件を受け入れる
    const terms = demandTerms(s, w, foe); terms.kind = 'surrender';
    const ok = endWar(s, w, terms, `${nm(s, by)}の降伏`);
    return { ok, msg: ok ? '降伏し、戦争が終わりました' : '条件を実行できませんでした', why: [] };
  }
  // 降伏は待ち時間に関係なくいつでもできる（提案の待ち時間は、相手に判断を求める提案だけ）
  const left = cdLeft(s, `peace:${w.id}:${by}`);
  if (left > 0 && !mediator) return { ok: false, msg: `前回の提案から間がありません（あと${left}か月）`, why: [] };
  const errs = kind === 'terms' ? validateTerms(s, w, t) : [];
  if (errs.length) return { ok: false, msg: errs[0], why: errs };
  setCd(s, `peace:${w.id}:${by}`, TUNE.cd.peace);
  const terms = kind === 'terms' ? t : emptyTerms();
  const r = peaceWill(s, w, foe, terms, !!mediator);
  const need = kind === 'truce' ? TUNE.truceAt : TUNE.peaceAt;
  const ok = r.v >= need;
  const label = kind === 'truce' ? '一時停戦' : kind === 'white' ? '白紙の講和' : '条件付きの講和';
  w.talks.push({ m: s.m, by, text: `${nm(s, by)}が${label}を提案${mediator ? `（${mediator}の仲裁）` : ''}`, ok, why: r.why });
  if (w.talks.length > 40) w.talks.shift();
  if (!ok) { hist(s, `${w.name}：${nm(s, foe)}が${label}を拒否（${r.why[0] ?? ''}）`, 'ai', String(w.id)); return { ok: false, msg: `${nm(s, foe)}は${label}を拒否しました`, why: r.why }; }
  if (kind === 'truce') startTruce(s, w, TUNE.ceasefire, mediator ? `${mediator}の仲裁` : '');
  else endWar(s, w, terms, kind === 'white' ? '白紙講和' : '条件付き講和', mediator);
  return { ok: true, msg: `${nm(s, foe)}は${label}を受け入れました`, why: r.why };
}
export { power, heldProvsCount };
function heldProvsCount(s: NationState, id: string) { return s.ctrl.filter((c) => c === id).length; }
