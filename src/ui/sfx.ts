// 効果音はすべて Web Audio API で合成（外部音源なし＝ライセンス問題なし）
type Name = 'click' | 'chip' | 'trade' | 'coin' | 'tick' | 'reel' | 'win' | 'bigwin' | 'rank' | 'achieve' | 'card' | 'lose' | 'spin' | 'error';

class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private vol = 0.6;
  theme: string = 'bell';

  private ensure(): AudioContext | null {
    if (this.vol <= 0) return null;
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || (window as any).webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.vol * 0.5;
        this.master.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return this.ctx;
    } catch { return null; }
  }

  /** 追加の効果音を自作するための出力先（音量設定・ミュートが反映される）。ミュート時は null */
  output(): { ctx: AudioContext; dest: AudioNode } | null {
    const ctx = this.ensure();
    return ctx && this.master ? { ctx, dest: this.master } : null;
  }
  get volume() { return this.vol; }

  setVolume(v: number) {
    this.vol = v;
    if (this.master) this.master.gain.value = v * 0.5;
  }

  private tone(freq: number, dur: number, type: OscillatorType = 'sine', gain = 0.3, at = 0, slide?: number) {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    const t0 = ctx.currentTime + at;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(this.master);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  }

  private noise(dur: number, gain = 0.2, at = 0, freq = 2000) {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    const t0 = ctx.currentTime + at;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(f).connect(g).connect(this.master);
    src.start(t0);
  }

  play(name: Name) {
    if (this.vol <= 0) return;
    const th = this.theme;
    switch (name) {
      case 'click': this.tone(1400, 0.04, 'triangle', 0.08); break;
      case 'chip': this.noise(0.05, 0.35, 0, 3200); this.tone(2400, 0.05, 'triangle', 0.08, 0.01); break;
      case 'card': this.noise(0.07, 0.3, 0, 1800); break;
      case 'trade': this.tone(880, 0.09, 'triangle', 0.18); this.tone(1320, 0.16, 'sine', 0.14, 0.07); break;
      case 'coin': [0, 0.06, 0.12].forEach((t, i) => this.tone(1800 + i * 400, 0.18, 'sine', 0.12, t)); break;
      case 'tick': this.tone(2600, 0.015, 'square', 0.03); break;
      case 'spin': this.noise(0.4, 0.06, 0, 600); break;
      case 'reel':
        if (th === 'synth') this.tone(220, 0.08, 'square', 0.1, 0, 110);
        else if (th === 'gong') this.tone(180, 0.18, 'sine', 0.18, 0, 160);
        else if (th === 'pad') this.tone(330, 0.12, 'sine', 0.12, 0, 260);
        else if (th === 'ticker') this.tone(900, 0.05, 'square', 0.06);
        else this.tone(520, 0.1, 'triangle', 0.14, 0, 420);
        this.noise(0.04, 0.15, 0, 900);
        break;
      case 'win': {
        const base = th === 'gong' ? 392 : th === 'synth' ? 523 : th === 'pad' ? 440 : 587;
        [0, 4, 7, 12].forEach((s, i) => this.tone(base * 2 ** (s / 12), 0.22, th === 'synth' ? 'square' : 'triangle', 0.12, i * 0.07));
        break;
      }
      case 'bigwin':
        [0, 4, 7, 12, 16, 19, 24].forEach((s, i) => this.tone(523 * 2 ** (s / 12), 0.35, 'triangle', 0.13, i * 0.08));
        [0, 0.15, 0.3, 0.45].forEach((t) => this.tone(2200 + Math.random() * 800, 0.2, 'sine', 0.08, 0.5 + t));
        break;
      case 'rank': [0, 7, 12, 16, 19].forEach((s, i) => this.tone(392 * 2 ** (s / 12), 0.6, 'sine', 0.12, i * 0.12)); break;
      case 'achieve': this.tone(784, 0.15, 'triangle', 0.12); this.tone(1175, 0.3, 'triangle', 0.12, 0.1); break;
      case 'lose': this.tone(300, 0.2, 'sine', 0.08, 0, 220); break;
      case 'error': this.tone(180, 0.12, 'square', 0.07); break;
    }
  }
}

export const sfx = new Sfx();
