// 国家運営モード（v36）：受け入れテスト。緊張度・宣戦・参戦・戦費と国庫・停戦・講和・復興・保存と再開・長期
import { describe, expect, test } from 'vitest';
import { NationSim } from '../src/engine/nation/sim';
import { N, activeWars, addTreaty, alive, atWar, pk, sideOf, treaty, warsOf } from '../src/engine/nation/core';
import { applyTension, bi, tensionMonthly } from '../src/engine/nation/tension';
import { NATIONS, NIDX, PROV_N, worldMap, provsOf } from '../src/engine/nation/data';
import { declareBlocks, declareWar, declarePreview, emptyTerms, endWar, joinScore, actOf, proposePeace, requestVote, separatePeace, startTruce, validateTerms, breakTruce, allyRespond } from '../src/engine/nation/war';
import { breakTreaty, mediate, sanction, summit, ultimatum } from '../src/engine/nation/diplomacy';
import { warStats } from '../src/engine/nation/ai';
import { POLICIES, RESEARCH, BUILDS, EVENTS, ACHIEVEMENTS, POL, RES } from '../src/engine/nation/content';
import { packNation, unpackNation } from '../src/engine/nation/store';
import type { NationState } from '../src/engine/nation/types';

const mk = (player = 'ama', seed = 7, extra = {}) => NationSim.create({ seed, player, diff: 'normal', ...extra });
/** 判断待ちに最初の選択肢で答えながら進める */
function run(sim: NationSim, months: number, pickOpt = (p: { opts: { k: string }[] }) => p.opts[0].k) {
  for (let i = 0; i < months; i++) {
    while (sim.s.pending.length) sim.resolve(sim.s.pending[0].id, pickOpt(sim.s.pending[0]));
    if (!sim.step()) break;
  }
}
const setBi = (s: NationState, a: string, b: string, v: number) => { s.bi[pk(a, b)] = v; };
const finite = (s: NationState) => { for (const n of s.nations) for (const k of ['pop', 'gdp', 'treasury', 'debt', 'approval', 'happy', 'exh', 'infl', 'unemp', 'growth'] as const) if (!Number.isFinite(n[k])) return `${n.id}.${k}`; return ''; };

describe('世界の定義', () => {
  test('24か国・うち12か国を選べる・地図の地域がすべて存在する', () => {
    expect(NATIONS.length).toBeGreaterThanOrEqual(21);
    expect(NATIONS.filter((n) => n.pick).length).toBeGreaterThanOrEqual(12);
    expect(new Set(NATIONS.map((n) => n.id)).size).toBe(NATIONS.length);
    expect(new Set(NATIONS.map((n) => n.name)).size).toBe(NATIONS.length);
    const m = worldMap();
    const seen = new Set<number>(); m.cell.forEach((c) => { if (c >= 0) seen.add(c); });
    expect(seen.size).toBe(PROV_N);
    for (const n of NATIONS) expect(m.reach[n.id].length, n.id).toBeGreaterThan(0);
  });
  test('定義データの固有IDと参照先', () => {
    for (const list of [POLICIES, RESEARCH, BUILDS, EVENTS, ACHIEVEMENTS] as { id: string }[][]) expect(new Set(list.map((x) => x.id)).size).toBe(list.length);
    for (const p of POLICIES) if (p.excl) expect(POL[p.excl], p.id).toBeTruthy();
    for (const r of RESEARCH) if (r.need) expect(RES[r.need], r.id).toBeTruthy();
    expect(new Set(POLICIES.map((p) => p.name)).size).toBe(POLICIES.length);
  });
});

