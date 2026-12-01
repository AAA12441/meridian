// 効果音の登録表。ID ごとにバス・長さ・クールダウン・同時発音数・音程の揺らぎを持つ。
// よく鳴る音は初回に OfflineAudioContext で一度だけレンダリングしてキャッシュし、以後はバッファ再生にする。
import { audio } from './engine';
import { fm, inst, midi, noise, noises as noisesFor, panTo, tone, type Ctx } from './synth';
import type { BusId } from './settings';
import { SFX_NORM } from './norm';

type Build = (c: Ctx, out: AudioNode, t: number) => void;
export interface SfxDef {
  bus: BusId;
  /** 長さ（秒）。レンダリング長と発音数の解放に使う */
  len: number;
  build: Build;
  /** 同じ ID を続けて鳴らせる最短間隔（ms） */
  cool?: number;
  /** 同じ ID の同時発音数 */
  max?: number;
  /** 音程のランダムな揺らぎ（半音） */
  vary?: number;
  /** 事前レンダリングしてキャッシュする（短くよく鳴る音） */
  cache?: boolean;
  /** 残響の量 0〜1 */
  rev?: number;
  /** 正規化用の音量係数 */
  gain?: number;
}

const R: Record<string, SfxDef> = {};
const def = (id: string, d: SfxDef) => { R[id] = d; };

// ===== UI =====
def('ui.click', { bus: 'ui', len: 0.06, cool: 35, max: 3, vary: 0.3, cache: true, build: (c, o, t) => {
  tone(c, o, { f: 1750, t, dur: 0.035, gain: 0.12, type: 'triangle' });
  noise(c, o, { t, dur: 0.012, gain: 0.05, filter: 'highpass', freq: 5000 });
} });
def('ui.tab', { bus: 'ui', len: 0.12, cool: 60, max: 2, cache: true, build: (c, o, t) => {
  tone(c, o, { f: 1180, t, dur: 0.05, gain: 0.08, type: 'sine' });
  tone(c, o, { f: 1580, t: t + 0.035, dur: 0.07, gain: 0.07, type: 'sine' });
} });
def('ui.page', { bus: 'ui', len: 0.26, cool: 120, max: 1, cache: true, rev: 0.15, build: (c, o, t) => {
  noise(c, o, { t, dur: 0.22, gain: 0.05, filter: 'bandpass', freq: 500, freqEnd: 2600, q: 0.9, a: 0.08, color: 'pink' });
  tone(c, o, { f: 523, t: t + 0.05, dur: 0.16, gain: 0.035, type: 'sine' });
} });
def('ui.menu_open', { bus: 'ui', len: 0.25, cool: 80, max: 1, cache: true, build: (c, o, t) => {
  inst.marimba(c, o, 76, t, 0.08); inst.marimba(c, o, 83, t + 0.05, 0.07);
} });
def('ui.menu_close', { bus: 'ui', len: 0.25, cool: 80, max: 1, cache: true, build: (c, o, t) => {
  inst.marimba(c, o, 83, t, 0.06); inst.marimba(c, o, 76, t + 0.05, 0.06);
} });
def('ui.modal_open', { bus: 'ui', len: 0.35, cool: 100, max: 1, cache: true, rev: 0.2, build: (c, o, t) => {
  noise(c, o, { t, dur: 0.12, gain: 0.035, filter: 'bandpass', freq: 900, freqEnd: 2400, a: 0.05, color: 'pink' });
  fm(c, o, { f: midi(81), t: t + 0.04, dur: 0.3, gain: 0.06, ratio: 2, index: 0.8 });
} });
def('ui.modal_close', { bus: 'ui', len: 0.25, cool: 100, max: 1, cache: true, build: (c, o, t) => {
  noise(c, o, { t, dur: 0.1, gain: 0.03, filter: 'bandpass', freq: 2000, freqEnd: 700, a: 0.03, color: 'pink' });
  fm(c, o, { f: midi(74), t: t + 0.02, dur: 0.18, gain: 0.04, ratio: 2, index: 0.6 });
} });
def('ui.confirm', { bus: 'ui', len: 0.35, cool: 60, max: 2, cache: true, build: (c, o, t) => {
  inst.marimba(c, o, 84, t, 0.09); inst.marimba(c, o, 91, t + 0.07, 0.08);
} });
def('ui.cancel', { bus: 'ui', len: 0.3, cool: 60, max: 2, cache: true, build: (c, o, t) => {
  tone(c, o, { f: midi(79), t, dur: 0.09, gain: 0.06, type: 'triangle' });
  tone(c, o, { f: midi(74), t: t + 0.07, dur: 0.12, gain: 0.05, type: 'triangle' });
} });
def('ui.error', { bus: 'ui', len: 0.32, cool: 250, max: 1, cache: true, build: (c, o, t) => {
  tone(c, o, { f: 196, t, dur: 0.11, gain: 0.08, type: 'square', lp: 900 });
  tone(c, o, { f: 185, t: t + 0.14, dur: 0.14, gain: 0.07, type: 'square', lp: 800 });
} });
def('ui.toggle_on', { bus: 'ui', len: 0.1, cool: 40, max: 2, cache: true, build: (c, o, t) => {
  tone(c, o, { f: 1400, slide: 2100, t, dur: 0.06, gain: 0.07, type: 'sine' });
} });
def('ui.toggle_off', { bus: 'ui', len: 0.1, cool: 40, max: 2, cache: true, build: (c, o, t) => {
  tone(c, o, { f: 1700, slide: 1100, t, dur: 0.06, gain: 0.06, type: 'sine' });
} });
def('ui.save', { bus: 'ui', len: 0.5, cool: 400, max: 1, cache: true, rev: 0.2, build: (c, o, t) => {
  inst.bell(c, o, 88, t, 0.45, 0.04); tone(c, o, { f: 2637, t: t + 0.06, dur: 0.12, gain: 0.03, type: 'sine' });
} });
def('ui.purchase', { bus: 'sfx', len: 0.55, cool: 80, max: 2, cache: true, rev: 0.1, build: (c, o, t) => {
  noise(c, o, { t, dur: 0.05, gain: 0.08, filter: 'bandpass', freq: 3500, q: 2 });
  inst.bell(c, o, 93, t + 0.03, 0.4, 0.05); inst.bell(c, o, 100, t + 0.11, 0.45, 0.045);
} });
def('ui.upgrade', { bus: 'sfx', len: 0.8, cool: 200, max: 1, cache: true, rev: 0.25, build: (c, o, t) => {
  [72, 76, 79, 84].forEach((n, i) => inst.marimba(c, o, n, t + i * 0.06, 0.08));
  inst.bell(c, o, 96, t + 0.26, 0.5, 0.035);
} });
def('ui.preview', { bus: 'ui', len: 0.2, cool: 60, max: 1, cache: true, build: (c, o, t) => {
  inst.marimba(c, o, 81, t, 0.09);
} });

