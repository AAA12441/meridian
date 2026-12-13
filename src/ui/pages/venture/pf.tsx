// ベンチャー投資のポートフォリオ（v29）
import { game, hrefOf, rev } from '../../store';
import { cls, signedYen } from '../../format';
import { Empty } from '../../components/common';
import { SEC, STAGES } from '../../../engine/vc/data';
import { portfolioReview } from '../../../engine/vc/advice';
import { Bars, Kpi, VRow, man, mult, pctS } from './ui';

export function PortfolioPage() {
  rev.value;
  const vc = game.vc;
  const r = portfolioReview(game);
  const pos = vc.positions('me').map((p) => ({ p, v: vc.co(p.vid)!, val: vc.posValue(p) })).filter((x) => x.v).sort((a, b) => b.val - a.val);
  const pend = vc.active().filter((v) => v.r && v.r.mine > 0);
  const locks = Object.entries(vc.st.lock).filter(([, l]) => game.day < l.until);
  return (
    <>
      <section class="panel">
        <div class="panel-head"><h2>ポートフォリオの概要</h2></div>
        <div class="panel-body stack">
          <div class="vx-kpis">
            <Kpi label="推定の価値" value={man(r.value)} sub={r.pend > 0 ? `申込中 ${man(r.pend)}` : undefined} />
            <Kpi label="含み損益" value={signedYen(r.value - r.cost)} tone={r.value >= r.cost ? 'up' : 'down'} sub={r.cost > 0 ? `倍率 ${mult(r.value / r.cost)}` : undefined} />
            <Kpi label="投資先" value={`${r.n}社`} sub={`総資産の${pctS(r.share, 1)}`} />
            <Kpi label="回収済み" value={man(r.realized)} sub={r.realizedCost > 0 ? `投資額 ${man(r.realizedCost)}` : undefined} />
          </div>
          {r.warn.map((w) => <p class="small down" style={{ margin: 0 }}>{w}</p>)}
          {r.tips.map((w) => <p class="small sub" style={{ margin: 0 }}>{w}</p>)}
        </div>
      </section>
      {r.n > 0 && (
        <section class="panel">
          <div class="panel-head"><h2>分散の状況</h2></div>
          <div class="panel-body stack">
            <span class="tiny sub">段階別</span>
            <Bars rows={r.byStage.filter((x) => x.value > 0).map((x) => ({ label: STAGES[x.st].short, v: x.value }))} />
            <span class="tiny sub">業種別</span>
            <Bars rows={r.bySec.filter((x) => x.value > 0).map((x) => ({ label: SEC[x.sec].short, v: x.value, hue: SEC[x.sec].hue }))} />
          </div>
        </section>
      )}
      {pend.length > 0 && (
        <section class="panel">
          <div class="panel-head"><h2>申込中の出資</h2><span class="tiny sub">締切の日に株に変わります</span></div>
          <div class="panel-body vx-list">{pend.map((v) => <VRow v={v} right={<><b class="num">{man(v.r!.mine)}</b><span class="tiny sub">申込額</span></>} />)}</div>
        </section>
      )}
      <section class="panel">
        <div class="panel-head"><h2>保有している未上場株</h2></div>
        <div class="panel-body vx-list">
          {pos.length ? pos.map(({ p, v, val }) => (
            <VRow v={v} right={<><b class={cls('num', val >= p.cost ? 'up' : 'down')}>{mult(val / Math.max(1, p.cost))}</b><span class="tiny sub num">{man(val)}</span></>}
              sub={<span class="tiny sub">投資 {man(p.cost)}・持分 {pctS(vc.pct(p), 3)}</span>} />
          )) : <Empty>まだ未上場株を持っていません。<a href={hrefOf('/venture/deals')}>調達中の案件</a>から出資できます</Empty>}
        </div>
      </section>
      {locks.length > 0 && (
        <section class="panel">
          <div class="panel-head"><h2>上場後のロックアップ</h2></div>
          <div class="panel-body vx-list">{locks.map(([cid, l]) => { const c = game.company(cid); return c ? <a class="vx-row" href={hrefOf(`/stock/${cid}`)}><div class="vx-row-main"><b>{c.name}</b><span class="tiny sub">{l.sh.toLocaleString()}株・あと{l.until - game.day}日は売れません</span></div></a> : null; })}</div>
        </section>
      )}
    </>
  );
}
