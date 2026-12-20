// 政治のシミュレーション（v30）：支持率・選挙・政権の形成と崩壊・政党の誕生と分裂・合併・解散・法案・経済への効果
// ・WorldEconomy.day() から1日1回（イベントの後、各国の経済の計算の前）。効果は日々の受け皿（acc）と追加の国の効果（st.fx）に足す。
// ・支持率は5日ごと（週次）、政党の変化・法案の提出・予算・不信任などは月1回、選挙は予定の日に1回だけ（日付で二重処理を防ぐ）。
// ・乱数は政治専用（st.rs）。世界経済の乱数列は使わない。
// ・中央銀行の政策金利は政治から直接動かさない（独立性）。
import { SeededRng, gauss } from '../rng';
import type { EvAcc } from '../wx/events';
import type { CountryState, IndustryId, PolicyInst, WxState } from '../wx/types';
import type { CountryView, LiteC } from '../wx/world/lite';
import { WORLD_MAP, detailOf } from '../wx/world/registry';
import type { SectorId } from '../types';
import { DIMS, DIM_IDX, DIM_IND, DIM_SECTOR, LAWS, LAW_MAP, MAJOR_LAWS, dist, fxScore, hash01, mktScore, vecOf, type LawDef } from './dims';
import { allocate, majorityOf, type Cand } from './seats';
import { compatible, formGov, lowerOf, seatsOf } from './coalition';
import { GOV_KIND_NAME, clamp, colorOf, govLabel, newPol, policyOf, wantOf } from './init';
import type { Chamber, ElRec, Gov, Law, Party, PCountry, PEv, PolState } from './types';
import { NO_CTX, ensurePeople, pplBegin, pplCongressChange, pplDay, pplEnd, pplOnCoalitionExit, pplOnCongress, pplOnElection, pplOnGov, pplOnLaw, pplOnLeadership, pplOnMerge, pplOnPartyEnd, pplOnPres, pplOnSplit, pplRng, tiltFor, type PplCtx } from './people/sim';
import { regimeOf } from './people/rules';
import { agBudget, agDay, agEffects, agOnElection, agOnGov, agOnLaw, agShift, agTurnout, ensureAg } from './agenda/sim';
import { instX } from './agenda/inst';

const MONTH = 20, YEAR = 240, WEEK = 5;
const r1 = (x: number) => Math.round(x * 10) / 10;
const r2 = (x: number) => Math.round(x * 100) / 100;

export type NoteMode = 'major' | 'top10' | 'top15' | 'top20' | 'list' | 'change' | 'policy' | 'all' | 'off';
export interface PolSettings { mode: NoteMode; list: string[]; bigExc: boolean; live: boolean; pause: boolean }
export const DEFAULT_POL_SETTINGS: PolSettings = { mode: 'major', list: [], bigExc: false, live: false, pause: false };
/** 通知の種類（小さな出来事は通知せず、各国の履歴にだけ残す） */
export type NoteKind = 'result' | 'change' | 'dissolve' | 'coalition' | 'collapse' | 'split' | 'policy' | 'law' | 'tariff' | 'stimulus' | 'budget' | 'leader';
const POLICY_KINDS = new Set<NoteKind>(['policy', 'law', 'tariff', 'stimulus', 'budget']);

export interface PolHost {
  views(): CountryView[];
  acc: EvAcc;
  detail(iso: string): CountryState | undefined;
  lite(iso: string): LiteC | undefined;
  partnersOf(iso: string): string[];
  tension(): number;
  recentLiteEvents(iso: string, since: number): { title: string; tone: string; imp: number }[];
  news(n: { title: string; body: string; importance: 1 | 2 | 3; tone: 'pos' | 'neg' | 'neu'; isos: string[]; inds?: IndustryId[]; sectors?: SectorId[] }): void;
  /** path：押したときに開く画面（省略すると国の政治の画面） */
  notice(text: string, tone: 'pos' | 'neg' | 'neu' | 'gold', iso: string, path?: string): void;
  homeShock(stkLog: number, sectors: Partial<Record<SectorId, number>>): void;
  settings(): PolSettings;
  /** 開票速報（主要国の選挙のとき） */
  live(iso: string, el: number): void;
}

export function ensurePol(w: WxState, seed: number, day: number, econ: (iso: string) => [number, number, number, number]): PolState {
  if (!w.pol) w.pol = newPol(seed, day, econ);
  const st = w.pol;
  st.fx ??= {}; st.feed ??= []; st.sent ??= {}; st.top ??= [];
  // v30.1：政治家（旧セーブは読み込んだ日に作る）
  if (!st.pp) ensurePeople(st, seed, Math.max(day, st.last), econ);
  // v41：政党・公約・選挙と経済（旧セーブは読み込んだ日から。過去の公約は作らない）
  ensureAg(st, seed, Math.max(day, st.last));
  return st;
}

// ========================= 共通 =========================
function econOf(v: CountryView | undefined): [number, number, number, number] {
  return v ? [r1(v.growth), r1(v.infl), r1(v.unemp), Math.round(v.debt)] : [0, 0, 0, 0];
}
export const nameOf = (st: PolState, id: string) => st.p[id]?.abbr ?? id;
const ctyName = (iso: string) => WORLD_MAP[iso]?.name ?? iso;

function log(st: PolState, pc: PCountry, day: number, k: string, t: string, imp: 1 | 2 | 3, tone: PEv['tone']) {
  pc.ev.push({ d: day, k, t, imp, tone });
  if (pc.ev.length > (isTop(st, pc.iso) ? 30 : 6)) {
    // 古い小さな出来事から整理する（重要な出来事は残す）
    const i = pc.ev.findIndex((e) => e.imp === 1);
    pc.ev.splice(i >= 0 && i < pc.ev.length - 10 ? i : 0, 1);
  }
  if (imp >= 2) { st.feed.unshift({ d: day, k, t, imp, tone, iso: pc.iso }); if (st.feed.length > 120) st.feed.length = 120; }
}

/** 通知するか（設定・対象国・重複の防止）。決めた結果を返す（試験で確かめる） */
export function shouldNotify(st: PolState, set: PolSettings, iso: string, kind: NoteKind, key: string, big = false): boolean {
  if (st.sent[key] !== undefined) return false;
  if (set.mode === 'off') return false;
  const rank = st.top.indexOf(iso);
  let ok: boolean;
  switch (set.mode) {
    case 'all': ok = true; break;
    case 'top10': ok = rank >= 0 && rank < 10; break;
    case 'top20': ok = rank >= 0 && rank < 20; break;
    case 'list': ok = set.list.includes(iso); break;
    case 'change': ok = (kind === 'change' || kind === 'leader') && rank >= 0 && rank < 15; break;
    case 'policy': ok = POLICY_KINDS.has(kind) && rank >= 0 && rank < 15; break;
    default: ok = rank >= 0 && rank < 15;
  }
  if (!ok && set.bigExc && big) ok = true;
  return ok;
}
function notify(st: PolState, h: PolHost, day: number, iso: string, kind: NoteKind, key: string, text: string, tone: 'pos' | 'neg' | 'neu' | 'gold', big = false, path?: string) {
  if (!shouldNotify(st, h.settings(), iso, kind, key, big)) return;
  st.sent[key] = day;
  h.notice(text, tone, iso, path);
}

// ========================= 政治家（v30.1）との連携 =========================
let PCTX: PplCtx | null = null;
/** v41：agenda のフックに渡す（polDay の間だけ） */
let AGH: PolHost | null = null;
/** 政治家の処理に渡す道具（記録・通知・経済の指標） */
function makeCtx(st: PolState, h: PolHost, day: number, V: () => Map<string, CountryView>): PplCtx {
  return {
    log: (pc, d, k, t, imp, tone) => log(st, pc, d, k, t, imp, tone),
    notify: (iso, key, text, tone, path, bg) => notify(st, h, day, iso, key.includes(':line:') ? 'policy' : 'leader', key, text, tone, bg, path),
    news: (iso, title, body, imp) => h.news({ title, body, importance: imp, tone: 'neu', isos: [iso] }),
    econ: (iso) => { const v = V().get(iso); return v ? [r1(v.growth), r1(v.infl), r1(v.unemp), Math.round(v.stk)] : [0, 0, 0, 0]; },
    phase: (iso) => V().get(iso)?.phase ?? 'normal',
    top: (iso) => isTop(st, iso),
    big: (iso) => big(st, iso),
    split: (pc, p) => (st.pp ? splitParty(st, pc, p, day, pplRng(st.pp), h) : null),
    homeShock: (stk) => h.homeShock(stk, {}),
  };
}
const ctxOf = () => PCTX ?? NO_CTX;
/** 政権が終わった理由（不信任・予算の不成立など。次の政権の発足のときに前の首相の退任の理由にする） */
const isTop = (st: PolState, iso: string) => { const i = st.top.indexOf(iso); return i >= 0 && i < 15; };

// ========================= 1日の処理 =========================
export function polDay(w: WxState, st: PolState, day: number, h: PolHost): void {
  if (day <= st.last) return;
  st.last = day;
  const r = new SeededRng(st.rs);
  let views: Map<string, CountryView> | null = null;
  const V = () => (views ??= new Map(h.views().map((v) => [v.iso, v])));
  const rel = day - st.start;
  if (rel % MONTH === 0 || !st.top.length) refreshTop(st, V());
  PCTX = makeCtx(st, h, day, V);
  AGH = h;
  if (st.pp) pplBegin(st.pp);
  try {
  if (st.gq?.length) { const q = st.gq.splice(0); for (const x of q) geoRequest(st, x, day, r, h, V()); if (!st.gq.length) delete st.gq; }
  for (const iso of Object.keys(st.c)) {
    const pc = st.c[iso];
    // 選挙（予定の日に1回だけ。セーブ・ロードの後も last で二重に行わない）
    for (const ch of pc.ch) {
      if (ch.next !== null && day >= ch.next) runChamberElection(st, pc, ch, day, r, h, V(), false);
      else if (ch.next !== null && day === ch.next - 30 && pc.comp >= 1 && ch.k === 'lo') makeExpect(st, pc, day, r, 'lo');
    }
    if (pc.pres?.next !== null && pc.pres && day >= pc.pres.next!) runPresElection(st, pc, day, r, h, V());
    else if (pc.pres?.next && day === pc.pres.next - 30 && pc.comp >= 1) makeExpect(st, pc, day, r, 'pres');
    if (pc.talks && day >= pc.talks.until) finishTalks(st, pc, day, r, h, V());
    if (pc.ref && day >= pc.ref.d) runReferendum(st, pc, day, r, h);
    if (pc.comp >= 1 && (day + hashDay(iso)) % WEEK === 0) weekly(st, pc, day, r, V());
    if ((day + hashDay(iso)) % MONTH === 0) monthly(w, st, pc, day, r, h, V());
    if (pc.congress !== null && day >= pc.congress) congress(st, pc, day, r, h);
  }
  stepLaws(w, st, day, r, h, V);
  if (st.pp) pplDay(st.pp, st, day, PCTX);
  if (st.ag) agDay(st, day, h, V);
  } finally { if (st.pp) pplEnd(); PCTX = null; }
  applyEffects(w, st, day, h);
  if (st.ag) agEffects(st, day, h);
  if (rel % MONTH === 0) for (const k of Object.keys(st.sent)) if (st.sent[k] < day - YEAR * 2) delete st.sent[k];
  st.rs = r.s;
}
const hashDay = (iso: string) => iso.charCodeAt(0) * 3 + iso.charCodeAt(1);

/** 通知の対象国：名目GDPの上位（ゲーム内の経済規模の変化に合わせて見直す） */
function refreshTop(st: PolState, V: Map<string, CountryView>) {
  st.top = [...V.values()].sort((a, b) => b.gdpUsd - a.gdpUsd).slice(0, 25).map((v) => v.iso);
}

// ========================= 世論（週次） =========================
function econScore(pc: PCountry, v: CountryView | undefined): number {
  if (!v) return 0;
  const d = v.def;
  const target = d.gdpPc > 25000 ? 2 : d.gdpPc > 8000 ? 3 : 5;
  let e = (v.growth - (d.pot ?? 2)) * 3.5;
  e -= Math.max(0, v.infl - target - 1) * 2.2 + Math.max(0, -v.infl) * 2;
  e -= (v.unemp - d.unemp) * 2.8;
  e += clamp(v.growth - v.infl, -10, 10) * 0.6; // 実質賃金の目安
  e -= Math.max(0, -v.deficit - 4) * 0.8;
  e += v.phase === 'boom' ? 3 : v.phase === 'recession' ? -6 : v.phase === 'depression' ? -10 : v.phase === 'crisis' ? -12 : 0;
  // 実施中の増税・社会保障の見直し
  return clamp(e + 10, -30, 25) - (pc.pol[DIM_IDX.vat] > 40 ? 2 : 0);
}

