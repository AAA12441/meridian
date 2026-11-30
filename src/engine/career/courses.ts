// 講座（オンライン講座・資格対策講座・社会人講座）。教育機関・講師はすべて架空。
// 受講料を払っただけではスキルは上がらない。学習時間を使って進め、修了時に追加の経験値が入る。
// 講座ごとに「スキル上昇の上限」があり、上限を超えて伸ばすには上位の講座や実務が必要。
import type { SkillId } from './skills';
import { SKILL_DEFS, SKILL_MAP } from './skills';
import { CERT_DEFS, type CertId } from './certs';

export type CourseCat = 'it' | 'biz' | 'work' | 'pro' | 'cert' | 'lang';
export const COURSE_CAT_NAME: Record<CourseCat, string> = { it: 'IT・技術', biz: '金融・経営', work: 'ビジネス実務', pro: '専門分野', cert: '資格対策', lang: '語学' };

export interface ProviderDef { id: string; name: string; style: string; hue: number }
export const PROVIDERS: ProviderDef[] = [
  { id: 'manabiba', name: 'マナビバ', style: '動画講座のマーケットプレイス。安価で種類が多い', hue: 265 },
  { id: 'openacad', name: 'アカデミア・オープン', style: '大学と提携した体系的な講座。修了証つき', hue: 210 },
  { id: 'mirai', name: '資格のミライ塾', style: '資格試験の対策に特化した予備校', hue: 20 },
  { id: 'techlab', name: 'テックラボ・アカデミー', style: '現役エンジニアによる実践型ブートキャンプ', hue: 180 },
  { id: 'bizcol', name: '蒼都ビジネスカレッジ', style: '社会人向けの経営・金融講座', hue: 45 },
  { id: 'kokyo', name: '公共まなびポータル', style: '国と自治体が運営する無料の学び直し講座', hue: 130 },
  { id: 'lingo', name: 'リンガ・ブリッジ', style: 'オンライン語学スクール', hue: 340 },
];
export const PROVIDER_MAP = Object.fromEntries(PROVIDERS.map((p) => [p.id, p]));

export interface CourseDef {
  id: string;
  name: string;
  provider: string;
  instructor: string;
  cat: CourseCat;
  cost: number;
  hours: number;
  /** 1〜5 */
  diff: number;
  /** 前提スキル（未満でも受講できるが、効率が大きく下がる） */
  pre: Partial<Record<SkillId, number>>;
  /** 学習時間の配分（合計1） */
  gains: Partial<Record<SkillId, number>>;
  /** この講座で伸ばせる上限 */
  cap: number;
  /** 対応する資格 */
  cert?: CertId;
  /** 受講者評価（5点満点） */
  rating: number;
  reviews: number;
  desc: string;
}

const FAMILY = ['佐伯', '高森', '水城', '桐谷', '早瀬', '朝倉', '真柴', '久遠', '宮坂', '藤代', '小野寺', '橘', '鳴海', '日向', '柏木', '葛城', '三条', '篠宮', '若林', '神崎'];
const GIVEN = ['悠', '凛', '蒼', '遥', '湊', '紗希', '颯', '真央', '律', '詩織', '航', '千尋', '奏', '晴', '朔', '杏', '慧', '結衣', '透', '環'];
function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
const instructorFor = (id: string) => { const h = hash(id); return `${FAMILY[h % FAMILY.length]} ${GIVEN[(h >>> 8) % GIVEN.length]}`; };
const ratingFor = (id: string, base: number) => { const h = hash(id + 'r'); return Math.round((base + ((h % 100) / 100) * 0.6 - 0.2) * 10) / 10; };
const reviewsFor = (id: string, cost: number) => 40 + (hash(id + 'n') % 2000) + (cost === 0 ? 3000 : 0);

