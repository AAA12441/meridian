// 投資信託・ETF の定義（すべて架空。現実のファンドとの対応は docs/FUND_DATABASE.md の開発専用欄のみ）
import type { Company } from '../types';
import type { CountryId, IndustryId } from '../wx/types';

export type FundId =
  | 'gac' | 'dm' | 'em' | 'mzx' | 'a500' | 'atm' | 't100' | 'nt10' | 'hdv' | 'dgr'
  | 'semi' | 'airo' | 'cyber' | 'energy' | 'nuke' | 'space' | 'infra' | 'health' | 'reit'
  | 'bond' | 'gold' | 'bal' | 'act'
  // v12.4：配当ファンド
  | 'ahd' | 'adq' | 'ahy' | 'mreit' | 'geinc' | 'gutil' | 'binc';

export type FundCat = 'global' | 'country' | 'tech' | 'dividend' | 'theme' | 'reit' | 'bond' | 'gold' | 'balanced' | 'active';
export type Rebalance = 'monthly' | 'quarterly' | 'semi' | 'annual';
export type Weighting = 'cap' | 'equal' | 'divcap';

export const CAT_NAME: Record<FundCat, string> = {
  global: '全世界・地域', country: '国別', tech: 'テクノロジー', dividend: '配当', theme: 'テーマ', reit: '不動産', bond: '債券', gold: '金', balanced: 'バランス', active: 'アクティブ',
};
export const REB_NAME: Record<Rebalance, string> = { monthly: '毎月', quarterly: '四半期ごと', semi: '半年ごと', annual: '毎年' };
export const REB_DAYS: Record<Rebalance, number> = { monthly: 20, quarterly: 60, semi: 120, annual: 240 };
export const WEIGHT_NAME: Record<Weighting, string> = { cap: '浮動株調整後の時価総額加重', equal: '均等加重', divcap: '配当額加重（時価総額×配当利回り）' };

/** 組入銘柄を選ぶときに使える世界の情報 */
export interface Universe {
  /** 上場中で、上場廃止の手続き中でない企業 */
  listed: Company[];
  /** 浮動株調整後の時価総額（円） */
  fcap(c: Company): number;
  /** 先進国か（1人あたり GDP で毎回判定するので、成長した国は先進国に移る） */
  developed(cty: CountryId): boolean;
  /** 実効の配当利回り（赤字なら減配） */
  dy(c: Company): number;
  /** 約半年の株価の勢い（対数） */
  mom(c: Company): number;
  /** 配当安全性スコア（0〜100・推定） */
  safety(c: Company): number;
  /** 連続増配年数 */
  streak(c: Company): number;
}

export interface FundDef {
  id: FundId;
  name: string;
  /** 一覧用の短い名前 */
  short: string;
  ticker: string;
  /** 運用会社（架空） */
  mgr: string;
  cat: FundCat;
  /** 'etf' は上場投資信託の扱い（売買はどちらも即時・基準価額で約定） */
  kind: 'mutual' | 'etf';
  /** 年間の信託報酬（%） */
  fee: number;
  /** リスク（1=低い〜5=高い） */
  risk: 1 | 2 | 3 | 4 | 5;
  bench: string;
  policy: string;
  reb: Rebalance;
  weight: Weighting;
  /** 1銘柄の上限比率 */
  capW?: number;
  /** 組入銘柄数の上限 */
  max?: number;
  /** リバランス時の売買コスト（売買額に対する割合。既定 0.02%）。アクティブ運用は売買が多く市場への影響も大きい */
  tradeCost?: number;
  /** 分配型（四半期ごとに配当・利子を分配）。それ以外はファンド内で再投資 */
  dist: boolean;
  /** 毎月分配（分配型のみ） */
  distMonthly?: boolean;
  /** 設定時の純資産（億円）：ほかの投資家の資金 */
  aum0: number;
  logo: { shape: 'globe' | 'flag' | 'chip' | 'bolt' | 'leaf' | 'shield' | 'atom' | 'rocket' | 'bridge' | 'cross' | 'house' | 'bond' | 'gold' | 'scale' | 'spark' | 'crown' | 'wave'; c1: string; c2: string };
  /** 株式ファンドの組入条件 */
  select?: (u: Universe) => Company[];
  /** バランス型：組み入れる他のファンドと比率 */
  mix?: { f: FundId; w: number }[];
}

