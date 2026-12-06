// 世界の国・地域の一覧（v18）。data.ts の表を読み、詳細シミュレーションの22か国・地域と結びつける。
// 推定値（技術力・インフラ・政治的安定性・参入難易度・平均賃金・消費水準など）は統計から計算するゲーム独自の値。
import type { CountryId } from '../types';
import { WORLD_ROWS } from './data';

export type Region = 'ea' | 'sea' | 'sa' | 'ca' | 'na' | 'la' | 'eu' | 'me' | 'af' | 'oc';
export const REGION_NAME: Record<Region, string> = {
  ea: '東アジア', sea: '東南アジア', sa: '南アジア', ca: '中央アジア', na: '北米', la: '中南米・カリブ', eu: 'ヨーロッパ', me: '中東・コーカサス', af: 'アフリカ', oc: 'オセアニア',
};
export const REGIONS = Object.keys(REGION_NAME) as Region[];
/** 為替制度 */
export type Regime = 'F' | 'M' | 'P' | 'E' | 'X' | 'C' | 'D';
export const REGIME_NAME: Record<Regime, string> = { F: '変動相場制', M: '管理相場制', P: '固定相場制（米ドル）', E: '共通通貨（ユーロ）', X: '固定相場制（ユーロ）', C: '共通通貨', D: '他国の通貨を使用' };
export type Quality = 'A' | 'B' | 'E';
export const QUALITY_NAME: Record<Quality, string> = { A: '公開統計の概数', B: '公開統計の概数（一部推定）', E: 'ゲーム独自の推定値' };

export const DATA_YEAR = 2023;
export const DATA_SOURCE = '世界銀行（WDI）・IMF（World Economic Outlook）・各国中央銀行・国連人口推計などの公開統計を参考にした概数';

export interface WorldDef {
  iso: string;
  name: string;
  capital: string;
  region: Region;
  /** 国家 or 経済地域 */
  kind: 's' | 'r';
  lat: number; lon: number;
  ccy: { code: string; name: string };
  regime: Regime;
  /** 1米ドルあたりの現地通貨（基準年） */
  perUsd: number;
  pop: number;        // 百万人
  gdpUsd: number;     // 十億米ドル
  growth: number; infl: number; unemp: number; rate: number; debt: number; expPct: number; tax: number;
  rating: string;
  inds: string[];
  res: string[];
  /** 株式市場 0 なし / 1 参入が難しい・小規模 / 2 新興国 / 3 先進国 */
  mkt: 0 | 1 | 2 | 3;
  q: Quality;
  /** 詳細シミュレーションの国（主要22か国・地域） */
  detail?: CountryId;
  // ---- 推定（ゲーム独自）
  gdpPc: number;      // 一人当たりGDP（米ドル）
  tech: number;       // 技術力 0..100
  infra: number;      // インフラ整備 0..100
  stab: number;       // 政治的安定性 0..100
  entry: number;      // 外国企業の参入難易度 0..100（高いほど難しい）
  wage: number;       // 平均賃金（年・米ドル）
  consume: number;    // 消費水準（一人当たり家計消費・米ドル）
  labor: number;      // 労働人口（百万人）
  popG: number;       // 人口増加率（%）
  deficit: number;    // 財政収支（GDP比%）
  impPct: number;     // 輸入（GDP比%）
  pot: number;        // 潜在成長率（%）
  target: number;     // 物価の目標・平常値（%）
}

/** 詳細シミュレーションの国と ISO コードの対応（内部 id は旧セーブとの互換のため従来のまま） */
export const DETAIL_ISO: Record<CountryId, string> = {
  mizuho: 'JP', armelia: 'US', huaron: 'CN', eisen: 'DE', albion: 'GB', lumiere: 'FR', indra: 'IN', hanseong: 'KR', suikai: 'TW', volga: 'RU',
  alzahra: 'SA', ocia: 'AU', maplia: 'CA', verde: 'BR', meridia: 'SG', hekinan: 'VN', nusalia: 'ID', alpina: 'CH', nederia: 'NL', norvia: 'NO',
  kalahari: 'ZA', aztelia: 'MX',
};
const ISO_DETAIL: Record<string, CountryId> = Object.fromEntries(Object.entries(DETAIL_ISO).map(([k, v]) => [v, k as CountryId]));

