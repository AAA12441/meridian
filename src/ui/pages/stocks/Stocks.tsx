// v20：株式投資のメニュー（タイル12種）・全銘柄の検索・スクリーナー・ランキング・業種／国から探す・上場と廃止・標準銘柄の詳細
import { isSimple } from '../../display';
import { SimpleFold } from '../../components/SimpleFold';
import { useMemo, useState } from 'preact/hooks';
import {
  Search, SlidersHorizontal, Trophy, CandlestickChart, Briefcase, Star, Gem, Layers, Globe, Rocket, Boxes, Factory, ShoppingCart, ArrowLeft,
} from 'lucide-preact';
import { game, hrefOf, navigate, rev, settings, toggleFavorite, toast } from '../../store';
import { cls, pct, pctPlain, px, short, tone, dayLabel } from '../../format';
import { Empty, Spark, useKept } from '../../components/common';
import { BrandLogo, RowLogo } from '../../components/wx/CompanyLogo';
import { FRAMES, MOTIFS, MOTIF_MAP } from '../../../engine/logo/motifs';
import { logoFor } from '../../../engine/logo/classify';
import { TileGrid, type TileItem } from '../../components/Tiles';
import { allStockRows, rankRows, RANKINGS, screen, type ScreenCond, type StockRow } from '../../../engine/lco/view';
import { ARCH_NAME, lcoDef, SUB_MAP, SUBINDS, type Arch } from '../../../engine/lco/catalog';
import { lcoFin } from '../../../engine/lco/sim';
import { WORLD_MAP, flagEmoji } from '../../../engine/wx/world/registry';
import { marketIndex } from '../../../engine/market';
import { ETF_DEFS } from '../../../engine/lco/etf';
import type { Company } from '../../../engine/types';

const rowsNow = () => allStockRows(game.s, (c: Company) => game.fxOf(c));
const ctyName = (iso: string) => WORLD_MAP[iso]?.name ?? iso;
const goRow = (r: StockRow) => navigate(r.kind === 'd' ? `/stock/${r.id}` : `/lstock/${r.i}`);
const GROUPS = [...new Set(SUBINDS.map((s) => s.group))];

/** 株式投資のメニュー（タイル） */
export function StocksHub() {
  rev.value;
  const s = game.s;
  const rows = rowsNow();
  const favs = settings.value.favorites;
  const held = Object.values(s.holdings).filter((h) => h.shares > 0).length;
  const up = rows.filter((r) => r.chg > 0).length, down = rows.filter((r) => r.chg < 0).length;
  const idx = marketIndex(s), prev = s.indexHistory[s.indexHistory.length - 1]?.v ?? idx;
  const recentIpo = rows.filter((r) => r.listedDay !== undefined && game.day - r.listedDay < 60).length;
  const items: TileItem[] = [
    { id: 'search', icon: Search, label: '銘柄検索', value: `${rows.length}銘柄`, go: '/stocks/search' },
    { id: 'screen', icon: SlidersHorizontal, label: 'スクリーナー', value: 'PER・利回り・ROE', go: '/stocks/screen' },
    { id: 'rank', icon: Trophy, label: 'ランキング', value: '10種類', go: '/stocks/rank' },
    { id: 'market', icon: CandlestickChart, label: '株式市場', value: `指数 ${idx.toFixed(0)}（${pct(idx / prev - 1, 1)}）`, valueTone: tone(idx - prev) as TileItem['valueTone'], go: '/market' },
    { id: 'held', icon: Briefcase, label: '保有株', value: held ? `${held}銘柄` : 'なし', go: '/portfolio' },
    { id: 'fav', icon: Star, label: 'お気に入り', value: `${favs.length}銘柄`, go: '/stocks/fav' },
    { id: 'div', icon: Gem, label: '高配当株', value: '利回り・増配', go: '/dividend/stocks' },
    { id: 'ind', icon: Factory, label: '業種から探す', value: `${SUBINDS.length}業種`, go: '/stocks/inds' },
    { id: 'cty', icon: Globe, label: '国・地域から探す', value: `${new Set(rows.map((r) => r.iso)).size}か国・地域`, go: '/stocks/countries' },
    { id: 'ipo', icon: Rocket, label: '新規上場・上場廃止', value: recentIpo ? `直近の上場 ${recentIpo}` : '記録', go: '/stocks/ipo' },
    { id: 'sec', icon: Layers, label: 'セクター分析', value: '業種の騰落', go: '/sectors' },
    { id: 'etf', icon: Boxes, label: '国・業種別ETF', value: `${ETF_DEFS.length}本`, go: '/etf' },
  ];
  return (
    <div class="stack">
      <div class="page-head"><div><h1>株式投資</h1><p>{rows.length}銘柄・値上がり<span class="up num"> {up} </span>／値下がり<span class="down num"> {down} </span></p></div></div>
      <TileGrid label="株式投資のメニュー" items={items} />
      <p class="tiny sub">企業はすべて架空です（国・通貨は実在）。「標準銘柄」は1日1回まとめて値動きを計算し、売買するときに詳しい銘柄へ切り替えます。</p>
    </div>
  );
}

