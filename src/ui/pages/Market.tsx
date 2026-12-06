import { useMemo, useState } from 'preact/hooks';
import { yieldNow } from '../../engine/dividends';
import { ArrowDown, ArrowUp, Search, Star } from 'lucide-preact';
import { SECTOR_MAP, SECTORS } from '../../engine/data';
import { dayChange, isHome, marketCap, marketIndex, per } from '../../engine/market';
import { COUNTRY_DEFS, COUNTRY_MAP } from '../../engine/wx';
import type { CountryId } from '../../engine/wx/types';
import { CoLogo } from '../components/wx/CompanyLogo';
import { Flag } from '../components/wx/Flag';
import type { Company } from '../../engine/types';
import { game, hrefOf, navigate, rev, settings, toggleFavorite } from '../store';
import { Dots, Empty, FlashNum, Spark } from '../components/common';
import { cls, pct, px, short, tone, yen } from '../format';
import { ActionTag, CorporatePanel } from './Corporate';
import { BondsPanel, GoldPanel } from './Bonds';
import { goldAsk } from '../../engine/gold';

type Tab = 'all' | 'mega' | 'fav' | 'gainers' | 'losers' | 'volume' | 'held' | 'corp' | 'bonds';
/** 世界の巨大テック企業（GAFAM＋AI半導体に相当する架空の企業） */
export const MEGA_TECH: { ticker: string; role: string }[] = [
  { ticker: 'QNVA', role: '検索・動画・AI' },
  { ticker: 'AURD', role: 'スマホ・アプリストア' },
  { ticker: 'SCLS', role: 'SNS・メッセージ' },
  { ticker: 'SVCM', role: 'ネット通販・クラウド' },
  { ticker: 'OMSF', role: 'OS・業務ソフト・クラウド' },
  { ticker: 'NRFG', role: 'AI半導体' },
];

type SortKey = 'ticker' | 'price' | 'change' | 'volume' | 'cap' | 'per' | 'div' | 'risk';

const mm: { q: string; sector: string; region: 'all' | 'home' | 'foreign' | CountryId; limit: number; tab: Tab; sort: { k: SortKey; d: 1 | -1 } } = { q: '', sector: 'all', region: 'all', limit: 60, tab: 'all', sort: { k: 'cap', d: -1 } };

