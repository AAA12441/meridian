// 国家運営：技術・建設（研究と施設）
import { useState } from 'preact/hooks';
import { provName } from '../../../engine/nation/data';
import { BUILDS, BLD, RESEARCH, RES } from '../../../engine/nation/content';
import { N, ownProvs } from '../../../engine/nation/core';
import { act, nrev, sim } from '../nstore';
import { Bar, money } from '../parts';
import { fxText } from './Domestic';

export function BuildPage() {
  nrev.value;
  const s = sim!.s, n = N(s, s.player);
  const provs = ownProvs(s, n.id).filter((p) => s.ctrl[p] === n.id);
  const [prov, setProv] = useState(provs[0] ?? -1);
  const running = Object.values(n.res).filter((v) => v < 1).length;
  return (
    <div class="ngrid">
      <section class="panel ncol-6">
        <div class="panel-head"><h2>研究</h2><span class="tiny sub">同時に2つまで（進行中 {running}）・技術 {n.tech.toFixed(0)}</span></div>
        <div class="panel-body nlist">
          {RESEARCH.map((r) => { const v = n.res[r.id], done = (v ?? 0) >= 1, lock = !!r.need && !((n.res[r.need] ?? 0) >= 1); return (
            <div class={`nitem ${done ? 'done' : ''}`}>
              <div class="nitem-h"><b>{r.name}</b><span class="tiny sub">{r.field}・{r.months}か月（研究予算で前後）</span></div>
              <small>{r.note}・{fxText(r.fx)}</small>
              {v !== undefined && !done && <Bar v={v * 100} tone="pos" label={`${r.name}の進み`} />}
              <div class="nitem-f">{done ? <span class="nok">✓ 完了</span> : v !== undefined ? <span class="nwait">… 研究中 {(v * 100).toFixed(0)}%</span> : lock ? <span class="sub tiny">🔒 先に「{RES[r.need!].name}」</span> : <button class="btn sm" onClick={() => act(() => sim!.startResearch(r.id))}>研究を始める</button>}</div>
            </div>); })}
        </div>
      </section>
      <section class="panel ncol-6">
        <div class="panel-head"><h2>建設</h2>
          <label class="small">地域 <select value={prov} onChange={(e) => setProv(Number((e.target as HTMLSelectElement).value))} aria-label="建設する地域">{provs.map((p) => <option value={p}>{provName(p)}</option>)}</select></label></div>
        <div class="panel-body nlist">
          {n.build.length > 0 && <div class="nitem"><div class="nitem-h"><b>建設中</b></div>{n.build.map((b) => <div class="nbuild"><span>{BLD[b.id].name}（{provName(b.prov)}）</span><Bar v={(1 - b.left / BLD[b.id].months) * 100} tone="pos" /><span class="num tiny">あと{b.left}か月</span></div>)}</div>}
          {BUILDS.map((b) => { const have = n.built[b.id] ?? 0, inq = n.build.filter((x) => x.id === b.id).length, full = have + inq >= b.max; return (
            <div class="nitem">
              <div class="nitem-h"><b>{b.name}</b><span class="tiny sub">完成 {have}／上限 {b.max}</span></div>
              <small>{b.note}・{fxText(b.fx)}</small>
              <div class="nitem-f"><span class="tiny">建設費 <b class="num">{money(b.cost * n.gdp)}</b>・{b.months}か月・維持 年{money(b.upkeep * n.gdp)}</span>
                <button class="btn sm" disabled={full || prov < 0} onClick={() => act(() => sim!.startBuild(b.id, prov))}>{full ? '上限です' : '建設する'}</button></div>
            </div>); })}
          {!provs.length && <p class="nng small">自国が支配している地域がないため、建設できません。</p>}
        </div>
      </section>
    </div>
  );
}