const RATING_ORDER = ['AAA', 'AA+', 'AA', 'AA-', 'A+', 'A', 'A-', 'BBB+', 'BBB', 'BBB-', 'BB+', 'BB', 'BB-', 'B+', 'B', 'B-', 'CCC+', 'CCC', 'CCC-', 'CC', 'C', 'SD', 'D'];
/** 格付けを 0..9（詳細シミュレーションと同じ尺度：0=AAA … 9=D）に。格付けなしは所得から推定 */
export function ratingIdx(r: string, gdpPc: number): number {
  const i = RATING_ORDER.indexOf(r);
  if (i < 0) return gdpPc > 40000 ? 2 : gdpPc > 12000 ? 4 : gdpPc > 4000 ? 5 : 6;
  return Math.min(9, Math.round(i * 9 / 22));
}
export const RATING_LABEL = ['AAA', 'AA', 'A', 'BBB', 'BB', 'B', 'CCC', 'CC', 'C', 'D'];

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const UNSTABLE = new Set(['AF', 'SY', 'YE', 'SD', 'SS', 'SO', 'LY', 'HT', 'MM', 'ML', 'BF', 'NE', 'CF', 'CD', 'VE', 'LB', 'IQ', 'ET', 'UA', 'PS', 'KP', 'TD', 'ER', 'BI', 'MZ', 'NG', 'PK', 'IR', 'RU', 'BY', 'GN', 'GA', 'SL', 'LR']);
const CLOSED = new Set(['KP', 'TM', 'ER', 'CU', 'IR', 'SY', 'VE', 'MM', 'BY', 'AF', 'RU', 'LA', 'ET', 'DZ', 'SD', 'SS', 'SO', 'YE', 'LY', 'VA']);

function derive(iso: string, b: Omit<WorldDef, 'gdpPc' | 'tech' | 'infra' | 'stab' | 'entry' | 'wage' | 'consume' | 'labor' | 'popG' | 'deficit' | 'impPct' | 'pot' | 'target'>): WorldDef {
  const gdpPc = b.gdpUsd * 1e3 / Math.max(0.001, b.pop);
  const inc = clamp(Math.log10(Math.max(300, gdpPc)), 2.5, 5.2); // 300ドル〜16万ドル
  const incN = (inc - 2.5) / 2.7; // 0..1
  const hiTech = ['semi', 'ai', 'it', 'aero', 'pharma', 'elec', 'mach', 'auto', 'chem'].filter((t) => b.inds.includes(t)).length;
  const tech = Math.round(clamp(15 + incN * 60 + hiTech * 4 + (b.mkt === 3 ? 5 : 0), 5, 99));
  const stab = Math.round(clamp(25 + incN * 55 - (UNSTABLE.has(iso) ? 30 : 0) + (b.rating.startsWith('A') ? 8 : 0) - (b.infl > 20 ? 10 : 0), 3, 97));
  const infra = Math.round(clamp(10 + incN * 70 + (b.inds.includes('logi') ? 8 : 0) + (stab - 50) * 0.15, 5, 98));
  const entry = Math.round(clamp(70 - incN * 35 - (b.mkt >= 2 ? 8 : 0) + (CLOSED.has(iso) ? 35 : 0) + (b.kind === 'r' ? 0 : 0), 5, 98));
  const wage = Math.round(gdpPc * clamp(0.38 + incN * 0.2, 0.35, 0.6));
  const consume = Math.round(gdpPc * (b.inds.includes('oil') && gdpPc > 20000 ? 0.38 : 0.55));
  const young = gdpPc < 5000 ? 1 : gdpPc < 15000 ? 0.6 : 0.2;
  const popG = Math.round((b.region === 'af' ? 2.4 : b.region === 'sa' || b.region === 'me' ? 1.3 : b.region === 'la' || b.region === 'sea' || b.region === 'ca' || b.region === 'oc' ? 0.9 : b.region === 'eu' || b.region === 'ea' ? -0.1 : 0.5) * young * 100 + (b.region === 'eu' || b.region === 'ea' ? -10 : 10)) / 100;
  const labor = Math.round(b.pop * clamp(0.38 + incN * 0.14, 0.3, 0.55) * 100) / 100;
  const deficit = Math.round(clamp(-1.5 - b.debt / 60 + (b.inds.includes('oil') ? 1.5 : 0), -9, 4) * 10) / 10;
  const impPct = Math.round(clamp(b.expPct * (b.inds.includes('oil') || b.res.includes('crude') ? 0.85 : 1.08) + (b.inds.includes('remit') ? 8 : 0), 3, 210));
  // 潜在成長率：所得が低いほど追いつく余地が大きい（安定性・インフラ・人口で上下）
  const pot = Math.round(clamp(1 + (1 - incN) * 4.2 * (0.5 + stab / 200) + popG * 0.5 + (infra - 50) * 0.01, 0.3, 7.5) * 10) / 10;
  const target = b.regime === 'E' || b.regime === 'X' ? 2 : gdpPc > 25000 ? 2 : gdpPc > 8000 ? 3 : 5;
  return { ...b, gdpPc: Math.round(gdpPc), tech, infra, stab, entry, wage, consume, labor, popG, deficit, impPct, pot, target };
}

