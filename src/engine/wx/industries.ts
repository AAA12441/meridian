// 産業・資源・貿易品目のマスターデータと、サプライチェーン（産業間の供給関係）
import type { SectorId } from '../types';
import type { CommodityId, IndStage, IndustryId, TradeCat } from './types';

export interface IndustryDef {
  id: IndustryId;
  name: string;
  /** 株式市場のセクター（既存の値動きモデルのパラメータに使う） */
  sector: SectorId;
  /** 世界の産業規模（兆円・初期） */
  size: number;
  /** 構造的な需要成長率（年率%・初期） */
  trend: number;
  /** 景気への感応度 */
  cycl: number;
  /** 平常時の営業利益率 */
  margin: number;
  /** 設備が稼働するまでの月数 */
  lead: number;
  /** 初期の産業サイクル */
  stage: IndStage;
  /** 原価に効く資源（売上比） */
  cost?: Partial<Record<CommodityId, number>>;
  /** 収入が資源価格に連動する（資源を売る側） */
  sells?: Partial<Record<CommodityId, number>>;
  /** 金利感応度（正＝利上げで需要が減る） */
  rate: number;
  /** 説明 */
  desc: string;
}

export const INDUSTRY_DEFS: IndustryDef[] = [
  { id: 'ai', name: 'AI', sector: 'ai', size: 60, trend: 28, cycl: 1.3, margin: 0.18, lead: 4, stage: 'surge', rate: 1.0, desc: '生成AI・推論サービス。巨額の計算資源を必要とする。' },
  { id: 'chipdesign', name: '半導体設計', sector: 'semi', size: 90, trend: 14, cycl: 1.4, margin: 0.3, lead: 6, stage: 'growth', rate: 0.7, desc: 'GPU・CPU・通信用チップの設計。製造は外部に委託することが多い。' },
  { id: 'foundry', name: '半導体製造', sector: 'semi', size: 85, trend: 10, cycl: 1.4, margin: 0.32, lead: 24, stage: 'growth', rate: 0.6, cost: { natgas: 0.03, rareearth: 0.02 }, desc: '受託製造。最先端工場は1棟で数兆円かかる。' },
  { id: 'semiequip', name: '半導体製造装置', sector: 'semi', size: 20, trend: 9, cycl: 1.7, margin: 0.27, lead: 12, stage: 'growth', rate: 0.6, desc: '露光・成膜・検査装置。半導体の設備投資に業績が左右される。' },
  { id: 'memory', name: 'メモリ', sector: 'semi', size: 22, trend: 8, cycl: 1.9, margin: 0.18, lead: 18, stage: 'mature', rate: 0.6, desc: 'DRAM・NAND。需給の波が激しく、価格が大きく上下する。' },
  { id: 'datacenter', name: 'データセンター', sector: 'ai', size: 45, trend: 16, cycl: 1.0, margin: 0.2, lead: 18, stage: 'surge', rate: 1.0, cost: { copper: 0.02 }, desc: 'サーバーを収容する施設。電力と冷却、光ファイバーを大量に使う。' },
  { id: 'cloud', name: 'クラウド', sector: 'ai', size: 110, trend: 15, cycl: 0.8, margin: 0.28, lead: 6, stage: 'growth', rate: 0.8, desc: '計算資源とソフトウェアを従量課金で提供する。' },
  { id: 'software', name: 'ソフトウェア', sector: 'ai', size: 140, trend: 9, cycl: 0.7, margin: 0.25, lead: 2, stage: 'mature', rate: 0.9, desc: '業務アプリ・OS・ゲーム基盤など。' },
  { id: 'network', name: 'ネットワーク', sector: 'telecom', size: 55, trend: 7, cycl: 0.9, margin: 0.2, lead: 6, stage: 'mature', rate: 0.5, desc: 'ルーター・スイッチ・通信回線。' },
  { id: 'optical', name: '光通信', sector: 'telecom', size: 12, trend: 13, cycl: 1.1, margin: 0.16, lead: 9, stage: 'growth', rate: 0.6, desc: '光ファイバー・光トランシーバー。データセンター間の大容量通信を担う。' },
  { id: 'cyber', name: 'サイバーセキュリティ', sector: 'cyber', size: 30, trend: 12, cycl: 0.6, margin: 0.17, lead: 2, stage: 'growth', rate: 0.8, desc: '侵入検知・認証・脆弱性管理。' },
  { id: 'robotics', name: 'ロボティクス', sector: 'robotics', size: 15, trend: 11, cycl: 1.3, margin: 0.15, lead: 9, stage: 'growth', rate: 0.8, desc: '産業用ロボット・サービスロボット・人型ロボット。' },
  { id: 'auto', name: '自動車', sector: 'auto', size: 420, trend: 1, cycl: 1.3, margin: 0.07, lead: 18, stage: 'mature', rate: 1.0, cost: { ironore: 0.03, copper: 0.01, crude: 0.01 }, desc: '内燃機関車とハイブリッド車。巨大だが成長は鈍い。' },
  { id: 'ev', name: '電気自動車', sector: 'auto', size: 95, trend: 18, cycl: 1.3, margin: 0.06, lead: 15, stage: 'surge', rate: 1.1, cost: { lithium: 0.06, copper: 0.02, rareearth: 0.01 }, desc: '電池で走る自動車と自動運転技術。' },
  { id: 'space', name: '宇宙開発', sector: 'space', size: 12, trend: 14, cycl: 0.8, margin: 0.05, lead: 18, stage: 'growth', rate: 0.9, desc: 'ロケット・衛星通信・宇宙探査。' },
  { id: 'aero', name: '航空', sector: 'industrial', size: 110, trend: 4, cycl: 1.3, margin: 0.08, lead: 24, stage: 'mature', rate: 0.6, cost: { crude: 0.12 }, desc: '旅客機の製造と航空会社。燃料価格と旅行需要に左右される。' },
  { id: 'defense', name: '防衛・重工業', sector: 'industrial', size: 80, trend: 4, cycl: 0.3, margin: 0.1, lead: 24, stage: 'mature', rate: 0.3, cost: { ironore: 0.02 }, desc: '防衛装備・発電タービン・プラント。' },
  { id: 'power', name: '電力', sector: 'infra', size: 220, trend: 3, cycl: 0.3, margin: 0.1, lead: 36, stage: 'mature', rate: 0.6, cost: { natgas: 0.08, coal: 0.05 }, desc: '発電・送配電。データセンターの増加で需要が伸びる。' },
  { id: 'nuclear', name: '原子力', sector: 'energy', size: 30, trend: 5, cycl: 0.2, margin: 0.14, lead: 48, stage: 'regrowth', rate: 0.5, cost: { uranium: 0.06 }, desc: '原子力発電と燃料サイクル。脱炭素で再評価されている。' },
  { id: 'oilgas', name: '石油・天然ガス', sector: 'energy', size: 380, trend: 0.5, cycl: 0.8, margin: 0.14, lead: 30, stage: 'mature', rate: 0.2, sells: { crude: 0.7, natgas: 0.3 }, desc: '原油・天然ガスの開発・精製・販売。' },
  { id: 'renew', name: '再生可能エネルギー', sector: 'energy', size: 70, trend: 12, cycl: 0.7, margin: 0.1, lead: 12, stage: 'growth', rate: 1.2, cost: { copper: 0.03, lithium: 0.02 }, desc: '太陽光・風力・蓄電池。金利が上がると採算が悪化しやすい。' },
  { id: 'mining', name: '鉱業', sector: 'materials', size: 140, trend: 2, cycl: 1.2, margin: 0.2, lead: 36, stage: 'mature', rate: 0.3, sells: { ironore: 0.35, copper: 0.25, gold: 0.15, lithium: 0.1, coal: 0.1, uranium: 0.05 }, desc: '鉄鉱石・銅・金・リチウムの採掘。' },
  { id: 'agri', name: '農業', sector: 'food', size: 160, trend: 1.5, cycl: 0.3, margin: 0.08, lead: 12, stage: 'mature', rate: 0.2, sells: { wheat: 0.4, rice: 0.3, coffee: 0.3 }, cost: { natgas: 0.03, crude: 0.03 }, desc: '穀物・コーヒー・野菜の生産。天候に左右される。' },
  { id: 'foodmfg', name: '食品', sector: 'food', size: 230, trend: 2, cycl: 0.3, margin: 0.09, lead: 9, stage: 'mature', rate: 0.2, cost: { wheat: 0.06, rice: 0.03, crude: 0.02 }, desc: '加工食品・冷凍食品・即席麺。' },
  { id: 'beverage', name: '飲料', sector: 'food', size: 90, trend: 2.5, cycl: 0.3, margin: 0.14, lead: 9, stage: 'mature', rate: 0.2, cost: { coffee: 0.05 }, desc: '清涼飲料・コーヒー・酒類。' },
  { id: 'pharma', name: '医薬品', sector: 'pharma', size: 200, trend: 5, cycl: 0.2, margin: 0.22, lead: 24, stage: 'mature', rate: 0.3, desc: '新薬・後発薬の開発と販売。' },
  { id: 'biotech', name: 'バイオテクノロジー', sector: 'biotech', size: 40, trend: 12, cycl: 0.6, margin: 0.02, lead: 24, stage: 'growth', rate: 1.2, desc: '遺伝子治療・抗体医薬・再生医療。' },
  { id: 'bank', name: '銀行・金融', sector: 'finance', size: 300, trend: 3, cycl: 1.2, margin: 0.3, lead: 6, stage: 'mature', rate: -0.6, desc: '預金・融資・投資銀行・資産運用。金利と貸倒れに左右される。' },
  { id: 'insurance', name: '保険', sector: 'finance', size: 180, trend: 3, cycl: 0.5, margin: 0.1, lead: 6, stage: 'mature', rate: -0.4, desc: '生命保険・損害保険。災害が多い年は支払いが増える。' },
  { id: 'realestate', name: '不動産', sector: 'realestate', size: 260, trend: 2.5, cycl: 1.2, margin: 0.22, lead: 24, stage: 'mature', rate: 1.4, desc: 'オフィス・住宅・商業施設・物流倉庫の開発と賃貸。' },
  { id: 'construction', name: '建設', sector: 'industrial', size: 300, trend: 2.5, cycl: 1.3, margin: 0.06, lead: 12, stage: 'mature', rate: 1.0, cost: { ironore: 0.05, copper: 0.03, crude: 0.02 }, desc: 'ビル・住宅・インフラ・工場の建設。' },
  { id: 'logistics', name: '物流', sector: 'logistics', size: 150, trend: 3.5, cycl: 0.9, margin: 0.06, lead: 9, stage: 'mature', rate: 0.4, cost: { crude: 0.1 }, desc: '宅配・航空貨物・倉庫。燃料費の影響が大きい。' },
  { id: 'shipping', name: '海運', sector: 'logistics', size: 60, trend: 2.5, cycl: 1.5, margin: 0.12, lead: 30, stage: 'mature', rate: 0.4, cost: { crude: 0.12 }, desc: 'コンテナ船・タンカー・ばら積み船。運賃の上下が激しい。' },
  { id: 'retail', name: '小売', sector: 'consumer', size: 350, trend: 3, cycl: 0.6, margin: 0.04, lead: 6, stage: 'mature', rate: 0.5, desc: 'スーパー・量販店・ネット通販。' },
  { id: 'conv', name: 'コンビニ', sector: 'consumer', size: 45, trend: 2, cycl: 0.4, margin: 0.06, lead: 6, stage: 'mature', rate: 0.3, cost: { wheat: 0.02, rice: 0.02, crude: 0.01 }, desc: '24時間営業の小型店。食品の仕入れ価格と人件費の影響を受ける。' },
  { id: 'restaurant', name: '外食', sector: 'consumer', size: 120, trend: 3, cycl: 0.7, margin: 0.09, lead: 6, stage: 'mature', rate: 0.4, cost: { wheat: 0.03, coffee: 0.01 }, desc: 'ファストフード・カフェ・レストラン。' },
  { id: 'hotel', name: 'ホテル', sector: 'consumer', size: 70, trend: 4, cycl: 1.2, margin: 0.14, lead: 24, stage: 'growth', rate: 0.8, desc: 'ホテル・リゾート。観光需要に連動する。' },
  { id: 'entertainment', name: 'エンターテインメント', sector: 'consumer', size: 90, trend: 5, cycl: 0.7, margin: 0.15, lead: 12, stage: 'growth', rate: 0.7, desc: '映画・ゲーム・テーマパーク・配信。' },
];
export const INDUSTRY_MAP = Object.fromEntries(INDUSTRY_DEFS.map((d) => [d.id, d])) as Record<IndustryId, IndustryDef>;
export const INDUSTRY_IDS = INDUSTRY_DEFS.map((d) => d.id);

