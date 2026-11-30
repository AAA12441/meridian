// 合成の基本部品。すべて Web Audio API の発振器とノイズだけで音を作る（外部音源・サンプルなし）。
// BaseAudioContext を受け取るので、通常再生と OfflineAudioContext での事前レンダリングの両方で使える。

export type Ctx = BaseAudioContext;

// AudioBuffer はコンテキストをまたいで使えるので、サンプルレートごとに1組だけ作る
const noiseCache = new Map<number, { white: AudioBuffer; pink: AudioBuffer; brown: AudioBuffer }>();

/** 4秒分のノイズ（白・ピンク・ブラウン）を一度だけ作って使い回す */
export function noises(ctx: Ctx) {
  let n = noiseCache.get(ctx.sampleRate);
  if (n) return n;
  const len = Math.floor(ctx.sampleRate * 4);
  const mk = () => ctx.createBuffer(1, len, ctx.sampleRate);
  const white = mk(), pink = mk(), brown = mk();
  const w = white.getChannelData(0), p = pink.getChannelData(0), br = brown.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
  // 決定的な疑似乱数（毎回同じ質感にする）
  let s = 0x2f6b3c1d;
  const rnd = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) / 4294967296) * 2 - 1; };
  for (let i = 0; i < len; i++) {
    const x = rnd();
    w[i] = x;
    b0 = 0.99886 * b0 + x * 0.0555179; b1 = 0.99332 * b1 + x * 0.0750759; b2 = 0.969 * b2 + x * 0.153852;
    b3 = 0.8665 * b3 + x * 0.3104856; b4 = 0.55 * b4 + x * 0.5329522; b5 = -0.7616 * b5 - x * 0.016898;
    p[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + x * 0.5362) * 0.11; b6 = x * 0.115926;
    last = (last + 0.02 * x) / 1.02; br[i] = last * 3.5;
  }
  // ループの継ぎ目でクリックが出ないよう端を馴染ませる
  for (const d of [w, p, br]) { const f = 256; for (let i = 0; i < f; i++) { const k = i / f; d[i] = d[i] * k + d[len - f + i] * (1 - k); } }
  n = { white, pink, brown };
  noiseCache.set(ctx.sampleRate, n);
  return n;
}

const irCache = new Map<number, Map<string, AudioBuffer>>();
/** 残響用のインパルス応答を生成（指数減衰ノイズ・ステレオ） */
export function impulse(ctx: Ctx, sec = 2.2, decay = 3, bright = 1): AudioBuffer {
  const key = `${sec}:${decay}:${bright}`;
  let m = irCache.get(ctx.sampleRate);
  if (!m) { m = new Map(); irCache.set(ctx.sampleRate, m); }
  const hit = m.get(key);
  if (hit) return hit;
  const len = Math.floor(ctx.sampleRate * sec);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  let s = 0x1234567;
  const rnd = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) / 4294967296) * 2 - 1; };
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const x = rnd();
      lp += (x - lp) * Math.min(1, 0.15 + bright * 0.6 * (1 - t));
      d[i] = lp * Math.pow(1 - t, decay) * (i < 30 ? i / 30 : 1);
    }
  }
  m.set(key, buf);
  return buf;
}

export interface ToneOpt {
  f: number; t: number; dur: number; gain?: number; type?: OscillatorType;
  a?: number; rel?: number; slide?: number; detune?: number;
  lp?: number; lpEnd?: number; q?: number; hp?: number;
}

