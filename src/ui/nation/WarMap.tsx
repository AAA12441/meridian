// 国家運営：戦況の地図（v37）。法的な領有 owner・実効支配 ctrl・被害 dmg を別の層で描く。
// 占領は斜線、係争地は輪郭、選んだ地域は太い輪郭。色だけに頼らず、凡例と記号を付ける。
// 部隊は戦線の単位で持つ（個別の位置の情報はない）ので、地図には戦線の位置（争っている地域の中心）だけを置く
import { useMemo, useRef, useState } from 'preact/hooks';
import { ZoomIn, ZoomOut, Maximize2 } from 'lucide-preact';
import { NATIONS, NIDX, NDEF, provNation, provName, worldMap, MAP_W, MAP_H } from '../../engine/nation/data';
import { GEO, GEO_OTHER, GEO_SMALL } from '../../engine/wx/world/geo';
import { N, sideOf } from '../../engine/nation/core';
import type { FrontView } from '../../engine/nation/warview';
import { STAND_MARK } from '../../engine/nation/warview';
import type { NationState, War } from '../../engine/nation/types';
import { cls } from '../format';
import { boxOf, runs, type View } from './Map';
import { nrev } from './nstore';

export type WarMapMode = 'war' | 'supply' | 'dmg';
export const WAR_MAP_MODES: { k: WarMapMode; name: string }[] = [{ k: 'war', name: '戦況' }, { k: 'supply', name: '補給' }, { k: 'dmg', name: '被害' }];
const SMALL = new Set(GEO_SMALL);
/** 画面を閉じても残す：地図の位置・倍率（戦争ごと） */
const KEEP = new Map<number, View>();
const RATIO = 1.6;

function fit(v: View): View {
  let { x, y, w, h } = v;
  w = Math.max(10, Math.min(MAP_W, w)); h = w / RATIO;
  if (h > MAP_H) { h = MAP_H; w = h * RATIO; }
  x = Math.max(-w * 0.15, Math.min(MAP_W - w * 0.85, x)); y = Math.max(-h * 0.15, Math.min(MAP_H - h * 0.85, y));
  return { x, y, w, h };
}
export function warBox(s: NationState, w: War, me: string, fronts: FrontView[]): View {
  const ids = sideOf(w, me) ? [me, ...fronts.map((f) => f.e)] : w.sides.map((x) => x.id);
  const b = boxOf(ids.filter((id) => NDEF[id]), 0.12);
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2, ww = Math.max(b.w, b.h * RATIO);
  return fit({ x: cx - ww / 2, y: cy - ww / RATIO / 2, w: ww, h: ww / RATIO });
}

