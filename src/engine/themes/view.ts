// テーマの画面・検索用の読み取り（状態を変えない・乱数を使わない・未来の結果を出さない）
import type { Game } from '../game';
import { THEMES, THEME_MAP } from './registry';
import { MODE_NAME, type StageTag, type ThCase, type ThDef } from './types';
import { nameC, nameInd } from './sim';
import { lotOf, haltedOf } from './ops';

export interface CaseRow {
  k: ThCase; d: ThDef; title: string; tag: StageTag; tags: StageTag[];
  /** 対象の表示（国・企業） */
  who: string;
  held: boolean; active: boolean;
  /** 決着の段階に入っていて、影響が続いているだけ */
  settled: boolean;
  /** 次の確認までの目安（日）。結果は出さない */
  next: number | null;
}

export function caseRow(g: Game, k: ThCase): CaseRow {
  const d = THEME_MAP[k.th];
  const tagOf = (sk: string) => d.st.find((s) => s.k === sk)?.tag ?? '続報';
  const c = k.t.co ? g.company(k.t.co) : undefined, c2 = k.t.co2 ? g.company(k.t.co2) : undefined;
  const who = [c?.name ?? (k.v.coName ? String(k.v.coName) : ''), c2?.name ?? '', k.t.c ? nameC(k.t.c) : '', k.t.c2 ? nameC(k.t.c2) : '', k.t.ind ? nameInd(k.t.ind) : ''].filter(Boolean).slice(0, 3).join('・');
  const active = k.end === undefined;
  const settled = active && !(d.st.find((s) => s.k === k.st)?.nx?.length);
  return {
    k, d, title: k.h[k.h.length - 1]?.[2] ?? d.name, tag: tagOf(k.st), tags: k.h.map((h) => tagOf(h[1])), who,
    held: !!(c && g.s.holdings[c.id]?.shares) || !!(c2 && g.s.holdings[c2.id]?.shares),
    active, settled, next: active ? Math.max(1, k.until - g.day) : null,
  };
}

export function caseList(g: Game, f: { ns?: 'W' | 'S'; active?: boolean; co?: string } = {}): CaseRow[] {
  const st = g.s.th;
  if (!st) return [];
  return st.cases
    .filter((k) => (!f.ns || THEME_MAP[k.th]?.ns === f.ns) && (f.active === undefined || (k.end === undefined) === f.active) && (!f.co || k.t.co === f.co || k.t.co2 === f.co))
    .sort((a, b) => (b.h[b.h.length - 1]?.[0] ?? b.d0) - (a.h[a.h.length - 1]?.[0] ?? a.d0))
    .map((k) => caseRow(g, k));
}

/** 200テーマの一覧（発生件数つき） */
export function themeCatalog(g: Game) {
  const n = g.s.th?.count ?? {};
  return THEMES.map((d) => ({ d, n: n[d.id] ?? 0, mode: MODE_NAME[d.mode] }));
}

/** 銘柄の詳細に出す情報（主要指数・売買単位・停止・優待・自己株式） */
export function stockTh(g: Game, cid: string) {
  const c = g.company(cid);
  const st = g.s.th;
  if (!c || !st) return null;
  return {
    idx: st.idx.m.includes(c.id), idxAdd: !!st.idx.add?.includes(c.id), idxDel: !!st.idx.del?.includes(c.id),
    lot: lotOf(c), halt: haltedOf(c, g.s.tick, st.hall), tr: c.tc?.tr ?? 0, perk: c.tc?.perk, prime: !!c.tc?.prime, dual: c.tc?.dual,
    watch: c.tc?.watch, divBan: (c.tc?.divBan ?? -1) > g.day, spr: c.tc?.spr, fineTick: !!c.tc?.tick, cb: c.tc?.cb ?? 0,
    cases: caseList(g, { co: c.id }).slice(0, 8),
  };
}

/** 権利（優待券・送金待ちの配当・請求権・応募中の株） */
export function rightsOf(g: Game) {
  const st = g.s.th;
  if (!st) return { perks: [], fxdiv: [], claims: [], tender: [] as { k: ThCase; q: number; name: string }[] };
  const tender = st.cases.filter((k) => k.end === undefined && Number(k.v.tq ?? 0) > 0).map((k) => ({ k, q: Number(k.v.tq), name: (k.t.co && g.company(k.t.co)?.name) || '' }));
  return { perks: st.perks, fxdiv: st.fxdiv, claims: st.claims, tender };
}
