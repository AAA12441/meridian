// 世界情勢（v32）の日次処理：国の指標・国内の出来事（デモ〜内戦）・国際情勢（外交問題〜世界規模の戦争・経済制裁）・
// 政権危機（既存の政治の処理へ依頼）・和平・復興・年表。乱数は独自の g.rs だけを使う（世界経済・政治・カジノの乱数を使わない）。
import { SeededRng } from '../../rng';
import type { PCountry, PolState } from '../../politics/types';
import {
  CAUSE_NAME, CAUSE_TITLE, DEFAULT_GEO_SETTINGS, DOM_CHECK, DOM_CRISIS, DOM_DIRECT, DOM_DUR, DOM_ESC, DOM_NAME, GRACE, INTL_CAUSES, INTL_COOL,
  INTL_CRISIS, INTL_DIRECT, INTL_DUR, INTL_ESC, INTL_NAME, MONTH, OUT_NAME, REC_DUR, REC_NAME, RESP_FX, RESP_NAME, SANC_NAME, STEP, YEAR, apprRiskMult, disMult,
} from './data';
import { bumpRel, pairKey, partnerCands, relOf, relaxRels, type CompOf } from './diplomacy';
import { hash01, initC, stepC, type Involve, type SocCtx } from './society';
import type { ArmSt, DomCause, DomEv, DomLv, GeoC, GeoEv, GeoHist, GeoSettings, GeoState, GeoView, IntlEv, IntlLv, Outcome, RespId } from './types';
import { armSummary, isArmed, ledgerDay, openArm, partiesOf, rngArm, stepArmedDom, stepArmedIntl, totals, type ArmHooks } from './armed';
import { ensureMil, milDay, milWar, type MilState } from './military/mil';
import { adoptWar, civilStep, evaluate, forceOf, newWarState, resentOf, terrChange, warEnd, warOpen, warStep, warYear, type WarHost } from './war/sim';
import { geoKind, geoW, GEO_W } from './war/geo';
/** Lv2→Lv3 の地理の重みの全体の倍率（ゲームの仮定。遠隔地の対立が多い Lv1〜2 から、近い国どうしが武力紛争になりやすくする） */
const ESC_GEO = 1.6;
/** Lv1〜2（外交危機・経済制裁）の地理の弱い重み（遠方どうしの通商・外交の対立は起こりうる。ゲームの仮定） */
const GEO_SOFT = { land: 1, near: 0.8, far: 0.4 } as const;
/** 国境・領土に関わる発端（陸上の隣国・近海の国どうしだけ） */
const BORDER_CAUSE = new Set(['領有権をめぐる対立', '国境地帯の緊張', '水資源をめぐる対立', '少数民族をめぐる対立', '漁業権をめぐる対立']);
import type { WarState } from './war/types';
import { WORLD_MAP } from '../world/registry';

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const r1 = (x: number) => Math.round(x * 10) / 10;
const r3 = (x: number) => Math.round(x * 1000) / 1000;

export interface GeoNews { title: string; body: string; imp: 1 | 2 | 3; tone: 'pos' | 'neg' | 'neu'; isos: string[]; cat: 'crisis' | 'govt' | 'trade' | 'world'; ev?: number }
export interface GeoHost {
  views(): GeoView[];
  pol(): PolState | undefined;
  /** 株価指数の水準（当事国の最大下落率の計算用） */
  stkLevel(iso: string): number;
  news(n: GeoNews): void;
  notify(text: string, tone: 'pos' | 'neg' | 'neu' | 'gold', path: string): void;
  tension(): number;
  energyYoY(): number;
  foodYoY(): number;
  /** 一時的なショック（当事国・関係国）を市場へ渡す。詳細の国は日々減衰、追加の国はその場で */
  shock(iso: string, stk: number, fx: number): void;
  /** 主要な貿易相手 */
  partnersOf(iso: string): string[];
}

export function settingsOf(g: GeoState): GeoSettings { return { ...DEFAULT_GEO_SETTINGS, ...g.set }; }

export function newGeo(seed: number, day: number): GeoState {
  const r = new SeededRng((seed ^ 0x6e0c51) >>> 0);
  for (let i = 0; i < 4; i++) r.next();
  return { v: 1, rs: r.s, tn: 0.3, start: day, last: day - 1, nid: 1, c: {}, ev: [], rec: [], rel: {}, hist: [], pulse: {}, stat: { d: day, wk: [] }, cnt: {}, sent: {} };
}

/** 旧セーブ・初回：現在の経済・政治から国の指標を作る（過去の紛争は作らない） */
export function ensureGeo(w: { geo?: GeoState }, seed: number, day: number): GeoState {
  if (!w.geo) w.geo = newGeo(seed, day);
  const g = w.geo;
  g.tn ??= 0.3; g.ev ??= []; g.rec ??= []; g.rel ??= {}; g.hist ??= []; g.pulse ??= {}; g.cnt ??= {}; g.sent ??= {}; g.stat ??= { d: day, wk: [] };
  // v42：戦争の情報・領土台帳（旧セーブは初期の領土から。過去の戦争を再抽選しない）
  g.war ??= newWarState((seed * 2654435761 ^ g.start) >>> 0);
  return g;
}

interface Ctx {
  g: GeoState; day: number; r: SeededRng; set: GeoSettings; h: GeoHost; V: Map<string, GeoView>; pol: PolState | undefined;
  comp: CompOf; ramp: number; ten: number; inv: Map<string, Involve>;
  /** v35：武力紛争の乱数（g.ars）・軍事力の台帳 */ ra: SeededRng; mil: MilState | undefined; hk?: ArmHooks;
  /** v42：戦争の状態・その乱数（ws.rs）・処理の読み取り口 */ ws: WarState; wr: SeededRng; wh?: WarHost;
}

const name = (ctx: Ctx, iso: string) => ctx.V.get(iso)?.name ?? iso;
const names = (ctx: Ctx, isos: string[]) => isos.slice(0, 3).map((i) => name(ctx, i)).join('・') + (isos.length > 3 ? `など${isos.length}か国` : '');
const pcOf = (ctx: Ctx, iso: string): PCountry | undefined => ctx.pol?.c[iso];
const big = (ctx: Ctx, iso: string) => (ctx.V.get(iso)?.gdpUsd ?? 0) > 700;
const logE = (e: GeoEv, day: number, t: string) => { e.log.push([day, t]); if (e.log.length > 14) e.log.splice(1, 1); };
const span = (r: SeededRng, a: number, b: number) => Math.round(Math.exp(Math.log(Math.max(1, a)) + r.next() * (Math.log(b) - Math.log(Math.max(1, a)))));
const meanDur = (d: [number, number]) => Math.sqrt(Math.max(1, d[0]) * d[1]);
const govKey = (pc?: PCountry) => (pc ? pc.govs.length * 1000 + pc.gov.leaders : 0);

// ============================================================ 日次 ============================================================
export function geoDay(g: GeoState, day: number, h: GeoHost): void {
  if (day <= g.last) return;
  g.last = day;
  const set = settingsOf(g);
  const r = new SeededRng(g.rs);
  const views = h.views();
  const V = new Map(views.map((v) => [v.iso, v]));
  const pol = h.pol();
  const comp: CompOf = (iso) => pol?.c[iso]?.comp ?? 1;
  const ra = rngArm(g);
  const mil = ensureMil(g, (g.start * 2654435761 ^ g.rs[0]) >>> 0, day, views);
  g.war ??= newWarState((g.start * 2654435761 ^ g.rs[1]) >>> 0);
  const wr = new SeededRng(g.war.rs);
  const ctx: Ctx = { g, day, r, set, h, V, pol, comp, ramp: clamp((day - g.start) / GRACE, 0.15, 1), ten: g.tn, inv: involvement(g), ra, mil, ws: g.war, wr };
  humanToll(ctx);
  g.tn = Math.round((g.tn + (geoTension(g, h.tension()) - g.tn) * 0.05) * 1e4) / 1e4;
  const soc: SocCtx = { energyYoY: h.energyYoY(), foodYoY: h.foodYoY(), tension: ctx.ten };
  // 1) 国の指標（足りない国を補い、5日ごとに少しずつ目標へ）
  for (const v of views) {
    let c = g.c[v.iso];
    if (!c) { c = g.c[v.iso] = initC(v, pcOf(ctx, v.iso), soc, day); continue; }
    if ((day + hashN(v.iso)) % STEP === 0) stepC(c, v, pcOf(ctx, v.iso), ctx.inv.get(v.iso) ?? NOINV, soc, day, set.pol);
  }
  // 2) 発生中の出来事を進める（5日ごと。出来事ごとに日をずらす）
  for (const e of [...g.ev]) {
    if (e.d1 !== null && e.ph !== 'easing') continue;
    // 旧セーブで進行中の武力紛争：移行日から集計する（過去の死者は作らない）
    if (isArmed(e) && e.d1 === null && !g.arm?.[e.id]) openArm(g, e, day, ra, 1);
    // v42：旧セーブで進行中の国際の武力紛争（目的は推定・遡って割譲しない）
    if (e.t === 'i' && e.lv >= 3 && e.d1 === null && !ctx.ws.w[e.id]) adoptWar(ctx.ws, e, day);
    if ((day + e.id) % STEP !== 0) continue;
    if (e.t === 'd') stepDom(ctx, e); else stepIntl(ctx, e);
  }
  // 3) 新しい出来事
  startDom(ctx);
  startIntl(ctx);
  // 4) 復興
  for (const rc of [...g.rec]) if ((day + hashN(rc.iso)) % STEP === 0) stepRec(ctx, rc);
  // 4b) v35：武力紛争の人的被害・経済損失の台帳（毎日1回）と、年次の軍事力（年の境目に1回）
  ledgerDay(g, day, { V, mil, recPg: (iso, ev) => { const x = g.rec.find((y) => y.iso === iso && y.ev === ev); return x ? x.pg : null; }, gdpConst: (iso) => { const c = mil.c[iso]; return c ? c.g0 * c.ri : (V.get(iso)?.gdpUsd ?? 0); } }, ra);
  if (Math.floor(day / YEAR) > mil.y) milDay(mil, day, milCtx(ctx));
  warYear(warHost(ctx));
  // 5) 外交関係の戻り・終わった出来事の整理・集計（月1回）
  if ((day - g.start) % MONTH === 0) {
    const act = new Set<string>();
    for (const e of g.ev) if (e.t === 'i' && e.d1 === null) for (const a of e.a) for (const b of e.b) act.add(pairKey(a, b));
    relaxRels(g, day, act);
    g.ev = g.ev.filter((e) => e.d1 === null || e.ph === 'easing' || (e.mx > 1 && day - e.d1 < 30));
    for (const e of g.ev) if (e.d1 !== null && e.log.length > 6) e.log.splice(1, e.log.length - 6);
    for (const k of Object.keys(g.sent)) if (g.sent[k] < day - YEAR) delete g.sent[k];
    finishArms(ctx);
    const act2 = g.ev.filter((e) => e.d1 === null);
    g.stat.wk.push([day, act2.filter((e) => e.t === 'd').length, act2.filter((e) => e.t === 'i').length, g.rec.length]);
    if (g.stat.wk.length > 36) g.stat.wk.splice(0, g.stat.wk.length - 36);
    g.stat.d = day;
  }
  // 6) 政治へ渡す押し下げ（政治の週次の処理が読む。積み上げない）
  if (pol) for (const [iso, c] of Object.entries(g.c)) { const pc = pol.c[iso]; if (pc) { pc.gx = c.gx; pc.gm = c.gm; } }
  g.rs = r.s;
  g.ars = ra.s;
  g.war.rs = wr.s;
}

