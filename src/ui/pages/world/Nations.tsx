// 世界の国・地域（v18）：国のタイル一覧・国の詳細（11分類）・ランキング・国際貿易・経済圏・世界地図
// 表示する値は詳細22か国・追加の国のどちらも viewsCached()（同じティックの間は使い回し）から読む。
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Search, Star, ArrowRight, Info, X, Plus, Minus } from 'lucide-preact';
import { game, hrefOf, rev, settings, setSettings, navigate } from '../../store';
import { cls } from '../../format';
import { PhaseTag, sp, pp, toneOf, HBar } from '../../components/wx/util';
import { PHASE_NAME } from '../../../engine/wx/model';
import type { Phase } from '../../../engine/wx/types';
import { REGIONS, REGION_NAME, REGIME_NAME, QUALITY_NAME, DATA_YEAR, DATA_SOURCE, IND_TAG, RES_TAG, RATING_LABEL, flagEmoji, WORLD_MAP, type Region } from '../../../engine/wx/world/registry';
import { POL_NAME, EXTRA_COMM, ANN_KEYS, type CountryView } from '../../../engine/wx/world/lite';
import { ORGS, ORG_BASE_YEAR } from '../../../engine/wx/world/orgs';
import { allStockRows } from '../../../engine/lco/view';
import { setKept } from '../../components/common';
import { orgMembers, membershipOf } from '../../../engine/wx/world/run';
import { GOODS, type Good } from '../../../engine/wx/world/trade';
import { countryCond, ENTRY_MODES } from '../../../engine/firm/abroad';
import { INDEX_NAME } from '../../../engine/wx/model';
import { tagOf, TAG_INFO, relBetween, type GeoTag } from '../../../engine/wx/geopolitics/view';
import { disLabel, relLabel } from '../../../engine/wx/geopolitics/data';
import { GEO, GEO_OTHER, GEO_SMALL, GEO_W, GEO_H, GEO_LAT0 } from '../../../engine/wx/world/geo';
import { COUNTRY_MAP } from '../../../engine/wx/countries';
import { NAT_TREND_NAME } from '../../../engine/corp/types';

const views = (): CountryView[] => game.wx.viewsCached();
const byIso = (iso: string) => views().find((v) => v.iso === iso);
/** 十億ドル → 読みやすい表記 */
export function usdB(b: number): string {
  if (b >= 1000) return `${(b / 1000).toFixed(b >= 10000 ? 1 : 2)}兆ドル`;
  if (b >= 0.1) return `${Math.round(b * 10).toLocaleString('ja-JP')}億ドル`;
  return `${Math.round(b * 1000).toLocaleString('ja-JP')}百万ドル`;
}
const usdN = (n: number) => `${Math.round(n).toLocaleString('ja-JP')}ドル`;
const popM = (m: number) => (m >= 100 ? `${(m / 100).toFixed(2)}億人` : m >= 1 ? `${m.toFixed(1)}百万人` : `${Math.round(m * 1000).toLocaleString('ja-JP')}千人`);
const favs = () => settings.value.favCountries ?? [];
const toggleFav = (iso: string) => { const f = favs(); setSettings({ favCountries: f.includes(iso) ? f.filter((x) => x !== iso) : [...f, iso] }); };
export const Flg = ({ iso, size = 18 }: { iso: string; size?: number }) => <span class="flag-emoji" role="img" aria-label={`${WORLD_MAP[iso]?.name ?? iso}の国旗`} style={{ fontSize: size }}>{flagEmoji(iso)}</span>;
export const nationHref = (iso: string) => `/world/n/${iso}`;

// ===================== 国・地域の一覧（タイル） =====================
const listMemo: { region: Region | 'all' | 'fav'; q: string; sort: 'gdp' | 'g' | 'pop' | 'name' } = { region: 'all', q: '', sort: 'gdp' };
export function CountriesPage() {
  rev.value;
  const [region, setRegion] = useState(listMemo.region);
  const [q, setQ] = useState(listMemo.q);
  const [sort, setSort] = useState(listMemo.sort);
  listMemo.region = region; listMemo.q = q; listMemo.sort = sort;
  const all = views();
  const f = favs();
  const key = q.trim();
  let list = all.filter((v) => (region === 'all' || (region === 'fav' ? f.includes(v.iso) : v.def.region === region)) && (!key || (v.def.name + v.def.capital + v.iso + v.def.ccy.name).includes(key)));
  const cmp = sort === 'gdp' ? (a: CountryView, b: CountryView) => b.gdpUsd - a.gdpUsd : sort === 'g' ? (a: CountryView, b: CountryView) => b.growth - a.growth : sort === 'pop' ? (a: CountryView, b: CountryView) => b.pop - a.pop : (a: CountryView, b: CountryView) => a.def.name.localeCompare(b.def.name, 'ja');
  list = [...list].sort(cmp);
  const grouped = region === 'all' && !key;
  return (
    <div class="stack">
      <div class="page-head"><div><h1>国・地域</h1><p>{all.length}の国・地域。タイルを押すと経済の詳細を表示します</p></div></div>
      <label class="more-search"><Search /><input class="input" type="search" placeholder="国名・首都・通貨で探す" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} aria-label="国を探す" /></label>
      <div class="chips-row" role="group" aria-label="地域">
        {(['all', 'fav', ...REGIONS] as const).map((r) => <button class={cls('chip', region === r && 'on')} aria-pressed={region === r} onClick={() => setRegion(r)}>{r === 'all' ? 'すべて' : r === 'fav' ? <><Star />お気に入り</> : REGION_NAME[r]}</button>)}
      </div>
      <div class="seg" role="group" aria-label="並べ替え">
        {([['gdp', '経済規模'], ['g', '成長率'], ['pop', '人口'], ['name', '名前']] as const).map(([k, l]) => <button class={sort === k ? 'on' : ''} aria-pressed={sort === k} onClick={() => setSort(k)}>{l}</button>)}
      </div>
      {region === 'fav' && !list.length && <p class="small sub">お気に入りはまだありません。国の画面の ☆ で登録できます。</p>}
      {grouped ? REGIONS.map((r) => {
        const items = list.filter((v) => v.def.region === r);
        return items.length ? <section class="more-sec"><h2 class="more-h">{REGION_NAME[r]}<span class="tiny sub">　{items.length}</span></h2><NationTiles items={items} favs={f} /></section> : null;
      }) : <NationTiles items={list} favs={f} />}
      <p class="tiny sub">初期の数値は{DATA_YEAR}年の公開統計を参考にした概数で、ゲーム開始後は独自に変化します。出来事はすべて架空の未来です。</p>
    </div>
  );
}
function NationTiles({ items, favs: fv }: { items: CountryView[]; favs: string[] }) {
  return (
    <div class="tiles ntiles">
      {items.map((v) => (
        <a class="tile ntile" href={hrefOf(nationHref(v.iso))} onClick={(e) => { e.preventDefault(); navigate(nationHref(v.iso)); }}>
          <span class="nt-top"><Flg iso={v.iso} size={26} />{fv.includes(v.iso) && <Star class="nt-fav" aria-label="お気に入り" />}</span>
          <span class="tile-lbl">{v.def.name}</span>
          <span class="tile-val num">{usdB(v.gdpUsd)}</span>
          <span class="nt-row"><span class={cls('num small', toneOf(v.growth))}>{sp(v.growth)}</span><PhaseTag p={v.phase} small /></span>
        </a>
      ))}
    </div>
  );
}