// ===== 通知 =====
def('nt.info', { bus: 'notify', len: 0.45, cool: 350, max: 1, cache: true, rev: 0.2, build: (c, o, t) => {
  inst.vibes(c, o, 81, t, 0.35, 0.045); inst.vibes(c, o, 88, t + 0.09, 0.35, 0.04);
} });
def('nt.good', { bus: 'notify', len: 0.55, cool: 350, max: 1, cache: true, rev: 0.2, build: (c, o, t) => {
  inst.vibes(c, o, 79, t, 0.4, 0.045); inst.vibes(c, o, 83, t + 0.08, 0.4, 0.045); inst.vibes(c, o, 86, t + 0.16, 0.45, 0.04);
} });
def('nt.bad', { bus: 'notify', len: 0.5, cool: 400, max: 1, cache: true, rev: 0.15, build: (c, o, t) => {
  inst.vibes(c, o, 76, t, 0.35, 0.04); inst.vibes(c, o, 72, t + 0.11, 0.4, 0.04);
} });
def('nt.gold', { bus: 'notify', len: 0.8, cool: 400, max: 1, cache: true, rev: 0.3, build: (c, o, t) => {
  [84, 88, 91].forEach((n, i) => inst.bell(c, o, n, t + i * 0.07, 0.6, 0.04));
} });
def('nt.tutorial', { bus: 'notify', len: 0.6, cool: 500, max: 1, cache: true, rev: 0.35, build: (c, o, t) => {
  tone(c, o, { f: midi(76), t, dur: 0.5, gain: 0.07, type: 'sine' }); tone(c, o, { f: midi(83), t: t + 0.12, dur: 0.45, gain: 0.05, type: 'sine' });
} });
def('nt.news', { bus: 'notify', len: 0.2, cool: 900, max: 1, cache: true, build: (c, o, t) => {
  tone(c, o, { f: 2093, t, dur: 0.04, gain: 0.04, type: 'square', lp: 4000 }); tone(c, o, { f: 2637, t: t + 0.06, dur: 0.05, gain: 0.035, type: 'square', lp: 4000 });
} });
def('nt.news_flash', { bus: 'notify', len: 1.2, cool: 3000, max: 1, cache: true, rev: 0.3, build: (c, o, t) => {
  // オリジナルの3音チャイム（実在する放送局のチャイムとは異なる音程・リズム）
  [[88, 0], [84, 0.22], [79, 0.44]].forEach(([n, d]) => inst.bell(c, o, n, t + d, 0.9, 0.05));
} });
def('nt.achieve', { bus: 'notify', len: 1.4, cool: 600, max: 1, cache: true, rev: 0.35, build: (c, o, t) => {
  [72, 76, 79, 84, 88].forEach((n, i) => inst.bell(c, o, n, t + i * 0.075, 1, 0.045));
  noise(c, o, { t: t + 0.35, dur: 0.8, gain: 0.015, filter: 'highpass', freq: 8000, a: 0.2 });
} });
def('nt.rank', { bus: 'notify', len: 2.6, cool: 1500, max: 1, cache: true, rev: 0.4, build: (c, o, t) => {
  // 金管風の短いオリジナル・ファンファーレ
  const seq: [number, number, number][] = [[67, 0, 0.14], [72, 0.15, 0.14], [76, 0.3, 0.14], [79, 0.45, 0.5], [76, 0.98, 0.14], [79, 1.13, 0.9]];
  for (const [n, d, l] of seq) { inst.brass(c, o, n, t + d, l, 0.05); inst.brass(c, o, n - 12, t + d, l, 0.025); }
  inst.strings(c, o, [60, 64, 67, 72], t + 0.9, 1.1, 0.012);
  [84, 88, 91, 96].forEach((n, i) => inst.bell(c, o, n, t + 1.13 + i * 0.06, 1, 0.025));
} });

// ===== 世界経済 =====
def('nt.cb', { bus: 'notify', len: 1.4, cool: 2500, max: 1, cache: true, rev: 0.4, build: (c, o, t) => {
  // 中央銀行の発表：低い鐘と2音
  fm(c, o, { f: midi(62), t, dur: 1.2, gain: 0.05, ratio: 2.76, index: 1.1, indexDecay: 0.6 });
  inst.vibes(c, o, 74, t + 0.25, 0.7, 0.04); inst.vibes(c, o, 81, t + 0.45, 0.8, 0.035);
} });
def('nt.crisis', { bus: 'notify', len: 1.6, cool: 6000, max: 1, cache: true, rev: 0.4, build: (c, o, t) => {
  // 経済危機：低い警告音（あおらない控えめな音量）
  [0, 0.42].forEach((d) => { tone(c, o, { f: midi(50), t: t + d, dur: 0.38, gain: 0.06, type: 'triangle', lp: 900 }); tone(c, o, { f: midi(53), t: t + d, dur: 0.38, gain: 0.04, type: 'triangle', lp: 900 }); });
  inst.strings(c, o, [50, 53, 57], t + 0.1, 1.0, 0.008);
} });
def('nt.tech', { bus: 'notify', len: 1.1, cool: 3000, max: 1, cache: true, rev: 0.35, build: (c, o, t) => {
  // 技術革新：きらめく上昇音
  [76, 81, 86, 91, 95].forEach((n, i) => inst.bell(c, o, n, t + i * 0.06, 0.6, 0.03));
} });
def('nt.ipo', { bus: 'notify', len: 0.9, cool: 3000, max: 1, cache: true, rev: 0.3, build: (c, o, t) => {
  inst.marimba(c, o, 72, t, 0.07); inst.marimba(c, o, 79, t + 0.08, 0.07); inst.bell(c, o, 88, t + 0.18, 0.6, 0.035);
} });
def('nt.govt', { bus: 'notify', len: 0.8, cool: 3000, max: 1, cache: true, rev: 0.3, build: (c, o, t) => {
  inst.vibes(c, o, 69, t, 0.5, 0.04); inst.vibes(c, o, 76, t + 0.14, 0.6, 0.035);
} });

