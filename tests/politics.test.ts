// 選挙・政党・政治（v30・セーブ v35）
import { describe, expect, test } from 'vitest';
import { Game, newState, SAVE_VERSION } from '../src/engine/game';
import { deserialize, serialize } from '../src/engine/save';
import { SeededRng } from '../src/engine/rng';
import { emptyEvAcc } from '../src/engine/wx/events';
import { emptyAcc } from '../src/engine/wx/model';
import { viewAll, type CountryView } from '../src/engine/wx/world/lite';
import { allocate, dhondt, majorityOf, sainte } from '../src/engine/politics/seats';
import { newPol, partyName } from '../src/engine/politics/init';
import { lowerOf } from '../src/engine/politics/coalition';
import { DEFAULT_POL_SETTINGS, _internals, alivePartiesOf, mergeParties, polDay, shouldNotify, splitParty, type PolHost } from '../src/engine/politics/sim';
import { DIM_IDX, LAW_MAP, vecOf } from '../src/engine/politics/dims';
import { instDefs } from '../src/engine/politics/data_inst';
import { partyRows } from '../src/engine/politics/data_parties';
import type { Chamber, PolState } from '../src/engine/politics/types';
import type { WxState } from '../src/engine/wx/types';

// 政治だけを速く動かす台（経済の指標は開始時点の値で固定。効果は受け皿に足すだけ）
let VIEWS: CountryView[] | null = null;
function views(): CountryView[] {
  if (!VIEWS) { const g = new Game(newState('normal', 5), new SeededRng(1)); VIEWS = viewAll(g.s.wx!); }
  return VIEWS;
}
function harness(seed = 7) {
  const vs = views();
  const econ = (iso: string) => { const v = vs.find((x) => x.iso === iso); return (v ? [v.growth, v.infl, v.unemp, v.debt] : [0, 0, 0, 0]) as [number, number, number, number]; };
  const st = newPol(seed, 100, econ);
  const w = { tension: 0.3, pol: st } as unknown as WxState;
  const notes: { text: string; iso: string }[] = [];
  const host: PolHost & { set: typeof DEFAULT_POL_SETTINGS } = {
    set: { ...DEFAULT_POL_SETTINGS },
    views: () => vs,
    acc: emptyEvAcc(emptyAcc()),
    detail: () => undefined,
    lite: () => undefined,
    partnersOf: () => ['US', 'CN', 'DE'],
    tension: () => 0.3,
    recentLiteEvents: () => [],
    news: () => {},
    notice: (text, _t, iso) => notes.push({ text, iso }),
    homeShock: () => {},
    settings() { return this.set; },
    live: () => {},
  };
  const run = (days: number) => { for (let i = 0; i < days; i++) { host.acc = emptyEvAcc(emptyAcc()); polDay(w, st, st.last + 1, host); } };
  return { st, w, host, run, notes };
}
const sumCh = (ch: Chamber) => Object.values(ch.seats).reduce((a, x) => a + x, 0) + ch.ind + ch.vac;
function checkAll(st: PolState) {
  for (const pc of Object.values(st.c)) {
    for (const ch of pc.ch) {
      expect(sumCh(ch), `${pc.iso} ${ch.k}`).toBe(ch.n);
      for (const [id, n] of Object.entries(ch.seats)) { expect(n).toBeGreaterThan(0); expect(Number.isInteger(n)).toBe(true); expect(st.p[id], `${pc.iso} ${id}`).toBeTruthy(); }
      expect(ch.ind).toBeGreaterThanOrEqual(0);
    }
    const ps = alivePartiesOf(st, pc.iso);
    if (ps.length) {
      const s = ps.reduce((a, p) => a + p.sup, 0);
      expect(Math.abs(s - 100), pc.iso).toBeLessThan(1.5);
      for (const p of ps) { expect(p.sup).toBeGreaterThanOrEqual(0); expect(p.sup).toBeLessThanOrEqual(100); expect(Number.isFinite(p.sup)).toBe(true); }
    }
    expect(pc.appr).toBeGreaterThanOrEqual(0); expect(pc.appr).toBeLessThanOrEqual(100);
    for (const el of pc.els) if (el.k !== 'lead' && el.k !== 'ref') { const v = el.r.reduce((a, x) => a + x[1], 0); expect(v).toBeLessThanOrEqual(100.6); }
    for (const id of [...pc.gov.parties, ...pc.gov.support]) expect(st.p[id]?.alive, `${pc.iso} gov ${id}`).toBe(true);
  }
}

