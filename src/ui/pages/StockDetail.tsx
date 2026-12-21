import { StockThemePanel } from './themes';
import { StockGroupPanel } from './groups';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { DividendPanel } from '../components/DividendPanel';
import { yieldNow } from '../../engine/dividends';
import { play as playSfx } from '../../audio/sounds';
import { signal } from '@preact/signals';
import { OrderBook, TimeSales } from '../components/orderbook';
import { ArrowLeft, BarChart3, Building2, Clock, ListOrdered, Newspaper, ShoppingCart, Star, X } from 'lucide-preact';
import { MAX_OWNERSHIP, SECTOR_MAP, TAX_RATE, TRADE_UNIT, priceLimit } from '../../engine/data';
import { bidAsk, dayChange, dayTime, eps, fairValue, limitState, marketCap, per, spreadRate, tickTime } from '../../engine/market';
import type { Candle, Company, OrderType, Side } from '../../engine/types';
import { game, hrefOf, navigate, rev, settings, toast, toggleFavorite } from '../store';
import { StockChart, type ChartMarker } from '../components/charts';
import { Dots, Empty, FlashNum, useKept } from '../components/common';
import { CoLogo } from '../components/wx/CompanyLogo';
import { Flag } from '../components/wx/Flag';
import { COUNTRY_MAP, INDUSTRY_MAP, STAGE_NAME } from '../../engine/wx';
import { isHome } from '../../engine/market';
import { CompanyProfilePanel, FinancialsPanel } from './stockProfile';
import { NewsList } from './News';
import { ActionBanner } from './Corporate';
import { REASON_NAME } from '../../engine/corporate';
import { AdviceBox } from '../components/Advice';
import { cls, pct, pctPlain, px, qty as fq, short, signedYen, tone, yen } from '../format';
import { sfx } from '../sfx';
import { isSimple } from '../display';

/** 板の行をタップした価格を注文パネルに渡す */
const bookPick = signal<{ price: number; n: number } | null>(null);

const PERIODS: { k: string; label: string; n: number; intraday?: boolean }[] = [
  { k: 'tick', label: '直近', n: 0, intraday: true },
  { k: '1m', label: '1か月', n: 20 },
  { k: '3m', label: '3か月', n: 60 },
  { k: '6m', label: '6か月', n: 120 },
  { k: '1y', label: '1年', n: 240 },
  { k: 'all', label: '全期間', n: 0 },
];

