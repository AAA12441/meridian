import { useState, useRef, useEffect } from 'preact/hooks';
import {
  LayoutDashboard, CandlestickChart, Layers, Briefcase, Newspaper, Dices, CircleDot, Cherry, Trophy, History, Settings as Cog,
  Pause, Play, Spade, Club, Dice5, Menu, Crown, Store as StoreIcon, ShoppingBasket, Boxes, Users, Wrench, Building2, PieChart,
  Landmark, Diamond, ArrowUpDown, Building, Ticket, Flag, CalendarDays, PiggyBank, BriefcaseBusiness, GraduationCap,
  Search, Receipt, Laptop, BookOpen, Network, Award, Globe, Coins, Gem, Repeat, GitCompare, Wallet, ChevronRight, ChevronDown, MessagesSquare,
} from 'lucide-preact';
import { RANKS } from '../engine/data';
import { SPEEDS, type GameSpeed } from '../engine/types';
import { CYCLES } from '../engine/data';
import { game, rev, route, navigate, hrefOf, settings, setSettings, toasts, dismissToast, rankUp, bankrupt, newGame, tabInactive } from './store';
import { CountUp, Modal, isMobile } from './components/common';
import { cls, elapsedLabel, gameDate, signedYen, tone, yen, shortYen, fitYen } from './format';
import { sfx } from './sfx';
import { MuteButton, TitleScreen } from './components/audio';
import { Dashboard } from './pages/Dashboard';
import { AdvisorApp } from './pages/advisor';
import { Market } from './pages/Market';
import { StockDetail } from './pages/StockDetail';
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
import { Blackjack } from './pages/Blackjack';
import { Baccarat } from './pages/Baccarat';
import { Dice } from './pages/Dice';
import { Achievements } from './pages/Achievements';
import { HistoryPage } from './pages/History';
import { SettingsPage } from './pages/Settings';
import { ConvView } from './pages/conv/ConvView';
import { ConvProducts } from './pages/conv/ConvProducts';
import { ConvInventory } from './pages/conv/ConvInventory';
import { ConvStaff } from './pages/conv/ConvStaff';
import { ConvEquipment } from './pages/conv/ConvEquipment';
import { ConvStores } from './pages/conv/ConvStores';
import { ConvAnalytics } from './pages/conv/ConvAnalytics';
import { ConvDashboard } from './pages/conv/ConvDashboard';
import { WORLD_NAV, WorldApp, worldActive } from './pages/world';
import { FundsApp, fundsActive } from './pages/funds';
import { DividendApp } from './pages/dividend';
import { ImpactLine } from './components/NewsImpact';
import { CareerApp, LearnApp, careerActive, learnActive } from './pages/career';
import { FirmApp } from './pages/firm';
import { Factory } from 'lucide-preact';

