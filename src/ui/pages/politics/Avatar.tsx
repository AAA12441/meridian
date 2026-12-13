// 政治家の似顔絵（v30.1）：人物 id から決まる軽い SVG（外部の画像・API を使わない）
// ・架空の人物だけ顔の部品を組み合わせる。実在の人物・資料のない役職は人影だけ（本人に似せた絵を作らない）
// ・肌・髪の色は絵の素材として固定の色を使う（枠と背景は CSS 変数）。年齢とともに白髪を増やす
import { useMemo } from 'preact/hooks';
import type { Person } from '../../../engine/politics/people/types';

const SKIN = ['#f3d6c2', '#eac3a3', '#dcae86', '#c99470', '#a8754f', '#8a5a3b', '#6b4430', '#f5dcc8'];
const HAIR = ['#2a211c', '#3b2c23', '#5a4030', '#7a5a3a', '#a07850', '#c9a66b', '#1c1c1c', '#4a3a32'];
const SUIT = ['#2f3e55', '#3a3a42', '#25324a', '#4a3d36', '#36464a', '#5a4a5e', '#2e4a3e', '#4b4f58'];
const h = (s: string, k: number) => { let x = 2166136261 ^ k; for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619); x ^= x >>> 13; x = Math.imul(x, 0x5bd1e995); return ((x ^ (x >>> 15)) >>> 0) / 4294967296; };
const pick = <T,>(xs: T[], v: number) => xs[Math.floor(v * xs.length) % xs.length];
const gray = (c: string, k: number) => {
  const n = parseInt(c.slice(1), 16);
  const m = (x: number) => Math.round(x + (205 - x) * k);
  return `rgb(${m((n >> 16) & 255)},${m((n >> 8) & 255)},${m(n & 255)})`;
};

export function Avatar({ p, age, size = 48 }: { p: Person | null | undefined; age?: number | null; size?: number }) {
  const svg = useMemo(() => {
    if (!p || p.s !== 'g') {
      // 人影（実在の人物・資料なし）
      return (
        <>
          <circle cx="32" cy="25" r="11" fill="var(--line-2)" />
          <path d="M12 60c2-13 10-19 20-19s18 6 20 19z" fill="var(--line-2)" />
        </>
      );
    }
    const k = `${p.c}${p.i}`;
    const f = p.x === 'f';
    const skin = pick(SKIN, h(k, 1));
    const g = Math.max(0, Math.min(0.85, ((age ?? 55) - 45) / 30));
    const hair = gray(pick(HAIR, h(k, 2)), g);
    const suit = pick(SUIT, h(k, 3));
    const fw = 11 + h(k, 4) * 3; // 顔の幅
    const fh = 13 + h(k, 5) * 2;
    const style = Math.floor(h(k, 6) * 4);
    const glasses = h(k, 7) < 0.3;
    const bald = !f && (age ?? 50) > 55 && h(k, 8) < 0.35;
    const brow = 0.6 + h(k, 9) * 0.6;
    const smile = h(k, 10) < 0.5;
    const tie = pick(['#8a2b2b', '#2b4a8a', '#6a6a2b', '#5a2b6a', '#2b6a5a'], h(k, 11));
    return (
      <>
        {/* 長い髪（後ろ） */}
        {f && style !== 0 && <path d={`M${32 - fw - 2} 26q0-18 ${fw + 2}-18q${fw + 2} 0 ${fw + 2} 18v${style === 3 ? 22 : 14}h-${2 * fw + 4}z`} fill={hair} />}
        {/* 体・服 */}
        <path d="M10 64c1-14 10-20 22-20s21 6 22 20z" fill={suit} />
        {!f ? <path d="M29 45l3 12 3-12z" fill={tie} /> : <path d="M26 45l6 6 6-6z" fill="var(--panel)" />}
        <path d="M28 41h8v5l-4 3-4-3z" fill={skin} />
        {/* 顔 */}
        <ellipse cx="32" cy="27" rx={fw} ry={fh} fill={skin} />
        {/* 髪（前） */}
        {!bald && (f
          ? <path d={`M${32 - fw} 25q2-14 ${fw}-14q${fw - 2} 0 ${fw} 14q-${fw * 0.8}-7-${fw * 2}-2z`} fill={hair} />
          : style === 0 ? <path d={`M${32 - fw} 24q1-12 ${fw}-12q${fw} 0 ${fw} 12q-4-6-${fw}-6q-${fw - 4} 0-${fw} 6z`} fill={hair} />
          : style === 1 ? <path d={`M${32 - fw} 23q0-11 ${fw}-11q${fw} 0 ${fw} 11l-2-4q-${fw - 2} 3-${2 * fw - 4} 0z`} fill={hair} />
          : <path d={`M${32 - fw} 25q-1-13 ${fw + 2}-13q${fw - 2} 1 ${fw - 2} 13q-3-8-${fw * 1.2}-7z`} fill={hair} />)}
        {bald && <path d={`M${32 - fw} 27q0-4 2-6M${32 + fw} 27q0-4-2-6`} stroke={hair} stroke-width="3" fill="none" />}
        {/* 目・眉・口 */}
        <circle cx="27.5" cy="28" r="1.3" fill="#2a2420" />
        <circle cx="36.5" cy="28" r="1.3" fill="#2a2420" />
        <path d={`M25 ${25 - brow}h5M34 ${25 - brow}h5`} stroke={gray(pick(HAIR, h(k, 2)), g * 0.8)} stroke-width="1.2" stroke-linecap="round" />
        {glasses && <g stroke="#3a3a3a" stroke-width="0.9" fill="none"><circle cx="27.5" cy="28" r="3.2" /><circle cx="36.5" cy="28" r="3.2" /><path d="M30.7 28h2.6" /></g>}
        <path d={smile ? 'M29 34q3 2.4 6 0' : 'M29.5 34.5h5'} stroke="#7a4a3a" stroke-width="1.1" fill="none" stroke-linecap="round" />
        {(age ?? 50) > 62 && <path d="M25 31.5q1 .8 2 0M37 31.5q1 .8 2 0" stroke="#000" stroke-opacity=".15" stroke-width=".8" fill="none" />}
      </>
    );
  }, [p?.i, p?.s, Math.floor((age ?? 0) / 5)]);
  return (
    <svg class="pl-av" width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={p?.s === 'g' ? '似顔絵（ゲーム内で作った絵）' : '人影（実在の人物の写真は使いません）'}>
      <rect x="0" y="0" width="64" height="64" rx="12" fill="var(--panel-2)" />
      <clipPath id="pl-av-clip"><rect x="0" y="0" width="64" height="64" rx="12" /></clipPath>
      <g clip-path="url(#pl-av-clip)">{svg}</g>
    </svg>
  );
}
