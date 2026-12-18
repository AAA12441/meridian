// 国家運営モード：AI国家の判断（内政の調整・外交・宣戦・参戦後の方針・講和）。AIどうしも同じ規則で動く
// 利益・費用・疲弊・支持・同盟の介入・平和的な選択肢を比べ、理由を年表（kind 'ai'）に残す。毎月の宣戦の乱発と終わらない戦争を防ぐ
import { NDEF, NIDX, TERM, worldMap } from './data';
import { TUNE } from './content';
import { N, activeWars, addOp, alive, atWar, canReach, cdLeft, clamp, hist, leaderOf, news, nm, op, power, rnd, sanctioned, scoreFor, setCd, sideOf, threat, treaty, trust, warsOf } from './core';
import { applyTension, bi } from './tension';
import { breakTreaty, conference, envoy, liftSanction, mediate, proposeTreaty, sanction, summit, ultimatum } from './diplomacy';
import { declareBlocks, declareWar, demandTerms, emptyTerms, endWar, expectedJoiners, hasDispute, peaceWill, proposePeace, requestVote, setMobilization, startTruce } from './war';
import { makeLeader } from './setup';
import { autoProcure, autoMilResearch } from './arms/prod';
import type { Nation, NationState, War } from './types';

/** 宣戦の見込みの比較（同盟国の参戦の見込みを含めた戦力比） */
export function warBalance(s: NationState, a: string, b: string): number {
  const j = expectedJoiners(s, a, b, hasDispute(s, a, b) ? 'territory' : 'demand');
  let mine = power(s, N(s, a)), theirs = power(s, N(s, b)) * 1.3;
  for (const x of j) if (x.act === 'join') { if (x.side === 'atk') mine += power(s, N(s, x.id)) * 0.7; else theirs += power(s, N(s, x.id)) * 0.7; }
  return mine / Math.max(1, theirs);
}

function maxThreat(s: NationState, n: Nation) {
  const row = s.threat[NIDX[n.id]]; let m = 0;
  for (let j = 0; j < row.length; j++) if (row[j] > m && s.nations[j].alive && s.nations[j].id !== n.id) m = row[j];
  return m;
}
function aiBudget(s: NationState, n: Nation) {
  // 財政：赤字が大きいと増税・歳出の抑制、黒字なら戻す。戦時は防衛費を上げる
  const def = NDEF[n.id];
  const deficit = ((n.fin.exp - n.fin.rev) * 12) / Math.max(1, n.gdp), dr = n.debt / Math.max(1, n.gdp);
  const fighting = warsOf(s, n.id).length > 0;
  const baseDef = clamp(def.milShare * 4, 0.008, 0.09);
  n.bud.defense += ((fighting ? baseDef * 1.6 : baseDef * (1 + maxThreat(s, n) / 250)) - n.bud.defense) * 0.1;
  if (deficit > 0.03 || dr > 0.95) { n.tax.cons = clamp(n.tax.cons + 0.003, 0.03, 0.25); n.tax.income = clamp(n.tax.income + 0.001, 0.02, 0.4); for (const k of ['welfare', 'admin', 'infra', 'edu', 'health']) n.bud[k] *= 0.994; }
  else if (deficit < 0 && dr < 0.6) { n.tax.cons = clamp(n.tax.cons - 0.001, 0.03, 0.25); for (const k of ['edu', 'health', 'infra']) n.bud[k] = Math.min(0.08, n.bud[k] * 1.003); }
}

