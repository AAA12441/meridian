// 職業の定義（データ駆動）。月給は「新入社員〜一般社員」の目安（円・ゲーム開始時の物価）。
// 給与は求人ごとに企業の給与水準・勤務地・需要・物価で変わり、役職が上がると役職倍率がかかる。
import type { IndustryId } from '../wx/types';
import type { SkillId } from './skills';
import type { CertId } from './certs';

export type Field =
  | 'retail' | 'service' | 'office' | 'logistics' | 'mfg' | 'construction' | 'it' | 'finance' | 'realestate'
  | 'medical' | 'legal' | 'consulting' | 'creative' | 'education' | 'research' | 'hospitality' | 'aviation' | 'energy' | 'exec';

export const FIELD_NAME: Record<Field, string> = {
  retail: '小売・販売', service: '飲食・サービス', office: '事務・管理', logistics: '物流', mfg: '製造', construction: '建設・不動産開発',
  it: 'IT・テクノロジー', finance: '金融・投資', realestate: '不動産', medical: '医療', legal: '法務・会計', consulting: 'コンサルティング',
  creative: 'クリエイティブ', education: '教育', research: '研究', hospitality: 'ホテル・観光', aviation: '航空', energy: 'エネルギー', exec: '経営',
};

/** 学位の段階（数値が大きいほど上） */
export type DegreeLevel = 0 | 1 | 2 | 3 | 4;
export const DEGREE_LEVEL_NAME = ['高校卒', '専門士・短大卒', '学士（大学卒）', '修士', '博士・専門職学位'] as const;
/** 専門の学位（医師・薬剤師などの受験資格に使う） */
export type DegreeSpec = 'md' | 'pharm' | 'nurse' | 'jd' | 'mba' | 'it' | 'eng' | 'econ' | 'law' | 'arch' | 'lit' | 'sci' | 'aviation' | 'biz' | 'voc';

export type OrgKind = 'hospital' | 'clinic' | 'law' | 'audit' | 'consult' | 'univ' | 'lab' | 'gov' | 'airline' | 'school' | 'local' | 'studio' | 'pharmacy';

export interface JobDef {
  id: string;
  name: string;
  field: Field;
  /** 1=未経験可 … 5=経営層 */
  tier: 1 | 2 | 3 | 4 | 5;
  /** 月給の目安（円）。part は時給×所定時間×月の勤務日数で換算した額 */
  pay: number;
  /** 推奨スキル（多少の不足は関連スキル・実務経験で補える） */
  skills: Partial<Record<SkillId, number>>;
  /** 必須資格（すべて） */
  certs?: CertId[];
  /** 実務経験の代わりになる資格 */
  expOrCert?: { years: number; certs: CertId[] };
  /** 必要学歴（最低段階） */
  degree?: DegreeLevel;
  /** 必須の専攻学位（いずれか） */
  spec?: DegreeSpec[];
  /** 関連実務経験（年） */
  exp?: number;
  /** 経験として数える分野（既定は自分の分野） */
  expFields?: Field[];
  /** 管理職経験（年） */
  mgmtExp?: number;
  /** 所定労働時間（時間/日）と平均残業（時間/日） */
  hours: number;
  ot: number;
  /** 疲労・ストレス 1〜5、雇用安定性 1〜5、将来性 1〜5 */
  fatigue: number;
  stress: number;
  stability: number;
  future: number;
  /** 自動化（AI・ロボット）で需要が減る度合い 0..1 */
  auto?: number;
  /** 求人を出す産業と組織 */
  inds: IndustryId[];
  orgs?: OrgKind[];
  type: 'part' | 'full' | 'contract';
  /** 昇進の道筋：管理職・専門職・なし */
  track: 'mgmt' | 'spec' | 'none';
  /** 実務で伸びるスキル：[スキル, 伸びやすさ, この職での上限] */
  grow: [SkillId, number, number][];
  /** 成果報酬（月給に対する最大割合） */
  perf?: number;
  /** 新しく生まれる職業：産業の規模・日数の条件 */
  emerge?: { ind: IndustryId; size: number } | { day: number };
  desc: string;
}

const RETAIL: IndustryId[] = ['retail', 'conv'];
const FOOD: IndustryId[] = ['restaurant', 'foodmfg', 'beverage'];
const LOGI: IndustryId[] = ['logistics', 'shipping'];
const MFG: IndustryId[] = ['auto', 'ev', 'foodmfg', 'semiequip', 'robotics', 'aero', 'defense'];
const SEMI: IndustryId[] = ['chipdesign', 'foundry', 'semiequip', 'memory'];
const TECH: IndustryId[] = ['software', 'cloud', 'ai', 'datacenter', 'network', 'cyber'];
const FIN: IndustryId[] = ['bank', 'insurance'];
const ANY: IndustryId[] = ['software', 'bank', 'retail', 'auto', 'pharma', 'logistics', 'construction', 'insurance', 'entertainment', 'foodmfg', 'oilgas', 'power'];

type Opt = Omit<JobDef, 'id' | 'name' | 'field' | 'tier' | 'pay' | 'skills' | 'hours' | 'ot' | 'fatigue' | 'stress' | 'stability' | 'future' | 'inds' | 'type' | 'track' | 'grow' | 'desc'>;
function J(id: string, name: string, field: Field, tier: JobDef['tier'], man: number, skills: JobDef['skills'], inds: IndustryId[],
  life: [hours: number, ot: number, fatigue: number, stress: number, stability: number, future: number],
  type: JobDef['type'], track: JobDef['track'], grow: JobDef['grow'], desc: string, o: Opt = {}): JobDef {
  const [hours, ot, fatigue, stress, stability, future] = life;
  return { id, name, field, tier, pay: man * 10_000, skills, inds, hours, ot, fatigue, stress, stability, future, type, track, grow, desc, ...o };
}