export function Market() {
  rev.value;
  // 銘柄の画面から戻ったときに、検索・絞り込み・並び順・表示件数を選び直さなくてよいよう覚えておく
  const [q, setQ0] = useState(mm.q);
  const [sector, setSector0] = useState<string>(mm.sector);
  const [region, setRegion0] = useState<'all' | 'home' | 'foreign' | CountryId>(mm.region);
  const [limit, setLimit0] = useState(mm.limit);
  const [tab, setTab0] = useState<Tab>(() => (location.hash.includes('ipo') ? 'corp' : mm.tab));
  const [sort, setSort0] = useState<{ k: SortKey; d: 1 | -1 }>(mm.sort);
  const setQ = (v: string) => { mm.q = v; setQ0(v); };
  const setSector = (v: string) => { mm.sector = v; setSector0(v); };
  const setRegion = (v: typeof region) => { mm.region = v; setRegion0(v); };
  const setLimit = (v: number) => { mm.limit = v; setLimit0(v); };
  const setTab = (v: Tab) => { mm.tab = v; setTab0(v); };
  const setSort = (v: { k: SortKey; d: 1 | -1 }) => { mm.sort = v; setSort0(v); };
  const favs = settings.value.favorites;
  const s = game.s;
  const idx = marketIndex(s);
  const idxPrev = s.indexHistory[s.indexHistory.length - 1]?.v ?? idx;
  const turnover = s.companies.reduce((a, c) => a + c.dayVolume * c.price, 0);
  const gold = game.gold;
  const A = game.wx.country('armelia');

  const val = (c: Company, k: SortKey): number | string => {
    switch (k) {
      case 'ticker': return c.ticker;
      case 'price': return c.price;
      case 'change': return dayChange(c);
      case 'volume': return c.dayVolume * c.price;
      case 'cap': return marketCap(c);
      case 'per': return per(c) ?? 9999;
      case 'div': return yieldNow(c, game.fxOf(c));
      case 'risk': return c.risk;
    }
  };

  let list = s.companies.filter((c) => c.status !== 'delisted');
  const ql = q.trim().toLowerCase();
  if (ql) list = list.filter((c) => c.ticker.toLowerCase().includes(ql) || c.name.toLowerCase().includes(ql) || SECTOR_MAP[c.sector].name.includes(q.trim()) || (!!c.cty && COUNTRY_MAP[c.cty].short.includes(q.trim())));
  if (sector !== 'all') list = list.filter((c) => c.sector === sector);
  if (region === 'home') list = list.filter((c) => isHome(c));
  else if (region === 'foreign') list = list.filter((c) => !isHome(c));
  else if (region !== 'all') list = list.filter((c) => c.cty === region);
  if (tab === 'mega') list = list.filter((c) => MEGA_TECH.some((m) => m.ticker === c.ticker));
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
  const total = list.length;
  list = list.slice(0, limit);
  // 銘柄のある国（チップ表示用）
  const ctyCount = useMemo(() => {
    const m = new Map<CountryId, number>();
    for (const c of s.companies) if (c.status !== 'delisted' && c.cty && c.cty !== 'mizuho') m.set(c.cty, (m.get(c.cty) ?? 0) + 1);
    return m;
  }, [s.companies.length]);
  const fxOf = (c: Company) => game.wx.fx(c.cty);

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
        <a class="mkt-card" href={hrefOf('/world/fx')}><span class="tiny sub">アルム円</span><b>{A.fx.toFixed(2)}円</b><span class="small num sub">{A.fx >= A.fxPrev ? '円安' : '円高'} {pct(A.fx / A.fxPrev - 1)}・為替市場</span></a>
        <button class="mkt-card" onClick={() => setTab('bonds')}><span class="tiny sub">10年国債利回り</span><b>{game.bondYield(10).toFixed(3)}%</b><span class="small sub">政策金利 {s.economy.rate.toFixed(2)}%・国債を買う</span></button>
        <button class="mkt-card" onClick={() => setTab('bonds')}><span class="tiny sub">金 店頭価格（1g）</span><b>{yen(goldAsk(gold))}</b><span class={cls('small num', tone(gold.price - gold.prevClose))}>{pct(gold.price / gold.prevClose - 1)}・金を買う</span></button>
      </div>
      <section class="panel">
        <div class="tabs" role="tablist">
          {([['all', '全銘柄'], ['mega', '巨大テック'], ['fav', `お気に入り（${favs.length}）`], ['held', '保有銘柄'], ['gainers', '値上がりランキング'], ['losers', '値下がりランキング'], ['volume', '出来高ランキング'], ['corp', `IPO・上場廃止${corpCount ? `（${corpCount}）` : ''}`], ['bonds', '国債・金']] as [Tab, string][]).map(([t, l]) => (
            <button role="tab" aria-selected={tab === t} class={cls(tab === t && 'on', t === 'corp' && 'tab-corp')} onClick={() => setTab(t)}>{l}</button>
          ))}
        </div>
        {tab === 'bonds' ? <div class="grid g-12" style={{ padding: 12 }}><div class="span-7"><BondsPanel /></div><div class="span-5"><GoldPanel /></div></div> : tab === 'corp' ? <CorporatePanel /> : <>
        {tab === 'mega' && <MegaTechStrip />}
        {tab !== 'mega' && <div class="panel-body" style={{ borderBottom: '1px solid var(--line)' }}>
          <div class="mkt-filters">
            <div class="row wrap" style={{ gap: 8 }}>
              <div class="seg" role="group" aria-label="市場">
                {([['all', 'すべて'], ['home', '国内'], ['foreign', '海外']] as const).map(([k, l]) => <button class={cls((region === k || (k === 'foreign' && region !== 'all' && region !== 'home')) && 'on')} onClick={() => { setRegion(k); setLimit(60); }} aria-pressed={region === k}>{l}</button>)}
              </div>
              {region !== 'all' && region !== 'home' && (
                <div class="chips cty-chips">
                  {COUNTRY_DEFS.filter((d) => ctyCount.has(d.id)).map((d) => (
                    <button class={cls('chip cty', region === d.id && 'on')} onClick={() => { setRegion(region === d.id ? 'foreign' : d.id); setLimit(60); }} aria-pressed={region === d.id}><Flag spec={d.flag} size={14} />{d.short}<span class="mute num">{ctyCount.get(d.id)}</span></button>
                  ))}
                </div>
              )}
            </div>
            <div class="chips">
              <button class={cls('chip', sector === 'all' && 'on')} onClick={() => { setSector('all'); setLimit(60); }}>すべてのセクター</button>
              {SECTORS.map((sec) => <button class={cls('chip', sector === sec.id && 'on')} onClick={() => { setSector(sec.id); setLimit(60); }}>{sec.name}</button>)}
            </div>
          </div>
        </div>}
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
                      <td><div class="sym"><CoLogo c={c} /><div style={{ minWidth: 0 }}><div class="tk">{!isHome(c) && <Flag spec={COUNTRY_MAP[c.cty!].flag} size={14} title={COUNTRY_MAP[c.cty!].short} />}{c.ticker}{held && (() => { const h = s.holdings[c.id]; const r = (h.shares * c.price) / h.cost - 1; return <span class={cls('tag', r >= 0 ? 'pos' : 'neg')} style={{ marginLeft: 6 }} title="取得来の損益率">保有 {pct(r, 1)}</span>; })()}<ActionTag c={c} /></div><div class="nm ellipsis">{c.name}</div></div></div></td>
                      <td class="sub small hide-sm">{SECTOR_MAP[c.sector].name}</td>
                      <td class="num"><FlashNum value={c.price} text={px(c.price)} />{!isHome(c) && <div class="tiny sub">{COUNTRY_MAP[c.cty!].ccy.sym}{px(c.price / fxOf(c))}</div>}</td>
                      <td class={cls('num', tone(ch))}>{pct(ch)}</td>
                      <td class="hide-sm"><Spark data={c.ticks.slice(-24).map((x) => x.p)} w={72} h={22} /></td>
                      <td class="num sub">{short(c.dayVolume * c.price)}</td>
                      <td class="num">{short(marketCap(c))}</td>
                      <td class="num">{pe ? pe.toFixed(1) : '—'}</td>
                      <td class="num">{yieldNow(c, game.fxOf(c)) > 0 ? (yieldNow(c, game.fxOf(c)) * 100).toFixed(2) + '%' : '—'}</td>
                      <td class="num"><Dots n={c.risk} risk /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {total > list.length && (
              <div class="panel-body row between" style={{ borderTop: '1px solid var(--line)' }}>
                <span class="tiny sub">{list.length}／{total}銘柄を表示</span>
                <button class="btn sm" onClick={() => setLimit(limit + 60)}>さらに表示</button>
              </div>
            )}
          </div>
        )}
        </>}
      </section>
    </div>
  );
}

