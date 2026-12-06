import { useState } from 'preact/hooks';
import { Activity, Award, Banknote, Globe2, LineChart, PieChart, Search, TrendingDown, Users } from 'lucide-preact';
import { AREA_MAP, CONTRACT_MAP, TYPE_MAP } from '../../../engine/conv/data';
import { netProfit, opProfit } from '../../../engine/conv/sim';
import { COST_ITEMS, MONTH_DAYS, YEAR_DAYS, breakEven, byMonth, profitDrivers, profitLadder, rateStore, sumDays, val, type MonthRow } from '../../../engine/conv/report';
import type { DayRecord } from '../../../engine/conv/types';
import { CYCLE6_NAME, convRelated, cycle6 } from '../../../engine/newsMeta';
import { currentStore, game, hrefOf, rev } from '../../store';
import { Empty } from '../../components/common';
import { NewsList } from '../News';
import { cls, pctPlain, short, shortYen, signedYen, tone, yen } from '../../format';
import { ConvShell } from './common';

const pctDelta = (cur: number, prev: number) => (prev ? (cur - prev) / Math.abs(prev) : null);
function Delta({ v, label, inverse }: { v: number | null; label: string; inverse?: boolean }) {
  if (v === null || !Number.isFinite(v)) return <span class="delta sub">{label} —</span>;
  const good = inverse ? v < 0 : v > 0;
  return <span class={cls('delta', Math.abs(v) < 0.0005 ? 'sub' : good ? 'up' : 'down')}>{label} {v > 0 ? '+' : ''}{(v * 100).toFixed(1)}%</span>;
}

/** 売上（棒）と営業利益（折れ線）の推移 */
function TrendChart({ rows, label, daily }: { rows: { rec: DayRecord; key: number }[]; label: (k: number) => string; daily: boolean }) {
  const W = 720, H = 230, padL = 46, padB = 26, padT = 12;
  if (!rows.length) return null;
  const revs = rows.map((r) => r.rec.rev), ops = rows.map((r) => opProfit(r.rec));
  const max = Math.max(1, ...revs, ...ops), min = Math.min(0, ...ops);
  const range = max - min || 1;
  const y = (v: number) => padT + (1 - (v - min) / range) * (H - padT - padB);
  const bw = (W - padL - 6) / rows.length;
  const pts = ops.map((v, i) => `${padL + i * bw + bw / 2},${y(v)}`).join(' ');
  const step = Math.max(1, Math.ceil(rows.length / (daily ? 8 : 13)));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} class="pl-chart" role="img" aria-label={`売上と営業利益の推移（${daily ? '日次' : '月次'}）`}>
      {[0, 0.25, 0.5, 0.75, 1].map((f) => { const v = min + range * f; return <g><line x1={padL - 4} x2={W} y1={y(v)} y2={y(v)} stroke="#1f2a3a" /><text x={padL - 8} y={y(v) + 3} text-anchor="end" class="ax">{short(v)}</text></g>; })}
      <line x1={padL - 4} x2={W} y1={y(0)} y2={y(0)} stroke="#5d6b80" />
      {rows.map((r, i) => <rect x={padL + i * bw + bw * 0.16} y={y(r.rec.rev)} width={bw * 0.68} height={Math.max(0, y(0) - y(r.rec.rev))} rx="2" fill="rgba(242,166,90,0.5)"><title>{label(r.key)} 売上 {yen(Math.round(r.rec.rev))}</title></rect>)}
      <polyline points={pts} fill="none" stroke="var(--up)" stroke-width="2" stroke-linejoin="round" />
      {rows.map((r, i) => <circle cx={padL + i * bw + bw / 2} cy={y(ops[i])} r={daily ? 2.2 : 3.4} fill={ops[i] >= 0 ? 'var(--up)' : 'var(--down)'}><title>{label(r.key)} 営業利益 {signedYen(Math.round(ops[i]))}</title></circle>)}
      {rows.map((r, i) => i % step === 0 && <text x={padL + i * bw + bw / 2} y={H - 8} text-anchor="middle" class="ax">{label(r.key)}</text>)}
    </svg>
  );
}