export function WarMap({ s, w, me, mode, fronts, selFront, selProv, onFront, onProv }: { s: NationState; w: War; me: string; mode: WarMapMode; fronts: FrontView[]; selFront: string | null; selProv: number | null; onFront: (e: string) => void; onProv: (p: number | null) => void }) {
  nrev.value;
  const rs = useMemo(runs, []);
  const m = worldMap();
  const init = () => KEEP.get(w.id) ?? warBox(s, w, me, fronts);
  const [vb, setVbRaw] = useState<View>(init);
  const lastWar = useRef(w.id);
  if (lastWar.current !== w.id) { lastWar.current = w.id; const v = init(); setVbRaw(v); }
  const setVb = (v: View) => { const f = fit(v); KEEP.set(w.id, f); setVbRaw(f); };
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<null | { x: number; y: number; vx: number; vy: number; moved: boolean; id: number }>(null);
  const mine = sideOf(w, me);
  const sideColor = (id: string): string => {
    const sd = sideOf(w, id);
    if (!sd) return 'var(--nnone)';
    if (id === me) return 'var(--nme)';
    if (mine) return sd.side === mine.side ? 'var(--nally)' : 'var(--nt3)';
    return sd.side === 'atk' ? 'var(--nt3)' : 'var(--ndef)';
  };
  const zoom = (k: number) => setVb({ x: vb.x + (vb.w * (1 - k)) / 2, y: vb.y + (vb.h * (1 - k)) / 2, w: vb.w * k, h: vb.h * k });
  const cellH = MAP_W / m.gw;
  // 当事国の地域だけを地域の単位で描く（ほかの国は国の形だけ）
  const provs: number[] = [];
  for (const x of w.sides) { if (NIDX[x.id] === undefined) continue; for (let k = 0; k < 3; k++) provs.push(NIDX[x.id] * 3 + k); }
  for (let p = 0; p < s.owner.length; p++) if (!provs.includes(p) && (sideOf(w, s.owner[p]) || sideOf(w, s.ctrl[p]))) provs.push(p);
  const disputed = new Set(s.disputes.filter((d) => provs.includes(d.prov)).map((d) => d.prov));
  const supplyOf = (id: string) => { const n = N(s, id); const v = Math.min(n.stock.fuel, n.stock.arms); return v < 1.2 ? 'var(--nt3)' : v < 3 ? 'var(--nt1)' : 'var(--nt0)'; };
  const provFill = (p: number): string => {
    const c = s.ctrl[p];
    if (mode === 'supply') return c === me ? supplyOf(me) : sideOf(w, c) ? 'var(--nnone)' : 'var(--nnone)';
    if (mode === 'dmg') return 'var(--nnone)';
    return sideColor(c);
  };
  const fs = vb.w * 0.026, sw = vb.w * 0.0014;
  const onDown = (e: PointerEvent) => { drag.current = { x: e.clientX, y: e.clientY, vx: vb.x, vy: vb.y, moved: false, id: e.pointerId }; };
  const onMove = (e: PointerEvent) => {
    const d = drag.current, el = svg.current;
    if (!d || !el || d.id !== e.pointerId) return;
    const k = vb.w / Math.max(1, el.clientWidth), dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.moved && Math.abs(dx) + Math.abs(dy) < 6) return;
    if (!d.moved) { d.moved = true; try { el.setPointerCapture(e.pointerId); } catch { /* noop */ } }
    setVb({ ...vb, x: d.vx - dx * k, y: d.vy - dy * k });
  };
  const onUp = () => { const d = drag.current; setTimeout(() => { drag.current = null; }, 0); return d?.moved; };
  const moved = () => !!drag.current?.moved;
  const onWheel = (e: WheelEvent) => { e.preventDefault(); zoom(e.deltaY > 0 ? 1.2 : 1 / 1.2); };
  const rects = (p: number, fill: string, extra: Record<string, unknown> = {}) => (rs.get(p) ?? []).map((r) => <rect x={r.x} y={r.y} width={r.w + 0.04} height={cellH + 0.04} fill={fill} {...extra} />);
  return (
    <div class="nwmap-wrap">
      <div class="nwmap-ctl" role="group" aria-label="地図の拡大と縮小">
        <button class="icon-btn" onClick={() => zoom(1 / 1.4)} aria-label="拡大"><ZoomIn /></button>
        <button class="icon-btn" onClick={() => zoom(1.4)} aria-label="縮小"><ZoomOut /></button>
        <button class="icon-btn" onClick={() => setVb(warBox(s, w, me, fronts))} aria-label="戦線の全体に合わせる" title="戦線の全体に合わせる"><Maximize2 /></button>
      </div>
      <svg ref={svg} class="nwmap" viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} role="group" aria-label={`${w.name}の戦況の地図`} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onWheel={onWheel}>
        <defs>
          <pattern id="nwocc" width={vb.w * 0.012} height={vb.w * 0.012} patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width={vb.w * 0.005} height={vb.w * 0.012} fill="var(--text)" opacity="0.6" /></pattern>
          <pattern id="nwdmg" width={vb.w * 0.01} height={vb.w * 0.01} patternUnits="userSpaceOnUse"><circle cx={vb.w * 0.005} cy={vb.w * 0.005} r={vb.w * 0.0022} fill="var(--text)" opacity="0.65" /></pattern>
        </defs>
        <rect x={vb.x - 20} y={vb.y - 20} width={vb.w + 40} height={vb.h + 40} class="nmap-sea" onClick={() => !moved() && onProv(null)} />
        <path d={GEO_OTHER} class="nmap-other" />
        {NATIONS.map((d) => {
          const geo = GEO[d.iso], inWar = !!sideOf(w, d.id);
          const own = N(s, d.id).alive ? d.id : s.owner[NIDX[d.id] * 3];
          const f = mode === 'war' ? sideColor(own) : inWar && mode === 'supply' && own === me ? supplyOf(me) : 'var(--nnone)';
          return <g class={cls('nwmap-n', inWar && 'in')}>
            {geo && <path d={geo} fill={f} stroke-width={sw} class="nmap-c" />}
            {(SMALL.has(d.iso) || !geo) && <circle cx={d.x} cy={d.y} r={vb.w * 0.005} fill={f} stroke-width={sw} class="nmap-c" />}
          </g>;
        })}
        {/* 係争地・選んだ地域の輪郭：太い線の矩形を先に置き、同じ形を上から塗って外側の縁だけ残す */}
        {provs.filter((p) => disputed.has(p)).map((p) => <g class="nwmap-disp">{rects(p, 'none', { stroke: 'var(--warn)', 'stroke-width': vb.w * 0.006 })}</g>)}
        {selProv !== null && <g class="nwmap-sel">{rects(selProv, 'none', { stroke: 'var(--text)', 'stroke-width': vb.w * 0.008 })}</g>}
        {provs.map((p) => {
          const occ = s.ctrl[p] !== s.owner[p], ceded = s.owner[p] !== provNation(p), d = s.dmg[p];
          const need = occ || ceded || disputed.has(p) || selProv === p || mode !== 'war';
          return <g class="nwmap-p" role="button" tabIndex={0} aria-label={`${provName(p)}：${N(s, s.owner[p]).name}領${occ ? `・${N(s, s.ctrl[p]).name}が占領` : ''}${disputed.has(p) ? '・係争地' : ''}・被害 ${d.toFixed(0)}`}
            onClick={() => !moved() && onProv(p)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onProv(p); } }}>
            {rects(p, need ? provFill(p) : 'transparent')}
            {occ && rects(p, 'url(#nwocc)')}
            {mode === 'dmg' && d > 2 && rects(p, 'var(--nt4)', { opacity: Math.min(0.85, 0.2 + d / 70) })}
            {mode === 'dmg' && d > 12 && rects(p, 'url(#nwdmg)')}
          </g>;
        })}
        {w.sides.map((x) => { const d = NDEF[x.id]; if (!d || !N(s, x.id).alive) return null; return <text x={d.x} y={d.y - fs * 0.9} class="nmap-t" font-size={fs} stroke-width={fs * 0.24}>{N(s, x.id).name.length > 8 ? N(s, x.id).name.slice(0, 7) + '…' : N(s, x.id).name}</text>; })}
        {selProv !== null && <text x={m.px[selProv]} y={m.py[selProv] + fs * 1.6} class="nmap-pl" font-size={fs * 0.85} stroke-width={fs * 0.22}>{provName(selProv)}</text>}
        {fronts.map((f) => {
          const x = m.px[f.prov], y = m.py[f.prov], r = fs * 0.75, on = selFront === f.e;
          return <g class={cls('nwmap-f', on && 'on')} role="button" tabIndex={0} aria-label={`対${N(s, f.e).name}の戦線（${f.provName}付近）を選ぶ`} aria-pressed={on}
            onClick={(e) => { e.stopPropagation(); if (!moved()) onFront(f.e); }} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onFront(f.e); } }}>
            <circle cx={x} cy={y} r={r * 2.2} class="nwmap-fhit" />
            <path d={`M${x} ${y - r} L${x + r} ${y} L${x} ${y + r} L${x - r} ${y} Z`} stroke-width={sw * 2.4} />
            <text x={x} y={y + r * 0.42} font-size={r * 1.05} class="nwmap-fx">{f.sh <= 0 ? '0' : f.st === 'push' ? '攻' : f.st === 'defend' ? '守' : f.st === 'ceasefire' ? '停' : '維'}</text>
            <text x={x} y={y + r * 2.3} class="nmap-t" font-size={fs * 0.78} stroke-width={fs * 0.22}>対{N(s, f.e).name.slice(0, 6)}の戦線</text>
          </g>;
        })}
      </svg>
      <WarLegend mode={mode} mine={!!mine} />
    </div>
  );
}

