// スキルの定義（データ駆動。ここに1行足せばスキルが増える）
// レベルは0〜100。次のレベルに必要な経験値は 10×1.06^L（高レベルほど重い）。
// 1時間の集中した学習（効率1.0）で経験値10。→ Lv20≈37時間、Lv40≈155時間、Lv60≈530時間、Lv80≈1750時間、Lv100≈5600時間

export type SkillCat = 'it' | 'biz' | 'work' | 'pro';
export type SkillId =
  | 'itbasic' | 'prog' | 'network' | 'cloud' | 'security' | 'ai' | 'data' | 'db' | 'electronics' | 'mech'
  | 'finance' | 'invest' | 'econ' | 'corpfin' | 'accounting' | 'mgmt' | 'risk' | 'marketing' | 'realestate' | 'law'
  | 'sales' | 'service' | 'negotiation' | 'comm' | 'leadership' | 'pm' | 'office' | 'logistics' | 'inventory' | 'store'
  | 'medicine' | 'pharmacy' | 'architecture' | 'design' | 'video' | 'english' | 'chinese' | 'math' | 'stats' | 'research';

export interface SkillDef {
  id: SkillId;
  name: string;
  cat: SkillCat;
  /** スキルツリー上の前提（前提スキルが Lv10 以上で「習得可能」） */
  pre: SkillId[];
  desc: string;
  /** アイコンの図柄（SVGで描く） */
  glyph: 'chip' | 'code' | 'net' | 'cloud' | 'shield' | 'brain' | 'chart' | 'db' | 'bolt' | 'gear' | 'yen' | 'candle' | 'globe' | 'ledger' | 'calc'
    | 'crown' | 'scale' | 'mega' | 'house' | 'gavel' | 'hand' | 'smile' | 'handshake' | 'chat' | 'flag' | 'kanban' | 'doc' | 'truck' | 'box' | 'store'
    | 'cross' | 'pill' | 'ruler' | 'pen' | 'film' | 'en' | 'zh' | 'sigma' | 'bell' | 'flask';
}

export const SKILL_CAT_NAME: Record<SkillCat, string> = { it: 'IT・技術', biz: '金融・経営', work: 'ビジネス・実務', pro: '専門・その他' };

