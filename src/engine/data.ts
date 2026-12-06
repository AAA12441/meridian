import type { CycleState, SectorId } from './types';

export interface SectorDef {
  id: SectorId;
  name: string;
  risk: number;
  vol: number;        // 日次ボラティリティ基準
  basePE: number;
  cycleBeta: number;  // 景気への感応度
  rateSens: number;   // 金利感応度（正=利上げで不利）
  oilSens: number;    // 資源価格感応度（正=原油高で有利）
  growth: number;     // 長期成長率（年率）
  hue: number;
  feature: string;
}

export const SECTORS: SectorDef[] = [
  { id: 'infra', name: '公共インフラ', risk: 1, vol: 0.008, basePE: 15, cycleBeta: 0.35, rateSens: 0.6, oilSens: -0.1, growth: 0.02, hue: 205, feature: '安定性が高い' },
  { id: 'food', name: '食品・生活必需品', risk: 1, vol: 0.009, basePE: 18, cycleBeta: 0.25, rateSens: 0.3, oilSens: -0.2, growth: 0.03, hue: 35, feature: '不況に強い' },
  { id: 'pharma', name: '医薬品', risk: 2, vol: 0.013, basePE: 20, cycleBeta: 0.4, rateSens: 0.3, oilSens: 0, growth: 0.05, hue: 160, feature: '研究開発イベント' },
  { id: 'finance', name: '金融', risk: 3, vol: 0.017, basePE: 11, cycleBeta: 1.2, rateSens: -0.6, oilSens: 0, growth: 0.04, hue: 220, feature: '金利・景気に連動' },
  { id: 'realestate', name: '不動産', risk: 3, vol: 0.018, basePE: 14, cycleBeta: 1.1, rateSens: 1.4, oilSens: 0, growth: 0.04, hue: 15, feature: '金利の影響が大きい' },
  { id: 'energy', name: 'エネルギー', risk: 3, vol: 0.019, basePE: 10, cycleBeta: 0.9, rateSens: 0.2, oilSens: 1.2, growth: 0.03, hue: 45, feature: '資源価格に連動' },
  { id: 'cyber', name: 'サイバーセキュリティ', risk: 3, vol: 0.02, basePE: 30, cycleBeta: 0.8, rateSens: 0.7, oilSens: 0, growth: 0.14, hue: 265, feature: '中長期的な成長' },
  { id: 'semi', name: '半導体', risk: 4, vol: 0.026, basePE: 24, cycleBeta: 1.5, rateSens: 0.8, oilSens: -0.1, growth: 0.12, hue: 190, feature: '需要と景気に敏感' },
  { id: 'ai', name: 'AI・テクノロジー', risk: 4, vol: 0.028, basePE: 38, cycleBeta: 1.4, rateSens: 1.0, oilSens: 0, growth: 0.2, hue: 250, feature: '成長性と変動率が高い' },
  { id: 'robotics', name: 'ロボティクス', risk: 4, vol: 0.027, basePE: 30, cycleBeta: 1.3, rateSens: 0.9, oilSens: 0, growth: 0.15, hue: 175, feature: '新技術の影響が大きい' },
  { id: 'biotech', name: 'バイオテクノロジー', risk: 5, vol: 0.038, basePE: 45, cycleBeta: 1.1, rateSens: 1.0, oilSens: 0, growth: 0.18, hue: 130, feature: '研究結果で急騰・急落' },
  { id: 'space', name: '宇宙開発', risk: 5, vol: 0.04, basePE: 50, cycleBeta: 1.3, rateSens: 1.0, oilSens: -0.2, growth: 0.22, hue: 280, feature: '打ち上げ結果や大型契約' },
  { id: 'startup', name: '新興企業', risk: 5, vol: 0.045, basePE: 40, cycleBeta: 1.6, rateSens: 1.2, oilSens: 0, growth: 0.3, hue: 330, feature: '急成長・倒産リスク' },
  // 世界経済の拡張で追加したセクター（主に海外企業）
  { id: 'auto', name: '自動車・EV', risk: 3, vol: 0.02, basePE: 12, cycleBeta: 1.3, rateSens: 0.8, oilSens: -0.2, growth: 0.05, hue: 0, feature: '景気・為替・資源価格に敏感' },
  { id: 'industrial', name: '資本財・重工業', risk: 2, vol: 0.015, basePE: 18, cycleBeta: 1.1, rateSens: 0.5, oilSens: -0.1, growth: 0.04, hue: 25, feature: '設備投資と受注に連動' },
  { id: 'consumer', name: '小売・外食・レジャー', risk: 2, vol: 0.014, basePE: 22, cycleBeta: 0.8, rateSens: 0.5, oilSens: -0.15, growth: 0.04, hue: 340, feature: '消費者の購買力に連動' },
  { id: 'materials', name: '資源・素材', risk: 3, vol: 0.021, basePE: 10, cycleBeta: 1.2, rateSens: 0.2, oilSens: 0.3, growth: 0.02, hue: 55, feature: '商品価格に連動' },
  { id: 'logistics', name: '物流・海運', risk: 3, vol: 0.02, basePE: 13, cycleBeta: 1.2, rateSens: 0.4, oilSens: -0.5, growth: 0.03, hue: 195, feature: '貿易量と燃料費に左右される' },
  { id: 'telecom', name: '通信・ネットワーク', risk: 2, vol: 0.016, basePE: 20, cycleBeta: 0.8, rateSens: 0.6, oilSens: 0, growth: 0.06, hue: 230, feature: 'データ通信量の増加に連動' },
];