function aiWar(s: NationState, n: Nation, w: War) {
  const st = sideOf(w, n.id)!;
  const sc = scoreFor(w, n.id);
  const lead = leaderOf(w, st.side) === n.id;
  if (w.truce === null) {
    st.stance = n.exh > 65 ? 'ceasefire' : sc > 25 && st.side === 'atk' ? 'push' : sc < -30 ? 'defend' : st.side === 'atk' && s.m - w.start < 10 ? 'push' : 'hold';
    const want = sc < -45 || (st.side === 'def' && sc < -15) ? 2 : 1;
    if (n.mobTo < want && n.exh < 70) setMobilization(s, n.id, want as 1 | 2);
  }
  if (!lead) return;
  const foe = leaderOf(w, st.side === 'atk' ? 'def' : 'atk');
  if (cdLeft(s, `aipeace:${w.id}:${n.id}`) > 0) return;
  const toPlayer = foe === s.player;
  // 首都まで占領された：降伏する
  if (sc <= -80 && n.exh > 30) { setCd(s, `aipeace:${w.id}:${n.id}`, 3); if (!toPlayer) { proposePeace(s, w, n.id, 'surrender'); return; } offerToPlayer(s, w, n.id, 'surrender'); return; }
  // 戦争が長すぎる：双方が消耗して白紙に戻す（終わらない戦争の防止）
  if (s.m - w.start >= TUNE.warMax) { endWar(s, w, emptyTerms(), '消耗による白紙講和'); return; }
  const mine = peaceWill(s, w, n.id, emptyTerms());
  if (sc >= 55 && w.truce === null) {
    // 優勢：条件を示して講和を求める
    const t = demandTerms(s, w, n.id);
    setCd(s, `aipeace:${w.id}:${n.id}`, 4);
    if (toPlayer) { offerToPlayer(s, w, n.id, 'terms'); return; }
    const r = peaceWill(s, w, foe, t);
    hist(s, `${w.name}：${n.name}が条件付きの講和を要求 → ${nm(s, foe)}は${r.v >= TUNE.peaceAt ? '受諾' : '拒否'}（${r.why[0] ?? ''}）`, 'ai', String(w.id));
    if (r.v >= TUNE.peaceAt) endWar(s, w, t, '条件付き講和');
    return;
  }
  if (mine.v >= TUNE.peaceAt + 5) {
    setCd(s, `aipeace:${w.id}:${n.id}`, 3);
    if (toPlayer) { offerToPlayer(s, w, n.id, 'white'); return; }
    hist(s, `${w.name}：${n.name}が白紙の講和を提案（${mine.why[0] ?? ''}）`, 'ai', String(w.id));
    setCd(s, `peace:${w.id}:${n.id}`, 0);
    proposePeace(s, w, n.id, 'white');
  } else if (mine.v >= TUNE.truceAt + 4 && w.truce === null) {
    setCd(s, `aipeace:${w.id}:${n.id}`, 3);
    if (toPlayer) { offerToPlayer(s, w, n.id, 'truce'); return; }
    setCd(s, `peace:${w.id}:${n.id}`, 0);
    proposePeace(s, w, n.id, 'truce');
  } else if (w.truce !== null && n.aggr > 0.7 && sc > 20 && n.exh < 30 && rnd(s) < 0.02) {
    // 停戦違反（好戦的で優勢なときだけ、まれに）
    w.truce = null; w.truceBreaks++;
    applyTension(s, { id: `tbreak:${w.id}:${s.m}`, kind: 'truceBreak', a: n.id, b: foe, note: `${n.name}が停戦を破り戦闘を再開` });
    for (const o of alive(s)) if (o.id !== n.id) addOp(s, o.id, n.id, -6);
    news(s, `【速報】${n.name}が停戦を破り、${w.name}の戦闘が再開`, 'war', 3, n.id);
    hist(s, `${w.name}：${n.name}が停戦に違反`, 'war', String(w.id));
  }
}
function offerToPlayer(s: NationState, w: War, from: string, kind: 'truce' | 'white' | 'terms' | 'surrender') {
  if (s.pending.some((p) => p.kind === 'peace' && p.war === w.id)) return;
  const t = kind === 'terms' ? demandTerms(s, w, from) : emptyTerms();
  const lines: string[] = [];
  if (kind === 'terms') {
    for (const k in t.cede) lines.push(`・割譲：${worldProv(Number(k))}を${nm(s, t.cede[k as unknown as number])}へ`);
    if (t.repar) lines.push(`・賠償：${nm(s, t.repar.from)}が毎月 ${(t.repar.perM / 1e8).toFixed(0)}億円を${t.repar.months}か月`);
    lines.push(`・不可侵：${t.napYears}年`);
  }
  s.pending.push({ id: ++s.ids, m: s.m, kind: 'peace', due: s.m + 2, from, war: w.id, title: `${nm(s, from)}が${kind === 'truce' ? '一時停戦' : kind === 'white' ? '白紙の講和' : kind === 'surrender' ? '降伏' : '条件付きの講和'}を申し入れ`, body: [
    kind === 'surrender' ? `${nm(s, from)}が降伏を申し出ています。こちらの条件で戦争を終えられます。` : kind === 'terms' ? `${nm(s, from)}が次の条件での講和を求めています。` : kind === 'white' ? '占領地を元に戻し、賠償なしで戦争を終える提案です。' : `${TUNE.ceasefire}か月のあいだ戦闘を止める提案です（戦争は終わりません。維持費は続きます）。`, ...lines,
  ], opts: kind === 'surrender' ? [{ k: 'accept', label: '降伏を受け入れる（こちらの条件で講和）' }, { k: 'white', label: '白紙の講和にとどめる', note: '領土も賠償も求めない' }, { k: 'reject', label: '受け入れず戦争を続ける', danger: true }]
    : [{ k: 'accept', label: '受け入れる' }, { k: 'reject', label: '拒否する', note: '戦争が続く', danger: kind !== 'truce' }], data: { kind, terms: t } });
}
const worldProv = (p: number) => { const d = Object.values(NDEF)[Math.floor(p / 3)]; return d.provs[p % 3]; };

