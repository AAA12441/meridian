// 不動産投資：静的データ（架空都市の地域・物件タイプ・リフォーム・銀行）
//
// 金額はすべて「円の整数」で扱う。最大でも超高層ビル数百億円×数十件＝1e13 程度で、
// double が誤差なく表せる整数の上限 2^53 ≈ 9.0e15 より3桁小さい。
// 利率を掛けた中間値は小数になるが、現金が動く時点で必ず Math.round するので誤差が積み上がらない。
// このため BigInt は使わない（JSON保存・既存ウォレット（number）との互換性も保てる）。

import type { AreaId } from '../conv/data';

export type RegionId =
  | 'center' | 'subcenter' | 'upscale' | 'residential' | 'student' | 'office'
  | 'tourist' | 'industrial' | 'redev' | 'regional' | 'suburb' | 'sez';

export type DemandSrc = 'res' | 'office' | 'retail' | 'tourism' | 'logi' | 'it';

export const CITY_NAME = '蒼都市';

export interface RegionDef {
  id: RegionId;
  name: string;
  /** 地名（物件名に使う） */
  places: string[];
  desc: string;
  pop: number;           // 初期人口
  popGrowth: number;     // 年率%
  land: number;          // 初期地価指数（一般住宅街=100）
  /** 表面利回りの相対補正（−0.25 なら基準の75%） */
  yieldRel: number;
  demand: Record<DemandSrc, number>;
  safety: number;        // 0-100
  transit: number;       // 0-100
  growth: number;        // 経済成長率 %（GDPとの差）
  redev: number;         // 再開発状況 0-100
  supply: number;        // 物件供給量指数（1=標準）
  /** 物件タイプの出やすさ（倍率） */
  typeW: Partial<Record<TypeId, number>>;
  /** コンビニの立地 */
  convArea: AreaId;
  /** 地図上の位置（SVG座標） */
  map: { path: string; lx: number; ly: number };
}

export type TypeId =
  | 'oneroom' | 'mansion' | 'house' | 'apartment' | 'luxury' | 'office'
  | 'commercial' | 'warehouse' | 'hotel' | 'mall' | 'dc' | 'tower';

export interface TypeDef {
  id: TypeId;
  name: string;
  short: string;
  basePrice: number;       // 参考価格（円）
  units: [number, number]; // 戸数・区画数・フロア数・客室数
  unitLabel: string;       // 戸・区画・フロア・室
  unitArea: number;        // 1ユニットの面積（㎡）
  grossYield: number;      // 基準の表面利回り（年率）
  sens: number;            // 景気感応度（0〜1.6）
  src: DemandSrc;
  mgmt: number;            // 管理費率（家賃収入に対する割合。ホテルは運営委託費）
  repair: number;          // 修繕積立（評価額に対する年率）
  other: number;           // 保険・共用部光熱費など（満室想定家賃に対する割合）
  decay: number;           // 状態の劣化（年あたり）
  turnover: number;        // 年間退去率（1ユニットあたり）
  fillDays: number;        // 空室が埋まるまでの平均日数（標準家賃・標準需要）
  sellDays: number;        // 適正価格で売り出した時の平均売却日数
  renoSlots: number;       // リフォームできる数の上限
  /** コンビニを出店できるテナント区画を持つか */
  tenant: boolean;
  /** 歩合賃料の比率（売上連動。商業系のみ） */
  overage?: number;
  /** 土地・建物の評価のうち収益還元で評価する比率 */
  incomeW: number;
  /** 建物の耐用年数（ゲーム内年） */
  life: number;
  weight: number;          // 市場に出る頻度
  desc: string;
  feature: string;
}

