import { forwardRef } from 'preact/compat';
import { useRef } from 'preact/hooks';
import { betKey, colorOf, type RouletteBet } from '../../../casino/roulette';
import { CW, DOZ_H, DOZ_Y, EVEN_H, EVEN_KINDS, EVEN_Y, GRID_R, H, VIEW, W, ZW, cellRect, hitTest, spotPos, type Spot } from './geometry';
import { ChipStack } from './Chips';

const FILL = { red: '#b51f30', black: '#171717', green: '#126044' };
const LINE = 'rgba(201,169,106,.75)';

/** 縦向き表示（スマホ）：盤面の座標 (x, y) を画面の (−y, x) に回す */
const toView = (v: boolean, x: number, y: number) => (v ? { x: -y, y: x } : { x, y });

export function svgPoint(svg: SVGSVGElement, clientX: number, clientY: number) {
  const ctm = svg.getScreenCTM();
  if (!ctm) return null;
  const pt = svg.createSVGPoint();
  pt.x = clientX; pt.y = clientY;
  const p = pt.matrixTransform(ctm.inverse());
  return svg.dataset.v === '1' ? { x: p.y, y: -p.x } : { x: p.x, y: p.y };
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
  vertical: boolean;                  // スマホ：0を上にした縦向き
  disabled: boolean;
  onMove: (s: Spot | null) => void;
  onTap: (s: Spot, pointerType: string, at: { x: number; y: number }) => void;
  onRemove: (s: Spot) => void;
}

const EVEN_LABEL: Record<string, [string, string]> = { low: ['1–18', 'ロー'], even: ['EVEN', '偶数'], red: ['', '赤'], black: ['', '黒'], odd: ['ODD', '奇数'], high: ['19–36', 'ハイ'] };

