// 武力紛争（v35）：国際 Lv3〜7 と国内 Lv6（内戦）の進行モデルと、人的被害・経済損失の台帳。
// ・進行：長期化・膠着・泥沼化・交渉の前進／停滞／後退・決裂・停戦（暫定合意→履行確認→安定停戦）・違反・再燃・凍結・和平。
//   段階 ph とは別に、和平意欲・相互信頼・国内の反対・決裂回数・停戦日数・再燃回数を持つ。期限 nd を延ばすだけの処理にしない。
// ・台帳：国ごと・期間ごとの死亡・負傷・行方不明・避難・帰還と、生産損失・物的損害・追加財政支出・貿易の減少・復興。毎日1回（早送りも同じ）。
// ・乱数は独自の g.ars だけ（世界経済・政治・カジノの乱数を使わない）。状態の表示（view）は読み取りだけ。
// ・係数は armdata.ts（ゲームの仮定）。戦闘・作戦・兵器は扱わない。被害を報酬・実績・競争の対象にしない。
import { SeededRng } from '../../rng';
import {
  ABROAD, AFF, AFF_CAP, CAPITAL_GDP, CIVIL_UNK, CKR, DISP, DMG, FORCE_FALLBACK, MISS_DEAD, MISS_IN, MISS_RES, MKR, OUT_CAP, OUT_LOSS, OUT_POST, PH_HARM, P_BREAK, P_CEASE,
  P_COLLAPSE, P_CS_UP, P_DECISIVE, W_BASE, MIRE_MIN, P_FREEZE, P_FZ_EXIT, P_SETTLE, P_VIO, RET_FIGHT, RET_IDP, RET_REF, STALL_D, STALL_TK, TRADE, VIO_HARM, WND_CIV, WND_MIL, type ArmKey,
} from './armdata';
import { INTL_DUR, INTL_ESC, YEAR } from './data';
import { WAR_EXTRA } from './military/data';
import { milBook, milEquipLoss, sideStrength, type MilState } from './military/mil';
import type { ArmSt, ArmSum, CasRow, DomEv, GeoEv, GeoSettings, GeoState, GeoView, IntlEv, IntlLv, LossRow, Outcome } from './types';

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const r1 = (x: number) => Math.round(x * 10) / 10;
const r2 = (x: number) => Math.round(x * 100) / 100;
const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
/** 期間 D 日あたりの確率 p を経過 Δ 日の確率へ */
export const perDays = (p: number, D: number, dt: number) => 1 - Math.pow(1 - clamp(p, 0, 0.999), dt / D);
export const CAS_KEYS = ['mk', 'ck', 'mw', 'cw', 'ms', 'idp', 'ref', 'ret', 'unk'] as const;
const NC = CAS_KEYS.length;

export const isArmed = (e: GeoEv) => (e.t === 'i' ? e.lv >= 3 : e.lv === 6);
export const armKey = (e: GeoEv): ArmKey => (e.t === 'd' ? 'c' : (clamp(e.lv, 3, 7) as ArmKey));
export const partiesOf = (e: GeoEv) => (e.t === 'd' ? [e.iso] : [...e.a, ...e.b]);
export function rngArm(g: GeoState): SeededRng {
  if (!g.ars) { const r = new SeededRng((g.nid * 2654435761 ^ 0x51a7e) >>> 0); for (let i = 0; i < 3; i++) r.next(); g.ars = r.s; }
  return new SeededRng(g.ars);
}

/** 武力紛争になったときに状態を作る（旧セーブで進行中のものは移行日から集計＝late） */
export function openArm(g: GeoState, e: GeoEv, day: number, r: SeededRng, late: 0 | 1 = 0): ArmSt {
  g.arm ??= {};
  const ex = g.arm[e.id];
  if (ex) return ex;
  const ar: ArmSt = {
    id: e.id, t: e.t, a0: day, l0: day, lu: day - 1, ls: day, a1: null, late, nom: Math.max(20, e.nd - day), th: [[day, e.t === 'i' ? e.tk : 0]],
    ra: r1((r.next() - 0.5) * 30), rb: r1((r.next() - 0.5) * 30), trs: clamp(24 - e.lv * 2, 5, 30), opp: 30 + Math.round(r.next() * 20),
    fl: 0, cs: 0, cd: 0, cft: 0, re: 0, vio: 0, lp: day, vd: 0, fz: 0, dk: 0, lg: 0, sm: 0, mr: 0, why: [], rv: 0, ap: 0, cas: {}, lo: {}, mo: [], ms: [],
  };
  g.arm[e.id] = ar;
  return ar;
}

// ============================================================ 台帳（毎日） ============================================================
function harmOf(e: GeoEv | undefined, ar: ArmSt): number {
  if (!e || ar.a1 !== null) return 0;
  if (e.t === 'd' && e.lv < 6) return 0;
  if (e.t === 'i' && e.lv < 3) return 0;
  const base = e.ph === 'ceasefire' ? (ar.vd > 0 ? VIO_HARM : 0) : PH_HARM[e.ph] ?? 1;
  const ft = e.t === 'i' ? e.ft : 0;
  return base * (1 - clamp(ft, 0, 100) / 400);
}
const outK = (e: GeoEv | undefined, ar: ArmSt) => {
  if (!e || ar.a1 !== null) return 0;
  return ({ active: 1, spread: 1.1, protract: 1, talks: 0.9, shrink: 0.7, ceasefire: 0.35, frozen: 0.3 } as Record<string, number>)[e.ph] ?? 1;
};
const newCas = (day: number): CasRow => ({ v: Array(NC).fill(0), pv: Array(NC).fill(0), w: [], d0: day, du: day, d1: null });

