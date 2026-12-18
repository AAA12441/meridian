// 国家運営：司令部（v37。平時のホーム）。地図を中央に、周辺の情勢・即応・保有する装備・更新の候補・補給・完成が近い研究と生産。
import { useState } from 'preact/hooks';
import { NDEF, TERM, govName, worldMap } from '../../../engine/nation/data';
import { RES } from '../../../engine/nation/content';
import { N, activeWars, power, powerEst, sideOf } from '../../../engine/nation/core';
import { bi } from '../../../engine/nation/tension';
import { issues } from '../../../engine/nation/auto';
import { PLAN_NAME } from '../../../engine/nation/auto';
import { DOMS, DOM_NAME, NATION_ARMS, ROLES, unitCost } from '../../../engine/nation/arms/catalog';
import { armOf, coastal, equipFor, fvOf } from '../../../engine/nation/arms/force';
import { IMPORT_MARKUP, REFIT_COST, budgetOf, upgradeIdeas } from '../../../engine/nation/arms/prod';
import { act, nrev, sim } from '../nstore';
import { go, href } from '../Shell';
import { Bar, Flag, Stat, Tens, money, people, ymText } from '../parts';
import { MAP_MODES, MapLegend, WorldMapView, type MapMode } from '../Map';
import { qty } from './War';

const num = (v: number) => Math.round(v).toLocaleString('ja-JP');
const MOB = ['平時', '部分動員', '総動員'];
const HQ_MODES: MapMode[] = ['tension', 'ally', 'war', 'pol', 'dmg'];

