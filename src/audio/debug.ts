// 自動テスト用の窓口。音の状態の確認と、オフラインでのレンダリング・音量測定を行う。
import { audio } from './engine';
import { music, nowPlaying, POOLS, renderTrackOffline, TRACKS } from './music';
import { ambience } from './ambience';
import { renderSfxOffline, SFX_IDS, play, playLog, sfxDef } from './sounds';
import { voice, caption } from './voice';
import { audioSettings } from './settings';

function measure(buf: AudioBuffer) {
  let peak = 0, sum = 0, n = 0, nan = 0;
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < d.length; i++) { const x = d[i]; if (!Number.isFinite(x)) { nan++; continue; } const a = Math.abs(x); if (a > peak) peak = a; sum += x * x; n++; }
  }
  const rms = Math.sqrt(sum / Math.max(1, n));
  return { peak, rms, peakDb: 20 * Math.log10(peak || 1e-9), rmsDb: 20 * Math.log10(rms || 1e-9), nan, seconds: buf.duration };
}

export const debugApi = {
  audio, music, ambience, voice, play, POOLS, TRACKS, playLog,
  state: () => ({
    ctx: audio.ctx?.state ?? 'none', sampleRate: audio.ctx?.sampleRate ?? 0, track: nowPlaying.value, pool: music.pool,
    scene: ambience.current, settings: audioSettings.value, voices: audio.activeVoices, caption: caption.value,
  }),
  sfxIds: SFX_IDS,
  /** 音源の一覧（出典・ライセンス表記つき） */
  manifest() {
    const src = 'MERIDIAN オリジナル（Web Audio API による実行時合成。外部音源・サンプル不使用）';
    return {
      bgm: Object.values(TRACKS).map((t) => ({ id: t.id, title: t.name, bpm: t.bpm, meter: `${t.meter ?? 4}/4`, screens: Object.entries(POOLS).filter(([, l]) => l.includes(t.id)).map(([k]) => k), source: src, license: 'プロジェクト本体と同じ（第三者の権利を含まない）' })),
      sfx: SFX_IDS().map((id) => { const d = sfxDef(id); return { id, bus: d.bus, seconds: d.len, cooldownMs: d.cool ?? 0, maxVoices: d.max ?? 3, cached: !!d.cache, source: src }; }),
    };
  },
  async measureSfx(id: string) { return measure(await renderSfxOffline(id)); },
  async measureTrack(id: string, bars = 8, intensity = 0.7) { const t0 = performance.now(); const b = await renderTrackOffline(id, bars, intensity); return { ...measure(b), renderMs: performance.now() - t0 }; },
  /** WAV にして返す（試聴用） */
  async trackWav(id: string, bars = 8) { return toWav(await renderTrackOffline(id, bars)); },
  async sfxWav(id: string) { return toWav(await renderSfxOffline(id)); },
};

function toWav(b: AudioBuffer): string {
  const ch = b.numberOfChannels, len = b.length, sr = b.sampleRate;
  const buf = new ArrayBuffer(44 + len * ch * 2), v = new DataView(buf);
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + len * ch * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true);
  v.setUint16(22, ch, true); v.setUint32(24, sr, true); v.setUint32(28, sr * ch * 2, true); v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, len * ch * 2, true);
  const data = [...Array(ch)].map((_, c) => b.getChannelData(c));
  let o = 44;
  for (let i = 0; i < len; i++) for (let c = 0; c < ch; c++) { const x = Math.max(-1, Math.min(1, data[c][i])); v.setInt16(o, x < 0 ? x * 0x8000 : x * 0x7fff, true); o += 2; }
  let bin = ''; const u = new Uint8Array(buf);
  for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(bin);
}
