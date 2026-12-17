// 軍事力・武力紛争の読み取り（画面・アドバイザー用。状態を変えない。内部の乱数・予定の終わりの日は返さない）
import type { ArmSt, GeoState, IntlEv, DomEv } from '../types';
import { totals, CAS_KEYS } from '../armed';
import { CELL_NAME, METRICS, METRIC_NAME, METRIC_UNIT, MI, MIL_SOURCES, NUC_POLICY_NAME, type CellSt, type MetricId } from './data';
import { idxParts, refMap, type MilC, type MilState } from './mil';

export type SortKey = 'total' | 'spend' | 'act' | 'res' | 'mbt' | 'ftr' | 'nav' | 'nuc';
export const SORT_NAME: Record<SortKey, string> = { total: '総合', spend: '軍事費', act: '現役', res: '予備役', mbt: '戦車', ftr: '戦闘機', nav: '艦艇', nuc: '核弾頭' };
const SORT_M: Partial<Record<SortKey, MetricId>> = { act: 'act', res: 'res', mbt: 'mbt', ftr: 'ftr', nav: 'nav', nuc: 'nucM' };

/** 表示のタグ：— 不明／0 実数の0／約 資料側の推計／シミュレーション ゲーム内の年次値 */
export function tagOf(st: CellSt, v: number | null): string {
  if (v === null) return st === 'n' ? '対象外' : '—';
  if (st === 'g') return 'シミュレーション';
  if (st === 'e') return '約';
  if (st === 'm') return 'モデル初期値';
  if (st === 'z') return '組織なし';
  return '';
}

export interface MilRow { iso: string; name: string; rank: number | null; v: number | null; prev: number | null; diff: number | null; hist: number[]; tag: string; st: CellSt; sub?: string }

/** ランキング：順位は比較できる国だけ（欠測は0にも満点にもしない。比較できない国は順位を保留して後ろに参考表示） */
export function milRanking(ms: MilState, key: SortKey, names: (iso: string) => string): MilRow[] {
  const rows: MilRow[] = [];
  for (const [iso, c] of Object.entries(ms.c)) {
    const ref = refMap().get(iso);
    if (ref?.grp === 'R') continue; // 中国側と二重に数えない
    let v: number | null, prev: number | null, hist: number[], st: CellSt, sub: string | undefined;
    if (key === 'total') {
      v = c.ix ? c.ix[1] : null; prev = null; hist = []; st = 'g';
      sub = c.ix ? `基礎 ${c.ix[0].toFixed(1)}` : '共通の項目が欠けるため順位を保留';
    } else if (key === 'spend') {
      v = c.sp.s === 'u' || c.sp.s === 'n' ? null : c.hs[c.hs.length - 1] ?? null; prev = c.hs.length > 1 ? c.hs[c.hs.length - 2] : null; hist = c.hs; st = c.sp.s;
      sub = v === null ? undefined : `GDP比 ${(c.sp.r + c.sp.w).toFixed(1)}%`;
    } else {
      const m = SORT_M[key]!;
      const i = MI[m];
      v = c.v[i]; st = c.st[i];
      const h = c.h[i];
      prev = h.length > 1 && h[h.length - 2] >= 0 ? h[h.length - 2] : null;
      hist = h.filter((x) => x >= 0);
      if (key === 'mbt' && !ref?.mbtCmp) sub = '資料間で差異あり（参考表示）';
      if (key === 'nav') sub = '資料の広義の総数（補助艦等を含む。戦闘艦数ではない）';
      if (key === 'nuc' && v !== null && v > 0) { const r = c.v[MI.nucR]; sub = `総在庫 ${r === null ? '—' : (v + r).toLocaleString('ja-JP')}発`; }
    }
    rows.push({ iso, name: names(iso), rank: null, v, prev, diff: v !== null && prev !== null ? Math.round((v - prev) * 100) / 100 : null, hist, tag: tagOf(st, v), st, sub });
  }
  const comparable = (r: MilRow) => r.v !== null && !(key === 'mbt' && !refMap().get(r.iso)?.mbtCmp) && !(key === 'nuc' && r.v === 0);
  const a = rows.filter(comparable).sort((x, y) => (y.v as number) - (x.v as number));
  a.forEach((r, i) => { r.rank = i + 1; });
  const b = rows.filter((r) => !comparable(r)).sort((x, y) => (y.v ?? -1) - (x.v ?? -1) || x.name.localeCompare(y.name));
  return [...a, ...b];
}

