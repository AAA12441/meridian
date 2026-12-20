// 企業ロゴの自動判別（v20.1）：社名・業種から図柄を選び、ティッカーから色・枠・塗り方を決める。
// 同じ会社は必ず同じロゴになる（保存しない。新しく上場・起業した会社も作られた時点で自動で決まる）
import { FRAMES, MOTIF_MAP, type Motif } from './motifs';

export interface LogoInput {
  /** 会社ごとに変わらない値（ティッカー・会社id） */
  key: string;
  name?: string;
  /** 標準銘柄の細かい業種（lco の SUBINDS の id） */
  sub?: string;
  /** 世界経済の産業（IndustryId） */
  ind?: string;
  /** 起業の業種（FirmIndId） */
  firm?: string;
  /** 株式市場のセクター（SectorId） */
  sector?: string;
}
export interface LogoSpec2 {
  motif: string; frame: string;
  /** 'solid'：枠を主色で塗り、図柄は白系 / 'dark'：濃い地に色の図柄 / 'light'：淡い地に濃い図柄 */
  style: 'solid' | 'dark' | 'light';
  hue: number; /** どこで判別したか（素材の画面・試験用） */ by: 'name' | 'sub' | 'firm' | 'ind' | 'sector' | 'hash';
}

/** 社名の言葉から（「〜銀行」「〜製薬」など。細かい業種が分からない会社で使う） */
const NAME_RULES: [RegExp, string][] = [
  [/銀行|Bank|Bancorp|バンク|バンコープ/i, 'columns'],
  [/保険|損保|生命|Insurance|Assurance|Life\b/i, 'umbrella'],
  [/証券|Securities|キャピタル|Capital|アセット|Asset|インベスト|Invest/i, 'growth'],
  [/フィナンシャル|ファイナンシャル|Financial|Finance/i, 'columns'],
  [/製薬|ファーマ|Pharma|薬品/i, 'pill'],
  [/バイオ|Bio|ジーン|Gene/i, 'dna'],
  [/メディカル|Medical|ヘルスケア|Health|病院|クリニック/i, 'cross'],
  [/半導体|Semi|Silicon|シリコン|チップ|Chip/i, 'chip'],
  [/メモリ|Memory/i, 'memory'],
  [/電信|通信|テレコム|Telecom|モバイル|Mobile|ネットワークス|Networks/i, 'tower'],
  [/ソフトウェア|Software|ソフト\b/i, 'code'],
  [/クラウド|Cloud/i, 'cloud'],
  [/石油|ペトロ|Petro|Oil|オイル/i, 'drop'],
  [/ガス|Gas\b/i, 'flame'],
  [/電力|パワー|Power|エナジー|Energy|エネルギー|Electric\b/i, 'bolt'],
  [/ソーラー|Solar|太陽/i, 'sun'],
  [/鉱業|鉱山|マイニング|Mining|Minerals|資源/i, 'pickaxe'],
  [/製鉄|鉄鋼|Steel/i, 'ibeam'],
  [/化学|ケミカル|Chemical/i, 'flask'],
  [/自動車|モーター|Motor|オート|Auto/i, 'car'],
  [/重工|機械|Machinery|製作所|Industries|工業/i, 'gear'],
  [/建設|Construction|ビルド/i, 'crane'],
  [/航空|エアライン|Airline|Airways|Aero|エアロ/i, 'plane'],
  [/宇宙|Space|スペース|ロケット/i, 'rocket'],
  [/海運|汽船|Marine|Shipping|ライン\b|Lines/i, 'ship'],
  [/造船/i, 'anchor'],
  [/鉄道|Rail|レール/i, 'train'],
  [/運輸|物流|ロジ|Logistics|Express|Transport/i, 'truck'],
  [/不動産|地所|Realty|Estate|エステート|Properties|プロパティ/i, 'building'],
  [/ホテル|Hotel|リゾート|Resort/i, 'bed'],
  [/商事|物産|トレーディング|Trading/i, 'globe'],
  [/フーズ|食品|Foods|Food\b/i, 'bowl'],
  [/飲料|ビール|Beverage|Brew|ドリンク/i, 'cup'],
  [/リテイリング|Retail|リテール|マート|Mart/i, 'cart'],
  [/ゲーム|Games|Gaming/i, 'gamepad'],
  [/エンターテインメント|Entertainment|映画|Pictures|Studio/i, 'play'],
  [/ホールディングス|Holdings|グループ|Group|集団|控股/i, ''], // 持株会社名は業種で判別（何もしない）
];

