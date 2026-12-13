// ベンチャー投資のデータ定義（業種・段階・名前の部品）。数値はゲーム独自の調整値（現実の統計ではない）
import type { SectorId } from '../types';
import type { IndustryId } from '../wx/types';
import type { AttrKey, Stage, VSec } from './types';

export const MONTH = 20;
export const YEAR = 240;
/** 企業価値の基準（L=0 のときの価値）。プレシードの投資前評価額の目安 */
export const VBASE = 2.0e8;

export interface SecDef {
  id: VSec;
  name: string;
  short: string;
  /** 株式市場のセクター・世界経済の産業（景気・ブームの連動先と、上場したときの区分） */
  sector: SectorId;
  ind: IndustryId;
  /** 誕生の重み */
  w: number;
  /** 毎月の成長の平均・ばらつき（潜在値 L に対して） */
  mu: number;
  sig: number;
  /** 研究開発型（長い赤字のあとの技術革新が起きやすい・失敗も大きい） */
  deep: number;
  /** 売上が立ち始める段階 */
  revFrom: Stage;
  /** 売上に対する評価額の倍率（目安） */
  ps: number;
  /** 毎月の資金流出の倍率 */
  burn: number;
  /** 買収されやすさ */
  ma: number;
  /** 国の得意な産業のタグ（世界の国のデータ） */
  tags: string[];
  /** 政府の補助金が出やすい */
  sub: boolean;
  hue: number;
  desc: string[];
}