/** 増減の理由（前年の内訳から作る。保存しない） */
export function milWhy(c: MilC): string[] {
  const out: string[] = [];
  const f = (x: number) => Math.round(x).toLocaleString('ja-JP');
  const sg = (x: number) => (x > 0 ? `+${f(x)}` : x < 0 ? `−${f(-x)}` : '±0');
  const a = c.yb[MI.act];
  if (a) out.push(`現役は採用${f(a[1])}人${a[2] ? `・予備役から動員${f(a[2])}人` : ''}、退職${f(a[3])}人・予備役へ移行${f(a[4])}人${a[5] ? `・死亡等の除籍${f(a[5])}人` : ''}で前年比${sg(a[6] - a[0])}人`);
  for (const m of ['mbt', 'tankG', 'ftr', 'nav'] as MetricId[]) {
    const y = c.yb[MI[m]];
    if (!y) continue;
    const u = METRIC_UNIT[m];
    const parts = [y[1] ? `${f(y[1])}${u}就役・納入` : '', y[2] ? `保管から${f(y[2])}${u}復帰` : '', y[3] + y[4] ? `${f(y[3] + y[4])}${u}退役（うち保管へ${f(y[4])}）` : '', y[5] ? `除籍損失${f(y[5])}${u}` : ''].filter(Boolean);
    out.push(`${METRIC_NAME[m]}は${parts.length ? parts.join('、') + 'で' : ''}前年比${sg(y[6] - y[0])}${u}。発注残（${f(c.ob.filter((o) => o[0] === MI[m]).reduce((s, o) => s + o[1], 0))}${u}）は保有数に含みません`);
  }
  const n = c.yb[MI.nucM];
  if (n && c.np) out.push(`核弾頭（推計）は政策「${NUC_POLICY_NAME[c.np]}」：${n[1] ? `${f(n[1])}発増加、` : ''}${n[3] ? `${f(n[3])}発を退役（総在庫は減らない）、` : ''}${c.yb[MI.nucR]?.[3] ? `${f(c.yb[MI.nucR]![3])}発を解体、` : ''}軍用備蓄 前年比${sg(n[6] - n[0])}発`);
  if (!out.length) out.push('前年比±0（資料が不明の項目は、年次の値も不明のままです）');
  return out;
}

/** 国別の画面 */
export function milCountry(ms: MilState, iso: string) {
  const c = ms.c[iso];
  if (!c) return null;
  const ref = refMap().get(iso)!;
  const rows = METRICS.map((m) => {
    const i = MI[m];
    const h = c.h[i];
    return {
      m, name: METRIC_NAME[m], unit: METRIC_UNIT[m], i0: c.i0[i], prev: h.length > 1 && h[h.length - 2] >= 0 ? h[h.length - 2] : null, v: c.v[i], st: c.st[i], st0: ref.st[i],
      tag: tagOf(c.st[i], c.v[i]), stName: CELL_NAME[c.st[i]], st0Name: CELL_NAME[ref.st[i]], hist: h.filter((x) => x >= 0), yb: c.yb[i],
      src: ref.src[i].split('+').map((s) => MIL_SOURCES[s]).filter(Boolean), yr: ref.yr[i], ob: c.ob.filter((o) => o[0] === i).reduce((s, o) => s + o[1], 0), sto: c.sto[i],
    };
  });
  const nucTot = c.v[MI.nucM] !== null && c.v[MI.nucR] !== null ? (c.v[MI.nucM] as number) + (c.v[MI.nucR] as number) : null;
  return { c, ref, rows, why: milWhy(c), parts: idxParts(ms, iso, c), nucTot, spendSrc: c.sp.s === 'g' && c.hs.length <= 1 ? MIL_SOURCES.GAME : MIL_SOURCES.SIPRI_MILEX };
}

// ============================================================ 武力紛争 ============================================================
export function armOf(g: GeoState | undefined, id: number): ArmSt | undefined { return g?.arm?.[id]; }

/** 状態のラベル（一覧用） */
export function armLabels(ar: ArmSt | undefined, e: IntlEv | DomEv | undefined): string[] {
  if (!ar) return [];
  const L: string[] = [];
  if (ar.a1 !== null) L.push('武力衝突は終了');
  else if (e?.ph === 'frozen') L.push('凍結');
  else if (ar.cs) L.push(ar.cs === 1 ? '暫定停戦' : ar.cs === 2 ? '停戦（履行確認）' : '安定停戦');
  if (ar.mr) L.push('泥沼化'); else if (ar.lg) L.push('長期化');
  if (ar.sm && !ar.mr) L.push('膠着');
  if (ar.re) L.push(`再燃${ar.re}回`);
  if (ar.late) L.push('移行日以降の推計');
  return L;
}

