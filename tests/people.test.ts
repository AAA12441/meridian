// 政治家の自動生成・指導者の交代・世代交代（v30.1・セーブ v36）
import { describe, expect, test } from 'vitest';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { emptyEvAcc } from '../src/engine/wx/events';
import { emptyAcc } from '../src/engine/wx/model';
import { viewAll, type CountryView } from '../src/engine/wx/world/lite';
import { newPol } from '../src/engine/politics/init';
import { DEFAULT_POL_SETTINGS, ensurePol, mergeParties, polDay, splitParty, type PolHost } from '../src/engine/politics/sim';
import { packPol, unpackPol } from '../src/engine/politics/pack';
import { abilities, ageOf, holdings, isMonarchy, nameOf, tiltFor } from '../src/engine/politics/people/sim';
import { REGIMES, gdpRank } from '../src/engine/politics/people/rules';
import { realRows } from '../src/engine/politics/people/data_real';
import type { PolState } from '../src/engine/politics/types';
import type { WxState } from '../src/engine/wx/types';

const YEAR = 240;
// node の型を入れていないので、環境変数とファイルの書き出しは globalThis 経由
const ENV: Record<string, string | undefined> = (globalThis as { process?: { env: Record<string, string> } }).process?.env ?? {};
let VIEWS: CountryView[] | null = null;
function views(): CountryView[] {
  if (!VIEWS) { const g = new Game(newState('normal', 5), new SeededRng(1)); VIEWS = viewAll(g.s.wx!); }
  return VIEWS;
}
function harness(seed = 7) {
  const vs = views();
  const econ = (iso: string) => { const v = vs.find((x) => x.iso === iso); return (v ? [v.growth, v.infl, v.unemp, 100] : [0, 0, 0, 0]) as [number, number, number, number]; };
  const st = newPol(seed, 100, econ);
  const w = { tension: 0.3, pol: st } as unknown as WxState;
  ensurePol(w, seed, 100, econ);
  const notes: { text: string; iso: string; path?: string }[] = [];
  const host: PolHost = {
    views: () => vs, acc: emptyEvAcc(emptyAcc()), detail: () => undefined, lite: () => undefined, partnersOf: () => ['US', 'CN', 'DE'],
    tension: () => 0.3, recentLiteEvents: () => [], news: () => {}, notice: (text, _t, iso, path) => notes.push({ text, iso, path }),
    homeShock: () => {}, settings: () => DEFAULT_POL_SETTINGS, live: () => {},
  };
  const run = (days: number) => { for (let i = 0; i < days; i++) { host.acc = emptyEvAcc(emptyAcc()); polDay(w, st, st.last + 1, host); } };
  return { st, w, host, run, notes, econ };
}
const yr = (st: PolState, d: number) => (d - st.start) / YEAR;