/** 銘柄の一覧（60件ずつ表示） */
function RowTable({ rows, metric, empty, keep }: { rows: StockRow[]; metric?: { label: string; f: (r: StockRow) => string }; empty?: preact.ComponentChildren; keep?: string }) {
  // 表示した件数は画面を離れても残す（詳細から戻ったとき、同じ行の位置に戻れるように）
  const [limitK, setLimitK] = useKept<number>(`rows:${keep ?? ''}`, 60);
  const [limitL, setLimitL] = useState(60);
  const [limit, setLimit] = keep ? [limitK, setLimitK] : [limitL, setLimitL];
  const favs = settings.value.favorites;
  const held = game.s.holdings;
  // シンプル表示：最初は銘柄名・株価・前日比・お気に入り・保有の印だけ。「詳細表示」で業種・時価総額・PER・配当も出す
  const [sd, setSd] = useKept<boolean>('rows:simple-detail', false);
  const simple = isSimple();
  if (!rows.length) return <Empty>{empty ?? '条件に合う銘柄が見つかりません。'}</Empty>;
  const show = rows.slice(0, limit);
  const mcls = metric ? '' : 'sd';
  return (
    <div class="table-wrap">
      {simple && <div class="sp-table-opt"><span class="tiny sub">{sd ? '業種・時価総額・PER・配当を表示中' : '銘柄名・株価・前日比を表示中'}</span><button class="btn sm ghost" aria-pressed={sd} onClick={() => setSd(!sd)}>{sd ? '簡単な表示に戻す' : '詳細表示'}</button></div>}
      <table class={cls('t market-table', simple && sd && 'show-sd')}>
        <thead><tr>
          <th style={{ width: 36 }}><span class="sr">お気に入り</span></th>
          <th>銘柄</th><th class="hide-sm sd">業種</th><th class="num">株価</th><th class="num">前日比</th>
          <th class={cls('num', mcls)}>{metric?.label ?? '時価総額'}</th><th class="num hide-sm sd">PER</th><th class="num hide-sm sd">配当</th>
        </tr></thead>
        <tbody>
          {show.map((r) => {
            const fav = favs.includes(r.id);
            const h = (held[r.id]?.shares ?? 0) > 0;
            return (
              <tr class="click" key={r.id} id={`row-${r.id}`} tabIndex={0} aria-label={`${r.name}（${r.ticker}）の詳細を開く`} onClick={() => goRow(r)} onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); goRow(r); } }}>
                <td><button class={cls('icon-btn', fav && 'fav-on')} aria-label={fav ? 'お気に入りから外す' : 'お気に入りに追加'} aria-pressed={fav} onClick={(e) => { e.stopPropagation(); toggleFavorite(r.id); }}><Star fill={fav ? 'currentColor' : 'none'} /></button></td>
                <td><div class="sym"><RowLogo r={r} /><div style={{ minWidth: 0 }}>
                  <div class="tk"><span aria-hidden="true">{flagEmoji(r.iso)}</span> {r.ticker}{h && <span class="tag pos" style={{ marginLeft: 6 }}>保有</span>}{r.distressed && <span class="tag neg" style={{ marginLeft: 6 }}>経営危機</span>}</div>
                  <div class="nm ellipsis">{r.name}</div>
                </div></div></td>
                <td class="sub small hide-sm sd">{r.subName}</td>
                <td class="num">{px(r.price)}</td>
                <td class={cls('num', tone(r.chg))}>{simple && <span aria-hidden="true">{r.chg > 0 ? '▲' : r.chg < 0 ? '▼' : ''}</span>}{pct(r.chg)}</td>
                <td class={cls('num', mcls)}>{metric ? metric.f(r) : `${short(r.cap)}円`}</td>
                <td class="num hide-sm sd">{r.per !== null ? r.per.toFixed(1) : '―'}</td>
                <td class="num hide-sm sd">{r.yld > 0 ? pctPlain(r.yld, 2) : '―'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {rows.length > show.length && (
        <div class="panel-body row between" style={{ borderTop: '1px solid var(--line)' }}>
          <span class="tiny sub">{show.length}／{rows.length}銘柄を表示</span>
          <button class="btn sm" onClick={() => setLimit(limit + 60)}>さらに表示</button>
        </div>
      )}
    </div>
  );
}

const Head = ({ title, sub }: { title: string; sub?: string }) => (
  <div class="page-head"><div><h1>{title}</h1>{sub && <p>{sub}</p>}</div></div>
);

const memo: { q: string; sort: string; scope: 'all' | 'held' | 'fav' } = { q: '', sort: 'cap', scope: 'all' };
/** 銘柄検索（全銘柄）。preset='fav' はお気に入り。全件・保有・お気に入りを切り替えられる（検索語・並び順・切り替えは画面を離れても残す） */
export function StockSearch({ preset }: { preset?: 'fav' } = {}) {
  rev.value;
  const [q, setQ0] = useState(memo.q);
  const [sort, setSort0] = useState(memo.sort);
  const [scope0, setScope0] = useState<'all' | 'held' | 'fav'>(preset === 'fav' ? 'fav' : memo.scope);
  const scope = preset === 'fav' ? 'fav' : scope0;
  const setQ = (v: string) => { memo.q = v; setQ0(v); };
  const setSort = (v: string) => { memo.sort = v; setSort0(v); };
  const setScope = (v: 'all' | 'held' | 'fav') => { memo.scope = v; setScope0(v); };
  const favs = settings.value.favorites;
  const held = game.s.holdings;
  const all = rowsNow();
  const rows = scope === 'fav' ? all.filter((r) => favs.includes(r.id)) : scope === 'held' ? all.filter((r) => (held[r.id]?.shares ?? 0) > 0) : all;
  const hits = useMemo(() => {
    const base = q.trim() ? screen(rows, { q }) : rows;
    return sort === 'name' ? [...base].sort((a, b) => a.ticker.localeCompare(b.ticker)) : rankRows(base, sort, base.length);
  }, [rows, q, sort]);
  const nHeld = all.filter((r) => (held[r.id]?.shares ?? 0) > 0).length;
  const sortName = sort === 'name' ? 'ティッカー順' : RANKINGS.find((r) => r.id === sort)?.label ?? '';
  const scopeName = scope === 'fav' ? 'お気に入り' : scope === 'held' ? '保有中' : '全銘柄';
  return (
    <div class="stack">
      <Head title={preset === 'fav' ? 'お気に入り' : '銘柄検索'} sub={scope === 'all' && !q.trim() ? `全${hits.length}銘柄・${sortName}（詳しい銘柄＋標準銘柄）` : `${scopeName}${q.trim() ? `から「${q.trim()}」で絞り込み` : ''} ${hits.length}件・${sortName}`} />
      {!preset && <div class="seg" role="group" aria-label="表示する銘柄">
        {([['all', `全件 ${all.length}`], ['held', `保有 ${nHeld}`], ['fav', `お気に入り ${favs.length}`]] as const).map(([k, l]) => <button class={cls(scope === k && 'on')} aria-pressed={scope === k} onClick={() => setScope(k)}>{l}</button>)}
      </div>}
      <div class="row wrap" style={{ gap: 8 }}>
        <div class="search" style={{ width: 'min(320px, 100%)' }}>
          <Search />
          <input class="input" type="search" placeholder="社名・ティッカー・業種で検索" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} aria-label="銘柄検索" />
        </div>
        <label class="small">並び順{' '}
          <select class="input sm" value={sort} onChange={(e) => setSort((e.target as HTMLSelectElement).value)} aria-label="並び順">
            <option value="name">ティッカー順</option>
            {RANKINGS.map((r) => <option value={r.id}>{r.label}</option>)}
          </select>
        </label>
      </div>
      <section class="panel"><RowTable rows={hits} keep={`search:${scope}:${q}:${sort}`} empty={
        q.trim() || scope !== 'all'
          ? <div class="stack" style={{ gap: 8, alignItems: 'center' }}><span>{q.trim() ? `「${q.trim()}」に一致する銘柄は${scopeName}にありません。` : scope === 'held' ? 'まだ株を持っていません。' : '銘柄の☆を押すとお気に入りに追加できます。'}</span>
              <span class="row" style={{ gap: 8 }}>{q.trim() && <button class="btn sm" onClick={() => setQ('')}>検索語を消す</button>}{scope !== 'all' && !preset && <button class="btn sm" onClick={() => setScope('all')}>全銘柄から探す</button>}</span></div>
          : undefined
      } /></section>
    </div>
  );
}