export const SECTOR_MAP = Object.fromEntries(SECTORS.map((s) => [s.id, s])) as Record<SectorId, SectorDef>;

export interface CycleDef {
  name: string;
  drift: number;      // 市場全体の日次ドリフト（対数）
  volMult: number;
  sentiment: number;
  gdp: number;
  minDays: number;
  next: { s: CycleState; w: number }[];
  // セクター別の追加ドリフト（日次）
  bias: Partial<Record<SectorId, number>>;
  tone: 'pos' | 'neg' | 'neu';
}

export const CYCLES: Record<CycleState, CycleDef> = {
  expansion: { name: '景気拡大', drift: 0.0007, volMult: 0.95, sentiment: 0.3, gdp: 2.4, minDays: 50, tone: 'pos',
    next: [{ s: 'boom', w: 4 }, { s: 'slowdown', w: 3 }, { s: 'bubble', w: 1 }],
    bias: { semi: 0.0004, ai: 0.0004, robotics: 0.0003, finance: 0.0002 } },
  boom: { name: '好景気', drift: 0.0011, volMult: 0.9, sentiment: 0.55, gdp: 3.6, minDays: 35, tone: 'pos',
    next: [{ s: 'slowdown', w: 4 }, { s: 'bubble', w: 2 }, { s: 'expansion', w: 2 }],
    bias: { finance: 0.0004, realestate: 0.0004, semi: 0.0005, startup: 0.0006, food: -0.0002 } },
  bubble: { name: '投資バブル', drift: 0.0022, volMult: 1.25, sentiment: 0.9, gdp: 3.2, minDays: 25, tone: 'pos',
    next: [{ s: 'bust', w: 1 }],
    bias: { ai: 0.0016, startup: 0.002, space: 0.0012, biotech: 0.001, realestate: 0.0008, infra: -0.0004 } },
  bust: { name: 'バブル崩壊', drift: -0.0042, volMult: 2.0, sentiment: -0.85, gdp: -0.5, minDays: 18, tone: 'neg',
    next: [{ s: 'recession', w: 3 }, { s: 'crisis', w: 1 }],
    bias: { ai: -0.0025, startup: -0.003, space: -0.002, realestate: -0.0015, infra: 0.0012, food: 0.0012 } },
  slowdown: { name: '景気後退', drift: -0.0004, volMult: 1.15, sentiment: -0.2, gdp: 0.8, minDays: 40, tone: 'neg',
    next: [{ s: 'recession', w: 3 }, { s: 'recovery', w: 2 }, { s: 'crisis', w: 1 }],
    bias: { infra: 0.0004, food: 0.0005, pharma: 0.0003, semi: -0.0005, finance: -0.0003 } },
  recession: { name: '不況', drift: -0.0012, volMult: 1.4, sentiment: -0.5, gdp: -1.2, minDays: 40, tone: 'neg',
    next: [{ s: 'recovery', w: 4 }, { s: 'crisis', w: 1 }],
    bias: { infra: 0.0008, food: 0.001, pharma: 0.0006, startup: -0.0015, realestate: -0.0008, semi: -0.0008 } },
  crisis: { name: '金融危機', drift: -0.0035, volMult: 2.3, sentiment: -0.95, gdp: -3.0, minDays: 20, tone: 'neg',
    next: [{ s: 'recession', w: 2 }, { s: 'recovery', w: 1 }],
    bias: { finance: -0.0035, realestate: -0.0025, startup: -0.003, food: 0.0008, infra: 0.0006 } },
  recovery: { name: '景気回復', drift: 0.0014, volMult: 1.1, sentiment: 0.1, gdp: 1.6, minDays: 40, tone: 'pos',
    next: [{ s: 'expansion', w: 5 }, { s: 'slowdown', w: 1 }],
    bias: { finance: 0.0006, semi: 0.0006, robotics: 0.0005, realestate: 0.0005, startup: 0.0008 } },
};