export const SECS: SecDef[] = [
  { id: 'ai', name: 'AI・人工知能', short: 'AI', sector: 'ai', ind: 'ai', w: 1.7, mu: 0.004, sig: 0.17, deep: 0.3, revFrom: 1, ps: 22, burn: 1.2, ma: 1.2, tags: ['semi', 'elec', 'fin'], sub: false, hue: 265,
    desc: ['業務文書を自動で作る生成AI', '工場の検品を自動化する画像認識AI', '医師の診断を補助するAI', '企業向けのAIエージェント基盤', '小型で動く言語モデルの開発', 'コールセンター向けの音声AI'] },
  { id: 'semi', name: '半導体', short: '半導体', sector: 'semi', ind: 'chipdesign', w: 0.55, mu: 0.003, sig: 0.16, deep: 0.6, revFrom: 2, ps: 14, burn: 1.6, ma: 1.1, tags: ['semi', 'elec'], sub: true, hue: 200,
    desc: ['省電力のAI向けチップの設計', '光で通信する半導体の開発', '次世代パワー半導体の材料', 'チップの設計を自動化するソフト', '先端パッケージ技術の開発'] },
  { id: 'robot', name: 'ロボット・フィジカルAI', short: 'ロボット', sector: 'robotics', ind: 'robotics', w: 0.7, mu: 0.003, sig: 0.16, deep: 0.5, revFrom: 2, ps: 12, burn: 1.4, ma: 1.0, tags: ['mach', 'auto', 'elec'], sub: false, hue: 30,
    desc: ['人型の汎用作業ロボット', '倉庫の仕分けロボット', '介護を手伝うロボット', '建設現場の自動化ロボット', '飲食店の調理ロボット'] },
  { id: 'space', name: '宇宙開発', short: '宇宙', sector: 'space', ind: 'space', w: 0.35, mu: 0.002, sig: 0.18, deep: 0.8, revFrom: 3, ps: 16, burn: 1.9, ma: 0.7, tags: ['aero', 'mach', 'elec'], sub: true, hue: 230,
    desc: ['小型ロケットの打ち上げサービス', '地球を観測する小型衛星', '宇宙ごみの除去', '月面の探査車と輸送', '衛星通信のネットワーク'] },
  { id: 'bio', name: 'バイオテクノロジー', short: 'バイオ', sector: 'biotech', ind: 'biotech', w: 0.85, mu: 0.002, sig: 0.19, deep: 0.9, revFrom: 4, ps: 18, burn: 1.5, ma: 1.4, tags: ['pharma', 'chem'], sub: false, hue: 140,
    desc: ['遺伝子治療の新薬の開発', 'がんの早期発見の血液検査', '細胞を培養して作る食品', '新しい抗体医薬の開発', '微生物で素材を作る技術'] },
  { id: 'med', name: '医療・製薬', short: '医療', sector: 'pharma', ind: 'pharma', w: 0.8, mu: 0.003, sig: 0.15, deep: 0.6, revFrom: 2, ps: 10, burn: 1.1, ma: 1.3, tags: ['pharma'], sub: false, hue: 170,
    desc: ['オンライン診療のサービス', '在宅で使える医療機器', '病院の業務を効率化するソフト', '希少疾患の治療薬の開発', '手術を支援する医療機器'] },
  { id: 'fin', name: 'フィンテック', short: 'フィンテック', sector: 'finance', ind: 'software', w: 1.1, mu: 0.004, sig: 0.15, deep: 0.1, revFrom: 1, ps: 12, burn: 1.0, ma: 1.2, tags: ['fin'], sub: false, hue: 45,
    desc: ['スマホで使う決済サービス', '中小企業向けのオンライン融資', '個人向けの資産運用アプリ', '海外送金の低コスト化', '会計と請求書の自動化'] },
  { id: 'cyber', name: 'サイバーセキュリティ', short: 'セキュリティ', sector: 'cyber', ind: 'cyber', w: 0.75, mu: 0.004, sig: 0.14, deep: 0.2, revFrom: 1, ps: 14, burn: 1.0, ma: 1.5, tags: ['elec', 'fin'], sub: false, hue: 0,
    desc: ['不正アクセスを検知するAI', '企業のパスワードをなくす認証', 'クラウドの設定ミスを見つける', '工場の制御システムの防御', '量子計算に強い暗号'] },
  { id: 'renew', name: '再生可能エネルギー', short: '再エネ', sector: 'energy', ind: 'renew', w: 0.7, mu: 0.003, sig: 0.14, deep: 0.4, revFrom: 2, ps: 8, burn: 1.3, ma: 0.9, tags: ['energy', 'chem'], sub: true, hue: 100,
    desc: ['次世代の太陽電池', '大型の蓄電池システム', '洋上風力の設計と保守', 'グリーン水素の製造', '電力の需要を調整するソフト'] },
  { id: 'nuke', name: '原子力・核融合', short: '核融合', sector: 'energy', ind: 'nuclear', w: 0.22, mu: 0.001, sig: 0.17, deep: 1.0, revFrom: 4, ps: 20, burn: 2.0, ma: 0.5, tags: ['energy', 'mach'], sub: true, hue: 300,
    desc: ['小型の核融合炉の開発', '小型モジュール原子炉', '核融合炉の部品と材料', '使用済み燃料の処理技術'] },
  { id: 'game', name: 'ゲーム・エンターテインメント', short: 'エンタメ', sector: 'consumer', ind: 'entertainment', w: 0.8, mu: 0.002, sig: 0.17, deep: 0.1, revFrom: 1, ps: 6, burn: 0.9, ma: 1.1, tags: ['tour', 'retail', 'elec'], sub: false, hue: 330,
    desc: ['スマホ向けの対戦ゲーム', 'VRのライブ配信', 'アニメの制作と配信', 'クリエイターの収益化サービス', 'ファン向けのコミュニティアプリ'] },
  { id: 'mob', name: '物流・自動運転', short: '物流', sector: 'logistics', ind: 'logistics', w: 0.7, mu: 0.003, sig: 0.15, deep: 0.4, revFrom: 2, ps: 7, burn: 1.4, ma: 1.0, tags: ['logi', 'auto', 'mach'], sub: false, hue: 20,
    desc: ['自動運転トラックの開発', 'ドローンでの配送', '配送の手配を自動化するソフト', '電気自動車の充電網', '倉庫の空きを貸し借りするサービス'] },
  { id: 'agri', name: '農業テクノロジー', short: '農業', sector: 'food', ind: 'agri', w: 0.5, mu: 0.002, sig: 0.14, deep: 0.3, revFrom: 2, ps: 6, burn: 1.0, ma: 0.9, tags: ['agri', 'food'], sub: true, hue: 90,
    desc: ['屋内で野菜を育てる植物工場', '農薬を減らすドローン', '代替たんぱく質の食品', '土の状態を測るセンサー', '漁業の養殖を自動化'] },
  { id: 'quantum', name: '量子コンピューター', short: '量子', sector: 'semi', ind: 'cloud', w: 0.22, mu: 0.001, sig: 0.18, deep: 1.0, revFrom: 4, ps: 24, burn: 1.8, ma: 0.8, tags: ['semi', 'elec'], sub: true, hue: 250,
    desc: ['量子コンピューターの本体の開発', '量子計算のクラウドサービス', '量子向けのソフトウェア', '量子センサーの開発'] },
  { id: 'ec', name: 'EC・インターネットサービス', short: 'EC・ネット', sector: 'startup', ind: 'software', w: 1.3, mu: 0.003, sig: 0.15, deep: 0.05, revFrom: 1, ps: 6, burn: 1.0, ma: 1.2, tags: ['ecom', 'retail'], sub: false, hue: 350,
    desc: ['中古品の売買アプリ', '飲食店の予約と注文', '企業向けの人材マッチング', '動画で買い物できるEC', '学習アプリ', '旅行の予約サービス'] },
];
export const SEC: Record<VSec, SecDef> = Object.fromEntries(SECS.map((x) => [x.id, x])) as Record<VSec, SecDef>;

