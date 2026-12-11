// プレミアムのデザイン（v26.3）のホームの上部：総資産・本日の損益・市場トレンド・世界経済・保有事業・入口・市場ニュース。
// 値はすべていまのゲームの状態から読む（見本の画像の数字は使わない）。状態は変えない
import { useState } from 'preact/hooks';
import { BarChart3, Building2, CandlestickChart, ChevronRight, Factory, Globe, Info, MessagesSquare, Newspaper, Percent, TrendingUp, Activity, ArrowUpDown, Users, Coins, Rocket } from 'lucide-preact';
import { CYCLES, START_CASH } from '../../engine/data';
import { marketIndex } from '../../engine/market';
import { metrics } from '../../engine/firm/model';
import { game, hrefOf, rev } from '../store';
import { CountUp, isMobile } from '../components/common';
import { cls, fitYen, pct, shortYen, signedYen, tone, yen } from '../format';
import { KIND, ago } from '../pages/News';
import { AreaChart, LaurelSide, Skyline } from './Chrome';

/** 総資産（純資産）と本日の損益 */
export function PmTotals() {
  rev.value;
  const g = game, s = g.s;
  const total = g.totalAssets();
  const hist = s.assetHistory;
  const prev = hist.length > 1 ? hist[hist.length - 2].v : (s.startCash ?? START_CASH);
  const d = total - prev;
  const r = prev ? d / prev : 0;
  return (
    <div class="pm-totals">
      <section class="pm-card pm-total">
        <LaurelSide />
        <div class="pm-total-in">
          <h2 class="pm-h"><BarChart3 />総資産<span class="pm-h-note" title="資産から負債を引いた額（純資産）"><Info /></span></h2>
          <b class="pm-big num" title={yen(total)}><CountUp value={total} format={(v) => (isMobile.value ? fitYen(v, 1e10) : yen(v))} /></b>
          <span class={cls('num pm-delta', tone(d), d > 0 ? 'sign-up' : d < 0 ? 'sign-down' : '')}>{signedYen(d)}（{pct(r)}）</span>
        </div>
        <LaurelSide flip />
      </section>
      <a class={cls('pm-card pm-today', d < 0 && 'neg')} href={hrefOf('/history')}>
        <h2 class="pm-h"><ArrowUpDown />本日の損益</h2>
        <b class={cls('num pm-mid', tone(d))}>{signedYen(d)}</b>
        <span class={cls('num small', tone(d))}>（{pct(r)}）</span>
      </a>
    </div>
  );
}

const RANGES = [{ k: 20, l: '1か月' }, { k: 60, l: '3か月' }, { k: 240, l: '1年' }] as const;

/** 市場トレンド（MERIDIAN総合指数の推移） */
function PmTrend() {
  rev.value;
  const [n, setN] = useState<number>(60);
  const s = game.s;
  const idx = marketIndex(s);
  const ih = s.indexHistory;
  const prev = ih.length > 1 ? ih[ih.length - 2].v : idx;
  const data = ih.slice(-n).map((x) => x.v).concat(idx);
  const span = data.length - 1;
  return (
    <section class="pm-card pm-trend">
      <div class="pm-card-h">
        <h2 class="pm-h"><TrendingUp />市場トレンド</h2>
        <div class="pm-seg" role="group" aria-label="期間">{RANGES.map((r) => <button class={cls(n === r.k && 'on')} aria-pressed={n === r.k} onClick={() => setN(r.k)}>{r.l}</button>)}</div>
      </div>
      <div class="pm-trend-v">
        <span class="tiny sub">MERIDIAN総合指数</span>
        <b class="num">{idx.toFixed(2)}</b>
        <span class={cls('num small', tone(idx - prev), idx > prev ? 'sign-up' : idx < prev ? 'sign-down' : '')}>{idx - prev >= 0 ? '+' : ''}{(idx - prev).toFixed(2)}（{pct(prev ? idx / prev - 1 : 0)}）</span>
      </div>
      <AreaChart data={data} h={140} labels={span >= 4 ? [`${span}日前`, `${Math.round(span / 2)}日前`, '本日'] : undefined} />
    </section>
  );
}

/** 世界経済の概況 */
function PmWorld() {
  rev.value;
  const st = game.wx.worldStats();
  const cyc = CYCLES[game.s.economy.state];
  const rows: [any, string, string, string][] = [
    [Globe, '世界経済成長率', `${st.growth >= 0 ? '+' : ''}${st.growth.toFixed(1)}%`, tone(st.growth - 1)],
    [BarChart3, 'インフレ率', `${st.infl.toFixed(1)}%`, st.infl > 4 ? 'down' : ''],
    [Percent, '政策金利（世界平均）', `${st.rate.toFixed(2)}%`, ''],
    [Activity, '国内の景気', cyc.name, cyc.tone === 'pos' ? 'up' : cyc.tone === 'neg' ? 'down' : ''],
  ];
  return (
    <a class="pm-card pm-world" href={hrefOf('/world')}>
      <div class="pm-card-h"><h2 class="pm-h"><Globe />世界経済の概況</h2><ChevronRight class="pm-chev" /></div>
      <ul>
        {rows.map(([I, l, v, t]) => <li><I class="pm-li-i" /><span>{l}</span><b class={cls('num', t)}>{v}</b></li>)}
      </ul>
    </a>
  );
}