function OrderPanel({ c }: { c: Company }) {
  rev.value;
  const g = game;
  const [side, setSide] = useState<Side>('buy');
  const [type, setType] = useState<'market' | 'limit' | 'stop'>('market');
  // シンプル表示：成行を基本に、指値・逆指値は「注文方法を変更」から（板から価格を選んだときは開く）
  const simple = isSimple();
  const [typeOpen, setTypeOpen] = useState(false);
  const [qtyStr, setQty] = useState('');
  const [priceStr, setPrice] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const qty = Math.floor(Number(qtyStr.replace(/,/g, '')));
  const price = Number(priceStr.replace(/,/g, ''));
  const avail = g.availableShares(c.id);
  const { bid, ask } = bidAsk(c, g.s.economy);
  const listed = c.status === 'listed';
  const lim = g.limits(c.id);
  const ls = limitState(c);
  useEffect(() => {
    const b = bookPick.value;
    if (!b) return;
    setType('limit'); setTypeOpen(true); setPrice(String(b.price)); setErr('');
    document.getElementById('order-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [bookPick.value?.n]);
  const stepQty = (d: number) => setQty(String(Math.max(0, (Number.isFinite(qty) ? qty : 0) + d)));

  const setPct = (p: number) => {
    sfx.play('click');
    if (side === 'sell') { const n = p === 1 ? Math.min(avail, lim.sellable + (avail % TRADE_UNIT)) : Math.floor((avail * p) / TRADE_UNIT) * TRADE_UNIT; setQty(String(Math.min(avail, n))); return; }
    const budget = g.s.cash * p;
    if (type === 'market') setQty(String(g.maxBuyQty(c.id, budget)));
    else setQty(String(g.maxReserveQty(c.id, type, price > 0 ? price : ask, budget)));
  };

  const q = qty > 0 ? g.quote(c.id, side, qty) : null;
  const reserve = side === 'buy' && type !== 'market' && qty > 0 && price > 0 ? g.reserveFor(c.id, type, qty, price) : 0;

  const submit = () => {
    if (busyRef.current) return;
    setErr('');
    if (!(qty > 0)) { setErr('数量を1株以上で入力してください'); sfx.play('error'); return; }
    busyRef.current = true; setBusy(true);
    const res = type === 'market' ? g.marketOrder(c.id, side, qty) : g.placeOrder(c.id, side, type, qty, price);
    if (!res.ok) { setErr(res.error ?? '注文できませんでした'); sfx.play('error'); }
    else {
      setQty('');
      if (type !== 'market') { playSfx('st.order'); toast(`${c.ticker}の${type === 'limit' ? '指値' : '逆指値'}${side === 'buy' ? '買い' : '売り'}注文を受け付けました`, 'neu', `${fq(qty)}株・${px(price)}円`); }
    }
    setTimeout(() => { busyRef.current = false; setBusy(false); }, 350);
  };

  const typeHelp = type === 'limit'
    ? side === 'buy' ? '株価が指定価格以下になったら買います。' : '株価が指定価格以上になったら売ります。'
    : type === 'stop' ? side === 'buy' ? '株価が指定価格以上に上がったら成行で買います。' : '株価が指定価格以下に下がったら成行で売ります（損切り）。'
      : '現在の気配値ですぐに約定します。';

  return (
    <section class="panel" id="order-panel">
      <div class="panel-head"><h2><ShoppingCart />注文</h2><span class="tiny sub num">売気配 {px(ask)}・買気配 {px(bid)}</span></div>
      <div class="panel-body stack" style={{ gap: 10 }}>
        <div class="seg buy-sell" role="group" aria-label="売買" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr' }}>
          <button class={cls('b', side === 'buy' && 'on')} onClick={() => { setSide('buy'); setErr(''); }} aria-pressed={side === 'buy'}>買う</button>
          <button class={cls('s', side === 'sell' && 'on')} onClick={() => { setSide('sell'); setErr(''); }} aria-pressed={side === 'sell'}>売る</button>
        </div>
        {simple && !typeOpen ? (
          <div class="sp-ordtype"><span class="small">注文方法：<b>{type === 'market' ? '成行' : type === 'limit' ? '指値' : '逆指値'}</b></span><button class="btn sm ghost" aria-expanded={false} onClick={() => setTypeOpen(true)}>注文方法を変更</button></div>
        ) : <div class="seg" role="group" aria-label="注文方法" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)' }}>
          {([['market', '成行'], ['limit', '指値'], ['stop', '逆指値']] as ['market' | 'limit' | 'stop', string][]).map(([t, l]) => (
            <button class={cls(type === t && 'on')} onClick={() => { setType(t); setErr(''); if (t !== 'market' && !priceStr) setPrice(String(Math.round(c.price))); }} aria-pressed={type === t} disabled={!listed && t !== 'market'}>{l}</button>
          ))}
        </div>}
        <p class="tiny sub">{typeHelp}</p>
        {type !== 'market' && (
          <div class="field">
            <label for="ord-price">{type === 'limit' ? '指値' : 'トリガー価格'}</label>
            <div class="input-group"><input id="ord-price" class="input num" inputMode="decimal" value={priceStr} onInput={(e) => setPrice((e.target as HTMLInputElement).value)} /><span class="suffix">円</span></div>
            <div class="row" style={{ gap: 4 }}>
              {[-5, -2, 2, 5].map((d) => <button class="btn sm ghost" style={{ flex: 1, padding: 0 }} onClick={() => setPrice(String(Math.round(c.price * (1 + d / 100) * 10) / 10))}>{d > 0 ? '+' : ''}{d}%</button>)}
            </div>
          </div>
        )}
        <div class="field">
          <label for="ord-qty">数量 <span class="mute">（{side === 'buy' ? `現金 ${yen(g.s.cash)}` : `売却可能 ${fq(avail)}株`}）</span></label>
          <div class="qty-row">
            <button class="btn sm ghost" type="button" aria-label="100株減らす" onClick={() => stepQty(-100)}>−100</button>
            <button class="btn sm ghost" type="button" aria-label="1株減らす" onClick={() => stepQty(-1)}>−1</button>
            <div class="input-group"><input id="ord-qty" class="input num" inputMode="numeric" value={qtyStr} onInput={(e) => setQty((e.target as HTMLInputElement).value.replace(/[^\d]/g, ''))} placeholder="1" /><span class="suffix">株</span></div>
            <button class="btn sm ghost" type="button" aria-label="1株増やす" onClick={() => stepQty(1)}>＋1</button>
            <button class="btn sm ghost" type="button" aria-label="100株増やす" onClick={() => stepQty(100)}>＋100</button>
          </div>
          <div class="tiny sub lim-line">
            1株から売買できます・{side === 'buy'
              ? <>本日あと <b>{fq(lim.buyable)}</b>株まで買付可（1日上限 {fq(lim.dayBuy)}株・保有上限 {fq(lim.own)}株＝発行済の{MAX_OWNERSHIP * 100}%）</>
              : <>本日あと <b>{fq(lim.sellable)}</b>株まで売却可</>}
          </div>
          <div class="pct-row">
            {[0.25, 0.5, 0.75, 1].map((p) => <button class="btn sm" onClick={() => setPct(p)} disabled={side === 'sell' && avail === 0}>{p * 100}%</button>)}
          </div>
        </div>
        <div class="order-preview" aria-live="polite">
          {type === 'market' ? (
            <>
              <div><span class="sub">約定見込み単価</span><span class="num">{q ? px(q.price) : '—'}</span></div>
              <div><span class="sub">スリッページ</span><span class="num">{q ? pctPlain(q.impact / 2, 2) : '—'}</span></div>
              <div><span class="sub">手数料</span><span class="num">{q ? yen(q.fee) : '—'}</span></div>
              <div class="total"><span>{side === 'buy' ? '支払総額' : '受取総額'}</span><span class="num">{q ? yen(q.total) : '—'}</span></div>
              <div><span class="sub">売買後の現金</span><span class={cls('num', q && side === 'buy' && g.s.cash - q.total < 0 && 'down')}>{q ? yen(Math.round(g.s.cash + (side === 'buy' ? -q.total : q.total))) : '—'}</span></div>
              {side === 'sell' && q && g.s.holdings[c.id] && g.taxState().on && (() => {
                const pl = q.total - (g.s.holdings[c.id].cost / g.s.holdings[c.id].shares) * qty;
                const t = g.taxState();
                const due = Math.floor(Math.max(0, t.gain + pl) * TAX_RATE) - t.withheld;
                return <div><span class="sub">{due >= 0 ? '源泉徴収される税金' : '還付される税金'}（見込み）</span><span class={cls('num', due > 0 ? 'down' : due < 0 ? 'up' : '')}>{yen(Math.abs(due))}</span></div>;
              })()}
              {side === 'sell' && q && g.s.holdings[c.id] && (
                <div><span class="sub">確定損益（見込み）</span><span class={cls('num', tone(q.total - (g.s.holdings[c.id].cost / g.s.holdings[c.id].shares) * qty))}>{signedYen(q.total - (g.s.holdings[c.id].cost / g.s.holdings[c.id].shares) * qty)}</span></div>
              )}
            </>
          ) : (
            <>
              <div><span class="sub">注文金額</span><span class="num">{qty > 0 && price > 0 ? yen(qty * price) : '—'}</span></div>
              {side === 'buy' && <div class="total"><span>拘束する現金</span><span class="num">{reserve ? yen(reserve) : '—'}</span></div>}
              {side === 'buy' && <div class="tiny sub" style={{ display: 'block' }}>約定時の差額は現金に戻ります。</div>}
              {side === 'sell' && <div class="tiny sub" style={{ display: 'block' }}>注文中の株は他の売却に使えません。</div>}
            </>
          )}
        </div>
        {(() => {
          // 送信の前に分かる不足は先に知らせる（最終的な判定は注文のときにエンジンがもう一度行う）
          const need = side === 'buy' ? (type === 'market' ? q?.total ?? 0 : reserve) : 0;
          if (side === 'buy' && qty > 0 && need > g.s.cash) {
            const maxQ = type === 'market' ? g.maxBuyQty(c.id, g.s.cash) : g.maxReserveQty(c.id, type, price > 0 ? price : ask, g.s.cash);
            return <div class="order-warn" role="status">現金が {yen(Math.ceil(need - g.s.cash))} 足りません。{maxQ > 0 && <button class="link" onClick={() => setQty(String(maxQ))}>買える最大の{fq(maxQ)}株にする</button>}</div>;
          }
          if (side === 'sell' && qty > avail) return <div class="order-warn" role="status">売却できるのは {fq(avail)}株までです。<button class="link" onClick={() => setQty(String(avail))}>{fq(avail)}株にする</button></div>;
          return null;
        })()}
        <div class="form-err" role="alert">{err}</div>
        <button class={cls('btn lg block', side === 'buy' ? 'buy' : 'sell')} onClick={submit} disabled={busy || c.status === 'delisted' || !(qty > 0) || (type !== 'market' && !(price > 0))}>
          {type === 'market' ? `${qty > 0 ? `${fq(qty)}株を` : ''}${side === 'buy' ? '成行で買う' : '成行で売る'}` : `${qty > 0 ? `${fq(qty)}株・` : ''}${type === 'limit' ? '指値' : '逆指値'}で${side === 'buy' ? '買い' : '売り'}注文を出す`}
        </button>
        <p class="tiny mute">手数料 {(g.feeFor(1e9) / 1e9 * 100).toFixed(2)}%（最低{yen(g.feeFor(0))}）・スプレッド {pctPlain(spreadRate(c, g.s.economy), 2)}。平均出来高 {short(g.avgVolume(c))}株/日に対して大きな注文ほど価格が不利になります。値幅制限 ±{px(priceLimit(c.prevClose))}円。</p>
      </div>
    </section>
  );
}

/** シンプル表示：銘柄の詳しい情報をタブにまとめる（選んだタブだけを描く） */
function SimpleStockMore({ tabs }: { tabs: { k: string; label: string; el: preact.ComponentChildren }[] }) {
  const [k, setK] = useKept<string | null>('sd:simple-tab', null);
  const cur = tabs.find((t) => t.k === k);
  return (
    <section class="span-12 sp-stock-more" aria-label="詳しい情報">
      <h2 class="hub-h">詳しい情報</h2>
      <div class="chips sp-tabs" role="tablist" aria-label="詳しい情報">
        {tabs.map((t) => <button role="tab" aria-selected={k === t.k} class={cls('chip', k === t.k && 'on')} onClick={() => setK(k === t.k ? null : t.k)}>{t.label}</button>)}
      </div>
      {cur ? <div class="grid g-12 sp-tab-body" role="tabpanel" aria-label={cur.label}>{cur.el}</div> : <p class="tiny sub">見たい項目を選ぶと開きます（企業情報・業績・配当・ニュース・板など）。</p>}
    </section>
  );
}

/** この銘柄の売却で確定した損益（取引記録の範囲） */
const realizedOf = (cid: string) => Math.round(game.s.trades.filter((t) => t.companyId === cid && t.realized !== undefined).reduce((a, t) => a + (t.realized ?? 0), 0));

function Position({ c }: { c: Company }) {
  rev.value;
  const h = game.s.holdings[c.id];
  const orders = game.s.orders.filter((o) => o.companyId === c.id);
  return (
    <section class="panel">
      <div class="panel-head"><h2><BarChart3 />保有状況</h2></div>
      {!h || h.shares === 0 ? <Empty>この銘柄は保有していません。</Empty> : (
        <div class="panel-body">
          <dl class="dl" style={{ margin: 0 }}>
            <div><dt>保有株数</dt><dd>{fq(h.shares)}株</dd></div>
            <div><dt>平均取得単価</dt><dd>{px(h.cost / h.shares)}</dd></div>
            <div><dt>評価額</dt><dd>{yen(h.shares * c.price)}</dd></div>
            <div><dt>含み損益</dt><dd class={tone(h.shares * c.price - h.cost)}>{signedYen(h.shares * c.price - h.cost)}（{pct(c.price / (h.cost / h.shares) - 1)}）</dd></div>
            <div><dt>本日の損益</dt><dd class={tone(c.price - c.prevClose)}>{signedYen(h.shares * (c.price - c.prevClose))}</dd></div>
            <div><dt>実現損益（この銘柄の売却分）</dt><dd class={tone(realizedOf(c.id))}>{signedYen(realizedOf(c.id))}</dd></div>
            <div><dt>税引後の手取り</dt><dd>{yen(Math.floor(h.shares * c.price - Math.max(0, h.shares * c.price - h.cost) * (game.taxState().on ? TAX_RATE : 0)))}</dd></div>
          </dl>
        </div>
      )}
      {orders.length > 0 && (
        <table class="t"><thead><tr><th>注文</th><th class="num">数量</th><th class="num">価格</th><th /></tr></thead><tbody>
          {orders.map((o) => (
            <tr>
              <td><span class={cls('tag', o.side === 'buy' ? 'pos' : 'neg')}>{o.type === 'limit' ? '指値' : '逆指値'}{o.side === 'buy' ? '買' : '売'}</span></td>
              <td class="num">{fq(o.qty)}</td><td class="num">{px(o.price)}</td>
              <td class="right"><button class="btn sm ghost" onClick={() => { game.cancelOrder(o.id); playSfx('st.cancel'); toast('注文を取り消しました'); }}><X />取消</button></td>
            </tr>
          ))}
        </tbody></table>
      )}
    </section>
  );
}

export function StockDetail({ id }: { id: string }) {
  rev.value;
  const c = game.company(id);
  // チャートの期間と形は、銘柄を移っても・戻っても同じにする
  const [period, setPeriod] = useKept<string>('sd:period', '3m');
  const [mode, setMode] = useKept<'candle' | 'line'>(isSimple() ? 'sd:mode:simple' : 'sd:mode', isSimple() ? 'line' : 'candle');
  // シンプル表示は基本のチャート（線・指標なし）から。移動平均・RSI・MACDなどは「チャートの設定」で
  const simple = isSimple();
  const [chartOpts, setChartOpts] = useState(false);
  const [ma, setMa] = useState(() => !isSimple());
  const [showRsi, setRsi] = useState(() => !isSimple());
  const [showMacd, setMacd] = useState(false);
  const [showTrades, setShowTrades] = useState(true);
  const [showNews, setShowNews] = useState(true);
  const [hover, setHover] = useState<Candle | null>(null);

  const p = PERIODS.find((x) => x.k === period)!;
  const intraday = !!p.intraday;
  const bars: Candle[] = !c ? [] : intraday
    ? c.ticks.map((t, i, arr) => { const o = i ? arr[i - 1].p : t.p; return { t: t.t, o, h: Math.max(o, t.p), l: Math.min(o, t.p), c: t.p, v: 0 }; })
    : c.candles;

  const markers = useMemo(() => {
    const m: ChartMarker[] = [];
    if (!c) return m;
    if (showTrades) {
      // 同じ足の同じ売買はまとめて「買300（2回）」のように表示する
      const agg = new Map<string, { time: number; side: 'buy' | 'sell'; qty: number; n: number }>();
      for (const t of game.s.trades) {
        if (t.companyId !== c.id || !(t.price > 0)) continue;
        const time = intraday ? tickTime(t.tick) : dayTime(t.day);
        const k = `${time}:${t.side}`;
        const a = agg.get(k) ?? { time, side: t.side, qty: 0, n: 0 };
        a.qty += t.qty; a.n++;
        agg.set(k, a);
      }
      for (const a of agg.values()) m.push({ time: a.time, kind: a.side, text: `${a.side === 'buy' ? '買' : '売'}${fq(a.qty)}${a.n > 1 ? `（${a.n}回）` : ''}` });
    }
    if (showNews) for (const n of game.s.news) if (n.companies.includes(c.id) || (n.importance >= 3 && n.kind === 'macro')) m.push({ time: intraday ? tickTime(n.tick) : dayTime(n.day), kind: 'news', text: n.title, tone: n.tone });
    // 同じ足に複数ある場合は最初の1件のみ（重なり防止）
    const seen = new Set<string>();
    return m.filter((x) => { const k = `${x.time}:${x.kind}`; if (seen.has(k)) return false; seen.add(k); return true; });
  }, [c?.id, game.s.trades.length, game.s.trades[0]?.id, game.s.news[0]?.id, showTrades, showNews, intraday]);

  if (!c) {
    const d = game.delistedInfo(id);
    return <Empty>{d ? <>{d.name}（{d.ticker}）は{REASON_NAME[d.reason]}により上場廃止になりました。<br />{d.note}。</> : '銘柄が見つかりません。上場廃止になった可能性があります。'}<br /><button class="btn sm" onClick={() => navigate('/market')}>株式市場へ戻る</button></Empty>;
  }

  const ch = dayChange(c);
  const sec = SECTOR_MAP[c.sector];
  const pe = per(c);
  const e = eps(c);
  const yearBars = c.candles.slice(-240);
  const hi52 = Math.max(...yearBars.map((b) => b.h)), lo52 = Math.min(...yearBars.map((b) => b.l));
  const fav = settings.value.favorites.includes(c.id);
  const fair = fairValue(c, game.s.economy);
  const shown = hover ?? bars[bars.length - 1];
  const news = game.s.news.filter((n) => n.companies.includes(c.id) || n.sectors.includes(c.sector)).slice(0, 8);
  const held = game.s.holdings[c.id]?.shares ? game.s.holdings[c.id] : null;
  const heldPl = held ? held.shares * c.price - held.cost : 0;
  const ba = bidAsk(c, game.s.economy);

  const bookPanel = (
        <section class="panel span-6">
          <div class="panel-head"><h2><ListOrdered />板情報</h2><span class="tiny sub">売気配 {px(ba.ask)}・買気配 {px(ba.bid)}</span></div>
          <div class="panel-body"><OrderBook c={c} bid={ba.bid} ask={ba.ask} tick={game.s.tick} orders={game.s.orders} onPick={(p) => (bookPick.value = { price: p, n: Date.now() })} /></div>
        </section>
  );
  const salesPanel = (
        <section class="panel span-6">
          <div class="panel-head"><h2><Clock />歩み値</h2><span class="tiny sub">当日 始{px(c.dayOpen)} 高{px(c.dayHigh)} 安{px(c.dayLow)}・出来高 {short(c.dayVolume)}株・売買代金 {short(c.dayVolume * c.price)}円</span></div>
          <div class="panel-body"><TimeSales c={c} /></div>
        </section>
  );
  const infoPanel = (
        <section class="panel span-6">
          <div class="panel-head"><h2><Building2 />企業情報</h2><span class="tiny sub">{sec.feature}</span></div>
          <div class="panel-body">
            <p class="small" style={{ marginBottom: 10 }}>{c.desc}</p>
            <dl class="dl" style={{ margin: 0 }}>
              <div><dt>時価総額</dt><dd>{short(marketCap(c))}円</dd></div>
              <div><dt>発行済株式数</dt><dd>{short(c.shares)}株</dd></div>
              <div><dt>売上高（年）</dt><dd>{short(c.revenue)}円</dd></div>
              <div><dt>営業利益（年）</dt><dd class={tone(c.margin)}>{short(c.revenue * c.margin)}円</dd></div>
              <div><dt>営業利益率</dt><dd>{pctPlain(c.margin)}</dd></div>
              <div><dt>売上成長率</dt><dd class={tone(c.growth)}>{pct(c.growth, 1)}</dd></div>
              <div><dt>EPS</dt><dd>{e.toFixed(1)}円</dd></div>
              <div><dt>PER</dt><dd>{pe ? `${pe.toFixed(1)}倍` : '赤字'}</dd></div>
              <div><dt>配当利回り</dt><dd>{yieldNow(c, game.fxOf(c)) > 0 ? pctPlain(yieldNow(c, game.fxOf(c)), 2) : 'なし'}</dd></div>
              <div><dt>ボラティリティ（年率）</dt><dd>{pctPlain(c.vol * Math.sqrt(240), 0)}</dd></div>
              <div><dt>財務健全性</dt><dd><Dots n={c.health} /></dd></div>
              <div><dt>投資リスク</dt><dd><Dots n={c.risk} risk /></dd></div>
              <div><dt>年初来高値</dt><dd>{px(hi52)}</dd></div>
              <div><dt>年初来安値</dt><dd>{px(lo52)}</dd></div>
              <div><dt>当日出来高</dt><dd>{short(c.dayVolume)}株</dd></div>
              <div><dt>理論株価との乖離</dt><dd class={tone(-(c.price / fair - 1))}>{pct(c.price / fair - 1, 1)}</dd></div>
            </dl>
            <div class="row small" style={{ marginTop: 10, gap: 6 }}>
              <Clock size={13} class="sub" />
              <span class="sub">次回決算まで {Math.max(0, c.earningsDay - game.day)}日{c.consensusEps !== undefined ? `・市場予想EPS ${c.consensusEps.toFixed(1)}円（四半期）` : ''}</span>
            </div>
          </div>
        </section>
  );
  const newsPanel = (
        <section class="panel span-6">
          <div class="panel-head"><h2><Newspaper />関連ニュース</h2></div>
          {news.length ? <NewsList items={news} /> : <Empty>この銘柄に関するニュースはまだありません。</Empty>}
        </section>
  );

  return (
    <div class="stack">
      <div class="quote-head">
        <CoLogo c={c} size={44} />
        <div>
          <div class="row"><h1>{c.name}</h1><button class={cls('icon-btn', fav && 'fav-on')} onClick={() => toggleFavorite(c.id)} aria-label={fav ? 'お気に入りから外す' : 'お気に入りに追加'} aria-pressed={fav}><Star fill={fav ? 'currentColor' : 'none'} /></button></div>
          <div class="row wrap small sub"><span class="mono">{c.ticker}</span>
            <a class="wx-cty" href={hrefOf(`/world/country/${c.cty ?? 'mizuho'}`)}><Flag spec={COUNTRY_MAP[c.cty ?? 'mizuho'].flag} size={16} />{COUNTRY_MAP[c.cty ?? 'mizuho'].short}</a>
            {c.ind ? <a href={hrefOf(`/world/industry/${c.ind}`)} class="link">{INDUSTRY_MAP[c.ind].name}<span class="tag" style={{ marginLeft: 4 }}>{STAGE_NAME[game.wx.industry(c.ind).stage]}</span></a> : <span>{sec.name}</span>}{c.action && <span class={cls('tag', c.action.kind === 'bankrupt' || c.action.kind === 'standards' ? 'neg' : 'gold')}>上場廃止予定</span>}{c.pf && <a class="tag gold" href={hrefOf(`/firm/${c.pf}`)}>あなたの会社（経営画面へ）</a>}</div>
        </div>
        <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
          <div class="px"><FlashNum value={c.price} text={px(c.price)} /></div>
          <div class={cls('chg', tone(ch))}>{ch >= 0 ? '+' : ''}{px(c.price - c.prevClose)}（{pct(ch)}）</div>
          {!isHome(c) && (() => { const d = COUNTRY_MAP[c.cty!]; const fx = game.wx.fx(c.cty); return <div class="small sub num" title="円建て株価は現地の株価と為替の両方で動きます">現地 {d.ccy.sym}{px(c.price / fx)}・1{d.ccy.name}＝{fx >= 10 ? fx.toFixed(2) : fx.toFixed(4)}円</div>; })()}
          {limitState(c) && <span class={cls('tag', limitState(c) === 'up' ? 'pos' : 'neg')}>{limitState(c) === 'up' ? 'ストップ高' : 'ストップ安'}</span>}
          {held && <div class={cls('small num', tone(heldPl))}>取得来 {pct(heldPl / held.cost, 2)}（{signedYen(Math.round(heldPl))}）</div>}
        </div>
      </div>
      <ActionBanner c={c} />
      {!isHome(c) && <div class="wx-note small"><Building2 size={14} /><span>海外銘柄です。株価は円換算で表示・売買し、円建ての値動きには<b>現地の株価</b>と<b>為替（{COUNTRY_MAP[c.cty!].ccy.name}／円）</b>の両方が含まれます。</span></div>}
      <div class="grid g-12">
        <section class="panel span-9">
          <div class="chart-toolbar">
            <div class="seg" role="group" aria-label="期間">
              {PERIODS.map((x) => <button class={cls(period === x.k && 'on')} onClick={() => setPeriod(x.k)} aria-pressed={period === x.k}>{x.label}</button>)}
            </div>
            {simple && <button class="btn sm ghost" aria-expanded={chartOpts} onClick={() => setChartOpts(!chartOpts)}>{chartOpts ? 'チャートの設定を閉じる' : 'チャートの設定（移動平均・RSI・MACDなど）'}</button>}
            {(!simple || chartOpts) && <>
            <div class="seg" role="group" aria-label="チャート種別">
              <button class={cls(mode === 'candle' && 'on')} onClick={() => setMode('candle')} aria-pressed={mode === 'candle'}>ローソク足</button>
              <button class={cls(mode === 'line' && 'on')} onClick={() => setMode('line')} aria-pressed={mode === 'line'}>ライン</button>
            </div>
            <div class="chips">
              <button class={cls('chip', ma && 'on')} onClick={() => setMa(!ma)} aria-pressed={ma}>移動平均</button>
              <button class={cls('chip', showRsi && 'on')} onClick={() => setRsi(!showRsi)} aria-pressed={showRsi}>RSI</button>
              <button class={cls('chip', showMacd && 'on')} onClick={() => setMacd(!showMacd)} aria-pressed={showMacd}>MACD</button>
              <button class={cls('chip', showTrades && 'on')} onClick={() => setShowTrades(!showTrades)} aria-pressed={showTrades}>売買位置</button>
              <button class={cls('chip', showNews && 'on')} onClick={() => setShowNews(!showNews)} aria-pressed={showNews}>ニュース</button>
            </div>
            </>}
          </div>
          <div class="chart-box">
            <div class="chart-legend">
              {shown && <>
                <span>始 <b>{px(shown.o)}</b></span><span>高 <b>{px(shown.h)}</b></span><span>安 <b>{px(shown.l)}</b></span><span>終 <b>{px(shown.c)}</b></span>
                {!intraday && <span>出来高 <b>{short(shown.v)}</b></span>}
                {ma && <><span style={{ color: '#e8c547' }}>MA5</span><span style={{ color: '#5b8def' }}>MA25</span><span style={{ color: '#a77bff' }}>MA75</span></>}
              </>}
            </div>
            <StockChart key={c.id} bars={bars} mode={mode} intraday={intraday} visible={p.n} ma={ma} showRsi={showRsi} showMacd={showMacd} markers={markers} costLine={showTrades && game.s.holdings[c.id]?.shares ? game.s.holdings[c.id].cost / game.s.holdings[c.id].shares : null} resetKey={`${c.id}:${period}`} onHover={setHover} />
          </div>
        </section>
        <div class="span-3 stack">
          <OrderPanel c={c} />
          <Position c={c} />
            <AdviceBox ctx={{ kind: 'stock', cid: c.id }} />
        </div>
        {simple ? <SimpleStockMore tabs={[
          { k: 'info', label: '企業情報', el: <>{infoPanel}<CompanyProfilePanel c={c} /></> },
          { k: 'fin', label: '業績・財務', el: <FinancialsPanel c={c} /> },
          { k: 'div', label: '配当', el: <DividendPanel c={c} /> },
          { k: 'news', label: 'ニュース', el: newsPanel },
          { k: 'book', label: '板・歩み値', el: <>{bookPanel}{salesPanel}</> },
          { k: 'theme', label: 'テーマ・グループ', el: <><StockThemePanel cid={c.id} /><StockGroupPanel cid={c.id} /></> },
        ]} /> : <>
        <StockThemePanel cid={c.id} />
        <StockGroupPanel cid={c.id} />
        {bookPanel}
        {salesPanel}
        {infoPanel}
        <DividendPanel c={c} />
        <CompanyProfilePanel c={c} />
        <FinancialsPanel c={c} />
        {newsPanel}
        </>}
      </div>
      <div class="mobile-cta">
        {(['b', 's'] as const).map((k) => (
          <button class={cls('btn lg', k === 'b' ? 'buy' : 'sell')} onClick={() => {
            const el = document.getElementById('order-panel');
            el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            (el?.querySelector(`.seg.buy-sell button.${k}`) as HTMLButtonElement | null)?.click();
          }}>{k === 'b' ? '買う' : '売る'}</button>
        ))}
      </div>
    </div>
  );
}
