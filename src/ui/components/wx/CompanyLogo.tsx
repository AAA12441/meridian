// 企業ロゴ（LogoSpec から手続き的に描く16種のオリジナル図形）
import type { JSX } from 'preact';
import type { Company } from '../../../engine/types';
import type { LogoSpec } from '../../../engine/wx/companyTypes';
import { INDUSTRY_DEFS } from '../../../engine/wx';
import { FRAMES, MOTIF_MAP } from '../../../engine/logo/motifs';
import { logoColors, logoFor, type LogoSpec2 } from '../../../engine/logo/classify';
import { lcoDef } from '../../../engine/lco/catalog';
import { useId } from 'preact/hooks';
import { layerColors, layerLogo, layerViewBox, type LayerSpec } from '../../../engine/logo/layers';
import { ACCENTS, BASES, OVERLAYS, RINGS, SYMBOLS } from '../../../engine/logo/parts_gen';
import type { LogoInput } from '../../../engine/logo/classify';
import { game } from '../../store';

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** プロフィールのない企業：ティッカーのハッシュと産業から決める */
export function fallbackLogo(ticker: string, ind?: string): LogoSpec {
  const h = hash(ticker);
  const idx = Math.max(0, INDUSTRY_DEFS.findIndex((d) => d.id === ind));
  const hue = (idx * 360 / INDUSTRY_DEFS.length + ((h >>> 8) % 30) - 15 + 360) % 360;
  return { mark: h % 16, c1: `hsl(${hue.toFixed(0)} 68% 62%)`, c2: `hsl(${((hue + 38) % 360).toFixed(0)} 52% 44%)` };
}

