import { Activity, Bell, Boxes, Users } from 'lucide-preact';
import { AREA_MAP, CAT_MAP, PRODUCTS, SHIFTS, SLOT_LABELS, SLOT_SHIFT, TYPE_MAP } from '../../../engine/conv/data';
import { grossProfit, opProfit } from '../../../engine/conv/sim';
import { convStoreId, currentStore, game, hrefOf, rev } from '../../store';
import { StoreCanvas } from '../../components/conv/StoreCanvas';
import { Empty } from '../../components/common';
import { cls, signedYen, tone, yen } from '../../format';
import { Assistant, CampaignPanel, ConvShell, DecisionCards, ManagerCard } from './common';

function Gauge({ label, value, warn }: { label: string; value: number; warn?: number }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div class="gauge">
      <div class="row between small"><span class="sub">{label}</span><span class={cls('num', warn !== undefined && v < warn ? 'down' : '')}>{Math.round(v)}</span></div>
      <div class="bar"><i style={{ width: `${v}%`, background: warn !== undefined && v < warn ? 'var(--down)' : 'var(--warm)' }} /></div>
    </div>
  );
}

export function ConvView() {
  rev.value;
  const st = currentStore();
  const c = game.s.conv;
  return (
    <ConvShell title="コンビニ経営" desc="店舗の営業はゲーム内時間とともに進み、株式市場やカジノを見ている間も続きます">
      {st && (() => {
        const conv = game.conv;
        const t = TYPE_MAP[st.type];
        const d = st.today;
        const slot = game.s.tick % 8;
        const shift = SLOT_SHIFT[slot];
        const onDuty = st.staff.filter((x) => x.shifts[shift] && !x.absentToday).length;
        const lowStock = st.prods.map((p, i) => ({ p, i })).filter(({ p, i }) => p.carry && conv.sellable(st, i) && conv.stockOf(p) <= Math.max(1, p.min * 0.5)).length;
        const transit = c.deliveries.filter((x) => x.storeId === st.id).length;
        const yesterday = st.history[st.history.length - 1];
        const maxSlot = Math.max(1, ...d.slots, ...(yesterday?.slots ?? []));
        const alerts = c.alerts.filter((a) => a.storeId === st.id).slice(0, 6);
        return (
          <div class="conv-layout">
            <aside class="panel conv-side">
              <div class="panel-head"><h2>店舗</h2><a class="link" href={hrefOf('/conv/stores')}>一覧</a></div>
              <div class="store-list">
                {c.stores.slice(0, 30).map((s) => {
                  const op = s.history.length ? opProfit(s.history[s.history.length - 1]) : 0;
                  return (
                    <button class={cls('store-item', s.id === st.id && 'on')} onClick={() => (convStoreId.value = s.id)}>
                      <span class="ellipsis">{s.name}</span>
                      <span class={cls('num tiny', tone(op))}>{s.open ? (s.history.length ? signedYen(op) : '開店日') : '休業中'}</span>
                    </button>
                  );
                })}
                {c.stores.length > 30 && <p class="tiny sub" style={{ padding: 8 }}>ほか{c.stores.length - 30}店舗は「店舗一覧」で確認できます</p>}
              </div>
              <div class="conv-menu">
                <a href={hrefOf('/conv/products')}>商品・仕入れ</a>
                <a href={hrefOf('/conv/inventory')}>在庫管理{lowStock > 0 && <span class="badge-dot">{lowStock}</span>}</a>
                <a href={hrefOf('/conv/staff')}>従業員管理</a>
                <a href={hrefOf('/conv/equipment')}>設備・拡張</a>
                <a href={hrefOf('/conv/analytics')}>経営分析</a>
              </div>
            </aside>
            <section class="panel conv-stage">
              <div class="panel-head">
                <h2><Activity />{st.name}</h2>
                <span class="tiny sub">{t.name}・{AREA_MAP[st.area].name}・売場{t.floor}坪{!st.open && '・休業中'}</span>
              </div>
              <StoreCanvas store={st} />
              <div class="stage-foot small">
                <span>この3時間の来店 <b class="num">{(game.conv.visual?.storeId === st.id ? game.conv.visual.customers : 0).toLocaleString()}</b>人</span>
                <span>勤務中 <b class="num">{onDuty}</b>人（{SHIFTS[shift].short}）</span>
                <span>配送中 <b class="num">{transit}</b>便</span>
                <span class="mute">描いているのは来店客の一部です。金額は実際の会計額です</span>
              </div>
            </section>
            <aside class="stack conv-right">
              <ManagerCard />
              <CampaignPanel />
              <section class="panel">
                <div class="panel-head"><h2>本日の営業</h2><span class="tiny sub">{SLOT_LABELS[slot]}台</span></div>
                <div class="panel-body">
                  <dl class="dl" style={{ gridTemplateColumns: '1fr', margin: 0 }}>
                    <div><dt>売上高</dt><dd>{yen(d.rev)}</dd></div>
                    <div><dt>粗利益</dt><dd class={tone(grossProfit(d))}>{yen(Math.round(grossProfit(d)))}</dd></div>
                    <div><dt>営業利益（経費は締め時に計上）</dt><dd class={tone(opProfit(d))}>{signedYen(Math.round(opProfit(d)))}</dd></div>
                    <div><dt>来店客数</dt><dd>{d.cust.toLocaleString()}人{d.lost > 0 && <span class="down">（逃した客 {d.lost}）</span>}</dd></div>
                    <div><dt>客単価</dt><dd>{d.cust ? yen(Math.round(d.rev / d.cust)) : '—'}</dd></div>
                    <div><dt>前日の営業利益</dt><dd class={yesterday ? tone(opProfit(yesterday)) : ''}>{yesterday ? signedYen(Math.round(opProfit(yesterday))) : '—'}</dd></div>
                  </dl>
                  <div class="slot-bars" aria-label="時間帯別売上">
                    {d.slots.map((v, i) => (
                      <div title={`${SLOT_LABELS[i]}台 ${yen(v)}`}>
                        <i style={{ height: `${(v / maxSlot) * 100}%` }} class={cls(i === slot && 'now')} />
                        {yesterday && <u style={{ bottom: `${(yesterday.slots[i] / maxSlot) * 100}%` }} />}
                        <span>{i * 3}</span>
                      </div>
                    ))}
                  </div>
                  <p class="tiny mute">棒＝本日、線＝前日（3時間ごとの売上）</p>
                </div>
              </section>
              <section class="panel">
                <div class="panel-head"><h2><Users />店舗の状態</h2></div>
                <div class="panel-body stack" style={{ gap: 8 }}>
                  <Gauge label="顧客満足度" value={st.satisfaction} warn={55} />
                  <Gauge label="評判" value={st.reputation} warn={40} />
                  <Gauge label="清潔度" value={st.cleanliness} warn={50} />
                  <Gauge label="レジ処理の余裕" value={st.lastQueue * 100} warn={85} />
                  <Gauge label="品出しの充足" value={st.lastRestock * 100} warn={80} />
                  <Gauge label="品ぞろえ" value={conv.assortment(st) * 100} warn={60} />
                </div>
              </section>
            </aside>
            <div class="conv-bottom">
              <DecisionCards />
              <div class="grid g-12">
                <section class="panel span-6">
                  <div class="panel-head"><h2><Bell />お知らせ</h2></div>
                  {alerts.length === 0 ? <Empty>新しいお知らせはありません。</Empty> : (
                    <div class="alert-list">{alerts.map((a) => <p class={cls('small', a.tone)}>{a.text}</p>)}</div>
                  )}
                </section>
                <div class="span-6"><Assistant /></div>
                <section class="panel span-12">
                  <div class="panel-head"><h2><Boxes />売れ筋（本日）</h2><a class="link" href={hrefOf('/conv/products')}>商品・仕入れ</a></div>
                  <div class="top-items">
                    {st.prods.map((p, i) => ({ p, i })).filter(({ p }) => p.soldToday > 0).sort((a, b) => b.p.soldToday - a.p.soldToday).slice(0, 8).map(({ p, i }) => (
                      <div class="top-item"><span class="ellipsis">{PRODUCTS[i].name}</span><span class="tiny sub">{CAT_MAP[PRODUCTS[i].cat].name}</span><b class="num">{p.soldToday}個</b><span class="num tiny">在庫 {conv.stockOf(p)}</span></div>
                    ))}
                    {st.prods.every((p) => p.soldToday === 0) && <p class="small sub" style={{ padding: 12 }}>本日はまだ売れていません。{st.prods.every((p) => !p.lots.length) ? '商品を仕入れてください。' : ''}</p>}
                  </div>
                </section>
              </div>
            </div>
          </div>
        );
      })()}
    </ConvShell>
  );
}
