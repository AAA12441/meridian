// 音響設定（ゲームのセーブデータとは別に localStorage へ保存。セーブ形式は変更しない）
import { signal } from '@preact/signals';

export type BusId = 'bgm' | 'ui' | 'sfx' | 'amb' | 'notify' | 'voice';

export interface AudioSettings {
  master: number;
  bgm: number;
  ui: number;
  sfx: number;
  amb: number;
  notify: number;
  voice: number;
  muteAll: boolean;
  muteBgm: boolean;
  commentary: boolean;
  /** 画面が非表示（別タブ・ロック画面）でも鳴らし続ける */
  background: boolean;
  /** 起動時にタイトル画面を表示する */
  titleScreen: boolean;
  /** 初回の「サウンドを有効にしますか」に回答済みか */
  asked: boolean;
  /** 省電力：BGM の音数を減らして処理を軽くする（既定は端末の性能から自動判定） */
  lite: boolean;
}

export const AUDIO_DEFAULTS: AudioSettings = {
  master: 0.8, bgm: 0.6, ui: 0.6, sfx: 0.75, amb: 0.6, notify: 0.7, voice: 0.85,
  muteAll: false, muteBgm: false, commentary: true, background: false, titleScreen: true, asked: false,
  lite: typeof navigator !== 'undefined' && ((navigator.hardwareConcurrency ?? 8) <= 4 || ((navigator as any).deviceMemory ?? 8) <= 3),
};

const KEY = 'meridian.audio';
const clamp = (v: unknown, d: number) => (typeof v === 'number' && isFinite(v) ? Math.max(0, Math.min(1, v)) : d);

export function loadAudioSettings(): AudioSettings {
  let raw: any = null;
  try { raw = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { raw = null; }
  const d = AUDIO_DEFAULTS;
  if (!raw || typeof raw !== 'object') {
    // 旧設定（共通の音量・ミュート、競馬の実況スイッチ）から引き継ぐ
    const out = { ...d };
    try {
      const old = JSON.parse(localStorage.getItem('kabu-casino:settings') || 'null');
      if (old && typeof old.volume === 'number') out.master = clamp(old.volume / 0.6 * 0.8, d.master);
      if (old && old.muted === true) out.muteAll = true;
    } catch { /* noop */ }
    try { if (localStorage.getItem('rc-voice') === '0') out.commentary = false; } catch { /* noop */ }
    return out;
  }
  const b = (v: unknown, x: boolean) => (typeof v === 'boolean' ? v : x);
  return {
    master: clamp(raw.master, d.master), bgm: clamp(raw.bgm, d.bgm), ui: clamp(raw.ui, d.ui), sfx: clamp(raw.sfx, d.sfx),
    amb: clamp(raw.amb, d.amb), notify: clamp(raw.notify, d.notify), voice: clamp(raw.voice, d.voice),
    muteAll: b(raw.muteAll, d.muteAll), muteBgm: b(raw.muteBgm, d.muteBgm), commentary: b(raw.commentary, d.commentary),
    background: b(raw.background, d.background), titleScreen: b(raw.titleScreen, d.titleScreen), asked: b(raw.asked, d.asked), lite: b(raw.lite, d.lite),
  };
}

export const audioSettings = signal<AudioSettings>(loadAudioSettings());

let saveT: ReturnType<typeof setTimeout> | null = null;
export function saveAudioSettings() {
  if (saveT) clearTimeout(saveT);
  saveT = setTimeout(() => { saveT = null; try { localStorage.setItem(KEY, JSON.stringify(audioSettings.value)); } catch { /* noop */ } }, 150);
}
