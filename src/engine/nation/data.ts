// 国家運営モード：世界の定義（実在の主権国家194・本編と同じ10地域・各国3つの地域＝県にあたる区画）と地図
// 国名・首都・国旗・通貨・人口・GDP などは本編の世界の表（wx/world/data.ts。基準年2023年の統計の概数）を使う。
// 軍の人数は本編の軍事統計の参照表（wx/geopolitics/military/ref.ts）。「?」は推定で補い、推定と表示する。
// ゲームを始めた後の出来事・指導者・政策・戦争はすべて架空（ゲーム内のシミュレーション）。指導者は架空の人物で、実在の人物を出さない。
// 現実の国家間の対立・領土問題を固定値で入れない（初期の関係は地域・国際組織・政治制度・経済の近さから計算する。本編の世界情勢と同じ方針）。
import type { GovType } from './types';
import { WORLD_MAP, REGION_NAME, REGIONS as WX_REGIONS, flagEmoji, IND_TAG, RES_TAG, DATA_YEAR, type Region } from '../wx/world/registry';
import { ORGS } from '../wx/world/orgs';
import { MIL_REF_ROWS } from '../wx/geopolitics/military/ref';
import { INST_ROWS } from '../politics/data_inst';
import { partyRows } from '../politics/data_parties';
import { GEO_W, GEO_H } from '../wx/world/geo';
import { NG_ISO, NG_PROV, NG_LAND, NG_SEA, NG_GRID, NG_GRID_W, NG_GRID_H } from './geo_gen';

export const REGION_IDS: Region[] = WX_REGIONS;
export const REGIONS: string[] = WX_REGIONS.map((r) => REGION_NAME[r]);
export const GOV_NAME: Record<GovType, string> = { parl: '議院内閣制', pres: '大統領制', cmon: '立憲君主制', amon: '絶対君主制', oneparty: '一党制', dict: '独裁制' };
/** 開戦に議会の承認が必要な政体 */
export const NEEDS_VOTE: Record<GovType, boolean> = { parl: true, pres: true, cmon: true, amon: false, oneparty: false, dict: false };
/** 選挙のある政体（月数。0 は選挙なし） */
export const TERM: Record<GovType, number> = { parl: 48, pres: 60, cmon: 48, amon: 0, oneparty: 0, dict: 0 };
/** 円に直すときの為替（ゲームの仮定。1米ドル＝150円で固定） */
export const YEN_PER_USD = 150;
export const NATION_DATA_NOTE = `国名・首都・国旗・通貨・人口・GDPなどは${DATA_YEAR}年を基準にした公開統計の概数（本編の世界の表と同じ）。軍の人数は公開資料の参照値で、不明な国はゲームの推定。ゲーム開始後の出来事・指導者・戦争はすべて架空です。`;

export interface NationDef {
  id: string; iso: string; flag: string; name: string; capital: string; cur: string; region: number; x: number; y: number; r: number;
  arch: string; pick: boolean; gov: GovType;
  /** 画面に出す政治制度の名前 */
  govLabel: string;
  /** 人口（万人）・1人あたりGDP（万円） */
  pop: number; pc: number;
  debt: number; aggr: number; coop: number; milShare: number;
  /** 資源収入（GDP比）・産業の構成（農業・工業・サービス・資源） */
  resInc: number; ind: [number, number, number, number];
  c1: string; c2: string; sym: number;
  hist: string; issue: string; provs: [string, string, string];
  /** 軍の参照値（人）。est は推定（資料で不明）。none は常備軍を持たない国 */
  milAct: number; milRes: number; milEst: boolean; milNone: boolean;
  /** 核弾頭（参照値。null は不明） */
  nukes: number | null;
  /** 統計の品質（A/B/E。本編の世界の表と同じ） */
  q: string;
  /** 主要産業・資源（表示名） */
  inds: string[]; res: string[];
  /** 加盟している国際組織（表示名） */
  orgs: string[];
}

// ───── 本編の表から読む
const ISO = NG_ISO.split(',');
const PROV_XY = NG_PROV.split(';').map((t) => { const [x, y, a] = t.split(',').map(Number); return { x, y, a }; });

