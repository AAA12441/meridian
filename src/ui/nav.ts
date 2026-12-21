// 画面の分類（情報設計・v28）。下部ナビ・分類ハブ・機能ランチャー・横断検索・PCのサイドバー・戻る先・現在地の表示はすべてここから作る。
// 下部ナビは5つ：ホーム／投資（株・ファンド・銀行・不動産などお金を増やす・管理する）／仕事（会社経営・個人事業・キャリア・学習）／世界（世界経済・ニュース）／メニュー（機能ランチャー）
// 項目の tier：1＝主要（ハブの最初に出す）、2＝ふつう、3＝専門的（初心者向け表示ではハブで折りたたむ）
// 画面を足したら、ここの NAV_GROUPS か DEEP_LINKS に1行（keys は検索の別名）
import { Siren, Ban, Flame, Handshake, Megaphone, Shield, AtSign } from 'lucide-preact';
import {
  LayoutDashboard, CandlestickChart, Layers, Briefcase, Newspaper, Dices, CircleDot, Cherry, Trophy, History, Settings as Cog,
  Spade, Club, Dice5, Store as StoreIcon, Boxes, Factory,
  Landmark, Diamond, ArrowUpDown, Building, Ticket, Flag, CalendarDays, PiggyBank, BriefcaseBusiness, GraduationCap,
  Coins, Gem, Repeat, GitCompare, MessagesSquare, Globe, Map as MapIcon, ArrowLeftRight, ScrollText, FileBarChart, Rocket, HelpCircle, Bell,
  Search, Receipt, Laptop, BookOpen, Award, Network, Ship, LayoutGrid, SlidersHorizontal, Shapes, BarChart3, Route, Star, Sparkles,
  Gauge, Banknote, Building2, Wallet, CreditCard, Scale, Calculator, Clock, Target, School, Send, Home as HomeIcon, Sprout, Vote, Users, Swords,
} from 'lucide-preact';
import { AiMark } from './components/AiMark';

export type SectionId = 'home' | 'invest' | 'biz' | 'world' | 'more';
export interface NavItem {
  path: string; label: string; icon: any;
  /** 1行の説明（ランチャー・検索・初心者向け表示に出す） */
  desc?: string;
  /** PCのサイドバーで「ほかN件」にしまう */
  sub?: boolean;
  /** 1＝主要 2＝ふつう 3＝専門的（省略時は sub なら3、そうでなければ2） */
  tier?: 1 | 2 | 3;
  /** 検索の別名・関連する言葉（空白区切り） */
  keys?: string;
}
export interface NavGroup { id: string; section: SectionId; label: string; items: NavItem[] }

