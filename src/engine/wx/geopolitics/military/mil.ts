// 年次の軍事力の台帳（v35）：兵員・予備役・戦車・戦闘機・艦艇・核弾頭・軍事支出と、ゲーム独自の通常戦力指数。
// ・初期値は ref.ts の公開資料のスナップショット（読み込んだ時点の版をセーブに残し、後の資料の更新で上書きしない）
// ・1年240日。年の境目に、全ての国の前年末の状態を読み、全件を計算してから一括で反映する（国の処理の順番で結果が変わらない）
// ・乱数は独自の ms.rs だけ（世界経済・世界情勢・政治の乱数を使わない）
// ・不明（null）は不明のまま。0・不明・対象外を区別する。資料にない装備をGDP比で作らない
// ・戦時の損失は紛争の台帳（cas.ts）が年の途中に積み、年末に1回だけ差し引く（再控除しない）
import { SeededRng } from '../../../rng';
import type { GeoState, GeoView } from '../types';
import { MIL_REF_ROWS, MIL_REF_VER } from './ref';
import {
  ACT_LEAVE, ACT_TO_RES, BUDGET_ADJ, ELAST, EQ_LOSS, IDX_VER, IDX_W, LEAD, LIFE, METRICS, MI, MILEX_MEDIAN, MILEX_REF, MOBIL, M_YEAR, NUC_CEIL, NUC_DISMANTLE,
  NUC_POLICY0, NUC_STEP, REF_IDX_KEYS, RES_AGEOUT, TO_STORE, WAR_EXTRA, type CellSt, type MetricId, type NucPolicy,
} from './data';

export const YEAR = 240;
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const r2 = (x: number) => Math.round(x * 100) / 100;
const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
const EQ: MetricId[] = ['mbt', 'tankG', 'ftr', 'nav'];
const NM = METRICS.length;

// ============================================================ 参照表 ============================================================
export interface MilRefRow {
  iso: string; name: string; kind: 's' | 'r';
  /** 指標ごとの値（不明・対象外は null） */ v: (number | null)[];
  st: CellSt[];
  /** 指標ごとの資料群（MIL_SOURCES の id） */ src: string[];
  /** 資料の年（年を特定できなければ null） */ yr: (number | null)[];
  /** 艦艇の参考（一部艦種・巡視艇等。総数と加算しない。PA の別範囲は除外） */ navRef: string | null;
  /** 主力戦車を指数に使えるか（T が G を上回る国・資料が対立する国は使わない） */ mbtCmp: boolean;
  grp: string; note: string;
}

const SRC_YEAR: Record<string, number | null> = { G: 2026, T: 2026, A: 2026, N: 2026, J: 2026, K: 2024, C: 2025, S: 2025, D: 2024, F: 2025, W: null, V: null, Z: null, P: null, R: null };