/** v42：戦争の処理への読み取り口（日ごとに1つ） */
function warHost(ctx: Ctx): WarHost {
  if (ctx.wh) return ctx.wh;
  ctx.wh = {
    day: ctx.day, g: ctx.g, ws: ctx.ws, r: ctx.wr, V: ctx.V, mil: ctx.mil, comp: ctx.comp, set: ctx.set, ten: ctx.ten,
    name: (iso) => name(ctx, iso),
    log: (e, t) => logE(e, ctx.day, t),
    news: (e, title, body, imp, tone) => { ctx.h.news({ title, body, imp, tone, isos: (e.t === 'i' ? [...e.a, ...e.b] : [e.iso]).slice(0, 6), cat: 'crisis', ev: e.id }); if (ctx.set.notify && imp >= 3) notifyOnce(ctx, `w${e.id}:${title}`, title, tone === 'neg' ? 'neg' : 'pos', `/world/geo/e/${e.id}`); },
    shock: (iso, s, fx) => ctx.h.shock(iso, s, fx),
    approve: (iso, d, why) => approve(ctx, iso, d, why),
    appr: (iso) => pcOf(ctx, iso)?.appr ?? 45,
    partners: (iso) => ctx.h.partnersOf(iso),
    reExpose: (e) => { nameIntl(ctx, e); exposure(ctx, e); },
    addParty: (e, iso) => { e.g0[iso] ??= govKey(pcOf(ctx, iso)); e.k0[iso] ??= ctx.h.stkLevel(iso); },
  };
  return ctx.wh;
}
/** 領土の集計の元の値（領土の変更を反映する前の人口・GDP・税率） */
const rawOf = (ctx: Ctx) => (iso: string) => { const v = ctx.V.get(iso); return v ? { pop: v.pop0 ?? v.pop ?? 1, gdp: v.gdp0 ?? v.gdpUsd, tax: WORLD_MAP[iso]?.tax ?? 20 } : undefined; };

// ============================================================ v35：武力紛争・軍事力の接続 ============================================================
/** 年次の軍事力に渡す読み取り（前年末の状態） */
function milCtx(ctx: Ctx) {
  const war = new Map<string, number>();
  for (const e of ctx.g.ev) {
    if (e.d1 !== null) continue;
    const lv = e.t === 'i' ? (e.lv >= 3 ? e.lv : 0) : e.lv === 6 ? 5 : 0;
    if (!lv || e.ph === 'frozen' || (e.ph === 'ceasefire' && (ctx.g.arm?.[e.id]?.cs ?? 0) >= 2)) continue;
    for (const iso of partiesOf(e)) war.set(iso, Math.max(war.get(iso) ?? 0, lv));
  }
  const pol = ctx.pol;
  return {
    views: ctx.V, ten: ctx.g.tn, war,
    ft: (iso: string) => ctx.g.c[iso]?.ft ?? 0,
    law: (iso: string) => (pol?.laws.some((l) => l.iso === iso && l.k === 'defense' && (l.st === 'active' || l.st === 'passed')) ? 1 : 0) - (pol?.laws.some((l) => l.iso === iso && l.k === 'defenseCut' && (l.st === 'active' || l.st === 'passed')) ? 1 : 0),
    sec: (iso: string) => clamp((pol?.c[iso]?.pol?.[4] ?? 0), -100, 100),
    fsp: (iso: string) => ctx.g.c[iso]?.fs ?? 50,
  };
}
/** 人的被害・避難・損失・和平の停滞を、疲弊の計算へ（既存の疲弊と二重にしない：sim の involvement の war を置き換える割合で） */
function humanToll(ctx: Ctx) {
  const g = ctx.g;
  if (!g.arm) return;
  for (const ar of Object.values(g.arm)) {
    for (const [iso, c] of Object.entries(ar.cas)) {
      if ((ctx.day + hashN(iso)) % STEP !== 0) continue; // 疲弊を計算する日（stepC）の国だけ
      const v = ctx.V.get(iso);
      if (!v) continue;
      const pop = Math.max(0.05, v.pop ?? 1);
      const dead20 = c.w.reduce((a, w) => a + (w[0] ?? 0) + (w[1] ?? 0) + (w[8] ?? 0), 0);
      const disp = (c.v[5] + c.v[6]) / (pop * 1e6);
      const hum = clamp(dead20 / pop / 8 + disp * 12 + (ar.mr ? 0.5 : ar.sm ? 0.25 : 0), 0, 3);
      let x = ctx.inv.get(iso);
      if (!x) ctx.inv.set(iso, (x = { dom: 0, intl: 0, sanc: 0, war: 0, rec: false }));
      x.hum = Math.max(x.hum ?? 0, hum);
    }
  }
}
/** 武力紛争の終わり：復興が終わる（または長く経つ）まで台帳を残し、年表の要約にまとめてから消す */
function finishArms(ctx: Ctx) {
  const g = ctx.g;
  if (!g.arm) return;
  for (const ar of Object.values(g.arm)) {
    if (ar.a1 === null) { if (!g.ev.some((e) => e.id === ar.id)) ar.a1 = ctx.day; continue; }
    const recOn = g.rec.some((x) => x.ev === ar.id);
    const post = Object.values(ar.lo).some((l) => l.sh > 0.002);
    const disp = Object.values(ar.cas).reduce((a, c) => a + c.v[5] + c.v[6], 0);
    const h = g.hist.find((x) => x.id === ar.id);
    if (h) h.sum = armSummary(ar, ctx.day);
    if ((!recOn && !post && ctx.day - ar.a1 > 60 && disp < 1000) || ctx.day - ar.a1 > YEAR * 12) delete g.arm[ar.id];
  }
}
function armHooks(ctx: Ctx): ArmHooks {
  if (ctx.hk) return ctx.hk;
  const withR = <T>(f: () => T): T => { const r0 = ctx.r; ctx.r = ctx.ra; try { return f(); } finally { ctx.r = r0; } };
  ctx.hk = {
    day: ctx.day, r: ctx.ra, g: ctx.g, set: ctx.set, V: ctx.V, ten: ctx.ten, mil: ctx.mil,
    name: (iso) => name(ctx, iso),
    log: (e, t) => logE(e, ctx.day, t),
    news: (e, title, body, imp, tone) => { ctx.h.news({ title, body, imp, tone, isos: partiesOf(e).slice(0, 6), cat: 'crisis', ev: e.id }); if (ctx.set.notify && imp >= 3) notifyOnce(ctx, `a${e.id}:${title}`, title, tone === 'neg' ? 'neg' : 'pos', `/world/geo/e/${e.id}`); },
    escalate: (e) => withR(() => escalateIntl(ctx, e)),
    endIntl: (e, out) => withR(() => endIntl(ctx, e, out)),
    endDom: (e, out) => withR(() => endDom(ctx, e, out)),
    approve: (iso, d, why) => approve(ctx, iso, d, why),
    relief: (e, k) => withR(() => reliefFor(ctx, e, k)),
    reshock: (e, s) => reshockFor(ctx, e, s),
    govChanged: (e) => (e.t === 'd' ? govKey(pcOf(ctx, e.iso)) !== e.g0 : [...e.a, ...e.b].some((iso) => govKey(pcOf(ctx, iso)) !== e.g0[iso])),
    appr: (iso) => pcOf(ctx, iso)?.appr ?? 45,
    crisis: (e, iso, lv) => withR(() => crisisCheck(ctx, e, iso, lv, e.t === 'd' ? 'dom' : 'esc', 1)),
    force: (e) => { const f = forceOf(warHost(ctx), e); return f ? { a: f.share, b: 1 - f.share } : null; },
  };
  return ctx.hk;
}
/** 武力紛争になったときの記録（新しい台帳） */
function armOpen(ctx: Ctx, e: GeoEv) {
  const ar = openArm(ctx.g, e, ctx.day, ctx.ra, 0);
  if (ar.a1 !== null) { ar.a1 = null; ar.re++; ar.l0 = ctx.day; ar.ms.push([ctx.day, '武力衝突が再燃']); logE(e, ctx.day, '武力衝突が再燃（同じ出来事として集計を続ける）'); }
  for (const iso of partiesOf(e)) milWar(ctx.mil, iso, e.t === 'd' ? 5 : e.lv);
  return ar;
}
/** 世界情勢の緊張度の目標：既存の世界の緊張度（長期では高止まりしやすいので一部だけ）＋発生中の国際危機 */
const TNW = [0, 0.01, 0.02, 0.04, 0.07, 0.12, 0.2, 0.35];
export function geoTension(g: GeoState, wTension: number): number {
  let x = 0.2 + 0.25 * wTension;
  for (const e of g.ev) {
    if (e.t !== 'i') continue;
    if (e.d1 === null) x += TNW[e.lv] * (e.ph === 'ceasefire' ? 0.4 : e.ph === 'frozen' ? 0.3 : 1);
    else if (e.ph === 'easing') x += 0.005 * e.sc;
  }
  return clamp(x, 0, 1);
}
const NOINV: Involve = { dom: 0, intl: 0, sanc: 0, war: 0, rec: false };
const hashN = (iso: string) => iso.charCodeAt(0) * 7 + iso.charCodeAt(1) * 3;