export const NAV_GROUPS: NavGroup[] = [
  { id: 'home', section: 'home', label: 'ホーム', items: [
    { path: '/', label: 'ホーム', icon: LayoutDashboard, desc: '資産・対応が必要な事項・おすすめ', tier: 1, keys: 'トップ ダッシュボード 総資産 純資産' },
    { path: '/advisor', label: 'アドバイザー', icon: MessagesSquare, desc: '資産管理・売買・経営の助言', tier: 1, keys: '相談 助言 提案 AI チャット アシスタント' },
    { path: '/inbox', label: '通知', icon: Bell, desc: '重要度ごとの通知の一覧', tier: 1, keys: 'お知らせ 受信箱 メッセージ' },
  ] },
  { id: 'stocks', section: 'invest', label: '株式', items: [
    { path: '/stocks/search', label: '銘柄検索', icon: Search, desc: '約780銘柄を名前・ティッカーで探す', tier: 1, keys: '株 銘柄 会社 企業 検索 探す 株を探す 株を買う' },
    { path: '/market', label: '株式市場', icon: CandlestickChart, desc: '指数・値動き・売買・IPO', tier: 1, keys: '相場 マーケット 指数 売買 取引 株価 チャート 板' },
    { path: '/stocks', label: '株式投資のトップ', icon: LayoutGrid, desc: '検索・スクリーナー・ランキングの入口', sub: true, tier: 3, keys: '株 投資' },
    { path: '/stocks/fav', label: 'お気に入り銘柄', icon: Star, desc: '登録した銘柄の一覧', keys: 'ウォッチリスト 監視 注目' },
    { path: '/stocks/screen', label: 'スクリーナー', icon: SlidersHorizontal, desc: 'PER・利回り・ROEなどで絞り込む', sub: true, tier: 2, keys: '絞り込み 条件 割安 フィルター' },
    { path: '/stocks/rank', label: '株式ランキング', icon: Trophy, desc: '時価総額・値上がり・利回りなど10種', sub: true, tier: 2, keys: '値上がり 値下がり 順位 上昇率' },
    { path: '/dividend/stocks', label: '高配当株', icon: Gem, desc: '利回り・連続増配の銘柄', keys: '配当利回り 増配 インカム' },
    { path: '/etf', label: '国・業種別ETF', icon: Boxes, desc: '国・業種・投資スタイル別の72本', keys: 'ETF 上場投資信託 分散' },
    { path: '/stocks/ipo', label: '新規上場・上場廃止', icon: Rocket, desc: 'IPOと上場廃止の記録', sub: true, tier: 3, keys: 'IPO 上場 廃止' },
    { path: '/stocks/inds', label: '業種から探す', icon: Factory, desc: '84業種の銘柄', sub: true, tier: 3, keys: '業種 業界 セクター' },
    { path: '/stocks/countries', label: '国・地域から探す', icon: Flag, desc: '国別の上場企業', sub: true, tier: 3, keys: '海外株 外国株 米国株' },
    { path: '/sectors', label: 'セクター分析', icon: Layers, desc: '業種ごとの騰落', sub: true, tier: 3, keys: '業種 分析' },
    { path: '/stocks/logos', label: '企業ロゴの素材', icon: Shapes, desc: '業種の図柄と自動判別の結果', sub: true, tier: 3, keys: 'ロゴ' },
  ] },
  { id: 'money', section: 'invest', label: '資産・お金', items: [
    { path: '/portfolio', label: '保有資産', icon: Briefcase, desc: '保有銘柄・評価損益・注文', tier: 1, keys: 'ポートフォリオ 持ち株 含み益 含み損 注文 損益' },
    { path: '/bank', label: '銀行', icon: Landmark, desc: '預金・ローン・信用スコア', tier: 1, keys: '預金 貯金 定期 ローン 借入 借金 融資 金利 利息 クレジット' },
    { path: '/funds', label: '投資信託・ETF', icon: PiggyBank, desc: 'インデックスファンドとETF', tier: 1, keys: 'ファンド 投信 インデックス 全世界 S&P' },
    { path: '/funds/plans', label: '積立投資', icon: Repeat, desc: '毎月の自動積立', tier: 1, keys: '積み立て つみたて 自動 定額 ドルコスト' },
    { path: '/dividend', label: '配当金管理', icon: Coins, desc: '受取予定・実績・目標', keys: '配当 分配金 インカム 不労所得' },
    { path: '/bonds', label: '国債・金', icon: Scale, desc: '利回りと安全資産', keys: '債券 国債 ゴールド 金 安全資産' },
    { path: '/venture', label: 'ベンチャー投資', icon: Sprout, desc: '未上場企業への出資・IPO・VCファンド', tier: 2, keys: 'ベンチャー スタートアップ 未上場 非上場 VC ベンチャーキャピタル エンジェル シード ユニコーン 出資' },
    { path: '/estate', label: '不動産投資', icon: Building, desc: '物件の売買・ローン・家賃', keys: '不動産 物件 家賃 マンション 土地 住宅ローン' },
    { path: '/history', label: '取引履歴・投資成績', icon: History, desc: '入出金・売買・損益', keys: '履歴 入出金 明細 成績 記録 収支' },
    { path: '/funds/compare', label: 'ファンド比較', icon: GitCompare, sub: true, tier: 3, desc: 'コスト・リターンを並べて比べる', keys: '比較 信託報酬' },
    { path: '/funds/analysis', label: '資産配分・重複', icon: BarChart3, sub: true, tier: 3, desc: '配分と組入銘柄の重なり', keys: 'アセットアロケーション 配分 リバランス' },
    { path: '/funds/sim', label: '積立シミュレーター', icon: Calculator, sub: true, tier: 3, desc: '積立の将来の目安', keys: 'シミュレーション 複利 将来' },
  ] },
  { id: 'firm', section: 'biz', label: '事業・経営', items: [
    { path: '/firm', label: '会社経営', icon: Factory, desc: '経営中の会社と対応が必要な問題', tier: 1, keys: '会社 企業 経営 社長 法人 事業 施設 拠点 工場 店舗 設備 投資 人事 上場 M&A 会社を買う 買収' },
    { path: '/solo', label: '個人事業', icon: StoreIcon, desc: '少ない元手で始める小さな商売', tier: 1, keys: '副業 商売 屋台 小さな事業 自営' },
    { path: '/firm/new', label: '会社を設立', icon: Rocket, desc: '業種・資本金・資金調達を決めて設立', tier: 1, keys: '起業 創業 設立 スタートアップ 会社を作る 会社を始める' },
    { path: '/bank/corp', label: '法人融資', icon: Banknote, desc: '会社の借入・返済', keys: '会社の借入 融資 運転資金 銀行' },
  ] },
  { id: 'career', section: 'biz', label: 'キャリア', items: [
    { path: '/career', label: '仕事・キャリア', icon: BriefcaseBusiness, desc: '勤務先・給与・転職', tier: 1, keys: '仕事 就職 勤務 会社員 職業 キャリア 年収' },
    { path: '/career/jobs', label: '求人検索', icon: Search, desc: '応募できる求人と条件', tier: 1, keys: '求人 転職 就職 応募 採用 職探し ハローワーク 仕事を探す' },
    { path: '/career/roadmap', label: 'キャリアロードマップ', icon: Route, desc: '目標の職業までの講座・資格・転職の道すじ', tier: 1, keys: '目標 計画 道すじ 将来 なりたい' },
    { path: '/career/pay', label: '給与・生活費', icon: Receipt, desc: '給与明細と個人の支出', keys: '給料 月給 手取り 税金 社会保険 生活費 家計' },
    { path: '/career/gigs', label: '副業案件', icon: Laptop, desc: '空き時間の単発の仕事', sub: true, tier: 2, keys: '副業 フリーランス 案件 単発 バイト' },
    { path: '/career/work', label: '勤務先', icon: Building2, desc: '会社・評価・昇進', sub: true, tier: 3, keys: '昇進 評価 上司 部署' },
    { path: '/career/apps', label: '転職活動', icon: Send, desc: '応募中・内定', sub: true, tier: 3, keys: '応募 内定 面接' },
    { path: '/career/life', label: '時間・生活', icon: Clock, desc: '時間の使い方と生活', sub: true, tier: 3, keys: '時間 生活 残業 休み' },
    { path: '/career/fi', label: '経済的自立', icon: Target, desc: 'FIREまでの目安', sub: true, tier: 3, keys: 'FIRE 早期退職 自立 不労所得' },
  ] },
  { id: 'learn', section: 'biz', label: '学習・資格', items: [
    { path: '/learn/courses', label: '講座一覧', icon: BookOpen, desc: 'スキルを上げる講座', tier: 1, keys: '講座 勉強 学習 スクール 授業 研修' },
    { path: '/learn', label: 'スキル', icon: GraduationCap, desc: 'スキルの一覧とレベル', keys: 'スキル 能力 レベル' },
    { path: '/learn/certs', label: '資格試験', icon: Award, desc: '資格の受験と合格', keys: '資格 試験 検定 免許 受験' },
    { path: '/learn/schools', label: '大学・学校', icon: School, desc: '学位を取る（入学・通学）', sub: true, tier: 2, keys: '大学 大学院 専門学校 学位 MBA 入学' },
    { path: '/learn/my', label: '受講中', icon: Sparkles, desc: '受講中の講座と進み具合', sub: true, tier: 3, keys: '受講 進捗' },
    { path: '/learn/tree', label: 'スキルツリー', icon: Network, desc: 'スキルのつながり', sub: true, tier: 3, keys: 'ツリー' },
  ] },
  { id: 'world', section: 'world', label: '世界経済', items: [
    { path: '/world', label: '世界経済', icon: Globe, desc: '各国の成長率・物価・金利・景気', tier: 1, keys: '経済 景気 GDP 金利 インフレ 物価 マクロ' },
    { path: '/world/countries', label: '国・地域', icon: Flag, desc: '約200の国・地域', tier: 1, keys: '国 外国 海外 地域 国家' },
    { path: '/world/map', label: '世界地図', icon: MapIcon, desc: '地図で見る経済の状態', tier: 1, keys: '地図 マップ' },
    { path: '/world/fx', label: '為替', icon: ArrowLeftRight, desc: '通貨の相場', tier: 1, keys: '為替 FX ドル ユーロ 円高 円安 通貨' },
    { path: '/world/commodities', label: '商品市場', icon: Gem, desc: '原油・金・穀物など', keys: '原油 石油 金 穀物 コモディティ 資源' },
    { path: '/world/industries', label: '業界動向', icon: Factory, desc: '産業ごとの景況感', keys: '産業 業界 景況' },
    { path: '/world/rank', label: '世界経済ランキング', icon: Trophy, desc: 'GDP・成長率・人口などの順位', keys: 'ランキング 順位 GDP 人口' },
    { path: '/world/geo', label: '世界情勢', icon: Siren, desc: '社会不安・外交・制裁・紛争・和平と復興（架空の出来事）', tier: 1, keys: '世界情勢 情勢 地政学 紛争 戦争 デモ ストライキ 社会不安 制裁 外交 関係 和平 停戦 復興 政治危機 内戦 緊張' },
    { path: '/themes', label: '経済テーマ', icon: ScrollText, desc: '世界経済と株式市場の出来事を予兆から決着まで追う（架空）', tier: 2, keys: 'テーマ 案件 出来事 予兆 続報 決着 公開買付け TOB 株主総会 優待 株主割当 増資 分割 併合 指数 採用 上場 IPO テンバガー 粉飾 救済' },
    { path: '/groups', label: '企業グループ', icon: Building2, desc: '会社どうしの買収・子会社・持株会社・商品・技術・国の盛衰（架空）', tier: 2, keys: '会社を買う 会社を買収 企業を買う 企業グループ グループ 財閥 コングロマリット 子会社 孫会社 親会社 持株会社 ホールディングス 買収 M&A 公開買付け TOB 合併 再編 連結 のれん 商品 製品 供給網 サプライチェーン 技術 AI 脱炭素 核融合 宇宙 国の興亡 台頭 衰退 経済連合 通貨統合' },
    { path: '/z', label: 'Z（SNS）', icon: AtSign, desc: 'ゲーム内SNS：ニュース・噂・予想の投稿（架空のアカウント）', tier: 2, keys: 'SNS Z ツイート 投稿 噂 うわさ タイムライン フォロー 予想 インフルエンサー 公式アカウント' },
    { path: '/politics', label: '政治・選挙', icon: Vote, desc: '各国の政権・議会・選挙・政策', tier: 1, keys: '政治 選挙 政党 議会 国会 政権 内閣 首相 大統領 連立 与党 野党 支持率 法案 政策 解散 総選挙 政治家 指導者 後継者 派閥 党首 歴代 公約 マニフェスト 連立合意 公約追跡 公約比較 有権者 組閣' },
    { path: '/bank/cb', label: '中央銀行', icon: Landmark, desc: '政策金利と金融政策', keys: '日銀 中銀 政策金利 金融政策 利上げ 利下げ' },
    { path: '/world/trade', label: '国際貿易', icon: Ship, desc: '22品目の輸出国・輸入国・価格', sub: true, tier: 3, keys: '貿易 輸出 輸入 関税' },
    { path: '/world/orgs', label: '経済圏・国際組織', icon: Network, desc: 'G7・EU・ASEAN・OPECなど', sub: true, tier: 3, keys: 'G7 EU ASEAN OPEC 国連 組織' },
  ] },
  { id: 'news', section: 'world', label: 'ニュース・予定', items: [
    { path: '/news', label: '経済ニュース', icon: Newspaper, desc: '重要・保有銘柄・自社事業に関係', tier: 1, keys: 'ニュース 報道 出来事 記事' },
    { path: '/calendar', label: '経済カレンダー', icon: CalendarDays, desc: '決算・指標・会合の予定', tier: 1, keys: '予定 カレンダー 決算 指標 日程' },
    { path: '/world/history', label: '経済イベント履歴', icon: ScrollText, desc: '過去の出来事', sub: true, tier: 3, keys: '歴史 過去 出来事' },
    { path: '/world/report', label: '年次レポート', icon: FileBarChart, desc: '1年のまとめ', sub: true, tier: 3, keys: 'レポート 年報 まとめ' },
  ] },
  { id: 'fun', section: 'more', label: '娯楽', items: [
    { path: '/casino', label: 'カジノ', icon: Dices, desc: 'ルーレット・スロット・カード', tier: 1, keys: 'カジノ ギャンブル ゲーム 賭け' },
    { path: '/lottery', label: '宝くじ', icon: Ticket, desc: 'ジャンボ・ロト・スクラッチ', tier: 1, keys: '宝くじ ロト ナンバーズ スクラッチ ジャンボ くじ' },
    { path: '/racing', label: '競馬', icon: Flag, desc: 'レースと馬券', tier: 1, keys: '競馬 馬券 レース 馬 WIN5' },
    { path: '/casino/roulette', label: 'ルーレット', icon: CircleDot, sub: true, keys: 'ルーレット' },
    { path: '/casino/slots', label: 'ビデオスロット', icon: Cherry, sub: true, keys: 'スロット' },
    { path: '/casino/classic', label: 'クラシックスロット', icon: Cherry, sub: true, keys: 'スロット' },
    { path: '/casino/blackjack', label: 'ブラックジャック', icon: Spade, sub: true, keys: 'トランプ 21' },
    { path: '/casino/baccarat', label: 'バカラ', icon: Club, sub: true, keys: 'トランプ' },
    { path: '/casino/dice', label: 'ダイス', icon: Dice5, sub: true, keys: 'サイコロ' },
    { path: '/casino/poker', label: 'ビデオポーカー', icon: Diamond, sub: true, keys: 'ポーカー トランプ' },
    { path: '/casino/hilo', label: 'ハイ＆ロー', icon: ArrowUpDown, sub: true, keys: 'ハイロー トランプ' },
    { path: '/casino/stats', label: 'カジノの統計・履歴', icon: BarChart3, sub: true, keys: '統計 自己制限 履歴' },
  ] },
  { id: 'misc', section: 'more', label: '記録・設定', items: [
    { path: '/achievements', label: '実績・称号', icon: Trophy, desc: '解除した実績とランク', keys: '実績 称号 トロフィー ランク' },
    { path: '/settings', label: '設定・セーブデータ', icon: Cog, desc: 'テーマ・音・速さ・通知・保存', tier: 1, keys: '設定 セーブ 保存 ロード 音 サウンド 音量 テーマ ダーク 通知 速さ 難易度 バックアップ 初期化' },
    { path: '/help', label: 'ヘルプ・遊び方', icon: HelpCircle, desc: '各機能の説明と最初の進め方', keys: 'ヘルプ 使い方 遊び方 説明 チュートリアル' },
  ] },
];