function aiPeace(s: NationState, n: Nation) {
  const others = worldMap().reach[n.id].map((id) => N(s, id)).filter((o) => o.alive);
  if (!others.length) return;
  const score = (o: Nation) => bi(s, n.id, o.id) + threat(s, n.id, o.id) * 0.4 + (hasDispute(s, n.id, o.id) ? 20 : 0) - op(s, n.id, o.id) * 0.3;
  const rival = others.slice().sort((p, q) => score(q) - score(p))[0];
  const t = bi(s, n.id, rival.id);
  const r = rnd(s);
  // ── 対立する相手への行動
  if (t >= TUNE.aiWarTension && n.aggr >= TUNE.aiWarAggr) {
    const recent = n.decl.filter((m) => s.m - m < 120).length;
    const bal = warBalance(s, n.id, rival.id);
    const why: string[] = [];
    if (bal < TUNE.aiWarRatio) why.push(`戦力比 ${bal.toFixed(2)} が不足`);
    if (n.approval < 40) why.push('支持率が低い');
    if (n.debt / n.gdp > 1.2) why.push('財政が苦しい');
    if (n.exh > 15) why.push('疲弊が残る');
    if (s.m - n.lastWar < TUNE.aiWarGap) why.push('前の戦争から日が浅い');
    if (recent >= TUNE.aiWarPer10y) why.push('この10年の開戦が多すぎる');
    if (treaty(s, n.id, rival.id, 'truce')) why.push('休戦条約の期間中');
    if (NDEF[rival.id].milNone) why.push('常備軍のない国への侵攻は国際的な非難が大きすぎる');
    if (!hasDispute(s, n.id, rival.id) && n.aggr < 0.65) why.push('戦争の大義（係争地）がない');
    if (!why.length) {
      if (r < TUNE.aiWarP * n.aggr * (t / 60)) {
        if (cdLeft(s, `ultsent:${n.id}:${rival.id}`) <= 0) {
          // 先に最後通告（平和的に要求を通す機会）
          setCd(s, `ultsent:${n.id}:${rival.id}`, 12);
          const d = hasDispute(s, n.id, rival.id) ? 'cede' : sanctioned(s, rival.id, n.id) ? 'lift' : 'pay';
          setCd(s, `ult:${n.id}:${rival.id}`, 0);
          ultimatum(s, n.id, rival.id, d);
          return;
        }
        if (treaty(s, n.id, rival.id, 'nap')) { if (n.aggr > 0.75) breakTreaty(s, n.id, rival.id, 'nap'); return; }
        const goal = hasDispute(s, n.id, rival.id) ? 'territory' : 'demand';
        let blocks = declareBlocks(s, n.id, rival.id);
        if (blocks.some((b) => b.why.includes('開戦決議'))) { requestVote(s, n.id, rival.id, goal); blocks = declareBlocks(s, n.id, rival.id); }
        if (!blocks.length) {
          hist(s, `${n.name}が${rival.name}への宣戦を決定（緊張度${t.toFixed(0)}・戦力比${bal.toFixed(2)}・支持率${n.approval.toFixed(0)}%。平和的な要求は通らなかった）`, 'ai');
          declareWar(s, n.id, rival.id, goal);
        }
        return;
      }
    } else if (cdLeft(s, `ainote:${n.id}:${rival.id}`) <= 0) {
      setCd(s, `ainote:${n.id}:${rival.id}`, 24);
      hist(s, `${n.name}は${rival.name}への強硬策を見送り（${why.join('・')}）`, 'ai');
    }
  }
  if (t >= 40 && r < 0.05 && n.aggr > 0.45 && !sanctioned(s, n.id, rival.id) && cdLeft(s, `sanc:${n.id}:${rival.id}`) <= 0 && !treaty(s, n.id, rival.id, 'alliance')) { sanction(s, n.id, rival.id); return; }
  // 国境での挑発（係争地があり、好戦的なとき）
  if (hasDispute(s, n.id, rival.id) && r < 0.05 * n.aggr && t < 85 && !treaty(s, n.id, rival.id, 'truce')) {
    applyTension(s, { id: `inc:${n.id}:${rival.id}:${s.m}`, kind: 'incident', a: n.id, b: rival.id, note: `${n.name}と${rival.name}の国境で小競り合い`, d: [6, 2, 0.5] });
    news(s, `${n.name}と${rival.name}の国境で小競り合い。二国間緊張度は${bi(s, n.id, rival.id).toFixed(0)}に`, 'dip', 2, n.id);
    return;
  }
  // ── 協調的な国：緊張の緩和・制裁の解除・仲裁・会議
  if (n.coop > 0.5 && t >= 30 && r < 0.07 * n.coop && cdLeft(s, `summit:${n.id}:${rival.id}`) <= 0 && rival.id !== s.player) { summit(s, n.id, rival.id); return; }
  if (r < 0.03) { const x = s.sanctions.find((q) => q.from === n.id && bi(s, n.id, q.to) < 30 && !atWar(s, n.id, q.to)); if (x) { liftSanction(s, n.id, x.to); return; } }
  if (n.coop > 0.6 && r < 0.05) {
    const w = activeWars(s).find((x) => !sideOf(x, n.id) && s.m - x.start > 6 && cdLeft(s, `med:${n.id}:${x.id}`) <= 0 && !x.sides.some((q) => q.id === s.player && (leaderOf(x, 'atk') === q.id || leaderOf(x, 'def') === q.id)));
    if (w) { const res = mediate(s, n.id, w.id); if (res.ok) hist(s, `${n.name}の仲裁が成功（${w.name}）`, 'ai', String(w.id)); return; }
  }
  if (n.coop > 0.65 && s.wd >= 35 && r < 0.03 && cdLeft(s, `conf:${n.id}`) <= 0) { conference(s, n.id); return; }
  // ── 友好国との条約
  if (r > 0.9) {
    const friend = alive(s).filter((o) => o.id !== n.id && op(s, n.id, o.id) > 25 && !atWar(s, n.id, o.id)).sort((p, q) => op(s, n.id, q.id) + trust(s, n.id, q.id) - op(s, n.id, p.id) - trust(s, n.id, p.id))[0];
    if (!friend) return;
    const kind = !treaty(s, n.id, friend.id, 'trade') ? 'trade' : threat(s, n.id, rival.id) > 45 && !treaty(s, n.id, friend.id, 'defense') && canReach(n.id, friend.id) ? 'defense' : !treaty(s, n.id, friend.id, 'fta') ? 'fta' : null;
    if (kind && cdLeft(s, `prop:${kind}:${n.id}:${friend.id}`) <= 0) proposeTreaty(s, n.id, friend.id, kind);
    return;
  }
  if (r > 0.86 && rival.id !== s.player && t >= 20 && n.coop > 0.4 && cdLeft(s, `envoy:${n.id}:${rival.id}`) <= 0) envoy(s, n.id, rival.id);
}