type Row = [ticker: string, name: string, desc: string, price: number, sharesM: number, revenueOku: number, margin: number, growth: number, div: number, health: number];

const C: Record<SectorId, Row[]> = {
  infra: [
    ['AQPW', 'アクアライン電力', '湾岸都市圏に電力を供給する総合電力会社。送配電網の長期契約が収益の柱。', 2180, 820, 21000, 0.08, 0.015, 0.034, 5],
    ['MRDX', '蒼穹水道ホールディングス', '上下水道の運営と浄水プラントの保守を担う。', 3420, 210, 6800, 0.11, 0.02, 0.029, 5],
    ['HAYA', 'はやぶさロジスティクス', 'コンビニ向けの共同配送と冷凍物流を担う物流大手。', 1980, 0, 9600, 0.06, 0.05, 0.026, 4],
    ['GRDL', 'グリッドリンク通信網', '都市間光ファイバー網と地下共同溝を保有する通信インフラ企業。', 1560, 640, 9200, 0.14, 0.03, 0.031, 4],
  ],
  food: [
    ['HKNM', '穂乃実フーズ', '冷凍食品と即席麺の国内最大手。新興国にも工場を展開。', 4120, 180, 8400, 0.09, 0.03, 0.024, 5],
    ['SIRB', '白鳥飲料', '炭酸飲料とミネラルウォーターのブランドを多数持つ飲料メーカー。', 2890, 260, 6100, 0.12, 0.025, 0.027, 4],
    ['KOMY', 'こめやマート', '郊外型スーパーとドラッグストアのチェーンを運営。', 1740, 300, 11200, 0.04, 0.035, 0.019, 4],
    ['AOBA', 'あおば流通ホールディングス', 'コンビニと食品スーパーを全国展開する小売チェーン。', 2860, 0, 18000, 0.045, 0.04, 0.022, 4],
    ['TERA', 'テラファーム', '垂直農法による野菜の生産と、植物性たんぱく食品を手がける。', 980, 150, 1300, 0.06, 0.09, 0.008, 3],
  ],
  pharma: [
    ['SEIK', '清輝製薬', '循環器と糖尿病領域に強い大手製薬。ブロックバスター薬を2品保有。', 5640, 240, 14800, 0.21, 0.04, 0.026, 5],
    ['MIRA', 'ミライ創薬', '抗がん剤の後期臨床パイプラインを複数持つ中堅製薬。', 3280, 140, 3900, 0.15, 0.07, 0.014, 4],
    ['HKRI', 'ひかりジェネリック', '後発医薬品の製造販売。薄利だが販売数量は安定。', 1420, 120, 2600, 0.08, 0.03, 0.022, 4],
  ],
  finance: [
    ['TKGN', '東環銀行', '首都圏を地盤とするメガバンク。法人融資と市場部門が二本柱。', 1280, 2400, 78000, 0.24, 0.03, 0.038, 4],
    ['NXSC', 'ネクサス証券', 'オンライン証券と投資銀行業務を展開。相場の活況で収益が伸びる。', 2150, 380, 4200, 0.28, 0.05, 0.03, 3],
    ['QPAY', 'キューペイ決済', '店舗向けキャッシュレス決済の大手。加盟店手数料が収益源。', 3540, 0, 2400, 0.22, 0.14, 0.008, 4],
    ['KRSN', '暁損害保険', '自動車・火災保険を中心とする損害保険大手。', 4380, 200, 9800, 0.11, 0.025, 0.032, 4],
  ],
  realestate: [
    ['SKYT', 'スカイタワー不動産', '都心の超高層オフィスと商業施設を開発・賃貸する。', 3060, 420, 7600, 0.22, 0.04, 0.025, 3],
    ['HBRR', 'ハーバーレジデンス', '湾岸エリアのタワーマンション分譲に特化したデベロッパー。', 1880, 260, 3800, 0.14, 0.05, 0.03, 3],
    ['LGPK', 'ロジパーク・リート', '物流倉庫を保有・運用する不動産投資法人。高配当が特徴。', 920, 600, 1100, 0.52, 0.04, 0.048, 4],
  ],
  energy: [
    ['ORIX', 'オリエント石油', '原油の開発・精製・販売を一貫して行う石油元売り。', 2640, 700, 38000, 0.06, 0.01, 0.04, 4],
    ['HLIO', 'ヘリオス・ソーラー', '大規模太陽光発電所と蓄電池事業を展開する再エネ企業。', 1720, 310, 2900, 0.12, 0.12, 0.012, 3],
    ['KAIR', '海嶺ガス開発', '洋上ガス田の権益を持ち、LNGを国内電力会社へ販売する。', 3360, 240, 7200, 0.17, 0.03, 0.036, 3],
  ],
  cyber: [
    ['SHLD', 'シールドコア', '企業向け侵入検知と脅威分析のクラウドサービスを提供。', 6820, 90, 1900, 0.19, 0.16, 0.004, 4],
    ['KAGI', '鍵屋セキュリティ', '生体認証と暗号鍵管理のハードウェアを製造する。', 2470, 110, 1400, 0.14, 0.12, 0.009, 4],
    ['ZERO', 'ゼロトラスト・ラボ', '政府機関向けにゼロトラスト型ネットワークを構築する新鋭。', 4150, 60, 620, 0.08, 0.24, 0, 3],
  ],
  semi: [
    ['NMIC', 'ナノミクロン', '先端ロジック半導体の受託製造。最先端プロセスで世界上位。', 12400, 260, 26000, 0.27, 0.13, 0.009, 4],
    ['KSTL', '結晶シリコン工業', 'シリコンウェハーと特殊ガスを供給する素材メーカー。', 3780, 180, 5200, 0.18, 0.08, 0.017, 4],
    ['PHTN', 'フォトンリソ', '露光装置と検査装置の開発。受注残の増減で株価が大きく動く。', 8900, 120, 6400, 0.24, 0.15, 0.007, 3],
    ['MEMO', 'メモリアル電子', 'DRAMとNANDフラッシュの大手。市況の波が激しい。', 2260, 560, 18000, 0.12, 0.07, 0.012, 3],
  ],
  ai: [
    ['SYNP', 'シナプス・インテリジェンス', '大規模言語モデルを企業向けに提供するAIプラットフォーム企業。', 15800, 110, 5400, 0.2, 0.34, 0, 4],
    ['QNTM', 'クオンタム演算', 'AI学習用データセンターと量子計算機の研究開発。', 7320, 140, 3900, 0.11, 0.28, 0, 3],
    ['MIKR', 'みくろソフト工房', '業務アプリとクラウド会計ソフトを提供するSaaS企業。', 4480, 160, 2800, 0.23, 0.17, 0.006, 4],
    ['VISN', 'ヴィジョンアイ', '画像認識AIと自動運転向けセンサー解析を手がける。', 2960, 130, 1100, 0.04, 0.3, 0, 3],
  ],
  robotics: [
    ['AXIS', 'アクシス・ロボティクス', '産業用ロボットアームの世界大手。自動車・電子工場向けが主力。', 9600, 150, 7800, 0.17, 0.11, 0.011, 4],
    ['HANA', 'はなまるオートメーション', '介護・物流向けサービスロボットを開発。', 2340, 120, 1200, 0.06, 0.22, 0, 3],
    ['RKTC', '冷機テック', '冷蔵ショーケースと店舗向け補充ロボットを製造する。', 2650, 0, 3100, 0.11, 0.09, 0.012, 4],
    ['KINE', 'キネティクス', '人型ロボットと精密アクチュエーターを開発する研究開発型企業。', 5180, 80, 540, -0.05, 0.4, 0, 2],
  ],
  biotech: [
    ['GENE', 'ジーンフロンティア', '遺伝子治療薬の開発。臨床試験の結果が株価を左右する。', 3820, 90, 380, -0.2, 0.35, 0, 2],
    ['CELL', 'セルリバース', 'iPS細胞を使った再生医療の実用化を目指すバイオ企業。', 1650, 140, 220, -0.35, 0.4, 0, 2],
    ['NOVA', 'ノヴァ抗体医薬', '抗体医薬の創薬基盤を持ち、大手製薬と共同開発契約を結ぶ。', 4740, 70, 900, 0.09, 0.25, 0, 3],
  ],
  space: [
    ['ORBT', 'オービタル・ダイナミクス', '小型ロケットの打ち上げサービスと衛星製造を行う。', 6280, 100, 1600, 0.03, 0.38, 0, 3],
    ['STLR', 'ステラリンク', '低軌道衛星による通信サービスを世界展開中。', 3140, 220, 2100, -0.08, 0.45, 0, 2],
    ['TSKI', '月面資源開発', '月面探査機と資源採掘技術を開発する宇宙ベンチャー。', 1980, 90, 140, -0.6, 0.5, 0, 2],
  ],
  startup: [
    ['PAYZ', 'ペイゼロ', '手数料無料のスマホ決済アプリ。利用者は急増中だが赤字が続く。', 1240, 160, 420, -0.18, 0.6, 0, 2],
    ['NEKO', 'ネコノミクス', 'ペット向けD2Cブランドとサブスク配送を手がける。', 860, 110, 260, 0.02, 0.45, 0, 2],
    ['DRON', 'ドローン配送便', '都市部でドローン配送網を構築するベンチャー。', 2120, 70, 90, -0.9, 0.7, 0, 1],
    ['METV', 'メタバース横丁', '仮想空間の商店街プラットフォーム。話題性は高いが収益化は途上。', 540, 300, 180, -0.4, 0.55, 0, 1],
  ],
  // 追加セクターの国内企業はなし（海外企業は src/engine/wx/companies.ts）
  auto: [], industrial: [], consumer: [], materials: [], logistics: [], telecom: [],
};