/** 国ごとの関わり（指標の計算用。日ごとに作り直す・保存しない） */
function involvement(g: GeoState): Map<string, Involve> {
  const m = new Map<string, Involve>();
  const I = (iso: string) => { let x = m.get(iso); if (!x) m.set(iso, (x = { dom: 0, intl: 0, sanc: 0, war: 0, rec: false })); return x; };
  for (const e of g.ev) {
    if (e.d1 !== null && e.ph !== 'easing') continue;
    if (e.t === 'd') { const x = I(e.iso); x.dom = Math.max(x.dom, e.lv); if (e.lv >= 6) x.war = Math.max(x.war, 3 * (e.ph === 'frozen' ? 0.3 : e.ph === 'ceasefire' ? 0.5 : 1)); continue; }
    const k = e.ph === 'easing' ? 0 : 1;
    const wk = e.ph === 'frozen' ? 0.3 : e.ph === 'ceasefire' ? 0.5 : 1;
    for (const iso of [...e.a, ...e.b]) { const x = I(iso); x.intl = Math.max(x.intl, e.lv * k); if (e.lv >= 3 && k) x.war = Math.max(x.war, (e.lv - 2) * wk); }
    if (e.sc) for (const iso of e.sT === 'a' ? e.a : e.b) I(iso).sanc = Math.max(I(iso).sanc, e.sc);
  }
  for (const rc of g.rec) I(rc.iso).rec = true;
  return m;
}

// ============================================================ 国内（デモ〜内戦） ============================================================
const DOM_ON = (s: GeoSettings, lv: number) => (lv <= 2 || lv === 4 ? s.demo : lv === 3 ? s.strike : s.polcrisis);

function startDom(ctx: Ctx) {
  const { g, day, r, set } = ctx;
  const active = new Set(g.ev.filter((e) => e.t === 'd' && e.d1 === null).map((e) => (e as DomEv).iso));
  for (const [iso, c] of Object.entries(g.c)) {
    if ((day + hashN(iso)) % DOM_CHECK !== 0) continue;
    if (active.has(iso) || c.cd > day) continue;
    const v = ctx.V.get(iso);
    if (!v) continue;
    const mult = disMult(c.dis) * set.freq * ctx.ramp * (1 + c.ac / 150) * (v.kind === 'r' ? 0.6 : 1);
    const lam = ([1, 2, 3, 4, 5] as DomLv[]).map((lv) => (DOM_ON(set, lv) ? -Math.log(1 - DOM_DIRECT[lv]) : 0));
    const tot = lam.reduce((a, b) => a + b, 0);
    if (!tot) continue;
    if (r.next() >= 1 - Math.exp(-tot * mult * DOM_CHECK / YEAR)) continue;
    let x = r.next() * tot, lv: DomLv = 1;
    for (let i = 0; i < 5; i++) { x -= lam[i]; if (x < 0) { lv = (i + 1) as DomLv; break; } }
    openDom(ctx, iso, c, v, lv);
  }
}

function pickCause(ctx: Ctx, iso: string, c: GeoC, lv: number): DomCause {
  const r = ctx.r, inv = ctx.inv.get(iso) ?? NOINV, pc = pcOf(ctx, iso);
  const recentEl = pc?.els.length ? ctx.day - pc.els[pc.els.length - 1].d < 40 : false;
  const taxHike = ctx.pol?.laws.some((l) => l.iso === iso && (l.k === 'vatHike' || l.k === 'incHike') && (l.st === 'active' || l.st === 'passed') && ctx.day - l.d0 < YEAR) ?? false;
  const w: [DomCause, number][] = [
    ['prices', c.lc * 1.2], ['utility', c.lc * 0.35 + c.en * 0.3], ['housing', c.lc * 0.35], ['wage', c.pt[2] * 0.8], ['jobs', c.jb * 0.9],
    ['tax', taxHike ? 60 : 8], ['pension', c.pt[5] * 0.25], ['health', c.pt[5] * 0.25], ['edu', c.pt[5] * 0.18], ['env', 10], ['agri', c.lc * 0.15 + 5],
    ['corrupt', Math.max(0, c.co - 40) * 0.8], ['election', recentEl ? 45 : 0], ['foreign', c.is * 0.4 + inv.intl * 3], ['sanction', inv.sanc * 12],
    ['antiwar', inv.war * 18], ['relief', c.ec * 0.4], ['region', c.iq * 0.25],
  ];
  if (lv === 3) for (const x of w) if (x[0] === 'wage' || x[0] === 'jobs') x[1] *= 3;
  const tot = w.reduce((a, b) => a + b[1], 0);
  let y = r.next() * tot;
  for (const [k, v] of w) { y -= v; if (y < 0) return k; }
  return 'prices';
}

function openDom(ctx: Ctx, iso: string, c: GeoC, v: GeoView, lv: DomLv) {
  const { g, day, r } = ctx;
  const cause = pickCause(ctx, iso, c, lv);
  const pc = pcOf(ctx, iso);
  const e: DomEv = {
    id: g.nid++, t: 'd', iso, lv, mx: lv, cause, d0: day, d1: null, nd: day + span(r, DOM_DUR[lv][0], DOM_DUR[lv][1]),
    pp: 0, si: 0, ei: 0, pi: 0, resp: null, rx: null, ph: 'active', out: null, up: 0, dn: 0, chk: 0, g0: govKey(pc), sh: 0, ps: 0, paid: 0, log: [],
  };
  sizeDom(ctx, e, v);
  logE(e, day, `${CAUSE_NAME[cause]}から${DOM_NAME[lv]}が発生（参加者 推定${fmtPp(e.pp)}）`);
  g.ev.push(e);
  domNews(ctx, e, true);
  approve(ctx, iso, -domHit(lv, r), `${DOM_NAME[lv]}`);
  if (lv >= 2) respond(ctx, e);
  crisisCheck(ctx, e, iso, lv, 'dom');
  shockFor(ctx, e);
}
const fmtPp = (k: number) => (k >= 1000 ? `${r1(k / 1000)}百万人` : k >= 10 ? `${Math.round(k / 10) / 100}万人`.replace('.00', '') : `${Math.round(k * 1000)}人`);
function sizeDom(ctx: Ctx, e: DomEv, v: GeoView) {
  const r = ctx.r, pop = Math.max(0.05, (ctx.V.get(e.iso) ? popOf(v) : 1));
  const base = [0, 2, 60, 400, 900, 2500, 4000][e.lv];
  e.pp = Math.round(base * Math.sqrt(pop / 50) * (0.6 + r.next() * 0.9) * 10) / 10;
  const c = ctx.g.c[e.iso];
  e.si = Math.round(clamp(e.lv * 15 + (c?.dv ?? 30) * 0.2, 0, 100));
  e.ei = Math.round(clamp(e.lv * 13 + (e.lv === 3 ? 12 : 0), 0, 100));
  e.pi = Math.round(clamp(e.lv * 14 + (100 - (pcOf(ctx, e.iso)?.appr ?? 45)) * 0.2, 0, 100));
}
const popOf = (v: GeoView) => Math.max(0.05, v.gdpUsd * 1000 / Math.max(300, v.gdpPc));
const domHit = (lv: number, r: SeededRng) => [0, 0.5, 2, 3, 4.5, 7.5, 11][lv] * (0.5 + r.next());

