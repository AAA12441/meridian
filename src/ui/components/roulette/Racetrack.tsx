import { useRef } from 'preact/hooks';
import { WHEEL_ORDER, colorOf, type Announced } from '../../../casino/roulette';
import { cls } from '../../format';

// レーストラック（ホイール上の並び）。0は右端の中央。
const L = 560, RC = 70, X0 = 90, Y0 = 20;   // 直線部の長さ・半円の半径・左上
const PERIM = 2 * L + 2 * Math.PI * RC;
const STEP = PERIM / 37;

function pointAt(s: number) {
  s = ((s % PERIM) + PERIM) % PERIM;
  if (s < L) return { x: X0 + s, y: Y0 };
  s -= L;
  const arc = Math.PI * RC;
  if (s < arc) { const a = -Math.PI / 2 + s / RC; return { x: X0 + L + Math.cos(a) * RC, y: Y0 + RC + Math.sin(a) * RC }; }
  s -= arc;
  if (s < L) return { x: X0 + L - s, y: Y0 + 2 * RC };
  s -= L;
  const a = Math.PI / 2 + s / RC;
  return { x: X0 + Math.cos(a) * RC, y: Y0 + RC + Math.sin(a) * RC };
}
// 0 を右の半円の中央に置く
const OFFSET = L + (Math.PI * RC) / 2;

export interface RacetrackProps {
  highlight: Set<number>;
  disabled: boolean;
  onHoverNumber: (n: number | null) => void;
  onHoverAnnounced: (a: Announced | null) => void;
  onNumber: (n: number, pointerType: string) => void;
  onAnnounced: (a: Announced, pointerType: string) => void;
}

const FILL = { red: '#a8242f', black: '#14191f', green: '#0d6b45' };

export function Racetrack(p: RacetrackProps) {
  const ptr = useRef('mouse');
  const zones: { a: Announced; x: number; w: number; label: string }[] = [
    { a: 'tiers', x: X0 - 20, w: 190, label: 'TIERS' },
    { a: 'orphelins', x: X0 + 170, w: 140, label: 'ORPHELINS' },
    { a: 'voisins', x: X0 + 310, w: 210, label: 'VOISINS' },
    { a: 'jeuzero', x: X0 + 520, w: 80, label: 'ZÉRO' },
  ];
  return (
    <svg class="rl-track" viewBox={`0 0 ${X0 * 2 + L} ${Y0 * 2 + RC * 2}`} role="group" aria-label="レーストラック（ホイール上の並び）" onPointerDown={(e) => { ptr.current = e.pointerType; }}>
      <rect x={X0 - RC + 18} y={Y0 + 18} width={L + 2 * RC - 36} height={2 * RC - 36} rx={RC - 18} fill="#0b1f16" stroke="rgba(240,212,143,.5)" />
      {zones.map((z) => (
        <g class={cls('rl-zone', p.disabled && 'off')} onPointerEnter={() => p.onHoverAnnounced(z.a)} onPointerLeave={() => p.onHoverAnnounced(null)} onClick={() => !p.disabled && p.onAnnounced(z.a, ptr.current)}>
          <rect x={Math.max(z.x, X0 - RC + 20)} y={Y0 + 20} width={z.w} height={2 * RC - 40} fill="transparent" />
          <line x1={z.x + z.w} y1={Y0 + 20} x2={z.x + z.w} y2={Y0 + 2 * RC - 20} stroke="rgba(240,212,143,.35)" />
          <text x={Math.max(z.x, X0 - 40) + z.w / 2} y={Y0 + RC + 5} text-anchor="middle" class="rl-zone-t">{z.label}</text>
        </g>
      ))}
      {WHEEL_ORDER.map((n, i) => {
        const c = pointAt(OFFSET + i * STEP);
        const lit = p.highlight.has(n);
        return (
          <g class={cls('rl-tn', p.disabled && 'off')} onPointerEnter={() => p.onHoverNumber(n)} onPointerLeave={() => p.onHoverNumber(null)} onClick={() => !p.disabled && p.onNumber(n, ptr.current)}>
            <circle cx={c.x} cy={c.y} r={17} fill={FILL[colorOf(n)]} stroke={lit ? '#f0d48f' : 'rgba(240,212,143,.45)'} stroke-width={lit ? 3 : 1} />
            <text x={c.x} y={c.y + 5} text-anchor="middle" class="rl-tn-t">{n}</text>
          </g>
        );
      })}
    </svg>
  );
}