// スキルごとの講座名（入門・実践・上級・エキスパート）
const NAMES: Record<SkillId, [string, string, string, string?]> = {
  itbasic: ['IT基礎入門', 'パソコンとOSの仕組み実践', 'ITインフラ総合講座'],
  prog: ['プログラミング入門', 'Python実践講座', 'ソフトウェア設計と実装・上級', 'アルゴリズムとシステム開発 エキスパート'],
  network: ['ネットワーク基礎', 'ネットワーク構築実践', 'ネットワーク上級', 'キャリアネットワーク設計 エキスパート'],
  cloud: ['クラウド入門', 'クラウド実践講座', 'クラウド設計・自動化上級', 'マルチクラウド・アーキテクチャ'],
  security: ['情報セキュリティ入門', 'セキュリティ実践（防御編）', 'ペネトレーションテスト上級', 'インシデント対応 エキスパート'],
  db: ['SQL入門', 'データベース設計実践', 'データベース性能チューニング上級'],
  data: ['データ分析入門', 'データ分析実践（可視化と集計）', 'ビジネスデータサイエンス上級', '大規模データ分析 エキスパート'],
  ai: ['AI・機械学習入門', '機械学習モデル実践', 'ディープラーニング上級', 'AI専門家養成講座'],
  electronics: ['電子回路入門', '電子回路設計実践', '半導体デバイス工学上級'],
  mech: ['機械工学入門', '機械設計とCAD実践', 'ロボット工学上級'],
  finance: ['お金と金融の基礎', '金融商品と市場の仕組み', '金融機関実務・上級'],
  invest: ['株式投資入門', '企業分析と株式評価', '株式運用上級（バリュエーション）', 'プロの株式運用 エキスパート'],
  econ: ['経済のしくみ入門', 'マクロ経済分析', '金融政策と国際経済・上級', '経済予測モデル エキスパート'],
  accounting: ['簿記入門', '財務諸表分析', '管理会計・連結会計上級', '監査と会計基準 エキスパート'],
  corpfin: ['ファイナンス入門', 'コーポレートファイナンス実践', 'M&Aと企業価値評価・上級'],
  risk: ['リスク管理入門', 'ポートフォリオ管理', '金融リスク計量・上級'],
  marketing: ['マーケティング入門', 'デジタルマーケティング実践', 'ブランド戦略上級'],
  realestate: ['不動産の基礎', '不動産投資実践', '不動産ファイナンス上級'],
  law: ['ビジネス法務入門', '契約実務と会社法', '企業法務上級', '訴訟実務 エキスパート'],
  mgmt: ['マネジメント入門', '経営戦略講座', 'MBA準備講座', '経営者養成プログラム'],
  comm: ['伝わる話し方入門', 'プレゼンテーション実践', 'ファシリテーション上級'],
  service: ['接客マナー入門', 'ホスピタリティ実践', 'クレーム対応と顧客体験・上級'],
  office: ['表計算と文書作成入門', '事務効率化実践', 'バックオフィス改革上級'],
  sales: ['営業の基本', '営業・交渉術', '法人営業戦略上級'],
  negotiation: ['交渉入門', '交渉実践ワークショップ', '国際交渉上級'],
  leadership: ['リーダーシップ入門', 'チームマネジメント実践', '組織変革リーダー上級'],
  pm: ['プロジェクト管理入門', 'プロジェクト管理実践', '大規模プログラム管理上級'],
  inventory: ['在庫管理入門', '需要予測と発注実践', '在庫最適化上級'],
  logistics: ['物流の基礎', '物流センター運営実践', 'サプライチェーン戦略上級'],
  store: ['店舗経営入門', '売場づくりと店舗運営', '多店舗経営上級'],
  medicine: ['からだと病気の基礎', '医学基礎（生理学・病理学）', '臨床医学概論・上級'],
  pharmacy: ['くすりの基礎', '薬理学実践', '臨床薬学上級'],
  architecture: ['建築入門', '建築設計実践', '構造設計上級'],
  design: ['デザイン入門', 'Webデザイン実践', 'UI/UXデザイン上級'],
  video: ['動画編集入門', '動画制作実践', 'モーショングラフィックス上級'],
  english: ['英語やり直し入門', '英語ビジネス講座', 'ビジネス英語上級（交渉・プレゼン）', '同時通訳トレーニング'],
  chinese: ['中国語入門', '中国語ビジネス講座', 'ビジネス中国語上級'],
  math: ['数学やり直し入門', '線形代数と微積分', '応用数学上級'],
  stats: ['統計学入門', '統計解析実践', '多変量解析・ベイズ統計上級'],
  research: ['研究の進め方入門', '実験計画と論文の書き方', '研究開発マネジメント上級'],
};

// 段階ごとの標準値 [時間, 費用, 難易度, 上限, 前提レベル]
const TIER: [number, number, number, number, number][] = [
  [12, 0, 1, 25, 0],
  [50, 30_000, 2, 48, 15],
  [130, 100_000, 4, 70, 38],
  [260, 250_000, 5, 86, 60],
];
const CAT_OF: Record<string, CourseCat> = { it: 'it', biz: 'biz', work: 'work', pro: 'pro' };
const PROV_BY_TIER: Record<string, string[]> = {
  it: ['kokyo', 'manabiba', 'techlab', 'techlab'], biz: ['kokyo', 'manabiba', 'bizcol', 'bizcol'], work: ['kokyo', 'manabiba', 'bizcol', 'bizcol'],
  pro: ['kokyo', 'manabiba', 'openacad', 'openacad'],
};

