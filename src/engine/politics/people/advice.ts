// 政治家・指導者についてのアドバイザーの材料（v30.1）。ゲーム内のデータだけを読む。状態を変えない・乱数を使わない
// ・人物や考え方を良い／悪いと評価しない。政策の傾きが「どの業種に追い風・向かい風になりやすいか」の向きだけを示す
// ・実在の人物には能力・方針を付けていないので、実在の人物が指導者のときは所属政党と派閥から説明する
import type { SectorId } from '../../types';
import { DIMS, DIM_SECTOR } from '../dims';
import type { PolState } from '../types';
import { ageOf, nameOf, tiltFor } from './sim';
import { execOffice, officeTitle } from './rules';
import { factionName, factionsOf, successors } from './view';

const YEAR = 240;

/** 政策の傾き（いまの政党の基本方針との差）から、影響を受けやすい業種 */
function tiltSectors(t: number[], k = 6): { s: SectorId; dir: number; why: string }[] {
  const out = new Map<SectorId, { dir: number; why: string[] }>();
  DIMS.forEach((d, i) => {
    if (Math.abs(t[i]) < k) return;
    for (const s of DIM_SECTOR[d.k] ?? []) {
      const e = out.get(s) ?? { dir: 0, why: [] };
      e.dir += Math.sign(t[i]); e.why.push(`${d.name}を${t[i] > 0 ? d.plus : d.minus}`);
      out.set(s, e);
    }
  });
  return [...out].filter(([, e]) => e.dir !== 0).map(([s, e]) => ({ s, dir: Math.sign(e.dir), why: e.why.slice(0, 2).join('・') }));
}

export interface LeaderBrief {
  iso: string; id: number; name: string; title: string; kind: 'r' | 'g' | 'u'; years: number; age: number | null; party: string | null; faction: string | null;
  prev: { id: number; name: string; why: string } | null; line: string | null; dims: string[]; sectors: { s: SectorId; dir: number; why: string }[];
  next: { id: number; name: string; party: string; age: number | null }[]; facs: { name: string; w: number; dw: number }[];
}
/** 国の指導者のまとめ（方針・前任との違い・後継の候補・派閥） */
export function leaderBrief(st: PolState, iso: string): LeaderBrief | null {
  const pp = st.pp, pc = st.c[iso];
  if (!pp || !pc) return null;
  const k = execOffice(iso, pc.feat, pc.gov.pres === pc.gov.parties[0]);
  const top = pc.comp === 0 && pp.o[iso]?.sec ? 'sec' : k;
  const of = pp.o[iso]?.[top] ?? pp.o[iso]?.hos;
  if (!of) return null;
  const p = pp.p[of.p];
  if (!p) return null;
  const h = (pp.h[iso] ?? []).filter((x) => x.o === top);
  const prevRec = h.length >= 2 ? h[h.length - 2] : null;
  const prevP = prevRec ? pp.p[prevRec.p] : undefined;
  const t = tiltFor(st, iso) ?? [];
  const dims = DIMS.map((d, i) => [d, t[i] ?? 0] as const).filter(([, v]) => Math.abs(v) >= 6).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 4).map(([d, v]) => `${d.name}を${v > 0 ? d.plus : d.minus}方向`);
  const line = [...pc.ev].reverse().find((e) => e.k === 'line' && e.d >= of.d)?.t ?? null;
  const lead = p.p ?? pc.gov.parties[0];
  return {
    iso, id: p.i, name: nameOf(p), title: officeTitle(iso, top), kind: p.s, years: Math.round((st.last - of.d) / YEAR * 10) / 10,
    age: ageOf(p, st.last) === null ? null : Math.floor(ageOf(p, st.last)!), party: p.p ? st.p[p.p]?.ja ?? null : null, faction: factionName(pp, p),
    prev: prevP && prevRec ? { id: prevP.i, name: nameOf(prevP), why: prevRec.w1 } : null, line, dims, sectors: tiltSectors(t),
    next: successors(st, iso, 3).map((c) => ({ id: c.p.i, name: c.name, party: c.party, age: c.age })),
    facs: lead ? factionsOf(st, lead).slice(0, 4).map((f) => ({ name: f.name, w: f.w, dw: f.dw })) : [],
  };
}

/** 最近の指導者の交代（国を指定しなければ主要国。日数は直近 within 日） */
export function recentLeaderChanges(st: PolState, isos: string[], within = YEAR): { iso: string; id: number; name: string; title: string; d: number; why: string; prev: string | null }[] {
  const pp = st.pp;
  if (!pp) return [];
  const out: { iso: string; id: number; name: string; title: string; d: number; why: string; prev: string | null }[] = [];
  for (const iso of isos) {
    const h = pp.h[iso] ?? [];
    for (let i = 0; i < h.length; i++) {
      const x = h[i];
      if (x.o === 'pl' || x.d0 < st.last - within || x.d0 <= st.start) continue;
      const before = h.slice(0, i).reverse().find((y) => y.o === x.o && y.pt === x.pt);
      out.push({ iso, id: x.p, name: nameOf(pp.p[x.p]), title: officeTitle(iso, x.o), d: x.d0, why: x.w0, prev: before ? nameOf(pp.p[before.p]) : null });
    }
  }
  return out.sort((a, b) => b.d - a.d);
}
