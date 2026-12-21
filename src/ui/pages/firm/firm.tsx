// 会社ごとの経営画面（タブ：概要・財務・事業・人事・投資/研究開発・資金調達・株主・株式上場・M&A・経営方針・ニュース）
import { isSimple } from '../../display';
import { convLinked } from '../../../engine/features';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  LayoutDashboard, FileSpreadsheet, Factory, Users, FlaskConical, Landmark, PieChart, TrendingUp, Handshake, Compass, Newspaper,
  Check, X, AlertTriangle, Plus, Minus, LogOut, Crown, Scale, ArrowRight,
} from 'lucide-preact';
import { game, rev, hrefOf, navigate } from '../../store';
import { cls, dayLabel } from '../../format';
import { Empty, Spark, Toggle } from '../../components/common';
import { FIRM_IND, FIRM_INDS, POLICIES, STAGE_REQ, UNLOCKS } from '../../../engine/firm/industries';
import { ENTRY_MODES, ENTRY_MAP, type EntryMode } from '../../../engine/firm/abroad';
import { abroadSetup } from '../../../engine/firm/sim';
import { REGIONS, REGION_NAME, WORLD_MAP, type Region } from '../../../engine/wx/world/registry';
import { assetsOf, balance, equityOf, controlOf, debtOf, ebitda, fcf, gross, issueMath, loanTerms, metrics, needStaff, netInc, opCf, opInc, ordInc, ownership, preTax, sga, sumP, ttm, YEAR } from '../../../engine/firm/model';
import { IPO_STEPS, changeSegment, cancelIpo, compareListing, goPrivate, goPrivateQuote, ipoCriteria, prepTotal, setIpoPlan, setIpoTarget, startIpo } from '../../../engine/firm/ipo';
import { acqCapacity, createHolding, dealQuote, foundSub, launchDeal, mergeSub, segValue, sellSegment, spinOff } from '../../../engine/firm/ma';
import { KIND_NAME, MARKET_NAME, RAISE_NAME, ROLE_NAME, SPEC_NAME, STYLE_NAME } from '../../../engine/firm/sim';
import { STAGE_NAME, type Firm, type FirmIndId, type MarketSeg, type Period, type PolicyId } from '../../../engine/firm/types';
import { COUNTRY_MAP } from '../../../engine/wx/countries';
import { AdviceBox } from '../../components/Advice';
import { allStockRows } from '../../../engine/lco/view';
import { flagEmoji } from '../../../engine/wx/world/registry';
import { AssistMini, AssistPanel, Q } from './Assist';
import { UnitBuild } from './UnitBuild';
import { Liquidate } from './Liquidate';
import { Bar, F, FirmMark, KV, ListChip, ManInput, Sec, StageChip, act, ask, pc, tn, yo } from './parts';

const TABS = [
  { id: 'ov', label: '概要', icon: LayoutDashboard },
  { id: 'fin', label: '財務', icon: FileSpreadsheet },
  { id: 'biz', label: '事業・投資', icon: Factory },
  { id: 'hr', label: '人事', icon: Users },
  { id: 'fund', label: '資金調達', icon: Landmark },
  { id: 'holders', label: '株主', icon: PieChart },
  { id: 'ipo', label: '上場・M&A', icon: TrendingUp },
  { id: 'policy', label: '経営方針', icon: Compass },
];
/** 旧タブ（研究開発・M&A・ニュース）はまとめたタブの中に表示する */
const TAB_ALIAS: Record<string, string> = { rd: 'biz', ma: 'ipo', news: 'ov' };

/** シンプル表示：会社の要点（売上・利益・保有資金・経営状態・注意が必要な項目）を1段で。詳しい内容は下のタブ */
function FirmSimpleStrip({ f, alerts }: { f: Firm; alerts: number }) {
  const m = metrics(f);
  const state = f.ap > 0 ? { t: '資金不足', c: 'neg' } : (f.lossMonths ?? 0) >= 6 ? { t: '赤字が続いています', c: 'warn' } : m.op < 0 ? { t: '赤字', c: 'warn' } : { t: '順調', c: 'ok' };
  const demands = f.demands.filter((d) => d.status === 'open').length;
  return (
    <section class="panel sp-firm" aria-label="経営の要点">
      <dl class="sp-firm-kv">
        <div><dt>売上（年）</dt><dd class="num">{yo(m.rev)}</dd></div>
        <div><dt>営業利益（年）</dt><dd class={cls('num', tn(m.op))}>{m.op > 0 ? '▲ ' : m.op < 0 ? '▼ ' : ''}{yo(m.op)}</dd></div>
        <div><dt>保有資金（会社の現金）</dt><dd class={cls('num', f.cash < 0 && 'down')}>{yo(f.cash)}</dd></div>
        <div><dt>経営状態</dt><dd><span class={cls('hf-st', state.c)}>{state.t}</span></dd></div>
      </dl>
      {(alerts > 0 || demands > 0 || f.ap > 0) ? (
        <a class="sp-firm-alert" href={hrefOf(`/firm/${f.id}`)}><AlertTriangle aria-hidden="true" /><span>注意が必要な項目：{[f.ap > 0 && '支払いの資金が足りません', alerts > 0 && `承認・判断 ${alerts}件`, demands > 0 && `株主の要求 ${demands}件`].filter(Boolean).join('・')}</span></a>
      ) : <p class="tiny sub">いま注意が必要な項目はありません。下のタブから事業・財務・人事・資金調達などを開けます。</p>}
    </section>
  );
}

export function FirmPage({ id, tab }: { id: string; tab: string }) {
  rev.value;
  const sim = F();
  const f = sim.firm(id);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => { const nav = ref.current, a = nav?.querySelector<HTMLElement>('a.on'); if (nav && a) nav.scrollLeft = Math.max(0, a.offsetLeft - nav.clientWidth / 2 + a.clientWidth / 2); }, [tab]);
  if (!f) return <div class="fm-app"><Empty>会社が見つかりません。<a href={hrefOf('/firm')}>会社の一覧へ</a></Empty></div>;
  const ended = f.state !== 'active';
  const alerts = f.approvals.length + f.decisions.length;
  let page;
  switch (tab) {
    case 'fin': page = <FinTab f={f} />; break;
    case 'biz': page = <><BizTab f={f} /><RdTab f={f} /></>; break;
    case 'rd': page = <><RdTab f={f} /><BizTab f={f} /></>; break;
    case 'hr': page = <HrTab f={f} />; break;
    case 'fund': page = <FundTab f={f} />; break;
    case 'holders': page = <HoldersTab f={f} />; break;
    case 'ipo': page = <><IpoTab f={f} /><AdviceBox ctx={{ kind: 'ipo', id: f.id }} title="アドバイザーの見立て（上場と非上場）" /><MaTab f={f} /></>; break;
    case 'ma': page = <><MaTab f={f} /><IpoTab f={f} /></>; break;
    case 'policy': page = <PolicyTab f={f} />; break;
    case 'news': page = <NewsTab f={f} />; break;
    default: page = <><AssistPanel f={f} /><OvTab f={f} /></>;
  }
  const par = sim.parentOf(f);
  return (
    <div class="fm-app">
      <header class="fm-head">
        <FirmMark f={f} size={46} />
        <div class="fm-head-m">
          <div class="sub small"><a href={hrefOf('/firm')}>会社経営</a>{par && <> ／ <a href={hrefOf(`/firm/${par.p.id}`)}>{par.p.name}</a></>}</div>
          <h1>{f.name}</h1>
          <div class="fm-head-tags"><StageChip f={f} /><ListChip f={f} /><span class="tag">{FIRM_IND[f.ind].name}</span><span class="tag">格付け {f.rating}</span>{f.listing.cid && <a class="tag gold" href={hrefOf(`/stock/${f.listing.cid}`)}>銘柄ページ（{game.s.companies.find((c) => c.id === f.listing.cid)?.ticker}）</a>}</div>
        </div>
        <div class="fm-head-v"><span class="l">企業価値{f.listing.status === 'listed' ? '（時価総額）' : '（推定）'}<Q id="value" /></span><b class="num">{yo(f.value)}</b></div>
      </header>
      {isSimple() && !ended && <FirmSimpleStrip f={f} alerts={alerts} />}
      <nav class="wx-tabs fm-tabs" ref={ref} aria-label="会社の経営メニュー">
        {TABS.map((t) => { const on = (TAB_ALIAS[tab] ?? (TABS.some((x) => x.id === tab) ? tab : 'ov')) === t.id; return <a href={hrefOf(`/firm/${f.id}${t.id === 'ov' ? '' : `/${t.id}`}`)} class={cls(on && 'on')} aria-current={on ? 'page' : undefined}><t.icon />{t.label}{t.id === 'ov' && alerts > 0 && <span class="fm-dot">{alerts}</span>}</a>; })}
      </nav>
      {ended && <p class="fm-warn"><AlertTriangle />この会社は{f.state === 'bankrupt' ? '倒産' : f.state === 'liquidated' ? '清算' : f.state === 'sold' ? '売却' : f.state === 'merged' ? '合併' : '他社の傘下に'}しました（{f.ended !== undefined ? dayLabel(f.ended) : ''}）。記録だけを表示しています。</p>}
      {tab !== 'ov' && TABS.some((t) => t.id === (TAB_ALIAS[tab] ?? tab)) && (TAB_ALIAS[tab] ?? tab) !== 'ov' && <AssistMini f={f} />}
      {page}
    </div>
  );
}

