// 不動産投資（高級不動産ポータル風：ネイビー・ホワイト・ゴールド）
import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { signal } from '@preact/signals';
import { ArrowRight, Building2, MapPin, Newspaper, Search as SearchIcon, SlidersHorizontal } from 'lucide-preact';
import { CITY_NAME, CYCLE_NAME, REGIONS, REGION_MAP, TYPES, type Prop, type RegionId, type TypeId } from '../../../engine/estate';
import { game, hrefOf, rev, settings } from '../../store';
import { cls } from '../../format';
import { Empty } from '../../components/common';
import { estateSfx } from './sound';
import { Kpi, PropCard, man, pct1 } from './ui';
import { AreaPage } from './area';
import { DetailPage } from './detail';
import { IncomePage, LoansPage, OwnedPage, PortfolioPage } from './owned';
import '../../../styles/estate.css';

export const ESTATE_NAV: { path: string; label: string }[] = [
  { path: '/estate', label: '市場' },
  { path: '/estate/search', label: '物件検索' },
  { path: '/estate/area', label: '地域分析' },
  { path: '/estate/owned', label: '保有物件' },
  { path: '/estate/income', label: '家賃収入' },
  { path: '/estate/loans', label: 'ローン' },
  { path: '/estate/portfolio', label: 'ポートフォリオ' },
];

// 見出し用の明朝体（読み込めない環境では既存フォントで表示）
let fontLoaded = false;
function loadFont() {
  if (fontLoaded || typeof document === 'undefined') return;
  fontLoaded = true;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = 'https://fonts.googleapis.com/css2?family=Noto+Serif+JP:wght@500;700&display=swap';
  document.head.appendChild(l);
}

function Shell({ path, title, desc, children }: { path: string; title: string; desc: string; children: ComponentChildren }) {
  const es = game.estate;
  const sm = es.summary();
  const e = game.s.economy;
  const active = (p: string) => (p === '/estate' ? path === '/estate' : path === p || path.startsWith(p + '/'));
  return (
    <div class="stack es">
      <header class="es-head">
        <div class="es-head-title">
          <span class="es-brand">MERIDIAN ESTATE</span>
          <h1>{title}</h1>
          <p>{desc}</p>
        </div>
        <div class="es-head-kpis">
          <Kpi label="不動産評価額" value={man(sm.value)} sub={`${sm.count}件保有`} />
          <Kpi label="ローン残高" value={man(sm.loanBalance)} sub={sm.loanMonthly ? `月 ${man(sm.loanMonthly)} 返済` : '借入なし'} />
          <Kpi label="月間家賃見込み" value={man(sm.rentMonthly)} sub={`経費 ${man(sm.expenseMonthly)}`} />
          <Kpi label="市況" value={CYCLE_NAME[e.state]} sub={`政策金利 ${e.rate.toFixed(2)}%`} />
        </div>
      </header>
      <nav class="es-nav" aria-label="不動産投資メニュー">
        {ESTATE_NAV.map((n) => <a class={cls('es-nav-link', active(n.path) && 'on')} aria-current={active(n.path) ? 'page' : undefined} href={hrefOf(n.path)}>{n.label}</a>)}
      </nav>
      {(es.st.unpaid > 0 || es.st.shortfall > 0 || es.st.loans.some((l) => l.overdue > 0)) && (
        <a class="es-alert" href={hrefOf('/estate/loans')}>未払いの経費・延滞中のローンがあります。ローン画面で確認してください。<ArrowRight size={14} /></a>
      )}
      {children}
    </div>
  );
}