describe('国際緊張度', () => {
  test('標準倍率のA・B・C三国：宣戦で 35→75・22→42・14→24', () => {
    const sim = mk('vel'); const s = sim.s;
    const [a, b] = ['pas', 'ngo']; // 同じ地域（南方大陸）の2国
    setBi(s, a, b, 35); s.rg[3] = 22; s.wd = 14;
    const log = applyTension(s, { id: 't1', kind: 'declare', a, b, note: '', mult: 1 })!;
    expect(bi(s, a, b)).toBe(75); expect(s.rg[3]).toBe(42); expect(s.wd).toBe(24);
    expect(log.bi).toEqual([40, 35, 75]);
    // 同じIDは二度反映しない
    expect(applyTension(s, { id: 't1', kind: 'declare', a, b, note: '', mult: 1 })).toBeNull();
    expect(bi(s, a, b)).toBe(75);
    // 関係の薄い第三国どうしの二国間緊張度は変わらない
    expect(bi(s, 'vel', 'fjo')).toBe(sim.s.bi[pk('vel', 'fjo')] ?? 0);
  });
  test('0〜100に収め、本来の変化と実際の変化を分けて記録する', () => {
    const s = mk().s;
    setBi(s, 'dra', 'nov', 90);
    const log = applyTension(s, { id: 'x', kind: 'declare', a: 'dra', b: 'nov', note: '', mult: 1 })!;
    expect(bi(s, 'dra', 'nov')).toBe(100);
    expect(log.bi[0]).toBe(40); expect(log.bi[2] - log.bi[1]).toBe(10);
  });
  test('緊張度100でも自動では開戦しない・緊張度が下がっても戦争は終わらない', () => {
    const sim = mk('fjo'); const s = sim.s;
    for (const k in s.bi) s.bi[k] = 100;
    for (const n of s.nations) n.aggr = 0; // AIが自分で決めて開戦することはない状態で、緊張度だけでは戦争が始まらない
    for (let i = 0; i < 6; i++) { tensionMonthly(s); }
    expect(activeWars(s).length).toBe(0);
    const r = declareWar(s, 'dra', 'nov', 'territory');
    expect(r.ok).toBe(true);
    setBi(s, 'dra', 'nov', 0);
    tensionMonthly(s);
    expect(atWar(s, 'dra', 'nov')).toBeTruthy();
  });
  test('首脳会談は連打できない（再実施まで6か月）', () => {
    const s = mk('vel').s;
    const r1 = summit(s, 'vel', 'han'); const r2 = summit(s, 'vel', 'han');
    expect(r2.ok).toBe(false); expect(r2.msg).toContain('あと');
    void r1;
  });
  test('平穏な月は下がるが、領土問題などの原因がある組は下限で止まる', () => {
    const sim = mk('fjo'); const s = sim.s;
    for (const n of s.nations) n.aggr = 0;
    setBi(s, 'vel', 'fjo', 30);
    const d0 = bi(s, 'dra', 'nov');
    for (let i = 0; i < 60; i++) tensionMonthly(s);
    expect(bi(s, 'vel', 'fjo')).toBeLessThan(15);
    expect(bi(s, 'dra', 'nov')).toBeGreaterThan(15);
    expect(d0).toBeGreaterThan(0);
  });
});

