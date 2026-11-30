// 架空の資格。現実の資格をモチーフにしているが、名称・認定団体・ロゴはすべてゲーム内の創作。
// 試験は決まった月（1か月=20日）の15日に実施。申込は試験日の前日まで。
import type { SkillId } from './skills';
import type { DegreeLevel, DegreeSpec, Field } from './jobs';

export type CertId =
  | 'itp' | 'fe' | 'ap' | 'na' | 'np' | 'ca' | 'sp' | 'da' | 'aie'
  | 'fp' | 'sec' | 'bk' | 'cfa' | 'cpa' | 'pr' | 'bm' | 'pmp' | 'mc'
  | 'md' | 'rn' | 'ph' | 'bar' | 'arch' | 'pilot'
  | 'eng' | 'chn' | 'store' | 'logi' | 'medoff' | 'web';

export interface CertDef {
  id: CertId;
  name: string;
  /** 認定団体（架空） */
  body: string;
  field: Field;
  fee: number;
  /** 試験を行う月（1〜12） */
  months: number[];
  /** 合格に必要な知識（スキルの目安） */
  skills: Partial<Record<SkillId, number>>;
  /** 受験資格 */
  elig?: { degree?: DegreeLevel; spec?: DegreeSpec[]; exp?: number; expFields?: Field[]; certs?: CertId[] };
  /** 推奨学習時間 */
  hours: number;
  /** 合格基準（100点満点） */
  pass: number;
  /** 合格率の参考値 */
  rate: number;
  /** 有効期間（年）。0は無期限 */
  valid: number;
  /** 更新に必要なスキル（目安からの差）と更新料 */
  renewFee?: number;
  /** 資格手当（月額・関連分野の職に就いているとき） */
  allowance: number;
  /** ロゴの色 */
  hue: number;
  desc: string;
}

