// サプライチェーン図（SVG）：LINKS を上流→下流の層に並べ、選んだ産業の上流・下流をたどって強調する
import { INDUSTRY_DEFS, INDUSTRY_MAP, STAGE_NAME } from '../../../engine/wx';
import { LINKS } from '../../../engine/wx/industries';
import type { IndustryId } from '../../../engine/wx/types';
import { game } from '../../store';
import { cls } from '../../format';
import { divColor } from './util';

const NW = 134, NH = 26, COL = 170, ROW = 34, PAD = 12;

interface Layout { pos: Record<IndustryId, { x: number; y: number }>; w: number; h: number; up: Record<string, IndustryId[]>; down: Record<string, IndustryId[]> }
let LAYOUT: Layout | null = null;

function layout(): Layout {
  if (LAYOUT) return LAYOUT;
  const ids = INDUSTRY_DEFS.map((d) => d.id);
  const up: Record<string, IndustryId[]> = {}, down: Record<string, IndustryId[]> = {};
  for (const id of ids) { up[id] = []; down[id] = []; }
  for (const [a, b] of LINKS) { up[b].push(a); down[a].push(b); }
  const layer: Record<string, number> = {};
  const L = (id: IndustryId): number => (layer[id] ??= up[id].length ? 1 + Math.max(...up[id].map(L)) : 0);
  ids.forEach(L);
  // つながりのない産業は最下段の最後に
  const isolated = ids.filter((id) => !up[id].length && !down[id].length);
  const nL = Math.max(...Object.values(layer)) + 1;
  const cols: IndustryId[][] = Array.from({ length: nL }, () => []);
  for (const id of ids) if (!isolated.includes(id)) cols[layer[id]].push(id);
  const idx: Record<string, number> = {};
  const reindex = () => cols.forEach((c) => c.forEach((id, i) => (idx[id] = i)));
  reindex();
  const bary = (id: IndustryId, nb: IndustryId[]) => (nb.length ? nb.reduce((a, x) => a + idx[x], 0) / nb.length : idx[id]);
  for (let it = 0; it < 6; it++) {
    for (let l = 1; l < nL; l++) { cols[l].sort((a, b) => bary(a, up[a]) - bary(b, up[b])); reindex(); }
    for (let l = nL - 2; l >= 0; l--) { cols[l].sort((a, b) => bary(a, down[a]) - bary(b, down[b])); reindex(); }
  }
  cols[0].push(...isolated);
  const maxRows = Math.max(...cols.map((c) => c.length));
  const pos = {} as Layout['pos'];
  cols.forEach((c, l) => {
    const off = ((maxRows - c.length) * ROW) / 2;
    c.forEach((id, i) => { pos[id] = { x: PAD + l * COL, y: PAD + off + i * ROW }; });
  });
  LAYOUT = { pos, w: PAD * 2 + (nL - 1) * COL + NW, h: PAD * 2 + maxRows * ROW - (ROW - NH), up, down };
  return LAYOUT;
}

function walk(start: IndustryId, next: Record<string, IndustryId[]>) {
  const out = new Set<IndustryId>();
  const st = [start];
  while (st.length) { const x = st.pop()!; for (const y of next[x]) if (!out.has(y)) { out.add(y); st.push(y); } }
  return out;
}

export function SupplyChain({ sel, onSelect }: { sel: IndustryId | null; onSelect: (id: IndustryId | null) => void }) {
  const lay = layout();
  const anc = sel ? walk(sel, lay.up) : null;
  const desc = sel ? walk(sel, lay.down) : null;
  const on = (id: IndustryId) => !sel || id === sel || anc!.has(id) || desc!.has(id);
  const upEdge = (a: IndustryId, b: IndustryId) => !!sel && anc!.has(a) && (anc!.has(b) || b === sel);
  const downEdge = (a: IndustryId, b: IndustryId) => !!sel && desc!.has(b) && (desc!.has(a) || a === sel);
  return (
    <div class="sc-wrap">
      <svg class="sc" viewBox={`0 0 ${lay.w} ${lay.h}`} style={{ maxWidth: lay.w }} role="img" aria-label="サプライチェーン図">
        <g>
          {LINKS.map(([a, b, wt]) => {
            const p = lay.pos[a], q = lay.pos[b];
            const x1 = p.x + NW, y1 = p.y + NH / 2, x2 = q.x, y2 = q.y + NH / 2;
            const mx = (x1 + x2) / 2;
            const u = upEdge(a, b), dn = downEdge(a, b), hl = u || dn;
            return <path d={`M${x1} ${y1}C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}`} fill="none" stroke={u ? '#5b8def' : dn ? '#f0d48f' : '#2a374b'} stroke-width={0.6 + wt * 2.6} opacity={sel && !hl ? 0.15 : hl ? 0.95 : 0.7} />;
          })}
        </g>
        {INDUSTRY_DEFS.map((d) => {
          const p = lay.pos[d.id];
          const s = game.wx.industry(d.id);
          const active = on(d.id);
          return (
            <g class={cls('sc-node', sel === d.id && 'sel', anc?.has(d.id) && 'up', desc?.has(d.id) && 'down')} transform={`translate(${p.x} ${p.y})`} opacity={active ? 1 : 0.28}
              onClick={() => onSelect(sel === d.id ? null : d.id)} role="button" tabIndex={0} aria-label={`${d.name}・成長率${s.g.toFixed(1)}%・${STAGE_NAME[s.stage]}`}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(sel === d.id ? null : d.id); } }}>
              <title>{`${d.name}・需要成長率${s.g.toFixed(1)}%・${STAGE_NAME[s.stage]}`}</title>
              <rect width={NW} height={NH} rx="3" />
              <rect width="4" height={NH} rx="1" fill={divColor((s.g - 3) / 12)} stroke="none" />
              <text x="10" y={NH / 2 + 4} class="nm">{d.name.length > 8 ? d.name.slice(0, 7) + '…' : d.name}</text>
              <text x={NW - 6} y={NH / 2 + 4} class="v" text-anchor="end">{s.g >= 0 ? '+' : ''}{s.g.toFixed(0)}%</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function chainOf(id: IndustryId) {
  const lay = layout();
  return { up: lay.up[id], down: lay.down[id], allUp: walk(id, lay.up), allDown: walk(id, lay.down) };
}
export { INDUSTRY_MAP };
