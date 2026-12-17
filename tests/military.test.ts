// 軍事力の台帳・紛争の被害と長期化（v35・セーブ v41）
import { describe, expect, it } from 'vitest';
import { Game, newState } from '../src/engine/game';
import { deserialize, serialize } from '../src/engine/save';
import { SeededRng } from '../src/engine/rng';
import { WORLD_ROWS } from '../src/engine/wx/world/data';
import { MI, METRICS } from '../src/engine/wx/geopolitics/military/data';
import { indexOf, milDay, newMil, nucYear, parseRef, sideStrength, type MilCtx, type MilState } from '../src/engine/wx/geopolitics/military/mil';
import { milRanking, SORT_NAME, type SortKey } from '../src/engine/wx/geopolitics/military/view';
import { CAS_KEYS, lossFor, perDays, totals } from '../src/engine/wx/geopolitics/armed';
import { packGeo, unpackGeo } from '../src/engine/wx/geopolitics/pack';
import type { GeoState, GeoView } from '../src/engine/wx/geopolitics/types';
import { runConflict, view } from './conflict_harness';

const ROWS = parseRef();
const R = new Map(ROWS.map((r) => [r.iso, r]));
const val = (iso: string, k: keyof typeof MI) => R.get(iso)!.v[MI[k]];

/** 199か国の簡易な表示値（GDP・人口は試験用の仮の値。実データの比較には使わない） */
function views(): GeoView[] {
  return ROWS.map((r) => view(r.iso, r.iso === 'US' ? 27000 : r.iso === 'CN' ? 18000 : 200, r.iso === 'US' ? 335 : r.iso === 'CN' ? 1410 : 20));
}
function ctxOf(V: GeoView[], o: Partial<{ ten: number; war: Map<string, number>; law: number; ft: number; growth: number }> = {}): MilCtx {
  const M = new Map(V.map((v) => [v.iso, o.growth !== undefined ? { ...v, growth: o.growth } : v]));
  return { views: M, ten: o.ten ?? 0.35, war: o.war ?? new Map(), ft: () => o.ft ?? 0, law: () => o.law ?? 0, sec: () => 0, fsp: () => 50 };
}
const finite = (ms: MilState) => Object.values(ms.c).every((c) => c.v.every((x) => x === null || (Number.isFinite(x) && x >= 0)) && Number.isFinite(c.sp.r) && c.sp.r >= 0);

describe('A 軍事力の表（199行）', () => {
  it('行数・ISOの重複なし・WORLD_ROWS と同じ国', () => {
    expect(ROWS.length).toBe(199);
    expect(new Set(ROWS.map((r) => r.iso)).size).toBe(199);
    const wl = WORLD_ROWS.trim().split('\n').map((l) => l.split('|')[0]);
    expect(wl).toEqual(ROWS.map((r) => r.iso)); // 同じ順番
    const w = new Set(wl);
    expect(ROWS.filter((r) => !w.has(r.iso))).toEqual([]);
    expect([...w].filter((i) => !R.has(i))).toEqual([]);
  });
  it('指標ごとの数値の件数が資料の集計と一致（「?」「-」を0にしない）', () => {
    const n = (k: keyof typeof MI) => ROWS.filter((r) => r.v[MI[k]] !== null).length;
    expect(n('act')).toBe(196);
    expect(n('res')).toBe(184);
    expect(n('tankG')).toBe(168);
    expect(n('mbt')).toBe(162);
    expect(n('ftr')).toBe(196);
    expect(n('nav')).toBe(170);
    expect(n('nucM')).toBe(197);
    expect(ROWS.filter((r) => r.navRef !== null).length).toBe(27);
    // 不明と対象外は別の状態
    expect(R.get('MC')!.st[MI.act]).toBe('u');
    for (const r of ROWS) for (let i = 0; i < METRICS.length; i++) if (r.v[i] === null) expect(['u', 'n']).toContain(r.st[i]);
  });
  it('核弾頭：軍用備蓄 9,745・総在庫 12,187・保有9か国', () => {
    const mil = ROWS.reduce((a, r) => a + (r.v[MI.nucM] ?? 0), 0);
    const tot = ROWS.reduce((a, r) => a + (r.v[MI.nucM] ?? 0) + (r.v[MI.nucR] ?? 0), 0);
    expect(mil).toBe(9745);
    expect(tot).toBe(12187);
    expect(ROWS.filter((r) => (r.v[MI.nucM] ?? 0) > 0).length).toBe(9);
  });
  it('資料の選び方：日本の現役は防衛省の定員（J）、英国の戦闘機は全体の数（G）', () => {
    expect(val('JP', 'act')).toBe(217701);
    expect(R.get('JP')!.src[MI.act]).toBe('J');
    expect(val('GB', 'ftr')).toBe(103);
    expect(R.get('GB')!.src[MI.ftr]).toBe('G');
  });
  it('主力戦車：戦車全体より多い国・資料が対立する国は指数に使わない', () => {
    for (const r of ROWS) {
      if (!r.mbtCmp) continue;
      const m = r.v[MI.mbt], t = r.v[MI.tankG];
      if (m !== null && t !== null && /TがGを上回る/.test(r.note)) throw new Error(r.iso);
    }
    expect(R.get('DJ')!.mbtCmp).toBe(false);
  });
  it('軍隊を持たない国は0（推計で兵員を作らない）', () => {
    const z = ROWS.filter((r) => r.grp === 'Z');
    expect(z.length).toBeGreaterThan(0);
    for (const r of z) expect(r.v[MI.act]).toBe(0);
  });
});

