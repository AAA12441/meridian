// 政策の分野・政党の位置から政策を作る式・法案の種類と経済への効果（v30）
// ・政党の政策は、5つの軸（経済・社会・対外・環境・安全保障）の位置から36分野の値（-100〜100）を作る。左派・右派の1本の軸だけで決めない。
// ・値はゲームのために単純化した設定で、どの政策も「経済に必ず良い／悪い」とは扱わない。効果は景気・財政・市場の予想で変わる。
import type { IndustryId, PolicyKind } from '../wx/types';
import type { PolKind } from '../wx/world/lite';
import type { SectorId } from '../types';
import type { DimKey } from './types';

export type DimGroup = 'econ' | 'trade' | 'ind';
export const DIMS: { k: DimKey; name: string; g: DimGroup; plus: string; minus: string }[] = [
  { k: 'corpTax', name: '法人税', g: 'econ', plus: '引き上げ', minus: '引き下げ' },
  { k: 'incTax', name: '所得税', g: 'econ', plus: '引き上げ', minus: '引き下げ' },
  { k: 'vat', name: '消費税', g: 'econ', plus: '引き上げ', minus: '引き下げ' },
  { k: 'spend', name: '政府支出', g: 'econ', plus: '拡大', minus: '縮小' },
  { k: 'works', name: '公共事業', g: 'econ', plus: '拡大', minus: '縮小' },
  { k: 'welfare', name: '社会保障', g: 'econ', plus: '拡充', minus: '見直し' },
  { k: 'fiscal', name: '財政健全化', g: 'econ', plus: '重視', minus: '後回し' },
  { k: 'dereg', name: '規制緩和', g: 'econ', plus: '推進', minus: '規制を強める' },
  { k: 'protect', name: '産業保護', g: 'econ', plus: '強化', minus: '縮小' },
  { k: 'minWage', name: '最低賃金', g: 'econ', plus: '引き上げ', minus: '抑制' },
  { k: 'subsidy', name: '企業への補助金', g: 'econ', plus: '拡大', minus: '縮小' },
  { k: 'nation', name: '国有化・民営化', g: 'econ', plus: '国有化', minus: '民営化' },
  { k: 'forReg', name: '外国企業への規制', g: 'econ', plus: '強化', minus: '緩和' },
  { k: 'tariff', name: '関税', g: 'trade', plus: '引き上げ', minus: '引き下げ' },
  { k: 'fta', name: '自由貿易協定', g: 'trade', plus: '推進', minus: '慎重' },
  { k: 'sanction', name: '経済制裁', g: 'trade', plus: '積極的', minus: '慎重' },
  { k: 'expCtl', name: '輸出規制', g: 'trade', plus: '強化', minus: '緩和' },
  { k: 'impCtl', name: '輸入規制', g: 'trade', plus: '強化', minus: '緩和' },
  { k: 'fdiReg', name: '外国からの投資の審査', g: 'trade', plus: '強化', minus: '緩和' },
  { k: 'coop', name: '国際協力', g: 'trade', plus: '積極的', minus: '慎重' },
  { k: 'defense', name: '防衛費', g: 'trade', plus: '増額', minus: '削減' },
  { k: 'diplo', name: '外交関係', g: 'trade', plus: '協調', minus: '対決' },
  { k: 'semi', name: 'AI・半導体', g: 'ind', plus: '支援', minus: '支援を縮小' },
  { k: 'it', name: 'IT・通信', g: 'ind', plus: '支援', minus: '支援を縮小' },
  { k: 'energy', name: 'エネルギー（化石燃料）', g: 'ind', plus: '開発を推進', minus: '縮小' },
  { k: 'nuclear', name: '原子力', g: 'ind', plus: '推進', minus: '縮小・廃止' },
  { k: 'renew', name: '再生可能エネルギー', g: 'ind', plus: '支援', minus: '支援を縮小' },
  { k: 'auto', name: '自動車', g: 'ind', plus: '支援', minus: '支援を縮小' },
  { k: 'fin', name: '金融', g: 'ind', plus: '規制緩和', minus: '規制強化' },
  { k: 'estate', name: '不動産・住宅', g: 'ind', plus: '支援', minus: '抑制' },
  { k: 'health', name: '医療', g: 'ind', plus: '拡充', minus: '抑制' },
  { k: 'agri', name: '農業', g: 'ind', plus: '保護・支援', minus: '自由化' },
  { k: 'arms', name: '防衛産業', g: 'ind', plus: '育成', minus: '縮小' },
  { k: 'space', name: '宇宙開発', g: 'ind', plus: '推進', minus: '縮小' },
  { k: 'logi', name: '物流', g: 'ind', plus: '整備', minus: '後回し' },
  { k: 'infra', name: 'インフラ', g: 'ind', plus: '整備', minus: '後回し' },
];
export const DIM_IDX: Record<DimKey, number> = Object.fromEntries(DIMS.map((d, i) => [d.k, i])) as Record<DimKey, number>;
export const AXIS_NAME = ['経済（政府の役割 ↔ 市場）', '社会（改革的 ↔ 伝統的）', '対外（国際協調 ↔ 自国優先）', '環境', '安全保障'];
export const AXIS_SHORT = ['経済', '社会', '対外', '環境', '安保'];

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** 文字列から決まる -1〜1 の値（政党ごとの小さな個性。乱数を使わない） */
export function hash01(s: string, k = 0): number {
  let h = 2166136261 ^ k;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return ((h >>> 0) / 4294967295) * 2 - 1;
}

