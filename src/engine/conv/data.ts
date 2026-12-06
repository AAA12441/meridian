// コンビニ経営のマスターデータ（すべて架空のブランド・名称）

export type Zone = 'ambient' | 'chill' | 'frozen' | 'hot';
export type SegmentId = 'office' | 'student' | 'family' | 'senior' | 'tourist' | 'night' | 'wealthy' | 'regular';
export type CategoryId =
  | 'onigiri' | 'bento' | 'bread' | 'sandwich' | 'noodle' | 'snack' | 'ice' | 'coffee' | 'drink' | 'hotsnack'
  | 'sweets' | 'frozen' | 'daily' | 'hygiene' | 'magazine' | 'umbrella' | 'seasonal' | 'premium';
export type AreaId = 'residential' | 'office' | 'student' | 'station' | 'tourist' | 'industrial' | 'suburb' | 'upscale' | 'nightlife' | 'downtown' | 'regional' | 'highway';
export type StoreTypeId = 'small' | 'standard' | 'large' | 'urban' | 'luxury' | 'unmanned' | 'ai';
export type EquipId =
  | 'shelf' | 'fridge' | 'freezer' | 'register' | 'selfreg' | 'coffee' | 'hotsnack' | 'ac' | 'warehouse' | 'camera'
  | 'signage' | 'parking' | 'locker' | 'solar' | 'aiForecast' | 'autoOrder' | 'cleanbot' | 'restockbot'
  | 'atm' | 'copier' | 'eatin' | 'delivery';
export type RoleId = 'part' | 'full' | 'veteran' | 'sub' | 'manager' | 'area';
export type Weather = 'sunny' | 'cloudy' | 'rain' | 'heat' | 'cold' | 'typhoon' | 'snow';

/** 1日8枠（3時間単位）。ゲーム内の1ティック＝3時間 */
export const SLOT_LABELS = ['0時', '3時', '6時', '9時', '12時', '15時', '18時', '21時'];
export const WEEKDAYS = ['月', '火', '水', '木', '金', '土', '日'];
export const SEASONS = ['春', '夏', '秋', '冬'];

export interface CategoryDef {
  id: CategoryId; name: string; zone: Zone; life: number; // 賞味期限（日）
  units: number;       // 1人あたり平均購入点数への寄与
  slot: number[];      // 時間帯別の購入傾向（8枠）
  season: number[];    // 春夏秋冬
  weather: Partial<Record<Weather, number>>;
  seg: Partial<Record<SegmentId, number>>;
  elasticity: number;  // 価格弾力性
  needs?: EquipId;     // 販売に必要な設備
  premium?: boolean;
}

