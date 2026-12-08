// v26：施設の日々の計算（model.ts の operateDay から呼ぶ）。乱数は使わない。
// 施設がない区分では何もしない（従来の計算と結果が1ビットも変わらないようにする）。
import { EFF_CAP, FY, SIZE_K } from './facdata';
import type { Facility, Firm, Segment } from './types';

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

/** 老朽化：状態が50を下回ると能力が落ち（最低7割）、維持費が増える（最大1.6倍） */
export const condK = (x: Facility) => (x.cond >= 50 ? 1 : 0.7 + 0.3 * Math.max(0, x.cond) / 50);
export const maintK = (x: Facility) => 1 + 0.6 * (1 - clamp(x.cond, 0, 100) / 100);
/** 稼働率：需要の指数（平常＝1）と規模で決まる。大規模ほど平常時は低く、需要の変化で大きく動く */
export const utilAt = (size: 0 | 1 | 2, dIdx: number) => clamp(SIZE_K.u0[size] * (1 + (dIdx - 1) * SIZE_K.el[size]), 0.25, 1);
/** 立ち上がり（完成からの日数）。稼働中だけ */
/** 中規模に対する稼働率の比（中規模＝1。需要が平常より弱いと大規模は大きく下がり、小規模は相対的に有利） */
export const utilRel = (size: 0 | 1 | 2, dIdx: number) => (size === 1 ? 1 : utilAt(size, dIdx) / utilAt(1, dIdx));
export const matureOf = (x: Facility, day: number) => (x.st === 'run' ? Math.pow(clamp((day - x.done) / Math.max(1, x.ramp), 0.05, 1), 0.7) : 0);
const renoK = (x: Facility, day: number) => (x.reno !== undefined && x.reno > day ? 0.6 : 1);
export const isCap = (x: Facility) => x.cap > 0;
export const capOn = (x: Facility) => x.st === 'run' && x.cap > 0;

/** 施設の帳簿価額（土地＋建物＋設備） */
export const facBook = (x: Facility) => x.land + x.bldBook + x.eqBook;
export const segFacBook = (s: Segment) => (s.fac ? s.fac.reduce((a, x) => a + facBook(x), 0) : 0);
export const firmFacBook = (f: Firm) => { let a = 0; for (const s of f.segs) if (s.fac) for (const x of s.fac) a += facBook(x); return a; };
/** 区分の公称の能力（稼働中の施設。効率化の効果の及ぶ割合の計算） */
export const facCapNom = (fl: Facility[]) => fl.reduce((a, x) => a + (capOn(x) ? x.cap : 0), 0);

/** 施設の売上の重み（拠点何個分。稼働率・立ち上がり・老朽化・改修中・地域の需要・能力あたりの売上を含む） */
export function capW(x: Facility, day: number, dIdx: number): number {
  if (!capOn(x)) return 0;
  return x.cap * x.revK * x.locDem * utilRel(x.size, dIdx * x.locDem) * matureOf(x, day) * condK(x) * renoK(x, day);
}

/** 効率化の効果（区分の合計。上限つき）。効果は「効果の及ぶ規模÷区分の能力」の割合だけ効く */
export function effOf(fl: Facility[], day: number, T: number) {
  let gm = 0, rev = 0, cut = 0;
  if (T <= 0) return { gm, rev, cut, parts: [] as { x: Facility; gm: number; rev: number; cut: number }[] };
  const parts: { x: Facility; gm: number; rev: number; cut: number }[] = [];
  for (const x of fl) {
    if (!x.eff || x.st !== 'run') continue;
    const w = Math.min(1, x.eff.cov / T) * condK(x) * renoK(x, day) * Math.min(1, (day - x.done) / Math.max(1, x.ramp));
    const p = { x, gm: x.eff.gm * w, rev: x.eff.rev * w, cut: x.eff.cut * w };
    parts.push(p); gm += p.gm; rev += p.rev; cut += p.cut;
  }
  // 上限を超えた分は、各施設の効果を同じ割合で縮める（施設別の損益に反映する）
  const kg = gm > EFF_CAP.gm ? EFF_CAP.gm / gm : 1, kr = rev > EFF_CAP.rev ? EFF_CAP.rev / rev : 1, kc = cut > EFF_CAP.cut ? EFF_CAP.cut / cut : 1;
  for (const p of parts) { p.gm *= kg; p.rev *= kr; p.cut *= kc; }
  return { gm: Math.min(gm, EFF_CAP.gm), rev: Math.min(rev, EFF_CAP.rev), cut: Math.min(cut, EFF_CAP.cut), parts };
}

/** 研究開発の施設による品質の目標の上乗せ（会社全体。上限12点） */
export function facQ(f: Firm): number {
  let q = 0;
  for (const s of f.segs) if (s.fac) for (const x of s.fac) if (x.q && x.st === 'run') q += x.q * condK(x);
  return Math.min(EFF_CAP.q, q);
}