/** 人物と役職の整合（在任者は在任中・年齢と経歴が矛盾しない・同じ国で名前が重ならない・実在の人物に能力や方針がない） */
function checkPeople(st: PolState) {
  const pp = st.pp!;
  const day = st.last;
  for (const [iso, offs] of Object.entries(pp.o)) {
    for (const [o, of] of Object.entries(offs)) {
      if (!of) continue;
      const p = pp.p[of.p];
      expect(p, `${iso} ${o}`).toBeTruthy();
      expect(p.st, `${iso} ${o} ${nameOf(p)} ${p.rs}`).toBe('a');
      const a = ageOf(p, of.d);
      // 君主・王位継承者は若くてもよい（成年を目安）。ほかの役職は25歳以上
      if (a !== null && p.s === 'g') expect(a, `${iso} ${o} 就任時の年齢`).toBeGreaterThanOrEqual(o === 'heir' ? 0 : o === 'hos' && isMonarchy(iso) ? 0 : 25);
    }
  }
  for (const [pt, v] of Object.entries(pp.pl)) {
    if (v.p <= 0) continue;
    const p = pp.p[v.p];
    expect(p?.st, `党首 ${pt}`).toBe('a');
  }
  const names = new Map<string, Set<string>>();
  for (const p of Object.values(pp.p)) {
    if (p.s === 'r') { expect(p.v, `実在 ${p.n}`).toBeUndefined(); expect(abilities(p)).toBeNull(); }
    if (p.s === 'g') {
      if (p.st === 'a') expect(p.v?.length).toBe(5);
      expect(abilities(p)).not.toBeNull();
      const set = names.get(p.c) ?? names.set(p.c, new Set()).get(p.c)!;
      const n = nameOf(p);
      expect(set.has(n), `${p.c} ${n} が重複`).toBe(false);
      set.add(n);
      // 経歴は生まれた後・22歳以降から（生成前の分も）
      for (const c of p.car) if (p.b !== null && c[1] !== 'heir' && c[1] !== '-heir' && !((c[1] === 'hos' || c[1] === '-hos') && isMonarchy(p.c))) expect(c[0], `${p.c} ${n} ${c[1]}`).toBeGreaterThanOrEqual(p.b + 18 * YEAR);
      if (p.st === 'a') expect(ageOf(p, day)!, `${p.c} ${n}`).toBeLessThan(105);
    }
    if (p.st !== 'a') expect(p.r, `${p.c} ${nameOf(p)}`).toBeTypeOf('number');
  }
  // 歴代の記録：在任中の記録は1役職に1件で、いまの在任者と一致する
  for (const [iso, h] of Object.entries(pp.h)) {
    for (const x of h) if (x.d1 !== null) expect(x.d1, `${iso} ${x.o}`).toBeGreaterThanOrEqual(x.d0);
    for (const o of ['hos', 'hog', 'sec'] as const) {
      const open = h.filter((x) => x.o === o && x.d1 === null);
      expect(open.length, `${iso} ${o}`).toBeLessThanOrEqual(1);
      if (open.length && pp.o[iso]?.[o]) expect(open[0].p, `${iso} ${o}`).toBe(pp.o[iso][o]!.p);
    }
  }
}

describe('初期データ', () => {
  test('基準日の実在の在任者と、架空の候補', () => {
    const { st } = harness();
    const pp = st.pp!;
    const who = (iso: string, o: string) => pp.p[pp.o[iso]?.[o as 'hos']?.p ?? -1];
    expect(who('JP', 'hog')?.n).toBe('高市早苗');
    expect(who('JP', 'hog')?.s).toBe('r');
    expect(who('JP', 'fin')?.n).toBe('片山さつき');
    expect(who('US', 'hos')?.n).toContain('トランプ');
    expect(who('US', 'cb')?.n).toContain('ウォーシュ');
    expect(who('CN', 'sec')?.n).toBe('習近平');
    expect(who('CN', 'hos')?.i).toBe(who('CN', 'sec')?.i);
    expect(who('GB', 'hos')?.n).toContain('チャールズ');
    // 英連邦王国は英国の国王と同じ人物
    expect(who('CA', 'hos')?.i).toBe(who('GB', 'hos')?.i);
    // 大統領制の国に首相の役職を作らない
    expect(pp.o.US.hog).toBeUndefined();
    // すべての国に元首がいる
    for (const iso of Object.keys(st.c)) expect(pp.o[iso]?.hos, iso).toBeTruthy();
    // 実在の人物は公式の情報だけ（能力・性格・方針を持たない）。分からない値は空
    const real = Object.values(pp.p).filter((p) => p.s === 'r');
    expect(real.length).toBeGreaterThanOrEqual(realRows().length * 0.9);
    for (const p of real) { expect(p.v).toBeUndefined(); expect(abilities(p)).toBeNull(); }
    // 架空の候補がいる
    const gen = Object.values(pp.p).filter((p) => p.s === 'g');
    expect(gen.length).toBeGreaterThan(300);
    checkPeople(st);
  });
});

