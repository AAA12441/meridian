// 配当金管理の画面で共通に使う部品
import { useEffect, useRef } from 'preact/hooks';
import { CalendarDays, Coins, Gem, ShieldCheck } from 'lucide-preact';
import { FREQ_NAME, streakClass, type DivFreq } from '../../../engine/dividends';
import { monthName, plannedPayments, type DivPlanned } from '../../../engine/divview';
import type { Game } from '../../../engine/game';
import { hrefOf } from '../../store';
import { cls, shortYen, yen } from '../../format';

export const DIV_TABS = [
  { path: '/dividend', label: '配当金管理', icon: Coins },
  { path: '/dividend/calendar', label: '配当カレンダー', icon: CalendarDays },
  { path: '/dividend/stocks', label: '高配当株式', icon: Gem },
];
export const dividendActive = (cur: string) => cur === '/dividend' || cur.startsWith('/dividend/');

export function DivTabs({ cur }: { cur: string }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = ref.current, a = nav?.querySelector<HTMLElement>('a.on');
    if (nav && a) nav.scrollLeft = Math.max(0, a.offsetLeft - nav.clientWidth / 2 + a.clientWidth / 2);
  }, [cur]);
  return (
    <nav class="wx-tabs" ref={ref} aria-label="配当のメニュー">
      {DIV_TABS.map((it) => <a href={hrefOf(it.path)} class={cls(cur === it.path && 'on')} aria-current={cur === it.path ? 'page' : undefined}><it.icon />{it.label}</a>)}
    </nav>
  );
}

/** 配当安全性スコア（推定）。色だけに頼らず数値と言葉を併記 */
export function SafetyBadge({ v, compact }: { v: number; compact?: boolean }) {
  const band = v >= 70 ? 'hi' : v >= 45 ? 'mid' : 'lo';
  const word = band === 'hi' ? '高い' : band === 'mid' ? '普通' : '低い';
  return (
    <span class={cls('dv-safety', band)} title={`配当安全性スコア ${v}／100（推定値。減配しないことを保証するものではありません）`}>
      <ShieldCheck aria-hidden="true" /><b class="num">{v}</b>{!compact && <span>{word}</span>}
    </span>
  );
}

export function StreakBadge({ n }: { n: number }) {
  const c = streakClass(n);
  if (!c) return n > 0 ? <span class="num small">{n}年</span> : <span class="mute small">—</span>;
  const tier = n >= 50 ? 'king' : n >= 25 ? 'aris' : 'grow';
  return <span class={cls('dv-streak', tier)} title={c}><b class="num">{n}</b>年{n >= 25 && <span class="hide-sm">・{n >= 50 ? '配当王' : '配当貴族'}</span>}</span>;
}

export const freqName = (f: DivFreq | 0) => (f ? FREQ_NAME[f] : '無配');
export const monthsLabel = (ms: number[]) => (ms.length === 12 ? '毎月' : ms.length ? ms.map((m) => monthName(m)).join('・') : '—');

export const STATUS_NAME: Record<DivPlanned['status'], string> = { paid: '受取済み', confirmed: '権利確定', declared: '発表済み', forecast: '予想' };

/** 1年（4月〜3月）の月別：過去は実績、今月は実績＋残りの予定、先は予想 */
export function yearMonths(g: Game, year: number) {
  const m0 = Math.floor(g.day / 20);
  const planned = plannedPayments(g, Math.max(0, (year + 1) * 240 - g.day + 20));
  const book = g.s.divBook;
  return Array.from({ length: 12 }, (_, k) => {
    const mm = year * 12 + k;
    const actual = mm <= m0 ? book?.byMonth[String(mm)] ?? 0 : 0;
    const items = mm >= m0 ? planned.filter((p) => Math.floor(p.pay / 20) === mm) : [];
    const stock = items.filter((p) => p.kind === 'stock').reduce((a, p) => a + p.amt, 0);
    const fund = items.filter((p) => p.kind === 'fund').reduce((a, p) => a + p.amt, 0);
    return { mm, label: monthName(mm), actual, stock, fund, past: mm < m0, now: mm === m0 };
  });
}

/**
 * 12か月の受取の棒グラフ。実績は塗り、予想は斜線（色と模様の両方で区別）。
 * 予想は個別株（金色）とファンド（青）に分けて積み上げる。
 */
export function MonthBars({ rows, onPick, picked, height = 168 }: { rows: ReturnType<typeof yearMonths>; onPick?: (mm: number) => void; picked?: number | null; height?: number }) {
  const max = Math.max(1, ...rows.map((r) => r.actual + r.stock + r.fund));
  const H = height;
  return (
    <div class="dv-bars" role={onPick ? 'group' : 'list'} aria-label="月別の配当・分配金">
      <svg width="0" height="0" aria-hidden="true" style={{ position: 'absolute' }}>
        <defs>
          <pattern id="dv-hatch-g" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="rgba(209,169,84,.18)" /><rect width="2.2" height="6" fill="rgba(209,169,84,.75)" /></pattern>
          <pattern id="dv-hatch-b" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="rgba(91,141,239,.18)" /><rect width="2.2" height="6" fill="rgba(91,141,239,.8)" /></pattern>
        </defs>
      </svg>
      {rows.map((r) => {
        const tot = r.actual + r.stock + r.fund;
        const h = (v: number) => (v / max) * (H - 4);
        const label = `${r.label}：${r.actual ? `受取 ${yen(Math.round(r.actual))}` : ''}${r.actual && r.stock + r.fund ? '、' : ''}${r.stock + r.fund ? `予定 ${yen(Math.round(r.stock + r.fund))}` : ''}${!tot ? 'なし' : ''}`;
        const Inner = (
          <>
            <span class="dv-bar-v num">{tot ? shortYen(tot) : ''}</span>
            <svg class="dv-bar" width="100%" height={H} viewBox={`0 0 20 ${H}`} preserveAspectRatio="none" aria-hidden="true">
              {(() => {
                let y = H;
                const seg = (v: number, fill: string) => { if (!(v > 0)) return null; const hh = Math.max(1.5, h(v)); y -= hh; return <rect x="2" y={y} width="16" height={hh} fill={fill} />; };
                return <>{seg(r.actual, 'var(--up)')}{seg(r.stock, 'url(#dv-hatch-g)')}{seg(r.fund, 'url(#dv-hatch-b)')}</>;
              })()}
              {!tot && <rect x="2" y={H - 1.5} width="16" height="1.5" fill="var(--line-2)" />}
            </svg>
            <span class={cls('dv-bar-l', r.now && 'now')}>{r.label}</span>
          </>
        );
        return onPick
          ? <button class={cls('dv-bar-col', picked === r.mm && 'on', r.past && 'past')} onClick={() => onPick(r.mm)} aria-pressed={picked === r.mm} aria-label={label} title={label}>{Inner}</button>
          : <div role="listitem" class={cls('dv-bar-col', r.past && 'past')} aria-label={label} title={label}>{Inner}</div>;
      })}
    </div>
  );
}

export function BarsLegend() {
  return (
    <div class="dv-legend small sub">
      <span><i class="sw act" />受取済み（実績）</span>
      <span><i class="sw stk" />個別株の予定・予想</span>
      <span><i class="sw fnd" />ファンドの分配予想</span>
    </div>
  );
}