/** ハブには出さないが、検索で直接開ける画面（各アプリの中のタブ） */
export const DEEP_LINKS: (NavItem & { parent: string })[] = [
  { path: '/world/geo/demo', label: 'デモ・ストライキ', parent: '世界情勢', icon: Megaphone, keys: 'デモ ストライキ 抗議 社会不安' },
  { path: '/world/geo/sanc', label: '経済制裁', parent: '世界情勢', icon: Ban, keys: '制裁 禁輸 輸出規制 資産凍結' },
  { path: '/world/geo/conflict', label: '紛争・戦争', parent: '世界情勢', icon: Flame, keys: '紛争 戦争 国際危機' },
  { path: '/world/geo/mil', label: '軍事力', parent: '世界情勢', icon: Shield, keys: '軍事力 軍事費 兵員 現役 予備役 戦車 戦闘機 艦艇 核弾頭 ランキング 防衛費' },
  { path: '/world/geo/peace', label: '和平・復興', parent: '世界情勢', icon: Handshake, keys: '和平 停戦 復興 交渉' },
  { path: '/world/geo/terr', label: '領土と講和', parent: '世界情勢', icon: Handshake, keys: '領土 占領 割譲 講和 条約 賠償 凍結 領土台帳 奪還' },
  { path: '/world/geo/diplo', label: '外交関係', parent: '世界情勢', icon: Users, keys: '外交 二国間 関係 同盟' },
  { path: '/world/geo/settings', label: '世界情勢の設定', parent: '世界情勢', icon: Siren, keys: '発生頻度 紛争 設定' },
  { path: '/bank/deposit', label: '預金', parent: '銀行', icon: Wallet, desc: '普通預金・定期預金', keys: '貯金 定期 預ける 利息' },
  { path: '/bank/loan', label: 'ローン（個人）', parent: '銀行', icon: CreditCard, desc: '借りる・返す・審査', keys: '借入 借金 融資 カードローン 返済 資金不足' },
  { path: '/bank/score', label: '信用スコア', parent: '銀行', icon: Gauge, desc: 'スコアと上げ方', keys: 'クレジットスコア 信用 審査' },
  { path: '/bank/banks', label: '銀行比較', parent: '銀行', icon: Landmark, desc: '金利・健全性を比べる', keys: '比較 金利' },
  { path: '/bank/history', label: '銀行の取引履歴', parent: '銀行', icon: History, keys: '入出金' },
  { path: '/politics/elections', label: '選挙の予定・結果', parent: '政治・選挙', icon: Vote, desc: '各国の選挙の予定と結果', keys: '選挙 総選挙 大統領選挙 開票 投票 予定' },
  { path: '/politics/cal', label: '世界政治カレンダー', parent: '政治・選挙', icon: Vote, desc: '選挙・公約の発表・党大会・施行・期限の予定', keys: 'カレンダー 予定 日程 党大会 施行 失効 期限 予算 公約' },
  { path: '/politics/list', label: '各国の政治の一覧', parent: '政治・選挙', icon: Vote, desc: '政権・体制・支持率で探す', keys: '政権 体制 民主主義 君主制 一党 軍事政権' },
  { path: '/politics/settings', label: '政治の通知の設定', parent: '政治・選挙', icon: Vote, keys: '選挙 通知 開票速報' },
  { path: '/venture/deals', label: '資金調達中の案件', parent: 'ベンチャー投資', icon: Sprout, desc: '出資を募集している未上場企業', keys: 'ベンチャー 案件 シード シリーズA 出資' },
  { path: '/venture/rank', label: '注目企業ランキング', parent: 'ベンチャー投資', icon: Trophy, keys: 'ベンチャー ユニコーン 評価額' },
  { path: '/venture/pf', label: 'ベンチャー投資のポートフォリオ', parent: 'ベンチャー投資', icon: Briefcase, keys: '未上場株 持分 希薄化' },
  { path: '/venture/ipo', label: 'IPO予定のベンチャー企業', parent: 'ベンチャー投資', icon: Rocket, keys: '上場予定 IPO ロックアップ' },
  { path: '/venture/history', label: 'ベンチャー投資の成功・失敗', parent: 'ベンチャー投資', icon: History, keys: '買収 倒産 実績' },
  { path: '/venture/vc', label: 'VCファンドの運営', parent: 'ベンチャー投資', icon: Building2, keys: 'ファンド LP 管理報酬 成功報酬 キャリー ベンチャーキャピタル' },
  { path: '/estate/search', label: '物件検索', parent: '不動産', icon: Search, keys: '物件 探す' },
  { path: '/estate/owned', label: '保有物件', parent: '不動産', icon: HomeIcon, keys: '所有' },
  { path: '/estate/loans', label: '不動産ローン', parent: '不動産', icon: CreditCard, keys: '住宅ローン 返済' },
  { path: '/estate/income', label: '家賃収入', parent: '不動産', icon: Coins, keys: '家賃' },
  { path: '/estate/area', label: '地域分析', parent: '不動産', icon: MapIcon, keys: 'エリア 地価' },
  { path: '/funds/income', label: '分配金・履歴', parent: '投資信託', icon: Coins, keys: '分配金' },
  { path: '/dividend/calendar', label: '配当カレンダー', parent: '配当金管理', icon: CalendarDays, keys: '権利落ち 支払日' },
  { path: '/advisor/chat', label: 'AIチャット', parent: 'アドバイザー', icon: AiMark, keys: 'チャット 質問 AI' },
  { path: '/advisor/props', label: '売買の提案', parent: 'アドバイザー', icon: Sparkles, keys: '提案 おすすめ' },
  { path: '/advisor/plan', label: '資産運用プラン', parent: 'アドバイザー', icon: Target, keys: 'プラン 目標 配分' },
  { path: '/advisor/contract', label: 'アドバイザー契約', parent: 'アドバイザー', icon: Receipt, keys: '契約 自動運用' },
  { path: '/career/perks', label: 'スキル活用', parent: '仕事・キャリア', icon: Sparkles },
  { path: '/career/history', label: 'キャリア履歴', parent: '仕事・キャリア', icon: History },
  { path: '/learn/history', label: '学習履歴', parent: 'スキル', icon: History },
  { path: '/lottery/tickets', label: '購入済み・当選確認', parent: '宝くじ', icon: Ticket, keys: '当選 受け取り' },
  { path: '/lottery/results', label: '当選番号', parent: '宝くじ', icon: Ticket, keys: '結果' },
  { path: '/racing/tickets', label: '馬券履歴', parent: '競馬', icon: Ticket },
  { path: '/racing/results', label: 'レース結果', parent: '競馬', icon: Flag },
];

