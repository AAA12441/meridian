// 国家運営モード（v36・v36.1で実在の国に）：受け入れテスト。緊張度・宣戦・参戦・戦費と国庫・停戦・講和・復興・保存と再開・長期
import { describe, expect, test } from 'vitest';
import { NationSim } from '../src/engine/nation/sim';
import { N, activeWars, addTreaty, alive, atWar, pk, sideOf, treaty, warsOf } from '../src/engine/nation/core';
import { applyTension, bi, tensionMonthly } from '../src/engine/nation/tension';
import { NATIONS, NDEF, NIDX, PROV_N, INIT_TREATIES, PROJECTORS, provArea, worldMap, provsOf, nameSet, partiesFor, PARTIES } from '../src/engine/nation/data';
import { declareBlocks, declareWar, declarePreview, emptyTerms, endWar, joinScore, actOf, proposePeace, requestVote, separatePeace, startTruce, validateTerms, breakTruce, allyRespond } from '../src/engine/nation/war';
import { breakTreaty, mediate, sanction, summit, ultimatum } from '../src/engine/nation/diplomacy';
import { warStats } from '../src/engine/nation/ai';
import { POLICIES, RESEARCH, BUILDS, EVENTS, ACHIEVEMENTS, POL, RES, TUNE } from '../src/engine/nation/content';
import { packNation, unpackNation, OLD_WORLD_MSG } from '../src/engine/nation/store';
import { frictionMonthly } from '../src/engine/nation/tension';
import type { NationState } from '../src/engine/nation/types';

