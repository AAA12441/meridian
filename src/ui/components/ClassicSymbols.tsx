// v22：クラシックスロットのシンボル（ゲーム独自の図形。SVG）
import type { CSym } from '../../casino/classic';
import { CSYM_NAME } from '../../casino/classic';
import { art as artUrl, artRev, markArtFailed } from '../casinoArt';
import { cls } from '../format';

const G = () => (
  <defs>
    <linearGradient id="cs-gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff1b8" /><stop offset=".45" stop-color="#e3bf5a" /><stop offset="1" stop-color="#8a6420" /></linearGradient>
    <linearGradient id="cs-red" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff6a6a" /><stop offset=".55" stop-color="#d21f2e" /><stop offset="1" stop-color="#7a0b14" /></linearGradient>
    <radialGradient id="cs-shine" cx=".35" cy=".3" r=".7"><stop offset="0" stop-color="#fff" stop-opacity=".55" /><stop offset=".4" stop-color="#fff" stop-opacity="0" /></radialGradient>
  </defs>
);

function Bar({ n }: { n: 1 | 2 | 3 }) {
  const h = 18, gap = 4, total = n * h + (n - 1) * gap, y0 = 50 - total / 2;
  return (
    <g>
      {Array.from({ length: n }, (_, i) => (
        <g>
          <rect x="14" y={y0 + i * (h + gap)} width="72" height={h} rx="3" fill="#15161a" stroke="url(#cs-gold)" stroke-width="2.2" />
          <text x="50" y={y0 + i * (h + gap) + h * 0.74} text-anchor="middle" font-family="Cinzel, serif" font-weight="700" font-size="13" fill="url(#cs-gold)" letter-spacing="2">BAR</text>
        </g>
      ))}
    </g>
  );
}

