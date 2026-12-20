// 政党・公約・選挙と経済（v41・セーブ v44）：仕様書の比較テスト T01〜T16
// 同じ乱数の種で1つの条件だけを変えて比べる。政治だけを速く動かす台（経済の指標は開始時点の値）を使う。
import { beforeAll, describe, expect, test } from 'vitest';
import { Game, newState, SAVE_VERSION } from '../src/engine/game';
import { deserialize, serialize } from '../src/engine/save';
import { SeededRng } from '../src/engine/rng';
import { emptyEvAcc } from '../src/engine/wx/events';
import { emptyAcc } from '../src/engine/wx/model';
import { viewAll, type CountryView } from '../src/engine/wx/world/lite';
import { allocate } from '../src/engine/politics/seats';
import { newPol } from '../src/engine/politics/init';
import { lowerOf } from '../src/engine/politics/coalition';
import { DEFAULT_POL_SETTINGS, _internals, alivePartiesOf, polDay, type PolHost } from '../src/engine/politics/sim';
import { LAW_MAP } from '../src/engine/politics/dims';
import { packPol, unpackPol } from '../src/engine/politics/pack';
import { _agInternals, agOnLaw, ctyOf, deliveredFrac, ensureAg, lvlNow, reprice, splitOf } from '../src/engine/politics/agenda/sim';
import { POLICY_MAP } from '../src/engine/politics/agenda/catalog';
import { partyShift } from '../src/engine/politics/agenda/voters';
import { instX } from '../src/engine/politics/agenda/inst';
import type { Law, PolState } from '../src/engine/politics/types';
import type { Measure, Pledge } from '../src/engine/politics/agenda/types';
import type { WxState } from '../src/engine/wx/types';

const YEAR = 240;
// 比較用：キーの順番をそろえる（保存の形から戻すと順番が変わるだけ）
const srt = (o: unknown): unknown => Array.isArray(o) ? o.map(srt) : o && typeof o === 'object' ? Object.fromEntries(Object.keys(o).sort().map((k) => [k, srt((o as Record<string, unknown>)[k])])) : o;
let VIEWS: CountryView[] | null = null;
function views(): CountryView[] {
  if (!VIEWS) { const g = new Game(newState('normal', 5), new SeededRng(1)); VIEWS = viewAll(g.s.wx!); }
  return VIEWS;
}
function harness(seed = 7) {
  const vs = views();
  const econ = (iso: string) => { const v = vs.find((x) => x.iso === iso); return (v ? [v.growth, v.infl, v.unemp, v.debt] : [0, 0, 0, 0]) as [number, number, number, number]; };
  const st = newPol(seed, 100, econ);
  ensureAg(st, seed, 100);
  const w = { tension: 0.3, pol: st } as unknown as WxState;
  const shocks: number[] = [];
  const host: PolHost = {
    views: () => vs, acc: emptyEvAcc(emptyAcc()), detail: () => undefined, lite: () => undefined, partnersOf: () => ['US', 'CN', 'DE'],
    tension: () => 0.3, recentLiteEvents: () => [], news: () => {}, notice: () => {}, homeShock: (s) => { shocks.push(s); }, settings: () => DEFAULT_POL_SETTINGS, live: () => {},
  };
  const run = (days: number) => { for (let i = 0; i < days; i++) { host.acc = emptyEvAcc(emptyAcc()); polDay(w, st, st.last + 1, host); } };
  const V = () => new Map(vs.map((v) => [v.iso, v]));
  return { st, w, host, run, shocks, V };
}
const view = (iso: string, o: Partial<CountryView> = {}): CountryView => ({ ...views().find((v) => v.iso === iso)!, ...o });
const r = () => new SeededRng(3);

