// agenda の状態をセーブ用に小さくする（公約・施策は国ごとの配列の形。国名の重複を省く）。読み込み時に元に戻す（値は同じ。続きの結果が変わらない）
import type { AgState, Measure, Pledge } from './types';

const PL_K = ['id', 'party', 'e', 'pk', 'prio', 'cur', 'val', 'start', 'dur', 'cost', 'fund', 'cred', 'd', 'el', 'top', 'red', 'src', 'vers'] as const;
const MS_K = ['id', 'pk', 'src', 'party', 'val', 'dur', 'd0', 'from', 'st', 'cost', 'fund', 'prio', 'ev', 'pl', 'deal', 'law', 'de', 'du', 'done', 'got', 'tg', 'part', 'dec', 'ctr', 'cb', 'key'] as const;

const SAL_K = ['price', 'tax', 'jobs', 'housing', 'welfare', 'growth', 'energy', 'trade', 'security', 'debt', 'tech', 'env'];
const toArr = (o: Record<string, unknown>, ks: readonly string[]) => { const a = ks.map((k) => (o[k] === undefined ? null : o[k])); while (a.length && a[a.length - 1] === null) a.pop(); return a; };
const fromArr = (a: unknown[], ks: readonly string[]) => { const o: Record<string, unknown> = {}; ks.forEach((k, i) => { if (a[i] !== null && a[i] !== undefined) o[k] = a[i]; }); return o; };
// 国の接頭辞を省く（"JP-LDP" → "LDP"、"JP:lo:100" → "lo:100"）。合わないものは "!" を付けてそのまま
const cut = (iso: string, x: string, sep: string) => (x.startsWith(iso + sep) ? x.slice(iso.length + 1) : '!' + x);
const put = (iso: string, x: string, sep: string) => (x.startsWith('!') ? x.slice(1) : iso + sep + x);

function group<T extends { iso: string }>(xs: T[], f: (x: T) => unknown[]): Record<string, unknown[][]> {
  const out: Record<string, unknown[][]> = {};
  for (const x of xs) (out[x.iso] ??= []).push(f(x));
  return out;
}

export function packAg(ag: AgState): unknown {
  return {
    ...ag, pk: 2,
    pl: group(ag.pl, (x) => {
      const o = { ...x } as Record<string, unknown>;
      o.party = cut(x.iso, x.party, '-'); o.e = cut(x.iso, x.e, ':');
      if (x.src === 'gen') delete o.src;
      if (!x.vers.length) delete o.vers;
      return toArr(o, PL_K);
    }),
    c: Object.fromEntries(Object.entries(ag.c).map(([iso, c]) => [iso, {
      ...c, ex: Object.fromEntries(Object.entries(c.ex).map(([k, x]) => [cut(iso, k, ':'), x])),
      sal: SAL_K.map((k) => c.sal[k] ?? null), ...(c.sh ? { sh: Object.fromEntries(Object.entries(c.sh).map(([k, x]) => [cut(iso, k, '-'), x])) } : {}),
    }])),
    ms: group(ag.ms, (m) => {
      const o = { ...m } as Record<string, unknown>;
      if (o.key === `${m.iso}:m${m.id}`) delete o.key;
      o.party = m.party.length === 1 ? cut(m.iso, m.party[0], '-') : m.party;
      return toArr(o, MS_K);
    }),
  };
}
export function unpackAg(d: any): void {
  if (!d || d.pk !== 2) return;
  delete d.pk;
  for (const [iso, c] of Object.entries(d.c ?? {}) as [string, any][]) {
    c.ex = Object.fromEntries(Object.entries(c.ex ?? {}).map(([k, x]) => [put(iso, k, ':'), x]));
    if (Array.isArray(c.sal)) c.sal = Object.fromEntries(SAL_K.map((k, i) => [k, c.sal[i]]).filter(([, x]) => x !== null && x !== undefined));
    if (c.sh) c.sh = Object.fromEntries(Object.entries(c.sh).map(([k, x]) => [put(iso, k, '-'), x]));
  }
  const pl: Pledge[] = [];
  for (const [iso, rows] of Object.entries(d.pl ?? {}) as [string, unknown[][]][]) for (const a of rows) {
    const o = fromArr(a, PL_K) as any;
    o.iso = iso; o.party = put(iso, o.party, '-'); o.e = put(iso, o.e, ':'); o.src ??= 'gen'; o.vers ??= [];
    pl.push(o);
  }
  const ms: Measure[] = [];
  for (const [iso, rows] of Object.entries(d.ms ?? {}) as [string, unknown[][]][]) for (const a of rows) {
    const o = fromArr(a, MS_K) as any;
    o.iso = iso; o.party = typeof o.party === 'string' ? [put(iso, o.party, '-')] : o.party ?? []; o.key ??= `${iso}:m${o.id}`; o.ev ??= [];
    ms.push(o);
  }
  // 並びは id の順（作った順）に戻す
  d.pl = pl.sort((a, b) => a.id - b.id);
  d.ms = ms.sort((a, b) => a.id - b.id);
}

