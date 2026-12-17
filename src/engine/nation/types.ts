// 国家運営モード（v36）：状態の型。人生モード・無限モードの Game とは別の世界・別のセーブ
// 世界は実在の194の主権国家（名前・統計は本編の表から）。ゲーム開始後の出来事はすべて架空。本編の世界経済・セーブとは関係しない

export type GovType = 'parl' | 'pres' | 'cmon' | 'amon' | 'oneparty' | 'dict';
export type NDifficulty = 'beginner' | 'easy' | 'normal' | 'hard' | 'extreme' | 'sandbox';
export type TreatyKind = 'alliance' | 'defense' | 'nap' | 'trade' | 'fta' | 'truce' | 'research';
export type WarGoal = 'territory' | 'ally' | 'independence' | 'demand' | 'none';
export type WarStance = 'defend' | 'hold' | 'push' | 'ceasefire';
export type MobLevel = 0 | 1 | 2;

export interface Leader {
  name: string; age: number; sex: 'm' | 'f'; bg: string; party: string;
  /** 0〜100 */
  skill: { econ: number; dip: number; mil: number; adm: number };
  since: number; hue: number;
}

export interface Minister { post: string; name: string; skill: number; loyal: number; deleg: boolean }

export interface Citizen {
  id: number; name: string; age: number; job: string; region: number; income: number; family: string;
  /** 政権への評価 0〜100 */
  view: number;
  log: { m: number; t: string; cause?: string }[];
}

export interface Nation {
  id: string; alive: boolean;
  /** プレイヤーが編集できる表示項目（オリジナル国家） */
  name: string; capital: string; cur: string; c1: string; c2: string; sym: number;
  /** 国旗の色・図柄を編集した（国旗の絵文字の代わりに図柄で描く） */
  flagEdited?: boolean;
  gov: GovType;
  pop: number;
  /** 名目GDP（年額・円） */
  gdp: number;
  growth: number; infl: number; unemp: number; priceLv: number;
  treasury: number; debt: number; fund: number; rate: number;
  /** 税率（0〜1） */
  tax: Record<string, number>;
  /** 予算（年額のGDP比 0〜） */
  bud: Record<string, number>;
  approval: number; stability: number; happy: number;
  /** 蓄積：教育・医療・インフラ・技術（0〜100） */
  edu: number; health: number; infra: number; tech: number;
  leader: Leader;
  /** AIの好戦性 0〜1・国際協調 0〜1 */
  aggr: number; coop: number;
  mil: { active: number; reserve: number; train: number; equip: number; morale: number };
  mob: MobLevel; mobTo: MobLevel; mobT: number;
  /** 備蓄（平時の消費で何か月分か） */
  stock: { food: number; fuel: number; med: number; arms: number };
  exh: number;
  /** 累計の被害（戦争ごとの内訳は War.loss） */
  dead: number; wounded: number; displaced: number; emigrated: number;
  nextElect: number;
  /** 実施中の政策（id → 導入した月） */
  pol: Record<string, number>;
  /** 研究（id → 進み 0〜1。1で完了） */
  res: Record<string, number>;
  /** 建設中（定義id・地域・残り月） */
  build: { id: string; prov: number; left: number }[];
  built: Record<string, number>;
  /** 戦後復興：復員待ち・毎月の賠償の支払い */
  recon: { demob: number; until: number } | null;
  /** 直近の決算（国庫の照合に使う） */
  fin: Fin;
  /** 月の途中の一時的な収支（次の決算で fin に入れて照合する） */
  one: Record<string, number>;
  lastWar: number;
  decl: number[];
}

export interface Fin {
  prev: number; rev: number; exp: number; borrow: number; repay: number; fundNet: number;
  parts: Record<string, number>;
}

export interface Treaty { id: number; kind: TreatyKind; a: string; b: string; start: number; end: number }
export interface Sanction { from: string; to: string; start: number }
export interface Repar { id: number; from: string; to: string; perM: number; left: number; war: number }
export interface Dispute { prov: number; by: string }

