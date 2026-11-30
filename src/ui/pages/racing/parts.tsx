// 競馬UIの共通部品
import type { ComponentChildren } from 'preact';
import { signal } from '@preact/signals';
import { game, hrefOf, settings } from '../../store';
import { cls } from '../../format';
import { CLASS_INFO, COURSES, FRAME_BG, FRAME_FG, GOING_NAME, STAT_NAME, SURF_NAME, WEATHER_NAME, postClock, type Cls } from '../../../engine/racing/data';
import type { BuyItem, Race } from '../../../engine/racing';
import { gameDate } from '../../../engine/calendar';

export const rs = () => game.racing;

/** 複数レースの馬券をまとめて買うカート（ページ移動しても保持。購入時まで資金は動かない） */
export interface CartItem extends BuyItem { lbl: string; n: number }
export const cart = signal<CartItem[]>([]);

export function Frame({ f, no, size = 'md' }: { f: number; no?: number; size?: 'sm' | 'md' | 'lg' }) {
  return <span class={cls('rc-frame', size)} style={{ background: FRAME_BG[f - 1], color: FRAME_FG[f - 1] }} aria-label={no !== undefined ? `${f}枠${no}番` : `${f}枠`}>{no ?? f}</span>;
}

export function Grade({ c, small }: { c: Cls; small?: boolean }) {
  const g = CLASS_INFO[c];
  const k = c === 'g1' || c === 'intl' || c === 'gp' ? 'g1' : c === 'g2' ? 'g2' : c === 'g3' ? 'g3' : c === 'open' ? 'op' : 'cond';
  return <span class={cls('rc-grade', k, small && 'sm')}>{g.short}</span>;
}

export const raceTitle = (r: Race) => `${COURSES[r.c].short}${r.no}R`;
export const dayShort = (d: number) => { if (d < 0) return '前年'; const g = gameDate(d); return `${g.month}/${g.dom}`; };
export const dayLong = (d: number) => { if (d < 0) return '前年'; const g = gameDate(d); return `${g.year}年目 ${g.month}月${g.dom}日（${g.wd}）`; };
export const surfDist = (r: Pick<Race, 's' | 'ds'>) => `${SURF_NAME[r.s]}${r.ds}m`;
export const condLine = (r: Race) => {
  const age = r.age === '2' ? '2歳' : r.age === '3' ? '3歳' : r.age === '3+' ? '3歳以上' : '4歳以上';
  const wr = ['馬齢', '定量', '別定', 'ハンデ'][r.wr];
  return `${age}${r.fem ? '牝馬' : ''}・${CLASS_INFO[r.cls].name}・${wr}`;
};
export const wxLabel = (r: Race) => `${WEATHER_NAME[r.wx]}・${SURF_NAME[r.s]}${GOING_NAME[r.go]}`;
export { postClock };

/** 発走までの残り時間（実時間の目安） */
export function untilLabel(r: Race): string {
  const t = rs().ticksToPost(r);
  if (r.st === 3) return '確定';
  if (t <= 0) return '発走';
  const days = Math.floor((game.s.tick + t) / 8) - game.day;
  if (days >= 1) return `${days}日後 ${postClock(r.post)}`;
  const sp = settings.value.speed;
  if (!sp) return `あと${t}ティック（停止中）`;
  const sec = Math.round((t * 1.5) / sp);
  return sec >= 60 ? `あと${Math.floor(sec / 60)}分${String(sec % 60).padStart(2, '0')}秒` : `あと${sec}秒`;
}
export function statusOf(r: Race): { t: string; k: string } {
  if (r.st === 3) return { t: '確定', k: 'done' };
  if (r.st === 0) return { t: '出馬表未確定', k: 'sched' };
  if (rs().closed(r)) return { t: '締切', k: 'closed' };
  return { t: '発売中', k: 'open' };
}

export function condText(c: number): { t: string; k: string; a: string } {
  if (c >= 1.2) return { t: '絶好', k: 'c5', a: '↑' };
  if (c >= 0.4) return { t: '好調', k: 'c4', a: '↗' };
  if (c > -0.4) return { t: '平行', k: 'c3', a: '→' };
  if (c > -1.2) return { t: '下降', k: 'c2', a: '↘' };
  return { t: '不調', k: 'c1', a: '↓' };
}

