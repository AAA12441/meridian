// 競馬：定数・マスターデータ（すべて架空）

export type Surf = 'T' | 'D';                 // 芝 / ダート
export type Going = 0 | 1 | 2 | 3;            // 良 / 稍重 / 重 / 不良
export type Weather = 0 | 1 | 2 | 3 | 4;      // 晴 / 曇 / 小雨 / 雨 / 雪
export type Style = 0 | 1 | 2 | 3;            // 逃げ / 先行 / 差し / 追込
export type Growth = 0 | 1 | 2;               // 早熟 / 普通 / 晩成
export type Sex = 0 | 1 | 2;                  // 牡 / 牝 / セン
export type Cls = 'debut' | 'maiden' | 'c1' | 'c2' | 'c3' | 'open' | 'g3' | 'g2' | 'g1' | 'intl' | 'gp';

export const SURF_NAME: Record<Surf, string> = { T: '芝', D: 'ダート' };
export const GOING_NAME = ['良', '稍重', '重', '不良'] as const;
export const WEATHER_NAME = ['晴', '曇', '小雨', '雨', '雪'] as const;
export const STYLE_NAME = ['逃げ', '先行', '差し', '追込'] as const;
export const GROWTH_NAME = ['早熟', '普通', '晩成'] as const;
export const SEX_NAME = ['牡', '牝', 'セ'] as const;
export const STAT_NAME = ['スピード', 'スタミナ', '加速力', '瞬発力', 'パワー', '精神力', '安定性'] as const;
export const STAT_SHORT = ['速', '持', '加', '瞬', '力', '精', '安'] as const;

export interface ClassInfo { name: string; short: string; level: number; prize: number; sales: number; field: [number, number]; graded?: 'G1' | 'G2' | 'G3' }
/** prize：1着本賞金（円）、sales：NPCの馬券総売上の目安（円） */
export const CLASS_INFO: Record<Cls, ClassInfo> = {
  debut: { name: '新馬', short: '新馬', level: 0, prize: 7_000_000, sales: 160_000_000, field: [8, 12] },
  maiden: { name: '未勝利', short: '未勝利', level: 0, prize: 5_500_000, sales: 150_000_000, field: [8, 14] },
  c1: { name: '1勝クラス', short: '1勝', level: 1, prize: 10_000_000, sales: 200_000_000, field: [9, 14] },
  c2: { name: '2勝クラス', short: '2勝', level: 2, prize: 15_000_000, sales: 260_000_000, field: [9, 14] },
  c3: { name: '3勝クラス', short: '3勝', level: 3, prize: 19_000_000, sales: 320_000_000, field: [9, 14] },
  open: { name: 'オープン', short: 'OP', level: 4, prize: 25_000_000, sales: 420_000_000, field: [9, 14] },
  g3: { name: 'G3', short: 'G3', level: 5, prize: 40_000_000, sales: 900_000_000, field: [10, 16], graded: 'G3' },
  g2: { name: 'G2', short: 'G2', level: 6, prize: 65_000_000, sales: 1_400_000_000, field: [11, 16], graded: 'G2' },
  g1: { name: 'G1', short: 'G1', level: 7, prize: 200_000_000, sales: 4_000_000_000, field: [14, 18], graded: 'G1' },
  intl: { name: '国際招待', short: '国際G1', level: 7, prize: 400_000_000, sales: 5_500_000_000, field: [14, 18], graded: 'G1' },
  gp: { name: '年末グランプリ', short: 'GP', level: 8, prize: 500_000_000, sales: 8_000_000_000, field: [14, 16], graded: 'G1' },
};
/** 2〜5着の本賞金（1着比） */
export const PRIZE_RATIO = [1, 0.4, 0.25, 0.15, 0.1];
export const isBig = (c: Cls) => c === 'g1' || c === 'intl' || c === 'gp';