const MIL: Record<string, { act: number | null; res: number | null; none: boolean; nuke: number | null }> = {};
for (const line of MIL_REF_ROWS.trim().split('\n')) {
  const f = line.split('|');
  if (f.length < 12) continue;
  const num = (v: string) => (v === '?' || v === '-' ? null : Number(v));
  MIL[f[0]] = { act: num(f[3]), res: num(f[4]), none: f[3] === '0', nuke: num(f[11]) };
}
const INST: Record<string, string[]> = {};
for (const line of INST_ROWS.trim().split('\n')) { const f = line.split('|'); if (f.length > 3) INST[f[0]] = f[1].split(','); }
const ORG_OF: Record<string, string[]> = {};
for (const o of ORGS) for (const m of o.members) (ORG_OF[m] ??= []).push(o.id);

/** 画面に出す政治制度の名前（本編の政治制度の表の特徴から。ゲームの仕組みは GovType の6種類で動く） */
function govLabelOf(iso: string, g: GovType): string {
  const f = INST[iso] ?? [];
  if (f.includes('H')) return '宗教指導者が最高権力を持つ体制';
  if (f.includes('J')) return '軍事政権';
  if (f.includes('T') && g === 'dict') return '暫定・移行体制';
  if (f.includes('X')) return f.includes('M') ? '合議制（議会制）' : '合議制';
  if (f.includes('S')) return '半大統領制';
  return GOV_NAME[g];
}
function govOf(iso: string): GovType {
  const f = INST[iso] ?? [];
  if (f.includes('A')) return 'amon';
  if (f.includes('O')) return 'oneparty';
  if (f.includes('J') || f.includes('H') || (f.includes('T') && !f.includes('P') && !f.includes('R'))) return 'dict';
  if (f.includes('C') && f.includes('P')) return 'cmon';
  if (f.includes('P')) return 'parl';
  if (f.includes('R') || f.includes('S')) return 'pres';
  // X（合議制など）：複数政党制なら議院内閣制として扱う（スイスなど）
  return f.includes('X') ? (f.includes('M') ? 'parl' : 'oneparty') : 'pres';
}
/** 名前などから決まる0〜1の値（乱数ではない。同じ国は常に同じ） */
function h01(str: string, k = 0): number {
  let h = 2166136261 ^ k;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 100000) / 100000;
}
const PALETTE = ['#1f4e9c', '#b5121b', '#0b6e99', '#14532d', '#7a0c0c', '#e8c547', '#006b3f', '#3d348b', '#c1121f', '#003049', '#e76f51', '#2a9d8f', '#0d5eaf', '#ae1c28', '#ffd500', '#ffffff', '#222222', '#009c3b', '#ce1126', '#f7b801'];