describe('初期データ（2026年12月時点）', () => {
  test('全199の国・地域に制度があり、議席の合計（政党＋無所属・不明＋欠員）が定数と一致する', () => {
    expect(instDefs().length).toBe(199);
    const { st } = harness();
    expect(Object.keys(st.c).length).toBe(199);
    checkAll(st);
  });
  test('実在の政党の議席は資料の値のまま（日本の衆議院・米国の下院）', () => {
    const { st } = harness();
    const jp = lowerOf(st.c.JP)!;
    expect(jp.n).toBe(465);
    expect(jp.seats['JP-LDP']).toBe(316);
    const us = lowerOf(st.c.US)!;
    expect(us.seats['US-DEM']).toBe(258);
    for (const r of partyRows()) expect(st.p[`${r.iso}-${r.code}`]?.src).toBe('real');
    // 公開されている支持率は資料がないものは null（ゲーム内の支持率と区別）
    expect(st.p['JP-LDP'].poll ?? null).toBeNull();
  });
  test('競争的な選挙のない国（中国・サウジアラビア・北朝鮮）は政権交代の仕組みを持たない', () => {
    const { st } = harness();
    expect(st.c.CN.comp).toBe(0);
    expect(st.c.SA.comp).toBe(0);
    expect(st.c.KP.comp).toBe(0);
    expect(st.c.JP.comp).toBe(2);
  });
});

describe('議席の配分', () => {
  const c = [{ id: 'a', v: 41 }, { id: 'b', v: 29 }, { id: 'c', v: 20 }, { id: 'd', v: 10 }];
  test('ドント式・サンラグ式は合計が定数で、得票の順に並ぶ', () => {
    const d = dhondt(c, 10);
    expect(Object.values(d).reduce((a, x) => a + x, 0)).toBe(10);
    expect(d.a).toBe(4); expect(d.b).toBe(3); expect(d.c).toBe(2); expect(d.d).toBe(1);
    const s = sainte(c, 10);
    expect(Object.values(s).reduce((a, x) => a + x, 0)).toBe(10);
    expect(s.d ?? 0).toBeGreaterThanOrEqual(1);
  });
  test('阻止条項（5%）未満の政党は比例の議席を得ない', () => {
    const d = dhondt([...c, { id: 'e', v: 4 }], 100, 5);
    expect(d.e ?? 0).toBe(0);
  });
  test('制度ごとに合計は定数。小選挙区は第一党に有利、比例は得票に近い', () => {
    const cand = c.map((x, i) => ({ ...x, geo: 0, p: [i * 0.5 - 0.5, 0, 0, 0.5, 0] as const }));
    for (const sys of ['fp', 'tr', 'pr', 'mm', 'mp', 'stv', 'av', 'bv', 'sn']) {
      const r = new SeededRng(3);
      const a = allocate('XX', sys, cand, 200, () => r.next(), 0);
      expect(Object.values(a.seats).reduce((s, x) => s + x, 0) + a.ind, sys).toBe(200);
    }
    const r1 = new SeededRng(3), r2 = new SeededRng(3);
    const fp = allocate('XX', 'fp', cand, 300, () => r1.next(), 0).seats;
    const pr = allocate('XX', 'pr', cand, 300, () => r2.next(), 0).seats;
    expect(fp.a / 300).toBeGreaterThan(0.41);
    expect(Math.abs(pr.a / 300 - 0.41)).toBeLessThan(0.05);
  });
  test('過半数の判定', () => {
    expect(majorityOf(465)).toBe(233);
    expect(majorityOf(100)).toBe(51);
  });
});