function domNews(ctx: Ctx, e: DomEv, first: boolean) {
  const cn = name(ctx, e.iso);
  const top = big(ctx, e.iso) || e.lv >= 4;
  const imp: 1 | 2 | 3 = e.lv >= 5 ? 3 : e.lv >= 3 || (e.lv >= 2 && big(ctx, e.iso)) ? 2 : 1;
  if (!top && e.lv < 2) return;
  const title = first
    ? (e.lv === 3 ? `${cn}で全国ストライキ、交通・物流・生産に影響` : e.lv >= 5 ? `${cn}で${DOM_NAME[e.lv]}、政府の統治が揺らぐ` : CAUSE_TITLE[e.cause].replace('{c}', cn))
    : `${cn}の${CAUSE_NAME[e.cause]}が拡大、${DOM_NAME[e.lv]}に`;
  ctx.h.news({ title, body: `参加者は推定${fmtPp(e.pp)}。${e.lv >= 4 ? '経済活動への影響が広がっています。' : '大半の抗議活動は平和的に行われています。'}（ゲーム内の架空の出来事）`, imp, tone: 'neg', isos: [e.iso], cat: 'crisis', ev: e.id });
  if (e.lv >= 4 && ctx.set.notify) notifyOnce(ctx, `d${e.id}:${e.lv}`, `${cn}：${DOM_NAME[e.lv]}`, 'neg', `/world/geo/e/${e.id}`);
}

/** 政府の対応：政治の方針・財政余力・支持率・選挙までの期間から選ぶ */
function respond(ctx: Ctx, e: DomEv) {
  const { r } = ctx;
  const c = ctx.g.c[e.iso], pc = pcOf(ctx, e.iso);
  const econ = pc ? (pc.pol[0] ?? 0) : 0; // 市場重視（＋）〜国家主導（−）の目安
  const fs = c?.fs ?? 50;
  const appr = pc?.appr ?? 45;
  const nextEl = pc ? Math.min(...pc.ch.map((ch) => (ch.next ?? 1e9) - ctx.day), (pc.pres?.next ?? 1e9) - ctx.day) : 1e9;
  const parl = !!pc && (pc.feat.includes('P') || pc.feat.includes('S'));
  const w: [RespId, number][] = [
    ['dialog', 3], ['status', 2 + (appr > 55 ? 2 : 0)],
    ['withdraw', e.cause === 'tax' || e.cause === 'edu' || e.cause === 'env' || e.cause === 'pension' || e.cause === 'utility' ? 4 : 0.5],
    ['taxcut', fs > 45 && econ > -10 ? 2 + (nextEl < YEAR ? 2 : 0) : 0.3], ['subsidy', fs > 35 ? 2.5 + (econ < 0 ? 1.5 : 0) : 0.4],
    ['prices', e.cause === 'prices' || e.cause === 'utility' ? 3 : 0.5], ['jobs', e.cause === 'jobs' ? 3.5 : 0.4], ['invest', fs > 50 ? 1 : 0.2],
    ['wage', e.cause === 'wage' ? 3 : 0.3], ['reshuffle', parl && e.lv >= 3 ? 1.5 : 0], ['resign', e.cause === 'corrupt' ? 3 : e.lv >= 4 ? 0.8 : 0],
    ['inquiry', e.cause === 'corrupt' ? 3 : 0.2], ['snap', parl && e.lv >= 4 && appr < 35 && nextEl > YEAR * 0.5 ? 1 : 0],
    ['early', !parl && pc && pc.comp >= 1 && e.lv >= 5 ? 0.6 : 0], ['realign', parl && pc && pc.gov.parties.length > 1 && e.lv >= 4 ? 0.7 : 0],
  ];
  const tot = w.reduce((a, b) => a + b[1], 0);
  let y = r.next() * tot, pick: RespId = 'dialog';
  for (const [k, v] of w) { y -= v; if (y < 0) { pick = k; break; } }
  e.resp = pick;
  const fx = RESP_FX[pick];
  e.rx = fx.dis <= -3 ? 'support' : fx.dis < 0 ? 'mixed' : 'oppose';
  if (c) c.dis = r1(clamp(c.dis + fx.dis, 0, 100));
  approve(ctx, e.iso, fx.appr, RESP_NAME[pick]);
  if (pc) pc.unc = Math.round(clamp(pc.unc + fx.unc, 0, 1) * 100) / 100;
  if (c && fx.fis) c.fs = r1(clamp(c.fs - fx.fis * 4, 0, 100));
  // 既存の法案・政治の処理に任せるもの（政治の次の日次処理で実行される。重複は政治側で防ぐ）
  if (ctx.pol && pc && (fx.law || fx.pol) && pc.comp >= 1) (ctx.pol.gq ??= []).push({ iso: e.iso, k: fx.pol ?? 'law', law: fx.law, sev: 0, why: `${CAUSE_NAME[e.cause]}への対応`, d: ctx.day });
  logE(e, ctx.day, `政府の対応：${RESP_NAME[pick]}（${fx.merit}／${fx.demerit}）`);
  if (big(ctx, e.iso) || e.lv >= 3) ctx.h.news({ title: `${name(ctx, e.iso)}政府、抗議を受け${RESP_NAME[pick]}${pick === 'status' ? 'を表明' : 'を発表'}`, body: `${fx.merit}。一方で${fx.demerit}。（ゲーム内の架空の出来事）`, imp: e.lv >= 4 ? 2 : 1, tone: pick === 'status' ? 'neg' : 'neu', isos: [e.iso], cat: 'govt', ev: e.id });
}

function stepDom(ctx: Ctx, e: DomEv) {
  const { r, day, set } = ctx;
  const c = ctx.g.c[e.iso];
  if (!c) { endDom(ctx, e, 'fade'); return; }
  if (e.lv === 6) { civilStep(warHost(ctx), e); stepArmedDom(armHooks(ctx), e, ctx.g.arm?.[e.id] ?? armOpen(ctx, e)); return; }
  const calm = e.resp ? RESP_FX[e.resp].calm : 1;
  const md = meanDur(DOM_DUR[e.lv]);
  const dm = Math.pow(disMult(c.dis), 0.6) / 1; // 不満度が高いほど悪化しやすい
  // 国家政治危機・内戦への悪化は、政治的に安定した国（制度・所得が高い）ほど起きにくい
  const vv = ctx.V.get(e.iso);
  const frag = clamp(Math.pow((100 - (vv?.stab ?? 50)) / 50, 1.5), 0.06, 2);
  const fk = e.lv === 4 ? Math.sqrt(frag) : e.lv === 5 ? frag : 1;
  const P = DOM_ESC[e.lv] * dm * (1.2 / calm) * set.freq ** 0.5 * (1 + c.ac / 200) * fk;
  const hz = e.lv < 6 && DOM_ON(set, e.lv + 1) ? 1 - Math.pow(1 - clamp(P, 0, 0.95), STEP / md) : 0;
  // 公表される見込み（目安）。内部の乱数・将来の確定結果ではない
  e.up = Math.round(clamp(P * 100, 0, 95)); e.dn = Math.round(clamp(30 * calm + (day > e.nd ? 30 : 0), 0, 95));
  if (r.next() < hz) { escalateDom(ctx, e); return; }
  const endHz = day >= e.nd ? 0.45 * calm : 0.04 * calm;
  if (r.next() < endHz) {
    if (e.lv >= 4 && r.next() < 0.45) { // 縮小してしばらく続く
      e.lv = (e.lv - 1) as DomLv; e.ph = 'shrink'; e.nd = day + span(r, DOM_DUR[e.lv][0], DOM_DUR[e.lv][1]);
      logE(e, day, `抗議活動は縮小（${DOM_NAME[e.lv]}の規模）`);
      return;
    }
    const pc = pcOf(ctx, e.iso);
    const out: Outcome = govKey(pc) !== e.g0 ? 'gov' : e.resp === 'withdraw' || e.resp === 'wage' || e.resp === 'taxcut' ? 'concede' : e.resp && e.resp !== 'status' ? 'resp' : r.next() < 0.6 ? 'calm' : 'fade';
    endDom(ctx, e, out);
  } else if (day > e.nd + 30 && e.lv >= 4) e.ph = 'protract';
}

function escalateDom(ctx: Ctx, e: DomEv) {
  const { r, day } = ctx;
  e.lv = (e.lv + 1) as DomLv;
  e.mx = Math.max(e.mx, e.lv) as DomLv;
  e.ph = 'spread';
  e.nd = day + span(r, DOM_DUR[e.lv][0], DOM_DUR[e.lv][1]);
  const v = ctx.V.get(e.iso);
  if (v) sizeDom(ctx, e, v);
  logE(e, day, `${DOM_NAME[e.lv]}に拡大（参加者 推定${fmtPp(e.pp)}）`);
  if (e.lv === 6) armOpen(ctx, e);
  domNews(ctx, e, false);
  approve(ctx, e.iso, -domHit(e.lv, r), DOM_NAME[e.lv]);
  if (e.lv >= 2 && (!e.resp || e.lv >= 4)) respond(ctx, e);
  crisisCheck(ctx, e, e.iso, e.lv, 'dom');
  shockFor(ctx, e);
}

