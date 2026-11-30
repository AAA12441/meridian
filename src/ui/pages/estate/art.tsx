// 物件イラスト（タイプごとにコードで生成するSVG）と架空都市マップ
// 画風：ネイビーの空・白い建物・金色のアクセント。物件の seed で色・形・時間帯・窓の明かりにばらつきを出す。
import type { JSX } from 'preact';
import { REGIONS, type RegionId, type TypeId } from '../../../engine/estate';

function rnd(seed: number) {
  let a = seed >>> 0 || 1;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

type Mood = 'day' | 'dusk' | 'night';
const SKY: Record<Mood, [string, string]> = { day: ['#5a83bd', '#c7d8ec'], dusk: ['#1d2c52', '#d9a86a'], night: ['#070d1d', '#1d2f57'] };

/** 窓の格子 */
function windows(r: () => number, x: number, y: number, w: number, h: number, cols: number, rows: number, mood: Mood, opts: { gap?: number; lit?: number; color?: string } = {}) {
  const out: JSX.Element[] = [];
  const gap = opts.gap ?? 2;
  const cw = (w - gap * (cols + 1)) / cols, ch = (h - gap * (rows + 1)) / rows;
  const litP = opts.lit ?? (mood === 'night' ? 0.55 : mood === 'dusk' ? 0.35 : 0);
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const lit = r() < litP;
    const fill = lit ? (r() < 0.25 ? '#ffe6a8' : '#f4c96b') : mood === 'day' ? (opts.color ?? '#9fc0e3') : '#243a63';
    out.push(<rect x={x + gap + i * (cw + gap)} y={y + gap + j * (ch + gap)} width={Math.max(0.6, cw)} height={Math.max(0.6, ch)} fill={fill} opacity={lit ? 0.95 : mood === 'day' ? 0.85 : 0.9} />);
  }
  return out;
}

function tree(x: number, y: number, s: number, mood: Mood) {
  const c = mood === 'day' ? '#2f6b55' : '#1c3d3a';
  return <g><rect x={x - 1} y={y - 4 * s} width={2} height={4 * s} fill="#3a2f28" /><circle cx={x} cy={y - 7 * s} r={5 * s} fill={c} /><circle cx={x + 3 * s} cy={y - 9 * s} r={3.6 * s} fill={c} opacity="0.9" /></g>;
}

