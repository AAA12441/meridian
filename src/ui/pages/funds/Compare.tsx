// ファンド比較：開始時点を100とした推移・成績・構成・重複率
import { useState } from 'preact/hooks';
import { GitCompare, X } from 'lucide-preact';
import { FUND_DEFS, FUND_MAP, type FundId } from '../../../engine/funds/defs';
import { fundExposure, normalized, overlap, sortedShares } from '../../../engine/funds/analytics';
import { COUNTRY_MAP } from '../../../engine/wx/countries';
import { game, rev } from '../../store';
import { cls, dayLabel } from '../../format';
import { Empty } from '../../components/common';
import { SeriesChart } from '../../components/charts';
import { compareIds, effFee, FundName, Risk, rp, rpPlain, rTone, statsOf, toggleCompare } from './shared';

const COLORS = ['#d1a954', '#5b8def', '#1ec98f', '#e06c8a', '#a38ad6'];
const RANGES = [{ k: 60, l: '3か月' }, { k: 240, l: '1年' }, { k: 720, l: '3年' }, { k: 1200, l: '5年' }, { k: 0, l: '共通の全期間' }];

export function FundCompare() {
  rev.value;
  const g = game;
  const ids = compareIds.value;
  const [range, setRange] = useState(240);
  const day = g.day;
  const funds = ids.map((id) => g.funds.fund(id)!);
  // 共通して記録がある最初の日
  const commonStart = funds.length ? Math.max(...funds.map((f) => f.hist[0]?.[0] ?? day)) : day;
  const want = range ? day - range : commonStart;
  const from = Math.max(want, commonStart);
  const short = range > 0 && want < commonStart;
  const series = ids.map((id, i) => ({ name: FUND_MAP[id as FundId].short, color: COLORS[i], data: normalized(g.funds.fund(id)!, from).map(([d, v]) => ({ d, v })) }));
  const stats = ids.map((id) => statsOf(id));
  const exps = ids.map((id) => fundExposure(g.funds, id));
  const rows: { l: string; v: (i: number) => string; tone?: (i: number) => string; hint?: string }[] = [
    { l: '累積リターン（表示期間）', v: (i) => { const s = series[i].data; return s.length > 1 ? rp(s[s.length - 1].v / 100 - 1) : '未算出'; }, tone: (i) => { const s = series[i].data; return s.length > 1 ? rTone(s[s.length - 1].v - 100) : ''; } },
    { l: '1年リターン', v: (i) => rp(stats[i].ret1y), tone: (i) => rTone(stats[i].ret1y) },
    { l: '年率リターン（設定来）', v: (i) => (stats[i].annual === null ? '未算出' : rp(stats[i].annual)), tone: (i) => rTone(stats[i].annual) },
    { l: '最大下落率', v: (i) => (stats[i].maxDd === null ? '未算出' : rp(stats[i].maxDd)) },
    { l: 'ボラティリティ（年率）', v: (i) => (stats[i].vol === null ? '未算出' : rpPlain(stats[i].vol)) },
    { l: 'シャープレシオ', v: (i) => (stats[i].sharpe === null ? '未算出' : stats[i].sharpe!.toFixed(2)), hint: 'リスク（ばらつき）1単位あたりの超過リターン。高いほど効率的' },
    { l: '信託報酬（実質）', v: (i) => `${effFee(FUND_MAP[ids[i] as FundId]).toFixed(2)}%` },
    { l: '分配金利回り', v: (i) => (FUND_MAP[ids[i] as FundId].dist ? rpPlain(stats[i].distYield, 2) : '再投資型') },
    { l: '構成銘柄数', v: (i) => { const f = funds[i]; return f.pos.length ? `${f.pos.length}社` : f.bonds ? `債券${f.bonds.length}本` : f.sub ? `${f.sub.length}ファンド` : '金'; } },
    { l: '最大の国', v: (i) => { const c = sortedShares(exps[i].country, exps[i].total)[0]; return c ? `${COUNTRY_MAP[c.k as keyof typeof COUNTRY_MAP]?.short ?? c.k} ${rpPlain(c.w, 0)}` : '—'; } },
    { l: '最大の業種', v: (i) => { const c = sortedShares(exps[i].sector, exps[i].total)[0]; return c ? `${c.k} ${rpPlain(c.w, 0)}` : '—'; } },
  ];
  return (
    <>
      <div class="page-head"><div><h1>ファンド比較</h1><p>最大5本を、開始時点を100として比べます（分配金は再投資したとみなし、基準価額の水準の違いは影響しません）</p></div></div>
      <section class="panel">
        <div class="panel-head"><h2><GitCompare />比較するファンド（{ids.length}／5）</h2>
          <select class="input sm" value="" onChange={(e) => { if (e.currentTarget.value) toggleCompare(e.currentTarget.value); }} aria-label="ファンドを追加" disabled={ids.length >= 5}>
            <option value="">＋ ファンドを追加</option>{FUND_DEFS.filter((d) => !ids.includes(d.id)).map((d) => <option value={d.id}>{d.name}</option>)}
          </select>
        </div>
        {ids.length === 0 ? <Empty>ファンドを追加してください。ファンド市場の「比較」ボタンからも追加できます。</Empty> : (
          <ul class="fd-cmp-list">{ids.map((id, i) => <li><i style={{ background: COLORS[i] }} /><FundName id={id} /><Risk n={FUND_MAP[id as FundId].risk} /><button class="btn sm ghost" aria-label={`${FUND_MAP[id as FundId].short}を比較から外す`} onClick={() => toggleCompare(id)}><X /></button></li>)}</ul>
        )}
      </section>
      {ids.length > 0 && (
        <div class="grid g-12" style={{ marginTop: 12 }}>
          <section class="panel span-12">
            <div class="panel-head"><h2>推移（開始時点＝100）</h2><span class="seg" role="group" aria-label="期間">{RANGES.map((r) => <button class={cls(range === r.k && 'on')} aria-pressed={range === r.k} onClick={() => setRange(r.k)}>{r.l}</button>)}</span></div>
            <div class="panel-body">
              {series.every((s) => s.data.length < 3) ? <Empty>比較できる記録がまだありません。日付が進むと表示されます。</Empty> : <SeriesChart series={series} height={280} base={100} fmt={(v) => v.toFixed(1)} />}
              <p class="tiny sub" style={{ margin: '6px 0 0' }}>{dayLabel(from)}から。{short ? `選んだ期間のうち、すべてのファンドに記録があるのは${day - from}日分です（それより前は未算出）。` : ''}</p>
            </div>
          </section>
          <section class="panel span-12">
            <div class="panel-head"><h2>成績とコスト</h2><span class="tiny sub">過去の実績で、将来を約束するものではありません</span></div>
            <div class="table-wrap">
              <table class="t fd-cmp">
                <thead><tr><th /> {ids.map((id, i) => <th class="num"><i class="fd-dot" style={{ background: COLORS[i] }} />{FUND_MAP[id as FundId].short}</th>)}</tr></thead>
                <tbody>{rows.map((r) => <tr><th scope="row" title={r.hint}>{r.l}</th>{ids.map((_, i) => <td class={cls('num', r.tone?.(i))}>{r.v(i)}</td>)}</tr>)}</tbody>
              </table>
            </div>
          </section>
          {ids.length > 1 && (
            <section class="panel span-12">
              <div class="panel-head"><h2>組入銘柄の重複率</h2><span class="tiny sub">同じ企業への比率の小さい方を合計（100%＝中身が同じ）</span></div>
              <div class="table-wrap">
                <table class="t fd-cmp">
                  <thead><tr><th />{ids.map((id) => <th class="num">{FUND_MAP[id as FundId].short}</th>)}</tr></thead>
                  <tbody>{ids.map((a) => <tr><th scope="row">{FUND_MAP[a as FundId].short}</th>{ids.map((b) => { const o = a === b ? 1 : overlap(g.funds, a, b); return <td class="num" style={{ background: a === b ? undefined : `rgba(209,169,84,${(o * 0.5).toFixed(2)})` }}>{a === b ? '—' : rpPlain(o, 0)}</td>; })}</tr>)}</tbody>
                </table>
              </div>
            </section>
          )}
          <section class="panel span-12">
            <div class="panel-head"><h2>国別・業種別の構成</h2></div>
            <div class="fd-cmp-mix panel-body">
              {ids.map((id, i) => {
                const cs = sortedShares(exps[i].country, exps[i].total).slice(0, 5);
                const ss = sortedShares(exps[i].sector, exps[i].total).slice(0, 5);
                return (
                  <div>
                    <b class="small"><i class="fd-dot" style={{ background: COLORS[i] }} />{FUND_MAP[id as FundId].short}</b>
                    <ul class="fd-mini">{cs.map((x) => <li><span>{COUNTRY_MAP[x.k as keyof typeof COUNTRY_MAP]?.short ?? x.k}</span><span class="num">{rpPlain(x.w, 0)}</span></li>)}</ul>
                    <ul class="fd-mini">{ss.map((x) => <li><span>{x.k}</span><span class="num">{rpPlain(x.w, 0)}</span></li>)}</ul>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}
    </>
  );
}