const C = (d: CertDef) => d;
export const CERT_DEFS: CertDef[] = [
  // IT
  C({ id: 'itp', name: 'IT基礎認定', body: '情報技能振興機構', field: 'it', fee: 7_500, months: [1, 3, 5, 7, 9, 11], skills: { itbasic: 22, office: 10 }, hours: 40, pass: 60, rate: 52, valid: 0, allowance: 3_000, hue: 200, desc: 'ITを使うすべての社会人向けの入門資格' }),
  C({ id: 'fe', name: '情報技術者認定', body: '情報技能振興機構', field: 'it', fee: 7_500, months: [2, 6, 10], skills: { itbasic: 38, prog: 30, db: 20, network: 20 }, hours: 150, pass: 60, rate: 40, valid: 0, allowance: 8_000, hue: 210, desc: 'ITエンジニアの登竜門となる基本資格' }),
  C({ id: 'ap', name: '高度情報技術者認定', body: '情報技能振興機構', field: 'it', fee: 7_500, months: [4, 10], skills: { itbasic: 55, prog: 45, network: 40, security: 35, pm: 25 }, elig: { certs: ['fe'] }, hours: 400, pass: 60, rate: 22, valid: 0, allowance: 15_000, hue: 220, desc: '設計・管理まで問われる応用レベル' }),
  C({ id: 'na', name: 'Network Associate', body: 'ネットワーク技術者協会', field: 'it', fee: 40_000, months: [1, 4, 7, 10], skills: { network: 42, itbasic: 35 }, hours: 120, pass: 65, rate: 45, valid: 3, renewFee: 20_000, allowance: 10_000, hue: 190, desc: 'ネットワーク構築の基礎を証明する資格' }),
  C({ id: 'np', name: 'Network Professional', body: 'ネットワーク技術者協会', field: 'it', fee: 60_000, months: [3, 9], skills: { network: 65, security: 40, itbasic: 50 }, elig: { certs: ['na'] }, hours: 350, pass: 70, rate: 28, valid: 3, renewFee: 30_000, allowance: 20_000, hue: 185, desc: '大規模ネットワークの設計者向け上位資格' }),
  C({ id: 'ca', name: 'Cloud Architect', body: '国際クラウド技術者協議会', field: 'it', fee: 30_000, months: [2, 5, 8, 11], skills: { cloud: 60, network: 45, security: 35 }, hours: 300, pass: 72, rate: 33, valid: 3, renewFee: 15_000, allowance: 20_000, hue: 30, desc: 'クラウド設計の実務能力を認定' }),
  C({ id: 'sp', name: 'Security Professional', body: '国際情報保全認証機構', field: 'it', fee: 90_000, months: [6, 12], skills: { security: 65, network: 50, law: 25, risk: 30 }, elig: { exp: 3, expFields: ['it'] }, hours: 500, pass: 70, rate: 25, valid: 3, renewFee: 25_000, allowance: 30_000, hue: 0, desc: '情報セキュリティの上級専門家資格（実務経験が必要）' }),
  C({ id: 'da', name: 'データ分析士', body: '統計データ活用協会', field: 'it', fee: 15_000, months: [3, 9], skills: { data: 45, stats: 45, db: 30 }, hours: 200, pass: 65, rate: 38, valid: 0, allowance: 10_000, hue: 260, desc: '統計とデータ活用の実務力' }),
  C({ id: 'aie', name: 'AIエンジニア認定', body: '機械知能技術協会', field: 'it', fee: 33_000, months: [5, 11], skills: { ai: 55, math: 50, prog: 50, data: 45 }, hours: 350, pass: 70, rate: 30, valid: 0, allowance: 20_000, hue: 280, desc: '機械学習の理論と実装を問う' }),
  // 金融・経営
  C({ id: 'fp', name: 'Financial Planner', body: 'ファイナンシャル技能協会', field: 'finance', fee: 9_000, months: [1, 5, 9], skills: { finance: 40, invest: 25, law: 15 }, hours: 120, pass: 60, rate: 45, valid: 0, allowance: 5_000, hue: 140, desc: '家計・保険・税金・年金の総合知識' }),
  C({ id: 'sec', name: '証券外務資格', body: '証券取引業協会', field: 'finance', fee: 13_000, months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], skills: { finance: 32, invest: 28, law: 12 }, hours: 60, pass: 70, rate: 65, valid: 0, allowance: 3_000, hue: 120, desc: '証券を販売するのに必要な資格' }),
  C({ id: 'bk', name: '簿記検定（上級）', body: '商業技能検定会', field: 'legal', fee: 5_500, months: [2, 6, 11], skills: { accounting: 40, office: 25 }, hours: 250, pass: 70, rate: 25, valid: 0, allowance: 5_000, hue: 40, desc: '企業会計の実務レベルを証明' }),
  C({ id: 'cfa', name: 'Financial Analyst', body: '国際証券アナリスト協会', field: 'finance', fee: 150_000, months: [6, 12], skills: { invest: 65, corpfin: 55, econ: 55, accounting: 50, risk: 40 }, elig: { degree: 2 }, hours: 900, pass: 70, rate: 40, valid: 0, allowance: 30_000, hue: 210, desc: '投資分析の国際的な専門資格（3段階を1回の試験に簡略化）' }),
  C({ id: 'cpa', name: 'Professional Accountant', body: '会計専門職認定委員会', field: 'legal', fee: 20_000, months: [8], skills: { accounting: 72, corpfin: 50, law: 45 }, elig: { certs: ['bk'] }, hours: 3000, pass: 75, rate: 10, valid: 0, allowance: 40_000, hue: 220, desc: '監査業務を行える会計の最高峰資格' }),
  C({ id: 'pr', name: 'Property Specialist', body: '不動産取引適正化機構', field: 'realestate', fee: 8_200, months: [10], skills: { realestate: 45, law: 30 }, hours: 300, pass: 70, rate: 17, valid: 0, allowance: 20_000, hue: 30, desc: '不動産取引の重要事項説明ができる資格' }),
  C({ id: 'bm', name: 'Business Manager', body: '経営実務協会', field: 'exec', fee: 12_000, months: [4, 10], skills: { mgmt: 45, corpfin: 35, marketing: 30, leadership: 35 }, hours: 300, pass: 65, rate: 30, valid: 0, allowance: 10_000, hue: 260, desc: '経営管理の体系的な知識を認定' }),
  C({ id: 'pmp', name: 'Project Manager Professional', body: '国際プロジェクト管理協会', field: 'consulting', fee: 55_000, months: [3, 6, 9, 12], skills: { pm: 55, leadership: 40, comm: 40 }, elig: { exp: 3 }, hours: 250, pass: 70, rate: 60, valid: 3, renewFee: 15_000, allowance: 15_000, hue: 160, desc: 'プロジェクト管理の国際的な資格（実務経験が必要）' }),
  C({ id: 'mc', name: '経営診断士', body: '経営実務協会', field: 'consulting', fee: 30_000, months: [8], skills: { mgmt: 55, corpfin: 50, accounting: 45, marketing: 40, law: 30 }, hours: 1000, pass: 65, rate: 18, valid: 5, renewFee: 20_000, allowance: 20_000, hue: 280, desc: '中小企業の経営を診断・助言する資格' }),
  // 専門職（学位が必要）
  C({ id: 'md', name: '医師国家認定', body: '瑞穂国 保健医療院', field: 'medical', fee: 15_000, months: [2], skills: { medicine: 70, research: 25 }, elig: { spec: ['md'] }, hours: 1500, pass: 70, rate: 90, valid: 0, allowance: 0, hue: 0, desc: '医師として働くための国家認定。医科大学（6年）の卒業が必要' }),
  C({ id: 'rn', name: '看護師国家認定', body: '瑞穂国 保健医療院', field: 'medical', fee: 5_400, months: [2], skills: { medicine: 42 }, elig: { spec: ['nurse'] }, hours: 600, pass: 65, rate: 90, valid: 0, allowance: 0, hue: 340, desc: '看護学部・看護専門学校の卒業が必要' }),
  C({ id: 'ph', name: '薬剤師国家認定', body: '瑞穂国 保健医療院', field: 'medical', fee: 6_800, months: [2], skills: { pharmacy: 52, medicine: 30 }, elig: { spec: ['pharm'] }, hours: 1200, pass: 65, rate: 70, valid: 0, allowance: 0, hue: 50, desc: '薬学部（6年）の卒業が必要' }),
  C({ id: 'bar', name: '法曹認定', body: '瑞穂国 司法院', field: 'legal', fee: 28_000, months: [5], skills: { law: 75, negotiation: 30 }, elig: { spec: ['jd'] }, hours: 4000, pass: 70, rate: 40, valid: 0, allowance: 0, hue: 230, desc: '弁護士として働くための認定。法科大学院の修了が必要' }),
  C({ id: 'arch', name: '一級建築認定', body: '建築技術者協会', field: 'construction', fee: 17_000, months: [7], skills: { architecture: 60, math: 40, law: 20 }, elig: { exp: 2, expFields: ['construction'] }, hours: 1000, pass: 65, rate: 12, valid: 0, allowance: 20_000, hue: 20, desc: '大規模建築物を設計できる資格' }),
  C({ id: 'pilot', name: '航空操縦士認定', body: '瑞穂国 航空安全局', field: 'aviation', fee: 80_000, months: [3, 9], skills: { mech: 40, english: 55, math: 45 }, elig: { spec: ['aviation'] }, hours: 1500, pass: 75, rate: 70, valid: 0, allowance: 0, hue: 205, desc: '航空大学校の修了が必要' }),
  // 語学・実務
  C({ id: 'eng', name: 'ビジネス英語検定', body: '国際語学評価センター', field: 'office', fee: 7_800, months: [1, 3, 5, 7, 9, 11], skills: { english: 45 }, hours: 200, pass: 60, rate: 50, valid: 2, renewFee: 7_800, allowance: 5_000, hue: 10, desc: 'ビジネス英語の運用力（2年ごとに再受験）' }),
  C({ id: 'chn', name: 'ビジネス中国語検定', body: '国際語学評価センター', field: 'office', fee: 7_800, months: [2, 6, 10], skills: { chinese: 45 }, hours: 250, pass: 60, rate: 45, valid: 2, renewFee: 7_800, allowance: 5_000, hue: 355, desc: 'ビジネス中国語の運用力' }),
  C({ id: 'store', name: '販売管理士', body: '流通技能検定会', field: 'retail', fee: 7_700, months: [2, 7], skills: { store: 35, service: 30, marketing: 15 }, hours: 100, pass: 70, rate: 55, valid: 0, allowance: 5_000, hue: 90, desc: '小売店の運営と販売計画' }),
  C({ id: 'logi', name: '物流管理士', body: '流通技能検定会', field: 'logistics', fee: 7_700, months: [4, 11], skills: { logistics: 40, inventory: 35 }, hours: 120, pass: 65, rate: 45, valid: 0, allowance: 5_000, hue: 60, desc: '物流センターと配送網の管理' }),
  C({ id: 'medoff', name: '医療事務認定', body: '医療実務技能協会', field: 'medical', fee: 7_700, months: [1, 4, 7, 10], skills: { office: 25, medicine: 15 }, hours: 80, pass: 70, rate: 60, valid: 0, allowance: 3_000, hue: 170, desc: '診療報酬の請求事務' }),
  C({ id: 'web', name: 'Webデザイン認定', body: 'デジタル表現技能協会', field: 'creative', fee: 6_000, months: [3, 6, 9, 12], skills: { design: 35, itbasic: 20 }, hours: 100, pass: 70, rate: 55, valid: 0, allowance: 5_000, hue: 300, desc: 'Webデザインの基礎技能' }),
];
export const CERT_MAP = Object.fromEntries(CERT_DEFS.map((d) => [d.id, d])) as Record<CertId, CertDef>;
