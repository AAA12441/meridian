// 国家運営モード：世界地図（本編の世界地図と同じ国の形。Natural Earth を簡略化したもの）。
// 表示の切り替え：領土・緊張度・同盟・戦争・制裁・貿易依存・被害。占領・割譲された地域は、地図の格子（1マス＝約80km）で上から塗る
import { useMemo, useState } from 'preact/hooks';
import { NATIONS, NIDX, NDEF, REGIONS, provNation, worldMap, MAP_W, MAP_H } from '../../engine/nation/data';
import { GEO, GEO_OTHER, GEO_SMALL } from '../../engine/wx/world/geo';
import { N, activeWars, sanctioned, sideOf, tradeDep, treaty } from '../../engine/nation/core';
import { bi } from '../../engine/nation/tension';
import { stageOf } from '../../engine/nation/content';
import { cls } from '../format';
import type { NationState } from '../../engine/nation/types';

export type MapMode = 'pol' | 'tension' | 'ally' | 'war' | 'sanction' | 'trade' | 'dmg';
export const MAP_MODES: { k: MapMode; name: string }[] = [{ k: 'pol', name: '領土' }, { k: 'tension', name: '緊張度' }, { k: 'ally', name: '同盟・条約' }, { k: 'war', name: '戦争' }, { k: 'sanction', name: '制裁' }, { k: 'trade', name: '貿易依存' }, { k: 'dmg', name: '被害' }];
const hue = (id: string) => (NIDX[id] * 47 + 12) % 360;
const polColor = (id: string) => `hsl(${hue(id)} 40% ${50 + (NIDX[id] % 3) * 7}%)`;
const T5 = ['var(--nt0)', 'var(--nt1)', 'var(--nt2)', 'var(--nt3)', 'var(--nt4)'];
const SMALL = new Set(GEO_SMALL);

/** 地図の格子を、地域ごとの横の連続（x・y・幅。地図の座標）にまとめる（1回だけ） */
let RUNS: Map<number, { x: number; y: number; w: number }[]> | null = null;
export function runs() {
  if (RUNS) return RUNS;
  const m = worldMap(), out = new Map<number, { x: number; y: number; w: number }[]>();
  const cw = MAP_W / m.gw;
  for (let y = 0; y < m.gh; y++) {
    let x = 0;
    while (x < m.gw) {
      const c = m.cell[y * m.gw + x];
      if (c < 0) { x++; continue; }
      let e = x;
      while (e + 1 < m.gw && m.cell[y * m.gw + e + 1] === c) e++;
      if (!out.has(c)) out.set(c, []);
      out.get(c)!.push({ x: x * cw, y: y * cw, w: (e - x + 1) * cw });
      x = e + 1;
    }
  }
  return (RUNS = out);
}

export type View = { x: number; y: number; w: number; h: number };
export function boxOf(ids: string[], pad = 0.25): View {
  const m = worldMap();
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const id of ids) {
    const d = NDEF[id];
    for (let k = 0; k < 3; k++) { const p = NIDX[id] * 3 + k; x0 = Math.min(x0, m.px[p] - d.r * 0.6); x1 = Math.max(x1, m.px[p] + d.r * 0.6); y0 = Math.min(y0, m.py[p] - d.r * 0.5); y1 = Math.max(y1, m.py[p] + d.r * 0.5); }
  }
  let w = Math.max(24, x1 - x0), h = Math.max(14, y1 - y0);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  w *= 1 + pad * 2; h *= 1 + pad * 2;
  // 横長の表示枠（2:1）に合わせる
  if (w / h < 2) w = h * 2; else h = w / 2;
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}
const WORLD_VIEW: View = { x: 0, y: 0, w: MAP_W, h: MAP_H };

