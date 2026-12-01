// 高配当株式：既存の株式データ（企業・株価・財務・配当方針）から絞り込む。高配当株用の別データは持たない
import { useMemo, useState } from 'preact/hooks';
import { AlertTriangle, ArrowDown, ArrowUp, Filter, RotateCcw, Search } from 'lucide-preact';
import { SECTORS } from '../../../engine/data';
import { screenRows, type ScreenRow } from '../../../engine/divview';
import { COUNTRY_DEFS } from '../../../engine/wx/countries';
import { game, hrefOf, navigate, rev } from '../../store';
import { cls, pctPlain, shortYen, yen } from '../../format';
import { Empty } from '../../components/common';
import { CoLogo } from '../../components/wx/CompanyLogo';
import { CountryLink } from '../../components/wx/util';
import { freqName, SafetyBadge, StreakBadge } from './shared';

interface F {
  q: string; yMin: number; yMax: number; poMax: number; streak: number; freq: number[]; sec: string; cty: string; mcap: number;
  perMax: number; pbrMax: number; roeMin: number; deMax: number; fcfPos: boolean; safety: number; noCut: boolean; held: boolean;
}
const BASE: F = { q: '', yMin: 0.0001, yMax: 1, poMax: 9, streak: 0, freq: [], sec: '', cty: '', mcap: 0, perMax: 999, pbrMax: 99, roeMin: -9, deMax: 99, fcfPos: false, safety: 0, noCut: false, held: false };
const PRESETS: { k: string; label: string; f: Partial<F>; sort: SortK; note: string }[] = [
  { k: 'yield', label: '利回りランキング', f: {}, sort: 'yld', note: '配当利回りの高い順。利回りが高いのは株価が下がった結果のこともあります' },
  { k: 'high', label: '高配当（4%以上）', f: { yMin: 0.04 }, sort: 'yld', note: '利回り4%以上' },
  { k: 'quality', label: '安全性重視', f: { yMin: 0.025, safety: 65, poMax: 0.8 }, sort: 'safety', note: '利回り2.5%以上・安全性65以上・配当性向80%以下' },
  { k: 'growth', label: '連続増配10年以上', f: { streak: 10 }, sort: 'streak', note: '10年以上続けて増配している企業' },
  { k: 'aris', label: '配当貴族・配当王', f: { streak: 25 }, sort: 'streak', note: '25年以上の連続増配（開始前の架空の記録を含む）' },
  { k: 'monthly', label: '毎月・四半期に受取', f: { freq: [12, 4] }, sort: 'yld', note: '年4回以上支払う企業。組み合わせると毎月受け取れます' },
];
type SortK = 'yld' | 'dps' | 'payout' | 'streak' | 'safety' | 'per' | 'pbr' | 'roe' | 'mcap' | 'cuts' | 'name';
const COLS: { k: SortK; l: string; cls?: string }[] = [
  { k: 'yld', l: '利回り' }, { k: 'dps', l: '年間配当', cls: 'hide-sm' }, { k: 'payout', l: '配当性向', cls: 'hide-sm' }, { k: 'streak', l: '連続増配' }, { k: 'safety', l: '安全性' },
  { k: 'per', l: 'PER', cls: 'hide-sm' }, { k: 'pbr', l: 'PBR', cls: 'hide-md' }, { k: 'roe', l: 'ROE', cls: 'hide-md' }, { k: 'mcap', l: '時価総額', cls: 'hide-sm' }, { k: 'cuts', l: '減配回数', cls: 'hide-md' },
];
const val = (r: ScreenRow, k: SortK): number => {
  switch (k) {
    case 'yld': return r.yld; case 'dps': return r.dpsY; case 'payout': return r.payout ?? 99; case 'streak': return r.streak; case 'safety': return r.safety;
    case 'per': return r.per ?? 9999; case 'pbr': return r.pbr ?? 999; case 'roe': return r.roe ?? -9; case 'mcap': return r.mcap; case 'cuts': return r.cuts; default: return 0;
  }
};