function weekly(st: PolState, pc: PCountry, day: number, r: SeededRng, V: Map<string, CountryView>) {
  const v = V.get(pc.iso);
  const e = econScore(pc, v);
  pc.mood = clamp(pc.mood + (50 + e + (pc.gm ?? 0) + (pc.ah ?? 0) - pc.mood) * 0.12, 3, 97);
  const yrs = (day - pc.gov.since) / YEAR;
  const honey = Math.max(0, 10 - yrs * 10);
  const fatigue = Math.min(12, yrs * 1.6);
  const target = 46 + (pc.mood - 50) * 0.6 + honey - fatigue + (pc.gx ?? 0);
  pc.appr = clamp(pc.appr + (target - pc.appr) * 0.12 + gauss(r) * 0.8, 4, 92);
  pc.unc = r2(clamp(pc.unc * 0.97 + (pc.talks ? 0.05 : 0) + (pc.gov.kind === 'minority' ? 0.01 : 0), 0.05, 1));
  pc.appr = r1(pc.appr); pc.mood = r1(pc.mood);
  // 世論が求める方向：物価が高いと財政規律、失業が多いと政府の役割、緊張が高いと安全保障へ。ゆっくり元に戻る
  if (v) {
    const wnt = pc.want;
    const t = [wnt[0] + clamp((v.infl - 4) * 0.01, -0.02, 0.05) - clamp((v.unemp - v.def.unemp) * 0.01, -0.03, 0.05), wnt[1], wnt[2], wnt[3], wnt[4]];
    // 世論の「サーモスタット」：政権の方向とは逆の方向へ、世論が少しずつ動く（長く続いた政権の後に振り子が戻る）
    const L = st.p[pc.gov.parties[0]];
    if (L && pc.comp === 2) for (let i = 0; i < 3; i++) t[i] -= Math.sign(L.p[i] - t[i]) * 0.004;
    for (let i = 0; i < 5; i++) pc.want[i] = r2(clamp(t[i] + gauss(r) * 0.01, -2, 2));
  }
  const ps = alivePartiesOf(st, pc.iso);
  if (pc.comp === 0 || !ps.length) return;
  const gov = new Set(pc.gov.parties), sup = new Set(pc.gov.support);
  const lead = pc.gov.parties[0];
  const avgD = ps.reduce((a, p) => a + dist(p.p, pc.want), 0) / ps.length;
  const lsys = lowerOf(pc)?.sys;
  const squeeze = lsys === 'fp' || lsys === 'bv' ? 0.2 : lsys === 'tr' || lsys === 'av' ? 0.1 : lsys === 'mp' ? 0.06 : 0;
  const rank = new Map([...ps].sort((a, b) => b.sup - a.sup).map((p, i) => [p.id, i]));
  // v41：公約と家計の実績による支持の押し上げ（乱数なし・上限つき。選挙の日に二度足さない）
  const ash = agShift(st, pc, ps, v);
  // 目標の支持＝基礎的な支持×（政権の評価・世論との近さ・党の結束）。支持はそこへ少しずつ近づく（際限なく偏らない）
  const att = ps.map((p) => {
    const resp = p.id === lead ? 1 : gov.has(p.id) ? 0.5 : sup.has(p.id) ? 0.2 : 0;
    const oppBonus = resp === 0 && p.sup > 8 ? 0.35 : 0; // 野党第一党などは政権への不満の受け皿になる
    let x = Math.log(Math.max(0.2, p.base));
    x += (resp - oppBonus) * (pc.appr - 45) * 0.012;
    x -= (dist(p.p, pc.want) - avgD) * 0.08;
    x -= (1 - p.coh) * 0.4;
    // 小選挙区中心の国では、勝ち目の薄い小政党の票が大きな政党に流れやすい（死票を避ける投票）
    if (squeeze && rank.get(p.id)! >= 2) x -= squeeze * 1.5;
    if (ash) x += ash[p.id] ?? 0;
    return Math.exp(x);
  });
  const tot = att.reduce((a, x) => a + x, 0) || 1;
  ps.forEach((p, i) => {
    const target = att[i] / tot * 100;
    p.sup = clamp(p.sup + (target - p.sup) * 0.12 + gauss(r) * 0.12 * Math.sqrt(Math.max(0.5, p.sup)), 0.1, 92);
    // 基礎的な支持はゆっくり実際の支持に近づく（数年かけて政党の勢力が入れ替わる）
    p.base = clamp(p.base + (p.sup - p.base) * 0.003 + (p.sup0 - p.base) * 0.002 + gauss(r) * 0.03 * Math.sqrt(Math.max(0.5, p.base)), 0.1, 90);
    p.coh = clamp(p.coh + (0.75 - p.coh) * 0.01, 0.05, 1);
  });
  const bt = ps.reduce((a, p) => a + p.base, 0) || 1;
  for (const p of ps) { p.base = r2(p.base / bt * 100); p.coh = r2(p.coh); }
  normalize(ps);
  if (pc.comp === 1) {
    // 競争が限られる国：支配政党の支持は大きく崩れにくい（ゲーム内の単純化）
    const top = st.p[lead];
    if (top && top.sup < 55) { top.sup += (55 - top.sup) * 0.2; normalize(ps); }
  }
}
function normalize(ps: Party[]) {
  const s = ps.reduce((a, p) => a + p.sup, 0) || 1;
  for (const p of ps) p.sup = Math.round(p.sup / s * 1000) / 10;
}
/** 国ごとの政党の索引（政党が増えたときだけ作り直す。生きているかは毎回確かめる） */
const BY_ISO = new WeakMap<PolState, { n: number; m: Map<string, Party[]> }>();
export function partiesOf(st: PolState, iso: string): Party[] {
  // 政党は newParty（st.nid を進める）でだけ増えるので、nid が変わったときだけ作り直す
  let c = BY_ISO.get(st);
  if (!c || c.n !== st.nid) {
    const m = new Map<string, Party[]>();
    for (const p of Object.values(st.p)) { const a = m.get(p.iso); if (a) a.push(p); else m.set(p.iso, [p]); }
    c = { n: st.nid, m };
    BY_ISO.set(st, c);
  }
  return c.m.get(iso) ?? [];
}
export function alivePartiesOf(st: PolState, iso: string): Party[] {
  return partiesOf(st, iso).filter((p) => p.alive);
}

// ========================= 月次 =========================
function monthly(w: WxState, st: PolState, pc: PCountry, day: number, r: SeededRng, h: PolHost, V: Map<string, CountryView>) {
  snapshot(st, pc, day);
  if (pc.comp >= 1) {
    events(st, pc, day, r, h);
    if (!pc.talks) stability(st, pc, day, r, h, V);
    if (pc.comp === 2) partyDynamics(st, pc, day, r, h);
    budget(st, pc, day, r, h, V);
    leadership(st, pc, day, r, h);
    maybeReferendum(st, pc, day, r);
  }
  proposeLaw(w, st, pc, day, r, V);
  cleanupParties(st, pc, day, r);
  if (Math.floor((day - st.start) / MONTH) % 12 === 0) pruneHistory(st, pc, day);
}

/** 支持率の推移の記録：主要国は毎月（直近2年分）、それ以外は半年ごと（直近2年）。古いものは1年に1つに間引く */
function snapshot(st: PolState, pc: PCountry, day: number) {
  const major = isTop(st, pc.iso);
  if (!major && Math.floor((day - st.start) / MONTH) % 6 !== 0) return;
  const v: Record<string, number> = {};
  for (const p of alivePartiesOf(st, pc.iso)) if (p.sup >= 1) v[p.id.slice(3)] = Math.round(p.sup * 10);
  v._a = Math.round(pc.appr * 10);
  pc.sh.push({ d: day, v });
  const keep = major ? 24 : 4;
  if (pc.sh.length > keep + 8) {
    const recent = pc.sh.slice(-keep);
    const old = pc.sh.slice(0, -keep).filter((x, i, a) => i === 0 || Math.floor((x.d - st.start) / YEAR) !== Math.floor((a[i - 1].d - st.start) / YEAR));
    pc.sh = [...old.slice(major ? -12 : -2), ...recent];
  }
}

/** 不祥事・外交・災害・紛争（ゲーム内の架空の出来事）。実在の人物は登場させない */
function events(st: PolState, pc: PCountry, day: number, r: SeededRng, h: PolHost) {
  const lead = st.p[pc.gov.parties[0]];
  const x = r.next();
  if (lead && x < 0.025) {
    const hit = 1.5 + r.next() * 3;
    pc.appr = clamp(pc.appr - hit, 4, 92);
    lead.sup = clamp(lead.sup - hit * 0.25, 0.1, 92); lead.coh = clamp(lead.coh - 0.08, 0.05, 1);
    log(st, pc, day, 'scandal', `与党第一党（${lead.abbr}）に関する不祥事の報道（ゲーム内の架空の出来事）`, 1, 'neg');
  } else if (x < 0.04) {
    const opp = alivePartiesOf(st, pc.iso).filter((p) => !pc.gov.parties.includes(p.id)).sort((a, b) => b.sup - a.sup)[0];
    if (opp) { opp.sup = clamp(opp.sup - 0.8, 0.1, 92); opp.coh = clamp(opp.coh - 0.06, 0.05, 1); log(st, pc, day, 'scandal', `野党（${opp.abbr}）で内部の対立が表面化（ゲーム内の架空の出来事）`, 1, 'neg'); }
  }
  // 世界経済の国別の出来事（災害・紛争・外交）への政府の対応
  for (const e of h.recentLiteEvents(pc.iso, day - MONTH)) {
    if (/災害|地震|洪水|台風|干ばつ|噴火|山火事/.test(e.title)) {
      const good = r.next() < 0.55;
      pc.appr = clamp(pc.appr + (good ? 3 : -5), 4, 92);
      log(st, pc, day, 'disaster', `${e.title}への政府の対応が${good ? '評価される' : '批判される'}（ゲーム内）`, 1, good ? 'pos' : 'neg');
    } else if (/紛争|衝突|戦争|武力/.test(e.title)) {
      pc.appr = clamp(pc.appr + 2, 4, 92); pc.unc = clamp(pc.unc + 0.1, 0, 1);
      log(st, pc, day, 'conflict', `${e.title}を受け、政府への支持が一時的に集まる（ゲーム内）`, 1, 'neu');
    } else if (/制裁|外交|大使/.test(e.title)) {
      pc.appr = clamp(pc.appr - 1.5, 4, 92);
      log(st, pc, day, 'diplo', `外交問題（${e.title}）で政府の対応が問われる（ゲーム内）`, 1, 'neg');
    }
  }
}

// ========================= 政権の安定（連立離脱・不信任・解散） =========================
function stability(st: PolState, pc: PCountry, day: number, r: SeededRng, h: PolHost, V: Map<string, CountryView>) {
  const parl = isParl(pc);
  const lo = lowerOf(pc);
  if (!lo || pc.comp < 2) return;
  // 大統領制：議会の多数派が大統領の政党と違えば「ねじれ」
  if (!parl) return;
  const maj = majorityOf(lo.n - lo.vac);
  const g = pc.gov;
  // 連立からの離脱
  if (g.parties.length > 1) {
    for (const id of g.parties.slice(1)) {
      const p = st.p[id], L = st.p[g.parties[0]];
      if (!p || !L) continue;
      const risk = 0.004 + Math.max(0, dist(p.p, L.p) - 1.4) * 0.01 + Math.max(0, 35 - pc.appr) * 0.0012 + (1 - p.coh) * 0.01;
      if (r.next() < risk) {
        g.parties = g.parties.filter((x) => x !== id);
        const s = seatsOf(pc, g.parties);
        log(st, pc, day, 'exit', `${p.abbr}が連立政権から離脱`, 2, 'neg');
        pc.unc = clamp(pc.unc + 0.25, 0, 1);
        notify(st, h, day, pc.iso, 'collapse', `${pc.iso}:exit:${id}:${day}`, `${ctyName(pc.iso)}：${p.abbr}が連立政権から離脱`, 'neg');
        if (s < maj) { g.kind = 'minority'; g.support = g.support.filter((x) => x !== id); }
        if (st.pp) pplOnCoalitionExit(st.pp, st, pc, id, day, ctxOf());
        h.news({ title: `${ctyName(pc.iso)}で連立政権の一角が離脱`, body: `${p.ja}が連立政権から離れ、政権は${s < maj ? '少数与党' : '過半数を維持'}となった（ゲーム内の架空の出来事）。`, importance: isTop(st, pc.iso) ? 2 : 1, tone: 'neg', isos: [pc.iso] });
        break;
      }
    }
  }
  // 内閣不信任：与党が過半数に届かず、支持率が低いとき
  const govSeats = seatsOf(pc, g.parties) + seatsOf(pc, g.support) * 0.7;
  const p0 = govSeats < maj ? 0.03 + Math.max(0, 30 - pc.appr) * 0.004 : pc.appr < 18 ? 0.006 : 0;
  if (p0 > 0 && r.next() < p0) {
    // 野党がまとまれるか（政策の近い野党の議席の合計）
    const opp = Object.keys(lo.seats).filter((id) => !g.parties.includes(id) && st.p[id]?.alive);
    const yes = opp.reduce((a, id) => a + lo.seats[id], 0) + seatsOf(pc, g.support) * (r.next() < 0.3 ? 1 : 0);
    if (yes >= maj) {
      log(st, pc, day, 'noconf', `内閣不信任案が可決（${yes}票／過半数${maj}）`, 3, 'neg');
      notify(st, h, day, pc.iso, 'collapse', `${pc.iso}:noconf:${day}`, `${ctyName(pc.iso)}：内閣不信任案が可決、政権が崩壊`, 'neg', big(st, pc.iso));
      h.news({ title: `${ctyName(pc.iso)}で内閣不信任案が可決`, body: `与党が過半数を持たない中で不信任案が可決され、政権は総辞職か解散総選挙を迫られた（ゲーム内の架空の出来事）。`, importance: isTop(st, pc.iso) ? 3 : 1, tone: 'neg', isos: [pc.iso] });
      collapse(st, pc, day, r, h, V, '内閣不信任');
      return;
    }
    log(st, pc, day, 'noconf', `内閣不信任案は否決（賛成${yes}／過半数${maj}）`, 1, 'neu');
  }
  // 解散総選挙：支持率が高く、与党第一党が優勢で、前回から1年以上たったとき
  const lead = st.p[g.parties[0]];
  const since = lo.last !== null ? day - lo.last : YEAR * 2;
  const canDiss = canDissolve(pc);
  if (canDiss && lead && since > YEAR && lo.next !== null && lo.next - day > YEAR * 0.5) {
    const rival = Math.max(0, ...alivePartiesOf(st, pc.iso).filter((p) => p.id !== lead.id).map((p) => p.sup));
    const pr = (pc.appr > 50 && lead.sup - rival > 8 ? 0.03 : 0) + (g.kind === 'minority' && pc.appr > 42 ? 0.012 : 0);
    if (pr > 0 && r.next() < pr) {
      log(st, pc, day, 'dissolve', `${lo.name}を解散（政権の判断）。${MONTH * 2}日後に総選挙`, 3, 'neu');
      notify(st, h, day, pc.iso, 'dissolve', `${pc.iso}:diss:${day}`, `${ctyName(pc.iso)}：議会を解散、総選挙へ`, 'neu');
      lo.next = day + MONTH * 2;
      lo.snap = true;
      pc.unc = clamp(pc.unc + 0.2, 0, 1);
    }
  }
}
const isParl = (pc: PCountry) => pc.feat.includes('P') || pc.feat.includes('S');
const canDissolve = (pc: PCountry) => { const d = INST_DISS.get(pc.iso); return d === undefined ? pc.feat.includes('P') : d; };
const INST_DISS = new Map<string, boolean>();
import { instDefs } from './data_inst';
for (const d of instDefs()) INST_DISS.set(d.iso, d.diss);
const big = (st: PolState, iso: string) => st.top.indexOf(iso) >= 0 && st.top.indexOf(iso) < 5;

