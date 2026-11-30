// 為替市場：全通貨の対円レート
import { useState } from 'preact/hooks';
import { ArrowLeftRight, Info, LineChart } from 'lucide-preact';
import { COUNTRY_DEFS, COUNTRY_MAP, HOME, RESERVE } from '../../../engine/wx';
import { ratingLabel } from '../../../engine/wx/model';
import type { CountryId } from '../../../engine/wx/types';
import { game, hrefOf, rev } from '../../store';
import { cls } from '../../format';
import { Empty } from '../../components/common';
import { SeriesChart } from '../../components/charts';
import { Flag } from '../../components/wx/Flag';
import { MiniLine, Stat, fxv, lagValue, pp, relDay, sr, toneOf } from '../../components/wx/util';

export function FxPage() {
  rev.value;
  const wx = game.wx;
  const day = game.day;
  const [sel, setSel] = useState<CountryId>(RESERVE);
  const home = wx.country(HOME);
  const rows = COUNTRY_DEFS.filter((d) => d.id !== HOME).map((d) => {
    const c = wx.country(d.id);
    const y = lagValue(c.hist, day, 240);
    const q = lagValue(c.hist, day, 60) ?? c.hist[c.hist.length - 1];
    return { d, c, day1: c.fx / c.fxPrev - 1, y1: y ? c.fx / y.fx - 1 : null, ytd: c.hist.length ? c.fx / c.hist[0].fx - 1 : null, q1: q ? c.fx / q.fx - 1 : null };
  });
  const c = wx.country(sel);
  const d = COUNTRY_MAP[sel];
  const r = rows.find((x) => x.d.id === sel)!;
  const ppp = c.fx / c.fxPpp;
  const data = [...c.hist.map((h) => ({ d: h.d, v: h.fx })), { d: day, v: c.fx }];
  return (
    <>
      <div class="page-head"><div><h1>為替市場</h1><p>{rows.length}通貨の対円レート。表示は「現地通貨1単位＝何円」です。外貨そのものの売買はなく、為替は海外株の円換算に反映されます</p></div></div>
      <div class="wx-note"><Info /><span>レートが<b class="up">上がる</b>と、その通貨が高く<b>円安</b>。<b class="down">下がる</b>と円高です。海外株の円建て株価は、現地の株価と為替の両方で動きます。</span></div>
      <div class="grid g-12">
        <section class="panel span-7">
          <div class="panel-head"><h2><ArrowLeftRight />通貨一覧</h2><span class="tiny sub">行を選ぶとチャートを表示</span></div>
          <div class="table-wrap">
            <table class="t">
              <thead><tr><th>通貨</th><th class="num">1単位</th><th class="num">前日比</th><th class="num">1年</th><th class="num hide-sm">政策金利</th><th class="num hide-sm">物価</th><th class="num hide-sm">格付け</th><th class="hide-sm" /></tr></thead>
              <tbody>
                {rows.map((x) => (
                  <tr class={cls('click', sel === x.d.id && 'sel')} onClick={() => setSel(x.d.id)}>
                    <td><span class="row" style={{ gap: 8 }}><Flag spec={x.d.flag} size={18} /><span><b>{x.d.ccy.name}</b><span class="tiny sub mono hide-sm"> {x.d.ccy.code}</span><div class="tiny sub">{x.d.short}{x.d.id === RESERVE ? '・基軸通貨' : ''}</div></span></span></td>
                    <td class="num">{fxv(x.c.fx)}円</td>
                    <td class={cls('num', toneOf(x.day1))}>{sr(x.day1, 2)}</td>
                    <td class={cls('num', x.y1 === null ? 'sub' : toneOf(x.y1))}>{x.y1 === null ? (x.ytd === null ? '—' : <span title="記録の開始から">{sr(x.ytd)}*</span>) : sr(x.y1)}</td>
                    <td class="num hide-sm">{pp(x.c.rate, 2)}</td>
                    <td class={cls('num hide-sm', x.c.infl > 6 ? 'down' : '')}>{pp(x.c.infl)}</td>
                    <td class="num hide-sm">{ratingLabel(x.c)}</td>
                    <td class="hide-sm"><MiniLine data={[...x.c.hist.map((h) => h.fx), x.c.fx]} w={60} h={18} fill={false} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p class="tiny mute panel-body">* 記録が1年に満たない通貨は、記録の開始からの変化です。前日比は本日の取引開始からの変化です。</p>
        </section>
        <section class="panel span-5 wx-sticky">
          <div class="panel-head"><h2><Flag spec={d.flag} size={20} />{d.ccy.name}／円</h2><a class="link" href={hrefOf(`/world/country/${sel}`)}>{d.short}の詳細</a></div>
          <div class="wx-metrics three">
            <Stat label="1単位" value={`${fxv(c.fx)}円`} sub={<span class={toneOf(r.day1)}>{sr(r.day1, 2)}</span>} />
            <Stat label="1万円で" value={`${(10000 / c.fx).toLocaleString('ja-JP', { maximumFractionDigits: c.fx > 50 ? 2 : 0 })}`} sub={d.ccy.name} />
            <Stat label="購買力平価" value={`${(ppp * 100).toFixed(0)}%`} tone={ppp > 1.15 ? 'down' : ppp < 0.87 ? 'up' : ''} sub={ppp > 1.1 ? '通貨が割高' : ppp < 0.9 ? '通貨が割安' : 'おおむね適正'} />
            <Stat label="金利差（対円）" value={`${c.rate - home.rate >= 0 ? '+' : ''}${(c.rate - home.rate).toFixed(2)}%`} sub="高いほど通貨が買われやすい" />
            <Stat label="インフレ率" value={pp(c.infl)} sub={<>円 {pp(home.infl)}</>} />
            <Stat label="次回の金融政策会合" value={relDay(c.nextMeeting)} sub={c.consensus === null ? '予想は5日前に公表' : `予想 ${c.consensus === 0 ? '据え置き' : `${c.consensus > 0 ? '+' : ''}${c.consensus.toFixed(2)}%`}`} />
          </div>
          <div class="panel-body">
            <div class="tiny sub row" style={{ gap: 4, marginBottom: 4 }}><LineChart size={12} />四半期ごとの記録＋現在値</div>
            {c.hist.length ? <SeriesChart key={sel} series={[{ name: d.ccy.name, color: '#5b8def', area: true, data }]} height={230} fmt={fxv} /> : <Empty>最初の四半期末から記録します。</Empty>}
          </div>
        </section>
      </div>
    </>
  );
}
