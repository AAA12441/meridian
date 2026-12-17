import { useState, useRef, useEffect } from 'preact/hooks';
import { NationRoot } from './nation/NationRoot';
import {
  LayoutDashboard, CandlestickChart, Layers, Briefcase, Newspaper, Dices, CircleDot, Cherry, Trophy, History, Settings as Cog,
  Pause, Play, Spade, Club, Dice5, Menu, Crown, Store as StoreIcon, ShoppingBasket, Boxes, Users, Wrench, Building2, PieChart,
  Landmark, Diamond, ArrowUpDown, Building, Ticket, Flag, CalendarDays, PiggyBank, BriefcaseBusiness, GraduationCap,
  Search, Receipt, Laptop, BookOpen, Network, Award, Globe, Coins, Gem, Repeat, GitCompare, Wallet, ChevronRight, ChevronDown, MessagesSquare,
} from 'lucide-preact';
import { RANKS } from '../engine/data';
import { SPEEDS, type GameSpeed } from '../engine/types';
import { CYCLES } from '../engine/data';
import { decisionsBlocking, skipProgress, skipToNextMonth, skipTo, skipLabel } from './store';
import { LifeApp, LifeFrozen, frozenAllowed } from './pages/life';
import { ChildApp, childAllowed } from './pages/life/child';
import { startCasinoSession } from './casinoSession';
import { game, rev, lifePhase, route, navigate, hrefOf, settings, setSettings, toasts, dismissToast, rankUp, bankrupt, newGame, tabInactive } from './store';
import { CountUp, Modal, isMobile } from './components/common';
import { cls, elapsedLabel, gameDate, signedYen, tone, yen, shortYen, fitYen } from './format';
import { sfx } from './sfx';
import { MuteButton, TitleScreen } from './components/audio';
import { DecisionHost } from './components/Decision';
import { ChatDock } from './chat/Dock';
import { StartPicker, RealWorldNotice } from './components/SaveSlots';
import { Dashboard } from './pages/Dashboard';
import { AdvisorApp } from './pages/advisor';
import { Market } from './pages/Market';
import { StockDetail } from './pages/StockDetail';
import { CasinoStats } from './pages/CasinoStats';
import { EtfDetail, EtfList } from './pages/stocks/Etf';
import { LogoGallery, LStockDetail, StockCountries, StockInds, StockIpo, StockRank, StockScreener, StockSearch, StocksHub } from './pages/stocks/Stocks';
import { Sectors } from './pages/Sectors';
import { Bonds } from './pages/Bonds';
import { CalendarPage } from './pages/Calendar';
import { EstateApp } from './pages/estate';
import { LotteryApp } from './pages/lottery';
import { RacingApp } from './pages/racing';
import { VideoPoker } from './pages/VideoPoker';
import { HiLo } from './pages/HiLo';
import { Portfolio } from './pages/Portfolio';
import { NewsPage } from './pages/News';
import { Lobby } from './pages/Lobby';
import { Roulette } from './pages/Roulette';
import { Slots } from './pages/Slots';
import { ClassicSlot } from './pages/ClassicSlot';
import { Blackjack } from './pages/Blackjack';
import { Baccarat } from './pages/Baccarat';
import { Dice } from './pages/Dice';
import { Achievements } from './pages/Achievements';
import { HistoryPage } from './pages/History';
import { SettingsPage } from './pages/Settings';
import { ConvView } from './pages/conv/ConvView';
import { CONV_ENABLED } from '../engine/features';
import { ConvClosed } from './pages/conv/ConvClosed';
import { ConvProducts } from './pages/conv/ConvProducts';
import { ConvInventory } from './pages/conv/ConvInventory';
import { ConvStaff } from './pages/conv/ConvStaff';
import { ConvEquipment } from './pages/conv/ConvEquipment';
import { ConvStores } from './pages/conv/ConvStores';
import { ConvAnalytics } from './pages/conv/ConvAnalytics';
import { ConvDashboard } from './pages/conv/ConvDashboard';
import { WorldApp } from './pages/world';
import { FundsApp } from './pages/funds';
import { DividendApp } from './pages/dividend';
import { ImpactLine } from './components/NewsImpact';
import { CareerApp, LearnApp } from './pages/career';
import { FirmApp } from './pages/firm';
import { Solo } from './pages/Solo';
import { BankApp } from './pages/bank';
import { VentureApp } from './pages/venture';
import { RivalsApp } from './pages/rivals';
import { PoliticsApp } from './pages/politics';
import { ElectionLive } from './pages/politics/live';
import { Factory, ChevronLeft, SkipForward } from 'lucide-preact';
import { ALL_ITEMS, NAV_GROUPS, SECTIONS, activeItem, itemsOf, parentOf, sectionOf, titleOf, type NavItem, type SectionId } from './nav';
import { MorePage } from './pages/More';
import { InvestHub, BizHub, WorldHub } from './pages/Hubs';
import { PageBar, SearchButton, SearchHost, Sheet, lastIn, useSearchKey } from './components/Launcher';
import { recordUse } from './prefs';
import { featureOf } from './nav';
import { InboxPage } from './pages/Inbox';
import { HelpPage } from './pages/Help';
import { backable, homeAlerts, inboxUnread, themeNow } from './store';

