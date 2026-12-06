// 国際貿易（v18）：22品目の輸出国・輸入国・需給・価格。
// ・各国の輸出額（産業・資源の構成で品目に配分）を世界の供給、輸入の需要（経済規模・産業の構成）を世界の需要とし、
//   品目ごとに「世界の輸入の合計＝世界の輸出の合計」になるよう輸入を調整する（貿易の二重計上・つじつまの合わない黒字は生じない）。
// ・計算は月1回・表示用（セーブには保存しない）。
import type { WxState } from '../types';
import type { CountryView } from './lite';

export type Good = 'crude' | 'natgas' | 'coal' | 'ironore' | 'copper' | 'gold' | 'silver' | 'lithium' | 'nickel' | 'cobalt' | 'rareearth'
  | 'wheat' | 'rice' | 'soy' | 'corn' | 'semis' | 'autos' | 'electronics' | 'pharma' | 'machinery' | 'food' | 'it';
export const GOODS: { id: Good; name: string; kind: 'energy' | 'metal' | 'agri' | 'mfg' | 'service' }[] = [
  { id: 'crude', name: '原油', kind: 'energy' }, { id: 'natgas', name: '天然ガス', kind: 'energy' }, { id: 'coal', name: '石炭', kind: 'energy' },
  { id: 'ironore', name: '鉄鉱石', kind: 'metal' }, { id: 'copper', name: '銅', kind: 'metal' }, { id: 'gold', name: '金', kind: 'metal' }, { id: 'silver', name: '銀', kind: 'metal' },
  { id: 'lithium', name: 'リチウム', kind: 'metal' }, { id: 'nickel', name: 'ニッケル', kind: 'metal' }, { id: 'cobalt', name: 'コバルト', kind: 'metal' }, { id: 'rareearth', name: 'レアアース', kind: 'metal' },
  { id: 'wheat', name: '小麦', kind: 'agri' }, { id: 'rice', name: '米', kind: 'agri' }, { id: 'soy', name: '大豆', kind: 'agri' }, { id: 'corn', name: 'トウモロコシ', kind: 'agri' },
  { id: 'semis', name: '半導体', kind: 'mfg' }, { id: 'autos', name: '自動車', kind: 'mfg' }, { id: 'electronics', name: '電子機器', kind: 'mfg' }, { id: 'pharma', name: '医薬品', kind: 'mfg' },
  { id: 'machinery', name: '工業製品', kind: 'mfg' }, { id: 'food', name: '食料品', kind: 'agri' }, { id: 'it', name: 'ITサービス', kind: 'service' },
];
const IND_GOOD: Record<string, [Good, number][]> = {
  semi: [['semis', 3]], auto: [['autos', 3]], ev: [['autos', 2]], elec: [['electronics', 3]], pharma: [['pharma', 2]], chem: [['machinery', 1.5]], mach: [['machinery', 3]],
  steel: [['machinery', 1]], ship: [['machinery', 1]], aero: [['machinery', 1.5]], defense: [['machinery', 0.5]], textile: [['machinery', 1]], apparel: [['machinery', 1.2]],
  food: [['food', 2]], agri: [['food', 1.2]], fish: [['food', 1]], it: [['it', 2]], ai: [['it', 1]], oil: [['crude', 3]], gas: [['natgas', 2.5]], mining: [], forest: [['machinery', 0.4]],
};
const RES_GOOD: Record<string, Good> = { crude: 'crude', natgas: 'natgas', coal: 'coal', ironore: 'ironore', copper: 'copper', gold: 'gold', silver: 'silver', lithium: 'lithium', nickel: 'nickel', cobalt: 'cobalt', rareearth: 'rareearth', wheat: 'wheat', rice: 'rice', soy: 'soy', corn: 'corn', coffee: 'food', cocoa: 'food', tea: 'food' };

/** 輸出の構成（重みの合計1） */
export function exportMix(v: CountryView): Partial<Record<Good, number>> {
  const w: Partial<Record<Good, number>> = {};
  const add = (g: Good, x: number) => { w[g] = (w[g] ?? 0) + x; };
  v.def.res.forEach((r, i) => { const g = RES_GOOD[r]; if (g) add(g, i === 0 ? 3 : i === 1 ? 2 : 1); });
  for (const t of v.def.inds) for (const [g, x] of IND_GOOD[t] ?? []) add(g, x);
  if (!Object.keys(w).length) add('food', 1);
  const s = Object.values(w).reduce((a, b) => a + (b ?? 0), 0);
  for (const k of Object.keys(w) as Good[]) w[k] = (w[k] ?? 0) / s;
  return w;
}
/** 輸入の需要の構成（エネルギーを持たない国は燃料を、製造業の国は鉱物と部品を輸入する） */
function importNeed(v: CountryView): Partial<Record<Good, number>> {
  const d = v.def;
  const mfg = d.inds.filter((t) => ['semi', 'auto', 'ev', 'elec', 'mach', 'steel', 'chem', 'ship'].includes(t)).length;
  const energy = d.res.some((r) => r === 'crude' || r === 'natgas' || r === 'coal') ? 0.3 : 1;
  const food = d.res.some((r) => ['wheat', 'rice', 'soy', 'corn'].includes(r)) ? 0.4 : 1;
  return {
    crude: 3 * energy, natgas: 1.2 * energy, coal: 0.6 * energy * (mfg ? 1.5 : 0.5),
    ironore: 0.4 * mfg, copper: 0.4 * mfg + 0.1, gold: v.gdpPc > 10000 ? 0.4 : 0.2, silver: 0.1, lithium: 0.15 * mfg, nickel: 0.15 * mfg, cobalt: 0.08 * mfg, rareearth: 0.08 * mfg,
    wheat: 0.6 * food, rice: 0.4 * food, soy: 0.4 * food, corn: 0.4 * food,
    semis: 0.6 + 0.6 * mfg, autos: 1.5, electronics: 2, pharma: 1, machinery: 3, food: 1.5 * food, it: v.gdpPc > 15000 ? 1.2 : 0.4,
  };
}