const DIRS = ['東部', '北東部', '北部', '北西部', '西部', '南西部', '南部', '南東部'];
function provNames(i: number): [string, string, string] {
  const c = PROV_XY[i * 3];
  const nm = [1, 2].map((k) => {
    const p = PROV_XY[i * 3 + k];
    const a = Math.atan2(-(p.y - c.y), p.x - c.x);
    return Math.round(((a + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8;
  });
  let n1 = DIRS[nm[0]], n2 = DIRS[nm[1]];
  if (n1 === n2) { n1 = `${n1}（内陸）`; n2 = `${n2}（沿岸）`; }
  return ['首都圏', n1, n2];
}

function archOf(d: (typeof WORLD_MAP)[string], resInc: number, island: boolean): string {
  if (d.gdpUsd >= 3000) return '経済大国';
  if (d.pop >= 150) return '人口大国';
  if (resInc >= 0.1) return '資源国';
  if (d.gdpPc >= 30000) return island ? '先進的な島国' : '先進国';
  if (island) return '島国';
  if (d.gdpPc >= 8000) return '新興国';
  return '発展途上国';
}
function issueOf(d: (typeof WORLD_MAP)[string], resInc: number): string {
  const out: string[] = [];
  if (d.debt >= 100) out.push('政府債務');
  if (d.infl >= 10) out.push('物価の上昇');
  if (d.unemp >= 10) out.push('失業');
  if (d.gdpPc < 3000) out.push('学校・病院・電力の不足');
  else if (d.gdpPc < 10000) out.push('インフラの整備');
  if (resInc >= 0.1) out.push('資源への依存');
  if (d.gdpPc >= 30000 && d.region !== 'af') out.push('高齢化と社会保障');
  if (d.stab < 35) out.push('治安と政治の安定');
  if (!out.length) out.push('成長の持続');
  return out.slice(0, 3).join('、');
}

const ORG_NAME: Record<string, string> = Object.fromEntries(ORGS.map((o) => [o.id, o.name]));
function build(): NationDef[] {
  const land = landNeighbors();
  return ISO.map((iso, i) => {
    const d = WORLD_MAP[iso];
    const gov = govOf(iso);
    const popPeople = d.pop * 1e6;
    const m = MIL[iso];
    const milNone = !!m?.none;
    const est = !m || m.act === null;
    const act = milNone ? 0 : m?.act ?? Math.round(popPeople * 0.004);
    const res = milNone ? 0 : m?.res ?? Math.round(act * 1.2);
    const milShare = popPeople > 0 ? act / popPeople : 0;
    const oil = d.inds.includes('oil') || d.res.includes('crude');
    const gas = d.inds.includes('gas') || d.res.includes('natgas');
    const resInc = Math.min(0.32, (oil ? 0.1 : 0) + (gas ? 0.05 : 0) + (d.inds.includes('mining') ? 0.04 : 0) + d.res.length * 0.006) * (d.gdpPc > 20000 && oil ? 1.4 : 1);
    const incN = Math.min(1, Math.max(0, (Math.log10(Math.max(300, d.gdpPc)) - 2.5) / 2.7));
    const agri = Math.round(Math.max(1, 32 - incN * 31)), indu = Math.round(22 + incN * 8), rs = Math.round(resInc * 100);
    const ind: [number, number, number, number] = [agri, indu, Math.max(10, 100 - agri - indu - rs), rs];
    const orgs = ORG_OF[iso] ?? [];
    const demo = gov === 'parl' || gov === 'pres' || gov === 'cmon';
    // 好戦性・協調性の基準（ゲームの仮定）：政治制度・軍の規模・国際組織への参加から。開始時に毎回ずれを足す（同じ国でもゲームごとに違う）
    const aggr = Math.min(0.85, 0.2 + (demo ? 0 : 0.12) + Math.min(0.2, milShare * 25) + (h01(iso, 1) - 0.5) * 0.16);
    const coop = Math.min(0.92, 0.35 + orgs.filter((o) => o !== 'g20').length * 0.07 + (demo ? 0.1 : 0) + (h01(iso, 2) - 0.5) * 0.12);
    const island = (land[i]?.length ?? 0) === 0;
    const area = PROV_XY[i * 3].a + PROV_XY[i * 3 + 1].a + PROV_XY[i * 3 + 2].a;
    const cx = area ? (PROV_XY[i * 3].x * PROV_XY[i * 3].a + PROV_XY[i * 3 + 1].x * PROV_XY[i * 3 + 1].a + PROV_XY[i * 3 + 2].x * PROV_XY[i * 3 + 2].a) / area : PROV_XY[i * 3].x;
    const cy = area ? (PROV_XY[i * 3].y * PROV_XY[i * 3].a + PROV_XY[i * 3 + 1].y * PROV_XY[i * 3 + 1].a + PROV_XY[i * 3 + 2].y * PROV_XY[i * 3 + 2].a) / area : PROV_XY[i * 3].y;
    const arch = archOf(d, resInc, island);
    const pick = true;
    const inds = d.inds.map((t) => IND_TAG[t] ?? t).slice(0, 5), resn = d.res.map((t) => RES_TAG[t] ?? t).slice(0, 5);
    const gdpPcTxt = d.gdpPc >= 10000 ? `${(d.gdpPc / 10000).toFixed(1)}万ドル` : `${Math.round(d.gdpPc / 100) * 100}ドル`;
    const hist = `${REGION_NAME[d.region]}の${arch}。首都は${d.capital}。人口は約${d.pop >= 10 ? Math.round(d.pop) : d.pop.toFixed(1)}百万人、1人あたりGDPは約${gdpPcTxt}（${DATA_YEAR}年の統計の概数）。${inds.length ? `主な産業は${inds.join('・')}。` : ''}`;
    return {
      id: iso, iso, flag: flagEmoji(iso), name: d.name, capital: d.capital, cur: d.ccy.name, region: WX_REGIONS.indexOf(d.region),
      x: Math.round(cx * 10) / 10, y: Math.round(cy * 10) / 10, r: Math.max(4, Math.min(60, Math.sqrt(area / 16) * 0.9)),
      arch, pick, gov, govLabel: govLabelOf(iso, gov), pop: d.pop * 100, pc: Math.max(3, (d.gdpPc * YEN_PER_USD) / 1e4), debt: d.debt / 100, aggr, coop, milShare, resInc, ind,
      c1: PALETTE[Math.floor(h01(iso, 3) * PALETTE.length)], c2: PALETTE[Math.floor(h01(iso, 4) * PALETTE.length)], sym: Math.floor(h01(iso, 5) * 24),
      hist, issue: issueOf(d, resInc), provs: provNames(i),
      milAct: act, milRes: res, milEst: est && !milNone, milNone, nukes: m ? m.nuke : null, q: d.q, inds, res: resn, orgs: orgs.map((o) => ORG_NAME[o] ?? o),
    };
  });
}

// ───── 地図・隣接（scripts/nation/build_geo.mjs が本編の地図から作った表）
function landNeighbors(): number[][] {
  const out: Set<number>[] = ISO.map(() => new Set());
  for (const e of NG_LAND.split(',')) {
    const [a, b] = e.split('-').map((x) => parseInt(x, 36));
    const i = Math.floor(a / 3), j = Math.floor(b / 3);
    if (i !== j) { out[i].add(j); out[j].add(i); }
  }
  return out.map((s) => [...s]);
}

export const NATIONS: NationDef[] = build();
export const NDEF: Record<string, NationDef> = Object.fromEntries(NATIONS.map((n) => [n.id, n]));
/** 国の政治制度の表示名（開始時の制度のままなら本来の名前、変わったらゲームの区分の名前） */
export const govName = (n: { id: string; gov: GovType }) => (NDEF[n.id] && NDEF[n.id].gov === n.gov ? NDEF[n.id].govLabel : GOV_NAME[n.gov]);
export const NIDX: Record<string, number> = Object.fromEntries(NATIONS.map((n, i) => [n.id, i]));

/** 初期の領土問題・緊張：現実の対立を固定値で入れないので空（ゲーム中の出来事で生まれる） */
export const INIT_DISPUTES: { by: string; of: string; p: number }[] = [];
export const INIT_TENSION: [string, string, number][] = [];

/** 初期の条約：基準日に発効している多国間の枠組み（公表資料による。2026年12月時点）を二国間の条約として置く */
const NATO = ['US', 'CA', 'GB', 'FR', 'DE', 'IT', 'NL', 'BE', 'LU', 'DK', 'NO', 'IS', 'PT', 'ES', 'GR', 'TR', 'PL', 'CZ', 'SK', 'HU', 'RO', 'BG', 'SI', 'HR', 'AL', 'ME', 'MK', 'EE', 'LV', 'LT', 'FI', 'SE'];
const CSTO = ['RU', 'BY', 'KZ', 'KG', 'TJ'];
const BILAT_DEF: [string, string][] = [['US', 'JP'], ['US', 'KR'], ['US', 'PH'], ['US', 'AU'], ['CN', 'KP'], ['RU', 'KP']];
export const INIT_TREATY_NOTE = '開始時の条約：NATO・CSTO の加盟国どうしを防衛条約、日米・米韓・米比・米豪・中朝・露朝の相互防衛の条約を防衛条約、EU・USMCA・ASEAN の加盟国どうしを自由貿易協定として置いた（2026年12月時点の公表資料。ゲームの単純化で、細かな条件は再現しない）';
function initTreaties(): { kind: 'alliance' | 'defense' | 'nap' | 'trade' | 'fta'; a: string; b: string }[] {
  const out: { kind: 'defense' | 'fta'; a: string; b: string }[] = [];
  const pairs = (ms: string[], kind: 'defense' | 'fta') => { const v = ms.filter((m) => m in NIDX); for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length; j++) out.push({ kind, a: v[i], b: v[j] }); };
  pairs(NATO, 'defense'); pairs(CSTO, 'defense');
  for (const [a, b] of BILAT_DEF) out.push({ kind: 'defense', a, b });
  for (const id of ['eu', 'usmca', 'asean']) pairs(ORGS.find((o) => o.id === id)?.members ?? [], 'fta');
  return out;
}
export const INIT_TREATIES = initTreaties();

// ───── 地域（県にあたる区画）
export const MAP_W = GEO_W, MAP_H = GEO_H;
export const PROV_N = NATIONS.length * 3;
export const provNation = (p: number) => NATIONS[Math.floor(p / 3)].id;
export const provName = (p: number) => `${NATIONS[Math.floor(p / 3)].name}${NATIONS[Math.floor(p / 3)].provs[p % 3]}`;
export const provShort = (p: number) => NATIONS[Math.floor(p / 3)].provs[p % 3];
export const provsOf = (id: string) => { const i = NIDX[id] * 3; return [i, i + 1, i + 2]; };
/** 地域の大きさ（地図の画素。0 は地図で点になる小さな国） */
export const provArea = (p: number) => PROV_XY[p].a;

export interface WorldMap {
  /** 格子ごとの地域番号（海・対象外は −1）。幅 gw・高さ gh、1マス＝地図の2単位 */
  cell: Int16Array; gw: number; gh: number;
  /** 地域の中心（地図の座標） */
  px: number[]; py: number[];
  /** 地域の隣接（陸続き・同じ国の3地域） */
  padj: number[][];
  /** 国の隣接（陸続き）と、海をはさんで届く国（陸の隣国＋海をはさんで600km以内。どこにも届かない島国は近い2か国） */
  nadj: Record<string, string[]>; reach: Record<string, string[]>;
  /** 国どうしの最短距離（km。1,200km まで） */
  near: Record<string, number>;
}
export const REACH_KM = 600;
/** 遠くへ軍を送れる国（ゲームの仮定：大きな海軍・空軍と海外の拠点を持つ国。公開資料の規模から選んだ） */
export const PROJECTORS = ['US', 'CN', 'RU', 'GB', 'FR', 'IN'];
let cached: WorldMap | null = null;
export function worldMap(): WorldMap {
  if (cached) return cached;
  const cell = new Int16Array(NG_GRID_W * NG_GRID_H).fill(-1);
  let k = 0;
  for (const t of NG_GRID.split(',')) { const [v, n] = t.split('*').map((x) => parseInt(x, 36)); cell.fill(v - 1, k, k + n); k += n; }
  const padjS: Set<number>[] = Array.from({ length: PROV_N }, () => new Set());
  for (const e of NG_LAND.split(',')) { const [a, b] = e.split('-').map((x) => parseInt(x, 36)); padjS[a].add(b); padjS[b].add(a); }
  const padj = padjS.map((s) => [...s].sort((a, b) => a - b));
  const near: Record<string, number> = {};
  for (const e of NG_SEA.split(',')) { const [ab, d] = e.split(':'); const [a, b] = ab.split('-').map((x) => parseInt(x, 36)); near[`${ISO[a]}|${ISO[b]}`] = near[`${ISO[b]}|${ISO[a]}`] = Number(d); }
  const nadj: Record<string, string[]> = {}, reach: Record<string, string[]> = {};
  for (const n of NATIONS) {
    const s = new Set<string>();
    for (const p of provsOf(n.id)) for (const q of padj[p]) if (provNation(q) !== n.id) s.add(provNation(q));
    nadj[n.id] = [...s];
    const r = new Set(s);
    for (const o of NATIONS) if (o.id !== n.id && (near[`${n.id}|${o.id}`] ?? 1e9) <= REACH_KM) r.add(o.id);
    if (!r.size) for (const o of NATIONS.filter((o) => o.id !== n.id).sort((a, b) => kmBetween(n.id, a.id) - kmBetween(n.id, b.id)).slice(0, 2)) r.add(o.id);
    reach[n.id] = [...r];
  }
  // 届く関係は両方向にそろえる
  for (const n of NATIONS) for (const o of reach[n.id]) if (!reach[o].includes(n.id)) reach[o].push(n.id);
  // 遠征できる国は、どの国にも軍を送れる（一方向）
  for (const p of PROJECTORS) if (reach[p]) reach[p] = NATIONS.filter((o) => o.id !== p).map((o) => o.id);
  return (cached = { cell, gw: NG_GRID_W, gh: NG_GRID_H, px: PROV_XY.map((p) => p.x), py: PROV_XY.map((p) => p.y), padj, nadj, reach, near });
}
/** 首都どうしの距離（km。本編の表の緯度・経度） */
export function kmBetween(a: string, b: string): number {
  const A = WORLD_MAP[a], B = WORLD_MAP[b];
  const r = Math.PI / 180, la1 = A.lat * r, la2 = B.lat * r, dl = (B.lon - A.lon) * r;
  const h = Math.sin((la2 - la1) / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dl / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}
const DIST = new Map<string, number>();
/** 距離の目安（150km を1とする。陸の隣国・近い国は国境どうしの距離、ほかは首都どうしの距離） */
export function dist(a: string, b: string): number {
  if (a === b) return 0;
  const k = a < b ? `${a}|${b}` : `${b}|${a}`;
  let v = DIST.get(k);
  if (v === undefined) {
    const m = worldMap();
    const nb = m.near[`${a}|${b}`];
    v = (nb !== undefined ? Math.min(nb + 300, kmBetween(a, b)) : kmBetween(a, b)) / 150;
    DIST.set(k, v);
  }
  return v;
}

// ───── 人名（すべて架空。実在の人物を出さない。地域ごとに響きを変える）
type NameSet = { s: string[]; m: string[]; f: string[]; sep: string; rev?: boolean };
const NAMES: Record<string, NameSet> = {
  jp: { s: ['青木', '石田', '大野', '川村', '北島', '久保', '小松', '坂口', '島田', '高野', '辻', '中西', '野口', '浜田', '平野', '松尾', '宮崎', '村上', '森本', '吉岡'], m: ['亮', '健一', '直樹', '誠', '大輔', '浩二', '拓也', '和也', '修', '悠斗'], f: ['美咲', '恵子', '陽子', '真由美', '香織', '裕子', '彩', '奈緒', '千尋', '由紀'], sep: ' ', rev: true },
  cn: { s: ['王', '李', '張', '劉', '陳', '楊', '黄', '趙', '周', '呉', '徐', '孫', '馬', '朱', '胡', '郭'], m: ['建国', '偉', '強', '磊', '軍', '洋', '勇', '傑', '濤', '明'], f: ['芳', '娜', '敏', '静', '麗', '艶', '霞', '玲', '婷', '雪'], sep: '', rev: true },
  kr: { s: ['金', '李', '朴', '崔', '鄭', '姜', '趙', '尹', '張', '林', '韓', '呉'], m: ['ミンジュン', 'ソンホ', 'ジフン', 'ヒョヌ', 'ドンヒョン', 'ヨンス'], f: ['ジヨン', 'スジン', 'ミンジ', 'ユナ', 'ヘジン', 'ソヨン'], sep: '・', rev: true },
  en: { s: ['ハリス', 'ベネット', 'クーパー', 'エリス', 'フォスター', 'グラント', 'ヘイズ', 'ローソン', 'マーシャル', 'パーカー', 'リード', 'ウォーカー'], m: ['ジェームズ', 'ダニエル', 'マイケル', 'トーマス', 'アンドリュー', 'ロバート', 'サミュエル'], f: ['エミリー', 'サラ', 'ローラ', 'キャサリン', 'レイチェル', 'ハンナ', 'クレア'], sep: '・' },
  es: { s: ['ガルシア', 'ロドリゲス', 'フェルナンデス', 'ロペス', 'マルティネス', 'ゴメス', 'ディアス', 'モレノ', 'アルバレス', 'ロメロ', 'シルバ', 'ソウザ'], m: ['カルロス', 'ハビエル', 'ルイス', 'ミゲル', 'ディエゴ', 'パブロ', 'ジョアン'], f: ['マリア', 'ルシア', 'ソフィア', 'カルメン', 'イサベル', 'アナ', 'ベアトリス'], sep: '・' },
  fr: { s: ['ルロワ', 'モロー', 'ルフェーヴル', 'ガルニエ', 'ブラン', 'フォール', 'ロラン', 'デュボワ', 'メルシエ', 'ボネ'], m: ['ピエール', 'ニコラ', 'ジュリアン', 'アントワーヌ', 'フランソワ', 'リュック'], f: ['ソフィー', 'カミーユ', 'エロディ', 'クレール', 'マリー', 'アメリ'], sep: '・' },
  de: { s: ['ヴァーグナー', 'ベッカー', 'ホフマン', 'シュルツ', 'クライン', 'リヒター', 'ヤンセン', 'ベルクマン', 'ニールセン', 'リンドベリ', 'ハンセン'], m: ['ヨハネス', 'ミヒャエル', 'シュテファン', 'ラース', 'ヘンリク', 'トビアス'], f: ['アンナ', 'カトリン', 'ユリア', 'インゲ', 'リーサ', 'ザビーネ'], sep: '・' },
  it: { s: ['ロッシ', 'コロンボ', 'リッチ', 'マリーノ', 'グレコ', 'コスタ', 'パパドプロス', 'ゲオルギウ', 'ポポヴィチ', 'フェラーリ'], m: ['マルコ', 'ルカ', 'ジョルジョ', 'ニコス', 'アンドレア', 'ステファノ'], f: ['キアラ', 'ジュリア', 'エレナ', 'フランチェスカ', 'ディミトラ', 'イオアナ'], sep: '・' },
  sl: { s: ['イワノフ', 'ペトロフ', 'ノヴァク', 'コヴァレンコ', 'シェフチェンコ', 'ヴォルコフ', 'ソコロフ', 'コヴァルスキ', 'ホルヴァート', 'ポポフ', 'ドヴォジャーク'], m: ['アレクセイ', 'ドミトリー', 'セルゲイ', 'パヴェル', 'トマシュ', 'ミハイル', 'ユーリ'], f: ['オリガ', 'タチアナ', 'イリーナ', 'カタジナ', 'ナタリア', 'マリナ'], sep: '・' },
  ar: { s: ['ハッサン', 'アル＝ラシード', 'マンスール', 'ハリール', 'サーリム', 'ナーセル', 'アッバース', 'ファリード', 'カリーム', 'ユースフ'], m: ['アフマド', 'オマル', 'ハーリド', 'ムスタファ', 'サミール', 'ターリク', 'ヤーセル'], f: ['ファーティマ', 'レイラ', 'ヌール', 'アミーラ', 'サルマ', 'ハナー'], sep: '・' },
  tr: { s: ['ユルマズ', 'カヤ', 'デミル', 'シャーヒン', 'アフマドフ', 'ホセイニ', 'ラヒミ', 'カリモフ', 'ヌルランオフ', 'アリエフ'], m: ['メフメト', 'エミル', 'ダリウス', 'ルスラン', 'ティムール', 'アルマン'], f: ['エルif', 'ザイナブ', 'ギュルシェン', 'アイグル', 'シリン', 'ディルノザ'], sep: '・' },
  in: { s: ['シャルマ', 'ヴェルマ', 'ラオ', 'メータ', 'ナイル', 'チョードリー', 'ラーマン', 'ペレラ', 'カーン', 'バット', 'ダス'], m: ['アルジュン', 'ラフル', 'ヴィクラム', 'アミット', 'サンジャイ', 'イムラン'], f: ['プリヤ', 'アニタ', 'ディーピカ', 'カヴィタ', 'サルマ', 'ミーラ'], sep: '・' },
  se: { s: ['グエン', 'サントス', 'ウィジャヤ', 'タン', 'リム', 'チャイヤポン', 'ハリム', 'レイエス', 'プラセティオ', 'ソムチャイ'], m: ['アディ', 'ミン', 'ホセ', 'ブディ', 'ナロン', 'ダニエル'], f: ['シティ', 'リン', 'マリセル', 'デウィ', 'スダラット', 'アン'], sep: '・' },
  af: { s: ['オコンクォ', 'マンデラ', 'キプロノ', 'ンディアイエ', 'トラオレ', 'ムワンギ', 'バンダ', 'アデイェミ', 'ディアロ', 'モヨ', 'ハイレ'], m: ['クワメ', 'チネドゥ', 'アマドゥ', 'ジョセフ', 'タボ', 'イブラヒム'], f: ['アマラ', 'ンゴジ', 'ファトゥ', 'ワンジル', 'アイシャ', 'ノムサ'], sep: '・' },
};
// 「マンデラ」など著名な人物を思わせる名前は避ける
NAMES.af.s = NAMES.af.s.filter((x) => x !== 'マンデラ');
NAMES.tr.f = NAMES.tr.f.map((x) => (x === 'エルif' ? 'エリフ' : x));
const CULT: Record<string, string> = {
  JP: 'jp', CN: 'cn', SG: 'cn', KR: 'kr', KP: 'kr', MN: 'tr', GB: 'en', IE: 'en', US: 'en', CA: 'en', AU: 'en', NZ: 'en', FR: 'fr', BE: 'fr', LU: 'fr', MC: 'fr', CH: 'de',
  ES: 'es', PT: 'es', AD: 'es', TR: 'tr', AZ: 'tr', IR: 'tr', AF: 'tr', IL: 'it', CY: 'it', GR: 'it', IT: 'it', MT: 'it', SM: 'it', VA: 'it', RO: 'it', MD: 'it', AL: 'it',
  DE: 'de', AT: 'de', NL: 'de', LI: 'de', DK: 'de', NO: 'de', SE: 'de', FI: 'de', IS: 'de', EE: 'de', LV: 'sl', LT: 'sl', GE: 'tr', AM: 'tr', PH: 'se',
  EG: 'ar', LY: 'ar', TN: 'ar', DZ: 'ar', MA: 'ar', SD: 'ar', MR: 'ar', PK: 'in', BD: 'in', LK: 'in', NP: 'in', BT: 'in', MV: 'in',
};
const REG_CULT: Record<string, string> = { ea: 'cn', sea: 'se', sa: 'in', ca: 'tr', na: 'en', la: 'es', eu: 'sl', me: 'ar', af: 'af', oc: 'en' };
export function nameSet(id: string): NameSet { return NAMES[CULT[id] ?? REG_CULT[WORLD_MAP[id]?.region ?? 'eu'] ?? 'en']; }
/** 架空の人名を1つ作る（pick は乱数で配列から1つ選ぶ関数） */
export function personName(id: string, f: boolean, pick: <T>(a: readonly T[]) => T): string {
  const n = nameSet(id);
  const g = pick(f ? n.f : n.m), s = pick(n.s);
  return n.rev ? `${s}${n.sep}${g}` : `${g}${n.sep}${s}`;
}
// 旧い形式の名前の一覧（市民・閣僚に使う。使う側は personName を優先する）
export const SURNAMES = NAMES.en.s, GIVEN_M = NAMES.en.m, GIVEN_F = NAMES.en.f;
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
/** 政党の名前（架空。実在の政党名は使わない） */
export const PARTIES = ['保守党', '自由党', '社会民主党', '国民党', '緑の党', '中道連合', '労働党'];
/**
 * 国と政体ごとの指導者の政党の候補。
 * 本編の政党の初期データ（politics/data_parties.ts）に主な政党がある国はその日本語名（議席の多い順）、
 * 一党制は政権党、絶対君主制・独裁制は無所属を先頭に。それ以外の国は一般的な名前（PARTIES）。
 * 指導者・出来事は架空。政党名は開始時点の表示のためだけに使う。
 */
const PARTY_CACHE = new Map<string, string[]>();
export function partiesFor(iso: string, gov: GovType): string[] {
  const key = `${iso}:${gov}`;
  const hit = PARTY_CACHE.get(key); if (hit) return hit;
  const real = partyRows().filter((r) => r.iso === iso && !r.bloc).sort((a, b) => (b.lo + b.up) - (a.lo + a.up));
  const names = [...new Set(real.map((r) => r.ja))];
  const ruling = real.find((r) => r.role === 'g')?.ja;
  let out: string[];
  if (gov === 'oneparty') out = [ruling ?? names[0] ?? '政権党'];
  else if (gov === 'amon') out = ['無所属'];
  else if (gov === 'dict') out = ['無所属', ruling ?? '政権党'];
  else out = names.length >= 2 ? names : PARTIES;
  PARTY_CACHE.set(key, out);
  return out;
}
export const JOBS = ['会社員', '公務員', '農家', '工場の技能工', '看護師', '教師', '自営業', '研究者', '学生', '年金生活者', '運転手', '予備役の会社員'];
export const MINISTER_POSTS = ['財務', '外務', '防衛', '経済産業', '厚生労働', '文部科学', '国土交通'];
