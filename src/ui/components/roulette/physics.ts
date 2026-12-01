// ルーレットのボールとホイールの動き（物理に近いシミュレーション）。
// 抽選は別に行い（casinoRng）、ここでは「決まった結果のポケットに止まる動き」を作るだけ。結果をアニメーションの都合で変えることはない。
// 動きは開始時にまとめて計算（固定刻み 1/120 秒）し、描画は経過時間で補間する（フレームレートに依存しない）。
import { WHEEL_ORDER } from '../../../casino/roulette';

export const STEP = (Math.PI * 2) / 37;
const TAU = Math.PI * 2;
const DT = 1 / 120;
/** ディフレクター（ボールが当たる菱形の金具）の位置（世界座標の角度） */
export const DEFLECTORS = Array.from({ length: 8 }, (_, i) => (i / 8) * TAU + Math.PI / 8);

/** ボールの半径方向の位置：0＝外周レール、R_ROTOR＝回転盤の縁、1＝ポケットの底 */
export const R_ROTOR = 0.62;

export interface SpinEvent { t: number; kind: 'launch' | 'deflector' | 'fret' | 'drop' | 'settle'; gain: number }
export interface SpinPlan {
  dur: number;           // ボールが止まるまでの秒数
  n: number;             // サンプル数
  rotor: Float32Array;   // 回転盤の角度（時計回り＝正）
  ball: Float32Array;    // ボールの角度（世界座標）
  rad: Float32Array;     // ボールの半径方向の位置 0..1
  z: Float32Array;       // ボールの跳ねの高さ（0＝接地）
  speed: Float32Array;   // ボールの転がりの速さ（音用、0..1）
  events: SpinEvent[];
  pocket: number;        // 最終的なポケット（WHEEL_ORDER の添字）
  rotorEndW: number;     // 停止時の回転盤の角速度
}