export function parseRef(text = MIL_REF_ROWS): MilRefRow[] {
  const out: MilRefRow[] = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    const c = line.split('|');
    const [iso, name, kind] = c;
    const grp = c[12], note = c[13] === '-' ? '' : c[13].trim();
    const raw: Record<MetricId, string> = { act: c[3], res: c[4], mbt: c[6], tankG: c[5], ftr: c[7], nav: c[8], nucM: c[10], nucR: '' };
    const g = grp.split('+');
    const has = (x: string) => g.includes(x);
    const zeroOrg = grp === 'Z' || grp === 'P' || grp === 'S+M' || grp === 'V+M';
    const srcOf = (m: MetricId): string => {
      if (m === 'nucM' || m === 'nucR') return 'N';
      if (grp === 'R') return 'R';
      if (grp === 'Z') return 'Z';
      if (grp === 'P') return 'P';
      if (m === 'mbt' && /^\d+$/.test(raw.mbt) && Number(raw.mbt) > 0) return 'T';
      if (has('G')) return has('J') && (m === 'act' || m === 'res') ? 'J' : 'G';
      if (m === 'act') return has('A') ? 'A' : has('K') ? 'K' : has('C') ? 'C' : g[0];
      if (m === 'res') return has('W') ? 'W' : has('D') && iso === 'GQ' ? 'D' : 'M';
      if (iso === 'GQ' && (m === 'ftr' || m === 'nav')) return m === 'ftr' ? 'D+F' : 'D';
      if (grp === 'S+M') return 'S';
      if (grp === 'V+M') return 'V';
      return 'M';
    };
    const v: (number | null)[] = [], st: CellSt[] = [], src: string[] = [], yr: (number | null)[] = [];
    for (const m of METRICS) {
      const s = m === 'nucR' ? '' : raw[m];
      const sid = srcOf(m);
      src.push(sid);
      yr.push(sid === 'M' ? (M_YEAR[iso] ?? null) : SRC_YEAR[sid.split('+')[0]] ?? null);
      if (m === 'nucR') { // 退役済み＝総在庫−軍用備蓄（両方が数値のときだけ）
        const t = c[11], mm = c[10];
        if (/^\d+$/.test(t) && /^\d+$/.test(mm)) { const x = Number(t) - Number(mm); v.push(x); st.push(Number(mm) > 0 ? 'e' : 'm'); } else { v.push(null); st.push(t === '-' ? 'n' : 'u'); }
        continue;
      }
      if (s === '?') { v.push(null); st.push('u'); continue; }
      if (s === '-' || s === '') { v.push(null); st.push('n'); continue; }
      const x = Number(s);
      v.push(x);
      if (m === 'nucM') st.push(x > 0 ? 'e' : 'm');
      else if (zeroOrg && x === 0) st.push('z');
      else if (sid === 'M' && M_YEAR[iso] === null && m === 'act') st.push('e');
      else st.push('r');
    }
    // モナコの126人（王宮の一部隊）は現役の総数ではない：現役は不明のまま（注記に残す）
    const navRef = c[9] === '-' || iso === 'PA' ? null : c[9];
    const mbtCmp = !/TがGを上回る/.test(note) && iso !== 'DJ';
    out.push({ iso, name, kind: kind === 'r' ? 'r' : 's', v, st, src, yr, navRef, mbtCmp, grp, note });
  }
  return out;
}
let REF: Map<string, MilRefRow> | null = null;
export function refMap(): Map<string, MilRefRow> { return (REF ??= new Map(parseRef().map((r) => [r.iso, r]))); }

// ============================================================ 状態 ============================================================
/** 1年の増減の内訳（指標ごと）：[期首, 引渡し・採用, 保管から復帰・予備役から動員, 退役・退職, 保管へ移管・予備役へ移行, 除籍損失（戦時）, 期末] */
export type YearFlow = [number, number, number, number, number, number, number];
export interface MilC {
  /** 現在値（指標ごと。不明は null） */ v: (number | null)[];
  /** 状態（初期は資料の状態。年次の処理で数値が変わったら 'g'） */ st: CellSt[];
  /** 初期値（資料の版の値。保存して変えない） */ i0: (number | null)[];
  /** 端数の持ち越し（指標ごと） */ fr: number[];
  /** 保管中（ゲーム内で保管へ移した分だけ。資料の保管数は不明のため初期値0） */ sto: number[];
  /** 装備の平均年齢の概算（mbt, tankG, ftr, nav） */ age: number[];
  /** 発注残：[指標の番号, 数量, 納入の年] */ ob: [number, number, number][];
  /** 軍事支出：GDP比%（平時）・平時の目標・戦時の臨時分（%）・状態・基準年の比率 */ sp: { r: number; t: number; w: number; s: CellSt; r0: number };
  /** 実質GDPの指数（開始時1）・開始時のGDP（十億米ドル）・開始時の人口（百万人） */ ri: number; g0: number; p0: number;
  /** 実質の軍事支出（開始時の米ドル・十億）直近5年 */ rs5: number[];
  /** 名目の軍事支出（十億米ドル）直近10年 */ hs: number[];
  /** 年末の値の推移（指標ごと・直近10年。不明は -1） */ h: number[][];
  /** 直近の1年の内訳（指標ごと。不明・処理なしは null） */ yb: (YearFlow | null)[];
  /** 当年の除籍損失の積み上げ（紛争の台帳から。年末に1回だけ差し引く） */ yl: number[];
  /** 当年の動員の最大の段階（紛争）・臨時支出の対象 */ wl: number;
  /** 核弾頭の政策 */ np: NucPolicy | null;
  /** 通常戦力の参考指数：[基礎, 実効]（算出不能は null）・財政持続性（0〜100） */ ix: [number, number] | null; fs: number;
}
export interface MilState {
  v: 1;
  rs: [number, number, number, number];
  /** 資料の版・開始日・最後に処理した年（floor(day/240)） */ ver: string; d0: number; y: number;
  c: Record<string, MilC>;
  /** 指数の固定基準（初期データの最大値。版つき） */ base: { ver: number; v: Record<string, number> };
  /** 年ごとの記録（世界の合計など） */ log: { y: number; t: string }[];
}