/** 政権崩壊：解散できる国は総選挙、できない国は組み直し */
function collapse(st: PolState, pc: PCountry, day: number, r: SeededRng, h: PolHost, V: Map<string, CountryView>, why: string) {
  const lo = lowerOf(pc);
  if (st.pp) (st.pp.ew ??= {})[pc.iso] = why;
  endGov(st, pc, day, why, V);
  pc.unc = clamp(pc.unc + 0.35, 0, 1);
  pc.appr = 40;
  if (lo && canDissolve(pc) && r.next() < 0.55 && lo.next !== null && lo.next - day > MONTH * 3) {
    lo.next = day + MONTH * 2;
    lo.snap = true;
    pc.gov.kind = 'caretaker';
    log(st, pc, day, 'dissolve', `${why}を受けて${lo.name}を解散。総選挙へ`, 3, 'neg');
    notify(st, h, day, pc.iso, 'dissolve', `${pc.iso}:diss:${day}`, `${ctyName(pc.iso)}：${why}を受けて議会を解散`, 'neg');
  } else {
    const opp = lo ? Object.keys(lo.seats).filter((id) => !pc.gov.parties.includes(id) && st.p[id]?.alive).sort((a, b) => lo.seats[b] - lo.seats[a]) : [];
    startTalks(st, pc, day, r, opp[0]);
  }
}

function endGov(st: PolState, pc: PCountry, day: number, why: string, V: Map<string, CountryView>) {
  const cur = pc.govs[pc.govs.length - 1];
  if (cur && cur.d1 === null) { cur.d1 = day; cur.e1 = econOf(V.get(pc.iso)); cur.end = why; }
}
function startGov(st: PolState, pc: PCountry, day: number, g: Partial<Gov> & { parties: string[] }, V: Map<string, CountryView>, why: string) {
  const prevLead = pc.gov.parties[0];
  const prevParties = [...pc.gov.parties];
  const changed = !!prevLead && g.parties[0] !== prevLead && !pc.gov.parties.includes(g.parties[0]);
  Object.assign(pc.gov, g);
  pc.gov.since = day;
  pc.gov.hogName = '';
  if (changed) pc.gov.leaders++;
  endGov(st, pc, day, why, V);
  pc.govs.push({ d0: day, d1: null, parties: [...pc.gov.parties], kind: pc.gov.kind, label: govLabel(pc, st.p), e0: econOf(V.get(pc.iso)), e1: null, end: '' });
  if (pc.govs.length > (isTop(st, pc.iso) ? 16 : 6)) pc.govs.splice(0, pc.govs.length - (isTop(st, pc.iso) ? 16 : 6));
  pc.pol = blendPolicy(pc.pol, policyOf(pc, st.p, pc.iso), 0.15);
  pc.appr = clamp(pc.appr + 8, 4, 92);
  if (st.pp) {
    const endWhy = st.pp?.ew?.[pc.iso] ?? (prevLead && prevLead !== g.parties[0] ? (why.includes('選挙') ? '選挙での敗北' : '政権交代') : '政権の組み替え');
    if (st.pp?.ew) { delete st.pp.ew[pc.iso]; if (!Object.keys(st.pp.ew).length) delete st.pp.ew; }
    pplOnGov(st.pp, st, pc, day, changed ? `${why}（政権交代）` : why, endWhy, ctxOf());
  }
  if (st.ag && AGH) agOnGov(st, pc, day, prevParties, AGH, () => V);
  return changed;
}
/** 政権が変わっても、実施中の政策はすぐには変わらない（新しい法案が成立して初めて動く）。方針だけ少し寄せる */
function blendPolicy(cur: number[], target: number[], k: number) { return cur.map((v, i) => Math.round(v + (target[i] - v) * k)); }

function startTalks(st: PolState, pc: PCountry, day: number, r: SeededRng, formateur?: string) {
  pc.talks = { until: day + 8 + Math.round(r.next() * 25), tries: (pc.talks?.tries ?? 0) + 1 };
  pc.gov.kind = 'caretaker';
  pc.unc = clamp(pc.unc + 0.15, 0, 1);
  (pc as PCountry & { form?: string }).form = formateur;
}

function finishTalks(st: PolState, pc: PCountry, day: number, r: SeededRng, h: PolHost, V: Map<string, CountryView>) {
  const tries = pc.talks?.tries ?? 1;
  const f = formGov(pc, st.p, r, day, false, (pc as PCountry & { form?: string }).form);
  pc.talks = null;
  const lo = lowerOf(pc);
  if (!f) {
    log(st, pc, day, 'talks', `連立交渉が不調（${tries}回目）`, 2, 'neg');
    notify(st, h, day, pc.iso, 'coalition', `${pc.iso}:talksfail:${day}`, `${ctyName(pc.iso)}：連立交渉が不調`, 'neg');
    if (tries >= 2 && lo && canDissolve(pc)) {
      lo.next = day + MONTH * 2; lo.snap = true; lo.rerun = true;
      log(st, pc, day, 'rerun', '組閣できず、再選挙を実施することに', 3, 'neg');
      notify(st, h, day, pc.iso, 'dissolve', `${pc.iso}:rerun:${day}`, `${ctyName(pc.iso)}：組閣できず再選挙へ`, 'neg');
    } else {
      const alive = lo ? Object.keys(lo.seats).filter((id) => st.p[id]?.alive).sort((a, b) => lo.seats[b] - lo.seats[a]) : [];
      if (tries >= 3) {
        // 交渉が続けて失敗したら、第一党の少数与党で発足する（予算・法案の成立は難しくなる）
        const id = alive[0];
        if (id) formed(st, pc, day, h, V, { kind: 'minority', parties: [id], support: [], comp: 0 });
        return;
      }
      startTalks(st, pc, day, r, alive[tries % Math.max(1, alive.length)]);
    }
    return;
  }
  formed(st, pc, day, h, V, f);
}

function formed(st: PolState, pc: PCountry, day: number, h: PolHost, V: Map<string, CountryView>, f: { kind: Gov['kind']; parties: string[]; support: string[]; comp: number }) {
  const before = pc.govs[pc.govs.length - 1]?.parties ?? [];
  const changed = startGov(st, pc, day, { kind: f.kind, parties: f.parties, support: f.support, comp: f.comp, est: false }, V, '総選挙・組閣');
  const label = govLabel(pc, st.p);
  pc.note = label;
  const ch = changed || (before[0] !== f.parties[0]);
  log(st, pc, day, ch ? 'change' : 'form', `${ch ? '政権交代：' : ''}${label}が発足${f.comp > 0.3 ? '（連立協議で各党の政策を調整）' : ''}`, ch ? 3 : 2, ch ? 'neu' : 'pos');
  if (ch) notify(st, h, day, pc.iso, 'change', `${pc.iso}:change:${day}`, `${ctyName(pc.iso)}で政権交代：${label}`, 'gold', big(st, pc.iso));
  else if (f.kind === 'coal' || f.kind === 'grand') notify(st, h, day, pc.iso, 'coalition', `${pc.iso}:coal:${day}`, `${ctyName(pc.iso)}：${label}が発足`, 'neu');
  h.news({ title: `${ctyName(pc.iso)}で${GOV_KIND_NAME[f.kind]}が発足`, body: `${label}。${f.comp > 0.3 ? '連立の合意で各党の公約は一部修正された。' : ''}政策の変更は今後の法案の審議を経て実施される（ゲーム内の架空の出来事）。`, importance: isTop(st, pc.iso) ? (ch ? 3 : 2) : 1, tone: 'neu', isos: [pc.iso] });
}

// ========================= 選挙 =========================
function votesOf(st: PolState, pc: PCountry, r: SeededRng, noise = 1): { id: string; v: number }[] {
  const ps = alivePartiesOf(st, pc.iso);
  const out = ps.map((p) => ({ id: p.id, v: Math.max(0.05, p.sup * Math.exp(gauss(r) * 0.09 * noise) + gauss(r) * 0.4 * noise) }));
  if (pc.comp === 1) {
    // 競争が限られる国：支配政党に有利な選挙（ゲーム内の単純化）
    const lead = pc.gov.parties[0];
    const x = out.find((o) => o.id === lead);
    if (x) x.v = Math.max(x.v, 58 + r.next() * 20);
  }
  const s = out.reduce((a, x) => a + x.v, 0) || 1;
  for (const x of out) x.v = Math.round(x.v / s * 1000) / 10;
  return out.sort((a, b) => b.v - a.v);
}

/** 開票の30日前：市場が予想する結果（支持率から予想した政権と、その政策の受け止め） */
function makeExpect(st: PolState, pc: PCountry, day: number, r: SeededRng, k: string) {
  const lo = lowerOf(pc);
  const vs = votesOf(st, pc, r, 0.6);
  let gov: string[];
  if (k === 'pres' || !lo || !isParl(pc)) gov = [vs[0]?.id].filter(Boolean) as string[];
  else {
    const sim = allocate(pc.iso, lo.sys, vs.map((x) => ({ id: x.id, v: x.v, geo: st.p[x.id].geo, p: st.p[x.id].p })), lo.n, () => r.next(), lo.ind / lo.n);
    const fake: PCountry = { ...pc, ch: pc.ch.map((c) => (c.k === 'lo' ? { ...c, seats: sim.seats, vac: 0 } : c)) };
    gov = formGov(fake, st.p, r, day, false)?.parties ?? [vs[0].id];
  }
  const vec = weighted(st, gov);
  pc.exp = { d: day, k, gov, mkt: mktScore(vec), ind: {} };
  pc.unc = clamp(pc.unc + 0.15, 0, 1);
}
function weighted(st: PolState, ids: string[]): number[] {
  const vs = ids.filter((id) => st.p[id]).map((id) => vecOf(st.p[id].p, id));
  if (!vs.length) return DIMS.map(() => 0);
  return vs[0].map((_, i) => vs.reduce((a, v) => a + v[i], 0) / vs.length);
}