const dis = (f: Firm) => f.state !== 'active';

// ====================== 概要 ======================
function OvTab({ f }: { f: Firm }) {
  rev.value;
  const sim = F();
  const m = metrics(f);
  const vp = sim.votePct(f), ctl = controlOf(vp);
  const st = sim.stage(f);
  const next = STAGE_REQ[st + 1];
  const unl = UNLOCKS.filter((u) => u.stage === st + 1);
  const subs = sim.subsOf(f);
  const con = subs.some((x) => x.stake > 0.5) ? sim.consolidated(f) : null;
  const hist = f.months.slice(-24);
  return (
    <div class="fm-grid">
      <div class="kpis fm-kpis">
        <div class="kpi"><div class="label">売上高（年換算）</div><div class="value">{yo(m.rev)}</div><div class={cls('delta', tn(m.growth))}>{m.growth ? `前年比 ${pc(m.growth)}` : '　'}</div></div>
        <div class="kpi"><div class="label">営業利益<Q id="op" /></div><div class={cls('value', tn(m.op))}>{yo(m.op)}</div><div class="delta sub">利益率 {pc(m.opMargin)}</div></div>
        <div class="kpi"><div class="label">純利益<Q id="net" /></div><div class={cls('value', tn(m.net))}>{yo(m.net)}</div></div>
        <div class="kpi"><div class="label">現金</div><div class="value">{yo(f.cash)}</div>{f.ap > 0 && <div class="delta down">支払いの延滞 {yo(f.ap)}</div>}</div>
        <div class="kpi"><div class="label">有利子負債</div><div class="value">{yo(m.debt)}</div></div>
        <div class="kpi"><div class="label">従業員数</div><div class="value">{f.emp.toLocaleString()}人</div></div>
        <div class="kpi"><div class="label">市場シェア（国内）<Q id="share" /></div><div class="value">{pc(sim.share(f), 2)}</div></div>
        <div class="kpi"><div class="label">信用格付け</div><div class="value">{f.rating}</div></div>
        <div class="kpi"><div class="label">あなたの持株比率</div><div class="value">{pc(sim.playerShares(f) / Math.max(1, f.shares))}</div><div class="delta sub">議決権 {pc(vp)}</div></div>
        <div class="kpi"><div class="label">支配の安定度</div><div class="value fm-ctl">{ctl.name}</div></div>
      </div>
      {con && <Sec title="連結（グループ全体）"><KV rows={[['連結売上高', yo(con.rev)], ['連結営業利益', yo(con.op), tn(con.op)], ['連結従業員', `${con.emp.toLocaleString()}人`], ['のれん', yo(con.gw)], ['グループ内取引の消去（売上）', yo(con.intra)], ['非支配株主持分', yo(con.nci)]]} /></Sec>}
      <Approvals f={f} />
      <Sec title="経営状況">
        <div class="fm-two">
          <div>
            <div class="sub small">月次の売上と営業利益（直近{hist.length}か月）</div>
            {hist.length >= 2 ? <><Spark data={hist.map((p) => p.rev)} w={300} h={46} up /><Spark data={hist.map((p) => opInc(p))} w={300} h={46} up={opInc(hist[hist.length - 1]) >= 0} /></> : <p class="small sub">決算が2か月分たまると表示されます。</p>}
          </div>
          <KV rows={[
            ['規模の段階', STAGE_NAME[st]],
            ['次の段階', next ? `${STAGE_NAME[st + 1]}（売上${yo(next.rev)}・従業員${next.emp.toLocaleString()}人）` : '最上位'],
            ['次に解放される機能', unl.map((u) => u.name).join('・') || '—'],
            ['品質', `${Math.round(f.quality)}点`], ['知名度', `${Math.round(f.brand)}点`], ['士気', `${Math.round(f.morale)}点`], ['社会的信用', `${Math.round(f.trust)}点`],
            ['経営', f.playerCeo ? (f.delegated ? 'あなたが社長（日常の経営は幹部に委任）' : 'あなたが社長') : '雇った社長が経営'],
          ]} />
        </div>
        {next && <Bar v={Math.min(1, Math.max(m.rev / next.rev, 0))} tone="gold" label="次の段階までの売上の進み具合" />}
      </Sec>
      {(f.reports?.length ?? 0) > 0 && <Sec title="経営陣からの報告"><ul class="fm-list small">{f.reports!.slice(0, 6).map((r) => <li class={r.tone}>{dayLabel(r.d)}　{r.t}</li>)}</ul></Sec>}
      <Sec title="最近の出来事" right={<a class="small" href={hrefOf(`/firm/${f.id}/news`)}>すべて見る</a>}><NewsList f={f} n={6} /></Sec>
    </div>
  );
}

function Approvals({ f }: { f: Firm }) {
  rev.value;
  const sim = F();
  const open = f.demands.filter((d) => d.status === 'open');
  if (!f.approvals.length && !f.decisions.length && !open.length) return null;
  return (
    <Sec title={<><AlertTriangle />あなたの判断が必要な案件</>} class="fm-alert">
      <ul class="fm-list">
        {f.decisions.map((d) => (
          <li class="fm-dec">
            <b>{d.title}</b><p class="small">{d.body}</p>
            <div class="fm-opts">{d.options.map((o, i) => <button class={cls('btn sm', i === d.def && 'on')} disabled={dis(f)} onClick={() => { sim.resolve(f, d.id, i); game.afterChange(); }}><span>{o.label}</span>{o.desc && <small class="sub">{o.desc}</small>}</button>)}</div>
            <span class="small sub">期限 {dayLabel(d.expires)}（過ぎると「{d.options[d.def]?.label}」）</span>
          </li>
        ))}
        {f.approvals.map((a) => (
          <li class="fm-dec">
            <b>{a.title}</b><p class="small">{a.body}</p>
            <div class="row fm-btns"><button class="btn sm gold" disabled={dis(f)} onClick={() => act(() => sim.approve(f, a.id, true))}><Check />承認する</button><button class="btn sm ghost" onClick={() => act(() => sim.approve(f, a.id, false))}><X />見送る</button></div>
          </li>
        ))}
        {open.map((d) => <li class="fm-dem"><b>株主の要求</b>　{d.text}<span class="small sub">（期限 {dayLabel(d.due)}）</span></li>)}
      </ul>
    </Sec>
  );
}

