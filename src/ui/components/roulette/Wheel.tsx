// ルーレット盤（Canvas 2D）。
// 描画：静止部分（木枠・真鍮・ボールトラック・ディフレクター）と回転盤（数字・ポケット・仕切り・コーン・ターレット）を
// あらかじめ別のキャンバスに描いておき、毎フレームは回転盤を回して重ね、ボールと光沢を足すだけにしている。
// 動き：physics.ts が開始時に計算した軌道を経過時間で再生する（フレームレートに依存しない）。
// 結果は呼び出し側が先に抽選して渡す。ここでは結果を変えない。
import { useEffect, useImperativeHandle, useRef } from 'preact/hooks';
import { forwardRef } from 'preact/compat';
import { WHEEL_ORDER, colorOf } from '../../../casino/roulette';
import { play as playSfx, ballRoll, type LoopHandle } from '../../../audio/sounds';
import { DEFLECTORS, R_ROTOR, STEP, planSpin, sampleSpin, type SpinPlan } from './physics';
import { artImage } from '../../casinoArt';

const TAU = Math.PI * 2;
export type WheelView = 'top' | 'tilt';
export type SpinMode = 'normal' | 'reduced' | 'instant';
export interface WheelHandle { run: (result: number, mode: SpinMode, onDone: () => void) => void; finish: () => void }

// 盤の寸法（外周の半径 R に対する比）
// v12.4.9：見た目を v12.2 より前の平面の盤に戻した（外枠・8つのダイヤモンド・ポケット・金のスポーク）
const G = {
  rim: 1, rimIn: 0.86, track: 0.92, trackIn: 0.86, defl: 0.93, rotor: 0.84,
  ring: 0.62, pocketIn: 0.5, cone: 0.5, ball: 0.032,
};
const POCKET = { red: '#a8242f', black: '#14191f', green: '#0d6b45' };
/** 指で操作する端末（スマホ・タブレット） */
const COARSE = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
const TILT = 0.6;       // 斜め視点の縦の縮み
const DEPTH = 0.1;      // 斜め視点の側面の厚み（R比）

/** 演出用の擬似乱数（抽選には使わない） */
function prng(seed: number) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

function layer(px: number) {
  const c = document.createElement('canvas');
  c.width = c.height = Math.max(2, Math.ceil(px));
  return c;
}

/** 静止部分：外枠・ボールの走る溝・ダイヤモンド（ボールが当たる位置に置く） */
function drawBowl(R: number, dpr: number, _lite: boolean) {
  const cv = layer(R * 2 * dpr);
  const x = cv.getContext('2d')!;
  x.scale(dpr, dpr); x.translate(R, R);
  const img = artImage('rl_bowl');
  if (img) {
    // v26.6：木の外枠は画像（内側は回転盤に隠れる）。溝は少し暗くしてボールを見やすくする
    x.drawImage(img, -R, -R, R * 2, R * 2);
    x.fillStyle = 'rgba(10,6,3,.35)'; x.beginPath(); x.arc(0, 0, R * 0.9, 0, TAU); x.fill();
  } else {
    const grad = x.createRadialGradient(0, 0, R * 0.6, 0, 0, R);
    grad.addColorStop(0, '#2b1a0d'); grad.addColorStop(1, '#5a3a1c');
    x.fillStyle = grad; x.beginPath(); x.arc(0, 0, R, 0, TAU); x.fill();
    x.strokeStyle = '#d1a954'; x.lineWidth = 1.5; x.beginPath(); x.arc(0, 0, R - 1, 0, TAU); x.stroke();
    x.fillStyle = '#120c06'; x.beginPath(); x.arc(0, 0, R * 0.86, 0, TAU); x.fill();
  }
  x.fillStyle = '#b8924a';
  const s = Math.max(3, R * 2 * 0.011);
  for (const a0 of DEFLECTORS) {
    const a = a0 - Math.PI / 2, rr = R * G.defl;
    x.save(); x.translate(Math.cos(a) * rr, Math.sin(a) * rr); x.rotate(a);
    x.beginPath(); x.moveTo(-s * 1.6, 0); x.lineTo(0, -s * 0.7); x.lineTo(s * 1.6, 0); x.lineTo(0, s * 0.7); x.closePath(); x.fill();
    x.restore();
  }
  return cv;
}

