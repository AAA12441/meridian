// 国家運営モード：架空の世界の定義（24か国・6地域・72の地域＝県にあたる区画）と地図
// 国名・地名・人物はすべて架空。数値はゲーム独自の設定値（現実の統計ではない）
import type { GovType } from './types';

export const REGIONS = ['北方大陸', '中央大陸', '東方大陸', '南方大陸', '東南諸島', '西岸'] as const;
export const GOV_NAME: Record<GovType, string> = { parl: '議院内閣制', pres: '大統領制', cmon: '立憲君主制', amon: '絶対君主制', oneparty: '一党制', dict: '独裁制' };
/** 開戦に議会の承認が必要な政体 */
export const NEEDS_VOTE: Record<GovType, boolean> = { parl: true, pres: true, cmon: true, amon: false, oneparty: false, dict: false };
/** 選挙のある政体（月数。0 は選挙なし） */
export const TERM: Record<GovType, number> = { parl: 48, pres: 60, cmon: 48, amon: 0, oneparty: 0, dict: 0 };

export interface NationDef {
  id: string; name: string; capital: string; cur: string; region: number; x: number; y: number; r: number;
  arch: string; pick: boolean; gov: GovType;
  /** 人口（万人）・1人あたりGDP（万円） */
  pop: number; pc: number;
  debt: number; aggr: number; coop: number; milShare: number;
  /** 資源収入（GDP比）・産業の構成（農業・工業・サービス・資源） */
  resInc: number; ind: [number, number, number, number];
  c1: string; c2: string; sym: number;
  hist: string; issue: string; provs: [string, string, string];
}

const D = (id: string, name: string, capital: string, cur: string, region: number, x: number, y: number, r: number, arch: string, pick: boolean, gov: GovType,
  pop: number, pc: number, debt: number, aggr: number, coop: number, milShare: number, resInc: number, ind: [number, number, number, number],
  c1: string, c2: string, sym: number, hist: string, issue: string, provs: [string, string, string]): NationDef =>
  ({ id, name, capital, cur, region, x, y, r, arch, pick, gov, pop, pc, debt, aggr, coop, milShare, resInc, ind, c1, c2, sym, hist, issue, provs });

