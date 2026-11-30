// 不動産の効果音（Web Audio で合成。外部音源なし）。音量・ミュートは共通設定（sfx.output）に従う
import { sfx } from '../../sfx';

function note(freq: number, at: number, dur: number, type: OscillatorType = 'sine', gain = 0.15) {
  const o = sfx.output();
  if (!o) return;
  const { ctx, dest } = o;
  const t0 = ctx.currentTime + at;
  const osc = ctx.createOscillator(), g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(dest);
  osc.start(t0); osc.stop(t0 + dur + 0.05);
}
function thump(at: number, gain = 0.4) {
  const o = sfx.output();
  if (!o) return;
  const { ctx, dest } = o;
  const t0 = ctx.currentTime + at;
  const osc = ctx.createOscillator(), g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(140, t0);
  osc.frequency.exponentialRampToValueAtTime(45, t0 + 0.18);
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
  osc.connect(g).connect(dest);
  osc.start(t0); osc.stop(t0 + 0.3);
}
function knock(at: number) {
  const o = sfx.output();
  if (!o) return;
  const { ctx, dest } = o;
  const t0 = ctx.currentTime + at;
  const len = Math.floor(ctx.sampleRate * 0.06);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 2;
  const g = ctx.createGain(); g.gain.value = 0.5;
  src.connect(f).connect(g).connect(dest);
  src.start(t0);
}

export const estateSfx = {
  /** 物件購入：判を押す音＋鐘の和音 */
  buy() { thump(0, 0.45); [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => note(f, 0.12 + i * 0.07, 0.9, 'triangle', 0.09)); note(2093, 0.45, 1.2, 'sine', 0.04); },
  /** 契約成立（売却・融資承認）：上昇する2音のファンファーレ */
  contract() { [392, 523.25].forEach((f, i) => note(f, i * 0.12, 0.25, 'square', 0.05)); [659.25, 783.99, 1046.5].forEach((f) => note(f, 0.26, 0.8, 'triangle', 0.08)); },
  /** 家賃受取：硬貨が重なる音 */
  rent() { [0, 0.07, 0.15, 0.24].forEach((t, i) => { note(2200 + i * 260, t, 0.25, 'sine', 0.07); note(3300 + i * 180, t + 0.01, 0.12, 'triangle', 0.03); }); },
  /** リフォーム開始：トンカチ */
  build() { [0, 0.16, 0.32].forEach((t) => knock(t)); note(880, 0.5, 0.4, 'triangle', 0.06); },
};
