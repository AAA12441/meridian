import { useState } from 'preact/hooks';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-preact';
import { DAYS_PER_MONTH, WEEKDAY_JA, gameDate, weekdayOf, type CalEvent } from '../../engine/calendar';
import { DAYS_PER_QUARTER } from '../../engine/data';
import { BOND_MAP } from '../../engine/bonds';
import { marketCap } from '../../engine/market';
import { game, navigate, rev } from '../store';
import { Empty } from '../components/common';
import { cls, dayLabel } from '../format';

export const KIND_META: Record<CalEvent['kind'], { name: string; color: string }> = {
  earnings: { name: '決算', color: '#8fb0ff' },
  dividend: { name: '配当', color: '#3ecf8e' },
  indicator: { name: '経済指標', color: '#f0d48f' },
  world: { name: '国際', color: '#7fd0ff' },
  conv: { name: 'コンビニ', color: '#f2a65a' },
  rent: { name: '家賃', color: '#5ee0b0' },
  loan: { name: 'ローン', color: '#ff7a7a' },
  lottery: { name: '宝くじ抽選', color: '#ffd15c' },
  lotterySale: { name: '宝くじ販売', color: '#e8c56a' },
  race: { name: '競馬', color: '#6bcf7f' },
  g1: { name: 'G1', color: '#ffb020' },
  bond: { name: '国債', color: '#5b8def' },
  ipo: { name: 'IPO', color: '#c38bff' },
  event: { name: 'イベント', color: '#aab4c4' },
  career: { name: '仕事・学習', color: '#6fd3c6' },
};

/** 本体（株式・経済・国債・コンビニ）と追加システムの予定をまとめる */
export function collectEvents(from: number, to: number): CalEvent[] {
  const g = game;
  const s = g.s;
  const ev: CalEvent[] = [];
  const inR = (d: number) => d >= from && d <= to;
  for (const c of s.companies) {
    if (c.status === 'delisted' || !inR(c.earningsDay)) continue;
    const held = (s.holdings[c.id]?.shares ?? 0) > 0;
    if (held || marketCap(c) > 3e12) ev.push({ day: c.earningsDay, kind: 'earnings', label: `${c.name} 決算`, sub: held ? '保有中' : undefined, route: `/stock/${c.id}`, important: held });
  }
  for (let d = from; d <= to; d++) if (d % DAYS_PER_QUARTER === 30) ev.push({ day: d, kind: 'dividend', label: '配当金の支払い', sub: '保有株に応じて入金', route: '/portfolio' });
  const IND = { cpi: '消費者物価指数', rate: '金融政策会合', gdp: '四半期GDP' } as const;
  for (const e of s.economy.scheduled) if (inR(e.day)) ev.push({ day: e.day, kind: 'indicator', label: IND[e.kind], route: '/news', important: e.kind === 'rate' });
  // 世界経済（各国の中央銀行・主要国の物価とGDPの発表・政策の期限）
  try {
    for (const it of g.wx.calendar(from, to - from)) {
      if (!inR(it.d)) continue;
      ev.push({ day: it.d, kind: 'world', label: it.title, sub: it.forecast, route: it.country ? `/world/country/${it.country}` : '/world', important: it.importance >= 2 });
    }
  } catch { /* 世界経済が未準備でも本体の予定は表示する */ }
  for (const l of s.bonds?.lots ?? []) {
    if (inR(l.nextCoupon) && l.nextCoupon <= l.maturityDay) ev.push({ day: l.nextCoupon, kind: 'bond', label: `${BOND_MAP[l.bond].short} 利払い`, route: '/bonds' });
    if (inR(l.maturityDay)) ev.push({ day: l.maturityDay, kind: 'bond', label: `${BOND_MAP[l.bond].short} 満期償還`, route: '/bonds', important: true });
  }
  for (const i of s.ipos) if (i.status === 'upcoming' && inR(i.listDay)) ev.push({ day: i.listDay, kind: 'ipo', label: `${i.company.name} 上場`, sub: i.app ? '申込済み' : '申込受付中', route: '/market' });
  for (const c of s.companies) if (c.action && inR(c.action.endDay)) ev.push({ day: c.action.endDay, kind: 'event', label: `${c.name} 上場廃止`, route: `/stock/${c.id}`, important: (s.holdings[c.id]?.shares ?? 0) > 0 });
  for (const st of s.conv.stores) {
    const end = st.openedDay + 30;
    if (inR(end)) ev.push({ day: end, kind: 'conv', label: `${st.name} 開業支援の終了`, route: '/conv' });
    if (st.campRun && inR(st.campRun.until)) ev.push({ day: st.campRun.until, kind: 'conv', label: `${st.name} キャンペーン最終日`, route: '/conv' });
  }
  try { ev.push(...g.extCalendar(from, to).filter((e) => inR(e.day))); } catch { /* 追加システムの予定が取れなくても本体の予定は表示する */ }
  return ev.sort((a, b) => a.day - b.day || (a.tick ?? 0) - (b.tick ?? 0) || Number(!!b.important) - Number(!!a.important));
}