export interface LedgerHost { V: Map<string, GeoView>; mil: MilState | undefined; recPg: (iso: string, ev: number) => number | null; gdpConst: (iso: string) => number }

/** 全ての武力紛争の台帳を1日分進める（国ごとの上限は全ての紛争で共有） */
/** 台帳の更新の間隔（日） */
export const LEDGER_D = 5;
export function ledgerDay(g: GeoState, day: number, h: LedgerHost, r: SeededRng): void {
  if (!g.arm) return;
  const EV = new Map(g.ev.map((e) => [e.id, e]));
  const list = Object.values(g.arm);
  // 1) 国ごとの影響人口・生産低下の合計（上限で按分する）
  const affSum = new Map<string, number>(), outSum = new Map<string, number>();
  const raw = new Map<number, { H: number; aff: number; out: Record<string, number> }>();
  for (const ar of list) {
    // 5日ごとに、その間の日数分をまとめて更新する（開始日から数える。進行の判定と同じ間隔）
    if (ar.lu >= day || (day - ar.a0) % LEDGER_D !== 0) continue;
    const e = EV.get(ar.id);
    const H = harmOf(e, ar);
    const key: ArmKey = e ? armKey(e) : 'c';
    const aff = H > 0 ? AFF[key] : 0;
    const out: Record<string, number> = {};
    const parties = e ? partiesOf(e) : Object.keys(ar.lo);
    for (const iso of parties) {
      if (H > 0) affSum.set(iso, (affSum.get(iso) ?? 0) + aff);
      let s: number;
      if (ar.a1 === null) s = OUT_LOSS[key] * outK(e, ar);
      else {
        const pg = h.recPg(iso, ar.id);
        s = OUT_LOSS[key] * OUT_POST * (pg === null ? Math.exp(-(day - ar.a1) / YEAR) : 1 - pg / 100);
        if (s < 0.002) s = 0;
      }
      out[iso] = s;
      outSum.set(iso, (outSum.get(iso) ?? 0) + s);
    }
    raw.set(ar.id, { H, aff, out });
  }
  // 2) 各台帳を更新
  for (const ar of list) {
    const x = raw.get(ar.id);
    if (!x) continue;
    const e = EV.get(ar.id);
    const key: ArmKey = e ? armKey(e) : 'c';
    const parties = e ? partiesOf(e) : Object.keys(ar.lo);
    const dt = Math.min(LEDGER_D, day - ar.lu);
    ar.lu = day;
    for (const iso of parties) {
      const v = h.V.get(iso);
      if (!v) continue;
      const pop = Math.max(0.001, v.pop ?? v.gdpUsd * 1000 / Math.max(300, v.gdpPc)) * 1e6;
      // 人的被害
      const c = (ar.cas[iso] ??= newCas(day));
      if (c.d1 !== null && ar.a1 === null && x.H > 0) c.d1 = null;
      const capK = Math.min(1, AFF_CAP / Math.max(AFF_CAP, affSum.get(iso) ?? 0));
      const aff = x.aff * capK;
      const noise = Math.exp((r.next() + r.next() + r.next() - 1.5) * 0.4);
      const cv = c.v;
      if (x.H > 0) {
        const act = h.mil?.c[iso]?.v[0];
        const forces = act && act > 0 ? act : pop / 1000 * FORCE_FALLBACK;
        const mk = forces * MKR[key] * x.H * noise * dt;
        const ck = pop * aff * CKR[key] * x.H * noise * dt;
        if (key === 'c') { cv[0] += mk * (1 - CIVIL_UNK); cv[1] += ck * (1 - CIVIL_UNK); cv[8] += (mk + ck) * CIVIL_UNK; }
        else { cv[0] += mk; cv[1] += ck; }
        cv[2] += mk * WND_MIL; cv[3] += ck * WND_CIV;
        cv[4] += (mk + ck) * MISS_IN;
        const nd = pop * aff * DISP[key] * x.H * noise * dt;
        cv[5] += nd;
        milBook(h.mil, iso, 'act', key === 'c' ? mk * (1 - CIVIL_UNK) : mk);
        if (e) milEquipLoss(h.mil, iso, key === 'c' ? 5 : e.lv, dt, x.H);
      }
      // 行方不明の解決（死亡の確認は区分不明の死者へ。行方不明と死亡の両方の残高を更新）
      const res = cv[4] * MISS_RES * dt;
      cv[4] -= res; cv[8] += res * MISS_DEAD;
      // 国内から国外へ（移動。二重に数えない）
      const ab = cv[5] * ABROAD * (key === 3 ? 0.3 : 1) * dt * (x.H > 0 ? 1 : 0.3);
      cv[5] -= ab; cv[6] += ab;
      // 帰還（即時に解消しない）
      const ri = cv[5] * (x.H > 0 ? RET_FIGHT : RET_IDP) * dt, rf = cv[6] * (x.H > 0 ? 0 : RET_REF) * dt;
      cv[5] -= ri; cv[6] -= rf; cv[7] += ri + rf;
      for (let i = 0; i < NC; i++) cv[i] = r2(Math.max(0, cv[i]));
      c.du = day;
      if (ar.a1 !== null && c.d1 === null) c.d1 = ar.a1;
      // 前回の更新からの増減・直近20日（5日ごとの区間）
      {
        const inc = cv.map((y, i) => r2(y - c.pv[i]));
        c.w.push(inc); if (c.w.length > 4) c.w.splice(0, c.w.length - 4);
        c.pv = [...cv];
      }
      // 経済損失
      const lo = (ar.lo[iso] ??= { d0: day, gdp: r2(h.gdpConst(iso)), pot: r2(clamp(v.pot, -1, 7)), ow: 0, op: 0, dm: 0, fi: 0, tr: 0, rn: 0, rd: 0, sh: 0 } as LossRow);
      const tot = outSum.get(iso) ?? 0;
      const sh = (x.out[iso] ?? 0) * (tot > OUT_CAP ? OUT_CAP / tot : 1);
      lo.sh = r4(sh);
      const loss = lossFor(lo.gdp * Math.pow(1 + lo.pot / 100, (day - lo.d0) / YEAR), dt, sh);
      if (ar.a1 === null) lo.ow = r4(lo.ow + loss); else lo.op = r4(lo.op + loss);
      if (x.H > 0) lo.dm = r4(lo.dm + CAPITAL_GDP * lo.gdp * aff * DMG[key] * x.H * dt);
      if (ar.a1 === null && e) {
        const k = outK(e, ar);
        lo.fi = r4(lo.fi + lo.gdp * (WAR_EXTRA[key === 'c' ? 5 : e.lv] ?? 0) / 100 * k * dt / YEAR);
        lo.tr = r4(lo.tr + lo.gdp * (v.expPct / 100) * TRADE[key] * k * dt / YEAR);
      }
      lo.rn = lo.dm;
      const pg = h.recPg(iso, ar.id);
      if (pg !== null) lo.rd = r4(Math.min(lo.rn, Math.max(lo.rd, lo.rn * pg / 100)));
    }
    // 20日ごとの要約
    if ((day - ar.a0) % 20 === 0) {
      const t = totals(ar);
      ar.mo.push([day, Math.round(t.dead), Math.round(t.idp + t.ref), r2(t.ow + t.op), e && e.t === 'i' ? e.tk : ar.dk, ar.cs]);
      if (ar.mo.length > 40) ar.mo.splice(0, ar.mo.length - 40);
    }
  }
}

