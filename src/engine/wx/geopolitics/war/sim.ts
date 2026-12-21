// 戦争の進め方（v42）：開戦の動機と目的・第三国の参加と撤退（30日ごとの再評価）・実効戦力・占領と奪還・講和条約・賠償・戦後の年次処理。
// ・乱数は独自の ws.rs だけ（世界情勢の g.rs・武力紛争の g.ars・世界経済・政治の乱数を使わない）
// ・時計は世界情勢の日次（geoDay）をそのまま使う（第二の時計を作らない）。被害の台帳は armed.ts の1つだけ
// ・係数はすべてゲームの仮定（実測の戦争の確率ではない）。出来事はすべて架空
import { SeededRng } from '../../../rng';
import { WORLD, WORLD_MAP } from '../../world/registry';
import { INTL_NAME, INTL_STK, YEAR } from '../data';
import { bumpRel, pairKey, relOf, type CompOf } from '../diplomacy';
import { MI } from '../military/data';
import { milWar, type MilState } from '../military/mil';
import type { ArmSt, DomEv, GeoC, GeoSettings, GeoState, GeoView, IntlEv, Outcome } from '../types';
import { warForce, type Force } from './force';
import { borderRegion, distKm, geoKind, GEO_KIND_NAME, isLand, landNeighbors, regionById, regionLabel, regionsOf } from './geo';
import { OCC_UPKEEP, occupied, owned, regMut, regSt, regTidy, setControl, terrSummary, transfer } from './terr';
import type { Aim, Motive, PartRow, Rep, Role, Term, Treaty, WarInfo, WarState } from './types';

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const r1 = (x: number) => Math.round(x * 10) / 10;
const r3 = (x: number) => Math.round(x * 1000) / 1000;
const r4 = (x: number) => Math.round(x * 1e4) / 1e4;

export const MOTIVE_NAME: Record<Motive, string> = { crisis: '外交危機', territory: '領土問題', alliance: '同盟の防衛', interest: '海外の権益' };
export const AIM_NAME: Record<Aim, string> = { defend: '防衛', restore: '原状回復', claim: '領土要求', ally: '同盟支援', concession: '経済的譲歩' };
export const ROLE_NAME: Record<Role, string> = { med: '仲介', sanc: '制裁', econ: '経済支援', arms: '軍事援助', lim: '限定参戦', full: '全面参戦' };
export const TERM_NAME: Record<Term, string> = {
  border: '国境の維持', restore: '原状回復', withdraw: '撤兵', reparation: '賠償', demil: '非武装化', autonomy: '自治', admin: '期限付き管理', swap: '領土交換', cede: '正式な割譲', freeze: '支配線での凍結（帰属は未確定）',
};
/** 再評価の間隔・役割を変えない最短の日数・陣営あたりの参戦国の上限（ゲームの仮定） */
export const REEVAL = 30;
export const MIN_STAY = 90;
export const MAX_JOIN = 6;
/** 占領に必要な優勢の継続（日）・占領と奪還の確率（5日あたり） */
export const OCC_DAYS = 60;
export const P_OCC = 0.22;
export const P_RETAKE = 0.3;

export function newWarState(seed: number): WarState {
  const r = new SeededRng((seed ^ 0x77a2e1) >>> 0);
  for (let i = 0; i < 3; i++) r.next();
  return { v: 1, rs: r.s, w: {}, r: {}, tx: [], tr: [], rep: [], rs2: {}, cnt: {}, y: -1 };
}

/** 世界情勢から渡す読み取りと処理 */
export interface WarHost {
  day: number; g: GeoState; ws: WarState; r: SeededRng; V: Map<string, GeoView>; mil: MilState | undefined; comp: CompOf; set: GeoSettings; ten: number;
  name(iso: string): string;
  log(e: IntlEv | DomEv, t: string): void;
  news(e: IntlEv | DomEv, title: string, body: string, imp: 1 | 2 | 3, tone: 'pos' | 'neg' | 'neu'): void;
  shock(iso: string, stk: number, fx: number): void;
  approve(iso: string, d: number, why: string): void;
  appr(iso: string): number;
  partners(iso: string): string[];
  /** 当事国が変わったときの影響を受ける国の計算（sim.ts の exposure） */ reExpose(e: IntlEv): void;
  /** 当事国の株価指数・政権の目安を記録する */ addParty(e: IntlEv, iso: string): void;
}

const cnt = (ws: WarState, k: string) => { ws.cnt[k] = (ws.cnt[k] ?? 0) + 1; };
const C = (h: WarHost, iso: string): GeoC | undefined => h.g.c[iso];
const isComb = (p: PartRow | undefined) => !!p && p.d1 === null && (p.r.includes('lim') || p.r.includes('full'));
const roleStr = (p: PartRow) => p.r.map((x) => ROLE_NAME[x]).join('・') || '離脱';
const pushH = (p: PartRow, day: number, why: string) => { p.h.push([day, p.r.join(','), why]); if (p.h.length > 8) p.h.splice(0, p.h.length - 8); };

// ============================================================ 開戦 ============================================================
const TERR_CAUSE = ['領有権をめぐる対立', '国境地帯の緊張', '水資源をめぐる対立', '少数民族をめぐる対立'];
const INT_CAUSE = ['資源の権益をめぐる対立', '漁業権をめぐる対立', '通商政策の対立', '技術の輸出規制をめぐる対立'];
/** 到着までの日数（遠方ほど時間がかかる。受入国の協力で短くなる。国内防衛は0） */
export function arrDays(iso: string, toward: string, coop: boolean, home: boolean): number {
  if (home) return 0;
  const k = geoKind(iso, toward), km = distKm(iso, toward);
  const d = k === 'land' ? 3 : k === 'near' ? 12 + km / 200 : 25 + km / 250;
  return Math.round(d * (coop ? 0.6 : 1));
}
function newPart(day: number, s: 'a' | 'b' | '-', r: Role[], why: string, m: 0 | 1, al: number, arr: number, km: number): PartRow {
  return { s, r, d0: day, d1: null, dc: day, why, m, al, arr, km, dj: day, ec: 0, ax: [], sk: m ? 1 : 0, h: r.length ? [[day, r.join(','), why]] : [] };
}