export const NATIONS: NationDef[] = [
  // ── 北方大陸
  D('vel', 'ヴェルナ連邦', 'ヴェルナシティ', 'ヴェル', 0, 10, 6, 4.2, '経済先進国', true, 'pres', 9800, 620, 0.95, 0.3, 0.75, 0.004, 0, [2, 24, 72, 2], '#1f4e9c', '#f2f2f2', 0,
    '通商都市の連合から生まれた連邦。金融と技術で世界経済を引っ張ってきた。', '高齢化と政府債務、地方と都市の格差', ['ヴェルナ湾岸', 'ノースリッジ', 'グレン平原']),
  D('eis', 'アイゼン連合', 'シュタールブルク', 'マルカ', 0, 18, 6, 3.8, '工業国', true, 'parl', 6400, 540, 0.6, 0.35, 0.7, 0.005, 0, [3, 38, 58, 1], '#2b2b2b', '#d9a400', 1,
    '製鉄と機械の州が集まった連合国家。輸出で栄えるが、燃料は輸入に頼る。', '燃料の輸入依存と労働力不足', ['ルーア工業帯', 'ハルツ高地', 'エルベ河口']),
  D('bor', 'ボレアス公国', 'フロストハイム', 'クローネ', 0, 14, 12, 3.0, '中堅国', false, 'cmon', 1900, 480, 0.4, 0.3, 0.7, 0.006, 0.02, [6, 30, 60, 4], '#0b6e99', '#ffffff', 2,
    '森林と鉱山の公国。アイゼンとの国境の鉱山地帯の帰属が長く争われている。', '鉱山地帯をめぐる国境問題', ['フロスト森林', 'シルバ鉱山', 'ノルド海岸']),
  D('fjo', 'フィヨル王国', 'ヴィーク', 'オーレ', 0, 4.5, 11, 2.6, '漁業・海運国', false, 'cmon', 800, 590, 0.3, 0.15, 0.85, 0.004, 0.03, [8, 22, 68, 2], '#b5121b', '#f5f5f5', 3,
    '入り江の港町をつないだ海運の王国。中立を国の方針としている。', '人口の少なさと寒冷地のインフラ維持', ['ヴィーク湾', 'スカー群島', 'ホルン半島']),
  // ── 中央大陸
  D('dra', 'ドラグニア帝国', 'ドラグラード', 'ドラク', 1, 30, 7, 4.6, '軍事大国', true, 'dict', 14500, 210, 0.35, 0.8, 0.25, 0.011, 0.05, [9, 34, 50, 7], '#7a0c0c', '#e8c547', 4,
    '大陸中央の広い平原を治める帝国。強い軍を持ち、周辺に旧領の回復を求めてきた。', '軍事費の重さと民生の遅れ、国際的な孤立', ['ドラグ平原', 'ウラン山麓', 'カルナ河畔']),
  D('nov', 'ノヴァリス共和国', 'ノヴァリスク', 'ノヴァ', 1, 25.5, 12.5, 3.2, '戦後復興国', true, 'parl', 3600, 150, 0.7, 0.3, 0.7, 0.008, 0, [14, 30, 55, 1], '#0057a8', '#ffd500', 5,
    '10年前の戦争で国土の3分の1が荒れた共和国。復興の途中で、東部の帰属をドラグニアと争う。', '壊れたインフラ、帰還していない避難民、東部の領土問題', ['西ノヴァ', '首都圏', '東部辺境']),
  D('tor', 'トルヴァ王国', 'トルヴァン', 'リラ', 1, 33, 13.5, 3.0, '中堅国', false, 'cmon', 2700, 260, 0.5, 0.35, 0.6, 0.007, 0.01, [12, 30, 56, 2], '#14532d', '#f1f1e6', 6,
    '山と谷の王国。大国の間で均衡外交を続けてきた。', '大国に挟まれた安全保障', ['トルヴァ渓谷', 'グラン峠', '南麓']),
  D('ord', 'オルド連邦', 'オルドバートル', 'トゥグ', 1, 38, 8, 3.4, '資源・遊牧国', false, 'oneparty', 2100, 140, 0.3, 0.5, 0.35, 0.009, 0.07, [18, 28, 44, 10], '#1d3557', '#e63946', 7,
    '草原の部族連合から続く連邦。ドラグニアと同盟を結ぶ。', '資源への依存と一党支配への不満', ['大草原', 'ゴビ鉱区', '東オルド']),
  // ── 東方大陸
  D('han', 'ハンシュ共和国', 'ハンジン', 'ユエン', 2, 47, 8, 4.8, '人口大国', true, 'oneparty', 61000, 95, 0.5, 0.55, 0.45, 0.004, 0.01, [16, 40, 42, 2], '#c1121f', '#fcbf49', 8,
    '大河の流域に6億人が暮らす。工業化で急成長しているが、内陸との格差が大きい。', '内陸の貧困、雇用の確保、周辺との海と国境の問題', ['大河デルタ', '中原', '西域']),
  D('tar', 'タルカ人民共和国', 'タルカポリ', 'ソム', 2, 54, 7, 2.8, '閉鎖的な軍事国', false, 'dict', 2600, 45, 0.2, 0.75, 0.15, 0.03, 0, [22, 40, 37, 1], '#22223b', '#c9ada7', 9,
    '半島の北に閉じこもる国。人口の割に大きな軍を持つ。', '食料不足と孤立', ['北タルカ', '軍都', '東岸']),
  D('mir', 'ミラン共和国', 'ミランシア', 'ミル', 2, 50.5, 13.5, 3.0, '新興工業国', false, 'pres', 5200, 330, 0.45, 0.3, 0.7, 0.007, 0, [5, 40, 54, 1], '#003049', '#ffffff', 10,
    '半島の南で電子産業を育てた共和国。タルカと長い停戦状態にある。', '北隣との緊張と出生率の低下', ['ミラン湾', '電子回廊', '南ミラン']),
  D('jen', 'ジェナ共和国', 'ジェナガル', 'ルプ', 2, 43.5, 13.5, 3.4, '発展途上の大国', false, 'parl', 38000, 42, 0.6, 0.4, 0.55, 0.004, 0.01, [20, 26, 53, 1], '#e76f51', '#2a9d8f', 11,
    '多言語の連邦共和国。若い人口を持ち、ハンシュとの高地の国境が画定していない。', '雇用とインフラの不足、高地の国境問題', ['北部高地', 'ジェナ平原', '南岸']),
  // ── 南方大陸
  D('ngo', 'ンゴマ共和国', 'ンゴマヴィル', 'シル', 3, 28, 23, 3.6, '発展途上国', true, 'pres', 8400, 22, 0.55, 0.35, 0.6, 0.004, 0.03, [30, 18, 48, 4], '#006b3f', '#fcd116', 12,
    '大湖のほとりの若い共和国。人口の半分が20歳より若い。', '学校・病院・電力の不足、若者の雇用', ['大湖地方', '首都高原', '北サバンナ']),
  D('pas', 'パストラ共和国', 'パストラリア', 'ペソ', 3, 35, 22, 3.6, '農業国', true, 'pres', 4700, 130, 0.5, 0.25, 0.7, 0.004, 0.02, [24, 22, 52, 2], '#74c69d', '#1b4332', 13,
    '広い草原で穀物と牛を育てる共和国。世界の食料の輸出国。', '農産物の価格に左右される経済、干ばつ', ['パンパ', '穀倉地帯', '南部牧野']),
  D('sah', 'サハル国', 'サハラバード', 'ディナ', 3, 30.5, 28.5, 3.0, '乾燥地の軍事政権', false, 'dict', 3100, 38, 0.7, 0.65, 0.25, 0.012, 0.04, [22, 20, 52, 6], '#d4a373', '#3a5a40', 14,
    '砂漠の縁の国。軍が政権を握り、ンゴマの北サバンナの水源を自国のものと主張する。', '水不足と軍事政権、隣国との水源争い', ['砂漠縁辺', 'オアシス帯', '南サハル']),
  D('uru', 'ウルグ民主共和国', 'ウルガ', 'フラン', 3, 38, 27.5, 2.8, '鉱物資源国', false, 'pres', 2200, 55, 0.8, 0.35, 0.5, 0.006, 0.09, [18, 22, 46, 14], '#3d348b', '#f7b801', 15,
    '銅とレアアースの鉱山を持つ。資源の利益が国民に届いていない。', '汚職と対外債務', ['銅山帯', 'ウルガ盆地', '東海岸']),
  // ── 東南諸島
  D('ama', 'アマツ国', 'ミヤコ', 'リョウ', 4, 52.5, 20.5, 3.0, '島国', true, 'parl', 11800, 440, 1.6, 0.2, 0.8, 0.003, 0, [2, 28, 69, 1], '#ffffff', '#bc002d', 16,
    '火山列島の島国。技術と貿易で栄えたが、人口が減り始めている。', '少子高齢化と世界一の政府債務、資源の輸入依存、地震', ['北島', '本州', '南西諸島']),
  D('cor', 'コラリア王国', 'コラルベイ', 'バーツ', 4, 47, 26, 2.6, '観光国', true, 'cmon', 1500, 240, 0.5, 0.1, 0.85, 0.003, 0, [8, 12, 79, 1], '#00a6a6', '#ffe66d', 17,
    'さんご礁の島々の王国。観光が経済の4割を占める。', '観光への依存と海面上昇、台風', ['コラル本島', '環礁群', '南の島々']),
  D('kan', 'カナン諸島連合', 'ポートカナン', 'ルピア', 4, 55.5, 27, 2.8, '群島の途上国', false, 'pres', 9200, 60, 0.4, 0.3, 0.6, 0.004, 0.04, [20, 24, 52, 4], '#ce1126', '#f8f8f8', 18,
    '数千の島からなる連合。海峡が世界の貿易路になっている。', '島々の格差と海賊、インフラ不足', ['西カナン', '中央海峡', '東カナン']),
  D('lum', 'ルミエ市国', 'ルミエ', 'ルミ', 4, 43, 20, 1.9, '金融都市国家', true, 'parl', 620, 900, 0.3, 0.1, 0.9, 0.006, 0, [0, 14, 86, 0], '#e63946', '#ffffff', 19,
    '海峡の入口の小さな島の都市国家。世界の資金と船が集まる。', '国土と水・食料の不足、周辺の安定への依存', ['金融街', '港湾区', '新開地']),
  // ── 西岸
  D('kaz', 'カザール首長国', 'カザリヤ', 'ディル', 5, 9, 21, 3.4, '資源国', true, 'amon', 3300, 380, 0.2, 0.4, 0.5, 0.008, 0.22, [2, 16, 42, 40], '#006c35', '#ffffff', 20,
    '世界最大級の油田を持つ首長国。石油の収入で国民に税をほとんど課していない。', '石油への依存、脱石油、若者の雇用', ['油田地帯', '首長領', '紅岸']),
  D('sar', 'サルディア共和国', 'サルディナ', 'ドラ', 5, 15.5, 24, 3.2, '財政危機国', true, 'parl', 4500, 210, 1.8, 0.25, 0.7, 0.004, 0, [6, 20, 73, 1], '#0d5eaf', '#f5f5f5', 21,
    '古い文明の地。借金を重ねて財政が行き詰まり、金利が上がっている。', '政府債務、若者の失業、緊縮への反発', ['半島部', 'サルディナ湾', '東部丘陵']),
  D('cer', 'セレス連邦', 'セレスタ', 'レア', 5, 8, 27.5, 3.0, '中堅の農工業国', false, 'pres', 5800, 120, 0.75, 0.35, 0.6, 0.005, 0.02, [10, 26, 62, 2], '#009c3b', '#ffdf00', 22,
    '大河と森の連邦。地域の大国を目指している。', '治安と格差、森林の開発', ['大河流域', 'セレスタ台地', '南部森林']),
  D('lin', 'リンデ共和国', 'リンデン', 'ギル', 5, 16.5, 18.5, 2.6, '小さな通商国', false, 'parl', 1100, 460, 0.5, 0.15, 0.85, 0.004, 0, [3, 24, 72, 1], '#ae1c28', '#21468b', 23,
    '運河と風車の通商国。カザールとの国境の紅岸の港を歴史的な自国領と考えている。', '大国への貿易依存', ['運河地帯', 'リンデン港', '内陸州']),
];
export const NDEF: Record<string, NationDef> = Object.fromEntries(NATIONS.map((n) => [n.id, n]));
export const NIDX: Record<string, number> = Object.fromEntries(NATIONS.map((n, i) => [n.id, i]));

