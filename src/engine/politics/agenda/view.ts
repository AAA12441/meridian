// 公約・連立合意・施策の画面用の読み取り（v41）。状態を変えない・乱数を使わない
import type { CountryView } from '../../wx/world/lite';
import { LAW_MAP } from '../dims';
import type { Law, PCountry, PolState } from '../types';
import { AX8, FUND_NAME, ISSUE_NAME, POLICY_MAP, TOOL_NAME, type Issue } from './catalog';
import { LEAD_MODE, MODE_TXT, ctyOf, deliveredFrac, fmtVal, idxOf, lvlNow } from './sim';
import { groupLean } from './voters';
import { instX } from './inst';
import type { Deal, DealItem, MStage, Measure, Pledge } from './types';

const YEAR = 240;
export const M_STAGE: Record<MStage, string> = {
  none: '実施されず', talk: '協議中', agreed: '合意・予算待ち', bill: '審議中', passed: '成立・施行待ち', partial: '一部を実施', done: '実施中', failed: '否決', withdrawn: '撤回', lapsed: '期間が終了',
};
export const M_TONE: Record<MStage, '' | 'up' | 'down' | 'warn'> = { none: 'down', talk: '', agreed: '', bill: '', passed: 'up', partial: 'warn', done: 'up', failed: 'down', withdrawn: 'down', lapsed: '' };
export { ISSUE_NAME, FUND_NAME, TOOL_NAME, LEAD_MODE };

/** 公約を出した選挙（最新・その前）。キーと日付 */
export function electionKeys(st: PolState, iso: string): { e: string; d: number }[] {
  const ag = st.ag;
  if (!ag) return [];
  const s = new Map<string, number>();
  for (const x of idxOf(ag).pl.get(iso) ?? []) s.set(x.e, +x.e.split(':')[2]);
  return [...s].map(([e, d]) => ({ e, d })).sort((a, b) => b.d - a.d);
}

export interface CompareCell { pl: Pledge; name: string; val: string; fund: string; cred: number; cost: number; tool: string; first: string; gen: boolean }
/** 公約比較：争点ごとに政党の公約を並べる */
export function compareOf(st: PolState, iso: string, e?: string): { e: string | null; d: number | null; issues: Issue[]; parties: { id: string; rows: CompareCell[] }[] } {
  const ag = st.ag;
  const ks = electionKeys(st, iso);
  const key = e ?? ks[0]?.e ?? null;
  if (!ag || !key) return { e: null, d: null, issues: [], parties: [] };
  const pls = (idxOf(ag).pl.get(iso) ?? []).filter((x) => x.e === key);
  const issues = [...new Set(pls.map((x) => POLICY_MAP[x.pk]?.issue).filter(Boolean))] as Issue[];
  const by = new Map<string, CompareCell[]>();
  for (const x of pls) {
    const def = POLICY_MAP[x.pk];
    if (!def) continue;
    const a = by.get(x.party) ?? [];
    a.push({ pl: x, name: def.name, val: fmtVal(x), fund: FUND_NAME[x.fund], cred: x.cred, cost: x.cost, tool: TOOL_NAME[def.tool], first: def.first, gen: x.src === 'gen' });
    by.set(x.party, a);
  }
  const parties = [...by].map(([id, rows]) => ({ id, rows: rows.sort((a, b) => a.pl.prio - b.pl.prio) })).sort((a, b) => (st.p[b.id]?.sup ?? 0) - (st.p[a.id]?.sup ?? 0));
  return { e: key, d: +key.split(':')[2], issues, parties };
}