// ===================== 国の詳細 =====================
const TABS = [['ov', '概要'], ['eco', '経済指標'], ['ind', '産業'], ['trade', '貿易'], ['res', '資源'], ['fx', '通貨・為替'], ['stk', '株式市場'], ['co', '企業'], ['pol', '政策'], ['news', 'ニュース'], ['abroad', '海外進出']] as const;
type Tab = typeof TABS[number][0];
const tabMemo: { tab: Tab } = { tab: 'ov' };
export function NationPage({ iso }: { iso: string }) {
  rev.value;
  const [tab, setTab] = useState<Tab>(tabMemo.tab);
  tabMemo.tab = tab;
  const v = byIso(iso);
  if (!v) return <p class="sub">国・地域が見つかりません。<a href={hrefOf('/world/countries')}>一覧へ</a></p>;
  const d = v.def;
  const fav = favs().includes(iso);
  return (
    <div class="stack">
      <div class="page-head nation-head">
        <div>
          <h1><Flg iso={iso} size={30} /> {d.name}</h1>
          <p class="row wrap" style={{ gap: 6 }}><span class="tag">{REGION_NAME[d.region]}</span>{d.kind === 'r' && <span class="tag">経済地域</span>}<PhaseTag p={v.phase} /><span class="tag">首都 {d.capital}</span>{v.detail ? <span class="tag">詳細シミュレーション</span> : <span class="tag">標準・簡易シミュレーション</span>}</p>
        </div>
        <button class={cls('btn sm', fav && 'gold')} aria-pressed={fav} onClick={() => toggleFav(iso)}><Star />{fav ? 'お気に入り' : 'お気に入りに追加'}</button>
      </div>
      {/* v41.1：同じ国の政治・選挙、世界情勢・軍事力、銘柄へ（どこから入っても同じ国に着く） */}
      <nav class="row wrap nation-links" aria-label="この国の関連情報" style={{ gap: 6 }}>
        {game.s.wx?.pol?.c?.[iso] && <a class="chip" href={hrefOf(`/politics/c/${iso}`)}>政治・選挙<ArrowRight /></a>}
        <a class="chip" href={hrefOf(`/world/geo/mil/${iso}`)}>軍事力・情勢<ArrowRight /></a>
        <button class="chip" onClick={() => { setKept('stocks.cty', iso); navigate('/stocks/countries'); }}>この国の銘柄<ArrowRight /></button>
      </nav>
      <nav class="wx-tabs" aria-label="国の情報">{TABS.map(([k, l]) => <button class={cls(tab === k && 'on')} aria-current={tab === k ? 'page' : undefined} onClick={() => setTab(k)}>{l}</button>)}</nav>
      {tab === 'ov' && <NOverview v={v} />}
      {tab === 'eco' && <NEconomy v={v} />}
      {tab === 'ind' && <NIndustry v={v} />}
      {tab === 'trade' && <NTrade v={v} />}
      {tab === 'res' && <NResources v={v} />}
      {tab === 'fx' && <NFx v={v} />}
      {tab === 'stk' && <NStock v={v} />}
      {tab === 'co' && <NCompanies v={v} />}
      {tab === 'pol' && <NPolicy v={v} />}
      {tab === 'news' && <NNews v={v} />}
      {tab === 'abroad' && <NAbroad v={v} />}
      <p class="tiny sub"><Info size={12} /> 初期値：{QUALITY_NAME[d.q]}（{DATA_YEAR}年・{DATA_SOURCE}）。「推定」と書いた値はゲーム独自の計算です。ゲーム内の出来事はすべて架空の未来です。</p>
    </div>
  );
}