export const COMPANY_SEEDS = C;

/**
 * v12.4 で追加した国内の高配当企業。既存の新規ゲームの企業ID（c0..）がずれないよう、
 * セクター順の本表とは別に持ち、本表のあとに続けて番号を振る。プロフィールは wx/companies_div.ts。
 */
export const COMPANY_SEEDS_EXTRA: [SectorId, Row][] = [
  ['telecom', ['ZTEL', '瑞穂電信ホールディングス', '全国の光回線と携帯網を持つ通信最大手。設備投資は重いが収入は安定し、増配を続ける。', 1550, 900, 130000, 0.14, 0.01, 0.034, 4]],
  ['telecom', ['SRNT', 'ソラネット通信', '携帯通信に電気・決済を組み合わせた会員事業。20年以上増配している。', 4400, 1100, 57000, 0.18, 0.02, 0.032, 4]],
  ['food', ['ASNG', '朝凪たばこ産業', '国内唯一のたばこ製造会社で、売上の大半は海外。利益の多くを配当に回すが、規制と為替の影響を受ける。', 4300, 1800, 31000, 0.27, 0.02, 0.046, 4]],
  ['finance', ['TFGR', '帝都フィナンシャル・グループ', '国内最大の銀行グループ。金利上昇で利益が伸びるが、金融危機では減配の可能性がある。', 1900, 12000, 90000, 0.3, 0.03, 0.032, 4]],
  ['finance', ['SKFG', '蒼環フィナンシャルグループ', '法人取引とカード事業に強い大手銀行。累進配当を掲げる。', 3600, 4000, 60000, 0.3, 0.03, 0.035, 4]],
  ['finance', ['KMNS', '海門火災海上ホールディングス', '損害保険の最大手。海外の専門保険の比率が高い。大きな災害の年は利益が減る。', 5600, 1900, 70000, 0.12, 0.03, 0.03, 4]],
  ['materials', ['YSHC', '八洲商事', '資源から食品まで扱う総合商社。資源価格で利益が大きく変わるが、減配しない方針を掲げる。', 2900, 4000, 220000, 0.05, 0.02, 0.035, 4]],
  ['materials', ['TYBS', '大洋物産', '鉄鉱石とエネルギーの権益が利益の柱の総合商社。', 3100, 2800, 140000, 0.06, 0.02, 0.04, 4]],
  ['consumer', ['IJSH', '一条商事', '生活消費分野に強い総合商社。資源への依存が小さく、利益が安定している。', 7500, 1450, 140000, 0.06, 0.04, 0.026, 4]],
  ['logistics', ['NRKS', '日輪汽船', 'コンテナ船・自動車船の大手海運。運賃が高い年は大きく配当し、低い年は大きく減らす。', 5200, 430, 26000, 0.12, 0.01, 0.06, 3]],
  ['logistics', ['MYKS', '湊洋汽船', 'ばら積み船とLNG船の海運会社。利益に連動して配当が上下する。', 4800, 360, 17000, 0.12, 0.01, 0.065, 3]],
  ['realestate', ['SORE', '蒼都オフィス・リート投資法人', '首都中心部のオフィスビルを保有する不動産投資法人。賃料収入のほぼ全額を分配する。', 96000, 1.8, 900, 0.5, 0.02, 0.042, 4]],
];