/** 武力紛争になったときに戦争の情報を作る（主当事国・発端・双方の目的・対象地域・終結条件）。経済制裁から悪化した場合、制裁国は自動で参戦しない */
export function warOpen(h: WarHost, e: IntlEv): WarInfo {
  const { ws, day, r } = h;
  const ex = ws.w[e.id];
  if (ex) return ex;
  const la = e.a[0], lb = e.b[0];
  // 経済制裁の同調国（Lv2 で e.a に入った国）は制裁の役割として残し、直接の当事国から外す
  const sancA = e.a.slice(1), sancB = e.b.slice(1);
  if (e.lv >= 3) { e.a.splice(1); e.b.splice(1); }
  // 動機：発端・地理・過去の割譲（原状回復）から
  const lostA = owned(ws, lb).filter((id) => id.startsWith(`${la}-`)), lostB = owned(ws, la).filter((id) => id.startsWith(`${lb}-`));
  const near = geoKind(la, lb) !== 'far';
  let mot: Motive = TERR_CAUSE.includes(e.cause) && near ? 'territory' : e.cause === '同盟関係をめぐる対立' ? 'alliance' : INT_CAUSE.includes(e.cause) ? 'interest' : 'crisis';
  if (lostA.length || lostB.length) mot = 'territory';
  let aa: Aim = mot === 'territory' ? 'claim' : mot === 'alliance' ? 'ally' : 'concession', ab: Aim = 'defend';
  let tg: string[] = [];
  if (lostA.length) { aa = 'restore'; tg = lostA.slice(0, 2); }
  else if (lostB.length) { aa = 'defend'; ab = 'restore'; tg = lostB.slice(0, 2); }
  else if (aa === 'claim') {
    const b1 = borderRegion(lb, la);
    if (b1) { tg.push(b1.id); if (e.lv >= 5 && r.next() < 0.3) { const b2 = borderRegion(lb, la, [b1.id]); if (b2) tg.push(b2.id); } }
    if (!tg.length) aa = 'concession'; // 割譲できる地域がない（単一区画）
  }
  // 自分の地域が既に他国に占領・割譲されている国は「防衛」より「原状回復」
  const why = `${e.cause}（${GEO_KIND_NAME[geoKind(la, lb)]}・約${distKm(la, lb).toLocaleString()}km）`;
  const end = endText(h, aa, ab, la, lb, tg);
  const w: WarInfo = { id: e.id, t: 'i', la, lb, mot, why, aa, ab, tg, end, p: {}, nx: day + REEVAL, adv: 0, sh: [], cf: 0, ks: [], ab0: 0, late: 0 };
  const al0 = (iso: string, other: string) => (iso === lb ? 0.8 : geoKind(iso, other) === 'land' ? 0.5 : geoKind(iso, other) === 'near' ? 0.35 : 0.25);
  w.p[la] = newPart(day, 'a', ['full'], `主当事国（${AIM_NAME[aa]}）`, 1, al0(la, lb), arrDays(la, lb, false, false), distKm(la, lb));
  w.p[lb] = newPart(day, 'b', ['full'], `主当事国（${AIM_NAME[ab]}）`, 1, al0(lb, la), 0, distKm(la, lb));
  for (const iso of sancA) if (!w.p[iso]) w.p[iso] = newPart(day, 'a', ['sanc'], '経済制裁を継続（直接の参戦ではない）', 0, 0, 0, distKm(iso, lb));
  for (const iso of sancB) if (!w.p[iso]) w.p[iso] = newPart(day, 'b', ['sanc'], '経済制裁を継続（直接の参戦ではない）', 0, 0, 0, distKm(iso, la));
  ws.w[e.id] = w;
  h.log(e, `開戦の動機：${MOTIVE_NAME[mot]}。目的は${h.name(la)}が${AIM_NAME[aa]}、${h.name(lb)}が${AIM_NAME[ab]}${tg.length ? `（対象：${tg.map(regionLabel).join('、')}）` : ''}`);
  cnt(ws, `mot_${mot}`);
  if (geoKind(la, lb) === 'far') cnt(ws, 'farOpen');
  evaluate(h, e, w, true);
  return w;
}
function endText(h: WarHost, aa: Aim, ab: Aim, la: string, lb: string, tg: string[]): string {
  const t = tg.length ? tg.map(regionLabel).join('、') : '';
  if (aa === 'claim') return `${h.name(la)}は${t}の帰属の変更を要求。${h.name(lb)}は国境の維持を求める。講和条約で対象・譲渡元・譲渡先が合意されない限り、帰属は変わらない`;
  if (aa === 'restore' || ab === 'restore') return `${t}の原状回復が争点。停戦・凍結だけでは帰属は変わらない`;
  if (aa === 'ally') return `${h.name(la)}は同盟関係の防衛を主張。相手の撤兵・安全の保証で終結`;
  if (aa === 'concession') return `${h.name(la)}は経済的な譲歩を要求。合意・仲介・一方の疲弊で終結（領土は争点ではない）`;
  return `${h.name(lb)}の防衛。撤兵・停戦の合意で終結`;
}