/** 生産損失＝平時想定の年間実質GDP×対象日数÷240×その期間の生産の低下割合（0〜1） */
export function lossFor(annualGdp: number, days: number, share: number): number { return annualGdp * days / YEAR * clamp(share, 0, 1); }

/** 台帳の合計（国の重複なし。人数は小数のまま） */
export function totals(ar: ArmSt, only?: string[]) {
  const t = { mk: 0, ck: 0, unk: 0, dead: 0, mw: 0, cw: 0, ms: 0, idp: 0, ref: 0, ret: 0, ow: 0, op: 0, dm: 0, fi: 0, tr: 0, rn: 0, rd: 0, gdp: 0 };
  for (const [iso, c] of Object.entries(ar.cas)) {
    if (only && !only.includes(iso)) continue;
    const v = c.v;
    t.mk += v[0]; t.ck += v[1]; t.mw += v[2]; t.cw += v[3]; t.ms += v[4]; t.idp += v[5]; t.ref += v[6]; t.ret += v[7]; t.unk += v[8];
  }
  t.dead = t.mk + t.ck + t.unk;
  for (const [iso, l] of Object.entries(ar.lo)) {
    if (only && !only.includes(iso)) continue;
    t.ow += l.ow; t.op += l.op; t.dm += l.dm; t.fi += l.fi; t.tr += l.tr; t.rn += l.rn; t.rd += l.rd; t.gdp += l.gdp;
  }
  return t;
}

// ============================================================ 進行（5日ごと） ============================================================
export interface ArmHooks {
  day: number; r: SeededRng; g: GeoState; set: GeoSettings; V: Map<string, GeoView>; ten: number; mil: MilState | undefined;
  name(iso: string): string;
  log(e: GeoEv, t: string): void;
  news(e: GeoEv, title: string, body: string, imp: 1 | 2 | 3, tone: 'pos' | 'neg' | 'neu'): void;
  escalate(e: IntlEv): void;
  endIntl(e: IntlEv, out?: Outcome): void;
  endDom(e: DomEv, out: Outcome): void;
  approve(iso: string, d: number, why: string): void;
  /** 停戦・和平の市場の反応。戻した量（対数）を返す */ relief(e: GeoEv, k: number): number;
  /** 再燃のショック（停戦で戻した量の範囲で、当事国・関係国へ） */ reshock(e: GeoEv, s: number): void;
  govChanged(e: GeoEv): boolean;
  appr(iso: string): number;
  crisis(e: GeoEv, iso: string, lv: number): void;
  /** v42：戦争ごとの実効戦力（a 側の割合 a・b 側 b。合計1）。無ければ国全体の比較（旧来） */
  force?(e: IntlEv): { a: number; b: number } | null;
}

