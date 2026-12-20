// ゲーム内SNS「Z」（v40・セーブ v43）の状態。
// ・アカウントは架空（実在の人物・企業を作らない。v38 で終了したライバルの人物も作らない）。
// ・投稿の種類：事実（公表済みのニュース）・噂・意見・予想・否定（公式）・訂正・公式・プレイヤー。
// ・噂の真偽（tr）はエンジンの内部の値で、画面には「確認済み／誤り」が決まるまで出さない。
import type { IndustryId } from '../wx/types';

export type AccKind = 'official' | 'analyst' | 'journalist' | 'insider' | 'retail' | 'influencer' | 'bot' | 'gov' | 'player';
export const ACC_KIND_NAME: Record<AccKind, string> = {
  official: '企業の公式', analyst: 'アナリスト', journalist: '記者', insider: '業界関係者を名乗る', retail: '個人投資家',
  influencer: 'インフルエンサー', bot: '自動投稿', gov: '公的機関', player: 'あなた',
};

export interface SnsAccount {
  id: string;
  nm: string;
  /** @で始まる名前 */
  h: string;
  k: AccKind;
  /** 公式アカウントの法人（企業グループの法人ID）・会社 id */
  ent?: string; cid?: string;
  /** フォロワー数・信頼度（0〜100。予想と噂の当たり外れで変わる）・偏り（-1弱気〜1強気） */
  fol: number; cred: number; bias: number;
  /** 当たり・外れ（予想と噂） */
  hit: number; miss: number;
  /** 得意な産業 */
  top: IndustryId[];
  /** 作った日 */
  d: number;
  /** 自己紹介 */
  bio: string;
}

export type PostKind = 'fact' | 'rumor' | 'opinion' | 'pred' | 'denial' | 'correct' | 'official' | 'player';
export const POST_KIND_NAME: Record<PostKind, string> = {
  fact: '事実', rumor: '噂（未確認）', opinion: '意見', pred: '予想', denial: '公式の否定', correct: '訂正', official: '公式発表', player: '投稿',
};

export interface SnsPost {
  id: number;
  a: string;
  d: number;
  k: PostKind;
  t: string;
  /** 元のニュース・案件・会社・国 */
  nid?: number; ck?: string; cid?: string; cty?: string;
  /** 予想：銘柄・向き・期限・基準の株価 */
  pr?: { cid: string; up: boolean; by: number; px: number };
  /** 噂の内部の真偽（画面に出さない）・判明した結果 */
  tr?: boolean;
  res?: 'hit' | 'miss' | 'true' | 'false';
  /** 返信先・訂正の対象 */
  re?: number;
  /** いいね・再投稿・表示回数 */
  lk: number; rp: number; im: number;
}

export interface SnsState {
  v: 1;
  rs: number;
  np: number;
  na: number;
  acc: SnsAccount[];
  posts: SnsPost[];
  /** プレイヤー：アカウント id・フォロー・ミュート・その日の投稿数 */
  me: { a: string; fol: string[]; mute: string[]; day: number; n: number };
  /** 処理したニュースの最後の id */
  nid: number;
  /** 市場への影響（翌日に反映。上限つき） */
  inf: { cid: string; k: number; d: number; p: number }[];
  stat: { posts: number; rumor: number; rTrue: number; rFalse: number; pred: number; hit: number; miss: number; den: number; cor: number };
  last: number;
}