function BrandMark() {
  return (
    <svg class="brand-mark" viewBox="0 0 32 32" aria-hidden="true">
      <rect x="1" y="1" width="30" height="30" rx="7" fill="#111822" stroke="#d1a954" stroke-width="1" />
      <path d="M7 22 L12 15 L16 18 L22 9 L25 12" fill="none" stroke="#1ec98f" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
      <circle cx="22" cy="22" r="4" fill="none" stroke="#d1a954" stroke-width="1.5" />
      <circle cx="22" cy="22" r="1.4" fill="#d1a954" />
    </svg>
  );
}

function Sidebar() {
  const cur = route.value;
  rev.value;
  const orders = game.s.orders.length;
  const unread = game.advisor.unread();
  const inbox = inboxUnread.value;
  const [openSub, setOpenSub] = useState<Record<string, boolean>>({});
  const act = activeItem(ALL_ITEMS, cur);
  return (
    <nav class="side" aria-label="メインメニュー">
      <a class="brand" href={hrefOf('/')}>
        <BrandMark />
        <div><div class="brand-name">MERIDIAN</div><div class="brand-sub">経済シミュレーション</div></div>
      </a>
      <div class="side-search"><SearchButton big /></div>
      {NAV_GROUPS.map((g) => {
        const main = g.items.filter((it) => !it.sub);
        const sub = g.items.filter((it) => it.sub);
        const subOn = sub.some((it) => it.path === act);
        const open = openSub[g.id] ?? subOn;
        const link = (it: NavItem) => (
          <a href={hrefOf(it.path)} class={cls('nav-item', it.sub && 'nav-sub', act === it.path && 'active')} aria-current={act === it.path ? 'page' : undefined} onClick={() => sfx.play('click')}>
            <it.icon />{it.label}
            {it.path === '/portfolio' && orders > 0 && <span class="badge" title="未約定の注文">{orders}</span>}
            {it.path === '/advisor' && unread > 0 && <span class="badge dot" title="アドバイザーからの未読の通知">{unread}</span>}
            {it.path === '/inbox' && inbox > 0 && <span class="badge dot" title="未読の重要な通知">{inbox}</span>}
          </a>
        );
        return (
          <>
            <div class="nav-group">{g.label}</div>
            {main.map(link)}
            {sub.length > 0 && <button class="nav-more" aria-expanded={open} onClick={() => setOpenSub({ ...openSub, [g.id]: !open })}>{open ? <ChevronDown /> : <ChevronRight />}{open ? '閉じる' : `ほか${sub.length}件`}</button>}
            {open && sub.map(link)}
          </>
        );
      })}
      <div class="side-foot">ゲーム内の架空通貨のみを使用します。換金はできません。</div>
    </nav>
  );
}

