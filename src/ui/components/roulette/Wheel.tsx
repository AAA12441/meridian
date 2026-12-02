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

const TAU = Math.PI * 2;
export type WheelView = 'top' | 'tilt';
export type SpinMode = 'normal' | 'reduced' | 'instant';
export interface WheelHandle { run: (result: number, mode: SpinMode, onDone: () => void) => void; finish: () => void }

// 盤の寸法（外周の半径 R に対する比）
const G = {
  rim: 1, rimIn: 0.935, track: 0.905, trackIn: 0.862, defl: 0.79, rotor: 0.705,
  ring: 0.625, pocketIn: 0.505, cone: 0.5, ball: 0.03,
};
const POCKET = { red: '#b51f30', black: '#171717', green: '#126044' };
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

/** 静止部分：木枠・真鍮の縁・ボールトラック・斜面・ディフレクター */
function drawBowl(R: number, dpr: number, lite: boolean) {
  const cv = layer(R * 2 * dpr);
  const x = cv.getContext('2d')!;
  x.scale(dpr, dpr); x.translate(R, R);
  // 木枠（マホガニー）
  const wood = x.createRadialGradient(0, 0, R * 0.86, 0, 0, R);
  wood.addColorStop(0, '#2a140d'); wood.addColorStop(0.55, '#5a2f20'); wood.addColorStop(0.85, '#4b281d'); wood.addColorStop(1, '#2b150e');
  x.fillStyle = wood; x.beginPath(); x.arc(0, 0, R, 0, TAU); x.fill();
  // 木目：わずかに揺らいだ同心円の筋
  if (!lite) {
    const rnd = prng(7);
    x.save(); x.beginPath(); x.arc(0, 0, R, 0, TAU); x.arc(0, 0, R * G.trackIn, 0, TAU, true); x.clip();
    for (let i = 0; i < 70; i++) {
      const r0 = R * (G.trackIn + rnd() * (1 - G.trackIn));
      const a0 = rnd() * TAU, span = 0.4 + rnd() * 1.8;
      x.strokeStyle = rnd() < 0.5 ? `rgba(20,8,4,${0.15 + rnd() * 0.25})` : `rgba(140,80,50,${0.06 + rnd() * 0.12})`;
      x.lineWidth = 0.4 + rnd() * 1.1;
      x.beginPath();
      for (let k = 0; k <= 24; k++) {
        const a = a0 + (span * k) / 24;
        const rr = r0 + Math.sin(a * 9 + i) * R * 0.004;
        if (k === 0) x.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); else x.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      x.stroke();
    }
    x.restore();
  }
  // 真鍮の縁
  const brass = (r: number, w: number, a = 1) => {
    const g = x.createLinearGradient(-r, -r, r, r);
    g.addColorStop(0, `rgba(242,226,170,${a})`); g.addColorStop(0.45, `rgba(201,169,106,${a})`); g.addColorStop(1, `rgba(110,84,40,${a})`);
    x.strokeStyle = g; x.lineWidth = w; x.beginPath(); x.arc(0, 0, r, 0, TAU); x.stroke();
  };
  brass(R - R * 0.01, R * 0.02);
  // ボールトラック（磨いた木の壁と溝）
  const tr = x.createRadialGradient(0, 0, R * G.trackIn, 0, 0, R * G.rimIn);
  tr.addColorStop(0, '#1b0d08'); tr.addColorStop(0.6, '#3a1d13'); tr.addColorStop(0.92, '#6b3a26'); tr.addColorStop(1, '#22100a');
  x.fillStyle = tr; x.beginPath(); x.arc(0, 0, R * G.rimIn, 0, TAU); x.arc(0, 0, R * G.trackIn, 0, TAU, true); x.fill();
  brass(R * G.rimIn, R * 0.008, 0.9);
  // 斜面（ステーター）
  const sl = x.createRadialGradient(0, 0, R * G.rotor, 0, 0, R * G.trackIn);
  sl.addColorStop(0, '#0c0705'); sl.addColorStop(0.5, '#24140d'); sl.addColorStop(1, '#3d2216');
  x.fillStyle = sl; x.beginPath(); x.arc(0, 0, R * G.trackIn, 0, TAU); x.arc(0, 0, R * G.rotor, 0, TAU, true); x.fill();
  brass(R * G.trackIn, R * 0.006, 0.7);
  // ディフレクター：放射方向と接線方向を交互に（真鍮の菱形）
  DEFLECTORS.forEach((a, i) => {
    const s = R * 0.028;
    x.save(); x.rotate(a - Math.PI / 2); x.translate(0, -R * G.defl);
    if (i % 2) x.rotate(Math.PI / 2);
    x.fillStyle = 'rgba(0,0,0,.45)'; x.beginPath(); x.ellipse(s * 0.25, s * 0.35, s * 0.9, s * 1.7, 0, 0, TAU); x.fill();
    const g = x.createLinearGradient(-s, -s * 1.6, s, s * 1.6);
    g.addColorStop(0, '#f4e3ac'); g.addColorStop(0.5, '#c9a96a'); g.addColorStop(1, '#6e5428');
    x.fillStyle = g;
    x.beginPath(); x.moveTo(0, -s * 1.6); x.lineTo(s * 0.75, 0); x.lineTo(0, s * 1.6); x.lineTo(-s * 0.75, 0); x.closePath(); x.fill();
    x.strokeStyle = 'rgba(60,40,15,.8)'; x.lineWidth = 0.6; x.stroke();
    x.restore();
  });
  // 回転盤の影
  const sh = x.createRadialGradient(0, 0, R * G.rotor * 0.98, 0, 0, R * (G.rotor + 0.05));
  sh.addColorStop(0, 'rgba(0,0,0,.75)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = sh; x.beginPath(); x.arc(0, 0, R * (G.rotor + 0.05), 0, TAU); x.fill();
  return cv;
}

/** 回転盤（角度0で描いておき、毎フレーム回す） */
function drawRotor(R: number, dpr: number, lite: boolean) {
  const rr = R * G.rotor;
  const cv = layer(rr * 2 * dpr);
  const x = cv.getContext('2d')!;
  x.scale(dpr, dpr); x.translate(rr, rr);
  // 外周の縁（回転盤の金属リング）
  x.fillStyle = '#1a120c'; x.beginPath(); x.arc(0, 0, rr, 0, TAU); x.fill();
  const seg = (r0: number, r1: number, i: number) => { const a0 = i * STEP - STEP / 2 - Math.PI / 2; x.beginPath(); x.arc(0, 0, r1, a0, a0 + STEP); x.arc(0, 0, r0, a0 + STEP, a0, true); x.closePath(); };
  // 数字の帯
  for (let i = 0; i < 37; i++) {
    const n = WHEEL_ORDER[i];
    seg(R * G.ring, rr - R * 0.006, i);
    x.fillStyle = POCKET[colorOf(n)]; x.fill();
  }
  // ポケット（底）：内側に向かって暗く
  for (let i = 0; i < 37; i++) {
    const n = WHEEL_ORDER[i];
    seg(R * G.pocketIn, R * G.ring, i);
    x.fillStyle = POCKET[colorOf(n)]; x.fill();
  }
  const pk = x.createRadialGradient(0, 0, R * G.pocketIn, 0, 0, R * G.ring);
  pk.addColorStop(0, 'rgba(0,0,0,.55)'); pk.addColorStop(0.35, 'rgba(0,0,0,.15)'); pk.addColorStop(0.8, 'rgba(0,0,0,.3)'); pk.addColorStop(1, 'rgba(0,0,0,.7)');
  x.fillStyle = pk; x.beginPath(); x.arc(0, 0, R * G.ring, 0, TAU); x.arc(0, 0, R * G.pocketIn, 0, TAU, true); x.fill();
  // 帯の上の立体感
  const rg = x.createRadialGradient(0, 0, R * G.ring, 0, 0, rr);
  rg.addColorStop(0, 'rgba(255,255,255,.10)'); rg.addColorStop(0.6, 'rgba(0,0,0,0)'); rg.addColorStop(1, 'rgba(0,0,0,.35)');
  x.fillStyle = rg; x.beginPath(); x.arc(0, 0, rr, 0, TAU); x.arc(0, 0, R * G.ring, 0, TAU, true); x.fill();
  // 数字
  x.fillStyle = '#f2ebdd'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = `700 ${Math.max(7, R * 0.056)}px Cinzel, 'Times New Roman', serif`;
  for (let i = 0; i < 37; i++) {
    const a = i * STEP - Math.PI / 2, tr = (R * G.ring + rr) / 2;
    x.save(); x.translate(Math.cos(a) * tr, Math.sin(a) * tr); x.rotate(a + Math.PI / 2);
    x.fillText(String(WHEEL_ORDER[i]), 0, R * 0.004); x.restore();
  }
  // 仕切り（フレット）：帯の区切りの真鍮線と、ポケットの金属の仕切り
  for (let i = 0; i < 37; i++) {
    const a = i * STEP + STEP / 2 - Math.PI / 2, c = Math.cos(a), s = Math.sin(a);
    x.strokeStyle = 'rgba(201,169,106,.85)'; x.lineWidth = Math.max(0.6, R * 0.004);
    x.beginPath(); x.moveTo(c * R * G.ring, s * R * G.ring); x.lineTo(c * (rr - R * 0.006), s * (rr - R * 0.006)); x.stroke();
    // 金属の仕切り：明るい面と暗い面の2本で厚みを出す
    const r0 = R * (G.pocketIn - 0.005), r1 = R * (G.ring + 0.004);
    const nx = -s, ny = c, w = Math.max(0.8, R * 0.006);
    x.strokeStyle = '#3c3a36'; x.lineWidth = w * 1.8;
    x.beginPath(); x.moveTo(c * r0 + nx * w * 0.4, s * r0 + ny * w * 0.4); x.lineTo(c * r1 + nx * w * 0.4, s * r1 + ny * w * 0.4); x.stroke();
    x.strokeStyle = lite ? '#c8c6c0' : '#e6e3db'; x.lineWidth = w;
    x.beginPath(); x.moveTo(c * r0, s * r0); x.lineTo(c * r1, s * r1); x.stroke();
  }
  // 真鍮の境界線
  for (const r of [G.ring, G.pocketIn]) { x.strokeStyle = '#c9a96a'; x.lineWidth = Math.max(0.8, R * 0.006); x.beginPath(); x.arc(0, 0, R * r, 0, TAU); x.stroke(); }
  x.strokeStyle = '#8c7040'; x.lineWidth = Math.max(1, R * 0.008); x.beginPath(); x.arc(0, 0, rr - R * 0.004, 0, TAU); x.stroke();
  // コーン（木）：中心ほど高い＝明るい
  const cone = x.createRadialGradient(0, 0, R * 0.05, 0, 0, R * G.cone);
  cone.addColorStop(0, '#8a5232'); cone.addColorStop(0.5, '#5e321f'); cone.addColorStop(1, '#2b150d');
  x.fillStyle = cone; x.beginPath(); x.arc(0, 0, R * G.cone, 0, TAU); x.fill();
  if (!lite) {
    const rnd = prng(11);
    for (let i = 0; i < 40; i++) {
      const a = rnd() * TAU, r0 = R * (0.08 + rnd() * 0.1), r1 = R * (0.3 + rnd() * 0.19);
      x.strokeStyle = `rgba(20,8,4,${0.12 + rnd() * 0.2})`; x.lineWidth = 0.5 + rnd();
      x.beginPath(); x.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); x.lineTo(Math.cos(a + 0.04) * r1, Math.sin(a + 0.04) * r1); x.stroke();
    }
  }
  x.strokeStyle = 'rgba(201,169,106,.55)'; x.lineWidth = Math.max(0.8, R * 0.005); x.beginPath(); x.arc(0, 0, R * 0.3, 0, TAU); x.stroke();
  // ターレット（十字の真鍮）
  const brassG = x.createLinearGradient(-R * 0.2, -R * 0.2, R * 0.2, R * 0.2);
  brassG.addColorStop(0, '#f6e7b4'); brassG.addColorStop(0.5, '#c9a96a'); brassG.addColorStop(1, '#6e5428');
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2 + Math.PI / 4, c = Math.cos(a), s = Math.sin(a);
    x.strokeStyle = 'rgba(0,0,0,.45)'; x.lineWidth = R * 0.034; x.lineCap = 'round';
    x.beginPath(); x.moveTo(R * 0.01, R * 0.015); x.lineTo(c * R * 0.2 + R * 0.01, s * R * 0.2 + R * 0.015); x.stroke();
    x.strokeStyle = brassG; x.lineWidth = R * 0.026;
    x.beginPath(); x.moveTo(0, 0); x.lineTo(c * R * 0.2, s * R * 0.2); x.stroke();
    x.fillStyle = brassG; x.beginPath(); x.arc(c * R * 0.22, s * R * 0.22, R * 0.03, 0, TAU); x.fill();
  }
  x.fillStyle = brassG; x.beginPath(); x.arc(0, 0, R * 0.065, 0, TAU); x.fill();
  x.strokeStyle = 'rgba(70,50,20,.9)'; x.lineWidth = 1; x.stroke();
  x.fillStyle = '#fbf0c8'; x.beginPath(); x.arc(-R * 0.018, -R * 0.018, R * 0.018, 0, TAU); x.fill();
  return cv;
}