function sidesW(h: ArmHooks, e: GeoEv, ar: ArmSt): [number, number] {
  const g = h.g;
  const side = (isos: string[], rs: number) => {
    if (!isos.length) return 40 + rs;
    // 基準は段階ごと（W_BASE）。疲弊・和平希望・損失・仲介・世論・政権交代で上がり、国内の反対で下がる
    const ft = isos.reduce((a, i) => a + (g.c[i]?.ft ?? 0), 0) / isos.length;
    const pw = isos.reduce((a, i) => a + (g.c[i]?.pw ?? 40), 0) / isos.length;
    const t = totals(ar, isos);
    const lossR = t.gdp > 0 ? (t.ow + t.op) / t.gdp : 0;
    const appr = isos.reduce((a, i) => a + h.appr(i), 0) / isos.length;
    return clamp((W_BASE[e.t === 'd' ? 6 : e.lv] ?? 22) + ft * 0.5 + pw * 0.25 + Math.min(20, lossR * 150) + (e.t === 'i' && e.med ? 6 : 0) + rs - ar.opp * 0.35 + (ar.sm ? 4 : 0) + (appr < 30 ? 5 : 0) + (h.govChanged(e) ? 10 : 0), 0, 100);
  };
  if (e.t === 'd') return [side([e.iso], ar.ra), clamp(35 + ar.rb + (g.c[e.iso]?.ft ?? 0) * 0.3 - ar.opp * 0.2, 0, 100)];
  return [side(e.a, ar.ra), side(e.b, ar.rb)];
}

/** 判定の更新：長期化・膠着・泥沼化（理由を2〜3個） */
function flags(h: ArmHooks, e: GeoEv, ar: ArmSt, H: number, tk: number) {
  const day = h.day, age = day - ar.a0;
  if (!ar.th.length || day - ar.th[ar.th.length - 1][0] >= 20) { ar.th.push([day, tk]); if (ar.th.length > 6) ar.th.splice(0, ar.th.length - 6); }
  const win = ar.nom < 90 ? Math.max(20, Math.round(ar.nom * 0.6)) : STALL_D;
  const then = [...ar.th].reverse().find((x) => x[0] <= day - win);
  const prog = then ? tk - then[1] : 99;
  const lg0 = ar.lg, mr0 = ar.mr;
  // 長期化：現在の規模になってから、その規模の当初の見通しを超えたとき（規模が変わっても累積の期間 a0 は消さない）
  ar.lg = day - ar.l0 > Math.max(30, ar.nom * 1.3) ? 1 : 0;
  void age;
  ar.sm = then && H > 0 && ar.cs === 0 && e.ph !== 'frozen' && prog < STALL_TK ? 1 : 0;
  const mo = ar.mo;
  // 被害の増加：20日ごとの死者の増え方が2回続けて25%以上大きくなった
  const inc = (k: number) => mo[mo.length - k][1] - mo[mo.length - k - 1][1];
  const rising = mo.length >= 4 && inc(1) > inc(2) * 1.25 && inc(2) > inc(3) * 1.25 && inc(1) > 0;
  const ft = e.t === 'i' ? e.ft : h.g.c[e.iso]?.ft ?? 0;
  if (ar.mr) { if (prog >= 10 || (ar.cs >= 3 && ar.cd >= 60)) ar.mr = 0; }
  else if (ar.lg && ar.sm && age >= MIRE_MIN && (ar.fl >= 2 || ft >= 60 || rising)) ar.mr = 1;
  const why: string[] = [];
  if (ar.sm && then) why.push(`交渉は${day - then[0]}日間で${r1(Math.max(0, prog))}ポイントしか進んでいない`);
  if (ar.fl) why.push(`交渉が${ar.fl}回決裂している`);
  if (ar.re) why.push(`停戦が${ar.re}回崩れて再燃した`);
  if (ar.trs < 20) why.push('相互の信頼が低い');
  if (ar.opp > 55) why.push('国内に妥協への反対が強い');
  if (rising) why.push('被害が増えている');
  if (ar.lg && !why.length) why.push(`当初の見通し（約${ar.nom}日）を超えて続いている`);
  ar.why = why.slice(0, 3);
  if (!lg0 && ar.lg && !ar.ms.some((x) => x[1] === '長期化と認定')) { ar.ms.push([day, '長期化と認定']); h.log(e, '長期化（当初の見通しを超えて継続）'); }
  if (!mr0 && ar.mr) { ar.ms.push([day, ar.ms.some((x) => x[1] === '泥沼化') ? '再び泥沼化' : '泥沼化']); h.log(e, `泥沼化：${ar.why.slice(0, 2).join('、')}`); h.news(e, `${titleOf(h, e)}は泥沼化、出口が見えず`, `${ar.why.join('。')}。（ゲーム内の架空の出来事・推計）`, 2, 'neg'); }
  if (mr0 && !ar.mr) ar.ms.push([day, '泥沼化を脱する']);
}
const titleOf = (h: ArmHooks, e: GeoEv) => (e.t === 'd' ? `${h.name(e.iso)}の内戦` : e.nm);

