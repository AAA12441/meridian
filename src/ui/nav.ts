// 画面の分類（情報設計）。下部ナビ・PCのサイドバー・「その他」のメニュー・戻る先・現在地の表示はすべてここから作る。
// 分類：ホーム／投資／ビジネス／世界／その他（キャリア・生活・娯楽・記録・設定）
import {
  LayoutDashboard, CandlestickChart, Layers, Briefcase, Newspaper, Dices, CircleDot, Cherry, Trophy, History, Settings as Cog,
  Spade, Club, Dice5, Store as StoreIcon, ShoppingBasket, Boxes, Users, Wrench, Building2, PieChart, Factory,
  Landmark, Diamond, ArrowUpDown, Building, Ticket, Flag, CalendarDays, PiggyBank, BriefcaseBusiness, GraduationCap,
  Coins, Gem, Repeat, GitCompare, MessagesSquare, Globe, Map as MapIcon, ArrowLeftRight, ScrollText, FileBarChart, Rocket, HelpCircle, Bell,
  Search, Receipt, Laptop, BookOpen, Award, Network, Ship, LayoutGrid, SlidersHorizontal, Shapes, BarChart3,
} from 'lucide-preact';

export type SectionId = 'home' | 'invest' | 'biz' | 'world' | 'more';
export interface NavItem { path: string; label: string; icon: any; desc?: string; sub?: boolean }
export interface NavGroup { id: string; section: SectionId; label: string; items: NavItem[] }

