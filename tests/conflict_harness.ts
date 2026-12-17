// 武力紛争の軽量モデル（v35）：世界経済を回さずに、1件の紛争を最後まで進める試験用の環境。
// 新しい進行（armed.ts）と、変更前（v32〜v34 の stepIntl の判定）を同じ条件で比べられるようにする。
import { SeededRng } from '../src/engine/rng';
import { ledgerDay, openArm, stepArmedIntl, totals, type ArmHooks } from '../src/engine/wx/geopolitics/armed';
import { DEFAULT_GEO_SETTINGS, INTL_DUR, INTL_ESC } from '../src/engine/wx/geopolitics/data';
import { newGeo } from '../src/engine/wx/geopolitics/sim';
import type { GeoC, GeoState, GeoView, IntlEv, IntlLv, Outcome } from '../src/engine/wx/geopolitics/types';
import { newMil } from '../src/engine/wx/geopolitics/military/mil';

export const view = (iso: string, gdp: number, pop: number, extra: Partial<GeoView> = {}): GeoView => ({
  iso, name: iso, region: 'eu', kind: 's', gdpUsd: gdp, gdpPc: gdp * 1000 / pop, growth: 2, pot: 2, infl: 2, unemp: 5, unemp0: 5, rate: 2, debt: 60, deficit: -2,
  expPct: 30, res: [], inds: [], stab: 55, rating: 5, phase: 'expansion', stk: 100, detail: false, pop, ...extra,
});
const C0 = (): GeoC => ({ st: 55, dis: 45, pt: [30, 30, 30, 30, 30, 30, 30, 30], tr: 50, dv: 30, co: 40, is: 0, cr: 60, fs: 50, td: 30, im: 30, rd: 10, en: 20, lc: 30, jb: 30, ec: 30, iq: 30, ac: 0, ft: 0, pw: 40, rc: -1, gx: 0, gm: 0, ld: 0, cd: 0 });

export interface ConflictRun { days: number; out: Outcome | 'open'; lg: boolean; mr: boolean; cease: number; re: number; fl: number; frozen: boolean; dead: number; lossPct: number; regime: boolean; maxLv: number; g: GeoState; e: IntlEv }

/** 1件の国際の武力紛争を、ほかの出来事なしで最後まで進める（最長 maxDays 日） */
export function runConflict(seed: number, lv: IntlLv, opts: { maxDays?: number; ten?: number; a?: [string, number, number]; b?: [string, number, number]; regimeP?: number; onDay?: (day: number, e: IntlEv, ar: ReturnType<typeof openArm>) => void } = {}): ConflictRun {
  const A = opts.a ?? ['DE', 4400, 84], B = opts.b ?? ['PL', 840, 37];
  const V = new Map([view(A[0], A[1], A[2]), view(B[0], B[1], B[2])].map((v) => [v.iso, v]));
  const g = newGeo(seed, 0);
  g.c[A[0]] = C0(); g.c[B[0]] = C0();
  const mil = newMil(seed, 0, [...V.values()]);
  g.mil = mil;
  const r = new SeededRng(seed * 7919 + 13);
  const e: IntlEv = {
    id: 1, t: 'i', nm: 'test', cause: '', lv, mx: lv, a: [A[0]], b: [B[0]], rel: [], reg: [], d0: 0, d1: null, nd: Math.round(Math.sqrt(INTL_DUR[lv][0] * INTL_DUR[lv][1]) * (0.5 + r.next())),
    ph: 'active', out: null, sc: 0, sT: 'b', tk: 0, med: null, ft: 0, pg: 0, bd: {}, ex: { [A[0]]: 1, [B[0]]: 1 }, k0: {}, dd: {}, pri: 0, chk: 0, g0: {}, sh: 0, ps: 0.1, paid: 0, log: [],
  };
  g.ev.push(e);
  const ar = openArm(g, e, 0, r);
  let regime = false, maxLv = lv, day = 0;
  const appr: Record<string, number> = { [A[0]]: 45, [B[0]]: 45 };
  const H: ArmHooks = {
    day: 0, r, g, set: { ...DEFAULT_GEO_SETTINGS }, V, ten: opts.ten ?? 0.35, mil,
    name: (i) => i, log: (ev, t) => { ev.log.push([day, t]); }, news: () => {},
    escalate: (ev) => { ev.lv = Math.min(7, ev.lv + 1) as IntlLv; ev.mx = Math.max(ev.mx, ev.lv) as IntlLv; ev.ph = 'spread'; ev.tk *= 0.5; ev.nd = day + Math.round(Math.sqrt(INTL_DUR[ev.lv][0] * INTL_DUR[ev.lv][1])); maxLv = Math.max(maxLv, ev.lv) as IntlLv; ar.l0 = day; ar.nom = ev.nd - day; },
    endIntl: (ev, out) => { ev.d1 = day; ev.out = out ?? (ev.med ? 'mediated' : 'compromise'); ev.ph = 'ended'; if (ar.a1 === null) ar.a1 = day; },
    endDom: () => {}, approve: (i, d) => { appr[i] = (appr[i] ?? 45) + d; }, relief: () => 0.01, reshock: () => {},
    govChanged: () => regime, appr: (i) => appr[i] ?? 45, crisis: (_ev, _i, l) => { if (!regime && r.next() < (opts.regimeP ?? 0.15) * l / 7) regime = true; },
  };
  const maxDays = opts.maxDays ?? 240 * 15;
  for (day = 1; day <= maxDays && e.d1 === null; day++) {
    H.day = day;
    // 社会の疲弊（本体の stepC の簡易版：戦争で増え、和平希望は疲弊から）
    for (const iso of [A[0], B[0]]) { const c = g.c[iso]; const w = e.ph === 'frozen' ? 0.3 : e.ph === 'ceasefire' ? 0.5 : 1; if (day % 5 === 0) { c.ft = Math.min(100, c.ft + (e.lv - 2) * w * 0.3); c.pw = Math.min(100, c.ft * 0.8 + c.dis * 0.25); } }
    ledgerDay(g, day, { V, mil, recPg: () => null, gdpConst: (i) => V.get(i)!.gdpUsd }, r);
    if (day % 5 === 0) stepArmedIntl(H, e, ar);
    opts.onDay?.(day, e, ar); // 台帳と進行の判定の後（翌日の台帳はこの状態を使う）
  }
  const t = totals(ar);
  return { days: (ar.a1 ?? day) - ar.a0, out: e.out ?? 'open', lg: ar.ms.some((x) => x[1] === '長期化と認定'), mr: ar.ms.some((x) => x[1].includes('泥沼化')), cease: ar.ms.filter((x) => x[1] === '暫定停戦').length, re: ar.re, fl: ar.fl, frozen: ar.ms.some((x) => x[1].includes('凍結')), dead: t.dead, lossPct: t.gdp ? (t.ow + t.op) / t.gdp * 100 : 0, regime, maxLv, g, e };
}

