// 戦争（v42）の試験用の環境：世界経済を回さずに、199か国の簡易な表示値と世界情勢の状態で戦争の処理を直接動かす。
import { SeededRng } from '../src/engine/rng';
import { WORLD } from '../src/engine/wx/world/registry';
import { DEFAULT_GEO_SETTINGS } from '../src/engine/wx/geopolitics/data';
import { newGeo } from '../src/engine/wx/geopolitics/sim';
import { openArm, ledgerDay } from '../src/engine/wx/geopolitics/armed';
import { newMil } from '../src/engine/wx/geopolitics/military/mil';
import { newWarState, type WarHost } from '../src/engine/wx/geopolitics/war/sim';
import type { GeoC, GeoState, GeoView, IntlEv, IntlLv } from '../src/engine/wx/geopolitics/types';
import { view } from './conflict_harness';

export const C0 = (): GeoC => ({ st: 55, dis: 45, pt: [30, 30, 30, 30, 30, 30, 30, 30], tr: 50, dv: 30, co: 40, is: 0, cr: 60, fs: 50, td: 30, im: 30, rd: 10, en: 20, lc: 30, jb: 30, ec: 30, iq: 30, ac: 0, ft: 0, pw: 40, rc: -1, gx: 0, gm: 0, ld: 0, cd: 0 });
export const worldViews = (): GeoView[] => WORLD.map((d) => view(d.iso, d.gdpUsd, d.pop, { name: d.name, region: d.region, kind: d.kind, res: d.res, inds: d.inds }));

export interface Env { g: GeoState; h: WarHost; V: Map<string, GeoView>; news: string[]; logs: string[]; shocks: [string, number][]; appr: Record<string, number>; setDay(d: number): void }
export function env(seed = 1): Env {
  const V = new Map(worldViews().map((v) => [v.iso, v]));
  const g = newGeo(seed, 0);
  for (const iso of V.keys()) g.c[iso] = C0();
  g.mil = newMil(seed, 0, [...V.values()]);
  g.war = newWarState(seed);
  const news: string[] = [], logs: string[] = [], shocks: [string, number][] = [];
  const appr: Record<string, number> = {};
  const h: WarHost = {
    day: 0, g, ws: g.war, r: new SeededRng(seed * 31 + 7), V, mil: g.mil, comp: () => 2, set: { ...DEFAULT_GEO_SETTINGS }, ten: 0.35,
    name: (i) => i,
    log: (_e, t) => { logs.push(t); },
    news: (_e, t) => { news.push(t); },
    shock: (iso, s) => { shocks.push([iso, s]); },
    approve: (iso, d) => { appr[iso] = (appr[iso] ?? 45) + d; },
    appr: (iso) => appr[iso] ?? 45,
    partners: () => [],
    reExpose: () => {},
    addParty: () => {},
  };
  return { g, h, V, news, logs, shocks, appr, setDay: (d) => { h.day = d; } };
}
export function intl(g: GeoState, id: number, a: string, b: string, lv: IntlLv, cause = '領有権をめぐる対立'): IntlEv {
  const e: IntlEv = {
    id, t: 'i', nm: `${a}・${b}`, cause, lv, mx: lv, a: [a], b: [b], rel: [], reg: [], d0: 0, d1: null, nd: 600, ph: 'active', out: null, sc: 0, sT: 'b', tk: 0, med: null,
    ft: 0, pg: 0, bd: {}, ex: { [a]: 1, [b]: 1 }, k0: {}, dd: {}, pri: 0, chk: 0, g0: {}, sh: 0, ps: 0, paid: 0, log: [],
  };
  g.ev.push(e);
  g.nid = Math.max(g.nid, id + 1);
  return e;
}
export { openArm, ledgerDay };
