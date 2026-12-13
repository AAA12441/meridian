// 政治家・指導者交代・世代交代のシミュレーション（v30.1）
// ・政治の1日の処理（polDay）の最後に1日1回（pplDay）。人物の状態の更新は国ごとに月1回・年1回（日をずらして分散）。
//   指導者の交代は出来事（選挙・党首選挙・党大会・不信任・引退など）から起こす（イベント駆動）
// ・乱数は人物専用（pp.rs）。政治・世界経済・メインの乱数列は使わない
// ・実在の人物：基準日時点の役職だけを持ち、能力値・性格・個人の政策方針は持たない。続投・再選・制度上の自動的な継承（副大統領の昇格・王位継承）はありうるが、
//   新しい役職を争う候補にはしない。引退・辞任などはゲーム内の架空の出来事と明示する。死亡させない
// ・架空の人物：国の言語に合わせた名前・生年・経歴・能力・政策方針を持ち、地方 → 国会・党幹部 → 大臣 → 党首候補 → 国家指導者と経験を積む
import { SeededRng, gauss } from '../../rng';
import { DIM_IDX, DIMS, fxScore, hash01, mktScore, vecOf } from '../dims';
import { dayOfYm, policyOf } from '../init';
import type { PCountry, Party, PolState } from '../types';
import { leaderOf } from '../data_parties';
import { realKey, realRows, type RealRow } from './data_real';
import { femaleShare, makeName } from './names';
import { FAC_DEFS, MINISTERS, OFFICE_SHORT, REALM, REGIMES, cbRule, execOffice, facKindsFor, facVec, gdpRank, hosTerm, isMonarchy, officeSet, officeTitle, regimeOf } from './rules';
import type { CarRow, Fac, FacKind, LRec, OfficeKey, Ofc, PeopleState, Pend, Person } from './types';

const MONTH = 20, YEAR = 240;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const r1 = (x: number) => Math.round(x * 10) / 10;

/** 政治側から渡す道具（記録・通知・ニュース・経済の指標・分裂の実行） */
export interface PplCtx {
  log(pc: PCountry, day: number, k: string, t: string, imp: 1 | 2 | 3, tone: 'pos' | 'neg' | 'neu'): void;
  notify(iso: string, key: string, text: string, tone: 'pos' | 'neg' | 'neu' | 'gold', path: string, big: boolean): void;
  news(iso: string, title: string, body: string, imp: 1 | 2 | 3): void;
  econ(iso: string): [number, number, number, number];
  phase(iso: string): string;
  top(iso: string): boolean;
  big(iso: string): boolean;
  split(pc: PCountry, p: Party): Party | null;
  homeShock(stk: number): void;
}
const NO_CTX: PplCtx = { log() {}, notify() {}, news() {}, econ: () => [0, 0, 0, 0], phase: () => 'normal', top: () => false, big: () => false, split: () => null, homeShock() {} };

// ========================= 乱数 =========================
let CUR: { pp: PeopleState; r: SeededRng } | null = null;
export function pplBegin(pp: PeopleState) { CUR = { pp, r: new SeededRng(pp.rs) }; }
export function pplEnd() { if (CUR) { CUR.pp.rs = CUR.r.s; CUR = null; } }
function withR<T>(pp: PeopleState, fn: (r: SeededRng) => T): T {
  if (CUR && CUR.pp === pp) return fn(CUR.r);
  const r = new SeededRng(pp.rs);
  const out = fn(r);
  pp.rs = r.s;
  return out;
}

// ========================= 索引（保存しない） =========================
const IDX = new WeakMap<PeopleState, { n: number; c: Map<string, Person[]>; names: Map<string, Set<string>>; hold: Map<number, string[]> }>();
let VER = 0;
function bump(pp: PeopleState) { const x = IDX.get(pp); if (x) x.n = -1; VER++; }
function idx(pp: PeopleState) {
  let x = IDX.get(pp);
  if (!x || x.n < 0) {
    const c = new Map<string, Person[]>(), names = new Map<string, Set<string>>();
    for (const p of Object.values(pp.p)) {
      (c.get(p.c) ?? c.set(p.c, []).get(p.c)!).push(p);
      if (p.s !== 'u') (names.get(p.c) ?? names.set(p.c, new Set()).get(p.c)!).add(nameOf(p));
    }
    x = { n: 1, c, names, hold: new Map() };
    IDX.set(pp, x);
  }
  return x;
}
export const peopleOf = (pp: PeopleState, iso: string) => idx(pp).c.get(iso) ?? [];
/** 人物が就いている役職（国の役職と党首） */
export function holdings(pp: PeopleState, pid: number): string[] {
  const p = pp.p[pid];
  if (!p) return [];
  const out: string[] = [];
  const o = pp.o[p.c] ?? {};
  for (const [k, v] of Object.entries(o)) if (v?.p === pid) out.push(k);
  for (const [pt, v] of Object.entries(pp.pl)) if (v.p === pid) out.push(`pl:${pt}`);
  // 英連邦王国の元首（英国の国王）
  if (p.c === 'GB') for (const iso of REALM) if (pp.o[iso]?.hos?.p === pid && !out.includes('hos')) out.push('hos');
  return out;
}

export const ageOf = (p: Person, day: number) => (p.b === null ? null : (day - p.b) / YEAR);