// ====================== 財務 ======================
function PL({ p, k = 1 }: { p: Period; k?: number }) {
  const v = (x: number) => yo(x * k);
  return (
    <table class="t fm-t"><tbody>
      <tr><th>売上高</th><td class="num">{v(p.rev)}</td></tr>
      <tr><th>売上原価</th><td class="num">{v(-p.cogs)}</td></tr>
      <tr class="sum"><th>売上総利益</th><td class="num">{v(gross(p))}</td></tr>
      <tr><th>人件費（役員報酬を含む）</th><td class="num">{v(-p.labor)}</td></tr>
      <tr><th>固定費（賃料・光熱費・保守）</th><td class="num">{v(-p.fixed)}</td></tr>
      <tr><th>広告宣伝費</th><td class="num">{v(-p.ads)}</td></tr>
      <tr><th>研究開発費</th><td class="num">{v(-p.rd)}</td></tr>
      <tr><th>減価償却費</th><td class="num">{v(-p.dep)}</td></tr>
      <tr><th>その他の経費（本社・上場維持など）</th><td class="num">{v(-p.other)}</td></tr>
      <tr class="sum"><th>営業利益</th><td class={cls('num', tn(opInc(p)))}>{v(opInc(p))}</td></tr>
      <tr><th>受取利息・配当</th><td class="num">{v(p.intInc)}</td></tr>
      <tr><th>支払利息</th><td class="num">{v(-p.intExp)}</td></tr>
      <tr class="sum"><th>経常利益</th><td class={cls('num', tn(ordInc(p)))}>{v(ordInc(p))}</td></tr>
      <tr><th>特別損益</th><td class={cls('num', tn(p.extra))}>{v(p.extra)}</td></tr>
      <tr><th>税引前利益</th><td class="num">{v(preTax(p))}</td></tr>
      <tr><th>法人税等</th><td class="num">{v(-p.tax)}</td></tr>
      <tr class="sum"><th>当期純利益</th><td class={cls('num', tn(netInc(p)))}>{v(netInc(p))}</td></tr>
    </tbody></table>
  );
}
function FinTab({ f }: { f: Firm }) {
  rev.value;
  const [per, setPer] = useState<'ttm' | 'year' | 'month'>('ttm');
  const t = ttm(f);
  const y = f.years[f.years.length - 1];
  const mo = f.months[f.months.length - 1];
  const p = per === 'ttm' ? t.p : per === 'year' ? y ?? t.p : mo ?? f.today;
  const k = per === 'ttm' ? YEAR / Math.max(1, t.days) : 1;
  const b = balance(f), m = metrics(f);
  const cf = per === 'month' ? p : t.p;
  return (
    <div class="fm-grid">
      <Sec title={<>損益計算書<Q id="be" /></>} right={<div class="fm-seg">{(['ttm', 'year', 'month'] as const).map((x) => <button class={cls('btn sm', per === x && 'on')} onClick={() => setPer(x)}>{x === 'ttm' ? '直近12か月' : x === 'year' ? '前期（年）' : '前月'}</button>)}</div>}>
        {per === 'ttm' && t.days < YEAR && <p class="small sub">設立から{t.days}日のため、年換算しています。</p>}
        <PL p={p} k={k} />
      </Sec>
      <Sec title="貸借対照表（現在）">
        <div class="fm-two">
          <table class="t fm-t"><tbody>
            <tr><th>現金</th><td class="num">{yo(Math.max(0, f.cash))}</td></tr>
            <tr><th>売掛金</th><td class="num">{yo(f.ar)}</td></tr>
            <tr><th>在庫</th><td class="num">{yo(f.inv)}</td></tr>
            <tr><th>設備（有形固定資産）</th><td class="num">{yo(f.ppe)}</td></tr>
            <tr><th>無形資産・のれん</th><td class="num">{yo(f.intang)}</td></tr>
            <tr><th>子会社・関連会社の株式</th><td class="num">{yo(f.invest)}</td></tr>
            <tr class="sum"><th>資産合計</th><td class="num">{yo(b.assets)}</td></tr>
          </tbody></table>
          <table class="t fm-t"><tbody>
            <tr><th>未払金（延滞）</th><td class={cls('num', f.ap > 0 && 'down')}>{yo(f.ap)}</td></tr>
            <tr><th>借入金・社債</th><td class="num">{yo(debtOf(f))}</td></tr>
            <tr class="sum"><th>負債合計</th><td class="num">{yo(b.liab)}</td></tr>
            <tr><th>資本金・資本剰余金</th><td class="num">{yo(f.paidIn)}</td></tr>
            <tr><th>利益剰余金</th><td class={cls('num', tn(f.retained))}>{yo(f.retained)}</td></tr>
            <tr class="sum"><th>純資産</th><td class={cls('num', tn(b.equity))}>{yo(b.equity)}</td></tr>
            <tr><th>自己資本比率<Q id="eq" /></th><td class="num">{pc(b.eqRatio)}</td></tr>
          </tbody></table>
        </div>
        {b.equity < 0 && <p class="fm-warn small"><AlertTriangle />債務超過です（負債が資産を上回っています）。</p>}
      </Sec>
      <Sec title={<>{`キャッシュフロー（${per === 'month' ? '前月' : '直近12か月'}）`}<Q id="cf" /></>}>
        <KV rows={[
          ['営業キャッシュフロー', yo(opCf(cf)), tn(opCf(cf))],
          ['投資キャッシュフロー（設備投資）', yo(-cf.capex), tn(-cf.capex)],
          ['フリーキャッシュフロー', yo(fcf(cf)), tn(fcf(cf))],
          ['財務キャッシュフロー（調達−返済−還元）', yo(cf.raised + cf.borrowed - cf.repaid - cf.div - cf.buyback), tn(cf.raised + cf.borrowed - cf.repaid - cf.div - cf.buyback)],
          ['　うち株式の発行', yo(cf.raised)], ['　うち借入', yo(cf.borrowed)], ['　うち返済', yo(-cf.repaid)], ['　うち配当・自社株買い', yo(-cf.div - cf.buyback)],
        ]} />
      </Sec>
      <Sec title="財務指標">
        <KV rows={[
          ['売上総利益率', pc(m.rev > 0 ? m.gross / m.rev : 0)], ['営業利益率', pc(m.opMargin)], [<>自己資本利益率（ROE）<Q id="roe" /></>, pc(m.roe)], ['総資産利益率（ROA）', pc(m.roa)],
          ['EBITDA（営業利益＋減価償却）', yo(m.ebitda)], ['純有利子負債', yo(m.netDebt)], ['利息の支払い能力（営業利益÷支払利息）', m.cover >= 99 ? '借入なし' : `${m.cover.toFixed(1)}倍`],
          ['売上高成長率（前年比）', pc(m.growth)], ['研究開発費（年）', yo(m.rd)], ['設備投資（年）', yo(m.capex)],
        ]} />
      </Sec>
      {f.years.length > 0 && (
        <Sec title="年次の推移">
          <div class="table-wrap"><table class="t fm-t">
            <thead><tr><th>期</th><th>売上高</th><th>営業利益</th><th>純利益</th><th>配当</th><th>従業員</th></tr></thead>
            <tbody>{f.years.slice(-10).reverse().map((yy) => <tr><td>{Math.floor(yy.d / YEAR) + 1}年目</td><td class="num">{yo(yy.rev)}</td><td class={cls('num', tn(opInc(yy)))}>{yo(opInc(yy))}</td><td class={cls('num', tn(netInc(yy)))}>{yo(netInc(yy))}</td><td class="num">{yo(yy.div)}</td><td class="num">{yy.emp.toLocaleString()}</td></tr>)}</tbody>
          </table></div>
        </Sec>
      )}
      <p class="small sub fm-note">税率・費用の水準はゲーム独自の簡略化した値です（実効税率30%など）。</p>
    </div>
  );
}

// ====================== 事業 ======================
function BizTab({ f }: { f: Firm }) {
  rev.value;
  const sim = F();
  const [ind, setInd] = useState<FirmIndId>(FIRM_INDS.find((d) => d.id !== f.ind && d.id !== 'holding' && !convLinked(d.id))!.id);
  const [cty, setCty] = useState<string>('');
  const [mode, setMode] = useState<EntryMode>('sub');
  const [reg, setReg] = useState<Region | ''>('');
  const [spin, setSpin] = useState('');
  const conv = convLinked(f.ind);
  const [buildSeg, setBuildSeg] = useState<number | null>(null);
  const bs = buildSeg === null ? undefined : f.segs.find((x) => x.id === buildSeg);
  return (
    <div class="fm-grid">
      {bs && <UnitBuild f={f} s={bs} onClose={() => setBuildSeg(null)} />}
      {f.segs.map((s) => {
        const d = FIRM_IND[s.ind];
        const cost = d.id === 'holding' || convLinked(d.id) ? 0 : sim.unitCost(s);
        return (
          <Sec title={<>{d.name}{s.cty && <span class="tag">海外：{COUNTRY_MAP[s.cty as keyof typeof COUNTRY_MAP]?.name ?? WORLD_MAP[s.cty]?.name ?? s.cty}{s.mode ? `・${ENTRY_MAP[s.mode].name}` : ''}</span>}</>}>
            <KV rows={[
              [`稼働中の${d.unit}`, `${s.units}${s.building.length ? `（建設中 ${s.building.length}・完成まであと${Math.max(0, Math.min(...s.building.map((b) => b.done)) - game.day)}日）` : ''}`],
              ['売上（直近30日の年換算）', yo(s.rev30 * YEAR / 20)],
              ['事業の利益（直近30日の年換算）', yo(s.op30 * YEAR / 20), tn(s.op30)],
              ...(d.base ? [['顧客の積み上がり', pc(s.base / (d.base * 1.4))] as [string, string]] : []),
              [`${d.unit}1つの建設費`, yo(cost)],
              ['事業の売却額の目安', yo(segValue(sim, f, s.id))],
            ]} />
            <Building f={f} s={s} />
            {convLinked(d.id) ? <p class="small"><a href={hrefOf('/conv/stores')}>コンビニ店舗一覧・本部</a>で会社の資金を使って出店・閉店します。</p> : d.id === 'holding' ? <p class="small sub">持株会社は子会社からの経営指導料と配当で運営します。</p> : (
              <div class="row fm-btns">
                <button class="btn sm gold" disabled={dis(f)} onClick={() => setBuildSeg(s.id)} data-build-unit><Plus />{d.unit}を建設（{yo(cost)}）</button>
                <button class="btn sm" disabled={dis(f) || s.units <= 0} onClick={() => ask(`${d.unit}を1つ閉鎖しますか？設備は帳簿価額の35%で売却されます。`, () => act(() => sim.closeUnit(f, s)))}><Minus />1つ閉鎖</button>
                {f.segs.length > 1 && <button class="btn sm" disabled={dis(f)} onClick={() => ask(`${d.name}事業を他社に売却しますか？`, () => act(() => sellSegment(sim, f, s.id)))}>事業を売却</button>}
                {f.segs.length > 1 && <button class="btn sm danger" disabled={dis(f)} onClick={() => ask(`${d.name}事業から撤退しますか？拠点を閉鎖します。`, () => act(() => sim.exitSegment(f, s.id)))}><LogOut />撤退</button>}
              </div>
            )}
            {f.segs.length > 1 && !convLinked(d.id) && (
              <div class="row fm-inline">
                <input class="input" placeholder="新会社の名前" value={spin} onInput={(e) => setSpin((e.target as HTMLInputElement).value)} aria-label="分割後の会社名" />
                <button class="btn sm" disabled={dis(f) || !spin.trim()} onClick={() => act(() => spinOff(sim, f, s.id, spin, Math.min(f.cash * 0.2, 5e8)), '会社分割を行いました')}>会社分割（子会社へ）</button>
              </div>
            )}
          </Sec>
        );
      })}
      {!conv && (
        <Sec title="新規事業・海外進出">
          <p class="small sub">新規事業は{STAGE_NAME[3]}、海外進出は{STAGE_NAME[4]}の段階から。事業は8つまで。現在：{STAGE_NAME[sim.stage(f)]}</p>
          <div class="fm-form">
            <div class="field"><label>業種</label><select class="input" value={ind} onChange={(e) => setInd((e.target as HTMLSelectElement).value as FirmIndId)}>{FIRM_INDS.filter((d) => d.id !== 'holding' && !convLinked(d.id)).map((d) => <option value={d.id}>{d.name}</option>)}</select></div>
            <div class="field"><label>地域</label><select class="input" value={reg} onChange={(e) => { setReg((e.target as HTMLSelectElement).value as Region | ''); setCty(''); }}><option value="">国内</option>{REGIONS.map((r) => <option value={r}>{REGION_NAME[r]}</option>)}</select></div>
            {reg && <div class="field"><label>進出先の国・地域</label><select class="input" value={cty} onChange={(e) => setCty((e.target as HTMLSelectElement).value)}><option value="">選んでください</option>{game.wx.viewsCached().filter((v) => v.def.region === reg && v.iso !== 'JP').sort((a, b) => b.gdpUsd - a.gdpUsd).map((v) => <option value={v.detail ?? v.iso}>{v.def.name}</option>)}</select></div>}
            {reg && <div class="field"><label>進出方法</label><select class="input" value={mode} onChange={(e) => setMode((e.target as HTMLSelectElement).value as EntryMode)}>{ENTRY_MODES.map((m) => <option value={m.id} disabled={m.soon}>{m.name}{m.soon ? '（準備中）' : ''}</option>)}</select></div>}
          </div>
          {reg && <p class="tiny sub">{ENTRY_MODES.find((m) => m.id === mode)?.desc}</p>}
          {reg && cty && <AbroadPreview cty={cty} mode={mode} ind={ind} />}
          <button class="btn gold" disabled={dis(f) || (!!reg && !cty)} onClick={() => act(() => sim.newSegment(f, ind, reg ? cty : undefined, reg ? mode : undefined), '事業を始めました')}><Plus />参入する</button>
        </Sec>
      )}
    </div>
  );
}