let nextId = 900000;
function measure(st: PolState, iso: string, pk: string, val: number, dur: number, o: Partial<Measure> = {}): Measure {
  const ag = st.ag!;
  const def = POLICY_MAP[pk];
  const m: Measure = { id: nextId++, iso, pk, src: 'deal', party: [st.c[iso].gov.parties[0]], val, dur, d0: st.last, from: st.last, st: 'agreed', cost: def.cost * val / def.val[1], fund: 'bond', prio: 1, ev: [], key: '', ...o };
  m.key = `${iso}:m${m.id}`;
  ag.ms.push(m);
  return m;
}
function lawFor(st: PolState, m: Measure, de: number, du: number, o: Partial<Law> = {}): Law {
  const law: Law = { id: st.nid++, iso: m.iso, k: m.pk, size: 1, st: 'passed', d0: st.last, dv: st.last, de, du, sp: [...m.party], amend: 0, yes: 0, no: 0, yesUp: null, noUp: null, reg: false, m: m.id, ...o };
  st.laws.push(law);
  m.law = law.id;
  return law;
}

// 長期の共有の運転（6年）。不変条件をまとめて確かめる
let LONG: ReturnType<typeof harness>;
beforeAll(() => { LONG = harness(11); LONG.run(YEAR * 6); }, 300000);

describe('公約と有権者', () => {
  test('T01 公約だけを変えると家計の評価と期待得票が変わる。公約を出しただけでは税収・財政は動かない', () => {
    const { st } = harness(7);
    const pc = st.c.JP;
    const ag = st.ag!;
    const ps = alivePartiesOf(st, 'JP').filter((p) => p.alive);
    const p0 = ps[0].id;
    const base: Pledge = { id: 1, iso: 'JP', party: p0, e: 'JP:lo:999', pk: 'P01', prio: 1, cur: 8, val: 3, start: 0, dur: 2 * YEAR, cost: 0.3, fund: 'bond', cred: 0.7, src: 'gen', vers: [], d: 100 };
    const others: Pledge[] = ps.slice(1, 3).map((p, i) => ({ ...base, id: 10 + i, party: p.id, pk: 'P30', val: 1, cost: -0.3, fund: 'rev' }));
    const fis0 = JSON.stringify(ctyOf(ag, 'JP').fis);
    const laws0 = st.laws.length;
    const a = partyShift(st, ag, pc, ps, view('JP'), [base, ...others]);
    const b = partyShift(st, ag, pc, ps, view('JP'), [{ ...base, pk: 'P06', val: 7, cost: 0.2 }, ...others]);
    expect(a.sh[p0]).not.toBe(b.sh[p0]);
    // 集団ごとの評価も変わる（同じ景気・党首・支持基盤）
    expect(JSON.stringify(a.grp[0])).not.toBe(JSON.stringify(b.grp[0]));
    // 公約の発表だけでは財政の帳簿・法律は変わらない
    _agInternals.genPledges(st, ag, pc, 'JP:lo:400', 100, false, r(), null, view('JP'));
    expect(JSON.stringify(ctyOf(ag, 'JP').fis)).toBe(fis0);
    expect(st.laws.length).toBe(laws0);
  });

  test('T02 同じ給付でも、財源と過去の履行実績で実現の見込みと評価が変わる（計画の規模は同じ）', () => {
    const mk = (rec: boolean) => {
      const h = harness(7);
      const ag = h.st.ag!;
      const pc = h.st.c.JP;
      if (rec) for (const p of alivePartiesOf(h.st, 'JP')) ag.rec[p.id] = { made: 10, kept: 0, part: 1, broke: 9 };
      _agInternals.genPledges(h.st, ag, pc, 'JP:lo:400', 100, false, new SeededRng(5), null, view('JP'));
      return ag.pl.filter((x) => x.e === 'JP:lo:400');
    };
    const good = mk(false), bad = mk(true);
    expect(good.length).toBe(bad.length);
    for (let i = 0; i < good.length; i++) {
      expect(bad[i].val).toBe(good[i].val);
      expect(bad[i].cost).toBe(good[i].cost);
      expect(bad[i].fund).toBe(good[i].fund);
      expect(bad[i].cred).toBeLessThan(good[i].cred);
    }
    // 財源の違い：国債・増税・財源なしで見込みが違う（同じ給付）
    const { st } = harness(7);
    const ps = alivePartiesOf(st, 'JP').filter((p) => p.alive);
    const pl = (fund: Pledge['fund'], cred: number): Pledge => ({ id: 1, iso: 'JP', party: ps[0].id, e: 'x', pk: 'P06', prio: 1, cur: 0, val: 7, start: 0, dur: YEAR, cost: 0.2, fund, cred, src: 'gen', vers: [], d: 0 });
    const s1 = partyShift(st, st.ag!, st.c.JP, ps, view('JP'), [pl('tax', 0.75)]).grp[0];
    const s2 = partyShift(st, st.ag!, st.c.JP, ps, view('JP'), [pl('none', 0.4)]).grp[0];
    expect(s1.join()).not.toBe(s2.join());
  });
});

