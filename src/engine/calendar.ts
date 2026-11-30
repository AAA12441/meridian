// 共通ゲーム内カレンダー：1日＝8ティック、1か月＝20日、1年＝240日（4月始まり）、1週＝7日（月〜日）
import { TICKS_PER_DAY } from './data';

export const DAYS_PER_MONTH = 20;
export const DAYS_PER_YEAR_CAL = 240;
export const WEEKDAY_JA = ['月', '火', '水', '木', '金', '土', '日'];
export const SEASON_JA = ['春', '夏', '秋', '冬'];

export const weekdayOf = (day: number) => ((day % 7) + 7) % 7;      // 0=月 … 5=土, 6=日
export const seasonOf = (day: number) => Math.floor((((day % 240) + 240) % 240) / 60); // 0=春(4-6月) … 3=冬(1-3月)
export const dayOfTick = (tick: number) => Math.floor(tick / TICKS_PER_DAY);
export const tickInDay = (tick: number) => ((tick % TICKS_PER_DAY) + TICKS_PER_DAY) % TICKS_PER_DAY;

export function gameDate(day: number) {
  const d = Math.max(0, day);
  const year = Math.floor(d / 240) + 1;
  const mi = Math.floor((d % 240) / DAYS_PER_MONTH); // 0=4月 … 11=3月
  const month = ((mi + 3) % 12) + 1;
  const dom = (d % DAYS_PER_MONTH) + 1;
  const elapsedM = Math.floor(d / DAYS_PER_MONTH);
  return { year, monthIndex: mi, month, dom, wd: WEEKDAY_JA[weekdayOf(d)], ey: Math.floor(elapsedM / 12), em: elapsedM % 12, ed: d % DAYS_PER_MONTH };
}
export const dateLabel = (day: number) => { const g = gameDate(day); return `${g.year}年目 ${g.month}月${g.dom}日`; };
/** 月の最終日か */
export const isMonthEnd = (day: number) => day % DAYS_PER_MONTH === DAYS_PER_MONTH - 1;
export const isSeasonEnd = (day: number) => day % 60 === 59;

/** カレンダーに表示する予定 */
export interface CalEvent {
  day: number;
  tick?: number;           // その日の何ティック目か（0〜7）
  kind: 'earnings' | 'dividend' | 'indicator' | 'world' | 'conv' | 'rent' | 'loan' | 'lottery' | 'lotterySale' | 'race' | 'g1' | 'bond' | 'ipo' | 'event' | 'career';
  label: string;
  sub?: string;
  route: string;           // 関連画面のパス（例 '/estate/owned'）
  important?: boolean;
}
