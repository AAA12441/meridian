import { useState } from 'preact/hooks';
import { PackagePlus, Tags } from 'lucide-preact';
import { CATEGORIES, CAT_MAP, PRODUCTS, SEASONS, SEGMENTS, SLOT_LABELS, SUPPLIERS, type CategoryId, type SupplierId } from '../../../engine/conv/data';
import { currentStore, game, rev, toast } from '../../store';
import { ProductIcon } from '../../components/conv/ProductIcon';
import { Dots, Stepper, Toggle, isMobile } from '../../components/common';
import { cls, yen } from '../../format';
import { sfx } from '../../sfx';
import { ConvShell } from './common';

const ZONE: Record<string, string> = { ambient: '常温', chill: '冷蔵', frozen: '冷凍', hot: 'ホット' };

export function peakLabel(cat: CategoryId) {
  const s = CAT_MAP[cat].slot;
  const i = s.indexOf(Math.max(...s));
  return `${SLOT_LABELS[i]}台`;
}
export function topSegment(cat: CategoryId) {
  const seg = CAT_MAP[cat].seg;
  const best = Object.entries(seg).sort((a, b) => (b[1] as number) - (a[1] as number))[0];
  return best ? SEGMENTS.find((s) => s.id === best[0])!.name : '全客層';
}

