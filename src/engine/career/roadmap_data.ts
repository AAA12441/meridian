// キャリアロードマップ（v26.4）の定義：目標（コース）・ルートの種類・達成後の上位キャリア・保存データの形。
// 目標は ROAD_GOALS に1行足せば増える（id は変えない。セーブに保存される）。どの職業も `job:<職業id>` で目標にできる。
import type { SkillId } from './skills';
import type { CertId } from './certs';
import type { StudyMode } from './schools';

export type RouteKind = 'fast' | 'save' | 'balance' | 'work' | 'stable' | 'income';
export const ROUTE_KINDS: RouteKind[] = ['fast', 'save', 'balance', 'work', 'stable', 'income'];
export const ROUTE_INFO: Record<RouteKind, { name: string; short: string; desc: string }> = {
  fast: { name: '最短ルート', short: '最短', desc: 'できるだけ早く目標に届く。学習時間を増やし、応募できる最低限の水準を目指す' },
  save: { name: '節約ルート', short: '節約', desc: '受講費用を最小限に。無料・低価格の講座と実務経験を中心に進める' },
  balance: { name: 'バランスルート', short: 'バランス', desc: '費用と期間の釣り合いを重視。推奨スキルの9割を目指す' },
  work: { name: '仕事両立ルート', short: '両立', desc: '今の仕事を続けながら学ぶ。学校は夜間・通信、学習時間は今の設定のまま' },
  stable: { name: '安定重視ルート', short: '安定', desc: '採用の確実さを重視。推奨スキルを満たし、関連資格も取る' },
  income: { name: '高収入ルート', short: '高収入', desc: '入社時の役職と資格手当で年収を上げる。上位職につながるスキルも伸ばす' },
};

export type GoalCat = 'it' | 'finance' | 'biz' | 'pro' | 'work' | 'purpose';
export const GOAL_CAT_NAME: Record<GoalCat, string> = { it: 'IT・テクノロジー', finance: '金融・会計', biz: '経営・起業', pro: '専門職', work: 'ビジネス・公共', purpose: '目的から選ぶ' };

/** 事業（起業）の目標 */
export type BizKind = 'solo' | 'firm' | 'ipo';
/** 目的の目標：候補の職業から選ぶ基準 */
export type PickKind = 'income' | 'stable' | 'growth' | 'quick';

export interface GoalDef {
  id: string;
  name: string;
  cat: GoalCat;
  desc: string;
  /** 目標の職業 */
  job?: string;
  /** 候補から選ぶ（目的の目標） */
  pick?: PickKind;
  /** 事業の目標 */
  biz?: BizKind;
  /** 身につけるスキル（事業・能力の目標） */
  skills?: Partial<Record<SkillId, number>>;
  /** 安定重視・高収入ルートで取る資格 */
  certs?: CertId[];
  /** スキルだけの目標（就職・起業の手続きはない） */
  skillOnly?: boolean;
}

