// 株価の変動モデル（v19）。現実の統計（market_stats.ts）に合わせた「1取引日」単位の値動きの部品。
// ・ゲームの1日＝1取引日。日々の衝撃は1日1回だけ決め、その日の8ティックに分けて織り込む（速度を変えても同じ統計になる）。
// ・日々の衝撃は（シード, 日）から作る別の乱数で決める。セーブに保存しなくても同じ値に戻る（途中で読み込んでも二重にかからない）。
// ・要素：市場全体（局面・変動率の集中・負のゆがみ）／業界／企業固有（規模・業界・財務・上場直後で大きさが変わる）。
//   国・金利・為替・資源・業績・ニュースは既存の経路（market.ts の stepPrices・世界経済）から入る。
import { fatTail, gauss, SeededRng } from './rng';
import { INDUSTRY_STATS, SIZE_VOL } from './market_stats';
import type { Company, Economy, SectorId } from './types';

const YEAR = 240;
/** 国内市場要因の日次の大きさ（通常時）。国内指数の年変動が日経平均（5年19.8%）とTOPIX（推定17%）の間に入るよう、50年×3シードの検証で調整 */
export const MKT_DAY = 0.0084;
/** 業界要因の日次の大きさ（業界の相対的な変動率を掛ける） */
export const SEC_DAY = 0.0045;

/**
 * 市場要因の1日の衝撃（平均0・分散1）。現実の指数は「小さく上がる日が多く、大きく下がる日がまれにある」（負のゆがみ）。
 * 通常日（82%）と荒れた日（18%）の混合で表す：上昇日の割合 約52.5%（ドリフト込みで約53.5%）、
 * 上昇日の平均と下落日の平均の比 0.94（S&P500：+0.745% / −0.789%）に合うよう決めた推定のパラメータ。
 */
export function marketShock(r: SeededRng): number {
  const z = r.next() < 0.18 ? -0.6 + 1.7 * fatTail(r) : 0.13 + 0.85 * gauss(r);
  return z * 0.917;
}

/** その日の市場要因の衝撃だけ（変動率の集中の更新用。dayDraws の mkt と同じ値） */
export function marketDraw(seed: number, day: number): number { return marketShock(new SeededRng(mix(seed, day, 0x51a7))); }

