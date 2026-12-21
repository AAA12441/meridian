import { isSimple } from '../display';
import { WorldSummaryPanel } from './simple/Hub';
import { CONV_ENABLED } from '../../engine/features';
import { useMemo, useState } from 'preact/hooks';
import { Briefcase, CalendarClock, ChevronRight, Globe2, Newspaper, Radio, Search, SlidersHorizontal, Store as StoreIcon, Zap } from 'lucide-preact';
import { COUNTRY_DEFS, COUNTRY_MAP, INDUSTRY_DEFS, INDUSTRY_MAP, MEDIA, MEDIA_SHORT, PHASE_NAME } from '../../engine/wx';
import type { CountryId, IndustryId, NewsCat } from '../../engine/wx/types';
import { flowOf, levelOf } from '../../engine/wx/flow/engine';
import { TPL_MAP } from '../../engine/wx/flow/templates';
import { FLOW_CAT_NAME, SEV_NAME, type ArchNews, type FlowCat, type Sev } from '../../engine/wx/flow/types';
import { FIRM_IND } from '../../engine/firm/industries';
import { CYCLE6_NAME, CYCLE6_ORDER, convRelated, cycle6, flowCatOf, holdingRelated, sevOf, type Cycle6 } from '../../engine/newsMeta';
import { Flag } from '../components/wx/Flag';
import { SECTOR_MAP } from '../../engine/data';
import type { NewsItem } from '../../engine/types';
import { game, hrefOf, navigate, rev } from '../store';
import { Empty, Modal } from '../components/common';
import { ImpactLine } from '../components/NewsImpact';
import { newsImpact } from '../../engine/newsImpact';
import { EconomyPanel } from './Dashboard';
import { cls, dayLabel } from '../format';

const KIND: Record<NewsItem['kind'], string> = { macro: '経済', sector: '業界', company: '企業', earnings: '決算', forecast: '予想', indicator: '指標', world: '国際' };
export const CAT_NAME: Record<NewsCat, string> = {
  world: '世界経済', policy: '金融政策', stocks: '株式市場', fx: '為替', commodity: '商品市場', earnings: '企業決算', tech: 'テクノロジー',
  realestate: '不動産', retail: '小売', trade: '国際貿易', govt: '国家政策', crisis: '経済危機',
};
const TONE_LABEL = { pos: 'プラス', neg: 'マイナス', neu: '中立' } as const;
const ago = (d: number, today: number) => (today - d <= 0 ? '本日' : `${today - d}日前`);

/** 指標の「市場予想／結果／差」 */
function DataLine({ d }: { d: NonNullable<NewsItem['data']> }) {
  const diff = d.act - d.fc;
  const dp = d.label.includes('変更') ? 2 : 1;
  const f = (v: number) => `${v > 0 && dp === 2 ? '+' : ''}${v.toFixed(dp)}${d.unit}`;
  return (
    <div class="news-data">
      <span class="sub">{d.label}</span>
      <span>市場予想 <b class="num">{f(d.fc)}</b></span>
      <span>結果 <b class="num">{f(d.act)}</b></span>
      <span>差 <b class={cls('num', Math.abs(diff) < 1e-9 ? '' : diff > 0 ? 'up' : 'down')}>{diff > 0 ? '+' : diff < 0 ? '−' : '±'}{Math.abs(diff).toFixed(dp)}{d.unit === '%' ? 'pt' : d.unit}</b></span>
    </div>
  );
}

/** 影響度（重要度5段階）の表示：●の数と色（プラス・マイナス・中立） */
export function SevMeter({ sev, tone, label = true }: { sev: Sev; tone: NewsItem['tone']; label?: boolean }) {
  return (
    <span class={cls('nw-sev', `t-${tone}`, `s${sev}`)} title={`影響度：${SEV_NAME[sev]}（${TONE_LABEL[tone]}）`}>
      <span class="dots" aria-hidden="true">{[1, 2, 3, 4, 5].map((i) => <i class={i <= sev ? 'on' : ''} />)}</span>
      {label && <span class="lab">{SEV_NAME[sev]}</span>}
      <span class="sr-only">影響度 {sev}／5、{TONE_LABEL[tone]}</span>
    </span>
  );
}

