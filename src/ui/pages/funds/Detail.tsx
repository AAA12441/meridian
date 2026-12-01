// ファンド詳細：基準価額・成績・構成・組入銘柄・変更履歴・分配金
import { useState } from 'preact/hooks';
import { ArrowLeft, BarChart3, Building2, Coins, Globe2, History, Layers, LineChart, Plus, Repeat, ShoppingCart, Star, Wallet } from 'lucide-preact';
import { FUND_MAP, REB_NAME, WEIGHT_NAME, type FundId } from '../../../engine/funds/defs';
import { fundExposure, sortedShares, totalReturnSeries } from '../../../engine/funds/analytics';
import { COUNTRY_MAP } from '../../../engine/wx/countries';
import { INDUSTRY_MAP } from '../../../engine/wx/industries';
import type { CountryId } from '../../../engine/wx/types';
import { game, hrefOf, navigate, rev, toast } from '../../store';
import { cls, dayLabel, signedYen, yen } from '../../format';
import { Empty } from '../../components/common';
import { SeriesChart } from '../../components/charts';
import { CoLogo } from '../../components/wx/CompanyLogo';
import { CountryLink, HBar } from '../../components/wx/util';
import { compareIds, effFee, FundLogo, FundTrade, navFmt, oku, plansFor, Risk, rp, rpPlain, rTone, statsOf, toggleCompare, unitsFmt } from './shared';
import { planDraft } from './Plans';

const RANGES = [{ k: 60, l: '3か月' }, { k: 240, l: '1年' }, { k: 720, l: '3年' }, { k: 0, l: '全期間' }];