export const TYPES: TypeDef[] = [
  { id: 'oneroom', name: 'ワンルームマンション', short: 'ワンルーム', basePrice: 3_000_000, units: [1, 1], unitLabel: '戸', unitArea: 22, grossYield: 0.080, sens: 0.3, src: 'res', mgmt: 0.05, repair: 0.006, other: 0.03, decay: 1.6, turnover: 0.26, fillDays: 35, sellDays: 18, renoSlots: 4, tenant: false, incomeW: 0.6, life: 47, weight: 18, desc: '区分所有の単身者向け1室', feature: '初心者向け・少額から' },
  { id: 'mansion', name: '中古マンション', short: '中古マンション', basePrice: 8_000_000, units: [1, 1], unitLabel: '戸', unitArea: 58, grossYield: 0.068, sens: 0.3, src: 'res', mgmt: 0.05, repair: 0.007, other: 0.03, decay: 1.5, turnover: 0.17, fillDays: 40, sellDays: 24, renoSlots: 5, tenant: false, incomeW: 0.55, life: 47, weight: 14, desc: 'ファミリー向け区分マンション', feature: '比較的安定' },
  { id: 'house', name: '戸建て住宅', short: '戸建て', basePrice: 15_000_000, units: [1, 1], unitLabel: '戸', unitArea: 95, grossYield: 0.064, sens: 0.25, src: 'res', mgmt: 0.05, repair: 0.008, other: 0.02, decay: 1.4, turnover: 0.10, fillDays: 55, sellDays: 32, renoSlots: 6, tenant: false, incomeW: 0.45, life: 33, weight: 10, desc: '土地付きの一戸建て', feature: '長期入居が期待できる' },
  { id: 'apartment', name: 'アパート一棟', short: 'アパート一棟', basePrice: 30_000_000, units: [6, 12], unitLabel: '戸', unitArea: 25, grossYield: 0.088, sens: 0.35, src: 'res', mgmt: 0.05, repair: 0.010, other: 0.04, decay: 2.0, turnover: 0.28, fillDays: 40, sellDays: 45, renoSlots: 7, tenant: false, incomeW: 0.6, life: 33, weight: 12, desc: '木造・軽量鉄骨の一棟アパート', feature: '複数の家賃収入で空室リスクを分散' },
  { id: 'luxury', name: '高級マンション', short: '高級マンション', basePrice: 50_000_000, units: [1, 1], unitLabel: '戸', unitArea: 110, grossYield: 0.054, sens: 0.6, src: 'res', mgmt: 0.06, repair: 0.008, other: 0.05, decay: 1.2, turnover: 0.22, fillDays: 60, sellDays: 40, renoSlots: 7, tenant: false, incomeW: 0.5, life: 60, weight: 7, desc: 'コンシェルジュ付きの高級区分', feature: '高家賃・高維持費。地価上昇の恩恵大' },
  { id: 'office', name: 'オフィスビル', short: 'オフィスビル', basePrice: 100_000_000, units: [5, 10], unitLabel: 'フロア', unitArea: 160, grossYield: 0.07, sens: 1.0, src: 'office', mgmt: 0.07, repair: 0.008, other: 0.07, decay: 1.5, turnover: 0.15, fillDays: 80, sellDays: 60, renoSlots: 8, tenant: true, incomeW: 0.75, life: 50, weight: 7, desc: '中規模のテナントオフィスビル', feature: '景気の影響が大きい' },
  { id: 'commercial', name: '商業施設', short: '商業施設', basePrice: 300_000_000, units: [8, 20], unitLabel: '区画', unitArea: 120, grossYield: 0.080, sens: 1.3, src: 'retail', mgmt: 0.10, repair: 0.010, other: 0.07, decay: 1.8, turnover: 0.20, fillDays: 90, sellDays: 80, renoSlots: 8, tenant: true, overage: 0.35, incomeW: 0.8, life: 40, weight: 5, desc: '路面店・飲食店の入る商業ビル', feature: '高収益・高リスク。売上歩合あり' },
  { id: 'warehouse', name: '物流倉庫', short: '物流倉庫', basePrice: 500_000_000, units: [2, 6], unitLabel: '区画', unitArea: 2500, grossYield: 0.060, sens: 0.6, src: 'logi', mgmt: 0.03, repair: 0.005, other: 0.03, decay: 1.0, turnover: 0.10, fillDays: 110, sellDays: 90, renoSlots: 5, tenant: true, incomeW: 0.8, life: 38, weight: 4, desc: '大型の賃貸物流施設', feature: '企業向け長期賃貸。同地域のコンビニ物流費を軽減' },
  { id: 'hotel', name: 'ホテル', short: 'ホテル', basePrice: 1_000_000_000, units: [80, 240], unitLabel: '室', unitArea: 28, grossYield: 0.11, sens: 1.6, src: 'tourism', mgmt: 0.35, repair: 0.010, other: 0.06, decay: 1.8, turnover: 0, fillDays: 0, sellDays: 120, renoSlots: 8, tenant: false, incomeW: 0.85, life: 45, weight: 3, desc: '運営会社に委託するシティホテル', feature: '観光需要に連動。稼働率で収益が大きく変わる' },
  { id: 'mall', name: 'ショッピングモール', short: 'モール', basePrice: 3_000_000_000, units: [60, 140], unitLabel: '区画', unitArea: 220, grossYield: 0.074, sens: 1.3, src: 'retail', mgmt: 0.12, repair: 0.011, other: 0.08, decay: 1.6, turnover: 0.18, fillDays: 90, sellDays: 150, renoSlots: 9, tenant: true, overage: 0.4, incomeW: 0.85, life: 40, weight: 2, desc: '核店舗と専門店街の大規模商業施設', feature: '大規模商業。売上歩合で景気に連動' },
  { id: 'dc', name: 'データセンター', short: 'データセンター', basePrice: 5_000_000_000, units: [4, 10], unitLabel: 'ホール', unitArea: 1200, grossYield: 0.088, sens: 0.5, src: 'it', mgmt: 0.04, repair: 0.008, other: 0.12, decay: 2.2, turnover: 0.06, fillDays: 160, sellDays: 160, renoSlots: 6, tenant: false, incomeW: 0.9, life: 30, weight: 2, desc: 'クラウド・AI事業者向けの大型施設', feature: 'AI・IT需要に連動。電力コストが重い' },
  { id: 'tower', name: '超高層ビル', short: '超高層ビル', basePrice: 10_000_000_000, units: [35, 60], unitLabel: 'フロア', unitArea: 1500, grossYield: 0.062, sens: 0.9, src: 'office', mgmt: 0.08, repair: 0.008, other: 0.07, decay: 1.0, turnover: 0.12, fillDays: 70, sellDays: 200, renoSlots: 10, tenant: true, incomeW: 0.8, life: 70, weight: 1.5, desc: 'オフィス・商業・展望台の複合超高層', feature: '大規模資産運用。都心の象徴' },
];
export const TYPE_MAP = Object.fromEntries(TYPES.map((t) => [t.id, t])) as Record<TypeId, TypeDef>;