const TECH: IndustryId[] = ['ai', 'chipdesign', 'foundry', 'semiequip', 'memory', 'datacenter', 'cloud', 'software', 'network', 'optical', 'cyber', 'robotics'];
const SEMI: IndustryId[] = ['chipdesign', 'foundry', 'semiequip', 'memory'];
const by = <T,>(f: (x: T) => number) => (a: T, b: T) => f(b) - f(a);
const inds = (u: Universe, list: IndustryId[]) => u.listed.filter((c) => c.ind && list.includes(c.ind));
const ctyOf = (c: Company) => (c.cty ?? 'mizuho') as CountryId;
const isReit = (c: Company) => c.dv?.pol === 'reit';
/** 配当の持続性：黒字・財務健全・安全性スコアが基準以上 */
const sustainable = (u: Universe, c: Company, minSafety: number) => c.margin > 0 && c.health >= 2 && c.status !== 'distressed' && u.safety(c) >= minSafety;

/** 時価総額の大きい順に、累積で全体の share 割に入るまで（大型・中型株） */
function largeMid(u: Universe, list: Company[], share: number) {
  const s = [...list].sort(by((c) => u.fcap(c)));
  const total = s.reduce((a, c) => a + u.fcap(c), 0);
  const out: Company[] = [];
  let acc = 0;
  for (const c of s) { if (acc / total >= share && out.length >= 5) break; out.push(c); acc += u.fcap(c); }
  return out;
}

export const MGR = {
  meridian: 'メリディアン・アセットマネジメント',
  alm: 'アルム・インベストメンツ',
  mizuho: '瑞穂インデックス投信',
  north: 'ノルド・キャピタル',
} as const;

