// 産業分析（一覧・サプライチェーン図）と産業詳細
import { useState } from 'preact/hooks';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Building2, Globe, LineChart, Network, Newspaper, Swords, Table } from 'lucide-preact';
import { COMMODITY_MAP, COUNTRY_DEFS, INDUSTRY_MAP, STAGE_NAME } from '../../../engine/wx';
import { LINKS } from '../../../engine/wx/industries';
import { profileOf } from '../../../engine/wx/seed';
import type { IndStage, IndustryId, IndustryState } from '../../../engine/wx/types';
import { dayChange, marketCap, per } from '../../../engine/market';
import { game, hrefOf, navigate, rev } from '../../store';
import { cls, pct, shortYen } from '../../format';
import { Empty } from '../../components/common';
import { SeriesChart } from '../../components/charts';
import { SupplyChain } from '../../components/wx/SupplyChain';
import { CoLogo } from '../../components/wx/CompanyLogo';
import { Flag } from '../../components/wx/Flag';
import { COMM_META, CountryLink, HBar, IND_COLOR, MiniLine, Stat, cho, pp, sp, toneOf } from '../../components/wx/util';
import { NewsList } from '../News';

const STAGE_TONE: Record<IndStage, string> = { birth: '', growth: 'pos', surge: 'gold', mature: '', glut: 'neg', decline: 'neg', regrowth: 'pos' };
export function StageTag({ s }: { s: IndStage }) { return <span class={cls('tag', STAGE_TONE[s])}>{STAGE_NAME[s]}</span>; }

type SK = 'name' | 'size' | 'g' | 'dem' | 'cap' | 'u' | 'inv' | 'capex' | 'margin' | 'val';
const util = (s: IndustryState) => s.dem / s.cap;

