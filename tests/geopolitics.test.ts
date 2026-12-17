// 世界情勢（v32・セーブ v38）：確率の軽量モデル・エンジンの動作・政治・市場・セーブ・判断カード
import { describe, expect, it } from 'vitest';
import { Game, newState, SAVE_VERSION } from '../src/engine/game';
import { deserialize, serialize } from '../src/engine/save';
import { SeededRng } from '../src/engine/rng';
import { runEngine } from './wx_harness';
import { DOM_CHECK, DOM_DIRECT, DOM_ESC, INTL_DIRECT, YEAR, disMult, DEFAULT_GEO_SETTINGS } from '../src/engine/wx/geopolitics/data';
import { packGeo, unpackGeo } from '../src/engine/wx/geopolitics/pack';
import { summary, tagOf, isActive } from '../src/engine/wx/geopolitics/view';
import { playerExposure } from '../src/engine/wx/geopolitics/exposure';
import { geoReplaces } from '../src/engine/wx/geopolitics/replaced';
import type { DomLv, GeoState, IntlLv } from '../src/engine/wx/geopolitics/types';

/** 少ない年数の世界経済（runEngine の結果を使い回す） */
const CACHE: Record<string, ReturnType<typeof runEngine>> = {};
const run = (seed: number, y: number) => (CACHE[`${seed}:${y}`] ??= runEngine(seed, y));

describe('確率の軽量モデル（10万ゲーム年）', () => {
  it('国内：発生の判定（10日ごと・ポアソン）が年率の設計値どおり', () => {
    const r = new SeededRng(11);
    const N = 100_000, checks = YEAR / DOM_CHECK;
    const lam = ([1, 2, 3, 4, 5] as DomLv[]).map((lv) => -Math.log(1 - DOM_DIRECT[lv]));
    const tot = lam.reduce((a, b) => a + b, 0);
    const p = 1 - Math.exp(-tot * DOM_CHECK / YEAR);
    const cnt = [0, 0, 0, 0, 0];
    for (let y = 0; y < N; y++) for (let k = 0; k < checks; k++) {
      if (r.next() >= p) continue;
      let x = r.next() * tot, lv = 0;
      for (let i = 0; i < 5; i++) { x -= lam[i]; if (x < 0) { lv = i; break; } }
      cnt[lv]++;
    }
    // 1年に複数回起きうるので、年率 λ に対して期待値は λ（ポアソン過程）
    for (let i = 0; i < 5; i++) {
      const exp = lam[i] * N, got = cnt[i];
      const sd = Math.sqrt(exp);
      expect(Math.abs(got - exp), `Lv${i + 1}`).toBeLessThan(Math.max(5 * sd, exp * 0.03));
    }
  });
  it('国内：不満度の倍率は段階ごと（0.1/0.4/1/1.8/3/5）で、日々の確率は 1-(1-P)^(D/240)', () => {
    expect([10, 30, 50, 60, 80, 95].map(disMult)).toEqual([0.1, 0.4, 1, 1.8, 3, 5]);
    const P = 0.2, D = 10;
    const daily = 1 - Math.pow(1 - P, D / YEAR);
    expect(1 - Math.pow(1 - daily, YEAR / D)).toBeCloseTo(P, 10);
  });
  it('国内：拡大の連鎖を含めた「最大の規模」の頻度が設計の順序になる（大きいほど起きにくい）', () => {
    const r = new SeededRng(5);
    const N = 100_000;
    const mx = [0, 0, 0, 0, 0, 0, 0];
    const lam = ([1, 2, 3, 4, 5] as DomLv[]).map((lv) => -Math.log(1 - DOM_DIRECT[lv]));
    for (let y = 0; y < N; y++) for (let i = 0; i < 5; i++) {
      // ポアソンの回数
      let n = 0, L = Math.exp(-lam[i]), pr = r.next();
      while (pr > L) { n++; pr *= r.next(); }
      for (let k = 0; k < n; k++) { let lv = i + 1; while (lv < 6 && r.next() < DOM_ESC[lv as DomLv]) lv++; mx[lv]++; }
    }
    for (let lv = 1; lv < 6; lv++) expect(mx[lv], `Lv${lv}`).toBeGreaterThan(mx[lv + 1]);
    expect(mx[6]).toBeGreaterThan(0); // 内戦はまれだが起こりうる
    expect(mx[6] / N).toBeLessThan(0.003);
  });
  it('国際：世界全体の発生（ポアソン）の年率が設計値どおり', () => {
    const r = new SeededRng(3);
    const N = 100_000;
    for (const lv of [1, 2, 3, 4] as IntlLv[]) {
      const lam = INTL_DIRECT[lv];
      let n = 0;
      // 1日ごとの確率で 240 日（世界全体を1つの過程として）
      const p = 1 - Math.exp(-lam / YEAR);
      for (let y = 0; y < N / 10; y++) for (let d = 0; d < YEAR; d++) if (r.next() < p) n++;
      const exp = YEAR * p * N / 10; // 1日1回の判定なので、年率は λ よりわずかに小さい（λ=18 で約4%）
      expect(Math.abs(n - exp), `Lv${lv}`).toBeLessThan(5 * Math.sqrt(exp));
      expect(Math.abs(n / (N / 10) - lam) / lam, `Lv${lv}`).toBeLessThan(0.05);
    }
    expect(INTL_DIRECT[5] + INTL_DIRECT[6] + INTL_DIRECT[7]).toBe(0); // 戦争は直接は始まらない（危機の深刻化だけ）
  });
});

