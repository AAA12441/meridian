// 銀行の画面の共通部品（v27）
import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { Info, Lightbulb } from 'lucide-preact';
import { game, holdTime, hrefOf, rev, settings, toast } from '../../store';
import { cls, shortYen, yen } from '../../format';
import { Modal } from '../../components/common';
import { sfx } from '../../sfx';
import { BANK_DEF, BANK_KIND_NAME, STATUS_NAME, bankTips, type BankAct, type BankTip } from '../../../engine/bank';
import type { NpcBank } from '../../../engine/bank/types';

export const man = (v: number) => (Math.abs(v) >= 1e8 ? `${(v / 1e8).toFixed(Math.abs(v) >= 1e10 ? 0 : 2)}億円` : Math.abs(v) >= 1e4 ? `${Math.round(v / 1e4).toLocaleString('ja-JP')}万円` : yen(v));
export const pct = (v: number, d = 2) => `${v.toFixed(d)}%`;
export const tipsOn = () => settings.value.bankTips !== false;

/** 初心者向けの説明（設定でオフにできる） */
export function Hint({ children, title = 'はじめての方へ' }: { children: ComponentChildren; title?: string }) {
  if (!tipsOn()) return null;
  return <div class="bk-hint"><Info size={15} /><div><b>{title}</b><div>{children}</div></div></div>;
}

/** 金額の入力（よく使う額のボタンつき） */
export function AmountInput({ value, onChange, presets, max, label }: { value: number; onChange: (v: number) => void; presets?: number[]; max?: number; label: string }) {
  return (
    <div class="bk-amount">
      <label class="tiny sub">{label}</label>
      <div class="bk-amount-row">
        <input class="input num" type="number" inputMode="numeric" min={0} step={10_000} value={value || ''} placeholder="0" aria-label={label}
          onInput={(e) => onChange(Math.max(0, Math.floor(Number((e.target as HTMLInputElement).value) || 0)))} />
        <span class="tiny sub">円</span>
      </div>
      <div class="bk-presets">
        {(presets ?? [100_000, 1_000_000, 10_000_000]).map((p) => <button type="button" class="chip" onClick={() => onChange(value + p)}>+{shortYen(p)}</button>)}
        {max !== undefined && max > 0 && <button type="button" class="chip" onClick={() => onChange(Math.floor(max))}>上限 {shortYen(max)}</button>}
        <button type="button" class="chip" onClick={() => onChange(0)}>クリア</button>
      </div>
    </div>
  );
}

export function StatusBadge({ b }: { b: NpcBank }) {
  return <span class={cls('bk-badge', `st-${b.status}`)}>{STATUS_NAME[b.status]}</span>;
}
export function BankName({ id, sub }: { id: string; sub?: boolean }) {
  const b = game.bank.bank(id), d = BANK_DEF[id];
  return <span class="bk-bname"><b>{b?.name ?? d?.name ?? id}</b>{sub && d && <span class="tiny sub">{d.sub ?? BANK_KIND_NAME[d.kind]}</span>}</span>;
}

/** 時間を止めて内容を確認する画面（重要な契約・解約） */
export function Confirm({ title, children, okLabel, onOk, onClose, danger }: { title: string; children: ComponentChildren; okLabel: string; onOk: () => boolean | void; onClose: () => void; danger?: boolean }) {
  useEffect(() => holdTime(), []);
  return (
    <Modal title={title} onClose={onClose}>
      <div class="bk-confirm">{children}</div>
      <p class="tiny sub">確認している間、ゲーム内の時間は止まっています。</p>
      <div class="row sheet-actions" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
        <button class="btn" onClick={onClose}>やめる</button>
        <button class={cls('btn', danger ? 'sell' : 'buy')} onClick={() => { if (onOk() !== false) onClose(); }}>{okLabel}</button>
      </div>
    </Modal>
  );
}

export function Dl({ rows }: { rows: [string, ComponentChildren][] }) {
  return <dl class="bk-dl">{rows.map(([k, v]) => <div><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
}

const actText = (a: BankAct): string => {
  const g = game.bank;
  if (a.t === 'time') return `${g.bank(a.bank)?.name}の1年定期に${man(a.amount)}を預ける`;
  if (a.t === 'prepay') return `${man(a.amount)}を繰上返済する（期間を短くする）`;
  if (a.t === 'refi') return `${g.bank(a.bank)?.name}に借り換える`;
  if (a.t === 'move') return `${man(a.amount)}を${g.bank(a.bank)?.name}の普通預金に移す`;
  return '延滞分を返済する';
};
export function runAct(a: BankAct): boolean {
  const g = game.bank;
  let r: { ok: boolean; error?: string };
  if (a.t === 'time') r = g.openTime(a.bank, a.amount, a.term, true);
  else if (a.t === 'prepay') r = g.prepay(a.loan, a.amount, 'term');
  else if (a.t === 'refi') r = g.refinance(a.loan, a.bank, 'fixed');
  else if (a.t === 'overdue') r = g.payOverdue(a.loan);
  else {
    const w = g.withdraw(a.from, a.amount);
    r = w.ok ? g.depositOrdinary(a.bank, Math.min(w.yen, game.s.cash)) : w;
  }
  if (!r.ok) { sfx.play('error'); toast(r.error ?? '実行できませんでした', 'neg'); return false; }
  sfx.play('coin'); toast(`${actText(a)}：完了しました`, 'pos');
  return true;
}

/** アドバイザーの提案（根拠・メリット・デメリット・収支への影響。実行の前に確認） */
export function TipList({ max = 8 }: { max?: number }) {
  rev.value;
  const tips = bankTips(game).slice(0, max);
  const [open, setOpen] = useState<BankTip | null>(null);
  if (!tips.length) return <p class="small sub" style={{ margin: 0 }}>いまの財務状況で、急いで対応したほうがよいことはありません。</p>;
  return (
    <div class="bk-tips">
      {tips.map((t) => (
        <article class={cls('bk-tip', t.level === 'warn' && 'warn')}>
          <div class="bk-tip-head"><Lightbulb size={15} /><b>{t.title}</b><span class="tiny sub">確からしさ {t.conf}</span></div>
          <p class="small">{t.why}</p>
          <div class="bk-tip-grid">
            <div><span class="tiny up">メリット</span><p class="small">{t.merit}</p></div>
            <div><span class="tiny down">デメリット</span><p class="small">{t.risk}</p></div>
          </div>
          <p class="tiny sub">収支への影響：{t.impact}</p>
          <div class="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            {t.act && <button class="btn sm gold" onClick={() => setOpen(t)}>内容を確認して実行</button>}
            {t.go && <a class="btn sm ghost" href={hrefOf(t.go[0])}>{t.go[1]}</a>}
          </div>
        </article>
      ))}
      {open?.act && (
        <Confirm title={open.title} okLabel="実行する" onOk={() => runAct(open.act!)} onClose={() => setOpen(null)}>
          <p><b>{actText(open.act)}</b></p>
          <Dl rows={[['根拠', open.why], ['メリット', open.merit], ['デメリット', open.risk], ['将来の収支', open.impact]]} />
        </Confirm>
      )}
    </div>
  );
}
