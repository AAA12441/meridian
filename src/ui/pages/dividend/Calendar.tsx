// 配当カレンダー：1年（4月〜3月）の月別グラフと、月ごとの日付表。日付を選ぶと権利落ち・支払の明細
import { useState } from 'preact/hooks';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-preact';
import { DOM, upcoming } from '../../../engine/dividends';
import { monthName, plannedPayments, type DivPlanned } from '../../../engine/divview';
import { game, hrefOf, rev } from '../../store';
import { cls, gameDate, shortYen, yen } from '../../format';
import { Empty } from '../../components/common';
import { BarsLegend, MonthBars, STATUS_NAME, yearMonths } from './shared';

interface DayCell { pays: DivPlanned[]; exs: DivPlanned[]; watch: { id: string; name: string; per: number; yld: number }[] }

export function DividendCalendar() {
  rev.value;
  const g = game;
  const today = g.day;
  const m0 = Math.floor(today / 20);
  const [year, setYear] = useState(Math.floor(today / 240));
  const [mm, setMm] = useState(m0);
  const [sel, setSel] = useState<number | null>(today);
  const [scope, setScope] = useState<'held' | 'all'>('held');
  const rows = yearMonths(g, year);
  const from = mm * 20, to = from + 19;
  const cells = new Map<number, DayCell>();
  const cell = (d: number) => { let c = cells.get(d); if (!c) { c = { pays: [], exs: [], watch: [] }; cells.set(d, c); } return c; };
  if (to >= today) {
    for (const p of plannedPayments(g, to - today + 20)) {
      if (p.pay >= from && p.pay <= to) cell(p.pay).pays.push(p);
      if (p.kind === 'stock' && p.ex >= from && p.ex <= to && p.ex > today) cell(p.ex).exs.push(p);
    }
  }
  for (const r of g.s.divLog ?? []) if (r.d >= from && r.d <= to) cell(r.d).pays.push({ pay: r.d, ex: r.d, kind: r.src, id: r.cid, tk: r.tk, name: r.nm, qty: r.sh, per: r.per, amt: r.gross, status: 'paid' });
  if (scope === 'all' && to >= today) {
    for (const c of g.s.companies) {
      if (c.status !== 'listed' || !c.dv || c.dv.dps <= 0 || (g.s.holdings[c.id]?.shares ?? 0) > 0) continue;
      const fx = g.fxOf(c);
      for (const u of upcoming(c.dv, from, 20)) if (u.ex >= from && u.ex <= to && u.ex > today) cell(u.ex).watch.push({ id: c.id, name: c.name, per: u.perL * fx, yld: (c.dv.dps * fx) / c.price });
    }
    for (const c of cells.values()) c.watch.sort((a, b) => b.yld - a.yld);
  }
  const days = Array.from({ length: 20 }, (_, i) => from + i);
  const pickMonth = (m: number) => { setMm(m); setSel(m === m0 ? today : m * 20 + DOM.pay); };
  const cur = sel !== null ? cells.get(sel) : undefined;
  const monthTotal = [...cells.values()].reduce((a, c) => a + c.pays.reduce((x, p) => x + p.amt, 0), 0);
  const gy = gameDate(year * 240).year;
  return (
    <>
      <div class="page-head">
        <div><h1>配当カレンダー</h1><p>保有している株・ファンドの権利落ち日と支払日。月を選ぶと日付ごとの予定、日付を選ぶと明細が見られます</p></div>
        <span class="seg" role="group" aria-label="表示する銘柄">
          <button class={cls(scope === 'held' && 'on')} aria-pressed={scope === 'held'} onClick={() => setScope('held')}>保有分のみ</button>
          <button class={cls(scope === 'all' && 'on')} aria-pressed={scope === 'all'} onClick={() => setScope('all')}>ほかの銘柄の権利落ち日も</button>
        </span>
      </div>
      <section class="panel">
        <div class="panel-head">
          <h2><CalendarDays />{gy}年目（4月〜3月）</h2>
          <div class="row">
            <button class="btn sm ghost" aria-label="前の年" disabled={year <= 0} onClick={() => setYear(year - 1)}><ChevronLeft /></button>
            <button class="btn sm ghost" onClick={() => { setYear(Math.floor(today / 240)); pickMonth(m0); }}>今年</button>
            <button class="btn sm ghost" aria-label="次の年" disabled={year > Math.floor(today / 240)} onClick={() => setYear(year + 1)}><ChevronRight /></button>
          </div>
        </div>
        <MonthBars rows={rows} onPick={pickMonth} picked={mm} height={140} />
        <BarsLegend />
      </section>

      <div class="grid g-12" style={{ marginTop: 12 }}>
        <section class="panel span-7">
          <div class="panel-head"><h2>{gameDate(from).year}年目 {monthName(mm)}</h2><span class="small sub">この月の受取 <b class="num">{yen(Math.round(monthTotal))}</b></span></div>
          <div class="dv-cal" role="grid" aria-label={`${monthName(mm)}の日付`}>
            {days.map((d) => {
              const c = cells.get(d);
              const pay = c?.pays.reduce((a, p) => a + p.amt, 0) ?? 0;
              const gd = gameDate(d);
              const past = d < today;
              return (
                <button role="gridcell" class={cls('dv-day', sel === d && 'on', d === today && 'today', past && 'past', pay > 0 && 'has')} aria-pressed={sel === d} onClick={() => setSel(d)}
                  aria-label={`${gd.month}月${gd.dom}日（${gd.wd}）${pay ? `、受取 ${yen(pay)}` : ''}${c?.exs.length ? `、権利落ち ${c.exs.length}件` : ''}`}>
                  <span class="dv-day-n"><b class="num">{gd.dom}</b><span class="tiny sub">{gd.wd}</span></span>
                  {pay > 0 && <span class={cls('dv-day-amt num', past ? 'paid' : '')}>{shortYen(pay)}</span>}
                  <span class="dv-day-marks">
                    {c?.exs.length ? <i class="ex" title="権利落ち日（保有分）" /> : null}
                    {c?.watch.length ? <i class="watch" title="ほかの銘柄の権利落ち日" /> : null}
                  </span>
                </button>
              );
            })}
          </div>
          <div class="dv-legend small sub panel-body">
            <span><i class="sw act" />受取（済み・予定）</span><span><i class="dot ex" />権利落ち日（保有分）</span>{scope === 'all' && <span><i class="dot watch" />ほかの銘柄の権利落ち日</span>}
          </div>
        </section>
        <section class="panel span-5">
          <div class="panel-head"><h2>{sel !== null ? `${gameDate(sel).month}月${gameDate(sel).dom}日（${gameDate(sel).wd}）` : '日付を選んでください'}</h2>{sel === today && <span class="tag gold">今日</span>}</div>
          {!cur || (!cur.pays.length && !cur.exs.length && !cur.watch.length) ? <Empty>この日の予定はありません。</Empty> : (
            <div class="panel-body dv-daylist">
              {cur.pays.length > 0 && <h3>受取</h3>}
              {cur.pays.map((p) => <DayRow p={p} kind="pay" />)}
              {cur.exs.length > 0 && <h3>権利落ち日（前日までの保有で権利が確定）</h3>}
              {cur.exs.map((p) => <DayRow p={p} kind="ex" />)}
              {cur.watch.length > 0 && <h3>ほかの銘柄の権利落ち日</h3>}
              {cur.watch.slice(0, 12).map((w) => (
                <div class="dv-dayrow"><a href={hrefOf(`/stock/${w.id}`)}>{w.name}</a><span class="small sub">1株 {w.per.toFixed(2)}円・利回り {(w.yld * 100).toFixed(2)}%</span></div>
              ))}
              {cur.watch.length > 0 && <p class="tiny sub" style={{ marginTop: 8 }}>権利落ち日には、株価が1株配当の分だけ下がって始まります。直前に買って直後に売っても、配当の分だけ得をすることはありません。</p>}
            </div>
          )}
        </section>
      </div>
    </>
  );
}

function DayRow({ p, kind }: { p: DivPlanned; kind: 'pay' | 'ex' }) {
  return (
    <div class="dv-dayrow">
      <a href={hrefOf(p.kind === 'fund' ? `/fund/${p.id}` : `/stock/${p.id}`)}>{p.name}</a>
      <span class="small sub num">{p.kind === 'fund' ? `${p.qty.toLocaleString('ja-JP', { maximumFractionDigits: 2 })}口` : `${p.qty.toLocaleString()}株`}・1{p.kind === 'fund' ? '口' : '株'} {p.per.toFixed(2)}円</span>
      <span class="row" style={{ justifyContent: 'space-between' }}>
        <span class={cls('tag', p.status === 'paid' ? 'pos' : p.status === 'confirmed' ? 'pos' : p.status === 'declared' ? 'gold' : '')}>{kind === 'ex' ? '権利落ち' : STATUS_NAME[p.status]}</span>
        <b class="num">{kind === 'ex' ? `受取予定 ${yen(p.amt)}` : yen(p.amt)}</b>
      </span>
    </div>
  );
}
