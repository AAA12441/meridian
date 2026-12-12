// 会社経営の画面の共通部品
import type { ComponentChildren } from 'preact';
import { LayerLogo } from '../../components/wx/CompanyLogo';
import { layerLogo } from '../../../engine/logo/layers';
import { signal } from '@preact/signals';
import { Modal } from '../../components/common';
import { game, rev, toast } from '../../store';
import { cls } from '../../format';
import { sfx } from '../../sfx';
import { FIRM_IND } from '../../../engine/firm/industries';
import { STAGE_NAME, type Firm } from '../../../engine/firm/types';

export const F = () => game.firm;

/** 金額（兆・億・万円）。符号つき */
export function yo(v: number, sign = false): string {
  if (!Number.isFinite(v)) return '—';
  const a = Math.abs(v), s = v < 0 ? '−' : sign && v > 0 ? '+' : '';
  if (a >= 1e12) return `${s}${(a / 1e12).toLocaleString('ja-JP', { maximumFractionDigits: a >= 1e13 ? 1 : 2 })}兆円`;
  if (a >= 1e8) return `${s}${(a / 1e8).toLocaleString('ja-JP', { maximumFractionDigits: a >= 1e10 ? 0 : a >= 1e9 ? 1 : 2 })}億円`;
  if (a >= 1e4) return `${s}${Math.round(a / 1e4).toLocaleString('ja-JP')}万円`;
  return `${s}${Math.round(a).toLocaleString('ja-JP')}円`;
}
export const pc = (v: number, d = 1) => (Number.isFinite(v) ? `${(v * 100).toFixed(d)}%` : '—');
export const tn = (v: number) => (v > 0 ? 'up' : v < 0 ? 'down' : '');

/** 操作の実行（失敗は理由を表示） */
export function act(fn: () => { ok: boolean; error?: string }, okMsg?: string): boolean {
  const r = fn();
  if (!r.ok) { toast(r.error ?? '実行できません', 'neg'); sfx.play('error'); }
  else { if (okMsg) toast(okMsg, 'pos'); game.afterChange(); }
  return r.ok;
}

export function Sec({ title, right, children, class: c }: { title: ComponentChildren; right?: ComponentChildren; children: ComponentChildren; class?: string }) {
  rev.value;
  return (
    <section class={cls('panel', 'fm-sec', c)}>
      <div class="panel-head"><h2>{title}</h2>{right}</div>
      <div class="panel-body">{children}</div>
    </section>
  );
}

export function Bar({ v, tone, label }: { v: number; tone?: 'pos' | 'neg' | 'gold'; label?: string }) {
  return <span class={cls('fm-bar', tone)} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.max(0, Math.min(1, v)) * 100)} aria-label={label}><i style={{ width: `${Math.max(0, Math.min(1, v)) * 100}%` }} /></span>;
}

/** 会社のロゴ（業種と名前から自動で決める図柄＋色。実在のロゴは使わない） */
export function FirmMark({ f, size = 40 }: { f: Pick<Firm, 'name' | 'ind'> & Partial<Pick<Firm, 'id'>>; size?: number }) {
  return <LayerLogo spec={layerLogo({ key: `firm:${f.id ?? f.name}`, name: f.name, firm: f.ind })} size={size} />;
}

export function StageChip({ f }: { f: Firm }) {
  const st = F().stage(f);
  return <span class={cls('tag', st >= 5 ? 'gold' : st >= 3 ? 'pos' : '')}>{STAGE_NAME[st]}</span>;
}
export function ListChip({ f }: { f: Firm }) {
  if (f.state !== 'active') return <span class="tag neg">{f.state === 'bankrupt' ? '倒産' : f.state === 'liquidated' ? '清算' : f.state === 'sold' ? '売却済み' : f.state === 'merged' ? '合併' : '支配権を喪失'}</span>;
  if (f.listing.status === 'listed') return <span class="tag gold">上場（{f.listing.seg === 'prime' ? 'プライム' : f.listing.seg === 'standard' ? 'スタンダード' : 'グロース'}）</span>;
  if (f.listing.status === 'prep') return <span class="tag pos">上場準備中</span>;
  return <span class="tag">非上場</span>;
}

/** 金額の入力（万円単位） */
export function ManInput({ value, onInput, label, min = 0, step = 10 }: { value: number; onInput: (v: number) => void; label: string; min?: number; step?: number }) {
  return (
    <div class="field">
      <label>{label}</label>
      <div class="input-group">
        <input class="input num" type="number" inputMode="numeric" min={min} step={step} value={Math.round(value / 1e4)} onInput={(e) => onInput(Math.max(min, Number((e.target as HTMLInputElement).value) || 0) * 1e4)} aria-label={label} />
        <span class="suffix">万円</span>
      </div>
    </div>
  );
}

export function KV({ rows }: { rows: [ComponentChildren, ComponentChildren, string?][] }) {
  return <dl class="fm-kv">{rows.map(([k, v, t]) => <div><dt>{k}</dt><dd class={cls('num', t)}>{v}</dd></div>)}</dl>;
}

/** 確認の画面（取り消せない操作の前に表示） */
const pending = signal<{ text: string; fn: () => void } | null>(null);
export function ask(text: string, fn: () => void) { pending.value = { text, fn }; }
export function ConfirmHost() {
  const p = pending.value;
  if (!p) return null;
  const close = () => { pending.value = null; };
  return (
    <Modal title="確認" onClose={close}>
      <p class="fm-ask">{p.text}</p>
      <div class="row fm-btns fm-ask-b">
        <button class="btn ghost" onClick={close}>やめる</button>
        <button class="btn gold" onClick={() => { close(); p.fn(); }}>実行する</button>
      </div>
    </Modal>
  );
}