export const SECTIONS: { id: SectionId; label: string; path: string; desc: string }[] = [
  { id: 'home', label: 'ホーム', path: '/', desc: '資産と対応が必要な事項' },
  { id: 'invest', label: '投資', path: '/hub/invest', desc: '株式・投資信託・銀行・不動産' },
  { id: 'biz', label: '仕事・経営', path: '/hub/biz', desc: '会社経営・個人事業・キャリア・学習' },
  { id: 'world', label: '世界', path: '/hub/world', desc: '世界経済・為替・ニュース' },
  { id: 'more', label: 'メニュー', path: '/more', desc: 'すべての機能・検索・お気に入り' },
];

const under = (cur: string, ps: string[]) => ps.some((p) => cur === p || cur.startsWith(p + '/'));

/** 画面がどの分類にあるか */
export function sectionOf(cur: string): SectionId {
  if (cur === '/' || under(cur, ['/advisor', '/inbox'])) return 'home';
  if (cur === '/hub/invest') return 'invest';
  if (cur === '/hub/biz') return 'biz';
  if (cur === '/hub/world') return 'world';
  if (cur === '/bank/corp') return 'biz';
  if (cur === '/bank/cb') return 'world';
  if (under(cur, ['/market', '/stock', '/stocks', '/lstock', '/portfolio', '/funds', '/fund', '/etf', '/dividend', '/estate', '/bonds', '/sectors', '/history', '/bank', '/venture'])) return 'invest';
  if (under(cur, ['/firm', '/conv', '/solo', '/career', '/learn'])) return 'biz';
  if (under(cur, ['/world', '/news', '/calendar', '/politics', '/themes', '/groups', '/z'])) return 'world';
  return 'more';
}

