// ベンチャー投資（v29）：未上場企業への出資・ポートフォリオ・IPO予定・履歴・VCファンド
import type { ComponentChildren } from 'preact';
import { AlertTriangle, ArrowRight, Flame, Rocket, Sparkles } from 'lucide-preact';
import { game, hrefOf, rev } from '../../store';
import { cls, dayLabel, signedYen } from '../../format';
import { Empty } from '../../components/common';
import { useKept } from '../../components/common';
import { SEC, SECS, STAGES } from '../../../engine/vc/data';
import { ipoCandidates, portfolioReview, rankDeals, rankVentures, riskAlerts, followOns, type RankKind } from '../../../engine/vc/advice';
import type { Venture, VSec } from '../../../engine/vc/types';
import { Hint } from '../bank/ui';
import { Kpi, VRow, mult, oku, man, StageBadge } from './ui';
import { VenturePage } from './detail';
import { PortfolioPage } from './pf';
import { VcPage } from './vc';
import '../../../styles/venture.css';

export const VX_NAV: { path: string; label: string }[] = [
  { path: '/venture', label: 'マーケット' },
  { path: '/venture/deals', label: '調達中の案件' },
  { path: '/venture/rank', label: 'ランキング' },
  { path: '/venture/pf', label: 'ポートフォリオ' },
  { path: '/venture/ipo', label: 'IPO予定' },
  { path: '/venture/history', label: '成功・失敗の履歴' },
  { path: '/venture/vc', label: 'VCファンド' },
];

function Shell({ path, children }: { path: string; children: ComponentChildren }) {
  rev.value;
  const vc = game.vc;
  const r = portfolioReview(game);
  const active = (p: string) => (p === '/venture' ? path === '/venture' : path === p || path.startsWith(p + '/'));
  const pl = r.value + r.pend - r.cost;
  return (
    <div class="stack vx">
      <header class="vx-top">
        <div>
          <span class="tiny sub">未上場株の推定評価額</span>
          <b class="vx-big num">{man(r.value + r.pend)}</b>
          <span class="tiny sub">{r.n}社に投資・投資額 {man(r.cost + r.pend)}{r.cost > 0 && <> ・<span class={cls('num', pl >= 0 ? 'up' : 'down')}>{signedYen(pl)}</span></>}</span>
        </div>
        <div class="vx-top-side"><span class="tiny sub">業界での評価</span><b class="num">{Math.round(vc.st.rep)}</b></div>
      </header>
      <nav class="bk-nav" aria-label="ベンチャー投資のメニュー">
        {VX_NAV.map((n) => <a class={cls('bk-nav-link', active(n.path) && 'on')} aria-current={active(n.path) ? 'page' : undefined} href={hrefOf(n.path)}>{n.label}</a>)}
      </nav>
      {children}
    </div>
  );
}

/** 資金調達の環境（調達のしやすさ・評価額の水準・業種の熱気） */
function ClimateCard() {
  const c = game.vc.climate();
  const lv = (x: number) => (x >= 1.15 ? ['非常に良い', 'up'] : x >= 1.03 ? ['良い', 'up'] : x >= 0.95 ? ['ふつう', ''] : x >= 0.8 ? ['厳しい', 'down'] : ['非常に厳しい', 'down']);
  const hot = (Object.keys(c.heat) as VSec[]).sort((a, b) => c.heat[b] - c.heat[a]);
  const [f, ft] = lv(c.fund), [v, vt] = lv(c.val), [i, it] = lv(c.ipo / 0.55);
  return (
    <section class="panel">
      <div class="panel-head"><h2>資金調達の環境</h2><span class="tiny sub">世界経済・金利・株式市場から</span></div>
      <div class="panel-body stack">
        <div class="vx-kpis three">
          <Kpi label="調達のしやすさ" value={f} tone={ft} />
          <Kpi label="評価額の水準" value={v} tone={vt} />
          <Kpi label="上場の環境" value={i} tone={it} />
        </div>
        <div class="vx-heat">
          <span class="tiny sub">注目の業種</span>
          <div class="row wrap" style={{ gap: 6 }}>{hot.slice(0, 4).map((s) => <span class="tag pos"><Flame size={12} /> {SEC[s].short}</span>)}{hot.slice(-2).map((s) => <span class="tag">{SEC[s].short}（低調）</span>)}</div>
        </div>
      </div>
    </section>
  );
}