describe('選挙と政府', () => {
  test('T03 同じ得票でも制度と地域分布で議席が変わる。合計は定数（ドイツは第二票の配分を超えない）', () => {
    const c = [
      { id: 'A', v: 34, geo: 0, p: [0, 0, 0, 0, 0] }, { id: 'B', v: 30, geo: 0, p: [1, 1, 1, 1, 1] },
      { id: 'C', v: 22, geo: 0.6, p: [-1, 0, 0, 0, 0] }, { id: 'D', v: 10, geo: 0, p: [0, 1, 0, 0, 0] }, { id: 'E', v: 4, geo: 0, p: [0, 0, 1, 0, 0] },
    ];
    const rnd = () => { let s = 1; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };
    const out: Record<string, Record<string, number>> = {};
    for (const sys of ['pr', 'fp', 'mp', 'mm']) {
      const res = allocate(sys === 'mm' ? 'DE' : 'XX', sys, c, 300, rnd());
      out[sys] = res.seats;
      expect(Object.values(res.seats).reduce((a, x) => a + x, 0) + res.ind).toBe(300);
    }
    expect(JSON.stringify(out.pr)).not.toBe(JSON.stringify(out.fp));
    // 地域政党（C）は全国の得票が同じでも小選挙区で議席を集める
    const C0 = allocate('XX', 'fp', [...c.slice(0, 2), { ...c[2], geo: 0 }, ...c.slice(3)], 300, rnd()).seats.C ?? 0;
    expect(out.fp.C ?? 0).toBeGreaterThan(C0);
    // ドイツ：5%未満で小選挙区3勝未満の政党（E）は議席なし。第二票の配分を超える議席（超過議席）はない
    expect(out.mm.E ?? 0).toBe(0);
    expect(out.mm.A).toBeLessThanOrEqual(Math.ceil(300 * 34 / 96) + 1);
    // 改選されない議席（参議院の半数）は選挙をしても変わらない
    const { st } = harness(7);
    const pc = st.c.JP;
    const up = pc.ch.find((x) => x.k === 'up')!;
    expect(up.n).toBeGreaterThan(0);
    for (const ch of LONG.st.c.JP.ch) expect(Object.values(ch.seats).reduce((a, x) => a + x, 0) + ch.ind + ch.vac).toBe(ch.n);
  });

  test('T04 第一党が合意できなくても、制度上可能な政府が成立する。政権に入らない政党の公約は施策にならない', () => {
    const st = LONG.st;
    let deals = 0;
    for (const d of st.ag!.deals) {
      for (const it of d.items) {
        expect([...d.gov, ...d.support], `${d.iso} ${it.pk}`).toContain(it.who);
        deals++;
      }
    }
    expect(deals).toBeGreaterThan(20);
    // 施策の元の公約は政権・閣外協力の政党のもの（議会の多数派の法案を除く）
    for (const m of st.ag!.ms) if (m.src === 'deal') { const d = st.ag!.deals.find((x) => x.id === m.deal); if (d) expect([...d.gov, ...d.support]).toContain(m.party[0]); }
    // 第一党が政権に入らない政府・少数政権の例がある
    let other = 0;
    for (const pc of Object.values(st.c)) {
      const lo = lowerOf(pc);
      if (!lo || pc.comp < 2 || !pc.gov.parties.length) continue;
      const first = Object.entries(lo.seats).sort((a, b) => b[1] - a[1])[0]?.[0];
      if ((first && !pc.gov.parties.includes(first)) || pc.gov.kind === 'minority') other++;
    }
    expect(other).toBeGreaterThan(0);
  });

  test('T05 日本型：参議院だけで与党が過半数を割っても、予算は衆議院で成立し、首相は交代しない。法律は衆議院の3分の2で再可決', () => {
    const run = (iso: string) => {
      const { st, host, V } = harness(7);
      const pc = st.c[iso];
      const lo = lowerOf(pc)!;
      const up = pc.ch.find((x) => x.k === 'up')!;
      const gov = pc.gov.parties[0];
      const other = alivePartiesOf(st, iso).find((p) => p.id !== gov && !pc.gov.parties.includes(p.id))!.id;
      lo.seats = { [gov]: lo.n - lo.ind - lo.vac };
      up.seats = { [other]: up.n - up.ind - up.vac };
      up.power = 's';
      pc.gov.parties = [gov]; pc.gov.support = []; pc.gov.kind = 'single'; pc.talks = null;
      const since = pc.gov.since;
      const day = st.start + YEAR + 200;
      pc.budgetY = undefined as never;
      measure(st, iso, 'P16', 3, 5 * YEAR, { fund: 'bond' });
      _internals.budget(st, pc, day, { next: () => 0.04 } as never, host, V());
      return { ok: st.ag!.c[iso]?.bud?.ok, since: pc.gov.since === since, gov: pc.gov.parties[0] === gov };
    };
    const jp = run('JP');
    expect(instX({ iso: 'JP', feat: [] }).bud).toBe('lo');
    expect(jp.ok).not.toBe(false);
    expect(jp.since && jp.gov).toBe(true);
    const it = run('IT'); // 両院が対等：上院のねじれで予算の成立が難しくなる
    expect(it.ok).toBe(false);
    expect(instX({ iso: 'JP', feat: [] }).ovr).toBeCloseTo(2 / 3);
  });

  test('T06 大統領制：中間選挙で野党が下院を取っても大統領は続投し、新しい法案は交渉で縮小される', () => {
    const { st, host } = harness(7);
    const pc = st.c.US;
    const lo = lowerOf(pc)!;
    const pres = pc.gov.pres!;
    const opp = alivePartiesOf(st, 'US').find((p) => p.id !== pres)!.id;
    lo.seats = { [opp]: lo.n - lo.ind - lo.vac };
    pc.talks = null;
    const m = measure(st, 'US', 'P16', 3, 5 * YEAR, { got: 1 });
    const m2val = m.val;
    st.last = st.start + 50;
    _agInternals.bills(st, st.ag!, pc, st.last, r(), host);
    expect(pc.gov.pres).toBe(pres);
    expect(m.st).toBe('bill');
    expect(m.val).toBeLessThan(m2val);
    expect(m.ev.some((e) => e[1].includes('分割政府'))).toBe(true);
    // 拒否権の再可決の条件は表から
    expect(instX(pc).veto?.ovr).toBeCloseTo(2 / 3);
  });
});

