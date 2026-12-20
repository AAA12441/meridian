import { play as playSfx } from '../../audio/sounds';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { signal } from '@preact/signals';
import { X } from 'lucide-preact';
import type { Company } from '../../engine/types';
import { settings } from '../store';
import { cls } from '../format';

/** 企業ロゴ：色相と形状から生成するモノグラム */
export function Logo({ c, size = 28 }: { c: Pick<Company, 'ticker' | 'hue' | 'shape'>; size?: number }) {
  const h = c.hue;
  const fg = `hsl(${h} 70% 70%)`;
  const bg = `hsl(${h} 35% 16%)`;
  const shapes = [
    <rect x="5" y="5" width="22" height="22" rx="3" fill="none" stroke={fg} stroke-width="1.6" />,
    <circle cx="16" cy="16" r="11.5" fill="none" stroke={fg} stroke-width="1.6" />,
    <path d="M16 4 L28 16 L16 28 L4 16 Z" fill="none" stroke={fg} stroke-width="1.6" />,
    <path d="M16 4 L27 10.5 V21.5 L16 28 L5 21.5 V10.5 Z" fill="none" stroke={fg} stroke-width="1.6" />,
  ];
  return (
    <svg class="logo" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="5" fill={bg} />
      {shapes[c.shape % 4]}
      <text x="16" y="20.2" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="10" font-weight="500" fill={fg}>{c.ticker.slice(0, 2)}</text>
    </svg>
  );
}

export function Spark({ data, w = 80, h = 24, up }: { data: number[]; w?: number; h?: number; up?: boolean }) {
  if (data.length < 2) return <svg width={w} height={h} />;
  let min = Infinity, max = -Infinity;
  for (const v of data) { if (v < min) min = v; if (v > max) max = v; }
  const rng = max - min || 1;
  const step = w / (data.length - 1);
  let d = '';
  data.forEach((v, i) => { d += `${i ? 'L' : 'M'}${(i * step).toFixed(1)} ${(h - 2 - ((v - min) / rng) * (h - 4)).toFixed(1)}`; });
  const isUp = up ?? data[data.length - 1] >= data[0];
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <path d={d} fill="none" stroke={isUp ? 'var(--up)' : 'var(--down)'} stroke-width="1.3" stroke-linejoin="round" />
    </svg>
  );
}

export function Dots({ n, max = 5, risk }: { n: number; max?: number; risk?: boolean }) {
  return (
    <span class={cls('dots', risk && `risk r${n}`)} aria-label={`${n}/${max}`}>
      {Array.from({ length: max }, (_, i) => <i class={i < n ? 'on' : ''} />)}
    </span>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <span class="toggle">
      <input type="checkbox" role="switch" aria-label={label} checked={checked} onChange={(e) => onChange((e.target as HTMLInputElement).checked)} />
      <span />
    </span>
  );
}

export function Modal({ title, onClose, children, wide }: { title: ComponentChildren; onClose: () => void; children: ComponentChildren; wide?: boolean }) {
  useEffect(() => { playSfx('ui.modal_open'); return () => { playSfx('ui.modal_close'); }; }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div class="overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div class="modal" role="dialog" aria-modal="true" style={wide ? { width: 'min(860px, 100%)' } : undefined}>
        <div class="modal-head">
          <h2>{title}</h2>
          <button class="icon-btn" onClick={onClose} aria-label="閉じる"><X /></button>
        </div>
        <div class="modal-body">{children}</div>
      </div>
    </div>
  );
}

