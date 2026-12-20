// 政党・公約・選挙と経済（v41）：公約の発表 → 選挙 → 連立合意 → 予算 → 法案 → 施行 → 効果 → 評価 → 改廃
// ・既存の政治（politics/sim.ts）の選挙・組閣・法案・予算・党大会の流れに、フック（agOn*）で状態を足すだけ。別の政治エンジンは作らない。
// ・乱数は ag.rs（withR の中だけ）。政治・世界経済・メインの乱数列は使わない。予測・表示用の計算（voters.ts・view.ts）は乱数を使わない。
// ・効果は日々の受け皿（acc）と追加の国の効果（st.fx）に足す（状態に直接積み上げない）。上限つき。
// ・中央銀行の政策金利は政府の表明だけでは動かない（独立性の高い国）。
import { SeededRng, gauss } from '../../rng';
import type { CountryView } from '../../wx/world/lite';
import { WORLD_MAP, detailOf } from '../../wx/world/registry';
import type { SectorId } from '../../types';
import { DIM_IDX, LAW_MAP, vecOf, type LawDef } from '../dims';
import type { Law, Party, PCountry, PolState } from '../types';
import { regimeOf } from '../people/rules';
import { tiltFor } from '../people/sim';
import { alivePartiesOf } from '../sim';
import { AX8, POLICIES, POLICY_MAP, isContract, repealDefFor, type PolicyDef } from './catalog';
import { instX } from './inst';
import { partyShift, salienceOf, turnoutOf } from './voters';
import type { AgState, CtyAg, Deal, DealItem, DealMode, Fund, LeaderPlan, Measure, Pledge } from './types';
import type { PolHost } from '../sim';

const MONTH = 20, YEAR = 240;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const r2 = (x: number) => Math.round(x * 100) / 100;
const r3 = (x: number) => Math.round(x * 1000) / 1000;
const hashDay = (iso: string) => iso.charCodeAt(0) * 3 + iso.charCodeAt(1);
const ctyName = (iso: string) => WORLD_MAP[iso]?.name ?? iso;
/** 施行中の制度の水準の向き（施策の値1あたり。税率を下げる施策は −） */
const LSIGN: Record<string, number> = { P01: -1, P03: -1, P05: 1, P07: -1, P10: 1, P12: -1, P18: 1, P22: 1, P26: 1, P27: -1 };
/** 制度の水準の範囲（ゲームの設定。施策を重ねても範囲の外には出ない） */
export const LVL_RANGE: Record<string, [number, number]> = { foodVat: [0, 25], corpTax: [10, 40], capTax: [5, 45], socIns: [5, 30], pensionAge: [60, 70], copay: [0, 50], carbon: [0, 150], tariff: [0, 40], bankCap: [8, 20], dti: [20, 60] };
/** 水準がすでに範囲の端にあり、この向きの施策の余地がない */
function lvlFull(c: CtyAg, def: PolicyDef): boolean {
  if (!def.lvl) return false;
  const R = LVL_RANGE[def.lvl];
  if (!R) return false;
  const now = lvlNow(c, def), sg = LSIGN[def.id] ?? def.dir;
  return sg > 0 ? now + def.val[0] > R[1] : now - def.val[0] < R[0];
}

// ========================= 状態 =========================
export function newAg(seed: number, day: number): AgState {
  return { v: 1, rs: [seed * 7919 + 17, 0x2b7e1516, 0x28aed2a6, 0x3c6ef372 ^ seed], nid: 1, since: day, last: day - 1, pl: [], deals: [], ms: [], c: {}, rec: {}, wInf: 2.5 };
}
/** 旧セーブ：足りない状態を足すだけ（2回目以降は何もしない。過去の公約は作らない） */
export function ensureAg(st: PolState, seed: number, day: number): AgState {
  if (!st.ag) st.ag = newAg(seed, day);
  const ag = st.ag;
  ag.pl ??= []; ag.deals ??= []; ag.ms ??= []; ag.c ??= {}; ag.rec ??= {}; ag.wInf ??= 2.5;
  return ag;
}
export function ctyOf(ag: AgState, iso: string): CtyAg {
  return (ag.c[iso] ??= { P: 100, W: 100, P0: 100, W0: 100, g0: ag.last, dw: 0, dp: 0, dc: 0, hh: 0, sal: {}, ex: {}, lv: {}, fis: { cost: 0, debt: 0, fee: 0, asset: 0, tax: 0, cut: 0 } });
}
/** 国ごとの索引（配列が同じで件数も同じ間は使い回す。追加は push、削除は配列の作り直しなので、これで変化を見落とさない） */
const IDX = new WeakMap<AgState, { a: Pledge[]; b: Measure[]; na: number; nb: number; pl: Map<string, Pledge[]>; ms: Map<string, Measure[]> }>();
export function idxOf(ag: AgState): { pl: Map<string, Pledge[]>; ms: Map<string, Measure[]> } {
  const hit = IDX.get(ag);
  if (hit && hit.a === ag.pl && hit.b === ag.ms && hit.na === ag.pl.length && hit.nb === ag.ms.length) return hit;
  const pl = new Map<string, Pledge[]>(), ms = new Map<string, Measure[]>();
  for (const x of ag.pl) { const a = pl.get(x.iso); if (a) a.push(x); else pl.set(x.iso, [x]); }
  for (const x of ag.ms) { const a = ms.get(x.iso); if (a) a.push(x); else ms.set(x.iso, [x]); }
  const out = { a: ag.pl, b: ag.ms, na: ag.pl.length, nb: ag.ms.length, pl, ms };
  IDX.set(ag, out);
  return out;
}
// 法律の id → 法律（配列が同じで件数も同じ間は使い回す）
// 整理は古いものを途中から取り除き、追加は末尾に足すので、件数と末尾の id が同じなら中身も同じ
const LMC = new WeakMap<Law[], { n: number; last: number; m: Map<number, Law> }>();
const lawMap = (st: PolState): Map<number, Law> => {
  const n = st.laws.length, last = n ? st.laws[n - 1].id : -1;
  const hit = LMC.get(st.laws);
  if (hit && hit.n === n && hit.last === last) return hit.m;
  const m = new Map(st.laws.map((l) => [l.id, l]));
  LMC.set(st.laws, { n, last, m });
  return m;
};
function withR<T>(ag: AgState, f: (r: SeededRng) => T): T {
  const r = new SeededRng(ag.rs);
  try { return f(r); } finally { ag.rs = r.s; }
}
function mlog(m: Measure, d: number, t: string) { m.ev.push([d, t]); if (m.ev.length > EVMAX) m.ev.splice(1, 1); }
let EVMAX = 10;
const isTop = (st: PolState, iso: string) => { const i = st.top.indexOf(iso); return i >= 0 && i < 15; };
const comp2 = (pc: PCountry) => pc.comp >= 1;
/** 1つの政策の政党の向き（−1〜1） */
export function prefOf(p: Party, def: { dim: string; dir: number }): number { return vecOf(p.p, p.id)[DIM_IDX[def.dim as keyof typeof DIM_IDX]] * def.dir / 100; }
function govPref(st: PolState, ids: string[], def: { dim: string; dir: number }): number {
  const ps = ids.map((id) => st.p[id]).filter(Boolean);
  if (!ps.length) return 0;
  return ps.reduce((a, p) => a + prefOf(p, def), 0) / ps.length;
}
const sizeOf = (def: PolicyDef, val: number) => clamp(val / def.val[1], 0.1, 1.6);
const roundTo = (x: number, step: number) => Math.round(x / step) * step;

// ========================= 1日の処理 =========================
/** 世界の物価（中央値）：外部要因の目安 */
function worldInf(vs: CountryView[]): number {
  const xs = vs.map((v) => v.infl).filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  return xs.length ? xs[Math.floor(xs.length / 2)] : 2.5;
}

export function agDay(st: PolState, day: number, h: PolHost, V: () => Map<string, CountryView>): void {
  const ag = st.ag;
  if (!ag || day <= ag.last) return;
  ag.last = day;
  const rel = day - st.start;
  if (rel % WEEKN === 0) ag.wInf = r2(worldInf([...V().values()]));
  withR(ag, (r) => {
    for (const iso of Object.keys(st.c)) {
      const pc = st.c[iso];
      const k = (day + hashDay(iso)) % MONTH;
      if (k % WEEKN === 1 && comp2(pc)) weeklyCty(st, ag, pc, day, V().get(iso), h);
      if (k % WEEKN === 2 && pc.comp === 2) upcoming(st, ag, pc, day, r, h, V);
      if (k === 3) bills(st, ag, pc, day, r, h);
      if (k === 7) leaderTick(st, ag, pc, day, r, h, V().get(iso));
    }
    accrue(st, ag, day);
    if (rel % MONTH === 11) prune(st, ag, day);
  });
}
const WEEKN = 5;
const TRANSFER = new Set(['P02', 'P06', 'P07', 'P09', 'P01']);