function TopBar() {
  rev.value;
  const g = game;
  const s = g.s;
  const total = g.totalAssets();
  const stock = g.stockValue();
  const inv = g.investmentPL();
  const rank = RANKS[s.rankIndex];
  const next = RANKS[s.rankIndex + 1];
  const prog = next ? Math.max(0, Math.min(1, (total - rank.min) / (next.min - rank.min))) : 1;
  const day = g.day;
  const gd = gameDate(day);
  const fun = s.stats.casinoNet + g.lottery.stats().net + g.racing.stats().net;
  const stats: [string, string, string, boolean?][] = [
    ['現金残高', yen(s.cash), ''],
    ['株式評価額', yen(stock), ''],
    ['投資信託', yen(Math.round(g.funds.assets())), ''],
    ['国債・金', yen(Math.round(g.bondValue() + g.goldValue())), '', true],
    ['不動産評価額', yen(g.estate.assets()), '', true],
    ['負債', g.liabilities() > 0 ? `−${yen(Math.round(g.liabilities()))}` : yen(0), g.liabilities() > 0 ? 'down' : '', true],
    ['投資損益', signedYen(inv), tone(inv)],
    ['娯楽損益', signedYen(Math.round(fun)), tone(fun)],
    ['月給（額面）', g.career.st.job ? yen(g.career.monthlyPay()) : '—', '', true],
    ['店舗事業損益', signedYen(Math.round(s.conv.cumOpProfit)), tone(s.conv.cumOpProfit)],
    ['店舗評価額', yen(g.bizValue()), '', true],
    ['累計利益', yen(s.stats.cumProfit), 'up', true],
    ['累計損失', yen(s.stats.cumLoss), 'down', true],
    ['過去最高資産', yen(s.stats.peakAssets), '', true],
  ];
  return (
    <header class="topbar">
      <div class="topbar-inner">
        <div class="tb-total">
          <div class="label">純資産 <span class="rank-chip" title={next ? `次のランク「${next.name}」まで ${yen(next.min - total)}` : '最高ランク'}>{rank.name}</span></div>
          <div class="value" title={yen(total)}><CountUp value={total} format={(v) => (isMobile.value ? fitYen(v, 1e6) : yen(v))} /></div>
          <div class="tb-cash" title={`現金 ${yen(s.cash)}`}>現金 <b class="num">{fitYen(s.cash, 1e6)}</b></div>
          <div class="rank-bar" aria-hidden="true"><i style={{ width: `${prog * 100}%` }} /></div>
        </div>
        <div class="tb-stats">
          {stats.map(([l, v, t, opt]) => (
            <div class={cls('tb-stat', opt && 'opt')}><span class="label">{l}</span><span class={cls('value', t)}>{v}</span></div>
          ))}
        </div>
        <div class="tb-mobile">
          <span class="mono tb-date">{gd.year}年目 {gd.month}月{gd.dom}日</span>{g.life?.on && <a class="tb-age" href="#life" title="人生モード：年齢">{g.life.age()}歳</a>}<span class={cls('tb-sp', speedState().cls)}>{speedState().text}</span>
        </div>
        <div class="tb-clock">
          <div class="clock-day" title={`ゲーム開始から ${elapsedLabel(day)} 経過（1年＝12か月・1か月＝20営業日）`}>
            <span class="cd-ym"><b>{gd.year}</b>年目 <b>{gd.month}</b>月{g.life?.on && <a class="tb-age" href="#life" title="人生モード：年齢（80歳まで）">{g.life.age()}歳</a>}</span>
            <span class="cd-d">{gd.dom}日（{gd.wd}）・{CYCLES[s.economy.state].name}</span>
            <span class={cls('cd-sp', speedState().cls)}>{speedState().text}</span>
          </div>
          <SearchButton />
          <span class="tb-mute"><MuteButton /></span>
          {!g.life?.isChild() && <SpeedControl />}
        </div>
      </div>
    </header>
  );
}

const speedLabel = (v: number) => `${v}x`;