/** 建設中の拠点：完成までの残り日数と進み具合 */
function Building({ f, s }: { f: Firm; s: Firm['segs'][number] }) {
  rev.value;
  if (!s.building.length) return null;
  const d = FIRM_IND[s.ind];
  const total = Math.max(1, F().buildDays(d));
  const day = game.day;
  return (
    <div class="fm-build">
      <div class="sub small">建設中の{d.unit}{s.cty ? `（${COUNTRY_MAP[s.cty as keyof typeof COUNTRY_MAP]?.name ?? WORLD_MAP[s.cty]?.name ?? s.cty}）` : ''}</div>
      {[...s.building].sort((a, b) => a.done - b.done).map((b, i) => {
        const left = Math.max(0, b.done - day);
        return (
          <div class="fm-build-row">
            <span class="small">{d.unit} {i + 1}</span>
            <Bar v={1 - left / total} tone="gold" label={`${d.unit}${i + 1}の建設の進み具合`} />
            <span class="num small">{left > 0 ? `残り${left}日` : 'まもなく完成'}</span>
            <span class="sub small">{dayLabel(b.done)}完成予定・{yo(b.cost)}</span>
          </div>
        );
      })}
      <p class="small sub">完成すると稼働を始め、売上が満額になるまでさらに約{d.ramp}日かかります。</p>
    </div>
  );
}
// ====================== 人事 ======================
function HrTab({ f }: { f: Firm }) {
  rev.value;
  const sim = F();
  const need = Math.round(needStaff(f));
  const [target, setTarget] = useState(f.empTarget);
  const [pay, setPay] = useState(f.execPay);
  const conv = convLinked(f.ind) && f.segs.length === 1;
  return (
    <div class="fm-grid">
      <Sec title="従業員">
        <KV rows={[['従業員数', `${f.emp.toLocaleString()}人`], ['事業に必要な人数（目安）', `${need.toLocaleString()}人`], ['採用目標', `${f.empTarget.toLocaleString()}人`], ['士気', `${Math.round(f.morale)}点`]]} />
        {conv ? <p class="small"><a href={hrefOf('/conv/staff')}>コンビニの従業員管理</a>で店舗ごとに採用します。</p> : (<>
          <div class="row fm-inline">
            <input class="input num" type="number" min={0} value={target} onInput={(e) => setTarget(Math.max(0, Number((e.target as HTMLInputElement).value) || 0))} aria-label="採用目標" />
            <button class="btn sm" disabled={dis(f)} onClick={() => act(() => sim.setEmpTarget(f, target), '採用目標を変えました')}>採用目標を設定</button>
            <button class="btn sm ghost" disabled={dis(f)} onClick={() => { setTarget(need); act(() => sim.setEmpTarget(f, need)); }}>必要人数に合わせる</button>
          </div>
          <p class="small sub">人手が足りないと売上が伸びず、多すぎると人件費がかさみます。人手不足（失業率が低い）のときは採用に時間がかかります。</p>
          <div class="row fm-btns"><button class="btn sm danger" disabled={dis(f) || f.emp < 5} onClick={() => ask('従業員の10%を削減しますか？退職金がかかり、士気と信用が下がります。', () => act(() => sim.layoff(f, 0.1)))}>人員削減（10%）</button></div>
        </>)}
      </Sec>
      <Sec title={<><Crown />役員報酬（あなた）</>}>
        <KV rows={[['あなたの役職', f.playerCeo ? '代表取締役社長' : f.ousted ? `社長を解任（${dayLabel(f.ousted)}）` : '株主（経営には関わらない）'], ['役員報酬（月・額面）', yo(f.execPay)], ['手取りの目安（月）', yo(f.execPay * 0.8)]]} />
        {f.playerCeo ? (
          <div class="row fm-inline">
            <ManInput label="役員報酬（月）" value={pay} onInput={setPay} />
            <button class="btn sm" disabled={dis(f)} onClick={() => act(() => sim.setExecPay(f, pay), '役員報酬を変えました')}>設定</button>
          </div>
        ) : <button class="btn sm gold" disabled={dis(f)} onClick={() => act(() => sim.reinstate(f), '社長に復帰しました')}>臨時株主総会で社長に復帰（議決権の過半数が必要）</button>}
        <p class="small sub">役員報酬は会社の人件費になり、税・社会保険料（約20%・ゲーム独自の概算）を引いた額が毎月あなたの現金に入ります。高すぎる報酬は株主の不満を招きます。</p>
      </Sec>
      <Sec title="経営幹部">
        {f.mgrs.length ? (
          <ul class="fm-list">{f.mgrs.map((m) => (
            <li class="fm-mgr"><div><b>{ROLE_NAME[m.role]}　{m.name}</b><div class="small sub">能力 {m.ability}・得意 {SPEC_NAME[m.spec]}・年俸 {yo(m.pay)}・忠誠度 {Math.round(m.loyalty)}・リスク選好 {Math.round(m.risk * 100)}</div></div>
              <button class="btn sm ghost" disabled={dis(f)} onClick={() => ask(`${m.name}氏を退任させますか？（退職金 年俸の25%）`, () => act(() => sim.fireMgr(f, m.id)))}>退任</button></li>
          ))}</ul>
        ) : <p class="small sub">経営幹部はいません。</p>}
        <div class="row fm-inline"><Toggle checked={f.delegated} onChange={(v) => act(() => sim.setDelegated(f, v))} label="日常の経営を幹部に任せる" /><span class="small">日常の経営を幹部に任せる（大きな投資・増資・上場・M&Aはあなたの承認が必要）</span></div>
      </Sec>
      <Sec title="採用できる経営人材">
        <ul class="fm-list">{sim.st.pool.map((m) => (
          <li class="fm-mgr"><div><b>{ROLE_NAME[m.role]}候補　{m.name}</b><div class="small sub">能力 {m.ability}・得意 {SPEC_NAME[m.spec]}・年俸 {yo(m.pay)}・忠誠度 {m.loyalty}・リスク選好 {Math.round(m.risk * 100)}</div></div>
            <button class="btn sm gold" disabled={dis(f)} onClick={() => act(() => sim.hireMgr(f, m.id), `${m.name}氏を採用しました`)}>採用</button></li>
        ))}</ul>
        <p class="small sub">候補は40日ごとに入れ替わります。CFOは上場準備の内部管理体制、CTOは研究開発、CMOは広告の効果を高めます。</p>
      </Sec>
    </div>
  );
}

// ====================== 投資・研究開発 ======================
function RdTab({ f }: { f: Firm }) {
  rev.value;
  const sim = F();
  const m = metrics(f);
  const d = FIRM_IND[f.ind];
  const [rd, setRd] = useState(f.rdBudget);
  const [ad, setAd] = useState(f.adBudget);
  const base = Math.max(m.rev, 3e7);
  return (
    <div class="fm-grid">
      <Sec title="研究開発・広告宣伝（年間予算）">
        <KV rows={[['品質', `${Math.round(f.quality)}点`], ['知名度', `${Math.round(f.brand)}点`], ['特許', `${f.patents}件`], ['研究開発の蓄積', yo(f.rdStock)], ['業界の標準（研究開発・広告）', `${pc(d.rd)}・${pc(d.ad)}（売上比）`]]} />
        <div class="fm-form">
          <ManInput label="研究開発費（年）" value={rd} onInput={setRd} step={100} />
          <ManInput label="広告宣伝費（年）" value={ad} onInput={setAd} step={100} />
        </div>
        <div class="row fm-btns">
          <button class="btn sm gold" disabled={dis(f)} onClick={() => act(() => sim.setBudgets(f, rd, ad), '予算を設定しました')}>予算を設定</button>
          <button class="btn sm ghost" onClick={() => { setRd(Math.round(base * d.rd)); setAd(Math.round(base * d.ad)); }}>業界の標準にする</button>
        </div>
        <p class="small sub">研究開発費は品質と特許（売上・利益率）に、広告は知名度（客数）に時間をかけて効きます。どちらも成果が出るかどうかには運があり、出なくても費用は戻りません。</p>
      </Sec>
      <Sec title="設備投資の状況">
        <KV rows={[['設備の帳簿価額', yo(f.ppe)], ['設備投資（直近12か月）', yo(m.capex)], ['減価償却費（直近12か月）', yo(ttm(f).p.dep * YEAR / Math.max(1, ttm(f).days))], ['建設中の拠点', `${f.segs.reduce((a, s) => a + s.building.length, 0)}`]]} />
        {f.segs.map((s) => <Building f={f} s={s} />)}
        <a class="btn sm" href={hrefOf(`/firm/${f.id}/biz`)}>事業の画面で拠点を建設する<ArrowRight /></a>
      </Sec>
    </div>
  );
}