/** 国際の武力紛争（Lv3〜7）の5日ごとの進行 */
export function stepArmedIntl(h: ArmHooks, e: IntlEv, ar: ArmSt): void {
  const { day, r, g, set } = h;
  const dt = Math.max(1, day - ar.ls);
  ar.ls = day;
  const lv = e.lv;
  const parties = [...e.a, ...e.b];
  const k5 = dt / 5;
  // 旧来の経済的負担（政治の判定の互換用。GDP比%の概算で、新しい損失額とは別。小数2桁で微小な増加を残す）
  for (const iso of parties) e.bd[iso] = r2((e.bd[iso] ?? 0) + [0, 0, 0.04, 0.06, 0.12, 0.3, 0.4, 0.5][lv] * k5 * (e.ph === 'ceasefire' || e.ph === 'frozen' ? 0.3 : 1));
  e.ft = r1(clamp(e.ft + lv * 0.25 * k5 * (e.ph === 'ceasefire' || e.ph === 'frozen' ? 0.3 : 1), 0, 100));
  for (const iso of parties) { const k0 = e.k0[iso], v = h.V.get(iso); if (k0 > 0 && v && v.stk > 0) e.dd[iso] = Math.min(e.dd[iso] ?? 0, r1((v.stk / k0 - 1) * 100)); }
  if (!e.med && r.next() < perDays(0.06, 5, dt)) { e.med = ['g20', 'imf', 'wto'][Math.floor(r.next() * 3)]; h.log(e, '国際的な仲介が始まる'); }
  const [wa, wb] = sidesW(h, e, ar);
  const minW = Math.min(wa, wb);
  // 信頼・国内の反対
  ar.trs = r1(clamp(ar.trs + ((e.ph === 'talks' ? 0.3 : 0) + ar.cs * 0.6 - (ar.cs === 0 && lv >= 5 ? 0.25 : 0)) * k5, 0, 100));
  ar.opp = r1(clamp(ar.opp + (30 + ar.re * 10 + ar.vio * 3 - e.ft * 0.2 - ar.opp) * 0.05 * k5, 0, 100));
  // 交渉値：前進・停滞・後退（和平意欲が高くても、不信や反対が強ければ届かない）
  const noise = (r.next() + r.next() - 1) * 2.5;
  if (ar.cs === 0) e.tk = r1(clamp(e.tk + ((minW - 45) / 12 + ar.trs / 40 + (e.med ? 1 : 0) - ar.opp / 50 + noise) * k5, 0, 100));
  else { e.tk = r1(clamp(e.tk + 0.4 * k5, 0, 100)); e.pg = r1(clamp(e.pg + (1 + ar.trs / 25) * ar.cs / 2 * k5, 0, 100)); ar.cd += dt; ar.cft += dt; }
  if (ar.cs === 0 && e.ph !== 'frozen') e.pg = r1(clamp(e.tk * 0.6, 0, 100));
  if (e.tk > (ar.th[ar.th.length - 1]?.[1] ?? 0) + 3) ar.lp = day;
  if (ar.vd > 0) ar.vd = Math.max(0, ar.vd - dt);
  const H = harmOf(e, ar);
  flags(h, e, ar, H, e.tk);
  if (e.ph === 'active' && ar.lg) e.ph = 'protract';
  // 交渉の開始（確率ではなく状態の変化）
  if (ar.cs === 0 && e.ph !== 'talks' && e.ph !== 'frozen' && e.tk > 35) { e.ph = 'talks'; h.log(e, '外交交渉が始まる'); h.news(e, `${h.name(e.a[0])}と${h.name(e.b[0])}が外交交渉を開始${e.med ? '（国際的な仲介）' : ''}`, '交渉中も被害は続いています。（ゲーム内の架空の出来事）', 2, 'pos'); return; }
  // ---- 競合する遷移：期間あたりの確率を経過日数へ換算し、1回の抽選で1つだけ ----
  const C: [number, () => void][] = [];
  const md = Math.sqrt(Math.max(1, INTL_DUR[lv][0]) * INTL_DUR[lv][1]);
  if (ar.cs === 0 && lv < 7) {
    let P = INTL_ESC[lv] * clamp(1 + (h.ten - 0.35), 0.6, 1.6) * (1 - e.tk / 130) * Math.sqrt(set.freq) * (1 - minW / 150);
    if (lv === 6) P = h.ten > 0.75 ? 0.14 * Math.sqrt(set.freq) : 0;
    const sideGdp = (xs: string[]) => xs.reduce((a, i) => a + (h.V.get(i)?.gdpUsd ?? 0), 0);
    if (lv === 5) P *= Math.max(sideGdp(e.a), sideGdp(e.b)) >= 800 ? 1 : 0.25;
    if (lv === 6 && Math.min(sideGdp(e.a), sideGdp(e.b)) < 2000) P = 0;
    if (e.ph === 'frozen') P *= 0.2;
    const on = lv + 1 <= 4 ? set.conflict : lv + 1 <= 6 ? set.war : set.worldwar;
    if (on) C.push([1 - Math.pow(1 - clamp(P, 0, 0.95), dt / md), () => { h.escalate(e); ar.l0 = day; ar.ms.push([day, `規模が拡大`]); }]);
  }
  if (e.ph === 'frozen') {
    C.push([perDays(P_FZ_EXIT.med * (e.med ? 1.5 : 1), 240, dt), () => { e.ph = 'talks'; e.med ??= 'g20'; e.tk = Math.max(e.tk, 40); ar.fz = 0; ar.ms.push([day, '再仲介で交渉再開']); h.log(e, '国際的な再仲介で交渉が再開'); }]);
    if (day - ar.fz > YEAR) C.push([perDays(P_FZ_EXIT.rec, 240, dt), () => { ar.ms.push([day, '安定した凍結として記録']); h.endIntl(e, 'frozen'); }]);
    C.push([perDays(P_FZ_EXIT.reset, 240, dt), () => { e.ph = 'talks'; e.tk = 30; ar.fz = 0; ar.ms.push([day, '交渉の枠組みを再設定']); h.log(e, '交渉の枠組みを再設定'); }]);
    C.push([perDays(P_FZ_EXIT.relapse * (1 + ar.opp / 60), 240, dt), () => relapse(h, e, ar, '凍結状態から再燃')]);
  } else if (ar.cs === 0) {
    if (e.ph === 'talks') {
      C.push([perDays(P_BREAK * (1 - ar.trs / 100) * (0.5 + ar.opp / 60), 60, dt), () => {
        ar.fl++; e.tk = r1(e.tk * 0.55); ar.trs = r1(Math.max(0, ar.trs - 10)); e.ph = ar.lg ? 'protract' : 'active';
        ar.ms.push([day, `交渉が決裂（${ar.fl}回目）`]); h.log(e, `交渉が決裂（${ar.fl}回目）`);
        h.news(e, `${titleOf(h, e)}の和平交渉が決裂`, `決裂は${ar.fl}回目。（ゲーム内の架空の出来事）`, 2, 'neg');
      }]);
      if (e.tk > 70) C.push([perDays(P_CEASE * Math.min(1, minW / 55), 30, dt), () => ceasefire(h, e, ar)]);
    }
    const sig = 1 / (1 + Math.exp(-(minW - 50) / 10));
    C.push([perDays((P_SETTLE[lv] ?? 0.03) * sig * (ar.lg ? 1.5 : 0.7), 30, dt), () => { ar.ms.push([day, '停戦を経ずに収束']); h.endIntl(e); }]);
    // 一方の陣営の崩れ（比較できる軍事力があれば使う。乏しければ既存の抽象判定へ両陣営とも戻す）
    // v42：参戦国の配分・到着・稼働・継続可能率を反映した実効戦力（戦況の変化の確率に作用し、勝敗を固定しない）
    const ss = (h.force ? h.force(e) : null) ?? (h.mil ? sideStrength(h.mil, e.a, e.b, (i) => g.c[i]?.ft ?? 0) : null);
    const sa = ss ? ss.a : e.a.reduce((s, i) => s + Math.sqrt(h.V.get(i)?.gdpUsd ?? 1) * ((g.c[i]?.st ?? 50) / 100) * (1 - (g.c[i]?.ft ?? 0) / 150), 0);
    const sb = ss ? ss.b : e.b.reduce((s, i) => s + Math.sqrt(h.V.get(i)?.gdpUsd ?? 1) * ((g.c[i]?.st ?? 50) / 100) * (1 - (g.c[i]?.ft ?? 0) / 150), 0);
    const share = sa / Math.max(1e-9, sa + sb);
    const loserFt = share > 0.5 ? Math.max(...e.b.map((i) => g.c[i]?.ft ?? 0)) : Math.max(...e.a.map((i) => g.c[i]?.ft ?? 0));
    if (Math.abs(share - 0.5) > 0.18 && loserFt > 55) C.push([perDays(P_DECISIVE, 120, dt), () => { ar.ms.push([day, '一方の陣営が交渉に応じる形で終結']); h.endIntl(e, share > 0.5 ? 'winA' : 'winB'); }]);
    if (ar.lg && ar.sm && e.tk < 50 && day - ar.a0 > 180 && lv <= 6) C.push([perDays(P_FREEZE, 120, dt), () => { e.ph = 'frozen'; ar.fz = day; ar.ms.push([day, '低強度の凍結状態へ']); h.log(e, '大規模な衝突は止まり、低強度の凍結状態へ（和平には至らない）'); h.news(e, `${titleOf(h, e)}、凍結状態に`, '直接の衝突は止まったものの、和平の合意はありません。（ゲーム内の架空の出来事）', 2, 'neu'); }]);
    if (lv >= 4 && minW > 50) C.push([perDays(0.15, 120, dt), () => { e.lv = (lv - 1) as IntlLv; e.ph = 'shrink'; ar.l0 = day; ar.nom = Math.round(Math.sqrt(Math.max(1, INTL_DUR[e.lv][0]) * INTL_DUR[e.lv][1])); ar.ms.push([day, '規模が縮小']); h.log(e, '規模が縮小（交渉の動きと疲弊から）'); }]);
  } else {
    // 停戦中：違反・段階の前進・和平
    C.push([perDays(P_VIO[ar.cs] * (1 + ar.opp / 60) * (1 - ar.trs / 160), 30, dt), () => {
      ar.vio++; ar.vd = 10 + Math.round(r.next() * 20); ar.trs = r1(Math.max(0, ar.trs - 12));
      if (r.next() < P_COLLAPSE[ar.cs]) relapse(h, e, ar, '停戦が決裂し再燃');
      else { ar.ms.push([day, '停戦違反（一時的）']); h.log(e, '停戦違反が発生（一時的。停戦は維持）'); }
    }]);
    const up = P_CS_UP[ar.cs];
    if (up && ar.cd >= up[0]) C.push([perDays(up[1], 30, dt), () => { ar.cs++; ar.cd = 0; ar.ms.push([day, ar.cs === 2 ? '停戦の履行確認' : '安定停戦']); h.log(e, ar.cs === 2 ? '停戦の履行確認が始まる' : '停戦が安定（再燃のリスクは低下）'); }]);
    if (ar.cs === 3 && e.pg >= 100 && ar.cd >= 30) C.push([1, () => { ar.ms.push([day, '和平合意']); h.endIntl(e, e.tk >= 85 ? 'peace' : 'ceasefire'); }]);
  }
  pick(r, C);
}

