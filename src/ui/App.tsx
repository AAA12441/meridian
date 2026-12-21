import { useState, useRef, useEffect } from 'preact/hooks';
import {
  LayoutDashboard, CandlestickChart, Layers, Briefcase, Newspaper, Dices, CircleDot, Cherry, Trophy, History, Settings as Cog,
  Pause, Play, Spade, Club, Dice5, Menu, Crown, Store as StoreIcon, ShoppingBasket, Boxes, Users, Wrench, Building2, PieChart,
  Landmark, Diamond, ArrowUpDown, Building, Ticket, Flag, CalendarDays, PiggyBank, BriefcaseBusiness, GraduationCap,
  Search, Receipt, Laptop, BookOpen, Network, Award, Globe, Coins, Gem, Repeat, GitCompare, Wallet, ChevronRight, ChevronDown, MessagesSquare,
  Bell, X, PanelLeftClose, PanelLeftOpen,
} from 'lucide-preact';
import { RANKS } from '../engine/data';
import { SPEEDS, type GameSpeed } from '../engine/types';
import { CYCLES } from '../engine/data';
import { decisionsBlocking, decisionMinimized, openDecision, skipProgress, skipToNextMonth, skipLabel, timeStatus, resumeSpeedOf, speedName, inboxUnread, decisionsAll } from './store';
import { startCasinoSession } from './casinoSession';
import { game, rev, route, navigate, hrefOf, settings, setSettings, toasts, dismissToast, rankUp, bankrupt, newGame, tabInactive } from './store';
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
import { PoliticsApp } from './pages/politics';
import { ThemesApp } from './pages/themes';
import { GroupsApp } from './pages/groups';
import { ZApp } from './pages/z';
import { ElectionLive } from './pages/politics/live';
import { Factory, ChevronLeft, SkipForward } from 'lucide-preact';
import { ALL_ITEMS, NAV_GROUPS, SECTIONS, activeItem, itemByPath, itemsOf, parentOf, sectionOf, tierOf, titleOf, type NavItem, type SectionId } from './nav';
import { MorePage } from './pages/More';
import { InvestHub, BizHub, WorldHub } from './pages/Hubs';
import { PageBar, SearchButton, SearchHost, Sheet, lastIn, useSearchKey } from './components/Launcher';
import { recordUse, setUi, uiPrefs } from './prefs';
import { featureOf } from './nav';
import { InboxPage } from './pages/Inbox';
import { isSimple, markTried } from './display';
import { SimpleHome } from './pages/simple/Home';
import { SimpleHub } from './pages/simple/Hub';
import { SIMPLE_SECTIONS, simpleGroups, simpleSectionOf, type SimpleSecId } from './nav';
import { LayoutGrid as LayoutGridIcon } from 'lucide-preact';
import { HelpPage } from './pages/Help';
import { backable, homeAlerts, themeNow } from './store';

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
  if (isSimple()) return <SimpleSidebar />;
  return <StdSidebar />;
}