const S = (a: number[]) => a;
export const CATEGORIES: CategoryDef[] = [
  { id: 'onigiri', name: 'おにぎり', zone: 'chill', life: 1, units: 0.34, slot: S([0.6, 0.5, 1.8, 1.2, 1.3, 0.8, 0.8, 0.7]), season: [1, 0.95, 1.05, 1], weather: { rain: 1.05 }, seg: { office: 1.3, student: 1.4, night: 1.4, tourist: 1.1, senior: 0.8 }, elasticity: 1.6 },
  { id: 'bento', name: '弁当', zone: 'chill', life: 1, units: 0.2, slot: S([0.6, 0.4, 0.5, 0.9, 2.0, 0.7, 1.6, 0.9]), season: [1, 0.9, 1.05, 1.1], weather: { rain: 1.1, typhoon: 1.2 }, seg: { office: 1.4, night: 1.6, family: 1.0, student: 1.0, senior: 1.1, wealthy: 0.7 }, elasticity: 1.4 },
  { id: 'bread', name: 'パン', zone: 'ambient', life: 3, units: 0.2, slot: S([0.6, 0.6, 1.7, 1.2, 1.0, 1.0, 0.8, 0.7]), season: [1, 1, 1, 1], weather: {}, seg: { student: 1.4, office: 1.1, family: 1.1 }, elasticity: 1.5 },
  { id: 'sandwich', name: 'サンドイッチ', zone: 'chill', life: 2, units: 0.12, slot: S([0.5, 0.4, 1.6, 1.3, 1.4, 0.8, 0.7, 0.5]), season: [1, 1.05, 1, 0.95], weather: {}, seg: { office: 1.5, wealthy: 1.2, tourist: 1.2, senior: 0.6 }, elasticity: 1.4 },
  { id: 'noodle', name: 'カップ麺', zone: 'ambient', life: 120, units: 0.12, slot: S([1.6, 1.3, 0.6, 0.8, 1.1, 0.7, 1.0, 1.3]), season: [1, 0.7, 1.05, 1.35], weather: { cold: 1.3, snow: 1.5, typhoon: 1.8 }, seg: { student: 1.6, night: 1.6, office: 0.9, wealthy: 0.5 }, elasticity: 1.3 },
  { id: 'snack', name: 'お菓子', zone: 'ambient', life: 90, units: 0.26, slot: S([1.0, 0.8, 0.6, 0.8, 0.9, 1.4, 1.2, 1.2]), season: [1, 1, 1, 1.05], weather: {}, seg: { student: 1.6, family: 1.4, office: 0.9, senior: 0.7 }, elasticity: 1.7 },
  { id: 'ice', name: 'アイス', zone: 'frozen', life: 180, units: 0.1, slot: S([0.8, 0.5, 0.4, 0.8, 1.2, 1.6, 1.2, 1.1]), season: [0.9, 2.2, 0.9, 0.45], weather: { heat: 1.8, cold: 0.5, rain: 0.7 }, seg: { student: 1.5, family: 1.5, tourist: 1.4 }, elasticity: 1.6, needs: 'freezer' },
  { id: 'coffee', name: 'コーヒー', zone: 'hot', life: 1, units: 0.22, slot: S([0.5, 0.6, 2.4, 1.4, 1.0, 1.1, 0.6, 0.4]), season: [1, 0.85, 1.05, 1.2], weather: { cold: 1.2 }, seg: { office: 1.8, night: 1.3, senior: 1.1, student: 0.8, wealthy: 1.2 }, elasticity: 1.2, needs: 'coffee' },
  { id: 'drink', name: '清涼飲料水', zone: 'chill', life: 180, units: 0.42, slot: S([0.9, 0.6, 1.0, 1.1, 1.3, 1.3, 1.0, 0.9]), season: [0.95, 1.5, 1, 0.75], weather: { heat: 1.7, cold: 0.8 }, seg: { student: 1.3, night: 1.3, tourist: 1.3, office: 1.1 }, elasticity: 1.5 },
  { id: 'hotsnack', name: 'ホットスナック', zone: 'hot', life: 1, units: 0.14, slot: S([0.7, 0.4, 0.5, 0.7, 1.3, 1.5, 1.6, 1.1]), season: [1, 0.8, 1.05, 1.25], weather: { cold: 1.25 }, seg: { student: 1.7, night: 1.3, office: 1.1, senior: 0.6 }, elasticity: 1.4, needs: 'hotsnack' },
  { id: 'sweets', name: 'スイーツ', zone: 'chill', life: 2, units: 0.1, slot: S([0.8, 0.5, 0.4, 0.7, 1.0, 1.5, 1.5, 1.3]), season: [1, 0.95, 1.05, 1.05], weather: {}, seg: { family: 1.4, wealthy: 1.5, student: 1.2, office: 1.1 }, elasticity: 1.5 },
  { id: 'frozen', name: '冷凍食品', zone: 'frozen', life: 120, units: 0.06, slot: S([0.8, 0.6, 0.6, 0.9, 1.0, 1.2, 1.5, 1.0]), season: [1, 1, 1, 1.1], weather: { typhoon: 1.6, snow: 1.4 }, seg: { family: 1.8, senior: 1.2, night: 1.1 }, elasticity: 1.3, needs: 'freezer' },
  { id: 'daily', name: '日用品', zone: 'ambient', life: 999, units: 0.05, slot: S([1, 0.8, 0.8, 1.0, 1.0, 1.0, 1.1, 1.2]), season: [1, 1, 1, 1], weather: { typhoon: 1.4 }, seg: { family: 1.5, senior: 1.4, regular: 1.1 }, elasticity: 0.9 },
  { id: 'hygiene', name: '衛生用品', zone: 'ambient', life: 999, units: 0.04, slot: S([1.1, 0.9, 0.9, 1, 1, 1, 1, 1.2]), season: [1, 1, 1, 1.1], weather: {}, seg: { family: 1.4, senior: 1.4, tourist: 1.3 }, elasticity: 0.9 },
  { id: 'magazine', name: '雑誌', zone: 'ambient', life: 7, units: 0.03, slot: S([0.8, 0.6, 1.1, 1.1, 1.1, 1.0, 1.0, 1.0]), season: [1, 1, 1, 1], weather: { rain: 1.2 }, seg: { office: 1.3, senior: 1.4, student: 1.0 }, elasticity: 1.0 },
  { id: 'umbrella', name: '傘', zone: 'ambient', life: 999, units: 0.004, slot: S([1, 1, 1, 1, 1, 1, 1, 1]), season: [1, 1.2, 1.1, 0.8], weather: { rain: 14, typhoon: 18, snow: 6, heat: 0.6 }, seg: { tourist: 1.5, office: 1.2 }, elasticity: 0.6 },
  { id: 'seasonal', name: '季節限定', zone: 'chill', life: 3, units: 0.05, slot: S([0.8, 0.6, 0.8, 1, 1.1, 1.2, 1.2, 1]), season: [1.2, 1.2, 1.2, 1.4], weather: {}, seg: { tourist: 1.8, family: 1.3, wealthy: 1.2 }, elasticity: 1.3 },
  { id: 'premium', name: '高級食品', zone: 'chill', life: 3, units: 0.04, slot: S([0.6, 0.4, 0.6, 1.0, 1.1, 1.2, 1.5, 1.2]), season: [1, 0.95, 1.1, 1.3], weather: {}, seg: { wealthy: 4.5, tourist: 1.4, office: 0.8, student: 0.15, night: 0.2 }, elasticity: 1.1, premium: true },
];
export const CAT_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.id, c])) as Record<CategoryId, CategoryDef>;

export interface ProductDef {
  id: string; name: string; cat: CategoryId; cost: number; price: number; pop: number; facing: number; hue: number;
  season?: number; // 季節限定：0春 1夏 2秋 3冬
}