// ===== 市場トップ =====
function MarketPage({ path }: { path: string }) {
  const es = game.estate, st = es.st, e = game.s.economy;
  const list = st.market;
  const avgGross = list.length ? list.reduce((a, p) => a + es.metrics(p).gross, 0) / list.length : 0;
  const starter = [...list].filter((p) => p.ask <= 15_000_000).sort((a, b) => es.metrics(b).net - es.metrics(a).net).slice(0, 4);
  const bargains = [...list].filter((p) => !starter.includes(p)).sort((a, b) => a.ask / a.value - b.ask / b.value).slice(0, 4);
  const fresh = [...list].filter((p) => !starter.includes(p) && !bargains.includes(p)).sort((a, b) => b.listedDay - a.listedDay || b.id - a.id).slice(0, 8);
  const landAvg = st.regions.reduce((a, r) => a + r.land / REGION_MAP[r.id].land, 0) / st.regions.length;
  return (
    <Shell path={path} title={`${CITY_NAME}の不動産市場`} desc="立地・家賃・金利・景気で収益が変わる、長期の資産運用。ローンで規模を広げられますが、空室と金利上昇には注意。">
      <section class="es-hero">
        <div class="es-hero-text">
          <span class="es-eyebrow">MARKET OVERVIEW</span>
          <h2>掲載物件 {list.length}件</h2>
          <p>ワンルームから超高層ビルまで。家賃は月末にまとめて受け取り、株やカジノを遊んでいる間も入ってきます。</p>
          <div class="row wrap" style={{ gap: 8 }}>
            <a class="btn es-btn-gold" href={hrefOf('/estate/search')}><SearchIcon />物件を探す</a>
            <a class="btn es-btn-ghost" href={hrefOf('/estate/area')}><MapPin />地域を分析</a>
          </div>
        </div>
        <div class="es-hero-stats">
          <Kpi label="平均表面利回り（掲載物件）" value={pct1(avgGross, 2)} />
          <Kpi label="地価（初期比・12地域平均）" value={`${(landAvg * 100).toFixed(1)}`} tone={landAvg >= 1 ? 'up' : 'down'} />
          <Kpi label="還元利回りの補正" value={`${st.capAdj >= 0 ? '+' : ''}${(st.capAdj * 100).toFixed(2)}%`} sub={st.capAdj < 0 ? '価格は割高圏' : '価格は割安圏'} />
          <Kpi label="景気・金利" value={CYCLE_NAME[e.state]} sub={`政策金利 ${e.rate.toFixed(2)}%・インフレ ${e.inflation.toFixed(1)}%`} />
        </div>
      </section>
      <div class="es-cols">
        <div class="stack" style={{ gap: 18 }}>
          {starter.length > 0 && <Section title="少額から始める" sub="1,500万円以下・実質利回りの高い順" link="/estate/search"><div class="es-grid">{starter.map((p) => <PropCard p={p} />)}</div></Section>}
          <Section title="割安な物件" sub="評価額に対して販売価格が安い順" link="/estate/search"><div class="es-grid">{bargains.map((p) => <PropCard p={p} />)}</div></Section>
          <Section title="新着物件" sub="日々入れ替わります" link="/estate/search"><div class="es-grid">{fresh.map((p) => <PropCard p={p} />)}</div></Section>
        </div>
        <aside class="stack" style={{ gap: 12 }}>
          <section class="es-panel">
            <h3 class="es-panel-h"><Newspaper size={14} />地域ニュース</h3>
            {st.events.length === 0 ? <p class="es-muted">まだ大きな動きはありません。数十日ごとに再開発や人口動態のニュースが発生します。</p> : (
              <ul class="es-news">{st.events.slice(0, 8).map((ev) => <li><a href={hrefOf(`/estate/area/${ev.region}`)}><i class={ev.tone} /><span>{ev.title}</span><small>{game.day - ev.day}日前</small></a></li>)}</ul>
            )}
          </section>
          <section class="es-panel">
            <h3 class="es-panel-h"><Building2 size={14} />物件タイプ</h3>
            <ul class="es-types">{TYPES.map((t) => <li><a href={hrefOf('/estate/search')} onClick={() => { filters.value = { ...filters.value, types: [t.id] }; }}><b>{t.name}</b><span>{man(t.basePrice)}〜</span><small>{t.feature}</small></a></li>)}</ul>
          </section>
        </aside>
      </div>
    </Shell>
  );
}

