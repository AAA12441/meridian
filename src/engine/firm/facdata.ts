// v26：施設投資の定義（業種ごとの施設の種類・規模・建設地）。
// 金額は業種の「拠点1つの費用」（industries.ts の unitCost）を基準にした倍率。現実の建設費・設備投資額を参考にした
// ゲーム独自の設定値で、統計値そのものではない。1行足せば施設が増える（id は変えない。セーブに保存される）。
// 建設した施設は、建設時の値（能力・人員・寿命など）を施設の側に保存する。ここを変えても既存の施設は変わらない。
import { FIRM_IND, type FirmIndDef } from './industries';
import type { FirmIndId } from './types';

/** 能力を増やす（拠点と同じく売上が立つ）・効率化（原価・人員・売上の改善）・研究開発（品質を上げる） */
export type FacRole = 'cap' | 'eff' | 'rd';
export type FacSize = 0 | 1 | 2;
export const ROLE_NAME: Record<FacRole, string> = { cap: '生産・供給能力', eff: '効率化', rd: '研究開発' };
export const SIZE_NAME = ['小規模', '中規模', '大規模'] as const;
export const TECH_NAME = ['標準技術', '最新鋭'] as const;
/** ゲームの1年・1か月（model.ts と同じ。循環参照を避けるためここにも置く） */
export const FY = 240, FM = 20;

/**
 * 規模ごとの倍率（中規模＝1）。大規模は能力あたりの費用・維持費・人員が安い（規模の利益）が、
 * 平常時の稼働率が低く、需要の変化で稼働率が大きく動き、立ち上がりも遅い。小規模はその逆。
 */
export const SIZE_K = {
  cost: [0.45, 1, 2.1], cap: [0.4, 1, 2.5], staff: [0.5, 1, 2.2], fixed: [0.5, 1, 2.2], days: [0.7, 1, 1.45], ramp: [0.8, 1, 1.5],
  /** 平常時（需要の指数＝1）の稼働率と、需要の変化に対する稼働率の動きやすさ */
  u0: [0.97, 0.92, 0.84], el: [0.6, 1, 1.7],
  /** 効率化・研究開発：効果の大きさと、効果の及ぶ規模 */
  eff: [0.45, 1, 2], cov: [0.4, 1, 2.5],
} as const;
/** 中規模の平常時の稼働率（このとき売上が従来の拠点1つと同じになる） */
export const UREF = 0.92;
/** 最新鋭の技術：設備費が高いが、能力・効果・寿命が上がり、粗利率が少し良い */
export const TECH_K = { eq: 1.35, cap: 1.12, eff: 1.25, life: 1.2, gm: 0.01 };
/** 区分ごとの効果の上限（同じ種類を建てすぎても効果は増えない） */
export const EFF_CAP = { gm: 0.06, rev: 0.12, cut: 0.3, q: 12 };

export interface FacDef {
  id: string; name: string; role: FacRole;
  /** 役割・効果の説明 */
  desc: string;
  /** 中規模の初期投資（業種の拠点1つの費用に対する倍率）。効率化・研究開発は効果から自動で決める */
  cost: number;
  /** 費用の内訳の割合：土地・建物・設備・その他（設計・許認可・開業準備） */
  mix: [number, number, number, number];
  /** 能力（拠点何個分）・能力あたりの売上の倍率・粗利率の調整・維持費と人員（拠点1つ分に対する倍率） */
  cap: number; revK: number; gmAdj: number; fixedK: number; staffK: number;
  /** 建設期間の倍率（業種の標準に対して） */
  days: number;
  /** 効率化：粗利率の改善・売上の増加・人員の削減（割合）・効果の及ぶ規模（拠点何個分） */
  gm?: number; rev?: number; cut?: number; cov?: number;
  /** 研究開発：品質の目標の上乗せ（点） */
  q?: number;
  /** 規模を選べる（false は中規模だけ） */
  sizes: boolean;
  /** 規模ごとの呼び名 */
  label?: [string, string, string];
  /** 設備の輸入の割合（円安で高くなる） */
  imp: number;
  /** 耐用年数の倍率 */
  life: number;
  /** 業種（自動で入る） */
  ind: FirmIndId;
}