/** 週次：家計の実績（価格水準・名目所得）・内訳・争点の重み */
function weeklyCty(st: PolState, ag: AgState, pc: PCountry, day: number, v: CountryView | undefined, h: PolHost) {
  if (!v) return;
  const c = ctyOf(ag, pc.iso);
  const dt = WEEKN / YEAR;
  const infl = clamp(v.infl, -10, 60);
  // 世界の要因（資源・輸入物価）と国内の要因。前政権からの引継ぎは発足から1年で薄れる
  const world = clamp(ag.wInf * 0.6, 0, Math.max(0, infl));
  const dom = infl - world;
  const inherit = clamp(1 - (day - pc.gov.since) / YEAR, 0, 1);
  c.dw = r3(c.dw + world * dt); c.dp = r3(c.dp + dom * inherit * dt); c.dc = r3(c.dc + dom * (1 - inherit) * dt);
  c.P = r3(c.P * Math.exp(infl / 100 * dt));
  // 名目所得：賃金は物価に遅れて追いつく。給付・減税・保険料の軽減は手取りを押し上げる
  let tr = 0;
  for (const m of idxOf(ag).ms.get(pc.iso) ?? []) if ((m.st === 'done' || m.st === 'partial') && TRANSFER.has(m.pk)) tr += Math.abs(POLICY_MAP[m.pk].cost) * sizeOf(POLICY_MAP[m.pk], m.done ?? m.val) * 0.8;
  const wg = clamp(infl * 0.75 + clamp(v.growth, -3, 8) * 0.5 + 0.5, -5, 30) + tr;
  c.W = r3(c.W * Math.exp(wg / 100 * dt));
  // 実質所得は「ふつうの伸び」（潜在成長の半分＋0.5%/年）と比べて評価する（景気が平常なら評価は0の近く）
  const yrs = Math.max(0, day - c.g0) / YEAR;
  const norm = (Math.pow(1 + (clamp(v.def.pot ?? 2, 0, 6) * 0.5 + 0.5) / 100, yrs) - 1) * 100;
  const real = ((c.W / c.W0) / (c.P / c.P0) - 1) * 100 - norm;
  const unGap = Math.max(0, v.unemp - v.def.unemp);
  // 有権者は世界の要因・前政権からの引継ぎを一部だけ割り引く（全部は割り引かない）
  const forgive = (c.dw * 0.35 + c.dp * 0.2);
  c.hh = r2(clamp(real * 0.9 - unGap * 0.8 + forgive, -10, 10));
  pc.ah = r2(c.hh * 0.6);
  const sal = salienceOf(v, h.tension(), c.hh);
  c.sal = Object.fromEntries(Object.entries(sal).map(([k, x]) => [k, r2(x)]));
}

/** 政権の発足：家計の評価の起点を置き直す */
function resetBase(c: CtyAg, day: number) { c.P0 = c.P; c.W0 = c.W; c.g0 = day; c.dw = 0; c.dp = 0; c.dc = 0; }

// ========================= 公約 =========================
/** 次の選挙（下院・強い上院・大統領）の約120日前に各党が公約を出す。突然の解散では短い日程で */
function upcoming(st: PolState, ag: AgState, pc: PCountry, day: number, r: SeededRng, h: PolHost, V: () => Map<string, CountryView>) {
  const c = ctyOf(ag, pc.iso);
  const next: { k: string; d: number; snap: boolean }[] = [];
  for (const ch of pc.ch) if (ch.next !== null && ch.sys !== 'ap' && ch.sys !== 'in' && (ch.k === 'lo' || ch.power === 's')) next.push({ k: ch.k, d: ch.next, snap: !!ch.snap });
  if (pc.pres?.next) next.push({ k: 'pres', d: pc.pres.next, snap: false });
  next.sort((a, b) => a.d - b.d);
  const n = next[0];
  if (!n || n.d <= day || n.d - day > 120) return;
  const key = `${pc.iso}:${n.k}:${n.d}`;
  if (c.ek === key) return;
  genPledges(st, ag, pc, key, day, n.snap || n.d - day < 60, r, h, V().get(pc.iso));
}

function track(ag: AgState, id: string): number {
  const x = ag.rec[id];
  if (!x || x.made < 1) return 0.6;
  return clamp((x.kept + x.part * 0.5) / x.made, 0, 1);
}
function needOk(def: PolicyDef, pc: PCountry, v: CountryView | undefined): boolean {
  switch (def.need) {
    case 'nuclear': return pc.pol[DIM_IDX.nuclear] > -40 && (v?.gdpPc ?? 0) > 8000;
    case 'pension': return (v?.gdpPc ?? 0) > 8000;
    case 'notOne': return pc.comp === 2;
    default: return true;
  }
}

export function genPledges(st: PolState, ag: AgState, pc: PCountry, key: string, day: number, snap: boolean, r: SeededRng, h: PolHost | null, v: CountryView | undefined) {
  const c = ctyOf(ag, pc.iso);
  c.ek = key;
  const sal = c.sal && Object.keys(c.sal).length ? c.sal : salienceOf(v, 0.3, c.hh);
  const top = isTop(st, pc.iso);
  const ps = alivePartiesOf(st, pc.iso).filter((p) => p.alive && p.sup >= 2).sort((a, b) => b.sup - a.sup).slice(0, top ? 6 : 3);
  for (const k of Object.keys(c.ex)) if (k.includes(':pl')) delete c.ex[k];
  const sortedAll = sortedParties(st, pc.iso);
  c.ekd = +key.split(':')[2];
  const govActive = new Set(st.laws.filter((l) => l.iso === pc.iso && (l.st === 'active' || l.st === 'passed')).map((l) => LAW_MAP[l.k]?.dim));
  for (const p of ps) {
    const vec = vecOf(p.p, p.id);
    const isGov = pc.gov.parties.includes(p.id);
    const cand: [PolicyDef, number, number][] = [];
    for (const def of POLICIES) {
      if (!needOk(def, pc, v) || lvlFull(c, def)) continue;
      const pref = vec[DIM_IDX[def.dim]] * def.dir / 100;
      if (pref < 0.12) continue;
      // 争点の重みは向きを変えず、優先度だけを上げる。政権与党は施行中の政策の継続案を出しやすい
      const s = pref + (sal[def.issue] ?? 1) * 0.22 + (isGov && govActive.has(def.dim) ? 0.12 : 0) + gauss(r) * 0.15;
      cand.push([def, s, pref]);
    }
    cand.sort((a, b) => b[1] - a[1]);
    const want = clamp((p.sup > 20 ? 5 : p.sup > 8 ? 4 : 3) + (r.next() < 0.3 ? 1 : 0) - (snap ? 1 : 0), top ? 3 : 2, top ? 6 : 3);
    const used = new Set<string>();
    const picked: [PolicyDef, number, number][] = [];
    for (const x of cand) {
      if (picked.length >= want) break;
      if (used.has(x[0].dim)) continue;
      used.add(x[0].dim); picked.push(x);
    }
    const fiscal = vec[DIM_IDX.fiscal];
    const tr = track(ag, p.id);
    picked.forEach(([def, , pref], i) => {
      const t = clamp(pref * 1.1 + (sal[def.issue] ?? 1) * 0.12 + gauss(r) * 0.12 + (isGov ? -0.1 : 0.05), 0, 1);
      const val = Math.max(def.val[0], roundTo(def.val[0] + (def.val[2] - def.val[0]) * t, def.step));
      const cost = r3(def.cost * val / def.val[1]);
      let fund: Fund;
      if (cost <= 0) fund = 'rev';
      else if (fiscal > 25) fund = r.next() < 0.55 ? 'cut' : 'tax';
      else if (fiscal < -15) fund = r.next() < 0.55 ? 'bond' : 'none';
      else { const x = r.next(); fund = x < 0.3 ? 'bond' : x < 0.55 ? 'cut' : x < 0.75 ? 'tax' : x < 0.85 ? 'fund' : 'none'; }
      const fc = fund === 'rev' ? 0.85 : fund === 'tax' ? 0.75 : fund === 'bond' ? 0.7 : fund === 'fund' ? 0.7 : fund === 'cut' ? 0.65 : 0.4;
      const big = cost > 0.4 ? 0.85 : 1;
      const cred = r2(clamp(fc * (0.6 + 0.4 * tr) * (0.7 + 0.3 * p.coh) * big * (def.tool === 'cb' && instX(pc).cb >= 0.6 ? 0.4 : 1), 0.05, 0.98));
      const dur = def.years ? Math.round(def.years * YEAR * (r.next() < 0.25 ? 1.5 : 1)) : 0;
      const pl: Pledge = {
        id: ag.nid++, iso: pc.iso, party: p.id, e: key, pk: def.id, prio: (i === 0 ? 1 : i < 3 ? 2 : 3) as 1 | 2 | 3, cur: curOf(c, def), val, start: i === 0 ? 0 : MONTH * (2 + Math.floor(r.next() * 8)), dur,
        cost, fund, cred, src: 'gen', vers: top ? [{ d: day, val, dur, cost, fund, why: snap ? '突然の解散で短い日程で発表' : '公約の発表' }] : [], d: day,
      };
      if (i < 2 && (sal[def.issue] ?? 1) >= 1.1) pl.top = true;
      if (i === 0 && pref > 0.45) pl.red = true;
      ag.pl.push(pl);
      // 市場：公約が出た時点の予想（規模×政権を取る見込み×実現の見込み×発効までの割引）
      if (h) reprice(st, pc, `${pc.iso}:pl${pl.id}`, expOfPledge(st, pc, pl, sortedAll), def, h, 1);
    });
  }
  if (h && isTop(st, pc.iso)) {
    const L = st.p[pc.gov.parties[0]];
    const opp = ps.find((p) => !pc.gov.parties.includes(p.id));
    const tops = [L, opp].filter(Boolean).map((p) => { const x = ag.pl.find((q) => q.e === key && q.party === p!.id && q.prio === 1); return x ? `${p!.abbr}「${POLICY_MAP[x.pk].short} ${fmtVal(x)}」` : null; }).filter(Boolean);
    pc.ev.push({ d: day, k: 'pledge', t: `各党が${snap ? '短い日程で' : ''}公約を発表${tops.length ? '：' + tops.join('・') : ''}（このセーブ内のシミュレーション）`, imp: 2, tone: 'neu' });
    st.feed.unshift({ d: day, k: 'pledge', t: `各党が公約を発表`, imp: 2, tone: 'neu', iso: pc.iso });
    if (st.feed.length > 120) st.feed.length = 120;
    h.news({ title: `${ctyName(pc.iso)}の各党が選挙の公約を発表`, body: `${tops.join('・') || '各党が優先する政策を発表'}。公約は政権の構成・連立協議・予算・議会の審議を経て初めて実施される（ゲーム内の架空の出来事）。`, importance: 2, tone: 'neu', isos: [pc.iso] });
  }
}
export function fmtVal(x: { pk: string; val: number; dur: number }): string {
  const def = POLICY_MAP[x.pk];
  if (!def) return '';
  // GDP比0.1単位の値は GDP比の%で表示（値5 → GDP比0.5%）
  if (def.unit.includes('GDP比0.1単位')) return `GDP比${+(x.val / 10).toFixed(2)}%${x.dur ? `・${+(x.dur / YEAR).toFixed(1)}年` : ''}`;
  const u = def.unit.startsWith('%') || def.unit.startsWith('ポイント') || def.unit.startsWith('か月') || def.unit.startsWith('歳') ? def.unit.replace(/（.*）/, '') : def.unit;
  return `${+x.val.toFixed(2)}${u}${x.dur ? `・${+(x.dur / YEAR).toFixed(1)}年` : ''}`;
}
function curOf(c: CtyAg, def: PolicyDef): number { return def.lvl ? lvlNow(c, def) : 0; }
export function lvlNow(c: CtyAg, def: PolicyDef): number {
  if (!def.lvl) return 0;
  const e = c.lv[def.lvl];
  return e ? r2(e.base + e.by.reduce((a, x) => a + x.v, 0)) : def.base ?? 0;
}

