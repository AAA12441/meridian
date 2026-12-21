import { CONV_ENABLED } from '../../engine/features';
import { useRef, useState } from 'preact/hooks';
import { Check, ChevronDown, ChevronUp, Factory, SlidersHorizontal, Pause } from 'lucide-preact';
import { actionItems, openAction } from '../actions';
import { LEVEL_NAME } from '../notify';
import { metrics } from '../../engine/firm/model';
import { opProfit } from '../../engine/conv/sim';
import { Donut, Modal, Toggle } from '../components/common';
import { setSettings } from '../store';
import { AdvisorCard } from './advisor';
import { Favorites, RecentFeatures, ModeSwitch } from '../components/Launcher';
import { Activity, AlertTriangle, ArrowRight, Briefcase, CalendarClock, ChevronLeft, ChevronRight, CandlestickChart, Dices, Gauge, Gift, Globe, Landmark, ListChecks, Newspaper, Receipt, Rocket, Sparkles, Store as StoreIcon, TrendingUp, Wallet, Building, Ticket, Flag } from 'lucide-preact';
import { CYCLES, SECTOR_MAP, START_CASH } from '../../engine/data';
import { REASON_NAME } from '../../engine/corporate';
import { INCOME_CATS, LEDGER_CAT_NAME, type LedgerCat } from '../../engine/ledger';
import { goldAsk } from '../../engine/gold';
import { dayChange, marketIndex } from '../../engine/market';
import type { CycleState } from '../../engine/types';
import { game, hrefOf, navigate, rev, settings, decisionsBlocking, decisionMinimized, openDecision } from '../store';
import { uiPrefs } from '../prefs';
import { itemByPath } from '../nav';
import { AssetChart, AssetMixChart, MIX_CATS, type MixKey } from '../components/charts';
import { CountUp, Empty, Logo, Spark, isMobile } from '../components/common';
import { NewsList } from './News';
import { COUNTRY_MAP, MEDIA_SHORT } from '../../engine/wx';
import { Flag as WxFlag } from '../components/wx/Flag';
import { CoLogo } from '../components/wx/CompanyLogo';
import { PhaseTag } from '../components/wx/util';
import { cls, dayLabel, elapsedLabel, gameDate, pct, px, shortYen, fitYen, signedYen, tone, yen } from '../format';

const CYCLE_ORDER: CycleState[] = ['recovery', 'expansion', 'boom', 'bubble', 'bust', 'slowdown', 'recession', 'crisis'];

export function EconomyPanel() {
  rev.value;
  const e = game.s.economy;
  const def = CYCLES[e.state];
  const upcoming = [...e.scheduled].sort((a, b) => a.day - b.day);
  const day = game.day;
  const label = { cpi: '消費者物価指数', rate: '金融政策会合', gdp: '四半期GDP' };
  const w = { tension: game.wx.w.tension };
  const A = game.wx.country('armelia');
  const intl = [{ name: 'FRB（アメリカの金融政策）', day: A.nextMeeting, fc: A.consensus === null ? '' : `予想 ${A.consensus === 0 ? '据え置き' : (A.consensus > 0 ? '+' : '') + A.consensus.toFixed(2) + '%'}・` }];
  return (
    <section class="panel">
      <div class="panel-head"><h2><Gauge />経済状況</h2><span class={cls('tag', def.tone === 'pos' ? 'pos' : def.tone === 'neg' ? 'neg' : '')}>{def.name}</span></div>
      <div class="econ">
        <div style={{ gridColumn: 'span 2', borderRight: 0 }}>
          <div class="row between"><span class="label">景気循環</span><span class="tiny mute">{e.stateDays}日経過</span></div>
          <div class="cycle-track" title={CYCLE_ORDER.map((s) => CYCLES[s].name).join(' → ')}>
            {CYCLE_ORDER.map((s) => <span class={cls(s === e.state && 'on')} title={CYCLES[s].name} />)}
          </div>
          <div class="row between tiny mute" style={{ marginTop: 4 }}><span>回復</span><span>拡大</span><span>好況</span><span>バブル</span><span>崩壊</span><span>後退</span><span>不況</span><span>危機</span></div>
        </div>
        <div><div class="label">政策金利</div><div class="value">{e.rate.toFixed(2)}%</div></div>
        <div><div class="label">インフレ率</div><div class={cls('value', e.inflation > 3.5 ? 'down' : '')}>{e.inflation.toFixed(2)}%</div></div>
        <div><div class="label">実質GDP成長率</div><div class={cls('value', tone(e.gdp))}>{e.gdp.toFixed(2)}%</div></div>
        <div><div class="label">資源価格指数</div><div class="value">{e.oil.toFixed(1)}</div></div>
        <div><div class="label">ドル円</div><div class="value">{A.fx.toFixed(2)}<span class={cls('tiny', tone(A.fx - A.fxPrev))}> {pct(A.fx / A.fxPrev - 1)}</span></div></div>
        <div><div class="label">アメリカの政策金利</div><div class="value">{A.rate.toFixed(2)}%</div></div>
        <div style={{ gridColumn: 'span 2', borderRight: 0 }}>
          <div class="row between"><span class="label">地政学リスク</span><span class={cls('num small', w.tension > 0.6 ? 'down' : '')}>{w.tension > 0.6 ? '高い' : w.tension > 0.3 ? 'やや高い' : '落ち着いている'}</span></div>
          <div class="bar" style={{ height: 6, marginTop: 6 }}><i style={{ width: `${w.tension * 100}%`, background: w.tension > 0.6 ? 'var(--down)' : 'var(--gold)' }} /></div>
        </div>
        <div style={{ gridColumn: 'span 2', borderRight: 0 }}>
          <div class="row between"><span class="label">市場センチメント</span><span class={cls('num small', tone(e.sentiment))}>{e.sentiment > 0.4 ? '強気' : e.sentiment > 0.1 ? 'やや強気' : e.sentiment < -0.4 ? '弱気' : e.sentiment < -0.1 ? 'やや弱気' : '中立'}（{e.sentiment.toFixed(2)}）</span></div>
          <div class="senti" aria-hidden="true"><i style={{ left: `${(e.sentiment + 1) * 50}%` }} /></div>
        </div>
      </div>
      <div class="panel-body small">
        <div class="sub tiny" style={{ marginBottom: 4 }}>今後の発表予定</div>
        {upcoming.map((ev) => (
          <div class="row between" style={{ padding: '3px 0' }}>
            <span>{label[ev.kind]}</span>
            <span class="num sub">{ev.announced ? `予想 ${ev.kind === 'rate' ? (ev.forecast === 0 ? '据え置き' : (ev.forecast > 0 ? '+' : '') + ev.forecast.toFixed(2) + '%') : ev.forecast.toFixed(1) + '%'}・` : ''}あと{Math.max(0, ev.day - day)}日</span>
          </div>
        ))}
        {intl.sort((a, b) => a.day - b.day).map((ev) => (
          <div class="row between" style={{ padding: '3px 0' }}><span><span class="tag world" style={{ marginRight: 6 }}>国際</span>{ev.name}</span><span class="num sub">{ev.fc}あと{Math.max(0, ev.day - day)}日</span></div>
        ))}
      </div>
    </section>
  );
}