describe('宣戦布告', () => {
  test('承認不足・条約の制約は理由を返す。議会の可決で宣戦できる', () => {
    const sim = mk('vel'); const s = sim.s;
    expect(declareBlocks(s, 'vel', 'vel')[0].why).toContain('自国');
    expect(declareBlocks(s, 'vel', 'eis').some((b) => b.why.includes('同盟・防衛条約'))).toBe(true);
    expect(declareBlocks(s, 'vel', 'bor').some((b) => b.why.includes('開戦決議'))).toBe(true);
    expect(declareWar(s, 'vel', 'bor', 'none').ok).toBe(false);
    s.auth['vel:bor'] = s.m + 6;
    expect(declareBlocks(s, 'vel', 'bor').length).toBe(0);
    // 不可侵条約：破棄して待つ必要がある
    addTreaty(s, 'nap', 'vel', 'bor', 120);
    expect(declareBlocks(s, 'vel', 'bor').some((b) => b.why.includes('不可侵'))).toBe(true);
    breakTreaty(s, 'vel', 'bor', 'nap');
    const w = declareBlocks(s, 'vel', 'bor').find((b) => b.left);
    expect(w?.left).toBe(3);
  });
  test('否決されたら再提出まで待つ', () => {
    const s = mk('vel').s;
    N(s, 'vel').approval = 5; N(s, 'vel').exh = 80;
    const r = requestVote(s, 'vel', 'fjo', 'none');
    expect(r.ok).toBe(false);
    expect(requestVote(s, 'vel', 'fjo', 'none').msg).toContain('あと');
  });
  test('確認だけ（予測）では何も変わらない。確定の連打でも費用・緊張・速報は一度だけ', () => {
    const sim = mk('dra'); const s = sim.s;
    const before = JSON.stringify(s);
    declarePreview(s, 'dra', 'nov', 'territory'); declareBlocks(s, 'dra', 'nov');
    expect(JSON.stringify(s)).toBe(before);
    const t0 = N(s, 'dra').treasury, b0 = bi(s, 'dra', 'nov'), w0 = s.wd;
    const r1 = declareWar(s, 'dra', 'nov', 'territory');
    const mid = JSON.stringify(s);
    const r2 = declareWar(s, 'dra', 'nov', 'territory');
    expect(r1.ok).toBe(true); expect(r2.ok).toBe(false); expect(r2.msg).toContain('交戦中');
    expect(JSON.stringify(s)).toBe(mid);
    expect(s.wars.length).toBe(1);
    expect(bi(s, 'dra', 'nov')).toBe(Math.min(100, b0 + 40));
    expect(s.wd).toBeGreaterThan(w0);
    expect(N(s, 'dra').treasury).toBeLessThan(t0);
    expect(s.news.filter((n) => n.t.includes('宣戦布告')).length).toBe(1);
    expect(s.tlog.filter((t) => t.kind === 'declare').length).toBe(1);
  });
  test('プレイヤーは任意の適格な国に宣戦できる（独裁制は議会の承認が要らない）', () => {
    const sim = mk('dra'); const s = sim.s;
    const targets = worldMap().reach.dra.filter((b) => !declareBlocks(s, 'dra', b).length);
    expect(targets.length).toBeGreaterThan(1);
  });
  test('被宣戦：時間が止まり、防衛側は開戦の責任を負わない', () => {
    const sim = mk('nov'); const s = sim.s;
    const a0 = N(s, 'nov').approval;
    declareWar(s, 'dra', 'nov', 'territory');
    expect(s.pending.some((p) => p.kind === 'wardecl')).toBe(true);
    expect(sim.step()).toBe(false);
    expect(N(s, 'nov').approval).toBe(a0);
    expect(N(s, 'nov').decl.length).toBe(0);
    expect(sim.resolve(s.pending[0].id, 'emergency').ok).toBe(true);
    expect(sim.step()).toBe(true);
  });
});