export function BuildingArt({ type, seed, label, class: klass }: { type: TypeId; seed: number; label?: string; class?: string }) {
  const r = rnd(seed * 2654435761);
  const mood: Mood = (['day', 'dusk', 'night', 'night', 'dusk', 'day'] as Mood[])[seed % 6];
  const [s0, s1] = SKY[mood];
  const id = `es${seed}`;
  const wall = mood === 'day' ? '#f2f4f8' : mood === 'dusk' ? '#d9dde6' : '#b9c2d3';
  const wall2 = mood === 'day' ? '#dfe4ec' : mood === 'dusk' ? '#bfc6d3' : '#8e99ad';
  const shade = mood === 'day' ? '#c6cedb' : '#6d7a91';
  const gold = '#d1a954';
  const accentHue = Math.floor(r() * 4);
  const accent = ['#d1a954', '#7aa6d8', '#c98a6a', '#8fb7a0'][accentHue];
  const els: JSX.Element[] = [];
  const G = 168; // 地面の高さ
  // 遠景のスカイライン
  const far: JSX.Element[] = [];
  let fx = -5;
  while (fx < 330) { const w = 14 + r() * 26, h = 25 + r() * 60; far.push(<rect x={fx} y={G - h} width={w} height={h} fill={mood === 'day' ? '#8fa9cc' : '#1b2a4b'} opacity={mood === 'day' ? 0.55 : 0.9} />); fx += w + 2; }

  const cx = 160;
  switch (type) {
    case 'oneroom': case 'mansion': {
      const floors = type === 'oneroom' ? 7 + Math.floor(r() * 4) : 6 + Math.floor(r() * 4);
      const w = 110 + r() * 30, fh = 11.5, h = floors * fh + 8, x = cx - w / 2, y = G - h;
      els.push(<rect x={x} y={y} width={w} height={h} fill={wall} />, <rect x={x + w - 14} y={y} width={14} height={h} fill={wall2} />);
      const cols = type === 'oneroom' ? 6 : 4;
      for (let f = 0; f < floors; f++) {
        const fy = y + 6 + f * fh;
        els.push(...windows(r, x + 4, fy, w - 22, fh - 3, cols, 1, mood, { gap: 3 }));
        els.push(<rect x={x + 2} y={fy + fh - 3} width={w - 18} height={1.6} fill={shade} />);
      }
      // 自分の区画（ゴールドの枠）
      const hf = 1 + Math.floor(r() * (floors - 2)), hc = Math.floor(r() * cols);
      const cw = (w - 22 - 3 * (cols + 1)) / cols;
      els.push(<rect x={x + 4 + 3 + hc * (cw + 3) - 1.5} y={y + 6 + hf * fh + 1.5} width={cw + 3} height={fh - 3} fill="none" stroke={gold} stroke-width="1.6" />);
      els.push(<rect x={x - 3} y={y - 4} width={w + 6} height={5} fill={shade} />, <rect x={cx - 9} y={G - 14} width={18} height={14} fill="#2a3a5c" />);
      break;
    }
    case 'house': {
      const w = 120, h = 58, x = cx - w / 2, y = G - h;
      const roof = ['#3b4a6b', '#5a3f3a', '#2f3d55', '#4a4a4a'][accentHue];
      els.push(<rect x={x} y={y} width={w} height={h} fill={wall} />);
      els.push(<path d={`M${x - 10} ${y + 2} L${cx} ${y - 38} L${x + w + 10} ${y + 2} Z`} fill={roof} />);
      els.push(<rect x={x + w - 34} y={y - 30} width={10} height={20} fill={roof} />);
      els.push(...windows(r, x + 10, y + 8, 40, 20, 2, 1, mood, { gap: 4 }), ...windows(r, x + 70, y + 8, 40, 20, 2, 1, mood, { gap: 4 }));
      els.push(...windows(r, x + 10, y + 34, 34, 18, 2, 1, mood, { gap: 4 }));
      els.push(<rect x={cx + 14} y={G - 26} width={16} height={26} fill="#5b4636" />, <circle cx={cx + 27} cy={G - 13} r={1.2} fill={gold} />);
      for (let i = 0; i < 16; i++) els.push(<rect x={x - 26 + i * 11.5} y={G - 9} width={2} height={9} fill={shade} />);
      els.push(<rect x={x - 26} y={G - 7} width={176} height={1.5} fill={shade} />, tree(x - 16, G, 1.6, mood), tree(x + w + 22, G, 1.9, mood));
      break;
    }
    case 'apartment': {
      const floors = 2 + Math.floor(r() * 2), w = 170, fh = 26, h = floors * fh + 6, x = cx - w / 2, y = G - h;
      els.push(<rect x={x} y={y} width={w} height={h} fill={wall} />);
      for (let f = 0; f < floors; f++) {
        const fy = y + 4 + f * fh;
        for (let u = 0; u < 5; u++) {
          const ux = x + 8 + u * 30;
          els.push(<rect x={ux} y={fy + 4} width={11} height={17} fill="#56627a" />);
          els.push(...windows(r, ux + 13, fy + 5, 13, 10, 1, 1, mood, { gap: 0 }));
        }
        els.push(<rect x={x} y={fy + fh - 4} width={w} height={3} fill={shade} />, <rect x={x} y={fy + fh - 9} width={w} height={1.2} fill={shade} />);
      }
      els.push(<path d={`M${x + w} ${G} L${x + w + 22} ${G} L${x + w + 22} ${y + 6} L${x + w} ${y + 6}`} fill="none" stroke={shade} stroke-width="2" />);
      for (let i = 0; i < floors * 4; i++) els.push(<line x1={x + w} y1={G - i * (h / (floors * 4))} x2={x + w + 22} y2={G - (i + 1) * (h / (floors * 4))} stroke={shade} stroke-width="1.4" />);
      els.push(<rect x={x - 4} y={y - 5} width={w + 8} height={6} fill={accent} opacity="0.9" />, tree(x - 14, G, 1.3, mood));
      break;
    }
    case 'luxury': {
      const w = 62, h = 140, x = cx - w / 2, y = G - h;
      els.push(<rect x={x} y={y} width={w} height={h} fill={mood === 'day' ? '#dfe6f0' : '#2a3b60'} />);
      els.push(...windows(r, x + 3, y + 10, w - 6, h - 14, 4, 14, mood, { gap: 2.2, color: '#b8d0ea' }));
      for (let i = 0; i < 14; i++) els.push(<rect x={x - 3} y={y + 12 + i * 9.4} width={w + 6} height={1.3} fill={gold} opacity="0.7" />);
      els.push(<path d={`M${x - 4} ${y} L${cx} ${y - 18} L${x + w + 4} ${y} Z`} fill={gold} />, <rect x={cx - 1} y={y - 30} width={2} height={14} fill={gold} />);
      els.push(<rect x={x - 30} y={G - 18} width={w + 60} height={18} fill={wall2} />, ...windows(r, x - 28, G - 16, w + 56, 12, 10, 1, mood, { lit: 0.8 }));
      els.push(tree(x - 40, G, 1.8, mood), tree(x + w + 40, G, 1.8, mood));
      break;
    }
    case 'office': {
      const floors = 7 + Math.floor(r() * 4), w = 92, fh = 11, h = floors * fh + 12, x = cx - w / 2, y = G - h;
      const glass = mood === 'day' ? '#7fa3cf' : '#20365e';
      els.push(<rect x={x} y={y} width={w} height={h} fill={glass} />);
      els.push(...windows(r, x + 2, y + 6, w - 4, h - 22, 8, floors, mood, { gap: 1.6, color: '#a9c6e6' }));
      for (let i = 0; i <= 8; i++) els.push(<rect x={x + i * (w / 8) - 0.6} y={y} width={1.2} height={h} fill={wall} opacity="0.75" />);
      els.push(<rect x={x - 2} y={y - 6} width={w + 4} height={7} fill={wall} />, <rect x={x} y={G - 14} width={w} height={14} fill={wall2} />, <rect x={cx - 12} y={G - 13} width={24} height={13} fill="#2a3a5c" />);
      els.push(<rect x={cx - 22} y={y - 14} width={44} height={8} fill="#0f1c33" />, <rect x={cx - 18} y={y - 12} width={36} height={4} fill={gold} opacity="0.9" />);
      break;
    }
    case 'commercial': {
      const floors = 3 + Math.floor(r() * 2), w = 170, fh = 22, h = floors * fh + 20, x = cx - w / 2, y = G - h;
      els.push(<rect x={x} y={y} width={w} height={h} fill={wall} />);
      for (let f = 1; f < floors; f++) els.push(...windows(r, x + 6, y + 4 + (f - 1) * fh, w - 12, fh - 4, 7, 1, mood, { gap: 3 }));
      const cols = ['#c94f4f', '#d1a954', '#3f7fbf', '#4f9f7f', '#9f5fbf'];
      for (let i = 0; i < 5; i++) {
        const sx = x + 4 + i * 33;
        els.push(<rect x={sx} y={G - 30} width={30} height={30} fill={mood === 'day' ? '#cfe0f2' : '#f4c96b'} opacity={mood === 'day' ? 0.9 : 0.85} />);
        els.push(<path d={`M${sx - 1} ${G - 30} L${sx + 31} ${G - 30} L${sx + 28} ${G - 37} L${sx + 2} ${G - 37} Z`} fill={cols[(i + accentHue) % 5]} />);
      }
      els.push(<rect x={x - 3} y={y - 6} width={w + 6} height={8} fill={accent} />, <rect x={cx - 30} y={y + h - fh * floors - 4} width={60} height={9} fill="#0f1c33" />);
      break;
    }
    case 'warehouse': {
      const w = 230, h = 62, x = cx - w / 2, y = G - h;
      els.push(<rect x={x} y={y} width={w} height={h} fill={wall} />, <rect x={x} y={y} width={w} height={10} fill={accent} opacity="0.85" />);
      for (let i = 0; i < 7; i++) {
        const dx = x + 8 + i * 32;
        els.push(<rect x={dx} y={G - 30} width={24} height={30} fill={shade} />);
        for (let k = 0; k < 6; k++) els.push(<rect x={dx} y={G - 30 + k * 5} width={24} height={0.8} fill={wall2} />);
      }
      els.push(...windows(r, x + 4, y + 13, w - 8, 10, 14, 1, mood, { gap: 4 }));
      const tx = x + 40 + r() * 100;
      els.push(<rect x={tx} y={G - 20} width={34} height={16} fill="#e9edf3" />, <rect x={tx + 34} y={G - 15} width={12} height={11} fill="#3f5f8f" />, <circle cx={tx + 8} cy={G - 3} r={3} fill="#222" />, <circle cx={tx + 38} cy={G - 3} r={3} fill="#222" />);
      break;
    }
    case 'hotel': {
      const floors = 12 + Math.floor(r() * 4), w = 82, fh = 8.6, h = floors * fh + 18, x = cx - w / 2, y = G - h;
      els.push(<rect x={x} y={y} width={w} height={h} fill={wall} />, <rect x={x + w - 10} y={y} width={10} height={h} fill={wall2} />);
      els.push(...windows(r, x + 3, y + 10, w - 14, h - 30, 7, floors, mood, { gap: 2, lit: mood === 'day' ? 0 : 0.7 }));
      els.push(<rect x={cx - 26} y={y - 12} width={52} height={10} fill="#0f1c33" />);
      els.push(<text x={cx} y={y - 4} text-anchor="middle" font-size="8" font-family="Cinzel, serif" fill={gold} letter-spacing="2">HOTEL</text>);
      els.push(<rect x={x - 22} y={G - 18} width={w + 44} height={18} fill={wall2} />, <path d={`M${cx - 20} ${G - 18} L${cx + 20} ${G - 18} L${cx + 16} ${G - 24} L${cx - 16} ${G - 24} Z`} fill={gold} />);
      els.push(tree(x - 30, G, 1.5, mood), tree(x + w + 30, G, 1.5, mood));
      break;
    }
    case 'mall': {
      const w = 260, h = 50, x = cx - w / 2, y = G - h;
      els.push(<rect x={x} y={y} width={w} height={h} fill={wall} />);
      els.push(<path d={`M${cx - 40} ${y} Q${cx} ${y - 46} ${cx + 40} ${y} Z`} fill={mood === 'day' ? '#9fc0e3' : '#f4c96b'} opacity="0.9" />);
      for (let i = -3; i <= 3; i++) els.push(<line x1={cx + i * 11} y1={y} x2={cx + i * 6} y2={y - 30 + Math.abs(i) * 4} stroke={wall} stroke-width="1.2" />);
      els.push(...windows(r, x + 6, y + 8, 80, 16, 6, 1, mood, { gap: 3 }), ...windows(r, x + w - 86, y + 8, 80, 16, 6, 1, mood, { gap: 3 }));
      for (let i = 0; i < 8; i++) els.push(<rect x={x + 10 + i * 31} y={G - 22} width={26} height={22} fill={mood === 'day' ? '#cfe0f2' : '#f4c96b'} opacity="0.8" />);
      for (let i = 0; i < 6; i++) els.push(<rect x={x + 20 + i * 44} y={y - 18} width={1.5} height={18} fill={shade} />, <rect x={x + 21.5 + i * 44} y={y - 18} width={9} height={11} fill={['#c94f4f', '#d1a954', '#3f7fbf'][i % 3]} />);
      break;
    }
    case 'dc': {
      const w = 200, h = 70, x = cx - w / 2, y = G - h;
      els.push(<rect x={x} y={y} width={w} height={h} fill={mood === 'day' ? '#c9d1dd' : '#46536b'} />);
      for (let i = 0; i < 10; i++) els.push(<rect x={x} y={y + 8 + i * 6} width={w} height={2.2} fill={mood === 'day' ? '#b1bccb' : '#3a4659'} />);
      for (let i = 0; i < 6; i++) {
        const ux = x + 12 + i * 31;
        els.push(<rect x={ux} y={y - 12} width={22} height={12} fill={shade} />, <circle cx={ux + 11} cy={y - 6} r={4} fill="none" stroke={wall2} stroke-width="1.2" />);
      }
      for (let i = 0; i < 14; i++) els.push(<circle cx={x + 8 + r() * (w - 16)} cy={y + 10 + r() * (h - 20)} r={1.1} fill={r() < 0.5 ? '#3ce0a0' : '#5ab0ff'} />);
      els.push(<rect x={cx - 14} y={G - 16} width={28} height={16} fill="#2a3a5c" />, <rect x={x + w - 34} y={y - 30} width={3} height={30} fill={shade} />, <circle cx={x + w - 32.5} cy={y - 31} r={2} fill="#f04a5d" />);
      break;
    }
    case 'tower': {
      const w = 70, h = 156, x = cx - w / 2, y = G - h;
      const glass = mood === 'day' ? '#6e93c4' : '#1d3158';
      els.push(<rect x={x - 22} y={G - 60} width={w + 44} height={60} fill={glass} opacity="0.85" />);
      els.push(<rect x={x} y={y} width={w} height={h} fill={glass} />, <rect x={x + 8} y={y - 14} width={w - 16} height={14} fill={glass} />);
      els.push(...windows(r, x + 2, y + 4, w - 4, h - 6, 7, 22, mood, { gap: 1.4, color: '#a9c6e6' }));
      els.push(...windows(r, x - 20, G - 56, w + 40, 50, 12, 6, mood, { gap: 1.6, color: '#a9c6e6' }));
      for (let i = 0; i <= 4; i++) els.push(<rect x={x + i * (w / 4) - 0.6} y={y} width={1.2} height={h} fill={wall} opacity="0.6" />);
      els.push(<rect x={cx - 1.2} y={y - 40} width={2.4} height={26} fill={wall} />, <circle cx={cx} cy={y - 41} r={2.2} fill="#f04a5d" />, <rect x={x - 2} y={y - 2} width={w + 4} height={3} fill={gold} />);
      break;
    }
  }
  return (
    <svg class={klass ?? 'es-art'} viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" role="img" aria-label={label ?? '物件のイラスト'}>
      <defs>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color={s0} /><stop offset="1" stop-color={s1} /></linearGradient>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1a2540" /><stop offset="1" stop-color="#0b1222" /></linearGradient>
      </defs>
      <rect width="320" height="200" fill={`url(#${id}s)`} />
      {mood === 'night' && Array.from({ length: 14 }, () => <circle cx={r() * 320} cy={r() * 80} r={r() * 0.8 + 0.3} fill="#fff" opacity={0.5 + r() * 0.4} />)}
      {mood !== 'day' && <circle cx={40 + (seed % 240)} cy={mood === 'night' ? 32 : 60} r={mood === 'night' ? 9 : 14} fill={mood === 'night' ? '#f3e6c4' : '#f2c07a'} opacity={mood === 'night' ? 0.85 : 0.6} />}
      {far}
      {els}
      <rect y={G} width="320" height={200 - G} fill={`url(#${id}g)`} />
      <rect y={G} width="320" height="2" fill={mood === 'day' ? '#9aa8bf' : '#2c3b5c'} />
      {Array.from({ length: 8 }, (_, i) => <rect x={i * 44 + 6} y={G + 15} width={22} height={2} fill="#d1a954" opacity="0.35" />)}
    </svg>
  );
}