type Raw = Partial<Omit<FacDef, 'id' | 'name' | 'role' | 'desc' | 'ind'>>;
type Body = Omit<FacDef, 'id' | 'name' | 'role' | 'desc' | 'ind'>;
interface RawDef { id: string; name: string; role: FacRole; desc: string; o: Body }
const STORE: FacDef['mix'] = [0.3, 0.45, 0.2, 0.05];
const BIG: FacDef['mix'] = [0.35, 0.45, 0.15, 0.05];
const PLANT: FacDef['mix'] = [0.07, 0.33, 0.55, 0.05];
const FAB: FacDef['mix'] = [0.03, 0.2, 0.74, 0.03];
const WARE: FacDef['mix'] = [0.35, 0.45, 0.15, 0.05];
const OFFICE: FacDef['mix'] = [0, 0.3, 0.55, 0.15];
const SYS: FacDef['mix'] = [0, 0.05, 0.85, 0.1];
const DC: FacDef['mix'] = [0.08, 0.32, 0.56, 0.04];
const POWER: FacDef['mix'] = [0.08, 0.32, 0.56, 0.04];
const SOLAR: FacDef['mix'] = [0.18, 0.12, 0.66, 0.04];
const SHIP: FacDef['mix'] = [0, 0, 0.97, 0.03];
const RE: FacDef['mix'] = [0.4, 0.52, 0.04, 0.04];
const LAB: FacDef['mix'] = [0.08, 0.4, 0.45, 0.07];
const HOTEL: FacDef['mix'] = [0.25, 0.55, 0.15, 0.05];
const MACHINE: FacDef['mix'] = [0, 0.05, 0.92, 0.03];

/** 能力を増やす施設（業種の最初の1つは、従来の拠点と同じ費用・能力の基準の施設） */
const C = (id: string, name: string, desc: string, o: Raw = {}): RawDef => ({ id, name, role: 'cap' as const, desc, o: { cost: 1, mix: PLANT, cap: 1, revK: 1, gmAdj: 0, fixedK: 1, staffK: 1, days: 1, sizes: true, imp: 0.3, life: 1, ...o } });
/** 効率化の施設（費用・維持費は効果から自動で決める：効果が十分に及ぶ規模の会社で、約5年で回収できる水準） */
const E = (id: string, name: string, desc: string, o: Raw): RawDef => ({ id, name, role: 'eff' as const, desc, o: { cost: 0, mix: SYS, cap: 0, revK: 1, gmAdj: 0, fixedK: 0, staffK: 0, days: 0.7, sizes: true, imp: 0.35, life: 1, gm: 0, rev: 0, cut: 0, cov: 3, ...o } });
/** 研究開発の施設（品質の目標を上げる。効果は少しずつ表れる） */
const R = (id: string, name: string, desc: string, o: Raw): RawDef => ({ id, name, role: 'rd' as const, desc, o: { cost: 0, mix: LAB, cap: 0, revK: 1, gmAdj: 0, fixedK: 0, staffK: 0, days: 0.9, sizes: true, imp: 0.3, life: 1.2, q: 5, cov: 3, ...o } });