/** 発振器1つの音（減衰エンベロープ付き） */
export function tone(ctx: Ctx, out: AudioNode, o: ToneOpt) {
  const t0 = Math.max(o.t, ctx.currentTime);
  const a = o.a ?? 0.005, g = o.gain ?? 0.2, dur = Math.max(0.01, o.dur);
  const osc = ctx.createOscillator();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(o.f, t0);
  if (o.slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.slide), t0 + dur);
  if (o.detune) osc.detune.value = o.detune;
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, t0);
  env.gain.exponentialRampToValueAtTime(g, t0 + a);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  let node: AudioNode = osc;
  if (o.lp) {
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = o.q ?? 0.7;
    f.frequency.setValueAtTime(o.lp, t0);
    if (o.lpEnd) f.frequency.exponentialRampToValueAtTime(o.lpEnd, t0 + dur);
    node.connect(f); node = f;
  }
  if (o.hp) { const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = o.hp; node.connect(f); node = f; }
  node.connect(env).connect(out);
  osc.start(t0); osc.stop(t0 + dur + 0.03);
  return osc;
}

/** 持続音（アタック・サステイン・リリース） */
export function pad(ctx: Ctx, out: AudioNode, o: ToneOpt & { sus?: number }) {
  const t0 = Math.max(o.t, ctx.currentTime);
  const a = o.a ?? 0.3, rel = o.rel ?? 0.6, g = o.gain ?? 0.1;
  const osc = ctx.createOscillator();
  osc.type = o.type ?? 'sawtooth';
  osc.frequency.setValueAtTime(o.f, t0);
  if (o.detune) osc.detune.value = o.detune;
  const env = ctx.createGain();
  env.gain.setValueAtTime(0, t0);
  env.gain.linearRampToValueAtTime(g, t0 + a);
  env.gain.setValueAtTime(g * (o.sus ?? 1), t0 + Math.max(a, o.dur));
  env.gain.linearRampToValueAtTime(0, t0 + o.dur + rel);
  let node: AudioNode = osc;
  if (o.lp) {
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = o.q ?? 0.5; f.frequency.setValueAtTime(o.lp, t0);
    if (o.lpEnd) f.frequency.linearRampToValueAtTime(o.lpEnd, t0 + o.dur);
    node.connect(f); node = f;
  }
  node.connect(env).connect(out);
  osc.start(t0); osc.stop(t0 + o.dur + rel + 0.05);
}

export interface NoiseOpt {
  t: number; dur: number; gain?: number; color?: 'white' | 'pink' | 'brown';
  filter?: BiquadFilterType; freq?: number; freqEnd?: number; q?: number; a?: number; rate?: number; hold?: boolean;
}

/** ノイズの一発音（打楽器・こすれ・環境音の粒） */
export function noise(ctx: Ctx, out: AudioNode, o: NoiseOpt) {
  const t0 = Math.max(o.t, ctx.currentTime);
  const src = ctx.createBufferSource();
  src.buffer = noises(ctx)[o.color ?? 'white'];
  src.loop = true;
  if (o.rate) src.playbackRate.value = o.rate;
  const f = ctx.createBiquadFilter();
  f.type = o.filter ?? 'bandpass';
  f.frequency.setValueAtTime(o.freq ?? 2000, t0);
  if (o.freqEnd) f.frequency.exponentialRampToValueAtTime(o.freqEnd, t0 + o.dur);
  f.Q.value = o.q ?? 0.8;
  const env = ctx.createGain();
  const g = o.gain ?? 0.2, a = o.a ?? 0.002;
  env.gain.setValueAtTime(0.0001, t0);
  env.gain.exponentialRampToValueAtTime(g, t0 + a);
  if (o.hold) env.gain.setValueAtTime(g, t0 + o.dur * 0.7);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
  src.connect(f).connect(env).connect(out);
  src.start(t0, (t0 * 1.37) % 3.5); src.stop(t0 + o.dur + 0.03);
  return src;
}