export const JOB_DEFS: JobDef[] = [
  // ===== 一般職・小売・サービス =====
  J('conv_pt', 'コンビニアルバイト', 'retail', 1, 15, {}, RETAIL, [6, 0, 2, 2, 2, 2], 'part', 'none', [['service', 1, 35], ['inventory', 0.5, 25], ['sales', 0.3, 20]], 'レジ・品出し・清掃。未経験から始められる', { auto: 0.4 }),
  J('food_staff', '飲食店スタッフ', 'service', 1, 18, {}, ['restaurant'], [7, 0.5, 3, 2, 2, 2], 'part', 'none', [['service', 1, 40], ['comm', 0.4, 30], ['inventory', 0.3, 25]], 'ホール・キッチン。体力は使うが接客が身につく', { auto: 0.3, orgs: ['local'] }),
  J('hotel_staff', 'ホテルスタッフ', 'hospitality', 1, 21, { service: 10, english: 10 }, ['hotel'], [8, 0.5, 3, 2, 3, 3], 'full', 'mgmt', [['service', 1, 50], ['english', 0.4, 45], ['comm', 0.5, 45]], 'フロント・予約対応。観光需要に左右される', { auto: 0.2 }),
  J('warehouse', '倉庫作業員', 'logistics', 1, 22, {}, LOGI, [8, 1, 4, 2, 3, 2], 'full', 'none', [['inventory', 0.8, 40], ['logistics', 0.6, 35]], 'ピッキング・検品・フォークリフト', { auto: 0.6 }),
  J('office_clerk', '一般事務', 'office', 1, 23, { office: 15 }, ANY, [8, 0.5, 2, 2, 4, 2], 'full', 'mgmt', [['office', 1, 50], ['comm', 0.3, 40], ['accounting', 0.2, 30]], '書類作成・データ入力・電話応対', { auto: 0.55 }),
  J('conv_ft', 'コンビニ正社員', 'retail', 1, 25, { service: 15 }, RETAIL, [8, 1, 3, 3, 3, 2], 'full', 'mgmt', [['service', 0.8, 50], ['inventory', 0.7, 45], ['store', 0.5, 40], ['sales', 0.3, 35]], 'シフト管理・発注・売場づくり', { auto: 0.35 }),
  J('retail_sales', '販売スタッフ', 'retail', 1, 22, { service: 10 }, ['retail', 'entertainment'], [8, 0.5, 3, 2, 3, 2], 'full', 'mgmt', [['service', 0.8, 50], ['sales', 0.6, 45]], '専門店・家電量販店での販売', { auto: 0.35 }),
  J('call_center', 'コールセンター', 'service', 1, 21, { comm: 15 }, ['insurance', 'bank', 'software'], [8, 0.5, 2, 4, 2, 1], 'contract', 'none', [['comm', 1, 50], ['service', 0.5, 45], ['office', 0.3, 35]], '問い合わせ対応。AIの自動応答で需要が減りつつある', { auto: 0.75 }),
  J('sales', '営業職', 'retail', 2, 28, { sales: 25, comm: 25 }, ANY, [8, 1.5, 3, 3, 3, 3], 'full', 'mgmt', [['sales', 1, 65], ['negotiation', 0.6, 55], ['comm', 0.6, 60], ['marketing', 0.2, 40]], '法人向けの提案営業。成果報酬あり', { perf: 0.25, auto: 0.15 }),
  J('conv_mgr', 'コンビニ店長', 'retail', 2, 35, { store: 30, service: 35, inventory: 30 }, RETAIL, [9, 2, 4, 4, 3, 2], 'full', 'mgmt', [['store', 1, 65], ['inventory', 0.6, 60], ['leadership', 0.5, 50], ['service', 0.3, 60]], '店舗の売上・人員・在庫に責任を持つ', { exp: 1, expFields: ['retail', 'service'], perf: 0.1 }),
  J('area_mgr', 'エリアマネージャー', 'retail', 3, 50, { store: 55, leadership: 45, accounting: 25 }, RETAIL, [9, 1.5, 3, 4, 3, 3], 'full', 'mgmt', [['store', 0.8, 80], ['leadership', 0.7, 70], ['mgmt', 0.4, 55], ['accounting', 0.3, 50]], '複数店舗の業績管理と店長育成', { exp: 3, expFields: ['retail', 'service'], perf: 0.15 }),
  J('retail_head', '小売事業責任者', 'retail', 4, 80, { mgmt: 60, store: 65, corpfin: 45, leadership: 60 }, RETAIL, [9, 2, 3, 5, 3, 3], 'full', 'mgmt', [['mgmt', 0.8, 80], ['corpfin', 0.4, 65], ['marketing', 0.4, 65]], '小売事業部の損益責任者', { exp: 6, expFields: ['retail'], mgmtExp: 2, perf: 0.25 }),
  J('buyer', 'バイヤー', 'retail', 3, 38, { negotiation: 40, inventory: 35, marketing: 25 }, ['retail', 'conv', 'foodmfg'], [8, 1, 3, 3, 3, 3], 'full', 'spec', [['negotiation', 0.8, 70], ['marketing', 0.6, 60], ['inventory', 0.5, 65]], '商品の選定と仕入れ条件の交渉', { exp: 2, expFields: ['retail', 'logistics'] }),
  J('hotel_mgr', 'ホテル支配人', 'hospitality', 4, 65, { service: 60, leadership: 55, english: 45, mgmt: 40 }, ['hotel'], [9, 1.5, 3, 4, 3, 3], 'full', 'mgmt', [['mgmt', 0.6, 70], ['leadership', 0.6, 75], ['english', 0.3, 65]], 'ホテル全体の運営責任者', { exp: 5, expFields: ['hospitality', 'service'], mgmtExp: 1 }),
  J('tour_planner', '旅行プランナー', 'hospitality', 2, 26, { comm: 25, english: 25, marketing: 10 }, ['hotel', 'entertainment'], [8, 1, 2, 2, 2, 2], 'full', 'mgmt', [['marketing', 0.6, 50], ['english', 0.5, 55], ['sales', 0.5, 50]], 'ツアー企画と手配', { auto: 0.45 }),

  // ===== IT・テクノロジー =====
  J('helpdesk', 'ITヘルプデスク', 'it', 1, 25, { itbasic: 20, comm: 15 }, TECH, [8, 0.5, 2, 3, 3, 2], 'full', 'spec', [['itbasic', 1, 50], ['network', 0.4, 35], ['comm', 0.4, 45], ['security', 0.2, 30]], '社内PC・アカウントのトラブル対応', { auto: 0.5 }),
  J('qa_tester', 'テストエンジニア', 'it', 1, 27, { itbasic: 25, prog: 10 }, ['software', 'ai'], [8, 1, 2, 2, 3, 3], 'full', 'spec', [['prog', 0.6, 50], ['itbasic', 0.6, 55], ['pm', 0.2, 35]], 'ソフトウェアの品質検証', { auto: 0.4 }),
  J('programmer', 'プログラマー', 'it', 2, 32, { prog: 35, itbasic: 30 }, ['software', 'cloud', 'ai', 'entertainment'], [8, 1.5, 3, 3, 4, 4], 'full', 'spec', [['prog', 1, 70], ['db', 0.5, 55], ['itbasic', 0.3, 60]], 'アプリケーションの開発・保守', { auto: 0.25 }),
  J('web_engineer', 'Webエンジニア', 'it', 2, 35, { prog: 40, design: 15, db: 20 }, ['software', 'entertainment', 'retail'], [8, 1.5, 3, 3, 3, 4], 'full', 'spec', [['prog', 0.9, 72], ['db', 0.5, 60], ['design', 0.3, 50]], 'Webサービスのフロントエンド・バックエンド', { auto: 0.2 }),
  J('network_eng', 'ネットワークエンジニア', 'it', 3, 38, { itbasic: 40, network: 45, security: 20 }, ['network', 'datacenter', 'cloud', 'optical'], [8, 1.5, 3, 3, 4, 3], 'full', 'spec', [['network', 1, 78], ['security', 0.5, 60], ['itbasic', 0.4, 70]], '社内外ネットワークの設計・構築・運用', { expOrCert: { years: 1, certs: ['na', 'np'] }, expFields: ['it'] }),
  J('infra_eng', 'インフラエンジニア', 'it', 3, 40, { itbasic: 45, network: 40, prog: 20, cloud: 20 }, ['datacenter', 'cloud', 'network', 'bank'], [8, 1.5, 3, 3, 4, 4], 'full', 'spec', [['network', 0.7, 75], ['cloud', 0.6, 65], ['security', 0.4, 60], ['prog', 0.3, 55]], 'サーバー・ネットワーク基盤の運用', { exp: 1, expFields: ['it'] }),
  J('db_eng', 'データベースエンジニア', 'it', 3, 45, { db: 55, prog: 40 }, ['software', 'bank', 'cloud'], [8, 1.5, 3, 3, 4, 3], 'full', 'spec', [['db', 1, 82], ['data', 0.4, 60], ['prog', 0.3, 70]], '大規模データベースの設計と性能管理', { exp: 2, expFields: ['it'] }),
  J('cloud_eng', 'クラウドエンジニア', 'it', 3, 55, { itbasic: 55, cloud: 60, network: 40, prog: 30 }, ['cloud', 'datacenter', 'software', 'ai'], [8, 1.5, 3, 3, 4, 5], 'full', 'spec', [['cloud', 1, 85], ['network', 0.4, 72], ['prog', 0.4, 70], ['security', 0.3, 65]], 'クラウド基盤の設計・自動化', { exp: 2, expFields: ['it'] }),
  J('security_eng', 'セキュリティエンジニア', 'it', 4, 60, { security: 60, network: 50, itbasic: 55 }, ['cyber', 'bank', 'cloud', 'defense'], [8, 2, 3, 4, 5, 5], 'full', 'spec', [['security', 1, 88], ['network', 0.4, 78], ['law', 0.2, 45]], '攻撃の監視・診断・インシデント対応', { expOrCert: { years: 3, certs: ['sp'] }, expFields: ['it'] }),
  J('data_scientist', 'データサイエンティスト', 'it', 4, 65, { data: 60, stats: 55, prog: 45, db: 35 }, ['ai', 'software', 'bank', 'retail', 'insurance'], [8, 1.5, 3, 3, 4, 5], 'full', 'spec', [['data', 1, 88], ['stats', 0.6, 82], ['ai', 0.4, 70], ['prog', 0.3, 72]], 'データから事業の打ち手を導く', { degree: 2 }),
  J('ai_engineer', 'AIエンジニア', 'it', 4, 80, { ai: 70, prog: 65, math: 60, data: 60 }, ['ai', 'software', 'robotics', 'cloud'], [8, 2, 3, 4, 4, 5], 'full', 'spec', [['ai', 1, 92], ['math', 0.4, 85], ['data', 0.5, 85], ['research', 0.3, 70]], '機械学習モデルの開発と本番運用', { degree: 2 }),
  J('prompt_eng', '生成AIアプリ開発者', 'it', 3, 52, { ai: 40, prog: 45, comm: 30 }, ['ai', 'software'], [8, 1.5, 3, 3, 3, 5], 'full', 'spec', [['ai', 0.8, 75], ['prog', 0.6, 75], ['design', 0.2, 45]], '生成AIを業務アプリに組み込む新しい職種', { emerge: { ind: 'ai', size: 1.25 } }),
  J('robot_ops', 'ロボット運用技術者', 'mfg', 2, 34, { mech: 30, itbasic: 30, prog: 15 }, ['robotics', 'logistics', 'auto', 'ev'], [8, 1, 3, 2, 4, 5], 'full', 'spec', [['mech', 0.8, 65], ['prog', 0.5, 55], ['electronics', 0.4, 50]], '倉庫・工場のロボットの保守と運用。自動化で生まれた職種', { emerge: { day: 360 } }),
  J('pm_it', 'ITプロジェクトマネージャー', 'it', 4, 70, { pm: 60, prog: 45, leadership: 50, comm: 50 }, ['software', 'cloud', 'bank'], [9, 2, 3, 5, 4, 4], 'full', 'mgmt', [['pm', 1, 88], ['leadership', 0.6, 78], ['negotiation', 0.4, 70]], '開発プロジェクトの計画と推進', { exp: 4, expFields: ['it'] }),
  J('it_architect', 'ITアーキテクト', 'it', 4, 100, { cloud: 70, network: 65, prog: 65, security: 55, pm: 50 }, ['cloud', 'software', 'bank', 'datacenter'], [8, 1.5, 3, 4, 4, 5], 'full', 'spec', [['cloud', 0.7, 92], ['security', 0.5, 85], ['pm', 0.4, 80]], 'システム全体の構造を設計する上級技術者', { exp: 7, expFields: ['it'], expOrCert: { years: 9, certs: ['ca', 'ap'] } }),
  J('game_dev', 'ゲーム開発者', 'creative', 2, 33, { prog: 35, design: 25 }, ['entertainment', 'software'], [9, 2.5, 4, 4, 2, 3], 'full', 'spec', [['prog', 0.9, 72], ['design', 0.5, 60], ['video', 0.2, 40]], 'ゲームの企画・プログラム・演出', {}),
  J('cto', 'CTO', 'exec', 5, 180, { prog: 70, cloud: 65, mgmt: 70, leadership: 75, ai: 50 }, ['software', 'ai', 'cloud', 'cyber', 'robotics'], [10, 2, 3, 5, 3, 5], 'full', 'none', [['mgmt', 0.6, 92], ['leadership', 0.5, 92], ['ai', 0.3, 85]], '技術戦略の最高責任者', { exp: 10, expFields: ['it', 'research'], mgmtExp: 4, degree: 2, perf: 0.3 }),

  // ===== 金融・投資 =====
  J('bank_clerk', '銀行事務', 'finance', 1, 25, { office: 25, finance: 15 }, FIN, [8, 0.5, 2, 3, 5, 2], 'full', 'mgmt', [['office', 0.8, 60], ['finance', 0.6, 50], ['accounting', 0.3, 40]], '口座・融資の事務手続き', { auto: 0.65 }),
  J('bank_sales', '銀行営業', 'finance', 2, 32, { finance: 30, sales: 30, comm: 30 }, FIN, [8, 1.5, 3, 4, 4, 2], 'full', 'mgmt', [['finance', 0.8, 65], ['sales', 0.7, 65], ['corpfin', 0.3, 50]], '法人融資・資産運用の提案', { perf: 0.2, degree: 2 }),
  J('insurance_sales', '保険営業', 'finance', 1, 26, { sales: 20, comm: 25 }, ['insurance'], [8, 1, 3, 4, 2, 2], 'full', 'mgmt', [['sales', 0.9, 60], ['finance', 0.5, 50], ['comm', 0.6, 60]], '生命保険・損害保険の提案。成果報酬が大きい', { perf: 0.45 }),
  J('sec_sales', '証券営業', 'finance', 2, 40, { finance: 40, invest: 40, sales: 35 }, ['bank', 'insurance'], [9, 2, 4, 5, 3, 3], 'full', 'mgmt', [['invest', 0.8, 70], ['finance', 0.6, 70], ['sales', 0.5, 70]], '株式・債券・投資信託の販売', { certs: ['sec'], perf: 0.35 }),
  J('fp_advisor', 'ファイナンシャルアドバイザー', 'finance', 2, 36, { finance: 45, invest: 30, comm: 35 }, ['bank', 'insurance'], [8, 1, 2, 3, 3, 3], 'full', 'spec', [['finance', 0.8, 72], ['invest', 0.5, 65], ['law', 0.2, 40]], '家計・相続・資産形成の相談', { certs: ['fp'], perf: 0.15 }),
  J('treasury', '財務担当', 'finance', 3, 45, { accounting: 45, corpfin: 40, office: 35 }, ANY, [8, 1.5, 3, 3, 4, 3], 'full', 'mgmt', [['corpfin', 1, 78], ['accounting', 0.6, 75], ['risk', 0.3, 55]], '資金繰り・予算・資金調達', { degree: 2, exp: 2, expFields: ['finance', 'office', 'legal'] }),
  J('credit_analyst', '与信審査', 'finance', 3, 42, { finance: 45, accounting: 40, risk: 30 }, FIN, [8, 1, 2, 3, 5, 3], 'full', 'spec', [['risk', 0.8, 72], ['accounting', 0.5, 70], ['econ', 0.3, 55]], '融資先の財務を審査する', { degree: 2, auto: 0.35 }),
  J('equity_analyst', '株式アナリスト', 'finance', 4, 60, { finance: 60, invest: 65, corpfin: 50, econ: 60 }, ['bank', 'insurance'], [9, 2, 3, 4, 3, 4], 'full', 'spec', [['invest', 1, 88], ['econ', 0.6, 85], ['corpfin', 0.5, 80]], '企業・業界を分析してレポートを書く', { degree: 2, exp: 2, expFields: ['finance'] }),
  J('ib_banker', '投資銀行担当者', 'finance', 4, 90, { corpfin: 65, finance: 65, negotiation: 55, accounting: 55 }, ['bank'], [10, 3.5, 5, 5, 3, 4], 'full', 'mgmt', [['corpfin', 1, 90], ['negotiation', 0.6, 85], ['law', 0.3, 60]], 'M&A・資金調達の助言。激務だが高収入', { degree: 2, exp: 3, expFields: ['finance', 'consulting', 'legal'], perf: 0.5 }),
  J('risk_mgr', 'リスクマネージャー', 'finance', 4, 75, { risk: 65, stats: 55, finance: 60 }, ['bank', 'insurance'], [8, 1.5, 3, 4, 4, 4], 'full', 'spec', [['risk', 1, 90], ['stats', 0.5, 80], ['law', 0.2, 55]], '金融機関のリスクを計測・管理する', { degree: 2, exp: 4, expFields: ['finance'] }),
  J('fund_mgr', 'ファンドマネージャー', 'finance', 5, 120, { invest: 80, econ: 75, finance: 80, risk: 70 }, ['bank', 'insurance'], [9, 2, 3, 5, 3, 4], 'full', 'spec', [['invest', 0.8, 95], ['risk', 0.6, 92], ['econ', 0.5, 92]], '投資信託・年金の運用責任者', { exp: 5, expFields: ['finance'], degree: 2, perf: 0.5 }),
  J('quant', 'クオンツ', 'finance', 5, 150, { math: 80, stats: 80, prog: 65, finance: 60 }, ['bank', 'insurance'], [9, 2, 3, 4, 3, 5], 'full', 'spec', [['stats', 0.8, 95], ['math', 0.7, 95], ['ai', 0.4, 85], ['risk', 0.4, 85]], '数理モデルで価格付けと運用を行う', { degree: 3, perf: 0.4 }),
  J('cfo', 'CFO', 'exec', 5, 180, { corpfin: 80, accounting: 70, mgmt: 70, risk: 60, negotiation: 60 }, ANY, [10, 2, 3, 5, 3, 4], 'full', 'none', [['corpfin', 0.6, 95], ['mgmt', 0.6, 92], ['law', 0.3, 70]], '財務・経理・投資家対応の最高責任者', { exp: 10, expFields: ['finance', 'legal', 'office', 'consulting'], mgmtExp: 4, degree: 2, perf: 0.3 }),

  // ===== 物流・製造・建設 =====
  J('driver', '配送スタッフ', 'logistics', 1, 25, {}, LOGI, [9, 1.5, 4, 3, 3, 2], 'full', 'none', [['logistics', 0.6, 40], ['service', 0.3, 35]], '宅配・ルート配送。自動運転の普及で将来性は下がる', { auto: 0.55 }),
  J('factory', '製造スタッフ', 'mfg', 1, 25, {}, MFG, [8, 1, 4, 2, 3, 2], 'full', 'none', [['mech', 0.5, 40], ['inventory', 0.3, 30]], '組立・加工・検査', { auto: 0.65 }),
  J('maintenance', '設備保守担当', 'mfg', 2, 30, { mech: 25, electronics: 15 }, [...MFG, 'power', 'datacenter'], [8, 1, 3, 3, 4, 3], 'full', 'spec', [['mech', 0.9, 65], ['electronics', 0.6, 55]], '工場・発電所の設備点検と修理', {}),
  J('logi_mgr', '物流管理者', 'logistics', 3, 40, { logistics: 40, inventory: 40, leadership: 25 }, [...LOGI, 'retail'], [9, 1.5, 3, 3, 4, 4], 'full', 'mgmt', [['logistics', 1, 75], ['inventory', 0.6, 72], ['leadership', 0.4, 60], ['data', 0.2, 40]], '倉庫・配送網の運営管理', { exp: 2, expFields: ['logistics', 'retail'] }),
  J('prod_mgr', '生産管理者', 'mfg', 3, 45, { mech: 35, inventory: 40, pm: 30 }, MFG, [9, 1.5, 3, 3, 4, 3], 'full', 'mgmt', [['pm', 0.7, 72], ['inventory', 0.6, 75], ['mech', 0.4, 70]], '生産計画・品質・原価の管理', { exp: 2, expFields: ['mfg'] }),
  J('quality_eng', '品質保証エンジニア', 'mfg', 2, 36, { stats: 30, mech: 30 }, [...MFG, 'pharma'], [8, 1, 3, 3, 4, 3], 'full', 'spec', [['stats', 0.7, 65], ['mech', 0.5, 65], ['research', 0.2, 45]], '製品の品質基準と検査工程の設計', { degree: 1 }),
  J('architect_eng', '建築技術者', 'construction', 3, 50, { architecture: 50, math: 40, pm: 30 }, ['construction', 'realestate'], [9, 2, 4, 4, 4, 3], 'full', 'mgmt', [['architecture', 1, 85], ['pm', 0.5, 70], ['law', 0.2, 45]], '建物の設計・施工管理', { degree: 2, spec: ['arch', 'eng'] }),
  J('site_supervisor', '施工管理', 'construction', 2, 36, { architecture: 25, leadership: 25 }, ['construction'], [9, 2.5, 4, 4, 4, 3], 'full', 'mgmt', [['architecture', 0.7, 65], ['pm', 0.6, 60], ['leadership', 0.5, 55]], '工事現場の工程・安全・品質の管理', { degree: 1 }),
  J('semi_eng', '半導体エンジニア', 'mfg', 4, 65, { electronics: 60, math: 50, research: 30 }, SEMI, [9, 2, 3, 4, 4, 5], 'full', 'spec', [['electronics', 1, 90], ['research', 0.5, 75], ['math', 0.4, 80]], '半導体の設計・製造プロセス開発', { degree: 2, spec: ['eng', 'sci'] }),
  J('robot_eng', 'ロボットエンジニア', 'mfg', 4, 70, { mech: 60, prog: 50, electronics: 45 }, ['robotics', 'auto', 'ev', 'aero'], [9, 2, 3, 4, 4, 5], 'full', 'spec', [['mech', 0.9, 90], ['prog', 0.6, 82], ['ai', 0.3, 70]], '産業ロボット・自律機械の開発', { degree: 2, spec: ['eng', 'it'] }),
  J('ev_eng', '電動車エンジニア', 'mfg', 4, 62, { electronics: 55, mech: 50 }, ['ev', 'auto'], [9, 1.5, 3, 4, 4, 5], 'full', 'spec', [['electronics', 0.8, 88], ['mech', 0.7, 85]], '電池・モーター・制御の開発', { degree: 2, spec: ['eng'] }),
  J('energy_eng', 'エネルギー技術者', 'energy', 3, 48, { electronics: 40, mech: 40 }, ['power', 'renew', 'nuclear', 'oilgas'], [8, 1.5, 3, 3, 5, 4], 'full', 'spec', [['electronics', 0.7, 80], ['mech', 0.7, 80], ['research', 0.3, 60]], '発電・送電・再生可能エネルギー設備', { degree: 2 }),
  J('scm_head', 'サプライチェーン責任者', 'logistics', 5, 100, { logistics: 70, mgmt: 60, data: 40, negotiation: 55 }, [...LOGI, 'retail', 'auto', 'foodmfg'], [9, 1.5, 3, 5, 4, 5], 'full', 'mgmt', [['logistics', 0.6, 92], ['mgmt', 0.6, 85], ['data', 0.4, 70]], '調達から配送まで供給網全体の責任者', { exp: 6, expFields: ['logistics', 'mfg', 'retail'], mgmtExp: 2, perf: 0.2 }),

  // ===== 医療 =====
  J('med_clerk', '医療事務', 'medical', 1, 23, { office: 20 }, ['pharma'], [8, 0.5, 2, 2, 5, 2], 'full', 'none', [['office', 0.8, 55], ['medicine', 0.3, 30], ['service', 0.4, 45]], '受付・会計・診療報酬の請求', { orgs: ['hospital', 'clinic'], auto: 0.5 }),
  J('care_worker', '介護職員', 'medical', 1, 24, { service: 10 }, [], [8, 1, 4, 4, 5, 4], 'full', 'mgmt', [['service', 0.8, 55], ['medicine', 0.3, 35], ['comm', 0.5, 50]], '高齢者の生活支援。人手不足で求人は多い', { orgs: ['hospital', 'clinic'] }),
  J('nurse', '看護師', 'medical', 3, 40, { medicine: 45, comm: 30 }, [], [8, 2, 5, 4, 5, 4], 'full', 'mgmt', [['medicine', 0.9, 80], ['comm', 0.4, 65], ['leadership', 0.2, 50]], '診療の補助と患者のケア', { certs: ['rn'], orgs: ['hospital', 'clinic'] }),
  J('pharmacist', '薬剤師', 'medical', 3, 50, { pharmacy: 55, medicine: 35 }, ['pharma'], [8, 1, 3, 3, 5, 3], 'full', 'spec', [['pharmacy', 0.9, 85], ['medicine', 0.4, 65]], '調剤・服薬指導・医薬品管理', { certs: ['ph'], orgs: ['pharmacy', 'hospital'] }),
  J('pharma_mr', '製薬営業（MR）', 'medical', 2, 40, { medicine: 25, sales: 35, comm: 35 }, ['pharma', 'biotech'], [8, 1.5, 3, 4, 3, 2], 'full', 'mgmt', [['medicine', 0.5, 55], ['sales', 0.7, 70], ['pharmacy', 0.3, 45]], '医療機関への医薬品の情報提供', { degree: 2, perf: 0.25, auto: 0.3 }),
  J('clinical_res', '臨床開発（治験）', 'medical', 3, 50, { medicine: 40, stats: 40, research: 35 }, ['pharma', 'biotech'], [8, 1.5, 3, 3, 4, 4], 'full', 'spec', [['research', 0.8, 78], ['stats', 0.6, 75], ['medicine', 0.4, 70]], '新薬の臨床試験の計画と管理', { degree: 2 }),
  J('doctor', '医師', 'medical', 5, 120, { medicine: 75, research: 30, comm: 40 }, [], [10, 3, 5, 5, 5, 4], 'full', 'spec', [['medicine', 0.8, 97], ['research', 0.3, 75], ['comm', 0.2, 70]], '診断と治療。医学教育と国家認定が必須', { certs: ['md'], spec: ['md'], orgs: ['hospital', 'clinic'] }),

  // ===== 法務・会計・コンサル =====
  J('legal_staff', '法務担当', 'legal', 3, 42, { law: 45, office: 35 }, ANY, [8, 1, 3, 3, 4, 3], 'full', 'mgmt', [['law', 1, 75], ['negotiation', 0.4, 60], ['office', 0.3, 65]], '契約審査・コンプライアンス', { degree: 2 }),
  J('paralegal', 'パラリーガル', 'legal', 2, 28, { law: 25, office: 35 }, [], [8, 1.5, 2, 3, 3, 2], 'full', 'none', [['law', 0.8, 60], ['office', 0.6, 65]], '弁護士の補助（調査・書類作成）', { orgs: ['law'], auto: 0.5 }),
  J('bookkeeper', '経理事務', 'office', 2, 27, { accounting: 25, office: 30 }, ANY, [8, 1, 2, 3, 4, 2], 'full', 'mgmt', [['accounting', 0.9, 65], ['office', 0.5, 65], ['corpfin', 0.2, 40]], '仕訳・月次決算・請求書の処理', { expOrCert: { years: 1, certs: ['bk'] }, expFields: ['office', 'finance', 'legal'], auto: 0.5 }),
  J('cpa', '公認会計士', 'legal', 4, 80, { accounting: 75, corpfin: 55, law: 40 }, [], [9, 2.5, 4, 4, 5, 3], 'full', 'spec', [['accounting', 0.8, 95], ['corpfin', 0.6, 85], ['law', 0.3, 65]], '監査・会計の専門家', { certs: ['cpa'], orgs: ['audit', 'consult'] }),
  J('tax_acct', '税務アドバイザー', 'legal', 3, 52, { accounting: 60, law: 40 }, [], [8, 2, 3, 3, 5, 3], 'full', 'spec', [['accounting', 0.7, 85], ['law', 0.5, 75]], '法人・個人の税務申告と節税相談', { certs: ['bk'], orgs: ['audit'], exp: 2, expFields: ['legal', 'finance', 'office'], auto: 0.3 }),
  J('lawyer', '弁護士', 'legal', 5, 100, { law: 80, negotiation: 60, comm: 50 }, [], [10, 2.5, 4, 5, 4, 3], 'full', 'spec', [['law', 0.8, 97], ['negotiation', 0.6, 90]], '訴訟・企業法務の専門家', { certs: ['bar'], spec: ['jd'], orgs: ['law'], perf: 0.3 }),
  J('consultant', '経営コンサルタント', 'consulting', 4, 100, { mgmt: 55, corpfin: 45, data: 35, comm: 55 }, [], [10, 3, 4, 5, 3, 4], 'full', 'mgmt', [['mgmt', 0.9, 88], ['data', 0.5, 70], ['negotiation', 0.5, 80], ['pm', 0.4, 80]], '経営課題の分析と改革の実行支援', { degree: 2, orgs: ['consult'], exp: 3, expFields: ['consulting', 'finance', 'it', 'exec', 'retail', 'logistics'], perf: 0.3 }),
  J('it_consultant', 'ITコンサルタント', 'consulting', 3, 60, { itbasic: 55, pm: 40, comm: 45, negotiation: 30 }, ['software', 'cloud'], [9, 2, 3, 4, 3, 4], 'full', 'mgmt', [['pm', 0.7, 82], ['cloud', 0.4, 70], ['negotiation', 0.4, 70]], 'IT投資の企画と導入支援', { degree: 2, orgs: ['consult'], exp: 2, expFields: ['it', 'consulting'] }),
  J('pm_pro', '事業プロジェクトマネージャー', 'consulting', 3, 55, { pm: 55, leadership: 45, comm: 45 }, ANY, [9, 1.5, 3, 4, 4, 4], 'full', 'mgmt', [['pm', 0.9, 85], ['leadership', 0.6, 78], ['corpfin', 0.2, 50]], '新規事業・大型案件の推進', { expOrCert: { years: 4, certs: ['pmp'] }, expFields: ['it', 'consulting', 'construction', 'mfg'] }),

  // ===== 不動産 =====
  J('re_sales', '不動産営業', 'realestate', 2, 40, { realestate: 30, sales: 35 }, ['realestate', 'construction'], [9, 2, 3, 4, 3, 3], 'full', 'mgmt', [['realestate', 0.9, 72], ['sales', 0.6, 70], ['negotiation', 0.5, 65]], '物件の売買・賃貸の仲介。成果報酬が大きい', { perf: 0.4 }),
  J('re_manager', '不動産管理担当', 'realestate', 2, 32, { realestate: 25, office: 30 }, ['realestate'], [8, 1, 2, 3, 4, 3], 'full', 'mgmt', [['realestate', 0.8, 65], ['service', 0.3, 50], ['law', 0.2, 40]], '賃貸物件の入居者対応・修繕・家賃管理', { auto: 0.3 }),
  J('re_appraiser', '不動産鑑定・評価', 'realestate', 4, 62, { realestate: 65, accounting: 40, law: 40 }, ['realestate', 'bank'], [8, 1.5, 3, 3, 4, 3], 'full', 'spec', [['realestate', 0.8, 90], ['corpfin', 0.4, 70], ['law', 0.3, 65]], '土地・建物の価値を評価する', { certs: ['pr'], exp: 3, expFields: ['realestate'] }),
  J('reit_am', '不動産アセットマネージャー', 'realestate', 4, 85, { realestate: 70, corpfin: 60, invest: 50 }, ['realestate', 'bank', 'insurance'], [9, 2, 3, 4, 4, 4], 'full', 'mgmt', [['realestate', 0.7, 92], ['corpfin', 0.5, 85], ['invest', 0.4, 80]], '投資用不動産ポートフォリオの運用', { certs: ['pr'], exp: 4, expFields: ['realestate', 'finance'], degree: 2 }),

  // ===== クリエイティブ =====
  J('web_designer', 'Webデザイナー', 'creative', 2, 35, { design: 40, itbasic: 20 }, ['software', 'entertainment', 'retail'], [8, 1.5, 3, 3, 3, 3], 'full', 'spec', [['design', 1, 75], ['prog', 0.3, 45], ['marketing', 0.3, 50]], 'Webサイト・アプリの画面設計', { orgs: ['studio'] }),
  J('ui_designer', 'UI/UXデザイナー', 'creative', 3, 48, { design: 55, research: 25, prog: 20 }, ['software', 'ai', 'entertainment'], [8, 1.5, 3, 3, 3, 4], 'full', 'spec', [['design', 1, 88], ['research', 0.4, 60], ['data', 0.2, 50]], '使いやすさの調査と画面・体験の設計', { exp: 2, expFields: ['creative', 'it'] }),
  J('video_editor', '動画編集者', 'creative', 1, 26, { video: 20 }, ['entertainment'], [8, 1.5, 3, 3, 2, 3], 'contract', 'spec', [['video', 1, 72], ['design', 0.4, 55]], '配信・広告動画の編集', { orgs: ['studio'], auto: 0.35 }),
  J('creator', 'コンテンツクリエイター', 'creative', 2, 30, { video: 35, marketing: 25, design: 25 }, ['entertainment'], [8, 2, 3, 4, 1, 3], 'contract', 'spec', [['video', 0.8, 80], ['marketing', 0.7, 72], ['design', 0.4, 65]], '動画・記事・SNSで作品を発信。収入の振れ幅が大きい', { perf: 0.6, orgs: ['studio'] }),
  J('marketer', 'マーケター', 'creative', 3, 45, { marketing: 50, data: 25, comm: 40 }, ['retail', 'entertainment', 'software', 'beverage', 'foodmfg'], [8, 1.5, 3, 3, 3, 4], 'full', 'mgmt', [['marketing', 1, 85], ['data', 0.5, 65], ['design', 0.2, 50]], '商品戦略・広告・集客の企画', { exp: 1, expFields: ['retail', 'creative', 'it'] }),
  J('translator', '翻訳者', 'creative', 2, 30, { english: 60 }, ['entertainment', 'pharma', 'software'], [8, 1, 2, 2, 2, 2], 'contract', 'spec', [['english', 0.8, 85], ['chinese', 0.1, 40], ['law', 0.1, 35]], '文書・契約書・字幕の翻訳。機械翻訳の影響を受けている', { auto: 0.6 }),

  // ===== 研究・教育 =====
  J('research_asst', '研究補助員', 'research', 2, 27, { research: 20, stats: 20 }, ['pharma', 'biotech'], [8, 1, 2, 2, 2, 3], 'contract', 'spec', [['research', 0.9, 60], ['stats', 0.6, 55]], '実験・データ整理の補助', { degree: 2, orgs: ['univ', 'lab'] }),
  J('researcher', '研究者', 'research', 4, 55, { research: 60, stats: 55, math: 45 }, ['pharma', 'biotech', 'ai', 'chipdesign', 'space'], [9, 2, 3, 3, 3, 4], 'full', 'spec', [['research', 1, 95], ['stats', 0.5, 85], ['math', 0.3, 80]], '大学・研究所・企業での研究開発', { degree: 3, orgs: ['univ', 'lab'] }),
  J('professor', '大学教授', 'education', 5, 85, { research: 80, comm: 55, leadership: 45 }, [], [8, 1.5, 3, 3, 5, 3], 'full', 'none', [['research', 0.6, 97], ['comm', 0.4, 80], ['leadership', 0.3, 70]], '研究と教育。博士・専門職学位と研究実績が必要', { degree: 4, exp: 6, expFields: ['research', 'education'], orgs: ['univ'] }),
  J('teacher', '教員・講師', 'education', 2, 32, { comm: 40 }, [], [9, 2, 4, 4, 5, 3], 'full', 'mgmt', [['comm', 0.8, 75], ['leadership', 0.4, 60]], '学校・塾での指導', { degree: 2, orgs: ['school'] }),
  J('corp_trainer', '企業研修講師', 'education', 3, 45, { comm: 55, leadership: 40, pm: 30 }, ANY, [8, 1, 3, 3, 3, 3], 'contract', 'spec', [['comm', 0.7, 82], ['leadership', 0.5, 72], ['mgmt', 0.3, 55]], '社会人向けの研修を設計して教える', { exp: 4 }),

  // ===== 航空・エネルギー・公共 =====
  J('cabin_crew', '客室乗務員', 'aviation', 2, 30, { service: 40, english: 45 }, ['aero'], [9, 1, 4, 3, 3, 3], 'full', 'mgmt', [['service', 0.8, 75], ['english', 0.5, 72], ['comm', 0.4, 70]], '機内サービスと保安業務', { orgs: ['airline'] }),
  J('pilot', 'パイロット', 'aviation', 5, 150, { math: 50, english: 60, mech: 40 }, ['aero'], [8, 1, 4, 5, 4, 3], 'full', 'spec', [['english', 0.4, 85], ['mech', 0.4, 75], ['leadership', 0.3, 70]], '旅客機の操縦。操縦士の認定が必須', { certs: ['pilot'], spec: ['aviation'], orgs: ['airline'] }),
  J('civil_servant', '公務員（行政職）', 'office', 2, 30, { office: 35, law: 20, comm: 30 }, [], [8, 1, 2, 3, 5, 3], 'full', 'mgmt', [['office', 0.7, 70], ['law', 0.5, 60], ['econ', 0.3, 50]], '国・自治体の行政事務。雇用は非常に安定', { degree: 2, orgs: ['gov'] }),
  J('policy_economist', '政策エコノミスト', 'research', 4, 70, { econ: 70, stats: 60, finance: 50 }, ['bank'], [8, 1.5, 3, 4, 5, 4], 'full', 'spec', [['econ', 1, 95], ['stats', 0.5, 85], ['research', 0.4, 80]], '景気・金融政策の分析と提言', { degree: 3, orgs: ['gov', 'lab'] }),


  // ===== 追加の職業 =====
  J('security_guard', '警備員', 'service', 1, 21, {}, ['realestate', 'construction', 'retail'], [9, 1, 3, 2, 3, 2], 'contract', 'none', [['service', 0.4, 35], ['comm', 0.3, 30]], '施設・工事現場の警備', { auto: 0.5 }),
  J('chef', '調理師', 'service', 2, 26, { service: 15, inventory: 15 }, ['restaurant', 'hotel'], [9, 1.5, 4, 3, 3, 3], 'full', 'mgmt', [['inventory', 0.6, 55], ['store', 0.4, 45], ['leadership', 0.3, 45]], '飲食店・ホテルの調理と献立づくり', { orgs: ['local'] }),
  J('barista', 'バリスタ', 'service', 1, 19, {}, ['restaurant', 'beverage'], [7, 0.5, 3, 2, 2, 2], 'part', 'none', [['service', 0.9, 45], ['sales', 0.3, 30]], 'カフェでの抽出と接客', { orgs: ['local'], auto: 0.3 }),
  J('hr', '人事担当', 'office', 2, 32, { comm: 35, office: 30, law: 10 }, ANY, [8, 1, 2, 3, 4, 3], 'full', 'mgmt', [['comm', 0.6, 65], ['leadership', 0.4, 55], ['law', 0.4, 55]], '採用・評価・労務管理', { degree: 1 }),
  J('pr', '広報担当', 'office', 2, 34, { comm: 40, marketing: 25 }, ANY, [8, 1, 2, 3, 3, 3], 'full', 'mgmt', [['comm', 0.7, 72], ['marketing', 0.6, 65], ['design', 0.2, 40]], 'プレスリリース・取材対応・社内報', { degree: 2 }),
  J('trade_clerk', '貿易事務', 'office', 2, 28, { office: 30, english: 35 }, ['shipping', 'logistics', 'auto', 'foodmfg'], [8, 1, 2, 3, 4, 3], 'full', 'mgmt', [['english', 0.6, 65], ['logistics', 0.4, 55], ['office', 0.5, 65]], '輸出入の書類・通関・船積みの手配', { auto: 0.4 }),
  J('auto_mechanic', '自動車整備士', 'mfg', 2, 28, { mech: 25 }, ['auto', 'ev'], [8, 1, 4, 2, 4, 3], 'full', 'spec', [['mech', 0.9, 70], ['electronics', 0.4, 50]], '車両の点検・修理。電動車の整備は需要が伸びる'),
  J('electrician', '電気工事士', 'construction', 2, 30, { electronics: 25 }, ['construction', 'power', 'renew', 'datacenter'], [8, 1.5, 4, 3, 4, 4], 'full', 'spec', [['electronics', 0.9, 72], ['architecture', 0.2, 40]], '建物・発電設備の電気工事。データセンター建設で需要増'),
  J('agri_worker', '農業法人スタッフ', 'mfg', 1, 21, {}, ['agri'], [8, 1, 4, 2, 3, 3], 'full', 'none', [['mech', 0.3, 35], ['inventory', 0.3, 35]], '野菜・穀物の生産と出荷', { auto: 0.4 }),
  J('underwriter', '保険引受（アンダーライター）', 'finance', 3, 46, { risk: 40, stats: 35, finance: 40 }, ['insurance'], [8, 1, 2, 3, 5, 3], 'full', 'spec', [['risk', 0.8, 78], ['stats', 0.5, 70], ['law', 0.2, 45]], '保険契約のリスクを評価して条件を決める', { degree: 2, auto: 0.35 }),
  J('actuary', 'アクチュアリー', 'finance', 4, 85, { math: 70, stats: 75, risk: 60 }, ['insurance', 'bank'], [8, 1.5, 3, 4, 5, 4], 'full', 'spec', [['stats', 0.8, 95], ['risk', 0.6, 90], ['math', 0.5, 92]], '保険・年金の数理の専門家', { degree: 2, exp: 2, expFields: ['finance'] }),
  J('sre', 'SRE（信頼性エンジニア）', 'it', 4, 68, { cloud: 60, prog: 55, network: 45, security: 35 }, ['cloud', 'software', 'datacenter', 'ai'], [8, 2, 3, 4, 4, 5], 'full', 'spec', [['cloud', 0.9, 90], ['prog', 0.6, 85], ['security', 0.4, 75]], 'サービスを止めないための自動化と監視', { exp: 3, expFields: ['it'] }),
  J('mobile_dev', 'アプリ開発者', 'it', 2, 36, { prog: 40, design: 15 }, ['software', 'entertainment', 'bank'], [8, 1.5, 3, 3, 3, 4], 'full', 'spec', [['prog', 0.9, 75], ['design', 0.4, 55], ['db', 0.3, 50]], 'スマートフォンアプリの開発'),
  J('dc_tech', 'データセンター技術者', 'it', 2, 33, { itbasic: 35, electronics: 20, network: 20 }, ['datacenter', 'cloud'], [8, 1.5, 3, 3, 4, 5], 'full', 'spec', [['network', 0.7, 65], ['electronics', 0.5, 60], ['cloud', 0.3, 50]], 'サーバー・電源・冷却設備の運用。AI投資で求人が急増', { emerge: { ind: 'datacenter', size: 1.15 } }),
  J('space_eng', '宇宙機エンジニア', 'research', 4, 72, { mech: 60, electronics: 55, math: 60 }, ['space', 'aero', 'defense'], [9, 2, 3, 4, 3, 5], 'full', 'spec', [['mech', 0.7, 90], ['electronics', 0.6, 90], ['research', 0.4, 80]], '衛星・ロケットの設計と試験', { degree: 3, spec: ['eng', 'sci'] }),

  // ===== 経営層 =====
  J('dept_head', '事業部長', 'exec', 4, 95, { mgmt: 65, leadership: 65, corpfin: 45 }, ANY, [10, 2, 3, 5, 3, 3], 'full', 'none', [['mgmt', 0.8, 88], ['leadership', 0.6, 88], ['corpfin', 0.4, 70]], '事業部の業績責任者', { exp: 8, mgmtExp: 3, perf: 0.3 }),
  J('coo', 'COO', 'exec', 5, 170, { mgmt: 78, leadership: 75, pm: 60, corpfin: 55 }, ANY, [10, 2, 3, 5, 3, 3], 'full', 'none', [['mgmt', 0.7, 94], ['leadership', 0.5, 94]], '事業運営の最高責任者', { exp: 10, mgmtExp: 5, perf: 0.35 }),
  J('ceo', 'CEO', 'exec', 5, 250, { mgmt: 85, leadership: 80, corpfin: 70, negotiation: 70 }, ANY, [10, 2, 3, 5, 2, 3], 'full', 'none', [['mgmt', 0.6, 98], ['leadership', 0.5, 98], ['negotiation', 0.4, 92]], '企業の最高経営責任者。業績連動の報酬', { exp: 12, mgmtExp: 5, perf: 0.5 }),
];