export interface StageDef {
  st: Stage;
  name: string;
  short: string;
  /** この段階に入るために必要な投資前評価額（下限の目安） */
  min: number;
  /** 調達で新しく発行する株の割合（投資後の持分に対して） */
  dil: number;
  /** 次の調達までの月数の目安 */
  months: number;
  /** 個人投資家が入れる割合（ラウンドの額に対して）と最低額 */
  alloc: number;
  minTicket: number;
  /** 社員数の目安 */
  emp: number;
  note: string;
}
export const STAGES: StageDef[] = [
  { st: 0, name: 'プレシード', short: 'PS', min: 0, dil: 0.15, months: 9, alloc: 0.3, minTicket: 50e4, emp: 4, note: '創業直後。極めて高リスク' },
  { st: 1, name: 'シード', short: 'S', min: 3.5e8, dil: 0.18, months: 11, alloc: 0.2, minTicket: 100e4, emp: 12, note: '製品・サービスの開発段階' },
  { st: 2, name: 'シリーズA', short: 'A', min: 10e8, dil: 0.2, months: 12, alloc: 0.1, minTicket: 500e4, emp: 40, note: '事業の本格化' },
  { st: 3, name: 'シリーズB', short: 'B', min: 30e8, dil: 0.18, months: 13, alloc: 0.06, minTicket: 1000e4, emp: 120, note: '市場の拡大' },
  { st: 4, name: 'シリーズC', short: 'C', min: 90e8, dil: 0.15, months: 14, alloc: 0.04, minTicket: 3000e4, emp: 350, note: '海外進出・大規模な成長' },
  { st: 5, name: 'プレIPO', short: 'PI', min: 250e8, dil: 0.1, months: 10, alloc: 0.03, minTicket: 5000e4, emp: 800, note: '上場の準備段階' },
];
export const STAGE_NAME = STAGES.map((x) => x.name);
/** 上場の条件（推定評価額の下限）と、上場で新しく発行する株の割合 */
export const IPO_MIN = 120e8;
export const IPO_DIL = 0.12;
/** ユニコーン（推定評価額1,500億円＝約10億ドル以上） */
export const UNICORN = 1500e8;

export const ATTR_NAME: Record<AttrKey, string> = {
  tech: '技術力', ceo: '経営者の能力', mkt: '市場の成長性', moat: '競争優位性', fin: '財務健全性',
  raise: '資金調達能力', rnd: '研究開発能力', monet: '収益化能力', fame: '知名度', fraud: '不正・経営破綻リスク',
};
/** 調査の段階ごとに分かる項目・費用（推定評価額に対する割合と下限）・日数・誤差 */
export const RESEARCH = [
  null,
  { name: '簡易調査', keys: ['tech', 'ceo', 'mkt'] as AttrKey[], rate: 0.001, min: 10e4, max: 300e4, days: 3, err: 16, flag: 0.3 },
  { name: '詳細調査', keys: ['tech', 'ceo', 'mkt', 'moat', 'fin', 'monet', 'rnd', 'raise'] as AttrKey[], rate: 0.003, min: 50e4, max: 1500e4, days: 8, err: 10, flag: 0.6 },
  { name: '専門家による精査', keys: ['tech', 'ceo', 'mkt', 'moat', 'fin', 'monet', 'rnd', 'raise', 'fraud'] as AttrKey[], rate: 0.008, min: 150e4, max: 5000e4, days: 16, err: 6, flag: 0.85 },
] as const;

