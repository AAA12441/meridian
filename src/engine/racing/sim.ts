// 競馬：レースシミュレーション（区間ごとに位置・速度・スタミナを計算）
import { gauss, type Rng } from '../rng';
import { cornerAt, cornerPoints, geoOf, type Course, type Going, type Style, type Surf } from './data';

/** シミュレーションに渡す1頭ぶんの実効パラメータ */
export interface SimHorse {
  /** 巡航速度（m/s）：能力・適性・斤量・調子・疲労・騎手を反映 */
  vc: number;
  /** スタミナ量（巡航で走れる距離の目安 m） */
  cap: number;
  acc: number; kick: number; pow: number; guts: number; cons: number;
  style: Style;
  /** 騎手の技術 0〜100 */
  jsk: number;
}

export interface SimEnv { course: Course; surf: Surf; dist: number; going: Going; /** 検証用：ペースを固定 */ pace?: number }

export interface SimOut {
  /** ゴールタイム（秒） */
  fin: number[];
  /** 100mごとの通過時刻（秒）。[馬][0..dist/100] */
  cp: number[][];
  /** 100mごとのコース取り（内ラチからの頭数） */
  ln: number[][];
  /** コーナー通過順 [馬][コーナー] */
  pass: number[][];
  /** コーナー番号 */
  corners: number[];
  /** 出遅れた馬 */
  late: boolean[];
  /** レース全体のペース補正（＋は速い） */
  pace: number;
  /** ゴール時の残りスタミナ（検証用） */
  sf: number[];
}

const EARLY = [0.012, 0.0055, -0.003, -0.0085];
const MID = [0.0035, 0.0015, -0.001, -0.0025];
const KICK = [-0.006, -0.001, 0.0055, 0.01];
const FRONT_W = [1, 0.8, 0.45, 0.3];
const SPURT_ADD = [-70, -20, 40, 90];
export let PACE_K = 1.5;
export const setPaceK = (k: number) => { PACE_K = k; };
export let BLOCK_SLACK = 0.05;
export let JAM_MEAN = 1;
export let CLOSE_K = 0.003;
export const setCloseK = (v: number) => { CLOSE_K = v; };
export const setJam = (v: number) => { JAM_MEAN = v; };
export const setBlockSlack = (v: number) => { BLOCK_SLACK = v; };
const LANE_PREF = [0.2, 1.2, 2.4, 3.4];
/** 計算の時間刻み（秒）。すべてのレースで同じ値を使う（観戦の有無で確率分布を変えない） */
export const SIM_DT = 1.0;
/** 日々の出来の揺らぎ（巡航速度に対する標準偏差の基準） */
export const FORM_SIGMA = 0.0026;

