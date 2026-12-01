// 国家詳細
import { useState } from 'preact/hooks';
import { ArrowLeft, ArrowRight, Banknote, Building, Building2, CalendarClock, Factory, Info, Landmark, LineChart, Newspaper, Scale, Ship, Users } from 'lucide-preact';
import { COUNTRY_MAP, HOME, INDEX_NAME, INDUSTRY_MAP, RESERVE, nominalGdp } from '../../../engine/wx';
import { avgIncome, gdpPerCap, ratingLabel } from '../../../engine/wx/model';
import { POLICY_NAME } from '../../../engine/wx/policy';
import { TRADE_CATS } from '../../../engine/wx/industries';
import type { CalendarItem, CountryId, CountryPoint, IndustryId, TradeCat } from '../../../engine/wx/types';
import { dayChange, marketCap } from '../../../engine/market';
import { game, hrefOf, navigate, rev } from '../../store';
import { cls, pct, px, shortYen } from '../../format';
import { Empty } from '../../components/common';
import { SeriesChart } from '../../components/charts';
import { Flag } from '../../components/wx/Flag';
import { CoLogo } from '../../components/wx/CompanyLogo';
import { stockChange } from '../../components/wx/mapModes';
import { CountryLink, HBar, IND_COLOR, MiniLine, PhaseTag, Stat, areaFmt, cho, fxv, popFmt, pp, relDay, sp, sr, toneOf } from '../../components/wx/util';
import { NewsList } from '../News';
import { CalList } from './Dashboard';
import { BankPanel, BudgetPanel, DetailToggle, GdpPanel, PolicyPanel, PopPanel, PricePanel, PubPanel, riskOf, useDetail } from './MacroPanels';

const STANCE: Record<string, string> = { hike: '利上げ局面', cut: '利下げ局面', hold: '様子見', qe: '量的緩和', qt: '量的引き締め', emergency: '緊急対応' };

type MetricKey = 'gdp' | 'pop' | 'rate' | 'inf' | 'u' | 'fx' | 'stk' | 'hpi';
const METRICS: { k: MetricKey; label: string; color: string; fmt: (v: number) => string; cur: (c: ReturnType<typeof game.wx.country>) => number }[] = [
  { k: 'gdp', label: '名目GDP', color: '#d1a954', fmt: (v) => cho(v), cur: (c) => nominalGdp(c) },
  { k: 'pop', label: '人口', color: '#7fd0ff', fmt: (v) => popFmt(v), cur: (c) => c.pop },
  { k: 'rate', label: '政策金利', color: '#a77bff', fmt: (v) => `${v.toFixed(2)}%`, cur: (c) => c.rate },
  { k: 'inf', label: 'インフレ率', color: '#f0a35a', fmt: (v) => `${v.toFixed(1)}%`, cur: (c) => c.infl },
  { k: 'u', label: '失業率', color: '#e0705f', fmt: (v) => `${v.toFixed(1)}%`, cur: (c) => c.unemp },
  { k: 'fx', label: '為替（円）', color: '#5b8def', fmt: (v) => fxv(v), cur: (c) => c.fx },
  { k: 'stk', label: '株価指数', color: '#1ec98f', fmt: (v) => Math.round(v).toLocaleString('ja-JP'), cur: (c) => c.stk },
  { k: 'hpi', label: '住宅価格', color: '#e07a5f', fmt: (v) => v.toFixed(1), cur: (c) => c.hpi },
];

/** -1..1 の指標を言葉で */
const mood = (v: number, pos: string, neg: string) => (v > 0.4 ? `強く${pos}` : v > 0.12 ? pos : v < -0.4 ? `強く${neg}` : v < -0.12 ? neg : '中立');