export function ConvProducts() {
  rev.value;
  const st = currentStore();
  const [cat, setCat] = useState<CategoryId | 'all'>('all');
  const [onlyCarry, setOnlyCarry] = useState(false);
  const [qty, setQty] = useState<Record<number, string>>({});
  const [supplier, setSupplier] = useState<SupplierId>('standard');
  const [allStores, setAllStores] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <ConvShell title="商品・仕入れ" desc="品ぞろえ・販売価格・仕入れを管理します。仕入れ代金は発注時に現金から支払い、売れた時に売上が入ります">
      {st && (() => {
        const conv = game.conv;
        const rows = PRODUCTS.map((p, i) => ({ p, i, ps: st.prods[i] })).filter(({ p, ps }) => (cat === 'all' || p.cat === cat) && (!onlyCarry || ps.carry));
        const lines = Object.entries(qty).map(([k, v]) => [Number(k), Math.floor(Number(v))] as [number, number]).filter(([, q]) => q > 0);
        const est = lines.reduce((a, [i, q]) => a + conv.unitCost(i, supplier, q) * q, 0);
        const nStores = allStores ? game.s.conv.stores.length : 1;
        const fee = conv.logisticsFee(st) * nStores;
        const zones = (['ambient', 'chill', 'frozen', 'hot'] as const).map((z) => `${ZONE[z]} ${conv.zoneUsed(st, z)}/${conv.zoneCap(st, z)}`);
        const doOrder = () => {
          if (busy || !lines.length) return;
          setBusy(true);
          const targets = allStores ? game.s.conv.stores : [st];
          let ok = 0, spent = 0, err = '';
          for (const s2 of targets) {
            const r = conv.order(s2, lines, supplier);
            if (r.ok) { ok++; spent += r.total ?? 0; } else err = r.error ?? '';
          }
          if (ok) { sfx.play('trade'); toast(`${ok}店舗に発注しました（${yen(spent)}）`, 'pos', `${SUPPLIERS.find((x) => x.id === supplier)!.name}・到着まで約${SUPPLIERS.find((x) => x.id === supplier)!.ticks * 3}時間`); setQty({}); }
          else { sfx.play('error'); toast(err || '発注できませんでした', 'neg'); }
          game.afterChange();
          setTimeout(() => setBusy(false), 300);
        };
        return (
          <div class="stack">
            <section class="panel">
              <div class="panel-head"><h2><Tags />商品一覧（{st.name}）</h2><span class="tiny sub">売場の使用状況：{zones.join('・')}</span></div>
              <div class="panel-body row wrap between" style={{ borderBottom: '1px solid var(--line)', gap: 10 }}>
                <div class="chips">
                  <button class={cls('chip', cat === 'all' && 'on')} onClick={() => setCat('all')}>すべて</button>
                  {CATEGORIES.map((c) => <button class={cls('chip', cat === c.id && 'on')} onClick={() => setCat(c.id)}>{c.name}</button>)}
                </div>
                <button class="btn sm only-sm" onClick={() => { const q: Record<number, string> = {}; st.prods.forEach((ps, i) => { if (ps.carry && conv.sellable(st, i)) { const n = Math.max(0, ps.target - conv.stockOf(ps) - conv.inTransit(st, i)); if (n > 0) q[i] = String(n); } }); setQty(q); }}>足りない分を入力</button>
                <label class="row small" style={{ gap: 8 }}>取り扱い中のみ<Toggle checked={onlyCarry} onChange={setOnlyCarry} label="取り扱い中のみ表示" /></label>
              </div>
              {isMobile.value ? (
                <div>
                  {rows.map(({ p, i, ps }) => {
                    const sellable = conv.sellable(st, i);
                    const stock = conv.stockOf(ps);
                    const transit = conv.inTransit(st, i);
                    const cost = conv.unitCost(i, supplier, 1);
                    const avg = ps.recent.length ? ps.recent.reduce((x, y) => x + y, 0) / ps.recent.length : 0;
                    const q = Number(qty[i] ?? 0) || 0;
                    return (
                      <div class={cls('mcard', !sellable && 'dim')}>
                        <div class="top">
                          <ProductIcon pi={i} size={36} />
                          <div class="grow"><div class="small ellipsis"><b>{p.name}</b></div><div class="tiny sub">{CAT_MAP[p.cat].name}・{ZONE[CAT_MAP[p.cat].zone]}{!sellable ? '・この店舗では販売不可' : ''}</div></div>
                          <Toggle checked={ps.carry} label={`${p.name}を取り扱う`} onChange={(v) => { const e = conv.setCarry(st, i, v); if (e) toast(e, 'neg'); game.afterChange(); }} />
                        </div>
                        <div class="meta"><span>在庫 <b>{stock}{transit ? `+${transit}` : ''}</b>/{conv.maxStock(st, i)}</span><span>1日平均 <b>{avg.toFixed(1)}</b>個</span><span>仕入 <b>{yen(Math.round(cost))}</b></span><span>利益率 <b>{(((ps.price - cost) / ps.price) * 100).toFixed(0)}%</b></span></div>
                        <div class="pcard-row">
                          <label class="row small" style={{ gap: 6 }}>売価<input class="input num price-in" inputMode="numeric" value={ps.price} aria-label={`${p.name}の販売価格`} onChange={(e) => { conv.setPrice(st, i, Number((e.target as HTMLInputElement).value) || ps.price); game.afterChange(); }} /></label>
                          {sellable && <Stepper value={q} label={`${p.name}の発注数`} step={5} max={Math.max(0, conv.maxStock(st, i) - stock - transit)} onChange={(v) => setQty({ ...qty, [i]: v ? String(v) : '' })} />}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
              <div class="table-wrap">
                  <table class="t conv-table">
                    <thead><tr>
                      <th>商品</th><th>取扱</th><th class="num">仕入値</th><th class="num">販売価格</th><th class="num">利益率</th><th>人気</th>
                      <th class="num">在庫/上限</th><th class="num">販売(7日平均)</th><th class="hide-sm">期限・季節</th><th class="hide-sm">需要</th><th class="num">価格弾力性</th><th class="num">発注数</th>
                    </tr></thead>
                    <tbody>
                      {rows.map(({ p, i, ps }) => {
                        const cost = conv.unitCost(i, supplier, 1);
                        const margin = (ps.price - cost) / ps.price;
                        const sellable = conv.sellable(st, i);
                        const stock = conv.stockOf(ps);
                        const transit = conv.inTransit(st, i);
                        const avg = ps.recent.length ? ps.recent.reduce((a, b) => a + b, 0) / ps.recent.length : 0;
                        const c = CAT_MAP[p.cat];
                        return (
                          <tr class={cls(!sellable && 'dim')}>
                            <td><div class="sym"><ProductIcon pi={i} /><div style={{ minWidth: 0 }}><div class="small ellipsis" style={{ maxWidth: 190 }}>{p.name}{game.s.conv.pb.includes(p.cat) && <span class="tag gold" style={{ marginLeft: 4 }}>PB</span>}</div><div class="tiny sub">{c.name}・{ZONE[c.zone]}{c.needs && !sellable ? `・${c.needs === 'coffee' ? 'コーヒーマシン' : c.needs === 'hotsnack' ? 'ホットスナック什器' : '冷凍庫'}が必要` : ''}</div></div></div></td>
                            <td><Toggle checked={ps.carry} label={`${p.name}を取り扱う`} onChange={(v) => { const e = conv.setCarry(st, i, v); if (e) toast(e, 'neg'); game.afterChange(); }} /></td>
                            <td class="num">{yen(Math.round(cost))}</td>
                            <td class="num"><input class="input num price-in" inputMode="numeric" value={ps.price} aria-label={`${p.name}の販売価格`}
                              onChange={(e) => { conv.setPrice(st, i, Number((e.target as HTMLInputElement).value) || ps.price); game.afterChange(); }} />
                              <div class="tiny mute">標準 {yen(Math.round(conv.refPrice(i)))}</div></td>
                            <td class={cls('num', margin < 0.15 ? 'down' : '')}>{(margin * 100).toFixed(0)}%</td>
                            <td><Dots n={Math.round(p.pop * 2.5)} /></td>
                            <td class="num">{stock}{transit ? <span class="tiny sub">+{transit}</span> : ''}<span class="tiny mute">/{conv.maxStock(st, i)}</span></td>
                            <td class="num">{avg.toFixed(1)}</td>
                            <td class="hide-sm small sub">{c.life >= 999 ? 'なし' : `${c.life}日`}{p.season !== undefined ? `・${SEASONS[p.season]}限定` : ''}</td>
                            <td class="hide-sm small sub">{peakLabel(p.cat)}・{topSegment(p.cat)}</td>
                            <td class="num small">{c.elasticity.toFixed(1)}</td>
                            <td class="num"><input class="input num qty-in" inputMode="numeric" placeholder="0" value={qty[i] ?? ''} disabled={!sellable} aria-label={`${p.name}の発注数`}
                              onInput={(e) => setQty({ ...qty, [i]: (e.target as HTMLInputElement).value.replace(/[^\d]/g, '') })} /></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                )}
            </section>
            <section class="panel order-bar desk">
              <div class="panel-body row wrap between" style={{ gap: 12 }}>
                <div class="row wrap" style={{ gap: 12 }}>
                  <PackagePlus size={16} class="gold" />
                  <label class="small row" style={{ gap: 6 }}>仕入れ先
                    <select class="input" style={{ width: 'auto' }} value={supplier} onChange={(e) => setSupplier((e.target as HTMLSelectElement).value as SupplierId)}>
                      {SUPPLIERS.map((s) => <option value={s.id}>{s.name}（{s.desc}・原価×{s.costMult}）</option>)}
                    </select>
                  </label>
                  <label class="small row" style={{ gap: 6 }}><input type="checkbox" checked={allStores} onChange={(e) => setAllStores((e.target as HTMLInputElement).checked)} />全店舗に同じ数を発注（一括仕入れ）</label>
                  <button class="btn sm ghost" onClick={() => { const q: Record<number, string> = {}; st.prods.forEach((ps, i) => { if (ps.carry && conv.sellable(st, i)) { const n = Math.max(0, ps.target - conv.stockOf(ps) - conv.inTransit(st, i)); if (n > 0) q[i] = String(n); } }); setQty(q); }}>目標在庫まで入力</button>
                  <button class="btn sm ghost" onClick={() => setQty({})}>クリア</button>
                </div>
                <div class="row" style={{ gap: 14 }}>
                  <span class="small">{lines.length}品目・{lines.reduce((a, [, q]) => a + q, 0)}個 × {nStores}店 ＝ <b class="num">{yen(Math.round(est * nStores + fee))}</b><span class="tiny sub">（配送料 {yen(fee)}含む・50個以上3%／150個以上6%引き）</span></span>
                  <button class="btn gold" onClick={doOrder} disabled={busy || !lines.length}>発注する</button>
                </div>
              </div>
            </section>
            {lines.length > 0 && (
              <div class="order-mini">
                <div class="sum">{lines.length}品目・{lines.reduce((a, [, q]) => a + q, 0)}個<br /><b class="num">{yen(Math.round(est * nStores + fee))}</b><span class="tiny sub">（配送料込み）</span></div>
                <button class="btn sm ghost" onClick={() => setQty({})}>クリア</button>
                <button class="btn gold" onClick={doOrder} disabled={busy}>発注する</button>
              </div>
            )}
          </div>
        );
      })()}
    </ConvShell>
  );
}
