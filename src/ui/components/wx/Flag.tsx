// 国旗（v18：実在の国旗を端末の国旗絵文字で表示する）
import type { JSX } from 'preact';
import { COUNTRY_DEFS, type FlagSpec } from '../../../engine/wx/countries';
import { DETAIL_ISO, WORLD_MAP, flagEmoji } from '../../../engine/wx/world/registry';

const W = 30, H = 20;

/** 紋章（-5..5 の座標系で定義し、中心と大きさで配置する） */
function emblem(kind: FlagSpec['emblem'], col: string, cx: number, cy: number, s: number, bg: string): JSX.Element | null {
  const k = s / 10;
  const g = (children: JSX.Element | JSX.Element[]) => <g transform={`translate(${cx} ${cy}) scale(${k})`}>{children}</g>;
  const star = (x: number, y: number, r: number) => {
    let d = '';
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rr = i % 2 ? r * 0.42 : r;
      d += `${i ? 'L' : 'M'}${(x + Math.cos(a) * rr).toFixed(2)} ${(y + Math.sin(a) * rr).toFixed(2)}`;
    }
    return <path d={d + 'Z'} fill={col} />;
  };
  switch (kind) {
    case 'none': return null;
    case 'star': return g(star(0, 0.3, 4.6));
    case 'stars3': return g([star(-3.2, 1.2, 2), star(0, -1.4, 2), star(3.2, 1.2, 2)]);
    case 'sun': {
      const rays: JSX.Element[] = [];
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI) / 6;
        rays.push(<line x1={Math.cos(a) * 2.9} y1={Math.sin(a) * 2.9} x2={Math.cos(a) * (i % 2 ? 4.2 : 4.8)} y2={Math.sin(a) * (i % 2 ? 4.2 : 4.8)} stroke={col} stroke-width="0.8" stroke-linecap="round" />);
      }
      return g([<circle r="2.3" fill={col} />, ...rays]);
    }
    case 'crescent': return g([<path d="M4 0A4 4 0 1 1 -4 0A4 4 0 1 1 4 0ZM3.7 -0.6A2.95 2.95 0 1 0 -2.2 -0.6A2.95 2.95 0 1 0 3.7 -0.6Z" fill={col} fill-rule="evenodd" transform="rotate(-25)" />, star(2.6, -2.2, 1.1)]);
    case 'ring': return g([<circle r="3.8" fill="none" stroke={col} stroke-width="1.1" />, <circle r="1.3" fill={col} />]);
    case 'diamond': return g([<path d="M0 -4.6L3.4 0L0 4.6L-3.4 0Z" fill={col} />, <path d="M0 -2.2L1.6 0L0 2.2L-1.6 0Z" fill={bg} />]);
    case 'wave': return g([
      <circle r="4.4" fill="none" stroke={col} stroke-width="0.7" />,
      <path d="M-3.4 -0.9q0.85 -1 1.7 0t1.7 0t1.7 0t1.7 0" fill="none" stroke={col} stroke-width="0.8" stroke-linecap="round" />,
      <path d="M-3.4 1.2q0.85 -1 1.7 0t1.7 0t1.7 0t1.7 0" fill="none" stroke={col} stroke-width="0.8" stroke-linecap="round" />,
    ]);
    case 'mountain': return g([<path d="M-4.8 3.4L-1.4 -2.6L0.4 0.4L1.8 -1.4L4.8 3.4Z" fill={col} />, <path d="M-1.4 -2.6L-0.5 -1L-2.3 -1Z" fill={bg} opacity="0.7" />]);
    case 'leaf': return g([<path d="M0 -4.8C3.2 -2.6 3.4 1.6 0 4.2C-3.4 1.6 -3.2 -2.6 0 -4.8Z" fill={col} />, <path d="M0 -3.2V4.8" stroke={bg} stroke-width="0.5" />]);
    case 'gear': {
      let d = '';
      const n = 8;
      for (let i = 0; i < n * 2; i++) {
        const a0 = (i * Math.PI) / n, a1 = ((i + 1) * Math.PI) / n;
        const r = i % 2 ? 3.4 : 4.4;
        d += `${i ? 'L' : 'M'}${(Math.cos(a0) * r).toFixed(2)} ${(Math.sin(a0) * r).toFixed(2)}L${(Math.cos(a1) * r).toFixed(2)} ${(Math.sin(a1) * r).toFixed(2)}`;
      }
      return g([<path d={d + 'Z'} fill={col} />, <circle r="1.6" fill={bg} />]);
    }
    case 'crown': return g([<path d="M-4.2 2.6L-4.6 -2.4L-2 0L0 -3.4L2 0L4.6 -2.4L4.2 2.6Z" fill={col} />, <rect x="-4.2" y="3.1" width="8.4" height="1.2" fill={col} />]);
    case 'dragon': return g([
      // 独自の図案：渦を巻く胴体と角のある頭
      <path d="M-4 3.2C-1.5 4.4 1.8 3.2 1 0.8C0.3 -1.2 -3 -0.6 -2.4 -2.6C-1.9 -4.2 1.4 -4.4 3 -3" fill="none" stroke={col} stroke-width="1.3" stroke-linecap="round" />,
      <circle cx="3.3" cy="-2.8" r="1.1" fill={col} />,
      <path d="M3.6 -3.8L4.6 -4.8M2.8 -3.8L2.7 -5" stroke={col} stroke-width="0.5" stroke-linecap="round" />,
      <path d="M-0.4 1.6L0.6 2.4M-1.6 -1.6L-0.6 -1.9M-3 3.2L-3.4 4.4" stroke={col} stroke-width="0.55" stroke-linecap="round" />,
    ]);
  }
  return null;
}