function runChamberElection(st: PolState, pc: PCountry, ch: Chamber, day: number, r: SeededRng, h: PolHost, V: Map<string, CountryView>, by: boolean) {
  const snap = !!ch.snap, rerun = !!ch.rerun;
  ch.snap = false; ch.rerun = false;
  const interval = ch.every ?? Math.round((ch.term || 4) * YEAR);
  ch.last = day;
  ch.next = day + interval;
  if (ch.sys === 'ap') { ch.next = null; return; }
  if (pc.comp === 0) {
    // 競争的でない国：形式的な選挙（議席の構成は大きく変わらない）
    log(st, pc, day, 'formal', `${ch.name}の選挙（候補者は事前に選ばれ、競争はない）`, 1, 'neu');
    return;
  }
  const ps = alivePartiesOf(st, pc.iso);
  if (!ps.length) return;
  const prev = { ...ch.seats };
  const prevLead0 = pc.gov.parties[0] ?? null;
  const vs = votesOf(st, pc, r);
  const cands: Cand[] = vs.map((x) => ({ id: x.id, v: x.v, geo: st.p[x.id].geo, p: st.p[x.id].p }));
  const part = ch.part ?? 1;
  let seats: Record<string, number>, ind: number;
  if (ch.sys === 'in') {
    // 間接選挙の上院：地方議会・下院の構成を通じてゆっくり変わる（前の構成7割＋今の支持3割）
    const a = allocate(pc.iso, 'pr', cands, ch.n - ch.ind, () => r.next(), 0);
    seats = mix(prev, a.seats, ch.n - ch.ind, 0.3, vs.map((x) => x.id));
    ind = ch.ind;
  } else if (part < 1) {
    const nNew = Math.round(ch.n * part);
    const a = allocate(pc.iso, ch.sys, cands, nNew, () => r.next(), ch.ind / ch.n);
    seats = mix(prev, a.seats, ch.n - ch.ind - ch.vac, part, vs.map((x) => x.id));
    ind = ch.ind; // 一部改選では無所属・欠員の数は引き継ぐ
  } else {
    const a = allocate(pc.iso, ch.sys, cands, ch.n, () => r.next(), ch.ind / Math.max(1, ch.n));
    seats = a.seats; ind = a.ind; ch.vac = 0;
  }
  ch.prev = prev;
  ch.seats = seats; ch.ind = ind;
  checkSum(ch);
  for (const p of ps) { if ((seats[p.id] ?? 0) === 0 && ch.k === 'lo') p.zero++; else if (ch.k === 'lo') p.zero = 0; }
  const n = ch.n;
  const maj = majorityOf(n - ch.vac);
  const top = Object.keys(seats).sort((a, b) => seats[b] - seats[a])[0];
  const el: ElRec = {
    id: st.nid++, d: day, k: ch.k === 'up' ? 'up' : rerun ? 'rerun' : snap ? 'snap' : 'lo', ch: ch.k,
    r: vs.map((x) => [x.id, x.v, seats[x.id] ?? 0, (seats[x.id] ?? 0) - (prev[x.id] ?? 0)] as [string, number, number, number]).filter((x) => x[1] >= 1 || x[2] > 0).map((x) => [x[0], r1(x[1]), x[2], x[3]] as [string, number, number, number]),
    turnout: 0, maj: seats[top] >= maj ? top : null, change: false, surprise: 0, note: '',
  };
  { const x = r.next(); el.turnout = agTurnout(st, pc, x, V.get(pc.iso)) ?? Math.round(50 + x * 28); }
  // 選挙での敗北は党の結束を弱める
  for (const p of ps) {
    const d0 = (prev[p.id] ?? 0), d1 = seats[p.id] ?? 0;
    if (d0 > 4 && d1 < d0 * 0.7) p.coh = clamp(p.coh - 0.15, 0.05, 1);
    p.cash = r1(clamp(p.cash - 6 + (d1 / Math.max(1, n)) * 40, 0, 100));
    // 議席を大きく減らした政党は、世論の求める方向へ政策を見直す（地域政党・勢力の合計は除く）
    if (!p.bloc && d0 > 4 && d1 < d0 * 0.85) p.p = p.p.map((x, i) => r1(x + (pc.want[i] - x) * 0.15)) as Party['p'];
  }
  pc.els.push(el);
  trimEls(st, pc);
  if (st.ag) agOnElection(st, pc, el, h);
  const kindName = ch.k === 'up' ? `${ch.name}選挙${part < 1 ? '（一部改選）' : ''}` : rerun ? '再選挙' : snap ? '解散総選挙' : `${ch.name}選挙`;
  const desc = el.r.filter((x) => x[2] > 0).slice(0, 4).map((x) => `${nameOf(st, x[0])}${x[2]}`).join('・') || '政党別の内訳は不明（間接選挙・無所属中心）';
  // 政権の行方（議院内閣制の下院・総選挙）
  let govNote = '';
  if (ch.k === 'lo' && isParl(pc) && !pc.feat.includes('X') && pc.comp === 2) {
    const prevGov = [...pc.gov.parties];
    const f = el.maj ? { kind: 'single' as const, parties: [el.maj], support: [], comp: 0 } : null;
    if (f) {
      const changed = prevGov[0] !== f.parties[0];
      startGov(st, pc, day, { kind: f.kind, parties: f.parties, support: [], comp: 0, est: false }, V, '総選挙');
      el.change = changed;
      govNote = changed ? `${nameOf(st, el.maj!)}が単独過半数を獲得し政権交代` : `${nameOf(st, el.maj!)}が単独過半数を維持`;
      if (changed) { log(st, pc, day, 'change', `政権交代：${govLabel(pc, st.p)}`, 3, 'neu'); notify(st, h, day, pc.iso, 'change', `${pc.iso}:change:${day}`, `${ctyName(pc.iso)}で政権交代：${govLabel(pc, st.p)}`, 'gold', big(st, pc.iso)); }
    } else {
      startTalks(st, pc, day, r);
      govNote = 'どの政党も過半数に届かず、連立交渉へ';
      // 予想される政権（交渉の結果は後日）
      const guess = formGov(pc, st.p, new SeededRng(r.s), day, false);
      el.change = !!guess && guess.parties[0] !== prevGov[0];
    }
  } else if (ch.k === 'lo' && pc.comp === 1) {
    govNote = `${nameOf(st, top)}が勝利（競争が限られた選挙）`;
  } else if (pc.feat.includes('R') || pc.feat.includes('S')) {
    const g = pc.gov.pres;
    const own = seatsOf(pc, pc.gov.parties, ch.k);
    govNote = g ? (own >= maj ? '大統領の与党が多数を確保' : '大統領の与党が多数を失い、ねじれ（分割政府）に') : '';
  }
  el.note = govNote;
  if (st.pp && ch.k === 'lo' && pc.comp === 2) el.pp = pplOnElection(st.pp, st, pc, day, el.r, el.change ? prevLead0 : null, ctxOf());
  marketReaction(st, pc, el, day, r, h, V);
  pc.exp = null;
  pc.unc = clamp(pc.unc - 0.2 + (govNote.includes('交渉') ? 0.25 : 0), 0.05, 1);
  const tone = el.change ? 'gold' : 'neu';
  log(st, pc, day, 'election', `${kindName}：${desc}。${govNote}`, ch.k === 'lo' ? 3 : 2, el.change ? 'neu' : 'neu');
  notify(st, h, day, pc.iso, 'result', `${pc.iso}:el:${ch.k}:${day}`, `${ctyName(pc.iso)}の${kindName}の結果：${desc}${govNote ? `。${govNote}` : ''}`, tone, big(st, pc.iso) && el.change);
  h.news({ title: `${ctyName(pc.iso)}の${kindName}、${govNote || '結果が確定'}`, body: `獲得議席：${desc}（定数${n}・過半数${maj}）。投票率${el.turnout}%（ゲーム内の架空の選挙）。`, importance: isTop(st, pc.iso) ? 3 : 1, tone: 'neu', isos: [pc.iso] });
  if (isTop(st, pc.iso) && ch.k === 'lo') h.live(pc.iso, el.id);
  void by;
}
function trimEls(st: PolState, pc: PCountry) {
  const n = isTop(st, pc.iso) ? 10 : 3;
  if (pc.els.length > n) pc.els.splice(0, pc.els.length - n);
}
/** 一部改選・間接選挙：前の構成と新しい配分を混ぜる（合計は必ず m） */
function mix(prev: Record<string, number>, now: Record<string, number>, m: number, k: number, order: string[]): Record<string, number> {
  const ids = new Set([...Object.keys(prev), ...Object.keys(now)]);
  const pT = Object.values(prev).reduce((a, x) => a + x, 0) || 1, nT = Object.values(now).reduce((a, x) => a + x, 0) || 1;
  const raw: [string, number][] = [...ids].map((id) => [id, ((prev[id] ?? 0) / pT * (1 - k) + (now[id] ?? 0) / nT * k) * m]);
  const out: Record<string, number> = {};
  let used = 0;
  for (const [id, v] of raw) { const f = Math.floor(v); if (f > 0) out[id] = f; used += f; }
  const rem = raw.map(([id, v]) => [id, v - Math.floor(v)] as [string, number]).sort((a, b) => b[1] - a[1] || order.indexOf(a[0]) - order.indexOf(b[0]));
  for (let i = 0; used < m && rem.length; i = (i + 1) % rem.length) { out[rem[i][0]] = (out[rem[i][0]] ?? 0) + 1; used++; }
  return out;
}
/** 議席の合計（政党＋無所属＋欠員）が定数と一致するように直す */
export function checkSum(ch: Chamber) {
  for (const k of Object.keys(ch.seats)) if (!(ch.seats[k] > 0)) delete ch.seats[k];
  const s = Object.values(ch.seats).reduce((a, x) => a + x, 0) + ch.ind + ch.vac;
  if (s === ch.n) return;
  let d = ch.n - s;
  if (d > 0) ch.ind += d;
  else {
    d = -d;
    const take = Math.min(d, ch.ind); ch.ind -= take; d -= take;
    const order = Object.keys(ch.seats).sort((a, b) => ch.seats[a] - ch.seats[b]);
    for (let i = 0; d > 0 && order.length; i = (i + 1) % order.length) { const id = order[i]; if (ch.seats[id] > 0) { ch.seats[id]--; d--; } }
    for (const k of Object.keys(ch.seats)) if (!(ch.seats[k] > 0)) delete ch.seats[k];
  }
}

function runPresElection(st: PolState, pc: PCountry, day: number, r: SeededRng, h: PolHost, V: Map<string, CountryView>) {
  const P = pc.pres!;
  P.last = day; P.next = day + P.term * YEAR;
  if (pc.comp === 0) return;
  const vs = votesOf(st, pc, r);
  // 候補：支持の高い政党の候補（大統領の与党は現職の有利・不利がつく）
  const cands = vs.slice(0, 4).map((x) => ({ ...x, v: x.v + (x.id === pc.gov.pres ? (pc.appr - 45) * 0.15 : 0) + gauss(r) * 2.5 }));
  let win = cands.sort((a, b) => b.v - a.v)[0];
  let round2 = false;
  const tot = cands.reduce((a, x) => a + Math.max(0, x.v), 0) || 1;
  if ((P.sys === 'tr' || P.sys === 'av') && win.v / tot < 0.5 && cands.length > 1) {
    round2 = true;
    const [a, b] = cands;
    let va = a.v, vb = b.v;
    for (const c of cands.slice(2)) { const da = dist(st.p[c.id].p, st.p[a.id].p), db = dist(st.p[c.id].p, st.p[b.id].p); va += c.v * (db / (da + db)); vb += c.v * (da / (da + db)); }
    va += gauss(r) * 2; vb += gauss(r) * 2;
    win = va >= vb ? a : b;
  }
  const prev = pc.gov.pres;
  const changed = prev !== win.id;
  const el: ElRec = { id: st.nid++, d: day, k: 'pres', r: cands.map((x) => [x.id, r1(Math.max(0, x.v) / tot * 100), x.id === win.id ? 1 : 0, 0] as [string, number, number, number]), turnout: Math.round(50 + r.next() * 30), maj: win.id, change: changed, surprise: 0, note: `${nameOf(st, win.id)}の候補が当選${round2 ? '（決選投票）' : ''}` };
  pc.els.push(el);
  trimEls(st, pc);
  if (st.ag) agOnElection(st, pc, el, h);
  pc.gov.pres = win.id;
  pc.gov.hosName = pc.feat.includes('R') || pc.feat.includes('S') ? '' : pc.gov.hosName;
  if (pc.feat.includes('R')) {
    // 大統領制：行政は大統領の政党（議会で近い政党が協力）
    if (changed) {
      startGov(st, pc, day, { kind: 'single', parties: [win.id], support: [], est: false, pres: win.id, presSince: day }, V, '大統領選挙');
      pc.gov.hosName = '';
    } else pc.gov.presSince ??= day;
  } else pc.gov.presSince = day;
  const lo = lowerOf(pc);
  if (lo && pc.feat.includes('R')) { const own = seatsOf(pc, [win.id]); if (own < majorityOf(lo.n)) el.note += '。議会の多数派とは異なり、ねじれ（分割政府）'; }
  if (pc.feat.includes('S') && changed && lo && !pc.gov.parties.includes(win.id)) el.note += '。首相は議会の多数派から（保革共存）';
  if (st.pp) el.pp = pplOnPres(st.pp, st, pc, day, el.r, win.id, ctxOf());
  marketReaction(st, pc, el, day, r, h, V);
  pc.exp = null;
  log(st, pc, day, 'election', `大統領選挙：${el.note}`, 3, 'neu');
  notify(st, h, day, pc.iso, changed ? 'change' : 'result', `${pc.iso}:pres:${day}`, `${ctyName(pc.iso)}の大統領選挙：${el.note}${changed ? '（政権交代）' : ''}`, changed ? 'gold' : 'neu', big(st, pc.iso) && changed);
  h.news({ title: `${ctyName(pc.iso)}の大統領選挙、${el.note}`, body: `得票（推定）：${el.r.slice(0, 3).map((x) => `${nameOf(st, x[0])}系 ${x[1]}%`).join('・')}（ゲーム内の架空の選挙）。`, importance: isTop(st, pc.iso) ? 3 : 1, tone: 'neu', isos: [pc.iso] });
  if (isTop(st, pc.iso)) h.live(pc.iso, el.id);
}