// ===== 株式 =====
def('st.order', { bus: 'sfx', len: 0.18, cool: 120, max: 2, cache: true, build: (c, o, t) => {
  noise(c, o, { t, dur: 0.02, gain: 0.08, filter: 'bandpass', freq: 3000, q: 2 });
  tone(c, o, { f: 1320, t: t + 0.03, dur: 0.08, gain: 0.06, type: 'triangle' });
} });
def('st.buy', { bus: 'sfx', len: 0.45, cool: 150, max: 2, cache: true, rev: 0.1, build: (c, o, t) => {
  tone(c, o, { f: 660, slide: 990, t, dur: 0.12, gain: 0.08, type: 'triangle' });
  inst.marimba(c, o, 88, t + 0.1, 0.08); inst.marimba(c, o, 95, t + 0.17, 0.06);
} });
def('st.sell', { bus: 'sfx', len: 0.45, cool: 150, max: 2, cache: true, rev: 0.1, build: (c, o, t) => {
  tone(c, o, { f: 990, slide: 700, t, dur: 0.12, gain: 0.07, type: 'triangle' });
  inst.marimba(c, o, 86, t + 0.1, 0.08); inst.marimba(c, o, 81, t + 0.17, 0.06);
} });
def('st.limit_fill', { bus: 'sfx', len: 0.5, cool: 200, max: 2, cache: true, rev: 0.15, build: (c, o, t) => {
  inst.bell(c, o, 91, t, 0.4, 0.04); inst.bell(c, o, 98, t + 0.09, 0.45, 0.035);
} });
def('st.stop_fill', { bus: 'sfx', len: 0.45, cool: 200, max: 2, cache: true, build: (c, o, t) => {
  [0, 0.09, 0.18].forEach((d) => tone(c, o, { f: 1046, t: t + d, dur: 0.06, gain: 0.05, type: 'square', lp: 2500 }));
} });
def('st.cancel', { bus: 'sfx', len: 0.25, cool: 120, max: 1, cache: true, build: (c, o, t) => {
  noise(c, o, { t, dur: 0.12, gain: 0.05, filter: 'bandpass', freq: 2600, freqEnd: 900, a: 0.02, color: 'pink' });
  tone(c, o, { f: 700, slide: 520, t: t + 0.04, dur: 0.1, gain: 0.05, type: 'triangle' });
} });
def('st.dividend', { bus: 'sfx', len: 0.8, cool: 600, max: 1, cache: true, rev: 0.2, build: (c, o, t) => {
  [0, 0.06, 0.13, 0.21, 0.3].forEach((d, i) => { tone(c, o, { f: 2300 + ((i * 337) % 900), t: t + d, dur: 0.22, gain: 0.05, type: 'sine' }); noise(c, o, { t: t + d, dur: 0.02, gain: 0.03, filter: 'highpass', freq: 6000 }); });
} });
def('st.earnings', { bus: 'notify', len: 0.6, cool: 1500, max: 1, cache: true, rev: 0.2, build: (c, o, t) => {
  noise(c, o, { t, dur: 0.1, gain: 0.03, filter: 'bandpass', freq: 3000, freqEnd: 1500, color: 'pink' });
  inst.vibes(c, o, 84, t + 0.05, 0.4, 0.04); inst.vibes(c, o, 79, t + 0.16, 0.45, 0.035);
} });
def('st.open', { bus: 'sfx', len: 2.2, cool: 5000, max: 1, cache: true, rev: 0.45, build: (c, o, t) => {
  // 取引開始の鐘（オリジナル：非整数倍音のベル）
  [0, 0.32, 0.64].forEach((d) => { fm(c, o, { f: 1046, t: t + d, dur: 1.4, gain: 0.05, ratio: 2.76, index: 1.4, indexDecay: 0.5 }); });
} });
def('st.close', { bus: 'sfx', len: 2.4, cool: 5000, max: 1, cache: true, rev: 0.45, build: (c, o, t) => {
  [0, 0.5].forEach((d) => { fm(c, o, { f: 784, t: t + d, dur: 1.8, gain: 0.05, ratio: 2.76, index: 1.2, indexDecay: 0.6 }); });
} });
def('st.surge', { bus: 'notify', len: 0.6, cool: 8000, max: 1, cache: true, build: (c, o, t) => {
  [72, 76, 79].forEach((n, i) => tone(c, o, { f: midi(n), t: t + i * 0.07, dur: 0.16, gain: 0.05, type: 'sawtooth', lp: 2400 }));
} });
def('st.plunge', { bus: 'notify', len: 0.6, cool: 8000, max: 1, cache: true, build: (c, o, t) => {
  [79, 75, 72].forEach((n, i) => tone(c, o, { f: midi(n), t: t + i * 0.08, dur: 0.18, gain: 0.05, type: 'sawtooth', lp: 1800 }));
} });