type P = [string, string, CategoryId, number, number, number, number];
// [id, 商品名, カテゴリ, 仕入れ値, 標準売価, 人気度(0.5-2), 最大陳列]
const PRODUCTS_RAW: P[] = [
  ['oni-sake', 'ふっくら鮭おにぎり', 'onigiri', 92, 160, 1.6, 24], ['oni-tuna', 'ツナマヨおにぎり', 'onigiri', 82, 140, 1.8, 24],
  ['oni-ume', '紀州風梅おにぎり', 'onigiri', 76, 130, 0.9, 18], ['oni-mentai', '明太子おにぎり', 'onigiri', 98, 170, 1.2, 18],
  ['ben-karaage', '唐揚げ弁当', 'bento', 330, 520, 1.7, 14], ['ben-makunouchi', '幕の内弁当', 'bento', 380, 580, 1.0, 10],
  ['ben-hamburg', 'デミグラスハンバーグ弁当', 'bento', 360, 560, 1.3, 12], ['ben-noriben', 'のり弁当', 'bento', 250, 420, 1.2, 12],
  ['bre-melon', 'メロンパン', 'bread', 82, 150, 1.4, 16], ['bre-curry', 'カレーパン', 'bread', 90, 160, 1.2, 14],
  ['bre-shoku', 'もっちり食パン', 'bread', 120, 210, 0.9, 10], ['bre-cream', 'クリームパン', 'bread', 78, 140, 1.0, 14],
  ['san-mix', 'ミックスサンド', 'sandwich', 210, 330, 1.3, 12], ['san-egg', 'たまごサンド', 'sandwich', 190, 300, 1.5, 12],
  ['san-katsu', 'ヒレカツサンド', 'sandwich', 260, 400, 1.0, 10],
  ['noo-shoyu', '醤油カップ麺', 'noodle', 120, 210, 1.3, 20], ['noo-miso', '濃厚味噌カップ麺', 'noodle', 140, 240, 1.0, 16],
  ['noo-udon', 'きつねうどん', 'noodle', 125, 220, 1.0, 16], ['noo-yakisoba', 'ソース焼そば', 'noodle', 130, 230, 1.1, 16],
  ['sna-chips', 'うすしおポテト', 'snack', 95, 160, 1.6, 24], ['sna-choco', 'ミルクチョコバー', 'snack', 80, 140, 1.4, 24],
  ['sna-gummy', 'フルーツグミ', 'snack', 75, 130, 1.2, 20], ['sna-senbei', '醤油せんべい', 'snack', 90, 160, 0.8, 16],
  ['ice-vanilla', 'バニラカップ', 'ice', 110, 190, 1.3, 16], ['ice-bar', 'ソーダアイスバー', 'ice', 50, 100, 1.6, 20],
  ['ice-premium', '濃厚ミルクアイス', 'ice', 180, 300, 0.9, 10],
  ['cof-hot', 'ブレンドコーヒー（S）', 'coffee', 32, 120, 1.8, 60], ['cof-latte', 'カフェラテ（M）', 'coffee', 55, 200, 1.2, 60],
  ['cof-ice', 'アイスコーヒー（M）', 'coffee', 45, 180, 1.1, 60],
  ['dri-water', '天然水 500ml', 'drink', 42, 110, 1.6, 30], ['dri-tea', '緑茶 600ml', 'drink', 58, 150, 1.8, 30],
  ['dri-cola', 'スパークリングコーラ', 'drink', 70, 170, 1.3, 24], ['dri-energy', 'エナジードリンク', 'drink', 120, 230, 1.0, 18],
  ['dri-juice', 'オレンジ100%', 'drink', 75, 160, 0.9, 18], ['dri-sports', 'スポーツドリンク', 'drink', 70, 160, 1.2, 24],
  ['hot-karaage', 'からあげ棒', 'hotsnack', 70, 200, 1.8, 30], ['hot-chicken', 'フライドチキン', 'hotsnack', 90, 230, 1.5, 24],
  ['hot-nikuman', '肉まん', 'hotsnack', 65, 160, 1.2, 24], ['hot-croquette', 'コロッケ', 'hotsnack', 45, 120, 0.9, 20],
  ['swe-pudding', 'とろけるプリン', 'sweets', 150, 260, 1.4, 12], ['swe-roll', 'もちもちロールケーキ', 'sweets', 170, 290, 1.2, 10],
  ['swe-daifuku', '生クリーム大福', 'sweets', 130, 220, 1.0, 10],
  ['fro-gyoza', '冷凍ぎょうざ', 'frozen', 210, 360, 1.2, 10], ['fro-pasta', '冷凍ナポリタン', 'frozen', 220, 380, 1.0, 10],
  ['fro-chahan', '冷凍チャーハン', 'frozen', 230, 400, 1.1, 10],
  ['dai-tissue', 'ポケットティッシュ', 'daily', 60, 120, 1.0, 20], ['dai-battery', '乾電池4本', 'daily', 280, 480, 0.8, 10],
  ['dai-charger', 'スマホ充電ケーブル', 'daily', 600, 1180, 0.7, 6], ['dai-socks', '紳士靴下', 'daily', 280, 520, 0.6, 8],
  ['hyg-mask', 'マスク7枚', 'hygiene', 180, 330, 1.2, 12], ['hyg-tooth', '歯ブラシセット', 'hygiene', 160, 300, 0.9, 10],
  ['hyg-wet', 'ウェットティッシュ', 'hygiene', 110, 220, 1.0, 12],
  ['mag-weekly', '週刊ニュース誌', 'magazine', 380, 500, 1.0, 8], ['mag-manga', '漫画週刊誌', 'magazine', 240, 320, 1.3, 10],
  ['umb-vinyl', 'ビニール傘', 'umbrella', 280, 600, 1.0, 20], ['umb-folding', '折りたたみ傘', 'umbrella', 800, 1500, 0.6, 6],
  ['sea-sakura', '桜もち（春限定）', 'seasonal', 120, 220, 1.6, 12], ['sea-kakigori', 'かき氷パフェ（夏限定）', 'seasonal', 180, 320, 1.6, 12],
  ['sea-kuri', '栗のモンブラン（秋限定）', 'seasonal', 200, 360, 1.6, 12], ['sea-oden', 'おでん盛り合わせ（冬限定）', 'seasonal', 160, 330, 1.8, 16],
  ['pre-wagyu', '黒毛和牛ローストビーフ', 'premium', 900, 1580, 1.2, 6], ['pre-uni', '北の雲丹ちらし', 'premium', 1100, 1880, 1.0, 6],
  ['pre-cheese', '熟成チーズ盛り合わせ', 'premium', 650, 1180, 1.0, 8], ['pre-fruit', '高級フルーツサンド', 'premium', 520, 980, 1.3, 8],
];