/** いちばん具体的に一致する項目（一覧の「いまここ」の表示に使う） */
export function activeItem(items: NavItem[], cur: string): string | null {
  let best: string | null = null;
  for (const it of items) {
    const p = it.path;
    const hit = p === '/' ? cur === '/' : cur === p || cur.startsWith(p + '/') || (p === '/market' && cur.startsWith('/stock/')) || (p === '/stocks/search' && cur.startsWith('/lstock/')) || (p === '/funds' && cur.startsWith('/fund/'))
      || (p === '/career/jobs' && cur.startsWith('/career/listing')) || (p === '/learn/courses' && cur.startsWith('/learn/course/'))
      || (p === '/world/countries' && (cur.startsWith('/world/country') || cur.startsWith('/world/n/'))) || (p === '/world/industries' && cur.startsWith('/world/industry/'))
      || (p === '/firm' && cur.startsWith('/firm/') && !cur.startsWith('/firm/new'));
    if (hit && (!best || p.length > best.length)) best = p;
  }
  return best;
}

export const tierOf = (it: NavItem) => it.tier ?? (it.sub ? 3 : 2);

/** 分類ごとの項目（PCのメニュー・分類の切り替えシート） */
export function itemsOf(sec: SectionId, withSub = false): NavItem[] {
  return NAV_GROUPS.filter((g) => g.section === sec).flatMap((g) => g.items).filter((it) => withSub || !it.sub);
}
export const ALL_ITEMS = NAV_GROUPS.flatMap((g) => g.items.map((it) => ({ ...it, group: g.label, section: g.section })));
/** 機能の path から項目（ランチャー・お気に入り・最近使った機能の表示） */
export const itemByPath = (path: string) => ALL_ITEMS.find((x) => x.path === path) ?? DEEP_LINKS.map((d) => ({ ...d, group: d.parent, section: sectionOf(d.path) })).find((x) => x.path === path);
/** 画面の path から、その画面が属する機能（最近使った機能の記録に使う） */
export function featureOf(cur: string): string | null {
  if (cur.startsWith('/hub/')) return null;
  return activeItem([...ALL_ITEMS, ...DEEP_LINKS], cur);
}