/** 選挙結果への市場の反応：開票前の予想との差で大きさが決まる（予想どおりなら小さい）。上限と減衰つき */
function marketReaction(st: PolState, pc: PCountry, el: ElRec, day: number, r: SeededRng, h: PolHost, V: Map<string, CountryView>) {
  const exp = pc.exp;
  const actGov = el.k === 'pres' ? [el.maj!] : el.maj ? [el.maj] : formGov(pc, st.p, new SeededRng(r.s), day, false)?.parties ?? pc.gov.parties;
  const now = weighted(st, actGov);
  const expGov = exp?.gov ?? pc.gov.parties;
  const sameGov = expGov.length && expGov[0] === actGov[0];
  const surprise = clamp((sameGov ? 0.15 : 0.7) + (el.maj ? 0 : 0.15) + Math.abs(gauss(r)) * 0.1, 0, 1);
  el.surprise = r2(surprise);
  const expVec = weighted(st, expGov);
  const dm = mktScore(now) - mktScore(expVec);
  const dfx = fxScore(now) - fxScore(expVec);
  const stk = clamp(dm * 0.05 * surprise + gauss(r) * 0.004 * surprise - (el.maj ? 0 : 0.004), -0.04, 0.04);
  const fx = clamp(dfx * 0.03 * surprise + gauss(r) * 0.003 * surprise, -0.03, 0.03);
  // 業種：政策の変化が大きい分野
  const ind: Record<string, number> = {};
  const inds: [string, number][] = [];
  const sect: Partial<Record<SectorId, number>> = {};
  for (const [k, ids] of Object.entries(DIM_IND)) {
    const i = DIM_IDX[k as keyof typeof DIM_IDX];
    const d = (now[i] - expVec[i]) / 100 * surprise;
    if (Math.abs(d) < 0.08) continue;
    for (const id of ids ?? []) ind[id] = clamp((ind[id] ?? 0) + d * 6, -6, 6);
    for (const s of DIM_SECTOR[k as keyof typeof DIM_SECTOR] ?? []) sect[s] = clamp((sect[s] ?? 0) + d * 0.02, -0.03, 0.03);
  }
  for (const [k, v] of Object.entries(ind)) inds.push([k, r2(v)]);
  inds.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  el.mkt = { stk: r2(stk * 100), fx: r2(fx * 100), inds: inds.slice(0, 6) };
  pc.pulse = { stk, fx, ind };
  if (pc.iso === 'JP') h.homeShock(stk, sect);
  else {
    const L = h.lite(pc.iso);
    if (L && !detailOf(pc.iso)) { L.stk *= Math.exp(stk); L.fx *= Math.exp(-fx); pc.pulse = { stk: 0, fx: 0, ind }; }
  }
  void V;
}

// ========================= 国民投票 =========================
function maybeReferendum(st: PolState, pc: PCountry, day: number, r: SeededRng) {
  if (pc.ref || pc.comp < 2) return;
  const p = pc.iso === 'CH' ? 0.3 : pc.iso === 'IT' || pc.iso === 'IE' || pc.iso === 'NZ' ? 0.01 : 0.003;
  if (r.next() >= p) return;
  const opts = ['fta', 'tariff', 'defense', 'nuclear', 'renew', 'minWage', 'welfare', 'vat', 'estate', 'nation'] as const;
  const dim = opts[Math.floor(r.next() * opts.length)];
  pc.ref = { d: day + MONTH * 3, dim, dir: r.next() < 0.5 ? 1 : -1 };
  const dm = DIMS[DIM_IDX[dim]];
  log(st, pc, day, 'ref', `国民投票の実施が決定：${dm.name}の${pc.ref.dir > 0 ? dm.plus : dm.minus}（${MONTH * 3}日後）`, 1, 'neu');
}
function runReferendum(st: PolState, pc: PCountry, day: number, r: SeededRng, h: PolHost) {
  const ref = pc.ref!;
  pc.ref = null;
  const i = DIM_IDX[ref.dim as keyof typeof DIM_IDX];
  // 世論の位置から賛否を推定（政党の支持で重み付け）
  const ps = alivePartiesOf(st, pc.iso);
  let yes = 0, tot = 0;
  for (const p of ps) { const v = vecOf(p.p, p.id)[i] * ref.dir; yes += p.sup * (v > 10 ? 0.75 : v < -10 ? 0.25 : 0.5); tot += p.sup; }
  const share = clamp(yes / (tot || 1) * 100 + gauss(r) * 6, 5, 95);
  const pass = share > 50;
  const dm = DIMS[i];
  const el: ElRec = { id: st.nid++, d: day, k: 'ref', r: [['_yes', r1(share), pass ? 1 : 0, 0], ['_no', r1(100 - share), pass ? 0 : 1, 0]], turnout: Math.round(35 + r.next() * 35), maj: null, change: false, surprise: 0, note: `${dm.name}の${ref.dir > 0 ? dm.plus : dm.minus}：${pass ? '可決' : '否決'}（賛成${r1(share)}%）` };
  pc.els.push(el);
  trimEls(st, pc);
  log(st, pc, day, 'ref', `国民投票：${el.note}`, 2, 'neu');
  if (pass) {
    const def = LAWS.find((l) => l.dim === ref.dim && l.dir === ref.dir);
    if (def) addLaw(st, pc, def, day, 0.7, [], true);
    else pc.pol[i] = Math.round(clamp(pc.pol[i] + ref.dir * 25, -100, 100));
  }
  notify(st, h, day, pc.iso, 'policy', `${pc.iso}:ref:${day}`, `${ctyName(pc.iso)}の国民投票：${el.note}`, 'neu');
}

// ========================= 予算・党首選 =========================
function budget(st: PolState, pc: PCountry, day: number, r: SeededRng, h: PolHost, V: Map<string, CountryView>) {
  const y = Math.floor((day - st.start) / YEAR);
  if (pc.budgetY === y || (day - st.start) % YEAR < MONTH * 9) return;
  pc.budgetY = y;
  if (pc.comp < 2 || pc.talks) { if (st.ag) agBudget(st, pc, day, !pc.talks, V); return; }
  const lo = lowerOf(pc);
  if (!lo) { if (st.ag) agBudget(st, pc, day, true, V); return; }
  const own = seatsOf(pc, pc.gov.parties) + seatsOf(pc, pc.gov.support);
  const minority = own < majorityOf(lo.n - lo.vac);
  const divided = pc.feat.includes('R') && seatsOf(pc, pc.gov.pres ? [pc.gov.pres] : []) < majorityOf(lo.n);
  const up = pc.ch.find((c) => c.k === 'up' && c.power === 's');
  // v41：予算を下院だけで成立できる国（日本の衆議院の優越など）では上院のねじれは予算の成立に影響しない
  const twisted = up && instX(pc).bud === 'both' ? seatsOf(pc, pc.gov.parties, 'up') < majorityOf(up.n - up.vac) : false;
  const pFail = 0.01 + (minority ? 0.18 : 0) + (divided ? 0.12 : 0) + (twisted ? 0.05 : 0) + (pc.appr < 30 ? 0.05 : 0);
  if (r.next() >= pFail) { if (st.ag) agBudget(st, pc, day, true, V); return; }
  if (st.ag) agBudget(st, pc, day, false, V);
  pc.unc = clamp(pc.unc + 0.3, 0, 1);
  pc.appr = clamp(pc.appr - 4, 4, 92);
  pc.pulse = { stk: -0.01, fx: -0.004, ind: {} };
  const shut = pc.feat.includes('R') ? '（暫定予算・政府機関の一部閉鎖）' : '';
  log(st, pc, day, 'budget', `予算の成立に失敗${shut}`, 3, 'neg');
  notify(st, h, day, pc.iso, 'budget', `${pc.iso}:budget:${y}`, `${ctyName(pc.iso)}：予算の成立に失敗${shut}`, 'neg', big(st, pc.iso));
  h.news({ title: `${ctyName(pc.iso)}で予算の成立に失敗`, body: `議会の合意が得られず、暫定的な予算で運営する（ゲーム内の架空の出来事）。政治の不確実性が高まっている。`, importance: isTop(st, pc.iso) ? 2 : 1, tone: 'neg', isos: [pc.iso] });
  if (isParl(pc) && minority && r.next() < 0.4) collapse(st, pc, day, r, h, V, '予算の不成立');
}

function leadership(st: PolState, pc: PCountry, day: number, r: SeededRng, h: PolHost) {
  const lead = st.p[pc.gov.parties[0]];
  if (!lead || pc.talks) return;
  // 与党の党首選挙：支持率が低迷すると党首交代の圧力が強まる（議院内閣制では首相が交代する）
  const yrs = (day - pc.gov.since) / YEAR;
  const p = (pc.appr < 28 ? 0.05 : 0) + (yrs > 3 && pc.appr < 40 ? 0.02 : 0) + 0.004;
  if (r.next() >= p) return;
  leadChange(st, pc, day, r, h, '');
}
/** 与党の党首（議院内閣制では首相）の交代。v32 から世界情勢の政権危機でも使う */
function leadChange(st: PolState, pc: PCountry, day: number, r: SeededRng, h: PolHost, why: string) {
  const lead = st.p[pc.gov.parties[0]];
  if (!lead) return;
  // 党首が替わってから1年以内は党首選挙をしない（同じ人が短い間に何度も入れ替わらないように）
  const cur = st.pp?.pl[lead.id];
  if (cur && cur.p > 0 && day - cur.d < YEAR) return;
  lead.leaders++;
  lead.coh = clamp(lead.coh - 0.05, 0.05, 1);
  pc.gov.leaders++;
  pc.gov.hogName = isParl(pc) ? '' : pc.gov.hogName;
  pc.appr = clamp(pc.appr + 9, 4, 92);
  const el: ElRec = { id: st.nid++, d: day, k: 'lead', r: [[lead.id, 100, 0, 0]], turnout: 0, maj: lead.id, change: false, surprise: 0, note: `${lead.abbr}の党首選挙で新しい党首を選出` };
  pc.els.push(el);
  trimEls(st, pc);
  log(st, pc, day, 'lead', `${why}${lead.abbr}の党首選挙で新しい党首を選出${isParl(pc) ? '（首相が交代）' : ''}`, 2, 'neu');
  // 新しい党首は党の位置を少し動かす
  lead.p = lead.p.map((x, i) => r1(clamp(x + gauss(r) * (i === 0 ? 0.15 : 0.1), -2, 2))) as Party['p'];
  if (st.pp) pplOnLeadership(st.pp, st, pc, lead.id, day, ctxOf());
  else if (isParl(pc)) notify(st, h, day, pc.iso, 'change', `${pc.iso}:lead:${day}`, `${ctyName(pc.iso)}：与党の党首選挙で首相が交代`, 'neu');
}

// ========================= 競争的な選挙がない国 =========================
function congress(st: PolState, pc: PCountry, day: number, r: SeededRng, h: PolHost) {
  pc.congress = day + Math.round((st.pp ? regimeOf(pc.iso, pc.feat).game.cong : pc.feat.includes('O') ? 5 : 3) * YEAR);
  const lead = st.p[pc.gov.parties[0]];
  const x = r.next();
  if (pc.feat.includes('O') && lead) {
    // v41：党大会の偶然の路線の移動と指導者の補正は、agenda の指導部の計画（8分野の優先度→計画の改定→予算）にまとめる。
    // 乱数の使い方は変えない（同じ数を引く）が、agenda があるときは党の位置と実施中の政策を直接は動かさない
    const shift = gauss(r) * 0.25;
    const s2 = gauss(r) * 0.15;
    if (!st.ag) lead.p = [r1(clamp(lead.p[0] + shift, -2, 2)), lead.p[1], r1(clamp(lead.p[2] + s2, -2, 2)), r1(clamp(lead.p[3] + 0.05, 0, 2)), lead.p[4]];
    const change = st.pp ? pplCongressChange(st.pp, st, pc, day, x) : x < 0.3;
    if (change) { pc.gov.leaders++; pc.gov.hogName = ''; pc.gov.hosName = ''; }
    const tl = tiltFor(st, pc.iso);
    if (!st.ag) pc.pol = blendPolicy(pc.pol, vecOf(lead.p, lead.id).map((v, i) => v + (tl?.[i] ?? 0)), 0.35);
    log(st, pc, day, 'congress', `${lead.abbr}の党大会。${change ? '指導部が交代し、' : ''}${st.ag ? '経済政策の路線は指導部の計画の改定と予算で決まる' : `経済政策の路線を${shift > 0.1 ? '市場重視の方向へ' : shift < -0.1 ? '国家主導の方向へ' : 'おおむね維持'}`}（競争的な選挙は行われない）`, change ? 2 : 1, 'neu');
    if (st.pp) pplOnCongress(st.pp, st, pc, day, change, ctxOf());
    else if (change) notify(st, h, day, pc.iso, 'change', `${pc.iso}:cong:${day}`, `${ctyName(pc.iso)}：党大会で指導部が交代`, 'neu');
  } else if (pc.gov.kind === 'monarch') {
    if (!st.pp && x < 0.06) { pc.gov.hosName = ''; pc.gov.leaders++; log(st, pc, day, 'succession', '君主の代替わり（ゲーム内）', 2, 'neu'); notify(st, h, day, pc.iso, 'change', `${pc.iso}:succ:${day}`, `${ctyName(pc.iso)}：君主の代替わり`, 'neu'); }
    else log(st, pc, day, 'reshuffle', '内閣改造・政策の重点の見直し', 1, 'neu');
    pc.pol = pc.pol.map((v) => Math.round(clamp(v + gauss(r) * 6, -100, 100)));
  } else if (pc.gov.kind === 'junta' || pc.gov.kind === 'transit') {
    if (x < 0.25) {
      // 民政への移行：選挙の予定を決める（競争が限られた選挙から始まる）
      pc.comp = 1;
      const lo = lowerOf(pc);
      if (lo && lo.sys === 'ap') { lo.sys = 'fp'; }
      if (lo) lo.next = day + YEAR;
      pc.gov.kind = 'transit';
      if (!alivePartiesOf(st, pc.iso).length) seedParties(st, pc, day);
      log(st, pc, day, 'transit', '民政移管の工程表を発表。1年後に選挙を実施', 2, 'pos');
      notify(st, h, day, pc.iso, 'change', `${pc.iso}:transit:${day}`, `${ctyName(pc.iso)}：民政移管に向けた選挙の実施を発表`, 'neu');
    } else log(st, pc, day, 'junta', '暫定政権が統治を継続（選挙の予定は未定）', 1, 'neu');
  } else pc.congress = null;
}
function seedParties(st: PolState, pc: PCountry, day: number) {
  const c = pc.want;
  for (let i = 0; i < 3; i++) {
    const p = newParty(st, pc.iso, [c[0] + (i - 1) * 0.8, c[1] + (i === 2 ? 0.6 : 0), c[2], c[3], c[4]], day, 20 + (2 - i) * 10, []);
    for (const ch of pc.ch) if (ch.sys !== 'ap') { ch.seats[p.id] = 0; }
  }
}