export const PRODUCTS: ProductDef[] = PRODUCTS_RAW.map(([id, name, cat, cost, price, pop, facing], i) => {
  const p: ProductDef = { id, name, cat, cost, price, pop, facing, hue: (i * 47) % 360 };
  if (cat === 'seasonal') p.season = ['sea-sakura', 'sea-kakigori', 'sea-kuri', 'sea-oden'].indexOf(id);
  return p;
});
export const PRODUCT_MAP = Object.fromEntries(PRODUCTS.map((p) => [p.id, p])) as Record<string, ProductDef>;
export const PRODUCT_INDEX = Object.fromEntries(PRODUCTS.map((p, i) => [p.id, i])) as Record<string, number>;

export interface SegmentDef { id: SegmentId; name: string; units: number; color: string; priceSens: number }
export const SEGMENTS: SegmentDef[] = [
  { id: 'office', name: '会社員', units: 2.1, color: '#5b8def', priceSens: 0.9 },
  { id: 'student', name: '学生', units: 2.2, color: '#f2c14e', priceSens: 1.4 },
  { id: 'family', name: '家族', units: 3.2, color: '#ef8f6b', priceSens: 1.1 },
  { id: 'senior', name: '高齢者', units: 1.7, color: '#b7a6d9', priceSens: 1.2 },
  { id: 'tourist', name: '観光客', units: 2.6, color: '#3ccf9e', priceSens: 0.8 },
  { id: 'night', name: '夜勤労働者', units: 2.3, color: '#8d99ae', priceSens: 1.0 },
  { id: 'wealthy', name: '富裕層', units: 2.4, color: '#d1a954', priceSens: 0.5 },
  { id: 'regular', name: '常連客', units: 2.0, color: '#e86a92', priceSens: 1.0 },
];

export interface AreaDef {
  id: AreaId; name: string; traffic: number; rent: number; land: number; competition: number; feature: string;
  mix: Partial<Record<SegmentId, number>>;
  slot: number[];        // 来店の時間帯分布（合計1）
  weekday: number[];     // 月〜日
  seasonVar: number;     // 季節変動の大きさ
  parking: number;       // 駐車場の重要度
  theft: number;
  tourism?: boolean;
  /** 人件費の地域差（時給水準。ゲーム独自の設定値） */
  wage: number;
}
export const AREAS: AreaDef[] = [
  { id: 'residential', name: '住宅街', traffic: 1.0, rent: 0.8, land: 1.0, competition: 0.12, feature: '安定した日常需要', mix: { family: 0.32, senior: 0.22, office: 0.18, student: 0.1, regular: 0.18 }, slot: [0.04, 0.02, 0.12, 0.12, 0.16, 0.16, 0.23, 0.15], weekday: [1, 1, 1, 1, 1, 1.08, 1.08], seasonVar: 0.05, parking: 0.3, theft: 0.006, wage: 1.0 },
  { id: 'office', name: 'オフィス街', traffic: 1.55, rent: 1.5, land: 1.4, competition: 0.2, feature: '朝・昼の需要が多い', mix: { office: 0.68, wealthy: 0.06, regular: 0.14, student: 0.04, senior: 0.04, night: 0.04 }, slot: [0.01, 0.01, 0.22, 0.17, 0.3, 0.12, 0.13, 0.04], weekday: [1.15, 1.15, 1.15, 1.15, 1.15, 0.5, 0.45], seasonVar: 0.03, parking: 0.05, theft: 0.004, wage: 1.1 },
  { id: 'student', name: '大学周辺', traffic: 1.1, rent: 1.0, land: 1.0, competition: 0.16, feature: '低価格商品の需要', mix: { student: 0.62, regular: 0.12, office: 0.1, family: 0.08, night: 0.08 }, slot: [0.05, 0.02, 0.1, 0.12, 0.2, 0.2, 0.18, 0.13], weekday: [1.1, 1.1, 1.1, 1.1, 1.1, 0.75, 0.7], seasonVar: 0.12, parking: 0.1, theft: 0.009, wage: 0.98 },
  { id: 'station', name: '駅前', traffic: 1.8, rent: 2.3, land: 1.8, competition: 0.24, feature: '回転率が高い', mix: { office: 0.36, student: 0.18, tourist: 0.1, family: 0.1, senior: 0.08, night: 0.1, regular: 0.08 }, slot: [0.04, 0.02, 0.2, 0.12, 0.16, 0.14, 0.2, 0.12], weekday: [1.05, 1.05, 1.05, 1.05, 1.08, 0.9, 0.85], seasonVar: 0.04, parking: 0.02, theft: 0.008, wage: 1.12 },
  { id: 'tourist', name: '観光地', traffic: 1.4, rent: 1.6, land: 1.5, competition: 0.14, feature: '季節変動が大きい', mix: { tourist: 0.62, family: 0.14, wealthy: 0.08, senior: 0.08, regular: 0.08 }, slot: [0.02, 0.01, 0.08, 0.2, 0.22, 0.22, 0.17, 0.08], weekday: [0.85, 0.8, 0.8, 0.85, 1.0, 1.4, 1.35], seasonVar: 0.35, parking: 0.5, theft: 0.008, tourism: true, wage: 1.0 },
  { id: 'industrial', name: '工業地帯', traffic: 1.1, rent: 0.7, land: 0.8, competition: 0.08, feature: '弁当・飲料の需要', mix: { night: 0.42, office: 0.38, regular: 0.14, senior: 0.06 }, slot: [0.06, 0.06, 0.2, 0.1, 0.24, 0.1, 0.14, 0.1], weekday: [1.12, 1.12, 1.12, 1.12, 1.12, 0.65, 0.55], seasonVar: 0.04, parking: 0.7, theft: 0.004, wage: 0.97 },
  { id: 'suburb', name: '郊外', traffic: 0.75, rent: 0.5, land: 0.6, competition: 0.06, feature: '駐車場が重要', mix: { family: 0.42, senior: 0.2, office: 0.16, regular: 0.16, student: 0.06 }, slot: [0.03, 0.02, 0.1, 0.14, 0.18, 0.18, 0.22, 0.13], weekday: [0.95, 0.95, 0.95, 0.95, 1, 1.18, 1.15], seasonVar: 0.08, parking: 1.0, theft: 0.005, wage: 0.93 },
  { id: 'upscale', name: '高級住宅街', traffic: 1.05, rent: 1.5, land: 1.6, competition: 0.1, feature: '高級商品の需要', mix: { wealthy: 0.46, family: 0.22, senior: 0.16, regular: 0.12, office: 0.04 }, slot: [0.02, 0.01, 0.1, 0.16, 0.18, 0.18, 0.23, 0.12], weekday: [1, 1, 1, 1, 1, 1.1, 1.1], seasonVar: 0.05, parking: 0.5, theft: 0.003, wage: 1.08 },
  { id: 'nightlife', name: '繁華街', traffic: 1.4, rent: 1.7, land: 1.5, competition: 0.2, feature: '夜間需要が多い', mix: { night: 0.26, office: 0.26, student: 0.16, tourist: 0.14, regular: 0.1, wealthy: 0.08 }, slot: [0.14, 0.1, 0.04, 0.06, 0.12, 0.12, 0.18, 0.24], weekday: [0.9, 0.9, 0.95, 1.0, 1.25, 1.3, 0.9], seasonVar: 0.06, parking: 0.05, theft: 0.012, wage: 1.12 },
  { id: 'downtown', name: '都心部', traffic: 1.95, rent: 3.1, land: 2.2, competition: 0.27, feature: '客数は最多。賃料と人件費も最高水準', mix: { office: 0.4, wealthy: 0.1, tourist: 0.12, student: 0.1, night: 0.12, regular: 0.1, family: 0.06 }, slot: [0.05, 0.03, 0.17, 0.13, 0.2, 0.13, 0.17, 0.12], weekday: [1.08, 1.08, 1.08, 1.08, 1.12, 0.92, 0.82], seasonVar: 0.03, parking: 0.0, theft: 0.009, wage: 1.25 },
  { id: 'regional', name: '地方都市', traffic: 0.88, rent: 0.6, land: 0.7, competition: 0.1, feature: '賃料と人件費が安い。景気の影響を受けやすい', mix: { family: 0.3, senior: 0.24, office: 0.2, regular: 0.16, student: 0.1 }, slot: [0.03, 0.02, 0.13, 0.13, 0.18, 0.16, 0.22, 0.13], weekday: [1, 1, 1, 1, 1.02, 1.08, 1.05], seasonVar: 0.06, parking: 0.8, theft: 0.004, wage: 0.88 },
  { id: 'highway', name: '高速道路周辺', traffic: 1.12, rent: 0.75, land: 0.8, competition: 0.05, feature: '深夜・早朝と連休に強い。駐車場が必須', mix: { night: 0.34, family: 0.22, tourist: 0.18, office: 0.16, regular: 0.1 }, slot: [0.1, 0.09, 0.14, 0.12, 0.16, 0.13, 0.14, 0.12], weekday: [0.92, 0.9, 0.9, 0.92, 1.05, 1.3, 1.25], seasonVar: 0.18, parking: 1.2, theft: 0.004, wage: 0.95, tourism: true },
];
export const AREA_MAP = Object.fromEntries(AREAS.map((a) => [a.id, a])) as Record<AreaId, AreaDef>;