function StdSidebar() {
  const cur = route.value;
  rev.value;
  const orders = game.s.orders.length;
  const unread = game.advisor.unread();
  const inbox = inboxUnread.value;
  const rail = uiPrefs.value.side === 'rail';
  const [openSub, setOpenSub] = useState<Record<string, boolean>>({});
  const act = activeItem(ALL_ITEMS, cur);
  const favs = uiPrefs.value.favs.map((p) => itemByPath(p)).filter(Boolean).slice(0, 6) as NavItem[];
  const link = (it: NavItem, extra?: string) => (
    <a href={hrefOf(it.path)} class={cls('nav-item', it.sub && 'nav-sub', extra, act === it.path && 'active')} aria-current={act === it.path ? 'page' : undefined} onClick={() => sfx.play('click')} title={rail ? it.label : undefined} aria-label={rail ? it.label : undefined}>
      <it.icon /><span class="nav-lbl">{it.label}</span>
      {it.path === '/portfolio' && orders > 0 && <span class="badge" title="未約定の注文">{orders}</span>}
      {it.path === '/advisor' && unread > 0 && <span class="badge dot" title="アドバイザーからの未読の通知">{unread}</span>}
      {it.path === '/inbox' && inbox > 0 && <span class="badge dot" title="未読の重要な通知">{inbox}</span>}
    </a>
  );
  // 折りたたみ（細い帯）：分類ごとの主な機能のアイコンだけ。現在地の機能は必ず出す
  if (rail) {
    const main = NAV_GROUPS.flatMap((g) => g.items.filter((it) => tierOf(it) === 1));
    const here = act && !main.some((it) => it.path === act) ? ALL_ITEMS.find((it) => it.path === act) : null;
    return (
      <nav class="side rail" aria-label="メインメニュー（折りたたみ）">
        <a class="brand" href={hrefOf('/')} aria-label="MERIDIAN ホーム"><BrandMark /></a>
        <button class="icon-btn side-toggle" onClick={() => setUi({ side: 'full' })} aria-label="メニューを広げる" title="メニューを広げる"><PanelLeftOpen /></button>
        <div class="side-search"><SearchButton /></div>
        {here && link(here, 'here')}
        {main.map((it) => link(it))}
      </nav>
    );
  }
  return (
    <nav class="side" aria-label="メインメニュー">
      <div class="side-top">
        <a class="brand" href={hrefOf('/')}>
          <BrandMark />
          <div><div class="brand-name">MERIDIAN</div><div class="brand-sub">経済シミュレーション</div></div>
        </a>
        <button class="icon-btn side-toggle" onClick={() => setUi({ side: 'rail' })} aria-label="メニューを折りたたむ" title="メニューを折りたたむ"><PanelLeftClose /></button>
      </div>
      <div class="side-search"><SearchButton big /></div>
      {favs.length > 0 && <>
        <div class="nav-group">お気に入り</div>
        {favs.map((it) => link(it, 'nav-fav'))}
      </>}
      {/* 分類ごとの機能：いまいる分類だけ広げる（ほかは見出しを押すと開く） */}
      {SECTIONS.map((sec) => {
        const groups = NAV_GROUPS.filter((g) => g.section === sec.id);
        const here = sectionOf(cur) === sec.id;
        const open = openSub[`sec:${sec.id}`] ?? here;
        const n = groups.reduce((a, g) => a + g.items.length, 0);
        return (
          <div class={cls('side-sec', here && 'here')}>
            <button class="side-sec-h" aria-expanded={open} onClick={() => setOpenSub({ ...openSub, [`sec:${sec.id}`]: !open })}>
              {open ? <ChevronDown aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}<span>{sec.label}</span><small>{n}</small>
            </button>
            {open && groups.map((g) => {
              const main = g.items.filter((it) => !it.sub);
              const sub = g.items.filter((it) => it.sub);
              const subOn = sub.some((it) => it.path === act);
              const subOpen = openSub[g.id] ?? subOn;
              return (
                <>
                  {groups.length > 1 && <div class="nav-group">{g.label}</div>}
                  {main.map((it) => link(it))}
                  {sub.length > 0 && <button class="nav-more" aria-expanded={subOpen} onClick={() => setOpenSub({ ...openSub, [g.id]: !subOpen })}>{subOpen ? <ChevronDown /> : <ChevronRight />}{subOpen ? '閉じる' : `ほか${sub.length}件`}</button>}
                  {subOpen && sub.map((it) => link(it))}
                </>
              );
            })}
          </div>
        );
      })}
      <div class="side-foot">ゲーム内の架空通貨のみを使用します。換金はできません。</div>
    </nav>
  );
}