describe('政党の分裂・合併', () => {
  test('分裂・合併で議席の合計は増えも減りもしない', () => {
    const { st } = harness();
    const pc = st.c.DE;
    const lo = lowerOf(pc)!;
    const n0 = sumCh(lo);
    const big = alivePartiesOf(st, 'DE').sort((a, b) => b.sup - a.sup)[0];
    const s0 = lo.seats[big.id];
    const np = splitParty(st, pc, big, 200, new SeededRng(1));
    expect(sumCh(lo)).toBe(n0);
    expect(lo.seats[big.id] + (lo.seats[np.id] ?? 0)).toBe(s0);
    expect(np.from).toEqual([big.id]);
    const [a, b] = alivePartiesOf(st, 'DE').sort((x, y) => x.sup - y.sup);
    const sa = (lo.seats[a.id] ?? 0) + (lo.seats[b.id] ?? 0);
    const m = mergeParties(st, pc, a, b, 201);
    expect(sumCh(lo)).toBe(n0);
    expect(lo.seats[m.id] ?? 0).toBe(sa);
    // 消えた政党も履歴に残り、行き先がわかる
    expect(st.p[a.id].alive).toBe(false);
    expect(st.p[a.id].end?.into).toBe(m.id);
    checkAll(st);
  });
});

describe('時間の経過', () => {
  test('20年進めても議席・支持率・政権の整合が保たれ、競争的でない国では政権交代が起きない', () => {
    const { st, run } = harness(11);
    run(240 * 20);
    checkAll(st);
    for (const iso of ['CN', 'SA', 'KP', 'VN', 'CU']) {
      const pc = st.c[iso];
      expect(pc.els.filter((e) => e.change).length, iso).toBe(0);
      expect(pc.govs.length, iso).toBe(1);
    }
    // 競争的な国では選挙が予定どおり行われ、政権交代も起きる
    expect(lowerOf(st.c.US)!.last!).toBeGreaterThan(st.last - 240 * 2 - 1);
    expect(lowerOf(st.c.JP)!.last!).toBeGreaterThan(st.last - 240 * 4 - 1);
    expect(st.c.US.pres!.last!).toBeGreaterThan(st.last - 240 * 4 - 1);
    for (const pc of Object.values(st.c)) for (const ch of pc.ch) if (ch.next !== null) expect(ch.next, `${pc.iso} ${ch.k}`).toBeGreaterThan(st.last);
    const changes = Object.values(st.c).filter((c) => c.comp === 2).reduce((a, c) => a + c.govs.length - 1, 0);
    expect(changes).toBeGreaterThan(50);
    // 新党が生まれ、ゲーム内で生まれたことが明記される
    const gen = Object.values(st.p).filter((p) => p.src === 'gen');
    expect(gen.length).toBeGreaterThan(5);
    for (const p of gen) expect(partyName(p)).toContain('ゲーム内');
  }, 120_000);

  test('同じ乱数の種なら同じ結果になる', () => {
    const a = harness(5), b = harness(5);
    a.run(400); b.run(400);
    expect(JSON.stringify(a.st)).toBe(JSON.stringify(b.st));
  });

  test('保存して読み込んでも、同じ選挙が二度行われない（続きの結果は保存しなかった場合と同じ）', () => {
    const a = harness(9);
    a.run(300);
    const copy = JSON.parse(JSON.stringify(a.st)) as PolState;
    const b = harness(9);
    Object.assign(b.st, copy);
    a.run(500); b.run(500);
    expect(JSON.stringify(b.st)).toBe(JSON.stringify(a.st));
    for (const pc of Object.values(a.st.c)) {
      const keys = pc.els.map((e) => `${e.k}:${e.ch ?? ''}:${e.d}`);
      expect(new Set(keys).size, pc.iso).toBe(keys.length);
    }
  });
});

