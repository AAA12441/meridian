// 競馬：状態の型（JSONで保存される：数値・文字列・配列・プレーンオブジェクトのみ）
import type { AgeCond, BetType, Cls, Going, Growth, Sex, Style, Surf, Weather } from './data';

/** 過去の1走（キーを短くしてセーブ容量を節約） */
export interface Run {
  d: number;        // 日
  r: number;        // レースID
  c: number;        // 競馬場
  s: Surf;
  ds: number;       // 距離
  g: Going;
  nm: string;       // レース名
  cl: Cls;
  f: number;        // 出走頭数
  no: number;       // 馬番
  p: number;        // 人気
  o: number;        // 着順（0=取消・除外）
  t: number;        // 走破タイム（ミリ秒）
  l3: number;       // 上がり3F（ミリ秒）
  m: string;        // 着差（勝ち馬は2着との差）
  j: number;        // 騎手
  w: number;        // 斤量
  bw: number;       // 馬体重
  ps: string;       // 通過順
  od: number;       // 単勝オッズ
}

export interface Horse {
  id: number;
  name: string;
  age: number;
  sex: Sex;
  coat: number;
  /** 基準の馬体重（kg） */
  bw: number;
  /** 能力の素質（0〜100）：スピード・スタミナ・加速力・瞬発力・パワー・精神力・安定性 */
  pot: number[];
  gr: Growth;
  turf: number;     // 芝適性 0〜100
  dirt: number;     // ダート適性
  dBest: number;    // 得意距離（m）
  dW: number;       // 距離の幅（m）
  heavy: number;    // 道悪（重・不良）適性 0〜100
  style: Style;
  /** 競馬場ごとの相性 -2〜+2 */
  trk: number[];
  fat: number;      // 疲労 0〜100
  cond: number;     // 調子 -2〜+2
  st: number;       // 厩舎
  jk: number;       // 主戦騎手
  silk: [number, number, number]; // 勝負服 [色相, 柄, 袖色相]
  earn: number;     // 獲得賞金（円）
  rec: Run[];       // 直近10走
  n: [number, number, number, number]; // 出走・1着・2着・3着
  wins: number;
  g1: number;       // G1勝利数
  gw: number;       // 重賞勝利数
  last: number;     // 最後に走った日
  /** 出走予定のレースID（出馬表確定済み） */
  next?: number;
  /** 海外招待馬 */
  foreign?: string;
  /** 将来拡張：馬主（0=NPC） */
  ownerId?: number;
  /** 将来拡張：血統 */
  sire?: string;
  dam?: string;
}

export interface Jockey { id: number; name: string; skill: number; pop: number; rides: number; wins: number; top3: number; yWins: number }

export interface Entry {
  h: number;        // 馬ID
  n: string;        // 馬名（引退後も表示できるように保存）
  a: number;        // 馬齢
  sx: Sex;
  j: number;        // 騎手
  w: number;        // 斤量
  bw: number;       // 馬体重
  bd: number;       // 増減
  f: number;        // 枠番
  no: number;       // 馬番
  sy: Style;        // 脚質
  /** 1=出走取消 2=競走除外 */
  sc?: 1 | 2;
}

export interface Pay { t: BetType; k: string; y: number; /** 人気（0=未計算） */ p: number; /** プレイヤーの票で上回った組番の数 */ pa?: number; /** 的中票数 */ v?: number }

export interface RaceResult {
  /** 入着順（エントリーindex。同着は連続） */
  ord: number[];
  /** エントリーごとの着順（0=取消・除外） */
  rk: number[];
  /** 走破タイム（ミリ秒、取消は0） */
  t: number[];
  /** 着差 */
  mg: string[];
  /** 通過順（例 "3-3-2-1"） */
  ps: string[];
  /** 上がり3F（ミリ秒） */
  l3: number[];
  /** 前半3F・後半3F（先頭・ミリ秒）とペース */
  f3: number; b3: number; pace: 'H' | 'M' | 'S';
  pay: Pay[];
  /** 返還（取消・除外）があった */
  refund?: number[];
  /** 各券種の売上（NPC＋プレイヤー、返還後） */
  sales: Partial<Record<BetType, number>>;
  dh?: 1;           // 同着あり
  photo?: 1;        // 写真判定
}

export interface Race {
  id: number;
  day: number;
  post: number;     // 発走ティック（0〜7）
  no: number;       // 第○レース
  c: number;        // 競馬場
  s: Surf;
  ds: number;
  cls: Cls;
  nm: string;
  age: AgeCond;
  fem?: 1;
  /** 0=馬齢 1=定量 2=別定 3=ハンデ */
  wr: 0 | 1 | 2 | 3;
  max: number;
  prize: number;
  wx: Weather;
  go: Going;
  /** 0=予定 1=出馬表確定（発売中） 3=確定 */
  st: 0 | 1 | 3;
  e?: Entry[];
  /** NPC単勝票（エントリーごと、円） */
  npc?: number[];
  /** 出馬表確定時のNPCの見立て（各馬の勝率） */
  q0?: number[];
  /** NPCの意見の揺らぎ（対数） */
  drift?: number[];
  /** NPCの売上の進捗 0〜1 */
  np?: number;
  /** 出馬表確定時のティック */
  ct?: number;
  /** プレイヤーの票（"券種:組番" → 円） */
  pv?: Record<string, number>;
  /** 確定単勝オッズ・人気 */
  fo?: number[];
  fp?: number[];
  /** 確定複勝オッズ（下限・上限） */
  fpl?: [number, number][];
  res?: RaceResult;
  /** 観戦データ（直近のみ保存） */
  rp?: string;
  /** 記者の印（3人×エントリー：0なし 1◎ 2○ 3▲ 4△ 5☆）と展望 */
  mk?: number[][];
  memo?: string[];
  w5?: number;
}

export interface Win5 {
  id: number;
  day: number;
  rs: number[];
  st: 0 | 1 | 3;
  np: number;
  pv: Record<string, number>;
  res?: { win: number[][]; y: number; k: string[]; votes: number; sales: number; none?: 1 };
}

/** 馬券の選び方 */
export type Method = 'norm' | 'box' | 'form' | 'nag';
export interface BetSpec {
  t: BetType;
  m: Method;
  /** norm：1点ずつの組み合わせの配列／box：[馬]／form：列ごとの馬／nag：[軸, 相手]／w5：レースごとの馬 */
  sel: number[][];
  /** 流しの軸の位置（1始まり、着順指定のある券種） */
  pos?: number[];
  multi?: boolean;
}

export interface Ticket {
  id: number;
  r: number;        // レースID（WIN5は WIN5 ID）
  w5?: 1;
  spec: BetSpec;
  u: number;        // 1点あたり
  n: number;        // 点数
  tot: number;
  day: number;
  tick: number;
  /** 0=発売中/未確定 1=確定 */
  st: 0 | 1;
  ret: number;      // 払戻（返還を含む）
  rf: number;       // うち返還
  hit: { k: string; y: number }[];
  lbl: string;
  /** 購入時点で取消済みだった馬番（WIN5はレースごと）。確定時に同じ組み合わせを再現する */
  xo?: number[] | number[][];
}

export interface RacingStats { bought: number; paid: number; refund: number; tickets: number; hitTickets: number; settled: number; best: number }
