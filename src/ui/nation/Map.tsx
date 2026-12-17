// 国家運営モード：世界地図（60×32のマスから毎回同じ形を作る）。表示の切り替え：領土・緊張度・同盟・戦争・制裁・貿易依存
import { useMemo } from 'preact/hooks';
import { MAP_W, MAP_H, NATIONS, NIDX, PROV_N, provNation, worldMap } from '../../engine/nation/data';
import { N, activeWars, sanctioned, sideOf, tradeDep, treaty } from '../../engine/nation/core';
import { bi } from '../../engine/nation/tension';
import { stageOf } from '../../engine/nation/content';
import type { NationState } from '../../engine/nation/types';

export type MapMode = 'pol' | 'tension' | 'ally' | 'war' | 'sanction' | 'trade' | 'dmg';
export const MAP_MODES: { k: MapMode; name: string }[] = [{ k: 'pol', name: '領土' }, { k: 'tension', name: '緊張度' }, { k: 'ally', name: '同盟・条約' }, { k: 'war', name: '戦争' }, { k: 'sanction', name: '制裁' }, { k: 'trade', name: '貿易依存' }, { k: 'dmg', name: '被害' }];
const hue = (id: string) => (NIDX[id] * 47 + 12) % 360;
const polColor = (id: string) => `hsl(${hue(id)} 42% ${48 + (NIDX[id] % 3) * 7}%)`;
const T5 = ['var(--nt0)', 'var(--nt1)', 'var(--nt2)', 'var(--nt3)', 'var(--nt4)'];

function runs() {
  const m = worldMap(), out: { p: number; x: number; y: number; w: number }[] = [];
  for (let y = 0; y < MAP_H; y++) {
    let x = 0;
    while (x < MAP_W) {
      const c = m.cell[y * MAP_W + x];
      if (c < 0) { x++; continue; }
      let e = x;
      while (e + 1 < MAP_W && m.cell[y * MAP_W + e + 1] === c) e++;
      out.push({ p: c, x, y, w: e - x + 1 }); x = e + 1;
    }
  }
  return out;
}

export function WorldMapView({ s, me, mode, sel, onPick, focus }: { s: NationState; me: string; mode: MapMode; sel?: string | null; onPick?: (id: string) => void; focus?: string }) {
  const rs = useMemo(runs, []);
  const m = worldMap();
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
    if (mode === 'tension') return stageOf(bi(s, me, id)).mark;
    if (mode === 'ally') return treaty(s, me, id, 'alliance') ? '同' : treaty(s, me, id, 'defense') ? '防' : treaty(s, me, id, 'nap') ? '不' : treaty(s, me, id, 'fta') || treaty(s, me, id, 'trade') ? '貿' : treaty(s, me, id, 'truce') ? '休' : '';
    if (mode === 'war') { const w = wars.find((x) => sideOf(x, id)); return w ? (w.truce !== null ? '停' : '戦') : ''; }
    if (mode === 'sanction') return sanctioned(s, id, me) ? '被' : sanctioned(s, me, id) ? '制' : '';
    return '';
  };
  let vb = `0 0 ${MAP_W} ${MAP_H}`;
  if (focus) { const d = NATIONS[NIDX[focus]]; const r = d.r * 1.35; vb = `${d.x - r * 1.5} ${d.y - r} ${r * 3} ${r * 2}`; }
  return (
    <svg class="nmap" viewBox={vb} role="group" aria-label="世界地図">
      <defs>
        <pattern id="nocc" width="0.6" height="0.6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="0.3" height="0.6" fill="var(--text)" opacity="0.55" /></pattern>
        <pattern id="ndmg" width="0.5" height="0.5" patternUnits="userSpaceOnUse"><circle cx="0.25" cy="0.25" r="0.12" fill="var(--text)" opacity="0.6" /></pattern>
      </defs>
      <rect x="-20" y="-20" width={MAP_W + 40} height={MAP_H + 40} class="nmap-sea" />
      {rs.map((r) => {
        const owner = s.owner[r.p], ctrl = s.ctrl[r.p];
        return <g><rect x={r.x} y={r.y} width={r.w + 0.03} height={1.03} fill={fill(mode === 'pol' ? ctrl : owner)} class={sel === owner ? 'sel' : ''} />
          {ctrl !== owner && <rect x={r.x} y={r.y} width={r.w} height={1} fill="url(#nocc)" />}
          {mode === 'dmg' && s.dmg[r.p] > 8 && <rect x={r.x} y={r.y} width={r.w} height={1} fill="url(#ndmg)" opacity={Math.min(1, s.dmg[r.p] / 50)} />}</g>;
      })}
      {focus && Array.from({ length: PROV_N }, (_, p) => p).filter((p) => provNation(p) === focus).map((p) => <text x={m.px[p]} y={m.py[p]} class="nmap-pl">{NATIONS[NIDX[focus]].provs[p % 3]}{s.ctrl[p] !== s.owner[p] ? '（占領）' : s.owner[p] !== focus ? '（割譲）' : ''}</text>)}
      {!focus && NATIONS.map((d) => {
        const n = N(s, d.id);
        if (!n.alive) return null;
        const mk = mark(d.id);
        return (
          <g class={`nmap-n${sel === d.id ? ' on' : ''}${d.id === me ? ' me' : ''}`} tabIndex={0} role="button" aria-label={`${n.name}${mk ? `（${mk}）` : ''}`} onClick={() => onPick?.(d.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick?.(d.id); } }}>
            <circle cx={d.x} cy={d.y} r={Math.max(1.5, d.r * 0.8)} class="nmap-hit" />
            <text x={d.x} y={d.y - 0.1} class="nmap-t">{n.name.replace(/(連邦|共和国|王国|帝国|公国|首長国|連合|市国|人民共和国|民主共和国|諸島連合|国)$/, '')}</text>
            {mk && <text x={d.x} y={d.y + 1.25} class="nmap-m">{mk}</text>}
          </g>
        );
      })}
    </svg>
  );
}
export function MapLegend({ mode }: { mode: MapMode }) {
  const L: Record<MapMode, [string, string][]> = {
    pol: [['', '色＝国。斜線＝占領されている地域']],
    tension: [['var(--nt0)', '○ 平穏 0〜'], ['var(--nt1)', '△ 警戒 20〜'], ['var(--nt2)', '▲ 緊迫 40〜'], ['var(--nt3)', '◆ 危機 60〜'], ['var(--nt4)', '✕ 重大危機 80〜']],
    ally: [['var(--nally)', '同＝同盟'], ['var(--ndef)', '防＝防衛条約'], ['var(--nnap)', '不＝不可侵'], ['var(--ntrade)', '貿＝貿易協定'], ['var(--nt2)', '休＝休戦条約']],
    war: [['var(--nt4)', '戦＝交戦中の敵'], ['var(--nally)', '同じ陣営'], ['var(--nt3)', 'ほかの国の戦争'], ['var(--nt2)', '停＝停戦中']],
    sanction: [['var(--nt3)', '被＝こちらが制裁されている'], ['var(--nt2)', '制＝こちらが制裁している'], ['var(--nt4)', '互いに制裁']],
    trade: [['var(--ntr1)', '少し'], ['var(--ntr2)', '中くらい'], ['var(--ntr3)', '大きく頼っている']],
    dmg: [['', '点＝戦争・災害の被害が残る地域。斜線＝占領']],
  };
  return <div class="nmap-leg">{L[mode].map(([c, t]) => <span>{c && <i style={{ background: c }} />}{t}</span>)}<span><i style={{ background: 'var(--nme)' }} />★ 自国</span></div>;
}
