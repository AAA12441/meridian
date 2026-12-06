// 不動産画面のSVGチャート（軽量・ホバーでツールチップ）
import { useEffect, useRef, useState } from 'preact/hooks';

/** コンテナの実幅に合わせて viewBox を決める（文字が拡大・縮小されないように） */
function useWidth(initial = 640) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(initial);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const upd = () => { const cw = Math.round(el.clientWidth); if (cw > 0) setW(cw); };
    upd();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(upd) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, []);
  return [ref, w] as const;
}
import { gameDate } from '../../../engine/calendar';
import { short } from '../../format';

const mLabel = (d: number) => { const g = gameDate(Math.max(0, d)); return `${g.year}年目${g.month}月`; };

/** 折れ線（価格推移・地価指数など）。単一系列。 */
export function LineChart({ data, height = 200, format = (v: number) => short(v), color = '#d1a954', label, base }: {
  data: { d: number; v: number }[]; height?: number; format?: (v: number) => string; color?: string; label: string; base?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [ref, W] = useWidth();
  const H = height, pl = 8, pr = 64, pt = 12, pb = 24;
  if (data.length < 2) return <div class="es-chart-empty" ref={ref}>データが少ないため、1か月以上経過すると表示されます</div>;
  let min = Infinity, max = -Infinity;
  for (const p of data) { min = Math.min(min, p.v); max = Math.max(max, p.v); }
  if (base !== undefined) { min = Math.min(min, base); max = Math.max(max, base); }
  const pad = (max - min) * 0.12 || max * 0.05 || 1;
  min -= pad; max += pad;
  const x = (i: number) => pl + (i / (data.length - 1)) * (W - pl - pr);
  const y = (v: number) => pt + (1 - (v - min) / (max - min)) * (H - pt - pb);
  const d = data.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.v).toFixed(1)}`).join(' ');
  const area = `${d} L${x(data.length - 1)} ${H - pb} L${x(0)} ${H - pb} Z`;
  const ticks = [min + pad, (min + max) / 2, max - pad];
  const hv = hover !== null ? data[hover] : null;
  const gid = `esl${Math.round(color.length * 997 + H)}`;
  return (
    <div class="es-chart" ref={ref}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label}：${format(data[0].v)}から${format(data[data.length - 1].v)}`}
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => { const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect(); const px = ((e.clientX - r.left) / r.width) * W; setHover(Math.max(0, Math.min(data.length - 1, Math.round(((px - pl) / (W - pl - pr)) * (data.length - 1))))); }}
        onTouchStart={(e) => { const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect(); const px = ((e.touches[0].clientX - r.left) / r.width) * W; setHover(Math.max(0, Math.min(data.length - 1, Math.round(((px - pl) / (W - pl - pr)) * (data.length - 1))))); }}>
        <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color={color} stop-opacity="0.22" /><stop offset="1" stop-color={color} stop-opacity="0" /></linearGradient></defs>
        {ticks.map((t) => <g><line x1={pl} x2={W - pr} y1={y(t)} y2={y(t)} class="es-gl" /><text x={W - pr + 6} y={y(t) + 4} class="es-ax">{format(t)}</text></g>)}
        {base !== undefined && <line x1={pl} x2={W - pr} y1={y(base)} y2={y(base)} stroke="#8a9ab2" stroke-dasharray="4 4" stroke-width="1" />}
        <path d={area} fill={`url(#${gid})`} />
        <path d={d} fill="none" stroke={color} stroke-width="2" stroke-linejoin="round" />
        <text x={pl} y={H - 6} class="es-ax">{mLabel(data[0].d)}</text>
        <text x={W - pr} y={H - 6} class="es-ax" text-anchor="end">{mLabel(data[data.length - 1].d)}</text>
        {hv && <g><line x1={x(hover!)} x2={x(hover!)} y1={pt} y2={H - pb} stroke="#8a9ab2" stroke-width="1" /><circle cx={x(hover!)} cy={y(hv.v)} r={4.5} fill={color} stroke="#0b1426" stroke-width="2" /></g>}
      </svg>
      {hv && <div class="es-tip" style={{ left: `${(x(hover!) / W) * 100}%` }}><span>{mLabel(hv.d)}</span><b class="num">{format(hv.v)}</b></div>}
    </div>
  );
}

