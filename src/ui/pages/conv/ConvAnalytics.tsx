import { useState } from 'preact/hooks';
import { BarChart3, Clock, LineChart, Package, Store as StoreIcon } from 'lucide-preact';
import { AREA_MAP, CAT_MAP, PRODUCTS, SLOT_LABELS, TYPE_MAP } from '../../../engine/conv/data';
import { DAY_KEYS, afterTaxProfit, emptyDay, grossProfit, netProfit, opProfit } from '../../../engine/conv/sim';
import type { DayRecord } from '../../../engine/conv/types';
import { currentStore, game, rev } from '../../store';
import { Empty } from '../../components/common';
import { ProductIcon } from '../../components/conv/ProductIcon';
import { cls, pctPlain, short, shortYen, signedYen, tone, yen } from '../../format';
import { ConvShell } from './common';
import { breakEven as be } from '../../../engine/conv/report';

type Period = 'day' | 'week' | 'month' | 'year';
const PERIOD: Record<Period, { name: string; days: number; n: number }> = {
  day: { name: '日次', days: 1, n: 30 }, week: { name: '週次', days: 7, n: 16 }, month: { name: '月次', days: 20, n: 12 }, year: { name: '年次', days: 240, n: 5 },
};
const KEYS = DAY_KEYS;

function bucketize(hist: DayRecord[], days: number, n: number): DayRecord[] {
  if (!hist.length) return [];
  const out: DayRecord[] = [];
  const lastDay = hist[hist.length - 1].d;
  const map = new Map<number, DayRecord>();
  for (const r of hist) {
    const b = Math.floor(r.d / days);
    let acc = map.get(b);
    if (!acc) { acc = emptyDay(b * days); map.set(b, acc); }
    for (const k of KEYS) { const v = r[k]; if (v) (acc as any)[k] = ((acc as any)[k] ?? 0) + v; }
    r.slots.forEach((v, i) => (acc!.slots[i] += v));
    acc.sat += r.sat; (acc as any)._n = ((acc as any)._n ?? 0) + 1;
  }
  const firstB = Math.max(Math.floor(hist[0].d / days), Math.floor(lastDay / days) - n + 1);
  for (let b = firstB; b <= Math.floor(lastDay / days); b++) {
    const r = map.get(b) ?? emptyDay(b * days);
    r.sat = (r as any)._n ? r.sat / (r as any)._n : 0;
    out.push(r);
  }
  return out;
}

function sumRecords(rs: DayRecord[]): DayRecord {
  const acc = emptyDay(0);
  for (const r of rs) { for (const k of KEYS) { const v = r[k]; if (v) (acc as any)[k] = ((acc as any)[k] ?? 0) + v; } r.slots.forEach((v, i) => (acc.slots[i] += v)); }
  acc.sat = rs.length ? rs.reduce((a, r) => a + r.sat, 0) / rs.length : 0;
  return acc;
}

