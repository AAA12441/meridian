// パーソナルアドバイザーの保存データと共通の型（JSON。数値・配列・プレーンオブジェクトのみ）
// 外部のAIは使わない。ゲーム内の公開されている数字だけを読み、ルールと計算で助言を組み立てる。

export type TierId = 'free' | 'standard' | 'senior' | 'private';
export type PersonaId = 'stable' | 'growth' | 'income' | 'index' | 'career' | 'macro' | 'risk' | 'balance';

export type NoticeKind =
  | 'crash' | 'earnings' | 'divcut' | 'swing' | 'cash' | 'jobloss' | 'jobready' | 'recession'
  | 'rate' | 'concentration' | 'casino' | 'goal' | 'bankrupt' | 'contract';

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
  prev: { rate?: number; cycle?: string; job?: string | null; idx?: number; co?: Record<string, [number, number]>; ready?: string[] };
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
