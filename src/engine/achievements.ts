import type { GameState } from './types';
import { rivalsOn } from './features';

export interface Achievement {
  id: string;
  name: string;
  desc: string;
  check: (s: GameState, total: number) => boolean;
}

const sells = (s: GameState) => s.trades.filter((t) => t.side === 'sell');

/** 開始資金がすでに到達額以上なら、到達の実績にしない（多い資金で始めて自動で解除されないように） */
const fromBelow = (s: GameState, v: number) => (s.startCash ?? 1_000_000) < v;

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first-buy', name: 'はじめての一株', desc: '初めて株式を購入する', check: (s) => s.trades.some((t) => t.side === 'buy') },
  { id: 'first-profit', name: '利益確定', desc: '利益が出た状態で売却する', check: (s) => s.stats.tradesWon > 0 },
  { id: 'first-div', name: '配当生活の第一歩', desc: '初めて配当金を受け取る', check: (s) => s.stats.dividends > 0 },
  { id: 'div-100k', name: 'インカムゲイン', desc: '配当金を累計10万円受け取る', check: (s) => s.stats.dividends >= 100_000 },
  { id: 'diversify', name: '分散投資家', desc: '5つ以上のセクターの株を同時に保有する', check: (s) => {
    const secs = new Set<string>();
    for (const [id, h] of Object.entries(s.holdings)) if (h.shares > 0) secs.add(s.companies.find((c) => c.id === id)?.sector ?? '');
    return secs.size >= 5;
  } },
  { id: 'limit-fill', name: '待ち伏せ', desc: '指値注文を約定させる', check: (s) => s.trades.some((t) => t.orderType === 'limit') },
  { id: 'stop-fill', name: '損切りの規律', desc: '逆指値注文を約定させる', check: (s) => s.trades.some((t) => t.orderType === 'stop') },
  { id: 'trade-1m', name: '百万の利益', desc: '一度の売却で100万円以上の利益を確定する', check: (s) => s.stats.bestTrade >= 1_000_000 },
  { id: 'trades-50', name: '常連トレーダー', desc: '売却を50回行う', check: (s) => sells(s).length >= 50 || s.stats.tradesClosed >= 50 },
  { id: 'casino-first', name: 'いらっしゃいませ', desc: 'カジノで初めて遊ぶ', check: (s) => s.stats.casinoRounds > 0 },
  { id: 'roulette-straight', name: '一点読み', desc: 'ルーレットのストレートベットを当てる', check: (s) => s.casino.some((c) => c.game === 'roulette' && c.detail.includes('ストレート的中')) },
  { id: 'slot-big', name: 'ビッグウィン', desc: 'スロットでベット額の50倍以上を当てる', check: (s) => s.casino.some((c) => c.game.startsWith('slot') && c.payout >= c.bet * 50 && c.bet > 0) },
  { id: 'jackpot', name: 'ジャックポット', desc: 'スロットでジャックポットを当てる', check: (s) => s.stats.jackpots > 0 },
  { id: 'streak-5', name: '波に乗る', desc: 'カジノで5連勝する', check: (s) => s.stats.maxWinStreak >= 5 },
  { id: 'blackjack', name: 'ナチュラル21', desc: 'ブラックジャックで最初の2枚で21を出す', check: (s) => s.casino.some((c) => c.game === 'blackjack' && c.detail.includes('ブラックジャック')) },
  { id: 'rank-5m', name: '中級投資家', desc: '総資産500万円に到達する', check: (s, t) => t >= 5_000_000 && fromBelow(s, 5_000_000) },
  { id: 'rank-10m', name: '一千万の壁', desc: '総資産1,000万円に到達する', check: (s, t) => t >= 10_000_000 && fromBelow(s, 10_000_000) },
  { id: 'rank-100m', name: '億り人', desc: '総資産1億円に到達する', check: (s, t) => t >= 100_000_000 && fromBelow(s, 100_000_000) },
  { id: 'rank-1b', name: '大富豪', desc: '総資産10億円に到達する', check: (s, t) => t >= 1_000_000_000 && fromBelow(s, 1_000_000_000) },
  { id: 'landlord', name: '大家さん', desc: '不動産を1件購入する', check: (s) => (s.estate?.stats.bought ?? 0) >= 1 },
  { id: 'estate-baron', name: '不動産王', desc: '不動産を5件以上同時に保有する', check: (s) => (s.estate?.owned.length ?? 0) >= 5 },
  { id: 'rent-10m', name: '家賃収入1,000万円', desc: '家賃収入の累計が1,000万円に達する', check: (s) => (s.estate?.stats.rent ?? 0) >= 10_000_000 },
  { id: 'lottery-hit', name: '当たりくじ', desc: '宝くじで1回に10万円以上当選する', check: (s) => (s.lottery?.stats.biggest ?? 0) >= 100_000 },
  { id: 'lottery-big', name: '億り人の夢', desc: '宝くじで1回に1,000万円以上当選する', check: (s) => (s.lottery?.stats.biggest ?? 0) >= 10_000_000 },
  { id: 'racing-hit', name: '初的中', desc: '馬券を的中させる', check: (s) => (s.racing?.stats.hitTickets ?? 0) >= 1 },
  { id: 'racing-big', name: '万馬券', desc: '1枚の馬券で100万円以上の払戻を受ける', check: (s) => (s.racing?.stats.best ?? 0) >= 1_000_000 },
  { id: 'ipo-win', name: '抽選当選', desc: '新規上場（IPO）の抽選に当選する', check: (s) => !!s.achievements['__ipo-win'] },
  { id: 'tob-gain', name: 'プレミアム', desc: 'TOB・MBO・経営統合で保有株を利益付きで手放す', check: (s) => !!s.achievements['__tob-gain'] },
  { id: 'survive-crisis', name: '嵐を越えて', desc: '金融危機を資産を減らさずに乗り切る', check: (s) => !!s.achievements['__crisis-ok'] },
  { id: 'conv-first', name: 'オーナーデビュー', desc: 'コンビニを開店する', check: (s) => s.conv.stores.length > 0 },
  { id: 'conv-5', name: '地域の顔', desc: 'コンビニを5店舗経営する', check: (s) => s.conv.stores.length >= 5 },
  { id: 'conv-20', name: 'チェーンストア', desc: 'コンビニを20店舗経営する', check: (s) => s.conv.stores.length >= 20 },
  { id: 'conv-100k', name: '黒字経営', desc: 'コンビニ全体で1日の純利益10万円を達成する', check: (s) => { const h = s.conv.chainHistory; const r = h[h.length - 1]; return !!r && r.rev - r.cogs - r.waste - r.wages - r.rent - r.util - r.logi - r.maint - r.other + r.income >= 100_000; } },
  { id: 'conv-franchise', name: 'フランチャイザー', desc: '加盟店を募集する', check: (s) => s.conv.franchises.length > 0 },
  { id: 'year-1', name: '一年目', desc: 'ゲーム内で240日を過ごす', check: (s) => s.tick / 8 >= 240 },
  { id: 'comeback', name: '不死鳥', desc: '総資産50万円未満から100万円以上に回復する', check: (s, t) => !!s.achievements['__low'] && t >= 1_000_000 },
];

