// 教育機関と課程（すべて架空）。課程は学習時間の積み上げで進み、所定の年数と時間を満たすと学位が出る。
import type { SkillId } from './skills';
import type { DegreeLevel, DegreeSpec } from './jobs';

export type SchoolKind = 'training' | 'it_voc' | 'biz_voc' | 'eng_voc' | 'univ' | 'tech_univ' | 'econ_univ' | 'med_univ' | 'law_school' | 'grad' | 'biz_school' | 'aviation';
export const SCHOOL_KIND_NAME: Record<SchoolKind, string> = {
  training: '職業訓練校', it_voc: 'IT専門学校', biz_voc: '商業専門学校', eng_voc: '工業専門学校', univ: '一般大学', tech_univ: '工科大学',
  econ_univ: '経済大学', med_univ: '医科大学', law_school: '法科大学院', grad: '大学院', biz_school: 'ビジネススクール', aviation: '航空大学校',
};

export type StudyMode = 'full' | 'evening' | 'online';
export const MODE_NAME: Record<StudyMode, string> = { full: '全日制', evening: '夜間・週末', online: '通信制' };

export interface SchoolDef { id: string; name: string; kind: SchoolKind; hue: number; desc: string }
export interface ProgramDef {
  id: string;
  school: string;
  name: string;
  /** 修業年数（全日制） */
  years: number;
  /** 学費（年額・全日制）。夜間・通信は modeFee 倍 */
  fee: number;
  /** 入学金 */
  entry: number;
  modes: StudyMode[];
  /** 入学条件：学歴・学位・スキル（入試の目安）・実務経験 */
  req: { degree?: DegreeLevel; spec?: DegreeSpec[]; skills?: Partial<Record<SkillId, number>>; exp?: number };
  /** 取得できる学位 */
  grant: { level: DegreeLevel; spec: DegreeSpec; name: string };
  /** 学習で伸びるスキル [スキル, 配分, 上限] */
  gains: [SkillId, number, number][];
  /** 職業訓練：失業中は訓練手当（月額） */
  allowance?: number;
}

export const MODE_FEE: Record<StudyMode, number> = { full: 1, evening: 0.75, online: 0.45 };
/** 課程の必要時間＝修業年数×この時間 */
export const HOURS_PER_YEAR = 900;
/** 全日制の1日の授業時間（平日） */
export const FULL_DAY_HOURS = 6;

export const SCHOOLS: SchoolDef[] = [
  { id: 'kunren', name: '公共職業訓練センター', kind: 'training', hue: 120, desc: '受講料無料。失業中なら訓練手当が出る' },
  { id: 'techvoc', name: '蒼都テクノロジー専門学校', kind: 'it_voc', hue: 200, desc: '実習中心のIT専門学校。夜間部あり' },
  { id: 'bizvoc', name: '浪華ビジネス専門学校', kind: 'biz_voc', hue: 40, desc: '会計・販売・医療事務の専門学校' },
  { id: 'engvoc', name: '湊川工業技術専門学校', kind: 'eng_voc', hue: 20, desc: '機械・電気・建築の技術者を育てる' },
  { id: 'nurse', name: '白鷺看護専門学校', kind: 'biz_voc', hue: 340, desc: '看護師国家認定の受験資格が得られる' },
  { id: 'univ', name: '瑞穂総合大学', kind: 'univ', hue: 230, desc: '文系・理系の総合大学。通信教育部あり' },
  { id: 'techuniv', name: '蒼都工科大学', kind: 'tech_univ', hue: 15, desc: '情報・電子・機械・建築の工学系大学' },
  { id: 'econuniv', name: '浪華経済大学', kind: 'econ_univ', hue: 150, desc: '経済・経営・会計・金融に強い' },
  { id: 'meduniv', name: '白鷺医科大学', kind: 'med_univ', hue: 0, desc: '医学部（6年）・薬学部（6年）' },
  { id: 'lawschool', name: '子午線法科大学院', kind: 'law_school', hue: 260, desc: '法曹認定の受験資格が得られる' },
  { id: 'grad', name: '瑞穂総合大学 大学院', kind: 'grad', hue: 235, desc: '修士・博士課程。研究職への道' },
  { id: 'mba', name: '蒼都ビジネススクール', kind: 'biz_school', hue: 45, desc: '働きながら通える夜間MBA' },
  { id: 'aviation', name: '国立航空大学校', kind: 'aviation', hue: 205, desc: 'パイロットを養成する。選抜は厳しい' },
];
export const SCHOOL_MAP = Object.fromEntries(SCHOOLS.map((s) => [s.id, s]));