export function KTile({ l, v, sub, tone }: { l: string; v: string; sub?: string; tone?: string }) {
  return <div class="ktile"><span class="tiny sub">{l}</span><b class={cls('num', tone)}>{v}</b>{sub && <span class="tiny sub">{sub}</span>}</div>;
}
function NOverview({ v }: { v: CountryView }) {
  const d = v.def;
  const mem = membershipOf(game.wx.w.lite, v.iso);
  return (
    <>
      <div class="ktiles">
        <KTile l="名目GDP" v={usdB(v.gdpUsd)} sub={`初期 ${usdB(d.gdpUsd)}`} />
        <KTile l="一人当たりGDP" v={usdN(v.gdpPc)} />
        <KTile l="経済成長率" v={sp(v.growth)} tone={toneOf(v.growth)} />
        <KTile l="インフレ率" v={pp(v.infl)} />
        <KTile l="失業率" v={pp(v.unemp)} />
        <KTile l="政策金利" v={pp(v.rate, 2)} />
        <KTile l="人口" v={popM(v.pop)} sub={`増加率 ${sp(v.popG, 2)}`} />
        <KTile l="景気" v={PHASE_NAME[v.phase as Phase]} />
      </div>
      <section class="panel"><div class="panel-head"><h2>主な産業</h2></div><div class="panel-body row wrap" style={{ gap: 6 }}>{d.inds.map((t) => <span class="tag">{IND_TAG[t] ?? t}</span>)}{d.res.map((t) => <span class="tag">{RES_TAG[t] ?? t}</span>)}</div></section>
      {mem.length > 0 && <section class="panel"><div class="panel-head"><h2>加盟している経済圏・国際組織</h2></div><div class="panel-body row wrap" style={{ gap: 6 }}>{mem.map((id) => <a class="tag" href={hrefOf('/world/orgs')}>{ORGS.find((o) => o.id === id)?.name}</a>)}</div></section>}
      {v.detail && <a class="btn block" href={hrefOf(`/world/country/${v.detail}`)}>詳しい経済指標・中央銀行・アナリスト予想を見る<ArrowRight /></a>}
    </>
  );
}
function NEconomy({ v }: { v: CountryView }) {
  const d = v.def;
  const rows: [string, string, boolean?][] = [
    ['人口', popM(v.pop)], ['人口増加率', sp(v.popG, 2)], ['労働人口（推定）', popM(d.labor * v.pop / Math.max(0.001, d.pop)), true],
    ['名目GDP', usdB(v.gdpUsd)], ['一人当たりGDP', usdN(v.gdpPc)], ['経済成長率', sp(v.growth)], ['インフレ率', pp(v.infl)], ['失業率', pp(v.unemp)], ['政策金利', pp(v.rate, 2)],
    ['政府債務（GDP比）', pp(v.debt, 0)], ['財政収支（GDP比）', sp(v.deficit)], ['輸出額（年率）', usdB(v.exp)], ['輸入額（年率）', usdB(v.imp)], ['貿易収支', `${v.tb >= 0 ? '+' : '−'}${usdB(Math.abs(v.tb))}`],
    ['平均賃金（年・推定）', usdN(v.wage), true], ['消費水準（一人当たり・推定）', usdN(d.consume * v.gdpPc / Math.max(1, d.gdpPc)), true],
    ['技術力（推定）', `${Math.round(v.tech)} / 100`, true], ['インフラ整備（推定）', `${Math.round(v.infra)} / 100`, true], ['政治的安定性（推定）', `${Math.round(v.stab)} / 100`, true],
    ['信用格付け', RATING_LABEL[Math.max(0, Math.min(9, Math.round(v.rating)))]], ['外国企業の参入難易度（推定）', `${v.entry} / 100`, true], ['法人税率', pp(d.tax, 1)],
    ['市場規模（GDP・米ドル）', usdB(v.gdpUsd)], ['対内直接投資（年率・推定）', usdB(v.fdi), true],
  ];
  return <section class="panel"><dl class="dl one nation-dl">{rows.map(([k, val, est]) => <div><dt>{k}{est && <span class="est">推定</span>}</dt><dd class="num">{val}</dd></div>)}</dl></section>;
}
function NIndustry({ v }: { v: CountryView }) {
  const d = v.def;
  return (
    <section class="panel"><div class="panel-head"><h2>産業の特徴</h2></div>
      <div class="panel-body stack" style={{ gap: 8 }}>
        <div class="row wrap" style={{ gap: 6 }}>{d.inds.map((t) => <span class="tag">{IND_TAG[t] ?? t}</span>)}</div>
        <p class="small sub">技術力 {Math.round(v.tech)}・インフラ {Math.round(v.infra)}。技術力は研究・外国企業の投資・インフラで年ごとに上がり、産業の構成も長い時間をかけて変わります。</p>
        {v.detail && <p class="small"><a href={hrefOf(`/world/country/${v.detail}`)}>産業別の世界シェアを見る</a></p>}
      </div>
    </section>
  );
}
function NTrade({ v }: { v: CountryView }) {
  const t = game.wx.tradeNow().country[v.iso];
  if (!t) return <p class="sub">貿易のデータがありません。</p>;
  const top = (m: Partial<Record<Good, number>>) => Object.entries(m).filter(([, x]) => (x ?? 0) > 0).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0)).slice(0, 8) as [Good, number][];
  const ex = top(t.xg), im = top(t.mg);
  const mx = Math.max(1, ...ex.map((e) => e[1]), ...im.map((e) => e[1]));
  const nm = (g: Good) => GOODS.find((x) => x.id === g)?.name ?? g;
  return (
    <div class="grid g-12">
      <section class="panel span-6"><div class="panel-head"><h2>主な輸出品</h2><span class="tiny sub">合計 {usdB(t.x)}</span></div><ul class="rank-list">{ex.map(([g, x]) => <li><span>{nm(g)}</span><HBar v={x} max={mx} /><b class="num">{usdB(x)}</b></li>)}</ul></section>
      <section class="panel span-6"><div class="panel-head"><h2>主な輸入品</h2><span class="tiny sub">合計 {usdB(t.m)}</span></div><ul class="rank-list">{im.map(([g, x]) => <li><span>{nm(g)}</span><HBar v={x} max={mx} color="var(--blue)" /><b class="num">{usdB(x)}</b></li>)}</ul></section>
      <p class="tiny sub span-12">品目ごとに世界の輸入の合計が輸出の合計と等しくなるよう計算しています（月1回）。</p>
    </div>
  );
}
function NResources({ v }: { v: CountryView }) {
  const d = v.def;
  if (!d.res.length) return <p class="sub">目立った天然資源はありません。輸入に頼る資源の価格の影響を受けます。</p>;
  const w = game.wx.w;
  const price = (r: string) => { const c = w.comms.find((x) => x.id === r); if (c) return `${(c.price / c.base * 100).toFixed(0)}`; const e = w.lite?.comm.find((x) => x.id === r); return e ? `${(e.p / e.base * 100).toFixed(0)}` : '—'; };
  return <section class="panel"><div class="panel-head"><h2>天然資源</h2><span class="tiny sub">価格は基準＝100</span></div><ul class="rank-list">{d.res.map((r) => <li><span>{RES_TAG[r] ?? r}</span><span /><b class="num">{price(r)}</b></li>)}</ul><p class="tiny sub panel-body">資源の価格が上がると、この国の輸出・景気・通貨にはプラスに働きます。鉱山の枯渇や新しい発見の出来事でも変化します。</p></section>;
}
function NFx({ v }: { v: CountryView }) {
  const d = v.def;
  const ch = (v.fxPerUsd / d.perUsd - 1) * 100;
  return (
    <section class="panel"><dl class="dl one nation-dl">
      <div><dt>通貨</dt><dd>{d.ccy.name}（{d.ccy.code}）</dd></div>
      <div><dt>為替制度</dt><dd>{REGIME_NAME[d.regime]}</dd></div>
      <div><dt>1米ドル</dt><dd class="num">{v.fxPerUsd >= 100 ? Math.round(v.fxPerUsd).toLocaleString('ja-JP') : v.fxPerUsd.toFixed(3)} {d.ccy.code}</dd></div>
      <div><dt>1{d.ccy.code}</dt><dd class="num">{v.fxYen >= 1 ? v.fxYen.toFixed(2) : v.fxYen.toPrecision(3)}円</dd></div>
      <div><dt>ゲーム開始からの変化（対米ドル）</dt><dd class={cls('num', toneOf(-ch))}>{ch >= 0 ? `${ch.toFixed(1)}%の通貨安` : `${(-ch).toFixed(1)}%の通貨高`}</dd></div>
    </dl><p class="tiny sub panel-body">為替は政策金利・物価・成長・貿易収支・外国からの投資・政治の安定・格付け・資源価格・出来事で動きます。固定相場の国は、切り下げの出来事のときだけ大きく動きます。海外の株・事業の円換算の価値も、この為替で変わります。</p></section>
  );
}
function NStock({ v }: { v: CountryView }) {
  const d = v.def;
  if (d.mkt === 0) return <p class="sub">この国には（ゲーム内で扱う）株式市場がありません。</p>;
  const tier = d.mkt === 3 ? '先進国市場' : d.mkt === 2 ? '新興国市場' : '外国人の参入が難しい・小規模な市場';
  return (
    <section class="panel"><dl class="dl one nation-dl">
      <div><dt>市場の区分</dt><dd>{tier}</dd></div>
      <div><dt>株価指数</dt><dd class="num">{v.detail ? INDEX_NAME[v.detail] + ' ' : ''}{Math.round(v.stk).toLocaleString('ja-JP')}</dd></div>
      <div><dt>最近1年の騰落率</dt><dd class={cls('num', toneOf(v.stkYtd))}>{sp(v.stkYtd)}</dd></div>
      <div><dt>株式市場の規模（推定）</dt><dd class="num">{usdB(v.mktCap)}</dd></div>
    </dl>{!v.detail && <p class="tiny sub panel-body">この国の個別の銘柄はゲームでは売買できません（指数のみ）。地域・新興国・全世界型のインデックスファンドを通じて、関連する企業に投資できます。</p>}</section>
  );
}
function NCompanies({ v }: { v: CountryView }) {
  const cos = v.detail ? game.s.companies.filter((c) => (c.cty ?? 'mizuho') === v.detail && c.status !== 'delisted').sort((a, b) => b.price * b.shares - a.price * a.shares).slice(0, 15) : [];
  const segs = game.firm.active().flatMap((f) => f.segs.filter((s) => s.cty && (s.cty === v.iso || s.cty === v.detail)).map((s) => ({ f, s })));
  // v28：この国の銘柄（標準銘柄を含む）へ直接移る
  const nStocks = allStockRows(game.s, (c) => game.fxOf(c)).filter((r) => r.iso === v.iso).length;
  return (
    <div class="stack">
      {segs.length > 0 && <section class="panel"><div class="panel-head"><h2>あなたの会社の事業</h2></div><ul class="rank-list">{segs.map(({ f, s }) => <li><a href={hrefOf(`/firm/${f.id}/biz`)}>{f.name}</a><span class="tiny sub">{s.units}拠点</span><b class="num">{Math.round(s.rev30 / 1e4).toLocaleString('ja-JP')}万円/月</b></li>)}</ul></section>}
      {nStocks > 0 && <button class="btn block" onClick={() => { setKept('stocks.cty', v.iso); navigate('/stocks/countries'); }}><Search />この国・地域の銘柄をすべて見る（{nStocks}銘柄）<ArrowRight /></button>}
      {cos.length ? <section class="panel"><div class="panel-head"><h2>上場企業（時価総額順）</h2></div><ul class="rank-list">{cos.map((c) => <li><a href={hrefOf(`/stock/${c.id}`)}>{c.name}</a><span class="tiny sub">{c.ticker}</span><span /></li>)}</ul></section> : <p class="sub small">ゲームで売買できるこの国の企業はありません。</p>}
    </div>
  );
}
function NPolicy({ v }: { v: CountryView }) {
  const L = game.wx.w.lite;
  const sanc = L?.sanc[v.iso];
  const detailPol = v.detail ? game.wx.country(v.detail).policies : [];
  return (
    <section class="panel"><dl class="dl one nation-dl">
      <div><dt>政策金利</dt><dd class="num">{pp(v.rate, 2)}</dd></div>
      <div><dt>為替制度</dt><dd>{REGIME_NAME[v.def.regime]}</dd></div>
      {sanc && <div><dt>経済制裁</dt><dd class="down">対象（ゲーム内の架空の出来事）</dd></div>}
    </dl>
      <div class="panel-body">
        <h3 class="small">実施中の政策</h3>
        {v.pol.length || detailPol.length ? <ul class="rank-list">{v.pol.filter((p) => p.until >= game.day).map((p) => <li><span>{POL_NAME[p.k]}</span><span class="tiny sub">あと{Math.max(0, Math.round((p.until - game.day) / 20))}か月</span><span /></li>)}{detailPol.filter((p) => p.end >= game.day).map((p) => <li><span>{p.kind}</span><span class="tiny sub">あと{Math.max(0, Math.round((p.end - game.day) / 20))}か月</span><span /></li>)}</ul> : <p class="small sub">特にありません。</p>}
        <p class="tiny sub">政府と中央銀行は景気・物価・債務・雇用に応じて自動で政策を選びます。景気刺激策は成長を押し上げる一方、物価と債務を増やすなど、短期と長期で効果が異なります。</p>
      </div>
    </section>
  );
}
function NNews({ v }: { v: CountryView }) {
  const L = game.wx.w.lite;
  const ev = (L?.ev ?? []).filter((e) => e.iso === v.iso).slice(-15).reverse();
  const news = game.s.news.filter((n) => n.isos?.includes(v.iso) || (v.detail && n.countries?.includes(v.detail))).slice(0, 15);
  return (
    <div class="stack">
      <p class="tiny sub">ゲーム内の架空の出来事です。現実のニュースではありません。</p>
      {ev.length > 0 && <section class="panel"><div class="panel-head"><h2>この国の出来事</h2></div><ul class="ev-list">{ev.map((e) => <li class={e.tone}><b>{e.title}</b><p class="small sub">{e.body}</p><span class="tiny sub">{Math.floor(e.d / 240) + 1}年目{e.until >= game.day ? '・影響が続いています' : ''}</span></li>)}</ul></section>}
      {news.length > 0 && <section class="panel"><div class="panel-head"><h2>ニュース</h2></div><ul class="ev-list">{news.map((n) => <li class={n.tone}><b>{n.title}</b></li>)}</ul></section>}
      {!ev.length && !news.length && <p class="sub">最近の出来事はありません。</p>}
    </div>
  );
}
function NAbroad({ v }: { v: CountryView }) {
  const jp = byIso('JP')!;
  const c = countryCond(v, jp, !!game.wx.w.lite?.sanc[v.iso]);
  const r = (x: number) => `${x.toFixed(2)}倍`;
  const rows: [string, string][] = [
    ['人件費（日本＝1）', r(c.wage)], ['土地・賃料（日本＝1）', r(c.rent)], ['法人税率', pp(c.tax, 1)], ['電力料金（日本＝1）', r(c.power)], ['物流費（日本＝1）', r(c.logistics)],
    ['消費者の購買力（日本＝1）', r(c.buying)], ['市場規模（日本＝1）', r(c.market)], ['経済成長率', sp(c.growth)], ['競合の強さ', `${c.competition} / 100`],
    ['為替リスク', `${c.fxRisk} / 100`], ['政治的リスク', `${c.politics} / 100`], ['外国企業への規制', `${c.regulation} / 100`], ['インフラ整備', `${c.infra} / 100`], ['現地の需要', `${c.demand} / 100`],
  ];
  return (
    <div class="stack">
      {c.blocked ? <p class="form-err">{c.blocked}</p> : <p class="small sub">会社の「事業・投資」の画面から、この国に進出できます（{ENTRY_MODES.filter((m) => !m.soon).map((m) => m.name).join('・')}）。人件費が安くても、物流・品質管理・規制・需要しだいで利益は変わります。</p>}
      <section class="panel"><div class="panel-head"><h2>進出の条件（推定）</h2></div><dl class="dl one nation-dl">{rows.map(([k, val]) => <div><dt>{k}</dt><dd class="num">{val}</dd></div>)}</dl></section>
      {game.firm.active().length > 0 && !c.blocked && <a class="btn gold block" href={hrefOf(`/firm/${game.firm.active()[0].id}/biz`)}>会社の事業の画面へ<ArrowRight /></a>}
    </div>
  );
}