// 求人数の多さの目安（入口の職ほど多い）
export const TIER_WEIGHT: Record<number, number> = { 1: 1.6, 2: 1.3, 3: 1, 4: 0.6, 5: 0.25 };

export const JOB_MAP: Record<string, JobDef> = Object.fromEntries(JOB_DEFS.map((d) => [d.id, d]));

// ===== 役職（キャリアパス） =====
export interface RankDef { name: string; mult: number; allow: number; years: number; stay: number; eval: number; skills?: Partial<Record<SkillId, number>>; core?: number; mgmt?: boolean; seats: number }
/** 管理職コース。mult=基本給の倍率、allow=役職手当（基本給比）、years=勤続年数、stay=現役職の在任年数、core=職務の主要スキル平均 */
export const MGMT_RANKS: RankDef[] = [
  { name: '新入社員', mult: 1.0, allow: 0, years: 0, stay: 0, eval: 0, seats: 1 },
  { name: '一般社員', mult: 1.06, allow: 0, years: 1, stay: 1, eval: 50, seats: 1 },
  { name: '上級社員', mult: 1.14, allow: 0, years: 3, stay: 1.5, eval: 55, core: 40, seats: 0.9 },
  { name: '主任', mult: 1.22, allow: 0.03, years: 4, stay: 1, eval: 60, core: 45, skills: { leadership: 25 }, seats: 0.8 },
  { name: '係長', mult: 1.32, allow: 0.05, years: 6, stay: 1.5, eval: 62, core: 50, skills: { leadership: 35, pm: 25 }, seats: 0.6, mgmt: true },
  { name: '課長', mult: 1.5, allow: 0.08, years: 8, stay: 2, eval: 65, core: 55, skills: { leadership: 45, mgmt: 30, pm: 35 }, seats: 0.45, mgmt: true },
  { name: '次長', mult: 1.7, allow: 0.1, years: 11, stay: 2, eval: 68, core: 60, skills: { leadership: 55, mgmt: 42 }, seats: 0.3, mgmt: true },
  { name: '部長', mult: 2.0, allow: 0.12, years: 13, stay: 2, eval: 70, core: 62, skills: { leadership: 62, mgmt: 55, corpfin: 35 }, seats: 0.22, mgmt: true },
  { name: '執行役員', mult: 2.6, allow: 0.15, years: 16, stay: 2, eval: 74, core: 65, skills: { leadership: 70, mgmt: 66, corpfin: 50, negotiation: 55 }, seats: 0.12, mgmt: true },
  { name: '取締役', mult: 3.3, allow: 0.18, years: 18, stay: 2, eval: 78, core: 68, skills: { leadership: 76, mgmt: 74, corpfin: 60 }, seats: 0.08, mgmt: true },
  { name: 'CEO', mult: 4.5, allow: 0.2, years: 20, stay: 2, eval: 82, core: 70, skills: { mgmt: 85, leadership: 80, corpfin: 70, negotiation: 70 }, seats: 0.05, mgmt: true },
];
/** 専門職コース：管理職にならなくても専門性で給与が上がる */
export const SPEC_RANKS: RankDef[] = [
  { name: '新入社員', mult: 1.0, allow: 0, years: 0, stay: 0, eval: 0, seats: 1 },
  { name: '一般社員', mult: 1.06, allow: 0, years: 1, stay: 1, eval: 50, seats: 1 },
  { name: '上級社員', mult: 1.15, allow: 0, years: 3, stay: 1.5, eval: 55, core: 50, seats: 0.9 },
  { name: '主任技師', mult: 1.28, allow: 0.03, years: 5, stay: 1.5, eval: 60, core: 60, seats: 0.75 },
  { name: '専門職', mult: 1.45, allow: 0.05, years: 7, stay: 2, eval: 64, core: 68, seats: 0.55 },
  { name: '上席専門職', mult: 1.7, allow: 0.07, years: 10, stay: 2, eval: 68, core: 76, seats: 0.35 },
  { name: '主幹専門職', mult: 2.0, allow: 0.09, years: 13, stay: 2, eval: 72, core: 83, seats: 0.2 },
  { name: 'プリンシパル', mult: 2.4, allow: 0.1, years: 16, stay: 2, eval: 76, core: 89, seats: 0.1 },
  { name: 'フェロー', mult: 3.0, allow: 0.12, years: 19, stay: 2, eval: 80, core: 94, seats: 0.05 },
];
/** 上位の職種は職種の月給自体が経験者の水準なので、役職による上げ幅を小さくする（段階3：6割、段階4以上：3割） */
const dampCache = new Map<string, RankDef[]>();
function damped(base: RankDef[], tier: number): RankDef[] {
  const k = tier >= 4 ? 0.3 : tier === 3 ? 0.6 : 1;
  if (k === 1) return base;
  const key = `${base === SPEC_RANKS ? 's' : 'm'}${k}`;
  let r = dampCache.get(key);
  if (!r) { r = base.map((x) => ({ ...x, mult: Math.round((1 + (x.mult - 1) * k) * 1000) / 1000 })); dampCache.set(key, r); }
  return r;
}
export function ladderOf(j: JobDef): RankDef[] {
  return j.track === 'spec' ? damped(SPEC_RANKS, j.tier) : j.track === 'mgmt' ? damped(MGMT_RANKS, j.tier) : [{ name: j.type === 'part' ? 'アルバイト' : j.field === 'exec' ? '役員' : '社員', mult: 1, allow: 0, years: 0, stay: 0, eval: 0, seats: 1 }];
}

