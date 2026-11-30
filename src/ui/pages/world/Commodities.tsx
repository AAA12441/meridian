// 商品市場：13品目の国際価格（アルム建て）と円換算
import { useState } from 'preact/hooks';
import { ArrowRight, Factory, Gem, Globe, Info, LineChart } from 'lucide-preact';
import { COMMODITY_DEFS, COUNTRY_DEFS, INDUSTRY_DEFS, INDUSTRY_MAP, RESERVE } from '../../../engine/wx';
import type { CommodityId, IndustryId } from '../../../engine/wx/types';
import { game, hrefOf, rev } from '../../store';
import { cls, yen } from '../../format';
import { Empty } from '../../components/common';
import { SeriesChart } from '../../components/charts';
import { COMM_META, CountryLink, HBar, IND_COLOR, MiniLine, Stat, cpx, fxv, lagValue, sr, toneOf } from '../../components/wx/util';

export function CommoditiesPage() {
  rev.value;
  const wx = game.wx;
  const day = game.day;
  const [sel, setSel] = useState<CommodityId>('crude');
  const fxR = wx.fx(RESERVE);
  const rows = COMMODITY_DEFS.map((d) => {
    const c = wx.commodity(d.id);
    const m = lagValue(c.hist, day, 20), y = lagValue(c.hist, day, 240);
    return { d, c, d1: c.price / c.prev - 1, m1: m ? c.price / m.p - 1 : null, y1: y ? c.price / y.p - 1 : c.price / c.base - 1, yFull: !!y };
  });
  const r = rows.find((x) => x.d.id === sel)!;
  const c = r.c, d = r.d;
  const rel: { id: IndustryId; how: string; w: number }[] = [];
  for (const i of INDUSTRY_DEFS) {
    if (i.cost?.[sel]) rel.push({ id: i.id, how: `原価の${(i.cost[sel]! * 100).toFixed(0)}%`, w: i.cost[sel]! });
    else if (i.sells?.[sel]) rel.push({ id: i.id, how: `収入の${(i.sells[sel]! * 100).toFixed(0)}%`, w: i.sells[sel]! });
    else if (d.inds?.[i.id]) rel.push({ id: i.id, how: `需要の${(d.inds[i.id]! * 100).toFixed(0)}%`, w: d.inds[i.id]! });
  }
  rel.sort((a, b) => b.w - a.w);
  const prod = COUNTRY_DEFS.filter((x) => (x.res[sel] ?? 0) > 0).sort((a, b) => (b.res[sel] ?? 0) - (a.res[sel] ?? 0));
  const maxProd = Math.max(1, ...prod.map((x) => x.res[sel] ?? 0));
  const data = [...c.hist.map((h) => ({ d: h.d, v: h.p })), { d: day, v: c.price }];
  const sd = c.demand / c.supply;
  return (
    <>
      <div class="page-head"><div><h1>商品市場</h1><p>13品目の国際価格（基軸通貨アルム建て）と円換算。1アルム＝{fxv(fxR)}円。売買できるのは金のみ（国債・金の画面）で、ほかの資源は関連企業の株を通じて投資できます</p></div></div>
      <div class="wx-note"><Info /><span>商品への直接投資はまだできません。金は<a class="gold" href={hrefOf('/bonds')}>「国債・金」</a>で売買できます。資源価格は関連産業の利益と各国の物価に影響します。</span></div>
      <div class="grid g-12">
        <section class="panel span-7">
          <div class="panel-head"><h2><Gem />価格一覧</h2><span class="tiny sub">行を選ぶと詳細</span></div>
          <div class="table-wrap">
            <table class="t">
              <thead><tr><th>品目</th><th class="num">アルム</th><th class="num hide-sm">円</th><th class="num">前日比</th><th class="num hide-sm">1か月</th><th class="num">1年</th><th class="num hide-sm">在庫</th><th class="hide-sm" /></tr></thead>
              <tbody>
                {rows.map((x) => (
                  <tr class={cls('click', sel === x.d.id && 'sel')} onClick={() => setSel(x.d.id)}>
                    <td><span class="row" style={{ gap: 8 }}><i class="cm lg" style={{ background: COMM_META[x.d.id].c }}>{COMM_META[x.d.id].a}</i><span><b>{x.d.name}</b><div class="tiny sub">{x.d.unit}あたり</div></span></span></td>
                    <td class="num">{cpx(x.c.price)}</td>
                    <td class="num sub hide-sm">{yen(x.c.price * fxR, x.c.price * fxR < 1000 ? 1 : 0)}</td>
                    <td class={cls('num', toneOf(x.d1))}>{sr(x.d1, 2)}</td>
                    <td class={cls('num hide-sm', x.m1 === null ? 'sub' : toneOf(x.m1))}>{x.m1 === null ? '—' : sr(x.m1)}</td>
                    <td class={cls('num', toneOf(x.y1))}>{sr(x.y1)}{!x.yFull && <span class="sub">*</span>}</td>
                    <td class={cls('num hide-sm', x.c.inv < 30 ? 'down' : x.c.inv > 100 ? 'up' : '')}>{x.c.inv.toFixed(0)}日</td>
                    <td class="hide-sm"><MiniLine data={x.c.hist.slice(-48).map((h) => h.p).concat(x.c.price)} w={60} h={18} fill={false} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p class="tiny mute panel-body">* 記録が1年に満たない場合はゲーム開始時の価格との比較。在庫は需要の何日分か（少ないほど逼迫）。</p>
        </section>
        <div class="span-5 stack">
          <section class="panel">
            <div class="panel-head"><h2><i class="cm lg" style={{ background: COMM_META[sel].c }}>{COMM_META[sel].a}</i>{d.name}</h2><span class="tiny sub">{d.unit}あたり</span></div>
            <div class="wx-metrics three">
              <Stat label="国際価格" value={`${cpx(c.price)} Ⱥ`} sub={<span class={toneOf(r.d1)}>{sr(r.d1, 2)}</span>} />
              <Stat label="円換算" value={yen(c.price * fxR, c.price * fxR < 1000 ? 1 : 0)} />
              <Stat label="生産コスト比" value={`${(c.price / c.cost * 100).toFixed(0)}%`} tone={c.price < c.cost ? 'down' : ''} sub={c.price < c.cost ? '生産者は赤字' : '採算は確保'} />
              <Stat label="需要÷供給" value={sd.toFixed(2)} tone={sd > 1.03 ? 'up' : sd < 0.97 ? 'down' : ''} sub={sd > 1.03 ? '供給不足' : sd < 0.97 ? '供給過剰' : '均衡'} />
              <Stat label="在庫" value={`${c.inv.toFixed(0)}日分`} tone={c.inv < 30 ? 'down' : ''} />
              <Stat label="供給ショック" value={c.shock ? `${c.shock > 0 ? '+' : ''}${c.shock.toFixed(1)}%` : 'なし'} tone={c.shock < -1 ? 'down' : ''} />
            </div>
            <div class="panel-body">
              <div class="tiny sub row" style={{ gap: 4, marginBottom: 4 }}><LineChart size={12} />5日ごとの記録＋現在値（アルム）</div>
              {c.hist.length ? <SeriesChart key={sel} series={[{ name: d.name, color: COMM_META[sel].c, area: true, data }]} height={210} fmt={cpx} /> : <Empty>5日ごとに記録します。</Empty>}
            </div>
          </section>
          <section class="panel">
            <div class="panel-head"><h2><Factory />関連する産業</h2></div>
            <div class="panel-body">
              {rel.length ? <ul class="wx-bars">{rel.slice(0, 8).map((x) => <li><a href={hrefOf(`/world/industry/${x.id}`)}><i class="sw" style={{ background: IND_COLOR[x.id] }} />{INDUSTRY_MAP[x.id].name}</a><HBar v={x.w} max={rel[0].w} color={IND_COLOR[x.id]} /><span class="tiny sub">{x.how}</span></li>)}</ul> : <p class="small sub">安全資産として保有されます（主に投資・宝飾用）。</p>}
            </div>
          </section>
          <section class="panel">
            <div class="panel-head"><h2><Globe />主な生産国</h2><span class="tiny sub">世界生産に占めるシェア</span></div>
            <div class="panel-body">
              {prod.length ? <ul class="wx-bars">{prod.slice(0, 8).map((x) => <li><CountryLink id={x.id} /><HBar v={x.res[sel] ?? 0} max={maxProd} color={COMM_META[sel].c} /><span class="num">{x.res[sel]}%</span></li>)}</ul> : <p class="small sub">特定の国への集中はありません。</p>}
              {sel === 'gold' && <a class="btn sm gold" style={{ marginTop: 10 }} href={hrefOf('/bonds')}>金を売買する<ArrowRight /></a>}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
