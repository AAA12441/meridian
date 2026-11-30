// 資産配分と重複分析：保有ファンドの中身と個別株を合算した実質的な投資先・目標配分との差
import { Building2, Globe2, Layers, PieChart, Target, Wallet } from 'lucide-preact';
import { FUND_MAP, type FundId } from '../../../engine/funds/defs';
import { overlap, portfolioExposure, sortedShares, topShare } from '../../../engine/funds/analytics';
import type { TargetAlloc } from '../../../engine/funds/types';
import { COUNTRY_MAP } from '../../../engine/wx/countries';
import type { CountryId } from '../../../engine/wx/types';
import { game, hrefOf, rev } from '../../store';
import { cls, yen } from '../../format';
import { Empty, Toggle } from '../../components/common';
import { CountryLink, HBar } from '../../components/wx/util';
import { rpPlain } from './shared';

const ALLOC: { k: keyof TargetAlloc; l: string; c: string }[] = [
  { k: 'stockFund', l: '株式ファンド', c: '#d1a954' }, { k: 'stock', l: '個別株式', c: '#5b8def' }, { k: 'bond', l: '債券', c: '#8a9ab2' },
  { k: 'estate', l: '不動産', c: '#c4632a' }, { k: 'gold', l: '金', c: '#e9c95a' }, { k: 'cash', l: '現金', c: '#1ec98f' },
];