function generated(): CourseDef[] {
  const out: CourseDef[] = [];
  for (const s of SKILL_DEFS) {
    const names = NAMES[s.id];
    names.forEach((name, t) => {
      if (!name) return;
      const [hours, cost0, diff, cap, preLv] = TIER[t];
      const id = `c_${s.id}_${t}`;
      const lang = s.id === 'english' || s.id === 'chinese';
      const prov = lang ? (t === 0 ? 'kokyo' : 'lingo') : PROV_BY_TIER[s.cat][t];
      // 入門は無料（公共）か低価格。スキルごとに費用を少し変える
      const k = 0.8 + (hash(id) % 50) / 100;
      const cost = t === 0 ? (hash(id) % 3 === 0 ? 5_000 : 0) : Math.round((cost0 * k) / 1000) * 1000;
      const pre: Partial<Record<SkillId, number>> = {};
      if (t > 0) { pre[s.id] = preLv; for (const p of s.pre) pre[p] = Math.max(10, preLv - 20); }
      const gains: Partial<Record<SkillId, number>> = { [s.id]: 1 };
      out.push({
        id, name, provider: prov, instructor: instructorFor(id), cat: lang ? 'lang' : CAT_OF[s.cat], cost, hours: Math.round(hours * (0.85 + (hash(id + 'h') % 30) / 100)),
        diff, pre, gains, cap, rating: ratingFor(id, 4.1 + t * 0.1), reviews: reviewsFor(id, cost),
        desc: t === 0 ? `${s.name}をゼロから学ぶ。${s.desc}` : t === 1 ? `${s.name}を実務で使えるレベルへ。演習中心` : t === 2 ? `${s.name}の上級者向け。中級（Lv${preLv}）以上を推奨` : `${s.name}の第一線で通用する専門性を身につける`,
      });
    });
  }
  return out;
}

// 複数のスキルにまたがる講座（指示書の参考講座を含む）
const MULTI: Omit<CourseDef, 'instructor' | 'rating' | 'reviews'>[] = [
  { id: 'm_python_data', name: 'Pythonデータ分析ブートキャンプ', provider: 'techlab', cat: 'it', cost: 60_000, hours: 90, diff: 3, pre: { prog: 25 }, gains: { prog: 0.4, data: 0.4, stats: 0.2 }, cap: 58, desc: 'プログラミングと分析を同時に鍛える' },
  { id: 'm_fullstack', name: 'Webアプリ開発 フルスタック講座', provider: 'techlab', cat: 'it', cost: 120_000, hours: 160, diff: 3, pre: { prog: 30 }, gains: { prog: 0.5, db: 0.3, design: 0.2 }, cap: 62, desc: '画面からデータベースまで一通り作る' },
  { id: 'm_devops', name: 'DevOpsとインフラ自動化', provider: 'techlab', cat: 'it', cost: 90_000, hours: 110, diff: 4, pre: { cloud: 35, prog: 35 }, gains: { cloud: 0.5, prog: 0.3, network: 0.2 }, cap: 72, desc: 'クラウドと自動化で運用を変える' },
  { id: 'm_ai_biz', name: '生成AIビジネス活用講座', provider: 'openacad', cat: 'it', cost: 20_000, hours: 30, diff: 2, pre: {}, gains: { ai: 0.5, data: 0.2, itbasic: 0.3 }, cap: 35, desc: '生成AIを仕事で使うための基礎' },
  { id: 'm_fin_model', name: '財務モデリング実践', provider: 'bizcol', cat: 'biz', cost: 80_000, hours: 80, diff: 3, pre: { accounting: 30 }, gains: { corpfin: 0.5, accounting: 0.3, data: 0.2 }, cap: 62, desc: '表計算で企業価値を試算する' },
  { id: 'm_macro_mkt', name: 'マクロ経済と株式市場', provider: 'openacad', cat: 'biz', cost: 40_000, hours: 60, diff: 3, pre: { finance: 20 }, gains: { econ: 0.5, invest: 0.5 }, cap: 55, desc: '景気・金利・為替が株価に与える影響' },
  { id: 'm_quant', name: 'クオンツ・ファイナンス入門', provider: 'openacad', cat: 'biz', cost: 150_000, hours: 180, diff: 5, pre: { math: 55, stats: 50 }, gains: { stats: 0.35, math: 0.25, risk: 0.25, prog: 0.15 }, cap: 80, desc: '確率解析と数値計算で金融商品を評価する' },
  { id: 'm_estate_finance', name: '不動産投資と融資の実務', provider: 'bizcol', cat: 'biz', cost: 50_000, hours: 60, diff: 3, pre: { realestate: 20 }, gains: { realestate: 0.6, corpfin: 0.2, law: 0.2 }, cap: 60, desc: '利回り・融資・税金を一体で考える' },
  { id: 'm_store_dx', name: '店舗DXと在庫データ活用', provider: 'bizcol', cat: 'work', cost: 30_000, hours: 40, diff: 2, pre: {}, gains: { store: 0.4, inventory: 0.3, data: 0.3 }, cap: 50, desc: 'POSデータで発注と売場を改善する' },
  { id: 'm_scm', name: 'サプライチェーン・データ分析', provider: 'openacad', cat: 'work', cost: 70_000, hours: 90, diff: 4, pre: { logistics: 35 }, gains: { logistics: 0.6, data: 0.4 }, cap: 72, desc: '需要予測と配送計画の最適化' },
  { id: 'm_mgr101', name: '新任管理職研修', provider: 'bizcol', cat: 'work', cost: 50_000, hours: 40, diff: 2, pre: { comm: 20 }, gains: { leadership: 0.5, pm: 0.3, law: 0.2 }, cap: 50, desc: '評価・育成・労務の基本' },
  { id: 'm_exec', name: 'エグゼクティブ・リーダーシップ', provider: 'bizcol', cat: 'work', cost: 380_000, hours: 200, diff: 5, pre: { leadership: 60, mgmt: 50 }, gains: { mgmt: 0.45, leadership: 0.35, negotiation: 0.2 }, cap: 88, desc: '経営幹部向けの少人数プログラム' },
  { id: 'm_ux_research', name: 'UXリサーチと情報設計', provider: 'openacad', cat: 'pro', cost: 60_000, hours: 70, diff: 3, pre: { design: 30 }, gains: { design: 0.5, research: 0.3, data: 0.2 }, cap: 62, desc: '利用者を観察して設計に活かす' },
  { id: 'm_creator', name: 'SNS動画クリエイター養成', provider: 'manabiba', cat: 'pro', cost: 25_000, hours: 50, diff: 2, pre: {}, gains: { video: 0.5, marketing: 0.3, design: 0.2 }, cap: 48, desc: '企画・撮影・編集・発信まで' },
  { id: 'm_medprep', name: '医学部受験対策（理系科目）', provider: 'mirai', cat: 'pro', cost: 300_000, hours: 400, diff: 4, pre: { math: 30 }, gains: { math: 0.45, research: 0.2, medicine: 0.2, english: 0.15 }, cap: 65, desc: '医科大学の入学試験に向けた総合対策' },
  { id: 'm_univprep', name: '社会人の大学入試対策', provider: 'mirai', cat: 'pro', cost: 80_000, hours: 120, diff: 2, pre: {}, gains: { math: 0.4, english: 0.4, comm: 0.2 }, cap: 45, desc: '数学と英語を基礎から立て直す' },
  { id: 'm_eng_toefl', name: '留学・外資転職のための英語', provider: 'lingo', cat: 'lang', cost: 90_000, hours: 150, diff: 3, pre: { english: 30 }, gains: { english: 0.8, comm: 0.2 }, cap: 70, desc: '読む・書く・話す・聞くを総合的に' },
];