/** 標準銘柄の細かい業種 → 図柄 */
const SUB_RULES: Record<string, string> = {
  ai_dev: 'neural', chip_design: 'chip', foundry: 'wafer', semi_equip: 'gear', semi_mat: 'wafer', memory: 'memory', optical: 'beam', network: 'mesh',
  datacenter: 'server', cloud: 'cloud', cyber: 'shield', software: 'code', saas: 'cloud', quantum: 'qubit', robot: 'robot', physical_ai: 'robot', elec_parts: 'component',
  oil: 'drop', natgas: 'flame', coal: 'pickaxe', nuclear: 'atom', uranium: 'atom', solar: 'sun', wind: 'turbine', utility: 'bolt', grid: 'pylon', battery: 'battery', hydrogen: 'molecule',
  gold_mine: 'gem', copper_mine: 'pickaxe', lithium: 'element', rare_earth: 'element',
  auto: 'car', ev: 'battery', auto_parts: 'gear', machinery: 'gear', construction: 'crane', steel: 'ibeam', chemical: 'flask', aerospace: 'plane', defense: 'star_shield', space: 'rocket',
  shipbuild: 'anchor', railway: 'train', airline: 'plane', shipping: 'ship', logistics: 'truck', warehouse: 'box', telecom_infra: 'tower',
  conv: 'store', supermarket: 'cart', restaurant: 'bowl', food_mfg: 'bowl', beverage: 'cup', apparel: 'hanger', luxury: 'crown', ecommerce: 'bag', hotel: 'bed', travel: 'compass',
  game: 'gamepad', movie: 'play', ad: 'megaphone', streaming: 'play', education: 'book',
  megabank: 'columns', regional_bank: 'columns', net_bank: 'card', securities: 'growth', insurance: 'umbrella', asset_mgmt: 'growth', credit_card: 'card', fintech: 'coins',
  re_dev: 'building', re_mgmt: 'key', reit: 'house', leasing: 'key',
  pharma: 'pill', biotech: 'dna', med_device: 'pulse', med_service: 'cross', gene_therapy: 'dna', drugstore: 'cross', nursing: 'heart', agri: 'wheat',
};
/** 世界経済の産業 → 図柄 */
const IND_RULES: Record<string, string> = {
  ai: 'neural', chipdesign: 'chip', foundry: 'wafer', semiequip: 'gear', memory: 'memory', datacenter: 'server', cloud: 'cloud', software: 'code', network: 'mesh', optical: 'beam',
  cyber: 'shield', robotics: 'robot', auto: 'car', ev: 'battery', space: 'rocket', aero: 'plane', defense: 'star_shield', power: 'bolt', nuclear: 'atom', oilgas: 'drop', renew: 'turbine',
  mining: 'pickaxe', agri: 'wheat', foodmfg: 'bowl', beverage: 'cup', pharma: 'pill', biotech: 'dna', bank: 'columns', insurance: 'umbrella', realestate: 'building',
  construction: 'crane', logistics: 'truck', shipping: 'ship', retail: 'cart', conv: 'store', restaurant: 'bowl', hotel: 'bed', entertainment: 'play',
};
/** 起業の業種 → 図柄 */
const FIRM_RULES: Record<string, string> = {
  conv: 'store', super: 'cart', drug: 'cross', ec: 'bag', restaurant: 'bowl', hotel: 'bed', gym: 'heart', laundry: 'drop', parking: 'car', care: 'heart', school: 'book',
  sier: 'code', ai: 'neural', game: 'gamepad', saas: 'cloud', security: 'shield', telecom: 'tower', datacenter: 'server', robot: 'robot',
  semi: 'chip', parts: 'component', auto: 'car', food: 'bowl', logistics: 'truck', construction: 'crane', devel: 'building', solar: 'sun', power: 'bolt',
  shipping: 'ship', airline: 'plane', space: 'rocket', pharma: 'pill', bank: 'columns', securities: 'growth', insurance: 'umbrella', invest: 'growth', am: 'growth', holding: 'rings',
  rail: 'train', hospital: 'pulse', phone: 'mesh', oil: 'flame', sports: 'crown', film: 'play',
};
/** 株式市場のセクター → 図柄（最後の手がかり） */
const SECTOR_RULES: Record<string, string> = {
  infra: 'pylon', food: 'bowl', pharma: 'pill', finance: 'columns', realestate: 'building', energy: 'drop', cyber: 'shield', semi: 'chip', ai: 'neural', robotics: 'robot',
  biotech: 'dna', space: 'rocket', startup: 'spark', auto: 'car', industrial: 'gear', consumer: 'cart', materials: 'flask', logistics: 'truck', telecom: 'tower',
};

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** 図柄だけを決める（どこで判別したかも返す） */
export function pickMotif(x: LogoInput): { m: Motif; by: LogoSpec2['by'] } {
  // 細かい業種（標準銘柄・起業）が一番確か → 社名の言葉 → 産業 → セクター → どれもなければティッカーから
  if (x.sub && SUB_RULES[x.sub]) return { m: MOTIF_MAP[SUB_RULES[x.sub]], by: 'sub' };
  if (x.firm && FIRM_RULES[x.firm]) return { m: MOTIF_MAP[FIRM_RULES[x.firm]], by: 'firm' };
  if (x.name) for (const [re, id] of NAME_RULES) if (re.test(x.name)) { if (id) return { m: MOTIF_MAP[id], by: 'name' }; break; }
  if (x.ind && IND_RULES[x.ind]) return { m: MOTIF_MAP[IND_RULES[x.ind]], by: 'ind' };
  if (x.sector && SECTOR_RULES[x.sector]) return { m: MOTIF_MAP[SECTOR_RULES[x.sector]], by: 'sector' };
  const g = ['spark', 'arrow', 'rings', 'globe'];
  return { m: MOTIF_MAP[g[hash(x.key) % g.length]], by: 'hash' };
}