function WarLegend({ mode, mine }: { mode: WarMapMode; mine: boolean }) {
  nrev.value;
  return (
    <div class="nmap-leg nwmap-leg">
      {mode === 'war' && (mine
        ? <><span><i style={{ background: 'var(--nme)' }} />自国</span><span><i style={{ background: 'var(--nally)' }} />同じ陣営</span><span><i style={{ background: 'var(--nt3)' }} />相手の陣営</span></>
        : <><span><i style={{ background: 'var(--nt3)' }} />攻撃側</span><span><i style={{ background: 'var(--ndef)' }} />防衛側</span></>)}
      {mode === 'supply' && <><span><i style={{ background: 'var(--nt0)' }} />備蓄 3か月分以上</span><span><i style={{ background: 'var(--nt1)' }} />3か月分未満</span><span><i style={{ background: 'var(--nt3)' }} />1.2か月分未満（稼働が下がる）</span><span class="tiny">国全体の燃料・弾薬の少ないほう。地域ごとの補給は扱っていません</span></>}
      {mode === 'dmg' && <><span><i style={{ background: 'var(--nt4)', opacity: 0.4 }} />被害 小</span><span><i style={{ background: 'var(--nt4)' }} />被害 大</span><span><i class="nleg-dot" />点＝被害 12以上</span></>}
      <span><i class="nleg-hatch" />斜線＝占領（色は実効支配する国）</span>
      <span><i class="nleg-disp" />黄の輪郭＝係争地</span>
      <span><i class="nleg-front" />◆＝戦線（攻・維・守＝方針）</span>
      <span class="tiny">領有（法的な持ち主）は講和で決まります。国境は表示用の目安です。部隊は戦線ごとに管理し、個別の位置は表示しません</span>
    </div>
  );
}
void STAND_MARK;