/** 資産の内訳（上部の「現金・純資産」を押すと開く）。短縮した金額の正確な値もここで確かめられる */
function MoneySheet({ onClose }: { onClose: () => void }) {
  rev.value;
  const g = game, s = g.s;
  const total = g.totalAssets();
  const rank = RANKS[s.rankIndex], next = RANKS[s.rankIndex + 1];
  const fun = s.stats.casinoNet + g.lottery.stats().net + g.racing.stats().net;
  const inv = g.investmentPL();
  const debt = g.liabilities();
  const rows: [string, string, string?][] = [
    ['使える現金', yen(s.cash)],
    ...(s.reservedCash > 0 ? [['注文・申込で拘束中', yen(Math.round(s.reservedCash))] as [string, string]] : []),
    ['株式評価額', yen(Math.round(g.stockValue()))],
    ['投資信託', yen(Math.round(g.funds.assets()))],
    ['国債・金', yen(Math.round(g.bondValue() + g.goldValue()))],
    ['不動産評価額', yen(Math.round(g.estate.assets()))],
    ['預金', yen(Math.round(g.bank.depositTotal()))],
    ['負債', debt > 0 ? `−${yen(Math.round(debt))}` : yen(0), debt > 0 ? 'down' : ''],
  ];
  return (
    <Sheet label="資産の内訳" title="資産の内訳" onClose={onClose}>
      <div class="gb-msheet">
        <div class="gb-ms-total"><span class="label">純資産（資産 − 負債）</span><b class="num">{yen(Math.round(total))}</b>
          <span class="small sub">ランク「{rank.name}」{next ? `・次の「${next.name}」まであと ${shortYen(next.min - total)}` : '・最高ランク'}</span></div>
        <dl class="gb-ms-list">{rows.map(([l, v, t]) => <div><dt>{l}</dt><dd class={cls('num', t)}>{v}</dd></div>)}</dl>
        <dl class="gb-ms-list">
          <div><dt>投資損益（確定・含み・配当）</dt><dd class={cls('num', tone(inv))}>{signedYen(inv)}</dd></div>
          <div><dt>娯楽の損益</dt><dd class={cls('num', tone(fun))}>{signedYen(Math.round(fun))}</dd></div>
          {g.career.st.job && <div><dt>月給（額面）</dt><dd class="num">{yen(g.career.monthlyPay())}</dd></div>}
          <div><dt>過去最高の純資産</dt><dd class="num">{yen(Math.round(s.stats.peakAssets))}</dd></div>
        </dl>
        <div class="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <a class="btn sm" href={hrefOf('/portfolio')} onClick={onClose}>保有資産</a>
          <a class="btn sm" href={hrefOf('/bank')} onClick={onClose}>銀行</a>
          <a class="btn sm" href={hrefOf('/history')} onClick={onClose}>取引履歴</a>
        </div>
      </div>
    </Sheet>
  );
}

/** 時間の状態のしるし。判断待ちは判断の画面を開き、翌月までの進行は中止できる（押せる状態だけボタンにする） */
function TimeChip({ compact }: { compact?: boolean }) {
  const st = timeStatus();
  const label = compact ? st.short : st.text;
  const klass = cls('gb-chip', `k-${st.kind}`);
  const icon = st.kind === 'run' || st.kind === 'skip' ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />;
  if (st.kind === 'decision') return <button class={klass} onClick={() => { decisionMinimized.value = false; openDecision.value = null; }} aria-label={`${st.text}。判断の画面を開く`}>{icon}<span>{label}</span><ChevronRight aria-hidden="true" /></button>;
  if (st.kind === 'skip') return <button class={klass} onClick={() => skipToNextMonth()} aria-label={`${st.text}。押すと中止`}>{icon}<span>{label}</span><span class="gb-chip-x">中止</span></button>;
  if (st.kind === 'inactive') return <button class={klass} onClick={() => location.reload()} aria-label={`${st.text}。このタブで続ける`}>{icon}<span>{label}</span><span class="gb-chip-x">このタブで続ける</span></button>;
  return <span class={klass} role="status" title={st.text}>{icon}<span>{label}</span></span>;
}

/** 通知のボタン（どの画面からも1回で通知の一覧へ） */
function NotifyButton() {
  const n = inboxUnread.value;
  return (
    <a class="icon-btn gb-bell" href={hrefOf('/inbox')} aria-label={n ? `通知（未読 ${n}件）` : '通知'} title="通知">
      <Bell aria-hidden="true" />{n > 0 && <span class="gb-badge" aria-hidden="true">{n > 99 ? '99+' : n}</span>}
    </a>
  );
}

/**
 * 上部のゲームバー（v41.1）。いつ・時間が進んでいるか（止まっている理由）・速さ・使える現金と純資産・検索・通知を常に1段で示す。
 * 狭い画面では、日付と時間の状態・再開/停止を優先し、速さの全候補と資産の内訳は押すと開く
 */
