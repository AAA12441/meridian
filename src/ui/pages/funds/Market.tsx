// ファンド市場：一覧・ランキング・絞り込み
import { useMemo, useState } from 'preact/hooks';
import { ArrowDownUp, Plus, Search, ShoppingCart, Check } from 'lucide-preact';
import { CAT_NAME, FUND_DEFS, type FundCat } from '../../../engine/funds/defs';
import { game, hrefOf, navigate, rev } from '../../store';
import { cls, signedYen, yen } from '../../format';
import { Empty } from '../../components/common';
import { compareIds, effFee, FundName, FundTrade, navFmt, oku, plansFor, Risk, RetCell, rp, rpPlain, rTone, statsOf, toggleCompare } from './shared';

type SortKey = 'ret1d' | 'ret1m' | 'ret1y' | 'since' | 'fee' | 'risk' | 'dist' | 'aum' | 'name';
const SORTS: { k: SortKey; label: string }[] = [
  { k: 'ret1y', label: '1年リターン' }, { k: 'ret1m', label: '1か月リターン' }, { k: 'since', label: '設定来リターン' }, { k: 'ret1d', label: '前日比' },
  { k: 'fee', label: '信託報酬が低い順' }, { k: 'risk', label: 'リスクが低い順' }, { k: 'dist', label: '分配金利回り' }, { k: 'aum', label: '純資産総額' }, { k: 'name', label: '名前' },
];

