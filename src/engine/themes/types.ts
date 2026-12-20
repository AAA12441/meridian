// 世界経済100・株式市場100テーマ（v39・セーブ v42）の型。
// ・テーマは1件1行の定義（w_defs.ts・s_defs.ts）。ID は W01〜W100・S01〜S100（W と S は別の名前空間）。
// ・発生した1件を「案件」（ThCase）として、予兆→初報→続報→決着を同じ案件IDで追う。
// ・乱数は独自（s.th.rs）。メイン・世界経済・flow・カジノの乱数を使わない。
import type { CountryId, IndustryId, CommodityId, WxState } from '../wx/types';
import type { Company, GameState } from '../types';

export type ThNs = 'W' | 'S';
/** 発生方式：抽＝条件付き抽選／日＝日程・契約満了／決＝企業の決議・権利／続＝先行イベント（既存イベント・テーマ）の結果 */
export type ThMode = 'draw' | 'sched' | 'corp' | 'follow';
export const MODE_NAME: Record<ThMode, string> = { draw: '条件付き抽選', sched: '日程・契約満了', corp: '企業の決議・権利', follow: '先行イベントの結果' };

/** 段階の種類（画面で 噂・確定・延期・撤回 を区別する） */
export type StageTag = '予兆' | '初報' | '続報' | '決着' | '延期' | '撤回' | '確定' | '噂' | '中止';

/** 対象（国・第2の国・企業・第2の企業・産業） */
export interface ThTarget { c?: CountryId; c2?: CountryId; co?: string; co2?: string; ind?: IndustryId }

/** 世界経済への1日あたりの寄与（既存の受け皿 EvAcc へ足す）。値は「重要度4」相当の大きさで書き、sev で係数を掛ける */
export interface WFx {
  gap?: number; infl?: number; stk?: number; fx?: number; senti?: number; stress?: number; hpi?: number; tour?: number; prod?: number;
  /** 世界全体の心理・金 */
  ws?: number; gold?: number;
  /** 長期金利（国債利回りへ。%ポイント／日） */
  yld?: number;
  ind?: Partial<Record<IndustryId, number>>;
  comS?: Partial<Record<CommodityId, number>>;
  comD?: Partial<Record<CommodityId, number>>;
  /** 国ごとの値をどの国に掛けるか（既定は主対象 c） */
  at?: 'c' | 'c2' | 'both' | 'all' | 'big';
}

/** 企業への寄与。flow は毎日（需給）、ほかは段階に入ったとき1回 */
export interface CFx {
  flow?: number;
  shock?: number;
  rev?: number; margin?: number; growth?: number;
  /** 会社の現金・有利子負債・純資産の変化（売上高に対する割合。1回） */
  cash?: number; debt?: number; eq?: number;
  /** 対象：主企業（既定）／第2の企業／同じ業種の他社 */
  to?: 'co' | 'co2' | 'peers';
}

export interface Branch {
  to: string;
  /** 重み（条件を満たす候補の中で重み付きに選ぶ） */
  p?: number;
  if?: (x: Ctx, k: ThCase) => boolean;
}
export interface Spawn { th: string; p: number; lag: [number, number]; if?: (x: Ctx, k: ThCase) => boolean }

/** プレイヤーへの判断（保有者だけ。既存の判断カードで出す） */
export interface Ask {
  title: string;
  why: string;
  impact: string;
  ch: { id: string; label: string; pros: string[]; cons: string[] }[];
  /** 期限切れ・無回答のときの選択（何もしない側） */
  dflt: string;
  /** 回答の期限（日） */
  days: number;
  /** 出す条件（既定：主企業を保有していること） */
  need?: (x: Ctx, k: ThCase) => boolean;
}

export interface Stage {
  k: string;
  tag: StageTag;
  /** 期間（日）[最短, 最長] */
  d: [number, number];
  /** 見出し（{c} 国名・{c2}・{co} 企業名・{co2}・{ind} 産業名） */
  t: string;
  /** 本文（受注と稼働の違い・次の確認時期などを書く） */
  b?: string;
  wfx?: WFx;
  cfx?: CFx | CFx[];
  /** 段階に入ったとき1回（企業行動・状態の変更）。乱数はテーマの乱数だけ */
  on?: (x: Ctx, k: ThCase) => void;
  /** 段階が終わるときの行き先（無ければ終了） */
  nx?: Branch[];
  /** 連鎖：別のテーマを時間差で予約 */
  sp?: Spawn[];
  ask?: Ask;
  /** 重要度（ニュースの重要度 1〜3。既定は定義の imp） */
  imp?: 1 | 2 | 3;
  /** 結末の分類（成功・失敗など。統計と画面用） */
  res?: string;
  tone?: 'pos' | 'neg' | 'neu';
}