export function WorldMapView({ s, me, mode, sel, onPick, focus, initZoom }: { s: NationState; me: string; mode: MapMode; sel?: string | null; onPick?: (id: string) => void; focus?: string; initZoom?: string }) {
  const rs = useMemo(runs, []);
  const m = worldMap();
  const [zoom, setZoom] = useState<string>(initZoom ?? (focus ? 'focus' : 'world'));
  const wars = activeWars(s);
  const fill = (owner: string): string => {
    if (mode === 'pol' || mode === 'dmg') return polColor(owner);
    if (owner === me) return 'var(--nme)';
    if (mode === 'tension') { const v = bi(s, me, owner); return T5[v >= 80 ? 4 : v >= 60 ? 3 : v >= 40 ? 2 : v >= 20 ? 1 : 0]; }
    if (mode === 'ally') return treaty(s, me, owner, 'alliance') ? 'var(--nally)' : treaty(s, me, owner, 'defense') ? 'var(--ndef)' : treaty(s, me, owner, 'nap') ? 'var(--nnap)' : treaty(s, me, owner, 'fta') || treaty(s, me, owner, 'trade') ? 'var(--ntrade)' : treaty(s, me, owner, 'truce') ? 'var(--nt2)' : 'var(--nnone)';
    if (mode === 'war') { const w = wars.find((x) => sideOf(x, owner)); if (!w) return 'var(--nnone)'; const mine = sideOf(w, me), o = sideOf(w, owner)!; return mine ? (mine.side === o.side ? 'var(--nally)' : 'var(--nt4)') : w.truce !== null ? 'var(--nt2)' : 'var(--nt3)'; }
    if (mode === 'sanction') return sanctioned(s, owner, me) && sanctioned(s, me, owner) ? 'var(--nt4)' : sanctioned(s, owner, me) ? 'var(--nt3)' : sanctioned(s, me, owner) ? 'var(--nt2)' : 'var(--nnone)';
    const d = tradeDep(s, me, owner);
    return d > 0.12 ? 'var(--ntr3)' : d > 0.05 ? 'var(--ntr2)' : d > 0.015 ? 'var(--ntr1)' : 'var(--nnone)';
  };
  const mark = (id: string): string => {
    if (id === me) return '★';
    if (mode === 'tension') { const v = bi(s, me, id); return v >= 20 ? stageOf(v).mark : ''; }
    if (mode === 'ally') return treaty(s, me, id, 'alliance') ? '同' : treaty(s, me, id, 'defense') ? '防' : treaty(s, me, id, 'nap') ? '不' : treaty(s, me, id, 'truce') ? '休' : '';
    if (mode === 'war') { const w = wars.find((x) => sideOf(x, id)); return w ? (w.truce !== null ? '停' : '戦') : ''; }
    if (mode === 'sanction') return sanctioned(s, id, me) ? '被' : sanctioned(s, me, id) ? '制' : '';
    return '';
  };
  const region = NDEF[focus ?? me].region;
  const near = [me, ...(m.reach[me] ?? [])];
  const vb: View = zoom === 'focus' && focus ? boxOf([focus], 0.35) : zoom === 'near' ? boxOf(near, 0.1) : zoom.startsWith('r') ? boxOf(NATIONS.filter((d) => d.region === Number(zoom.slice(1))).map((d) => d.id), 0.04) : WORLD_VIEW;
  const fs = vb.w * 0.022, sw = vb.w * 0.0012;
  // 占領・割譲された地域（本来の国と違う国が持つ・支配する）だけ格子で上から塗る
  const changed: number[] = [];
  for (let p = 0; p < s.owner.length; p++) if (s.owner[p] !== provNation(p) || s.ctrl[p] !== s.owner[p] || (mode === 'dmg' && s.dmg[p] > 8)) changed.push(p);
  const pick = (id: string) => onPick?.(id);
  const labelMin = vb.w * 0.035;
  return (
    <div class="nmap-wrap">
      <div class="nmap-zoom" role="group" aria-label="地図の範囲">
        {focus && <button class={cls('chip sm', zoom === 'focus' && 'on')} onClick={() => setZoom('focus')}>{N(s, focus).name}</button>}
        <button class={cls('chip sm', zoom === 'near' && 'on')} onClick={() => setZoom('near')}>自国の周辺</button>
        <button class={cls('chip sm', zoom === `r${region}` && 'on')} onClick={() => setZoom(`r${region}`)}>{REGIONS[region]}</button>
        <button class={cls('chip sm', zoom === 'world' && 'on')} onClick={() => setZoom('world')}>世界</button>
        <select aria-label="地域を選ぶ" value={zoom.startsWith('r') ? zoom : ''} onChange={(e) => { const v = (e.target as HTMLSelectElement).value; if (v) setZoom(v); }}>
          <option value="">地域…</option>
          {REGIONS.map((r, i) => <option value={`r${i}`}>{r}</option>)}
        </select>
      </div>
      <svg class="nmap" viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} role="group" aria-label="世界地図">
        <defs>
          <pattern id="nocc" width={vb.w * 0.008} height={vb.w * 0.008} patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width={vb.w * 0.004} height={vb.w * 0.008} fill="var(--text)" opacity="0.55" /></pattern>
          <pattern id="ndmg" width={vb.w * 0.008} height={vb.w * 0.008} patternUnits="userSpaceOnUse"><circle cx={vb.w * 0.004} cy={vb.w * 0.004} r={vb.w * 0.0018} fill="var(--text)" opacity="0.6" /></pattern>
        </defs>
        <rect x={vb.x - 10} y={vb.y - 10} width={vb.w + 20} height={vb.h + 20} class="nmap-sea" />
        <path d={GEO_OTHER} class="nmap-other" />
        {NATIONS.map((d) => {
          const n = N(s, d.id);
          const own = n.alive ? d.id : s.owner[NIDX[d.id] * 3];
          const geo = GEO[d.iso];
          const mk = n.alive ? mark(d.id) : '';
          return (
            <g class={cls('nmap-n', sel === d.id && 'on', d.id === me && 'me')} tabIndex={n.alive && onPick ? 0 : -1} role={onPick ? 'button' : undefined} aria-label={`${n.name}${mk ? `（${mk}）` : ''}`}
              onClick={() => n.alive && pick(d.id)} onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && n.alive) { e.preventDefault(); pick(d.id); } }}>
              {geo && <path d={geo} fill={fill(own)} stroke-width={sw} class="nmap-c" />}
              {(SMALL.has(d.iso) || !geo) && <circle cx={d.x} cy={d.y} r={vb.w * 0.004} fill={fill(own)} stroke-width={sw} class="nmap-c" />}
            </g>
          );
        })}
        {changed.map((p) => (rs.get(p) ?? []).map((r) => <g class="nmap-occ">
          {(s.owner[p] !== provNation(p) || s.ctrl[p] !== s.owner[p]) && <rect x={r.x} y={r.y} width={r.w + 0.05} height={MAP_W / m.gw + 0.05} fill={fill(mode === 'pol' ? s.ctrl[p] : s.owner[p])} />}
          {s.ctrl[p] !== s.owner[p] && <rect x={r.x} y={r.y} width={r.w} height={MAP_W / m.gw} fill="url(#nocc)" />}
          {mode === 'dmg' && s.dmg[p] > 8 && <rect x={r.x} y={r.y} width={r.w} height={MAP_W / m.gw} fill="url(#ndmg)" opacity={Math.min(1, s.dmg[p] / 50)} />}
        </g>))}
        {zoom === 'focus' && focus && [0, 1, 2].map((k) => { const p = NIDX[focus] * 3 + k; return <text x={m.px[p]} y={m.py[p]} class="nmap-pl" font-size={fs * 0.8} stroke-width={fs * 0.2}>{NDEF[focus].provs[k]}{s.ctrl[p] !== s.owner[p] ? '（占領）' : s.owner[p] !== focus ? '（割譲）' : ''}</text>; })}
        {zoom !== 'focus' && NATIONS.map((d) => {
          const n = N(s, d.id);
          if (!n.alive) return null;
          const mk = mark(d.id);
          const big = d.r >= labelMin || d.id === me || d.id === sel;
          if (!big && !mk) return null;
          if (d.x < vb.x || d.x > vb.x + vb.w || d.y < vb.y || d.y > vb.y + vb.h) return null;
          return <g class="nmap-lab">
            {big && <text x={d.x} y={d.y} class="nmap-t" font-size={fs} stroke-width={fs * 0.22}>{n.name.length > 7 ? n.name.slice(0, 6) + '…' : n.name}</text>}
            {mk && <text x={d.x} y={d.y + fs * (big ? 1.15 : 0.4)} class="nmap-m" font-size={fs * 1.1} stroke-width={fs * 0.25}>{mk}</text>}
          </g>;
        })}
      </svg>
    </div>
  );
}
export function MapLegend({ mode }: { mode: MapMode }) {
  const L: Record<MapMode, [string, string][]> = {
    pol: [['', '色＝国。斜線＝占領されている地域']],
    tension: [['var(--nt0)', '平穏 0〜'], ['var(--nt1)', '△ 警戒 20〜'], ['var(--nt2)', '▲ 緊迫 40〜'], ['var(--nt3)', '◆ 危機 60〜'], ['var(--nt4)', '✕ 重大危機 80〜']],
    ally: [['var(--nally)', '同＝同盟'], ['var(--ndef)', '防＝防衛条約'], ['var(--nnap)', '不＝不可侵'], ['var(--ntrade)', '貿易協定'], ['var(--nt2)', '休＝休戦条約']],
    war: [['var(--nt4)', '戦＝交戦中の敵'], ['var(--nally)', '同じ陣営'], ['var(--nt3)', 'ほかの国の戦争'], ['var(--nt2)', '停＝停戦中']],
    sanction: [['var(--nt3)', '被＝こちらが制裁されている'], ['var(--nt2)', '制＝こちらが制裁している'], ['var(--nt4)', '互いに制裁']],
    trade: [['var(--ntr1)', '少し'], ['var(--ntr2)', '中くらい'], ['var(--ntr3)', '大きく頼っている']],
    dmg: [['', '点＝戦争・災害の被害が残る地域。斜線＝占領']],
  };
  return <div class="nmap-leg">{L[mode].map(([c, t]) => <span>{c && <i style={{ background: c }} />}{t}</span>)}<span><i style={{ background: 'var(--nme)' }} />★ 自国</span><span class="tiny">国境は表示用の目安で、領土に関する立場を示すものではありません</span></div>;
}
