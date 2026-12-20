// 起業できる業種（v14）。数値は日本の業界平均などを参考にした「ゲーム独自の設定値」で、現実の統計値そのものではない。
// 1行足せば業種が増える（id は変えない。セーブに保存される）。
import { CONV_ENABLED } from '../features';
import type { CountryId, IndustryId as WxInd } from '../wx/types';
import type { SectorId } from '../types';
import type { FirmGroup, FirmIndId } from './types';

export interface FirmIndDef {
  id: FirmIndId;
  name: string;
  group: FirmGroup;
  desc: string;
  /** 拠点の呼び方（店舗・工場・開発チームなど） */
  unit: string;
  /** 拠点1つの建設・立ち上げ費用（円） */
  unitCost: number;
  /** 拠点1つが立ち上がった後の年間売上（円・基準の景気・物価のとき） */
  unitRev: number;
  /** 売上総利益率 */
  gm: number;
  /** 拠点1つの年間の固定費（賃料・光熱費・保守・ライセンス） */
  fixed: number;
  /** 拠点1つに必要な従業員数・1人あたりの年間人件費（円） */
  staff: number; wage: number;
  /** 立ち上がりの日数（売上が満額になるまで） */
  ramp: number;
  /** 顧客が積み上がる型（ソフトウェア・サービス）：拠点1つの売上が年々伸び、上限は unitRev×base */
  base?: number;
  /** 標準的な研究開発費・広告宣伝費（売上比） */
  rd: number; ad: number;
  /** 景気への感応度（0＝不況に強い、2＝景気に大きく左右される） */
  beta: number;
  /** 金利への感応度（借入の多い業種・金利で需要が変わる業種） */
  rate: number;
  /** 輸出・海外売上の比率（円安で売上が増える） */
  exp: number;
  /** 燃料費の比率（原油価格が上がると原価が増える） */
  oil: number;
  /** 世界経済の産業（需要の伸び・業界の局面）と、株式市場のセクター */
  wx: WxInd; sector: SectorId;
  /** 国内の市場規模（年間・円）と、1社で取れるシェアの上限の目安 */
  market: number; shareCap: number;
  /** 業界の長期の成長率（年率） */
  growth: number;
  /** 参入障壁 1〜5（高いほど競合が入りにくく、利益率が下がりにくい） */
  barrier: number;
  /** 設立に必要な最低資本金（円） */
  minCap: number;
  /** 許認可：準備日数・費用・必要な条件 */
  license?: { name: string; days: number; cost: number; minCap: number; netWorth: number };
  /** 売掛金・在庫の日数（運転資本。成長が速いと資金が足りなくなる原因） */
  arDays: number; invDays: number;
  /** 設備の耐用年数（年） */
  life: number;
  /** 業績のばらつき（大きいほどヒット・失敗の振れ幅が大きい） */
  vol: number;
}

const 億 = 1e8, 万 = 1e4, 兆 = 1e12;

