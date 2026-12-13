// 常駐のAIチャットアドバイザー（v25）：画面右端の小さなハンドル（矢印＋アイコン）と、パネルの出し入れ。
// パネルの中身（会話・グラフ・確認ダイアログ）は、最初に開いたときに初めて読み込んで描く（閉じている間は描かない）。
import { useEffect, useState } from 'preact/hooks';
import { ChevronLeft, ChevronRight } from 'lucide-preact';
import { AiMark } from '../components/AiMark';
import { ready, tabInactive } from '../store';
import { isMobile } from '../components/common';
import { cls } from '../format';
import { chatCfg, chatOpen, closeChat, initChat, toggleChat, unseen } from './store';

type PanelC = () => preact.JSX.Element;
export function ChatDock() {
  const [Panel, setPanel] = useState<PanelC | null>(null);
  // 閉じるアニメーションの間だけ、パネルを残す
  const [shown, setShown] = useState(false);
  useEffect(() => { initChat(); }, []);
  const open = chatOpen.value, cfg = chatCfg();
  useEffect(() => {
    if (open) { setShown(true); if (!Panel) void import('./Panel').then((m) => setPanel(() => m.Panel)); return; }
    const t = setTimeout(() => setShown(false), 260);
    return () => clearTimeout(t);
  }, [open]);
  // 設定でオフにしたら、開いているパネルも閉じる
  useEffect(() => { if (!cfg.on && open) closeChat(); }, [cfg.on]);
  if (!ready.value || !cfg.on || tabInactive.value) return null;
  const n = unseen.value;
  return (
    <div class={cls('ac-root', open && 'open')}>
      {open && isMobile.value && <div class="ac-scrim" onClick={closeChat} aria-hidden="true" />}
      {(cfg.dock || open) && (
        <button type="button" class="ac-handle" onClick={toggleChat} aria-expanded={open} aria-label={open ? 'AIアドバイザーのチャットを閉じる' : `AIアドバイザーのチャットを開く${n ? `（重要なお知らせ${n}件）` : ''}`} title={open ? 'チャットを閉じる' : 'AIアドバイザーに相談する'}>
          {open ? <ChevronRight class="ac-arrow" /> : <ChevronLeft class="ac-arrow" />}
          <AiMark class="ac-ico" />
          {!open && n > 0 && <span class="ac-badge" aria-hidden="true">{n > 9 ? '9+' : n}</span>}
        </button>
      )}
      <div class="ac-slide" aria-hidden={!open} inert={!open}>{shown && Panel && <Panel />}</div>
    </div>
  );
}