export interface StoreTypeDef {
  id: StoreTypeId; name: string; cost: number; traffic: number; rentBase: number; utilBase: number; ticket: number;
  floor: number; // 売場面積（坪）
  needStaff: number; // 1枠あたりの基本必要人員
  base: Partial<Record<EquipId, number>>;
  max: number;       // 設備の上限レベル
  premium: boolean;  // 高級食品の取り扱い
  unmanned?: boolean;
  /** 人通りの多い立地が前提の店舗：立地の客足がこの値より少ないと来店客数が伸びない */
  dense?: number;
  /** 無人店舗のシステム利用料（売上比） */
  sysFee?: number;
  unlock: number;    // 必要な本部レベル
  desc: string;
  w: number; h: number; // ドット絵の店舗サイズ（タイル）
}
export const STORE_TYPES: StoreTypeDef[] = [
  { id: 'small', name: '小型コンビニ', cost: 8_000_000, traffic: 760, rentBase: 9_000, utilBase: 5_000, ticket: 1, floor: 18, needStaff: 1, base: { shelf: 2, fridge: 2, register: 2, coffee: 1 }, max: 2, premium: false, unlock: 1, desc: '初期向け・低コスト。品数は少なめ', w: 14, h: 9 },
  { id: 'standard', name: '標準コンビニ', cost: 20_000_000, traffic: 1050, rentBase: 20_000, utilBase: 9_000, ticket: 1, floor: 35, needStaff: 1.5, base: { shelf: 2, fridge: 2, freezer: 1, register: 2, coffee: 1, hotsnack: 1 }, max: 3, premium: false, unlock: 1, desc: 'バランス型。コーヒーとホットスナック付き', w: 18, h: 11 },
  { id: 'large', name: '大型コンビニ', cost: 35_000_000, traffic: 1300, rentBase: 30_000, utilBase: 13_000, ticket: 1.05, floor: 60, needStaff: 2.5, base: { shelf: 3, fridge: 3, freezer: 2, register: 3, coffee: 1, hotsnack: 1, warehouse: 1, parking: 1 }, max: 4, premium: true, unlock: 2, desc: '商品数・集客力が多い。駐車場付き', w: 22, h: 13 },
  { id: 'urban', name: '都市型コンビニ', cost: 50_000_000, traffic: 1800, dense: 1.4, rentBase: 38_000, utilBase: 16_000, ticket: 1.05, floor: 45, needStaff: 3.5, base: { shelf: 3, fridge: 3, freezer: 1, register: 4, selfreg: 1, coffee: 2, hotsnack: 2 }, max: 4, premium: true, unlock: 2, desc: '高集客・高固定費。レジ処理能力が鍵', w: 20, h: 12 },
  { id: 'luxury', name: '高級コンビニ', cost: 70_000_000, traffic: 900, rentBase: 75_000, utilBase: 20_000, ticket: 2.0, floor: 50, needStaff: 3, base: { shelf: 3, fridge: 4, freezer: 2, register: 3, coffee: 2, hotsnack: 1, ac: 2, signage: 1 }, max: 4, premium: true, unlock: 3, desc: '高価格帯の商品。客単価が高い', w: 20, h: 12 },
  { id: 'unmanned', name: '無人コンビニ', cost: 90_000_000, traffic: 1500, dense: 1.3, sysFee: 0.04, rentBase: 70_000, utilBase: 30_000, ticket: 1.1, floor: 50, needStaff: 0, base: { shelf: 3, fridge: 3, freezer: 2, selfreg: 8, camera: 2, restockbot: 2, cleanbot: 1, autoOrder: 1 }, max: 4, premium: true, unmanned: true, unlock: 4, desc: '人件費を削減。セルフレジと補充ロボで運営', w: 20, h: 12 },
  { id: 'ai', name: '次世代AIコンビニ', cost: 160_000_000, traffic: 2000, dense: 1.4, sysFee: 0.04, rentBase: 110_000, utilBase: 45_000, ticket: 1.25, floor: 80, needStaff: 0, base: { shelf: 5, fridge: 4, freezer: 3, selfreg: 12, coffee: 3, hotsnack: 2, camera: 3, restockbot: 3, cleanbot: 2, aiForecast: 1, autoOrder: 1, signage: 2, solar: 1 }, max: 5, premium: true, unmanned: true, unlock: 5, desc: '需要予測と自動補充による高度な自動経営', w: 24, h: 14 },
];
export const TYPE_MAP = Object.fromEntries(STORE_TYPES.map((t) => [t.id, t])) as Record<StoreTypeId, StoreTypeDef>;