// ===== 上場企業以外の雇用主（病院・事務所・大学など。いずれも架空） =====
export interface OrgDef { id: string; name: string; kind: OrgKind; size: number; pay: number; hue: number; shape: number; city: string }
export const ORGS: OrgDef[] = [
  { id: 'o_hosp1', name: '蒼都中央総合病院', kind: 'hospital', size: 3, pay: 1.05, hue: 200, shape: 2, city: '蒼都' },
  { id: 'o_hosp2', name: '白鷺大学医学部附属病院', kind: 'hospital', size: 3, pay: 1.0, hue: 160, shape: 4, city: '白鷺' },
  { id: 'o_clinic', name: '湊川みなとクリニック', kind: 'clinic', size: 1, pay: 0.95, hue: 120, shape: 1, city: '湊川' },
  { id: 'o_pharm', name: 'ひまわり調剤薬局', kind: 'pharmacy', size: 1, pay: 1.0, hue: 45, shape: 3, city: '浪華' },
  { id: 'o_law', name: '子午線綜合法律事務所', kind: 'law', size: 2, pay: 1.15, hue: 230, shape: 5, city: '蒼都' },
  { id: 'o_audit', name: '湊川監査法人', kind: 'audit', size: 2, pay: 1.1, hue: 210, shape: 6, city: '湊川' },
  { id: 'o_consult', name: 'アウロラ・コンサルティング', kind: 'consult', size: 2, pay: 1.2, hue: 280, shape: 0, city: '蒼都' },
  { id: 'o_univ', name: '蒼都工科大学', kind: 'univ', size: 2, pay: 0.95, hue: 15, shape: 7, city: '蒼都' },
  { id: 'o_lab', name: '国立先端科学研究機構', kind: 'lab', size: 2, pay: 1.0, hue: 190, shape: 2, city: '白鷺' },
  { id: 'o_gov', name: '瑞穂国 中央行政庁', kind: 'gov', size: 3, pay: 0.95, hue: 0, shape: 4, city: '蒼都' },
  { id: 'o_city', name: '浪華市役所', kind: 'gov', size: 2, pay: 0.9, hue: 30, shape: 1, city: '浪華' },
  { id: 'o_air', name: '瑞穂スカイライン航空', kind: 'airline', size: 3, pay: 1.1, hue: 215, shape: 3, city: '蒼都' },
  { id: 'o_school', name: '学校法人あおば学園', kind: 'school', size: 1, pay: 0.95, hue: 100, shape: 5, city: '白鷺' },
  { id: 'o_local', name: '街の食堂 こもれび', kind: 'local', size: 1, pay: 0.92, hue: 25, shape: 0, city: '湊川' },
  { id: 'o_studio', name: 'スタジオ・ルクス', kind: 'studio', size: 1, pay: 1.0, hue: 320, shape: 6, city: '蒼都' },
];
export const ORG_MAP: Record<string, OrgDef> = Object.fromEntries(ORGS.map((o) => [o.id, o]));