const fmtV = (k: string, v: number) => (k === 'cap' ? `${short(v)}円` : k === 'pct' ? pctPlain(v, 1) : k === 'x' ? `${v.toFixed(1)}倍` : k === 'score' ? `${v}/5` : px(v));

/** ランキング（10種） */
export function StockRank() {
  rev.value;
  const [id, setId] = useKept('stocks.rank', 'cap');
  const R = RANKINGS.find((x) => x.id === id)!;
  const rows = rankRows(rowsNow(), id, 100);
  return (
    <div class="stack">
      <Head title="ランキング" sub="上位100銘柄。財務の健全度・ROEは公表値からの推定です" />
      <div class="chips">{RANKINGS.map((r) => <button class={cls('chip', id === r.id && 'on')} onClick={() => setId(r.id)} aria-pressed={id === r.id}>{r.label}</button>)}</div>
      <section class="panel"><RowTable rows={rows} metric={{ label: R.label, f: (r) => (id === 'up' || id === 'down' ? pct(R.val(r)!) : fmtV(R.fmt, R.val(r)!)) }} /></section>
    </div>
  );
}

const num = (v: string) => (v.trim() === '' || !Number.isFinite(+v) ? undefined : +v);
const scMemo: Record<string, string> = { iso: '', group: '', arch: '', capMin: '', capMax: '', perMax: '', pbrMax: '', roeMin: '', yldMin: '', gMin: '', profit: 'all', health: '' };
/** スクリーナー（条件で絞り込む） */
export function StockScreener() {
  rev.value;
  const [f, setF0] = useState({ ...scMemo });
  const set = (k: string, v: string) => { scMemo[k] = v; setF0({ ...scMemo }); };
  const rows = rowsNow();
  const isos = useMemo(() => [...new Set(rows.map((r) => r.iso))].sort((a, b) => ctyName(a).localeCompare(ctyName(b), 'ja')), [rows.length]);
  const cond: ScreenCond = {
    iso: f.iso || undefined, group: f.group || undefined, arch: f.arch || undefined,
    capMin: num(f.capMin) !== undefined ? num(f.capMin)! * 1e8 : undefined, capMax: num(f.capMax) !== undefined ? num(f.capMax)! * 1e8 : undefined,
    perMax: num(f.perMax), pbrMax: num(f.pbrMax), roeMin: num(f.roeMin) !== undefined ? num(f.roeMin)! / 100 : undefined,
    yldMin: num(f.yldMin) !== undefined ? num(f.yldMin)! / 100 : undefined, gMin: num(f.gMin) !== undefined ? num(f.gMin)! / 100 : undefined,
    healthMin: num(f.health), profit: f.profit as ScreenCond['profit'],
  };
  const hits = rankRows(screen(rows, cond), 'cap', 100000);
  const inp = (k: string, label: string, unit: string) => (
    <label class="sc-f"><span class="tiny sub">{label}</span><span class="row" style={{ gap: 4 }}><input class="input sm num" inputMode="decimal" value={f[k]} onInput={(e) => set(k, (e.target as HTMLInputElement).value)} aria-label={label} /><span class="tiny sub">{unit}</span></span></label>
  );
  return (
    <div class="stack">
      <Head title="スクリーナー" sub={`${hits.length}／${rows.length}銘柄が条件に合います`} />
      <section class="panel"><div class="panel-body sc-grid">
        <label class="sc-f"><span class="tiny sub">国・地域</span><select class="input sm" value={f.iso} onChange={(e) => set('iso', (e.target as HTMLSelectElement).value)}><option value="">すべて</option>{isos.map((i) => <option value={i}>{flagEmoji(i)} {ctyName(i)}</option>)}</select></label>
        <label class="sc-f"><span class="tiny sub">業種の分類</span><select class="input sm" value={f.group} onChange={(e) => set('group', (e.target as HTMLSelectElement).value)}><option value="">すべて</option>{GROUPS.map((g) => <option value={g}>{g}</option>)}</select></label>
        <label class="sc-f"><span class="tiny sub">銘柄の性格</span><select class="input sm" value={f.arch} onChange={(e) => set('arch', (e.target as HTMLSelectElement).value)}><option value="">すべて</option>{(Object.keys(ARCH_NAME) as Arch[]).map((a) => <option value={a}>{ARCH_NAME[a]}</option>)}</select></label>
        <label class="sc-f"><span class="tiny sub">利益</span><select class="input sm" value={f.profit} onChange={(e) => set('profit', (e.target as HTMLSelectElement).value)}><option value="all">すべて</option><option value="profit">黒字だけ</option><option value="loss">赤字だけ</option></select></label>
        {inp('capMin', '時価総額 下限', '億円')}{inp('capMax', '時価総額 上限', '億円')}
        {inp('perMax', 'PER 上限', '倍')}{inp('pbrMax', 'PBR 上限', '倍')}
        {inp('roeMin', 'ROE 下限', '%')}{inp('yldMin', '配当利回り 下限', '%')}
        {inp('gMin', '売上成長率 下限', '%')}{inp('health', '財務の健全度 下限', '/5')}
        <button class="btn sm" onClick={() => { for (const k of Object.keys(scMemo)) scMemo[k] = k === 'profit' ? 'all' : ''; setF0({ ...scMemo }); }}>条件を消す</button>
      </div></section>
      <p class="tiny sub">性格の分類は「標準銘柄」だけに付いています（詳しい銘柄は性格の条件に入りません）。</p>
      <section class="panel"><RowTable rows={hits} /></section>
    </div>
  );
}