const mk = (player = 'JP', seed = 7, extra = {}) => NationSim.create({ seed, player, diff: 'normal', ...extra });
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
  test('実在の194の主権国家・すべて選べる・名前は本編の表と同じ・地図の地域がある', () => {
    expect(NATIONS.length).toBe(194);
    expect(NATIONS.every((n) => n.pick)).toBe(true);
    expect(new Set(NATIONS.map((n) => n.id)).size).toBe(NATIONS.length);
    expect(new Set(NATIONS.map((n) => n.name)).size).toBe(NATIONS.length);
    expect(NDEF.JP.name).toBe('日本'); expect(NDEF.JP.capital).toBe('東京'); expect(NDEF.JP.flag).toBe('🇯🇵');
    expect(NDEF.JP.pop).toBeGreaterThan(11000); expect(NDEF.JP.pop).toBeLessThan(13000); // 万人
    expect(NDEF.US.gov).toBe('pres'); expect(NDEF.CN.gov).toBe('oneparty'); expect(NDEF.SA.gov).toBe('amon'); expect(NDEF.CH.gov).toBe('parl');
    // 経済地域（台湾・香港など）は国として扱わない
    for (const iso of ['TW', 'HK', 'MO']) expect(NDEF[iso]).toBeUndefined();
    const m = worldMap();
    const seen = new Set<number>(); m.cell.forEach((c) => { if (c >= 0) seen.add(c); });
    // 小さな国（地図の格子より小さい）を除き、地域は地図にある
    for (let p = 0; p < PROV_N; p++) if (provArea(p) > 400) expect(seen.has(p), `${p}`).toBe(true);
    for (const n of NATIONS) expect(m.reach[n.id].length, n.id).toBeGreaterThan(0);
    // 隣国と近い海の国
    expect(m.nadj.FR).toContain('DE'); expect(m.nadj.US).toContain('MX');
    for (const x of ['KR', 'CN', 'RU']) expect(m.reach.JP).toContain(x);
    expect(m.reach.GB).toContain('FR');
    // 届く関係は両方向（遠征できる国からの一方向を除く）
    for (const a in m.reach) for (const b of m.reach[a]) if (!PROJECTORS.includes(a)) expect(m.reach[b], `${a}-${b}`).toContain(a);
  });
  test('開始時の条約は基準日の枠組みだけ・現実の対立や領土問題は入れない・指導者は架空の人物', () => {
    const s = mk('JP').s;
    expect(s.disputes.length).toBe(0);
    expect(treaty(s, 'US', 'JP', 'defense')).toBeTruthy();
    expect(treaty(s, 'US', 'DE', 'defense')).toBeTruthy(); // NATO
    expect(treaty(s, 'FR', 'DE', 'fta')).toBeTruthy(); // EU
    expect(treaty(s, 'JP', 'CN', 'defense')).toBeFalsy();
    expect(INIT_TREATIES.every((t) => t.a in NIDX && t.b in NIDX)).toBe(true);
    // 二国間緊張度の初期値は小さい（固定の対立値を入れていない）
    expect(Math.max(...Object.values(s.bi))).toBeLessThan(20);
    // 指導者の名前は国ごとの架空の名前の組み合わせから作る
    const jp = N(s, 'JP').leader.name, ns = nameSet('JP');
    expect(ns.s.some((x) => jp.startsWith(x))).toBe(true);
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
    const sim = mk('US'); const s = sim.s;
    const [a, b] = ['AR', 'CL']; // 同じ地域（中南米・カリブ＝5番目）の2国
    setBi(s, a, b, 35); s.rg[5] = 22; s.wd = 14;
    const log = applyTension(s, { id: 't1', kind: 'declare', a, b, note: '', mult: 1 })!;
    expect(bi(s, a, b)).toBe(75); expect(s.rg[5]).toBe(42); expect(s.wd).toBe(24);
    expect(log.bi).toEqual([40, 35, 75]);
    // 同じIDは二度反映しない
    expect(applyTension(s, { id: 't1', kind: 'declare', a, b, note: '', mult: 1 })).toBeNull();
    expect(bi(s, a, b)).toBe(75);
    // 関係の薄い第三国どうしの二国間緊張度は変わらない
    expect(bi(s, 'US', 'AT')).toBe(sim.s.bi[pk('US', 'AT')] ?? 0);
  });
  test('0〜100に収め、本来の変化と実際の変化を分けて記録する', () => {
    const s = mk().s;
    setBi(s, 'IR', 'AM', 90);
    const log = applyTension(s, { id: 'x', kind: 'declare', a: 'IR', b: 'AM', note: '', mult: 1 })!;
    expect(bi(s, 'IR', 'AM')).toBe(100);
    expect(log.bi[0]).toBe(40); expect(log.bi[2] - log.bi[1]).toBe(10);
  });
  test('緊張度100でも自動では開戦しない・緊張度が下がっても戦争は終わらない', () => {
    const sim = mk('AT'); const s = sim.s;
    for (const k in s.bi) s.bi[k] = 100;
    for (const n of s.nations) n.aggr = 0; // AIが自分で決めて開戦することはない状態で、緊張度だけでは戦争が始まらない
    for (let i = 0; i < 6; i++) { tensionMonthly(s); }
    expect(activeWars(s).length).toBe(0);
    const r = declareWar(s, 'IR', 'AM', 'territory');
    expect(r.ok).toBe(true);
    setBi(s, 'IR', 'AM', 0);
    tensionMonthly(s);
    expect(atWar(s, 'IR', 'AM')).toBeTruthy();
  });
  test('首脳会談は連打できない（再実施まで6か月）', () => {
    const s = mk('US').s;
    const r1 = summit(s, 'US', 'CN'); const r2 = summit(s, 'US', 'CN');
    expect(r2.ok).toBe(false); expect(r2.msg).toContain('あと');
    void r1;
  });
  test('平穏な月は下がるが、領土問題などの原因がある組は下限で止まる', () => {
    const sim = mk('AT'); const s = sim.s;
    for (const n of s.nations) n.aggr = 0;
    setBi(s, 'US', 'AT', 30);
    // 領土問題（ゲーム内の架空の出来事）を作る
    s.disputes.push({ prov: provsOf('AM')[1], by: 'IR' }); setBi(s, 'IR', 'AM', 40);
    for (let i = 0; i < 60; i++) tensionMonthly(s);
    expect(bi(s, 'US', 'AT')).toBeLessThan(15);
    expect(bi(s, 'IR', 'AM')).toBeGreaterThan(15);
  });
});