export const NAV_GROUPS: NavGroup[] = [
  { id: 'home', section: 'home', label: 'ホーム', items: [
    { path: '/', label: 'ホーム', icon: LayoutDashboard, desc: '資産・収支・対応が必要な事項' },
    { path: '/advisor', label: 'アドバイザー', icon: MessagesSquare, desc: '資産管理・売買・経営の助言' },
    { path: '/inbox', label: '通知', icon: Bell, desc: '重要度ごとの通知の一覧' },
  ] },
  { id: 'invest', section: 'invest', label: '投資', items: [
    { path: '/stocks', label: '株式投資', icon: LayoutGrid, desc: '約780銘柄の検索・スクリーナー・ランキング' },
    { path: '/market', label: '株式市場', icon: CandlestickChart, desc: '銘柄の検索・売買・お気に入り' },
    { path: '/stocks/screen', label: 'スクリーナー', icon: SlidersHorizontal, desc: 'PER・利回り・ROEなどで絞り込む', sub: true },
    { path: '/stocks/rank', label: '株式ランキング', icon: Trophy, desc: '時価総額・値上がり・利回りなど10種', sub: true },
    { path: '/stocks/logos', label: '企業ロゴの素材', icon: Shapes, desc: '業種の図柄と自動判別の結果', sub: true },
    { path: '/portfolio', label: '保有資産', icon: Briefcase, desc: '保有銘柄・評価損益・注文' },
    { path: '/funds', label: 'インデックス・ETF', icon: PiggyBank, desc: '投資信託とETF' },
    { path: '/etf', label: '国・業種別ETF', icon: Boxes, desc: '国・業種・投資スタイル別の72本' },
    { path: '/funds/plans', label: '積立投資', icon: Repeat, desc: '毎月の自動積立' },
    { path: '/dividend/stocks', label: '高配当株式', icon: Gem, desc: '利回り・連続増配の銘柄' },
    { path: '/dividend', label: '配当金管理', icon: Coins, desc: '受取予定・実績・目標' },
    { path: '/estate', label: '不動産投資', icon: Building, desc: '物件の売買・ローン・家賃' },
    { path: '/bonds', label: '国債・金', icon: Landmark, desc: '利回りと安全資産' },
    { path: '/funds/compare', label: 'ファンド比較', icon: GitCompare, sub: true },
    { path: '/sectors', label: 'セクター分析', icon: Layers, sub: true },
    { path: '/history', label: '取引履歴・投資成績', icon: History, desc: '入出金・売買・損益' },
  ] },
  { id: 'biz', section: 'biz', label: 'ビジネス', items: [
    { path: '/firm', label: '企業一覧', icon: Factory, desc: '経営中の会社と対応が必要な問題' },
    { path: '/firm/new', label: '新規起業', icon: Rocket, desc: '業種・資本金・資金調達を決めて設立' },
  ] },
  { id: 'world', section: 'world', label: '世界', items: [
    { path: '/world', label: '世界経済', icon: Globe, desc: '各国の成長率・物価・金利・景気' },
    { path: '/news', label: '経済ニュース', icon: Newspaper, desc: '重要・保有銘柄・自社事業に関係' },
    { path: '/world/industries', label: '業界動向', icon: Factory, desc: '産業ごとの景況感' },
    { path: '/world/fx', label: '為替', icon: ArrowLeftRight },
    { path: '/world/commodities', label: '商品市場', icon: Gem },
    { path: '/world/countries', label: '国・地域', icon: Flag, desc: '約200の国・地域をタイルで選ぶ' },
    { path: '/world/map', label: '世界地図', icon: MapIcon },
    { path: '/world/rank', label: '世界経済ランキング', icon: Trophy, desc: 'GDP・成長率・人口などの順位と推移' },
    { path: '/world/trade', label: '国際貿易', icon: Ship, desc: '22品目の輸出国・輸入国・価格', sub: true },
    { path: '/world/orgs', label: '経済圏・国際組織', icon: Landmark, desc: 'G7・EU・ASEAN・OPECなど', sub: true },
    { path: '/calendar', label: '経済カレンダー', icon: CalendarDays, desc: '決算・指標・会合の予定' },
    { path: '/world/history', label: '経済イベント履歴', icon: ScrollText, sub: true },
    { path: '/world/report', label: '年次レポート', icon: FileBarChart, sub: true },
  ] },
  { id: 'life', section: 'more', label: 'キャリア・生活', items: [
    { path: '/career', label: '仕事・キャリア', icon: BriefcaseBusiness, desc: '勤務先・給与・転職' },
    { path: '/career/jobs', label: '求人検索', icon: Search, sub: true },
    { path: '/career/pay', label: '給与・生活費', icon: Receipt, desc: '給与明細と個人の支出' },
    { path: '/career/gigs', label: '副業案件', icon: Laptop, sub: true },
    { path: '/learn', label: 'スキル・学習', icon: GraduationCap, desc: 'スキル・講座・資格' },
    { path: '/learn/courses', label: '講座一覧', icon: BookOpen, sub: true },
    { path: '/learn/tree', label: 'スキルツリー', icon: Network, sub: true },
    { path: '/learn/certs', label: '資格試験', icon: Award, sub: true },
  ] },
  { id: 'fun', section: 'more', label: '娯楽', items: [
    { path: '/casino', label: 'カジノ', icon: Dices, desc: 'ルーレット・スロット・カード' },
    { path: '/lottery', label: '宝くじ', icon: Ticket },
    { path: '/racing', label: '競馬', icon: Flag },
    { path: '/casino/roulette', label: 'ルーレット', icon: CircleDot, sub: true },
    { path: '/casino/slots', label: 'ビデオスロット', icon: Cherry, sub: true },
    { path: '/casino/classic', label: 'クラシックスロット', icon: Cherry, sub: true },
    { path: '/casino/blackjack', label: 'ブラックジャック', icon: Spade, sub: true },
    { path: '/casino/baccarat', label: 'バカラ', icon: Club, sub: true },
    { path: '/casino/dice', label: 'ダイス', icon: Dice5, sub: true },
    { path: '/casino/poker', label: 'ビデオポーカー', icon: Diamond, sub: true },
    { path: '/casino/hilo', label: 'ハイ＆ロー', icon: ArrowUpDown, sub: true },
    { path: '/casino/stats', label: 'カジノの統計・履歴', icon: BarChart3, sub: true },
  ] },
  { id: 'misc', section: 'more', label: '記録・設定', items: [
    { path: '/achievements', label: '実績・称号', icon: Trophy },
    { path: '/settings', label: '設定・セーブデータ', icon: Cog, desc: 'テーマ・音・難易度・保存' },
    { path: '/help', label: 'ヘルプ・遊び方', icon: HelpCircle, desc: '各機能の説明と最初の進め方' },
  ] },
];

export const SECTIONS: { id: SectionId; label: string; path: string }[] = [
  { id: 'home', label: 'ホーム', path: '/' },
  { id: 'invest', label: '投資', path: '/stocks' },
  { id: 'biz', label: 'ビジネス', path: '/firm' },
  { id: 'world', label: '世界', path: '/world' },
  { id: 'more', label: 'その他', path: '/more' },
];

const under = (cur: string, ps: string[]) => ps.some((p) => cur === p || cur.startsWith(p + '/'));

/** 画面がどの分類にあるか */
export function sectionOf(cur: string): SectionId {
  if (cur === '/' || under(cur, ['/advisor', '/inbox'])) return 'home';
  if (under(cur, ['/market', '/stock', '/stocks', '/lstock', '/portfolio', '/funds', '/fund', '/etf', '/dividend', '/estate', '/bonds', '/sectors', '/history'])) return 'invest';
  if (under(cur, ['/firm', '/conv'])) return 'biz';
  if (under(cur, ['/world', '/news', '/calendar'])) return 'world';
  return 'more';
}

