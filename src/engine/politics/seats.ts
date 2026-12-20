// 選挙制度ごとの議席配分（v30）
// ・比例代表：ドント式（足切り付き）・サンラグ式。単記移譲式と中選挙区は、比例に近い結果になるようサンラグ式で近似する。
// ・小選挙区：選挙区ごとに得票を作って最多得票の候補が当選する。政党ごとの地盤（選挙区による強弱）は政党 id から決まる固定の値で、
//   選挙ごとのぶれは乱数で加える。地域政党（geo が大きい）は一部の選挙区に支持が集中する。
// ・2回投票制・優先順位付き投票：過半数の候補がいなければ上位2人の決選。ほかの候補の票は政策の近い方に流れる。
// ・併用制：比例の得票で全体の議席を決め、小選挙区の当選が上回る分はそのまま（定数は変えない。ほかの政党から差し引く）。
// ・並立制：小選挙区と比例を別々に配分して合計する。
import { dist, hash01 } from './dims';

export interface Cand { id: string; v: number; geo: number; p: readonly number[] }
export type Rand = () => number;

/** 比例代表（ドント式・足切り） */
export function dhondt(c: { id: string; v: number }[], n: number, thr = 0): Record<string, number> {
  const ok = c.filter((x) => x.v >= thr && x.v > 0);
  const out: Record<string, number> = {};
  for (const x of ok) out[x.id] = 0;
  if (!ok.length || n <= 0) return out;
  for (let k = 0; k < n; k++) {
    let best = ok[0], bq = -1;
    for (const x of ok) { const q = x.v / (out[x.id] + 1); if (q > bq) { bq = q; best = x; } }
    out[best.id]++;
  }
  return out;
}
/** 比例代表（サンラグ式・足切り） */
export function sainte(c: { id: string; v: number }[], n: number, thr = 0): Record<string, number> {
  const ok = c.filter((x) => x.v >= thr && x.v > 0);
  const out: Record<string, number> = {};
  for (const x of ok) out[x.id] = 0;
  if (!ok.length || n <= 0) return out;
  for (let k = 0; k < n; k++) {
    let best = ok[0], bq = -1;
    for (const x of ok) { const q = x.v / (2 * out[x.id] + 1); if (q > bq) { bq = q; best = x; } }
    out[best.id]++;
  }
  return out;
}

/** 小選挙区（nD 区・1区 m 人）。runoff は決選投票・優先順位付き投票 */
export function districts(c: Cand[], nD: number, m: number, rnd: Rand, runoff: boolean): Record<string, number> {
  const out: Record<string, number> = {};
  for (const x of c) out[x.id] = 0;
  if (!c.length) return out;
  const tot = c.reduce((a, x) => a + x.v, 0) || 1;
  const sh = c.map((x) => x.v / tot);
  for (let j = 0; j < nD; j++) {
    const loc: number[] = [];
    let s = 0;
    for (let i = 0; i < c.length; i++) {
      const x = c[i];
      // 地盤：政党と選挙区の組み合わせで決まる固定の強弱（選挙ごとに少しぶれる）
      let v = sh[i] * Math.exp(0.42 * hash01(x.id, j * 7 + 1) + 0.12 * (rnd() * 2 - 1));
      if (x.geo > 0.05) {
        // 地域政党：全国の得票を一部の選挙区に集める
        const f = Math.max(0.04, Math.min(1, (1 - x.geo) + sh[i] * 2));
        v = (hash01(x.id, j * 7 + 3) + 1) / 2 < f ? v / f : v * 0.08;
      }
      loc.push(v); s += v;
    }
    for (let i = 0; i < loc.length; i++) loc[i] /= s || 1;
    const ord = loc.map((v, i) => i).sort((a, b) => loc[b] - loc[a]);
    let win = ord[0];
    if (runoff && loc[ord[0]] < 0.5 && ord.length > 1) {
      // 決選投票：ほかの候補の票を、政策の近い方へ配る
      const a = ord[0], b = ord[1];
      let va = loc[a], vb = loc[b];
      for (const i of ord.slice(2)) {
        const da = dist(c[i].p, c[a].p), db = dist(c[i].p, c[b].p);
        const wa = 1 / (0.3 + da), wb = 1 / (0.3 + db);
        const turn = 0.75;
        va += loc[i] * turn * wa / (wa + wb); vb += loc[i] * turn * wb / (wa + wb);
      }
      win = va >= vb ? a : b;
    }
    out[c[win].id] += m;
  }
  return out;
}