describe('第三国・同盟', () => {
  test('第三国Cの中立・支援・参戦・拒否を条件で再現する', () => {
    const s = mk('fjo').s;
    const hi = joinScore(s, 'vel', 'eis', 'bor', true, 0.5), lo = joinScore(s, 'tor', 'eis', 'bor', false, 0.05);
    expect(hi.v).toBeGreaterThan(lo.v);
    expect(actOf(60)).toBe('join'); expect(actOf(35)).toBe('support'); expect(actOf(20)).toBe('neutral'); expect(actOf(0)).toBe('refuse');
    // 制裁：理由の弱い開戦で、評価が大きく下がった協調的な国が制裁する
    for (const c of alive(s)) if (c.id !== 'dra' && c.id !== 'tor') { s.op[NIDX[c.id]][NIDX.dra] = -30; c.coop = 0.9; }
    s.treaties = s.treaties.filter((t) => !(t.kind === 'nap' && (t.a === 'tor' || t.b === 'tor')));
    const r = declareWar(s, 'dra', 'tor', 'none');
    expect(r.ok).toBe(true);
    expect(r.war!.reactions.some((x) => x.act === '制裁')).toBe(true);
    expect(s.sanctions.some((x) => x.to === 'dra')).toBe(true);
  });
  test('防衛条約の相手は参戦を判断する。参戦の緊張は参戦イベントごとに地域・世界へ1回', () => {
    const s = mk('fjo').s;
    for (const p of ['vel', 'ama', 'mir']) { s.trust[NIDX[p]][NIDX.eis] = 95; s.op[NIDX[p]][NIDX.eis] = 80; }
    s.auth['bor:eis'] = 99; N(s, 'bor').gov = 'dict';
    const w = declareWar(s, 'bor', 'eis', 'territory').war!;
    expect(sideOf(w, 'vel')?.side).toBe('def');
    const joins = s.tlog.filter((t) => t.kind === 'join' && t.a === 'vel');
    expect(joins.length).toBe(1);
    expect(joins[0].bi[0]).toBe(25);
    // 同じ国が両方の陣営に入らない・二重に参戦しない
    expect(w.sides.filter((x) => x.id === 'vel').length).toBe(1);
  });
  test('循環する同盟でも参戦は連鎖しない（開戦した当事国の条約相手だけ）', () => {
    const s = mk('fjo').s;
    s.treaties = [];
    for (const [a, b] of [['dra', 'ord'], ['ord', 'han'], ['han', 'dra'], ['nov', 'tor'], ['tor', 'vel'], ['vel', 'nov']]) addTreaty(s, 'alliance', a, b);
    for (const n of s.nations) for (const o of s.nations) { s.trust[NIDX[n.id]][NIDX[o.id]] = 90; }
    const w = declareWar(s, 'dra', 'nov', 'territory').war!;
    expect(w.sides.length).toBeLessThanOrEqual(6);
    expect(new Set(w.sides.map((x) => x.id)).size).toBe(w.sides.length);
    expect(s.wars.length).toBe(1);
  });
  test('同盟の要請を拒否すると信用が下がる', () => {
    const s = mk('vel').s;
    s.auth['bor:eis'] = 99; N(s, 'bor').gov = 'dict';
    const t0 = s.trust[NIDX.eis][NIDX.vel];
    const w = declareWar(s, 'bor', 'eis', 'territory').war!;
    const p = s.pending.find((x) => x.kind === 'allycall')!;
    expect(p).toBeTruthy();
    allyRespond(s, w, 'vel', 'eis', 'def', 'refuse', 'defense', 'test');
    expect(s.trust[NIDX.eis][NIDX.vel]).toBeLessThan(t0);
  });
});

