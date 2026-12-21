// シンプル表示の「いまの世界経済」の要約（v43）。
// ゲーム内の公表済みの値（世界平均・前四半期の記録・資源の価格の記録・業界の成長率・国内の景気の局面）を読んで、短い日本語にするだけ。
// 乱数を使わず、状態を変えない。値の向きと大きさを言うだけで、記録にない因果関係（「〜のため」）は作らない
import type { Game } from '../engine/game';
import { CYCLES } from '../engine/data';
import { COMMODITY_DEFS, INDUSTRY_MAP } from '../engine/wx';
import type { CommodityId } from '../engine/wx/types';
import type { NewsItem } from '../engine/types';

export interface SummaryLine { text: string; tone: 'pos' | 'neg' | 'neu'; go: string }

const f1 = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`;

/** 資源の価格の約1か月（20日）前からの変化率（記録が足りなければ null） */
export function commodityChange(g: Game, id: CommodityId, days = 20): number | null {
  const c = g.wx.commodity(id);
  if (!c || !(c.price > 0)) return null;
  const from = g.day - days;
  let base: number | null = null;
  for (const h of c.hist) { if (h.d <= from) base = h.p; else break; }
  if (base === null && c.hist.length && c.hist[0].d <= from + 5) base = c.hist[0].p;
  return base && base > 0 ? c.price / base - 1 : null;
}

export function worldSummary(g: Game, max = 4): SummaryLine[] {
  const out: SummaryLine[] = [];
  const s = g.s;
  const cyc = CYCLES[s.economy.state];
  if (cyc) out.push({ text: `国内の景気は「${cyc.name}」の局面です。`, tone: cyc.tone === 'pos' ? 'pos' : cyc.tone === 'neg' ? 'neg' : 'neu', go: '/world/country/mizuho' });
  const st = g.wx.worldStats();
  const hist = g.wx.w.world.hist;
  const prev = hist.length ? hist[hist.length - 1] : null;
  if (prev) {
    const dg = st.growth - prev.g;
    out.push(Math.abs(dg) < 0.15
      ? { text: `世界の成長率は前の四半期とほぼ同じです（${f1(st.growth)}）。`, tone: 'neu', go: '/world' }
      : dg > 0 ? { text: `世界の成長率は上向きです（${f1(prev.g)} → ${f1(st.growth)}）。`, tone: 'pos', go: '/world' }
        : { text: `世界の成長率は下向きです（${f1(prev.g)} → ${f1(st.growth)}）。`, tone: 'neg', go: '/world' });
    const di = st.infl - prev.inf;
    if (Math.abs(di) >= 0.15) out.push({ text: di > 0 ? `世界の物価の上昇率が高まっています（${prev.inf.toFixed(1)}% → ${st.infl.toFixed(1)}%）。` : `世界の物価の上昇率は落ち着いてきています（${prev.inf.toFixed(1)}% → ${st.infl.toFixed(1)}%）。`, tone: di > 0 ? 'neg' : 'pos', go: '/world' });
    const dr = st.rate - prev.rate;
    if (Math.abs(dr) >= 0.1) out.push({ text: dr > 0 ? `各国の政策金利は平均で上がっています（${prev.rate.toFixed(2)}% → ${st.rate.toFixed(2)}%）。` : `各国の政策金利は平均で下がっています（${prev.rate.toFixed(2)}% → ${st.rate.toFixed(2)}%）。`, tone: 'neu', go: '/bank/cb' });
  } else {
    out.push({ text: `世界の成長率は${f1(st.growth)}、物価の上昇率は${st.infl.toFixed(1)}%です。`, tone: 'neu', go: '/world' });
  }
  // 資源：1か月で5%以上動いたものを大きい順に1つ
  const moves = (['crude', 'gold', 'copper', 'natgas', 'wheat'] as CommodityId[])
    .map((id) => ({ id, ch: commodityChange(g, id) }))
    .filter((x): x is { id: CommodityId; ch: number } => x.ch !== null && Math.abs(x.ch) >= 0.05)
    .sort((a, b) => Math.abs(b.ch) - Math.abs(a.ch));
  if (moves[0]) {
    const d = COMMODITY_DEFS.find((x) => x.id === moves[0].id);
    if (d) out.push({ text: `${d.name}価格が${moves[0].ch > 0 ? '上昇' : '下落'}しています（約1か月で${f1(moves[0].ch * 100)}）。`, tone: 'neu', go: '/world/commodities' });
  }
  // 業界：成長率がいちばん高い・低い業界（向きが分かれているときだけ）
  const inds = [...g.wx.w.inds].sort((a, b) => b.g - a.g);
  const best = inds[0], worst = inds[inds.length - 1];
  if (best && worst && best.g > 0 && worst.g < 0 && INDUSTRY_MAP[best.id] && INDUSTRY_MAP[worst.id]) {
    out.push({ text: `業界では「${INDUSTRY_MAP[best.id].name}」の成長率が最も高く、「${INDUSTRY_MAP[worst.id].name}」が最も低くなっています。`, tone: 'neu', go: '/world/industries' });
  }
  return out.slice(0, max);
}

/** 今日のニュース：保有銘柄に関係する重要なもの → 重要なもの → 新しいもの（最大 n 件・重複なし） */
export function pickNews(items: NewsItem[], held: Set<string>, n = 3): NewsItem[] {
  const out: NewsItem[] = [];
  const add = (xs: NewsItem[]) => { for (const x of xs) { if (out.length >= n) return; if (!out.includes(x)) out.push(x); } };
  add(items.filter((x) => x.importance >= 2 && x.companies.some((c) => held.has(c))));
  add(items.filter((x) => x.importance >= 2));
  add(items);
  return out;
}