const RAW: Record<Exclude<FirmIndId, 'holding'>, RawDef[]> = {
  // ===== 小売・サービス =====
  conv: [
    C('store', '店舗', '商品を販売する店舗。小型（駅・オフィス）から大型（郊外・駐車場つき）まで', { mix: STORE, label: ['小型店', '標準店', '大型店'] }),
    E('dc', '配送センター', '店舗へ1日数回配送する拠点。配送の効率化で原価と廃棄が減る', { gm: 0.012, rev: 0.01, cov: 40, mix: WARE }),
    E('selfreg', 'セルフレジ・省力化設備', 'レジと発注を自動化し、店舗に必要な人員を減らす', { cut: 0.15, cov: 25, sizes: false }),
  ],
  super: [
    C('store', '店舗', '食品・日用品の売り場', { mix: STORE, label: ['小型店', '標準店', '大型店'] }),
    C('mall', '大型商業施設', '専門店を集めた大型の商業施設。集客力は高いが、維持費と人員も大きい', { cost: 2.8, cap: 2.6, revK: 1.05, gmAdj: 0.01, fixedK: 2.4, staffK: 2.3, days: 1.6, mix: BIG }),
    E('dc', '物流センター', '店舗への配送をまとめ、仕入れと物流の費用を下げる', { gm: 0.015, cov: 12, mix: WARE }),
  ],
  drug: [
    C('store', '店舗', '医薬品・日用品の売り場', { mix: STORE, label: ['小型店', '標準店', '大型店'] }),
    C('rx', '調剤併設の大型店', '調剤薬局を併設し、利益率の高い調剤の売上が加わる', { cost: 1.7, cap: 1.6, gmAdj: 0.04, fixedK: 1.5, staffK: 1.8, mix: STORE }),
    E('dc', '配送拠点', '店舗への配送を効率化する', { gm: 0.012, cov: 20, mix: WARE }),
  ],
  ec: [
    C('line', '商品ライン', '取り扱う商品群と仕入れ・販売の体制', { mix: OFFICE, imp: 0.2 }),
    C('fc', '物流倉庫', '在庫を置いて出荷する倉庫。出荷できる量が増える', { cost: 3, cap: 2.6, fixedK: 2.2, staffK: 3.5, days: 1.4, mix: WARE }),
    E('auto', '自動倉庫システム', 'ピッキングと梱包を自動化し、人員と配送の費用を下げる', { cut: 0.2, gm: 0.01, cov: 6, mix: MACHINE }),
    E('pay', '受注・決済システム', '購入までの手間を減らし、売上を伸ばす', { rev: 0.03, cov: 8, sizes: false }),
  ],
  restaurant: [
    C('store', '店舗', '客席と厨房のある店舗', { mix: STORE, label: ['小型店', '標準店', '大型店'] }),
    E('kitchen', 'セントラルキッチン', '仕込みを1か所にまとめ、食材費と店舗の手間を減らす', { gm: 0.02, cov: 20, mix: PLANT }),
    E('order', '予約・注文システム', 'タブレット注文と予約で回転を上げ、人員を少し減らす', { rev: 0.02, cut: 0.05, cov: 15, sizes: false }),
  ],
  hotel: [
    C('hotel', 'ホテル', '客室を持つ宿泊施設', { mix: HOTEL, label: ['ビジネスホテル', 'シティホテル', 'リゾートホテル'] }),
    E('hall', '宴会・会議場', '宴会・会議の需要を取り込み、客室以外の売上を増やす', { rev: 0.05, cov: 2, mix: HOTEL }),
    E('resv', '予約システム', '自社予約を増やし、仲介の手数料と人員を減らす', { rev: 0.025, cut: 0.05, cov: 6, sizes: false }),
  ],
  gym: [
    C('gym', 'ジム', 'トレーニング機器とスタジオのある店舗', { mix: STORE, label: ['小型ジム', '標準ジム', '大型ジム'] }),
    C('spa', 'スパ併設の大型店', 'プール・スパを併設し、会費の高い会員を集める', { cost: 2.1, cap: 1.8, revK: 1.1, fixedK: 1.9, staffK: 1.6, days: 1.3, mix: BIG }),
    E('app', '会員管理アプリ', '入会・予約・継続をアプリで管理し、退会を減らす', { rev: 0.03, cov: 10, sizes: false }),
  ],
  laundry: [
    C('store', '店舗', '洗濯機・乾燥機を置く無人の店舗', { mix: STORE, label: ['小型店', '標準店', '大型店'] }),
    E('iot', 'IoT決済・遠隔管理', 'キャッシュレス決済と遠隔監視で、売上を増やし巡回の手間を減らす', { rev: 0.03, cut: 0.3, cov: 15, sizes: false }),
  ],
  parking: [
    C('lot', '駐車場', '土地を確保して整備する駐車場', { mix: [0.75, 0.1, 0.12, 0.03], label: ['小規模', '中規模', '立体駐車場'] }),
    E('pay', '精算機の更新', '精算をキャッシュレス化し、売上を増やし巡回の手間を減らす', { rev: 0.04, cut: 0.3, cov: 20, sizes: false, mix: MACHINE }),
  ],
  care: [
    C('office', '事業所（デイサービス）', '通いの介護サービスの拠点', { mix: STORE }),
    C('home', '有料老人ホーム', '住まいと介護を提供する施設。入居者が集まるまで時間がかかる', { cost: 3.5, cap: 2.2, revK: 1.1, fixedK: 2, staffK: 2, days: 1.5, mix: HOTEL }),
    E('robo', '介護ロボット・見守り設備', '夜間の見守りと移乗を支援し、必要な人員を減らす', { cut: 0.12, cov: 6, mix: MACHINE }),
  ],
  school: [
    C('room', '教室', '授業を行う教室', { mix: STORE, label: ['小教室', '標準教室', '大型校舎'] }),
    E('online', 'オンライン授業設備', '配信授業で教室の外の生徒を取り込む', { rev: 0.05, cov: 10, sizes: false }),
  ],
  // ===== IT・テクノロジー =====
  sier: [
    C('dev', '開発拠点', 'エンジニアが働くオフィス（建物は賃借。費用は内装と機材）', { mix: OFFICE, imp: 0.2 }),
    C('near', 'ニアショア開発拠点（地方）', '人件費の安い地方の開発拠点。単価は同じで原価が下がる', { cost: 0.8, gmAdj: 0.03, mix: OFFICE, imp: 0.2 }),
    E('base', '社内開発基盤（クラウド）', '開発・テストの自動化で、必要な人員と原価を下げる', { cut: 0.1, gm: 0.01, cov: 8 }),
  ],
  ai: [
    C('lab', '開発拠点', '研究者とエンジニアが働く拠点', { mix: OFFICE, imp: 0.3 }),
    R('gpu', '計算用サーバー設備', 'AIの学習に使う計算設備。モデルの性能（品質）が上がる', { q: 6, cov: 4, mix: DC, imp: 0.8 }),
    E('data', 'データ基盤', '学習データと顧客データを整え、提供できるサービスを増やす', { rev: 0.04, cov: 4 }),
  ],
  game: [
    C('studio', '開発スタジオ', 'ゲームを開発するスタジオ', { mix: OFFICE, imp: 0.3 }),
    R('mocap', '開発機材・モーションキャプチャ', '映像と動きの品質を上げる開発機材', { q: 5, cov: 4, mix: SYS, imp: 0.6 }),
  ],
  saas: [
    C('dev', '開発拠点', '製品を開発・運用する拠点', { mix: OFFICE, imp: 0.2 }),
    E('srv', 'サーバー設備', '自社のサーバーで提供し、外部のクラウド費用を下げる', { gm: 0.025, cov: 6, mix: DC, imp: 0.7 }),
    E('pay', '決済システム', '課金・請求を自動化し、解約と取りこぼしを減らす', { rev: 0.02, cov: 6, sizes: false }),
  ],
  security: [
    C('soc', '監視センター', '24時間体制で顧客のシステムを監視する拠点', { mix: OFFICE, imp: 0.4 }),
    E('ai', '自動分析システム', '警報の分析を自動化し、監視に必要な人員を減らす', { cut: 0.15, cov: 5 }),
    R('lab', '研究所', '新しい攻撃の手口を研究し、サービスの品質を上げる', { q: 5, cov: 5 }),
  ],
  telecom: [
    C('area', '通信網（基地局）', '基地局と回線を整備した地域', { mix: [0.05, 0.25, 0.65, 0.05], imp: 0.5 }),
    E('fiber', '光回線の増強', '回線の容量を増やし、高い料金の契約を増やす', { rev: 0.03, cov: 2, mix: MACHINE }),
    E('core', '交換局・設備の更新', '古い設備を入れ替え、保守と電力の費用を下げる', { gm: 0.02, cov: 2, mix: MACHINE, imp: 0.5 }),
  ],
  datacenter: [
    C('dc', 'データセンター', 'サーバーを置く建物と電源・冷却の設備', { mix: DC, imp: 0.6 }),
    E('power', '自家発電・蓄電設備', '電気を安い時間に買って蓄え、電気代を下げる', { gm: 0.025, cov: 2, mix: POWER, imp: 0.5 }),
    E('cool', '冷却設備の更新', '冷却の効率を上げ、電気代を下げる', { gm: 0.02, cov: 2, mix: MACHINE, imp: 0.5 }),
  ],
  robot: [
    C('line', '生産ライン', 'ロボットを組み立てる工場のライン', { mix: PLANT, imp: 0.3 }),
    R('lab', '研究開発センター', '新しい機種と制御技術を開発する', { q: 6, cov: 3 }),
    E('parts', '部品工場', '主要な部品を内製し、原価を下げる', { gm: 0.025, cov: 3, mix: PLANT }),
  ],
  // ===== 製造・インフラ =====
  semi: [
    C('fab', '半導体工場', 'ウェハーに回路を作る工場。建屋とクリーンルーム、製造装置', { mix: FAB, imp: 0.65, label: ['小規模ライン', '標準工場', '大型工場'] }),
    R('lab', '研究開発施設', '微細化と新しい製造技術を開発する', { q: 6, cov: 2 }),
    E('tool', '製造設備の更新', '既存の工場の製造装置を新しくし、歩留まり（良品の割合）を上げる', { gm: 0.03, cov: 1, mix: MACHINE, imp: 0.7 }),
  ],
  parts: [
    C('plant', '部品工場', '電子部品を量産する工場', { mix: PLANT, imp: 0.4 }),
    E('auto', '自動化ライン', '組立と検査を自動化し、人員と不良を減らす', { cut: 0.2, gm: 0.01, cov: 2, mix: MACHINE, imp: 0.5 }),
    R('lab', '研究所', '小型化・高性能化の技術を開発する', { q: 5, cov: 3 }),
  ],
  auto: [
    C('plant', '組立工場', '車体の溶接・塗装・組立を行う工場', { mix: PLANT, imp: 0.25 }),
    E('parts', '部品工場', '主要部品（電池・駆動部品など）を内製し、原価を下げる', { gm: 0.025, cov: 1, mix: PLANT }),
    R('lab', '研究施設（テストコース）', '新型車と安全技術を開発・試験する', { q: 6, cov: 1, mix: [0.2, 0.3, 0.45, 0.05] }),
  ],
  food: [
    C('plant', '食品工場', '加工食品・飲料の製造ライン', { mix: PLANT, imp: 0.2 }),
    E('dc', '物流センター', '保管と配送をまとめ、物流費を下げる', { gm: 0.015, cov: 3, mix: WARE }),
    R('lab', '商品開発センター', '新しい商品と味を開発する', { q: 5, cov: 3 }),
  ],
  logistics: [
    C('wh', '物流倉庫', '荷物を保管・仕分けする倉庫', { mix: WARE, label: ['小型倉庫', '標準倉庫', '大型倉庫'] }),
    C('hub', '配送センター', '都市の近くに置く小さな配送拠点。建設が早い', { cost: 0.4, cap: 0.45, revK: 1.05, fixedK: 0.5, staffK: 0.55, days: 0.7, mix: WARE }),
    E('sort', '自動仕分け設備', '仕分けを機械化し、人員と誤配を減らす', { cut: 0.15, gm: 0.01, cov: 3, mix: MACHINE }),
  ],
  construction: [
    C('branch', '施工拠点（支店）', '工事を請け負い管理する支店', { mix: [0.1, 0.3, 0.5, 0.1] }),
    E('heavy', '重機・建機の導入', '建機を自社で持ち、外注費と人員を減らす', { gm: 0.02, cut: 0.05, cov: 3, mix: SHIP }),
    E('prefab', 'プレハブ部材工場', '部材を工場で作り、現場の工期と原価を下げる', { gm: 0.025, cov: 4, mix: PLANT }),
  ],
  devel: [
    C('office', 'オフィスビル', '賃貸するオフィスビル', { mix: RE, imp: 0.05 }),
    C('resi', '住宅（マンション）', '分譲・賃貸の住宅。売上は小さめだが安定している', { cost: 0.8, revK: 0.85, gmAdj: 0.02, fixedK: 0.6, mix: RE, imp: 0.05 }),
    C('mall', '商業施設', '店舗を集めた商業施設。売上は大きいが運営の費用もかかる', { cost: 1.15, cap: 1.2, revK: 1.15, gmAdj: -0.03, fixedK: 1.6, staffK: 1.5, mix: RE, imp: 0.05 }),
  ],
  solar: [
    C('plant', '太陽光発電所', '太陽光パネルと変電設備', { mix: SOLAR, imp: 0.6, label: ['小規模', '中規模', 'メガソーラー'] }),
    E('bat', '蓄電施設', '昼の電気を蓄え、高い時間帯に売る', { rev: 0.06, cov: 3, mix: POWER, imp: 0.6 }),
    E('grid', '送電設備', '送電の損失と出力の抑制を減らす', { rev: 0.02, gm: 0.01, cov: 4, mix: POWER }),
  ],
  power: [
    C('plant', '発電所（ガス火力）', '燃料を燃やして発電する。燃料価格の影響を受ける', { mix: POWER, imp: 0.4 }),
    C('renew', '再生可能エネルギー発電所', '燃料がいらない発電所。能力は小さいが原価が低い', { cost: 1.1, cap: 0.6, gmAdj: 0.12, fixedK: 0.5, staffK: 0.3, mix: SOLAR, imp: 0.6 }),
    E('bat', '蓄電施設', '需要の少ない時間の電気を蓄え、多い時間に回す', { rev: 0.025, gm: 0.01, cov: 2, mix: POWER, imp: 0.6 }),
    E('grid', '送電設備', '送電網を増強し、損失と調達の費用を下げる', { gm: 0.015, cov: 2, mix: POWER }),
  ],
  shipping: [
    C('ship', '船舶', '資源・コンテナを運ぶ船', { mix: SHIP, imp: 0.3, label: ['中型船', '大型船', '超大型船'] }),
    E('term', '港湾ターミナル', '専用の岸壁と荷役設備で、待ち時間と費用を減らす', { gm: 0.02, cov: 4, mix: [0.3, 0.3, 0.36, 0.04] }),
    E('eco', '省燃費改修', '船体と機関を改修し、燃料費を下げる', { gm: 0.025, cov: 2, mix: MACHINE, sizes: false }),
  ],
  airline: [
    C('plane', '機材', '旅客機・貨物機', { mix: SHIP, imp: 0.85, label: ['小型機', '中型機', '大型機'] }),
    E('mro', '整備施設', '整備を自社で行い、外注費と欠航を減らす', { gm: 0.015, cov: 4, mix: PLANT }),
    E('resv', '予約・発券システム', '自社サイトでの販売を増やし、手数料を減らす', { rev: 0.02, cov: 6, sizes: false }),
  ],
  space: [
    C('prog', '開発プログラム', 'ロケット・衛星の開発と運用', { mix: LAB, imp: 0.3 }),
    C('plant', '衛星製造工場', '衛星を量産する工場', { cost: 0.9, cap: 0.8, gmAdj: -0.02, mix: PLANT, imp: 0.3 }),
    R('lab', '研究開発施設', '打ち上げの成功率と衛星の性能を上げる', { q: 6, cov: 2 }),
  ],
  pharma: [
    C('plant', '医薬品製造工場', '承認された医薬品を製造する工場（研究開発の成果を売上にする）', { mix: PLANT, imp: 0.3 }),
    R('lab', '研究所', '新薬の候補を探し、開発の成功率を上げる', { q: 7, cov: 3 }),
    E('qa', '品質管理・治験センター', '品質試験と治験を自社で行い、外注費と遅れを減らす', { gm: 0.02, rev: 0.01, cov: 3, mix: LAB }),
  ],
  // ===== 金融 =====
  bank: [
    C('branch', '支店', '預金と融資の窓口', { mix: [0.3, 0.4, 0.25, 0.05], label: ['小型店舗', '標準店舗', '旗艦店'] }),
    E('core', 'サーバー設備（勘定系）', '口座と取引を処理する中核のシステム。事務の人員を減らす', { cut: 0.1, gm: 0.015, cov: 4, mix: DC }),
    E('pay', '決済システム', 'スマートフォン決済・振込の仕組み。手数料の収入が増える', { rev: 0.03, cov: 5, sizes: false }),
  ],
  securities: [
    C('office', '営業店', '顧客の資産相談と注文の受付', { mix: OFFICE }),
    E('trade', '取引システム', 'ネット取引の処理能力を上げ、取引量を増やす', { rev: 0.03, cov: 4 }),
    E('srv', 'サーバー設備', '注文処理を自社で行い、システム費用と人員を下げる', { gm: 0.015, cut: 0.05, cov: 4, mix: DC }),
  ],
  insurance: [
    C('office', '営業・引受拠点', '保険の販売と引受けの拠点', { mix: OFFICE }),
    E('claims', '保険金支払いシステム', '査定と支払いを自動化し、人員を減らす', { cut: 0.12, cov: 3 }),
    E('data', 'データ分析基盤', 'リスクの見積もりを細かくし、保険料の取りすぎ・取り漏れを減らす', { gm: 0.015, cov: 3 }),
  ],
  invest: [
    C('office', '投資拠点（オフィス）', '投資先を探して管理するチーム', { mix: OFFICE }),
    E('data', '投資分析システム', '投資先の分析を速くし、運用の成果を上げる', { rev: 0.04, cov: 3, sizes: false }),
  ],
  am: [
    C('office', '運用拠点', '運用担当者が働く拠点', { mix: OFFICE }),
    E('sys', '運用システム', '売買と報告を自動化し、運用できる資産と効率を上げる', { rev: 0.03, cut: 0.08, cov: 3 }),
  ],
};