/**
 * サプライチェーン：[上流, 下流, 依存度]。
 * 需要は下流から上流へ（AI需要↑→GPU↑→製造↑→装置↑）、供給不足・コストは上流から下流へ伝わる。
 */
export const LINKS: [IndustryId, IndustryId, number][] = [
  // AI
  ['semiequip', 'foundry', 0.8], ['foundry', 'chipdesign', 0.7], ['foundry', 'memory', 0.3], ['chipdesign', 'datacenter', 0.6],
  ['memory', 'datacenter', 0.4], ['optical', 'datacenter', 0.35], ['network', 'datacenter', 0.35], ['power', 'datacenter', 0.4],
  ['construction', 'datacenter', 0.25], ['datacenter', 'cloud', 0.7], ['cloud', 'ai', 0.6], ['datacenter', 'ai', 0.4],
  ['cloud', 'software', 0.5], ['software', 'cyber', 0.3], ['cloud', 'cyber', 0.3], ['nuclear', 'power', 0.35], ['renew', 'power', 0.3], ['oilgas', 'power', 0.3],
  // 自動車
  ['mining', 'ev', 0.4], ['mining', 'auto', 0.25], ['chipdesign', 'ev', 0.35], ['chipdesign', 'auto', 0.25], ['memory', 'auto', 0.15], ['robotics', 'auto', 0.2], ['robotics', 'ev', 0.2],
  // コンビニ・小売
  ['agri', 'foodmfg', 0.6], ['agri', 'beverage', 0.3], ['foodmfg', 'conv', 0.5], ['foodmfg', 'retail', 0.35], ['foodmfg', 'restaurant', 0.4],
  ['beverage', 'conv', 0.3], ['logistics', 'conv', 0.35], ['logistics', 'retail', 0.35],
  // 不動産・建設
  ['mining', 'construction', 0.4], ['construction', 'realestate', 0.5], ['bank', 'realestate', 0.35],
  // その他
  ['oilgas', 'shipping', 0.3], ['oilgas', 'aero', 0.3], ['oilgas', 'logistics', 0.3], ['shipping', 'logistics', 0.2],
  ['biotech', 'pharma', 0.35], ['chipdesign', 'robotics', 0.3], ['defense', 'space', 0.3], ['aero', 'hotel', 0.25], ['hotel', 'entertainment', 0.15],
];