// ---- 名前の部品（架空）
export const NAME_A = ['ネオ', 'アストラ', 'クオン', 'ルミナ', 'ヴェル', 'ノヴァ', 'オルビ', 'セレス', 'ゼフィ', 'カイロ', 'ミライ', 'ソラ', 'アオイ', 'ヒカリ', 'リンク', 'フォトン', 'ヘリオ', 'テラ', 'アルカ', 'エクサ', 'イオ', 'ベクタ', 'シグマ', 'ラティス', 'プリズ', 'コア', 'ナミ', 'ハルカ', 'ユニ', 'オーロ', 'ピクス', 'マグナ', 'ストラ', 'グラフ', 'フラクタ', 'ソルト', 'ビット', 'モノ', 'リード', 'ポラリ'];
export const NAME_B = ['リス', 'ア', 'ト', 'ン', 'ム', 'ラ', 'ス', 'ド', 'ル', 'ナ', 'クス', 'ティ', 'ロ', 'ジー', 'オ', ''];
export const NAME_SUF: Record<VSec, string[]> = {
  ai: ['AI', 'インテリジェンス', 'ラボ', 'マインド', 'テクノロジーズ'],
  semi: ['セミコンダクター', 'シリコン', 'デバイス', 'チップス'],
  robot: ['ロボティクス', 'ダイナミクス', 'オートメーション', 'メカニクス'],
  space: ['スペース', 'オービタル', 'エアロスペース', 'ローンチ'],
  bio: ['バイオ', 'セラピューティクス', 'ジェノミクス', 'バイオサイエンス'],
  med: ['メディカル', 'ヘルス', 'ケア', 'ファーマ'],
  fin: ['ペイ', 'ファイナンス', 'キャピタル', 'マネー'],
  cyber: ['セキュリティ', 'ガード', 'シールド', 'ディフェンス'],
  renew: ['エナジー', 'パワー', 'ソーラー', 'グリッド'],
  nuke: ['フュージョン', 'ニュークリア', 'リアクター'],
  game: ['ゲームス', 'スタジオ', 'エンターテインメント', 'メディア'],
  mob: ['モビリティ', 'ロジスティクス', 'ドライブ', 'デリバリー'],
  agri: ['アグリ', 'ファーム', 'フーズ', 'ハーベスト'],
  quantum: ['クオンタム', 'キュービット', 'コンピューティング'],
  ec: ['マーケット', 'ネット', 'ストア', 'ドットコム', 'アプリ'],
};
export const FAM_JP = ['佐伯', '高森', '水野', '藤崎', '神谷', '早川', '桐生', '宮下', '野口', '白石', '三浦', '黒田', '倉田', '岸本', '西園', '片桐', '真壁', '柏木', '杉浦', '有村'];
export const GIV_JP = ['蒼', '陽菜', '湊', '結衣', '颯太', '美咲', '悠真', '凛', '大和', '彩', '拓海', '真央', '健', '千尋', '航', '玲奈'];
export const FAM_W = ['カーター', 'リー', 'ノヴァク', 'シルバ', 'パテル', 'ミュラー', 'デュボワ', 'キム', 'チェン', 'ハルトマン', 'オコンクォ', 'ロッシ', 'ハンセン', 'ナザロフ', 'グエン', 'メンデス', 'シャー', 'ベルク'];
export const GIV_W = ['エマ', 'リアム', 'ソフィア', 'ノア', 'アリア', 'ルーカス', 'マヤ', 'イーサン', 'レイラ', 'ダニエル', 'ゾーイ', 'アダム', 'ニーナ', 'オマール', 'サラ', 'ヨナス'];
export const LEADS = ['大手VC', '海外の大手VC', '事業会社のCVC', '政府系ファンド', '有名エンジェル投資家', '大学発ベンチャーファンド', '成長株ファンド', '年金基金', '銀行系VC', '外資系の投資会社'];
export const BUYERS = ['大手IT企業', '同業の大手', '海外の大手企業', '大手商社', '投資ファンド', '大手メーカー', '総合電機メーカー', '大手製薬会社', '大手金融グループ'];