function Movers() {
  rev.value;
  const list = game.s.companies.filter((c) => c.status === 'listed');
  const sorted = [...list].sort((a, b) => dayChange(b) - dayChange(a));
  const fav = game.s.companies.filter((c) => c.status !== 'delisted');
  const idx = marketIndex(game.s);
  const ih = game.s.indexHistory;
  const prev = ih.length > 1 ? ih[ih.length - 2].v : 1000;
  const Row = ({ c }: { c: typeof list[number] }) => {
    const ch = dayChange(c);
    return (
      <tr class="click" onClick={() => navigate(`/stock/${c.id}`)}>
        <td><div class="sym"><CoLogo c={c} size={22} /><span class="tk">{c.ticker}</span><span class="nm ellipsis hide-sm">{c.name}</span></div></td>
        <td class="num">{px(c.price)}</td>
        <td class={cls('num', tone(ch))}>{pct(ch)}</td>
      </tr>
    );
  };
  void fav;
  return (
    <section class="panel">
      <div class="panel-head"><h2><TrendingUp />市場指数と注目銘柄</h2><a class="link" href={hrefOf('/market')}>株式市場<ArrowRight /></a></div>
      <div class="panel-body" style={{ borderBottom: '1px solid var(--line)' }}>
        <div class="row between">
          <div><div class="tiny sub">MERIDIAN総合指数</div><div class="num" style={{ fontSize: 20 }}>{idx.toFixed(2)}</div></div>
          <div class="right"><div class={cls('num small', tone(idx - prev))}>{pct(idx / prev - 1)}</div><Spark data={ih.slice(-60).map((x) => x.v).concat(idx)} w={120} h={30} /></div>
        </div>
      </div>
      <table class="t">
        <tbody>
          <tr><td colSpan={3} class="tiny sub" style={{ paddingTop: 10 }}>値上がり率上位</td></tr>
          {sorted.slice(0, 3).map((c) => <Row c={c} />)}
          <tr><td colSpan={3} class="tiny sub" style={{ paddingTop: 10 }}>値下がり率上位</td></tr>
          {sorted.slice(-3).reverse().map((c) => <Row c={c} />)}
        </tbody>
      </table>
    </section>
  );
}

export function RecentActivity({ limit = 8 }: { limit?: number }) {
  rev.value;
  const s = game.s;
  const items = [
    ...s.trades.slice(0, limit).map((t) => ({ tick: t.tick, id: t.id, kind: 'trade' as const, t })),
    ...s.casino.slice(0, limit).map((c) => ({ tick: c.tick, id: c.id, kind: 'casino' as const, c })),
  ].sort((a, b) => b.id - a.id).slice(0, limit);
  const gameName: Record<string, string> = { roulette: 'ルーレット', blackjack: 'ブラックジャック', baccarat: 'バカラ', dice: 'ダイス', videopoker: 'ビデオポーカー', hilo: 'ハイ＆ロー' };
  return (
    <section class="panel">
      <div class="panel-head"><h2><Receipt />最近の取引</h2><a class="link" href={hrefOf('/history')}>取引履歴<ArrowRight /></a></div>
      {items.length === 0 ? <Empty>まだ取引がありません。</Empty> : (
        <table class="t"><tbody>
          {items.map((x) => x.kind === 'trade' ? (
            <tr class="click" onClick={() => navigate(`/stock/${x.t.companyId}`)}>
              <td><span class={cls('tag', x.t.side === 'buy' ? 'pos' : 'neg')}>{x.t.side === 'buy' ? '買' : '売'}</span></td>
              <td><span class="mono small">{x.t.ticker}</span> <span class="sub small">{x.t.qty.toLocaleString()}株</span></td>
              <td class={cls('num', x.t.realized !== undefined ? tone(x.t.realized) : '')}>{x.t.realized !== undefined ? signedYen(x.t.realized) : yen(x.t.price * x.t.qty)}</td>
            </tr>
          ) : (
            <tr>
              <td><span class="tag gold">賭</span></td>
              <td class="small">{x.c.game.startsWith('slot:') ? x.c.game.slice(5) : gameName[x.c.game] ?? x.c.game}</td>
              <td class={cls('num', tone(x.c.payout - x.c.bet))}>{signedYen(x.c.payout - x.c.bet)}</td>
            </tr>
          ))}
        </tbody></table>
      )}
    </section>
  );
}

/** 事業ごとの状況（株式・国債と金・コンビニ・カジノ） */
function BizCards() {
  rev.value;
  const s = game.s;
  const c = s.conv;
  const last = c.chainHistory[c.chainHistory.length - 1];
  const lastNet = last ? last.rev - last.cogs - last.waste - last.wages - last.rent - last.util - last.logi - last.maint - last.other + last.income : 0;
  const auto = c.stores.filter((x) => x.delegated && x.staff.some((m) => m.role === 'manager')).length;
  const unreal = game.unrealized();
  const nHeld = Object.values(s.holdings).filter((h) => h.shares > 0).length;
  const safe = game.bondValue() + game.goldValue();
  const es = game.estate.summary();
  const lt = game.lottery.stats();
  const rc = game.racing.stats();
  const fun = s.stats.casinoNet + lt.net + rc.net;
  return (
    <div class="biz-cards five">
      <button class="biz-card stock" onClick={() => navigate(nHeld ? '/portfolio' : '/market')}>
        <span class="k"><CandlestickChart />株式</span>
        <span class="v">{yen(game.stockValue())}</span>
        <span class={cls('s', tone(unreal))}>{nHeld ? `含み ${signedYen(unreal)}・${nHeld}銘柄` : '銘柄を探して買ってみましょう'}</span>
      </button>
      <button class="biz-card safe" onClick={() => navigate('/bonds')}>
        <span class="k"><Landmark />国債・金</span>
        <span class="v">{yen(Math.round(safe))}</span>
        <span class="s">{safe > 0 ? `国債 ${shortYen(game.bondValue())}・金 ${(s.gold?.grams ?? 0).toLocaleString()}g` : `10年債 ${game.bondYield(10).toFixed(2)}%・金 ${yen(goldAsk(game.gold))}/g`}</span>
      </button>
      <button class="biz-card estate" onClick={() => navigate(es.count ? '/estate/owned' : '/estate')}>
        <span class="k"><Building />不動産</span>
        {es.count ? <>
          <span class="v">{yen(es.value)}</span>
          <span class="s">{es.count}件・家賃 {shortYen(es.rentMonthly)}/月・ローン残 {shortYen(es.loanBalance)}</span>
        </> : <>
          <span class="v">未保有</span>
          <span class="s">ワンルーム300万円から。ローンも使えます</span>
        </>}
      </button>
      {CONV_ENABLED && <button class="biz-card store" onClick={() => navigate('/conv')}>
        <span class="k"><StoreIcon />コンビニ経営</span>
        {c.stores.length ? <>
          <span class={cls('v', tone(lastNet))}>{signedYen(Math.round(lastNet))}<span class="tiny sub"> /前日</span></span>
          <span class="s">{c.stores.length}店舗（店長運営 {auto}）・評価額 {shortYen(game.bizValue())}</span>
        </> : <>
          <span class="v">未出店</span>
          <span class="s">店長に任せれば毎日自動で稼ぐ事業に</span>
        </>}
      </button>}
      <button class="biz-card fun" onClick={() => navigate('/casino')}>
        <span class="k"><Dices />娯楽（カジノ・宝くじ・競馬）</span>
        <span class={cls('v', tone(fun))}>{signedYen(Math.round(fun))}</span>
        <span class="s">カジノ {signedYen(s.stats.casinoNet)}・宝くじ {signedYen(lt.net)}・競馬 {signedYen(rc.net)}</span>
      </button>
    </div>
  );
}

const RANGES = [{ k: '1m', l: '1か月', n: 20 }, { k: '3m', l: '3か月', n: 60 }, { k: '1y', l: '1年', n: 240 }, { k: 'all', l: '全期間', n: 0 }];

