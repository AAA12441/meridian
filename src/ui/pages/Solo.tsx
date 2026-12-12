// 小さな個人事業（v26.3）。少ない元手で始めて、利益で拡大していく序盤の稼ぎ口
import { useState } from 'preact/hooks';
import { Store as StoreIcon } from 'lucide-preact';
import { SOLO_DEFS, SOLO_MAX_LV, type SoloId } from '../../engine/solo';
import { game, rev, toast } from '../store';
import { Empty, Modal } from '../components/common';
import { cls, shortYen, yen } from '../format';
import { sfx } from '../sfx';
import '../../styles/solo.css';

const paybackText = (d: number) => (Number.isFinite(d) ? (d >= 240 ? `約${(d / 240).toFixed(1)}年` : d >= 20 ? `約${(d / 20).toFixed(1)}か月` : `約${d}日`) : '—');

function SellConfirm({ id, onClose }: { id: SoloId; onClose: () => void }) {
  rev.value;
  const q = game.solo.quote(id)!;
  const sell = () => {
    const r = game.solo.sell(id);
    if (!r.ok) { sfx.play('error'); toast(r.error, 'neg'); return; }
    sfx.play('coin');
    toast(`「${q.def.name}」を${yen(r.amount)}で売却しました`, 'neu');
    onClose();
  };
  return (
    <Modal title={`「${q.def.name}」をやめる`} onClose={onClose}>
      <p class="small">これまでにかけた費用の半分（<b class="num">{yen(q.resale)}</b>）を受け取って、事業をやめます。レベルは0に戻ります。</p>
      <div class="row sheet-actions" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
        <button class="btn" onClick={onClose}>やめない</button>
        <button class="btn sell" onClick={sell}>売却する</button>
      </div>
    </Modal>
  );
}

export function Solo() {
  rev.value;
  const g = game, so = g.solo, st = so.st;
  const [sellId, setSellId] = useState<SoloId | null>(null);
  const daily = so.dailyEstimate();
  const recent = st.days.slice(-20).reduce((a, x) => a + x.p, 0);
  const invest = (id: SoloId) => {
    const r = so.invest(id);
    if (!r.ok) { sfx.play('error'); toast(r.error, 'neg'); return; }
    sfx.play('coin');
    const d = SOLO_DEFS.find((x) => x.id === id)!;
    toast(r.lv === 1 ? `「${d.name}」を始めました` : `「${d.name}」をレベル${r.lv}にしました`, 'pos', '利益は毎日、現金に入ります');
  };
  return (
    <div class="stack">
      <div class="page-head"><div><h1>個人事業</h1><p>少ない元手で始められる小さな商売です。利益は毎日、現金に入ります。稼いだお金で事業を広げたり、株・不動産・起業へ進んだりできます</p></div></div>
      <section class="panel">
        <div class="panel-head"><h2><StoreIcon />事業の状況</h2></div>
        <div class="panel-body">
          <div class="so-sum">
            <div><span class="tiny sub">1日の利益の目安</span><b class="num up">{yen(daily)}</b></div>
            <div><span class="tiny sub">直近20日（1か月）の利益</span><b class="num">{yen(recent)}</b></div>
            <div><span class="tiny sub">これまでの利益</span><b class="num">{yen(st.totals.earned)}</b></div>
            <div><span class="tiny sub">売却したときの額</span><b class="num">{yen(so.assets())}</b></div>
          </div>
          <p class="tiny sub" style={{ margin: '10px 0 0' }}>利益は景気と物価で変わり、日によって上下します。レベルを上げるほど1日の利益は増えますが、費用の伸びのほうが大きいので、元が取れるまでの日数は長くなります。やめると、かけた費用の半分が戻ります。</p>
        </div>
      </section>
      <div class="so-grid" style={{ marginTop: 0 }}>
        {SOLO_DEFS.map((d) => {
          const q = so.quote(d.id)!;
          const can = q.next !== null && q.cost <= g.s.cash;
          const b = so.owned(d.id);
          return (
            <section class={cls('panel so-card', q.lv > 0 && 'on')} key={d.id}>
              <div class="so-head">
                <b>{d.name}</b>
                <span class="so-lv">{q.lv > 0 ? `レベル ${q.lv} / ${SOLO_MAX_LV}` : '未開業'}</span>
              </div>
              <p class="tiny sub so-desc">{d.desc}</p>
              <div class="so-bars" aria-hidden="true">{Array.from({ length: SOLO_MAX_LV }, (_, i) => <i class={cls(i < q.lv && 'on')} />)}</div>
              <dl class="so-dl">
                <div><dt>いまの1日の利益</dt><dd class="num">{q.lv > 0 ? yen(q.now) : '—'}</dd></div>
                {q.next !== null && <div><dt>{q.lv === 0 ? '開業後の1日の利益' : `レベル${q.next}の1日の利益`}</dt><dd class="num up">{yen(q.after)}</dd></div>}
                {q.next !== null && <div><dt>元が取れるまで</dt><dd>{paybackText(q.payback)}</dd></div>}
                {b && <div><dt>これまでの利益</dt><dd class="num">{shortYen(b.earned)}</dd></div>}
              </dl>
              <div class="so-actions">
                {q.next !== null
                  ? <button class="btn buy" disabled={!can} title={!can ? `現金が足りません（現金 ${yen(g.s.cash)}）` : undefined} onClick={() => invest(d.id)}>{q.lv === 0 ? '始める' : 'レベルを上げる'}（{shortYen(q.cost)}）</button>
                  : <span class="tiny sub">最高レベルです</span>}
                {b && <button class="btn ghost sm" onClick={() => setSellId(d.id)}>やめる（{shortYen(q.resale)}）</button>}
              </div>
            </section>
          );
        })}
      </div>
      {!st.biz.length && <Empty>まずは元手の小さい「フリマ・中古品の転売」から始めると、序盤の資金を増やしやすくなります。</Empty>}
      {sellId && <SellConfirm id={sellId} onClose={() => setSellId(null)} />}
    </div>
  );
}