/** 「前月からどう変化したか」（20日前の要約と比べる。実際の値から作る） */
export function armMonthText(ar: ArmSt, tk: number, day: number): string[] {
  const out: string[] = [];
  const mo = ar.mo;
  const prev = [...mo].reverse().find((x) => x[0] <= day - 20);
  const t = totals(ar);
  if (prev) {
    const dd = Math.round(t.dead) - prev[1];
    const disp = Math.round(t.idp + t.ref) - prev[2];
    const dtk = Math.round((tk - prev[4]) * 10) / 10;
    out.push(`直接死者（推計）は前月から${fmtPeople(dd)}増加`);
    out.push(`避難中の人数は前月より${disp >= 0 ? `${fmtPeople(disp)}増加` : `${fmtPeople(-disp)}減少`}`);
    out.push(dtk > 0.5 ? `交渉は${dtk}ポイント前進` : dtk < -0.5 ? `交渉は${-dtk}ポイント後退` : '交渉はほぼ動いていない');
  } else out.push('集計を始めてから20日未満のため、前月との比較はまだありません');
  const recent = ar.ms.filter((x) => x[0] > day - 20).map((x) => x[1]);
  if (recent.length) out.push(`この20日間の節目：${recent.join('・')}`);
  return out;
}

/** 「なぜ終わらないか」 */
export function armWhyText(ar: ArmSt): string[] {
  if (ar.a1 !== null) return [];
  if (ar.why.length) return ar.why;
  return ar.cs ? ['停戦の履行の確認が続いている'] : ['交渉が始まる条件（双方の和平意欲・信頼）がまだ整っていない'];
}

export function fmtPeople(x: number): string {
  const a = Math.abs(x);
  if (a >= 1e6) return `約${(x / 1e6).toFixed(a >= 1e7 ? 0 : 1)}百万人`;
  if (a >= 1e4) return `約${Math.round(x / 1e3) / 10}万人`;
  if (a >= 1000) return `約${Math.round(x / 100) * 100}人`;
  if (a >= 100) return `約${Math.round(x / 10) * 10}人`;
  return `${Math.round(x)}人`;
}

/** 人的被害の行（国ごと・陣営ごと・全体）：現在値・前回の更新からの増減・直近20日・累計・集計開始日・最終更新日 */
export function casTable(ar: ArmSt, isos: string[]) {
  const cur = Array(CAS_KEYS.length).fill(0), pv = Array(CAS_KEYS.length).fill(0), w20 = Array(CAS_KEYS.length).fill(0);
  let d0 = Infinity, du = 0;
  for (const iso of isos) {
    const c = ar.cas[iso];
    if (!c) continue;
    c.v.forEach((x, i) => { cur[i] += x; pv[i] += c.pv[i] ?? 0; });
    for (const w of c.w) w.forEach((x, i) => { w20[i] += x; });
    d0 = Math.min(d0, c.d0); du = Math.max(du, c.du);
  }
  return { cur, last: cur.map((x, i) => x - pv[i]), w20, d0: Number.isFinite(d0) ? d0 : null, du: du || null };
}

/** 経済損失（国ごと・陣営・全体）。比率は当事国の基準年GDP合計で割る（最大の国の比率・単純平均にしない） */
export function lossTable(ar: ArmSt, isos: string[]) {
  const t = totals(ar, isos);
  return { ...t, out: t.ow + t.op, pct: t.gdp > 0 ? (t.ow + t.op) / t.gdp * 100 : null };
}

/** 世界全体の武力紛争の集計（台帳がある紛争と、台帳を整理した後の年表の要約を二重に数えない） */
export function worldArmTotals(g: GeoState | undefined) {
  let dead = 0, disp = 0, out = 0, n = 0;
  const live = new Set<number>();
  for (const ar of Object.values(g?.arm ?? {})) { const t = totals(ar); dead += t.dead; disp += t.idp + t.ref; out += t.ow + t.op; live.add(ar.id); if (ar.a1 === null) n++; }
  for (const h of g?.hist ?? []) if (h.sum && !live.has(h.id)) { for (const r of h.sum.rows) { dead += r[1] as number; out += r[10] as number; } }
  return { dead, disp, out, active: n };
}
export { CELL_NAME, MIL_SOURCES };
