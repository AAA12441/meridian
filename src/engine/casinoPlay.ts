// v22：プレイヤーのカジノの記録（日別・月別の損益、カジノで過ごしたゲーム内時間、最大の負け）と自己制限
//
// 自己制限（責任あるプレイ）：1日の賭け金・1日の負け額・連続プレイ時間の上限をプレイヤーが決める。
// ・上限に達したら Game.casinoDebit が賭けを受け付けない（どのゲームでも同じ）
// ・上限を下げる・新しく決めるのはすぐ有効。上げる・外すのは翌日（ゲーム内）から有効（衝動的に外せないように）
// 確率・配当には一切関係しない。
import type { GameState } from './types';

export interface CLimit { dayBet: number; dayLoss: number; sessionMin: number }
export interface CDay { d: number; bet: number; pay: number; n: number }
export interface CPlay {
  v: 1;
  limit: CLimit;
  /** 翌日から有効になる上限（上げる・外す変更） */
  next: CLimit | null;
  nextDay: number;
  /** その日の賭け金（賭けた時点で加算）と損益（精算時） */
  today: { d: number; bet: number; net: number };
  days: CDay[];
  months: { m: number; bet: number; pay: number; n: number }[];
  /** カジノの画面にいた間に進んだゲーム内の時間（ティック） */
  ticks: number;
  /** 1回で最も大きく負けた額（正の数） */
  maxLoss: number;
}
export const NO_LIMIT: CLimit = { dayBet: 0, dayLoss: 0, sessionMin: 0 };
export const DAYS_PER_MONTH = 20;

export function ensureCPlay(s: GameState): CPlay {
  return (s.cplay ??= { v: 1, limit: { ...NO_LIMIT }, next: null, nextDay: 0, today: { d: -1, bet: 0, net: 0 }, days: [], months: [], ticks: 0, maxLoss: 0 });
}

function roll(cp: CPlay, day: number) {
  if (cp.next && day >= cp.nextDay) { cp.limit = cp.next; cp.next = null; }
  if (cp.today.d !== day) cp.today = { d: day, bet: 0, net: 0 };
}

/** 上限が厳しくなる（下げる・新しく決める）変更か */
const stricter = (a: number, b: number) => b > 0 && (a === 0 || b <= a);

/** 上限を変える。厳しくなる項目はすぐ、緩くなる項目は翌日から */
export function setLimit(cp: CPlay, day: number, want: CLimit): { now: CLimit; later: CLimit | null } {
  roll(cp, day);
  const now: CLimit = { ...cp.limit };
  const later: CLimit = { ...cp.limit };
  let loosen = false;
  for (const k of ['dayBet', 'dayLoss', 'sessionMin'] as const) {
    const v = Math.max(0, Math.floor(want[k] || 0));
    if (v === cp.limit[k]) continue;
    if (stricter(cp.limit[k], v)) { now[k] = v; later[k] = v; } else { later[k] = v; loosen = true; }
  }
  cp.limit = now;
  cp.next = loosen ? later : null;
  cp.nextDay = day + 1;
  return { now, later: cp.next };
}

/** 賭けを受け付けない理由（なければ null） */
export function denyReason(cp: CPlay, day: number, amount: number, sessionOver: boolean): string | null {
  roll(cp, day);
  const L = cp.limit;
  if (L.sessionMin > 0 && sessionOver) return `決めた連続プレイ時間（${L.sessionMin}分）に達しました。休憩してからまた遊べます`;
  if (L.dayLoss > 0 && -cp.today.net >= L.dayLoss) return `今日の負け額が決めた上限（${L.dayLoss.toLocaleString('ja-JP')}円）に達しました。続きは明日（ゲーム内）からです`;
  if (L.dayBet > 0 && cp.today.bet + amount > L.dayBet) return `今日の賭け金が決めた上限（${L.dayBet.toLocaleString('ja-JP')}円。残り${Math.max(0, L.dayBet - cp.today.bet).toLocaleString('ja-JP')}円）を超えます`;
  return null;
}

export function onDebit(cp: CPlay, day: number, amount: number) { roll(cp, day); cp.today.bet += amount; }

export function onSettle(cp: CPlay, day: number, bet: number, payout: number) {
  roll(cp, day);
  const net = payout - bet;
  cp.today.net += net;
  if (net < 0) cp.maxLoss = Math.max(cp.maxLoss, -net);
  let d = cp.days[cp.days.length - 1];
  if (!d || d.d !== day) { d = { d: day, bet: 0, pay: 0, n: 0 }; cp.days.push(d); if (cp.days.length > 240) cp.days.splice(0, cp.days.length - 240); }
  d.bet += bet; d.pay += payout; d.n++;
  const m = Math.floor(day / DAYS_PER_MONTH);
  let mo = cp.months[cp.months.length - 1];
  if (!mo || mo.m !== m) { mo = { m, bet: 0, pay: 0, n: 0 }; cp.months.push(mo); if (cp.months.length > 120) cp.months.splice(0, cp.months.length - 120); }
  mo.bet += bet; mo.pay += payout; mo.n++;
}