function Home() {
  rev.value;
  const vc = game.vc;
  const deals = rankDeals(game, 5);
  const ipo = ipoCandidates(game).slice(0, 3);
  const alerts = riskAlerts(game).slice(0, 3);
  const fo = followOns(game).slice(0, 3);
  const st = vc.st.stats;
  const act = vc.active();
  return (
    <>
      <Hint>ベンチャー投資は、上場していない若い会社に出資します。<strong>半分近くの投資は元本の多くを失います</strong>が、ごく一部が数十倍から数百倍になります。少額を多くの会社に分けるのが基本です。株は市場で自由に売れず、上場・買収などの出口まで長く持つことになります。</Hint>
      <ClimateCard />
      {alerts.length > 0 && (
        <section class="panel">
          <div class="panel-head"><h2><AlertTriangle size={15} /> 投資先の注意</h2></div>
          <div class="panel-body vx-list">{alerts.map((a) => <VRow v={a.v} sub={<span class="tiny down">{a.why}</span>} />)}</div>
        </section>
      )}
      {fo.length > 0 && (
        <section class="panel">
          <div class="panel-head"><h2>追加出資の機会</h2><span class="tiny sub">持分を保てる額（プロラタ）</span></div>
          <div class="panel-body vx-list">{fo.map((x) => <VRow v={x.v} right={<><b class="num">{man(x.prorata)}</b><span class="tiny sub">持分維持の額</span></>} />)}</div>
        </section>
      )}
      <section class="panel">
        <div class="panel-head"><h2><Sparkles size={15} /> アドバイザーの注目案件</h2><a class="tiny" href={hrefOf('/venture/deals')}>すべて <ArrowRight size={12} /></a></div>
        <div class="panel-body vx-list">
          {deals.length ? deals.map(({ v }) => <DealRow v={v} />) : <Empty>いま資金を募集している会社はありません</Empty>}
        </div>
        <p class="tiny sub vx-pad">公開されている情報と、あなたの調査の結果だけから選んでいます。将来の成功を保証するものではありません。</p>
      </section>
      {ipo.length > 0 && (
        <section class="panel">
          <div class="panel-head"><h2><Rocket size={15} /> 上場が近い会社</h2><a class="tiny" href={hrefOf('/venture/ipo')}>すべて <ArrowRight size={12} /></a></div>
          <div class="panel-body vx-list">{ipo.map((v) => <VRow v={v} />)}</div>
        </section>
      )}
      <section class="panel">
        <div class="panel-head"><h2>ベンチャー市場の統計</h2></div>
        <div class="panel-body vx-kpis">
          <Kpi label="活動中の会社" value={`${act.length}社`} sub={`${new Set(act.map((v) => v.iso)).size}か国`} />
          <Kpi label="募集中の案件" value={`${vc.openRounds().length}件`} />
          <Kpi label="ゲーム開始後の上場" value={`${st.ipo}社`} sub={`ユニコーン級 ${st.unicorn}社`} />
          <Kpi label="ゲーム開始後の買収・倒産" value={`${st.acq}社・${st.dead}社`} />
        </div>
      </section>
    </>
  );
}

/** 案件の行（評価額・必要額・段階・リスク・持分の見込み） */
function DealRow({ v }: { v: Venture }) {
  const vc = game.vc;
  const r = v.r!;
  const a = vc.allocation(v);
  const q = a.min > 0 ? vc.quote(v, a.min) : null;
  const left = Math.max(0, r.close - game.day);
  return (
    <VRow v={v} right={<><b class="num">{oku(r.pre)}</b><span class="tiny sub">調達前の評価額</span></>}
      sub={<div class="vx-deal tiny"><span>調達 <b class="num">{oku(r.amt)}</b></span><span>最低 <b class="num">{man(a.min)}</b></span>{q && <span>持分 <b class="num">{(q.pct * 100).toFixed(q.pct < 0.0001 ? 4 : 3)}%</b></span>}<span class={cls(left <= 3 && 'down')}>あと{left}日</span>{r.kind === 'down' && <span class="down">ダウンラウンド</span>}{r.mine > 0 && <span class="up">申込済 {man(r.mine)}</span>}</div>} />
  );
}