// 地図：900×560 のSVG。湾（右下）と川（左上→右下）を含む架空都市
export const REGIONS: RegionDef[] = [
  { id: 'center', name: '都心部', places: ['天城', '銀泉', '丸ノ辻', '御門'], desc: '行政・金融の中心。地価が最も高い', pop: 320_000, popGrowth: 0.4, land: 240, yieldRel: -0.25,
    demand: { res: 1.15, office: 1.2, retail: 1.2, tourism: 1.05, logi: 0.3, it: 0.8 }, safety: 72, transit: 98, growth: 0.6, redev: 45, supply: 1.05,
    typeW: { oneroom: 1.2, luxury: 1.6, office: 1.8, commercial: 1.5, hotel: 1.3, tower: 3, warehouse: 0, house: 0.2, apartment: 0.3, dc: 0.4 }, convArea: 'station',
    map: { path: 'M400 200 L520 185 L565 250 L540 330 L430 345 L385 280 Z', lx: 475, ly: 268 } },
  { id: 'subcenter', name: '副都心', places: ['新宮', '北栄', '東雲台', '紅葉坂'], desc: '繁華街とターミナル駅。夜間人口も多い', pop: 410_000, popGrowth: 0.3, land: 175, yieldRel: -0.15,
    demand: { res: 1.1, office: 1.1, retail: 1.25, tourism: 1.15, logi: 0.4, it: 0.8 }, safety: 58, transit: 92, growth: 0.4, redev: 35, supply: 1.1,
    typeW: { oneroom: 1.4, commercial: 1.8, hotel: 1.4, office: 1.2, mall: 1.0, tower: 1.2, warehouse: 0, house: 0.3 }, convArea: 'nightlife',
    map: { path: 'M270 130 L400 110 L400 200 L385 280 L290 270 L245 200 Z', lx: 325, ly: 195 } },
  { id: 'upscale', name: '高級住宅街', places: ['白鷺台', '月見ヶ丘', '桜陵', '鳳台'], desc: '緑の多い邸宅街。治安が良く地価が安定', pop: 150_000, popGrowth: 0.2, land: 200, yieldRel: -0.22,
    demand: { res: 1.12, office: 0.6, retail: 0.9, tourism: 0.6, logi: 0.1, it: 0.3 }, safety: 94, transit: 78, growth: 0.3, redev: 10, supply: 0.8,
    typeW: { luxury: 2.6, house: 1.8, mansion: 1.4, oneroom: 0.5, office: 0.2, commercial: 0.3, warehouse: 0, dc: 0, tower: 0, mall: 0, hotel: 0.2 }, convArea: 'upscale',
    map: { path: 'M120 60 L270 50 L270 130 L245 200 L140 210 L95 130 Z', lx: 182, ly: 128 } },
  { id: 'residential', name: '一般住宅街', places: ['緑町', '春日野', '若葉', '朝霧'], desc: 'ファミリー層が多い標準的な住宅地', pop: 520_000, popGrowth: 0.1, land: 100, yieldRel: 0,
    demand: { res: 1.0, office: 0.6, retail: 0.9, tourism: 0.5, logi: 0.5, it: 0.4 }, safety: 80, transit: 70, growth: 0, redev: 20, supply: 1.0,
    typeW: { mansion: 1.6, house: 1.6, apartment: 1.6, oneroom: 1.0, commercial: 0.6, mall: 0.6, office: 0.3, tower: 0, dc: 0.2 }, convArea: 'residential',
    map: { path: 'M140 210 L245 200 L290 270 L270 360 L170 380 L110 300 Z', lx: 197, ly: 292 } },
  { id: 'student', name: '学生街', places: ['学園前', '文京台', '青葉', '書林'], desc: '大学が集まる。単身向け需要が強く入れ替わりも多い', pop: 180_000, popGrowth: 0.0, land: 82, yieldRel: 0.06,
    demand: { res: 1.12, office: 0.5, retail: 0.9, tourism: 0.6, logi: 0.3, it: 0.6 }, safety: 76, transit: 74, growth: 0, redev: 15, supply: 1.1,
    typeW: { oneroom: 2.6, apartment: 2.0, mansion: 0.6, house: 0.4, luxury: 0.1, office: 0.2, warehouse: 0, tower: 0, dc: 0.1, hotel: 0.2 }, convArea: 'student',
    map: { path: 'M400 30 L560 25 L590 110 L520 185 L400 200 L400 110 Z', lx: 488, ly: 105 } },
  { id: 'office', name: 'オフィス街', places: ['大手橋', '兜台', '錦通', '港北'], desc: '大企業の本社が並ぶビジネス街', pop: 90_000, popGrowth: 0.2, land: 190, yieldRel: -0.1,
    demand: { res: 0.95, office: 1.25, retail: 1.0, tourism: 0.8, logi: 0.3, it: 1.0 }, safety: 82, transit: 95, growth: 0.5, redev: 30, supply: 1.05,
    typeW: { office: 3, tower: 2.5, commercial: 1.0, oneroom: 0.8, hotel: 0.8, house: 0, apartment: 0.1, warehouse: 0, luxury: 0.4 }, convArea: 'office',
    map: { path: 'M565 250 L690 230 L720 320 L650 390 L540 330 Z', lx: 625, ly: 305 } },
  { id: 'tourist', name: '観光都市', places: ['古湊', '鐘ヶ浜', '城下', '湯ノ里'], desc: '旧市街と港の観光地。季節と観光ブームで需要が大きく動く', pop: 130_000, popGrowth: -0.1, land: 112, yieldRel: 0.05,
    demand: { res: 0.85, office: 0.6, retail: 1.15, tourism: 1.45, logi: 0.4, it: 0.3 }, safety: 78, transit: 72, growth: 0.2, redev: 20, supply: 1.0,
    typeW: { hotel: 3, commercial: 1.6, mall: 1.0, house: 0.6, mansion: 0.6, oneroom: 0.6, office: 0.3, dc: 0, warehouse: 0.2 }, convArea: 'tourist',
    map: { path: 'M690 230 L820 220 L860 330 L800 420 L720 320 Z', lx: 777, ly: 300 } },
  { id: 'industrial', name: '工業地帯', places: ['臨海', '鉄浜', '築港', '工栄'], desc: '湾岸の工場・物流拠点。住宅需要は弱め', pop: 110_000, popGrowth: -0.2, land: 56, yieldRel: 0.18,
    demand: { res: 0.82, office: 0.55, retail: 0.7, tourism: 0.3, logi: 1.35, it: 1.0 }, safety: 66, transit: 55, growth: 0.2, redev: 15, supply: 1.0,
    typeW: { warehouse: 3.5, dc: 1.6, apartment: 1.2, oneroom: 0.6, house: 0.5, luxury: 0, hotel: 0.2, tower: 0, office: 0.3 }, convArea: 'industrial',
    map: { path: 'M430 345 L540 330 L650 390 L640 480 L470 500 L420 420 Z', lx: 530, ly: 418 } },
  { id: 'redev', name: '再開発地域', places: ['新港', '汐留台', '未来町', '旭ヶ原'], desc: '大規模再開発が進む旧操車場跡地。将来性に期待', pop: 140_000, popGrowth: 0.9, land: 96, yieldRel: 0.05,
    demand: { res: 0.95, office: 0.95, retail: 1.0, tourism: 0.8, logi: 0.6, it: 0.9 }, safety: 70, transit: 70, growth: 1.2, redev: 72, supply: 1.15,
    typeW: { mansion: 1.2, tower: 1.0, commercial: 1.2, office: 1.2, mall: 1.4, apartment: 0.8 }, convArea: 'station',
    map: { path: 'M290 270 L385 280 L430 345 L420 420 L320 440 L270 360 Z', lx: 350, ly: 355 } },
  { id: 'regional', name: '地方都市', places: ['山辺', '北見野', '川瀬', '杉ノ森'], desc: '人口減少が進む地方の中核市。利回りは高いが空室リスク大', pop: 240_000, popGrowth: -0.8, land: 45, yieldRel: 0.35,
    demand: { res: 0.78, office: 0.6, retail: 0.75, tourism: 0.7, logi: 0.7, it: 0.4 }, safety: 84, transit: 40, growth: -0.6, redev: 8, supply: 1.05,
    typeW: { house: 2.0, apartment: 2.0, mansion: 1.2, oneroom: 1.0, commercial: 0.8, hotel: 0.6, luxury: 0.1, tower: 0, dc: 0.2, office: 0.4 }, convArea: 'suburb',
    map: { path: 'M20 330 L110 300 L170 380 L160 500 L40 520 L10 420 Z', lx: 88, ly: 420 } },
  { id: 'suburb', name: '郊外', places: ['桜ヶ丘', '向陽台', '柏原', '鷹の台'], desc: '車社会のベッドタウン。大型商業・物流も多い', pop: 380_000, popGrowth: 0.2, land: 62, yieldRel: 0.18,
    demand: { res: 0.9, office: 0.5, retail: 1.0, tourism: 0.4, logi: 1.1, it: 0.6 }, safety: 86, transit: 50, growth: 0.1, redev: 12, supply: 1.05,
    typeW: { house: 2.2, apartment: 1.6, mall: 1.8, warehouse: 1.6, mansion: 1.0, oneroom: 0.6, office: 0.2, tower: 0, luxury: 0.2 }, convArea: 'suburb',
    map: { path: 'M170 380 L270 360 L320 440 L300 530 L160 540 L160 500 Z', lx: 235, ly: 455 } },
  { id: 'sez', name: '新興経済特区', places: ['蒼浜テック', '未来島', 'ソラ港', '新都心東'], desc: '規制緩和で IT・AI企業が集まる埋立地', pop: 70_000, popGrowth: 2.0, land: 118, yieldRel: 0.05,
    demand: { res: 0.95, office: 1.05, retail: 0.9, tourism: 0.7, logi: 0.8, it: 1.5 }, safety: 80, transit: 66, growth: 2.0, redev: 55, supply: 1.2,
    typeW: { dc: 3, office: 1.6, tower: 1.2, oneroom: 1.0, mansion: 0.8, warehouse: 1.2, house: 0.2 }, convArea: 'office',
    map: { path: 'M650 390 L800 420 L840 510 L700 540 L640 480 Z', lx: 735, ly: 470 } },
];
export const REGION_MAP = Object.fromEntries(REGIONS.map((r) => [r.id, r])) as Record<RegionId, RegionDef>;