// ====================== 資金調達 ======================
function FundTab({ f }: { f: Firm }) {
  rev.value;
  const sim = F();
  const ctx = sim.ctx();
  const [amt, setAmt] = useState(1e8);
  const [guar, setGuar] = useState(false);
  const [rk, setRk] = useState<'angel' | 'vc' | 'third' | 'player' | 'public'>(f.listing.status === 'listed' ? 'public' : 'third');
  const [div, setDiv] = useState(0);
  const [liq, setLiq] = useState(false);
  const t = loanTerms(f, ctx, sim.homeStress(), guar);
  const bt = sim.bondTerms(f);
  const ro = sim.raiseOffer(f, rk);
  const im = issueMath(ro.pre, f.shares, amt);
  const ps = sim.playerShares(f);
  const pAfter = rk === 'player' ? (ps + im.newShares) / im.after : ps / im.after;
  const distress = f.ap > 0 || f.stress > 0 || f.rating === 'CCC' || equityOf(f) < 0;
  return (
    <div class="fm-grid">
      <Sec title="借入金・社債">
        {f.loans.length ? (
          <div class="table-wrap"><table class="t fm-t">
            <thead><tr><th>種類</th><th>残高</th><th>金利</th><th>返済</th><th /></tr></thead>
            <tbody>{f.loans.map((l) => <tr><td>{l.ext ? 'コンビニの開業ローン' : l.kind === 'bond' ? '社債' : l.kind === 'lbo' ? '買収ローン' : l.kind === 'restructured' ? '再編後の借入' : '銀行借入'}{l.guarantee && <span class="tag neg">個人保証</span>}</td><td class="num">{yo(l.bal)}</td><td class="num">{l.ext ? '—' : `${l.rate.toFixed(2)}%`}</td><td class="small">{l.due !== undefined ? `${dayLabel(l.due)}に一括` : l.pay > 0 ? `月${yo(l.pay)}` : '—'}</td>
              <td>{!l.ext && <button class="btn sm ghost" disabled={dis(f) || f.cash < 1} onClick={() => act(() => sim.repay(f, l.id, Math.min(l.bal, f.cash - sim.minCash(f))), '繰上返済しました')}>繰上返済</button>}</td></tr>)}</tbody>
          </table></div>
        ) : <p class="small sub">借入はありません。</p>}
      </Sec>
      <Sec title="銀行からの借入">
        <KV rows={[['借りられる上限（目安）', yo(t.cap)], ['金利（変動・年）', `${t.rate.toFixed(2)}%（政策金利 ${ctx.rate.toFixed(2)}%＋格付け ${f.rating} の上乗せ）`], ['返済期間', `${t.months}か月`]]} />
        <div class="fm-form"><ManInput label="借入額" value={amt} onInput={setAmt} step={100} /></div>
        <div class="row fm-inline"><Toggle checked={guar} onChange={setGuar} label="代表者の個人保証" /><span class="small">代表者の個人保証をつける（上限が増え金利が下がるが、倒産時にあなたが返済する）</span></div>
        <button class="btn sm gold" disabled={dis(f)} onClick={() => act(() => sim.borrow(f, amt, guar), '借り入れました')}>借り入れる</button>
      </Sec>
      <Sec title="社債の発行">
        <KV rows={[['条件', bt.ok ? `発行できます（年${bt.rate.toFixed(2)}%・上限 約${yo(bt.cap)}）` : bt.why]]} />
        <button class="btn sm" disabled={dis(f) || !bt.ok} onClick={() => act(() => sim.issueBond(f, Math.max(10e8, Math.min(bt.cap, amt)), 5), '社債を発行しました')}>{yo(Math.max(10e8, Math.min(bt.cap, amt)))}の5年債を発行</button>
      </Sec>
      <Sec title={<>株式による資金調達（増資）<Q id="raise" /></>}>
        <div class="fm-chips">{(['angel', 'vc', 'third', 'player', 'public'] as const).map((k) => <button class={cls('chip', rk === k && 'on')} aria-pressed={rk === k} onClick={() => setRk(k)}>{RAISE_NAME[k]}</button>)}</div>
        {!ro.ok ? <p class="small fm-warn">{ro.why}</p> : (<>
          <div class="fm-form"><ManInput label="調達額" value={amt} onInput={setAmt} step={100} /></div>
          <KV rows={[
            ['評価額（増資前）', yo(ro.pre)], ['1株の発行価格', `${Math.round(im.price).toLocaleString()}円`], ['新株', `${im.newShares.toLocaleString()}株`],
            ['希薄化（既存株主の持分の減少）', pc(im.dilution)], ['あなたの持株比率', `${pc(ps / f.shares)} → ${pc(pAfter)}`], ['調達できる上限', Number.isFinite(ro.max) ? yo(ro.max) : '—'],
          ]} />
          {rk === 'vc' && <p class="small sub">ベンチャーキャピタルは取締役を1人送り、5年ほどで上場か会社の売却を求めてきます。</p>}
          {rk === 'player' && <p class="small sub">あなたの現金から出資します（取引履歴に記録）。</p>}
          <button class="btn sm gold" disabled={dis(f)} onClick={() => act(() => sim.raise(f, rk, amt), '増資を行いました')}>この条件で増資する</button>
        </>)}
      </Sec>
      <Sec title="株主への還元">
        <KV rows={[['利益剰余金', yo(f.retained)], ['配当・自社株買いに使える額', yo(sim.distributable(f))]]} />
        <div class="fm-form"><ManInput label="金額（総額）" value={div} onInput={setDiv} step={100} /></div>
        <div class="row fm-btns">
          <button class="btn sm gold" disabled={dis(f) || div <= 0} onClick={() => act(() => sim.payDividend(f, div), '配当を支払いました')}>配当を支払う</button>
          <button class="btn sm" disabled={dis(f) || div <= 0} onClick={() => act(() => sim.buyback(f, div), '自社株買いを行いました')}>自社株買い</button>
        </div>
        <p class="small sub">配当は会社の現金から全株主に持株数に応じて支払われ、あなたの分（税引前）があなたの現金に入ります（源泉徴収あり）。</p>
      </Sec>
      {distress && (
        <Sec title={<><AlertTriangle />経営悪化への対応</>} class="fm-alert">
          <p class="small">支払いの延滞が続くと倒産します（倒産すると株式は無価値になり、個人保証の借入はあなたが返済します）。</p>
          <div class="row fm-btns">
            <button class="btn sm" disabled={dis(f)} onClick={() => ask('借入の40%を株式に振り替えます（あなたの持株比率は大きく下がります）', () => act(() => sim.restructureDebt(f)))}>債務再編（債務の株式化）</button>
            <button class="btn sm" disabled={dis(f)} onClick={() => ask('スポンサー企業に新株の大半を引き受けてもらいます（支配権を失うことがあります）', () => act(() => sim.sponsorRescue(f)))}>スポンサーによる再建</button>
            <button class="btn sm danger" disabled={dis(f)} onClick={() => setLiq(true)} data-liquidate>会社を清算する（見積もりを見る）</button>
          </div>
          <p class="small sub">ほかに：事業の売却・撤退（事業の画面）、人員削減（人事の画面）、追加の借入・増資（この画面）。</p>
        </Sec>
      )}
      {!distress && !dis(f) && (
        <Sec title="会社をたたむ（解散・清算）">
          <p class="small">会社を解散して資産を売却し、未払金と借入を返した残りを株主に分配します。押すと、受け取れる額の見積もりを確かめてから決められます。</p>
          <div class="row fm-btns"><button class="btn sm danger" onClick={() => setLiq(true)} data-liquidate>会社を清算する（見積もりを見る）</button></div>
        </Sec>
      )}
      {liq && <Liquidate f={f} onClose={() => setLiq(false)} />}
    </div>
  );
}