function parse(): WorldDef[] {
  const out: WorldDef[] = [];
  for (const line of WORLD_ROWS.trim().split('\n')) {
    const f = line.split('|');
    if (f.length < 25) continue;
    const [iso, name, capital, region, kind, lat, lon, code, cname, regime, perUsd, pop, gdp, g, infl, u, rate, debt, exp, tax, rating, inds, res, mkt, q] = f;
    out.push(derive(iso, {
      iso, name, capital, region: region as Region, kind: kind as 's' | 'r', lat: +lat, lon: +lon, ccy: { code, name: cname }, regime: regime as Regime,
      perUsd: +perUsd, pop: +pop, gdpUsd: +gdp, growth: +g, infl: +infl, unemp: +u, rate: +rate, debt: +debt, expPct: +exp, tax: +tax, rating,
      inds: inds === '-' ? [] : inds.split(','), res: res === '-' ? [] : res.split(','), mkt: +mkt as WorldDef['mkt'], q: q as Quality, detail: ISO_DETAIL[iso],
    }));
  }
  return out;
}

export const WORLD: WorldDef[] = parse();
export const WORLD_MAP: Record<string, WorldDef> = Object.fromEntries(WORLD.map((d) => [d.iso, d]));
/** 簡易シミュレーションで動かす国・地域（詳細の22か国以外） */
export const LITE_DEFS: WorldDef[] = WORLD.filter((d) => !d.detail);
export const isoOf = (id: string): string => (DETAIL_ISO as Record<string, string>)[id] ?? id;
export const detailOf = (iso: string): CountryId | undefined => ISO_DETAIL[iso];

/** 国旗（端末の国旗絵文字。ISO の2文字から作る） */
export function flagEmoji(iso: string): string {
  if (!/^[A-Z]{2}$/.test(iso)) return '🏳️';
  return String.fromCodePoint(...[...iso].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65));
}

/** 主要産業・資源の表示名 */
export const IND_TAG: Record<string, string> = {
  ai: 'AI', it: 'IT', fin: '金融', semi: '半導体', auto: '自動車', mach: '機械', chem: '化学', pharma: '医薬品', elec: '電子機器', steel: '鉄鋼', ship: '造船', oil: '石油',
  gas: '天然ガス', mining: '鉱業', agri: '農業', food: '食品', textile: '繊維', apparel: '衣料', tour: '観光', retail: '小売', logi: '物流', aero: '航空宇宙', defense: '防衛',
  ecom: '電子商取引', ev: '電気自動車', energy: '電力・エネルギー', remit: '海外送金', fish: '水産業', forest: '林業', edu: '教育',
};
export const RES_TAG: Record<string, string> = {
  crude: '原油', natgas: '天然ガス', coal: '石炭', ironore: '鉄鉱石', copper: '銅', gold: '金', silver: '銀', lithium: 'リチウム', nickel: 'ニッケル', cobalt: 'コバルト',
  rareearth: 'レアアース', wheat: '小麦', rice: '米', soy: '大豆', corn: 'トウモロコシ', coffee: 'コーヒー', uranium: 'ウラン', potash: 'カリ', platinum: '白金', manganese: 'マンガン',
  boron: 'ホウ素', chrome: 'クロム', tea: '茶', cocoa: 'カカオ', cashew: 'カシューナッツ', vanilla: 'バニラ', graphite: '黒鉛', rubber: 'ゴム', rutile: 'ルチル', zinc: '亜鉛',
  tobacco: 'たばこ', cotton: '綿花', phosphate: 'リン鉱石', diamond: 'ダイヤモンド', bauxite: 'ボーキサイト', fish: '水産資源', timber: '木材',
};