describe('エンジン（3年）', () => {
  it('指標は 0〜100 の範囲で NaN がない・出来事の規模が設計の範囲', () => {
    const { g } = run(3, 3);
    const geo = g.s.wx!.geo!;
    expect(geo).toBeTruthy();
    for (const [iso, c] of Object.entries(geo.c)) {
      for (const k of ['st', 'dis', 'tr', 'dv', 'co', 'is', 'cr', 'fs', 'td', 'im', 'rd', 'en', 'lc', 'jb', 'ec', 'iq', 'ac', 'ft', 'pw'] as const) {
        const v = c[k];
        expect(Number.isFinite(v), `${iso}.${k}`).toBe(true);
        expect(v, `${iso}.${k}`).toBeGreaterThanOrEqual(0);
        expect(v, `${iso}.${k}`).toBeLessThanOrEqual(100);
      }
      for (const p of c.pt) expect(p >= 0 && p <= 100, iso).toBe(true);
    }
    for (const e of geo.ev) {
      expect(e.lv).toBeGreaterThanOrEqual(1);
      expect(e.lv).toBeLessThanOrEqual(e.t === 'd' ? 6 : 7);
      expect(e.mx).toBeGreaterThanOrEqual(e.lv);
      expect(e.log.length).toBeGreaterThan(0);
    }
    expect(geo.tn).toBeGreaterThanOrEqual(0); expect(geo.tn).toBeLessThanOrEqual(1);
    // 小規模デモは毎年たくさん、内戦・世界規模の戦争はまれ
    const n = (k: string) => (geo.cnt[k] ?? 0) + geo.ev.filter((e) => e.d1 === null && `${e.t}${e.mx}` === k).length;
    expect(n('d1') / 3).toBeGreaterThan(30);
    expect(n('d1')).toBeGreaterThan(n('d3'));
    expect(n('i7')).toBe(0);
    // 株価・為替・資源が正の有限値
    for (const c of g.s.wx!.countries) { expect(c.stk > 0 && Number.isFinite(c.stk), c.id).toBe(true); expect(c.fx > 0, c.id).toBe(true); }
    for (const c of g.s.wx!.comms) expect(c.price > 0 && Number.isFinite(c.price), c.id).toBe(true);
    for (const c of g.s.companies) expect(c.price > 0 && Number.isFinite(c.price), c.id).toBe(true);
  }, 240000);

  it('政権への働きかけは政治の仕組みで処理され、たまり続けない', () => {
    const { g } = run(3, 3);
    expect(g.s.wx!.pol!.gq?.length ?? 0).toBeLessThan(40);
    // 支持率は政治の範囲（4〜92）に収まる
    for (const pc of Object.values(g.s.wx!.pol!.c)) { expect(pc.appr).toBeGreaterThanOrEqual(4); expect(pc.appr).toBeLessThanOrEqual(92); }
  }, 240000);

  it('同じシードなら同じ結果（再現性）', () => {
    const a = runEngine(9, 1).g.s.wx!.geo!, b = runEngine(9, 1).g.s.wx!.geo!;
    expect(JSON.stringify(packGeo(a))).toBe(JSON.stringify(packGeo(b)));
  }, 240000);

  it('表示用の要約・国の状態が計算できる', () => {
    const { g } = run(3, 3);
    const geo = g.s.wx!.geo!;
    const sm = summary(geo, geo.tn);
    expect(sm.tension).toBeGreaterThanOrEqual(0); expect(sm.tension).toBeLessThanOrEqual(100);
    for (const iso of Object.keys(geo.c)) expect(['stable', 'tense', 'unrest', 'crisis', 'intl', 'war', 'rec']).toContain(tagOf(geo, iso));
  }, 240000);
});