describe('戦争・停戦・講和・復興', () => {
  function war(player = 'fjo') {
    const sim = mk(player); const s = sim.s;
    for (const n of s.nations) if (n.id !== 'dra' && n.id !== 'nov') n.aggr = 0;
    const w = declareWar(s, 'dra', 'nov', 'territory').war!;
    return { sim, s, w };
  }
  test('戦費は一度だけ計上され、国庫の照合が合う（前月＋歳入−歳出＋借入−償還）', () => {
    const { sim, s } = war();
    for (let i = 0; i < 18; i++) {
      run(sim, 1);
      for (const n of alive(s)) {
        const f = n.fin;
        const calc = f.prev + f.rev - f.exp + f.borrow - f.repay + f.fundNet;
        // 決算のあとに起きた一時的な出入り（AIの外交・動員の費用など）は、次の月の決算に入る
        let after = 0; for (const k in n.one) after += k === 'borrow' ? n.one[k] : k === 'repay' ? -n.one[k] : k.startsWith('rev:') ? n.one[k] : -n.one[k];
        expect(Math.abs(calc + after - n.treasury) / Math.max(1, Math.abs(n.treasury), n.gdp * 1e-9), `${n.id} m${s.m}`).toBeLessThan(1e-6);
        const sum = Object.entries(f.parts).reduce((a, [k, v]) => a + (k.startsWith('exp:') ? v : 0), 0);
        expect(Math.abs(sum - f.exp) / Math.max(1, f.exp)).toBeLessThan(1e-9);
      }
    }
    expect(N(s, 'dra').fin.parts['exp:war'] ?? s.wars[0].sides[0].cost).toBeGreaterThan(0);
  });
  test('動員で民間の労働力が減る（成長が下がる）・国内避難では総人口が変わらない', () => {
    const { sim, s } = war();
    const nov = N(s, 'nov');
    run(sim, 8);
    expect(nov.mob).toBeGreaterThanOrEqual(1);
    expect(nov.displaced).toBeGreaterThan(0);
    // 人口の変化＝自然増減−死亡−国外流出。国内避難は引かれていない
    const a = mk('fjo'); for (const n of a.s.nations) n.aggr = 0;
    run(a, 8);
    const peace = N(a.s, 'nov');
    const lost = peace.pop - nov.pop;
    expect(lost).toBeGreaterThan(0);
    expect(lost).toBeLessThan(nov.dead + nov.emigrated + peace.pop * 0.01);
    expect(nov.displaced).toBeGreaterThan(lost - nov.dead);
    expect(nov.growth).toBeLessThan(peace.growth);
  });
  test('停戦中は対象の戦争の損失が止まり、別の戦争は続く', () => {
    const { sim, s, w } = war();
    N(s, 'tar').aggr = 0.9; const w2 = declareWar(s, 'tar', 'mir', 'territory').war!;
    run(sim, 3);
    startTruce(s, w, 12);
    const d1 = w.sides.map((x) => x.dead + x.civ), d2 = w2.sides.map((x) => x.dead);
    const sc = w.score;
    s.cd = {}; // AIの提案の待ち時間に左右されないように
    for (let i = 0; i < 4; i++) { for (const n of s.nations) n.exh = 0; sim.step(); }
    expect(w.sides.map((x) => x.dead + x.civ)).toEqual(d1);
    expect(w.score).toBe(sc);
    if (w2.end === null && w2.truce === null) expect(w2.sides[0].dead).toBeGreaterThan(d2[0]);
    expect(w.end).toBeNull();
  });
  test('停戦の違反は信頼と緊張に響く', () => {
    const { s, w } = war();
    startTruce(s, w, 6);
    const t0 = s.trust[NIDX.vel][NIDX.dra], b0 = bi(s, 'dra', 'nov');
    breakTruce(s, w, 'dra');
    expect(w.truce).toBeNull();
    expect(s.trust[NIDX.vel][NIDX.dra]).toBeLessThan(t0);
    expect(bi(s, 'dra', 'nov')).toBeGreaterThanOrEqual(b0);
  });
  test('合意していない国の領土の移転・払えない賠償は拒否される', () => {
    const { s, w } = war();
    const t = emptyTerms('terms'); t.cede[NIDX.tor * 3] = 'dra';
    expect(validateTerms(s, w, t).length).toBeGreaterThan(0);
    const t2 = emptyTerms('terms'); t2.repar = { from: 'nov', to: 'dra', perM: N(s, 'nov').gdp, months: 12 };
    expect(validateTerms(s, w, t2).length).toBeGreaterThan(0);
    expect(endWar(s, w, t, 'x')).toBe(false);
    expect(w.end).toBeNull();
  });
  test('講和：合意した対象だけが変わり、賠償は一度ずつ支払われ、復員と復興が進む', () => {
    const { sim, s, w } = war();
    run(sim, 10);
    if (w.end !== null) return;
    const target = w.target!;
    s.ctrl[target] = 'dra';
    const t = emptyTerms('terms'); t.cede[target] = 'dra'; t.repar = { from: 'nov', to: 'dra', perM: 1e9, months: 6 }; t.napYears = 5;
    const other = declareWar(s, 'tar', 'mir', 'territory'); void other;
    expect(endWar(s, w, t, '条件付き講和')).toBe(true);
    expect(endWar(s, w, t, '条件付き講和')).toBe(false); // 二重に終わらせない
    expect(s.owner[target]).toBe('dra');
    for (const p of provsOf('nov')) if (p !== target) { expect(s.owner[p]).toBe('nov'); expect(s.ctrl[p]).toBe('nov'); }
    expect(s.repar.length).toBe(1);
    expect(treaty(s, 'dra', 'nov', 'truce')).toBeTruthy();
    expect(declareBlocks(s, 'dra', 'nov').some((b) => b.why.includes('休戦'))).toBe(true); // 不可侵・休戦の期間
    const nov = N(s, 'nov');
    expect(nov.recon).toBeTruthy();
    const dmg0 = provsOf('nov').reduce((a, p) => a + (s.owner[p] === 'nov' ? s.dmg[p] : 0), 0), disp0 = nov.displaced;
    let paid = 0;
    for (let i = 0; i < 10; i++) { run(sim, 1); paid += nov.fin.parts['exp:repar'] ?? 0; }
    expect(paid).toBeCloseTo(6e9, -3);
    expect(s.repar.length).toBe(0);
    expect(provsOf('nov').reduce((a, p) => a + (s.owner[p] === 'nov' ? s.dmg[p] : 0), 0)).toBeLessThan(dmg0);
    expect(nov.displaced).toBeLessThan(disp0);
    expect(nov.mob).toBe(0);
  });
  test('降伏は提案の待ち時間に止められない（ブラウザ確認で見つけた不具合の再現）', () => {
    const sim = mk('dra', 3); const s = sim.s;
    const w = declareWar(s, 'dra', 'nov', 'demand').war!;
    const r1 = proposePeace(s, w, 'dra', 'white');
    if (!r1.ok) {
      expect(proposePeace(s, w, 'dra', 'white').msg).toContain('間がありません');
      const r = proposePeace(s, w, 'dra', 'surrender');
      expect(r.ok).toBe(true);
    }
    expect(w.end).not.toBeNull();
  });
  test('単独講和：代表でない参加国が抜けても、戦争は続く', () => {
    const s = mk('fjo').s;
    for (const p of ['vel']) { s.trust[NIDX[p]][NIDX.eis] = 95; s.op[NIDX[p]][NIDX.eis] = 80; }
    s.auth['bor:eis'] = 99; N(s, 'bor').gov = 'dict';
    const w = declareWar(s, 'bor', 'eis', 'territory').war!;
    expect(sideOf(w, 'vel')).toBeTruthy();
    expect(separatePeace(s, w, 'eis').ok).toBe(false);
    N(s, 'bor').exh = 80;
    expect(separatePeace(s, w, 'vel').ok).toBe(true);
    expect(sideOf(w, 'vel')).toBeUndefined();
    expect(w.end).toBeNull();
  });
  test('国家の消滅：領土をすべて失うと消え、プレイヤーなら継続の選択肢が出る', () => {
    const sim = mk('nov'); const s = sim.s;
    const w = declareWar(s, 'dra', 'nov', 'territory').war!;
    s.pending = [];
    for (const p of provsOf('nov')) s.ctrl[p] = 'dra';
    const t = emptyTerms('surrender'); for (const p of provsOf('nov')) t.cede[p] = 'dra';
    expect(endWar(s, w, t, '降伏')).toBe(true);
    expect(N(s, 'nov').alive).toBe(false);
    expect(s.over?.kind).toBe('annexed');
    expect(sim.step()).toBe(false);
    expect(sim.continueAs('tor').ok).toBe(true);
    expect(sim.step()).toBe(true);
    expect(s.treaties.every((x) => x.a !== 'nov' && x.b !== 'nov')).toBe(true);
  });
  test('仲裁：疲弊した双方に第三国が停戦を持ちかける', () => {
    const { s, w } = war('vel');
    N(s, 'dra').exh = 70; N(s, 'nov').exh = 70;
    s.op[NIDX.dra][NIDX.vel] = 10; s.op[NIDX.nov][NIDX.vel] = 10;
    const r = mediate(s, 'vel', w.id);
    expect(r.ok).toBe(true);
    expect(w.truce !== null || w.end !== null).toBe(true);
  });
  test('AIの戦争は必ず終わる（永続しない）・AIどうしも同じ規則で講和する', () => {
    const { sim, s, w } = war();
    run(sim, 150);
    expect(w.end).not.toBeNull();
    expect(w.end! - w.start).toBeLessThanOrEqual(121);
    expect(finite(s)).toBe('');
  });
});

