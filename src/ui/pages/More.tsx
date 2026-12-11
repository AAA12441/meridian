// 「その他」：キャリア・娯楽・記録・設定と、ほかの分類をタイルで選ぶ。全機能の検索つき
import { MuteButton } from '../components/audio';
import { useState } from 'preact/hooks';
import { Search, Sun, Moon, SunMoon } from 'lucide-preact';
import { game, rev, settings, setSettings, decisionsAll } from '../store';
import { cls, shortYen, signedYen, tone } from '../format';
import { ALL_ITEMS, NAV_GROUPS, SECTIONS, type NavItem } from '../nav';
import { TileGrid, type TileItem } from '../components/Tiles';

/** タイルに出す必要最低限の数値（ない機能は空） */
function tileValue(path: string): Pick<TileItem, 'value' | 'valueTone' | 'badge' | 'badgeLv'> {
  const g = game, s = g.s;
  switch (path) {
    case '/career': {
      const n = decisionsAll.value.filter((d) => d.cat === 'career').length;
      const job = g.career.st.job;
      return { value: job ? `月給 ${shortYen(g.career.monthlyPay())}` : g.career.st.mode === 'freelance' ? 'フリーランス' : '求職中', badge: n, badgeLv: 'urgent' };
    }
    case '/learn': { const n = g.career.st.courses.length; return { value: n ? `受講中 ${n}` : '講座・資格' }; }
    case '/career/pay': return { value: '給与明細' };
    case '/casino': { const v = Math.round(s.stats.casinoNet); return { value: signedYen(v), valueTone: tone(v) as TileItem['valueTone'] }; }
    case '/lottery': { const st = g.lottery.stats(); return st.unclaimed > 0 ? { value: '未受取あり', badge: 1 } : { value: signedYen(Math.round(st.net)), valueTone: tone(st.net) as TileItem['valueTone'] }; }
    case '/racing': { const st = g.racing.stats(); return st.open > 0 ? { value: `結果待ち ${shortYen(st.open)}` } : { value: signedYen(Math.round(st.net)), valueTone: tone(st.net) as TileItem['valueTone'] }; }
    case '/achievements': return { value: `${Object.keys(s.achievements).filter((k) => !k.startsWith('__')).length}件を解除` };
    case '/settings': return { value: 'セーブ・表示' };
    case '/help': return { value: '遊び方' };
  }
  return {};
}
const toTile = (it: NavItem & { group?: string }): TileItem => ({ id: it.path, icon: it.icon, label: it.label, go: it.path, ...tileValue(it.path) });

export function MorePage() {
  rev.value;
  const [q, setQ] = useState('');
  const key = q.trim();
  const hits = key ? ALL_ITEMS.filter((it) => (it.label + (it.desc ?? '') + it.group).includes(key)) : [];
  const th = settings.value.theme ?? 'light';
  const ui = settings.value.ui ?? 'classic';
  const secLabel = (id: string) => SECTIONS.find((x) => x.id === id)?.label ?? '';
  return (
    <div class="stack more">
      <div class="page-head"><div><h1>その他</h1><p>キャリア・娯楽・記録・設定と、全機能の検索</p></div></div>
      <label class="more-search">
        <Search />
        <input class="input" type="search" placeholder="機能を探す（例：積立、配当、起業、為替）" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} aria-label="機能を探す" />
      </label>
      {key ? (
        <section class="more-sec">
          <h2 class="more-h">「{key}」の検索結果 {hits.length}件</h2>
          {hits.length ? <TileGrid label="検索結果" items={hits.map(toTile)} /> : <p class="small sub">見つかりませんでした。別の言葉で探してみてください。</p>}
        </section>
      ) : (
        <>
          {NAV_GROUPS.filter((g) => g.section === 'more').map((g) => (
            <section class="more-sec">
              <h2 class="more-h">{g.label}</h2>
              <TileGrid label={g.label} items={g.items.map(toTile)} />
            </section>
          ))}
          <section class="more-sec">
            <h2 class="more-h">ほかの分類</h2>
            <TileGrid label="ほかの分類" items={NAV_GROUPS.filter((g) => g.section !== 'more').map((g) => ({ id: g.id, icon: g.items[0].icon, label: g.label, value: secLabel(g.section), go: g.items[0].path }))} />
          </section>
          <section class="panel">
            <div class="panel-head"><h2>画面のデザインとテーマ</h2><span class="row" style={{ gap: 6 }}><span class="small sub">サウンド</span><MuteButton /></span></div>
            <div class="panel-body">
              <div class="seg more-theme" role="group" aria-label="画面のデザイン" style={{ marginBottom: 8 }}>
                {([['classic', 'クラシック'], ['premium', 'プレミアム（新）']] as const).map(([k, l]) => <button class={cls(ui === k && 'on')} aria-pressed={ui === k} onClick={() => setSettings({ ui: k })}>{l}</button>)}
              </div>
              {ui === 'classic' && <div class="seg more-theme" role="group" aria-label="画面のテーマ">
                {([['light', 'ライト', Sun], ['dark', 'ダーク', Moon], ['auto', '端末に合わせる', SunMoon]] as const).map(([k, l, I]) => <button class={cls(th === k && 'on')} aria-pressed={th === k} onClick={() => setSettings({ theme: k })}><I />{l}</button>)}
              </div>}
            </div>
          </section>
        </>
      )}
      <p class="more-ver tiny mute">MERIDIAN v{__APP_VERSION__}（{__BUILT_AT__} ビルド）</p>
    </div>
  );
}