function endDom(ctx: Ctx, e: DomEv, out: Outcome) {
  const { g, day } = ctx;
  e.d1 = day; e.ph = 'ended'; e.out = out;
  const ar = g.arm?.[e.id];
  if (ar && ar.a1 === null) { ar.a1 = day; ar.ms.push([day, '終結']); }
  logE(e, day, `終了：${OUT_NAME[out]}`);
  const c = g.c[e.iso];
  if (c) { c.cd = day + 20 + e.mx * 10; if (out === 'concede' || out === 'resp') c.dis = r1(clamp(c.dis - 2, 0, 100)); }
  // 終わったときの市場の反応（予想より軽く済めば戻る）
  reliefFor(ctx, e, out === 'concede' || out === 'resp' || out === 'calm' ? 0.35 : 0.15);
  if (e.mx >= 4 && ctx.set.recovery) addRec(ctx, e.iso, e.id, e.mx >= 6 ? 5 : 3);
  if (e.mx >= 2 && (big(ctx, e.iso) || e.mx >= 4)) ctx.h.news({ title: `${name(ctx, e.iso)}の${CAUSE_NAME[e.cause]}、${OUT_NAME[out]}`, body: `${day - e.d0}日間続いた抗議活動は終息した。（ゲーム内の架空の出来事）`, imp: e.mx >= 4 ? 2 : 1, tone: 'pos', isos: [e.iso], cat: 'crisis', ev: e.id });
  g.cnt[`d${e.mx}`] = (g.cnt[`d${e.mx}`] ?? 0) + 1;
  if (e.mx >= 3) pushHist(ctx, e);
}

// ============================================================ 国際情勢 ============================================================
const INTL_ON = (s: GeoSettings, lv: number) => (lv === 1 ? true : lv === 2 ? s.sanction : lv <= 4 ? s.conflict : lv <= 6 ? s.war : s.worldwar);

function startIntl(ctx: Ctx) {
  const { r, set } = ctx;
  for (const lv of [1, 2, 3, 4] as IntlLv[]) {
    if (!INTL_ON(set, lv)) continue;
    const tm = clamp(1 + (lv === 1 ? 0.6 : lv === 2 ? 0.9 : 1.3) * (ctx.ten - 0.35), 0.5, 1.8);
    const lam = INTL_DIRECT[lv] * set.freq * ctx.ramp * tm;
    if (r.next() >= 1 - Math.exp(-lam / YEAR)) continue;
    openIntl(ctx, lv);
  }
}

/** 当事国を選ぶ：まず世界全体で発生を決め、外交関係と各国の情勢に応じて対象を抽選する（国の数で発生率は増えない） */
function pickPair(ctx: Ctx, lv: IntlLv): [string, string] | null {
  const { r, g, day } = ctx;
  const cands = [...ctx.V.values()].filter((v) => v.kind === 's' && v.gdpUsd > 0.5);
  const wA = cands.map((v) => { const c = g.c[v.iso]; return Math.pow(v.gdpUsd, lv <= 2 ? 0.45 : 0.25) * (lv >= 3 ? (1 + (100 - (c?.st ?? 50)) / 40) * (1 + (c?.is ?? 0) / 50) : 1) * (v.iso === 'JP' && lv >= 3 ? 0.4 : 1); });
  for (let tries = 0; tries < 6; tries++) {
    const a = cands[pickW(r, wA)].iso;
    // v42：武力紛争（Lv3〜）は地域の外の関係国（関係を保存した国・割譲後の反発がある国）も候補に入れる
    const bset = new Set(partnerCands(a));
    if (lv >= 3) for (const k of [...Object.keys(g.rel), ...Object.keys(ctx.ws.rs2)]) { const [p, q] = k.split('|'); if (p === a) bset.add(q); else if (q === a) bset.add(p); }
    const bs = [...bset].filter((b) => ctx.V.has(b) && WORLD_MAP[b]?.kind === 's').sort();
    if (!bs.length) continue;
    const reg = ctx.V.get(a)!.region;
    const wB = bs.map((b) => {
      const rel = relOf(g, a, b, ctx.comp);
      const rr = rel.r;
      if (rr && rr.cool > day && rr.lv >= lv) return 0;
      if (lv >= 3 && rel.v > 25) return 0;
      const vb = ctx.V.get(b)!;
      // 地理の重み（Lv3〜。陸上で隣接1・近海0.7・その他0.15。同じ地域の3倍とは重ねない）・割譲後の反発
      const gw = lv >= 3 ? 1 + resentOf(ctx.ws, a, b) / 40 : GEO_SOFT[geoKind(a, b)];
      void reg;
      return Math.exp(-(rel.v + 20) / 22) * gw * (b === 'JP' && lv >= 3 ? 0.4 : 1) * Math.pow(vb.gdpUsd, 0.15) * (1 + rel.tn / 40);
    });
    // v42：武力紛争（Lv3〜）は地理の区分ごとに重みを配る（陸上で隣接1・近海0.7・遠隔地0.15。区分の中は従来の重み）。
    // 候補の数が多い遠隔地が数の多さで選ばれすぎないよう、区分ごとの合計で割る（乱数を引く回数は変えない）
    if (lv >= 3) {
      const kinds = bs.map((b) => geoKind(a, b));
      const sum: Record<string, number> = {};
      wB.forEach((x, i) => { sum[kinds[i]] = (sum[kinds[i]] ?? 0) + x; });
      for (let i = 0; i < wB.length; i++) if (wB[i] > 0) wB[i] = wB[i] / sum[kinds[i]] * GEO_W[kinds[i]];
    }
    if (!wB.some((x) => x > 0)) continue;
    const b = bs[pickW(r, wB)];
    if (g.ev.some((e) => e.t === 'i' && e.d1 === null && ((e.a.includes(a) && e.b.includes(b)) || (e.a.includes(b) && e.b.includes(a))))) continue;
    return [a, b];
  }
  return null;
}
function pickW(r: SeededRng, w: number[]): number {
  const t = w.reduce((a, b) => a + b, 0);
  let x = r.next() * t;
  for (let i = 0; i < w.length; i++) { x -= w[i]; if (x < 0) return i; }
  return w.length - 1;
}

function openIntl(ctx: Ctx, lv: IntlLv) {
  const { g, day, r } = ctx;
  const pr = pickPair(ctx, lv);
  if (!pr) return;
  const [a, b] = pr;
  // v42：国境・領土に関わる発端は隣国・近海の国どうしだけ（乱数を引く回数は変えない）
  const cl = geoKind(a, b) === 'far' ? INTL_CAUSES.filter((c) => !BORDER_CAUSE.has(c)) : INTL_CAUSES;
  const cause = lv === 2 ? ['通商政策の対立', '技術の輸出規制をめぐる対立', '外交官の追放', '人権問題をめぐる対立'][Math.floor(r.next() * 4)] : cl[Math.floor(r.next() * cl.length)];
  const rel = relOf(g, a, b, ctx.comp);
  const e: IntlEv = {
    id: g.nid++, t: 'i', nm: '', cause, lv, mx: lv, a: [a], b: [b], rel: [], reg: [], d0: day, d1: null, nd: day + span(r, INTL_DUR[lv][0], INTL_DUR[lv][1]),
    ph: lv === 1 ? 'crisis' : 'active', out: null, sc: 0, sT: 'b', tk: lv === 1 ? 20 : 0, med: null, ft: 0, pg: 0, bd: {}, ex: {}, k0: {}, dd: {},
    pri: clamp((rel.tn - 30) / 100, 0, 0.5), chk: 0, g0: {}, sh: 0, ps: 0, paid: 0, log: [],
  };
  if (lv === 2) {
    // 経済制裁：関係の近い主要国が同調する
    const allies = partnerCands(a).filter((x) => x !== b && (ctx.V.get(x)?.gdpUsd ?? 0) > 400 && relOf(g, a, x, ctx.comp).v > 45).slice(0, 4);
    e.a.push(...allies);
    e.sc = 1 + Math.min(3, Math.floor(r.next() * r.next() * 5));
    e.sT = 'b';
  }
  for (const iso of [...e.a, ...e.b]) { e.g0[iso] = govKey(pcOf(ctx, iso)); e.k0[iso] = ctx.h.stkLevel(iso); }
  nameIntl(ctx, e);
  exposure(ctx, e);
  bumpRel(g, a, b, -[0, 8, 18, 25, 35, 45, 55, 65][lv], -[0, 5, 12, 15, 20, 25, 30, 35][lv], [0, 10, 12, 22, 30, 40, 45, 55][lv], e.id);
  logE(e, day, lv === 2 ? `${names(ctx, e.a)}が${names(ctx, e.b)}に経済制裁（${SANC_NAME[e.sc]}）` : `${e.cause}から${INTL_NAME[lv]}が発生`);
  g.ev.push(e);
  if (lv >= 3) { armOpen(ctx, e); warOpen(warHost(ctx), e); }
  intlNews(ctx, e, 'start');
  if (lv >= 3) for (const iso of [...e.a, ...e.b]) approve(ctx, iso, r.next() * 4, '危機の発生直後の一時的な支持の集まり');
  if (lv === 2) for (const iso of e.b) approve(ctx, iso, -(1 + r.next() * 3), '経済制裁');
  shockFor(ctx, e);
}

function nameIntl(ctx: Ctx, e: IntlEv) {
  e.nm = e.lv === 2 ? `${names(ctx, e.b)}への経済制裁` : e.lv >= 6 ? `${name(ctx, e.a[0])}・${name(ctx, e.b[0])}をめぐる${INTL_NAME[e.lv]}` : `${name(ctx, e.a[0])}・${name(ctx, e.b[0])} ${INTL_NAME[e.lv]}`;
  e.reg = [...new Set([...e.a, ...e.b].map((i) => ctx.V.get(i)?.region ?? ''))].filter(Boolean);
}