export function AnalysisPage() {
  rev.value;
  const g = game;
  const fs = g.funds;
  const ex = portfolioExposure(fs);
  const held = Object.keys(fs.st.hold);
  const comps = sortedShares(ex.companies, ex.total);
  const cty = sortedShares(ex.country, ex.total);
  const sec = sortedShares(ex.sector, ex.total);
  const ccy = sortedShares(ex.ccy, ex.total);
  const top10 = topShare(ex.companies, ex.total, 10);
  const alloc = fs.allocation();
  const allocTot = Object.values(alloc).reduce((a, x) => a + x, 0) || 1;
  const t = fs.st.target;
  const tSum = ALLOC.reduce((a, x) => a + t[x.k], 0);
  const setT = (k: keyof TargetAlloc, v: number) => { t[k] = Math.max(0, Math.min(100, Math.round(v))); g.afterChange(); };
  // 直接保有とファンド経由を企業ごとに分ける
  const directOf = (id: string) => { const h = g.s.holdings[id]; const c = g.company(id); return h && c ? h.shares * c.price : 0; };
  return (
    <>
      <div class="page-head"><div><h1>資産配分・重複分析</h1><p>保有ファンドの中身（ルックスルー）と直接持っている個別株を合算し、実質的にどこへ投資しているかを表示します</p></div></div>
      <section class="panel">
        <div class="panel-head"><h2><Target />目標の資産配分</h2><Toggle checked={t.on} onChange={(v) => { t.on = v; g.afterChange(); }} label="目標配分を積立に使う" /></div>
        <div class="table-wrap">
          <table class="t">
            <thead><tr><th>区分</th><th class="num hide-sm">評価額</th><th class="num">今の比率</th><th class="num">目標</th><th class="num">差</th><th class="hide-sm" style={{ width: '30%' }}>今の比率と目標</th></tr></thead>
            <tbody>
              {ALLOC.map((a) => {
                const cur = alloc[a.k] / allocTot * 100;
                const diff = t[a.k] - cur;
                return (
                  <tr>
                    <td><i class="fd-dot" style={{ background: a.c }} />{a.l}</td>
                    <td class="num hide-sm">{yen(Math.round(alloc[a.k]))}</td>
                    <td class="num">{cur.toFixed(1)}%</td>
                    <td class="num"><div class="input-group fd-w"><input class="input num" inputMode="numeric" value={t[a.k]} aria-label={`${a.l}の目標（%）`} onChange={(e) => setT(a.k, Number(e.currentTarget.value.replace(/\D/g, '')) || 0)} /><span class="suffix">%</span></div></td>
                    <td class={cls('num', Math.abs(diff) < 2 ? 'mute' : diff > 0 ? 'up' : 'down')}>{diff > 0 ? `${diff.toFixed(1)}pt 不足` : diff < 0 ? `${(-diff).toFixed(1)}pt 超過` : '—'}</td>
                    <td class="hide-sm"><span class="fd-tbar"><i style={{ width: `${Math.min(100, cur)}%`, background: a.c }} /><b style={{ left: `${Math.min(100, t[a.k])}%` }} title={`目標 ${t[a.k]}%`} /></span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p class={cls('tiny panel-body', Math.abs(tSum - 100) > 0.5 ? 'down' : 'sub')} style={{ margin: 0 }}>
          目標の合計 {tSum}%{Math.abs(tSum - 100) > 0.5 ? '（100%にしてください）' : ''}。目標配分を有効にし、積立の設定で「目標配分に合わせる」をオンにすると、不足している区分の積立先へ多めに配分します。
          債券は国債と債券ファンド、不動産は物件の純資産と不動産株ファンド。自動で売却して配分を戻す機能はありません（売却は必ずご自身で行ってください）。コンビニ事業の評価額は含めていません。
        </p>
      </section>

      {ex.total <= 0 ? <div style={{ marginTop: 12 }}><Empty>ファンドか個別株を保有すると、実質的な投資先がここに表示されます。<a href={hrefOf('/funds')}>ファンド市場へ</a></Empty></div> : (
        <div class="grid g-12" style={{ marginTop: 12 }}>
          <div class="wx-kpis span-12">
            <div class="wx-stat"><span class="l">分析の対象</span><span class="v num">{yen(Math.round(ex.total))}</span><span class="s">ファンド経由 {rpPlain(ex.viaFunds / ex.total, 0)}・直接 {rpPlain(ex.direct / ex.total, 0)}</span></div>
            <div class="wx-stat"><span class="l">実質的な投資先企業</span><span class="v num">{comps.length}社</span><span class="s">ファンド{held.length}本＋個別株</span></div>
            <div class="wx-stat"><span class="l">上位10社への集中度</span><span class={cls('v num', top10 > 0.5 ? 'down' : '')}>{rpPlain(top10)}</span><span class="s">{top10 > 0.5 ? '少数の企業に集中しています' : '分散されています'}</span></div>
            <div class="wx-stat"><span class="l">円以外の通貨</span><span class="v num">{rpPlain(1 - (ex.ccy.get('MZY') ?? 0) / ex.total)}</span><span class="s">為替の影響を受ける割合</span></div>
          </div>
          <section class="panel span-6">
            <div class="panel-head"><h2><Building2 />実質的な企業別の投資額（上位15社）</h2></div>
            <div class="table-wrap">
              <table class="t">
                <thead><tr><th>企業</th><th class="num">比率</th><th class="num hide-sm">ファンド経由</th><th class="num hide-sm">直接保有</th></tr></thead>
                <tbody>{comps.slice(0, 15).map((x) => { const c = g.company(x.k); const dir = directOf(x.k); return (
                  <tr><td><a href={hrefOf(`/stock/${x.k}`)}>{c?.name ?? x.k}</a></td><td class="num">{rpPlain(x.w, 1)}</td><td class="num hide-sm">{yen(Math.round(x.v - dir))}</td><td class="num hide-sm">{dir ? yen(Math.round(dir)) : '—'}</td></tr>
                ); })}</tbody>
              </table>
            </div>
          </section>
          <section class="panel span-6">
            <div class="panel-head"><h2><Globe2 />国・地域別</h2></div>
            <ul class="fd-bars panel-body">{cty.slice(0, 12).map((x) => <li><span class="k">{x.k in COUNTRY_MAP ? <CountryLink id={x.k as CountryId} /> : x.k}</span><HBar v={x.w} max={cty[0].w} /><span class="num">{rpPlain(x.w)}</span></li>)}</ul>
          </section>
          <section class="panel span-6">
            <div class="panel-head"><h2><Layers />業種・資産別</h2></div>
            <ul class="fd-bars panel-body">{sec.slice(0, 12).map((x) => <li><span class="k">{x.k}</span><HBar v={x.w} max={sec[0].w} color="var(--blue)" /><span class="num">{rpPlain(x.w)}</span></li>)}</ul>
          </section>
          <section class="panel span-6">
            <div class="panel-head"><h2><Wallet />通貨別</h2></div>
            <ul class="fd-bars panel-body">{ccy.slice(0, 10).map((x) => <li><span class="k num">{x.k === 'MZY' ? '円' : x.k}</span><HBar v={x.w} max={ccy[0].w} color="var(--up)" /><span class="num">{rpPlain(x.w)}</span></li>)}</ul>
          </section>
          {held.length > 1 && (
            <section class="panel span-12">
              <div class="panel-head"><h2><PieChart />保有ファンド間の重複率</h2><span class="tiny sub">同じ企業への比率の小さい方の合計</span></div>
              <div class="table-wrap">
                <table class="t fd-cmp">
                  <thead><tr><th />{held.map((id) => <th class="num">{FUND_MAP[id as FundId].short}</th>)}</tr></thead>
                  <tbody>{held.map((a) => <tr><th scope="row">{FUND_MAP[a as FundId].short}</th>{held.map((b) => { const o = a === b ? 1 : overlap(fs, a, b); return <td class="num" style={{ background: a === b ? undefined : `rgba(209,169,84,${(o * 0.5).toFixed(2)})` }}>{a === b ? '—' : rpPlain(o, 0)}</td>; })}</tr>)}</tbody>
                </table>
              </div>
              <p class="tiny sub panel-body" style={{ margin: 0 }}>重複率が高いファンドを複数持つと、同じ企業に重ねて投資していることになります（例：全世界株式とアルメリア大型株は上位銘柄が共通）。</p>
            </section>
          )}
        </div>
      )}
    </>
  );
}