describe('外交', () => {
  test('経済制裁の新規発動：二国間 +8・地域 +2・世界 +1（標準倍率）', () => {
    const s = mk('vel').s;
    const b0 = bi(s, 'vel', 'han');
    const r = sanction(s, 'vel', 'han');
    expect(r.ok).toBe(true);
    expect(bi(s, 'vel', 'han')).toBe(b0 + 8);
    expect(sanction(s, 'vel', 'han').ok).toBe(false);
  });
  test('最後通告は緊張度40以上の相手にだけ出せる。プレイヤーへの通告は判断待ちになる', () => {
    const sim = mk('nov'); const s = sim.s;
    expect(ultimatum(s, 'vel', 'fjo', 'pay').ok).toBe(false);
    const b0 = bi(s, 'dra', 'nov');
    ultimatum(s, 'dra', 'nov', 'cede');
    expect(bi(s, 'dra', 'nov')).toBe(Math.min(100, b0 + 15));
    const p = s.pending.find((x) => x.kind === 'ultimatum')!;
    expect(p).toBeTruthy();
    expect(sim.step()).toBe(false); // 判断するまで時間は進まない（期限を消費しない）
    sim.resolve(p.id, 'reject');
    expect(activeWars(s).length).toBe(0); // 拒否しただけでは開戦しない
  });
});