// ===== v31：ライバル・資産家ランキング・人間関係（参加中だけ。旧セーブで参加時にすでに満たしていたものは s.rv.atJoin に記録し、画面で区別する） =====
const rv = (s: GameState) => (rivalsOn() && s.rv && s.rv.list.length ? s.rv : null);
const relCount = (s: GameState, f: (r: NonNullable<GameState['rv']>['list'][number]) => boolean) => (rv(s)?.list.filter(f).length ?? 0);
const rvA = (s: GameState, k: string) => rv(s)?.ach[k] ?? 0;
export const RIVAL_ACHIEVEMENTS: Achievement[] = [
  { id: 'rv-meet', name: 'はじめまして', desc: 'ライバルと初めて面会する', check: (s) => relCount(s, (r) => r.rel.n > 0) >= 1 },
  { id: 'rv-meet10', name: '顔が広い', desc: '10人のライバルと面識を持つ', check: (s) => relCount(s, (r) => r.rel.n > 0) >= 10 },
  { id: 'rv-friend', name: '友人', desc: 'ライバルと友人になる（好感度35以上）', check: (s) => relCount(s, (r) => r.rel.like >= 35) >= 1 },
  { id: 'rv-bestfriend', name: '親友', desc: 'ライバルと親友になる', check: (s) => relCount(s, (r) => r.rel.like >= 70 && r.rel.trust >= 65) >= 1 },
  { id: 'rv-partner', name: 'ビジネスパートナー', desc: 'ライバルと共同事業・提携を結ぶ', check: (s) => relCount(s, (r) => r.rel.tags.includes('partner')) >= 1 },
  { id: 'rv-mentor', name: '師弟', desc: 'ライバルと師弟の関係になる', check: (s) => relCount(s, (r) => r.rel.tags.includes('mentor') || r.rel.tags.includes('pupil')) >= 1 },
  { id: 'rv-nemesis', name: '宿敵', desc: 'ライバルと宿敵の関係になる', check: (s) => relCount(s, (r) => r.rel.tags.includes('nemesis')) >= 1 },
  { id: 'rv-rank25', name: 'ランキング上位へ', desc: '資産家ランキングで25位以内に入る', check: (s) => !!rv(s) && rv(s)!.me.best > 0 && rv(s)!.me.best <= 25 },
  { id: 'rv-rank20', name: '注目の資産家', desc: '資産家ランキングで20位以内に入る', check: (s) => !!rv(s) && rv(s)!.me.best > 0 && rv(s)!.me.best <= 20 },
  { id: 'rv-rank10', name: '十傑', desc: '資産家ランキングで10位以内に入る', check: (s) => !!rv(s) && rv(s)!.me.best > 0 && rv(s)!.me.best <= 10 },
  { id: 'rv-rank3', name: '表彰台', desc: '資産家ランキングで3位以内に入る', check: (s) => !!rv(s) && rv(s)!.me.best > 0 && rv(s)!.me.best <= 3 },
  { id: 'rv-top1', name: '世界一の資産家', desc: '資産家ランキングで1位になる', check: (s) => !!rv(s) && rv(s)!.me.best === 1 },
  { id: 'rv-top1-year', name: '不動の王者', desc: '資産家ランキングの1位を240日続ける', check: (s) => (rv(s)?.me.top1Run ?? 0) >= 240 },
  { id: 'rv-climb', name: '下克上', desc: '最下位近くから10位以内まで上がる', check: (s) => !!rv(s)?.me.wasLow && (rv(s)?.me.rank ?? 99) <= 10 },
  { id: 'rv-pass-kanzaki', name: '同期の背中', desc: '資産額で神崎蓮を抜く', check: (s) => rvA(s, 'pass:1') > 0 },
  { id: 'rv-pass-kurokawa', name: '買収王を超えて', desc: '資産額で黒川修司を抜く', check: (s) => rvA(s, 'pass:6') > 0 },
  { id: 'rv-pass-shinonome', name: '財閥超え', desc: '資産額で東雲宗一郎を抜く', check: (s) => rvA(s, 'pass:10') > 0 },
  { id: 'rv-duel', name: '真剣勝負', desc: 'ライバルとの対決に初めて勝つ', check: (s) => rvA(s, 'duelWin') >= 1 },
  { id: 'rv-duel10', name: '常勝', desc: 'ライバルとの対決に10回勝つ', check: (s) => rvA(s, 'duelWin') >= 10 },
  { id: 'rv-giant', name: '巨人殺し', desc: '資産が10倍以上の相手に対決で勝つ', check: (s) => !!rv(s)?.titles.some((t) => t.id === 'giant') },
  { id: 'rv-rescue', name: '救いの手', desc: '困っているライバルを助ける（融資・援助・再建）', check: (s) => rvA(s, 'rescue') + rvA(s, 'aid') >= 1 },
  { id: 'rv-rescue3', name: '恩人', desc: 'ライバルを3回助ける', check: (s) => rvA(s, 'rescue') + rvA(s, 'aid') >= 3 },
  { id: 'rv-favor', name: '情けは人のためならず', desc: '助けたライバルから恩返しを受ける', check: (s) => rvA(s, 'favor') >= 1 },
  { id: 'rv-jv', name: '共同出資', desc: 'ライバルと共同事業を始める', check: (s) => rvA(s, 'jv') >= 1 },
  { id: 'rv-buyout', name: '買収', desc: 'ライバルの会社を買い取る', check: (s) => rvA(s, 'buyout') >= 1 },
];
ACHIEVEMENTS.push(...RIVAL_ACHIEVEMENTS);