/** v18：実在の国旗（端末の国旗絵文字）。spec から国を探すか、iso を直接渡す */
export function Flag({ spec, size = 24, title, iso }: { spec?: FlagSpec; size?: number; title?: string; iso?: string }) {
  const def = spec ? COUNTRY_DEFS.find((d) => d.flag === spec) : undefined;
  const code = iso ?? (def ? DETAIL_ISO[def.id] : undefined);
  if (code) return <span class="flag-emoji" role="img" aria-label={title ?? `${WORLD_MAP[code]?.name ?? code}の国旗`} style={{ fontSize: Math.round(size * 0.92), lineHeight: 1 }}>{flagEmoji(code)}</span>;
  if (!spec) return null;
  return <FlagSvg spec={spec} size={size} title={title} />;
}

/** 旧版の手続き的な旗（実在の国旗が対応しない場合の予備） */
function FlagSvg({ spec, size = 24, title }: { spec: FlagSpec; size?: number; title?: string }) {
  const [a, b, c] = spec.colors;
  const e = spec.emblemColor;
  let body: JSX.Element[] = [];
  let em: JSX.Element | null = null;
  switch (spec.layout) {
    case 'tri-v':
      body = [<rect width="10" height={H} fill={a} />, <rect x="10" width="10" height={H} fill={b} />, <rect x="20" width="10" height={H} fill={c} />];
      em = emblem(spec.emblem, e, 15, 10, 8, b);
      break;
    case 'tri-h':
      body = [<rect width={W} height="6.67" fill={a} />, <rect y="6.67" width={W} height="6.67" fill={b} />, <rect y="13.33" width={W} height="6.67" fill={c} />];
      em = emblem(spec.emblem, e, 15, 10, 7.5, b);
      break;
    case 'bi-h':
      body = [<rect width={W} height="10" fill={a} />, <rect y="10" width={W} height="10" fill={b} />, <rect y="9.3" width={W} height="1.4" fill={c} opacity="0.55" />];
      em = emblem(spec.emblem, e, 7.5, 5, 6.5, a);
      break;
    case 'bi-d':
      body = [<rect width={W} height={H} fill={b} />, <path d={`M0 0H${W}L0 ${H}Z`} fill={a} />, <path d={`M${W} 0L${W} 3L4.5 ${H}H0V${H - 3}Z`} fill={c} opacity="0.9" />];
      em = emblem(spec.emblem, e, 22.5, 14, 6.5, b);
      break;
    case 'cross':
      // 中央の十字＋交点の円（端に寄せた北欧型とは異なる図案）
      body = [<rect width={W} height={H} fill={a} />, <rect x="12.5" width="5" height={H} fill={b} />, <rect y="7.5" width={W} height="5" fill={b} />,
        <rect x="14" width="2" height={H} fill={c} />, <rect y="9" width={W} height="2" fill={c} />, <circle cx="15" cy="10" r="4" fill={b} />, <circle cx="15" cy="10" r="2.3" fill={c} />];
      em = emblem(spec.emblem, e, 15, 10, 4, c);
      break;
    case 'canton':
      body = [<rect width={W} height={H} fill={a} />, <rect y="15" width={W} height="5" fill={c} />, <rect x="1.6" y="1.6" width="11.4" height="9.8" fill="none" stroke={b} stroke-width="0.9" />];
      em = emblem(spec.emblem, e, 7.3, 6.5, 7, a);
      break;
    case 'band':
      body = [<rect width={W} height={H} fill={b} />, <rect width={W} height="5" fill={a} />, <rect y="15" width={W} height="5" fill={c} />];
      em = emblem(spec.emblem, e, 15, 10, 7.6, b);
      break;
    case 'chevron':
      body = [<rect width={W} height="10" fill={b} />, <rect y="10" width={W} height="10" fill={c} />, <path d={`M0 0L13 10L0 ${H}Z`} fill={a} />];
      em = emblem(spec.emblem, e, 4.6, 10, 5.2, a);
      break;
    case 'quarter':
      body = [<rect width="15" height="10" fill={b} />, <rect x="15" width="15" height="10" fill={c} />, <rect y="10" width="15" height="10" fill={c} />, <rect x="15" y="10" width="15" height="10" fill={b} />, <circle cx="15" cy="10" r="6" fill={a} />];
      em = emblem(spec.emblem, e, 15, 10, 7, a);
      break;
    case 'border':
      body = [<rect width={W} height={H} fill={b} />, <rect x="2.2" y="2.2" width={W - 4.4} height={H - 4.4} fill={a} />, <rect x="3.2" y="3.2" width={W - 6.4} height={H - 6.4} fill="none" stroke={c} stroke-width="0.6" />];
      em = emblem(spec.emblem, e, 15, 10, 9, a);
      break;
    case 'stripe5':
      body = [a, b, c, b, a].map((col, i) => <rect y={i * 4} width={W} height="4.01" fill={col} />);
      body.push(<rect x="0" y="0" width="9" height={H} fill={a} opacity="0.92" />);
      em = emblem(spec.emblem, e, 4.5, 10, 7, a);
      break;
    case 'saltire':
      body = [<rect width={W} height={H} fill={a} />, <path d={`M0 0L${W} ${H}M${W} 0L0 ${H}`} stroke={b} stroke-width="2.6" />, <path d={`M0 0L${W} ${H}M${W} 0L0 ${H}`} stroke={c} stroke-width="0.8" />,
        <circle cx="15" cy="10" r="6.2" fill={c} stroke={b} stroke-width="1" />];
      em = emblem(spec.emblem, e, 15, 10, 7, c);
      break;
  }
  return (
    <svg class="flag" width={size} height={Math.round((size * 2) / 3)} viewBox={`0 0 ${W} ${H}`} role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : 'true'}>
      {body}
      {em}
    </svg>
  );
}