export const FUND_DEFS: FundDef[] = [
  {
    id: 'gac', name: 'メリディアン全世界株式インデックス', short: '全世界株式', ticker: 'MACW', mgr: MGR.meridian, cat: 'global', kind: 'mutual', fee: 0.06, risk: 4,
    bench: 'メリディアン全世界株価指数（MACW指数）', reb: 'quarterly', weight: 'cap', dist: false, aum0: 8000,
    policy: '22か国の上場企業のうち、時価総額の大きい順に世界全体の約95%を占める大型・中型株へ、浮動株調整後の時価総額の比率で投資します。国の比率は各国の株式市場の大きさで決まるため、成長した国の比率は自然に上がります。',
    logo: { shape: 'globe', c1: '#2f6b6b', c2: '#d1a954' },
    select: (u) => largeMid(u, u.listed, 0.95),
  },
  {
    id: 'dm', name: 'メリディアン先進国株式インデックス（瑞穂除く）', short: '先進国株式', ticker: 'MADM', mgr: MGR.meridian, cat: 'global', kind: 'mutual', fee: 0.1, risk: 4,
    bench: 'メリディアン先進国株価指数（瑞穂除く）', reb: 'quarterly', weight: 'cap', dist: false, aum0: 2500,
    policy: '1人あたりの所得が高い先進国（瑞穂を除く）の大型・中型株に投資します。先進国かどうかはリバランスのたびに判定するため、新興国が豊かになると組入対象に加わります。',
    logo: { shape: 'globe', c1: '#23395b', c2: '#9fb0cc' },
    select: (u) => largeMid(u, u.listed.filter((c) => ctyOf(c) !== 'mizuho' && u.developed(ctyOf(c))), 0.9),
  },
  {
    id: 'em', name: 'メリディアン新興国株式インデックス', short: '新興国株式', ticker: 'MAEM', mgr: MGR.meridian, cat: 'global', kind: 'mutual', fee: 0.25, risk: 5,
    bench: 'メリディアン新興国株価指数', reb: 'quarterly', weight: 'cap', capW: 0.12, dist: false, aum0: 900,
    policy: '1人あたりの所得が先進国の水準に届かない国の上場企業に、時価総額の比率で投資します。1銘柄は最大12%。高い成長が期待できる一方、為替や政治・資源価格の影響を強く受けます。',
    logo: { shape: 'spark', c1: '#7a2f5a', c2: '#d08a2a' },
    select: (u) => u.listed.filter((c) => !u.developed(ctyOf(c))),
  },
  {
    id: 'mzx', name: '瑞穂株式インデックス', short: '瑞穂株式', ticker: 'MZTX', mgr: MGR.mizuho, cat: 'country', kind: 'etf', fee: 0.1, risk: 3,
    bench: 'MERIDIAN 総合指数（瑞穂国の上場企業）', reb: 'quarterly', weight: 'cap', dist: true, aum0: 3000,
    policy: '瑞穂国の上場企業すべてに時価総額の比率で投資する上場投資信託（ETF）です。円建てなので為替の影響はありません。四半期ごとに配当を分配します。',
    logo: { shape: 'flag', c1: '#1d3b6e', c2: '#c8a24a' },
    select: (u) => u.listed.filter((c) => ctyOf(c) === 'mizuho'),
  },
  {
    id: 'a500', name: 'アルメリア大型株インデックス', short: 'アルメリア大型株', ticker: 'ALMC', mgr: MGR.alm, cat: 'country', kind: 'mutual', fee: 0.08, risk: 4,
    bench: 'アルメリア大型株指数', reb: 'quarterly', weight: 'cap', max: 500, dist: false, aum0: 6000,
    policy: 'アルメリア連邦の上場企業から、時価総額・財務の健全性で選んだ大型優良株（最大500社。適格企業がそれより少なければその社数）に、時価総額の比率で投資します。',
    logo: { shape: 'crown', c1: '#23395b', c2: '#b8862e' },
    select: (u) => largeMid(u, u.listed.filter((c) => ctyOf(c) === 'armelia' && c.health >= 2), 0.97),
  },
  {
    id: 'atm', name: 'アルメリア株式市場インデックス（全体）', short: 'アルメリア全体', ticker: 'ALTM', mgr: MGR.alm, cat: 'country', kind: 'etf', fee: 0.08, risk: 4,
    bench: 'アルメリア総合株価指数', reb: 'quarterly', weight: 'cap', dist: false, aum0: 2000,
    policy: 'アルメリア連邦に上場するすべての企業（大型・中型・小型）に、時価総額の比率で投資するETFです。',
    logo: { shape: 'flag', c1: '#23395b', c2: '#ece4d0' },
    select: (u) => u.listed.filter((c) => ctyOf(c) === 'armelia'),
  },
  {
    id: 't100', name: 'グローバル・テック・リーダーズ', short: 'テック・リーダーズ', ticker: 'GTLD', mgr: MGR.alm, cat: 'tech', kind: 'etf', fee: 0.2, risk: 5,
    bench: 'メリディアン・テクノロジー大型株指数', reb: 'quarterly', weight: 'cap', capW: 0.12, max: 100, dist: false, aum0: 3500,
    policy: 'AI・半導体・クラウド・ソフトウェア・通信機器・ロボティクスなどのテクノロジー企業から、時価総額の大きい順に最大100社を選び、時価総額の比率で投資します。1銘柄は最大12%。',
    logo: { shape: 'chip', c1: '#2d3a4a', c2: '#5b8def' },
    select: (u) => inds(u, TECH).sort(by((c) => u.fcap(c))).slice(0, 100),
  },
  {
    id: 'nt10', name: 'ネクストテック・トップ10', short: 'ネクストテック10', ticker: 'NXT10', mgr: MGR.north, cat: 'tech', kind: 'mutual', fee: 0.35, risk: 5,
    bench: 'なし（集中投資型）', reb: 'quarterly', weight: 'equal', max: 10, dist: false, aum0: 600,
    policy: 'テクノロジー大型株（時価総額の上位40社）のうち、売上成長率と株価の勢いが高い10社に均等に投資し、四半期ごとに入れ替えと均等への調整を行います。値動きは非常に大きくなります。',
    logo: { shape: 'rocket', c1: '#5a3d7a', c2: '#e9c95a' },
    select: (u) => inds(u, [...TECH, 'entertainment', 'ev']).sort(by((c) => u.fcap(c))).slice(0, 40).sort(by((c) => c.growth * 3 + u.mom(c))).slice(0, 10),
  },
  {
    id: 'hdv', name: 'グローバル高配当株', short: '世界高配当株', ticker: 'GHDV', mgr: MGR.meridian, cat: 'dividend', kind: 'etf', fee: 0.15, risk: 3,
    bench: 'メリディアン世界高配当株指数', reb: 'semi', weight: 'cap', capW: 0.08, max: 40, dist: true, aum0: 2200,
    policy: '世界の企業から、配当利回り3%以上で、黒字・財務が健全（健全度3以上）・配当の安全性スコア40以上の企業を最大40社選び、時価総額の比率で投資します（不動産投資信託を除く、1銘柄最大8%）。業績の悪い企業ばかりにならないよう、赤字企業と財務の弱い企業は除外します。四半期ごとに分配します。',
    logo: { shape: 'leaf', c1: '#1e6b5c', c2: '#e2b23a' },
    select: (u) => u.listed.filter((c) => !isReit(c) && u.dy(c) >= 0.03 && c.margin > 0.04 && c.health >= 3 && u.safety(c) >= 40).sort(by((c) => u.dy(c) * Math.sqrt(u.fcap(c)))).slice(0, 40),
  },
  {
    id: 'dgr', name: 'グローバル配当成長株', short: '世界配当成長株', ticker: 'GDGR', mgr: MGR.north, cat: 'dividend', kind: 'etf', fee: 0.15, risk: 3,
    bench: 'メリディアン配当成長株指数', reb: 'annual', weight: 'cap', capW: 0.08, dist: true, aum0: 1200,
    policy: '5年以上連続で増配していて、売上が伸び、利益率が高く財務が健全（健全度4以上）な企業に、時価総額の比率で投資します。利回りの高さより配当を増やし続けられる力を重視します。減配して連続増配が途切れた企業は、次の入れ替えで除外します。',
    logo: { shape: 'leaf', c1: '#2b5a3e', c2: '#9fd17a' },
    select: (u) => u.listed.filter((c) => u.dy(c) >= 0.01 && u.streak(c) >= 5 && c.growth > 0.02 && c.margin > 0.1 && c.health >= 4),
  },
  {
    id: 'ahd', name: 'アルメリア高配当株インデックス', short: 'アルメリア高配当', ticker: 'AHDY', mgr: MGR.alm, cat: 'dividend', kind: 'etf', fee: 0.06, risk: 3,
    bench: 'アルメリア高配当株指数', reb: 'semi', weight: 'cap', capW: 0.06, max: 100, dist: true, aum0: 1800,
    policy: 'アルメリア連邦の上場企業のうち、配当利回りが市場平均を上回る（2.5%以上）大型・中型株に、時価総額の比率で投資します（不動産投資信託を除く、1銘柄最大6%）。高利回りだけに偏らないよう、配当の安全性スコアが30未満の企業は除外します。四半期ごとに分配します。',
    logo: { shape: 'leaf', c1: '#23395b', c2: '#e2b23a' },
    select: (u) => largeMid(u, u.listed.filter((c) => ctyOf(c) === 'armelia'), 0.97).filter((c) => !isReit(c) && u.dy(c) >= 0.025 && sustainable(u, c, 30)).slice(0, 100),
  },
  {
    id: 'adq', name: 'アルメリア配当クオリティ', short: '配当クオリティ', ticker: 'ADQL', mgr: MGR.north, cat: 'dividend', kind: 'etf', fee: 0.06, risk: 3,
    bench: 'アルメリア配当クオリティ指数', reb: 'annual', weight: 'cap', capW: 0.04, max: 25, dist: true, aum0: 1500,
    policy: '10年以上連続で増配し、配当の安全性スコアが60以上のアルメリア企業から、利回り・安全性・利益率・売上成長を合わせた点数の高い最大25社を選び、時価総額の比率（1銘柄最大4%、残りは均等に近づける）で投資します。利回りの高さより、配当を払い続けられる力を重視します。四半期ごとに分配します。',
    logo: { shape: 'shield', c1: '#2b4a3e', c2: '#d9c38a' },
    select: (u) => u.listed.filter((c) => ctyOf(c) === 'armelia' && !isReit(c) && u.streak(c) >= 10 && u.dy(c) >= 0.015 && sustainable(u, c, 60))
      .sort(by((c) => u.dy(c) * 20 + u.safety(c) / 50 + c.margin * 2 + c.growth * 4)).slice(0, 25),
  },
  {
    id: 'ahy', name: 'アルメリア・ハイイールド株', short: 'アルメリア高利回り', ticker: 'AHYD', mgr: MGR.alm, cat: 'dividend', kind: 'etf', fee: 0.07, risk: 4,
    bench: 'アルメリア高利回り株指数', reb: 'semi', weight: 'equal', max: 20, dist: true, aum0: 900,
    policy: 'アルメリア連邦の大型・中型株のうち、配当利回りが高い順に最大20社へ均等に投資します（不動産投資信託を含む）。財務の審査は最小限（財務危機の企業のみ除外）で、利回りを最優先します。減配の多い業種に偏りやすく、値動きと分配金の変動が大きくなります。',
    logo: { shape: 'spark', c1: '#5a2d2d', c2: '#f0c26a' },
    select: (u) => largeMid(u, u.listed.filter((c) => ctyOf(c) === 'armelia'), 0.97).filter((c) => c.status !== 'distressed' && u.dy(c) > 0).sort(by((c) => u.dy(c))).slice(0, 20),
  },
  {
    id: 'mreit', name: 'マンスリーインカム・リート', short: '毎月分配リート', ticker: 'MREI', mgr: MGR.meridian, cat: 'reit', kind: 'mutual', fee: 0.3, risk: 4,
    bench: 'メリディアン世界リート指数', reb: 'quarterly', weight: 'cap', capW: 0.25, dist: true, distMonthly: true, aum0: 800,
    policy: '世界の不動産投資信託（賃料収入の大部分を分配する不動産会社）に時価総額の比率で投資し（1銘柄最大25%）、受け取った分配金を毎月分配します。分配金は運用で得た収入の範囲で支払い、元本を取り崩した分配は行いません。金利が上がる局面では価格が下がりやすくなります。',
    logo: { shape: 'house', c1: '#4e342e', c2: '#e8cfa8' },
    select: (u) => u.listed.filter((c) => isReit(c) && c.status !== 'distressed'),
  },
  {
    id: 'geinc', name: 'グローバル・エネルギーインカム', short: 'エネルギーインカム', ticker: 'GEIN', mgr: MGR.north, cat: 'dividend', kind: 'etf', fee: 0.35, risk: 4,
    bench: 'メリディアン・エネルギー高配当指数', reb: 'quarterly', weight: 'cap', capW: 0.15, max: 30, dist: true, aum0: 500,
    policy: '石油・天然ガス（パイプラインを含む）と鉱業の企業のうち、配当利回り3%以上・安全性スコア40以上の企業に、時価総額の比率で投資します（1銘柄最大15%）。原油安の局面では減配が増え、分配金も減ります。',
    logo: { shape: 'bolt', c1: '#3e2f1f', c2: '#f2a541' },
    select: (u) => inds(u, ['oilgas', 'mining']).filter((c) => u.dy(c) >= 0.03 && sustainable(u, c, 40)).sort(by((c) => u.fcap(c) * u.dy(c))).slice(0, 30),
  },
  {
    id: 'gutil', name: 'グローバル・ユーティリティインカム', short: '公益インカム', ticker: 'GUTL', mgr: MGR.meridian, cat: 'dividend', kind: 'etf', fee: 0.3, risk: 2,
    bench: 'メリディアン公益・通信インフラ指数', reb: 'semi', weight: 'cap', capW: 0.1, dist: true, aum0: 700,
    policy: '電力・送電網と通信網を運営する企業のうち、配当を出していて安全性スコアが45以上の企業に、時価総額の比率で投資します（1銘柄最大10%）。料金が規制された安定収入が多い一方、金利が上がると価格が下がりやすくなります。四半期ごとに分配します。',
    logo: { shape: 'bridge', c1: '#1f4e5f', c2: '#9fd1c7' },
    select: (u) => inds(u, ['power', 'network']).filter((c) => u.dy(c) >= 0.02 && sustainable(u, c, 45)),
  },
  {
    id: 'semi', name: 'グローバル半導体インデックス', short: '世界半導体', ticker: 'GSMI', mgr: MGR.alm, cat: 'theme', kind: 'etf', fee: 0.4, risk: 5,
    bench: 'メリディアン半導体指数', reb: 'quarterly', weight: 'cap', capW: 0.15, dist: false, aum0: 1500,
    policy: '半導体の設計・製造・製造装置・メモリの企業に時価総額の比率で投資します（1銘柄最大15%）。AI やデータセンターの設備投資の波に大きく左右されます。',
    logo: { shape: 'chip', c1: '#20242b', c2: '#1ec98f' },
    select: (u) => inds(u, SEMI),
  },
  {
    id: 'airo', name: 'グローバルAI・ロボティクス', short: 'AI・ロボティクス', ticker: 'GAIR', mgr: MGR.north, cat: 'theme', kind: 'etf', fee: 0.4, risk: 5,
    bench: 'メリディアンAI・ロボティクス指数', reb: 'quarterly', weight: 'cap', capW: 0.15, dist: false, aum0: 900,
    policy: 'AI サービス・データセンター・クラウド・ロボティクスの企業に投資します（1銘柄最大15%）。',
    logo: { shape: 'atom', c1: '#2f5f8a', c2: '#f0d48f' },
    select: (u) => inds(u, ['ai', 'datacenter', 'cloud', 'robotics']),
  },
  {
    id: 'cyber', name: 'グローバル・サイバーディフェンス', short: 'サイバー防衛', ticker: 'GCYB', mgr: MGR.north, cat: 'theme', kind: 'etf', fee: 0.4, risk: 4,
    bench: 'メリディアン・サイバーセキュリティ指数', reb: 'quarterly', weight: 'cap', capW: 0.2, dist: false, aum0: 400,
    policy: 'サイバーセキュリティとネットワーク機器の企業に投資します（1銘柄最大20%）。対象企業が少ないため、銘柄の集中度が高くなります。',
    logo: { shape: 'shield', c1: '#16365f', c2: '#5b8def' },
    select: (u) => inds(u, ['cyber', 'network']),
  },
  {
    id: 'energy', name: 'グローバル・エネルギー', short: '世界エネルギー', ticker: 'GENR', mgr: MGR.meridian, cat: 'theme', kind: 'etf', fee: 0.4, risk: 4,
    bench: 'メリディアン・エネルギー指数', reb: 'quarterly', weight: 'cap', capW: 0.15, dist: true, aum0: 1100,
    policy: '石油・天然ガス、電力、再生可能エネルギーの企業に投資します（1銘柄最大15%）。資源価格と景気の影響を強く受けます。四半期ごとに分配します。',
    logo: { shape: 'bolt', c1: '#3f4f5f', c2: '#e48a2a' },
    select: (u) => inds(u, ['oilgas', 'power', 'renew']),
  },
  {
    id: 'nuke', name: 'グローバル原子力・次世代電力', short: '原子力・電力', ticker: 'GNUC', mgr: MGR.north, cat: 'theme', kind: 'etf', fee: 0.4, risk: 5,
    bench: 'メリディアン原子力指数', reb: 'quarterly', weight: 'equal', dist: false, aum0: 300,
    policy: '原子力関連と電力会社に均等に投資します。対象は少数で、電力需要（データセンター）と政策の影響を受けます。',
    logo: { shape: 'atom', c1: '#2a4b2a', c2: '#e9c95a' },
    select: (u) => inds(u, ['nuclear', 'power']),
  },
  {
    id: 'space', name: 'グローバル宇宙・航空防衛', short: '宇宙・航空防衛', ticker: 'GSPC', mgr: MGR.north, cat: 'theme', kind: 'etf', fee: 0.4, risk: 5,
    bench: 'メリディアン宇宙・航空防衛指数', reb: 'quarterly', weight: 'cap', capW: 0.2, dist: false, aum0: 350,
    policy: '宇宙開発・航空・防衛／重工業の企業に投資します（1銘柄最大20%）。',
    logo: { shape: 'rocket', c1: '#1b2a4a', c2: '#9fb0cc' },
    select: (u) => inds(u, ['space', 'aero', 'defense']),
  },
  {
    id: 'infra', name: 'グローバル・インフラストラクチャー', short: '世界インフラ', ticker: 'GINF', mgr: MGR.meridian, cat: 'theme', kind: 'etf', fee: 0.4, risk: 3,
    bench: 'メリディアン・インフラ指数', reb: 'semi', weight: 'cap', capW: 0.1, dist: true, aum0: 800,
    policy: '電力・通信網・物流・海運・建設の企業に投資します（1銘柄最大10%）。景気の影響が比較的小さく、配当を四半期ごとに分配します。',
    logo: { shape: 'bridge', c1: '#3d6b5a', c2: '#d8cfb8' },
    select: (u) => inds(u, ['power', 'network', 'logistics', 'shipping', 'construction']),
  },
  {
    id: 'health', name: 'グローバル・ヘルスケア', short: '世界ヘルスケア', ticker: 'GHLT', mgr: MGR.meridian, cat: 'theme', kind: 'etf', fee: 0.4, risk: 3,
    bench: 'メリディアン・ヘルスケア指数', reb: 'quarterly', weight: 'cap', capW: 0.12, dist: false, aum0: 1000,
    policy: '医薬品・バイオテクノロジーの企業に投資します（1銘柄最大12%）。新薬の成否で個別銘柄は大きく動きます。',
    logo: { shape: 'cross', c1: '#1f6f6a', c2: '#f2ede2' },
    select: (u) => inds(u, ['pharma', 'biotech']),
  },
  {
    id: 'reit', name: 'グローバル不動産株インデックス', short: '世界不動産株', ticker: 'GRES', mgr: MGR.meridian, cat: 'reit', kind: 'etf', fee: 0.25, risk: 4,
    bench: 'メリディアン不動産株指数', reb: 'quarterly', weight: 'cap', capW: 0.3, dist: true, aum0: 700,
    policy: '世界の不動産会社の株式に投資します（不動産投資信託ではなく不動産株）。金利と住宅価格の影響を受け、四半期ごとに分配します。',
    logo: { shape: 'house', c1: '#7c2433', c2: '#efe7d6' },
    select: (u) => inds(u, ['realestate']),
  },
  {
    id: 'bond', name: 'メリディアン世界債券インデックス', short: '世界債券', ticker: 'MAGB', mgr: MGR.meridian, cat: 'bond', kind: 'mutual', fee: 0.1, risk: 2,
    bench: 'メリディアン世界総合債券指数（為替ヘッジなし）', reb: 'quarterly', weight: 'cap', dist: true, aum0: 4000,
    policy: '主要国の国債（約7割）と社債（約3割）に、各国の経済規模の比率で投資します（為替ヘッジなし）。平均残存期間は約6年。金利が上がると債券価格は下がり、格付けの低い国の債券には債務不履行の危険があります。四半期ごとに利子を分配します。',
    logo: { shape: 'bond', c1: '#2f4f6f', c2: '#c9d6e6' },
  },
  {
    id: 'gold', name: 'メリディアン・ゴールドインデックス', short: 'ゴールド', ticker: 'MGLD', mgr: MGR.meridian, cat: 'gold', kind: 'etf', fee: 0.2, risk: 3,
    bench: '金の国内価格（円／g）', reb: 'annual', weight: 'cap', dist: false, aum0: 900,
    policy: '金の現物を保有し、国内の金価格（円建て）に連動します。配当や利子はありません。',
    logo: { shape: 'gold', c1: '#8a6a1e', c2: '#f0d48f' },
  },
  {
    id: 'bal', name: 'メリディアン・グローバルバランス', short: 'グローバルバランス', ticker: 'MBAL', mgr: MGR.meridian, cat: 'balanced', kind: 'mutual', fee: 0.04, risk: 3,
    bench: '全世界株式60%・世界債券30%・世界不動産株10%の合成指数', reb: 'quarterly', weight: 'cap', dist: false, aum0: 1500,
    policy: '当社の全世界株式・世界債券・世界不動産株の3本に 60:30:10 で投資し、四半期ごとに比率を戻します。このファンド自体の信託報酬は年0.04%で、組入ファンドの報酬を含めた実質的なコストは年約0.13%です。',
    logo: { shape: 'scale', c1: '#4a5a6a', c2: '#d1a954' },
    mix: [{ f: 'gac', w: 0.6 }, { f: 'bond', w: 0.3 }, { f: 'reit', w: 0.1 }],
  },
  {
    id: 'binc', name: 'メリディアン・バランスインカム', short: 'バランスインカム', ticker: 'MBIN', mgr: MGR.meridian, cat: 'balanced', kind: 'mutual', fee: 0.1, risk: 2,
    bench: '世界高配当株50%・世界債券35%・毎月分配リート15%の合成指数', reb: 'quarterly', weight: 'cap', dist: true, aum0: 600,
    policy: '当社の世界高配当株・世界債券・毎月分配リートの3本に 50:35:15 で投資し、組入ファンドから受け取った分配金と利子を四半期ごとに分配します。値動きを抑えながら定期的な収入を得ることを目指します。組入ファンドの報酬を含めた実質的なコストは年約0.3%です。',
    logo: { shape: 'scale', c1: '#2f4f4f', c2: '#e2b23a' },
    mix: [{ f: 'hdv', w: 0.5 }, { f: 'bond', w: 0.35 }, { f: 'mreit', w: 0.15 }],
  },
  {
    id: 'act', name: 'ノルド・アクティブ・グロース', short: 'アクティブ成長株', ticker: 'NAGR', mgr: MGR.north, cat: 'active', kind: 'mutual', fee: 1.0, risk: 5,
    bench: 'メリディアン全世界株価指数（参考）', reb: 'monthly', weight: 'equal', max: 25, tradeCost: 0.004, dist: false, aum0: 500,
    policy: 'ファンドマネージャーが毎月、売上成長率・利益率・株価の勢いが優れた25社を選び、均等に投資するアクティブファンドです。指数に勝つことを目指しますが、信託報酬が高く、勝てる保証はありません。',
    logo: { shape: 'wave', c1: '#5a2d2d', c2: '#f0a86a' },
    select: (u) => u.listed.filter((c) => c.health >= 3 && c.margin > 0.05).sort(by((c) => c.growth * 2 + c.margin + u.mom(c) * 0.6)).slice(0, 25),
  },
];

export const FUND_MAP = Object.fromEntries(FUND_DEFS.map((d) => [d.id, d])) as Record<FundId, FundDef>;
/** NAV の計算順（バランス型は組入ファンドの後） */
export const FUND_ORDER: FundId[] = [...FUND_DEFS.filter((d) => !d.mix).map((d) => d.id), ...FUND_DEFS.filter((d) => d.mix).map((d) => d.id)];
export const LAUNCH_NAV = 10_000;