/** 公約の予想の値：規模×政権を取る見込み×実現の見込み×割引 */
function expOfPledge(st: PolState, pc: PCountry, pl: Pledge, ps?: Party[]): number {
  const def = POLICY_MAP[pl.pk];
  const ch = govChanceSimple(st, pc, pl.party, ps);
  return r3(sizeOf(def, pl.val) * ch * pl.cred * disc(pl.start + 120));
}
function govChanceSimple(st: PolState, pc: PCountry, id: string, list?: Party[]): number {
  const ps = list ?? sortedParties(st, pc.iso);
  const i = ps.findIndex((p) => p.id === id);
  if (i < 0) return 0;
  if (i === 0) return clamp(0.55 + (ps[0].sup - (ps[1]?.sup ?? 0)) * 0.02, 0.3, 0.95);
  return clamp((i === 1 ? 0.4 : 0.15) - (ps[0].sup - ps[i].sup) * 0.01, 0.02, 0.7);
}
function sortedParties(st: PolState, iso: string): Party[] {
  return alivePartiesOf(st, iso).filter((p) => p.alive).sort((a, b) => b.sup - a.sup);
}
const disc = (days: number) => 1 / (1 + Math.max(0, days) / YEAR * 0.15);

// ========================= 市場の予想 =========================
/**
 * 案件の予想の値の変化だけに反応する（同じ情報の繰り返し・報道の転載では動かない）。
 * 予想の値＝規模×実現の確率×発効までの割引。前回の値との差が新しい情報。
 */
export function reprice(st: PolState, pc: PCountry, key: string, E: number, def: PolicyDef | null, h: PolHost, scale: number): number {
  const ag = st.ag!;
  const c = ctyOf(ag, pc.iso);
  const old = c.ex[key] ?? 0;
  // ごく小さい予想は持たない（セーブを小さく）。0として扱うので差分の計算は変わらない
  if (Math.abs(E) < 0.03) { E = 0; delete c.ex[key]; } else c.ex[key] = r3(E);
  const d = E - old;
  if (!def || Math.abs(d) < 0.005) return 0;
  const stk = clamp(d * def.mk.stk * scale, -0.012, 0.012);
  const fx = clamp(d * def.mk.fx * scale, -0.008, 0.008);
  if (pc.iso === 'JP') {
    const sec: Partial<Record<SectorId, number>> = {};
    for (const [s, x] of Object.entries(def.mk.sec ?? {})) sec[s as SectorId] = clamp((x ?? 0) * d * scale, -0.01, 0.01);
    h.homeShock(stk, sec);
  } else {
    const pl = (pc.pulse ??= { stk: 0, fx: 0, ind: {} });
    pl.stk = r3(pl.stk + stk) || 0; pl.fx = r3(pl.fx + fx) || 0;
    for (const [k, x] of Object.entries(def.mk.ind ?? {})) pl.ind[k] = r2(clamp((pl.ind[k] ?? 0) + (x ?? 0) * d * scale, -6, 6));
  }
  return stk;
}

// ========================= 選挙・組閣 =========================
/** 開票：公約に選挙の記録を付け、前回の公約の履行を評価する。勝敗で市場の予想を置き直す */
export function agOnElection(st: PolState, pc: PCountry, el: { id: number; k: string; d: number }, h: PolHost) {
  const ag = st.ag;
  if (!ag) return;
  const c = ctyOf(ag, pc.iso);
  // 前の公約の評価（政権の政党）：約束の履行と、生活の実績を別々に
  const evl: Record<string, [number, number]> = {};
  const I = idxOf(ag);
  for (const id of pc.gov.parties) {
    const mine = (I.pl.get(pc.iso) ?? []).filter((x) => x.party === id && x.el !== undefined && x.e !== c.ek);
    const last = mine.length ? Math.max(...mine.map((x) => x.el!)) : null;
    const prev = mine.filter((x) => x.el === last);
    if (!prev.length) continue;
    let s = 0;
    for (const x of prev) s += deliveredFrac(ag, x);
    const f = s / prev.length;
    evl[id] = [r2(f), r2(c.hh)];
    const rc = (ag.rec[id] ??= { made: 0, kept: 0, part: 0, broke: 0 });
    for (const x of prev) { const d = deliveredFrac(ag, x); rc.made++; if (d >= 0.9) rc.kept++; else if (d > 0.1) rc.part++; else rc.broke++; }
  }
  if (Object.keys(evl).length) c.evl = evl;
  if (!c.ek) return;
  const cur = (I.pl.get(pc.iso) ?? []).filter((x) => x.e === c.ek);
  for (const x of cur) if (x.el === undefined) x.el = el.id;
  // 市場：開票で政権の見込みが変わった分（既存の選挙の市場の反応と重ならないよう半分）
  const sp = sortedParties(st, pc.iso);
  for (const x of cur) if (x.el === el.id) reprice(st, pc, `${pc.iso}:pl${x.id}`, expOfPledge(st, pc, x, sp), POLICY_MAP[x.pk], h, 0.5);
}

/** 公約の履行の割合（元の公約に対して：規模×期間。実施していなければ0） */
export function deliveredFrac(ag: AgState, pl: Pledge): number {
  const ms = (idxOf(ag).ms.get(pl.iso) ?? []).filter((m) => m.pl === pl.id);
  if (!ms.length) return 0;
  let best = 0;
  for (const m of ms) {
    if (!(m.st === 'done' || m.st === 'partial' || m.st === 'lapsed' || m.st === 'passed')) continue;
    const v = (m.done ?? m.val) / Math.max(1e-9, pl.val);
    const d = pl.dur ? Math.min(1, (m.dur || pl.dur) / pl.dur) : 1;
    best = Math.max(best, Math.min(1, v) * d * (m.st === 'passed' ? 0.6 : 1));
  }
  return best;
}

/** 政権の発足：連立合意（公約ごとの採用・縮小・期限付き・延期・除外）と、前政権の施策の継続・縮小・廃止 */
export function agOnGov(st: PolState, pc: PCountry, day: number, prev: string[], h: PolHost, V: () => Map<string, CountryView>) {
  const ag = st.ag;
  if (!ag) return;
  const c = ctyOf(ag, pc.iso);
  const lead = pc.gov.parties[0];
  const changed = !!prev[0] && prev[0] !== lead && !prev.includes(lead);
  if (changed || !c.g0) resetBase(c, day);
  withR(ag, (r) => {
    if (comp2(pc) && c.ek) makeDeal(st, ag, pc, day, r, h, V().get(pc.iso));
    if (changed) transition(st, ag, pc, day, r, h, 'gov');
  });
}