export const FIRM_INDS: FirmIndDef[] = [
  // ===== 小売・サービス =====
  { id: 'conv', name: 'コンビニ', group: 'service', desc: CONV_ENABLED ? '既存のコンビニ経営（店舗ビュー）をそのまま会社の事業として運営する' : 'コンビニのチェーンを出店して運営する（ほかの業種と同じく店舗数で売上が決まる）', unit: '店舗', unitCost: 2000 * 万, unitRev: 1.5 * 億, gm: 0.286, fixed: 0.12 * 億, staff: 8, wage: 260 * 万, ramp: 30, rd: 0, ad: 0.004, beta: 0.4, rate: 0.3, exp: 0, oil: 0.03, wx: 'conv', sector: 'consumer', market: 12 * 兆, shareCap: 0.3, growth: 0.02, barrier: 2, minCap: 100 * 万, arDays: 1, invDays: 8, life: 10, vol: 0.06 },
  { id: 'super', name: 'スーパーマーケット', group: 'service', desc: '食品・日用品を販売する大型店舗。客数は多いが利益率は薄い', unit: '店舗', unitCost: 5 * 億, unitRev: 14 * 億, gm: 0.227, fixed: 1.1 * 億, staff: 40, wage: 300 * 万, ramp: 60, rd: 0, ad: 0.01, beta: 0.2, rate: 0.3, exp: 0, oil: 0.03, wx: 'retail', sector: 'consumer', market: 15 * 兆, shareCap: 0.15, growth: 0.015, barrier: 2, minCap: 1000 * 万, arDays: 2, invDays: 12, life: 20, vol: 0.05 },
  { id: 'drug', name: 'ドラッグストア', group: 'service', desc: '医薬品と日用品・食品を扱う。調剤の併設で利益率が上がる', unit: '店舗', unitCost: 1.2 * 億, unitRev: 4.5 * 億, gm: 0.246, fixed: 0.33 * 億, staff: 12, wage: 330 * 万, ramp: 60, rd: 0, ad: 0.012, beta: 0.15, rate: 0.3, exp: 0, oil: 0.02, wx: 'retail', sector: 'consumer', market: 9 * 兆, shareCap: 0.2, growth: 0.04, barrier: 2, minCap: 500 * 万, license: { name: '医薬品販売業の許可', days: 30, cost: 300 * 万, minCap: 500 * 万, netWorth: 0 }, arDays: 3, invDays: 30, life: 15, vol: 0.05 },
  { id: 'ec', name: 'ネットショップ', group: 'service', desc: '通販サイトを運営する。広告費と物流費の管理が利益を決める', unit: '商品ライン', unitCost: 3000 * 万, unitRev: 2 * 億, gm: 0.231, fixed: 0.22 * 億, staff: 4, wage: 420 * 万, ramp: 120, base: 2.5, rd: 0.01, ad: 0.08, beta: 0.6, rate: 0.4, exp: 0.05, oil: 0.05, wx: 'retail', sector: 'consumer', market: 15 * 兆, shareCap: 0.1, growth: 0.08, barrier: 1, minCap: 10 * 万, arDays: 10, invDays: 35, life: 5, vol: 0.12 },
  { id: 'restaurant', name: '飲食店', group: 'service', desc: 'レストラン・カフェ・居酒屋。人件費と食材費の比率が高い', unit: '店舗', unitCost: 3000 * 万, unitRev: 0.9 * 億, gm: 0.689, fixed: 0.2 * 億, staff: 12, wage: 270 * 万, ramp: 45, rd: 0, ad: 0.015, beta: 0.8, rate: 0.4, exp: 0, oil: 0.03, wx: 'restaurant', sector: 'consumer', market: 25 * 兆, shareCap: 0.04, growth: 0.02, barrier: 1, minCap: 50 * 万, license: { name: '飲食店営業許可', days: 14, cost: 30 * 万, minCap: 0, netWorth: 0 }, arDays: 1, invDays: 4, life: 8, vol: 0.12 },
  { id: 'hotel', name: 'ホテル', group: 'service', desc: '客室の稼働率と単価で売上が決まる。観光と景気の影響が大きい', unit: '施設', unitCost: 25 * 億, unitRev: 7 * 億, gm: 0.778, fixed: 2.2 * 億, staff: 35, wage: 330 * 万, ramp: 90, rd: 0, ad: 0.03, beta: 1.2, rate: 0.9, exp: 0.25, oil: 0.02, wx: 'hotel', sector: 'consumer', market: 5 * 兆, shareCap: 0.12, growth: 0.04, barrier: 3, minCap: 1000 * 万, license: { name: '旅館業の許可', days: 45, cost: 200 * 万, minCap: 0, netWorth: 0 }, arDays: 5, invDays: 1, life: 30, vol: 0.1 },
  { id: 'gym', name: 'フィットネスジム', group: 'service', desc: '月会費で稼ぐ。会員が積み上がれば安定するが、立地と競合で差がつく', unit: '店舗', unitCost: 1.5 * 億, unitRev: 1.6 * 億, gm: 0.615, fixed: 0.55 * 億, staff: 10, wage: 300 * 万, ramp: 180, base: 1.4, rd: 0, ad: 0.05, beta: 0.7, rate: 0.5, exp: 0, oil: 0.01, wx: 'entertainment', sector: 'consumer', market: 0.6 * 兆, shareCap: 0.2, growth: 0.04, barrier: 2, minCap: 100 * 万, arDays: 2, invDays: 0, life: 12, vol: 0.08 },
  { id: 'laundry', name: 'コインランドリー', group: 'service', desc: '無人で運営できる。初期投資の回収に数年かかるが、人件費はほぼかからない', unit: '店舗', unitCost: 2500 * 万, unitRev: 0.12 * 億, gm: 0.710, fixed: 0.045 * 億, staff: 0.3, wage: 250 * 万, ramp: 120, base: 1.3, rd: 0, ad: 0.02, beta: 0.1, rate: 0.6, exp: 0, oil: 0.05, wx: 'retail', sector: 'consumer', market: 0.12 * 兆, shareCap: 0.25, growth: 0.02, barrier: 1, minCap: 10 * 万, arDays: 0, invDays: 0, life: 12, vol: 0.05 },
  { id: 'parking', name: '駐車場経営', group: 'service', desc: '土地を借りて駐車場にする。利益率は高いが1拠点の売上は小さい', unit: '駐車場', unitCost: 1200 * 万, unitRev: 0.09 * 億, gm: 0.797, fixed: 0.042 * 億, staff: 0.05, wage: 300 * 万, ramp: 60, rd: 0, ad: 0.005, beta: 0.3, rate: 0.5, exp: 0, oil: 0, wx: 'realestate', sector: 'realestate', market: 1 * 兆, shareCap: 0.2, growth: 0.01, barrier: 1, minCap: 10 * 万, arDays: 0, invDays: 0, life: 15, vol: 0.04 },
  { id: 'care', name: '介護サービス', group: 'service', desc: '高齢化で需要は伸びるが、人手不足と報酬の改定に左右される', unit: '事業所', unitCost: 1.5 * 億, unitRev: 2.2 * 億, gm: 0.873, fixed: 0.3 * 億, staff: 40, wage: 360 * 万, ramp: 120, rd: 0, ad: 0.005, beta: 0, rate: 0.3, exp: 0, oil: 0.01, wx: 'pharma', sector: 'consumer', market: 11 * 兆, shareCap: 0.08, growth: 0.04, barrier: 2, minCap: 300 * 万, license: { name: '介護事業者の指定', days: 60, cost: 100 * 万, minCap: 300 * 万, netWorth: 0 }, arDays: 50, invDays: 0, life: 25, vol: 0.04 },
  { id: 'school', name: '学習塾・教育', group: 'service', desc: '少子化の中でも1人あたりの教育費は伸びている。講師の質と評判が重要', unit: '教室', unitCost: 3500 * 万, unitRev: 0.8 * 億, gm: 0.833, fixed: 0.16 * 億, staff: 12, wage: 380 * 万, ramp: 240, base: 1.2, rd: 0.01, ad: 0.06, beta: 0.2, rate: 0.2, exp: 0, oil: 0, wx: 'entertainment', sector: 'consumer', market: 1 * 兆, shareCap: 0.12, growth: 0.01, barrier: 2, minCap: 100 * 万, arDays: 5, invDays: 0, life: 10, vol: 0.06 },

  // ===== IT・テクノロジー =====
  { id: 'sier', name: 'ITシステム開発', group: 'tech', desc: '企業のシステムを受託開発する。人の数と単価がほぼ売上を決める', unit: '開発部門', unitCost: 4000 * 万, unitRev: 3 * 億, gm: 0.740, fixed: 0.25 * 億, staff: 25, wage: 650 * 万, ramp: 60, rd: 0.01, ad: 0.005, beta: 0.7, rate: 0.3, exp: 0.03, oil: 0, wx: 'software', sector: 'ai', market: 15 * 兆, shareCap: 0.06, growth: 0.04, barrier: 2, minCap: 100 * 万, arDays: 60, invDays: 10, life: 5, vol: 0.06 },
  { id: 'ai', name: 'AI開発', group: 'tech', desc: '生成AI・画像認識などを開発する。研究開発に資金がかかるが当たれば大きい', unit: '開発チーム', unitCost: 5 * 億, unitRev: 3 * 億, gm: 0.735, fixed: 0.9 * 億, staff: 15, wage: 1100 * 万, ramp: 360, base: 4, rd: 0.25, ad: 0.03, beta: 1.2, rate: 1.0, exp: 0.25, oil: 0, wx: 'ai', sector: 'ai', market: 2 * 兆, shareCap: 0.2, growth: 0.25, barrier: 4, minCap: 100 * 万, arDays: 45, invDays: 0, life: 4, vol: 0.3 },
  { id: 'game', name: 'ゲーム開発', group: 'tech', desc: 'ヒット作が出れば大きく稼げるが、外れると開発費が回収できない', unit: '開発ライン', unitCost: 1.5 * 億, unitRev: 4.364 * 億, gm: 0.950, fixed: 0.4 * 億, staff: 25, wage: 650 * 万, ramp: 240, rd: 0.15, ad: 0.1, beta: 0.4, rate: 0.4, exp: 0.3, oil: 0, wx: 'entertainment', sector: 'ai', market: 2 * 兆, shareCap: 0.15, growth: 0.06, barrier: 2, minCap: 100 * 万, arDays: 40, invDays: 0, life: 4, vol: 0.4 },
  { id: 'saas', name: 'SaaS事業', group: 'tech', desc: '月額課金のソフトウェア。顧客が積み上がるまで赤字が続くが、利益率は高い', unit: '製品', unitCost: 3 * 億, unitRev: 1.5 * 億, gm: 0.791, fixed: 0.5 * 億, staff: 12, wage: 800 * 万, ramp: 240, base: 5, rd: 0.18, ad: 0.15, beta: 0.7, rate: 1.0, exp: 0.08, oil: 0, wx: 'cloud', sector: 'ai', market: 1.5 * 兆, shareCap: 0.2, growth: 0.15, barrier: 3, minCap: 100 * 万, arDays: 20, invDays: 0, life: 5, vol: 0.15 },
  { id: 'security', name: 'サイバーセキュリティ', group: 'tech', desc: '監視・診断・保険を提供する。攻撃が増えるほど需要が伸びる', unit: '監視センター', unitCost: 3 * 億, unitRev: 4 * 億, gm: 0.675, fixed: 0.6 * 億, staff: 22, wage: 900 * 万, ramp: 180, base: 2, rd: 0.12, ad: 0.04, beta: 0.4, rate: 0.6, exp: 0.05, oil: 0, wx: 'cyber', sector: 'cyber', market: 1 * 兆, shareCap: 0.2, growth: 0.12, barrier: 3, minCap: 100 * 万, arDays: 40, invDays: 0, life: 5, vol: 0.1 },
  { id: 'telecom', name: '通信事業', group: 'tech', desc: '回線と基地局で月額料金を得る。設備投資は大きいが解約が少なく安定', unit: '通信網の地域', unitCost: 120 * 億, unitRev: 60 * 億, gm: 0.547, fixed: 12 * 億, staff: 120, wage: 700 * 万, ramp: 240, base: 1.6, rd: 0.03, ad: 0.03, beta: 0.2, rate: 0.7, exp: 0, oil: 0.02, wx: 'network', sector: 'telecom', market: 15 * 兆, shareCap: 0.35, growth: 0.02, barrier: 5, minCap: 1 * 億, license: { name: '電気通信事業の登録', days: 120, cost: 3000 * 万, minCap: 1 * 億, netWorth: 1 * 億 }, arDays: 30, invDays: 5, life: 12, vol: 0.04 },
  { id: 'datacenter', name: 'データセンター', group: 'tech', desc: 'サーバーと電力を貸し出す。AIの計算需要で伸びるが電気代の影響が大きい', unit: 'データセンター', unitCost: 80 * 億, unitRev: 30 * 億, gm: 0.504, fixed: 4 * 億, staff: 40, wage: 750 * 万, ramp: 240, base: 1.5, rd: 0.02, ad: 0.01, beta: 0.6, rate: 1.1, exp: 0.1, oil: 0.1, wx: 'datacenter', sector: 'ai', market: 2 * 兆, shareCap: 0.25, growth: 0.15, barrier: 4, minCap: 1 * 億, arDays: 30, invDays: 0, life: 12, vol: 0.08 },
  { id: 'robot', name: 'ロボット開発', group: 'tech', desc: '工場・物流・介護向けのロボット。開発に時間がかかるが成長市場', unit: '開発・生産ライン', unitCost: 8 * 億, unitRev: 12 * 億, gm: 0.713, fixed: 1.2 * 億, staff: 45, wage: 800 * 万, ramp: 300, rd: 0.12, ad: 0.02, beta: 1.2, rate: 0.8, exp: 0.4, oil: 0.02, wx: 'robotics', sector: 'robotics', market: 1 * 兆, shareCap: 0.25, growth: 0.12, barrier: 4, minCap: 1000 * 万, arDays: 60, invDays: 60, life: 8, vol: 0.18 },

  // ===== 製造・インフラ =====
  { id: 'semi', name: '半導体製造', group: 'industry', desc: '巨額の設備投資が必要で、需要の波（シリコンサイクル）が激しい', unit: '工場', unitCost: 500 * 億, unitRev: 300 * 億, gm: 0.787, fixed: 25 * 億, staff: 800, wage: 750 * 万, ramp: 360, rd: 0.12, ad: 0.005, beta: 1.6, rate: 0.9, exp: 0.6, oil: 0.03, wx: 'foundry', sector: 'semi', market: 6 * 兆, shareCap: 0.35, growth: 0.07, barrier: 5, minCap: 10 * 億, arDays: 60, invDays: 80, life: 8, vol: 0.2 },
  { id: 'parts', name: '電子部品製造', group: 'industry', desc: 'スマートフォン・自動車向けの部品。品質と納期で顧客をつかむ', unit: '工場', unitCost: 40 * 億, unitRev: 60 * 億, gm: 0.507, fixed: 4 * 億, staff: 250, wage: 550 * 万, ramp: 240, rd: 0.06, ad: 0.005, beta: 1.2, rate: 0.6, exp: 0.5, oil: 0.04, wx: 'chipdesign', sector: 'semi', market: 10 * 兆, shareCap: 0.15, growth: 0.04, barrier: 3, minCap: 1000 * 万, arDays: 70, invDays: 60, life: 10, vol: 0.12 },
  { id: 'auto', name: '自動車製造', group: 'industry', desc: '完成車の製造。規模の利益が大きく、新規参入は資金と時間がかかる', unit: '工場', unitCost: 1200 * 億, unitRev: 3000 * 億, gm: 0.302, fixed: 120 * 億, staff: 5000, wage: 650 * 万, ramp: 480, rd: 0.04, ad: 0.015, beta: 1.3, rate: 0.8, exp: 0.55, oil: 0.03, wx: 'auto', sector: 'auto', market: 60 * 兆, shareCap: 0.35, growth: 0.02, barrier: 5, minCap: 50 * 億, arDays: 45, invDays: 45, life: 12, vol: 0.12 },
  { id: 'food', name: '食品製造', group: 'industry', desc: '加工食品・飲料を作る。不況に強いが、原材料価格の影響を受ける', unit: '工場', unitCost: 20 * 億, unitRev: 40 * 億, gm: 0.380, fixed: 2.5 * 億, staff: 150, wage: 450 * 万, ramp: 180, rd: 0.015, ad: 0.04, beta: 0.2, rate: 0.3, exp: 0.1, oil: 0.05, wx: 'foodmfg', sector: 'food', market: 30 * 兆, shareCap: 0.08, growth: 0.015, barrier: 2, minCap: 500 * 万, license: { name: '食品製造業の許可', days: 30, cost: 100 * 万, minCap: 0, netWorth: 0 }, arDays: 45, invDays: 30, life: 15, vol: 0.06 },
  { id: 'logistics', name: '物流', group: 'industry', desc: 'トラック輸送・倉庫。燃料費と運転手の確保が利益を決める', unit: '物流拠点', unitCost: 15 * 億, unitRev: 20 * 億, gm: 0.395, fixed: 1.5 * 億, staff: 80, wage: 480 * 万, ramp: 120, rd: 0.005, ad: 0.003, beta: 0.9, rate: 0.5, exp: 0, oil: 0.15, wx: 'logistics', sector: 'logistics', market: 25 * 兆, shareCap: 0.1, growth: 0.025, barrier: 2, minCap: 300 * 万, license: { name: '一般貨物自動車運送事業の許可', days: 90, cost: 500 * 万, minCap: 300 * 万, netWorth: 0 }, arDays: 50, invDays: 0, life: 10, vol: 0.07 },
  { id: 'construction', name: '建設', group: 'industry', desc: '公共工事と民間の建築を請け負う。受注は景気と金利の影響を受ける', unit: '施工部門', unitCost: 5 * 億, unitRev: 30 * 億, gm: 0.223, fixed: 1 * 億, staff: 60, wage: 600 * 万, ramp: 120, rd: 0.005, ad: 0.003, beta: 1.2, rate: 0.8, exp: 0.03, oil: 0.04, wx: 'construction', sector: 'industrial', market: 60 * 兆, shareCap: 0.05, growth: 0.015, barrier: 2, minCap: 500 * 万, license: { name: '建設業の許可', days: 45, cost: 200 * 万, minCap: 500 * 万, netWorth: 0 }, arDays: 90, invDays: 30, life: 10, vol: 0.08 },
  { id: 'devel', name: '不動産開発', group: 'industry', desc: '土地を仕入れて建物を開発・販売・賃貸する。金利が上がると苦しくなる', unit: '開発プロジェクト', unitCost: 60 * 億, unitRev: 25 * 億, gm: 0.360, fixed: 1.5 * 億, staff: 25, wage: 800 * 万, ramp: 300, rd: 0, ad: 0.02, beta: 1.3, rate: 1.6, exp: 0, oil: 0.01, wx: 'realestate', sector: 'realestate', market: 15 * 兆, shareCap: 0.08, growth: 0.02, barrier: 3, minCap: 1000 * 万, license: { name: '宅地建物取引業の免許', days: 45, cost: 300 * 万, minCap: 1000 * 万, netWorth: 0 }, arDays: 20, invDays: 200, life: 30, vol: 0.12 },
  { id: 'solar', name: '太陽光発電', group: 'industry', desc: '発電所を建てて電気を売る。初期投資は大きいが売上は安定している', unit: '発電所', unitCost: 30 * 億, unitRev: 4.5 * 億, gm: 0.818, fixed: 0.9 * 億, staff: 3, wage: 600 * 万, ramp: 120, rd: 0.005, ad: 0, beta: 0.05, rate: 1.2, exp: 0, oil: -0.02, wx: 'renew', sector: 'energy', market: 1.5 * 兆, shareCap: 0.3, growth: 0.06, barrier: 2, minCap: 1000 * 万, arDays: 40, invDays: 0, life: 20, vol: 0.05 },
  { id: 'power', name: '電力事業', group: 'industry', desc: '電気を仕入れ・発電して売る。燃料価格が上がると利益が圧迫される', unit: '供給エリア', unitCost: 150 * 億, unitRev: 220 * 億, gm: 0.218, fixed: 8 * 億, staff: 250, wage: 700 * 万, ramp: 240, rd: 0.01, ad: 0.005, beta: 0.3, rate: 0.8, exp: 0, oil: 0.3, wx: 'power', sector: 'infra', market: 20 * 兆, shareCap: 0.3, growth: 0.015, barrier: 4, minCap: 3 * 億, license: { name: '小売電気事業者の登録・発電事業の届出', days: 120, cost: 1 * 億, minCap: 3 * 億, netWorth: 3 * 億 }, arDays: 30, invDays: 15, life: 25, vol: 0.08 },
  { id: 'shipping', name: '海運', group: 'industry', desc: '船で資源・コンテナを運ぶ。運賃は世界の貿易量で大きく変わる', unit: '船舶', unitCost: 80 * 億, unitRev: 30 * 億, gm: 0.503, fixed: 6 * 億, staff: 25, wage: 800 * 万, ramp: 60, rd: 0.002, ad: 0.001, beta: 1.6, rate: 0.6, exp: 0.7, oil: 0.25, wx: 'shipping', sector: 'logistics', market: 4 * 兆, shareCap: 0.25, growth: 0.025, barrier: 4, minCap: 1 * 億, arDays: 40, invDays: 5, life: 20, vol: 0.25 },
  { id: 'airline', name: '航空', group: 'industry', desc: '旅客と貨物を運ぶ。燃料費・観光・景気のすべてに左右される', unit: '機材', unitCost: 150 * 億, unitRev: 120 * 億, gm: 0.406, fixed: 22 * 億, staff: 120, wage: 750 * 万, ramp: 120, rd: 0.005, ad: 0.02, beta: 1.5, rate: 0.7, exp: 0.3, oil: 0.3, wx: 'aero', sector: 'industrial', market: 3 * 兆, shareCap: 0.4, growth: 0.03, barrier: 5, minCap: 10 * 億, license: { name: '航空運送事業の許可', days: 240, cost: 5 * 億, minCap: 10 * 億, netWorth: 20 * 億 }, arDays: 20, invDays: 10, life: 20, vol: 0.18 },
  { id: 'space', name: '宇宙関連事業', group: 'industry', desc: 'ロケット・衛星・衛星データ。成功すれば独占的な地位、失敗すれば巨額の損失', unit: '開発プログラム', unitCost: 60 * 億, unitRev: 44.29 * 億, gm: 0.950, fixed: 8 * 億, staff: 120, wage: 900 * 万, ramp: 600, rd: 0.3, ad: 0.01, beta: 0.6, rate: 1.0, exp: 0.3, oil: 0.01, wx: 'space', sector: 'space', market: 0.6 * 兆, shareCap: 0.35, growth: 0.15, barrier: 5, minCap: 1 * 億, arDays: 90, invDays: 120, life: 10, vol: 0.45 },
  { id: 'pharma', name: '医薬品・バイオ', group: 'industry', desc: '新薬の開発には長い年月がかかる。承認されれば利益率は非常に高い', unit: '研究開発パイプライン', unitCost: 30 * 億, unitRev: 50 * 億, gm: 0.754, fixed: 5 * 億, staff: 80, wage: 900 * 万, ramp: 720, rd: 0.22, ad: 0.06, beta: 0.2, rate: 0.6, exp: 0.3, oil: 0.01, wx: 'pharma', sector: 'pharma', market: 10 * 兆, shareCap: 0.15, growth: 0.04, barrier: 5, minCap: 1000 * 万, license: { name: '医薬品製造販売業の許可', days: 180, cost: 5000 * 万, minCap: 1000 * 万, netWorth: 0 }, arDays: 70, invDays: 120, life: 10, vol: 0.4 },

  // ===== v40：20業種の商品開発に合わせて追加 =====
  { id: 'rail', name: '鉄道', group: 'industry', desc: '路線を敷いて運賃で稼ぐ。建設費は巨額だが一度できれば長く安定する', unit: '路線', unitCost: 300 * 億, unitRev: 60 * 億, gm: 0.62, fixed: 15 * 億, staff: 300, wage: 600 * 万, ramp: 360, base: 2, rd: 0.005, ad: 0.005, beta: 0.4, rate: 0.6, exp: 0, oil: 0.04, wx: 'logistics', sector: 'logistics', market: 7 * 兆, shareCap: 0.2, growth: 0.01, barrier: 5, minCap: 1 * 億, license: { name: '鉄道事業の許可', days: 180, cost: 5000 * 万, minCap: 1 * 億, netWorth: 1 * 億 }, arDays: 5, invDays: 5, life: 40, vol: 0.04 },
  { id: 'hospital', name: '病院', group: 'service', desc: '診療報酬で稼ぐ。医師・看護師の確保が売上の上限を決め、利益率は薄い', unit: '病院', unitCost: 60 * 億, unitRev: 40 * 億, gm: 0.82, fixed: 6 * 億, staff: 250, wage: 650 * 万, ramp: 240, rd: 0.01, ad: 0.003, beta: 0, rate: 0.3, exp: 0, oil: 0.01, wx: 'pharma', sector: 'pharma', market: 45 * 兆, shareCap: 0.03, growth: 0.02, barrier: 4, minCap: 5000 * 万, license: { name: '病院の開設許可', days: 120, cost: 1000 * 万, minCap: 5000 * 万, netWorth: 0 }, arDays: 60, invDays: 10, life: 30, vol: 0.03 },
  { id: 'phone', name: 'スマホ開発', group: 'tech', desc: '機種を企画して委託先で製造する。部品の調達と旧機種の在庫が利益を左右する', unit: '機種ライン', unitCost: 20 * 億, unitRev: 30 * 億, gm: 0.32, fixed: 3 * 億, staff: 60, wage: 800 * 万, ramp: 240, base: 2, rd: 0.08, ad: 0.06, beta: 1.0, rate: 0.6, exp: 0.3, oil: 0.01, wx: 'network', sector: 'telecom', market: 3 * 兆, shareCap: 0.3, growth: 0.03, barrier: 4, minCap: 1000 * 万, arDays: 45, invDays: 40, life: 3, vol: 0.2 },
  { id: 'oil', name: '石油開発', group: 'industry', desc: '油田を探して掘り、精製して売る。原油価格で利益が大きく振れる', unit: '油田', unitCost: 150 * 億, unitRev: 50 * 億, gm: 0.45, fixed: 6 * 億, staff: 80, wage: 900 * 万, ramp: 480, base: 1.5, rd: 0.01, ad: 0.002, beta: 0.6, rate: 0.8, exp: 0.5, oil: -0.5, wx: 'oilgas', sector: 'energy', market: 20 * 兆, shareCap: 0.1, growth: 0.0, barrier: 5, minCap: 1 * 億, license: { name: '鉱業権の設定', days: 240, cost: 1 * 億, minCap: 1 * 億, netWorth: 1 * 億 }, arDays: 30, invDays: 30, life: 20, vol: 0.2 },
  { id: 'sports', name: 'スポーツチーム', group: 'service', desc: '入場料・放映権・グッズで稼ぐ。選手への投資と成績が人気を決める', unit: 'チーム', unitCost: 40 * 億, unitRev: 25 * 億, gm: 0.9, fixed: 8 * 億, staff: 80, wage: 900 * 万, ramp: 240, rd: 0, ad: 0.05, beta: 0.5, rate: 0.6, exp: 0.05, oil: 0.01, wx: 'entertainment', sector: 'consumer', market: 1.5 * 兆, shareCap: 0.1, growth: 0.03, barrier: 3, minCap: 1000 * 万, arDays: 15, invDays: 0, life: 15, vol: 0.12 },
  { id: 'film', name: '映画制作', group: 'tech', desc: '作品ごとに制作費を投じ、興行・配信で回収する。当たり外れが大きい', unit: '制作ライン', unitCost: 15 * 億, unitRev: 20 * 億, gm: 0.9, fixed: 2 * 億, staff: 40, wage: 700 * 万, ramp: 300, base: 3, rd: 0.05, ad: 0.12, beta: 0.4, rate: 0.5, exp: 0.3, oil: 0, wx: 'entertainment', sector: 'consumer', market: 1 * 兆, shareCap: 0.15, growth: 0.04, barrier: 2, minCap: 300 * 万, arDays: 60, invDays: 0, life: 4, vol: 0.4 },

  // ===== 金融 =====
  { id: 'bank', name: '銀行', group: 'finance', desc: '預金を集めて貸し出し、金利差で稼ぐ。自己資本の規制が厳しい', unit: '支店・融資部門', unitCost: 30 * 億, unitRev: 30 * 億, gm: 0.578, fixed: 6 * 億, staff: 60, wage: 750 * 万, ramp: 360, base: 1.5, rd: 0.01, ad: 0.01, beta: 1.0, rate: -1.2, exp: 0, oil: 0, wx: 'bank', sector: 'finance', market: 15 * 兆, shareCap: 0.2, growth: 0.02, barrier: 5, minCap: 20 * 億, license: { name: '銀行業の免許', days: 360, cost: 10 * 億, minCap: 20 * 億, netWorth: 50 * 億 }, arDays: 0, invDays: 0, life: 15, vol: 0.08 },
  { id: 'securities', name: '証券会社', group: 'finance', desc: '株式売買の仲介と引受け。相場が活発だと稼げるが、下落局面では苦しい', unit: '営業部門', unitCost: 12 * 億, unitRev: 15 * 億, gm: 0.634, fixed: 2.5 * 億, staff: 40, wage: 900 * 万, ramp: 240, base: 1.3, rd: 0.02, ad: 0.03, beta: 1.8, rate: -0.3, exp: 0.05, oil: 0, wx: 'bank', sector: 'finance', market: 4 * 兆, shareCap: 0.2, growth: 0.03, barrier: 4, minCap: 5 * 億, license: { name: '金融商品取引業の登録', days: 180, cost: 1 * 億, minCap: 5 * 億, netWorth: 5 * 億 }, arDays: 10, invDays: 0, life: 8, vol: 0.2 },
  { id: 'insurance', name: '保険会社', group: 'finance', desc: '保険料を集めて運用し、保険金を支払う。災害の多い年は損失が出る', unit: '販売・引受部門', unitCost: 40 * 億, unitRev: 80 * 億, gm: 0.224, fixed: 5 * 億, staff: 80, wage: 750 * 万, ramp: 360, base: 1.5, rd: 0.01, ad: 0.02, beta: 0.5, rate: -0.6, exp: 0, oil: 0, wx: 'insurance', sector: 'finance', market: 40 * 兆, shareCap: 0.12, growth: 0.015, barrier: 5, minCap: 10 * 億, license: { name: '保険業の免許', days: 360, cost: 5 * 億, minCap: 10 * 億, netWorth: 20 * 億 }, arDays: 0, invDays: 0, life: 15, vol: 0.12 },
  { id: 'invest', name: '投資会社', group: 'finance', desc: '未上場企業や不動産に投資して値上がり益を狙う。成果のばらつきが大きい', unit: 'ファンド', unitCost: 10 * 億, unitRev: 3.778 * 億, gm: 0.950, fixed: 0.6 * 億, staff: 8, wage: 1400 * 万, ramp: 240, rd: 0, ad: 0.01, beta: 1.6, rate: 0.6, exp: 0.2, oil: 0, wx: 'bank', sector: 'finance', market: 1 * 兆, shareCap: 0.2, growth: 0.05, barrier: 3, minCap: 5000 * 万, license: { name: '投資運用業・適格機関投資家等特例業務の届出', days: 60, cost: 2000 * 万, minCap: 5000 * 万, netWorth: 1 * 億 }, arDays: 0, invDays: 0, life: 10, vol: 0.35 },
  { id: 'am', name: '資産運用会社', group: 'finance', desc: '投資信託・年金を運用して信託報酬を得る。運用資産が増えるほど儲かる', unit: '運用チーム', unitCost: 8 * 億, unitRev: 6 * 億, gm: 0.558, fixed: 1 * 億, staff: 15, wage: 1100 * 万, ramp: 360, base: 2.5, rd: 0.02, ad: 0.04, beta: 1.2, rate: 0.2, exp: 0.05, oil: 0, wx: 'bank', sector: 'finance', market: 1 * 兆, shareCap: 0.2, growth: 0.06, barrier: 4, minCap: 1 * 億, license: { name: '投資運用業の登録', days: 180, cost: 5000 * 万, minCap: 1 * 億, netWorth: 1 * 億 }, arDays: 15, invDays: 0, life: 8, vol: 0.12 },

  // ===== 持株会社（グループの親会社。自分では事業をしない） =====
  { id: 'holding', name: '持株会社', group: 'holding', desc: '子会社の株式を持ち、グループ全体を経営する。売上は子会社からの経営指導料と配当', unit: '—', unitCost: 0, unitRev: 0, gm: 1, fixed: 0, staff: 0, wage: 900 * 万, ramp: 1, rd: 0, ad: 0, beta: 0.5, rate: 0.3, exp: 0, oil: 0, wx: 'bank', sector: 'finance', market: 1 * 兆, shareCap: 1, growth: 0, barrier: 1, minCap: 100 * 万, arDays: 0, invDays: 0, life: 10, vol: 0.02 },
];
export const FIRM_IND: Record<FirmIndId, FirmIndDef> = Object.fromEntries(FIRM_INDS.map((d) => [d.id, d])) as Record<FirmIndId, FirmIndDef>;
export const GROUP_NAME: Record<string, string> = { service: '小売・サービス業', tech: 'IT・テクノロジー', industry: '製造・インフラ', finance: '金融', holding: '持株会社' };

