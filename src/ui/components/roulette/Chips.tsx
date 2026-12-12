import { cls } from '../../format';
import { chipArt } from '../../casinoArt';

export const RL_CHIPS = [100, 500, 1000, 5000, 10000, 50000, 100000, 500000, 1000000, 10000000];

/** 金額ごとの色（本体・縁の差し色・文字）。色だけに頼らず、文字でも額を表示する */
const STYLE: Record<number, { base: string; insert: string; ink: string; name: string }> = {
  100: { base: '#efe9dc', insert: '#2a56c6', ink: '#1b2440', name: '白' },
  500: { base: '#1f4fb5', insert: '#f2ebdd', ink: '#ffffff', name: '青' },
  1000: { base: '#b51f30', insert: '#f2ebdd', ink: '#ffffff', name: '赤' },
  5000: { base: '#126044', insert: '#f2ebdd', ink: '#ffffff', name: '緑' },
  10000: { base: '#171717', insert: '#f2ebdd', ink: '#f2ebdd', name: '黒' },
  50000: { base: '#5b2d91', insert: '#f0d48f', ink: '#ffffff', name: '紫' },
  100000: { base: '#d4b25a', insert: '#171717', ink: '#2b1d07', name: '金' },
  500000: { base: '#7a2e1c', insert: '#f0d48f', ink: '#fff3dc', name: '赤茶' },
  1000000: { base: '#8c7040', insert: '#171717', ink: '#fff6dc', name: '濃い金' },
  10000000: { base: '#aeb4bd', insert: '#171717', ink: '#111111', name: '銀' },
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

function shade(hex: string, f: number) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (x: number) => Math.max(0, Math.min(255, Math.round(f < 0 ? x * (1 + f) : x + (255 - x) * f)));
  return `rgb(${ch(n >> 16)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
}

/** 1枚のチップ（cx, cy 中心）。厚み・縁の差し色・内側の輪・光沢・額の文字 */
export function ChipShape({ v, r = 14, cx = 0, cy = 0, label = true, shadow = true }: { v: number; r?: number; cx?: number; cy?: number; label?: boolean; shadow?: boolean }) {
  const s = chipStyle(v);
  const txt = chipText(v);
  const side = shade(s.base, -0.45);
  const img = chipArt(v);
  if (img) {
    // v26.6：チップの絵（中央はクリーム色なので、額の文字は濃い色）
    return (
      <g transform={`translate(${cx} ${cy})`} class="rl-chip-shape">
        {shadow && <ellipse cx={r * 0.08} cy={r * 0.3} rx={r * 1.04} ry={r * 0.98} fill="rgba(0,0,0,.42)" />}
        <circle cy={r * 0.16} r={r * 0.98} fill={side} />
        <image href={img} x={-r * 1.04} y={-r * 1.04} width={r * 2.08} height={r * 2.08} />
        {label && <text y={r * 0.2} text-anchor="middle" font-family="Manrope, 'Hiragino Sans', sans-serif" font-size={r * (txt.length > 4 ? 0.4 : txt.length > 3 ? 0.46 : 0.55)} font-weight="800" fill="#2b1d07">{txt}</text>}
      </g>
    );
  }
  return (
    <g transform={`translate(${cx} ${cy})`} class="rl-chip-shape">
      {shadow && <ellipse cx={r * 0.08} cy={r * 0.3} rx={r * 1.04} ry={r * 0.98} fill="rgba(0,0,0,.42)" />}
      <circle cy={r * 0.16} r={r} fill={side} />
      <circle r={r} fill={s.base} />
      {Array.from({ length: 6 }, (_, i) => (
        <rect x={-r * 0.17} y={-r} width={r * 0.34} height={r * 0.2} rx={r * 0.03} fill={s.insert} transform={`rotate(${i * 60})`} />
      ))}
      <circle r={r * 0.74} fill="none" stroke={s.insert} stroke-opacity={0.55} stroke-width={Math.max(0.5, r * 0.05)} stroke-dasharray={`${r * 0.16} ${r * 0.1}`} />
      <circle r={r * 0.6} fill={shade(s.base, s.base === '#171717' ? 0.08 : -0.08)} stroke="#c9a96a" stroke-opacity={0.75} stroke-width={Math.max(0.4, r * 0.035)} />
      <ellipse cx={-r * 0.22} cy={-r * 0.38} rx={r * 0.62} ry={r * 0.32} fill="#fff" fill-opacity={0.16} />
      {label && <text y={r * 0.2} text-anchor="middle" font-family="Manrope, 'Hiragino Sans', sans-serif" font-size={r * (txt.length > 4 ? 0.4 : txt.length > 3 ? 0.46 : 0.55)} font-weight="700" fill={s.ink}>{txt}</text>}
    </g>
  );
}

/** 金額をチップの組み合わせに分ける（大きい額から）。表示用 */
export function chipBreakdown(amount: number, max = 5): number[] {
  const out: number[] = [];
  let rest = amount;
  for (let i = RL_CHIPS.length - 1; i >= 0 && out.length < 40; i--) {
    while (rest >= RL_CHIPS[i] && out.length < 40) { out.push(RL_CHIPS[i]); rest -= RL_CHIPS[i]; }
  }
  if (!out.length) out.push(100);
  return out.length > max ? out.slice(0, max) : out;
}

/** テーブル上のチップの山（下に大きい額）。複数枚なら合計額のバッジを付ける */
export function ChipStack({ amount, cx, cy, r }: { amount: number; cx: number; cy: number; r: number }) {
  const parts = chipBreakdown(amount);
  const lift = r * 0.2;
  const many = parts.length > 1 || !RL_CHIPS.includes(amount);
  const top = cy - lift * (parts.length - 1);
  const badge = chipText(amount);
  const bw = Math.max(r * 1.5, badge.length * r * 0.46 + r * 0.5);
  return (
    <g>
      {parts.map((v, i) => <ChipShape v={v} r={r} cx={cx} cy={cy - lift * i} label={i === parts.length - 1 && !many} shadow={i === 0} />)}
      {many && (
        <g transform={`translate(${cx} ${top})`}>
          <rect x={-bw / 2} y={-r * 0.36} width={bw} height={r * 0.72} rx={r * 0.36} fill="rgba(10,10,10,.88)" stroke="#c9a96a" stroke-width={0.8} />
          <text y={r * 0.17} text-anchor="middle" font-family="Manrope, sans-serif" font-size={r * 0.48} font-weight="700" fill="#f2ebdd">{badge}</text>
        </g>
      )}
    </g>
  );
}

export function ChipButton({ v, on, disabled, onPick, onDragStart }: { v: number; on: boolean; disabled: boolean; onPick: () => void; onDragStart: (e: PointerEvent) => void }) {
  return (
    <button class={cls('rl-chip-btn', on && 'on')} disabled={disabled} aria-pressed={on} aria-label={`${v.toLocaleString()}円チップ（${chipStyle(v).name}）`}
      onPointerDown={(e) => { if (!disabled) onDragStart(e as unknown as PointerEvent); }}
      onClick={onPick}>
      <svg viewBox="-19 -19 38 40" width="46" height="48" aria-hidden="true"><ChipShape v={v} r={16} /></svg>
    </button>
  );
}