export interface CommodityDef {
  id: CommodityId;
  name: string;
  unit: string;
  /** 初期価格（アルム建て） */
  p0: number;
  /** 日次ボラティリティ */
  vol: number;
  /** 需要の景気感応度 */
  gdp: number;
  /** 需要を生む産業（重み） */
  inds?: Partial<Record<IndustryId, number>>;
  /** 価格が上がったときの需要の減り方 */
  elast: number;
  /** 供給の立ち上がりの遅さ（日） */
  lag: number;
}

export const COMMODITY_DEFS: CommodityDef[] = [
  { id: 'gold', name: '金', unit: 'オンス', p0: 2_350, vol: 0.009, gdp: -0.2, elast: 0.2, lag: 600 },
  { id: 'silver', name: '銀', unit: 'オンス', p0: 28, vol: 0.016, gdp: 0.4, inds: { renew: 0.3, chipdesign: 0.1 }, elast: 0.3, lag: 400 },
  { id: 'copper', name: '銅', unit: 'トン', p0: 9_400, vol: 0.013, gdp: 1.0, inds: { datacenter: 0.2, ev: 0.2, construction: 0.3, renew: 0.15, power: 0.15 }, elast: 0.3, lag: 700 },
  { id: 'crude', name: '原油', unit: 'バレル', p0: 80, vol: 0.018, gdp: 0.8, inds: { logistics: 0.25, aero: 0.15, shipping: 0.15, auto: 0.2 }, elast: 0.25, lag: 300 },
  { id: 'natgas', name: '天然ガス', unit: '百万BTU', p0: 2.8, vol: 0.028, gdp: 0.6, inds: { power: 0.5, foundry: 0.1 }, elast: 0.4, lag: 250 },
  { id: 'uranium', name: 'ウラン', unit: 'ポンド', p0: 85, vol: 0.017, gdp: 0.1, inds: { nuclear: 1 }, elast: 0.1, lag: 900 },
  { id: 'lithium', name: 'リチウム', unit: 'トン', p0: 14_000, vol: 0.022, gdp: 0.3, inds: { ev: 0.7, renew: 0.3 }, elast: 0.3, lag: 500 },
  { id: 'ironore', name: '鉄鉱石', unit: 'トン', p0: 110, vol: 0.016, gdp: 1.1, inds: { construction: 0.5, auto: 0.3, defense: 0.1 }, elast: 0.3, lag: 500 },
  { id: 'wheat', name: '小麦', unit: 'ブッシェル', p0: 6.0, vol: 0.016, gdp: 0.2, inds: { foodmfg: 0.6, restaurant: 0.2 }, elast: 0.15, lag: 240 },
  { id: 'coffee', name: 'コーヒー', unit: 'ポンド', p0: 2.2, vol: 0.02, gdp: 0.3, inds: { beverage: 0.6, restaurant: 0.3 }, elast: 0.25, lag: 360 },
  { id: 'rice', name: '米', unit: '100ポンド', p0: 17, vol: 0.011, gdp: 0.1, inds: { foodmfg: 0.4, conv: 0.2 }, elast: 0.1, lag: 240 },
  { id: 'coal', name: '石炭', unit: 'トン', p0: 130, vol: 0.017, gdp: 0.7, inds: { power: 0.6 }, elast: 0.3, lag: 300 },
  { id: 'rareearth', name: 'レアアース', unit: 'kg', p0: 60, vol: 0.018, gdp: 0.4, inds: { ev: 0.4, chipdesign: 0.2, defense: 0.2, renew: 0.2 }, elast: 0.15, lag: 700 },
];
export const COMMODITY_MAP = Object.fromEntries(COMMODITY_DEFS.map((d) => [d.id, d])) as Record<CommodityId, CommodityDef>;