/** 業種から探す */
export function StockInds() {
  rev.value;
  const [sub, setSub] = useKept<string | null>('stocks.ind', null);
  const rows = rowsNow();
  if (sub) {
    const name = SUB_MAP[sub]?.name ?? sub;
    const list = rankRows(rows.filter((r) => r.subName === name), 'cap', 10000);
    return (
      <div class="stack">
        <button class="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => setSub(null)}><ArrowLeft />業種の一覧</button>
        <Head title={name} sub={`${list.length}銘柄・${SUB_MAP[sub]?.group ?? ''}`} />
        <section class="panel"><RowTable rows={list} /></section>
      </div>
    );
  }
  const cnt = new Map<string, number>();
  for (const r of rows) cnt.set(r.subName, (cnt.get(r.subName) ?? 0) + 1);
  return (
    <div class="stack">
      <Head title="業種から探す" sub={`${SUBINDS.length}業種（6分類）`} />
      {GROUPS.map((g) => (
        <section class="panel"><div class="panel-body">
          <h2 class="small" style={{ marginBottom: 8 }}>{g}</h2>
          <div class="chips">{SUBINDS.filter((s) => s.group === g).map((s) => <button class="chip" onClick={() => setSub(s.id)}>{s.name}<span class="mute num">{cnt.get(s.name) ?? 0}</span></button>)}</div>
        </div></section>
      ))}
    </div>
  );
}

