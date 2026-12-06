// 「その他」：すべての機能の一覧と検索（目的の機能が見つからないときの入口）
import { useState } from 'preact/hooks';
import { Search, ChevronRight, Sun, Moon, SunMoon } from 'lucide-preact';
import { hrefOf, rev, settings, setSettings } from '../store';
import { cls } from '../format';
import { ALL_ITEMS, NAV_GROUPS, SECTIONS } from '../nav';

export function MorePage() {
  rev.value;
  const [q, setQ] = useState('');
  const key = q.trim();
  const hits = key ? ALL_ITEMS.filter((it) => (it.label + (it.desc ?? '') + it.group).includes(key)) : [];
  const th = settings.value.theme ?? 'light';
  const secLabel = (id: string) => SECTIONS.find((x) => x.id === id)?.label ?? '';
  return (
    <div class="stack more">
      <div class="page-head"><div><h1>その他・すべての機能</h1><p>キャリア・娯楽・記録・設定と、全機能の検索</p></div></div>
      <label class="more-search">
        <Search />
        <input class="input" type="search" placeholder="機能を探す（例：積立、配当、起業、為替）" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} aria-label="機能を探す" />
      </label>
      {key ? (
        <section class="panel">
          <div class="panel-head"><h2>「{key}」の検索結果 {hits.length}件</h2></div>
          {hits.length ? <ul class="more-list">{hits.map((it) => <li><a href={hrefOf(it.path)}><it.icon /><span><b>{it.label}</b><small class="sub">{it.group}{it.desc ? `・${it.desc}` : ''}</small></span><ChevronRight /></a></li>)}</ul>
            : <p class="panel-body small sub">見つかりませんでした。別の言葉で探してみてください。</p>}
        </section>
      ) : (
        <>
          {NAV_GROUPS.filter((g) => g.section === 'more').map((g) => (
            <section class="panel">
              <div class="panel-head"><h2>{g.label}</h2></div>
              <ul class="more-list">{g.items.map((it) => <li><a href={hrefOf(it.path)}><it.icon /><span><b>{it.label}</b>{it.desc && <small class="sub">{it.desc}</small>}</span><ChevronRight /></a></li>)}</ul>
            </section>
          ))}
          <section class="panel">
            <div class="panel-head"><h2>画面のテーマ</h2></div>
            <div class="panel-body">
              <div class="seg more-theme" role="group" aria-label="画面のテーマ">
                {([['light', 'ライト', Sun], ['dark', 'ダーク', Moon], ['auto', '端末に合わせる', SunMoon]] as const).map(([k, l, I]) => <button class={cls(th === k && 'on')} aria-pressed={th === k} onClick={() => setSettings({ theme: k })}><I />{l}</button>)}
              </div>
            </div>
          </section>
          <section class="panel">
            <div class="panel-head"><h2>ほかの分類</h2></div>
            <ul class="more-list">
              {NAV_GROUPS.filter((g) => g.section !== 'more').map((g) => (
                <li><a href={hrefOf(g.items[0].path)}><GIcon I={g.items[0].icon} /><span><b>{g.label}</b><small class="sub">{secLabel(g.section)}・{g.items.filter((x) => !x.sub).map((x) => x.label).join('・')}</small></span><ChevronRight /></a></li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}

function GIcon({ I }: { I: any }) { return <I />; }