/** 時間の速さ（停止・1・2・5・10・20倍）と「翌月まで進める」。上部バーに常に表示する。判断待ちのときは「判断待ち」を示し、ボタンで止めた状態とは区別する */
function SpeedControl() {
  rev.value;
  const sp = settings.value.speed;
  const held = decisionsBlocking.value.length > 0;
  const [pickOpen, setPickOpen] = useState(false);
  const pick = (v: GameSpeed) => { setSettings({ speed: v }); };
  const btn = (v: GameSpeed) => (
    <button class={cls(sp === v && 'on', held && v !== 0 && sp === v && 'held', v === 20 && 'x20')} onClick={() => pick(v)} aria-pressed={sp === v} aria-label={v === 0 ? '一時停止' : `${v}倍速`} title={v === 0 ? '一時停止' : v === 1 ? '通常の速さ（1日 約12秒）' : `${v}倍速（1日 約${+(12 / v).toFixed(1)}秒）`}>
      {v === 0 ? <Pause /> : v === 1 ? <Play /> : speedLabel(v)}
    </button>
  );
  const sk = skipProgress.value;
  const skip = (
    <button class={cls('skip', sk !== null && 'on')} disabled={held && sk === null} onClick={() => skipToNextMonth()} aria-pressed={sk !== null}
      aria-label={sk !== null ? `${skipLabel.value || '翌月'}まで進めています（${Math.round(sk * 100)}%）。押すと中止` : '翌月の1日まで進める'} title={held ? '判断待ちのため進められません' : sk !== null ? '押すと中止します' : '翌月の1日まで時間をまとめて進めます（判断待ちの出来事が起きたら止まります）'}>
      {sk !== null ? `${Math.round(sk * 100)}%` : <><SkipForward /><span class="lbl">翌月</span></>}
    </button>
  );
  const label = `時間の速さ（いま${held ? '判断待ちで停止中' : sp === 0 ? '停止中' : `${sp}倍速`}）`;
  // スマホ：一時停止・通常・速さの選択（シート）・翌月の4つだけを並べ、押し間違いを防ぐ（v28）
  if (isMobile.value) return (
    <>
      <div class={cls('speed speed-m', held && 'is-held')} role="group" aria-label={label}>
        {sp === 0
          ? <button class="on" onClick={() => pick(resumeSpeed)} aria-pressed="true" aria-label={`再開（${resumeSpeed === 1 ? '通常の速さ' : `${resumeSpeed}倍速`}）`} title="再開"><Play /></button>
          : <button class={cls(held && 'held')} onClick={() => { resumeSpeed = sp; pick(0); }} aria-pressed="false" aria-label="一時停止" title="一時停止"><Pause /></button>}
        <button class={cls('speed-pick', sp > 1 && 'on')} onClick={() => setPickOpen(true)} aria-haspopup="dialog" aria-label={`速さを選ぶ（いま${sp > 1 ? `${sp}倍速` : sp === 0 ? '停止中' : '通常'}）`}>{sp > 1 ? `${sp}x` : '1x'}<ChevronDown /></button>
        {skip}
      </div>
      {pickOpen && (
        <Sheet label="時間の速さ" title="時間の速さ" onClose={() => setPickOpen(false)}>
          <div class="speed-sheet" role="group" aria-label="時間の速さ">
            {([0, ...SPEEDS] as GameSpeed[]).map((v) => (
              <button class={cls('speed-opt', sp === v && 'on')} aria-pressed={sp === v} aria-label={v === 0 ? '一時停止' : `${v}倍速`} onClick={() => { if (v > 0) resumeSpeed = v; pick(v); setPickOpen(false); }}>
                <b>{v === 0 ? '一時停止' : v === 1 ? '通常（1倍）' : `${v}倍速`}</b><small class="sub">{v === 0 ? '時間を止める' : `1日 約${+(12 / v).toFixed(1)}秒`}</small>
              </button>
            ))}
          </div>
          <button class="btn block" style={{ marginTop: 10 }} disabled={held && sk === null} onClick={() => { setPickOpen(false); skipToNextMonth(); }}><SkipForward />翌月の1日まで進める</button>
          {game.life?.on && !game.frozen() && <div class="row" style={{ gap: 8, marginTop: 8 }}>
            <button class="btn sm" style={{ flex: 1 }} disabled={held && sk === null} onClick={() => { setPickOpen(false); skipTo('milestone'); }}>次の節目まで</button>
            <button class="btn sm" style={{ flex: 1 }} disabled={held && sk === null} onClick={() => { setPickOpen(false); skipTo('birthday'); }}>次の誕生日まで</button>
          </div>}
          {held && <p class="small sub" style={{ marginTop: 8 }}>判断待ちの出来事があるため止まっています。ホームの「対応が必要な事項」から選んでください。</p>}
        </Sheet>
      )}
    </>
  );
  return <div class={cls('speed', held && 'is-held')} role="group" aria-label={label}>{btn(0)}{SPEEDS.map(btn)}{skip}</div>;
}