function BarChart({ data, label }: { data: DayRecord[]; label: (r: DayRecord) => string }) {
  const W = 760, H = 220, pad = 30;
  const max = Math.max(1, ...data.map((r) => r.rev));
  const minP = Math.min(0, ...data.map(netProfit));
  const range = max - minP;
  const y = (v: number) => H - pad - ((v - minP) / range) * (H - pad - 10);
  const bw = (W - 50) / Math.max(1, data.length);
  const pts = data.map((r, i) => `${50 + i * bw + bw / 2},${y(netProfit(r))}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} class="pl-chart" role="img" aria-label="売上高と税引前利益の推移">
      {[0, 0.25, 0.5, 0.75, 1].map((f) => { const v = minP + range * f; return <g><line x1="46" x2={W} y1={y(v)} y2={y(v)} stroke="#1f2a3a" /><text x="42" y={y(v) + 3} text-anchor="end" class="ax">{short(v)}</text></g>; })}
      <line x1="46" x2={W} y1={y(0)} y2={y(0)} stroke="#5d6b80" />
      {data.map((r, i) => <rect x={50 + i * bw + bw * 0.15} y={y(r.rev)} width={bw * 0.7} height={Math.max(0, y(0) - y(r.rev))} fill="rgba(242,166,90,0.55)"><title>{label(r)} 売上 {yen(Math.round(r.rev))}</title></rect>)}
      <polyline points={pts} fill="none" stroke="var(--up)" stroke-width="2" />
      {data.map((r, i) => <circle cx={50 + i * bw + bw / 2} cy={y(netProfit(r))} r="3" fill={netProfit(r) >= 0 ? 'var(--up)' : 'var(--down)'}><title>{label(r)} 税引前利益 {signedYen(Math.round(netProfit(r)))}</title></circle>)}
      {data.map((r, i) => (data.length <= 16 || i % Math.ceil(data.length / 12) === 0) && <text x={50 + i * bw + bw / 2} y={H - 10} text-anchor="middle" class="ax">{label(r)}</text>)}
    </svg>
  );
}

export function ConvAnalytics() {
  rev.value;
  const [scope, setScope] = useState<'chain' | 'store'>('chain');
  const [period, setPeriod] = useState<Period>('day');
  const c = game.s.conv;
  const st = currentStore();
  const conv = game.conv;
  const hist = scope === 'chain' || !st ? c.chainHistory : st.history;
  const P = PERIOD[period];
  const buckets = bucketize(hist, P.days, P.n);
  const label = (r: DayRecord) => period === 'day' ? `${r.d + 1}日` : period === 'week' ? `${Math.floor(r.d / 7) + 1}週` : period === 'month' ? `${Math.floor(r.d / 20) + 1}月` : `${Math.floor(r.d / 240) + 1}年`;
  const latest = buckets[buckets.length - 1];
  const total = sumRecords(hist.slice(-30));
  const gm = total.rev ? grossProfit(total) / total.rev : 0;
  const daysN = Math.max(1, Math.min(30, hist.length));
  const breakEven = be(total, daysN).sales;
  const stores = scope === 'chain' || !st ? c.stores : [st];
  const invValue = stores.reduce((a, s) => a + conv.inventoryValue(s), 0);
  const turnover = invValue > 0 ? (total.cogs / daysN) * 30 / invValue : 0;
  const invest = stores.reduce((a, s) => a + s.invest + s.equipInvest, 0);
  const dailyNet = netProfit(total) / daysN;
  // 商品別
  const prodRows = PRODUCTS.map((p, i) => ({ i, sold: stores.reduce((a, s) => a + s.prods[i].sold, 0), revenue: stores.reduce((a, s) => a + s.prods[i].revenue, 0), profit: stores.reduce((a, s) => a + s.prods[i].profit, 0), wasted: stores.reduce((a, s) => a + s.prods[i].wasted, 0) }))
    .filter((r) => r.sold > 0).sort((a, b) => b.profit - a.profit);
  const slotMax = Math.max(1, ...total.slots);
  const pl: [string, number, string?][] = latest ? [
    ['売上高', latest.rev], ['売上原価', -latest.cogs], ['粗利益', grossProfit(latest), 'b'],
    ['本部チャージ（ロイヤリティ）', -(latest.roy ?? 0)], ['人件費', -latest.wages], ['家賃', -latest.rent], ['光熱費（本部負担を除く）', -latest.util],
    ['物流費（配送料）', -latest.logi], ['設備維持費', -latest.maint], ['廃棄損失（本部負担を除く）', -latest.waste], ['広告宣伝費', -(latest.ads ?? 0)], ['決済手数料', -(latest.fee ?? 0)],
    ['減価償却費', -(latest.dep ?? 0)], ['その他運営経費', -(latest.misc ?? 0)], ['営業利益', opProfit(latest), 'b'],
    ['特別損失（万引き・修理・本部経費など）', -latest.other], ['営業外収入（手数料・支援金・加盟店収入）', latest.income], ['税引前利益', netProfit(latest), 'b'],
    ['借入の利息', -(latest.int ?? 0)], ['税金', -(latest.tax ?? 0)], ['税引後利益', afterTaxProfit(latest), 'b'],
  ] : [];
  return (
    <ConvShell title="経営分析" desc="売上高と実際の利益を分けて確認できます。経費は日次の締め（0時）に計上されます" needStore={false}
      actions={<div class="seg">{(['chain', 'store'] as const).map((k) => <button class={cls(scope === k && 'on')} onClick={() => setScope(k)} disabled={k === 'store' && !st}>{k === 'chain' ? '全社' : '選択中の店舗'}</button>)}</div>}>
      {!hist.length ? <Empty>まだ締めた営業日がありません。店舗を開いて1日経つとデータが表示されます。</Empty> : (
        <div class="stack">
          <div class="kpis">
            <div class="kpi"><div class="label">売上高（直近{daysN}日）</div><div class="value">{shortYen(total.rev)}</div></div>
            <div class="kpi"><div class="label">粗利益率</div><div class="value">{pctPlain(gm)}</div></div>
            <div class="kpi"><div class="label">営業利益</div><div class={cls('value', tone(opProfit(total)))}>{signedYen(Math.round(opProfit(total)))}</div></div>
            <div class="kpi"><div class="label">税引前利益</div><div class={cls('value', tone(netProfit(total)))}>{signedYen(Math.round(netProfit(total)))}</div></div>
            <div class="kpi"><div class="label">来店客数/日</div><div class="value">{Math.round(total.cust / daysN).toLocaleString()}</div><div class="delta sub">逃した客 {Math.round(total.lost / daysN)}</div></div>
            <div class="kpi"><div class="label">客単価</div><div class="value">{total.cust ? yen(Math.round(total.rev / total.cust)) : '—'}</div></div>
            <div class="kpi"><div class="label">顧客満足度</div><div class="value">{Math.round(total.sat)}</div></div>
            <div class="kpi"><div class="label">在庫回転率（月）</div><div class="value">{turnover.toFixed(1)}回</div></div>
            <div class="kpi"><div class="label">投資回収期間</div><div class="value">{dailyNet > 0 ? `${Math.round(invest / dailyNet)}日` : '—'}</div><div class="delta sub">投資額 {shortYen(invest)}</div></div>
            <div class="kpi"><div class="label">損益分岐点売上</div><div class="value">{Number.isFinite(breakEven) ? `${shortYen(breakEven)}/日` : '—'}</div></div>
          </div>
          <div class="grid g-12">
            <section class="panel span-8">
              <div class="panel-head"><h2><LineChart />売上高と税引前利益</h2>
                <div class="seg">{(Object.keys(PERIOD) as Period[]).map((k) => <button class={cls(period === k && 'on')} onClick={() => setPeriod(k)} aria-pressed={period === k}>{PERIOD[k].name}</button>)}</div>
              </div>
              <div class="panel-body"><BarChart data={buckets} label={label} />
                <p class="tiny sub"><span style={{ color: 'var(--warm)' }}>■</span> 売上高　<span class="up">●</span> 税引前利益（すべての経費・特別損失を差し引いた額）</p></div>
            </section>
            <section class="panel span-4">
              <div class="panel-head"><h2><BarChart3 />損益計算書（{latest ? label(latest) : ''}）</h2></div>
              <table class="t"><tbody>{pl.map(([k, v, b]) => (
                <tr class={cls(b && 'pl-sum')}><td class="small">{k}</td><td class={cls('num', b ? tone(v) : '')}>{b ? signedYen(Math.round(v)) : yen(Math.round(v))}</td><td class="num tiny sub">{latest && latest.rev ? pctPlain(Math.abs(v) / latest.rev) : ''}</td></tr>
              ))}</tbody></table>
            </section>
            <section class="panel span-4">
              <div class="panel-head"><h2><Clock />時間帯別売上（直近{daysN}日）</h2></div>
              <div class="panel-body">
                {total.slots.map((v, i) => (
                  <div class="hbar"><span class="tiny sub">{SLOT_LABELS[i]}〜</span><div class="bar"><i style={{ width: `${(v / slotMax) * 100}%`, background: 'var(--warm)' }} /></div><span class="num tiny">{shortYen(v)}</span></div>
                ))}
              </div>
            </section>
            <section class="panel span-8">
              <div class="panel-head"><h2><Package />商品別の売上・利益（累計）</h2></div>
              {prodRows.length === 0 ? <Empty>まだ販売実績がありません。</Empty> : (
                <div class="table-wrap" style={{ maxHeight: 360 }}><table class="t">
                  <thead><tr><th>商品</th><th class="num">販売数</th><th class="num">売上</th><th class="num">粗利</th><th class="num">粗利率</th><th class="num">廃棄数</th></tr></thead>
                  <tbody>{prodRows.slice(0, 40).map((r) => (
                    <tr><td><div class="sym"><ProductIcon pi={r.i} size={22} /><span class="small">{PRODUCTS[r.i].name}</span><span class="tiny sub">{CAT_MAP[PRODUCTS[r.i].cat].name}</span></div></td>
                      <td class="num">{r.sold.toLocaleString()}</td><td class="num">{yen(Math.round(r.revenue))}</td><td class={cls('num', tone(r.profit))}>{yen(Math.round(r.profit))}</td>
                      <td class="num">{r.revenue ? pctPlain(r.profit / r.revenue) : '—'}</td><td class={cls('num', r.wasted > r.sold * 0.08 ? 'down' : 'sub')}>{r.wasted}</td></tr>
                  ))}</tbody>
                </table></div>
              )}
            </section>
            <section class="panel span-12">
              <div class="panel-head"><h2><StoreIcon />店舗別収益（直近7日）</h2></div>
              <div class="table-wrap"><table class="t">
                <thead><tr><th>店舗</th><th>タイプ・立地</th><th class="num">売上</th><th class="num">粗利</th><th class="num">人件費</th><th class="num">家賃</th><th class="num">廃棄</th><th class="num">営業利益</th><th class="num">税引前利益</th><th class="num">投資回収</th></tr></thead>
                <tbody>{c.stores.map((s) => {
                  const t7 = sumRecords(s.history.slice(-7));
                  const n = Math.max(1, Math.min(7, s.history.length));
                  const dn = netProfit(t7) / n;
                  return (
                    <tr><td>{s.name}</td><td class="small sub">{TYPE_MAP[s.type].name}・{AREA_MAP[s.area].name}</td>
                      <td class="num">{yen(Math.round(t7.rev))}</td><td class="num">{yen(Math.round(grossProfit(t7)))}</td><td class="num">{yen(Math.round(t7.wages))}</td><td class="num">{yen(Math.round(t7.rent))}</td><td class="num">{yen(Math.round(t7.waste))}</td>
                      <td class={cls('num', tone(opProfit(t7)))}>{signedYen(Math.round(opProfit(t7)))}</td><td class={cls('num', tone(netProfit(t7)))}>{signedYen(Math.round(netProfit(t7)))}</td>
                      <td class="num">{dn > 0 ? `${Math.round((s.invest + s.equipInvest) / dn)}日` : '—'}</td></tr>
                  );
                })}</tbody>
              </table></div>
            </section>
          </div>
        </div>
      )}
    </ConvShell>
  );
}