/** AI国家の政治：選挙・政権交代・指導者の交代（政体ごと。戦時も選挙を行う） */
function aiPolitics(s: NationState, n: Nation) {
  const term = TERM[n.gov];
  const def = NDEF[n.id];
  const change = (why: string) => {
    n.leader = makeLeader(s, s.m, n.gov === 'dict' ? 'military' : undefined, n.id);
    n.aggr = clamp(def.aggr * (s.sandbox?.aiAggr ?? 1) + (rnd(s) - 0.5) * 0.3, 0.05, 0.95);
    n.coop = clamp(def.coop + (rnd(s) - 0.5) * 0.25, 0.05, 0.95);
    n.approval = clamp(50 + rnd(s) * 8, 0, 100);
    news(s, `${n.name}で${why}。新しい指導者は${n.leader.name}（${n.leader.party}）`, 'pol', 2, n.id);
    hist(s, `${n.name}：${why}（${n.leader.name}）`, 'leader');
  };
  if (term && s.m >= n.nextElect) {
    n.nextElect = s.m + term;
    if (n.approval + (rnd(s) - 0.5) * 12 < 46) change('選挙で政権交代'); else n.approval = clamp(n.approval + 2, 0, 100);
  } else if (!term && n.stability < 22 && rnd(s) < 0.04) {
    change('政変が起き、政権が倒れた');
    n.stability = 40;
    if (rnd(s) < 0.25) { n.gov = 'pres'; n.nextElect = s.m + 60; hist(s, `${n.name}が大統領制に移行`, 'leader'); }
  } else if (s.m % 12 === 0) { n.leader.age++; if (n.leader.age > 76 && rnd(s) < 0.12) change('指導者が引退'); }
}