const cache = new Map<string, LogoSpec2>();
/** 会社のロゴを決める（同じ入力なら必ず同じ結果） */
export function logoFor(x: LogoInput): LogoSpec2 {
  const ck = `${x.key}|${x.name ?? ''}|${x.sub ?? ''}|${x.firm ?? ''}|${x.ind ?? ''}|${x.sector ?? ''}`;
  const hit = cache.get(ck);
  if (hit) return hit;
  const { m, by } = pickMotif(x);
  const h = hash(x.key + '#logo');
  const out: LogoSpec2 = {
    motif: m.id,
    frame: FRAMES[h % FRAMES.length].id,
    style: (['solid', 'dark', 'light'] as const)[(h >>> 5) % 3],
    hue: (m.hue + ((h >>> 9) % 41) - 20 + 360) % 360,
    by,
  };
  cache.set(ck, out);
  return out;
}

/** 塗りの色（style ごとに、地・主色・差し色・抜き色） */
export function logoColors(sp: LogoSpec2): { bg: string; edge: string; a: string; b: string; k: string } {
  const h = sp.hue, h2 = (h + 35) % 360;
  if (sp.style === 'solid') return { bg: `hsl(${h} 62% 42%)`, edge: `hsl(${h} 62% 34%)`, a: '#ffffff', b: `hsl(${h2} 90% 78%)`, k: `hsl(${h} 62% 42%)` };
  if (sp.style === 'light') return { bg: `hsl(${h} 70% 93%)`, edge: `hsl(${h} 45% 78%)`, a: `hsl(${h} 65% 34%)`, b: `hsl(${h2} 75% 48%)`, k: `hsl(${h} 70% 93%)` };
  return { bg: `hsl(${h} 30% 14%)`, edge: `hsl(${h} 40% 30%)`, a: `hsl(${h} 72% 62%)`, b: `hsl(${h2} 85% 70%)`, k: `hsl(${h} 30% 14%)` };
}
