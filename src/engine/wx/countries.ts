// 詳細シミュレーションを行う主要22か国・地域のマスターデータ（初期設定）。ゲーム進行で経済構造は変化する。
// v18：実在の国名・通貨・中央銀行名で表示する（内部 id は旧セーブとの互換のため従来のまま）。
// 初期の数値はゲームの設定値（現実の統計を参考にした概数。基準年などは world/data.ts）。ゲーム内の出来事は架空の未来であり、現実の国・政府の動向を示すものではない。
import type { CommodityId, CountryId, IndustryId, TradeCat } from './types';

export interface FlagSpec {
  /** 地の模様 */
  layout: 'tri-v' | 'tri-h' | 'bi-h' | 'bi-d' | 'cross' | 'canton' | 'band' | 'chevron' | 'quarter' | 'border' | 'stripe5' | 'saltire';
  colors: [string, string, string];
  emblem: 'none' | 'star' | 'sun' | 'crescent' | 'ring' | 'diamond' | 'wave' | 'mountain' | 'leaf' | 'gear' | 'stars3' | 'crown' | 'dragon';
  emblemColor: string;
}

export interface CountryDef {
  id: CountryId;
  name: string;
  short: string;
  capital: string;
  cities: string[];
  gov: string;
  ccy: { code: string; name: string; sym: string };
  /** 円／現地通貨（初期値） */
  fx0: number;
  /** 人口（百万人）・人口増加率（年率%） */
  pop0: number; popG: number;
  /** 国土面積（千km²） */
  area: number;
  /** 名目GDP（兆円・初期） */
  gdp0: number;
  /** 潜在成長率・インフレ目標・初期の政策金利・失業率・構造的失業率（%） */
  pot: number; target: number; rate0: number; infl0: number; unemp0: number; nairu: number;
  /** 政府債務（GDP比%）・財政収支（GDP比%） */
  debt0: number; deficit0: number;
  cb: { name: string; short: string; hawk: number; inertia: number; qe: number };
  tech: number;
  /** 安全資産としての性格 0..1 */
  safe: number;
  /** 景気循環の揺れやすさ（1=平均） */
  amp: number;
  /** GDP構成比（個人消費・設備投資・政府支出・輸出・輸入） */
  shares: { c: number; i: number; g: number; x: number; m: number };
  /** 世界生産に占める資源のシェア（%） */
  res: Partial<Record<CommodityId, number>>;
  /** 産業の強さ（世界シェア%の目安） */
  ind: Partial<Record<IndustryId, number>>;
  /** 主な輸出品目（重み） */
  exp: Partial<Record<TradeCat, number>>;
  /** 経済圏（同じ圏内は貿易が多い） */
  bloc: 'west' | 'east' | 'south' | 'north' | 'gulf';
  /** 観光の強さ 0..1 */
  tour: number;
  /** 地図：中心座標（0..1000 × 0..560）と大きさ、所属する大陸 */
  map: { x: number; y: number; r: number; cont: 'oriens' | 'occida' | 'media' | 'austra' | 'insula' };
  flag: FlagSpec;
  /** 国家概要（ゲーム内独自の歴史・文化） */
  about: string;
  /** 主要産業の説明 */
  main: string[];
}