/** 効率化・研究開発の費用と維持費を、効果の大きさから決める（効果が十分に及ぶとき約5〜6年で回収） */
function derive(d: FirmIndDef, x: RawDef): Body {
  const o: Body = { ...x.o };
  if (x.role === 'cap' || !d.unitCost) return o;
  const unitRev = d.unitRev * (d.base ?? 1);
  const cov = o.cov ?? 3;
  const benefit = x.role === 'eff'
    ? cov * (unitRev * ((o.gm ?? 0) + (o.rev ?? 0) * d.gm) + (o.cut ?? 0) * d.staff * d.wage)
    : cov * unitRev * ((o.q ?? 5) / 200) * d.gm;
  const pay = x.role === 'rd' ? 6 : 5;
  o.cost = Math.max(0.05, Math.round((benefit * pay / d.unitCost) * 100) / 100);
  // 維持費は効果の12%、人員は効果1億円あたり2人（業種の拠点の人員を上限）
  o.fixedK = d.fixed > 0 ? Math.round((benefit * 0.12 / d.fixed) * 1000) / 1000 : 0;
  o.staffK = d.staff > 0 ? Math.round(Math.min(1, (benefit / 1e8) * 2 / d.staff) * 1000) / 1000 : 0;
  return o;
}

export const FAC_DEFS: FacDef[] = Object.entries(RAW).flatMap(([ind, xs]) => xs.map((x) => ({ id: `${ind}.${x.id}`, name: x.name, role: x.role, desc: x.desc, ind: ind as FirmIndId, ...derive(FIRM_IND[ind as FirmIndId], x) })));
export const FAC_MAP: Record<string, FacDef> = Object.fromEntries(FAC_DEFS.map((d) => [d.id, d]));
export const facsOf = (ind: FirmIndId): FacDef[] => FAC_DEFS.filter((d) => d.ind === ind);
export const sizeLabel = (d: FacDef, z: FacSize) => d.label?.[z] ?? SIZE_NAME[z];

