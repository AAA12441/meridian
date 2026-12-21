// 世界経済ダッシュボード
import { useState } from 'preact/hooks';
import { Activity, ArrowLeftRight, ArrowRight, CalendarClock, Factory, Gem, Globe, Map as MapIcon, Newspaper, Trophy, Zap } from 'lucide-preact';
import { COMMODITY_DEFS, COUNTRY_MAP, HOME, INDUSTRY_MAP, MEDIA, RESERVE, STAGE_NAME, nominalGdp } from '../../../engine/wx';
import { SCENARIOS } from '../../../engine/wx/scenarios';
import type { CalendarItem, CountryId } from '../../../engine/wx/types';
import { game, hrefOf, navigate, rev } from '../../store';
import { cls, dayLabel, yen } from '../../format';
import { Empty, isMobile } from '../../components/common';
import { SeriesChart } from '../../components/charts';
import { WorldMap } from '../../components/wx/WorldMap';
import { MAP_MODES, type MapMode } from '../../components/wx/mapModes';
import { CountryLink, HBar, Level, MiniLine, PhaseTag, Stat, cho, cpx, fxv, lagValue, pp, relDay, sp, sr, toneOf } from '../../components/wx/util';
import { Flag } from '../../components/wx/Flag';
import { NewsList } from '../News';
import { OutlookPanel, RiskPanel } from './MacroPanels';
import { isSimple } from '../../display';
import { SimpleFold } from '../../components/SimpleFold';
import { WorldSummaryPanel } from '../simple/Hub';

const MAJOR: CountryId[] = ['armelia', 'huaron', 'mizuho', 'eisen', 'indra', 'albion', 'lumiere', 'hanseong'];
const KEY_COMMS = ['crude', 'gold', 'copper', 'natgas', 'wheat', 'lithium'] as const;