function pick(r: SeededRng, C: [number, () => void][]) {
  const tot = C.reduce((a, c) => a + c[0], 0);
  if (!tot) return;
  const k = tot > 0.95 ? 0.95 / tot : 1; // 合計が1を超えないように（同じ更新で停戦と決裂が同時に起きない）
  let x = r.next();
  for (const [p, f] of C) { x -= p * k; if (x < 0) { f(); return; } }
}

function ceasefire(h: ArmHooks, e: GeoEv, ar: ArmSt) {
  const { day } = h;
  ar.cs = 1; ar.cd = 0; e.ph = 'ceasefire'; ar.lp = day;
  ar.ms.push([day, '暫定停戦']);
  h.log(e, '暫定的な停戦で合意（履行の確認はこれから）');
  h.news(e, `${titleOf(h, e)}で暫定停戦、和平への期待から市場は落ち着きを取り戻す`, '停戦の履行はこれから確認されます。（ゲーム内の架空の出来事）', 2, 'pos');
  ar.rv = r4(ar.rv + h.relief(e, 0.25));
  // 支持率の上昇は出来事ごとに1回分だけ（再燃で取り消す。停戦と再燃の繰り返しで積み上げない）
  if (ar.ap === 0) { ar.ap = r1(1.5 + h.r.next() * 2.5); for (const iso of partiesOf(e)) h.approve(iso, ar.ap, '停戦'); }
}