/** 旧セーブで進行中の武力紛争：過去の戦争を再抽選せず、目的は推定（防衛と譲歩）・対象地域なし（遡って割譲しない） */
export function adoptWar(ws: WarState, e: IntlEv, day: number): WarInfo {
  const ex = ws.w[e.id];
  if (ex) return ex;
  const la = e.a[0], lb = e.b[0];
  const w: WarInfo = {
    id: e.id, t: 'i', la, lb, mot: 'crisis', why: `${e.cause}（旧セーブから引き継ぎ。動機は推定）`, aa: 'concession', ab: 'defend', tg: [],
    end: '旧セーブから引き継いだ戦争：目的は推定。領土は争点にしない（遡って割譲しない）', p: {}, nx: day + REEVAL, adv: 0, sh: [], cf: 0, ks: [], ab0: 0, late: 1,
  };
  e.a.forEach((iso, i) => { w.p[iso] = newPart(e.d0, 'a', [i ? 'lim' : 'full'], i ? '参戦中（旧セーブから引き継ぎ）' : '主当事国', i ? 0 : 1, i ? 0.15 : 0.4, 0, distKm(iso, lb)); });
  e.b.forEach((iso, i) => { w.p[iso] = newPart(e.d0, 'b', [i ? 'lim' : 'full'], i ? '参戦中（旧セーブから引き継ぎ）' : '主当事国', i ? 0 : 1, i ? 0.15 : 0.8, 0, distKm(iso, la)); });
  ws.w[e.id] = w;
  return w;
}

// ============================================================ 第三国の参加・撤退 ============================================================
/** 第三国の候補（主当事国の陸上の隣国・関係を保存した国・主要国。地域の外の関係国も漏らさない） */
function candidates(h: WarHost, w: WarInfo): string[] {
  const s = new Set<string>();
  for (const L of [w.la, w.lb]) {
    for (const x of landNeighbors(L)) s.add(x);
    for (const x of h.partners(L)) s.add(x);
    for (const k of Object.keys(h.g.rel)) { const [p, q] = k.split('|'); if (p === L) s.add(q); else if (q === L) s.add(p); }
  }
  for (const d of WORLD) if (d.kind === 's' && d.gdpUsd > 300) s.add(d.iso);
  s.delete(w.la); s.delete(w.lb);
  return [...s].filter((x) => h.V.has(x) && WORLD_MAP[x]?.kind === 's').sort();
}
/** 他の戦争に直接参戦している数 */
function otherWars(ws: WarState, iso: string, id: number): number {
  let n = 0;
  for (const w of Object.values(ws.w)) if (w.id !== id && isComb(w.p[iso])) n++;
  return n;
}
interface Score { side: 'a' | 'b'; s: number; why: string[]; relS: number; relO: number }
function scoreOf(h: WarHost, e: IntlEv | DomEv, w: WarInfo, iso: string): Score {
  const g = h.g;
  const relA = relOf(g, iso, w.la, h.comp).v;
  const relB = w.t === 'i' ? relOf(g, iso, w.lb, h.comp).v : -999;
  const cur = w.p[iso];
  const side: 'a' | 'b' = cur && cur.s !== '-' ? cur.s : relA >= relB ? 'a' : 'b';
  const lead = side === 'a' ? w.la : w.lb, other = side === 'a' ? w.lb : w.la;
  const relS = side === 'a' ? relA : relB, relO = w.t === 'i' ? (side === 'a' ? relB : relA) : 0;
  const why: string[] = [];
  let s = (relS - 25) / 30 + (w.t === 'i' ? (relS - relO) / 90 : 0);
  if (relS > 55) why.push(`${h.name(lead)}との関係が良好（協定・関係値からの推定）`);
  const trade = h.partners(lead).includes(iso) || h.partners(iso).includes(lead);
  if (trade) { s += 0.4; why.push(`${h.name(lead)}との貿易依存`); }
  if (w.t === 'i' && relO < -40) { s += 0.4; why.push(`${h.name(other)}との対立`); }
  if (w.t === 'i' && isLand(iso, other)) { s += 0.2; why.push(`${h.name(other)}と国境を接する`); }
  const lv = e.t === 'i' ? e.lv : 4;
  s += (lv - 3) * 0.15;
  const k = geoKind(iso, lead);
  s -= k === 'land' ? 0 : k === 'near' ? 0.1 : 0.35; // 距離だけで0にはしない
  const c = C(h, iso);
  if ((c?.fs ?? 50) < 30) { s -= 0.5; why.push('財政余力が乏しい'); }
  const ow = otherWars(h.ws, iso, w.id);
  if (ow) { s -= 0.5 * ow; why.push(`ほかの戦争に関与中（${ow}件）`); }
  s -= (c?.ft ?? 0) / 100;
  const ap = h.appr(iso);
  if (ap < 30) { s -= 0.3; why.push('政権の支持が低い'); } else if (ap > 55) s += 0.1;
  return { side, s, why, relS, relO };
}
const RANK: Role[] = ['sanc', 'econ', 'arms', 'lim', 'full'];
function targetRole(h: WarHost, e: IntlEv | DomEv, iso: string, sc: Score): Role | null {
  const gdp = h.V.get(iso)?.gdpUsd ?? 0;
  const lv = e.t === 'i' ? e.lv : 0;
  if (e.t === 'i' && sc.s >= 2.6 && gdp >= 300 && lv >= 4) return 'full';
  if (e.t === 'i' && sc.s >= 2.0 && gdp >= 30) return 'lim';
  if (sc.s >= 1.4 && gdp >= 50) return 'arms';
  if (sc.s >= 1.0 && gdp >= 80) return 'econ';
  if (e.t === 'i' && sc.s >= 0.8 && sc.relO < -15 && gdp >= 100) return 'sanc';
  return null;
}

