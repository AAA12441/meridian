// 通知の一覧（重要度ごと）。画面に出なかった一般の通知もここに残る
import { useState } from 'preact/hooks';
import { AlertTriangle, Bell, CheckCheck, ChevronRight, Info, Star, Trash2 } from 'lucide-preact';
import { game, navigate, rev, settings, setSettings } from '../store';
import { inbox, markRead, clearInbox, LEVEL_NAME, type Level } from '../notify';
import { actionItems, openAction } from '../actions';
import { cls, dayLabel } from '../format';
import { Empty } from '../components/common';
import { NoticeTopics } from '../components/NoticeTopics';

const ICON: Record<Level, any> = { urgent: AlertTriangle, important: Star, normal: Info };

export function InboxPage() {
  rev.value;
  const [tab, setTab] = useState<'act' | Level | 'all'>('act');
  const list = inbox.value;
  const acts = actionItems(game);
  const shown = tab === 'all' ? list : tab === 'act' ? [] : list.filter((n) => n.level === tab);
  const cnt = (l: Level) => list.filter((n) => n.level === l && !n.read).length;
  const pref = settings.value.popups ?? 'important';
  return (
    <div class="stack inbox">
      <div class="page-head">
        <div><h1>通知</h1><p>緊急・重要・一般に分けて残します。タップすると関係する画面を開きます。</p></div>
        <div class="row">
          <button class="btn sm" onClick={() => markRead()}><CheckCheck />すべて既読</button>
          <button class="btn sm ghost" onClick={() => clearInbox()}><Trash2 />履歴を消す</button>
        </div>
      </div>
      <div class="seg inbox-tabs" role="tablist" aria-label="通知の種類">
        <button role="tab" aria-selected={tab === 'act'} class={cls(tab === 'act' && 'on')} onClick={() => setTab('act')}>対応が必要 {acts.filter((a) => a.level !== 'normal').length || ''}</button>
        {(['urgent', 'important', 'normal'] as Level[]).map((l) => <button role="tab" aria-selected={tab === l} class={cls(tab === l && 'on')} onClick={() => setTab(l)}>{LEVEL_NAME[l]}{cnt(l) ? ` ${cnt(l)}` : ''}</button>)}
        <button role="tab" aria-selected={tab === 'all'} class={cls(tab === 'all' && 'on')} onClick={() => setTab('all')}>すべて</button>
      </div>
      {tab === 'act' ? (
        acts.length ? <ul class="act-list">{acts.map((a) => (
          <li><button class={cls('act-item', a.level)} onClick={() => openAction(a.go)}>
            <span class="act-lv">{LEVEL_NAME[a.level]}</span><a.icon /><span class="act-t"><b>{a.text}</b>{a.sub && <small>{a.sub}</small>}</span><ChevronRight />
          </button></li>
        ))}</ul> : <Empty>いま対応が必要な事項はありません。</Empty>
      ) : shown.length ? (
        <ul class="act-list">{shown.map((n) => {
          const I = ICON[n.level];
          return (
            <li><button class={cls('act-item', n.level, !n.read && 'unread')} onClick={() => { markRead(n.id); if (n.go) navigate(n.go); }}>
              <span class="act-lv">{LEVEL_NAME[n.level]}</span><I /><span class="act-t"><b>{n.text}</b><small>{dayLabel(n.day)}{n.sub ? `・${n.sub}` : ''}</small></span>{n.go && <ChevronRight />}
            </button></li>
          );
        })}</ul>
      ) : <Empty><Bell />この種類の通知はまだありません。</Empty>}
      <section class="panel">
        <div class="panel-head"><h2>画面に出す通知</h2></div>
        <div class="panel-body stack" style={{ gap: 8 }}>
          <div class="seg" role="group" aria-label="画面に出す通知">
            {([['urgent', '緊急だけ'], ['important', '重要以上（おすすめ）'], ['all', 'すべて']] as const).map(([k, l]) => <button class={cls(pref === k && 'on')} aria-pressed={pref === k} onClick={() => setSettings({ popups: k })}>{l}</button>)}
          </div>
          <p class="small sub">画面に出さない通知もこの一覧には残ります。短い間に通知が続いたときは「ほか◯件」にまとめて表示します。</p>
          <div style={{ fontWeight: 600, marginTop: 4 }}>種類ごとに選ぶ</div>
          <NoticeTopics />
        </div>
      </section>
    </div>
  );
}