export interface ThDef {
  id: string;
  ns: ThNs;
  n: number;
  name: string;
  mode: ThMode;
  /** 区分：既存の拡張（ext に既存のイベントID）か新規 */
  kind: 'new' | 'ext';
  /** 続編を予約する既存のイベント（events.ts の id・flow のテンプレート id） */
  ext?: string[];
  /** 既存イベントからの続編の確率と時間差 */
  extP?: number; extLag?: [number, number];
  /** 重要度（ニュース 1〜3）と世界経済への係数（3 中規模・4 大規模・5 歴史的） */
  imp: 1 | 2 | 3;
  sev: 3 | 4 | 5;
  /** 重大な危機（再発まで数年） */
  grave?: boolean;
  /** 予告の有無（制度変更は予告、突発事故は予告なし。画面の説明用） */
  pre: boolean;
  /** 適格な対象の一覧（空なら発生しない）。重みは w */
  elig: (x: Ctx) => ThTarget[];
  w?: (x: Ctx, t: ThTarget) => number;
  /** 抽選の基本の重み（同じ名前空間の中での相対値） */
  bw?: number;
  st: Stage[];
  /** 同じテーマ・同じ対象を再び起こせるまでの日数 */
  cool: number;
  /** 検証方法（対応表に出す） */
  test: string;
  /** 背景（仕様書の「発生する背景」） */
  bg: string;
  /** 判断カードで選んだときにすぐ行う処理（応募の拘束など）。無ければ記録だけ */
  onAsk?: (x: Ctx, k: ThCase, choice: string) => { ok: boolean; text: string; tone: 'pos' | 'neg' | 'neu' } | void;
}

/** 進行中・終了した案件（セーブに保存） */
export interface ThCase {
  id: number;
  th: string;
  t: ThTarget;
  /** 段階のキー・段階の開始日・終了予定日 */
  st: string;
  sd: number;
  until: number;
  /** 開始日・連鎖の起点・親・深さ */
  d0: number;
  root: number;
  from?: number;
  dep: number;
  /** 原因（既存イベントの id・親の案件など） */
  cause?: string;
  /** 経過（日・段階・見出し） */
  h: [day: number, st: string, title: string][];
  /** 案件ごとの数値（取得価格・比率・選択・確定済みの印など） */
  v: Record<string, number | string>;
  /** 終了日と結末 */
  end?: number;
  res?: string;
}

/** 予約（時間差で起きる続編・連鎖） */
export interface ThPend { th: string; day: number; t: ThTarget; root: number; from?: number; dep: number; cause?: string }

/** 企業ごとの追加の状態（必要な企業だけ） */
export interface ThCo {
  /** 自己株式（発行済のうち会社が持つ分。c.shares は流通する株＝外部保有） */
  tr?: number;
  /** NPC の売り残（流通株に対する割合） */
  si?: number;
  /** 売買単位（既定 100）・呼値の細分化・スプレッドの倍率 */
  lot?: number; tick?: number; spr?: number;
  /** 売買停止（その日まで） */
  halt?: number; haltWhy?: string;
  /** 浮動株比率（主要指数） */
  ff?: number;
  /** 分割・併合の累積（テンバガーの判定で分割調整に使う） */
  adj?: number;
  /** 上位市場 */
  prime?: 1;
  /** 重複上場（海外） */
  dual?: string;
  /** 監理銘柄（期限） */
  watch?: number;
  /** 転換社債の残高（円） */
  cb?: number;
  /** 優待（券面額・最低株数・廃止日） */
  perk?: { v: number; min: number; until?: number };
  /** 為替予約の期限（日） */
  hedge?: number;
  /** 業種別の財務制限（配当制限） */
  divBan?: number;
  /** 親会社（親子上場） */
  par?: string;
  /** 持ち合い先 */
  cross?: string;
}

/** プレイヤーの優待券 */
export interface Perk { id: number; cid: string; nm: string; v: number; exp: number; used?: number }
/** 外貨建て配当の未受取（原通貨） */
export interface FxDiv { k: string; cid: string; tk: string; cty: CountryId; amt: number; day: number }
/** 清算後の残余財産の請求権 */
export interface Claim { cid: string; tk: string; nm: string; sh: number; day: number; paid?: number }

export interface ThState {
  v: 1;
  rs: number;
  nid: number;
  cases: ThCase[];
  pend: ThPend[];
  cool: Record<string, number>;
  count: Record<string, number>;
  /** 発生枠：W は年ごと、S は月ごとの目標件数と発生件数 */
  wy: { y: number; n: number; goal: number };
  sm: { m: number; n: number; goal: number };
  /** 既存イベントの読み取り位置（世界経済の eventLog の id・flow のイベント id） */
  seenWx: number; seenFlow: number;
  co: Record<string, ThCo>;
  /** 主要指数（構成銘柄・次の見直し日・予告中の入替え） */
  idx: { m: string[]; rv: number; add?: string[]; del?: string[]; eff?: number };
  /** 市場全体の売買停止（ティック） */
  hall?: number;
  perks: Perk[];
  fxdiv: FxDiv[];
  claims: Claim[];
  /** 統計：名前空間ごとの抽選の件数・続報・権利処理 */
  stat: { drawW: number; drawS: number; follow: number; ext: number; rights: number };
  /** 開始日（旧セーブは参加した日） */
  start: number;
  /** 最後に処理した日 */
  last: number;
  /** 既存イベントからの続編の月ごとの件数 */
  ex?: { m: number; W: number; S: number };
  /** 称号（テンバガーなど） */
  titles: { d: number; t: string; cid?: string }[];
}

/** 判定の文脈 */
export interface Ctx {
  s: GameState;
  w: WxState;
  day: number;
  r: () => number;
  co: (id?: string) => Company | undefined;
  /** 上場中の企業（売買可能・プレイヤーの会社を除く） */
  listed: () => Company[];
  ops: import('./ops').ThOps;
}