/** 総資産と推移・内訳 */
export function Hero({ compact }: { compact?: boolean } = {}) {
  rev.value;
  const g = game;
  const s = g.s;
  const [range, setRange] = useState('3m');
  const [view, setView] = useState<'total' | 'stack' | MixKey>(() => { try { return (localStorage.getItem('meridian.dashView') as any) || 'total'; } catch { return 'total'; } });
  const pickView = (v: typeof view) => { setView(v); try { localStorage.setItem('meridian.dashView', v); } catch { /* 保存できなくても表示は切り替える */ } };
  const total = g.totalAssets();
  const hist = s.assetHistory;
  const prevDay = hist.length > 1 ? hist[hist.length - 2].v : (game.s.startCash ?? START_CASH);
  const n = RANGES.find((r) => r.k === range)!.n;
  const live = [...hist, { t: hist[hist.length - 1].t + 1, v: total }];
  const shown = n ? live.slice(-n - 1) : live;
  const base = shown[0]?.v || (game.s.startCash ?? START_CASH);
  const dDay = total - prevDay, dRange = total - base, dStart = (game.s.startCash ?? START_CASH) > 0 ? total / (game.s.startCash ?? START_CASH) - 1 : NaN; // 人生モード（0歳から）は開始資金0円：比率は出さない
  const parts = [
    { label: '現金', value: s.cash, color: '#7d8aa0' },
    { label: '株式', value: g.stockValue(), color: 'var(--gold)' },
    { label: '投資信託', value: g.funds ? g.funds.assets() : 0, color: '#4fc4b4' },
    { label: '国債', value: g.bondValue(), color: '#5b8def' },
    { label: '金', value: g.goldValue(), color: '#e8c547' },
    ...(CONV_ENABLED ? [{ label: 'コンビニ', value: Math.max(0, g.bizValue()), color: '#f2a65a' }] : []),
    { label: '不動産', value: g.estate.assets(), color: '#2f4b8a' },
    { label: '未受取の賞金', value: g.lottery.assets() + g.racing.assets(), color: '#ffd15c' },
    { label: '注文・申込で拘束中', value: s.reservedCash, color: '#8a6c30' },
  ].filter((p) => p.value > 0.5);
  const sum = parts.reduce((a, p) => a + p.value, 0) || 1;
  // 内訳の推移：記録＋いまの値
  const mixHist = s.assetMix ?? [];
  const mixNow = g.assetMixNow((mixHist[mixHist.length - 1]?.t ?? hist[hist.length - 1].t) + 1);
  const mixLive = [...mixHist, mixNow];
  const mixShown = n ? mixLive.slice(-n - 1) : mixLive;
  return (
    <section class={cls('panel hero-panel', compact && 'compact')}>
      <div class="hero-top">
        {!compact && <div class="hero-total">
          <span class="label">純資産（資産 − 負債）</span>
          <span class="value" title={yen(total)}><CountUp value={total} format={(v) => (isMobile.value ? fitYen(v, 1e10) : yen(v))} /></span>
          <div class="hero-deltas">
            <span class={tone(dDay)}>前日比 {signedYen(dDay)}（{pct(prevDay ? dDay / prevDay : 0)}）</span>
            <span class={tone(dRange)}>{RANGES.find((r) => r.k === range)!.l}で {signedYen(dRange)}</span>
            {Number.isFinite(dStart) ? <span class={tone(dStart)}>開始から {pct(dStart, 1)}</span> : <span class="sub">開始から {signedYen(total)}</span>}
          </div>
          {g.liabilities() > 0 && <div class="hero-debt small">資産 {yen(Math.round(g.grossAssets()))}　負債 <b class="down">−{yen(Math.round(g.liabilities()))}</b></div>}
        </div>}
        <div class="hero-mix" aria-label="資産の内訳">
          <Donut size={isMobile.value ? 112 : 128} slices={parts.map((p) => ({ label: p.label, value: p.value, color: p.color }))} center={<span class="tiny sub">資産構成</span>} />
          <ul class="mix-list">
            {parts.map((p) => (
              <li><i style={{ background: p.color }} /><span>{p.label}</span><b class="num">{shortYen(p.value)}</b><span class="num sub">{((p.value / sum) * 100).toFixed(1)}%</span></li>
            ))}
          </ul>
        </div>
      </div>
      <div class="hero-views" role="group" aria-label="グラフの表示">
        {([['total', '総資産'], ['stack', '内訳'], ...MIX_CATS.map((c) => [c.k, c.label])] as [string, string][]).map(([k, l]) => {
          const col = MIX_CATS.find((c) => c.k === k)?.color;
          return <button class={cls('chip', view === k && 'on')} aria-pressed={view === k} onClick={() => pickView(k as any)}>{col && <i class="dot" style={{ background: col }} />}{l}</button>;
        })}
      </div>
      <div class="hero-chart-head">
        <span class="tiny sub">{view === 'total' ? <><span class="gold">━</span> 総資産　<span style={{ color: '#5b8def' }}>━</span> 総合指数</> : view === 'stack' ? <>分類ごとの積み上げ　<span style={{ color: 'var(--text)' }}>━</span> 純資産（負債を引いた額）</> : <>{MIX_CATS.find((c) => c.k === view)!.label}の評価額{mixNow ? `：${yen(mixNow[view as MixKey])}` : ''}</>}</span>
        <div class="seg" role="group" aria-label="表示期間">{RANGES.map((r) => <button class={cls(range === r.k && 'on')} aria-pressed={range === r.k} onClick={() => setRange(r.k)}>{r.l}</button>)}</div>
      </div>
      {view === 'total'
        ? <div class="hero-chart"><AssetChart key={range} assets={shown} index={n ? s.indexHistory.slice(-n - 1) : s.indexHistory} height={isMobile.value ? 200 : 260} /></div>
        : <div class="hero-chart">
            {mixShown.length < 3 && <p class="tiny sub" style={{ marginBottom: 4 }}>内訳の記録はこの版から始まります（1日1点）。時間が進むとグラフが伸びていきます。</p>}
            <AssetMixChart key={`${range}:${view}`} points={mixShown} mode={view as 'stack' | MixKey} height={isMobile.value ? 200 : 260} />
          </div>}
    </section>
  );
}

interface Brief { tone: 'pos' | 'neg' | 'neu' | 'gold'; icon: any; text: string; sub?: string; go: string }

