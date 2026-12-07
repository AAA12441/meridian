// v20：国・業種・投資スタイル別のETF（一覧・詳細・売買）
import { useState } from 'preact/hooks';
import { game, hrefOf, navigate, rev, toast } from '../../store';
import { cls, pct, pctPlain, px, short, tone, yen } from '../../format';
import { Empty, Spark } from '../../components/common';
import { RowLogo } from '../../components/wx/CompanyLogo';
import { ETF_CAT_NAME, ETF_DEFS, ETF_MAP, etfNav, type EtfCat } from '../../../engine/lco/etf';
import { allStockRows } from '../../../engine/lco/view';
import { flagEmoji } from '../../../engine/wx/world/registry';
import type { Company } from '../../../engine/types';

const navOf = (id: string) => { const f = game.s.etf?.f[id]; return f ? etfNav(game.s, f) : null; };
const ret = (h: number[], n: number, now: number) => (h.length > n ? now / h[h.length - 1 - n] - 1 : null);

export function EtfList() {
  rev.value;
  const [cat, setCat] = useState<EtfCat | 'all' | 'held'>('all');
  const B = game.s.etf;
  let list = ETF_DEFS;
  if (cat === 'held') list = list.filter((d) => (B?.f[d.id]?.u ?? 0) > 0);
  else if (cat !== 'all') list = list.filter((d) => d.cat === cat);
  return (
    <div class="stack">
      <div class="page-head"><div><h1>国・業種・スタイル別ETF</h1><p>{ETF_DEFS.length}本。組入銘柄の株価から基準価額を計算します（架空の商品）</p></div></div>
      <div class="chips">
        {([['all', 'すべて'], ['held', '保有中'], ...Object.entries(ETF_CAT_NAME)] as [string, string][]).map(([k, l]) => <button class={cls('chip', cat === k && 'on')} onClick={() => setCat(k as typeof cat)} aria-pressed={cat === k}>{l}</button>)}
      </div>
      {!B ? <Empty>ETFは次の日から取引できます。時間を進めてください。</Empty> : (
        <section class="panel"><div class="table-wrap"><table class="t">
          <thead><tr><th>ETF</th><th class="num">基準価額</th><th class="num">1か月</th><th class="num hide-sm">1年</th><th class="num hide-sm">信託報酬</th><th class="num">リスク</th></tr></thead>
          <tbody>{list.map((d) => {
            const f = B.f[d.id]; const nav = f ? etfNav(game.s, f) : 0;
            const r1 = f ? ret(f.h, 1, nav) : null, r12 = f ? ret(f.h, 12, nav) : null;
            return (
              <tr class="click" onClick={() => navigate(`/etf/${d.id}`)}>
                <td><div class="tk">{d.ticker}{(f?.u ?? 0) > 0 && <span class="tag pos" style={{ marginLeft: 6 }}>保有</span>}</div><div class="nm ellipsis">{d.name}</div></td>
                <td class="num">{f ? yen(nav) : '―'}</td>
                <td class={cls('num', tone(r1 ?? 0))}>{r1 !== null ? pct(r1, 1) : '―'}</td>
                <td class={cls('num hide-sm', tone(r12 ?? 0))}>{r12 !== null ? pct(r12, 1) : '―'}</td>
                <td class="num hide-sm">{d.fee.toFixed(2)}%</td>
                <td class="num">{d.risk}/5</td>
              </tr>
            );
          })}</tbody>
        </table></div>{!list.length && <Empty>該当するETFはありません。</Empty>}</section>
      )}
    </div>
  );
}

