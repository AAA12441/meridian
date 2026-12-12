// 小さな個人事業（v26.3）。開始資金100万円からでも始められる、序盤の稼ぎ口。
// ・数値はゲーム独自の設定値（現実の統計ではない）。業種は SOLO_DEFS に1行足せば増える（id は変えない。セーブに保存される）
// ・1業種につき1つ。レベルを上げるほど利益は増えるが、費用の伸びのほうが大きいので回収は遅くなる（序盤だけ強く、後半は頭打ち）
// ・利益は物価（s.conv.priceLevel）と景況感（s.economy.sentiment）で動き、日々のぶれは独自の乱数（st.rs）。既存の乱数列を変えない
// ・お金の動きはすべて h.pay / h.earn（取引履歴の区分 'solo'）。日次処理は stepDay で1日1回（lastDay）
import type { ExtHost, Extension } from '../ext';
import type { CalEvent } from '../calendar';
import { SeededRng } from '../rng';

export type SoloId = 'flea' | 'handmade' | 'kitchen' | 'cafe';

export interface SoloDef {
  id: SoloId;
  name: string;
  desc: string;
  /** 始めるための費用（レベル1・物価1のとき） */
  cost: number;
  /** レベル1の1日あたりの利益（経費を引いた後・物価1・景気ふつう） */
  profit: number;
  /** 景気への感応度（0＝景気に左右されない） */
  beta: number;
  /** 日々の利益のぶれ（±割合） */
  vol: number;
}

export const SOLO_DEFS: SoloDef[] = [
  { id: 'flea', name: 'フリマ・中古品の転売', desc: '中古品を仕入れてフリマアプリで売る。元手は小さいが、1件ごとの利益も小さい', cost: 20e4, profit: 5_000, beta: 0.3, vol: 0.25 },
  { id: 'handmade', name: 'ハンドメイド雑貨のネット販売', desc: 'アクセサリーや雑貨を作って通販サイトで売る。人気が出ると注文が増える', cost: 60e4, profit: 13_000, beta: 0.5, vol: 0.25 },
  { id: 'kitchen', name: 'キッチンカー', desc: '移動販売車で昼食やイベントに出店する。天気と人出で売上が変わる', cost: 250e4, profit: 45_000, beta: 0.8, vol: 0.3 },
  { id: 'cafe', name: 'テイクアウトのカフェ', desc: '小さな店舗でコーヒーと軽食を売る。立ち上げ費用は大きいが利益も大きい', cost: 800e4, profit: 110_000, beta: 0.9, vol: 0.2 },
];
export const SOLO_MAP: Record<string, SoloDef> = Object.fromEntries(SOLO_DEFS.map((d) => [d.id, d]));
/** レベルの上限 */
export const SOLO_MAX_LV = 8;
/** 1レベル上げるごとに増える利益（レベル1の利益に対する割合） */
export const SOLO_GAIN = 0.5;
/** 次のレベルの費用の倍率（レベルが1上がるごとに） */
export const SOLO_COST_GROWTH = 1.6;
/** 売却・評価額：これまでにかけた費用に対する割合 */
export const SOLO_RESALE = 0.5;

export interface SoloBiz {
  id: SoloId;
  lv: number;
  /** これまでにかけた費用の合計（円） */
  inv: number;
  /** 始めた日 */
  since: number;
  /** これまでの利益の合計（円） */
  earned: number;
  /** 前日の利益 */
  last: number;
}
export interface SoloState {
  v: 1;
  rs: [number, number, number, number];
  lastDay: number;
  biz: SoloBiz[];
  /** 直近の日ごとの利益の合計（最大60日） */
  days: { d: number; p: number }[];
  totals: { earned: number; spent: number; sold: number };
}

export function newSoloState(seed: number, day: number): SoloState {
  const r = new SeededRng(((seed >>> 0) ^ 0x50_1a_0b_15) >>> 0);
  return { v: 1, rs: r.s, lastDay: day - 1, biz: [], days: [], totals: { earned: 0, spent: 0, sold: 0 } };
}

/** レベル lv の1日の利益（物価1・景気ふつう・ぶれなし） */
export function soloProfitAt(d: SoloDef, lv: number): number { return lv <= 0 ? 0 : d.profit * (1 + SOLO_GAIN * (lv - 1)); }
/** レベル lv に上げる費用（物価1） */
export function soloCostAt(d: SoloDef, lv: number): number { return d.cost * SOLO_COST_GROWTH ** (lv - 1); }

export interface SoloQuote {
  def: SoloDef;
  lv: number;
  /** 次のレベル（上限なら null） */
  next: number | null;
  /** 次のレベルにする費用（いまの物価） */
  cost: number;
  /** いまの1日の利益の目安と、次のレベルでの目安（景気を含む・ぶれなし） */
  now: number;
  after: number;
  /** 増える利益で費用を回収する日数の目安 */
  payback: number;
  /** 売却したときに受け取る額 */
  resale: number;
}

const r100 = (x: number) => Math.round(x / 100) * 100;

