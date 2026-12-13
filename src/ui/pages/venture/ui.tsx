// ベンチャー投資の画面の共通部品（v29）
import type { ComponentChildren } from 'preact';
import { Star } from 'lucide-preact';
import { game, hrefOf, rev } from '../../store';
import { cls, dayLabel } from '../../format';
import { SEC, STAGES, YEAR } from '../../../engine/vc/data';
import { RISK_NAME, scoreVenture } from '../../../engine/vc/advice';
import type { Venture } from '../../../engine/vc/types';
import { man } from '../bank/ui';

export { man };
/** 億円の表示（ベンチャーの評価額は大きいので億・兆で） */
export const oku = (v: number) => (Math.abs(v) >= 1e12 ? `${(v / 1e12).toFixed(2)}兆円` : Math.abs(v) >= 1e8 ? `${(v / 1e8).toFixed(v >= 1e10 ? 0 : v >= 1e9 ? 1 : 2)}億円` : man(v));
export const pctS = (x: number, d = 2) => `${(x * 100).toFixed(d)}%`;
export const mult = (x: number) => (x >= 100 ? `${Math.round(x).toLocaleString('ja-JP')}倍` : `${x.toFixed(2)}倍`);
export const bornLabel = (d: number) => (d >= 0 ? dayLabel(d) : `ゲーム開始の${Math.max(1, Math.round(-d / YEAR))}年前`);
export const ageLabel = (v: Venture) => { const y = (game.day - v.born) / YEAR; return y < 1 ? `${Math.max(1, Math.round(y * 12))}か月` : `${y.toFixed(1)}年`; };

/** 会社のマーク（業種の色と頭文字） */
export function VLogo({ v, size = 36 }: { v: Venture; size?: number }) {
  const h = SEC[v.sec].hue;
  return (
    <span class="vx-logo" style={{ width: size, height: size, background: `hsl(${h} 45% 22%)`, color: `hsl(${h} 80% 78%)`, fontSize: size * 0.42 }} aria-hidden="true">{v.n.slice(0, 1)}</span>
  );
}

export function StageBadge({ st }: { st: number }) {
  return <span class={cls('vx-stage', `s${st}`)}>{STAGES[st].name}</span>;
}

export function RiskDots({ n }: { n: number }) {
  return <span class="vx-risk" aria-label={`リスク ${RISK_NAME[n]}（5段階の${n}）`}>{[1, 2, 3, 4, 5].map((i) => <i class={cls(i <= n && 'on', n >= 4 && 'hi')} />)}</span>;
}

export function WatchBtn({ v }: { v: Venture }) {
  rev.value;
  const on = game.vc.watching(v.id);
  return <button class={cls('vx-watch', on && 'on')} aria-pressed={on} aria-label={on ? 'お気に入りから外す' : 'お気に入りに追加'} onClick={(e) => { e.preventDefault(); e.stopPropagation(); game.vc.toggleWatch(v.id); }}><Star size={18} /></button>;
}

/** 一覧の1行（案件・ランキング・ポートフォリオで共通） */
export function VRow({ v, right, sub }: { v: Venture; right?: ComponentChildren; sub?: ComponentChildren }) {
  const vc = game.vc;
  const s = scoreVenture(game, v);
  const held = vc.held(v);
  return (
    <a class="vx-row" href={hrefOf(`/venture/c/${v.id}`)}>
      <VLogo v={v} />
      <div class="vx-row-main">
        <div class="vx-row-top"><b class="ellipsis">{v.n}</b>{held && <span class="tag pos">保有</span>}{v.ipoDay !== undefined && <span class="tag gold">上場予定</span>}{v.scandal && <span class="tag neg">不正発覚</span>}</div>
        <div class="tiny sub ellipsis"><span aria-hidden="true">{vc.flag(v.iso)}</span> {vc.countryName(v.iso)}・{SEC[v.sec].short}・{v.desc}</div>
        <div class="vx-row-tags"><StageBadge st={v.r ? v.r.st : v.st} /><RiskDots n={s.risk} /><span class="tiny sub">注目度 <b class="num">{s.score}</b></span></div>
        {sub}
      </div>
      <div class="vx-row-right">{right ?? <><b class="num">{oku(v.mark)}</b><span class="tiny sub">推定評価額</span></>}</div>
    </a>
  );
}

export function Kpi({ label, value, sub, tone }: { label: string; value: ComponentChildren; sub?: ComponentChildren; tone?: string }) {
  return <div class="vx-kpi"><span class="tiny sub">{label}</span><b class={cls('num', tone)}>{value}</b>{sub && <span class="tiny sub">{sub}</span>}</div>;
}

/** 横棒（構成比） */
export function Bars({ rows }: { rows: { label: string; v: number; hue?: number }[] }) {
  const tot = rows.reduce((a, r) => a + r.v, 0) || 1;
  return (
    <div class="vx-bars">
      {rows.map((r) => (
        <div class="vx-bar">
          <span class="tiny">{r.label}</span>
          <span class="vx-bar-track"><i style={{ width: `${Math.max(2, r.v / tot * 100)}%`, ...(r.hue !== undefined ? { background: `hsl(${r.hue} 55% 55%)` } : {}) }} /></span>
          <span class="tiny num">{Math.round(r.v / tot * 100)}%</span>
        </div>
      ))}
    </div>
  );
}

/** 調査の推定値のバー（誤差つき） */
export function EstBar({ label, v, err, warn }: { label: string; v: number | undefined; err: number; warn?: boolean }) {
  return (
    <div class="vx-est">
      <span class="tiny">{label}</span>
      {v === undefined
        ? <span class="tiny sub">未調査</span>
        : <span class="vx-est-track" aria-label={`${label} 推定${v}（誤差±${err}）`}><i class="err" style={{ left: `${Math.max(0, v - err)}%`, width: `${Math.min(100, v + err) - Math.max(0, v - err)}%` }} /><i class={cls('pt', warn && v >= 60 && 'bad', !warn && v >= 70 && 'good', !warn && v <= 30 && 'bad')} style={{ left: `${v}%` }} /></span>}
      <span class="tiny num">{v === undefined ? '—' : `${v}${err > 0 && err < 90 ? `±${err}` : ''}`}</span>
    </div>
  );
}