function makeDeal(st: PolState, ag: AgState, pc: PCountry, day: number, r: SeededRng, h: PolHost, v: CountryView | undefined) {
  const c = ctyOf(ag, pc.iso);
  const gov = pc.gov.parties.filter((id) => st.p[id]);
  if (!gov.length) return;
  const have = new Set(ag.deals.filter((d) => d.iso === pc.iso).flatMap((d) => d.items.map((x) => x.pl)));
  const pls = (idxOf(ag).pl.get(pc.iso) ?? []).filter((x) => x.e === c.ek && (gov.includes(x.party) || pc.gov.support.includes(x.party)) && !have.has(x.id));
  if (!pls.length) return;
  const lead = gov[0];
  const lo = pc.ch.find((x) => x.k === 'lo');
  const seat = (id: string) => lo?.seats[id] ?? st.p[id]?.sup ?? 1;
  const items: DealItem[] = [];
  const red = pls.filter((x) => x.red && gov.includes(x.party)).map((x) => x.pk);
  // 同じ分野で向きが逆の公約は、議席の多い政党の案を残す
  const byDim = new Map<string, Pledge>();
  for (const x of [...pls].sort((a, b) => seat(b.party) - seat(a.party))) {
    const dim = POLICY_MAP[x.pk].dim;
    const o = byDim.get(dim);
    if (!o) { byDim.set(dim, x); continue; }
  }
  for (const x of pls) {
    const def = POLICY_MAP[x.pk];
    const keep = byDim.get(def.dim);
    let mode: DealMode = 'adopt', val = x.val, dur = x.dur, start = x.start;
    if (keep && keep.id !== x.id && POLICY_MAP[keep.pk].dir !== def.dir) mode = 'drop';
    else if (keep && keep.id !== x.id) mode = 'drop';
    else if (pc.gov.support.includes(x.party)) mode = x.prio === 1 ? 'shrink' : 'drop'; // 閣外協力：最優先の1本だけ縮小して採用
    else if (gov.length > 1) {
      const others = gov.filter((id) => id !== x.party);
      const op = Math.min(...others.map((id) => prefOf(st.p[id], def)));
      const share = seat(x.party) / gov.reduce((a, id) => a + seat(id), 0);
      if (op < -0.55 && !x.red) mode = 'drop';
      else if (op < -0.2 || (x.party !== lead && op < 0.05)) mode = 'shrink';
      else if (op < 0.1 && x.dur > 0) mode = 'limit';
      else if (x.prio === 3 && r.next() < 0.4) mode = 'defer';
      if (mode === 'shrink') val = Math.max(def.val[0] <= def.step ? def.step : def.val[0] * 0.5, roundTo(x.val * clamp(0.25 + share * 0.6 + (x.red ? 0.2 : 0), 0.25, 0.85), def.step));
      if (mode === 'shrink' && x.dur > YEAR && op < -0.1) dur = Math.max(YEAR, Math.round(x.dur / 2 / YEAR) * YEAR);
      if (mode === 'limit') dur = Math.max(YEAR, Math.round(x.dur * 0.5));
    } else if (x.prio === 3 && r.next() < 0.3) mode = 'defer';
    if (mode === 'defer') start = x.start + YEAR;
    if (mode === 'shrink' && val >= x.val) mode = 'adopt';
    items.push({ pl: x.id, pk: x.pk, who: x.party, mode, val: r2(val), dur, start });
  }
  // 閣僚の配分（議席に比例）と担当分野（連立相手は最優先の公約の分野）
  const posts: Record<string, number> = {}, port: Record<string, string> = {};
  const tot = gov.reduce((a, id) => a + seat(id), 0) || 1;
  let left = 18;
  gov.forEach((id, i) => { const n = i === gov.length - 1 ? left : Math.max(1, Math.round(18 * seat(id) / tot)); posts[id] = n; left -= n; });
  for (const id of gov.slice(1)) { const top = pls.find((x) => x.party === id && x.prio === 1); if (top) port[id] = POLICY_MAP[top.pk].issue; }
  const deal: Deal = {
    id: ag.nid++, iso: pc.iso, d: day, gov: [...gov], kind: pc.gov.kind, support: [...pc.gov.support], items, posts, port, red,
    note: gov.length > 1 ? `${gov.length}党の連立合意：採用${items.filter((x) => x.mode === 'adopt').length}・縮小${items.filter((x) => x.mode === 'shrink').length}・期限付き${items.filter((x) => x.mode === 'limit').length}・延期${items.filter((x) => x.mode === 'defer').length}・除外${items.filter((x) => x.mode === 'drop').length}` : pc.gov.kind === 'minority' ? '少数政権：法案ごとに議会の支持を集める' : '単独政権の政策の方針',
  };
  ag.deals.push(deal);
  // 施策にする（除外は作らない）。財政規律を重んじる連立相手は、財源のない公約に歳出削減の財源を求める
  const hawk = gov.slice(1).some((id) => vecOf(st.p[id].p, id)[DIM_IDX.fiscal] > 25);
  const made: Measure[] = [];
  for (const it of items) {
    if (it.mode === 'drop') continue;
    const pl = pls.find((x) => x.id === it.pl)!;
    const def = POLICY_MAP[it.pk];
    const fund: Fund = pl.fund === 'none' && hawk ? 'cut' : pl.fund;
    const m: Measure = {
      id: ag.nid++, iso: pc.iso, pk: it.pk, src: 'deal', pl: pl.id, deal: deal.id, party: [pl.party], val: it.val, dur: it.dur, d0: day, from: day + it.start,
      st: 'agreed', cost: r3(def.cost * it.val / def.val[1]), fund, prio: pl.prio, ev: [[day, `${MODE_TXT[it.mode]}：${fmtVal(it)}（公約は${fmtVal(pl)}）`]], key: `${pc.iso}:m`,
    };
    m.key = `${pc.iso}:m${m.id}`;
    if (fund !== pl.fund) mlog(m, day, `財源を「${fund === 'cut' ? 'ほかの歳出の削減' : fund}」に変更（連立相手の求め）`);
    // 半大統領制：大統領が主導する分野で大統領の陣営が反対なら、調整のため遅れ・縮小
    const X = instX(pc);
    if (X.presDom?.includes(def.dim) && pc.gov.pres && !gov.includes(pc.gov.pres) && prefOf(st.p[pc.gov.pres], def) < -0.2) { m.from += 120; m.val = r2(Math.max(def.step, roundTo(m.val * 0.5, def.step))); mlog(m, day, '大統領の陣営と調整が必要（保革共存）。規模を縮小し、時期を遅らせる'); }
    ag.ms.push(m);
    made.push(m);
    reprice(st, pc, `${pc.iso}:pl${pl.id}`, 0, null, h, 0);
    reprice(st, pc, m.key, r3(sizeOf(def, m.val) * (it.mode === 'defer' ? 0.6 : 0.75) * disc(m.from - day + 60)), def, h, 1);
  }
  for (const x of pls) if (!made.some((m) => m.pl === x.id)) reprice(st, pc, `${pc.iso}:pl${x.id}`, 0, POLICY_MAP[x.pk], h, 1);
  // 新政権の予算措置（初年度。翌年度からは毎年の予算で）
  allocBudget(st, ag, pc, day, true, made, v);
  if (isTop(st, pc.iso)) {
    pc.ev.push({ d: day, k: 'deal', t: `${deal.note}（このセーブ内のシミュレーション）`, imp: 2, tone: 'neu' });
    if (gov.length > 1) h.news({ title: `${ctyName(pc.iso)}の連立合意、公約の一部を修正`, body: `${deal.note}。財源と議会の審議を経て施行される（ゲーム内の架空の出来事）。`, importance: 2, tone: 'neu', isos: [pc.iso] });
  }
}
const MODE_TXT: Record<DealMode, string> = { adopt: '採用', shrink: '縮小して採用', limit: '期限付きで採用', defer: '延期', drop: '除外' };
export { MODE_TXT };

/**
 * 前政権・前指導部の施策の見直し：継続・段階縮小・廃止・期限満了を待つ。既存の法律は改廃が発効するまで有効。
 * 複数年の契約（公共工事・調達）は、新規の発注だけを止め、契約済みの分は続く（解約費を払う分もある）。
 */
function transition(st: PolState, ag: AgState, pc: PCountry, day: number, r: SeededRng, h: PolHost, why: 'gov' | 'leader', want?: number[]) {
  const gov = pc.gov.parties.filter((id) => st.p[id]);
  const opts: [Law, number, LawDef][] = [];
  const mine = idxOf(ag).ms.get(pc.iso) ?? [];
  const tgs = new Set(mine.filter((m) => m.tg && m.st !== 'failed').map((m) => m.tg));
  for (const l of st.laws) {
    if (l.iso !== pc.iso || (l.st !== 'active' && l.st !== 'passed') || l.k.startsWith('rp')) continue;
    if (l.du - day < 60) continue;
    if (tgs.has(l.id)) continue;
    const def = LAW_MAP[l.k];
    if (!def) continue;
    const p = want ? (want[DIM_IDX[def.dim]] * def.dir / 100) : govPref(st, gov, def);
    opts.push([l, p, def]);
  }
  opts.sort((a, b) => a[1] - b[1]);
  let n = 0;
  for (const [l, p, def] of opts) {
    if (n >= 3 || p > -0.15) break;
    const part = p < -0.35 ? 1 : 0.5;
    const rd = repealDefFor(l.k);
    if (!rd) continue;
    const m: Measure = {
      id: ag.nid++, iso: pc.iso, pk: l.k, src: why === 'gov' ? 'repeal' : 'review', tg: l.id, part, party: [...gov], val: part, dur: 0, d0: day, from: day + MONTH, st: 'agreed', cost: 0, fund: 'rev', prio: 2,
      ev: [[day, `${why === 'gov' ? '新政権' : '新しい指導部'}が「${def.name}」を${isContract(l.k) ? (part >= 1 ? '新規の発注の停止（契約済みの分は継続）' : '段階的に縮小') : part >= 1 ? '廃止' : '段階的に縮小'}する方針`]], key: '',
    };
    m.key = `${pc.iso}:m${m.id}`;
    ag.ms.push(m);
    n++;
  }
  void r; void h;
}

