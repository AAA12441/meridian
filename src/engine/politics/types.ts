// 政治・選挙・政党システム（v30・セーブ v35）の型
// ・状態は s.wx.pol（世界経済の一部。独自の乱数 rs を持ち、世界経済・メインの乱数列は使わない）
// ・国 id は ISO の2文字、政党 id は「国-略号」（実在）「国-E番号」（推定の勢力）「国-g番号」（ゲーム内で生まれた政党）。名称に依存しない固定 id
// ・日はゲーム内の日（1か月20日・1年240日）

/** 政策の分野（dims.ts の DIMS と同じ並び。値は -100〜100：正＝引き上げ・拡大・支援・強化） */
export type DimKey =
  | 'corpTax' | 'incTax' | 'vat' | 'spend' | 'works' | 'welfare' | 'fiscal' | 'dereg' | 'protect' | 'minWage' | 'subsidy' | 'nation' | 'forReg'
  | 'tariff' | 'fta' | 'sanction' | 'expCtl' | 'impCtl' | 'fdiReg' | 'coop' | 'defense' | 'diplo'
  | 'semi' | 'it' | 'energy' | 'nuclear' | 'renew' | 'auto' | 'fin' | 'estate' | 'health' | 'agri' | 'arms' | 'space' | 'logi' | 'infra';

export type ChamberKey = 'lo' | 'up';
/** 0 競争的な選挙なし / 1 競争が限られる / 2 競争的 */
export type Comp = 0 | 1 | 2;

export interface Chamber {
  k: ChamberKey;
  name: string;
  /** 定数 */
  n: number;
  sys: string;
  term: number;
  power: 's' | 'w';
  /** 政党ごとの議席（0の政党は持たない） */
  seats: Record<string, number>;
  /** 無所属・内訳不明 */
  ind: number;
  /** 欠員 */
  vac: number;
  /** 前回選挙の結果（増減の比較用） */
  prev: Record<string, number> | null;
  /** 前回・次回の選挙の日（任命制・選挙なしは null） */
  last: number | null;
  next: number | null;
  /** 一部改選（割合）と改選の間隔（日） */
  part?: number;
  every?: number;
  /** 次の選挙が解散総選挙・再選挙か */
  snap?: boolean;
  rerun?: boolean;
}

export type GovKind = 'single' | 'coal' | 'minority' | 'grand' | 'caretaker' | 'party' | 'monarch' | 'junta' | 'council' | 'nonpart' | 'transit';

export interface Gov {
  kind: GovKind;
  /** 内閣を構成する政党（先頭が中心） */
  parties: string[];
  /** 閣外協力 */
  support: string[];
  since: number;
  /** 大統領（行政の長）の政党。大統領制・半大統領制 */
  pres: string | null;
  presSince: number | null;
  /** 開始時点の人物名（ゲーム内で交代したら空にする。実在の人物をゲーム内の出来事に出さない） */
  hosName: string;
  hogName: string;
  /** 連立・閣外協力の構成を推定で決めたか（開発時に確認できなかった国） */
  est: boolean;
  /** 首脳の交代の回数（同じ政権の中での交代を含む） */
  leaders: number;
  /** 最後の連立協議の結果（妥協の度合い 0〜1） */
  comp?: number;
}

export interface PEv { d: number; k: string; t: string; imp: 1 | 2 | 3; tone: 'pos' | 'neg' | 'neu' }

/** 選挙の結果（r：政党 id・得票率・獲得議席・前回比） */
export interface ElRec {
  id: number;
  d: number;
  /** lo 下院・総選挙 / up 上院 / pres 大統領 / snap 解散総選挙 / by 補欠 / ref 国民投票 / lead 与党の党首選 / rerun 再選挙 */
  k: 'lo' | 'up' | 'pres' | 'snap' | 'by' | 'ref' | 'lead' | 'rerun';
  ch?: ChamberKey;
  r: [string, number, number, number][];
  turnout: number;
  /** 単独過半数の政党（なければ null） */
  maj: string | null;
  /** 政権交代が起きたか */
  change: boolean;
  /** 開票前の市場の予想との差（0〜1） */
  surprise: number;
  /** 市場の反応（株価・為替の変化 %） */
  mkt?: { stk: number; fx: number; inds: [string, number][] };
  note: string;
  /** v30.1：各行の候補・党首の人物 id（大統領選挙の候補、議会の選挙の党首。不明は null） */
  pp?: (number | null)[];
}

