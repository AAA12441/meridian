// 企業ロゴのレイヤー合成（v26.5）：土台・重ね模様・業種の記号・飾り・外枠の部品（parts_gen.ts）を会社ごとに選び、
// レイヤーごとに別々の色で重ねる。決め方は会社の key のハッシュと業種だけ（乱数を使わない・保存しない）
import { ACCENTS, BASES, OVERLAYS, RINGS, SYMBOLS } from './parts_gen';
import { hash, pickMotif, SUB_RULES, type LogoInput } from './classify';

export interface LayerSpec {
  base: number;
  /** -1 は使わない */
  ovl: number; acc: number; ring: number;
  /** SYMBOLS のキー（業種の id、汎用は gen_01〜） */
  sym: string;
  scheme: number; hue: number;
  by: 'sub' | 'motif' | 'hash';
}
export interface LayerColors { base: string; edge?: string; ovl: string; sym: string; acc: string; ring: string }

/** 旧図柄（pickMotif の結果）→ 業種の記号。同じ図柄を使う業種のうち最初のもの */
const MOTIF_TO_SYM: Record<string, string> = {};
for (const [sub, m] of Object.entries(SUB_RULES)) if (!(m in MOTIF_TO_SYM) && SYMBOLS[sub]) MOTIF_TO_SYM[m] = sub;
export const GEN_SYMS = Object.keys(SYMBOLS).filter((k) => k.startsWith('gen_'));

/** 色の組み合わせの数 */
export const SCHEME_COUNT = 6;
export const SCHEME_NAMES = ['濃い地に白', '淡い地に濃い色', '黒に近い地に明るい色', '2色の地に白', '墨色の地に1色', '白地に1色'];

const cache = new Map<string, LayerSpec>();
export function layerLogo(x: LogoInput): LayerSpec {
  const ck = `${x.key}|${x.name ?? ''}|${x.sub ?? ''}|${x.firm ?? ''}|${x.ind ?? ''}|${x.sector ?? ''}`;
  const hit = cache.get(ck);
  if (hit) return hit;
  const H = (t: string) => hash(`${x.key}#${t}`);
  let sym: string, by: LayerSpec['by'];
  if (x.sub && SYMBOLS[x.sub]) { sym = x.sub; by = 'sub'; }
  else {
    const p = pickMotif(x);
    const s = p.by !== 'hash' ? MOTIF_TO_SYM[p.m.id] : undefined;
    if (s) { sym = s; by = 'motif'; } else { sym = GEN_SYMS[H('g') % GEN_SYMS.length]; by = 'hash'; }
  }
  const pick = (t: string, n: number, pct: number) => (H(t + '?') % 100 < pct ? H(t) % n : -1);
  const out: LayerSpec = {
    base: H('b') % BASES.length,
    ovl: pick('o', OVERLAYS.length, 65),
    acc: pick('a', ACCENTS.length, 40),
    ring: pick('r', RINGS.length, 35),
    sym, scheme: H('s') % SCHEME_COUNT, hue: H('h') % 360, by,
  };
  cache.set(ck, out);
  return out;
}

/** レイヤーごとの色（記号は必ず地と見分けられる明るさの差を付ける） */
export function layerColors(sp: Pick<LayerSpec, 'scheme' | 'hue'>): LayerColors {
  const h = sp.hue, h2 = (h + 40) % 360, hc = (h + 160) % 360;
  const c = (hh: number, s: number, l: number) => `hsl(${hh} ${s}% ${l}%)`;
  switch (sp.scheme) {
    case 0: return { base: c(h, 62, 38), ovl: c(h, 62, 49), sym: '#ffffff', acc: c(h2, 90, 76), ring: c(h, 55, 34) };
    case 1: return { base: c(h, 70, 93), edge: c(h, 40, 80), ovl: c(h, 62, 85), sym: c(h, 62, 30), acc: c(hc, 72, 46), ring: c(h, 45, 52) };
    case 2: return { base: c(h, 26, 13), ovl: c(h, 34, 21), sym: c(h, 80, 64), acc: c(h2, 90, 72), ring: c(h, 50, 42) };
    case 3: return { base: c(h, 64, 40), ovl: c(h2, 70, 47), sym: '#ffffff', acc: '#ffffff', ring: c(h2, 60, 38) };
    case 4: return { base: '#1e2530', ovl: c(h, 55, 30), sym: '#ffffff', acc: c(h, 85, 62), ring: c(h, 70, 52) };
    default: return { base: '#ffffff', edge: c(h, 25, 82), ovl: c(h, 70, 93), sym: c(h, 66, 38), acc: c(hc, 70, 48), ring: c(h, 66, 40) };
  }
}

/** 表示の範囲（外枠があるときは外枠まで、ないときは土台まで） */
export function layerViewBox(sp: Pick<LayerSpec, 'ring'>): string {
  return sp.ring >= 0 ? '12 12 232 232' : '28 28 200 200';
}
