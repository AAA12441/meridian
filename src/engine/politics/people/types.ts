// 政治家・指導者・世代交代（v30.1・セーブ v36）の型
// ・状態は s.wx.pol.pp（PeopleState）。乱数は人物専用の pp.rs（政治・世界経済・メインの乱数列は使わない）
// ・人物 id は通し番号（固定。名前に依存しない）。実在の人物（s='r'）・架空の人物（s='g'）・基準日時点の資料がない役職の仮置き（s='u'）をはっきり分ける
// ・年齢は生年（ゲーム内の日）から計算する。能力値・性格・個人の政策方針は架空の人物だけが持つ

/** 役職：元首・首脳・副大統領・党の最高職（総書記など）・王位継承者・財務・経済・外務・国防の大臣・中央銀行総裁 */
export type OfficeKey = 'hos' | 'hog' | 'vp' | 'sec' | 'heir' | 'fin' | 'econ' | 'for' | 'def' | 'cb';
export const OFFICE_KEYS: OfficeKey[] = ['hos', 'hog', 'vp', 'sec', 'heir', 'fin', 'econ', 'for', 'def', 'cb'];

/** 役職に就いている人（p：人物 id、d：就任日、e：任期満了の予定日（任期のない役職は null）、n：連続した任期の回数、ac：代行） */
export interface Ofc { p: number; d: number; e?: number | null; n?: number; ac?: 1 }

/** 経歴の1行：[日, 種類, 補足]。種類は people/view.ts の CAR_NAME */
export type CarRow = [number, string, string?];

export interface Person {
  i: number;
  /** 国（ISO） */
  c: string;
  /** r 実在（基準日時点の公開情報）/ g 架空（ゲーム内で生成）/ u 基準日時点の資料がない役職の仮置き（名前・年齢は不明） */
  s: 'r' | 'g' | 'u';
  /** 実在の人物の資料のキー（data_real.ts） */
  k?: string;
  /** 氏名（実在の人物）。架空の人物は名前の種 ns から作る（保存しない） */
  n?: string;
  ns?: number;
  /** 生まれた日（ゲーム内の日。不明は null） */
  b: number | null;
  /** 性別（実在の人物は公開情報、不明は null） */
  x: 'm' | 'f' | null;
  /** 所属政党（政党 id。無所属・不明は null） */
  p: string | null;
  /** 所属派閥（派閥 id。なし・不明は 0） */
  f: number;
  /** 経歴の段階：0 地方 / 1 国会議員・党幹部 / 2 大臣・党の要職 / 3 党首・最高指導部の候補 / 4 国家指導者の経験 */
  t: number;
  /** 政治経験（年×10） */
  xp: number;
  /** 国民からの支持（ゲーム内推定 0〜100）・党内の支持（0〜100） */
  u: number;
  q: number;
  /** a 現役 / o 落選・辞任などで一時的に離れている（復帰がありうる）/ r 引退 / d 死亡（架空の人物だけ） */
  st: 'a' | 'o' | 'r' | 'd';
  car: CarRow[];
  /** 個人の政策方針（5軸。架空の人物だけ） */
  v?: [number, number, number, number, number];
  /** 支持率の推移（主要国の指導者だけ。[日, 支持率%]） */
  sh?: [number, number][];
  /** 政界を離れた日と理由 */
  r?: number;
  rs?: string;
  /** 中央銀行の出身（政党に属さない専門家） */
  tech?: 1;
}

/** 派閥の種類（9）。faction.ts の FAC_DEFS と同じ並び */
export type FacKind = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
/** 派閥（ゲーム内で設定した架空の政策グループ）：i id、k 種類、w 影響力（0〜100、党内の合計100）、w0 1年前の影響力 */
export interface Fac { i: number; k: FacKind; w: number; w0: number }

/** 歴代の指導者の記録 */
export interface LRec {
  /** 役職（pl は政党の党首） */
  o: OfficeKey | 'pl';
  /** 党首の記録の政党 */
  pt?: string;
  p: number;
  d0: number; d1: number | null;
  /** 就任・退任の理由 */
  w0: string; w1: string;
  /** 就任時・退任時の指標：成長率・物価・失業率・株価指数 */
  e0: [number, number, number, number];
  e1: [number, number, number, number] | null;
  /** 在任中に成立した主な法案（法案の種類） */
  law: string[];
}

/** 決まっている後継の手続き（党首選挙・党大会・議会による選出など）。決まる日まで市場は本命の人物で予想する */
export interface Pend { o: OfficeKey | 'pl'; pt?: string; d: number; why: string; fr: number | null }

export interface PeopleState {
  v: 1;
  rs: [number, number, number, number];
  nid: number;
  nf: number;
  /** すべての人物（現役・引退。引退した人は圧縮し、参照されない古い人は消す） */
  p: Record<number, Person>;
  /** 国ごとの役職 */
  o: Record<string, Partial<Record<OfficeKey, Ofc>>>;
  /** 政党の党首（政党 id → 役職） */
  pl: Record<string, Ofc>;
  /** 政党の派閥（政党 id → 派閥） */
  fc: Record<string, Fac[]>;
  /** 歴代の指導者（国ごと） */
  h: Record<string, LRec[]>;
  /** 政権が倒れた理由（次の政権が発足するまで。首脳の退任の理由に使う） */
  ew?: Record<string, string>;
  /** 決まっている後継の手続き（国ごと） */
  q: Record<string, Pend[]>;
  /** 作った日・最後に処理した日 */
  start: number;
  last: number;
}