export interface TradeResult {
  day: number;
  /** 品目ごと：世界の輸出（＝輸入）・価格指数（基準=100）・上位の輸出国・輸入国 */
  goods: Record<Good, { total: number; price: number; exporters: [string, number][]; importers: [string, number][] }>;
  /** 国ごと：輸出・輸入（十億米ドル・年率） */
  country: Record<string, { x: number; m: number; xg: Partial<Record<Good, number>>; mg: Partial<Record<Good, number>> }>;
}

/** 品目の価格指数（基準=100）：資源は詳細の世界・追加4品目の価格、製品は産業の価格 */
export function goodPrices(w: WxState): Record<Good, number> {
  const p = {} as Record<Good, number>;
  for (const g of GOODS) p[g.id] = 100;
  for (const c of w.comms) if ((p as Record<string, number>)[c.id] !== undefined) (p as Record<string, number>)[c.id] = 100 * c.price / Math.max(1e-9, c.base);
  for (const c of w.lite?.comm ?? []) p[c.id as Good] = 100 * c.p / c.base;
  const ind = (id: string) => w.inds.find((x) => x.id === id)?.price ?? 1;
  p.semis = 100 * ind('foundry'); p.autos = 100 * ind('auto'); p.electronics = 100 * ind('network'); p.pharma = 100 * ind('pharma'); p.machinery = 100 * ind('construction'); p.food = 100 * ind('foodmfg'); p.it = 100 * ind('software');
  return p;
}

export function computeTrade(w: WxState, views: CountryView[], day: number): TradeResult {
  const price = goodPrices(w);
  const goods = {} as TradeResult['goods'];
  const country: TradeResult['country'] = {};
  const supply: Record<string, number> = {}, need: Record<string, number> = {};
  const xs: Record<string, Partial<Record<Good, number>>> = {}, ns: Record<string, Partial<Record<Good, number>>> = {};
  for (const v of views) {
    const mix = exportMix(v);
    const xg: Partial<Record<Good, number>> = {};
    for (const [g, s] of Object.entries(mix)) { const val = v.exp * (s ?? 0); xg[g as Good] = val; supply[g] = (supply[g] ?? 0) + val; }
    xs[v.iso] = xg;
    const nd = importNeed(v);
    const tot = Object.values(nd).reduce((a, b) => a + (b ?? 0), 0);
    const mg: Partial<Record<Good, number>> = {};
    for (const [g, s] of Object.entries(nd)) { const val = Math.max(0, v.imp) * (s ?? 0) / tot; mg[g as Good] = val; need[g] = (need[g] ?? 0) + val; }
    ns[v.iso] = mg;
  }
  // 品目ごとに輸入を世界の輸出にそろえる
  const scale: Record<string, number> = {};
  for (const g of GOODS) scale[g.id] = (need[g.id] ?? 0) > 0 ? (supply[g.id] ?? 0) / need[g.id] : 0;
  for (const v of views) {
    const mg = ns[v.iso];
    let m = 0;
    for (const g of Object.keys(mg) as Good[]) { mg[g] = (mg[g] ?? 0) * scale[g]; m += mg[g] ?? 0; }
    const x = Object.values(xs[v.iso]).reduce((a, b) => a + (b ?? 0), 0);
    country[v.iso] = { x, m, xg: xs[v.iso], mg };
  }
  for (const g of GOODS) {
    const ex = views.map((v) => [v.iso, xs[v.iso][g.id] ?? 0] as [string, number]).filter((e) => e[1] > 0).sort((a, b) => b[1] - a[1]);
    const im = views.map((v) => [v.iso, ns[v.iso][g.id] ?? 0] as [string, number]).filter((e) => e[1] > 0).sort((a, b) => b[1] - a[1]);
    goods[g.id] = { total: supply[g.id] ?? 0, price: price[g.id], exporters: ex.slice(0, 8), importers: im.slice(0, 8) };
  }
  return { day, goods, country };
}
