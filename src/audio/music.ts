// BGM：すべてオリジナルの作曲データ（コード進行・リズム型・旋律生成規則）を Web Audio でその場で演奏する。
// 先読みスケジューラで小節単位に予約するので、ループの継ぎ目は出ない。曲の切替はクロスフェード。
import { signal } from '@preact/signals';
import { audio } from './engine';
import { inst, midi, pad, type Ctx } from './synth';
import { TRACK_NORM } from './norm';
import { audioSettings } from './settings';

type Inst = 'epiano' | 'piano' | 'pluck' | 'marimba' | 'vibes' | 'organ' | 'bell' | 'lead' | 'square' | 'brass';
type PadInst = 'pad' | 'strings' | 'organ' | 'warm';
interface Drums { k?: string; s?: string; h?: string; o?: string; r?: string; sh?: string; br?: string; g?: number; from?: number }
export interface TrackDef {
  id: string;
  name: string;
  bpm: number;
  meter?: 3 | 4;
  /** 裏拍の遅れ（0〜0.6） */
  swing?: number;
  /** 主音（MIDI ノート番号） */
  key: number;
  scale: number[];
  /** 小節ごとのコード（主音からの半音数＋種類。例 '2m9' '7:9'） */
  prog: string[];
  drums?: Drums;
  bass?: { pat: string; inst?: 'bass' | 'sub'; oct?: number; g?: number; from?: number; bright?: number };
  comp?: { pat: string; inst: Inst; oct?: number; g?: number; from?: number; top?: number };
  pad?: { inst: PadInst; g?: number; lp?: number; every?: 1 | 2; from?: number; oct?: number };
  arp?: { pat: string; inst: Inst; oct?: number; g?: number; from?: number; order?: 'up' | 'down' | 'updown' };
  mel?: { inst: Inst; oct?: number; g?: number; density?: number; from?: number; seed?: number };
  rev?: number;
  gain?: number;
}

const Q: Record<string, number[]> = {
  maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], '7': [0, 4, 7, 10], m9: [0, 3, 7, 10, 14], maj9: [0, 4, 7, 11, 14],
  sus: [0, 5, 7, 10], maj: [0, 4, 7], m: [0, 3, 7], dim: [0, 3, 6, 9], add9: [0, 4, 7, 14], '6': [0, 4, 7, 9],
  m6: [0, 3, 7, 9], m7b5: [0, 3, 6, 10], '9': [0, 4, 7, 10, 14], '13': [0, 4, 10, 14, 21], m11: [0, 3, 7, 10, 17], sus2: [0, 2, 7],
};
const MAJ = [0, 2, 4, 5, 7, 9, 11], MIN = [0, 2, 3, 5, 7, 8, 10], DOR = [0, 2, 3, 5, 7, 9, 10], PENT = [0, 2, 4, 7, 9], MPENT = [0, 3, 5, 7, 10], MIX = [0, 2, 4, 5, 7, 9, 10];

function parseChord(s: string): { root: number; iv: number[] } {
  const m = /^(-?\d+):?(.*)$/.exec(s)!;
  return { root: Number(m[1]), iv: Q[m[2] || 'maj'] ?? Q.maj };
}

