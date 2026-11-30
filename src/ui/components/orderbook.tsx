import { liquidity } from '../../engine/market';
import { tickSize } from '../../engine/data';
/** 板の表示上の株数の刻み（見やすさのため100株単位で表示） */
const TRADE_UNIT = 100;
import type { Company, PendingOrder } from '../../engine/types';
import { cls, px, qty as fq } from '../format';

/** 決定的な疑似乱数（同じティック・同じ価格なら同じ数量） */
function hash(a: number, b: number, c: number) {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const idNum = (id: string) => Number(id.replace(/\D/g, '')) || 1;

export interface BookRow { price: number; qty: number; mine: number }

/** 板情報（気配）を、出来高から推定した厚みで生成する */
export function makeBook(c: Company, bid: number, ask: number, tick: number, orders: PendingOrder[], levels = 8) {
  const ts = tickSize(c.price);
  const base = (liquidity(c) / c.price) * 0.006;
  const a0 = Math.ceil(ask / ts) * ts, b0 = Math.max(ts, Math.floor(bid / ts) * ts);
  const n = idNum(c.id);
  const mk = (p: number, i: number, side: number): BookRow => {
    const r = hash(n, tick * 31 + side, Math.round(p / ts));
    const q = Math.max(TRADE_UNIT, Math.round((base * (0.6 + i * 0.25) * (0.35 + r * 1.5)) / TRADE_UNIT) * TRADE_UNIT);
    const mine = orders.filter((o) => o.type === 'limit' && (side ? o.side === 'sell' : o.side === 'buy') && Math.abs((side ? Math.ceil(o.price / ts) : Math.floor(o.price / ts)) * ts - p) < ts / 2).reduce((x, o) => x + o.qty, 0);
    return { price: p, qty: q + mine, mine };
  };
  const asks = Array.from({ length: levels }, (_, i) => mk(a0 + i * ts, i, 1));
  const bids = Array.from({ length: levels }, (_, i) => mk(b0 - i * ts, i, 0)).filter((r) => r.price > 0);
  const over = Math.round((base * 40) / TRADE_UNIT) * TRADE_UNIT, under = Math.round((base * 38) / TRADE_UNIT) * TRADE_UNIT;
  return { asks, bids, over, under, ts };
}

export function OrderBook({ c, bid, ask, tick, orders, onPick }: { c: Company; bid: number; ask: number; tick: number; orders: PendingOrder[]; onPick?: (price: number) => void }) {
  const { asks, bids, over, under, ts } = makeBook(c, bid, ask, tick, orders.filter((o) => o.companyId === c.id));
  const max = Math.max(...asks.map((r) => r.qty), ...bids.map((r) => r.qty));
  const row = (r: BookRow, side: 'ask' | 'bid') => (
    <tr class={cls(side, r.mine > 0 && 'mine')} onClick={() => onPick?.(r.price)}>
      <td class="num q">{side === 'ask' ? <><i style={{ width: `${(r.qty / max) * 100}%` }} />{fq(r.qty)}</> : ''}</td>
      <td class="num p">{px(r.price)}{r.mine > 0 && <span class="tag gold">自分</span>}</td>
      <td class="num q">{side === 'bid' ? <><i style={{ width: `${(r.qty / max) * 100}%` }} />{fq(r.qty)}</> : ''}</td>
    </tr>
  );
  return (
    <table class="book">
      <thead><tr><th class="num">売数量</th><th class="num">気配値</th><th class="num">買数量</th></tr></thead>
      <tbody>
        <tr class="ou"><td class="num">{fq(over)}</td><td class="num sub">OVER</td><td /></tr>
        {[...asks].reverse().map((r) => row(r, 'ask'))}
        {bids.map((r) => row(r, 'bid'))}
        <tr class="ou"><td /><td class="num sub">UNDER</td><td class="num">{fq(under)}</td></tr>
      </tbody>
      <caption class="tiny sub">呼値 {ts}円・数量は株数。行をタップすると指値に入力します</caption>
    </table>
  );
}

export function TimeSales({ c }: { c: Company }) {
  const list = c.ticks.slice(-14).reverse();
  return (
    <table class="tape">
      <thead><tr><th>時刻</th><th class="num">約定値</th><th class="num">出来高</th></tr></thead>
      <tbody>{list.map((t, i) => {
        const prev = list[i + 1]?.p ?? t.p;
        const d = new Date(t.t * 1000);
        return <tr><td class="mono sub">{String(d.getUTCHours()).padStart(2, '0')}:{String(d.getUTCMinutes()).padStart(2, '0')}</td><td class={cls('num', t.p > prev ? 'up' : t.p < prev ? 'down' : '')}>{px(t.p)}</td><td class="num">{t.v ? fq(Math.round(t.v / TRADE_UNIT) * TRADE_UNIT) : '—'}</td></tr>;
      })}</tbody>
    </table>
  );
}
