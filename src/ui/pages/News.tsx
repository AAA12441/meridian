import { useState } from 'preact/hooks';
import { CalendarClock, Newspaper } from 'lucide-preact';
import { COUNTRY_MAP, INDUSTRY_MAP, MEDIA, MEDIA_SHORT } from '../../engine/wx';
import type { NewsCat } from '../../engine/wx/types';
import { Flag } from '../components/wx/Flag';
import { SECTOR_MAP } from '../../engine/data';
import type { NewsItem } from '../../engine/types';
import { game, hrefOf, navigate, rev } from '../store';
import { Empty } from '../components/common';
import { ImpactLine } from '../components/NewsImpact';
import { newsImpact } from '../../engine/newsImpact';
import { EconomyPanel } from './Dashboard';
import { cls, dayLabel } from '../format';

const KIND: Record<NewsItem['kind'], string> = { macro: '経済', sector: '業界', company: '企業', earnings: '決算', forecast: '予想', indicator: '指標', world: '国際' };
export const CAT_NAME: Record<NewsCat, string> = {
  world: '世界経済', policy: '金融政策', stocks: '株式市場', fx: '為替', commodity: '商品市場', earnings: '企業決算', tech: 'テクノロジー',
  realestate: '不動産', retail: '小売', trade: '国際貿易', govt: '国家政策', crisis: '経済危機',
};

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

export function NewsList({ items, compact }: { items: NewsItem[]; compact?: boolean }) {
  const day = game.day;
  return (
    <div>
      {items.map((n) => (
        <article class="news-item" key={n.id}>
          <div class={cls('tone', n.tone, n.importance >= 3 && 'i3')} aria-hidden="true" />
          <div style={{ minWidth: 0 }}>
            {(() => {
              // 銘柄のニュースは見出しをタップしてその銘柄の詳細へ
              const co = n.companies.map((id) => game.company(id)).find((c) => c);
              return <h4>{co ? <a class="news-link" href={hrefOf(`/stock/${co.id}`)} title={`${co.ticker}の詳細を見る`}>{n.title}</a> : n.title}</h4>;
            })()}
            {(() => { const im = newsImpact(n, (id) => game.company(id)?.ticker); return im ? <ImpactLine im={im} compact={compact} /> : null; })()}
            {n.importance >= 2 && !compact && <p class="small sub" style={{ marginTop: 2 }}>{n.body}</p>}
            {n.data && !compact && <DataLine d={n.data} />}
            {n.impact && !compact && (
              <div class="news-impact">
                <div><span class="tag">短期</span><span>{n.impact.short}</span></div>
                {n.impact.long && <div><span class="tag">中長期</span><span>{n.impact.long}</span></div>}
              </div>
            )}
            <div class="news-meta">
              {n.cat ? <span class={cls('tag', n.cat === 'crisis' ? 'neg' : 'world')}>{CAT_NAME[n.cat]}</span> : <span class={cls('tag', n.kind === 'forecast' && 'gold', n.kind === 'world' && 'world')}>{KIND[n.kind]}</span>}
              {n.importance >= 3 && <span class="tag gold">重要</span>}
              <span>{day - n.day === 0 ? '本日' : `${day - n.day}日前`}</span>
              {n.companies.map((id) => { const c = game.company(id); return c ? <span class="tk" role="link" tabIndex={0} onClick={() => navigate(`/stock/${id}`)} onKeyDown={(e) => e.key === 'Enter' && navigate(`/stock/${id}`)}>{c.ticker}</span> : null; })}
              {(n.countries ?? []).slice(0, compact ? 2 : 4).map((id) => <a class="news-cty" href={hrefOf(`/world/country/${id}`)}><Flag spec={COUNTRY_MAP[id].flag} size={13} />{COUNTRY_MAP[id].short}</a>)}
              {n.inds?.length ? n.inds.slice(0, compact ? 1 : 3).map((id) => <a class="news-ind" href={hrefOf(`/world/industry/${id}`)}>{INDUSTRY_MAP[id].name}</a>) : n.sectors.slice(0, 2).map((s) => <span>{SECTOR_MAP[s].name}</span>)}
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}

export function NewsPage() {
  rev.value;
  const [kind, setKind] = useState<'all' | 'important' | 'home' | NewsCat>('all');
  let items = game.s.news;
  if (kind === 'important') items = items.filter((n) => n.importance >= 2);
  else if (kind === 'home') items = items.filter((n) => !n.cat);
  else if (kind !== 'all') items = items.filter((n) => n.cat === kind);
  const cats = (Object.keys(CAT_NAME) as NewsCat[]);
  return (
    <div class="stack">
      <div class="news-mast">
        <div class="nm-brand"><span class="nm-short">{MEDIA_SHORT}</span><span class="nm-name">{MEDIA}</span></div>
        <div class="nm-sub"><span>{dayLabel(game.day)}</span><span>経済ニュース</span><span class="hide-sm">ニュースは株価・為替・セクターに影響します。「↑↓」は株価への影響の見込み（目安）です</span></div>
      </div>
      <div class="grid g-12">
        <section class="panel span-8">
          <div class="panel-head"><h2><Newspaper />ニュース一覧</h2><span class="tiny sub">{items.length}件</span></div>
          <div class="panel-body" style={{ borderBottom: '1px solid var(--line)' }}>
            <div class="chips">
              {([['all', 'すべて'], ['important', '重要のみ'], ['home', '国内'], ...cats.map((c) => [c, CAT_NAME[c]])] as [typeof kind, string][]).map(([k, l]) => (
                <button class={cls('chip', kind === k && 'on')} onClick={() => setKind(k)} aria-pressed={kind === k}>{l}</button>
              ))}
            </div>
          </div>
          {items.length ? <NewsList items={items.slice(0, 80)} /> : <Empty>該当するニュースはありません。</Empty>}
          <p class="tiny mute panel-body" style={{ borderTop: '1px solid var(--line)' }}>「短期・中長期」の影響は一般的な見方であり、実際の値動きを保証するものではありません。</p>
        </section>
        <div class="span-4 stack">
          <EconomyPanel />
          <section class="panel">
            <div class="panel-head"><h2><CalendarClock />決算予定</h2></div>
            <table class="t"><tbody>
              {game.s.companies.filter((c) => c.status === 'listed').sort((a, b) => a.earningsDay - b.earningsDay).slice(0, 8).map((c) => (
                <tr class="click" onClick={() => navigate(`/stock/${c.id}`)}>
                  <td class="mono small">{c.ticker}</td>
                  <td class="small sub ellipsis" style={{ maxWidth: 140 }}>{c.name}</td>
                  <td class="num small">{c.consensusEps !== undefined ? `予想 ${c.consensusEps.toFixed(1)}` : ''}</td>
                  <td class="num small sub">あと{Math.max(0, c.earningsDay - game.day)}日</td>
                </tr>
              ))}
            </tbody></table>
          </section>
        </div>
      </div>
    </div>
  );
}