const NAV = [
  { group: '投資', items: [
    { path: '/', label: 'ダッシュボード', icon: LayoutDashboard },
    { path: '/advisor', label: 'アドバイザー', icon: MessagesSquare },
    { path: '/market', label: '株式市場', icon: CandlestickChart },
    { path: '/funds', label: 'インデックス・ETF', icon: PiggyBank },
    { path: '/dividend/stocks', label: '高配当株式', icon: Gem },
    { path: '/portfolio', label: '保有資産', icon: Briefcase },
    { path: '/dividend', label: '配当金管理', icon: Coins },
    { path: '/funds/plans', label: '積立設定', icon: Repeat },
    { path: '/funds/compare', label: 'ファンド比較', icon: GitCompare },
    { path: '/history', label: '取引履歴', icon: History },
  ] },
  { group: '市場・資産', items: [
    { path: '/sectors', label: 'セクター分析', icon: Layers },
    { path: '/bonds', label: '国債・金', icon: Landmark },
    { path: '/estate', label: '不動産投資', icon: Building },
    { path: '/news', label: '経済ニュース', icon: Newspaper },
    { path: '/calendar', label: 'イベントカレンダー', icon: CalendarDays },
  ] },
  { group: '世界経済', items: WORLD_NAV },
  { group: 'キャリア', items: [
    { path: '/career', label: '仕事・キャリア', icon: BriefcaseBusiness },
    { path: '/learn', label: '学習・スキル', icon: GraduationCap },
  ] },
  { group: '事業・会社経営', items: [
    { path: '/firm', label: '会社経営', icon: Factory },
    { path: '/conv', label: 'コンビニ店舗ビュー', icon: StoreIcon },
    { path: '/conv/dashboard', label: '経営ダッシュボード', icon: LayoutDashboard },
    { path: '/conv/products', label: '商品・仕入れ', icon: ShoppingBasket },
    { path: '/conv/inventory', label: '在庫管理', icon: Boxes },
    { path: '/conv/staff', label: '従業員管理', icon: Users },
    { path: '/conv/equipment', label: '設備・拡張', icon: Wrench },
    { path: '/conv/stores', label: '店舗一覧・本部', icon: Building2 },
    { path: '/conv/analytics', label: '経営分析', icon: PieChart },
  ] },
  { group: '娯楽', items: [
    { path: '/casino', label: 'カジノロビー', icon: Dices },
    { path: '/lottery', label: '宝くじ', icon: Ticket },
    { path: '/racing', label: '競馬', icon: Flag },
    { path: '/casino/roulette', label: 'ルーレット', icon: CircleDot },
    { path: '/casino/slots', label: 'スロット', icon: Cherry },
    { path: '/casino/blackjack', label: 'ブラックジャック', icon: Spade },
    { path: '/casino/baccarat', label: 'バカラ', icon: Club },
    { path: '/casino/dice', label: 'ダイス', icon: Dice5 },
    { path: '/casino/poker', label: 'ビデオポーカー', icon: Diamond },
    { path: '/casino/hilo', label: 'ハイ＆ロー', icon: ArrowUpDown },
  ] },
  { group: '記録', items: [
    { path: '/achievements', label: '実績・称号', icon: Trophy },
    { path: '/settings', label: '設定', icon: Cog },
  ] },
];

function isActive(path: string, cur: string) {
  if (path === '/') return cur === '/';
  if (path === '/world' || path.startsWith('/world/')) return worldActive(path, cur);
  if (path === '/market') return cur === '/market' || cur.startsWith('/stock/');
  if (path === '/funds') return fundsActive(cur) && cur !== '/funds/plans' && cur !== '/funds/compare';
  if (path === '/dividend') return cur === '/dividend' || cur === '/dividend/calendar';
  if (path === '/career') return careerActive(cur);
  if (path === '/learn') return learnActive(cur);
  if (path === '/casino') return cur === '/casino';
  if (path === '/conv') return cur === '/conv';
  return cur === path || cur.startsWith(path + '/');
}