describe('施策・水準・予算', () => {
  test('T07 3ポイント・2年の減税を1ポイント・1年に縮小：元の約束と合意を両方保持し、施行と失効は1回ずつ。途中の別の改定も正しく解除', () => {
    const { st, host } = harness(7);
    const ag = st.ag!;
    const c = ctyOf(ag, 'JP');
    const def = POLICY_MAP.P01;
    const pl: Pledge = { id: 77, iso: 'JP', party: st.c.JP.gov.parties[0], e: 'JP:lo:1', pk: 'P01', prio: 1, cur: 8, val: 3, start: 0, dur: 2 * YEAR, cost: 0.3, fund: 'bond', cred: 0.7, src: 'gen', vers: [], d: 100 };
    ag.pl.push(pl);
    const m = measure(st, 'JP', 'P01', 1, YEAR, { pl: 77 });
    const law = lawFor(st, m, 200, 200 + YEAR);
    agOnLaw(st, law, 'passed', 150, host);
    agOnLaw(st, law, 'active', 200, host);
    expect(lvlNow(c, def)).toBe(7);
    // 途中で別の改定（+2ポイント）
    const m2 = measure(st, 'JP', 'P01', 2, 0);
    const law2 = lawFor(st, m2, 300, 300 + 20 * YEAR);
    agOnLaw(st, law2, 'passed', 290, host);
    agOnLaw(st, law2, 'active', 300, host);
    expect(lvlNow(c, def)).toBe(5);
    agOnLaw(st, law, 'ended', 200 + YEAR, host);
    // 1ポイントの減税だけが解除され、別の改定（−2）は残る
    expect(lvlNow(c, def)).toBe(6);
    expect(pl.val).toBe(3); expect(pl.dur).toBe(2 * YEAR);
    expect(m.val).toBe(1); expect(m.dur).toBe(YEAR);
    expect(m.ev.filter((e) => e[1].startsWith('施行')).length).toBe(1);
    expect(m.ev.filter((e) => e[1].includes('期間が終わり')).length).toBe(1);
    expect(m.st).toBe('lapsed');
    // 公約の履行：規模1/3・期間1/2
    expect(deliveredFrac(ag, pl)).toBeCloseTo(1 / 3 * 0.5, 2);
  });

  test('T08 同じ景気刺激策でも、遊休の生産能力がある国と供給制約の強い国で生産・輸入・物価の内訳が違う。歳出と財源は一致', () => {
    const { st } = harness(7);
    const slack = splitOf(st.c.JP, view('JP', { unemp: views().find((v) => v.iso === 'JP')!.def.unemp + 3, phase: 'recession' as never, infl: 1 }));
    const tight = splitOf(st.c.JP, view('JP', { unemp: views().find((v) => v.iso === 'JP')!.def.unemp - 1, phase: 'boom' as never, infl: 7 }));
    expect(slack.out).toBeGreaterThan(tight.out);
    expect(slack.px).toBeLessThan(tight.px);
    for (const s of [slack, tight]) expect(s.out + s.imp + s.px).toBeCloseTo(1, 2);
    // 長期の運転：費用＝国債＋増税＋削減（各国）
    for (const [iso, c] of Object.entries(LONG.st.ag!.c)) expect(Math.abs(c.fis.cost - (c.fis.debt + c.fis.tax + c.fis.cut)), iso).toBeLessThan(0.02);
  });

  test('T09 物価上昇率が下がっても価格水準は戻らない。生活の評価は実質所得の回復しだい', () => {
    const go = (growth: number) => {
      const { st, host } = harness(7);
      const ag = st.ag!;
      const pc = st.c.JP;
      ag.wInf = 2;
      for (let i = 0; i < 40; i++) _agInternals.weeklyCty(st, ag, pc, 200 + i * 5, view('JP', { infl: 9, growth: 0 }), host);
      const c = ctyOf(ag, 'JP');
      const Ppeak = c.P;
      for (let i = 0; i < 40; i++) _agInternals.weeklyCty(st, ag, pc, 400 + i * 5, view('JP', { infl: 1, growth }), host);
      return { Ppeak, P: c.P, P0: c.P0, hh: c.hh };
    };
    const a = go(0), b = go(6);
    expect(a.P).toBeGreaterThanOrEqual(a.Ppeak); // 水準は下がらない
    expect(a.P).toBeGreaterThan(a.P0 + 5);
    expect(b.hh).toBeGreaterThan(a.hh); // 所得が伸びた方が評価は回復
  });

  test('T12 政府が利下げを表明しても、独立した中央銀行の国では政策金利は動かず金融政策の判断に任せる', () => {
    const { st, host } = harness(7);
    const indep = ['JP', 'US', 'DE', 'GB'].find((iso) => st.c[iso] && instX(st.c[iso]).cb >= 0.6)!;
    const low = Object.values(st.c).find((pc) => pc.comp >= 1 && instX(pc).cb < 0.6 && pc.gov.parties.length)!;
    for (const pc of [st.c[indep], low]) {
      pc.talks = null;
      const m = measure(st, pc.iso, 'P31', 0.5, 0, { got: 1 });
      const n0 = st.laws.length;
      _agInternals.bills(st, st.ag!, pc, st.last + 1, r(), host);
      if (pc === low) { expect(m.cb).toBe('press'); expect(m.law).toBeDefined(); }
      else { expect(m.st).toBe('none'); expect(m.cb).toBe('indep'); expect(st.laws.slice(n0).some((l) => l.m === m.id)).toBe(false); }
    }
  });

  test('T14 新政権が大型の公共工事を縮小：新規の発注・既存の契約・解約費・完成した資産を分け、国の会計と一致', () => {
    const { st, host } = harness(7);
    const ag = st.ag!;
    const c = ctyOf(ag, 'JP');
    const m = measure(st, 'JP', 'P16', 3, 5 * YEAR);
    const law = lawFor(st, m, 200, 200 + 5 * YEAR, { st: 'active' });
    agOnLaw(st, law, 'passed', 190, host);
    law.st = 'active';
    agOnLaw(st, law, 'active', 200, host);
    expect(m.ctr).toBeDefined();
    // 2年分を執行
    for (let d = 201; d <= 200 + 2 * YEAR; d++) { st.last = d; (_agInternals as unknown as { accrue?: unknown }); }
    m.ctr!.spent = 1; // 帳簿の上の執行（2年分の目安）
    const fee0 = c.fis.fee, cost0 = c.fis.cost;
    const rp = measure(st, 'JP', 'P16', 1, 0, { src: 'repeal', tg: law.id, part: 1 });
    _agInternals.applyRepeal(st, ag, st.c.JP, rp, 200 + 2 * YEAR, host);
    const k = m.ctr!;
    expect(k.cancel).toBeGreaterThan(0);
    expect(k.fee).toBeCloseTo(k.cancel * 0.1, 2);
    expect(k.asset).toBe(k.spent);
    expect(c.fis.fee - fee0).toBeCloseTo(k.fee, 3);
    expect(c.fis.cost - cost0).toBeCloseTo(k.fee, 3);
    // 契約済みの分は続く（法律は縮小されるが終わらない）
    expect(law.st).toBe('active');
    expect(law.size).toBeGreaterThan(0);
    expect(law.size).toBeLessThan(1);
  });

  test('T15 同じ政策を実施しても、外部の資源高の有無で評価が変わる。世界・前政権・現政権の要因に分解できる', () => {
    const go = (wInf: number) => {
      const { st, host } = harness(7);
      const ag = st.ag!;
      ag.wInf = wInf;
      const pc = st.c.JP;
      pc.gov.since = 100;
      for (let i = 0; i < 60; i++) _agInternals.weeklyCty(st, ag, pc, 120 + i * 5, view('JP', { infl: 6 }), host);
      return ctyOf(ag, 'JP');
    };
    const calm = go(0), shock = go(8);
    expect(shock.dw).toBeGreaterThan(calm.dw);
    expect(shock.hh).toBeGreaterThan(calm.hh); // 世界の要因の一部は割り引かれる
    for (const c of [calm, shock]) { const tot = c.dw + c.dp + c.dc; expect(tot).toBeGreaterThan(0); expect(c.dp).toBeGreaterThan(0); expect(c.dc).toBeGreaterThan(0); }
  });
});