/** 詳細画面の戻る先と、そのラベル（一覧から入る画面だけ） */
export function parentOf(cur: string): { path: string; label: string } | null {
  const p = cur.split('/').filter(Boolean);
  if (p[0] === 'stock' && p[1]) return { path: '/market', label: '株式市場' };
  if (p[0] === 'etf' && p[1]) return { path: '/etf', label: '国・業種別ETF' };
  if (p[0] === 'lstock' && p[1]) return { path: '/stocks/search', label: '銘柄検索' };
  if (p[0] === 'stocks' && p[1]) return { path: '/stocks', label: '株式投資' };
  if (p[0] === 'fund' && p[1]) return { path: '/funds', label: '投資信託・ETF' };
  if (p[0] === 'firm' && p[1]) return { path: '/firm', label: '会社経営' };
  if (p[0] === 'world' && p[1] === 'n' && p[2]) return { path: '/world/countries', label: '国・地域' };
  if (p[0] === 'world' && (p[1] === 'country' || p[1] === 'industry') && p[2]) return p[1] === 'country' ? { path: '/world', label: '世界経済' } : { path: '/world/industries', label: '業界動向' };
  if (p[0] === 'career' && p[1] === 'listing') return { path: '/career/jobs', label: '求人検索' };
  if (p[0] === 'career' && p[1] === 'roadmap' && p[2]) return { path: '/career/roadmap', label: 'キャリアロードマップ' };
  if (p[0] === 'learn' && p[1] === 'course') return { path: '/learn/courses', label: '講座一覧' };
  if (p[0] === 'casino' && p[1]) return { path: '/casino', label: 'カジノ' };
  if (p[0] === 'estate' && p[1] === 'p') return { path: '/estate', label: '不動産投資' };
  if (p[0] === 'bank' && p[1] === 'b') return { path: '/bank/banks', label: '銀行比較' };
  if (p[0] === 'venture' && p[1] === 'c') return { path: '/venture/deals', label: '資金調達中の案件' };
  if (p[0] === 'world' && p[1] === 'geo' && (p[2] === 'e' || p[2] === 'c') && p[3]) return { path: '/world/geo', label: '世界情勢' };
  if (p[0] === 'world' && p[1] === 'geo' && p[2] === 'mil' && p[3]) return { path: '/world/geo/mil', label: '軍事力' };
  if (p[0] === 'themes' && p[1] === 'c') return { path: '/themes', label: '経済テーマ' };
  if (p[0] === 'groups' && ['g', 'e'].includes(p[1]) && p[2]) return { path: '/groups', label: '企業グループ' };
  if (p[0] === 'groups' && p[1] === 'deal' && p[2]) return { path: '/groups/deals', label: '買収・再編' };
  if (p[0] === 'z' && p[1]) return { path: '/z', label: 'Z（SNS）' };
  if (p[0] === 'politics' && p[1] === 'c') return { path: '/politics', label: '政治・選挙' };
  if (p[0] === 'politics' && p[1] === 'p') return { path: '/politics', label: '政治・選挙' };
  return null;
}