// ===== コンビニ =====
def('cv.door', { bus: 'amb', len: 1.4, cool: 1200, max: 1, cache: true, rev: 0.25, build: (c, o, t) => {
  // 汎用の2音ドアチャイム
  fm(c, o, { f: midi(88), t, dur: 1.0, gain: 0.05, ratio: 3, index: 1, indexDecay: 0.3 });
  fm(c, o, { f: midi(84), t: t + 0.45, dur: 1.0, gain: 0.05, ratio: 3, index: 1, indexDecay: 0.3 });
} });
def('cv.scan', { bus: 'amb', len: 0.12, cool: 140, max: 2, vary: 0.2, cache: true, build: (c, o, t) => {
  tone(c, o, { f: 2790, t, dur: 0.07, gain: 0.05, type: 'sine' });
} });
def('cv.drawer', { bus: 'amb', len: 0.45, cool: 900, max: 1, cache: true, build: (c, o, t) => {
  noise(c, o, { t, dur: 0.14, gain: 0.06, filter: 'bandpass', freq: 900, q: 1.5 });
  [0.12, 0.17, 0.24].forEach((d, i) => tone(c, o, { f: 3100 + i * 300, t: t + d, dur: 0.08, gain: 0.02, type: 'sine' }));
} });
def('cv.restock', { bus: 'sfx', len: 0.5, cool: 250, max: 1, cache: true, build: (c, o, t) => {
  tone(c, o, { f: 110, slide: 70, t, dur: 0.12, gain: 0.12, type: 'sine' });
  noise(c, o, { t, dur: 0.1, gain: 0.06, filter: 'lowpass', freq: 900 });
  noise(c, o, { t: t + 0.12, dur: 0.25, gain: 0.03, filter: 'bandpass', freq: 2500, a: 0.05, color: 'pink' });
  inst.marimba(c, o, 84, t + 0.2, 0.06);
} });
def('cv.open', { bus: 'sfx', len: 1.6, cool: 1000, max: 1, cache: true, rev: 0.3, build: (c, o, t) => {
  for (let i = 0; i < 9; i++) noise(c, o, { t: t + i * 0.07 + (i % 3) * 0.013, dur: 0.05, gain: 0.05, filter: 'bandpass', freq: 1400 + (i % 4) * 300, q: 1.2 });
  [72, 76, 79, 84, 88].forEach((n, i) => inst.marimba(c, o, n, t + 0.35 + i * 0.07, 0.08));
  inst.bell(c, o, 96, t + 0.75, 0.8, 0.03);
} });
def('cv.sell', { bus: 'sfx', len: 1.0, cool: 800, max: 1, cache: true, rev: 0.25, build: (c, o, t) => {
  tone(c, o, { f: 150, slide: 80, t, dur: 0.15, gain: 0.14, type: 'sine' });
  noise(c, o, { t, dur: 0.05, gain: 0.06, filter: 'lowpass', freq: 1500 });
  [67, 72, 76].forEach((n) => inst.epiano(c, o, n, t + 0.15, 0.6, 0.04));
} });
def('cv.campaign', { bus: 'sfx', len: 0.8, cool: 600, max: 1, cache: true, rev: 0.2, build: (c, o, t) => {
  [79, 84, 88, 86, 91].forEach((n, i) => inst.marimba(c, o, n, t + i * 0.085, 0.08));
} });
def('cv.hire', { bus: 'sfx', len: 0.5, cool: 300, max: 1, cache: true, build: (c, o, t) => {
  inst.vibes(c, o, 76, t, 0.35, 0.05); inst.vibes(c, o, 81, t + 0.1, 0.4, 0.05);
} });
def('cv.equip', { bus: 'sfx', len: 0.8, cool: 400, max: 1, cache: true, build: (c, o, t) => {
  noise(c, o, { t, dur: 0.04, gain: 0.07, filter: 'bandpass', freq: 1800, q: 3 });
  tone(c, o, { f: 90, slide: 180, t: t + 0.05, dur: 0.6, gain: 0.05, type: 'sawtooth', lp: 500 });
  inst.marimba(c, o, 88, t + 0.5, 0.06);
} });

// ===== 不動産 =====
def('es.rent', { bus: 'notify', len: 0.6, cool: 1500, max: 1, cache: true, build: (c, o, t) => {
  [0, 0.07, 0.15, 0.24].forEach((d, i) => { tone(c, o, { f: 2200 + i * 260, t: t + d, dur: 0.25, gain: 0.05, type: 'sine' }); tone(c, o, { f: 3300 + i * 180, t: t + d + 0.01, dur: 0.12, gain: 0.02, type: 'triangle' }); });
} });