// ===== 曲データ（すべてオリジナル） =====
const T: TrackDef[] = [
  // タイトル
  { id: 'title-a', name: 'MERIDIAN 序曲', bpm: 72, key: 50, scale: MAJ, prog: ['0maj9', '9m9', '5maj9', '7sus', '0maj9', '4m7', '5maj9', '7:9'],
    pad: { inst: 'strings', g: 0.016, lp: 2400 }, arp: { pat: 'x..x..x.x..x..x.', inst: 'bell', oct: 1, g: 0.03, order: 'updown' },
    bass: { pat: 'r.......f.......', inst: 'sub', oct: -1, g: 0.16 }, drums: { k: 'x...............', br: '........x.......', g: 0.6, from: 0.2 },
    mel: { inst: 'vibes', oct: 1, g: 0.045, density: 0.35, seed: 11 }, rev: 0.6 },
  { id: 'title-b', name: '夜明けの取引所', bpm: 84, key: 53, scale: MAJ, prog: ['0add9', '7add9', '9m7', '5maj7', '0add9', '7add9', '5maj7', '7sus'],
    pad: { inst: 'warm', g: 0.018, lp: 1800 }, comp: { pat: 'x.....x.....x...', inst: 'piano', g: 0.05 },
    bass: { pat: 'r.....r...f.....', oct: -1, g: 0.18 }, drums: { k: 'x.......x.......', r: '....x.......x...', sh: '..x...x...x...x.', g: 0.6, from: 0.3 },
    mel: { inst: 'bell', oct: 1, g: 0.04, density: 0.4, seed: 27 }, rev: 0.5 },

  // ダッシュボード（ローファイ）
  { id: 'dash-a', name: '朝のブリーフィング', bpm: 78, swing: 0.28, key: 53, scale: MAJ, prog: ['2m9', '7:9', '0maj9', '9m9'],
    comp: { pat: 'x.....x...x.....', inst: 'epiano', g: 0.05 }, bass: { pat: 'r.....r...f...a.', g: 0.17 },
    drums: { k: 'x.....x...x.....', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', g: 0.55 }, pad: { inst: 'warm', g: 0.01, lp: 1100, from: 0.4 },
    mel: { inst: 'vibes', oct: 1, g: 0.035, density: 0.4, seed: 3 }, rev: 0.35 },
  { id: 'dash-b', name: 'デスクの窓辺', bpm: 86, swing: 0.22, key: 50, scale: MAJ, prog: ['0maj7', '4m7', '9m7', '5maj7', '0maj7', '4m7', '2m7', '7:9'],
    comp: { pat: '..x...x...x...x.', inst: 'piano', g: 0.04 }, bass: { pat: 'r.......r.f.....', g: 0.17 },
    drums: { k: 'x.......x.x.....', s: '....x.......x...', h: '..x...x...x...x.', sh: 'x.x.x.x.x.x.x.x.', g: 0.5 },
    mel: { inst: 'epiano', oct: 1, g: 0.035, density: 0.45, seed: 8 }, rev: 0.3 },
  { id: 'dash-c', name: '数字の向こう側', bpm: 92, swing: 0.3, key: 55, scale: DOR, prog: ['0m9', '5:9', '0m9', '5:9', '3maj7', '2m7', '1maj7', '0m9'],
    comp: { pat: 'x..x....x..x....', inst: 'epiano', g: 0.045 }, bass: { pat: 'r..r....r.....f.', g: 0.18 },
    drums: { k: 'x..x....x.......', s: '....x.......x...', h: 'x.xox.xox.xox.xo', g: 0.5 },
    mel: { inst: 'pluck', oct: 1, g: 0.03, density: 0.5, seed: 14 }, rev: 0.3 },

  // 株式・相場（テック・パルス）。intensity＝その日の相場の振れ幅
  { id: 'mkt-a', name: 'ティッカー・パルス', bpm: 112, key: 45, scale: MIN, prog: ['0m9', '8maj7', '3maj7', '10add9'],
    arp: { pat: 'xxxxxxxxxxxxxxxx', inst: 'pluck', oct: 1, g: 0.022, order: 'up' }, bass: { pat: 'r.r.r.r.r.r.r.r.', inst: 'bass', oct: -1, g: 0.14, bright: 400 },
    drums: { k: 'x...x...x...x...', h: '..x...x...x...x.', s: '....x.......x...', g: 0.5, from: 0.35 }, pad: { inst: 'pad', g: 0.008, lp: 1200 },
    mel: { inst: 'square', oct: 1, g: 0.02, density: 0.3, from: 0.55, seed: 21 }, rev: 0.3 },
  { id: 'mkt-b', name: '板寄せ', bpm: 104, key: 50, scale: DOR, prog: ['0m7', '5:7', '0m7', '10maj7', '0m7', '5:7', '3maj7', '7m7'],
    comp: { pat: 'x..x..x...x..x..', inst: 'pluck', g: 0.035 }, bass: { pat: 'r..r..r...r..f..', oct: -1, g: 0.15 },
    drums: { k: 'x.....x...x.....', h: 'xxxxxxxxxxxxxxxx', r: '....x.......x...', g: 0.4, from: 0.25 }, pad: { inst: 'pad', g: 0.008, lp: 900 },
    arp: { pat: 'x...x...x...x...', inst: 'marimba', oct: 1, g: 0.03, from: 0.6 }, rev: 0.25 },
  { id: 'mkt-c', name: 'マーケット・アワー', bpm: 120, key: 52, scale: MIN, prog: ['0m7', '0m7', '8maj7', '10:7', '0m7', '0m7', '5m7', '7:7'],
    arp: { pat: 'x.xx.xx.x.xx.xx.', inst: 'pluck', oct: 1, g: 0.02, order: 'updown' }, bass: { pat: 'r.......r.r.....', inst: 'sub', oct: -1, g: 0.2 },
    drums: { k: 'x...x...x...x...', h: 'x.x.x.x.x.x.x.x.', o: '..x...x...x...x.', s: '....x.......x...', g: 0.45, from: 0.3 }, pad: { inst: 'pad', g: 0.009, lp: 1500 },
    mel: { inst: 'lead', oct: 1, g: 0.018, density: 0.35, from: 0.5, seed: 33 }, rev: 0.25 },

  // 資産・履歴（静かなピアノ）
  { id: 'pf-a', name: '資産の地図', bpm: 70, key: 48, scale: MAJ, prog: ['0maj7', '5maj7', '9m7', '7sus', '0maj7', '5maj7', '2m7', '7:7'],
    comp: { pat: 'x.......x.......', inst: 'piano', g: 0.045 }, arp: { pat: '..x.x...x.x.x...', inst: 'piano', oct: 1, g: 0.025 },
    pad: { inst: 'warm', g: 0.01, lp: 900 }, bass: { pat: 'r...............', inst: 'sub', oct: -1, g: 0.12 }, mel: { inst: 'piano', oct: 1, g: 0.035, density: 0.35, seed: 41 }, rev: 0.5 },
  { id: 'pf-b', name: '長期保有', bpm: 76, meter: 3, key: 52, scale: MAJ, prog: ['0maj7', '9m7', '5maj7', '7:7', '0maj7', '4m7', '5maj7', '7sus'],
    comp: { pat: 'x...x...x...', inst: 'epiano', g: 0.04 }, bass: { pat: 'r...........', inst: 'sub', oct: -1, g: 0.13 },
    pad: { inst: 'strings', g: 0.009, lp: 1600 }, mel: { inst: 'vibes', oct: 1, g: 0.035, density: 0.4, seed: 47 }, rev: 0.5 },

  // コンビニ（明るいポップ／ボサ）。intensity＝店の混雑
  { id: 'cv-a', name: 'いらっしゃいませ', bpm: 116, key: 60, scale: MAJ, prog: ['0maj7', '9m7', '2m7', '7:7', '0maj7', '9m7', '5maj7', '7:9'],
    comp: { pat: 'x..x..x...x..x..', inst: 'marimba', oct: 0, g: 0.05 }, bass: { pat: 'r..f..r.r..f..a.', oct: -1, g: 0.15 },
    drums: { k: 'x.......x.......', r: '...x..x....x..x.', sh: 'xxxxxxxxxxxxxxxx', g: 0.45, from: 0.2 },
    mel: { inst: 'vibes', oct: 1, g: 0.04, density: 0.5, from: 0.3, seed: 52 }, rev: 0.25 },
  { id: 'cv-b', name: '品出しの午後', bpm: 104, swing: 0.15, key: 55, scale: MAJ, prog: ['0add9', '5maj7', '0add9', '5maj7', '9m7', '5maj7', '2m7', '7sus'],
    comp: { pat: 'x.x...x.x.x...x.', inst: 'pluck', g: 0.035 }, bass: { pat: 'r.....r...r.f...', oct: -1, g: 0.15 },
    drums: { k: 'x.....x.x.......', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', g: 0.4, from: 0.25 }, pad: { inst: 'warm', g: 0.008, lp: 1600 },
    mel: { inst: 'marimba', oct: 1, g: 0.05, density: 0.45, from: 0.35, seed: 58 }, rev: 0.25 },
  { id: 'cv-c', name: '夜勤シフト', bpm: 88, swing: 0.25, key: 57, scale: DOR, prog: ['0m9', '5:9', '3maj7', '2m7'],
    comp: { pat: 'x.....x.....x...', inst: 'epiano', g: 0.04 }, bass: { pat: 'r.....r...f.....', g: 0.15 },
    drums: { k: 'x.....x...x.....', r: '....x.......x...', h: '..x...x...x...x.', g: 0.4, from: 0.15 },
    mel: { inst: 'vibes', oct: 1, g: 0.03, density: 0.35, seed: 63 }, rev: 0.4 },
  // 本部（複数店舗）
  { id: 'hq-a', name: '本部会議', bpm: 100, key: 50, scale: MAJ, prog: ['0maj7', '7:7', '9m7', '5maj7', '2m7', '7:7', '0maj7', '7sus'],
    comp: { pat: 'x...x...x...x...', inst: 'piano', g: 0.035 }, arp: { pat: '..x...x...x...x.', inst: 'pluck', oct: 1, g: 0.025 },
    bass: { pat: 'r.......r...f...', oct: -1, g: 0.15 }, drums: { k: 'x.......x.......', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', g: 0.4 },
    pad: { inst: 'strings', g: 0.008, lp: 1800 }, rev: 0.3 },
  { id: 'hq-b', name: 'チェーン展開', bpm: 108, key: 53, scale: MIX, prog: ['0:9', '10maj7', '5maj7', '0:9', '0:9', '10maj7', '7m7', '5maj7'],
    comp: { pat: 'x..x..x.x..x..x.', inst: 'epiano', g: 0.035 }, bass: { pat: 'r..r..r.r..r..f.', oct: -1, g: 0.15 },
    drums: { k: 'x...x...x...x...', h: '..x...x...x...x.', s: '....x.......x...', g: 0.4, from: 0.3 }, mel: { inst: 'marimba', oct: 1, g: 0.04, density: 0.4, seed: 71 }, rev: 0.3 },

  // 不動産（ジャズ・ラウンジ）
  { id: 'es-a', name: '物件めぐり', bpm: 92, swing: 0.5, key: 51, scale: MAJ, prog: ['2m9', '7:13', '0maj9', '0maj9', '4m7b5', '9:7', '2m9', '7:9'],
    comp: { pat: '...x.....x....x.', inst: 'epiano', g: 0.045 }, bass: { pat: 'r...t...f...a...', oct: -1, g: 0.17 },
    drums: { br: 'x.x.x.x.x.x.x.x.', r: '....x.......x...', k: 'x.........x.....', g: 0.45 }, mel: { inst: 'vibes', oct: 1, g: 0.035, density: 0.4, seed: 81 }, rev: 0.4 },
  { id: 'es-b', name: '家賃日和', bpm: 84, swing: 0.45, key: 56, scale: MAJ, prog: ['0maj7', '9:7', '2m7', '7:7', '4m7', '9:7', '2m7', '7:9'],
    comp: { pat: 'x.....x.....x...', inst: 'piano', g: 0.04 }, bass: { pat: 'r...f...r...a...', oct: -1, g: 0.16 },
    drums: { br: 'x.x.x.x.x.x.x.x.', r: '....x.......x...', g: 0.45 }, mel: { inst: 'epiano', oct: 1, g: 0.035, density: 0.4, seed: 88 }, rev: 0.4 },

  // カジノ・ロビー／テーブル（スウィング・ラウンジ）。カジノでは所持金や勝敗で曲を変えない
  { id: 'cl-a', name: 'ラウンジ・メリディアン', bpm: 120, swing: 0.55, key: 53, scale: MAJ, prog: ['0maj7', '9:7', '2m7', '7:7', '4m7', '9:7', '2m7', '7:9'],
    comp: { pat: '...x.....x...x..', inst: 'vibes', g: 0.035 }, bass: { pat: 'r...t...f...a...', oct: -1, g: 0.17 },
    drums: { br: 'x.x.x.x.x.x.x.x.', h: '....x.......x...', k: 'x.......x.......', g: 0.45 }, mel: { inst: 'vibes', oct: 1, g: 0.035, density: 0.45, seed: 91 }, rev: 0.45 },
  { id: 'cl-b', name: 'ベルベット・ルーム', bpm: 96, swing: 0.5, key: 50, scale: DOR, prog: ['0m9', '5:13', '0m9', '5:13', '3maj7', '8:7', '2m7b5', '7:7'],
    comp: { pat: 'x.....x.....x...', inst: 'epiano', g: 0.04 }, bass: { pat: 'r...f...r...a...', oct: -1, g: 0.16 },
    drums: { br: 'x.x.x.x.x.x.x.x.', r: '....x.......x...', g: 0.4 }, mel: { inst: 'epiano', oct: 1, g: 0.035, density: 0.4, seed: 97 }, rev: 0.45 },
  { id: 'cl-c', name: 'ミッドナイト・テーブル', bpm: 84, swing: 0.5, key: 55, scale: MIN, prog: ['0m7', '5m7', '10:7', '3maj7', '8maj7', '2m7b5', '7:7', '7:7'],
    comp: { pat: '..x.....x.......', inst: 'piano', g: 0.04 }, bass: { pat: 'r...f...r...f...', oct: -1, g: 0.16 },
    drums: { br: 'x.x.x.x.x.x.x.x.', k: 'x.......x.......', g: 0.4 }, mel: { inst: 'vibes', oct: 1, g: 0.03, density: 0.35, seed: 103 }, rev: 0.5 },
  { id: 'tb-a', name: '緑のフェルト', bpm: 104, swing: 0.45, key: 58, scale: MAJ, prog: ['0maj7', '2m7', '4m7', '5maj7', '2m7', '7:7', '0maj7', '7sus'],
    comp: { pat: 'x..x....x..x....', inst: 'organ', g: 0.03 }, bass: { pat: 'r...t...f...t...', oct: -1, g: 0.16 },
    drums: { br: 'x.x.x.x.x.x.x.x.', r: '....x.......x...', g: 0.4 }, mel: { inst: 'vibes', oct: 1, g: 0.035, density: 0.4, seed: 109 }, rev: 0.4 },

  // ルーレット
  { id: 'rl-a', name: '回転盤のタンゴ', bpm: 116, key: 50, scale: MIN, prog: ['0m', '0m', '7:7', '7:7', '5m', '0m', '7:7', '0m'],
    comp: { pat: 'x..x..x.x.......', inst: 'piano', g: 0.045 }, bass: { pat: 'r..r..f.r.......', oct: -1, g: 0.16 },
    drums: { k: 'x..x..x.x.......', r: '..........x.x.x.', g: 0.4 }, pad: { inst: 'strings', g: 0.008, lp: 2000, from: 0.3 },
    mel: { inst: 'lead', oct: 1, g: 0.02, density: 0.45, seed: 113 }, rev: 0.35 },
  { id: 'rl-b', name: 'ゼロの円舞曲', bpm: 138, meter: 3, key: 55, scale: MAJ, prog: ['0maj', '0maj', '7:7', '7:7', '7:7', '7:7', '0maj', '0maj', '5maj', '5maj', '0maj', '9m', '2m7', '7:7', '0maj', '0maj'],
    bass: { pat: 'r...........', oct: -1, g: 0.16 }, comp: { pat: '....x...x...', inst: 'piano', g: 0.035 },
    pad: { inst: 'strings', g: 0.007, lp: 2200, every: 2 }, mel: { inst: 'vibes', oct: 1, g: 0.035, density: 0.5, seed: 127 }, rev: 0.45 },

  // スロット（テーマ別）
  { id: 'sl-bell', name: 'クラシック・リール', bpm: 120, key: 62, scale: MAJ, prog: ['0maj', '5maj', '7:7', '0maj', '0maj', '9m', '2m7', '7:7'],
    comp: { pat: '..x...x...x...x.', inst: 'marimba', g: 0.045 }, bass: { pat: 'r...f...r...f...', oct: -1, g: 0.15 },
    drums: { k: 'x.......x.......', r: '....x.......x...', sh: 'x.x.x.x.x.x.x.x.', g: 0.4 }, mel: { inst: 'bell', oct: 1, g: 0.03, density: 0.4, seed: 131 }, rev: 0.3 },
  { id: 'sl-synth', name: 'ネオン・サーキット', bpm: 108, key: 45, scale: MIN, prog: ['0m', '8maj', '3maj', '10maj'],
    arp: { pat: 'x.xxx.xxx.xxx.xx', inst: 'square', oct: 1, g: 0.016, order: 'up' }, bass: { pat: 'r.r.r.r.r.r.r.r.', oct: -1, g: 0.14, bright: 900 },
    drums: { k: 'x...x...x...x...', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', g: 0.45 }, pad: { inst: 'pad', g: 0.01, lp: 2000 },
    mel: { inst: 'lead', oct: 1, g: 0.018, density: 0.35, seed: 137 }, rev: 0.35 },
  { id: 'sl-pad', name: '星間ドリフト', bpm: 80, key: 49, scale: MAJ, prog: ['0maj9', '5maj9', '9m9', '7sus'],
    pad: { inst: 'pad', g: 0.014, lp: 1500 }, arp: { pat: 'x..x..x..x..x...', inst: 'bell', oct: 1, g: 0.025, order: 'updown' },
    bass: { pat: 'r...............', inst: 'sub', oct: -1, g: 0.13 }, mel: { inst: 'vibes', oct: 1, g: 0.03, density: 0.3, seed: 139 }, rev: 0.65 },
  { id: 'sl-gong', name: '龍の回廊', bpm: 96, key: 50, scale: PENT, prog: ['0sus2', '0sus2', '9m', '7sus2', '0sus2', '5sus2', '9m', '7sus2'],
    comp: { pat: 'x.....x...x.....', inst: 'pluck', g: 0.035 }, bass: { pat: 'r.......f.......', oct: -1, g: 0.15 },
    drums: { k: 'x.........x.....', r: '....x..x....x...', g: 0.45 }, mel: { inst: 'bell', oct: 1, g: 0.035, density: 0.45, seed: 149 }, rev: 0.45 },
  { id: 'sl-ticker', name: 'ウォール街の鼓動', bpm: 124, key: 52, scale: MPENT, prog: ['0m7', '0m7', '5:7', '0m7', '7m7', '5:7', '0m7', '7:7'],
    comp: { pat: '..x..x....x..x..', inst: 'organ', g: 0.025 }, bass: { pat: 'r.rr..r.r.rr..f.', oct: -1, g: 0.15 },
    drums: { k: 'x...x...x...x...', s: '....x.......x...', h: 'xxxxxxxxxxxxxxxx', g: 0.4 }, mel: { inst: 'pluck', oct: 1, g: 0.03, density: 0.45, seed: 151 }, rev: 0.3 },

  // 宝くじ
  { id: 'lt-a', name: '夢の売り場', bpm: 112, key: 62, scale: MAJ, prog: ['0maj', '7maj', '9m', '5maj', '0maj', '7maj', '5maj', '7sus'],
    comp: { pat: 'x.x.x.x.x.x.x.x.', inst: 'pluck', oct: 0, g: 0.025 }, bass: { pat: 'r.......f.......', oct: -1, g: 0.15 },
    drums: { k: 'x.......x.......', r: '....x.......x...', sh: 'x.x.x.x.x.x.x.x.', g: 0.4 }, mel: { inst: 'marimba', oct: 1, g: 0.05, density: 0.45, seed: 157 }, rev: 0.3 },
  { id: 'lt-b', name: '当せん番号を待ちながら', bpm: 96, key: 57, scale: MAJ, prog: ['0add9', '5maj7', '7:7', '9m7', '5maj7', '0add9', '2m7', '7sus'],
    comp: { pat: 'x.....x...x.....', inst: 'epiano', g: 0.04 }, bass: { pat: 'r.....r...f.....', oct: -1, g: 0.15 },
    drums: { k: 'x.....x...x.....', s: '....x.......x...', h: '..x...x...x...x.', g: 0.4 }, mel: { inst: 'vibes', oct: 1, g: 0.035, density: 0.4, seed: 163 }, rev: 0.35 },

  // 競馬（パドック）
  { id: 'rc-a', name: 'パドックの朝', bpm: 108, key: 58, scale: MAJ, prog: ['0maj', '5maj', '7maj', '0maj', '9m', '5maj', '2m', '7:7'],
    comp: { pat: 'x...x...x...x...', inst: 'pluck', g: 0.03 }, pad: { inst: 'strings', g: 0.01, lp: 2400 },
    bass: { pat: 'r.......f.......', oct: -1, g: 0.15 }, drums: { s: 'x..x..x.x..x..x.', k: 'x.......x.......', g: 0.3 }, mel: { inst: 'brass', oct: 0, g: 0.03, density: 0.35, seed: 167 }, rev: 0.4 },
  { id: 'rc-b', name: '芝の香り', bpm: 96, swing: 0.15, key: 55, scale: MAJ, prog: ['0add9', '4m7', '5maj7', '7sus', '0add9', '9m7', '5maj7', '7:7'],
    comp: { pat: 'x.x...x.x.x...x.', inst: 'pluck', g: 0.028 }, bass: { pat: 'r.....r...f.....', oct: -1, g: 0.15 },
    drums: { k: 'x.......x.......', r: '....x.......x...', sh: 'x.x.x.x.x.x.x.x.', g: 0.4 }, mel: { inst: 'marimba', oct: 1, g: 0.045, density: 0.4, seed: 173 }, rev: 0.35 },

  // 世界経済（落ち着いた金融・アンビエント）
  { id: 'wx-a', name: 'グローバル・レジャー', bpm: 76, key: 50, scale: DOR, prog: ['0m9', '0m9', '10maj7', '5m7', '3maj9', '3maj9', '10maj7', '7sus'],
    pad: { inst: 'warm', g: 0.014, lp: 1300 }, arp: { pat: 'x..x..x...x..x..', inst: 'bell', oct: 1, g: 0.022, order: 'updown' },
    bass: { pat: 'r.......f.......', inst: 'sub', oct: -1, g: 0.13 }, drums: { k: 'x.........x.....', sh: '..x...x...x...x.', g: 0.35, from: 0.4 },
    mel: { inst: 'vibes', oct: 1, g: 0.03, density: 0.3, seed: 191 }, rev: 0.55 },
  { id: 'wx-b', name: '子午線の地図', bpm: 88, swing: 0.2, key: 55, scale: MAJ, prog: ['0maj9', '4m7', '9m9', '5maj9', '0maj9', '4m7', '2m9', '7sus'],
    comp: { pat: 'x.....x.....x...', inst: 'epiano', g: 0.035 }, pad: { inst: 'strings', g: 0.008, lp: 1800 },
    bass: { pat: 'r.....r...f.....', oct: -1, g: 0.14 }, drums: { k: 'x.......x.......', r: '....x.......x...', h: '..x...x...x...x.', g: 0.35, from: 0.35 },
    mel: { inst: 'pluck', oct: 1, g: 0.025, density: 0.35, seed: 197 }, rev: 0.45 },
  { id: 'wx-c', name: '市場の夜明け', bpm: 96, key: 52, scale: MIN, prog: ['0m7', '8maj7', '3maj7', '10:7'],
    arp: { pat: 'x.x.x.x.x.x.x.x.', inst: 'pluck', oct: 1, g: 0.018, order: 'up' }, pad: { inst: 'pad', g: 0.009, lp: 1200 },
    bass: { pat: 'r...r...r...r...', inst: 'sub', oct: -1, g: 0.15 }, drums: { k: 'x.......x.......', h: '..x...x...x...x.', g: 0.3, from: 0.5 }, rev: 0.4 },

  // 学習（集中しやすい落ち着いた曲：テンポ遅め・ドラムなし・ゆったりした和音）
  { id: 'st-a', name: '静かな自習室', bpm: 64, key: 50, scale: MAJ, prog: ['0maj9', '9m9', '5maj9', '7sus', '0maj9', '4m7', '5maj9', '2m9'],
    pad: { inst: 'warm', g: 0.014, lp: 1200 }, arp: { pat: 'x.....x.....x...', inst: 'epiano', oct: 0, g: 0.022, order: 'up' },
    bass: { pat: 'r...............', inst: 'sub', oct: -1, g: 0.1 }, mel: { inst: 'vibes', oct: 1, g: 0.018, density: 0.18, seed: 211 }, rev: 0.55 },
  { id: 'st-b', name: '夜の図書館', bpm: 58, key: 53, scale: MAJ, prog: ['0add9', '5maj7', '9m7', '7sus', '0add9', '5maj7', '2m7', '7sus'],
    pad: { inst: 'strings', g: 0.01, lp: 1500 }, comp: { pat: 'x.......x.......', inst: 'piano', g: 0.028 },
    bass: { pat: 'r.......r.......', inst: 'sub', oct: -1, g: 0.09 }, mel: { inst: 'bell', oct: 1, g: 0.014, density: 0.15, seed: 223 }, rev: 0.6 },
  // 仕事・キャリア（前向きなオフィス・ローファイ）
  { id: 'cr-a', name: '朝の通勤電車', bpm: 88, swing: 0.25, key: 55, scale: MAJ, prog: ['0maj9', '2m9', '4m7', '5maj9', '0maj9', '9m9', '2m9', '7sus'],
    comp: { pat: 'x.....x...x.....', inst: 'epiano', g: 0.04 }, bass: { pat: 'r.....r...f.....', oct: -1, g: 0.15 },
    drums: { k: 'x.........x.....', r: '....x.......x...', h: '..x...x...x...x.', g: 0.4 }, mel: { inst: 'pluck', oct: 1, g: 0.028, density: 0.4, seed: 227 }, rev: 0.4 },
  { id: 'cr-b', name: '次のキャリアへ', bpm: 100, key: 52, scale: MAJ, prog: ['0add9', '7add9', '9m7', '5maj7', '0add9', '7add9', '5maj7', '7sus'],
    comp: { pat: 'x.x...x.x.x...x.', inst: 'marimba', g: 0.025 }, pad: { inst: 'warm', g: 0.008, lp: 1600 }, bass: { pat: 'r.......f...r...', oct: -1, g: 0.14 },
    drums: { k: 'x.......x.......', r: '....x.......x...', sh: 'x.x.x.x.x.x.x.x.', g: 0.38 }, mel: { inst: 'vibes', oct: 1, g: 0.03, density: 0.4, seed: 229 }, rev: 0.35 },

  // 実績
  { id: 'ach-a', name: '栄光の記録', bpm: 80, key: 48, scale: MAJ, prog: ['0maj', '7maj', '9m', '5maj', '0maj', '7maj', '5maj', '7sus'],
    pad: { inst: 'strings', g: 0.014, lp: 2600 }, arp: { pat: 'x...x...x...x...', inst: 'bell', oct: 1, g: 0.025 },
    bass: { pat: 'r.......r.......', inst: 'sub', oct: -1, g: 0.14 }, drums: { k: 'x...............', g: 0.4 }, mel: { inst: 'brass', oct: 0, g: 0.03, density: 0.3, seed: 179 }, rev: 0.55 },
];
export const TRACKS: Record<string, TrackDef> = Object.fromEntries(T.map((t) => [t.id, t]));

/** 画面ごとの曲のプール（2〜3曲を巡回） */
export const POOLS: Record<string, string[]> = {
  title: ['title-a', 'title-b'],
  dashboard: ['dash-a', 'dash-b', 'dash-c'],
  market: ['mkt-a', 'mkt-b', 'mkt-c'],
  portfolio: ['pf-a', 'pf-b'],
  conv: ['cv-a', 'cv-b'],
  convNight: ['cv-c', 'cv-b'],
  convHq: ['hq-a', 'hq-b'],
  estate: ['es-a', 'es-b'],
  casino: ['cl-a', 'cl-b', 'cl-c'],
  table: ['cl-b', 'tb-a', 'cl-c'],
  roulette: ['rl-a', 'rl-b'],
  'slot:bell': ['sl-bell'], 'slot:synth': ['sl-synth'], 'slot:pad': ['sl-pad'], 'slot:gong': ['sl-gong'], 'slot:ticker': ['sl-ticker'],
  lottery: ['lt-a', 'lt-b'],
  racing: ['rc-a', 'rc-b'],
  achievements: ['ach-a', 'pf-a'],
  world: ['wx-a', 'wx-b', 'wx-c'],
  career: ['cr-a', 'cr-b'],
  study: ['st-a', 'st-b'],
};

// ===== 旋律の生成（曲ごとに決定的） =====
function mulberry(a: number) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const RHYTHMS4 = ['x...x...x.x.....', 'x.x...x...x.....', '..x.x...x...x...', 'x.....x.x...x...', 'x...x.x.....x...', 'x..x..x...x.x...', '....x.x.x...x...', 'x.......x.x.x...'];
const RHYTHMS3 = ['x...x...x...', 'x.....x.x...', 'x...x.x.....', '..x.x...x...'];
interface MelNote { step: number; len: number; n: number }
const melCache = new Map<string, MelNote[][]>();

function melody(d: TrackDef, variant: number): MelNote[][] {
  const key = `${d.id}:${variant}`;
  const hit = melCache.get(key);
  if (hit) return hit;
  const m = d.mel!;
  const rnd = mulberry((m.seed ?? 1) * 7919 + variant * 104729);
  const steps = (d.meter ?? 4) * 4;
  const bars = Math.max(8, d.prog.length);
  const base = d.key + 12 + (m.oct ?? 1) * 12 - 12;
  const scale: number[] = [];
  for (let o = -1; o <= 2; o++) for (const s of d.scale) scale.push(base + o * 12 + s);
  // フレーズ構成 A A' B A''（2小節単位）。A を作って少し変えて繰り返す
  const phrase = (seedBar: number): MelNote[][] => {
    const out: MelNote[][] = [];
    let idx = scale.findIndex((x) => x >= base + d.scale[2 % d.scale.length]);
    for (let b = 0; b < 2; b++) {
      const pool = d.meter === 3 ? RHYTHMS3 : RHYTHMS4;
      const rh = pool[Math.floor(rnd() * pool.length)];
      const ch = parseChord(d.prog[(seedBar + b) % d.prog.length]);
      const tones = ch.iv.map((x) => (d.key + ch.root + x) % 12);
      const notes: MelNote[] = [];
      const hits = [...rh].map((c, i) => (c === 'x' ? i : -1)).filter((i) => i >= 0);
      hits.forEach((st, k) => {
        if (rnd() > (m.density ?? 0.45) + 0.35 && k > 0) return;
        // 強拍はコードトーンへ、それ以外は音階を順次進行
        const strong = st % 4 === 0;
        const dir = rnd() < 0.5 ? -1 : 1;
        idx = Math.max(4, Math.min(scale.length - 5, idx + dir * (rnd() < 0.7 ? 1 : 2)));
        if (strong) { let tries = 0; while (!tones.includes(((scale[idx] % 12) + 12) % 12) && tries++ < 3) idx += dir; }
        idx = Math.max(0, Math.min(scale.length - 1, idx));
        const next = hits[k + 1] ?? steps;
        notes.push({ step: st, len: Math.min(next - st, 6), n: scale[idx] });
      });
      out.push(notes);
    }
    return out;
  };
  const A = phrase(0);
  const B = phrase(2);
  const vary = (p: MelNote[][], shift: number) => p.map((bar, bi) => bar.map((x, i) => (bi === 1 && i === bar.length - 1 ? { ...x, n: x.n + shift } : x)));
  let res = [...A, ...B, ...vary(A, 2), ...phrase(6)];
  while (res.length < bars) res = res.concat(res);
  melCache.set(key, res.slice(0, bars));
  return res.slice(0, bars);
}

// ===== 演奏 =====
function voicing(root: number, iv: number[], lo: number, top = 5): number[] {
  const out = iv.slice(0, top).map((x) => { let n = root + x; while (n < lo) n += 12; while (n >= lo + 14) n -= 12; return n; });
  return [...new Set(out)].sort((a, b) => a - b);
}

function playInst(c: Ctx, o: AudioNode, kind: Inst, n: number, t: number, dur: number, g: number) {
  switch (kind) {
    case 'epiano': return inst.epiano(c, o, n, t, dur, g);
    case 'piano': return inst.piano(c, o, n, t, dur, g);
    case 'pluck': return inst.pluck(c, o, n, t, Math.min(0.6, dur + 0.1), g);
    case 'marimba': return inst.marimba(c, o, n, t, g);
    case 'vibes': return inst.vibes(c, o, n, t, Math.max(0.6, dur + 0.4), g);
    case 'organ': return inst.organ(c, o, [n], t, dur, g);
    case 'bell': return inst.bell(c, o, n, t, Math.max(0.8, dur + 0.5), g);
    case 'lead': return inst.lead(c, o, n, t, dur * 0.9, g, 'sawtooth');
    case 'square': return inst.lead(c, o, n, t, dur * 0.8, g, 'square');
    case 'brass': return inst.brass(c, o, n, t, dur * 0.9, g);
  }
}

class Player {
  readonly out: GainNode;
  private nextBar = 0;
  private bar = 0;
  private stopped = false;
  private wet: GainNode | null = null;
  constructor(readonly def: TrackDef, private ctx: AudioContext, dest: AudioNode, startAt: number, fadeIn: number, startBar = 0, sendNode?: AudioNode | null) {
    this.out = ctx.createGain();
    this.out.gain.setValueAtTime(0, ctx.currentTime);
    this.out.gain.linearRampToValueAtTime((def.gain ?? 1) * (TRACK_NORM[def.id] ?? 1), startAt + fadeIn);
    this.out.connect(dest);
    const send = sendNode === undefined ? audio.send('bgm') : sendNode;
    if (send && def.rev) { this.wet = ctx.createGain(); this.wet.gain.value = def.rev * 0.55; this.out.connect(this.wet).connect(send); }
    this.nextBar = startAt;
    this.bar = startBar;
  }
  /** 省電力モード（検証時は上書き可） */
  lite = audioSettings.value.lite;
  get barDur() { return ((this.def.meter ?? 4) * 60) / this.def.bpm; }
  get cycle() { return Math.max(8, this.def.prog.length); }
  get loops() { return Math.floor(this.bar / this.cycle); }
  /** 先読み範囲に入った小節を予約する */
  pump(ahead: number, intensity: number) {
    if (this.stopped) return;
    const now = this.ctx.currentTime;
    if (this.nextBar < now - 0.05) {
      // 処理が止まっていた（バックグラウンドなど）場合は次の小節頭から再開
      const skip = Math.ceil((now - this.nextBar) / this.barDur);
      this.nextBar += skip * this.barDur; this.bar += skip;
    }
    let n = 0;
    while (this.nextBar < now + ahead && n++ < 4) {
      this.renderBar(this.bar, this.nextBar, intensity);
      this.bar++;
      this.nextBar += this.barDur;
    }
  }
  stop(fade: number) {
    if (this.stopped) return;
    this.stopped = true;
    const now = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(now);
    this.out.gain.setValueAtTime(this.out.gain.value, now);
    this.out.gain.linearRampToValueAtTime(0, now + fade);
    setTimeout(() => { try { this.out.disconnect(); this.wet?.disconnect(); } catch { /* noop */ } }, (fade + 4) * 1000);
  }
  /** 検証用：指定小節をそのまま予約する */
  renderAt(bar: number, t0: number, intensity: number) { this.renderBar(bar, t0, intensity); }
  private renderBar(bar: number, t0: number, intensity: number) {
    const d = this.def, c = this.ctx, o = this.out;
    const meter = d.meter ?? 4, steps = meter * 4, sd = this.barDur / steps;
    const cyc = this.cycle, inCyc = bar % cyc, loop = Math.floor(bar / cyc);
    const ch = parseChord(d.prog[inCyc % d.prog.length]);
    const nextCh = parseChord(d.prog[(inCyc + 1) % d.prog.length]);
    const root = d.key + ch.root;
    const sw = d.swing ?? 0;
    const at = (i: number) => t0 + i * sd + (i % 2 === 1 ? sw * sd : 0) + (Math.random() - 0.5) * 0.006;
    // 4周に1回、最後の2小節はドラムを抜いて変化をつける（展開）
    const breakdown = loop % 4 === 3 && inCyc >= cyc - 2;
    const on = (from?: number) => intensity >= (from ?? 0);
    const durTo = (pat: string, i: number) => { let j = i + 1; while (j < pat.length && pat[j] === '.') j++; return (Math.min(j, pat.length) - i) * sd; };
    const vel = (ch2: string) => (ch2 === 'x' || ch2 === 'X' ? 1 : ch2 === 'o' ? 0.55 : 0);
    // 省電力：和音を薄くし、パッドは2小節に1回、アルペジオは間引く
    const lite = this.lite;

    // ドラム
    const dr = d.drums;
    if (dr && on(dr.from) && !breakdown) {
      const g = (dr.g ?? 0.5) * (0.75 + intensity * 0.35);
      for (let i = 0; i < steps; i++) {
        const t = at(i);
        if (dr.k && vel(dr.k[i])) inst.kick(c, o, t, 0.42 * g * vel(dr.k[i]));
        if (dr.s && vel(dr.s[i])) inst.snare(c, o, t, 0.16 * g * vel(dr.s[i]));
        if (dr.r && vel(dr.r[i])) inst.rim(c, o, t, 0.1 * g * vel(dr.r[i]));
        if (dr.h && vel(dr.h[i])) inst.hat(c, o, t, 0.05 * g * vel(dr.h[i]) * (i % 4 === 0 ? 1 : 0.7));
        if (dr.o && vel(dr.o[i])) inst.hat(c, o, t, 0.035 * g * vel(dr.o[i]), true);
        if (dr.sh && vel(dr.sh[i])) inst.shaker(c, o, t, 0.03 * g * vel(dr.sh[i]) * (i % 2 ? 0.7 : 1));
        if (dr.br && vel(dr.br[i])) inst.brush(c, o, t, 0.028 * g * vel(dr.br[i]), sd * 1.8);
      }
    }
    // ベース
    const b = d.bass;
    if (b && on(b.from)) {
      const lo = 36 + ((b.oct ?? -1) + 1) * 12;
      const r0 = ((root - lo) % 12 + 12) % 12 + lo;
      for (let i = 0; i < steps; i++) {
        const k = b.pat[i];
        if (!k || k === '.') continue;
        let n = r0;
        if (k === 'f') n = r0 + 7; else if (k === 'o') n = r0 + 12; else if (k === 't') n = r0 + ch.iv[1]; else if (k === 's') n = r0 + (ch.iv[3] ?? 10);
        else if (k === 'a') { const nr = ((d.key + nextCh.root - lo) % 12 + 12) % 12 + lo; n = nr + (nr > r0 ? -1 : 1); }
        const dur = Math.min(durTo(b.pat, i), sd * 6) * 0.92;
        if (b.inst === 'sub') inst.sub(c, o, n, at(i), dur, b.g ?? 0.18);
        else inst.bass(c, o, n, at(i), dur, b.g ?? 0.18, b.bright ?? 600);
      }
    }
    // パッド
    const p = d.pad;
    const every = lite ? Math.max(2, p?.every ?? 1) : p?.every ?? 1;
    if (p && on(p.from) && inCyc % every === 0) {
      const notes = voicing(root, ch.iv, 52 + (p.oct ?? 0) * 12, lite ? 3 : 4);
      const dur = this.barDur * every;
      if (p.inst === 'strings') inst.strings(c, o, notes, t0, dur, p.g ?? 0.015);
      else if (p.inst === 'organ') inst.organ(c, o, notes, t0, dur, p.g ?? 0.02);
      else if (p.inst === 'warm') for (const n of notes) pad(c, o, { f: midi(n), t: t0, dur, gain: p.g ?? 0.015, type: 'triangle', a: 0.4, rel: 0.8, lp: p.lp ?? 1200 });
      else inst.padChord(c, o, notes, t0, dur, p.g ?? 0.012, p.lp ?? 1400);
    }
    // コード伴奏
    const cp = d.comp;
    if (cp && on(cp.from)) {
      const notes = voicing(root, ch.iv, 55 + (cp.oct ?? 0) * 12, lite ? 3 : cp.top ?? 4);
      for (let i = 0; i < steps; i++) {
        const k = cp.pat[i];
        if (!k || k === '.') continue;
        const dur = Math.min(durTo(cp.pat, i), sd * 8);
        const g = (cp.g ?? 0.04) * (k === 'X' ? 1.3 : 1) * (0.9 + Math.random() * 0.2);
        notes.forEach((n, j) => playInst(c, o, cp.inst, n, at(i) + j * 0.006, dur, g / Math.sqrt(notes.length)));
      }
    }
    // アルペジオ
    const ar = d.arp;
    if (ar && on(ar.from)) {
      const notes = voicing(root, ch.iv, 60 + ((ar.oct ?? 1) - 1) * 12, 5);
      const seq = ar.order === 'down' ? [...notes].reverse() : ar.order === 'updown' ? [...notes, ...notes.slice(1, -1).reverse()] : notes;
      let k = 0;
      for (let i = 0; i < steps; i++) {
        if (ar.pat[i] !== 'x' || (lite && i % 2 === 1)) continue;
        playInst(c, o, ar.inst, seq[k++ % seq.length], at(i), sd * 1.6, (ar.g ?? 0.03) * (i % 4 === 0 ? 1 : 0.75));
      }
    }
    // 旋律（3周に1周は休んで、伴奏だけにする）
    const m = d.mel;
    if (m && on(m.from) && loop % 3 !== 2) {
      const mel = melody(d, loop % 2);
      for (const nt of mel[inCyc] ?? []) playInst(c, o, m.inst, nt.n, at(nt.step), nt.len * sd, m.g ?? 0.04);
    }
  }
}

// ===== コントローラー =====
export const nowPlaying = signal<{ id: string; name: string } | null>(null);

class Music {
  private cur: Player | null = null;
  private old: Player[] = [];
  private poolKey = '';
  private poolIdx = new Map<string, number>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private intensity = 0.5;
  /** 同じ曲を何周したら次の曲へ移るか */
  private LOOPS_PER_TRACK = 3;
  private suppressed = false;

  /** 画面に応じた曲のプールを選ぶ。同じプールなら曲を続ける */
  setPool(key: string | null) {
    if (key === this.poolKey) return;
    this.poolKey = key ?? '';
    if (!key || !POOLS[key]) { this.stop(1.2); return; }
    const list = POOLS[key];
    // 今の曲が新しいプールにも含まれていれば、切り替えずに続ける
    if (this.cur && list.includes(this.cur.def.id)) return;
    const i = this.poolIdx.get(key) ?? 0;
    this.poolIdx.set(key, (i + 1) % list.length);
    this.play(list[i % list.length]);
  }

  get pool() { return this.poolKey; }

  /** 実況中などに BGM を完全に止める */
  suppress(on: boolean) {
    if (this.suppressed === on) return;
    this.suppressed = on;
    if (on) this.stop(1.5);
    else if (this.poolKey) { const k = this.poolKey; this.poolKey = ''; this.setPool(k); }
  }

  setIntensity(v: number) { this.intensity = Math.max(0, Math.min(1, v)); }

  play(id: string, fade = 1.8) {
    const def = TRACKS[id];
    if (!def || this.suppressed) return;
    const o = audio.out('bgm');
    nowPlaying.value = { id, name: def.name };
    if (!o) { this.stopPlayers(0.2); this.ensureTimer(); this.pendingId = id; return; }
    this.pendingId = null;
    if (this.cur?.def.id === id) return;
    this.stopPlayers(fade);
    const start = o.ctx.currentTime + 0.12;
    this.cur = new Player(def, o.ctx, o.dest, start, fade);
    this.ensureTimer();
  }
  private pendingId: string | null = null;

  /** プール内の次の曲へ */
  next() {
    const list = POOLS[this.poolKey];
    if (!list) return;
    const i = this.poolIdx.get(this.poolKey) ?? 0;
    this.poolIdx.set(this.poolKey, (i + 1) % list.length);
    this.play(list[i % list.length]);
  }

  stop(fade = 1.2) {
    this.stopPlayers(fade);
    this.pendingId = null;
    nowPlaying.value = null;
  }
  private stopPlayers(fade: number) {
    if (this.cur) { this.cur.stop(fade); this.old.push(this.cur); this.cur = null; }
    setTimeout(() => { this.old = this.old.slice(-2); }, fade * 1000 + 100);
  }

  private ensureTimer() {
    if (this.timer) return;
    this.timer = setInterval(() => this.pump(), 120);
  }

  /** 音量0やミュートから戻ったとき、止めていた曲を再開する */
  resume() {
    if (this.cur || this.suppressed) return;
    const id = this.pendingId ?? nowPlaying.value?.id;
    if (id) { this.pendingId = null; nowPlaying.value = null; this.play(id, 1.2); }
  }

  /** 処理負荷の計測（自動テスト用） */
  readonly stats = { pumps: 0, ms: 0, maxMs: 0 };
  private pump() {
    const t0 = performance.now();
    this.pumpInner();
    const dt = performance.now() - t0;
    this.stats.pumps++; this.stats.ms += dt; this.stats.maxMs = Math.max(this.stats.maxMs, dt);
  }
  private pumpInner() {
    const ctx = audio.ctx;
    if (!ctx || ctx.state !== 'running') return;
    if (!audio.out('bgm')) {
      // 無音のあいだは予約しない（CPU 節約）。復帰時に小節頭から再開する
      if (this.cur) { this.pendingId = this.cur.def.id; this.cur.stop(0.3); this.cur = null; }
      return;
    }
    if (!this.cur) { this.resume(); return; }
    const ahead = audio.isHidden ? 3.5 : 0.9;
    this.cur.pump(ahead, this.intensity);
    if (this.cur.loops >= this.LOOPS_PER_TRACK && POOLS[this.poolKey]?.length > 1) this.next();
  }
}

export const music = new Music();

/** 検証用：曲をオフラインでレンダリングする（ブラウザの OfflineAudioContext を使用） */
export async function renderTrackOffline(id: string, bars = 8, intensity = 0.7, startBar = 0): Promise<AudioBuffer> {
  const def = TRACKS[id];
  const barDur = ((def.meter ?? 4) * 60) / def.bpm;
  const dur = barDur * bars + 3;
  const oc = new OfflineAudioContext(2, Math.ceil(dur * 44100), 44100);
  const p = new Player(def, oc as any, oc.destination, 0, 0.01, 0, null);
  for (let b = 0; b < bars; b++) p.renderAt(startBar + b, 0.02 + b * p.barDur, intensity);
  return oc.startRendering();
}