export function newMilC(row: MilRefRow, v: GeoView | undefined, medPer1000: number): MilC {
  const pop = Math.max(0.0001, v?.pop ?? 1);
  const act = row.v[MI.act];
  let s: CellSt, r0: number;
  const ref = MILEX_REF[row.iso];
  if (row.kind === 'r' && act === null) { s = 'n'; r0 = 0; }
  else if (ref) { s = ref.est ? 'e' : 'r'; r0 = ref.pct; }
  else if (act === 0 && row.st[MI.act] === 'z') { s = 'z'; r0 = 0; }
  else if (act === null || act === 0) { s = 'u'; r0 = 0; }
  else { s = 'g'; r0 = r2(clamp(MILEX_MEDIAN * Math.pow((act / (pop * 1000)) / medPer1000, 0.4), 0.4, 6)); }
  const peace = Math.min(r0, 4);
  return {
    v: [...row.v], st: [...row.st], i0: [...row.v], fr: Array(NM).fill(0), sto: Array(NM).fill(0), age: EQ.map(() => 18), ob: [],
    sp: { r: r0, t: peace, w: 0, s, r0 }, ri: 1, g0: r4(v?.gdpUsd ?? 0), p0: pop, rs5: [], hs: [], h: METRICS.map(() => []), yb: METRICS.map(() => null),
    yl: Array(NM).fill(0), wl: 0, np: (row.v[MI.nucM] ?? 0) > 0 ? NUC_POLICY0[row.iso] ?? 'keep' : null, ix: null, fs: 50,
  };
}

/** 初期化（新規・旧セーブの移行日）。過去の年次変動は作らない */
export function newMil(seed: number, day: number, views: GeoView[]): MilState {
  const r = new SeededRng((seed ^ 0x3a17c9) >>> 0);
  for (let i = 0; i < 3; i++) r.next();
  const V = new Map(views.map((v) => [v.iso, v]));
  const rows = parseRef();
  const per = rows.map((x) => { const a = x.v[MI.act], p = V.get(x.iso)?.pop; return a && p ? a / (p * 1000) : 0; }).filter((x) => x > 0).sort((a, b) => a - b);
  const med = per[Math.floor(per.length / 2)] || 1;
  const ms: MilState = { v: 1, rs: r.s, ver: MIL_REF_VER, d0: day, y: Math.floor(day / YEAR), c: {}, base: { ver: IDX_VER, v: {} }, log: [] };
  for (const row of rows) {
    const c = newMilC(row, V.get(row.iso), med);
    ms.c[row.iso] = c;
    seedOrders(ms, c, r);
    for (let i = 0; i < NM; i++) c.h[i].push(c.v[i] ?? -1);
    c.hs.push(r2((V.get(row.iso)?.gdpUsd ?? 0) * c.sp.r / 100));
    c.rs5.push(r4(c.g0 * c.sp.r / 100));
  }
  // 指数の固定基準：初期データの最大値（単位をそろえて対数で0〜100にする。上限を超えても丸めない）
  for (const k of ['act', 'res', 'mbt', 'ftr'] as MetricId[]) ms.base.v[k] = Math.max(1, ...Object.values(ms.c).map((c) => c.i0[MI[k]] ?? 0));
  ms.base.v.spend = Math.max(1, ...Object.values(ms.c).map((c) => c.rs5[0] ?? 0));
  ms.rs = r.s;
  for (const [iso, c] of Object.entries(ms.c)) { c.fs = fiscScore(c, V.get(iso)); c.ix = indexOf(ms, iso, c); }
  return ms;
}