// ===== カジノ =====
def('cs.chip', { bus: 'sfx', len: 0.09, cool: 25, max: 4, vary: 0.8, cache: true, build: (c, o, t) => {
  noise(c, o, { t, dur: 0.04, gain: 0.16, filter: 'bandpass', freq: 3300, q: 3 });
  tone(c, o, { f: 2500, t, dur: 0.035, gain: 0.05, type: 'triangle' });
  noise(c, o, { t: t + 0.022, dur: 0.03, gain: 0.08, filter: 'bandpass', freq: 4200, q: 4 });
} });
def('cs.chips', { bus: 'sfx', len: 0.3, cool: 120, max: 2, vary: 0.4, cache: true, build: (c, o, t) => {
  [0, 0.05, 0.09, 0.15].forEach((d, i) => { noise(c, o, { t: t + d, dur: 0.035, gain: 0.12 - i * 0.015, filter: 'bandpass', freq: 3000 + i * 250, q: 3 }); });
} });
def('cs.card', { bus: 'sfx', len: 0.12, cool: 40, max: 3, vary: 0.6, cache: true, build: (c, o, t) => {
  noise(c, o, { t, dur: 0.09, gain: 0.1, filter: 'highpass', freq: 2400, freqEnd: 5000, a: 0.015, color: 'pink' });
  noise(c, o, { t: t + 0.07, dur: 0.02, gain: 0.05, filter: 'bandpass', freq: 1800, q: 2 });
} });
def('cs.shuffle', { bus: 'sfx', len: 0.7, cool: 600, max: 1, cache: true, build: (c, o, t) => {
  for (let i = 0; i < 26; i++) noise(c, o, { t: t + i * 0.022 * (1 - i / 60), dur: 0.015, gain: 0.04, filter: 'bandpass', freq: 3500 + (i % 5) * 200, q: 2 });
} });
def('cs.dice', { bus: 'sfx', len: 0.6, cool: 300, max: 1, cache: true, build: (c, o, t) => {
  [0, 0.09, 0.16, 0.25, 0.31, 0.38].forEach((d, i) => { noise(c, o, { t: t + d, dur: 0.03, gain: 0.08 - i * 0.008, filter: 'bandpass', freq: 1600 + (i % 3) * 500, q: 2.5 }); tone(c, o, { f: 140, t: t + d, dur: 0.04, gain: 0.04, type: 'sine' }); });
} });
def('cs.spin', { bus: 'sfx', len: 0.6, cool: 300, max: 1, cache: true, build: (c, o, t) => {
  noise(c, o, { t, dur: 0.5, gain: 0.05, filter: 'bandpass', freq: 500, freqEnd: 2200, q: 1, a: 0.1, color: 'pink' });
  noise(c, o, { t, dur: 0.03, gain: 0.08, filter: 'bandpass', freq: 3000, q: 3 });
} });
def('cs.ball_bounce', { bus: 'sfx', len: 0.1, cool: 40, max: 3, vary: 1.2, cache: true, build: (c, o, t) => {
  tone(c, o, { f: 3100, t, dur: 0.04, gain: 0.05, type: 'sine' });
  noise(c, o, { t, dur: 0.035, gain: 0.12, filter: 'bandpass', freq: 3800, q: 5 });
} });
/** ボールの投入（指ではじく音＋レールを走り出す音） */
def('cs.launch', { bus: 'sfx', len: 0.5, cool: 300, max: 1, cache: true, build: (c, o, t) => {
  noise(c, o, { t, dur: 0.025, gain: 0.1, filter: 'bandpass', freq: 3600, q: 4 });
  tone(c, o, { f: 2900, t, dur: 0.03, gain: 0.04, type: 'sine' });
  noise(c, o, { t: t + 0.02, dur: 0.4, gain: 0.04, filter: 'bandpass', freq: 2600, freqEnd: 3400, q: 2, a: 0.04, color: 'pink' });
} });
/** ディフレクター（金具）に当たる金属音 */
def('cs.deflector', { bus: 'sfx', len: 0.35, cool: 120, max: 2, vary: 0.6, cache: true, build: (c, o, t) => {
  noise(c, o, { t, dur: 0.02, gain: 0.14, filter: 'bandpass', freq: 4200, q: 6 });
  tone(c, o, { f: 2150, t, dur: 0.22, gain: 0.03, type: 'sine' });
  tone(c, o, { f: 3470, t, dur: 0.14, gain: 0.02, type: 'sine' });
  tone(c, o, { f: 5230, t, dur: 0.07, gain: 0.012, type: 'sine' });
} });
/** 回転盤に落ちる音（木と金属の低めのコツン） */
def('cs.drop', { bus: 'sfx', len: 0.2, cool: 120, max: 1, cache: true, build: (c, o, t) => {
  tone(c, o, { f: 620, slide: 380, t, dur: 0.06, gain: 0.07, type: 'sine' });
  noise(c, o, { t, dur: 0.03, gain: 0.1, filter: 'bandpass', freq: 2200, q: 3 });
} });
def('cs.pocket', { bus: 'sfx', len: 0.05, cool: 30, max: 2, vary: 0.5, cache: true, gain: 0.7, build: (c, o, t) => {
  noise(c, o, { t, dur: 0.02, gain: 0.07, filter: 'bandpass', freq: 2400, q: 4 });
} });
def('cs.settle', { bus: 'sfx', len: 0.3, cool: 300, max: 1, cache: true, build: (c, o, t) => {
  noise(c, o, { t, dur: 0.05, gain: 0.1, filter: 'bandpass', freq: 2000, q: 3 });
  noise(c, o, { t: t + 0.07, dur: 0.03, gain: 0.05, filter: 'bandpass', freq: 2600, q: 3 });
} });
/** 賭け金を下回る払い戻し・引き分け：祝福ではない中立の音 */
def('cs.return', { bus: 'sfx', len: 0.4, cool: 200, max: 1, cache: true, build: (c, o, t) => {
  tone(c, o, { f: midi(74), t, dur: 0.3, gain: 0.05, type: 'sine' });
} });
/** 外れ：控えめで、あおらない短い音 */
def('cs.lose', { bus: 'sfx', len: 0.3, cool: 200, max: 1, cache: true, build: (c, o, t) => {
  tone(c, o, { f: 220, slide: 190, t, dur: 0.22, gain: 0.05, type: 'sine' });
} });
def('cs.step', { bus: 'sfx', len: 0.25, cool: 120, max: 1, cache: true, build: (c, o, t) => {
  inst.marimba(c, o, 79, t, 0.07); inst.marimba(c, o, 83, t + 0.06, 0.06);
} });
def('cs.tick', { bus: 'sfx', len: 0.04, cool: 30, max: 2, cache: true, build: (c, o, t) => {
  tone(c, o, { f: 2400, t, dur: 0.015, gain: 0.03, type: 'square', lp: 4000 });
} });

// スロットのテーマ別（リール停止・当選・大当たり）
type Theme = 'bell' | 'synth' | 'pad' | 'gong' | 'ticker';
const THEMES: Theme[] = ['bell', 'synth', 'pad', 'gong', 'ticker'];
const THEME_ROOT: Record<Theme, number> = { bell: 74, synth: 72, pad: 69, gong: 67, ticker: 76 };
const THEME_SCALE: Record<Theme, number[]> = { bell: [0, 4, 7, 12], synth: [0, 3, 7, 10, 12], pad: [0, 7, 12, 14], gong: [0, 2, 7, 9, 12], ticker: [0, 4, 7, 11, 12] };
for (const th of THEMES) {
  def(`cs.reel:${th}`, { bus: 'sfx', len: 0.22, cool: 30, max: 5, vary: 0.2, cache: true, build: (c, o, t) => {
    noise(c, o, { t, dur: 0.05, gain: 0.1, filter: 'lowpass', freq: 900 });
    if (th === 'synth') tone(c, o, { f: 220, slide: 110, t, dur: 0.08, gain: 0.08, type: 'square', lp: 1200 });
    else if (th === 'gong') tone(c, o, { f: 196, slide: 170, t, dur: 0.18, gain: 0.1, type: 'sine' });
    else if (th === 'pad') tone(c, o, { f: 330, slide: 262, t, dur: 0.12, gain: 0.08, type: 'sine' });
    else if (th === 'ticker') tone(c, o, { f: 900, t, dur: 0.05, gain: 0.05, type: 'square', lp: 2500 });
    else tone(c, o, { f: 520, slide: 420, t, dur: 0.1, gain: 0.09, type: 'triangle' });
  } });
  const r = THEME_ROOT[th], sc = THEME_SCALE[th];
  const voice = (c: Ctx, o: AudioNode, n: number, t: number, g: number, d = 0.3) => {
    if (th === 'synth') inst.lead(c, o, n, t, d * 0.6, g * 0.7, 'square');
    else if (th === 'gong') inst.bell(c, o, n, t, d * 2, g);
    else if (th === 'pad') inst.vibes(c, o, n, t, d * 2, g);
    else if (th === 'ticker') inst.pluck(c, o, n, t, d, g);
    else inst.marimba(c, o, n, t, g * 1.4);
  };
  def(`cs.win:${th}`, { bus: 'sfx', len: 0.9, cool: 300, max: 1, cache: true, rev: 0.25, build: (c, o, t) => {
    sc.slice(0, 4).forEach((s, i) => voice(c, o, r + s, t + i * 0.07, 0.06));
  } });
  def(`cs.bigwin:${th}`, { bus: 'sfx', len: 2.2, cool: 800, max: 1, cache: true, rev: 0.35, build: (c, o, t) => {
    [...sc, ...sc.map((x) => x + 12)].forEach((s, i) => voice(c, o, r + s, t + i * 0.075, 0.06, 0.5));
    inst.padChord(c, o, [r - 12, r - 5, r], t + 0.5, 1.2, 0.012, 1800);
    [0, 0.18, 0.36].forEach((d, i) => inst.bell(c, o, r + 24 + sc[i % sc.length], t + 0.9 + d, 0.8, 0.025));
  } });
}