describe('宣戦布告', () => {
  test('承認不足・条約の制約は理由を返す。議会の可決で宣戦できる', () => {
    const sim = mk('US'); const s = sim.s;
    expect(declareBlocks(s, 'US', 'US')[0].why).toContain('自国');
    expect(declareBlocks(s, 'US', 'DE').some((b) => b.why.includes('同盟・防衛条約'))).toBe(true);
    expect(declareBlocks(s, 'US', 'CH').some((b) => b.why.includes('開戦決議'))).toBe(true);
    expect(declareWar(s, 'US', 'CH', 'none').ok).toBe(false);
    s.auth['US:CH'] = s.m + 6;
    expect(declareBlocks(s, 'US', 'CH').length).toBe(0);
    // 不可侵条約：破棄して待つ必要がある
    addTreaty(s, 'nap', 'US', 'CH', 120);
    expect(declareBlocks(s, 'US', 'CH').some((b) => b.why.includes('不可侵'))).toBe(true);
    breakTreaty(s, 'US', 'CH', 'nap');
    const w = declareBlocks(s, 'US', 'CH').find((b) => b.left);
    expect(w?.left).toBe(3);
  });
  test('否決されたら再提出まで待つ', () => {
    const s = mk('US').s;
    N(s, 'US').approval = 5; N(s, 'US').exh = 80;
    const r = requestVote(s, 'US', 'AT', 'none');
    expect(r.ok).toBe(false);
    expect(requestVote(s, 'US', 'AT', 'none').msg).toContain('あと');
  });
  test('確認だけ（予測）では何も変わらない。確定の連打でも費用・緊張・速報は一度だけ', () => {
    const sim = mk('IR'); const s = sim.s;
    const before = JSON.stringify(s);
    declarePreview(s, 'IR', 'AM', 'territory'); declareBlocks(s, 'IR', 'AM');
    expect(JSON.stringify(s)).toBe(before);
    const t0 = N(s, 'IR').treasury, b0 = bi(s, 'IR', 'AM'), w0 = s.wd;
    const r1 = declareWar(s, 'IR', 'AM', 'territory');
    const mid = JSON.stringify(s);
    const r2 = declareWar(s, 'IR', 'AM', 'territory');
    expect(r1.ok).toBe(true); expect(r2.ok).toBe(false); expect(r2.msg).toContain('交戦中');
    expect(JSON.stringify(s)).toBe(mid);
    expect(s.wars.length).toBe(1);
    expect(bi(s, 'IR', 'AM')).toBe(Math.min(100, b0 + 40));
    expect(s.wd).toBeGreaterThan(w0);
    expect(N(s, 'IR').treasury).toBeLessThan(t0);
    expect(s.news.filter((n) => n.t.includes('宣戦布告')).length).toBe(1);
    expect(s.tlog.filter((t) => t.kind === 'declare').length).toBe(1);
  });
  test('プレイヤーは任意の適格な国に宣戦できる（独裁制は議会の承認が要らない）', () => {
    const sim = mk('IR'); const s = sim.s;
    const targets = worldMap().reach.IR.filter((b) => !declareBlocks(s, 'IR', b).length);
    expect(targets.length).toBeGreaterThan(1);
  });
  test('被宣戦：時間が止まり、防衛側は開戦の責任を負わない', () => {
    const sim = mk('AM'); const s = sim.s;
    const a0 = N(s, 'AM').approval;
    declareWar(s, 'IR', 'AM', 'territory');
    expect(s.pending.some((p) => p.kind === 'wardecl')).toBe(true);
    expect(sim.step()).toBe(false);
    expect(N(s, 'AM').approval).toBe(a0);
    expect(N(s, 'AM').decl.length).toBe(0);
    expect(sim.resolve(s.pending[0].id, 'emergency').ok).toBe(true);
    expect(sim.step()).toBe(true);
  });
});

