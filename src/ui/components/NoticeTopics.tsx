// 画面に出す通知を種類ごとに選ぶ（v26.4.1）。設定（settings.popOff）だけを変え、通知の一覧には常に残る
import { settings, setSettings } from '../store';
import { NOTE_TOPICS } from '../notify';
import { cls } from '../format';

export function NoticeTopics() {
  const off = settings.value.popOff ?? [];
  const toggle = (id: string) => setSettings({ popOff: off.includes(id) ? off.filter((x) => x !== id) : [...off, id] });
  return (
    <div class="note-topics">
      <div class="chips" role="group" aria-label="画面に出す通知の種類">
        {NOTE_TOPICS.map((t) => {
          const on = !off.includes(t.id);
          return <button class={cls('chip', on && 'on')} aria-pressed={on} title={t.desc} onClick={() => toggle(t.id)}>{on ? '✓ ' : ''}{t.name}</button>;
        })}
      </div>
      <p class="small sub">タップで切り替え。外した種類は画面に出さず、通知の一覧にだけ残します。緊急の通知（倒産の危機・資金不足・延滞など）は種類に関係なく出します。</p>
    </div>
  );
}
