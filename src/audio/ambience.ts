// 環境音：連続する層（ノイズを加工した「ざわめき」「空調」「雨」など）と、ときどき起きる出来事（ドアチャイム・レジ・チップの音）。
// パラメータ（混雑・時間帯・天気・歓声の強さなど）は実際のゲーム状態から与える。
import { audio } from './engine';
import { inst, noise, noises, tone } from './synth';
import { play } from './sounds';

export type Scene = 'store' | 'casino' | 'race' | 'raceWatch' | 'lottery' | 'office' | null;

interface Layer { src: AudioBufferSourceNode; filter: BiquadFilterNode; gain: GainNode; lfo?: OscillatorNode; extra?: AudioNode[] }

class Ambience {
  private scene: Scene = null;
  private out: GainNode | null = null;
  private layers = new Map<string, Layer>();
  private timer: ReturnType<typeof setInterval> | null = null;
  readonly p = { crowd: 0.5, night: 0, rain: 0, wind: 0.2, hoof: 0, hoofRate: 0.5, cheer: 0, busy: 0.5 };
  private lastEvt = 0;

  get current() { return this.scene; }

  set(scene: Scene) {
    if (scene === this.scene) return;
    this.teardown(1.5);
    this.scene = scene;
    if (scene) this.build();
  }

  /** 環境のパラメータを更新（値は 0〜1） */
  param(k: keyof Ambience['p'], v: number) {
    this.p[k] = Math.max(0, Math.min(1, v));
    this.applyParams();
  }

  private teardown(fade: number) {
    const ctx = audio.ctx;
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    const out = this.out, layers = [...this.layers.values()];
    this.layers.clear(); this.out = null;
    if (!ctx || !out) return;
    out.gain.cancelScheduledValues(ctx.currentTime);
    out.gain.setValueAtTime(out.gain.value, ctx.currentTime);
    out.gain.linearRampToValueAtTime(0, ctx.currentTime + fade);
    setTimeout(() => { for (const l of layers) { try { l.src.stop(); l.lfo?.stop(); } catch { /* noop */ } } try { out.disconnect(); } catch { /* noop */ } }, fade * 1000 + 200);
  }

  /** 無音から戻ったときや、アンロック後に作り直す */
  refresh() {
    const s = this.scene;
    if (!s) return;
    if (this.out && audio.out('amb')) return;
    this.teardown(0.2);
    this.scene = s;
    this.build();
  }

  private layer(id: string, color: 'white' | 'pink' | 'brown', type: BiquadFilterType, freq: number, q: number, lfoHz = 0, lfoDepth = 0) {
    const o = audio.out('amb');
    if (!o || !this.out) return;
    const { ctx } = o;
    const src = ctx.createBufferSource(); src.buffer = noises(ctx)[color]; src.loop = true;
    src.playbackRate.value = 0.97 + Math.random() * 0.06;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.value = 0;
    const l: Layer = { src, filter: f, gain: g };
    let node: AudioNode = f;
    if (lfoHz) {
      // ざわめきの抑揚：ゆっくりした揺らぎで音量を変える
      const am = ctx.createGain(); am.gain.value = 1 - lfoDepth;
      const lfo = ctx.createOscillator(); lfo.frequency.value = lfoHz; lfo.type = 'sine';
      const lg = ctx.createGain(); lg.gain.value = lfoDepth;
      lfo.connect(lg).connect(am.gain);
      f.connect(am); node = am; lfo.start(); l.lfo = lfo;
    }
    src.connect(f); node.connect(g).connect(this.out);
    src.start(0, Math.random() * 3);
    this.layers.set(id, l);
  }