describe('法案と政策', () => {
  test('否決された法案は施行されず、政策の水準も経済の効果も変わらない', () => {
    const { st, w, host } = harness();
    const pc = st.c.DE;
    const pol0 = [...pc.pol];
    st.laws.push({ id: 99999, iso: 'DE', k: 'corpCut', size: 1, st: 'failed', d0: 100, dv: 120, de: 0, du: 0, sp: [], amend: 0, yes: 1, no: 2, yesUp: null, noUp: null, reg: false });
    _internals.stepLaws(w, st, 130, new SeededRng(1), host, () => new Map());
    _internals.applyEffects(w, st, 130, host);
    expect(pc.pol).toEqual(pol0);
    expect(st.fx.DE).toBeUndefined();
  });
  test('既存の政府の政策に登録した法案は、景気・株価の効果を二重にかけない', () => {
    const { st, w, host } = harness();
    const lite = { pol: [] as { k: string; until: number; size: number; law?: number }[] };
    host.lite = () => lite as never;
    const pc = st.c.PE;
    const law = { id: 88888, iso: 'PE', k: 'stimulus', size: 1, st: 'passed' as const, d0: 100, dv: 100, de: 150, du: 150 + 480, sp: [], amend: 0, yes: 0, no: 0, yesUp: null, noUp: null, reg: false };
    st.laws = [law];
    _internals.enact(w, st, pc, law, LAW_MAP.stimulus, 150, host);
    law.st = 'active' as never;
    expect(law.reg).toBe(true);
    expect(lite.pol.length).toBe(1);
    for (const c of Object.values(st.c)) c.pulse = null;
    _internals.applyEffects(w, st, 250, host);
    expect(st.fx.PE?.g ?? 0).toBe(0);
    // 終了すると登録も取り除く
    st.laws[0].st = 'active';
    _internals.stepLaws(w, st, 150 + 480, new SeededRng(1), host, () => new Map());
    expect(lite.pol.length).toBe(0);
  });
  test('政権が変わると、新しい政権の方針に沿った法案が提出される', () => {
    const { st, run } = harness(13);
    run(240 * 6);
    let agree = 0, total = 0;
    for (const law of st.laws) {
      const pc = st.c[law.iso];
      if (!pc || pc.comp < 2 || !law.sp.length || law.byRef) continue;
      const def = LAW_MAP[law.k];
      const P = st.p[law.sp[0]];
      if (!P || !def) continue;
      total++;
      // 提出した政党の政策の向きと法案の向きが合っているか（景気・物価などの事情で出す法案もあるので大半でよい）
      if (def.dir * vecOf(P.p, P.id)[DIM_IDX[def.dim]] > -25) agree++;
    }
    expect(total).toBeGreaterThan(30);
    expect(agree / total).toBeGreaterThan(0.75);
  });
  test('上院が強い国では、両院で可決しないと成立しない（日本は衆議院の3分の2で再可決）', () => {
    const { st } = harness();
    const pc = st.c.US;
    const up = pc.ch.find((c) => c.k === 'up')!;
    // 上院を全員反対の政党にする
    up.seats = { 'US-REP': up.n - up.ind - up.vac };
    const lo = lowerOf(pc)!;
    lo.seats = { 'US-DEM': lo.n - lo.ind - lo.vac };
    pc.gov.parties = ['US-DEM']; pc.gov.pres = 'US-DEM';
    st.p['US-REP'].p = [2, 2, 2, 0, 2];
    st.p['US-DEM'].p = [-2, -2, -2, 2, -2];
    const res = _internals.vote(st, pc, st.laws[0] ?? ({} as never), LAW_MAP.welfareUp, new SeededRng(2));
    expect(res.yes).toBeGreaterThan(res.no);
    expect(res.yesUp! < res.noUp!).toBe(true);
    expect(res.pass).toBe(false);
  });
});

