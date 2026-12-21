// v26.6：娯楽（カジノ・宝くじ・競馬）の画像素材。
// 元は Codex で生成したシート（/mnt/project-files/casino/src/）で、scripts/casino_assets.py が切り分けて
// src/assets/casino/*.webp にする。ビルドでは単一の HTML に埋め込まれる（vite-plugin-singlefile）。
// 絵は見た目だけで、抽選・配当・結果には関わらない。
import { signal } from '@preact/signals';

const files = import.meta.glob('../assets/casino/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

const imgs = new Map<string, HTMLImageElement>();
/** v43.1：読み込みに失敗した素材の名前（以後は画像を使わず、従来の図に戻す） */
const failed = new Set<string>();
export const artFailed = (name: string) => failed.has(name);
/** 失敗が増えるたびに進む番号（読んだ画面が描き直される） */
export const artRev = signal(0);
export function markArtFailed(name: string) { if (!failed.has(name)) { failed.add(name); artRev.value++; } }

/** 素材の URL（無い・読み込みに失敗した場合は undefined。呼び出し側は従来の描き方に戻す） */
export function art(name: string): string | undefined {
  return failed.has(name) ? undefined : files[`../assets/casino/${name}.webp`];
}

/** 画面を開いたときに絵柄を先に読み込んで展開しておく（回転中に空白のマスが一瞬出ないように）。失敗したものは従来の図に */
export function preloadArt(names: string[]) {
  if (typeof Image === 'undefined') return;
  for (const n of names) {
    const url = art(n);
    if (!url || imgs.has(n)) continue;
    const im = new Image();
    im.src = url;
    imgs.set(n, im);
    im.decode?.().catch(() => { if (!(im.complete && im.naturalWidth > 0)) markArtFailed(n); });
  }
}

/** Canvas に描くための画像（読み込みが終わるまでは null。終わったら onReady を呼ぶ） */
export function artImage(name: string, onReady?: () => void): HTMLImageElement | null {
  const url = art(name);
  if (!url || typeof Image === 'undefined') return null;
  let im = imgs.get(name);
  if (!im) { im = new Image(); im.decoding = 'async'; im.src = url; imgs.set(name, im); }
  if (im.complete && im.naturalWidth > 0) return im;
  if (onReady) {
    im.addEventListener('load', onReady, { once: true });
    im.addEventListener('error', () => { markArtFailed(name); onReady(); }, { once: true }); // 失敗したら従来の図で描き直す
  }
  return null;
}

/** ビデオスロットの機種 id → 素材名の接頭辞 */
export const slotArt = (theme: string, sym: string) => art(`slot_${theme}_${sym}`);

/** チップの額 → 素材名 */
const CHIP_KEYS: [number, string][] = [[10_000_000, '10m'], [1_000_000, '1m'], [500_000, '500k'], [100_000, '100k'], [50_000, '50k'], [10_000, '10k'], [5_000, '5k'], [1_000, '1k'], [500, '500'], [100, '100']];
export function chipArt(v: number): string | undefined {
  for (const [k, n] of CHIP_KEYS) if (v >= k) return art(`chip_${n}`);
  return art('chip_100');
}

/** 競馬の毛色（COATS の並び）→ 肖像の番号（0 栗毛系・1 黒系・2 白・5 芦毛） */
const COAT_PORTRAIT = [0, 1, 1, 0, 0, 5, 2];
export const horsePortrait = (coat: number) => art(`portrait_${COAT_PORTRAIT[coat] ?? 0}`);
