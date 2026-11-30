import { cls } from '../../format';

export const RL_CHIPS = [100, 500, 1000, 5000, 10000, 50000, 100000, 500000, 1000000, 10000000];

/** 金額ごとの色・模様・縁取り */
const STYLE: Record<number, { base: string; edge: string; ink: string; pattern: 'dash' | 'dot' | 'stripe' | 'ring' }> = {
  100: { base: '#e9e4d8', edge: '#3a6fd8', ink: '#1d2a44', pattern: 'dash' },
  500: { base: '#7b3fd1', edge: '#f1ece0', ink: '#fff', pattern: 'dash' },
  1000: { base: '#1d8f5b', edge: '#f1ece0', ink: '#fff', pattern: 'dash' },
  5000: { base: '#c2382f', edge: '#f1ece0', ink: '#fff', pattern: 'dot' },
  10000: { base: '#c9952f', edge: '#2b1d07', ink: '#2b1d07', pattern: 'dot' },
  50000: { base: '#1f2733', edge: '#d1a954', ink: '#f0d48f', pattern: 'stripe' },
  100000: { base: '#d1477a', edge: '#f1ece0', ink: '#fff', pattern: 'stripe' },
  500000: { base: '#3b2a6b', edge: '#f0d48f', ink: '#f0d48f', pattern: 'ring' },
  1000000: { base: '#0f3b2d', edge: '#f0d48f', ink: '#f0d48f', pattern: 'ring' },
  10000000: { base: '#111', edge: '#f0d48f', ink: '#f0d48f', pattern: 'ring' },
};

export function chipStyle(v: number) {
  let s = STYLE[100];
  for (const c of RL_CHIPS) if (v >= c) s = STYLE[c];
  return s;
}

export function chipText(v: number) {
  if (v >= 1e8) return `${+(v / 1e8).toFixed(1)}億`;
  if (v >= 1e4) return `${+(v / 1e4).toFixed(v >= 1e5 ? 0 : 1)}万`;
  if (v >= 1000) return `${+(v / 1000).toFixed(1)}K`;
  return String(v);
}

/** SVG内に描くチップ（cx, cy中心） */
export function ChipShape({ v, r = 14, cx = 0, cy = 0 }: { v: number; r?: number; cx?: number; cy?: number }) {
  const s = chipStyle(v);
  const segs = 8;
  return (
    <g transform={`translate(${cx} ${cy})`} class="rl-chip-shape">
      <circle r={r + 1.5} fill="rgba(0,0,0,.45)" cy={1.5} />
      <circle r={r} fill={s.base} stroke={s.edge} stroke-width={1.2} />
      {s.pattern === 'dash' && Array.from({ length: segs }, (_, i) => {
        const a = (i / segs) * Math.PI * 2;
        return <rect x={-1.6} y={-r} width={3.2} height={r * 0.32} fill={s.edge} transform={`rotate(${(a * 180) / Math.PI})`} />;
      })}
      {s.pattern === 'dot' && Array.from({ length: segs }, (_, i) => {
        const a = (i / segs) * Math.PI * 2;
        return <circle cx={Math.cos(a) * r * 0.8} cy={Math.sin(a) * r * 0.8} r={r * 0.12} fill={s.edge} />;
      })}
      {s.pattern === 'stripe' && Array.from({ length: 4 }, (_, i) => <rect x={-r * 0.18} y={-r} width={r * 0.36} height={r * 0.28} fill={s.edge} transform={`rotate(${i * 90 + 45})`} />)}
      {s.pattern === 'ring' && <circle r={r * 0.84} fill="none" stroke={s.edge} stroke-width={1.4} stroke-dasharray="3 2" />}
      <circle r={r * 0.62} fill={s.base} stroke={s.edge} stroke-opacity={0.6} stroke-width={0.8} />
      <text y={r * 0.2} text-anchor="middle" font-family="JetBrains Mono, monospace" font-size={r * (chipText(v).length > 4 ? 0.42 : 0.55)} font-weight="600" fill={s.ink}>{chipText(v)}</text>
    </g>
  );
}

export function ChipButton({ v, on, disabled, onPick, onDragStart }: { v: number; on: boolean; disabled: boolean; onPick: () => void; onDragStart: (e: PointerEvent) => void }) {
  return (
    <button class={cls('rl-chip-btn', on && 'on')} disabled={disabled} aria-pressed={on} aria-label={`${v.toLocaleString()}円チップ`}
      onPointerDown={(e) => { if (!disabled) onDragStart(e as unknown as PointerEvent); }}
      onClick={onPick}>
      <svg viewBox="-18 -18 36 36" width="44" height="44" aria-hidden="true"><ChipShape v={v} r={16} /></svg>
    </button>
  );
}