// ===================== ランキング =====================
const METRICS: { k: typeof ANN_KEYS[number]; l: string; f: (v: CountryView) => number; fmt: (x: number) => string; asc?: boolean }[] = [
  { k: 'gdp', l: 'GDP', f: (v) => v.gdpUsd, fmt: usdB },
  { k: 'pc', l: '一人当たりGDP', f: (v) => v.gdpPc, fmt: usdN },
  { k: 'g', l: '経済成長率', f: (v) => v.growth, fmt: (x) => sp(x) },
  { k: 'pop', l: '人口', f: (v) => v.pop, fmt: popM },
  { k: 'exp', l: '輸出額', f: (v) => v.exp, fmt: usdB },
  { k: 'tech', l: '技術力（推定）', f: (v) => v.tech, fmt: (x) => x.toFixed(0) },
  { k: 'mkt', l: '株式市場の規模（推定）', f: (v) => v.mktCap, fmt: usdB },
  { k: 'wage', l: '平均賃金（推定）', f: (v) => v.wage, fmt: usdN },
  { k: 'infl', l: 'インフレ率', f: (v) => v.infl, fmt: (x) => pp(x) },
  { k: 'fdi', l: '外国からの投資額（推定）', f: (v) => v.fdi, fmt: usdB },
  { k: 'debt', l: '政府債務（GDP比）', f: (v) => v.debt, fmt: (x) => pp(x, 0) },
];
const rankMemo: { m: string; p: number; ind: string } = { m: 'gdp', p: 0, ind: '' };
export function RankingPage() {
  rev.value;
  const [m, setM] = useState(rankMemo.m);
  const [p, setP] = useState(rankMemo.p);
  const [ind, setInd] = useState(rankMemo.ind);
  rankMemo.m = m; rankMemo.p = p; rankMemo.ind = ind;
  const all = views();
  const ann = game.wx.w.lite?.ann ?? [];
  const nowYear = ann.length ? ann[ann.length - 1].y : 0;
  const past = p > 0 ? [...ann].reverse().find((a) => a.y <= nowYear - p) : undefined;
  if (m === 'ind') {
    const tags = Object.keys(IND_TAG);
    const sel = ind || 'semi';
    const list = all.filter((v) => v.def.inds.includes(sel)).sort((a, b) => b.gdpUsd * (1 + b.tech / 100) - a.gdpUsd * (1 + a.tech / 100));
    return (
      <div class="stack">
        <RankHead m={m} setM={setM} p={p} setP={setP} />
        <div class="chips-row">{tags.map((t) => <button class={cls('chip', sel === t && 'on')} onClick={() => setInd(t)}>{IND_TAG[t]}</button>)}</div>
        <ol class="rank-ol">{list.slice(0, 40).map((v, i) => <li><span class="rk">{i + 1}</span><a href={hrefOf(nationHref(v.iso))}><Flg iso={v.iso} />{v.def.name}</a><b class="num">{usdB(v.gdpUsd)}</b></li>)}</ol>
        <p class="tiny sub">その産業を主要産業に持つ国を、経済規模と技術力で並べています（推定）。</p>
      </div>
    );
  }
  const M = METRICS.find((x) => x.k === m)!;
  const idx = ANN_KEYS.indexOf(M.k);
  const sorted = [...all].sort((a, b) => M.f(b) - M.f(a));
  const pastRank: Record<string, number> = {};
  if (past) Object.entries(past.v).sort((a, b) => b[1][idx] - a[1][idx]).forEach(([iso], i) => { pastRank[iso] = i + 1; });
  return (
    <div class="stack">
      <RankHead m={m} setM={setM} p={p} setP={setP} />
      {p > 0 && past && past.y !== nowYear - p && <p class="tiny sub">{past.y}年目の記録と比べています（2年より前の記録は5年ごとに残しています）。</p>}
      {p > 0 && !past && <p class="small sub">{p}年前の記録はまだありません（記録は1年ごと。ゲーム内で年が進むと比較できます）。</p>}
      <ol class="rank-ol">
        {sorted.slice(0, 60).map((v, i) => {
          const pr = pastRank[v.iso];
          const pv = past?.v[v.iso]?.[idx];
          return (
            <li>
              <span class="rk">{i + 1}</span>
              <a href={hrefOf(nationHref(v.iso))}><Flg iso={v.iso} />{v.def.name}</a>
              <b class="num">{M.fmt(M.f(v))}</b>
              {past && <span class={cls('tiny num', pr ? toneOf(pr - (i + 1)) : '')}>{pr ? (pr === i + 1 ? '→' : pr > i + 1 ? `▲${pr - i - 1}` : `▼${i + 1 - pr}`) : '—'}{pv !== undefined ? ` ${M.fmt(pv)}` : ''}</span>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
function RankHead({ m, setM, p, setP }: { m: string; setM: (x: string) => void; p: number; setP: (x: number) => void }) {
  return (
    <>
      <div class="page-head"><div><h1>世界経済ランキング</h1><p>ゲーム内の時間とともに順位が変わります</p></div></div>
      <div class="chips-row">{METRICS.map((x) => <button class={cls('chip', m === x.k && 'on')} onClick={() => setM(x.k)}>{x.l}</button>)}<button class={cls('chip', m === 'ind' && 'on')} onClick={() => setM('ind')}>主要産業別</button></div>
      {m !== 'ind' && <div class="seg" role="group" aria-label="比較">{[[0, '現在'], [1, '1年前と比較'], [5, '5年前'], [10, '10年前'], [20, '20年前']].map(([k, l]) => <button class={p === k ? 'on' : ''} onClick={() => setP(k as number)}>{l}</button>)}</div>}
    </>
  );
}

// ===================== 国際貿易 =====================
export function TradePage() {
  rev.value;
  const t = game.wx.tradeNow();
  const [open, setOpen] = useState<Good | null>(null);
  const w = game.wx.w;
  return (
    <div class="stack">
      <div class="page-head"><div><h1>国際貿易</h1><p>22品目の輸出国・輸入国・取引額・価格。品目ごとに輸入の合計＝輸出の合計（月1回の計算）</p></div></div>
      <section class="panel">
        <ul class="trade-list">
          {GOODS.map((g) => {
            const x = t.goods[g.id];
            return (
              <li>
                <button class="trade-row" aria-expanded={open === g.id} onClick={() => setOpen(open === g.id ? null : g.id)}>
                  <span>{g.name}</span><b class="num">{usdB(x.total)}</b><span class={cls('num small', toneOf(x.price - 100))}>{x.price.toFixed(0)}</span>
                  <span class="trade-flags">{x.exporters.slice(0, 3).map(([iso]) => <Flg iso={iso} size={14} />)}</span>
                </button>
                {open === g.id && (
                  <div class="trade-detail grid g-12">
                    <div class="span-6"><h3 class="small">輸出国</h3><ol class="rank-ol">{x.exporters.map(([iso, val], i) => <li><span class="rk">{i + 1}</span><a href={hrefOf(nationHref(iso))}><Flg iso={iso} />{WORLD_MAP[iso]?.name}</a><b class="num">{usdB(val)}</b></li>)}</ol></div>
                    <div class="span-6"><h3 class="small">輸入国</h3><ol class="rank-ol">{x.importers.map(([iso, val], i) => <li><span class="rk">{i + 1}</span><a href={hrefOf(nationHref(iso))}><Flg iso={iso} />{WORLD_MAP[iso]?.name}</a><b class="num">{usdB(val)}</b></li>)}</ol></div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <p class="tiny sub panel-body">価格は基準＝100。追加の品目：{EXTRA_COMM.map((c) => `${c.name} ${Math.round((w.lite?.comm.find((x) => x.id === c.id)?.p ?? c.base)).toLocaleString('ja-JP')}${c.unit}`).join('・')}</p>
      </section>
    </div>
  );
}

// ===================== 経済圏・国際組織 =====================
export function OrgsPage() {
  rev.value;
  const L = game.wx.w.lite;
  const [open, setOpen] = useState<string | null>(null);
  const recent = (L?.ev ?? []).filter((e) => e.org).slice(-12).reverse();
  return (
    <div class="stack">
      <div class="page-head"><div><h1>経済圏・国際組織</h1><p>加盟国は{ORG_BASE_YEAR}年末の公開情報を基準に、ゲーム内の新規加盟などで変化します</p></div></div>
      <div class="tiles">
        {ORGS.map((o) => {
          const mem = orgMembers(L, o.id);
          return <button class={cls('tile', open === o.id && 'on')} onClick={() => setOpen(open === o.id ? null : o.id)} aria-expanded={open === o.id}><span class="tile-lbl">{o.name}</span><span class="tiny sub">{o.full}</span><span class="tile-val num">{mem.length}か国・地域</span></button>;
        })}
      </div>
      {open && (() => {
        const o = ORGS.find((x) => x.id === open)!;
        const mem = orgMembers(L, o.id);
        return <section class="panel"><div class="panel-head"><h2>{o.name}（{o.full}）</h2><button class="icon-btn" onClick={() => setOpen(null)} aria-label="閉じる"><X /></button></div><div class="panel-body stack" style={{ gap: 8 }}><p class="small">{o.desc}</p><div class="org-members">{mem.map((iso) => <a href={hrefOf(nationHref(iso))}><Flg iso={iso} size={16} />{WORLD_MAP[iso]?.name ?? iso}</a>)}</div></div></section>;
      })()}
      <section class="panel"><div class="panel-head"><h2>最近の組織の出来事</h2><span class="tiny sub">ゲーム内の架空の出来事</span></div>
        {recent.length ? <ul class="ev-list">{recent.map((e) => <li class={e.tone}><b>{e.title}</b><span class="tiny sub">{Math.floor(e.d / 240) + 1}年目</span></li>)}</ul> : <p class="small sub panel-body">まだありません。</p>}
      </section>
    </div>
  );
}

// ===================== 世界地図（国境つき。Natural Earth の形を簡略化した SVG） =====================
type MapMode = 'gdp' | 'g' | 'infl' | 'u' | 'pop' | 'stk' | 'phase' | 'mine' | 'ev' | 'geoAll' | 'geoDis' | 'geoAppr' | 'geoRel' | 'geoSanc'
  // v40：格付け・通貨の強さ・国の興亡・技術の普及・企業グループの本拠地・経済連合
  | 'rating' | 'fxs' | 'cgTrend' | 'cgTech' | 'cgGroup' | 'cgUnion';
const MODES: [MapMode, string][] = [['gdp', 'GDP'], ['g', '経済成長率'], ['infl', 'インフレ率'], ['u', '失業率'], ['pop', '人口'], ['stk', '株価の騰落率'], ['phase', '景気'], ['mine', '自社の進出'], ['ev', '出来事'], ['geoAll', '世界情勢'], ['geoDis', '国民不満度'], ['geoAppr', '政府支持率'], ['geoRel', '日本との関係'], ['geoSanc', '経済制裁'], ['rating', '国債の格付け'], ['fxs', '通貨の強さ'], ['cgTrend', '国の興亡'], ['cgTech', '技術の普及'], ['cgGroup', '企業グループの本拠地'], ['cgUnion', '経済連合・通貨統合']];
const RATING_NM = ['AAA', 'AA', 'A', 'BBB', 'BB', 'B', 'CCC', 'CC', 'C', 'D'];
const TREND_COL: Record<string, string> = { rise: '#3f9d6e', recover: '#7cbf8e', stable: '#8a97a8', stagnant: '#c9a64a', decline: '#d07a3a', crisis: '#c0392b' };
const UNION_COL = ['#5b7fd6', '#d6a65b', '#3fb08a', '#b05bd6', '#d65b6e', '#8fb84b', '#4bb8c8'];
const PH_COL: Record<string, string> = { recovery: '#6fb4d6', expansion: '#3aa76d', boom: '#1f8a4c', overheat: '#e0a030', bubble: '#d0603a', slowdown: '#b9a35a', recession: '#d07a3a', depression: '#c0392b', crisis: '#8e1b2b' };
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const scale = (x: number, lo: number, hi: number) => clamp01((x - lo) / (hi - lo));
/** 量（GDP・人口）：薄い青→濃い青 */
const seqC = (t: number) => `hsl(212 ${Math.round(45 + t * 25)}% ${Math.round(86 - t * 56)}%)`;
/** 高いほど悪い（物価・失業）：薄い黄→赤 */
const badC = (t: number) => `hsl(${Math.round(48 - t * 46)} ${Math.round(70 + t * 10)}% ${Math.round(82 - t * 40)}%)`;
/** 正負（成長・株価）：赤←灰→緑 */
const divC = (x: number, lo: number, hi: number) => { if (x >= 0) { const t = clamp01(x / hi); return `hsl(145 ${Math.round(15 + t * 45)}% ${Math.round(80 - t * 45)}%)`; } const t = clamp01(x / lo); return `hsl(5 ${Math.round(15 + t * 60)}% ${Math.round(80 - t * 38)}%)`; };
const LEGEND: Partial<Record<MapMode, { a: string; b: string; grad: string }>> = {
  gdp: { a: '100億ドル', b: '10兆ドル以上', grad: `linear-gradient(90deg, ${seqC(0)}, ${seqC(0.5)}, ${seqC(1)})` },
  pop: { a: '10万人', b: '10億人以上', grad: `linear-gradient(90deg, ${seqC(0)}, ${seqC(0.5)}, ${seqC(1)})` },
  g: { a: '−3%以下', b: '+7%以上', grad: `linear-gradient(90deg, ${divC(-3, -3, 7)}, ${divC(0, -3, 7)}, ${divC(7, -3, 7)})` },
  stk: { a: '−25%以下', b: '+35%以上', grad: `linear-gradient(90deg, ${divC(-25, -25, 35)}, ${divC(0, -25, 35)}, ${divC(35, -25, 35)})` },
  infl: { a: '0%', b: '15%以上', grad: `linear-gradient(90deg, ${badC(0)}, ${badC(0.5)}, ${badC(1)})` },
  u: { a: '2%', b: '20%以上', grad: `linear-gradient(90deg, ${badC(0)}, ${badC(0.5)}, ${badC(1)})` },
  geoDis: { a: '20（低い）', b: '80以上（非常に高い）', grad: `linear-gradient(90deg, ${badC(0)}, ${badC(0.5)}, ${badC(1)})` },
  geoAppr: { a: '20%以下', b: '70%以上', grad: `linear-gradient(90deg, ${divC(-1, -1, 1)}, ${divC(0, -1, 1)}, ${divC(1, -1, 1)})` },
  geoRel: { a: '−60以下（敵対）', b: '+60以上（友好）', grad: `linear-gradient(90deg, ${divC(-60, -60, 60)}, ${divC(0, -60, 60)}, ${divC(60, -60, 60)})` },
  rating: { a: '投機的（BB以下）', b: 'AAA', grad: `linear-gradient(90deg, ${divC(-1, -1, 1)}, ${divC(0, -1, 1)}, ${divC(1, -1, 1)})` },
  fxs: { a: '円に対して−30%', b: '+30%（詳しく計算する国だけ）', grad: `linear-gradient(90deg, ${divC(-30, -30, 30)}, ${divC(0, -30, 30)}, ${divC(30, -30, 30)})` },
  cgTech: { a: '0%', b: '60%以上（7分野の平均普及率）', grad: `linear-gradient(90deg, ${seqC(0)}, ${seqC(0.5)}, ${seqC(1)})` },
  cgGroup: { a: '少ない', b: '多い（頂点の会社の国・外部売上）', grad: `linear-gradient(90deg, ${seqC(0)}, ${seqC(0.5)}, ${seqC(1)})` },
};
/** 地図を開く前に表示モードを選ぶ（世界情勢の画面から） */
export function presetMapMode(m: 'geoAll') { mapMemo.mode = m; }
const MK = GEO_W / 360;
const gx = (lon: number) => (lon + 180) * MK, gy = (lat: number) => (GEO_LAT0 - lat) * MK;
type VB = { x: number; y: number; w: number };
const FULL: VB = { x: 0, y: 0, w: GEO_W };
const mapMemo: { mode: MapMode; vb: VB } = { mode: 'gdp', vb: FULL };
/** 地域を表示する範囲（その地域の国の位置から計算） */
function regionVB(r: Region): VB {
  const ds = Object.values(WORLD_MAP).filter((d) => d.region === r);
  const xs = ds.map((d) => gx(d.lon)), ys = ds.map((d) => gy(d.lat));
  const x0 = Math.min(...xs) - 30, x1 = Math.max(...xs) + 30, y0 = Math.min(...ys) - 30, y1 = Math.max(...ys) + 30;
  const w = Math.max(120, x1 - x0, (y1 - y0) * GEO_W / GEO_H);
  return fitVB({ x: (x0 + x1) / 2 - w / 2, y: (y0 + y1) / 2 - (w * GEO_H / GEO_W) / 2, w });
}
function fitVB(v: VB): VB {
  const w = Math.max(40, Math.min(GEO_W, v.w)), h = w * GEO_H / GEO_W;
  return { w, x: Math.max(0, Math.min(GEO_W - w, v.x)), y: Math.max(0, Math.min(GEO_H - h, v.y)) };
}
export function RealMapPage() {
  rev.value;
  const [mode, setModeS] = useState<MapMode>(mapMemo.mode);
  const [vb, setVbS] = useState<VB>(mapMemo.vb);
  const [sel, setSel] = useState<string | null>(null);
  const setMode = (m: MapMode) => { mapMemo.mode = m; setModeS(m); };
  const setVb = (v: VB) => { const f = fitVB(v); mapMemo.vb = f; setVbS(f); };
  const svgRef = useRef<SVGSVGElement>(null);
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{ moved: number; vb: VB; d0: number; cx: number; cy: number; iso?: string | null } | null>(null);
  const all = views();
  const byI = useMemo(() => Object.fromEntries(all.map((v) => [v.iso, v])), [rev.value]);
  const mine = useMemo(() => new Set(game.wx.activeIsos()), [rev.value]);
  const evIsos = new Set((game.wx.w.lite?.ev ?? []).filter((e) => e.until >= game.day).map((e) => e.iso));
  const geo = game.wx.w.geo, pol = game.wx.w.pol;
  /** 経済制裁：対象は段階（正）、実施する国は −1 */
  const sanc = useMemo(() => {
    const m: Record<string, number> = {};
    if (mode !== 'geoSanc' || !geo) return m;
    for (const e of geo.ev) {
      if (e.t !== 'i' || e.sc <= 0 || e.d1 !== null && e.ph !== 'easing') continue;
      const tgt = e.sT === 'a' ? e.a : e.b, imp = e.sT === 'a' ? e.b : e.a;
      for (const i of tgt) m[i] = Math.max(m[i] ?? 0, e.sc);
      for (const i of imp) if (!m[i]) m[i] = -1;
    }
    return m;
  }, [rev.value, mode]);
  // v40：企業グループ・技術・国の興亡（詳しく計算する国だけ。ほかの国は灰色）
  const cs = game.s.corp;
  const grp = useMemo(() => {
    const o: Partial<Record<string, { n: number; rev: number; top: string }>> = {};
    if (mode !== 'cgGroup' || !game.corp) return o;
    for (const gv of game.corp.groups()) { const k = gv.members[0]?.cty; if (!k) continue; const x = (o[k] ??= { n: 0, rev: 0, top: gv.nm }); x.n++; x.rev += gv.rev; }
    return o;
  }, [rev.value, mode]);
  const grpMax = Math.max(1, ...Object.values(grp).map((x) => x!.rev));
  const fxsOf = (v: CountryView): number | null => { if (v.iso === 'JP') return 0; const d = v.detail ? COUNTRY_MAP[v.detail] : undefined; const c = v.detail ? game.s.wx?.countries.find((x) => x.id === v.detail) : undefined; return d && c ? c.fx / d.fx0 - 1 : null; };
  const techOf = (v: CountryView): number | null => { const row = v.detail ? cs?.tech[v.detail] : undefined; if (!row) return null; return Object.values(row).reduce((a, x) => a + (x?.ad ?? 0), 0) / 7; };
  const colorOf = (v: CountryView): string => {
    switch (mode) {
      case 'gdp': return seqC(scale(Math.log10(Math.max(0.01, v.gdpUsd)), 1, 4));
      case 'pop': return seqC(scale(Math.log10(Math.max(0.01, v.pop)), -1, 3));
      case 'g': return divC(v.growth, -3, 7);
      case 'stk': return v.stk > 0 ? divC(v.stkYtd, -25, 35) : 'var(--line-2)';
      case 'infl': return badC(scale(v.infl, 0, 15));
      case 'u': return badC(scale(v.unemp, 2, 20));
      case 'phase': return PH_COL[v.phase] ?? 'var(--line-2)';
      case 'mine': return v.iso === 'JP' ? '#d4a017' : mine.has(v.iso) ? '#e07b39' : 'var(--line-2)';
      case 'ev': return evIsos.has(v.iso) ? '#d0603a' : 'var(--line-2)';
      case 'geoAll': { const t = tagOf(geo, v.iso); return t === 'stable' ? 'var(--line-2)' : TAG_INFO[t].color; }
      case 'geoDis': return geo?.c[v.iso] ? badC(scale(geo.c[v.iso].dis, 20, 80)) : 'var(--line-2)';
      case 'geoAppr': { const a = pol?.c[v.iso]?.appr; return a === undefined ? 'var(--line-2)' : divC(scale(a, 20, 70) * 2 - 1, -1, 1); }
      case 'geoRel': return v.iso === 'JP' ? 'var(--gold)' : geo ? divC(relBetween(geo, pol, 'JP', v.iso).v, -60, 60) : 'var(--line-2)';
      case 'geoSanc': return sanc[v.iso] ? (sanc[v.iso] > 0 ? badC(0.35 + sanc[v.iso] * 0.13) : 'var(--blue)') : 'var(--line-2)';
      case 'rating': return divC((4 - v.rating) / 4, -1, 1);
      case 'fxs': { const r = fxsOf(v); return r === null ? 'var(--line-2)' : divC(r * 100, -30, 30); }
      case 'cgTrend': { const n = v.detail ? cs?.nat[v.detail] : undefined; return n ? TREND_COL[n.tr] : 'var(--line-2)'; }
      case 'cgTech': { const a = techOf(v); return a === null ? 'var(--line-2)' : seqC(clamp01(a / 0.6)); }
      case 'cgGroup': { const x = v.detail ? grp[v.detail] : undefined; return x ? seqC(0.2 + 0.8 * Math.sqrt(x.rev / grpMax)) : 'var(--line-2)'; }
      case 'cgUnion': { const i = v.detail ? (cs?.unions ?? []).findIndex((u) => u.mem.includes(v.detail!)) : -1; return i >= 0 ? UNION_COL[i % UNION_COL.length] : 'var(--line-2)'; }
    }
  };
  const geoVal = (v: CountryView): string | null => {
    if (mode === 'geoAll') return TAG_INFO[tagOf(geo, v.iso)].label;
    if (mode === 'geoDis') return geo?.c[v.iso] ? `${Math.round(geo.c[v.iso].dis)}（${disLabel(geo.c[v.iso].dis)}）` : '—';
    if (mode === 'geoAppr') { const a = pol?.c[v.iso]?.appr; return a === undefined ? '—' : `${Math.round(a)}%`; }
    if (mode === 'geoRel') { if (v.iso === 'JP' || !geo) return '—'; const r = relBetween(geo, pol, 'JP', v.iso).v; return `${r}（${relLabel(r)}）`; }
    if (mode === 'geoSanc') return sanc[v.iso] > 0 ? `制裁の対象（段階${sanc[v.iso]}）` : sanc[v.iso] < 0 ? '制裁を実施' : '—';
    if (mode === 'rating') return RATING_NM[Math.max(0, Math.min(9, Math.round(v.rating)))] ?? '—';
    if (mode === 'fxs') { const r = fxsOf(v); return r === null ? '—' : v.iso === 'JP' ? '基準（円）' : `円に対して ${sp(r * 100)}`; }
    if (mode === 'cgTrend') { const n = v.detail ? cs?.nat[v.detail] : undefined; return n ? `${NAT_TREND_NAME[n.tr]}${n.why[0] ? `（${n.why[0]}）` : ''}` : '—'; }
    if (mode === 'cgTech') { const a = techOf(v); return a === null ? '—' : `平均普及率 ${Math.round(a * 100)}%`; }
    if (mode === 'cgGroup') { const x = v.detail ? grp[v.detail] : undefined; return x ? `${x.n}グループ（最大：${x.top}）` : '—'; }
    if (mode === 'cgUnion') { const u = v.detail ? (cs?.unions ?? []).find((x) => x.mem.includes(v.detail!)) : undefined; return u ? u.nm : '—'; }
    return null;
  };
  const valOf = (v: CountryView) => geoVal(v) ?? (mode === 'gdp' ? usdB(v.gdpUsd) : mode === 'g' ? sp(v.growth) : mode === 'infl' ? pp(v.infl) : mode === 'u' ? pp(v.unemp) : mode === 'pop' ? popM(v.pop) : mode === 'stk' ? (v.stk > 0 ? sp(v.stkYtd) : '市場なし') : mode === 'phase' ? PHASE_NAME[v.phase as Phase] : mode === 'mine' ? (mine.has(v.iso) ? '進出中' : v.iso === 'JP' ? '本拠地' : '—') : evIsos.has(v.iso) ? '出来事あり' : '—');
  // 画面上の点 → 地図の座標
  const toMap = (cx: number, cy: number, v = vb) => { const r = svgRef.current!.getBoundingClientRect(); return { x: v.x + (cx - r.left) / r.width * v.w, y: v.y + (cy - r.top) / r.height * (v.w * GEO_H / GEO_W) }; };
  const zoomAt = (k: number, cx?: number, cy?: number) => {
    const r = svgRef.current?.getBoundingClientRect();
    const p = r && cx !== undefined && cy !== undefined ? toMap(cx, cy) : { x: vb.x + vb.w / 2, y: vb.y + vb.w * GEO_H / GEO_W / 2 };
    const w = Math.max(40, Math.min(GEO_W, vb.w / k));
    const fx = (p.x - vb.x) / vb.w, fy = (p.y - vb.y) / (vb.w * GEO_H / GEO_W);
    setVb({ w, x: p.x - fx * w, y: p.y - fy * w * GEO_H / GEO_W });
  };
  const onDown = (e: PointerEvent) => {
    const iso = (e.target as Element)?.getAttribute?.('data-iso') ?? null; // 押した国（指を離すときは地図全体に捕捉されるため、ここで覚える）
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const ps = [...ptrs.current.values()];
    const d0 = ps.length >= 2 ? Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y) : 0;
    const cx = ps.reduce((a, p) => a + p.x, 0) / ps.length, cy = ps.reduce((a, p) => a + p.y, 0) / ps.length;
    drag.current = { moved: drag.current?.moved ?? 0, vb, d0, cx, cy, iso: ps.length === 1 ? iso : null };
  };
  const onMove = (e: PointerEvent) => {
    if (!ptrs.current.has(e.pointerId) || !drag.current) return;
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const ps = [...ptrs.current.values()];
    const g = drag.current, r = svgRef.current!.getBoundingClientRect();
    const cx = ps.reduce((a, p) => a + p.x, 0) / ps.length, cy = ps.reduce((a, p) => a + p.y, 0) / ps.length;
    let w = g.vb.w;
    if (ps.length >= 2 && g.d0 > 0) w = g.vb.w * g.d0 / Math.max(1, Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y));
    w = Math.max(40, Math.min(GEO_W, w));
    // 指の中心の下にある地図の点が動かないように
    const p0 = { x: g.vb.x + (g.cx - r.left) / r.width * g.vb.w, y: g.vb.y + (g.cy - r.top) / r.height * g.vb.w * GEO_H / GEO_W };
    const nx = p0.x - (cx - r.left) / r.width * w, ny = p0.y - (cy - r.top) / r.height * w * GEO_H / GEO_W;
    g.moved += Math.abs(e.movementX ?? 0) + Math.abs(e.movementY ?? 0);
    setVb({ x: nx, y: ny, w });
  };
  const onUp = (e: PointerEvent) => {
    const g = drag.current;
    ptrs.current.delete(e.pointerId);
    if (ptrs.current.size === 0) {
      if (g && g.moved < 8) { const iso = g.iso; if (iso) setSel(iso === sel ? null : iso); }
      drag.current = null;
    } else if (g) {
      const ps = [...ptrs.current.values()];
      drag.current = { moved: g.moved + 10, vb, d0: 0, cx: ps[0].x, cy: ps[0].y };
    }
  };
  const onWheel = (e: WheelEvent) => { e.preventDefault(); zoomAt(e.deltaY < 0 ? 1.25 : 0.8, e.clientX, e.clientY); };
  useEffect(() => { const el = svgRef.current; if (!el) return; el.addEventListener('wheel', onWheel, { passive: false }); return () => el.removeEventListener('wheel', onWheel); });
  const zoom = GEO_W / vb.w;
  const smallSet = new Set([...GEO_SMALL, ...all.filter((v) => !GEO[v.iso]).map((v) => v.iso)]);
  const s = sel ? byI[sel] : null;
  const lg = LEGEND[mode];
  return (
    <div class="stack">
      <div class="page-head"><div><h1>世界地図</h1><p>国をタップすると概要を表示します。2本の指で拡大・縮小、ドラッグで移動できます</p></div></div>
      <div class="chips-row" role="tablist" aria-label="表示モード">{MODES.map(([k, l]) => <button role="tab" aria-selected={mode === k} class={cls('chip', mode === k && 'on')} onClick={() => setMode(k)}>{l}</button>)}</div>
      <div class="chips-row map-regions" role="group" aria-label="地域へ移動">
        <button class={cls('chip', vb.w >= GEO_W - 1 && 'on')} onClick={() => setVb(FULL)}>世界全体</button>
        {REGIONS.map((r) => <button class="chip" onClick={() => setVb(regionVB(r))}>{REGION_NAME[r]}</button>)}
      </div>
      <section class="panel realmap-wrap">
        <svg ref={svgRef} viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.w * GEO_H / GEO_W}`} class="realmap" role="img" aria-label="世界地図"
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
          <rect x="-10" y="-10" width={GEO_W + 20} height={GEO_H + 20} class="rm-sea" />
          <path d={GEO_OTHER} class="rm-other" />
          {all.map((v) => GEO[v.iso] ? <path d={GEO[v.iso]} data-iso={v.iso} fill={colorOf(v)} class={cls('rm-c', sel === v.iso && 'on')}><title>{v.def.name}：{valOf(v)}</title></path> : null)}
          {all.filter((v) => smallSet.has(v.iso)).map((v) => <circle cx={gx(v.def.lon)} cy={gy(v.def.lat)} r={Math.max(0.8, 3.2 / Math.sqrt(zoom))} data-iso={v.iso} fill={colorOf(v)} class={cls('rm-dot', sel === v.iso && 'on')}><title>{v.def.name}：{valOf(v)}</title></circle>)}
          {mode === 'geoAll' && all.map((v) => { const t = tagOf(geo, v.iso); return t === 'stable' || t === 'tense' ? null : <text x={gx(v.def.lon)} y={gy(v.def.lat)} text-anchor="middle" dominant-baseline="central" class="geo-pin" style={{ fill: TAG_INFO[t].color, fontSize: `${Math.max(3, 11 / Math.sqrt(zoom))}px` }}>{TAG_INFO[t].icon}</text>; })}
          {s && <circle cx={gx(s.def.lon)} cy={gy(s.def.lat)} r={6 / Math.sqrt(zoom)} class="rm-pin" />}
        </svg>
        <div class="rm-tools">
          <button class="icon-btn" aria-label="拡大" onClick={() => zoomAt(1.6)}><Plus /></button>
          <button class="icon-btn" aria-label="縮小" onClick={() => zoomAt(1 / 1.6)}><Minus /></button>
        </div>
      </section>
      {lg ? <div class="rm-legend"><span class="tiny sub">{lg.a}</span><span class="rm-grad" style={{ background: lg.grad }} /><span class="tiny sub">{lg.b}</span></div>
        : mode === 'cgTrend' ? <div class="rm-legend wrap geo-legend">{Object.entries(TREND_COL).map(([k, c]) => <span class="tiny" style={{ '--c': c } as never}><i aria-hidden="true">●</i>{NAT_TREND_NAME[k as keyof typeof NAT_TREND_NAME]}</span>)}<span class="tiny sub">詳しく計算する国だけ・四半期ごとの判定</span></div>
        : mode === 'cgUnion' ? <div class="rm-legend wrap geo-legend">{(cs?.unions ?? []).map((u, i) => <span class="tiny" style={{ '--c': UNION_COL[i % UNION_COL.length] } as never}><i aria-hidden="true">●</i>{u.nm}</span>)}</div>
        : mode === 'geoAll' ? <div class="rm-legend wrap geo-legend">{(Object.keys(TAG_INFO) as GeoTag[]).map((k) => <span class="tiny" style={{ '--c': TAG_INFO[k].color } as never}><i aria-hidden="true">{TAG_INFO[k].icon}</i>{TAG_INFO[k].label}</span>)}</div>
        : mode === 'geoSanc' ? <div class="rm-legend wrap"><span class="tiny"><i class="rm-sw" style={{ background: badC(0.6) }} />制裁の対象（濃いほど強い）</span><span class="tiny"><i class="rm-sw" style={{ background: 'var(--blue)' }} />制裁を実施</span></div>
        : mode === 'phase' ? <div class="rm-legend wrap">{Object.entries(PH_COL).filter(([k]) => PHASE_NAME[k as Phase]).map(([k, c]) => <span class="tiny"><i class="rm-sw" style={{ background: c }} />{PHASE_NAME[k as Phase]}</span>)}</div>
        : <div class="rm-legend"><span class="tiny"><i class="rm-sw" style={{ background: mode === 'mine' ? '#e07b39' : '#d0603a' }} />{mode === 'mine' ? '進出中（金色は本拠地）' : '出来事の影響が続いている国'}</span></div>}
      {s ? (
        <section class="panel">
          <div class="panel-head"><h2><Flg iso={s.iso} size={20} /> {s.def.name}</h2><button class="icon-btn" onClick={() => setSel(null)} aria-label="選択を解除"><X /></button></div>
          <div class="panel-body stack" style={{ gap: 8 }}>
            <div class="ktiles"><KTile l="GDP" v={usdB(s.gdpUsd)} /><KTile l="成長率" v={sp(s.growth)} tone={toneOf(s.growth)} /><KTile l="インフレ率" v={pp(s.infl)} /><KTile l="景気" v={PHASE_NAME[s.phase as Phase]} /></div>
            {mode.startsWith('geo') && geo?.c[s.iso] ? <p class="small" style={{ margin: 0 }}>情勢：<b>{TAG_INFO[tagOf(geo, s.iso)].icon} {TAG_INFO[tagOf(geo, s.iso)].label}</b>　国民不満度 {Math.round(geo.c[s.iso].dis)}{pol?.c[s.iso] ? `・政府支持率 ${Math.round(pol.c[s.iso].appr)}%` : ''}</p> : null}
            {mode.startsWith('geo') && geo?.c[s.iso] ? <a class="btn block" href={hrefOf(`/world/geo/c/${s.iso}`)}>この国の情勢を見る<ArrowRight /></a> : null}
            <a class="btn gold block" href={hrefOf(nationHref(s.iso))}>この国の詳細を見る<ArrowRight /></a>
          </div>
        </section>
      ) : null}
      <p class="tiny sub">地図：Natural Earth（パブリックドメイン）を簡略化。国境は表示用の目安で、領土に関する立場を示すものではありません。灰色はゲームで扱わない地域です。</p>
    </div>
  );
}