/** 国・地域から探す */
export function StockCountries() {
  rev.value;
  const [iso, setIso] = useKept<string | null>('stocks.cty', null);
  const rows = rowsNow();
  if (iso) {
    const list = rankRows(rows.filter((r) => r.iso === iso), 'cap', 10000);
    return (
      <div class="stack">
        <button class="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => setIso(null)}><ArrowLeft />国・地域の一覧</button>
        <Head title={`${flagEmoji(iso)} ${ctyName(iso)}`} sub={`${list.length}銘柄・時価総額 合計 ${short(list.reduce((a, r) => a + r.cap, 0))}円`} />
        <section class="panel"><RowTable rows={list} /></section>
      </div>
    );
  }
  const m = new Map<string, { n: number; cap: number }>();
  for (const r of rows) { const x = m.get(r.iso) ?? { n: 0, cap: 0 }; x.n++; x.cap += r.cap; m.set(r.iso, x); }
  const list = [...m.entries()].sort((a, b) => b[1].cap - a[1].cap);
  return (
    <div class="stack">
      <Head title="国・地域から探す" sub={`${list.length}の国・地域（時価総額の大きい順）`} />
      <section class="panel"><div class="panel-body"><div class="chips">
        {list.map(([i, x]) => <button class="chip" onClick={() => setIso(i)}><span aria-hidden="true">{flagEmoji(i)}</span>{ctyName(i)}<span class="mute num">{x.n}</span></button>)}
      </div></div></section>
    </div>
  );
}