export function IndustriesPage() {
  rev.value;
  const wx = game.wx;
  const [sel, setSel] = useState<IndustryId | null>(null);
  const [sort, setSort] = useState<{ k: SK; d: 1 | -1 }>({ k: 'size', d: -1 });
  const inds = wx.w.inds;
  const val = (s: IndustryState, k: SK): number | string => k === 'name' ? INDUSTRY_MAP[s.id].name : k === 'u' ? util(s) : (s as any)[k];
  const rows = [...inds].sort((a, b) => { const x = val(a, sort.k), y = val(b, sort.k); return (typeof x === 'string' ? x.localeCompare(y as string, 'ja') : x - (y as number)) * sort.d; });
  const tot = inds.reduce((a, s) => a + s.size, 0);
  const avgG = inds.reduce((a, s) => a + s.g * s.size, 0) / tot;
  const cnt = (st: IndStage[]) => inds.filter((s) => st.includes(s.stage)).length;
  const th = (label: string, k: SK, cls2 = '') => (
    <th class={cls('sortable num', cls2)} onClick={() => setSort({ k, d: sort.k === k ? (sort.d === 1 ? -1 : 1) : -1 })} aria-sort={sort.k === k ? (sort.d === 1 ? 'ascending' : 'descending') : 'none'}>
      {label}{sort.k === k && (sort.d === 1 ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}
    </th>
  );
  const s = sel ? wx.industry(sel) : null;
  return (
    <>
      <div class="page-head"><div><h1>産業分析</h1><p>38産業の需要・供給・利益率と、産業どうしのつながり（サプライチェーン）</p></div></div>
      <div class="wx-kpis">
        <Stat label="世界の産業規模" value={cho(tot)} sub="38産業の合計" />
        <Stat label="需要成長率（加重）" value={sp(avgG)} tone={toneOf(avgG - 2)} />
        <Stat label="急成長・再成長" value={`${cnt(['surge', 'regrowth'])}産業`} tone="up" />
        <Stat label="過剰供給・衰退" value={`${cnt(['glut', 'decline'])}産業`} tone={cnt(['glut', 'decline']) ? 'down' : ''} />
      </div>
      <div class="grid g-12">
        <section class="panel span-12">
          <div class="panel-head"><h2><Network />サプライチェーン</h2><span class="tiny sub hide-sm">左が上流・右が下流。産業を選ぶと<span style={{ color: '#7fa6f5' }}>上流</span>と<span class="gold">下流</span>をたどります</span></div>
          <div class="wx-sc-grid">
            <SupplyChain sel={sel} onSelect={setSel} />
            <div class="wx-sc-side">
              {s ? (
                <>
                  <div class="row between"><b>{INDUSTRY_MAP[s.id].name}</b><StageTag s={s.stage} /></div>
                  <p class="tiny sub">{INDUSTRY_MAP[s.id].desc}</p>
                  <dl class="dl one">
                    <div><dt>需要成長率</dt><dd class={toneOf(s.g)}>{sp(s.g)}</dd></div>
                    <div><dt>稼働率</dt><dd>{pp(util(s) * 100, 0)}</dd></div>
                    <div><dt>利益率</dt><dd>{pp(s.margin * 100)}</dd></div>
                    <div><dt>上流</dt><dd class="txt">{LINKS.filter((l) => l[1] === s.id).map((l) => INDUSTRY_MAP[l[0]].name).join('・') || 'なし'}</dd></div>
                    <div><dt>下流</dt><dd class="txt">{LINKS.filter((l) => l[0] === s.id).map((l) => INDUSTRY_MAP[l[1]].name).join('・') || 'なし'}</dd></div>
                  </dl>
                  <a class="btn sm gold block" href={hrefOf(`/world/industry/${s.id}`)}>産業の詳細<ArrowRight /></a>
                </>
              ) : <p class="small sub">図の産業を選ぶと、需要が伝わる道筋（下流→上流）と、供給不足やコストが伝わる道筋（上流→下流）を強調します。</p>}
            </div>
          </div>
        </section>
        <section class="panel span-12">
          <div class="panel-head"><h2><Table />産業一覧</h2><span class="tiny sub">見出しで並べ替え・行を選ぶと詳細</span></div>
          <div class="table-wrap">
            <table class="t wx-ind-t">
              <thead><tr>
                <th class="sortable" onClick={() => setSort({ k: 'name', d: sort.k === 'name' ? (sort.d === 1 ? -1 : 1) : 1 })}>産業</th>
                <th class="hide-sm">サイクル</th>
                {th('規模', 'size')}{th('成長率', 'g')}<th class="hide-sm">推移</th>{th('需要', 'dem', 'hide-sm')}{th('供給能力', 'cap', 'hide-sm')}{th('稼働率', 'u', 'hide-sm')}{th('在庫', 'inv', 'hide-sm')}{th('設備投資', 'capex', 'hide-sm')}{th('利益率', 'margin')}{th('評価', 'val', 'hide-sm')}
              </tr></thead>
              <tbody>
                {rows.map((x) => (
                  <tr class="click" onClick={() => navigate(`/world/industry/${x.id}`)}>
                    <td><span class="row" style={{ gap: 6 }}><i class="sw" style={{ background: IND_COLOR[x.id] }} /><b>{INDUSTRY_MAP[x.id].name}</b></span></td>
                    <td class="hide-sm"><StageTag s={x.stage} /></td>
                    <td class="num">{cho(x.size)}</td>
                    <td class={cls('num', toneOf(x.g))}>{sp(x.g)}</td>
                    <td class="hide-sm"><MiniLine data={x.hist.slice(-24).map((h) => h.g).concat(x.g)} w={60} h={18} fill={false} /></td>
                    <td class="num hide-sm">{x.dem.toFixed(1)}</td>
                    <td class="num hide-sm">{x.cap.toFixed(1)}</td>
                    <td class={cls('num hide-sm', util(x) > 0.98 ? 'up' : util(x) < 0.82 ? 'down' : '')}>{pp(util(x) * 100, 0)}</td>
                    <td class={cls('num hide-sm', x.inv > 1.2 ? 'down' : '')}>{x.inv.toFixed(2)}</td>
                    <td class="num hide-sm">{pp(x.capex * 100)}</td>
                    <td class={cls('num', toneOf(x.margin))}>{pp(x.margin * 100)}</td>
                    <td class="num hide-sm">{x.val.toFixed(2)}倍</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p class="tiny mute panel-body">需要・供給能力は初期を1とした指数。稼働率＝需要÷供給能力。在庫は1が適正水準。評価は株式市場での評価倍率（平常＝1）。</p>
        </section>
      </div>
    </>
  );
}

type HK = 'g' | 'm' | 'p' | 'u';
const HMET: { k: HK; label: string; color: string; scale: number; fmt: (v: number) => string }[] = [
  { k: 'g', label: '需要成長率', color: '#1ec98f', scale: 1, fmt: (v) => `${v.toFixed(1)}%` },
  { k: 'm', label: '利益率', color: '#d1a954', scale: 100, fmt: (v) => `${v.toFixed(1)}%` },
  { k: 'p', label: '製品価格', color: '#5b8def', scale: 1, fmt: (v) => v.toFixed(3) },
  { k: 'u', label: '稼働率', color: '#a77bff', scale: 100, fmt: (v) => `${v.toFixed(0)}%` },
];

export function IndustryPage({ id }: { id: IndustryId }) {
  rev.value;
  const wx = game.wx;
  const s = wx.industry(id);
  const d = INDUSTRY_MAP[id];
  const day = game.day;
  const [hk, setHk] = useState<HK>('g');
  const H = HMET.find((x) => x.k === hk)!;
  const cur: Record<HK, number> = { g: s.g, m: s.margin, p: s.price, u: util(s) };
  const data = [...s.hist.map((h) => ({ d: h.d, v: h[hk] * H.scale })), { d: day, v: cur[hk] * H.scale }];
  const cos = game.s.companies.filter((c) => c.ind === id && c.status !== 'delisted').sort((a, b) => marketCap(b) - marketCap(a));
  const up = LINKS.filter((l) => l[1] === id), down = LINKS.filter((l) => l[0] === id);
  const countries = COUNTRY_DEFS.filter((c) => (c.ind[id] ?? 0) > 0).sort((a, b) => (b.ind[id] ?? 0) - (a.ind[id] ?? 0));
  const maxShare = Math.max(1, ...countries.map((c) => c.ind[id] ?? 0));
  const news = game.s.news.filter((n) => n.inds?.includes(id)).slice(0, 10);
  // 上位企業のプロフィールにある競合（業界外を含む）
  const rivals = new Map<string, number>();
  for (const c of cos.slice(0, 6)) for (const t of profileOf(c)?.competitors ?? []) rivals.set(t, (rivals.get(t) ?? 0) + 1);
  const rivalCos = [...rivals.keys()].map((t) => game.s.companies.find((c) => c.ticker === t && c.status !== 'delisted')).filter((c): c is NonNullable<typeof c> => !!c && c.ind !== id).slice(0, 10);
  const costs = Object.entries(d.cost ?? {}) as [keyof typeof COMMODITY_MAP, number][];
  const sells = Object.entries(d.sells ?? {}) as [keyof typeof COMMODITY_MAP, number][];
  return (
    <>
      <div><button class="link" onClick={() => (history.length > 1 ? history.back() : navigate('/world/industries'))}><ArrowLeft />戻る</button></div>
      <div class="wx-chead">
        <span class="wx-indmark" style={{ background: IND_COLOR[id] }} />
        <div class="grow">
          <div class="row wrap" style={{ gap: 8 }}><h1>{d.name}</h1><StageTag s={s.stage} /><span class="tiny sub">この段階に入って{s.stageDays}日</span></div>
          <p class="small sub" style={{ marginTop: 4 }}>{d.desc}</p>
        </div>
      </div>
      <div class="wx-kpis">
        <Stat label="産業規模" value={cho(s.size)} />
        <Stat label="需要成長率" value={sp(s.g)} tone={toneOf(s.g)} sub={<>構造的な成長 {sp(s.trend)}</>} />
        <Stat label="稼働率" value={pp(util(s) * 100, 0)} tone={util(s) > 0.98 ? 'up' : util(s) < 0.82 ? 'down' : ''} sub={<>需要 {s.dem.toFixed(2)}／供給 {s.cap.toFixed(2)}</>} />
        <Stat label="在庫水準" value={s.inv.toFixed(2)} tone={s.inv > 1.2 ? 'down' : ''} sub="1が適正" />
        <Stat label="営業利益率" value={pp(s.margin * 100)} tone={toneOf(s.margin - d.margin)} sub={<>平常 {pp(d.margin * 100)}</>} />
        <Stat label="設備投資" value={pp(s.capex * 100)} sub="売上比" />
        <Stat label="製品価格" value={s.price.toFixed(3)} sub="初期＝1" />
        <Stat label="市場の評価" value={`${s.val.toFixed(2)}倍`} sub="平常＝1" />
      </div>
      <div class="grid g-12">
        <section class="panel span-8">
          <div class="panel-head">
            <h2><LineChart />推移</h2>
            <div class="seg" role="group" aria-label="指標">{HMET.map((m) => <button class={cls(hk === m.k && 'on')} onClick={() => setHk(m.k)} aria-pressed={hk === m.k}>{m.label}</button>)}</div>
          </div>
          <div class="panel-body">
            {s.hist.length >= 1 ? <SeriesChart key={hk} series={[{ name: H.label, color: H.color, area: true, data }]} height={240} fmt={H.fmt} /> : <Empty>四半期ごとに記録します。</Empty>}
          </div>
        </section>
        <section class="panel span-4">
          <div class="panel-head"><h2><Network />関連産業</h2><a class="link" href={hrefOf('/world/industries')}>全体図<ArrowRight /></a></div>
          <div class="panel-body">
            <div class="tiny sub">上流（仕入れ・部品・設備）</div>
            <ul class="wx-bars">{up.length ? up.map(([a, , w]) => <IndRow id={a} w={w} />) : <li class="tiny mute">なし</li>}</ul>
            <div class="tiny sub" style={{ marginTop: 10 }}>下流（顧客となる産業）</div>
            <ul class="wx-bars">{down.length ? down.map(([, b, w]) => <IndRow id={b} w={w} />) : <li class="tiny mute">なし</li>}</ul>
            {(costs.length > 0 || sells.length > 0) && <div class="tiny sub" style={{ marginTop: 10 }}>資源とのつながり</div>}
            <div class="chips">
              {costs.map(([k, v]) => <a class="tag" href={hrefOf('/world/commodities')}><i class="cm" style={{ background: COMM_META[k].c }} />{COMMODITY_MAP[k].name} 原価の{(v * 100).toFixed(0)}%</a>)}
              {sells.map(([k, v]) => <a class="tag pos" href={hrefOf('/world/commodities')}><i class="cm" style={{ background: COMM_META[k].c }} />{COMMODITY_MAP[k].name} 収入の{(v * 100).toFixed(0)}%</a>)}
            </div>
          </div>
        </section>
        <section class="panel span-8">
          <div class="panel-head"><h2><Building2 />主要企業</h2><span class="tiny sub">{cos.length}社・時価総額順</span></div>
          {cos.length ? (
            <div class="table-wrap"><table class="t">
              <thead><tr><th>銘柄</th><th>国</th><th class="num">時価総額</th><th class="num">前日比</th><th class="num hide-sm">PER</th><th class="num hide-sm">シェア</th></tr></thead>
              <tbody>{cos.slice(0, 15).map((c) => (
                <tr class="click" onClick={() => navigate(`/stock/${c.id}`)}>
                  <td><div class="sym"><CoLogo c={c} size={24} /><div style={{ minWidth: 0 }}><div class="tk">{c.ticker}</div><div class="nm ellipsis">{c.name}</div></div></div></td>
                  <td><CountryLink id={c.cty ?? 'mizuho'} /></td>
                  <td class="num">{shortYen(marketCap(c))}</td>
                  <td class={cls('num', toneOf(dayChange(c)))}>{pct(dayChange(c))}</td>
                  <td class="num hide-sm">{per(c)?.toFixed(1) ?? '—'}</td>
                  <td class="num hide-sm">{profileOf(c) ? `${profileOf(c)!.share}%` : '—'}</td>
                </tr>
              ))}</tbody>
            </table></div>
          ) : <Empty>この産業の上場企業はありません。</Empty>}
        </section>
        <section class="panel span-4">
          <div class="panel-head"><h2><Globe />主な生産国</h2><span class="tiny sub">世界シェアの目安</span></div>
          <div class="panel-body">
            {countries.length ? <ul class="wx-bars">{countries.slice(0, 10).map((c) => <li><CountryLink id={c.id} /><HBar v={c.ind[id] ?? 0} max={maxShare} color={IND_COLOR[id]} /><span class="num">{c.ind[id]}%</span></li>)}</ul> : <p class="small sub">特定の国への集中はありません。</p>}
          </div>
        </section>
        <section class="panel span-4">
          <div class="panel-head"><h2><Swords />業界外の競合</h2></div>
          <div class="panel-body">
            {rivalCos.length ? <div class="chips">{rivalCos.map((c) => <a class="tag wx-co" href={hrefOf(`/stock/${c.id}`)}><CoLogo c={c} size={16} />{c.ticker}<Flag spec={(c.cty ? COUNTRY_DEFS.find((x) => x.id === c.cty) : COUNTRY_DEFS[0])!.flag} size={12} /></a>)}</div> : <p class="small sub">主要企業は同じ業界の中で競っています。</p>}
            <p class="tiny mute" style={{ marginTop: 8 }}>上位企業が競合として挙げる、他の産業に分類される企業です。</p>
          </div>
        </section>
        <section class="panel span-8">
          <div class="panel-head"><h2><Newspaper />関連ニュース</h2></div>
          {news.length ? <NewsList items={news} /> : <Empty>この産業に関するニュースはまだありません。</Empty>}
        </section>
      </div>
    </>
  );
}

function IndRow({ id, w }: { id: IndustryId; w: number }) {
  const s = game.wx.industry(id);
  return <li><a href={hrefOf(`/world/industry/${id}`)}><i class="sw" style={{ background: IND_COLOR[id] }} />{INDUSTRY_MAP[id].name}</a><HBar v={w} max={1} color={IND_COLOR[id]} /><span class={cls('num', toneOf(s.g))}>{sp(s.g, 0)}</span></li>;
}
