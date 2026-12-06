// タイル型のメニュー（v16）。アイコン・機能名・必要最低限の数値・通知件数だけを出し、タイル全体を押せる。
// ・画面の幅に合わせて2〜3列（広い画面は4〜6列）
// ・利用できない機能はロックを表示し、押すと解放の条件を知らせる
// ・並べ替えに対応（order と onOrder を渡したとき）
import { useState } from 'preact/hooks';
import { Lock, ChevronLeft, ChevronRight, ArrowUpDown, Check } from 'lucide-preact';
import { hrefOf, navigate, toast } from '../store';
import { cls } from '../format';
import { play } from '../../audio/sounds';

export interface TileItem {
  id: string;
  icon: any;
  label: string;
  /** 必要最低限の数値（1行） */
  value?: string;
  valueTone?: 'up' | 'down' | 'flat' | '';
  /** 右上の件数（重要なものは urgent で赤） */
  badge?: number;
  badgeLv?: 'urgent' | 'normal';
  go?: string;
  onClick?: () => void;
  /** ロック中の理由（解放の条件） */
  lock?: string;
}

export function TileGrid({ items, order, onOrder, label, compact }: { items: TileItem[]; order?: string[]; onOrder?: (ids: string[]) => void; label: string; compact?: boolean }) {
  const [edit, setEdit] = useState(false);
  const sorted = order ? [...items].sort((a, b) => (order.indexOf(a.id) + 1 || 999) - (order.indexOf(b.id) + 1 || 999)) : items;
  const move = (i: number, d: -1 | 1) => {
    const ids = sorted.map((x) => x.id);
    const j = i + d;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    onOrder?.(ids);
  };
  return (
    <section class={cls('tiles-wrap', compact && 'compact')} aria-label={label}>
      {onOrder && (
        <div class="tiles-tools">
          <button class={cls('btn sm', edit && 'gold')} onClick={() => setEdit(!edit)} aria-pressed={edit}>{edit ? <><Check />並べ替えを終える</> : <><ArrowUpDown />並べ替え</>}</button>
        </div>
      )}
      <div class={cls("tiles", edit && "editing")}>
        {sorted.map((t, i) => {
          const Icon = t.icon;
          const inner = (
            <>
              <span class="tile-ico"><Icon />{t.lock && <span class="tile-lock" aria-hidden="true"><Lock /></span>}</span>
              <span class="tile-lbl">{t.label}</span>
              {t.value !== undefined && <span class={cls('tile-val num', t.valueTone)}>{t.value}</span>}
              {!!t.badge && t.badge > 0 && <span class={cls('tile-badge', t.badgeLv)} aria-label={`${t.badge}件`}>{t.badge > 99 ? '99+' : t.badge}</span>}
            </>
          );
          if (edit) return (
            <div class="tile editing">
              {inner}
              <span class="tile-move">
                <button class="icon-btn" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`${t.label}を前へ`}><ChevronLeft /></button>
                <button class="icon-btn" disabled={i === sorted.length - 1} onClick={() => move(i, 1)} aria-label={`${t.label}を後ろへ`}><ChevronRight /></button>
              </span>
            </div>
          );
          const press = (e: Event) => {
            if (t.lock) { e.preventDefault(); play('ui.error'); toast(`${t.label}はまだ使えません`, 'neu', t.lock); return; }
            if (t.onClick) { e.preventDefault(); t.onClick(); return; }
            if (t.go) { e.preventDefault(); navigate(t.go); }
          };
          return t.go && !t.lock
            ? <a class="tile" href={hrefOf(t.go)} onClick={press}>{inner}</a>
            : <button class={cls('tile', t.lock && 'locked')} onClick={press} aria-label={t.lock ? `${t.label}（ロック中：${t.lock}）` : t.label}>{inner}</button>;
        })}
      </div>
    </section>
  );
}