/** 架空都市マップ（900×560） */
export function CityMap({ label, selected, onSelect, owned, colorOf }: {
  label: (id: RegionId) => string; selected?: RegionId | null; onSelect: (id: RegionId) => void;
  owned: Record<string, number>; colorOf: (id: RegionId) => string;
}) {
  return (
    <svg class="es-map" viewBox="0 0 900 560" role="img" aria-label="蒼都市の地図">
      <defs>
        <pattern id="esGrid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0 L0 0 0 24" fill="none" stroke="#1d2c4c" stroke-width="0.6" /></pattern>
        <linearGradient id="esSea" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0c1c38" /><stop offset="1" stop-color="#0a2547" /></linearGradient>
      </defs>
      <rect width="900" height="560" fill="url(#esSea)" />
      <rect width="900" height="560" fill="url(#esGrid)" />
      {/* 湾の波 */}
      {Array.from({ length: 9 }, (_, i) => <path d={`M${560 + i * 30} ${535 - (i % 3) * 8} q8 -6 16 0 t16 0`} fill="none" stroke="#2b4c7a" stroke-width="1.2" opacity="0.6" />)}
      {REGIONS.map((rg) => (
        <g class={`es-region${selected === rg.id ? ' on' : ''}`} onClick={() => onSelect(rg.id)} role="button" tabIndex={0} aria-label={`${rg.name}：${label(rg.id)}`}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(rg.id); } }}>
          <path d={rg.map.path} fill={colorOf(rg.id)} stroke={selected === rg.id ? '#f0d48f' : '#0b1426'} stroke-width={selected === rg.id ? 4 : 2.5} stroke-linejoin="round" />
          <text x={rg.map.lx} y={rg.map.ly - 6} text-anchor="middle" class="es-map-name">{rg.name}</text>
          <text x={rg.map.lx} y={rg.map.ly + 13} text-anchor="middle" class="es-map-val">{label(rg.id)}</text>
          {owned[rg.id] ? <g><circle cx={rg.map.lx + 44} cy={rg.map.ly - 22} r={11} fill="#d1a954" stroke="#0b1426" stroke-width="2" /><text x={rg.map.lx + 44} y={rg.map.ly - 18} text-anchor="middle" class="es-map-pin">{owned[rg.id]}</text></g> : null}
        </g>
      ))}
      {/* 川 */}
      <path d="M0 250 C120 240 150 205 245 200 S 380 285 430 345 S 520 420 640 480" fill="none" stroke="#2f6fb0" stroke-width="7" opacity="0.75" stroke-linecap="round" pointer-events="none" />
      {/* 鉄道 */}
      <path d="M120 60 L270 130 L400 200 L565 250 L690 230 L820 220" fill="none" stroke="#e8edf5" stroke-width="2.2" stroke-dasharray="10 6" opacity="0.55" pointer-events="none" />
      <path d="M140 210 L290 270 L430 345 L650 390 L800 420" fill="none" stroke="#e8edf5" stroke-width="2.2" stroke-dasharray="10 6" opacity="0.4" pointer-events="none" />
      <g pointer-events="none">
        <text x="870" y="40" text-anchor="end" class="es-map-title">AOTO CITY</text>
        <text x="870" y="60" text-anchor="end" class="es-map-sub">蒼都市 全12地域</text>
        <g transform="translate(850 92)"><circle r="16" fill="none" stroke="#d1a954" stroke-width="1.2" /><path d="M0 -14 L4 0 L0 14 L-4 0 Z" fill="#d1a954" /><text y="-20" text-anchor="middle" class="es-map-sub">N</text></g>
        <text x="760" y="545" class="es-map-sub">蒼都湾</text>
      </g>
    </svg>
  );
}