/** 回転盤（角度0で描いておき、毎フレーム回す）：ポケット・数字・中央のコーンと金のスポーク */
function drawRotor(R: number, dpr: number, _lite: boolean) {
  const rr = R * G.rotor;
  const cv = layer(rr * 2 * dpr);
  const x = cv.getContext('2d')!;
  x.scale(dpr, dpr); x.translate(rr, rr);
  const r1 = R * G.rotor, r2 = R * G.ring, r3 = R * G.pocketIn;
  x.font = `600 ${Math.max(9, R * 2 * 0.032)}px JetBrains Mono, monospace`;
  x.textAlign = 'center'; x.textBaseline = 'middle';
  for (let i = 0; i < 37; i++) {
    const n = WHEEL_ORDER[i];
    const a0 = i * STEP - STEP / 2 - Math.PI / 2;
    x.fillStyle = POCKET[colorOf(n)];
    x.beginPath(); x.arc(0, 0, r1, a0, a0 + STEP); x.arc(0, 0, r3, a0 + STEP, a0, true); x.closePath(); x.fill();
    x.strokeStyle = 'rgba(209,169,84,0.55)'; x.lineWidth = 0.8; x.stroke();
    const am = a0 + STEP / 2, tr = (r1 + r2) / 2;
    x.save(); x.translate(Math.cos(am) * tr, Math.sin(am) * tr); x.rotate(am + Math.PI / 2);
    x.fillStyle = '#f1ece0'; x.fillText(String(n), 0, 0); x.restore();
  }
  x.strokeStyle = 'rgba(209,169,84,0.6)'; x.lineWidth = 1;
  x.beginPath(); x.arc(0, 0, r2, 0, TAU); x.stroke();
  const cone = artImage('rl_rotor');
  if (cone) {
    // v26.6：中央のコーンと取っ手は画像（画像のコーンの縁は半径の 0.555）
    const sz = (r3 / 0.555) * 2;
    x.save(); x.beginPath(); x.arc(0, 0, r3 - 1, 0, TAU); x.clip();
    x.drawImage(cone, -sz / 2, -sz / 2, sz, sz); x.restore();
    return cv;
  }
  const cg = x.createRadialGradient(-R * 0.08, -R * 0.08, 2, 0, 0, r3);
  cg.addColorStop(0, '#6d4b22'); cg.addColorStop(1, '#2a1a0a');
  x.fillStyle = cg; x.beginPath(); x.arc(0, 0, r3 - 1, 0, TAU); x.fill();
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    x.strokeStyle = '#d1a954'; x.lineWidth = 3; x.lineCap = 'round';
    x.beginPath(); x.moveTo(0, 0); x.lineTo(Math.cos(a) * r3 * 0.55, Math.sin(a) * r3 * 0.55); x.stroke();
  }
  x.fillStyle = '#f0d48f'; x.beginPath(); x.arc(0, 0, r3 * 0.12, 0, TAU); x.fill();
  return cv;
}

/** 照明は使わない（平面の盤） */
function drawLight(_R: number, _dpr: number): HTMLCanvasElement | null { return null; }

/** ボールの半径方向の位置（0..1）→ 盤上の半径（R比） */
function ballRadius(rad: number) {
  if (rad <= R_ROTOR) return G.track - 0.008 - (G.track - 0.008 - (G.rotor - 0.01)) * (rad / R_ROTOR);
  const u = (rad - R_ROTOR) / (1 - R_ROTOR);
  return G.rotor - 0.01 - (G.rotor - 0.01 - (G.pocketIn + G.ring) / 2) * u;
}

interface St {
  rotor: number; rotorW: number; plan: SpinPlan | null; t0: number; rate: number; ev: number; skip: boolean;
  onDone: null | (() => void); roll: LoopHandle | null; resultIdx: number; ballRel: number;
  visible: boolean; raf: number; last: number; frames: number; drawMs: number;
  /** 最後に描いた時刻（フレームの間引き用）と、待機中に描き直しが必要か */
  lastDraw: number; dirty: boolean;
}