// ========================= 予算 =========================
/** 財政の余地（新しく国債で賄える年間の支出。GDP比%） */
export function fiscalRoom(v: CountryView | undefined): number {
  if (!v) return 1;
  const rec = v.phase === 'recession' || v.phase === 'depression' || v.phase === 'crisis';
  return r2(clamp(2.2 - Math.max(0, v.debt - 60) * 0.015 - Math.max(0, -v.deficit - 3) * 0.25 + (rec ? 0.8 : 0) - Math.max(0, v.rate - 6) * 0.1, 0.2, 4));
}
/** 毎年の予算（と新政権の初年度の措置）：施策ごとの費用・財源。足りなければ優先度の低いものから縮小・先送り */
export function allocBudget(st: PolState, ag: AgState, pc: PCountry, day: number, ok: boolean, only?: Measure[], v?: CountryView) {
  const c = ctyOf(ag, pc.iso);
  const ms = (only ?? (idxOf(ag).ms.get(pc.iso) ?? []).filter((m) => ['agreed', 'bill', 'passed', 'done', 'partial'].includes(m.st))).filter((m) => m.cost > 0 || m.got === undefined);
  if (!ms.length) return;
  let room = fiscalRoom(v);
  // 一党制：指導部の優先順位（prio）の順。ほかは公約の優先度
  const order = [...ms].sort((a, b) => a.prio - b.prio || b.cost - a.cost || a.id - b.id);
  const items: NonNullable<CtyAg['bud']>['items'] = [];
  let newDebt = 0;
  for (const m of order) {
    const def = POLICY_MAP[m.pk];
    const req = def ? r3(Math.max(0, m.cost)) : 0;
    let got = 1;
    if (!ok && m.got === undefined) { got = 0; m.from = Math.max(m.from, day + YEAR); mlog(m, day, '予算が成立せず（暫定予算）、来年度へ先送り'); }
    else if (req > 0 && (m.fund === 'bond' || m.fund === 'none')) {
      if (room >= req) { room -= req; newDebt += req; }
      else {
        got = room / req;
        if (got < 0.3) { got = 0; m.from = Math.max(m.from, day + YEAR); mlog(m, day, '財政の余地が足りず、来年度へ先送り'); }
        else { mlog(m, day, `財政の余地が足りず、規模を${Math.round(got * 100)}%に縮小`); newDebt += room; room = 0; }
      }
    }
    if (got > 0 && got < 1 && m.st === 'agreed') { const d2 = POLICY_MAP[m.pk]; if (d2) m.val = r2(Math.max(d2.step, roundTo(m.val * got, d2.step))); m.cost = r3(m.cost * got); }
    m.got = r2(got);
    items.push({ m: m.id, req, got: r2(got), fund: m.fund });
  }
  c.bud = { y: Math.floor((day - st.start) / YEAR), d: day, ok, room: r2(room), newDebt: r2(newDebt), items: items.slice(0, isTop(st, pc.iso) ? 16 : 6), note: ok ? (only ? '新政権の予算措置' : '年度の予算が成立') : '予算が成立せず暫定予算' };
  // 指導部の予算の段階
  if (c.lead) for (const s of c.lead.steps) if (s.k === 'budget' && !s.done && s.d <= day + YEAR) s.done = true;
}

/** sim.ts の budget から：予算の成立・不成立に合わせて施策の予算を編成する */
export function agBudget(st: PolState, pc: PCountry, day: number, ok: boolean, V: Map<string, CountryView>) {
  const ag = st.ag;
  if (!ag) return;
  allocBudget(st, ag, pc, day, ok, undefined, V.get(pc.iso));
}

// ========================= 法案にする =========================
function bills(st: PolState, ag: AgState, pc: PCountry, day: number, r: SeededRng, h: PolHost) {
  if (pc.talks || pc.gov.kind === 'caretaker') return;
  const open = st.laws.filter((l) => l.iso === pc.iso && l.m && (l.st === 'prop' || l.st === 'debate' || l.st === 'vote')).length;
  let slots = Math.max(0, 3 - open);
  const X = instX(pc);
  const lo = pc.ch.find((c) => c.k === 'lo');
  const divided = pc.feat.includes('R') && !!pc.gov.pres && !!lo && (lo.seats[pc.gov.pres] ?? 0) < Math.floor(lo.n / 2) + 1;
  for (const m of [...(idxOf(ag).ms.get(pc.iso) ?? [])]) {
    if (slots <= 0) break;
    if (m.st !== 'agreed' || m.from > day || m.got === 0) continue;
    const def = POLICY_MAP[m.pk];
    // 中央銀行：独立性の高い国では政府の表明は金融政策の判断の材料になるだけ（金利は動かさない）
    if (def?.tool === 'cb') {
      if (X.cb >= 0.6) { m.st = 'none'; m.cb = 'indep'; mlog(m, day, '中央銀行は独立して金融政策を決める。政府の表明だけでは政策金利は動かない'); continue; }
      m.cb = 'press'; mlog(m, day, '中央銀行の独立性が低く、政府の要求が金融政策に及ぶ');
    }
    const ld = m.src === 'repeal' || m.src === 'review' ? repealDefFor(m.pk) : LAW_MAP[m.pk];
    if (!ld) { m.st = 'withdrawn'; continue; }
    let size = m.src === 'repeal' || m.src === 'review' ? 1 : r2(sizeOf(def, m.val));
    if (divided && m.src !== 'repeal') { size = r2(size * 0.7); m.val = r2(Math.max(def?.step ?? 0, roundTo(m.val * 0.7, def?.step ?? 0.01))); mlog(m, day, '議会の多数派が大統領の陣営と異なる（分割政府）。交渉して規模を縮小'); }
    const exec = def ? def.tool !== 'law' : false;
    const law: Law = {
      id: st.nid++, iso: pc.iso, k: ld.id, size, st: 'prop', d0: day, dv: day + (exec ? 8 : 25 + Math.round(r.next() * 15)), de: 0, du: 0, sp: [...m.party.filter((id) => pc.gov.parties.includes(id)), ...pc.gov.parties.filter((id) => !m.party.includes(id))].slice(0, 4),
      amend: 0, yes: 0, no: 0, yesUp: null, noUp: null, reg: false, m: m.id, ...(exec ? { ex: 1 as const } : {}),
    };
    st.laws.push(law);
    m.law = law.id; m.st = 'bill';
    mlog(m, day, exec ? `${def?.tool === 'budget' ? '予算' : def?.tool === 'reg' ? '規制当局の決定' : '行政措置'}として手続きを開始（議会の採決は不要）` : '法案を提出');
    if (m.src !== 'repeal' && m.src !== 'review' && def) reprice(st, pc, m.key, r3(sizeOf(def, m.val) * (exec ? 0.92 : pc.gov.kind === 'minority' ? 0.6 : 0.85) * disc(def.law.lag[0])), def, h, 1);
    slots--;
  }
  // 大統領制の分割政府：議会の多数派が自党の公約を法案にする（大統領の拒否権・再可決）
  if (divided && lo && r.next() < 0.12) {
    const maj = Object.keys(lo.seats).find((id) => lo.seats[id] >= Math.floor(lo.n / 2) + 1);
    const c = ctyOf(ag, pc.iso);
    const top = maj ? ag.pl.find((x) => x.iso === pc.iso && x.party === maj && x.e === c.ek && x.prio <= 2 && !ag.ms.some((m) => m.pl === x.id)) : undefined;
    if (top) {
      const def = POLICY_MAP[top.pk];
      const m: Measure = { id: ag.nid++, iso: pc.iso, pk: top.pk, src: 'pledge', pl: top.id, party: [top.party], val: top.val, dur: top.dur, d0: day, from: day, st: 'bill', cost: top.cost, fund: top.fund, prio: top.prio, ev: [[day, '議会の多数派（大統領の野党）が法案を提出']], key: '' };
      m.key = `${pc.iso}:m${m.id}`;
      const law: Law = { id: st.nid++, iso: pc.iso, k: top.pk, size: r2(sizeOf(def, top.val)), st: 'prop', d0: day, dv: day + 30, de: 0, du: 0, sp: [top.party], amend: 0, yes: 0, no: 0, yesUp: null, noUp: null, reg: false, m: m.id, opp: 1 };
      m.law = law.id;
      st.laws.push(law);
      ag.ms.push(m);
    }
  }
}