function mark(m: number, a: string, b: string): JSX.Element[] {
  switch (m % 16) {
    case 0: return [<circle cx="16" cy="16" r="9" fill="none" stroke={a} stroke-width="3.2" />, <circle cx="16" cy="16" r="3.2" fill={b} />, <path d="M16 7a9 9 0 0 1 9 9" fill="none" stroke={b} stroke-width="3.2" />];
    case 1: return [<path d="M16 5L27 16L16 27L5 16Z" fill={a} />, <path d="M16 10.5L21.5 16L16 21.5L10.5 16Z" fill={b} />];
    case 2: return [<path d="M6 24L14 9L22 24Z" fill={a} opacity="0.95" />, <path d="M12 24L19 11.5L26 24Z" fill={b} opacity="0.9" />];
    case 3: return [<path d="M18.5 4L8 18H15L12.5 28L24 13H17Z" fill={a} />, <path d="M17 13H24L21 17Z" fill={b} />];
    case 4: return [<path d="M7 25C7 13 15 6 26 6C26 18 19 25 7 25Z" fill={a} />, <path d="M8.5 23.5L21 11" stroke={b} stroke-width="1.8" stroke-linecap="round" />];
    case 5: return [<path d="M16 4.5L26 10.25V21.75L16 27.5L6 21.75V10.25Z" fill="none" stroke={a} stroke-width="2.6" />, <path d="M16 11L20.5 13.6V18.4L16 21L11.5 18.4V13.6Z" fill={b} />];
    case 6: return [<path d="M4 13q3-4 6 0t6 0t6 0t6 0" fill="none" stroke={a} stroke-width="2.8" stroke-linecap="round" />, <path d="M4 20q3-4 6 0t6 0t6 0t6 0" fill="none" stroke={b} stroke-width="2.8" stroke-linecap="round" />];
    case 7: {
      let d = '';
      for (let i = 0; i < 20; i++) {
        const a0 = (i * Math.PI) / 10, a1 = ((i + 1) * Math.PI) / 10, r = i % 2 ? 8.2 : 11;
        d += `${i ? 'L' : 'M'}${(16 + Math.cos(a0) * r).toFixed(2)} ${(16 + Math.sin(a0) * r).toFixed(2)}L${(16 + Math.cos(a1) * r).toFixed(2)} ${(16 + Math.sin(a1) * r).toFixed(2)}`;
      }
      return [<path d={d + 'Z'} fill={a} />, <circle cx="16" cy="16" r="4.2" fill={b} />];
    }
    case 8: {
      let d = '';
      for (let i = 0; i < 8; i++) {
        const ang = -Math.PI / 2 + (i * Math.PI) / 4, r = i % 2 ? 4.2 : 11.5;
        d += `${i ? 'L' : 'M'}${(16 + Math.cos(ang) * r).toFixed(2)} ${(16 + Math.sin(ang) * r).toFixed(2)}`;
      }
      return [<path d={d + 'Z'} fill={a} />, <circle cx="16" cy="16" r="2.4" fill={b} />];
    }
    case 9: return [<rect x="7" y="8" width="18" height="4.4" rx="1.2" fill={a} />, <rect x="9" y="14" width="18" height="4.4" rx="1.2" fill={b} />, <rect x="5" y="20" width="18" height="4.4" rx="1.2" fill={a} opacity="0.75" />];
    case 10: return [<path d="M6 21L16 9L26 21" fill="none" stroke={a} stroke-width="3.6" stroke-linejoin="round" stroke-linecap="round" />, <path d="M11 25L16 19L21 25" fill="none" stroke={b} stroke-width="3" stroke-linejoin="round" stroke-linecap="round" />];
    case 11: return [<path d="M4 16Q16 4 28 16Q16 28 4 16Z" fill={a} />, <circle cx="16" cy="16" r="4.4" fill={b} />, <circle cx="17.4" cy="14.6" r="1.3" fill={a} />];
    case 12: return [<path d="M4 25L12.5 10L17 17L20.5 12.5L28 25Z" fill={a} />, <path d="M12.5 10L15 14.4H10Z" fill={b} />, <circle cx="23.5" cy="8.5" r="2.4" fill={b} />];
    case 13: return [<path d="M6 10H13V22H26" fill="none" stroke={a} stroke-width="2.4" />, <path d="M13 16H20V8" fill="none" stroke={b} stroke-width="2.4" />, <circle cx="6" cy="10" r="2.4" fill={a} />, <circle cx="26" cy="22" r="2.4" fill={a} />, <circle cx="20" cy="8" r="2.4" fill={b} />];
    case 14: return [<path d="M16 4C16 4 7.5 14.5 7.5 19.5A8.5 8.5 0 0 0 24.5 19.5C24.5 14.5 16 4 16 4Z" fill={a} />, <path d="M12.2 20A4 4 0 0 0 16 24" fill="none" stroke={b} stroke-width="2" stroke-linecap="round" />];
    case 15: return [<path d="M20 5.5A11 11 0 1 0 20 26.5A8.5 8.5 0 1 1 20 5.5Z" fill={a} />, <circle cx="22.5" cy="16" r="2.6" fill={b} />];
  }
  return [];
}

export function CompanyLogo({ spec, size = 28, title }: { spec: LogoSpec; size?: number; title?: string }) {
  return (
    <svg class="logo co-logo" width={size} height={size} viewBox="0 0 32 32" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : 'true'}>
      <rect width="32" height="32" rx="6" fill="#0f1620" />
      <rect width="32" height="32" rx="6" fill={spec.c1} opacity="0.1" />
      <rect x="0.5" y="0.5" width="31" height="31" rx="5.5" fill="none" stroke={spec.c1} stroke-opacity="0.28" />
      {mark(spec.mark, spec.c1, spec.c2)}
    </svg>
  );
}

/** v20.1：業種の図柄＋色のロゴ（素材は engine/logo/motifs.ts、判別は engine/logo/classify.ts） */
export function BrandLogo({ spec, size = 28, title }: { spec: LogoSpec2; size?: number; title?: string }) {
  const m = MOTIF_MAP[spec.motif] ?? MOTIF_MAP.spark;
  const fr = FRAMES.find((f) => f.id === spec.frame) ?? FRAMES[0];
  const col = logoColors(spec);
  const paint = (p?: string) => (!p || p === 'none' ? 'none' : (col as Record<string, string>)[p]);
  return (
    <svg class="logo co-logo" width={size} height={size} viewBox="0 0 32 32" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : 'true'}>
      <path d={fr.d} fill={col.bg} stroke={col.edge} stroke-width="1" />
      {m.parts.map((p) => <path d={p.d} fill={paint(p.fill ?? 'a')} stroke={paint(p.stroke)} stroke-width={p.w} stroke-linecap={p.cap} stroke-linejoin="round" />)}
    </svg>
  );
}

