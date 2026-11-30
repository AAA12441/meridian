import { forwardRef } from 'preact/compat';
import { useRef } from 'preact/hooks';
import { betKey, colorOf, type RouletteBet } from '../../../casino/roulette';
import { CW, DOZ_H, DOZ_Y, EVEN_H, EVEN_KINDS, EVEN_Y, GRID_R, H, VIEW, W, ZW, cellRect, hitTest, spotPos, type Spot } from './geometry';
import { ChipShape } from './Chips';

const FILL = { red: '#a8242f', black: '#14191f', green: '#0d6b45' };

export function svgPoint(svg: SVGSVGElement, clientX: number, clientY: number) {
  const ctm = svg.getScreenCTM();
  if (!ctm) return null;
  const pt = svg.createSVGPoint();
  pt.x = clientX; pt.y = clientY;
  return pt.matrixTransform(ctm.inverse());
}
export function svgHit(svg: SVGSVGElement, clientX: number, clientY: number): Spot | null {
  const r = svg.getBoundingClientRect();
  if (clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom) return null;
  const p = svgPoint(svg, clientX, clientY);
  return p ? hitTest(p.x, p.y) : null;
}

export interface TableProps {
  bets: RouletteBet[];
  hover: Spot | null;
  armed: Spot | null;                 // タップ確認待ちのスポット
  highlight: Set<number>;
  picked: Set<number>;
  result: number | null;
  wonKeys: Set<string> | null;        // 精算演出中：当選したベット
  zoom: number;
  disabled: boolean;
  onMove: (s: Spot | null) => void;
  onTap: (s: Spot, pointerType: string) => void;
  onRemove: (s: Spot) => void;
}

const EVEN_LABEL: Record<string, string> = { low: '1-18', even: '偶数', red: '赤', black: '黒', odd: '奇数', high: '19-36' };