export function EtfDetail({ id }: { id: string }) {
  rev.value;
  const d = ETF_MAP[id];
  const f = game.s.etf?.f[id];
  const [amt, setAmt] = useState('100000');
  if (!d) return <Empty>ETFが見つかりません。<br /><a class="btn sm" href={hrefOf('/etf')}>一覧へ</a></Empty>;
  if (!f) return <Empty>このETFは次の日から取引できます。</Empty>;
  const nav = navOf(id)!;
  const rows = allStockRows(game.s, (c: Company) => game.fxOf(c));
  const byId = new Map(rows.map((r) => [r.id, r]));
  const hold = f.q.map(([cid, q, p]) => { const r = byId.get(cid); const v = q * (r?.price ?? p); return { cid, r, w: v / nav }; }).sort((a, b) => b.w - a.w);
  const value = f.u * nav, pl = value - f.cost;
  const buy = () => { const r = game.etfBuy(id, Number(amt.replace(/[^0-9]/g, ''))); if (r.ok) toast(`${d.name}を${yen(r.amount)}購入しました`, 'pos'); else toast(r.error, 'neg'); };
  const sell = (all: boolean) => {
    const units = all ? f.u : Math.min(f.u, Number(amt.replace(/[^0-9]/g, '')) / nav);
    const r = game.etfSell(id, units);
    if (r.ok) toast(`${d.name}を売却：${yen(r.amount)}（損益 ${pl >= 0 ? '+' : ''}${yen(r.pl ?? 0)}）`, (r.pl ?? 0) >= 0 ? 'pos' : 'neg'); else toast(r.error, 'neg');
  };
  const r1 = ret(f.h, 1, nav), r12 = ret(f.h, 12, nav);
  return (
    <div class="stack">
      <div class="page-head"><div><h1>{d.name}</h1><p>{d.ticker}・{ETF_CAT_NAME[d.cat]}・信託報酬 年{d.fee.toFixed(2)}%・リスク {d.risk}/5</p></div></div>
      <section class="panel"><div class="panel-body">
        <div class="row between wrap" style={{ gap: 12 }}>
          <div><span class="tiny sub">基準価額（1口）</span><div class="num" style={{ fontSize: 26, fontWeight: 700 }}>{yen(nav)}</div>
            <span class="small sub">1か月 <span class={cls('num', tone(r1 ?? 0))}>{r1 !== null ? pct(r1, 1) : '―'}</span>・1年 <span class={cls('num', tone(r12 ?? 0))}>{r12 !== null ? pct(r12, 1) : '―'}</span></span></div>
          <div><span class="tiny sub">推移（20日ごと・最大約5年）</span><Spark data={[...f.h, nav]} w={200} h={48} /></div>
        </div>
        <p class="small" style={{ marginTop: 10 }}>{d.policy}</p>
        <p class="tiny sub">基準価額は組入銘柄の株価から計算します。配当は日割りでファンド内に再投資し、信託報酬は日割りで差し引きます。組入は60日ごと（均等に投資するETF・投資スタイル別のETFは年1回）に見直します。</p>
      </div></section>
      <section class="panel"><div class="panel-head"><h2>売買</h2>{f.u > 0 && <span class="small">保有 {f.u.toFixed(2)}口・評価額 {yen(value)}・損益 <span class={cls('num', tone(pl))}>{pl >= 0 ? '+' : ''}{yen(pl)}</span></span>}</div>
        <div class="panel-body row wrap" style={{ gap: 8 }}>
          <label class="small">金額（円）<input class="input sm num" inputMode="numeric" value={amt} onInput={(e) => setAmt((e.target as HTMLInputElement).value)} aria-label="金額" style={{ width: 140, marginLeft: 6 }} /></label>
          <button class="btn sm primary" onClick={buy}>買う</button>
          <button class="btn sm" disabled={!(f.u > 0)} onClick={() => sell(false)}>この金額分を売る</button>
          <button class="btn sm" disabled={!(f.u > 0)} onClick={() => sell(true)}>すべて売る</button>
          <span class="tiny sub">現金 {yen(game.s.cash)}・基準価額で約定・売却益には税がかかります</span>
        </div>
      </section>
      <section class="panel"><div class="panel-head"><h2>組入銘柄（{hold.length}社）</h2></div>
        <div class="table-wrap"><table class="t"><thead><tr><th>銘柄</th><th class="num">比率</th><th class="num">株価</th><th class="num">前日比</th><th class="num hide-sm">時価総額</th></tr></thead>
          <tbody>{hold.map(({ cid, r, w }) => (
            <tr class="click" onClick={() => r && navigate(r.kind === 'd' ? `/stock/${r.id}` : `/lstock/${r.i}`)}>
              <td>{r ? <div class="sym"><RowLogo r={r} /><div style={{ minWidth: 0 }}><div class="tk"><span aria-hidden="true">{flagEmoji(r.iso)}</span> {r.ticker}</div><div class="nm ellipsis">{r.name}</div></div></div> : cid}</td>
              <td class="num">{pctPlain(w, 1)}</td><td class="num">{r ? px(r.price) : '―'}</td>
              <td class={cls('num', tone(r?.chg ?? 0))}>{r ? pct(r.chg) : '―'}</td><td class="num hide-sm">{r ? `${short(r.cap)}円` : '―'}</td>
            </tr>
          ))}</tbody></table></div>
      </section>
    </div>
  );
}