/** 5軸の位置から36分野の政策を作る（-100〜100） */
const VEC_CACHE = new WeakMap<readonly number[], { id: string; k: string; v: number[] }>();
export function vecOf(p: readonly number[], id: string): number[] {
  // 同じ位置の配列は結果を使い回す（位置を変えるときは新しい配列にするか、値が変われば作り直す）
  const key = p.join(',');
  const hit = VEC_CACHE.get(p);
  if (hit && hit.id === id && hit.k === key) return hit.v;
  const v = vecRaw(p, id);
  VEC_CACHE.set(p, { id, k: key, v });
  return v;
}
function vecRaw(p: readonly number[], id: string): number[] {
  const [e, s, n, g, d] = p;
  const raw: Record<DimKey, number> = {
    corpTax: -e * 35, incTax: -e * 28 - s * 4, vat: e * 10 - 5, spend: -e * 35 + d * 5, works: -e * 15 + n * 8 + 5, welfare: -e * 40 - s * 5,
    fiscal: e * 25 + s * 5, dereg: e * 40 - n * 5, protect: n * 35 - e * 10, minWage: -e * 40, subsidy: -e * 18 + n * 12, nation: -e * 45, forReg: n * 35 - e * 5,
    tariff: n * 40 - e * 5, fta: -n * 40 + e * 12, sanction: d * 25 - n * 5, expCtl: n * 18 + d * 15, impCtl: n * 30, fdiReg: n * 35 + d * 5, coop: -n * 35 - s * 8,
    defense: d * 40 + s * 8, diplo: -d * 20 - n * 15,
    semi: 25 + n * 10 + d * 5, it: 20 + e * 8, energy: 5 + s * 12 + e * 8 - g * 20, nuclear: s * 15 + e * 10 + d * 8 - g * 22, renew: g * 35 - s * 8 + 5,
    auto: 10 + n * 15 - g * 4, fin: e * 30, estate: e * 8 + 5, health: -e * 20 + 15, agri: n * 22 + s * 12, arms: d * 35, space: 10 + d * 10 + e * 3, logi: 12 - e * 3, infra: 15 - e * 10 + n * 4,
  };
  return DIMS.map((dm, i) => Math.round(clamp(raw[dm.k] + hash01(id, i) * 10, -100, 100)));
}

/** 2つの政党（5軸）の距離 */
const DIST_W = [1.2, 0.8, 0.9, 0.5, 0.7];
export function dist(a: readonly number[], b: readonly number[]): number {
  let s = 0;
  for (let i = 0; i < 5; i++) s += DIST_W[i] * (a[i] - b[i]) ** 2;
  return Math.sqrt(s);
}