describe('第三国・同盟', () => {
  test('第三国Cの中立・支援・参戦・拒否を条件で再現する', () => {
    const s = mk('AT').s;
    const hi = joinScore(s, 'US', 'DE', 'CH', true, 0.5), lo = joinScore(s, 'TM', 'DE', 'CH', false, 0.05);
    expect(hi.v).toBeGreaterThan(lo.v);
    expect(actOf(60)).toBe('join'); expect(actOf(35)).toBe('support'); expect(actOf(20)).toBe('neutral'); expect(actOf(0)).toBe('refuse');
    // 制裁：理由の弱い開戦で、評価が大きく下がった協調的な国が制裁する
    for (const c of alive(s)) if (c.id !== 'IR' && c.id !== 'TM') { s.op[NIDX[c.id]][NIDX.IR] = -30; c.coop = 0.9; }
    s.treaties = s.treaties.filter((t) => !(t.kind === 'nap' && (t.a === 'TM' || t.b === 'TM')));
    const r = declareWar(s, 'IR', 'TM', 'none');
    expect(r.ok).toBe(true);
    expect(r.war!.reactions.some((x) => x.act === '制裁')).toBe(true);
    expect(s.sanctions.some((x) => x.to === 'IR')).toBe(true);
  });
  test('防衛条約の相手は参戦を判断する。参戦の緊張は参戦イベントごとに地域・世界へ1回', () => {
    const s = mk('AT').s;
    for (const p of ['US', 'JP', 'KR']) { s.trust[NIDX[p]][NIDX.DE] = 95; s.op[NIDX[p]][NIDX.DE] = 80; }
    s.auth['CH:DE'] = 99; N(s, 'CH').gov = 'dict';
    const w = declareWar(s, 'CH', 'DE', 'territory').war!;
    expect(sideOf(w, 'US')?.side).toBe('def');
    const joins = s.tlog.filter((t) => t.kind === 'join' && t.a === 'US');
    expect(joins.length).toBe(1);
    expect(joins[0].bi[0]).toBe(25);
    // 同じ国が両方の陣営に入らない・二重に参戦しない
    expect(w.sides.filter((x) => x.id === 'US').length).toBe(1);
  });
  test('循環する同盟でも参戦は連鎖しない（開戦した当事国の条約相手だけ）', () => {
    const s = mk('AT').s;
    s.treaties = [];
    for (const [a, b] of [['IR', 'AZ'], ['AZ', 'CN'], ['CN', 'IR'], ['AM', 'TM'], ['TM', 'US'], ['US', 'AM']]) addTreaty(s, 'alliance', a, b);
    for (const n of s.nations) for (const o of s.nations) { s.trust[NIDX[n.id]][NIDX[o.id]] = 90; }
    const w = declareWar(s, 'IR', 'AM', 'territory').war!;
    expect(w.sides.length).toBeLessThanOrEqual(6);
    expect(new Set(w.sides.map((x) => x.id)).size).toBe(w.sides.length);
    expect(s.wars.length).toBe(1);
  });
  test('同盟の要請を拒否すると信用が下がる', () => {
    const s = mk('US').s;
    s.auth['CH:DE'] = 99; N(s, 'CH').gov = 'dict';
    const t0 = s.trust[NIDX.DE][NIDX.US];
    const w = declareWar(s, 'CH', 'DE', 'territory').war!;
    const p = s.pending.find((x) => x.kind === 'allycall')!;
    expect(p).toBeTruthy();
    allyRespond(s, w, 'US', 'DE', 'def', 'refuse', 'defense', 'test');
    expect(s.trust[NIDX.DE][NIDX.US]).toBeLessThan(t0);
  });
});