/** コンビニの立地 → 不動産の地域（客数・物流費の連動用） */
export const CONV_AREA_REGION: Record<AreaId, RegionId> = {
  residential: 'residential', office: 'office', student: 'student', station: 'center', tourist: 'tourist',
  industrial: 'industrial', suburb: 'suburb', upscale: 'upscale', nightlife: 'subcenter',
  downtown: 'center', regional: 'suburb', highway: 'industrial',
};

// ===== リフォーム =====
export type RenoId =
  | 'interior' | 'exterior' | 'water' | 'furniture' | 'net' | 'security'
  | 'delivery' | 'smart' | 'solar' | 'eco' | 'premium' | 'quake';

export interface RenoDef {
  id: RenoId;
  name: string;
  desc: string;
  /** 費用＝評価額×rate＋ユニット数×perUnit×（1ユニットの面積/25㎡）^0.7 */
  rate: number;
  perUnit: number;
  days: number;       // 工期
  share: number;      // 工事中に使えないユニットの割合
  rent: number;       // 家賃相場 +x
  fill: number;       // 入居の決まりやすさ ×(1+x)
  out: number;        // 退去率 ×(1+x)
  cond: number;       // 状態の回復
  opex: number;       // その他経費 ×(1+x)
  repair: number;     // 修繕費 ×(1+x)
  value: number;      // 評価額 +x
  only?: TypeId[];    // 対象タイプ（未指定は全タイプ）
  not?: TypeId[];
}