function BrandMark() {
  return (
    <svg class="brand-mark" viewBox="0 0 32 32" aria-hidden="true">
      <rect x="1" y="1" width="30" height="30" rx="4" fill="#111822" stroke="#d1a954" stroke-width="1" />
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
  return (
    <nav class="side" aria-label="メインメニュー">
      <a class="brand" href={hrefOf('/')}>
        <BrandMark />
        <div><div class="brand-name">MERIDIAN</div><div class="brand-sub">株式市場とカジノ</div></div>
      </a>
      {NAV.map((g) => (
        <>
          <div class="nav-group">{g.group}</div>
          {g.items.map((it) => (
            <a href={hrefOf(it.path)} class={cls('nav-item', isActive(it.path, cur) && 'active')} aria-current={isActive(it.path, cur) ? 'page' : undefined} onClick={() => sfx.play('click')}>
              <it.icon />{it.label}
              {it.path === '/portfolio' && orders > 0 && <span class="badge" title="未約定の注文">{orders}</span>}
              {it.path === '/advisor' && unread > 0 && <span class="badge dot" title="アドバイザーからの未読の通知">{unread}</span>}
            </a>
          ))}
        </>
      ))}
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
          <div class="value" title={yen(total)}><CountUp value={total} format={(v) => (isMobile.value ? fitYen(v, 1e12) : yen(v))} /></div>
          <div class="rank-bar" aria-hidden="true"><i style={{ width: `${prog * 100}%` }} /></div>
        </div>
        <div class="tb-stats">
          {stats.map(([l, v, t, opt]) => (
            <div class={cls('tb-stat', opt && 'opt')}><span class="label">{l}</span><span class={cls('value', t)}>{v}</span></div>
          ))}
        </div>
        <div class="tb-mobile" style={{ gridTemplateColumns: '1fr', alignContent: 'center', textAlign: 'right', paddingRight: 10 }}>
          <span class="tiny sub mono">{gd.year}年目 {gd.month}月{gd.dom}日</span><span class="num small">現金 {shortYen(s.cash)}</span>
        </div>
        <div class="tb-clock">
          <div class="clock-day" title={`ゲーム開始から ${elapsedLabel(day)} 経過（1年＝12か月・1か月＝20営業日）`}>
            <span class="cd-ym"><b>{gd.year}</b>年目 <b>{gd.month}</b>月</span>
            <span class="cd-d">{gd.dom}日（{gd.wd}）・{CYCLES[s.economy.state].name}</span>
          </div>
          <MuteButton />
          <SpeedControl />
        </div>
      </div>
    </header>
  );
}

const speedLabel = (v: number) => (v === 0.5 ? '0.5x' : `${v}x`);

/** 時間の速さ。PCは全部を並べ、スマホは「停止・再生・倍速の選択」にまとめる（上部バーの幅が足りないため） */
function SpeedControl() {
  const sp = settings.value.speed;
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  const pick = (v: GameSpeed) => { setSettings({ speed: v }); setOpen(false); };
  const btn = (v: GameSpeed) => (
    <button class={cls(sp === v && 'on')} onClick={() => pick(v)} aria-pressed={sp === v} aria-label={v === 0 ? '一時停止' : `${v}倍速`}>
      {v === 0 ? <Pause /> : v === 1 ? <Play /> : speedLabel(v)}
    </button>
  );
  if (!isMobile.value) return <div class="speed" role="group" aria-label="時間の速さ">{btn(0)}{SPEEDS.map(btn)}</div>;
  const other = sp !== 0 && sp !== 1;
  return (
    <div class="speed-wrap" ref={box}>
      <div class="speed" role="group" aria-label="時間の速さ">
        {btn(0)}{btn(1)}
        <button class={cls('speed-more', other && 'on')} onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open} aria-label={`倍速を選ぶ（いま${sp === 0 ? '停止中' : `${sp}倍速`}）`}>
          {other ? speedLabel(sp) : '倍速'}<ChevronDown />
        </button>
      </div>
      {open && (
        <div class="speed-menu" role="menu" aria-label="時間の速さ">
          {SPEEDS.map((v) => (
            <button role="menuitemradio" aria-checked={sp === v} class={cls(sp === v && 'on')} onClick={() => pick(v)}>
              <span>{v}倍速</span><span class="tiny sub">{v === 1 ? '標準' : `1日 ${+(12 / v).toFixed(2)}秒`}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

type NavItem = { path: string; label: string; icon: any };
/** 下部タブごとのページ一覧（スマホの下部に横スクロールで表示） */
const SUB_NAV: Record<string, NavItem[]> = {
  home: [
    { path: '/advisor', label: 'アドバイザー', icon: MessagesSquare },
    { path: '/market', label: '株式市場', icon: CandlestickChart },
    { path: '/funds', label: 'インデックス・ETF', icon: PiggyBank },
    { path: '/dividend', label: '配当金管理', icon: Coins },
    { path: '/world', label: '世界経済', icon: Globe },
    { path: '/estate', label: '不動産投資', icon: Building },
    { path: '/career', label: '仕事・キャリア', icon: BriefcaseBusiness },
    { path: '/learn', label: '学習・スキル', icon: GraduationCap },
    { path: '/lottery', label: '宝くじ', icon: Ticket },
    { path: '/racing', label: '競馬', icon: Flag },
    { path: '/calendar', label: 'カレンダー', icon: CalendarDays },
    { path: '/achievements', label: '実績・称号', icon: Trophy },
  ],
  invest: [
    { path: '/market', label: '株式市場', icon: CandlestickChart },
    { path: '/funds', label: 'インデックス・ETF', icon: PiggyBank },
    { path: '/dividend/stocks', label: '高配当株式', icon: Gem },
    { path: '/portfolio', label: '保有資産', icon: Briefcase },
    { path: '/dividend', label: '配当金管理', icon: Coins },
    { path: '/funds/plans', label: '積立設定', icon: Repeat },
    { path: '/funds/compare', label: 'ファンド比較', icon: GitCompare },
    { path: '/history', label: '取引履歴', icon: History },
    { path: '/sectors', label: 'セクター分析', icon: Layers },
    { path: '/bonds', label: '国債・金', icon: Landmark },
    { path: '/estate', label: '不動産投資', icon: Building },
    ...WORLD_NAV,
    { path: '/news', label: '経済ニュース', icon: Newspaper },
    { path: '/calendar', label: 'カレンダー', icon: CalendarDays },
  ],
  career: [
    { path: '/career', label: 'キャリア', icon: BriefcaseBusiness },
    { path: '/career/jobs', label: '求人検索', icon: Search },
    { path: '/career/pay', label: '給与明細', icon: Receipt },
    { path: '/career/gigs', label: '副業案件', icon: Laptop },
    { path: '/learn', label: '学習・スキル', icon: GraduationCap },
    { path: '/learn/courses', label: '講座一覧', icon: BookOpen },
    { path: '/learn/tree', label: 'スキルツリー', icon: Network },
    { path: '/learn/certs', label: '資格試験', icon: Award },
  ],
  conv: NAV.find((g) => g.group.startsWith('事業'))!.items,
  fun: NAV.find((g) => g.group === '娯楽')!.items,
};
function sectionOf(cur: string): string {
  const under = (ps: string[]) => ps.some((p) => cur === p || cur.startsWith(p + '/'));
  if (cur === '/') return 'home';
  if (under(['/career', '/learn'])) return 'career';
  if (under(['/conv', '/firm'])) return 'conv';
  if (under(['/casino', '/lottery', '/racing'])) return 'fun';
  if (under(['/market', '/stock', '/funds', '/fund', '/dividend', '/history', '/sectors', '/portfolio', '/bonds', '/estate', '/world', '/news', '/calendar'])) return 'invest';
  return 'home';
}
/** 一覧の中でいちばん具体的に一致する項目を選ぶ */
function subActive(items: NavItem[], cur: string): string | null {
  let best: string | null = null;
  for (const it of items) {
    const p = it.path;
    const hit = cur === p || cur.startsWith(p + '/') || (p === '/market' && cur.startsWith('/stock/')) || (p === '/funds' && cur.startsWith('/fund/'))
      || (p === '/career/jobs' && cur.startsWith('/career/listing')) || (p === '/learn/courses' && cur.startsWith('/learn/course/'))
      || (p === '/world' && cur.startsWith('/world/country')) || (p === '/world/industries' && cur.startsWith('/world/industry/'));
    if (hit && (!best || p.length > best.length)) best = p;
  }
  return best;
}
function SubNav() {
  const cur = route.value;
  const sec = sectionOf(cur);
  const items = SUB_NAV[sec];
  const act = subActive(items, cur);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = ref.current, a = nav?.querySelector<HTMLElement>('a.on');
    if (nav) nav.scrollLeft = a ? Math.max(0, a.offsetLeft - nav.clientWidth / 2 + a.clientWidth / 2) : 0;
  }, [cur, sec]);
  return (
    <nav class="sub-nav" ref={ref} aria-label={sec === 'home' ? 'おすすめのページ' : 'このカテゴリのページ'}>
      {items.map((it) => <a href={hrefOf(it.path)} class={cls(act === it.path && 'on')} aria-current={act === it.path ? 'page' : undefined}><it.icon />{it.label}</a>)}
    </nav>
  );
}

function BottomNav() {
  const [open, setOpen] = useState(false);
  const cur = route.value;
  const items = [
    { path: '/', label: 'ホーム', icon: LayoutDashboard, on: cur === '/' },
    { path: '/market', label: '投資', icon: CandlestickChart, on: ['/market', '/stock', '/funds', '/fund', '/dividend', '/history', '/sectors', '/portfolio', '/bonds', '/estate', '/world', '/news', '/calendar'].some((p) => cur === p || cur.startsWith(p + '/')) },
    { path: '/career', label: 'キャリア', icon: BriefcaseBusiness, on: cur.startsWith('/career') || cur.startsWith('/learn') },
    { path: '/firm', label: '事業', icon: StoreIcon, on: cur.startsWith('/conv') || cur.startsWith('/firm') },
    { path: '/casino', label: '娯楽', icon: Dices, on: ['/casino', '/lottery', '/racing'].some((p) => cur === p || cur.startsWith(p + '/')) },
  ];
  return (
    <>
      <SubNav />
      <nav class="bottom-nav" aria-label="モバイルメニュー">
        {items.map((it) => (
          <a href={hrefOf(it.path)} class={cls(it.on && 'on')} onClick={() => setOpen(false)}><it.icon />{it.label}</a>
        ))}
        <button class={cls(open && 'on')} onClick={() => setOpen(!open)} aria-expanded={open}><Menu />メニュー</button>
      </nav>
      <div class={cls('mobile-sheet', open && 'open')} onClick={() => setOpen(false)}>
        <div class="sheet" onClick={(e) => e.stopPropagation()}>
          {NAV.map((grp) => (
            <>
              <div class="sheet-group">{grp.group}</div>
              {grp.items.map((it) => <a href={hrefOf(it.path)} class={cls(isActive(it.path, cur) && 'on')} onClick={() => setOpen(false)}><it.icon />{it.label}</a>)}
            </>
          ))}
        </div>
      </div>
    </>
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
        const body = <><div class="toast-t">{t.mine && <span class="toast-mine">保有銘柄</span>}{t.text}</div>{foot}</>;
        // 銘柄に関係する通知はタップでその銘柄の詳細へ
        return t.go ? (
          <a class={cls('toast toast-link', t.tone, t.mine && 'mine')} key={t.id} href={hrefOf(t.go)} aria-label={`${t.text}（${t.goLabel}）`}
            onClick={(e) => { e.preventDefault(); dismissToast(t.id); navigate(t.go!); }}>
            {body}
          </a>
        ) : <div class={cls('toast', t.tone, t.mine && 'mine')} key={t.id}>{body}</div>;
      })}
    </div>
  );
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
  if (!bankrupt.value) return null;
  return (
    <Modal title="資金が尽きました" onClose={() => (bankrupt.value = false)}>
      <p>現金と保有株式がほぼなくなりました。最初からやり直すか、このまま様子を見ることができます。</p>
      <p class="sub small">これまでの最高資産：{yen(game.s.stats.peakAssets)}／最大ドローダウン：{(game.s.stats.maxDrawdown * 100).toFixed(1)}%</p>
      <div class="row" style={{ marginTop: 16, justifyContent: 'flex-end' }}>
        <button class="btn" onClick={() => (bankrupt.value = false)}>閉じる</button>
        <button class="btn gold" onClick={() => newGame(game.s.difficulty)}>100万円で再スタート</button>
      </div>
    </Modal>
  );
}

function Page() {
  const r = route.value;
  const parts = r.split('/').filter(Boolean);
  if (parts[0] === 'stock' && parts[1]) return <StockDetail id={parts[1]} />;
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
  switch (r) {
    case '/': return <Dashboard />;
    case '/market': return <Market />;
    case '/sectors': return <Sectors />;
    case '/portfolio': return <Portfolio />;
    case '/bonds': return <Bonds />;
    case '/news': return <NewsPage />;
    case '/calendar': return <CalendarPage />;
    case '/casino': return <Lobby />;
    case '/casino/roulette': return <Roulette />;
    case '/casino/blackjack': return <Blackjack />;
    case '/casino/baccarat': return <Baccarat />;
    case '/casino/dice': return <Dice />;
    case '/casino/poker': return <VideoPoker />;
    case '/casino/hilo': return <HiLo />;
    case '/achievements': return <Achievements />;
    case '/history': return <HistoryPage />;
    case '/settings': return <SettingsPage />;
    case '/conv': return <ConvView />;
    case '/conv/products': return <ConvProducts />;
    case '/conv/inventory': return <ConvInventory />;
    case '/conv/staff': return <ConvStaff />;
    case '/conv/equipment': return <ConvEquipment />;
    case '/conv/stores': return <ConvStores />;
    case '/conv/analytics': return <ConvAnalytics />;
    case '/conv/dashboard': return <ConvDashboard />;
  }
  if (parts[0] === 'casino' && parts[1] === 'slots') return <Slots theme={parts[2]} />;
  return <Dashboard />;
}

export function App() {
  return (
    <div class="app">
      <Sidebar />
      <div class="main">
        <TopBar />
        <main class="content" id="main"><Page /></main>
      </div>
      <BottomNav />
      <Toasts />
      <RankUp />
      <Bankrupt />
      <OtherTab />
      <TitleScreen />
    </div>
  );
}