// ===== 宝くじ =====
def('lt.buy', { bus: 'sfx', len: 0.4, cool: 150, max: 1, cache: true, build: (c, o, t) => {
  noise(c, o, { t, dur: 0.12, gain: 0.05, filter: 'highpass', freq: 2600, a: 0.02, color: 'pink' });
  tone(c, o, { f: 140, slide: 90, t: t + 0.12, dur: 0.1, gain: 0.1, type: 'sine' });
  inst.marimba(c, o, 86, t + 0.18, 0.06);
} });
/** 抽選演出の終わり（当否に関係なく中立） */
def('lt.done', { bus: 'sfx', len: 0.7, cool: 400, max: 1, cache: true, rev: 0.3, build: (c, o, t) => {
  inst.vibes(c, o, 79, t, 0.6, 0.045); inst.vibes(c, o, 86, t + 0.12, 0.6, 0.04);
} });
def('lt.win', { bus: 'sfx', len: 1.0, cool: 300, max: 1, cache: true, rev: 0.3, build: (c, o, t) => {
  [72, 76, 79, 84].forEach((n, i) => inst.bell(c, o, n, t + i * 0.08, 0.8, 0.045));
} });
def('lt.bigwin', { bus: 'sfx', len: 2.4, cool: 800, max: 1, cache: true, rev: 0.4, build: (c, o, t) => {
  [72, 76, 79, 84, 88, 91, 96].forEach((n, i) => inst.bell(c, o, n, t + i * 0.08, 1, 0.045));
  inst.strings(c, o, [60, 64, 67, 72], t + 0.4, 1.4, 0.013);
} });

// ===== 競馬 =====
def('rc.bet', { bus: 'sfx', len: 0.4, cool: 150, max: 1, cache: true, build: (c, o, t) => {
  noise(c, o, { t, dur: 0.08, gain: 0.05, filter: 'bandpass', freq: 2800, q: 1, color: 'pink' });
  tone(c, o, { f: 1568, t: t + 0.06, dur: 0.08, gain: 0.05, type: 'triangle' }); tone(c, o, { f: 2093, t: t + 0.13, dur: 0.12, gain: 0.05, type: 'triangle' });
} });
def('rc.gate', { bus: 'sfx', len: 0.45, cool: 500, max: 1, cache: true, build: (c, o, t) => {
  noise(c, o, { t, dur: 0.16, gain: 0.25, filter: 'bandpass', freq: 1800, q: 0.8 });
  tone(c, o, { f: 180, t, dur: 0.12, gain: 0.08, type: 'square', lp: 1200 });
  for (let i = 0; i < 8; i++) noise(c, o, { t: t + 0.01 * i, dur: 0.04, gain: 0.08, filter: 'bandpass', freq: 2500 + i * 200, q: 4 });
} });
def('rc.goal', { bus: 'sfx', len: 1.2, cool: 1000, max: 1, cache: true, rev: 0.3, build: (c, o, t) => {
  tone(c, o, { f: 1319, t, dur: 0.9, gain: 0.1, type: 'sine' }); tone(c, o, { f: 1976, t: t + 0.02, dur: 0.7, gain: 0.05, type: 'sine' });
} });
def('rc.confirm', { bus: 'sfx', len: 0.6, cool: 500, max: 1, cache: true, rev: 0.2, build: (c, o, t) => {
  inst.marimba(c, o, 79, t, 0.08); inst.marimba(c, o, 84, t + 0.13, 0.08);
} });
// ファンファーレ（オリジナル旋律。実在する競馬団体のファンファーレは使用していない）
const FANFARE: Record<'normal' | 'big', [number, number, number][]> = {
  normal: [[72, 0, 0.16], [76, 0.18, 0.16], [79, 0.36, 0.4], [76, 0.8, 0.16], [79, 0.98, 0.16], [84, 1.16, 0.9]],
  big: [[67, 0, 0.18], [72, 0.2, 0.18], [76, 0.4, 0.18], [79, 0.6, 0.5], [76, 1.15, 0.18], [79, 1.35, 0.9], [72, 2.35, 0.2], [76, 2.55, 0.2], [79, 2.75, 0.2], [84, 2.95, 1.1]],
};
for (const k of ['normal', 'big'] as const) {
  def(`rc.fanfare:${k}`, { bus: 'sfx', len: k === 'big' ? 4.6 : 2.6, cool: 2000, max: 1, rev: 0.45, build: (c, o, t) => {
    for (const [n, d, l] of FANFARE[k]) { inst.brass(c, o, n, t + d, l, 0.06); inst.brass(c, o, n - 12, t + d, l, 0.03); inst.brass(c, o, n - 5, t + d, l, 0.018); }
    const end = FANFARE[k][FANFARE[k].length - 1];
    // 最後の音にティンパニ風の連打
    for (let i = 0; i < 10; i++) tone(c, o, { f: 98, slide: 88, t: t + end[1] - 0.4 + i * 0.04, dur: 0.12, gain: 0.04 + i * 0.006, type: 'sine' });
    inst.kick(c, o, t + end[1], 0.25);
  } });
}

