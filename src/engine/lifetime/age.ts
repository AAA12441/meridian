// 人生モードの年齢（状態を変えない純関数）。セーブの一覧・賭け事の年齢制限・画面から使う
// 年齢＝開始年齢＋完了した日数÷240。0歳で生まれた人生は、子ども時代の日数（本編の前）と本編の日数を合わせて数える
import type { GameState } from '../types';
import { LIFE_DAYS_YEAR, LIFE_END_AGE } from './types';

/** 0〜17歳は年表形式の子ども時代（本編の世界経済は18歳から始まる） */
export const ADULT_AGE = 18;
/** ゲーム内のルール：賭け事（カジノ・宝くじ・競馬）は20歳から */
export const GAMBLE_AGE = 20;

const dayOf = (s: GameState) => Math.floor((s.tick ?? 0) / 8);

/** 子ども時代（18歳の独立の前）か */
export function inChildhood(s: GameState): boolean {
  return s.mode === 'lifetime' && !!s.lt?.kid && s.lt.kid.done === undefined;
}

/** 人生モードの年齢（人生モードでなければ null） */
export function lifeAgeOf(s: GameState, day = dayOf(s)): number | null {
  const lt = s.lt;
  if (s.mode !== 'lifetime' || !lt) return null;
  if (lt.kid && lt.kid.done === undefined) return Math.floor(lt.kid.d / LIFE_DAYS_YEAR);
  const a0 = lt.a0 ?? 20;
  const span = (LIFE_END_AGE - a0) * LIFE_DAYS_YEAR;
  return a0 + Math.floor(Math.max(0, Math.min(span, day - lt.day0)) / LIFE_DAYS_YEAR);
}

/** 賭け事を断る理由（断らないときは空文字）。確率・配当には関わらない */
export function gambleBlock(s: GameState): string {
  const a = lifeAgeOf(s);
  if (a === null || a >= GAMBLE_AGE) return '';
  return `ゲーム内のルールで、賭け事は${GAMBLE_AGE}歳からです（いま${a}歳）`;
}