describe('通知', () => {
  test('初期設定では主要国（名目GDPの上位15）だけ。重複は送らない。例外の通知は初期設定でオフ', () => {
    const { st, host } = harness();
    st.top = views().slice().sort((a, b) => b.gdpUsd - a.gdpUsd).slice(0, 25).map((v) => v.iso);
    const set = host.set;
    expect(set.bigExc).toBe(false);
    const major = st.top[0], minor = 'TO';
    expect(shouldNotify(st, set, major, 'result', 'k1')).toBe(true);
    expect(shouldNotify(st, set, minor, 'result', 'k2')).toBe(false);
    expect(shouldNotify(st, set, minor, 'change', 'k2', true)).toBe(false);
    expect(shouldNotify(st, { ...set, bigExc: true }, minor, 'change', 'k2', true)).toBe(true);
    st.sent.k1 = 1;
    expect(shouldNotify(st, set, major, 'result', 'k1')).toBe(false);
    expect(shouldNotify(st, { ...set, mode: 'off' }, major, 'result', 'k3')).toBe(false);
    expect(shouldNotify(st, { ...set, mode: 'list', list: ['TO'] }, 'TO', 'result', 'k4')).toBe(true);
    expect(shouldNotify(st, { ...set, mode: 'change' }, major, 'result', 'k5')).toBe(false);
    expect(shouldNotify(st, { ...set, mode: 'change' }, major, 'change', 'k5')).toBe(true);
    expect(shouldNotify(st, { ...set, mode: 'all' }, minor, 'law', 'k6')).toBe(true);
    expect(shouldNotify(st, { ...set, mode: 'top10' }, st.top[12], 'result', 'k7')).toBe(false);
    expect(shouldNotify(st, { ...set, mode: 'top20' }, st.top[12], 'result', 'k7')).toBe(true);
  });
  test('数年進めても、通知は主要国のものだけ', () => {
    const { st, run, notes } = harness(17);
    run(240 * 4);
    const top15 = new Set(st.top.slice(0, 15));
    expect(notes.length).toBeGreaterThan(0);
    for (const n of notes) expect(top15.has(n.iso), n.text).toBe(true);
  });
});

describe('ゲームとの統合', () => {
  test('新しいゲームで政治の状態が作られ、時間を進めても既存の処理が動く', () => {
    const g = new Game(newState('normal', 21), new SeededRng(1));
    g.guardMs = 0;
    expect(g.s.wx!.pol).toBeTruthy();
    for (let i = 0; i < 8 * 40; i++) g.step();
    expect(g.s.wx!.pol!.last).toBe(g.s.wx!.last);
    checkAll(g.s.wx!.pol!);
  });
  test(`v34 のセーブ（政治なし）を読み込むと、政治の状態が追加され、ほかは変わらない（セーブ v${SAVE_VERSION}）`, () => {
    const g = new Game(newState('normal', 22), new SeededRng(1));
    g.guardMs = 0;
    for (let i = 0; i < 8 * 3; i++) g.step();
    const d = deserialize(serialize(g.s)) as any;
    delete d.wx.pol;
    d.version = 34;
    const cash = d.cash, ids = d.companies.map((c: any) => c.id).join();
    const g2 = new Game(d, new SeededRng(1));
    expect(g2.s.wx!.pol).toBeTruthy();
    expect(Object.keys(g2.s.wx!.pol!.c).length).toBe(199);
    expect(g2.s.cash).toBe(cash);
    expect(g2.s.companies.map((c) => c.id).join()).toBe(ids);
    // 保存・読み込みで政治の状態が保たれる
    const g3 = new Game(deserialize(serialize(g2.s)), new SeededRng(1));
    const pol = (gg: Game) => JSON.stringify((deserialize(serialize(gg.s)) as any).wx.pol);
    expect(pol(g3) === pol(g2)).toBe(true);
  });
});