/** 合計を n にそろえる（端数の調整。議席が増えたり減ったりしないように） */
export function fit(seats: Record<string, number>, n: number, order: string[]): Record<string, number> {
  let s = Object.values(seats).reduce((a, x) => a + x, 0);
  const ids = order.filter((id) => id in seats);
  let k = 0;
  while (s > n && ids.length) { const id = ids[ids.length - 1 - (k++ % ids.length)]; if (seats[id] > 0) { seats[id]--; s--; } if (k > 100000) break; }
  k = 0;
  while (s < n && ids.length) { const id = ids[k++ % ids.length]; seats[id]++; s++; }
  return seats;
}

export interface AllocOpt { thr: number; fpShare: number }
/** 制度ごとの足切り（%）と並立制の小選挙区の割合（国別。ない国は既定値） */
export const THR: Record<string, number> = { DE: 5, PL: 5, CZ: 5, SK: 5, TR: 7, IL: 3.25, SE: 4, NO: 4, AT: 4, NL: 0.67, DK: 2, ES: 3, IT: 3, GR: 3, RU: 5, HU: 5, KR: 3, TW: 5, ID: 4, NZ: 5, JP: 2, TH: 1, MX: 3, BR: 1.5, PT: 1, FI: 2, BE: 5, IE: 2 };
export const FP_SHARE: Record<string, number> = { JP: 289 / 465, KR: 254 / 300, TW: 79 / 113, TH: 400 / 500, MX: 300 / 500, RU: 225 / 450, IT: 147 / 400, HU: 106 / 199, LT: 71 / 141, MN: 78 / 126, NP: 165 / 275, KZ: 69 / 98, UZ: 75 / 150, PH: 254 / 317, SN: 112 / 165, EG: 0.5, ZW: 210 / 280, AD: 0.5, TJ: 41 / 63, JO: 97 / 138, MR: 0.5, SC: 26 / 35, PS: 0.5 };

/**
 * 得票率（%）から議席を配分する。sys は data_inst の選挙制度。
 * 戻り値の合計は必ず n（独立系の議席 ind は別に返す）。
 */
export function allocate(iso: string, sys: string, c: Cand[], n: number, rnd: Rand, indShare = 0): { seats: Record<string, number>; ind: number } {
  const order = [...c].sort((a, b) => b.v - a.v).map((x) => x.id);
  const thr = THR[iso] ?? 3;
  // 小選挙区の制度では無所属が当選することがある
  const fpLike = sys === 'fp' || sys === 'tr' || sys === 'av' || sys === 'bv';
  const ind = fpLike ? Math.max(0, Math.min(Math.round(n * 0.3), Math.round(n * indShare * (0.6 + rnd() * 0.8)))) : 0;
  const m = n - ind;
  let seats: Record<string, number>;
  switch (sys) {
    case 'pr': seats = dhondt(c, m, thr); break;
    case 'stv': case 'sn': seats = sainte(c, m, Math.min(thr, 4)); break;
    case 'fp': seats = districts(c, m, 1, rnd, false); break;
    case 'tr': case 'av': seats = districts(c, m, 1, rnd, true); break;
    case 'bv': { const mag = m >= 40 ? 4 : 1; const nD = Math.floor(m / mag); seats = districts(c, nD, mag, rnd, false); break; }
    case 'mp': {
      const nf = Math.round(m * (FP_SHARE[iso] ?? 0.6));
      const a = districts(c, nf, 1, rnd, false), b = dhondt(c, m - nf, thr);
      seats = {};
      for (const x of c) seats[x.id] = (a[x.id] ?? 0) + (b[x.id] ?? 0);
      break;
    }
    case 'mm': {
      const nf = Math.round(m / 2);
      const dist0 = districts(c, nf, 1, rnd, false);
      // 足切り未満でも小選挙区で3議席以上なら比例の配分を受ける（ドイツ型の例外を単純化）
      const elig = c.filter((x) => x.v >= thr || (dist0[x.id] ?? 0) >= 3);
      const pr = sainte(elig, m, 0);
      seats = {};
      // ドイツ（2023年の改正）：第2票の配分を超えた小選挙区の当選は議席にならない（第2票の裏付け）。超過議席を作らない
      if (iso === 'DE') for (const x of c) seats[x.id] = pr[x.id] ?? 0;
      else for (const x of c) seats[x.id] = Math.max(pr[x.id] ?? 0, dist0[x.id] ?? 0);
      break;
    }
    default: seats = dhondt(c, m, thr);
  }
  for (const k of Object.keys(seats)) if (!seats[k]) delete seats[k];
  if (!Object.keys(seats).length && c.length) seats[order[0]] = 0;
  fit(seats, m, order);
  for (const k of Object.keys(seats)) if (!seats[k]) delete seats[k];
  return { seats, ind };
}

/** 過半数（定数の半分を超える最小の数） */
export const majorityOf = (n: number) => Math.floor(n / 2) + 1;