function Section({ title, sub, link, children }: { title: string; sub?: string; link?: string; children: ComponentChildren }) {
  return (
    <section>
      <div class="es-sec-head"><div><h2>{title}</h2>{sub && <span>{sub}</span>}</div>{link && <a class="link" href={hrefOf(link)}>すべて見る<ArrowRight /></a>}</div>
      {children}
    </section>
  );
}

// ===== 物件検索 =====
type Sort = 'new' | 'cheap' | 'expensive' | 'gross' | 'net' | 'bargain' | 'vacancy';
export const filters = signal<{ types: TypeId[]; region: RegionId | ''; min: number; max: number; yieldMin: number; sort: Sort; affordable: boolean }>({ types: [], region: '', min: 0, max: 0, yieldMin: 0, sort: 'new', affordable: false });
const PRICE_STEPS = [0, 3e6, 5e6, 1e7, 3e7, 5e7, 1e8, 3e8, 1e9, 3e9, 1e10, 3e10];

function SearchPage({ path }: { path: string }) {
  const es = game.estate;
  const f = filters.value;
  const set = (patch: Partial<typeof f>) => { filters.value = { ...f, ...patch }; };
  const rows = es.st.market.map((p) => ({ p, m: es.metrics(p) })).filter(({ p, m }) =>
    (!f.types.length || f.types.includes(p.type)) && (!f.region || p.region === f.region) && (!f.min || p.ask >= f.min) && (!f.max || p.ask <= f.max)
    && m.gross >= f.yieldMin && (!f.affordable || es.quoteBuy(p).cashNeeded * 0.3 <= game.s.cash));
  const key: Record<Sort, (r: { p: Prop; m: ReturnType<typeof es.metrics> }) => number> = {
    new: (r) => -r.p.listedDay * 1e6 - r.p.id, cheap: (r) => r.p.ask, expensive: (r) => -r.p.ask, gross: (r) => -r.m.gross, net: (r) => -r.m.net,
    bargain: (r) => r.p.ask / r.p.value, vacancy: (r) => (r.p.units ? 1 - r.p.occ / r.p.units : 0),
  };
  rows.sort((a, b) => key[f.sort](a) - key[f.sort](b));
  const priceLabel = (v: number) => (v ? man(v) : '指定なし');
  return (
    <Shell path={path} title="物件検索" desc="タイプ・地域・価格・利回りで絞り込み、並べ替えできます。">
      <section class="es-panel es-filter">
        <h3 class="es-panel-h"><SlidersHorizontal size={14} />条件</h3>
        <div class="es-chips" role="group" aria-label="物件タイプ">
          <button class={cls('es-chip', !f.types.length && 'on')} onClick={() => set({ types: [] })}>すべて</button>
          {TYPES.map((t) => <button class={cls('es-chip', f.types.includes(t.id) && 'on')} aria-pressed={f.types.includes(t.id)} onClick={() => set({ types: f.types.includes(t.id) ? f.types.filter((x) => x !== t.id) : [...f.types, t.id] })}>{t.short}</button>)}
        </div>
        <div class="es-filter-row">
          <label class="field"><span class="lab">地域</span>
            <select class="input" value={f.region} onChange={(e) => set({ region: (e.target as HTMLSelectElement).value as RegionId | '' })}>
              <option value="">すべての地域</option>{REGIONS.map((r) => <option value={r.id}>{r.name}</option>)}
            </select></label>
          <label class="field"><span class="lab">価格（下限）</span>
            <select class="input" value={f.min} onChange={(e) => set({ min: Number((e.target as HTMLSelectElement).value) })}>{PRICE_STEPS.map((v) => <option value={v}>{priceLabel(v)}</option>)}</select></label>
          <label class="field"><span class="lab">価格（上限）</span>
            <select class="input" value={f.max} onChange={(e) => set({ max: Number((e.target as HTMLSelectElement).value) })}>{PRICE_STEPS.map((v) => <option value={v}>{priceLabel(v)}</option>)}</select></label>
          <label class="field"><span class="lab">表面利回り</span>
            <select class="input" value={f.yieldMin} onChange={(e) => set({ yieldMin: Number((e.target as HTMLSelectElement).value) })}>{[0, 0.04, 0.05, 0.06, 0.07, 0.08, 0.1].map((v) => <option value={v}>{v ? `${(v * 100).toFixed(0)}%以上` : '指定なし'}</option>)}</select></label>
          <label class="field"><span class="lab">並べ替え</span>
            <select class="input" value={f.sort} onChange={(e) => set({ sort: (e.target as HTMLSelectElement).value as Sort })}>
              <option value="new">新着順</option><option value="cheap">価格が安い順</option><option value="expensive">価格が高い順</option>
              <option value="gross">表面利回りが高い順</option><option value="net">実質利回りが高い順</option><option value="bargain">割安な順</option><option value="vacancy">空室率が低い順</option>
            </select></label>
          <label class="es-check"><input type="checkbox" checked={f.affordable} onChange={(e) => set({ affordable: (e.target as HTMLInputElement).checked })} />ローンを使えば手が届く物件</label>
        </div>
      </section>
      <div class="es-sec-head"><div><h2>{rows.length}件の物件</h2><span>掲載は日々入れ替わり、他の投資家に先に買われることもあります</span></div></div>
      {rows.length ? <div class="es-grid">{rows.map(({ p }) => <PropCard p={p} />)}</div> : <Empty>条件に合う物件がありません。条件をゆるめてください。</Empty>}
    </Shell>
  );
}