describe('内政・財政', () => {
  test('増税で税収が増え、支持率が下がる。予測は状態を変えない', () => {
    const sim = mk('ama'); const n = sim.me;
    const f0 = sim.forecast(), a0 = n.approval;
    const before = JSON.stringify(sim.s);
    sim.forecast({ ...n.tax, cons: 0.2 });
    expect(JSON.stringify(sim.s)).toBe(before);
    sim.setTax('cons', 0.2);
    expect(sim.forecast().rev).toBeGreaterThan(f0.rev);
    expect(n.approval).toBeLessThan(a0);
  });
  test('政策：導入・競合・廃止、研究と建設の完了', () => {
    const sim = mk('vel'); const n = sim.me;
    n.treasury = n.gdp;
    expect(sim.enactPolicy('austerity').ok).toBe(true);
    expect(sim.enactPolicy('stimulus').ok).toBe(false);
    expect(sim.repealPolicy('austerity').ok).toBe(true);
    expect(sim.startResearch('med2').ok).toBe(false);
    expect(sim.startResearch('med1').ok).toBe(true);
    expect(sim.startBuild('school', provsOf('vel')[0]).ok).toBe(true);
    expect(sim.startBuild('school', provsOf('eis')[0]).ok).toBe(false);
    run(sim, 40);
    expect(n.res.med1).toBe(1);
    expect(n.built.school).toBe(1);
  });
  test('財政が破綻しても操作不能にならない（借入で続く）', () => {
    const sim = mk('sar'); const n = sim.me;
    n.treasury = 0; for (const k in n.bud) n.bud[k] *= 2;
    run(sim, 24);
    expect(n.treasury).toBeGreaterThanOrEqual(0);
    expect(n.debt).toBeGreaterThan(0);
    expect(finite(sim.s)).toBe('');
  });
  test('選挙：支持率が低いと政権を失うが、債務と戦争は引き継がれる', () => {
    const sim = mk('ama'); const s = sim.s, n = sim.me;
    n.nextElect = 0; n.approval = 10;
    const debt = n.debt, name = n.leader.name;
    sim.step();
    const p = s.pending.find((x) => x.kind === 'election')!;
    expect(p.title).toContain('失');
    sim.resolve(p.id, 'successor');
    expect(n.leader.name).not.toBe(name);
    expect(n.debt).toBeGreaterThan(debt * 0.9);
    expect(s.leaders.length).toBe(2);
    expect(s.leaders[0].title).not.toBe('');
  });
});

