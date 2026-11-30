// 世界地図（Canvas）：ドット絵風の架空世界。モードごとに国を塗り分け、貿易ルートや資源などを重ねる
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { COUNTRY_MAP, HOME, PHASE_NAME } from '../../../engine/wx';
import { tradeRoutes } from '../../../engine/wx/sectors';
import type { CountryId } from '../../../engine/wx/types';
import { game, rev } from '../../store';
import { cls, shortYen } from '../../format';
import { Flag } from './Flag';
import { MH, MW, VH, VW, worldMap } from './mapgen';
import { holdingsByCountry, modeInfo, type Legend, type MapMode } from './mapModes';
import { COMM_META, PHASE_COLOR } from './util';

// 地図データはモジュールの読み込み時に一度だけ生成する（決定的）
const MAP = worldMap();

const FONT = 'Manrope, "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", "Yu Gothic UI", Meiryo, sans-serif';

export function MapLegend({ legend }: { legend: Legend }) {
  if (legend.kind === 'grad') {
    return (
      <div class="map-legend">
        <div class="lg-grad"><span class="num">{legend.lo}</span><i style={{ background: legend.css }} />{legend.mid && <span class="mid num">{legend.mid}</span>}<span class="num">{legend.hi}</span></div>
        {legend.note && <div class="tiny sub">{legend.note}</div>}
      </div>
    );
  }
  return (
    <div class="map-legend">
      {legend.items.length > 0 && <div class="lg-cat">{legend.items.map((x) => <span><i style={{ background: x.c }} />{x.l}</span>)}</div>}
      {legend.note && <div class="tiny sub">{legend.note}</div>}
    </div>
  );
}

interface Props {
  mode: MapMode;
  selected?: CountryId | null;
  onSelect?: (id: CountryId) => void;
  compact?: boolean;
  legend?: boolean;
}

