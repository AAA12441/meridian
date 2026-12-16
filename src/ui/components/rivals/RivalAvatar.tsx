// ライバルの似顔絵（v31）：人物ごとの部品（r.av）から描く軽い SVG。外部の画像・生成AIは使わない。
// 肌・髪・服の色は絵の素材として固定の色（枠と背景は CSS 変数）。年齢とともに白髪を増やす。破産・引退は彩度を落とす
import { useMemo } from 'preact/hooks';
import type { Rival } from '../../../engine/rivals/types';

const SKIN = ['#f3d6c2', '#eac3a3', '#dcae86', '#c99470', '#a8754f', '#8a5a3b', '#6b4430', '#f5dcc8'];
const HAIR = ['#2a211c', '#3b2c23', '#5a4030', '#7a5a3a', '#a07850', '#c9a66b', '#1c1c1c', '#7a3b2e'];
const CLOTH = ['#2f3e55', '#3a3a42', '#7a2f3a', '#2e5a4a', '#5a4a7e', '#8a6a2f', '#2b4a7a', '#4b4f58'];
const ACC = ['', '#c9a227', '#3a6ea5', '#a23a5a'];
const gray = (c: string, k: number) => {
  const n = parseInt(c.slice(1), 16);
  const m = (x: number) => Math.round(x + (205 - x) * k);
  return `rgb(${m((n >> 16) & 255)},${m((n >> 8) & 255)},${m(n & 255)})`;
};