export function ConvDashboard() {
  rev.value;
  const [scope, setScope] = useState<'chain' | 'store'>('chain');
  const [chart, setChart] = useState<'month' | 'day'>('month');
  const c = game.s.conv;
  const conv = game.conv;
  const st = currentStore();
  const one = scope === 'store' && st ? st : null;
  const hist = one ? one.history : c.chainHistory;
  const stores = one ? [one] : c.stores;
  const openN = Math.max(1, stores.filter((s) => s.open).length);
  const day = game.day;
  const month = Math.floor(day / MONTH_DAYS);
  // 本日（途中経過）
  const today = sumDays(stores.map((s) => s.today));
  // 月ごと
  const months = byMonth(hist, 14);
  const curM: MonthRow | undefined = months.find((m) => m.m === month);
  const lastM = months.find((m) => m.m === month - 1);
  const prevM = months.find((m) => m.m === month - 2);
  const yearAgoM = months.find((m) => m.m === month - 1 - 12);
  // 直近20日（1か月分）・その前の20日・直近1年
  const cur20 = hist.slice(-MONTH_DAYS), prev20 = hist.slice(-MONTH_DAYS * 2, -MONTH_DAYS);
  const t20 = sumDays(cur20), p20 = sumDays(prev20);
  const yearRecs = hist.slice(-YEAR_DAYS);
  const tYear = sumDays(yearRecs);
  const n20 = Math.max(1, cur20.length);
  const be = breakEven(t20, cur20.length);
  const dailySales = t20.rev / n20;
  const opM = opProfit(t20) / n20 * MONTH_DAYS;
  const rating = rateStore(dailySales / openN, opM / openN, c.priceLevel);
  const ladder = profitLadder(t20);
  const drivers = profitDrivers(t20, cur20.length, p20, prev20.length);
  const opChange = prev20.length ? opProfit(t20) / n20 - opProfit(p20) / prev20.length : 0;
  const worse = drivers.filter((d) => d.delta < 0).slice(0, 5), better = drivers.filter((d) => d.delta > 0).reverse().slice(0, 3);
  const maxDrv = Math.max(1, ...drivers.map((d) => Math.abs(d.delta)));
  const costs = COST_ITEMS.map((it) => ({ ...it, v: val(t20, it.key) })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
  const costMax = Math.max(1, ...costs.map((x) => x.v));
  const impact = conv.worldImpact();
  const home = game.s.wx?.countries.find((x) => x.id === 'mizuho');
  const convNews = game.s.news.filter(convRelated).slice(0, 4);
  const alerts = c.alerts.filter((a) => a.tone === 'neg' && (!one || a.storeId === one.id || a.storeId === 0)).slice(0, 5);
  const rows = chart === 'month' ? months.slice(-12).map((m) => ({ rec: m.rec, key: m.m })) : hist.slice(-30).map((r) => ({ rec: r, key: r.d }));
  const loan = stores.reduce((a, s) => a + (s.loan?.bal ?? 0), 0);
  return (
    <ConvShell title="経営ダッシュボード" desc="売上・利益・経費の内訳と、利益が増減した原因をひと目で確認できます" needStore={false}
      actions={<div class="seg">{(['chain', 'store'] as const).map((k) => <button class={cls(scope === k && 'on')} onClick={() => setScope(k)} disabled={k === 'store' && !st} aria-pressed={scope === k}>{k === 'chain' ? '全社' : '選択中の店舗'}</button>)}</div>}>
      {!c.stores.length ? <Empty>まだ店舗がありません。出店すると、ここに経営の数字が表示されます。</Empty> : (
        <div class="stack">
          {/* 主要な数字 */}
          <div class="cd-hero">
            <div class={cls('cd-rate', rating.tone)}>
              <span class="g">{rating.grade}</span>
              <div><div class="tiny sub"><Award size={12} />経営状況の評価{one ? '' : '（1店舗あたり）'}</div><b>{rating.name}</b><p class="tiny sub">{rating.note}</p></div>
            </div>
            <div class="cd-kpis">
              <div class="k main"><span class="label">本日の売上（途中）</span><b class="num">{yen(Math.round(today.rev))}</b><span class="delta sub">客数 {Math.round(today.cust).toLocaleString()}人</span></div>
              <div class="k"><span class="label">月間売上{curM ? `（今月${curM.days}日分）` : ''}</span><b class="num">{shortYen(curM?.rec.rev ?? 0)}</b><Delta v={lastM && prevM ? pctDelta(lastM.rec.rev / lastM.days, prevM.rec.rev / prevM.days) : null} label="前月比" /></div>
              <div class="k"><span class="label">月間営業利益（直近20日）</span><b class={cls('num', tone(opM))}>{signedYen(Math.round(opM))}</b><Delta v={prev20.length ? pctDelta(opProfit(t20) / n20, opProfit(p20) / prev20.length) : null} label="前月比" /></div>
              <div class="k"><span class="label">年間営業利益{yearRecs.length < YEAR_DAYS ? `（${yearRecs.length}日分）` : ''}</span><b class={cls('num', tone(opProfit(tYear)))}>{signedYen(Math.round(opProfit(tYear)))}</b><Delta v={lastM && yearAgoM ? pctDelta(opProfit(lastM.rec) / lastM.days, opProfit(yearAgoM.rec) / yearAgoM.days) : null} label="前年比" /></div>
              <div class="k"><span class="label">営業利益率</span><b class={cls('num', tone(opProfit(t20)))}>{t20.rev ? pctPlain(opProfit(t20) / t20.rev) : '—'}</b><span class="delta sub">粗利率 {t20.rev ? pctPlain((t20.rev - t20.cogs) / t20.rev) : '—'}</span></div>
              <div class="k"><span class="label">客数（1日平均）</span><b class="num">{Math.round(t20.cust / n20).toLocaleString()}人</b><Delta v={prev20.length ? pctDelta(t20.cust / n20, p20.cust / prev20.length) : null} label="前月比" /></div>
              <div class="k"><span class="label">平均客単価</span><b class="num">{t20.cust ? yen(Math.round(t20.rev / t20.cust)) : '—'}</b><Delta v={prev20.length && p20.cust && t20.cust ? pctDelta(t20.rev / t20.cust, p20.rev / p20.cust) : null} label="前月比" /></div>
              <div class="k"><span class="label">損益分岐点（売上/日）</span><b class="num">{Number.isFinite(be.sales) ? shortYen(be.sales) : '—'}</b><span class={cls('delta', be.safety > 0 ? 'up' : 'down')}>{Number.isFinite(be.sales) ? (be.safety >= 0 ? `余裕 ${pctPlain(be.safety)}` : `不足 ${pctPlain(-be.safety)}`) : '粗利が経費を下回る'}</span></div>
            </div>
          </div>
          {!hist.length ? <Empty>まだ締めた営業日がありません。1日経つと、利益と経費の内訳が表示されます。</Empty> : (
            <div class="grid g-12">
              <section class="panel span-8">
                <div class="panel-head"><h2><LineChart />売上・利益の推移</h2>
                  <div class="seg">{(['month', 'day'] as const).map((k) => <button class={cls(chart === k && 'on')} onClick={() => setChart(k)} aria-pressed={chart === k}>{k === 'month' ? '月次（12か月）' : '日次（30日）'}</button>)}</div>
                </div>
                <div class="panel-body">
                  <TrendChart rows={rows} daily={chart === 'day'} label={(k) => (chart === 'month' ? `${(k % 12) + 1}月` : `${(k % MONTH_DAYS) + 1}日`)} />
                  <p class="tiny sub"><span style={{ color: 'var(--warm)' }}>■</span> 売上　<span class="up">●</span> 営業利益（赤は赤字）{chart === 'month' && curM ? '　※今月は途中経過' : ''}</p>
                </div>
              </section>
              <section class="panel span-4">
                <div class="panel-head"><h2><Banknote />利益の段階（直近20日）</h2></div>
                <table class="t cd-ladder"><tbody>
                  <tr><td>売上高</td><td class="num">{yen(Math.round(t20.rev))}</td></tr>
                  <tr><td>売上総利益（粗利）</td><td class="num">{yen(Math.round(ladder.gross))}</td></tr>
                  <tr class="pl-sum"><td>営業利益</td><td class={cls('num', tone(ladder.op))}>{signedYen(Math.round(ladder.op))}</td></tr>
                  <tr><td class="sub">特別損失・営業外収入</td><td class="num sub">{signedYen(Math.round(ladder.pre - ladder.op))}</td></tr>
                  <tr><td>税引前利益</td><td class={cls('num', tone(ladder.pre))}>{signedYen(Math.round(ladder.pre))}</td></tr>
                  <tr><td class="sub">借入の利息</td><td class="num sub">{signedYen(-Math.round(ladder.interest))}</td></tr>
                  <tr><td class="sub">税金{one ? '（全社で月末に計算）' : ''}</td><td class="num sub">{one ? '—' : signedYen(-Math.round(ladder.tax))}</td></tr>
                  <tr class="pl-sum"><td>税引後利益</td><td class={cls('num', tone(ladder.after))}>{signedYen(Math.round(ladder.after))}</td></tr>
                  <tr><td class="sub">減価償却費（現金は出ない）</td><td class="num sub">{signedYen(Math.round(ladder.dep))}</td></tr>
                  <tr><td class="sub">借入の元本返済</td><td class="num sub">{signedYen(-Math.round(ladder.prin))}</td></tr>
                  <tr class="pl-sum"><td>オーナーが受け取れる金額</td><td class={cls('num', tone(ladder.owner))}>{signedYen(Math.round(ladder.owner))}</td></tr>
                </tbody></table>
                <p class="tiny mute panel-body">借入返済後のキャッシュフローです。利息・元本・税金は月末にまとめて支払います{loan > 0 ? `（借入残高 ${shortYen(loan)}）` : ''}{c.lossCarry ? `。繰越欠損 ${shortYen(c.lossCarry)} は今後の黒字から差し引かれます` : ''}。</p>
              </section>

              <section class="panel span-6">
                <div class="panel-head"><h2><PieChart />経費の内訳（直近20日）</h2><span class="tiny sub">売上比</span></div>
                <div class="panel-body cd-costs">
                  {costs.map((x) => (
                    <div class="cd-cost">
                      <span class="l"><i style={{ background: x.color }} />{x.label}{x.key === 'wages' && val(t20, 'night') > 0 ? <span class="tiny sub">（うち深夜手当 {shortYen(val(t20, 'night'))}）</span> : null}</span>
                      <span class="bar"><i style={{ width: `${(x.v / costMax) * 100}%`, background: x.color }} /></span>
                      <span class="num v">{shortYen(x.v)}</span><span class="num tiny sub p">{t20.rev ? pctPlain(x.v / t20.rev) : ''}</span>
                    </div>
                  ))}
                  {val(t20, 'hq') > 0 && <p class="tiny sub" style={{ marginTop: 6 }}>本部の負担（光熱費の{Math.round((one ? conv.contractOf(one).utilHq : 0.8) * 100)}%・廃棄の一部）：{shortYen(val(t20, 'hq'))}。上の金額は本部負担を引いた後の実際の負担額です（二重には数えていません）。</p>}
                </div>
              </section>

              <section class="panel span-6">
                <div class="panel-head"><h2><TrendingDown />利益が変わった原因</h2><span class={cls('tiny num', tone(opChange))}>営業利益 {signedYen(Math.round(opChange))}/日</span></div>
                <div class="panel-body">
                  {prev20.length < 5 ? <p class="small sub">比べる期間（その前の20日）のデータがまだ足りません。</p> : (
                    <>
                      <p class="small sub" style={{ marginBottom: 8 }}>直近20日と、その前の20日を1日あたりで比べています。</p>
                      {worse.length === 0 && <p class="small up">利益を減らした大きな要因はありません。</p>}
                      {worse.map((d) => (
                        <div class="cd-drv neg"><div class="h"><b>{d.label}</b><span class="num down">{signedYen(Math.round(d.delta))}/日</span></div><span class="bar"><i style={{ width: `${(Math.abs(d.delta) / maxDrv) * 100}%` }} /></span><p class="tiny sub">{d.hint}</p></div>
                      ))}
                      {better.map((d) => (
                        <div class="cd-drv pos"><div class="h"><b>{d.label}</b><span class="num up">{signedYen(Math.round(d.delta))}/日</span></div><span class="bar"><i style={{ width: `${(Math.abs(d.delta) / maxDrv) * 100}%` }} /></span><p class="tiny sub">{d.hint}</p></div>
                      ))}
                    </>
                  )}
                  {alerts.length > 0 && <div class="cd-alerts"><div class="tiny sub"><Search size={12} />最近あった出来事</div>{alerts.map((a) => <p class="small">・{a.text}</p>)}</div>}
                </div>
              </section>

              <section class="panel span-6">
                <div class="panel-head"><h2><Globe2 />世界経済・景気による影響</h2>{home && <span class="tag">{CYCLE6_NAME[cycle6(home.phase)]}</span>}</div>
                <div class="panel-body">
                  <div class="cd-impact">
                    {impact.map((x) => {
                      const good = x.kind === 'traffic' ? x.pct > 0 : x.pct < 0;
                      return (
                        <div class="cd-imp">
                          <span class="l"><b>{x.label}</b><span class="tiny sub">{x.kind === 'traffic' ? '来店客数' : x.kind === 'cost' ? '仕入れ原価' : '経費'}・{x.note}</span></span>
                          <span class={cls('num', Math.abs(x.pct) < 0.05 ? 'sub' : good ? 'up' : 'down')}>{x.pct > 0 ? '+' : ''}{x.pct.toFixed(1)}%</span>
                        </div>
                      );
                    })}
                  </div>
                  <p class="tiny mute" style={{ marginTop: 6 }}>中立（影響なし）を0%とした目安です。物価 {((c.priceLevel - 1) * 100).toFixed(0)}%・賃金 {((c.wageLevel - 1) * 100).toFixed(0)}%（ゲーム開始からの累計）は販売価格と人件費に反映されています。</p>
                  {convNews.length > 0 && <div style={{ margin: '8px -14px -12px' }}><NewsList items={convNews} compact /></div>}
                  <p class="tiny" style={{ marginTop: 12 }}><a class="cr-link" href={hrefOf('/news')}>経済ニュースをすべて見る</a></p>
                </div>
              </section>

              <section class="panel span-6">
                <div class="panel-head"><h2><Users />店舗ごとの成績（直近20日・月換算）</h2></div>
                <div class="cd-stores">
                  {c.stores.map((s) => {
                    const h = s.history.slice(-MONTH_DAYS), t = sumDays(h), n = Math.max(1, h.length);
                    const r = rateStore(t.rev / n, opProfit(t) / n * MONTH_DAYS, c.priceLevel);
                    return (
                      <div class={cls('cd-store', !s.open && 'closed')}>
                        <span class={cls('g', r.tone)}>{s.open ? r.grade : '休'}</span>
                        <div class="n"><b>{s.name}</b><span class="tiny sub">{TYPE_MAP[s.type].name}・{AREA_MAP[s.area].name}・{CONTRACT_MAP[s.contract ?? 'A'].short}タイプ{s.loan ? `・借入 ${shortYen(s.loan.bal)}` : ''}</span>{(s.lossDays ?? 0) >= 60 && <span class="tiny down">赤字が{s.lossDays}日続いています（180日で営業停止）</span>}</div>
                        <div class="v"><span class="tiny sub">日販</span><b class="num">{shortYen(t.rev / n)}</b></div>
                        <div class="v"><span class="tiny sub">月間営業利益</span><b class={cls('num', tone(opProfit(t)))}>{signedYen(Math.round(opProfit(t) / n * MONTH_DAYS))}</b></div>
                      </div>
                    );
                  })}
                </div>
                <p class="tiny mute panel-body"><Activity size={12} /> 評価の目安（1日の売上）：D 35万円未満／C 35〜50万円／B 50〜70万円／A 70〜100万円／S 100万円以上。税引前利益 {signedYen(Math.round(netProfit(t20)))}（直近20日）。</p>
              </section>
            </div>
          )}
        </div>
      )}
    </ConvShell>
  );
}