/** 参加・撤退の再評価（開戦時・同盟国への攻撃時・以後30日ごと） */
export function evaluate(h: WarHost, e: IntlEv | DomEv, w: WarInfo, first = false): void {
  const { ws, day, r } = h;
  w.nx = day + REEVAL;
  const comb = (s: 'a' | 'b') => Object.entries(w.p).filter(([, p]) => p.s === s && isComb(p) && !p.m).length;
  for (const iso of candidates(h, w)) {
    const cur = w.p[iso];
    const sc = scoreOf(h, e, w, iso);
    const want = targetRole(h, e, iso, sc);
    const hasComb = isComb(cur);
    // ---- 撤退・縮小（最短の在籍日数を過ぎてから） ----
    if (cur && cur.d1 === null && !cur.m && day - cur.dc >= MIN_STAY) {
      const c = C(h, iso);
      const fisc = (c?.fs ?? 50) < 20, tired = (c?.ft ?? 0) > 65, unpop = h.appr(iso) < 22;
      const drop = hasComb ? (fisc || tired || unpop || sc.s < 1.4) : (!want || RANK.indexOf(want) < RANK.indexOf(cur.r[cur.r.length - 1]) - 1);
      if (drop && r.next() < (hasComb ? 0.4 : 0.3)) {
        const reason = fisc ? '財政難' : tired ? '戦争疲弊' : unpop ? '国内の反対' : '関係・情勢の変化';
        if (hasComb) {
          cur.r = cur.r.filter((x) => x !== 'lim' && x !== 'full');
          if (e.t === 'i') { const arr = cur.s === 'a' ? e.a : e.b; const i = arr.indexOf(iso); if (i > 0) arr.splice(i, 1); h.reExpose(e); }
          cnt(ws, 'withdraw');
          h.log(e, `${h.name(iso)}が${reason}で撤退（${day - cur.d0}日間参戦）`);
          h.news(e, `${h.name(iso)}、${titleOf(h, e)}から撤退`, `理由：${reason}。それまでの被害の記録は残ります。（ゲーム内の架空の出来事）`, 2, 'neu');
        } else cur.r = cur.r.slice(0, -1);
        cur.dc = day;
        if (!cur.r.length) cur.d1 = day;
        pushH(cur, day, `撤退・縮小（${reason}）`);
        continue;
      }
    }
    if (!want) continue;
    if (cur && cur.d1 === null && cur.s !== '-' && cur.s !== sc.side) continue; // 別陣営への二重参加を禁止
    if (cur && cur.d1 === null && day - cur.dc < MIN_STAY && !first) continue; // 短期の出入りを防ぐ
    const top = cur && cur.d1 === null ? cur.r.reduce((m, x) => Math.max(m, RANK.indexOf(x)), -1) : -1;
    const wi = RANK.indexOf(want);
    if (wi <= top) continue;
    // 1回の評価で1段階だけ上げる（いきなり全面参戦にしない）。戦闘の役割は確率を下げる
    const next = RANK[Math.min(wi, top + (top < 2 ? 2 : 1))];
    const combat = next === 'lim' || next === 'full';
    if (combat && comb(sc.side) >= MAX_JOIN) continue;
    if (r.next() >= (combat ? 0.22 : 0.35)) continue;
    joinRole(h, e, w, iso, sc, next);
  }
  // 仲介：双方と関係が良い大国（1か国まで）
  if (e.t === 'i' && !Object.values(w.p).some((p) => p.r.includes('med') && p.d1 === null) && e.lv >= 4 && r.next() < 0.25) {
    const m = WORLD.filter((d) => d.kind === 's' && d.gdpUsd > 500 && !w.p[d.iso] && d.iso !== w.la && d.iso !== w.lb)
      .map((d) => ({ iso: d.iso, a: relOf(h.g, d.iso, w.la, h.comp).v, b: relOf(h.g, d.iso, w.lb, h.comp).v }))
      .filter((x) => x.a > 25 && x.b > 25 && Math.abs(x.a - x.b) < 20).sort((x, y) => y.a + y.b - x.a - x.b)[0];
    if (m) { w.p[m.iso] = newPart(day, '-', ['med'], '双方と関係が良い（関係値からの推定）', 0, 0, 0, distKm(m.iso, w.lb)); h.log(e, `${h.name(m.iso)}が仲介に乗り出す`); cnt(ws, 'med'); }
  }
}
const titleOf = (h: WarHost, e: IntlEv | DomEv) => (e.t === 'i' ? e.nm : `${h.name(e.iso)}の内戦`);