  private build() {
    const o = audio.out('amb');
    if (!o) return;
    const { ctx, dest } = o;
    this.out = ctx.createGain();
    this.out.gain.setValueAtTime(0, ctx.currentTime);
    this.out.gain.linearRampToValueAtTime(1, ctx.currentTime + 2);
    this.out.connect(dest);
    const send = audio.send('amb');
    if (send) { const w = ctx.createGain(); w.gain.value = 0.25; this.out.connect(w).connect(send); }
    switch (this.scene) {
      case 'store':
        this.layer('room', 'brown', 'lowpass', 260, 0.5);
        this.layer('hum', 'pink', 'bandpass', 120, 6);
        this.layer('murmur', 'pink', 'bandpass', 700, 0.9, 0.23, 0.45);
        this.layer('murmur2', 'pink', 'bandpass', 1300, 1.2, 0.37, 0.5);
        this.layer('rain', 'white', 'highpass', 3500, 0.5, 0.11, 0.2);
        break;
      case 'casino':
        this.layer('room', 'brown', 'lowpass', 300, 0.5);
        this.layer('murmur', 'pink', 'bandpass', 650, 0.8, 0.17, 0.4);
        this.layer('murmur2', 'pink', 'bandpass', 1500, 1.1, 0.29, 0.45);
        break;
      case 'race':
      case 'raceWatch':
        this.layer('wind', 'pink', 'lowpass', 500, 0.6, 0.07, 0.6);
        this.layer('crowd', 'pink', 'bandpass', 900, 0.6, 0.13, 0.35);
        this.layer('crowd2', 'pink', 'bandpass', 2200, 0.8, 0.21, 0.4);
        if (this.scene === 'raceWatch') {
          this.layer('hoofs', 'brown', 'lowpass', 180, 1.5);
          this.hoofLfo();
        }
        break;
      case 'lottery':
        this.layer('street', 'brown', 'lowpass', 400, 0.5, 0.05, 0.4);
        this.layer('murmur', 'pink', 'bandpass', 800, 0.8, 0.19, 0.5);
        break;
      case 'office':
        this.layer('room', 'brown', 'lowpass', 220, 0.5);
        this.layer('hum', 'pink', 'bandpass', 110, 5);
        break;
    }
    this.applyParams();
    this.timer = setInterval(() => this.events(), 250);
  }

  /** 蹄のリズム：低域ノイズを速度に合わせて振幅変調する */
  private hoofLfo() {
    const l = this.layers.get('hoofs');
    const ctx = audio.ctx;
    if (!l || !ctx) return;
    const am = ctx.createGain(); am.gain.value = 0.2;
    const lfo = ctx.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 9;
    const lg = ctx.createGain(); lg.gain.value = 0.8;
    lfo.connect(lg).connect(am.gain);
    l.filter.disconnect(); l.filter.connect(am).connect(l.gain);
    lfo.start(); l.lfo = lfo;
  }

  private set1(id: string, v: number, tc = 0.4) {
    const l = this.layers.get(id), ctx = audio.ctx;
    if (l && ctx) l.gain.gain.setTargetAtTime(v, ctx.currentTime, tc);
  }

  private applyParams() {
    const p = this.p;
    switch (this.scene) {
      case 'store':
        this.set1('room', 0.25);
        this.set1('hum', 0.12 + p.night * 0.12);
        this.set1('murmur', 0.03 + p.crowd * 0.2 * (1 - p.night * 0.6));
        this.set1('murmur2', 0.015 + p.crowd * 0.09 * (1 - p.night * 0.6));
        this.set1('rain', p.rain * 0.14);
        break;
      case 'casino':
        this.set1('room', 0.22); this.set1('murmur', 0.16); this.set1('murmur2', 0.07);
        break;
      case 'race':
      case 'raceWatch': {
        const crowd = 0.06 + p.crowd * 0.12 + p.cheer * 0.45;
        this.set1('wind', 0.05 + p.wind * 0.12, 0.8);
        this.set1('crowd', crowd, p.cheer > 0.3 ? 0.2 : 0.6);
        this.set1('crowd2', crowd * 0.5 + p.cheer * 0.15, p.cheer > 0.3 ? 0.2 : 0.6);
        const l = this.layers.get('hoofs'), ctx = audio.ctx;
        if (l && ctx) {
          // 速さで足音の間隔、近さ（hoof）で音量と明るさが変わる
          l.gain.gain.setTargetAtTime(p.hoof * 0.9, ctx.currentTime, 0.12);
          l.filter.frequency.setTargetAtTime(120 + p.hoof * 260, ctx.currentTime, 0.2);
          l.lfo?.frequency.setTargetAtTime(5 + p.hoofRate * 9, ctx.currentTime, 0.2);
        }
        break;
      }
      case 'lottery':
        this.set1('street', 0.2); this.set1('murmur', 0.06 + p.crowd * 0.08);
        break;
      case 'office':
        this.set1('room', 0.16); this.set1('hum', 0.06);
        break;
    }
  }

