// 人間関係：好感度・信頼度・競争意識・警戒度・恩義を別々の数値で持ち、組み合わせで関係の名前を決める。
// 好感度と競争意識は独立（仲が良い好敵手・嫌いだが信頼できる取引先などを表せる）。
// 同じ行動の繰り返しは効果が小さくなる（直近の回数で割る）。回数は月ごとに減る
import type { RCore } from './core';
import { clamp } from './core';
import type { Rel, Rival } from './types';

export type RelLabel = '面識なし' | '知人' | '友人' | '親友' | 'ビジネスパートナー' | '尊敬' | '好敵手' | '警戒' | '敵対' | '宿敵' | '恩人' | '師弟';

/** 関係の名前（いちばん強い特徴を1つ） */
export function relLabel(x: Rel): RelLabel {
  if (x.tags.includes('nemesis') || (x.like <= -55 && x.comp >= 70)) return '宿敵';
  if (x.like <= -40) return '敵対';
  if (x.tags.includes('benefactor') && x.owe >= 50) return '恩人';
  if (x.tags.includes('mentor') || x.tags.includes('pupil')) return '師弟';
  if (x.tags.includes('partner')) return 'ビジネスパートナー';
  if (x.like >= 70 && x.trust >= 65) return '親友';
  if (x.comp >= 60 && x.like >= 10) return x.trust >= 55 ? '尊敬' : '好敵手';
  if (x.wary >= 60) return '警戒';
  if (x.like >= 35) return '友人';
  if (x.n === 0 && Math.abs(x.like) < 5) return '面識なし';
  return '知人';
}
export const LABEL_TONE: Record<RelLabel, 'pos' | 'neg' | 'neu'> = {
  面識なし: 'neu', 知人: 'neu', 友人: 'pos', 親友: 'pos', ビジネスパートナー: 'pos', 尊敬: 'pos', 好敵手: 'neu', 警戒: 'neg', 敵対: 'neg', 宿敵: 'neg', 恩人: 'pos', 師弟: 'pos',
};

export interface RelDelta { like?: number; trust?: number; comp?: number; wary?: number; owe?: number }

/**
 * 関係を変える。key を渡すと、同じ種類の出来事の繰り返しで効果が小さくなる（1/(1+直近の回数×0.6)）。
 * 悪い変化は逓減しない（約束を破る・裏切りは何度でも効く）
 */
export function bump(core: RCore, r: Rival, d: RelDelta, why: string, key?: string) {
  const x = r.rel;
  let k = 1;
  if (key) { const n = x.rec[key] ?? 0; k = 1 / (1 + n * 0.6); x.rec[key] = n + 1; }
  const f = (v: number | undefined) => (v === undefined ? 0 : v > 0 ? v * k : v);
  x.like = clamp(x.like + f(d.like), -100, 100);
  x.trust = clamp(x.trust + f(d.trust), 0, 100);
  x.comp = clamp(x.comp + (d.comp ?? 0), 0, 100);
  x.wary = clamp(x.wary + (d.wary ?? 0), 0, 100);
  x.owe = clamp(x.owe + f(d.owe), 0, 100);
  const v = (d.like ?? 0) + (d.trust ?? 0) * 0.5 + (d.owe ?? 0) * 0.5 - (d.wary ?? 0) * 0.5;
  x.log.unshift({ d: core.day, t: why, v: Math.round(v) });
  if (x.log.length > 20) x.log.length = 20;
  // 開示の段階：面識（1）・親しい（2）・親友（3）
  const lv: Rel['intel'] = x.like >= 65 && x.trust >= 60 ? 3 : x.like >= 30 && x.trust >= 40 ? 2 : x.n > 0 ? 1 : 0;
  if (lv > x.intel) x.intel = lv;
  if (x.like <= -55 && x.comp >= 75 && !x.tags.includes('nemesis')) x.tags.push('nemesis');
  if (x.owe >= 50 && !x.tags.includes('benefactor')) x.tags.push('benefactor');
}

/** ライバル同士の関係 */
export function bumpRR(a: Rival, b: Rival, like: number, comp: number) {
  const x = (a.rr[b.id] ??= { like: 0, comp: 0 }); x.like = clamp(x.like + like, -100, 100); x.comp = clamp(x.comp + comp, 0, 100);
  const y = (b.rr[a.id] ??= { like: 0, comp: 0 }); y.like = clamp(y.like + like, -100, 100); y.comp = clamp(y.comp + comp, 0, 100);
}
export function rrLabel(x: { like: number; comp: number } | undefined): string {
  if (!x) return '面識なし';
  if (x.like <= -50 && x.comp >= 70) return '宿敵';
  if (x.like <= -30) return '敵対';
  if (x.comp >= 60) return x.like >= 10 ? '好敵手' : '競争相手';
  if (x.like >= 50) return '親しい';
  if (x.like >= 20) return '友好';
  return '知人';
}

/** 毎月：感情は少しずつ落ち着き、行動の回数（逓減）は減る */
export function monthDecay(r: Rival) {
  const x = r.rel;
  x.like *= 0.985; x.wary *= 0.97; x.owe *= 0.995;
  x.comp = x.comp * 0.99 + 0.1;
  for (const k of Object.keys(x.rec)) { x.rec[k] = Math.max(0, x.rec[k] - 1); if (!x.rec[k]) delete x.rec[k]; }
  for (const id of Object.keys(r.rr)) { const y = r.rr[id]; y.like *= 0.99; y.comp *= 0.995; if (Math.abs(y.like) < 1 && y.comp < 1) delete r.rr[id]; }
}