/** 能力のレーダーチャート（7項目） */
export function Radar({ v, size = 120, compare, label = true }: { v: number[]; size?: number; compare?: number[]; label?: boolean }) {
  const n = v.length, cx = size / 2, cy = size / 2, R = size / 2 - (label ? 18 : 4);
  const pt = (i: number, val: number) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / n; const r = (R * Math.max(0, Math.min(100, val))) / 100; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; };
  const poly = (vals: number[]) => vals.map((x, i) => pt(i, x).map((q) => q.toFixed(1)).join(',')).join(' ');
  return (
    <svg class="rc-radar" width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`能力：${v.map((x, i) => `${STAT_NAME[i]}${x}`).join('、')}`}>
      {[25, 50, 75, 100].map((g) => <polygon points={poly(new Array(n).fill(g))} class="grid" />)}
      {v.map((_, i) => { const [x, y] = pt(i, 100); return <line x1={cx} y1={cy} x2={x} y2={y} class="axis" />; })}
      {compare && <polygon points={poly(compare)} class="cmp" />}
      <polygon points={poly(v)} class="val" />
      {label && v.map((_, i) => { const [x, y] = pt(i, 122); return <text x={x} y={y + 3} text-anchor="middle">{['速', '持', '加', '瞬', '力', '精', '安'][i]}</text>; })}
    </svg>
  );
}

/** 勝負服（服の色・柄、帽子は枠の色） */
export function Silk({ silk, f, size = 26 }: { silk: [number, number, number]; f: number; size?: number }) {
  const [h, pat, h2] = silk;
  const a = `hsl(${h} 70% 45%)`, b = `hsl(${h2} 75% 85%)`;
  const id = `sk${h}${pat}${h2}`;
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" aria-hidden="true" class="rc-silk">
      <defs>
        <clipPath id={id}><path d="M7 9 L3 13 L5 18 L8 16 L8 24 L18 24 L18 16 L21 18 L23 13 L19 9 Z" /></clipPath>
      </defs>
      <g clip-path={`url(#${id})`}>
        <rect x="0" y="0" width="26" height="26" fill={a} />
        {pat === 1 && [0, 6, 12, 18].map((x) => <rect x={x + 2} y="0" width="3" height="26" fill={b} />)}
        {pat === 2 && <path d="M0 26 L26 0 L26 6 L6 26 Z" fill={b} />}
        {pat === 3 && [11, 16, 21].map((y) => <rect x="0" y={y} width="26" height="2.5" fill={b} />)}
        {pat === 4 && <><rect x="0" y="9" width="8" height="26" fill={b} /><rect x="18" y="9" width="8" height="26" fill={b} /></>}
      </g>
      <path d="M7 9 L3 13 L5 18 L8 16 L8 24 L18 24 L18 16 L21 18 L23 13 L19 9 Z" fill="none" stroke="rgba(0,0,0,.45)" stroke-width="0.8" />
      <ellipse cx="13" cy="6" rx="5" ry="3.6" fill={FRAME_BG[f - 1]} stroke="rgba(0,0,0,.5)" stroke-width="0.8" />
    </svg>
  );
}

export function Mark({ m }: { m: number }) {
  const t = ['', '◎', '○', '▲', '△', '☆'][m] ?? '';
  return <span class={cls('rc-mark', `m${m}`)}>{t}</span>;
}

export function Section({ title, right, children, paper }: { title: ComponentChildren; right?: ComponentChildren; children: ComponentChildren; paper?: boolean }) {
  return (
    <section class={cls('panel rc-panel', paper && 'paper')}>
      <div class="panel-head"><h2>{title}</h2>{right}</div>
      <div class="panel-body">{children}</div>
    </section>
  );
}

export const horseHref = (id: number) => hrefOf(`/racing/horse/${id}`);
export const raceHref = (id: number) => hrefOf(`/racing/race/${id}`);
export const STAT_LABELS = STAT_NAME;