export function aiMonth(s: NationState) {
  // 毎月、判断する順番を入れ替える（国の並びで有利・不利が出ないように）
  const order = alive(s).filter((n) => n.id !== s.player).map((n) => ({ n, k: rnd(s) })).sort((p, q) => p.k - q.k).map((x) => x.n);
  for (const n of order) {
    if (!n.alive) continue;
    aiBudget(s, n);
    aiPolitics(s, n);
    // 兵器の調達と軍事研究（プレイヤーと同じ予算・研究枠・在庫の規則。国ごとに3か月に1回）
    if ((s.m + s.nations.indexOf(n)) % 3 === 0) { autoProcure(s, n); autoMilResearch(s, n); }
    const ws = warsOf(s, n.id);
    if (ws.length) for (const w of ws) { if (w.end === null && n.alive) aiWar(s, n, w); }
    else { if (n.mob > 0 && n.mobTo === n.mob) setMobilization(s, n.id, (n.mob - 1) as 0 | 1); aiPeace(s, n); }
  }
  // プレイヤーが当事国の代表でない戦争で、AIの代表どうしが停戦しているのに期限が切れた場合は war.ts が処理する
  void startTruce; void worldMap;
}

/** 戦争の頻度の点検（試験・統計用）：これまでの開戦の数・平均の月数・続いている戦争 */
export function warStats(s: NationState) {
  const ended = s.wars.filter((w) => w.end !== null);
  return { total: s.wars.length, active: activeWars(s).length, avgMonths: ended.length ? ended.reduce((a, w) => a + (w.end! - w.start), 0) / ended.length : 0, longest: Math.max(0, ...s.wars.map((w) => (w.end ?? s.m) - w.start)), perDecade: s.wars.length / Math.max(1, s.m / 120) };
}
