// パーソナルアドバイザーの保存データと共通の型（JSON。数値・配列・プレーンオブジェクトのみ）
// 外部のAIは使わない。ゲーム内の公開されている数字だけを読み、ルールと計算で助言を組み立てる。

export type TierId = 'free' | 'standard' | 'senior' | 'private';
export type PersonaId = 'stable' | 'growth' | 'income' | 'index' | 'career' | 'macro' | 'risk' | 'balance' | 'contra' | 'trend';

export type NoticeKind =
  | 'crash' | 'earnings' | 'divcut' | 'swing' | 'cash' | 'jobloss' | 'jobready' | 'recession'
  | 'rate' | 'concentration' | 'casino' | 'goal' | 'bankrupt' | 'contract' | 'proposal' | 'auto'
  // v25：保有株の急落・自分の会社・返済の負担・配当の受け取り・機能の解放
  | 'holdfall' | 'firm' | 'debt' | 'divpay' | 'unlock'
  // v26.4：キャリアロードマップ（確認が必要な工程・自動受講の停止・変更案）
  | 'road';

export interface AdvNotice {
  id: number;
  d: number;
  kind: NoticeKind;
  /** 重要度 1=参考 2=注意 3=重要 */
  sev: 1 | 2 | 3;
  title: string;
  body: string;
  route?: string;
  read?: boolean;
}

export type GoalKind = 'assets' | 'divMonth' | 'divLife' | 'job' | 'salary' | 'debtFree' | 'fi';
export interface AdvGoal {
  id: number;
  kind: GoalKind;
  /** 目標額（円）。job は使わない */
  value: number;
  /** job：職業 id */
  target?: string;
  set: number;
  /** 設定時の値（進み具合の起点） */
  base: number;
  done?: number;
}

/** 相談の記録（質問と結論だけを残す） */
export interface AdvLog { d: number; q: string; intent: string; persona: PersonaId; head: string }

export interface AdvisorState {
  v: 1;
  tier: TierId;
  persona: PersonaId;
  /** 契約開始日 */
  hired: number;
  /** この日までの料金は支払い済み（有料ランクのみ） */
  paidUntil: number;
  lastDay: number;
  /** 文章の言い回しを変えるための通し番号（ゲームの乱数は使わない） */
  seq: number;
  notices: AdvNotice[];
  notifyOn: boolean;
  /** 種類ごとの通知オフ */
  mute: Partial<Record<NoticeKind, boolean>>;
  /** 同じ通知を繰り返さないための記録（キー → 最後に出した日） */
  marks: Record<string, number>;
  goals: AdvGoal[];
  log: AdvLog[];
  /** 累計の契約料 */
  fees: number;
  /** 前日の値（変化の検出用） */
  prev: { rate?: number; cycle?: string; job?: string | null; idx?: number; co?: Record<string, [number, number]>; ready?: string[]; /** v25：受け取った配当の累計・会社の段階・使えるようになった特典 */ div?: number; stage?: Record<string, number>; perks?: string[] };
  /** v25：自動アドバイスの頻度（low＝重要なものだけ・間隔を長く、high＝参考も含めて間隔を短く）。項目がなければ normal */
  freq?: 'low' | 'normal' | 'high';
  /** 自動運用（v18）。オンのあいだ、担当アドバイザーの売買提案を1日1回の点検のときに推奨どおり注文する。初期値はオフ */
  /** v26.4.4：AIアドバイザーの契約（担当のAI枠）。on のあいだ担当はAI（分析の重みは総合バランス型）。prev は契約前の担当 */
  ai?: { on: boolean; paidUntil: number; since: number; prev: PersonaId; basis?: PersonaId };
  auto?: { on: boolean; /** 買い1回の上限（純資産に対する%） */ cap: number; since: number; /** 自動で実行した注文の数 */ n: number };
  /** 売買提案・実行の記録・成績（v17） */
  tp?: TradeState;
  /** 直前の相談（「もっと詳しく」などの文脈） */
  ctx?: { intent: string; cid?: string };
  nextId: number;
}