/** スマホの再開ボタンで戻す速さ（止める直前の速さ） */
let resumeSpeed: GameSpeed = 1;
/** 現在の速さの表示（判断待ち・停止中・n倍速） */
function speedState(): { text: string; cls: string } {
  if (decisionsBlocking.value.length) return { text: '判断待ち', cls: 'held' };
  const sp = settings.value.speed;
  return sp === 0 ? { text: '停止中', cls: 'stop' } : { text: sp === 1 ? '通常' : `${sp}倍速`, cls: 'run' };
}

const SEC_ICON: Record<SectionId, any> = { home: LayoutDashboard, invest: CandlestickChart, biz: Factory, world: Globe, more: Menu };

/** 下部ナビ（v28）：5つの分類。押すとその分類のハブ（機能の一覧）が開く。ハブの「続きから」で前回の画面へ戻れる */
function BottomNav() {
  const cur = route.value;
  rev.value;
  const sec = sectionOf(cur);
  useEffect(() => { if (!cur.startsWith('/hub/') && cur !== '/more') lastIn[sec] = cur; }, [cur, sec]);
  const alerts = homeAlerts.value;
  return (
    <nav class="bottom-nav" aria-label="メインメニュー">
      {SECTIONS.map((it) => {
        const Icon = SEC_ICON[it.id];
        const on = sec === it.id;
        return (
          <a href={hrefOf(it.path)} class={cls(on && 'on')} aria-current={on ? 'page' : undefined} onClick={(e) => { e.preventDefault(); sfx.play('click'); navigate(it.path); }}>
            <span class="bn-ico"><Icon />{it.id === 'home' && alerts > 0 && <span class="bn-badge" aria-label={`対応が必要な事項 ${alerts}件`}>{alerts > 9 ? '9+' : alerts}</span>}</span>{it.label}
          </a>
        );
      })}
    </nav>
  );
}

function Toasts() {
  return (
    <div class="toasts" role="status" aria-live="polite">
      {toasts.value.map((t) => {
        // 高さを抑える：見出しは2行まで＋下に1行（株価への影響の見込み、無ければ種類）と「詳細へ」を並べる。
        // 影響の補足はニュース画面で見られる。「重要ニュース」の文字は影響があるときは省く
        const go = t.go && <span class="toast-go" aria-hidden="true">詳細<ChevronRight /></span>;
        const foot = t.impact
          ? <div class="toast-foot"><ImpactLine im={t.impact} compact />{go}</div>
          : (t.sub || go) && <div class="toast-foot">{t.sub && <span class="s">{t.sub}</span>}{go}</div>;
        const actBtn = t.act && <button class="btn sm toast-act" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.preventDefault(); e.stopPropagation(); t.act!.run(); dismissToast(t.id); }}>{t.act.label}</button>;
        const body = <><div class="toast-t">{t.level === 'urgent' && <span class="toast-lv">緊急</span>}{t.mine && <span class="toast-mine">保有銘柄</span>}{t.text}{actBtn}</div>{foot}</>;
        // 銘柄に関係する通知はタップでその銘柄の詳細へ
        return <SwipeToast key={t.id} t={t} body={body} />;
      })}
    </div>
  );
}

