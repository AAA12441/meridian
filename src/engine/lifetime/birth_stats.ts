// 人生モードの出生家庭の抽選（日本の統計を参考にした架空の家庭）
// ・3つの表はそれぞれ別の分布。専用の乱数から別々の一様乱数を1つずつ取り、整数の重みの累積区間で1回だけ抽選する
// ・3項目を独立に組み合わせるのは簡略化で、実際の相関は再現していない（組み合わせの確率を実測値と称さない）
// ・矛盾を避けるための引き直しはしない（分布を歪めない）
// ・世帯所得で愛情・性格・知能・寿命・将来の成功を決めない。家庭の珍しさをレア度や優劣として出さない
// ・出典の表を差し替えるときは BIRTH_STATS_VERSION を上げる（保存済みの出生は変えない）
import { SeededRng } from '../rng';

export const BIRTH_STATS_VERSION = 'jp-2025-v1';

export interface WeightRow<K extends string> { k: K; label: string; w: number }
export interface StatTable<K extends string> {
  id: string;
  title: string;
  source: string;
  url: string;
  where: string;
  year: string;
  population: string;
  note: string;
  total: number;
  rows: WeightRow<K>[];
}

export type IncomeBand = 'i0' | 'i1' | 'i2' | 'i3' | 'i4' | 'i5' | 'i6' | 'i7' | 'i8' | 'i9';
export type Household = 'couple' | 'single' | 'three' | 'other';
export type BirthOrder = 'first' | 'second' | 'third';

/** A1. 出生時の世帯年間所得帯（児童のいる世帯の累積度数の差分。重みの合計1000） */
export const INCOME_TABLE: StatTable<IncomeBand> = {
  id: 'income',
  title: '世帯の年間所得',
  source: '厚生労働省「2025（令和7）年 国民生活基礎調査の概況」',
  url: 'https://www.mhlw.go.jp/toukei/saikin/hw/k-tyosa/k-tyosa25/dl/14.pdf',
  where: '統計表 第6表（PDF 32ページ）「児童のいる世帯」の累積度数分布',
  year: '調査は2025年・所得は2024年の1年間',
  population: '18歳未満の児童がいる世帯（新生児の家庭だけの割合ではなく、子どもの人数で重みづけもしていない代理の分布）',
  note: '累積度数 3.6・8.4・13.1・20.1・30.5・41.5・53.2・63.6・72.4・100% の差分。中央値は766万円。1,000万円以上はひとつの帯として扱い、資産家とはみなさない。親の資産額や相続はこの表から推定しない',
  total: 1000,
  rows: [
    { k: 'i0', label: '200万円未満', w: 36 },
    { k: 'i1', label: '200万〜300万円未満', w: 48 },
    { k: 'i2', label: '300万〜400万円未満', w: 47 },
    { k: 'i3', label: '400万〜500万円未満', w: 70 },
    { k: 'i4', label: '500万〜600万円未満', w: 104 },
    { k: 'i5', label: '600万〜700万円未満', w: 110 },
    { k: 'i6', label: '700万〜800万円未満', w: 117 },
    { k: 'i7', label: '800万〜900万円未満', w: 104 },
    { k: 'i8', label: '900万〜1,000万円未満', w: 88 },
    { k: 'i9', label: '1,000万円以上', w: 276 },
  ],
};