function TopBar() {
  rev.value;
  const g = game, s = g.s;
  const gd = gameDate(g.day);
  const total = g.totalAssets();
  const [money, setMoney] = useState(false);
  const [pick, setPick] = useState(false);
  const mob = isMobile.value;
  const st = timeStatus();
  const when = `${gd.year}年目 ${gd.month}月${gd.dom}日（${gd.wd}）`;
  return (
    <header class="topbar gbar">
      <div class="gb-inner">
        {mob ? (
          <button class="gb-when" onClick={() => setPick(true)} aria-haspopup="dialog" aria-label={`${when}。${st.text}。時間の速さを選ぶ`}>
            <span class="gb-date"><b>{gd.month}月{gd.dom}日</b><small>{gd.year}年目</small></span>
            <span class={cls('gb-st', `k-${st.kind}`)}>{st.short}<ChevronDown aria-hidden="true" /></span>
          </button>
        ) : (
          <div class="gb-when" title={`ゲーム開始から ${elapsedLabel(g.day)} 経過（1年＝12か月・1か月＝20日）`}>
            <span class="gb-date"><b>{gd.year}年目 {gd.month}月{gd.dom}日</b><small>（{gd.wd}）・{CYCLES[s.economy.state].name}</small></span>
            <TimeChip />
          </div>
        )}
        {!mob && <SpeedControl />}
        <span class="gb-sp" />
        <button class="gb-money" onClick={() => setMoney(true)} aria-haspopup="dialog" aria-label={`使える現金 ${yen(s.cash)}、純資産 ${yen(Math.round(total))}。資産の内訳を見る`}>
          <span class="gb-m"><small>現金</small><b class="num">{mob ? shortYen(s.cash) : fitYen(s.cash, 1e10)}</b></span>
          <span class="gb-m gb-m-total"><small>純資産</small><b class="num"><CountUp value={total} format={(v) => (mob ? shortYen(v) : fitYen(v, 1e10))} /></b></span>
        </button>
        <SearchButton />
        <NotifyButton />
        {!mob && <span class="tb-mute"><MuteButton /></span>}
        {mob && <MobileSpeed onPick={() => setPick(true)} />}
      </div>
      {money && <MoneySheet onClose={() => setMoney(false)} />}
      {pick && <SpeedSheet onClose={() => setPick(false)} />}
    </header>
  );
}

/** スマホの時間の操作（v41.0 までと同じ形）：再開/一時停止・速さの選択（シート）・翌月の3つ */
function MobileSpeed({ onPick }: { onPick: () => void }) {
  rev.value;
  const sp = settings.value.speed;
  const held = decisionsBlocking.value.length > 0;
  const sk = skipProgress.value;
  const rs = resumeSpeedOf();
  const label = `時間の速さ（いま${held ? '判断待ちで停止中' : sp === 0 ? '停止中' : speedName(sp)}）`;
  return (
    <div class={cls('speed speed-m', held && 'is-held')} role="group" aria-label={label}>
      {sp === 0
        ? <button class="on" onClick={() => setSettings({ speed: rs })} aria-pressed="true" aria-label={`再開（${speedName(rs)}）`} title="再開"><Play /></button>
        : <button class={cls(held && 'held')} onClick={() => setSettings({ speed: 0 })} aria-pressed="false" aria-label="一時停止" title="一時停止"><Pause /></button>}
      <button class={cls('speed-pick', sp > 1 && 'on')} onClick={onPick} aria-haspopup="dialog" aria-label={`速さを選ぶ（いま${sp > 1 ? `${sp}倍速` : sp === 0 ? '停止中' : '通常'}）`}>{sp > 1 ? `${sp}x` : '1x'}<ChevronDown /></button>
      <button class={cls('skip', sk !== null && 'on')} disabled={held && sk === null} onClick={() => skipToNextMonth()} aria-pressed={sk !== null}
        aria-label={sk !== null ? `${skipLabel.value || '翌月'}まで進めています（${Math.round(sk * 100)}%）。押すと中止` : '翌月の1日まで進める'}>
        {sk !== null ? `${Math.round(sk * 100)}%` : <><SkipForward /><span class="lbl">翌月</span></>}
      </button>
    </div>
  );
}

