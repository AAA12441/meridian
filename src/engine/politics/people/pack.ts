// 政治家の状態をセーブ用に小さくする（人物を配列にする）。読み込み時に元に戻す
import type { PeopleState, Person } from './types';

// 並びは「誰でも持つ項目」→「現役の人だけの項目」。末尾の空欄は省くので、昔に引退した人は短くなる
const KEYS = ['c', 's', 'st', 'b', 'x', 'p', 'r', 'rs', 'ns', 'n', 'k', 'car', 'tech', 't', 'xp', 'u', 'q', 'f', 'v', 'sh'] as const;
/** 0 と空欄を同じに扱う数（読み込み時に 0 に戻す） */
const ZERO = new Set(['t', 'xp', 'u', 'q', 'f']);

export function packPeople(pp: PeopleState): unknown {
  const p: Record<number, unknown[]> = {};
  // 理由などの文は何度も出てくるので、一覧（wd）の番号にする
  const wd: string[] = [], wi = new Map<string, number>();
  const code = (t: string) => { let n = wi.get(t); if (n === undefined) { n = wd.length; wd.push(t); wi.set(t, n); } return n; };
  for (const [id, x] of Object.entries(pp.p)) {
    // 政策方針は小数1桁なので10倍の整数で持つ
    // 経歴の行は末尾の空欄を省く。支持率の推移は最初の日と月ごとの値の差だけにする
    const a: unknown[] = KEYS.map((k) => (k === 'v' && x.v ? x.v.map((y) => Math.round(y * 10))
      : k === 'ns' ? (x.ns ? x.ns : null)
      : k === 'car' ? (x.car.length ? x.car.map((r) => (r[2] === null || r[2] === undefined ? [r[0], r[1]] : [r[0], r[1], code(r[2])])) : null)
      : k === 'rs' ? (x.rs ? code(x.rs) : null)
      : k === 'sh' ? (x.sh?.length ? packSh(x.sh) : null)
      : ZERO.has(k) ? ((x as unknown as Record<string, number>)[k] || null)
      : (x as unknown as Record<string, unknown>)[k] ?? null));
    while (a.length && a[a.length - 1] === null) a.pop();
    p[+id] = a;
  }
  const h: Record<string, unknown[]> = {};
  // 歴代の記録も配列に：[役職, 政党, 人物, 就任日, 退任日, 就任の理由, 退任の理由, 就任時の指標, 退任時の指標, 法案]
  for (const [iso, xs] of Object.entries(pp.h)) h[iso] = xs.map((x) => {
    const a: unknown[] = [x.o, x.pt ?? null, x.p, x.d0, x.d1, code(x.w0), x.w1 ? code(x.w1) : null, x.e0, x.e1, x.law.length ? x.law : null];
    while (a.length > 5 && a[a.length - 1] === null) a.pop();
    return a;
  });
  return { ...pp, pk: 1, p, h, wd };
}

export function unpackPeople(d: any): void {
  if (!d || d.pk !== 1) return;
  delete d.pk;
  const wd: string[] = d.wd ?? [];
  delete d.wd;
  for (const [iso, xs] of Object.entries<any[]>(d.h ?? {})) d.h[iso] = xs.map((a) => {
    if (!Array.isArray(a)) return a;
    const x: Record<string, unknown> = { o: a[0], ...(a[1] ? { pt: a[1] } : {}), p: a[2], d0: a[3], d1: a[4] ?? null, w0: wd[a[5]] ?? '', w1: a[6] === null || a[6] === undefined ? '' : wd[a[6]], e0: a[7] ?? null, e1: a[8] ?? null, law: a[9] ?? [] };
    return x;
  });
  const out: Record<number, Person> = {};
  for (const [id, a] of Object.entries<unknown[]>(d.p ?? {})) {
    const o: Record<string, unknown> = { i: +id };
    KEYS.forEach((k, j) => { const v = a[j]; if (v !== null && v !== undefined) o[k] = v; });
    if (Array.isArray(o.v)) o.v = (o.v as number[]).map((y) => y / 10);
    if (Array.isArray(o.car)) o.car = (o.car as unknown[][]).map((r) => (typeof r[2] === 'number' ? [r[0], r[1], wd[r[2]]] : r));
    if (typeof o.rs === 'number') o.rs = wd[o.rs];
    if (Array.isArray(o.sh) && typeof o.sh[0] === 'number') o.sh = unpackSh(o.sh as number[]);
    o.b ??= null; o.x ??= null; o.p ??= null; o.car ??= [];
    for (const k of ZERO) o[k] ??= 0;
    out[+id] = o as unknown as Person;
  }
  d.p = out;
  d.q ??= {}; delete d.tl; d.h ??= {}; d.fc ??= {}; d.pl ??= {};
}

/** [[日, 値], …] → [最初の日, 間隔, 値, 値の差, …]（間隔がそろわないときはそのまま） */
function packSh(sh: [number, number][]): unknown {
  const step = sh.length > 1 ? sh[1][0] - sh[0][0] : 20;
  if (sh.some((x, i) => i > 0 && x[0] - sh[i - 1][0] !== step)) return sh;
  return [sh[0][0], step, ...sh.map((x, i) => (i === 0 ? x[1] : x[1] - sh[i - 1][1]))];
}
function unpackSh(a: number[]): [number, number][] {
  const out: [number, number][] = [];
  let v = 0;
  for (let i = 2; i < a.length; i++) { v = i === 2 ? a[i] : v + a[i]; out.push([a[0] + (i - 2) * a[1], v]); }
  return out;
}