// ========================= 政党の変化（新党・分裂・合併・解散） =========================
const PREFIX: [number, number, string][] = [[0, 0.8, '自由'], [0, -0.8, '社会'], [1, 1.0, '保守'], [1, -1.0, '進歩'], [2, 1.2, '国民'], [2, -1.0, '開かれた'], [4, 1.2, '安全'], [3, 1.4, '緑の']];
const SUFFIX = ['党', '同盟', '運動', '連合', '新党', '未来党', 'フォーラム', '市民の会'];
function genName(st: PolState, iso: string, p: readonly number[], seed: number): { ja: string; abbr: string } {
  const pre = PREFIX.filter(([i, t]) => (t > 0 ? p[i] >= t : p[i] <= t)).map((x) => x[2]);
  const used = new Set(Object.values(st.p).filter((x) => x.iso === iso).map((x) => x.ja));
  for (let k = 0; k < 40; k++) {
    const a = pre.length ? pre[(seed + k) % pre.length] : ['新しい', '共に', '改革', '中道'][(seed + k) % 4];
    const b = SUFFIX[(seed * 7 + k * 3) % SUFFIX.length];
    const ja = k < 8 ? `${a}${b}` : `${a}${b}${k}`;
    if (!used.has(ja)) return { ja, abbr: `${a.slice(0, 2)}${b === '党' ? '' : b.slice(0, 1)}` };
  }
  return { ja: `新党${st.nid}`, abbr: `新${st.nid}` };
}
function newParty(st: PolState, iso: string, p: number[], day: number, sup: number, from: string[]): Party {
  const id = `${iso}-g${st.nid++}`;
  const pp = p.map((x, i) => r1(clamp(x, i === 3 ? 0 : -2, 2))) as Party['p'];
  const nm = genName(st, iso, pp, st.nid);
  const party: Party = {
    id, iso, ja: nm.ja, abbr: nm.abbr, founded: 0, born: day, src: 'gen', bloc: false, p: pp,
    sup, base: sup, sup0: sup, geo: 0, cash: 30, coh: 0.8, alive: true, leaders: 0, zero: 0, ...(from.length ? { from } : {}),
  };
  st.p[id] = party;
  return party;
}
function basisFor(p: readonly number[]): string[] {
  const out: string[] = [];
  if (p[0] <= -0.6) out.push('労働組合・勤労者'); if (p[0] >= 0.8) out.push('企業経営者・自営業'); if (p[1] >= 1) out.push('地方・伝統的な価値観の層');
  if (p[1] <= -0.9) out.push('都市部・若年層'); if (p[2] >= 1.3) out.push('自国優先を求める層'); if (p[3] >= 1.5) out.push('環境団体');
  return out.length ? out.slice(0, 3) : ['無党派層'];
}

function partyDynamics(st: PolState, pc: PCountry, day: number, r: SeededRng, h: PolHost) {
  const rules = INST_RULES.get(pc.iso) ?? 'f';
  if (rules === 'o' || rules === 'b') return;
  const ps = alivePartiesOf(st, pc.iso).sort((a, b) => b.sup - a.sup);
  const lim = rules === 'l' ? 0.3 : 1;
  // 新党：既存の政党と世論の求める方向の距離（政治的な空白）・政権への不満が大きいほど生まれやすい
  const gapMin = Math.min(...ps.map((p) => dist(p.p, pc.want)));
  const ls = lowerOf(pc)?.sys;
  const sysK = ls === 'fp' || ls === 'bv' ? 0.3 : ls === 'tr' || ls === 'av' || ls === 'mp' ? 0.7 : 1;
  const pNew = (0.0025 + Math.max(0, gapMin - 0.6) * 0.006 + Math.max(0, 40 - pc.appr) * 0.0002) * lim * sysK;
  if (ps.length < 13 && r.next() < pNew) {
    const p = pc.want.map((x, i) => x + gauss(r) * (i === 3 ? 0.4 : 0.6));
    const np = newParty(st, pc.iso, p, day, 0, []);
    // 支持は近い政党から移る
    let got = 0;
    for (const q of ps) { const k = Math.max(0, 0.2 - dist(q.p, np.p) * 0.06); const t = q.sup * k; q.sup -= t; got += t; }
    np.sup = np.base = np.sup0 = r1(Math.max(0.8, got + 1 + r.next() * 3));
    normalize([...ps, np]);
    log(st, pc, day, 'newparty', `新党「${np.ja}」が結成（ゲーム内で生まれた政党・支持率${np.sup}%）`, 2, 'neu');
  }
  // 分裂：党の結束が弱く、議席を持つ大きめの政党
  for (const p of ps) {
    if (p.bloc || p.coh > 0.4 || p.sup < 6 || r.next() > 0.03 * lim) continue;
    splitParty(st, pc, p, day, r, h);
    break;
  }
  // 合併：政策が近い小さな政党どうし
  const small = alivePartiesOf(st, pc.iso).filter((p) => p.sup < 7 && !p.bloc);
  if (small.length >= 2 && r.next() < 0.05) {
    let best: [Party, Party] | null = null, bd = 9;
    for (let i = 0; i < small.length; i++) for (let j = i + 1; j < small.length; j++) { const d = dist(small[i].p, small[j].p); if (d < bd) { bd = d; best = [small[i], small[j]]; } }
    if (best && bd < 0.8 && r.next() < 0.25) mergeParties(st, pc, best[0], best[1], day);
  }
}
const INST_RULES = new Map<string, string>(instDefs().map((d) => [d.iso, d.rules]));

/** 分裂：議員・支持者・資金の一部が新党へ移る（議席は増えない） */
export function splitParty(st: PolState, pc: PCountry, p: Party, day: number, r: SeededRng, h?: PolHost): Party {
  const k = 0.15 + r.next() * 0.25;
  const off = [gauss(r) * 0.7, gauss(r) * 0.6, gauss(r) * 0.6, Math.abs(gauss(r)) * 0.3, gauss(r) * 0.4];
  const np = newParty(st, pc.iso, p.p.map((x, i) => x + off[i]), day, r1(p.sup * k), [p.id]);
  np.ja = `${p.abbr}から分かれた${np.ja}`;
  np.abbr = `${np.abbr}`;
  p.sup = r1(p.sup * (1 - k)); p.base = r1(p.base * (1 - k));
  np.cash = r1(p.cash * k); p.cash = r1(p.cash * (1 - k));
  p.coh = 0.7; np.coh = 0.85;
  for (const ch of pc.ch) {
    const s = ch.seats[p.id] ?? 0;
    if (!s) continue;
    const mv = Math.min(s, Math.round(s * k));
    if (mv > 0) { ch.seats[p.id] = s - mv; ch.seats[np.id] = (ch.seats[np.id] ?? 0) + mv; if (!ch.seats[p.id]) delete ch.seats[p.id]; }
    if (ch.prev) ch.prev[np.id] ??= 0;
  }
  // 連立の中の政党なら、新党は政権を離れる
  const bigSplit = (lowerOf(pc)?.seats[np.id] ?? 0) >= 10 || np.sup >= 3;
  log(st, pc, day, 'split', `${p.abbr}が分裂し、新党「${np.ja}」が誕生（議員${lowerOf(pc)?.seats[np.id] ?? 0}人が移籍）`, bigSplit ? 2 : 1, 'neg');
  if (h && bigSplit) notify(st, h, day, pc.iso, 'split', `${pc.iso}:split:${p.id}:${day}`, `${ctyName(pc.iso)}：${p.abbr}が分裂`, 'neg');
  if (st.pp) pplOnSplit(st.pp, st, pc, p, np, day, ctxOf());
  return np;
}

/** 合併：議席・支持・資金を新しい政党に引き継ぐ（議席は増えない）。旧政党は履歴に残す */
export function mergeParties(st: PolState, pc: PCountry, a: Party, b: Party, day: number): Party {
  const wa = a.sup / (a.sup + b.sup || 1);
  const np = newParty(st, pc.iso, a.p.map((x, i) => x * wa + b.p[i] * (1 - wa)), day, r1((a.sup + b.sup) * 0.95), [a.id, b.id]);
  np.ja = `${a.abbr}・${b.abbr}が合流した${np.ja}`;
  np.base = r1((a.base + b.base) * 0.95);
  np.cash = clamp(a.cash + b.cash, 0, 100);
  for (const ch of pc.ch) {
    const s = (ch.seats[a.id] ?? 0) + (ch.seats[b.id] ?? 0);
    delete ch.seats[a.id]; delete ch.seats[b.id];
    if (s > 0) ch.seats[np.id] = s;
  }
  for (const x of [a, b]) { x.alive = false; x.end = { d: day, why: 'merge', into: np.id }; x.sup = 0; }
  // 政権・閣外協力の構成も引き継ぐ
  const g = pc.gov;
  const rep = (ids: string[]) => { const had = ids.some((id) => id === a.id || id === b.id); const out = ids.filter((id) => id !== a.id && id !== b.id); if (had) out.push(np.id); return out; };
  g.parties = rep(g.parties); g.support = rep(g.support);
  if (g.pres === a.id || g.pres === b.id) g.pres = np.id;
  normalize(alivePartiesOf(st, pc.iso));
  log(st, pc, day, 'merge', `${a.abbr}と${b.abbr}が合併し「${np.ja}」に`, 2, 'neu');
  if (st.pp) pplOnMerge(st.pp, st, pc, a, b, np, wa, day, ctxOf());
  return np;
}

/** 解散・消滅（データは消さず、政治史に残す）。議席を持つ政党は解散しない（無所属になる扱いを避ける） */
function cleanupParties(st: PolState, pc: PCountry, day: number, r: SeededRng) {
  for (const p of alivePartiesOf(st, pc.iso)) {
    const seats = pc.ch.reduce((a, ch) => a + (ch.seats[p.id] ?? 0), 0);
    if (seats > 0 || p.bloc) continue;
    if ((p.sup < 0.4 && p.zero >= 2) || (p.cash <= 0.5 && p.sup < 1.5) || (p.src === 'gen' && p.sup < 0.25)) {
      p.alive = false; p.end = { d: day, why: 'dissolve' };
      if (pc.gov.parties.includes(p.id)) pc.gov.parties = pc.gov.parties.filter((x) => x !== p.id);
      pc.gov.support = pc.gov.support.filter((x) => x !== p.id);
      const rest = alivePartiesOf(st, pc.iso);
      if (rest.length) { const t = p.sup / rest.length; for (const q of rest) q.sup += t; normalize(rest); }
      p.sup = 0;
      if (st.pp) pplOnPartyEnd(st.pp, st, pc, p, null, day);
      log(st, pc, day, 'dissolveP', `${p.ja}が解散（支持の低迷・資金不足）`, 1, 'neu');
    }
  }
  // 支持が低迷した小さな政党は、政策の近い大きな政党に合流する（議席も移る。議席の合計は変わらない）
  const ps = alivePartiesOf(st, pc.iso);
  const crowd = Math.max(0, ps.length - 8);
  for (const p of [...ps].sort((a, b) => a.sup - b.sup)) {
    if (p.bloc || p.sup >= 1.2 + crowd * 0.6 || ps.length <= 3 || r.next() > 0.04 + crowd * 0.08) continue;
    const lo = lowerOf(pc);
    if (lo && (lo.seats[p.id] ?? 0) > lo.n * 0.03) continue;
    const to = ps.filter((q) => q !== p && q.alive && !q.bloc && q.sup > p.sup * 3).sort((a, b) => dist(a.p, p.p) - dist(b.p, p.p))[0];
    if (!to || dist(to.p, p.p) > 1.6 + crowd * 0.3) continue;
    for (const ch of pc.ch) { const n = ch.seats[p.id]; if (n) { ch.seats[to.id] = (ch.seats[to.id] ?? 0) + n; delete ch.seats[p.id]; } }
    to.sup = r1(to.sup + p.sup); p.sup = 0;
    p.alive = false; p.end = { d: day, why: 'absorb', into: to.id };
    const rep = (ids: string[]) => { const had = ids.includes(p.id); const out = ids.filter((x) => x !== p.id); if (had && !out.includes(to.id)) out.push(to.id); return out; };
    pc.gov.parties = rep(pc.gov.parties); pc.gov.support = rep(pc.gov.support).filter((x) => !pc.gov.parties.includes(x));
    if (pc.gov.pres === p.id) pc.gov.pres = to.id;
    if (st.pp) pplOnPartyEnd(st.pp, st, pc, p, to.id, day);
    log(st, pc, day, 'absorb', `${p.abbr}が${to.abbr}に合流`, 1, 'neu');
    break;
  }
  // 政治資金：議席と支持に応じた収入、活動費
  for (const p of alivePartiesOf(st, pc.iso)) {
    const seats = pc.ch.reduce((a, ch) => a + (ch.seats[p.id] ?? 0) / Math.max(1, ch.n), 0);
    p.cash = r1(clamp(p.cash + seats * 6 + p.sup * 0.05 - 0.8, 0, 100));
  }
}