/** 初期の発注残：資料に契約の情報がないため、定常の更新（保有÷耐用年数）だけを置く（ゲーム推計。増強の契約は作らない） */
function seedOrders(ms: MilState, c: MilC, r: SeededRng) {
  for (const m of EQ) {
    const S = c.v[MI[m]];
    if (!S || S <= 0) continue;
    const L = LIFE[m]!, [a, b] = LEAD[m]!;
    for (let k = 1; k <= b; k++) {
      // 毎年の定常の更新を端数を持ち越して整数に（最低1台の架空の増加は作らない）
      const q = S / L + (c.fr[MI[m]] ?? 0);
      const n = Math.floor(q);
      c.fr[MI[m]] = r4(q - n);
      if (n > 0) c.ob.push([MI[m], n, ms.y + k]);
    }
    void a; void r;
  }
}

// ============================================================ 年次の処理 ============================================================
export interface MilCtx {
  views: Map<string, GeoView>;
  /** 世界情勢の緊張度（0〜1） */ ten: number;
  /** 国ごとの武力紛争の段階（国際3〜7、内戦は5として扱う。停戦中は0） */ war: Map<string, number>;
  /** 戦争疲弊度（0〜100） */ ft: (iso: string) => number;
  /** 防衛費の法案（+1 増額・−1 削減・0）と安全保障の方針（−100〜100） */ law: (iso: string) => number; sec: (iso: string) => number;
  /** 財政余力（0〜100） */ fsp: (iso: string) => number;
}

/** 日次から呼ぶ：年の境目を越えたら、越えた年を1回ずつ処理する（早送りでも同じ） */
export function milDay(ms: MilState, day: number, ctx: MilCtx): number {
  const cy = Math.floor(day / YEAR);
  let n = 0;
  while (ms.y < cy) { runYear(ms, ms.y, ctx); ms.y++; n++; }
  return n;
}

interface Plan { iso: string; v: (number | null)[]; st: CellSt[]; fr: number[]; sto: number[]; age: number[]; ob: [number, number, number][]; yb: (YearFlow | null)[]; sp: MilC['sp']; ri: number; rs: number; nom: number; np: NucPolicy | null }

function runYear(ms: MilState, y: number, ctx: MilCtx) {
  const r = new SeededRng(ms.rs);
  // 移行した年は経過した日数の分だけ（年の途中から始めたとき）
  const yEnd = (y + 1) * YEAR;
  const frac = clamp((yEnd - Math.max(ms.d0, y * YEAR)) / YEAR, 0, 1);
  const plans: Plan[] = [];
  // 1) 全ての国の前年末の状態を読み、次の値を全件計算する
  for (const [iso, c] of Object.entries(ms.c)) plans.push(planCountry(iso, c, ctx, y, frac, r));
  // 2) 一括で反映
  for (const p of plans) {
    const c = ms.c[p.iso];
    c.v = p.v; c.st = p.st; c.fr = p.fr; c.sto = p.sto; c.age = p.age; c.ob = p.ob; c.yb = p.yb; c.sp = p.sp; c.ri = p.ri; c.np = p.np;
    c.rs5.push(r4(p.rs)); if (c.rs5.length > 5) c.rs5.splice(0, c.rs5.length - 5);
    c.hs.push(r2(p.nom)); if (c.hs.length > 11) c.hs.splice(0, c.hs.length - 11);
    for (let i = 0; i < NM; i++) { c.h[i].push(c.v[i] ?? -1); if (c.h[i].length > 11) c.h[i].splice(0, c.h[i].length - 11); }
    c.yl = Array(NM).fill(0); c.wl = 0;
  }
  // 3) 指数の更新（基準は固定）
  for (const [iso, c] of Object.entries(ms.c)) { c.fs = fiscScore(c, ctx.views.get(iso)); c.ix = indexOf(ms, iso, c, ctx.ft(iso)); }
  // 4) 年間の記録
  const sum = (k: MetricId) => Object.values(ms.c).reduce((a, c) => a + (c.v[MI[k]] ?? 0), 0);
  ms.log.push({ y, t: `世界の現役兵員 ${Math.round(sum('act') / 1e4) / 100}百万人・核弾頭（軍用備蓄）${sum('nucM')}発` });
  if (ms.log.length > 12) ms.log.splice(0, ms.log.length - 12);
  ms.rs = r.s;
}