/** v26.5：レイヤー部品を重ねたロゴ（部品は engine/logo/parts_gen.ts、選び方と色は engine/logo/layers.ts） */
export function LayerLogo({ spec, size = 28, title }: { spec: LayerSpec; size?: number; title?: string }) {
  const id = 'lgc' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const col = layerColors(spec);
  const base = BASES[spec.base] ?? BASES[0];
  return (
    <svg class="logo co-logo" width={size} height={size} viewBox={layerViewBox(spec)} role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : 'true'}>
      {spec.ovl >= 0 && <clipPath id={id}><path d={base} clip-rule="evenodd" /></clipPath>}
      <path d={base} fill={col.base} fill-rule="evenodd" stroke={col.edge} stroke-width={col.edge ? 4 : undefined} />
      {spec.ovl >= 0 && <path d={OVERLAYS[spec.ovl]} fill={col.ovl} fill-rule="evenodd" clip-path={`url(#${id})`} />}
      <path d={SYMBOLS[spec.sym] ?? SYMBOLS.gen_01} fill={col.sym} fill-rule="evenodd" />
      {spec.acc >= 0 && <path d={ACCENTS[spec.acc]} fill={col.acc} fill-rule="evenodd" />}
      {spec.ring >= 0 && <path d={RINGS[spec.ring]} fill={col.ring} fill-rule="evenodd" />}
    </svg>
  );
}

/** 会社の情報からロゴの入力を作る（標準銘柄から格上げした会社は細かい業種も使う） */
export function logoInputOf(c: Pick<Company, 'ticker' | 'ind'> & Partial<Pick<Company, 'name' | 'sector' | 'lidx' | 'id' | 'pf'>>): LogoInput {
  // プレイヤーの会社が上場した銘柄は、会社の画面と同じロゴ
  if (c.pf) { const f = game.firm?.st.firms.find((x) => String(x.id) === String(c.pf)); if (f) return { key: `firm:${f.id}`, name: f.name, firm: f.ind }; }
  return { key: c.ticker, name: c.name, ind: c.ind, sector: c.sector, sub: c.lidx !== undefined ? lcoDef(c.lidx).sub : undefined };
}
export function logoOfCompany(c: Parameters<typeof logoInputOf>[0]): LogoSpec2 { return logoFor(logoInputOf(c)); }

/** 企業のロゴ：すべての会社をレイヤー部品の組み合わせで描く（v26.5。v20.1 の図柄＋枠から切り替え） */
export function CoLogo({ c, size = 28 }: { c: Pick<Company, 'ticker' | 'hue' | 'shape' | 'ind' | 'cty'> & Partial<Pick<Company, 'name' | 'sector' | 'lidx' | 'id' | 'pf'>>; size?: number }) {
  return <LayerLogo spec={layerLogo(logoInputOf(c))} size={size} />;
}

/** 一覧の行（詳しい銘柄・標準銘柄）のロゴ。標準銘柄を格上げしても同じロゴになる */
export function rowLogoInput(r: { ticker: string; name: string; ind?: string; sector?: string; i?: number }): LogoInput {
  return { key: r.ticker, name: r.name, ind: r.ind, sector: r.sector, sub: r.i !== undefined ? lcoDef(r.i).sub : undefined };
}
export function RowLogo({ r, size = 28 }: { r: { ticker: string; name: string; ind?: string; sector?: string; i?: number }; size?: number }) {
  return <LayerLogo spec={layerLogo(rowLogoInput(r))} size={size} />;
}