/** 影響を受ける国の度合い（当事国1、主要な貿易相手、同じ地域、エネルギーの輸入国）。開始・悪化のときだけ計算する */
function exposure(ctx: Ctx, e: IntlEv) {
  const ex: Record<string, number> = {};
  const add = (iso: string, x: number) => { if (ctx.V.has(iso)) ex[iso] = Math.max(ex[iso] ?? 0, x); };
  const parties = [...e.a, ...e.b];
  const k = e.lv >= 5 ? 1.3 : e.lv >= 3 ? 1 : 0.6;
  for (const p of parties) {
    for (const q of ctx.h.partnersOf(p)) add(q, 0.3 * k);
    const reg = ctx.V.get(p)?.region;
    [...ctx.V.values()].filter((v) => v.region === reg && v.iso !== p).sort((x, y) => y.gdpUsd - x.gdpUsd).slice(0, 6).forEach((v) => add(v.iso, 0.12 * k));
  }
  const energy = parties.some((p) => { const v = ctx.V.get(p); return !!v && (v.res.includes('crude') || v.res.includes('natgas')); });
  if (energy && e.lv >= 3) [...ctx.V.values()].filter((v) => (ctx.g.c[v.iso]?.en ?? 0) > 40).sort((x, y) => y.gdpUsd - x.gdpUsd).slice(0, 6).forEach((v) => add(v.iso, 0.08 * k));
  if (e.lv >= 6) [...ctx.V.values()].sort((x, y) => y.gdpUsd - x.gdpUsd).slice(0, 12).forEach((v) => add(v.iso, 0.2 * k));
  for (const p of parties) ex[p] = 1;
  const rows = Object.entries(ex).sort((x, y) => y[1] - x[1]).slice(0, 24);
  e.ex = Object.fromEntries(rows.map(([i, x]) => [i, Math.round(Math.min(1, x) * 100) / 100]));
  e.rel = rows.filter(([i]) => !parties.includes(i)).slice(0, 8).map(([i]) => i);
}

function intlNews(ctx: Ctx, e: IntlEv, kind: 'start' | 'esc' | 'talks' | 'cease' | 'end' | 'lift', extra = '') {
  const imp: 1 | 2 | 3 = e.lv >= 4 || (e.lv >= 3 && kind !== 'talks') ? 3 : e.lv >= 2 || [...e.a, ...e.b].some((i) => big(ctx, i)) ? 2 : 1;
  const A = names(ctx, e.a), B = names(ctx, e.b);
  const t: Record<typeof kind, string> = {
    start: e.lv === 1 ? `${A}と${B}の間で外交問題、${e.cause}` : e.lv === 2 ? `${A}が${B}に経済制裁を発表` : `${A}と${B}の${e.cause}が${INTL_NAME[e.lv]}に`,
    esc: e.lv === 2 ? `${A}と${B}の対立が深まり、経済制裁に発展` : `${e.nm.replace(INTL_NAME[e.lv], '')}の危機が拡大、${INTL_NAME[e.lv]}に`,
    talks: `${A}と${B}が外交交渉を開始${e.med ? '（国際的な仲介）' : ''}`,
    cease: `${A}と${B}が停戦で合意、和平への期待から市場は落ち着きを取り戻す`,
    end: `${e.nm}が終結：${e.out ? OUT_NAME[e.out] : ''}`,
    lift: `${B}への経済制裁が${e.sc ? `緩和（${SANC_NAME[e.sc]}）` : '解除'}、貿易の正常化へ`,
  };
  const body = kind === 'start' || kind === 'esc'
    ? `${e.lv >= 3 ? '資源価格や当事国の金融市場に影響が出ています。' : '関係国の貿易・投資への影響が懸念されています。'}${extra}（ゲーム内の架空の出来事。現実の国家間の関係や見通しを示すものではありません）`
    : `${extra}（ゲーム内の架空の出来事）`;
  if (imp === 1 && kind !== 'start') return;
  ctx.h.news({ title: t[kind], body, imp, tone: kind === 'start' || kind === 'esc' ? 'neg' : kind === 'end' && e.out === 'frozen' ? 'neu' : 'pos', isos: [...e.a, ...e.b].slice(0, 6), cat: e.lv === 2 || kind === 'lift' ? 'trade' : 'crisis', ev: e.id });
  if (ctx.set.notify && imp >= 3) notifyOnce(ctx, `i${e.id}:${kind}:${e.lv}`, t[kind], kind === 'start' || kind === 'esc' ? 'neg' : 'pos', `/world/geo/e/${e.id}`);
}

function stepIntl(ctx: Ctx, e: IntlEv) {
  const { r, day, set, g } = ctx;
  const parties = [...e.a, ...e.b];
  // 制裁の緩和中（戦闘的な状態は終わっている）：段階的に解除
  if (e.ph === 'easing') {
    if (day < (e.ez ?? 0)) return;
    const changed = parties.some((iso) => govKey(pcOf(ctx, iso)) !== e.g0[iso]);
    e.sc = Math.max(0, e.sc - 1);
    e.ez = day + Math.round((changed ? 30 : 60) + r.next() * 80);
    logE(e, day, e.sc ? `制裁を緩和（${SANC_NAME[e.sc]}）` : '制裁を解除、貿易が段階的に正常化');
    intlNews(ctx, e, 'lift');
    if (!e.sc) { e.ph = 'ended'; finishIntl(ctx, e); }
    return;
  }
  if (e.lv >= 3) {
    const ar = ctx.g.arm?.[e.id] ?? armOpen(ctx, e);
    warStep(warHost(ctx), e, ar, STEP);
    stepArmedIntl(armHooks(ctx), e, ar);
    return;
  }
  const lv = e.lv;
  const md = meanDur(INTL_DUR[lv]);
  // 経済的負担・疲弊・交渉の進み
  for (const iso of parties) e.bd[iso] = r1((e.bd[iso] ?? 0) + [0, 0, 0.04, 0.06, 0.12, 0.3, 0.4, 0.5][lv] * STEP / 5 * (e.ph === 'ceasefire' ? 0.3 : 1));
  if (lv >= 3) e.ft = r1(clamp(e.ft + lv * 0.25 * (e.ph === 'ceasefire' ? 0.3 : 1), 0, 100));
  const pw = parties.reduce((a, i) => a + (g.c[i]?.pw ?? 40), 0) / parties.length;
  const age = day - e.d0;
  e.tk = r1(clamp(e.tk + (lv <= 2 ? 1.6 : 0.5) + e.ft / 50 + (e.med ? 1.5 : 0) + pw / 60 + (age > (e.nd - e.d0) ? 2 : 0) + (r.next() - 0.45) * 3, 0, 100));
  e.pg = r1(clamp(e.ph === 'ceasefire' ? e.pg + 3 + r.next() * 4 : e.tk * 0.6, 0, 100));
  for (const iso of parties) { const k0 = e.k0[iso], k = ctx.h.stkLevel(iso); if (k0 > 0 && k > 0) e.dd[iso] = Math.min(e.dd[iso] ?? 0, r1((k / k0 - 1) * 100)); }
  if (!e.med && lv >= 3 && r.next() < 0.06) { e.med = ['g20', 'imf', 'wto'][Math.floor(r.next() * 3)]; logE(e, day, '国際的な仲介が始まる'); }
  // 悪化（7への悪化は緊張度が高いときだけ。通常状態から突然起きない）
  const nl = (lv + 1) as IntlLv;
  let P = INTL_ESC[lv] * clamp(1 + 1.0 * (ctx.ten - 0.35), 0.6, 1.6) * (1 - e.tk / 130) * Math.sqrt(set.freq);
  if (lv === 6) P = ctx.ten > 0.75 ? 0.14 * Math.sqrt(set.freq) : 0;
  // 多国間・世界規模の戦争には大きな経済圏が両側に関わる必要がある（小国どうしの対立は広がりにくい）
  const sideGdp = (xs: string[]) => xs.reduce((a, i) => a + (ctx.V.get(i)?.gdpUsd ?? 0), 0);
  if (lv === 5) P *= Math.max(sideGdp(e.a), sideGdp(e.b)) >= 800 ? 1 : 0.25;
  if (lv === 6 && Math.min(sideGdp(e.a), sideGdp(e.b)) < 2000) P = 0;
  if (lv === 2) P *= e.sc >= 3 ? 1.2 : 0.8;
  // v42：武力紛争（Lv3）への拡大は地理で重み付け（陸上の隣国1・近海0.7・遠隔地0.15。割譲後の反発で上がる）。乱数の使い方は変えない
  if (lv === 2) P *= ESC_GEO * geoW(e.a[0], e.b[0]) * (1 + resentOf(ctx.ws, e.a[0], e.b[0]) / 40);
  const hz = lv < 7 && INTL_ON(set, nl) && e.ph !== 'ceasefire' ? 1 - Math.pow(1 - clamp(P, 0, 0.95), STEP / md) : 0;
  if (r.next() < hz) { escalateIntl(ctx, e); return; }
  // 交渉・停戦・終結
  if (lv >= 3 && e.ph !== 'talks' && e.ph !== 'ceasefire' && e.tk > 40) { e.ph = 'talks'; logE(e, day, '外交交渉が始まる'); intlNews(ctx, e, 'talks'); return; }
  if (lv >= 3 && e.ph === 'talks' && e.tk > 75 && r.next() < 0.35) { e.ph = 'ceasefire'; logE(e, day, '停戦で合意'); intlNews(ctx, e, 'cease'); reliefFor(ctx, e, 0.25); return; }
  if (lv >= 3 && e.ph === 'active' && age > (e.nd - e.d0) * 0.7) { e.ph = 'protract'; logE(e, day, '長期化'); }
  const endHz = (day >= e.nd ? 0.3 : 0.02) * (e.ph === 'ceasefire' ? 3 : 1) * (0.5 + e.tk / 100);
  if (r.next() < endHz || (e.ph === 'ceasefire' && e.pg >= 100)) {
    // 縮小（高い段階は一段下がって続くこともある）
    if (lv >= 4 && e.ph !== 'ceasefire' && r.next() < 0.3) { e.lv = (lv - 1) as IntlLv; e.ph = 'shrink'; e.nd = day + span(r, INTL_DUR[e.lv][0], INTL_DUR[e.lv][1]); nameIntl(ctx, e); logE(e, day, `${INTL_NAME[e.lv]}の規模に縮小`); return; }
    endIntl(ctx, e);
  }
}