/** 国内企業の行（本表をセクター順に並べたあと、追加分を続ける） */
export function domesticRows(): [SectorId, Row][] {
  const out: [SectorId, Row][] = [];
  for (const sec of SECTORS) for (const row of C[sec.id]) out.push([sec.id, row]);
  return out.concat(COMPANY_SEEDS_EXTRA);
}

/** 倒産後に再上場する新興企業の名前候補 */
export const IPO_NAMES: [string, string, string][] = [
  ['FLUX', 'フラックス・モビリティ', '電動キックボードのシェアリングを運営する。'],
  ['HIVE', 'ハイブワークス', 'フリーランス向けの業務管理アプリを提供する。'],
  ['BLOO', 'ブルームバイオ', '微生物を使った代替素材を開発する。'],
  ['KOTO', 'ことのは翻訳', 'リアルタイム音声翻訳デバイスを販売する。'],
  ['ZENB', 'ゼンバランス', 'メンタルヘルスと睡眠改善のアプリを運営する。'],
  ['GRVT', 'グラビティ・ゲームズ', 'スマホ向けのオンラインゲームを開発する。'],
  ['SORA', 'そらいろ電池', '全固体電池のスタートアップ。量産化に挑む。'],
  ['MOSS', 'モスファクトリー', '屋上緑化と建物の温度管理システムを手がける。'],
];