function planCountry(iso: string, c: MilC, ctx: MilCtx, y: number, frac: number, r: SeededRng): Plan {
  const v = ctx.views.get(iso);
  const p: Plan = {
    iso, v: [...c.v], st: [...c.st], fr: [...c.fr], sto: [...c.sto], age: [...c.age], ob: c.ob.map((o) => [...o] as [number, number, number]), yb: METRICS.map(() => null),
    sp: { ...c.sp }, ri: c.ri, rs: 0, nom: 0, np: c.np,
  };
  const war = Math.max(c.wl, ctx.war.get(iso) ?? 0);
  // ---- 予算（前年のGDP・財政・政権の方針・緊張度・戦時。名目額・為替の変化だけで台数を増やさない） ----
  p.ri = r4(c.ri * Math.pow(1 + (v?.growth ?? 0) / 100, frac));
  if (p.sp.s !== 'u' && p.sp.s !== 'n' && p.sp.s !== 'z') {
    const base = Math.min(c.sp.r0, 4);
    const fsp = ctx.fsp(iso);
    let t = base + (ctx.ten - 0.35) * 1.2 + ctx.law(iso) * 0.4 + ctx.sec(iso) / 100 * 0.5 - (fsp < 25 ? 0.4 : 0) - ((v?.debt ?? 60) > 120 ? 0.3 : 0) + (war ? 0.3 : 0);
    t = r2(clamp(t, base * 0.5, Math.max(base * 1.8, base + 1)));
    p.sp.t = t;
    p.sp.r = r2(p.sp.r + (t - p.sp.r) * BUDGET_ADJ * frac);
    p.sp.w = war >= 3 ? (WAR_EXTRA[war] ?? 0) : 0; // 戦時の臨時支出は別枠（平時の目標に入れない）
    if (p.sp.s === 'r' || p.sp.s === 'e') p.sp.s = 'g';
  }
  const share = (p.sp.r + p.sp.w) / 100;
  p.nom = (v?.gdpUsd ?? 0) * share;
  p.rs = c.g0 * p.ri * share;
  const base0 = c.g0 * Math.min(c.sp.r0, 4) / 100;
  // 予算の余力（実質。平時分＋臨時分の半分）。予算の資料がない国は現状維持
  const cap = base0 > 0 ? clamp(c.g0 * p.ri * (p.sp.r + p.sp.w * 0.5) / 100 / base0, 0.2, 4) : 1;
  const popF = v ? Math.pow(Math.max(0.0001, v.pop ?? c.p0) / c.p0, 0.5) : 1;
  const int = (k: number, x: number) => { const q = x + p.fr[k]; const n = Math.floor(q); p.fr[k] = Math.round((q - n) * 1000) / 1000; return n; };

  // ---- 兵員：期首＋採用＋予備役からの動員−退職−予備役への移行−除籍（戦死等） ----
  const iA = MI.act, iR = MI.res;
  const A = c.v[iA], R = c.v[iR];
  let mobil = 0, toRes = 0;
  if (A !== null && A > 0) {
    const leave = int(iA, A * ACT_LEAVE * frac);
    toRes = R !== null ? Math.round(leave * ACT_TO_RES) : 0;
    const dead = Math.min(A, Math.round(c.yl[iA]));
    mobil = R !== null && war >= 3 ? Math.min(R, Math.round(R * (MOBIL[war] ?? 0))) : 0;
    const want = (c.i0[iA] ?? A) * Math.pow(cap, ELAST.act!) * popF * (war >= 5 ? 1.15 : 1);
    const target = A + (want - A) * 0.4;
    const recruit = Math.round(clamp(target - (A - leave - dead + mobil), 0, A * 0.25 * frac + mobil));
    const end = A + recruit + mobil - leave - dead;
    p.v[iA] = Math.max(0, end);
    p.yb[iA] = [A, recruit, mobil, leave - toRes, toRes, dead, p.v[iA]!];
    if (p.v[iA] !== A) p.st[iA] = 'g';
  }
  if (R !== null && R > 0) {
    const out = int(iR, R * RES_AGEOUT * frac);
    const want = (c.i0[iR] ?? R) * Math.pow(cap, ELAST.res!) * popF;
    const add = Math.round(clamp((want - (R - out - mobil + toRes)) * 0.4, 0, R * 0.12 * frac));
    const end = Math.max(0, R + toRes + add - out - mobil);
    p.v[iR] = end;
    p.yb[iR] = [R, add, toRes, out, mobil, 0, end];
    if (end !== R) p.st[iR] = 'g';
  }
  // ---- 装備：期首＋引渡し＋保管から復帰−退役−保管へ移管−除籍損失＝期末 ----
  for (const m of EQ) {
    const k = MI[m];
    const S = c.v[k];
    if (S === null || S <= 0) continue; // 不明は不明のまま・0は0のまま（新たな保有国を作らない）
    const L = LIFE[m]!;
    const deliv = p.ob.filter((o) => o[0] === k && o[2] <= y).reduce((a, o) => a + o[1], 0);
    p.ob = p.ob.filter((o) => !(o[0] === k && o[2] <= y));
    const ai = EQ.indexOf(m);
    const age = c.age[ai];
    const retire = Math.min(S, int(k, S / L * clamp(0.6 + 0.8 * age / L, 0.4, 1.6) * frac));
    const toSto = Math.round(retire * TO_STORE);
    const fromSto = war >= 4 ? Math.min(c.sto[k], Math.round(c.sto[k] * 0.3)) : 0;
    const loss = Math.min(S - retire, Math.round(c.yl[k]));
    const end = Math.max(0, S + deliv + fromSto - retire - loss);
    p.v[k] = end;
    p.sto[k] = c.sto[k] + toSto - fromSto;
    p.yb[k] = [S, deliv, fromSto, retire - toSto, toSto, loss, end];
    if (end !== S) p.st[k] = 'g';
    const kept = Math.max(0, S - retire - loss);
    p.age[ai] = r2(end > 0 ? (kept * (age + frac) + fromSto * age + deliv * 0.5) / end : 0);
    // 新しい契約（予算の余力・定常の更新・目標との差。納入は数年後。発注残は保有数に含めない）
    const want = (c.i0[k] ?? S) * Math.pow(cap, ELAST[m]!);
    const pipe = p.ob.filter((o) => o[0] === k).reduce((a, o) => a + o[1], 0);
    const [la, lb] = LEAD[m]!;
    const lead = la + Math.floor(r.next() * (lb - la + 1));
    const need = want - (end + pipe) + S / L * lead * 0.9;
    const order = int(k, clamp(need / Math.max(1, lead) * frac, 0, (c.i0[k] ?? S) * 0.12 * Math.max(0.3, cap)));
    if (order > 0) p.ob.push([k, order, y + lead]);
  }
  // ---- 核弾頭（独立の統計。通常戦力指数・被害に入れない） ----
  const M = c.v[MI.nucM], Rt = c.v[MI.nucR];
  if (M !== null && M > 0 && p.np) {
    // 政策の見直し（抽象的な合意・政策の出来事。軍事費に比例させない）
    const x = r.next();
    if (ctx.ten > 0.65 && p.np !== 'grow' && x < 0.12) p.np = p.np === 'cap' ? 'keep' : 'grow';
    else if (ctx.ten < 0.3 && x < 0.1) p.np = p.np === 'grow' ? 'keep' : p.np === 'keep' ? 'cut' : p.np;
    else if (ctx.ten < 0.45 && p.np === 'keep' && (iso === 'US' || iso === 'RU') && x < 0.15) p.np = 'cap';
    const ceil = Math.round((c.i0[MI.nucM] ?? M) * NUC_CEIL);
    let add = 0, ret = 0;
    if (p.np === 'grow') add = Math.max(0, Math.min(ceil - M, int(MI.nucM, M * NUC_STEP.grow * frac)));
    else if (p.np === 'cut' || p.np === 'cap') ret = int(MI.nucM, M * NUC_STEP[p.np] * frac);
    const dis = Rt !== null ? int(MI.nucR, Rt * NUC_DISMANTLE * frac) : 0;
    const n = nucYear(M, Rt, ret, dis, add);
    p.v[MI.nucM] = n.mil; p.v[MI.nucR] = n.ret;
    p.yb[MI.nucM] = [M, add, 0, ret, 0, 0, n.mil];
    if (Rt !== null) p.yb[MI.nucR] = [Rt, ret, 0, n.dis, 0, 0, n.ret ?? 0];
    if (n.mil !== M) p.st[MI.nucM] = 'g';
    if (Rt !== null && n.ret !== Rt) p.st[MI.nucR] = 'g';
  }
  return p;
}