export const RENOS: RenoDef[] = [
  { id: 'interior', name: '内装リフォーム', desc: 'クロス・床・照明を一新して印象を良くする', rate: 0.012, perUnit: 280_000, days: 14, share: 0.35, rent: 0.04, fill: 0.15, out: -0.05, cond: 15, opex: 0, repair: 0, value: 0.02 },
  { id: 'exterior', name: '外装修繕', desc: '外壁・屋上防水を修繕。劣化を大きく回復', rate: 0.02, perUnit: 120_000, days: 24, share: 0.1, rent: 0.01, fill: 0.05, out: -0.04, cond: 30, opex: 0, repair: -0.12, value: 0.03 },
  { id: 'water', name: '水回り改修', desc: 'キッチン・浴室・トイレを最新設備に', rate: 0.008, perUnit: 350_000, days: 16, share: 0.4, rent: 0.03, fill: 0.12, out: -0.08, cond: 12, opex: 0, repair: -0.05, value: 0.02, not: ['warehouse', 'dc'] },
  { id: 'furniture', name: '家具設置', desc: '家具・家電付きにして単身・短期需要を取り込む', rate: 0.002, perUnit: 180_000, days: 4, share: 0, rent: 0.06, fill: 0.1, out: 0.06, cond: 0, opex: 0.02, repair: 0, value: 0.005, only: ['oneroom', 'mansion', 'apartment', 'luxury', 'hotel', 'house'] },
  { id: 'net', name: '高速インターネット', desc: '光回線・全戸Wi-Fi。テレワーク需要に対応', rate: 0.001, perUnit: 45_000, days: 3, share: 0, rent: 0.02, fill: 0.12, out: -0.04, cond: 0, opex: 0.01, repair: 0, value: 0.008, not: ['warehouse'] },
  { id: 'security', name: '防犯設備', desc: 'オートロック・防犯カメラ。女性・ファミリーに人気', rate: 0.002, perUnit: 60_000, days: 5, share: 0, rent: 0.01, fill: 0.08, out: -0.08, cond: 0, opex: 0.005, repair: 0, value: 0.01 },
  { id: 'delivery', name: '宅配ボックス', desc: '不在時も荷物を受け取れる。満足度が上がる', rate: 0.0005, perUnit: 35_000, days: 2, share: 0, rent: 0.005, fill: 0.06, out: -0.05, cond: 0, opex: 0, repair: 0, value: 0.004, only: ['oneroom', 'mansion', 'apartment', 'luxury', 'house'] },
  { id: 'smart', name: 'スマートホーム設備', desc: 'スマートロック・遠隔操作家電。先進的な物件に', rate: 0.003, perUnit: 150_000, days: 6, share: 0.1, rent: 0.05, fill: 0.06, out: -0.03, cond: 0, opex: 0.005, repair: 0, value: 0.02, not: ['warehouse', 'dc', 'mall'] },
  { id: 'solar', name: '太陽光発電', desc: '屋上の発電で共用部・施設の電気代を削減', rate: 0.012, perUnit: 20_000, days: 10, share: 0, rent: 0, fill: 0.02, out: 0, cond: 0, opex: -0.25, repair: 0.02, value: 0.015, not: ['oneroom', 'mansion', 'luxury'] },
  { id: 'eco', name: '省エネ設備', desc: 'LED・高効率空調・断熱。光熱費と環境評価を改善', rate: 0.008, perUnit: 60_000, days: 12, share: 0.15, rent: 0.01, fill: 0.04, out: -0.02, cond: 5, opex: -0.15, repair: 0, value: 0.02 },
  { id: 'premium', name: '高級化改装', desc: '素材・共用部を高級仕様に。家賃は大きく上がるが客層が絞られる', rate: 0.04, perUnit: 900_000, days: 40, share: 0.6, rent: 0.16, fill: -0.06, out: 0.02, cond: 20, opex: 0.04, repair: 0.05, value: 0.08, not: ['warehouse', 'dc'] },
  { id: 'quake', name: '耐震補強', desc: '耐震性能を高める。災害時の被害と保険料が減り、評価額が上がる', rate: 0.025, perUnit: 60_000, days: 30, share: 0.15, rent: 0.01, fill: 0.04, out: -0.04, cond: 8, opex: -0.04, repair: -0.04, value: 0.05 },
];
export const RENO_MAP = Object.fromEntries(RENOS.map((r) => [r.id, r])) as Record<RenoId, RenoDef>;

