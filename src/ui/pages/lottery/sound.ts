// 宝くじ用の効果音（Web Audio で合成。外部音源なし）
import { sfx } from '../../sfx';

function noiseBuf(ctx: AudioContext, dur: number) {
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

/** 抽選ドラムの回転音（ラチェットのカチカチ音が徐々にゆっくりになる） */
export function drumSound(durSec: number) {
  const o = sfx.output();
  if (!o) return;
  const { ctx, dest } = o;
  const t0 = ctx.currentTime;
  // 低い回転ノイズ
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf(ctx, durSec);
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass'; f.frequency.value = 420;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(0.18, t0 + 0.15);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + durSec);
  src.connect(f).connect(g).connect(dest);
  src.start(t0);
  // カチカチ
  let t = 0, gap = 0.035;
  while (t < durSec - 0.05) {
    click(ctx, dest, t0 + t, 2600, 0.06);
    t += gap;
    gap *= 1.045;
  }
}

function click(ctx: AudioContext, dest: AudioNode, at: number, freq: number, gain: number) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf(ctx, 0.012);
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 6;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + 0.03);
  src.connect(f).connect(g).connect(dest);
  src.start(at);
}

/** 数字ドラムが止まる音 */
export function stopSound() {
  const o = sfx.output();
  if (!o) return;
  const { ctx, dest } = o;
  const t0 = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(880, t0);
  osc.frequency.exponentialRampToValueAtTime(660, t0 + 0.12);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(0.22, t0 + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);
  osc.connect(g).connect(dest);
  osc.start(t0); osc.stop(t0 + 0.2);
  click(ctx, dest, t0, 1800, 0.2);
}

/** 抽選機の中でボールが転がる音 */
export function rollSound(durSec: number) {
  const o = sfx.output();
  if (!o) return;
  const { ctx, dest } = o;
  const t0 = ctx.currentTime;
  for (let t = 0; t < durSec; t += 0.05 + Math.random() * 0.07) click(ctx, dest, t0 + t, 900 + Math.random() * 1400, 0.03 + Math.random() * 0.04);
}

/** ボールが出口から出る音（木琴のようなコツン） */
export function ballSound(bonus = false) {
  const o = sfx.output();
  if (!o) return;
  const { ctx, dest } = o;
  const t0 = ctx.currentTime;
  for (const [freq, at] of [[bonus ? 1320 : 990, 0], [bonus ? 1760 : 1320, 0.07]] as const) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t0 + at);
    g.gain.exponentialRampToValueAtTime(0.25, t0 + at + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + 0.25);
    osc.connect(g).connect(dest);
    osc.start(t0 + at); osc.stop(t0 + at + 0.3);
  }
  click(ctx, dest, t0, 3000, 0.12);
}

/** スクラッチを削る音（短いザッという音。連続して呼ぶ） */
let lastScratch = 0;
export function scratchSound() {
  const now = performance.now();
  if (now - lastScratch < 55) return;
  lastScratch = now;
  const o = sfx.output();
  if (!o) return;
  const { ctx, dest } = o;
  const t0 = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf(ctx, 0.07);
  const f = ctx.createBiquadFilter();
  f.type = 'highpass'; f.frequency.value = 2500 + Math.random() * 1500;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.09, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.07);
  src.connect(f).connect(g).connect(dest);
  src.start(t0);
}
