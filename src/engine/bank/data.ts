// 銀行・金融システム（v27）の設定値。数値はゲーム独自の設定（現実の銀行の数値を参考に簡略化したもの）。
// ・銀行は BANK_DEFS に1行。id は変えない（セーブに保存される）。不動産ローンの3行（mirai・wangan・himawari）は estate/data.ts の BANKS と同じ銀行
// ・国は実在、銀行名・地名は架空。上場している銀行は既存の銘柄（ticker）に結びつける
import type { CountryId } from '../wx/types';

export type BankKind = 'major' | 'regional' | 'net' | 'invest' | 'foreign';
export const BANK_KIND_NAME: Record<BankKind, string> = { major: '大手銀行', regional: '地方銀行', net: 'ネット銀行', invest: '投資銀行', foreign: '海外銀行' };
export const BANK_KIND_DESC: Record<BankKind, string> = {
  major: '安定性が高く、大きな金額の融資に対応します。金利は控えめ、審査はやや厳しめです',
  regional: '地域の中小企業や個人事業への融資に強く、相談に乗ってもらいやすい銀行です',
  net: '店舗を持たないので手数料が安く、預金金利が比較的高めです。大口の融資は苦手です',
  invest: '大企業の資金調達・上場の支援・M&Aの融資が中心です。個人向けの商品は少なめです',
  foreign: '外貨預金と海外事業の融資に対応します。外貨預金は預金保険の対象外です',
};

export interface BankDef {
  id: string;
  name: string;
  kind: BankKind;
  /** 種類の中の呼び名（信託銀行・信用金庫など） */
  sub?: string;
  cty: CountryId;
  desc: string;
  /** 結びつける上場銘柄のティッカー（あれば） */
  ticker?: string;
  /** 規模：総資産（円） */
  size: number;
  /** 経営の積極性（0.6〜1.6。高いほど貸出を伸ばすが、景気悪化で不良債権が増えやすい） */
  risk: number;
  /** 経費率（総資産に対する年率%） */
  cost: number;
  /** 手数料収入（総資産に対する年率%） */
  feeRate: number;
  /** 初期の自己資本比率（%） */
  car0: number;
  /** 預金金利の上乗せ（%ポイント） */
  depAdd: number;
  /** 貸出金利の上乗せ（%ポイント。個人向け） */
  lendAdd: number;
  /** 審査の厳しさ（0〜1。高いほど厳しい） */
  strict: number;
  /** 振込・繰上返済などの手数料の水準（円・1回） */
  fee: number;
  /** 扱う商品（なければすべて） */
  products?: { dep?: DepKind[]; loan?: LoanKind[] };
  /** 最初はなく、銀行が減ったときに新しく設立される */
  reserve?: boolean;
}

