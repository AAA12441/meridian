// 人物の小さなドット絵の顔（v33・人生モード）。種（数値）から決まった顔を作るオリジナルの図柄で、外部の素材は使わない
// 12×12マスを SVG で描く（36px前後で表示。拡大してもにじまない）

const SKIN = ['#f3d2b3', '#e8b88f', '#d39a6a', '#a86f45', '#f6dcc4'];
const HAIR = ['#2b2420', '#4a3426', '#7a5230', '#b9b2a6', '#1f2a44', '#6b2f2a', '#d7c28c'];
const SHIRT = ['#4f7cac', '#5f9e7d', '#b56576', '#c08a3e', '#6d6aa8', '#3f8a8c'];

function rnd(seed: number) {
  let h = (seed >>> 0) || 1;
  return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 1000) / 1000; };
}

export function PixelFace({ seed, size = 36, age, label }: { seed: number; size?: number; age?: 'young' | 'mid' | 'old'; label?: string }) {
  const r = rnd(seed);
  const skin = SKIN[Math.floor(r() * SKIN.length)];
  let hair = HAIR[Math.floor(r() * HAIR.length)];
  if (age === 'old') hair = r() < 0.6 ? '#c9c6c0' : '#e6e3de';
  const shirt = SHIRT[Math.floor(r() * SHIRT.length)];
  const style = Math.floor(r() * 4); // 0 短髪 1 長髪 2 前髪 3 まとめ髪
  const glasses = r() < 0.2;
  const px: [number, number, string][] = [];
  const P = (x: number, y: number, c: string) => px.push([x, y, c]);
  // 顔の輪郭（x 3〜8, y 3〜8）
  for (let y = 3; y <= 8; y++) for (let x = 3; x <= 8; x++) if (!((y === 8) && (x === 3 || x === 8))) P(x, y, skin);
  // 首と服
  P(5, 9, skin); P(6, 9, skin);
  for (let x = 2; x <= 9; x++) { P(x, 10, shirt); P(x, 11, shirt); }
  // 髪
  for (let x = 3; x <= 8; x++) P(x, 2, hair);
  for (let x = 4; x <= 7; x++) P(x, 1, hair);
  if (style === 0) { P(3, 3, hair); P(8, 3, hair); }
  if (style === 1) for (let y = 3; y <= 8; y++) { P(2, y, hair); P(9, y, hair); }
  if (style === 2) for (let x = 3; x <= 7; x++) P(x, 3, hair);
  if (style === 3) { P(3, 3, hair); P(8, 3, hair); P(9, 2, hair); P(10, 3, hair); }
  // 目と口
  const eye = '#2a2a2a';
  P(4, 5, eye); P(7, 5, eye);
  if (glasses) { P(3, 5, '#555'); P(5, 5, '#555'); P(6, 5, '#555'); P(8, 5, '#555'); }
  P(5, 7, '#b0605a'); P(6, 7, '#b0605a');
  if (age === 'old') { P(4, 6, '#d6b08c'); P(7, 6, '#d6b08c'); }
  return (
    <svg class="pxface" width={size} height={size} viewBox="0 0 12 12" shape-rendering="crispEdges" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : 'true'}>
      <rect x="0" y="0" width="12" height="12" rx="2" fill="var(--panel-2)" />
      {px.map(([x, y, c]) => <rect x={x} y={y} width="1" height="1" fill={c} />)}
    </svg>
  );
}
