// 企業ロゴ（LogoSpec から手続き的に描く16種のオリジナル図形）
import type { JSX } from 'preact';
import type { Company } from '../../../engine/types';
import type { LogoSpec } from '../../../engine/wx/companyTypes';
import { profileOf } from '../../../engine/wx/seed';
import { INDUSTRY_DEFS } from '../../../engine/wx';
import { Logo } from '../common';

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

/** 企業のロゴ：プロフィール→ロゴ指定、なければ産業とティッカーから生成、産業もなければ従来のモノグラム */
export function CoLogo({ c, size = 28 }: { c: Pick<Company, 'ticker' | 'hue' | 'shape' | 'ind' | 'cty'>; size?: number }) {
  const p = profileOf(c);
  if (p) return <CompanyLogo spec={p.logo} size={size} />;
  if (c.cty && c.cty !== 'mizuho') return <CompanyLogo spec={fallbackLogo(c.ticker, c.ind)} size={size} />;
  return <Logo c={c} size={size} />;
}