// ===== 馬券 =====
export const BET_TYPES = ['win', 'plc', 'wak', 'qui', 'exa', 'wid', 'trio', 'tri', 'w5'] as const;
export type BetType = typeof BET_TYPES[number];
export const BET_NAME: Record<BetType, string> = { win: '単勝', plc: '複勝', wak: '枠連', qui: '馬連', exa: '馬単', wid: 'ワイド', trio: '三連複', tri: '三連単', w5: 'WIN5' };
/** JRA に準じた控除率 */
export const TAKEOUT: Record<BetType, number> = { win: 0.2, plc: 0.2, wak: 0.225, qui: 0.225, wid: 0.225, exa: 0.25, trio: 0.25, tri: 0.275, w5: 0.3 };
/** 1点に含まれる馬（枠）の数 */
export const PICKS: Record<BetType, number> = { win: 1, plc: 1, wak: 2, qui: 2, exa: 2, wid: 2, trio: 3, tri: 3, w5: 5 };
/** 着順通りか */
export const ORDERED: Record<BetType, boolean> = { win: true, plc: false, wak: false, qui: false, exa: true, wid: false, trio: false, tri: true, w5: true };
/** NPCの売上構成比（WIN5は別枠） */
export const SALES_SHARE: Record<Exclude<BetType, 'w5'>, number> = { win: 0.08, plc: 0.08, wak: 0.03, qui: 0.12, exa: 0.08, wid: 0.09, trio: 0.22, tri: 0.30 };
export const W5_SALES = 600_000_000;
/** WIN5の払戻上限（100円あたり） */
export const W5_CAP = 600_000_000;

// ===== 枠 =====
export const FRAME_BG = ['#f6f4ee', '#1d1d1d', '#d72a30', '#2563c8', '#f1cc22', '#2d9a49', '#ef8a22', '#f39bc2'];
export const FRAME_FG = ['#1a1a1a', '#ffffff', '#ffffff', '#ffffff', '#1a1a1a', '#ffffff', '#1a1a1a', '#1a1a1a'];
/** 出走頭数から各馬番の枠番（JRA方式：外枠から2頭になる） */
export function frameOf(n: number): number[] {
  const out: number[] = [];
  if (n <= 8) { for (let i = 1; i <= n; i++) out.push(i); return out; }
  const base = Math.floor(n / 8), extra = n % 8;
  for (let f = 1; f <= 8; f++) {
    const cnt = base + (f > 8 - extra ? 1 : 0);
    for (let k = 0; k < cnt; k++) out.push(f);
  }
  return out;
}

// ===== 毛色 =====
export const COATS = [
  { name: '鹿毛', body: '#8a5426', dark: '#5c3416', mane: '#22140b', w: 40 },
  { name: '黒鹿毛', body: '#4a2d1a', dark: '#2e1b10', mane: '#120a06', w: 20 },
  { name: '青鹿毛', body: '#2b2320', dark: '#1a1513', mane: '#0b0908', w: 8 },
  { name: '栗毛', body: '#b2632c', dark: '#82441b', mane: '#d39256', w: 18 },
  { name: '栃栗毛', body: '#8d4a22', dark: '#653212', mane: '#c58c56', w: 5 },
  { name: '芦毛', body: '#b9bbbe', dark: '#8b8e93', mane: '#e3e3e3', w: 8 },
  { name: '白毛', body: '#eeeeea', dark: '#c9c9c4', mane: '#ffffff', w: 1 },
];

// ===== 競馬場 =====
export interface CourseGeo { lap: number; straight: number }
export interface Course {
  id: number; name: string; short: string; dir: 'L' | 'R';
  T: CourseGeo; D: CourseGeo;
  /** 坂：0なし 1あり 2急坂 */
  slope: 0 | 1 | 2;
  /** コース幅（m） */
  width: number;
  note: string;
  /** 芝の種類（表示用） */
  grass: string;
  hue: number;
}
export const COURSES: Course[] = [
  { id: 0, name: '東都競馬場', short: '東都', dir: 'L', T: { lap: 2080, straight: 520 }, D: { lap: 1880, straight: 500 }, slope: 1, width: 38, grass: '野芝・洋芝', hue: 140, note: '長い直線と緩い坂。差し・追込も届きやすい大箱コース。' },
  { id: 1, name: '浪華競馬場', short: '浪華', dir: 'R', T: { lap: 2000, straight: 470 }, D: { lap: 1700, straight: 350 }, slope: 2, width: 30, grass: '野芝', hue: 120, note: 'ゴール前に急坂。パワーと持続力が問われる。' },
  { id: 2, name: '北嶺競馬場', short: '北嶺', dir: 'R', T: { lap: 1650, straight: 270 }, D: { lap: 1450, straight: 260 }, slope: 0, width: 25, grass: '洋芝', hue: 100, note: '平坦な小回り。先行有利で器用さが必要。' },
  { id: 3, name: '西海競馬場', short: '西海', dir: 'R', T: { lap: 1720, straight: 300 }, D: { lap: 1500, straight: 290 }, slope: 0, width: 27, grass: '野芝', hue: 150, note: '平坦で時計が速い。内枠の先行馬が粘り込む。' },
  { id: 4, name: '尾張競馬場', short: '尾張', dir: 'L', T: { lap: 1900, straight: 410 }, D: { lap: 1650, straight: 410 }, slope: 1, width: 30, grass: '野芝', hue: 130, note: '直線入口に坂。左回りで差しも決まる中箱。' },
];