function joinRole(h: WarHost, e: IntlEv | DomEv, w: WarInfo, iso: string, sc: Score, role: Role) {
  const { ws, day, mil } = h;
  const lead = sc.side === 'a' ? w.la : w.lb, other = sc.side === 'a' ? w.lb : w.la;
  let p = w.p[iso];
  if (!p || p.d1 !== null) { p = w.p[iso] = newPart(day, sc.side, [], '', 0, 0, 0, distKm(iso, w.t === 'i' ? other : lead)); }
  const why = sc.why.slice(0, 2).join('・') || '関係値からの推定';
  p.r = [...p.r.filter((x) => RANK.indexOf(x) < RANK.indexOf(role) && x !== 'lim'), role];
  p.dc = day; p.why = why;
  pushH(p, day, `${ROLE_NAME[role]}（${why}）`);
  if ((role === 'lim' || role === 'full') && e.t === 'i') {
    // 直接の参戦：当事国に加える。到着前は戦力に数えない。元の開戦日・被害はそのまま
    const side = sc.side === 'a' ? e.a : e.b;
    if (!side.includes(iso)) side.push(iso);
    h.addParty(e, iso);
    const coop = side.some((x) => x !== iso && geoKind(x, other) !== 'far' && relOf(h.g, iso, x, h.comp).v > 40);
    p.arr = arrDays(iso, other, coop, false);
    p.dj = day;
    p.al = role === 'full' ? 0.3 : 0.1;
    milWar(mil, iso, e.lv);
    h.reExpose(e);
    if (!p.sk) { p.sk = 1; const s = INTL_STK[e.lv] * (role === 'full' ? 0.25 : 0.12) * h.set.mkt; h.shock(iso, -s, -s * 0.3); }
    cnt(ws, role === 'full' ? 'joinFull' : 'joinLim');
    if (geoKind(iso, other) === 'far') cnt(ws, 'joinFar');
    h.log(e, `${h.name(iso)}が${h.name(lead)}側で${ROLE_NAME[role]}（理由：${why}。到着まで約${p.arr}日・配分${Math.round(p.al * 100)}%）`);
    h.news(e, `${h.name(iso)}が${titleOf(h, e)}に${ROLE_NAME[role]}`, `${h.name(lead)}側。理由：${why}。部隊の到着まで約${p.arr}日（ゲーム内の推計・架空の出来事）`, 3, 'neg');
    bumpRel(h.g, iso, other, -15, -10, 15, e.id);
    return;
  }
  if (role === 'arms') armsAid(h, e, w, iso, lead, p);
  if (role === 'econ') econAid(h, iso, lead, p);
  if (role === 'sanc') bumpRel(h.g, iso, other, -6, -4, 6, e.id);
  h.log(e, `${h.name(iso)}が${h.name(lead)}側を${ROLE_NAME[role]}（${why}）`);
  cnt(ws, `role_${role}`);
}
/** 軍事援助：援助元の保有から受領側へ一度だけ移す（両方の台帳に1回だけ計上。援助だけでは戦死者・敗戦処理を付けない） */
function armsAid(h: WarHost, e: IntlEv | DomEv, w: WarInfo, iso: string, to: string, p: PartRow) {
  const ms = h.mil;
  if (!ms || p.ax.length) return;
  const A = ms.c[iso], B = ms.c[to];
  if (!A || !B) return;
  for (const k of ['mbt', 'ftr'] as const) {
    const i = MI[k];
    const a = A.v[i], b = B.v[i];
    if (a === null || b === null || a <= 0) continue;
    const q = Math.floor(Math.min(a * 0.02, Math.max(1, b * 0.1)));
    if (q <= 0) continue;
    A.v[i] = a - q; B.v[i] = b + q; A.st[i] = 'g'; B.st[i] = 'g';
    p.ax.push([i, q]);
  }
  const c = C(h, iso);
  if (c) c.fs = r1(clamp(c.fs - 0.5, 0, 100));
  void e; void w;
}
/** 経済支援：援助元と受領側で同じ額（十億米ドル）を記録し、財政余力を動かす */
function econAid(h: WarHost, iso: string, to: string, p: PartRow) {
  const gd = h.V.get(iso)?.gdpUsd ?? 0, gr = h.V.get(to)?.gdpUsd ?? 1;
  const amt = r3(gd * 0.001);
  if (amt <= 0) return;
  p.ec = r3(p.ec + amt);
  const a = C(h, iso), b = C(h, to);
  if (a) a.fs = r1(clamp(a.fs - Math.min(1, amt / Math.max(1, gd) * 300), 0, 100));
  if (b) b.fs = r1(clamp(b.fs + Math.min(3, amt / Math.max(1, gr) * 300), 0, 100));
}

// ============================================================ 進行（5日ごと） ============================================================
/** 実効戦力（画面・進行の判定の両方で使う） */
export function forceOf(h: Pick<WarHost, 'ws' | 'day' | 'mil' | 'g' | 'V'>, e: IntlEv): Force | null {
  const w = h.ws.w[e.id];
  if (!w) return null;
  return warForce(h.ws, w, e.a, e.b, h.day, h.mil, h.g.c, h.V);
}

