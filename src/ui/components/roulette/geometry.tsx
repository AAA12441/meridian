// ベッティングテーブルの座標系とヒットテスト（表示位置と当選対象を同じ関数から導く）
import { numAt, outsideNumbers, type BetKind, type OutsideKind } from '../../../casino/roulette';

export const ZW = 56;          // 0の幅
export const W = 60;           // 数字セル幅
export const H = 60;           // 数字セル高さ
export const GRID_R = ZW + W * 12;
export const CW = 64;          // コラム（2:1）幅
export const DOZ_Y = H * 3;    // ダズン段の上端
export const DOZ_H = 48;
export const EVEN_Y = DOZ_Y + DOZ_H;
export const EVEN_H = 48;
export const T = 12;           // 境界線の判定幅
export const PAD = 14;
export const VIEW = { x: -PAD, y: -PAD, w: GRID_R + CW + PAD * 2, h: EVEN_Y + EVEN_H + PAD * 2 };
export const EVEN_KINDS: OutsideKind[] = ['low', 'even', 'red', 'black', 'odd', 'high'];

export interface Spot { kind: BetKind; numbers: number[] }

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const sortN = (a: number[]) => [...a].sort((x, y) => x - y);

/** SVG座標からベット対象を求める */
export function hitTest(x: number, y: number): Spot | null {
  if (x < -PAD || y < -PAD || x > GRID_R + CW + PAD || y > EVEN_Y + EVEN_H + PAD) return null;
  // アウトサイド
  if (y > DOZ_Y + T) {
    if (x < ZW || x > GRID_R) return null;
    if (y <= EVEN_Y) { const v = clamp(Math.floor((x - ZW) / (W * 4)) + 1, 1, 3); return { kind: 'dozen', numbers: outsideNumbers('dozen', v) }; }
    if (y <= EVEN_Y + EVEN_H) { const k = EVEN_KINDS[clamp(Math.floor((x - ZW) / (W * 2)), 0, 5)]; return { kind: k, numbers: outsideNumbers(k) }; }
    return null;
  }
  if (x > GRID_R + 4) {
    if (y < 0 || y > DOZ_Y) return null;
    const row = clamp(Math.floor(y / H), 0, 2);
    return { kind: 'column', numbers: outsideNumbers('column', 3 - row) };
  }
  if (x < ZW - T) return y >= -T && y <= DOZ_Y ? { kind: 'straight', numbers: [0] } : null;
  const fx = (x - ZW) / W, fy = y / H;
  const vx = Math.round(fx), hy = Math.round(fy);
  const nearV = Math.abs(fx - vx) * W <= T;
  const nearH = Math.abs(fy - hy) * H <= T;
  // 外側の辺（下端）：ストリート・シックスライン・ファーストフォー
  if (hy === 3 && nearH) {
    if (nearV && vx === 0) return { kind: 'firstfour', numbers: [0, 1, 2, 3] };
    if (nearV && vx >= 1 && vx <= 11) { const c = vx - 1; return { kind: 'sixline', numbers: Array.from({ length: 6 }, (_, i) => c * 3 + 1 + i) }; }
    const c = clamp(Math.floor(fx), 0, 11);
    return { kind: 'street', numbers: [c * 3 + 1, c * 3 + 2, c * 3 + 3] };
  }
  const row = clamp(Math.floor(fy), 0, 2);
  // 0との境界：スプリット（0-1/0-2/0-3）とトリオ
  if (vx === 0 && nearV) {
    if (nearH && hy === 1) return { kind: 'trio', numbers: [0, 2, 3] };
    if (nearH && hy === 2) return { kind: 'trio', numbers: [0, 1, 2] };
    return { kind: 'split', numbers: [0, numAt(0, row)] };
  }
  const col = clamp(Math.floor(fx), 0, 11);
  const innerV = nearV && vx >= 1 && vx <= 11;
  const innerH = nearH && hy >= 1 && hy <= 2;
  if (innerV && innerH) return { kind: 'corner', numbers: sortN([numAt(vx - 1, hy - 1), numAt(vx, hy - 1), numAt(vx - 1, hy), numAt(vx, hy)]) };
  if (innerV) return { kind: 'split', numbers: sortN([numAt(vx - 1, row), numAt(vx, row)]) };
  if (innerH) return { kind: 'split', numbers: sortN([numAt(col, hy - 1), numAt(col, hy)]) };
  return { kind: 'straight', numbers: [numAt(col, row)] };
}

const colOf = (n: number) => Math.floor((n - 1) / 3);
const rowOf = (n: number) => 3 - (((n - 1) % 3) + 1);

/** ベットのチップを描く位置（hitTestの逆） */
export function spotPos(b: Spot): { x: number; y: number } {
  const ns = sortN(b.numbers);
  switch (b.kind) {
    case 'straight': {
      const n = ns[0];
      if (n === 0) return { x: ZW / 2, y: DOZ_Y / 2 };
      return { x: ZW + colOf(n) * W + W / 2, y: rowOf(n) * H + H / 2 };
    }
    case 'split': {
      if (ns[0] === 0) return { x: ZW, y: rowOf(ns[1]) * H + H / 2 };
      const [a, c] = ns;
      if (colOf(a) === colOf(c)) return { x: ZW + colOf(a) * W + W / 2, y: Math.max(rowOf(a), rowOf(c)) * H };
      return { x: ZW + Math.max(colOf(a), colOf(c)) * W, y: rowOf(a) * H + H / 2 };
    }
    case 'street': return { x: ZW + colOf(ns[0]) * W + W / 2, y: DOZ_Y };
    case 'trio': return { x: ZW, y: ns.includes(1) ? 2 * H : H };
    case 'corner': return { x: ZW + (colOf(ns[0]) + 1) * W, y: (Math.min(...ns.map(rowOf)) + 1) * H };
    case 'firstfour': return { x: ZW, y: DOZ_Y };
    case 'sixline': return { x: ZW + (colOf(ns[0]) + 1) * W, y: DOZ_Y };
    case 'dozen': return { x: ZW + Math.floor((ns[0] - 1) / 12) * W * 4 + W * 2, y: DOZ_Y + DOZ_H / 2 };
    case 'column': return { x: GRID_R + CW / 2, y: (3 - (((ns[0] - 1) % 3) + 1)) * H + H / 2 };
    default: return { x: ZW + EVEN_KINDS.indexOf(b.kind as OutsideKind) * W * 2 + W, y: EVEN_Y + EVEN_H / 2 };
  }
}

export function cellRect(n: number) {
  if (n === 0) return { x: 0, y: 0, w: ZW, h: DOZ_Y };
  return { x: ZW + colOf(n) * W, y: rowOf(n) * H, w: W, h: H };
}

/** タップ位置の近くにある別のベット対象（境界付近で選び直すための候補）。最初が実際にタップした対象 */
export function candidatesAt(x: number, y: number, r = 15): Spot[] {
  const out: Spot[] = [];
  const seen = new Set<string>();
  const offs: [number, number][] = [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, r], [r, -r], [-r, -r]];
  for (const [dx, dy] of offs) {
    const s = hitTest(x + dx, y + dy);
    if (!s) continue;
    const k = `${s.kind}:${[...s.numbers].sort((a, b) => a - b).join('-')}`;
    if (seen.has(k)) continue;
    seen.add(k); out.push(s);
  }
  return out;
}
