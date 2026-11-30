// AudioManager：バス構成・アンロック・ダッキング・同時発音数・クールダウン・バックグラウンド処理を一元管理する。
// 音そのものは sounds.ts（効果音）・music.ts（BGM）・ambience.ts（環境音）・voice.ts（実況）が担当する。
import { signal } from '@preact/signals';
import { impulse } from './synth';
import { audioSettings, saveAudioSettings, type AudioSettings, type BusId } from './settings';

export type AudioState = 'locked' | 'running' | 'suspended' | 'unsupported';

const BUSES: BusId[] = ['bgm', 'ui', 'sfx', 'amb', 'notify', 'voice'];
/**
 * バスごとの基準ゲイン。素材は norm.ts で BGM＝RMS -27dBFS、効果音＝ピーク -19dBFS 前後にそろえてあり、
 * 既定の音量設定で出力が BGM 約 -26dBFS RMS・効果音ピーク約 -14dBFS・通知 約 -15dBFS・環境音 約 -35dBFS になるよう決めている。
 */
const BUS_TRIM: Record<BusId, number> = { bgm: 2.2, ui: 4.0, sfx: 5.0, amb: 1.0, notify: 5.0, voice: 1 };

class AudioManager {
  ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private bus = {} as Record<BusId, GainNode>;
  private duckNode = {} as Record<BusId, GainNode>;
  private ducks = new Map<string, { buses: BusId[]; amount: number }>();
  /** BGM・環境音の残響センド */
  reverb: AudioNode | null = null;
  private revIn = {} as Record<'bgm' | 'amb' | 'sfx', GainNode>;
  readonly state = signal<AudioState>('locked');
  private cool = new Map<string, number>();
  private active = 0;
  private perKey = new Map<string, number>();
  readonly MAX_VOICES = 28;
  /** 直近に「意味のある」音を鳴らした時刻（汎用クリック音・通知音の重複防止に使う） */
  lastSpecific = 0;
  private listeners = new Set<() => void>();
  private hidden = false;
  private analyser: AnalyserNode | null = null;
  /** 直近約0.1秒の出力レベル（dBFS） */
  meter() {
    const a = this.analyser;
    if (!a) return { rmsDb: -120, peakDb: -120 };
    const d = new Float32Array(a.fftSize); a.getFloatTimeDomainData(d);
    let pk = 0, sum = 0; for (const x of d) { const v = Math.abs(x); if (v > pk) pk = v; sum += x * x; }
    const rms = Math.sqrt(sum / d.length);
    return { rmsDb: 20 * Math.log10(rms || 1e-6), peakDb: 20 * Math.log10(pk || 1e-6) };
  }

  /** 対応ブラウザか */
  get supported() { return typeof window !== 'undefined' && !!(window.AudioContext || (window as any).webkitAudioContext); }

  /** AudioContext を作る（ユーザー操作の中で呼ぶこと） */
  private create() {
    if (this.ctx || !this.supported) return;
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    let ctx: AudioContext;
    try { ctx = new AC({ latencyHint: 'interactive' }); } catch { try { ctx = new AC(); } catch { this.state.value = 'unsupported'; return; } }
    this.ctx = ctx;
    // マスター → コンプレッサー → リミッター → 出力
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.knee.value = 12; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.25;
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -3; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.1;
    this.master = ctx.createGain();
    this.master.connect(comp).connect(lim).connect(ctx.destination);
    // 出力レベルの計測用（自動テスト・設定画面のメーター）
    this.analyser = ctx.createAnalyser(); this.analyser.fftSize = 4096;
    lim.connect(this.analyser);
    for (const b of BUSES) {
      const g = ctx.createGain(), d = ctx.createGain();
      g.gain.value = 0;
      g.connect(d).connect(this.master);
      this.bus[b] = g; this.duckNode[b] = d;
    }
    // 共有リバーブ
    const conv = ctx.createConvolver();
    conv.buffer = impulse(ctx, 2.4, 3.2, 0.7);
    const revOut = ctx.createGain(); revOut.gain.value = 0.9;
    conv.connect(revOut);
    this.reverb = conv;
    // センドは各バスの音量に追従させる（apply で同じ値を設定）
    for (const b of ['bgm', 'amb', 'sfx'] as const) {
      const s = ctx.createGain(); s.gain.value = 0; s.connect(conv); this.revIn[b] = s;
    }
    revOut.connect(this.master);
    ctx.onstatechange = () => this.syncState();
    this.apply();
    this.syncState();
  }

  private syncState() {
    const c = this.ctx;
    if (!c) return;
    const st = (c.state as string) === 'running' ? 'running' : 'suspended';
    if (this.state.value !== st) { this.state.value = st; this.listeners.forEach((f) => f()); }
  }