export interface EquipDef { id: EquipId; name: string; cost: number; desc: string; unlock: number; auto?: boolean }
export const EQUIPMENT: EquipDef[] = [
  { id: 'shelf', name: '商品棚', cost: 120_000, desc: '常温商品の取扱数 +8品目', unlock: 1 },
  { id: 'fridge', name: '冷蔵庫', cost: 200_000, desc: '冷蔵商品の取扱数 +7品目', unlock: 1 },
  { id: 'freezer', name: '冷凍庫', cost: 180_000, desc: '冷凍商品の取扱数 +4品目（アイス・冷凍食品に必要）', unlock: 1 },
  { id: 'register', name: 'レジ', cost: 160_000, desc: '有人レジ +1台（会計処理能力が上がる）', unlock: 1 },
  { id: 'selfreg', name: 'セルフレジ', cost: 420_000, desc: '無人で会計できるレジ +1台', unlock: 2 },
  { id: 'coffee', name: 'コーヒーマシン', cost: 250_000, desc: 'コーヒーを販売可能に。段階ごとに需要 +15%', unlock: 1 },
  { id: 'hotsnack', name: 'ホットスナック什器', cost: 220_000, desc: 'ホットスナックを販売可能に。段階ごとに需要 +15%', unlock: 1 },
  { id: 'ac', name: '空調設備', cost: 180_000, desc: '満足度が上がり、夏冬の客足が安定', unlock: 1 },
  { id: 'warehouse', name: '倉庫', cost: 260_000, desc: '在庫の上限 +30%', unlock: 1 },
  { id: 'camera', name: '防犯カメラ', cost: 120_000, desc: '万引き損失 −35%（段階ごと）', unlock: 1 },
  { id: 'signage', name: '電子看板', cost: 380_000, desc: '来店客数 +5%（段階ごと）', unlock: 2 },
  { id: 'parking', name: '駐車場', cost: 900_000, desc: '来店客数を立地の車社会度に応じて増やす', unlock: 1 },
  { id: 'locker', name: '宅配ロッカー', cost: 500_000, desc: '来店 +3%、手数料収入 1,500円/日', unlock: 2 },
  { id: 'solar', name: '太陽光発電', cost: 1_400_000, desc: '光熱費 −15%（段階ごと）', unlock: 2 },
  { id: 'aiForecast', name: 'AI需要予測システム', cost: 3_000_000, desc: '自動発注が需要予測に基づき、廃棄を大幅に減らす', unlock: 4, auto: true },
  { id: 'autoOrder', name: '自動発注システム', cost: 700_000, desc: '最低在庫を下回った商品を自動で発注', unlock: 2, auto: true },
  { id: 'cleanbot', name: '自動清掃ロボット', cost: 1_100_000, desc: '清潔度を保ち、満足度が上がる', unlock: 3, auto: true },
  { id: 'atm', name: 'ATM', cost: 650_000, desc: '来店 +4%、利用手数料収入（来店客の約3%が利用）', unlock: 1 },
  { id: 'copier', name: 'マルチコピー機', cost: 280_000, desc: '来店 +2%、コピー・チケット発券の手数料収入', unlock: 1 },
  { id: 'eatin', name: 'イートインコーナー', cost: 900_000, desc: '満足度が上がり、弁当・ホット商品の需要 +8%（段階ごと）', unlock: 1 },
  { id: 'delivery', name: '宅配デリバリー', cost: 1_200_000, desc: '店舗の売上の約6%分を宅配で追加販売（配達費は売上の18%）', unlock: 2 },
  { id: 'restockbot', name: '商品補充ロボット', cost: 2_400_000, desc: '品出しを自動化（店員0.8人分／段階）', unlock: 3, auto: true },
];
/** 販促キャンペーン（季節企画を含む） */
export interface CampaignDef { id: string; name: string; desc: string; days: number; lift: number; season?: number[]; cooldown: number; rep: number; cats?: string[] }
export const CAMPAIGNS: CampaignDef[] = [
  { id: 'point', name: 'ポイント2倍デー', desc: '会員ポイントを2倍に。手堅く客足を伸ばします', days: 3, lift: 0.1, cooldown: 10, rep: 1 },
  { id: 'lottery', name: 'くじ引きキャンペーン', desc: '700円ごとに1回くじが引けます。話題になり評判も上がります', days: 7, lift: 0.14, cooldown: 25, rep: 4 },
  { id: 'collab', name: 'アニメコラボ', desc: 'オリジナルグッズが当たるコラボ企画。学生・若年層に強い', days: 5, lift: 0.2, cooldown: 30, rep: 5 },
  { id: 'ice', name: 'アイス・冷たい飲料フェア', desc: '夏限定。冷たい商品が売れる季節にさらに集客', days: 5, lift: 0.18, season: [1], cooldown: 15, rep: 2 },
  { id: 'oden', name: 'おでん70円セール', desc: '秋冬限定の定番セール。夕方の客足が大きく伸びます', days: 4, lift: 0.2, season: [2, 3], cooldown: 15, rep: 3 },
  { id: 'cake', name: 'クリスマスケーキ予約', desc: '冬限定。予約特典で常連が増えます', days: 6, lift: 0.22, season: [3], cooldown: 40, rep: 5 },
  { id: 'ehomaki', name: '恵方巻フェア', desc: '冬限定。予約と当日販売で一気に客が集まります', days: 3, lift: 0.3, season: [3], cooldown: 40, rep: 3 },
  { id: 'spring', name: 'お花見弁当フェア', desc: '春限定。弁当とおにぎりの大型フェア', days: 5, lift: 0.18, season: [0], cooldown: 30, rep: 3 },
];
export const CAMPAIGN_MAP = Object.fromEntries(CAMPAIGNS.map((c) => [c.id, c])) as Record<string, CampaignDef>;

