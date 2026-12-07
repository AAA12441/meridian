// 年次経済レポート
import { CONV_ENABLED } from '../../../engine/features';
import { useState } from 'preact/hooks';
import { Building2, FileBarChart, Globe, Factory, User, Zap } from 'lucide-preact';
import { INDUSTRY_MAP, MEDIA } from '../../../engine/wx';
import type { AnnualReport } from '../../../engine/wx/types';
import { game, hrefOf, rev } from '../../store';
import { cls, shortYen, signedYen, yen } from '../../format';
import { Empty } from '../../components/common';
import { CountryLink, HBar, Stat, relDay, sp, toneOf } from '../../components/wx/util';

export function ReportPage() {
  rev.value;
  const w = game.wx.w;
  const reps = w.reports;
  const [idx, setIdx] = useState(reps.length - 1);
  if (!reps.length) {
    const next = (w.yearStart?.day ?? w.start) + 240;
    return (
      <>
        <div class="page-head"><div><h1>年次経済レポート</h1><p>{MEDIA}が1年ごとに世界経済とあなたの成績をまとめます</p></div></div>
        <section class="panel"><Empty><FileBarChart size={28} style={{ opacity: 0.6 }} /><br />最初のレポートはゲーム内で1年が経つと届きます（{relDay(next)}）。<br />世界の成長率・物価・株価、伸びた国と産業、あなたの資産の増減を市場平均と比べて振り返れます。</Empty></section>
      </>
    );
  }
  const r: AnnualReport = reps[Math.max(0, Math.min(reps.length - 1, idx))];
  const p = r.player;
  const maxG = Math.max(...[...r.best, ...r.worst].map((x) => Math.abs(x.g)), 1);
  const maxI = Math.max(...[...r.indUp, ...r.indDown].map((x) => Math.abs(x.g)), 1);
  const maxCap = Math.max(...r.topCaps.map((x) => x.cap), 1);
  const beat = p.ret - p.benchmark;
  return (
    <>
      <div class="page-head">
        <div><h1>年次経済レポート</h1><p>{MEDIA}・{r.year}年目（{reps.length}冊）</p></div>
        <div class="chips">{reps.map((x, i) => <button class={cls('chip', reps.indexOf(r) === i && 'on')} onClick={() => setIdx(i)}>{x.year}年目</button>)}</div>
      </div>
      <section class="panel wx-report-lead">
        <div class="panel-body">
          <div class="tiny gold">ANNUAL REPORT・{r.year}年目</div>
          <p class="lead">{r.summary}</p>
        </div>
      </section>
      <div class="wx-kpis">
        <Stat label="世界の成長率" value={sp(r.worldGrowth)} tone={toneOf(r.worldGrowth - 1)} />
        <Stat label="世界のインフレ率" value={`${r.worldInfl.toFixed(1)}%`} tone={r.worldInfl > 4 ? 'down' : ''} />
        <Stat label="世界の株価" value={sp(r.worldStock)} tone={toneOf(r.worldStock)} />
        <Stat label="世界の住宅価格" value={sp(r.worldHousing)} tone={toneOf(r.worldHousing)} />
      </div>
      <div class="grid g-12">
        <section class="panel span-6">
          <div class="panel-head"><h2><User />あなたの成績</h2><span class={cls('tag', beat >= 0 ? 'pos' : 'neg')}>市場平均を{beat >= 0 ? '上回る' : '下回る'}</span></div>
          <div class="panel-body">
            <div class="wx-vs">
              <div><span class="l">純資産の増減</span><b class={cls('num', toneOf(p.ret))}>{sp(p.ret)}</b><HBar v={p.ret} max={Math.max(Math.abs(p.ret), Math.abs(p.benchmark), 5)} signed /></div>
              <div><span class="l">国内株価指数</span><b class={cls('num', toneOf(p.benchmark))}>{sp(p.benchmark)}</b><HBar v={p.benchmark} max={Math.max(Math.abs(p.ret), Math.abs(p.benchmark), 5)} signed /></div>
              <div><span class="l">物価調整後（実質）</span><b class={cls('num', toneOf(p.real))}>{sp(p.real)}</b><span class="tiny sub">国内インフレ {p.homeInfl.toFixed(1)}%</span></div>
            </div>
            <dl class="dl" style={{ marginTop: 10 }}>
              <div><dt>年初の純資産</dt><dd>{yen(p.start)}</dd></div>
              <div><dt>年末の純資産</dt><dd>{yen(p.end)}</dd></div>
              <div><dt>株式の損益</dt><dd class={toneOf(p.stockRet)}>{signedYen(p.stockRet)}</dd></div>
              {CONV_ENABLED && <div><dt>コンビニ事業</dt><dd class={toneOf(p.bizProfit)}>{signedYen(p.bizProfit)}</dd></div>}
              <div><dt>不動産</dt><dd class={toneOf(p.estateProfit)}>{signedYen(p.estateProfit)}</dd></div>
              <div><dt>市場平均との差</dt><dd class={toneOf(beat)}>{beat >= 0 ? '+' : '−'}{Math.abs(beat).toFixed(1)}pt</dd></div>
            </dl>
          </div>
        </section>
        <section class="panel span-6">
          <div class="panel-head"><h2><Globe />国別の成長率</h2><span class="tiny sub">実質GDP・前年比</span></div>
          <div class="panel-body">
            <div class="tiny sub">最も成長した国</div>
            <ul class="wx-bars">{r.best.map((x) => <li><CountryLink id={x.id} /><HBar v={x.g} max={maxG} signed /><span class={cls('num', toneOf(x.g))}>{sp(x.g)}</span></li>)}</ul>
            <div class="tiny sub" style={{ marginTop: 10 }}>最も落ち込んだ国</div>
            <ul class="wx-bars">{r.worst.map((x) => <li><CountryLink id={x.id} /><HBar v={x.g} max={maxG} signed /><span class={cls('num', toneOf(x.g))}>{sp(x.g)}</span></li>)}</ul>
          </div>
        </section>
        <section class="panel span-4">
          <div class="panel-head"><h2><Factory />産業の伸び</h2><span class="tiny sub">産業規模の前年比</span></div>
          <div class="panel-body">
            <ul class="wx-bars">
              {[...r.indUp, ...r.indDown].map((x, i) => <li class={cls(i === r.indUp.length && 'gap')}><a href={hrefOf(`/world/industry/${x.id}`)}>{INDUSTRY_MAP[x.id].name}</a><HBar v={x.g} max={maxI} signed /><span class={cls('num', toneOf(x.g))}>{sp(x.g)}</span></li>)}
            </ul>
          </div>
        </section>
        <section class="panel span-4">
          <div class="panel-head"><h2><Building2 />時価総額ランキング</h2><span class="tiny sub">年末時点</span></div>
          <ol class="wx-rank">
            {r.topCaps.map((x, i) => (
              <li onClick={() => game.company(x.id) && (location.hash = hrefOf(`/stock/${x.id}`))}>
                <span class="rk num">{i + 1}</span><span class="nm ellipsis">{x.name}</span><HBar v={x.cap} max={maxCap} color="var(--gold)" /><span class="num">{shortYen(x.cap)}</span>
              </li>
            ))}
          </ol>
        </section>
        <section class="panel span-4">
          <div class="panel-head"><h2><Zap />この年の主な出来事</h2></div>
          {r.events.length ? <ul class="wx-plain">{r.events.map((e) => <li>{e}</li>)}</ul> : <Empty>大きな出来事のない穏やかな一年でした。</Empty>}
        </section>
      </div>
    </>
  );
}
