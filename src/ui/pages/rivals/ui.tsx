// ライバルの画面の共通部品（v31）
import type { ComponentChildren } from 'preact';
import { Star } from 'lucide-preact';
import { game, hrefOf, rev, toast } from '../../store';
import { cls } from '../../format';
import { man } from '../../../engine/rivals/core';
import { relLabel, LABEL_TONE } from '../../../engine/rivals/relationship';
import { STYLE_NAME } from '../../../engine/rivals/data';
import type { Rival } from '../../../engine/rivals/types';
import { RivalAvatar } from '../../components/rivals/RivalAvatar';

export { man };
export const pctS = (x: number, d = 1) => `${x > 0 ? '+' : ''}${(x * 100).toFixed(d)}%`;
export const ST_NAME: Record<Rival['st'], string> = { active: '活動中', employee: '会社員として再起中', bankrupt: '破産の手続き中', retired: '引退' };
export const TIER_NAME: Record<Rival['tier'], string> = { rookie: '駆け出し', indiv: '個人投資家', young: '若手起業家', estate: '不動産投資家', mid: '中堅経営者', large: '大手経営者', vc: 'ベンチャー投資家', foreign: '海外の資産家', zaibatsu: '財閥' };
export const styleName = (r: Rival) => STYLE_NAME[r.style] ?? r.style;

export function RelBadge({ r }: { r: Rival }) {
  const l = relLabel(r.rel);
  const t = LABEL_TONE[l];
  return <span class={cls('tag', t === 'pos' ? 'pos' : t === 'neg' ? 'neg' : '')}>{l}</span>;
}
export function StTag({ r }: { r: Rival }) {
  if (r.st === 'active') return null;
  return <span class={cls('tag', r.st === 'bankrupt' ? 'neg' : r.st === 'retired' ? '' : 'gold')}>{ST_NAME[r.st]}</span>;
}
export function Flag({ nat }: { nat: string }) {
  if (nat === 'JP') return null;
  const cc = nat.toUpperCase();
  const fl = cc.length === 2 ? String.fromCodePoint(...[...cc].map((c) => 0x1f1a5 + c.charCodeAt(0))) : '';
  return <span aria-label={`国籍 ${cc}`}>{fl}</span>;
}

export function WatchBtn({ r }: { r: Rival }) {
  rev.value;
  const on = game.rivals.st.watch.includes(r.id);
  return (
    <button class={cls('rv-watch', on && 'on')} aria-pressed={on} aria-label={on ? '注目の人物から外す' : '注目の人物に追加（ホームに表示・5人まで）'}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); if (!game.rivals.toggleWatch(r.id)) toast('注目の人物は5人までです', 'neu'); }}>
      <Star size={18} />
    </button>
  );
}

/** 人物の1行（一覧・ランキング・身近なライバル） */
export function PRow({ r, right, sub, rank }: { r: Rival; right?: ComponentChildren; sub?: ComponentChildren; rank?: number }) {
  return (
    <a class="rv-row" href={hrefOf(`/rivals/p/${r.id}`)}>
      {rank !== undefined && <span class="rv-no num">{rank}</span>}
      <RivalAvatar r={r} size={40} />
      <div class="rv-row-main">
        <div class="rv-row-top"><b class="ellipsis">{r.nm}</b><Flag nat={r.nat} /><RelBadge r={r} /><StTag r={r} /></div>
        <div class="tiny sub ellipsis">{r.age}歳・{r.title}</div>
        {sub}
      </div>
      <div class="rv-row-right">{right ?? <><b class="num">{man(r.nw)}</b><span class="tiny sub">推定の純資産</span></>}</div>
    </a>
  );
}

export function Kpi({ label, value, sub, tone }: { label: string; value: ComponentChildren; sub?: ComponentChildren; tone?: string }) {
  return <div class="rv-kpi"><span class="tiny sub">{label}</span><b class={cls('num', tone)}>{value}</b>{sub && <span class="tiny sub">{sub}</span>}</div>;
}

/** 0〜100 の横棒 */
export function Meter({ label, v, min = 0, max = 100, tone }: { label: string; v: number; min?: number; max?: number; tone?: 'pos' | 'neg' }) {
  const p = Math.max(0, Math.min(1, (v - min) / (max - min)));
  return (
    <div class="rv-meter">
      <span class="tiny sub">{label}</span>
      <span class="rv-meter-track" role="meter" aria-valuemin={min} aria-valuemax={max} aria-valuenow={Math.round(v)} aria-label={label}>
        {min < 0 && <i class="mid" />}
        <i class={cls('bar', tone)} style={min < 0 ? { left: `${Math.min(50, p * 100)}%`, width: `${Math.abs(p - 0.5) * 100}%` } : { width: `${p * 100}%` }} />
      </span>
      <b class="num tiny">{Math.round(v)}</b>
    </div>
  );
}