/** 保有事業の概要（自分が経営する会社の合計） */
function PmBiz() {
  rev.value;
  const sim = game.firm;
  const fs = sim ? sim.active().filter((f) => !sim.parentOf(f) && (sim.playerShares(f) > 0 || sim.votePct(f) > 0.5)) : [];
  const head = (
    <div class="pm-card-h"><h2 class="pm-h"><Building2 />保有事業の概要</h2><a class="pm-more" href={hrefOf('/firm')}>保有事業：{fs.length}社<ChevronRight /></a></div>
  );
  if (!fs.length) return (
    <section class="pm-card pm-biz">
      {head}
      <div class="pm-biz-b">
        <div class="pm-biz-img"><Skyline /></div>
        <div class="pm-biz-empty"><p class="small sub">会社を作ると、企業価値・営業利益・従業員数の合計がここに出ます。</p><a class="btn sm gold" href={hrefOf('/firm/new')}><Rocket />会社を設立する</a></div>
      </div>
    </section>
  );
  const value = fs.reduce((a, f) => a + f.value, 0);
  const ms = fs.map((f) => metrics(f));
  const op = ms.reduce((a, m) => a + m.op, 0);
  const rv = ms.reduce((a, m) => a + m.rev, 0);
  const emp = fs.reduce((a, f) => a + f.emp, 0);
  return (
    <section class="pm-card pm-biz">
      {head}
      <div class="pm-biz-b">
        <div class="pm-biz-img"><Skyline /></div>
        <div class="pm-biz-k"><span class="label"><Coins />企業価値（合計）</span><b class="num">{shortYen(Math.round(value))}</b><small class="sub">推定・会社全体</small></div>
        <div class="pm-biz-k"><span class="label"><BarChart3 />年間営業利益</span><b class={cls('num', tone(op))}>{signedYen(Math.round(op))}</b><small class={cls('num', tone(op))}>利益率 {rv > 0 ? `${((op / rv) * 100).toFixed(1)}%` : '—'}</small></div>
        <div class="pm-biz-k"><span class="label"><Users />従業員数（合計）</span><b class="num">{Math.round(emp).toLocaleString()}<small> 人</small></b></div>
      </div>
    </section>
  );
}

/** 主な画面への入口 */
function PmQuick() {
  rev.value;
  const unread = game.advisor.unread();
  const items = [
    { k: 'stock', icon: CandlestickChart, t: '株式', d: '株式の売買・分析', go: '/stocks' },
    { k: 'biz', icon: Factory, t: '事業', d: '会社の経営・投資', go: '/firm' },
    { k: 'world', icon: Globe, t: '世界', d: '世界経済・指標', go: '/world' },
    { k: 'adv', icon: MessagesSquare, t: 'アドバイザー', d: '戦略の相談・提案', go: '/advisor', badge: unread },
  ];
  return (
    <nav class="pm-quick" aria-label="主な画面">
      {items.map((it) => (
        <a class={cls('pm-q', `pm-q-${it.k}`)} href={hrefOf(it.go)}>
          <it.icon class="pm-q-i" />
          <b>{it.t}</b>
          <small>{it.d}<ChevronRight /></small>
          {!!it.badge && <span class="pm-q-badge" aria-label={`未読 ${it.badge}件`}>{it.badge}</span>}
        </a>
      ))}
    </nav>
  );
}

/** 市場ニュース（重要なものから3件） */
function PmNews() {
  rev.value;
  const s = game.s;
  const items = [...s.news.filter((n) => n.importance >= 2), ...s.news.filter((n) => n.importance < 2)].slice(0, 3);
  return (
    <section class="pm-card pm-news">
      <div class="pm-card-h"><h2 class="pm-h"><Newspaper />市場ニュース</h2><a class="pm-more" href={hrefOf('/news')}>最新の経済・市場ニュース<ChevronRight /></a></div>
      {items.length === 0 ? <p class="small sub" style={{ padding: '4px 2px' }}>まだニュースはありません。</p> : (
        <ul>
          {items.map((n) => (
            <li><a href={hrefOf('/news')}>
              <span class={cls('pm-tag', `k-${n.kind}`, n.tone === 'neg' && 'neg')}>{KIND[n.kind]}</span>
              <span class="pm-news-t">{n.title}</span>
              <span class="num tiny sub">{ago(n.day, game.day)}</span>
            </a></li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** ホームの上部（プレミアム） */
export function PremiumHomeTop() {
  return (
    <div class="pm-home span-12">
      <PmTotals />
      <div class="pm-two"><PmTrend /><PmWorld /></div>
      <PmBiz />
      <PmQuick />
      <PmNews />
    </div>
  );
}
