// 追加システム（不動産・宝くじ・競馬）と本体（Game）をつなぐ契約
import type { CalEvent } from './calendar';
import type { LedgerCat } from './ledger';
import type { Rng } from './rng';
import type { GameState, NewsItem } from './types';

export type Tone = 'pos' | 'neg' | 'neu' | 'gold';

/** 追加システムから本体を操作するための窓口。現金の増減は必ずここを通す */
export interface ExtHost {
  readonly s: GameState;
  /** 現在のゲーム内日（0始まり） */
  readonly day: number;
  /** 現在のティック（1日＝8ティック） */
  readonly tick: number;
  /** 市場・世界のシミュレーション用乱数（シード付き・保存される）。不動産市場や競走馬の生成・NPC投票など */
  readonly rng: Rng;
  /** 賭けの結果用の乱数（暗号論的乱数）。宝くじの抽選・スクラッチ・レース結果の決定に使う */
  readonly casinoRng: Rng;
  /** 現金から支払う。残高不足なら何もせず false。金額は1円単位に丸められる */
  pay(amount: number, cat: LedgerCat, label: string): boolean;
  /** 現金を受け取る */
  earn(amount: number, cat: LedgerCat, label: string): void;
  /** 画面のトースト通知 */
  notify(text: string, tone?: Tone): void;
  /** 経済ニュースを追加（kind は 'macro' | 'sector' | 'world' など既存の種類） */
  news(n: Omit<NewsItem, 'id' | 'tick' | 'day'>): void;
  /** 状態が変わったことを画面に知らせる（保存も予約される） */
  changed(): void;
}

/** 追加システムが実装するインターフェース */
export interface Extension {
  /** 日付が変わった時（株価・コンビニの日次処理の後）に1回呼ばれる */
  stepDay(day: number): void;
  /** 毎ティック呼ばれる（重い処理は避ける） */
  stepTick(): void;
  /** 総資産に含める評価額（現金を除く。確定していない賞金は含めない） */
  assets(): number;
  /** 負債（ローン残高など） */
  liabilities(): number;
  /** from〜to日の予定 */
  calendar(from: number, to: number): CalEvent[];
}