/** 国際の武力紛争の5日ごとの処理（armed.ts の進行の前） */
export function warStep(h: WarHost, e: IntlEv, ar: ArmSt | undefined, dt: number): void {
  const { ws, day, r } = h;
  const w = ws.w[e.id] ?? warOpen(h, e);
  if (day >= w.nx) evaluate(h, e, w);
  // 継続中の経済支援（60日ごと）
  if ((day - e.d0) % 60 === 0) for (const [iso, p] of Object.entries(w.p)) if (p.d1 === null && p.r.includes('econ')) econAid(h, iso, p.s === 'a' ? w.la : w.lb, p);
  const f = forceOf(h, e);
  if (!f) return;
  w.cf = f.conf; w.ks = f.keys; w.ab0 = f.abs;
  if (!w.sh.length || day - w.sh[w.sh.length - 1][0] >= 20) { w.sh.push([day, f.share]); if (w.sh.length > 30) w.sh.splice(0, w.sh.length - 30); }
  // 優勢の継続（停戦・凍結中は支配線を凍結する）
  const live = (ar?.cs ?? 0) === 0 && e.ph !== 'frozen' && e.ph !== 'ceasefire';
  if (!live) return;
  if (f.share > 0.6) w.adv = Math.max(0, w.adv) + dt;
  else if (f.share < 0.4) w.adv = Math.min(0, w.adv) - dt;
  else w.adv = w.adv > 0 ? Math.max(0, w.adv - dt) : Math.min(0, w.adv + dt);
  // 占領中の維持費（占領側）
  for (const [id, x] of occupied(ws)) {
    if (x.ew !== e.id) continue;
    const d = regionById(id);
    const lo = ar?.lo[x.c];
    if (d && lo) lo.fi = r4(lo.fi + d.prod * (h.V.get(d.iso)?.gdpUsd ?? 0) * OCC_UPKEEP * dt / YEAR);
  }
  if (e.lv < 4 || Math.abs(w.adv) < OCC_DAYS) return;
  const X: 'a' | 'b' = w.adv > 0 ? 'a' : 'b';
  const lead = X === 'a' ? w.la : w.lb, enemy = X === 'a' ? w.lb : w.la;
  const mine = X === 'a' ? e.a : e.b, theirs = X === 'a' ? e.b : e.a;
  // 1) 奪還：自陣営の地域で、相手が占領しているもの
  const lost = occupied(ws).filter(([id, x]) => mine.includes(x.o) && theirs.includes(x.c) && (x.ew === e.id || w.tg.includes(id)));
  if (lost.length) {
    if (r.next() < P_RETAKE) {
      const [id, x] = lost[0];
      const from = x.c;
      setControl(ws, id, x.o, day, '奪還', `E${e.id}`, e.id);
      dmg(ws, id, r);
      regTidy(ws, id);
      cnt(ws, 'retake');
      w.adv = Math.round(w.adv / 2);
      h.log(e, `${h.name(x.o)}が${regionLabel(id)}を奪還（${h.name(from)}の支配が終わる）`);
      h.news(e, `${h.name(x.o)}、${regionLabel(id)}の支配を回復`, '戦況の反転。帰属は変わっていません。（ゲーム内の架空の出来事）', 2, 'neu');
    }
    return;
  }
  // 2) 占領：目的が領土要求・原状回復の側は対象地域を、優勢が長く大きく続く側は相手の境界の地域を（交渉の材料として）
  const held = occupied(ws).filter(([, x]) => x.c === lead && x.ew === e.id).length;
  if (held >= 2) return;
  const aim = X === 'a' ? w.aa : w.ab;
  let tgt: string | undefined;
  if (aim === 'claim' || aim === 'restore') tgt = w.tg.find((id) => regSt(ws, id).c !== lead && theirs.includes(regSt(ws, id).c));
  else if (Math.abs(w.adv) >= OCC_DAYS * 2 && (X === 'a' ? f.share : 1 - f.share) > 0.7 && geoKind(lead, enemy) !== 'far') {
    const b = borderRegion(enemy, lead, occupied(ws).map(([id]) => id));
    if (b && regSt(ws, b.id).c === enemy && regSt(ws, b.id).o === enemy) tgt = b.id;
  }
  if (!tgt || r.next() >= P_OCC) return;
  const st = regSt(ws, tgt);
  if (st.c === lead) return;
  const prev = st.c;
  setControl(ws, tgt, lead, day, '占領', `E${e.id}`, e.id);
  dmg(ws, tgt, r);
  cnt(ws, 'occupy');
  h.log(e, `${h.name(lead)}が${regionLabel(tgt)}を占領（帰属は${h.name(regSt(ws, tgt).o)}のまま）`);
  h.news(e, `${h.name(lead)}、${regionLabel(tgt)}を占領`, `実効支配が変わりました。帰属（法的な所属）は講和条約まで変わりません。占領中の地域は生産が下がります。（ゲーム内の架空の出来事・仮想区画）`, 3, 'neg');
  const d = regionById(tgt);
  if (d) { const s = Math.min(0.03, d.prod * 0.05) * h.set.mkt; h.shock(prev, -s, -s * 0.4); }
}
function dmg(ws: WarState, id: string, r: SeededRng) { const x = regMut(ws, id); x.dm = r4(clamp(x.dm + 0.05 + r.next() * 0.1, 0, 0.6)); x.rc = r4(1 - x.dm); }

/** 内戦の海外支援（政府側への経済支援・軍事援助だけ。国家間の直接交戦・割譲は扱わない） */
export function civilStep(h: WarHost, e: DomEv): void {
  const { ws, day } = h;
  let w = ws.w[e.id];
  if (!w) {
    w = ws.w[e.id] = { id: e.id, t: 'd', la: e.iso, lb: '', mot: 'crisis', why: '内戦（国内の武力紛争）', aa: 'defend', ab: 'defend', tg: [], end: '国内の和平・統合。国家間の領土割譲は扱わない', p: {}, nx: day, adv: 0, sh: [], cf: 0, ks: [], ab0: 0, late: 0 };
    w.p[e.iso] = newPart(day, 'a', [], '政府', 1, 0, 0, 0);
  }
  if (day >= w.nx) evaluate(h, e, w);
}