describe('10年', () => {
  const H = harness(7);
  H.run(10 * YEAR);
  const { st, notes } = H;
  const pp = st.pp!;
  test('整合', () => checkPeople(st));
  test('指導者が入れ替わる（元首・首脳）', () => {
    let changed = 0, n = 0;
    for (const iso of Object.keys(st.c)) {
      const h = pp.h[iso] ?? [];
      const ex = h.filter((x) => x.o === 'hog').length ? 'hog' : 'hos';
      n++;
      if (h.filter((x) => x.o === ex).length >= 2) changed++;
    }
    expect(changed / n).toBeGreaterThan(0.6);
  });
  test('一党制の国でも人事がある（党の最高職・国家の元首・首相の交代か再任）', () => {
    let ch = 0;
    for (const iso of ['CN', 'VN', 'LA', 'KP', 'CU']) {
      const h = pp.h[iso] ?? [];
      if (h.filter((x) => x.o === 'sec' || x.o === 'hog').length >= 2) ch++;
    }
    expect(ch).toBeGreaterThanOrEqual(2);
    // 一党制の国に大統領選挙を作らない
    for (const iso of ['CN', 'VN', 'LA', 'KP', 'CU']) expect(st.c[iso].els.filter((e) => e.k === 'pres').length, iso).toBe(0);
  });
  test('任期の上限（米国の大統領は2期まで、ドイツの大統領は連続2期まで）', () => {
    for (const iso of ['US', 'DE']) {
      const per = new Map<number, number>();
      for (const x of pp.h[iso].filter((y) => y.o === 'hos')) per.set(x.p, (per.get(x.p) ?? 0) + ((x.d1 ?? st.last) - Math.max(x.d0, st.start)));
      for (const [, d] of per) expect(d / YEAR, iso).toBeLessThanOrEqual(10.2);
    }
  });
  test('架空の人物が交代で就く。実在の人物の退任・死去は架空の出来事と明示', () => {
    const gen = Object.values(pp.p).filter((p) => p.s === 'g' && holdings(pp, p.i).length);
    expect(gen.length).toBeGreaterThan(200);
    for (const p of Object.values(pp.p)) if (p.s === 'r' && p.st === 'd') expect(p.rs, nameOf(p)).toMatch(/ゲーム内|架空/);
    for (const p of Object.values(pp.p)) if (p.s === 'r' && p.st !== 'a' && /健康|死去|高齢/.test(p.rs ?? '')) expect(p.rs, nameOf(p)).toMatch(/ゲーム内|架空/);
  });
  test('政策：指導者・派閥の傾きが政府の方針に加わる', () => {
    const nz = Object.keys(st.c).filter((iso) => (tiltFor(st, iso) ?? []).some((x) => Math.abs(x) > 0.5)).length;
    expect(nz).toBeGreaterThan(50);
  });
  test('通知は主要国だけ。人物の画面へのリンク付き', () => {
    const lead = notes.filter((x) => x.path?.startsWith('/politics/p/'));
    expect(lead.length).toBeGreaterThan(5);
    for (const x of notes) expect(st.top.includes(x.iso), `${x.iso} ${x.text}`).toBe(true);
  });
  test('セーブの往復で人物が重複せず、続きが同じ道筋になる', () => {
    const json = JSON.stringify(packPol(st));
    const d = JSON.parse(json);
    unpackPol(d);
    const st2 = d as PolState;
    expect(Object.keys(st2.pp!.p).length).toBe(Object.keys(pp.p).length);
    expect(st2.pp!.nid).toBe(pp.nid);
    const ids = new Set<number>();
    for (const p of Object.values(st2.pp!.p)) { expect(ids.has(p.i)).toBe(false); ids.add(p.i); }
    // 名前・経歴・支持の推移が同じ
    for (const p of Object.values(pp.p)) {
      const q = st2.pp!.p[p.i];
      expect(nameOf(q)).toBe(nameOf(p));
      expect(JSON.stringify(q.car)).toBe(JSON.stringify(p.car));
      expect(JSON.stringify(q.sh ?? null)).toBe(JSON.stringify(p.sh ?? null));
      expect(JSON.stringify(q.v ?? null)).toBe(JSON.stringify(p.v ?? null));
      expect(q.rs ?? null).toBe(p.rs ?? null);
    }
    expect(JSON.stringify(st2.pp!.h)).toBe(JSON.stringify(pp.h));
    // 1年続けて同じになる
    const w1 = { tension: 0.3, pol: st } as unknown as WxState, w2 = { tension: 0.3, pol: st2 } as unknown as WxState;
    const h2 = { ...H.host };
    for (let i = 0; i < YEAR; i++) { H.host.acc = emptyEvAcc(emptyAcc()); polDay(w1, st, st.last + 1, H.host); h2.acc = emptyEvAcc(emptyAcc()); polDay(w2, st2, st2.last + 1, h2); }
    // 文の一覧（wd）の番号の付け方は順番で変わりうるので、読み込んだ形で比べる
    const A = JSON.parse(JSON.stringify(packPol(st))), B = JSON.parse(JSON.stringify(packPol(st2)));
    unpackPol(A); unpackPol(B);
    const diff = (a: unknown, b: unknown, path: string): string | null => {
      // キーの順番は問わない
      if (a && b && typeof a === 'object' && typeof b === 'object') {
        for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const d = diff((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${path}.${k}`); if (d) return d; }
        return null;
      }
      if (JSON.stringify(a) === JSON.stringify(b)) return null;
      return `${path}: ${JSON.stringify(a)?.slice(0, 900)} ≠ ${JSON.stringify(b)?.slice(0, 900)}`;
    };
    const dd = diff(A, B, ''); if (dd) console.log('DIFF', dd);
    expect(dd).toBeNull();
  });
});

describe('分裂・合流', () => {
  test('分裂すると対立する派閥の人が新党へ。合流すると党首を1人に', () => {
    const { st, run } = harness(11);
    run(30);
    const pp = st.pp!;
    const pc = st.c.JP;
    const big = Object.values(st.p).filter((p) => p.iso === 'JP' && p.alive).sort((a, b) => b.sup - a.sup)[0];
    const before = Object.values(pp.p).filter((p) => p.p === big.id && p.st === 'a').length;
    const np = splitParty(st, pc, big, st.last, new SeededRng(3));
    const moved = Object.values(pp.p).filter((p) => p.p === np.id && p.st === 'a').length;
    expect(moved).toBeGreaterThan(0);
    expect(moved).toBeLessThan(before);
    expect(pp.pl[np.id]?.p).toBeGreaterThan(0);
    expect(pp.fc[np.id]?.length).toBeGreaterThan(0);
    const a = st.p[np.id], b = Object.values(st.p).filter((p) => p.iso === 'JP' && p.alive && p.id !== np.id && p.id !== big.id)[0];
    const m = mergeParties(st, pc, a, b, st.last);
    expect(pp.pl[a.id]).toBeUndefined();
    expect(pp.pl[b.id]).toBeUndefined();
    expect(pp.pl[m.id]?.p).toBeGreaterThan(0);
    expect(Object.values(pp.p).filter((p) => p.st === 'a' && (p.p === a.id || p.p === b.id)).length).toBe(0);
    checkPeople(st);
  });
});

describe('移行（v35 のセーブ）', () => {
  test('政治家のないセーブは読み込んだ日に作る。すでに交代した役職は架空の人物で埋める', () => {
    const { st, run, econ } = harness(5);
    delete st.pp;
    run(3 * YEAR); // 人物なしで3年（従来の動き）
    const w = { tension: 0.3, pol: st } as unknown as WxState;
    ensurePol(w, 5, st.last, econ);
    const pp = st.pp!;
    expect(pp).toBeTruthy();
    for (const pc of Object.values(st.c)) {
      const hog = pp.o[pc.iso]?.hog;
      if (hog && !pc.gov.hogName && pp.p[hog.p]?.s === 'r') throw new Error(`${pc.iso} の首相が古い`);
    }
    checkPeople(st);
  });
});

// ========================= 長期（PEOPLE_LONG=1） =========================
const LONG = !!ENV.PEOPLE_LONG;
describe.skipIf(!LONG)('長期（30・50・100年）', () => {
  test('100年', async () => {
    const { gzipSync } = await import('node:zlib' as string);
    const { writeFileSync } = await import('node:fs' as string);
    const out: Record<string, unknown> = {};
    for (const seed of (ENV.SEEDS ?? '1,2').split(',').map(Number)) {
      const H = harness(seed);
      const { st } = H;
      const rows: unknown[] = [];
      const t0 = Date.now();
      for (const y of [10, 30, 50, 100]) {
        H.run((y - Math.round(yr(st, st.last))) * YEAR);
        checkPeople(st);
        const pp = st.pp!;
        // 在任期間（元首・首脳・党の最高職。君主は除く。開始時点の在任者は基準日からの分だけ）
        const ten: Record<string, number[]> = { comp: [], one: [], cb: [] };
        let maxComp = { y: 0, who: '' };
        for (const [iso, h] of Object.entries(pp.h)) {
          const pc = st.c[iso];
          // 競争的な選挙の国（comp 2）とそれ以外（一党制・権威主義・君主の統治など）を分ける
          const one = pc.comp < 2 || !!REGIMES[iso];
          for (const x of h) {
            if (x.o === 'pl') continue;
            const p = pp.p[x.p];
            if (x.o === 'hos' && isMonarchy(iso)) continue;
            if (x.d0 <= st.start) continue;
            const d = ((x.d1 ?? st.last) - x.d0) / YEAR;
            if (x.o === 'cb') ten.cb.push(d);
            else if (x.o === 'hos' || x.o === 'hog' || x.o === 'sec') {
              (one ? ten.one : ten.comp).push(d);
              if (!one && d > maxComp.y && !(x.o === 'hos' && pc.feat.includes('P') && !pc.feat.includes('S'))) maxComp = { y: Math.round(d * 10) / 10, who: `${iso} ${x.o} ${nameOf(p)}` };
            }
          }
        }
        const q = (xs: number[], k: number) => { const s = [...xs].sort((a, b) => a - b); return Math.round((s[Math.floor((s.length - 1) * k)] ?? 0) * 10) / 10; };
        const real = Object.values(st.pp!.p).filter((p) => p.s === 'r' && p.st === 'a').length;
        const pk = JSON.stringify((packPol(st) as { pp: unknown }).pp);
        const ages = Object.values(pp.o).flatMap((o) => Object.entries(o).filter(([k]) => k === 'hos' || k === 'hog').map(([, v]) => ageOf(pp.p[v!.p], st.last)).filter((a): a is number => a !== null));
        const oneP = ['CN', 'VN', 'LA', 'KP', 'CU'].map((iso) => `${iso}:${(pp.h[iso] ?? []).filter((x) => (x.o === 'sec' || x.o === 'hos') && x.d0 >= st.start).length}`).join(' ');
        const row = {
          y, persons: Object.keys(pp.p).length, active: Object.values(pp.p).filter((p) => p.st === 'a').length, realActive: real,
          gz: gzipSync(pk).length, comp: { n: ten.comp.length, p50: q(ten.comp, 0.5), p90: q(ten.comp, 0.9), max: maxComp }, one: { n: ten.one.length, p50: q(ten.one, 0.5), p90: q(ten.one, 0.9), max: q(ten.one, 1) }, cb: { p50: q(ten.cb, 0.5), p90: q(ten.cb, 0.9) },
          leaderAge: { p10: q(ages, 0.1), p50: q(ages, 0.5), p90: q(ages, 0.9) }, onePartyChanges: oneP, ms: Date.now() - t0,
        };
        rows.push(row);
        console.log(seed, JSON.stringify(row));
        // 不自然な長期政権がない（競争的な選挙の国の首脳は20年未満。ほかの体制は20年を超えてもよいが、ごく一部）
        expect(maxComp.y, maxComp.who).toBeLessThan(20);
        expect(q(ten.one, 0.9), '一党制などの在任の上位10%').toBeLessThan(25);
        // 人数は歴代の記録に残る人の分だけ年に約45人ずつ増える（在任中の人数は一定）。セーブの増え方は圧縮後で年に約2千文字
        expect(row.persons).toBeLessThan(2000 + 60 * y);
        expect(row.active).toBeLessThan(2500);
        expect(row.gz).toBeLessThan(100_000 + 4_000 * y);
        // 50年後に残る実在の人物は、基準日に若かった王位継承者（いまの君主・継承者）だけ
        if (y >= 50) for (const p of Object.values(pp.p).filter((x) => x.s === 'r' && x.st === 'a')) expect(isMonarchy(p.c) && holdings(pp, p.i).some((o) => o === 'hos' || o === 'heir'), `${p.c} ${nameOf(p)}`).toBe(true);
        if (y >= 30) for (const iso of ['CN', 'VN', 'LA', 'CU']) expect((pp.h[iso] ?? []).filter((x) => (x.o === 'sec' || x.o === 'hos') && x.d0 >= st.start).length, iso).toBeGreaterThanOrEqual(1);
        if (y >= 30) expect(q(ages, 0.5)).toBeGreaterThan(45);
        if (y >= 30) expect(q(ages, 0.5)).toBeLessThan(72);
      }
      out[`seed${seed}`] = rows;
    }
    writeFileSync('docs/sim/people_long.json', JSON.stringify(out, null, 1));
  }, 3_600_000);
});
void gdpRank;

describe('AIアドバイザー（政治家）', () => {
  test('指導者の方針・後継の候補・派閥・保有資産への影響に答え、人物を評価しない', () => {
    const g = new Game(newState('normal', 31), new SeededRng(1));
    g.guardMs = 0;
    g.s.cash = 5e7;
    const us = g.s.companies.find((c) => c.cty === 'armelia' && c.status !== 'delisted')!;
    g.marketOrder(us.id, 'buy', 100);
    for (let i = 0; i < 8 * 5; i++) g.step();
    const ask = (text: string, route = '/') => g.advisor.chat({ text, route, mem: undefined as never, level: 'normal', detail: 'normal' });
    const txt = (r: ReturnType<typeof ask>) => JSON.stringify(r.blocks);
    const a = ask('日本の首相はどんな人？');
    expect(a.topic).toBe('politics');
    expect(txt(a)).toContain('高市早苗');
    expect(txt(a)).toContain('実在の人物');
    const b = ask('アメリカの次の指導者の候補は？');
    expect(b.topic).toBe('politics');
    const c = ask('ドイツの与党の派閥は？');
    expect(c.topic).toBe('politics');
    const d = ask('保有銘柄の国で指導者は交代した？');
    expect(d.topic).toBe('politics');
    const pid = g.wx.pol().pp!.o.JP.hog!.p;
    const e = ask('この人について', `/politics/p/${pid}`);
    expect(e.topic).toBe('politics');
    for (const r of [a, b, c, d, e]) expect(txt(r)).not.toMatch(/(良い政治家|悪い政治家|支持すべき|投票すべき|無能|有能)/);
    // 政権交代の質問は従来の回答
    expect(txt(ask('アメリカで政権交代が起きたらどうなる？'))).toMatch(/野党/);
  });
});