// ===== 銀行 =====
export type BankId = 'mirai' | 'wangan' | 'himawari';
export interface BankDef {
  id: BankId;
  name: string;
  desc: string;
  fixedSpread: number;   // 固定金利＝政策金利＋これ＋期間プレミアム
  varSpread: number;     // 変動金利＝政策金利＋これ
  minDown: number;       // 最低頭金比率（信用スコアで変動）
  haircut: number;       // 担保評価（評価額×これ）
  maxDsr: number;        // 返済比率の上限
  maxYears: number;
  minScore: number;
  maxLoan: number;
}
export const BANKS: BankDef[] = [
  { id: 'mirai', name: 'みらい中央銀行', desc: '大手都市銀行。金利は低いが審査が厳しい', fixedSpread: 1.2, varSpread: 0.55, minDown: 0.2, haircut: 0.8, maxDsr: 0.75, maxYears: 35, minScore: 650, maxLoan: 100_000_000_000 },
  { id: 'wangan', name: '湾岸信託銀行', desc: '不動産融資に積極的な信託銀行', fixedSpread: 1.5, varSpread: 0.85, minDown: 0.15, haircut: 0.75, maxDsr: 0.85, maxYears: 30, minScore: 580, maxLoan: 30_000_000_000 },
  { id: 'himawari', name: 'ひまわり信用金庫', desc: '地域密着の信用金庫。頭金が少なくても相談に乗る', fixedSpread: 2.1, varSpread: 1.4, minDown: 0.1, haircut: 0.7, maxDsr: 0.95, maxYears: 25, minScore: 520, maxLoan: 500_000_000 },
];
export const BANK_MAP = Object.fromEntries(BANKS.map((b) => [b.id, b])) as Record<BankId, BankDef>;