/** 初期の領土問題（by が prov の地域を自国領と主張する。prov は 国の並び×3＋地域番号） */
export const INIT_DISPUTES: { by: string; of: string; p: number }[] = [
  { by: 'dra', of: 'nov', p: 2 }, { by: 'han', of: 'jen', p: 0 }, { by: 'tar', of: 'mir', p: 0 },
  { by: 'sah', of: 'ngo', p: 2 }, { by: 'eis', of: 'bor', p: 1 }, { by: 'lin', of: 'kaz', p: 2 },
];
/** 初期の条約 */
export const INIT_TREATIES: { kind: 'alliance' | 'defense' | 'nap' | 'trade' | 'fta'; a: string; b: string }[] = [
  { kind: 'defense', a: 'vel', b: 'eis' }, { kind: 'defense', a: 'vel', b: 'ama' }, { kind: 'defense', a: 'vel', b: 'mir' },
  { kind: 'alliance', a: 'dra', b: 'ord' }, { kind: 'trade', a: 'han', b: 'jen' }, { kind: 'fta', a: 'vel', b: 'lin' },
  { kind: 'trade', a: 'ama', b: 'lum' }, { kind: 'trade', a: 'kaz', b: 'eis' }, { kind: 'nap', a: 'tor', b: 'dra' },
  { kind: 'trade', a: 'pas', b: 'han' }, { kind: 'defense', a: 'ngo', b: 'pas' }, { kind: 'trade', a: 'cor', b: 'ama' },
  { kind: 'trade', a: 'sar', b: 'vel' }, { kind: 'fta', a: 'eis', b: 'fjo' },
];
/** 初期の緊張度（二国間）。ほかは0〜12 */
export const INIT_TENSION: [string, string, number][] = [
  ['dra', 'nov', 48], ['tar', 'mir', 52], ['han', 'jen', 36], ['sah', 'ngo', 38], ['eis', 'bor', 22], ['lin', 'kaz', 18],
  ['dra', 'vel', 34], ['han', 'vel', 30], ['han', 'ama', 28], ['dra', 'tor', 20], ['tar', 'ama', 30], ['han', 'mir', 22],
];