// ====================== 株主 ======================
function HoldersTab({ f }: { f: Firm }) {
  rev.value;
  const sim = F();
  const own = ownership(f, sim.playerShares(f));
  const vp = sim.votePct(f), ctl = controlOf(vp);
  const [n, setN] = useState(0);
  const [buyer, setBuyer] = useState<'fund' | 'corp' | 'employee'>('fund');
  const per = f.value / Math.max(1, f.shares);
  return (
    <div class="fm-grid">
      <Sec title="株主構成">
        <div class="table-wrap"><table class="t fm-t">
          <thead><tr><th>株主</th><th>種類</th><th>持株比率</th><th>方針</th><th>満足度</th></tr></thead>
          <tbody>
            {own.list.filter((x) => x.shares > 0).sort((a, b) => b.shares - a.shares).map(({ h, shares }) => <tr><td>{h.name}{h.board && <span class="tag">取締役</span>}</td><td class="small">{KIND_NAME[h.kind]}</td><td class="num">{pc(shares / f.shares)}</td><td class="small">{STYLE_NAME[h.style]}</td><td>{h.kind === 'player' || h.kind === 'parent' ? '—' : <Bar v={h.mood / 100} tone={h.mood < 40 ? 'neg' : h.mood > 65 ? 'pos' : 'gold'} label="満足度" />}</td></tr>)}
            {own.pub > 0 && <tr><td>一般の株主（市場で取引される株）</td><td class="small">個人・機関投資家</td><td class="num">{pc(own.pub / f.shares)}</td><td class="small">—</td><td>—</td></tr>}
          </tbody>
        </table></div>
        <KV rows={[['発行済株式数', `${f.shares.toLocaleString()}株`], ['1株あたりの価値', `${Math.round(per).toLocaleString()}円`], ['あなたの議決権', pc(vp)], ['支配の安定度', ctl.name]]} />
        <p class="small sub">{ctl.desc}</p>
      </Sec>
      <Sec title="株主総会・決議">
        <KV rows={[['次の定時株主総会', dayLabel(f.agm)]]} />
        {f.votes.length ? <ul class="fm-list small">{f.votes.slice(0, 10).map((v) => <li class={v.pass ? 'pos' : 'neg'}>{dayLabel(v.d)}　{v.t}：{v.pass ? '可決' : '否決'}（賛成 {pc(v.for, 0)}）</li>)}</ul> : <p class="small sub">まだ決議はありません。</p>}
        <p class="small sub">普通決議（配当・取締役の選任）は出席した議決権の過半数、特別決議（合併・解散・大型買収）は3分の2以上で可決します。業績が悪く株主の要求を無視していると、社長の再任が否決されることがあります。</p>
      </Sec>
      {f.listing.status === 'listed' ? (
        <Sec title="あなたの株式の売却"><p class="small">上場している会社の株は、<a href={hrefOf(`/stock/${f.listing.cid}`)}>銘柄のページ</a>から株式市場で売却します（決算発表前や重要事実の公表前は売買できません）。</p></Sec>
      ) : (
        <Sec title="あなたの株式の売却（非上場）">
          <div class="fm-chips">{(['fund', 'corp', 'employee'] as const).map((b) => <button class={cls('chip', buyer === b && 'on')} onClick={() => setBuyer(b)}>{b === 'fund' ? '投資ファンドへ（評価額の70%）' : b === 'corp' ? '事業会社へ（80%）' : '従業員持株会へ（85%・10%まで）'}</button>)}</div>
          <div class="row fm-inline"><input class="input num" type="number" min={0} max={sim.playerShares(f)} value={n} onInput={(e) => setN(Math.max(0, Math.floor(Number((e.target as HTMLInputElement).value) || 0)))} aria-label="売却する株数" /><span class="small">株（保有 {sim.playerShares(f).toLocaleString()}株・受取の目安 {yo(n * per * (buyer === 'fund' ? 0.7 : buyer === 'corp' ? 0.8 : 0.85))}）</span></div>
          <button class="btn sm" disabled={dis(f) || n <= 0} onClick={() => act(() => sim.sellPrivate(f, n, buyer), '株式を売却しました')}>売却する</button>
          <p class="small sub">非上場の株は買い手が限られるため評価額より安くなり、見つからないこともあります。売却益には税金がかかります（約20%）。</p>
        </Sec>
      )}
    </div>
  );
}

// ====================== 株式上場 ======================
function Crit({ f, seg }: { f: Firm; seg: MarketSeg }) {
  const c = ipoCriteria(F(), f, seg);
  const okN = c.items.filter((x) => x.ok).length;
  return (
    <div class="fm-crit">
      <div class="fm-crit-h"><b>{MARKET_NAME[seg]}</b><span class={cls('tag', c.pass ? 'pos' : '')}>{okN}/{c.items.length} 達成</span></div>
      <Bar v={okN / c.items.length} tone={c.pass ? 'pos' : 'gold'} label={`${MARKET_NAME[seg]}の基準の達成度`} />
      <ul class="fm-checks">{c.items.map((x) => <li class={x.ok ? 'ok' : 'ng'}>{x.ok ? <Check /> : <X />}<span>{x.label}<small class="sub">　{x.value} ／ 基準：{x.need}{!x.real && '（ゲーム独自）'}</small></span></li>)}</ul>
    </div>
  );
}
function IpoTab({ f }: { f: Firm }) {
  rev.value;
  const sim = F();
  const [seg, setSeg] = useState<MarketSeg>('growth');
  const [prim, setPrim] = useState(15);
  const [sec, setSec] = useState(0);
  const [prem, setPrem] = useState(30);
  if (f.listing.status === 'listed') {
    const c = game.s.companies.find((x) => x.id === f.listing.cid);
    const q = goPrivateQuote(sim, f, prem / 100);
    return (
      <div class="fm-grid">
        <Sec title={<>上場の状況<Q id="ipo" /></>}>
          <KV rows={[['市場', MARKET_NAME[f.listing.seg ?? 'growth']], ['証券コード', c?.ticker ?? '—'], ['株価', c ? `${Math.round(c.price).toLocaleString()}円` : '—'], ['時価総額', yo(f.value)], ['上場日', f.listing.day !== undefined ? dayLabel(f.listing.day) : '—'], ['上場維持基準', f.listing.warn !== undefined ? `未達（${dayLabel(f.listing.warn)}から。1年以内に改善が必要）` : '満たしています', f.listing.warn !== undefined ? 'down' : ''], ['自社株の売買', sim.mnpiBlocked(f) ? '制限中（重要事実の公表前）' : '可能']]} />
          {c && <a class="btn sm" href={hrefOf(`/stock/${c.id}`)}>銘柄のページを見る<ArrowRight /></a>}
        </Sec>
        <Sec title="市場区分の変更">
          <div class="row fm-btns">{(['standard', 'prime'] as const).filter((s) => s !== f.listing.seg).map((s) => <button class="btn sm" disabled={dis(f)} onClick={() => act(() => changeSegment(sim, f, s), `${MARKET_NAME[s]}に移りました`)}>{MARKET_NAME[s]}へ申請</button>)}</div>
        </Sec>
        <Sec title="非上場化（MBO・自主的な上場廃止）">
          <div class="field"><label>買付価格のプレミアム：{prem}%</label><input type="range" min={10} max={100} step={5} value={prem} onInput={(e) => setPrem(Number((e.target as HTMLInputElement).value))} aria-label="プレミアム" /></div>
          {q && <KV rows={[['買付価格', `${q.price.toLocaleString()}円`], ['買い付ける株数', `${q.target.toLocaleString()}株`], ['必要な資金', yo(q.cost)], ['成立の見込み（3分の2の応募）', pc(q.odds, 0)]]} />}
          <div class="row fm-btns">
            <button class="btn sm" disabled={dis(f)} onClick={() => ask('あなたの現金で一般の株主から株を買い取り、上場を廃止しますか？', () => act(() => goPrivate(sim, f, 'mbo', prem / 100), '非上場化しました'))}>MBO（あなたの現金で買付け）</button>
            <button class="btn sm" disabled={dis(f)} onClick={() => ask('会社の現金で自己株式を買い付け、上場を廃止しますか？', () => act(() => goPrivate(sim, f, 'self', prem / 100), '非上場化しました'))}>会社の資金で買付け</button>
          </div>
        </Sec>
      </div>
    );
  }
  if (f.ipo) {
    const p = f.ipo;
    return (
      <div class="fm-grid">
        <Sec title={`上場準備（${MARKET_NAME[p.target]}）`}>
          <ol class="fm-steps">{IPO_STEPS.map((s, i) => <li class={cls(i < p.step && 'done', i === p.step && 'cur')}><span class="n">{i + 1}</span><span><b>{s.name}</b><small class="sub">{s.desc}{i === p.step ? `　完了予定 ${dayLabel(p.stepEnd)}` : ''}</small></span></li>)}</ol>
          <Bar v={p.step / (IPO_STEPS.length - 1)} tone="gold" label="上場準備の進み具合" />
          <KV rows={[['主幹事証券会社', p.broker ?? '未定'], ['ここまでの費用', yo(p.spent)], ['審査の不合格', `${p.fails}回`], ['公募価格', p.price ? `${p.price.toLocaleString()}円` : '未定'], ['投資家の需要', p.demand ? `${p.demand.toFixed(1)}倍` : '—'], ['IPO市場の状況', `${Math.round(sim.st.ipoMood * 100)}点`]]} />
          {p.note && <p class="small fm-warn">{p.note}</p>}
        </Sec>
        <Sec title="公募と売出し">
          <p class="small">公募（新しく発行する株）の代金は<b>会社</b>の資金に、売出し（あなたが持つ株の売却）の代金は<b>あなた</b>に入ります（引受手数料7%を除く。ゲーム独自の値）。</p>
          <div class="field"><label>公募：発行済株式の{prim}%</label><input type="range" min={0} max={50} step={1} value={prim} onInput={(e) => setPrim(Number((e.target as HTMLInputElement).value))} /></div>
          <div class="row fm-inline"><input class="input num" type="number" min={0} max={sim.playerShares(f)} value={sec} onInput={(e) => setSec(Math.max(0, Math.floor(Number((e.target as HTMLInputElement).value) || 0)))} aria-label="売出し株数" /><span class="small">株を売り出す（保有 {sim.playerShares(f).toLocaleString()}株）</span></div>
          <div class="row fm-btns">
            <button class="btn sm" disabled={dis(f) || p.step >= 8} onClick={() => act(() => setIpoPlan(sim, f, prim / 100, sec), '公募・売出しの計画を設定しました')}>計画を設定</button>
            {p.step < 6 && (['growth', 'standard', 'prime'] as const).filter((s) => s !== p.target).map((s) => <button class="btn sm ghost" onClick={() => act(() => setIpoTarget(sim, f, s))}>{MARKET_NAME[s]}に変更</button>)}
            <button class="btn sm danger" onClick={() => ask('上場準備を取りやめますか？これまでの費用は戻りません。', () => act(() => cancelIpo(sim, f)))}>準備を取りやめる</button>
          </div>
          <p class="small sub">流通株式比率の基準を満たすため、公募と売出しが少ないと申請の段階で止まります（未設定なら自動で決めます）。</p>
        </Sec>
        <Sec title="審査基準の達成状況"><Crit f={f} seg={p.target} /></Sec>
      </div>
    );
  }
  const cmp = compareListing(sim, f, seg);
  return (
    <div class="fm-grid">
      <Sec title={<>上場審査の基準（目安）<Q id="ipo" /></>}>
        <p class="small sub">基準は東京証券取引所の形式要件を参考にした値です（「ゲーム独自」と書いた項目はゲームの簡略化）。赤字でも成長性が高ければグロース市場に上場できます。</p>
        <div class="fm-crits">{(['growth', 'standard', 'prime'] as const).map((s) => <Crit f={f} seg={s} />)}</div>
      </Sec>
      <Sec title={<><Scale />上場する場合と非上場のままの場合</>} right={<div class="fm-seg">{(['growth', 'standard', 'prime'] as const).map((s) => <button class={cls('btn sm', seg === s && 'on')} onClick={() => setSeg(s)}>{MARKET_NAME[s].replace('市場', '')}</button>)}</div>}>
        <div class="table-wrap"><table class="t fm-t fm-cmp">
          <thead><tr><th /><th>上場（{MARKET_NAME[seg]}）</th><th>非上場のまま</th></tr></thead>
          <tbody>
            <tr><th>会社が調達できる資金</th><td class="num">{yo(cmp.listed.raise)}（公募）</td><td class="num">{yo(cmp.priv.raise)}（銀行融資の目安）</td></tr>
            <tr><th>あなたが受け取る現金</th><td class="num">{yo(cmp.listed.cashOut)}（売出し・税引前）</td><td class="num">—</td></tr>
            <tr><th>企業価値</th><td class="num">{yo(cmp.listed.valuation)}</td><td class="num">{yo(cmp.priv.valuation)}</td></tr>
            <tr><th>あなたの持株比率</th><td class="num">{pc(cmp.listed.pct)}</td><td class="num">{pc(cmp.priv.pct)}</td></tr>
            <tr><th>準備費用・上場料</th><td class="num">{yo(cmp.listed.prep)}</td><td class="num">0円</td></tr>
            <tr><th>毎年の上場維持費</th><td class="num">{yo(cmp.listed.upkeep)}〜</td><td class="num">0円</td></tr>
            <tr><th>経営の自由度</th><td><Bar v={cmp.listed.freedom / 100} label="上場時の経営の自由度" /></td><td><Bar v={cmp.priv.freedom / 100} label="非上場の経営の自由度" /></td></tr>
            <tr><th>株式の売りやすさ</th><td class="small">{cmp.listed.liquidity}</td><td class="small">{cmp.priv.liquidity}</td></tr>
            <tr><th>主な利点</th><td class="small">{cmp.listed.perks}</td><td class="small">{cmp.priv.perks}</td></tr>
            <tr><th>主な負担・リスク</th><td class="small">{cmp.listed.risks}</td><td class="small">{cmp.priv.risks}</td></tr>
          </tbody>
        </table></div>
        <p class="small sub">上場が常に得とは限りません。安定した利益が出ていて大きな資金が要らないなら、非上場のまま大きく育てることもできます。</p>
        <div class="row fm-btns">
          <button class="btn gold" disabled={dis(f)} onClick={() => ask(`${MARKET_NAME[seg]}への上場準備を始めますか？（費用の目安 ${yo(prepTotal(f))}・約1年半）`, () => act(() => startIpo(sim, f, seg)))}><TrendingUp />{MARKET_NAME[seg]}への上場準備を始める</button>
        </div>
      </Sec>
    </div>
  );
}