function relapse(h: ArmHooks, e: GeoEv, ar: ArmSt, why: string) {
  const { day } = h;
  ar.cs = 0; ar.cd = 0; ar.re++; ar.fz = 0; ar.vd = 0;
  e.ph = 'active';
  if (e.t === 'i') { e.tk = r1(e.tk * 0.4); e.pg = r1(e.pg * 0.3); } else ar.dk = r1(ar.dk * 0.4);
  ar.trs = r1(Math.max(0, ar.trs - 20)); ar.opp = r1(Math.min(100, ar.opp + 15));
  ar.ms.push([day, `${why}（${ar.re}回目）`]);
  h.log(e, `${why}（${ar.re}回目）`);
  h.news(e, `${titleOf(h, e)}が再燃`, `${why}。停戦後に回復した分の市場の反応が一部戻ります。（ゲーム内の架空の出来事）`, 3, 'neg');
  // 未回復のショック残高：停戦で戻した分の範囲でだけ下げる（無限に積み上げない）
  const s = r4(ar.rv * 0.8);
  if (s > 0) { h.reshock(e, s); ar.rv = r4(ar.rv - s); }
  if (ar.ap > 0) { for (const iso of partiesOf(e)) h.approve(iso, -ar.ap, '停戦の決裂'); ar.ap = 0; }
  for (const iso of partiesOf(e)) h.crisis(e, iso, e.t === 'i' ? e.lv : 6);
}

