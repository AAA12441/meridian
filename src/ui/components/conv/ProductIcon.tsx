import { CAT_MAP, PRODUCTS, type CategoryId } from '../../../engine/conv/data';

// 10x10 のドット絵パターン。a=商品色 d=濃い商品色 l=明るい商品色 w=白 k=黒 y=黄 r=赤 g=緑 n=茶 s=銀
const PAT: Record<CategoryId, string[]> = {
  onigiri: ['....ww....', '...wwww...', '..wwwwww..', '..wwaaww..', '.wwwaawww.', '.wwwwwwww.', 'wwkkkkkkww', 'wkkkkkkkkw', 'wkkkkkkkkw', '.kkkkkkkk.'],
  bento: ['..........', 'ssssssssss', 'sddddddddd', 'sdwwwwaaad', 'sdwwwwaaad', 'sdwwwwgyyd', 'sdwwwwgyyd', 'sddddddddd', 'ssssssssss', '..........'],
  bread: ['..........', '...nnnn...', '.nnyyyynn.', 'nyyyyyyyyn', 'nyyayyayyn', 'nyyyyyyyyn', 'nnyyyyyynn', '.nnnnnnnn.', '..........', '..........'],
  sandwich: ['.........w', '........ww', '.......www', '......wgww', '.....wyyww', '....wgaaww', '...wwwwwww', '..wwwwwwww', '.wwwwwwwww', 'wwwwwwwwww'],
  noodle: ['.dddddddd.', 'dwwwwwwwwd', '.aaaaaaaa.', '.awwwwwwa.', '.awrrrrwa.', '.awwwwwwa.', '..aaaaaa..', '..aaaaaa..', '...aaaa...', '..........'],
  snack: ['..dddddd..', '.daaaaaad.', '.dawwwwad.', '.dayyyyad.', '.dayyyyad.', '.dayyyyad.', '.dawwwwad.', '.daaaaaad.', '.daaaaaad.', '..dddddd..'],
  ice: ['...llll...', '..llaall..', '..laaaal..', '..laaaal..', '..laaaal..', '..llaall..', '...llll...', '....nn....', '....nn....', '....nn....'],
  coffee: ['..........', '.wwwwwww..', '.wnnnnnw..', '.waaaaawww', '.waaaaaw.w', '.waaaaawww', '.waaaaaw..', '..wwwww...', '.sssssss..', '..........'],
  drink: ['....ss....', '....ss....', '...llll...', '..llllll..', '..aaaaaa..', '..awwwwa..', '..awaawa..', '..awwwwa..', '..aaaaaa..', '..llllll..'],
  hotsnack: ['..........', '....yyy...', '...yyyyy..', '..yyyyyyy.', '..ynnyyny.', '..yyyyyyy.', '...yyyyy..', '...wwwww..', '..wwaaaww.', '..wwwwwww.'],
  sweets: ['..........', '...rr.....', '..wwwww...', '.wllllllw.', '.waaaaaaw.', '.wllllllw.', '.waaaaaaw.', '.wwwwwwww.', '..........', '..........'],
  frozen: ['ssssssssss', 'slllllllls', 'slaaaaaals', 'slawwwwals', 'slawddwals', 'slawwwwals', 'slaaaaaals', 'slllllllls', 'ssssssssss', '..........'],
  daily: ['..........', '..aaaaaa..', '.aaaaaaaa.', '.awwwwwwa.', '.awddddwa.', '.awwwwwwa.', '.aaaaaaaa.', '.aaaaaaaa.', '..aaaaaa..', '..........'],
  hygiene: ['....ww....', '....ww....', '...aaaa...', '..aaaaaa..', '..awwwwa..', '..awggwa..', '..awggwa..', '..awwwwa..', '..aaaaaa..', '...aaaa...'],
  magazine: ['aaaaaaaa..', 'awwwwwwa..', 'awkkkkwa..', 'awwwwwwa..', 'awrrrrwa..', 'awrrrrwa..', 'awwwwwwa..', 'awkkkkwa..', 'aaaaaaaa..', '..........'],
  umbrella: ['...aaaa...', '.aaaaaaaa.', 'aallaallaa', 'aaaaaaaaaa', '....n.....', '....n.....', '....n.....', '....n.....', '..n.n.....', '...n......'],
  seasonal: ['....g.....', '...ggg....', '..rrrrr...', '.rraaarr..', '.raaaaar..', '.raaaaar..', '.rraaarr..', '..rrrrr...', '..........', '..........'],
  premium: ['..yyyyyy..', '.y......y.', 'yaaaaaaaay', 'yawwwwwway', 'yawddddway', 'yawddddway', 'yawwwwwway', 'yaaaaaaaay', '.y......y.', '..yyyyyy..'],
};

const FIXED: Record<string, string> = { w: '#f4f1e8', k: '#1b1f27', y: '#f2c14e', r: '#d6455d', g: '#3fae6a', n: '#8a5a33', s: '#9aa6b5' };

export function ProductIcon({ pi, size = 28 }: { pi: number; size?: number }) {
  const p = PRODUCTS[pi];
  const pat = PAT[p.cat];
  const h = p.hue;
  const col: Record<string, string> = { ...FIXED, a: `hsl(${h} 62% 52%)`, d: `hsl(${h} 55% 32%)`, l: `hsl(${h} 70% 75%)` };
  const rects = [];
  for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) {
    const ch = pat[y][x];
    if (ch === '.') continue;
    rects.push(<rect x={x} y={y} width="1.02" height="1.02" fill={col[ch]} />);
  }
  return (
    <svg class="picon" width={size} height={size} viewBox="-1 -1 12 12" shape-rendering="crispEdges" aria-label={`${CAT_MAP[p.cat].name}：${p.name}`} role="img">
      <rect x="-1" y="-1" width="12" height="12" rx="1.5" fill="#1d2433" />
      {rects}
    </svg>
  );
}