export function CalendarPage() {
  rev.value;
  const today = game.day;
  const [mStart, setMStart] = useState(today - (today % DAYS_PER_MONTH));
  const [sel, setSel] = useState(today);
  const [kinds, setKinds] = useState<Set<CalEvent['kind']> | null>(null);
  const events = collectEvents(mStart, mStart + DAYS_PER_MONTH - 1).filter((e) => !kinds || kinds.has(e.kind));
  const byDay = new Map<number, CalEvent[]>();
  for (const e of events) { const a = byDay.get(e.day) ?? []; a.push(e); byDay.set(e.day, a); }
  const gd = gameDate(mStart);
  const lead = weekdayOf(mStart);
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: DAYS_PER_MONTH }, (_, i) => mStart + i)];
  while (cells.length % 7) cells.push(null);
  // 毎日ある抽選は一覧では省く（カレンダーのマスには表示）
  const daily = (e: CalEvent) => !!e.sub?.includes('毎日');
  const agenda = collectEvents(today, today + 14).filter((e) => (!kinds || kinds.has(e.kind)) && !daily(e));
  for (const [d, list] of byDay) byDay.set(d, [...list].sort((a, b) => Number(daily(a)) - Number(daily(b)) || Number(!!b.important) - Number(!!a.important)));
  const selEvents = byDay.get(sel) ?? [];
  const allKinds = [...new Set(collectEvents(mStart, mStart + DAYS_PER_MONTH - 1).map((e) => e.kind))];
  const toggleKind = (k: CalEvent['kind']) => {
    const next = new Set(kinds ?? allKinds);
    if (next.has(k)) next.delete(k); else next.add(k);
    setKinds(next.size === allKinds.length ? null : next);
  };
  return (
    <div class="stack">
      <div class="page-head"><div><h1>イベントカレンダー</h1><p>決算・経済指標・家賃やローン・宝くじの抽選・競馬の開催など、すべての予定（1か月＝20日）</p></div></div>
      <div class="grid g-12">
        <section class="panel span-8 cal">
          <div class="panel-head">
            <h2><CalendarDays />{gd.year}年目 {gd.month}月</h2>
            <div class="row">
              <button class="btn sm ghost" aria-label="前の月" onClick={() => setMStart(Math.max(0, mStart - DAYS_PER_MONTH))} disabled={mStart === 0}><ChevronLeft /></button>
              <button class="btn sm" onClick={() => { setMStart(today - (today % DAYS_PER_MONTH)); setSel(today); }}>今月</button>
              <button class="btn sm ghost" aria-label="次の月" onClick={() => setMStart(mStart + DAYS_PER_MONTH)}><ChevronRight /></button>
            </div>
          </div>
          <div class="cal-legend">
            {allKinds.map((k) => (
              <button class={cls('cal-kind', kinds && !kinds.has(k) && 'off')} onClick={() => toggleKind(k)} aria-pressed={!kinds || kinds.has(k)}>
                <i style={{ background: KIND_META[k].color }} />{KIND_META[k].name}
              </button>
            ))}
          </div>
          <div class="cal-grid" role="grid">
            {WEEKDAY_JA.map((w, i) => <div class={cls('cal-wd', i >= 5 && 'we')}>{w}</div>)}
            {cells.map((d) => d === null ? <div class="cal-cell empty" /> : (
              <button class={cls('cal-cell', d === today && 'today', d === sel && 'sel', d < today && 'past', weekdayOf(d) >= 5 && 'we')} onClick={() => setSel(d)} aria-label={`${dayLabel(d)}・予定${byDay.get(d)?.length ?? 0}件`}>
                <span class="cal-d">{gameDate(d).dom}</span>
                <span class="cal-items">
                  {(byDay.get(d) ?? []).slice(0, 3).map((e) => <span class={cls('cal-item', e.important && 'imp')} style={{ borderColor: KIND_META[e.kind].color }}>{e.label}</span>)}
                  {(byDay.get(d)?.length ?? 0) > 3 && <span class="tiny sub">ほか{byDay.get(d)!.length - 3}件</span>}
                </span>
                <span class="cal-dots">{(byDay.get(d) ?? []).slice(0, 6).map((e) => <i style={{ background: KIND_META[e.kind].color }} />)}</span>
              </button>
            ))}
          </div>
        </section>
        <div class="span-4 stack">
          <section class="panel">
            <div class="panel-head"><h2>{dayLabel(sel)}（{gameDate(sel).wd}）</h2>{sel === today && <span class="tag gold">今日</span>}</div>
            <EventList items={selEvents} empty="この日の予定はありません。" />
          </section>
          <section class="panel">
            <div class="panel-head"><h2>これから2週間</h2></div>
            <EventList items={agenda} empty="予定はありません。" showDay />
          </section>
        </div>
      </div>
    </div>
  );
}

function EventList({ items, empty, showDay }: { items: CalEvent[]; empty: string; showDay?: boolean }) {
  if (!items.length) return <Empty>{empty}</Empty>;
  return (
    <ul class="cal-list">
      {items.slice(0, 40).map((e) => (
        <li><button onClick={() => navigate(e.route)}>
          <i style={{ background: KIND_META[e.kind].color }} />
          <span class="cal-l">
            <b>{e.label}</b>
            <span class="tiny sub">{showDay ? `${e.day === game.day ? '今日' : `${e.day - game.day}日後`}・` : ''}{KIND_META[e.kind].name}{e.sub ? `・${e.sub}` : ''}</span>
          </span>
          {e.important && <span class="tag gold">重要</span>}
        </button></li>
      ))}
    </ul>
  );
}
