// 世界経済画面の共通部品（書式・色・小さなチャート・国家リンク）
import type { ComponentChildren } from 'preact';
import { COUNTRY_MAP, HOME, PHASE_NAME } from '../../../engine/wx';
import { PHASE_TONE } from '../../../engine/wx/model';
import type { CountryId, Phase } from '../../../engine/wx/types';
import { game, hrefOf } from '../../store';
import { cls } from '../../format';
import { Flag } from './Flag';

/** 符号つきの%（値がすでに%単位） */
export const sp = (v: number, d = 1) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${Math.abs(v).toFixed(d)}%`;
/** 符号なしの%（値がすでに%単位） */
export const pp = (v: number, d = 1) => `${v.toFixed(d)}%`;
/** 比率→符号つき% */
export const sr = (r: number, d = 1) => sp(r * 100, d);
export const toneOf = (v: number, eps = 0) => (v > eps ? 'up' : v < -eps ? 'down' : 'flat');

/** 兆円の表記（1万兆＝1京） */
export function cho(v: number) {
  const a = Math.abs(v);
  if (a >= 10_000) return `${(v / 10_000).toFixed(2)}京円`;
  if (a >= 100) return `${Math.round(v).toLocaleString('ja-JP')}兆円`;
  if (a >= 1) return `${v.toFixed(1)}兆円`;
  return `${Math.round(v * 10_000).toLocaleString('ja-JP')}億円`;
}
/** 為替レート（1単位＝何円） */
export function fxv(v: number) {
  if (v >= 100) return v.toFixed(2);
  if (v >= 10) return v.toFixed(3);
  if (v >= 1) return v.toFixed(3);
  return v.toFixed(4);
}
/** 資源価格（アルム） */
export const cpx = (v: number) => v >= 1000 ? Math.round(v).toLocaleString('ja-JP') : v >= 100 ? v.toFixed(1) : v.toFixed(2);
/** 人口（百万人） */
export function popFmt(m: number) {
  if (m >= 100) return `${(m / 100).toFixed(m >= 1000 ? 2 : 2)}億人`;
  return `${Math.round(m * 100).toLocaleString('ja-JP')}万人`;
}
export const areaFmt = (k: number) => `${Math.round(k).toLocaleString('ja-JP')}千km²`;

export const PHASE_COLOR: Record<Phase, string> = {
  recovery: '#5fb7a0', expansion: '#1ec98f', boom: '#7fd36b', overheat: '#e8a33c', bubble: '#e8c547',
  slowdown: '#c9925a', recession: '#e0705f', depression: '#c74a5a', crisis: '#f04a5d',
};
export function PhaseTag({ p, small }: { p: Phase; small?: boolean }) {
  const t = PHASE_TONE[p];
  return <span class={cls('tag wx-phase', t === 'pos' ? 'pos' : t === 'neg' ? 'neg' : 'gold', small && 'sm')}><i style={{ background: PHASE_COLOR[p] }} />{PHASE_NAME[p]}</span>;
}

/** 国名（旗つき）リンク */
export function CountryLink({ id, short = true, size = 16, plain }: { id: CountryId; short?: boolean; size?: number; plain?: boolean }) {
  const d = COUNTRY_MAP[id];
  const inner = <><Flag spec={d.flag} size={size} /><span>{short ? d.short : d.name}</span></>;
  if (plain) return <span class="wx-cty">{inner}</span>;
  return <a class="wx-cty" href={hrefOf(`/world/country/${id}`)} onClick={(e) => e.stopPropagation()}>{inner}</a>;
}

export const ccyOf = (id: CountryId) => COUNTRY_MAP[id].ccy;
export const isHomeId = (id: CountryId) => id === HOME;

/** 期間変化：hist の d が day-lag 以前で最も新しい点との比較 */
export function lagValue<T extends { d: number }>(hist: T[], day: number, lag: number): T | undefined {
  let best: T | undefined;
  for (const h of hist) { if (h.d <= day - lag) best = h; else break; }
  return best;
}

/** 線グラフ（SVG・軽量）。base を渡すと基準線を引く */
export function MiniLine({ data, w = 120, h = 36, color, base, fill = true, strokeW = 1.4 }: { data: number[]; w?: number; h?: number; color?: string; base?: number; fill?: boolean; strokeW?: number }) {
  if (data.length < 2) return <svg class="wx-mini" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true"><line x1="0" x2={w} y1={h / 2} y2={h / 2} stroke="var(--line-2)" stroke-dasharray="2 3" /></svg>;
  let min = Infinity, max = -Infinity;
  for (const v of data) { if (v < min) min = v; if (v > max) max = v; }
  if (base !== undefined) { min = Math.min(min, base); max = Math.max(max, base); }
  const rng = max - min || 1;
  const y = (v: number) => h - 2 - ((v - min) / rng) * (h - 4);
  const step = w / (data.length - 1);
  let d = '';
  data.forEach((v, i) => { d += `${i ? 'L' : 'M'}${(i * step).toFixed(1)} ${y(v).toFixed(1)}`; });
  const col = color ?? (data[data.length - 1] >= data[0] ? 'var(--up)' : 'var(--down)');
  return (
    <svg class="wx-mini" width={w} height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      {base !== undefined && <line x1="0" x2={w} y1={y(base)} y2={y(base)} stroke="var(--line-2)" stroke-dasharray="2 3" />}
      {fill && <path d={`${d}L${w} ${h}L0 ${h}Z`} fill={col} opacity="0.1" />}
      <path d={d} fill="none" stroke={col} stroke-width={strokeW} stroke-linejoin="round" vector-effect="non-scaling-stroke" />
    </svg>
  );
}

/** 横棒（値の大きさ） */
export function HBar({ v, max, color = 'var(--gold)', signed }: { v: number; max: number; color?: string; signed?: boolean }) {
  if (signed) {
    const k = Math.min(1, Math.abs(v) / (max || 1)) * 50;
    return <span class="wx-hbar signed" aria-hidden="true"><i style={{ left: v >= 0 ? '50%' : `${50 - k}%`, width: `${k}%`, background: v >= 0 ? 'var(--up)' : 'var(--down)' }} /></span>;
  }
  return <span class="wx-hbar" aria-hidden="true"><i style={{ width: `${Math.max(0, Math.min(1, v / (max || 1))) * 100}%`, background: color }} /></span>;
}

/** 0..5 の星（ブランド・技術） */
export function Stars({ n, max = 5 }: { n: number; max?: number }) {
  return <span class="wx-stars" aria-label={`${n}/${max}`}>{Array.from({ length: max }, (_, i) => <i class={i < n ? 'on' : ''}>★</i>)}</span>;
}

/** 指標カード（ラベル・値・補足・スパークライン） */
export function Stat({ label, value, sub, tone, spark, onClick, active, title }: { label: string; value: ComponentChildren; sub?: ComponentChildren; tone?: string; spark?: ComponentChildren | false; onClick?: () => void; active?: boolean; title?: string }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag class={cls('wx-stat', onClick && 'click', active && 'on')} onClick={onClick} title={title} aria-pressed={onClick ? !!active : undefined}>
      <span class="l">{label}</span>
      <span class={cls('v num', tone)}>{value}</span>
      {sub !== undefined && <span class="s">{sub}</span>}
      {spark && <span class="sp">{spark}</span>}
    </Tag>
  );
}

/** 進行度バー（イベントの効き具合など） */
export function Level({ v, tone }: { v: number; tone?: 'pos' | 'neg' | 'neu' }) {
  const segs = 10;
  const on = Math.round(Math.max(0, Math.min(1, v)) * segs);
  return <span class={cls('wx-level', tone)} aria-label={`${Math.round(v * 100)}%`}>{Array.from({ length: segs }, (_, i) => <i class={i < on ? 'on' : ''} />)}</span>;
}

/** ゲーム内の日付差（あとN日・N日前） */
export function relDay(d: number) {
  const t = game.day;
  if (d === t) return '今日';
  return d > t ? `あと${d - t}日` : `${t - d}日前`;
}

/** 発散型の色（負→赤、0→灰、正→緑）。t は -1..1 */
export function divColor(t: number, invert = false) {
  const x = Math.max(-1, Math.min(1, invert ? -t : t));
  const neg = [240, 74, 93], mid = [58, 69, 89], pos = [30, 201, 143];
  const a = x < 0 ? neg : pos, k = Math.abs(x);
  return `rgb(${Math.round(mid[0] + (a[0] - mid[0]) * k)},${Math.round(mid[1] + (a[1] - mid[1]) * k)},${Math.round(mid[2] + (a[2] - mid[2]) * k)})`;
}

/** 資源の色と略号（地図・一覧で共通） */
export const COMM_META: Record<string, { c: string; a: string }> = {
  gold: { c: '#e8c547', a: '金' }, silver: { c: '#c9d1dc', a: '銀' }, copper: { c: '#d9844a', a: '銅' }, crude: { c: '#8b7d6b', a: '油' },
  natgas: { c: '#6fb7e8', a: 'ガ' }, uranium: { c: '#9be36a', a: 'U' }, lithium: { c: '#b58cff', a: 'Li' }, ironore: { c: '#b0605a', a: '鉄' },
  wheat: { c: '#e0c27a', a: '麦' }, coffee: { c: '#a8765a', a: '珈' }, rice: { c: '#efe6cf', a: '米' }, coal: { c: '#7f8794', a: '炭' }, rareearth: { c: '#4fd1c5', a: 'RE' },
};

/** 産業の色（主力産業の地図・グラフで共通） */
export const IND_COLOR: Record<string, string> = {
  ai: '#6f7dff', chipdesign: '#38c6d9', foundry: '#2aa5b8', semiequip: '#5fd4e6', memory: '#4f9fb8', datacenter: '#8a7dff', cloud: '#7a9cff', software: '#9fb0ff',
  network: '#5b8def', optical: '#7fd0ff', cyber: '#a77bff', robotics: '#3cc7a8', auto: '#d9a441', ev: '#9bd96b', space: '#c77dff', aero: '#8fa8c8',
  defense: '#8c96a8', power: '#e8c547', nuclear: '#b8e05a', oilgas: '#a0826b', renew: '#5ed39a', mining: '#c98a5a', agri: '#9cc25a', foodmfg: '#e0b064',
  beverage: '#e07a9f', pharma: '#3fbf9f', biotech: '#66c46a', bank: '#7c8cff', insurance: '#9aa6ff', realestate: '#e07a5f', construction: '#c9925a',
  logistics: '#d6a35c', shipping: '#4fa3c8', retail: '#ff9f6f', conv: '#f2a65a', restaurant: '#f28a6a', hotel: '#d48ad8', entertainment: '#ff6f9f',
};

/** 連続値の色（暗い紺→青緑→金） */
const SEQ = [[22, 40, 61], [28, 82, 98], [46, 132, 118], [150, 160, 80], [240, 212, 143]];
export function seqColor(t: number) {
  const x = Math.max(0, Math.min(1, t)) * (SEQ.length - 1);
  const i = Math.min(SEQ.length - 2, Math.floor(x)), k = x - i;
  const a = SEQ[i], b = SEQ[i + 1];
  return `rgb(${Math.round(a[0] + (b[0] - a[0]) * k)},${Math.round(a[1] + (b[1] - a[1]) * k)},${Math.round(a[2] + (b[2] - a[2]) * k)})`;
}
export const SEQ_CSS = `linear-gradient(90deg, ${[0, 0.25, 0.5, 0.75, 1].map(seqColor).join(', ')})`;
export const DIV_CSS = `linear-gradient(90deg, ${[-1, -0.5, 0, 0.5, 1].map((t) => divColor(t)).join(', ')})`;
export const DIV_INV_CSS = `linear-gradient(90deg, ${[-1, -0.5, 0, 0.5, 1].map((t) => divColor(t, true)).join(', ')})`;