export interface DayDraws { day: number; mkt: number; sec: Partial<Record<SectorId, number>>; idio: Map<string, number> }
let cache: DayDraws | null = null;
let cacheKey = '';
/** その日の衝撃（市場・業界・企業ごと）。同じ（シード, 日）なら必ず同じ値 */
export function dayDraws(seed: number, day: number, companies: Company[], sectors: SectorId[]): DayDraws {
  const key = `${seed}:${day}`;
  if (cache && cacheKey === key) {
    // 途中で上場した企業の分だけ足す（既存の値は変えない）
    for (const c of companies) if (!cache.idio.has(c.id)) cache.idio.set(c.id, fatTail(idRng(seed, day, c.id)));
    return cache;
  }
  const r = new SeededRng(mix(seed, day, 0x51a7));
  const mkt = marketShock(r);
  const sec: Partial<Record<SectorId, number>> = {};
  for (const s of sectors) sec[s] = fatTail(r);
  const idio = new Map<string, number>();
  for (const c of companies) idio.set(c.id, fatTail(idRng(seed, day, c.id)));
  cache = { day, mkt, sec, idio }; cacheKey = key;
  return cache;
}
function idRng(seed: number, day: number, id: string): SeededRng {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193);
  return new SeededRng(mix(seed, day, h >>> 0));
}
function mix(a: number, b: number, c: number): number {
  let h = (a ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (b + 0x7f4a7c15), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (c >>> 0), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0 || 1;
}

/**
 * 変動率の集中（荒れた日のあとは荒れやすい・下げた日のほうが効く）。GJR-GARCH(1,1)型の分散の倍率（平均1）。
 * 持続性 0.99（0.06＋0.07/2＋0.895）は株価指数の推定でよく見られる水準（推定）。検証では |日次リターン| の自己相関で確かめる。
 */
export function nextVarianceRatio(prev: number, z: number): number {
  const v = 0.01 + 0.06 * z * z + (z < 0 ? 0.07 * z * z : 0) + 0.895 * prev;
  return Math.max(0.35, Math.min(8, v));
}
export const varianceRatio = (e: Economy) => e.vh ?? 1;

/** 業界の相対的な変動率（Damodaran の業界別標準偏差 ÷ 全体平均 の平方根。0.6〜1.35に収める） */
export function sectorRel(sector: SectorId): number {
  const s = INDUSTRY_STATS[sector];
  return s ? Math.max(0.6, Math.min(1.35, Math.sqrt(s.std / INDUSTRY_STATS.total.std))) : 1;
}
/** 市場に対する感応度（Damodaran の業界ベータ ÷ 全体0.91。企業ごとのばらつきは景気感応度の比で付ける） */
export function marketBeta(c: Company, cycleBeta: number): number {
  const s = INDUSTRY_STATS[c.sector];
  const base = s ? s.beta / INDUSTRY_STATS.total.beta : 1;
  const disp = cycleBeta > 0 ? Math.max(0.75, Math.min(1.25, c.beta / cycleBeta)) : 1;
  return Math.max(0.25, Math.min(1.8, base * disp));
}

/**
 * 時価総額（円）に応じた個別株の年変動率の目安。Damodaran の時価総額10分位（米国）を円の規模に当てはめた推定：
 * 10兆円以上 24%、3兆円 28%、1兆円 31%、3,000億円 37%、1,000億円 43%、300億円 50%、100億円以下 57%。
 */
const SIZE_PTS: [number, number][] = [[13, SIZE_VOL[0]], [12.5, SIZE_VOL[1]], [12, SIZE_VOL[2]], [11.5, SIZE_VOL[3]], [11, SIZE_VOL[4]], [10.5, 0.50], [10, SIZE_VOL[9]]];
export function sizeVol(cap: number): number {
  const x = Math.log10(Math.max(1, cap));
  if (x >= SIZE_PTS[0][0]) return SIZE_PTS[0][1];
  for (let i = 1; i < SIZE_PTS.length; i++) {
    const [x1, v1] = SIZE_PTS[i - 1], [x2, v2] = SIZE_PTS[i];
    if (x >= x2) return v2 + (v1 - v2) * (x - x2) / (x1 - x2);
  }
  return SIZE_PTS[SIZE_PTS.length - 1][1];
}

/** 企業の状態による変動率の倍率：経営危機・赤字・上場直後（推定） */
export function stateMult(c: Company, day: number): number {
  let m = 1;
  if (c.status === 'distressed') m *= 1.8;
  if (c.margin < 0) m *= 1.25;
  if (c.listedDay !== undefined && day - c.listedDay < 60) m *= 1.4;
  return m;
}

/** 企業の1日の総変動率（年変動率の目安から） */
export function totalDayVol(c: Company, cap: number, day: number): number {
  return sizeVol(cap) * sectorRel(c.sector) * stateMult(c, day) / Math.sqrt(YEAR);
}

/** 企業固有の1日の変動率：総変動率から市場・業界の分を差し引いた残り（最低でも総変動率の35%） */
export function idioDayVol(total: number, beta: number, sec: number): number {
  const sys = (beta * MKT_DAY) ** 2 + sec * sec;
  return Math.sqrt(Math.max(total * total - sys, (total * 0.35) ** 2));
}

/**
 * 決算：市場予想との差に対する株価の反応（FactSet の5年平均に合わせて較正。検証は tests/pricemodel.test.ts）
 * ・アナリストの予想は控えめ（予想のばらつきの0.85倍だけ低め）→ 予想を上回る企業は約75%
 * ・市場はある程度の上振れを織り込む（控えめ分の75%）→ 上回っても約4割は下落、下回ると大きく下がる（上回り平均+1.0%、下回り-2.6%）
 * ・直前20日で10%以上上がっていた銘柄は、好材料が織り込み済み（上方向の反応を半分、下方向を1.2倍）
 */
export const EARN = { lowball: 0.85, whisper: 0.75, up: 0.08, down: 0.13, noise: 0.022 };
export function earningsSpread(risk: number): number { return 0.04 + risk * 0.03; }
export function earningsReaction(surprise: number, risk: number, runUp: number, z: number): number {
  const se = earningsSpread(risk);
  const x = surprise - EARN.whisper * EARN.lowball * se;
  const k = 0.6 + risk * 0.15;
  let up = EARN.up, down = EARN.down;
  if (runUp > 0.10) { up *= 0.5; down *= 1.2; }
  return ((x > 0 ? up * x : down * x) + z * EARN.noise) * k;
}

/** （企業, 日）から決まる標準正規の値。世界経済の乱数列を変えずに、反応にばらつきを付けるために使う */
export function hashGauss(id: string, day: number): number { return gauss(idRng(0x5eed, day, id)); }