export const COUNTRY_DEFS: CountryDef[] = [
  {
    id: 'mizuho', name: '日本', short: '日本', capital: '東京', cities: ['東京', '大阪', '名古屋', '福岡'], gov: '立憲君主制・議院内閣制',
    ccy: { code: 'JPY', name: '円', sym: 'JPY ' }, fx0: 1, pop0: 124, popG: -0.4, area: 378, gdp0: 620,
    pot: 0.8, target: 2, rate0: 2.0, infl0: 2.1, unemp0: 2.6, nairu: 2.7, debt0: 230, deficit0: -4.5,
    cb: { name: '日本銀行', short: '日銀', hawk: 0.35, inertia: 0.85, qe: 0.9 }, tech: 86, safe: 0.75, amp: 0.8,
    shares: { c: 0.54, i: 0.25, g: 0.2, x: 0.21, m: 0.2 },
    res: { rice: 1.5 }, ind: { auto: 16, robotics: 34, semiequip: 22, memory: 4, entertainment: 10, conv: 30, foodmfg: 5, bank: 5, shipping: 6, hotel: 4 },
    exp: { autos: 5, machinery: 4, electronics: 3, semis: 2, pharma: 1 }, bloc: 'east', tour: 0.7,
    map: { x: 905, y: 196, r: 30, cont: 'insula' },
    flag: { layout: 'border', colors: ['#f4efe4', '#1d3b6e', '#c8a24a'], emblem: 'wave', emblemColor: '#1d3b6e' },
    about: '世界有数の工業国。自動車・精密機器・半導体製造装置に強く、観光需要も大きい。少子高齢化と人手不足が課題。プレイヤーの本拠地。',
    main: ['自動車', 'ロボット', '精密機器', '半導体製造装置', 'コンビニ'],
  },
  {
    id: 'armelia', name: 'アメリカ合衆国', short: 'アメリカ', capital: 'ワシントンD.C.', cities: ['ニューヨーク', 'サンフランシスコ', 'シカゴ', 'ヒューストン'], gov: '連邦共和制・大統領制',
    ccy: { code: 'USD', name: '米ドル', sym: 'USD ' }, fx0: 150, pop0: 336, popG: 0.5, area: 9_800, gdp0: 4_200,
    pot: 2.0, target: 2, rate0: 4.25, infl0: 2.8, unemp0: 4.0, nairu: 4.2, debt0: 122, deficit0: -6.0,
    cb: { name: '連邦準備制度理事会', short: 'FRB', hawk: 0.6, inertia: 0.8, qe: 0.7 }, tech: 96, safe: 0.85, amp: 1,
    shares: { c: 0.68, i: 0.18, g: 0.17, x: 0.11, m: 0.14 },
    res: { crude: 13, natgas: 23, coal: 7, wheat: 6, copper: 5, gold: 5 }, ind: { ai: 60, chipdesign: 55, cloud: 65, software: 60, cyber: 45, space: 55, aero: 40, defense: 40, bank: 35, insurance: 25, entertainment: 40, retail: 25, restaurant: 30, biotech: 45, pharma: 30, network: 35, datacenter: 45, ev: 12, oilgas: 15, hotel: 20 },
    exp: { electronics: 3, machinery: 3, pharma: 3, crude: 2, natgas: 2, wheat: 1.5, semis: 2 }, bloc: 'west', tour: 0.6,
    map: { x: 215, y: 190, r: 72, cont: 'occida' },
    flag: { layout: 'stripe5', colors: ['#23395b', '#ece4d0', '#b8862e'], emblem: 'stars3', emblemColor: '#ece4d0' },
    about: '世界最大の経済規模。AI・IT・金融・航空宇宙に強く、巨大な消費市場を持つ。米ドルは世界の基軸通貨。',
    main: ['AI', 'ソフトウェア', 'クラウド', '金融', '宇宙開発'],
  },
  {
    id: 'huaron', name: '中国', short: '中国', capital: '北京', cities: ['上海', '深圳', '広州', '成都'], gov: '人民代表大会制',
    ccy: { code: 'CNY', name: '人民元', sym: 'CNY ' }, fx0: 21, pop0: 1_410, popG: -0.1, area: 9_600, gdp0: 2_700,
    pot: 4.2, target: 3, rate0: 3.1, infl0: 0.8, unemp0: 5.2, nairu: 5.0, debt0: 84, deficit0: -6.5,
    cb: { name: '中国人民銀行', short: '人民銀行', hawk: 0.3, inertia: 0.9, qe: 0.5 }, tech: 80, safe: 0.15, amp: 0.9,
    shares: { c: 0.39, i: 0.42, g: 0.16, x: 0.2, m: 0.17 },
    res: { coal: 50, rareearth: 60, rice: 28, wheat: 17, ironore: 14, gold: 10, lithium: 18 }, ind: { ev: 55, auto: 25, foundry: 10, memory: 10, renew: 55, construction: 30, mining: 15, retail: 20, shipping: 25, logistics: 20, robotics: 25, network: 25, realestate: 25 },
    exp: { electronics: 8, machinery: 6, autos: 3, rareearth: 3, food: 1, semis: 2 }, bloc: 'east', tour: 0.4,
    map: { x: 760, y: 205, r: 78, cont: 'oriens' },
    flag: { layout: 'quarter', colors: ['#8a2230', '#d9b04a', '#1f5e55'], emblem: 'dragon', emblemColor: '#d9b04a' },
    about: '世界最大の製造業国。電気自動車・電子機器・電子商取引・インフラに強い。不動産市場の調整と人口の減少が課題。',
    main: ['製造業', '電気自動車', '再生エネルギー', 'レアアース', '貿易'],
  },
  {
    id: 'eisen', name: 'ドイツ', short: 'ドイツ', capital: 'ベルリン', cities: ['フランクフルト', 'ミュンヘン', 'ハンブルク'], gov: '連邦共和制・議院内閣制',
    ccy: { code: 'EUR', name: 'ユーロ', sym: 'EUR ' }, fx0: 162, pop0: 84, popG: 0.1, area: 357, gdp0: 680,
    pot: 1.0, target: 2, rate0: 3.0, infl0: 2.3, unemp0: 5.6, nairu: 5.4, debt0: 64, deficit0: -2.0,
    cb: { name: '欧州中央銀行', short: 'ECB', hawk: 0.8, inertia: 0.85, qe: 0.4 }, tech: 85, safe: 0.6, amp: 1,
    shares: { c: 0.52, i: 0.21, g: 0.22, x: 0.43, m: 0.38 },
    res: { coal: 3 }, ind: { auto: 18, robotics: 15, construction: 6, pharma: 8, insurance: 15, defense: 8, renew: 8, logistics: 8 },
    exp: { autos: 6, machinery: 6, pharma: 2, electronics: 2 }, bloc: 'north', tour: 0.4,
    map: { x: 515, y: 150, r: 26, cont: 'media' },
    flag: { layout: 'tri-v', colors: ['#2d3a4a', '#e6e0d2', '#b5562a'], emblem: 'gear', emblemColor: '#2d3a4a' },
    about: '欧州最大の経済規模。自動車・産業機械・化学工業に強い輸出国。ユーロ圏の一員。',
    main: ['自動車', '産業機械', '化学', '保険'],
  },
  {
    id: 'albion', name: 'イギリス', short: 'イギリス', capital: 'ロンドン', cities: ['ロンドン', 'エディンバラ', 'マンチェスター'], gov: '立憲君主制・議院内閣制',
    ccy: { code: 'GBP', name: 'ポンド', sym: 'GBP ' }, fx0: 190, pop0: 68, popG: 0.4, area: 243, gdp0: 500,
    pot: 1.2, target: 2, rate0: 4.0, infl0: 3.0, unemp0: 4.3, nairu: 4.4, debt0: 98, deficit0: -4.5,
    cb: { name: 'イングランド銀行', short: 'BOE', hawk: 0.55, inertia: 0.8, qe: 0.7 }, tech: 80, safe: 0.5, amp: 1,
    shares: { c: 0.62, i: 0.18, g: 0.21, x: 0.3, m: 0.32 },
    res: { crude: 1, natgas: 1 }, ind: { bank: 12, insurance: 15, pharma: 8, aero: 8, defense: 6, entertainment: 6, software: 4, biotech: 6 },
    exp: { pharma: 2, machinery: 2, crude: 1, gold: 2 }, bloc: 'north', tour: 0.7,
    map: { x: 432, y: 122, r: 17, cont: 'insula' },
    flag: { layout: 'saltire', colors: ['#2b2f5e', '#e9e2cf', '#4f7a3a'], emblem: 'crown', emblemColor: '#d9b24c' },
    about: '国際金融の中心の一つ。金融・製薬・航空宇宙に強い。',
    main: ['金融', '保険', '医薬品', '航空'],
  },
  {
    id: 'lumiere', name: 'フランス', short: 'フランス', capital: 'パリ', cities: ['パリ', 'マルセイユ', 'リヨン'], gov: '共和制・半大統領制',
    ccy: { code: 'EUR', name: 'ユーロ', sym: 'EUR ' }, fx0: 160, pop0: 68, popG: 0.3, area: 551, gdp0: 450,
    pot: 1.1, target: 2, rate0: 3.0, infl0: 2.4, unemp0: 7.3, nairu: 7.2, debt0: 111, deficit0: -5.0,
    cb: { name: '欧州中央銀行', short: 'ECB', hawk: 0.5, inertia: 0.85, qe: 0.7 }, tech: 78, safe: 0.35, amp: 0.9,
    shares: { c: 0.53, i: 0.24, g: 0.24, x: 0.32, m: 0.33 },
    res: { wheat: 5, uranium: 0 }, ind: { aero: 30, nuclear: 18, hotel: 15, beverage: 12, pharma: 6, defense: 8, insurance: 8, retail: 5 },
    exp: { machinery: 3, food: 3, pharma: 2, wheat: 1 }, bloc: 'north', tour: 1,
    map: { x: 468, y: 183, r: 24, cont: 'media' },
    flag: { layout: 'chevron', colors: ['#efe6d6', '#5a3d7a', '#c49a2e'], emblem: 'sun', emblemColor: '#c49a2e' },
    about: '航空宇宙・高級品・食品・観光に強い。原子力発電の比率が高い。ユーロ圏の一員。',
    main: ['航空', '高級品', '観光', '原子力'],
  },
  {
    id: 'indra', name: 'インド', short: 'インド', capital: 'ニューデリー', cities: ['ムンバイ', 'ベンガルール', 'チェンナイ', 'ニューデリー'], gov: '連邦共和制・議院内閣制',
    ccy: { code: 'INR', name: 'ルピー', sym: 'INR ' }, fx0: 1.8, pop0: 1_430, popG: 0.8, area: 3_290, gdp0: 590,
    pot: 6.3, target: 4, rate0: 6.5, infl0: 4.8, unemp0: 7.8, nairu: 7.5, debt0: 82, deficit0: -7.5,
    cb: { name: 'インド準備銀行', short: 'RBI', hawk: 0.55, inertia: 0.85, qe: 0.2 }, tech: 62, safe: 0.1, amp: 1.1,
    shares: { c: 0.6, i: 0.31, g: 0.11, x: 0.22, m: 0.24 },
    res: { coal: 9, rice: 24, wheat: 14, ironore: 7 }, ind: { software: 15, pharma: 12, cloud: 6, retail: 6, agri: 15, foodmfg: 5 },
    exp: { pharma: 3, food: 2, rice: 2, electronics: 1, machinery: 1 }, bloc: 'south', tour: 0.4,
    map: { x: 680, y: 282, r: 40, cont: 'oriens' },
    flag: { layout: 'bi-d', colors: ['#7a2f5a', '#f2e7c9', '#d08a2a'], emblem: 'ring', emblemColor: '#7a2f5a' },
    about: '世界最大の人口を持つ。ITサービス・製薬に強く、内需の拡大で高い成長が続く。',
    main: ['ITサービス', '医薬品', '農業'],
  },
  {
    id: 'hanseong', name: '韓国', short: '韓国', capital: 'ソウル', cities: ['ソウル', '釜山', '仁川'], gov: '共和制・大統領制',
    ccy: { code: 'KRW', name: 'ウォン', sym: 'KRW ' }, fx0: 0.11, pop0: 52, popG: -0.2, area: 100, gdp0: 255,
    pot: 2.0, target: 2, rate0: 3.25, infl0: 2.4, unemp0: 2.9, nairu: 3.2, debt0: 52, deficit0: -2.0,
    cb: { name: '韓国銀行', short: '韓銀', hawk: 0.55, inertia: 0.85, qe: 0.3 }, tech: 88, safe: 0.2, amp: 1.2,
    shares: { c: 0.48, i: 0.32, g: 0.18, x: 0.44, m: 0.42 },
    res: {}, ind: { memory: 60, foundry: 10, ev: 10, auto: 6, shipping: 20, network: 8, entertainment: 6 },
    exp: { semis: 7, electronics: 4, autos: 3, machinery: 2 }, bloc: 'east', tour: 0.4,
    map: { x: 845, y: 186, r: 14, cont: 'oriens' },
    flag: { layout: 'quarter', colors: ['#f2efe8', '#2f6b6b', '#d08a2a'], emblem: 'diamond', emblemColor: '#20242b' },
    about: '半導体・電子機器・造船・自動車に強い輸出国。',
    main: ['メモリ', '電子機器', '造船', 'エンタメ'],
  },
  {
    id: 'suikai', name: '台湾', short: '台湾', capital: '台北', cities: ['台北', '高雄', '新竹'], gov: '総統制',
    ccy: { code: 'TWD', name: '新台湾ドル', sym: 'TWD ' }, fx0: 4.7, pop0: 23, popG: 0.0, area: 36, gdp0: 120,
    pot: 2.6, target: 2, rate0: 2.0, infl0: 2.0, unemp0: 3.4, nairu: 3.6, debt0: 28, deficit0: -0.5,
    cb: { name: '中央銀行（台湾）', short: '台湾中銀', hawk: 0.5, inertia: 0.9, qe: 0.2 }, tech: 90, safe: 0.25, amp: 1.2,
    shares: { c: 0.45, i: 0.27, g: 0.14, x: 0.64, m: 0.5 },
    res: {}, ind: { foundry: 65, chipdesign: 8, network: 10, optical: 10 },
    exp: { semis: 9, electronics: 4 }, bloc: 'east', tour: 0.3,
    map: { x: 852, y: 262, r: 10, cont: 'insula' },
    flag: { layout: 'band', colors: ['#1e6b5c', '#f2efe6', '#e2b23a'], emblem: 'star', emblemColor: '#e2b23a' },
    about: '半導体の受託生産と電子部品で世界の供給網を支える経済地域。',
    main: ['半導体製造', '電子部品'],
  },
  {
    id: 'volga', name: 'ロシア', short: 'ロシア', capital: 'モスクワ', cities: ['モスクワ', 'サンクトペテルブルク', 'エカテリンブルク'], gov: '連邦共和制・大統領制',
    ccy: { code: 'RUB', name: 'ルーブル', sym: 'RUB ' }, fx0: 1.7, pop0: 144, popG: -0.4, area: 17_100, gdp0: 300,
    pot: 1.2, target: 4, rate0: 9.0, infl0: 6.5, unemp0: 3.0, nairu: 3.8, debt0: 20, deficit0: -2.0,
    cb: { name: 'ロシア中央銀行', short: 'ロシア中銀', hawk: 0.7, inertia: 0.75, qe: 0.1 }, tech: 55, safe: 0.05, amp: 1.3,
    shares: { c: 0.52, i: 0.22, g: 0.18, x: 0.26, m: 0.18 },
    res: { crude: 11, natgas: 17, coal: 5, wheat: 11, gold: 10, uranium: 6, copper: 4, ironore: 4 }, ind: { oilgas: 12, mining: 10, defense: 10, nuclear: 12 },
    exp: { crude: 6, natgas: 5, wheat: 2, coal: 1, gold: 1, uranium: 1 }, bloc: 'north', tour: 0.2,
    map: { x: 625, y: 105, r: 70, cont: 'media' },
    flag: { layout: 'tri-h', colors: ['#3f4f5f', '#d8cfb8', '#5a7a4a'], emblem: 'mountain', emblemColor: '#d8cfb8' },
    about: '原油・天然ガス・金属・穀物の大生産国。',
    main: ['エネルギー', '鉱業', '小麦'],
  },
  {
    id: 'alzahra', name: 'サウジアラビア', short: 'サウジアラビア', capital: 'リヤド', cities: ['リヤド', 'ジッダ', 'ダンマーム'], gov: '君主制',
    ccy: { code: 'SAR', name: 'リヤル', sym: 'SAR ' }, fx0: 40, pop0: 36, popG: 1.5, area: 2_150, gdp0: 165,
    pot: 2.6, target: 2, rate0: 5.0, infl0: 1.8, unemp0: 4.9, nairu: 5.0, debt0: 26, deficit0: -2.0,
    cb: { name: 'サウジ中央銀行', short: 'SAMA', hawk: 0.6, inertia: 0.9, qe: 0 }, tech: 50, safe: 0.2, amp: 1.2,
    shares: { c: 0.42, i: 0.28, g: 0.24, x: 0.35, m: 0.29 },
    res: { crude: 13, natgas: 3 }, ind: { oilgas: 18, construction: 4, hotel: 3 },
    exp: { crude: 10, natgas: 1 }, bloc: 'gulf', tour: 0.4,
    map: { x: 590, y: 255, r: 34, cont: 'media' },
    flag: { layout: 'band', colors: ['#14603e', '#f3efe4', '#14603e'], emblem: 'crescent', emblemColor: '#f3efe4' },
    about: '世界有数の産油国。通貨は米ドルに固定。石油以外の産業を育てる多角化を進めている。',
    main: ['石油', '天然ガス', '都市開発'],
  },
  {
    id: 'ocia', name: 'オーストラリア', short: 'オーストラリア', capital: 'キャンベラ', cities: ['シドニー', 'メルボルン', 'パース'], gov: '立憲君主制・連邦議会制',
    ccy: { code: 'AUD', name: 'オーストラリアドル', sym: 'AUD ' }, fx0: 98, pop0: 27, popG: 1.2, area: 7_690, gdp0: 255,
    pot: 2.3, target: 2.5, rate0: 4.1, infl0: 3.4, unemp0: 3.9, nairu: 4.2, debt0: 50, deficit0: -1.5,
    cb: { name: 'オーストラリア準備銀行', short: 'RBA', hawk: 0.5, inertia: 0.85, qe: 0.4 }, tech: 75, safe: 0.3, amp: 0.9,
    shares: { c: 0.5, i: 0.24, g: 0.22, x: 0.25, m: 0.22 },
    res: { ironore: 38, coal: 8, lithium: 47, gold: 10, copper: 4, uranium: 8, wheat: 4, natgas: 4 }, ind: { mining: 20, bank: 3, agri: 4 },
    exp: { ironore: 6, coal: 3, lithium: 2, natgas: 2, gold: 2, wheat: 1 }, bloc: 'south', tour: 0.6,
    map: { x: 880, y: 455, r: 48, cont: 'austra' },
    flag: { layout: 'canton', colors: ['#1b5e7a', '#f0e6d0', '#d48a2a'], emblem: 'stars3', emblemColor: '#f0e6d0' },
    about: '鉄鉱石・石炭・天然ガス・リチウムなど資源の大輸出国。',
    main: ['鉱業', '農業', '観光'],
  },
  {
    id: 'maplia', name: 'カナダ', short: 'カナダ', capital: 'オタワ', cities: ['トロント', 'バンクーバー', 'モントリオール'], gov: '立憲君主制・連邦議会制',
    ccy: { code: 'CAD', name: 'カナダドル', sym: 'CAD ' }, fx0: 110, pop0: 40, popG: 1.0, area: 9_980, gdp0: 315,
    pot: 1.7, target: 2, rate0: 3.75, infl0: 2.6, unemp0: 6.0, nairu: 5.8, debt0: 107, deficit0: -1.5,
    cb: { name: 'カナダ銀行', short: 'BOC', hawk: 0.5, inertia: 0.85, qe: 0.5 }, tech: 78, safe: 0.4, amp: 0.95,
    shares: { c: 0.56, i: 0.22, g: 0.21, x: 0.33, m: 0.33 },
    res: { crude: 6, natgas: 5, uranium: 15, wheat: 5, gold: 6, copper: 2 }, ind: { oilgas: 6, mining: 8, bank: 5, insurance: 5 },
    exp: { crude: 5, natgas: 2, uranium: 2, wheat: 1.5, gold: 1, autos: 1 }, bloc: 'west', tour: 0.5,
    map: { x: 200, y: 98, r: 58, cont: 'occida' },
    flag: { layout: 'bi-d', colors: ['#7c2433', '#efe7d6', '#3d6b5a'], emblem: 'leaf', emblemColor: '#efe7d6' },
    about: '原油・鉱物・農産物の輸出国。金融とアメリカとの貿易の結びつきが強い。',
    main: ['資源', 'エネルギー', 'ウラン', '金融'],
  },
  {
    id: 'verde', name: 'ブラジル', short: 'ブラジル', capital: 'ブラジリア', cities: ['サンパウロ', 'リオデジャネイロ', 'ベロオリゾンテ'], gov: '連邦共和制・大統領制',
    ccy: { code: 'BRL', name: 'レアル', sym: 'BRL ' }, fx0: 27, pop0: 216, popG: 0.5, area: 8_510, gdp0: 330,
    pot: 2.0, target: 3, rate0: 10.5, infl0: 4.2, unemp0: 7.5, nairu: 8.0, debt0: 86, deficit0: -7.0,
    cb: { name: 'ブラジル中央銀行', short: 'BCB', hawk: 0.7, inertia: 0.8, qe: 0.1 }, tech: 52, safe: 0.05, amp: 1.3,
    shares: { c: 0.63, i: 0.17, g: 0.19, x: 0.18, m: 0.17 },
    res: { ironore: 17, coffee: 35, crude: 4, wheat: 1, rice: 1, lithium: 2, gold: 3, copper: 2 }, ind: { agri: 15, mining: 10, oilgas: 4, foodmfg: 4 },
    exp: { ironore: 4, food: 4, coffee: 2, crude: 2 }, bloc: 'south', tour: 0.4,
    map: { x: 300, y: 395, r: 58, cont: 'austra' },
    flag: { layout: 'band', colors: ['#3a8a6a', '#e9d7a8', '#8a3b2a'], emblem: 'sun', emblemColor: '#8a3b2a' },
    about: '大豆・鉄鉱石・コーヒーなど食料と資源の大輸出国。',
    main: ['農業', '鉄鉱石', 'コーヒー'],
  },
  {
    id: 'meridia', name: 'シンガポール', short: 'シンガポール', capital: 'シンガポール', cities: ['シンガポール'], gov: '共和制・議院内閣制',
    ccy: { code: 'SGD', name: 'シンガポールドル', sym: 'SGD ' }, fx0: 112, pop0: 6, popG: 1.0, area: 0.73, gdp0: 75,
    pot: 2.5, target: 2, rate0: 3.5, infl0: 2.4, unemp0: 2.0, nairu: 2.2, debt0: 160, deficit0: 2.0,
    cb: { name: 'シンガポール金融管理局', short: 'MAS', hawk: 0.55, inertia: 0.9, qe: 0.1 }, tech: 85, safe: 0.55, amp: 1,
    shares: { c: 0.33, i: 0.24, g: 0.1, x: 1.7, m: 1.37 },
    res: {}, ind: { logistics: 8, shipping: 10, bank: 6, datacenter: 4, hotel: 3 },
    exp: { electronics: 3, machinery: 2, pharma: 1 }, bloc: 'east', tour: 0.8,
    map: { x: 792, y: 345, r: 6, cont: 'insula' },
    flag: { layout: 'bi-h', colors: ['#2f5f8a', '#f3efe6', '#2f5f8a'], emblem: 'ring', emblemColor: '#f3efe6' },
    about: 'アジアの金融・物流・貿易の中心。',
    main: ['金融', '物流', '海運'],
  },
  {
    id: 'hekinan', name: 'ベトナム', short: 'ベトナム', capital: 'ハノイ', cities: ['ハノイ', 'ホーチミン', 'ハイフォン'], gov: '共産党の一党制',
    ccy: { code: 'VND', name: 'ドン', sym: 'VND ' }, fx0: 0.006, pop0: 100, popG: 0.7, area: 331, gdp0: 65,
    pot: 6.0, target: 4, rate0: 4.5, infl0: 3.5, unemp0: 2.3, nairu: 2.4, debt0: 37, deficit0: -3.5,
    cb: { name: 'ベトナム国家銀行', short: 'SBV', hawk: 0.5, inertia: 0.85, qe: 0.1 }, tech: 48, safe: 0.05, amp: 1.2,
    shares: { c: 0.62, i: 0.32, g: 0.07, x: 0.93, m: 0.87 },
    res: { rice: 6, coffee: 17, coal: 1 }, ind: { foodmfg: 3, agri: 4 },
    exp: { electronics: 4, food: 2, coffee: 1, rice: 1, machinery: 1 }, bloc: 'east', tour: 0.5,
    map: { x: 795, y: 298, r: 18, cont: 'oriens' },
    flag: { layout: 'tri-v', colors: ['#2a7f6e', '#e9c95a', '#c23d3d'], emblem: 'star', emblemColor: '#e9c95a' },
    about: '電子機器の組み立てなど輸出向けの製造業が急成長している。',
    main: ['電子機器の組立', '繊維', 'コーヒー', '米'],
  },
  {
    id: 'nusalia', name: 'インドネシア', short: 'インドネシア', capital: 'ジャカルタ', cities: ['ジャカルタ', 'スラバヤ', 'メダン'], gov: '共和制・大統領制',
    ccy: { code: 'IDR', name: 'ルピア', sym: 'IDR ' }, fx0: 0.0095, pop0: 278, popG: 0.9, area: 1_900, gdp0: 210,
    pot: 5.0, target: 3, rate0: 6.0, infl0: 3.0, unemp0: 5.3, nairu: 5.2, debt0: 39, deficit0: -2.5,
    cb: { name: 'インドネシア銀行', short: 'BI', hawk: 0.55, inertia: 0.85, qe: 0.1 }, tech: 45, safe: 0.05, amp: 1.1,
    shares: { c: 0.54, i: 0.29, g: 0.08, x: 0.22, m: 0.2 },
    res: { coal: 9, natgas: 2, copper: 4, gold: 4, rice: 8, coffee: 7, rareearth: 2 }, ind: { mining: 10, agri: 6 },
    exp: { coal: 4, natgas: 1, food: 2, copper: 1 }, bloc: 'east', tour: 0.6,
    map: { x: 840, y: 382, r: 34, cont: 'insula' },
    flag: { layout: 'bi-h', colors: ['#c4632a', '#f2ead8', '#c4632a'], emblem: 'mountain', emblemColor: '#c4632a' },
    about: 'ニッケル・石炭など資源が豊富で、大きな国内消費市場を持つ。',
    main: ['鉱業', '資源', '農業'],
  },
  {
    id: 'alpina', name: 'スイス', short: 'スイス', capital: 'ベルン', cities: ['チューリッヒ', 'ジュネーブ', 'バーゼル'], gov: '連邦共和制・合議制',
    ccy: { code: 'CHF', name: 'スイスフラン', sym: 'CHF ' }, fx0: 170, pop0: 9, popG: 0.7, area: 41, gdp0: 135,
    pot: 1.5, target: 1, rate0: 1.25, infl0: 1.2, unemp0: 2.2, nairu: 2.5, debt0: 38, deficit0: 0.3,
    cb: { name: 'スイス国立銀行', short: 'SNB', hawk: 0.65, inertia: 0.85, qe: 0.3 }, tech: 90, safe: 1, amp: 0.7,
    shares: { c: 0.51, i: 0.26, g: 0.11, x: 0.72, m: 0.6 },
    res: { gold: 0 }, ind: { pharma: 18, bank: 6, insurance: 8, foodmfg: 6, beverage: 6 },
    exp: { pharma: 5, gold: 4, machinery: 2 }, bloc: 'north', tour: 0.7,
    map: { x: 506, y: 185, r: 10, cont: 'media' },
    flag: { layout: 'cross', colors: ['#2b5a3e', '#f3efe6', '#2b5a3e'], emblem: 'none', emblemColor: '#f3efe6' },
    about: '金融・製薬・精密機器に強い。通貨は安全資産とされる。',
    main: ['金融', '医薬品', '精密機器'],
  },
  {
    id: 'nederia', name: 'オランダ', short: 'オランダ', capital: 'アムステルダム', cities: ['アムステルダム', 'ロッテルダム', 'アイントホーフェン'], gov: '立憲君主制・議院内閣制',
    ccy: { code: 'EUR', name: 'ユーロ', sym: 'EUR ' }, fx0: 160, pop0: 18, popG: 0.5, area: 42, gdp0: 165,
    pot: 1.5, target: 2, rate0: 3.0, infl0: 2.6, unemp0: 3.6, nairu: 3.8, debt0: 46, deficit0: -1.0,
    cb: { name: '欧州中央銀行', short: 'ECB', hawk: 0.6, inertia: 0.85, qe: 0.5 }, tech: 86, safe: 0.5, amp: 0.95,
    shares: { c: 0.43, i: 0.21, g: 0.25, x: 0.9, m: 0.8 },
    res: { natgas: 1 }, ind: { semiequip: 30, logistics: 10, shipping: 6, foodmfg: 6, agri: 4, beverage: 6 },
    exp: { machinery: 4, food: 3, natgas: 1, pharma: 1, electronics: 2 }, bloc: 'north', tour: 0.6,
    map: { x: 480, y: 136, r: 10, cont: 'media' },
    flag: { layout: 'tri-v', colors: ['#d36b26', '#f3efe6', '#24456f'], emblem: 'none', emblemColor: '#24456f' },
    about: '半導体製造装置・物流・化学・農産物に強い貿易国。ユーロ圏の一員。',
    main: ['半導体製造装置', '物流', '農産品'],
  },
  {
    id: 'norvia', name: 'ノルウェー', short: 'ノルウェー', capital: 'オスロ', cities: ['オスロ', 'ベルゲン', 'トロンハイム'], gov: '立憲君主制・議院内閣制',
    ccy: { code: 'NOK', name: 'クローネ', sym: 'NOK ' }, fx0: 14, pop0: 5.5, popG: 0.7, area: 385, gdp0: 75,
    pot: 1.4, target: 2, rate0: 4.5, infl0: 3.0, unemp0: 3.8, nairu: 3.8, debt0: 40, deficit0: 9.0,
    cb: { name: 'ノルウェー銀行', short: 'ノルウェー中銀', hawk: 0.55, inertia: 0.85, qe: 0.2 }, tech: 82, safe: 0.45, amp: 0.9,
    shares: { c: 0.4, i: 0.24, g: 0.23, x: 0.47, m: 0.32 },
    res: { crude: 2, natgas: 3 }, ind: { oilgas: 3, shipping: 10, renew: 4 },
    exp: { crude: 2, natgas: 3, food: 1 }, bloc: 'north', tour: 0.5,
    map: { x: 498, y: 76, r: 22, cont: 'media' },
    flag: { layout: 'cross', colors: ['#16365f', '#e9e4d8', '#c9a23a'], emblem: 'none', emblemColor: '#e9e4d8' },
    about: '原油・天然ガス・水産業の国。巨大な政府系ファンドを持つ。',
    main: ['エネルギー', '海運', '政府系ファンド'],
  },
  {
    id: 'kalahari', name: '南アフリカ', short: '南アフリカ', capital: 'プレトリア', cities: ['ヨハネスブルグ', 'ケープタウン', 'ダーバン'], gov: '共和制・議院内閣制',
    ccy: { code: 'ZAR', name: 'ランド', sym: 'ZAR ' }, fx0: 8, pop0: 61, popG: 1.0, area: 1_220, gdp0: 57,
    pot: 1.5, target: 4.5, rate0: 8.0, infl0: 4.8, unemp0: 31, nairu: 28, debt0: 74, deficit0: -5.0,
    cb: { name: '南アフリカ準備銀行', short: 'SARB', hawk: 0.65, inertia: 0.85, qe: 0.05 }, tech: 45, safe: 0.03, amp: 1.2,
    shares: { c: 0.64, i: 0.15, g: 0.2, x: 0.33, m: 0.32 },
    res: { gold: 4, coal: 3, ironore: 3, copper: 1, uranium: 2, rareearth: 1 }, ind: { mining: 8, bank: 1 },
    exp: { gold: 3, coal: 1.5, ironore: 1, copper: 0.5 }, bloc: 'south', tour: 0.4,
    map: { x: 545, y: 420, r: 36, cont: 'austra' },
    flag: { layout: 'chevron', colors: ['#a9562a', '#e9d29a', '#2c4a3a'], emblem: 'diamond', emblemColor: '#e9d29a' },
    about: '金・白金・石炭など鉱業と金融に強いアフリカの経済大国。',
    main: ['金', '鉱業', '農業'],
  },
  {
    id: 'aztelia', name: 'メキシコ', short: 'メキシコ', capital: 'メキシコシティ', cities: ['メキシコシティ', 'モンテレイ', 'グアダラハラ'], gov: '連邦共和制・大統領制',
    ccy: { code: 'MXN', name: 'ペソ', sym: 'MXN ' }, fx0: 8.5, pop0: 129, popG: 0.7, area: 1_960, gdp0: 270,
    pot: 2.0, target: 3, rate0: 10.5, infl0: 4.5, unemp0: 2.8, nairu: 3.2, debt0: 52, deficit0: -4.5,
    cb: { name: 'メキシコ銀行', short: 'バンシコ', hawk: 0.65, inertia: 0.85, qe: 0.05 }, tech: 50, safe: 0.05, amp: 1.1,
    shares: { c: 0.67, i: 0.22, g: 0.12, x: 0.37, m: 0.38 },
    res: { silver: 24, crude: 2, copper: 3, gold: 2 }, ind: { auto: 4, retail: 2, beverage: 4, agri: 3 },
    exp: { autos: 3, electronics: 2, machinery: 2, crude: 1, food: 1 }, bloc: 'west', tour: 0.7,
    map: { x: 185, y: 272, r: 32, cont: 'occida' },
    flag: { layout: 'quarter', colors: ['#1f6f6a', '#efe6d2', '#a23d2a'], emblem: 'sun', emblemColor: '#a23d2a' },
    about: '自動車・電子機器の製造拠点。アメリカとの貿易の結びつきが強い。',
    main: ['自動車部品', '銀', '観光', '飲料'],
  },
];

export const COUNTRY_MAP = Object.fromEntries(COUNTRY_DEFS.map((d) => [d.id, d])) as Record<CountryId, CountryDef>;
export const COUNTRY_IDS = COUNTRY_DEFS.map((d) => d.id);
export const HOME: CountryId = 'mizuho';
/** 基軸通貨の国（商品価格の建値） */
export const RESERVE: CountryId = 'armelia';

/** 地図上の距離（貿易の重力モデル用） */
export function distance(a: CountryId, b: CountryId) {
  const A = COUNTRY_MAP[a].map, B = COUNTRY_MAP[b].map;
  return Math.max(30, Math.hypot(A.x - B.x, A.y - B.y));
}

/** 格付けの表記 */
export const RATINGS = ['AAA', 'AA', 'A', 'BBB', 'BB', 'B', 'CCC', 'CC', 'C', 'D'];