export function CountryPage({ id }: { id: CountryId }) {
  rev.value;
  const wx = game.wx;
  const c = wx.country(id);
  const d = COUNTRY_MAP[id];
  const day = game.day;
  const [metric, setMetric] = useState<MetricKey>('gdp');
  const [coAll, setCoAll] = useState(false);
  const [detail, setDetail] = useDetail();
  const pub = wx.w.pub?.[id]?.stats;
  const risk = c.mx ? riskOf(c) : null;
  const isHome = id === HOME;
  const gdp = nominalGdp(c);
  const world = wx.worldStats();
  const sc = stockChange(c);
  const hist = c.hist;
  const series = (k: MetricKey) => [...hist.map((p: CountryPoint) => ({ d: p.d, v: p[k] as number })), { d: day, v: METRICS.find((m) => m.k === k)!.cur(c) }];
  const M = METRICS.find((m) => m.k === metric)!;
  const companies = game.s.companies.filter((x) => (x.cty ?? HOME) === id && x.status !== 'delisted').sort((a, b) => marketCap(b) - marketCap(a));
  const fx = wx.fx(id);
  const inds = (Object.entries(d.ind) as [IndustryId, number][]).sort((a, b) => b[1] - a[1]);
  const maxInd = Math.max(1, ...inds.map((x) => x[1]));
  const partners = [...c.partners].sort((a, b) => b.v - a.v).slice(0, 8);
  const maxP = Math.max(1e-9, ...partners.map((p) => p.v));
  const news = game.s.news.filter((n) => n.countries?.includes(id)).slice(0, 10);
  const hpiR = wx.hpiRatio(id);
  const next = wx.nextMove(id);
  let cal: CalendarItem[] = wx.calendar(day, 60).filter((x) => x.country === id || (!x.country && ['armelia', 'huaron', 'eisen', 'albion', 'lumiere', 'indra'].includes(id)));
  if (isHome) {
    const IND = { cpi: '消費者物価指数', rate: '金融政策会合', gdp: '四半期GDP' } as const;
    cal = game.s.economy.scheduled.map((e) => ({ d: e.day, kind: e.kind === 'rate' ? 'cb' : e.kind, country: HOME, title: `瑞穂国 ${IND[e.kind]}`, forecast: e.announced ? `予想 ${e.kind === 'rate' ? (e.forecast === 0 ? '据え置き' : `${e.forecast > 0 ? '+' : ''}${e.forecast.toFixed(2)}%`) : `${e.forecast.toFixed(1)}%`}` : undefined, importance: 2 } as CalendarItem)).sort((a, b) => a.d - b.d);
  }

  return (
    <>
      <div><button class="link" onClick={() => (history.length > 1 ? history.back() : navigate('/world'))}><ArrowLeft />戻る</button></div>
      <div class="wx-chead">
        <Flag spec={d.flag} size={84} title={`${d.name}の国旗`} />
        <div class="grow">
          <div class="row wrap" style={{ gap: 8 }}><h1>{d.name}</h1>{isHome && <span class="tag gold">本拠地</span>}{id === RESERVE && <span class="tag gold">基軸通貨国</span>}</div>
          <div class="row wrap small sub" style={{ gap: 8, marginTop: 4 }}><PhaseTag p={c.phase} /><span>格付け <b class="mono">{ratingLabel(c)}</b></span>{risk !== null && <span>景気後退の確率 <b class={cls('num', risk > 0.4 ? 'down' : '')}>{(risk * 100).toFixed(0)}%</b></span>}<span>{d.gov}</span><span>首都 {d.capital}</span></div>
          <div style={{ marginTop: 8 }}><DetailToggle detail={detail} set={setDetail} /></div>
        </div>
        <div class="wx-chead-q">
          <div><span class="l">名目GDP</span><b class="num">{cho(gdp)}</b><span class="tiny sub">世界の{(gdp / world.gdp * 100).toFixed(1)}%</span></div>
          <div><span class="l">{INDEX_NAME[id]}</span><b class="num">{Math.round(c.stk).toLocaleString('ja-JP')}</b><span class={cls('tiny num', toneOf(sc.r))}>{sc.label} {sr(sc.r)}</span></div>
          {!isHome && <div><span class="l">1{d.ccy.name}</span><b class="num">{fxv(c.fx)}円</b><span class={cls('tiny num', toneOf(c.fx / c.fxPrev - 1))}>前日比 {sr(c.fx / c.fxPrev - 1, 2)}</span></div>}
        </div>
      </div>

      <div class="grid g-12">
        <section class="panel span-8">
          <div class="panel-head"><h2><LineChart />経済指標の推移</h2><span class="tiny sub">四半期ごとの記録＋現在値</span></div>
          <div class="wx-metrics">
            {METRICS.filter((m) => !(isHome && m.k === 'fx')).map((m) => {
              const data = series(m.k).map((x) => x.v);
              return <Stat label={m.label} value={m.fmt(m.cur(c))} onClick={() => setMetric(m.k)} active={metric === m.k} spark={<MiniLine data={data} w={72} h={20} color={m.color} fill={false} />} />;
            })}
          </div>
          <div class="panel-body" style={{ paddingTop: 4 }}>
            {hist.length >= 1
              ? <SeriesChart key={metric} series={[{ name: M.label, color: M.color, area: true, data: series(metric) }]} height={240} fmt={M.fmt} />
              : <Empty>四半期ごとに記録します（最初の記録まで{relDay(day + (60 - (day % 60)))}）。</Empty>}
          </div>
        </section>

        <section class="panel span-4">
          <div class="panel-head"><h2><Info />国家概要</h2></div>
          <div class="panel-body">
            <p class="small" style={{ marginBottom: 10, lineHeight: 1.7 }}>{d.about}</p>
            <dl class="dl one">
              <div><dt>首都</dt><dd class="txt">{d.capital}</dd></div>
              <div><dt>主要都市</dt><dd class="txt">{d.cities.join('・')}</dd></div>
              <div><dt>政体</dt><dd class="txt">{d.gov}</dd></div>
              <div><dt>人口</dt><dd>{popFmt(c.pop)}<span class={cls('tiny', toneOf(c.popG))}> {sp(c.popG, 1)}/年</span></dd></div>
              <div><dt>面積</dt><dd>{areaFmt(d.area)}</dd></div>
              <div><dt>通貨</dt><dd class="txt">{d.ccy.name}（{d.ccy.code}・{d.ccy.sym}）</dd></div>
              <div><dt>中央銀行</dt><dd class="txt">{d.cb.name}</dd></div>
              <div><dt>金融政策の姿勢</dt><dd class="txt">{STANCE[c.cbStance]}・{d.cb.hawk >= 0.6 ? 'タカ派' : d.cb.hawk <= 0.35 ? 'ハト派' : '中立'}</dd></div>
              <div><dt>次回会合</dt><dd>{relDay(c.nextMeeting)}{c.consensus !== null ? `・予想 ${c.consensus === 0 ? '据え置き' : `${c.consensus > 0 ? '+' : ''}${c.consensus.toFixed(2)}%`}` : ''}</dd></div>
              <div><dt>理論上の次の一手</dt><dd class="tiny">{next === 0 ? '据え置き' : `${next > 0 ? '+' : ''}${next.toFixed(2)}%`}（目安）</dd></div>
            </dl>
          </div>
        </section>

        {c.mx && <>
          <PubPanel c={c} detail={detail} />
          <GdpPanel c={c} detail={detail} />
          <PolicyPanel c={c} detail={detail} />
          <PricePanel c={c} detail={detail} />
          {detail && <BankPanel c={c} />}
          {detail && <BudgetPanel c={c} detail={detail} />}
          {detail && <PopPanel c={c} />}
        </>}

        <section class="panel span-4">
          <div class="panel-head"><h2><Scale />経済の規模と体力</h2></div>
          <div class="panel-body">
            <dl class="dl one">
              <div><dt>名目GDP</dt><dd>{cho(gdp)}</dd></div>
              <div><dt>一人当たりGDP</dt><dd>{Math.round(gdpPerCap(c)).toLocaleString('ja-JP')}万円</dd></div>
              <div><dt>平均所得（年）</dt><dd>{Math.round(avgIncome(c)).toLocaleString('ja-JP')}万円</dd></div>
              <div><dt>実質成長率（公表）</dt><dd class={toneOf((pub?.gdp?.v ?? c.growth) - 1)}>{pub?.gdp ? sp(pub.gdp.v) : '発表前'}（潜在 {pp(c.pot)}・推計）</dd></div>
              <div><dt>需給ギャップ（推計）</dt><dd class={toneOf(c.gap)}>{sp(Math.round(c.gap * 2) / 2)}</dd></div>
              <div><dt>インフレ率（公表）</dt><dd class={(pub?.cpi?.v ?? c.infl) > d.target + 2 ? 'down' : ''}>{pub?.cpi ? pp(pub.cpi.v) : '発表前'}（目標 {d.target}%）</dd></div>
              <div><dt>失業率（公表）</dt><dd>{pub?.unemp ? pp(pub.unemp.v) : '発表前'}</dd></div>
              <div><dt>製造業景況指数（公表）</dt><dd class={toneOf((pub?.pmi?.v ?? 50) - 50)}>{pub?.pmi ? pub.pmi.v.toFixed(1) : '発表前'}</dd></div>
              <div><dt>政府債務</dt><dd class={c.debt > 150 ? 'down' : ''}>GDP比 {c.debt.toFixed(0)}%</dd></div>
              <div><dt>財政収支</dt><dd class={toneOf(c.deficit + 3)}>GDP比 {sp(c.deficit)}</dd></div>
              <div><dt>外貨準備</dt><dd>{cho(c.reserves)}</dd></div>
              <div><dt>技術力</dt><dd>{c.tech.toFixed(0)}／100</dd></div>
              <div><dt>金融ストレス</dt><dd class={c.stress > 0.4 ? 'down' : ''}>{(c.stress * 100).toFixed(0)}</dd></div>
            </dl>
          </div>
        </section>

        <section class="panel span-4">
          <div class="panel-head"><h2><Factory />主要産業</h2><span class="tiny sub">世界シェアの目安</span></div>
          <div class="panel-body">
            <div class="chips" style={{ marginBottom: 10 }}>{d.main.map((m) => <span class="tag">{m}</span>)}</div>
            <ul class="wx-bars">
              {inds.slice(0, 10).map(([k, v]) => (
                <li><a href={hrefOf(`/world/industry/${k}`)}><i class="sw" style={{ background: IND_COLOR[k] }} />{INDUSTRY_MAP[k].name}</a><HBar v={v} max={maxInd} color={IND_COLOR[k]} /><span class="num">{v}%</span></li>
              ))}
            </ul>
            {!inds.length && <Empty>突出した産業はありません。</Empty>}
          </div>
        </section>

        <section class="panel span-4">
          <div class="panel-head"><h2><Ship />貿易</h2><span class="tiny sub">年率</span></div>
          <div class="panel-body">
            <div class="wx-trio">
              <div><span class="l">輸出</span><b class="num">{cho(c.exports)}</b></div>
              <div><span class="l">輸入</span><b class="num">{cho(c.imports)}</b></div>
              <div><span class="l">貿易収支</span><b class={cls('num', toneOf(c.tb))}>{c.tb >= 0 ? '+' : ''}{cho(c.tb)}</b></div>
            </div>
            <MixBar title="輸出の内訳" mix={c.mix} />
            <MixBar title="輸入の内訳" mix={c.mixM} />
            <div class="tiny sub" style={{ margin: '10px 0 4px' }}>主な貿易相手</div>
            {partners.length ? (
              <ul class="wx-bars">
                {partners.map((p) => <li><CountryLink id={p.id} /><HBar v={p.v} max={maxP} color="var(--blue)" /><span class="num">{cho(p.v)}</span></li>)}
              </ul>
            ) : <p class="tiny sub">最初の月末に集計されます。</p>}
          </div>
        </section>

        <section class="panel span-4">
          <div class="panel-head"><h2><Building />不動産市場</h2>{isHome && <a class="link" href={hrefOf('/estate')}>不動産投資へ<ArrowRight /></a>}</div>
          <div class="panel-body">
            <dl class="dl one">
              <div><dt>住宅価格指数</dt><dd>{c.hpi.toFixed(1)}</dd></div>
              <div><dt>理論値との比較</dt><dd class={hpiR > 1.2 ? 'down' : hpiR < 0.85 ? 'up' : ''}>{(hpiR * 100).toFixed(0)}%（{hpiR > 1.25 ? 'かなり割高' : hpiR > 1.08 ? 'やや割高' : hpiR < 0.85 ? '割安' : hpiR < 0.95 ? 'やや割安' : '適正'}）</dd></div>
              <div><dt>価格の勢い</dt><dd class={toneOf(c.hpiMom)}>{sp(c.hpiMom)}/年</dd></div>
              <div><dt>住宅ローン金利</dt><dd>{pp(c.mx ? c.mx.rH : c.rateEff + 1.5, 2)}</dd></div>
            </dl>
            <p class="tiny mute" style={{ marginTop: 8 }}>理論値は所得・人口・実質金利から推計しています。住宅ローン金利は長期金利と信用スプレッドに時間差で連動します。</p>
          </div>
        </section>

        <section class="panel span-4">
          <div class="panel-head"><h2><Users />投資家と消費者の動向</h2></div>
          <div class="panel-body">
            <ul class="wx-npc">
              <Npc label="個人投資家" v={c.retail} text={mood(c.retail, '強気', '弱気')} />
              <Npc label="機関投資家" v={c.inst} text={mood(c.inst, 'リスク選好', 'リスク回避')} />
              <Npc label="海外資金" v={c.foreign} text={mood(c.foreign, '流入', '流出')} />
              <Npc label="銀行の貸出態度" v={c.credit} text={mood(c.credit, '積極的', '慎重')} />
              <Npc label="消費者信頼感" v={(c.conf - 50) / 50} text={`${c.conf.toFixed(0)}（50が平常）`} />
              <Npc label="市場センチメント" v={c.senti} text={mood(c.senti, '強気', '弱気')} />
            </ul>
          </div>
        </section>

        <section class="panel span-4">
          <div class="panel-head"><h2><Landmark />実施中の政策</h2><span class="tiny sub">{c.policies.length}件</span></div>
          {c.policies.length ? (
            <ul class="wx-pol">
              {c.policies.map((p) => (
                <li>
                  <b>{POLICY_NAME[p.kind]}</b>
                  <span class="tiny sub">{p.kind === 'tariff' ? `関税 +${p.size}%` : p.kind === 'exportban' ? '輸出規制' : `GDP比 ${p.size.toFixed(1)}%`}{p.target && <>・対象 <CountryLink id={p.target} size={12} /></>}{p.ind && `・${INDUSTRY_MAP[p.ind].name}`}</span>
                  <span class="tiny num sub">{p.end > day ? `残り${p.end - day}日` : '終了'}</span>
                </li>
              ))}
            </ul>
          ) : <Empty>実施中の大きな政策はありません。</Empty>}
        </section>

        <section class="panel span-8">
          <div class="panel-head"><h2><Building2 />上場企業</h2><span class="tiny sub">{companies.length}社・時価総額順{!isHome && '・現地価格は為替で換算'}</span></div>
          {companies.length ? (
            <div class="table-wrap">
              <table class="t">
                <thead><tr><th>銘柄</th><th class="hide-sm">産業</th>{!isHome && <th class="num">現地価格</th>}<th class="num">株価（円）</th><th class="num">前日比</th><th class="num">時価総額</th></tr></thead>
                <tbody>
                  {(coAll ? companies : companies.slice(0, 12)).map((x) => (
                    <tr class="click" onClick={() => navigate(`/stock/${x.id}`)}>
                      <td><div class="sym"><CoLogo c={x} size={24} /><div style={{ minWidth: 0 }}><div class="tk">{x.ticker}</div><div class="nm ellipsis">{x.name}</div></div></div></td>
                      <td class="small sub hide-sm">{x.ind ? INDUSTRY_MAP[x.ind].name : '—'}</td>
                      {!isHome && <td class="num">{d.ccy.sym}{px(x.price / fx)}</td>}
                      <td class="num">{px(x.price)}</td>
                      <td class={cls('num', toneOf(dayChange(x)))}>{pct(dayChange(x))}</td>
                      <td class="num">{shortYen(marketCap(x))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {companies.length > 12 && <div class="panel-body"><button class="btn sm ghost block" onClick={() => setCoAll(!coAll)}>{coAll ? '上位12社のみ表示' : `すべて表示（${companies.length}社）`}</button></div>}
            </div>
          ) : <Empty>この国の上場企業は市場にありません。</Empty>}
        </section>
        <section class="panel span-4">
          <div class="panel-head"><h2><CalendarClock />今後の予定</h2><span class="tiny sub">60日以内</span></div>
          {cal.length ? <CalList items={cal.slice(0, 10)} /> : <Empty>予定はありません。</Empty>}
        </section>
        <section class="panel span-12">
          <div class="panel-head"><h2><Newspaper />{d.short}の最新ニュース</h2></div>
          {news.length ? <NewsList items={news} /> : <Empty>この国に関するニュースはまだありません。</Empty>}
        </section>
      </div>
    </>
  );
}

function Npc({ label, v, text }: { label: string; v: number; text: string }) {
  return <li><span class="l">{label}</span><HBar v={v} max={1} signed /><span class={cls('small', toneOf(v, 0.12))}>{text}</span></li>;
}

const TC = Object.fromEntries(TRADE_CATS.map((t) => [t.id, t.name])) as Record<TradeCat, string>;
const TC_COLORS = ['#d1a954', '#5b8def', '#1ec98f', '#a77bff', '#e07a5f', '#7fd0ff', '#9bd96b', '#c9925a'];
function MixBar({ title, mix }: { title: string; mix: Partial<Record<TradeCat, number>> }) {
  const e = (Object.entries(mix) as [TradeCat, number][]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const tot = e.reduce((a, [, v]) => a + v, 0);
  if (!tot) return null;
  const top = e.slice(0, 6);
  const rest = tot - top.reduce((a, [, v]) => a + v, 0);
  const parts = [...top.map(([k, v], i) => ({ l: TC[k] ?? k, v, c: TC_COLORS[i] })), ...(rest > 0 ? [{ l: 'その他', v: rest, c: '#3a4559' }] : [])];
  return (
    <div class="wx-mix">
      <div class="tiny sub">{title}</div>
      <div class="bar-stack">{parts.map((p) => <i style={{ width: `${(p.v / tot) * 100}%`, background: p.c }} title={`${p.l} ${(p.v / tot * 100).toFixed(0)}%`} />)}</div>
      <div class="lg">{parts.map((p) => <span><i style={{ background: p.c }} />{p.l} <b class="num">{(p.v / tot * 100).toFixed(0)}%</b></span>)}</div>
    </div>
  );
}