export interface FlowBar { m: number; label: string; inc: number; exp: number; loan: number }
/** 月次の収支（収入は上、経費・返済は下へ積む）と純収支の点 */
export function FlowChart({ data, height = 240 }: { data: FlowBar[]; height?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const [ref, W] = useWidth();
  if (!data.length) return <div class="es-chart-empty" ref={ref}>月末を迎えると、家賃収入と経費の推移が表示されます</div>;
  const H = height, pl = 8, pr = 64, pt = 12, pb = 24;
  const max = Math.max(1, ...data.map((b) => b.inc));
  const min = Math.min(-1, ...data.map((b) => -(b.exp + b.loan)));
  const y = (v: number) => pt + (1 - (v - min) / (max - min)) * (H - pt - pb);
  const n = data.length, slot = (W - pl - pr) / n, bw = Math.max(3, Math.min(26, slot - 2));
  const x = (i: number) => pl + i * slot + (slot - bw) / 2;
  const hv = hover !== null ? data[hover] : null;
  const net = (b: FlowBar) => b.inc - b.exp - b.loan;
  return (
    <div class="es-chart" ref={ref}>
      <div class="es-legend"><span><i style={{ background: '#d1a954' }} />家賃収入</span><span><i style={{ background: '#6f8fc4' }} />運営経費</span><span><i style={{ background: '#3d5a8a' }} />ローン返済</span><span><i class="dot" />純収支</span></div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="月次の家賃収入・経費・ローン返済" onMouseLeave={() => setHover(null)}>
        {[max, 0, min].map((t) => <g><line x1={pl} x2={W - pr} y1={y(t)} y2={y(t)} class={t === 0 ? 'es-zero' : 'es-gl'} /><text x={W - pr + 6} y={y(t) + 4} class="es-ax">{short(t)}</text></g>)}
        {data.map((b, i) => (
          <g onMouseEnter={() => setHover(i)} onTouchStart={() => setHover(i)}>
            <rect x={pl + i * slot} y={pt} width={slot} height={H - pt - pb} fill="transparent" />
            <rect x={x(i)} y={y(b.inc)} width={bw} height={Math.max(0, y(0) - y(b.inc) - 1)} rx="2" fill="#d1a954" opacity={hover === null || hover === i ? 1 : 0.55} />
            <rect x={x(i)} y={y(0) + 1} width={bw} height={Math.max(0, y(-b.exp) - y(0) - 2)} fill="#6f8fc4" opacity={hover === null || hover === i ? 1 : 0.55} />
            <rect x={x(i)} y={y(-b.exp) + 1} width={bw} height={Math.max(0, y(-b.exp - b.loan) - y(-b.exp) - 1)} rx="2" fill="#3d5a8a" opacity={hover === null || hover === i ? 1 : 0.55} />
            <circle cx={x(i) + bw / 2} cy={y(net(b))} r={n > 30 ? 2.5 : 4} fill="#edf1f7" stroke="#0b1426" stroke-width="2" />
          </g>
        ))}
        <text x={pl} y={H - 6} class="es-ax">{data[0].label}</text>
        <text x={W - pr} y={H - 6} class="es-ax" text-anchor="end">{data[n - 1].label}</text>
      </svg>
      {hv && (
        <div class="es-tip wide" style={{ left: `${((x(hover!) + bw / 2) / W) * 100}%` }}>
          <span>{hv.label}</span>
          <span>家賃 <b class="num">{hv.inc.toLocaleString()}円</b></span>
          <span>経費 <b class="num">{hv.exp.toLocaleString()}円</b></span>
          <span>返済 <b class="num">{hv.loan.toLocaleString()}円</b></span>
          <span>純収支 <b class={`num ${net(hv) >= 0 ? 'up' : 'down'}`}>{net(hv) >= 0 ? '+' : '-'}{Math.abs(net(hv)).toLocaleString()}円</b></span>
        </div>
      )}
    </div>
  );
}

/** 横棒の構成比（ドーナツの代わりに読みやすい帯） */
export function ShareBar({ items }: { items: { label: string; value: number; color: string }[] }) {
  const tot = items.reduce((a, x) => a + x.value, 0) || 1;
  return (
    <div class="es-share">
      <div class="es-share-bar">{items.filter((x) => x.value > 0).map((x) => <i style={{ width: `${(x.value / tot) * 100}%`, background: x.color }} title={`${x.label} ${((x.value / tot) * 100).toFixed(1)}%`} />)}</div>
      <ul>{items.filter((x) => x.value > 0).map((x) => <li><i style={{ background: x.color }} /><span>{x.label}</span><b class="num">{((x.value / tot) * 100).toFixed(1)}%</b><span class="num sub">{short(x.value)}円</span></li>)}</ul>
    </div>
  );
}
