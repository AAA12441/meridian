// 競馬：観戦データ（100mごとの通過時刻とコース取り）の圧縮・再生・実況生成
import { cornerPoints, geoOf, COURSES, type Surf } from './data';
import type { Entry, RaceResult } from './types';

export interface Replay {
  dist: number;
  /** [エントリー][チェックポイント] 通過時刻（秒）。出走しない馬は空配列 */
  cp: number[][];
  ln: number[][];
}

const T1 = Array.from({ length: 36 }, (_, i) => i.toString(36));
const T2 = Array.from({ length: 1296 }, (_, i) => i.toString(36).padStart(2, '0'));
const B36 = (v: number, w: number) => { const n = Math.max(0, Math.min(w === 1 ? 35 : 1295, Math.round(v))); return w === 1 ? T1[n] : T2[n]; };

/** 圧縮：通過時刻は累積を1/100秒で丸めた差分（2桁36進）、コース取りは0.5頭単位（1桁） */
export function encodeReplay(cp: (number[] | null)[], ln: (number[] | null)[]): string {
  return cp.map((c, i) => {
    if (!c) return '';
    let s = '';
    let prev = 0;
    for (let k = 1; k < c.length; k++) { const cs = Math.round(c[k] * 100); s += B36(cs - prev, 2); prev = cs; }
    s += '/';
    for (const l of ln[i]!) s += B36(l * 2, 1);
    return s;
  }).join(',');
}

export function decodeReplay(str: string, dist: number): Replay {
  const K = Math.round(dist / 100);
  const cp: number[][] = [], ln: number[][] = [];
  for (const part of str.split(',')) {
    if (!part) { cp.push([]); ln.push([]); continue; }
    const [ts, ls] = part.split('/');
    const c = [0];
    let acc = 0;
    for (let k = 0; k < K; k++) { acc += parseInt(ts.slice(k * 2, k * 2 + 2), 36); c.push(acc / 100); }
    cp.push(c);
    ln.push([...ls].map((ch) => parseInt(ch, 36) / 2));
  }
  return { dist, cp, ln };
}

/** 時刻 t の位置（m）。ゴール後はゴール板の先へ流す */
export function posAt(c: number[], t: number, dist: number): number {
  if (!c.length) return -1;
  if (t <= 0) return 0;
  const K = c.length - 1;
  if (t >= c[K]) return dist + (t - c[K]) * 14;
  let lo = 0, hi = K;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= t) lo = m; else hi = m; }
  const span = c[hi] - c[lo] || 1e-6;
  return lo * 100 + (100 * (t - c[lo])) / span;
}
export function laneAt(c: number[], l: number[], t: number): number {
  if (!c.length) return 0;
  const K = c.length - 1;
  if (t >= c[K]) return l[K] ?? 0;
  let k = 0;
  while (k < K && c[k + 1] <= t) k++;
  const f = Math.max(0, Math.min(1, (t - c[k]) / ((c[k + 1] - c[k]) || 1e-6)));
  return (l[k] ?? 0) + ((l[k + 1] ?? l[k] ?? 0) - (l[k] ?? 0)) * f;
}

/** 時刻 t の順位（エントリーindexの並び）。同じ位置は確定着順で並べる（ゴール後は確定着順と一致） */
export function standings(rp: Replay, t: number, rk: number[]): number[] {
  const idx: number[] = [];
  const pos: number[] = [];
  rp.cp.forEach((c, i) => { if (c.length) { idx.push(i); } pos[i] = posAt(c, t, rp.dist); });
  return idx.sort((a, b) => {
    const fa = t >= rp.cp[a][rp.cp[a].length - 1], fb = t >= rp.cp[b][rp.cp[b].length - 1];
    if (fa && fb) return (rk[a] || 99) - (rk[b] || 99);
    if (fa !== fb) return fa ? -1 : 1;
    return pos[b] - pos[a] || (rk[a] || 99) - (rk[b] || 99);
  });
}

/** 先頭が距離 d に達した時刻 */
export function leaderTimeAt(rp: Replay, d: number): number {
  let best = Infinity;
  for (const c of rp.cp) {
    if (!c.length) continue;
    const k = Math.min(c.length - 1, Math.floor(d / 100));
    const f = d / 100 - k;
    const tt = k >= c.length - 1 ? c[c.length - 1] : c[k] + (c[k + 1] - c[k]) * f;
    if (tt < best) best = tt;
  }
  return best;
}

export interface CallLine { t: number; text: string; kind: 'start' | 'pos' | 'pace' | 'corner' | 'move' | 'final' | 'goal'; lead?: number; second?: number; horse?: number }

const lengths = (m: number) => {
  const L = m / 2.4;
  if (L < 0.3) return 'ほとんど差がありません';
  if (L < 0.8) return '半馬身';
  if (L < 1.4) return '1馬身';
  if (L < 2.5) return `${Math.round(L * 2) / 2}馬身`.replace('.5', '馬身半').replace('馬身半馬身', '馬身半');
  if (L < 10) return `${Math.round(L)}馬身`;
  return '大きく離して';
};
const sec = (t: number) => { const m = Math.floor(t / 60); const s = (Math.floor(t * 10) / 10 - m * 60).toFixed(1); return m ? `${m}分${s.replace('.', '秒')}` : `${s.replace('.', '秒')}`; };