/** sim.ts の stepLaws から：法案の成立・否決・修正・施行・終了 */
export function agOnLaw(st: PolState, law: Law, ev: 'passed' | 'failed' | 'amend' | 'active' | 'ended' | 'veto', day: number, h: PolHost, V?: Map<string, CountryView>) {
  const ag = st.ag;
  if (!ag) return;
  const pc = st.c[law.iso];
  const m = law.m ? ag.ms.find((x) => x.id === law.m) : undefined;
  const c = ctyOf(ag, law.iso);
  // 古い恒久の施策は記録を畳んである（水準の内訳だけ残る）。終了したら内訳を外す
  if (!m && ev === 'ended' && law.m) for (const e of Object.values(c.lv)) e.by = e.by.filter((x) => x.m !== law.m);
  if (!m || !pc) return;
  const def = POLICY_MAP[m.pk];
  switch (ev) {
    case 'passed': {
      // 施行日：施策の開始の日より前にしない。期間は施策の期間（恒久は20年）
      const de = Math.max(law.de, m.from);
      law.de = de;
      law.du = de + (m.src === 'repeal' || m.src === 'review' ? 1 : m.dur > 0 ? m.dur : 20 * YEAR);
      m.st = 'passed'; m.de = law.de; m.du = law.du;
      m.done = r2(m.val * (1 - law.amend));
      mlog(m, day, `${law.ex ? '決定' : '成立'}${law.amend ? `（修正で規模を${Math.round((1 - law.amend) * 100)}%に）` : ''}。施行は${Math.max(0, Math.round((de - day) / MONTH))}か月後`);
      if (def && m.src !== 'repeal' && m.src !== 'review') reprice(st, pc, m.key, r3(sizeOf(def, m.done) * 0.97 * disc(de - day)), def, h, 1);
      break;
    }
    case 'veto': mlog(m, day, law.vo ? '大統領が拒否権を行使したが、議会が再可決' : '大統領が拒否権を行使（議会の再可決に届かず）'); break;
    case 'amend': m.val = r2(m.val * (1 - law.amend)); mlog(m, day, '賛成が足りず、規模を縮小した修正案で再審議'); break;
    case 'failed':
      m.st = 'failed';
      mlog(m, day, `否決（賛成${law.yes}・反対${law.no}${law.yesUp !== null ? `、上院 賛成${law.yesUp}・反対${law.noUp}` : ''}）${law.veto ? '。大統領の拒否権' : ''}`);
      if (def) reprice(st, pc, m.key, 0, def, h, 1);
      break;
    case 'active': {
      if (m.src === 'repeal' || m.src === 'review') { applyRepeal(st, ag, pc, m, day, h); m.st = 'done'; m.done = m.val; break; }
      m.st = (m.done ?? m.val) < m.val * 0.95 ? 'partial' : 'done';
      if (!m.done) m.done = m.val;
      if (def?.lvl) {
        const e = (c.lv[def.lvl] ??= { base: def.base ?? 0, by: [] });
        const R = LVL_RANGE[def.lvl] ?? [-1e9, 1e9];
        const now = lvlNow(c, def);
        const dv = r2(clamp(now + (LSIGN[def.id] ?? def.dir) * m.done, R[0], R[1]) - now);
        if (Math.abs(dv) < Math.abs((LSIGN[def.id] ?? def.dir) * m.done) - 1e-9) mlog(m, day, `水準の範囲（${R[0]}〜${R[1]}）を超える分は実施しない`);
        if (dv) e.by.push({ m: m.id, v: dv });
        mlog(m, day, `施行。${def.name.replace(/の.*$/, '')}の水準：${lvlNow(c, def)}`);
      } else mlog(m, day, '施行');
      // 価格水準への一回の効果（転嫁率は世界の物価が高いと下がる）
      if (def?.px) {
        const pass = r2(clamp(0.85 - Math.max(0, ag.wInf - 3) * 0.08, 0.3, 0.9));
        const L = def.px * sizeOf(def, m.done) * pass;
        pushPx(c, day, L);
        mlog(m, day, `小売価格への転嫁は約${Math.round(pass * 100)}%（価格水準 ${L > 0 ? '+' : ''}${L.toFixed(2)}%）`);
      }
      if (def?.demand) m.dec = splitOf(pc, V?.get(pc.iso));
      if (def?.contract) { const total = r3(Math.max(0, m.cost) * (law.du - law.de) / YEAR); m.ctr = { total, spent: 0, cancel: 0, fee: 0, asset: 0 }; }
      if (def) reprice(st, pc, m.key, r3(sizeOf(def, m.done)), def, h, 1);
      break;
    }
    case 'ended': {
      if (m.st === 'done' || m.st === 'partial') m.st = 'lapsed';
      if (def?.lvl) { const e = c.lv[def.lvl]; if (e) { e.by = e.by.filter((x) => x.m !== m.id); mlog(m, day, `期間が終わり元に戻る。水準：${lvlNow(c, def)}`); } }
      else mlog(m, day, '期間が終了');
      if (def?.px && m.done) pushPx(c, day, -def.px * sizeOf(def, m.done) * 0.85);
      if (m.ctr) m.ctr.asset = r3(m.ctr.spent);
      delete c.ex[m.key];
      break;
    }
  }
}

/** 価格水準の一回の変化：年率に直して上限の中で数十日に分けて受け皿に足す */
function pushPx(c: CtyAg & { pxq?: [number, number, number][] }, day: number, L: number) {
  if (!L) return;
  const n = Math.max(20, Math.ceil(Math.abs(L) * 240 / 400 / 0.005));
  (c.pxq ??= []).push([day, n, r3(L)]);
}

/** 遊休の生産能力の有無で、需要の効果の内訳（生産・輸入・物価）を決める */
export function splitOf(pc: PCountry, view?: CountryView): { out: number; imp: number; px: number } {
  void pc;
  let slack = 0.5;
  if (view) {
    slack += (view.unemp - view.def.unemp) * 0.15;
    if (view.phase === 'boom' || view.phase === 'overheat' || view.phase === 'bubble') slack -= 0.3;
    if (view.phase === 'recession' || view.phase === 'depression' || view.phase === 'crisis') slack += 0.3;
    slack -= Math.max(0, view.infl - 4) * 0.05;
  }
  slack = clamp(slack, 0, 1);
  const out = r2(0.2 + 0.6 * slack);
  const px = r2((1 - out) * 0.6);
  return { out, imp: r2(1 - out - px), px };
}

/** 改廃の施行：対象の法律を終わらせる・縮小する。契約は新規の発注だけを止め、契約済みの分は続く */
function applyRepeal(st: PolState, ag: AgState, pc: PCountry, m: Measure, day: number, h: PolHost) {
  const tgt = st.laws.find((l) => l.id === m.tg);
  if (!tgt || (tgt.st !== 'active' && tgt.st !== 'passed')) { mlog(m, day, '対象の施策はすでに終了していた'); return; }
  const c = ctyOf(ag, pc.iso);
  const tm = tgt.m ? ag.ms.find((x) => x.id === tgt.m) : undefined;
  const part = m.part ?? 1;
  const tdef = POLICY_MAP[tgt.k];
  if (isContract(tgt.k)) {
    // 残りの期間の4割は契約済み（続く）。残りの6割×縮小の割合が新規の発注の停止。解約費は止めた額の1割
    const remainY = Math.max(0, tgt.du - day) / YEAR;
    const annual = tdef ? Math.max(0, tdef.cost) * tgt.size : 0.2 * tgt.size;
    const remain = annual * remainY;
    const cancel = r3(remain * 0.6 * part);
    const fee = r3(cancel * 0.1);
    const ctr = tm?.ctr ?? { total: r3(annual * Math.max(0, tgt.du - tgt.de) / YEAR), spent: r3(annual * Math.max(0, day - tgt.de) / YEAR), cancel: 0, fee: 0, asset: 0 };
    ctr.cancel = r3(ctr.cancel + cancel); ctr.fee = r3(ctr.fee + fee); ctr.asset = r3(ctr.spent);
    if (tm) tm.ctr = ctr; else m.ctr = ctr;
    c.fis.fee = r3(c.fis.fee + fee); c.fis.cost = r3(c.fis.cost + fee); c.fis.debt = r3(c.fis.debt + fee);
    const keep = remain > 0 ? 1 - cancel / remain : 1;
    scaleLaw(st, tgt, keep, h);
    mlog(m, day, `新規の発注を止める（止めた額 GDP比${cancel.toFixed(2)}%・解約費${fee.toFixed(3)}%）。契約済みの工事は続き、完成した資産（${ctr.asset.toFixed(2)}%）は残る`);
    if (tm) mlog(tm, day, `見直しで縮小：残りの${Math.round((1 - keep) * 100)}%の新規発注を停止`);
    if (tm && tm.st === 'done') tm.st = 'partial';
    return;
  }
  if (part >= 1) {
    tgt.du = day + 1;
    if (tgt.st === 'passed') { tgt.st = 'failed'; if (tm) { tm.st = 'withdrawn'; mlog(tm, day, '施行前に撤回'); } }
    mlog(m, day, `「${LAW_MAP[tgt.k]?.name ?? tgt.k}」を廃止（以後の分だけ。確定した分はそのまま）`);
  } else {
    scaleLaw(st, tgt, 1 - part, h);
    if (tdef?.lvl && tgt.m) { const e = c.lv[tdef.lvl]; const x = e?.by.find((b) => b.m === tgt.m); if (x) x.v = r2(x.v * (1 - part)); }
    if (tm) { tm.done = r2((tm.done ?? tm.val) * (1 - part)); tm.st = 'partial'; mlog(tm, day, `見直しで${Math.round(part * 100)}%縮小`); }
    mlog(m, day, `「${LAW_MAP[tgt.k]?.name ?? tgt.k}」を${Math.round(part * 100)}%縮小`);
  }
}
function scaleLaw(st: PolState, law: Law, k: number, h: PolHost) {
  law.size = r2(law.size * k);
  const det = h.detail(law.iso);
  if (det) for (const p of det.policies) if (p.law === law.id) p.size = r2(p.size * k);
  const L = h.lite(law.iso);
  if (L) for (const p of L.pol) if (p.law === law.id) p.size = r2(p.size * k);
  void st;
}