  /** ときどき起きる出来事（頻度は混雑・時間帯で変わる） */
  private events() {
    const o = audio.out('amb');
    if (!o) return;
    const p = this.p, r = Math.random(), now = performance.now();
    switch (this.scene) {
      case 'store': {
        const rate = (0.04 + p.crowd * 0.16) * (1 - p.night * 0.7); // 0.25秒あたりの確率
        if (r < rate * 0.25) play('cv.door', { gain: 0.6, pan: -0.5 + Math.random() * 0.3 });
        else if (r < rate) { const n = 1 + Math.floor(Math.random() * 3); for (let i = 0; i < n; i++) play('cv.scan', { gain: 0.5, pan: 0.3, delay: i * 0.45 }); if (Math.random() < 0.3) play('cv.drawer', { gain: 0.5, pan: 0.35, delay: n * 0.45 + 0.2 }); }
        else if (r < rate * 1.5) this.footsteps(o.ctx, 0.4 + p.crowd * 0.4);
        break;
      }
      case 'casino':
        if (r < 0.1) play('cs.chips', { gain: 0.25, pan: Math.random() * 1.6 - 0.8 });
        else if (r < 0.13 && now - this.lastEvt > 3000) {
          // 遠くの台の電子音（ごく小さく。プレイヤーの勝敗とは無関係）
          this.lastEvt = now;
          const t = o.ctx.currentTime, base = 79 + Math.floor(Math.random() * 5);
          const g = o.ctx.createGain(); g.gain.value = 0.12; g.connect(o.dest);
          const lp = o.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800; lp.connect(g);
          [0, 4, 7].forEach((s, i) => inst.marimba(o.ctx, lp, base + s, t + i * 0.08, 0.05));
        }
        break;
      case 'race':
        if (r < 0.03) this.pa(o.ctx, o.dest);
        break;
      case 'lottery':
        if (r < 0.04) play('lt.buy', { gain: 0.15, pan: Math.random() - 0.5 });
        break;
    }
  }

  private footsteps(ctx: AudioContext, g: number) {
    const dest = this.out; if (!dest) return;
    const t = ctx.currentTime, pan = Math.random() * 2 - 1;
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (p) { p.pan.value = pan; p.connect(dest); }
    for (let i = 0; i < 4; i++) noise(ctx, p ?? dest, { t: t + i * 0.42, dur: 0.06, gain: 0.03 * g, filter: 'bandpass', freq: 500 + Math.random() * 200, q: 1.5 });
  }

  /** 場内放送の気配（言葉にならない、遠いチャイムのみ） */
  private pa(ctx: AudioContext, dest: AudioNode) {
    const t = ctx.currentTime;
    const lp = ctx.createBiquadFilter(); lp.type = 'bandpass'; lp.frequency.value = 1200; lp.Q.value = 0.8; lp.connect(dest);
    tone(ctx, lp, { f: 988, t, dur: 0.5, gain: 0.03, type: 'sine' }); tone(ctx, lp, { f: 784, t: t + 0.3, dur: 0.6, gain: 0.03, type: 'sine' });
  }
}

export const ambience = new Ambience();