export interface GovRec {
  d0: number; d1: number | null;
  parties: string[];
  kind: GovKind;
  label: string;
  /** 政権の始まりと終わりの経済指標（成長率・物価・失業率・債務） */
  e0: [number, number, number, number];
  e1: [number, number, number, number] | null;
  end: string;
}

/** 開票前の市場の予想（選挙の30日前に作る） */
export interface Expect { d: number; k: string; gov: string[]; mkt: number; ind: Partial<Record<DimKey, number>> }

export interface PCountry {
  iso: string;
  comp: Comp;
  /** 制度の特徴（data_inst の FeatCode） */
  feat: string[];
  q: 'A' | 'B' | 'E';
  ch: Chamber[];
  pres: { term: number; sys: string; last: number | null; next: number | null } | null;
  gov: Gov;
  /** 実施されている政策の水準（DIMS の並び。-100〜100） */
  pol: number[];
  /** 政権支持率（ゲーム内推定 0〜100） */
  appr: number;
  /** 国民の生活満足度（0〜100） */
  mood: number;
  /** 政治的な不確実性（0〜1） */
  unc: number;
  /** 世論が求める方向（政党の位置と同じ5軸） */
  want: [number, number, number, number, number];
  ev: PEv[];
  govs: GovRec[];
  els: ElRec[];
  /** 支持率の推移（[日, 政党id→支持率×10]）。毎月、古いものは間引く */
  sh: { d: number; v: Record<string, number> }[];
  /** 連立協議中（期限の日）・協議の回数 */
  talks: { until: number; tries: number } | null;
  /** 予算の成立（その年度の分を処理した年） */
  budgetY: number;
  /** 次の党大会・指導部の交代の点検日（競争的な選挙がない国） */
  congress: number | null;
  /** 国民投票の予定日 */
  ref: { d: number; dim: string; dir: number } | null;
  /** 開票前の予想 */
  exp: Expect | null;
  /** 選挙前の不確実性で株価・為替の値動きが大きくなる期間 */
  /** 市場の一時的な反応（日々減衰する） */
  pulse: { stk: number; fx: number; ind: Record<string, number> } | null;
  /** v32 世界情勢：支持率の目標・生活満足度への押し下げ（社会不安・外交・疲弊。毎日作り直す。積み上げない） */
  gx?: number; gm?: number;
  /** v41：家計の実績の評価による生活満足度の目標の押し上げ（agenda の週次で作り直す） */
  ah?: number;
  /** 最後の選挙の勝者などの集計（画面用の短い説明） */
  note: string;
}