/** 速さを選ぶシート（スマホ）。いまの速さと再開したときの速さを分けて示す */
function SpeedSheet({ onClose }: { onClose: () => void }) {
  rev.value;
  const sp = settings.value.speed;
  const st = timeStatus();
  const held = st.kind === 'decision';
  const sk = skipProgress.value;
  return (
    <Sheet label="時間の速さ" title="時間の速さ" onClose={onClose}>
      <p class="gb-sheet-st"><TimeChip /></p>
      <div class="speed-sheet" role="group" aria-label="時間の速さ">
        {([0, ...SPEEDS] as GameSpeed[]).map((v) => (
          <button class={cls('speed-opt', sp === v && 'on')} aria-pressed={sp === v} aria-label={v === 0 ? '一時停止' : `${v}倍速`} onClick={() => { setSettings({ speed: v }); onClose(); }}>
            <b>{v === 0 ? '一時停止' : v === 1 ? '通常（1倍）' : `${v}倍速`}</b>
            <small class="sub">{v === 0 ? `再開すると${speedName(resumeSpeedOf())}` : `1日 約${+(12 / v).toFixed(1)}秒`}</small>
          </button>
        ))}
      </div>
      <button class="btn block" style={{ marginTop: 10 }} disabled={held && sk === null} onClick={() => { onClose(); skipToNextMonth(); }}>
        <SkipForward />{sk !== null ? `翌月までの進行を中止（${Math.round(sk * 100)}%）` : '翌月の1日まで進める'}
      </button>
      {held && <p class="small sub" style={{ marginTop: 8 }}>判断待ちの出来事があるため止まっています。<button class="link" onClick={() => { onClose(); decisionMinimized.value = false; }}>判断の画面を開く</button></p>}
      {st.kind === 'hold' && <p class="small sub" style={{ marginTop: 8 }}>確認の画面を閉じると、時間はまた進みます。</p>}
    </Sheet>
  );
}

const speedLabel = (v: number) => `${v}x`;

/** 時間の速さ（PC）：停止・1・2・5・10・20倍と「翌月まで進める」。判断待ちのときは赤で示し、ボタンで止めた状態と区別する */
function SpeedControl() {
  rev.value;
  const sp = settings.value.speed;
  const held = decisionsBlocking.value.length > 0;
  const pick = (v: GameSpeed) => { setSettings({ speed: v }); };
  const btn = (v: GameSpeed) => (
    <button class={cls(sp === v && 'on', held && v !== 0 && sp === v && 'held', v === 20 && 'x20')} onClick={() => pick(v)} aria-pressed={sp === v}
      aria-label={v === 0 ? (sp === 0 ? `一時停止中（再開すると${speedName(resumeSpeedOf())}）` : '一時停止') : `${v}倍速`}
      title={v === 0 ? `一時停止（再開すると${speedName(resumeSpeedOf())}）` : v === 1 ? '通常の速さ（1日 約12秒）' : `${v}倍速（1日 約${+(12 / v).toFixed(1)}秒）`}>
      {v === 0 ? <Pause /> : v === 1 ? <Play /> : speedLabel(v)}
    </button>
  );
  const sk = skipProgress.value;
  const skip = (
    <button class={cls('skip', sk !== null && 'on')} disabled={held && sk === null} onClick={() => skipToNextMonth()} aria-pressed={sk !== null}
      aria-label={sk !== null ? `${skipLabel.value || '翌月'}まで進めています（${Math.round(sk * 100)}%）。押すと中止` : '翌月の1日まで進める'} title={held ? '判断待ちのため進められません' : sk !== null ? '押すと中止します' : '翌月の1日まで時間をまとめて進めます（判断待ちの出来事が起きたら止まります）'}>
      {sk !== null ? <>中止 {Math.round(sk * 100)}%</> : <><SkipForward /><span class="lbl">翌月</span></>}
    </button>
  );
  const label = `時間の速さ（いま${held ? '判断待ちで停止中' : sp === 0 ? '停止中' : speedName(sp)}）`;
  return <div class={cls('speed', held && 'is-held')} role="group" aria-label={label}>{btn(0)}{SPEEDS.map(btn)}{skip}</div>;
}

const SEC_ICON: Record<SectionId, any> = { home: LayoutDashboard, invest: CandlestickChart, biz: Factory, world: Globe, more: Menu };