/** 内戦（国内 Lv6）の5日ごとの進行：政府と反政府側の交渉・停戦・再燃。安定停戦で政治危機の段階へ縮小（武力衝突は止まる） */
export function stepArmedDom(h: ArmHooks, e: DomEv, ar: ArmSt): boolean {
  const { day, r, g } = h;
  const dt = Math.max(1, day - ar.ls);
  ar.ls = day;
  const k5 = dt / 5;
  const c = g.c[e.iso];
  const [wg, wr] = sidesW(h, e, ar);
  const minW = Math.min(wg, wr);
  ar.trs = r1(clamp(ar.trs + ((ar.cs ? ar.cs * 0.6 : 0.1)) * k5, 0, 100));
  ar.opp = r1(clamp(ar.opp + (30 + ar.re * 10 + ar.vio * 3 - (c?.ft ?? 0) * 0.2 - ar.opp) * 0.05 * k5, 0, 100));
  // 内戦の交渉値（DomEv には交渉値がないので台帳に持つ）
  let tk = ar.dk;
  if (ar.cs === 0) tk = r1(clamp(tk + ((minW - 45) / 12 + ar.trs / 40 - ar.opp / 50 + (r.next() + r.next() - 1) * 2.5) * k5, 0, 100));
  else { tk = r1(clamp(tk + 0.4 * k5, 0, 100)); ar.cd += dt; ar.cft += dt; }
  ar.dk = tk;
  if (ar.vd > 0) ar.vd = Math.max(0, ar.vd - dt);
  const H = harmOf(e, ar);
  flags(h, e, ar, H, tk);
  const C: [number, () => void][] = [];
  if (e.ph === 'frozen') {
    C.push([perDays(P_FZ_EXIT.med, 240, dt), () => { e.ph = 'talks'; ar.fz = 0; ar.ms.push([day, '国内の和平交渉を再開']); h.log(e, '政府と反政府側が交渉を再開'); }]);
    C.push([perDays(P_FZ_EXIT.relapse * (1 + ar.opp / 60), 240, dt), () => relapse(h, e, ar, '凍結状態から再燃')]);
    if (day - ar.fz > YEAR) C.push([perDays(P_FZ_EXIT.rec, 240, dt), () => { endArmedDom(h, e, ar, '長期間の凍結の後、政治危機の段階へ縮小（武力衝突は止まった。和平の合意はない）'); }]);
  } else if (ar.cs === 0) {
    if (e.ph !== 'talks' && tk > 35) { e.ph = 'talks'; ar.ms.push([day, '国内の和平交渉']); h.log(e, '政府と反政府側の交渉が始まる（交渉中も被害は続く）'); return true; }
    if (e.ph === 'talks') {
      C.push([perDays(P_BREAK * (1 - ar.trs / 100) * (0.5 + ar.opp / 60), 60, dt), () => { ar.fl++; ar.dk = r1(tk * 0.55); ar.trs = r1(Math.max(0, ar.trs - 10)); e.ph = 'protract'; ar.ms.push([day, `交渉が決裂（${ar.fl}回目）`]); h.log(e, `国内の和平交渉が決裂（${ar.fl}回目）`); }]);
      if (tk > 70) C.push([perDays(P_CEASE * Math.min(1, minW / 55), 30, dt), () => ceasefire(h, e, ar)]);
    }
    // 一方の崩れ：政府側（安定度・財政）と反政府側（疲弊・反対）の抽象判定
    const gov = (c?.st ?? 50) / 100 + (c?.fs ?? 50) / 200, reb = 0.45 + ar.rb / 100;
    if ((c?.ft ?? 0) > 55) C.push([perDays(P_DECISIVE * 0.6, 120, dt), () => { const win = gov * (0.7 + r.next() * 0.6) > reb; endArmedDom(h, e, ar, win ? '政府側が支配を回復し、武力衝突は終息（政治危機は続く）' : '反政府側が政権を掌握（武力衝突は終息）', win ? undefined : 'regime'); }]);
    if (ar.lg && ar.sm && day - ar.a0 > 240) C.push([perDays(P_FREEZE, 120, dt), () => { e.ph = 'frozen'; ar.fz = day; ar.ms.push([day, '低強度の凍結状態へ']); h.log(e, '大規模な衝突は止まり、低強度の凍結状態へ'); }]);
  } else {
    C.push([perDays(P_VIO[ar.cs] * (1 + ar.opp / 60) * (1 - ar.trs / 160), 30, dt), () => {
      ar.vio++; ar.vd = 10 + Math.round(r.next() * 20); ar.trs = r1(Math.max(0, ar.trs - 12));
      if (r.next() < P_COLLAPSE[ar.cs]) relapse(h, e, ar, '停戦が決裂し再燃'); else { ar.ms.push([day, '停戦違反（一時的）']); h.log(e, '停戦違反（一時的。停戦は維持）'); }
    }]);
    const up = P_CS_UP[ar.cs];
    if (up && ar.cd >= up[0]) C.push([perDays(up[1], 30, dt), () => { ar.cs++; ar.cd = 0; ar.ms.push([day, ar.cs === 2 ? '停戦の履行確認' : '安定停戦']); h.log(e, ar.cs === 2 ? '停戦の履行確認' : '停戦が安定'); }]);
    if (ar.cs === 3 && ar.cd >= 60) C.push([perDays(0.5, 30, dt), () => endArmedDom(h, e, ar, '和平合意に基づき武力衝突は終結。政治危機の段階へ縮小し、統合・選挙の準備へ', 'peace')]);
  }
  pick(r, C);
  return true;
}

/** 内戦の武力段階を終える：DomEv は政治危機（Lv5）として続く。台帳は帰還・行方不明の確認・戦後の損失を続ける */
function endArmedDom(h: ArmHooks, e: DomEv, ar: ArmSt, text: string, out?: Outcome) {
  const { day } = h;
  ar.a1 = day; ar.cs = 0;
  ar.ms.push([day, text]);
  h.log(e, text);
  h.news(e, `${h.name(e.iso)}の内戦、${out === 'regime' ? '政権が交代' : out === 'peace' ? '和平合意' : '武力衝突が終息'}`, `${text}（ゲーム内の架空の出来事）`, 2, out === 'regime' ? 'neu' : 'pos');
  ar.rv = r4(ar.rv + h.relief(e, 0.3));
  if (out === 'regime') h.crisis(e, e.iso, 6);
  e.lv = 5; e.ph = 'shrink'; e.nd = day + 60 + Math.round(h.r.next() * 120);
}

/** 終戦報告の要約 */
export function armSummary(ar: ArmSt, day: number): ArmSum {
  const rows: ArmSum['rows'] = [];
  const isos = [...new Set([...Object.keys(ar.cas), ...Object.keys(ar.lo)])];
  for (const iso of isos) {
    const v = ar.cas[iso]?.v ?? Array(NC).fill(0), l = ar.lo[iso];
    rows.push([iso, Math.round(v[0] + v[1] + v[8]), Math.round(v[0]), Math.round(v[1]), Math.round(v[8]), Math.round(v[2] + v[3]), Math.round(v[4]), Math.round(v[5]), Math.round(v[6]), Math.round(v[7]), r2((l?.ow ?? 0) + (l?.op ?? 0)), r2(l?.dm ?? 0), r2(l?.rd ?? 0)]);
  }
  const a1 = ar.a1 ?? day;
  return { a0: ar.a0, a1, days: Math.max(0, a1 - ar.a0 - ar.cft), cfd: ar.cft, re: ar.re, fl: ar.fl, rows, late: ar.late, ms: ar.ms.slice(-12) };
}