export function DividendStocks() {
  rev.value;
  const g = game;
  const [f, setF] = useState<F>(BASE);
  const [preset, setPreset] = useState('yield');
  const [sort, setSort] = useState<SortK>('yld');
  const [asc, setAsc] = useState(false);
  const [more, setMore] = useState(false);
  const [limit, setLimit] = useState(50);
  const all = screenRows(g);
  const set = (p: Partial<F>) => { setF({ ...f, ...p }); setPreset(''); setLimit(50); };
  const pick = (k: string) => { const p = PRESETS.find((x) => x.k === k)!; setF({ ...BASE, ...p.f }); setPreset(k); setSort(p.sort); setAsc(false); setLimit(50); };
  const list = useMemo(() => {
    const q = f.q.trim().toLowerCase();
    const out = all.filter((r) => r.yld >= f.yMin && r.yld <= f.yMax && (r.payout === null ? f.poMax >= 9 : r.payout <= f.poMax) && r.streak >= f.streak
      && (!f.freq.length || f.freq.includes(r.freq)) && (!f.sec || r.c.sector === f.sec) && (!f.cty || r.cty === f.cty) && r.mcap >= f.mcap
      && (f.perMax >= 999 || (r.per !== null && r.per <= f.perMax)) && (f.pbrMax >= 99 || (r.pbr !== null && r.pbr <= f.pbrMax)) && (f.roeMin <= -9 || (r.roe !== null && r.roe >= f.roeMin))
      && (f.deMax >= 99 || (r.de !== null && r.de <= f.deMax)) && (!f.fcfPos || r.fcfY > 0) && r.safety >= f.safety && (!f.noCut || r.cuts === 0)
      && (!f.held || (g.s.holdings[r.c.id]?.shares ?? 0) > 0)
      && (!q || r.c.name.toLowerCase().includes(q) || r.c.ticker.toLowerCase().includes(q)));
    out.sort((a, b) => (sort === 'name' ? a.c.name.localeCompare(b.c.name, 'ja') : (val(b, sort) - val(a, sort)) * (asc ? -1 : 1)));
    return out;
  }, [all.length, f, sort, asc, g.day, rev.value]);
  const avg = all.length ? all.filter((r) => r.yld > 0).reduce((a, r) => a + r.yld, 0) / Math.max(1, all.filter((r) => r.yld > 0).length) : 0;
  const head = (k: SortK) => {
    const on = sort === k;
    return <button class={cls('th-sort', on && 'on')} onClick={() => { if (on) setAsc(!asc); else { setSort(k); setAsc(k === 'per' || k === 'pbr' || k === 'payout' || k === 'cuts'); } }} aria-label={`${COLS.find((c) => c.k === k)?.l ?? k}で並べ替え`}>
      {COLS.find((c) => c.k === k)?.l}{on && (asc ? <ArrowUp /> : <ArrowDown />)}
    </button>;
  };
  const pr = PRESETS.find((p) => p.k === preset);
  return (
    <>
      <div class="page-head">
        <div><h1>高配当株式</h1><p>株式市場の全{all.length}銘柄から、利回り・配当の安全性・連続増配・財務で絞り込みます（配当銘柄の平均利回り {pctPlain(avg, 2)}）</p></div>
      </div>
      <div class="chips" role="group" aria-label="おすすめの条件" style={{ marginBottom: 10 }}>
        {PRESETS.map((p) => <button class={cls('chip', preset === p.k && 'on')} aria-pressed={preset === p.k} onClick={() => pick(p.k)}>{p.label}</button>)}
      </div>
      <section class="panel">
        <div class="dv-filters">
          <label class="fd-search"><Search /><input class="input" type="search" placeholder="企業名・ティッカー" value={f.q} onInput={(e) => set({ q: e.currentTarget.value })} aria-label="銘柄を検索" /></label>
          <label class="small sub">利回り <select class="input sm" value={f.yMin} onChange={(e) => set({ yMin: Number(e.currentTarget.value) })}>
            <option value={0}>無配も含む</option><option value={0.0001}>配当あり</option><option value={0.02}>2%以上</option><option value={0.03}>3%以上</option><option value={0.04}>4%以上</option><option value={0.05}>5%以上</option><option value={0.07}>7%以上</option></select></label>
          <label class="small sub">安全性 <select class="input sm" value={f.safety} onChange={(e) => set({ safety: Number(e.currentTarget.value) })}><option value={0}>すべて</option><option value={45}>45以上</option><option value={60}>60以上</option><option value={75}>75以上</option></select></label>
          <label class="small sub">連続増配 <select class="input sm" value={f.streak} onChange={(e) => set({ streak: Number(e.currentTarget.value) })}><option value={0}>問わない</option><option value={5}>5年以上</option><option value={10}>10年以上</option><option value={25}>25年以上</option><option value={50}>50年以上</option></select></label>
          <label class="small sub">業種 <select class="input sm" value={f.sec} onChange={(e) => set({ sec: e.currentTarget.value })}><option value="">すべて</option>{SECTORS.map((s) => <option value={s.id}>{s.name}</option>)}</select></label>
          <label class="small sub">国 <select class="input sm" value={f.cty} onChange={(e) => set({ cty: e.currentTarget.value })}><option value="">すべて</option>{COUNTRY_DEFS.map((c) => <option value={c.id}>{c.short}</option>)}</select></label>
          <button class={cls('btn sm ghost', more && 'on')} aria-expanded={more} onClick={() => setMore(!more)}><Filter />詳しい条件</button>
          <button class="btn sm ghost" onClick={() => pick('yield')}><RotateCcw />条件をリセット</button>
        </div>
        {more && (
          <div class="dv-filters more">
            <div class="chips" role="group" aria-label="支払回数">{[12, 4, 2, 1].map((n) => <button class={cls('chip', f.freq.includes(n) && 'on')} aria-pressed={f.freq.includes(n)} onClick={() => set({ freq: f.freq.includes(n) ? f.freq.filter((x) => x !== n) : [...f.freq, n] })}>{freqName(n as 12)}</button>)}</div>
            <label class="small sub">利回り上限 <select class="input sm" value={f.yMax} onChange={(e) => set({ yMax: Number(e.currentTarget.value) })}><option value={1}>なし</option><option value={0.06}>6%まで</option><option value={0.08}>8%まで</option></select></label>
            <label class="small sub">配当性向 <select class="input sm" value={f.poMax} onChange={(e) => set({ poMax: Number(e.currentTarget.value) })}><option value={9}>問わない</option><option value={0.5}>50%以下</option><option value={0.7}>70%以下</option><option value={0.9}>90%以下</option></select></label>
            <label class="small sub">時価総額 <select class="input sm" value={f.mcap} onChange={(e) => set({ mcap: Number(e.currentTarget.value) })}><option value={0}>すべて</option><option value={1e11}>1,000億円以上</option><option value={1e12}>1兆円以上</option><option value={1e13}>10兆円以上</option></select></label>
            <label class="small sub">PER <select class="input sm" value={f.perMax} onChange={(e) => set({ perMax: Number(e.currentTarget.value) })}><option value={999}>問わない</option><option value={10}>10倍以下</option><option value={15}>15倍以下</option><option value={20}>20倍以下</option></select></label>
            <label class="small sub">PBR <select class="input sm" value={f.pbrMax} onChange={(e) => set({ pbrMax: Number(e.currentTarget.value) })}><option value={99}>問わない</option><option value={1}>1倍以下</option><option value={2}>2倍以下</option></select></label>
            <label class="small sub">ROE <select class="input sm" value={f.roeMin} onChange={(e) => set({ roeMin: Number(e.currentTarget.value) })}><option value={-9}>問わない</option><option value={0.08}>8%以上</option><option value={0.12}>12%以上</option></select></label>
            <label class="small sub">負債資本倍率 <select class="input sm" value={f.deMax} onChange={(e) => set({ deMax: Number(e.currentTarget.value) })}><option value={99}>問わない</option><option value={0.5}>0.5倍以下</option><option value={1}>1倍以下</option><option value={2}>2倍以下</option></select></label>
            <label class="small sub row"><input type="checkbox" checked={f.fcfPos} onChange={(e) => set({ fcfPos: e.currentTarget.checked })} />フリーキャッシュフローが黒字</label>
            <label class="small sub row"><input type="checkbox" checked={f.noCut} onChange={(e) => set({ noCut: e.currentTarget.checked })} />過去に減配なし</label>
            <label class="small sub row"><input type="checkbox" checked={f.held} onChange={(e) => set({ held: e.currentTarget.checked })} />保有中のみ</label>
          </div>
        )}
        <div class="panel-body small sub" style={{ paddingTop: 0 }}>{list.length}銘柄{pr && `・${pr.note}`}</div>
        {list.length === 0 ? <Empty>条件に合う銘柄がありません。条件を緩めてください。</Empty> : (
          <div class="table-wrap">
            <table class="t dv-screen">
              <thead><tr>
                <th>銘柄</th><th class="num hide-sm">株価</th>
                {COLS.map((c) => <th class={cls('num', c.cls)} aria-sort={sort === c.k ? (asc ? 'ascending' : 'descending') : undefined}>{head(c.k)}</th>)}
                <th class="hide-md">回数</th>
              </tr></thead>
              <tbody>{list.slice(0, limit).map((r) => {
                const trap = r.yld >= 0.06 && r.safety < 45;
                const held = (g.s.holdings[r.c.id]?.shares ?? 0) > 0;
                return (
                  <tr class="click" onClick={(e) => { if (!(e.target as HTMLElement).closest('a,button')) navigate(`/stock/${r.c.id}`); }}>
                    <td><a class="row dv-co" href={hrefOf(`/stock/${r.c.id}`)}>
                      <CoLogo c={r.c} size={24} />
                      <span class="dv-co-t"><b class="ellipsis">{r.c.name}</b><span class="tiny sub row"><span class="num">{r.c.ticker}</span><CountryLink id={r.cty} plain size={12} />{held && <span class="tag pos">保有</span>}</span></span>
                    </a></td>
                    <td class="num hide-sm">{yen(Math.round(r.c.price))}</td>
                    <td class="num"><b>{pctPlain(r.yld, 2)}</b>{trap && <span class="dv-trap" title="利回りが高く安全性が低い：株価の下落で見かけの利回りが上がっている可能性があります"><AlertTriangle aria-label="減配に注意" /></span>}</td>
                    <td class="num hide-sm">{r.dpsY ? `${r.dpsY.toFixed(1)}円` : '—'}</td>
                    <td class={cls('num hide-sm', r.payout !== null && r.payout > 1 && 'down')}>{r.payout === null ? '赤字' : pctPlain(r.payout, 0)}</td>
                    <td class="num"><StreakBadge n={r.streak} /></td>
                    <td><SafetyBadge v={r.safety} compact /></td>
                    <td class="num hide-sm">{r.per === null ? '—' : r.per.toFixed(1)}</td>
                    <td class="num hide-md">{r.pbr === null ? '—' : r.pbr.toFixed(2)}</td>
                    <td class="num hide-md">{r.roe === null ? '—' : pctPlain(r.roe, 1)}</td>
                    <td class="num hide-sm">{shortYen(r.mcap)}</td>
                    <td class="num hide-md">{r.cuts}</td>
                    <td class="hide-md small">{freqName(r.freq)}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        )}
        {list.length > limit && <div class="panel-body" style={{ textAlign: 'center' }}><button class="btn" onClick={() => setLimit(limit + 50)}>さらに50銘柄を表示（残り{list.length - limit}）</button></div>}
        <p class="tiny sub panel-body" style={{ margin: 0 }}>利回り＝今の年間配当÷株価。1株配当は企業の利益・キャッシュフロー・配当方針で毎年決まり、株価が下がると利回りの数字だけが上がります。安全性スコアは配当性向・フリーキャッシュフロー・財務・過去の減配などから計算した推定値で、減配しないことを保証するものではありません。連続増配年数にはゲーム開始前の架空の記録を含みます。</p>
      </section>
    </>
  );
}