/** 核弾頭の1年：軍用備蓄から退役（退役済みへ移る。総在庫は減らない）、退役済みから解体（総在庫が減る）。退役済みは0未満にしない */
export function nucYear(mil: number, ret: number | null, retire: number, dismantle: number, add = 0): { mil: number; ret: number | null; tot: number | null; dis: number } {
  const r = Math.min(mil, Math.max(0, retire));
  const m2 = mil - r + Math.max(0, add);
  if (ret === null) return { mil: m2, ret: null, tot: null, dis: 0 };
  const d = Math.min(ret + r, Math.max(0, dismantle));
  const r2_ = ret + r - d;
  return { mil: m2, ret: r2_, tot: m2 + r2_, dis: d };
}

// ============================================================ 指数 ============================================================
/** 財政持続性（0〜100）：政府債務・財政赤字・軍事費の負担から（ゲーム独自） */
export function fiscScore(c: MilC, v: GeoView | undefined): number {
  if (!v) return 50;
  return Math.round(clamp(100 - Math.max(0, v.debt - 40) * 0.35 - Math.max(0, -v.deficit) * 4 - Math.max(0, c.sp.r + c.sp.w - 2) * 6, 0, 100));
}
const lognorm = (x: number, b: number) => (b > 0 ? 100 * Math.log1p(x) / Math.log1p(b) : NaN);
/** 項目ごとの値（0〜100。算出不能は null） */
export function idxParts(ms: MilState, iso: string, c: MilC): Record<string, number | null> {
  const B = ms.base.v;
  const val = (k: MetricId) => { const x = c.v[MI[k]]; return x === null ? null : lognorm(x, B[k]); };
  const rs = c.rs5.length ? c.rs5.reduce((a, b) => a + b, 0) / c.rs5.length : null;
  return {
    act: val('act'), res: val('res'), mbt: c.st[MI.mbt] === 'u' || !refMap().get(iso)?.mbtCmp ? null : val('mbt'), ftr: val('ftr'), cship: null,
    spend: c.sp.s === 'u' || c.sp.s === 'n' || rs === null ? null : lognorm(rs, B.spend), fisc: c.sp.s === 'u' || c.sp.s === 'n' ? null : c.fs,
  };
}
/** 参考指数（比較可能な共通の項目だけ。欠ける国は算出不能＝順位を保留）。実効は社会的疲弊を1回だけ反映 */
export function indexOf(ms: MilState, iso: string, c: MilC, ft = 0): [number, number] | null {
  const pt = idxParts(ms, iso, c);
  let s = 0, w = 0;
  for (const k of REF_IDX_KEYS) { const x = pt[k]; if (x === null || !Number.isFinite(x)) return null; s += x * IDX_W[k]; w += IDX_W[k]; }
  const b = r2(s / w);
  return [b, r2(b * (1 - clamp(ft, 0, 100) / 200))];
}