// ───── 地図（60×32のマス。国の中心と大きさから毎回同じ形を作る）
export const MAP_W = 60, MAP_H = 32;
export const PROV_N = NATIONS.length * 3;
export const provNation = (p: number) => NATIONS[Math.floor(p / 3)].id;
export const provName = (p: number) => NATIONS[Math.floor(p / 3)].provs[p % 3];
export const provsOf = (id: string) => { const i = NIDX[id] * 3; return [i, i + 1, i + 2]; };

export interface WorldMap {
  /** マスごとの地域番号（海は −1） */
  cell: Int16Array;
  /** 地域の中心 */
  px: number[]; py: number[];
  /** 地域の隣接（陸続き） */
  padj: number[][];
  /** 国の隣接（陸続き）と、海をはさんで届く国 */
  nadj: Record<string, string[]>; reach: Record<string, string[]>;
}
let cached: WorldMap | null = null;
export function worldMap(): WorldMap {
  if (cached) return cached;
  const px: number[] = [], py: number[] = [], pr: number[] = [];
  NATIONS.forEach((n, i) => {
    for (let k = 0; k < 3; k++) {
      const a = (k * 2 * Math.PI) / 3 + i * 0.9;
      px.push(n.x + Math.cos(a) * n.r * 0.55); py.push(n.y + Math.sin(a) * n.r * 0.5); pr.push(n.r * 0.86);
    }
  });
  const cell = new Int16Array(MAP_W * MAP_H).fill(-1);
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
    let best = -1, bd = 1e9;
    for (let p = 0; p < PROV_N; p++) {
      const dx = x + 0.5 - px[p], dy = (y + 0.5 - py[p]) * 1.15;
      const d = Math.hypot(dx, dy) / pr[p];
      // 海岸線に少し凹凸を付ける（決まった式。乱数は使わない）
      const wob = 1 + 0.12 * Math.sin(x * 1.7 + p) * Math.cos(y * 1.3 + p * 0.5);
      if (d < wob && d < bd) { bd = d; best = p; }
    }
    cell[y * MAP_W + x] = best;
  }
  const pset: Set<number>[] = Array.from({ length: PROV_N }, () => new Set());
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
    const c = cell[y * MAP_W + x];
    if (c < 0) continue;
    for (const [dx, dy] of [[1, 0], [0, 1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx >= MAP_W || ny >= MAP_H) continue;
      const d = cell[ny * MAP_W + nx];
      if (d >= 0 && d !== c) { pset[c].add(d); pset[d].add(c); }
    }
  }
  const padj = pset.map((s) => [...s].sort((a, b) => a - b));
  const nadj: Record<string, string[]> = {}, reach: Record<string, string[]> = {};
  for (const n of NATIONS) {
    const s = new Set<string>();
    for (const p of provsOf(n.id)) for (const q of padj[p]) if (provNation(q) !== n.id) s.add(provNation(q));
    nadj[n.id] = [...s];
    reach[n.id] = NATIONS.filter((o) => o.id !== n.id && (s.has(o.id) || Math.hypot(o.x - n.x, o.y - n.y) <= 15)).map((o) => o.id);
  }
  return (cached = { cell, px, py, padj, nadj, reach });
}
export const dist = (a: string, b: string) => Math.hypot(NDEF[a].x - NDEF[b].x, NDEF[a].y - NDEF[b].y);