/** 数値のカウントアップ表示（演出軽減時は即時） */
export function CountUp({ value, format, duration = 600 }: { value: number; format: (v: number) => string; duration?: number }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  const raf = useRef(0);
  useEffect(() => {
    const s = settings.value;
    if (s.reduceMotion || s.skipAnimations || Math.abs(value - shown) < 1) { setShown(value); from.current = value; return; }
    const start = performance.now();
    const a = from.current;
    cancelAnimationFrame(raf.current);
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / duration);
      const e = 1 - Math.pow(1 - k, 3);
      const v = a + (value - a) * e;
      setShown(v);
      from.current = v;
      if (k < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [value]);
  return <>{format(shown)}</>;
}

/** 値が変わった時に背景を一瞬光らせる */
export function useFlash(value: number) {
  const prev = useRef(value);
  const [f, setF] = useState('');
  useEffect(() => {
    if (value > prev.current) setF('flash-up');
    else if (value < prev.current) setF('flash-down');
    prev.current = value;
    const t = setTimeout(() => setF(''), 900);
    return () => clearTimeout(t);
  }, [value]);
  return f;
}

export function FlashNum({ value, text, className }: { value: number; text: string; className?: string }) {
  const f = useFlash(value);
  return <span class={cls('num', className, f)}>{text}</span>;
}

export interface Slice { label: string; value: number; color: string }
export function Donut({ slices, size = 140, center }: { slices: Slice[]; size?: number; center?: ComponentChildren }) {
  const total = slices.reduce((a, s) => a + s.value, 0);
  const r = 52, c = 2 * Math.PI * r;
  let off = 0;
  return (
    <div style={{ position: 'relative', width: size, height: size }}>
      <svg width={size} height={size} viewBox="0 0 140 140" role="img" aria-label="構成比">
        <circle cx="70" cy="70" r={r} fill="none" stroke="var(--panel-3)" stroke-width="16" />
        {total > 0 && slices.filter((s) => s.value > 0).map((s) => {
          const len = (s.value / total) * c;
          const el = <circle cx="70" cy="70" r={r} fill="none" stroke={s.color} stroke-width="16" stroke-dasharray={`${Math.max(0, len - 1.5)} ${c}`} stroke-dashoffset={-off} transform="rotate(-90 70 70)" />;
          off += len;
          return el;
        })}
      </svg>
      {center && <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', textAlign: 'center' }}>{center}</div>}
    </div>
  );
}

export function Empty({ children }: { children: ComponentChildren }) {
  return <div class="empty">{children}</div>;
}

export const SECTOR_COLORS: Record<string, string> = {
  infra: '#5b8def', food: '#d9a441', pharma: '#3fbf9f', finance: '#7c8cff', realestate: '#e07a5f', energy: '#e8c547',
  cyber: '#a77bff', semi: '#38c6d9', ai: '#6f7dff', robotics: '#3cc7a8', biotech: '#66c46a', space: '#c77dff', startup: '#ff6f9f',
  cash: '#4a586e',
};

/** スマホ幅かどうか（画面回転・リサイズに追従） */
const mq = typeof window !== 'undefined' ? window.matchMedia('(max-width: 900px)') : null;
export const isMobile = signal(mq?.matches ?? false);
mq?.addEventListener?.('change', (e) => { isMobile.value = e.matches; });

/** 数量の増減ボタン付き入力（スマホで押しやすい） */
export function Stepper({ value, onChange, step = 1, max, label }: { value: number; onChange: (v: number) => void; step?: number; max?: number; label: string }) {
  const set = (v: number) => onChange(Math.max(0, Math.min(max ?? Infinity, Math.round(v))));
  return (
    <div class="stepper" role="group" aria-label={label}>
      <button type="button" aria-label={`${label}を減らす`} onClick={() => set(value - step)} disabled={value <= 0}>−</button>
      <input inputMode="numeric" value={value || ''} placeholder="0" aria-label={label} onInput={(e) => set(Number((e.target as HTMLInputElement).value.replace(/[^\d]/g, '')) || 0)} />
      <button type="button" aria-label={`${label}を増やす`} onClick={() => set(value + step)} disabled={max !== undefined && value >= max}>＋</button>
    </div>
  );
}

/** v28：画面を離れて戻ったときも残す状態（検索語・絞り込み・並び順など）。ゲームのセーブには入れない（タブを閉じると消える） */
const kept = new Map<string, unknown>();
export function useKept<T>(key: string, init: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => (kept.has(key) ? (kept.get(key) as T) : init));
  return [v, (x: T) => { kept.set(key, x); setV(x); }];
}
/** 別の画面から、残す状態を先に決めておく（例：国の画面から「この国の銘柄」を開く） */
export function setKept(key: string, v: unknown) { kept.set(key, v); }
/** 残している状態があるか */
export function hasKept(key: string) { return kept.has(key); }