/** 陣営の比較：重複しない人数・台数を合算してから変換する（対数の指数を足さない）。共通に比較できる項目が乏しければ null */
export function sideStrength(ms: MilState, A: string[], B: string[], ftOf: (iso: string) => number): { a: number; b: number; keys: string[] } | null {
  const keys = (['act', 'mbt', 'ftr'] as MetricId[]).filter((k) => [...A, ...B].every((iso) => { const c = ms.c[iso]; return !!c && c.v[MI[k]] !== null && (k !== 'mbt' || refMap().get(iso)?.mbtCmp); }));
  const spendOk = [...A, ...B].every((iso) => { const c = ms.c[iso]; return !!c && c.rs5.length > 0 && c.sp.s !== 'u' && c.sp.s !== 'n'; });
  if (keys.length < 2 || !spendOk || !keys.includes('act')) return null;
  const agg = (side: string[]) => {
    const tot = (k: MetricId) => side.reduce((a, iso) => a + (ms.c[iso].v[MI[k]] ?? 0) * (1 - clamp(ftOf(iso), 0, 100) / 200), 0);
    const sp = side.reduce((a, iso) => { const c = ms.c[iso]; return a + c.rs5.reduce((x, y) => x + y, 0) / c.rs5.length; }, 0);
    let s = 0, w = 0;
    for (const k of keys) { s += lognorm(tot(k), ms.base.v[k]) * IDX_W[k]; w += IDX_W[k]; }
    s += lognorm(sp, ms.base.v.spend) * IDX_W.spend; w += IDX_W.spend;
    return s / w;
  };
  return { a: agg(A), b: agg(B), keys: [...keys, 'spend'] };
}