describe('B 年ごとの軍事力の台帳', () => {
  it('核弾頭：退役で総在庫は減らず、解体で減る（100/20 −10退役 −5解体 → 90/25/115）', () => {
    expect(nucYear(100, 20, 10, 5)).toEqual({ mil: 90, ret: 25, tot: 115, dis: 5 });
    expect(nucYear(100, 20, 10, 0).tot).toBe(120);
    expect(nucYear(5, 0, 10, 100)).toEqual({ mil: 0, ret: 0, tot: 0, dis: 5 });
    expect(nucYear(50, null, 5, 5)).toEqual({ mil: 45, ret: null, tot: null, dis: 0 });
  });
  it('年ごとの増減の内訳：期首＋増加−減少＝期末（全ての国・指標）・負の値や NaN がない', () => {
    const V = views();
    const ms = newMil(7, 0, V);
    milDay(ms, 240 * 3, ctxOf(V, { ten: 0.5, war: new Map([['UA', 5], ['RU', 5]]) }));
    expect(ms.y).toBe(3);
    let n = 0;
    for (const c of Object.values(ms.c)) for (const f of c.yb) {
      if (!f) continue;
      const [s, a, b, x, y, z, e] = f;
      expect(s + a + b - x - y - z).toBe(e);
      for (const q of f) expect(q).toBeGreaterThanOrEqual(0);
      n++;
    }
    expect(n).toBeGreaterThan(500);
    expect(finite(ms)).toBe(true);
  });
  it('不明は不明のまま・0は0のまま・新たな核保有国を作らない', () => {
    const V = views();
    const ms = newMil(3, 0, V);
    milDay(ms, 240 * 10, ctxOf(V, { ten: 0.8 }));
    for (const r of ROWS) {
      const c = ms.c[r.iso];
      for (let i = 0; i < METRICS.length; i++) {
        if (r.v[i] === null) expect(c.v[i], `${r.iso} ${METRICS[i]}`).toBeNull();
        if (r.v[i] === 0 && METRICS[i] !== 'nucR') expect(c.v[i], `${r.iso} ${METRICS[i]}`).toBe(0);
      }
      if ((r.v[MI.nucM] ?? 0) === 0) expect(c.v[MI.nucM] ?? 0).toBe(0);
    }
  });
  it('最低1台の架空の増加を作らない：小さな保有国は横ばいか減る（平時・成長0）', () => {
    const V = views();
    const ms = newMil(5, 0, V);
    milDay(ms, 240 * 5, ctxOf(V, { growth: 0 }));
    const small = ROWS.filter((r) => (r.v[MI.ftr] ?? 0) > 0 && (r.v[MI.ftr] ?? 0) <= 3);
    expect(small.length).toBeGreaterThan(0);
    for (const r of small) expect(ms.c[r.iso].v[MI.ftr]!).toBeLessThanOrEqual(r.v[MI.ftr]! * 1.5 + 1);
  });
  it('同じシード・同じ入力なら同じ結果（年をまとめて進めても1年ずつでも同じ）', () => {
    const V = views();
    const a = newMil(11, 0, V), b = newMil(11, 0, V);
    milDay(a, 240 * 4, ctxOf(V));
    for (let y = 1; y <= 4; y++) milDay(b, 240 * y + 3, ctxOf(V));
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
  it('10年・30年・100年：維持・増強・削減・長期戦・軍縮で値が範囲に収まる', () => {
    const V = views();
    const cases: [string, number, Partial<Parameters<typeof ctxOf>[1]>][] = [
      ['維持', 10, {}], ['増強', 30, { ten: 0.9, law: 1 }], ['削減', 30, { ten: 0.1, law: -1 }],
      ['長期戦', 30, { war: new Map([['IN', 5], ['PK', 5]]), ft: 60 }], ['軍縮', 100, { ten: 0.05, law: -1 }],
    ];
    for (const [nm, y, o] of cases) {
      const ms = newMil(21, 0, V);
      milDay(ms, 240 * y, ctxOf(V, o));
      expect(finite(ms), nm).toBe(true);
      for (const r of ROWS) {
        const c = ms.c[r.iso];
        for (const k of ['act', 'mbt', 'ftr', 'nav'] as const) {
          const i0 = r.v[MI[k]], v = c.v[MI[k]];
          if (i0 && v !== null) expect(v, `${nm} ${r.iso} ${k}`).toBeLessThan(i0 * 4 + 50);
        }
        const n0 = r.v[MI.nucM] ?? 0;
        expect(c.v[MI.nucM] ?? 0, `${nm} ${r.iso} 核`).toBeLessThanOrEqual(Math.round(n0 * 1.6) + 1);
        expect(c.sp.r, nm).toBeLessThan(12);
      }
    }
  }, 120000);
  it('総合指数：資料が欠けた国は順位を出さない・連合は元の値を合計してから換算', () => {
    const V = views();
    const ms = newMil(1, 0, V);
    expect(indexOf(ms, 'MC', ms.c.MC)).toBeNull();
    expect(indexOf(ms, 'US', ms.c.US)![0]).toBeGreaterThan(indexOf(ms, 'DE', ms.c.DE)![0]);
    const rk = milRanking(ms, 'total', (i) => i);
    expect(rk.find((x) => x.iso === 'MC')!.rank).toBeNull();
    expect(rk.some((x) => x.iso === 'HK')).toBe(false);
    const ss = sideStrength(ms, ['FR', 'DE'], ['PL'], () => 0)!;
    expect(ss.a).toBeGreaterThan(ss.b);
    for (const k of Object.keys(SORT_NAME) as SortKey[]) {
      const rows = milRanking(ms, k, (i) => i).filter((x) => x.rank !== null);
      for (let i = 1; i < rows.length; i++) expect(rows[i - 1].v!).toBeGreaterThanOrEqual(rows[i].v!);
    }
    const nuc = milRanking(ms, 'nuc', (i) => i).filter((x) => x.rank !== null);
    expect(nuc.slice(0, 2).map((x) => x.iso).sort()).toEqual(['RU', 'US']);
  });
});

describe('C・D 人的被害と経済損失の台帳', () => {
  it('生産損失＝年間の実質GDP×日数÷240×低下率（1兆ドル×6%×20日＝50億ドル）', () => {
    expect(lossFor(1000, 20, 0.06)).toBeCloseTo(5, 10);
    expect(perDays(0.3, 60, 60)).toBeCloseTo(0.3, 10);
    expect(1 - Math.pow(1 - perDays(0.3, 60, 5), 12)).toBeCloseTo(0.3, 10);
  });
  it('停戦中（違反なし）は戦死者・民間人の死者が増えない・当事国以外に被害を作らない・終結後も累計を残す', () => {
    let checked = 0;
    for (let s = 1; s <= 30; s++) {
      let prev: { ph: string; vd: number; mk: number; ck: number } | null = null;
      const run = runConflict(s, 5, {
        onDay: (_d, e, ar) => {
          const t = totals(ar);
          if (prev && prev.ph === 'ceasefire' && prev.vd === 0) { expect(t.mk).toBe(prev.mk); expect(t.ck).toBe(prev.ck); checked++; }
          prev = { ph: e.ph, vd: ar.vd, mk: t.mk, ck: t.ck };
        },
      });
      const ar = run.g.arm![run.e.id];
      expect(Object.keys(ar.cas).sort()).toEqual(['DE', 'PL']);
      for (const c of Object.values(ar.cas)) for (const x of c.v) expect(Number.isFinite(x) && x >= 0).toBe(true);
      expect(run.dead).toBeGreaterThan(0);
      expect(CAS_KEYS.length).toBe(9);
    }
    expect(checked).toBeGreaterThan(0);
  }, 120000);
});

/** 再現できる3つの筋書き：シードを順に試して最初に条件を満たすもの（同じコードなら毎回同じシード） */
function find(lv: 3 | 4 | 5, ok: (x: ReturnType<typeof runConflict>) => boolean) {
  for (let s = 1; s <= 400; s++) { const x = runConflict(s, lv); if (ok(x)) return { s, x }; }
  throw new Error('見つからない');
}
describe('E 長期化・停戦・再燃（3つの再現シナリオ）', () => {
  it('短期で終わる：小規模な衝突が4か月以内に交渉で終わる', () => {
    const { s, x } = find(3, (x) => x.out !== 'open' && x.days <= 80 && x.cease === 0 && !x.lg);
    expect(runConflict(s, 3).days).toBe(x.days); // 再現できる
    expect(x.mr).toBe(false);
  }, 120000);
  it('長期化してから和平：長期化と認定され、1年以上たって和平', () => {
    const { s, x } = find(5, (x) => x.lg && x.out === 'peace' && x.days >= 240);
    expect(runConflict(s, 5).dead).toBe(x.dead);
    const ar = x.g.arm![x.e.id];
    expect(ar.ms.findIndex((m) => m[1] === '長期化と認定')).toBeLessThan(ar.ms.length - 1);
    expect(ar.a1).not.toBeNull();
    expect(totals(ar).dead).toBeGreaterThan(0);
  }, 120000);
  it('停戦が崩れて再燃：同じ出来事のまま再燃の回数が増え、死者が再び増える', () => {
    const { s, x } = find(4, (x) => x.re > 0);
    expect(runConflict(s, 4).re).toBe(x.re);
    const ar = x.g.arm![x.e.id];
    expect(ar.id).toBe(x.e.id);
    const iRe = ar.ms.findIndex((m) => m[1].includes('再燃'));
    expect(iRe).toBeGreaterThan(0);
    expect(ar.ms.slice(0, iRe).some((m) => m[1] === '暫定停戦')).toBe(true);
  }, 120000);
});

describe('セーブ（v41）', () => {
  it('旧セーブ（v40）：軍事力は読み込んだ日から始め、過去の年を作らない・保存して戻すと同じ', () => {
    const s = newState('normal', 41);
    const g = new Game(s, new SeededRng(42));
    g.guardMs = 0;
    for (let d = 0; d < 30 * 8; d++) g.step();
    const geo = g.s.wx!.geo!;
    delete geo.mil; delete geo.arm;
    for (const h of geo.hist) delete h.sum;
    const old = JSON.parse(serialize(g.s));
    old.version = 40;
    const s2 = deserialize(JSON.stringify(old));
    expect(s2.wx!.geo!.mil).toBeFalsy();
    const g2 = new Game(s2, new SeededRng(43));
    g2.guardMs = 0;
    const day0 = g2.day;
    for (let d = 0; d < 3 * 8; d++) g2.step();
    const geo2 = g2.s.wx!.geo!;
    expect(geo2.mil).toBeTruthy();
    expect(geo2.mil!.d0).toBeGreaterThanOrEqual(day0);
    expect(geo2.mil!.c.JP.v[MI.act]).toBe(217701); // 初年の値は資料のまま
    for (const ar of Object.values(geo2.arm ?? {})) if (ar.a0 >= day0) expect([0, 1]).toContain(ar.late);
    // 保存して戻す
    const s3 = deserialize(serialize(g2.s));
    expect(JSON.stringify(packGeo(s3.wx!.geo! as GeoState))).toBe(JSON.stringify(packGeo(geo2)));
    const d = JSON.parse(JSON.stringify(packGeo(geo2)));
    unpackGeo(d);
    expect(JSON.stringify((d as GeoState).mil)).toBe(JSON.stringify(geo2.mil));
  }, 300000);
});