// ====================== M&A ======================
function MaTab({ f }: { f: Firm }) {
  rev.value;
  const sim = F();
  const t = sim.targets(f);
  const [sel, setSel] = useState<{ cid?: string; target?: number } | null>(null);
  const [pct, setPct] = useState(100);
  const [prem, setPrem] = useState(30);
  const [debtP, setDebtP] = useState(0);
  const [stockP, setStockP] = useState(0);
  const [subName, setSubName] = useState('');
  const [subInd, setSubInd] = useState<FirmIndId>('logistics');
  const [subCap, setSubCap] = useState(1e8);
  const [hdName, setHdName] = useState('');
  const subs = sim.subsOf(f);
  const plan = sel ? { ...sel, pct: pct / 100, premium: prem / 100, hostile: false, debtPct: debtP / 100, stockPct: stockP / 100 } : null;
  const q = plan ? dealQuote(sim, f, plan) : null;
  const deals = sim.st.deals.filter((d) => d.buyer === f.id).slice(0, 6);
  const tops = sim.active().filter((x) => !sim.parentOf(x) && sim.playerShares(x) > 0 && x.ind !== 'holding');
  return (
    <div class="fm-grid">
      <Sec title="買収に使える資金">
        <KV rows={[['会社の現金', yo(t.cap.cash)], ['買収ローンの枠（利益の4倍まで）', yo(t.cap.debt)], ['株式交換（上場会社のみ）', yo(t.cap.stock)], ['合計', yo(t.cap.total)]]} />
        {!sim.unlocked(f, 'ma') && <p class="small fm-warn">企業買収は{STAGE_NAME[3]}の段階から行えます。</p>}
      </Sec>
      {deals.length > 0 && <Sec title="買収の進行状況"><ul class="fm-list small">{deals.map((d) => <li class={d.status === 'done' ? 'pos' : d.status === 'failed' ? 'neg' : ''}>{d.cid ? game.s.companies.find((c) => c.id === d.cid)?.name ?? '（上場廃止済み）' : sim.st.targets.find((x) => x.id === d.target)?.name ?? '非上場企業'}：{d.status === 'open' ? `手続き中（${dayLabel(d.end)}に結果）` : d.status === 'done' ? '成立' : '不成立'}</li>)}</ul></Sec>}
      <Sec title="買収の候補（上場企業）">
        <div class="fm-tlist">{t.listed.slice(0, 15).map((c) => <button class={cls('fm-target', sel?.cid === c.id && 'on')} onClick={() => setSel({ cid: c.id })}><b>{c.name}</b><span class="small sub">{c.ticker}・時価総額 {yo(c.price * c.shares)}・売上 {yo(c.revenue)}・利益率 {pc(c.margin)}</span></button>)}</div>
      </Sec>
      <RivalsSec f={f} capTotal={t.cap.total} onPick={(cid) => setSel({ cid })} />
      <Sec title="買収の候補（非上場の売り案件）">
        <div class="fm-tlist">{t.priv.map((x) => <button class={cls('fm-target', sel?.target === x.id && 'on')} onClick={() => setSel({ target: x.id })}><b>{x.name}</b><span class="small sub">{FIRM_IND[x.ind].name}・売上 {yo(x.rev)}・利益率 {pc(x.margin)}・希望価格 {yo(x.ask)}・{dayLabel(x.until)}まで</span></button>)}</div>
      </Sec>
      {plan && q && (
        <Sec title={`買収の条件：${q.name}`}>
          {sel?.cid && <div class="field"><label>取得する比率：{pct}%（50%超で子会社、100%で完全子会社・上場廃止）</label><input type="range" min={51} max={100} value={pct} onInput={(e) => setPct(Number((e.target as HTMLInputElement).value))} /></div>}
          <div class="field"><label>プレミアム：{prem}%</label><input type="range" min={0} max={80} step={5} value={prem} onInput={(e) => setPrem(Number((e.target as HTMLInputElement).value))} /></div>
          <div class="field"><label>借入で払う割合：{debtP}%</label><input type="range" min={0} max={80} step={10} value={debtP} onInput={(e) => setDebtP(Number((e.target as HTMLInputElement).value))} /></div>
          {f.listing.status === 'listed' && <div class="field"><label>株式交換で払う割合：{stockP}%</label><input type="range" min={0} max={60} step={10} value={stockP} onInput={(e) => setStockP(Number((e.target as HTMLInputElement).value))} /></div>}
          <KV rows={[['買収額', yo(q.total)], ['現金', yo(q.cash)], ['買収ローン', yo(q.debt)], ['株式交換', yo(q.stock)], ['成立の見込み', pc(q.odds, 0)], ['資金', q.okFunds ? '足ります' : '足りません', q.okFunds ? 'up' : 'down']]} />
          <button class="btn gold" disabled={dis(f) || !q.okFunds} onClick={() => ask(`${q.name}の買収を始めますか？（${yo(q.total)}）`, () => act(() => launchDeal(sim, f, plan), '買収の手続きを始めました'))}><Handshake />買収を始める</button>
        </Sec>
      )}
      <Sec title="子会社">
        {subs.length ? <ul class="fm-list">{subs.map((s) => <li class="fm-mgr"><div><a href={hrefOf(`/firm/${s.f.id}`)}><b>{s.f.name}</b></a><div class="small sub">{FIRM_IND[s.f.ind].name}・持分 {pc(s.stake)}・企業価値 {yo(s.f.value)}{s.f.listing.status === 'listed' ? '・上場子会社' : ''}</div></div>
          <button class="btn sm ghost" disabled={dis(f) || s.stake < 2 / 3} onClick={() => ask(`${s.f.name}を吸収合併しますか？`, () => act(() => mergeSub(sim, f, s.f), '吸収合併しました'))}>吸収合併</button></li>)}</ul> : <p class="small sub">子会社はありません。</p>}
        <div class="fm-form">
          <div class="field"><label>子会社の名前</label><input class="input" value={subName} onInput={(e) => setSubName((e.target as HTMLInputElement).value)} /></div>
          <div class="field"><label>業種</label><select class="input" value={subInd} onChange={(e) => setSubInd((e.target as HTMLSelectElement).value as FirmIndId)}>{FIRM_INDS.filter((d) => d.id !== 'holding' && !convLinked(d.id)).map((d) => <option value={d.id}>{d.name}</option>)}</select></div>
          <ManInput label="出資額（親会社の現金から）" value={subCap} onInput={setSubCap} step={100} />
        </div>
        <button class="btn sm" disabled={dis(f)} onClick={() => act(() => foundSub(sim, f, subName, subInd, subCap), '子会社を設立しました')}><Plus />子会社を設立</button>
      </Sec>
      {f.ind !== 'holding' && !sim.parentOf(f) && (
        <Sec title="持株会社の設立（株式移転）">
          <p class="small">あなたが直接持つ会社（{tops.map((x) => x.name).join('・')}）の株式を新しい持株会社に移し、グループとして経営します。上場会社の株式も移ります。</p>
          <div class="row fm-inline"><input class="input" placeholder="例：みなとホールディングス" value={hdName} onInput={(e) => setHdName((e.target as HTMLInputElement).value)} aria-label="持株会社の名前" />
            <button class="btn sm" disabled={dis(f) || !hdName.trim()} onClick={() => ask('持株会社を設立し、あなたの会社の株式を移しますか？', () => act(() => { const r = createHolding(sim, hdName, tops.map((x) => x.id)); if (r.ok) navigate(`/firm/${r.data!.firm.id}`); return r; }, '持株会社を設立しました'))}>持株会社を設立</button></div>
        </Sec>
      )}
      <p class="small sub fm-note">買収の代金は会社の現金・借入・新株から出し、売り手に支払われます。グループ内の取引・子会社株式・子会社からの配当は連結で消去されます。</p>
    </div>
  );
}