/** 画面の名前（現在地の表示用） */
export function titleOf(cur: string): string {
  if (cur.startsWith('/hub/')) return SECTIONS.find((s) => s.path === cur)?.label ?? SIMPLE_SECTIONS.find((s) => s.path === cur)?.label ?? 'ホーム';
  if (cur === '/more') return 'メニュー';
  const all = [...ALL_ITEMS, ...DEEP_LINKS];
  const it = all.find((x) => x.path === activeItem(all, cur));
  return it?.label ?? 'ホーム';
}

// ---------------------------------------------------------------- シンプル表示の分類（v43）
// シンプル表示の下部ナビ・PCのメニュー・分類ハブは、ここの5分類（ホーム／投資／経営／資産／その他）で作る。
// 中身は上の NAV_GROUPS・DEEP_LINKS から path ごとに振り分けるので、画面を足しても漏れない（tests/display_style.test.ts が全機能の到達を検査）
export type SimpleSecId = 'home' | 'invest' | 'biz' | 'assets' | 'other';
export const SIMPLE_SECTIONS: { id: SimpleSecId; label: string; path: string; desc: string }[] = [
  { id: 'home', label: 'ホーム', path: '/', desc: '資産と今日の出来事' },
  { id: 'invest', label: '投資', path: '/hub/invest', desc: '株式・投資信託・ETF・積立' },
  { id: 'biz', label: '経営', path: '/hub/biz', desc: '会社経営・個人事業・不動産・仕事' },
  { id: 'assets', label: '資産', path: '/hub/assets', desc: '保有資産・銀行・配当・取引履歴' },
  { id: 'other', label: 'その他', path: '/hub/other', desc: '娯楽・世界経済・ニュース・設定' },
];

