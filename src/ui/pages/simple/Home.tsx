// シンプル表示のホーム（v43）：総資産を大きく → 対応が必要な事項 → 4つのメインアクション → 最初にやってみよう → 今日のニュース3件。
// 数字はスタンダード表示と同じ関数（assetChange・game の集計）から出す。詳しいグラフ・内訳は「詳しく見る」で開いたときだけ描く
import { useState } from 'preact/hooks';
import { ArrowRight, Briefcase, CandlestickChart, Check, ChevronDown, ChevronRight, ChevronUp, Dices, Factory, Flag, LayoutGrid, Newspaper, Sparkles, Ticket, Wallet, X } from 'lucide-preact';
import { game, hrefOf, navigate, rev } from '../../store';
import { cls, fitYen, pct, shortYen, signedYen, tone, yen } from '../../format';
import { CountUp, isMobile } from '../../components/common';
import { Sheet } from '../../components/Launcher';
import { ActionCenter, HomePause, HomeSpark, Hero, assetChange } from '../Dashboard';
import { NewsList } from '../News';
import { pickNews } from '../../simpleSummary';
import type { StarterKey } from '../../display';
import { play } from '../../../audio/sounds';

function AssetHero() {
  rev.value;
  const g = game, s = g.s;
  const ch = assetChange(1);
  const [open, setOpen] = useState(false);
  const debt = g.liabilities();
  const live = [...s.assetHistory.slice(-21).map((x) => x.v), ch.total];
  const pctv = ch.base ? ch.delta / Math.abs(ch.base) : 0;
  const arrow = ch.delta > 0 ? '▲' : ch.delta < 0 ? '▼' : '±';
  return (
    <section class="panel sp-hero" aria-label="総資産">
      <div class="sp-hero-main">
        <span class="sp-label">総資産<small class="sub">（借入を差し引いた純資産）</small></span>
        <b class="sp-total num" title={yen(Math.round(ch.total))}><CountUp value={ch.total} format={(v) => (isMobile.value ? fitYen(v, 1e10) : yen(v))} /></b>
        <span class={cls('sp-delta num', tone(ch.delta))}>
          <span aria-hidden="true">{arrow}</span> {signedYen(ch.delta)}（{pct(pctv)}）<span class="sub">前日比</span>
        </span>
      </div>
      <dl class="sp-hero-kv">
        <div><dt>現金</dt><dd class="num" title={yen(s.cash)}>{fitYen(s.cash, 1e9)}</dd></div>
        {s.reservedCash > 0 && <div><dt>注文で拘束中</dt><dd class="num">{shortYen(Math.round(s.reservedCash))}</dd></div>}
        {debt > 0 && <div><dt>借入</dt><dd class="num down">−{shortYen(Math.round(debt))}</dd></div>}
      </dl>
      <HomeSpark data={live} />
      <span class="tiny sub">直近{live.length - 1}日の推移</span>
      <div class="sp-hero-act">
        <button class="btn" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? <ChevronUp /> : <ChevronDown />}{open ? '閉じる' : '詳しく見る'}</button>
        <a class="btn" href={hrefOf('/hub/assets')}><Wallet />資産の詳細</a>
      </div>
      {/* 詳しいグラフ・内訳は開いたときだけ描く（閉じている間はチャートを作らない） */}
      {open && <div class="sp-hero-more"><Hero compact /></div>}
    </section>
  );
}

const ACTIONS = [
  { k: 'invest', label: '投資する', sub: '株・投資信託・積立', icon: CandlestickChart, go: '/hub/invest' },
  { k: 'biz', label: '事業をする', sub: '会社・個人事業・仕事', icon: Factory, go: '/hub/biz' },
  { k: 'play', label: '遊ぶ', sub: 'カジノ・宝くじ・競馬', icon: Dices, go: '' },
  { k: 'assets', label: '資産を管理する', sub: '保有資産・銀行・配当', icon: Briefcase, go: '/hub/assets' },
];

function MainActions() {
  const [play2, setPlay] = useState(false);
  return (
    <nav class="sp-actions" aria-label="メインアクション">
      {ACTIONS.map((a) => (
        <a class="sp-action" href={a.go ? hrefOf(a.go) : hrefOf('/hub/other')} onClick={(e) => { e.preventDefault(); play('ui.click'); if (a.go) navigate(a.go); else setPlay(true); }} aria-haspopup={a.go ? undefined : 'dialog'}>
          <span class="sp-action-ico" aria-hidden="true"><a.icon /></span>
          <span class="sp-action-t"><b>{a.label}</b><small class="sub">{a.sub}</small></span>
        </a>
      ))}
      {play2 && <PlaySheet onClose={() => setPlay(false)} />}
    </nav>
  );
}