describe('戦争・停戦・講和・復興', () => {
  function war(player = 'AT') {
    const sim = mk(player); const s = sim.s;
    for (const n of s.nations) if (n.id !== 'IR' && n.id !== 'AM') n.aggr = 0;
    s.disputes.push({ prov: provsOf('AM')[1], by: 'IR' }); // ゲーム内の架空の領有権の主張
    const w = declareWar(s, 'IR', 'AM', 'territory').war!;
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
    expect(N(s, 'IR').fin.parts['exp:war'] ?? s.wars[0].sides[0].cost).toBeGreaterThan(0);
  });
  test('動員で民間の労働力が減る（成長が下がる）・国内避難では総人口が変わらない', () => {
    const { sim, s } = war();
    const nov = N(s, 'AM');
    run(sim, 8);
    expect(nov.mob).toBeGreaterThanOrEqual(1);
    expect(nov.displaced).toBeGreaterThan(0);
    // 人口の変化＝自然増減−死亡−国外流出。国内避難は引かれていない
    const a = mk('AT'); for (const n of a.s.nations) n.aggr = 0;
    run(a, 8);
    const peace = N(a.s, 'AM');
    const lost = peace.pop - nov.pop;
    expect(lost).toBeGreaterThan(0);
    expect(lost).toBeLessThan(nov.dead + nov.emigrated + peace.pop * 0.01);
    expect(nov.displaced).toBeGreaterThan(lost - nov.dead);
    expect(nov.growth).toBeLessThan(peace.growth);
  });
  test('停戦中は対象の戦争の損失が止まり、別の戦争は続く', () => {
    const { sim, s, w } = war();
    N(s, 'KP').aggr = 0.9; const w2 = declareWar(s, 'KP', 'KR', 'territory').war!;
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
    const t0 = s.trust[NIDX.US][NIDX.IR], b0 = bi(s, 'IR', 'AM');
    breakTruce(s, w, 'IR');
    expect(w.truce).toBeNull();
    expect(s.trust[NIDX.US][NIDX.IR]).toBeLessThan(t0);
    expect(bi(s, 'IR', 'AM')).toBeGreaterThanOrEqual(b0);
  });
  test('合意していない国の領土の移転・払えない賠償は拒否される', () => {
    const { s, w } = war();
    const t = emptyTerms('terms'); t.cede[NIDX.TM * 3] = 'IR';
    expect(validateTerms(s, w, t).length).toBeGreaterThan(0);
    const t2 = emptyTerms('terms'); t2.repar = { from: 'AM', to: 'IR', perM: N(s, 'AM').gdp, months: 12 };
    expect(validateTerms(s, w, t2).length).toBeGreaterThan(0);
    expect(endWar(s, w, t, 'x')).toBe(false);
    expect(w.end).toBeNull();
  });
  test('講和：合意した対象だけが変わり、賠償は一度ずつ支払われ、復員と復興が進む', () => {
    const { sim, s, w } = war();
    run(sim, 10);
    if (w.end !== null) return;
    const target = w.target!;
    s.ctrl[target] = 'IR';
    const t = emptyTerms('terms'); t.cede[target] = 'IR'; t.repar = { from: 'AM', to: 'IR', perM: 1e9, months: 6 }; t.napYears = 5;
    const other = declareWar(s, 'KP', 'KR', 'territory'); void other;
    expect(endWar(s, w, t, '条件付き講和')).toBe(true);
    expect(endWar(s, w, t, '条件付き講和')).toBe(false); // 二重に終わらせない
    expect(s.owner[target]).toBe('IR');
    for (const p of provsOf('AM')) if (p !== target) { expect(s.owner[p]).toBe('AM'); expect(s.ctrl[p]).toBe('AM'); }
    expect(s.repar.filter((r) => r.from === 'AM').length).toBe(1);
    expect(treaty(s, 'IR', 'AM', 'truce')).toBeTruthy();
    expect(declareBlocks(s, 'IR', 'AM').some((b) => b.why.includes('休戦'))).toBe(true); // 不可侵・休戦の期間
    const nov = N(s, 'AM');
    expect(nov.recon).toBeTruthy();
    const dmg0 = provsOf('AM').reduce((a, p) => a + (s.owner[p] === 'AM' ? s.dmg[p] : 0), 0), disp0 = nov.displaced;
    let paid = 0;
    for (let i = 0; i < 10; i++) { run(sim, 1); paid += nov.fin.parts['exp:repar'] ?? 0; }
    expect(paid).toBeCloseTo(6e9, -3);
    expect(s.repar.filter((r) => r.from === 'AM').length).toBe(0); // 別の戦争の賠償は数えない
    expect(provsOf('AM').reduce((a, p) => a + (s.owner[p] === 'AM' ? s.dmg[p] : 0), 0)).toBeLessThan(dmg0);
    expect(nov.displaced).toBeLessThan(disp0);
    expect(nov.mob).toBe(0);
  });
  test('降伏は提案の待ち時間に止められない（ブラウザ確認で見つけた不具合の再現）', () => {
    const sim = mk('IR', 3); const s = sim.s;
    const w = declareWar(s, 'IR', 'AM', 'demand').war!;
    const r1 = proposePeace(s, w, 'IR', 'white');
    if (!r1.ok) {
      expect(proposePeace(s, w, 'IR', 'white').msg).toContain('間がありません');
      const r = proposePeace(s, w, 'IR', 'surrender');
      expect(r.ok).toBe(true);
    }
    expect(w.end).not.toBeNull();
  });
  test('単独講和：代表でない参加国が抜けても、戦争は続く', () => {
    const s = mk('AT').s;
    for (const p of ['US']) { s.trust[NIDX[p]][NIDX.DE] = 95; s.op[NIDX[p]][NIDX.DE] = 80; }
    s.auth['CH:DE'] = 99; N(s, 'CH').gov = 'dict';
    const w = declareWar(s, 'CH', 'DE', 'territory').war!;
    expect(sideOf(w, 'US')).toBeTruthy();
    expect(separatePeace(s, w, 'DE').ok).toBe(false);
    N(s, 'CH').exh = 80;
    expect(separatePeace(s, w, 'US').ok).toBe(true);
    expect(sideOf(w, 'US')).toBeUndefined();
    expect(w.end).toBeNull();
  });
  test('国家の消滅：領土をすべて失うと消え、プレイヤーなら継続の選択肢が出る', () => {
    const sim = mk('AM'); const s = sim.s;
    const w = declareWar(s, 'IR', 'AM', 'territory').war!;
    s.pending = [];
    for (const p of provsOf('AM')) s.ctrl[p] = 'IR';
    const t = emptyTerms('surrender'); for (const p of provsOf('AM')) t.cede[p] = 'IR';
    expect(endWar(s, w, t, '降伏')).toBe(true);
    expect(N(s, 'AM').alive).toBe(false);
    expect(s.over?.kind).toBe('annexed');
    expect(sim.step()).toBe(false);
    expect(sim.continueAs('TM').ok).toBe(true);
    expect(sim.step()).toBe(true);
    expect(s.treaties.every((x) => x.a !== 'AM' && x.b !== 'AM')).toBe(true);
  });
  test('仲裁：疲弊した双方に第三国が停戦を持ちかける', () => {
    const { s, w } = war('US');
    N(s, 'IR').exh = 70; N(s, 'AM').exh = 70;
    s.op[NIDX.IR][NIDX.US] = 10; s.op[NIDX.AM][NIDX.US] = 10;
    const r = mediate(s, 'US', w.id);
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
    const s = mk('US').s;
    const b0 = bi(s, 'US', 'CN');
    const r = sanction(s, 'US', 'CN');
    expect(r.ok).toBe(true);
    expect(bi(s, 'US', 'CN')).toBe(b0 + 8);
    expect(sanction(s, 'US', 'CN').ok).toBe(false);
  });
  test('最後通告は緊張度40以上の相手にだけ出せる。プレイヤーへの通告は判断待ちになる', () => {
    const sim = mk('AM'); const s = sim.s;
    expect(ultimatum(s, 'US', 'AT', 'pay').ok).toBe(false);
    s.disputes.push({ prov: provsOf('AM')[1], by: 'IR' }); setBi(s, 'IR', 'AM', 45);
    const b0 = bi(s, 'IR', 'AM');
    ultimatum(s, 'IR', 'AM', 'cede');
    expect(bi(s, 'IR', 'AM')).toBe(Math.min(100, b0 + 15));
    const p = s.pending.find((x) => x.kind === 'ultimatum')!;
    expect(p).toBeTruthy();
    expect(sim.step()).toBe(false); // 判断するまで時間は進まない（期限を消費しない）
    sim.resolve(p.id, 'reject');
    expect(activeWars(s).length).toBe(0); // 拒否しただけでは開戦しない
  });
});