export interface TrackRow {
  pl: Pledge; name: string; party: string;
  item: DealItem | null; deal: Deal | null; mode: string;
  m: Measure | null; law: Law | null; stage: string; tone: string;
  promised: string; agreed: string | null; done: string | null; budget: string | null; result: number; summary: string;
}
/** 公約追跡：公約 → 合意 → 採決 → 予算 → 施行 → 結果 */
export function trackOf(st: PolState, iso: string): TrackRow[] {
  const ag = st.ag;
  if (!ag) return [];
  const I = idxOf(ag);
  const ms = I.ms.get(iso) ?? [];
  const deals = ag.deals.filter((d) => d.iso === iso);
  const pls = (I.pl.get(iso) ?? []).filter((x) => deals.some((d) => d.items.some((it) => it.pl === x.id)) || ms.some((m) => m.pl === x.id));
  const laws = new Map(st.laws.filter((l) => l.iso === iso).map((l) => [l.id, l]));
  const out: TrackRow[] = [];
  for (const pl of pls.sort((a, b) => b.d - a.d || a.prio - b.prio)) {
    const def = POLICY_MAP[pl.pk];
    if (!def) continue;
    const deal = deals.find((d) => d.items.some((it) => it.pl === pl.id)) ?? null;
    const item = deal?.items.find((it) => it.pl === pl.id) ?? null;
    const m = ms.filter((x) => x.pl === pl.id).sort((a, b) => b.id - a.id)[0] ?? null;
    const law = m?.law ? laws.get(m.law) ?? null : null;
    const unit = def.unit.replace(/（.*）/, '');
    const promised = fmtVal(pl);
    const agreed = item ? (item.mode === 'drop' ? '除外' : fmtVal(item)) : null;
    const doneV = m && (m.st === 'done' || m.st === 'partial' || m.st === 'lapsed') ? fmtVal({ pk: pl.pk, val: m.done ?? m.val, dur: m.dur }) : null;
    const res = deliveredFrac(ag, pl);
    const parts = [`公約${+pl.val.toFixed(2)}${unit}`];
    if (item) parts.push(item.mode === 'drop' ? '合意で除外' : `合意${+item.val.toFixed(2)}${unit}`);
    if (doneV) parts.push(`実施${+(m!.done ?? m!.val).toFixed(2)}${unit}`);
    out.push({
      pl, name: def.name, party: pl.party, item, deal, mode: item ? MODE_TXT[item.mode] : '連立合意の前',
      m, law, stage: m ? M_STAGE[m.st] : item?.mode === 'drop' ? '合意で除外' : '施策になっていない', tone: m ? M_TONE[m.st] : 'down',
      promised, agreed, done: doneV, budget: m?.got !== undefined ? `${Math.round(m.got * 100)}%` : null, result: res, summary: parts.join('／'),
    });
  }
  return out;
}

/** 前政権・前指導部の施策の見直し・新しい指導部の施策 */
export function otherMeasures(st: PolState, iso: string): Measure[] {
  const ag = st.ag;
  if (!ag) return [];
  return (idxOf(ag).ms.get(iso) ?? []).filter((m) => m.src !== 'deal').sort((a, b) => b.d0 - a.d0).slice(0, 12);
}
export function measureName(m: Measure): string {
  if (m.src === 'repeal' || m.src === 'review') return `見直し：${LAW_MAP[m.pk]?.name ?? POLICY_MAP[m.pk]?.name ?? m.pk}`;
  return POLICY_MAP[m.pk]?.name ?? LAW_MAP[m.pk]?.name ?? m.pk;
}

/** 家計の実績と内訳・財政の帳簿・制度の水準 */
export function householdOf(st: PolState, iso: string) {
  const ag = st.ag;
  if (!ag || !ag.c[iso]) return null;
  const c = ctyOf(ag, iso);
  const real = ((c.W / c.W0) / (c.P / c.P0) - 1) * 100;
  const levels = Object.values(POLICY_MAP).filter((d) => d.lvl && c.lv[d.lvl]).map((d) => ({ name: d.name.replace(/の(軽減|引き下げ|強化|引き上げ|導入・引き上げ)$/, ''), base: c.lv[d.lvl!].base, now: lvlNow(c, d), unit: d.unit.replace(/（.*）/, '') }));
  const tot = Math.abs(c.dw) + Math.abs(c.dp) + Math.abs(c.dc) || 1;
  return {
    priceUp: +((c.P / c.P0 - 1) * 100).toFixed(1), incomeUp: +((c.W / c.W0 - 1) * 100).toFixed(1), real: +real.toFixed(1), hh: c.hh, since: c.g0,
    split: { world: Math.round(Math.abs(c.dw) / tot * 100), prev: Math.round(Math.abs(c.dp) / tot * 100), cur: Math.round(Math.abs(c.dc) / tot * 100) },
    fis: c.fis, levels, bud: c.bud ?? null, evl: c.evl ?? null,
  };
}