/** ルールベースの実況（観戦データの位置から生成） */
export function commentary(rp: Replay, e: Entry[], res: Pick<RaceResult, 'rk' | 't' | 'pace'>, c: number, s: Surf, pop: number[]): CallLine[] {
  const D = rp.dist;
  const geo = geoOf(COURSES[c], s);
  const out: CallLine[] = [];
  const no = (i: number) => e[i].no;
  const posOf = (i: number, t: number) => posAt(rp.cp[i], t, D);
  const st = (t: number) => standings(rp, t, res.rk);
  const runners = rp.cp.map((c2, i) => (c2.length ? i : -1)).filter((i) => i >= 0);
  // スタート
  const first = runners.map((i) => rp.cp[i][1]);
  const med = [...first].sort((a, b) => a - b)[Math.floor(first.length / 2)];
  const lateI = runners.filter((i) => rp.cp[i][1] - med > 0.35);
  out.push({ t: 0.2, kind: 'start', text: lateI.length ? `スタートしました！${lateI.map(no).join('番、')}番がやや出遅れ！` : '各馬一斉にスタート！きれいに揃いました！' });
  // 序盤の隊列
  const t1 = leaderTimeAt(rp, Math.min(500, D * 0.3));
  {
    const o = st(t1);
    const gap = posOf(o[0], t1) - posOf(o[1], t1);
    out.push({ t: t1, kind: 'pos', lead: no(o[0]), second: no(o[1]), text: `先頭は${no(o[0])}番、2番手に${no(o[1])}番、その差は${lengths(gap)}。` });
  }
  // 1000m通過
  if (D >= 1600) {
    const t2 = leaderTimeAt(rp, 1000);
    const pace = res.pace === 'H' ? 'ややハイペース' : res.pace === 'S' ? 'ゆったりとしたスローペース' : '平均的なペース';
    const o = st(t2);
    out.push({ t: t2, kind: 'pace', lead: no(o[0]), text: `1000mの通過は${sec(t2)}、${pace}。先頭は${no(o[0])}番。` });
  }
  // 人気馬の位置
  const favI = pop.indexOf(1);
  if (favI >= 0 && rp.cp[favI].length && D >= 1400) {
    const tm = leaderTimeAt(rp, D * 0.55);
    const o = st(tm);
    const r = o.indexOf(favI) + 1;
    out.push({ t: tm, kind: 'pos', lead: no(o[0]), horse: no(favI), text: `1番人気の${no(favI)}番は${r === 1 ? '先頭' : `${r}番手`}。${r > o.length / 2 ? '後方から運んでいます。' : r <= 3 ? '好位でレースを進めます。' : '中団に控えています。'}` });
  }
  // 第4コーナー
  const cps = cornerPoints(geo, D);
  const t4 = leaderTimeAt(rp, Math.max(0, D - geo.S));
  const o4 = st(t4);
  if (cps.length) {
    const gap = posOf(o4[0], t4) - posOf(o4[1], t4);
    out.push({ t: t4, kind: 'corner', lead: no(o4[0]), second: no(o4[1]), text: `第4コーナーを回って最後の直線！先頭は${no(o4[0])}番、リードは${lengths(gap)}！` });
  }
  // 直線の追い込み
  const t5 = leaderTimeAt(rp, D - Math.min(300, geo.S * 0.6));
  const o5 = st(t5);
  let mover = -1, gain = 1;
  o5.slice(0, 5).forEach((i, r) => { const g = o4.indexOf(i) - r; if (g > gain) { gain = g; mover = i; } });
  if (mover >= 0) {
    const lane = laneAt(rp.cp[mover], rp.ln[mover], t5);
    const side = lane >= 3 ? '外から' : lane <= 1.2 ? '内から' : '馬群の間を割って';
    out.push({ t: t5, kind: 'move', horse: no(mover), lead: no(o5[0]), text: `${side}${no(mover)}番が追い上げてきた！先頭は${no(o5[0])}番！` });
  }
  // 残り200m
  const t6 = leaderTimeAt(rp, D - 200);
  const o6 = st(t6);
  {
    const gap = posOf(o6[0], t6) - posOf(o6[1], t6);
    out.push({ t: t6, kind: 'final', lead: no(o6[0]), second: no(o6[1]), text: gap < 2.4 ? `残り200！${no(o6[0])}番と${no(o6[1])}番の叩き合い！` : `残り200、先頭は${no(o6[0])}番！${no(o6[1])}番が追う！` });
  }
  // ゴール
  const fin = runners.map((i) => ({ i, t: res.t[i] })).sort((a, b) => (res.rk[a.i] || 99) - (res.rk[b.i] || 99));
  const tg = rp.cp[fin[0].i][rp.cp[fin[0].i].length - 1];
  const d12 = (fin[1]?.t ?? Infinity) - fin[0].t;
  const dh = res.rk[fin[1]?.i] === 1;
  let text: string;
  if (dh) text = `${no(fin[0].i)}番と${no(fin[1].i)}番、並んでゴールイン！写真判定の結果……1着同着！`;
  else if (d12 < 60) text = `${no(fin[0].i)}番と${no(fin[1].i)}番、ほぼ同時にゴールイン！写真判定です！`;
  else if (d12 > 600) text = `${no(fin[0].i)}番、後続を突き放して圧勝！今ゴールイン！`;
  else text = `${no(fin[0].i)}番が先頭でゴールイン！`;
  out.push({ t: tg, kind: 'goal', lead: no(fin[0].i), text });
  return out.sort((a, b) => a.t - b.t);
}