/** 市場（株式）から見た政策の受け止め（正＝企業利益の期待が高まる方向）。政策の良し悪しではなく、短期の株価の反応の向きだけを表す */
const MKT_W: Partial<Record<DimKey, number>> = { corpTax: -0.5, incTax: -0.12, dereg: 0.35, fiscal: 0.12, nation: -0.4, forReg: -0.25, tariff: -0.25, fta: 0.2, minWage: -0.1, subsidy: 0.06, spend: 0.05, fin: 0.12, impCtl: -0.1, fdiReg: -0.12 };
export function mktScore(v: readonly number[]): number {
  let s = 0;
  for (const [k, w] of Object.entries(MKT_W)) s += v[DIM_IDX[k as DimKey]] * (w ?? 0);
  return s / 100;
}
/** 為替から見た受け止め（財政の拡大・資本規制は通貨安の方向） */
const FX_W: Partial<Record<DimKey, number>> = { fiscal: 0.3, spend: -0.15, nation: -0.2, forReg: -0.15, fdiReg: -0.1, coop: 0.08, diplo: 0.08 };
export function fxScore(v: readonly number[]): number {
  let s = 0;
  for (const [k, w] of Object.entries(FX_W)) s += v[DIM_IDX[k as DimKey]] * (w ?? 0);
  return s / 100;
}

/** 政策分野と産業（世界経済の産業・国内のセクター）の対応 */
export const DIM_IND: Partial<Record<DimKey, IndustryId[]>> = {
  semi: ['foundry', 'chipdesign', 'semiequip', 'memory', 'ai'], it: ['software', 'cloud', 'network'], energy: ['oilgas'], nuclear: ['nuclear'],
  renew: ['renew', 'ev'], auto: ['auto', 'ev'], fin: ['bank', 'insurance'], estate: ['realestate', 'construction'], health: ['pharma', 'biotech'],
  agri: ['agri', 'foodmfg'], arms: ['defense', 'aero'], defense: ['defense'], space: ['space'], logi: ['logistics', 'shipping'], infra: ['construction', 'power'], works: ['construction'],
};
export const DIM_SECTOR: Partial<Record<DimKey, SectorId[]>> = {
  semi: ['semi', 'ai'], it: ['telecom', 'cyber'], energy: ['energy'], nuclear: ['energy'], renew: ['energy'], auto: ['auto'], fin: ['finance'], estate: ['realestate'],
  health: ['pharma', 'biotech'], agri: ['food'], arms: ['industrial'], defense: ['industrial'], space: ['space'], logi: ['logistics'], infra: ['infra'], works: ['infra'],
};