const WHY: Record<string, string> = { bankrupt: '経営破綻', tob: '株式公開買付け（TOB）', merger: '合併', mbo: '経営陣による買収（MBO）', low: '株価の低迷（上場の基準を下回った）' };
/** 新規上場・上場廃止 */
export function StockIpo() {
  rev.value;
  const rows = rowsNow();
  const ipo = rows.filter((r) => r.listedDay !== undefined).sort((a, b) => b.listedDay! - a.listedDay!).slice(0, 60);
  const B = game.s.lco;
  const gone = [
    ...(B?.log ?? []).map((l) => ({ d: l.d, name: lcoDef(l.i).name, tk: lcoDef(l.i).ticker, iso: lcoDef(l.i).iso, why: WHY[l.why] ?? l.why, p: l.p })),
    ...game.s.delistedLog.map((l) => ({ d: l.day, name: l.name, tk: l.ticker, iso: '', why: WHY[l.reason] ?? l.reason, p: l.price })),
  ].sort((a, b) => b.d - a.d).slice(0, 60);
  return (
    <div class="stack">
      <Head title="新規上場・上場廃止" sub="上場から間もない銘柄と、最近の上場廃止" />
      <section class="panel"><div class="panel-head"><h2>新規上場</h2></div><RowTable rows={ipo} metric={{ label: '上場日', f: (r) => dayLabel(r.listedDay!) }} empty="まだ新規上場はありません。" /></section>
      <section class="panel"><div class="panel-head"><h2>上場廃止</h2></div>
        {gone.length ? <div class="table-wrap"><table class="t"><thead><tr><th>日付</th><th>銘柄</th><th>理由</th><th class="num">最終価格</th></tr></thead><tbody>
          {gone.map((x) => <tr><td class="small">{dayLabel(x.d)}</td><td>{x.iso && <span aria-hidden="true">{flagEmoji(x.iso)} </span>}{x.tk}<div class="tiny sub">{x.name}</div></td><td class="small">{x.why}</td><td class="num">{x.p > 0 ? px(x.p) : '0（無価値）'}</td></tr>)}
        </tbody></table></div> : <Empty>上場廃止はまだありません。</Empty>}
      </section>
    </div>
  );
}