const T = 1e12; // 1兆円
export const BANK_DEFS: BankDef[] = [
  { id: 'teito', name: '帝都銀行', kind: 'major', cty: 'mizuho', ticker: 'TFGR', desc: '国内最大の銀行グループの中核銀行。全国に支店があり、大企業との取引が多い', size: 260 * T, risk: 0.9, cost: 0.55, feeRate: 0.22, car0: 13.5, depAdd: 0, lendAdd: 0.1, strict: 0.7, fee: 5_500 },
  { id: 'toukan', name: '東環銀行', kind: 'major', cty: 'mizuho', ticker: 'TKGN', desc: '首都圏を地盤とする大手銀行。法人融資と市場部門が二本柱', size: 180 * T, risk: 1.0, cost: 0.6, feeRate: 0.2, car0: 12.5, depAdd: 0, lendAdd: 0.15, strict: 0.65, fee: 5_500 },
  { id: 'soukan', name: '蒼環銀行', kind: 'major', cty: 'mizuho', ticker: 'SKFG', desc: '法人取引とカード事業に強い大手銀行', size: 150 * T, risk: 1.05, cost: 0.6, feeRate: 0.26, car0: 12.8, depAdd: 0.005, lendAdd: 0.15, strict: 0.6, fee: 5_500 },
  { id: 'mirai', name: 'みらい中央銀行', kind: 'major', cty: 'mizuho', desc: '大手都市銀行。金利は低いが審査が厳しい（不動産ローンも扱う）', size: 120 * T, risk: 0.85, cost: 0.58, feeRate: 0.18, car0: 13, depAdd: 0, lendAdd: 0, strict: 0.8, fee: 5_500 },
  { id: 'wangan', name: '湾岸信託銀行', kind: 'major', sub: '信託銀行', cty: 'mizuho', desc: '不動産融資と資産運用に強い信託銀行', size: 70 * T, risk: 1.2, cost: 0.65, feeRate: 0.32, car0: 12, depAdd: 0.01, lendAdd: 0.35, strict: 0.5, fee: 3_300 },
  { id: 'asagiri', name: '朝霧銀行', kind: 'regional', sub: '地方銀行', cty: 'mizuho', desc: '朝霧・春日野を地盤とする地方銀行。地元の中小企業と個人事業への融資が得意', size: 9 * T, risk: 1.15, cost: 0.75, feeRate: 0.12, car0: 10.5, depAdd: 0.01, lendAdd: 0.5, strict: 0.4, fee: 3_300 },
  { id: 'himawari', name: 'ひまわり信用金庫', kind: 'regional', sub: '信用金庫', cty: 'mizuho', desc: '地域密着の信用金庫。頭金が少なくても相談に乗る（不動産ローンも扱う）', size: 3 * T, risk: 1.3, cost: 0.85, feeRate: 0.1, car0: 9.8, depAdd: 0.02, lendAdd: 0.9, strict: 0.3, fee: 2_200 },
  { id: 'lumina', name: 'ルミナネット銀行', kind: 'net', cty: 'mizuho', desc: 'スマートフォンで完結するネット銀行。手数料が安く、預金金利が高め', size: 12 * T, risk: 1.0, cost: 0.3, feeRate: 0.15, car0: 11, depAdd: 0.08, lendAdd: 0.2, strict: 0.55, fee: 0, products: { loan: ['personal', 'auto', 'card', 'edu'] } },
  { id: 'pocket', name: 'ポケットバンク', kind: 'net', cty: 'mizuho', desc: '若い世代に人気のネット銀行。キャンペーン金利で預金を集める', size: 5 * T, risk: 1.25, cost: 0.32, feeRate: 0.2, car0: 10, depAdd: 0.12, lendAdd: 0.6, strict: 0.35, fee: 0, products: { loan: ['personal', 'card'] } },
  { id: 'nexus', name: 'ネクサス・キャピタル銀行', kind: 'invest', cty: 'mizuho', ticker: 'NXSC', desc: 'ネクサス証券グループの投資銀行。大企業の資金調達・上場の支援・M&Aの融資が中心', size: 8 * T, risk: 1.35, cost: 0.9, feeRate: 1.1, car0: 14, depAdd: 0.03, lendAdd: 0.4, strict: 0.6, fee: 11_000, products: { dep: ['ordinary', 'time'], loan: ['personal'] } },
  { id: 'atlas', name: 'アトラス・ナショナル銀行', kind: 'foreign', cty: 'armelia', desc: 'アメリカの大手銀行の日本支店。米ドルの預金と海外事業の融資に強い', size: 300 * T, risk: 1.0, cost: 0.6, feeRate: 0.3, car0: 13, depAdd: 0, lendAdd: 0.4, strict: 0.7, fee: 4_400, products: { loan: ['personal'] } },
  { id: 'hansa', name: 'ハンザ・コメルツ銀行', kind: 'foreign', cty: 'eisen', desc: 'ドイツの銀行の日本支店。ユーロの預金と欧州向けの融資を扱う', size: 160 * T, risk: 1.1, cost: 0.65, feeRate: 0.25, car0: 12, depAdd: 0, lendAdd: 0.45, strict: 0.7, fee: 4_400, products: { loan: ['personal'] } },
  { id: 'marina', name: 'マリーナ・アジア銀行', kind: 'foreign', cty: 'meridia', desc: 'シンガポールの銀行の日本支店。アジア通貨の預金と東南アジアへの融資に強い', size: 70 * T, risk: 1.1, cost: 0.55, feeRate: 0.3, car0: 13.5, depAdd: 0, lendAdd: 0.45, strict: 0.65, fee: 4_400, products: { loan: ['personal'] } },
  // 予備：同じ種類の銀行がなくなったときに新しく設立される
  { id: 'sorairo', name: 'そらいろ銀行', kind: 'net', cty: 'mizuho', desc: '大手の通信会社が設立したネット銀行', size: 4 * T, risk: 1.0, cost: 0.3, feeRate: 0.18, car0: 12, depAdd: 0.1, lendAdd: 0.3, strict: 0.5, fee: 0, products: { loan: ['personal', 'auto', 'card', 'edu'] }, reserve: true },
  { id: 'wakaba', name: 'わかば地域銀行', kind: 'regional', sub: '地方銀行', cty: 'mizuho', desc: '破綻した銀行の受け皿として地元の企業が出資して設立した地方銀行', size: 3 * T, risk: 0.9, cost: 0.8, feeRate: 0.12, car0: 12, depAdd: 0.02, lendAdd: 0.6, strict: 0.45, fee: 2_200, reserve: true },
  { id: 'hokuto', name: '北斗銀行', kind: 'major', cty: 'mizuho', desc: '複数の銀行の統合で生まれた大手銀行', size: 90 * T, risk: 0.9, cost: 0.6, feeRate: 0.2, car0: 13, depAdd: 0, lendAdd: 0.1, strict: 0.65, fee: 5_500, reserve: true },
];
export const BANK_DEF: Record<string, BankDef> = Object.fromEntries(BANK_DEFS.map((b) => [b.id, b]));

