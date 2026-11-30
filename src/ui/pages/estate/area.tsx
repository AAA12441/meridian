// 地域分析：架空都市マップと地域詳細
import { useState } from 'preact/hooks';
import { REGIONS, REGION_MAP, growthRank, growthScore, type RegionId } from '../../../engine/estate';
import { game, hrefOf, navigate } from '../../store';
import { cls } from '../../format';
import { Empty } from '../../components/common';
import { CityMap } from './art';
import { LineChart } from './charts';
import { Kpi, PropCard, SRC_NAME, pct1 } from './ui';

type Mode = 'land' | 'growth' | 'vacancy' | 'change';
const MODES: { id: Mode; label: string }[] = [{ id: 'land', label: '地価' }, { id: 'change', label: '地価の変化' }, { id: 'growth', label: '発展状況' }, { id: 'vacancy', label: '空室率' }];

// 単色の濃淡（連続量）と、変化率は2色＋灰色の中央（発散）
const seq = (t: number) => { const k = Math.max(0, Math.min(1, t)); const l = 22 + k * 46; return `hsl(42 ${30 + k * 45}% ${l}%)`; };
const div = (t: number) => { const k = Math.max(-1, Math.min(1, t)); return k >= 0 ? `hsl(158 ${20 + k * 50}% ${30 + k * 14}%)` : `hsl(352 ${20 - k * 55}% ${30 - k * 6}%)`; };

