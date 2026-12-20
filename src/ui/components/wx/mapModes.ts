// 世界地図の表示モード：国ごとの色・ツールチップの値・凡例
import { CONV_ENABLED } from '../../../engine/features';
import { COUNTRY_DEFS, COUNTRY_MAP, HOME, INDUSTRY_MAP, PHASE_NAME, nominalGdp } from '../../../engine/wx';
import type { CountryId, CountryState } from '../../../engine/wx/types';
import { marketCap } from '../../../engine/market';
import { game } from '../../store';
import { shortYen } from '../../format';
import { worldMap } from './mapgen';
import { NAT_TREND_NAME } from '../../../engine/corp/types';
import { DIV_CSS, DIV_INV_CSS, IND_COLOR, SEQ_CSS, cho, divColor, lagValue, popFmt, seqColor, sp } from './util';

export type MapMode = 'political' | 'gdp' | 'growth' | 'pop' | 'infl' | 'rate' | 'unemp' | 'stock' | 'housing' | 'industry' | 'resource' | 'trade' | 'crisis' | 'invest' | 'home'
  // v40：格付け・通貨の強さ・国の興亡・技術の普及・企業グループの本拠地・経済連合
  | 'rating' | 'fxs' | 'trend' | 'tech' | 'groups' | 'union';

export const MAP_MODES: { id: MapMode; label: string; short: string }[] = [
  { id: 'political', label: '国家・国境', short: '国境' },
  { id: 'gdp', label: 'GDP', short: 'GDP' },
  { id: 'growth', label: 'GDP成長率', short: '成長率' },
  { id: 'pop', label: '人口', short: '人口' },
  { id: 'infl', label: 'インフレ率', short: '物価' },
  { id: 'rate', label: '政策金利', short: '金利' },
  { id: 'unemp', label: '失業率', short: '失業率' },
  { id: 'stock', label: '株式市場', short: '株価' },
  { id: 'housing', label: '不動産市場', short: '不動産' },
  { id: 'industry', label: '主力産業', short: '産業' },
  { id: 'resource', label: '資源分布', short: '資源' },
  { id: 'trade', label: '貿易ルート', short: '貿易' },
  { id: 'crisis', label: '経済危機', short: '危機' },
  { id: 'invest', label: '投資先', short: '投資先' },
  { id: 'home', label: '自社店舗・保有物件', short: '自社' },
  { id: 'rating', label: '国債の格付け', short: '格付け' },
  { id: 'fxs', label: '通貨の強さ', short: '通貨' },
  { id: 'trend', label: '国の興亡', short: '興亡' },
  { id: 'tech', label: '技術の普及', short: '技術' },
  { id: 'groups', label: '企業グループの本拠地', short: 'グループ' },
  { id: 'union', label: '経済連合・通貨統合', short: '連合' },
];
const RATING = ['AAA', 'AA', 'A', 'BBB', 'BB', 'B', 'CCC', 'CC', 'C', 'D'];
const TREND_COL: Record<string, string> = { rise: '#3f9d6e', recover: '#7cbf8e', stable: '#4a5a70', stagnant: '#b59a4a', decline: '#c0703f', crisis: '#d2384c' };
const UNION_COL = ['#5b7fd6', '#d6a65b', '#5bd6a6', '#c45bd6', '#d65b6e', '#8fd65b', '#5bc8d6'];

export type Legend =
  | { kind: 'grad'; css: string; lo: string; mid?: string; hi: string; note?: string }
  | { kind: 'cat'; items: { c: string; l: string }[]; note?: string };

export interface ModeInfo {
  fill: Record<CountryId, string>;
  val: Record<CountryId, string>;
  legend: Legend;
  overlay?: 'resource' | 'trade' | 'crisis' | 'invest' | 'home';
}

const POLI = ['#2b4560', '#55472f', '#2e5544', '#4f3a52', '#3b4868', '#5a3d36', '#325759', '#4d4f2e'];
const dim = (hex: string) => { const n = parseInt(hex.slice(1), 16); const f = (v: number) => Math.round(v * 0.62 + 10); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };

/** 株価指数の1年騰落率（記録が1年未満なら最古の記録・なければ月初からの変化） */
export function stockChange(c: CountryState): { r: number; label: string } {
  const day = game.day;
  const p = lagValue(c.hist, day, 240);
  if (p) return { r: c.stk / p.stk - 1, label: '1年' };
  if (c.hist.length) return { r: c.stk / c.hist[0].stk - 1, label: `${day - c.hist[0].d}日` };
  return { r: c.stk / (c.stkPrev || c.stk) - 1, label: '今月' };
}