export const BetTable = forwardRef<SVGSVGElement, TableProps>(function BetTable(p, ref) {
  const lastType = useRef('mouse');
  const hl = p.highlight;
  const nums = [];
  for (let n = 1; n <= 36; n++) {
    const r = cellRect(n);
    const c = colorOf(n);
    nums.push(
      <g>
        <rect x={r.x} y={r.y} width={r.w} height={r.h} fill={FILL[c]} stroke="rgba(240,212,143,.45)" stroke-width={1} />
        <text x={r.x + r.w / 2} y={r.y + r.h / 2 + 6} text-anchor="middle" class="rl-num">{n}</text>
        {hl.has(n) && <rect x={r.x + 1} y={r.y + 1} width={r.w - 2} height={r.h - 2} class="rl-hl" />}
        {p.picked.has(n) && <rect x={r.x + 3} y={r.y + 3} width={r.w - 6} height={r.h - 6} class="rl-picked" />}
        {p.result === n && <rect x={r.x + 1.5} y={r.y + 1.5} width={r.w - 3} height={r.h - 3} class="rl-win-cell" />}
      </g>,
    );
  }
  const outsideBox = (x: number, y: number, w: number, h: number, label: string, numbers: number[], fill = 'transparent', key?: string) => {
    const lit = numbers.length > 0 && numbers.every((n) => hl.has(n)) && p.hover && !['straight', 'split', 'street', 'trio', 'corner', 'firstfour', 'sixline'].includes(p.hover.kind);
    return (
      <g key={key}>
        <rect x={x} y={y} width={w} height={h} fill={fill} stroke="rgba(240,212,143,.45)" />
        {lit && <rect x={x + 1} y={y + 1} width={w - 2} height={h - 2} class="rl-hl" />}
        <text x={x + w / 2} y={y + h / 2 + 5} text-anchor="middle" class="rl-out">{label}</text>
      </g>
    );
  };
  const hoverPos = p.hover ? spotPos(p.hover) : null;
  const armedPos = p.armed ? spotPos(p.armed) : null;
  // 同じ位置に描くと重なるので金額順に描画
  const chips = [...p.bets].sort((a, b) => a.amount - b.amount);

  return (
    <svg ref={ref} class="rl-table" viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`} style={{ width: `${p.zoom * 100}%` }}
      role="application" aria-label="ベッティングテーブル。数字の中央はストレート、境界線はスプリット、交差点はコーナー、下端はストリートとシックスライン"
      onPointerDown={(e) => { lastType.current = e.pointerType; }}
      onPointerMove={(e) => { if (e.pointerType === 'mouse') { const pt = svgPoint(e.currentTarget, e.clientX, e.clientY); p.onMove(pt ? hitTest(pt.x, pt.y) : null); } }}
      onPointerLeave={(e) => { if (e.pointerType === 'mouse') p.onMove(null); }}
      onClick={(e) => { if (p.disabled) return; const pt = svgPoint(e.currentTarget, e.clientX, e.clientY); const s = pt && hitTest(pt.x, pt.y); if (s) p.onTap(s, lastType.current); }}
      onContextMenu={(e) => { e.preventDefault(); if (p.disabled) return; const pt = svgPoint(e.currentTarget, e.clientX, e.clientY); const s = pt && hitTest(pt.x, pt.y); if (s) p.onRemove(s); }}>
      <rect x={VIEW.x} y={VIEW.y} width={VIEW.w} height={VIEW.h} fill="transparent" />
      <path d={`M${ZW} 0 L${ZW * 0.32} 0 L0 ${DOZ_Y / 2} L${ZW * 0.32} ${DOZ_Y} L${ZW} ${DOZ_Y} Z`} fill={FILL.green} stroke="rgba(240,212,143,.45)" />
      {hl.has(0) && <path d={`M${ZW} 1 L${ZW * 0.33} 1 L1.5 ${DOZ_Y / 2} L${ZW * 0.33} ${DOZ_Y - 1} L${ZW} ${DOZ_Y - 1} Z`} class="rl-hl" />}
      {p.picked.has(0) && <circle cx={ZW / 2} cy={DOZ_Y / 2} r={18} class="rl-picked" />}
      {p.result === 0 && <path d={`M${ZW} 2 L${ZW * 0.34} 2 L3 ${DOZ_Y / 2} L${ZW * 0.34} ${DOZ_Y - 2} L${ZW} ${DOZ_Y - 2} Z`} class="rl-win-cell" />}
      <text x={ZW * 0.62} y={DOZ_Y / 2 + 6} text-anchor="middle" class="rl-num">0</text>
      {nums}
      {[0, 1, 2].map((row) => outsideBox(GRID_R, row * H, CW, H, '2:1', Array.from({ length: 12 }, (_, i) => i * 3 + (3 - row)), 'transparent', `col${row}`))}
      {[0, 1, 2].map((d) => outsideBox(ZW + d * W * 4, DOZ_Y, W * 4, DOZ_H, ['1st 12', '2nd 12', '3rd 12'][d], Array.from({ length: 12 }, (_, i) => d * 12 + i + 1), 'transparent', `doz${d}`))}
      {EVEN_KINDS.map((k, i) => {
        const nums2 = { low: [1, 18], high: [19, 36] } as Record<string, number[]>;
        let covered: number[] = [];
        if (k === 'red' || k === 'black') covered = Array.from({ length: 36 }, (_, j) => j + 1).filter((n) => colorOf(n) === k);
        else if (k === 'odd' || k === 'even') covered = Array.from({ length: 36 }, (_, j) => j + 1).filter((n) => (n % 2 === 1) === (k === 'odd'));
        else covered = Array.from({ length: 18 }, (_, j) => nums2[k][0] + j);
        const x = ZW + i * W * 2, y = EVEN_Y;
        if (k === 'red' || k === 'black') {
          return (
            <g key={k}>
              {outsideBox(x, y, W * 2, EVEN_H, '', covered)}
              <path d={`M${x + W} ${y + 9} L${x + W + 26} ${y + EVEN_H / 2} L${x + W} ${y + EVEN_H - 9} L${x + W - 26} ${y + EVEN_H / 2} Z`} fill={FILL[k]} stroke="rgba(240,212,143,.7)" />
              <title>{EVEN_LABEL[k]}</title>
            </g>
          );
        }
        return outsideBox(x, y, W * 2, EVEN_H, EVEN_LABEL[k], covered, 'transparent', k);
      })}
      {hoverPos && !p.disabled && <circle cx={hoverPos.x} cy={hoverPos.y} r={10} class="rl-target" />}
      {armedPos && <circle cx={armedPos.x} cy={armedPos.y} r={13} class="rl-armed" />}
      {chips.map((b) => {
        const pos = spotPos(b);
        const k = betKey(b);
        const state = p.wonKeys ? (p.wonKeys.has(k) ? 'won' : 'lost') : '';
        return <g key={k} class={`rl-chip ${state}`} style={{ transformOrigin: `${pos.x}px ${pos.y}px` }}><ChipShape v={b.amount} cx={pos.x} cy={pos.y} r={15} /></g>;
      })}
    </svg>
  );
});