describe('内政・財政', () => {
  test('増税で税収が増え、支持率が下がる。予測は状態を変えない', () => {
    const sim = mk('JP'); const n = sim.me;
    const f0 = sim.forecast(), a0 = n.approval;
    const before = JSON.stringify(sim.s);
    sim.forecast({ ...n.tax, cons: 0.2 });
    expect(JSON.stringify(sim.s)).toBe(before);
    sim.setTax('cons', 0.2);
    expect(sim.forecast().rev).toBeGreaterThan(f0.rev);
    expect(n.approval).toBeLessThan(a0);
  });
  test('政策：導入・競合・廃止、研究と建設の完了', () => {
    const sim = mk('US'); const n = sim.me;
    n.treasury = n.gdp;
    expect(sim.enactPolicy('austerity').ok).toBe(true);
    expect(sim.enactPolicy('stimulus').ok).toBe(false);
    expect(sim.repealPolicy('austerity').ok).toBe(true);
    expect(sim.startResearch('med2').ok).toBe(false);
    expect(sim.startResearch('med1').ok).toBe(true);
    expect(sim.startBuild('school', provsOf('US')[0]).ok).toBe(true);
    expect(sim.startBuild('school', provsOf('DE')[0]).ok).toBe(false);
    run(sim, 40);
    expect(n.res.med1).toBe(1);
    expect(n.built.school).toBe(1);
  });
  test('財政が破綻しても操作不能にならない（借入で続く）', () => {
    const sim = mk('GR'); const n = sim.me;
    n.treasury = 0; for (const k in n.bud) n.bud[k] *= 2;
    run(sim, 24);
    expect(n.treasury).toBeGreaterThanOrEqual(0);
    expect(n.debt).toBeGreaterThan(0);
    expect(finite(sim.s)).toBe('');
  });
  test('選挙：支持率が低いと政権を失うが、債務と戦争は引き継がれる', () => {
    const sim = mk('JP'); const s = sim.s, n = sim.me;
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
    const a = mk('JP', 11), b = mk('JP', 11);
    run(a, 60); run(b, 60);
    expect(JSON.stringify(a.s)).toBe(JSON.stringify(b.s));
    const c = mk('JP', 12); run(c, 60);
    expect(JSON.stringify(c.s)).not.toBe(JSON.stringify(a.s));
  });
  test('開戦前・戦時・参戦の回答待ち・停戦中・講和直後で保存して読み込み直しても、続きが一致する', () => {
    const points: ((sim: NationSim) => void)[] = [
      () => {},
      (sim) => { declareWar(sim.s, 'IR', 'AM', 'territory'); },
      (sim) => { sim.s.auth['CH:DE'] = 99; N(sim.s, 'CH').gov = 'dict'; declareWar(sim.s, 'CH', 'DE', 'territory'); },
      (sim) => { const w = declareWar(sim.s, 'IR', 'AM', 'territory').war!; startTruce(sim.s, w, 6); },
      (sim) => { const w = declareWar(sim.s, 'IR', 'AM', 'territory').war!; endWar(sim.s, w, emptyTerms(), '白紙講和'); },
    ];
    for (const prep of points) {
      const a = mk('US', 5); run(a, 6); prep(a);
      const b = new NationSim(unpackNation(packNation(a.s)));
      // AIの国の決算の内訳は保存しない（毎月作り直す）。それ以外は読み込み直した直後から一致する
      const norm = (x: NationState) => JSON.stringify({ ...x, nations: x.nations.map((n) => (n.id === x.player ? n : { ...n, fin: { ...n.fin, parts: {} } })) });
      expect(norm(b.s)).toBe(norm(a.s));
      run(a, 24); run(b, 24);
      expect(JSON.stringify(b.s)).toBe(JSON.stringify(a.s));
    }
  });
});