/** 関連銘柄：ニュースの対象企業と、関連産業の主な上場企業 */
function relatedStocks(n: NewsItem, limit = 6) {
  const out: { id: string; ticker: string; name: string; direct: boolean }[] = [];
  const seen = new Set<string>();
  for (const id of n.companies) { const c = game.company(id); if (c && c.status !== 'delisted' && !seen.has(id)) { seen.add(id); out.push({ id, ticker: c.ticker, name: c.name, direct: true }); } }
  const inds = new Set<string>(n.inds ?? []);
  if (inds.size) {
    const home = game.s.companies.filter((c) => c.status === 'listed' && c.ind && inds.has(c.ind) && !seen.has(c.id)).sort((a, b) => ((b.cty ? 0 : 1) - (a.cty ? 0 : 1)) || b.price * b.shares - a.price * a.shares);
    for (const c of home) { if (out.length >= limit) break; seen.add(c.id); out.push({ id: c.id, ticker: c.ticker, name: c.name, direct: false }); }
  }
  return out.slice(0, limit);
}

/** ニュースの詳細（発生背景・予想される影響・関連銘柄）。将来の値動きや結果を保証する情報は出さない */
export function NewsDetail({ n, onClose }: { n: NewsItem; onClose: () => void }) {
  const day = game.day;
  const sev = sevOf(n), cat = flowCatOf(n);
  const tpl = n.tpl ? TPL_MAP[n.tpl] : undefined;
  const flow = game.s.wx ? flowOf(game.s.wx) : undefined;
  const ev = n.ev && flow ? flow.events.find((e) => e.id === n.ev) : undefined;
  const lvl = ev && !ev.ended ? levelOf(ev, day) : 0;
  const stocks = relatedStocks(n);
  const im = newsImpact(n, (id) => game.company(id)?.ticker);
  // この出来事を受けて、すでに起きた動き（これから起きることは表示しない）
  const followed = n.ev && flow ? flow.events.filter((e) => e.from === n.ev).map((e) => TPL_MAP[e.t]?.name).filter(Boolean) : [];
  const possible = tpl?.chain?.map((l) => TPL_MAP[l.to]?.name).filter(Boolean) ?? [];
  const go = (path: string) => { onClose(); navigate(path); };
  return (
    <Modal title="ニュースの詳細" onClose={onClose} wide>
      <div class="nw-detail">
        <div class="nw-d-head">
          <div class="row wrap" style={{ gap: 8 }}>
            <SevMeter sev={sev} tone={n.tone} />
            <span class={cls('tag', cat === 'disaster' || n.cat === 'crisis' ? 'neg' : 'world')}>{FLOW_CAT_NAME[cat]}</span>
            <span class={cls('nw-dir', n.tone)}>{n.tone === 'pos' ? '▲ プラスの影響' : n.tone === 'neg' ? '▼ マイナスの影響' : '● 影響はまちまち'}</span>
            <span class="tiny sub">{dayLabel(n.day)}（{ago(n.day, day)}）</span>
          </div>
          <h3>{n.title}</h3>
        </div>
        <section>
          <h4>発生の背景</h4>
          {n.cause && <p class="small"><b>原因：</b>{n.cause}</p>}
          <p class="small sub">{n.body}</p>
          {n.parent && <p class="small"><span class="tag">連鎖</span> 「{n.parent}」を受けた動きです。</p>}
          {n.th !== undefined && <p class="small"><button class="btn sm" onClick={() => go(`/themes/c/${n.th}`)}>案件の経過を見る</button> <span class="tiny sub">予兆から決着まで同じ案件で追えます（架空の出来事）</span></p>}
          {n.geo !== undefined && <p class="small"><button class="btn sm" onClick={() => go(`/world/geo/e/${n.geo}`)}>世界情勢で経過を見る</button> <span class="tiny sub">ゲーム内の架空の出来事です</span></p>}
          {n.data && <DataLine d={n.data} />}
        </section>
        <section>
          <h4>今後予想される影響</h4>
          {n.impact ? (
            <div class="news-impact">
              <div><span class="tag">短期</span><span>{n.impact.short}</span></div>
              {n.impact.long && <div><span class="tag">中長期</span><span>{n.impact.long}</span></div>}
            </div>
          ) : <p class="small sub">このニュースに特別な影響の見通しはありません。</p>}
          {im && <div style={{ marginTop: 6 }}><ImpactLine im={im} /></div>}
          {possible.length > 0 && <p class="small" style={{ marginTop: 6 }}>この先、<b>{possible.slice(0, 4).join('・')}</b> などにつながる可能性があります（起きるかどうか、いつ起きるかは決まっていません）。</p>}
          {followed.length > 0 && <p class="small" style={{ marginTop: 4 }}>すでに起きた関連の動き：{[...new Set(followed)].join('、')}</p>}
          <p class="tiny mute" style={{ marginTop: 6 }}>影響の見通しは一般的な見方です。実際の株価・為替・物価の動きを保証するものではありません。</p>
        </section>
        {(n.dur || n.end) && (
          <section>
            <h4>影響の大きさと期間</h4>
            <div class="nw-facts">
              <div><span class="label">影響度</span><b>{SEV_NAME[sev]}（{sev}／5）</b></div>
              <div><span class="label">方向</span><b class={n.tone === 'pos' ? 'up' : n.tone === 'neg' ? 'down' : ''}>{TONE_LABEL[n.tone]}</b></div>
              {n.dur ? <div><span class="label">影響期間の目安</span><b>約{n.dur}日</b></div> : null}
              {ev ? <div><span class="label">現在の状況</span><b>{ev.ended || day - ev.day > ev.dur ? '影響は一巡' : lvl >= 0.95 ? '影響が最も強い時期' : day - ev.day < ev.dur * 0.3 ? '影響が広がっている' : '影響は和らぎつつある'}</b></div> : null}
              {n.end ? <div class="wide"><span class="label">終了条件</span><b>{n.end}</b></div> : null}
              {ev?.freq ? <div><span class="label">発生頻度の目安</span><b>{ev.freq >= 1 ? `年に約${ev.freq.toFixed(1)}回` : `約${Math.max(1, Math.round(1 / ev.freq))}年に1回`}</b></div> : null}
            </div>
          </section>
        )}
        {(stocks.length > 0 || n.countries?.length || n.inds?.length) && (
          <section>
            <h4>関連する銘柄・国・産業</h4>
            {stocks.length > 0 && (
              <div class="nw-stocks">
                {stocks.map((c) => (
                  <button class="nw-stock" onClick={() => go(`/stock/${c.id}`)} aria-label={`${c.name}の銘柄ページへ`}>
                    <span class="mono">{c.ticker}</span><span class="ellipsis">{c.name}</span>{game.s.holdings[c.id]?.shares ? <span class="tag gold">保有</span> : !c.direct ? <span class="tiny sub">関連産業</span> : null}<ChevronRight size={14} />
                  </button>
                ))}
              </div>
            )}
            <div class="news-meta" style={{ marginTop: 8 }}>
              {(n.countries ?? []).map((id) => <a class="news-cty" href={hrefOf(`/world/country/${id}`)} onClick={onClose}><Flag spec={COUNTRY_MAP[id].flag} size={13} />{COUNTRY_MAP[id].short}</a>)}
              {(n.inds ?? []).map((id) => <a class="news-ind" href={hrefOf(`/world/industry/${id}`)} onClick={onClose}>{INDUSTRY_MAP[id].name}</a>)}
              {CONV_ENABLED && convRelated(n) && <a class="news-ind" href={hrefOf('/conv/dashboard')} onClick={onClose}>コンビニ経営に関係</a>}
            </div>
          </section>
        )}
      </div>
    </Modal>
  );
}