/** 国内の建設地（すべて架空の都市）：地価・賃金・需要の倍率（全国平均＝1）。需要の倍率は店舗・金融など人が来る業種に強く効く */
export interface Loc { id: string; name: string; land: number; wage: number; dem: number; note: string }
export const DOM_LOCS: Loc[] = [
  { id: '蒼都', name: '蒼都（首都圏）', land: 2.4, wage: 1.12, dem: 1.12, note: '需要は最も大きいが、地価と人件費が高い' },
  { id: '浪華', name: '浪華', land: 1.5, wage: 1.05, dem: 1.06, note: '大きな商業圏。地価はやや高い' },
  { id: '名古城', name: '名古城', land: 1.15, wage: 1.02, dem: 1.03, note: '製造業が集まる。費用と需要の釣り合いが良い' },
  { id: '湊川', name: '湊川', land: 0.9, wage: 0.98, dem: 0.99, note: '港に近い。物流・製造に向く' },
  { id: '博多浦', name: '博多浦', land: 0.85, wage: 0.96, dem: 1.0, note: '人口が伸びている地方の中心都市' },
  { id: '杜の都', name: '杜の都', land: 0.75, wage: 0.95, dem: 0.97, note: '地価が安く、需要は平均よりやや小さい' },
  { id: '白鷺', name: '白鷺', land: 0.6, wage: 0.93, dem: 0.95, note: '郊外。土地が広く安いが、人の集まる業種には不利' },
  { id: '北都', name: '北都', land: 0.55, wage: 0.92, dem: 0.93, note: '地価と人件費が最も安い。冬の建設はやや長い' },
];
export const DOM_LOC_MAP: Record<string, Loc> = Object.fromEntries(DOM_LOCS.map((l) => [l.id, l]));