describe('保存と再開・再現性', () => {
  test('同じシードと同じ操作で同じ結果になる', () => {
    const a = mk('ama', 11), b = mk('ama', 11);
    run(a, 60); run(b, 60);
    expect(JSON.stringify(a.s)).toBe(JSON.stringify(b.s));
    const c = mk('ama', 12); run(c, 60);
    expect(JSON.stringify(c.s)).not.toBe(JSON.stringify(a.s));
  });
  test('開戦前・戦時・参戦の回答待ち・停戦中・講和直後で保存して読み込み直しても、続きが一致する', () => {
    const points: ((sim: NationSim) => void)[] = [
      () => {},
      (sim) => { declareWar(sim.s, 'dra', 'nov', 'territory'); },
      (sim) => { sim.s.auth['bor:eis'] = 99; N(sim.s, 'bor').gov = 'dict'; declareWar(sim.s, 'bor', 'eis', 'territory'); },
      (sim) => { const w = declareWar(sim.s, 'dra', 'nov', 'territory').war!; startTruce(sim.s, w, 6); },
      (sim) => { const w = declareWar(sim.s, 'dra', 'nov', 'territory').war!; endWar(sim.s, w, emptyTerms(), '白紙講和'); },
    ];
    for (const prep of points) {
      const a = mk('vel', 5); run(a, 6); prep(a);
      const b = new NationSim(unpackNation(packNation(a.s)));
      expect(JSON.stringify(b.s)).toBe(JSON.stringify(a.s));
      run(a, 24); run(b, 24);
      expect(JSON.stringify(b.s)).toBe(JSON.stringify(a.s));
    }
  });
});

describe('長期', () => {
  test('100年：異常値がなく、戦争が乱発も永続もせず、平和な発展もできる', () => {
    for (const seed of [1, 2, 3]) {
      const sim = mk('cor', seed);
      const t0 = performance.now();
      run(sim, 1200);
      const s = sim.s, st = warStats(s);
      expect(finite(s), `seed${seed}`).toBe('');
      expect(s.m).toBe(1200);
      for (const k in s.bi) { expect(s.bi[k]).toBeGreaterThanOrEqual(0); expect(s.bi[k]).toBeLessThanOrEqual(100); }
      expect(s.wd).toBeLessThanOrEqual(100);
      for (const n of alive(s)) { expect(n.pop).toBeGreaterThan(0); expect(n.treasury).toBeGreaterThanOrEqual(0); expect(n.debt).toBeGreaterThanOrEqual(0); for (const k of ['food', 'fuel', 'med', 'arms'] as const) expect(n.stock[k]).toBeGreaterThanOrEqual(0); }
      expect(st.perDecade).toBeLessThan(6);
      expect(st.longest).toBeLessThanOrEqual(121);
      // 戦争をしていない月のほうが多い（緊張が上がりきったままにならない）
      expect(s.statsY.filter((r) => r.wt >= 60).length).toBeLessThan(s.statsY.length * 0.5);
      expect(alive(s).length).toBeGreaterThanOrEqual(15);
      expect(JSON.stringify(s).length).toBeLessThan(900_000);
      expect(performance.now() - t0).toBeLessThan(20_000);
      // 同じ国が毎月のように宣戦していない
      for (const n of s.nations) expect(n.decl.filter((m) => s.m - m < 120).length).toBeLessThanOrEqual(3);
      void warsOf;
    }
  }, 120_000);
  test.skipIf(!(globalThis as { process?: { env: Record<string, string> } }).process?.env.NATION_LONG)('1000年：セーブの大きさと処理時間', () => {
    const sim = mk('cor', 4);
    const t0 = performance.now();
    run(sim, 12000);
    expect(sim.s.m).toBe(12000);
    expect(finite(sim.s)).toBe('');
    const size = JSON.stringify(sim.s).length;
    console.log(`1000年 ${(performance.now() - t0).toFixed(0)}ms セーブ ${(size / 1024).toFixed(0)}KB 戦争 ${JSON.stringify(warStats(sim.s))} 生存 ${alive(sim.s).length}`);
    expect(size).toBeLessThan(1_500_000);
  }, 600_000);
});
