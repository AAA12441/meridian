// 政権の形成・連立交渉（v30）
// ・議院内閣制：第一党（首班指名を受ける政党）が、過半数に届く組み合わせを探す。政策の近さ・議席・過去の協力・政党の数で選ぶ。
//   政策が大きく離れた政党とは組まない（排除の合意を単純化）。見つからなければ大連立・少数与党を試し、だめなら交渉は失敗。
// ・大統領制：行政は大統領の政党。議会の多数派と違えば「ねじれ」。
// ・半大統領制：首相は議会の多数派から。大統領と首相の政党が違えば「保革共存」。
import type { Rng } from '../rng';
import { dist } from './dims';
import { majorityOf } from './seats';
import type { Gov, Party, PCountry } from './types';

export interface Formed { kind: Gov['kind']; parties: string[]; support: string[]; comp: number }

/** 2つの政党が組めるか（政策の距離と、極端な位置の政党への排除） */
export function compatible(a: Party, b: Party, loose = 0): boolean {
  const d = dist(a.p, b.p);
  const ext = (p: Party) => Math.max(Math.abs(p.p[1]), Math.abs(p.p[2])) >= 1.75 || Math.abs(p.p[0]) >= 1.8;
  if (ext(a) !== ext(b) && d > 1.9 + loose) return false;
  return d <= 2.9 + loose;
}

export function lowerOf(pc: PCountry) { return pc.ch.find((c) => c.k === 'lo') ?? null; }
export function seatsOf(pc: PCountry, ids: string[], k: 'lo' | 'up' = 'lo'): number {
  const ch = pc.ch.find((c) => c.k === k);
  return ch ? ids.reduce((a, id) => a + (ch.seats[id] ?? 0), 0) : 0;
}

/** 連立の組み合わせを探す（第一党を中心に、上位8党から最大4党） */
export function formGov(pc: PCountry, P: Record<string, Party>, r: Rng, day: number, initial = false, formateur?: string): Formed | null {
  const lo = lowerOf(pc);
  if (!lo) return null;
  const alive = Object.keys(lo.seats).filter((id) => P[id]?.alive && lo.seats[id] > 0).sort((a, b) => lo.seats[b] - lo.seats[a]);
  if (!alive.length) return null;
  const maj = majorityOf(lo.n - lo.vac);
  const f = formateur && alive.includes(formateur) ? formateur : alive[0];
  const F = P[f];
  if (lo.seats[f] >= maj) return { kind: 'single', parties: [f], support: [], comp: 0 };
  const pool = alive.filter((id) => id !== f).slice(0, 8);
  const prev = new Set(pc.gov.parties);
  let best: { ids: string[]; score: number } | null = null;
  const tryCombo = (ids: string[]) => {
    const all = [f, ...ids];
    const s = all.reduce((a, id) => a + lo.seats[id], 0);
    if (s < maj) return;
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) if (!compatible(P[all[i]], P[all[j]], initial ? 0.3 : 0)) return;
    // 余分な政党がいない（最小勝利連合に近い）ほど良い
    const extra = all.some((id) => s - lo.seats[id] >= maj && id !== f) ? 0.8 : 0;
    let score = ids.reduce((a, id) => a + dist(F.p, P[id].p) * (0.5 + lo.seats[id] / lo.n), 0) + 0.55 * ids.length + extra - ids.filter((id) => prev.has(id)).length * 0.35 + r.next() * 0.35;
    if (best === null || score < best.score) best = { ids, score };
  };
  const n = pool.length;
  for (let a = 0; a < n; a++) {
    tryCombo([pool[a]]);
    for (let b = a + 1; b < n; b++) {
      tryCombo([pool[a], pool[b]]);
      for (let c = b + 1; c < n; c++) {
        tryCombo([pool[a], pool[b], pool[c]]);
        if (n <= 8) for (let d = c + 1; d < n; d++) tryCombo([pool[a], pool[b], pool[c], pool[d]]);
      }
    }
  }
  const B = best as { ids: string[]; score: number } | null;
  if (B) {
    const all = [f, ...B.ids];
    const two = alive.slice(0, 2);
    const grand = B.ids.length === 1 && two.includes(B.ids[0]) && f === two[0] && dist(F.p, P[B.ids[0]].p) > 1.0;
    return { kind: grand ? 'grand' : 'coal', parties: all, support: [], comp: Math.round((1 - lo.seats[f] / all.reduce((s, id) => s + lo.seats[id], 0)) * 100) / 100 };
  }
  // 大連立（第一党と第二党）
  if (alive.length >= 2 && f === alive[0]) {
    const s2 = alive[1];
    if (lo.seats[f] + lo.seats[s2] >= maj && compatible(F, P[s2], 0.6)) return { kind: 'grand', parties: [f, s2], support: [], comp: 0.45 };
  }
  // 少数与党：第一党（と近い政党）が議席の4割以上なら、閣外協力を得て発足
  const near = pool.filter((id) => compatible(F, P[id])).sort((a, b) => dist(F.p, P[a].p) - dist(F.p, P[b].p));
  const cab = [f, ...near.slice(0, 1)];
  const cs = cab.reduce((a, id) => a + lo.seats[id], 0);
  const sup = near.slice(1, 3);
  if (cs >= lo.n * 0.36 || initial) return { kind: 'minority', parties: cs >= lo.n * 0.36 ? cab : [f], support: sup, comp: 0.2 };
  void day;
  return null;
}