export const ROAD_GOALS: GoalDef[] = [
  // IT
  { id: 'it_eng', name: 'ITエンジニア', cat: 'it', job: 'web_engineer', desc: 'Webサービスを作るエンジニア。IT業界の入口から上位職へ広がる' },
  { id: 'net_eng', name: 'ネットワークエンジニア', cat: 'it', job: 'network_eng', desc: '通信網の設計・構築。資格で実務経験の代わりにできる' },
  { id: 'ai_eng', name: 'AIエンジニア', cat: 'it', job: 'ai_engineer', desc: '機械学習モデルの開発。数学・統計・データ分析を積み上げる' },
  { id: 'data_sci', name: 'データサイエンティスト', cat: 'it', job: 'data_scientist', desc: 'データから事業の打ち手を導く。統計とプログラミング' },
  { id: 'cloud_eng', name: 'クラウドエンジニア', cat: 'it', job: 'cloud_eng', desc: 'クラウド基盤の設計と自動化。需要が伸びている' },
  { id: 'sec_eng', name: 'セキュリティエンジニア', cat: 'it', job: 'security_eng', desc: '攻撃の監視と防御。資格か実務経験が必要' },
  { id: 'it_pm', name: 'ITプロジェクトマネージャー', cat: 'it', job: 'pm_it', desc: '開発プロジェクトを率いる。IT分野の実務経験が必要' },
  // 金融
  { id: 'fin_pro', name: '金融専門職', cat: 'finance', job: 'fp_advisor', desc: '家計・資産形成の相談役。Financial Planner の資格が必要' },
  { id: 'analyst', name: '金融アナリスト', cat: 'finance', job: 'equity_analyst', desc: '企業と業界を分析する。ファンドマネージャーへの道' },
  { id: 'fund_mgr', name: 'ファンドマネージャー', cat: 'finance', job: 'fund_mgr', desc: '投資信託・年金の運用責任者。金融の実務経験5年と学位が必要' },
  { id: 'cpa', name: '公認会計士', cat: 'finance', job: 'cpa', desc: '監査と会計の専門家。簿記から会計の最高峰資格へ' },
  // 経営・起業
  { id: 'exec', name: '経営者（CEO）', cat: 'biz', job: 'ceo', desc: '企業の最高経営責任者。長い実務経験と管理職経験が必要' },
  { id: 'startup', name: '起業家', cat: 'biz', biz: 'firm', skills: { mgmt: 40, corpfin: 35, accounting: 35, marketing: 30, leadership: 35, law: 20 }, certs: ['bm'], desc: '自分の会社を設立して経営する。経営・財務・会計を身につける' },
  { id: 'solo', name: '個人事業主', cat: 'biz', biz: 'solo', skills: { sales: 25, marketing: 20, accounting: 20, service: 25 }, desc: '小さな商売から始める。営業・集客・帳簿の基本' },
  { id: 'ipo', name: '上場企業の経営者', cat: 'biz', biz: 'ipo', skills: { mgmt: 60, corpfin: 55, accounting: 45, law: 35, leadership: 55, negotiation: 40 }, certs: ['bm'], desc: '自分の会社を株式市場に上場させる' },
  // 専門職
  { id: 're_pro', name: '不動産専門職', cat: 'pro', job: 're_appraiser', desc: '土地・建物の価値を評価する。資格と不動産の実務経験が必要' },
  { id: 'nurse', name: '医療専門職（看護師）', cat: 'pro', job: 'nurse', desc: '看護の学校を卒業し、国家認定に合格する' },
  { id: 'pharm', name: '薬剤師', cat: 'pro', job: 'pharmacist', desc: '薬学部（6年）を卒業し、国家認定に合格する' },
  { id: 'doctor', name: '医師', cat: 'pro', job: 'doctor', desc: '医科大学（6年）と国家認定。最も長い道のり' },
  { id: 'lawyer', name: '法律専門職（弁護士）', cat: 'pro', job: 'lawyer', desc: '大学・法科大学院を経て法曹認定に合格する' },
  { id: 'legal', name: '法務担当', cat: 'pro', job: 'legal_staff', desc: '企業の契約審査とコンプライアンス。大学卒が必要' },
  // ビジネス・公共
  { id: 'mkt', name: '営業・マーケティング', cat: 'work', job: 'marketer', desc: '商品戦略・広告・集客の企画。営業経験から目指す' },
  { id: 'mfg', name: '製造業専門職', cat: 'work', job: 'prod_mgr', desc: '生産計画・品質・原価の管理。製造の実務経験が必要' },
  { id: 'logi', name: '物流・貿易専門職', cat: 'work', job: 'logi_mgr', desc: '倉庫・配送網の運営管理。物流の実務経験が必要' },
  { id: 'gov', name: '公務員', cat: 'work', job: 'civil_servant', desc: '国・自治体の行政事務。雇用は非常に安定。大学卒が必要' },
  // 目的から選ぶ
  { id: 'p_10m', name: '年収1,000万円を目指す', cat: 'purpose', pick: 'income', desc: '想定年収が1,000万円を超える職業のうち、今から最も早く届くもの' },
  { id: 'p_stable', name: '安定した仕事に就く', cat: 'purpose', pick: 'stable', desc: '雇用の安定性が最も高い職業のうち、今から最も早く届くもの' },
  { id: 'p_growth', name: '成長産業で働く', cat: 'purpose', pick: 'growth', desc: '世界経済の動きで需要が伸びている職業から選ぶ' },
  { id: 'p_quick', name: '今のスキルで年収を上げる', cat: 'purpose', pick: 'quick', desc: '今のスキルを活かし、短い期間で今より給与の高い職業へ' },
  { id: 'p_biz', name: '起業に必要な能力を習得する', cat: 'purpose', skillOnly: true, skills: { mgmt: 35, corpfin: 30, accounting: 35, marketing: 30, leadership: 30, sales: 30, law: 20 }, certs: ['bm'], desc: '経営・財務・会計・営業の基礎をまとめて身につける（会社は作らない）' },
];
export const GOAL_MAP: Record<string, GoalDef> = Object.fromEntries(ROAD_GOALS.map((g) => [g.id, g]));