export function AreaPage({ id }: { id?: RegionId }) {
  const es = game.estate, st = es.st, s = game.s;
  const [mode, setMode] = useState<Mode>('land');
  const sel = id && REGION_MAP[id] ? id : null;
  const lands = st.regions.map((r) => r.land);
  const lo = Math.min(...lands), hi = Math.max(...lands);
  const change = (rid: RegionId) => { const r = es.region(rid); const h = r.hist; const base = h.length > 12 ? h[h.length - 13].land : h[0]?.land ?? r.land; return r.land / base - 1; };
  const owned: Record<string, number> = {};
  for (const p of st.owned) owned[p.region] = (owned[p.region] ?? 0) + 1;
  const val = (rid: RegionId): number => {
    switch (mode) {
      case 'land': return es.region(rid).land;
      case 'growth': return growthScore(st, s, rid);
      case 'vacancy': return es.vacancy(rid);
      case 'change': return change(rid);
    }
  };
  const label = (rid: RegionId) => {
    const v = val(rid);
    switch (mode) {
      case 'land': return v.toFixed(0);
      case 'growth': return `成長性 ${growthRank(v)}`;
      case 'vacancy': return pct1(v);
      case 'change': return `${v >= 0 ? '+' : ''}${pct1(v)}`;
    }
  };
  const color = (rid: RegionId) => {
    const v = val(rid);
    switch (mode) {
      case 'land': return seq((Math.log(v) - Math.log(lo)) / (Math.log(hi) - Math.log(lo) || 1));
      case 'growth': return div(v / 2);
      case 'vacancy': return div(-(v - 0.07) / 0.08);
      case 'change': return div(v / 0.08);
    }
  };
  return (
    <div class="es-area">
      <section class="es-panel es-map-panel">
        <div class="es-map-tools">
          <div class="seg" role="group" aria-label="地図の表示">{MODES.map((m) => <button class={cls(mode === m.id && 'on')} aria-pressed={mode === m.id} onClick={() => setMode(m.id)}>{m.label}</button>)}</div>
          <span class="es-muted tiny">{mode === 'land' ? '濃い金色ほど地価が高い（一般住宅街＝100）' : mode === 'change' ? '直近1年の地価の変化（緑＝上昇・赤＝下落）' : mode === 'growth' ? '経済成長・人口・再開発から見た将来性（緑＝高い）' : '住宅の空室率（赤＝高い）'}・金の丸は保有物件数</span>
        </div>
        <CityMap label={label} selected={sel} onSelect={(r) => navigate(`/estate/area/${r}`)} owned={owned} colorOf={color} />
      </section>
      {sel ? <RegionDetail id={sel} /> : (
        <section class="es-panel">
          <div class="table-wrap">
            <table class="t es-table">
              <thead><tr><th>地域</th><th class="num">地価指数</th><th class="num">1年の変化</th><th class="num">人口</th><th class="num">人口増加率</th><th class="num">空室率</th><th>成長性</th><th class="num">掲載</th></tr></thead>
              <tbody>{REGIONS.map((r) => {
                const rs = es.region(r.id);
                const c = change(r.id);
                return (
                  <tr class="click" onClick={() => navigate(`/estate/area/${r.id}`)}>
                    <td><a href={hrefOf(`/estate/area/${r.id}`)}><b>{r.name}</b></a></td>
                    <td class="num">{rs.land.toFixed(1)}</td>
                    <td class={cls('num', c >= 0 ? 'up' : 'down')}>{c >= 0 ? '+' : ''}{pct1(c)}</td>
                    <td class="num">{(rs.pop / 10000).toFixed(1)}万人</td>
                    <td class={cls('num', rs.popGrowth >= 0 ? 'up' : 'down')}>{rs.popGrowth >= 0 ? '+' : ''}{rs.popGrowth.toFixed(2)}%</td>
                    <td class="num">{pct1(es.vacancy(r.id))}</td>
                    <td><span class={cls('es-grade', `g${growthRank(growthScore(st, s, r.id))}`)}>{growthRank(growthScore(st, s, r.id))}</span></td>
                    <td class="num">{st.market.filter((p) => p.region === r.id).length}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

function Meter({ label, v, max = 100, fmt }: { label: string; v: number; max?: number; fmt?: (v: number) => string }) {
  return <div class="es-meter"><span>{label}</span><i><b style={{ width: `${Math.max(2, Math.min(100, (v / max) * 100))}%` }} /></i><em class="num">{fmt ? fmt(v) : v.toFixed(0)}</em></div>;
}

function RegionDetail({ id }: { id: RegionId }) {
  const es = game.estate, st = es.st, s = game.s;
  const def = REGION_MAP[id], rs = es.region(id);
  const g = growthScore(st, s, id);
  const list = st.market.filter((p) => p.region === id);
  const mine = st.owned.filter((p) => p.region === id);
  const evs = st.events.filter((e) => e.region === id);
  const econ = s.economy.gdp + def.growth + rs.growthAdj;
  const srcs = ['res', 'office', 'retail', 'tourism', 'logi', 'it'] as const;
  return (
    <div class="stack" style={{ gap: 14 }}>
      <section class="es-panel">
        <div class="es-sec-head"><div><h2>{def.name}</h2><span>{def.desc}</span></div><a class="link" href={hrefOf('/estate/area')}>一覧に戻る</a></div>
        <div class="es-kpis">
          <Kpi label="人口" value={`${(rs.pop / 10000).toFixed(1)}万人`} sub={`増加率 ${rs.popGrowth >= 0 ? '+' : ''}${rs.popGrowth.toFixed(2)}%/年`} tone={rs.popGrowth >= 0 ? 'up' : 'down'} />
          <Kpi label="地価指数" value={rs.land.toFixed(1)} sub={`初期 ${def.land}`} />
          <Kpi label="経済成長率" value={`${econ.toFixed(1)}%`} tone={econ >= 1 ? 'up' : econ < 0 ? 'down' : undefined} />
          <Kpi label="空室率（住宅）" value={pct1(es.vacancy(id))} />
          <Kpi label="将来の成長性" value={<span class={cls('es-grade', `g${growthRank(g)}`)}>{growthRank(g)}</span>} />
        </div>
        <div class="es-two">
          <div class="es-meters">
            <Meter label="賃貸需要" v={es.regionDemand(id, 'res')} max={1.6} fmt={(v) => v.toFixed(2)} />
            <Meter label="商業需要" v={es.regionDemand(id, 'retail')} max={1.6} fmt={(v) => v.toFixed(2)} />
            <Meter label="治安" v={rs.safety} />
            <Meter label="交通利便性" v={rs.transit} />
            <Meter label="再開発状況" v={rs.redev} />
            <Meter label="物件供給量" v={rs.supply} max={1.6} fmt={(v) => v.toFixed(2)} />
          </div>
          <div>
            <h3 class="es-mini-h">需要の内訳（1.00＝標準）</h3>
            <ul class="es-demand">{srcs.map((k) => { const d = es.regionDemand(id, k); return <li><span>{SRC_NAME[k]}</span><b class={cls('num', d >= 1.05 ? 'up' : d < 0.9 ? 'down' : '')}>{d.toFixed(2)}</b></li>; })}</ul>
          </div>
        </div>
      </section>
      <section class="es-panel">
        <h3 class="es-panel-h">地価指数の推移（月末）</h3>
        <LineChart data={rs.hist.map((h) => ({ d: h.d, v: h.land }))} label={`${def.name}の地価指数`} format={(v) => v.toFixed(1)} base={def.land} />
      </section>
      <section class="es-panel">
        <h3 class="es-panel-h">この地域のニュース</h3>
        {evs.length ? <ul class="es-news">{evs.map((ev) => <li><span><i class={ev.tone} /><span>{ev.title}</span><small>{game.day - ev.day}日前</small></span></li>)}</ul> : <p class="es-muted">最近の大きなニュースはありません。</p>}
      </section>
      {mine.length > 0 && <section><div class="es-sec-head"><div><h2>保有物件（{mine.length}件）</h2></div></div><div class="es-grid">{mine.map((p) => <PropCard p={p} />)}</div></section>}
      <section>
        <div class="es-sec-head"><div><h2>販売中の物件（{list.length}件）</h2></div></div>
        {list.length ? <div class="es-grid">{list.map((p) => <PropCard p={p} />)}</div> : <Empty>現在この地域の掲載物件はありません。</Empty>}
      </section>
    </div>
  );
}