export function FundDetail({ id }: { id: string }) {
  rev.value;
  const g = game;
  const d = FUND_MAP[id as FundId];
  const f = g.funds.fund(id)!;
  const st = statsOf(id);
  const nav = g.funds.navNow(id);
  const h = g.funds.st.hold[id];
  const [trade, setTrade] = useState<'buy' | 'sell' | null>(null);
  const [range, setRange] = useState(240);
  const [tr, setTr] = useState(true);
  const [all, setAll] = useState(false);
  const ex = fundExposure(g.funds, id);
  const day = g.day;
  const from = range ? day - range : -Infinity;
  const base = tr ? totalReturnSeries(f) : f.hist;
  const k = tr && base.length ? base[base.length - 1][1] / f.hist[f.hist.length - 1][1] : 1;
  const series = [...base.filter((x) => x[0] >= from).map(([dd, v]) => ({ d: dd, v })), { d: day, v: nav * k }];
  const countries = sortedShares(ex.country, ex.total);
  const sectors = sortedShares(ex.sector, ex.total);
  const ccy = sortedShares(ex.ccy, ex.total);
  const holdings = sortedShares(ex.companies, ex.total);
  const value = g.funds.value(id);
  const plans = plansFor(id);
  const startPlan = () => { planDraft.value = { items: [{ t: 'fund', id, w: 100 }] }; navigate('/funds/plans'); };
  return (
    <>
      <a class="link" href={hrefOf('/funds')} style={{ marginBottom: 8 }}><ArrowLeft />インデックス・ETF</a>
      <div class="fd-head">
        <FundLogo id={id} size={48} />
        <div class="fd-head-t">
          <h1>{d.name}</h1>
          <div class="row wrap small sub">
            <span class="num">{d.ticker}</span><span>{d.mgr}</span><span>{d.kind === 'etf' ? '上場投資信託（ETF）' : '投資信託'}</span><Risk n={d.risk} label />
          </div>
        </div>
        <div class="fd-head-q">
          <div class="num fd-nav">{navFmt(nav)}</div>
          <div class={cls('num small', rTone(st.ret1d))}>前日比 {rp(st.ret1d, 2)}</div>
        </div>
        <div class="row wrap fd-head-a">
          <button class="btn buy" onClick={() => setTrade('buy')}><ShoppingCart />買う</button>
          {h && <button class="btn sell" onClick={() => setTrade('sell')}>売る</button>}
          <button class="btn" onClick={startPlan}><Repeat />積立する</button>
          <button class={cls('btn', compareIds.value.includes(id) && 'on')} onClick={() => toggleCompare(id)} aria-pressed={compareIds.value.includes(id)}><Plus />比較</button>
          <button class={cls('btn fd-fav', g.funds.isFav(id) && 'on')} onClick={() => { const on = g.funds.toggleFav(id); toast(on ? 'お気に入りに登録しました' : 'お気に入りから外しました', 'neu'); }} aria-pressed={g.funds.isFav(id)}><Star />{g.funds.isFav(id) ? 'お気に入り登録済み' : 'お気に入り'}</button>
        </div>
      </div>

      {h && (
        <section class="panel fd-hold" aria-label="保有状況">
          <div class="wx-kpis">
            <div class="wx-stat"><span class="l">評価額</span><span class="v num">{yen(Math.round(h.u * nav))}</span><span class="s">{unitsFmt(h.u)}口</span></div>
            <div class="wx-stat"><span class="l">評価損益</span><span class={cls('v num', rTone(h.u * nav - h.cost))}>{signedYen(Math.round(h.u * nav - h.cost))}</span><span class="s">{rp(h.u * nav / h.cost - 1)}</span></div>
            <div class="wx-stat"><span class="l">平均取得単価</span><span class="v num">{navFmt(h.cost / h.u)}</span><span class="s">取得額 {yen(Math.round(h.cost))}</span></div>
            <div class="wx-stat"><span class="l">払込元本</span><span class="v num">{yen(Math.round(h.paid))}</span><span class="s">再投資した分配金を除く</span></div>
            <div class="wx-stat"><span class="l">実現損益（累計）</span><span class={cls('v num', rTone(g.funds.st.realized?.[id] ?? 0))}>{signedYen(Math.round(g.funds.st.realized?.[id] ?? 0))}</span><span class="s">売却で確定した損益・税引前</span></div>
            {d.dist && (
              <div class="wx-stat">
                <span class="l">分配金の受け取り方</span>
                <span class="v"><span class="seg" role="group" aria-label="分配金の受け取り方">
                  <button class={cls(h.dist === 'cash' && 'on')} aria-pressed={h.dist === 'cash'} onClick={() => g.funds.setDistMode(id, 'cash')}>現金で受取</button>
                  <button class={cls(h.dist === 'reinvest' && 'on')} aria-pressed={h.dist === 'reinvest'} onClick={() => g.funds.setDistMode(id, 'reinvest')}>自動再投資</button>
                </span></span>
                <span class="s">累計 {yen(h.distTotal)}（税引後）</span>
              </div>
            )}
          </div>
          {plans.length > 0 && <p class="tiny sub panel-body" style={{ margin: 0 }}>積立：{plans.map((p) => `${p.name}（${p.enabled ? '有効' : '停止中'}）`).join('、')}</p>}
        </section>
      )}

      <div class="grid g-12" style={{ marginTop: 12 }}>
        <section class="panel span-8">
          <div class="panel-head">
            <h2><LineChart />基準価額の推移</h2>
            <div class="row wrap">
              <span class="seg" role="group" aria-label="系列">
                <button class={cls(tr && 'on')} aria-pressed={tr} onClick={() => setTr(true)}>分配金再投資</button>
                <button class={cls(!tr && 'on')} aria-pressed={!tr} onClick={() => setTr(false)}>基準価額</button>
              </span>
              <span class="seg" role="group" aria-label="期間">{RANGES.map((r) => <button class={cls(range === r.k && 'on')} aria-pressed={range === r.k} onClick={() => setRange(r.k)}>{r.l}</button>)}</span>
            </div>
          </div>
          <div class="panel-body">
            {series.length < 3 ? <Empty>設定されたばかりで、まだ推移がありません。日付が進むと表示されます。</Empty>
              : <SeriesChart series={[{ name: tr ? '分配金再投資基準価額' : '基準価額', color: '#d1a954', data: series, area: true }]} height={260} fmt={(v) => `${Math.round(v).toLocaleString('ja-JP')}円`} />}
            <p class="tiny sub" style={{ margin: '6px 0 0' }}>{tr ? '分配金を受け取らずに再投資したとみなした値（成績の比較用）。' : '実際の基準価額（分配があると、その分だけ下がります）。'}設定日 {dayLabel(f.start)}。</p>
          </div>
        </section>
        <section class="panel span-4">
          <div class="panel-head"><h2><BarChart3 />運用成績</h2><span class="tiny sub">信託報酬控除後</span></div>
          <dl class="fd-dl panel-body">
            <div><dt>1か月</dt><dd class={rTone(st.ret1m)}>{rp(st.ret1m)}</dd></div>
            <div><dt>3か月</dt><dd class={rTone(st.ret3m)}>{rp(st.ret3m)}</dd></div>
            <div><dt>1年</dt><dd class={rTone(st.ret1y)}>{rp(st.ret1y)}</dd></div>
            <div><dt>3年</dt><dd class={rTone(st.ret3y)}>{rp(st.ret3y)}</dd></div>
            <div><dt>設定来</dt><dd class={rTone(st.since)}>{rp(st.since)}</dd></div>
            <div><dt>年率リターン</dt><dd class={rTone(st.annual)} title={st.annual === null ? '1年分の記録がたまると算出します' : undefined}>{st.annual === null ? '未算出' : rp(st.annual)}</dd></div>
            <div><dt>ボラティリティ（年率）</dt><dd>{st.vol === null ? '未算出' : rpPlain(st.vol)}</dd></div>
            <div><dt>最大下落率</dt><dd class="down">{st.maxDd === null ? '未算出' : rp(st.maxDd)}</dd></div>
            <div><dt>シャープレシオ</dt><dd>{st.sharpe === null ? '未算出' : st.sharpe.toFixed(2)}</dd></div>
            <div><dt>分配金利回り（直近1年）</dt><dd>{d.dist ? rpPlain(st.distYield, 2) : '分配なし（再投資型）'}</dd></div>
          </dl>
          <p class="tiny sub panel-body" style={{ margin: 0, paddingTop: 0 }}>過去の実績であり、将来の成績を示すものではありません。</p>
        </section>

        <section class="panel span-12">
          <div class="panel-head"><h2><Layers />ファンドの概要</h2></div>
          <div class="panel-body fd-about">
            <p>{d.policy}</p>
            <dl class="fd-dl cols">
              <div><dt>運用会社</dt><dd>{d.mgr}</dd></div>
              <div><dt>ベンチマーク</dt><dd>{d.bench}</dd></div>
              <div><dt>組入方式</dt><dd>{d.mix ? `${d.mix.map((m) => `${FUND_MAP[m.f].short} ${m.w * 100}%`).join('・')}` : d.cat === 'bond' ? '各国の経済規模の比率（国債70%・社債30%）' : d.cat === 'gold' ? '金の現物' : WEIGHT_NAME[d.weight]}{d.capW ? `（1銘柄最大${d.capW * 100}%）` : ''}</dd></div>
              <div><dt>リバランス</dt><dd>{REB_NAME[d.reb]}（前回 {dayLabel(f.lastReb)}）</dd></div>
              <div><dt>信託報酬（年）</dt><dd class="num">{d.fee.toFixed(2)}%{d.mix ? `（実質 約${effFee(d).toFixed(2)}%）` : ''}</dd></div>
              <div><dt>分配</dt><dd>{d.dist ? '四半期ごと（配当・利子を分配）' : 'なし（ファンド内で再投資）'}</dd></div>
              <div><dt>純資産総額</dt><dd class="num">{oku(value)}</dd></div>
              <div><dt>構成銘柄数</dt><dd class="num">{d.select ? `${f.pos.length}社` : d.cat === 'bond' ? `${f.bonds?.length ?? 0}本（国・種類別）` : d.cat === 'gold' ? `金 ${Math.round(f.gold ?? 0).toLocaleString()}g` : `${f.sub?.length ?? 0}本のファンド`}</dd></div>
              <div><dt>運用開始日</dt><dd>{dayLabel(f.start)}</dd></div>
              <div><dt>信託報酬の累計</dt><dd class="num">{oku(f.feeTotal)}</dd></div>
            </dl>
          </div>
        </section>

        <section class="panel span-4">
          <div class="panel-head"><h2><Globe2 />国・地域別</h2></div>
          <ul class="fd-bars panel-body">
            {countries.slice(0, 10).map((x) => <li><span class="k">{x.k in COUNTRY_MAP ? <CountryLink id={x.k as CountryId} /> : x.k}</span><HBar v={x.w} max={countries[0].w} /><span class="num">{rpPlain(x.w)}</span></li>)}
            {countries.length > 10 && <li class="tiny sub">ほか{countries.length - 10}か国 {rpPlain(countries.slice(10).reduce((a, x) => a + x.w, 0))}</li>}
          </ul>
        </section>
        <section class="panel span-4">
          <div class="panel-head"><h2><Building2 />業種別</h2></div>
          <ul class="fd-bars panel-body">
            {sectors.slice(0, 10).map((x) => <li><span class="k">{x.k}</span><HBar v={x.w} max={sectors[0].w} color="var(--blue)" /><span class="num">{rpPlain(x.w)}</span></li>)}
          </ul>
        </section>
        <section class="panel span-4">
          <div class="panel-head"><h2><Wallet />通貨別</h2><span class="tiny sub">為替の影響を受ける割合</span></div>
          <ul class="fd-bars panel-body">
            {ccy.slice(0, 8).map((x) => <li><span class="k num">{x.k === 'MZY' ? '円' : x.k}</span><HBar v={x.w} max={ccy[0].w} color="var(--up)" /><span class="num">{rpPlain(x.w)}</span></li>)}
          </ul>
        </section>

        <section class="panel span-12">
          <div class="panel-head"><h2><Layers />{d.select ? '組入銘柄' : d.cat === 'bond' ? '組入債券' : d.mix ? '組入ファンド' : '保有資産'}</h2>{d.select && holdings.length > 10 && <button class="link" onClick={() => setAll(!all)}>{all ? '上位10社だけ表示' : `全${holdings.length}社を表示`}</button>}</div>
          <div class="table-wrap">
            {d.select && (
              <table class="t">
                <thead><tr><th class="num">#</th><th>企業</th><th>国</th><th class="hide-sm">業種</th><th class="num">比率</th><th class="num hide-sm">評価額</th></tr></thead>
                <tbody>
                  {(all ? holdings : holdings.slice(0, 10)).map((x, i) => {
                    const c = g.company(x.k);
                    if (!c) return null;
                    return (
                      <tr class="click" onClick={() => navigate(`/stock/${c.id}`)}>
                        <td class="num mute">{i + 1}</td>
                        <td><a class="fd-co" href={hrefOf(`/stock/${c.id}`)}><CoLogo c={c} size={22} /><span><b>{c.name}</b><span class="tiny sub num"> {c.ticker}</span></span></a></td>
                        <td><CountryLink id={(c.cty ?? 'mizuho') as CountryId} /></td>
                        <td class="hide-sm small">{c.ind ? INDUSTRY_MAP[c.ind]?.name : '—'}</td>
                        <td class="num">{rpPlain(x.w, 2)}</td>
                        <td class="num hide-sm">{oku(x.v * f.units)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            {f.bonds && (
              <table class="t">
                <thead><tr><th>国</th><th>種類</th><th class="num">利回り</th><th class="num">比率</th><th class="hide-sm">格付け</th></tr></thead>
                <tbody>
                  {[...f.bonds].sort((a, b) => b.v - a.v).slice(0, all ? 99 : 14).map((b) => {
                    const k = g.wx.country(b.c);
                    return <tr><td><CountryLink id={b.c} /></td><td>{b.corp ? '社債' : '国債'}</td><td class="num">{b.y.toFixed(2)}%</td><td class="num">{rpPlain(b.v / value, 2)}</td><td class="hide-sm small">{['AAA', 'AA', 'A', 'BBB', 'BB', 'B', 'CCC', 'CC', 'C', 'D'][Math.max(0, Math.min(9, Math.round(k.rating)))]}{b.def !== undefined ? '（債務不履行あり）' : ''}</td></tr>;
                  })}
                </tbody>
              </table>
            )}
            {f.sub && (
              <table class="t">
                <thead><tr><th>ファンド</th><th class="num">目標</th><th class="num">現在</th></tr></thead>
                <tbody>{f.sub.map((x) => <tr class="click" onClick={() => navigate(`/fund/${x.f}`)}><td><a href={hrefOf(`/fund/${x.f}`)}>{FUND_MAP[x.f].name}</a></td><td class="num">{rpPlain(d.mix!.find((m) => m.f === x.f)!.w, 0)}</td><td class="num">{rpPlain(x.u * g.funds.navNow(x.f) / value)}</td></tr>)}</tbody>
              </table>
            )}
            {d.cat === 'gold' && <p class="panel-body small">金 <b class="num">{Math.round(f.gold ?? 0).toLocaleString()}g</b> を保有（国内の金価格 {yen(Math.round(g.s.gold?.price ?? 0))}／g）。<a href={hrefOf('/bonds')}>金の価格を見る</a></p>}
          </div>
        </section>

        <section class="panel span-6">
          <div class="panel-head"><h2><History />組入銘柄の変更履歴</h2></div>
          {f.changes.length === 0 ? <Empty>まだ変更はありません（{REB_NAME[d.reb]}見直します）。</Empty> : (
            <ul class="fd-log panel-body">
              {f.changes.slice(0, 12).map((c) => (
                <li><span class="tiny sub">{dayLabel(c.d)}</span>
                  <span class="small">{c.note ?? ''}{c.add.length > 0 && <> <b class="up">追加</b> {c.add.join('・')}</>}{c.del.length > 0 && !c.note && <> <b class="down">除外</b> {c.del.join('・')}</>}</span></li>
              ))}
            </ul>
          )}
        </section>
        <section class="panel span-6">
          <div class="panel-head"><h2><Coins />分配金の履歴（1口あたり）</h2></div>
          {!d.dist ? <Empty>このファンドは分配せず、配当・利子をファンド内で再投資します（基準価額に反映）。</Empty>
            : f.dists.length === 0 ? <Empty>まだ分配はありません。四半期ごとに分配します。</Empty> : (
              <ul class="fd-log panel-body">{f.dists.slice(0, 12).map((x) => <li><span class="tiny sub">{dayLabel(x.d)}</span><span class="num small">{x.per.toLocaleString('ja-JP', { maximumFractionDigits: 2 })}円</span></li>)}</ul>
            )}
        </section>
      </div>
      {trade && <FundTrade id={id} initialSide={trade} onClose={() => setTrade(null)} />}
    </>
  );
}