export interface AnsLink { label: string; path: string }
export interface AnsSection { h: string; lines: string[] }
export interface AnsTable { cols: string[]; rows: { cells: string[]; path?: string }[] }
export interface Answer {
  intent: string;
  persona: PersonaId;
  tier: TierId;
  /** 担当者の一言（口調だけ。内容は変えない） */
  lead?: string;
  /** 結論 */
  head: string;
  sections: AnsSection[];
  links: AnsLink[];
  table?: AnsTable;
  /** 続けて聞ける質問 */
  chips: string[];
  /** この内容の全体を見るのに必要な契約ランク（今のランクでは一部だけ） */
  locked?: TierId;
  note?: string;
  score?: number;
}

/** 問題点（優先順位づけの単位）。事実と数値はアドバイザーによらず同じで、並び順（重み）だけが個性で変わる */
export interface Finding {
  id: string;
  cat: 'cash' | 'debt' | 'invest' | 'diversify' | 'career' | 'casino' | 'macro' | 'income' | 'goal';
  /** 深刻さ 0〜100（個性の重みをかける前） */
  sev: number;
  title: string;
  why: string;
  fix: string;
  effect: string;
  link?: AnsLink;
  /** 無料でも必ず伝える基本的な警告 */
  basic?: boolean;
}

// ===== 売買提案（v17） =====
export type PropKind = 'buy' | 'add' | 'avgdown' | 'trim' | 'sellall' | 'stoploss' | 'takeprofit' | 'hold' | 'rebalance' | 'toIndex' | 'toDividend' | 'raiseCash';
/** 提案への対応状況。評価の進み具合（評価中・評価完了）は ev から求める */
export type PropStatus = 'new' | 'seen' | 'adopted' | 'partial' | 'deferred' | 'rejected' | 'expired' | 'withdrawn';
export interface PropExec { d: number; tick: number; qty: number; px: number; fee: number; amt: number; realized?: number; /** 自動運用による注文 */ auto?: boolean }
/** 評価時点の価格・「従った場合 − 従わなかった場合」の差（円）・市場指数 */
export interface PropEval { px: number; diff: number; idx: number }
export interface Proposal {
  id: number;
  persona: PersonaId;
  /** 担当外のアドバイザーの参考提案（成績の比較用。注文はできない） */
  shadow?: boolean;
  /** v25：チャットでの相談から出た提案（自動運用の対象にしない。プレイヤーが確認画面で確定したときだけ注文する） */
  src?: 'chat';
  kind: PropKind;
  side: 'buy' | 'sell' | 'hold';
  t: 'stock' | 'fund';
  /** 企業 id またはファンド id */
  cid: string;
  name: string;
  tk: string;
  d: number;
  tick: number;
  /** 提案時点の株価（ファンドは基準価額）と市場指数 */
  px0: number;
  idx0: number;
  /** 推奨株数（ファンドは金額＝円） */
  qty: number;
  amt: number;
  /** 提案時点の保有株数・平均取得単価・含み損益 */
  held0: number;
  avg0: number;
  pl0: number;
  /** 想定保有期間（日）・有効期限（日） */
  horizon: number;
  expire: number;
  prio: 1 | 2 | 3;
  /** 確信度 0〜100：分析条件がどれだけそろっているかの目安（利益が出る確率ではない） */
  conf: number;
  reasons: string[];
  risks: string[];
  /** 比べた選択肢 */
  alts?: { label: string; note: string }[];
  status: PropStatus;
  sd: number;
  note?: string;
  exec: PropExec[];
  ev: Record<string, PropEval>;
  /** 提案後の1株あたり配当（円・税引前） */
  div: number;
  /** 一部採用のまま有効期限を過ぎて、受付を終えた */
  closed?: boolean;
  /** 上場廃止などで追跡を終えたときの最終価格 */
  end?: number;
}
export interface TradeReal { buy: number; sell: number; fee: number; realized: number; div: number }
export interface TradeState {
  props: Proposal[];
  /** アドバイザーの提案で買った株数（企業 → 担当者 → 株数）。売却時は平均取得単価の方式に合わせて比例で減らす */
  lots: Record<string, Partial<Record<PersonaId, number>>>;
  real: Partial<Record<PersonaId, TradeReal>>;
  /** 実際の損益の記録（k: r=実現損益 d=配当） */
  pl: { d: number; p: PersonaId; v: number; cid: string; k: 'r' | 'd' }[];
  /** 企業ごとの直近の悪材料（減配・業績悪化を検出した日） */
  flags: Record<string, { cut?: number; earn?: number }>;
  /** 同じ提案を繰り返さないための記録 */
  cd: Record<string, number>;
}
