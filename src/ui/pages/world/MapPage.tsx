// 世界地図（全画面）：表示モードの切り替えと国の概要
import { useState } from 'preact/hooks';
import { ArrowRight, X } from 'lucide-preact';
import { COUNTRY_DEFS, COUNTRY_MAP, INDEX_NAME, nominalGdp } from '../../../engine/wx';
import { ratingLabel } from '../../../engine/wx/model';
import type { CountryId } from '../../../engine/wx/types';
import { game, hrefOf, rev } from '../../store';
import { cls } from '../../format';
import { WorldMap } from '../../components/wx/WorldMap';
import { MAP_MODES, modeInfo, stockChange, type MapMode } from '../../components/wx/mapModes';
import { Flag } from '../../components/wx/Flag';
import { PhaseTag, cho, fxv, popFmt, pp, sp, sr, toneOf } from '../../components/wx/util';

export function MapPage() {
  rev.value;
  const [mode, setMode] = useState<MapMode>('political');
  const [sel, setSel] = useState<CountryId | null>(null);
  const info = modeInfo(mode);
  const c = sel ? game.wx.country(sel) : null;
  const d = sel ? COUNTRY_MAP[sel] : null;
  return (
    <>
      <div class="page-head"><div><h1>世界地図</h1><p>22か国の経済を色分けして比較します。国を選ぶと概要を表示します</p></div></div>
      <div class="wx-modes" role="tablist" aria-label="地図の表示モード">
        {MAP_MODES.map((m) => <button role="tab" aria-selected={mode === m.id} class={cls('chip', mode === m.id && 'on')} onClick={() => setMode(m.id)}>{m.label}</button>)}
      </div>
      <div class="grid g-12">
        <section class="panel span-9 wx-mappanel">
          <WorldMap mode={mode} selected={sel} onSelect={(id) => setSel(id === sel ? null : id)} />
        </section>
        <aside class="span-3 stack">
          {c && d ? (
            <section class="panel">
              <div class="panel-head">
                <h2><Flag spec={d.flag} size={22} />{d.name}</h2>
                <button class="icon-btn" aria-label="選択を解除" onClick={() => setSel(null)}><X /></button>
              </div>
              <div class="panel-body stack" style={{ gap: 8 }}>
                <div class="row wrap" style={{ gap: 6 }}><PhaseTag p={c.phase} /><span class="tag">格付け {ratingLabel(c)}</span><span class="tag">{d.gov}</span></div>
                <div class="small gold">{info.val[sel!]}</div>
                <dl class="dl one">
                  <div><dt>名目GDP</dt><dd>{cho(nominalGdp(c))}</dd></div>
                  <div><dt>実質成長率</dt><dd class={toneOf(c.growth - 1)}>{sp(c.growth)}</dd></div>
                  <div><dt>インフレ率</dt><dd>{pp(c.infl)}</dd></div>
                  <div><dt>政策金利</dt><dd>{pp(c.rate, 2)}</dd></div>
                  <div><dt>失業率</dt><dd>{pp(c.unemp)}</dd></div>
                  <div><dt>人口</dt><dd>{popFmt(c.pop)}</dd></div>
                  <div><dt>{INDEX_NAME[c.id]}</dt><dd class={toneOf(stockChange(c).r)}>{Math.round(c.stk).toLocaleString('ja-JP')}（{sr(stockChange(c).r)}）</dd></div>
                  {sel !== 'mizuho' && <div><dt>1{d.ccy.name}</dt><dd>{fxv(c.fx)}円</dd></div>}
                </dl>
                <a class="btn gold block" href={hrefOf(`/world/country/${sel}`)}>国家の詳細を見る<ArrowRight /></a>
              </div>
            </section>
          ) : (
            <section class="panel">
              <div class="panel-head"><h2>国の一覧</h2><span class="tiny sub">{MAP_MODES.find((m) => m.id === mode)!.label}</span></div>
              <ul class="wx-list">
                {COUNTRY_DEFS.map((x) => (
                  <li><button onClick={() => setSel(x.id)}><span class="sw" style={{ background: info.fill[x.id] }} /><Flag spec={x.flag} size={16} /><span class="nm">{x.short}</span><span class="v tiny sub">{info.val[x.id]}</span></button></li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </>
  );
}