/** 履歴の整理：解散・合流から20年以上たち、どこからも参照されない政党の記録を消す（容量を一定に保つ） */
function pruneHistory(st: PolState, pc: PCountry, day: number) {
  const dead = partiesOf(st, pc.iso).filter((p) => !p.alive && p.end && day - p.end.d > YEAR * 20);
  if (!dead.length) return;
  const used = new Set<string>();
  for (const g of pc.govs) for (const id of g.parties) used.add(id);
  for (const e of pc.els) for (const x of e.r) used.add(x[0]);
  for (const ch of pc.ch) for (const id of Object.keys(ch.prev ?? {})) used.add(id);
  for (const l of st.laws) if (l.iso === pc.iso) for (const id of l.sp) used.add(id);
  for (const p of partiesOf(st, pc.iso)) if (p.alive || (p.end && day - p.end.d <= YEAR * 20)) for (const id of p.from ?? []) used.add(id);
  let n = 0;
  for (const p of dead) if (!used.has(p.id)) { delete st.p[p.id]; n++; }
  if (n) st.nid++; // 政党の索引を作り直す
}

// ========================= 法案（提案 → 審議 → 採決 → 施行 → 経済への影響） =========================
function lawNeed(def: LawDef, v: CountryView | undefined, tension: number): number {
  if (!v) return 0;
  const rec = v.phase === 'recession' || v.phase === 'depression' || v.phase === 'crisis';
  switch (def.id) {
    case 'stimulus': return rec ? 1.2 : v.growth < 1 ? 0.4 : -0.6;
    case 'austerity': return v.debt > 110 && !rec ? 0.7 : v.deficit < -6 && !rec ? 0.5 : rec ? -1 : -0.2;
    case 'works': case 'infraBig': return rec ? 0.5 : 0.1;
    case 'welfareUp': return v.unemp > v.def.unemp + 2 ? 0.6 : 0;
    case 'vatCut': return v.infl > 6 ? 0.4 : -0.2;
    case 'vatHike': return v.debt > 120 && !rec ? 0.3 : -0.4;
    case 'defense': case 'expCtl': case 'sanction': return tension > 0.5 ? 0.5 : tension > 0.35 ? 0.2 : -0.2;
    case 'tariffUp': return v.tb < 0 && tension > 0.35 ? 0.4 : -0.1;
    case 'minWage': return v.infl > 4 ? 0.3 : 0;
    default: return 0;
  }
}

function proposeLaw(w: WxState, st: PolState, pc: PCountry, day: number, r: SeededRng, V: Map<string, CountryView>) {
  if (pc.talks || pc.gov.kind === 'caretaker') return;
  const top = st.top.indexOf(pc.iso);
  const freq = top >= 0 && top < 20 ? 0.3 : top >= 0 ? 0.18 : 0.08;
  if (r.next() >= freq) return;
  const pending = st.laws.filter((l) => l.iso === pc.iso && (l.st === 'prop' || l.st === 'debate' || l.st === 'vote' || l.st === 'passed' || l.st === 'active'));
  if (pending.filter((l) => l.st !== 'active').length >= 3) return;
  // 政府の方針＝与党の政策（連立は妥協）＋指導者・派閥・経済担当の大臣の傾き（v30.1）
  const tl = tiltFor(st, pc.iso);
  const desired = (pc.gov.parties.length ? weighted(st, pc.gov.parties) : pc.pol).map((v, i) => v + (tl?.[i] ?? 0));
  const v = V.get(pc.iso);
  const ten = w.tension;
  const opts: [LawDef, number, number][] = [];
  for (const def of LAWS) {
    if (pending.some((l) => l.k === def.id || (LAW_MAP[l.k].dim === def.dim && l.st !== 'active'))) continue; // 同じ政策の重複を防ぐ
    const i = DIM_IDX[def.dim];
    const gap = (desired[i] - pc.pol[i]) * def.dir;
    const sc = Math.max(0, gap / 60) + lawNeed(def, v, ten) + r.next() * 0.15;
    if (sc > 0.35) opts.push([def, sc, gap]);
  }
  if (!opts.length) return;
  const tot = opts.reduce((a, o) => a + o[1], 0);
  let x = r.next() * tot;
  const o = opts.find((p) => (x -= p[1]) < 0) ?? opts[0];
  const size = r2(clamp(Math.abs(o[2]) / 70 + 0.3 + r.next() * 0.3, 0.3, 1.5));
  addLaw(st, pc, o[0], day, size, pc.gov.parties, false);
}

function addLaw(st: PolState, pc: PCountry, def: LawDef, day: number, size: number, sp: string[], byRef: boolean) {
  const law: Law = { id: st.nid++, iso: pc.iso, k: def.id, size, st: byRef ? 'passed' : 'prop', d0: day, dv: day + (byRef ? 0 : 15 + Math.round(hash01(`${pc.iso}${day}`, 3) * 10 + 20)), de: 0, du: 0, sp, amend: 0, yes: 0, no: 0, yesUp: null, noUp: null, reg: false, ...(byRef ? { byRef: true } : {}) };
  if (byRef) { law.de = day + Math.round((def.lag[0] + def.lag[1]) / 2); law.du = law.de + def.years * YEAR; }
  st.laws.push(law);
}

/** 採決：政党ごとの賛否（政権の政党は党議拘束、ほかは政策の向きで判断）。上院が強い国は両院で可決が必要 */
function vote(st: PolState, pc: PCountry, law: Law, def: LawDef, r: SeededRng): { pass: boolean; yes: number; no: number; yesUp: number | null; noUp: number | null; close: boolean } {
  const i = DIM_IDX[def.dim];
  const gov = new Set([...pc.gov.parties, ...(pc.gov.pres ? [pc.gov.pres] : [])]);
  const sup = new Set(pc.gov.support);
  const tally = (ch: Chamber) => {
    let yes = 0, no = 0;
    for (const [id, n] of Object.entries(ch.seats)) {
      const p = st.p[id];
      if (!p) continue;
      const lean = vecOf(p.p, id)[i] * def.dir;
      let y: number;
      if (gov.has(id)) y = lean < -40 ? 0.55 : 0.97 * p.coh + 0.03;
      else if (sup.has(id)) y = lean > -15 ? 0.85 : 0.3;
      else y = lean > 30 ? 0.75 : lean > 5 ? 0.35 : 0.05;
      const k = Math.round(n * clamp(y + gauss(r) * 0.05, 0, 1));
      yes += k; no += n - k;
    }
    yes += Math.round(ch.ind * 0.45); no += ch.ind - Math.round(ch.ind * 0.45);
    return { yes, no };
  };
  const lo = lowerOf(pc);
  if (!lo) return { pass: true, yes: 0, no: 0, yesUp: null, noUp: null, close: false };
  const a = tally(lo);
  let pass = a.yes > a.no;
  let yesUp: number | null = null, noUp: number | null = null;
  const up = pc.ch.find((c) => c.k === 'up' && c.power === 's' && c.sys !== 'ap');
  const X = instX(pc);
  if (up && pass) {
    const b = tally(up);
    yesUp = b.yes; noUp = b.no;
    if (b.yes <= b.no) {
      // v41：国ごとの制度。下院の再可決（日本は出席の3分の2）・下院の議決で成立（ドイツの異議法律・英国の引き延ばしの後）。できない国は不成立
      pass = X.ovr !== null && a.yes >= (a.yes + a.no) * X.ovr && a.yes > a.no;
    }
  }
  // v41：大統領の拒否権（大統領制）。大統領の陣営が反対する法案は拒否され、両院の再可決（3分の2など）が必要
  if (pass && X.veto && pc.feat.includes('R') && pc.gov.pres && !law.sp.includes(pc.gov.pres)) {
    const P = st.p[pc.gov.pres];
    if (P && vecOf(P.p, P.id)[i] * def.dir < -10) {
      law.veto = 1;
      const okLo = a.yes >= (a.yes + a.no) * X.veto.ovr;
      const okUp = yesUp === null || noUp === null || yesUp >= (yesUp + noUp) * X.veto.ovr;
      pass = okLo && okUp;
      if (pass) law.vo = 1;
    }
  }
  const close = !pass && a.yes >= (a.yes + a.no) * 0.42;
  return { pass, yes: a.yes, no: a.no, yesUp, noUp, close };
}

function stepLaws(w: WxState, st: PolState, day: number, r: SeededRng, h: PolHost, V: () => Map<string, CountryView>) {
  for (const law of st.laws) {
    const pc = st.c[law.iso];
    const def = LAW_MAP[law.k];
    if (!pc || !def) continue;
    if (law.st === 'prop' && day >= law.d0 + 5) law.st = 'debate';
    if ((law.st === 'debate' || law.st === 'vote') && day >= law.dv) {
      if (pc.talks || pc.gov.kind === 'caretaker') { law.dv = day + MONTH; continue; }
      let res: ReturnType<typeof vote>;
      if (law.ex) res = { pass: true, yes: 0, no: 0, yesUp: null, noUp: null, close: false }; // 予算・行政措置・規制当局の決定（議会の採決は不要）
      else if (pc.comp === 0 || pc.gov.kind === 'junta' || pc.gov.kind === 'monarch' || pc.gov.kind === 'party') res = { pass: r.next() < 0.92, yes: 0, no: 0, yesUp: null, noUp: null, close: false };
      else res = vote(st, pc, law, def, r);
      law.yes = res.yes; law.no = res.no; law.yesUp = res.yesUp; law.noUp = res.noUp;
      if (res.pass) {
        law.st = 'passed';
        law.de = day + Math.round(def.lag[0] + r.next() * (def.lag[1] - def.lag[0]));
        law.du = law.de + Math.round(def.years * YEAR * (0.75 + r.next() * 0.5));
        if (law.m) agOnLaw(st, law, 'passed', day, h, V());
        if (law.veto) agOnLaw(st, law, 'veto', day, h, V());
        const major = MAJOR_LAWS.has(def.id);
        if (major && st.pp) pplOnLaw(st.pp, pc, def.id);
        log(st, pc, day, 'passed', `「${def.name}」が成立${law.amend ? '（修正のうえ）' : ''}。${Math.round((law.de - day) / MONTH)}か月後に施行`, major ? 2 : 1, 'neu');
        const kind = def.id === 'tariffUp' || def.id === 'fta' ? 'tariff' : def.id === 'stimulus' ? 'stimulus' : 'law';
        if (major) notify(st, h, day, pc.iso, kind, `${pc.iso}:law:${law.id}`, `${ctyName(pc.iso)}：「${def.name}」が成立`, 'neu', big(st, pc.iso) && (def.id === 'tariffUp' || def.id === 'sanction'));
        if (major && isTop(st, pc.iso)) h.news({ title: `${ctyName(pc.iso)}で「${def.name}」が成立`, body: `${def.desc}。施行は約${Math.round((law.de - day) / MONTH)}か月後の予定（ゲーム内の架空の出来事）。`, importance: 2, tone: 'neu', isos: [pc.iso], inds: (DIM_IND[def.dim] ?? []).slice(0, 4), sectors: DIM_SECTOR[def.dim] });
      } else if (res.close && law.amend === 0) {
        // 修正案：規模を小さくして再審議
        law.amend = 0.4; law.size = r2(law.size * 0.6); law.st = 'debate'; law.dv = day + MONTH;
        if (law.m) agOnLaw(st, law, 'amend', day, h, V());
        log(st, pc, day, 'amend', `「${def.name}」は賛成が足りず、規模を縮小した修正案で再審議`, 1, 'neu');
      } else {
        law.st = 'failed';
        if (law.m) agOnLaw(st, law, 'failed', day, h, V());
        log(st, pc, day, 'failed', `「${def.name}」は否決（賛成${res.yes}・反対${res.no}）`, MAJOR_LAWS.has(def.id) ? 2 : 1, 'neg');
      }
      continue;
    }
    if (law.st === 'passed' && day >= law.de) {
      law.st = 'active';
      enact(w, st, pc, law, def, day, h);
      if (law.m) agOnLaw(st, law, 'active', day, h, V());
      continue;
    }
    if (law.st === 'active' && day >= law.du) {
      law.st = 'ended';
      unregister(w, law, def, h);
      if (law.m) agOnLaw(st, law, 'ended', day, h, V());
    }
  }
  // 古い法案の整理（否決・終了したものは主要国は直近6件、それ以外は2件だけ残す）
  if ((day - st.start) % MONTH === 0) {
    const cnt: Record<string, number> = {};
    for (let i = st.laws.length - 1; i >= 0; i--) {
      const l = st.laws[i];
      if (l.st !== 'failed' && l.st !== 'ended') continue;
      cnt[l.iso] = (cnt[l.iso] ?? 0) + 1;
      if (cnt[l.iso] > (isTop(st, l.iso) ? 6 : 1)) st.laws.splice(i, 1);
    }
  }
  void V;
}

