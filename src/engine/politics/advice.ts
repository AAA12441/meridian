// 政治についてのアドバイザーの材料（v30）。ゲーム内のシミュレーションの公開情報だけを読む。状態を変えない・乱数を使わない
// ・特定の政党・考え方を良い／悪いと評価しない。政策の変化が「どの業種に追い風・向かい風になりやすいか」という向きだけを示す
import type { Game } from '../game';
import type { SectorId } from '../types';
import { SECTOR_MAP } from '../data';
import { WORLD } from '../wx/world/registry';
import { isoOf } from '../wx/world/registry';
import { DIMS, DIM_SECTOR, LAW_MAP, vecOf } from './dims';
import { lowerOf, seatsOf } from './coalition';
import { majorityOf } from './seats';
import { alivePartiesOf } from './sim';
import { ctyName, govText, lawName, nextElection, uncLabel } from './view';
import type { PCountry, PolState } from './types';

export function polOf(g: Game): PolState | null { return g.wx?.ready ? g.wx.pol() : null; }

/** 文中の国名（長い名前から） */
export function countryInText(text: string): string | null {
  const n = text.normalize('NFKC');
  const hit = WORLD.filter((d) => d.kind === 's' && n.includes(d.name)).sort((a, b) => b.name.length - a.name.length)[0];
  if (hit) return hit.iso;
  const alias: [RegExp, string][] = [[/(アメリカ|米国)/, 'US'], [/(日本|わが国|国内)/, 'JP'], [/(イギリス|英国)/, 'GB'], [/(中国)/, 'CN'], [/(ドイツ)/, 'DE'], [/(韓国)/, 'KR'], [/(フランス)/, 'FR'], [/(インド)/, 'IN']];
  for (const [re, iso] of alias) if (re.test(n)) return iso;
  return null;
}

/** 政策の分野の差から、影響を受けやすい業種（向き） */
function sectorDiff(a: number[], b: number[], k = 25): { s: SectorId; dir: number; why: string }[] {
  const out = new Map<SectorId, { dir: number; why: string[] }>();
  DIMS.forEach((d, i) => {
    const diff = b[i] - a[i];
    if (Math.abs(diff) < k) return;
    for (const s of DIM_SECTOR[d.k] ?? []) {
      const e = out.get(s) ?? { dir: 0, why: [] };
      e.dir += Math.sign(diff); e.why.push(`${d.name}を${diff > 0 ? d.plus : d.minus}`);
      out.set(s, e);
    }
  });
  return [...out].filter(([, e]) => e.dir !== 0).map(([s, e]) => ({ s, dir: Math.sign(e.dir), why: e.why.slice(0, 2).join('・') }));
}
const avgVec = (st: PolState, ids: string[]) => { const vs = ids.filter((id) => st.p[id]).map((id) => vecOf(st.p[id].p, id)); return vs.length ? vs[0].map((_, i) => vs.reduce((a, v) => a + v[i], 0) / vs.length) : null; };

/** 政権交代が起きた場合に変わりやすい政策と業種（いまの政権と、最大の野党勢力の比較） */
export function changeImpact(st: PolState, iso: string) {
  const pc = st.c[iso];
  if (!pc || pc.comp < 2) return null;
  const gov = avgVec(st, pc.gov.parties);
  const opp = alivePartiesOf(st, iso).filter((p) => !pc.gov.parties.includes(p.id) && !pc.gov.support.includes(p.id)).sort((a, b) => b.sup - a.sup)[0];
  if (!gov || !opp) return null;
  const ov = vecOf(opp.p, opp.id);
  const dims = DIMS.map((d, i) => ({ d, diff: ov[i] - gov[i] })).filter((x) => Math.abs(x.diff) >= 30).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff)).slice(0, 6);
  return { opp, dims: dims.map((x) => `${x.d.name}：${x.diff > 0 ? x.d.plus : x.d.minus}の方向`), sectors: sectorDiff(gov, ov) };
}