export interface Party {
  id: string;
  iso: string;
  /** 正式名称・色（保存しない。実在の政党は初期データ、それ以外は id から作る。init.ts の partyName・partyColor） */
  name?: string;
  ja: string;
  abbr: string;
  color?: string;
  /** 設立年（実在の政党）。ゲーム内で生まれた政党は 0 で born に日 */
  founded: number;
  born?: number | null;
  /** 実在の政党 / 推定の勢力（政党ごとの資料がない国） / ゲーム内で生まれた政党 */
  src: 'real' | 'est' | 'gen';
  /** 複数政党の合計の勢力 */
  bloc: boolean;
  /** 政策の位置（e 経済 / s 社会 / n 対外 / g 環境 / d 安全保障） */
  p: [number, number, number, number, number];
  /** ゲーム内の支持率（%）と長期の基礎的な支持 */
  sup: number;
  base: number;
  /** 開始時の推定値 */
  sup0: number;
  /** 公開されている支持率（出典を確かめた値だけ。ない場合は null） */
  poll?: null | { v: number; src: string; d: string };
  /** 地域に集中した支持（小選挙区で強い）0〜1 */
  geo: number;
  /** 政治資金（0〜100の目安）・党の結束（0〜1） */
  cash: number;
  coh: number;
  /** 主な支持基盤 */
  basis?: string[];
  alive: boolean;
  end?: { d: number; why: 'merge' | 'dissolve' | 'absorb' | 'ban'; into?: string } | null;
  /** 前身の政党（分裂元・合併元） */
  from?: string[];
  /** 開始時の議席（実在の値） */
  seat0?: { lo: number; up: number } | null;
  /** 党首の交代の回数 */
  leaders: number;
  /** 選挙で議席がなかった回数（解散の判断に使う） */
  zero: number;
}

export type LawStage = 'prop' | 'debate' | 'vote' | 'passed' | 'failed' | 'active' | 'ended';
export interface Law {
  id: number;
  iso: string;
  /** 法案の種類（dims.ts の LAWS） */
  k: string;
  /** 規模（0.3〜1.5） */
  size: number;
  st: LawStage;
  /** 提出・採決・施行・効果の終わりの日 */
  d0: number; dv: number; de: number; du: number;
  /** 提出した政党 */
  sp: string[];
  /** 修正（規模を小さくした割合） */
  amend: number;
  /** 下院・上院の賛否（議席） */
  yes: number; no: number;
  yesUp: number | null; noUp: number | null;
  /** 既存の政府の政策（世界経済の policies / pol）に登録したか */
  reg: boolean;
  /** 国民投票で決まった */
  byRef?: boolean;
  /** v41：公約・連立合意・指導部の施策（agenda の Measure の id）。ex：議会の採決が不要（予算・行政措置・規制当局）。opp：議会の多数派（大統領の野党）の法案 */
  m?: number; ex?: 1; opp?: 1;
  /** v41：大統領の拒否権（vo：議会が再可決した） */
  veto?: 1; vo?: 1;
}

/** 開票速報の演出（画面用。最新の主要国の選挙1件） */
export interface ElLive { iso: string; el: number; d: number; seen: boolean }

export interface PolState {
  v: 1;
  rs: [number, number, number, number];
  /** 初期データを入れた日（現実の基準日 2026年12月に当たる） */
  start: number;
  last: number;
  nid: number;
  base: string;
  c: Record<string, PCountry>;
  p: Record<string, Party>;
  laws: Law[];
  /** 通知した出来事（重複防止）：キー→日 */
  sent: Record<string, number>;
  /** 主要な出来事の一覧（世界政治の画面用。最大120件） */
  feed: (PEv & { iso: string })[];
  live: ElLive | null;
  /** 通知の対象国（名目GDPの上位。月1回見直す） */
  top: string[];
  /** 追加の国の経済への政治の効果（lite.ts が読む。毎日作り直す） */
  fx: Record<string, { g: number; inf: number; fx: number; stk: number; m: number }>;
  /** 政治の通知の設定（セーブごと。初期値は主要国だけ・例外の通知はオフ） */
  set?: Partial<import('./sim').PolSettings>;
  /** v30.1：政治家・指導者・世代交代（なければ ensurePeople が作る） */
  pp?: import('./people/types').PeopleState;
  /** v32 世界情勢からの依頼（政権危機・政府の対応）。次の日の polDay が制度に合った形で処理する */
  gq?: GeoReq[];
  /** v41：政党・公約・選挙と経済（agenda/types.ts） */
  ag?: import('./agenda/types').AgState;
}
export interface GeoReq { iso: string; k: 'crisis' | 'law' | 'reshuffle' | 'resign' | 'snap' | 'early' | 'realign'; law?: string; sev: number; why: string; d: number; ev?: number }
