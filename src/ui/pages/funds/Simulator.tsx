// 積立シミュレーター：想定値による将来試算・モンテカルロ・一括投資と積立投資の比較（ゲーム内の過去データ）
import { useMemo, useState } from 'preact/hooks';
import { Calculator, Dices, History, Info, Plus, X } from 'lucide-preact';
import { FUND_DEFS, FUND_MAP, type FundId } from '../../../engine/funds/defs';
import { assumptions, correlation, lumpVsDca, lumpWinRate, monteCarlo, project, type McResult } from '../../../engine/funds/analytics';
import { game, rev } from '../../store';
import { cls, dayLabel, yen } from '../../format';
import { Empty, Toggle } from '../../components/common';
import { SeriesChart } from '../../components/charts';
import { effFee, rp, rpPlain, rTone, YenInput } from './shared';

const man = (v: number) => (Math.abs(v) >= 1e8 ? `${(v / 1e8).toLocaleString('ja-JP', { maximumFractionDigits: 2 })}億円` : `${Math.round(v / 1e4).toLocaleString('ja-JP')}万円`);
const num = (s: string) => Number(s.replace(/[^\d.-]/g, '')) || 0;

export function SimulatorPage() {
  rev.value;
  return (
    <>
      <div class="page-head"><div><h1>積立シミュレーター</h1><p>始める前に将来の資産額を試算します</p></div></div>
      <div class="wx-note"><Info /><span>試算は入力した<b>想定値による計算</b>で、ゲーム内の実際の運用成果とは別物です。実際の成果は世界経済・企業業績・為替で変わり、元本割れすることもあります。結果は将来の成果を保証しません。</span></div>
      <Projection />
      <MonteCarlo />
      <LumpVsDca />
    </>
  );
}

