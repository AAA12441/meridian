import { useEffect, useImperativeHandle, useRef } from 'preact/hooks';
import { forwardRef } from 'preact/compat';
import { WHEEL_ORDER, colorOf } from '../../../casino/roulette';
import { play as playSfx, ballRoll, type LoopHandle } from '../../../audio/sounds';

const STEP = (Math.PI * 2) / 37;
const POCKET_COLOR = { red: '#a8242f', black: '#14191f', green: '#0d6b45' };

interface WheelAnim { start: number; dur: number; w0: number; phi0: number; phiEnd: number; result: number }

/** ホイールとボールの描画。結果のポケットに正確に停止するよう相対角で補間する */
function useWheel(canvas: { current: HTMLCanvasElement | null }) {
  const state = useRef({ w: 0, phi: 0, ballR: 0, anim: null as WheelAnim | null, onDone: null as null | (() => void), result: -1, lastPocket: -1, lastBounce: -1, roll: null as LoopHandle | null });
  useEffect(() => {
    const cv = canvas.current!;
    const ctx = cv.getContext('2d')!;
    let raf = 0;
    let last = performance.now();
    const draw = (now: number) => {
      const st = state.current;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const size = cv.clientWidth;
      if (size < 40) { raf = requestAnimationFrame(draw); return; }
      if (cv.width !== Math.round(size * dpr) || cv.height !== Math.round(size * dpr)) { cv.width = Math.round(size * dpr); cv.height = Math.round(size * dpr); }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const c = size / 2;
      const R = size / 2 - 4;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (st.anim) {
        const a = st.anim;
        const k = Math.min(1, (now - a.start) / a.dur);
        const ew = 1 - Math.pow(1 - k, 3);
        st.w = a.w0 - Math.PI * 2 * 2.2 * ew;
        const eb = 1 - Math.pow(1 - k, 4);
        st.phi = a.phi0 + (a.phiEnd - a.phi0) * eb;
        // ボールは外周を回り、終盤に内側へ落ちてポケットに収まる
        // ボールは外周を回り、終盤に内側へ落ちてポケットに収まる（u: 0=外周, 1=ポケット）
        const u = k < 0.6 ? 0 : k < 0.88 ? (k - 0.6) / 0.28 : 1;
        // 跳ね返り：減衰しながら3回はねる
        const bounce = Math.abs(Math.sin(u * Math.PI * 3.5)) * 0.22 * (1 - u) * (1 - u);
        st.ballR = u >= 1 ? 1 : Math.max(0, Math.min(1, u - bounce));
        const bIdx = Math.floor(u * 3.5);
        // 球の転がる音：角速度（イージングの微分）に追従し、落ちてからは小さくなる
        if (!st.roll && k < 0.97) st.roll = ballRoll();
        const speed = Math.pow(1 - k, 3);
        st.roll?.set(Math.max(0.05, speed), u <= 0 ? 1 : u < 1 ? 0.7 - u * 0.4 : 0.25 * Math.max(0, 1 - (k - 0.88) / 0.12));
        // はね返りはアニメーションの跳ね（bounce）の山に合わせ、だんだん弱く
        if (u > 0 && u < 1 && bIdx !== st.lastBounce) { st.lastBounce = bIdx; playSfx('cs.ball_bounce', { gain: 1 - u * 0.6, rate: 1 + (1 - u) * 0.1 }); }
        const pocketNow = Math.round(((((st.phi % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / STEP)) % 37;
        if (k > 0.62 && pocketNow !== st.lastPocket) { st.lastPocket = pocketNow; if (k < 0.95) playSfx('cs.pocket', { gain: 0.5 + speed * 3 }); }
        if (k >= 1) { st.roll?.stop(0.2); st.roll = null; playSfx('cs.settle'); st.anim = null; st.result = a.result; const fn = st.onDone; st.onDone = null; fn?.(); }
      } else {
        st.w -= dt * 0.12; // 待機中のゆっくりした回転
      }
      ctx.clearRect(0, 0, size, size);
      // 外枠
      const grad = ctx.createRadialGradient(c, c, R * 0.6, c, c, R);
      grad.addColorStop(0, '#2b1a0d'); grad.addColorStop(1, '#5a3a1c');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(c, c, R, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#d1a954'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(c, c, R - 1, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#120c06'; ctx.beginPath(); ctx.arc(c, c, R * 0.86, 0, Math.PI * 2); ctx.fill();
      // ボールの当たるダイヤモンド（固定）
      ctx.fillStyle = '#b8924a';
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + Math.PI / 8, rr = R * 0.93;
        const x = c + Math.cos(a) * rr, y = c + Math.sin(a) * rr, s = Math.max(3, size * 0.011);
        ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.beginPath(); ctx.moveTo(-s * 1.6, 0); ctx.lineTo(0, -s * 0.7); ctx.lineTo(s * 1.6, 0); ctx.lineTo(0, s * 0.7); ctx.closePath(); ctx.fill(); ctx.restore();
      }
      // ポケット
      const r1 = R * 0.84, r2 = R * 0.62, r3 = R * 0.5;
      ctx.font = `600 ${Math.max(9, size * 0.032)}px JetBrains Mono, monospace`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (let i = 0; i < 37; i++) {
        const n = WHEEL_ORDER[i];
        const a0 = st.w + i * STEP - STEP / 2 - Math.PI / 2;
        ctx.fillStyle = POCKET_COLOR[colorOf(n)];
        ctx.beginPath(); ctx.arc(c, c, r1, a0, a0 + STEP); ctx.arc(c, c, r3, a0 + STEP, a0, true); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(209,169,84,0.55)'; ctx.lineWidth = 0.8; ctx.stroke();
        if (st.result === n && !st.anim) { ctx.save(); ctx.strokeStyle = '#f0d48f'; ctx.lineWidth = 2.5; ctx.shadowColor = '#f0d48f'; ctx.shadowBlur = 12; ctx.stroke(); ctx.restore(); }
        const am = a0 + STEP / 2;
        const tr = (r1 + r2) / 2;
        ctx.save(); ctx.translate(c + Math.cos(am) * tr, c + Math.sin(am) * tr); ctx.rotate(am + Math.PI / 2);
        ctx.fillStyle = st.result === n && !st.anim ? '#f0d48f' : '#f1ece0';
        ctx.fillText(String(n), 0, 0); ctx.restore();
      }
      ctx.strokeStyle = 'rgba(209,169,84,0.6)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(c, c, r2, 0, Math.PI * 2); ctx.stroke();
      // 中央のコーン
      const cg = ctx.createRadialGradient(c - R * 0.08, c - R * 0.08, 2, c, c, r3);
      cg.addColorStop(0, '#6d4b22'); cg.addColorStop(1, '#2a1a0a');
      ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(c, c, r3 - 1, 0, Math.PI * 2); ctx.fill();
      for (let i = 0; i < 4; i++) {
        const a = st.w * 1 + (i * Math.PI) / 2;
        ctx.strokeStyle = '#d1a954'; ctx.lineWidth = 3; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(c, c); ctx.lineTo(c + Math.cos(a) * r3 * 0.55, c + Math.sin(a) * r3 * 0.55); ctx.stroke();
      }
      ctx.fillStyle = '#f0d48f'; ctx.beginPath(); ctx.arc(c, c, r3 * 0.12, 0, Math.PI * 2); ctx.fill();
      // ボール
      if (st.anim || st.result >= 0) {
        const ba = st.w + st.phi - Math.PI / 2;
        const track = R * 0.92, rest = (r2 + r3) / 2;
        const br = st.anim ? track + (rest - track) * st.ballR : rest;
        const bx = c + Math.cos(ba) * br, by = c + Math.sin(ba) * br;
        const bg = ctx.createRadialGradient(bx - 2, by - 2, 1, bx, by, size * 0.018);
        bg.addColorStop(0, '#ffffff'); bg.addColorStop(1, '#b9b9b9');
        ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(bx, by, Math.max(4, size * 0.016), 0, Math.PI * 2); ctx.fill();
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); state.current.roll?.stop(0.1); state.current.roll = null; };
  }, []);

  const run = (result: number, dur: number, onDone: () => void) => {
    const st = state.current;
    const idx = WHEEL_ORDER.indexOf(result);
    const phi0 = st.phi;
    const target = idx * STEP;
    let delta = (((target - phi0) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    delta += Math.PI * 2 * 5;
    st.result = -1;
    st.lastPocket = -1;
    st.lastBounce = -1;
    st.anim = { start: performance.now(), dur, w0: st.w, phi0, phiEnd: phi0 + delta, result };
    st.onDone = onDone;
  };
  const finish = () => { const st = state.current; if (st.anim) st.anim.start = performance.now() - st.anim.dur; };
  return { run, finish };
}


export interface WheelHandle { run: (result: number, dur: number, onDone: () => void) => void; finish: () => void }

/** ホイール（canvas）。結果のポケットにボールが正確に止まる */
export const Wheel = forwardRef<WheelHandle, { label?: string }>(function Wheel(_p, ref) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const w = useWheel(canvas);
  useImperativeHandle(ref, () => w, []);
  return <canvas ref={canvas} role="img" aria-label="ルーレット盤" />;
});
