import { useState } from 'preact/hooks';
import { ClipboardList, Settings2, Trash2, Truck, Warehouse } from 'lucide-preact';
import { CAT_MAP, PRODUCTS, SUPPLIERS, type SupplierId } from '../../../engine/conv/data';
import { currentStore, game, rev, toast } from '../../store';
import { ProductIcon } from '../../components/conv/ProductIcon';
import { Empty, Toggle } from '../../components/common';
import { cls, yen } from '../../format';
import { ConvShell } from './common';

export function ConvInventory() {
  rev.value;
  const st = currentStore();
  const [filter, setFilter] = useState<'all' | 'low' | 'over' | 'expiring'>('all');
  return (
    <ConvShell title="在庫管理" desc="在庫数・賞味期限・自動発注・値引き・廃棄を管理します。在庫は原価で資産に計上されます">
      {st && (() => {
        const conv = game.conv;
        const c = game.s.conv;
        const day = game.day;
        const canAuto = (st.equip.autoOrder ?? 0) > 0 && conv.unlocked('autoOrder');
        const mgr = st.delegated && conv.hasManager(st);
        const rows = st.prods.map((ps, i) => ({ ps, i })).filter(({ ps, i }) => ps.carry && conv.sellable(st, i)).map(({ ps, i }) => {
          const stock = conv.stockOf(ps);
          const today = ps.lots.filter((l) => l.exp <= day).reduce((a, l) => a + l.q, 0);
          const tomorrow = ps.lots.filter((l) => l.exp === day + 1).reduce((a, l) => a + l.q, 0);
          const avg = ps.recent.length ? ps.recent.reduce((a, b) => a + b, 0) / ps.recent.length : 0;
          const life = CAT_MAP[PRODUCTS[i].cat].life;
          const status: 'out' | 'low' | 'over' | 'ok' = stock === 0 ? 'out' : stock <= ps.min ? 'low' : life <= 3 && avg > 0 && stock > avg * (life + 0.5) * 1.6 ? 'over' : 'ok';
          return { ps, i, stock, today, tomorrow, avg, status, transit: conv.inTransit(st, i) };
        }).filter((r) => filter === 'all' || (filter === 'low' && (r.status === 'low' || r.status === 'out')) || (filter === 'over' && r.status === 'over') || (filter === 'expiring' && r.today > 0));
        const invValue = conv.inventoryValue(st);
        const deliveries = c.deliveries.filter((d) => d.storeId === st.id);
        const orders = c.orders.filter((o) => o.storeId === st.id).slice(0, 15);
        const label = { out: ['欠品', 'neg'], low: ['在庫少', 'gold'], over: ['過剰', 'neg'], ok: ['適正', 'pos'] } as const;
        return (
          <div class="stack">
            <div class="grid g-12">
              <section class="panel span-7">
                <div class="panel-head"><h2><Settings2 />自動発注と値引き</h2><span class="tiny sub">在庫評価額 {yen(Math.round(invValue))}</span></div>
                <div class="panel-body stack" style={{ gap: 10 }}>
                  <div class="row between wrap">
                    <div><b class="small">自動発注</b><div class="tiny sub">{canAuto ? '最低在庫を下回った商品を、毎朝と昼に目標在庫まで発注します' : mgr ? '店長が代わりに発注しています' : '自動発注システム（設備・本部Lv2）か店長が必要です'}</div></div>
                    <Toggle checked={st.autoOrder && (canAuto || mgr)} label="自動発注" onChange={(v) => { if (!canAuto && !mgr) { toast('自動発注システムを導入するか、店長に経営を任せてください', 'neg'); return; } st.autoOrder = v; game.afterChange(); }} />
                  </div>
                  <div class="row wrap" style={{ gap: 14 }}>
                    <label class="small row" style={{ gap: 6 }}>仕入れ先
                      <select class="input" style={{ width: 'auto' }} value={st.supplier} onChange={(e) => { st.supplier = (e.target as HTMLSelectElement).value as SupplierId; game.afterChange(); }}>
                        {SUPPLIERS.map((s) => <option value={s.id}>{s.name}</option>)}
                      </select>
                    </label>
                    <label class="small row" style={{ gap: 6 }}>1日の予算上限
                      <input class="input num" style={{ width: 120 }} inputMode="numeric" value={st.orderBudget} onChange={(e) => { st.orderBudget = Math.max(0, Number((e.target as HTMLInputElement).value) || 0); game.afterChange(); }} />円
                    </label>
                    <button class="btn sm" onClick={() => { conv.forecastTargets(st, (st.equip.aiForecast ?? 0) === 0); game.afterChange(); toast('販売実績から目標在庫を再計算しました', 'pos'); }}>販売実績から目標在庫を設定</button>
                  </div>
                  <div class="row between wrap">
                    <div><b class="small">期限間近の値引き</b><div class="tiny sub">賞味期限当日の18時以降、指定の割合で値引きして売り切りを狙います</div></div>
                    <div class="row">
                      <select class="input" style={{ width: 'auto' }} value={st.discountRate} onChange={(e) => { st.discountRate = Number((e.target as HTMLSelectElement).value); game.afterChange(); }} aria-label="値引き率">
                        {[0, 0.1, 0.2, 0.3, 0.4, 0.5].map((r) => <option value={r}>{r === 0 ? '値引きしない' : `${r * 100}%引き`}</option>)}
                      </select>
                      <label class="small row" style={{ gap: 6 }}>自動<Toggle checked={st.autoDiscount} label="自動値引き" onChange={(v) => { if (v && !conv.unlocked('autoDiscount')) { toast('自動値引きは本部レベル2で解放されます', 'neg'); return; } st.autoDiscount = v; game.afterChange(); }} /></label>
                    </div>
                  </div>
                </div>
              </section>
              <section class="panel span-5">
                <div class="panel-head"><h2><Truck />配送中</h2><span class="tiny sub">{deliveries.length}便</span></div>
                {deliveries.length === 0 ? <Empty>配送中の商品はありません。</Empty> : (
                  <table class="t"><tbody>{deliveries.map((d) => (
                    <tr><td class="small">{d.items.length}品目・{d.items.reduce((a, x) => a + x.q, 0)}個</td><td class="num">{yen(d.total)}</td><td class="num sub">到着まで{Math.max(0, d.arrive - game.s.tick) * 3}時間</td></tr>
                  ))}</tbody></table>
                )}
              </section>
            </div>
            <section class="panel">
              <div class="panel-head"><h2><Warehouse />在庫一覧</h2>
                <div class="row">
                  <div class="chips">
                    {([['all', 'すべて'], ['low', '欠品・在庫少'], ['over', '過剰在庫'], ['expiring', '本日期限']] as const).map(([k, l]) => <button class={cls('chip', filter === k && 'on')} onClick={() => setFilter(k)}>{l}</button>)}
                  </div>
                  <button class="btn sm ghost" onClick={() => { let q = 0, cost = 0; st.prods.forEach((_, i) => { const r = conv.disposeExpired(st, i); q += r.q; cost += r.cost; }); game.afterChange(); toast(q ? `期限当日の${q}個を廃棄しました（${yen(Math.round(cost))}の損失）` : '廃棄する商品はありません', q ? 'neg' : 'neu'); }}><Trash2 />期限当日分を廃棄</button>
                </div>
              </div>
              {rows.length === 0 ? <Empty>該当する商品はありません。</Empty> : (
                <div class="table-wrap"><table class="t conv-table">
                  <thead><tr><th>商品</th><th>状態</th><th class="num">在庫</th><th class="num hide-sm">配送中</th><th class="num">本日期限</th><th class="num hide-sm">明日期限</th><th class="num">7日平均販売</th><th class="num">最低在庫</th><th class="num">目標在庫</th><th class="num hide-sm">累計廃棄</th><th class="num hide-sm">累計販売</th></tr></thead>
                  <tbody>{rows.map((r) => (
                    <tr>
                      <td><div class="sym"><ProductIcon pi={r.i} size={24} /><span class="small ellipsis" style={{ maxWidth: 180 }}>{PRODUCTS[r.i].name}</span></div></td>
                      <td><span class={cls('tag', label[r.status][1])}>{label[r.status][0]}</span></td>
                      <td class="num">{r.stock}</td>
                      <td class="num sub hide-sm">{r.transit || '—'}</td>
                      <td class={cls('num', r.today > 0 && 'down')}>{r.today || '—'}</td>
                      <td class="num hide-sm">{r.tomorrow || '—'}</td>
                      <td class="num">{r.avg.toFixed(1)}</td>
                      <td class="num"><input class="input num qty-in" value={r.ps.min} inputMode="numeric" aria-label="最低在庫" onChange={(e) => { r.ps.min = Math.max(0, Math.floor(Number((e.target as HTMLInputElement).value) || 0)); game.afterChange(); }} /></td>
                      <td class="num"><input class="input num qty-in" value={r.ps.target} inputMode="numeric" aria-label="目標在庫" onChange={(e) => { r.ps.target = Math.max(0, Math.min(conv.maxStock(st, r.i), Math.floor(Number((e.target as HTMLInputElement).value) || 0))); game.afterChange(); }} /></td>
                      <td class="num sub hide-sm">{r.ps.wasted}</td>
                      <td class="num hide-sm">{r.ps.sold}</td>
                    </tr>
                  ))}</tbody>
                </table></div>
              )}
            </section>
            <section class="panel">
              <div class="panel-head"><h2><ClipboardList />発注履歴</h2></div>
              {orders.length === 0 ? <Empty>まだ発注していません。「商品・仕入れ」から発注できます。</Empty> : (
                <table class="t"><thead><tr><th>日時</th><th>区分</th><th>仕入れ先</th><th class="num">数量</th><th class="num">金額（配送料込み）</th><th>状況</th></tr></thead><tbody>
                  {orders.map((o) => (
                    <tr><td class="num sub">{Math.floor(o.tick / 8) + 1}日目 {(o.tick % 8) * 3}時</td><td>{o.auto ? <span class="tag gold">自動</span> : <span class="tag">手動</span>}</td><td class="small">{SUPPLIERS.find((s) => s.id === o.supplier)?.name}</td><td class="num">{o.items}</td><td class="num">{yen(o.total)}</td><td class="small">{o.status === 'done' ? '納品済み' : o.status === 'delayed' ? <span class="down">遅延</span> : '配送中'}</td></tr>
                  ))}
                </tbody></table>
              )}
            </section>
          </div>
        );
      })()}
    </ConvShell>
  );
}