/** 目標を達成した後に目指せる上位のキャリア（職業 id）。役職の昇進は職場の昇進判定で進む */
export const NEXT_CAREER: Record<string, string[]> = {
  programmer: ['web_engineer', 'sre'], web_engineer: ['sre', 'it_architect', 'pm_it'], mobile_dev: ['web_engineer', 'sre'], qa_tester: ['programmer'], helpdesk: ['network_eng', 'infra_eng'],
  network_eng: ['infra_eng', 'security_eng', 'cloud_eng'], infra_eng: ['cloud_eng', 'sre'], cloud_eng: ['sre', 'it_architect'], sre: ['it_architect', 'cto'], security_eng: ['it_architect', 'cto'],
  db_eng: ['data_scientist', 'it_architect'], data_scientist: ['ai_engineer', 'cto'], ai_engineer: ['researcher', 'cto'], prompt_eng: ['ai_engineer'], pm_it: ['it_consultant', 'cto'], it_architect: ['cto'], it_consultant: ['consultant'],
  bank_clerk: ['bank_sales', 'credit_analyst'], bank_sales: ['credit_analyst', 'equity_analyst'], sec_sales: ['equity_analyst'], fp_advisor: ['equity_analyst'], credit_analyst: ['equity_analyst', 'risk_mgr'],
  equity_analyst: ['fund_mgr'], fund_mgr: ['cfo'], risk_mgr: ['cfo'], treasury: ['cfo'], cpa: ['cfo'], bookkeeper: ['treasury', 'cpa'], insurance_sales: ['underwriter'], underwriter: ['actuary'],
  sales: ['marketer', 'dept_head'], retail_sales: ['sales', 'buyer'], marketer: ['dept_head'], dept_head: ['coo', 'ceo'], coo: ['ceo'], consultant: ['dept_head', 'ceo'], cfo: ['ceo'], cto: ['ceo'],
  warehouse: ['logi_mgr'], driver: ['logi_mgr'], logi_mgr: ['scm_head'], prod_mgr: ['scm_head', 'dept_head'], factory: ['maintenance', 'prod_mgr'], trade_clerk: ['logi_mgr'],
  legal_staff: ['lawyer'], paralegal: ['legal_staff'], re_sales: ['re_appraiser'], re_manager: ['re_appraiser'], re_appraiser: ['reit_am'], civil_servant: ['policy_economist'],
  office_clerk: ['bookkeeper', 'hr'], care_worker: ['nurse'], med_clerk: ['nurse'],
};
/** 事業の目標の次の段階 */
export const NEXT_BIZ: Record<BizKind, string[]> = { solo: ['startup'], firm: ['ipo'], ipo: [] };

// ===== 保存データ（JSON） =====
export type StepKind = 'course' | 'school' | 'cert' | 'exp' | 'mgmt' | 'job' | 'biz';
export interface RoadStep {
  /** kind:ref（同じ講座を何度か受けるときも1つにまとめ、rep に回数） */
  key: string;
  kind: StepKind;
  ref: string;
  name: string;
  /** これから払う費用（受講中・申込済みは0） */
  cost: number;
  /** 学習時間（残り） */
  hours: number;
  /** この工程にかかる日数の目安 */
  days: number;
  /** 開始の目安（今日からの日数） */
  at: number;
  rep?: number;
  mode?: StudyMode;
  /** この工程が必要な理由 */
  why: string;
  /** 得られるもの */
  gives: string[];
  /** 受講中・在学中・申込済み・勤務中 */
  active?: boolean;
  /** 進み具合 0..1（受講中・実務経験） */
  prog?: number;
  /** 前提を満たすまで始められない理由（自動受講の判定に使う） */
  wait?: string;
  /** 踏み台の職業（実務経験を積むため） */
  stepping?: boolean;
}

export interface RoadHist { d: number; goal: string; kind: StepKind; ref: string; name: string; /** 進み具合の重み（日数の目安） */ w: number }
export interface RoadAsk { kind: 'cert' | 'school' | 'enroll' | 'job' | 'biz'; ref: string; d: number }
export interface RoadProp { kind: 'strat' | 'goal'; to: string; why: string; d: number }

export interface RoadState {
  v: 1;
  /** 目標（ROAD_GOALS の id か job:<職業id>）。null は未設定 */
  goal: string | null;
  /** 目的の目標で選んだ職業 */
  target: string | null;
  strat: RouteKind;
  /** 目標を決めた日 */
  set: number;
  /** 自動受講 */
  auto: boolean;
  /** 自動受講の一時停止（プレイヤーが止めた） */
  paused: boolean;
  /** 自動受講が止まっている理由（資金不足など。条件が整えば自動で再開） */
  hold: string | null;
  /** 最後に計算した工程（表示と変化の検出に使う） */
  steps: RoadStep[];
  planDay: number;
  /** 計画を決めた時点の残り日数・費用（達成率の基準） */
  base: { days: number; cost: number };
  /** 目標を決めた時点の年収（目的の目標の達成判定） */
  pay0: number;
  hist: RoadHist[];
  achieved: { goal: string; name: string; d: number }[];
  log: { d: number; t: string; tone: 'pos' | 'neg' | 'neu' | 'gold' }[];
  prop: RoadProp | null;
  /** 変更案を見送った日（同じ案を繰り返さない） */
  cool: Record<string, number>;
  ask: RoadAsk | null;
  /** 前回の状態（再計算の理由の検出） */
  snap: { job: string | null; certs: string; degs: number; cash: number; phase: string; dem: number } | null;
  /** 同じ通知を繰り返さないための記録 */
  noted: Record<string, number>;
}

export function newRoadState(): RoadState {
  return { v: 1, goal: null, target: null, strat: 'balance', set: 0, auto: false, paused: false, hold: null, steps: [], planDay: -1, base: { days: 0, cost: 0 }, pay0: 0, hist: [], achieved: [], log: [], prop: null, cool: {}, ask: null, snap: null, noted: {} };
}
