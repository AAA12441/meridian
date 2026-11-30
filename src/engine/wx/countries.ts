// 架空国家のマスターデータ（初期設定）。ゲーム進行で経済構造は変化する。
// 現実の国家との対応（モチーフ）は開発資料 docs/COUNTRY_DATABASE.md でのみ管理し、ゲーム内には表示しない。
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
    id: 'mizuho', name: '瑞穂国', short: '瑞穂', capital: '蒼都', cities: ['蒼都', '浪華', '白鷺', '湊川'], gov: '立憲君主制・議院内閣制',
    ccy: { code: 'MZY', name: '円', sym: '¥' }, fx0: 1, pop0: 124, popG: -0.4, area: 378, gdp0: 620,
    pot: 0.8, target: 2, rate0: 2.0, infl0: 2.1, unemp0: 2.6, nairu: 2.7, debt0: 230, deficit0: -4.5,
    cb: { name: '瑞穂中央銀行', short: '瑞銀', hawk: 0.35, inertia: 0.85, qe: 0.9 }, tech: 86, safe: 0.75, amp: 0.8,
    shares: { c: 0.54, i: 0.25, g: 0.2, x: 0.21, m: 0.2 },
    res: { rice: 1.5 }, ind: { auto: 16, robotics: 34, semiequip: 22, memory: 4, entertainment: 10, conv: 30, foodmfg: 5, bank: 5, shipping: 6, hotel: 4 },
    exp: { autos: 5, machinery: 4, electronics: 3, semis: 2, pharma: 1 }, bloc: 'east', tour: 0.7,
    map: { x: 905, y: 196, r: 30, cont: 'insula' },
    flag: { layout: 'border', colors: ['#f4efe4', '#1d3b6e', '#c8a24a'], emblem: 'wave', emblemColor: '#1d3b6e' },
    about: '東の海に連なる島々の国。千年続く職人文化と精密なものづくりで知られ、近年は観光とコンビニ網が経済を支える。プレイヤーの本拠地。',
    main: ['自動車', 'ロボット', '精密機器', '半導体製造装置', 'コンビニ'],
  },
  {
    id: 'armelia', name: 'アルメリア連邦', short: 'アルメリア', capital: 'コロンバード', cities: ['コロンバード', 'ニューハーバー', 'サンヴェリス', 'ノースゲート'], gov: '連邦共和制・大統領制',
    ccy: { code: 'ALM', name: 'アルム', sym: 'Ⱥ' }, fx0: 150, pop0: 336, popG: 0.5, area: 9_800, gdp0: 4_200,
    pot: 2.0, target: 2, rate0: 4.25, infl0: 2.8, unemp0: 4.0, nairu: 4.2, debt0: 122, deficit0: -6.0,
    cb: { name: 'アルメリア連邦準備理事会', short: 'AFR', hawk: 0.6, inertia: 0.8, qe: 0.7 }, tech: 96, safe: 0.85, amp: 1,
    shares: { c: 0.68, i: 0.18, g: 0.17, x: 0.11, m: 0.14 },
    res: { crude: 13, natgas: 23, coal: 7, wheat: 6, copper: 5, gold: 5 }, ind: { ai: 60, chipdesign: 55, cloud: 65, software: 60, cyber: 45, space: 55, aero: 40, defense: 40, bank: 35, insurance: 25, entertainment: 40, retail: 25, restaurant: 30, biotech: 45, pharma: 30, network: 35, datacenter: 45, ev: 12, oilgas: 15, hotel: 20 },
    exp: { electronics: 3, machinery: 3, pharma: 3, crude: 2, natgas: 2, wheat: 1.5, semis: 2 }, bloc: 'west', tour: 0.6,
    map: { x: 215, y: 190, r: 72, cont: 'occida' },
    flag: { layout: 'stripe5', colors: ['#23395b', '#ece4d0', '#b8862e'], emblem: 'stars3', emblemColor: '#ece4d0' },
    about: '西大陸の中央を占める大国。開拓の歴史から挑戦を尊ぶ気風が強く、世界の資本と技術者を集める。基軸通貨アルムを発行する。',
    main: ['AI', 'ソフトウェア', 'クラウド', '金融', '宇宙開発'],
  },
  {
    id: 'huaron', name: '華龍人民共和国', short: '華龍', capital: '龍京', cities: ['龍京', '海津', '南洲', '錦城'], gov: '一党制・人民代表会議',
    ccy: { code: 'LYN', name: '龍元', sym: 'Ly' }, fx0: 21, pop0: 1_410, popG: -0.1, area: 9_600, gdp0: 2_700,
    pot: 4.2, target: 3, rate0: 3.1, infl0: 0.8, unemp0: 5.2, nairu: 5.0, debt0: 84, deficit0: -6.5,
    cb: { name: '華龍人民銀行', short: '華銀', hawk: 0.3, inertia: 0.9, qe: 0.5 }, tech: 80, safe: 0.15, amp: 0.9,
    shares: { c: 0.39, i: 0.42, g: 0.16, x: 0.2, m: 0.17 },
    res: { coal: 50, rareearth: 60, rice: 28, wheat: 17, ironore: 14, gold: 10, lithium: 18 }, ind: { ev: 55, auto: 25, foundry: 10, memory: 10, renew: 55, construction: 30, mining: 15, retail: 20, shipping: 25, logistics: 20, robotics: 25, network: 25, realestate: 25 },
    exp: { electronics: 8, machinery: 6, autos: 3, rareearth: 3, food: 1, semis: 2 }, bloc: 'east', tour: 0.4,
    map: { x: 760, y: 205, r: 78, cont: 'oriens' },
    flag: { layout: 'quarter', colors: ['#8a2230', '#d9b04a', '#1f5e55'], emblem: 'dragon', emblemColor: '#d9b04a' },
    about: '東大陸に広がる人口大国。巨大な工業地帯と輸出港を抱え、電気自動車と再生エネルギーで急速に存在感を高めている。',
    main: ['製造業', '電気自動車', '再生エネルギー', 'レアアース', '貿易'],
  },
  {
    id: 'eisen', name: 'アイゼン共和国', short: 'アイゼン', capital: 'ハルデンベルク', cities: ['ハルデンベルク', 'ラインフルト', 'オステナウ'], gov: '連邦共和制・議院内閣制',
    ccy: { code: 'EMK', name: 'アイゼン・マルカ', sym: 'Mk' }, fx0: 162, pop0: 84, popG: 0.1, area: 357, gdp0: 680,
    pot: 1.0, target: 2, rate0: 3.0, infl0: 2.3, unemp0: 5.6, nairu: 5.4, debt0: 64, deficit0: -2.0,
    cb: { name: 'アイゼン連邦銀行', short: 'AFB', hawk: 0.8, inertia: 0.85, qe: 0.4 }, tech: 85, safe: 0.6, amp: 1,
    shares: { c: 0.52, i: 0.21, g: 0.22, x: 0.43, m: 0.38 },
    res: { coal: 3 }, ind: { auto: 18, robotics: 15, construction: 6, pharma: 8, insurance: 15, defense: 8, renew: 8, logistics: 8 },
    exp: { autos: 6, machinery: 6, pharma: 2, electronics: 2 }, bloc: 'north', tour: 0.4,
    map: { x: 515, y: 150, r: 26, cont: 'media' },
    flag: { layout: 'tri-v', colors: ['#2d3a4a', '#e6e0d2', '#b5562a'], emblem: 'gear', emblemColor: '#2d3a4a' },
    about: '北中央大陸の工業国。鉄と機械で栄えた歴史を持ち、熟練工の育成制度と堅実な財政運営で知られる。',
    main: ['自動車', '産業機械', '化学', '保険'],
  },
  {
    id: 'albion', name: 'アルビオン王国', short: 'アルビオン', capital: 'ロンディニア', cities: ['ロンディニア', 'エディンス', 'マーシア'], gov: '立憲君主制・議院内閣制',
    ccy: { code: 'CRN', name: 'クラウン', sym: 'Cr' }, fx0: 190, pop0: 68, popG: 0.4, area: 243, gdp0: 500,
    pot: 1.2, target: 2, rate0: 4.0, infl0: 3.0, unemp0: 4.3, nairu: 4.4, debt0: 98, deficit0: -4.5,
    cb: { name: 'アルビオン王立銀行', short: 'ARB', hawk: 0.55, inertia: 0.8, qe: 0.7 }, tech: 80, safe: 0.5, amp: 1,
    shares: { c: 0.62, i: 0.18, g: 0.21, x: 0.3, m: 0.32 },
    res: { crude: 1, natgas: 1 }, ind: { bank: 12, insurance: 15, pharma: 8, aero: 8, defense: 6, entertainment: 6, software: 4, biotech: 6 },
    exp: { pharma: 2, machinery: 2, crude: 1, gold: 2 }, bloc: 'north', tour: 0.7,
    map: { x: 432, y: 122, r: 17, cont: 'insula' },
    flag: { layout: 'saltire', colors: ['#2b2f5e', '#e9e2cf', '#4f7a3a'], emblem: 'crown', emblemColor: '#d9b24c' },
    about: '中央大陸の北西に浮かぶ島の王国。かつて海運で世界をつなぎ、いまは金融と保険の中心地として資金が集まる。',
    main: ['金融', '保険', '医薬品', '航空'],
  },
  {
    id: 'lumiere', name: 'リュミエール共和国', short: 'リュミエール', capital: 'ルシエンヌ', cities: ['ルシエンヌ', 'マルセヴァン', 'リヨネ'], gov: '共和制・半大統領制',
    ccy: { code: 'LUM', name: 'リュム', sym: 'Lm' }, fx0: 160, pop0: 68, popG: 0.3, area: 551, gdp0: 450,
    pot: 1.1, target: 2, rate0: 3.0, infl0: 2.4, unemp0: 7.3, nairu: 7.2, debt0: 111, deficit0: -5.0,
    cb: { name: 'リュミエール中央銀行', short: 'LCB', hawk: 0.5, inertia: 0.85, qe: 0.7 }, tech: 78, safe: 0.35, amp: 0.9,
    shares: { c: 0.53, i: 0.24, g: 0.24, x: 0.32, m: 0.33 },
    res: { wheat: 5, uranium: 0 }, ind: { aero: 30, nuclear: 18, hotel: 15, beverage: 12, pharma: 6, defense: 8, insurance: 8, retail: 5 },
    exp: { machinery: 3, food: 3, pharma: 2, wheat: 1 }, bloc: 'north', tour: 1,
    map: { x: 468, y: 183, r: 24, cont: 'media' },
    flag: { layout: 'chevron', colors: ['#efe6d6', '#5a3d7a', '#c49a2e'], emblem: 'sun', emblemColor: '#c49a2e' },
    about: '光の都と呼ばれる首都を持つ文化大国。美食と高級工芸、航空機と原子力の技術で世界の旅行者と投資家を惹きつける。',
    main: ['航空', '高級品', '観光', '原子力'],
  },
  {
    id: 'indra', name: 'インドラ連邦', short: 'インドラ', capital: 'ヴァスプラ', cities: ['ヴァスプラ', 'ムンバラ', 'ベンガロン', 'チェンナリ'], gov: '連邦共和制・議院内閣制',
    ccy: { code: 'RKS', name: 'ラクシャ', sym: 'Rk' }, fx0: 1.8, pop0: 1_430, popG: 0.8, area: 3_290, gdp0: 590,
    pot: 6.3, target: 4, rate0: 6.5, infl0: 4.8, unemp0: 7.8, nairu: 7.5, debt0: 82, deficit0: -7.5,
    cb: { name: 'インドラ準備銀行', short: 'IRB', hawk: 0.55, inertia: 0.85, qe: 0.2 }, tech: 62, safe: 0.1, amp: 1.1,
    shares: { c: 0.6, i: 0.31, g: 0.11, x: 0.22, m: 0.24 },
    res: { coal: 9, rice: 24, wheat: 14, ironore: 7 }, ind: { software: 15, pharma: 12, cloud: 6, retail: 6, agri: 15, foodmfg: 5 },
    exp: { pharma: 3, food: 2, rice: 2, electronics: 1, machinery: 1 }, bloc: 'south', tour: 0.4,
    map: { x: 680, y: 282, r: 40, cont: 'oriens' },
    flag: { layout: 'bi-d', colors: ['#7a2f5a', '#f2e7c9', '#d08a2a'], emblem: 'ring', emblemColor: '#7a2f5a' },
    about: '南へ突き出た大きな半島の国。若い人口と数学教育の伝統を背景に、ソフトウェアと後発医薬品で世界の工場兼研究所になりつつある。',
    main: ['ITサービス', '医薬品', '農業'],
  },
  {
    id: 'hanseong', name: 'ハンソン共和国', short: 'ハンソン', capital: 'ハンソン', cities: ['ハンソン', 'プサンナ', 'インチョル'], gov: '共和制・大統領制',
    ccy: { code: 'HWN', name: 'ハン', sym: 'Hn' }, fx0: 0.11, pop0: 52, popG: -0.2, area: 100, gdp0: 255,
    pot: 2.0, target: 2, rate0: 3.25, infl0: 2.4, unemp0: 2.9, nairu: 3.2, debt0: 52, deficit0: -2.0,
    cb: { name: 'ハンソン銀行', short: 'HSB', hawk: 0.55, inertia: 0.85, qe: 0.3 }, tech: 88, safe: 0.2, amp: 1.2,
    shares: { c: 0.48, i: 0.32, g: 0.18, x: 0.44, m: 0.42 },
    res: {}, ind: { memory: 60, foundry: 10, ev: 10, auto: 6, shipping: 20, network: 8, entertainment: 6 },
    exp: { semis: 7, electronics: 4, autos: 3, machinery: 2 }, bloc: 'east', tour: 0.4,
    map: { x: 845, y: 186, r: 14, cont: 'oriens' },
    flag: { layout: 'quarter', colors: ['#f2efe8', '#2f6b6b', '#d08a2a'], emblem: 'diamond', emblemColor: '#20242b' },
    about: '東大陸の小さな半島に位置する技術立国。巨大な財閥グループがメモリと電子機器で世界市場を争い、文化コンテンツの輸出も盛ん。',
    main: ['メモリ', '電子機器', '造船', 'エンタメ'],
  },
  {
    id: 'suikai', name: '翠海共和国', short: '翠海', capital: '翠港', cities: ['翠港', '高雄浦', '新竹原'], gov: '共和制・総統制',
    ccy: { code: 'SDL', name: '翠元', sym: 'Sd' }, fx0: 4.7, pop0: 23, popG: 0.0, area: 36, gdp0: 120,
    pot: 2.6, target: 2, rate0: 2.0, infl0: 2.0, unemp0: 3.4, nairu: 3.6, debt0: 28, deficit0: -0.5,
    cb: { name: '翠海中央銀行', short: '翠銀', hawk: 0.5, inertia: 0.9, qe: 0.2 }, tech: 90, safe: 0.25, amp: 1.2,
    shares: { c: 0.45, i: 0.27, g: 0.14, x: 0.64, m: 0.5 },
    res: {}, ind: { foundry: 65, chipdesign: 8, network: 10, optical: 10 },
    exp: { semis: 9, electronics: 4 }, bloc: 'east', tour: 0.3,
    map: { x: 852, y: 262, r: 10, cont: 'insula' },
    flag: { layout: 'band', colors: ['#1e6b5c', '#f2efe6', '#e2b23a'], emblem: 'star', emblemColor: '#e2b23a' },
    about: '翡翠色の海に浮かぶ島国。山がちな国土に世界最先端の半導体工場が集まり、「シリコンの島」と呼ばれる。',
    main: ['半導体製造', '電子部品'],
  },
  {
    id: 'volga', name: 'ヴォルガ連邦', short: 'ヴォルガ', capital: 'ヴォルグラード', cities: ['ヴォルグラード', 'セヴェルスク', 'ウラリスク'], gov: '連邦共和制・大統領制',
    ccy: { code: 'VOL', name: 'ヴォル', sym: 'Vl' }, fx0: 1.7, pop0: 144, popG: -0.4, area: 17_100, gdp0: 300,
    pot: 1.2, target: 4, rate0: 9.0, infl0: 6.5, unemp0: 3.0, nairu: 3.8, debt0: 20, deficit0: -2.0,
    cb: { name: 'ヴォルガ中央銀行', short: 'VCB', hawk: 0.7, inertia: 0.75, qe: 0.1 }, tech: 55, safe: 0.05, amp: 1.3,
    shares: { c: 0.52, i: 0.22, g: 0.18, x: 0.26, m: 0.18 },
    res: { crude: 11, natgas: 17, coal: 5, wheat: 11, gold: 10, uranium: 6, copper: 4, ironore: 4 }, ind: { oilgas: 12, mining: 10, defense: 10, nuclear: 12 },
    exp: { crude: 6, natgas: 5, wheat: 2, coal: 1, gold: 1, uranium: 1 }, bloc: 'north', tour: 0.2,
    map: { x: 625, y: 105, r: 70, cont: 'media' },
    flag: { layout: 'tri-h', colors: ['#3f4f5f', '#d8cfb8', '#5a7a4a'], emblem: 'mountain', emblemColor: '#d8cfb8' },
    about: '北の大地に広がる世界最大の国土を持つ国。凍土の下に眠る原油・天然ガス・金属資源が経済の生命線となっている。',
    main: ['エネルギー', '鉱業', '小麦'],
  },
  {
    id: 'alzahra', name: 'アルザハラ王国', short: 'アルザハラ', capital: 'ザフラーン', cities: ['ザフラーン', 'ジェダラ', 'ネオムラ'], gov: '絶対君主制',
    ccy: { code: 'ZHL', name: 'ザハル', sym: 'Zh' }, fx0: 40, pop0: 36, popG: 1.5, area: 2_150, gdp0: 165,
    pot: 2.6, target: 2, rate0: 5.0, infl0: 1.8, unemp0: 4.9, nairu: 5.0, debt0: 26, deficit0: -2.0,
    cb: { name: 'アルザハラ通貨庁', short: 'ZMA', hawk: 0.6, inertia: 0.9, qe: 0 }, tech: 50, safe: 0.2, amp: 1.2,
    shares: { c: 0.42, i: 0.28, g: 0.24, x: 0.35, m: 0.29 },
    res: { crude: 13, natgas: 3 }, ind: { oilgas: 18, construction: 4, hotel: 3 },
    exp: { crude: 10, natgas: 1 }, bloc: 'gulf', tour: 0.4,
    map: { x: 590, y: 255, r: 34, cont: 'media' },
    flag: { layout: 'band', colors: ['#14603e', '#f3efe4', '#14603e'], emblem: 'crescent', emblemColor: '#f3efe4' },
    about: '砂漠の半島を治める王国。世界最大級の油田を持ち、石油収入で砂漠に未来都市を築く国家改造計画を進めている。',
    main: ['石油', '天然ガス', '都市開発'],
  },
  {
    id: 'ocia', name: 'オーシア連邦', short: 'オーシア', capital: 'カンベラーナ', cities: ['カンベラーナ', 'シドニア', 'パースフィールド'], gov: '立憲君主制・連邦議会制',
    ccy: { code: 'OCL', name: 'オーシャル', sym: 'Oc' }, fx0: 98, pop0: 27, popG: 1.2, area: 7_690, gdp0: 255,
    pot: 2.3, target: 2.5, rate0: 4.1, infl0: 3.4, unemp0: 3.9, nairu: 4.2, debt0: 50, deficit0: -1.5,
    cb: { name: 'オーシア準備銀行', short: 'ORB', hawk: 0.5, inertia: 0.85, qe: 0.4 }, tech: 75, safe: 0.3, amp: 0.9,
    shares: { c: 0.5, i: 0.24, g: 0.22, x: 0.25, m: 0.22 },
    res: { ironore: 38, coal: 8, lithium: 47, gold: 10, copper: 4, uranium: 8, wheat: 4, natgas: 4 }, ind: { mining: 20, bank: 3, agri: 4 },
    exp: { ironore: 6, coal: 3, lithium: 2, natgas: 2, gold: 2, wheat: 1 }, bloc: 'south', tour: 0.6,
    map: { x: 880, y: 455, r: 48, cont: 'austra' },
    flag: { layout: 'canton', colors: ['#1b5e7a', '#f0e6d0', '#d48a2a'], emblem: 'stars3', emblemColor: '#f0e6d0' },
    about: '南洋に浮かぶ島大陸の国。赤い大地から掘り出す鉄鉱石とリチウムで世界の工場を支え、ゆったりした暮らしぶりで移住者を集める。',
    main: ['鉱業', '農業', '観光'],
  },
  {
    id: 'maplia', name: 'メープリア連邦', short: 'メープリア', capital: 'オタヴィル', cities: ['オタヴィル', 'トロネア', 'ヴァンクレスト'], gov: '立憲君主制・連邦議会制',
    ccy: { code: 'MPL', name: 'メープル', sym: 'Mp' }, fx0: 110, pop0: 40, popG: 1.0, area: 9_980, gdp0: 315,
    pot: 1.7, target: 2, rate0: 3.75, infl0: 2.6, unemp0: 6.0, nairu: 5.8, debt0: 107, deficit0: -1.5,
    cb: { name: 'メープリア銀行', short: 'BMP', hawk: 0.5, inertia: 0.85, qe: 0.5 }, tech: 78, safe: 0.4, amp: 0.95,
    shares: { c: 0.56, i: 0.22, g: 0.21, x: 0.33, m: 0.33 },
    res: { crude: 6, natgas: 5, uranium: 15, wheat: 5, gold: 6, copper: 2 }, ind: { oilgas: 6, mining: 8, bank: 5, insurance: 5 },
    exp: { crude: 5, natgas: 2, uranium: 2, wheat: 1.5, gold: 1, autos: 1 }, bloc: 'west', tour: 0.5,
    map: { x: 200, y: 98, r: 58, cont: 'occida' },
    flag: { layout: 'bi-d', colors: ['#7c2433', '#efe7d6', '#3d6b5a'], emblem: 'leaf', emblemColor: '#efe7d6' },
    about: '西大陸の北部を占める森と湖の国。豊富な資源と安定した金融制度を持ち、隣国アルメリアと密接な経済関係にある。',
    main: ['資源', 'エネルギー', 'ウラン', '金融'],
  },
  {
    id: 'verde', name: 'ヴェルデ共和国', short: 'ヴェルデ', capital: 'ブラジリス', cities: ['ブラジリス', 'サンパウロス', 'リオヴェルデ'], gov: '連邦共和制・大統領制',
    ccy: { code: 'VRD', name: 'ヴェルド', sym: 'Vd' }, fx0: 27, pop0: 216, popG: 0.5, area: 8_510, gdp0: 330,
    pot: 2.0, target: 3, rate0: 10.5, infl0: 4.2, unemp0: 7.5, nairu: 8.0, debt0: 86, deficit0: -7.0,
    cb: { name: 'ヴェルデ中央銀行', short: 'BCV', hawk: 0.7, inertia: 0.8, qe: 0.1 }, tech: 52, safe: 0.05, amp: 1.3,
    shares: { c: 0.63, i: 0.17, g: 0.19, x: 0.18, m: 0.17 },
    res: { ironore: 17, coffee: 35, crude: 4, wheat: 1, rice: 1, lithium: 2, gold: 3, copper: 2 }, ind: { agri: 15, mining: 10, oilgas: 4, foodmfg: 4 },
    exp: { ironore: 4, food: 4, coffee: 2, crude: 2 }, bloc: 'south', tour: 0.4,
    map: { x: 300, y: 395, r: 58, cont: 'austra' },
    flag: { layout: 'band', colors: ['#3a8a6a', '#e9d7a8', '#8a3b2a'], emblem: 'sun', emblemColor: '#8a3b2a' },
    about: '南大陸の大河と密林に抱かれた国。広大な農地と鉱山で世界の食卓と製鉄所を支える一方、通貨の不安定さに悩まされてきた。',
    main: ['農業', '鉄鉱石', 'コーヒー'],
  },
  {
    id: 'meridia', name: 'メリディアン都市共和国', short: 'メリディア', capital: 'メリディアン', cities: ['メリディアン'], gov: '共和制・議院内閣制',
    ccy: { code: 'MRD', name: 'メリディ', sym: 'Md' }, fx0: 112, pop0: 6, popG: 1.0, area: 0.73, gdp0: 75,
    pot: 2.5, target: 2, rate0: 3.5, infl0: 2.4, unemp0: 2.0, nairu: 2.2, debt0: 160, deficit0: 2.0,
    cb: { name: 'メリディアン金融管理局', short: 'MMA', hawk: 0.55, inertia: 0.9, qe: 0.1 }, tech: 85, safe: 0.55, amp: 1,
    shares: { c: 0.33, i: 0.24, g: 0.1, x: 1.7, m: 1.37 },
    res: {}, ind: { logistics: 8, shipping: 10, bank: 6, datacenter: 4, hotel: 3 },
    exp: { electronics: 3, machinery: 2, pharma: 1 }, bloc: 'east', tour: 0.8,
    map: { x: 792, y: 345, r: 6, cont: 'insula' },
    flag: { layout: 'bi-h', colors: ['#2f5f8a', '#f3efe6', '#2f5f8a'], emblem: 'ring', emblemColor: '#f3efe6' },
    about: '海峡の要衝に築かれた都市国家。子午線にちなむ名を持ち、世界の船と資金が行き交う中継港として繁栄している。',
    main: ['金融', '物流', '海運'],
  },
  {
    id: 'hekinan', name: '碧南共和国', short: '碧南', capital: '碧都', cities: ['碧都', '南江', '海防'], gov: '一党制・国会',
    ccy: { code: 'HKN', name: '碧貨', sym: 'Hk' }, fx0: 0.006, pop0: 100, popG: 0.7, area: 331, gdp0: 65,
    pot: 6.0, target: 4, rate0: 4.5, infl0: 3.5, unemp0: 2.3, nairu: 2.4, debt0: 37, deficit0: -3.5,
    cb: { name: '碧南国家銀行', short: '碧銀', hawk: 0.5, inertia: 0.85, qe: 0.1 }, tech: 48, safe: 0.05, amp: 1.2,
    shares: { c: 0.62, i: 0.32, g: 0.07, x: 0.93, m: 0.87 },
    res: { rice: 6, coffee: 17, coal: 1 }, ind: { foodmfg: 3, agri: 4 },
    exp: { electronics: 4, food: 2, coffee: 1, rice: 1, machinery: 1 }, bloc: 'east', tour: 0.5,
    map: { x: 795, y: 298, r: 18, cont: 'oriens' },
    flag: { layout: 'tri-v', colors: ['#2a7f6e', '#e9c95a', '#c23d3d'], emblem: 'star', emblemColor: '#e9c95a' },
    about: '東大陸の南岸に細長く延びる国。勤勉な若い労働力と港湾整備で、世界の組み立て工場が次々と移ってきている。',
    main: ['電子機器の組立', '繊維', 'コーヒー', '米'],
  },
  {
    id: 'nusalia', name: 'ヌサリア共和国', short: 'ヌサリア', capital: 'ジャヤカルタ', cities: ['ジャヤカルタ', 'スラバヤン', 'メダリア'], gov: '共和制・大統領制',
    ccy: { code: 'NSA', name: 'ヌサ', sym: 'Ns' }, fx0: 0.0095, pop0: 278, popG: 0.9, area: 1_900, gdp0: 210,
    pot: 5.0, target: 3, rate0: 6.0, infl0: 3.0, unemp0: 5.3, nairu: 5.2, debt0: 39, deficit0: -2.5,
    cb: { name: 'ヌサリア銀行', short: 'BNS', hawk: 0.55, inertia: 0.85, qe: 0.1 }, tech: 45, safe: 0.05, amp: 1.1,
    shares: { c: 0.54, i: 0.29, g: 0.08, x: 0.22, m: 0.2 },
    res: { coal: 9, natgas: 2, copper: 4, gold: 4, rice: 8, coffee: 7, rareearth: 2 }, ind: { mining: 10, agri: 6 },
    exp: { coal: 4, natgas: 1, food: 2, copper: 1 }, bloc: 'east', tour: 0.6,
    map: { x: 840, y: 382, r: 34, cont: 'insula' },
    flag: { layout: 'bi-h', colors: ['#c4632a', '#f2ead8', '#c4632a'], emblem: 'mountain', emblemColor: '#c4632a' },
    about: '一万を超える島々からなる海洋国家。ニッケルや石炭などの資源に恵まれ、若い人口とともに内需が力強く伸びている。',
    main: ['鉱業', '資源', '農業'],
  },
  {
    id: 'alpina', name: 'アルピナ連邦', short: 'アルピナ', capital: 'ベルネア', cities: ['ベルネア', 'ツィラ', 'ジュネヴァ'], gov: '連邦共和制・合議制',
    ccy: { code: 'ALP', name: 'アルプ', sym: 'Ap' }, fx0: 170, pop0: 9, popG: 0.7, area: 41, gdp0: 135,
    pot: 1.5, target: 1, rate0: 1.25, infl0: 1.2, unemp0: 2.2, nairu: 2.5, debt0: 38, deficit0: 0.3,
    cb: { name: 'アルピナ国立銀行', short: 'ANB', hawk: 0.65, inertia: 0.85, qe: 0.3 }, tech: 90, safe: 1, amp: 0.7,
    shares: { c: 0.51, i: 0.26, g: 0.11, x: 0.72, m: 0.6 },
    res: { gold: 0 }, ind: { pharma: 18, bank: 6, insurance: 8, foodmfg: 6, beverage: 6 },
    exp: { pharma: 5, gold: 4, machinery: 2 }, bloc: 'north', tour: 0.7,
    map: { x: 506, y: 185, r: 10, cont: 'media' },
    flag: { layout: 'cross', colors: ['#2b5a3e', '#f3efe6', '#2b5a3e'], emblem: 'none', emblemColor: '#f3efe6' },
    about: '雪の峰々に囲まれた内陸の小国。中立の伝統と通貨の堅さから世界の資金の避難先となり、精密な医薬と時計の技術を誇る。',
    main: ['金融', '医薬品', '精密機器'],
  },
  {
    id: 'nederia', name: 'ネーデリア王国', short: 'ネーデリア', capital: 'アムステラ', cities: ['アムステラ', 'ロッテルハーフェン', 'エインデン'], gov: '立憲君主制・議院内閣制',
    ccy: { code: 'NDR', name: 'ネーデ', sym: 'Nd' }, fx0: 160, pop0: 18, popG: 0.5, area: 42, gdp0: 165,
    pot: 1.5, target: 2, rate0: 3.0, infl0: 2.6, unemp0: 3.6, nairu: 3.8, debt0: 46, deficit0: -1.0,
    cb: { name: 'ネーデリア銀行', short: 'NLB', hawk: 0.6, inertia: 0.85, qe: 0.5 }, tech: 86, safe: 0.5, amp: 0.95,
    shares: { c: 0.43, i: 0.21, g: 0.25, x: 0.9, m: 0.8 },
    res: { natgas: 1 }, ind: { semiequip: 30, logistics: 10, shipping: 6, foodmfg: 6, agri: 4, beverage: 6 },
    exp: { machinery: 4, food: 3, natgas: 1, pharma: 1, electronics: 2 }, bloc: 'north', tour: 0.6,
    map: { x: 480, y: 136, r: 10, cont: 'media' },
    flag: { layout: 'tri-v', colors: ['#d36b26', '#f3efe6', '#24456f'], emblem: 'none', emblemColor: '#24456f' },
    about: '海を埋め立てて国土を広げてきた低地の王国。大陸最大の港と、世界でただ一つの最先端露光装置メーカーを擁する。',
    main: ['半導体製造装置', '物流', '農産品'],
  },
  {
    id: 'norvia', name: 'ノルヴィア王国', short: 'ノルヴィア', capital: 'オスヴィク', cities: ['オスヴィク', 'ベルゲナ', 'トロンハイム'], gov: '立憲君主制・議院内閣制',
    ccy: { code: 'NRK', name: 'ノルク', sym: 'Nk' }, fx0: 14, pop0: 5.5, popG: 0.7, area: 385, gdp0: 75,
    pot: 1.4, target: 2, rate0: 4.5, infl0: 3.0, unemp0: 3.8, nairu: 3.8, debt0: 40, deficit0: 9.0,
    cb: { name: 'ノルヴィア銀行', short: 'NVB', hawk: 0.55, inertia: 0.85, qe: 0.2 }, tech: 82, safe: 0.45, amp: 0.9,
    shares: { c: 0.4, i: 0.24, g: 0.23, x: 0.47, m: 0.32 },
    res: { crude: 2, natgas: 3 }, ind: { oilgas: 3, shipping: 10, renew: 4 },
    exp: { crude: 2, natgas: 3, food: 1 }, bloc: 'north', tour: 0.5,
    map: { x: 498, y: 76, r: 22, cont: 'media' },
    flag: { layout: 'cross', colors: ['#16365f', '#e9e4d8', '#c9a23a'], emblem: 'none', emblemColor: '#e9e4d8' },
    about: 'フィヨルドが刻まれた北の王国。海底油田の収入を巨大な政府系ファンドで運用し、そのお金で世界中の株を保有している。',
    main: ['エネルギー', '海運', '政府系ファンド'],
  },
  {
    id: 'kalahari', name: 'カラハリ共和国', short: 'カラハリ', capital: 'プレトリス', cities: ['プレトリス', 'ヨハネスブール', 'ケープトン'], gov: '共和制・議院内閣制',
    ccy: { code: 'KRD', name: 'カール', sym: 'Kd' }, fx0: 8, pop0: 61, popG: 1.0, area: 1_220, gdp0: 57,
    pot: 1.5, target: 4.5, rate0: 8.0, infl0: 4.8, unemp0: 31, nairu: 28, debt0: 74, deficit0: -5.0,
    cb: { name: 'カラハリ準備銀行', short: 'KRB', hawk: 0.65, inertia: 0.85, qe: 0.05 }, tech: 45, safe: 0.03, amp: 1.2,
    shares: { c: 0.64, i: 0.15, g: 0.2, x: 0.33, m: 0.32 },
    res: { gold: 4, coal: 3, ironore: 3, copper: 1, uranium: 2, rareearth: 1 }, ind: { mining: 8, bank: 1 },
    exp: { gold: 3, coal: 1.5, ironore: 1, copper: 0.5 }, bloc: 'south', tour: 0.4,
    map: { x: 545, y: 420, r: 36, cont: 'austra' },
    flag: { layout: 'chevron', colors: ['#a9562a', '#e9d29a', '#2c4a3a'], emblem: 'diamond', emblemColor: '#e9d29a' },
    about: '南の大陸の先端にある国。金と鉱物資源を産出し、豊かな自然と多様な文化を持つが、高い失業率が長年の課題となっている。',
    main: ['金', '鉱業', '農業'],
  },
  {
    id: 'aztelia', name: 'アズテリア連邦', short: 'アズテリア', capital: 'テノチカ', cities: ['テノチカ', 'モンテレア', 'グアダラ'], gov: '連邦共和制・大統領制',
    ccy: { code: 'AZP', name: 'アズテカ', sym: 'Az' }, fx0: 8.5, pop0: 129, popG: 0.7, area: 1_960, gdp0: 270,
    pot: 2.0, target: 3, rate0: 10.5, infl0: 4.5, unemp0: 2.8, nairu: 3.2, debt0: 52, deficit0: -4.5,
    cb: { name: 'アズテリア銀行', short: 'BAZ', hawk: 0.65, inertia: 0.85, qe: 0.05 }, tech: 50, safe: 0.05, amp: 1.1,
    shares: { c: 0.67, i: 0.22, g: 0.12, x: 0.37, m: 0.38 },
    res: { silver: 24, crude: 2, copper: 3, gold: 2 }, ind: { auto: 4, retail: 2, beverage: 4, agri: 3 },
    exp: { autos: 3, electronics: 2, machinery: 2, crude: 1, food: 1 }, bloc: 'west', tour: 0.7,
    map: { x: 185, y: 272, r: 32, cont: 'occida' },
    flag: { layout: 'quarter', colors: ['#1f6f6a', '#efe6d2', '#a23d2a'], emblem: 'sun', emblemColor: '#a23d2a' },
    about: '西大陸の南部、二つの海にはさまれた国。古代文明の遺跡と銀山で知られ、隣の大国に近い立地から工場の進出が相次ぐ。',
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