// ============================================================ 講和 ============================================================
/** 終結時の講和条約（戦況・占領・疲弊・住民の反発・国際的な圧力・交渉力から。既定は国境の維持。条約 id で再実行しない） */
export function warEnd(h: WarHost, e: IntlEv, out: Outcome, ar: ArmSt | undefined, raw: (iso: string) => { pop: number; gdp: number; tax: number } | undefined): Treaty | null {
  const { ws, day, r } = h;
  const w = ws.w[e.id];
  if (!w) return null;
  const tid = `T${e.id}`;
  if (ws.tx.includes(tid)) return ws.tr.find((t) => t.id === tid) ?? null;
  const parties = [...new Set([w.la, w.lb, ...e.a, ...e.b])];
  const occ = occupied(ws).filter(([id, x]) => x.ew === e.id || (w.tg.includes(id) && x.c !== x.o));
  const touched = new Set<string>([w.la, w.lb]);
  for (const [id, x] of occ) { touched.add(x.o); touched.add(x.c); void id; }
  const recBurden = (iso: string) => { const l = ar?.lo[iso]; return l ? Math.max(0, l.rn - l.rd) : 0; };
  const snap = () => Object.fromEntries([...touched].map((iso) => [iso, [...terrSummary(ws, iso, raw), r3(recBurden(iso))]]));
  const pre = snap();
  const t: Treaty = { id: tid, ev: e.id, d: day, nm: e.nm, terms: [], ced: [], ret: [], adm: [], frz: [], aut: [], dmz: [], rep: null, pre, post: {}, why: [] };
  const sideOf = (iso: string): 'a' | 'b' | null => (e.a.includes(iso) || w.p[iso]?.s === 'a' ? 'a' : e.b.includes(iso) || w.p[iso]?.s === 'b' ? 'b' : null);
  const won = (s: 'a' | 'b' | null) => (s === 'a' && out === 'winA') || (s === 'b' && out === 'winB');
  const lost = (s: 'a' | 'b' | null) => (s === 'a' && out === 'winB') || (s === 'b' && out === 'winA');
  const ftOf = (s: 'a' | 'b') => Math.max(...(s === 'a' ? e.a : e.b).map((i) => h.g.c[i]?.ft ?? 0), 0);
  const frozen = out === 'frozen' || e.ph === 'frozen';
  if (frozen) {
    for (const [id, x] of occ) { t.frz.push([id, x.c]); const m = regMut(ws, id); m.ds = 2; m.h.push([day, '凍結', x.c, x.c, tid]); }
    t.terms.push(occ.length ? 'freeze' : 'border');
    t.why.push(occ.length ? '停戦・凍結は支配線を止めるだけで、帰属は変わらない（未確定のまま記録）' : '支配の変化はなく、国境は維持');
  } else {
    let ceded = 0;
    // 領土交換：双方が相手の地域を占領し、互いに要求している（まとめて確定）
    const aHold = occ.filter(([, x]) => sideOf(x.c) === 'a' && sideOf(x.o) === 'b'), bHold = occ.filter(([, x]) => sideOf(x.c) === 'b' && sideOf(x.o) === 'a');
    const swapOk = !w.late && aHold.length && bHold.length && (out === 'compromise' || out === 'peace' || out === 'mediated') && r.next() < 0.3;
    if (swapOk) {
      const [i1, x1] = aHold[0], [i2, x2] = bHold[0];
      const d1 = regionById(i1), d2 = regionById(i2);
      if (d1 && d2 && !d1.lock && !d2.lock && owned(ws, x1.o).length > 1 && owned(ws, x2.o).length > 1) {
        const o1 = x1.o, c1 = x1.c, o2 = x2.o, c2 = x2.c;
        if (transfer(ws, i1, o1, c1, day, tid) && transfer(ws, i2, o2, c2, day, tid)) {
          t.ced.push([i1, o1, c1], [i2, o2, c2]); t.terms.push('swap'); ceded = 2; cnt(ws, 'swap');
          t.why.push('双方が相手の地域を支配しており、交換で合意');
          resent(ws, o1, c1); resent(ws, o2, c2);
        }
      }
    }
    for (const [id, x] of occ) {
      if (t.ced.some((c) => c[0] === id)) continue;
      const d = regionById(id);
      if (!d) continue;
      const occS = sideOf(x.c), ownS = sideOf(x.o);
      const aim = occS === 'a' ? w.aa : w.ab;
      const claimant = !w.late && (aim === 'claim' || (aim === 'restore' && id.startsWith(`${x.c}-`)) || w.tg.includes(id)) && (x.c === w.la || x.c === w.lb);
      const days = day - x.cd;
      const lev = won(occS) ? 0.35 : lost(occS) ? -0.5 : 0.05;
      const ftL = ownS ? ftOf(ownS) : 0;
      // 合意の成否：戦況・占領期間・双方の疲弊・住民の反発・国際的な圧力・交渉力
      const p = 0.08 + lev + Math.min(0.3, days / 800) + ftL / 250 - (occS ? ftOf(occS) / 400 : 0) - (e.med ? 0.12 : 0) - (d.pop > 0.2 ? 0.12 : 0.04) - h.ten * 0.1;
      const xo = x.o, xc = x.c;
      const canCede = claimant && !d.lock && ceded === 0 && owned(ws, x.o).length > 1 && !ws.tx.some((q) => ws.tr.find((tt) => tt.id === q)?.ced.some((c) => c[0] === id && c[1] === x.o));
      if (canCede && r.next() < p) {
        if (transfer(ws, id, xo, xc, day, tid)) {
          t.ced.push([id, xo, xc]); ceded++; t.terms.push('cede'); cnt(ws, 'cede');
          t.why.push(`${regionLabel(id)}：${days}日間の支配・${won(occS) ? '戦況の優位' : '交渉'}・相手の疲弊（${Math.round(ftL)}）から割譲で合意`);
          resent(ws, xo, xc);
          continue;
        }
      }
      if (claimant && days > 120 && r.next() < 0.35) {
        setControl(ws, id, xo, day, '返還', tid, 0); regMut(ws, id).au = 1; t.aut.push(id); t.ret.push([id, xc, xo]); t.terms.push('autonomy');
        t.why.push(`${regionLabel(id)}：帰属は維持し、自治を認める形で返還`); continue;
      }
      if (days > 200 && !lost(occS) && r.next() < 0.2) {
        const m = regMut(ws, id); m.ds = 3; m.ad = day + YEAR * 2; t.adm.push([id, xc, m.ad]); t.terms.push('admin');
        t.why.push(`${regionLabel(id)}：${h.name(xc)}が2年間の期限付きで管理し、その後返還`); continue;
      }
      setControl(ws, id, xo, day, '返還', tid, 0); regTidy(ws, id); t.ret.push([id, xc, xo]); t.terms.push('withdraw');
    }
    if (t.ret.length && !t.terms.includes('restore')) t.terms.push('restore');
    if (!t.ced.length) { t.terms.push('border'); if (!t.why.length) t.why.push(occ.length ? '占領地は返還され、国境は維持' : '支配の変化はなく、国境は維持（勝敗にかかわらず領土の獲得なし）'); }
    // 賠償（勝者がいて、敗者の疲弊が大きいとき）
    if ((out === 'winA' || out === 'winB') && r.next() < 0.45) {
      const loser = out === 'winA' ? w.lb : w.la, winner = out === 'winA' ? w.la : w.lb;
      if ((h.g.c[loser]?.ft ?? 0) > 35) {
        const amt = r3((h.V.get(loser)?.gdpUsd ?? 0) * (0.01 + 0.02 * r.next()));
        if (amt > 0) { const rp: Rep = { id: `R${e.id}`, tr: tid, pay: loser, rcv: winner, amt, paid: 0, d0: day, yrs: 5, def: 0, lp: day }; ws.rep.push(rp); t.rep = rp.id; t.terms.push('reparation'); cnt(ws, 'rep'); t.why.push(`${h.name(loser)}が${h.name(winner)}へ5年で約${amt}十億ドルの賠償`); }
      }
    }
    if ((out === 'winA' || out === 'winB') && r.next() < 0.25) {
      const loser = out === 'winA' ? w.lb : w.la, winner = out === 'winA' ? w.la : w.lb;
      const b = borderRegion(loser, winner);
      if (b && regSt(ws, b.id).o === loser) { regMut(ws, b.id).dz = 1; t.dmz.push(b.id); t.terms.push('demil'); }
    }
  }
  t.terms = [...new Set(t.terms)];
  t.post = Object.fromEntries([...touched].map((iso) => [iso, [...terrSummary(ws, iso, raw), r3(recBurden(iso))]]));
  ws.tx.push(tid); if (ws.tx.length > 400) ws.tx.splice(0, ws.tx.length - 400);
  ws.tr.push(t); if (ws.tr.length > 40) ws.tr.splice(0, ws.tr.length - 40);
  w.tr = tid;
  for (const [id, from, to] of t.ced) {
    h.log(e, `講和条約：${regionLabel(id)}を${h.name(from)}から${h.name(to)}へ割譲`);
    const d = regionById(id);
    if (d) { const s = Math.min(0.04, d.prod * 0.08) * h.set.mkt; h.shock(from, -s, -s * 0.5); }
  }
  h.log(e, `講和の条件：${t.terms.map((x) => TERM_NAME[x]).join('・')}`);
  if (t.ced.length || t.frz.length) h.news(e, `${e.nm}の講和：${t.terms.map((x) => TERM_NAME[x]).join('・')}`, `${t.why.slice(0, 2).join('。')}。（ゲーム内の架空の出来事・仮想区画）`, 3, t.ced.length ? 'neg' : 'neu');
  void parties;
  return t;
}
function resent(ws: WarState, loser: string, gainer: string) { const k = pairKey(loser, gainer); ws.rs2[k] = Math.min(100, (ws.rs2[k] ?? 0) + 70); }