export interface LawEff {
  /** 景気（需要）・物価・株価・為替・住宅価格・消費者心理（詳細の国の日々の受け皿に足す。1日・規模1あたり） */
  g?: number; inf?: number; stk?: number; fx?: number; hpi?: number; senti?: number;
  /** 企業の利益率（その国の企業。年率） */
  margin?: number;
  /** 産業の需要（年率%・世界の産業に、その国の経済規模の割合で効く） */
  ind?: Partial<Record<IndustryId, number>>;
  /** 貿易相手国への波及（正＝相手の景気を押し上げる） */
  partner?: number;
  /** 世界の緊張（制裁・輸出規制） */
  tension?: number;
}
export interface LawDef {
  id: string; name: string; dim: DimKey; dir: 1 | -1;
  /** 既存の政府の政策に登録する（効果は世界経済の既存の計算で出る。二重にかけない） */
  wx?: PolicyKind; wxInd?: IndustryId; lite?: PolKind;
  eff: LawEff;
  /** 施行までの日数（最短・最長）と効果の続く年数 */
  lag: [number, number]; years: number;
  desc: string;
}
const Y = 240;
export const LAWS: LawDef[] = [
  { id: 'corpCut', name: '法人税の引き下げ', dim: 'corpTax', dir: -1, wx: 'taxcut', lite: 'taxcut', eff: { margin: 0.006, stk: 0.00015 }, lag: [Y * 0.5, Y], years: 6, desc: '企業の税引後の利益が増える一方、税収は減る' },
  { id: 'corpHike', name: '法人税の引き上げ', dim: 'corpTax', dir: 1, wx: 'taxhike', lite: 'taxhike', eff: { margin: -0.006, stk: -0.00015 }, lag: [Y * 0.5, Y], years: 6, desc: '企業の税負担が増え、税収は増える（景気の影響を受ける）' },
  { id: 'incCut', name: '所得税の減税', dim: 'incTax', dir: -1, wx: 'taxcut', lite: 'taxcut', eff: { senti: 0.03 }, lag: [Y * 0.4, Y], years: 4, desc: '家計の手取りが増え、消費を下支えする。財政赤字は広がる' },
  { id: 'incHike', name: '所得税の増税', dim: 'incTax', dir: 1, wx: 'taxhike', lite: 'taxhike', eff: { senti: -0.03 }, lag: [Y * 0.4, Y], years: 4, desc: '税収は増えるが、家計の手取りが減る' },
  { id: 'vatHike', name: '消費税の引き上げ', dim: 'vat', dir: 1, wx: 'taxhike', lite: 'taxhike', eff: { inf: 0.0015, senti: -0.05 }, lag: [Y * 0.5, Y * 1.5], years: 3, desc: '物価が一時的に上がり、駆け込み需要と反動減が出やすい' },
  { id: 'vatCut', name: '消費税の引き下げ', dim: 'vat', dir: -1, wx: 'taxcut', lite: 'taxcut', eff: { inf: -0.0012, senti: 0.05 }, lag: [Y * 0.3, Y * 0.8], years: 3, desc: '物価を押し下げ、消費を下支えする。税収は減る' },
  { id: 'stimulus', name: '大規模な経済対策', dim: 'spend', dir: 1, wx: 'stimulus', lite: 'stimulus', eff: { senti: 0.04 }, lag: [20, 80], years: 2, desc: '景気を刺激するが、財政赤字が広がる' },
  { id: 'austerity', name: '財政再建（歳出の削減）', dim: 'fiscal', dir: 1, wx: 'austerity', lite: 'austerity', eff: { senti: -0.03 }, lag: [Y * 0.4, Y], years: 4, desc: '政府の需要が減る一方、財政収支は改善する' },
  { id: 'works', name: '公共事業の拡大', dim: 'works', dir: 1, wx: 'infra', lite: 'infra', eff: { ind: { construction: 2.5 } }, lag: [60, 200], years: 4, desc: '建設・資材・インフラの需要が増える' },
  { id: 'welfareUp', name: '社会保障の拡充', dim: 'welfare', dir: 1, wx: 'stimulus', lite: 'jobs', eff: { senti: 0.05, ind: { pharma: 0.8 } }, lag: [Y * 0.4, Y], years: 6, desc: '家計を支え消費を下支えする。財政の負担は増える' },
  { id: 'welfareCut', name: '社会保障の見直し', dim: 'welfare', dir: -1, wx: 'austerity', lite: 'austerity', eff: { senti: -0.05 }, lag: [Y * 0.5, Y * 1.2], years: 6, desc: '財政の負担は減るが、家計の不安が高まりやすい' },
  { id: 'dereg', name: '規制緩和', dim: 'dereg', dir: 1, eff: { margin: 0.003, stk: 0.0001, ind: { software: 1, bank: 0.8 } }, lag: [60, Y], years: 5, desc: '新しい事業が生まれやすくなり、企業の利益率が少し上がる' },
  { id: 'minWage', name: '最低賃金の引き上げ', dim: 'minWage', dir: 1, eff: { inf: 0.0008, senti: 0.04, margin: -0.003, ind: { retail: -1, restaurant: -1.5, hotel: -1 } }, lag: [Y * 0.3, Y * 0.8], years: 4, desc: '家計の所得が増える一方、企業の人件費が上がる' },
  { id: 'subsidyInd', name: '企業への補助金', dim: 'subsidy', dir: 1, wx: 'subsidy', lite: 'subsidy', eff: { margin: 0.001 }, lag: [40, 160], years: 3, desc: '対象の産業の投資・利益を下支えする。財政の負担は増える' },
  { id: 'nationalize', name: '基幹産業の国有化', dim: 'nation', dir: 1, eff: { stk: -0.0004, fx: -0.0002, ind: { power: -2, oilgas: -2, bank: -1 } }, lag: [Y * 0.5, Y * 1.5], years: 6, desc: '対象企業の株主の不確実性が高まり、外国からの投資が減りやすい' },
  { id: 'privatize', name: '国営企業の民営化', dim: 'nation', dir: -1, lite: 'fdi', eff: { stk: 0.0002, ind: { power: 1, logistics: 1 } }, lag: [Y * 0.5, Y * 1.5], years: 5, desc: '資本市場への新規上場が増え、効率化が期待される' },
  { id: 'forReg', name: '外国企業への規制強化', dim: 'forReg', dir: 1, eff: { stk: -0.0002, fx: -0.0001 }, lag: [80, Y], years: 5, desc: '外国からの投資が減りやすい。国内企業の保護にはなる' },
  { id: 'forOpen', name: '外国企業の誘致', dim: 'forReg', dir: -1, lite: 'fdi', eff: { stk: 0.0001, g: 0.002 }, lag: [80, Y], years: 5, desc: '外国からの投資を呼び込み、雇用を増やす' },
  { id: 'tariffUp', name: '関税の引き上げ', dim: 'tariff', dir: 1, wx: 'tariff', lite: 'tariff', eff: { inf: 0.0008, partner: -0.004, tension: 0.0008 }, lag: [20, 120], years: 4, desc: '輸入品の価格が上がり、貿易相手国の輸出に影響する' },
  { id: 'fta', name: '自由貿易協定の締結', dim: 'fta', dir: 1, eff: { g: 0.003, stk: 0.0001, partner: 0.003 }, lag: [Y * 0.5, Y * 1.5], years: 8, desc: '関税が下がり、輸出入が増える。国内の一部の産業には競争が強まる' },
  { id: 'sanction', name: '経済制裁の発動', dim: 'sanction', dir: 1, eff: { fx: -0.0001, partner: -0.006, tension: 0.002 }, lag: [5, 40], years: 3, desc: '貿易・資源の価格・為替に影響する。対象国との取引が減る' },
  { id: 'expCtl', name: '先端技術の輸出規制', dim: 'expCtl', dir: 1, wx: 'exportban', wxInd: 'chipdesign', lite: 'exportban', eff: { tension: 0.0012, ind: { semiequip: -1.5 } }, lag: [20, 100], years: 5, desc: '安全保障を理由に技術の輸出を制限する。関連企業の売上に影響する' },
  { id: 'defense', name: '防衛費の増額', dim: 'defense', dir: 1, wx: 'subsidy', wxInd: 'defense', lite: 'subsidy', eff: { ind: { defense: 3, aero: 1, space: 0.8 } }, lag: [Y * 0.3, Y], years: 6, desc: '防衛関連企業の受注が増える。財政の負担は増える' },
  { id: 'defenseCut', name: '防衛費の削減', dim: 'defense', dir: -1, eff: { ind: { defense: -3, aero: -0.6 } }, lag: [Y * 0.3, Y], years: 5, desc: '防衛関連の受注が減り、ほかの支出に回る' },
  { id: 'semi', name: 'AI・半導体の産業支援', dim: 'semi', dir: 1, wx: 'chips', wxInd: 'foundry', lite: 'subsidy', eff: { ind: { ai: 1.5, datacenter: 1, memory: 1 } }, lag: [60, 200], years: 6, desc: '半導体・AI関連の投資を促す' },
  { id: 'itSup', name: 'IT・通信の支援', dim: 'it', dir: 1, wx: 'subsidy', wxInd: 'software', lite: 'subsidy', eff: { ind: { cloud: 1, network: 1, cyber: 0.8 } }, lag: [60, 200], years: 5, desc: '通信網・デジタル化への投資が増える' },
  { id: 'nucPush', name: '原子力の推進', dim: 'nuclear', dir: 1, wx: 'subsidy', wxInd: 'nuclear', lite: 'subsidy', eff: { ind: { mining: 0.6, power: 0.5 } }, lag: [Y * 0.5, Y * 1.5], years: 8, desc: '原子力発電所の新設・再稼働を進める' },
  { id: 'nucOut', name: '原子力の段階的な廃止', dim: 'nuclear', dir: -1, eff: { ind: { nuclear: -3, mining: -0.5, renew: 1, oilgas: 0.8 } }, lag: [Y * 0.5, Y * 2], years: 8, desc: '原子力から他の電源へ移る。電力の構成が変わる' },
  { id: 'renew', name: '再生可能エネルギーの支援', dim: 'renew', dir: 1, wx: 'green', wxInd: 'renew', lite: 'subsidy', eff: { ind: { ev: 1 } }, lag: [60, 200], years: 6, desc: '再エネ関連の投資が増える' },
  { id: 'fossil', name: '化石燃料の開発の推進', dim: 'energy', dir: 1, wx: 'subsidy', wxInd: 'oilgas', lite: 'subsidy', eff: { ind: { oilgas: 1.2, mining: 0.4 } }, lag: [80, Y], years: 6, desc: '石油・ガスの開発を後押しする' },
  { id: 'autoSup', name: '自動車・EVの支援', dim: 'auto', dir: 1, wx: 'subsidy', wxInd: 'ev', lite: 'subsidy', eff: { ind: { auto: 1.5, mining: 0.4 } }, lag: [40, 160], years: 4, desc: '自動車の購入・電動化を後押しする' },
  { id: 'finTight', name: '金融規制の強化', dim: 'fin', dir: -1, eff: { stk: -0.0001, ind: { bank: -2, insurance: -1 } }, lag: [Y * 0.5, Y * 1.5], years: 6, desc: '金融機関の事業が制約される一方、金融危機の備えは厚くなる' },
  { id: 'finEase', name: '金融規制の緩和', dim: 'fin', dir: 1, eff: { stk: 0.0001, ind: { bank: 2, insurance: 0.8 } }, lag: [Y * 0.3, Y], years: 5, desc: '金融機関の収益の機会が広がる。リスクは高まりやすい' },
  { id: 'housing', name: '住宅・不動産の支援', dim: 'estate', dir: 1, wx: 'housing', lite: 'stimulus', eff: { hpi: 0.0004 }, lag: [40, 160], years: 3, desc: '住宅の購入を後押しし、住宅価格・建設を押し上げる' },
  { id: 'health', name: '医療への投資', dim: 'health', dir: 1, wx: 'subsidy', wxInd: 'pharma', lite: 'subsidy', eff: { ind: { biotech: 1.2 } }, lag: [60, 200], years: 5, desc: '医療・医薬品の需要が増える' },
  { id: 'agri', name: '農業の保護・支援', dim: 'agri', dir: 1, wx: 'subsidy', wxInd: 'agri', lite: 'subsidy', eff: { ind: { foodmfg: 0.5 } }, lag: [60, 200], years: 4, desc: '農家の所得を支え、食料の国内生産を守る' },
  { id: 'space', name: '宇宙開発の推進', dim: 'space', dir: 1, wx: 'subsidy', wxInd: 'space', lite: 'subsidy', eff: { ind: { aero: 0.8 } }, lag: [60, 240], years: 6, desc: '宇宙関連の企業の受注が増える' },
  { id: 'logi', name: '物流網の整備', dim: 'logi', dir: 1, wx: 'infra', lite: 'infra', eff: { ind: { logistics: 2, shipping: 0.8 } }, lag: [60, 240], years: 5, desc: '物流の効率が上がり、建設の需要も増える' },
  { id: 'infraBig', name: '大型インフラ計画', dim: 'infra', dir: 1, wx: 'infra', lite: 'infra', eff: { ind: { construction: 2, power: 1, network: 0.8 } }, lag: [80, 240], years: 6, desc: '道路・電力網・通信網への投資で、建設・電力の需要が増える' },
];
export const LAW_MAP: Record<string, LawDef> = Object.fromEntries(LAWS.map((l) => [l.id, l]));
/** 重要な法案（通知の対象・開票速報の後の「主要な政策」） */
export const MAJOR_LAWS = new Set(['corpCut', 'corpHike', 'vatHike', 'vatCut', 'stimulus', 'austerity', 'tariffUp', 'fta', 'sanction', 'expCtl', 'nationalize', 'defense', 'semi', 'infraBig']);
export const TARIFF_LAWS = new Set(['tariffUp', 'fta']);