/** 通知を左にスライドすると消す（v26.3）。少し動かしただけなら元に戻し、タップとして扱う */
const SWIPE_OUT = 64;
function SwipeToast({ t, body }: { t: (typeof toasts.value)[number]; body: preact.ComponentChildren }) {
  const ref = useRef<HTMLElement>(null);
  const st = useRef<{ x: number; y: number; dx: number; on: boolean; moved: boolean; id: number } | null>(null);
  const moved = useRef(false);
  const set = (dx: number, anim: boolean) => {
    const el = ref.current; if (!el) return;
    el.style.transition = anim ? 'transform 0.18s ease-out, opacity 0.18s ease-out' : 'none';
    el.style.transform = dx ? `translateX(${dx}px)` : '';
    el.style.opacity = dx < 0 ? String(Math.max(0.2, 1 + dx / 260)) : '';
  };
  const down = (e: PointerEvent) => { if (e.button && e.button !== 0) return; st.current = { x: e.clientX, y: e.clientY, dx: 0, on: false, moved: false, id: e.pointerId }; moved.current = false; };
  const move = (e: PointerEvent) => {
    const s = st.current; if (!s || s.id !== e.pointerId) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (!s.on) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dy) > Math.abs(dx)) { st.current = null; return; } // 縦の動きはスクロールに任せる
      s.on = true; moved.current = true;
      try { ref.current?.setPointerCapture(e.pointerId); } catch { /* noop */ }
    }
    s.dx = dx < 0 ? dx : dx / 4; // 右へはほとんど動かない
    set(s.dx, false);
  };
  const up = (e: PointerEvent) => {
    const s = st.current; st.current = null; if (!s || s.id !== e.pointerId || !s.on) return;
    if (s.dx <= -SWIPE_OUT) { set(-(ref.current?.offsetWidth ?? 400) - 40, true); setTimeout(() => dismissToast(t.id), 170); }
    else set(0, true);
  };
  const cancel = () => { if (st.current?.on) set(0, true); st.current = null; };
  const common = { ref: ref as never, onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: cancel, 'data-swipe': '' };
  const klass = cls('toast toast-swipe', t.go && 'toast-link', t.tone, t.mine && 'mine', t.level && `lv-${t.level}`);
  // 銘柄に関係する通知はタップでその銘柄の詳細へ（スライドした直後のタップは無視）
  return t.go ? (
    <a class={klass} {...common} href={hrefOf(t.go)} aria-label={`${t.text}（${t.goLabel}）。左にスライドで消す`} draggable={false}
      onClick={(e) => { e.preventDefault(); if (moved.current) { moved.current = false; return; } dismissToast(t.id); navigate(t.go!); }}>
      {body}
    </a>
  ) : <div class={klass} {...common}>{body}</div>;
}

function RankUp() {
  const idx = rankUp.value;
  if (idx === null) return null;
  const r = RANKS[idx];
  const next = RANKS[idx + 1];
  return (
    <div class="overlay" onClick={() => (rankUp.value = null)}>
      <div class={cls('modal rankup', !settings.value.reduceMotion && 'rankup-anim')} role="dialog" aria-modal="true" style={{ width: 'min(420px, 100%)' }}>
        <svg class="crest" viewBox="0 0 84 84" aria-hidden="true">
          <circle cx="42" cy="42" r="40" fill="none" stroke="#d1a954" stroke-width="1" />
          <circle cx="42" cy="42" r="33" fill="rgba(209,169,84,0.08)" stroke="#d1a954" stroke-width="0.6" stroke-dasharray="2 3" />
          <path d="M24 52 L28 32 L36 42 L42 28 L48 42 L56 32 L60 52 Z" fill="#d1a954" />
          <rect x="24" y="54" width="36" height="5" rx="1" fill="#f0d48f" />
        </svg>
        <div class="title">RANK UP</div>
        <div class="name">{r.name}</div>
        <p class="sub">純資産が{yen(r.min)}を超えました。{next ? `次は「${next.name}」（${yen(next.min)}）です。` : '頂点に到達しました。'}</p>
        <button class="btn gold lg" style={{ marginTop: 20 }} onClick={() => (rankUp.value = null)}><Crown />続ける</button>
      </div>
    </div>
  );
}