export function EstateApp({ path }: { path: string }) {
  rev.value;
  loadFont();
  // 家賃の受取（月末）に効果音
  const months = game.estate.st.months.length;
  const prev = useRef(months);
  useEffect(() => {
    if (months > prev.current && game.estate.st.months[months - 1]?.rent > 0 && !settings.value.skipAnimations) estateSfx.rent();
    prev.current = months;
  }, [months]);
  const parts = path.split('/').filter(Boolean);
  const sub = parts[1] ?? '';
  const shell = (title: string, desc: string, body: ComponentChildren) => <Shell path={path} title={title} desc={desc}>{body}</Shell>;
  switch (sub) {
    case '': return <MarketPage path={path} />;
    case 'search': return <SearchPage path={path} />;
    case 'area': return shell('地域分析', `${CITY_NAME}の12地域の地価・需要・発展状況。地図をタップすると詳細を表示します。`, <AreaPage id={parts[2] as RegionId | undefined} />);
    case 'owned': return shell('保有物件', '入居状況・評価額・含み損益を確認し、家賃設定や売却を行います。', <OwnedPage />);
    case 'income': return shell('家賃収入', '月末に受け取った家賃と、管理費・修繕費・固定資産税・ローン返済の推移。', <IncomePage />);
    case 'loans': return shell('不動産ローン', '返済状況・信用スコア・繰り上げ返済・借り換え。', <LoansPage />);
    case 'portfolio': return shell('ポートフォリオ', '評価額・含み損益・利回り・構成と売却履歴。', <PortfolioPage />);
    case 'p': {
      const p = game.estate.prop(Number(parts[2]));
      if (!p) return shell('物件が見つかりません', 'この物件はすでに売れたか、掲載が終了しました。', <Empty><a class="btn" href={hrefOf('/estate/search')}>物件検索へ</a></Empty>);
      return <Shell path={path} title={p.name} desc={`${REGION_MAP[p.region].name}・${p.owned ? '保有物件' : '販売中'}`}><DetailPage p={p} /></Shell>;
    }
    default: return <MarketPage path="/estate" />;
  }
}