const P = (d: ProgramDef) => d;
export const PROGRAMS: ProgramDef[] = [
  // 職業訓練（半年・無料）
  P({ id: 'kr_it', school: 'kunren', name: 'IT基礎科（6か月）', years: 0.5, fee: 0, entry: 0, modes: ['full'], req: {}, grant: { level: 0, spec: 'voc', name: '修了証' }, gains: [['itbasic', 0.5, 40], ['office', 0.3, 40], ['prog', 0.2, 25]], allowance: 100_000 }),
  P({ id: 'kr_acct', school: 'kunren', name: '経理事務科（6か月）', years: 0.5, fee: 0, entry: 0, modes: ['full'], req: {}, grant: { level: 0, spec: 'voc', name: '修了証' }, gains: [['accounting', 0.5, 40], ['office', 0.5, 45]], allowance: 100_000 }),
  P({ id: 'kr_logi', school: 'kunren', name: '物流・倉庫科（6か月）', years: 0.5, fee: 0, entry: 0, modes: ['full'], req: {}, grant: { level: 0, spec: 'voc', name: '修了証' }, gains: [['logistics', 0.5, 40], ['inventory', 0.5, 40]], allowance: 100_000 }),
  P({ id: 'kr_mech', school: 'kunren', name: '機械・電気科（6か月）', years: 0.5, fee: 0, entry: 0, modes: ['full'], req: {}, grant: { level: 0, spec: 'voc', name: '修了証' }, gains: [['mech', 0.5, 40], ['electronics', 0.5, 35]], allowance: 100_000 }),
  // 専門学校（2年）
  P({ id: 'tv_sys', school: 'techvoc', name: '情報システム科', years: 2, fee: 1_200_000, entry: 150_000, modes: ['full', 'evening'], req: {}, grant: { level: 1, spec: 'it', name: '専門士（情報）' }, gains: [['itbasic', 0.25, 65], ['prog', 0.35, 60], ['network', 0.2, 55], ['db', 0.2, 50]] }),
  P({ id: 'tv_net', school: 'techvoc', name: 'ネットワーク・セキュリティ科', years: 2, fee: 1_250_000, entry: 150_000, modes: ['full', 'evening'], req: {}, grant: { level: 1, spec: 'it', name: '専門士（情報）' }, gains: [['itbasic', 0.25, 65], ['network', 0.4, 62], ['security', 0.25, 55], ['cloud', 0.1, 40]] }),
  P({ id: 'tv_design', school: 'techvoc', name: 'デザイン・映像科', years: 2, fee: 1_300_000, entry: 150_000, modes: ['full', 'evening'], req: {}, grant: { level: 1, spec: 'voc', name: '専門士（デザイン）' }, gains: [['design', 0.5, 65], ['video', 0.35, 60], ['itbasic', 0.15, 45]] }),
  P({ id: 'bv_acct', school: 'bizvoc', name: '会計ビジネス科', years: 2, fee: 1_000_000, entry: 120_000, modes: ['full', 'evening'], req: {}, grant: { level: 1, spec: 'biz', name: '専門士（商業実務）' }, gains: [['accounting', 0.45, 62], ['office', 0.3, 65], ['finance', 0.25, 45]] }),
  P({ id: 'bv_retail', school: 'bizvoc', name: '流通・販売科', years: 2, fee: 950_000, entry: 120_000, modes: ['full', 'evening'], req: {}, grant: { level: 1, spec: 'biz', name: '専門士（商業実務）' }, gains: [['store', 0.3, 60], ['marketing', 0.25, 50], ['sales', 0.25, 55], ['logistics', 0.2, 45]] }),
  P({ id: 'bv_med', school: 'bizvoc', name: '医療事務科', years: 1, fee: 900_000, entry: 100_000, modes: ['full', 'evening'], req: {}, grant: { level: 1, spec: 'voc', name: '専門士（医療事務）' }, gains: [['office', 0.5, 60], ['medicine', 0.4, 35], ['service', 0.1, 45]] }),
  P({ id: 'ns_nurse', school: 'nurse', name: '看護学科（3年）', years: 3, fee: 900_000, entry: 200_000, modes: ['full'], req: { skills: { math: 20, comm: 20 } }, grant: { level: 1, spec: 'nurse', name: '専門士（看護）' }, gains: [['medicine', 0.7, 65], ['comm', 0.15, 55], ['pharmacy', 0.15, 35]] }),
  P({ id: 'ev_mech', school: 'engvoc', name: '機械・ロボット科', years: 2, fee: 1_100_000, entry: 150_000, modes: ['full', 'evening'], req: {}, grant: { level: 1, spec: 'eng', name: '専門士（工業）' }, gains: [['mech', 0.5, 62], ['electronics', 0.25, 50], ['prog', 0.25, 45]] }),
  P({ id: 'ev_elec', school: 'engvoc', name: '電気・電子科', years: 2, fee: 1_100_000, entry: 150_000, modes: ['full', 'evening'], req: {}, grant: { level: 1, spec: 'eng', name: '専門士（工業）' }, gains: [['electronics', 0.6, 62], ['math', 0.2, 45], ['mech', 0.2, 45]] }),
  P({ id: 'ev_arch', school: 'engvoc', name: '建築科', years: 2, fee: 1_150_000, entry: 150_000, modes: ['full', 'evening'], req: {}, grant: { level: 1, spec: 'arch', name: '専門士（建築）' }, gains: [['architecture', 0.6, 60], ['math', 0.2, 45], ['law', 0.2, 30]] }),
  // 大学（4年）
  P({ id: 'u_econ', school: 'univ', name: '経済学部', years: 4, fee: 900_000, entry: 250_000, modes: ['full', 'online'], req: { skills: { math: 25, english: 25 } }, grant: { level: 2, spec: 'econ', name: '学士（経済学）' }, gains: [['econ', 0.35, 65], ['finance', 0.25, 60], ['stats', 0.2, 55], ['english', 0.2, 55]] }),
  P({ id: 'u_law', school: 'univ', name: '法学部', years: 4, fee: 900_000, entry: 250_000, modes: ['full', 'online'], req: { skills: { english: 25, office: 20 } }, grant: { level: 2, spec: 'law', name: '学士（法学）' }, gains: [['law', 0.55, 68], ['comm', 0.15, 55], ['negotiation', 0.15, 50], ['english', 0.15, 55]] }),
  P({ id: 'u_lit', school: 'univ', name: '外国語学部', years: 4, fee: 900_000, entry: 250_000, modes: ['full', 'online'], req: { skills: { english: 30 } }, grant: { level: 2, spec: 'lit', name: '学士（文学）' }, gains: [['english', 0.5, 80], ['chinese', 0.35, 70], ['comm', 0.15, 60]] }),
  P({ id: 'u_info', school: 'univ', name: '情報学部', years: 4, fee: 1_100_000, entry: 250_000, modes: ['full', 'online'], req: { skills: { math: 30, itbasic: 20 } }, grant: { level: 2, spec: 'it', name: '学士（情報学）' }, gains: [['prog', 0.3, 68], ['db', 0.2, 60], ['data', 0.2, 55], ['math', 0.15, 60], ['stats', 0.15, 55]] }),
  P({ id: 'tu_cs', school: 'techuniv', name: '情報工学科', years: 4, fee: 1_300_000, entry: 280_000, modes: ['full', 'evening'], req: { skills: { math: 35, itbasic: 25 } }, grant: { level: 2, spec: 'it', name: '学士（工学）' }, gains: [['prog', 0.3, 72], ['math', 0.2, 68], ['ai', 0.15, 55], ['network', 0.15, 58], ['data', 0.2, 60]] }),
  P({ id: 'tu_ee', school: 'techuniv', name: '電子工学科', years: 4, fee: 1_300_000, entry: 280_000, modes: ['full', 'evening'], req: { skills: { math: 35 } }, grant: { level: 2, spec: 'eng', name: '学士（工学）' }, gains: [['electronics', 0.5, 72], ['math', 0.25, 68], ['research', 0.25, 50]] }),
  P({ id: 'tu_me', school: 'techuniv', name: '機械工学科', years: 4, fee: 1_300_000, entry: 280_000, modes: ['full', 'evening'], req: { skills: { math: 35 } }, grant: { level: 2, spec: 'eng', name: '学士（工学）' }, gains: [['mech', 0.5, 72], ['math', 0.25, 68], ['electronics', 0.25, 55]] }),
  P({ id: 'tu_arch', school: 'techuniv', name: '建築学科', years: 4, fee: 1_300_000, entry: 280_000, modes: ['full'], req: { skills: { math: 35 } }, grant: { level: 2, spec: 'arch', name: '学士（工学）' }, gains: [['architecture', 0.6, 72], ['math', 0.2, 62], ['design', 0.2, 55]] }),
  P({ id: 'eu_mgmt', school: 'econuniv', name: '経営学部', years: 4, fee: 950_000, entry: 250_000, modes: ['full', 'evening', 'online'], req: { skills: { math: 20, comm: 25 } }, grant: { level: 2, spec: 'econ', name: '学士（経営学）' }, gains: [['mgmt', 0.25, 55], ['marketing', 0.25, 60], ['accounting', 0.2, 55], ['corpfin', 0.15, 50], ['leadership', 0.15, 45]] }),
  P({ id: 'eu_acct', school: 'econuniv', name: '会計学部', years: 4, fee: 950_000, entry: 250_000, modes: ['full', 'evening', 'online'], req: { skills: { math: 25, office: 20 } }, grant: { level: 2, spec: 'econ', name: '学士（会計学）' }, gains: [['accounting', 0.5, 72], ['corpfin', 0.25, 60], ['law', 0.25, 50]] }),
  P({ id: 'eu_fin', school: 'econuniv', name: '金融学部', years: 4, fee: 950_000, entry: 250_000, modes: ['full', 'evening', 'online'], req: { skills: { math: 30, english: 20 } }, grant: { level: 2, spec: 'econ', name: '学士（金融学）' }, gains: [['finance', 0.3, 70], ['invest', 0.3, 65], ['econ', 0.2, 62], ['risk', 0.2, 55]] }),
  // 医科大学（6年・全日制のみ）
  P({ id: 'mu_md', school: 'meduniv', name: '医学部医学科（6年）', years: 6, fee: 3_000_000, entry: 1_000_000, modes: ['full'], req: { skills: { math: 55, research: 25, english: 40, medicine: 15 } }, grant: { level: 2, spec: 'md', name: '学士（医学）' }, gains: [['medicine', 0.7, 82], ['research', 0.15, 60], ['pharmacy', 0.15, 50]] }),
  P({ id: 'mu_ph', school: 'meduniv', name: '薬学部（6年）', years: 6, fee: 2_000_000, entry: 400_000, modes: ['full'], req: { skills: { math: 40, research: 15 } }, grant: { level: 2, spec: 'pharm', name: '学士（薬学）' }, gains: [['pharmacy', 0.6, 78], ['medicine', 0.25, 55], ['research', 0.15, 55]] }),
  P({ id: 'mu_ns', school: 'meduniv', name: '看護学部（4年）', years: 4, fee: 1_500_000, entry: 300_000, modes: ['full'], req: { skills: { math: 25, comm: 25 } }, grant: { level: 2, spec: 'nurse', name: '学士（看護学）' }, gains: [['medicine', 0.65, 70], ['comm', 0.15, 60], ['research', 0.2, 45]] }),
  // 大学院
  P({ id: 'ls_jd', school: 'lawschool', name: '法務研究科（3年）', years: 3, fee: 1_500_000, entry: 300_000, modes: ['full', 'evening'], req: { degree: 2, skills: { law: 40 } }, grant: { level: 4, spec: 'jd', name: '法務博士（専門職）' }, gains: [['law', 0.75, 85], ['negotiation', 0.25, 65]] }),
  P({ id: 'g_cs', school: 'grad', name: '情報科学研究科 修士課程', years: 2, fee: 800_000, entry: 280_000, modes: ['full', 'evening'], req: { degree: 2, skills: { prog: 45, math: 45 } }, grant: { level: 3, spec: 'it', name: '修士（情報科学）' }, gains: [['ai', 0.35, 78], ['data', 0.25, 75], ['research', 0.25, 70], ['math', 0.15, 75]] }),
  P({ id: 'g_econ', school: 'grad', name: '経済学研究科 修士課程', years: 2, fee: 800_000, entry: 280_000, modes: ['full', 'evening'], req: { degree: 2, skills: { econ: 45, stats: 35 } }, grant: { level: 3, spec: 'econ', name: '修士（経済学）' }, gains: [['econ', 0.4, 82], ['stats', 0.3, 75], ['research', 0.3, 70]] }),
  P({ id: 'g_eng', school: 'grad', name: '工学研究科 修士課程', years: 2, fee: 800_000, entry: 280_000, modes: ['full'], req: { degree: 2, skills: { math: 50 } }, grant: { level: 3, spec: 'eng', name: '修士（工学）' }, gains: [['research', 0.35, 75], ['electronics', 0.25, 80], ['mech', 0.2, 80], ['math', 0.2, 78]] }),
  P({ id: 'g_phd', school: 'grad', name: '博士後期課程（3年）', years: 3, fee: 600_000, entry: 280_000, modes: ['full'], req: { degree: 3, skills: { research: 55 } }, grant: { level: 4, spec: 'sci', name: '博士' }, gains: [['research', 0.6, 92], ['stats', 0.2, 85], ['math', 0.2, 85]] }),
  P({ id: 'bs_mba', school: 'mba', name: 'MBA（経営管理修士）', years: 2, fee: 2_500_000, entry: 300_000, modes: ['full', 'evening'], req: { degree: 2, exp: 3, skills: { comm: 40 } }, grant: { level: 3, spec: 'mba', name: '経営管理修士（MBA）' }, gains: [['mgmt', 0.35, 78], ['corpfin', 0.25, 72], ['marketing', 0.15, 70], ['leadership', 0.15, 72], ['negotiation', 0.1, 65]] }),
  P({ id: 'av_pilot', school: 'aviation', name: '操縦科（2年）', years: 2, fee: 1_500_000, entry: 300_000, modes: ['full'], req: { degree: 1, skills: { math: 40, english: 45 } }, grant: { level: 1, spec: 'aviation', name: '修了（操縦）' }, gains: [['mech', 0.35, 62], ['english', 0.35, 72], ['math', 0.3, 60]] }),
];
export const PROGRAM_MAP = Object.fromEntries(PROGRAMS.map((p) => [p.id, p])) as Record<string, ProgramDef>;
