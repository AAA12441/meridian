// シンプル表示で「詳しい情報」を折りたたむ部品（v43）。スタンダード表示では中身をそのまま出す（従来の画面を変えない）。
// 閉じている間は中身を描かない（重いチャート・表を作らない）。開いた状態は画面を離れても残す（useKept）
import type { ComponentChildren } from 'preact';
import { ChevronDown, ChevronRight } from 'lucide-preact';
import { isSimple } from '../display';
import { useKept } from './common';
import { cls } from '../format';

export function SimpleFold({ id, title, sub, children, span = 12 }: { id: string; title: ComponentChildren; sub?: ComponentChildren; children: ComponentChildren; span?: 6 | 12 }) {
  const [open, setOpen] = useKept<boolean>(`fold:${id}`, false);
  if (!isSimple()) return <>{children}</>;
  return (
    <div class={cls('sp-fold', span === 6 && 'sp-fold-6', open && 'open')}>
      <button class="sp-fold-h" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? <ChevronDown aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}
        <span class="grow"><b>{title}</b>{sub && <small class="sub">{sub}</small>}</span>
      </button>
      {open && <div class="sp-fold-body">{children}</div>}
    </div>
  );
}
