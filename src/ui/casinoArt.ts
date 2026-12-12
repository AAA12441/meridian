// v26.6：娯楽（カジノ・宝くじ・競馬）の画像素材。
// 元は Codex で生成したシート（/mnt/project-files/casino/src/）で、scripts/casino_assets.py が切り分けて
// src/assets/casino/*.webp にする。ビルドでは単一の HTML に埋め込まれる（vite-plugin-singlefile）。
// 絵は見た目だけで、抽選・配当・結果には関わらない。
const files = import.meta.glob('../assets/casino/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

/** 素材の URL（無ければ undefined。呼び出し側は従来の描き方に戻す） */
export function art(name: string): string | undefined {
  return files[`../assets/casino/${name}.webp`];
}

const imgs = new Map<string, HTMLImageElement>();
/** Canvas に描くための画像（読み込みが終わるまでは null。終わったら onReady を呼ぶ） */
export function artImage(name: string, onReady?: () => void): HTMLImageElement | null {
  const url = art(name);
  if (!url || typeof Image === 'undefined') return null;
  let im = imgs.get(name);
  if (!im) { im = new Image(); im.decoding = 'async'; im.src = url; imgs.set(name, im); }
  if (im.complete && im.naturalWidth > 0) return im;
  if (onReady) im.addEventListener('load', onReady, { once: true });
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
