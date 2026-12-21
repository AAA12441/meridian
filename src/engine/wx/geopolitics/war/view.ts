// 戦争の画面用の読み取り（v42）：何が変わったか・参加国の一覧・講和条約・領土台帳。乱数なし・状態を変えない。
// 内部の乱数・予定・確率は返さない。出来事はすべてゲーム内の架空のもの。
import { WORLD_MAP } from '../../world/registry';
import { regionById, regionLabel, regionsOf } from './geo';
import { arrived, allocOf } from './force';
import { AIM_NAME, MOTIVE_NAME, ROLE_NAME } from './sim';
import type { PartRow, RegSt, Treaty, WarInfo, WarState } from './types';

const nm = (iso: string) => WORLD_MAP[iso]?.name ?? iso;
const roleText = (r: string) => r.split(',').filter(Boolean).map((x) => ROLE_NAME[x as keyof typeof ROLE_NAME] ?? x).join('・') || '離脱';

export interface WarChange { d: number; t: string; k: 'join' | 'leave' | 'role' | 'occ' | 'ret' | 'cede' }

/** 直近の変化（参加・撤退・役割の変更・占領・奪還）。新しい順 */
export function warChanges(ws: WarState | undefined, w: WarInfo, day: number, span = 30): WarChange[] {
  if (!ws) return [];
  const out: WarChange[] = [];
  for (const [iso, p] of Object.entries(w.p)) {
    if (p.m) continue;
    let prev = '';
    for (const [d, r, why] of p.h) {
      if (d >= day - span) {
        const k: WarChange['k'] = !r ? 'leave' : !prev ? 'join' : 'role';
        out.push({ d, k, t: k === 'leave' ? `${nm(iso)}が撤退（${why}）` : k === 'join' ? `${nm(iso)}が参加：${why.startsWith(roleText(r)) ? why : `${roleText(r)}（${why}）`}` : `${nm(iso)}の役割が変更：${why.startsWith(roleText(r)) ? why : `${roleText(r)}（${why}）`}` });
      }
      prev = r;
    }
  }
  for (const [id, x] of Object.entries(ws.r)) {
    for (const [d, kind, from, to, ref] of x.h) {
      if (d < day - span) continue;
      if (ref !== `E${w.id}` && ref !== `T${w.id}`) continue;
      const k: WarChange['k'] = kind === '割譲' ? 'cede' : kind === '占領' ? 'occ' : 'ret';
      out.push({ d, k, t: k === 'cede' ? `${regionLabel(id)}：${nm(from)}から${nm(to)}へ割譲（条約）` : k === 'ret' ? `${regionLabel(id)}：${nm(to)}が支配を回復` : `${regionLabel(id)}：${nm(to)}が占領（帰属は${nm(x.o)}のまま）` });
    }
  }
  return out.sort((a, b) => b.d - a.d);
}

export interface PartView { iso: string; side: 'a' | 'b' | '-'; main: boolean; direct: boolean; roles: string; why: string; d0: number; d1: number | null; arr: number; arrDays: number; al: number; km: number; ec: number; aid: boolean }
/** 参加国の一覧（主当事国・直接参戦・支援の順） */
export function partsOf(ws: WarState, w: WarInfo, day: number): PartView[] {
  const rows = Object.entries(w.p).map(([iso, p]: [string, PartRow]) => ({
    iso, side: p.s, main: !!p.m, direct: p.d1 === null && (!!p.m || p.r.includes('lim') || p.r.includes('full')),
    roles: p.m ? (iso === w.la || iso === w.lb ? '主当事国' : '当事国') : p.d1 !== null ? '離脱' : p.r.map((x) => ROLE_NAME[x]).join('・'),
    why: p.why, d0: p.d0, d1: p.d1, arr: arrived(p, day), arrDays: p.arr, al: p.d1 === null ? allocOf(ws, iso, w.id) : 0, km: p.km, ec: p.ec, aid: p.ax.length > 0,
  }));
  const rank = (r: PartView) => (r.main ? 0 : r.direct ? 1 : r.d1 === null ? 2 : 3);
  return rows.sort((a, b) => rank(a) - rank(b) || a.d0 - b.d0 || (a.iso < b.iso ? -1 : 1));
}

/** 目的の要約 */
export function aimsOf(w: WarInfo): { mot: string; why: string; a: string; b: string; tg: string[]; end: string; late: boolean } {
  return { mot: MOTIVE_NAME[w.mot], why: w.why, a: AIM_NAME[w.aa], b: AIM_NAME[w.ab], tg: w.tg.map(regionLabel), end: w.end, late: !!w.late };
}

export const treatyOf = (ws: WarState | undefined, ev: number): Treaty | undefined => ws?.tr.find((t) => t.ev === ev);

/** 地域の台帳の1行 */
export interface TerrRow { id: string; label: string; iso: string; o: string; c: string; st: string; dm: number; since: number; last: string }
const ST = (x: RegSt) => (x.c !== x.o ? '占領中' : x.ds === 2 ? '凍結（帰属未確定）' : x.ds === 3 ? '期限付き管理' : x.au ? '自治' : x.dz ? '非武装化' : x.o !== '' ? '変更あり' : '—');
/** 領土台帳（変化した地域だけ。iso を渡すとその国に関わるものだけ） */
export function terrLedger(ws: WarState | undefined, iso?: string): TerrRow[] {
  if (!ws) return [];
  const out: TerrRow[] = [];
  for (const [id, x] of Object.entries(ws.r)) {
    const d = regionById(id);
    if (!d) continue;
    if (iso && d.iso !== iso && x.o !== iso && x.c !== iso) continue;
    const st = x.o !== d.iso && x.c === x.o ? (x.ds === 2 ? '凍結（帰属未確定）' : `割譲（元は${nm(d.iso)}）`) : ST(x);
    const h = x.h[x.h.length - 1];
    out.push({ id, label: regionLabel(id), iso: d.iso, o: x.o, c: x.c, st, dm: x.dm, since: x.cd, last: h ? `${h[1]}：${nm(h[2])}→${nm(h[3])}` : '' });
  }
  return out.sort((a, b) => b.since - a.since || (a.id < b.id ? -1 : 1));
}

/** 差分図の地域の印：その国の仮想区画ごとの状態 */
export function regionMarks(ws: WarState | undefined, isos: string[]): { id: string; iso: string; ang: number; cap: boolean; o: string; c: string; kind: 'none' | 'occ' | 'ceded' | 'frozen' }[] {
  const out: ReturnType<typeof regionMarks> = [];
  for (const iso of isos) for (const d of regionsOf(iso)) {
    const x = ws?.r[d.id];
    const o = x?.o ?? iso, c = x?.c ?? iso;
    const kind = !x ? 'none' : x.ds === 2 ? 'frozen' : c !== o ? 'occ' : o !== iso ? 'ceded' : 'none';
    out.push({ id: d.id, iso, ang: d.ang, cap: d.cap, o, c, kind });
  }
  return out;
}

/** 講和の前後の表の行 */
export const TREATY_COLS = ['人口', '生産能力', '税源', '地域数', '復興負担'] as const;