// ===== 預金 =====
export type DepKind = 'ordinary' | 'time' | 'fx';
export const DEP_NAME: Record<DepKind, string> = { ordinary: '普通預金', time: '定期預金', fx: '外貨預金' };
export const DEP_DESC: Record<DepKind, string> = {
  ordinary: 'いつでも出し入れできる口座。金利は低め。利息は毎月1日に現金で受け取ります',
  time: '期間を決めて預ける預金。金利は預けた日のまま固定。満期前に解約すると普通預金の金利になります',
  fx: '外国のお金で預ける預金。金利は高めのこともあるが、円高になると円での価値が減ります。預金保険の対象外',
};
/** 定期預金の期間（か月） */
export const TIME_TERMS = [1, 3, 6, 12, 36, 60] as const;
/** 外貨定期の期間（か月） */
export const FX_TERMS = [0, 1, 3, 6, 12] as const;
export const termLabel = (m: number) => (m === 0 ? '普通（いつでも）' : m >= 12 ? `${m / 12}年` : `${m}か月`);
/** 扱う外貨（国の id。為替は世界経済の値） */
export const FX_CCYS: CountryId[] = ['armelia', 'eisen', 'albion', 'ocia', 'meridia', 'alpina'];
/** 預金保険で保護される上限（1つの銀行ごと・円の預金の元本と利息） */
export const INSURED_LIMIT = 10_000_000;
/** 利子にかかる税（源泉分離課税） */
export const INTEREST_TAX = 0.20315;
/** 1つの銀行に作れる定期預金・外貨預金の数（全体で） */
export const MAX_DEPOSITS = 40;
/** 最低預入額 */
export const MIN_DEPOSIT = 10_000;