function Projection() {
  const [fund, setFund] = useState<string>('gac');
  const a0 = assumptions(game.funds, fund);
  const d0 = FUND_MAP[fund as FundId];
  const [initial, setInitial] = useState(0);
  const [monthly, setMonthly] = useState(30_000);
  const [years, setYears] = useState(20);
  const [annual, setAnnual] = useState(Math.round(a0.mu * 1000) / 10);
  const [fee, setFee] = useState(effFee(d0));
  const [dist, setDist] = useState(d0.dist ? 2.5 : 0);
  const [reinvest, setReinvest] = useState(true);
  const [infl, setInfl] = useState(2);
  const pick = (id: string) => {
    setFund(id);
    const a = assumptions(game.funds, id), d = FUND_MAP[id as FundId];
    setAnnual(Math.round(a.mu * 1000) / 10); setFee(effFee(d)); setDist(d.dist ? (d.cat === 'bond' ? 3 : 2.5) : 0);
  };
  const sc = [{ k: '楽観', r: annual + 3, c: '#1ec98f' }, { k: '標準', r: annual, c: '#d1a954' }, { k: '悲観', r: annual - 3, c: '#f04a5d' }];
  const runs = sc.map((s) => project({ initial, monthly, years, annual: s.r, fee, distYield: dist, reinvest, inflation: infl }));
  const std = runs[1];
  const last = std[std.length - 1];
  // 複利効果：運用益を再投資しない（単利）場合との差
  const simple = useMemo(() => {
    const r = (annual - fee) / 100;
    let v = initial * (1 + r * years);
    for (let m = 1; m <= years * 12; m++) v += monthly * (1 + r * (years * 12 - m) / 12);
    return v;
  }, [initial, monthly, years, annual, fee]);
  const DAY = 1; // 横軸は「年」
  return (
    <section class="panel" style={{ marginTop: 12 }}>
      <div class="panel-head"><h2><Calculator />将来資産の試算</h2><span class="tiny sub">想定年率は{a0.source === 'history' ? 'このファンドの実績と分類の既定値の平均' : '分類ごとの既定値'}（変更できます）</span></div>
      <div class="fd-sim panel-body">
        <div class="fd-sim-in">
          <div class="field"><label for="sim-f">参考にするファンド</label><select id="sim-f" class="input" value={fund} onChange={(e) => pick(e.currentTarget.value)}>{FUND_DEFS.map((d) => <option value={d.id}>{d.name}</option>)}</select></div>
          <div class="field"><label for="sim-i">初期投資額</label><YenInput id="sim-i" value={initial} onChange={setInitial} label="初期投資額" step={100_000} /></div>
          <div class="field"><label for="sim-m">毎月の積立金額</label><YenInput id="sim-m" value={monthly} onChange={setMonthly} label="毎月の積立金額" step={10_000} /></div>
          <div class="field"><label for="sim-y">積立期間</label><div class="input-group"><input id="sim-y" class="input num" inputMode="numeric" value={years} onInput={(e) => setYears(Math.max(1, Math.min(60, num(e.currentTarget.value))))} /><span class="suffix">年</span></div></div>
          <div class="field"><label for="sim-r">想定年率リターン（分配込み）</label><div class="input-group"><input id="sim-r" class="input num" inputMode="decimal" value={annual} onInput={(e) => setAnnual(num(e.currentTarget.value))} /><span class="suffix">%</span></div></div>
          <div class="field"><label for="sim-fee">信託報酬（年）</label><div class="input-group"><input id="sim-fee" class="input num" inputMode="decimal" value={fee} onInput={(e) => setFee(num(e.currentTarget.value))} /><span class="suffix">%</span></div></div>
          <div class="field"><label for="sim-d">分配金利回り</label><div class="input-group"><input id="sim-d" class="input num" inputMode="decimal" value={dist} onInput={(e) => setDist(num(e.currentTarget.value))} /><span class="suffix">%</span></div></div>
          <div class="field"><label for="sim-inf">想定インフレ率</label><div class="input-group"><input id="sim-inf" class="input num" inputMode="decimal" value={infl} onInput={(e) => setInfl(num(e.currentTarget.value))} /><span class="suffix">%</span></div></div>
          <div class="field"><span class="lab">分配金</span><Toggle checked={reinvest} onChange={setReinvest} label="分配金を再投資する" /><span class="tiny sub">{reinvest ? '再投資して複利で運用' : '現金で受け取り（複利に回らない）'}</span></div>
        </div>
        <div class="fd-sim-out">
          <div class="wx-kpis">
            <div class="wx-stat"><span class="l">投資元本</span><span class="v num">{man(last.principal)}</span></div>
            <div class="wx-stat"><span class="l">想定運用益（標準）</span><span class={cls('v num', rTone(last.value - last.principal))}>{man(last.value - last.principal)}</span></div>
            <div class="wx-stat"><span class="l">想定最終資産額（標準）</span><span class="v num">{man(last.value)}</span><span class="s">今の価値で {man(last.real)}（インフレ調整後）</span></div>
            <div class="wx-stat"><span class="l">複利効果</span><span class="v num">{man(last.value - simple)}</span><span class="s">運用益も運用した分の上乗せ</span></div>
            {!reinvest && <div class="wx-stat"><span class="l">受け取る分配金の累計</span><span class="v num">{man(last.cashDist)}</span></div>}
          </div>
          <SeriesChart height={220} fmt={(v) => man(v)} xfmt={(y) => `${y}年後`} series={[
            ...sc.map((s, i) => ({ name: `${s.k}（年${s.r.toFixed(1)}%）`, color: s.c, data: runs[i].map((r) => ({ d: r.year * DAY, v: r.value })), area: i === 1 })),
            { name: '投資元本', color: '#8a9ab2', data: std.map((r) => ({ d: r.year * DAY, v: r.principal })) },
          ]} />
          <div class="table-wrap">
            <table class="t">
              <thead><tr><th>シナリオ</th><th class="num">想定年率</th><th class="num">最終資産額</th><th class="num">運用益</th><th class="num hide-sm">インフレ調整後</th></tr></thead>
              <tbody>{sc.map((s, i) => { const r = runs[i][runs[i].length - 1]; return <tr><td><i class="fd-dot" style={{ background: s.c }} />{s.k}</td><td class="num">{s.r.toFixed(1)}%</td><td class="num">{man(r.value)}</td><td class={cls('num', rTone(r.value - r.principal))}>{man(r.value - r.principal)}</td><td class="num hide-sm">{man(r.real)}</td></tr>; })}</tbody>
            </table>
          </div>
          <details class="fd-years"><summary class="small">年ごとの資産推移（標準）</summary>
            <div class="table-wrap"><table class="t"><thead><tr><th class="num">年</th><th class="num">元本</th><th class="num">資産額</th><th class="num">うち運用益</th><th class="num">インフレ調整後</th></tr></thead>
              <tbody>{std.slice(1).map((r) => <tr><td class="num">{r.year}</td><td class="num">{man(r.principal)}</td><td class="num">{man(r.value)}</td><td class="num">{man(r.value - r.principal)}</td><td class="num">{man(r.real)}</td></tr>)}</tbody></table></div>
          </details>
        </div>
      </div>
    </section>
  );
}