/** 施行：実施中の政策の水準を動かし、既存の政府の政策（世界経済）に登録できるものは登録する（効果はそちらで出る。二重にかけない） */
function enact(w: WxState, st: PolState, pc: PCountry, law: Law, def: LawDef, day: number, h: PolHost) {
  const i = DIM_IDX[def.dim];
  pc.pol[i] = Math.round(clamp(pc.pol[i] + def.dir * law.size * 40, -100, 100));
  const det = h.detail(pc.iso);
  if (det && def.wx) {
    const target = def.wx === 'tariff' || def.wx === 'exportban' ? (det.partners[0]?.id ?? undefined) : undefined;
    const p: PolicyInst = { kind: def.wx, start: day, end: law.du, size: r2(law.size * (def.wx === 'tariff' ? 10 : 0.6)), ind: def.wxInd, target, law: law.id };
    det.policies.push(p);
    law.reg = true;
  } else if (!det && def.lite) {
    const L = h.lite(pc.iso);
    if (L) { L.pol.push({ k: def.lite, until: law.du, size: r2(law.size * 0.8), law: law.id }); law.reg = true; }
  }
  void w;
}
function unregister(w: WxState, law: Law, def: LawDef, h: PolHost) {
  const det = h.detail(law.iso);
  if (det) det.policies = det.policies.filter((p) => p.law !== law.id);
  const L = h.lite(law.iso);
  if (L) L.pol = L.pol.filter((p) => p.law !== law.id);
  void w; void def;
}

/** 施行中の法案の効果（既存の政策に登録しない部分）と選挙の反応を、日々の受け皿・追加の国の効果に足す。上限つき */
function applyEffects(w: WxState, st: PolState, day: number, h: PolHost) {
  const a = h.acc;
  const fx: PolState['fx'] = {};
  const gdpW: Record<string, number> = {};
  const tot = Object.values(WORLD_MAP).reduce((s, d) => s + d.gdpUsd, 0) || 1;
  const sum: Record<string, { g: number; inf: number; stk: number; fx: number; hpi: number; senti: number; m: number }> = {};
  const S = (iso: string) => (sum[iso] ??= { g: 0, inf: 0, stk: 0, fx: 0, hpi: 0, senti: 0, m: 0 });
  for (const law of st.laws) {
    if (law.st !== 'active') continue;
    const def = LAW_MAP[law.k];
    if (!def) continue;
    const lvl = Math.min(1, (day - law.de) / 40) * Math.min(1, Math.max(0, law.du - day) / 60) * law.size;
    if (lvl <= 0) continue;
    const e = def.eff, s = S(law.iso);
    // 既存の政府の政策に登録した法案は、景気・物価・株価・為替（詳細の国では業種も）をそちらが計算する（二重にかけない）
    const regD = law.reg && !!detailOf(law.iso), regL = law.reg && !regD;
    if (!law.reg) { s.g += (e.g ?? 0) * lvl; s.inf += (e.inf ?? 0) * lvl; s.stk += (e.stk ?? 0) * lvl; s.fx += (e.fx ?? 0) * lvl; }
    s.hpi += (e.hpi ?? 0) * lvl; s.senti += (e.senti ?? 0) * lvl; s.m += (e.margin ?? 0) * lvl;
    const share = gdpW[law.iso] ??= Math.min(1, (WORLD_MAP[law.iso]?.gdpUsd ?? 0) / tot * 3);
    void regL;
    if (e.ind && !regD) for (const [k, v] of Object.entries(e.ind)) a.ind[k as IndustryId] = (a.ind[k as IndustryId] ?? 0) + (v ?? 0) * lvl * share;
    if (e.tension) a.tension += e.tension * lvl * Math.min(1, share * 2);
    if (e.partner) for (const pi of h.partnersOf(law.iso).slice(0, 3)) S(pi).g += e.partner * lvl * 0.5 * Math.min(1, share * 4);
  }
  // 選挙の反応（数日で減衰）と選挙前の不確実性
  for (const pc of Object.values(st.c)) {
    const pl = pc.pulse;
    if (pl) {
      const s = S(pc.iso);
      if (pc.iso !== 'JP') { s.stk += pl.stk * 0.5; s.fx += pl.fx * 0.5; }
      const share = gdpW[pc.iso] ??= Math.min(1, (WORLD_MAP[pc.iso]?.gdpUsd ?? 0) / tot * 3);
      for (const [k, v] of Object.entries(pl.ind)) a.ind[k as IndustryId] = (a.ind[k as IndustryId] ?? 0) + v * share * 0.5;
      pl.stk *= 0.5; pl.fx *= 0.5;
      for (const k of Object.keys(pl.ind)) { pl.ind[k] *= 0.6; if (Math.abs(pl.ind[k]) < 0.05) delete pl.ind[k]; }
      if (Math.abs(pl.stk) < 1e-4 && Math.abs(pl.fx) < 1e-4 && !Object.keys(pl.ind).length) pc.pulse = null;
    }
    if (pc.unc > 0.35) { const det = detailOf(pc.iso); if (det) a.stress[det] = (a.stress[det] ?? 0) + Math.min(0.0015, (pc.unc - 0.35) * 0.002); }
  }
  for (const [iso, s0] of Object.entries(sum)) {
    // 1日の上限（ほかの景気の要因と重ならないように小さく抑える）
    const s = { g: clamp(s0.g, -0.012, 0.012), inf: clamp(s0.inf, -0.003, 0.003), stk: clamp(s0.stk, -0.03, 0.03), fx: clamp(s0.fx, -0.02, 0.02), hpi: clamp(s0.hpi, -0.001, 0.001), senti: clamp(s0.senti, -0.15, 0.15), m: clamp(s0.m, -0.015, 0.015) };
    const det = detailOf(iso);
    if (det) {
      const add = (o: Partial<Record<string, number>>, v: number) => { if (v) o[det] = (o[det] ?? 0) + v; };
      add(a.gapV, s.g); add(a.infl, s.inf); add(a.stk, s.stk); add(a.fx, s.fx); add(a.hpi, s.hpi); add(a.senti, s.senti);
    }
    // 追加の国（lite）は年率の値で渡す。企業の利益率（m）は詳細の国・国内の企業にも使う
    // 単位：g 需給ギャップの年率の押し上げ（%）、inf 物価（年率%）、fx 通貨の下落（年率%。追加の国では＋が通貨安）、stk 株価（年率%）
    if (!det) fx[iso] = { g: r2(s.g * YEAR), inf: r2(s.inf * 400), fx: r2(-s.fx * YEAR * 100), stk: r2(s.stk * YEAR * 100), m: Math.round(s.m * 1e5) / 1e5 };
    else if (s.m) fx[iso] = { g: 0, inf: 0, fx: 0, stk: 0, m: Math.round(s.m * 1e5) / 1e5 };
  }
  st.fx = fx;
  void w;
}

/** 政治の効果による企業の利益率の変化（年率。WorldEconomy.fundamentals から読む） */
export function marginOf(st: PolState | undefined, iso: string): number {
  return (st?.fx[iso] as { m?: number } | undefined)?.m ?? 0;
}

export { compatible };

// ========================= v32 世界情勢からの依頼 =========================
/** 社会不安・国際危機による政権危機と政府の対応。制度に合った形で既存の処理（連立離脱・不信任・崩壊・党首交代・解散・党大会・法案）を使う。
 *  選挙の前後・連立協議中・暫定政権のときは重ねて起こさない（同じ政権崩壊を重複させない） */
function geoRequest(st: PolState, q: import('./types').GeoReq, day: number, r: SeededRng, h: PolHost, V: Map<string, CountryView>) {
  const pc = st.c[q.iso];
  if (!pc) return;
  const lo = lowerOf(pc);
  const nextEl = Math.min(...pc.ch.map((ch) => (ch.next ?? 1e9) - day), (pc.pres?.next ?? 1e9) - day);
  const busy = !!pc.talks || pc.gov.kind === 'caretaker' || nextEl < 60 || (lo?.snap && (lo.next ?? 0) > day);
  const parl = isParl(pc);
  if (q.k === 'law') {
    const def = q.law ? LAW_MAP[q.law] : undefined;
    if (!def || busy) return;
    if (st.laws.some((l) => l.iso === pc.iso && (l.k === def.id || LAW_MAP[l.k]?.dim === def.dim) && l.st !== 'active' && l.st !== 'failed' && l.st !== 'ended')) return;
    addLaw(st, pc, def, day, 0.6, pc.gov.parties, false);
    log(st, pc, day, 'law', `${q.why}として「${def.name}」を提出`, 1, 'neu');
    return;
  }
  if (q.k === 'reshuffle' || q.k === 'resign') {
    log(st, pc, day, 'reshuffle', q.k === 'resign' ? `${q.why}で担当大臣が辞任` : `${q.why}として内閣改造`, 1, 'neu');
    return;
  }
  if (busy) { log(st, pc, day, 'crisis', `${q.why}で政権への批判が強まる（選挙・協議の最中のため政局は動かず）`, 1, 'neg'); return; }
  if (q.k === 'snap' || q.k === 'early') {
    if (lo && canDissolve(pc) && lo.next !== null && lo.next - day > MONTH * 3) {
      lo.next = day + MONTH * 2; lo.snap = true; pc.unc = clamp(pc.unc + 0.2, 0, 1);
      log(st, pc, day, 'dissolve', `${q.why}を受けて${lo.name}を解散。総選挙へ`, 3, 'neu');
      notify(st, h, day, pc.iso, 'dissolve', `${pc.iso}:diss:${day}`, `${ctyName(pc.iso)}：${q.why}を受けて議会を解散`, 'neu');
    }
    return;
  }
  if (q.k === 'realign') {
    if (parl && pc.gov.parties.length > 1) { const id = pc.gov.parties[pc.gov.parties.length - 1]; geoExit(st, pc, id, day, h, q.why); }
    return;
  }
  // 政権危機：制度ごとの処理
  pc.unc = clamp(pc.unc + 0.15 + q.sev * 0.2, 0, 1);
  log(st, pc, day, 'crisis', `${q.why}で政権危機（ゲーム内の架空の出来事）`, 2, 'neg');
  if (pc.comp >= 1 && parl) {
    const x = r.next();
    if (pc.gov.parties.length > 1 && x < 0.35) { geoExit(st, pc, pc.gov.parties[pc.gov.parties.length - 1], day, h, q.why); return; }
    if (x < 0.35 + q.sev * 0.4) {
      h.news({ title: `${ctyName(pc.iso)}の政権が${q.why}の責任を取り退陣`, body: `政権は総辞職か解散総選挙を迫られた（ゲーム内の架空の出来事）。`, importance: isTop(st, pc.iso) ? 3 : 1, tone: 'neg', isos: [pc.iso] });
      notify(st, h, day, pc.iso, 'collapse', `${pc.iso}:geo:${day}`, `${ctyName(pc.iso)}：${q.why}で政権が退陣`, 'neg', big(st, pc.iso));
      collapse(st, pc, day, r, h, V, q.why);
      return;
    }
    leadChange(st, pc, day, r, h, `${q.why}を受けて`);
    return;
  }
  if (pc.comp >= 1) {
    // 大統領制：支持率の低下・野党の支持拡大。深刻なら制度上の辞任と継承（同じ政権の中で指導者が交代）
    pc.appr = clamp(pc.appr - 3 - q.sev * 5, 4, 92);
    const opp = alivePartiesOf(st, pc.iso).filter((p) => !pc.gov.parties.includes(p.id)).sort((a, b) => b.sup - a.sup)[0];
    if (opp) opp.base = r2(clamp(opp.base + 1 + q.sev * 3, 0.1, 90));
    if (q.sev > 0.7 && r.next() < 0.3) leadChange(st, pc, day, r, h, `${q.why}を受けた大統領の辞任により`);
    return;
  }
  // 競争的な選挙がない国：党大会・指導部の見直しを前倒し
  if (pc.congress !== null) pc.congress = Math.min(pc.congress, day + 20 + Math.round(r.next() * 40));
  else if (pc.gov.kind === 'junta' || pc.gov.kind === 'monarch' || pc.gov.kind === 'transit') pc.congress = day + 30;
}
function geoExit(st: PolState, pc: PCountry, id: string, day: number, h: PolHost, why: string) {
  const g = pc.gov, p = st.p[id];
  if (!p || g.parties.length < 2 || g.parties[0] === id) return;
  const lo = lowerOf(pc);
  g.parties = g.parties.filter((x) => x !== id);
  const maj = lo ? majorityOf(lo.n - lo.vac) : 0;
  const s = seatsOf(pc, g.parties);
  log(st, pc, day, 'exit', `${p.abbr}が${why}を理由に連立政権から離脱`, 2, 'neg');
  pc.unc = clamp(pc.unc + 0.25, 0, 1);
  notify(st, h, day, pc.iso, 'collapse', `${pc.iso}:exit:${id}:${day}`, `${ctyName(pc.iso)}：${p.abbr}が連立政権から離脱`, 'neg');
  if (s < maj) { g.kind = 'minority'; g.support = g.support.filter((x) => x !== id); }
  if (st.pp) pplOnCoalitionExit(st.pp, st, pc, id, day, ctxOf());
  h.news({ title: `${ctyName(pc.iso)}で連立与党の一角が政権から離脱`, body: `${p.ja}が${why}をめぐり連立を離れ、政権は${s < maj ? '少数与党' : '過半数を維持'}となった（ゲーム内の架空の出来事）。`, importance: isTop(st, pc.iso) ? 2 : 1, tone: 'neg', isos: [pc.iso] });
}

/** 試験用（画面・ゲームからは使わない） */
export const _internals = { vote, enact, applyEffects, stepLaws, runChamberElection, formed, addLaw, budget };