export const Wheel = forwardRef<WheelHandle, { view: WheelView; lite: boolean }>(function Wheel({ view, lite }, ref) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const bg = useRef<HTMLCanvasElement>(null);
  const fg = useRef<HTMLCanvasElement>(null);
  const st = useRef<St>({ rotor: 0, rotorW: 0.25, plan: null, t0: 0, rate: 1, ev: 0, skip: false, onDone: null, roll: null, resultIdx: -1, ballRel: 0, visible: true, raf: 0, last: 0, frames: 0, drawMs: 0, lastDraw: 0, dirty: true });
  const opts = useRef({ view, lite });
  opts.current = { view, lite };
  const kick = useRef<() => void>(() => { /* noop */ });
  // 視点・軽量表示の切り替えで描き直す
  useEffect(() => { kick.current(); }, [view, lite]);

  useEffect(() => {
    const cv = canvas.current!;
    const ctx = cv.getContext('2d')!;
    let cache: { key: string; bowl: HTMLCanvasElement; rotor: HTMLCanvasElement; light: HTMLCanvasElement | null } | null = null;
    let fontsReady = false;
    try { document.fonts?.ready.then(() => { fontsReady = true; cache = null; }); } catch { /* noop */ }
    // v26.6：盤の画像が読み込まれたら描き直す
    for (const n of ['rl_bowl', 'rl_rotor', 'rl_ball']) artImage(n, () => { cache = null; kick.current(); });

    const frame = (now: number) => {
      const s = st.current;
      s.raf = 0;
      const dt = Math.min(0.1, Math.max(0, (now - (s.last || now)) / 1000));
      s.last = now;
      const { view: v, lite: lt } = opts.current;
      let ballAng = 0, ballR = 0, ballZ = 0, showBall = false;
      // ===== 動き =====
      if (s.plan) {
        const p = s.plan;
        const t = ((now - s.t0) / 1000) * s.rate;
        const smp = sampleSpin(p, t);
        s.rotor = smp.rotor;
        // 効果音：軌道の出来事に合わせる（スキップ時は最後の音だけ）
        while (s.ev < p.events.length && p.events[s.ev].t <= t) {
          const e = p.events[s.ev++];
          if (s.skip && e.kind !== 'settle') continue;
          if (e.kind === 'launch') playSfx('cs.launch');
          else if (e.kind === 'deflector') playSfx('cs.deflector', { gain: e.gain });
          else if (e.kind === 'drop') playSfx('cs.drop', { gain: e.gain });
          else if (e.kind === 'fret') playSfx('cs.ball_bounce', { gain: e.gain, rate: 0.9 + e.gain * 0.2 });
          else if (e.kind === 'settle') playSfx('cs.settle');
        }
        if (!s.roll && !s.skip && t < p.dur) s.roll = ballRoll();
        s.roll?.set(Math.max(0.04, smp.speed), smp.rad < R_ROTOR ? 1 : 0.45);
        ballAng = smp.ball; ballR = ballRadius(smp.rad); ballZ = smp.z; showBall = true;
        if (t >= p.dur) {
          s.roll?.stop(0.25); s.roll = null;
          s.rotorW = p.rotorEndW;
          s.resultIdx = p.pocket;
          s.ballRel = p.pocket * STEP;
          s.plan = null;
          s.dirty = true; // 止まった位置と結果の縁取りを必ず描く（軽量表示の待機中は描き直しが止まるため）
          const fn = s.onDone; s.onDone = null; fn?.();
        }
      } else {
        // 待機中：回転盤はゆっくり減速しながら回り続ける（ボールはポケットの中）
        s.rotorW = Math.max(0.22, s.rotorW * Math.exp(-dt / 5));
        s.rotor += s.rotorW * dt;
      }
      if (!s.plan && s.resultIdx >= 0) { showBall = true; ballAng = s.rotor + s.ballRel; ballR = ballRadius(1); ballZ = 0; }

      // ===== 描画の間引き（軽量化 v12.4.8） =====
      // スピン中：通常60fps・軽量表示30fps。待機中：盤がゆっくり回るだけなので通常20fps、軽量表示は回さず止める
      const fps = s.plan ? (lt ? 30 : 60) : lt ? 0 : 20;
      const due = s.dirty || (fps > 0 && now - s.lastDraw >= 1000 / fps - 4);
      // ===== 描画 =====
      if (due && s.visible && cv.clientWidth > 40) {
        s.lastDraw = now; s.dirty = false;
        const t0 = performance.now();
        // 解像度：スマホは1.5倍まで（2倍との差はほぼ見えず、描く画素は約半分）。軽量表示は1倍
        const dpr = lt ? 1 : Math.min(COARSE ? 1.5 : 2, window.devicePixelRatio || 1);
        const cw = cv.clientWidth, ch = cv.clientHeight;
        if (cv.width !== Math.round(cw * dpr) || cv.height !== Math.round(ch * dpr)) { cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr); }
        const tilt = v === 'tilt';
        const R = tilt ? Math.min(cw / 2 - 6, (ch - 12) / (2 * TILT + DEPTH + 0.08)) : Math.min(cw, ch) / 2 - 4;
        const key = `${Math.round(R)}:${dpr}:${lt}:${fontsReady}:${v}:${cw}x${ch}`;
        const cx = cw / 2, cy = tilt ? 6 + R * 0.08 + R * TILT : ch / 2;
        const ky = tilt ? TILT : 1;
        // 静止部分（台の側面・木枠・ディフレクター）と照明は、盤の下と上に重ねた別のキャンバスに一度だけ描く（v12.4.8 軽量化）。
        // 毎フレームは回転盤とボールだけを描く
        if (!cache || cache.key !== key) {
          cache = { key, bowl: drawBowl(R, dpr, lt), rotor: drawRotor(R, dpr, lt), light: drawLight(R, dpr) };
          for (const [el, draw] of [[bg.current, 'bg'], [fg.current, 'fg']] as const) {
            if (!el) continue;
            el.width = Math.round(cw * dpr); el.height = Math.round(ch * dpr);
            const x = el.getContext('2d')!;
            x.setTransform(dpr, 0, 0, dpr, 0, 0);
            x.clearRect(0, 0, cw, ch);
            if (draw === 'bg') {
              if (tilt) {
                x.fillStyle = 'rgba(0,0,0,.45)';
                x.beginPath(); x.ellipse(cx + R * 0.03, cy + R * DEPTH + R * 0.05, R * 1.02, R * TILT * 1.04, 0, 0, TAU); x.fill();
                const side = x.createLinearGradient(cx - R, 0, cx + R, 0);
                side.addColorStop(0, '#2a140d'); side.addColorStop(0.35, '#5a2f20'); side.addColorStop(0.7, '#3b1f15'); side.addColorStop(1, '#1a0b07');
                x.fillStyle = side;
                x.beginPath(); x.ellipse(cx, cy + R * DEPTH, R, R * TILT, 0, 0, Math.PI); x.lineTo(cx - R, cy); x.ellipse(cx, cy, R, R * TILT, 0, Math.PI, 0, true); x.closePath(); x.fill();
                x.strokeStyle = 'rgba(201,169,106,.7)'; x.lineWidth = 1.2;
                x.beginPath(); x.ellipse(cx, cy + R * DEPTH, R, R * TILT, 0, 0, Math.PI); x.stroke();
              }
              x.translate(cx, cy); x.scale(1, ky);
              x.drawImage(cache.bowl, -R, -R, R * 2, R * 2);
            } else if (cache.light) {
              x.translate(cx, cy); x.scale(1, ky);
              x.drawImage(cache.light, -R, -R, R * 2, R * 2);
            }
          }
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, cw, ch);
        ctx.save();
        ctx.translate(cx, cy); ctx.scale(1, ky);
        const rr = R * G.rotor;
        ctx.save(); ctx.rotate(s.rotor); ctx.drawImage(cache.rotor, -rr, -rr, rr * 2, rr * 2);
        // 結果のポケットを縁取り（静止後のみ）
        if (!s.plan && s.resultIdx >= 0) {
          const a0 = s.resultIdx * STEP - STEP / 2 - Math.PI / 2;
          ctx.strokeStyle = '#f0d48f'; ctx.lineWidth = 2.5;
          if (!lt) { ctx.shadowColor = '#f0d48f'; ctx.shadowBlur = 12; }
          ctx.beginPath(); ctx.arc(0, 0, rr, a0, a0 + STEP); ctx.arc(0, 0, R * G.pocketIn, a0 + STEP, a0, true); ctx.closePath(); ctx.stroke();
          ctx.shadowBlur = 0;
          // 当たりの数字を金色に
          const am = a0 + STEP / 2, tr = (rr + R * G.ring) / 2;
          ctx.save(); ctx.translate(Math.cos(am) * tr, Math.sin(am) * tr); ctx.rotate(am + Math.PI / 2);
          ctx.font = `600 ${Math.max(9, R * 2 * 0.032)}px JetBrains Mono, monospace`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillStyle = POCKET[colorOf(WHEEL_ORDER[s.resultIdx])]; ctx.beginPath(); ctx.arc(0, 0, R * 0.045, 0, TAU); ctx.fill();
          ctx.fillStyle = '#f0d48f'; ctx.fillText(String(WHEEL_ORDER[s.resultIdx]), 0, 0); ctx.restore();
        }
        ctx.restore();
        ctx.restore();
        // ボール本体（視点の縮みは位置だけにかけ、球は丸いまま）
        if (showBall) {
          const a = ballAng - Math.PI / 2, br = ballR * R;
          const bx = cx + Math.cos(a) * br;
          const by = cy + Math.sin(a) * br * ky - ballZ * R * (tilt ? 0.12 : 0.02);
          const r = Math.max(4, R * G.ball);
          const bi = artImage('rl_ball');
          if (bi) ctx.drawImage(bi, bx - r * 1.15, by - r * 1.15, r * 2.3, r * 2.3);
          else {
            const g = ctx.createRadialGradient(bx - 2, by - 2, 1, bx, by, r * 1.12);
            g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#b9b9b9');
            ctx.fillStyle = g; ctx.beginPath(); ctx.arc(bx, by, r, 0, TAU); ctx.fill();
          }
        }
        s.drawMs += performance.now() - t0;
        s.frames++;
      }
      // 次のフレーム：画面外で静止中なら止める。軽量表示の待機中は描き直しの必要があるときだけ
      const idleStop = !s.plan && opts.current.lite && !s.dirty;
      if ((s.plan || s.visible) && !idleStop) s.raf = requestAnimationFrame(frame);
    };
    kick.current = () => { const s = st.current; s.dirty = true; if (!s.raf) { s.last = performance.now(); s.raf = requestAnimationFrame(frame); } };
    // 大きさが変わったら描き直す（軽量表示の待機中は止まっているため）
    let ro: ResizeObserver | null = null;
    try { ro = new ResizeObserver(() => kick.current()); ro.observe(cv); } catch { /* noop */ }
    kick.current();
    // 画面外では描画しない
    let io: IntersectionObserver | null = null;
    try {
      io = new IntersectionObserver((es) => { const s = st.current; s.visible = es.some((e) => e.isIntersecting); if (s.visible) kick.current(); }, { threshold: 0 });
      io.observe(cv);
    } catch { /* noop */ }
    // 計測・検証用（描画回数と時間、ボールが止まっているポケット）
    (window as any).__rlPerf = () => { const s = st.current; return { frames: s.frames, drawMs: s.drawMs, spinning: !!s.plan, pocket: s.resultIdx >= 0 ? WHEEL_ORDER[s.resultIdx] : null }; };
    return () => {
      const s = st.current;
      if (s.raf) cancelAnimationFrame(s.raf);
      s.raf = 0;
      io?.disconnect();
      ro?.disconnect();
      s.roll?.stop(0.1); s.roll = null;
      delete (window as any).__rlPerf;
    };
  }, []);

  useImperativeHandle(ref, () => ({
    run(result: number, mode: SpinMode, onDone: () => void) {
      const s = st.current;
      // 演出の揺らぎ（投入速度など）だけに使う乱数。抽選結果はすでに決まっている
      const seed = (Math.random() * 2 ** 31) | 0;
      s.plan = planSpin(result, s.rotor, { seed, fast: mode !== 'normal' });
      s.rate = mode === 'reduced' ? 1.6 : 1;
      s.t0 = performance.now();
      s.ev = 0; s.skip = mode === 'instant';
      if (s.skip) s.t0 -= (s.plan.dur / s.rate) * 1000 + 1;
      s.resultIdx = -1;
      s.onDone = onDone;
      kick.current();
    },
    finish() {
      const s = st.current;
      if (!s.plan) return;
      s.skip = true;
      s.roll?.stop(0.1); s.roll = null;
      s.t0 = performance.now() - (s.plan.dur / s.rate) * 1000 - 1;
    },
  }), []);

  return (
    <div class="rl-wheel-stack">
      <canvas ref={bg} class="rl-wheel-layer" aria-hidden="true" />
      <canvas ref={canvas} class={`rl-wheel-cv ${view}`} role="img" aria-label="ルーレット盤" />
      <canvas ref={fg} class="rl-wheel-layer top" aria-hidden="true" />
    </div>
  );
});