  onState(fn: () => void) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  /** 初回のタップ・クリックで呼ぶ。iOS・Android の自動再生制限を解除する */
  unlock() {
    if (!this.supported) { this.state.value = 'unsupported'; return; }
    this.create();
    const c = this.ctx;
    if (!c) return;
    try {
      // iOS：消音スイッチがオンでも Web Audio を鳴らせるようにする（Safari 16.4 以降）
      const nav = navigator as any;
      if (nav.audioSession && nav.audioSession.type !== 'playback') nav.audioSession.type = 'playback';
    } catch { /* noop */ }
    if (c.state !== 'running') void c.resume().then(() => this.syncState()).catch(() => { /* noop */ });
    // 無音を1サンプル鳴らして出力経路を確実に開く（古い iOS 対策）
    try {
      const b = c.createBuffer(1, 1, c.sampleRate);
      const s = c.createBufferSource(); s.buffer = b; s.connect(c.destination); s.start(0);
    } catch { /* noop */ }
    this.syncState();
  }

  get running() { return !!this.ctx && this.ctx.state === 'running'; }

  /** 実効音量（マスター × バス）。ミュート時は 0 */
  level(b: BusId, s: AudioSettings = audioSettings.value) {
    if (s.muteAll) return 0;
    if (b === 'bgm' && s.muteBgm) return 0;
    return s.master * s[b];
  }

  /** 設定値をミキサーへ反映する */
  apply() {
    const c = this.ctx;
    if (!c || !this.master) return;
    const s = audioSettings.value;
    const now = c.currentTime;
    const silent = this.hidden && !s.background;
    this.master.gain.setTargetAtTime(s.muteAll || silent ? 0 : 1, now, 0.05);
    for (const b of BUSES) {
      const v = s.muteAll ? 0 : b === 'bgm' && s.muteBgm ? 0 : s[b] * s.master;
      // 人の耳に合わせて二乗カーブにする
      const g = v * v * BUS_TRIM[b];
      this.bus[b].gain.setTargetAtTime(g, now, 0.06);
      if (b === 'bgm' || b === 'amb' || b === 'sfx') {
        let m = 1;
        for (const d of this.ducks.values()) if (d.buses.includes(b)) m = Math.min(m, d.amount);
        this.revIn[b].gain.setTargetAtTime(g * m, now, 0.06);
      }
    }
  }

  setSettings(patch: Partial<AudioSettings>) {
    audioSettings.value = { ...audioSettings.value, ...patch };
    saveAudioSettings();
    this.apply();
  }

  /** バスへの出力先。鳴らす必要がない（未アンロック・ミュート・音量0）なら null */
  out(b: BusId): { ctx: AudioContext; dest: AudioNode } | null {
    const c = this.ctx;
    if (!c || c.state === 'closed') return null;
    if (this.level(b) <= 0.001) return null;
    if (this.hidden && !audioSettings.value.background) return null;
    if (c.state !== 'running') { void c.resume().catch(() => { /* noop */ }); }
    return { ctx: c, dest: this.bus[b] };
  }

  /** 残響センド（BGM・環境音・効果音用） */
  send(b: 'bgm' | 'amb' | 'sfx'): AudioNode | null { return this.ctx ? this.revIn[b] ?? null : null; }

  /** 同じ音の連打を抑える。鳴らしてよければ true */
  cooldown(key: string, ms: number) {
    if (ms <= 0) return true;
    const now = performance.now();
    const last = this.cool.get(key) ?? -1e9;
    if (now - last < ms) return false;
    this.cool.set(key, now);
    return true;
  }

  /** 同時発音数の管理。発音できるなら解放用の関数を返す */
  voice(key: string, maxPerKey: number, dur: number): boolean {
    if (this.active >= this.MAX_VOICES) return false;
    const n = this.perKey.get(key) ?? 0;
    if (n >= maxPerKey) return false;
    this.active++; this.perKey.set(key, n + 1);
    setTimeout(() => { this.active = Math.max(0, this.active - 1); this.perKey.set(key, Math.max(0, (this.perKey.get(key) ?? 1) - 1)); }, Math.max(30, dur * 1000));
    return true;
  }

  get activeVoices() { return this.active; }

  /** ダッキング：実況などの間、指定バスの音量を一時的に下げる */
  duck(id: string, buses: BusId[], amount: number) {
    this.ducks.set(id, { buses, amount });
    this.applyDucks(0.08);
  }
  unduck(id: string) {
    if (!this.ducks.delete(id)) return;
    this.applyDucks(0.35);
  }
  private applyDucks(tc: number) {
    const c = this.ctx;
    if (!c) return;
    for (const b of BUSES) {
      let m = 1;
      for (const d of this.ducks.values()) if (d.buses.includes(b)) m = Math.min(m, d.amount);
      this.duckNode[b].gain.setTargetAtTime(m, c.currentTime, tc);
    }
    this.apply();
  }

  /** 画面の表示状態（タブ切替・ロック画面）の変化 */
  setHidden(h: boolean) {
    this.hidden = h;
    const c = this.ctx;
    if (!c) return;
    const bg = audioSettings.value.background;
    this.apply();
    if (h && !bg) {
      // フェードしてから停止（CPU・電池を使わない）
      setTimeout(() => { if (this.hidden && !audioSettings.value.background && c.state === 'running') void c.suspend().then(() => this.syncState()).catch(() => { /* noop */ }); }, 250);
    } else if (!h && c.state !== 'running') {
      void c.resume().then(() => this.syncState()).catch(() => { /* noop */ });
    }
  }
  get isHidden() { return this.hidden; }
}

export const audio = new AudioManager();