// ========================= 架空の人物を作る =========================
/** 名前は保存せず、名前の種（ns）から作る（セーブの容量を抑える）。種の上位の桁はミドルネームの頭文字の番号 */
const NS = 1 << 30;
const MID = 'ABCDEFGHJKLMNPRSTW';
const NAME_CACHE = new Map<string, string>();
const h32 = (x: number, k: number) => { let h = Math.imul(x ^ (k * 0x9e3779b1), 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
/** 名前は人物 id と試行の番号 ns から決まる（セーブには ns だけ。ほとんどの人は 0 なので省く） */
export function nameFromSeed(iso: string, sex: 'm' | 'f', id: number, ns = 0): string {
  const key = `${iso}${sex}${id}:${ns}`;
  let n = NAME_CACHE.get(key);
  if (n) return n;
  const base = Math.floor(h32(id * 131 + (ns % 64), 7) * NS), k = ns < 40 ? 0 : 1 + (ns % MID.length);
  n = makeName(iso, sex, h32(base, 1), h32(base, 2), h32(base, 3));
  if (k > 0) n = n.includes('・') ? n.replace('・', `・${MID[(k - 1) % MID.length]}・`) : `${n}${k + 1}`;
  NAME_CACHE.set(key, n);
  return n;
}
function uniqueName(pp: PeopleState, iso: string, sex: 'm' | 'f', id: number): number {
  const set = idx(pp).names.get(iso) ?? idx(pp).names.set(iso, new Set()).get(iso)!;
  // 組み合わせが尽きたときは、ミドルネームの頭文字を足す（日本語の名前の国は番号）
  for (let k = 0; k < 400; k++) {
    const n = nameFromSeed(iso, sex, id, k);
    if (!set.has(n)) { set.add(n); return k; }
  }
  return 399;
}

interface GenOpt { party: string | null; tier: number; age: [number, number]; tech?: boolean; sex?: 'm' | 'f' }
export function genPerson(pp: PeopleState, st: PolState, iso: string, day: number, r: SeededRng, o: GenOpt): Person {
  const sex = o.sex ?? (r.next() < femaleShare(iso) ? 'f' : 'm');
  const age = o.age[0] + r.next() * (o.age[1] - o.age[0]);
  const b = day - Math.round(age * YEAR);
  const party = o.party ? st.p[o.party] : null;
  const base = party?.p ?? st.c[iso]?.want ?? [0, 0, 0, 0.5, 0];
  const v = base.map((x, i) => r1(clamp(x + gauss(r) * 0.35, i === 3 ? 0 : -2, 2))) as Person['v'];
  const t = o.tier;
  const xp = Math.round(clamp([1, 6, 12, 18, 24][t] + gauss(r) * 3, 0, Math.max(0, age - 22)) * 10);
  const p: Person = {
    i: pp.nid, c: iso, s: 'g', ns: uniqueName(pp, iso, sex, pp.nid++), b, x: sex, p: o.party, f: 0, t, xp,
    u: Math.round(20 + r.next() * 25 + t * 4), q: Math.round(25 + r.next() * 30 + t * 6), st: 'a', car: [], v, ...(o.tech ? { tech: 1 as const } : {}),
  };
  // 架空の経歴（生成より前の分）：政界に入った日と、そのときの段階だけを持ち、細かな経歴は画面で作る（careerSteps。年齢と矛盾しない）
  const start = Math.min(b + Math.round((25 + r.next() * 8) * YEAR), day - Math.round(p.xp / 10 * YEAR), day - 1);
  if (age >= 23) p.car.push([Math.max(b + Math.round(22 * YEAR), start), o.tech ? 'tech' : 'hist', String(t)]);
  if (party && pp.fc[party.id]?.length) p.f = pickFac(pp.fc[party.id], r);
  pp.p[p.i] = p;
  const x = idx(pp);
  (x.c.get(iso) ?? x.c.set(iso, []).get(iso)!).push(p);
  return p;
}
function pickFac(fs: Fac[], r: SeededRng): number {
  const tot = fs.reduce((a, f) => a + f.w, 0) || 1;
  let x = r.next() * tot;
  for (const f of fs) if ((x -= f.w) < 0) return f.i;
  return fs[0].i;
}
function placeholder(pp: PeopleState, iso: string, party: string | null): Person {
  const p: Person = { i: pp.nid++, c: iso, s: 'u', b: null, x: null, p: party, f: 0, t: 2, xp: 0, u: 0, q: 0, st: 'a', car: [] };
  pp.p[p.i] = p;
  const x = idx(pp);
  (x.c.get(iso) ?? x.c.set(iso, []).get(iso)!).push(p);
  return p;
}

/** 能力値（架空の人物だけ。人物 id とシードから決まる基礎の値に、経験による伸びを足す。0〜100） */
export function abilities(p: Person): { lead: number; nego: number; exec: number; flex: number } | null {
  if (p.s !== 'g') return null;
  const k = `${p.c}${p.i}`;
  const g = (j: number) => 40 + hash01(k, j) * 22 + hash01(k, j + 10) * 12;
  const ex = Math.min(14, p.xp / 10 * 0.6);
  return { lead: Math.round(clamp(g(1) + ex, 5, 99)), nego: Math.round(clamp(g(2) + ex * 0.8, 5, 99)), exec: Math.round(clamp(g(3) + ex * 0.7, 5, 99)), flex: Math.round(clamp(g(4) - ex * 0.3, 5, 99)) };
}

// ========================= 初期化 =========================
const ymDay = (start: number, ym: string | null) => (ym ? dayOfYm(start, ym.length === 4 ? `${ym}-07` : ym)! : null);
/** 開始時点の任期の回数（制度上の数え方による。開発時の資料） */
const INIT_TERMS: Record<string, number> = { US: 2, BR: 2, TR: 2, ZA: 2, FR: 2, DE: 2, AT: 2, IT: 2, CN: 3, CU: 2, RU: 1 };

export function newPeople(st: PolState, seed: number, day: number, econ: (iso: string) => [number, number, number, number]): PeopleState {
  const pp: PeopleState = { v: 1, rs: new SeededRng((seed ^ 0x70706c) >>> 0 || 11).s, nid: 1, nf: 1, p: {}, o: {}, pl: {}, fc: {}, h: {}, q: {}, start: day, last: day };
  const r = new SeededRng(pp.rs);
  const real = realRows();
  const byKey = new Map<string, Person>();
  const realPerson = (row: RealRow, party: string | null): Person => {
    const key = realKey(row.iso, row.name);
    const hit = byKey.get(key);
    if (hit) return hit;
    const p: Person = { i: pp.nid++, c: row.iso, s: 'r', k: key, n: row.name, b: ymDay(st.start, row.birth), x: row.sex, p: party, f: 0, t: 2, xp: 0, u: 0, q: 0, st: 'a', car: [] };
    pp.p[p.i] = p; byKey.set(key, p);
    return p;
  };
  for (const pc of Object.values(st.c)) {
    const iso = pc.iso;
    const offs: Partial<Record<OfficeKey, Ofc>> = {};
    pp.o[iso] = offs;
    pp.h[iso] = [];
    const lead = pc.gov.parties[0] ?? null;
    // 派閥（政党ごとの資料がある政党とゲーム内の政党。勢力の合計にはつくらない）
    for (const p of Object.values(st.p)) if (p.iso === iso && p.alive && !p.bloc && p.sup >= 1.5) makeFactions(pp, p, r);
    const rows = real.filter((x) => x.iso === iso);
    const lr = leaderOf(iso);
    for (const o of officeSet(iso)) {
      const row = rows.find((x) => x.offices.includes(o));
      const partyOf = (code: string | null | '') => (code === '' ? (o === 'hos' ? pc.gov.pres ?? lead : lead) : code === null ? null : st.p[`${iso}-${code}`] ? `${iso}-${code}` : o === 'hos' ? pc.gov.pres ?? lead : lead);
      let person: Person;
      let since = day;
      if (row) {
        // 首脳の名前が「不明」の国（組閣中など）は仮置き
        if (/^不明/.test(row.name)) person = placeholder(pp, iso, partyOf(''));
        else { person = realPerson(row, partyOf(row.party)); since = ymDay(st.start, row.since) ?? day; }
      } else if (REALM.has(iso) && o === 'hos') continue; // 英国の国王（後でつなぐ）
      else if (o === 'hog' && lr && /^不明/.test(lr.hog)) person = placeholder(pp, iso, lead);
      else person = placeholder(pp, iso, o === 'cb' || o === 'heir' || (o === 'hos' && isMonarchy(iso)) ? null : o === 'hos' ? pc.gov.pres ?? lead : lead);
      const ofc: Ofc = { p: person.i, d: since };
      if (person.s === 'r') {
        const n = o === 'hos' ? INIT_TERMS[iso] ?? 1 : 1;
        if (n > 1) ofc.n = n;
      }
      ofc.e = termEnd(pc, o, since, ofc.n ?? 1, day, r);
      offs[o] = ofc;
      if (person.s === 'r') { person.car.push([since, o]); person.t = Math.max(person.t, o === 'hos' || o === 'hog' || o === 'sec' ? 4 : 2); }
      if (o === 'hos' || o === 'hog' || o === 'sec' || o === 'cb') openRec(pp, st, pc, o, person, since, '開始時点の在任者', econ(iso));
    }
    // 党首（政党ごとの資料がある政党・ゲーム内の政党。議院内閣制の首相は与党第一党の党首とみなす。インドは除く）
    for (const p of Object.values(st.p)) {
      if (p.iso !== iso || !p.alive || p.bloc) continue;
      const hog = offs.hog ? pp.p[offs.hog.p] : null;
      const parlLead = pc.feat.includes('P') && !pc.feat.includes('S') && iso !== 'IN' && p.id === lead && hog && hog.s === 'r' && hog.p === p.id;
      if (parlLead) pp.pl[p.id] = { p: hog!.i, d: offs.hog!.d };
      else pp.pl[p.id] = { p: placeholder(pp, iso, p.id).i, d: day };
    }
    // 将来の指導者候補（架空の人物）
    seedPool(pp, st, pc, day, r);
  }
  // 英連邦王国の元首は英国の国王と同じ人物
  const king = pp.o.GB?.hos;
  if (king) for (const iso of REALM) if (pp.o[iso]) pp.o[iso].hos = { ...king };
  pp.rs = r.s;
  return pp;
}

/** 任期満了の予定日（任期のある役職だけ）。開始時点は就任日と任期の回数から */
function termEnd(pc: PCountry, o: OfficeKey, since: number, n: number, day: number, r: SeededRng): number | null {
  if (o === 'hos') {
    if (isMonarchy(pc.iso) || pc.comp === 0 && !pc.feat.includes('O')) return null;
    if (pc.pres) return pc.pres.next; // 直接選挙の大統領は選挙の日
    if (pc.feat.includes('O')) return null; // 党大会・国家機関の選任に合わせる
    const t = hosTerm(pc.iso, null);
    let e = since + Math.round(t.years * YEAR) * Math.max(1, t.limit === null ? 1 : n);
    if (t.limit === null || !t.known) e = since + Math.round(t.years * YEAR);
    while (e <= day) e += Math.round(t.years * YEAR);
    return e;
  }
  if (o === 'cb') {
    const c = cbRule(pc.iso, pc.feat);
    if (!c.years) return null;
    let e = since + Math.round(c.years * YEAR);
    while (e <= day) e += Math.round(c.years * YEAR) + Math.round(r.next() * 0);
    return e;
  }
  if (o === 'vp' && pc.pres) return pc.pres.next;
  return null;
}

function makeFactions(pp: PeopleState, p: Party, r: SeededRng) {
  const kinds = facKindsFor(p.p);
  const n = p.sup >= 15 ? 3 + (r.next() < 0.5 ? 1 : 0) : p.sup >= 5 ? 2 + (r.next() < 0.4 ? 1 : 0) : 2;
  const pick: FacKind[] = [];
  for (const k of kinds) { if (pick.length >= n) break; if (r.next() < 0.75 || kinds.length - kinds.indexOf(k) <= n - pick.length) pick.push(k); }
  const ws = pick.map(() => 0.5 + r.next());
  const tot = ws.reduce((a, x) => a + x, 0);
  pp.fc[p.id] = pick.map((k, j) => { const w = Math.round(ws[j] / tot * 100); return { i: pp.nf++, k, w, w0: w }; });
}

/** 候補の目標の人数（主要国は多め。経済規模の小さい国は少なめにして容量を抑える） */
// 候補の人数。主要国以外は少なくし、足りないときはその場で作る（choose）
function poolTarget(iso: string, pc: PCountry): number { const rk = gdpRank(iso); return rk < 25 ? 6 : rk < 60 ? 2 : 1; }
function seedPool(pp: PeopleState, st: PolState, pc: PCountry, day: number, r: SeededRng) {
  const n = poolTarget(pc.iso, pc);
  const parties = candParties(st, pc);
  for (let k = 0; k < n; k++) {
    const party = parties[k % parties.length] ?? null;
    const tier = k === 0 ? 3 : k < 3 ? 2 : k < n - 1 ? 1 : 0;
    const age: [number, number] = tier === 3 ? [48, 66] : tier === 2 ? [42, 62] : tier === 1 ? [34, 55] : [27, 40];
    genPerson(pp, st, pc.iso, day, r, { party, tier, age });
  }
}
/** 候補を出す政党：与党（先頭を多め）と主な野党。一党支配の国は支配政党 */
function candParties(st: PolState, pc: PCountry): (string | null)[] {
  const alive = Object.values(st.p).filter((p) => p.iso === pc.iso && p.alive).sort((a, b) => b.sup - a.sup);
  const g = pc.gov.parties.filter((id) => st.p[id]?.alive);
  if (pc.comp === 0) return g.length ? [g[0]] : alive.length ? [alive[0].id] : [null];
  const opp = alive.filter((p) => !g.includes(p.id)).slice(0, 2).map((p) => p.id);
  const lead = g[0] ?? alive[0]?.id ?? null;
  return [lead, opp[0], lead, g[1], opp[1]].filter((x): x is string => !!x).concat(lead ? [] : [null as unknown as string]);
}
/** 役職を空ける（記録を閉じる） */
function drop(pp: PeopleState, pc: PCountry, o: OfficeKey, day: number, why: string, ctx: PplCtx) {
  const of = pp.o[pc.iso]?.[o];
  if (!of) return;
  if (o === 'hos' || o === 'hog' || o === 'sec' || o === 'cb') closeRec(pp, pc.iso, o, of.p, day, why, ctx.econ(pc.iso));
  const p = pp.p[of.p];
  if (p) car(p, [day, `-${o}`, why]);
  delete pp.o[pc.iso][o];
}
/** 退任の理由から、引退か一時的に離れるか */
const kindOf = (p: Person, day: number): 'r' | 'o' | 'd' => (/死去/.test(p.rs ?? '') ? 'd' : p.s !== 'g' || /引退|健康|高齢|退位|ゲーム内/.test(p.rs ?? '') || (ageOf(p, day) ?? 70) >= 68 ? 'r' : 'o');

// ========================= 記録 =========================
function openRec(pp: PeopleState, st: PolState, pc: PCountry, o: OfficeKey | 'pl', p: Person, day: number, why: string, e: [number, number, number, number], pt?: string) {
  // 党首の歴代は経済規模の上位25か国、中央銀行は上位40か国だけ記録する（容量。元首・首脳・党の最高職はすべての国で残す）
  if ((o === 'pl' && gdpRank(pc.iso) >= 25) || (o === 'cb' && gdpRank(pc.iso) >= 40)) return;
  const h = (pp.h[pc.iso] ??= []);
  h.push({ o, ...(pt ? { pt } : {}), p: p.i, d0: day, d1: null, w0: why, w1: '', e0: e, e1: null, law: [] });
  trimRec(h, pc.iso);
  void st;
}
function closeRec(pp: PeopleState, iso: string, o: OfficeKey | 'pl', pid: number, day: number, why: string, e: [number, number, number, number], pt?: string) {
  const h = pp.h[iso];
  if (!h) return;
  for (let i = h.length - 1; i >= 0; i--) {
    const x = h[i];
    if (x.o === o && x.p === pid && x.d1 === null && (o !== 'pl' || x.pt === pt)) { x.d1 = day; x.w1 = why; x.e1 = e; return; }
  }
}
/** 歴代の記録の上限：経済規模の上位60か国の元首・首脳・党の最高職は消さない（ほかの国は各16件）。党首は24件、中央銀行は8件まで（古い順に整理） */
function trimRec(h: LRec[], iso: string) {
  const lim: Record<string, number> = gdpRank(iso) < 60 ? { pl: 24, cb: 8 } : { pl: 24, cb: 8, hos: 16, hog: 16, sec: 16 };
  for (const [o, n] of Object.entries(lim)) {
    let c = h.filter((x) => x.o === o && x.d1 !== null).length;
    for (let i = 0; i < h.length && c > n; i++) if (h[i].o === o && h[i].d1 !== null) { h.splice(i, 1); i--; c--; }
  }
}
function car(p: Person, row: CarRow) {
  // 再任は役職の回数で分かるので残さない。選挙の結果は主要国の人だけ、直近の4回まで
  if (row[1] === 're' || (row[1] === 'el' && gdpRank(p.c) >= 25)) return;
  // 経済規模の上位60か国以外は、元首・首脳・党の最高職・王位継承者と政界の出入りだけを経歴に残す（容量）
  if (gdpRank(p.c) >= 60 && !/^-?(hos|hog|sec|heir)$|^(hist|tech|out|back)$/.test(row[1])) return;
  if (row.length > 2 && (row[2] === null || row[2] === undefined)) row = [row[0], row[1]];
  if (row[1] === 'el') { const els = p.car.filter((x) => x[1] === 'el'); if (els.length >= 4) p.car.splice(p.car.indexOf(els[0]), 1); }
  p.car.push(row);
  // 長い経歴は古い細かな行（選挙・派閥の移動など）から整理する
  if (p.car.length > 18) { const i = p.car.findIndex((x, j) => j > 0 && (x[1] === 'el' || x[1] === 'move' || x[1] === 'rs')); p.car.splice(i > 0 ? i : 1, 1); }
}

// ========================= 役職の交代 =========================
const LEAD_OFFICES = new Set<OfficeKey>(['hos', 'hog', 'sec']);
const TIER_OF: Partial<Record<OfficeKey, number>> = { hos: 4, hog: 4, sec: 4, vp: 3, fin: 2, econ: 2, for: 2, def: 2 };

interface AssignOpt { why: string; endWhy: string; e?: number | null; n?: number; ac?: boolean; quiet?: boolean; fr?: number | null }
/** 役職に人を就ける（前の人の記録を閉じ、経歴・通知・政策の変化・市場の反応まで） */
export function assign(pp: PeopleState, st: PolState, pc: PCountry, o: OfficeKey, pid: number, day: number, ctx: PplCtx, a: AssignOpt) {
  const iso = pc.iso;
  const offs = (pp.o[iso] ??= {});
  const prev = offs[o];
  const np = pp.p[pid];
  if (!np) return;
  if (prev && prev.p === pid) {
    // 再任・再選
    prev.n = (prev.n ?? 1) + 1; prev.e = a.e ?? prev.e ?? null; delete prev.ac;
    if (np.st === 'a') delete np.rs; // 退任の表明は取り消し
    car(np, [day, 're', o]);
    return;
  }
  const execO = execOffice(iso, pc.feat, pc.gov.pres === pc.gov.parties[0]);
  const isExec = o === execO;
  const oldTilt = isExec ? tiltOf(pp, st, pc) : undefined;
  const e = ctx.econ(iso);
  if (prev) {
    const op = pp.p[prev.p];
    if (op) { car(op, [day, `-${o}`, a.endWhy]); }
    if (o === 'hos' || o === 'hog' || o === 'sec' || o === 'cb') closeRec(pp, iso, o, prev.p, day, a.endWhy, e);
  }
  offs[o] = { p: pid, d: day, ...(a.e !== undefined ? { e: a.e } : {}), ...(a.n && a.n > 1 ? { n: a.n } : {}), ...(a.ac ? { ac: 1 as const } : {}) };
  if (np.st !== 'a') { np.st = 'a'; delete np.r; delete np.rs; }
  car(np, [day, o, a.ac ? '代行' : undefined]);
  np.t = Math.max(np.t, TIER_OF[o] ?? np.t);
  if (o === 'hos' || o === 'hog' || o === 'sec' || o === 'cb') openRec(pp, st, pc, o, np, day, a.why, e);
  // 英国の国王が替われば英連邦王国の元首も替わる
  if (iso === 'GB' && o === 'hos') for (const ri of REALM) if (pp.o[ri]) pp.o[ri].hos = { p: pid, d: day };
  // 人の入れ替わりで、ほかの役職と重なった人を整理（首脳が大臣を兼ねていた場合など）
  for (const k of MINISTERS) if (k !== o && offs[k]?.p === pid && (o === 'hog' || o === 'hos' || o === 'sec')) delete offs[k];
  if (a.quiet) return;
  const title = officeTitle(iso, o);
  const name = nameOf(np);
  const lead = LEAD_OFFICES.has(o);
  const imp: 1 | 2 | 3 = lead && isExec ? 3 : lead ? 2 : o === 'fin' || o === 'cb' || o === 'heir' ? 2 : 1;
  const why = a.why ? `（${a.why}）` : '';
  ctx.log(pc, day, 'leader', `${title}に${name}が就任${a.ac ? '（代行）' : ''}${why}`, imp, 'neu');
  if (lead || o === 'fin' || o === 'econ' || o === 'cb' || o === 'heir') {
    const head = o === 'hos' && isMonarchy(iso) ? '王位継承' : `新しい${title}`;
    ctx.notify(iso, `${iso}:ld:${o}:${day}`, `${cty(iso)}：${head}　${name}${o === 'heir' ? 'が王位継承者に' : 'が就任'}${a.ac ? '（代行）' : ''}`, lead ? 'gold' : 'neu', `/politics/p/${pid}`, lead && isExec && ctx.big(iso));
    if (lead && ctx.top(iso)) ctx.news(iso, `${cty(iso)}の${title}に${name}`, `${name}が${title}に就任した${why}。${np.s === 'g' ? '架空の人物で、' : ''}ゲーム内の架空の出来事。`, isExec ? 3 : 2);
  }
  if (isExec) execChanged(pp, st, pc, day, prev?.p ?? null, pid, a.fr ?? null, oldTilt, ctx);

}
export const nameOf = (p: Person | undefined) => (!p ? '不明' : p.s === 'u' ? '（氏名不明）' : p.n ?? (p.s === 'g' ? nameFromSeed(p.c, p.x ?? 'm', p.i, p.ns ?? 0) : '不明'));
const CTY = new Map<string, string>();
import { WORLD_MAP } from '../../wx/world/registry';
const cty = (iso: string) => (CTY.get(iso) ?? CTY.set(iso, WORLD_MAP[iso]?.name ?? iso).get(iso)!);

/** 人を役職から外す（後任が決まるまでの空席を作らない処理は呼ぶ側で行う） */
function retirePerson(pp: PeopleState, p: Person, day: number, why: string, kind: 'o' | 'r' | 'd') {
  // 政界への復帰は経済規模の上位60か国の人だけ追う（ほかの国は引退として扱い、記録に残らない人は後で消す）
  if (kind === 'o' && (gdpRank(p.c) >= 60 || p.s !== 'g')) kind = 'r';
  p.st = kind; p.r = day; p.rs = why;
  // 引退・死去は r・rs で分かるので経歴の行にしない（政界を離れて戻るかもしれない人だけ行を残す）
  if (kind === 'o') car(p, [day, 'out', why]);
  // 党首も降りる
  for (const [pt, v] of Object.entries(pp.pl)) if (v.p === p.i) { v.p = -1; void pt; }
}

// ========================= 指導者が替わったとき：政策・市場 =========================
function zeros() { return new Array(DIMS.length).fill(0); }
/** 政府の方針への指導者の影響（個人の方針・党の派閥・経済担当の大臣）。実在の人物は個人の方針を持たない */
export function tiltOf(pp: PeopleState, st: PolState, pc: PCountry): number[] {
  const t = zeros();
  const offs = pp.o[pc.iso] ?? {};
  const ex = offs[execOffice(pc.iso, pc.feat, pc.gov.pres === pc.gov.parties[0])];
  const person = ex ? pp.p[ex.p] : undefined;
  const party = st.p[pc.gov.parties[0]] ?? (person?.p ? st.p[person.p] : undefined);
  if (person?.s === 'g' && person.v && party) {
    const a = vecOf(person.v, `pv${person.i}`), b = vecOf(party.p, party.id);
    const lead = (abilities(person)?.lead ?? 50) / 100;
    for (let i = 0; i < t.length; i++) t[i] += (a[i] - b[i]) * (0.35 + lead * 0.3);
  }
  const fs = party ? pp.fc[party.id] : undefined;
  if (fs?.length) {
    const tot = fs.reduce((a, f) => a + f.w, 0) || 1;
    for (const f of fs) { const v = facVec(f.k); const w = f.w / tot * 0.45 + (person?.f === f.i ? 0.3 : 0); for (let i = 0; i < t.length; i++) t[i] += v[i] * w; }
  }
  for (const k of ['fin', 'econ'] as const) {
    const m = offs[k] ? pp.p[offs[k]!.p] : undefined;
    if (m?.s === 'g' && m.v && party) {
      const a = vecOf(m.v, `pv${m.i}`), b = vecOf(party.p, party.id);
      for (const d of (k === 'fin' ? ['fiscal', 'spend', 'vat', 'corpTax', 'incTax'] : ['dereg', 'subsidy', 'tariff', 'fta', 'semi', 'energy']) as (keyof typeof DIM_IDX)[]) t[DIM_IDX[d]] += (a[DIM_IDX[d]] - b[DIM_IDX[d]]) * 0.15;
    }
  }
  return t.map((x) => Math.round(clamp(x, -35, 35)));
}
/** 指導者による政策の傾き（法案の提出・党大会で使う） */
export function tiltFor(st: PolState, iso: string): number[] | null { return st.pp && st.c[iso] ? tiltOf(st.pp, st, st.c[iso]) : null; }

function execChanged(pp: PeopleState, st: PolState, pc: PCountry, day: number, prevPid: number | null, pid: number, fr: number | null, oldT: number[] | undefined, ctx: PplCtx) {
  const iso = pc.iso;
  const newT = tiltOf(pp, st, pc);
  const old = oldT ?? zeros();
  const base = policyOf(pc, st.p, iso);
  const actual = base.map((x, i) => x + newT[i]), prev = base.map((x, i) => x + old[i]);
  // 市場の予想：後継の手続きの本命の人物（決まっていなければ前任の方針が続くと予想）
  let expd = prev;
  if (fr && fr !== pid && pp.p[fr]) { const tmp = tiltWith(pp, st, pc, fr); expd = base.map((x, i) => x + tmp[i]); }
  else if (fr === pid) expd = actual;
  const surprise = fr === null ? 0.5 : fr === pid ? 0.15 : 0.7;
  withR(pp, (r) => {
    const rec = ctx.phase(iso);
    const stim = rec === 'recession' || rec === 'depression' || rec === 'crisis' ? (actual[DIM_IDX.spend] - prev[DIM_IDX.spend]) / 100 * 0.01 : 0;
    const stk = clamp((mktScore(actual) - mktScore(expd)) * 0.05 * surprise + (mktScore(actual) - mktScore(prev)) * 0.01 + stim + gauss(r) * 0.002 * surprise, -0.025, 0.025);
    const fx = clamp((fxScore(actual) - fxScore(expd)) * 0.03 * surprise + gauss(r) * 0.0015 * surprise, -0.015, 0.015);
    if (iso === 'JP') ctx.homeShock(stk);
    const pl = (pc.pulse ??= { stk: 0, fx: 0, ind: {} });
    pl.stk += stk; pl.fx += fx;
  });
  // 政策の路線：差の大きい分野の平均で、継続・段階的な見直し・大きな転換を決める（急に全部は変えない）
  const diffs = newT.map((x, i) => x - old[i]);
  const top = diffs.map((d, i) => [Math.abs(d), i]).sort((a, b) => b[0] - a[0]).slice(0, 5);
  const mag = top.reduce((a, x) => a + x[0], 0) / 5;
  const np = pp.p[pid];
  if (mag >= 12) {
    pc.pol = pc.pol.map((v, i) => Math.round(clamp(v + diffs[i] * 0.25, -100, 100)));
    const what = top.slice(0, 3).map(([, i]) => `${DIMS[i].name}を${diffs[i] > 0 ? DIMS[i].plus : DIMS[i].minus}`).join('・');
    ctx.log(pc, day, 'line', `新しい指導者（${nameOf(np)}）のもとで政策の路線を大きく見直し：${what}（段階的に実施）`, 2, 'neu');
    ctx.notify(iso, `${iso}:line:${day}`, `${cty(iso)}：政策の路線を大きく見直し（${what}）`, 'neu', `/politics/p/${pid}`, false);
  } else if (mag >= 5) ctx.log(pc, day, 'line', `新しい指導者のもとで一部の政策を段階的に見直し`, 1, 'neu');
  else ctx.log(pc, day, 'line', '新しい指導者は従来の政策をおおむね継続', 1, 'neu');
  void prevPid;
}
/** ある人が指導者になった場合の傾き（市場の予想用。状態は変えない） */
function tiltWith(pp: PeopleState, st: PolState, pc: PCountry, pid: number): number[] {
  const offs = pp.o[pc.iso];
  const k = execOffice(pc.iso, pc.feat, pc.gov.pres === pc.gov.parties[0]);
  const save = offs[k];
  offs[k] = { p: pid, d: 0 };
  const t = tiltOf(pp, st, pc);
  if (save) offs[k] = save; else delete offs[k];
  return t;
}

// ========================= 候補の選び方 =========================
function isFree(pp: PeopleState, p: Person) { return holdings(pp, p.i).length === 0; }
/** 指導者候補の点数（党内の支持・国民の支持・経験・能力・派閥・年齢。乱数を少し） */
export function candScore(pp: PeopleState, p: Person, day: number, noise = 0, r?: SeededRng): number {
  const a = abilities(p);
  const age = ageOf(p, day) ?? 60;
  let s = p.q * 0.4 + p.u * 0.25 + Math.min(30, p.xp / 10 * 1.2) + p.t * 8;
  if (a) s += (a.lead + a.nego) * 0.12 + a.exec * 0.05;
  if (p.p && p.f) { const f = pp.fc[p.p]?.find((x) => x.i === p.f); if (f) s += f.w * 0.15; }
  if (age > 72) s -= (age - 72) * 3; if (age < 36) s -= (36 - age) * 1.5;
  if (noise && r) s += gauss(r) * noise;
  return s;
}
/** 党内（またはその国の現役）から候補を選ぶ。実在の人物・仮置きは選ばない（新しい役職を争わせない） */
function candidates(pp: PeopleState, iso: string, party: string | null, day: number, minTier = 0, exclude: number[] = []): Person[] {
  return peopleOf(pp, iso).filter((p) => p.s === 'g' && p.st === 'a' && !p.tech && (party === undefined || p.p === party) && p.t >= minTier && !exclude.includes(p.i) && (ageOf(p, day) ?? 50) < 80 && (ageOf(p, day) ?? 50) >= 25 && !holdings(pp, p.i).includes('heir'));
}
function choose(pp: PeopleState, st: PolState, pc: PCountry, party: string | null, day: number, r: SeededRng, o: { minTier?: number; exclude?: number[]; free?: boolean; age?: [number, number]; noise?: number }): Person {
  let xs = candidates(pp, pc.iso, party, day, o.minTier ?? 1, o.exclude);
  if (o.free) xs = xs.filter((p) => isFree(pp, p));
  if (!xs.length) xs = candidates(pp, pc.iso, party, day, 0, o.exclude).filter((p) => !o.free || isFree(pp, p));
  if (!xs.length) {
    // 候補がいなければ、経験のある人物として新しく作る（突然の無名の人物にしないため、経歴を付ける）
    return genPerson(pp, st, pc.iso, day, r, { party, tier: Math.max(2, o.minTier ?? 2), age: o.age ?? [48, 64] });
  }
  return xs.map((p) => [p, candScore(pp, p, day, o.noise ?? 6, r)] as [Person, number]).sort((a, b) => b[1] - a[1])[0][0];
}
/** 本命（乱数なし。市場の予想と画面の「有力候補」に使う） */
export function frontrunner(pp: PeopleState, iso: string, party: string | null, day: number, exclude: number[] = []): Person | null {
  const xs = candidates(pp, iso, party, day, 1, exclude);
  return xs.map((p) => [p, candScore(pp, p, day)] as [Person, number]).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

// ========================= 党首 =========================
function setPartyLeader(pp: PeopleState, st: PolState, pc: PCountry, party: string, pid: number, day: number, why: string, endWhy: string, ctx: PplCtx, quiet = false) {
  const cur = pp.pl[party];
  const e = ctx.econ(pc.iso);
  if (cur && cur.p === pid) return;
  if (cur && cur.p > 0) { closeRec(pp, pc.iso, 'pl', cur.p, day, endWhy, e, party); const op = pp.p[cur.p]; if (op) car(op, [day, '-pl', endWhy]); }
  pp.pl[party] = { p: pid, d: day };
  const np = pp.p[pid];
  if (!np) return;
  if (np.p !== party) { np.p = party; np.f = pp.fc[party]?.length ? np.f : 0; }
  car(np, [day, 'pl', party]);
  np.t = Math.max(np.t, 3);
  openRec(pp, st, pc, 'pl', np, day, why, e, party);
  // 党首の派閥は影響力が増す
  const f = pp.fc[party]?.find((x) => x.i === np.f);
  if (f) { f.w += 8; normFac(pp.fc[party]); }
  const P = st.p[party];
  if (!quiet && P) {
    ctx.log(pc, day, 'pl', `${P.abbr}の新しい党首に${nameOf(np)}（${why}）`, pc.gov.parties[0] === party ? 2 : 1, 'neu');
    if (pc.gov.parties[0] === party || P.sup >= 15) ctx.notify(pc.iso, `${pc.iso}:pl:${party}:${day}`, `${cty(pc.iso)}：${P.abbr}の新党首に${nameOf(np)}`, 'neu', `/politics/p/${pid}`, false);
  }
  // 新しい党首は党の位置を少し自分の方針へ寄せる（架空の人物だけ）
  if (P && np.v) P.p = P.p.map((x, i) => r1(clamp(x + (np.v![i] - x) * 0.12, i === 3 ? 0 : -2, 2))) as Party['p'];
}
function normFac(fs: Fac[] | undefined) {
  if (!fs?.length) return;
  for (const f of fs) f.w = Math.max(3, f.w);
  const t = fs.reduce((a, f) => a + f.w, 0) || 1;
  for (const f of fs) f.w = Math.round(f.w / t * 100);
}
/** 党首を選ぶ（党首選挙など）。議院内閣制で政権の中心の政党なら首相も替わる */
export function leaderContest(pp: PeopleState, st: PolState, pc: PCountry, party: string, day: number, why: string, ctx: PplCtx, r: SeededRng, endWhy = why) {
  const cur = pp.pl[party];
  // 直近2年に党首を退いた人は候補にしない（すぐに返り咲く入れ替わりを防ぐ）
  const ex = [...(cur ? [cur.p] : []), ...peopleOf(pp, pc.iso).filter((p) => p.p === party && p.car.some((c) => c[1] === '-pl' && day - c[0] < 2 * YEAR)).map((p) => p.i)];
  const fr = frontrunner(pp, pc.iso, party, day, ex);
  const np = choose(pp, st, pc, party, day, r, { minTier: 1, exclude: ex, noise: 7 });
  setPartyLeader(pp, st, pc, party, np.i, day, why, endWhy, ctx);
  if (pc.gov.parties[0] === party && isParlExec(pc)) assign(pp, st, pc, 'hog', np.i, day, ctx, { why: `${st.p[party]?.abbr ?? ''}の${why}`, endWhy, fr: fr?.i ?? null });
}
const isParlExec = (pc: PCountry) => pc.ch.length > 0 && execOffice(pc.iso, pc.feat, pc.gov.pres === pc.gov.parties[0]) === 'hog' && pc.comp === 2;

// ========================= 空席と後継 =========================
/** 人が役職を離れる（死去・健康上の理由・引退・任期満了など）。就いていた役職の後継を決める */
export function vacate(pp: PeopleState, st: PolState, pc: PCountry, pid: number, day: number, why: string, kind: 'o' | 'r' | 'd', ctx: PplCtx, r: SeededRng) {
  const p = pp.p[pid];
  if (!p) return;
  const held = holdings(pp, pid);
  const ownIso = p.c;
  retirePerson(pp, p, day, why, kind);
  const pcOwn = st.c[ownIso] ?? pc;
  // 先に死去・引退を記録（実在の人物はゲーム内の架空の出来事と明示）
  const fict = p.s !== 'r' ? '' : /ゲーム内/.test(why) ? '（実在の人物の現実とは関係ありません）' : '（ゲーム内の架空の出来事。実在の人物の現実とは関係ありません）';
  if (held.length && (held.some((h) => LEAD_OFFICES.has(h as OfficeKey) || h === 'heir'))) {
    ctx.log(pcOwn, day, kind === 'd' ? 'death' : 'retire', `${nameOf(p)}が${why}${fict}`, 2, kind === 'd' ? 'neg' : 'neu');
  }
  for (const h of held) {
    if (h.startsWith('pl:')) {
      const party = h.slice(3);
      if (st.p[party]?.alive) {
        if (pc.gov.parties[0] === party && isParlExec(pcOwn) && held.includes('hog')) continue; // 首相を兼ねる党首は下で扱う
        schedule(pp, pcOwn.iso, { o: 'pl', pt: party, d: day + 10 + Math.round(r.next() * 20), why: '党首選挙', fr: frontrunner(pp, pcOwn.iso, party, day)?.i ?? null });
        pp.pl[party] = { p: -1, d: day };
      } else delete pp.pl[party];
      continue;
    }
    successor(pp, st, pcOwn, h as OfficeKey, day, why, kind, ctx, r);
  }
}
function schedule(pp: PeopleState, iso: string, x: Pend) {
  const q = (pp.q[iso] ??= []);
  if (q.some((y) => y.o === x.o && y.pt === x.pt)) return;
  q.push(x);
}

/** 役職の後継：国の制度ごとに（副大統領の昇格・王位継承・党首選挙・党の会議・議会による選出・任命） */
function successor(pp: PeopleState, st: PolState, pc: PCountry, o: OfficeKey, day: number, why: string, kind: 'o' | 'r' | 'd', ctx: PplCtx, r: SeededRng) {
  const iso = pc.iso;
  const offs = pp.o[iso] ??= {};
  const party = o === 'hos' ? pc.gov.pres ?? pc.gov.parties[0] ?? null : pc.gov.parties[0] ?? null;
  if (o === 'hos' && isMonarchy(iso)) {
    if (REALM.has(iso)) return;
    const heir = offs.heir ? pp.p[offs.heir.p] : undefined;
    const nk = heir && heir.st === 'a' && heir.s !== 'u' ? heir : genPerson(pp, st, iso, day, r, { party: null, tier: 0, age: [30, 55] });
    delete offs.heir;
    assign(pp, st, pc, 'hos', nk.i, day, ctx, { why: '王位継承', endWhy: why });
    // 新しい王位継承者（ゲーム内の架空の人物。実在の王族の家族関係を示すものではない）
    const a = ageOf(nk, day) ?? 50;
    const h = genPerson(pp, st, iso, day, r, { party: null, tier: 0, age: [Math.max(1, a - 38), Math.max(3, a - 22)] });
    assign(pp, st, pc, 'heir', h.i, day, ctx, { why: '王位継承の順位による', endWhy: '王位継承' });
    return;
  }
  if (o === 'heir') {
    const k = offs.hos ? pp.p[offs.hos.p] : undefined;
    const a = k ? ageOf(k, day) ?? 50 : 50;
    const h = genPerson(pp, st, iso, day, r, { party: null, tier: 0, age: [Math.max(1, a - 40), Math.max(3, a - 20)] });
    assign(pp, st, pc, 'heir', h.i, day, ctx, { why: '王位継承の順位による', endWhy: why });
    return;
  }
  if (o === 'sec') {
    // 党の最高職：党中央の会議で選ぶ。決まるまで本命が代行（本命の人物で市場は予想する）
    const fr = frontrunner(pp, iso, party, day);
    schedule(pp, iso, { o: 'sec', d: day + 15 + Math.round(r.next() * 30), why: '党中央委員会の会議', fr: fr?.i ?? null });
    drop(pp, pc, 'sec', day, why, ctx);
    if (offs.hos?.p === undefined || pp.p[offs.hos.p]?.st !== 'a') {
      const a = fr ?? choose(pp, st, pc, party, day, r, { minTier: 2, free: true });
      assign(pp, st, pc, 'hos', a.i, day, ctx, { why: '代行', endWhy: why, ac: true, e: null });
    }
    return;
  }
  if (o === 'hos') {
    const f = new Set(pc.feat);
    if (f.has('O')) {
      // 国家主席など：党の最高職の人が国家機関の選任で兼ねる（一党支配の国の多く）。決まるまで代行
      schedule(pp, iso, { o: 'hos', d: day + 20 + Math.round(r.next() * 40), why: '国家機関による選任', fr: offs.sec?.p ?? null });
      const a = offs.vp && pp.p[offs.vp.p]?.st === 'a' && pp.p[offs.vp.p]?.s === 'g' ? pp.p[offs.vp.p] : choose(pp, st, pc, party, day, r, { minTier: 2, free: true });
      assign(pp, st, pc, 'hos', a.i, day, ctx, { why: '代行', endWhy: why, ac: true, e: null });
      return;
    }
    if (pc.pres && pc.pres.sys !== 'in' && (f.has('R') || f.has('S'))) {
      // 直接選挙の大統領：副大統領が昇格（残りの任期）。いなければ首相などが代行し、繰り上げ選挙
      const vp = offs.vp ? pp.p[offs.vp.p] : undefined;
      if (vp && vp.st === 'a' && vp.s !== 'u') {
        delete offs.vp;
        assign(pp, st, pc, 'hos', vp.i, day, ctx, { why: `副大統領から昇格（前任の${why}）`, endWhy: why, e: pc.pres.next, fr: vp.i });
        const nv = choose(pp, st, pc, vp.p, day, r, { minTier: 2, free: true });
        assign(pp, st, pc, 'vp', nv.i, day, ctx, { why: '大統領の指名', endWhy: '昇格', e: pc.pres.next, quiet: !ctx.top(iso) });
        return;
      }
      const hog = offs.hog ? pp.p[offs.hog.p] : undefined;
      const act = hog && hog.st === 'a' && hog.s !== 'u' ? hog : choose(pp, st, pc, party, day, r, { minTier: 2, free: true });
      assign(pp, st, pc, 'hos', act.i, day, ctx, { why: '代行', endWhy: why, ac: true, e: null });
      if (pc.comp >= 1 && pc.pres.next !== null && pc.pres.next - day > YEAR * 0.75) {
        pc.pres.next = day + MONTH * 4;
        ctx.log(pc, day, 'early', `大統領の${why}を受け、${MONTH * 4}日後に繰り上げの大統領選挙`, 2, 'neu');
      }
      return;
    }
    // 議会などが選ぶ元首（儀礼的な大統領・合議制・暫定政府）：選出まで少し時間がかかる
    const fr = frontrunner(pp, iso, party, day);
    schedule(pp, iso, { o: 'hos', d: day + 15 + Math.round(r.next() * 25), why: f.has('J') || f.has('T') ? '暫定政府の指導部による選出' : '議会などによる選出', fr: fr?.i ?? null });
    const hog = offs.hog ? pp.p[offs.hog.p] : undefined;
    if (hog && hog.st === 'a' && hog.s !== 'u') assign(pp, st, pc, 'hos', hog.i, day, ctx, { why: '代行', endWhy: why, ac: true, e: null, quiet: true });
    else drop(pp, pc, 'hos', day, why, ctx);
    return;
  }
  if (o === 'hog') {
    if (isParlExec(pc) && pc.gov.parties[0]) {
      // 議院内閣制：与党の党首選挙で後任を選ぶ。決まるまで現職（死去なら本命）が続投・代行
      const lp = pc.gov.parties[0];
      if (st.p[lp]?.bloc) {
        const fr = frontrunner(pp, iso, lp, day);
        schedule(pp, iso, { o: 'hog', d: day + 10 + Math.round(r.next() * 20), why: '与党の後継の選出', fr: fr?.i ?? null });
      } else {
        schedule(pp, iso, { o: 'pl', pt: lp, d: day + 10 + Math.round(r.next() * 20), why: '党首選挙', fr: frontrunner(pp, iso, lp, day)?.i ?? null });
        pp.pl[lp] = { p: -1, d: day };
      }
      if (kind === 'd') {
        const fr = frontrunner(pp, iso, lp, day);
        const a = fr ?? choose(pp, st, pc, lp, day, r, { minTier: 2, free: true });
        assign(pp, st, pc, 'hog', a.i, day, ctx, { why: '代行', endWhy: why, ac: true });
      } else {
        // 続投の扱い：役職は空けない（引退・辞任を表明した人が後任の決定まで務める）
        const p = pp.p[offs.hog!.p];
        if (p) {
          p.st = 'a'; delete p.r;
          const last = p.car[p.car.length - 1];
          if (last && last[0] === day && last[1] === 'out') p.car.pop(); // 退任の記録は後任が決まったときに付ける
        }
      }
      return;
    }
    // 大統領が任命する首相など
    const a = choose(pp, st, pc, party, day, r, { minTier: 2, free: true });
    assign(pp, st, pc, 'hog', a.i, day, ctx, { why: `${officeTitle(iso, 'hos')}による任命`, endWhy: why });
    return;
  }
  if (o === 'vp') {
    const pres = offs.hos ? pp.p[offs.hos.p] : undefined;
    const a = choose(pp, st, pc, pres?.p ?? party, day, r, { minTier: 2, free: true });
    assign(pp, st, pc, 'vp', a.i, day, ctx, { why: '指名', endWhy: why, e: pc.pres?.next ?? null, quiet: !ctx.top(iso) });
    return;
  }
  if (o === 'cb') { appointCb(pp, st, pc, day, why, ctx, r); return; }
  // 大臣
  appointMinister(pp, st, pc, o, day, why, ctx, r);
}
function appointCb(pp: PeopleState, st: PolState, pc: PCountry, day: number, endWhy: string, ctx: PplCtx, r: SeededRng) {
  const c = cbRule(pc.iso, pc.feat);
  // 中央銀行の出身・財務官僚・学者などの専門家（政党に属さない架空の人物）
  const ex = peopleOf(pp, pc.iso).filter((p) => p.tech && p.st === 'a' && isFree(pp, p) && (ageOf(p, day) ?? 60) < 70);
  const np = ex.length && r.next() < 0.6 ? ex[Math.floor(r.next() * ex.length)] : genPerson(pp, st, pc.iso, day, r, { party: null, tier: 2, age: [52, 66], tech: true });
  assign(pp, st, pc, 'cb', np.i, day, ctx, { why: `${officeTitle(pc.iso, 'hos')}・政府による任命`, endWhy, e: c.years ? day + Math.round(c.years * YEAR) : null });
}
function appointMinister(pp: PeopleState, st: PolState, pc: PCountry, o: OfficeKey, day: number, endWhy: string, ctx: PplCtx, r: SeededRng, why = '任命') {
  // 連立では2番目の政党にも大臣の席を配る（外務・国防を優先）
  const g = pc.gov.parties.filter((id) => st.p[id]?.alive);
  let party: string | null = g[0] ?? null;
  if (g.length > 1 && (o === 'for' || o === 'def' || o === 'econ') && r.next() < 0.45) party = g[1 + Math.floor(r.next() * (g.length - 1))];
  const tech = pc.comp === 0 ? false : r.next() < 0.08; // 民間・官僚出身の閣僚
  const a = tech ? genPerson(pp, st, pc.iso, day, r, { party: null, tier: 2, age: [45, 65], tech: true }) : choose(pp, st, pc, party, day, r, { minTier: 1, free: true, noise: 10 });
  assign(pp, st, pc, o, a.i, day, ctx, { why, endWhy, quiet: !(ctx.top(pc.iso) && (o === 'fin' || o === 'econ')) });
}

// ========================= 1日の処理 =========================
const off = (iso: string) => (iso.charCodeAt(0) * 7 + iso.charCodeAt(1) * 3) % MONTH;
export function pplDay(pp: PeopleState, st: PolState, day: number, ctx: PplCtx) {
  if (day <= pp.last) return;
  pp.last = day;
  const own = !(CUR && CUR.pp === pp);
  if (own) pplBegin(pp);
  const r = CUR!.r;
  try {
    for (const pc of Object.values(st.c)) {
      const q = pp.q[pc.iso];
      if (q?.length) for (const x of [...q]) if (day >= x.d) { pp.q[pc.iso] = (pp.q[pc.iso] ?? []).filter((y) => y !== x); resolvePend(pp, st, pc, x, day, ctx, r); }
      if ((day + off(pc.iso)) % MONTH === 0) {
        monthly(pp, st, pc, day, ctx, r);
        const m = Math.floor((day - pp.start) / MONTH) + off(pc.iso);
        if (m % 12 === 0) yearly(pp, st, pc, day, ctx, r);
      }
    }
    if ((day - pp.start) % YEAR === 0 && day > pp.start) prune(pp, st, day);
  } finally { if (own) pplEnd(); }
}
/** いま使っている人物の乱数（分裂などを政治の処理に頼むとき） */
export function pplRng(pp: PeopleState): SeededRng { return CUR && CUR.pp === pp ? CUR.r : new SeededRng(pp.rs); }

/** 党首の任期の規則がわかる政党（党の規則。y 年×n 期まで） */
const PARTY_TERM: Record<string, { y: number; n: number }> = { 'JP-LDP': { y: 3, n: 3 } };
/** 一党支配の国の支配政党は、党首選挙ではなく党の最高職（なければ元首）がそのまま党の代表。合わせたら true */
function oneLead(pp: PeopleState, pc: PCountry, party: string): boolean {
  if (pc.comp !== 0 || pc.gov.parties[0] !== party) return false;
  const of = pp.o[pc.iso]?.sec ?? pp.o[pc.iso]?.hos;
  if (of && pp.pl[party]?.p !== of.p) pp.pl[party] = { p: of.p, d: of.d };
  return true;
}
function resolvePend(pp: PeopleState, st: PolState, pc: PCountry, x: Pend, day: number, ctx: PplCtx, r: SeededRng) {
  const offs = pp.o[pc.iso] ??= {};
  if (x.o === 'pl') {
    const party = x.pt!;
    if (oneLead(pp, pc, party)) return;
    if (!st.p[party]?.alive) { delete pp.pl[party]; return; }
    const prevHog = offs.hog?.p;
    const cur = pp.pl[party];
    // 引退・辞任を表明して後任の決定まで務める首相（rs あり）は候補にしない
    const ex = [cur?.p ?? -1, ...(prevHog !== undefined && (pp.p[prevHog]?.st !== 'a' || pp.p[prevHog]?.rs) ? [prevHog] : [])];
    const np = choose(pp, st, pc, party, day, r, { minTier: 1, exclude: ex, noise: 7 });
    setPartyLeader(pp, st, pc, party, np.i, day, x.why, '辞任', ctx);
    if (pc.gov.parties[0] === party && isParlExec(pc)) {
      const old = prevHog !== undefined ? pp.p[prevHog] : undefined;
      const endWhy = old?.rs ?? (old && old.st !== 'a' ? '辞任' : '党首の交代');
      assign(pp, st, pc, 'hog', np.i, day, ctx, { why: `${st.p[party].abbr}の${x.why}`, endWhy, fr: x.fr });
      if (old && old.st === 'a' && old.i !== np.i && holdings(pp, old.i).length === 0 && old.rs) retirePerson(pp, old, day, old.rs, kindOf(old, day));
    }
    return;
  }
  if (x.o === 'hog') {
    const lp = pc.gov.parties[0] ?? null;
    const old = offs.hog ? pp.p[offs.hog.p] : undefined;
    const np = choose(pp, st, pc, lp, day, r, { minTier: 2, exclude: old ? [old.i] : [], noise: 6 });
    assign(pp, st, pc, 'hog', np.i, day, ctx, { why: x.why, endWhy: old?.rs ?? '辞任', fr: x.fr });
    return;
  }
  if (x.o === 'sec') {
    const party = pc.gov.parties[0] ?? null;
    const np = choose(pp, st, pc, party, day, r, { minTier: 2, noise: 5 });
    assign(pp, st, pc, 'sec', np.i, day, ctx, { why: x.why, endWhy: '死去・辞任など', fr: x.fr });
    // 党の最高職の人が国家の元首も兼ねる国（中国・ラオス・北朝鮮・キューバ）
    if (['CN', 'LA', 'KP', 'CU'].includes(pc.iso)) schedule(pp, pc.iso, { o: 'hos', d: day + 20 + Math.round(r.next() * 40), why: '国家機関による選任', fr: np.i });
    return;
  }
  if (x.o === 'hos') {
    const old = offs.hos ? pp.p[offs.hos.p] : undefined;
    let np: Person;
    if (pc.feat.includes('O') && offs.sec && ['CN', 'LA', 'KP', 'CU'].includes(pc.iso)) np = pp.p[offs.sec.p];
    else if (pc.feat.includes('O')) np = choose(pp, st, pc, pc.gov.parties[0] ?? null, day, r, { minTier: 2, free: true });
    else np = choose(pp, st, pc, pc.feat.includes('P') && !pc.feat.includes('O') ? (r.next() < 0.6 ? pc.gov.parties[0] ?? null : null) : pc.gov.parties[0] ?? null, day, r, { minTier: 2, free: true, age: [55, 72], noise: 8 });
    if (!np) return;
    const t = hosTerm(pc.iso, pc.pres?.term ?? null);
    const e = pc.feat.includes('O') ? null : pc.pres && pc.pres.sys !== 'in' ? pc.pres.next : day + Math.round(t.years * YEAR);
    assign(pp, st, pc, 'hos', np.i, day, ctx, { why: x.why, endWhy: old?.rs ?? '任期満了', e, fr: x.fr });
    if (old && old.i !== np.i && old.st === 'a' && !holdings(pp, old.i).length) retirePerson(pp, old, day, old.rs ?? '任期満了', 'r');
  }
}

// ========================= 月1回 =========================
/** 1年あたりの死亡の確率（架空の人物だけ。年齢とともに上がる。ゲームの設定） */
const mort = (age: number) => clamp(0.0004 * Math.exp(0.085 * (age - 40)), 0, 0.35);
/** 健康上の理由で役職を離れる確率（1年あたり。ゲームの設定） */
const health = (age: number) => clamp(0.0015 * Math.exp(0.07 * (age - 50)), 0, 0.3);

function monthly(pp: PeopleState, st: PolState, pc: PCountry, day: number, ctx: PplCtx, r: SeededRng) {
  const iso = pc.iso;
  const offs = pp.o[iso] ??= {};
  const reg = regimeOf(iso, pc.feat);
  const exK = execOffice(iso, pc.feat, pc.gov.pres === pc.gov.parties[0]);
  // 1) 役職にいる人の引退・健康上の理由・死去（月ごとの確率＝年の確率÷12。特定の年齢で必ず引退はしない）
  const seen = new Set<number>();
  for (const o of ['hos', 'hog', 'sec', 'vp', 'heir', 'cb', ...MINISTERS] as OfficeKey[]) {
    const of = offs[o];
    if (!of || seen.has(of.p) || (REALM.has(iso) && o === 'hos')) continue;
    seen.add(of.p);
    const p = pp.p[of.p];
    if (!p || p.st !== 'a') continue;
    if ((pp.q[iso] ?? []).some((x) => x.o === o || (x.o === 'pl' && o === 'hog' && x.pt === p.p))) continue; // 後継の手続き中（首相は自分の党の党首選挙のときだけ）
    const age = ageOf(p, day);
    const ten = (day - of.d) / YEAR;
    if (p.s === 'u') {
      // 開始時点の資料がない人：年齢がわからないので在任の長さだけで交代（後任は架空の人物）
      const hz = o === exK || o === 'hos' ? (pc.comp === 2 ? 0.04 : 0.05) + Math.max(0, ten - 6) * 0.01 : MINISTERS.includes(o) ? 0.22 : o === 'cb' ? 0.12 : 0.06;
      if (r.next() < hz / 12) {
        if (MINISTERS.includes(o)) appointMinister(pp, st, pc, o, day, '内閣改造', ctx, r, '内閣改造');
        else vacate(pp, st, pc, p.i, day, o === 'hos' && isMonarchy(iso) ? '退位' : '引退', 'r', ctx, r);
      }
      continue;
    }
    if (age === null) {
      if (r.next() < (0.03 + Math.max(0, ten - 10) * 0.01) / 12) vacate(pp, st, pc, p.i, day, '引退（ゲーム内の架空の出来事）', 'r', ctx, r);
      continue;
    }
    if (p.s === 'g' && r.next() < mort(age) / 12) { vacate(pp, st, pc, p.i, day, '死去（架空の人物）', 'd', ctx, r); continue; }
    const real = p.s === 'r';
    if (!(o === 'hos' && isMonarchy(iso)) && r.next() < health(age) / 12) { vacate(pp, st, pc, p.i, day, real ? '健康上の理由で辞任（ゲーム内の架空の出来事）' : '健康上の理由で辞任', 'r', ctx, r); continue; }
    // 自主的な引退・高齢による引退：役職と体制で違う。長期の在任もありうる
    let ret: number;
    const mon = o === 'hos' && isMonarchy(iso);
    if (mon && r.next() < health(age) / 12) { vacate(pp, st, pc, p.i, day, real ? '退位（健康上の理由・ゲーム内の架空の出来事）' : '退位（健康上の理由）', 'r', ctx, r); continue; }
    if (mon) ret = 0.002 + Math.max(0, age - 78) * 0.012;
    else if (o === 'heir') ret = 0; // 王位継承者は自分から退かない（継承の順位は王室の制度による）
    else if (o === exK || o === 'sec') ret = pc.comp === 2 ? 0.015 + Math.max(0, ten - 6) * 0.03 + Math.max(0, ten - 12) * 0.08 + Math.max(0, age - 70) * 0.012 : 0.006 + Math.max(0, ten - reg.game.tenure) * 0.008 + Math.max(0, age - 72) * 0.01;
    else if (o === 'hos') ret = 0.01 + Math.max(0, age - 75) * 0.015;
    else if (o === 'cb') ret = 0.01 + Math.max(0, age - 72) * 0.02;
    else ret = 0.01 + Math.max(0, age - 72) * 0.02;
    if (r.next() < ret / 12) {
      const old = age >= 72;
      const why = mon ? '退位' : old ? '高齢による引退' : '自主的な引退';
      vacate(pp, st, pc, p.i, day, real ? `${why}（ゲーム内の架空の出来事）` : why, old || real || mon ? 'r' : 'o', ctx, r);
      continue;
    }
  }
  // 2) 任期満了（儀礼的な元首・中央銀行総裁など、選挙で決まらない役職）
  for (const o of ['hos', 'cb'] as OfficeKey[]) {
    const of = offs[o];
    if (!of || of.e == null || day < of.e || REALM.has(iso)) continue;
    if (o === 'hos' && (isMonarchy(iso) || (pc.pres && pc.pres.sys !== 'in') || pc.feat.includes('O'))) continue;
    termExpire(pp, st, pc, o, day, ctx, r);
  }
  // 3) 内閣改造（大臣の交代。党内人事の周期はゲーム用の設定）
  const [a, b] = reg.game.reshuffle;
  const avg = (a + b) / 2;
  if (pc.gov.parties.length || pc.comp === 0) {
    if (r.next() < 1 / (12 * avg * 1.6)) reshuffle(pp, st, pc, day, ctx, r, '内閣改造');
    else for (const o of MINISTERS) if (offs[o] && r.next() < 1 / (12 * avg * 2.5)) appointMinister(pp, st, pc, o, day, '交代', ctx, r, '交代');
  }
  // 元首が任命する首相（大統領制・半大統領制・君主が任命する国）：元首の判断で交代する。長く続くほど交代しやすい
  const hogOf = offs.hog;
  if (hogOf && exK !== 'hog' && !isParlExec(pc) && !REGIMES[iso]) {
    const ten = (day - hogOf.d) / YEAR;
    if (r.next() < (0.06 + Math.max(0, ten - 4) * 0.05) / 12) vacate(pp, st, pc, hogOf.p, day, '元首による首相の交代', 'o', ctx, r);
  }
  // 4) 野党などの党首の交代（任期・不振など。与党は政治の党首選挙で）
  for (const p of Object.values(st.p)) {
    // 勢力（政党の連合）は、党首が決まっているときだけ交代を扱う
    if (p.iso !== iso || !p.alive || (p.bloc && !pp.pl[p.id])) continue;
    if (oneLead(pp, pc, p.id)) continue;
    const cur = pp.pl[p.id];
    if (!cur) { pp.pl[p.id] = { p: choose(pp, st, pc, p.id, day, r, { minTier: 1, free: true }).i, d: day }; continue; }
    if (cur.p < 0) { if (!(pp.q[iso] ?? []).some((x) => x.pt === p.id)) schedule(pp, iso, { o: 'pl', pt: p.id, d: day + 10, why: '党首選挙', fr: null }); continue; }
    if (pc.gov.parties[0] === p.id && isParlExec(pc)) {
      // 与党の党首（首相）：支持率による交代は政治の党首選挙で。ここでは党首の任期・長期政権の世代交代だけ
      const ten = (day - cur.d) / YEAR, lp = pp.p[cur.p];
      const age = lp ? ageOf(lp, day) ?? 60 : 60;
      const rule = PARTY_TERM[p.id];
      const forced = rule && ten >= rule.y * rule.n;
      const hz = Math.max(0, ten - 5) * 0.05 + Math.max(0, age - 72) * 0.03;
      if (lp && (forced || r.next() < hz / 12)) leaderContest(pp, st, pc, p.id, day, '党首選挙', ctx, r, forced ? '党首の任期の上限' : '党内の世代交代');
      continue;
    }
    const ten = (day - cur.d) / YEAR;
    const lp = pp.p[cur.p];
    const hz = 0.06 + Math.max(0, ten - 6) * 0.03 + (lp?.s === 'u' ? 0.1 : 0) + (p.sup < 3 ? 0.05 : 0) + Math.max(0, (lp ? ageOf(lp, day) ?? 60 : 60) - 70) * 0.06;
    if (r.next() < hz / 12 && lp) leaderContest(pp, st, pc, p.id, day, '党首選挙', ctx, r, lp.s === 'u' ? '党首の交代' : '任期・党内の判断');
  }
  // 5) 党内の権力交代：与党の党首（首相）の党内の支持が低く、別の派閥が強いとき
  const lead = pc.gov.parties[0];
  if (lead && isParlExec(pc) && offs.hog && !(pp.q[iso] ?? []).length) {
    const h = pp.p[offs.hog.p];
    if (h && h.s === 'g') {
      const fs = pp.fc[lead] ?? [];
      const own = fs.find((f) => f.i === h.f)?.w ?? 30;
      const rival = Math.max(0, ...fs.filter((f) => f.i !== h.f).map((f) => f.w));
      const pr = 0.002 + Math.max(0, 38 - h.q) * 0.0012 + Math.max(0, rival - own - 15) * 0.0004 + Math.max(0, 30 - pc.appr) * 0.0006;
      if (r.next() < pr) {
        const fi = fs.filter((f) => f.i !== h.f).sort((x, y) => y.w - x.w)[0]?.i;
        const ch = candidates(pp, iso, lead, day, 1, [h.i]).filter((p) => !fi || p.f === fi).sort((x, y) => candScore(pp, y, day) - candScore(pp, x, day))[0];
        if (ch) {
          setPartyLeader(pp, st, pc, lead, ch.i, day, '党内の権力交代', '党内の権力交代', ctx);
          assign(pp, st, pc, 'hog', ch.i, day, ctx, { why: '党内の権力交代', endWhy: '党内の権力交代', fr: ch.i });
          h.st = 'a';
        }
      }
    }
  }
  // 6) 派閥の対立が強いときの分裂（既存の政党の分裂の仕組みを使う）
  if (pc.comp === 2) for (const p of Object.values(st.p)) {
    if (p.iso !== iso || !p.alive || p.bloc || p.sup < 5) continue;
    const fs = pp.fc[p.id];
    if (!fs || fs.length < 2) continue;
    const lf = pp.p[pp.pl[p.id]?.p ?? -1]?.f;
    const rival = fs.filter((f) => f.i !== lf).sort((a2, b2) => b2.w - a2.w)[0];
    if (!rival) continue;
    const lk = fs.find((f) => f.i === lf)?.k;
    const far = lk === undefined ? 0.5 : facFar(lk, rival.k);
    const pr = Math.max(0, rival.w - 30) * 0.00012 * far * (1.6 - p.coh);
    if (pr > 0 && r.next() < pr) { ctx.split(pc, p); break; }
  }
  // 7) 指導者の支持率（主要国の指導者は推移を残す）と政策の傾き
  for (const o of ['hos', 'hog', 'sec'] as OfficeKey[]) {
    const of = offs[o];
    const p = of ? pp.p[of.p] : undefined;
    if (!p || p.s === 'u') continue;
    if (o === exK) p.u = Math.round(clamp(p.u + ((pc.comp >= 1 ? pc.appr : 55) - p.u) * 0.3 + gauss(r) * 1.5, 3, 95));
    if (ctx.top(iso) && o === exK) { (p.sh ??= []).push([day, Math.round(p.u)]); if (p.sh.length > 30) p.sh.splice(0, p.sh.length - 30); }
  }
}
/** 派閥の種類の遠さ（政策が反対向きほど大きい 0〜1） */
function facFar(a: number, b: number): number {
  const va = facVec(a), vb = facVec(b);
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < va.length; i++) { dot += va[i] * vb[i]; na += va[i] ** 2; nb += vb[i] ** 2; }
  return clamp(0.5 - dot / Math.sqrt(na * nb || 1) * 0.5, 0, 1);
}

function termExpire(pp: PeopleState, st: PolState, pc: PCountry, o: OfficeKey, day: number, ctx: PplCtx, r: SeededRng) {
  const offs = pp.o[pc.iso];
  const of = offs[o]!;
  const p = pp.p[of.p];
  if (o === 'cb') {
    const c = cbRule(pc.iso, pc.feat);
    const age = p ? ageOf(p, day) : null;
    const can = !c.max || (of.n ?? 1) < c.max;
    const reapp = can && p && p.st === 'a' && (age === null || age < 72) && r.next() < 0.35 + c.indep * 0.25;
    if (reapp) { assign(pp, st, pc, 'cb', p!.i, day, ctx, { why: '再任', endWhy: '', e: day + Math.round(c.years * YEAR) }); ctx.log(pc, day, 'cb', `${officeTitle(pc.iso, 'cb')}（${nameOf(p)}）が再任`, 1, 'neu'); return; }
    if (p) { retirePerson(pp, p, day, can ? '任期満了（再任されず）' : '任期満了（再任の上限）', 'r'); }
    appointCb(pp, st, pc, day, can ? '任期満了' : '任期満了（再任の上限）', ctx, r);
    return;
  }
  // 議会などが選ぶ元首：再任の上限の中で、続けるか選び直す
  const t = hosTerm(pc.iso, pc.pres?.term ?? null);
  const n = of.n ?? 1;
  const limited = t.limit !== null && n >= t.limit;
  const age = p ? ageOf(p, day) : null;
  if (p && p.st === 'a' && !limited && (age === null || age < 80) && p.s !== 'u' && r.next() < 0.45) {
    assign(pp, st, pc, 'hos', p.i, day, ctx, { why: '再任', endWhy: '', e: day + Math.round(t.years * YEAR) });
    ctx.log(pc, day, 'hos', `${officeTitle(pc.iso, 'hos')}（${nameOf(p)}）が再任${p.s === 'r' ? '（ゲーム内の架空の出来事）' : ''}`, 1, 'neu');
    return;
  }
  const why = limited ? '多選制限による任期満了' : '任期満了';
  // 後任が決まるまでは在任のまま（決まったときに退任の記録を付ける）
  if (p) p.rs = why;
  const fr = frontrunner(pp, pc.iso, pc.gov.parties[0] ?? null, day);
  schedule(pp, pc.iso, { o: 'hos', d: day + 5, why: '議会などによる選出', fr: fr?.i ?? null });
}

function reshuffle(pp: PeopleState, st: PolState, pc: PCountry, day: number, ctx: PplCtx, r: SeededRng, why: string) {
  const offs = pp.o[pc.iso];
  let n = 0;
  for (const o of MINISTERS) if (offs[o] && r.next() < 0.6) { appointMinister(pp, st, pc, o, day, why, ctx, r, why); n++; }
  if (n >= 2) {
    ctx.log(pc, day, 'reshuffle', `${why}（主要閣僚${n}人を交代）`, n >= 3 ? 2 : 1, 'neu');
    if (n >= 3) ctx.notify(pc.iso, `${pc.iso}:resh:${day}`, `${cty(pc.iso)}：${pc.comp === 0 ? '指導部の大規模な人事' : '大規模な内閣改造'}（主要閣僚${n}人）`, 'neu', `/politics/c/${pc.iso}/people`, false);
  }
}

// ========================= 年1回 =========================
function yearly(pp: PeopleState, st: PolState, pc: PCountry, day: number, ctx: PplCtx, r: SeededRng) {
  const iso = pc.iso;
  const xs = peopleOf(pp, iso);
  for (const p of xs) {
    // 実在の人物は、ゲーム内で役職を離れたら政界を退いた扱いにする（その後の経歴は作らない）
    if (p.s === 'r' && p.st === 'a' && !holdings(pp, p.i).length) { retirePerson(pp, p, day, '役職を退任（ゲーム内の架空の出来事）', 'r'); continue; }
    if (p.s !== 'g') continue;
    const age = ageOf(p, day) ?? 50;
    if (p.st === 'a') {
      p.xp += 10;
      // 支持の変化と昇進（地方 → 国会・党幹部 → 大臣 → 党首候補）
      const a = abilities(p)!;
      p.q = Math.round(clamp(p.q + gauss(r) * 6 + (a.nego - 50) * 0.05, 3, 97));
      p.u = Math.round(clamp(p.u + gauss(r) * 5 + (a.lead - 50) * 0.04, 3, 97));
      const held = holdings(pp, p.i);
      if (!p.tech && p.t < 3 && !held.length) {
        const pr = 0.08 + (a.lead + a.exec - 100) * 0.002 + p.q * 0.0015 + (p.t === 0 ? 0.08 : 0);
        if (r.next() < pr && p.xp / 10 >= [3, 6, 10][p.t]) { p.t++; car(p, [day, p.t === 1 ? 'mp' : p.t === 2 ? 'cad' : 'top']); }
      }
      // 現役を退く（役職のない人だけ。役職のある人は月1回の判定で）
      if (!held.length) {
        if (r.next() < mort(age)) { retirePerson(pp, p, day, '死去（架空の人物）', 'd'); continue; }
        const pr = 0.015 + Math.max(0, age - 66) * 0.03 + (p.t === 0 && age > 50 ? 0.1 : 0);
        if (r.next() < pr) retirePerson(pp, p, day, age >= 66 ? '高齢による引退' : '政界を引退', 'r');
      }
    } else if (p.st === 'o') {
      // 落選・辞任した人の復帰（数年後に戻ることがある）
      const yrs = (day - (p.r ?? day)) / YEAR;
      if (age < 70 && yrs >= 1 && r.next() < 0.22) {
        const party = p.p && st.p[p.p]?.alive ? p.p : st.p[p.p ?? '']?.end?.into ?? null;
        p.st = 'a'; p.p = party && st.p[party]?.alive ? party : p.p; delete p.r; delete p.rs;
        car(p, [day, 'back']);
      } else if (age >= 70 || yrs > 10) { p.st = 'r'; p.r = day; p.rs = '政界を引退'; }
    }
  }
  // 候補の補充（若手を中心に。新しい世代が地方から上がってくる）。多すぎるときは経験の浅い人から政界を離れる
  const free = xs.filter((p) => p.s === 'g' && p.st === 'a' && !holdings(pp, p.i).length);
  const act = free.filter((p) => !p.tech).length;
  const tgt = poolTarget(iso, pc);
  if (free.length > tgt * 1.4 + 1) {
    for (const p of free.sort((a2, b2) => candScore(pp, a2, day) - candScore(pp, b2, day)).slice(0, free.length - Math.ceil(tgt * 1.4))) if (r.next() < 0.6) retirePerson(pp, p, day, '政界を引退', 'r');
  }
  if (act < tgt) {
    const parties = candParties(st, pc);
    for (let k = act; k < tgt; k++) {
      const party = parties[Math.floor(r.next() * parties.length)] ?? null;
      const young = r.next() < 0.7;
      genPerson(pp, st, iso, day, r, { party, tier: young ? 0 : 1, age: young ? [26, 38] : [36, 50] });
    }
  }
  // 派閥：影響力の変化（ゆっくり）。1年前の値を残す
  for (const [pt, fs] of Object.entries(pp.fc)) {
    if (!pt.startsWith(iso + '-')) continue;
    if (!st.p[pt]?.alive) { delete pp.fc[pt]; continue; }
    const lf = pp.p[pp.pl[pt]?.p ?? -1]?.f;
    for (const f of fs) { f.w0 = f.w; f.w = Math.max(3, f.w + gauss(r) * 4 + (f.i === lf ? 3 : 0)); }
    normFac(fs);
  }
}

/** 整理：引退から15年以上たち、どこからも参照されない人を消す。引退した人の細かな記録を縮める（容量を一定に保つ） */
function prune(pp: PeopleState, st: PolState, day: number) {
  const used = new Set<number>();
  for (const o of Object.values(pp.o)) for (const v of Object.values(o)) if (v) used.add(v.p);
  for (const v of Object.values(pp.pl)) used.add(v.p);
  for (const h of Object.values(pp.h)) for (const x of h) used.add(x.p);
  for (const q of Object.values(pp.q)) for (const x of q) if (x.fr) used.add(x.fr);
  for (const pc of Object.values(st.c)) for (const e of pc.els) for (const id of e.pp ?? []) if (id) used.add(id);
  let n = 0;
  const held = new Set<number>();
  for (const o of Object.values(pp.o)) for (const v of Object.values(o)) if (v) held.add(v.p);
  for (const v of Object.values(pp.pl)) held.add(v.p);
  for (const p of Object.values(pp.p)) {
    // 氏名不明の枠（初期データで分からなかった人）は、役職を離れたら記録に残る分だけ
    if (p.s === 'u' && !held.has(p.i)) { if (!used.has(p.i)) { delete pp.p[p.i]; n++; continue; } p.st = 'r'; p.r ??= day; }
    if (p.st === 'a' || p.st === 'o') continue;
    if (!used.has(p.i) && day - (p.r ?? day) > YEAR * 3) { delete pp.p[p.i]; n++; continue; }
    // 圧縮：引退した人は主な経歴だけ（生成前の経歴と、党首・大臣・元首などの就任と退任）。
    // 2年たったら個人の方針（指導者でなくなったので政策に使わない）、10年たったら支持率の推移も整理する
    const ago = day - (p.r ?? day);
    if (ago > YEAR * 10) {
      // 10年たった人は、名前・生年・所属・引退の理由と、主な役職の経歴だけにする（歴代の記録からたどれる）
      delete p.sh; p.t = 0; p.xp = 0; p.u = 0; p.q = 0; p.f = 0;
      const main = p.car.filter((x) => /^(hos|hog|sec|cb|pl|fin)$/.test(x[1]));
      if (p.car.length > main.length) p.car = main.slice(-3);
      continue;
    }
    if (ago > YEAR * 2) {
      delete p.v;
      const first = p.car[0] && (p.car[0][1] === 'hist' || p.car[0][1] === 'tech') ? [p.car[0]] : [];
      const main = p.car.filter((x) => x[1] in OFFICE_SHORT || x[1] === 'pl' || x[1] === '-pl' || (x[1].startsWith('-') && x[1].slice(1) in OFFICE_SHORT));
      if (p.car.length > first.length + Math.min(main.length, 6)) p.car = [...first, ...main.slice(-6)];
    }
  }
  if (n) bump(pp);
}

// ========================= 政治の出来事から呼ぶ（フック） =========================
/** 政権の発足（議院内閣制の首相・大統領が任命する首相・閣僚の入れ替え） */
export function pplOnGov(pp: PeopleState, st: PolState, pc: PCountry, day: number, why: string, endWhy: string, ctx: PplCtx) {
  withR(pp, (r) => {
    const offs = pp.o[pc.iso] ??= {};
    const lp = pc.gov.parties[0];
    if (!lp) return;
    const exK = execOffice(pc.iso, pc.feat, pc.gov.pres === lp);
    if (offs.hog && exK === 'hog') {
      const cur = pp.p[offs.hog.p];
      if (!cur || cur.p !== lp || cur.st !== 'a') {
        // 新しい政権の中心の政党の党首が首相に（党首が不明なら、党が首相候補を選ぶ）
        let L = pp.pl[lp] && pp.pl[lp].p > 0 ? pp.p[pp.pl[lp].p] : undefined;
        if (!L || L.s === 'u' || L.st !== 'a') {
          L = choose(pp, st, pc, lp, day, r, { minTier: 2, noise: 6 });
          if (!st.p[lp]?.bloc) setPartyLeader(pp, st, pc, lp, L.i, day, '政権の発足', '党首の交代', ctx, true);
        }
        assign(pp, st, pc, 'hog', L.i, day, ctx, { why, endWhy, fr: L.i });
        reshuffle(pp, st, pc, day, ctx, r, '新しい内閣の発足');
        for (const o of MINISTERS) if (offs[o] && pp.p[offs[o]!.p] && !pc.gov.parties.includes(pp.p[offs[o]!.p].p ?? '') && !pp.p[offs[o]!.p].tech) appointMinister(pp, st, pc, o, day, '政権交代', ctx, r);
      } else if (pc.gov.parties.length > 1) {
        // 同じ首相で連立の組み替え：連立相手の大臣を入れ替える
        for (const o of MINISTERS) { const m = offs[o] ? pp.p[offs[o]!.p] : undefined; if (m && m.p && !pc.gov.parties.includes(m.p) && !m.tech) appointMinister(pp, st, pc, o, day, '連立の組み替え', ctx, r); }
      }
    } else if (offs.hog && exK === 'hos') {
      // 大統領が首相を任命する国：政権が替われば首相も替わることが多い
      const cur = pp.p[offs.hog.p];
      if (!cur || cur.p !== lp || r.next() < 0.3) { const a = choose(pp, st, pc, lp, day, r, { minTier: 2, free: true }); assign(pp, st, pc, 'hog', a.i, day, ctx, { why: `${officeTitle(pc.iso, 'hos')}による任命`, endWhy }); }
    }
  });
}

/** 大統領選挙：候補の人物を決め、当選者を元首に。任期制限・現職の出馬・党の候補選び */
export function pplOnPres(pp: PeopleState, st: PolState, pc: PCountry, day: number, rows: [string, number, number, number][], win: string, ctx: PplCtx): (number | null)[] {
  return withR(pp, (r) => {
    const offs = pp.o[pc.iso] ??= {};
    const inc = offs.hos ? pp.p[offs.hos.p] : undefined;
    const t = hosTerm(pc.iso, pc.pres?.term ?? null);
    const n = offs.hos?.n ?? 1;
    const limited = !!inc && t.limit !== null && (t.consec ? n >= t.limit : n >= t.limit);
    const age = inc ? ageOf(inc, day) : null;
    const incRuns = !!inc && inc.st === 'a' && inc.s !== 'u' && !offs.hos?.ac && !limited && (age === null || age < 82) && r.next() < (inc.s === 'r' ? 0.8 : 0.9);
    const nominee = (party: string): Person | null => {
      if (incRuns && inc!.p === party) return inc!;
      const L = pp.pl[party] && pp.pl[party].p > 0 ? pp.p[pp.pl[party].p] : undefined;
      // 出馬しない（できない）現職は、党首を兼ねていても候補にしない（多選制限を守る）
      if (L && L.s === 'g' && L.st === 'a' && L !== inc && (ageOf(L, day) ?? 60) < 78) return L;
      const vp = offs.vp ? pp.p[offs.vp.p] : undefined;
      if (vp && vp.s === 'g' && vp.p === party && vp.st === 'a' && vp !== inc && r.next() < 0.6) return vp;
      return choose(pp, st, pc, party, day, r, { minTier: 2, exclude: inc ? [inc.i] : [], noise: 8 });
    };
    const ids = rows.map((x) => (st.p[x[0]] ? nominee(x[0])?.i ?? null : null));
    const wi = rows.findIndex((x) => x[0] === win);
    const wp = ids[wi] != null ? pp.p[ids[wi]!] : null;
    rows.forEach((x, i) => { const p = ids[i] != null ? pp.p[ids[i]!] : null; if (p && p.s === 'g') car(p, [day, 'el', `pres:${x[0] === win ? 'w' : 'l'}:${x[1]}`]); });
    if (!wp) return ids;
    if (inc && wp.i === inc.i) assign(pp, st, pc, 'hos', inc.i, day, ctx, { why: '大統領選挙で再選', endWhy: '', e: pc.pres?.next ?? null });
    else {
      const endWhy = !inc ? '' : limited ? '多選制限による任期満了' : incRuns ? '選挙での敗北' : inc.p === win ? '任期満了（出馬せず）' : '任期満了';
      if (inc && inc.st === 'a') { const keep = holdings(pp, inc.i).filter((h) => h !== 'hos'); if (!keep.length) retirePerson(pp, inc, day, endWhy, incRuns && (ageOf(inc, day) ?? 70) < 68 && inc.s === 'g' ? 'o' : 'r'); }
      assign(pp, st, pc, 'hos', wp.i, day, ctx, { why: inc && inc.p !== win ? '大統領選挙（政権交代）' : '大統領選挙', endWhy, e: pc.pres?.next ?? null, fr: pp.p[ids[0] ?? -1] ? ids[0] : null });
      if (offs.vp) { const nv = choose(pp, st, pc, win, day, r, { minTier: 2, free: true }); assign(pp, st, pc, 'vp', nv.i, day, ctx, { why: '大統領選挙（正副の組）', endWhy: '任期満了', e: pc.pres?.next ?? null, quiet: !ctx.top(pc.iso) }); }
      if (pc.feat.includes('R') && !offs.hog) reshuffle(pp, st, pc, day, ctx, r, '新政権の発足');
    }
    // 落選した候補で役職のない人は一時的に政界を離れることがある（数年後に復帰しうる）
    rows.forEach((x, i) => { const p = ids[i] != null ? pp.p[ids[i]!] : null; if (p && p.i !== wp.i && p.s === 'g' && !holdings(pp, p.i).length && r.next() < 0.35) retirePerson(pp, p, day, '大統領選挙で落選', 'o'); });
    return ids;
  });
}

/** 議会の選挙の後：党首の進退（大敗・政権を失った党は党首が辞任しやすい）。候補の記録 */
export function pplOnElection(pp: PeopleState, st: PolState, pc: PCountry, day: number, rows: [string, number, number, number][], govLost: string | null, ctx: PplCtx): (number | null)[] {
  return withR(pp, (r) => {
    const ids: (number | null)[] = [];
    for (const [id, , seats, delta] of rows) {
      const L = pp.pl[id] && pp.pl[id].p > 0 ? pp.p[pp.pl[id].p] : undefined;
      ids.push(L && L.s !== 'u' ? L.i : null);
      if (!L || L.s === 'u') continue;
      if (L.s === 'g') car(L, [day, 'el', `lo:${seats}:${delta}`]);
      const before = seats - delta;
      const big = before > 4 && seats < before * 0.75;
      const lostGov = govLost === id;
      const isHogParty = pc.gov.parties[0] === id && isParlExec(pc);
      // 議院内閣制で政権を失った首相は政権の発足のときに交代するので、ここでは党首の進退だけ
      if ((big || lostGov) && r.next() < (lostGov ? 0.65 : 0.5) && !(isHogParty && !lostGov)) {
        schedule(pp, pc.iso, { o: 'pl', pt: id, d: day + 20 + Math.round(r.next() * 30), why: '選挙での敗北を受けた党首選挙', fr: frontrunner(pp, pc.iso, id, day, [L.i])?.i ?? null });
        const f = pp.fc[id]?.find((x) => x.i === L.f);
        if (f) { f.w -= 8; normFac(pp.fc[id]); }
      }
    }
    return ids;
  });
}

/** 与党の党首選挙（政治の月1回の判定で起きたもの） */
export function pplOnLeadership(pp: PeopleState, st: PolState, pc: PCountry, party: string, day: number, ctx: PplCtx) {
  withR(pp, (r) => {
    const cur = pp.pl[party];
    const old = cur && cur.p > 0 ? pp.p[cur.p] : undefined;
    leaderContest(pp, st, pc, party, day, '党首選挙', ctx, r, old?.s === 'u' ? '党首選挙' : '党首選挙で交代');
    if (old && old.st === 'a' && !holdings(pp, old.i).length && old.s === 'g') { old.q = Math.max(5, old.q - 15); if (r.next() < 0.3) retirePerson(pp, old, day, '党首選挙で敗れて辞任', 'o'); }
    else if (old && old.s === 'r' && !holdings(pp, old.i).length) retirePerson(pp, old, day, '党首を退任（ゲーム内の架空の出来事）', 'r');
  });
}

/** 一党支配の国の党大会：指導者の交代か再任・党内人事。交代の確率は在任の長さ・年齢・国のゲーム用の設定で決まる */
export function pplCongressChange(pp: PeopleState, st: PolState, pc: PCountry, day: number, x: number): boolean {
  const offs = pp.o[pc.iso];
  const s = offs?.sec ?? offs?.hos;
  if (!s) return x < 0.3;
  const p = pp.p[s.p];
  const reg = regimeOf(pc.iso, pc.feat);
  const ten = (day - s.d) / YEAR;
  const age = p ? ageOf(p, day) : null;
  const pr = clamp(reg.game.cong / reg.game.tenure * 0.5 + Math.max(0, ten - reg.game.tenure) * 0.05 + Math.max(0, (age ?? 65) - 70) * 0.04 + (p?.s === 'u' ? 0.1 : 0), 0.05, 0.9);
  return x < pr;
}
export function pplOnCongress(pp: PeopleState, st: PolState, pc: PCountry, day: number, change: boolean, ctx: PplCtx) {
  withR(pp, (r) => {
    const offs = pp.o[pc.iso] ??= {};
    const party = pc.gov.parties[0] ?? null;
    const top: OfficeKey = offs.sec ? 'sec' : 'hos';
    const cur = offs[top] ? pp.p[offs[top]!.p] : undefined;
    if (change) {
      const fr = frontrunner(pp, pc.iso, party, day, cur ? [cur.i] : []);
      const np = choose(pp, st, pc, party, day, r, { minTier: 2, exclude: cur ? [cur.i] : [], noise: 5 });
      const why = cur?.s === 'r' ? '党大会で退任（ゲーム内の架空の出来事）' : '党大会で退任（世代交代）';
      assign(pp, st, pc, top, np.i, day, ctx, { why: '党大会', endWhy: '党大会で退任', fr: fr?.i ?? null });
      // 国家の元首などをまだ兼ねているときは、後任が国家機関で選ばれるまで在任（そのときに退任）
      if (cur) { if (holdings(pp, cur.i).length) cur.rs = why; else retirePerson(pp, cur, day, why, 'r'); }
      if (top === 'sec' && ['CN', 'LA', 'KP', 'CU'].includes(pc.iso)) schedule(pp, pc.iso, { o: 'hos', d: day + 40 + Math.round(r.next() * 40), why: '国家機関による選任', fr: np.i });
      if (offs.hog) { const h = pp.p[offs.hog.p]; const ten = (day - offs.hog.d) / YEAR; if (!h || h.s === 'u' || ten >= 9 || r.next() < 0.6) { const a = choose(pp, st, pc, party, day, r, { minTier: 2, free: true }); assign(pp, st, pc, 'hog', a.i, day + 1, ctx, { why: '党大会に伴う指導部の刷新', endWhy: '指導部の刷新' }); if (h && h.st === 'a' && !holdings(pp, h.i).length) retirePerson(pp, h, day, '党大会に伴う指導部の刷新', 'r'); } }
      reshuffle(pp, st, pc, day, ctx, r, '指導部の大規模な刷新');
    } else {
      if (cur && offs[top]) { offs[top]!.n = (offs[top]!.n ?? 1) + 1; car(cur, [day, 're', top]); }
      ctx.log(pc, day, 'congress', `党大会で${officeTitle(pc.iso, top)}${cur ? `（${nameOf(cur)}）` : ''}が再任${cur?.s === 'r' ? '（ゲーム内の架空の出来事）' : ''}。党内人事で若手を登用`, 1, 'neu');
      // 党内人事：若手の登用（経験の段階が上がる）
      for (const p of candidates(pp, pc.iso, party, day, 0).sort((a, b) => candScore(pp, b, day) - candScore(pp, a, day)).slice(0, 3)) if (p.t < 3) { p.t++; car(p, [day, p.t >= 3 ? 'top' : 'cad']); }
      if (r.next() < 0.5) reshuffle(pp, st, pc, day, ctx, r, '党内人事');
    }
  });
}

/** 連立からの離脱：その政党の大臣を入れ替える */
export function pplOnCoalitionExit(pp: PeopleState, st: PolState, pc: PCountry, party: string, day: number, ctx: PplCtx) {
  withR(pp, (r) => {
    const offs = pp.o[pc.iso] ?? {};
    for (const o of MINISTERS) { const m = offs[o] ? pp.p[offs[o]!.p] : undefined; if (m && m.p === party) appointMinister(pp, st, pc, o, day, '連立政権の崩壊', ctx, r, '連立の組み替え'); }
  });
}
/** 政党の分裂：対立する派閥の議員が新党へ。新党の党首はその派閥の中心の人物 */
export function pplOnSplit(pp: PeopleState, st: PolState, pc: PCountry, from: Party, np: Party, day: number, ctx: PplCtx) {
  withR(pp, (r) => {
    const fs = pp.fc[from.id] ?? [];
    const lf = pp.p[pp.pl[from.id]?.p ?? -1]?.f;
    const leave = fs.filter((f) => f.i !== lf).sort((a, b) => b.w - a.w)[0];
    const members = peopleOf(pp, pc.iso).filter((p) => p.p === from.id && p.st === 'a' && p.s === 'g' && !holdings(pp, p.i).some((h) => h === 'hos' || h === 'hog' || h === 'sec' || h.startsWith('pl:')) && (leave ? p.f === leave.i : r.next() < 0.3));
    for (const p of members) { p.p = np.id; car(p, [day, 'move', np.id]); for (const o of MINISTERS) if (pp.o[pc.iso]?.[o]?.p === p.i) delete pp.o[pc.iso][o]; }
    if (leave) { pp.fc[from.id] = fs.filter((f) => f !== leave); normFac(pp.fc[from.id]); pp.fc[np.id] = [{ ...leave, w: 100, w0: 100 }]; }
    else makeFactions(pp, np, r);
    const L = members.sort((a, b) => candScore(pp, b, day) - candScore(pp, a, day))[0] ?? genPerson(pp, st, pc.iso, day, r, { party: np.id, tier: 3, age: [45, 62] });
    setPartyLeader(pp, st, pc, np.id, L.i, day, '政党の分裂で新党を結成', '', ctx, true);
    ctx.log(pc, day, 'split', `${nameOf(L)}らが${from.abbr}を離れ、新党の党首に（${leave ? `${FAC_DEFS[leave.k].name}の派閥` : '党内の対立'}）`, 1, 'neu');
    for (const o of MINISTERS) if (!pp.o[pc.iso]?.[o] && officeSet(pc.iso).includes(o)) appointMinister(pp, st, pc, o, day, '政党の分裂', ctx, r);
  });
}
/** 政党の合併：両党の人物・派閥を新党へ。党首は大きい方の党首（不明なら新しく選ぶ） */
export function pplOnMerge(pp: PeopleState, st: PolState, pc: PCountry, a: Party, b: Party, np: Party, wa: number, day: number, ctx: PplCtx) {
  withR(pp, (r) => {
    for (const p of peopleOf(pp, pc.iso)) if (p.p === a.id || p.p === b.id) p.p = np.id;
    pp.fc[np.id] = [...(pp.fc[a.id] ?? []).map((f) => ({ ...f, w: f.w * wa })), ...(pp.fc[b.id] ?? []).map((f) => ({ ...f, w: f.w * (1 - wa) }))];
    normFac(pp.fc[np.id]);
    if (!pp.fc[np.id].length) delete pp.fc[np.id];
    delete pp.fc[a.id]; delete pp.fc[b.id];
    const big = wa >= 0.5 ? a : b, small = big === a ? b : a;
    const e = ctx.econ(pc.iso);
    const bl = pp.pl[big.id], sl = pp.pl[small.id];
    if (sl && sl.p > 0) closeRec(pp, pc.iso, 'pl', sl.p, day, '政党の合併', e, small.id);
    if (bl && bl.p > 0) closeRec(pp, pc.iso, 'pl', bl.p, day, '政党の合併（新党へ）', e, big.id);
    delete pp.pl[a.id]; delete pp.pl[b.id];
    let L = bl && bl.p > 0 ? pp.p[bl.p] : undefined;
    if (!L || L.s === 'u' || L.st !== 'a') L = choose(pp, st, pc, np.id, day, r, { minTier: 2 });
    setPartyLeader(pp, st, pc, np.id, L.i, day, '政党の合併', '', ctx, true);
  });
}
/** 政党の解散・合流：人物は合流先へ（解散なら無所属になり、一部は政界を離れる） */
export function pplOnPartyEnd(pp: PeopleState, st: PolState, pc: PCountry, p: Party, into: string | null, day: number) {
  withR(pp, (r) => {
    for (const x of peopleOf(pp, pc.iso)) {
      if (x.p !== p.id) continue;
      x.p = into; x.f = 0;
      if (!into && x.st === 'a' && !holdings(pp, x.i).length && r.next() < 0.5) retirePerson(pp, x, day, '所属政党の解散', 'o');
    }
    const L = pp.pl[p.id];
    if (L && L.p > 0) closeRec(pp, pc.iso, 'pl', L.p, day, into ? '他党に合流' : '政党の解散', [0, 0, 0, 0], p.id);
    delete pp.pl[p.id]; delete pp.fc[p.id];
  });
}
/** 法案の成立：いまの指導者の在任中の政策として記録 */
export function pplOnLaw(pp: PeopleState, pc: PCountry, k: string) {
  const exK = execOffice(pc.iso, pc.feat, pc.gov.pres === pc.gov.parties[0]);
  const h = pp.h[pc.iso];
  const of = pp.o[pc.iso]?.[exK];
  if (!h || !of) return;
  for (let i = h.length - 1; i >= 0; i--) if (h[i].o === exK && h[i].p === of.p && h[i].d1 === null) { if (!h[i].law.includes(k) && h[i].law.length < 8) h[i].law.push(k); return; }
}

/** 旧セーブ（人物のない v35）：開始時の資料から作る。ゲーム内ですでに交代していた国は、架空の人物で埋める */
export function ensurePeople(st: PolState, seed: number, day: number, econ: (iso: string) => [number, number, number, number]): PeopleState {
  if (st.pp) return st.pp;
  const fresh = day <= st.start + 1;
  const pp = newPeople(st, seed, day, econ);
  st.pp = pp;
  if (!fresh) {
    const r = new SeededRng(pp.rs);
    for (const pc of Object.values(st.c)) {
      const offs = pp.o[pc.iso];
      for (const o of ['hos', 'hog'] as OfficeKey[]) {
        const of = offs[o];
        const p = of ? pp.p[of.p] : undefined;
        if (!of || !p || p.s !== 'r') continue;
        const changed = o === 'hos' ? !pc.gov.hosName : !pc.gov.hogName;
        if (!changed || (o === 'hos' && isMonarchy(pc.iso))) continue;
        const party = o === 'hos' ? pc.gov.pres ?? pc.gov.parties[0] ?? null : pc.gov.parties[0] ?? null;
        const np = choose(pp, st, pc, party, day, r, { minTier: 2, free: true });
        assign(pp, st, pc, o, np.i, day, NO_CTX, { why: '（以前のセーブで交代済み）', endWhy: 'ゲーム内で交代', quiet: true });
        if (!holdings(pp, p.i).length) retirePerson(pp, p, day, 'ゲーム内で交代', 'r');
      }
    }
    pp.rs = r.s;
  }
  return pp;
}
export { NO_CTX, isMonarchy };