function MonteCarlo() {
  const g = game;
  const plan = g.funds.st.plans.find((p) => p.enabled && p.items.every((x) => x.t === 'fund'));
  const [items, setItems] = useState<{ id: string; w: number }[]>(plan ? plan.items.map((x) => ({ id: x.id, w: x.w })) : [{ id: 'gac', w: 70 }, { id: 'bond', w: 30 }]);
  const [initial, setInitial] = useState(0);
  const [monthly, setMonthly] = useState(30_000);
  const [years, setYears] = useState(20);
  const [goal, setGoal] = useState(15_000_000);
  const [res, setRes] = useState<McResult | null>(null);
  const [busy, setBusy] = useState(false);
  const sum = items.reduce((a, x) => a + x.w, 0);
  const run = () => {
    setBusy(true);
    // 描画を止めないよう次のフレームで計算（1,000通り×月次。数十ミリ秒）
    setTimeout(() => {
      const as = items.map((x) => ({ w: x.w / sum, ...assumptions(g.funds, x.id) }));
      const corr = items.map((a) => items.map((b) => correlation(g.funds, a.id, b.id)));
      const fee = items.reduce((a, x) => a + (x.w / sum) * effFee(FUND_MAP[x.id as FundId]), 0) / 100;
      setRes(monteCarlo({ initial, monthly, years, assets: as, corr, fee, goal, paths: 1000, seed: 20260101 }));
      setBusy(false);
    }, 16);
  };
  const DAY = 1;
  return (
    <section class="panel" style={{ marginTop: 12 }}>
      <div class="panel-head"><h2><Dices />モンテカルロ・シミュレーション</h2><span class="tiny sub">ファンドの期待リターン・ばらつき・相関から1,000通りの推移を作ります</span></div>
      <div class="fd-sim panel-body">
        <div class="fd-sim-in">
          <ul class="fd-items">
            {items.map((x, i) => (
              <li>
                <select class="input sm" value={x.id} onChange={(e) => setItems(items.map((y, j) => (j === i ? { ...y, id: e.currentTarget.value } : y)))} aria-label="ファンド">{FUND_DEFS.map((d) => <option value={d.id}>{d.short}</option>)}</select>
                <div class="input-group fd-w"><input class="input num" inputMode="numeric" value={x.w} aria-label="配分（%）" onInput={(e) => setItems(items.map((y, j) => (j === i ? { ...y, w: num(e.currentTarget.value) } : y)))} /><span class="suffix">%</span></div>
                <button class="btn sm ghost" aria-label="外す" disabled={items.length < 2} onClick={() => setItems(items.filter((_, j) => j !== i))}><X /></button>
              </li>
            ))}
          </ul>
          <div class="row"><button class="btn sm" disabled={items.length >= 5} onClick={() => setItems([...items, { id: 'hdv', w: 0 }])}><Plus />ファンドを追加</button><span class={cls('small num', Math.abs(sum - 100) < 0.01 ? 'up' : 'down')}>合計 {sum}%</span></div>
          <div class="field"><label for="mc-i">初期投資額</label><YenInput id="mc-i" value={initial} onChange={setInitial} label="初期投資額" step={100_000} /></div>
          <div class="field"><label for="mc-m">毎月の積立金額</label><YenInput id="mc-m" value={monthly} onChange={setMonthly} label="毎月の積立金額" step={10_000} /></div>
          <div class="field"><label for="mc-y">期間</label><div class="input-group"><input id="mc-y" class="input num" inputMode="numeric" value={years} onInput={(e) => setYears(Math.max(1, Math.min(50, num(e.currentTarget.value))))} /><span class="suffix">年</span></div></div>
          <div class="field"><label for="mc-g">目標資産額</label><YenInput id="mc-g" value={goal} onChange={setGoal} label="目標資産額" step={1_000_000} /></div>
          <button class="btn buy block" disabled={busy || Math.abs(sum - 100) > 0.01} onClick={run}>{busy ? '計算中…' : '1,000通りを計算する'}</button>
        </div>
        <div class="fd-sim-out">
          {!res ? <Empty>条件を決めて「計算する」を押してください。</Empty> : (
            <>
              <div class="wx-kpis">
                <div class="wx-stat"><span class="l">資産額の中央値</span><span class="v num">{man(res.finalP50)}</span><span class="s">元本 {man(res.principal[res.principal.length - 1])}</span></div>
                <div class="wx-stat"><span class="l">上位10%</span><span class="v num up">{man(res.finalP90)}</span></div>
                <div class="wx-stat"><span class="l">下位10%</span><span class="v num down">{man(res.finalP10)}</span></div>
                <div class="wx-stat"><span class="l">元本割れの割合</span><span class={cls('v num', res.lossProb > 0.1 ? 'down' : '')}>{rpPlain(res.lossProb, 1)}</span></div>
                <div class="wx-stat"><span class="l">目標に届いた割合</span><span class="v num">{goal > 0 ? rpPlain(res.goalProb, 1) : '—'}</span></div>
              </div>
              <SeriesChart height={230} fmt={(v) => man(v)} xfmt={(y) => `${y}年後`} series={[
                { name: '上位10%', color: '#1ec98f', data: res.p90.map((v, y) => ({ d: y * DAY, v })) },
                { name: '中央値', color: '#d1a954', data: res.p50.map((v, y) => ({ d: y * DAY, v })), area: true },
                { name: '下位10%', color: '#f04a5d', data: res.p10.map((v, y) => ({ d: y * DAY, v })) },
                { name: '投資元本', color: '#8a9ab2', data: res.principal.map((v, y) => ({ d: y * DAY, v })) },
              ]} />
              <p class="tiny sub" style={{ margin: 0 }}>想定：年率 {rp(res.mu)}・ばらつき {rpPlain(res.sigma)}（ゲーム内の実績が1年半以上あるファンドは実績と分類の既定値の平均、ないものは既定値）。資産の8割が上位10%と下位10%の間に入る想定です。</p>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

function LumpVsDca() {
  const g = game;
  const [fund, setFund] = useState('gac');
  const f = g.funds.fund(fund)!;
  const avail = (f.hist[f.hist.length - 1]?.[0] ?? 0) - (f.hist[0]?.[0] ?? 0);
  const opts = [60, 120, 240, 480, 720, 1200].filter((d) => d <= avail);
  const [days, setDays] = useState(240);
  const len = opts.includes(days) ? days : opts[opts.length - 1] ?? 0;
  const start = (f.hist[f.hist.length - 1]?.[0] ?? 0) - len;
  const res = len ? lumpVsDca(f, start, len, 1_200_000) : null;
  const win = len ? lumpWinRate(f, len) : null;
  const NAME = { lump: '一括投資（最初に全額）', daily: '毎日積立', weekly: '毎週積立', monthly: '毎月積立' };
  return (
    <section class="panel" style={{ marginTop: 12 }}>
      <div class="panel-head"><h2><History />一括投資と積立投資の比較（ゲーム内の過去の基準価額）</h2></div>
      <div class="panel-body">
        <div class="row wrap">
          <select class="input sm" value={fund} onChange={(e) => setFund(e.currentTarget.value)} aria-label="ファンド">{FUND_DEFS.map((d) => <option value={d.id}>{d.short}</option>)}</select>
          <span class="seg" role="group" aria-label="期間">{[60, 120, 240, 480, 720, 1200].map((d) => <button class={cls(len === d && 'on')} disabled={!opts.includes(d)} aria-pressed={len === d} onClick={() => setDays(d)}>{d >= 240 ? `${d / 240}年` : `${d / 20}か月`}</button>)}</span>
        </div>
        {!res ? <Empty>比較できるだけの記録がまだありません（最低3か月）。日付が進むと比較できます。</Empty> : (
          <>
            <p class="small sub">同じ元本 120万円を、{dayLabel(start)}からの{len}日間で投資した場合（積立は期間全体に均等に分けて購入、まだ買っていない現金は利息0%、売買手数料なし、分配金は再投資）。</p>
            <div class="table-wrap"><table class="t">
              <thead><tr><th>方法</th><th class="num">最終評価額</th><th class="num">損益</th><th class="num">リターン</th></tr></thead>
              <tbody>{[...res].sort((a, b) => b.final - a.final).map((r, i) => <tr><td>{i === 0 && <span class="tag gold">今回の最高</span>} {NAME[r.method]}</td><td class="num">{yen(Math.round(r.final))}</td><td class={cls('num', rTone(r.final - r.invested))}>{yen(Math.round(r.final - r.invested))}</td><td class={cls('num', rTone(r.ret))}>{rp(r.ret)}</td></tr>)}</tbody>
            </table></div>
            {win && <p class="small">過去のあらゆる開始日（{win.n}通り）で比べると、一括投資が毎月積立を上回ったのは <b class="num">{rpPlain(win.lumpWins, 0)}</b>。平均リターンは一括 {rp(win.avgLump)}・毎月積立 {rp(win.avgMonthly)}。上がり続ける期間は一括が有利になりやすく、下落の後に回復する期間は積立が有利になりやすい — どちらが常に勝つわけではありません。</p>}
          </>
        )}
      </div>
    </section>
  );
}