export const TRADE_CATS: { id: TradeCat; name: string; comm?: CommodityId; ind?: IndustryId }[] = [
  { id: 'crude', name: '原油', comm: 'crude' }, { id: 'natgas', name: '天然ガス', comm: 'natgas' }, { id: 'coal', name: '石炭', comm: 'coal' },
  { id: 'uranium', name: 'ウラン', comm: 'uranium' }, { id: 'ironore', name: '鉄鉱石', comm: 'ironore' }, { id: 'copper', name: '銅', comm: 'copper' },
  { id: 'gold', name: '金', comm: 'gold' }, { id: 'lithium', name: 'リチウム', comm: 'lithium' }, { id: 'rareearth', name: 'レアアース', comm: 'rareearth' },
  { id: 'wheat', name: '小麦', comm: 'wheat' }, { id: 'rice', name: '米', comm: 'rice' }, { id: 'coffee', name: 'コーヒー', comm: 'coffee' }, { id: 'food', name: '食品', ind: 'foodmfg' },
  { id: 'semis', name: '半導体', ind: 'foundry' }, { id: 'electronics', name: '電子機器', ind: 'chipdesign' }, { id: 'autos', name: '自動車', ind: 'auto' },
  { id: 'machinery', name: '産業機械', ind: 'robotics' }, { id: 'pharma', name: '医薬品', ind: 'pharma' },
];

export const STAGE_NAME: Record<IndStage, string> = { birth: '誕生期', growth: '成長期', surge: '急成長期', mature: '成熟期', glut: '過剰供給', decline: '衰退期', regrowth: '再成長期' };