/** FM 合成（エレピ・ベル・マリンバなど） */
export function fm(ctx: Ctx, out: AudioNode, o: { f: number; t: number; dur: number; gain?: number; ratio?: number; index?: number; indexDecay?: number; a?: number; type?: OscillatorType }) {
  const t0 = Math.max(o.t, ctx.currentTime);
  const car = ctx.createOscillator(), mod = ctx.createOscillator(), mg = ctx.createGain(), env = ctx.createGain();
  car.type = o.type ?? 'sine';
  car.frequency.value = o.f; mod.frequency.value = o.f * (o.ratio ?? 1);
  const idx = (o.index ?? 2) * o.f;
  mg.gain.setValueAtTime(idx, t0);
  mg.gain.exponentialRampToValueAtTime(Math.max(0.01, idx * 0.05), t0 + Math.min(o.dur, o.indexDecay ?? o.dur * 0.6));
  const g = o.gain ?? 0.15, a = o.a ?? 0.004;
  env.gain.setValueAtTime(0.0001, t0);
  env.gain.exponentialRampToValueAtTime(g, t0 + a);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
  mod.connect(mg).connect(car.frequency);
  car.connect(env).connect(out);
  car.start(t0); mod.start(t0); car.stop(t0 + o.dur + 0.03); mod.stop(t0 + o.dur + 0.03);
}

/** 左右定位 */
export function panTo(ctx: Ctx, out: AudioNode, pan: number): AudioNode {
  if (!pan) return out;
  if (typeof (ctx as any).createStereoPanner !== 'function') return out;
  const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); p.connect(out);
  return p;
}

export const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