/** 下部ナビ（v28）：5つの分類。押すとその分類のハブ（機能の一覧）が開く。ハブの「続きから」で前回の画面へ戻れる */
function BottomNav() {
  const cur = route.value;
  rev.value;
  if (isSimple()) return <SimpleBottomNav />;
  const sec = sectionOf(cur);
  useEffect(() => { if (!cur.startsWith('/hub/') && cur !== '/more') lastIn[sec] = cur; }, [cur, sec]);
  const alerts = homeAlerts.value;
  return (
    <nav class="bottom-nav" aria-label="メインメニュー">
      {SECTIONS.map((it) => {
        const Icon = SEC_ICON[it.id];
        const on = sec === it.id;
        return (
          <a href={hrefOf(it.path)} class={cls(on && 'on')} aria-current={on ? 'page' : undefined} aria-label={`${it.label}（${it.desc}）${it.id === 'home' && alerts > 0 ? `・対応が必要な事項 ${alerts}件` : ''}`} onClick={(e) => { e.preventDefault(); sfx.play('click'); navigate(it.path); }}>
            <span class="bn-ico" aria-hidden="true"><Icon />{it.id === 'home' && alerts > 0 && <span class="bn-badge">{alerts > 9 ? '9+' : alerts}</span>}</span><span class="bn-lbl" aria-hidden="true">{it.label}</span>
          </a>
        );
      })}
    </nav>
  );
}

const SIMPLE_ICON: Record<SimpleSecId, any> = { home: LayoutDashboard, invest: CandlestickChart, biz: Factory, assets: Wallet, other: Menu };

/** シンプル表示の下部ナビ：ホーム／投資／経営／資産／その他（押すとその分類のハブ） */
function SimpleBottomNav() {
  const cur = route.value;
  const sec = simpleSectionOf(cur);
  const alerts = homeAlerts.value;
  return (
    <nav class="bottom-nav" aria-label="メインメニュー">
      {SIMPLE_SECTIONS.map((it) => {
        const Icon = SIMPLE_ICON[it.id];
        const on = sec === it.id;
        return (
          <a href={hrefOf(it.path)} class={cls(on && 'on')} aria-current={on ? 'page' : undefined} aria-label={`${it.label}（${it.desc}）${it.id === 'home' && alerts > 0 ? `・対応が必要な事項 ${alerts}件` : ''}`} onClick={(e) => { e.preventDefault(); sfx.play('click'); navigate(it.path); }}>
            <span class="bn-ico" aria-hidden="true"><Icon />{it.id === 'home' && alerts > 0 && <span class="bn-badge">{alerts > 9 ? '9+' : alerts}</span>}</span><span class="bn-lbl" aria-hidden="true">{it.label}</span>
          </a>
        );
      })}
    </nav>
  );
}

/** シンプル表示のPCメニュー：5つの分類。いまの分類だけ広げ、主な機能とふつうの機能を並べる（専門的な機能は分類のページの「詳しい機能」に） */
function SimpleSidebar() {
  const cur = route.value;
  rev.value;
  const sec = simpleSectionOf(cur);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const inbox = inboxUnread.value;
  const all = SIMPLE_SECTIONS.flatMap((x) => (x.id === 'home' ? [] : simpleGroups(x.id).flatMap((g) => g.items)));
  const act = activeItem(all, cur);
  return (
    <nav class="side side-simple" aria-label="メインメニュー">
      <div class="side-top">
        <a class="brand" href={hrefOf('/')}>
          <BrandMark />
          <div><div class="brand-name">MERIDIAN</div><div class="brand-sub">経済シミュレーション</div></div>
        </a>
      </div>
      <div class="side-search"><SearchButton big /></div>
      {SIMPLE_SECTIONS.map((x) => {
        const Icon = SIMPLE_ICON[x.id];
        const here = sec === x.id;
        if (x.id === 'home') return <a href={hrefOf('/')} class={cls('nav-item side-simple-h', cur === '/' && 'active')} aria-current={cur === '/' ? 'page' : undefined}><Icon /><span class="nav-lbl">ホーム</span>{inbox > 0 && <span class="badge dot" title="未読の重要な通知">{inbox}</span>}</a>;
        const isOpen = open[x.id] ?? here;
        const items = simpleGroups(x.id).flatMap((g) => g.items).filter((it) => tierOf(it) < 3);
        return (
          <div class={cls('side-sec', here && 'here')}>
            <div class="side-simple-row">
              <a href={hrefOf(x.path)} class={cls('nav-item side-simple-h', cur === x.path && 'active')} aria-current={cur === x.path ? 'page' : undefined}><Icon /><span class="nav-lbl">{x.label}</span></a>
              <button class="icon-btn" aria-expanded={isOpen} aria-label={`${x.label}の機能を${isOpen ? '閉じる' : '開く'}`} onClick={() => setOpen({ ...open, [x.id]: !isOpen })}>{isOpen ? <ChevronDown /> : <ChevronRight />}</button>
            </div>
            {isOpen && items.map((it) => (
              <a href={hrefOf(it.path)} class={cls('nav-item nav-sub', act === it.path && 'active')} aria-current={act === it.path ? 'page' : undefined}><it.icon /><span class="nav-lbl">{it.label}</span></a>
            ))}
            {isOpen && <a href={hrefOf(x.path)} class="nav-more">{x.label}のすべての機能</a>}
          </div>
        );
      })}
      <a href={hrefOf('/more')} class={cls('nav-item', cur === '/more' && 'active')}><LayoutGridIcon /><span class="nav-lbl">すべての機能</span></a>
      <div class="side-foot">ゲーム内の架空通貨のみを使用します。換金はできません。</div>
    </nav>
  );
}

