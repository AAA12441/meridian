// 国家運営：概要（指導者・任期・GDP・幸福度・安定度・国家診断・国内の地図）
import { useState } from 'preact/hooks';
import { NDEF, GOV_NAME, LEADER_BG, TERM, govName } from '../../../engine/nation/data';
import { N, warsOf } from '../../../engine/nation/core';
import { advice } from '../../../engine/nation/view';
import { avgDmg, reconRate } from '../../../engine/nation/economy';
import { nrev, sim } from '../nstore';
import { href } from '../Shell';
import { Bar, Flag, Stat, Tens, money, pc1, people, ymText } from '../parts';
import { MAP_MODES, MapLegend, WorldMapView, type MapMode } from '../Map';

export function HomePage() {
  nrev.value;
  const s = sim!.s, n = N(s, s.player), d = NDEF[n.id];
  const [mode, setMode] = useState<MapMode>('dmg');
  const adv = advice(s);
  const term = TERM[n.gov];
  const L = n.leader;
  return (
    <div class="ngrid">
      <section class="panel ncol-8">
        <div class="panel-head"><h2><Flag n={n} size={18} /> {n.name}</h2><span class="tiny sub">{d.arch}・{govName(n)}・首都 {n.capital}</span></div>
        <div class="panel-body">
          <div class="nstats">
            <Stat k="GDP（年・名目）" v={money(n.gdp)} sub={`成長率 ${pc1(n.growth)}`} tone={n.growth < 0 ? 'down' : ''} />
            <Stat k="1人あたりGDP" v={money(n.gdp / n.pop)} />
            <Stat k="物価の上昇" v={pc1(n.infl)} tone={n.infl > 0.06 ? 'down' : ''} />
            <Stat k="失業率" v={pc1(n.unemp)} tone={n.unemp > 0.08 ? 'down' : ''} />
            <Stat k="政府債務" v={`GDPの${(n.debt / n.gdp * 100).toFixed(0)}%`} sub={`金利 ${pc1(n.rate)}`} tone={n.debt / n.gdp > 1.3 ? 'down' : ''} />
            <Stat k="人口" v={people(n.pop)} />
          </div>
          <div class="nmeters">
            <div><span>支持率</span><Bar v={n.approval} tone={n.approval < 40 ? 'neg' : 'pos'} /><b class="num">{n.approval.toFixed(0)}%</b></div>
            <div><span>幸福度</span><Bar v={n.happy} tone="pos" /><b class="num">{n.happy.toFixed(0)}</b></div>
            <div><span>安定度</span><Bar v={n.stability} tone={n.stability < 35 ? 'neg' : 'pos'} /><b class="num">{n.stability.toFixed(0)}</b></div>
            <div><span>教育</span><Bar v={n.edu} /><b class="num">{n.edu.toFixed(0)}</b></div>
            <div><span>医療</span><Bar v={n.health} /><b class="num">{n.health.toFixed(0)}</b></div>
            <div><span>インフラ</span><Bar v={n.infra} /><b class="num">{n.infra.toFixed(0)}</b></div>
            <div><span>技術</span><Bar v={n.tech} /><b class="num">{n.tech.toFixed(0)}</b></div>
            {(n.exh > 0 || warsOf(s, n.id).length > 0) && <div><span>戦争疲弊</span><Bar v={n.exh} tone="neg" /><b class="num">{n.exh.toFixed(0)}</b></div>}
            {(avgDmg(s, n.id) > 0.5 || n.recon) && <div><span>復興率</span><Bar v={reconRate(s, n) * 100} tone="pos" /><b class="num">{(reconRate(s, n) * 100).toFixed(0)}%</b></div>}
          </div>
        </div>
      </section>
      <section class="panel ncol-4">
        <div class="panel-head"><h2>指導者</h2></div>
        <div class="panel-body">
          <div class="nleader"><span class="nface" style={{ background: `hsl(${L.hue} 45% 55%)` }} aria-hidden="true">{L.name.slice(0, 1)}</span><div><b>{L.name}</b><small>{L.age}歳・{L.sex === 'f' ? '女性' : '男性'}・{LEADER_BG[L.bg]?.name}・{L.party}</small></div></div>
          <dl class="nkv">
            <div><dt>就任</dt><dd>{ymText(Math.max(0, L.since))}</dd></div>
            <div><dt>次の選挙</dt><dd>{term ? `${Math.max(0, n.nextElect - s.m)}か月後（${term / 12}年ごと）` : '選挙なし'}</dd></div>
            <div><dt>経済</dt><dd class="num">{L.skill.econ}</dd></div><div><dt>外交</dt><dd class="num">{L.skill.dip}</dd></div>
            <div><dt>軍事</dt><dd class="num">{L.skill.mil}</dd></div><div><dt>行政</dt><dd class="num">{L.skill.adm}</dd></div>
          </dl>
          <p class="tiny sub">{d.issue}</p>
        </div>
      </section>
      <section class="panel ncol-7">
        <div class="panel-head"><h2>国内の地図</h2><div class="seg sm" role="group" aria-label="地図の表示">{MAP_MODES.filter((m) => m.k === 'dmg' || m.k === 'pol').map((m) => <button class={mode === m.k ? 'on' : ''} aria-pressed={mode === m.k} onClick={() => setMode(m.k)}>{m.k === 'pol' ? '支配' : m.name}</button>)}</div></div>
        <div class="panel-body">
          <WorldMapView s={s} me={n.id} mode={mode} focus={n.id} />
          <MapLegend mode={mode} />
          <table class="ntable" style={{ marginTop: 8 }}><thead><tr><th>地域</th><th>支配</th><th class="r">被害</th><th class="r">人口の目安</th></tr></thead><tbody>
            {d.provs.map((name, i) => { const p = Object.keys(NDEF).indexOf(n.id) * 3 + i; return <tr><td>{name}</td><td>{s.owner[p] !== n.id ? <span class="nng">✕ {N(s, s.owner[p]).name}に割譲</span> : s.ctrl[p] !== n.id ? <span class="nng">✕ {N(s, s.ctrl[p]).name}が占領</span> : <span class="nok">✓ 自国</span>}</td><td class="r num">{s.dmg[p].toFixed(0)}</td><td class="r num">{s.owner[p] === n.id ? people(n.pop / s.owner.filter((o) => o === n.id).length) : '—'}</td></tr>; })}
          </tbody></table>
        </div>
      </section>
      <section class="panel ncol-5">
        <div class="panel-head"><h2>国家診断</h2><span class="tiny sub">原因と改善案</span></div>
        <div class="panel-body nadv">
          {adv.map((a) => <a class={`nrp-adv lv${a.lv}`} href={href(a.go)}><span class="nrp-who"><span aria-hidden="true">{a.lv === 3 ? '‼ 緊急' : a.lv === 2 ? '！ 重要' : '・'}</span> {a.who}</span><span>{a.t}</span>{a.fix && <small>改善案：{a.fix}</small>}</a>)}
        </div>
      </section>
      <section class="panel ncol-12">
        <div class="panel-head"><h2>緊張度</h2><a class="small" href={href('dip')}>外交へ</a></div>
        <div class="panel-body row wrap" style={{ gap: 12 }}>
          <Tens v={s.wd} label="世界" /><Tens v={s.rg[d.region]} label="自国の地域" />
          {Object.entries(s.bi).filter(([k]) => k.split('-').includes(n.id)).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => { const o = k.split('-').find((x) => x !== n.id)!; return <a href={href(`dip/${o}`)}><Tens v={v} label={N(s, o).name} /></a>; })}
        </div>
      </section>
    </div>
  );
}