/** 変更前（v32〜v34）の判定の再現：tk が上がりやすく、交渉→停戦→終結、停戦からの再燃なし、nd を越えると高い確率で終結 */
export function runConflictOld(seed: number, lv: IntlLv, opts: { maxDays?: number; ten?: number } = {}): { days: number; ceasefire: boolean; open: boolean; protract: boolean } {
  const r = new SeededRng(seed * 7919 + 13);
  const md = Math.sqrt(Math.max(1, INTL_DUR[lv][0]) * INTL_DUR[lv][1]);
  let L = lv, nd = Math.round(md * (0.5 + r.next())), tk = 0, ft = 0, ph = 'active', protract = false, med = false, cf = false, pg = 0;
  const ten = opts.ten ?? 0.35;
  for (let day = 5; day <= (opts.maxDays ?? 240 * 15); day += 5) {
    ft = Math.min(100, ft + L * 0.25);
    const pw = Math.min(100, ft * 0.8 + 11);
    tk = Math.max(0, Math.min(100, tk + 0.5 + ft / 50 + (med ? 1.5 : 0) + pw / 60 + (day > nd ? 2 : 0) + (r.next() - 0.45) * 3));
    pg = ph === 'ceasefire' ? pg + 3 + r.next() * 4 : tk * 0.6;
    if (!med && r.next() < 0.06) med = true;
    const P = INTL_ESC[L] * Math.min(1.6, Math.max(0.6, 1 + (ten - 0.35))) * (1 - tk / 130) * (L === 6 ? 0 : 1);
    const hz = L < 7 && ph !== 'ceasefire' ? 1 - Math.pow(1 - Math.min(0.95, P), 5 / md) : 0;
    if (r.next() < hz) { L++; ph = 'spread'; nd = day + Math.round(Math.sqrt(INTL_DUR[L as IntlLv][0] * INTL_DUR[L as IntlLv][1])); tk *= 0.5; continue; }
    if (ph !== 'talks' && ph !== 'ceasefire' && tk > 40) { ph = 'talks'; continue; }
    if (ph === 'talks' && tk > 75 && r.next() < 0.35) { ph = 'ceasefire'; cf = true; continue; }
    if (ph === 'active' && day > nd * 0.7) { ph = 'protract'; protract = true; }
    const endHz = (day >= nd ? 0.3 : 0.02) * (ph === 'ceasefire' ? 3 : 1) * (0.5 + tk / 100);
    if (r.next() < endHz || (ph === 'ceasefire' && pg >= 100)) {
      if (L >= 4 && ph !== 'ceasefire' && r.next() < 0.3) { L--; ph = 'shrink'; nd = day + Math.round(Math.sqrt(INTL_DUR[L as IntlLv][0] * INTL_DUR[L as IntlLv][1])); continue; }
      return { days: day, ceasefire: cf, open: false, protract };
    }
  }
  return { days: opts.maxDays ?? 240 * 15, ceasefire: cf, open: true, protract };
}
