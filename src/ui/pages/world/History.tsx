// 世界経済史：年ごとのタイムライン
import { useState } from 'preact/hooks';
import { Activity, AlertTriangle, Cpu, Crown, Flag as FlagIcon, Gem, Handshake, Landmark, Rocket, ScrollText, Sparkles, TrendingDown, Zap } from 'lucide-preact';
import type { HistoryEntry } from '../../../engine/wx/types';
import { INDUSTRY_MAP } from '../../../engine/wx';
import { game, hrefOf, rev } from '../../store';
import { cls, gameDate } from '../../format';
import { Empty } from '../../components/common';
import { CountryLink } from '../../components/wx/util';

export const HIST_KIND: Record<HistoryEntry['kind'], { name: string; icon: any }> = {
  crisis: { name: '危機', icon: AlertTriangle }, cycle: { name: '景気', icon: Activity }, country: { name: '国家', icon: FlagIcon }, tech: { name: '技術・産業', icon: Cpu },
  ipo: { name: '上場', icon: Rocket }, bankrupt: { name: '破綻', icon: TrendingDown }, merger: { name: '買収・合併', icon: Handshake }, record: { name: '記録', icon: Crown },
  bubble: { name: 'バブル', icon: Sparkles }, rate: { name: '金融政策', icon: Landmark }, commodity: { name: '資源', icon: Gem }, policy: { name: '政策', icon: ScrollText }, event: { name: '出来事', icon: Zap },
};

export function HistoryPage() {
  rev.value;
  const all = game.wx.w.history;
  const [kind, setKind] = useState<HistoryEntry['kind'] | 'all'>('all');
  const [limit, setLimit] = useState(4);
  const kinds = [...new Set(all.map((h) => h.kind))];
  const list = (kind === 'all' ? all : all.filter((h) => h.kind === kind)).slice().reverse();
  const byYear = new Map<number, HistoryEntry[]>();
  for (const h of list) { const y = Math.floor(h.d / 240) + 1; const a = byYear.get(y) ?? []; a.push(h); byYear.set(y, a); }
  const years = [...byYear.keys()].sort((a, b) => b - a);
  return (
    <>
      <div class="page-head"><div><h1>世界経済史</h1><p>景気の転換・危機・バブル・金融政策・技術革新など、この世界で起きた出来事の記録（{all.length}件）</p></div></div>
      <div class="chips">
        <button class={cls('chip', kind === 'all' && 'on')} onClick={() => setKind('all')} aria-pressed={kind === 'all'}>すべて</button>
        {kinds.map((k) => { const K = HIST_KIND[k]; return <button class={cls('chip wx-chip', kind === k && 'on')} onClick={() => setKind(k)} aria-pressed={kind === k}><K.icon />{K.name}（{all.filter((h) => h.kind === k).length}）</button>; })}
      </div>
      {!list.length ? <section class="panel"><Empty>まだ記録はありません。時間が進むと、景気の転換や大きな出来事がここに残ります。</Empty></section> : (
        <div class="stack">
          {years.slice(0, limit).map((y) => (
            <section class="panel">
              <div class="panel-head"><h2>{y}年目</h2><span class="tiny sub">{byYear.get(y)!.length}件</span></div>
              <ol class="wx-tl">
                {byYear.get(y)!.map((h) => {
                  const K = HIST_KIND[h.kind];
                  const g = gameDate(h.d);
                  return (
                    <li class={h.tone}>
                      <span class="d num">{g.month}月{g.dom}日</span>
                      <span class="ic" aria-label={K.name}><K.icon /></span>
                      <span class="tx">
                        <span>{h.text}</span>
                        <span class="meta">
                          <span class="tag">{K.name}</span>
                          {h.country && <CountryLink id={h.country} size={13} />}
                          {h.ind && <a class="tiny sub" href={hrefOf(`/world/industry/${h.ind}`)}>{INDUSTRY_MAP[h.ind].name}</a>}
                          {h.company && game.company(h.company) && <a class="tiny mono sub" href={hrefOf(`/stock/${h.company}`)}>{game.company(h.company)!.ticker}</a>}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
          {years.length > limit && <button class="btn ghost" onClick={() => setLimit(limit + 4)}>さらに古い記録を表示</button>}
        </div>
      )}
    </>
  );
}