export const EQUIP_MAP = Object.fromEntries(EQUIPMENT.map((e) => [e.id, e])) as Record<EquipId, EquipDef>;

export interface RoleDef { id: RoleId; name: string; wage: number; speed: number; service: number; desc: string; promoteTo?: RoleId; promoteLevel?: number }
export const ROLES: RoleDef[] = [
  { id: 'part', name: 'アルバイト', wage: 7_400, speed: 1.0, service: 1.0, desc: 'レジ・商品補充', promoteTo: 'full', promoteLevel: 3 },
  { id: 'full', name: '正社員', wage: 11_500, speed: 1.15, service: 1.15, desc: '安定した店舗運営', promoteTo: 'veteran', promoteLevel: 5 },
  { id: 'veteran', name: 'ベテランスタッフ', wage: 13_800, speed: 1.45, service: 1.3, desc: '高速な業務処理', promoteTo: 'sub', promoteLevel: 6 },
  { id: 'sub', name: '副店長', wage: 16_000, speed: 1.3, service: 1.35, desc: '従業員管理（疲労と離職を抑える）', promoteTo: 'manager', promoteLevel: 8 },
  { id: 'manager', name: '店長', wage: 21_000, speed: 1.2, service: 1.4, desc: '発注・値引き・シフト・採用・イベント対応を自動で行う' },
  { id: 'area', name: 'エリアマネージャー', wage: 40_000, speed: 0, service: 0, desc: '最大8店舗の効率を上げる（本部所属）' },
];
export const ROLE_MAP = Object.fromEntries(ROLES.map((r) => [r.id, r])) as Record<RoleId, RoleDef>;

export const SHIFTS = [
  { name: '朝昼（6〜15時）', short: '朝昼', slots: [2, 3, 4] },
  { name: '夕方（15〜21時）', short: '夕方', slots: [5, 6] },
  { name: '深夜（21〜6時）', short: '深夜', slots: [7, 0, 1] },
];
export const SLOT_SHIFT = [2, 2, 0, 0, 0, 1, 1, 2];

export const SUPPLIERS = [
  { id: 'standard', name: '標準便', costMult: 1.0, ticks: 4, delayRisk: 0.03, desc: '半日で到着' },
  { id: 'express', name: '速達便', costMult: 1.07, ticks: 1, delayRisk: 0, desc: '3時間で到着・割高' },
  { id: 'cheap', name: '格安問屋', costMult: 0.93, ticks: 8, delayRisk: 0.2, desc: '1日で到着・遅延あり' },
] as const;
export type SupplierId = (typeof SUPPLIERS)[number]['id'];

export const LAYOUTS = [
  { id: 'standard', name: '標準レイアウト', desc: '効果なし。見通しが良い' },
  { id: 'loop', name: '回遊重視', desc: '1人あたりの購入点数 +4%、清掃の手間 +10%' },
  { id: 'impulse', name: 'レジ前強化', desc: 'お菓子・スイーツ・ホットスナックの需要 +10%、レジ処理 −5%' },
] as const;
export type LayoutId = (typeof LAYOUTS)[number]['id'];

export const POLICIES = [
  { id: 'balanced', name: 'バランス', desc: '在庫と人員を標準的に維持' },
  { id: 'profit', name: '利益重視', desc: '在庫を絞り、廃棄と人件費を抑える' },
  { id: 'sales', name: '売上重視', desc: '在庫と人員を厚くし、機会損失を防ぐ' },
  { id: 'lowwaste', name: '廃棄削減', desc: '日配品の在庫を少なめに、値引きを早める' },
] as const;
export type PolicyId = (typeof POLICIES)[number]['id'];

