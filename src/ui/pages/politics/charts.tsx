// 政治の図（v30）：議会の半円グラフ・支持率の推移。SVG で描き、画面を開いたときだけ作る
import { useMemo } from 'preact/hooks';
import { dayLabel } from '../../format';

export interface HemiSeat { id: string; color: string; n: number; dim?: boolean; vac?: boolean }

/** 半円の議席の位置（内側から外側へ列を作り、角度の順に並べる）。合計は n と一致する */
export function hemiLayout(n: number): { x: number; y: number; r: number }[] {
  if (n <= 0) return [];
  const r0 = 0.38;
  let rows = 1;
  const cap = (R: number) => { let c = 0; const s = R > 1 ? (1 - r0) / (R - 1) : 1 - r0; for (let i = 0; i < R; i++) c += Math.floor(Math.PI * (r0 + i * (R > 1 ? s : 0)) / (s * 1.0)); return c; };
  while (rows < 40 && cap(rows) < n) rows++;
  const s = rows > 1 ? (1 - r0) / (rows - 1) : (1 - r0);
  const radii = Array.from({ length: rows }, (_, i) => (rows > 1 ? r0 + i * s : 0.7));
  const tot = radii.reduce((a, r) => a + r, 0);
  const per = radii.map((r) => Math.floor(n * r / tot));
  let left = n - per.reduce((a, x) => a + x, 0);
  for (let i = rows - 1; left > 0; i = (i - 1 + rows) % rows) { per[i]++; left--; }
  const dot = Math.min(s * 0.42, 0.06);
  const pts: { x: number; y: number; r: number; a: number }[] = [];
  radii.forEach((r, i) => {
    const k = per[i];
    for (let j = 0; j < k; j++) {
      const a = k === 1 ? Math.PI / 2 : Math.PI - (j / (k - 1)) * Math.PI;
      pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r, r: dot, a });
    }
  });
  // 左から右へ（同じ角度なら内側から）
  pts.sort((p, q) => q.a - p.a || Math.hypot(p.x, p.y) - Math.hypot(q.x, q.y));
  return pts;
}

export function Hemicycle({ seats, n, maj, label }: { seats: HemiSeat[]; n: number; maj: number; label: string }) {
  const pts = useMemo(() => hemiLayout(n), [n]);
  const W = 200, H = 108, cx = 100, cy = 102, R = 96;
  let k = 0;
  const dots: preact.JSX.Element[] = [];
  for (const s of seats) {
    for (let i = 0; i < s.n && k < pts.length; i++, k++) {
      const p = pts[k];
      dots.push(<circle cx={cx + p.x * R} cy={cy - p.y * R} r={Math.max(0.6, p.r * R)} fill={s.vac ? 'none' : s.color} class={s.vac ? 'vac' : s.dim ? 'dim' : undefined} />);
    }
  }
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      {dots}
      <line class="maj" x1={cx} y1={cy - R - 4} x2={cx} y2={cy - R * 0.3} />
      <text x={cx} y={cy - 4} text-anchor="middle" font-size="9" fill="currentColor">過半数 {maj}</text>
    </svg>
  );
}

/** 折れ線（支持率の推移など）。値は 0〜100 の % */
export function LineChart({ series, label, h = 150 }: { series: { color: string; pts: [number, number][]; name: string }[]; label: string; h?: number }) {
  const all = series.flatMap((s) => s.pts);
  if (all.length < 2) return <p class="tiny sub" style={{ margin: 0 }}>推移はまだ記録されていません（主要国は毎月、ほかの国は半年ごとに記録します）</p>;
  const W = 320, pad = { l: 26, r: 6, t: 6, b: 18 };
  const x0 = Math.min(...all.map((p) => p[0])), x1 = Math.max(...all.map((p) => p[0]));
  const yMax = Math.min(100, Math.max(20, Math.ceil(Math.max(...all.map((p) => p[1])) / 10) * 10));
  const X = (d: number) => pad.l + (x1 === x0 ? 0 : (d - x0) / (x1 - x0)) * (W - pad.l - pad.r);
  const Y = (v: number) => pad.t + (1 - v / yMax) * (h - pad.t - pad.b);
  const ticks = [0, yMax / 2, yMax];
  return (
    <svg viewBox={`0 0 ${W} ${h}`} role="img" aria-label={label}>
      {ticks.map((t) => <g><line class="grid" x1={pad.l} x2={W - pad.r} y1={Y(t)} y2={Y(t)} /><text class="ax" x={pad.l - 4} y={Y(t) + 3} text-anchor="end">{t}%</text></g>)}
      <text class="ax" x={pad.l} y={h - 4}>{dayLabel(x0).replace(/ .*/, '')}</text>
      <text class="ax" x={W - pad.r} y={h - 4} text-anchor="end">{dayLabel(x1).replace(/ .*/, '')}</text>
      {series.map((s) => s.pts.length > 1 && <polyline class="ln" stroke={s.color} points={s.pts.map((p) => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(' ')}><title>{s.name}</title></polyline>)}
    </svg>
  );
}