/** 標準銘柄の詳細（売買するときに詳しい銘柄へ切り替える） */
export function LStockDetail({ i }: { i: number }) {
  rev.value;
  const s = game.s;
  const promoted = s.companies.find((c) => c.lidx === i);
  if (promoted) { queueMicrotask(() => navigate(`/stock/${promoted.id}`)); return null; }
  const x = s.lco?.c.find((y) => y.i === i);
  if (!x) {
    const gone = s.lco?.log.find((l) => l.i === i);
    return <div class="stack"><Head title="銘柄が見つかりません" /><Empty>{gone ? `この銘柄は${dayLabel(gone.d)}に上場廃止になりました（${WHY[gone.why] ?? gone.why}）。` : '上場していない銘柄です。'}</Empty></div>;
  }
  const d = lcoDef(i), sub = SUB_MAP[d.sub], f = lcoFin(x, d);
  const chg = x.pc > 0 ? x.p / x.pc - 1 : 0;
  const fav = settings.value.favorites.includes(d.id);
  const name = (j: number) => { const y = s.lco?.c.find((z) => z.i === j); const c = s.companies.find((z) => z.lidx === j); return y || c ? lcoDef(j) : null; };
  const rel = (ids: number[]) => ids.map(name).filter((v): v is ReturnType<typeof lcoDef> => !!v && v.idx !== i);
  const buy = () => {
    const c = game.promoteLco(i);
    if (!c) { toast('この銘柄は売買できません', 'neg'); return; }
    navigate(`/stock/${c.id}`);
  };
  const row = (k: string, v: string) => <div><dt>{k}</dt><dd class="num">{v}</dd></div>;
  return (
    <div class="stack">
      <div class="page-head">
        <div>
          <h1 class="row" style={{ gap: 10 }}><RowLogo r={{ ticker: d.ticker, name: d.name, i }} size={40} /><span><span aria-hidden="true">{flagEmoji(d.iso)} </span>{d.name}</span></h1>
          <p>{d.ticker}・{ctyName(d.iso)}・{d.market}・{sub.name}・{ARCH_NAME[d.arch]}{x.st === 1 && <span class="tag neg" style={{ marginLeft: 6 }}>経営危機</span>}</p>
        </div>
        <div class="row" style={{ gap: 8 }}>
          <button class={cls('btn sm', fav && 'gold')} onClick={() => toggleFavorite(d.id)} aria-pressed={fav}><Star fill={fav ? 'currentColor' : 'none'} />{fav ? 'お気に入り' : 'お気に入りに追加'}</button>
          <button class="btn sm primary" onClick={buy}><ShoppingCart />売買する</button>
        </div>
      </div>
      <section class="panel"><div class="panel-body">
        <div class="row between wrap" style={{ gap: 12 }}>
          <div><span class="tiny sub">株価（円）</span><div style={{ fontSize: 26, fontWeight: 700 }} class="num">{px(x.p)}</div><span class={cls('num small', tone(chg))}>{pct(chg)}（前日比）</span></div>
          <div><span class="tiny sub">約1年の推移（月ごと）</span><Spark data={[...x.h, x.p]} w={180} h={48} /></div>
        </div>
        <p class="small" style={{ marginTop: 10 }}>{d.biz}を手がける{sub.name}の企業。{x.sur !== undefined && `前回の決算は市場予想を${x.sur >= 0 ? '上回り' : '下回り'}ました（差 ${pct(x.sur, 1)}）。`}</p>
        <p class="tiny sub">標準銘柄は1日1回まとめて値動きを計算します。「売買する」を押すと詳しい銘柄に切り替わり、時間ごとの値動き・注文・配当の受け取りが使えます（切り替えは元に戻りません）。</p>
      </div></section>
      <SimpleFold id="lstock-more" title="財務・指標・競合・取引先" sub="PER・PBR・ROE・売上・利益など">
      <section class="panel"><div class="panel-head"><h2>財務・指標</h2><span class="tiny sub">円換算・年間。健全度・格付けは推定</span></div><div class="panel-body">
        <dl class="dl" style={{ margin: 0 }}>
          {row('時価総額', `${short(f.cap)}円`)}{row('売上高', `${short(x.rev)}円`)}
          {row('営業利益', `${short(f.op)}円`)}{row('純利益', `${short(f.ni)}円`)}
          {row('営業利益率', pctPlain(x.m, 1))}{row('売上成長率', pctPlain(x.g, 1))}
          {row('総資産', `${short(f.assets)}円`)}{row('負債', `${short(x.debt)}円`)}
          {row('純資産', `${short(f.equity)}円`)}{row('負債資本倍率', `${f.de.toFixed(2)}倍`)}
          {row('EPS（1株利益）', px(f.eps))}{row('BPS（1株純資産）', px(f.bps))}
          {row('PER', f.per !== null ? `${f.per.toFixed(1)}倍` : '―')}{row('PBR', f.pbr !== null ? `${f.pbr.toFixed(2)}倍` : '―')}
          {row('ROE', f.roe !== null ? pctPlain(f.roe, 1) : '―')}{row('配当利回り', f.yld > 0 ? pctPlain(f.yld, 2) : 'なし')}
          {row('配当性向', f.payout !== null ? pctPlain(f.payout, 0) : '―')}{row('1株配当（年）', x.dps > 0 ? px(x.dps) : 'なし')}
          {row('財務の健全度（推定）', `${f.health}/5`)}{row('格付け（推定）', f.rating)}
          {row('変動の大きさ', `${'●'.repeat(f.risk)}${'○'.repeat(Math.max(0, 5 - f.risk))}`)}{row('市場シェア（推定）', `${d.share}%`)}
          {row('研究開発', `${d.rd}点`)}{row('海外売上比率', pctPlain(d.exp, 0))}
          {row('従業員', `${d.emp.toLocaleString('ja-JP')}人`)}{row('創業', d.founded < 0 ? `約${-d.founded}年前` : '―')}
          {row('発行済株式数', `${short(x.sh)}株`)}{row('上場市場', d.market)}
        </dl>
      </div></section>
      <section class="panel"><div class="panel-head"><h2>競合・取引先</h2></div><div class="panel-body">
        <div class="small sub">競合</div>
        <div class="chips">{rel(d.rivals).map((r) => <a class="chip" href={hrefOf(`/lstock/${r.idx}`)}>{flagEmoji(r.iso)} {r.name}</a>)}{!rel(d.rivals).length && <span class="tiny sub">なし</span>}</div>
        <div class="small sub" style={{ marginTop: 8 }}>取引先</div>
        <div class="chips">{rel(d.clients).map((r) => <a class="chip" href={hrefOf(`/lstock/${r.idx}`)}>{flagEmoji(r.iso)} {r.name}</a>)}{!rel(d.clients).length && <span class="tiny sub">なし</span>}</div>
        <p class="tiny sub" style={{ marginTop: 8 }}>取引先の決算が大きく外れると、この会社の株価にも少し響きます。</p>
      </div></section>
      </SimpleFold>
    </div>
  );
}