export const SKILL_DEFS: SkillDef[] = [
  // IT・技術
  { id: 'itbasic', name: 'IT基礎', cat: 'it', pre: [], glyph: 'chip', desc: 'パソコン・OS・情報セキュリティの基本。IT系の入口' },
  { id: 'prog', name: 'プログラミング', cat: 'it', pre: ['itbasic'], glyph: 'code', desc: 'プログラムを設計・実装・テストする力' },
  { id: 'network', name: 'ネットワーク', cat: 'it', pre: ['itbasic'], glyph: 'net', desc: 'ルーター・スイッチ・通信プロトコルの設計と運用' },
  { id: 'cloud', name: 'クラウド', cat: 'it', pre: ['network', 'prog'], glyph: 'cloud', desc: 'クラウド基盤の構築・自動化・コスト管理' },
  { id: 'security', name: 'サイバーセキュリティ', cat: 'it', pre: ['network'], glyph: 'shield', desc: '攻撃の手口と防御、インシデント対応' },
  { id: 'db', name: 'データベース', cat: 'it', pre: ['prog'], glyph: 'db', desc: 'データの設計・SQL・性能チューニング' },
  { id: 'data', name: 'データ分析', cat: 'it', pre: ['db', 'stats'], glyph: 'chart', desc: 'データを集計・可視化し、意思決定に使う' },
  { id: 'ai', name: 'AI・機械学習', cat: 'it', pre: ['data', 'math'], glyph: 'brain', desc: '機械学習モデルの構築・評価・運用' },
  { id: 'electronics', name: '電子工学', cat: 'it', pre: ['math'], glyph: 'bolt', desc: '回路・半導体・電子機器の設計' },
  { id: 'mech', name: '機械工学', cat: 'it', pre: ['math'], glyph: 'gear', desc: '機械・設備・ロボットの設計と保守' },
  // 金融・経営
  { id: 'finance', name: '金融知識', cat: 'biz', pre: [], glyph: 'yen', desc: '金利・債券・銀行・保険など金融の仕組み' },
  { id: 'invest', name: '株式投資', cat: 'biz', pre: ['finance'], glyph: 'candle', desc: '企業価値の評価と銘柄分析' },
  { id: 'econ', name: '経済分析', cat: 'biz', pre: ['finance'], glyph: 'globe', desc: '景気・金利・為替・物価の読み解き' },
  { id: 'accounting', name: '会計', cat: 'biz', pre: ['office'], glyph: 'ledger', desc: '簿記・財務諸表の作成と読解' },
  { id: 'corpfin', name: '財務', cat: 'biz', pre: ['accounting', 'finance'], glyph: 'calc', desc: '資金調達・投資判断・企業財務' },
  { id: 'risk', name: 'リスク管理', cat: 'biz', pre: ['invest', 'stats'], glyph: 'scale', desc: '損失の見積もりと分散・ヘッジ' },
  { id: 'marketing', name: 'マーケティング', cat: 'biz', pre: ['sales'], glyph: 'mega', desc: '市場調査・商品企画・集客' },
  { id: 'realestate', name: '不動産', cat: 'biz', pre: ['finance'], glyph: 'house', desc: '物件評価・賃貸経営・不動産取引' },
  { id: 'law', name: '法律', cat: 'biz', pre: ['office'], glyph: 'gavel', desc: '契約・会社法・労働法などの法務' },
  { id: 'mgmt', name: '経営管理', cat: 'biz', pre: ['leadership', 'corpfin'], glyph: 'crown', desc: '組織運営・戦略立案・経営判断' },
  // ビジネス・実務
  { id: 'comm', name: 'コミュニケーション', cat: 'work', pre: [], glyph: 'chat', desc: '伝える力・聞く力。面接にも効く' },
  { id: 'service', name: '接客', cat: 'work', pre: [], glyph: 'smile', desc: 'お客様対応・クレーム対応' },
  { id: 'office', name: '事務処理', cat: 'work', pre: [], glyph: 'doc', desc: '書類作成・表計算・正確な事務' },
  { id: 'sales', name: '営業', cat: 'work', pre: ['comm'], glyph: 'hand', desc: '提案・商談・顧客開拓' },
  { id: 'negotiation', name: '交渉', cat: 'work', pre: ['comm'], glyph: 'handshake', desc: '条件の調整と合意形成' },
  { id: 'leadership', name: 'リーダーシップ', cat: 'work', pre: ['comm'], glyph: 'flag', desc: 'チームを率いて成果を出す力' },
  { id: 'pm', name: 'プロジェクト管理', cat: 'work', pre: ['leadership'], glyph: 'kanban', desc: '計画・進捗・リスク・予算の管理' },
  { id: 'inventory', name: '在庫管理', cat: 'work', pre: ['office'], glyph: 'box', desc: '発注・棚卸・廃棄の抑制' },
  { id: 'logistics', name: '物流管理', cat: 'work', pre: ['inventory'], glyph: 'truck', desc: '配送・倉庫・サプライチェーンの最適化' },
  { id: 'store', name: '店舗経営', cat: 'work', pre: ['service', 'inventory'], glyph: 'store', desc: '売場づくり・シフト・店舗の損益管理' },
  // 専門・その他
  { id: 'math', name: '数学', cat: 'pro', pre: [], glyph: 'sigma', desc: '解析・線形代数・論理的思考' },
  { id: 'stats', name: '統計学', cat: 'pro', pre: ['math'], glyph: 'bell', desc: '確率・推定・検定・回帰' },
  { id: 'research', name: '研究開発', cat: 'pro', pre: ['stats'], glyph: 'flask', desc: '仮説・実験・論文。新しい知見を生む力' },
  { id: 'medicine', name: '医学', cat: 'pro', pre: [], glyph: 'cross', desc: '診断・治療の知識。医師・看護師に必須' },
  { id: 'pharmacy', name: '薬学', cat: 'pro', pre: ['medicine'], glyph: 'pill', desc: '薬の作用・調剤・服薬指導' },
  { id: 'architecture', name: '建築', cat: 'pro', pre: ['math'], glyph: 'ruler', desc: '建物の設計・構造・施工管理' },
  { id: 'design', name: 'デザイン', cat: 'pro', pre: [], glyph: 'pen', desc: 'グラフィック・UI・Web のデザイン' },
  { id: 'video', name: '動画制作', cat: 'pro', pre: ['design'], glyph: 'film', desc: '撮影・編集・モーショングラフィックス' },
  { id: 'english', name: '英語', cat: 'pro', pre: [], glyph: 'en', desc: 'ビジネス英語。海外勤務・外資系に必要' },
  { id: 'chinese', name: '中国語', cat: 'pro', pre: [], glyph: 'zh', desc: 'ビジネス中国語。華龍・翠海の企業で有利' },
];

export const SKILL_MAP = Object.fromEntries(SKILL_DEFS.map((d) => [d.id, d])) as Record<SkillId, SkillDef>;
export const SKILL_IDS = SKILL_DEFS.map((d) => d.id);

export const XP_PER_HOUR = 10;
export const MAX_LEVEL = 100;

/** レベル L から L+1 に必要な経験値 */
export const xpToNext = (L: number) => Math.round(10 * Math.pow(1.06, L));

/** レベル L に到達するまでの累計経験値 */
export function xpForLevel(L: number): number {
  let t = 0;
  for (let i = 0; i < Math.min(L, MAX_LEVEL); i++) t += xpToNext(i);
  return t;
}
const XP_TABLE: number[] = Array.from({ length: MAX_LEVEL + 1 }, (_, i) => xpForLevel(i));

/** 累計経験値からレベル（0〜100） */
export function levelOf(xp: number): number {
  let lo = 0, hi = MAX_LEVEL;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (XP_TABLE[m] <= xp) lo = m; else hi = m - 1; }
  return lo;
}
/** レベル内の進み具合 0..1 */
export function levelProgress(xp: number): number {
  const L = levelOf(xp);
  if (L >= MAX_LEVEL) return 1;
  return (xp - XP_TABLE[L]) / (XP_TABLE[L + 1] - XP_TABLE[L]);
}
export const xpAt = (L: number) => XP_TABLE[Math.max(0, Math.min(MAX_LEVEL, L))];

export const TIERS: { min: number; name: string }[] = [
  { min: 0, name: '未経験' }, { min: 10, name: '入門' }, { min: 20, name: '初級' }, { min: 40, name: '中級' },
  { min: 60, name: '上級' }, { min: 80, name: '専門家' }, { min: 95, name: 'マスター' },
];
export function tierOf(L: number) { let t = TIERS[0]; for (const x of TIERS) if (L >= x.min) t = x; return t; }
