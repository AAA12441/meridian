// 乱数源。市場は再現可能なシード付きPRNG、カジノは暗号論的乱数（テスト時は差し替え可能）。

export interface Rng {
  /** [0,1) の一様乱数 */
  next(): number;
}

/** sfc32 ベースのシード付きPRNG。状態をシリアライズ可能。 */
export class SeededRng implements Rng {
  s: [number, number, number, number];
  constructor(seed: number | [number, number, number, number]) {
    if (Array.isArray(seed)) {
      this.s = [...seed] as [number, number, number, number];
    } else {
      let h = seed >>> 0 || 0x9e3779b9;
      const sm = () => {
        h = (h + 0x6d2b79f5) >>> 0;
        let t = h;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return (t ^ (t >>> 14)) >>> 0;
      };
      this.s = [sm(), sm(), sm(), sm()];
      for (let i = 0; i < 12; i++) this.next();
    }
  }
  next(): number {
    let [a, b, c, d] = this.s;
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    const t = (((a + b) >>> 0) + d) >>> 0;
    d = (d + 1) >>> 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) >>> 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) >>> 0;
    this.s = [a, b, c, d];
    return t / 4294967296;
  }
}

/** 暗号論的乱数（実プレイ用カジノ抽選） */
export class CryptoRng implements Rng {
  private buf = new Uint32Array(64);
  private i = 64;
  next(): number {
    if (this.i >= 64) {
      crypto.getRandomValues(this.buf);
      this.i = 0;
    }
    // 53bit精度
    const hi = this.buf[this.i++] >>> 5;
    if (this.i >= 64) { crypto.getRandomValues(this.buf); this.i = 0; }
    const lo = this.buf[this.i++] >>> 6;
    return (hi * 67108864 + lo) / 9007199254740992;
  }
}

export const randInt = (r: Rng, n: number) => Math.floor(r.next() * n);
export const pick = <T>(r: Rng, arr: readonly T[]): T => arr[randInt(r, arr.length)];

/** 標準正規乱数（Box-Muller） */
export function gauss(r: Rng): number {
  let u = 0;
  while (u === 0) u = r.next();
  const v = r.next();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** 裾の厚い分布（自由度4のt分布を分散1に正規化） */
export function fatTail(r: Rng): number {
  const z = gauss(r);
  let chi = 0;
  for (let i = 0; i < 4; i++) { const g = gauss(r); chi += g * g; }
  return (z / Math.sqrt(chi / 4)) / Math.SQRT2;
}

export function weighted<T>(r: Rng, items: readonly { w: number; v: T }[]): T {
  let total = 0;
  for (const it of items) total += it.w;
  let x = r.next() * total;
  for (const it of items) { x -= it.w; if (x < 0) return it.v; }
  return items[items.length - 1].v;
}