export const RANKS: { min: number; name: string }[] = [
  { min: 0, name: '初心者' },
  { min: 1_000_000, name: '個人投資家' },
  { min: 5_000_000, name: '中級投資家' },
  { min: 10_000_000, name: '上級投資家' },
  { min: 50_000_000, name: '富裕層' },
  { min: 100_000_000, name: '億万長者' },
  { min: 1_000_000_000, name: '大富豪' },
  { min: 10_000_000_000, name: '財閥' },
  { min: 100_000_000_000, name: '金融帝王' },
  { min: 1_000_000_000_000, name: '世界経済の支配者' },
];

export function rankIndexFor(total: number): number {
  let idx = 0;
  for (let i = 0; i < RANKS.length; i++) if (total >= RANKS[i].min) idx = i;
  return idx;
}

export const DIFFICULTY = {
  easy: { name: 'やさしい', feeRate: 0.0005, minFee: 50, volMult: 0.8, newsMult: 0.8, crisisMult: 0.5, impactMult: 0.7 },
  normal: { name: 'ふつう', feeRate: 0.001, minFee: 100, volMult: 1, newsMult: 1, crisisMult: 1, impactMult: 1 },
  hard: { name: 'むずかしい', feeRate: 0.002, minFee: 200, volMult: 1.25, newsMult: 1.3, crisisMult: 1.8, impactMult: 1.4 },
} as const;