/** 有権者の集団（画面用。調査の値ではない） */
export function votersOf(st: PolState, pc: PCountry, v: CountryView | undefined) {
  const ag = st.ag;
  if (!ag || !ag.c[pc.iso]) return [];
  const ps = Object.values(st.p).filter((p) => p.iso === pc.iso && p.alive && p.sup >= 1).sort((a, b) => b.sup - a.sup).slice(0, 8);
  return groupLean(st, ag, pc, ps, v);
}

/** 指導部（一党制など）：変更・引き継いだ分野・転換した分野・次の決定機関と予定日 */
export function leaderOf(st: PolState, iso: string) {
  const L = st.ag?.c[iso]?.lead;
  if (!L) return null;
  return {
    mode: LEAD_MODE[L.mode], since: L.d, acting: !!L.ac,
    kept: L.kept.map((i) => AX8[i].name),
    changed: L.changed.map((i) => ({ name: AX8[i].name, dir: L.v[i] > L.prev[i] ? AX8[i].plus : AX8[i].minus })),
    axes: AX8.map((a, i) => ({ name: a.name, v: L.v[i], prev: L.prev[i], plus: a.plus, minus: a.minus })),
    steps: L.steps.map((s) => ({ k: { speech: '演説・方針の表明', staff: '人事', plan: '計画の改定', budget: '予算', local: '地方での実施' }[s.k], d: s.d, done: s.done })),
    next: L.next,
  };
}

export interface CalItem { d: number; iso: string; kind: 'election' | 'pledge' | 'congress' | 'enact' | 'expire' | 'budget'; t: string }
/** 世界政治カレンダー：選挙・公約の発表・党大会・施行・失効・予算 */
export function calendarOf(st: PolState, day: number, isos: string[], horizon = YEAR): CalItem[] {
  const out: CalItem[] = [];
  const set = new Set(isos);
  for (const iso of isos) {
    const pc = st.c[iso];
    if (!pc) continue;
    for (const ch of pc.ch) if (ch.next !== null && ch.next > day && ch.next - day <= horizon) {
      out.push({ d: ch.next, iso, kind: 'election', t: `${ch.name}の選挙` });
      if (pc.comp === 2 && ch.k === 'lo' && ch.next - 120 > day) out.push({ d: ch.next - 120, iso, kind: 'pledge', t: '各党の公約の発表（予定）' });
    }
    if (pc.pres?.next && pc.pres.next > day && pc.pres.next - day <= horizon) out.push({ d: pc.pres.next, iso, kind: 'election', t: '大統領選挙' });
    if (pc.congress && pc.congress > day && pc.congress - day <= horizon) out.push({ d: pc.congress, iso, kind: 'congress', t: '党大会・中央の会議（指導部の人事と方針）' });
    if (pc.comp >= 1 && pc.gov.parties.length) {
      const y = Math.floor((day - st.start) / YEAR);
      const bd = st.start + y * YEAR + 9 * 20;
      const nb = bd > day ? bd : bd + YEAR;
      if (nb - day <= horizon && instX(pc).bud) out.push({ d: nb, iso, kind: 'budget', t: '予算の審議' });
    }
  }
  for (const l of st.laws) {
    if (!set.has(l.iso) || !l.m) continue;
    const name = POLICY_MAP[l.k]?.name ?? LAW_MAP[l.k]?.name ?? l.k;
    if (l.st === 'passed' && l.de > day && l.de - day <= horizon) out.push({ d: l.de, iso: l.iso, kind: 'enact', t: `施行：${name}` });
    if (l.st === 'active' && l.du > day && l.du - day <= horizon && l.du - l.de < 15 * YEAR) out.push({ d: l.du, iso: l.iso, kind: 'expire', t: `期限：${name}` });
  }
  return out.sort((a, b) => a.d - b.d);
}

/** 制度の資料（国の画面の注記） */
export function instNote(pc: PCountry) {
  const X = instX(pc);
  return { est: X.est, omit: X.omit, src: X.src, cbIndep: X.cb >= 0.6 };
}
