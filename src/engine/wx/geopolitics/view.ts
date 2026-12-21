// 世界情勢（v32）の読み取り（画面・アドバイザー・ライバル・判断カード用）。状態を変えない。内部の乱数・予定の終わりの日は返さない。
import type { CountryView } from '../world/lite';
import type { PolState } from '../../politics/types';
import { DOM_NAME, INTL_NAME, disLabel, tensionLabel } from './data';
import { relOf } from './diplomacy';
import type { DomEv, GeoState, GeoView, IntlEv } from './types';

const RATING_N = (x: number) => x;
/** 世界経済の国の一覧を世界情勢の形へ */
export function geoViews(vs: CountryView[]): GeoView[] {
  return vs.map((v) => ({
    iso: v.iso, name: v.def.name, region: v.def.region, kind: v.def.kind, gdpUsd: v.gdpUsd, gdpPc: v.gdpPc, growth: v.growth, pot: Math.max(0, Math.min(7, v.def.growth)),
    infl: v.infl, unemp: v.unemp, unemp0: v.def.unemp, rate: v.rate, debt: v.debt, deficit: v.deficit, expPct: v.def.expPct, res: v.def.res, inds: v.def.inds,
    stab: v.stab, rating: RATING_N(v.rating), phase: v.phase, stk: v.stk, detail: !!v.detail, pop: v.pop, pop0: v.raw?.[0], gdp0: v.raw?.[1],
  }));
}

export const isActive = (e: DomEv | IntlEv) => e.d1 === null || e.ph === 'easing';
export function activeEvents(g: GeoState | undefined) { return (g?.ev ?? []).filter((e) => e.d1 === null); }
export function eventsOf(g: GeoState | undefined, iso: string) {
  return (g?.ev ?? []).filter((e) => (e.t === 'd' ? e.iso === iso : e.a.includes(iso) || e.b.includes(iso) || e.rel.includes(iso)));
}
export function evTitle(e: DomEv | IntlEv, name: (iso: string) => string): string {
  return e.t === 'd' ? `${name(e.iso)}の${DOM_NAME[e.lv]}` : e.nm;
}
export function lvName(e: DomEv | IntlEv) { return e.t === 'd' ? DOM_NAME[e.lv] : INTL_NAME[e.lv]; }

/** 世界情勢のまとめ（トップ画面） */
export function summary(g: GeoState | undefined, tension: number) {
  const act = activeEvents(g);
  const dom = act.filter((e): e is DomEv => e.t === 'd');
  const intl = act.filter((e): e is IntlEv => e.t === 'i');
  const sanc = (g?.ev ?? []).filter((e): e is IntlEv => e.t === 'i' && e.sc > 0 && isActive(e));
  return {
    tension: Math.round(tension * 100), tensionLabel: tensionLabel(tension * 100),
    demo: dom.filter((e) => e.lv <= 2).length, strike: dom.filter((e) => e.lv === 3).length, unrest: dom.filter((e) => e.lv >= 4 && e.lv <= 5).length, civil: dom.filter((e) => e.lv === 6).length,
    diplo: intl.filter((e) => e.lv === 1).length, sanc: sanc.length, small: intl.filter((e) => e.lv === 3).length, regional: intl.filter((e) => e.lv === 4).length,
    war: intl.filter((e) => e.lv === 5).length, multi: intl.filter((e) => e.lv === 6).length, world: intl.filter((e) => e.lv === 7).length,
    rec: g?.rec.length ?? 0,
  };
}

/** 国の世界情勢の要約（地図・国の詳細） */
export function countryGeo(g: GeoState | undefined, pol: PolState | undefined, iso: string) {
  const c = g?.c[iso];
  if (!c) return null;
  const pc = pol?.c[iso];
  const evs = eventsOf(g, iso);
  const sanc = evs.filter((e): e is IntlEv => e.t === 'i' && e.sc > 0 && isActive(e) && (e.sT === 'a' ? e.a : e.b).includes(iso)).reduce((a, e) => Math.max(a, e.sc), 0);
  const war = evs.filter((e) => isActive(e) && ((e.t === 'i' && e.lv >= 3 && (e.a.includes(iso) || e.b.includes(iso))) || (e.t === 'd' && e.lv === 6))).length > 0;
  const rec = g?.rec.find((x) => x.iso === iso);
  return { c, appr: pc?.appr ?? null, mood: pc?.mood ?? null, unc: pc ? Math.round(pc.unc * 100) : null, disLabel: disLabel(c.dis), sanc, war, rec, evs };
}

/** 状態の分類（地図の色・アイコン・文字） */
export type GeoTag = 'stable' | 'tense' | 'unrest' | 'crisis' | 'intl' | 'war' | 'rec';
export function tagOf(g: GeoState | undefined, iso: string): GeoTag {
  const c = g?.c[iso];
  if (!c) return 'stable';
  let war = false, intl = false, dom = 0;
  for (const e of g!.ev) {
    if (e.d1 !== null) continue;
    if (e.t === 'd' && e.iso === iso) dom = Math.max(dom, e.lv);
    if (e.t === 'i' && (e.a.includes(iso) || e.b.includes(iso))) { if (e.lv >= 5) war = true; else if (e.lv >= 3) intl = true; }
  }
  if (war || dom === 6) return 'war';
  if (intl) return 'intl';
  if (dom >= 5 || c.dis >= 85) return 'crisis';
  if (dom >= 3 || c.dis >= 55) return 'unrest';
  if (g!.rec.some((x) => x.iso === iso)) return 'rec';
  if (dom >= 1 || c.dis >= 40) return 'tense';
  return 'stable';
}
export const TAG_INFO: Record<GeoTag, { label: string; icon: string; color: string }> = {
  stable: { label: '安定', icon: '●', color: 'var(--geo-stable)' },
  tense: { label: '不満の蓄積', icon: '▲', color: 'var(--geo-tense)' },
  unrest: { label: '社会不安', icon: '◆', color: 'var(--geo-unrest)' },
  crisis: { label: '政治危機', icon: '✖', color: 'var(--geo-crisis)' },
  intl: { label: '深刻な国際危機', icon: '⚑', color: 'var(--geo-intl)' },
  war: { label: '戦争状態', icon: '✦', color: 'var(--geo-war)' },
  rec: { label: '復興中', icon: '↻', color: 'var(--geo-rec)' },
};

export function relBetween(g: GeoState, pol: PolState | undefined, a: string, b: string) {
  return relOf(g, a, b, (iso) => pol?.c[iso]?.comp ?? 1);
}