// ===== 仕事・キャリア・学習（すべてオリジナルの短いモチーフ） =====
def('cr.enroll', { bus: 'sfx', len: 0.6, cool: 300, max: 1, cache: true, rev: 0.25, build: (c, o, t) => {
  // ページをめくる音＋上向きの2音
  noise(c, o, { t, dur: 0.18, gain: 0.03, filter: 'bandpass', freq: 3000, q: 0.8, a: 0.06, color: 'pink' });
  inst.bell(c, o, 79, t + 0.12, 0.5, 0.035); inst.bell(c, o, 86, t + 0.22, 0.6, 0.03);
} });
def('cr.level', { bus: 'notify', len: 0.9, cool: 800, max: 1, cache: true, rev: 0.3, build: (c, o, t) => {
  [72, 79, 84, 88].forEach((n, i) => inst.bell(c, o, n, t + i * 0.06, 0.7, 0.035));
  tone(c, o, { f: midi(96), t: t + 0.25, dur: 0.5, gain: 0.012, type: 'sine' });
} });
def('cr.course', { bus: 'notify', len: 1.3, cool: 600, max: 1, cache: true, rev: 0.35, build: (c, o, t) => {
  [67, 72, 76, 79, 84].forEach((n, i) => inst.bell(c, o, n, t + i * 0.08, 0.9, 0.04));
  inst.strings(c, o, [60, 64, 67, 72], t + 0.35, 0.8, 0.008);
} });
def('cr.cert', { bus: 'notify', len: 2.0, cool: 1200, max: 1, cache: true, rev: 0.4, build: (c, o, t) => {
  // 認定証の授与：金管の短いファンファーレ
  const seq: [number, number, number][] = [[67, 0, 0.12], [72, 0.13, 0.12], [76, 0.26, 0.12], [84, 0.4, 0.8]];
  for (const [n, d, l] of seq) inst.brass(c, o, n, t + d, l, 0.045);
  [88, 91, 96].forEach((n, i) => inst.bell(c, o, n, t + 0.42 + i * 0.07, 1, 0.025));
} });
def('cr.offer', { bus: 'notify', len: 1.2, cool: 800, max: 1, cache: true, rev: 0.35, build: (c, o, t) => {
  [[76, 0], [83, 0.12], [88, 0.24]].forEach(([n, d]) => inst.bell(c, o, n, t + d, 0.9, 0.045));
  inst.strings(c, o, [64, 71, 76], t + 0.2, 0.9, 0.01);
} });
def('cr.hired', { bus: 'notify', len: 1.8, cool: 1200, max: 1, cache: true, rev: 0.4, build: (c, o, t) => {
  // 扉が開く→明るい和音
  noise(c, o, { t, dur: 0.35, gain: 0.02, filter: 'lowpass', freq: 900, a: 0.1, color: 'brown' });
  const seq: [number, number, number][] = [[72, 0.2, 0.18], [76, 0.36, 0.18], [79, 0.52, 0.7]];
  for (const [n, d, l] of seq) { inst.brass(c, o, n, t + d, l, 0.04); inst.bell(c, o, n + 12, t + d, 0.6, 0.02); }
  inst.strings(c, o, [60, 64, 67, 72], t + 0.5, 1.1, 0.012);
} });
def('cr.promo', { bus: 'notify', len: 2.2, cool: 1500, max: 1, cache: true, rev: 0.4, build: (c, o, t) => {
  const seq: [number, number, number][] = [[65, 0, 0.14], [69, 0.15, 0.14], [72, 0.3, 0.14], [77, 0.45, 0.5], [76, 0.97, 0.12], [77, 1.1, 0.8]];
  for (const [n, d, l] of seq) { inst.brass(c, o, n, t + d, l, 0.045); inst.brass(c, o, n - 12, t + d, l, 0.02); }
  inst.kick(c, o, t + 1.1, 0.18);
} });
def('cr.pay', { bus: 'sfx', len: 0.8, cool: 1500, max: 1, cache: true, rev: 0.2, build: (c, o, t) => {
  // 通帳に記帳される音（機械的なカチカチ）＋小さなベル
  for (let i = 0; i < 5; i++) tone(c, o, { f: 1400 + i * 80, t: t + i * 0.045, dur: 0.02, gain: 0.03, type: 'square', lp: 3500 });
  inst.bell(c, o, 84, t + 0.28, 0.5, 0.035); inst.bell(c, o, 91, t + 0.36, 0.6, 0.025);
} });
def('cr.goal', { bus: 'notify', len: 1.8, cool: 1500, max: 1, cache: true, rev: 0.45, build: (c, o, t) => {
  [60, 64, 67, 72, 76, 79, 84].forEach((n, i) => inst.bell(c, o, n, t + i * 0.07, 1, 0.03));
  inst.strings(c, o, [48, 55, 60, 64, 67], t + 0.5, 1.2, 0.012);
} });
def('cr.fail', { bus: 'notify', len: 0.6, cool: 800, max: 1, cache: true, rev: 0.2, build: (c, o, t) => {
  tone(c, o, { f: midi(64), t, dur: 0.25, gain: 0.05, type: 'triangle' }); tone(c, o, { f: midi(60), t: t + 0.18, dur: 0.35, gain: 0.045, type: 'triangle' });
} });

// ===== 再生 =====
const cache = new Map<string, AudioBuffer>();
const rendering = new Set<string>();

function render(id: string, d: SfxDef, sampleRate: number) {
  if (cache.has(id) || rendering.has(id) || typeof OfflineAudioContext === 'undefined') return;
  rendering.add(id);
  try {
    const sr = Math.min(48000, sampleRate);
    const len = Math.ceil((d.len + (d.rev ? 0.6 : 0.05)) * sr);
    const oc = new OfflineAudioContext(2, len, sr);
    d.build(oc, oc.destination, 0);
    void oc.startRendering().then((buf) => { cache.set(id, buf); rendering.delete(id); }).catch(() => rendering.delete(id));
  } catch { rendering.delete(id); }
}

/** よく使う短い音を、アイドル時間に順番にレンダリングしておく */
export function preload(ids?: string[]) {
  const c = audio.ctx;
  if (!c) return;
  const list = (ids ?? Object.keys(R)).filter((id) => R[id].cache && !cache.has(id));
  const idle = (window as any).requestIdleCallback ?? ((f: () => void) => setTimeout(f, 60));
  const step = () => {
    const id = list.shift();
    if (!id) return;
    render(id, R[id], c.sampleRate);
    idle(step);
  };
  idle(step);
}

export interface PlayOpts {
  /** 左右定位 -1〜1 */
  pan?: number;
  /** 音量倍率 */
  gain?: number;
  /** 再生速度（音程） */
  rate?: number;
  /** 開始までの遅れ（秒） */
  delay?: number;
}

export function has(id: string) { return !!R[id]; }