/** 今日やること・気にすること */
function Briefing() {
  rev.value;
  const g = game;
  const s = g.s;
  const day = g.day;
  const items: Brief[] = [];
  for (const [id, h] of Object.entries(s.holdings)) {
    const c = g.company(id);
    if (!c || h.shares <= 0) continue;
    if (c.action) items.push({ tone: c.action.kind === 'bankrupt' || c.action.kind === 'standards' ? 'neg' : 'gold', icon: AlertTriangle, text: `保有中の${c.name}が上場廃止予定`, sub: `${REASON_NAME[c.action.kind]}・あと${Math.max(0, c.action.endDay - day)}日`, go: `/stock/${id}` });
    else if (c.earningsDay - day >= 0 && c.earningsDay - day <= 3) items.push({ tone: 'neu', icon: CalendarClock, text: `${c.name}の決算発表`, sub: c.earningsDay === day ? '本日' : `あと${c.earningsDay - day}日・保有${h.shares.toLocaleString()}株`, go: `/stock/${id}` });
  }
  const label = { cpi: '消費者物価指数の発表', rate: '金融政策会合', gdp: 'GDPの発表' };
  for (const ev of s.economy.scheduled) if (ev.day - day >= 0 && ev.day - day <= 7) items.push({ tone: 'neu', icon: Gauge, text: label[ev.kind], sub: ev.day === day ? '本日' : `あと${ev.day - day}日${ev.kind === 'rate' ? '・国債や銀行株が動きやすい' : ''}`, go: '/news' });
  const afr = game.wx.country('armelia');
  if (afr.nextMeeting - day >= 0 && afr.nextMeeting - day <= 5) items.push({ tone: 'neu', icon: Globe, text: 'FRB（アメリカの金融政策）', sub: `あと${afr.nextMeeting - day}日${afr.consensus !== null ? `・予想 ${afr.consensus === 0 ? '据え置き' : (afr.consensus > 0 ? '+' : '') + afr.consensus.toFixed(2) + '%'}` : ''}・為替と株価が大きく動きやすい`, go: '/world/country/armelia' });
  if (game.wx.w.tension > 0.6) items.push({ tone: 'neg', icon: Globe, text: '地政学リスクが高まっています', sub: '原油・金・円が動きやすい局面です', go: '/world' });
  for (const i of s.ipos) if (i.status === 'upcoming') items.push({ tone: i.app ? 'neu' : 'gold', icon: Rocket, text: `${i.company.name}のIPO${i.app ? 'に申込済み' : '・申込受付中'}`, sub: `公募 ${i.offer.toLocaleString()}円・上場まであと${i.listDay - day}日`, go: '/market' });
  if (s.conv.arrears > 0) items.push({ tone: 'neg', icon: AlertTriangle, text: 'コンビニの経費が未払いです', sub: `未払金 ${yen(Math.round(s.conv.arrears))}・入金されると自動で支払います`, go: CONV_ENABLED ? '/conv/stores' : '/history' });
  for (const st of s.conv.stores) {
    const left = g.conv.supportDaysLeft(st);
    if (left > 0 && left <= 5) items.push({ tone: 'neu', icon: Gift, text: `${st.name}の開業支援がまもなく終了`, sub: `あと${left}日・以降は通常の損益になります`, go: '/conv' });
  }
  const lt = g.lottery.stats();
  if (lt.unclaimed > 0) items.push({ tone: 'gold', icon: Ticket, text: `宝くじの当選金 ${yen(lt.unclaimed)} が未受取です`, sub: '受け取ると現金に入ります', go: '/lottery/tickets' });
  const rc = g.racing.stats();
  if (rc.open > 0) items.push({ tone: 'neu', icon: Flag, text: '購入済みの馬券が結果待ちです', sub: `合計 ${yen(rc.open)}`, go: '/racing/tickets' });
  const es = g.estate.summary();
  if (es.liabilities - es.loanBalance > 1) items.push({ tone: 'neg', icon: AlertTriangle, text: '不動産の支払いが滞っています', sub: `延滞・未払い ${yen(Math.round(es.liabilities - es.loanBalance))}・3か月で競売になります`, go: '/estate/loans' });
  if (es.listed > 0) items.push({ tone: 'neu', icon: Building, text: `売り出し中の物件 ${es.listed}件`, sub: '買い手を募集しています', go: '/estate/owned' });
  for (const e of g.extCalendar(day, day + 2)) if (e.kind === 'g1') items.push({ tone: 'gold', icon: Flag, text: e.label, sub: e.day === day ? '本日' : `あと${e.day - day}日`, go: e.route });
  if (s.orders.length) items.push({ tone: 'neu', icon: Receipt, text: `未約定の注文 ${s.orders.length}件`, sub: '指値・逆指値の条件を待っています', go: '/portfolio' });
  const coupon = (s.bonds?.lots ?? []).map((l) => l.nextCoupon - day).filter((d) => d >= 0 && d <= 10).sort((a, b) => a - b)[0];
  if (coupon !== undefined) items.push({ tone: 'pos', icon: Landmark, text: '国債の利払い', sub: coupon === 0 ? '本日' : `あと${coupon}日`, go: '/bonds' });
  if (!items.length) items.push({ tone: 'neu', icon: Sparkles, text: '特に予定はありません', sub: '市場をながめるか、新しい投資先を探してみましょう', go: '/market' });
  return (
    <section class="panel brief">
      <div class="panel-head"><h2><ListChecks />今日のチェック</h2><span class="tiny sub">{dayLabel(day)}</span></div>
      <div class="brief-list">
        {items.slice(0, 8).map((b) => (
          <button class={cls('brief-item', b.tone)} onClick={() => navigate(b.go)}>
            <b.icon />
            <span><b>{b.text}</b>{b.sub && <span class="tiny sub">{b.sub}</span>}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

/** 収益源別の収支（直近1か月＝20日）と月間キャッシュフロー */
function IncomeSources() {
  rev.value;
  const s = game.s;
  const from = game.day - 19;
  const sums = new Map<LedgerCat, number>();
  for (const e of s.ledger ?? []) {
    if (e.day < from) break;
    if (!INCOME_CATS.includes(e.cat)) continue;
    sums.set(e.cat, (sums.get(e.cat) ?? 0) + e.amount);
  }
  const rows = [...sums.entries()].filter(([, v]) => Math.abs(v) >= 1).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...rows.map(([, v]) => Math.abs(v)));
  const cf = rows.reduce((a, [, v]) => a + v, 0);
  return (
    <section class="panel">
      <div class="panel-head"><h2><Wallet />収益源（直近1か月）</h2><a class="link" href={hrefOf('/history')}>入出金<ArrowRight /></a></div>
      <div class="panel-body stack" style={{ gap: 10 }}>
        <div class="row between"><span class="small sub">月間キャッシュフロー（資産の売買を除く）</span><b class={cls('num', tone(cf))} style={{ fontSize: 18 }}>{signedYen(Math.round(cf))}</b></div>
        {rows.length === 0 ? <p class="small sub" style={{ margin: 0 }}>配当・家賃・店舗の利益などの記録がまだありません。</p> : (
          <ul class="src-list">
            {rows.map(([k, v]) => (
              <li>
                <span class="src-name">{LEDGER_CAT_NAME[k]}</span>
                <span class="src-bar"><i class={v >= 0 ? 'pos' : 'neg'} style={{ width: `${(Math.abs(v) / max) * 100}%` }} /></span>
                <b class={cls('num', tone(v))}>{signedYen(Math.round(v))}</b>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

/** 1ページに並べる保有銘柄の数 */
const HOLD_PAGE = 5;

/**
 * 保有銘柄（評価額の大きい順）。全銘柄を見られるよう、5銘柄ずつのページを横にスワイプして切り替える。
 * 縦のスクロール領域を入れ子にすると、ホームを縦にスクロールしようとした指が一覧に吸われるため、横方向にした。
 */
export function Holdings() {
  rev.value;
  const g = game;
  const rows = Object.entries(g.s.holdings).map(([id, h]) => ({ c: g.company(id), h })).filter((r) => r.c && r.h.shares > 0)
    .map((r) => ({ ...r, value: r.h.shares * r.c!.price, pl: r.h.shares * r.c!.price - r.h.cost })).sort((a, b) => b.value - a.value);
  const pages: (typeof rows)[] = [];
  for (let i = 0; i < rows.length; i += HOLD_PAGE) pages.push(rows.slice(i, i + HOLD_PAGE));
  const ref = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(0);
  const cur = Math.min(page, Math.max(0, pages.length - 1));
  const go = (i: number) => {
    const el = ref.current;
    if (!el) return;
    const n = Math.max(0, Math.min(pages.length - 1, i));
    el.scrollTo({ left: n * el.clientWidth, behavior: settings.value.reduceMotion ? 'auto' : 'smooth' });
  };
  const onScroll = () => {
    const el = ref.current;
    if (el && el.clientWidth) setPage(Math.round(el.scrollLeft / el.clientWidth));
  };
  return (
    <section class="panel">
      <div class="panel-head">
        <h2><Briefcase />保有銘柄{rows.length > 0 && <span class="tiny sub" style={{ marginLeft: 6, fontWeight: 500 }}>{rows.length}銘柄</span>}</h2>
        <a class="link" href={hrefOf('/portfolio')}>すべて<ArrowRight /></a>
      </div>
      {rows.length === 0 ? <Empty>まだ株式を保有していません。<br /><button class="btn sm" onClick={() => navigate('/market')}>銘柄を探す</button></Empty> : (
        <>
          <div class="hold-pages" ref={ref} onScroll={onScroll} aria-roledescription="カルーセル" aria-label={`保有銘柄 ${pages.length}ページ`}>
            {pages.map((pg, pi) => (
              <ul class="hold-list hold-page" aria-label={`${pi + 1}ページ目（${pi * HOLD_PAGE + 1}〜${pi * HOLD_PAGE + pg.length}銘柄目）`}>
                {pg.map(({ c, h, value, pl }) => (
                  <li><button onClick={() => navigate(`/stock/${c!.id}`)} tabIndex={pi === cur ? 0 : -1}>
                    <CoLogo c={c!} size={26} />
                    <span class="hl-name"><b>{c!.ticker}</b><span class="tiny sub ellipsis">{c!.name}・{h.shares.toLocaleString()}株</span></span>
                    <span class="hl-val"><b class="num">{yen(Math.round(value))}</b><span class={cls('tiny num', tone(dayChange(c!)))}>本日 {pct(dayChange(c!))}</span></span>
                    <span class={cls('hl-pl', pl >= 0 ? 'pos' : 'neg')}><b class="num">{pct(pl / h.cost, 1)}</b><span class="tiny num">{signedYen(Math.round(pl))}</span></span>
                  </button></li>
                ))}
              </ul>
            ))}
          </div>
          {pages.length > 1 && (
            <div class="hold-pager">
              <button class="btn sm ghost" aria-label="前のページ" disabled={cur === 0} onClick={() => go(cur - 1)}><ChevronLeft /></button>
              <span class="hold-dots" role="tablist" aria-label="ページ">
                {pages.map((_, i) => <button role="tab" aria-selected={i === cur} aria-label={`${i + 1}ページ目`} class={cls(i === cur && 'on')} onClick={() => go(i)} />)}
              </span>
              <span class="tiny sub num">{cur + 1} / {pages.length}<span class="hide-md-up">・横にスワイプ</span></span>
              <button class="btn sm ghost" aria-label="次のページ" disabled={cur >= pages.length - 1} onClick={() => go(cur + 1)}><ChevronRight /></button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

/** 世界経済のまとめ（世界経済ダッシュボードへの入口） */
export function WorldCard() {
  rev.value;
  const wx = game.wx;
  const st = wx.worldStats();
  const top = game.s.news.find((n) => n.kind === 'world' && n.importance >= 2) ?? game.s.news.find((n) => n.kind === 'world');
  const majors = (['armelia', 'huaron', 'eisen', 'indra', 'albion'] as const).map((id) => wx.country(id));
  return (
    <section class="panel wx-dash-card">
      <div class="panel-head"><h2><Globe />世界経済</h2><a class="link" href={hrefOf('/world')}>世界経済を見る<ArrowRight /></a></div>
      <a class="wdc-body" href={hrefOf('/world')}>
        <div class="wdc-nums">
          <div><span class="label">世界の成長率</span><b class={cls('num', tone(st.growth - 1))}>{st.growth >= 0 ? '+' : ''}{st.growth.toFixed(1)}%</b></div>
          <div><span class="label">世界のインフレ率</span><b class={cls('num', st.infl > 4 ? 'down' : '')}>{st.infl.toFixed(1)}%</b></div>
          <div><span class="label">世界株価指数</span><b class="num">{st.stk.toFixed(0)}</b></div>
        </div>
        <div class="wdc-phases">
          {majors.map((c) => <span class="wdc-ph"><WxFlag spec={COUNTRY_MAP[c.id].flag} size={16} /><span>{COUNTRY_MAP[c.id].short}</span><PhaseTag p={c.phase} small /></span>)}
        </div>
        {top && <div class="wdc-news"><span class="tag world">{MEDIA_SHORT}</span><span class="ellipsis">{top.title}</span></div>}
      </a>
    </section>
  );
}

// ====================== ホーム（v15） ======================
/** 本日の収支（配当・給与・家賃・事業など。資産の売買は含めない） */
function todayFlow(): number {
  const day = game.day;
  let v = 0;
  for (const e of game.s.ledger ?? []) { if (e.day < day) break; if (INCOME_CATS.includes(e.cat)) v += e.amount; }
  return v;
}
/** 直近20日の分類ごとの入出金 */
function monthOf(cats: LedgerCat[]): number {
  const from = game.day - 19;
  let v = 0;
  for (const e of game.s.ledger ?? []) { if (e.day < from) break; if (cats.includes(e.cat)) v += e.amount; }
  return v;
}

/** 純資産の増減の要因の区分（取引履歴の区分から。株・投信・国債・金・不動産の売買や預金・借入は資産の入れ替えなので数えない） */
const WHY_GROUPS: { k: string; label: string; cats: LedgerCat[]; color: string }[] = [
  { k: 'work', label: '給与・報酬・副業', cats: ['salary', 'bonus', 'side', 'exec'], color: '#5b8def' },
  { k: 'inc', label: '配当・利息', cats: ['dividend', 'interest', 'rivalInc'], color: '#4fc4b4' },
  { k: 'estate', label: '家賃と不動産の経費', cats: ['rent', 'estateOp'], color: '#2f4b8a' },
  { k: 'biz', label: '個人事業・店舗', cats: ['solo', 'conv'], color: '#f2a65a' },
  { k: 'fun', label: '娯楽（カジノ・宝くじ・競馬）', cats: ['casino', 'lottery', 'racing'], color: '#c9a14a' },
  { k: 'cost', label: '生活費・税金・手数料など', cats: ['living', 'tax', 'edu', 'advisor', 'bankfee', 'vcfee', 'loan', 'life'], color: '#8a94a6' },
];
const HOME_RANGES = [{ k: '1d', l: '1日', n: 1 }, { k: '1m', l: '1か月', n: 20 }, { k: '1y', l: '1年', n: 240 }];

/** 期間の純資産の変化と、その主な要因（記録から説明できる分だけ。説明できない差額は「未分類」と明示する） */
export function assetChange(n: number) {
  const g = game, s = g.s;
  const total = g.totalAssets();
  const hist = s.assetHistory;
  const i = Math.max(0, hist.length - 1 - n);
  const basePt = hist[i];
  const base = basePt ? basePt.v : (s.startCash ?? START_CASH);
  const fromDay = Math.max(0, g.day - n);
  const sums: Record<string, number> = {};
  let oldest = Infinity;
  for (const e of s.ledger ?? []) {
    oldest = Math.min(oldest, e.day);
    if (e.day <= fromDay) continue;
    const grp = WHY_GROUPS.find((x) => x.cats.includes(e.cat));
    if (grp) sums[grp.k] = (sums[grp.k] ?? 0) + e.amount;
  }
  const delta = total - base;
  const explained = Object.values(sums).reduce((a, v) => a + v, 0);
  const partial = (s.ledger?.length ?? 0) >= 590 && oldest > fromDay + 1;
  const rows = WHY_GROUPS.filter((x) => Math.abs(sums[x.k] ?? 0) >= 1).map((x) => ({ k: x.k, label: x.label, v: sums[x.k], color: x.color }));
  rows.sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
  return { total, base, delta, rows, rest: delta - explained, partial, oldest, short: hist.length - 1 < n };
}

/** ホームの最上部（v41.1）：純資産と期間の変化・小さな推移・使える現金と拘束・負債。右に主な増減要因 */
function HomeTop() {
  rev.value;
  const g = game, s = g.s;
  const [rk, setRk] = useState<string>(() => { try { return localStorage.getItem('meridian.homeRange') || '1d'; } catch { return '1d'; } });
  const r = HOME_RANGES.find((x) => x.k === rk) ?? HOME_RANGES[0];
  const pick = (k: string) => { setRk(k); try { localStorage.setItem('meridian.homeRange', k); } catch { /* 表示だけ */ } };
  const ch = assetChange(r.n);
  const debt = g.liabilities();
  const live = [...s.assetHistory.slice(-Math.max(2, r.n === 1 ? 20 : r.n) - 1).map((x) => x.v), ch.total];
  const mob = isMobile.value;
  const pctv = ch.base ? ch.delta / Math.abs(ch.base) : 0;
  const maxAbs = Math.max(1, ...ch.rows.map((x) => Math.abs(x.v)), Math.abs(ch.rest));
  return (
    <div class="hm-top span-12">
      <section class="panel hm-assets" aria-label="純資産と期間の変化">
        <div class="hm-assets-head">
          <div class="hm-total">
            <span class="label">純資産（資産 − 負債）</span>
            <b title={yen(Math.round(ch.total))}><CountUp value={ch.total} format={(v) => (mob ? fitYen(v, 1e10) : yen(v))} /></b>
            <span class={cls('hm-delta', tone(ch.delta))}>{ch.delta > 0 ? '▲' : ch.delta < 0 ? '▼' : '±'} {signedYen(ch.delta)}（{pct(pctv)}）<span class="sub"> {r.k === '1d' ? '前日比' : `${r.l}前と比べて`}{ch.short ? '・記録の開始から' : ''}</span></span>
          </div>
          <div class="seg" role="group" aria-label="比べる期間">{HOME_RANGES.map((x) => <button class={cls(rk === x.k && 'on')} aria-pressed={rk === x.k} onClick={() => pick(x.k)}>{x.l}</button>)}</div>
        </div>
        <HomeSpark data={live} />
        <span class="tiny sub hm-spark-cap">推移：直近{live.length - 1}日（1日1点）</span>
        <div class="hm-kpis">
          <a href={hrefOf('/bank')}><span class="label">使える現金</span><b class="num" title={yen(s.cash)}>{fitYen(s.cash, 1e9)}</b><small class="sub">{`預金 ${shortYen(g.bank.depositTotal())}`}</small></a>
          <a href={hrefOf('/portfolio')}><span class="label">注文・申込で拘束</span><b class="num">{s.reservedCash > 0 ? shortYen(Math.round(s.reservedCash)) : '0円'}</b><small class="sub">{s.orders.length ? `未約定の注文 ${s.orders.length}件` : '未約定の注文なし'}</small></a>
          <a href={hrefOf(debt > 0 ? '/bank/loan' : '/bank')}><span class="label">負債</span><b class={cls('num', debt > 0 && 'down')}>{debt > 0 ? `−${shortYen(Math.round(debt))}` : 'なし'}</b><small class="sub">{debt > 0 ? 'ローン・未払いなど' : '借入はありません'}</small></a>
        </div>
      </section>
      <section class="panel hm-why" aria-label="主な増減要因">
        <h2><ListChecks />主な増減要因（{r.l}）</h2>
        <ul>
          {ch.rows.slice(0, 5).map((x) => (
            <li><span>{x.label}<div class="hm-why-bar"><i style={{ width: `${(Math.abs(x.v) / maxAbs) * 100}%`, background: x.color }} /></div></span><span class={cls('num', tone(x.v))}>{signedYen(x.v)}</span></li>
          ))}
          <li class="unc"><span>評価額の変化・その他（未分類）<div class="hm-why-bar"><i style={{ width: `${(Math.abs(ch.rest) / maxAbs) * 100}%`, background: 'var(--line-2)' }} /></div></span><span class={cls('num', tone(ch.rest))}>{signedYen(ch.rest)}</span></li>
        </ul>
        <p class="note">取引履歴から集計。株・投資信託・国債・不動産の売買、預金、借入と返済は資産の入れ替えなので数えません。株価などの値動きと、記録から説明できない差額は「未分類」に入ります。{ch.partial ? `取引履歴は直近の分（ゲーム開始から${ch.oldest + 1}日目以降）しか残っていないため、それより前の分も未分類に含みます。` : ''}</p>
        <a class="link small" href={hrefOf('/history')}>取引履歴で確かめる<ArrowRight /></a>
      </section>
    </div>
  );
}

/** 幅に合わせて伸びる小さな推移（純資産）。目安の線なので軸は出さない（詳しくは「資産推移と資産構成」のカード） */
export function HomeSpark({ data }: { data: number[] }) {
  if (data.length < 2) return <div class="hm-spark" aria-hidden="true" />;
  let min = Infinity, max = -Infinity;
  for (const v of data) { if (v < min) min = v; if (v > max) max = v; }
  const rng = max - min || 1;
  const pts = data.map((v, i) => `${((i / (data.length - 1)) * 100).toFixed(2)},${(30 - ((v - min) / rng) * 28).toFixed(2)}`).join(' ');
  const up = data[data.length - 1] >= data[0];
  return (
    <div class="hm-spark" aria-hidden="true">
      <svg viewBox="0 0 100 32" preserveAspectRatio="none" width="100%" height="64"><polyline points={pts} fill="none" stroke={up ? 'var(--up)' : 'var(--down)'} stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round" /></svg>
    </div>
  );
}

/** 判断待ちで止まっているとき、ホームの最上部に理由と最優先の1件を出す（ほかの場所の帯は出さない） */
export function HomePause() {
  rev.value;
  const b = decisionsBlocking.value;
  if (!b.length) return null;
  const d = b[0];
  return (
    <div class="span-12 home-pause" role="status">
      <Pause aria-hidden="true" />
      <span class="hp-t"><b>判断待ちで停止中・{b.length}件</b><small class="sub ellipsis">最優先：{d.title}</small></span>
      <button class="btn sm gold" onClick={() => { decisionMinimized.value = false; openDecision.value = null; }}>回答する</button>
    </div>
  );
}

/** 続きから：最近使った機能（最大5件。ホームは除く） */
function ContinueRow() {
  const rec = uiPrefs.value.recent.filter((p) => p !== '/').slice(0, 5).map((p) => itemByPath(p)).filter(Boolean) as { path: string; label: string; icon: any }[];
  if (!rec.length) return null;
  return (
    <nav class="span-12 hm-cont" aria-label="続きから">
      <span class="lbl">続きから</span>
      {rec.map((it, i) => <a class={cls(i === 0 && 'first')} href={hrefOf(it.path)}><it.icon aria-hidden="true" />{it.label}</a>)}
    </nav>
  );
}

/** 重要な情報：収入源と借入（タップで詳細へ） */
function IncomeTiles() {
  rev.value;
  const g = game, s = g.s;
  const firms = g.firm ? g.firm.active().filter((f) => g.firm.playerShares(f) > 0 || g.firm.votePct(f) > 0.5) : [];
  const firmOp = firms.reduce((a, f) => a + metrics(f).op / 12, 0);
  const convOp = s.conv.stores.length && !s.conv.corp ? s.conv.chainHistory.slice(-20).reduce((a, r) => a + opProfit(r), 0) : 0;
  const solos = g.solo.st.biz.length, soloOp = g.solo.dailyEstimate() * 20;
  const es = g.estate.summary();
  const tiles: { k: string; label: string; v: number; sub: string; go: string; sign?: boolean }[] = [
    { k: 'stock', label: '株式の損益', v: g.investmentPL(), sub: `含み ${signedYen(Math.round(g.unrealized()))}・確定と配当を含む`, go: '/portfolio', sign: true },
    { k: 'biz', label: '事業の営業利益（月）', v: firmOp + convOp + soloOp, sub: firms.length || s.conv.stores.length || solos ? [firms.length && `会社 ${firms.length}社`, s.conv.stores.length && `コンビニ ${s.conv.stores.length}店`, solos && `個人事業 ${solos}件`].filter(Boolean).join('・') : 'まだ事業はありません（個人事業なら少額から）', go: firms.length ? '/firm' : s.conv.stores.length ? '/conv/dashboard' : '/solo', sign: true },
    { k: 'pay', label: '給与・役員報酬（月）', v: (g.career.st.job ? g.career.monthlyPay() * 0.8 : 0) + monthOf(['exec']), sub: g.career.st.job ? `${g.career.st.job.name ?? '勤務中'}` : '仕事に就いていません', go: '/career' },
    { k: 'div', label: '配当（直近1か月）', v: monthOf(['dividend']), sub: '税引前', go: '/dividend' },
    { k: 'rent', label: '不動産収入（月）', v: es.rentMonthly - es.expenseMonthly, sub: es.count ? `${es.count}件` : '物件はありません', go: '/estate', sign: true },
    { k: 'debt', label: '借入金', v: g.liabilities(), sub: g.liabilities() > 0 ? '不動産ローンなど' : '借入はありません', go: '/estate/loans' },
  ];
  return (
    <div class="home-tiles span-12">
      {tiles.map((t) => (
        <a class="home-tile" href={hrefOf(t.go)}>
          <span class="label">{t.label}</span>
          <b class={cls('num', t.sign ? tone(t.v) : t.k === 'debt' && t.v > 0 ? 'down' : '')}>{t.sign ? signedYen(Math.round(t.v)) : t.k === 'debt' && t.v > 0 ? `−${shortYen(t.v)}` : shortYen(Math.round(t.v))}</b>
          <small class="sub ellipsis">{t.sub}</small>
        </a>
      ))}
    </div>
  );
}

/** 対応が必要な事項（緊急→重要→予定の順。上位だけ表示し、残りは通知の一覧へ） */
export function ActionCenter() {
  rev.value;
  // 時間を止めている判断はホームの最上部と判断の画面に出すので、ここでは重ねて出さない
  const blockKeys = new Set(decisionsBlocking.value.map((d) => `decide:${d.key}`));
  const items = actionItems(game).filter((a) => !blockKeys.has(a.go));
  // スマホでは上位3件まで（残りは「ほかN件」から通知の一覧へ）
  const top = items.slice(0, isMobile.value ? 3 : 6);
  const urgent = items.filter((x) => x.level === 'urgent').length, imp = items.filter((x) => x.level === 'important').length;
  // 何もないときは1行だけ（ホームの上のほうを空けて、ショートカットを指の届く位置に）
  if (!top.length) return <p class="home-act-none small sub"><ListChecks />いま対応が必要な事項はありません。<a class="link" href={hrefOf('/inbox')}>通知の一覧</a></p>;
  // 緊急・重要がなく予定だけのときは1行にまとめる（押すと最初の予定へ）
  if (!urgent && !imp) return (
    <button class="home-act-none home-act-line small" onClick={() => openAction(items[0].go)}>
      <ListChecks /><span class="sub">予定 {items.length}件</span><span class="ellipsis">{items[0].text}</span><ChevronRight />
    </button>
  );
  return (
    <section class="panel span-12 home-act">
      <div class="panel-head"><h2><ListChecks />対応が必要な事項{urgent + imp > 0 && <span class="tag neg">{urgent ? `緊急 ${urgent}` : ''}{urgent && imp ? '・' : ''}{imp ? `重要 ${imp}` : ''}</span>}</h2><a class="link" href={hrefOf('/inbox')}>すべて・通知<ArrowRight /></a></div>
      <div class="panel-body">
        {top.length ? <ul class="act-list">{top.map((a) => (
          <li><button class={cls('act-item', a.level)} onClick={() => openAction(a.go)}>
            <span class="act-lv">{LEVEL_NAME[a.level]}</span><a.icon /><span class="act-t"><b>{a.text}</b>{a.sub && <small>{a.sub}</small>}</span><ChevronRight />
          </button></li>
        ))}</ul> : <p class="small sub">いま対応が必要な事項はありません。市場をながめるか、新しい投資先を探してみましょう。</p>}
        {items.length > top.length && <a class="btn sm block" style={{ marginTop: 8 }} href={hrefOf('/inbox')}>ほか{items.length - top.length}件を見る</a>}
      </div>
    </section>
  );
}

/** 経営中の企業（問題がある会社を先に・問題がなければ簡潔に） */
export function FirmsCard() {
  rev.value;
  const sim = game.firm;
  const fs = sim ? sim.active().filter((f) => !sim.parentOf(f)) : [];
  if (!fs.length && !game.s.conv.stores.length) return (
    <section class="panel">
      <div class="panel-head"><h2><Factory />経営中の企業</h2></div>
      <div class="panel-body stack" style={{ gap: 8 }}><p class="small sub">会社を作ると、売上・利益・資金の状況がここに出ます。</p><a class="btn sm" href={hrefOf('/firm/new')}><Rocket />会社を設立する</a></div>
    </section>
  );
  const rows = fs.map((f) => { const m = metrics(f); const bad = f.ap > 0 || (f.lossMonths ?? 0) >= 6 || f.approvals.length + f.decisions.length > 0; return { f, m, bad }; }).sort((a, b) => Number(b.bad) - Number(a.bad) || b.f.value - a.f.value);
  return (
    <section class="panel">
      <div class="panel-head"><h2><Factory />経営中の企業</h2><a class="link" href={hrefOf('/firm')}>企業一覧<ArrowRight /></a></div>
      <ul class="home-firms">
        {rows.slice(0, 5).map(({ f, m, bad }) => (
          <li><a href={hrefOf(`/firm/${f.id}`)}>
            <span class="hf-n"><b class="ellipsis">{f.name}</b><small class="sub">{f.listing.status === 'listed' ? '上場' : '非上場'}・現金 {shortYen(f.cash)}</small></span>
            <span class={cls('hf-st', f.ap > 0 ? 'neg' : bad ? 'warn' : 'ok')}>{f.ap > 0 ? '資金不足' : (f.lossMonths ?? 0) >= 6 ? '赤字続き' : bad ? '判断待ち' : '順調'}</span>
            <b class={cls('num', tone(m.op))}>{signedYen(Math.round(m.op / 12))}<small class="sub">/月</small></b>
          </a></li>
        ))}
        {game.s.conv.stores.length > 0 && !game.s.conv.corp && <li><a href={hrefOf('/conv/dashboard')}><span class="hf-n"><b>コンビニ（個人事業）</b><small class="sub">{game.s.conv.stores.length}店舗</small></span><span class="hf-st ok">運営中</span><b class="num">{shortYen(game.bizValue())}</b></a></li>}
      </ul>
    </section>
  );
}

/** 重要なニュース（重要度2以上を優先） */
export function ImportantNews() {
  rev.value;
  const s = game.s;
  const items = [...s.news.filter((n) => n.importance >= 2), ...s.news.filter((n) => n.importance < 2)].slice(0, 4);
  return (
    <section class="panel">
      <div class="panel-head"><h2><Newspaper />重要ニュース</h2><a class="link" href={hrefOf('/news')}>すべて<ArrowRight /></a></div>
      <NewsList items={items} />
    </section>
  );
}

/** はじめての案内：いまの状況から次にやることを3つまで示す（閉じられる） */
function Guide() {
  rev.value;
  if (settings.value.guideDone) return null;
  const g = game, s = g.s;
  const steps = [
    { done: Object.values(s.holdings).some((h) => h.shares > 0) || g.funds.assets() > 0, t: '株か投資信託を買ってみる', d: '迷ったら全世界株式のインデックスを少額から', go: '/funds' },
    { done: !!g.career.st.job, t: '仕事に就いて毎月の収入を作る', d: '未経験でも応募できる求人があります', go: '/career/jobs' },
    { done: (s.funds?.plans?.length ?? 0) > 0, t: '積立を設定して自動で投資する', d: '毎月決まった額を買い付けます', go: '/funds/plans' },
    { done: (g.firm?.st.firms.length ?? 0) > 0 || s.conv.stores.length > 0, t: CONV_ENABLED ? '事業を始める（会社かコンビニ）' : '事業を始める（会社を作る）', d: '資金に余裕ができたら。会社のお金と個人のお金は別です', go: '/firm/new' },
    { done: g.day > 40, t: '世界経済とニュースを見る', d: '金利・為替・景気が投資と経営に効きます', go: '/world' },
  ];
  const left = steps.filter((x) => !x.done);
  if (!left.length) return null;
  return (
    <section class="panel span-12 home-guide">
      <div class="panel-head"><h2><Sparkles />次にやること（{steps.length - left.length}/{steps.length}）</h2><button class="link" onClick={() => setSettings({ guideDone: true })}>案内を閉じる</button></div>
      <ol class="home-steps">{steps.map((x) => <li class={cls(x.done && 'done')}><a href={hrefOf(x.go)}><span class="hs-ck">{x.done ? <Check /> : null}</span><span><b>{x.t}</b><small class="sub">{x.d}</small></span>{!x.done && <ChevronRight />}</a></li>)}</ol>
      <p class="tiny sub" style={{ padding: '0 14px 12px' }}>決まった遊び方はありません。投資・経営・仕事・娯楽を自由に選んでください（案内はヘルプからもう一度表示できます）。</p>
    </section>
  );
}

/** おすすめの行動（v28）：いまの状況から、次に役立つ操作を最大3つ。乱数を使わず、公開されている自分の状況だけで決める */
function RecommendCard() {
  rev.value;
  const g = game, s = g.s;
  const total = Math.max(1, g.totalAssets());
  const held = Object.values(s.holdings).some((h) => h.shares > 0);
  const plans = s.funds?.plans?.length ?? 0;
  const dep = g.bank.depositTotal();
  const list: { t: string; why: string; go: string; icon: any }[] = [];
  if (!g.career.st.job && !(g.firm?.active().length)) list.push({ t: '仕事に就いて毎月の収入を作る', why: '給与は信用スコアとローンの審査にも効きます', go: '/career/jobs', icon: Briefcase });
  if (!held && g.funds.assets() < 1) list.push({ t: '株か投資信託を少額から買う', why: '迷ったら幅広く分散したインデックスから', go: '/funds', icon: CandlestickChart });
  if (!plans && s.cash > 300_000) list.push({ t: '積立を設定して自動で投資する', why: '毎月決まった額を買い付けます（いつでも止められます）', go: '/funds/plans', icon: TrendingUp });
  if (s.cash / total > 0.6 && s.cash > 3_000_000 && dep < s.cash * 0.2) list.push({ t: '使わない現金を定期預金に', why: `資産の${Math.round((s.cash / total) * 100)}%が現金です。利息が付きます`, go: '/bank/deposit', icon: Landmark });
  if (!(g.solo.st.biz.length) && !(g.firm?.st.firms.length) && s.cash > 200_000) list.push({ t: '小さな個人事業を始める', why: '少ない元手で毎日の収入を作れます', go: '/solo', icon: StoreIcon });
  if (g.day > 40 && !list.length) list.push({ t: '世界経済とニュースを確認する', why: '金利・為替・景気が投資と経営に効きます', go: '/hub/world', icon: Globe });
  const top = list.slice(0, 3);
  if (!top.length) return null;
  return (
    <section class="panel home-reco">
      <div class="panel-head"><h2><Sparkles />おすすめの行動</h2><a class="link" href={hrefOf('/advisor')}>アドバイザー<ArrowRight /></a></div>
      <ul class="act-list">{top.map((x) => (
        <li><a class="act-item normal" href={hrefOf(x.go)}><x.icon /><span class="act-t"><b>{x.t}</b><small>{x.why}</small></span><ChevronRight /></a></li>
      ))}</ul>
    </section>
  );
}

/** ホームに並べるカード。プレイヤーが表示・非表示と順番を変えられる */
const CARDS: { id: string; label: string; wide?: boolean; el: () => preact.JSX.Element | null; /** v33：人生モードのときだけ */ only?: () => boolean }[] = [
  { id: 'actions', label: '対応が必要な事項', wide: true, el: () => <ActionCenter /> },
  { id: 'shortcuts', label: 'ショートカット（お気に入りの機能）', wide: true, el: () => <Favorites title="ショートカット" compact /> },
  { id: 'reco', label: 'おすすめの行動', el: () => <RecommendCard /> },
  { id: 'income', label: '収入・借入のまとめ', wide: true, el: () => <IncomeTiles /> },
  { id: 'assets', label: '資産推移と資産構成', wide: true, el: () => <Hero compact /> },
  { id: 'firms', label: '経営中の企業', el: () => <FirmsCard /> },
  { id: 'advisor', label: 'アドバイザーからの提案', el: () => <AdvisorCard /> },
  { id: 'holdings', label: '保有銘柄', el: () => <Holdings /> },
  { id: 'news', label: '重要ニュース', el: () => <ImportantNews /> },
  { id: 'sources', label: '収益源（直近1か月）', el: () => <IncomeSources /> },
  { id: 'world', label: '世界経済', el: () => <WorldCard /> },
  { id: 'biz', label: '事業ごとの状況', wide: true, el: () => <BizCards /> },
  { id: 'movers', label: '市場指数と注目銘柄', wide: true, el: () => <Movers /> },
  { id: 'economy', label: '国内の経済状況', el: () => <EconomyPanel /> },
  { id: 'recent', label: '最近の取引', el: () => <RecentActivity limit={7} /> },
  { id: 'recentf', label: '最近使った機能', wide: true, el: () => <RecentFeatures n={8} /> },
];
const DEFAULT_HIDDEN = ['biz', 'movers', 'economy', 'recent', 'sources'];
function layout() {
  const h = settings.value.home;
  // 保存した並びにない新しいカード（v28 のショートカットなど）は、最初の並びでの位置に差し込む
  const order = (h?.order ?? []).filter((id) => CARDS.some((c) => c.id === id));
  CARDS.forEach((c, i) => {
    if (order.includes(c.id)) return;
    const prev = CARDS.slice(0, i).reverse().find((x) => order.includes(x.id));
    order.splice(prev ? order.indexOf(prev.id) + 1 : 0, 0, c.id);
  });
  return { order, hidden: h?.hidden ?? DEFAULT_HIDDEN };
}

function EditHome({ onClose }: { onClose: () => void }) {
  rev.value;
  // 下書き：「保存」まではホームを変えない。「キャンセル」で元のまま閉じる。「既定に戻す」は下書きを最初の並びにするだけ（セーブデータには触れない）
  const init = layout();
  const [order, setOrder] = useState<string[]>(init.order);
  const [hidden, setHidden] = useState<string[]>(init.hidden);
  const move = (i: number, d: number) => { const o = [...order]; const j = i + d; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; setOrder(o); };
  const toggle = (id: string) => setHidden(hidden.includes(id) ? hidden.filter((x) => x !== id) : [...hidden, id]);
  const reset = () => { setOrder(CARDS.map((c) => c.id)); setHidden([...DEFAULT_HIDDEN]); };
  const save = () => { setSettings({ home: { order, hidden } }); onClose(); };
  return (
    <Modal title="ホームの表示を編集" onClose={onClose}>
      <p class="small sub" style={{ marginBottom: 8 }}>表示するカードと順番を選んで「保存」を押してください。最上部の「純資産・期間の変化・増減要因」はいつも表示します。ショートカットの中身は、カードの「追加」「並べ替え」か各画面の ☆ で変えられます。</p>
      <div class="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}><span class="small">表示の詳しさ</span><ModeSwitch /></div>
      <ul class="home-edit">
        {order.map((id, i) => {
          const c = CARDS.find((x) => x.id === id)!;
          if (c.only && !c.only()) return null;
          return (
            <li class={cls(hidden.includes(id) && 'off')}>
              <Toggle checked={!hidden.includes(id)} onChange={() => toggle(id)} label={`${c.label}を表示`} />
              <span>{c.label}</span>
              <button class="btn sm ghost" aria-label={`${c.label}を上へ`} disabled={i === 0} onClick={() => move(i, -1)}><ChevronUp /></button>
              <button class="btn sm ghost" aria-label={`${c.label}を下へ`} disabled={i === order.length - 1} onClick={() => move(i, 1)}><ChevronDown /></button>
            </li>
          );
        })}
      </ul>
      <div class="home-edit-foot">
        <button class="btn sm ghost" onClick={reset} title="カードの並びと表示だけを最初の状態にします（セーブデータは消えません）">既定に戻す</button>
        <span class="right"><button class="btn" onClick={onClose}>キャンセル</button><button class="btn gold" onClick={save}>保存</button></span>
      </div>
    </Modal>
  );
}

export function Dashboard() {
  rev.value;
  const [edit, setEdit] = useState(false);
  const { order, hidden } = layout();
  const shown = order.filter((id) => !hidden.includes(id)).map((id) => CARDS.find((c) => c.id === id)!).filter((c) => !c.only || c.only());
  return (
    <div class="stack dash home">
      <div class="page-head home-head">
        <div><h1>ホーム</h1></div>
        <button class="btn sm ghost" onClick={() => setEdit(true)}><SlidersHorizontal />表示を編集</button>
      </div>
      <div class="grid g-12">
        <HomePause />
        <HomeTop />
        <ContinueRow />
        {/* はじめての案内は、ショートカットの下（ショートカットを隠しているときは最初のカードの下） */}
        {shown.map((c, i) => <>{<div class={c.wide ? 'span-12' : 'span-6'}>{c.el()}</div>}{(c.id === 'shortcuts' || (i === 0 && !shown.some((x) => x.id === 'shortcuts'))) && <Guide />}</>)}
        {!shown.length && <Guide />}
      </div>
      {edit && <EditHome onClose={() => setEdit(false)} />}
    </div>
  );
}

export { SECTOR_MAP };