type Sort = 'score' | 'close' | 'small' | 'risk';
function Deals() {
  rev.value;
  const [stg, setStg] = useKept<number>('vx.deal.st', -1);
  const [sec, setSec] = useKept<string>('vx.deal.sec', '');
  const [sort, setSort] = useKept<Sort>('vx.deal.sort', 'score');
  const ranked = rankDeals(game, 999);
  let rows = ranked.filter(({ v }) => (stg < 0 || v.r!.st === stg) && (!sec || v.sec === sec));
  if (sort === 'close') rows = rows.sort((a, b) => a.v.r!.close - b.v.r!.close);
  if (sort === 'small') rows = rows.sort((a, b) => game.vc.allocation(a.v).min - game.vc.allocation(b.v).min || b.s.score - a.s.score);
  if (sort === 'risk') rows = rows.sort((a, b) => a.s.risk - b.s.risk || b.s.score - a.s.score);
  return (
    <section class="panel">
      <div class="panel-head"><h2>資金を募集中の会社</h2><span class="tiny sub">{rows.length}件</span></div>
      <div class="panel-body stack">
        <div class="vx-filters">
          <select class="input" aria-label="段階" value={stg} onChange={(e) => setStg(Number((e.target as HTMLSelectElement).value))}>
            <option value={-1}>すべての段階</option>{STAGES.map((s, i) => <option value={i}>{s.name}</option>)}
          </select>
          <select class="input" aria-label="業種" value={sec} onChange={(e) => setSec((e.target as HTMLSelectElement).value)}>
            <option value="">すべての業種</option>{SECS.map((s) => <option value={s.id}>{s.name}</option>)}
          </select>
          <select class="input" aria-label="並べ替え" value={sort} onChange={(e) => setSort((e.target as HTMLSelectElement).value as Sort)}>
            <option value="score">注目度の高い順</option><option value="close">締切の近い順</option><option value="small">少額から買える順</option><option value="risk">リスクの低い順</option>
          </select>
        </div>
        <div class="vx-list">{rows.length ? rows.slice(0, 80).map(({ v }) => <DealRow v={v} />) : <Empty>条件に合う案件はありません</Empty>}</div>
        {rows.length > 80 && <p class="tiny sub">上位80件を表示しています。絞り込むとほかの案件も見られます。</p>}
      </div>
    </section>
  );
}

const RANKS: { k: RankKind; label: string; note: string }[] = [
  { k: 'hot', label: '注目度', note: '公開情報と調査の結果からの総合点' },
  { k: 'value', label: '評価額', note: '直近の資金調達をもとにした推定評価額' },
  { k: 'growth', label: '成長率', note: '直近の評価額の伸び（年率）' },
  { k: 'raised', label: '調達総額', note: 'これまでに集めた資金の合計' },
  { k: 'fame', label: '知名度', note: '報道や評判の多さ' },
];
function Rank() {
  rev.value;
  const [k, setK] = useKept<RankKind>('vx.rank', 'hot');
  const def = RANKS.find((r) => r.k === k)!;
  const rows = rankVentures(game, k, 30);
  return (
    <section class="panel">
      <div class="panel-head"><h2>注目企業ランキング</h2></div>
      <div class="panel-body stack">
        <div class="seg wrap" role="tablist">{RANKS.map((r) => <button role="tab" aria-selected={k === r.k} class={cls(k === r.k && 'on')} onClick={() => setK(r.k)}>{r.label}</button>)}</div>
        <p class="tiny sub" style={{ margin: 0 }}>{def.note}</p>
        <ol class="vx-list vx-rank">{rows.map((v, i) => <li><span class="vx-rank-no num">{i + 1}</span><VRow v={v} /></li>)}</ol>
      </div>
    </section>
  );
}

function Ipo() {
  rev.value;
  const vc = game.vc;
  const plan = vc.active().filter((v) => v.ipoDay !== undefined).sort((a, b) => a.ipoDay! - b.ipoDay!);
  const cand = ipoCandidates(game).filter((v) => v.ipoDay === undefined);
  const recent = vc.st.done.filter((d) => d.k === 'ipo').slice(0, 10);
  return (
    <>
      <section class="panel">
        <div class="panel-head"><h2>上場が決まった会社</h2></div>
        <div class="panel-body vx-list">
          {plan.length ? plan.map((v) => <VRow v={v} right={<><b class="num">{dayLabel(v.ipoDay!)}</b><span class="tiny sub">上場予定日</span></>} />) : <Empty>いま上場が決まっている会社はありません</Empty>}
        </div>
        <p class="tiny sub vx-pad">上場すると、持っている株は株式市場の普通株に変わります。上場から90日間はロックアップで売れません。</p>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>上場の候補</h2><span class="tiny sub">規模・段階・売上から</span></div>
        <div class="panel-body vx-list">{cand.length ? cand.slice(0, 15).map((v) => <VRow v={v} />) : <Empty>候補はありません</Empty>}</div>
      </section>
      {recent.length > 0 && (
        <section class="panel">
          <div class="panel-head"><h2>最近上場した会社</h2></div>
          <div class="panel-body"><DoneList rows={recent} /></div>
        </section>
      )}
    </>
  );
}