export const START_CASH = 1_000_000;
/** 選べる開始資金（新しいゲームを始めるとき） */
export const START_OPTIONS = [
  { cash: 1_000_000, name: '100万円', desc: 'ふつうの始まり。少しずつ増やしていく' },
  { cash: 50_000_000, name: '5,000万円', desc: '起業や不動産にすぐ挑戦できる' },
  { cash: 300_000_000, name: '3億円', desc: '最初から大きな投資・会社経営ができる' },
] as const;
/** 売買単位（1株から売買できる） */
export const TRADE_UNIT = 1;
/** 1銘柄・1日あたりに売買できる上限（平均出来高に対する割合） */
export const DAILY_BUY_SHARE = 0.1;
export const DAILY_SELL_SHARE = 0.25;
/** 1銘柄あたりの保有上限（発行済株式数に対する割合。大量保有報告ライン） */
export const MAX_OWNERSHIP = 0.05;
/** 譲渡益・配当にかかる税率（所得税15.315%＋住民税5%） */
export const TAX_RATE = 0.20315;
/** 呼値の単位（東証の標準的な呼値を簡略化） */
export function tickSize(p: number): number {
  return p <= 3000 ? 1 : p <= 5000 ? 5 : p <= 30000 ? 10 : p <= 50000 ? 50 : p <= 300000 ? 100 : 500;
}
/** 制限値幅（東証の呼値・値幅制限表を簡略化） */
export function priceLimit(prev: number): number {
  const t: [number, number][] = [[100, 30], [200, 50], [500, 80], [700, 100], [1000, 150], [1500, 300], [2000, 400], [3000, 500], [5000, 700], [7000, 1000], [10000, 1500], [15000, 3000], [20000, 4000], [30000, 5000], [50000, 7000], [70000, 10000], [100000, 15000]];
  for (const [lim, w] of t) if (prev < lim) return w;
  return Math.round(prev * 0.15);
}
export const TICKS_PER_DAY = 8;
export const DAYS_PER_QUARTER = 60;
export const DAYS_PER_YEAR = 240;
export const MAX_CANDLES = 360;
export const MAX_TICKS = 240;
/** チャート用の基準時刻（2040-01-01 UTC） */
export const EPOCH = 2208988800;