/** 本部レベル（累計営業利益と店舗数で上がる） */
export const HQ_LEVELS = [
  { level: 1, profit: 0, stores: 0, name: '個人オーナー', unlocks: ['小型・標準コンビニ', '店長の任命と自動経営', '手動の仕入れ・価格・人員配置'] },
  { level: 2, profit: 300_000, stores: 1, name: '小規模チェーン', unlocks: ['大型・都市型コンビニ', '自動発注システム', '自動値引き・自動シフト', 'セルフレジ・電子看板・宅配ロッカー・太陽光'] },
  { level: 3, profit: 4_000_000, stores: 3, name: '地域チェーン', unlocks: ['高級コンビニ', 'エリアマネージャー', '自社ブランド商品', '物流センター', 'フランチャイズ', '清掃・補充ロボット'] },
  { level: 4, profit: 20_000_000, stores: 5, name: '全国チェーン', unlocks: ['無人コンビニ', 'AI需要予測', '自動価格最適化', '全店舗一括管理・自動物流', 'AI経営アシスタント'] },
  { level: 5, profit: 80_000_000, stores: 8, name: 'リテール財閥', unlocks: ['次世代AIコンビニ'] },
];

export const PB_COST = 2_000_000;
export const LOGISTICS_COST = 8_000_000;
export const FRANCHISE_COST = 600_000;
export const AREA_MANAGER_SPAN = 8;

export const STAFF_NAMES_FAMILY = ['佐藤', '鈴木', '高橋', '田中', '伊藤', '渡辺', '山本', '中村', '小林', '加藤', '吉田', '山田', '佐々木', '松本', '井上', '木村', '林', '斎藤', '清水', '森', '池田', '橋本', '阿部', '石川', '前田', '藤田', '岡田', '後藤', '長谷川', '村上'];
export const STAFF_NAMES_GIVEN = ['翔', '陽菜', '蓮', '結衣', '大翔', '美咲', '悠真', '葵', '湊', '凛', '颯太', '芽依', '樹', '彩花', '海斗', '真央', '健太', '由佳', '拓海', '萌', '和也', 'さくら', '亮', '千尋'];
export const STORE_NAME_SUFFIX = ['一丁目店', '中央店', '駅前通り店', '北口店', '南店', '本町店', '桜通り店', '港店', '新町店', 'ひかり台店', '緑ヶ丘店', '旭店'];

/**
 * 本部（フランチャイズ本部）との契約形態。数値はゲーム独自の設定値（大手チェーンの公開資料にある
 * 「売上総利益に対するチャージ」「水道光熱費・廃棄の本部負担」の仕組みを参考にした）。
 * - A：オーナーが店舗物件を用意。チャージ率は低いが、賃料と開業費を自分で負担する
 *   （現実のAタイプは自己所有で賃料がかからない代わりにチャージが4割強。このゲームではオーナー自身は店頭に立たず、
 *    賃料も別に払うため、チャージ率を低めに設定している）
 * - C：本部が土地・建物を用意。開業費は加盟金だけで賃料も不要だが、チャージは売上総利益が多いほど高率になる
 */
export type ContractId = 'A' | 'C';
export interface ContractDef {
  id: ContractId; name: string; short: string; desc: string;
  /** 売上総利益（月間・物価調整後）に対するチャージ率の段階 [上限額, 率] */
  tiers: [number, number][];
  /** 賃料をオーナーが負担するか */
  rent: boolean;
  /** 水道光熱費・廃棄のうち本部が負担する割合 */
  utilHq: number; wasteHq: number;
  /** 開業費（店舗タイプの建設費に対する割合と下限） */
  costK: number; costMin: number;
}
export const CONTRACTS: ContractDef[] = [
  { id: 'A', name: '自己物件型（Aタイプ）', short: 'A', desc: '店舗物件は自分で用意（賃借または自社物件）。チャージは売上総利益の30%。賃料と開業費は自己負担', tiers: [[Infinity, 0.30]], rent: true, utilHq: 0.8, wasteHq: 0.15, costK: 1, costMin: 0 },
  { id: 'C', name: '本部物件型（Cタイプ）', short: 'C', desc: '土地・建物は本部が用意。開業費は加盟金のみ・賃料なし。チャージは売上総利益の36〜56%（多いほど高率）', tiers: [[1_700_000, 0.36], [3_000_000, 0.44], [3_700_000, 0.50], [Infinity, 0.56]], rent: false, utilHq: 0.8, wasteHq: 0.15, costK: 0.12, costMin: 2_500_000 },
];
export const CONTRACT_MAP = Object.fromEntries(CONTRACTS.map((c) => [c.id, c])) as Record<ContractId, ContractDef>;

/** 収益モデルの係数（ゲーム独自の設定値。現実の統計値そのものではない） */
export const CONV_MODEL = {
  /** 1人あたり購入点数の全体係数（客単価 約650〜750円になるように） */
  basket: 1.38,
  /** 有人レジ1台が3時間で会計できる人数 */
  regCap: 110,
  /** 品出し・清掃で店員1人が3時間に対応できる来店客数 */
  restock: 330,
  /** 深夜シフト（21〜6時）の割増。法定の深夜割増25%を、シフトのうち深夜帯の割合で按分 */
  nightPremium: 0.2,
  /** キャッシュレス決済の比率と手数料率（加盟店負担分） */
  cashlessShare: 0.42, cashlessFee: 0.012,
  /** 店舗の販促費（チラシ・店頭販促物）：売上比 */
  adRate: 0.004,
  /** その他運営経費（消耗品・通信・清掃・保険・棚卸減耗）：売上比と固定額 */
  miscRate: 0.006, miscFixed: 2_000,
  /** 減価償却：投資額の70%を2,400日（10年）で償却（店舗の簿価の計算と同じ） */
  depShare: 0.7, depDays: 2400,
  /** 事業の利益にかかる税率（法人実効税率を参考にしたゲーム独自の値）。月次で黒字のときだけ */
  taxRate: 0.3,
  /** 開業ローン：開業費に対する上限・返済月数・金利の上乗せ（政策金利＋） */
  loanShare: 0.8, loanMonths: 60, loanSpread: 2.0,
} as const;