/** 楕円コースの形状（直線2本＋半円2つ）。距離はゴールから逆算する */
export function geoOf(c: Course, s: Surf) {
  const g = c[s];
  const B = g.straight + 40;                 // 直線の長さ（ゴール板の先を含む）
  const R = (g.lap - 2 * B) / (2 * Math.PI); // コーナー半径
  return { lap: g.lap, S: g.straight, B, R, arc: Math.PI * R };
}

/** ゴールまでの残り距離 rem の地点がコーナーかどうか（とその番号 1〜4） */
export function cornerAt(geo: ReturnType<typeof geoOf>, rem: number): number {
  // ゴール → 直線S（ゴール前） → 3,4コーナー（arc） → 向正面（B） → 1,2コーナー（arc） → 正面直線の残り（B - S）→ ゴール…
  const r = ((rem % geo.lap) + geo.lap) % geo.lap;
  const a = geo.S, b = a + geo.arc, c = b + geo.B, d = c + geo.arc;
  if (r < a) return 0;
  if (r < b) return r < a + geo.arc / 2 ? 4 : 3;
  if (r < c) return 0;
  if (r < d) return r < c + geo.arc / 2 ? 2 : 1;
  return 0;
}

/** スタートからの距離に対する各コーナー（中間点）の位置。最後の4つまで（レース順） */
export function cornerPoints(geo: ReturnType<typeof geoOf>, dist: number): { at: number; no: number }[] {
  const pts: { at: number; no: number }[] = [];
  // 残り距離 rem の中間点：4角 = S + arc/4, 3角 = S + 3arc/4, 2角 = S + arc + B + arc/4, 1角 = … + 3arc/4（周回ごとに lap を足す）
  for (let lapN = 0; lapN < 3; lapN++) {
    const base = lapN * geo.lap;
    const list = [
      { rem: base + geo.S + geo.arc / 4, no: 4 },
      { rem: base + geo.S + (3 * geo.arc) / 4, no: 3 },
      { rem: base + geo.S + geo.arc + geo.B + geo.arc / 4, no: 2 },
      { rem: base + geo.S + geo.arc + geo.B + (3 * geo.arc) / 4, no: 1 },
    ];
    for (const p of list) if (p.rem < dist - 60) pts.push({ at: dist - p.rem, no: p.no });
  }
  pts.sort((x, y) => x.at - y.at);
  return pts.slice(-4);
}

// ===== G1・特別競走（年間の固定日程：年度内の目安日。実際はその近くの日曜） =====
export interface BigRace { off: number; name: string; track: number; surf: Surf; dist: number; age: AgeCond; fem?: boolean; cls: 'g1' | 'intl' | 'gp' }
export type AgeCond = '2' | '3' | '3+' | '4+';
export const BIG_RACES: BigRace[] = [
  { off: 13, name: '皐翠賞', track: 3, surf: 'T', dist: 2000, age: '3', cls: 'g1' },
  { off: 27, name: '天穹賞（春）', track: 1, surf: 'T', dist: 3200, age: '4+', cls: 'g1' },
  { off: 41, name: '撫子オークス', track: 0, surf: 'T', dist: 2400, age: '3', fem: true, cls: 'g1' },
  { off: 48, name: '優駿王冠', track: 0, surf: 'T', dist: 2400, age: '3', cls: 'g1' },
  { off: 62, name: '青嵐マイル', track: 0, surf: 'T', dist: 1600, age: '3+', cls: 'g1' },
  { off: 76, name: '夏至記念', track: 1, surf: 'T', dist: 2200, age: '3+', cls: 'g1' },
  { off: 125, name: '白秋スプリント', track: 4, surf: 'T', dist: 1200, age: '3+', cls: 'g1' },
  { off: 146, name: '金穂賞', track: 1, surf: 'T', dist: 3000, age: '3', cls: 'g1' },
  { off: 153, name: '天穹賞（秋）', track: 0, surf: 'T', dist: 2000, age: '3+', cls: 'g1' },
  { off: 167, name: 'メリディアン国際招待', track: 0, surf: 'T', dist: 2400, age: '3+', cls: 'intl' },
  { off: 181, name: '砂王チャンピオンズ', track: 4, surf: 'D', dist: 1800, age: '3+', cls: 'g1' },
  { off: 195, name: '若駒フューチュリティ', track: 1, surf: 'T', dist: 1600, age: '2', cls: 'g1' },
  { off: 216, name: '雪原ダートカップ', track: 0, surf: 'D', dist: 1600, age: '4+', cls: 'g1' },
  { off: 230, name: 'メリディアン・グランプリ', track: 2, surf: 'T', dist: 2500, age: '3+', cls: 'gp' },
];