const EXIT_NAME: Record<string, string> = { ipo: '上場', acq: '買収', dead: '倒産', liq: '清算', sale: '売却', buyback: '買い戻し' };
function DoneList({ rows }: { rows: typeof game.vc.st.done }) {
  return (
    <ul class="vx-done">{rows.map((d) => (
      <li><a href={hrefOf(`/venture/c/${d.id}`)}>
        <span class={cls('tag', d.k === 'ipo' || d.k === 'acq' ? (d.mult >= 1 ? 'pos' : '') : 'neg')}>{EXIT_NAME[d.k]}</span>
        <span class="ellipsis"><b>{d.n}</b><span class="tiny sub"> {game.vc.flag(d.iso)} {SEC[d.sec].short}・{dayLabel(d.d)}{d.by ? `・${d.by}` : ''}</span></span>
        <span class="num tiny">{d.val > 0 ? oku(d.val) : '—'}</span>
      </a></li>
    ))}</ul>
  );
}

function History() {
  rev.value;
  const vc = game.vc;
  const log = vc.st.log;
  const win = log.filter((x) => x.mult >= 1).length;
  const cost = log.reduce((a, x) => a + x.cost, 0), got = log.reduce((a, x) => a + x.got, 0);
  const best = [...log].sort((a, b) => b.mult - a.mult)[0];
  return (
    <>
      <section class="panel">
        <div class="panel-head"><h2>あなたの投資の結果</h2></div>
        <div class="panel-body stack">
          <div class="vx-kpis">
            <Kpi label="出口を迎えた投資" value={`${log.length}件`} sub={log.length ? `元本以上 ${win}件（${Math.round(win / log.length * 100)}%）` : undefined} />
            <Kpi label="回収額 ÷ 投資額" value={cost > 0 ? mult(got / cost) : '—'} tone={got >= cost ? 'up' : 'down'} sub={cost > 0 ? `${signedYen(got - cost)}` : undefined} />
            {best && <Kpi label="最高の成果" value={mult(best.mult)} sub={best.n} />}
          </div>
          {log.length ? (
            <ul class="vx-done">{log.map((x) => (
              <li><a href={hrefOf(`/venture/c/${x.vid}`)}>
                <span class={cls('tag', x.mult >= 1 ? 'pos' : 'neg')}>{EXIT_NAME[x.k]}</span>
                <span class="ellipsis"><b>{x.n}</b><span class="tiny sub"> {x.own === 'fund' ? 'ファンド・' : ''}{dayLabel(x.d)}・{STAGES[x.st0].short}から</span><span class="tiny sub vx-note">{x.note}</span></span>
                <span class="vx-done-r"><b class={cls('num', x.mult >= 1 ? 'up' : 'down')}>{mult(x.mult)}</b><span class="tiny sub num">{man(x.got)}</span></span>
              </a></li>
            ))}</ul>
          ) : <Empty>まだ出口を迎えた投資はありません</Empty>}
        </div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>市場全体の上場・買収・倒産</h2><span class="tiny sub">直近の{Math.min(60, vc.st.done.length)}件</span></div>
        <div class="panel-body"><DoneList rows={vc.st.done.slice(0, 60)} /></div>
      </section>
    </>
  );
}

export function VentureApp({ path }: { path: string }) {
  const p = path.split('/').filter(Boolean);
  if (p[1] === 'c' && p[2]) return <Shell path="/venture/c"><VenturePage id={p[2]} /></Shell>;
  if (p[1] === 'deals') return <Shell path={path}><Deals /></Shell>;
  if (p[1] === 'rank') return <Shell path={path}><Rank /></Shell>;
  if (p[1] === 'pf') return <Shell path={path}><PortfolioPage /></Shell>;
  if (p[1] === 'ipo') return <Shell path={path}><Ipo /></Shell>;
  if (p[1] === 'history') return <Shell path={path}><History /></Shell>;
  if (p[1] === 'vc') return <Shell path={path}><VcPage /></Shell>;
  return <Shell path="/venture"><Home /></Shell>;
}
export { StageBadge };