/** プレイヤーの株式保有額（国別・円） */
export function holdingsByCountry(): Partial<Record<CountryId, number>> {
  const out: Partial<Record<CountryId, number>> = {};
  const s = game.s;
  for (const c of s.companies) {
    const h = s.holdings[c.id];
    if (!h || h.shares <= 0) continue;
    const k = (c.cty ?? HOME) as CountryId;
    out[k] = (out[k] ?? 0) + h.shares * c.price;
  }
  return out;
}

export function topIndustry(id: CountryId) {
  const e = Object.entries(COUNTRY_MAP[id].ind) as [keyof typeof INDUSTRY_MAP, number][];
  e.sort((a, b) => b[1] * Math.sqrt(INDUSTRY_MAP[b[0]].size) - a[1] * Math.sqrt(INDUSTRY_MAP[a[0]].size));
  return e[0]?.[0];
}

export function modeInfo(mode: MapMode): ModeInfo {
  const wx = game.wx;
  const m = worldMap();
  const fill = {} as Record<CountryId, string>;
  const val = {} as Record<CountryId, string>;
  const cs = wx.w.countries;
  const by = (f: (c: CountryState, i: number) => void) => COUNTRY_DEFS.forEach((d, i) => f(wx.country(d.id), i));
  const poli = (dimmed = false) => by((c, i) => { fill[c.id] = dimmed ? dim(POLI[m.colorIdx[i] % POLI.length]) : POLI[m.colorIdx[i] % POLI.length]; });
  const logT = (vals: number[], v: number) => { const lo = Math.log(Math.min(...vals)), hi = Math.log(Math.max(...vals)); return (Math.log(v) - lo) / (hi - lo || 1); };
  switch (mode) {
    case 'political':
      poli();
      by((c) => { val[c.id] = COUNTRY_MAP[c.id].gov; });
      return { fill, val, legend: { kind: 'cat', items: [], note: '国をクリックすると詳細を表示します' } };
    case 'gdp': {
      const v = cs.map(nominalGdp);
      by((c) => { const g = nominalGdp(c); fill[c.id] = seqColor(logT(v, g)); val[c.id] = `名目GDP ${cho(g)}`; });
      return { fill, val, legend: { kind: 'grad', css: SEQ_CSS, lo: cho(Math.min(...v)), hi: cho(Math.max(...v)), note: '対数目盛・円換算' } };
    }
    case 'growth':
      by((c) => { fill[c.id] = divColor((c.growth - 2) / 5); val[c.id] = `実質成長率 ${sp(c.growth)}`; });
      return { fill, val, legend: { kind: 'grad', css: DIV_CSS, lo: '−3%', mid: '+2%', hi: '+7%', note: '年率・前年比' } };
    case 'pop': {
      const v = cs.map((c) => c.pop);
      by((c) => { fill[c.id] = seqColor(logT(v, c.pop)); val[c.id] = `人口 ${popFmt(c.pop)}（${sp(c.popG, 1)}/年）`; });
      return { fill, val, legend: { kind: 'grad', css: SEQ_CSS, lo: popFmt(Math.min(...v)), hi: popFmt(Math.max(...v)), note: '対数目盛' } };
    }
    case 'infl':
      by((c) => { fill[c.id] = divColor((c.infl - 2) / 6, true); val[c.id] = `インフレ率 ${c.infl.toFixed(1)}%（目標${COUNTRY_MAP[c.id].target}%）`; });
      return { fill, val, legend: { kind: 'grad', css: DIV_INV_CSS, lo: '−4%', mid: '2%', hi: '8%以上', note: '前年比' } };
    case 'rate':
      by((c) => { fill[c.id] = seqColor(c.rate / 12); val[c.id] = `政策金利 ${c.rate.toFixed(2)}%`; });
      return { fill, val, legend: { kind: 'grad', css: SEQ_CSS, lo: '0%', mid: '6%', hi: '12%以上' } };
    case 'unemp':
      by((c) => { fill[c.id] = divColor((c.unemp - 5.5) / 7, true); val[c.id] = `失業率 ${c.unemp.toFixed(1)}%`; });
      return { fill, val, legend: { kind: 'grad', css: DIV_INV_CSS, lo: '低い', mid: '5.5%', hi: '12%以上' } };
    case 'stock': {
      let lab = '1年';
      by((c) => { const s = stockChange(c); lab = s.label; fill[c.id] = divColor(s.r / 0.3); val[c.id] = `株価指数 ${Math.round(c.stk).toLocaleString('ja-JP')}（${s.label} ${sp(s.r * 100)}）`; });
      return { fill, val, legend: { kind: 'grad', css: DIV_CSS, lo: '−30%', mid: '0%', hi: '+30%', note: `株価指数の騰落率（${lab}・現地通貨建て）` } };
    }
    case 'housing':
      by((c) => { const r = wx.hpiRatio(c.id); fill[c.id] = divColor((r - 1) / 0.35, true); val[c.id] = `住宅価格指数 ${c.hpi.toFixed(0)}・理論値の${(r * 100).toFixed(0)}%`; });
      return { fill, val, legend: { kind: 'grad', css: DIV_INV_CSS, lo: '割安', mid: '適正', hi: '割高', note: '理論値（所得・金利から推計）に対する住宅価格' } };
    case 'industry': {
      const used = new Map<string, string>();
      by((c) => { const t = topIndustry(c.id); const col = t ? IND_COLOR[t] : '#3a4559'; fill[c.id] = col; if (t) { used.set(t, col); val[c.id] = `主力産業 ${INDUSTRY_MAP[t].name}（世界シェア約${COUNTRY_MAP[c.id].ind[t]}%）`; } else val[c.id] = '—'; });
      return { fill, val, legend: { kind: 'cat', items: [...used.entries()].map(([k, c]) => ({ c, l: INDUSTRY_MAP[k as keyof typeof INDUSTRY_MAP].name })) } };
    }
    case 'resource':
      poli(true);
      by((c) => { const r = Object.entries(COUNTRY_MAP[c.id].res).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0)); val[c.id] = r.length ? `主な資源 ${r.slice(0, 4).map(([k, v]) => `${wx.w.comms.find((x) => x.id === k) ? commName(k) : k} ${v}%`).join('・')}` : '目立った資源はありません'; });
      return { fill, val, overlay: 'resource', legend: { kind: 'cat', items: [], note: '記号は世界生産に占めるシェアの大きい資源（数字は%）' } };
    case 'trade':
      poli(true);
      by((c) => { val[c.id] = `輸出 ${cho(c.exports)}・輸入 ${cho(c.imports)}・収支 ${c.tb >= 0 ? '+' : ''}${cho(c.tb)}`; });
      return { fill, val, overlay: 'trade', legend: { kind: 'cat', items: [], note: '線の太さは二国間の貿易額（年率）' } };
    case 'crisis':
      by((c) => {
        const bad = c.phase === 'crisis' || c.phase === 'depression';
        fill[c.id] = bad ? '#d2384c' : c.phase === 'recession' ? divColor(-0.55) : seqColor(Math.min(1, c.stress / 0.7) * 0.85);
        val[c.id] = `${PHASE_NAME[c.phase]}・金融ストレス ${(c.stress * 100).toFixed(0)}`;
      });
      return { fill, val, overlay: 'crisis', legend: { kind: 'grad', css: SEQ_CSS, lo: 'ストレス低', hi: 'ストレス高', note: '赤：金融危機・不況／薄赤：景気後退' } };
    case 'invest': {
      const h = holdingsByCountry();
      const max = Math.max(1, ...Object.values(h).map((x) => x ?? 0));
      by((c) => { const v = h[c.id] ?? 0; fill[c.id] = v > 0 ? seqColor(0.2 + 0.8 * Math.sqrt(v / max)) : '#1a2230'; val[c.id] = v > 0 ? `保有株式 ${shortYen(v)}（${game.s.companies.filter((x) => (x.cty ?? HOME) === c.id && (game.s.holdings[x.id]?.shares ?? 0) > 0).length}銘柄）` : '保有なし'; });
      return { fill, val, overlay: 'invest', legend: { kind: 'grad', css: SEQ_CSS, lo: '少ない', hi: shortYen(max), note: '保有株式の評価額（企業の所属国別・円）' } };
    }
    case 'rating':
      by((c) => { fill[c.id] = divColor((4 - c.rating) / 4); val[c.id] = `国債の格付け ${RATING[Math.max(0, Math.min(9, Math.round(c.rating)))]}（ゲーム内の評価）`; });
      return { fill, val, legend: { kind: 'grad', css: DIV_CSS, lo: '投機的', mid: 'BB〜BBB', hi: 'AAA' } };
    case 'fxs':
      by((c) => { const r = c.fx / COUNTRY_MAP[c.id].fx0 - 1; fill[c.id] = c.id === HOME ? '#4a5a70' : divColor(r / 0.3); val[c.id] = c.id === HOME ? '基準の通貨（円）' : `円に対して ${sp(r * 100)}（ゲーム開始から）`; });
      return { fill, val, legend: { kind: 'grad', css: DIV_CSS, lo: '−30%', mid: '0%', hi: '+30%', note: '円に対する為替の変化（通貨高が緑）' } };
    case 'trend': {
      const nat = game.s.corp?.nat ?? {};
      by((c) => { const n = nat[c.id]; fill[c.id] = n ? TREND_COL[n.tr] : '#1a2230'; val[c.id] = n ? `${NAT_TREND_NAME[n.tr]}：${n.why.slice(0, 2).join('・') || '大きな変化なし'}` : 'まだ判定していません'; });
      return { fill, val, legend: { kind: 'cat', items: Object.entries(TREND_COL).map(([k, c]) => ({ c, l: NAT_TREND_NAME[k as keyof typeof NAT_TREND_NAME] })), note: '四半期ごとに公表された指標から判定（ゲーム内の評価）' } };
    }
    case 'tech': {
      const tech = game.s.corp?.tech ?? {};
      by((c) => { const row = tech[c.id] ?? {}; const ks = Object.values(row); const ad = ks.length ? ks.reduce((a, x) => a + (x?.ad ?? 0), 0) / 7 : 0; const lead = ks.filter((x) => (x?.st ?? 0) >= 3).length; fill[c.id] = seqColor(Math.min(1, ad / 0.6)); val[c.id] = `7分野の平均普及率 ${Math.round(ad * 100)}%・普及期以降 ${lead}分野`; });
      return { fill, val, legend: { kind: 'grad', css: SEQ_CSS, lo: '0%', hi: '60%以上', note: 'デジタル・AI・脱炭素・自動化・宇宙・医療・核融合の普及率の平均' } };
    }
    case 'groups': {
      const gs = game.corp?.groups() ?? [];
      const by2: Partial<Record<CountryId, { n: number; rev: number; top: string }>> = {};
      for (const gv of gs) { const cty = gv.members[0]?.cty as CountryId; const x = (by2[cty] ??= { n: 0, rev: 0, top: gv.nm }); x.n++; x.rev += gv.rev; }
      const max = Math.max(1, ...Object.values(by2).map((x) => x!.rev));
      by((c) => { const x = by2[c.id]; fill[c.id] = x ? seqColor(0.2 + 0.8 * Math.sqrt(x.rev / max)) : '#1a2230'; val[c.id] = x ? `企業グループ ${x.n}（最大：${x.top}）・外部売上 ${cho(x.rev / 1e12)}` : '本拠地のグループはありません'; });
      return { fill, val, legend: { kind: 'grad', css: SEQ_CSS, lo: '少ない', hi: '多い', note: '頂点の会社がある国（グループ外部への売上の合計）' } };
    }
    case 'union': {
      const us = game.s.corp?.unions ?? [];
      poli(true);
      us.forEach((u, i) => { for (const id of u.mem) fill[id] = UNION_COL[i % UNION_COL.length]; });
      by((c) => { const u = us.find((x) => x.mem.includes(c.id)); val[c.id] = u ? `${u.nm}（${{ none: '関税の撤廃中', talks: '通貨統合を協議', agreed: '通貨統合に合意', delayed: '通貨統合を延期', done: '共通通貨' }[u.cur]}）` : '加盟なし'; });
      return { fill, val, legend: { kind: 'cat', items: us.map((u, i) => ({ c: UNION_COL[i % UNION_COL.length], l: u.nm })) } };
    }
    case 'home':
      by((c) => { fill[c.id] = c.id === HOME ? '#6b5a2e' : '#1a2230'; val[c.id] = c.id === HOME ? homeSummary() : `上場企業 ${game.s.companies.filter((x) => x.cty === c.id && x.status !== 'delisted').length}社`; });
      return { fill, val, overlay: 'home', legend: { kind: 'cat', items: [...(CONV_ENABLED ? [{ c: '#f2a65a', l: 'コンビニ店舗' }] : []), { c: '#5ee0b0', l: '保有物件' }], note: '事業と不動産はすべて瑞穂国内です' } };
  }
}

const commName = (k: string) => ({ gold: '金', silver: '銀', copper: '銅', crude: '原油', natgas: '天然ガス', uranium: 'ウラン', lithium: 'リチウム', ironore: '鉄鉱石', wheat: '小麦', coffee: 'コーヒー', rice: '米', coal: '石炭', rareearth: 'レアアース' } as Record<string, string>)[k] ?? k;

export function homeSummary() {
  const st = game.s.conv.stores.length;
  const es = game.s.estate?.owned.length ?? 0;
  return CONV_ENABLED ? `コンビニ ${st}店舗・保有物件 ${es}件` : `保有物件 ${es}件`;
}

/** 国内の時価総額合計（参考） */
export function capByCountry(id: CountryId) {
  return game.s.companies.filter((c) => (c.cty ?? HOME) === id && c.status !== 'delisted').reduce((a, c) => a + marketCap(c), 0);
}
