import { useMemo, useState } from 'preact/hooks';
import { ArrowDown, ArrowUp, Search, Star } from 'lucide-preact';
import { SECTOR_MAP, SECTORS } from '../../engine/data';
import { dayChange, marketCap, marketIndex, per } from '../../engine/market';
import type { Company } from '../../engine/types';
import { game, navigate, rev, settings, toggleFavorite } from '../store';
import { Dots, Empty, FlashNum, Logo, Spark } from '../components/common';
import { cls, pct, px, short, tone, yen } from '../format';
import { ActionTag, CorporatePanel } from './Corporate';
import { BondsPanel, GoldPanel } from './Bonds';
import { goldAsk } from '../../engine/gold';
import { worldState } from '../../engine/world';

type Tab = 'all' | 'fav' | 'gainers' | 'losers' | 'volume' | 'held' | 'corp' | 'bonds';
type SortKey = 'ticker' | 'price' | 'change' | 'volume' | 'cap' | 'per' | 'div' | 'risk';

export function Market() {
  rev.value;
  const [q, setQ] = useState('');
  const [sector, setSector] = useState<string>('all');
  const [tab, setTab] = useState<Tab>(() => (location.hash.includes('ipo') ? 'corp' : 'all'));
  const [sort, setSort] = useState<{ k: SortKey; d: 1 | -1 }>({ k: 'cap', d: -1 });
  const favs = settings.value.favorites;
  const s = game.s;
  const idx = marketIndex(s);
  const idxPrev = s.indexHistory[s.indexHistory.length - 1]?.v ?? idx;
  const turnover = s.companies.reduce((a, c) => a + c.dayVolume * c.price, 0);
  const gold = game.gold;
  const w = worldState(s);

  const val = (c: Company, k: SortKey): number | string => {
    switch (k) {
      case 'ticker': return c.ticker;
      case 'price': return c.price;
      case 'change': return dayChange(c);
      case 'volume': return c.dayVolume * c.price;
      case 'cap': return marketCap(c);
      case 'per': return per(c) ?? 9999;
      case 'div': return c.divYield;
      case 'risk': return c.risk;
    }
  };

  let list = s.companies.filter((c) => c.status !== 'delisted');
  const ql = q.trim().toLowerCase();
  if (ql) list = list.filter((c) => c.ticker.toLowerCase().includes(ql) || c.name.toLowerCase().includes(ql) || SECTOR_MAP[c.sector].name.includes(q.trim()));
  if (sector !== 'all') list = list.filter((c) => c.sector === sector);
  if (tab === 'fav') list = list.filter((c) => favs.includes(c.id));
  if (tab === 'held') list = list.filter((c) => (s.holdings[c.id]?.shares ?? 0) > 0);
  let k = sort.k, d = sort.d;
  if (tab === 'gainers') { k = 'change'; d = -1; }
  if (tab === 'losers') { k = 'change'; d = 1; }
  if (tab === 'volume') { k = 'volume'; d = -1; }
  list = [...list].sort((a, b) => {
    const x = val(a, k), y = val(b, k);
    return (typeof x === 'string' ? x.localeCompare(y as string) : x - (y as number)) * d;
  });
  if (tab === 'gainers' || tab === 'losers' || tab === 'volume') list = list.slice(0, 15);

  const th = (label: string, key: SortKey, num = true) => (
    <th class={cls('sortable', num && 'num')} onClick={() => setSort({ k: key, d: sort.k === key ? (sort.d === 1 ? -1 : 1) : -1 })} aria-sort={sort.k === key ? (sort.d === 1 ? 'ascending' : 'descending') : 'none'}>
      {label}{sort.k === key && tab !== 'gainers' && tab !== 'losers' && tab !== 'volume' && (sort.d === 1 ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}
    </th>
  );

  const counts = useMemo(() => {
    const listed = s.companies.filter((c) => c.status === 'listed');
    return { up: listed.filter((c) => dayChange(c) > 0).length, down: listed.filter((c) => dayChange(c) < 0).length };
  }, [rev.value]);

  const corpCount = s.ipos.filter((i) => i.status === 'upcoming').length + s.companies.filter((c) => c.action).length;

  return (
    <div class="stack">
      <div class="page-head">
        <div><h1>株式市場</h1><p>{s.companies.filter((c) => c.status !== 'delisted').length}銘柄・値上がり<span class="up num"> {counts.up} </span>／値下がり<span class="down num"> {counts.down} </span></p></div>
        <div class="search" style={{ width: 'min(320px, 100%)' }}>
          <Search />
          <input class="input" type="search" placeholder="銘柄名・ティッカー・セクターで検索" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} aria-label="銘柄検索" />
        </div>
      </div>
      <div class="mkt-strip">
        <div class="mkt-card"><span class="tiny sub">MERIDIAN総合指数</span><b>{idx.toFixed(2)}</b><span class={cls('small num', tone(idx - idxPrev))}>{idx - idxPrev >= 0 ? '+' : ''}{(idx - idxPrev).toFixed(2)}（{pct(idx / idxPrev - 1)}）</span></div>
        <div class="mkt-card"><span class="tiny sub">売買代金（本日）</span><b>{short(turnover)}円</b><span class="small sub">値上がり{counts.up}・値下がり{counts.down}</span></div>
        <div class="mkt-card"><span class="tiny sub">ドル円</span><b>{w.fx.toFixed(2)}円</b><span class="small num sub">{w.fx >= w.fxPrevClose ? '円安' : '円高'} {pct(w.fx / w.fxPrevClose - 1)}</span></div>
        <button class="mkt-card" onClick={() => setTab('bonds')}><span class="tiny sub">10年国債利回り</span><b>{game.bondYield(10).toFixed(3)}%</b><span class="small sub">政策金利 {s.economy.rate.toFixed(2)}%・国債を買う</span></button>
        <button class="mkt-card" onClick={() => setTab('bonds')}><span class="tiny sub">金 店頭価格（1g）</span><b>{yen(goldAsk(gold))}</b><span class={cls('small num', tone(gold.price - gold.prevClose))}>{pct(gold.price / gold.prevClose - 1)}・金を買う</span></button>
      </div>
      <section class="panel">
        <div class="tabs" role="tablist">
          {([['all', '全銘柄'], ['fav', `お気に入り（${favs.length}）`], ['held', '保有銘柄'], ['gainers', '値上がりランキング'], ['losers', '値下がりランキング'], ['volume', '出来高ランキング'], ['corp', `IPO・上場廃止${corpCount ? `（${corpCount}）` : ''}`], ['bonds', '国債・金']] as [Tab, string][]).map(([t, l]) => (
            <button role="tab" aria-selected={tab === t} class={cls(tab === t && 'on', t === 'corp' && 'tab-corp')} onClick={() => setTab(t)}>{l}</button>
          ))}
        </div>
        {tab === 'bonds' ? <div class="grid g-12" style={{ padding: 12 }}><div class="span-7"><BondsPanel /></div><div class="span-5"><GoldPanel /></div></div> : tab === 'corp' ? <CorporatePanel /> : <>
        <div class="panel-body" style={{ borderBottom: '1px solid var(--line)' }}>
          <div class="chips">
            <button class={cls('chip', sector === 'all' && 'on')} onClick={() => setSector('all')}>すべてのセクター</button>
            {SECTORS.map((sec) => <button class={cls('chip', sector === sec.id && 'on')} onClick={() => setSector(sec.id)}>{sec.name}</button>)}
          </div>
        </div>
        {list.length === 0 ? (
          <Empty>{tab === 'fav' ? '銘柄の☆を押すとお気に入りに追加できます。' : tab === 'held' ? '保有している銘柄はありません。' : '条件に合う銘柄が見つかりません。検索語やセクターを変えてください。'}</Empty>
        ) : (
          <div class="table-wrap">
            <table class="t market-table">
              <thead><tr>
                <th style={{ width: 36 }}><span class="sr">お気に入り</span></th>
                {th('銘柄', 'ticker', false)}
                <th class="hide-sm">セクター</th>
                {th('株価', 'price')}
                {th('前日比', 'change')}
                <th class="hide-sm">当日</th>
                {th('売買代金', 'volume')}
                {th('時価総額', 'cap')}
                {th('PER', 'per')}
                {th('配当', 'div')}
                {th('リスク', 'risk')}
              </tr></thead>
              <tbody>
                {list.map((c) => {
                  const ch = dayChange(c);
                  const fav = favs.includes(c.id);
                  const pe = per(c);
                  const held = (s.holdings[c.id]?.shares ?? 0) > 0;
                  return (
                    <tr class="click" key={c.id} onClick={() => navigate(`/stock/${c.id}`)}>
                      <td><button class={cls('icon-btn', fav && 'fav-on')} aria-label={fav ? 'お気に入りから外す' : 'お気に入りに追加'} aria-pressed={fav} onClick={(e) => { e.stopPropagation(); toggleFavorite(c.id); }}><Star fill={fav ? 'currentColor' : 'none'} /></button></td>
                      <td><div class="sym"><Logo c={c} /><div style={{ minWidth: 0 }}><div class="tk">{c.ticker}{held && (() => { const h = s.holdings[c.id]; const r = (h.shares * c.price) / h.cost - 1; return <span class={cls('tag', r >= 0 ? 'pos' : 'neg')} style={{ marginLeft: 6 }} title="取得来の損益率">保有 {pct(r, 1)}</span>; })()}<ActionTag c={c} /></div><div class="nm ellipsis">{c.name}</div></div></div></td>
                      <td class="sub small hide-sm">{SECTOR_MAP[c.sector].name}</td>
                      <td class="num"><FlashNum value={c.price} text={px(c.price)} /></td>
                      <td class={cls('num', tone(ch))}>{pct(ch)}</td>
                      <td class="hide-sm"><Spark data={c.ticks.slice(-24).map((x) => x.p)} w={72} h={22} /></td>
                      <td class="num sub">{short(c.dayVolume * c.price)}</td>
                      <td class="num">{short(marketCap(c))}</td>
                      <td class="num">{pe ? pe.toFixed(1) : '—'}</td>
                      <td class="num">{c.divYield > 0 ? (c.divYield * 100).toFixed(2) + '%' : '—'}</td>
                      <td class="num"><Dots n={c.risk} risk /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        </>}
      </section>
    </div>
  );
}