export function WorldMap({ mode, selected, onSelect, compact, legend = true }: Props) {
  const r = rev.value;
  const wrap = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const [w, setW] = useState(0);
  const [hover, setHover] = useState<{ i: number; x: number; y: number } | null>(null);
  const info = useMemo(() => modeInfo(mode), [mode, r]);

  useEffect(() => {
    const el = wrap.current!;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const hi = hover?.i ?? -1;
  useEffect(() => {
    const c = cv.current;
    if (!c || w < 50) return;
    draw(c, w, info.fill, mode, info.overlay, selected ?? null, hi, !!compact);
  }, [w, info, selected, hi, compact]);

  const h = Math.round((w * VH) / VW);
  const cellAt = (e: MouseEvent) => {
    const rect = cv.current!.getBoundingClientRect();
    const x = e.clientX - rect.left, y = e.clientY - rect.top;
    const cx = Math.floor((x / rect.width) * MW), cy = Math.floor((y / rect.height) * MH);
    if (cx < 0 || cy < 0 || cx >= MW || cy >= MH) return { i: -1, x, y };
    // 海のセルでも周囲1マスに陸があればその国（小さな国を押しやすく）
    let o = MAP.owner[cy * MW + cx];
    if (o < 0) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = cx + dx, ny = cy + dy; if (nx >= 0 && ny >= 0 && nx < MW && ny < MH && MAP.owner[ny * MW + nx] >= 0) { o = MAP.owner[ny * MW + nx]; break; } }
    return { i: o, x, y };
  };
  const hid = hi >= 0 ? MAP.ids[hi] : null;
  const hc = hid ? game.wx.country(hid) : null;
  return (
    <div class={cls('wmap', compact && 'compact')}>
      <div class="wmap-canvas" ref={wrap} style={{ height: h || undefined }}>
        <canvas ref={cv} role="img" aria-label="世界地図（国を選ぶと詳細を表示）"
          style={{ cursor: hi >= 0 ? 'pointer' : 'default' }}
          onPointerMove={(e) => { if (e.pointerType !== 'mouse') return; const t = cellAt(e); setHover(t.i >= 0 ? t : null); }}
          onPointerLeave={() => setHover(null)}
          onClick={(e) => { const t = cellAt(e); if (t.i >= 0) onSelect?.(MAP.ids[t.i]); }} />
        {hid && hc && hover && (
          <div class="wmap-tip" style={{ left: Math.min(hover.x + 14, w - 230), top: hover.y + 16 > h - 70 ? hover.y - 70 : hover.y + 16 }}>
            <div class="row" style={{ gap: 6 }}><Flag spec={COUNTRY_MAP[hid].flag} size={18} /><b>{COUNTRY_MAP[hid].name}</b></div>
            <div class="small">{info.val[hid]}</div>
            <div class="tiny sub"><i class="ph-dot" style={{ background: PHASE_COLOR[hc.phase] }} />{PHASE_NAME[hc.phase]}・成長 {hc.growth.toFixed(1)}%・物価 {hc.infl.toFixed(1)}%</div>
          </div>
        )}
      </div>
      {legend && <MapLegend legend={info.legend} />}
    </div>
  );
}

function edgePath(ctx: CanvasRenderingContext2D, k: number, cw: number, ch: number) {
  ctx.beginPath();
  for (const cell of MAP.cells[k]) {
    const x = cell % MW, y = (cell / MW) | 0;
    const px = x * cw, py = y * ch;
    if (x + 1 >= MW || MAP.owner[cell + 1] !== k) { ctx.moveTo(px + cw, py); ctx.lineTo(px + cw, py + ch); }
    if (x === 0 || MAP.owner[cell - 1] !== k) { ctx.moveTo(px, py); ctx.lineTo(px, py + ch); }
    if (y + 1 >= MH || MAP.owner[cell + MW] !== k) { ctx.moveTo(px, py + ch); ctx.lineTo(px + cw, py + ch); }
    if (y === 0 || MAP.owner[cell - MW] !== k) { ctx.moveTo(px, py); ctx.lineTo(px + cw, py); }
  }
}

function draw(c: HTMLCanvasElement, w: number, fill: Record<CountryId, string>, mode: MapMode, overlay: string | undefined, sel: CountryId | null, hov: number, compact: boolean) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const h = Math.round((w * VH) / VW);
  c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
  c.style.width = `${w}px`; c.style.height = `${h}px`;
  const ctx = c.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const cw = w / MW, ch = h / MH, k = w / VW;
  // 海
  ctx.fillStyle = '#070b12';
  ctx.fillRect(0, 0, w, h);
  if (cw >= 2.6) {
    ctx.fillStyle = '#0d1520';
    for (let y = 1; y < MH; y += 3) for (let x = 1; x < MW; x += 3) ctx.fillRect(x * cw + cw / 2 - 0.5, y * ch + ch / 2 - 0.5, 1, 1);
  }
  // 陸（ドット）
  const gap = cw >= 4 ? 1 : cw >= 2.6 ? 0.6 : 0;
  const selI = sel ? MAP.ids.indexOf(sel) : -1;
  MAP.ids.forEach((id, i) => {
    ctx.fillStyle = fill[id] ?? '#2a3444';
    for (const cell of MAP.cells[i]) {
      const x = cell % MW, y = (cell / MW) | 0;
      ctx.fillRect(x * cw + gap / 2, y * ch + gap / 2, cw - gap, ch - gap);
    }
    if (i === selI || i === hov) {
      ctx.fillStyle = i === selI ? 'rgba(240,212,143,0.16)' : 'rgba(255,255,255,0.1)';
      for (const cell of MAP.cells[i]) { const x = cell % MW, y = (cell / MW) | 0; ctx.fillRect(x * cw, y * ch, cw, ch); }
    }
  });
  // 国境
  ctx.strokeStyle = 'rgba(5,8,13,0.95)';
  ctx.lineWidth = Math.max(1, cw * 0.32);
  ctx.beginPath();
  for (let i = 0; i < MAP.owner.length; i++) {
    const o = MAP.owner[i];
    if (o < 0) continue;
    const x = i % MW, y = (i / MW) | 0;
    if (x + 1 < MW) { const r = MAP.owner[i + 1]; if (r >= 0 && r !== o) { ctx.moveTo((x + 1) * cw, y * ch); ctx.lineTo((x + 1) * cw, (y + 1) * ch); } }
    if (y + 1 < MH) { const b = MAP.owner[i + MW]; if (b >= 0 && b !== o) { ctx.moveTo(x * cw, (y + 1) * ch); ctx.lineTo((x + 1) * cw, (y + 1) * ch); } }
  }
  ctx.stroke();
  // 選択・ホバーの輪郭
  if (hov >= 0 && hov !== selI) { edgePath(ctx, hov, cw, ch); ctx.strokeStyle = 'rgba(237,241,247,0.75)'; ctx.lineWidth = 1.2; ctx.stroke(); }
  if (selI >= 0) { edgePath(ctx, selI, cw, ch); ctx.strokeStyle = '#f0d48f'; ctx.lineWidth = 1.8; ctx.stroke(); }

  const wx = game.wx;
  const P = (id: CountryId) => { const p = MAP.centroid[MAP.ids.indexOf(id)]; return { x: p.x * k, y: p.y * k }; };
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // 重ね描き
  if (overlay === 'trade') {
    const routes = tradeRoutes(wx.w, compact ? 14 : 26);
    const max = Math.max(...routes.map((x) => x.v), 1e-9);
    for (const rt of routes) {
      const a = P(rt.a), b = P(rt.b);
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
      let nx = -dy / d, ny = dx / d;
      if (ny > 0) { nx = -nx; ny = -ny; }
      const cx = mx + nx * d * 0.2, cy = my + ny * d * 0.2;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(cx, cy, b.x, b.y);
      ctx.strokeStyle = `rgba(240,212,143,${0.3 + 0.5 * (rt.v / max)})`;
      ctx.lineWidth = Math.max(0.6, (0.6 + 4.2 * (rt.v / max)) * Math.max(0.55, k));
      ctx.stroke();
    }
    for (const id of MAP.ids) { const p = P(id); ctx.fillStyle = '#f0d48f'; ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.6, 2.4 * k), 0, Math.PI * 2); ctx.fill(); }
  }
  if (overlay === 'crisis') {
    for (const c of wx.w.countries) {
      const bad = c.phase === 'crisis' || c.phase === 'depression';
      if (!bad && c.phase !== 'recession' && c.stress < 0.4) continue;
      const p0 = P(c.id);
      const rr = Math.max(7, 12 * k);
      const p = { x: p0.x, y: p0.y - rr - 6 };
      ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, Math.PI * 2);
      ctx.fillStyle = bad ? 'rgba(240,74,93,0.9)' : 'rgba(232,163,60,0.85)';
      ctx.fill();
      ctx.strokeStyle = '#070b12'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = '#0b0f16'; ctx.font = `700 ${Math.round(rr * 1.2)}px ${FONT}`; ctx.fillText('!', p.x, p.y + 0.5);
    }
  }
  if (overlay === 'invest') {
    const hold = holdingsByCountry();
    const max = Math.max(1, ...Object.values(hold).map((x) => x ?? 0));
    for (const [id, v] of Object.entries(hold) as [CountryId, number][]) {
      const p = P(id);
      const rr = (4 + 16 * Math.sqrt(v / max)) * Math.max(0.6, k);
      ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(209,169,84,0.32)'; ctx.fill();
      ctx.strokeStyle = '#f0d48f'; ctx.lineWidth = 1.2; ctx.stroke();
      if (!compact && w > 500) { ctx.font = `500 ${Math.round(Math.max(9, 11 * k))}px JetBrains Mono, monospace`; label(ctx, shortYen(v), p.x, p.y + rr + 8, '#f0d48f'); }
    }
  }
  if (overlay === 'home') {
    const p = P(HOME);
    const stores = game.s.conv.stores.length, props = game.s.estate?.owned.length ?? 0;
    const dot = (n: number, col: string, off: number) => {
      for (let i = 0; i < Math.min(n, 40); i++) {
        const a = i * 2.399 + off, rad = (3 + Math.sqrt(i) * 3.2) * Math.max(0.7, k);
        ctx.fillStyle = col; ctx.beginPath(); ctx.arc(p.x + Math.cos(a) * rad, p.y + Math.sin(a) * rad * 0.8, Math.max(1.6, 2.2 * k), 0, Math.PI * 2); ctx.fill();
      }
    };
    dot(stores, '#f2a65a', 0); dot(props, '#5ee0b0', 1.2);
    ctx.font = `600 ${Math.round(Math.max(10, 12 * k))}px ${FONT}`;
    label(ctx, `店舗 ${stores}・物件 ${props}`, p.x - 30 * k, p.y - 34 * k, '#f0d48f');
  }
  // 国名
  if (!compact || w > 560) {
    const fs = Math.max(9, Math.min(13, 11.5 * k + 2));
    ctx.font = `600 ${fs}px ${FONT}`;
    MAP.ids.forEach((id, i) => {
      const d = COUNTRY_MAP[id];
      const area = MAP.cells[i].length * cw * ch;
      const tw = ctx.measureText(d.short).width;
      if (i !== selI && i !== hov && area < tw * fs * (compact ? 2.4 : 1.4)) return;
      const p = MAP.centroid[i];
      const y = overlay === 'resource' ? p.y * k - 9 : p.y * k;
      label(ctx, d.short, p.x * k, y, i === selI ? '#f0d48f' : 'rgba(237,241,247,0.88)');
    });
  }
  if (overlay === 'resource') {
    const rr = Math.max(5.5, Math.min(8.5, 8 * k));
    ctx.font = `700 ${Math.round(rr * 1.05)}px ${FONT}`;
    MAP.ids.forEach((id, i) => {
      const res = Object.entries(COUNTRY_MAP[id].res).filter(([, v]) => (v ?? 0) >= 4).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0)).slice(0, compact || w < 600 ? 2 : 3);
      if (!res.length) return;
      const p = MAP.centroid[i];
      const total = res.length * rr * 2.2;
      res.forEach(([key], j) => {
        const x = p.x * k - total / 2 + rr * 1.1 + j * rr * 2.2, y = p.y * k + 8;
        const m = COMM_META[key];
        ctx.beginPath(); ctx.arc(x, y, rr, 0, Math.PI * 2); ctx.fillStyle = m?.c ?? '#888'; ctx.fill();
        ctx.strokeStyle = '#070b12'; ctx.lineWidth = 1.2; ctx.stroke();
        ctx.fillStyle = '#0b0f16'; ctx.fillText(m?.a ?? '?', x, y + 0.5);
      });
    });
  }
  void mode;
}

function label(ctx: CanvasRenderingContext2D, t: string, x: number, y: number, col: string) {
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(5,8,13,0.85)';
  ctx.lineWidth = 3;
  ctx.strokeText(t, x, y);
  ctx.fillStyle = col;
  ctx.fillText(t, x, y);
}