/** シンプル表示での分類（画面の path から） */
export function simpleSectionOf(cur: string): SimpleSecId {
  if (cur === '/') return 'home';
  if (cur === '/hub/invest') return 'invest';
  if (cur === '/hub/biz') return 'biz';
  if (cur === '/hub/assets') return 'assets';
  if (cur === '/hub/other' || cur === '/hub/world' || cur === '/more') return 'other';
  if (cur === '/bank/corp') return 'biz';
  if (cur === '/bank/cb') return 'other';
  if (under(cur, ['/dividend/stocks'])) return 'invest';
  if (under(cur, ['/portfolio', '/bank', '/dividend', '/history'])) return 'assets';
  if (under(cur, ['/market', '/stock', '/stocks', '/lstock', '/etf', '/funds', '/fund', '/bonds', '/sectors', '/venture'])) return 'invest';
  if (under(cur, ['/firm', '/conv', '/solo', '/career', '/learn', '/estate'])) return 'biz';
  return 'other';
}

/** 分類の中の見出し（元の分類名をシンプル表示の分類に合わせて言い換える） */
const SIMPLE_GROUP_LABEL: Record<string, string> = {
  'money:invest': '投資信託・債券・ベンチャー', 'money:assets': '資産・お金の管理', 'money:biz': '不動産',
  'home:other': 'アドバイザー・通知', 'world:other': '世界経済', 'news:other': 'ニュース・予定', 'fun:other': '遊ぶ（娯楽）', 'misc:other': '記録・設定・ヘルプ',
  'firm:biz': '会社・事業', 'career:biz': '仕事・キャリア', 'learn:biz': '学習・資格', 'stocks:invest': '株式',
};
export interface SimpleGroup { id: string; label: string; items: (NavItem & { group: string })[] }
/** シンプル表示の分類ごとの機能（見出しごと）。ハブ・PCのメニュー・分類の切り替えシートで使う */
export function simpleGroups(sec: SimpleSecId): SimpleGroup[] {
  const out: SimpleGroup[] = [];
  for (const g of NAV_GROUPS) {
    const items = g.items.filter((it) => it.path !== '/' && simpleSectionOf(it.path) === sec).map((it) => ({ ...it, group: g.label }));
    if (!items.length) continue;
    out.push({ id: `${g.id}:${sec}`, label: SIMPLE_GROUP_LABEL[`${g.id}:${sec}`] ?? g.label, items });
  }
  // 不動産は会社経営の後、娯楽はその他の先頭（よく使う順）
  if (sec === 'other') out.sort((a, b) => Number(b.id.startsWith('fun:')) - Number(a.id.startsWith('fun:')));
  return out;
}
