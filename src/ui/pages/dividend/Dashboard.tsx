// 配当金管理ダッシュボード：予想と実績を分けて表示する
import { CONV_ENABLED } from '../../../engine/features';
import { useState } from 'preact/hooks';
import { BellRing, CalendarClock, Flag, Gem, Layers, ListOrdered, Scale } from 'lucide-preact';
import { EV_NAME, whyText } from '../../../engine/dividends';
import { breakdown, divHoldings, divSummary, otherIncome, plannedPayments } from '../../../engine/divview';
import { SECTOR_MAP } from '../../../engine/data';
import { COUNTRY_MAP } from '../../../engine/wx/countries';
import type { CountryId } from '../../../engine/wx/types';
import { game, hrefOf, rev, toast } from '../../store';
import { cls, dayLabel, pctPlain, yen } from '../../format';
import { Empty } from '../../components/common';
import { CoLogo } from '../../components/wx/CompanyLogo';
import { HBar } from '../../components/wx/util';
import { FundLogo, YenInput } from '../funds/shared';
import { BarsLegend, MonthBars, monthsLabel, SafetyBadge, STATUS_NAME, StreakBadge, yearMonths } from './shared';

type BK = 'stock' | 'cty' | 'sec';

export function DividendDashboard() {
  rev.value;
  const g = game;
  const hs = divHoldings(g);
  const sum = divSummary(g, hs);
  const year = Math.floor(g.day / 240);
  const rows = yearMonths(g, year);
  const restOfYear = rows.reduce((a, r) => a + r.stock + r.fund, 0);
  const next = plannedPayments(g, 120).slice(0, 8);
  const [bk, setBk] = useState<BK>('stock');
  const parts = breakdown(hs, bk);
  const other = otherIncome(g);
  const goal = g.s.divBook?.goal;
  const [gPer, setGPer] = useState<'month' | 'year'>(goal?.per ?? 'month');
  const [gAmt, setGAmt] = useState(goal?.amt ?? 50_000);
  const goalNow = goal ? (goal.per === 'month' ? sum.monthlyAvg : sum.annual) : 0;
  const goalProg = goal ? Math.min(1, goalNow / goal.amt) : 0;
  const income = hs.filter((h) => h.annual > 0);
  const internal = hs.filter((h) => h.internal);
  // 保有銘柄の最近の配当方針の変更（直近1年）
  const events = hs.filter((h) => h.kind === 'stock').flatMap((h) => {
    const c = g.company(h.id)!;
    return (c.dv?.ev ?? []).filter((e) => e.d >= g.day - 240 && e.k !== 'flat').map((e) => ({ e, c }));
  }).sort((a, b) => b.e.d - a.e.d).slice(0, 8);
  const nameOf = (k: string) => {
    if (bk === 'stock') { const h = hs.find((x) => x.id === k); return h ? h.name : k; }
    if (bk === 'cty') return k === 'mix' ? 'ファンド（複数国）' : COUNTRY_MAP[k as CountryId]?.short ?? k;
    return k === 'fund' ? 'ファンド' : SECTOR_MAP[k as keyof typeof SECTOR_MAP]?.name ?? k;
  };
  const maxPart = parts[0]?.amt ?? 1;
  const saveGoal = (amt: number) => { g.setDivGoal(gPer, amt); toast(amt > 0 ? `配当収入の目標を${gPer === 'month' ? '月' : '年'}${yen(amt)}に設定しました` : '目標を解除しました', 'pos'); };

  return (
    <>
      <div class="page-head">
        <div><h1>配当金管理</h1><p>個別株の配当とファンドの分配金。予想は今の1株配当と保有数からの見込みで、実際に受け取った額（実績）とは分けて表示します</p></div>
        <div class="row wrap">
          <a class="btn" href={hrefOf('/dividend/calendar')}><CalendarClock />カレンダー</a>
          <a class="btn buy" href={hrefOf('/dividend/stocks')}><Gem />高配当株を探す</a>
        </div>
      </div>

      <section class="panel dv-hero" aria-label="年間の受取予想">
        <div class="dv-hero-head">
          <div>
            <div class="small sub">年間の受取予想（税引前）</div>
            <div class="dv-hero-v num">{yen(Math.round(sum.annual))}</div>
            <div class="small sub">月あたり <b class="num">{yen(Math.round(sum.monthlyAvg))}</b>・保有 {income.length}銘柄／本から</div>
          </div>
          {goal ? (
            <div class="dv-goal" aria-label="目標の達成度">
              <div class="small sub">目標 {goal.per === 'month' ? '月' : '年'}{yen(goal.amt)}</div>
              <div class="dv-goal-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(goalProg * 100)}><i style={{ width: `${goalProg * 100}%` }} /></div>
              <div class="small"><b class="num">{Math.round(goalProg * 100)}%</b> 達成{goalProg < 1 && <span class="sub">・あと{goal.per === 'month' ? '月' : '年'}{yen(Math.round(goal.amt - goalNow))}</span>}</div>
            </div>
          ) : <a class="link small" href="#dv-goal"><Flag />収入の目標を決める</a>}
        </div>
        <MonthBars rows={rows} />
        <BarsLegend />
      </section>

      <div class="wx-kpis k8" style={{ marginTop: 12 }}>
        <div class="wx-stat"><span class="l">今月の受取（実績）</span><span class="v num up">{yen(Math.round(sum.thisMonth))}</span><span class="s">このあと予定 {yen(Math.round(sum.thisMonthPlanned))}</span></div>
        <div class="wx-stat"><span class="l">今年の累計（実績）</span><span class="v num">{yen(Math.round(sum.ytd))}</span><span class="s">前年 {yen(Math.round(sum.lastYear))}</span></div>
        <div class="wx-stat"><span class="l">前年同期比</span><span class={cls('v num', sum.yoy === null ? 'mute' : sum.yoy >= 0 ? 'up' : 'down')}>{sum.yoy === null ? '—' : `${sum.yoy >= 0 ? '+' : ''}${(sum.yoy * 100).toFixed(1)}%`}</span><span class="s">{sum.yoy === null ? '前年の記録なし' : '実績どうし'}</span></div>
        <div class="wx-stat"><span class="l">これまでの累計（実績）</span><span class="v num">{yen(Math.round(sum.lifetime))}</span><span class="s">税引前</span></div>
        <div class="wx-stat"><span class="l">ポートフォリオ利回り</span><span class="v num">{pctPlain(sum.portYield, 2)}</span><span class="s">予想÷評価額 {yen(Math.round(sum.value))}</span></div>
        <div class="wx-stat"><span class="l">取得額に対する利回り</span><span class="v num">{pctPlain(sum.yoc, 2)}</span><span class="s">予想÷取得額</span></div>
        <div class="wx-stat"><span class="l">次の受取</span><span class="v num">{sum.next ? yen(sum.next.amt) : '—'}</span><span class="s">{sum.next ? `${dayLabel(sum.next.pay)}・${sum.next.name}` : '予定なし'}</span></div>
        <div class="wx-stat"><span class="l">今年の残り（予想）</span><span class="v num">{yen(Math.round(restOfYear))}</span><span class="s">今年の見込み合計 {yen(Math.round(sum.ytd + restOfYear))}</span></div>
      </div>

      {hs.length === 0 ? (
        <section class="panel" style={{ marginTop: 12 }}>
          <Empty>まだ配当を受け取れる資産がありません。<a class="link" href={hrefOf('/dividend/stocks')}>高配当株式</a>や、<a class="link" href={hrefOf('/funds')}>分配型のファンド</a>（世界高配当株・毎月分配リートなど）を買うと、ここに受取予定が表示されます。</Empty>
        </section>
      ) : (
        <>
          <div class="grid g-12" style={{ marginTop: 12 }}>
            <section class="panel span-7">
              <div class="panel-head"><h2><ListOrdered />次の受取予定</h2><a class="link small" href={hrefOf('/dividend/calendar')}>カレンダーで見る</a></div>
              {next.length === 0 ? <Empty>120日以内の受取予定はありません。</Empty> : (
                <ul class="dv-next">
                  {next.map((p) => (
                    <li>
                      <span class="dv-next-d num">{dayLabel(p.pay).replace(/^\d+年目 /, '')}</span>
                      <span class="dv-next-n">{p.kind === 'fund' ? <FundLogo id={p.id} size={22} /> : <CoLogo c={g.company(p.id)!} size={22} />}<a href={hrefOf(p.kind === 'fund' ? `/fund/${p.id}` : `/stock/${p.id}`)}>{p.name}</a></span>
                      <span class={cls('tag', p.status === 'confirmed' ? 'pos' : p.status === 'declared' ? 'gold' : '')}>{STATUS_NAME[p.status]}</span>
                      <span class="num dv-next-a">{yen(p.amt)}</span>
                    </li>
                  ))}
                </ul>
              )}
              <p class="tiny sub panel-body" style={{ margin: 0 }}>権利確定：権利落ち日を過ぎ、支払日に受け取ることが決まった額。発表済み：今期の1株配当が発表された回。予想：今の年間配当から計算した見込み（減配・増配で変わります）。</p>
            </section>
            <section class="panel span-5" id="dv-goal">
              <div class="panel-head"><h2><Scale />収入の目標とほかの収入</h2></div>
              <div class="panel-body">
                <div class="row wrap" style={{ alignItems: 'flex-end' }}>
                  <span class="seg" role="group" aria-label="目標の期間"><button class={cls(gPer === 'month' && 'on')} aria-pressed={gPer === 'month'} onClick={() => setGPer('month')}>月</button><button class={cls(gPer === 'year' && 'on')} aria-pressed={gPer === 'year'} onClick={() => setGPer('year')}>年</button></span>
                  <div class="grow" style={{ minWidth: 140 }}><YenInput value={gAmt} onChange={setGAmt} label="目標の金額" step={10_000} /></div>
                  <button class="btn buy" onClick={() => saveGoal(gAmt)}>目標にする</button>
                  {goal && <button class="btn ghost" onClick={() => saveGoal(0)}>解除</button>}
                </div>
                <table class="t dv-cmp" style={{ marginTop: 10 }}>
                  <caption class="tiny sub" style={{ textAlign: 'left' }}>1か月あたりの比較</caption>
                  <tbody>
                    {([['配当・分配金（予想）', sum.monthlyAvg, 'gold'], ['給与（額面）', other.salary, ''], ...(CONV_ENABLED ? [['コンビニの利益（直近1か月）', other.store, ''] as [string, number, string]] : []), ['家賃収入（見込み）', other.rent, '']] as [string, number, string][]).map(([k, v, c]) => {
                      const mx = Math.max(1, sum.monthlyAvg, other.salary, Math.abs(other.store), other.rent);
                      return <tr><th scope="row" class="small">{k}</th><td style={{ width: '42%' }}><HBar v={Math.max(0, v)} max={mx} color={c === 'gold' ? 'var(--gold)' : 'var(--blue)'} /></td><td class={cls('num', v < 0 && 'down')}>{yen(Math.round(v))}</td></tr>;
                    })}
                  </tbody>
                </table>
                {sum.monthlyAvg > 0 && other.salary > 0 && <p class="small" style={{ marginTop: 8 }}>配当収入は月給の <b class="num">{((sum.monthlyAvg / other.salary) * 100).toFixed(1)}%</b> です。</p>}
              </div>
            </section>
          </div>

          <div class="grid g-12" style={{ marginTop: 12 }}>
            <section class="panel span-5">
              <div class="panel-head">
                <h2><Layers />内訳（年間予想）</h2>
                <span class="seg" role="group" aria-label="内訳の切り口">
                  {([['stock', '銘柄'], ['cty', '国'], ['sec', '業種']] as [BK, string][]).map(([k, l]) => <button class={cls(bk === k && 'on')} aria-pressed={bk === k} onClick={() => setBk(k)}>{l}</button>)}
                </span>
              </div>
              {parts.length === 0 ? <Empty>受取予想のある資産がありません。</Empty> : (
                <ul class="dv-parts">
                  {parts.slice(0, 10).map((p) => <li><span class="ellipsis">{nameOf(p.k)}</span><HBar v={p.amt} max={maxPart} /><span class="num small">{(p.share * 100).toFixed(1)}%</span><span class="num">{yen(Math.round(p.amt))}</span></li>)}
                </ul>
              )}
              {parts.length > 0 && parts[0].share > 0.3 && <p class="tiny panel-body" style={{ margin: 0, color: 'var(--gold-2)' }}>配当収入の{Math.round(parts[0].share * 100)}%が「{nameOf(parts[0].k)}」に集中しています。減配があると収入が大きく減ります。</p>}
            </section>
            <section class="panel span-7">
              <div class="panel-head"><h2><BellRing />保有銘柄の配当の変更（直近1年）</h2></div>
              {events.length === 0 ? <Empty>直近1年に配当方針の変更はありません。</Empty> : (
                <ul class="dv-events">
                  {events.map(({ e, c }) => (
                    <li class={e.k === 'cut' || e.k === 'stop' ? 'neg' : 'pos'}>
                      <span class="small sub num">{dayLabel(e.d)}</span>
                      <a href={hrefOf(`/stock/${c.id}`)}>{c.name}</a>
                      <span class={cls('tag', e.k === 'cut' || e.k === 'stop' ? 'neg' : 'pos')}>{EV_NAME[e.k]}</span>
                      <span class="small sub">{whyText(e)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <section class="panel" style={{ marginTop: 12 }}>
            <div class="panel-head"><h2><Gem />保有資産の配当・分配</h2><span class="tiny sub">安全性スコアは推定値です</span></div>
            <div class="table-wrap"><table class="t">
              <thead><tr><th>銘柄・ファンド</th><th class="num hide-sm">数量</th><th class="num">年間予想</th><th class="num">利回り</th><th class="num hide-sm">取得額利回り</th><th class="hide-sm">支払月</th><th>安全性</th><th class="hide-sm">連続増配</th></tr></thead>
              <tbody>{hs.map((h) => (
                <tr>
                  <td><a class="row" href={hrefOf(h.kind === 'fund' ? `/fund/${h.id}` : `/stock/${h.id}`)}>{h.kind === 'fund' ? <FundLogo id={h.id} size={22} /> : <CoLogo c={g.company(h.id)!} size={22} />}<span class="ellipsis" style={{ maxWidth: 220 }}>{h.name}</span></a></td>
                  <td class="num hide-sm">{h.kind === 'fund' ? `${h.qty.toLocaleString('ja-JP', { maximumFractionDigits: 2 })}口` : `${h.qty.toLocaleString()}株`}</td>
                  <td class="num">{h.internal ? <span class="mute" title="分配せず、ファンドの中で再投資します">内部で再投資</span> : yen(Math.round(h.annual))}</td>
                  <td class="num">{pctPlain(h.yld, 2)}</td>
                  <td class="num hide-sm">{h.internal ? '—' : pctPlain(h.yoc, 2)}</td>
                  <td class="hide-sm small">{h.internal ? '—' : monthsLabel(h.months)}</td>
                  <td>{h.safety !== undefined ? <SafetyBadge v={h.safety} compact /> : <span class="mute small">ファンド</span>}</td>
                  <td class="hide-sm">{h.streak !== undefined ? <StreakBadge n={h.streak} /> : '—'}</td>
                </tr>
              ))}</tbody>
            </table></div>
            {internal.length > 0 && <p class="tiny sub panel-body" style={{ margin: 0 }}>分配のないファンド（{internal.map((h) => h.name).join('、')}）は、受け取った配当をファンドの中で再投資し、基準価額に反映します。受取予想には含めていません。</p>}
          </section>
        </>
      )}
    </>
  );
}