/** A2. 世帯構成（表5の推計世帯数・千世帯をそのまま重みに。合計9,174） */
export const HOUSEHOLD_TABLE: StatTable<Household> = {
  id: 'household',
  title: '世帯の構成',
  source: '厚生労働省「2025（令和7）年 国民生活基礎調査の概況」',
  url: 'https://www.mhlw.go.jp/toukei/saikin/hw/k-tyosa/k-tyosa25/dl/14.pdf',
  where: '本文 表5（PDF 9ページ）児童のいる世帯の世帯構造（推計世帯数・千世帯）',
  year: '2025年',
  population: '18歳未満の児童がいる世帯（新生児の家庭だけではない代理の分布）',
  note: '公表の構成比は小数1桁の丸めで合計100.1%になるため、推計世帯数を重みにした。「その他の世帯」は保護者と暮らす家庭として描き、施設育ちなどと決めつけない。三世代世帯でも両親がそろっているとは限らない',
  total: 9174,
  rows: [
    { k: 'couple', label: '夫婦と未婚の子のみの世帯', w: 7188 },
    { k: 'single', label: 'ひとり親と未婚の子のみの世帯', w: 621 },
    { k: 'three', label: '三世代世帯', w: 868 },
    { k: 'other', label: 'その他の世帯', w: 497 },
  ],
};

/** B. 出生順位（2025年の出生順位別の出生数。合計671,270人） */
export const ORDER_TABLE: StatTable<BirthOrder> = {
  id: 'order',
  title: '出生順位',
  source: '厚生労働省「令和7年（2025）人口動態統計（確定数）」',
  url: 'https://www.mhlw.go.jp/toukei/saikin/hw/jinkou/kakutei25/dl/03_toukeihyoR07.pdf#page=10',
  where: '第6表（2）出生順位別の出生数',
  year: '2025年',
  population: '2025年に生まれた子ども（同じ母親が生んだ子の順序）',
  note: '第1子＝生涯ひとりっ子、第3子以上＝同居の兄姉が必ず2人、とは決めない。弟や妹の誕生やきょうだいとの同居は別の出来事として扱う',
  total: 671270,
  rows: [
    { k: 'first', label: '第1子', w: 319180 },
    { k: 'second', label: '第2子', w: 240292 },
    { k: 'third', label: '第3子以上', w: 111798 },
  ],
};

export const BIRTH_TABLES = [INCOME_TABLE, HOUSEHOLD_TABLE, ORDER_TABLE] as const;

/** 整数の重みの累積区間で1回だけ選ぶ（u は 0以上1未満）。区間は [累積前, 累積後) */
export function pickWeighted<K extends string>(t: StatTable<K>, u: number): K {
  // u と累積の割合 c/total を同じ計算で比べる（u*total の丸めで境界がずれないように）
  const x = Math.min(1, Math.max(0, u));
  let c = 0;
  for (const r of t.rows) { c += r.w; if (x < c / t.total) return r.k; }
  return t.rows[t.rows.length - 1].k;
}

export interface Birth {
  v: string;
  band: IncomeBand;
  hh: Household;
  order: BirthOrder;
  /** 抽選に使った3つの一様乱数（再現の確認用） */
  u: [number, number, number];
  /** 抽選した日（ゲーム日） */
  at: number;
  /** 抽選済み（以後は変えない） */
  drawn: true;
}

/** 出生専用の乱数（世界・人物・市場の乱数とは別）。新しいゲームの開始を確定したときに1回だけ呼ぶ */
export function drawBirth(seed: number, at: number): Birth {
  const r = new SeededRng((seed ^ 0x6b1e7a2d) >>> 0);
  const u: [number, number, number] = [r.next(), r.next(), r.next()];
  const r6 = (x: number) => Math.round(x * 1e6) / 1e6; // 保存の丸め（小数6桁）と同じ。抽選は丸める前の値で行う
  return { v: BIRTH_STATS_VERSION, band: pickWeighted(INCOME_TABLE, u[0]), hh: pickWeighted(HOUSEHOLD_TABLE, u[1]), order: pickWeighted(ORDER_TABLE, u[2]), u: [r6(u[0]), r6(u[1]), r6(u[2])], at, drawn: true };
}

export const bandIndex = (b: IncomeBand) => Number(b.slice(1));
export const rowOf = <K extends string>(t: StatTable<K>, k: K) => t.rows.find((r) => r.k === k)!;
export const probOf = <K extends string>(t: StatTable<K>, k: K) => rowOf(t, k).w / t.total;