/** 連立・政権の不安定さ（0〜100の目安）と理由 */
export function govRisk(st: PolState, iso: string): { score: number; why: string[] } | null {
  const pc = st.c[iso];
  if (!pc || pc.comp < 2) return null;
  const why: string[] = [];
  let s = 10;
  const lo = lowerOf(pc);
  if (lo) {
    const maj = majorityOf(lo.n - lo.vac), own = seatsOf(pc, pc.gov.parties), sup = seatsOf(pc, pc.gov.support);
    if (own < maj) { s += 25; why.push(`与党だけでは過半数に届かない（${own}／過半数${maj}）`); if (own + sup >= maj) { s -= 8; why.push('閣外協力を含めると過半数'); } }
    else if (own - maj < lo.n * 0.03) { s += 10; why.push('過半数をわずかに上回るだけ'); }
  }
  if (pc.gov.parties.length >= 3) { s += 10; why.push(`${pc.gov.parties.length}党の連立`); }
  if (pc.gov.parties.length >= 2) {
    const L = st.p[pc.gov.parties[0]];
    const far = pc.gov.parties.slice(1).map((id) => st.p[id]).filter((p) => p && L && Math.hypot(...p.p.map((x, i) => x - L.p[i])) > 1.6);
    if (far.length) { s += 12; why.push('連立の中に政策の離れた政党がある'); }
  }
  if (pc.appr < 30) { s += 15; why.push(`政権支持率が低い（${pc.appr.toFixed(0)}%）`); }
  if (pc.talks) { s += 20; why.push('連立交渉中'); }
  const nx = nextElection(pc);
  if (nx && nx.d - st.last <= 120) { s += 8; why.push('選挙が近い'); }
  return { score: Math.max(0, Math.min(100, s)), why };
}

/** 審議中・施行待ちの法案と業種 */
export function pendingLaws(st: PolState, iso?: string) {
  return st.laws.filter((l) => (!iso || l.iso === iso) && (l.st === 'prop' || l.st === 'debate' || l.st === 'vote' || l.st === 'passed')).sort((a, b) => a.dv - b.dv).map((l) => {
    const def = LAW_MAP[l.k];
    return { l, name: lawName(l), iso: l.iso, sectors: (DIM_SECTOR[def.dim] ?? []).map((s) => ({ s, dir: def.dir })) };
  });
}

/** 保有銘柄・自分の会社が関係する国の政治のリスク（近い選挙・不確実性・法案） */
export function exposure(g: Game) {
  const st = polOf(g);
  if (!st) return [];
  const w = new Map<string, { value: number; sectors: Set<SectorId>; names: string[] }>();
  for (const [cid, h] of Object.entries(g.s.holdings ?? {})) {
    const c = g.s.companies.find((x) => x.id === cid);
    if (!c || !h || !(h as { shares: number }).shares) continue;
    const iso = c.iso ?? (c.cty ? isoOf(c.cty) : 'JP');
    const e = w.get(iso) ?? { value: 0, sectors: new Set(), names: [] };
    e.value += (h as { shares: number }).shares * c.price; e.sectors.add(c.sector); if (e.names.length < 3) e.names.push(c.name);
    w.set(iso, e);
  }
  for (const f of g.firm?.active() ?? []) for (const seg of f.segs) if (seg.cty) {
    const iso = isoOf(seg.cty);
    const e = w.get(iso) ?? { value: 0, sectors: new Set(), names: [] };
    if (!e.names.includes(f.name)) e.names.push(`${f.name}（自社）`);
    w.set(iso, e);
  }
  return [...w].map(([iso, e]) => {
    const pc = st.c[iso];
    const nx = pc ? nextElection(pc) : null;
    const laws = pendingLaws(st, iso).filter((x) => x.sectors.some((s) => e.sectors.has(s.s)));
    return { iso, name: ctyName(iso), value: e.value, names: e.names, unc: pc?.unc ?? 0, uncL: uncLabel(pc?.unc ?? 0), next: nx, laws, gov: pc ? govText(pc, st.p) : '' };
  }).sort((a, b) => b.value - a.value);
}

/** いまの政権が進めやすい政策の方向（政権の方針と、いま実施されている政策の差）と業種 */
export function govAgenda(st: PolState, iso: string) {
  const pc = st.c[iso];
  if (!pc) return null;
  const gv = avgVec(st, pc.gov.parties);
  if (!gv) return null;
  return { sectors: sectorDiff(pc.pol, gv, 30), dims: DIMS.map((d, i) => ({ d, diff: gv[i] - pc.pol[i] })).filter((x) => Math.abs(x.diff) >= 30).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff)).slice(0, 5).map((x) => `${x.d.name}を${x.diff > 0 ? x.d.plus : x.d.minus}`) };
}

export const sectorName = (s: SectorId) => SECTOR_MAP[s]?.name ?? s;
export type { PCountry };