export class SoloSim implements Extension {
  private r: SeededRng;
  constructor(private h: ExtHost) {
    // 旧セーブには空の状態だけを追加する
    h.s.solo ??= newSoloState(h.s.seed, h.day);
    this.r = new SeededRng(h.s.solo.rs);
  }
  get st(): SoloState { return this.h.s.solo!; }
  /** v26.4：スキルによる利益の倍率（Game が営業・マーケティング・接客から設定する。最大+8%） */
  skillMult: () => number = () => 1;
  private rnd() { const x = this.r.next(); this.st.rs = this.r.s; return x; }

  /** 物価の水準（コンビニ終了後も日々の締めで更新されている） */
  priceLevel(): number { const p = this.h.s.conv?.priceLevel; return p && p > 0 ? p : 1; }
  /** 景気による利益の倍率 */
  econMult(d: SoloDef): number {
    const e = this.h.s.economy?.sentiment ?? 0;
    return Math.max(0.5, Math.min(1.4, 1 + d.beta * e * 0.3)) * Math.max(1, Math.min(1.08, this.skillMult()));
  }
  owned(id: SoloId): SoloBiz | undefined { return this.st.biz.find((b) => b.id === id); }

  quote(id: SoloId): SoloQuote | null {
    const d = SOLO_MAP[id];
    if (!d) return null;
    const b = this.owned(id);
    const lv = b?.lv ?? 0;
    const next = lv < SOLO_MAX_LV ? lv + 1 : null;
    const pl = this.priceLevel(), em = this.econMult(d);
    const cost = next ? r100(soloCostAt(d, next) * pl) : 0;
    const now = Math.round(soloProfitAt(d, lv) * pl * em);
    const after = next ? Math.round(soloProfitAt(d, next) * pl * em) : now;
    const add = after - now;
    return { def: d, lv, next, cost, now, after, payback: next && add > 0 ? Math.ceil(cost / add) : Infinity, resale: Math.round((b?.inv ?? 0) * SOLO_RESALE) };
  }

  /** 始める・レベルを上げる（費用は現金から） */
  invest(id: SoloId): { ok: true; lv: number } | { ok: false; error: string } {
    const q = this.quote(id);
    if (!q) return { ok: false, error: '事業を選んでください' };
    if (!q.next) return { ok: false, error: 'これ以上レベルを上げられません' };
    if (q.cost > this.h.s.cash) return { ok: false, error: `現金が足りません（必要 ${q.cost.toLocaleString('ja-JP')}円）` };
    const label = q.lv === 0 ? `個人事業「${q.def.name}」を開業` : `個人事業「${q.def.name}」をレベル${q.next}に拡大`;
    if (!this.h.pay(q.cost, 'solo', label)) return { ok: false, error: '支払いに失敗しました' };
    let b = this.owned(id);
    if (!b) { b = { id, lv: 0, inv: 0, since: this.h.day, earned: 0, last: 0 }; this.st.biz.push(b); }
    b.lv = q.next; b.inv += q.cost;
    this.st.totals.spent += q.cost;
    this.h.changed();
    return { ok: true, lv: b.lv };
  }

  /** やめる（これまでの費用の半分で売却） */
  sell(id: SoloId): { ok: true; amount: number } | { ok: false; error: string } {
    const i = this.st.biz.findIndex((b) => b.id === id);
    if (i < 0) return { ok: false, error: 'この事業はしていません' };
    const b = this.st.biz[i];
    const amount = Math.round(b.inv * SOLO_RESALE);
    this.st.biz.splice(i, 1);
    if (amount > 0) this.h.earn(amount, 'solo', `個人事業「${SOLO_MAP[id].name}」を売却`);
    this.st.totals.sold += amount;
    this.h.changed();
    return { ok: true, amount };
  }

  /** いまの1日の利益の目安（すべての事業の合計） */
  dailyEstimate(): number { return this.st.biz.reduce((a, b) => a + (this.quote(b.id)?.now ?? 0), 0); }

  stepDay(day: number): void {
    const st = this.st;
    if (day <= st.lastDay) return;
    st.lastDay = day;
    if (!st.biz.length) return;
    // 前日の営業分の利益を1回だけ入金する
    const pl = this.priceLevel();
    let total = 0;
    for (const b of st.biz) {
      const d = SOLO_MAP[b.id];
      if (!d) continue;
      const noise = 1 + (this.rnd() * 2 - 1) * d.vol;
      const p = Math.max(0, Math.round(soloProfitAt(d, b.lv) * pl * this.econMult(d) * noise));
      b.last = p; b.earned += p; total += p;
    }
    if (total > 0) this.h.earn(total, 'solo', `個人事業の利益（${st.biz.length}件）`);
    st.totals.earned += total;
    st.days.push({ d: day - 1, p: total });
    if (st.days.length > 60) st.days.splice(0, st.days.length - 60);
  }
  stepTick(): void { /* 日次だけ */ }
  /** 総資産に含める評価額：売却したときに受け取る額 */
  assets(): number { return this.st.biz.reduce((a, b) => a + Math.round(b.inv * SOLO_RESALE), 0); }
  liabilities(): number { return 0; }
  calendar(_from: number, _to: number): CalEvent[] { return []; }
}