/** 巨大テック6社のカード（世界の時価総額上位を占めるIT企業群） */
function MegaTechStrip() {
  rev.value;
  const cos = MEGA_TECH.map((m) => ({ m, c: game.s.companies.find((x) => x.ticker === m.ticker && x.status !== 'delisted') })).filter((x) => x.c) as { m: typeof MEGA_TECH[0]; c: Company }[];
  const total = cos.reduce((a, x) => a + marketCap(x.c), 0);
  return (
    <div class="panel-body" style={{ borderBottom: '1px solid var(--line)' }}>
      <p class="small sub" style={{ marginBottom: 10 }}>アルメリアを本拠とする世界の巨大テック企業。合計時価総額 <b class="num">{short(total)}円</b>。円換算の株価は為替でも動きます。</p>
      <div class="mega-grid">
        {cos.map(({ m, c }) => {
          const ch = dayChange(c);
          return (
            <a class="mega-card" href={hrefOf(`/stock/${c.id}`)}>
              <div class="row" style={{ gap: 8 }}><CoLogo c={c} size={30} /><div style={{ minWidth: 0 }}><b class="ellipsis" style={{ display: 'block' }}>{c.name}</b><span class="tiny sub">{c.ticker}・{m.role}</span></div></div>
              <div class="row between" style={{ marginTop: 6 }}><span class="num">{px(c.price)}円</span><span class={cls('num small', tone(ch))}>{pct(ch)}</span></div>
              <div class="tiny sub">時価総額 {short(marketCap(c))}円</div>
            </a>
          );
        })}
      </div>
    </div>
  );
}