// ───── 人名（架空）
export const SURNAMES = ['アルデン', 'ベルク', 'カリム', 'ドーレ', 'エステ', 'ファルク', 'グレイ', 'ハラン', 'イゼル', 'ジュノ', 'カーン', 'ラウレ', 'ミルザ', 'ノール', 'オルテ', 'パヴェル', 'クイン', 'ロシュ', 'サイード', 'タリス', 'ウルマ', 'ヴァン', 'ヤルド', 'ゼーン', 'モレノ', 'リヒト', 'ソーン', 'テムル', 'ナディ', 'ホルム'];
export const GIVEN_M = ['アレク', 'ベン', 'カイ', 'ダリオ', 'エミル', 'フェリ', 'ガレン', 'ヒューゴ', 'イヴァン', 'ヨナス', 'レオ', 'マルク', 'ニコ', 'オスカ', 'ラウル', 'サミ', 'テオ', 'ユーリ'];
export const GIVEN_F = ['アンナ', 'ベラ', 'クララ', 'ダナ', 'エレナ', 'フリーダ', 'グレタ', 'ハナ', 'イリス', 'ユリア', 'レイラ', 'ミラ', 'ノラ', 'オルガ', 'リタ', 'サラ', 'テア', 'ヴェラ'];
export const LEADER_BG: Record<string, { name: string; econ: number; dip: number; mil: number; adm: number; note: string }> = {
  politician: { name: '政治家', econ: 0, dip: 8, mil: 0, adm: 6, note: '議会と世論の扱いに慣れている（外交・行政に強い）' },
  business: { name: '実業家', econ: 12, dip: 2, mil: -4, adm: 2, note: '経済に強いが、安全保障の経験は浅い' },
  economist: { name: '経済学者', econ: 15, dip: 0, mil: -6, adm: 0, note: '財政と物価の判断に強い' },
  military: { name: '軍人', econ: -4, dip: -2, mil: 16, adm: 2, note: '軍の訓練と士気を高めやすいが、周辺国に警戒されやすい' },
  bureaucrat: { name: '官僚', econ: 4, dip: 2, mil: 0, adm: 12, note: '行政を手堅く動かす' },
  doctor: { name: '医師', econ: -2, dip: 2, mil: -4, adm: 4, note: '医療と国民保護の政策が効きやすい' },
  scientist: { name: '科学者', econ: 4, dip: 0, mil: -2, adm: 2, note: '研究が進みやすい' },
  lawyer: { name: '弁護士', econ: 0, dip: 6, mil: -2, adm: 6, note: '交渉と条約に強い' },
  union: { name: '労組代表', econ: 2, dip: 4, mil: -4, adm: 2, note: '働く人の支持が厚い' },
  citizen: { name: '市民', econ: 0, dip: 2, mil: -4, adm: 0, note: '経験は浅いが、支持率が上がりやすい' },
};
export const PARTIES = ['保守党', '自由党', '社会民主党', '国民党', '緑の党', '中道連合', '労働党'];
export const JOBS = ['会社員', '公務員', '農家', '工場の技能工', '看護師', '教師', '自営業', '研究者', '学生', '年金生活者', '運転手', '予備役の会社員'];
export const MINISTER_POSTS = ['財務', '外務', '防衛', '経済産業', '厚生労働', '文部科学', '国土交通'];