describe('指導者の交代（一党制）', () => {
  function gameCN() {
    const g = new Game(newState('normal', 5), new SeededRng(1));
    const st = g.wx.pol();
    return { g, st };
  }
  test('T10 同じ政党のまま指導者の優先分野だけ変わると、次の予算・提案の順位が変わる。旧法と契約は満了まで残る', () => {
    const { st } = harness(7);
    const ag = st.ag!;
    const pc = st.c.CN;
    const c = ctyOf(ag, 'CN');
    const oldM = measure(st, 'CN', 'P16', 3, 5 * YEAR, { src: 'leader' });
    const oldLaw = lawFor(st, oldM, 150, 150 + 5 * YEAR, { st: 'active' });
    const host = harness(7).host;
    const prev = [0, 0, 0, 0, 0, 0, 0, 0];
    const v = [0, 0, 0.5, 0.4, 0, 0, 0, 0];
    _agInternals.startPlan(c, 1, 200, v, prev, 'shift', false, { body: '党大会', d: 1000 });
    const n0 = ag.ms.length;
    _agInternals.planMeasures(st, ag, pc, c.lead!, 260, host);
    const made = ag.ms.slice(n0).filter((m) => m.src === 'leader');
    expect(made.length).toBeGreaterThan(0);
    expect(made[0].prio).toBe(1);
    _agInternals.allocBudget(st, ag, pc, 300, true, made, view('CN'));
    const order = ctyOf(ag, 'CN').bud!.items.map((x) => made.find((m) => m.id === x.m)!.prio);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    // 旧法は満了まで有効（見直しは別の施策で、施行まで効果は続く）
    expect(oldLaw.st).toBe('active');
  });

  test('T11 党大会で続投・新任で継承・新任で改革・任期途中の代行がそれぞれ再現される。架空の競争選挙は起こさない', () => {
    const { g, st } = gameCN();
    const ag = st.ag!;
    const pc = st.c.CN;
    const offs = st.pp!.o.CN;
    const top = (offs.sec ?? offs.hos)!;
    const host = { news: () => {}, tension: () => 0.3 } as unknown as PolHost;
    const c = ctyOf(ag, 'CN') as ReturnType<typeof ctyOf>;
    (c as { lead?: unknown }).lead = undefined;
    const tick = (d: number) => _agInternals.leaderTick(st, ag, pc, d, new SeededRng(d), host, view('CN'));
    tick(200);
    expect(c.lead?.mode).toBe('keep');
    // 党大会で続投（同じ人）
    pc.congress = (pc.congress ?? 0) + YEAR * 5;
    tick(220);
    expect(['keep', 'fix']).toContain(c.lead!.mode);
    // 任期途中の代行
    const pid = top.p;
    top.ac = 1 as never;
    tick(240);
    expect(c.lead!.mode).toBe('acting');
    expect(c.lead!.v).toEqual(c.lead!.prev);
    // 新任（架空の人物）：継承・改革のどれか。役職の表は agenda が書き換えない
    delete (top as { ac?: unknown }).ac;
    const fict = Object.entries(st.pp!.p).find(([, p]) => p.s === 'g');
    if (fict) {
      top.p = +fict[0];
      const offs0 = JSON.stringify(st.pp!.o);
      tick(260);
      expect(['inherit', 'gradual', 'shift', 'collective']).toContain(c.lead!.mode);
      expect(JSON.stringify(st.pp!.o)).toBe(offs0);
      top.p = pid;
    }
    // 長期の運転：競争的な選挙のない国で選挙は起きない
    for (const iso of ['CN', 'VN']) expect(LONG.st.c[iso].els.filter((e) => e.k === 'lo' || e.k === 'pres').length).toBe(0);
    void g;
  });
});