export function NewsList({ items, compact }: { items: NewsItem[]; compact?: boolean }) {
  const day = game.day;
  const [open, setOpen] = useState<NewsItem | null>(null);
  return (
    <div>
      {items.map((n) => {
        const sev = sevOf(n);
        return (
          <article class={cls('news-item nw-item', sev >= 4 && 'big')} key={n.id}>
            <div class={cls('tone', n.tone, n.importance >= 3 && 'i3')} aria-hidden="true" />
            <div style={{ minWidth: 0 }}>
              <h4><button class="nw-title" onClick={() => setOpen(n)} aria-label={`${n.title}（詳細を開く）`}>{n.title}</button></h4>
              {(() => { const im = newsImpact(n, (id) => game.company(id)?.ticker); return im ? <ImpactLine im={im} compact={compact} /> : null; })()}
              {n.importance >= 2 && !compact && <p class="small sub nw-body">{n.body}</p>}
              {n.data && !compact && <DataLine d={n.data} />}
              <div class="news-meta">
                <SevMeter sev={sev} tone={n.tone} label={!compact} />
                <span class={cls('tag', n.cat === 'crisis' ? 'neg' : 'world')}>{n.fcat || n.cat ? FLOW_CAT_NAME[flowCatOf(n)] : KIND[n.kind]}</span>
                <span>{ago(n.day, day)}</span>
                {n.geo !== undefined && <a class="news-ind" href={hrefOf(`/world/geo/e/${n.geo}`)}>世界情勢</a>}
                {n.th !== undefined && <a class="news-ind" href={hrefOf(`/themes/c/${n.th}`)}>経済テーマ</a>}
                {n.ck !== undefined && <a class="news-ind" href={hrefOf(`/groups/deal/${n.ck}`)}>買収・再編</a>}
                {n.companies.map((id) => { const c = game.company(id); return c ? <span class="tk" role="link" tabIndex={0} onClick={() => navigate(`/stock/${id}`)} onKeyDown={(e) => e.key === 'Enter' && navigate(`/stock/${id}`)}>{c.ticker}</span> : null; })}
                {(n.countries ?? []).slice(0, compact ? 1 : 3).map((id) => <a class="news-cty" href={hrefOf(`/world/country/${id}`)}><Flag spec={COUNTRY_MAP[id].flag} size={13} />{COUNTRY_MAP[id].short}</a>)}
                {n.inds?.length ? n.inds.slice(0, compact ? 1 : 2).map((id) => <a class="news-ind" href={hrefOf(`/world/industry/${id}`)}>{INDUSTRY_MAP[id].name}</a>) : n.sectors.slice(0, compact ? 1 : 2).map((s) => <span>{SECTOR_MAP[s].name}</span>)}
              </div>
            </div>
          </article>
        );
      })}
      {open && <NewsDetail n={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** 国別の景気サイクル（6段階）。国ごとに違う局面にいることが分かる */
function CyclePanel() {
  rev.value;
  const w = game.s.wx;
  if (!w) return null;
  const by: Record<Cycle6, CountryId[]> = { recovery: [], boom: [], overheat: [], slowdown: [], slump: [], crisis: [] };
  for (const c of w.countries) by[cycle6(c.phase)].push(c.id);
  return (
    <section class="panel">
      <div class="panel-head"><h2><Globe2 />各国の景気サイクル</h2></div>
      <div class="panel-body nw-cycle">
        {CYCLE6_ORDER.map((k) => (
          <div class={cls('row', `c-${k}`)}>
            <span class="lab">{CYCLE6_NAME[k]}</span>
            <span class="n num">{by[k].length}</span>
            <span class="flags">{by[k].map((id) => <a href={hrefOf(`/world/country/${id}`)} title={`${COUNTRY_MAP[id].short}：${PHASE_NAME[w.countries.find((c) => c.id === id)!.phase]}`}><Flag spec={COUNTRY_MAP[id].flag} size={14} /></a>)}</span>
          </div>
        ))}
        <p class="tiny mute" style={{ marginTop: 6 }}>景気は 回復 → 好景気 → 過熱 → 後退 → 不景気（→ 危機）と巡ります。国ごとに時期がずれます。</p>
      </div>
    </section>
  );
}

type Tab = 'latest' | 'top' | 'mine' | 'conv' | 'search';
const TABS: { id: Tab; label: string; icon: typeof Newspaper }[] = [
  { id: 'latest', label: '最新', icon: Newspaper }, { id: 'top', label: '重要', icon: Zap }, { id: 'mine', label: '保有資産', icon: Briefcase },
  { id: 'conv', label: '自社事業', icon: StoreIcon }, { id: 'search', label: '過去検索', icon: Search },
];

/** 画面を離れても選んだタブと絞り込みを覚えておく（戻ったときに選び直さなくてよいように） */
const memo: { tab: Tab; cat: 'all' | 'home' | FlowCat; minSev: 0 | Sev; cty: '' | CountryId; ind: '' | IndustryId; q: string } = { tab: 'latest', cat: 'all', minSev: 0, cty: '', ind: '', q: '' };

/** 自社事業（コンビニ・経営する会社）に関係するニュース */
function bizRelated(n: NewsItem): boolean {
  if (convRelated(n)) return true;
  const fs = game.firm?.active() ?? [];
  if (!fs.length) return false;
  for (const f of fs) {
    if (f.listing.cid && n.companies.includes(f.listing.cid)) return true;
    for (const sg of f.segs) { const d = FIRM_IND[sg.ind]; if (n.sectors.includes(d.sector) || n.inds?.includes(d.wx)) return true; }
  }
  return false;
}

export function NewsPage() {
  rev.value;
  const [tab, setTab0] = useState<Tab>(memo.tab);
  const [cat, setCat0] = useState<'all' | 'home' | FlowCat>(memo.cat);
  const [minSev, setMinSev0] = useState<0 | Sev>(memo.minSev);
  const [cty, setCty0] = useState<'' | CountryId>(memo.cty);
  const [ind, setInd0] = useState<'' | IndustryId>(memo.ind);
  const [q, setQ0] = useState(memo.q);
  const setTab = (v: Tab) => { memo.tab = v; setTab0(v); };
  const setCat = (v: typeof cat) => { memo.cat = v; setCat0(v); };
  const setMinSev = (v: 0 | Sev) => { memo.minSev = v; setMinSev0(v); };
  const setCty = (v: '' | CountryId) => { memo.cty = v; setCty0(v); };
  const setInd = (v: '' | IndustryId) => { memo.ind = v; setInd0(v); };
  const setQ = (v: string) => { memo.q = v; setQ0(v); };
  const [showFilter, setShowFilter] = useState(false);
  const [limit, setLimit] = useState(40);
  const [open, setOpen] = useState<NewsItem | null>(null);
  const s = game.s;
  const day = game.day;
  const held = useMemo(() => {
    const ids = new Set(Object.keys(s.holdings).filter((id) => s.holdings[id].shares > 0));
    const inds = new Set<string>(), sectors = new Set<string>(), countries = new Set<string>();
    for (const id of ids) { const c = game.company(id); if (!c) continue; if (c.ind) inds.add(c.ind); sectors.add(c.sector); countries.add(c.cty ?? 'mizuho'); }
    return { ids, inds, sectors, countries };
  }, [rev.value, tab]);
  const hasConv = s.conv.stores.length > 0 || (game.firm?.active().length ?? 0) > 0;
  const breaking = s.news.filter((n) => sevOf(n) >= 4 && day - n.day <= 3).slice(0, 3);
  let items = s.news;
  if (tab === 'top') items = items.filter((n) => sevOf(n) >= 3);
  else if (tab === 'mine') items = items.filter((n) => holdingRelated(n, held));
  else if (tab === 'conv') items = items.filter(bizRelated);
  if (cat === 'home') items = items.filter((n) => !n.countries?.length || n.countries.includes('mizuho'));
  else if (cat !== 'all') items = items.filter((n) => flowCatOf(n) === cat);
  if (minSev) items = items.filter((n) => sevOf(n) >= minSev);
  if (cty) items = items.filter((n) => n.countries?.includes(cty) || (cty === 'mizuho' && !n.countries?.length && !n.cat));
  if (ind) items = items.filter((n) => n.inds?.includes(ind) || n.sectors.includes(INDUSTRY_MAP[ind].sector));
  const kw = q.trim();
  if (kw && tab !== 'search') items = items.filter((n) => n.title.includes(kw) || n.body.includes(kw));
  // 過去ニュース（見出しだけ保存）も含めた検索
  const arch: ArchNews[] = tab === 'search' && s.wx ? flowOf(s.wx)?.arch ?? [] : [];
  const archHits = tab === 'search' ? arch.filter((a) => (!kw || a[2].includes(kw)) && (cat === 'all' || cat === 'home' ? cat === 'all' || !a[6] || a[6] === 'mizuho' : a[3] === cat) && (!minSev || a[4] >= minSev) && (!cty || a[6] === cty)).reverse() : [];
  if (tab === 'search' && kw) items = items.filter((n) => n.title.includes(kw) || n.body.includes(kw));
  const filtered = cat !== 'all' || minSev > 0 || cty !== '' || ind !== '' || kw !== '';
  const reset = () => { setCat('all'); setMinSev(0); setCty(''); setInd(''); setQ(''); };
  const empty = tab === 'mine' && held.ids.size === 0 ? '株式を保有すると、その銘柄・産業・国に関係するニュースがここに集まります。'
    : tab === 'conv' && !hasConv ? (CONV_ENABLED ? '経営している会社・コンビニに関係するニュースはまだありません（会社を作るか出店すると、その業界のニュースが集まります）。' : '経営している会社に関係するニュースはまだありません（会社を作ると、その業界のニュースが集まります）。')
    : '該当するニュースはありません。';
  return (
    <div class="stack nw">
      <div class="news-mast">
        <div class="nm-brand"><span class="nm-short">{MEDIA_SHORT}</span><span class="nm-name">{MEDIA}</span></div>
        <div class="nm-sub"><span>{dayLabel(day)}</span><span>経済ニュース</span><span class="hide-sm">見出しをタップすると、背景・予想される影響・関連銘柄を確認できます</span></div>
      </div>
      {isSimple() && <WorldSummaryPanel max={3} link />}
      {breaking.length > 0 && (
        <div class="nw-breaking" role="region" aria-label="速報">
          <span class="nw-live"><Radio size={13} />速報</span>
          <div class="nw-b-list">
            {breaking.map((n) => (
              <button class={cls('nw-b', n.tone)} onClick={() => setOpen(n)}>
                <SevMeter sev={sevOf(n)} tone={n.tone} label={false} /><span class="t">{n.title}</span><span class="tiny sub">{ago(n.day, day)}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <div class="grid g-12">
        <section class="panel span-8">
          <div class="nw-tabs" role="tablist" aria-label="ニュースの種類">
            {TABS.map((t) => <button role="tab" aria-selected={tab === t.id} class={cls(tab === t.id && 'on')} onClick={() => { setTab(t.id); setLimit(40); }}><t.icon size={15} /><span>{t.label}</span></button>)}
          </div>
          <div class="nw-tools">
            <label class="nw-search"><Search size={15} /><input type="search" class="input" value={q} placeholder={tab === 'search' ? '過去のニュースを検索（例：原油、利上げ、台風）' : '見出し・本文で絞り込む'} onInput={(e) => setQ((e.target as HTMLInputElement).value)} aria-label="ニュースを検索" /></label>
            <button class={cls('btn sm', (showFilter || filtered) && 'on')} onClick={() => setShowFilter(!showFilter)} aria-expanded={showFilter}><SlidersHorizontal size={14} />絞り込み{filtered ? '中' : ''}</button>
          </div>
          {showFilter && (
            <div class="nw-filter">
              <div class="chips" role="group" aria-label="カテゴリー">
                {([['all', 'すべて'], ['home', '国内'], ...(Object.keys(FLOW_CAT_NAME) as FlowCat[]).map((c) => [c, FLOW_CAT_NAME[c]])] as [typeof cat, string][]).map(([k, l]) => (
                  <button class={cls('chip', cat === k && 'on')} onClick={() => setCat(k)} aria-pressed={cat === k}>{l}</button>
                ))}
              </div>
              <div class="nw-selects">
                <label><span class="tiny sub">影響度</span>
                  <select class="input" value={minSev} onChange={(e) => setMinSev(Number(e.currentTarget.value) as 0 | Sev)}>
                    <option value={0}>すべて</option>{([2, 3, 4, 5] as Sev[]).map((v) => <option value={v}>{SEV_NAME[v]}以上</option>)}
                  </select></label>
                <label><span class="tiny sub">国</span>
                  <select class="input" value={cty} onChange={(e) => setCty(e.currentTarget.value as '' | CountryId)}>
                    <option value="">すべての国</option>{COUNTRY_DEFS.map((d) => <option value={d.id}>{d.short}</option>)}
                  </select></label>
                <label><span class="tiny sub">業界</span>
                  <select class="input" value={ind} onChange={(e) => setInd(e.currentTarget.value as '' | IndustryId)} disabled={tab === 'search'}>
                    <option value="">すべての業界</option>{INDUSTRY_DEFS.map((d) => <option value={d.id}>{d.name}</option>)}
                  </select></label>
                {filtered && <button class="btn sm" onClick={reset}>条件を消す</button>}
              </div>
            </div>
          )}
          <div class="nw-count tiny sub">
            {tab === 'search' ? `直近 ${items.length}件・過去 ${archHits.length}件` : `${items.length}件`}
            {tab === 'mine' && held.ids.size > 0 && '（保有銘柄・同じ産業・保有銘柄の国に関係するニュース）'}
            {tab === 'conv' && (CONV_ENABLED ? '（経営している会社の業界・コンビニの売上や経費に関係するニュース）' : '（経営している会社の業界に関係するニュース）')}
          </div>
          {items.length ? <NewsList items={items.slice(0, limit)} /> : tab !== 'search' || !archHits.length ? <Empty>{empty}</Empty> : null}
          {items.length > limit && <div class="nw-more"><button class="btn" onClick={() => setLimit(limit + 40)}>さらに表示（残り{items.length - limit}件）</button></div>}
          {tab === 'search' && archHits.length > 0 && (
            <div class="nw-arch">
              <div class="nw-arch-head small sub">過去のニュース（見出しのみ保存）</div>
              {archHits.slice(0, limit * 2).map((a) => (
                <div class="nw-arch-row" key={a[0]}>
                  <SevMeter sev={a[4]} tone={a[5] === 1 ? 'pos' : a[5] === 2 ? 'neg' : 'neu'} label={false} />
                  <span class="t">{a[2]}</span>
                  <span class="tiny sub m">{FLOW_CAT_NAME[a[3]]}{a[6] ? `・${COUNTRY_MAP[a[6]].short}` : ''}・{dayLabel(a[1])}</span>
                </div>
              ))}
              {archHits.length > limit * 2 && <div class="nw-more"><button class="btn" onClick={() => setLimit(limit + 40)}>さらに表示</button></div>}
            </div>
          )}
          <p class="tiny mute panel-body" style={{ borderTop: '1px solid var(--line)' }}>●の数は影響度（日常ニュース〜歴史的の5段階）、色はプラス（緑）・マイナス（赤）です。「短期・中長期」の影響は一般的な見方で、実際の値動きを保証するものではありません。</p>
        </section>
        <div class="span-4 stack">
          <EconomyPanel />
          <CyclePanel />
          <section class="panel">
            <div class="panel-head"><h2><CalendarClock />決算予定</h2></div>
            <table class="t"><tbody>
              {s.companies.filter((c) => c.status === 'listed').sort((a, b) => a.earningsDay - b.earningsDay).slice(0, 8).map((c) => (
                <tr class="click" onClick={() => navigate(`/stock/${c.id}`)}>
                  <td class="mono small">{c.ticker}</td>
                  <td class="small sub ellipsis" style={{ maxWidth: 140 }}>{c.name}</td>
                  <td class="num small">{c.consensusEps !== undefined ? `予想 ${c.consensusEps.toFixed(1)}` : ''}</td>
                  <td class="num small sub">あと{Math.max(0, c.earningsDay - day)}日</td>
                </tr>
              ))}
            </tbody></table>
          </section>
        </div>
      </div>
      {open && <NewsDetail n={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