function Toasts() {
  return (
    <div class="toasts" role="status" aria-live="polite">
      {(isMobile.value ? toasts.value.slice(-2) : toasts.value).map((t) => {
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
  // 判断の画面と重ねない（判断を済ませてから出す）
  if ((decisionsBlocking.value.length && !decisionMinimized.value) || openDecision.value) return null;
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
  if (!bankrupt.value) return null;
  return (
    <Modal title="資金が尽きました" onClose={() => (bankrupt.value = false)}>
      <p>現金と保有株式がほぼなくなりました。最初からやり直すか、このまま様子を見ることができます。</p>
      <p class="sub small">これまでの最高資産：{yen(game.s.stats.peakAssets)}／最大ドローダウン：{(game.s.stats.maxDrawdown * 100).toFixed(1)}%</p>
      <div class="row" style={{ marginTop: 16, justifyContent: 'flex-end' }}>
        <button class="btn" onClick={() => (bankrupt.value = false)}>閉じる</button>
        <button class="btn gold" onClick={() => newGame(game.s.difficulty, undefined, game.s.startCash || 1_000_000)}>{shortYen(game.s.startCash || 1_000_000)}で再スタート</button>
      </div>
    </Modal>
  );
}

function Page() {
  const r = route.value;
  const parts = r.split('/').filter(Boolean);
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
  if (parts[0] === 'politics') return <PoliticsApp path={r} />;
  if (parts[0] === 'themes') return <ThemesApp path={r} />;
  if (parts[0] === 'groups') return <GroupsApp path={r} />;
  if (parts[0] === 'z') return <ZApp path={r} />;
  switch (r) {
    case '/': return isSimple() ? <SimpleHome /> : <Dashboard />;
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
    case '/hub/invest': return isSimple() ? <SimpleHub sec="invest" /> : <InvestHub />;
    case '/hub/biz': return isSimple() ? <SimpleHub sec="biz" /> : <BizHub />;
    case '/hub/assets': return <SimpleHub sec="assets" />;
    case '/hub/other': return <SimpleHub sec="other" />;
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

export function App() {
  // v22：カジノの連続プレイ時間とカジノで過ごした時間
  useEffect(() => startCasinoSession(), []);
  useSearchKey();
  // 最初に開いた画面も「最近使った機能」に入れる
  useEffect(() => { recordUse(featureOf(route.value)); }, []);
  // 「最初にやってみよう」：見た画面を記録する（シンプル表示で出しているときだけ。お金・進行には関わらない）
  useEffect(() => { markTried(game.s, route.value); }, [route.value]);
  const simple = isSimple();
  // v24：開発者専用のデバッグパネル（npm run dev のときだけ読み込む。公開ビルドでは import.meta.env.DEV が false になり、コードごと取り除かれる）
  const [Dev, setDev] = useState<null | (() => preact.JSX.Element)>(null);
  useEffect(() => { if (import.meta.env.DEV) import('./debug/DevPanel').then((m) => setDev(() => m.DevPanel)); }, []);
  return (
    <div class={cls('app', !simple && uiPrefs.value.side === 'rail' && 'side-rail', simple && 'disp-simple')} data-disp={simple ? 'simple' : 'standard'}>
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