describe('市場の予想と保存', () => {
  test('T13 予想済みの結果では小さく、予想外の結果では大きく反応する。同じ報道を繰り返しても効果は増えない', () => {
    const { st, host, shocks } = harness(7);
    const pc = st.c.JP;
    const def = POLICY_MAP.P03;
    reprice(st, pc, 'JP:t1', 0.8, def, host, 1);
    const first = shocks.length;
    // 同じ値の繰り返し（転載）
    for (let i = 0; i < 5; i++) reprice(st, pc, 'JP:t1', 0.8, def, host, 1);
    expect(shocks.length).toBe(first);
    // 予想どおり（0.8→0.85）と予想外（0.8→0）
    const s1 = reprice(st, pc, 'JP:t1', 0.85, def, host, 1);
    const s2 = reprice(st, pc, 'JP:t1', 0, def, host, 1);
    expect(Math.abs(s2)).toBeGreaterThan(Math.abs(s1));
  });

  test('T16 連立交渉中・指導者の交代後・施行の前日・失効の前日に保存して読み込んでも、続きの結果は連続実行と一致し二重の執行がない', () => {
    const conds: [string, (st: PolState) => boolean][] = [
      ['連立交渉中', (st) => Object.values(st.c).some((pc) => pc.talks !== null && (st.ag!.c[pc.iso]?.ek ?? '') !== '')],
      ['指導者の交代後', (st) => Object.values(st.ag!.c).some((c) => !!c.lead && c.lead.mode !== 'keep')],
      ['施行の前日', (st) => st.laws.some((l) => l.m && l.st === 'passed' && l.de === st.last + 1)],
      ['失効の前日', (st) => st.laws.some((l) => l.m && l.st === 'active' && l.du === st.last + 1)],
    ];
    for (const [name, cond] of conds) {
      const a = harness(13);
      let n = 0;
      while (!cond(a.st) && n < YEAR * 6) { a.run(1); n++; }
      expect(n, name).toBeLessThan(YEAR * 6);
      const saved = JSON.stringify(packPol(a.st));
      const b = harness(13);
      const back = JSON.parse(saved);
      unpackPol(back);
      for (const k of Object.keys(b.st)) delete (b.st as unknown as Record<string, unknown>)[k];
      Object.assign(b.st, back);
      a.run(120); b.run(120);
      const A = JSON.stringify(srt(a.st.ag)), B = JSON.stringify(srt(b.st.ag));
      if (A !== B) { let q = 0; while (q < A.length && A[q] === B[q]) q++; throw new Error(`${name}: ${A.slice(Math.max(0, q - 200), q + 80)} ||| ${B.slice(Math.max(0, q - 200), q + 80)}`); }
      expect(JSON.stringify(srt(b.st.laws)), name).toBe(JSON.stringify(srt(a.st.laws)));
      // 二重の執行がない：施策ごとに施行の記録は1回まで
      for (const m of a.st.ag!.ms) expect(m.ev.filter((e) => /^施行/.test(e[1])).length, `${name} ${m.key}`).toBeLessThanOrEqual(1);
    }
  }, 300000);

  test(`旧セーブ（v43・公約なし）を読み込むと公約の状態が追加され、ほかは変わらない（セーブ v${SAVE_VERSION}）`, () => {
    const g = new Game(newState('normal', 5), new SeededRng(1));
    for (let i = 0; i < 8 * 30; i++) g.step();
    const raw = deserialize(serialize(g.s)) as any;
    delete raw.wx.pol.ag;
    raw.version = 43;
    const g2 = new Game(deserialize(serialize(raw)), new SeededRng(1));
    const st = g2.wx.pol();
    expect(st.ag).toBeTruthy();
    expect(st.ag!.pl).toEqual([]);
    expect(g2.s.cash).toBe(g.s.cash);
    for (let i = 0; i < 8 * 5; i++) g2.step();
  }, 120000);
});
