import { Briefcase, ClipboardList, PieChart, ShieldAlert, X } from 'lucide-preact';
import { yieldNow } from '../../engine/dividends';
import { play as playSfx } from '../../audio/sounds';
import { SECTOR_MAP, SECTORS } from '../../engine/data';
import { dayChange } from '../../engine/market';
import { game, hrefOf, navigate, rev, toast, uiNow } from '../store';
import { PmPortfolioHero } from '../premium/Pages';
import { Donut, Empty, Logo, SECTOR_COLORS } from '../components/common';
import { cls, pct, pctPlain, px, qty, shortYen, signedYen, tone, yen } from '../format';

export function Portfolio() {
  rev.value;
  const g = game;
  const s = g.s;
  const rows = Object.entries(s.holdings).filter(([, h]) => h.shares > 0).map(([id, h]) => {
    const c = g.company(id)!;
    const value = h.shares * c.price;
    return { c, h, value, pl: value - h.cost, plPct: value / h.cost - 1, dayPl: h.shares * (c.price - c.prevClose) };
  }).sort((a, b) => b.value - a.value);
  const stock = g.stockValue();
  const total = g.totalAssets();
  const unreal = g.unrealized();
  const dayPl = rows.reduce((a, r) => a + r.dayPl, 0);
  const bySec = SECTORS.map((sec) => ({ label: sec.name, value: rows.filter((r) => r.c.sector === sec.id).reduce((a, r) => a + r.value, 0), color: SECTOR_COLORS[sec.id] })).filter((x) => x.value > 0).sort((a, b) => b.value - a.value);
  const wRisk = stock ? rows.reduce((a, r) => a + r.c.risk * r.value, 0) / stock : 0;
  const top = rows[0] ? rows[0].value / Math.max(1, stock) : 0;
  const st = s.stats;
  const tax = game.taxState();
  const winRate = st.tradesClosed ? st.tradesWon / st.tradesClosed : 0;
  const divAnnual = rows.reduce((a, r) => a + r.value * yieldNow(r.c, game.fxOf(r.c)), 0);

  return (
    <div class="stack">
      <div class="page-head"><div><h1>ポートフォリオ</h1><p>保有株式 {rows.length}銘柄・未約定の注文 {s.orders.length}件</p></div></div>
      {uiNow.value === 'premium' && <PmPortfolioHero />}
      <div class="kpis">
        <div class="kpi"><div class="label">株式評価額</div><div class="value">{yen(stock)}</div><div class="delta sub">総資産の{total ? pctPlain(stock / total) : '0%'}</div></div>
        <div class="kpi"><div class="label">含み損益</div><div class={cls('value', tone(unreal))}>{signedYen(unreal)}</div></div>
        <div class="kpi"><div class="label">本日の損益</div><div class={cls('value', tone(dayPl))}>{signedYen(dayPl)}</div></div>
        <div class="kpi"><div class="label">確定損益</div><div class={cls('value', tone(st.realizedStock))}>{signedYen(st.realizedStock)}</div><div class="delta sub">手数料 {yen(st.fees)}</div></div>
        <div class="kpi"><div class="label">受取配当</div><div class="value">{yen(st.dividends)}</div><div class="delta sub">年間見込み {shortYen(divAnnual)}</div></div>
        <div class="kpi"><div class="label">今年の税金（源泉徴収）</div><div class="value">{tax.on ? yen(tax.withheld) : 'なし'}</div><div class="delta sub">{tax.on ? `通算損益 ${signedYen(Math.round(tax.gain))}・税率20.315%` : '設定で税金計算がオフです'}</div></div>
        <div class="kpi"><div class="label">投資勝率</div><div class="value">{st.tradesClosed ? pctPlain(winRate) : '—'}</div><div class="delta sub">{st.tradesWon}勝{st.tradesClosed - st.tradesWon}敗</div></div>
      </div>
      <div class="grid g-12">
        <section class="panel span-8">
          <div class="panel-head"><h2><Briefcase />保有株式</h2></div>
          {rows.length === 0 ? <Empty>保有している株式はありません。<br /><button class="btn sm" onClick={() => navigate('/market')}>銘柄を探す</button></Empty> : (
            <div class="table-wrap"><table class="t">
              <thead><tr><th>銘柄</th><th class="num">保有数</th><th class="num">平均取得単価</th><th class="num">現在値</th><th class="num">前日比</th><th class="num">評価額</th><th class="num">含み損益</th><th class="num">比率</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr class="click" onClick={() => navigate(`/stock/${r.c.id}`)}>
                    <td><div class="sym"><Logo c={r.c} size={24} /><div><div class="tk">{r.c.ticker}</div><div class="nm ellipsis">{r.c.name}</div></div></div></td>
                    <td class="num">{qty(r.h.shares)}{r.h.reserved > 0 && <div class="tiny mute">注文中 {qty(r.h.reserved)}</div>}</td>
                    <td class="num">{px(r.h.cost / r.h.shares)}</td>
                    <td class="num">{px(r.c.price)}</td>
                    <td class={cls('num', tone(dayChange(r.c)))}>{pct(dayChange(r.c))}</td>
                    <td class="num">{yen(r.value)}</td>
                    <td class={cls('num', tone(r.pl))}>{signedYen(r.pl)}<div class="tiny">{pct(r.plPct)}</div></td>
                    <td class="num">{pctPlain(r.value / stock)}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
        </section>
        <div class="span-4 stack">
          <section class="panel">
            <div class="panel-head"><h2><PieChart />セクター配分</h2></div>
            <div class="panel-body">
              {bySec.length === 0 ? <p class="sub small">株式を購入するとここに配分が表示されます。</p> : (
                <div class="donut-wrap">
                  <Donut slices={bySec} size={130} center={<div><div class="tiny sub">{bySec.length}業種</div></div>} />
                  <div class="legend">{bySec.map((x) => <div><i style={{ background: x.color }} /><span class="ellipsis">{x.label}</span><span class="num sub">{pctPlain(x.value / stock)}</span></div>)}</div>
                </div>
              )}
            </div>
          </section>
          <section class="panel">
            <div class="panel-head"><h2><ShieldAlert />リスク分析</h2></div>
            <div class="panel-body">
              <dl class="dl" style={{ gridTemplateColumns: '1fr', margin: 0 }}>
                <div><dt>加重平均リスク</dt><dd>{stock ? `${wRisk.toFixed(2)} / 5` : '—'}</dd></div>
                <div><dt>最大銘柄の比率</dt><dd class={top > 0.4 ? 'down' : ''}>{stock ? pctPlain(top) : '—'}</dd></div>
                <div><dt>現金比率</dt><dd>{total ? pctPlain(s.cash / total) : '—'}</dd></div>
                <div><dt>最大ドローダウン</dt><dd class="down">{pctPlain(st.maxDrawdown)}</dd></div>
                <div><dt>最高利益の取引</dt><dd class="up">{signedYen(st.bestTrade)}</dd></div>
                <div><dt>最大損失の取引</dt><dd class="down">{signedYen(st.worstTrade)}</dd></div>
              </dl>
              {top > 0.4 && <p class="tiny" style={{ color: 'var(--gold)', marginTop: 8 }}>1銘柄に資産が集中しています。分散すると急落時の影響を抑えられます。</p>}
            </div>
          </section>
        </div>
        <section class="panel span-12">
          <div class="panel-head"><h2><ClipboardList />未約定の注文</h2><span class="tiny sub">買い注文の拘束資金 {yen(s.reservedCash)}</span></div>
          {s.orders.length === 0 ? <Empty>未約定の注文はありません。指値・逆指値は銘柄詳細の注文パネルから出せます。</Empty> : (
            <div class="table-wrap"><table class="t">
              <thead><tr><th>銘柄</th><th>種別</th><th class="num">数量</th><th class="num">指定価格</th><th class="num">現在値</th><th class="num">乖離</th><th class="num">拘束額</th><th /></tr></thead>
              <tbody>
                {s.orders.map((o) => {
                  const c = g.company(o.companyId);
                  if (!c) return null;
                  return (
                    <tr>
                      <td><a class="sym" href={hrefOf(`/stock/${c.id}`)}><Logo c={c} size={22} /><span class="tk">{c.ticker}</span></a></td>
                      <td><span class={cls('tag', o.side === 'buy' ? 'pos' : 'neg')}>{o.type === 'limit' ? '指値' : '逆指値'}{o.side === 'buy' ? '買い' : '売り'}</span></td>
                      <td class="num">{qty(o.qty)}</td>
                      <td class="num">{px(o.price)}</td>
                      <td class="num">{px(c.price)}</td>
                      <td class="num sub">{pct(o.price / c.price - 1)}</td>
                      <td class="num">{o.side === 'buy' ? yen(o.reservedCash) : `${qty(o.qty)}株`}</td>
                      <td class="right"><button class="btn sm ghost" onClick={() => { g.cancelOrder(o.id); playSfx('st.cancel'); toast('注文を取り消しました'); }}><X />取消</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table></div>
          )}
        </section>
      </div>
    </div>
  );
}

export { SECTOR_MAP };