describe('実在の国の世界', () => {
  test('架空の24か国の頃（v1）のセーブは、消さずに「続きは遊べない」と知らせる', () => {
    const old = JSON.stringify({ k: 'meridian-nation', v: 1, s: { nations: [] } });
    expect(() => unpackNation(old)).toThrow(OLD_WORLD_MSG);
  });
  test('評価の表は0.01刻みで、詰めて保存しても値が変わらない', () => {
    const sim = mk('JP', 9); run(sim, 3);
    const b = unpackNation(packNation(sim.s));
    expect(b.op).toEqual(sim.s.op); expect(b.trust).toEqual(sim.s.trust); expect(b.threat).toEqual(sim.s.threat);
  });
  test('隣国どうしの摩擦と領有権の主張は「ゲーム内の架空の出来事」として起きる', () => {
    const sim = mk('JP', 5); const s = sim.s;
    for (const n of s.nations) { n.aggr = 0.8; n.coop = 0.1; }
    s.treaties = [];
    setBi(s, 'IR', 'AM', 70);
    const p0 = TUNE.claimP; TUNE.claimP = 1;
    try { for (let i = 0; i < 40 && !s.disputes.length; i++) { frictionMonthly(s); s.m++; } } finally { TUNE.claimP = p0; }
    expect(s.tlog.some((t) => t.kind === 'friction')).toBe(true);
    expect(s.disputes.length).toBeGreaterThan(0);
    expect(s.news.some((x) => x.t.includes('ゲーム内の架空の出来事') && x.t.includes('領有を主張'))).toBe(true);
  });
  test('1年の処理が重すぎない（194か国）', () => {
    const sim = mk('JP', 2);
    const t0 = performance.now(); run(sim, 12);
    expect(performance.now() - t0).toBeLessThan(6_000);
  });
});