export function RivalAvatar({ r, size = 44, me }: { r?: Pick<Rival, 'id' | 'av' | 'age' | 'st'> | null; size?: number; me?: boolean }) {
  const body = useMemo(() => {
    if (me || !r) {
      return (<>
        <circle cx="32" cy="25" r="11" fill="var(--accent)" opacity=".85" />
        <path d="M12 62c2-13 10-19 20-19s18 6 20 19z" fill="var(--accent)" opacity=".85" />
      </>);
    }
    const a = r.av, f = a.f === 1;
    const g = Math.max(0, Math.min(0.85, (r.age - 45) / 30));
    const skin = SKIN[a.sk % 8], hair = gray(HAIR[a.hc % 8], g), cloth = CLOTH[a.cl % 8];
    const fw = 10.5 + (a.hs % 3) * 0.8 + (a.ey % 2) * 0.6, fh = 12.5 + (a.cl % 3) * 0.5;
    const bald = !f && r.age > 55 && a.hs === 4;
    const eyes = a.ey === 0 ? <><circle cx="27.5" cy="28" r="1.3" fill="#2a2420" /><circle cx="36.5" cy="28" r="1.3" fill="#2a2420" /></>
      : a.ey === 1 ? <path d="M26 28h3M35 28h3" stroke="#2a2420" stroke-width="1.4" stroke-linecap="round" />
      : <><ellipse cx="27.5" cy="28" rx="1.5" ry="1.9" fill="#2a2420" /><ellipse cx="36.5" cy="28" rx="1.5" ry="1.9" fill="#2a2420" /></>;
    return (<>
      {f && a.hs !== 0 && <path d={`M${32 - fw - 2} 26q0-18 ${fw + 2}-18q${fw + 2} 0 ${fw + 2} 18v${a.hs >= 3 ? 24 : 14}h-${2 * fw + 4}z`} fill={hair} />}
      <path d="M9 64c1-14 10-20 23-20s22 6 23 20z" fill={cloth} />
      {a.ac === 3 ? <path d="M20 47q12 7 24 0l-2 5q-10 5-20 0z" fill={ACC[3]} /> : !f ? <path d="M29 45l3 12 3-12z" fill="#e8e4dc" opacity=".9" /> : <path d="M26 45l6 6 6-6z" fill="#e8e4dc" opacity=".85" />}
      <path d="M28 41h8v5l-4 3-4-3z" fill={skin} />
      <ellipse cx="32" cy="27" rx={fw} ry={fh} fill={skin} />
      {!bald && (f
        ? <path d={`M${32 - fw} 25q2-14 ${fw}-14q${fw - 2} 0 ${fw} 14q-${fw * 0.8}-${5 + a.hs}-${fw * 2}-2z`} fill={hair} />
        : a.hs === 0 ? <path d={`M${32 - fw} 24q1-12 ${fw}-12q${fw} 0 ${fw} 12q-4-6-${fw}-6q-${fw - 4} 0-${fw} 6z`} fill={hair} />
        : a.hs === 1 ? <path d={`M${32 - fw} 23q0-11 ${fw}-11q${fw} 0 ${fw} 11l-2-4q-${fw - 2} 3-${2 * fw - 4} 0z`} fill={hair} />
        : a.hs === 2 ? <path d={`M${32 - fw} 25q-1-13 ${fw + 2}-13q${fw - 2} 1 ${fw - 2} 13q-3-8-${fw * 1.2}-7z`} fill={hair} />
        : <path d={`M${32 - fw - 1} 24q0-14 ${fw + 1}-14q${fw + 1} 0 ${fw + 1} 14l-3-6-3 3-3-4-3 3-3-4-3 3z`} fill={hair} />)}
      {bald && <path d={`M${32 - fw} 27q0-4 2-6M${32 + fw} 27q0-4-2-6`} stroke={hair} stroke-width="3" fill="none" />}
      {eyes}
      <path d="M25 24.5h5M34 24.5h5" stroke={gray(HAIR[a.hc % 8], g * 0.8)} stroke-width="1.2" stroke-linecap="round" />
      {a.gl > 0 && <g stroke={a.gl === 2 ? '#8a6a2f' : '#3a3a3a'} stroke-width="0.9" fill="none">{a.gl === 2 ? <><rect x="24" y="25.5" width="7" height="5" rx="1" /><rect x="33" y="25.5" width="7" height="5" rx="1" /></> : <><circle cx="27.5" cy="28" r="3.2" /><circle cx="36.5" cy="28" r="3.2" /></>}<path d="M30.7 28h2.6" /></g>}
      {a.bd === 1 && <path d={`M${32 - fw + 2} 31q${fw - 2} 12 ${2 * fw - 4} 0q-${fw - 2} 5-${2 * fw - 4} 0z`} fill={hair} />}
      {a.bd === 2 && <path d="M28 33.2q4-1.6 8 0" stroke={hair} stroke-width="2" fill="none" stroke-linecap="round" />}
      <path d={a.ey === 1 ? 'M29.5 35h5' : 'M29 34.5q3 2.4 6 0'} stroke="#7a4a3a" stroke-width="1.1" fill="none" stroke-linecap="round" />
      {a.ac === 1 && <circle cx={32 - fw + 0.5} cy="31" r="1.1" fill={ACC[1]} />}
      {a.ac === 2 && !f && <path d={`M${32 - fw - 3} 17h${2 * fw + 6}l-3-6h-${2 * fw}z`} fill={ACC[2]} />}
      {r.age > 62 && <path d="M25 31.5q1 .8 2 0M37 31.5q1 .8 2 0" stroke="#000" stroke-opacity=".15" stroke-width=".8" fill="none" />}
    </>);
  }, [r?.id, me, r ? Math.floor(r.age / 5) : 0]);
  const dim = r && (r.st === 'bankrupt' || r.st === 'retired');
  const id = `rv-av-${me ? 'me' : r?.id ?? 'x'}`;
  return (
    <svg class="rv-av" width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={me ? 'あなた' : '似顔絵（ゲーム内で作った絵）'} style={dim ? { filter: 'grayscale(0.8)', opacity: 0.75 } : undefined}>
      <rect x="0" y="0" width="64" height="64" rx="14" fill="var(--panel-2)" />
      <clipPath id={id}><rect x="0" y="0" width="64" height="64" rx="14" /></clipPath>
      <g clip-path={`url(#${id})`}>{body}</g>
    </svg>
  );
}