/** v20：同じ業界の上場企業（標準銘柄を含む）。競合の把握と、買収の候補への追加 */
function RivalsSec({ f, capTotal, onPick }: { f: Firm; capTotal: number; onPick: (cid: string) => void }) {
  const wx = FIRM_IND[f.ind]?.wx;
  const rows = allStockRows(game.s, (c) => game.fxOf(c)).filter((r) => r.ind === wx && !r.distressed).sort((a, b) => b.cap - a.cap).slice(0, 12);
  if (!rows.length) return null;
  const pick = (r: typeof rows[number]) => {
    const c = r.kind === 'd' ? game.s.companies.find((x) => x.id === r.id) : r.i !== undefined ? game.promoteLco(r.i) : null;
    if (c) onPick(c.id);
  };
  return (
    <Sec title="同じ業界の上場企業（競合・買収の候補）">
      <ul class="fm-list small">{rows.map((r) => {
        const can = r.cap <= capTotal * 2.5 && !game.s.companies.find((x) => x.id === r.id)?.pf;
        return <li class="fm-mgr"><div><a href={hrefOf(r.kind === 'd' ? `/stock/${r.id}` : `/lstock/${r.i}`)}><b>{flagEmoji(r.iso)} {r.name}</b></a><div class="tiny sub">{r.ticker}・{r.subName}・時価総額 {yo(r.cap)}・売上 {yo(r.rev)}・利益率 {pc(r.m)}</div></div>
          <button class="btn sm ghost" disabled={!can} onClick={() => pick(r)} title={can ? '' : '買収に使える資金に対して大きすぎます'}>買収を検討</button></li>;
      })}</ul>
      <p class="tiny sub">あなたの会社と同じ業界で、売上・顧客を取り合う相手です。「買収を検討」で条件を試算できます（標準銘柄は詳しい銘柄に切り替わります）。</p>
    </Sec>
  );
}

// ====================== 経営方針 ======================
function PolicyTab({ f }: { f: Firm }) {
  rev.value;
  const sim = F();
  return (
    <div class="fm-grid">
      <Sec title="経営方針">
        <div class="fm-policies">{POLICIES.map((p) => <button class={cls('fm-policy', f.policy === p.id && 'on')} aria-pressed={f.policy === p.id} disabled={dis(f)} onClick={() => { sim.setPolicy(f, p.id as PolicyId); game.afterChange(); }}><b>{p.name}</b><span class="small sub">{p.desc}</span></button>)}</div>
        <p class="small sub">方針は、経営を任せた幹部の判断（投資・人員・研究開発・借入・上場準備）と、価格の付け方・株主の評価に影響します。</p>
      </Sec>
      <Sec title="経営の任せ方">
        <div class="row fm-inline"><Toggle checked={f.delegated} onChange={(v) => act(() => sim.setDelegated(f, v))} label="日常の経営を幹部に任せる" /><span class="small">日常の経営を幹部に任せる</span></div>
        <p class="small sub">任せると、幹部が毎月、人員・予算・拠点の増設・借入を判断し、報告を送ってきます。総資産の15%を超える投資・増資・上場準備・事業からの撤退は承認待ちになります（30日で期限切れ）。会社のイベントの判断も幹部が既定の対応で行います。</p>
      </Sec>
    </div>
  );
}

// ====================== ニュース ======================
function NewsList({ f, n = 60 }: { f: Firm; n?: number }) {
  if (!f.news.length) return <p class="small sub">まだ出来事はありません。</p>;
  return <ul class="fm-news">{f.news.slice(0, n).map((x) => <li class={x.tone}><span class="d small sub">{dayLabel(x.d)}</span><span>{x.t}</span></li>)}</ul>;
}
function NewsTab({ f }: { f: Firm }) {
  rev.value;
  return (
    <div class="fm-grid">
      <Sec title="会社のニュース"><NewsList f={f} /></Sec>
      {(f.reports?.length ?? 0) > 0 && <Sec title="経営陣からの報告"><ul class="fm-list small">{f.reports!.map((r) => <li class={r.tone}>{dayLabel(r.d)}　{r.t}</li>)}</ul></Sec>}
    </div>
  );
}
void sumP; void sga; void ebitda; void assetsOf; void acqCapacity;

/** 海外進出：進出先の条件と準備費用の目安 */
function AbroadPreview({ cty, mode, ind }: { cty: string; mode: EntryMode; ind: FirmIndId }) {
  const ctx = game.firmCtx();
  const c = ctx.cond?.(cty);
  if (!c) return null;
  const setup = abroadSetup(FIRM_IND[ind], cty, mode, c);
  const r = (x: number) => `${x.toFixed(2)}倍`;
  return (
    <div class="abroad-prev">
      {c.blocked && <p class="form-err">{c.blocked}</p>}
      <dl class="dl two">
        <div><dt>人件費（日本＝1）</dt><dd>{r(c.wage)}</dd></div><div><dt>賃料</dt><dd>{r(c.rent)}</dd></div>
        <div><dt>法人税</dt><dd>{c.tax}%</dd></div><div><dt>電力</dt><dd>{r(c.power)}</dd></div>
        <div><dt>物流費</dt><dd>{r(c.logistics)}</dd></div><div><dt>購買力</dt><dd>{r(c.buying)}</dd></div>
        <div><dt>市場規模</dt><dd>{r(c.market)}</dd></div><div><dt>成長率</dt><dd>{c.growth.toFixed(1)}%</dd></div>
        <div><dt>競合</dt><dd>{c.competition}</dd></div><div><dt>為替リスク</dt><dd>{c.fxRisk}</dd></div>
        <div><dt>政治リスク</dt><dd>{c.politics}</dd></div><div><dt>規制</dt><dd>{c.regulation}</dd></div>
        <div><dt>インフラ</dt><dd>{c.infra}</dd></div><div><dt>現地の需要</dt><dd>{c.demand}</dd></div>
      </dl>
      <p class="small">準備費用の目安 <b>{Math.round(setup / 1e4).toLocaleString('ja-JP')}万円</b>（会社の現金から）</p>
      <p class="tiny sub">条件はゲーム独自の推定です（リスクは0〜100、高いほど不利）。人件費が安くても、物流・品質管理・規制・需要しだいで利益は変わります。</p>
    </div>
  );
}