/** 物件名の語尾 */
export const NAME_PARTS: Record<TypeId, { pre: string[]; suf: string[] }> = {
  oneroom: { pre: ['メゾン', 'ルミエール', 'コージー', 'プレール'], suf: ['{p}', '{p}ステーション', '{p}弐番館'] },
  mansion: { pre: ['パークハウス', 'ライオンズ', 'ザ・', 'グリーン'], suf: ['{p}', '{p}コート', '{p}ヒルズ'] },
  house: { pre: [''], suf: ['{p}の家', '{p}三丁目戸建', '{p}邸'] },
  apartment: { pre: ['コーポ', 'ハイツ', 'エスポワール', 'サニー'], suf: ['{p}', '{p}荘', '{p}II'] },
  luxury: { pre: ['ザ・レジデンス', 'グランドメゾン', 'プラウド', 'ブリリア'], suf: ['{p}', '{p}テラス', '{p}タワー'] },
  office: { pre: [''], suf: ['{p}ビル', '{p}第一ビル', '{p}スクエア', '{p}ビジネスセンター'] },
  commercial: { pre: [''], suf: ['{p}プラザ', '{p}ショッパーズ', '{p}サンロード', '{p}ガーデンビル'] },
  warehouse: { pre: [''], suf: ['{p}ロジスティクスセンター', '{p}物流センター', 'ロジパーク{p}'] },
  hotel: { pre: ['ホテル', 'グランホテル', 'ホテルリゾート'], suf: ['{p}', '{p}ベイ', '{p}パレス'] },
  mall: { pre: [''], suf: ['{p}モール', 'ららテラス{p}', '{p}ショッピングパーク'] },
  dc: { pre: [''], suf: ['{p}データセンター', '{p}DCキャンパス', 'クラウドベース{p}'] },
  tower: { pre: [''], suf: ['{p}タワー', '{p}スカイタワー', '{p}ミッドタウン'] },
};
