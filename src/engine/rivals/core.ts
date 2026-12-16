// ライバルの各処理が使う共通の窓口（RivalSim が実装する）と小さな道具
import type { Game } from '../game';
import type { MktView } from './market';
import type { Rival, RivalState, RNews } from './types';

export interface RCore {
  readonly g: Game;
  readonly st: RivalState;
  readonly day: number;
  /** ライバル専用の乱数（s.rv.rs。メイン・世界経済・カジノの乱数は使わない） */
  rnd(): number;
  gauss(): number;
  /** その日の市場の情報（1日1回作って使い回す） */
  view(): MktView;
  rival(id: string): Rival | undefined;
  /** ライバルのニュース（重要なものは通知・経済ニュースにも出す） */
  news(n: Omit<RNews, 'id' | 'd'>): void;
  /** 記憶に残す出来事 */
  remember(r: Rival, k: string, t: string, v: number, ref?: string): void;
  /** 主な取引の記録 */
  logTrade(r: Rival, t: string, pl?: number): void;
  /** 難易度による係数 */
  diffK(): { err: number; speed: number; hostile: number; coop: number; skill: number };
}

export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const man = (v: number) => {
  const a = Math.abs(v), s = v < 0 ? '-' : '';
  if (a >= 1e12) return `${s}${(a / 1e12).toFixed(a >= 1e13 ? 1 : 2)}兆円`;
  if (a >= 1e8) return `${s}${(a / 1e8).toFixed(a >= 1e10 ? 0 : a >= 1e9 ? 1 : 2)}億円`;
  if (a >= 1e4) return `${s}${Math.round(a / 1e4).toLocaleString('ja-JP')}万円`;
  return `${s}${Math.round(a).toLocaleString('ja-JP')}円`;
};
/** 文字列から決まる0〜1の値（処理日をずらす・似顔絵など） */
export function hash01(s: string, k = 0): number {
  let x = 2166136261 ^ k;
  for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619);
  x ^= x >>> 13; x = Math.imul(x, 0x5bd1e995);
  return ((x ^ (x >>> 15)) >>> 0) / 4294967296;
}
/** 人物ごとに処理の日をずらす（0〜m-1） */
export const slot = (id: string, m: number) => Math.floor(hash01(id, 7) * m) % m;
export const MONTH = 20;
export const QUARTER = 60;
export const YEAR = 240;
/** 姓だけ（ニュースの見出し用） */
export const sur = (r: Rival) => (r.nm.includes(' ') ? r.nm.split(' ')[0] : r.nm.split('・').pop() ?? r.nm);