// ===== 楽器 =====
export const inst = {
  kick(ctx: Ctx, out: AudioNode, t: number, g = 0.5) {
    tone(ctx, out, { f: 120, slide: 42, t, dur: 0.28, gain: g, type: 'sine', a: 0.002 });
    noise(ctx, out, { t, dur: 0.02, gain: g * 0.25, filter: 'lowpass', freq: 1200 });
  },
  snare(ctx: Ctx, out: AudioNode, t: number, g = 0.22) {
    noise(ctx, out, { t, dur: 0.16, gain: g, filter: 'highpass', freq: 1400, color: 'white' });
    tone(ctx, out, { f: 210, slide: 150, t, dur: 0.09, gain: g * 0.6, type: 'triangle' });
  },
  rim(ctx: Ctx, out: AudioNode, t: number, g = 0.12) {
    tone(ctx, out, { f: 1700, t, dur: 0.03, gain: g, type: 'square', lp: 3000 });
    noise(ctx, out, { t, dur: 0.025, gain: g * 0.6, filter: 'bandpass', freq: 3200, q: 3 });
  },
  hat(ctx: Ctx, out: AudioNode, t: number, g = 0.06, open = false) {
    noise(ctx, out, { t, dur: open ? 0.22 : 0.045, gain: g, filter: 'highpass', freq: 7000 });
  },
  shaker(ctx: Ctx, out: AudioNode, t: number, g = 0.035) {
    noise(ctx, out, { t, dur: 0.07, gain: g, filter: 'bandpass', freq: 6000, q: 1.2, a: 0.02 });
  },
  brush(ctx: Ctx, out: AudioNode, t: number, g = 0.03, dur = 0.25) {
    noise(ctx, out, { t, dur, gain: g, filter: 'bandpass', freq: 3500, q: 0.6, a: dur * 0.4, color: 'pink' });
  },
  bass(ctx: Ctx, out: AudioNode, n: number, t: number, dur: number, g = 0.22, bright = 600) {
    tone(ctx, out, { f: midi(n), t, dur, gain: g, type: 'triangle', a: 0.01 });
    tone(ctx, out, { f: midi(n), t, dur: dur * 0.8, gain: g * 0.35, type: 'sawtooth', lp: bright, lpEnd: 180, a: 0.008 });
  },
  sub(ctx: Ctx, out: AudioNode, n: number, t: number, dur: number, g = 0.22) {
    pad(ctx, out, { f: midi(n), t, dur, gain: g, type: 'sine', a: 0.02, rel: 0.08 });
  },
  epiano(ctx: Ctx, out: AudioNode, n: number, t: number, dur: number, g = 0.08) {
    fm(ctx, out, { f: midi(n), t, dur: dur + 0.45, gain: g, ratio: 1, index: 1.6, indexDecay: 0.35 });
    fm(ctx, out, { f: midi(n), t, dur: 0.18, gain: g * 0.25, ratio: 14, index: 0.5, indexDecay: 0.05 });
  },
  piano(ctx: Ctx, out: AudioNode, n: number, t: number, dur: number, g = 0.08) {
    const f = midi(n);
    tone(ctx, out, { f, t, dur: dur + 0.7, gain: g, type: 'triangle', lp: 3200, lpEnd: 600 });
    tone(ctx, out, { f: f * 2, t, dur: dur + 0.3, gain: g * 0.3, type: 'sine' });
  },
  bell(ctx: Ctx, out: AudioNode, n: number, t: number, dur = 1.2, g = 0.06) {
    fm(ctx, out, { f: midi(n), t, dur, gain: g, ratio: 3.5, index: 2.2, indexDecay: dur * 0.5 });
  },
  marimba(ctx: Ctx, out: AudioNode, n: number, t: number, g = 0.09) {
    fm(ctx, out, { f: midi(n), t, dur: 0.5, gain: g, ratio: 4, index: 1.2, indexDecay: 0.06 });
  },
  pluck(ctx: Ctx, out: AudioNode, n: number, t: number, dur = 0.4, g = 0.07) {
    tone(ctx, out, { f: midi(n), t, dur, gain: g, type: 'sawtooth', lp: 3000, lpEnd: 300, a: 0.002 });
  },
  vibes(ctx: Ctx, out: AudioNode, n: number, t: number, dur = 1.5, g = 0.06) {
    fm(ctx, out, { f: midi(n), t, dur, gain: g, ratio: 4, index: 0.6, indexDecay: 0.2 });
    tone(ctx, out, { f: midi(n), t, dur, gain: g * 0.6, type: 'sine' });
  },
  padChord(ctx: Ctx, out: AudioNode, notes: number[], t: number, dur: number, g = 0.03, lp = 1400, type: OscillatorType = 'sawtooth') {
    for (const n of notes) {
      pad(ctx, out, { f: midi(n), t, dur, gain: g, type, a: Math.min(0.8, dur * 0.3), rel: 0.9, lp, detune: -7 });
      pad(ctx, out, { f: midi(n), t, dur, gain: g, type, a: Math.min(0.8, dur * 0.3), rel: 0.9, lp, detune: 7 });
    }
  },
  organ(ctx: Ctx, out: AudioNode, notes: number[], t: number, dur: number, g = 0.03) {
    for (const n of notes) {
      pad(ctx, out, { f: midi(n), t, dur, gain: g, type: 'sine', a: 0.02, rel: 0.12 });
      pad(ctx, out, { f: midi(n + 12), t, dur, gain: g * 0.5, type: 'sine', a: 0.02, rel: 0.12 });
    }
  },
  strings(ctx: Ctx, out: AudioNode, notes: number[], t: number, dur: number, g = 0.025) {
    for (const n of notes) {
      pad(ctx, out, { f: midi(n), t, dur, gain: g, type: 'sawtooth', a: dur * 0.35, rel: 1.2, lp: 2200, detune: -5 });
      pad(ctx, out, { f: midi(n), t, dur, gain: g, type: 'sawtooth', a: dur * 0.35, rel: 1.2, lp: 2200, detune: 6 });
    }
  },
  brass(ctx: Ctx, out: AudioNode, n: number, t: number, dur: number, g = 0.07) {
    pad(ctx, out, { f: midi(n), t, dur, gain: g, type: 'sawtooth', a: 0.04, rel: 0.12, lp: 900, lpEnd: 2600, q: 1.2 });
    pad(ctx, out, { f: midi(n) * 1.003, t, dur, gain: g * 0.6, type: 'sawtooth', a: 0.05, rel: 0.12, lp: 900, lpEnd: 2400 });
  },
  lead(ctx: Ctx, out: AudioNode, n: number, t: number, dur: number, g = 0.05, type: OscillatorType = 'square') {
    pad(ctx, out, { f: midi(n), t, dur, gain: g, type, a: 0.01, rel: 0.1, lp: 2400 });
  },
};
