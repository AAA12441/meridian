// 競馬観戦の効果音（Web Audio で合成したオリジナル。音量・ミュートは共通設定に従う）
import { sfx } from '../../sfx';

function out() { return sfx.output(); }

function note(f: number, at: number, dur: number, type: OscillatorType, gain: number, cutoff = 2400) {
  const o = out(); if (!o) return;
  const { ctx, dest } = o;
  const t0 = ctx.currentTime + at;
  const osc = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
  osc.type = type; osc.frequency.setValueAtTime(f, t0);
  lp.type = 'lowpass'; lp.frequency.value = cutoff;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.03);
  g.gain.setValueAtTime(gain, t0 + Math.max(0.04, dur - 0.08));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(lp).connect(g).connect(dest);
  osc.start(t0); osc.stop(t0 + dur + 0.05);
}
function noise(at: number, dur: number, gain: number, freq: number, q = 1, type: BiquadFilterType = 'bandpass') {
  const o = out(); if (!o) return null;
  const { ctx, dest } = o;
  const t0 = ctx.currentTime + at;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource(); src.buffer = buf;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + Math.min(0.02, dur / 3));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f).connect(g).connect(dest);
  src.start(t0);
  return g;
}

export const raceAudio = {
  /** ファンファーレ（金管風の短い旋律・約3秒） */
  fanfare(big = false) {
    const seq: [number, number, number][] = big
      ? [[392, 0, 0.18], [523, 0.2, 0.18], [659, 0.4, 0.18], [784, 0.6, 0.5], [659, 1.15, 0.18], [784, 1.35, 0.9], [523, 2.35, 0.2], [659, 2.55, 0.2], [784, 2.75, 0.2], [1047, 2.95, 1.0]]
      : [[523, 0, 0.16], [659, 0.18, 0.16], [784, 0.36, 0.4], [659, 0.8, 0.16], [784, 0.98, 0.16], [1047, 1.16, 0.9]];
    for (const [f, at, d] of seq) { note(f, at, d, 'sawtooth', 0.09, 2200); note(f / 2, at, d, 'square', 0.03, 900); }
  },
  /** ゲートが開く音 */
  gate() { noise(0, 0.16, 0.35, 1800, 0.8); note(180, 0, 0.12, 'square', 0.08, 1200); note(120, 0.03, 0.15, 'square', 0.06, 800); },
  /** 蹄の音（intensity 0〜1） */
  hoof(intensity: number) { if (intensity <= 0) return; noise(0, 0.07, 0.06 + 0.18 * intensity, 160 + Math.random() * 120, 1.2, 'lowpass'); },
  /** 歓声（level 0〜1、約1秒の塊を重ねる） */
  cheer(level: number) { if (level <= 0) return; noise(0, 1.1, 0.02 + 0.12 * level, 900 + Math.random() * 500, 0.6); noise(0.1, 1.0, 0.015 + 0.08 * level, 2200, 0.8); },
  /** ゴールの鐘 */
  goal() { note(1319, 0, 0.9, 'sine', 0.14, 6000); note(1976, 0.02, 0.7, 'sine', 0.07, 6000); },
  /** 結果確定 */
  confirm() { note(784, 0, 0.12, 'triangle', 0.1); note(1047, 0.13, 0.3, 'triangle', 0.1); },
};

// ===== 音声合成の実況（既定オフ） =====
const VOICE_KEY = 'rc-voice';
export const voiceEnabled = () => { try { return localStorage.getItem(VOICE_KEY) === '1'; } catch { return false; } };
export const setVoice = (on: boolean) => { try { localStorage.setItem(VOICE_KEY, on ? '1' : '0'); } catch { /* noop */ } if (!on) stopVoice(); };
export function speak(text: string, rate = 1.2) {
  if (!voiceEnabled() || typeof speechSynthesis === 'undefined' || sfx.volume <= 0) return;
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ja-JP'; u.rate = rate; u.volume = Math.min(1, sfx.volume + 0.2);
    const v = speechSynthesis.getVoices().find((x) => x.lang.startsWith('ja'));
    if (v) u.voice = v;
    speechSynthesis.speak(u);
  } catch { /* noop */ }
}
export function stopVoice() { try { if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel(); } catch { /* noop */ } }