/** 毎日：施策の費用の帳簿（財源ごと）・契約の執行 */
function accrue(st: PolState, ag: AgState, day: number) {
  let LM: Map<number, Law> | null = null;
  for (const m of ag.ms) {
    if (m.st !== 'done' && m.st !== 'partial') continue;
    const law = m.law ? (LM ??= lawMap(st)).get(m.law) : undefined;
    if (!law || law.st !== 'active') continue;
    const def = POLICY_MAP[m.pk];
    if (!def) continue;
    const c = ctyOf(ag, m.iso);
    const flow = r3(def.cost * law.size) / YEAR;
    if (!flow) continue;
    c.fis.cost += flow;
    if (m.fund === 'tax') c.fis.tax += flow; else if (m.fund === 'cut' || m.fund === 'fund') c.fis.cut += flow; else c.fis.debt += flow;
    if (m.ctr && flow > 0) { m.ctr.spent += flow; }
  }
  if ((day - st.start) % MONTH === 0) for (const c of Object.values(ag.c)) { c.fis.tax = r3(c.fis.tax); c.fis.cut = r3(c.fis.cut); c.fis.debt = r3(c.fis.debt); c.fis.cost = r3(c.fis.tax + c.fis.cut + c.fis.debt); }
  for (const m of ag.ms) if (m.ctr) m.ctr.spent = Math.round(m.ctr.spent * 1e5) / 1e5;
}

/** 日々の効果（既存の applyEffects の後）：価格水準の一回の変化と、未登録の需要の施策の内訳。上限つき */
export function agEffects(st: PolState, day: number, h: PolHost) {
  const ag = st.ag;
  if (!ag) return;
  const a = h.acc;
  const I = idxOf(ag);
  let LM: Map<number, Law> | null = null;
  const dem = new Map<string, Measure[]>();
  for (const m of ag.ms) if (m.dec && (m.st === 'done' || m.st === 'partial')) { const x = dem.get(m.iso); if (x) x.push(m); else dem.set(m.iso, [m]); }
  void I;
  for (const [iso, c0] of Object.entries(ag.c)) {
    const c = c0 as CtyAg & { pxq?: [number, number, number][] };
    if (!c.pxq && !dem.has(iso)) continue;
    let inf = 0, g = 0;
    if (c.pxq?.length) {
      for (const q of c.pxq) if (day >= q[0] && day < q[0] + q[1]) inf += q[2] * 240 / q[1] / 400;
      c.pxq = c.pxq.filter((q) => day < q[0] + q[1]);
      if (!c.pxq.length) delete c.pxq;
    }
    for (const m of dem.get(iso) ?? []) {
      if (!m.dec) continue;
      const law = m.law ? (LM ??= lawMap(st)).get(m.law) : undefined;
      if (!law || law.st !== 'active' || law.reg) continue; // 既存の政府の政策に登録したものは、そちらが需要の効果を計算する
      const def = POLICY_MAP[m.pk];
      const x = Math.abs(def.cost) * law.size * Math.sign(def.cost || 1) * Math.min(1, (day - law.de) / 40);
      g += x * m.dec.out * 0.006; inf += x * m.dec.px * 0.004;
    }
    if (!inf && !g) continue;
    inf = clamp(inf, -0.006, 0.006); g = clamp(g, -0.004, 0.004);
    const det = detailOf(iso);
    if (det) { a.infl[det] = (a.infl[det] ?? 0) + inf; a.gapV[det] = (a.gapV[det] ?? 0) + g; }
    else { const f = (st.fx[iso] ??= { g: 0, inf: 0, fx: 0, stk: 0, m: 0 }); f.inf = r2(f.inf + inf * 400); f.g = r2(f.g + g * YEAR); }
  }
}

// ========================= 指導者の交代（一党制・君主制・軍事政権など） =========================
const LEAD_KINDS = new Set(['party', 'monarch', 'junta', 'council', 'transit']);
/** 政党の路線と指導者の傾きから8つの優先分野（−1〜1）を作る */
export function v8Of(base: number[], tilt: number[] | null): number[] {
  return AX8.map((ax) => {
    let s = 0, w = 0;
    for (const [k, x] of Object.entries(ax.w)) { const i = DIM_IDX[k as keyof typeof DIM_IDX]; s += (base[i] + (tilt?.[i] ?? 0)) * (x ?? 0); w += Math.abs(x ?? 0); }
    return r2(clamp(s / Math.max(1, w) / 60, -1, 1));
  });
}
function leaderTick(st: PolState, ag: AgState, pc: PCountry, day: number, r: SeededRng, h: PolHost, v: CountryView | undefined) {
  if (pc.comp !== 0 && !LEAD_KINDS.has(pc.gov.kind) && !pc.feat.includes('O')) return;
  const c = ctyOf(ag, pc.iso);
  const offs = st.pp?.o[pc.iso];
  const top = offs?.sec ?? offs?.hos;
  const pid = top?.p ?? null;
  const party = st.p[pc.gov.parties[0]];
  const base = party ? vecOf(party.p, party.id) : pc.pol;
  const person = pid !== null ? st.pp?.p[pid] : undefined;
  // 実在の人物には方針を付けない（傾きは架空の人物だけ）
  const tilt = person?.s === 'g' ? tiltFor(st, pc.iso) : null;
  const reg = regimeOf(pc.iso, pc.feat);
  const nextBody = () => ({ body: reg.cong ? '党大会・中央の会議' : pc.gov.kind === 'monarch' ? '王位継承・内閣の任命' : '指導部の会議', d: pc.congress ?? day + YEAR * (reg.game.cong ?? 5) });
  if (!c.lead) { c.lead = { p: pid, d: top?.d ?? day, v: v8Of(base, tilt), prev: v8Of(base, tilt), mode: 'keep', steps: [], kept: [], changed: [], next: nextBody() }; c.cg = pc.congress; return; }
  const L = c.lead;
  const congressHeld = c.cg !== pc.congress && c.cg !== undefined;
  c.cg = pc.congress;
  if (pid !== L.p || (top?.ac ? 1 : 0) !== (L.ac ? 1 : 0)) {
    const prev = L.v;
    let nv = v8Of(base, tilt).map((x) => r2(clamp(x + (person?.s === 'g' ? gauss(r) * 0.12 : 0), -1, 1)));
    let mode: LeaderPlan['mode'];
    if (top?.ac) { mode = 'acting'; nv = [...prev]; }
    else {
      const diffs = nv.map((x, i) => Math.abs(x - prev[i])).sort((a, b) => b - a);
      const mag = (diffs[0] + diffs[1] + diffs[2]) / 3;
      mode = mag < 0.1 ? 'inherit' : mag < 0.25 ? 'gradual' : 'shift';
      if (reg.coll && mode === 'shift') { mode = 'collective'; nv = nv.map((x, i) => r2(prev[i] + (x - prev[i]) * 0.6)); }
    }
    startPlan(c, pid, day, nv, prev, mode, !!top?.ac, nextBody());
    pc.ev.push({ d: day, k: 'leadplan', t: `指導部の交代：${LEAD_MODE[mode]}（政策の転換は人事・計画・予算の順に段階的に。ゲーム内の推定）`, imp: 2, tone: 'neu' });
    return;
  }
  if (congressHeld) {
    // 続投：危機なら修正、平時は維持
    const rec = v && (v.phase === 'recession' || v.phase === 'depression' || v.phase === 'crisis' || v.growth < (v.def.pot ?? 2) - 2);
    const nv = rec ? L.v.map((x, i) => r2(clamp(x + (i === 3 ? -0.2 : i === 2 ? 0.12 : 0), -1, 1))) : [...L.v];
    startPlan(c, pid, day, nv, L.v, rec ? 'fix' : 'keep', false, nextBody());
    pc.ev.push({ d: day, k: 'leadplan', t: `党大会で指導部が続投：${rec ? '危機に対応して路線を一部修正' : '路線を維持'}（ゲーム内）`, imp: 1, tone: 'neu' });
  }
  // 段階の実行
  for (const s of L.steps) {
    if (s.done || s.d > day) continue;
    s.done = true;
    if (s.k === 'plan') planMeasures(st, ag, pc, L, day, h);
  }
  // 雇用が悪化したら一度だけ部分的な再緩和
  if (v && !L.reease && (L.mode === 'shift' || L.mode === 'gradual' || L.mode === 'collective') && L.v[3] - L.prev[3] > 0.1 && v.unemp > v.def.unemp + 1.5 && day - L.d > YEAR * 0.5) {
    L.reease = true;
    const def = POLICY_MAP.P16;
    const m: Measure = { id: ag.nid++, iso: pc.iso, pk: 'P16', src: 'leader', party: [...pc.gov.parties], val: def.val[0], dur: 2 * YEAR, d0: day, from: day, st: 'agreed', cost: r3(def.cost * def.val[0] / def.val[1]), fund: 'bond', prio: 1, ev: [[day, '雇用の悪化を受けて、部分的な再緩和（インフラの小規模な追加）']], key: '' };
    m.key = `${pc.iso}:m${m.id}`;
    ag.ms.push(m);
    allocBudget(st, ag, pc, day, true, [m], v);
  }
}
export const LEAD_MODE: Record<LeaderPlan['mode'], string> = { keep: '続投・路線の維持', fix: '続投・危機への対応で修正', inherit: '新任・前任の路線を継承', gradual: '新任・段階的な改革', shift: '新任・大きな転換', collective: '集団指導による妥協（転換は小さめ）', acting: '代行（正式な後任の選出まで路線は変えない）' };
function startPlan(c: CtyAg, pid: number | null, day: number, v: number[], prev: number[], mode: LeaderPlan['mode'], ac: boolean, next: LeaderPlan['next']) {
  const kept: number[] = [], changed: number[] = [];
  v.forEach((x, i) => (Math.abs(x - prev[i]) >= 0.08 ? changed : kept).push(i));
  const steps: LeaderPlan['steps'] = mode === 'acting' || mode === 'keep' || mode === 'inherit' ? [{ k: 'speech', d: day, done: true }] : [
    { k: 'speech', d: day, done: true }, { k: 'staff', d: day + 20, done: false }, { k: 'plan', d: day + 60, done: false }, { k: 'budget', d: day + 140, done: false }, { k: 'local', d: day + YEAR, done: false },
  ];
  c.lead = { p: pid, d: day, ...(ac ? { ac: true } : {}), v, prev, mode, steps, kept, changed, next };
}
/** 計画の改定：変化の大きい分野から施策を作る（党が決めるので議会の採決は形式）。債務の抑制へ転じたら大型の計画を見直す */
function planMeasures(st: PolState, ag: AgState, pc: PCountry, L: LeaderPlan, day: number, h: PolHost) {
  const d = L.v.map((x, i) => x - L.prev[i]);
  const order = d.map((x, i) => [Math.abs(x), i, x] as [number, number, number]).filter((x) => x[0] >= 0.1).sort((a, b) => b[0] - a[0]).slice(0, 3);
  order.forEach(([mag, ax, x], rank) => {
    const pk = AX8[ax].pk.find((p) => p[1] === Math.sign(x))?.[0];
    const def = pk ? POLICY_MAP[pk] : undefined;
    if (!def || (def.dir !== Math.sign(x) * (AX8[ax].pk.find((p) => p[0] === pk)?.[1] ?? 1) && false)) return;
    if (x < 0 && ax === 7) return; // 安全保障の縮小は施策を作らない（既存の施策の見直しに任せる）
    const val = Math.max(def.val[0], roundTo(def.val[1] * clamp(mag / 0.3, 0.4, 1.5), def.step));
    const m: Measure = { id: ag.nid++, iso: pc.iso, pk: def.id, src: 'leader', party: [...pc.gov.parties], val, dur: def.years * YEAR, d0: day, from: day + 20, st: 'agreed', cost: r3(def.cost * val / def.val[1]), fund: def.cost > 0 ? 'bond' : 'rev', prio: rank + 1, ev: [[day, `計画の改定：「${AX8[ax].name}」を${x > 0 ? AX8[ax].plus : AX8[ax].minus}の方向へ`]], key: '' };
    m.key = `${pc.iso}:m${m.id}`;
    ag.ms.push(m);
  });
  if (d[3] >= 0.1) withR(ag, (r) => transition(st, ag, pc, day, r, h, 'leader', L.v.length ? leaderWant(pc, L) : undefined));
}
/** 指導部の優先分野を36分野の向きに戻す（見直しの判断用） */
function leaderWant(pc: PCountry, L: LeaderPlan): number[] {
  const w = [...pc.pol];
  AX8.forEach((ax, a) => { for (const [k, x] of Object.entries(ax.w)) { const i = DIM_IDX[k as keyof typeof DIM_IDX]; w[i] = clamp(w[i] + (L.v[a] - L.prev[a]) * (x ?? 0) * 150, -100, 100); } });
  return w;
}

