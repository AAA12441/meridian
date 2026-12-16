// 資産家ランキング（純資産の順）。プレイヤーの純資産は Game.totalAssets()（ゲーム全体と同じ計算）。
// 破産の手続き中・引退した人は順位に入れない（引退・破産者の一覧に出す）
import type { RCore } from './core';
import type { Rival } from './types';

export interface RankRow { id: string; nm: string; nw: number; rank: number; prank: number; dom: boolean; me?: boolean; r?: Rival }

export const inRanking = (r: Rival) => r.st === 'active' || r.st === 'employee';

/** 順位を付ける（毎日）。r.rank とプレイヤーの順位を更新し、並べた行を返す */
export function rankAll(core: RCore, meNw: number): RankRow[] {
  const st = core.st;
  const rows: RankRow[] = st.list.filter(inRanking).map((r) => ({ id: r.id, nm: r.nm, nw: r.nw, rank: 0, prank: r.prank, dom: r.nat === 'JP', r }));
  rows.push({ id: 'me', nm: 'あなた', nw: meNw, rank: 0, prank: st.me.prank, dom: true, me: true });
  rows.sort((a, b) => b.nw - a.nw || (a.me ? -1 : b.me ? 1 : 0));
  rows.forEach((x, i) => { x.rank = i + 1; if (x.r) x.r.rank = i + 1; });
  const me = rows.find((x) => x.me)!;
  st.me.rank = me.rank; st.me.n = rows.length;
  return rows;
}

/** 国内だけ・海外だけの順位 */
export function domRank(rows: RankRow[], id: string): number {
  const d = rows.filter((x) => x.dom);
  return d.findIndex((x) => x.id === id) + 1;
}

/** 自分の前後 n 人 */
export function around(rows: RankRow[], n = 3): RankRow[] {
  const i = rows.findIndex((x) => x.me);
  return rows.slice(Math.max(0, i - n), i + n + 1);
}

/** 次に抜ける相手と、その差額 */
export function nextTarget(rows: RankRow[]): { row: RankRow; gap: number } | null {
  const i = rows.findIndex((x) => x.me);
  if (i <= 0) return null;
  const row = rows[i - 1];
  return { row, gap: Math.max(1, row.nw - rows[i].nw + 1) };
}