export interface WarSide { id: string; side: 'atk' | 'def'; joined: number; stance: WarStance; cost: number; dead: number; wounded: number; displaced: number; civ: number }
export interface PeaceTerms {
  kind: 'white' | 'terms' | 'surrender';
  /** 割譲する地域（provの番号 → 受け取る国） */
  cede: Record<number, string>;
  /** 賠償：払う国・受け取る国・月額・月数 */
  repar: { from: string; to: string; perM: number; months: number } | null;
  napYears: number; liftSanctions: boolean; aid: number; pow: boolean;
}
export interface War {
  id: number; name: string; start: number; end: number | null;
  goal: WarGoal; reason: string; just: number; target: number | null;
  sides: WarSide[];
  /** 攻撃側から見た戦況 −100〜100 */
  score: number;
  /** 一時停戦の期限（月。null は戦闘中） */
  truce: number | null; truceBreaks: number;
  talks: { m: number; by: string; text: string; ok: boolean; why: string[] }[];
  months: { m: number; score: number; why: string[] }[];
  reactions: { id: string; act: string; why: string }[];
  endKind?: string; terms?: PeaceTerms; achieved?: number;
}

export interface TensionLog {
  id: string; m: number; kind: string; a: string; b: string; note: string;
  /** 本来の変化と、0〜100に収めた実際の変化 */
  bi: [number, number, number]; rg: [number, number, number, number]; wd: [number, number, number];
}

export interface Pending {
  id: number; kind: 'wardecl' | 'allycall' | 'ultimatum' | 'peace' | 'treaty' | 'election' | 'disaster' | 'parliament' | 'fallen' | 'mediate';
  m: number; due: number; from?: string; war?: number; title: string; body: string[];
  opts: { k: string; label: string; note?: string; danger?: boolean }[];
  data?: Record<string, unknown>;
}

export interface NewsItem { m: number; t: string; cat: 'war' | 'dip' | 'eco' | 'pol' | 'soc' | 'world'; lv: 1 | 2 | 3; who?: string }
export interface HistItem { m: number; t: string; kind: string; ref?: string }

export interface StatRow { m: number; gdp: number; pop: number; tre: number; debt: number; appr: number; happy: number; unemp: number; infl: number; wt: number; wcost: number; exh: number; rev: number; exp: number }

export interface NationSetup {
  seed: number; player: string; diff: NDifficulty;
  custom?: Partial<Pick<Nation, 'name' | 'capital' | 'cur' | 'c1' | 'c2' | 'sym' | 'gov'>>;
  leader?: Partial<Pick<Leader, 'name' | 'age' | 'sex' | 'bg' | 'party'>>;
  sandbox?: { funds?: number; aiAggr?: number; easyWar?: boolean; disasters?: number };
  tutorial?: boolean;
}

export interface NationState {
  v: number; seed: number; rs: [number, number, number, number];
  /** 開始からの月数（0＝1年目1月） */
  m: number; player: string; diff: NDifficulty; sandbox: NationSetup['sandbox'];
  nations: Nation[];
  /** 相手への評価（国ごとに別。op −100〜100・trust 0〜100・threat 0〜100）。[i][j] は i から見た j */
  op: number[][]; trust: number[][]; threat: number[][];
  /** 二国間緊張度（i<j の組）・地域・世界 */
  bi: Record<string, number>; rg: number[]; wd: number;
  /** 地域の法的な領有（owner）と実際の支配（ctrl）・被害 */
  owner: string[]; ctrl: string[]; dmg: number[];
  treaties: Treaty[]; sanctions: Sanction[]; repar: Repar[]; disputes: Dispute[];
  wars: War[];
  tlog: TensionLog[]; done: Record<string, number>;
  pending: Pending[]; news: NewsItem[]; hist: HistItem[];
  /** 外交の再実施までの期間（"種類:自国:相手" → 使えるようになる月） */
  cd: Record<string, number>;
  /** 議会の開戦決議（相手 → 有効期限の月） */
  auth: Record<string, number>;
  ministers: Minister[]; citizens: Citizen[];
  stats: StatRow[]; statsY: StatRow[];
  rank: { y: number; r: Record<string, number> }[];
  leaders: { name: string; from: number; to: number; why: string; title: string; gdp0: number; gdp1: number; appr: number; wars: number }[];
  ach: Record<string, number>;
  ids: number;
  tut: { step: number; done: boolean; rival?: string } | null;
  over: null | { kind: string; m: number };
  fav: string[];
}