function escalateIntl(ctx: Ctx, e: IntlEv) {
  const { r, day, g } = ctx;
  e.lv = (e.lv + 1) as IntlLv;
  e.mx = Math.max(e.mx, e.lv) as IntlLv;
  e.ph = 'spread';
  e.nd = day + span(r, INTL_DUR[e.lv][0], INTL_DUR[e.lv][1]);
  e.tk = r1(e.tk * 0.5);
  e.pri = e.ph === 'spread' && e.log.some((x) => x[1] === '長期化') ? 0.3 : 0.1;
  if (e.lv === 2 && !e.sc) { e.sc = 1 + Math.floor(r.next() * 2); e.sT = 'b'; }
  if (e.lv >= 4 && e.sc < e.lv - 2) { e.sc = Math.min(5, e.lv - 2); }
  // v42：武力紛争になったら戦争の情報を作る（経済制裁の同調国は自動で参戦させない）。
  // 多国間・世界規模への拡大では、第三国の参加をすぐに再評価する（関係国を自動で加えない。理由と規模を記録して参加する）
  if (e.lv >= 3) {
    const wh = warHost(ctx);
    const w = ctx.ws.w[e.id] ?? warOpen(wh, e);
    if (e.lv >= 6) evaluate(wh, e, w, true);
  }
  void relOf; void g;
  nameIntl(ctx, e);
  exposure(ctx, e);
  bumpRel(g, e.a[0], e.b[0], -12, -8, 12, e.id);
  logE(e, day, `${INTL_NAME[e.lv]}に拡大${e.sc ? `（制裁：${SANC_NAME[e.sc]}）` : ''}`);
  if (e.lv >= 3) { const ar = ctx.g.arm?.[e.id] ?? armOpen(ctx, e); if (ar.a0 !== day) { ar.l0 = day; ar.nom = Math.max(20, e.nd - day); } for (const iso of [...e.a, ...e.b]) milWar(ctx.mil, iso, e.lv); }
  intlNews(ctx, e, 'esc');
  if (e.lv >= 3) for (const iso of [...e.a, ...e.b]) { crisisCheck(ctx, e, iso, e.lv, 'esc'); }
  shockFor(ctx, e);
}

/** 結果：短期間なら早期和平、仲介、双方の力の差、政権交代など。双方に異なる政治評価を付ける */
function endIntl(ctx: Ctx, e: IntlEv, force?: Outcome) {
  const { r, day, g } = ctx;
  const parties = [...e.a, ...e.b];
  const dur = day - e.d0, nom = Math.max(1, e.nd - e.d0);
  const strength = (side: string[]) => side.reduce((s, i) => s + Math.sqrt(ctx.V.get(i)?.gdpUsd ?? 1) * ((g.c[i]?.st ?? 50) / 100) * (1 - (g.c[i]?.ft ?? 0) / 150), 0) * (0.75 + r.next() * 0.5);
  const sa = strength(e.a), sb = strength(e.b);
  const regime = parties.some((iso) => govKey(pcOf(ctx, iso)) !== e.g0[iso]);
  let out: Outcome;
  if (force) out = force;
  else if (e.lv <= 2 && e.tk < 30) out = 'frozen';
  else if (dur < nom * 0.35 && e.mx <= 4) out = 'early';
  else if (regime && r.next() < 0.6) out = 'regime';
  else if (e.med && r.next() < 0.6) out = 'mediated';
  else if (e.mx >= 5 && e.tk >= 85) out = 'peace';
  else if (e.mx >= 3 && e.ph === 'ceasefire') out = 'ceasefire';
  else if (Math.abs(sa - sb) / (sa + sb) > 0.22) out = sa > sb ? 'winA' : 'winB';
  else out = 'compromise';
  e.out = out; e.d1 = day; e.ph = e.sc > 0 ? 'easing' : 'ended';
  logE(e, day, `終結：${OUT_NAME[out]}`);
  const ar = ctx.g.arm?.[e.id];
  if (ar && ar.a1 === null) { ar.a1 = day; ar.cs = 0; ar.ms.push([day, `終結：${OUT_NAME[out]}`]); }
  // v42：講和条約（既定は国境の維持。割譲は条件がそろったときだけ。条約 id で再実行しない）
  const tr = e.mx >= 3 && ctx.ws.w[e.id] ? warEnd(warHost(ctx), e, out, ar, rawOf(ctx)) : null;
  const tc = terrChange(tr);
  if (tr && ar) ar.ms.push([day, `講和：${tr.terms.length}項目`]);
  // 政治の評価（終了時の1回だけ。領土の喪失・獲得もここで一度だけ渡す）
  for (const iso of parties) {
    const side = e.a.includes(iso) ? 'a' : 'b';
    const won = (out === 'winA' && side === 'a') || (out === 'winB' && side === 'b');
    const lost = (out === 'winA' && side === 'b') || (out === 'winB' && side === 'a');
    const ft = g.c[iso]?.ft ?? 0;
    const L = e.mx;
    let d = 0;
    if (L <= 1) d = out === 'frozen' ? -r.next() * 2 : r.next() * 3;
    else if (out === 'early') d = 3 + r.next() * 9;
    else if (won) d = dur < 120 ? 5 + r.next() * 10 : -2 + r.next() * 7;
    else if (lost) d = -(L >= 5 ? 15 + r.next() * 25 : 5 + r.next() * 15);
    else if (out === 'mediated' || out === 'peace') d = 2 + r.next() * 6;
    else if (out === 'compromise' || out === 'ceasefire') d = -1 + r.next() * 4;
    else if (out === 'frozen') d = -r.next() * 3;
    d -= ft * 0.15 + Math.max(0, (e.bd[iso] ?? 0) - 3) * 0.8; // 長期化・経済的損失は成果があっても支持を下げる
    if (tc.lost.has(iso)) d -= 6 + r.next() * 6; else if (tc.gain.has(iso)) d += 1 + r.next() * 3;
    approve(ctx, iso, d, `${e.nm}の${OUT_NAME[out]}`);
    if (e.mx >= 1) {
      const m = (lost ? 1 : won ? 0.15 : out === 'compromise' || out === 'frozen' ? 0.4 : 0.25) * (tc.lost.has(iso) ? 1.5 : 1);
      crisisCheck(ctx, e, iso, e.mx, 'end', m * (1 + ft / 100));
    }
  }
  // 関係の回復・再発の防止
  const rr = bumpRel(g, e.a[0], e.b[0], out === 'peace' || out === 'mediated' || out === 'early' ? 15 : out === 'frozen' ? -5 : 6, out === 'peace' ? 10 : 2, -20, e.id);
  rr.cool = day + INTL_COOL[e.mx]; rr.lv = Math.max(rr.lv, e.mx); rr.pc += out === 'peace' || out === 'mediated' || out === 'ceasefire' ? 1 : 0;
  reliefFor(ctx, e, out === 'early' || out === 'peace' || out === 'mediated' ? 0.5 : out === 'frozen' ? 0.1 : 0.3);
  if (e.mx >= 3 && ctx.set.recovery) for (const iso of parties) addRec(ctx, iso, e.id, e.mx);
  intlNews(ctx, e, 'end', regime ? '当事国の一方で政権が交代した後に合意に至った。' : '');
  if (e.ph === 'easing') { e.ez = day + 40 + Math.round(r.next() * 60); logE(e, day, '制裁は当面維持（段階的に見直し）'); return; }
  finishIntl(ctx, e);
}
function finishIntl(ctx: Ctx, e: IntlEv) {
  ctx.g.cnt[`i${e.mx}`] = (ctx.g.cnt[`i${e.mx}`] ?? 0) + 1;
  if (e.mx >= 2) pushHist(ctx, e);
}

// ============================================================ 政権危機・支持率 ============================================================
/** 支持率を一度だけ動かす（一時的な効果は政治の週次の処理で目標へ戻るので自然に減衰する） */
function approve(ctx: Ctx, iso: string, d: number, _why: string) {
  const pc = pcOf(ctx, iso);
  if (!pc || !d) return;
  pc.appr = r1(clamp(pc.appr + d * ctx.set.pol, 4, 92));
}