/** 乱数（演出専用。抽選には使わない） */
function lcg(seed: number) { let s = (seed >>> 0) || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

const wrap = (a: number) => ((a % TAU) + TAU) % TAU;

interface SimOpts { rotor0: number; ball0: number; seed: number; fast: boolean; deflect: boolean }

function simulate(o: SimOpts): Omit<SpinPlan, 'pocket'> & { pocket: number } {
  const rnd = lcg(o.seed);
  const f = o.fast ? 1.9 : 1;              // 動きを減らす設定：短く・回転を少なく
  // 回転盤：ゆっくり減速しながら時計回り
  const wr0 = TAU * (0.42 + rnd() * 0.1) * (o.fast ? 0.8 : 1);
  const tauR = 11;
  // ボール：反時計回りに投入。転がり抵抗＋空気抵抗で減速し、遅くなるとレールから落ちる
  let wb = -TAU * (1.9 + rnd() * 0.35) / (o.fast ? 1.3 : 1);
  const c0 = 0.36 * f, c1 = 0.03 * f;
  const wFall = TAU * (0.68 + rnd() * 0.08);
  const rot: number[] = [], bal: number[] = [], rad: number[] = [], zz: number[] = [], spd: number[] = [];
  const ev: SpinEvent[] = [{ t: 0, kind: 'launch', gain: 1 }];
  let t = 0, th = o.ball0, r = 0, vr = 0, z = 0, vz = 0;
  let phase: 'rim' | 'fall' | 'rotor' | 'rest' = 'rim';
  let rel = 0;           // 回転盤から見たボールの角度（rotor 相の間）
  let wrel = 0;          // 回転盤に対する角速度
  let restT = 0;
  let deflected = false;
  let lastFret = 0;
  const rotorAt = (tt: number) => o.rotor0 + wr0 * tauR * (1 - Math.exp(-tt / tauR));
  const wRotor = (tt: number) => wr0 * Math.exp(-tt / tauR);
  const wb0 = Math.abs(wb);
  for (let i = 0; i < 120 * 30; i++) {
    const thr = rotorAt(t);
    if (phase === 'rim') {
      const s = Math.abs(wb);
      const dec = (c0 + c1 * s * s) * DT;
      wb = -(Math.max(0, s - dec));
      th += wb * DT;
      r = 0.004 * Math.sin(t * 40) * Math.min(1, s / TAU); // レールの上の細かな揺れ
      if (s < wFall) { phase = 'fall'; vr = 0.05; }
    } else if (phase === 'fall') {
      // 斜面を転がり落ちる（重力で内側へ）。ディフレクターに当たると跳ね返って速度が落ちる
      wb *= Math.pow(0.55, DT);
      th += wb * DT;
      vr += 2.2 * DT;
      r += vr * DT;
      if (o.deflect && !deflected && r > 0.22 && r < 0.4) {
        const a = wrap(th);
        const near = DEFLECTORS.some((d) => Math.abs(((a - d + Math.PI * 3) % TAU) - Math.PI) < 0.07);
        if (near) { deflected = true; vr = -0.35 - rnd() * 0.25; vz = 0.9 + rnd() * 0.5; wb *= 0.72; ev.push({ t, kind: 'deflector', gain: 0.9 }); }
      }
      if (r >= R_ROTOR) {
        r = R_ROTOR; phase = 'rotor';
        rel = th - thr; wrel = wb - wRotor(t);
        vr = 0.25; vz = Math.max(vz, 0.6);
        ev.push({ t, kind: 'drop', gain: 0.8 });
        lastFret = Math.floor(wrap(rel) / STEP + 0.5);
      }
    } else if (phase === 'rotor') {
      // 回転盤の上：仕切り（フレット）を越えるたびに跳ね、速度を失っていく
      wrel *= Math.pow(0.5, DT);
      rel += wrel * DT;
      r = Math.min(1, r + vr * DT);
      vr += 1.4 * DT;
      const fret = Math.floor(wrap(rel) / STEP + 0.5); // 仕切りは ポケット中心±STEP/2
      if (fret !== lastFret) {
        lastFret = fret;
        const hit = Math.min(1, Math.abs(wrel) / 6);
        if (hit > 0.08) {
          vz = 0.5 + hit * 1.1;
          wrel *= 0.62 + rnd() * 0.12;
          if (rnd() < 0.15 * hit) wrel = -wrel * 0.5; // まれに跳ね返って逆向きに
          ev.push({ t, kind: 'fret', gain: 0.25 + hit * 0.75 });
        }
      }
      if (Math.abs(wrel) < 0.35 && z < 0.02 && r >= 0.999) { phase = 'rest'; restT = t; }
      th = rel + thr;
    } else {
      // ポケットの中心へ収まる（減衰ばね）
      const k = Math.floor(wrap(rel) / STEP + 0.5);
      const target = rel - (wrap(rel) - k * STEP);
      rel += (target - rel) * Math.min(1, 10 * DT);
      th = rel + thr;
      if (t - restT > 0.45 && !ev.some((e) => e.kind === 'settle')) ev.push({ t, kind: 'settle', gain: 1 });
      if (t - restT > 0.5) break;
    }
    // 跳ね（高さ）：重力で戻る
    if (vz !== 0 || z > 0) { z += vz * DT; vz -= 9 * DT; if (z <= 0) { z = 0; vz = Math.abs(vz) > 0.6 ? -vz * 0.35 : 0; } }
    rot.push(thr); bal.push(th); rad.push(Math.max(0, Math.min(1, r))); zz.push(z);
    spd.push(phase === 'rim' ? Math.min(1, Math.abs(wb) / wb0) : phase === 'fall' ? 0.5 : phase === 'rotor' ? Math.min(0.5, Math.abs(wrel) / 12) : 0);
    t += DT;
  }
  const n = rot.length;
  const pocket = (Math.floor(wrap(bal[n - 1] - rot[n - 1]) / STEP + 0.5)) % 37;
  return { dur: n * DT, n, rotor: Float32Array.from(rot), ball: Float32Array.from(bal), rad: Float32Array.from(rad), z: Float32Array.from(zz), speed: Float32Array.from(spd), events: ev, pocket, rotorEndW: wRotor(n * DT) };
}

/**
 * result（0〜36）のポケットに止まる動きを作る。
 * 回転盤の角度は現在の表示から連続させ、ボールの投入位置を「ポケットの間隔の整数倍」だけずらして結果に合わせる
 * （回転盤から見た動きは変わらないので、仕切りとの当たり方もそのまま）。
 */
export function planSpin(result: number, rotor0: number, opts: { seed?: number; fast?: boolean } = {}): SpinPlan {
  const target = WHEEL_ORDER.indexOf(result);
  if (target < 0) throw new Error(`invalid result ${result}`);
  const seed = opts.seed ?? 1;
  const fast = !!opts.fast;
  const base = rotor0 + (seed % 37) * STEP;
  // ディフレクターとの当たり方は世界座標で決まり、跳ね方は初期値に敏感なので、投入位置を1ポケットずつずらして結果に合うものを探す（37通り、数ミリ秒）
  for (let k = 0; k < 37; k++) {
    const s = simulate({ rotor0, ball0: base + k * STEP, seed, fast, deflect: true });
    if (s.pocket === target) return s;
  }
  // 見つからなければディフレクターなしの動きを、回転盤から見た形を保ったまま整数ポケット分だけ回して合わせる（必ず一致する）
  const s = simulate({ rotor0, ball0: base, seed, fast, deflect: false });
  const shift = ((target - s.pocket + 37) % 37) * STEP;
  for (let i = 0; i < s.n; i++) s.ball[i] += shift;
  s.pocket = target;
  return s;
}

/** 経過時間 t（秒）での状態（線形補間） */
export function sampleSpin(p: SpinPlan, t: number) {
  const x = Math.max(0, Math.min(p.n - 1, t / DT));
  const i = Math.floor(x), j = Math.min(p.n - 1, i + 1), a = x - i;
  const L = (arr: Float32Array) => arr[i] + (arr[j] - arr[i]) * a;
  return { rotor: L(p.rotor), ball: L(p.ball), rad: L(p.rad), z: L(p.z), speed: L(p.speed) };
}

/** 停止後の回転盤の角度（ボールと一緒にゆっくり回り続ける） */
export function rotorAfter(p: SpinPlan, t: number) {
  const dtA = Math.max(0, t - p.dur);
  return p.rotor[p.n - 1] + p.rotorEndW * 12 * (1 - Math.exp(-dtA / 12));
}