// ============================================================ 紛争からの記録 ============================================================
/** 年の途中の除籍損失・動員の段階を積む（年末に1回だけ差し引く） */
export function milBook(ms: MilState | undefined, iso: string, k: MetricId, qty: number) {
  const c = ms?.c[iso];
  if (!c || !(qty > 0)) return;
  c.yl[MI[k]] = r4(c.yl[MI[k]] + qty);
}
export function milWar(ms: MilState | undefined, iso: string, lv: number) { const c = ms?.c[iso]; if (c && lv > c.wl) c.wl = lv; }
/** 戦時の装備の除籍損失（年率）を日数に分けて積む */
export function milEquipLoss(ms: MilState | undefined, iso: string, lv: number, days: number, k = 1) {
  const c = ms?.c[iso];
  if (!c) return;
  const rate = (EQ_LOSS[Math.min(7, lv)] ?? 0) * days / YEAR * k;
  for (const m of EQ) { const S = c.v[MI[m]]; if (S && S > 0) milBook(ms, iso, m, S * rate); }
}

const CHECKED = new WeakSet<MilState>();
export function ensureMil(g: GeoState, seed: number, day: number, views: GeoView[]): MilState {
  if (!g.mil) g.mil = newMil(seed, day, views);
  const ms = g.mil;
  if (CHECKED.has(ms)) return ms;
  CHECKED.add(ms);
  // 参照表に後から国が増えた場合（ISO は変えない）：その日の時点から始める
  if (Object.keys(ms.c).length < refMap().size) {
    const V = new Map(views.map((v) => [v.iso, v]));
    for (const row of refMap().values()) if (!ms.c[row.iso]) { const c = newMilC(row, V.get(row.iso), 3); for (let i = 0; i < NM; i++) c.h[i].push(c.v[i] ?? -1); ms.c[row.iso] = c; }
  }
  return ms;
}