/** いちばん具体的に一致する項目（一覧の「いまここ」の表示に使う） */
export function activeItem(items: NavItem[], cur: string): string | null {
  let best: string | null = null;
  for (const it of items) {
    const p = it.path;
    const hit = p === '/' ? cur === '/' : cur === p || cur.startsWith(p + '/') || (p === '/market' && cur.startsWith('/stock/')) || (p === '/stocks' && cur.startsWith('/lstock/')) || (p === '/funds' && cur.startsWith('/fund/'))
      || (p === '/career/jobs' && cur.startsWith('/career/listing')) || (p === '/learn/courses' && cur.startsWith('/learn/course/'))
      || (p === '/world' && cur.startsWith('/world/country')) || (p === '/world/industries' && cur.startsWith('/world/industry/'));
    if (hit && (!best || p.length > best.length)) best = p;
  }
  // /firm/new は「企業一覧」ではなく「新規起業」。/firm/f1 などは「企業一覧」
  return best;
}

/** 分類ごとの項目（下部のサブタブ・PCのメニュー） */
export function itemsOf(sec: SectionId, withSub = false): NavItem[] {
  return NAV_GROUPS.filter((g) => g.section === sec).flatMap((g) => g.items).filter((it) => withSub || !it.sub);
}
export const ALL_ITEMS = NAV_GROUPS.flatMap((g) => g.items.map((it) => ({ ...it, group: g.label })));

/** 詳細画面の戻る先と、そのラベル（一覧から入る画面だけ） */
export function parentOf(cur: string): { path: string; label: string } | null {
  const p = cur.split('/').filter(Boolean);
  if (p[0] === 'stock' && p[1]) return { path: '/market', label: '株式市場' };
  if (p[0] === 'etf' && p[1]) return { path: '/etf', label: '国・業種別ETF' };
  if (p[0] === 'lstock' && p[1]) return { path: '/stocks/search', label: '銘柄検索' };
  if (p[0] === 'stocks' && p[1]) return { path: '/stocks', label: '株式投資' };
  if (p[0] === 'fund' && p[1]) return { path: '/funds', label: 'インデックス・ETF' };
  if (p[0] === 'firm' && p[1] && p[1] !== 'new') return { path: '/firm', label: '企業一覧' };
  if (p[0] === 'firm' && p[1] === 'new') return { path: '/firm', label: '企業一覧' };
  if (p[0] === 'world' && p[1] === 'n' && p[2]) return { path: '/world/countries', label: '国・地域' };
  if (p[0] === 'world' && (p[1] === 'country' || p[1] === 'industry') && p[2]) return p[1] === 'country' ? { path: '/world', label: '世界経済' } : { path: '/world/industries', label: '業界動向' };
  if (p[0] === 'career' && p[1] === 'listing') return { path: '/career/jobs', label: '求人検索' };
  if (p[0] === 'learn' && p[1] === 'course') return { path: '/learn/courses', label: '講座一覧' };
  if (p[0] === 'casino' && p[1]) return { path: '/casino', label: 'カジノ' };
  if (p[0] === 'estate' && p[1] === 'p') return { path: '/estate', label: '不動産投資' };
  return null;
}

/** 画面の名前（現在地の表示用） */
export function titleOf(cur: string): string {
  const it = ALL_ITEMS.find((x) => x.path === activeItem(ALL_ITEMS, cur));
  return it?.label ?? 'ホーム';
}

// ===== プレミアムのデザイン（v26.3）の下部タブ：ホーム／市場／ポートフォリオ／事業／メニュー =====
export type PremiumTab = 'home' | 'market' | 'portfolio' | 'biz' | 'menu';
export const PREMIUM_TABS: { id: PremiumTab; label: string; path: string }[] = [
  { id: 'home', label: 'ホーム', path: '/' },
  { id: 'market', label: '市場', path: '/market' },
  { id: 'portfolio', label: 'ポートフォリオ', path: '/portfolio' },
  { id: 'biz', label: '事業', path: '/firm' },
  { id: 'menu', label: 'メニュー', path: '/more' },
];
/** 画面がプレミアムの下部タブのどれに属するか（保有資産・取引履歴・配当はポートフォリオ、ほかの投資と世界は市場） */
export function premiumTabOf(cur: string): PremiumTab {
  if (under(cur, ['/portfolio', '/history', '/dividend'])) return 'portfolio';
  const sec = sectionOf(cur);
  return sec === 'home' ? 'home' : sec === 'invest' || sec === 'world' ? 'market' : sec === 'biz' ? 'biz' : 'menu';
}