/** 固定の照明（左上からの光沢と周辺の陰り）。回転しない */
function drawLight(R: number, dpr: number) {
  const cv = layer(R * 2 * dpr);
  const x = cv.getContext('2d')!;
  x.scale(dpr, dpr); x.translate(R, R);
  x.save(); x.beginPath(); x.arc(0, 0, R, 0, TAU); x.clip();
  const hi = x.createRadialGradient(-R * 0.4, -R * 0.45, 0, -R * 0.4, -R * 0.45, R * 1.1);
  hi.addColorStop(0, 'rgba(255,240,210,.16)'); hi.addColorStop(0.45, 'rgba(255,240,210,.04)'); hi.addColorStop(1, 'rgba(255,240,210,0)');
  x.fillStyle = hi; x.fillRect(-R, -R, R * 2, R * 2);
  const lo = x.createRadialGradient(R * 0.3, R * 0.35, R * 0.4, R * 0.3, R * 0.35, R * 1.2);
  lo.addColorStop(0, 'rgba(0,0,0,0)'); lo.addColorStop(1, 'rgba(0,0,0,.35)');
  x.fillStyle = lo; x.fillRect(-R, -R, R * 2, R * 2);
  // トラックの反射（左上の弧）
  x.lineCap = 'round';
  x.strokeStyle = 'rgba(255,236,200,.22)'; x.lineWidth = R * 0.012;
  x.beginPath(); x.arc(0, 0, R * 0.92, Math.PI * 1.05, Math.PI * 1.45); x.stroke();
  x.strokeStyle = 'rgba(255,236,200,.12)'; x.lineWidth = R * 0.008;
  x.beginPath(); x.arc(0, 0, R * 0.6, Math.PI * 1.1, Math.PI * 1.4); x.stroke();
  x.restore();
  return cv;
}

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
          cache = { key, bowl: drawBowl(R, dpr, lt), rotor: drawRotor(R, dpr, lt), light: lt ? null : drawLight(R, dpr) };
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
          ctx.strokeStyle = '#f0d48f'; ctx.lineWidth = Math.max(1.5, R * 0.012);
          if (!lt) { ctx.shadowColor = 'rgba(240,212,143,.9)'; ctx.shadowBlur = R * 0.05; }
          ctx.beginPath(); ctx.arc(0, 0, rr - R * 0.006, a0, a0 + STEP); ctx.arc(0, 0, R * G.pocketIn, a0 + STEP, a0, true); ctx.closePath(); ctx.stroke();
          ctx.shadowBlur = 0;
        }
        ctx.restore();
        // ボールの影（盤面上）
        if (showBall) {
          const a = ballAng - Math.PI / 2, br = ballR * R;
          const off = R * (0.012 + ballZ * 0.05);
          ctx.fillStyle = `rgba(0,0,0,${0.5 - Math.min(0.3, ballZ * 0.2)})`;
          ctx.beginPath(); ctx.ellipse(Math.cos(a) * br + off, Math.sin(a) * br + off, R * G.ball * (1 + ballZ * 0.3), R * G.ball * 0.8 * (1 + ballZ * 0.3), 0, 0, TAU); ctx.fill();
        }
        ctx.restore();
        // ボール本体（視点の縮みは位置だけにかけ、球は丸いまま）
        if (showBall) {
          const a = ballAng - Math.PI / 2, br = ballR * R;
          const bx = cx + Math.cos(a) * br;
          const by = cy + Math.sin(a) * br * ky - ballZ * R * (tilt ? 0.12 : 0.05);
          const r = R * G.ball * (1 + (tilt ? 0 : ballZ * 0.12));
          const g = ctx.createRadialGradient(bx - r * 0.35, by - r * 0.4, r * 0.1, bx, by, r);
          g.addColorStop(0, '#ffffff'); g.addColorStop(0.45, '#eceae4'); g.addColorStop(1, '#8d8a84');
          ctx.fillStyle = g; ctx.beginPath(); ctx.arc(bx, by, r, 0, TAU); ctx.fill();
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
