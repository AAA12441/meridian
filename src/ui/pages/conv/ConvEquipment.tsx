import { LayoutGrid, Wrench } from 'lucide-preact';
import { EQUIPMENT, LAYOUTS, TYPE_MAP, type EquipId, type LayoutId } from '../../../engine/conv/data';
import { currentStore, game, rev, toast } from '../../store';
import { cls, yen } from '../../format';
import { sfx } from '../../sfx';
import { play as playSfx } from '../../../audio/sounds';
import { ConvShell } from './common';

export function ConvEquipment() {
  rev.value;
  const st = currentStore();
  return (
    <ConvShell title="設備・拡張" desc="設備を増やすと取り扱える商品や処理能力が増え、店舗のドット絵にも反映されます。設備は維持費がかかります">
      {st && (() => {
        const conv = game.conv;
        const t = TYPE_MAP[st.type];
        const lv = conv.hqLevel();
        const autoMult = conv.automationMult();
        const up = (id: EquipId) => {
          if (!game.guard(`eq:${id}`, 400)) return;
          const r = conv.upgrade(st, id);
          if (!r.ok) { toast(r.error ?? '購入できませんでした', 'neg'); sfx.play('error'); return; }
          playSfx('cv.equip'); toast('設備を導入しました', 'pos'); game.afterChange();
        };
        return (
          <div class="stack">
            <p class="small sub">店舗タイプ「{t.name}」の設備上限はレベル{t.max}です。自動化設備の価格係数は現在 <b class="num">×{autoMult.toFixed(2)}</b>（AI関連株が上がると技術革新で安くなります）。設備の評価額は購入額から3年かけて30%まで減価します。</p>
            <div class="equip-grid">
              {EQUIPMENT.map((e) => {
                const cur = st.equip[e.id] ?? 0;
                const cap = ['aiForecast', 'autoOrder'].includes(e.id) ? 1 : e.id === 'coffee' || e.id === 'hotsnack' || e.id === 'parking' ? Math.min(3, t.max) : t.max;
                const maxed = cur >= cap;
                const locked = lv < e.unlock;
                const cost = conv.equipCost(e.id, cur + 1);
                const broken = st.broken[e.id] !== undefined;
                const maint = Math.round(e.cost * 0.0009 * game.s.conv.priceLevel);
                return (
                  <section class={cls('panel equip', cur > 0 && 'owned', locked && 'locked')}>
                    <div class="panel-body">
                      <div class="row between"><b>{e.name}</b><span class="num small">Lv {cur}/{cap}</span></div>
                      <div class="lv-pips">{Array.from({ length: cap }, (_, i) => <i class={cls(i < cur && 'on')} />)}</div>
                      <p class="tiny sub" style={{ minHeight: 32 }}>{e.desc}</p>
                      {broken && <p class="tiny down"><Wrench size={11} /> 故障中（{(st.broken[e.id] ?? 0) + 1}日目に復旧）</p>}
                      <div class="row between" style={{ marginTop: 8 }}>
                        <span class="tiny sub">維持費 {yen(maint)}/日・段階</span>
                        <button class={cls('btn sm', !maxed && !locked && 'gold')} disabled={maxed || locked} onClick={() => up(e.id)}>
                          {locked ? `本部Lv${e.unlock}で解放` : maxed ? '最大' : `${cur ? '強化' : '導入'} ${yen(cost)}`}
                        </button>
                      </div>
                    </div>
                  </section>
                );
              })}
            </div>
            <section class="panel">
              <div class="panel-head"><h2><LayoutGrid />店舗レイアウト</h2><span class="tiny sub">変更は無料。売れ方と作業負担が変わります</span></div>
              <div class="panel-body layout-grid">
                {LAYOUTS.map((l) => (
                  <button class={cls('pick', st.layout === l.id && 'on')} onClick={() => { st.layout = l.id as LayoutId; game.afterChange(); sfx.play('click'); }} aria-pressed={st.layout === l.id}>
                    <svg viewBox="0 0 60 36" width="120" height="72" aria-hidden="true" shape-rendering="crispEdges">
                      <rect width="60" height="36" fill="#e4dbc5" /><rect y="0" width="60" height="4" fill="#9cc3da" />
                      {l.id === 'standard' && [8, 16, 24].map((y) => <rect x="12" y={y} width="34" height="3" fill="#a58d68" />)}
                      {l.id === 'loop' && <><rect x="10" y="10" width="38" height="3" fill="#a58d68" /><rect x="10" y="10" width="3" height="16" fill="#a58d68" /><rect x="45" y="10" width="3" height="16" fill="#a58d68" /><rect x="18" y="18" width="22" height="3" fill="#a58d68" /></>}
                      {l.id === 'impulse' && <>{[8, 16].map((y) => <rect x="12" y={y} width="34" height="3" fill="#a58d68" />)}<rect x="4" y="26" width="20" height="3" fill="#f2a65a" /></>}
                      <rect x="2" y="29" width="18" height="4" fill="#8a6b4f" /><rect x="26" y="33" width="8" height="3" fill="#a9d6e5" />
                    </svg>
                    <b>{l.name}</b><span class="tiny sub">{l.desc}</span>
                  </button>
                ))}
              </div>
            </section>
          </div>
        );
      })()}
    </ConvShell>
  );
}