// ===== 個人向け融資 =====
export type LoanKind = 'personal' | 'auto' | 'edu' | 'card' | 'housing' | 'estate';
export const LOAN_NAME: Record<LoanKind, string> = { personal: '個人ローン（フリーローン）', auto: '自動車ローン', edu: '教育ローン', card: 'カードローン', housing: '住宅ローン', estate: '不動産投資ローン' };
export interface LoanProd {
  kind: LoanKind;
  desc: string;
  /** 政策金利に足す基準の上乗せ（%ポイント。信用スコア・銀行で上下） */
  base: number;
  /** 最短・最長（か月） */
  minM: number; maxM: number;
  /** 借入上限（円） */
  max: number;
  /** 年収に対する上限の倍率 */
  incMult: number;
  /** 担保・保証がない（総量の上限に数える） */
  unsecured: boolean;
  /** 不動産の画面で申し込む（物件が担保） */
  viaEstate?: boolean;
}
export const LOAN_PRODS: LoanProd[] = [
  { kind: 'personal', desc: '使いみちが自由なローン。担保は不要だが金利は高め', base: 5.5, minM: 6, maxM: 120, max: 10_000_000, incMult: 0.33, unsecured: true },
  { kind: 'auto', desc: '自動車の購入資金。使いみちが決まっている分、金利は低め', base: 2.4, minM: 12, maxM: 120, max: 10_000_000, incMult: 0.6, unsecured: false },
  { kind: 'edu', desc: '学校・講座の学費。学校に在学中か入学が決まっているときに借りられる', base: 1.9, minM: 12, maxM: 180, max: 5_000_000, incMult: 1, unsecured: false },
  { kind: 'card', desc: '限度額の範囲でいつでも借りて返せる。毎月の最低返済は残高の3%', base: 9.5, minM: 1, maxM: 1, max: 5_000_000, incMult: 0.33, unsecured: true },
  { kind: 'housing', desc: '物件を担保にした長期のローン。不動産の画面で物件を選んで申し込みます', base: 0.6, minM: 60, maxM: 420, max: 100e8, incMult: 0, unsecured: false, viaEstate: true },
  { kind: 'estate', desc: '賃貸物件の購入資金。家賃収入も返済能力に数えます。不動産の画面で申し込みます', base: 1.2, minM: 60, maxM: 420, max: 100e8, incMult: 0, unsecured: false, viaEstate: true },
];
export const LOAN_PROD: Record<LoanKind, LoanProd> = Object.fromEntries(LOAN_PRODS.map((p) => [p.kind, p])) as Record<LoanKind, LoanProd>;
/** 遅延損害金（年率%） */
export const LATE_RATE = 14.6;
/** 個人の無担保の借入（個人ローン・カードローン）の合計は年収のこの割合まで（総量の上限） */
export const UNSECURED_CAP = 1 / 3;
/** 同時に借りられる件数 */
export const MAX_LOANS = 8;
/** 連続で延滞すると債務不履行（期限の利益の喪失）になる回数 */
export const DEFAULT_AFTER = 3;
/** 貸出金利の下限：預金金利の最高値よりこれだけ高い（借りて預けて増やすことはできない） */
export const LEND_FLOOR_GAP = 1.0;

// ===== 法人向け融資 =====
export type CorpKind = 'startup' | 'capex' | 'working' | 'expand' | 'rd' | 'property' | 'ma' | 'emergency';
export interface CorpProd { kind: CorpKind; name: string; desc: string; add: number; months: number; /** 上限の目安（審査で決まる上限に対する倍率） */ capMult: number; guarantee?: boolean }
export const CORP_PRODS: CorpProd[] = [
  { kind: 'startup', name: '創業融資', desc: '設立から2年以内の会社向け。代表者の個人保証つき', add: 0.3, months: 84, capMult: 1, guarantee: true },
  { kind: 'capex', name: '設備投資融資', desc: '工場・店舗・機械などの設備の購入資金。返済期間が長い', add: 0.2, months: 120, capMult: 1.2 },
  { kind: 'working', name: '運転資金融資', desc: '仕入れ・人件費など日々の支払いの資金。期間は短め', add: 0.4, months: 36, capMult: 0.6 },
  { kind: 'expand', name: '事業拡大融資', desc: '新しい拠点や事業への進出の資金', add: 0.5, months: 84, capMult: 1 },
  { kind: 'rd', name: '研究開発融資', desc: '新しい製品・技術の開発資金。成果が不確かなので金利は高め', add: 0.9, months: 84, capMult: 0.6 },
  { kind: 'property', name: '不動産取得融資', desc: '事業用の土地・建物の購入資金。担保があるので金利は低め', add: 0.0, months: 240, capMult: 1.4 },
  { kind: 'ma', name: 'M&A向け融資', desc: '他社の買収資金。買収先の利益も返済原資に数える', add: 0.8, months: 84, capMult: 1.3 },
  { kind: 'emergency', name: '緊急支援融資', desc: '災害・不況・資金繰りの悪化への緊急の融資。上限は小さいが審査は緩め', add: -0.2, months: 60, capMult: 0.4, guarantee: true },
];
export const CORP_PROD: Record<CorpKind, CorpProd> = Object.fromEntries(CORP_PRODS.map((p) => [p.kind, p])) as Record<CorpKind, CorpProd>;

/** 格付け（銀行） */
export const B_RATINGS = ['AAA', 'AA', 'A', 'BBB', 'BB', 'B', 'CCC'] as const;
export type BRating = (typeof B_RATINGS)[number];
export type BankStatus = 'ok' | 'watch' | 'stress' | 'run' | 'failed' | 'merged';
export const STATUS_NAME: Record<BankStatus, string> = { ok: '健全', watch: '要注意', stress: '経営不安', run: '取り付け騒ぎ', failed: '破綻', merged: '合併で消滅' };