export function WorldDashboard() {
  rev.value;
  const wx = game.wx;
  const w = wx.w;
  const st = wx.worldStats();
  const day = game.day;
  const [mode, setMode] = useState<MapMode>('growth');
  const wh = w.world.hist;
  const prevQ = wh.length ? wh[wh.length - 1] : null;
  const stkSpark = [...wh.map((x) => x.stk), st.stk];
  const scen = SCENARIOS.find((x) => x.id === w.scenario);
  const ranked = [...w.countries].sort((a, b) => b.growth - a.growth);
  const byGdp = [...w.countries].sort((a, b) => nominalGdp(b) - nominalGdp(a));
  const maxGdp = nominalGdp(byGdp[0]);
  const maxG = Math.max(...ranked.map((c) => Math.abs(c.growth)), 1);
  const inds = [...w.inds].sort((a, b) => b.g - a.g);
  const indShow = [...inds.slice(0, 6), ...inds.slice(-4)];
  const maxIg = Math.max(...indShow.map((s) => Math.abs(s.g)), 1);
  const news = game.s.news.filter((n) => n.kind === 'world' && n.importance >= 2).slice(0, 8);
  const cal = wx.calendar(day, 30);
  const active = w.events.filter((e) => !e.ended).sort((a, b) => b.importance - a.importance || b.level - a.level);
  const fxRows = (['armelia', 'huaron', 'eisen', 'albion', 'lumiere', 'indra', 'hanseong', 'ocia'] as CountryId[]).map((id) => wx.country(id));
  const yearStk = lagValue(wh, day, 240);

  return (
    <>
      <div class="page-head">
        <div>
          <h1>世界経済</h1>
          <p>{dayLabel(day)}・{w.countries.length}か国の景気・物価・金利・市場{scen ? `・シナリオ「${scen.name}」` : ''}</p>
        </div>
        <div class="wx-masthead"><Newspaper /><span>{MEDIA}</span></div>
      </div>

      {isSimple() && <WorldSummaryPanel />}
      <div class="wx-kpis k8">
        <Stat label="世界GDP（名目）" value={cho(st.gdp)} sub={<>円換算・{w.countries.length}か国計</>} />
        <Stat label="実質成長率" value={sp(st.growth)} tone={toneOf(st.growth - 1)} sub={prevQ ? <>前四半期 {sp(prevQ.g)}</> : 'GDP加重平均'} spark={wh.length >= 2 && <MiniLine data={[...wh.map((x) => x.g), st.growth]} w={64} h={22} color="var(--gold)" />} />
        <Stat label="インフレ率" value={pp(st.infl)} tone={st.infl > 4 ? 'down' : ''} sub={prevQ ? <>前四半期 {pp(prevQ.inf)}</> : '前年比'} spark={wh.length >= 2 && <MiniLine data={[...wh.map((x) => x.inf), st.infl]} w={64} h={22} color="var(--blue)" />} />
        <Stat label="平均政策金利" value={pp(st.rate, 2)} sub={prevQ ? <>前四半期 {pp(prevQ.rate, 2)}</> : 'GDP加重平均'} />
        <Stat label="失業率" value={pp(st.unemp)} sub={prevQ ? <>前四半期 {pp(prevQ.u)}</> : 'GDP加重平均'} />
        <Stat label="世界株価指数" value={st.stk.toFixed(1)} tone={toneOf(st.stk - (yearStk?.stk ?? wh[0]?.stk ?? 1000))} sub={<>{yearStk ? '1年' : '開始来'} {sr(st.stk / (yearStk?.stk ?? wh[0]?.stk ?? 1000) - 1)}・高値 {w.world.stkHigh.toFixed(0)}</>} spark={wh.length >= 2 && <MiniLine data={stkSpark} w={64} h={22} />} />
        <Stat label="市場センチメント" value={st.senti > 0.3 ? '強気' : st.senti > 0.08 ? 'やや強気' : st.senti < -0.3 ? '弱気' : st.senti < -0.08 ? 'やや弱気' : '中立'} tone={toneOf(st.senti, 0.08)} sub={<span class="wx-senti"><i style={{ left: `${(Math.max(-1, Math.min(1, st.senti)) + 1) * 50}%` }} /></span>} />
        <Stat label="地政学リスク" value={st.tension > 0.6 ? '高い' : st.tension > 0.35 ? 'やや高い' : '落ち着いている'} tone={st.tension > 0.6 ? 'down' : ''} sub={<Level v={st.tension} tone={st.tension > 0.6 ? 'neg' : 'neu'} />} />
      </div>
      <SimpleFold id="world-detail" title="世界地図・各国・為替・資源・産業の詳しい状況" sub="地図・主要国の景気・為替・資源価格・産業・経済カレンダー">

      <div class="grid g-12">
        {!isMobile.value ? (
          <section class="panel span-8">
            <div class="panel-head">
              <h2><Globe />世界地図</h2>
              <div class="row" style={{ gap: 6 }}>
                <div class="seg" role="group" aria-label="地図の表示">
                  {(['growth', 'infl', 'stock', 'crisis'] as MapMode[]).map((m) => <button class={cls(mode === m && 'on')} onClick={() => setMode(m)} aria-pressed={mode === m}>{MAP_MODES.find((x) => x.id === m)!.short}</button>)}
                </div>
                <a class="btn sm ghost" href={hrefOf('/world/map')}><MapIcon />全画面</a>
              </div>
            </div>
            <div class="panel-body flush"><WorldMap mode={mode} compact onSelect={(id) => navigate(`/world/country/${id}`)} /></div>
          </section>
        ) : (
          <a class="panel span-12 wx-maplink" href={hrefOf('/world/map')}><MapIcon /><div><b>世界地図を開く</b><div class="tiny sub">GDP・成長率・物価・貿易ルート・資源など15の表示</div></div><ArrowRight /></a>
        )}
        <section class="panel span-4">
          <div class="panel-head"><h2><Activity />主要国の景気</h2><span class="tiny sub">成長・物価は直近の公表値</span></div>
          <table class="t wx-t">
            <tbody>
              {MAJOR.map((id) => { const c = wx.country(id); const ps = w.pub?.[id]?.stats; const g = ps?.gdp?.v ?? c.growth, inf = ps?.cpi?.v ?? c.infl; return (
                <tr class="click" onClick={() => navigate(`/world/country/${id}`)}>
                  <td><CountryLink id={id} /></td>
                  <td><PhaseTag p={c.phase} small /></td>
                  <td class={cls('num', toneOf(g - 1))}>{sp(g)}</td>
                  <td class={cls('num', inf > 4 ? 'down' : '')}>{pp(inf)}</td>
                  <td class="num sub">{pp(c.rate, 2)}</td>
                </tr>
              ); })}
            </tbody>
          </table>
        </section>

        <OutlookPanel />
        <RiskPanel ids={MAJOR} />

        <section class="panel span-4">
          <div class="panel-head"><h2><Globe />世界株価指数</h2><span class="tiny sub">22か国の株価（円換算・GDP加重）</span></div>
          <div class="panel-body" style={{ paddingTop: 6 }}>
            {wh.length >= 2
              ? <SeriesChart series={[{ name: '世界株価指数', color: '#d1a954', area: true, data: [...wh.map((x) => ({ d: x.d, v: x.stk })), { d: day, v: Math.round(st.stk * 10) / 10 }] }]} height={190} fmt={(v) => v.toFixed(0)} />
              : <Empty>四半期ごとに記録します（次回 {relDay(day + (60 - (day % 60)))}）。現在 {st.stk.toFixed(1)}</Empty>}
          </div>
        </section>
        <section class="panel span-4">
          <div class="panel-head"><h2><Trophy />成長率ランキング</h2><span class="tiny sub">実質・年率</span></div>
          <ol class="wx-rank">
            {[...ranked.slice(0, 7), ...ranked.slice(-3)].map((c, i) => (
              <li class={cls(i === 7 && 'gap')} onClick={() => navigate(`/world/country/${c.id}`)}>
                <span class="rk num">{i < 7 ? i + 1 : ranked.length - (9 - i)}</span>
                <CountryLink id={c.id} />
                <HBar v={c.growth} max={maxG} signed />
                <span class={cls('num', toneOf(c.growth))}>{sp(c.growth)}</span>
              </li>
            ))}
          </ol>
        </section>
        <section class="panel span-4">
          <div class="panel-head"><h2><Trophy />GDPランキング</h2><span class="tiny sub">名目・円換算</span></div>
          <ol class="wx-rank">
            {byGdp.slice(0, 10).map((c, i) => (
              <li onClick={() => navigate(`/world/country/${c.id}`)}>
                <span class="rk num">{i + 1}</span>
                <CountryLink id={c.id} />
                <HBar v={nominalGdp(c)} max={maxGdp} color={c.id === HOME ? 'var(--gold)' : 'var(--blue)'} />
                <span class="num">{cho(nominalGdp(c))}</span>
              </li>
            ))}
          </ol>
        </section>

        <section class="panel span-4">
          <div class="panel-head"><h2><Factory />産業の需要成長</h2><a class="link" href={hrefOf('/world/industries')}>産業分析<ArrowRight /></a></div>
          <ol class="wx-rank">
            {indShow.map((s, i) => (
              <li class={cls(i === 6 && 'gap')} onClick={() => navigate(`/world/industry/${s.id}`)}>
                <span class="nm ellipsis">{INDUSTRY_MAP[s.id].name}</span>
                <span class="tiny sub stg">{STAGE_NAME[s.stage]}</span>
                <HBar v={s.g} max={maxIg} signed />
                <span class={cls('num', toneOf(s.g))}>{sp(s.g)}</span>
              </li>
            ))}
          </ol>
        </section>
        <section class="panel span-4">
          <div class="panel-head"><h2><Gem />主要商品</h2><a class="link" href={hrefOf('/world/commodities')}>商品市場<ArrowRight /></a></div>
          <table class="t wx-t">
            <thead><tr><th>品目</th><th class="num">米ドル</th><th class="num hide-sm">円</th><th class="num">前日比</th><th class="hide-sm" /></tr></thead>
            <tbody>
              {KEY_COMMS.map((id) => { const c = wx.commodity(id); const d = COMMODITY_DEFS.find((x) => x.id === id)!; const ch = c.price / c.prev - 1; return (
                <tr class="click" onClick={() => navigate('/world/commodities')}>
                  <td><b>{d.name}</b><span class="tiny sub">／{d.unit}</span></td>
                  <td class="num">{cpx(c.price)}</td>
                  <td class="num sub hide-sm">{yen(wx.commodityYen(id), wx.commodityYen(id) < 1000 ? 1 : 0)}</td>
                  <td class={cls('num', toneOf(ch))}>{sr(ch, 2)}</td>
                  <td class="hide-sm"><MiniLine data={c.hist.slice(-48).map((x) => x.p).concat(c.price)} w={56} h={18} fill={false} /></td>
                </tr>
              ); })}
            </tbody>
          </table>
        </section>
        <section class="panel span-4">
          <div class="panel-head"><h2><ArrowLeftRight />為替（対円）</h2><a class="link" href={hrefOf('/world/fx')}>為替市場<ArrowRight /></a></div>
          <table class="t wx-t">
            <thead><tr><th>通貨</th><th class="num">1単位</th><th class="num">前日比</th><th class="num hide-sm">1年</th></tr></thead>
            <tbody>
              {fxRows.map((c) => { const d = COUNTRY_MAP[c.id]; const ch = c.fx / c.fxPrev - 1; const y = lagValue(c.hist, day, 240) ?? c.hist[0]; return (
                <tr class="click" onClick={() => navigate('/world/fx')}>
                  <td><span class="row" style={{ gap: 6 }}><Flag spec={d.flag} size={16} /><span>{d.ccy.name}</span>{c.id === RESERVE && <span class="tag gold">基軸</span>}</span></td>
                  <td class="num">{fxv(c.fx)}円</td>
                  <td class={cls('num', toneOf(ch))}>{sr(ch, 2)}</td>
                  <td class={cls('num hide-sm', y ? toneOf(c.fx / y.fx - 1) : 'sub')}>{y ? sr(c.fx / y.fx - 1) : '—'}</td>
                </tr>
              ); })}
            </tbody>
          </table>
        </section>

        <section class="panel span-6">
          <div class="panel-head"><h2><Newspaper />世界の重要ニュース</h2><a class="link" href={hrefOf('/news')}>すべて<ArrowRight /></a></div>
          {news.length ? <NewsList items={news} compact /> : <Empty>まだ重要な国際ニュースはありません。</Empty>}
        </section>
        <section class="panel span-3">
          <div class="panel-head"><h2><Zap />進行中の出来事</h2><span class="tiny sub">{active.length}件</span></div>
          {active.length ? (
            <ul class="wx-events">
              {active.slice(0, 8).map((e) => (
                <li>
                  <div class="row between"><b class={cls(e.dir > 0 ? 'up' : 'down')}>{e.name}</b>{e.importance >= 3 && <span class="tag gold">重大</span>}</div>
                  <div class="tiny sub">{e.country ? <CountryLink id={e.country} size={13} /> : '世界全体'}・{day - e.day}日経過</div>
                  <div class="row" style={{ gap: 6 }}><Level v={e.level} tone={e.dir > 0 ? 'pos' : 'neg'} /><span class="tiny sub num">影響 {Math.round(e.level * 100)}%</span></div>
                </li>
              ))}
            </ul>
          ) : <Empty>大きな出来事は起きていません。</Empty>}
        </section>
        <section class="panel span-3">
          <div class="panel-head"><h2><CalendarClock />今後30日の予定</h2><a class="link" href={hrefOf('/calendar')}>カレンダー<ArrowRight /></a></div>
          {cal.length ? <CalList items={cal.slice(0, 8)} /> : <Empty>予定はありません。</Empty>}
        </section>
      </div>
      </SimpleFold>
    </>
  );
}

export function CalList({ items }: { items: CalendarItem[] }) {
  return (
    <ul class="wx-cal">
      {items.map((it) => (
        <li class={cls(it.importance >= 2 && 'imp')}>
          <span class="d num">{relDay(it.d)}</span>
          <span class="b">
            <span class="t">{it.country && <Flag spec={COUNTRY_MAP[it.country].flag} size={14} />}{it.title}</span>
            {it.forecast && <span class="tiny sub">{it.forecast}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}
