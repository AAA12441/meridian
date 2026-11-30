import { useState } from 'preact/hooks';
import { CalendarClock, Newspaper } from 'lucide-preact';
import { SECTOR_MAP } from '../../engine/data';
import type { NewsItem } from '../../engine/types';
import { game, navigate, rev } from '../store';
import { Empty } from '../components/common';
import { EconomyPanel } from './Dashboard';
import { cls, dayLabel } from '../format';

const KIND: Record<NewsItem['kind'], string> = { macro: '経済', sector: '業界', company: '企業', earnings: '決算', forecast: '予想', indicator: '指標', world: '国際' };

export function NewsList({ items }: { items: NewsItem[] }) {
  const day = game.day;
  return (
    <div>
      {items.map((n) => (
        <article class="news-item" key={n.id}>
          <div class={cls('tone', n.tone, n.importance >= 3 && 'i3')} aria-hidden="true" />
          <div style={{ minWidth: 0 }}>
            <h4>{n.title}</h4>
            {n.importance >= 2 && <p class="small sub" style={{ marginTop: 2 }}>{n.body}</p>}
            <div class="news-meta">
              <span class={cls('tag', n.kind === 'forecast' && 'gold', n.kind === 'world' && 'world')}>{KIND[n.kind]}</span>
              {n.importance >= 3 && <span class="tag gold">重要</span>}
              <span>{day - n.day === 0 ? '本日' : `${day - n.day}日前`}</span>
              {n.companies.map((id) => { const c = game.company(id); return c ? <span class="tk" role="link" tabIndex={0} onClick={() => navigate(`/stock/${id}`)} onKeyDown={(e) => e.key === 'Enter' && navigate(`/stock/${id}`)}>{c.ticker}</span> : null; })}
              {n.sectors.slice(0, 2).map((s) => <span>{SECTOR_MAP[s].name}</span>)}
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}

export function NewsPage() {
  rev.value;
  const [kind, setKind] = useState<'all' | NewsItem['kind'] | 'important'>('all');
  let items = game.s.news;
  if (kind === 'important') items = items.filter((n) => n.importance >= 2);
  else if (kind !== 'all') items = items.filter((n) => n.kind === kind);
  return (
    <div class="stack">
      <div class="page-head"><div><h1>経済ニュース</h1><p>{dayLabel(game.day)}・ニュースは株価とセクターに実際に影響します。予想と結果の差が値動きの鍵です</p></div></div>
      <div class="grid g-12">
        <section class="panel span-8">
          <div class="panel-head"><h2><Newspaper />ニュース一覧</h2><span class="tiny sub">{items.length}件</span></div>
          <div class="panel-body" style={{ borderBottom: '1px solid var(--line)' }}>
            <div class="chips">
              {([['all', 'すべて'], ['important', '重要のみ'], ['macro', '経済'], ['world', '国際'], ['indicator', '指標'], ['forecast', '市場予想'], ['earnings', '決算'], ['sector', '業界'], ['company', '企業']] as [typeof kind, string][]).map(([k, l]) => (
                <button class={cls('chip', kind === k && 'on')} onClick={() => setKind(k)} aria-pressed={kind === k}>{l}</button>
              ))}
            </div>
          </div>
          {items.length ? <NewsList items={items.slice(0, 80)} /> : <Empty>該当するニュースはありません。</Empty>}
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