export const BetTable = forwardRef<SVGSVGElement, TableProps>(function BetTable(p, ref) {
  const lastType = useRef('mouse');
  const hl = p.highlight;
  const v = p.vertical;
  // 数字は縦向きでも正立させる（盤面ごと回すので文字だけ逆に回す）
  const upright = (x: number, y: number) => (v ? `rotate(-90 ${x} ${y})` : undefined);
  const nums = [];
  for (let n = 1; n <= 36; n++) {
    const r = cellRect(n);
    const c = colorOf(n);
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    nums.push(
      <g>
        <rect x={r.x} y={r.y} width={r.w} height={r.h} fill={FILL[c]} stroke={LINE} stroke-width={1} />
        <rect x={r.x + 3} y={r.y + 3} width={r.w - 6} height={r.h - 6} fill="none" stroke="rgba(255,255,255,.06)" />
        <text x={cx} y={cy} text-anchor="middle" dominant-baseline="central" class="rl-num" transform={upright(cx, cy)}>{n}</text>
        {hl.has(n) && <rect x={r.x + 1} y={r.y + 1} width={r.w - 2} height={r.h - 2} class="rl-hl" />}
        {p.picked.has(n) && <rect x={r.x + 3} y={r.y + 3} width={r.w - 6} height={r.h - 6} class="rl-picked" />}
        {p.result === n && <rect x={r.x + 1.5} y={r.y + 1.5} width={r.w - 3} height={r.h - 3} class="rl-win-cell" />}
      </g>,
    );
  }
  const outsideBox = (x: number, y: number, w: number, h: number, label: [string, string], numbers: number[], key?: string) => {
    const lit = numbers.length > 0 && numbers.every((n) => hl.has(n)) && p.hover && !['straight', 'split', 'street', 'trio', 'corner', 'firstfour', 'sixline'].includes(p.hover.kind);
    const cx = x + w / 2, cy = y + h / 2;
    return (
      <g key={key}>
        <rect x={x} y={y} width={w} height={h} fill="transparent" stroke={LINE} />
        {lit && <rect x={x + 1} y={y + 1} width={w - 2} height={h - 2} class="rl-hl" />}
        {label[0] && <text x={cx} y={label[1] ? cy - 6 : cy} text-anchor="middle" dominant-baseline="central" class="rl-out">{label[0]}</text>}
        {label[1] && label[0] && <text x={cx} y={cy + 12} text-anchor="middle" dominant-baseline="central" class="rl-out-sub">{label[1]}</text>}
      </g>
    );
  };
  const hoverPos = p.hover ? spotPos(p.hover) : null;
  const armedPos = p.armed ? spotPos(p.armed) : null;
  // 同じ位置に描くと重なるので金額順に描画
  const chips = [...p.bets].sort((a, b) => a.amount - b.amount);
  const vb = v ? `${-(VIEW.y + VIEW.h)} ${VIEW.x} ${VIEW.h} ${VIEW.w}` : `${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`;
  const pick = (e: MouseEvent) => { const pt = svgPoint(e.currentTarget as SVGSVGElement, e.clientX, e.clientY); return pt ? { pt, s: hitTest(pt.x, pt.y) } : null; };

  return (
    <svg ref={ref} class={`rl-table${v ? ' vertical' : ''}`} viewBox={vb} data-v={v ? '1' : '0'} style={v ? undefined : { width: `${p.zoom * 100}%` }}
      role="application" aria-label="ベッティングテーブル。数字の中央はストレート、境界線はスプリット、交差点はコーナー、外側の辺はストリートとシックスライン"
      onPointerDown={(e) => { lastType.current = e.pointerType; }}
      onPointerMove={(e) => { if (e.pointerType === 'mouse') { const r = pick(e); p.onMove(r?.s ?? null); } }}
      onPointerLeave={(e) => { if (e.pointerType === 'mouse') p.onMove(null); }}
      onClick={(e) => { if (p.disabled) return; const r = pick(e); if (r?.s) p.onTap(r.s, lastType.current, r.pt); }}
      onContextMenu={(e) => { e.preventDefault(); if (p.disabled) return; const r = pick(e); if (r?.s) p.onRemove(r.s); }}>
      <g transform={v ? 'matrix(0 1 -1 0 0 0)' : undefined}>
        <rect x={VIEW.x} y={VIEW.y} width={VIEW.w} height={VIEW.h} fill="transparent" />
        <rect x={-5} y={-5} width={GRID_R + CW + 10} height={EVEN_Y + EVEN_H + 10} rx={6} fill="none" stroke="rgba(201,169,106,.35)" stroke-width={1} />
        <path d={`M${ZW} 0 L${ZW * 0.32} 0 L0 ${DOZ_Y / 2} L${ZW * 0.32} ${DOZ_Y} L${ZW} ${DOZ_Y} Z`} fill={FILL.green} stroke={LINE} />
        {hl.has(0) && <path d={`M${ZW} 1 L${ZW * 0.33} 1 L1.5 ${DOZ_Y / 2} L${ZW * 0.33} ${DOZ_Y - 1} L${ZW} ${DOZ_Y - 1} Z`} class="rl-hl" />}
        {p.picked.has(0) && <circle cx={ZW / 2} cy={DOZ_Y / 2} r={18} class="rl-picked" />}
        {p.result === 0 && <path d={`M${ZW} 2 L${ZW * 0.34} 2 L3 ${DOZ_Y / 2} L${ZW * 0.34} ${DOZ_Y - 2} L${ZW} ${DOZ_Y - 2} Z`} class="rl-win-cell" />}
        <text x={ZW * 0.6} y={DOZ_Y / 2} text-anchor="middle" dominant-baseline="central" class="rl-num" transform={upright(ZW * 0.6, DOZ_Y / 2)}>0</text>
        {nums}
        {[0, 1, 2].map((row) => outsideBox(GRID_R, row * H, CW, H, ['2:1', ''], Array.from({ length: 12 }, (_, i) => i * 3 + (3 - row)), `col${row}`))}
        {[0, 1, 2].map((d) => outsideBox(ZW + d * W * 4, DOZ_Y, W * 4, DOZ_H, [['1st 12', '2nd 12', '3rd 12'][d], ['1〜12', '13〜24', '25〜36'][d]], Array.from({ length: 12 }, (_, i) => d * 12 + i + 1), `doz${d}`))}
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
                {outsideBox(x, y, W * 2, EVEN_H, ['', ''], covered)}
                <path d={`M${x + W} ${y + 8} L${x + W + 28} ${y + EVEN_H / 2} L${x + W} ${y + EVEN_H - 8} L${x + W - 28} ${y + EVEN_H / 2} Z`} fill={FILL[k]} stroke="rgba(201,169,106,.9)" stroke-width={1.2} />
                <title>{EVEN_LABEL[k][1]}</title>
              </g>
            );
          }
          return outsideBox(x, y, W * 2, EVEN_H, EVEN_LABEL[k], covered, k);
        })}
      </g>
      {hoverPos && !p.disabled && (() => { const q = toView(v, hoverPos.x, hoverPos.y); return <circle cx={q.x} cy={q.y} r={10} class="rl-target" />; })()}
      {armedPos && (() => { const q = toView(v, armedPos.x, armedPos.y); return <circle cx={q.x} cy={q.y} r={14} class="rl-armed" />; })()}
      {chips.map((b) => {
        const pos = spotPos(b);
        const q = toView(v, pos.x, pos.y);
        const k = betKey(b);
        const state = p.wonKeys ? (p.wonKeys.has(k) ? 'won' : 'lost') : '';
        return <g key={k} class={`rl-chip ${state}`} style={{ transformOrigin: `${q.x}px ${q.y}px` }}><ChipStack amount={b.amount} cx={q.x} cy={q.y} r={14} /></g>;
      })}
    </svg>
  );
});