/** 効果音を鳴らす。鳴らなかった（ミュート・クールダウン・発音数超過）なら false */
/** 直近に鳴らした（鳴らそうとした）効果音の記録。自動テストで当否の音の検証に使う */
export const playLog: { id: string; at: number; ok: boolean }[] = [];
export function play(id: string, opts: PlayOpts = {}): boolean {
  const ok = playInner(id, opts);
  playLog.push({ id, at: performance.now(), ok });
  if (playLog.length > 80) playLog.splice(0, playLog.length - 80);
  return ok;
}
function playInner(id: string, opts: PlayOpts): boolean {
  const d = R[id];
  if (!d) return false;
  if (!id.startsWith('ui.click') && !id.startsWith('ui.tab')) audio.lastSpecific = performance.now();
  const o = audio.out(d.bus);
  if (!o) return false;
  if (!audio.cooldown(id, d.cool ?? 0)) return false;
  if (!audio.voice(id, d.max ?? 3, d.len + (opts.delay ?? 0))) return false;
  const { ctx, dest } = o;
  const t = ctx.currentTime + (opts.delay ?? 0) + 0.005;
  let rate = opts.rate ?? 1;
  if (d.vary) rate *= Math.pow(2, ((Math.random() * 2 - 1) * d.vary) / 12);
  const g = ctx.createGain();
  g.gain.value = (opts.gain ?? 1) * (d.gain ?? 1) * (SFX_NORM[id] ?? 1);
  g.connect(panTo(ctx, dest, opts.pan ?? 0));
  if (d.rev) {
    const s = audio.send(d.bus === 'amb' ? 'amb' : 'sfx');
    if (s) { const sg = ctx.createGain(); sg.gain.value = d.rev * 0.5; g.connect(sg).connect(s); }
  }
  const buf = cache.get(id);
  if (buf) {
    const src = ctx.createBufferSource();
    src.buffer = buf; src.playbackRate.value = rate;
    src.connect(g); src.start(t);
    src.onended = () => { try { g.disconnect(); } catch { /* noop */ } };
  } else {
    d.build(ctx, g, t);
    setTimeout(() => { try { g.disconnect(); } catch { /* noop */ } }, (d.len + 1.5 + (opts.delay ?? 0)) * 1000);
    if (d.cache) render(id, d, ctx.sampleRate);
  }
  return true;
}

export const SFX_IDS = () => Object.keys(R);
export const sfxDef = (id: string) => R[id];

// ===== 連続音（速度に追従するループ）=====
export interface LoopHandle { set(speed: number, level?: number): void; stop(fade?: number): void }
const NOOP: LoopHandle = { set() { /* noop */ }, stop() { /* noop */ } };

/** ルーレットの球の転がり（speed 0〜1） */
export function ballRoll(): LoopHandle {
  const o = audio.out('sfx');
  if (!o) return NOOP;
  const { ctx, dest } = o;
  const n = ctx.createBufferSource();
  n.buffer = noisesFor(ctx).pink; n.loop = true;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 2.5; bp.frequency.value = 2400;
  const am = ctx.createGain(); am.gain.value = 0.6;
  // 細かな転がりのゆらぎ
  const lfo = ctx.createOscillator(); lfo.type = 'triangle'; lfo.frequency.value = 22;
  const lfoG = ctx.createGain(); lfoG.gain.value = 0.35;
  lfo.connect(lfoG).connect(am.gain);
  const g = ctx.createGain(); g.gain.value = 0;
  n.connect(bp).connect(am).connect(g).connect(dest);
  n.start(); lfo.start();
  let stopped = false;
  return {
    set(speed: number, level = 1) {
      if (stopped) return;
      const s = Math.max(0, Math.min(1, speed));
      const now = ctx.currentTime;
      bp.frequency.setTargetAtTime(900 + 2600 * s, now, 0.05);
      lfo.frequency.setTargetAtTime(8 + 26 * s, now, 0.05);
      g.gain.setTargetAtTime(0.11 * Math.sqrt(s) * level, now, 0.05);
    },
    stop(fade = 0.15) {
      if (stopped) return; stopped = true;
      const now = ctx.currentTime;
      g.gain.cancelScheduledValues(now); g.gain.setTargetAtTime(0, now, fade / 3);
      setTimeout(() => { try { n.stop(); lfo.stop(); g.disconnect(); } catch { /* noop */ } }, fade * 1000 + 200);
    },
  };
}

/** スロットのリール回転音 */
export function reelSpin(theme: string): LoopHandle {
  const o = audio.out('sfx');
  if (!o) return NOOP;
  const { ctx, dest } = o;
  const n = ctx.createBufferSource(); n.buffer = noisesFor(ctx).white; n.loop = true;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = theme === 'synth' ? 1600 : theme === 'gong' ? 700 : 1100; bp.Q.value = 3;
  const am = ctx.createGain(); am.gain.value = 0;
  const lfo = ctx.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 16;
  const lfoG = ctx.createGain(); lfoG.gain.value = 0.5;
  const bias = ctx.createConstantSource ? ctx.createConstantSource() : null;
  if (bias) { bias.offset.value = 0.5; bias.connect(am.gain); bias.start(); }
  lfo.connect(lfoG).connect(am.gain);
  const g = ctx.createGain(); g.gain.value = 0;
  n.connect(bp).connect(am).connect(g).connect(dest);
  n.start(); lfo.start();
  g.gain.setTargetAtTime(0.05, ctx.currentTime, 0.05);
  let stopped = false;
  return {
    set(speed: number) { if (!stopped) g.gain.setTargetAtTime(0.05 * Math.max(0, Math.min(1, speed)), ctx.currentTime, 0.05); },
    stop(fade = 0.12) {
      if (stopped) return; stopped = true;
      g.gain.setTargetAtTime(0, ctx.currentTime, fade / 3);
      setTimeout(() => { try { n.stop(); lfo.stop(); bias?.stop(); g.disconnect(); } catch { /* noop */ } }, fade * 1000 + 200);
    },
  };
}

/** 検証用：効果音をオフラインでレンダリングする */
export async function renderSfxOffline(id: string, raw = false): Promise<AudioBuffer> {
  const d = R[id];
  const len = Math.ceil((d.len + 0.6) * 44100);
  const oc = new OfflineAudioContext(2, len, 44100);
  const g = oc.createGain(); g.gain.value = (d.gain ?? 1) * (raw ? 1 : SFX_NORM[id] ?? 1); g.connect(oc.destination);
  d.build(oc, g, 0);
  return oc.startRendering();
}