/** 株式市場の銘柄（セクター・世界の産業）から、近い業種を選ぶ（買収した会社の事業の扱い） */
export function indForCompany(sector: SectorId, wx?: WxInd): FirmIndId {
  const byWx: Partial<Record<WxInd, FirmIndId>> = {
    ai: 'ai', chipdesign: 'parts', foundry: 'semi', semiequip: 'semi', memory: 'semi', datacenter: 'datacenter', cloud: 'saas', software: 'sier', network: 'telecom', optical: 'parts',
    cyber: 'security', robotics: 'robot', auto: 'auto', ev: 'auto', space: 'space', aero: 'airline', defense: 'parts', power: 'power', nuclear: 'power', oilgas: 'power', renew: 'solar',
    mining: 'parts', agri: 'food', foodmfg: 'food', beverage: 'food', pharma: 'pharma', biotech: 'pharma', bank: 'bank', insurance: 'insurance', realestate: 'devel', construction: 'construction',
    logistics: 'logistics', shipping: 'shipping', retail: 'super', conv: 'super', restaurant: 'restaurant', hotel: 'hotel', entertainment: 'game',
  };
  if (wx && byWx[wx]) return byWx[wx]!;
  const bySec: Record<SectorId, FirmIndId> = {
    infra: 'power', food: 'food', pharma: 'pharma', finance: 'securities', realestate: 'devel', energy: 'power', cyber: 'security', semi: 'semi', ai: 'ai', robotics: 'robot', biotech: 'pharma',
    space: 'space', startup: 'saas', auto: 'auto', industrial: 'parts', consumer: 'restaurant', materials: 'parts', logistics: 'logistics', telecom: 'telecom',
  };
  return bySec[sector] ?? 'sier';
}