/** 区分の必要人員のうち、施設の分（建設中は採用を先に始めるので3割）と、効率化による従来の拠点の人員の削減率 */
export function facStaff(fl: Facility[]) { return fl.reduce((a, x) => a + (x.st === 'run' ? x.staff : x.st === 'build' ? x.staff * 0.3 : 0), 0); }
export function facCut(fl: Facility[], legacyCap: number) {
  const T = legacyCap + facCapNom(fl);
  if (T <= 0) return 0;
  let c = 0;
  for (const x of fl) if (x.eff && x.eff.cut > 0 && x.st === 'run') c += x.eff.cut * Math.min(1, x.eff.cov / T) * condK(x);
  return Math.min(EFF_CAP.cut, c);
}

/** 1日分の維持費（建設中は0・休止中は15%。老朽化で増える）。fixUnit は拠点1つの1日の固定費（物価・為替・進出方法の補正後） */
export function fixedDay(x: Facility, fixUnit: number, wageDay: number): number {
  if (x.st === 'build') return 0;
  const base = fixUnit * x.fixU * maintK(x) * (x.st === 'idle' ? 0.15 : 1);
  // 地域の賃金の差（全国平均より高い・安い分）は維持費で調整する（人件費は会社全体の平均賃金で計上されるため）
  const wadj = x.st === 'run' ? x.staff * wageDay * (x.locWage - 1) : 0;
  return Math.max(0, base + wadj);
}

/** 1日分の減価償却（建物・設備。土地は償却しない。建設中は償却しない）。帳簿価額を減らし、償却額を返す */
export function depDay(x: Facility): number {
  if (x.st === 'build') return 0;
  const b = Math.min(x.bldBook, x.bld / (Math.max(1, x.lifeB) * FY));
  const e = Math.min(x.eqBook, x.eq / (Math.max(1, x.lifeE) * FY));
  x.bldBook -= b; x.eqBook -= e;
  return b + e;
}

/**
 * 区分の施設の1日の計算（operateDay の中から）：売上の配分・維持費・減価償却・施設別の損益の記録。
 * r は効率化の売上増を含まない区分の売上、legacyW は従来の拠点の重み、facW は施設の重みの合計。
 * 返り値：施設の維持費（現金）・減価償却・原価の調整（施設ごとの粗利率の差）・施設の人件費の目安
 */
export function attrDay(fl: Facility[], day: number, o: {
  r: number; boost: number; gm: number; legacyW: number; facW: number; dIdx: number; fixUnit: number; wageDay: number;
  eff: ReturnType<typeof effOf> | null; qm: number; legStaff: number; T: number;
}) {
  let fixed = 0, dep = 0, cogsAdj = 0, labor = 0;
  const tot = o.legacyW + o.facW;
  for (const x of fl) {
    const fx = fixedDay(x, o.fixUnit, o.wageDay);
    const dp = depDay(x);
    // 人件費は全国平均の賃金で数える（地域の差は維持費 fixedDay の側に入れている）
    const lab = x.st === 'run' ? x.staff * o.wageDay : x.st === 'build' ? x.staff * 0.3 * o.wageDay : 0;
    fixed += fx; dep += dp; labor += lab;
    let rev = 0, gp = 0;
    if (capOn(x) && tot > 0) {
      const w = capW(x, day, o.dIdx);
      rev = o.r * (w / tot);
      const g = Math.min(0.97, Math.max(0.02, o.gm + x.gmAdj));
      gp = rev * g;
      cogsAdj -= rev * (g - o.gm);
      x.util = x.util * 0.9 + utilAt(x.size, o.dIdx * x.locDem) * matureOf(x, day) * condK(x) * 0.1;
    } else if (x.eff && o.eff) {
      const p = o.eff.parts.find((q) => q.x === x);
      // 効率化：売上の増加分の粗利＋粗利率の改善分＋減らせた人員の人件費
      if (p) { rev = o.r * p.rev; gp = rev * o.gm + o.r * p.gm + p.cut * o.legStaff * o.wageDay; x.util = x.util * 0.9 + 0.1 * Math.min(1, o.T / Math.max(1e-9, x.eff.cov)); }
    } else if (x.q && x.st === 'run') {
      // 研究開発：品質の上乗せによる売上の増加の推定（効果は少しずつ表れる）
      const prog = 1 - Math.exp(-0.004 * Math.max(0, day - x.done));
      gp = o.r * ((x.q * condK(x) * prog) / 200) / Math.max(0.5, o.qm) * o.gm;
      x.util = x.util * 0.9 + 0.1 * prog;
    }
    if (x.st === 'idle') x.util *= 0.9;
    const op = gp - fx - lab - dp;
    x.rev30 = x.rev30 * (1 - 1 / 20) + rev;
    x.op30 = x.op30 * (1 - 1 / 20) + op;
    x.cumRev += rev; x.cumOp += op; x.cumCf += op + dp;
  }
  return { fixed, dep, cogsAdj, labor };
}
