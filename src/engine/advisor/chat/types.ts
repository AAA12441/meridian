// 常駐型チャットアドバイザーの共通の型（v25）。エンジン（内蔵・ブラウザ内AI・外部AI）と画面のあいだでやり取りする形。
// すべて JSON にできる値だけ（履歴として保存できる）。
import type { TierId } from '../types';

export type Tone = 'pos' | 'neg' | 'neu';

/** 会話に出てきた対象（銘柄・会社・国など）。id はゲーム内の本物の id だけを入れる */
export interface Ref { k: 'stock' | 'lstock' | 'fund' | 'firm' | 'country' | 'sector'; id: string; name: string }

/** 回答の部品。画面は種類ごとに描き分ける */
export type ChatBlock =
  | { t: 'text'; text: string; em?: boolean }
  | { t: 'list'; h?: string; items: string[] }
  | { t: 'table'; h?: string; cols: string[]; rows: { cells: string[]; path?: string; tone?: Tone }[] }
  | { t: 'pie'; h?: string; slices: { label: string; value: number }[] }
  | { t: 'line'; h?: string; series: { name: string; pts: number[] }[]; x0?: string; x1?: string; fmt: 'yen' | 'price' | 'pct' }
  | { t: 'cards'; h?: string; cards: { title: string; sub?: string; tag?: string; path?: string; rows: [string, string][] }[] }
  | { t: 'risk'; h?: string; level: 1 | 2 | 3 | 4 | 5; label: string; items: { name: string; v: number; note: string }[] }
  | { t: 'proscons'; h?: string; proLabel?: string; conLabel?: string; pros: string[]; cons: string[] }
  | { t: 'forecast'; h?: string; rows: { label: string; pes: number; base: number; opt: number }[]; note: string }
  | { t: 'news'; h?: string; items: { title: string; ago: string; tone: Tone; impact?: string; path?: string }[] }
  | { t: 'note'; text: string };

/** 回答に付く操作。nav・ask 以外はお金や進行に影響するので、画面は必ず確認を出してから実行する */
export type ChatAction =
  | { k: 'nav'; label: string; path: string }
  | { k: 'ask'; label: string; q: string }
  | { k: 'trade'; label: string; cid: string; side: 'buy' | 'sell'; qty: number; /** 追跡する提案の番号（アドバイザーが勧めたとき） */ prop?: number }
  | { k: 'fund'; label: string; fid: string; amt: number; prop?: number }
  | { k: 'hire'; label: string; tier: TierId }
  | { k: 'firmRepay'; label: string; firm: string; loan: number; amt: number }
  | { k: 'estatePrepay'; label: string; loan: number; amt: number };

/** 会話の文脈（直前の話題・対象・候補の一覧）。回答のたびに作り直して返す */
export interface ChatMem {
  topic?: string;
  focus?: Ref;
  list?: Ref[];
  amount?: number;
  /** 直前の回答のときに開いていた画面（画面を移動したら、画面の対象を優先する） */
  route?: string;
  /** 聞き返しの途中（例：どの会社のことかを尋ねた） */
  pending?: { q: string };
  turns: number;
}
export const newMem = (): ChatMem => ({ turns: 0 });

export type ChatLevel = 'beginner' | 'normal' | 'expert';
export type ChatDetail = 'short' | 'normal' | 'long';
export interface ChatReq {
  text: string;
  /** いま開いている画面（'/stock/c3' など） */
  route: string;
  mem: ChatMem;
  level: ChatLevel;
  detail: ChatDetail;
}
export interface ChatReply {
  blocks: ChatBlock[];
  actions: ChatAction[];
  chips: string[];
  mem: ChatMem;
  topic: string;
  /** 内蔵型では答えられなかった（推測で答えない） */
  unknown?: boolean;
}