/** 「遊ぶ」：3つの娯楽を選ぶ（賭けは各画面で。ここでは何も賭けない） */
function PlaySheet({ onClose }: { onClose: () => void }) {
  const xs = [
    { go: '/casino', icon: Dices, t: 'カジノ', d: 'ルーレット・スロット・ブラックジャックなど' },
    { go: '/lottery', icon: Ticket, t: '宝くじ', d: 'ジャンボ・ロト・ナンバーズ・スクラッチ' },
    { go: '/racing', icon: Flag, t: '競馬', d: '出馬表を見て馬券を買い、レースを観る' },
  ];
  return (
    <Sheet label="遊ぶ" title="遊ぶ" onClose={onClose}>
      <ul class="sp-list">
        {xs.map((x) => (
          <li><a class="sp-row" href={hrefOf(x.go)} onClick={(e) => { e.preventDefault(); onClose(); navigate(x.go); }}>
            <x.icon aria-hidden="true" /><span class="grow"><b>{x.t}</b><small class="sub">{x.d}</small></span><ChevronRight aria-hidden="true" />
          </a></li>
        ))}
      </ul>
      <p class="tiny sub" style={{ marginTop: 8 }}>ゲーム内の仮想のお金だけを使います。確率と配当は資産や過去の結果で変わりません。</p>
    </Sheet>
  );
}

/** 最初にやってみよう：5つの操作への入口（押すと画面へ移るだけで、注文・取引は自動で行わない） */
function Starter() {
  rev.value;
  const g = game, s = g.s;
  const ui = s.ui ?? {};
  if (ui.starterOff) return null;
  const tried = ui.tried ?? [];
  const held = Object.values(s.holdings).some((h) => h.shares > 0) || s.trades.some((t) => t.side === 'buy');
  const steps: { k: StarterKey; t: string; d: string; go: string; done: boolean }[] = [
    { k: 'search', t: '気になる会社を探す', d: '名前・業種で銘柄を探します', go: '/stocks/search', done: tried.includes('search') },
    { k: 'chart', t: '株価チャートを見る', d: '銘柄を開くと値動きが見られます', go: '/stocks/search', done: tried.includes('chart') },
    { k: 'buy', t: '株を購入してみる', d: '銘柄の画面の「買う」から。確認してから注文します', go: '/stocks/search', done: held },
    { k: 'assets', t: '保有資産を確認する', d: '持っている株と損益を見ます', go: '/portfolio', done: tried.includes('assets') },
    { k: 'time', t: 'ゲーム内の時間を進める', d: '上の ▶ や「翌月」で時間が進みます', go: '', done: g.day > (ui.d0 ?? 0) },
  ];
  const n = steps.filter((x) => x.done).length;
  const close = () => { s.ui = { ...ui, starterOff: true }; rev.value++; };
  return (
    <section class="panel sp-starter" aria-label="最初にやってみよう">
      <div class="panel-head">
        <h2><Sparkles aria-hidden="true" />最初にやってみよう<span class="sub small">（{n}/{steps.length}）</span></h2>
        <button class="icon-btn" onClick={close} aria-label="最初にやってみようを閉じる（設定からもう一度表示できます）" title="閉じる"><X /></button>
      </div>
      <ol class="sp-steps">
        {steps.map((x) => {
          const body = <><span class={cls('sp-ck', x.done && 'on')} aria-hidden="true">{x.done && <Check />}</span><span class="grow"><b>{x.t}</b><small class="sub">{x.d}</small></span>{x.go && <ChevronRight aria-hidden="true" />}</>;
          return <li class={cls(x.done && 'done')}>{x.go ? <a href={hrefOf(x.go)} aria-label={`${x.t}${x.done ? '（済み）' : ''}`}>{body}</a> : <div class="sp-step-static" aria-label={`${x.t}${x.done ? '（済み）' : ''}`}>{body}</div>}</li>;
        })}
      </ol>
      <p class="tiny sub sp-starter-note">決まった順番はありません。閉じても「設定 → 画面スタイル」から再表示できます。</p>
    </section>
  );
}

function TodayNews() {
  rev.value;
  const s = game.s;
  const held = new Set(Object.entries(s.holdings).filter(([, h]) => h.shares > 0).map(([k]) => k));
  const items = pickNews(s.news, held, 3);
  return (
    <section class="panel sp-news">
      <div class="panel-head"><h2><Newspaper aria-hidden="true" />今日のニュース</h2><a class="link" href={hrefOf('/news')}>ニュース一覧<ArrowRight aria-hidden="true" /></a></div>
      {items.length ? <NewsList items={items} compact /> : <p class="panel-body small sub">まだニュースはありません。時間を進めると届きます。</p>}
    </section>
  );
}

export function SimpleHome() {
  rev.value;
  return (
    <div class="stack sp-home">
      <h1 class="sr">ホーム</h1>
      <HomePause />
      <AssetHero />
      <ActionCenter />
      <MainActions />
      <Starter />
      <TodayNews />
      <div class="sp-foot">
        <a class="btn ghost" href={hrefOf('/more')}><LayoutGrid />すべての機能</a>
      </div>
    </div>
  );
}