describe('長期', () => {
  test('100年：異常値がなく、戦争が乱発も永続もせず、平和な発展もできる', () => {
    for (const seed of [1, 2, 3]) {
      const sim = mk('TH', seed);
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
      expect(alive(s).length).toBeGreaterThanOrEqual(150);
      expect(packNation(s).length).toBeLessThan(1_500_000);
      expect(performance.now() - t0).toBeLessThan(45_000);
      // 同じ国が毎月のように宣戦していない
      for (const n of s.nations) expect(n.decl.filter((m) => s.m - m < 120).length).toBeLessThanOrEqual(3);
      void warsOf;
    }
  }, 240_000);
  test.skipIf(!(globalThis as { process?: { env: Record<string, string> } }).process?.env.NATION_LONG)('1000年：セーブの大きさと処理時間', () => {
    const sim = mk('TH', 4);
    const t0 = performance.now();
    run(sim, 12000);
    expect(sim.s.m).toBe(12000);
    expect(finite(sim.s)).toBe('');
    const size = packNation(sim.s).length;
    console.log(`1000年 ${(performance.now() - t0).toFixed(0)}ms セーブ ${(size / 1024).toFixed(0)}KB 戦争 ${JSON.stringify(warStats(sim.s))} 生存 ${alive(sim.s).length}`);
    expect(size).toBeLessThan(2_000_000);
  }, 1_800_000);
});

describe('指導者の政党（国ごと）', () => {
  test('選んだ国と政体の政党が候補になる（日本の政党が他国に残らない）', () => {
    expect(partiesFor('JP', 'parl')).toContain('自由民主党');
    expect(partiesFor('US', 'pres')).toEqual(expect.arrayContaining(['民主党', '共和党']));
    expect(partiesFor('US', 'pres')).not.toContain('自由民主党');
    expect(partiesFor('CN', 'oneparty')).toEqual(['中国共産党']);
    expect(partiesFor('SA', 'amon')).toEqual(['無所属']);
    // 政党の初期データがない国は一般的な名前
    const none = NATIONS.find((n) => n.gov === 'parl' && partiesFor(n.id, 'parl') === PARTIES);
    expect(none).toBeTruthy();
  });
  test('プレイヤーとAIの指導者の政党は、その国の候補から選ばれる', () => {
    const sim = mk('US', 3);
    expect(partiesFor('US', sim.me.gov)).toContain(sim.me.leader.party);
    for (const n of sim.s.nations) expect(partiesFor(n.id, n.gov)).toContain(n.leader.party);
    const de = mk('DE', 3, { leader: { party: '自由民主党' } });
    expect(de.me.leader.party).not.toBe('自由民主党'); // 他国の政党を渡しても、その国の候補に直す
  });
});