describe('AIアドバイザー', () => {
  test('選挙の予定・政権交代の影響・法案・保有銘柄への影響に答え、政党の良し悪しを評価しない', () => {
    const g = new Game(newState('normal', 31), new SeededRng(1));
    g.guardMs = 0;
    g.s.cash = 5e7;
    const us = g.s.companies.find((c) => c.cty === 'armelia' && c.status !== 'delisted')!;
    g.marketOrder(us.id, 'buy', 100);
    for (let i = 0; i < 8 * 5; i++) g.step();
    const ask = (text: string, route = '/') => g.advisor.chat({ text, route, mem: undefined as never, level: 'normal', detail: 'normal' });
    const txt = (r: ReturnType<typeof ask>) => JSON.stringify(r.blocks);
    const a = ask('次の主要国の選挙はいつ？');
    expect(a.topic).toBe('politics');
    expect(txt(a)).toContain('選挙');
    const b = ask('アメリカで政権交代が起きたらどうなる？');
    expect(b.topic).toBe('politics');
    expect(txt(b)).toMatch(/追い風|向かい風|政策/);
    const c = ask('保有銘柄に政治の影響はある？');
    expect(c.topic).toBe('politics');
    expect(txt(c)).toContain('アメリカ');
    const d = ask('ドイツで審議中の法案は？');
    expect(d.topic).toBe('politics');
    const e = ask('日本の連立が崩れるリスクは？');
    expect(e.topic).toBe('politics');
    for (const r of [a, b, c, d, e]) expect(txt(r)).not.toMatch(/(良い政党|悪い政党|支持すべき|投票すべき)/);
    // 政策金利の質問は政治の回答にしない
    expect(ask('政策金利はどうなる？').topic).not.toBe('politics');
  });
});

// 100年の長期（約1分）：POL_LONG=1 npx vitest run tests/politics.test.ts -t 100年
test.runIf(!!(globalThis as { process?: { env: Record<string, string> } }).process?.env.POL_LONG)('100年進めても破綻しない（議席・支持率・政党の数・容量）', () => {
  const { st, run } = harness(23);
  const t0 = Date.now();
  const rows: string[] = [];
  for (let y = 0; y < 100; y += 10) {
    run(240 * 10);
    checkAll(st);
    const alive = Object.values(st.p).filter((p) => p.alive).length;
    const size = JSON.stringify(st).length;
    rows.push(`${y + 10}年: 政党${alive} 生まれた${Object.values(st.p).filter((p) => p.src === 'gen').length} 法案${st.laws.length} 容量${Math.round(size / 1024)}KB 米国 ${alivePartiesOf(st, 'US').sort((a, b) => b.sup - a.sup).slice(0, 3).map((p) => `${p.abbr}${p.sup}`).join(' ')} 日本 ${alivePartiesOf(st, 'JP').sort((a, b) => b.sup - a.sup).slice(0, 3).map((p) => `${p.abbr}${p.sup}`).join(' ')}`);
    const sz = (x: unknown) => JSON.stringify(x).length, cs = Object.values(st.c);
    rows.push(`  内訳 政党${sz(st.p)} 法案${sz(st.laws)} 推移${cs.reduce((a, c) => a + sz(c.sh), 0)} 出来事${cs.reduce((a, c) => a + sz(c.ev), 0)} 選挙${cs.reduce((a, c) => a + sz(c.els), 0)} 政権${cs.reduce((a, c) => a + sz(c.govs), 0)} 議会${cs.reduce((a, c) => a + sz(c.ch), 0)}`);
    console.log(rows[rows.length - 2] + '\n' + rows[rows.length - 1]);
    expect(alive).toBeLessThan(1600);
    expect(size).toBeLessThan(2_000_000);
  }
  console.log(`処理 ${((Date.now() - t0) / 1000).toFixed(1)}秒`);
}, 600_000);