export function FundMarket() {
  rev.value;
  const g = game;
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<FundCat | 'all' | 'held' | 'fav'>('all');
  const [maxRisk, setMaxRisk] = useState(5);
  const [maxFee, setMaxFee] = useState(9);
  const [sort, setSort] = useState<SortKey>('ret1y');
  const [trade, setTrade] = useState<string | null>(null);
  const rows = FUND_DEFS.map((d) => {
    const st = statsOf(d.id);
    return { d, st, nav: g.funds.navNow(d.id), aum: g.funds.value(d.id), held: g.funds.st.hold[d.id], plans: plansFor(d.id) };
  });
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    let out = rows.filter((r) => (cat === 'all' || (cat === 'held' ? !!r.held : cat === 'fav' ? g.funds.isFav(r.d.id) : r.d.cat === cat)) && r.d.risk <= maxRisk && effFee(r.d) <= maxFee
      && (!s || r.d.name.toLowerCase().includes(s) || r.d.ticker.toLowerCase().includes(s) || r.d.short.toLowerCase().includes(s) || r.d.mgr.includes(s)));
    const v = (r: typeof rows[number]): number => {
      switch (sort) {
        case 'fee': return -effFee(r.d);
        case 'risk': return -r.d.risk;
        case 'dist': return r.st.distYield;
        case 'aum': return r.aum;
        case 'name': return 0;
        case 'since': return r.st.since;
        default: return r.st[sort] ?? -Infinity;
      }
    };
    out = [...out].sort((a, b) => (sort === 'name' ? a.d.name.localeCompare(b.d.name, 'ja') : v(b) - v(a)));
    return out;
  }, [rows.map((r) => r.nav).join(','), q, cat, maxRisk, maxFee, sort]);
  const held = rows.filter((r) => r.held);
  const value = held.reduce((a, r) => a + r.held!.u * r.nav, 0);
  const cost = held.reduce((a, r) => a + r.held!.cost, 0);
  const cats: (FundCat | 'all' | 'held' | 'fav')[] = ['all', 'held', 'fav', 'global', 'country', 'tech', 'dividend', 'theme', 'reit', 'bond', 'gold', 'balanced', 'active'];
  const ranking = sort.startsWith('ret') || sort === 'since';
  return (
    <>
      <div class="page-head">
        <div><h1>インデックス・ETF</h1><p>{FUND_DEFS.length}本の投資信託・ETF。積立の設定をしなくても、いつでも100円から買えて、いつでも売れます。基準価額は組み入れた企業の株価・配当・為替・債券・金から計算されます</p></div>
        <div class="row wrap">
          <a class="btn" href={hrefOf('/funds/compare')}>比較（{compareIds.value.length}本）</a>
          <a class="btn buy" href={hrefOf('/funds/plans')}>積立を設定する</a>
        </div>
      </div>
      <div class="wx-kpis fd-kpis">
        <div class="wx-stat"><span class="l">保有ファンドの評価額</span><span class="v num">{yen(Math.round(value))}</span><span class="s">{held.length}本を保有</span></div>
        <div class="wx-stat"><span class="l">評価損益</span><span class={cls('v num', rTone(value - cost))}>{held.length ? signedYen(Math.round(value - cost)) : '—'}</span><span class="s">{cost ? rp(value / cost - 1) : '—'}</span></div>
        <div class="wx-stat"><span class="l">有効な積立</span><span class="v num">{g.funds.st.plans.filter((p) => p.enabled).length}件</span><span class="s">月 {yen(Math.round(g.funds.st.plans.filter((p) => p.enabled).reduce((a, p) => a + g.funds.monthlyAmount(p), 0)))} 予定</span></div>
        <div class="wx-stat"><span class="l">受け取った分配金</span><span class="v num">{yen(Math.round(g.funds.distTotal()))}</span><span class="s">税引後・再投資分を含む</span></div>
      </div>
      <section class="panel" style={{ marginTop: 12 }}>
        <div class="fd-filters">
          <label class="fd-search"><Search /><input class="input" type="search" placeholder="ファンド名・ティッカー・運用会社で検索" value={q} onInput={(e) => setQ(e.currentTarget.value)} aria-label="ファンドを検索" /></label>
          <div class="chips" role="group" aria-label="分類">
            {cats.map((c) => <button class={cls('chip', cat === c && 'on')} aria-pressed={cat === c} onClick={() => setCat(c)}>{c === 'all' ? 'すべて' : c === 'held' ? '保有中' : c === 'fav' ? `お気に入り（${(g.funds.st.fav ?? []).length}）` : CAT_NAME[c]}</button>)}
          </div>
          <div class="row wrap fd-selects">
            <label class="small sub">リスク <select class="input sm" value={maxRisk} onChange={(e) => setMaxRisk(Number(e.currentTarget.value))}>{[5, 4, 3, 2].map((n) => <option value={n}>{n === 5 ? 'すべて' : `${n}以下`}</option>)}</select></label>
            <label class="small sub">信託報酬 <select class="input sm" value={maxFee} onChange={(e) => setMaxFee(Number(e.currentTarget.value))}><option value={9}>すべて</option><option value={0.1}>0.1%以下</option><option value={0.2}>0.2%以下</option><option value={0.5}>0.5%以下</option></select></label>
            <label class="small sub"><ArrowDownUp style={{ width: 13, height: 13, verticalAlign: '-2px' }} /> 並べ替え <select class="input sm" value={sort} onChange={(e) => setSort(e.currentTarget.value as SortKey)}>{SORTS.map((s) => <option value={s.k}>{s.label}</option>)}</select></label>
          </div>
        </div>
        {list.length === 0 ? <Empty>条件に合うファンドがありません。絞り込みを緩めてください。</Empty> : (
          <div class="table-wrap">
            <table class="t fd-table">
              <thead><tr>
                {ranking && <th class="num">順位</th>}
                <th>ファンド</th><th class="num">基準価額</th><th class="num">前日比</th><th class="num">1か月</th><th class="num">1年</th><th class="num hide-sm">設定来</th>
                <th class="num">信託報酬</th><th class="hide-sm">リスク</th><th class="num hide-sm">分配金利回り</th><th class="num hide-sm">純資産</th><th class="hide-sm">積立・保有</th><th />
              </tr></thead>
              <tbody>
                {list.map((r, i) => (
                  <tr class="click" onClick={(e) => { if (!(e.target as HTMLElement).closest('button,a')) navigate(`/fund/${r.d.id}`); }}>
                    {ranking && <td class="num mute">{i + 1}</td>}
                    <td class="fd-name-cell"><FundName id={r.d.id} /></td>
                    <td class="num">{navFmt(r.nav)}</td>
                    <RetCell v={r.st.ret1d} />
                    <RetCell v={r.st.ret1m} />
                    <RetCell v={r.st.ret1y} />
                    <td class={cls('num hide-sm', rTone(r.st.since))}>{rp(r.st.since)}</td>
                    <td class="num">{effFee(r.d).toFixed(2)}%</td>
                    <td class="hide-sm"><Risk n={r.d.risk} /></td>
                    <td class="num hide-sm">{r.d.dist ? rpPlain(r.st.distYield, 2) : <span class="mute" title="分配せず、ファンド内で再投資">再投資型</span>}</td>
                    <td class="num hide-sm">{oku(r.aum)}</td>
                    <td class="hide-sm">
                      {r.plans.length > 0 && <span class="tag gold" title={r.plans.map((p) => p.name).join('、')}>積立{r.plans.filter((p) => p.enabled).length ? '中' : '（停止）'}</span>}
                      {r.held && <span class="tag pos">保有</span>}
                    </td>
                    <td class="fd-actions">
                      <button class={cls('btn sm ghost', compareIds.value.includes(r.d.id) && 'on')} onClick={() => toggleCompare(r.d.id)} aria-pressed={compareIds.value.includes(r.d.id)} aria-label={`${r.d.short}を比較に追加`} title="比較に追加">{compareIds.value.includes(r.d.id) ? <Check /> : <Plus />}<span class="hide-sm">比較</span></button>
                      <button class="btn sm buy" aria-label={`${r.d.short}を買う`} onClick={() => setTrade(r.d.id)}><ShoppingCart /><span class="hide-sm">買う</span></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p class="tiny sub panel-body" style={{ margin: 0 }}>リターンは分配金を再投資したとみなした値（信託報酬控除後）。記録が期間に満たないものは「—」（未算出）。ランキングは過去の実績で、将来の成績を示すものではありません。</p>
      </section>
      {trade && <FundTrade id={trade} onClose={() => setTrade(null)} />}
    </>
  );
}