/** 割譲した国・得た国（政治の評価に一度だけ渡す） */
export function terrChange(t: Treaty | null): { lost: Set<string>; gain: Set<string> } {
  const lost = new Set<string>(), gain = new Set<string>();
  for (const [, from, to] of t?.ced ?? []) { lost.add(from); gain.add(to); }
  return { lost, gain };
}

// ============================================================ 年次（戦後） ============================================================
/** 年の境目：賠償の支払い（不能も記録）・反発の減衰・期限付き管理の返還・凍結地域の帰属交渉・設備の復旧 */
export function warYear(h: WarHost): void {
  const { ws, day, r } = h;
  const y = Math.floor(day / YEAR);
  if (ws.y < 0) { ws.y = y; return; }
  if (y <= ws.y) return;
  ws.y = y;
  for (const rp of ws.rep) {
    if (rp.def || rp.paid >= rp.amt - 1e-6) continue;
    const inst = r3(Math.min(rp.amt - rp.paid, rp.amt / rp.yrs));
    const a = h.g.c[rp.pay], b = h.g.c[rp.rcv];
    if ((a?.fs ?? 50) < 8) { rp.def = 1; cnt(ws, 'repDef'); continue; } // 支払不能：未払い分は記録したまま止まる
    rp.paid = r3(rp.paid + inst); rp.lp = day;
    const gp = h.V.get(rp.pay)?.gdpUsd ?? 1, gr = h.V.get(rp.rcv)?.gdpUsd ?? 1;
    if (a) a.fs = r1(clamp(a.fs - inst / gp * 100 * 3, 0, 100));
    if (b) b.fs = r1(clamp(b.fs + inst / gr * 100 * 3, 0, 100));
  }
  ws.rep = ws.rep.filter((x) => x.def || x.paid < x.amt - 1e-6 || day - x.lp < YEAR * 3);
  for (const [k, v] of Object.entries(ws.rs2)) {
    const [a, b] = k.split('|');
    const au = Object.entries(ws.r).some(([id, x]) => x.au && (id.startsWith(`${a}-`) || id.startsWith(`${b}-`)));
    const rel = relOf(h.g, a, b, h.comp).v;
    const k2 = (au ? 0.6 : 0.8) * (rel > 30 ? 0.8 : 1);
    const nv = Math.round(v * k2);
    if (nv < 3) delete ws.rs2[k]; else ws.rs2[k] = nv;
  }
  for (const [id, x] of Object.entries(ws.r)) {
    if (x.ds === 3 && x.ad && day >= x.ad) { setControl(ws, id, x.o, day, '期限付き管理の終了', 'adm', 0); x.ds = 0; delete x.ad; }
    else if (x.ds === 2 && !hasActive(h, x) && r.next() < 0.08) { setControl(ws, id, x.o, day, '凍結地域の帰属交渉で返還', 'frz', 0); x.ds = 0; cnt(ws, 'frzEnd'); }
    if (x.c === x.o && x.dm > 0) { x.dm = r4(x.dm * 0.85); x.rc = r4(1 - x.dm); if (x.dm < 0.002) x.dm = 0; }
    regTidy(ws, id);
  }
  // 終わった戦争の情報を整理（出来事が消えたら。条約は ws.tr に残る）
  const live = new Set(h.g.ev.map((e) => e.id));
  for (const id of Object.keys(ws.w)) if (!live.has(Number(id))) delete ws.w[Number(id)];
}
const hasActive = (h: WarHost, x: { c: string; o: string }) => h.g.ev.some((e) => e.t === 'i' && e.d1 === null && ((e.a.includes(x.c) && e.b.includes(x.o)) || (e.b.includes(x.c) && e.a.includes(x.o))));

/** 割譲後の反発（相手選びの重みに使う。0〜100） */
export const resentOf = (ws: WarState | undefined, a: string, b: string): number => ws?.rs2[pairKey(a, b)] ?? 0;
export { regionsOf, INTL_NAME };
/** 試験用 */
export const _warInternals = { joinRole, armsAid, econAid, scoreOf };