/** v20.1：企業ロゴの素材（図柄・枠・塗り方）と、自動判別の結果 */
export function LogoGallery() {
  rev.value;
  const [q, setQ] = useState('');
  const rows = rowsNow();
  const use = new Map<string, number>();
  for (const r of rows) { const sp = logoFor({ key: r.ticker, name: r.name, ind: r.ind, sector: r.sector, sub: r.i !== undefined ? lcoDef(r.i).sub : undefined }); use.set(sp.motif, (use.get(sp.motif) ?? 0) + 1); }
  const hits = q.trim() ? rankRows(screen(rows, { q }), 'cap', 60) : [];
  return (
    <div class="stack">
      <Head title="企業ロゴの素材" sub={`図柄${MOTIFS.length}種×枠${FRAMES.length}種×塗り方3種。会社の業種・社名から自動で選び、色と枠は会社ごとに決まります`} />
      <section class="panel"><div class="panel-body">
        <div class="logo-grid">{MOTIFS.map((m) => (
          <div class="logo-cell">
            <div class="row" style={{ gap: 4 }}>{(['solid', 'dark', 'light'] as const).map((st, k) => <BrandLogo spec={{ motif: m.id, frame: FRAMES[k].id, style: st, hue: m.hue, by: 'hash' }} size={34} />)}</div>
            <div class="small">{m.name}</div><div class="tiny sub num">{use.get(m.id) ?? 0}社</div>
          </div>
        ))}</div>
      </div></section>
      <section class="panel"><div class="panel-head"><h2>会社のロゴを確かめる</h2></div><div class="panel-body">
        <div class="search" style={{ width: 'min(320px, 100%)' }}><Search /><input class="input" type="search" placeholder="社名・ティッカー・業種" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} aria-label="会社を探す" /></div>
        {q.trim() && <ul class="logo-list">{hits.map((r) => { const sp = logoFor({ key: r.ticker, name: r.name, ind: r.ind, sector: r.sector, sub: r.i !== undefined ? lcoDef(r.i).sub : undefined }); return (
          <li><RowLogo r={r} size={34} /><div><b>{r.name}</b><div class="tiny sub">{r.ticker}・{r.subName}・図柄「{MOTIF_MAP[sp.motif].name}」（{BY_NAME[sp.by]}で判別）</div></div></li>
        ); })}</ul>}
      </div></section>
      <p class="tiny sub">ロゴはすべてゲーム独自の図形です。新しく上場・起業した会社にも、その時点で自動で付きます（保存はしません）。</p>
    </div>
  );
}
const BY_NAME: Record<string, string> = { name: '社名', sub: '細かい業種', firm: '起業の業種', ind: '産業', sector: 'セクター', hash: 'ティッカー' };