/** 同じゲームを別のタブで開いたとき：このタブは進行と保存を止める */
function OtherTab() {
  if (!tabInactive.value) return null;
  return (
    <div class="overlay" style={{ zIndex: 300 }}>
      <div class="modal" role="alertdialog" aria-modal="true" aria-labelledby="othertab-t" style={{ width: 'min(420px, 100%)' }}>
        <div class="modal-body stack">
          <h2 id="othertab-t" style={{ margin: 0 }}>別のタブで開かれています</h2>
          <p class="small">同じセーブデータを2つのタブで同時に進めると、片方の進行が上書きされて失われます。このタブでは時間の進行と保存を止めました。</p>
          <div class="row" style={{ justifyContent: 'flex-end' }}>
            <button class="btn gold" onClick={() => location.reload()}>このタブで続ける</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Bankrupt() {
  if (!bankrupt.value || game.life?.on) return null;
  return (
    <Modal title="資金が尽きました" onClose={() => (bankrupt.value = false)}>
      <p>現金と保有株式がほぼなくなりました。最初からやり直すか、このまま様子を見ることができます。</p>
      <p class="sub small">これまでの最高資産：{yen(game.s.stats.peakAssets)}／最大ドローダウン：{(game.s.stats.maxDrawdown * 100).toFixed(1)}%</p>
      <div class="row" style={{ marginTop: 16, justifyContent: 'flex-end' }}>
        <button class="btn" onClick={() => (bankrupt.value = false)}>閉じる</button>
        <button class="btn gold" onClick={() => newGame(game.s.difficulty, undefined, game.s.startCash ?? 1_000_000, 'endless')}>無限モード・{shortYen(game.s.startCash ?? 1_000_000)}で再スタート</button>
      </div>
    </Modal>
  );
}

function Page() {
  const r = route.value;
  lifePhase.value; // 子ども時代→18歳の独立・80歳の完結で、同じ経路のまま画面を切り替える（段階が変わったときだけ描き直す）
  const parts = r.split('/').filter(Boolean);
  // v33：80歳で完結した人生の枠は読み取り専用。振り返り・設定（枠の管理・書き出し）・履歴だけを開ける
  // v34：0〜17歳の子ども時代は年表形式の画面だけ（本編の世界経済・売買・賭け事は18歳から）。設定・ヘルプは開ける
  if (game.life?.on && game.life.isChild()) { if (!childAllowed(r)) return <ChildApp path={r} />; }
  if (game.frozen() && !frozenAllowed(r)) return <LifeFrozen />;
  if (parts[0] === 'life') return <LifeApp path={r} />;
  if (parts[0] === 'stock' && parts[1]) return <StockDetail id={parts[1]} />;
  if (parts[0] === 'lstock' && parts[1]) return <LStockDetail i={Number(parts[1])} />;
  if (parts[0] === 'etf') return parts[1] ? <EtfDetail id={parts[1]} /> : <EtfList />;
  if (parts[0] === 'estate') return <EstateApp path={r} />;
  if (parts[0] === 'world') return <WorldApp path={r} />;
  if (parts[0] === 'funds' || parts[0] === 'fund') return <FundsApp path={r} />;
  if (parts[0] === 'dividend') return <DividendApp path={r} />;
  if (parts[0] === 'lottery') return <LotteryApp path={r} />;
  if (parts[0] === 'racing') return <RacingApp path={r} />;
  if (parts[0] === 'career') return <CareerApp path={r} />;
  if (parts[0] === 'advisor') return <AdvisorApp path={r} />;
  if (parts[0] === 'learn') return <LearnApp path={r} />;
  if (parts[0] === 'firm') return <FirmApp path={r} />;
  if (r === '/solo') return <Solo />;
  if (parts[0] === 'bank') return <BankApp path={r} />;
  if (parts[0] === 'venture') return <VentureApp path={r} />;
  if (parts[0] === 'rivals') return <RivalsApp path={r} />;
  if (parts[0] === 'politics') return <PoliticsApp path={r} />;
  switch (r) {
    case '/': return <Dashboard />;
    case '/market': return <Market />;
    case '/stocks': return <StocksHub />;
    case '/stocks/search': return <StockSearch />;
    case '/stocks/fav': return <StockSearch preset="fav" />;
    case '/stocks/screen': return <StockScreener />;
    case '/stocks/rank': return <StockRank />;
    case '/stocks/inds': return <StockInds />;
    case '/stocks/countries': return <StockCountries />;
    case '/stocks/ipo': return <StockIpo />;
    case '/stocks/logos': return <LogoGallery />;
    case '/sectors': return <Sectors />;
    case '/portfolio': return <Portfolio />;
    case '/bonds': return <Bonds />;
    case '/news': return <NewsPage />;
    case '/calendar': return <CalendarPage />;
    case '/casino': return <Lobby />;
    case '/casino/roulette': return <Roulette />;
    case '/casino/stats': return <CasinoStats />;
    case '/casino/blackjack': return <Blackjack />;
    case '/casino/baccarat': return <Baccarat />;
    case '/casino/dice': return <Dice />;
    case '/casino/poker': return <VideoPoker />;
    case '/casino/hilo': return <HiLo />;
    case '/achievements': return <Achievements />;
    case '/history': return <HistoryPage />;
    case '/settings': return <SettingsPage />;
    case '/more': return <MorePage />;
    case '/hub/invest': return <InvestHub />;
    case '/hub/biz': return <BizHub />;
    case '/hub/world': return <WorldHub />;
    case '/inbox': return <InboxPage />;
    case '/help': return <HelpPage />;
    case '/conv': return CONV_ENABLED ? <ConvView /> : <ConvClosed />;
    case '/conv/products': return CONV_ENABLED ? <ConvProducts /> : <ConvClosed />;
    case '/conv/inventory': return CONV_ENABLED ? <ConvInventory /> : <ConvClosed />;
    case '/conv/staff': return CONV_ENABLED ? <ConvStaff /> : <ConvClosed />;
    case '/conv/equipment': return CONV_ENABLED ? <ConvEquipment /> : <ConvClosed />;
    case '/conv/stores': return CONV_ENABLED ? <ConvStores /> : <ConvClosed />;
    case '/conv/analytics': return CONV_ENABLED ? <ConvAnalytics /> : <ConvClosed />;
    case '/conv/dashboard': return CONV_ENABLED ? <ConvDashboard /> : <ConvClosed />;
  }
  if (parts[0] === 'casino' && parts[1] === 'slots') return <Slots theme={parts[2]} />;
  if (parts[0] === 'casino' && parts[1] === 'classic') return <ClassicSlot id={parts[2]} />;
  return <Dashboard />;
}

/** カジノ・宝くじ・競馬は、ライトテーマでも暗い会場の雰囲気を保つ */
const darkScene = (cur: string) => ['/casino', '/lottery', '/racing'].some((p) => cur === p || cur.startsWith(p + '/'));

/** v36：国家運営モードは別の世界・別のセーブ。専用の画面だけを出し、本編の画面と常駐の部品は出さない */
export function App() {
  const r = route.value;
  return r === '/nation' || r.startsWith('/nation/') ? <NationRoot /> : <MainApp />;
}

function MainApp() {
  // v22：カジノの連続プレイ時間とカジノで過ごした時間
  useEffect(() => startCasinoSession(), []);
  useSearchKey();
  // 最初に開いた画面も「最近使った機能」に入れる
  useEffect(() => { recordUse(featureOf(route.value)); }, []);
  // v24：開発者専用のデバッグパネル（npm run dev のときだけ読み込む。公開ビルドでは import.meta.env.DEV が false になり、コードごと取り除かれる）
  const [Dev, setDev] = useState<null | (() => preact.JSX.Element)>(null);
  useEffect(() => { if (import.meta.env.DEV) import('./debug/DevPanel').then((m) => setDev(() => m.DevPanel)); }, []);
  return (
    <div class="app">
      <Sidebar />
      <div class="main">
        <TopBar />
        <main class={cls('content', darkScene(route.value) && 'scene-dark', (route.value === '/casino' || route.value.startsWith('/casino/')) && 'scene-casino')} id="main" key={themeNow.value}><PageBar /><Page /></main>
      </div>
      <BottomNav />
      <Toasts />
      <ElectionLive />
      <ChatDock />
      <SearchHost />
      <DecisionHost />
      <StartPicker />
      {Dev && <Dev />}
      <RealWorldNotice />
      <RankUp />
      <Bankrupt />
      <OtherTab />
      <TitleScreen />
    </div>
  );
}