/** 本社所在地（瑞穂国の都市。すべて架空）と、海外拠点を置ける国 */
export const HQ_CITIES = ['蒼都', '浪華', '白鷺', '湊川', '杜の都', '北都', '博多浦', '名古城'];
export const OVERSEAS: CountryId[] = ['armelia', 'huaron', 'eisen', 'albion', 'lumiere', 'indra', 'hanseong', 'suikai', 'nusalia', 'hekinan', 'verde', 'ocia'];

/** 経営方針 */
export const POLICIES: { id: import('./types').PolicyId; name: string; desc: string }[] = [
  { id: 'stable', name: '安定経営重視', desc: '手元資金を厚く持ち、無理な拡大をしない' },
  { id: 'growth', name: '急成長重視', desc: '借入や増資も使って拠点と人員を急速に増やす。資金繰りのリスクも高い' },
  { id: 'margin', name: '利益率重視', desc: '不採算の拠点を減らし、経費を抑えて利益率を高める' },
  { id: 'share', name: '市場シェア拡大重視', desc: '価格を抑え、広告と出店でシェアを取りにいく（利益率は下がる）' },
  { id: 'rd', name: '研究開発重視', desc: '売上の一定割合を研究開発に回し、製品の競争力を高める' },
  { id: 'dividend', name: '配当重視', desc: '利益の多くを株主に配当する（成長に回す資金は少ない）' },
  { id: 'solid', name: '財務健全性重視', desc: '借入を減らして自己資本比率を高める。格付けが上がり金利が下がる' },
  { id: 'global', name: '海外進出重視', desc: '海外拠点を増やす。為替と現地の景気の影響を受けやすくなる' },
  { id: 'ipo', name: '上場準備重視', desc: '内部管理体制と監査を整え、利益と成長を上場基準に合わせる' },
];

