// agenda の状態をセーブ用に小さくする（公約・施策は配列の形）。読み込み時に元に戻す（値は同じ。続きの結果が変わらない）
import type { AgState, Measure, Pledge } from './types';

const PL_K = ['id', 'iso', 'party', 'e', 'el', 'pk', 'prio', 'top', 'red', 'cur', 'val', 'start', 'dur', 'cost', 'fund', 'cred', 'src', 'vers', 'd'] as const;
const MS_K = ['id', 'iso', 'pk', 'src', 'pl', 'deal', 'tg', 'part', 'party', 'val', 'dur', 'd0', 'from', 'law', 'de', 'du', 'st', 'done', 'cost', 'fund', 'got', 'prio', 'dec', 'ctr', 'cb', 'ev', 'key'] as const;

const toArr = (o: Record<string, unknown>, ks: readonly string[]) => { const a = ks.map((k) => (o[k] === undefined ? null : o[k])); while (a.length && a[a.length - 1] === null) a.pop(); return a; };
const fromArr = (a: unknown[], ks: readonly string[]) => { const o: Record<string, unknown> = {}; ks.forEach((k, i) => { if (a[i] !== null && a[i] !== undefined) o[k] = a[i]; }); return o; };

export function packAg(ag: AgState): unknown {
  return {
    ...ag, pk: 1,
    pl: ag.pl.map((x) => toArr(x as unknown as Record<string, unknown>, PL_K)),
    c: Object.fromEntries(Object.entries(ag.c).map(([iso, c]) => [iso, { ...c, ex: Object.fromEntries(Object.entries(c.ex).map(([k, x]) => [k.startsWith(iso + ':') ? k.slice(iso.length + 1) : '!' + k, x])) }])),
    ms: ag.ms.map((m) => { const o = { ...m } as Record<string, unknown>; if (o.key === `${m.iso}:m${m.id}`) delete o.key; return toArr(o, MS_K); }),
  };
}
export function unpackAg(d: any): void {
  if (!d || d.pk !== 1) return;
  delete d.pk;
  for (const [iso, c] of Object.entries(d.c ?? {}) as [string, any][]) c.ex = Object.fromEntries(Object.entries(c.ex ?? {}).map(([k, x]) => [k.startsWith('!') ? k.slice(1) : `${iso}:${k}`, x]));
  d.pl = (d.pl ?? []).map((a: unknown[]) => { const o = fromArr(a, PL_K) as unknown as Pledge; o.vers ??= []; return o; });
  d.ms = (d.ms ?? []).map((a: unknown[]) => { const o = fromArr(a, MS_K) as unknown as Measure; o.key ??= `${o.iso}:m${o.id}`; o.ev ??= []; o.party ??= []; return o; });
}