function art(s: CSym) {
  switch (s) {
    // v43.1：空白（ハズレの止まり位置）。白いリールの上で何もないと読み込みの失敗と見分けがつかないので、
    // 細い線と小さなひし形の「空白の印」をはっきり描く（意図的な空白）
    case 'X': return (
      <g class="cs-blank-mark">
        <path d="M14 50 H40 M60 50 H86" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />
        <path d="M50 42 L58 50 L50 58 L42 50 Z" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" />
      </g>
    );
    case 'CH': return (
      <g>
        <path d="M50 14 C46 30 36 40 30 56 M50 14 C56 30 64 42 68 54" stroke="#3f7a2a" stroke-width="3.2" fill="none" stroke-linecap="round" />
        <path d="M50 15 C60 8 74 12 78 20 C68 24 58 22 50 15Z" fill="#4f9a34" />
        <circle cx="31" cy="66" r="17" fill="url(#cs-red)" /><circle cx="31" cy="66" r="17" fill="url(#cs-shine)" />
        <circle cx="68" cy="64" r="17" fill="url(#cs-red)" /><circle cx="68" cy="64" r="17" fill="url(#cs-shine)" />
      </g>
    );
    case 'LE': return (<g><ellipse cx="50" cy="52" rx="34" ry="25" fill="#f2d33c" stroke="#b08d12" stroke-width="2" /><path d="M14 52 l-5 -2 l5 -3 M86 52 l5 -2 l-5 -3" stroke="#b08d12" stroke-width="2.5" fill="none" /><ellipse cx="50" cy="52" rx="34" ry="25" fill="url(#cs-shine)" /></g>);
    case 'OR': return (<g><circle cx="50" cy="54" r="31" fill="#f08a1f" stroke="#a5520b" stroke-width="2" />{[0, 1, 2, 3, 4, 5].map((i) => <circle cx={50 + Math.cos(i) * 18} cy={56 + Math.sin(i * 1.7) * 14} r="1.6" fill="#c86a12" />)}<path d="M50 23 q8 -10 18 -6 q-8 8 -18 6z" fill="#4f9a34" /><circle cx="50" cy="54" r="31" fill="url(#cs-shine)" /></g>);
    case 'PL': return (<g><ellipse cx="50" cy="55" rx="28" ry="32" fill="#7b3fb5" stroke="#43196e" stroke-width="2" /><path d="M50 24 q2 30 0 62" stroke="#5a2590" stroke-width="2" fill="none" /><path d="M52 23 q10 -10 20 -4 q-10 6 -20 4z" fill="#4f9a34" /><ellipse cx="50" cy="55" rx="28" ry="32" fill="url(#cs-shine)" /></g>);
    case 'GR': return (<g>{[[38, 36], [52, 36], [66, 36], [45, 49], [59, 49], [38, 62], [52, 62], [66, 62], [45, 75], [59, 75], [52, 87]].map(([x, y]) => <g><circle cx={x} cy={y} r="8.6" fill="#5b2b8a" stroke="#2e0f4d" stroke-width="1.2" /><circle cx={x - 2.5} cy={y - 2.5} r="2.4" fill="#fff" fill-opacity=".35" /></g>)}<path d="M52 27 l2 -12 M54 18 q12 -6 18 4 q-10 4 -18 -4z" stroke="#4f7a2a" stroke-width="2.5" fill="#4f9a34" /></g>);
    case 'ML': return (<g><path d="M12 40 A38 38 0 0 0 88 40 Z" fill="#2f8f3a" /><path d="M17 40 A33 33 0 0 0 83 40 Z" fill="#f4f0d8" /><path d="M21 40 A29 29 0 0 0 79 40 Z" fill="#e8384a" />{[[34, 50], [50, 56], [66, 50], [42, 62], [58, 62]].map(([x, y]) => <ellipse cx={x} cy={y} rx="2" ry="3.2" fill="#1a1a1a" />)}</g>);
    case 'BE': return (<g><path d="M50 16 C30 18 28 40 26 58 L20 70 H80 L74 58 C72 40 70 18 50 16Z" fill="url(#cs-gold)" stroke="#7a5a18" stroke-width="2" /><circle cx="50" cy="76" r="7" fill="url(#cs-gold)" stroke="#7a5a18" stroke-width="1.5" /><rect x="46" y="10" width="8" height="8" rx="2" fill="#7a5a18" /><path d="M38 28 q-6 14 -6 30" stroke="#fff" stroke-opacity=".5" stroke-width="3" fill="none" /></g>);
    case 'B1': return <Bar n={1} />;
    case 'B2': return <Bar n={2} />;
    case 'B3': return <Bar n={3} />;
    case 'S7': return (<g><path d="M22 18 H80 L74 30 C60 48 52 64 50 86 H32 C34 64 44 46 58 32 H28 Z" fill="url(#cs-red)" stroke="url(#cs-gold)" stroke-width="4" stroke-linejoin="round" /><path d="M28 22 H72" stroke="#fff" stroke-opacity=".4" stroke-width="2" /></g>);
    case 'GB': return (<g><path d="M18 70 L28 40 H72 L82 70 Z" fill="url(#cs-gold)" stroke="#6e5014" stroke-width="2" /><path d="M28 40 L34 30 H66 L72 40 Z" fill="#fff0b8" stroke="#6e5014" stroke-width="2" /><text x="50" y="62" text-anchor="middle" font-family="Cinzel, serif" font-weight="700" font-size="12" fill="#6e5014">999.9</text></g>);
    case 'CR': return (<g><path d="M16 72 L20 32 L36 50 L50 24 L64 50 L80 32 L84 72 Z" fill="url(#cs-gold)" stroke="#6e5014" stroke-width="2" stroke-linejoin="round" /><rect x="16" y="70" width="68" height="10" rx="2" fill="url(#cs-gold)" stroke="#6e5014" stroke-width="2" />{[[20, 30], [50, 22], [80, 30]].map(([x, y]) => <circle cx={x} cy={y} r="4.5" fill="#d21f2e" stroke="#6e5014" />)}<circle cx="50" cy="60" r="5" fill="#2a7fd6" /></g>);
    case 'DI': return (<g><path d="M50 86 L12 40 L28 20 H72 L88 40 Z" fill="#8fe3ff" stroke="#1f6f99" stroke-width="2" stroke-linejoin="round" /><path d="M12 40 H88 M28 20 L40 40 L50 86 L60 40 L72 20 M40 40 L50 20 L60 40" stroke="#1f6f99" stroke-width="1.5" fill="none" /><path d="M30 24 L36 36" stroke="#fff" stroke-width="3" stroke-linecap="round" /></g>);
    case 'W': return (<g><circle cx="50" cy="50" r="38" fill="url(#cs-gold)" stroke="#6e5014" stroke-width="2.5" /><circle cx="50" cy="50" r="30" fill="none" stroke="#6e5014" stroke-opacity=".6" stroke-dasharray="3 3" /><text x="50" y="52" text-anchor="middle" font-family="Cinzel, serif" font-weight="700" font-size="17" fill="#4a330a">WILD</text><text x="50" y="68" text-anchor="middle" font-family="Cinzel, serif" font-weight="700" font-size="11" fill="#4a330a">×2</text></g>);
  }
}

export function ClassicSymbol({ s }: { s: CSym }) {
  artRev.value; // 読み込みに失敗した絵柄は従来の図で描き直す
  const img = s === 'X' ? undefined : artUrl(`cl_${s}`);
  if (img) {
    // v26.6：クラシックの絵柄（画像）。v43.1：ワイルドの絵に WILD の文字が入ったので重ねない。
    // 読み込みに失敗したら空白のマスにせず、下の図（SVG）に切り替える
    return (
      <span class={cls('symbol', 'csym', 'symbol-img')} role="img" aria-label={CSYM_NAME[s]} data-art={`cl_${s}`}>
        <img src={img} alt="" draggable={false} decoding="sync" onError={() => markArtFailed(`cl_${s}`)} />
      </span>
    );
  }
  return (
    <svg class={cls('symbol', 'csym', s === 'X' && 'csym-blank')} viewBox="0 0 100 100" role="img" aria-label={CSYM_NAME[s]} data-sym={s}>
      <G />
      {art(s)}
    </svg>
  );
}