describe('設定', () => {
  it('すべてOFFにすると新しい出来事が始まらない（発生中のものは自然に終わる）', () => {
    const s = newState('normal', 21);
    const g = new Game(s, new SeededRng(22));
    g.guardMs = 0;
    for (let d = 0; d < 120 * 8; d++) g.step();
    const geo = g.s.wx!.geo!;
    geo.set = { ...DEFAULT_GEO_SETTINGS, demo: false, strike: false, polcrisis: false, sanction: false, conflict: false, war: false, worldwar: false };
    const maxId = geo.nid;
    for (let d = 0; d < 200 * 8; d++) g.step();
    // 外交問題（国際のレベル1）は設定の対象外。そこから制裁・紛争へは広がらない
    const fresh = geo.ev.filter((e) => e.id >= maxId && !(e.t === 'i' && e.mx === 1));
    expect(fresh.length).toBe(0);
    expect(geo.ev.filter(isActive).length).toBeLessThanOrEqual(geo.ev.length);
  }, 300000);
  it('置き換えた旧イベントの種類（紛争・制裁・ストなど）は二重に起きない', () => {
    for (const id of ['int_m_conflict', 'int_l_war', 'int_m_sanction', 'soc_l_unrest', 's_conflict', 's_protest', 'o_sanction']) expect(geoReplaces(id), id).toBe(true);
  });
});

describe('セーブ', () => {
  it(`v${SAVE_VERSION}：保存して読み込むと同じ状態（乱数も続きから）`, () => {
    const { g } = run(4, 1);
    const geo = g.s.wx!.geo!;
    const txt = serialize(g.s);
    const s2 = deserialize(txt);
    const g2 = s2.wx!.geo! as GeoState;
    const geoOf = (t: string) => JSON.stringify(JSON.parse(t).data.wx.geo);
    expect(geoOf(serialize(s2))).toBe(geoOf(txt)); // 読み込み→保存で変わらない（保存時の丸めのあとで同じ）
    expect(g2.rs).toEqual(geo.rs);
    expect(g2.ev.length).toBe(geo.ev.length);
    expect(Object.keys(g2.c).length).toBe(Object.keys(geo.c).length);
  }, 240000);
  it('旧セーブ（世界情勢なし）は読み込んだ日から始まり、導入直後に危機が集中しない', () => {
    const s = newState('normal', 31);
    const g = new Game(s, new SeededRng(32));
    g.guardMs = 0;
    for (let d = 0; d < 40 * 8; d++) g.step();
    delete g.s.wx!.geo; // v37 以前のセーブ
    const old = JSON.parse(serialize(g.s));
    old.version = 37;
    const s2 = deserialize(JSON.stringify(old));
    expect(s2.wx!.geo).toBeFalsy();
    const g2 = new Game(s2, new SeededRng(33));
    g2.guardMs = 0;
    const day0 = g2.day;
    for (let d = 0; d < 30 * 8; d++) g2.step();
    const geo = g2.s.wx!.geo!;
    expect(geo.start).toBeGreaterThanOrEqual(day0);
    expect(geo.ev.filter((e) => e.t === 'i' ? e.mx >= 4 : e.mx >= 4).length).toBe(0);
    expect(geo.ev.every((e) => e.d0 >= day0)).toBe(true); // 過去にさかのぼって作らない
  }, 300000);
  it('圧縮した形から元に戻せる', () => {
    const { g } = run(4, 1);
    const geo = g.s.wx!.geo!;
    const d = JSON.parse(JSON.stringify(packGeo(geo)));
    unpackGeo(d);
    expect(JSON.stringify(packGeo(d as GeoState))).toBe(JSON.stringify(packGeo(geo)));
    // v35：年次の軍事力の台帳（199か国・過去10年）は別に上限を見る（世界情勢の本体は従来どおり 12万字未満）
    const { mil, arm, ...rest } = geo;
    expect(JSON.stringify(packGeo(rest as GeoState)).length).toBeLessThan(120_000);
    expect(JSON.stringify(packGeo({ ...rest, mil } as GeoState)).length - JSON.stringify(packGeo(rest as GeoState)).length).toBeLessThan(160_000);
    expect(JSON.stringify(arm ?? {}).length).toBeLessThan(80_000);
  }, 240000);
});

describe('プレイヤーの資産との関係', () => {
  it('当事国に関係する保有株だけを数える', () => {
    const s = newState('normal', 41);
    const g = new Game(s, new SeededRng(42));
    const jp = g.s.companies.find((c) => c.status === 'listed' && !c.cty)!;
    g.s.holdings[jp.id] = { shares: 1000, avgCost: jp.price } as never;
    const a = playerExposure(g.geoExpoHost(), ['JP']);
    const b = playerExposure(g.geoExpoHost(), ['US']);
    expect(a.amount).toBeGreaterThan(0);
    expect(a.stocks).toBe(1);
    expect(b.stocks).toBe(0);
  });
});