export function HomePage() {
  nrev.value;
  const s = sim!.s, n = N(s, s.player), d = NDEF[n.id], a = n.arm;
  const [mode, setMode] = useState<MapMode>('tension');
  const near = (worldMap().reach[n.id] ?? []).filter((id) => N(s, id).alive);
  const hot = near.map((id) => ({ id, v: bi(s, n.id, id) })).sort((x, y) => y.v - x.v).slice(0, 5);
  const wars = activeWars(s), mine = wars.filter((w) => sideOf(w, n.id));
  const fv = a ? fvOf(s, n) : null, b = a ? budgetOf(s, n) : null;
  const guard = !!NATION_ARMS[n.id]?.guard;
  const ideas = a && !guard ? upgradeIdeas(s, n).slice(0, 2) : [];
  const supply = Math.min(n.stock.fuel, n.stock.arms);
  const research = Object.entries(n.res).filter(([, v]) => v < 1).map(([id, v]) => ({ id, v })).sort((x, y) => y.v - x.v);
  const orders = (a?.orders ?? []).map((o) => { const m = armOf(s, o.m); const total = m ? (o.kind === 'up' ? unitCost(m) * REFIT_COST * o.qty : unitCost(m) * (o.imp ? IMPORT_MARKUP : 1) * o.qty) : 1; return { o, m, p: Math.min(1, o.prog / Math.max(1, total)) }; }).sort((x, y) => y.p - x.p).slice(0, 3);
  const iss = issues(s);
  const L = n.leader, term = TERM[n.gov];
  return (
    <div class="ngrid nhq">
      <section class="panel ncol-8 nhq-map">
        <div class="panel-head"><h2><Flag n={n} size={18} /> 司令部</h2><div class="seg sm nseg-wrap" role="group" aria-label="地図の表示">{MAP_MODES.filter((m) => HQ_MODES.includes(m.k)).map((m) => <button class={mode === m.k ? 'on' : ''} aria-pressed={mode === m.k} onClick={() => setMode(m.k)}>{m.name}</button>)}</div></div>
        <div class="panel-body">
          <WorldMapView s={s} me={n.id} mode={mode} initZoom={`r${d.region}`} onPick={(id) => id !== n.id && go(`dip/${id}`)} />
          <MapLegend mode={mode} />
          <div class="row wrap nhq-acts">
            <a class="btn gold" href={href('arms/buy')}>装備を更新</a><a class="btn" href={href('arms/own')}>部隊を編成</a><a class="btn" href={href('dip')}>外交を開く</a>
            {mine.length > 0 && <a class="btn danger" href={href(`war/${mine[0].id}`)}>戦争の画面へ</a>}
          </div>
        </div>
      </section>
      <section class="panel ncol-4">
        <div class="panel-head"><h2>周辺の情勢</h2><a class="small" href={href('dip')}>外交へ</a></div>
        <div class="panel-body">
          <div class="row wrap" style={{ gap: 8, marginBottom: 8 }}><Tens v={s.wd} label="世界" /><Tens v={s.rg[d.region]} label="自国の地域" /></div>
          {hot.length ? <ul class="nhot">{hot.map((x) => { const est = powerEst(s, n.id, x.id); return <li><a href={href(`dip/${x.id}`)}><Flag n={N(s, x.id)} size={14} /> <b>{N(s, x.id).name}</b></a><Tens v={x.v} /><small class="sub">軍事力（推定）{num(est[0])}〜{num(est[1])}</small></li>; })}</ul> : <p class="small sub">届く範囲に国がありません。</p>}
          <p class="tiny sub">自国の軍事力（指数）{num(power(s, n))}。世界で続いている戦争：{wars.length}件{wars.length > 0 && <>（<a href={href('stats/wars')}>記録</a>）</>}</p>
        </div>
      </section>
      <section class="panel ncol-4">
        <div class="panel-head"><h2>即応</h2><a class="small" href={href('arms/stock')}>備蓄・動員</a></div>
        <div class="panel-body">
          <div class="nmeters">
            {a && <div><span>整備</span><Bar v={a.rdy * 100} tone={a.rdy < 0.75 ? 'neg' : 'pos'} /><b class="num">{(a.rdy * 100).toFixed(0)}%</b></div>}
            <div><span>訓練</span><Bar v={n.mil.train} /><b class="num">{n.mil.train.toFixed(0)}</b></div>
            <div><span>装備</span><Bar v={n.mil.equip} /><b class="num">{n.mil.equip.toFixed(0)}</b></div>
            <div><span>士気</span><Bar v={n.mil.morale} tone={n.mil.morale < 35 ? 'neg' : ''} /><b class="num">{n.mil.morale.toFixed(0)}</b></div>
          </div>
          <dl class="nkv">
            <div><dt>現役・予備役</dt><dd class="num">{people(n.mil.active)}・{people(n.mil.reserve)}</dd></div>
            <div><dt>動員</dt><dd>{MOB[n.mob]}</dd></div>
            <div><dt>補給できる月数</dt><dd class={`num ${supply < 2 ? 'nng' : ''}`} data-testid="hq-supply">約{supply.toFixed(1)}か月<small class="sub">（燃料 {n.stock.fuel.toFixed(1)}・弾薬 {n.stock.arms.toFixed(1)}）</small></dd></div>
          </dl>
        </div>
      </section>
      <section class="panel ncol-4">
        <div class="panel-head"><h2>保有する装備</h2><a class="small" href={href('arms/own')}>保有・編成</a></div>
        <div class="panel-body">
          {guard && <p class="small sub">警備中心の設定（常備軍なし）。警備・救難の装備は戦力に数えません。</p>}
          {fv ? <table class="ntable"><thead><tr><th>領域</th><th class="r">配備</th><th class="r">稼働</th><th class="r">指数</th></tr></thead><tbody>
            {DOMS.map((k) => { const x = fv.dom[k], no = k === 'sea' && !coastal(n.id); return <tr><td><a href={href(`arms/own/${k}`)}>{DOM_NAME[k]}</a></td><td class="r num">{qty(x.dep)}</td><td class="r num">{qty(x.oper)}</td><td class="r num"><b>{no ? '—' : x.idx.toFixed(0)}</b></td></tr>; })}
          </tbody></table> : <p class="small sub">軍備のデータがありません。</p>}
          {b && <p class="tiny sub">装備の指数（総合）{equipFor(s, n, 'gen').toFixed(0)}・維持 月{money(b.need)}／枠 月{money(b.env)}</p>}
        </div>
      </section>
      <section class="panel ncol-4">
        <div class="panel-head"><h2>更新の候補</h2><a class="small" href={href('arms')}>軍備へ</a></div>
        <div class="panel-body">
          {ideas.length ? ideas.map((x) => { const f = armOf(s, x.from)!, to = armOf(s, x.to)!; return <a class="nidea" href={href(`arms/buy/${x.to}`)}><span><b>{to.name}</b><small class="sub">{f.name}から・{ROLES[to.role].name}・任務 +{x.gain}・1{ROLES[to.role].unit} {money(x.unit)}</small></span><span class="btn sm">比べる</span></a>; }) : <p class="small sub">{guard ? '戦闘用の装備は調達しない設定です。' : 'いま調達できる中に、配備中より上の候補はありません。'}</p>}
        </div>
      </section>
      <section class="panel ncol-6">
        <div class="panel-head"><h2>完成が近い研究と生産</h2><a class="small" href={href('arms/tech')}>研究・設計</a></div>
        <div class="panel-body">
          {research.slice(0, 2).map((r) => <div class="nbuild"><span>研究：{RES[r.id]?.name ?? r.id}</span><Bar v={r.v * 100} tone="pos" /><span class="num tiny">{(r.v * 100).toFixed(0)}%</span></div>)}
          {orders.map(({ o, m, p }) => <div class="nbuild"><span>{o.kind === 'up' ? '改修' : '生産'}：{m?.name ?? o.m}</span><Bar v={p * 100} tone="pos" /><span class="num tiny">{o.kind === 'up' ? `${(p * 100).toFixed(0)}%` : `${o.done}／${o.qty}`}</span></div>)}
          {n.build.slice(0, 2).map((x) => <div class="nbuild"><span>建設：{x.id}</span><span class="num tiny">あと{x.left}か月</span></div>)}
          {!research.length && !orders.length && <p class="small sub">進行中の研究・生産はありません。</p>}
        </div>
      </section>
      <section class="panel ncol-6">
        <div class="panel-head"><h2>国内</h2><a class="small" href={href('interior')}>内政へ</a></div>
        <div class="panel-body">
          <div class="nstats nstats-2">
            <Stat k="支持率" v={`${n.approval.toFixed(0)}%`} tone={n.approval < 40 ? 'down' : ''} sub={term ? `次の選挙まで${Math.max(0, n.nextElect - s.m)}か月` : '選挙なし'} />
            <Stat k="内政" v={s.auto?.on ? `おまかせ（${PLAN_NAME[s.auto.plan]}）` : '手動'} sub={`${L.name}・${govName(n)}`} />
          </div>
          {iss.length ? <ul class="nbul small">{iss.map((x) => <li>{x.lv === 3 ? '‼ ' : '！ '}{x.t}</li>)}</ul> : <p class="small sub">対応が必要な問題はありません。</p>}
          {!s.auto?.on && <button class="btn sm" onClick={() => act(() => sim!.setAutoPlan(true, s.auto?.plan ?? 'bal'))}>内政をおまかせにする（{PLAN_NAME[s.auto?.plan ?? 'bal']}）</button>}
          <p class="tiny sub">{d.arch}・首都 {n.capital}・{ymText(s.m)}</p>
        </div>
      </section>
    </div>
  );
}