function certPrep(): CourseDef[] {
  return CERT_DEFS.map((c) => {
    const tot = Object.values(c.skills).reduce((a, b) => a + (b ?? 0), 0) || 1;
    const gains: Partial<Record<SkillId, number>> = {};
    for (const [k, v] of Object.entries(c.skills)) gains[k as SkillId] = (v ?? 0) / tot;
    const top = Math.max(...Object.values(c.skills).map((x) => x ?? 0));
    const id = `p_${c.id}`;
    const hours = Math.max(20, Math.round(c.hours * 0.6));
    const cost = c.fee >= 50_000 ? Math.round(c.hours * 250 / 1000) * 1000 : Math.round(Math.min(400_000, c.hours * 150) / 1000) * 1000;
    const diff = Math.min(5, Math.max(1, Math.round(top / 18)));
    const pre: Partial<Record<SkillId, number>> = {};
    for (const [k, v] of Object.entries(c.skills)) pre[k as SkillId] = Math.max(0, Math.round((v ?? 0) * 0.5));
    return {
      id, name: `${c.name} 合格対策講座`, provider: 'mirai', instructor: instructorFor(id), cat: 'cert' as CourseCat, cost, hours, diff, pre, gains,
      cap: Math.min(95, top + 6), cert: c.id, rating: ratingFor(id, 4.3), reviews: reviewsFor(id, cost),
      desc: `${c.name}の出題範囲を網羅。過去問演習と模擬試験つき（合格に必要な知識：${Object.entries(c.skills).map(([k, v]) => `${SKILL_MAP[k as SkillId].name}${v}`).join('・')}）`,
    };
  });
}

export const COURSE_DEFS: CourseDef[] = [
  ...generated(),
  ...MULTI.map((m) => ({ ...m, instructor: instructorFor(m.id), rating: ratingFor(m.id, 4.3), reviews: reviewsFor(m.id, m.cost) })),
  ...certPrep(),
];
export const COURSE_MAP: Record<string, CourseDef> = Object.fromEntries(COURSE_DEFS.map((c) => [c.id, c]));
