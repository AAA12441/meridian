import { useState } from 'preact/hooks';
import { Building2, Crown, Factory, Handshake, Package, Pencil, Settings2, Truck } from 'lucide-preact';
import { AREAS, AREA_MAP, CATEGORIES, HQ_LEVELS, LOGISTICS_COST, PB_COST, FRANCHISE_COST, PRODUCTS, TYPE_MAP, type AreaId, type CategoryId } from '../../../engine/conv/data';
import { opProfit } from '../../../engine/conv/sim';
import type { Store } from '../../../engine/conv/types';
import { convStoreId, game, navigate, rev, toast } from '../../store';
import { Empty, Modal } from '../../components/common';
import { cls, shortYen, signedYen, tone, yen } from '../../format';
import { sfx } from '../../sfx';
import { ConvShell, SellStoreModal } from './common';
import { isMobile } from '../../components/common';

type SortKey = 'rev' | 'profit' | 'cust' | 'sat';

export function ConvStores() {
  rev.value;
  const conv = game.conv;
  const c = game.s.conv;
  const [sort, setSort] = useState<SortKey>('profit');
  const [sellId, setSellId] = useState<number | null>(null);
  const [renameId, setRenameId] = useState<number | null>(null);
  const [nameDraft, setNameDraft] = useState('');
  const [chainDraft, setChainDraft] = useState<string | null>(null);
  const [fcArea, setFcArea] = useState<AreaId>('residential');
  const [gp, setGp] = useState<{ pi: number; price: string }>({ pi: 0, price: '' });
  const lv = conv.hqLevel();
  const next = HQ_LEVELS[lv];
  const avg7 = (s: Store, f: (r: any) => number) => { const h = s.history.slice(-7); return h.length ? h.reduce((a, r) => a + f(r), 0) / h.length : 0; };
  const rows = c.stores.map((s) => ({ s, rev: avg7(s, (r) => r.rev), profit: avg7(s, opProfit), cust: avg7(s, (r) => r.cust), sat: s.satisfaction }))
    .sort((a, b) => b[sort] - a[sort]);
  const res = (r: { ok: boolean; error?: string }, ok: string) => { if (!r.ok) { toast(r.error ?? 'できませんでした', 'neg'); sfx.play('error'); } else { toast(ok, 'gold'); sfx.play('coin'); } game.afterChange(); };
  const sellTarget = c.stores.find((s) => s.id === sellId);
  return (
    <ConvShell title="店舗一覧・本部" desc="多店舗経営・チェーン名・フランチャイズ・自社ブランド・物流センターを管理します" needStore={false}>
      <div class="grid g-12">
        <section class="panel span-7">
          <div class="panel-head"><h2><Crown />本部</h2>
            {chainDraft === null
              ? <button class="link" onClick={() => setChainDraft(c.chainName)}><Pencil />チェーン名を変更</button>
              : <div class="row"><input class="input" style={{ width: 180 }} value={chainDraft} maxLength={16} onInput={(e) => setChainDraft((e.target as HTMLInputElement).value)} aria-label="チェーン名" /><button class="btn sm gold" onClick={() => { if (chainDraft.trim()) c.chainName = chainDraft.trim(); setChainDraft(null); game.afterChange(); }}>保存</button></div>}
          </div>
          <div class="panel-body">
            <div class="row between wrap"><div><div class="tiny sub">チェーン名</div><div style={{ fontFamily: 'var(--conv-display)', fontSize: 22 }}>{c.chainName}</div></div>
              <div class="right"><div class="tiny sub">本部レベル</div><div class="num" style={{ fontSize: 18 }}>Lv{lv} {HQ_LEVELS[lv - 1].name}</div></div></div>
            <div class="row wrap small" style={{ gap: 18, marginTop: 10 }}>
              <span>直営 <b class="num">{c.stores.length}</b>店</span><span>加盟店 <b class="num">{c.franchises.length}</b>店</span>
              <span>累計営業利益 <b class={cls('num', tone(c.cumOpProfit))}>{signedYen(Math.round(c.cumOpProfit))}</b></span>
              <span>本部管理費 <b class="num">{yen(conv.hqOverhead())}</b>/日</span>
            </div>
            {next && (
              <div style={{ marginTop: 10 }}>
                <div class="tiny sub">次のレベル（{next.name}）：累計営業利益 {shortYen(next.profit)}・店舗数 {next.stores}（加盟店を含む）</div>
                <div class="bar" style={{ height: 6, marginTop: 4 }}><i style={{ width: `${Math.min(100, Math.max(0, (c.cumOpProfit / next.profit) * 100))}%`, background: 'var(--gold)' }} /></div>
                <div class="tiny sub" style={{ marginTop: 4 }}>解放：{next.unlocks.join('・')}</div>
              </div>
            )}
          </div>
        </section>
        <section class="panel span-5">
          <div class="panel-head"><h2><Settings2 />全店舗一括管理</h2>{!conv.unlocked('global') && <span class="tiny sub">一部は本部Lv4</span>}</div>
          <div class="panel-body stack" style={{ gap: 8 }}>
            <div class="row wrap" style={{ gap: 6 }}>
              <select class="input" style={{ flex: '1 1 160px' }} value={gp.pi} onChange={(e) => setGp({ ...gp, pi: Number((e.target as HTMLSelectElement).value) })} aria-label="一括価格を設定する商品">
                {PRODUCTS.map((p, i) => <option value={i}>{p.name}</option>)}
              </select>
              <input class="input num" style={{ width: 90 }} placeholder={String(Math.round(conv.refPrice(gp.pi)))} value={gp.price} onInput={(e) => setGp({ ...gp, price: (e.target as HTMLInputElement).value })} aria-label="価格" />
              <button class="btn sm" disabled={!(Number(gp.price) > 0) || !c.stores.length} onClick={() => { conv.setGlobalPrice(gp.pi, Number(gp.price)); game.afterChange(); toast(`全店舗の「${PRODUCTS[gp.pi].name}」を${yen(Number(gp.price))}にしました`, 'pos'); }}>全店に一括設定</button>
            </div>
            <button class="btn sm" disabled={!c.stores.length} onClick={() => { let n = 0; for (const s of c.stores) if (s.staff.some((x) => x.role === 'manager')) { s.delegated = true; n++; } game.afterChange(); toast(`${n}店舗を店長に任せました`, 'pos'); }}>店長のいる全店舗を店長に任せる</button>
            <button class="btn sm" disabled={!c.stores.length || !conv.unlocked('autoPrice')} onClick={() => { for (const s of c.stores) { s.autoPrice = true; conv.optimizePrices(s); } game.afterChange(); toast('全店舗で自動価格最適化を有効にしました', 'pos'); }}>全店舗で自動価格最適化（Lv4）</button>
            <button class="btn sm" disabled={!c.stores.length || !conv.unlocked('autoShift')} onClick={() => { for (const s of c.stores) { s.autoShift = true; conv.autoShift(s); s.autoDiscount = true; } game.afterChange(); toast('全店舗で自動シフト・自動値引きを有効にしました', 'pos'); }}>全店舗で自動シフト・自動値引き（Lv2）</button>
          </div>
        </section>
      </div>
      <section class="panel">
        <div class="panel-head"><h2><Building2 />店舗ランキング（直近7日平均）</h2>
          <div class="seg">{([['profit', '利益'], ['rev', '売上'], ['cust', '客数'], ['sat', '満足度']] as [SortKey, string][]).map(([k, l]) => <button class={cls(sort === k && 'on')} onClick={() => setSort(k)}>{l}</button>)}</div>
        </div>
        {rows.length === 0 ? <Empty>まだ店舗がありません。右上の「新規出店」から始めましょう。</Empty> : isMobile.value ? (
          <div class="mcards">{rows.map((r, i) => (
            <div class="mcard store-mcard">
              <div class="row between" style={{ gap: 8 }}>
                <button class="link" style={{ color: 'var(--text)', fontSize: 14, fontWeight: 700 }} onClick={() => { convStoreId.value = r.s.id; navigate('/conv'); }}>{i + 1}. {r.s.name}</button>
                {!r.s.open ? <span class="tag neg">休業中</span> : r.s.delegated && conv.hasManager(r.s) ? <span class="tag gold">店長</span> : <span class="tag">直接</span>}
              </div>
              <div class="tiny sub">{TYPE_MAP[r.s.type].name}・{AREA_MAP[r.s.area].name}{conv.supportDaysLeft(r.s) > 0 ? `・開業支援あと${conv.supportDaysLeft(r.s)}日` : ''}</div>
              <div class="mgrid">
                <div><span class="tiny sub">売上/日</span><b class="num">{shortYen(Math.round(r.rev))}</b></div>
                <div><span class="tiny sub">利益/日</span><b class={cls('num', tone(r.profit))}>{signedYen(Math.round(r.profit))}</b></div>
                <div><span class="tiny sub">売却額</span><b class="num">{shortYen(conv.saleQuote(r.s).total)}</b></div>
              </div>
              <div class="row" style={{ gap: 6, marginTop: 8 }}>
                <button class="btn sm ghost" onClick={() => { conv.setOpen(r.s, !r.s.open); game.afterChange(); }}>{r.s.open ? '休業' : '再開'}</button>
                <button class="btn sm ghost danger" style={{ marginLeft: 'auto' }} onClick={() => setSellId(r.s.id)}>売却</button>
              </div>
            </div>
          ))}</div>
        ) : (
          <div class="table-wrap"><table class="t">
            <thead><tr><th class="num">順位</th><th>店舗</th><th>タイプ・立地</th><th class="num">売上/日</th><th class="num">営業利益/日</th><th class="num">客数/日</th><th class="num">満足度</th><th class="num">売却額</th><th>運営</th><th /></tr></thead>
            <tbody>{rows.map((r, i) => (
              <tr>
                <td class="num sub">{i + 1}</td>
                <td>{renameId === r.s.id ? (
                  <div class="row"><input class="input" style={{ width: 160 }} value={nameDraft} maxLength={24} onInput={(e) => setNameDraft((e.target as HTMLInputElement).value)} aria-label="店舗名" /><button class="btn sm" onClick={() => { if (nameDraft.trim()) r.s.name = nameDraft.trim(); setRenameId(null); game.afterChange(); }}>保存</button></div>
                ) : <button class="link" style={{ color: 'var(--text)', fontSize: 13 }} onClick={() => { convStoreId.value = r.s.id; navigate('/conv'); }}>{r.s.name}</button>}</td>
                <td class="small sub">{TYPE_MAP[r.s.type].name}・{AREA_MAP[r.s.area].name}</td>
                <td class="num">{yen(Math.round(r.rev))}</td>
                <td class={cls('num', tone(r.profit))}>{signedYen(Math.round(r.profit))}</td>
                <td class="num">{Math.round(r.cust)}</td>
                <td class="num">{Math.round(r.sat)}</td>
                <td class="num">{shortYen(conv.saleQuote(r.s).total)}</td>
                <td class="small">{!r.s.open ? <span class="tag neg">休業中</span> : r.s.delegated && conv.hasManager(r.s) ? <span class="tag gold">店長</span> : <span class="tag">直接</span>}</td>
                <td class="right"><div class="row" style={{ gap: 4, justifyContent: 'flex-end' }}>
                  <button class="btn sm ghost" onClick={() => { setRenameId(r.s.id); setNameDraft(r.s.name); }}>名前変更</button>
                  <button class="btn sm ghost" onClick={() => { conv.setOpen(r.s, !r.s.open); game.afterChange(); toast(r.s.open ? `${r.s.name}の営業を再開しました` : `${r.s.name}を休業しました（家賃の半額は発生します）`); }}>{r.s.open ? '休業' : '再開'}</button>
                  <button class="btn sm ghost danger" onClick={() => setSellId(r.s.id)}>売却</button>
                </div></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
      <div class="grid g-12">
        <section class="panel span-4">
          <div class="panel-head"><h2><Handshake />フランチャイズ</h2><span class="tiny sub">本部Lv3</span></div>
          <div class="panel-body stack" style={{ gap: 8 }}>
            <p class="small sub">加盟店は出店費用と経費をオーナーが負担し、本部は売上の4%をロイヤリティとして受け取ります。直営店の評判が高いほど加盟店の売上も伸びます。</p>
            <div class="row"><select class="input" value={fcArea} onChange={(e) => setFcArea((e.target as HTMLSelectElement).value as AreaId)} aria-label="加盟店のエリア">{AREAS.map((a) => <option value={a.id}>{a.name}</option>)}</select>
              <button class="btn sm gold" onClick={() => res(conv.openFranchise(fcArea), '加盟店が開店しました')}>募集（{shortYen(FRANCHISE_COST * c.priceLevel)}）</button></div>
            {c.franchises.length > 0 && <div class="tiny sub">{c.franchises.slice(-6).map((f) => f.name).join('、')}{c.franchises.length > 6 ? ` ほか${c.franchises.length - 6}店` : ''}</div>}
          </div>
        </section>
        <section class="panel span-4">
          <div class="panel-head"><h2><Package />自社ブランド商品</h2><span class="tiny sub">本部Lv3</span></div>
          <div class="panel-body stack" style={{ gap: 6 }}>
            <p class="small sub">カテゴリごとにPB商品を開発すると、全店舗でそのカテゴリの仕入れ原価が12%下がり、需要が5%上がります（開発費 {shortYen(PB_COST * c.priceLevel)}）。</p>
            <div class="chips">{CATEGORIES.map((cat) => {
              const on = c.pb.includes(cat.id);
              return <button class={cls('chip', on && 'on')} disabled={on} onClick={() => res(conv.developPB(cat.id as CategoryId), `${cat.name}のPB商品を開発しました`)}>{cat.name}{on ? '（開発済）' : ''}</button>;
            })}</div>
          </div>
        </section>
        <section class="panel span-4">
          <div class="panel-head"><h2><Factory />物流センター</h2><span class="tiny sub">本部Lv3</span></div>
          <div class="panel-body stack" style={{ gap: 8 }}>
            <p class="small sub">配送料が40%下がり、配送時間が半分になります。本部Lv4では自動発注をONにした全店舗へ自動で物流を回します（自動物流）。</p>
            {c.logistics ? <p class="small up"><Truck size={13} /> 稼働中</p> : <button class="btn sm gold" onClick={() => res(conv.buildLogistics(), '物流センターが稼働しました')}>建設する（{shortYen(LOGISTICS_COST * c.priceLevel)}）</button>}
          </div>
        </section>
      </div>
      {sellTarget && <SellStoreModal st={sellTarget} onClose={() => setSellId(null)} />}
    </ConvShell>
  );
}