/** 政権危機の判定（節目・終結で1回だけ）。確定した結果は政治の処理へ依頼として保存し、制度に合った形で処理される */
function crisisCheck(ctx: Ctx, e: GeoEv, iso: string, lv: number, kind: 'dom' | 'esc' | 'end', mult = 1) {
  if (!ctx.set.polcrisis || !ctx.pol) return;
  const bit = 1 << (kind === 'end' ? 8 + Math.min(7, lv) : lv);
  const key = e.t === 'd' ? e.chk : (e.chk ?? 0);
  if (e.t === 'd' && key & bit) return;
  if (e.t === 'i' && (e.g0[`_c${iso}${kind}${lv}`] ?? 0)) return;
  if (e.t === 'd') e.chk |= bit; else e.g0[`_c${iso}${kind}${lv}`] = 1;
  const pc = pcOf(ctx, iso);
  if (!pc) return;
  const tbl = kind === 'dom' ? DOM_CRISIS[lv as DomLv] : INTL_CRISIS[lv as IntlLv];
  const base = tbl[0] + (tbl[1] - tbl[0]) * ctx.r.next();
  const p = clamp(base * apprRiskMult(pc.appr) * mult * (kind === 'esc' ? 0.35 : 1) * ctx.set.pol, 0, 0.95);
  if (ctx.r.next() >= p) return;
  const sev = clamp(lv / (e.t === 'd' ? 6 : 7) + (1 - pc.appr / 60) * 0.3, 0.1, 1);
  const why = e.t === 'd' ? `${DOM_NAME[e.lv as DomLv]}（${CAUSE_NAME[e.cause]}）` : `${(e as IntlEv).nm}${kind === 'end' ? 'の結果' : 'の拡大'}`;
  (ctx.pol.gq ??= []).push({ iso, k: 'crisis', sev: Math.round(sev * 100) / 100, why, d: ctx.day, ev: e.id });
  logE(e, ctx.day, `${name(ctx, iso)}で政権危機（${why}）`);
}

// ============================================================ 市場の一時的な反応 ============================================================
import { DOM_STK, INTL_STK } from './data';
/** 発生・悪化のショック（段階ごとに1回だけ。事前に織り込まれていた分は小さく） */
function shockFor(ctx: Ctx, e: GeoEv) {
  const bit = 1 << e.lv;
  if (e.sh & bit) return;
  let prev = 0;
  for (let l = e.lv - 1; l >= 1; l--) if (e.sh & (1 << l)) { prev = e.t === 'd' ? DOM_STK[l as DomLv] : INTL_STK[l as IntlLv]; break; }
  e.sh |= bit;
  const tot = e.t === 'd' ? DOM_STK[e.lv as DomLv] : INTL_STK[e.lv as IntlLv];
  const pri = e.t === 'i' ? e.pri : 0;
  const s = Math.max(0, tot - prev) * 0.5 * (1 - pri) * ctx.set.mkt * (0.7 + ctx.r.next() * 0.6);
  if (s <= 0) return;
  e.ps = r3(e.ps + s);
  if (e.t === 'd') { ctx.h.shock(e.iso, -s, -s * 0.4); return; }
  for (const [iso, x] of Object.entries(e.ex)) ctx.h.shock(iso, -s * x, -s * x * (x >= 1 ? 0.5 : 0.15));
}
/** 終結・停戦の反応：ショックの一部が戻る（予想より軽く済めば上がる） */
function reliefFor(ctx: Ctx, e: GeoEv, k: number): number {
  const s = Math.min(e.ps, e.ps * k * (0.7 + ctx.r.next() * 0.6));
  if (s <= 0) return 0;
  e.ps = r3(Math.max(0, e.ps - s));
  if (e.t === 'd') { ctx.h.shock(e.iso, s, s * 0.4); return s; }
  for (const [iso, x] of Object.entries(e.ex)) ctx.h.shock(iso, s * x, s * x * (x >= 1 ? 0.5 : 0.15));
  return s;
}
/** v35：再燃のショック。停戦で戻した分（未回復の残高）の範囲でだけ下げ、ショックの累計に戻す（織り込み済みの初動ショックは再適用しない） */
function reshockFor(ctx: Ctx, e: GeoEv, s: number) {
  const x0 = s * ctx.set.mkt;
  if (x0 <= 0) return;
  e.ps = r3(e.ps + x0);
  if (e.t === 'd') { ctx.h.shock(e.iso, -x0, -x0 * 0.4); return; }
  for (const [iso, x] of Object.entries(e.ex)) ctx.h.shock(iso, -x0 * x, -x0 * x * (x >= 1 ? 0.5 : 0.15));
}

// ============================================================ 復興 ============================================================
function addRec(ctx: Ctx, iso: string, ev: number, lv: number) {
  const { g, r, day } = ctx;
  if (g.rec.some((x) => x.iso === iso)) { const x = g.rec.find((y) => y.iso === iso)!; if (lv > x.lv) { x.lv = lv; x.dur = Math.max(x.dur, span(r, REC_DUR[lv][0], REC_DUR[lv][1])); } return; }
  const d = REC_DUR[clamp(lv, 3, 7)];
  g.rec.push({ iso, ev, lv, ph: 1, d0: day, dur: span(r, d[0], d[1]), pg: 0 });
  const c = g.c[iso];
  if (c) c.rc = 0;
  if (lv >= 4 || big(ctx, iso)) ctx.h.news({ title: `${name(ctx, iso)}で復興に向けた動き、${REC_NAME[1]}から経済活動の再開へ`, body: '財政余力・国際支援・政権の安定によって復興の速さが変わります。（ゲーム内の架空の出来事）', imp: lv >= 5 ? 2 : 1, tone: 'pos', isos: [iso], cat: 'world' });
}
function stepRec(ctx: Ctx, rc: import('./types').GeoRec) {
  const { g, day, r } = ctx;
  const c = g.c[rc.iso];
  const inv = ctx.inv.get(rc.iso);
  const pc = pcOf(ctx, rc.iso);
  const speed = 100 / rc.dur * STEP * clamp(0.5 + (c?.fs ?? 50) / 100 + (c?.st ?? 50) / 200 + ((pc?.appr ?? 45) - 45) / 200 - (inv?.sanc ?? 0) * 0.08 - (inv?.war ?? 0) * 0.3, 0.15, 1.8) * (0.8 + r.next() * 0.4);
  if (rc.ph < 6) rc.pg = r1(clamp(rc.pg + speed, 0, 100));
  const ph = (rc.pg < 8 ? 1 : rc.pg < 18 ? 2 : rc.pg < 40 ? 3 : rc.pg < 78 ? 4 : rc.pg < 100 ? 5 : 6) as 1 | 2 | 3 | 4 | 5 | 6;
  if (ph !== rc.ph) {
    rc.ph = ph;
    if (ph === 4 && (rc.lv >= 4 || big(ctx, rc.iso))) ctx.h.news({ title: `${name(ctx, rc.iso)}で復興予算が成立、建設・電力・物流に需要拡大`, body: '人件費や資材価格の上昇で、関連企業の利益は企業ごとに差が出る見込み。（ゲーム内の架空の出来事）', imp: rc.lv >= 5 ? 2 : 1, tone: 'pos', isos: [rc.iso], cat: 'world' });
    if (ph === 6) { rc.dn = day; rc.res = (c?.st ?? 50) > 45 && (c?.fs ?? 50) > 25 ? 'grow' : 'stall'; for (const hh of g.hist) if (hh.id === rc.ev && hh.rec === null) hh.rec = day; }
  }
  if (c) c.rc = rc.ph === 6 ? 100 : rc.pg;
  if (rc.ph === 6 && rc.dn !== undefined && day - rc.dn > YEAR * 0.5) { g.rec = g.rec.filter((x) => x !== rc); if (c) c.rc = -1; }
}

// ============================================================ 年表・通知 ============================================================
function pushHist(ctx: Ctx, e: GeoEv) {
  const { g, day } = ctx;
  const isos = e.t === 'd' ? [e.iso] : [...e.a, ...e.b];
  const gov = isos.filter((iso) => govKey(pcOf(ctx, iso)) !== (e.t === 'd' ? e.g0 : e.g0[iso]));
  const dd = e.t === 'i' ? Math.min(0, ...Object.values(e.dd)) : -Math.round(e.ps * 1000) / 10;
  const loss = e.t === 'i' ? Math.max(0, ...Object.values(e.bd)) : r1(e.mx * 0.2);
  const h: GeoHist = {
    id: e.id, t: e.t, lv: e.mx, nm: e.t === 'd' ? `${name(ctx, e.iso)}の${DOM_NAME[e.mx]}` : e.nm, cause: e.t === 'd' ? CAUSE_NAME[e.cause] : e.cause, isos,
    d0: e.d0, d1: e.d1 ?? day, out: e.out ? OUT_NAME[e.out] : '', gov, dd: r1(dd), loss: r1(loss), rec: g.rec.some((x) => x.ev === e.id) ? null : null,
  };
  const ar = g.arm?.[e.id];
  if (ar) h.sum = armSummary(ar, day);
  g.hist.push(h);
  // 大きな出来事は永続、小さなものは直近だけ残す
  const small = g.hist.filter((x) => (x.t === 'd' ? x.lv < 5 : x.lv < 4));
  if (small.length > 50) { const drop = new Set(small.slice(0, small.length - 50)); g.hist = g.hist.filter((x) => !drop.has(x)); }
}
function notifyOnce(ctx: Ctx, key: string, text: string, tone: 'pos' | 'neg' | 'neu', path: string) {
  if (ctx.g.sent[key]) return;
  ctx.g.sent[key] = ctx.day;
  ctx.h.notify(text, tone, path);
}

/** 試験用 */
export const _geoInternals = { openDom, openIntl, escalateIntl, endIntl, stepIntl, stepDom, involvement };
export type { ArmSt };
void totals;
export type { Ctx as GeoCtx };
