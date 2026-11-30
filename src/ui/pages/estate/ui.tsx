// 不動産画面の共通部品
import type { ComponentChildren } from 'preact';
import { REGION_MAP, TYPE_MAP, ageYears, growthRank, growthScore, type DemandSrc, type Prop } from '../../../engine/estate';
import { game, hrefOf } from '../../store';
import { cls, short } from '../../format';
import { BuildingArt } from './art';

/** 4,800万円 / 1.25億円 */
export const man = (v: number) => `${v < 0 ? '-' : ''}${short(Math.abs(v))}円`;
export const yenFull = (v: number) => `${v < 0 ? '-' : ''}${Math.round(Math.abs(v)).toLocaleString('ja-JP')}円`;
export const signedMan = (v: number) => `${v > 0 ? '+' : v < 0 ? '-' : '±'}${short(Math.abs(v))}円`;
export const pct1 = (v: number, d = 1) => `${(v * 100).toFixed(d)}%`;

export const SRC_NAME: Record<DemandSrc, string> = { res: '住宅', office: 'オフィス', retail: '商業', tourism: '観光', logi: '物流', it: 'IT・AI' };
/** 需要源ごとの色（固定順） */
export const SRC_COLOR: Record<DemandSrc, string> = { res: '#d1a954', office: '#6f8fc4', retail: '#c98a6a', tourism: '#3fbf9f', logi: '#8a9ab2', it: '#a77bff' };

export function propAge(p: Prop) { return ageYears(p, game.day); }

export function Kpi({ label, value, sub, tone }: { label: string; value: ComponentChildren; sub?: ComponentChildren; tone?: string }) {
  return <div class="es-kpi"><span class="es-kpi-l">{label}</span><b class={cls('num', tone)}>{value}</b>{sub && <span class="es-kpi-s">{sub}</span>}</div>;
}

export function CondBar({ v }: { v: number }) {
  const c = v >= 70 ? 'var(--up)' : v >= 45 ? 'var(--gold)' : 'var(--down)';
  return <span class="es-cond" title={`物件状態 ${v.toFixed(0)}/100`}><i style={{ width: `${v}%`, background: c }} /></span>;
}

export function GrowthBadge({ p }: { p: Prop }) {
  const g = growthRank(growthScore(game.estate.st, game.s, p.region));
  return <span class={cls('es-grade', `g${g}`)} title="将来の成長性（地域の経済成長・人口・再開発から評価）">{g}</span>;
}

/** 物件カード：画像・価格・想定利回り・立地・空室率 */
export function PropCard({ p }: { p: Prop }) {
  const es = game.estate;
  const price = p.owned ? p.value : p.ask;
  const m = es.metrics(p, p.owned ? p.owned.buyPrice : p.ask);
  const t = TYPE_MAP[p.type];
  const vac = p.units ? 1 - p.occ / p.units : 0;
  const disc = p.owned ? 0 : p.ask / p.value - 1;
  const fresh = !p.owned && game.day - p.listedDay <= 3;
  return (
    <a class={cls('es-card', p.owned && 'owned')} href={hrefOf(`/estate/p/${p.id}`)}>
      <div class="es-card-img">
        <BuildingArt type={p.type} seed={p.seed} label={`${p.name}の外観イラスト`} />
        <div class="es-card-tags">
          <span class="es-tag navy">{t.short}</span>
          {fresh && <span class="es-tag gold">新着</span>}
          {disc <= -0.05 && <span class="es-tag up">割安 {pct1(-disc, 0)}</span>}
          {p.owned && <span class="es-tag gold">保有中</span>}
          {p.owned?.sale && <span class="es-tag">売り出し中</span>}
        </div>
      </div>
      <div class="es-card-body">
        <div class="es-card-loc">{REGION_MAP[p.region].name}・築{propAge(p).toFixed(0)}年・{p.area.toLocaleString()}㎡</div>
        <div class="es-card-name">{p.name}</div>
        <div class="es-card-price"><b class="num">{man(price)}</b><span>{p.owned ? '評価額' : '販売価格'}</span></div>
        <div class="es-card-stats">
          <div><span>表面利回り</span><b class="num">{pct1(m.gross, 2)}</b></div>
          <div><span>実質利回り</span><b class={cls('num', m.net < 0 && 'down')}>{pct1(m.net, 2)}</b></div>
          {p.type === 'hotel'
            ? <div><span>稼働率</span><b class="num">{pct1(1 - vac, 0)}</b></div>
            : <div><span>空室率</span><b class={cls('num', vac > 0.25 && 'down')}>{pct1(vac, 0)}</b></div>}
        </div>
      </div>
    </a>
  );
}
