import { useRef, useState } from 'preact/hooks';
import { AdvisorCard } from './advisor';
import { Activity, AlertTriangle, ArrowRight, Briefcase, CalendarClock, ChevronLeft, ChevronRight, CandlestickChart, Dices, Gauge, Gift, Globe, Landmark, ListChecks, Newspaper, Receipt, Rocket, Sparkles, Store as StoreIcon, TrendingUp, Wallet, Building, Ticket, Flag } from 'lucide-preact';
import { CYCLES, SECTOR_MAP, START_CASH } from '../../engine/data';
import { REASON_NAME } from '../../engine/corporate';
import { INCOME_CATS, LEDGER_CAT_NAME, type LedgerCat } from '../../engine/ledger';
import { goldAsk } from '../../engine/gold';
import { dayChange, marketIndex } from '../../engine/market';
import type { CycleState } from '../../engine/types';
import { game, hrefOf, navigate, rev, settings } from '../store';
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
  const intl = [{ name: 'AFR（アルメリアの金融政策）', day: A.nextMeeting, fc: A.consensus === null ? '' : `予想 ${A.consensus === 0 ? '据え置き' : (A.consensus > 0 ? '+' : '') + A.consensus.toFixed(2) + '%'}・` }];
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
        <div><div class="label">アルム円</div><div class="value">{A.fx.toFixed(2)}<span class={cls('tiny', tone(A.fx - A.fxPrev))}> {pct(A.fx / A.fxPrev - 1)}</span></div></div>
        <div><div class="label">アルメリア政策金利</div><div class="value">{A.rate.toFixed(2)}%</div></div>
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
      <button class="biz-card store" onClick={() => navigate('/conv')}>
        <span class="k"><StoreIcon />コンビニ経営</span>
        {c.stores.length ? <>
          <span class={cls('v', tone(lastNet))}>{signedYen(Math.round(lastNet))}<span class="tiny sub"> /前日</span></span>
          <span class="s">{c.stores.length}店舗（店長運営 {auto}）・評価額 {shortYen(game.bizValue())}</span>
        </> : <>
          <span class="v">未出店</span>
          <span class="s">店長に任せれば毎日自動で稼ぐ事業に</span>
        </>}
      </button>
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
function Hero() {
  rev.value;
  const g = game;
  const s = g.s;
  const [range, setRange] = useState('3m');
  const [view, setView] = useState<'total' | 'stack' | MixKey>(() => { try { return (localStorage.getItem('meridian.dashView') as any) || 'total'; } catch { return 'total'; } });
  const pickView = (v: typeof view) => { setView(v); try { localStorage.setItem('meridian.dashView', v); } catch { /* 保存できなくても表示は切り替える */ } };
  const total = g.totalAssets();
  const hist = s.assetHistory;
  const prevDay = hist.length > 1 ? hist[hist.length - 2].v : START_CASH;
  const n = RANGES.find((r) => r.k === range)!.n;
  const live = [...hist, { t: hist[hist.length - 1].t + 1, v: total }];
  const shown = n ? live.slice(-n - 1) : live;
  const base = shown[0]?.v || START_CASH;
  const dDay = total - prevDay, dRange = total - base, dStart = total / START_CASH - 1;
  const parts = [
    { label: '現金', value: s.cash, color: '#7d8aa0' },
    { label: '株式', value: g.stockValue(), color: 'var(--gold)' },
    { label: '投資信託', value: g.funds ? g.funds.assets() : 0, color: '#4fc4b4' },
    { label: '国債', value: g.bondValue(), color: '#5b8def' },
    { label: '金', value: g.goldValue(), color: '#e8c547' },
    { label: 'コンビニ', value: Math.max(0, g.bizValue()), color: '#f2a65a' },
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
    <section class="panel hero-panel span-12">
      <div class="hero-top">
        <div class="hero-total">
          <span class="label">純資産（資産 − 負債）</span>
          <span class="value" title={yen(total)}><CountUp value={total} format={(v) => (isMobile.value ? fitYen(v, 1e11) : yen(v))} /></span>
          <div class="hero-deltas">
            <span class={tone(dDay)}>前日比 {signedYen(dDay)}（{pct(prevDay ? dDay / prevDay : 0)}）</span>
            <span class={tone(dRange)}>{RANGES.find((r) => r.k === range)!.l}で {signedYen(dRange)}</span>
            <span class={tone(dStart)}>開始から {pct(dStart, 1)}</span>
          </div>
          {g.liabilities() > 0 && <div class="hero-debt small">資産 {yen(Math.round(g.grossAssets()))}　負債 <b class="down">−{yen(Math.round(g.liabilities()))}</b></div>}
        </div>
        <div class="hero-mix" aria-label="資産の内訳">
          <div class="mix-bar">{parts.map((p) => <i style={{ width: `${(p.value / sum) * 100}%`, background: p.color }} title={`${p.label} ${yen(Math.round(p.value))}`} />)}</div>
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
        <span class="tiny sub">{view === 'total' ? <><span class="gold">━</span> 総資産　<span style={{ color: '#5b8def' }}>━</span> 総合指数</> : view === 'stack' ? <>分類ごとの積み上げ　<span style={{ color: '#fff' }}>━</span> 純資産（負債を引いた額）</> : <>{MIX_CATS.find((c) => c.k === view)!.label}の評価額{mixNow ? `：${yen(mixNow[view as MixKey])}` : ''}</>}</span>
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
  if (afr.nextMeeting - day >= 0 && afr.nextMeeting - day <= 5) items.push({ tone: 'neu', icon: Globe, text: 'AFR（アルメリアの金融政策）', sub: `あと${afr.nextMeeting - day}日${afr.consensus !== null ? `・予想 ${afr.consensus === 0 ? '据え置き' : (afr.consensus > 0 ? '+' : '') + afr.consensus.toFixed(2) + '%'}` : ''}・為替と株価が大きく動きやすい`, go: '/world/country/armelia' });
  if (game.wx.w.tension > 0.6) items.push({ tone: 'neg', icon: Globe, text: '地政学リスクが高まっています', sub: '原油・金・円が動きやすい局面です', go: '/world' });
  for (const i of s.ipos) if (i.status === 'upcoming') items.push({ tone: i.app ? 'neu' : 'gold', icon: Rocket, text: `${i.company.name}のIPO${i.app ? 'に申込済み' : '・申込受付中'}`, sub: `公募 ${i.offer.toLocaleString()}円・上場まであと${i.listDay - day}日`, go: '/market' });
  if (s.conv.arrears > 0) items.push({ tone: 'neg', icon: AlertTriangle, text: 'コンビニの経費が未払いです', sub: `未払金 ${yen(Math.round(s.conv.arrears))}・入金されると自動で支払います`, go: '/conv/stores' });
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
    <section class="panel span-12 brief">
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
function Holdings() {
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
function WorldCard() {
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

export function Dashboard() {
  rev.value;
  const s = game.s;
  return (
    <div class="stack dash">
      <div class="page-head">
        <div><h1>ダッシュボード</h1><p>{dayLabel(game.day)}（{gameDate(game.day).wd}）・{CYCLES[s.economy.state].name}・開始から{elapsedLabel(game.day)}</p></div>
        <div class="row"><button class="btn sm" onClick={() => navigate('/market')}><Activity />取引する</button><button class="btn sm gold" onClick={() => navigate('/casino')}>カジノへ</button></div>
      </div>
      <div class="grid g-12">
        <Hero />
        <Briefing />
        <div class="span-12"><AdvisorCard /></div>
        <div class="span-12"><BizCards /></div>
        <div class="span-6"><Holdings /></div>
        <div class="span-6"><IncomeSources /></div>
        <div class="span-12"><Movers /></div>
        <div class="span-12"><WorldCard /></div>
        <div class="span-4"><EconomyPanel /></div>
        <section class="panel span-4">
          <div class="panel-head"><h2><Newspaper />最新経済ニュース</h2><a class="link" href={hrefOf('/news')}>すべて<ArrowRight /></a></div>
          <NewsList items={s.news.slice(0, 4)} />
        </section>
        <div class="span-4"><RecentActivity limit={7} /></div>
      </div>
    </div>
  );
}

export { SECTOR_MAP };
