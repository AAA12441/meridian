// 分配金・取引履歴
import { useState } from 'preact/hooks';
import { Coins, History } from 'lucide-preact';
import { FUND_MAP, type FundId } from '../../../engine/funds/defs';
import { game, hrefOf, rev } from '../../store';
import { cls, dayLabel, signedYen, yen } from '../../format';
import { Empty } from '../../components/common';
import { navFmt, unitsFmt } from './shared';

const SRC: Record<string, string> = { manual: '手動', plan: '積立', reinvest: '分配金の再投資' };

export function IncomePage() {
  rev.value;
  const g = game;
  const fs = g.funds;
  const [tab, setTab] = useState<'dist' | 'trades'>('dist');
  const log = fs.st.distLog;
  const year = log.filter((x) => x.d > g.day - 240).reduce((a, x) => a + x.net, 0);
  const distHolds = Object.entries(fs.st.hold).filter(([id]) => FUND_MAP[id as FundId].dist);
  return (
    <>
      <div class="page-head"><div><h1>分配金・取引履歴</h1><p>分配型ファンドの分配金（四半期ごと）と、投資信託・積立の取引の記録</p></div></div>
      <div class="wx-kpis fd-kpis">
        <div class="wx-stat"><span class="l">分配金の累計（税引後）</span><span class="v num">{yen(Math.round(fs.distTotal()))}</span><span class="s">保有中のファンド</span></div>
        <div class="wx-stat"><span class="l">直近1年の分配金</span><span class="v num">{yen(Math.round(year))}</span><span class="s">{log.filter((x) => x.d > g.day - 240).length}回</span></div>
        <div class="wx-stat"><span class="l">分配型ファンドの保有</span><span class="v num">{distHolds.length}本</span><span class="s">{distHolds.filter(([, h]) => h.dist === 'reinvest').length}本を自動再投資</span></div>
      </div>
      {distHolds.length > 0 && (
        <section class="panel" style={{ marginTop: 12 }}>
          <div class="panel-head"><h2><Coins />受け取り方の設定</h2><span class="tiny sub">分配型でないファンドは、配当をファンド内で再投資します（基準価額に反映）</span></div>
          <div class="table-wrap"><table class="t">
            <thead><tr><th>ファンド</th><th class="num">保有口数</th><th>受け取り方</th><th class="num">累計</th></tr></thead>
            <tbody>{distHolds.map(([id, h]) => (
              <tr><td><a href={hrefOf(`/fund/${id}`)}>{FUND_MAP[id as FundId].name}</a></td><td class="num">{unitsFmt(h.u)}</td>
                <td><span class="seg" role="group" aria-label="受け取り方"><button class={cls(h.dist === 'cash' && 'on')} aria-pressed={h.dist === 'cash'} onClick={() => fs.setDistMode(id, 'cash')}>現金で受取</button><button class={cls(h.dist === 'reinvest' && 'on')} aria-pressed={h.dist === 'reinvest'} onClick={() => fs.setDistMode(id, 'reinvest')}>自動再投資</button></span></td>
                <td class="num">{yen(h.distTotal)}</td></tr>
            ))}</tbody>
          </table></div>
        </section>
      )}
      <section class="panel" style={{ marginTop: 12 }}>
        <div class="panel-head"><h2><History />履歴</h2><span class="seg" role="group" aria-label="表示"><button class={cls(tab === 'dist' && 'on')} aria-pressed={tab === 'dist'} onClick={() => setTab('dist')}>分配金</button><button class={cls(tab === 'trades' && 'on')} aria-pressed={tab === 'trades'} onClick={() => setTab('trades')}>取引</button></span></div>
        {tab === 'dist' ? (log.length === 0 ? <Empty>まだ分配金はありません。分配型のファンド（世界高配当株・世界債券など）を持つと四半期ごとに受け取れます。</Empty> : (
          <div class="table-wrap"><table class="t">
            <thead><tr><th>日付</th><th>ファンド</th><th class="num">1口あたり</th><th class="num hide-sm">口数</th><th class="num">税引前</th><th class="num">税引後</th><th>受け取り方</th></tr></thead>
            <tbody>{log.slice(0, 80).map((x) => <tr><td class="small">{dayLabel(x.d)}</td><td>{FUND_MAP[x.f as FundId].short}</td><td class="num">{x.per.toFixed(2)}円</td><td class="num hide-sm">{unitsFmt(x.u)}</td><td class="num">{yen(x.gross)}</td><td class="num">{yen(x.net)}</td><td class="small">{x.mode === 'reinvest' ? '再投資' : '現金'}</td></tr>)}</tbody>
          </table></div>
        )) : (fs.st.trades.length === 0 ? <Empty>まだ取引はありません。</Empty> : (
          <div class="table-wrap"><table class="t">
            <thead><tr><th>日付</th><th>銘柄</th><th>売買</th><th class="num">数量</th><th class="num">単価</th><th class="num">金額</th><th class="num hide-sm">損益</th><th class="hide-sm">種類</th></tr></thead>
            <tbody>{fs.st.trades.slice(0, 100).map((t) => {
              const name = t.t === 'fund' ? FUND_MAP[t.f as FundId]?.short : g.company(t.f)?.name ?? t.f;
              return <tr><td class="small">{dayLabel(t.d)}</td><td>{t.t === 'fund' ? <a href={hrefOf(`/fund/${t.f}`)}>{name}</a> : <a href={hrefOf(`/stock/${t.f}`)}>{name}</a>}</td><td><span class={cls('tag', t.side === 'buy' ? 'pos' : 'neg')}>{t.side === 'buy' ? '買' : '売'}</span></td><td class="num">{t.t === 'fund' ? `${unitsFmt(t.q)}口` : `${t.q.toLocaleString()}株`}</td><td class="num">{t.t === 'fund' ? navFmt(t.px) : yen(Math.round(t.px))}</td><td class="num">{yen(Math.round(t.amt))}</td><td class={cls('num hide-sm', t.pl !== undefined ? (t.pl >= 0 ? 'up' : 'down') : '')}>{t.pl !== undefined ? signedYen(t.pl) : '—'}</td><td class="hide-sm small">{SRC[t.src]}</td></tr>;
            })}</tbody>
          </table></div>
        ))}
        <p class="tiny sub panel-body" style={{ margin: 0 }}>すべての入出金は<a href={hrefOf('/history')}>取引履歴</a>の共通ウォレットにも記録されています（区分「投資信託」「配当」）。</p>
      </section>
    </>
  );
}