export function simulate(env: SimEnv, hs: SimHorse[], rng: Rng, dt = SIM_DT): SimOut {
  const N = hs.length, D = env.dist, K = Math.round(D / 100);
  const geo = geoOf(env.course, env.surf);
  const maxLane = Math.min(16, Math.floor(env.course.width / 1.7));
  const cps = cornerPoints(geo, D);
  // ペース：逃げ・先行馬が多いほど前半が速くなりやすい（ただし揺らぎが大きい）
  const nN = hs.filter((h) => h.style === 0).length, nS = hs.filter((h) => h.style === 1).length;
  const pace = env.pace ?? Math.max(-0.007, Math.min(0.012, 0.00275 * (nN - 1) + 0.0009 * (nS - N * 0.3) + gauss(rng) * 0.0031));

  const x = new Float64Array(N), v = new Float64Array(N), S = new Float64Array(N).fill(1), lane = new Float64Array(N);
  const vc = new Float64Array(N), delay = new Float64Array(N), spurtAt = new Float64Array(N), walk = new Float64Array(N);
  const trouble = new Float64Array(N).fill(-1);
  const done = new Uint8Array(N);
  const fin = new Array<number>(N).fill(0);
  const cp: number[][] = hs.map(() => new Array<number>(K + 1).fill(0));
  const ln: number[][] = hs.map(() => new Array<number>(K + 1).fill(0));
  const cpt: number[][] = hs.map(() => new Array<number>(cps.length).fill(Infinity));
  const late: boolean[] = [];
  const laneTarget = new Float64Array(N);
  const def = new Float64Array(N).fill(NaN);
  const jam = new Float64Array(N);

  for (let i = 0; i < N; i++) {
    const h = hs[i];
    const sig = FORM_SIGMA * (1.3 - (h.cons / 100) * 0.6);
    vc[i] = h.vc * (1 + gauss(rng) * sig);
    const pLate = 0.03 * (1.4 - h.guts / 100);
    const isLate = rng.next() < pLate;
    late.push(isLate);
    delay[i] = isLate ? 0.2 + rng.next() * 0.45 : rng.next() * 0.08;
    lane[i] = (i / Math.max(1, N - 1)) * Math.min(maxLane, N - 1) * 0.6;
    ln[i][0] = lane[i];
    spurtAt[i] = Math.min(D * 0.45, Math.max(280, geo.S + 130 + SPURT_ADD[h.style] + gauss(rng) * (112 - h.jsk) * 0.9));
    laneTarget[i] = Math.max(0, LANE_PREF[h.style] + rng.next() * 1.6 - 0.4);
    jam[i] = -Math.log(1 - rng.next() * 0.999) * JAM_MEAN * (1.3 - h.jsk / 200);
    if (rng.next() < 0.05) trouble[i] = D * (0.25 + rng.next() * 0.65); // 不利を受ける地点
  }

  // 1頭ごとの定数を前計算（内側のループを軽くする）
  const slope = env.course.slope, slopeMul = 1 + 0.25 * slope;
  const tEarly = new Float64Array(N), tMid = new Float64Array(N), tKick = new Float64Array(N), tTired = new Float64Array(N), tSlope = new Float64Array(N);
  const aStart = new Float64Array(N), aKick = new Float64Array(N), aRun = new Float64Array(N), capInv = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const h = hs[i], c = vc[i];
    tEarly[i] = c * (1 + EARLY[h.style] + pace * FRONT_W[h.style]);
    tMid[i] = c * (1 + MID[h.style] + pace * 0.55 * FRONT_W[h.style]);
    tKick[i] = c * (1 + 0.012 + 0.013 * ((h.kick - 50) / 50) + KICK[h.style] + (h.jsk - 70) * 0.00006);
    tTired[i] = c * (0.978 + 0.018 * (h.guts / 100));
    tSlope[i] = 1 - slope * 0.007 * (1.25 - h.pow / 100);
    aStart[i] = 4.2 + 2.2 * (h.acc / 100); aKick[i] = 0.45 + 0.75 * (h.acc / 100); aRun[i] = 0.3 + 0.45 * (h.acc / 100);
    capInv[i] = 1 / h.cap;
  }
  // コーナー判定（剰余演算を避けた高速版。cornerAt と同じ区分）
  const cA = geo.S, cB = geo.S + geo.arc, cC = cB + geo.B, cD = cC + geo.arc, lapL = geo.lap;
  const inCorner = (rem: number) => { let r = rem; while (r >= lapL) r -= lapL; while (r < 0) r += lapL; return (r >= cA && r < cB) || (r >= cC && r < cD); };
  const walkAmp = 3.464 * 0.0004 * Math.sqrt(dt / 0.2), walkDecay = 0.06 * (dt / 0.2);
  const order: number[] = hs.map((_, i) => i);
  let t = 0, finished = 0;
  const vPrev = new Float64Array(N), xPrev = new Float64Array(N);
  // レース中の細かな揺らぎ用の高速な乱数（種は rng から取る＝結果は rng で決まる）
  let seed = Math.floor(rng.next() * 4294967296) >>> 0;
  const fast = () => { seed = (seed + 0x6d2b79f5) >>> 0; let z = seed; z = Math.imul(z ^ (z >>> 15), z | 1); z ^= z + Math.imul(z ^ (z >>> 7), z | 61); return ((z ^ (z >>> 14)) >>> 0) / 4294967296; };
  while (finished < N && t < 900) {
    vPrev.set(v);
    xPrev.set(x);
    // 位置順（ほぼ整列済みなので挿入ソート）
    for (let a = 1; a < N; a++) { const k = order[a]; let b = a - 1; while (b >= 0 && x[order[b]] < x[k]) { order[b + 1] = order[b]; b--; } order[b + 1] = k; }
    let leadX = 0;
    for (let k = 0; k < N; k++) if (!done[order[k]]) { leadX = x[order[k]]; break; }
    for (let oi = 0; oi < N; oi++) {
      const i = order[oi];
      if (done[i]) continue;
      const h = hs[i];
      let dti = dt;
      if (t + dt <= delay[i]) continue;
      if (t < delay[i]) dti = t + dt - delay[i];
      const st0 = t + dt - dti;
      const rem = D - x[i];
      const c = vc[i];
      let target: number;
      let phase: 0 | 1 | 2;
      if (rem <= spurtAt[i]) {
        phase = 2;
        // 道中で余分に使ったスタミナほど末脚が鈍る（ハイペースを追いかけた馬は止まり、溜めた馬は伸びる）
        if (Number.isNaN(def[i])) def[i] = 1 - x[i] / h.cap - S[i];
        target = tKick[i] * (1 - Math.max(-0.008, Math.min(0.03, def[i] * PACE_K)));
      } else if (x[i] < D * 0.3) {
        phase = 0;
        target = tEarly[i];
      } else {
        phase = 1;
        target = tMid[i];
      }
      // スタミナ切れ：精神力で粘る
      if (S[i] <= 0) target = Math.min(target, tTired[i] * (1 + Math.max(-0.04, S[i] * 0.3)));
      // 坂
      const onSlope = slope > 0 && rem > 120 && rem < 330;
      if (onSlope) target *= tSlope[i];
      // 小さな揺らぎ
      walk[i] += (fast() - 0.5) * walkAmp * (dti === dt ? 1 : Math.sqrt(dti / dt)) - walk[i] * walkDecay * (dti / dt);
      target *= 1 + walk[i];
      // 不利
      if (trouble[i] > 0 && x[i] > trouble[i] && x[i] < trouble[i] + 40) target *= 0.975;
      // 先頭に立つと気を抜き、すぐ後ろの馬は目標があって伸びる（着差が開きすぎない）
      if (rem < 450) { if (x[i] >= leadX - 0.01) target *= 1 - CLOSE_K; else if (leadX - x[i] < 15) target *= 1 + CLOSE_K; }
      // 終盤の競り合い：近くに並ぶ馬がいると精神力で伸びる
      if (rem < 250) {
        const nb = (oi > 0 && Math.abs(xPrev[order[oi - 1]] - xPrev[i]) < 2.5) || (oi < N - 1 && Math.abs(xPrev[order[oi + 1]] - xPrev[i]) < 2.5);
        if (nb) target *= 1 + 0.002 * (h.guts / 100);
      }
      // 前が壁：同じコース取りのすぐ前の馬より速くは走れない（外へ持ち出す）
      let blocker = -1, bx = Infinity;
      for (let o = oi - 1; o >= 0; o--) {
        const k = order[o];
        const gap = xPrev[k] - xPrev[i];
        if (gap >= 3.2) break;
        if (done[k] || gap <= 0) continue;
        if (Math.abs(lane[k] - lane[i]) < 0.85 && gap < bx) { bx = gap; blocker = k; }
      }
      if (blocker >= 0 && target > vPrev[blocker] && jam[i] > 0) {
        // 前が壁：終盤は外へ持ち出す。詰まる時間には運不運がある（使い切ると進路が開く）
        if (phase === 2 || target - vPrev[blocker] > 0.22) laneTarget[i] = Math.min(maxLane, Math.max(laneTarget[i], lane[blocker] + 1.05));
        target = Math.min(target, vPrev[blocker] + BLOCK_SLACK);
        jam[i] -= dti;
      } else if (phase !== 2 && blocker < 0) {
        // 前が空いていれば内へ寄せる（コーナーのロスを減らす）
        laneTarget[i] = Math.max(LANE_PREF[h.style] * 0.4, laneTarget[i] - dti * 0.05 * (h.jsk / 100));
      }
      // 加減速
      const a = v[i] < 10 ? aStart[i] : phase === 2 ? aKick[i] : aRun[i];
      if (v[i] < target) v[i] = Math.min(target, v[i] + a * dti); else v[i] = Math.max(target, v[i] - 0.55 * dti);
      // コース取りの移動（横移動は1秒に約1頭分）
      const dl = laneTarget[i] - lane[i];
      lane[i] += Math.sign(dl) * Math.min(Math.abs(dl), dti * (dl > 0 ? 1.1 : x[i] < 400 ? 0.9 : 0.45));
      // コーナーは外を回るほど距離のロス
      const eff = inCorner(rem) ? geo.R / (geo.R + lane[i] * 0.75 + 0.3) : 1;
      const dx = v[i] * dti * eff;
      // スタミナ消費
      const ratio = v[i] / c;
      const r2 = ratio * ratio;
      S[i] -= v[i] * dti * capInv[i] * r2 * r2 * r2 * (onSlope ? slopeMul : 1);
      const x0 = x[i], x1 = x0 + dx;
      // 100mごとの通過時刻
      const k0 = Math.floor(x0 / 100) + 1, k1 = Math.min(K, Math.floor(x1 / 100));
      for (let k = k0; k <= k1; k++) {
        cp[i][k] = st0 + ((k * 100 - x0) / (dx || 1e-9)) * dti;
        ln[i][k] = lane[i];
      }
      for (let ci = 0; ci < cps.length; ci++) if (x0 < cps[ci].at && x1 >= cps[ci].at) cpt[i][ci] = st0 + ((cps[ci].at - x0) / (dx || 1e-9)) * dti;
      x[i] = x1;
      if (x1 >= D) {
        fin[i] = st0 + ((D - x0) / (dx || 1e-9)) * dti;
        cp[i][K] = fin[i];
        ln[i][K] = lane[i];
        done[i] = 1;
        finished++;
      }
    }
    t += dt;
  }
  // 時間切れ（実際には起こらない）の保険
  for (let i = 0; i < N; i++) if (!done[i]) { fin[i] = t + (D - x[i]) / 10; cp[i][K] = fin[i]; }
  // コーナー通過順
  const pass: number[][] = hs.map(() => []);
  for (let ci = 0; ci < cps.length; ci++) {
    const idx = hs.map((_, i) => i).sort((a, b) => cpt[a][ci] - cpt[b][ci]);
    idx.forEach((i, r) => pass[i].push(r + 1));
  }
  return { fin, cp, ln, pass, corners: cps.map((c) => c.no), late, pace, sf: Array.from(S) };
}

/** 基準の巡航速度（m/s）。平均的な能力の馬が良馬場で走る速さ */
export function vRef(dist: number, surf: Surf, going: Going): number {
  const tbl: [number, number][] = [[1000, 17.95], [1200, 17.6], [1400, 17.35], [1600, 17.15], [1800, 16.98], [2000, 16.84], [2200, 16.72], [2400, 16.62], [2600, 16.5], [3000, 16.32], [3200, 16.22], [3600, 16.02]];
  let v = tbl[tbl.length - 1][1];
  for (let i = 0; i < tbl.length - 1; i++) {
    const [d0, v0] = tbl[i], [d1, v1] = tbl[i + 1];
    if (dist <= d0) { v = v0; break; }
    if (dist <= d1) { v = v0 + ((v1 - v0) * (dist - d0)) / (d1 - d0); break; }
  }
  const g = surf === 'T' ? [1, 0.992, 0.982, 0.97][going] : [1, 1.004, 1.007, 1.01][going];
  return v * 1.022 * (surf === 'D' ? 0.955 : 1) * g;
}