// ========================= 週次の世論との接続 =========================
/** politics/sim.ts の weekly から：政党ごとの公約と実績による支持の押し上げ（対数）。乱数なし */
export function agShift(st: PolState, pc: PCountry, ps: Party[], v: CountryView | undefined): Record<string, number> | null {
  const ag = st.ag;
  if (!ag || pc.comp !== 2) return null;
  const c = ag.c[pc.iso];
  if (!c) return null;
  // 公約が投票先を動かすのは選挙までの期間（選挙の後は政府の方針として施策・評価に移る）
  const camp = c.ekd !== undefined && c.ekd >= st.last;
  // 選挙までの期間でなければ、家計の実績だけなので20日に1回作り直す（間は前の値）
  if (!camp && c.sh && (st.last + hashDay(pc.iso)) % MONTH >= WEEKN) return c.sh;
  const { sh } = partyShift(st, ag, pc, ps, v, camp ? (idxOf(ag).pl.get(pc.iso) ?? []).filter((x) => x.e === c.ek) : []);
  c.sh = sh;
  return sh;
}
/** 開票の投票率（集団の投票率から。小さな揺らぎは politics の乱数の値をそのまま使う） */
export function agTurnout(st: PolState, pc: PCountry, x: number, v: CountryView | undefined): number | null {
  const ag = st.ag;
  if (!ag || pc.comp !== 2) return null;
  return Math.round(clamp(turnoutOf(st, ag, pc, v) + (x - 0.5) * 8, 25, 95));
}

// ========================= 整理（セーブの大きさ） =========================
function prune(st: PolState, ag: AgState, day: number) {
  // 主要国以外：選挙が終わり組閣した後は、政権に入らなかった政党の公約（施策にならなかったもの）を消す。施策の経過は短く
  const usedPl = new Set(ag.ms.map((m) => m.pl).filter(Boolean));
  ag.pl = ag.pl.filter((x) => {
    if (isTop(st, x.iso) || x.el === undefined || usedPl.has(x.id)) return true;
    const pc = st.c[x.iso];
    return !pc || pc.talks !== null || pc.gov.parties.includes(x.party);
  });
  for (const m of ag.ms) if (!isTop(st, m.iso) && m.ev.length > 2) m.ev.splice(1, m.ev.length - 2);
  const keepEl = new Map<string, Set<string>>();
  for (const pl of ag.pl) { const s = keepEl.get(pl.iso) ?? new Set(); s.add(pl.e); keepEl.set(pl.iso, s); }
  const keep = new Set<string>();
  for (const [iso, s] of keepEl) { const arr = [...s].sort((a, b) => +b.split(':')[2] - +a.split(':')[2]); for (const e of arr.slice(0, isTop(st, iso) ? 2 : 1)) keep.add(e); }
  const live = new Set(ag.ms.filter((m) => !['failed', 'lapsed', 'withdrawn', 'none'].includes(m.st) || day - m.d0 < YEAR * 3).map((m) => m.pl).filter(Boolean));
  ag.pl = ag.pl.filter((x) => keep.has(x.e) || live.has(x.id));
  // 恒久の施策は施行から4年たてば記録を畳む（法律と水準の内訳は残る。需要の効果・契約のあるものは残す）
  const fold = new Set<Measure>();
  for (const m of ag.ms) if ((m.st === 'done' || m.st === 'partial') && m.de !== undefined && m.du !== undefined && m.du - m.de >= 15 * YEAR && day - m.de > 4 * YEAR && !m.dec && !m.ctr) { fold.add(m); delete ctyOf(ag, m.iso).ex[m.key]; }
  if (fold.size) ag.ms = ag.ms.filter((m) => !fold.has(m));
  const LA = lawMap(st);
  ag.ms = ag.ms.filter((m) => !['failed', 'lapsed', 'withdrawn', 'none', 'done'].includes(m.st) || day - (m.du ?? m.d0) < YEAR * (isTop(st, m.iso) ? 4 : 2) || (m.st === 'done' && m.law !== undefined && LA.has(m.law)));
  const dk = new Map<string, number>();
  for (let i = ag.deals.length - 1; i >= 0; i--) { const d = ag.deals[i]; const n = (dk.get(d.iso) ?? 0) + 1; dk.set(d.iso, n); if (n > (isTop(st, d.iso) ? 2 : 1)) ag.deals.splice(i, 1); }
  for (const c of Object.values(ag.c)) for (const k of Object.keys(c.ex)) if (Math.abs(c.ex[k]) < 0.01) delete c.ex[k];
}

export const _agInternals = { genPledges, makeDeal, transition, allocBudget, bills, leaderTick, planMeasures, weeklyCty, reprice, applyRepeal, startPlan };