// ===== 名前の素材 =====
export const NAME_A = ['アカツキ', 'ハヤテ', 'シラユキ', 'コガネ', 'ツバサ', 'ホシノ', 'ソラノ', 'カゼノ', 'ヒカリ', 'グラン', 'ノーブル', 'ブレイヴ', 'ルミナ', 'エテルナ', 'ステラ', 'アルカナ', 'ヴェルデ', 'オーロラ', 'セレス', 'ミストラ', 'カグラ', 'ヤマト', 'ムラクモ', 'ハルカ', 'ナギサ', 'イブキ', 'タキオ', 'ミカヅキ', 'ユウナギ', 'クレナイ', 'アオバ', 'シグレ', 'コハク', 'ルリイロ', 'ギンガ', 'ホムラ', 'スバル', 'カスミ', 'リュウセイ', 'ミヤビ', 'テンクウ', 'サザナミ', 'モエギ', 'アサギリ', 'ヨイヤミ', 'フブキ', 'ライジン', 'シオン', 'トワ', 'マドカ', 'エルド', 'カナタ', 'レグルス', 'ヴァルト', 'ジーク', 'ローレル', 'メテオ', 'シャイン', 'ラピス', 'セフィラ'];
export const NAME_B = ['ライデン', 'フェザー', 'ランナー', 'ミラージュ', 'サンダー', 'ブリッツ', 'カイザー', 'クイーン', 'プリンス', 'ダンサー', 'ウインド', 'ファング', 'クラウン', 'エース', 'ノヴァ', 'アロー', 'スピカ', 'リゲル', 'ベガ', 'シリウス', 'ロード', 'ソード', 'ハート', 'ドリーム', 'ジェム', 'ルージュ', 'ブルーム', 'ワルツ', 'ソナタ', 'マーチ', 'ボルト', 'フレア', 'グロウ', 'ゲイル', 'オーラ', 'テイル', 'ダッシュ', 'ムーン', 'サン', 'リーフ', 'ウェーブ', 'ストーム', 'フォース', 'ブレス', 'エコー', 'アイ', 'オー', 'ヒメ', 'マル', 'ボーイ', 'ガール', 'キング', 'レディ', 'ナイト', 'セイバー', 'ラン', 'ミライ', 'ユメ', 'カゲ', 'ヒバナ'];
/** 海外招待馬用 */
export const FOREIGN_A = ['ロイヤル', 'グレート', 'サー', 'マイティ', 'ゴールデン', 'シルバー', 'ノーザン', 'ウエスタン', 'ブライト', 'ダーク'];
export const FOREIGN_B = ['ハイランダー', 'ジェネラル', 'ネプチューン', 'ブリザード', 'エンペラー', 'カリプソ', 'セレナーデ', 'タイタン', 'ヴォイジャー', 'マエストロ'];
export const FOREIGN_FROM = ['英', '愛', '仏', '米', '豪', '香'];

export const SURNAMES = ['結城', '真壁', '久遠', '朝霧', '鷹野', '白石', '御影', '水無瀬', '桐生', '早瀬', '一ノ瀬', '雨宮', '神崎', '如月', '東雲', '柊', '霧島', '月岡', '風間', '高嶺', '藤代', '三雲', '氷室', '綾瀬', '鳴海', '桜庭', '天城', '葛城', '宗像', '日向', '長門', '篠宮', '瀬戸', '千早', '花房', '有栖', '蒼井', '黒鉄', '碓氷', '若槻'];
export const GIVEN = ['隼人', '翔', '颯太', '蓮', '湊', '悠真', '大和', '陸', '奏', '樹', '海斗', '蒼', '晴', '凛', '光', '誠', '剛', '純', '透', '響', '岳', '迅', '彩', '葵', '遥', '茜', '雅', '瑛太', '慧', '輝'];
export const STABLE_NAMES = ['大鷲', '青葉台', '鈴懸', '朱雀', '白樺', '黒松', '銀杏', '若竹', '紅梅', '翠嶺', '鶴見', '金剛', '星見', '月影', '風見', '霞ヶ丘'];

/** 発走時刻（ティック→時刻表示） */
export function postClock(tick: number): string {
  const m = 10 * 60 + tick * 50;
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
}