/** 企業の規模の段階の目安（売上高・従業員数）。総合判定は model.ts の stageOf */
export const STAGE_REQ = [
  { rev: 0, emp: 0 },
  { rev: 0.3 * 億, emp: 3 },
  { rev: 1 * 億, emp: 10 },
  { rev: 10 * 億, emp: 50 },
  { rev: 100 * 億, emp: 300 },
  { rev: 1000 * 億, emp: 1000 },
  { rev: 5000 * 億, emp: 5000 },
  { rev: 3 * 兆, emp: 20000 },
];

/** 段階ごとに解放される経営機能（STAGE_REQ の段階で使える） */
export const UNLOCKS: { id: string; name: string; stage: number }[] = [
  { id: 'hire', name: '従業員の採用', stage: 0 },
  { id: 'unit', name: '新規店舗・工場の建設', stage: 0 },
  { id: 'ads', name: '広告宣伝', stage: 0 },
  { id: 'rd', name: '研究開発', stage: 1 },
  { id: 'capex', name: '設備投資', stage: 1 },
  { id: 'exec', name: '管理職・経営幹部の採用', stage: 2 },
  { id: 'newbiz', name: '新規事業への参入', stage: 3 },
  { id: 'sub', name: '子会社設立', stage: 3 },
  { id: 'ma', name: '企業買収', stage: 3 },
  { id: 'global', name: '海外進出', stage: 4 },
  { id: 'bond', name: '社債発行', stage: 4 },
  { id: 'ipo', name: '株式上場', stage: 2 },
];
